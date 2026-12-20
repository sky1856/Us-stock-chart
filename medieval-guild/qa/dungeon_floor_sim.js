// dungeon_floor_sim.js — 《다크 솔트》 1층 실제 전투 속도 계측용 QA 헤드리스 시뮬레이터 (QA 전용 · 3D 렌더 없음)
//
// 목적(Dot #199 리뷰 2): "1층 총 HP 426→1,904(4.47배), 주인공 기본 공격력 16 그대로"가 실제 전투에서
//   신캐 4직업(전사·궁수·마법사·암살자)에게 어떤 시간·사망·물약 사용을 만드는지 실제 본편 로직으로 측정한다.
//
// 실제 본편 로직을 그대로 호출한다:
//   · rules.js — playerStats(직업·레벨 반영 스탯), createRuntime/refreshRuntimeStats, canCast/castSkill(쿨다운·마나·물약),
//                attackBuff, rollDamage, incomingDamage(방어·보호막), skillGemPower, classSkills(직업별 4스킬), scaledEnemyStats
//   · fsm.js   — START_GAME → ENTER_DUNGEON(1층) → DUNGEON_KILL ×18(전리품·경험치·레벨업·floorCleared·floorClears)
//                → DUNGEON_HIT / DUNGEON_POTION_USED(원정 계측) → DUNGEON_DESCEND 검증은 테스트가 이어서 수행
//   · physics3d.js — 적·아군 원형 충돌 분리(resolveBodies, 엔진과 같은 1회 반복)와 아레나 경계
//
// dungeon3d.js update(dt) 의 프레임 순서와 수치를 미러한다(렌더·연출만 생략):
//   updatePlayer(마나 재생 3.2/s · 스킬 발동 · 이동) → updateEnemies(추적/거리 유지 · windup → 타격 · atkCd×0.9~1.15) →
//   updateProjectiles(궁수 화살 속도 13 · 명중 반경 0.62) → updateTickQueue(회전 3~5연타·부채꼴·운석 지연 타격).
//   처치 시 물약 +1충전(2처치마다 마나 물약 +1) · 레벨업 시 refreshRuntimeStats(체력·마나 비율 유지) · 피격 무적 0.42초.
//   적 넉백(Physics.applyKnockback)은 생략했다 — 적이 밀려나 다시 걸어오는 시간이 줄어드는 만큼 플레이어에게 불리한(보수적) 방향.
//
// 플레이어 조작 정책(policy):
//   · 'hunt'  — 본편 🤖 자동 사냥(autoHuntStep)과 같은 규칙: HP 35% 이하 체력 물약, 마나 30% 미만 마나 물약, 가장 가까운 적 추적,
//               기본 공격 + 직업 스킬 4종(마나가 스킬 비용의 80% 이상일 때만), 궁수 7.6·마법사 6.2 거리 유지(원거리 카이팅).
//   · 'basic' — 스킬을 쓰지 않고 기본 공격만(평타 템포의 하한선). HP 50% 이하 체력 물약. 마법사는 기본 공격이 근접(2.7)이므로
//               근접 거리까지 접근한다(궁수만 활 사거리 7.6 유지).
import { createInitialState } from '../src/state.js';
import { reduce } from '../src/fsm.js';
import * as Rules from '../src/dungeon/rules.js';
import * as Physics from '../src/dungeon/physics3d.js';
import { createRng } from '../src/rng.js';

// dungeon3d.js damageEnemy 가 쓰는 적 방어 상수(표시용 사본).
const ENEMY_DEF = { skeleton_warrior: 2, skeleton_archer: 1, skeleton_champion: 5, corrupted_demon: 4, azgorath: 10 };
const AUTO_RANGED = { ranger: 7.6, mage: 6.2 }; // dungeon3d.js AUTO_RANGED
const DT = 0.05;
const MP_REGEN_PER_SEC = 3.2;   // updatePlayer: rt.mp += dt * 3.2
const HIT_INVULN = 0.42;        // hurtPlayer: playerObj.invuln = time + 0.42
const ARCHER_SHOT_SPEED = 13;   // spawnProjectile: 속도 13 · ttl 2.2 · 명중 반경 0.62
const ARCHER_SHOT_HIT_R = 0.62;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * 1층을 실제 전투 규칙으로 끝까지 싸운다.
 * @param ctx { B, C } 밸런스·콘텐츠 데이터(fsm reduce 용)
 * @param opts { cls: 'warrior'|'mage'|'rogue'|'ranger', seed, policy?: 'hunt'|'basic', state?: 이미 1층 원정 중인 상태, maxSec?: number }
 * @returns {{ cls, seed, policy, cleared, survived, timeSec, kills, rejectedKills, hp, maxHp, level, potionsUsed, hpPotionsUsed, mpPotionsUsed, hitsTaken, runPotions, runHits, floorClears1, pendingDrops }}
 */
export function simulateFloor1(ctx, opts) {
  const cls = opts.cls;
  const seed = opts.seed;
  const policy = opts.policy === 'basic' ? 'basic' : 'hunt';
  const maxSec = opts.maxSec || 300;
  let s = opts.state ? JSON.parse(JSON.stringify(opts.state)) : null;
  let runId;
  if (s) {
    if (s.phase !== 'DUNGEON' || !s.rpg || !s.rpg.dungeon || !s.rpg.dungeon.activeRun || s.rpg.dungeon.activeRun.floor !== 1) {
      throw new Error('simulateFloor1: 이어할 상태가 1층 원정 중이 아닙니다.');
    }
    runId = s.rpg.dungeon.activeRun.id;
    if (!s.rpg.heroClass) s.rpg.heroClass = cls;
  } else {
    s = reduce(createInitialState(seed, ctx), { type: 'START_GAME' }, ctx).state;
    s.rpg.heroClass = cls;
    const ent = reduce(s, { type: 'ENTER_DUNGEON' }, ctx);
    if (!ent.ok) throw new Error('simulateFloor1: 1층 입장 거부 — ' + ent.reason);
    s = ent.state;
    runId = s.rpg.dungeon.activeRun.id;
  }
  const cfg = Rules.FLOORS[0];
  const rng = createRng(seed);
  const vr = (a, b) => a + rng.next() * (b - a);

  // ── 플레이어 런타임(본편과 같은 Rules.createRuntime)
  let ps = Rules.playerStats(s);
  let rt = Rules.createRuntime(ps);
  const P = {
    x: cfg.playerStart.x, z: cfg.playerStart.z, faceX: 0, faceZ: -1,
    invuln: 1.0, // buildFloorFor: playerObj.invuln = 1.0 (층 시작 1초 보호)
    anim: { atk: 0, whirl: 0, smash: 0, dash: 0, roar: 0 },
  };
  const clampToArena = (o, r) => {
    o.x = clamp(o.x, -cfg.bounds.x + r, cfg.bounds.x - r);
    o.z = clamp(o.z, -cfg.bounds.z + r, cfg.bounds.z - r);
  };

  // ── 적 스폰: buildFloorFor 와 같은 순서·같은 스탯(난이도 스케일 포함). id 는 층을 새로 세울 때마다 e1..eN.
  const enemies = cfg.spawns.map((sp, i) => {
    const base = Rules.ENEMIES[sp.type];
    const sc = Rules.scaledEnemyStats(s, sp.type);
    const def = sc && (sc.hp !== base.hp || sc.dmg !== base.dmg) ? { ...base, hp: sc.hp, dmg: sc.dmg } : base;
    return {
      id: 'e' + (i + 1), type: sp.type, def, homeX: sp.x, homeZ: sp.z,
      x: sp.x, z: sp.z, hp: def.hp, maxHp: def.hp, alive: true, radius: def.radius || 0.55,
      cd: vr(0.4, 1.3), windup: 0, stagger: 0, marked: 0, strafe: rng.next() < 0.5 ? 1 : -1, vx: 0, vz: 0,
    };
  });
  const world = Physics.buildWorld({ bounds: cfg.bounds, obstacles: cfg.obstacles });
  const classList = Rules.classSkills(cls);
  const skillDefs = [...classList, ...Rules.DUNGEON_SKILLS, Rules.MANA_POTION];
  const defOf = (id) => skillDefs.find((k) => k.id === id) || null;

  let time = 0;
  let flaskKills = 0, potionsUsed = 0, hpPotionsUsed = 0, mpPotionsUsed = 0, hitsTaken = 0, kills = 0, rejectedKills = 0;
  let died = false, cleared = false, deathAt = null;
  const tickQueue = [];
  const projectiles = [];
  let dash = null;

  const buff = () => Rules.attackBuff(rt, time);
  const inCone = (en, f, range, halfAngle) => {
    const dx = en.x - P.x, dz = en.z - P.z, d = Math.hypot(dx, dz);
    if (d > range + en.radius) return false;
    if (d < 0.9) return true;
    return ((dx * f.x + dz * f.z) / d) >= Math.cos(halfAngle);
  };

  // dungeon3d.js damageEnemy — 같은 인자·같은 rollDamage(치명타·분산 0.09)·표식 +15% 피해.
  function damageEnemy(en, mult, source = 'attack') {
    if (!en.alive) return;
    const atk = rt.stats.atk * buff();
    const roll = Rules.rollDamage(rng, atk, ENEMY_DEF[en.type] || 2, { crit: rt.stats.crit, critMult: rt.stats.critMult, mult, variance: 0.09 });
    let dmg = roll.dmg;
    if (en.marked > 0) dmg = Math.round(dmg * 1.15);
    en.hp = Math.max(0, en.hp - dmg);
    if (en.hp <= 0) killEnemy(en);
  }

  // dungeon3d.js killEnemy — 물약 자동 충전(처치 +1, 2처치마다 마나 +1) + FSM DUNGEON_KILL(전리품·경험치·레벨업·층 정화).
  function killEnemy(en) {
    if (!en.alive) return;
    en.alive = false;
    kills += 1;
    rt.potions.hp = Math.min(Rules.POTION_CHARGES, rt.potions.hp + 1);
    flaskKills += 1;
    if (flaskKills % 2 === 0) rt.potions.mp = Math.min(Rules.POTION_CHARGES, rt.potions.mp + 1);
    const kres = reduce(s, { type: 'DUNGEON_KILL', enemyType: en.type, killId: runId + ':1:' + en.id }, ctx);
    if (!kres.ok) {
      // 같은 층을 새로 세우면 적 id 가 e1.. 로 다시 시작한다 — 구세이브 killedIds 와 겹치면 FSM 이 중복 처치로 거부한다(오류 아님).
      if (!/이미 기록한 처치/.test(kres.reason || '')) throw new Error('DUNGEON_KILL 거부 — ' + kres.reason);
      rejectedKills += 1;
      return;
    }
    s = kres.state;
    // 레벨업 → 본편 syncState 처럼 최신 playerStats 로 런타임 스탯 갱신(체력·마나 비율 유지).
    if ((kres.effects || []).some((e) => e.type === 'LEVEL_UP' && e.id === 'asel')) {
      ps = Rules.playerStats(s);
      Rules.refreshRuntimeStats(rt, ps);
    }
    if (s.rpg.dungeon.activeRun.floorCleared) cleared = true;
  }

  // dungeon3d.js hurtPlayer — 방어·보호막(incomingDamage) · 무적 0.42초 · DUNGEON_HIT 계측.
  function hurtPlayer(raw) {
    if (time < P.invuln || died) return;
    const dmg = Rules.incomingDamage(raw, rt, rt.stats.def);
    if (dmg <= 0) { P.invuln = time + 0.25; return; }
    rt.hp = Math.max(0, rt.hp - dmg);
    P.invuln = time + HIT_INVULN;
    hitsTaken += 1;
    const h = reduce(s, { type: 'DUNGEON_HIT' }, ctx);
    if (h.ok) s = h.state;
    if (rt.hp <= 0) { died = true; deathAt = time; }
  }

  // dungeon3d.js cast — Rules.castSkill 로 쿨다운·마나·물약을 판정한 뒤 fx 슬롯별 타격(즉시 · tickQueue 지연).
  function cast(skillId) {
    const res = Rules.castSkill(rt, skillId, time);
    if (!res.ok) return res;
    rt = res.runtime;
    const sk = res.skill;
    const cs = defOf(skillId) || {};
    const fx = cs.fx || skillId;
    const f = { x: P.faceX, z: P.faceZ };
    const b = buff();
    if (skillId === 'attack') {
      P.anim.atk = cls === 'ranger' ? 0.58 : cls === 'rogue' ? 0.46 : 0.58;
      if (cls === 'ranger') { // 궁수 기본 공격 — 장궁 부채꼴(range 9.2 · half-angle 0.5)
        for (const en of enemies) if (en.alive && inCone(en, f, 9.2, 0.5)) damageEnemy(en, sk.mult * b, 'attack');
      } else {                // 나머지 3직업 — 전방 부채꼴(range 2.7 · half-angle 1.15)
        for (const en of enemies) if (en.alive && inCone(en, f, sk.range, sk.cone)) damageEnemy(en, sk.mult * b, 'attack');
      }
    } else if (fx === 'shot') { // 궁수 관통 화살 — 직선 관통
      P.anim.atk = 0.62;
      for (const en of enemies) {
        if (!en.alive) continue;
        const ex = en.x - P.x, ez = en.z - P.z, d = Math.hypot(ex, ez) || 0.001;
        if (d > (sk.range || 11) + en.radius) continue;
        const dot = (ex * f.x + ez * f.z) / d;
        if (dot < Math.cos(0.2) && d > 1.2) continue;
        damageEnemy(en, (sk.mult || 2.3) * b, 'pierce_shot');
      }
    } else if (fx === 'spin') { // 회전 다단 타격 — 0.04초 후부터 0.19초 간격으로 hits 회
      P.anim.whirl = 0.62;
      const hits = sk.hits || 3;
      for (let i = 0; i < hits; i += 1) {
        tickQueue.push({ at: time + 0.04 + i * 0.19, fn: () => {
          const bn = buff();
          for (const en of enemies) {
            if (!en.alive) continue;
            if (Math.hypot(en.x - P.x, en.z - P.z) <= sk.radius + en.radius) damageEnemy(en, sk.mult * bn, skillId);
          }
        } });
      }
    } else if (fx === 'cone') {
      if (cls === 'ranger') { // 화살 부채 — 0.1초 후 부채꼴
        P.anim.atk = 0.34;
        tickQueue.push({ at: time + 0.1, fn: () => {
          const bn = buff();
          for (const en of enemies) if (en.alive && inCone(en, f, sk.range || 7.6, sk.cone || 0.62)) damageEnemy(en, (sk.mult || 1.35) * bn, 'multishot');
        } });
      } else {                // 전방 부채꼴 폭발 — 0.24초 후 + 넉백 0.9
        P.anim.smash = 0.42;
        tickQueue.push({ at: time + 0.24, fn: () => {
          const bn = buff();
          for (const en of enemies) if (en.alive && inCone(en, f, sk.range, sk.cone)) {
            damageEnemy(en, sk.mult * bn, 'smash');
            const kx = en.x - P.x, kz = en.z - P.z, kn = Math.hypot(kx, kz) || 1;
            en.x += (kx / kn) * 0.9; en.z += (kz / kn) * 0.9; clampToArena(en, en.radius);
          }
        } });
      }
    } else if (fx === 'dash') { // 돌진 — 0.28초 경로상 적 1회 타격 · 보호막은 castSkill 이 적용
      dash = { t: 0, dur: 0.28, dx: f.x, dz: f.z, total: sk.dist || 6.4, hit: new Set(), mult: sk.mult || 1.3 };
      P.anim.dash = 0.28;
    } else if (fx === 'buff') { // 공격력 버프·보호막은 castSkill 이 적용 · 표식 스킬은 7m 안 적 표시
      P.anim.roar = 0.6;
      if (cs.mark) for (const en of enemies) if (en.alive && Math.hypot(en.x - P.x, en.z - P.z) < 7) en.marked = Math.max(en.marked || 0, 8);
    } else if (fx === 'meteor') { // 운석 — 전방 6.5m 지점 · 0.42초 후 반경 피해
      P.anim.smash = 0.5;
      const tx = clamp(P.x + f.x * Math.min(sk.range || 7, 6.5), -cfg.bounds.x + 1, cfg.bounds.x - 1);
      const tz = clamp(P.z + f.z * Math.min(sk.range || 7, 6.5), -cfg.bounds.z + 1, cfg.bounds.z - 1);
      tickQueue.push({ at: time + 0.42, fn: () => {
        const bn = buff();
        for (const en of enemies) if (en.alive && Math.hypot(en.x - tx, en.z - tz) <= sk.radius + en.radius) damageEnemy(en, (sk.mult || 2.4) * bn, 'meteor');
      } });
    } else if (skillId === 'potion_hp' || skillId === 'potion_mp') {
      potionsUsed += 1;
      if (skillId === 'potion_hp') hpPotionsUsed += 1; else mpPotionsUsed += 1;
      const h = reduce(s, { type: 'DUNGEON_POTION_USED' }, ctx);
      if (h.ok) s = h.state;
    }
    return res;
  }

  // 플레이어 조작 정책 → 이동 방향({x,z} 단위벡터) 또는 null. 스킬·공격은 cast 로 위임.
  function playerStep() {
    const lowHp = policy === 'basic' ? 0.5 : 0.35;
    if (rt.maxHp > 0 && rt.hp / rt.maxHp <= lowHp && rt.potions.hp > 0 && Rules.canCast(rt, 'potion_hp', time).ok) { cast('potion_hp'); return null; }
    if (policy === 'hunt' && rt.potions.mp > 0 && rt.mp < rt.maxMp * 0.3 && Rules.canCast(rt, 'potion_mp', time).ok) { cast('potion_mp'); return null; }
    let target = null, best = Infinity;
    for (const en of enemies) {
      if (!en.alive) continue;
      const dd = Math.hypot(en.x - P.x, en.z - P.z) - en.radius;
      if (dd < best) { best = dd; target = en; }
    }
    if (!target) return null;
    const dx = target.x - P.x, dz = target.z - P.z, dist = Math.hypot(dx, dz) || 1;
    P.faceX = dx / dist; P.faceZ = dz / dist;
    const ranged = policy === 'hunt' ? (AUTO_RANGED[cls] || 0) : (cls === 'ranger' ? AUTO_RANGED.ranger : 0);
    if (dist <= (ranged ? 10.5 : 3.4) && Rules.canCast(rt, 'attack', time).ok) cast('attack');
    if (policy === 'hunt') {
      for (const sk of classList) {
        if (!sk || !sk.id) continue;
        if (!Rules.canCast(rt, sk.id, time).ok) continue;
        if ((sk.mp || 0) > rt.mp * 0.8) continue;
        const r = sk.range || (sk.radius ? sk.radius + 0.5 : 3.6);
        if (dist <= Math.max(3.6, r + 1.2)) cast(sk.id);
      }
    }
    if (ranged) {
      if (dist > ranged + 0.6) return { x: dx / dist, z: dz / dist };
      if (dist < ranged - 2.2) return { x: -dx / dist, z: -dz / dist };
      return null;
    }
    const melee = 1.55 + (target.radius || 0.5);
    if (dist > melee) return { x: dx / dist, z: dz / dist };
    return null;
  }

  while (time < maxSec && !died && !cleared) {
    time += DT;
    // 1) 플레이어 — 마나 재생 · 행동 · 이동(공격 모션 중 둔화: atk 0.72 · whirl 0.55 · smash 0.3)
    rt.mp = Math.min(rt.maxMp, rt.mp + DT * MP_REGEN_PER_SEC);
    const mv = playerStep();
    if (dash) {
      dash.t += DT;
      const step = (dash.total / dash.dur) * DT;
      P.x += dash.dx * step; P.z += dash.dz * step; clampToArena(P, 0.55);
      for (const en of enemies) {
        if (!en.alive || dash.hit.has(en.id)) continue;
        if (Math.hypot(en.x - P.x, en.z - P.z) < en.radius + 1.0) { dash.hit.add(en.id); damageEnemy(en, dash.mult * buff(), 'charge'); }
      }
      if (dash.t >= dash.dur) dash = null;
    } else if (mv) {
      const speed = rt.stats.moveSpeed * (P.anim.atk > 0 ? 0.72 : 1) * (P.anim.whirl > 0 ? 0.55 : 1) * (P.anim.smash > 0 ? 0.3 : 1);
      P.x += mv.x * speed * DT; P.z += mv.z * speed * DT; clampToArena(P, 0.55);
    }
    for (const k of ['atk', 'whirl', 'smash', 'dash', 'roar']) if (P.anim[k] > 0) P.anim[k] = Math.max(0, P.anim[k] - DT);
    if (!(rt.shield > 0 && rt.shieldUntil > time)) rt.shield = 0;

    // 2) 적 AI — dungeon3d.js updateEnemies: windup → 타격(근접 range+0.7 / 궁수 투사체) → cd = atkCd×0.9~1.15
    for (const en of enemies) {
      if (!en.alive) continue;
      if (en.marked > 0) en.marked -= DT;
      if (Math.abs(en.vx) > 0.01 || Math.abs(en.vz) > 0.01) { Physics.integrateBody(en, DT, 7); clampToArena(en, en.radius); }
      const dx = P.x - en.x, dz = P.z - en.z, dist = Math.hypot(dx, dz) || 0.001, def = en.def;
      if (en.stagger > 0) en.stagger -= DT;
      if (en.windup > 0) {
        en.windup -= DT;
        if (en.windup <= 0) {
          if (def.ranged) {
            const n = Math.hypot(P.x - en.x, P.z - en.z) || 1;
            projectiles.push({ x: en.x, z: en.z, vx: ((P.x - en.x) / n) * ARCHER_SHOT_SPEED, vz: ((P.z - en.z) / n) * ARCHER_SHOT_SPEED, dmg: def.dmg, ttl: 2.2 });
          } else if (dist <= def.range + 0.7) hurtPlayer(def.dmg);
          en.cd = def.atkCd * vr(0.9, 1.15);
        }
        continue;
      }
      if (def.ranged) { // 궁수 — 거리 유지(keepDist 6): 너무 가까우면 후퇴 · 멀면 접근 · 아니면 측면 이동
        if (dist < (def.keepDist || 6) - 1.2) { en.x -= (dx / dist) * def.speed * 0.7 * DT; en.z -= (dz / dist) * def.speed * 0.7 * DT; }
        else if (dist > (def.keepDist || 6) + 1.5) { en.x += (dx / dist) * def.speed * 0.8 * DT; en.z += (dz / dist) * def.speed * 0.8 * DT; }
        else { en.x += (-dz / dist) * def.speed * 0.45 * DT * en.strafe; en.z += (dx / dist) * def.speed * 0.45 * DT * en.strafe; if (rng.next() < 0.004) en.strafe *= -1; }
        en.cd -= DT;
        if (en.cd <= 0 && dist < def.range + 2) { en.windup = 0.38; en.cd = 0.01; }
      } else { // 근접 — reach = range×0.86 까지 추격 · range+0.55 안이고 cd≤0 이면 windup
        const reach = def.range * 0.86;
        if (dist > reach) { const sp = def.speed * (en.stagger > 0 ? 0.4 : 1); en.x += (dx / dist) * sp * DT; en.z += (dz / dist) * sp * DT; }
        en.cd -= DT;
        if (dist <= def.range + 0.55 && en.cd <= 0) { en.windup = def.elite ? 0.52 : en.type === 'corrupted_demon' ? 0.3 : 0.34; en.cd = 0.01; }
      }
      clampToArena(en, en.radius);
    }
    { // 적끼리·장애물·경계 원형 충돌 분리(엔진과 같은 1회 반복)
      const bodies = enemies.filter((e) => e.alive).map((e) => ({ ref: e, x: e.x, z: e.z, radius: e.radius || 0.55 }));
      if (bodies.length > 1) {
        Physics.resolveBodies(bodies, world, { iterations: 1 });
        for (const b of bodies) { b.ref.x = b.x; b.ref.z = b.z; }
      }
    }

    // 3) 궁수 화살 — 직선 비행 · 0.62m 안이면 명중
    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const p = projectiles[i];
      p.ttl -= DT; p.x += p.vx * DT; p.z += p.vz * DT;
      const hit = Math.hypot(p.x - P.x, p.z - P.z) < ARCHER_SHOT_HIT_R;
      if (hit) hurtPlayer(p.dmg);
      if (hit || p.ttl <= 0) projectiles.splice(i, 1);
    }
    // 4) 지연 타격 큐(회전·부채꼴·운석)
    for (let i = tickQueue.length - 1; i >= 0; i -= 1) {
      if (time >= tickQueue[i].at) { const fn = tickQueue[i].fn; tickQueue.splice(i, 1); fn(); }
    }
  }

  const run = s.rpg.dungeon.activeRun;
  return {
    cls, seed, policy,
    cleared: !!(run && run.floorCleared === true && run.killed >= Rules.floorClearTarget(1)),
    survived: !died,
    timeSec: Math.round((died ? deathAt : time) * 10) / 10,
    kills, rejectedKills,
    hp: Math.round(rt.hp), maxHp: rt.maxHp, level: rt.stats.level,
    potionsUsed, hpPotionsUsed, mpPotionsUsed, hitsTaken,
    runPotions: run ? run.potionsUsed : null, runHits: run ? run.hitsTaken : null,
    floorClears1: s.rpg.dungeon.floorClears[1],
    pendingDrops: run ? run.pendingDrops.length : 0,
    state: s,
  };
}
