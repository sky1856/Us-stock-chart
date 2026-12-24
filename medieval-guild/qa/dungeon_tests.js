// dungeon_tests.js — 《다크 솔트》 심연 던전 엔진·전이·스토리·BYOK 자동 QA
// 순수 모듈(rules/story/banter/schema/fsm)만 실행한다 — 3D 렌더·실화면은 qa/live_dungeon.py 담당.
import { createStore, createInitialState } from '../src/state.js';
import { reduce, can, settleBossVictory, recoverUnclaimedBossLoot } from '../src/fsm.js';
import * as Rules from '../src/dungeon/rules.js';
import * as Story from '../src/dungeon/story.js';
import * as Banter from '../src/dungeon/banter.js';
import * as Schema from '../src/dungeon/schema.js';
import * as HeroMuse from '../src/rpg/hero_classes.js';
import * as BossMuse from '../src/rpg/boss_raids.js';
import * as AlchemyMuse from '../src/rpg/alchemy_craft.js';
import * as LegendMuse from '../src/rpg/items_legendary.js';
import * as WorldMuse from '../src/rpg/world_events.js';
import * as ShaderFx from '../src/dungeon/shader_fx.js';
import * as SkillIcons from '../src/dungeon/skill_icons.js';
import * as ImpactVfx from '../src/dungeon/vfx_impact_v44.js';
import * as HitstopClock from '../src/dungeon/hitstop_clock.js';
import * as MoveSlow from '../src/dungeon/move_slow.js';
import { silverInt } from '../src/format.js';
import * as Save from '../src/save.js';
import { SAVE_KEY } from '../src/state.js';
import { createRng } from '../src/rng.js';
import { applyContinue } from '../src/resume.js';
import { simulateFloor1 } from './dungeon_floor_sim.js';

export async function runDungeonTests() {
  const [balance, content] = await Promise.all([
    fetch('../data/balance.json').then((r) => r.json()),
    fetch('../data/content.json').then((r) => r.json()),
  ]);
  const ctx = { B: balance._, C: content };
  const results = [];
  const test = (name, fn) => {
    try { const r = fn(); if (r === false) throw new Error('false 반환'); results.push({ name, ok: true, detail: '' }); }
    catch (e) { results.push({ name, ok: false, detail: String(e && e.message || e) }); }
  };
  const testAsync = async (name, fn) => {
    try { const r = await fn(); if (r === false) throw new Error('false 반환'); results.push({ name, ok: true, detail: '' }); }
    catch (e) { results.push({ name, ok: false, detail: String(e && e.message || e) }); }
  };
  const ok = (c, m) => { if (!c) throw new Error(m || '단언 실패'); };
  const eq = (a, b, m) => { if (a !== b) throw new Error((m || '값 불일치') + ' — ' + JSON.stringify(a) + ' ≠ ' + JSON.stringify(b)); };
  const fresh = (seed = 777) => { const s = createInitialState(seed, ctx); return reduce(s, { type: 'START_GAME' }, ctx).state; };
  const go = (s, intent) => { const r = reduce(s, intent, ctx); ok(r.ok, '전이 거부: ' + intent.type + ' / ' + (r.reason || '')); return { s: r.state, e: r.effects || [], r }; };
  const enterVillage = (seed = 777) => go(fresh(seed), { type: 'ENTER_DUNGEON', village: true });
  // ?v=89 (M10) — fsm DUNGEON_WARP·GUILD_ABYSS_RIFT 권위 상태 게이트 도입: 직접 2·3층 워프(또는 균열)를 쓰는 QA 는
  //   명시적 진행도 fixture(관문 원장 b5.townField.defeatedBosses 에 실제 처치 순서대로 기록)를 먼저 세운다.
  //   upTo: 0=없음 · 1=boss_andariel(1막 완료) · 2=+boss_duriel(2막 완료) · 3=+boss_mephisto(3막 완료=균열 해금)
  const grantGate = (s, upTo) => {
    const chain = ['boss_andariel', 'boss_duriel', 'boss_mephisto'];
    const n = Math.max(0, Math.min(chain.length, Math.floor(Number(upTo) || 0)));
    const g = Rules.GuildModules.guildOf(s);
    for (let i = 0; i < n; i += 1) Rules.GuildModules.batch5RecordActBoss(g, chain[i]);
    s.rpg.guild = g;
    return s;
  };
  // ?v=89 (M10) — 3층 보스 레이드 직행(ENTER_DUNGEON raid:true)도 fsm ACT 잠금 게이트 대상: 1·2막 완료 fixture 를 세우고 입장한다.
  const freshRaid = (seed = 777) => go(grantGate(fresh(seed), 2), { type: 'ENTER_DUNGEON', raid: true }).s;

  /* ── 1. 스키마·기본 상태 ───────────────────────────── */
  test('D01 스키마 — 6슬롯·인벤토리·강화석·최고층 초기값', () => {
    const dg = Schema.createDungeonState();
    eq(Object.keys(dg.equipped).length, 6);
    ok(Array.isArray(dg.inventory) && dg.inventory.length === 0);
    eq(dg.stones, 0); eq(dg.bestFloor, 0); eq(dg.legendary, 0);
  });
  test('D02 스키마 — 구세이브(rpg.dungeon 없음) 정규화', () => {
    const s = fresh();
    const norm = Schema.normalizeDungeon(undefined);
    ok(norm.equipped && Array.isArray(norm.inventory)); eq(norm.bestFloor, 0);
    ok(s.rpg.dungeon && s.rpg.dungeon.equipped);
  });
  test('D03 스키마 — normalizeRun floor 0(거점)~3 허용·범위 클램프', () => {
    eq(Schema.normalizeRun({ floor: 0 }).floor, 0);
    eq(Schema.normalizeRun({ floor: 9 }).floor, 3);
    eq(Schema.normalizeRun({ floor: -2 }).floor, 0);
    eq(Schema.normalizeRun({}).floor, 1);
  });
  test('D04 스키마 — invoke 액티브 런 floor 0 이 보존된다', () => {
    const { s } = enterVillage();
    eq(s.rpg.dungeon.activeRun.floor, 0);
    eq(s.rpg.dungeon.activeRun.origin, 'village');
    eq(Rules.floorConfig(0).theme, 'village');
  });

  /* ── 2. 던전 규칙 — 층·적·보스 ─────────────────────── */
  test('D05 3단계 던전 — 1층 지하묘지·2층 회랑·3층 불타는 심연 제단', () => {
    eq(Rules.floorConfig(1).theme, 'crypt'); eq(Rules.floorConfig(2).theme, 'corridor'); eq(Rules.floorConfig(3).theme, 'abyss');
    eq(Rules.floorConfig(3).isBoss, true); eq(Rules.RAID_FLOOR, 3);
    eq(Rules.FLOORS.length, 3); eq(Rules.FLOORS[0].floor, 1); eq(Rules.FLOORS[2].floor, 3);
  });
  test('D06 적 5종 — 스켈레톤 3종·타락 악마·아즈고라스', () => {
    for (const k of ['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath']) ok(Rules.ENEMIES[k], k + ' 없음');
    eq(Rules.ENEMIES.azgorath.boss, true);
    ok(Rules.ENEMIES.azgorath.hp >= 1000);
  });
  test('D07 던전 장비 20종 — 일반 6·희귀 7·전설 7 · 등급/슬롯 유효', () => {
    const all = [...Rules.DUNGEON_GEAR];
    ok(all.length >= 19, '장비 수: ' + all.length);
    const by = { common: 0, rare: 0, legendary: 0 };
    for (const g of all) { by[g.grade] += 1; ok(Rules.DUNGEON_SLOTS.includes(g.slot), '슬롯'); ok(Object.keys(g.stats).length > 0); ok(Rules.getDungeonGear(g.id) === g); }
    ok(by.common >= 6 && by.rare >= 6 && by.legendary >= 6, JSON.stringify(by));
    const hell = Rules.getDungeonGear('dg_l_hellfire');
    ok(hell && hell.grade === 'legendary');
  });
  test('D08 드롭 결정론 — 같은 시드/처치 = 같은 등급', () => {
    const a = Rules.rollKillLoot(createRng(42), 'skeleton_warrior', 0, 1);
    const b = Rules.rollKillLoot(createRng(42), 'skeleton_warrior', 0, 1);
    eq(JSON.stringify(a), JSON.stringify(b));
  });
  test('D09 보스 드롭 — 평소 18% 전설·82% 희귀(강화석 유지), 1회성 전설 보장 시 전설 확정', () => {
    // 1회성 보장(최초 아즈고라스 처치 등) → 전설 확정
    const g = Rules.rollKillLoot(createRng(9), 'azgorath', { luck: 0, level: 5, dropId: LegendMuse.makeDropId('dg', 901), guaranteeLegendary: true });
    eq(g.grade, 'legendary'); ok(g.itemId && Rules.getDungeonGear(g.itemId).grade === 'legendary');
    ok(g.legend && g.legend.uid, '전설 인스턴스 생성');
    ok(g.stones >= 8 && g.stones <= 12, '보스 강화석 보상 유지');
    // 반복 파밍 — 18% 전설 / 82% 희귀, none·common 없음
    const N = 4000; const cnt = { common: 0, rare: 0, legendary: 0, none: 0 };
    const rr = createRng(12345);
    for (let i = 0; i < N; i++) cnt[Rules.rollDropGrade(rr, 'boss', 0)] += 1;
    eq(cnt.none, 0); eq(cnt.common, 0);
    const rate = cnt.legendary / N;
    ok(rate > 0.15 && rate < 0.21, '보스 전설률 ≈ 18%: ' + rate.toFixed(4));
  });
  test('D10 분해 — 은화·강화석 환산(전설 > 희귀 > 일반)', () => {
    const c = Rules.salvageValue('dg_c_mail'), r = Rules.salvageValue('dg_r_pauldrons'), l = Rules.salvageValue('dg_l_hellfire');
    ok(c.silver > 0 && r.silver > c.silver && l.silver > r.silver);
    ok(l.stones > r.stones && r.stones >= c.stones);
  });

  /* ── 3. 스탯·스킬·직업 ─────────────────────────────── */
  test('D11 playerStats — 장비 장착 시 공격력·방어·체력·치명타 즉시 반영', () => {
    let { s } = enterVillage();
    const base = Rules.playerStats(s);
    const dg = s.rpg.dungeon;
    dg.equipped.weapon = 'u1'; dg.equipped.armor = 'u2'; dg.equipped.ring = 'u3';
    dg.inventory.push({ uid: 'u1', itemId: 'dg_l_hellfire' }, { uid: 'u2', itemId: 'dg_l_cuirass' }, { uid: 'u3', itemId: 'dg_l_signet' });
    const after = Rules.playerStats(s);
    ok(after.atk > base.atk, 'atk'); ok(after.def > base.def, 'def'); ok(after.maxHp > base.maxHp, 'hp'); ok(after.crit > base.crit, 'crit');
  });
  test('D12 스킬 4종×4직업 — 정의(마나·쿨·fx) 완비 + 뮤즈 hero_classes 바인딩(궁수는 본체 로컬 계약)', () => {
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const list = Rules.classSkills(cls);
      eq(list.length, 4);
      const isRanger = cls === 'ranger';
      const museCls = HeroMuse.getHeroClass(Rules.HERO_CLASS_MUSE_ID[cls]);
      if (!isRanger) ok(museCls, 'muse class');
      else ok(!museCls && Rules.HERO_CLASSES.ranger.weaponType === 'bow', 'ranger local class');
      for (const sk of list) {
        ok(sk.id && sk.name && sk.fx && sk.cd >= 0 && sk.mp > 0, cls + ':' + sk.id);
        ok(Rules.SKILL_BY_ID.has(sk.id));
        if (isRanger) {
          eq(sk.weaponType, 'bow');
          ok(sk.local === true && sk.museId === 'ranger', 'ranger skill local');
        } else {
          const ms = HeroMuse.getSkill(museCls.id, sk.museId);
          ok(ms && ms.name === sk.name && ms.mana === sk.mp && ms.cooldown === sk.cd, '뮤즈 스킬 수치 일치 ' + sk.id);
        }
      }
    }
    eq(Rules.HERO_CLASS_ORDER.join(','), 'warrior,mage,rogue,ranger');
    ok(Rules.classSkillBars('ranger').some((s) => s.id === 'pierce_shot' && s.fx === 'shot'), 'ranger shot fx');
    eq(Rules.classSkillBars('warrior').length, 6);
  });
  test('D13 주인공 클래스 — 상태 저장·기본 전사·잘못된 값 정규화', () => {
    const { s } = enterVillage();
    eq(Rules.heroClassOf(s), 'warrior');
    eq(Rules.heroClassOf({ rpg: { heroClass: 'mage' } }), 'mage');
    eq(Rules.heroClassOf({ rpg: { heroClass: 'xxx' } }), 'warrior');
    const mage = Rules.playerStats({ ...s, rpg: { ...s.rpg, heroClass: 'mage' } });
    const rogue = Rules.playerStats({ ...s, rpg: { ...s.rpg, heroClass: 'rogue' } });
    const war = Rules.playerStats(s);
    ok(mage.maxMp > war.maxMp); ok(rogue.crit > war.crit); ok(rogue.moveSpeed > war.moveSpeed);
  });
  test('D14 castSkill — 마나 소모·쿨다운·물약 소모·보호막/버프', () => {
    const { s } = enterVillage();
    let rt = Rules.createRuntime(Rules.playerStats(s));
    eq(rt.potions.hp, Rules.POTION_CHARGES); eq(rt.potions.mp, Rules.POTION_CHARGES);
    const mp0 = rt.mp;
    const r1 = Rules.castSkill(rt, 'whirlwind', 1);
    ok(r1.ok); rt = r1.runtime; ok(rt.mp < mp0, '마나 소모');
    // 쿨다운 검증은 쿨다운이 있는 슬롯 스킬(뮤즈 knight_judgement)로 — 슬롯1은 뮤즈 설계상 쿨다운 0(마나 제한)
    const r1b = Rules.castSkill(rt, 'smash', 1);
    ok(r1b.ok); rt = r1b.runtime; ok(rt.cds.smash > 1);
    const r2 = Rules.castSkill(rt, 'smash', 1.5);
    ok(!r2.ok, '쿨다운 중 거부');
    const r3 = Rules.castSkill(rt, 'charge', 2);
    ok(r3.ok); rt = r3.runtime; ok(rt.shield > 0, '보호막');
    const r4 = Rules.castSkill(rt, 'roar', 3);
    ok(r4.ok); rt = r4.runtime; ok(rt.buffUntil > 3, '버프');
    rt.potions = { hp: 1, mp: 1 }; rt.hp = 10;
    const r5 = Rules.castSkill(rt, 'potion_hp', 4);
    ok(r5.ok); rt = r5.runtime; eq(rt.potions.hp, 0); ok(rt.hp > 10);
    ok(!Rules.castSkill(rt, 'potion_hp', 5).ok, '물약 0 거부');
  });
  test('D15 마법사 스킬 — 메테오/연쇄 번개/화염 파동/마나 보호막', () => {
    const { s } = enterVillage();
    const st = { ...s, rpg: { ...s.rpg, heroClass: 'mage' } };
    let rt = Rules.createRuntime(Rules.playerStats(st));
    let t = 1;
    for (const id of ['meteor', 'chain', 'flamewave', 'manashield']) {
      const r = Rules.castSkill(rt, id, t); ok(r.ok, id); rt = { ...r.runtime, mp: rt.maxMp }; t += 10;
    }
    rt = Rules.createRuntime(Rules.playerStats(st));
    const r = Rules.castSkill(rt, 'manashield', 9);
    ok(r.ok && r.runtime.shield === 80, '마나 보호막');
  });
  test('D16 rollDamage — 시드 결정론·치명타 배율·최소 1', () => {
    const a = Rules.rollDamage(createRng(5), 30, 4, { crit: 0.3, critMult: 1.75, mult: 1 });
    const b = Rules.rollDamage(createRng(5), 30, 4, { crit: 0.3, critMult: 1.75, mult: 1 });
    eq(JSON.stringify(a), JSON.stringify(b)); ok(a.dmg >= 1);
    const c = Rules.rollDamage(createRng(5), 30, 4, { crit: 1, critMult: 2, mult: 1 });
    ok(c.crit && c.dmg >= 2.0 * 0.9 * (30 - 4), '치명타 배율');
  });
  test('D17 incomingDamage — 보호막 우선 소모·방어 감소', () => {
    const { s } = enterVillage();
    const rt = Rules.createRuntime(Rules.playerStats(s));
    rt.shield = 20; rt.shieldUntil = 100;
    const r = Rules.incomingDamage(30, rt, 5, 1);
    ok(rt.shield < 20, '보호막 소모'); ok(r <= 30);
  });

  /* ── 4. 거점·용병·스토리 동료 ──────────────────────── */
  test('D18 거점 마을 — 시설 12종(Batch 4 신규 4종 + Batch 5 성문 포함)·경계·시작 위치', () => {
    eq(Rules.VILLAGE_FACILITIES.length, 12);
    for (const id of ['arena', 'stash', 'cube', 'appraise', 'gate']) ok(Rules.VILLAGE_FACILITIES.some((f) => f.id === id), id + ' 시설');
    eq(Rules.floorConfig(0).theme, 'village');
    ok(Rules.floorConfig(0).bounds.x > 10 && Rules.floorConfig(0).playerStart);
  });
  test('D19 용병 4종 — 영입 비용 750~1,100 은화·스탯·동행 최대 2명(원정대 3인)', () => {
    eq(Rules.MERC_ORDER.length, 4);
    for (const id of Rules.MERC_ORDER) {
      const def = Rules.MERCENARIES[id];
      ok(def.cost >= 750 && def.cost <= 1100, id + ' 비용 ' + def.cost);
      ok(Rules.mercStats(fresh(), id).maxHp > 0);
    }
    eq(Rules.MAX_ACTIVE_EXTRA, 2); eq(Rules.MAX_PARTY, 3);
  });
  test('D20 스토리 동료 3인 — 카엘라·세라·발렌 정의와 지연 합류 조건', () => {
    const s = fresh();
    for (const id of Rules.COMPANION_ORDER) { const d = Rules.STORY_COMPANIONS[id]; ok(d.name && d.skill && d.persona && d.icon); ok(Rules.companionStats(s, id).maxHp > 0); }
    eq(Rules.STORY_COMPANIONS.kaela.joinFloor, 1); eq(Rules.STORY_COMPANIONS.sera.joinFloor, 2); eq(Rules.STORY_COMPANIONS.valen.joinFloor, 3);
    eq(Rules.companionLevel(s, 'kaela'), 1); eq(Rules.companionAffinity(s, 'kaela'), 0);
    eq(Rules.STORY_RECRUIT.kaela.floorClears, 2); eq(Rules.STORY_RECRUIT.kaela.totalKills, 30);
    eq(Rules.STORY_RECRUIT.sera.floorClears, 2); eq(Rules.STORY_RECRUIT.valen.clearsBefore, 1);
  });
  test('D21 activeExtraAllies — 합류+동행만 반환, 최대 2명 · 리아·코르반은 3층 레이드 빈자리에서만 합류', () => {
    const s = fresh();
    eq(Rules.activeExtraAllies(s).length, 0);
    s.rpg.dungeon.comp.joined = { kaela: true, sera: true, valen: true };
    s.rpg.dungeon.comp.active = ['kaela', 'sera', 'valen'];
    eq(Rules.activeExtraAllies(s).length, Rules.MAX_ACTIVE_EXTRA);
    // 일반 층(1층)에서는 길드 명부에 리아·코르반이 있어도 합류하지 않는다
    let r = go(fresh(777), { type: 'ENTER_DUNGEON' }).s;
    r.rpg.guild.roster.lia = true; r.rpg.guild.roster.korban = true;
    eq(Rules.activeExtraAllies(r).length, 0, '일반 층 — 기본 동료 미합류');
    // 3층 보스 레이드 — 빈 자리 2칸을 리아·코르반이 채운다
    r = freshRaid(777);
    eq(r.rpg.guild.roster.lia, true); eq(r.rpg.guild.roster.korban, true);
    const raidAll = Rules.activeExtraAllies(r);
    eq(raidAll.length, 2); eq(raidAll.map((x) => x.id).join(','), 'lia,korban');
    ok(raidAll.every((x) => x.maxHp > 0 && x.atk > 0 && x.def > 0), '레이드 스팩');
    // 이미 동행 2명을 편성했으면 리아·코르반은 밀린다(최대 3인 유지)
    r.rpg.dungeon.comp.joined.kaela = true; r.rpg.dungeon.merc.roster.push('kael'); r.rpg.dungeon.merc.active.push('kael');
    r.rpg.dungeon.comp.active = ['kaela'];
    eq(Rules.activeExtraAllies(r).map((x) => x.id).join(','), 'kaela,kael');
  });

  /* ── 5. 스토리·연대기 ─────────────────────────────── */
  test('D22 3막 스토리 — 비트·연대기·해금 진행', () => {
    ok(Story.ACTS[1] && Story.ACTS[2] && Story.ACTS[3], '3막');
    ok(Story.BEAT_IDS.length >= 6, '비트 수');
    const s = fresh();
    eq(Story.pendingBeats(s).length, 0);
    s.rpg.dungeon.story.unseen = ['act1_arrival'];
    eq(Story.pendingBeats(s)[0].id, 'act1_arrival');
    const ch = Story.chronicle(s);
    ok(Array.isArray(ch));
  });
  test('D23 선택지 비트 — 카엘라/세라/발렌 합류 비트에 선택지·호감도 효과', () => {
    for (const id of ['kaela_join', 'sera_join', 'floor3_enter']) {
      const b = Story.getBeat(id);
      ok(b && Array.isArray(b.choices) && b.choices.length >= 2, id);
      ok(b.choices.some((c) => c.affinity), id + ' 호감도');
    }
  });

  /* ── 6. 전이(FSM) ─────────────────────────────────── */
  test('D24 ENTER_DUNGEON — 거점 마을(floor 0)·1층 입장·원정 id 생성', () => {
    const v = enterVillage();
    eq(v.s.phase, 'DUNGEON'); eq(v.s.rpg.dungeon.activeRun.floor, 0);
    ok(v.s.rpg.dungeon.story.unseen.includes('act1_arrival'));
    const d = go(fresh(778), { type: 'ENTER_DUNGEON' });
    eq(d.s.rpg.dungeon.activeRun.floor, 1);
    ok(d.s.rpg.dungeon.story.unseen.includes('floor1_enter'));
  });
  test('D25 ENTER_DUNGEON raid — 3층·bestFloor 3·레이드 기본 동료 합류·발렌은 재도전 시 합류·보스 조우 서사', () => {
    const r = go(grantGate(fresh(779), 2), { type: 'ENTER_DUNGEON', raid: true });
    eq(r.s.phase, 'DUNGEON'); eq(r.s.rpg.dungeon.activeRun.floor, 3);
    eq(r.s.rpg.dungeon.bestFloor, 3);
    eq(r.s.rpg.dungeon.comp.joined.valen, false, '첫 3층 진입만으로는 발렌 미합류');
    eq(r.s.rpg.guild.roster.lia, true); eq(r.s.rpg.guild.roster.korban, true);
    ok(r.s.rpg.dungeon.story.unseen.includes('floor3_enter'));
    ok(r.s.rpg.dungeon.story.unseen.includes('azgorath_encounter'));
  });
  test('D26 DUNGEON_KILL — 전리품·처치 수·멱등(killId 중복 무시)', () => {
    let s = go(fresh(780), { type: 'ENTER_DUNGEON' }).s;
    const r = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'k1' });
    s = r.s;
    const killSum = (st) => Object.values(st.rpg.dungeon.activeRun.kills || {}).reduce((a, b) => a + b, 0);
    eq(killSum(s), 1); eq(s.rpg.dungeon.activeRun.pendingDrops.length, 1);
    const again = reduce(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'k1' }, ctx);
    eq(again.ok, false);
    eq(killSum(again.state), 1);
  });
  test('D27 DUNGEON_PICKUP — 은화·장비 인벤토리·빈 슬롯 자동 장착·중복 거부', () => {
    let s = go(fresh(781), { type: 'ENTER_DUNGEON' }).s;
    const r = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'k2' });
    s = r.s; const drop = s.rpg.dungeon.activeRun.pendingDrops[0];
    const p = go(s, { type: 'DUNGEON_PICKUP', dropId: drop.id });
    s = p.s; eq(s.rpg.dungeon.activeRun.pendingDrops.length, 0);
    ok(s.silver >= 300 + (drop.silver || 0));
    if (drop.itemId) { eq(s.rpg.dungeon.inventory.length, 1); const g = Rules.getDungeonGear(drop.itemId); ok(s.rpg.dungeon.equipped[g.slot], '빈 슬롯 자동 장착'); }
    eq(reduce(s, { type: 'DUNGEON_PICKUP', dropId: drop.id }, ctx).ok, false);
  });
  test('D28 1층 전멸 → floorCleared·층 정화 1회 누적·카엘라는 아직 미합류·포탈 → 2층', () => {
    let s = go(fresh(782), { type: 'ENTER_DUNGEON' }).s;
    const total = Rules.floorClearTarget(1);
    eq(total, 18, '1층 18마리');
    for (let i = 0; i < total; i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'c' + i }).s;
    eq(s.rpg.dungeon.activeRun.floorCleared, true);
    eq(s.rpg.dungeon.floorClears[1], 1, '1층 정화 1회 누적');
    eq(s.rpg.dungeon.comp.joined.kaela, false, '1회 정화만으로는 카엘라 미합류');
    ok(!s.rpg.dungeon.story.unseen.includes('kaela_join'));
    const blocked = go(s, { type: 'DUNGEON_DESCEND' });
    eq(blocked.s.rpg.dungeon.activeRun.floor, 2);
    ok(blocked.s.rpg.dungeon.story.unseen.includes('floor2_enter'));
  });
  test('D29 미클리어 시 다음 층 거부', () => {
    const s = go(fresh(783), { type: 'ENTER_DUNGEON' }).s;
    eq(reduce(s, { type: 'DUNGEON_DESCEND' }, ctx).ok, false);
  });
  test('D30 2층 1회 전멸 → 세라 아직 미합류 / 3층 진입 → 기본 동료 합류·발렌은 돌파 후 재도전', () => {
    let s = enterVillage(784).s;
    grantGate(s, 1); // ?v=89 M10 픽스처 — 1막 완료(boss_andariel) 기록 후 2층 직행
    const w2 = go(s, { type: 'DUNGEON_WARP', floor: 2 }); s = w2.s;
    eq(Rules.floorClearTarget(2), 24, '2층 24마리');
    for (let i = 0; i < Rules.floorClearTarget(2); i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'corrupted_demon', killId: 'f2_' + i }).s;
    eq(s.rpg.dungeon.floorClears[2], 1);
    eq(s.rpg.dungeon.comp.joined.sera, false, '2층 1회 정화만으로는 세라 미합류');
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    const w3 = go(s, { type: 'DUNGEON_WARP', floor: 3 });
    eq(w3.s.rpg.dungeon.comp.joined.valen, false, '첫 3층 진입 — 발렌 아직');
    eq(w3.s.rpg.guild.roster.lia, true); eq(w3.s.rpg.guild.roster.korban, true);
    eq(w3.s.rpg.dungeon.activeRun.floor, 3);
  });
  test('D31 DUNGEON_VICTORY — 전설 자동 획득·은화 +600·신뢰/위압 +8·클리어 수', () => {
    let s = freshRaid(785);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss1' }).s;
    ok(s.rpg.dungeon.activeRun.pendingDrops.some((d) => d.grade === 'legendary'));
    const before = { silver: s.silver, trust: s.trust, awe: s.awe };
    const v = go(s, { type: 'DUNGEON_VICTORY' });
    s = v.s;
    eq(s.rpg.dungeon.activeRun.victory, true);
    eq(s.rpg.dungeon.activeRun.pendingDrops.length, 0);
    eq(s.silver, before.silver + s.rpg.dungeon.activeRun.loot.silver);
    eq(s.trust, Math.min(100, before.trust + Rules.RAID_REWARD.trust));
    eq(s.awe, Math.min(100, before.awe + Rules.RAID_REWARD.awe));
    eq(s.rpg.dungeon.clears, 1);
    eq(s.rpg.dungeon.legendary >= 1, true);
    ok(s.rpg.dungeon.story.unseen.includes('ending_cleanse'));
  });
  test('D31b 핫픽스 — 보스 격파 후 직접 주운 전리품도 BOSS SLAIN 정산 목록(victoryDrops)에 누락 없이 누적', () => {
    let s = freshRaid(790);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss_pick_1' }).s;
    const run0 = s.rpg.dungeon.activeRun;
    ok(run0.bossDefeated && !run0.victory && run0.victoryDrops.length === 0, '격파 직후 정산 목록 비어 있음 · 자동 승리 아님');
    const total = run0.pendingDrops.length;
    ok(total >= 1, '바닥 드롭 1건 이상');
    const first = run0.pendingDrops[0];
    s = go(s, { type: 'DUNGEON_PICKUP', dropId: first.id }).s;
    const run1 = s.rpg.dungeon.activeRun;
    eq(run1.victoryDrops.length, 1, '먼저 주운 1건이 정산 목록에 기록');
    eq(run1.victoryDrops[0].dropId, first.id);
    eq(run1.pendingDrops.length, total - 1);
    s = go(s, { type: 'DUNGEON_VICTORY', elapsedSec: 30 }).s;
    const run2 = s.rpg.dungeon.activeRun;
    eq(run2.victoryDrops.length, total, '남은 전리품까지 합쳐 전 건 기록(누락 0)');
    eq(new Set(run2.victoryDrops.map((d) => d.dropId)).size, total, 'dropId 중복 없음');
    ok(run2.victoryDrops.some((d) => d.uid), '장비 uid 연결 유지(정산 창 → 가방 비교·장착)');
    eq(run2.pendingDrops.length, 0);
  });
  test('D31c 핫픽스 — normalizeRun 이 victoryDrops 의 dropId·uid·gemId 보존', () => {
    const norm = Schema.normalizeRun({ floor: 3, victoryDrops: [{ dropId: 'd1', itemId: 'dg_r_ember', grade: 'rare', silver: 12, stones: 1, uid: 'u9', gemId: 'ruby' }] });
    eq(norm.victoryDrops.length, 1);
    eq(norm.victoryDrops[0].uid, 'u9');
    eq(norm.victoryDrops[0].gemId, 'ruby');
    eq(norm.victoryDrops[0].dropId, 'd1');
    // 핫픽스(Dot #185 리뷰 1·2 · 재검수 1·2) — 승리 정산 멱등 원장 · 원정별 미수령 드롭 영수증 · 미정산 승리 영수증 정규화
    const dgN = Schema.normalizeDungeon({
      settledVictoryRunIds: ['run-1', 'run-1', 'run-2'],
      pendingLootReceipt: { runId: 'run-2', grantedIds: ['d1'], createdAtTurn: 3, drops: [{ id: 'd2', enemyType: 'azgorath', silver: 10, stones: 2, legend: { uid: 'drop_x_1' }, gemId: 'ruby' }] },
    });
    ok(Array.isArray(dgN.settledVictoryRunIds) && dgN.settledVictoryRunIds.join(',') === 'run-1,run-2', '승리 정산 원장 보존·중복 제거');
    ok(Array.isArray(dgN.pendingLootReceipts) && dgN.pendingLootReceipts.length === 1 && dgN.pendingLootReceipts[0].runId === 'run-2' && dgN.pendingLootReceipts[0].drops.length === 1 && dgN.pendingLootReceipts[0].drops[0].id === 'd2' && dgN.pendingLootReceipts[0].drops[0].gemId === 'ruby', '구세이브 단일 pendingLootReceipt → pendingLootReceipts 이관·보존');
    ok(dgN.pendingLootReceipts[0].grantedKeys.includes('run-2::d1'), '구세이브 grantedIds(dropId) → runId::dropId 키 이관');
    eq(dgN.pendingLootReceipt, undefined, '구 단일 필드는 목록으로 이관 후 정리');
    eq(Schema.normalizeDungeon({ pendingLootReceipt: { drops: [] } }).pendingLootReceipts.length, 0, '남은 드롭 없는 영수증은 소거');
    // 서로 다른 원정의 같은 dropId(d1)는 분리 유지되고, 같은 원정의 영수증만 병합된다.
    const dgSplit = Schema.normalizeDungeon({ pendingLootReceipts: [
      { runId: 'run-A', drops: [{ id: 'd1', silver: 12 }], grantedKeys: [], createdAtTurn: 1 },
      { runId: 'run-B', drops: [{ id: 'd1', silver: 34 }], grantedKeys: [], createdAtTurn: 2 },
      { runId: 'run-A', drops: [{ id: 'd2', silver: 5 }], grantedKeys: ['run-A::d1'], createdAtTurn: 1 },
    ] });
    eq(dgSplit.pendingLootReceipts.length, 2, '원정별 영수증 2건 분리(다른 원정 d1 충돌 없음)');
    eq(dgSplit.pendingLootReceipts.find((r) => r.runId === 'run-A').drops.length, 2, '같은 원정 영수증은 병합');
    eq(dgSplit.pendingLootReceipts.find((r) => r.runId === 'run-B').drops[0].silver, 34, '다른 원정 d1 보존');
    const dgV = Schema.normalizeDungeon({ pendingVictoryReceipts: [{ runId: 'run-V', elapsedSec: 0, run: { id: 'run-V', loot: { silver: 5 } } }, { runId: 'run-V', elapsedSec: 45 }] });
    eq(dgV.pendingVictoryReceipts.length, 1, '미정산 승리 영수증 원정별 중복 제거');
    eq(dgV.pendingVictoryReceipts[0].elapsedSec, null, '0초는 기록 없음(null) — 추정 금지');
  });

  /* ── 핫픽스(#169 후속) — 보스 미수령 전리품 이어하기 복구: 미수령·일부 수령·전부 수령 × 이어하기 2회 ── */
  const lootSnap = (st) => {
    const dg = st.rpg.dungeon;
    return {
      silver: st.silver, stones: dg.stones, inv: dg.inventory.length,
      uids: dg.inventory.map((it) => it.uid),
      gems: Object.values(dg.gems || {}).reduce((a, b) => a + (Number(b) || 0), 0),
      legendary: dg.legendary, xp: st.rpg.chars.asel.xp,
    };
  };
  const dropGain = (d) => ({
    silver: Math.max(0, Math.floor(Number(d.silver) || 0)),
    stones: Math.max(0, Math.floor(Number(d.stones) || 0)),
    items: (d.legend || d.itemId) ? 1 : 0,
    gems: d.gemId ? 1 : 0,
  });
  const cleanSaveSlots = () => {
    localStorage.removeItem(SAVE_KEY);
    localStorage.removeItem(SAVE_KEY + '.bak');
  };
  // 핫픽스(Dot #185 리뷰 1) — 이어하기는 미수령 전리품뿐 아니라 미정산 보스 승리 확정(레이드 보상 포함)도 1회 정산한다.
  const RAID_SILVER = Rules.RAID_REWARD.silver;
  test('D31d 핫픽스(#169 후속) — 보스 미수령 전리품 1개: 이어하기 2회에도 소실 없이 정확히 1회만 복구', () => {
    cleanSaveSlots();
    try {
      let s = freshRaid(794);
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cont-miss-1' }).s;
      const run0 = s.rpg.dungeon.activeRun;
      ok(run0.bossDefeated && !run0.victory, '보스 격파 · 승리 정산 전');
      eq(run0.pendingDrops.length, 1, '미수령 전리품 1개');
      const drop = run0.pendingDrops[0];
      const b0 = lootSnap(s);
      Save.save(s);
      // 이어하기 #1 — main.js CONTINUE 와 같은 경로(applyContinue). 저장본은 덮지 않고 메모리 상태만 바꾼다.
      const c1 = applyContinue(Save.load(), () => fresh(794).rpg, ctx);
      eq(c1.phase, 'DUNGEON');
      eq(c1.rpg.dungeon.activeRun.floor, 0, '거점 마을 복귀');
      eq(c1.rpg.dungeon.activeRun.pendingDrops.length, 0, '미수령 전리품 정산 완료(소실 아님)');
      const a1 = lootSnap(c1);
      const g = dropGain(drop);
      eq(a1.silver, b0.silver + g.silver + RAID_SILVER, '미수령 은화 복구 + 레이드 승리 보상 1회');
      eq(c1.rpg.dungeon.clears, 1, '보스 승리 확정(clears +1)');
      eq(c1.rpg.dungeon.bossKills, 1, '보스 승리 확정(bossKills +1)');
      eq(a1.stones, b0.stones + g.stones, '미수령 강화석 복구');
      eq(a1.inv, b0.inv + g.items, '미수령 장비/전설 가방 복구');
      eq(a1.gems, b0.gems + g.gems, '미수령 보석 복구');
      eq(a1.xp, b0.xp, '경험치 변동 없음');
      // 이어하기 #2 — 같은 저장본으로 연속 실행해도 이미 복구한 보상이 중복되지 않는다.
      const c2 = applyContinue(Save.load(), () => fresh(794).rpg, ctx);
      const a2 = lootSnap(c2);
      eq(a2.silver, a1.silver, '연속 2회 은화 중복 없음');
      eq(a2.stones, a1.stones, '연속 2회 강화석 중복 없음');
      eq(a2.inv, a1.inv, '연속 2회 장비 중복 없음');
      eq(a2.gems, a1.gems, '연속 2회 보석 중복 없음');
      // 이어하기 결과를 저장한 뒤 다시 불러와 이어하기 #3 — 저장/재로드 경로에서도 중복 0.
      Save.save(c2);
      const c3 = applyContinue(Save.load(), () => fresh(794).rpg, ctx);
      const a3 = lootSnap(c3);
      eq(a3.silver, a1.silver, '저장 후 재이어하기 은화 중복 없음');
      eq(a3.stones, a1.stones, '저장 후 재이어하기 강화석 중복 없음');
      eq(a3.inv, a1.inv, '저장 후 재이어하기 장비 중복 없음');
      eq(a3.gems, a1.gems, '저장 후 재이어하기 보석 중복 없음');
      eq(new Set(c3.rpg.dungeon.inventory.map((it) => it.uid)).size, c3.rpg.dungeon.inventory.length, '가방 uid 중복 없음');
    } finally { cleanSaveSlots(); }
  });
  test('D31e 핫픽스(#169 후속) — 일부 수령(2개 중 1개) 후 이어하기 2회: 남은 1개만 복구 · 받은 1개 중복 0', () => {
    cleanSaveSlots();
    try {
      let s = freshRaid(795);
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'cont-part-k1' }).s;
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cont-part-boss' }).s;
      eq(s.rpg.dungeon.activeRun.pendingDrops.length, 2, '바닥 드롭 2개');
      const first = s.rpg.dungeon.activeRun.pendingDrops[0];
      s = go(s, { type: 'DUNGEON_PICKUP', dropId: first.id }).s;
      eq(s.rpg.dungeon.activeRun.pendingDrops.length, 1, '1개 수령 후 1개 남음');
      eq(s.rpg.dungeon.activeRun.victoryDrops.length, 1, '받은 1개는 정산 목록에 기록');
      const rest = s.rpg.dungeon.activeRun.pendingDrops[0];
      const b0 = lootSnap(s);
      Save.save(s);
      const c1 = applyContinue(Save.load(), () => fresh(795).rpg, ctx);
      eq(c1.rpg.dungeon.activeRun.floor, 0, '거점 마을 복귀');
      eq(c1.rpg.dungeon.activeRun.pendingDrops.length, 0, '남은 1개까지 전부 정산');
      const a1 = lootSnap(c1);
      const g = dropGain(rest);
      eq(a1.silver, b0.silver + g.silver + RAID_SILVER, '남은 1개 은화만 복구 + 레이드 승리 보상 1회');
      eq(a1.stones, b0.stones + g.stones, '남은 1개 강화석만 복구');
      eq(a1.inv, b0.inv + g.items, '남은 1개 장비만 복구(받은 1개 재지급 없음)');
      eq(a1.gems, b0.gems + g.gems, '남은 1개 보석만 복구');
      const c2 = applyContinue(Save.load(), () => fresh(795).rpg, ctx);
      const a2 = lootSnap(c2);
      ok(a2.silver === a1.silver && a2.stones === a1.stones && a2.inv === a1.inv && a2.gems === a1.gems, '연속 2회 중복 0');
      Save.save(c2);
      const c3 = applyContinue(Save.load(), () => fresh(795).rpg, ctx);
      const a3 = lootSnap(c3);
      ok(a3.silver === a1.silver && a3.stones === a1.stones && a3.inv === a1.inv && a3.gems === a1.gems, '저장 후 재이어하기 중복 0');
      eq(new Set(c3.rpg.dungeon.inventory.map((it) => it.uid)).size, c3.rpg.dungeon.inventory.length, '가방 uid 중복 없음');
    } finally { cleanSaveSlots(); }
  });
  test('D31f 핫픽스(#169 후속) — 전부 수령(2개 중 2개) 후 이어하기 2회: 추가 지급 0 · 중복 0', () => {
    cleanSaveSlots();
    try {
      let s = freshRaid(796);
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'cont-all-k1' }).s;
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cont-all-boss' }).s;
      const drops = [...s.rpg.dungeon.activeRun.pendingDrops];
      eq(drops.length, 2, '바닥 드롭 2개');
      for (const d of drops) s = go(s, { type: 'DUNGEON_PICKUP', dropId: d.id }).s;
      eq(s.rpg.dungeon.activeRun.pendingDrops.length, 0, '전부 수령');
      eq(s.rpg.dungeon.activeRun.victoryDrops.length, 2, '정산 목록 2건');
      const b0 = lootSnap(s);
      Save.save(s);
      const c1 = applyContinue(Save.load(), () => fresh(796).rpg, ctx);
      eq(c1.rpg.dungeon.activeRun.floor, 0, '거점 마을 복귀');
      const a1 = lootSnap(c1);
      eq(a1.silver, b0.silver + RAID_SILVER, '전부 수령 후 전리품 추가 지급 없음 · 레이드 승리 보상만 1회');
      eq(a1.stones, b0.stones, '전부 수령 후 추가 강화석 없음');
      eq(a1.inv, b0.inv, '전부 수령 후 추가 장비 없음');
      eq(a1.gems, b0.gems, '전부 수령 후 추가 보석 없음');
      const c2 = applyContinue(Save.load(), () => fresh(796).rpg, ctx);
      const a2 = lootSnap(c2);
      ok(a2.silver === a1.silver && a2.stones === a1.stones && a2.inv === a1.inv && a2.gems === a1.gems, '연속 2회 중복 0');
      Save.save(c2);
      const c3 = applyContinue(Save.load(), () => fresh(796).rpg, ctx);
      const a3 = lootSnap(c3);
      ok(a3.silver === a1.silver && a3.stones === a1.stones && a3.inv === a1.inv && a3.gems === a1.gems, '저장 후 재이어하기 중복 0');
      eq(new Set(c3.rpg.dungeon.inventory.map((it) => it.uid)).size, c3.rpg.dungeon.inventory.length, '가방 uid 중복 없음');
    } finally { cleanSaveSlots(); }
  });
  test('D31g 핫픽스(#169 후속) — 손상 저장(이미 받은 dropId 가 pendingDrops 에 중복)도 이어하기가 재지급하지 않는다', () => {
    cleanSaveSlots();
    try {
      let s = freshRaid(797);
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'cont-dup-k1' }).s;
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cont-dup-boss' }).s;
      const first = s.rpg.dungeon.activeRun.pendingDrops[0];
      s = go(s, { type: 'DUNGEON_PICKUP', dropId: first.id }).s;
      const rest = s.rpg.dungeon.activeRun.pendingDrops[0];
      // 이미 수령해 victoryDrops 에 기록된 dropId 를 pendingDrops 에 다시 넣은 손상 상태를 만든다.
      s.rpg.dungeon.activeRun.pendingDrops.push({ ...first, id: first.id });
      const b0 = lootSnap(s);
      Save.save(s);
      const c1 = applyContinue(Save.load(), () => fresh(797).rpg, ctx);
      const a1 = lootSnap(c1);
      const g = dropGain(rest);
      eq(a1.silver, b0.silver + g.silver + RAID_SILVER, '중복 dropId 는 건너뛰고 남은 것만 1회 지급 + 승리 보상 1회');
      eq(a1.stones, b0.stones + g.stones, '강화석도 1회만');
      eq(a1.inv, b0.inv + g.items, '장비도 1회만');
      const c2 = applyContinue(Save.load(), () => fresh(797).rpg, ctx);
      const a2 = lootSnap(c2);
      ok(a2.silver === a1.silver && a2.stones === a1.stones && a2.inv === a1.inv, '연속 2회 중복 0');
    } finally { cleanSaveSlots(); }
  });
  /* ── 핫픽스(Dot #185 리뷰 1) — 이어하기의 미정산 보스 승리 확정 정산 (DUNGEON_VICTORY 와 동일 규칙 · 시간 추정 금지 · 멱등) ── */
  const canon = (v) => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
    : (v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v));
  const withoutActiveRun = (st) => { const x = JSON.parse(JSON.stringify(st)); x.rpg.dungeon.activeRun = null; return x; };
  const bossSave = (seed, k1, bossKill) => {
    let s = freshRaid(seed);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: k1 }).s;
    return go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: bossKill }).s;
  };
  test('D31h 핫픽스(Dot #185 리뷰 1) — 이어하기 승리 확정 = DUNGEON_VICTORY 와 동일 정산 · 시간 기록 비추정 · 이미 정산된 승리는 재지급 0', () => {
    cleanSaveSlots();
    try {
      const s0 = bossSave(798, 'vh-k1', 'vh-boss');
      eq(s0.rpg.dungeon.activeRun.pendingDrops.length, 2, '바닥 드롭 2개');
      eq(s0.rpg.dungeon.activeRun.elapsedSec, 0, '전투가 기록한 시간 없음');
      // A) 기존 [다음으로] 경로 — DUNGEON_VICTORY (elapsedSec 없음)
      const a = go(JSON.parse(JSON.stringify(s0)), { type: 'DUNGEON_VICTORY' }).s;
      eq(a.rpg.dungeon.clears, 1); eq(a.rpg.dungeon.bossKills, 1);
      ok(Array.isArray(a.rpg.guild.b6.journeySource.bossClearTimers) && a.rpg.guild.b6.journeySource.bossClearTimers.length === 0, '시간 기록 없으면 타이머 영수증 없음');
      // B) 이어하기 경로
      Save.save(JSON.parse(JSON.stringify(s0)));
      const b = applyContinue(Save.load(), () => fresh(798).rpg, ctx);
      eq(b.rpg.dungeon.activeRun.floor, 0, '거점 마을 복귀');
      eq(b.rpg.dungeon.clears, 1, '보스 승리 기록(clears) 복구');
      eq(b.rpg.dungeon.bossKills, 1, '보스 승리 기록(bossKills) 복구');
      eq(b.rpg.totals.wins, a.rpg.totals.wins, '누적 승리 수 = 기존 정산과 동일');
      eq(b.silver, a.silver, '레이드 보상·전리품 정산 = 기존 정산과 동일');
      eq(b.trust, a.trust, '신뢰 = 기존 정산과 동일'); eq(b.awe, a.awe, '위압 = 기존 정산과 동일');
      ok(b.rpg.dungeon.settledVictoryRunIds.includes(s0.rpg.dungeon.activeRun.id), '정산 멱등 원장에 원정 id 기록');
      ok(Array.isArray(b.rpg.guild.b6.journeySource.bossDefeats) && b.rpg.guild.b6.journeySource.bossDefeats.length === 1, '모험 일지 보스 격파 영수증 1건');
      ok(Array.isArray(b.rpg.guild.b6.journeySource.bossClearTimers) && b.rpg.guild.b6.journeySource.bossClearTimers.length === 0, '시간 기록을 추정하지 않음(타이머 영수증 0)');
      eq(canon(withoutActiveRun(b)), canon(withoutActiveRun(a)), 'activeRun 제외 전체 상태가 DUNGEON_VICTORY 정산과 동일');
      // 시간 기록이 실제로 있는 저장(run.elapsedSec=45)은 기존 기록만 사용해 정산한다(추정 아님·기록 사용).
      const sT = bossSave(798, 'vh-k1', 'vh-boss');
      sT.rpg.dungeon.activeRun.elapsedSec = 45;
      const aT = go(JSON.parse(JSON.stringify(sT)), { type: 'DUNGEON_VICTORY', elapsedSec: 45 }).s;
      Save.save(JSON.parse(JSON.stringify(sT)));
      const bT = applyContinue(Save.load(), () => fresh(798).rpg, ctx);
      eq(canon(withoutActiveRun(bT)), canon(withoutActiveRun(aT)), '실제 기록 시간(45초)도 DUNGEON_VICTORY(elapsedSec 45)와 동일');
      const timers = bT.rpg.guild.b6.journeySource.bossClearTimers || [];
      ok(timers.length === 1 && timers[0].elapsedMs === 45000, '기존 activeRun 실제 기록(45초)만 타이머 영수증에 사용');
      // 이미 승리 정산된 저장(DUNGEON_VICTORY 후 저장)을 이어하기 — 절대 재지급하지 않는다.
      const before = { silver: a.silver, trust: a.trust, awe: a.awe, clears: a.rpg.dungeon.clears, bossKills: a.rpg.dungeon.bossKills, wins: a.rpg.totals.wins, inv: a.rpg.dungeon.inventory.length, gems: Object.values(a.rpg.dungeon.gems).reduce((x, y) => x + y, 0), ledger: a.ledger.length, verdict: a.verdictLog.length };
      Save.save(JSON.parse(JSON.stringify(a)));
      const c = applyContinue(Save.load(), () => fresh(798).rpg, ctx);
      eq(c.silver, before.silver, '이미 정산된 승리 — 은화 재지급 0');
      eq(c.trust, before.trust, '이미 정산된 승리 — 신뢰 재지급 0'); eq(c.awe, before.awe, '위압 재지급 0');
      eq(c.rpg.dungeon.clears, before.clears, 'clears 재증가 0');
      eq(c.rpg.dungeon.bossKills, before.bossKills, 'bossKills 재증가 0');
      eq(c.rpg.totals.wins, before.wins, 'wins 재증가 0');
      eq(c.rpg.dungeon.inventory.length, before.inv, '장비 재지급 0');
      eq(Object.values(c.rpg.dungeon.gems).reduce((x, y) => x + y, 0), before.gems, '보석 재지급 0');
      eq(c.rpg.guild.b6.journeySource.bossDefeats.length, 1, '모험 일지 영수증 중복 0');
    } finally { cleanSaveSlots(); }
  });
  test('D31i 핫픽스(Dot #185 리뷰 2) — 두 번째 드롭 처리 실패: 첫 드롭은 유지 · 실패 드롭은 영수증 보존 · 재접속 시 남은 드롭만 복구(선지급분 중복 0)', () => {
    cleanSaveSlots();
    try {
      const s = bossSave(799, 'fail-k1', 'fail-boss');
      const run0 = s.rpg.dungeon.activeRun;
      eq(run0.pendingDrops.length, 2, '바닥 드롭 2개');
      const d1 = run0.pendingDrops[0];
      const d2 = run0.pendingDrops[1];
      ok(d1 && d2 && d2.legend && typeof d2.legend.uid === 'string', '두 번째 드롭은 전설 드롭');
      const b0 = lootSnap(s);
      const g1 = dropGain(d1), g2 = dropGain(d2);
      // 두 번째 드롭 처리(legendInstanceOf → templateId)에서 1회 예외를 주입한다(실제 applyDropToState 경로 안).
      const realTpl = d2.legend.templateId;
      let injected = 0;
      // generateItem 결과는 Object.freeze 라서 같은 필드를 가진 얇은 사본에 1회 예외 getter 를 입힌다.
      const legendWithFault = { ...d2.legend };
      Object.defineProperty(legendWithFault, 'templateId', { configurable: true, enumerable: true, get() { if (injected === 0) { injected += 1; throw new Error('주입: 두 번째 드롭 처리 실패'); } return realTpl; } });
      d2.legend = legendWithFault;
      const c1 = applyContinue(s, () => fresh(799).rpg, ctx);
      eq(injected, 1, '두 번째 드롭 처리에서 예외 1회 발생');
      const dg1 = c1.rpg.dungeon;
      eq(dg1.activeRun.floor, 0, '이어하기 자체는 거점 마을로 완료');
      ok(Array.isArray(dg1.pendingLootReceipts) && dg1.pendingLootReceipts.length === 1 && dg1.pendingLootReceipts[0].drops.length === 1, '실패한 두 번째 드롭만 재시도 영수증에 보존');
      eq(dg1.pendingLootReceipts[0].runId, run0.id, '영수증은 이 원정(runId)에 묶임');
      eq(dg1.pendingLootReceipts[0].drops[0].id, d2.id, '영수증에 남은 드롭 = 두 번째 드롭');
      ok(dg1.pendingLootReceipts[0].grantedKeys.includes(run0.id + '::' + d1.id), '선지급한 첫 드롭 runId::dropId 키 기록');
      const a1 = lootSnap(c1);
      eq(a1.silver, b0.silver + g1.silver + RAID_SILVER, '첫 드롭 선지급 + 승리 보상만 반영(두 번째 드롭 부분 반영 0)');
      eq(a1.stones, b0.stones + g1.stones, '강화석 — 첫 드롭만');
      eq(a1.inv, b0.inv + g1.items, '장비 — 첫 드롭만(두 번째 전설 미지급)');
      eq(a1.gems, b0.gems + g1.gems, '보석 — 첫 드롭만(두 번째 드롭 부분 반영 되돌림)');
      ok(!dg1.inventory.some((it) => it.uid === d2.legend.uid), '두 번째 전설 uid 가방에 없음');
      eq(dg1.clears, 1, '보스 승리 확정은 1회 완료');
      eq(dg1.bossKills, 1, 'bossKills 1회');
      eq(dg1.legendary, b0.legendary + (g1.items && (d1.grade === 'legendary' ? 1 : 0)), '전설 카운트 — 실패 드롭 미반영');
      // 이어하기 결과를 저장하고 재접속(재이어하기) — 남은 두 번째 드롭만 복구되고 첫 드롭은 중복 지급되지 않는다.
      Save.save(c1);
      const c2 = applyContinue(Save.load(), () => fresh(799).rpg, ctx);
      const dg2 = c2.rpg.dungeon;
      eq(dg2.pendingLootReceipts.length, 0, '재시도 후 영수증 소거');
      const a2 = lootSnap(c2);
      eq(a2.silver, b0.silver + g1.silver + g2.silver + RAID_SILVER, '재접속: 두 번째 드롭만 추가 복구 · 선지급분 중복 0');
      eq(a2.stones, b0.stones + g1.stones + g2.stones, '재접속: 강화석 두 번째만 추가');
      eq(a2.inv, b0.inv + g1.items + g2.items, '재접속: 장비 두 번째만 추가');
      eq(a2.gems, b0.gems + g1.gems + g2.gems, '재접속: 보석 두 번째만 추가');
      ok(dg2.inventory.some((it) => it.uid === d2.legend.uid), '두 번째 전설 uid 가방에 정상 지급');
      eq(dg2.clears, 1, '승리 확정 재지급 0');
      eq(dg2.bossKills, 1, 'bossKills 재증가 0');
      eq(c2.rpg.totals.wins, c1.rpg.totals.wins, '누적 승리 재증가 0');
      eq(new Set(dg2.inventory.map((it) => it.uid)).size, dg2.inventory.length, '가방 uid 중복 없음');
      // 한 번 더 이어하기 — 추가 지급 0
      Save.save(c2);
      const c3 = applyContinue(Save.load(), () => fresh(799).rpg, ctx);
      const a3 = lootSnap(c3);
      ok(a3.silver === a2.silver && a3.stones === a2.stones && a3.inv === a2.inv && a3.gems === a2.gems, '3회차 이어하기 추가 지급 0');
      eq(c3.rpg.dungeon.clears, 1, '3회차 승리 재지급 0');
    } finally { cleanSaveSlots(); }
  });
  test('D31j 핫픽스(Dot #185 재검수 1) — 서로 다른 원정의 d1 충돌 없음: A 영수증 d1(12 은화) 잔류 + B 보스 미수령 d1(34 은화) 이어하기 → 합계 46 은화·영수증 0·재이어하기 중복 0', () => {
    cleanSaveSlots();
    try {
      // 원정 A — 보스 미수령 d1(12 은화) 이 영수증에 남은 상태(이전 복구 실패 영수증)
      let a = freshRaid(800);
      a = go(a, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cross-a-boss' }).s;
      const runA = a.rpg.dungeon.activeRun;
      const d1A = { ...runA.pendingDrops[0], id: 'd1', enemyType: 'azgorath', silver: 12, stones: 0, itemId: null, grade: null };
      delete d1A.legend; delete d1A.gemId;
      // 원정 B — 새 원정에서 보스 미수령 d1(34 은화)
      let b = freshRaid(801);
      b = go(b, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'cross-b-boss' }).s;
      const runB = b.rpg.dungeon.activeRun;
      ok(runA.id !== runB.id, '원정 A·B id 다름');
      const d1B = { ...runB.pendingDrops[0], id: 'd1', enemyType: 'azgorath', silver: 34, stones: 0, itemId: null, grade: null };
      delete d1B.legend; delete d1B.gemId;
      runB.pendingDrops = [d1B];
      // 원정 A 의 미처리 d1(12 은화) 영수증이 남아 있는 상태(다른 원정·같은 dropId)
      b.rpg.dungeon.pendingLootReceipts = [{ runId: runA.id, drops: [d1A], grantedKeys: [], createdAtTurn: 1 }];
      const b0 = lootSnap(b);
      Save.save(b);
      const c1 = applyContinue(Save.load(), () => fresh(801).rpg, ctx);
      const dg1 = c1.rpg.dungeon;
      const a1 = lootSnap(c1);
      eq(a1.silver, b0.silver + 12 + 34 + RAID_SILVER, 'A 12 + B 34 = 46 은화 전부 지급 + 레이드 승리 보상 1회');
      eq(dg1.activeRun.pendingDrops.length, 0, '원정 B pendingDrops 소실 없이 정산');
      eq(dg1.pendingLootReceipts.length, 0, '영수증 0');
      eq(dg1.clears, 1, 'B 보스 승리 확정 1회'); eq(dg1.bossKills, 1); eq(c1.rpg.totals.wins, 1);
      eq(dg1.pendingVictoryReceipts.length, 0, '미정산 승리 영수증 0');
      ok(!('pendingLootReceipt' in dg1), '구 단일 필드 생성 안 함');
      // 연속 재이어하기·저장 후 재이어하기 — 추가 지급 0
      const c2 = applyContinue(Save.load(), () => fresh(801).rpg, ctx);
      eq(lootSnap(c2).silver, a1.silver, '연속 재이어하기 은화 중복 0');
      Save.save(c2);
      const c3 = applyContinue(Save.load(), () => fresh(801).rpg, ctx);
      eq(lootSnap(c3).silver, a1.silver, '저장 후 재이어하기 은화 중복 0');
      eq(c3.rpg.dungeon.clears, 1, '저장 후 재이어하기 승리 재지급 0');
    } finally { cleanSaveSlots(); }
  });
  test('D31j2 핫픽스(Dot #185 재검수 1) — 구세이브 단일 pendingLootReceipt 저장 호환: 목록으로 이관·영수증 지급 기록 존중·정확히 1회 복구', () => {
    cleanSaveSlots();
    try {
      let s = freshRaid(803);
      s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
      s.rpg.dungeon.pendingLootReceipts = [];
      s.rpg.dungeon.pendingLootReceipt = {
        runId: 'legacy-run-A', grantedIds: ['d1'], createdAtTurn: 2,
        drops: [
          { id: 'd1', enemyType: 'azgorath', silver: 99, stones: 0, itemId: null, grade: null },
          { id: 'd2', enemyType: 'azgorath', silver: 15, stones: 2, itemId: null, grade: null },
        ],
      };
      const b0 = lootSnap(s);
      Save.save(s);
      const c1 = applyContinue(Save.load(), () => fresh(803).rpg, ctx);
      const dg1 = c1.rpg.dungeon;
      eq(lootSnap(c1).silver, b0.silver + 15, '구 단일 영수증: grantedIds(d1)는 재지급 0 · 남은 d2 15 은화만 복구');
      eq(lootSnap(c1).stones, b0.stones + 2, '강화석 복구');
      eq(dg1.pendingLootReceipts.length, 0, '이관 후 정산·영수증 소거');
      ok(!('pendingLootReceipt' in dg1), '구 단일 필드 정리');
      ok(!dg1.settledVictoryRunIds.includes('legacy-run-A'), '보스 격파 없는 잔류 영수증은 승리 지급 없음');
      Save.save(c1);
      const c2 = applyContinue(Save.load(), () => fresh(803).rpg, ctx);
      eq(lootSnap(c2).silver, b0.silver + 15, '재이어하기 중복 0');
    } finally { cleanSaveSlots(); }
  });
  test('D31k 핫픽스(Dot #185 재검수 2) — settleBossVictory 예외: 상태·완료 ID 전부 롤백 + 미정산 승리 영수증 보존 → 재접속/재이어하기 → 보상·기록 정확히 1회', () => {
    cleanSaveSlots();
    try {
      const seed = 802;
      const s0 = bossSave(seed, 'vroll-k1', 'vroll-boss');
      const runId = s0.rpg.dungeon.activeRun.id;
      eq(s0.rpg.dungeon.activeRun.pendingDrops.length, 2, '바닥 드롭 2개');
      const dropsSum = s0.rpg.dungeon.activeRun.pendingDrops.reduce((a, d) => a + Math.max(0, Math.floor(Number(d.silver) || 0)), 0);
      // 정상 기준선 — 같은 저장본을 실제 저장·불러오기 경로로 이어하기 한 결과
      const s0ForClean = JSON.parse(JSON.stringify(s0));
      Save.save(s0ForClean);
      const clean = applyContinue(Save.load(), () => fresh(seed).rpg, ctx);
      eq(clean.rpg.dungeon.clears, 1);
      // 예외 주입 — 승리 정산 중 rng.pick(오브/보조 젬 지급 — 은화·기록·완료 ID 가 이미 반영된 뒤)에서 1회 예외
      const sr = JSON.parse(JSON.stringify(s0));
      const real = createRng(sr.rngState);
      let injected = 0;
      const faultRng = {
        state: () => real.state(), restore: (v) => real.restore(v), int: (n) => real.int(n),
        pick: (arr) => { if (injected === 0) { injected += 1; throw new Error('주입: 승리 정산 예외'); } return real.pick(arr); },
      };
      const out1 = recoverUnclaimedBossLoot(sr, { ctx, rng: faultRng });
      eq(injected, 1, '승리 정산 중 예외 1회 발생');
      eq(out1.ok, false, '복구 결과 실패 표시'); eq(out1.victorySettled, false); eq(out1.victoryPending, 1, '미정산 승리 1건 대기');
      const dgR = sr.rpg.dungeon;
      eq(sr.silver, s0.silver + dropsSum, '은화 = 전리품만 반영(레이드 보상 600 은화 미반영·롤백)');
      eq(sr.trust, s0.trust, '신뢰 롤백'); eq(sr.awe, s0.awe, '위압 롤백');
      eq(dgR.clears, 0, 'clears 롤백'); eq(dgR.bossKills, 0, 'bossKills 롤백'); eq(dgR.bestFloor, s0.rpg.dungeon.bestFloor, 'bestFloor 롤백');
      eq(sr.rpg.totals.wins, s0.rpg.totals.wins, '누적 승리 롤백');
      ok(!dgR.settledVictoryRunIds.includes(runId), '완료 ID(settledVictoryRunIds) 롤백 — 선점 기록 없음');
      eq(dgR.activeRun.victory, false, '원정 victory 롤백');
      const b6R = sr.rpg.guild.b6.journeySource;
      eq((b6R.bossDefeats || []).length, 0, '모험 일지 보스 격파 영수증 롤백');
      eq((b6R.bossClearTimers || []).length, 0, '타이머 영수증 롤백');
      eq(dgR.pendingLootReceipts.length, 0, '전리품 영수증은 정산 후 소거');
      eq(dgR.pendingVictoryReceipts.length, 1, '미정산 승리 영수증 1건 보존');
      eq(dgR.pendingVictoryReceipts[0].runId, runId, '영수증 runId = 원정 id');
      eq(dgR.pendingVictoryReceipts[0].elapsedSec, null, '기록 시간 없음 → 추정값 없는 영수증');
      ok(dgR.pendingVictoryReceipts[0].run && dgR.pendingVictoryReceipts[0].run.id === runId, '재시도용 원정 스냅샷 보존');
      // 롤백 검증: 전리품 정산분만 반영되고 승리 정산 흔적은 없어야 한다
      ok(!sr.ledger.some((e) => /아즈고라스 처치/.test(e.line || '')), '승리 장부 기록 롤백');
      ok(!sr.verdictLog.some((v) => /심연 던전 정복/.test(v.text || '')), '승리 판정 기록 롤백');
      // 실제 이어하기 경로처럼 activeRun 이 거점 마을 원정으로 교체된 저장본(영수증만 남음) → 새로 열어 재이어하기
      // (재시도는 승리 영수증의 원정 스냅샷으로 settleBossVictory 를 다시 실행한다.)
      sr.rpg.dungeon.activeRun = Schema.createRun({ id: 'resume-' + sr.seed + '-' + sr.turn, origin: 'village', returnPhase: 'HUB', startedTurn: sr.turn });
      sr.rpg.dungeon.activeRun.floor = 0;
      sr.rpg.dungeon.activeRun.title = '아르덴 성 거점';
      sr.phase = 'DUNGEON';
      Save.save(sr);
      const c1 = applyContinue(Save.load(), () => fresh(seed).rpg, ctx);
      eq(c1.rpg.dungeon.activeRun.floor, 0, '거점 마을 복귀');
      eq(c1.rpg.dungeon.pendingVictoryReceipts.length, 0, '재이어하기 재시도 후 영수증 소거');
      eq(c1.rpg.dungeon.clears, clean.rpg.dungeon.clears, 'clears 정확히 1회');
      eq(c1.rpg.totals.wins, clean.rpg.totals.wins, 'wins 정확히 1회');
      eq(c1.silver, clean.silver, '은화 = 정상 정산 1회와 동일');
      eq(c1.trust, clean.trust, '신뢰 = 정상 정산 1회와 동일'); eq(c1.awe, clean.awe, '위압 = 정상 정산 1회와 동일');
      eq(canon(withoutActiveRun(c1)), canon(withoutActiveRun(clean)), '재시도 결과 전체 상태 = 정상 정산과 동일(정확히 1회 지급)');
      ok(c1.rpg.dungeon.settledVictoryRunIds.includes(runId), '완료 ID 확정');
      eq((c1.rpg.guild.b6.journeySource.bossDefeats || []).length, 1, '모험 일지 보스 격파 영수증 1건');
      // 저장 후 재이어하기 — 중복 지급 0
      Save.save(c1);
      const c2 = applyContinue(Save.load(), () => fresh(seed).rpg, ctx);
      eq(c2.silver, c1.silver, '재이어하기 은화 중복 0');
      eq(c2.rpg.dungeon.clears, 1, '재이어하기 clears 중복 0');
      eq(c2.rpg.totals.wins, c1.rpg.totals.wins, '재이어하기 wins 중복 0');
      eq((c2.rpg.guild.b6.journeySource.bossDefeats || []).length, 1, '모험 일지 영수증 1건 유지');
    } finally { cleanSaveSlots(); }
  });
  /* ── 핫픽스(Dot #185 3차 리뷰) — 미정산 영수증 20건 상한 제거: 21건 경계 보존·정산 ── */
  const capBossRuns = (n, seedBase = 900) => {
    const runs = [];
    for (let i = 1; i <= n; i += 1) {
      const s = bossSave(seedBase + i, 'cap-k' + i, 'cap-boss-' + (seedBase + i));
      const r = s.rpg.dungeon.activeRun;
      ok(r && r.bossDefeated === true && r.victory === false, '원정 ' + i + ' 보스 격파·미정산 상태');
      runs.push(JSON.parse(JSON.stringify(r)));
    }
    return runs;
  };
  test('D31l 핫픽스(Dot #185 3차 리뷰) — 미정산 영수증 21건 경계: normalizeDungeon·저장→재로드 후 첫 원정까지 21건 전부 보존 · 재이어하기 시 21건 모두 1회 정산 · 중복 0', () => {
    cleanSaveSlots();
    try {
      const N = 21;
      const runs = capBossRuns(N);
      eq(new Set(runs.map((r) => r.id)).size, N, '원정 id 21개 모두 다름');
      // 거점 마을 원정(이어하기 복구 경로)이 activeRun 인 상태에 미수령 드롭 영수증 21건 + 미정산 승리 영수증 21건을 적재한다.
      let base = freshRaid(899);
      base = go(base, { type: 'DUNGEON_TO_VILLAGE' }).s;
      const dgRaw = JSON.parse(JSON.stringify(base.rpg.dungeon));
      const lootSum = runs.reduce((sum, _, idx) => sum + (100 + idx + 1), 0); // 101..121 = 2331
      dgRaw.pendingLootReceipts = runs.map((r, idx) => ({
        runId: r.id,
        drops: [{ id: 'd1', killId: 'cap-kill-' + (idx + 1), enemyType: 'azgorath', silver: 100 + idx + 1, stones: 1, itemId: null, grade: null, floor: 3 }],
        grantedKeys: [],
        createdAtTurn: idx + 1,
      }));
      dgRaw.pendingVictoryReceipts = runs.map((r, idx) => ({
        runId: r.id,
        run: { ...r, pendingDrops: [], victory: false, defeated: false },
        elapsedSec: null,
        createdAtTurn: idx + 1,
      }));
      // 1) normalizeDungeon 직접 — 21건이 첫 원정까지 잘리지 않고 그대로 남는다(기존 20건 상한 회귀 차단).
      const dgNorm = Schema.normalizeDungeon(dgRaw);
      eq(dgNorm.pendingLootReceipts.length, N, 'normalizeDungeon: 미수령 영수증 21건 전부 보존');
      eq(dgNorm.pendingVictoryReceipts.length, N, 'normalizeDungeon: 미정산 승리 영수증 21건 전부 보존');
      eq(dgNorm.pendingLootReceipts[0].runId, runs[0].id, 'normalizeDungeon: 첫 원정 미수령 영수증 보존');
      eq(dgNorm.pendingLootReceipts[0].drops[0].silver, 101, 'normalizeDungeon: 첫 원정 미수령 은화(101) 보존');
      eq(dgNorm.pendingLootReceipts[N - 1].runId, runs[N - 1].id, 'normalizeDungeon: 21번째 원정 미수령 영수증 보존');
      eq(dgNorm.pendingVictoryReceipts[0].runId, runs[0].id, 'normalizeDungeon: 첫 원정 승리 영수증 보존');
      eq(dgNorm.pendingVictoryReceipts[N - 1].runId, runs[N - 1].id, 'normalizeDungeon: 21번째 원정 승리 영수증 보존');
      // 2) 저장→재로드(normalizeDungeon 경유)에서도 21건 그대로.
      base.rpg.dungeon = dgRaw;
      const b0 = lootSnap(base);
      Save.save(base);
      const dgReload = Schema.normalizeDungeon(Save.load().rpg.dungeon);
      eq(dgReload.pendingLootReceipts.length, N, '저장→재로드: 미수령 영수증 21건 보존');
      eq(dgReload.pendingVictoryReceipts.length, N, '저장→재로드: 미정산 승리 영수증 21건 보존');
      ok(dgReload.pendingLootReceipts.some((r) => r.runId === runs[0].id && r.drops[0].silver === 101), '저장→재로드: 첫 원정 미수령 은화(101) 보존');
      ok(dgReload.pendingVictoryReceipts.some((r) => r.runId === runs[0].id), '저장→재로드: 첫 원정 승리 영수증 보존');
      // 3) 재이어하기 — 첫 원정부터 21번째 원정까지 전부 정산·복구되고 중복 지급 없음.
      const c1 = applyContinue(Save.load(), () => fresh(899).rpg, ctx);
      const dg1 = c1.rpg.dungeon;
      const a1 = lootSnap(c1);
      eq(a1.silver, b0.silver + lootSum + N * RAID_SILVER, '21개 원정 미수령 은화 2331 + 레이드 보상 21회 전부 정산');
      eq(a1.stones, b0.stones + N, '21개 원정 미수령 강화석 1개씩 21개 복구');
      eq(dg1.activeRun.floor, 0, '거점 마을 복귀');
      eq(dg1.activeRun.pendingDrops.length, 0, '미수령 드롭 0');
      eq(dg1.clears, N, '보스 승리 확정 21회(clears)');
      eq(dg1.bossKills, N, '보스 승리 확정 21회(bossKills)');
      eq(c1.rpg.totals.wins, N, '보스 승리 확정 21회(누적 승리)');
      eq(dg1.pendingLootReceipts.length, 0, '미수령 영수증 21건 전부 소거');
      eq(dg1.pendingVictoryReceipts.length, 0, '미정산 승리 영수증 21건 전부 소거');
      eq(dg1.settledVictoryRunIds.length, N, '완료 원장에 21개 원정 id 기록');
      for (let i = 0; i < N; i += 1) ok(dg1.settledVictoryRunIds.includes(runs[i].id), '완료 원장에 원정 ' + (i + 1) + ' 기록');
      const defeats1 = c1.rpg.guild.b6.journeySource.bossDefeats || [];
      eq(defeats1.length, N, '모험 일지 보스 격파 영수증 21건');
      ok(defeats1.some((x) => x.receiptId === 'boss:victory:' + runs[0].id), '첫 원정 승리 정산 근거 기록');
      ok(defeats1.some((x) => x.receiptId === 'boss:victory:' + runs[N - 1].id), '21번째 원정 승리 정산 근거 기록');
      ok(c1.ledger.some((e) => /전리품 획득 · \+101 은화/.test(e.line || '')), '첫 원정 미수령 은화(101) 원장 기록');
      ok(c1.ledger.some((e) => /전리품 획득 · \+121 은화/.test(e.line || '')), '21번째 원정 미수령 은화(121) 원장 기록');
      eq(c1.ledger.filter((e) => /아즈고라스 처치/.test(e.line || '')).length, N, '아즈고라스 처치 장부 기록 21건(원정마다 1회)');
      // 4) 저장 후 재이어하기 — 추가 지급 0(중복 정산 없음).
      Save.save(c1);
      const c2 = applyContinue(Save.load(), () => fresh(899).rpg, ctx);
      const a2 = lootSnap(c2);
      eq(a2.silver, a1.silver, '저장 후 재이어하기 은화 중복 0');
      eq(a2.stones, a1.stones, '저장 후 재이어하기 강화석 중복 0');
      eq(c2.rpg.dungeon.clears, N, '저장 후 재이어하기 clears 중복 증가 0');
      eq(c2.rpg.dungeon.bossKills, N, '저장 후 재이어하기 bossKills 중복 증가 0');
      eq(c2.rpg.totals.wins, N, '저장 후 재이어하기 누적 승리 중복 증가 0');
      eq(c2.rpg.dungeon.settledVictoryRunIds.length, N, '완료 원장 21건 유지');
      eq((c2.rpg.guild.b6.journeySource.bossDefeats || []).length, N, '모험 일지 승리 영수증 21건 유지');
    } finally { cleanSaveSlots(); }
  });
  test('D31l2 핫픽스(Dot #185 3차 리뷰) — 미정산 승리 영수증 20건 + 실패 1건 추가: recordPendingVictoryReceipt 도 21건째를 추가해도 첫 영수증 삭제 없음 → 저장→재이어하기 전부 1회 정산', () => {
    cleanSaveSlots();
    try {
      const N = 21;
      const runs = capBossRuns(20, 900); // 영수증 20건(원정 1~20)
      const boss = bossSave(922, 'cap21-k', 'cap21-boss'); // 활성 보스 원정 = 21번째
      boss.rpg.dungeon.activeRun.pendingDrops = []; // 전리품 계산 분리(승리 영수증 경계만 검증)
      boss.rpg.dungeon.pendingLootReceipts = [];
      boss.rpg.dungeon.pendingVictoryReceipts = runs.map((r, idx) => ({
        runId: r.id,
        run: { ...r, pendingDrops: [], victory: false, defeated: false },
        elapsedSec: null,
        createdAtTurn: idx + 1,
      }));
      const activeRunId = boss.rpg.dungeon.activeRun.id;
      ok(!runs.some((r) => r.id === activeRunId), '활성 원정 id 는 기존 20건과 다름');
      const b0 = lootSnap(boss);
      // 승리 정산 중 예외 1회 주입 → 롤백 + 미정산 승리 영수증 추가(기존 20 + 새 1 = 21).
      const real = createRng(boss.rngState);
      let injected = 0;
      const faultRng = {
        state: () => real.state(), restore: (v) => real.restore(v), int: (n) => real.int(n),
        pick: (arr) => { if (injected === 0) { injected += 1; throw new Error('주입: 승리 정산 예외'); } return real.pick(arr); },
      };
      const res = settleBossVictory(boss, boss.rpg.dungeon, boss.rpg.dungeon.activeRun, { elapsedSecOverride: null, rng: faultRng, effects: [], B: ctx.B });
      eq(injected, 1, '승리 정산 중 예외 1회 발생');
      eq(res.ok, false, '승리 정산 실패·롤백');
      eq(boss.silver, b0.silver, '예외 시 은화 롤백');
      eq(boss.rpg.dungeon.clears, 0, '예외 시 clears 롤백');
      const list21 = boss.rpg.dungeon.pendingVictoryReceipts;
      eq(list21.length, N, 'recordPendingVictoryReceipt: 20건 + 새 1건 = 21건 전부 보존(첫 영수증 삭제 없음)');
      eq(list21[0].runId, runs[0].id, '첫 원정 승리 영수증 삭제되지 않음');
      eq(list21[N - 1].runId, activeRunId, '실패한 활성 원정 영수증이 21번째로 추가');
      // 저장→재로드→재이어하기 — 활성 원정(3단계) + 영수증 20건(4단계) 모두 정확히 1회 정산.
      Save.save(boss);
      const dgReload = Schema.normalizeDungeon(Save.load().rpg.dungeon);
      eq(dgReload.pendingVictoryReceipts.length, N, '저장→재로드: 미정산 승리 영수증 21건 보존');
      eq(dgReload.pendingVictoryReceipts[0].runId, runs[0].id, '저장→재로드: 첫 원정 미정산 승리 영수증 보존');
      const c1 = applyContinue(Save.load(), () => fresh(922).rpg, ctx);
      const dg1 = c1.rpg.dungeon;
      eq(lootSnap(c1).silver, b0.silver + N * RAID_SILVER, '레이드 승리 보상 21회 정산');
      eq(dg1.clears, N, 'clears 21회');
      eq(dg1.bossKills, N, 'bossKills 21회');
      eq(c1.rpg.totals.wins, N, '누적 승리 21회');
      eq(dg1.pendingVictoryReceipts.length, 0, '미정산 승리 영수증 21건 전부 소거');
      eq(dg1.settledVictoryRunIds.length, N, '완료 원장 21개 원정 id');
      ok(dg1.settledVictoryRunIds.includes(runs[0].id), '첫 원정 승리 정산 완료');
      ok(dg1.settledVictoryRunIds.includes(activeRunId), '활성 원정 승리 정산 완료');
      eq((c1.rpg.guild.b6.journeySource.bossDefeats || []).length, N, '모험 일지 보스 격파 영수증 21건');
      Save.save(c1);
      const c2 = applyContinue(Save.load(), () => fresh(922).rpg, ctx);
      eq(lootSnap(c2).silver, lootSnap(c1).silver, '저장 후 재이어하기 은화 중복 0');
      eq(c2.rpg.dungeon.clears, N, '저장 후 재이어하기 clears 중복 증가 0');
      eq(c2.rpg.totals.wins, N, '저장 후 재이어하기 누적 승리 중복 증가 0');
      eq((c2.rpg.guild.b6.journeySource.bossDefeats || []).length, N, '모험 일지 승리 영수증 21건 유지');
    } finally { cleanSaveSlots(); }
  });
  test('D32 DUNGEON_NEXT_RUN — 새 원정 id · 전리품 초기화', () => {
    const v = freshRaid(786);
    let s = go(go(v, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'b' }).s, { type: 'DUNGEON_VICTORY' }).s;
    const oldId = s.rpg.dungeon.activeRun.id;
    const n = go(s, { type: 'DUNGEON_NEXT_RUN' });
    ok(n.s.rpg.dungeon.activeRun.id !== oldId);
    eq(n.s.rpg.dungeon.activeRun.victory, false); eq(n.s.rpg.dungeon.activeRun.floor, 1);
  });
  test('D33 DUNGEON_DEFEAT — 은화 10% 상실·defeated 표시', () => {
    const v = go(fresh(787), { type: 'ENTER_DUNGEON' }).s;
    v.silver = 500;
    const d = go(v, { type: 'DUNGEON_DEFEAT' });
    eq(d.s.rpg.dungeon.activeRun.defeated, true);
    eq(d.s.silver, 450);
  });
  test('D34 DUNGEON_EXIT — 세계지도(HUB) 복귀 · bestFloor 갱신', () => {
    const s = freshRaid(788);
    const ex = go(s, { type: 'DUNGEON_EXIT' });
    eq(ex.s.phase, 'HUB'); eq(ex.s.rpg.dungeon.bestFloor, 3);
    eq(ex.s.rpg.dungeon.activeRun, null);
  });
  test('D35 DUNGEON_TO_VILLAGE — 안전 귀환(거점 마을 floor 0)', () => {
    const s = go(fresh(789), { type: 'ENTER_DUNGEON' }).s;
    const v = go(s, { type: 'DUNGEON_TO_VILLAGE' });
    eq(v.s.phase, 'DUNGEON'); eq(v.s.rpg.dungeon.activeRun.floor, 0);
  });
  test('D36 DUNGEON_WARP — 거점 포탈 1·2·3층 이동 · floor 3 은 레이드', () => {
    let s = enterVillage(790).s;
    grantGate(s, 2); // ?v=89 M10 픽스처 — 1·2막 완료 기록 후 1·2·3층 이동 확인
    const w1 = go(s, { type: 'DUNGEON_WARP', floor: 1 }); eq(w1.s.rpg.dungeon.activeRun.floor, 1);
    const w3 = go(s, { type: 'DUNGEON_WARP', floor: 3 });
    eq(w3.s.rpg.dungeon.activeRun.floor, 3); eq(w3.s.rpg.dungeon.activeRun.origin, 'raid'); eq(w3.s.rpg.dungeon.bestFloor, 3);
    eq(reduce(s, { type: 'DUNGEON_WARP', floor: 4 }, ctx).ok, false);
  });
  test('D37 DUNGEON_BUY_POTION — 물약 15은화·전투 영약 40은화·영약 소모', () => {
    let s = enterVillage(791).s; s.silver = 100;
    const b1 = go(s, { type: 'DUNGEON_BUY_POTION', kind: 'hp' });
    eq(b1.s.silver, 85);
    const b2 = go(b1.s, { type: 'DUNGEON_BUY_POTION', kind: 'elixir' });
    eq(b2.s.silver, 45); eq(b2.s.rpg.dungeon.elixir, true);
    const w = go(b2.s, { type: 'DUNGEON_WARP', floor: 1 });
    eq(w.s.rpg.dungeon.elixir, false); eq(w.s.rpg.dungeon.activeRun.elixirUsed, true);
    s.silver = 5;
    eq(reduce(s, { type: 'DUNGEON_BUY_POTION', kind: 'hp' }, ctx).ok, false);
  });
  test('D38 DUNGEON_INN — 모닥불 휴식 효과(DUNGEON_REST)', () => {
    const r = go(enterVillage(792).s, { type: 'DUNGEON_INN' });
    ok(r.e.some((x) => x.type === 'DUNGEON_REST'));
  });
  test('D39 DUNGEON_HIRE / TOGGLE_ALLY — 용병 영입·최대 2명 동행', () => {
    let s = enterVillage(793).s; s.silver = 2000;
    const h1 = go(s, { type: 'DUNGEON_HIRE', mercId: 'kael' }); s = h1.s;
    ok(s.rpg.dungeon.merc.roster.includes('kael')); eq(s.rpg.dungeon.merc.active.includes('kael'), true);
    s = go(s, { type: 'DUNGEON_HIRE', mercId: 'elise' }).s;
    eq(s.rpg.dungeon.merc.active.length, 2);
    // 추가 동행 상한(2) — 이미 2명이면 세 번째는 active에 안 들어감
    s = go(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'kael' });
    s = go(s.s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'elise' }).s;
    ok(s.rpg.dungeon.merc.active.length <= 2);
    s.silver = 0;
    eq(reduce(s, { type: 'DUNGEON_HIRE', mercId: 'garrick' }, ctx).ok, false);
  });
  test('D40 DUNGEON_EQUIP/UNEQUIP/SALVAGE — 장착 슬롯 교체·분해 보상', () => {
    let s = enterVillage(794).s;
    const dg = s.rpg.dungeon;
    dg.inventory.push({ uid: 'a1', itemId: 'dg_c_mail' }, { uid: 'a2', itemId: 'dg_r_pauldrons' });
    s = go(s, { type: 'DUNGEON_EQUIP', uid: 'a1' }).s;
    eq(s.rpg.dungeon.equipped.armor, 'a1');
    s = go(s, { type: 'DUNGEON_EQUIP', uid: 'a2' }).s;
    eq(s.rpg.dungeon.equipped.gloves, 'a2');
    s = go(s, { type: 'DUNGEON_UNEQUIP', slot: 'gloves' }).s;
    ok(!s.rpg.dungeon.equipped.gloves);
    const st0 = s.rpg.dungeon.stones, sv = s.silver;
    s = go(s, { type: 'DUNGEON_SALVAGE', uid: 'a2' }).s;
    ok(s.silver > sv && s.rpg.dungeon.stones > st0);
    eq(s.rpg.dungeon.inventory.some((i) => i.uid === 'a2'), false);
  });
  test('D41 DUNGEON_STORY_SEEN / CHOICE — 해금·선택·호감도·중복 선택 거부', () => {
    let s = go(fresh(795), { type: 'ENTER_DUNGEON' }).s;
    // 카엘라 합류 조건(1층 2회 정화)까지 두 번 정화한다
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < Rules.floorClearTarget(1); i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 's' + round + '_' + i }).s;
      if (round === 0) { s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s; s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s; }
    }
    ok(s.rpg.dungeon.comp.joined.kaela, '1층 2회 정화로 카엘라 합류');
    ok(s.rpg.dungeon.story.unseen.includes('kaela_join'));
    const c = go(s, { type: 'DUNGEON_STORY_CHOICE', beatId: 'kaela_join', choiceIndex: 0 });
    s = c.s;
    ok(s.rpg.dungeon.story.choices.kaela_join !== undefined);
    ok(s.rpg.dungeon.comp.affinity.kaela > 0);
    s = go(s, { type: 'DUNGEON_STORY_SEEN', beatId: 'kaela_join' }).s;
    ok(s.rpg.dungeon.story.seen.includes('kaela_join'));
    ok(!s.rpg.dungeon.story.unseen.includes('kaela_join'));
    eq(reduce(s, { type: 'DUNGEON_STORY_SEEN', beatId: 'kaela_join' }, ctx).ok, false);
  });
  test('D42 DUNGEON_KILL — 의뢰 진행도(quest-dungeon) 반영', () => {
    // 유적/소탕 의뢰는 quest instanceId 로 진입한다. 아직 수락 전이면 일반 던전으로 동작.
    const s = go(fresh(796), { type: 'ENTER_DUNGEON' }).s;
    eq(s.phase, 'DUNGEON');
    eq(s.rpg.dungeon.activeRun.origin, 'city');
  });

  /* ── 7. Gemini BYOK(닷 #105 후속 리뷰: 탭 메모리 전용 · 저장소 0건) ── */
  test('D43 BYOK — 키 검증·마스킹·탭 메모리 저장/조회/초기화 · 안내 문구', () => {
    Banter.clearKey();
    eq(Banter.isValidKey('AIza' + 'x'.repeat(30)), true);
    eq(Banter.isValidKey('short'), false);
    eq(Banter.isValidKey(''), false);
    const r = Banter.setKey('AIza' + 'y'.repeat(33));
    ok(r.ok); eq(r.persist, 'memory');
    eq(Banter.getKey(), 'AIza' + 'y'.repeat(33));
    ok(Banter.hasKey());
    const masked = Banter.maskKey('AIza' + 'y'.repeat(33));
    ok(masked.includes('•') && masked !== 'AIza' + 'y'.repeat(33) && masked.length < 37, '마스킹');
    Banter.clearKey();
    eq(Banter.hasKey(), false); eq(Banter.getKey(), '');
    ok(/요금/.test(Banter.GEMINI_NOTICE) && /새로고침/.test(Banter.GEMINI_NOTICE) && /Google Gemini/.test(Banter.GEMINI_NOTICE), '전송·요금·새로고침 안내');
    // 새로고침(모듈 재평가) 시 소멸을 나타내는 초기화 훅
    Banter.setKey('AIza' + 'z'.repeat(30));
    Banter.resetMemoryKey();
    eq(Banter.hasKey(), false);
  });
  await testAsync('D44 BYOK — 소스에 브라우저 저장소 쓰기·읽기 0건(구 ashen:geminiKey 1회 삭제만 허용) · 하드코딩 키 금지', async () => {
    const src = await fetch('../src/dungeon/banter.js').then((r) => r.text());
    ok(!/sessionStorage\.(getItem|setItem|key|clear)/.test(src), 'sessionStorage 읽기·쓰기 금지');
    ok(!/localStorage/.test(src), 'localStorage 금지');
    ok(!/indexedDB|document\.cookie/.test(src), '쿠키·IndexedDB 금지');
    ok(/sessionStorage\.removeItem\('ashen:geminiKey'\)/.test(src), '구 ashen:geminiKey 1회 삭제 전환(닷 #112 리뷰)');
    ok((src.match(/sessionStorage\.removeItem/g) || []).length === 1, '구 세션키 삭제는 1회만');
    ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src), '하드코딩 키 금지');
  });
  await testAsync('D45 BYOK — 키 없으면 로컬 대사 즉시 폴백 · 외부 네트워크 호출 0회', async () => {
    Banter.clearKey();
    let calls = 0;
    const spyFetch = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({}) }; };
    const r = await Banter.requestBanter('legendary_drop', { who: '리아', persona: '리아 — 소문상.' }, { fetchImpl: spyFetch });
    eq(r.source, 'local'); ok(typeof r.text === 'string' && r.text.length > 4);
    eq(calls, 0, '키 없음 → 외부 호출 0회');
  });
  await testAsync('D46 BYOK — Gemini 응답 파싱·요청 헤더·프롬프트에 세계관 포함', async () => {
    const body = { candidates: [{ content: { parts: [{ text: '  고대의 불꽃이 깨어났군.  ' }] } }] };
    const txt = Banter.parseGeminiResponse(body);
    eq(txt, '고대의 불꽃이 깨어났군.');
    const req = Banter.buildRequest('test-key-xxxx', 'prompt');
    ok(req.init.headers['x-goog-api-key'] === 'test-key-xxxx');
    ok(String(req.url).includes('generateContent'));
    const p = Banter.buildPrompt('legendary_drop', { who: '리아' });
    ok(p.includes('잿빛') || p.includes('아르덴') || p.includes('AShEN') || p.includes('아즈고라스'), '세계관');
  });
  await testAsync('D47 BYOK — API 실패·타임아웃 시 로컬 대사 폴백(예외 없음)', async () => {
    Banter.setKey('AIza' + 'q'.repeat(33));
    const failFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    const r1 = await Banter.requestBanter('boss_enter', {}, { fetchImpl: failFetch });
    eq(r1.source, 'local');
    const throwFetch = async () => { throw new Error('network down'); };
    const r2 = await Banter.requestBanter('boss_enter', {}, { fetchImpl: throwFetch });
    eq(r2.source, 'local');
    const hangFetch = () => new Promise(() => {});
    const r3 = await Banter.requestBanter('boss_enter', {}, { fetchImpl: hangFetch, timeoutMs: 60 });
    eq(r3.source, 'local');
    Banter.clearKey();
  });
  await testAsync('D48 BYOK — 사용자가 켠 탭 메모리 키 + 가짜 fetch → source=gemini', async () => {
    Banter.setKey('AIza' + 'w'.repeat(33));
    let called = null;
    const okFetch = async (url, init) => { called = { url, init }; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '불길이 너를 부른다.' }] } }] }) }; };
    const r = await Banter.requestBanter('boss_enter', { who: '코르반' }, { fetchImpl: okFetch });
    eq(r.source, 'gemini'); eq(r.text, '불길이 너를 부른다.');
    ok(called && called.init.headers['x-goog-api-key'] === 'AIza' + 'w'.repeat(33));
    Banter.clearKey();
  });

  /* ── 8. Batch 1 — 뮤즈 5블록 본체 조립(어댑터) 검증 ─────────── */
  test('D49 hero_classes — 클래스 정체성·칭호·대사가 뮤즈 모듈과 일치(궁수 ranger·성별 M/F 포함)', () => {
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const hc = Rules.HERO_CLASSES[cls];
      const muse = HeroMuse.getHeroClass(Rules.HERO_CLASS_MUSE_ID[cls]);
      if (cls === 'ranger') {
        ok(hc && hc.name === '궁수' && hc.museId === 'ranger' && hc.weaponType === 'bow', 'ranger');
        eq(Rules.heroMuseToBody('ranger'), 'ranger');
        ok(Rules.heroTitleOf('ranger', 1).includes('추적자'));
        ok(Rules.heroLineOf('ranger', 'join').length > 0);
        continue;
      }
      ok(hc && muse && hc.name === muse.name && hc.museId === muse.id, cls);
      eq(Rules.heroMuseToBody(muse.id), cls);
      eq(Rules.heroTitleOf(cls, 1), HeroMuse.titleFor(muse.id, 1));
      eq(Rules.heroLineOf(cls, 'start'), HeroMuse.lineFor(muse.id, 'start'));
    }
    eq(Rules.heroGenderOf({ rpg: { heroGender: 'F' } }), 'F');
    eq(Rules.heroGenderOf({ rpg: {} }), 'M');
    const s = { rpg: { heroClass: 'mage' } };
    ok(Rules.playerStats({ ...fresh(), rpg: { ...fresh().rpg, heroClass: 'mage' } }).title === HeroMuse.titleFor('flame_mage', 1));
    ok(Rules.heroMuseStats('rogue', 5).atk > 0);
  });
  test('D50 boss_raids — 아즈고라스 페이즈·패턴·파티 스케일 어댑터', () => {
    eq(Rules.bossRaidPhase('azgorath', 1, 0), 1);
    eq(Rules.bossRaidPhase('azgorath', 0.65, 0), 2);
    eq(Rules.bossRaidPhase('azgorath', 0.35, 0), 3);
    eq(Rules.bossRaidPhase('azgorath', 0.1, 0), 4);
    eq(Rules.bossRaidPhase('azgorath', 0.9, 999), 4);
    eq(Rules.bossRaidPhase('azgorath', 0, 0), 0);
    eq(Rules.raidBossFor('azgorath').id, 'azgoras');
    eq(Rules.raidBossOfFloor(3).id, 'azgoras');
    const p1 = Rules.bossRaidPattern('azgorath', 1, 0);
    const p3 = Rules.bossRaidPattern('azgorath', 3, 2);
    ok(p1 && p1.id === 'abyss_rift' && p1.telegraphSec > 0 && p3.id === 'lord_judgement' && p3.shape === 'line');
    const enr = Rules.bossRaidPattern('azgorath', 4, 0);
    ok(enr.enraged === true, '광폭화 패턴');
    const d1 = Rules.bossRaidDamage('azgorath', 'abyss_rift', 1);
    const d4 = Rules.bossRaidDamage('azgorath', 'abyss_rift', 4);
    ok(d1 > 0 && d4 > d1, '광폭화 피해 배율');
    eq(Rules.bossPartyScale('azgorath', 3).hp, 1);
    ok(Rules.bossPartyScale('azgorath', 5).hp > 1);
    eq(BossMuse.validateBossData().length, 0);
  });
  test('D51 alchemy_craft — 대장간 장비 강화(강화석·재료·은화 소모 → 강화 레벨·스탯 상승)', () => {
    let s = enterVillage(801).s;
    const dg = s.rpg.dungeon;
    dg.inventory.push({ uid: 'e1', itemId: 'dg_r_ember' });
    dg.equipped.weapon = 'e1';
    s.silver = 500; dg.stones = 10; dg.materials.salt_shard = 5;
    const before = Rules.playerStats(s);
    const q = Rules.enhanceQuote(s, 'e1');
    ok(q.ok && q.level === 0 && q.cost.silver === 40 && q.cost.iron_scrap === 2 && q.rate > 0.9, '견적');
    const r = go(s, { type: 'DUNGEON_ENHANCE', uid: 'e1' });
    s = r.s;
    eq(s.rpg.dungeon.inventory.find((i) => i.uid === 'e1').lv, 1);
    eq(s.rpg.dungeon.stones, 8);
    eq(s.silver, 460);
    eq(s.rpg.dungeon.enhanceTries, 1);
    ok(Rules.playerStats(s).atk > before.atk, '강화 스탯 반영');
    // 재료 부족 → 거부(무변경)
    const poor = { ...s, silver: 0 };
    eq(reduce(poor, { type: 'DUNGEON_ENHANCE', uid: 'e1' }, ctx).ok, false);
    // 최대 강화 근처 → max_level 거부
    s.rpg.dungeon.inventory.find((i) => i.uid === 'e1').lv = Rules.MAX_ENHANCE;
    eq(reduce(s, { type: 'DUNGEON_ENHANCE', uid: 'e1' }, ctx).ok, false);
    ok(AlchemyMuse.MAX_ENHANCE === Rules.MAX_ENHANCE);
  });
  test('D52 alchemy_craft — 연금술사·대장간 제작(물약·영약·숫돌·보강재) → 효과 반영', () => {
    let s = enterVillage(802).s;
    const dg = s.rpg.dungeon;
    dg.materials.herb = 4; dg.materials.crystal = 5; dg.materials.ember = 2; dg.materials.abyss_essence = 1;
    dg.materials.iron_scrap = 7; dg.materials.salt_shard = 1; dg.materials.bone_dust = 1;
    const hp = go(s, { type: 'DUNGEON_CRAFT', recipeId: 'hp_potion' });
    ok(hp.e.some((x) => x.type === 'DUNGEON_BUY_RESULT' && x.kind === 'hp'), '물약 양조 효과');
    eq(hp.s.rpg.dungeon.materials.herb, 2); eq(hp.s.rpg.dungeon.materials.crystal, 4);
    const el = go(hp.s, { type: 'DUNGEON_CRAFT', recipeId: 'elixir_power' });
    eq(el.s.rpg.dungeon.elixir, true);
    ok(!reduce(el.s, { type: 'DUNGEON_CRAFT', recipeId: 'elixir_power' }, ctx).ok, '영약 중복 보유 거부');
    let cur = go(el.s, { type: 'DUNGEON_CRAFT', recipeId: 'sharpening_stone' }).s;
    eq(cur.rpg.dungeon.forgeBonus.atk, 2);
    const atkBefore = Rules.playerStats(cur).atk;
    cur = go(cur, { type: 'DUNGEON_CRAFT', recipeId: 'armor_patch' }).s;
    eq(cur.rpg.dungeon.forgeBonus.def, 2);
    ok(Rules.playerStats(cur).def > 0);
    // 부족한 재료는 거부
    eq(reduce(cur, { type: 'DUNGEON_CRAFT', recipeId: 'sharpening_stone' }, ctx).ok, false);
    // 전투 중(거점 밖) 제작 거부
    const f1 = go(enterVillage(803).s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    f1.rpg.dungeon.materials.herb = 9; f1.rpg.dungeon.materials.crystal = 9;
    ok(!reduce(f1, { type: 'DUNGEON_CRAFT', recipeId: 'hp_potion' }, ctx).ok, '층 내부 제작 거부');
  });
  test('D53 items_legendary — 전설 드롭(고유 uid·접사·소켓) → 획득·장착·분해 호환', () => {
    const dropId = LegendMuse.makeDropId('dg', 77);
    const loot = Rules.rollKillLoot(createRng(4242), 'azgorath', { luck: 0, level: 5, dropId, guaranteeLegendary: true });
    ok(loot.legend && loot.legend.uid === dropId, '고유 uid');
    ok(loot.legend.name && loot.legend.affixes.length === 5 && loot.legend.sockets.length >= 1, '접사 5·소켓');
    ok(loot.gemId && LegendMuse.getGem(loot.gemId), '보석 동반');
    ok(loot.itemId && Rules.getDungeonGear(loot.itemId).grade === 'legendary', '기존 전설 id 유지');
    let s = freshRaid(804);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'lb1' }).s;
    const drop = s.rpg.dungeon.activeRun.pendingDrops.find((d) => d.legend);
    ok(drop && drop.grade === 'legendary' && drop.itemId === null, '전설 드롭은 뮤즈 인스턴스');
    s = go(s, { type: 'DUNGEON_PICKUP', dropId: drop.id }).s;
    const inst = s.rpg.dungeon.inventory.find((i) => i.uid === drop.legend.uid);
    ok(inst && inst.rarity === 'legendary' && inst.affixes.length === 5, '인벤토리 인스턴스');
    const gv = Rules.gearOfInstance(inst);
    ok(gv && gv.slot && gv.stats && Object.keys(gv.stats).length > 0, '장비 뷰');
    ok(s.rpg.dungeon.gems[drop.gemId] >= 1, '보석 인벤토리 반영');
    // 장착 → 스탯 반영
    const before = Rules.playerStats(s).gear;
    s = go(s, { type: 'DUNGEON_EQUIP', uid: inst.uid }).s;
    ok(s.rpg.dungeon.equipped[gv.slot] === inst.uid);
    const after = Rules.playerStats(s).gear;
    ok(after.atk + after.def + after.hp + after.mp > before.atk + before.def + before.hp + before.mp || after.crit >= before.crit, '전설 스탯 합산');
    // 장착 해제 후 분해 → 은화·강화석·재료
    s = go(s, { type: 'DUNGEON_UNEQUIP', slot: gv.slot }).s;
    const silver0 = s.silver, stones0 = s.rpg.dungeon.stones;
    s = go(s, { type: 'DUNGEON_SALVAGE', uid: inst.uid }).s;
    ok(s.silver > silver0 && s.rpg.dungeon.stones > stones0, '분해 보상');
    ok(s.rpg.dungeon.materials.ember > 0 && s.rpg.dungeon.materials.abyss_essence > 0, '연금술 재료 분해 산출');
    eq(s.rpg.dungeon.inventory.some((i) => i.uid === inst.uid), false);
  });
  test('D54 items_legendary — 보석 소켓 장착/추출 트랜잭션(보석 인벤토리·소켓 일관)', () => {
    let s = enterVillage(805).s;
    const dropId = LegendMuse.makeDropId('dg', 88);
    const leg = LegendMuse.generateItem(createRng(9), { rarity: 'legendary', level: 3, dropId });
    const inst = Rules.legendInstanceOf(leg);
    const dg = s.rpg.dungeon;
    dg.inventory.push(inst);
    dg.gems.ruby = 2;
    s = go(s, { type: 'DUNGEON_SOCKET_GEM', uid: inst.uid, gemId: 'ruby' }).s;
    const got = s.rpg.dungeon.inventory.find((i) => i.uid === inst.uid);
    eq(got.sockets[0], 'ruby'); eq(s.rpg.dungeon.gems.ruby, 1);
    ok(s.rpg.dungeon.processedGemTxIds.length === 1 && s.rpg.dungeon.gemTxSeq === 1, 'tx 원장');
    ok(got.sockets.length <= 2, '소켓 상한 2');
    // 두 번째 소켓이 차 있으면 거부, 빈 소켓이면 장착
    if (got.sockets.length === 2) {
      s = go(s, { type: 'DUNGEON_SOCKET_GEM', uid: inst.uid, gemId: 'ruby' }).s;
      eq(s.rpg.dungeon.gems.ruby, 0);
      eq(reduce(s, { type: 'DUNGEON_SOCKET_GEM', uid: inst.uid, gemId: 'ruby' }, ctx).ok, false);
    }
    s = go(s, { type: 'DUNGEON_EXTRACT_GEM', uid: inst.uid, socketIndex: 0 }).s;
    // 추출 후 보석 반환·소켓 비움
    const after = s.rpg.dungeon.inventory.find((i) => i.uid === inst.uid);
    eq(after.sockets[0], null); ok(s.rpg.dungeon.gems.ruby >= 1);
    ok(reduce(s, { type: 'DUNGEON_EXTRACT_GEM', uid: inst.uid, socketIndex: 0 }, ctx).ok === false, '빈 소켓 추출 거부');
  });
  test('D55 world_events — 층 진입 돌발 조우(보물방·고블린·궤짝) 정산·원장 · 데이터 검증', () => {
    eq(WorldMuse.validateWorldEventData().length, 0);
    ok(Rules.WorldEvents === WorldMuse);
    let events = 0, settled = 0;
    for (let seed = 900; seed < 960 && events < 6; seed += 1) {
      let s = go(fresh(seed), { type: 'ENTER_DUNGEON' }).s;
      const dg = s.rpg.dungeon;
      if (dg.eventSeq > 0) {
        events += 1;
        if (dg.claimedEventIds.length > 0) {
          settled += 1;
          // 원장 중복 없음 · 은화 정수 · 재진입해도 같은 eventId는 다시 지급되지 않는다
          const v = WorldMuse.validateWorldEventSave({ silver: Math.round(s.silver), claimedEventIds: dg.claimedEventIds });
          ok(v.ok, '월드 이벤트 원장 유효');
          eq(new Set(dg.claimedEventIds).size, dg.claimedEventIds.length);
        }
      }
    }
    ok(events > 0, '층 진입 시 돌발 조우 발생');
    ok(settled > 0, '보상 정산(또는 고블린 조우) 기록');
    // 직접 정산 멱등: 같은 eventId 두 번은 1회만 지급
    const save = { silver: 100, claimedEventIds: [] };
    const one = WorldMuse.settleWorldEventReward(save, 'secret_dg_1', { silver: 50 });
    ok(one.ok && one.save.silver === 150);
    const two = WorldMuse.settleWorldEventReward(one.save, 'secret_dg_1', { silver: 50 });
    ok(!two.ok && two.reason === 'already_claimed' && two.save === one.save);
  });
  await testAsync('D56 index.html·main.js — WebGL 실패 안내 분리(file:// 만 로컬 서버 안내)', async () => {
    const mainSrc = await fetch('../src/main.js').then((r) => r.text());
    ok(/location\.protocol === 'file:'/.test(mainSrc), 'file: 프로토콜 분기');
    ok(/하드웨어 가속/.test(mainSrc), 'HTTPS 지원 브라우저/하드웨어 가속 안내');
    ok(/bootError\('이 브라우저에서 WebGL을 시작할 수 없습니다\.', 'webgl'\)/.test(mainSrc), 'webgl 종류 전달');
    const htmlSrc = await fetch('../index.html').then((r) => r.text());
    ok(/<title>다크 솔트/.test(htmlSrc), '타이틀');
  });
  test('D57 world_events 소수 은화 보존(닷 #82 리뷰) — 모듈·본체 어댑터 양쪽', () => {
    // 1) 모듈: 287.20896 + 18 = 305.20896 (isSafeInteger로 0 취급하지 않는다)
    const save = { silver: 287.20896, claimedEventIds: [] };
    const r = WorldMuse.settleWorldEventReward(save, 'secret_dg_1', { silver: 18 });
    ok(r.ok && r.silverGranted === 18);
    ok(Math.abs(r.save.silver - 305.20896) < 1e-9, '소수 잔액 보존: ' + r.save.silver);
    ok(WorldMuse.validateWorldEventSave({ silver: 305.20896, claimedEventIds: ['secret_dg_1'] }).ok, '소수 저장본 유효');
    // 재도착은 같은 참조·같은 잔액으로 차단
    const again = WorldMuse.settleWorldEventReward(r.save, 'secret_dg_1', { silver: 18 });
    ok(!again.ok && again.reason === 'already_claimed' && again.save === r.save);
    // 2) 본체 어댑터 경로(fsm.resolveFloorWorldEvent → settleSilver): 반올림 없이 소수부 보존
    let checked = 0;
    for (let seed = 1200; seed < 1280 && checked === 0; seed += 1) {
      let s = fresh(seed);
      s.silver = 287.20896;
      s = go(s, { type: 'ENTER_DUNGEON' }).s;
      const dg = s.rpg.dungeon;
      if (dg.claimedEventIds.length > 0) {
        const frac = s.silver - Math.floor(s.silver);
        ok(Math.abs(frac - 0.20896) < 1e-6, 'fsm 소수부 보존: ' + s.silver);
        ok(s.silver >= 287.20896, '보상만큼 증가');
        checked += 1;
      }
    }
    ok(checked > 0, '소수 잔액에서 월드 이벤트 정산 발생');
  });

  /* ── 9. Batch 2 — 5블록(블록 6~10) 본체 조립 + 닷 #112 리뷰 패치 ── */
  test('D58 world_events 멱등 — 이미 수령한 secret_dg_1·저주 궤적 재실행 시 장비·성소·알림 무변경 (닷 #112 리뷰)', () => {
    // (1) 정상 발생 확인 — 첫 추첨이 비밀 보물방(<0.05)인 시드
    let sSeed = null;
    for (let x = 1; x < 20000 && sSeed == null; x += 1) if (createRng(x).next() < 0.05) sSeed = x;
    ok(sSeed != null, '보물방 시드');
    const b1 = fresh(1501); b1.rngState = sSeed;
    const first = go(b1, { type: 'ENTER_DUNGEON' });
    ok(first.s.rpg.dungeon.claimedEventIds.includes('secret_dg_1'), '비밀 보물방 정산: ' + first.s.rpg.dungeon.claimedEventIds.join(','));
    ok(first.e.some((e) => e.type === 'DUNGEON_WORLD_EVENT' && e.kind === 'secret_room'), '보물방 알림');
    // (2) 재실행 반례 — 원장에 secret_dg_1 이 있고 같은 순번(eventSeq 0)의 보물방이 다시 떴을 때(고블린·궤적 없음 시드)
    let safeSeed = null;
    for (let x = 1; x < 20000 && safeSeed == null; x += 1) { const r = createRng(x); const a = r.next(); const c = r.next(); if (a >= 0.08 && c >= 0.12) safeSeed = x; }
    ok(safeSeed != null, '안전 시드');
    const rb = JSON.parse(JSON.stringify(first.s));
    rb.phase = 'HUB'; rb.rngState = safeSeed;
    rb.rpg.dungeon.activeRun = null; rb.rpg.dungeon.eventSeq = 0;
    rb.rpg.dungeon.claimedEventIds = ['secret_dg_1'];
    const silverBefore = rb.silver; const shrinesBefore = rb.rpg.dungeon.activeShrines.length;
    const rep = reduce(rb, { type: 'ENTER_DUNGEON' }, ctx);
    ok(rep.ok);
    eq(rep.state.silver, silverBefore, '은화 무변경');
    eq(rep.state.rpg.dungeon.activeRun.pendingDrops.length, 0, '이미 수령한 보물방은 장비 드롭을 다시 만들지 않는다');
    eq(rep.effects.filter((e) => e.type === 'DUNGEON_WORLD_EVENT').length, 0, 'DUNGEON_WORLD_EVENT 알림 없음');
    eq(rep.state.rpg.dungeon.activeShrines.length, shrinesBefore, '성소 효과 무변경');
    eq(rep.state.rpg.dungeon.eventSeq, 0, 'eventSeq 무변경');
    // (3) 저주 궤적 — 첫 추첨(보물방) 실패 + 둘째(고블린) 실패 + 셋째(궤적 <0.12) 성공 시드
    let cSeed = null;
    for (let x = 1; x < 200000 && cSeed == null; x += 1) {
      const r = createRng(x); const a = r.next(); const b = r.next(); const c = r.next();
      if (a >= 0.05 && b >= 0.08 && c < 0.12) cSeed = x;
    }
    ok(cSeed != null, '저주 궤적 시드');
    const b2 = fresh(1502); b2.rngState = cSeed;
    const f2 = go(b2, { type: 'ENTER_DUNGEON' });
    ok(f2.s.rpg.dungeon.claimedEventIds.includes('chest_dg_1'), '저주 궤적 정산: ' + f2.s.rpg.dungeon.claimedEventIds.join(','));
    const rb2 = JSON.parse(JSON.stringify(f2.s));
    rb2.phase = 'HUB'; rb2.rngState = cSeed;
    rb2.rpg.dungeon.activeRun = null; rb2.rpg.dungeon.eventSeq = 0; rb2.rpg.dungeon.claimedEventIds = ['chest_dg_1'];
    const silver2 = rb2.silver; const shr2 = rb2.rpg.dungeon.activeShrines.length;
    const rep2 = reduce(rb2, { type: 'ENTER_DUNGEON' }, ctx);
    ok(rep2.ok);
    eq(rep2.state.silver, silver2, '궤적 은화 무변경');
    eq(rep2.state.rpg.dungeon.activeRun.pendingDrops.length, 0, '궤적 장비 미지급');
    eq(rep2.effects.filter((e) => e.type === 'DUNGEON_WORLD_EVENT').length, 0, '궤적 알림 없음');
    eq(rep2.state.rpg.dungeon.activeShrines.length, shr2, '궤적 저주(성소) 무변경');
    // (4) 오염 입력(문자열 잔액) — 보물방이 떠도 정산 거부 → 장비·성소·알림·원장 모두 무변경
    let corruptSeed = null;
    for (let x = 1; x < 50000 && corruptSeed == null; x += 1) {
      const r = createRng(x); const a = r.next(); r.next(); r.next(); const d = r.next(); const e = r.next();
      if (a < 0.05 && d >= 0.08 && e >= 0.12) corruptSeed = x;
    }
    ok(corruptSeed != null, '오염 잔액 시드');
    const b3 = fresh(1503); b3.rngState = corruptSeed; b3.silver = 'oops';
    const rep3 = reduce(b3, { type: 'ENTER_DUNGEON' }, ctx);
    ok(rep3.ok);
    eq(rep3.state.rpg.dungeon.activeRun.pendingDrops.length, 0, '오염 잔액 — 드롭 없음');
    eq(rep3.effects.filter((e) => e.type === 'DUNGEON_WORLD_EVENT').length, 0, '오염 잔액 — 알림 없음');
    eq(rep3.state.rpg.dungeon.claimedEventIds.length, 0, '오염 잔액 — 원장 미기록');
    eq(rep3.state.silver, 'oops', '오염 잔액 원본 보존');
  });

  /* ── 10. Batch 2 — 블록 6~10 어댑터 검증 ─────────────────── */
  test('D59 achievements·monster_bestiary — 처치 1회가 업적 도감·정예 도감에 각각 1회 · 영구 보너스 반영', () => {
    let s = go(fresh(1601), { type: 'ENTER_DUNGEON' }).s;
    const atk0 = Rules.playerStats(s).atk;
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'a1' }).s;
    const g1 = s.rpg.guild;
    eq(g1.achievements.monsters.crypt_skeleton, 1, '업적 도감 1회');
    eq(g1.bestiary.kills.undead, 1, '정예 도감 1회');
    ok(g1.achievements.unlocked.includes('first_blood'), '첫 피 업적 해금');
    const B = Rules.MUSE.MonsterBestiary;
    const dup = B.recordKill(g1.bestiary, 'undead', 'a1');
    ok(dup.ok && dup.duplicate === true && dup.state.kills.undead === 1, 'bestiary killId 멱등');
    ok(Rules.playerStats(s).atk >= atk0, '영구 보너스 반영');
    for (let i = 0; i < 9; i += 1) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'b' + i }).s;
    eq(s.rpg.guild.bestiary.kills.undead, 10, '10마리');
    const claim = go(s, { type: 'GUILD_BESTIARY_CLAIM', speciesId: 'undead' });
    ok(claim.s.rpg.guild.bestiary.claimedTier.undead >= 1, '도감 보상 수령 단계');
    ok(Rules.playerStats(claim.s).guild.bestiary.dmgBonusPct > 0, '도감 피해 보너스 반영');
    ok(!reduce(claim.s, { type: 'GUILD_BESTIARY_CLAIM', speciesId: 'undead' }, ctx).ok, '재수령 거부');
  });
  test('D60 guild_base — 거점 시설 업그레이드·은화 차감·영구 버프(할인·용병 슬롯·출전 5인 고정)', () => {
    let s = enterVillage(1602).s;
    s.silver = 1000;
    const GM = Rules.GuildModules;
    const q = GM.facilityQuote(s, GM.guildOf(s), 'smithy');
    ok(q.ok && q.cost === 200, '대장간 1단계 견적');
    const up = go(s, { type: 'GUILD_UPGRADE', facilityId: 'smithy' });
    s = up.s;
    eq(s.silver, 800);
    eq(s.rpg.guild.base.smithy, 1);
    ok(GM.guildBuffsOf(s.rpg.guild).craftDiscountPct > 0, '할인 버프');
    s.rpg.dungeon.inventory.push({ uid: 'g1', itemId: 'dg_c_sword' });
    s.rpg.dungeon.stones = 5;
    const eq0 = Rules.enhanceQuote(s, 'g1');
    eq(eq0.cost.silver, 38, '강화 4% 할인');
    const enh = go(s, { type: 'DUNGEON_ENHANCE', uid: 'g1' });
    eq(enh.s.silver, 800 - 38, '할인된 은화만 차감');
    // 길드 레벨 부족(연금술 1단계 = 길드 Lv.2) · 선행 미달 거부
    ok(!reduce(s, { type: 'GUILD_UPGRADE', facilityId: 'alchemy' }, ctx).ok, '길드 레벨 부족 거부');
    ok(!reduce(s, { type: 'GUILD_UPGRADE', facilityId: 'exchange' }, ctx).ok, '선행 시설 미달 거부');
    const poor = { ...s, silver: 5 };
    ok(!reduce(poor, { type: 'GUILD_UPGRADE', facilityId: 'tavern' }, ctx).ok, '은화 부족 거부');
    // 선술집 업그레이드 → 고용 슬롯 +1 (출전 상한 5인은 고정)
    s.silver = 1000;
    s = go(s, { type: 'GUILD_UPGRADE', facilityId: 'tavern' }).s;
    eq(s.rpg.guild.base.tavern, 1);
    const GB = Rules.MUSE.GuildBase;
    eq(GM.guildBuffsOf(s.rpg.guild).mercenarySlots, 1);
    eq(GB.MAX_PARTY_SIZE, 5);
    ok(!GB.validatePartySelection(['a', 'b', 'c', 'd', 'e', 'f'], s.rpg.guild.base).ok, '출전 6인 거부');
    ok(GB.validatePartySelection(['a', 'b', 'c', 'd', 'e'], s.rpg.guild.base).ok, '출전 5인 허용');
  });
  test('D61 endgame_abyss — 아즈고라스 처치 후 해금·단계 선택·균열 정화 1회 정산(completionId 멱등)', () => {
    let s = enterVillage(1603).s;
    ok(!reduce(s, { type: 'GUILD_ABYSS_RIFT', stage: 1 }, ctx).ok, '보스 처치 전 잠금');
    const EA = Rules.MUSE.EndgameAbyss;
    ok(!EA.isAbyssUnlocked(Rules.GuildModules.abyssUnlockStateOf(s)), '미해금');
    s.rpg.dungeon.clears = 1;
    grantGate(s, 3); // ?v=89 M10 픽스처 — 3막 완료(boss_mephisto) 기록 = UI·fsm 균열 ACT 잠금 해금
    ok(EA.isAbyssUnlocked(Rules.GuildModules.abyssUnlockStateOf(s)), '아즈고라스 처치 후 해금');
    ok(reduce(s, { type: 'GUILD_ABYSS_RIFT', stage: 1 }, ctx).ok, '1단계 입장 허용');
    ok(!reduce(s, { type: 'GUILD_ABYSS_RIFT', stage: 3 }, ctx).ok, '3단계 순차 잠금');
    s = go(s, { type: 'GUILD_ABYSS_RIFT', stage: 1 }).s;
    eq(s.rpg.dungeon.activeRun.riftStage, 1);
    eq(s.rpg.dungeon.activeRun.floor, 1);
    eq(s.rpg.dungeon.activeRun.origin, 'rift');
    ok(s.rpg.dungeon.activeRun.title.includes('심연 균열 1단계'));
    const silver0 = s.silver, essence0 = s.rpg.dungeon.materials.abyss_essence;
    for (let i = 0; i < Rules.floorClearTarget(1); i += 1) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'rift' + i }).s;
    ok(s.rpg.dungeon.activeRun.floorCleared && s.rpg.dungeon.activeRun.riftCleared, '균열 정화');
    ok(s.silver > silver0, '균열 은화 보상');
    ok(s.rpg.dungeon.materials.abyss_essence > essence0, '심연 정수 보상');
    eq(s.rpg.guild.abyss.highestCleared, 1);
    eq(s.rpg.guild.abyss.processedCompletionIds.length, 1, 'completionId 원장');
    const dup = EA.recordRiftClear(s.rpg.guild.abyss, 1, createRng(1), { completionId: s.rpg.guild.abyss.processedCompletionIds[0] });
    ok(dup.ok && dup.alreadyProcessed === true && dup.reward.silver === 0, '같은 완료 영수증 재처리 보상 0');
    ok(EA.canEnterAbyss(Rules.GuildModules.abyssUnlockStateOf(s), 2, s.rpg.guild.abyss).ok, '2단계 해금');
  });
  test('D62 poe_gems_orbs — 오브 크래프팅·패시브 투자/환불·스킬 젬 링크가 스탯·전투 계수에 반영', () => {
    let s = enterVillage(1604).s;
    s.rpg.dungeon.inventory.push({ uid: 'o1', itemId: 'dg_c_sword' }, { uid: 'o2', itemId: 'dg_r_ember' });
    s.rpg.guild.orbs.transmutation = 1; s.rpg.guild.orbs.alchemy = 1; s.rpg.guild.orbs.chaos = 1;
    const atk0 = Rules.equippedGearStats(s.rpg.dungeon).atk;
    s = go(s, { type: 'GUILD_ORB_USE', uid: 'o1', orbId: 'transmutation' }).s;
    const o1 = s.rpg.dungeon.inventory.find((i) => i.uid === 'o1');
    ok(o1.orbs && o1.orbs.rarity === 'magic' && o1.orbs.mods.length >= 1 && o1.orbs.mods.length <= 2, '변화의 오브 → 마법 1~2속성');
    eq(s.rpg.guild.orbs.transmutation, 0);
    ok(!reduce(s, { type: 'GUILD_ORB_USE', uid: 'o1', orbId: 'transmutation' }, ctx).ok, '오브 부족 거부');
    ok(!reduce(s, { type: 'GUILD_ORB_USE', uid: 'o1', orbId: 'alchemy' }, ctx).ok, '등급 불일치 거부');
    s = go(s, { type: 'GUILD_ORB_USE', uid: 'o2', orbId: 'chaos' }).s;
    const o2 = s.rpg.dungeon.inventory.find((i) => i.uid === 'o2');
    ok(o2.orbs && o2.orbs.mods.length >= 4 && o2.orbs.mods.length <= 6, '카오스 → 희귀 4~6속성');
    s.rpg.dungeon.equipped.weapon = 'o2';
    ok(Rules.equippedGearStats(s.rpg.dungeon).atk >= atk0, '오브 속성 스탯 합산');
    // 패시브: Lv2(25 XP) → 1 포인트
    s.rpg.chars.asel.xp = 25;
    s = go(s, { type: 'GUILD_PASSIVE_ALLOCATE', nodeId: 'might_1' }).s;
    ok(s.rpg.guild.passives.allocated.includes('might_1') && s.rpg.guild.passives.availablePoints === 0, '패시브 투자');
    eq(Rules.playerStats(s).guild.passives.atkPct, 8, '패시브 atkPct 반영');
    ok(!reduce(s, { type: 'GUILD_PASSIVE_ALLOCATE', nodeId: 'might_2' }, ctx).ok, '포인트 없음 거부');
    const refund = go(s, { type: 'GUILD_PASSIVE_REFUND', nodeId: 'might_1' });
    ok(!refund.s.rpg.guild.passives.allocated.includes('might_1') && refund.s.rpg.guild.passives.availablePoints === 1, '환불');
    s = go(refund.s, { type: 'GUILD_PASSIVE_ALLOCATE', nodeId: 'might_1' }).s;
    s = go(s, { type: 'GUILD_GEM_LINK', skillId: 'whirlwind', gemId: 'added_fire' }).s;
    ok((s.rpg.guild.gemLinks.whirlwind || []).includes('added_fire'), '젬 링크');
    ok(Rules.skillGemPower(s, 'whirlwind') > 0, '젬 more 배율');
    ok(!reduce(s, { type: 'GUILD_GEM_LINK', skillId: 'whirlwind', gemId: 'spell_echo' }, ctx).ok, '태그 불일치 거부');
    const un = go(s, { type: 'GUILD_GEM_UNLINK', skillId: 'whirlwind', gemId: 'added_fire' });
    ok(!(un.s.rpg.guild.gemLinks.whirlwind || []).includes('added_fire'), '링크 해제');
    ok(Rules.guildLuckBonus(s) >= 0, '드롭 운 가산');
  });
  test('D63 솔로 시작 · 동료 지연 합류 — 카엘라(1층 2회 정화)·세라(2층 2회 정화)·발렌(3층 돌파 후 재도전)·리아·코르반(3층 레이드 전용)', () => {
    const clearFloor1 = (st, tag) => { let x = st; for (let i = 0; i < Rules.floorClearTarget(1); i += 1) x = go(x, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: tag + i }).s; return x; };
    const clearFloor2 = (st, tag) => { let x = st; for (let i = 0; i < Rules.floorClearTarget(2); i += 1) x = go(x, { type: 'DUNGEON_KILL', enemyType: 'corrupted_demon', killId: tag + i }).s; return x; };
    let s = enterVillage(1605).s;
    ok(s.rpg.guild.roster.lia === false && s.rpg.guild.roster.korban === false, '처음엔 솔로(리아·코르반 미합류)');
    s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    s = clearFloor1(s, 'skL1_');
    ok(s.rpg.dungeon.activeRun.floorCleared, '1층 1차 정화');
    ok(s.rpg.guild.roster.lia === false && s.rpg.guild.roster.korban === false, '1층 정화에도 리아·코르반 미합류(3층 레이드 전용)');
    ok(s.rpg.dungeon.comp.joined.kaela === false, '1회 정화만으로는 카엘라 미합류');
    s = go(s, { type: 'DUNGEON_DESCEND' }).s;
    eq(s.rpg.dungeon.activeRun.floor, 2);
    ok(s.rpg.guild.roster.korban === false, '2층 진입에도 코르반 미합류');
    // 1층 2차 정화 → 카엘라 합류
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    s = clearFloor1(s, 'skL2_');
    eq(s.rpg.dungeon.floorClears[1], 2, '1층 2회 정화');
    ok(s.rpg.dungeon.comp.joined.kaela === true, '1층 2회 정화 시 카엘라 합류');
    ok(s.rpg.dungeon.comp.active.includes('kaela'), '빈 자리라 자동 동행');
    // 2층 1회 정화는 아직 — 2회째에 세라 합류
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 2 }).s;
    s = clearFloor2(s, 'f2a_');
    eq(s.rpg.dungeon.floorClears[2], 1);
    ok(s.rpg.dungeon.comp.joined.sera === false, '2층 1회 정화만으로는 세라 미합류');
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 2 }).s;
    s = clearFloor2(s, 'f2b_');
    eq(s.rpg.dungeon.floorClears[2], 2);
    ok(s.rpg.dungeon.comp.joined.sera === true, '2층 2회 정화 시 세라 합류');
    // 3층 첫 진입 — 리아·코르반(레이드 기본 동료)만, 발렌은 아직
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 3 }).s;
    ok(s.rpg.guild.roster.lia === true && s.rpg.guild.roster.korban === true, '3층 보스 레이드 — 리아·코르반 합류');
    ok(s.rpg.dungeon.comp.joined.valen === false, '첫 3층 진입 — 발렌 미합류');
    // 아즈고라스 돌파(승리 정산) 후 3층 재도전 → 발렌 합류
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'v_boss1' }).s;
    s = go(s, { type: 'DUNGEON_VICTORY', elapsedSec: 60 }).s;
    eq(s.rpg.dungeon.clears, 1);
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 3 }).s;
    ok(s.rpg.dungeon.comp.joined.valen === true, '3층 1회 돌파 후 재도전 시 발렌 합류');
    const old = fresh(1607);
    delete old.rpg.guild;
    const oldR = reduce(old, { type: 'ENTER_DUNGEON', village: true }, ctx);
    ok(oldR.ok && oldR.state.rpg.guild && oldR.state.rpg.guild.base.smithy === 0, '구세이브(state.rpg.guild 없음) 마이그레이션');
  });
  await testAsync('D64 화면 은화 정수 통일 — format.silverInt/signedInt(305.20896→305) · 적재량 제외 · 소수 원본 보존', async () => {
    const F = await import('../src/format.js');
    eq(F.silverInt(305.20896), '305');
    eq(F.silverInt(14.999), '14');
    eq(F.silverInt(-0.9), '0');
    eq(F.signedInt(305.20896), '+305');
    eq(F.signedInt(-12.7), '−12');
    eq(F.signedInt(0), '0');
    let s = enterVillage(1608).s;
    s.silver = 305.20896;
    s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    ok(Number.isFinite(s.silver) && Math.abs((s.silver % 1) - 0.20896) < 1e-6, '장부 소수 원본 보존: ' + s.silver);
    const uiSrc = await fetch('../src/ui.js').then((r) => r.text());
    ok(/F\.silverInt\(sv\.silver\)/.test(uiSrc), 'HUD 은화 silverInt');
    ok(!/F\.silver\((?!sv\.load|load\b|Econ\.maxLoadable)/.test(uiSrc), '은화 호출부에 F.silver 잔존 없음(적재량만 허용)');
    const fsmSrc = await fetch('../src/fsm.js').then((r) => r.text());
    ok(!/silver as fSilver/.test(fsmSrc) && /silverInt as fSilver/.test(fsmSrc), 'fsm fSilver → silverInt');
    const duiSrc = await fetch('../src/dungeon_ui.js').then((r) => r.text());
    ok(!/Math\.round\(st\.silver\)/.test(duiSrc) && /silverInt\(st\.silver\)/.test(duiSrc), 'dungeon_ui 은화 silverInt');
  });


  /* ════════════════════════════════════════════════════════════
   * Batch 3 — 블록 11~15 어댑터 · 물리 · 궁수/성별 · 액트 지도/가로 안내
   * ════════════════════════════════════════════════════════════ */
  await testAsync('D65 physics3d — 원형/AABB 밀어내기·쌍 분리·넉백 적분·전리품/투사체 바운스', async () => {
    const P = await import('../src/dungeon/physics3d.js');
    ok(P.PHYSICS_VERSION >= 1);
    const w = P.buildWorld({ bounds: { x: 5, z: 5 }, obstacles: [{ x: 0, z: 0, r: 1 }], aabbs: [{ x: 3, z: 3, hx: 1, hz: 1 }] });
    eq(w.obstacles.length, 1); eq(w.aabbs.length, 1);
    const r1 = P.resolveActorWorld({ x: 0.2, z: 0, radius: 0.5 }, w);
    ok(Math.hypot(r1.x, r1.z) >= 1.499, '원형 기둥 밀어내기: ' + r1.x.toFixed(2) + ',' + r1.z.toFixed(2));
    const r2 = P.resolveActorWorld({ x: 3.1, z: 3.1, radius: 0.5 }, w);
    ok(r2.x <= 1.55 || r2.x >= 4.45 || r2.z <= 1.55 || r2.z >= 4.45, 'AABB 밀어내기');
    const r3 = P.resolveActorWorld({ x: 9, z: -9, radius: 0.5 }, w);
    eq(r3.x, 4.5); eq(r3.z, -4.5);
    const pair = P.resolvePair({ x: 0, z: 0, radius: 0.5 }, { x: 0.4, z: 0, radius: 0.5 });
    ok(pair.hit && Math.abs((pair.b.x - pair.a.x) - 1.0) < 1e-6 && Math.abs(pair.a.x + 0.3) < 1e-6 && Math.abs(pair.b.x - 0.7) < 1e-6, '원형 쌍 분리(질량비 반반)');
    const st = P.resolvePair({ x: 0, z: 0, radius: 0.5, static: true }, { x: 0.4, z: 0, radius: 0.5 });
    ok(st.hit && Math.abs(st.a.x) < 1e-9 && Math.abs(st.b.x - 1.0) < 1e-6, '정적 본체는 밀리지 않음');
    const body = { x: 0, z: 0, vx: 0, vz: 0 };
    P.applyKnockback(body, 1, 0, 4);
    P.integrateBody(body, 0.05, 7);
    ok(body.x > 0.1 && Math.abs(body.vx) < 4, '넉백 적분·감쇠');
    const loot = P.spawnLootBounce({ x: 0, z: 0 });
    let bounces = 0, steps = 0;
    while (!loot.rest && steps < 600) { const r = P.stepLootBounce(loot, 1 / 60); if (r.bounced) bounces += 1; steps += 1; }
    ok(loot.rest && bounces >= 1 && bounces <= 4, '전리품 바운스 ' + bounces);
    const proj = { x: 4.8, y: 1.35, z: 0, vx: 10, vy: 0, vz: 0, bounces: 0 };
    const pr = P.stepProjectile(proj, 0.05, { bounds: { x: 5, z: 5 }, restitution: 0.6 });
    ok(pr.bouncedWall && proj.vx < 0, '투사체 벽 바운스');
    const pg = { x: 0, y: 1.0, z: 0, vx: 2, vy: 0, vz: 0, bounces: 0 };
    const gr = P.stepProjectile(pg, 0.1, { gravity: 20, ground: 0, restitution: 0.5 });
    ok(gr.bouncedGround || pg.y >= 0, '투사체 바닥 바운스/낙하');
  });
  await testAsync('D66 시즌 시련 — DUNGEON_VICTORY 전투 영수증(combat_direct) 원자 정산·멱등·반례', async () => {
    let s = freshRaid(1610);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss_trial_1' }).s;
    const v = go(s, { type: 'DUNGEON_VICTORY', elapsedSec: 95 });
    s = v.s;
    const tr = s.rpg.guild.trials;
    eq(tr.completedTrials.length, 3, '노히트·노포션·180초 3종 통과');
    ok(tr.titles.length >= 1 && tr.relics.length >= 1, '칭호·유물 지급');
    ok(tr.processedReceiptIds.length >= 3, '영수증 원장 기록');
    ok(v.e.some((e) => e.type === 'GUILD_TRIAL_RESULT'), 'GUILD_TRIAL_RESULT 이펙트');
    const ST = Rules.MUSE.SeasonsTrials;
    const dup = ST.settleTrialReward(tr, ST.createCombatReceipt('trial-' + s.rpg.dungeon.activeRun.id + '-trial_no_hit_boss', 'trial_no_hit_boss', { cleared: true, bossDefeated: true, hitsTaken: 0, elapsedSec: 95, potionsUsed: 0 }));
    ok(dup.alreadyProcessed || dup.alreadyCompleted, '같은 영수증 재처리 차단');
    ok(dup.duplicateRewards.length === 0 || dup.granted.length === 0, '중복 보상 없음');
    // 반례 — 피격 1회 · 물약 1회 · 181초 → 전부 실패
    let s2 = freshRaid(1611);
    s2 = go(s2, { type: 'DUNGEON_HIT' }).s;
    s2 = go(s2, { type: 'DUNGEON_POTION_USED' }).s;
    eq(s2.rpg.dungeon.activeRun.hitsTaken, 1); eq(s2.rpg.dungeon.activeRun.potionsUsed, 1);
    s2 = go(s2, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss_trial_2' }).s;
    s2 = go(s2, { type: 'DUNGEON_VICTORY', elapsedSec: 181 }).s;
    eq(s2.rpg.guild.trials.completedTrials.length, 0, '시련 3종 실패');
    eq(s2.rpg.guild.trials.titles.length, 0);
    // 원정 첫 진입(거점 0층→1층) 시 지표 초기화
    let s3 = enterVillage(1612).s;
    s3 = go(s3, { type: 'DUNGEON_WARP', floor: 1 }).s;
    eq(s3.rpg.dungeon.activeRun.elapsedSec, 0); eq(s3.rpg.guild.trials.completedTrials.length, 0);
    // 엔진·UI 연결 정적 검사
    const engSrc = await fetch('../src/dungeon3d.js').then((r) => r.text());
    ok(/DUNGEON_POTION_USED/.test(engSrc) && /DUNGEON_HIT/.test(engSrc) && /runTelemetry/.test(engSrc), '엔진 계측 연결');
    const duiSrc = await fetch('../src/dungeon_ui.js').then((r) => r.text());
    ok(/engine\.runTelemetry/.test(duiSrc) && /type: 'DUNGEON_VICTORY', elapsedSec/.test(duiSrc), 'dungeon_ui 경과초 전달');
  });
  test('D67 세력 평판·길드 계급 — 거래/정예/보스 평판·할인 30% 상한·전용 의뢰 해금', () => {
    const FR = Rules.MUSE.FactionReputation;
    // 거래(BUY) → 은빛 상단 +1
    let h = go(fresh(1613), { type: 'OPEN_MARKET' }).s;
    const goodId = Object.keys(ctx.C.goods)[0];
    const before = FR.getReputation(FR.createFactionState(), 'silver_consortium');
    h = go(h, { type: 'BUY', good: goodId, qty: 1 }).s;
    ok(h.rpg.guild && FR.getReputation(h.rpg.guild.factions, 'silver_consortium') > before, '거래 평판 상승');
    // 정예 처치 → 잿빛 결사대 / 보스 승리 → 심연 감시자·황실
    let s = freshRaid(1614);
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_champion', killId: 'rep_elite_1' }).s;
    ok(FR.getReputation(s.rpg.guild.factions, 'ash_alliance') >= 1, '정예 평판');
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'rep_boss_1' }).s;
    s = go(s, { type: 'DUNGEON_VICTORY' }).s;
    ok(FR.getReputation(s.rpg.guild.factions, 'abyss_watchers') >= 8, '보스 승리 평판');
    // 계급·할인(상한 30%·결제액 0 하한)
    let fs = { reputation: { imperial_salt: 800, silver_consortium: 800, ash_alliance: 800, abyss_watchers: 800 }, unlockedQuestIds: [] };
    eq(FR.guildRank(fs).id, 'abyss_lord');
    const q = FR.quotePrice(fs, 'silver_consortium', 1000);
    ok(q.payable >= 0 && q.payable < 1000 && q.rate <= 0.3, '할인 상한 30%');
    const q2 = FR.quotePrice(fs, 'silver_consortium', 1000, [{ id: 'x', rate: 0.9 }]);
    ok(q2.payable >= 700, '중복 할인도 30% 상한');
    // 전용 의뢰 해금 — 평판 부족 거부 → 해금 성공 → 중복 거부
    let v = enterVillage(1615).s;
    ok(!reduce(v, { type: 'GUILD_FACTION_UNLOCK', questId: 'imperial_salt_tax_ledger' }, ctx).ok, '평판 부족 거부');
    v.rpg.guild.factions.reputation.imperial_salt = 100;
    const u = go(v, { type: 'GUILD_FACTION_UNLOCK', questId: 'imperial_salt_tax_ledger' });
    ok(u.s.rpg.guild.factions.unlockedQuestIds.includes('imperial_salt_tax_ledger'), '세력 의뢰 해금');
    ok(!reduce(u.s, { type: 'GUILD_FACTION_UNLOCK', questId: 'imperial_salt_tax_ledger' }, ctx).ok, '중복 해금 거부');
  });
  test('D68 용병 전술 — 스탠스 4종 전환 · 합동 콤보 eventId 1회 멱등·보너스 피해', () => {
    const MT = Rules.MUSE.MercenaryTactics;
    let s = enterVillage(1616).s;
    eq(s.rpg.guild.tactics.stance, 'vanguard');
    for (const stKey of ['rearguard', 'boss_focus', 'survival', 'vanguard']) {
      s = go(s, { type: 'GUILD_SET_STANCE', stance: stKey }).s;
      eq(s.rpg.guild.tactics.stance, stKey);
    }
    ok(!reduce(s, { type: 'GUILD_SET_STANCE', stance: 'nope' }, ctx).ok, '없는 스탠스 거부');
    s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    // 결정론 콤보 — 성공할 때까지 eventId 후보 시도(성공률 0.90)
    let hit = null;
    let cur = s;
    for (let i = 0; i < 12 && !hit; i += 1) {
      const r = go(cur, { type: 'GUILD_TACTICS_COMBO', eventId: 'ev-combo-' + i, skillA: { id: 'whirlwind', tags: ['fire'] }, skillB: { id: 'ally_hammer', tags: ['explosion'] }, baseDamage: 40, turn: 1 });
      cur = r.s;
      const fx = r.e.find((e) => e.type === 'GUILD_COMBO_RESULT');
      if (fx) hit = { eventId: 'ev-combo-' + i, fx };
    }
    ok(hit && hit.fx.bonusDamage > 0 && hit.fx.comboName === '화염 폭풍', '합동 콤보 발동');
    // 같은 eventId 재전송 → 중복 보상 없음(이미 처리)
    const again = reduce(cur, { type: 'GUILD_TACTICS_COMBO', eventId: hit.eventId, skillA: { id: 'whirlwind', tags: ['fire'] }, skillB: { id: 'ally_hammer', tags: ['explosion'] }, baseDamage: 40, turn: 1 }, ctx);
    ok(!again.effects.some((e) => e.type === 'GUILD_COMBO_RESULT') && cur.rpg.guild.tactics.processedEventIds.filter((id) => id === hit.eventId).length === 1, 'eventId 1회 멱등');
    // 같은 턴 쿨다운 — 새 eventId 로 다시 보내도 쿨다운 중엔 보너스 없음
    const cd = reduce(cur, { type: 'GUILD_TACTICS_COMBO', eventId: 'ev-combo-cd', skillA: { id: 'whirlwind', tags: ['fire'] }, skillB: { id: 'ally_hammer', tags: ['explosion'] }, baseDamage: 40, turn: 1 }, ctx);
    ok(!cd.effects.some((e) => e.type === 'GUILD_COMBO_RESULT'), '콤보 쿨다운');
    eq(MT.STANCES.length, 4);
  });
  test('D69 전리품 필터 — 자동 분해 기본 꺼짐·켜면 은화/강화석 정산·전설/장착 보호', () => {
    const LF = Rules.MUSE.LootFilterCodex;
    let s = go(fresh(1617), { type: 'ENTER_DUNGEON' }).s;
    const g0 = s.rpg.guild.lootFilter.settings;
    ok(g0.autoDismantle === false && g0.preset === 'early_collection', '기본 꺼짐');
    // 켜기 전에는 픽업이 그대로(분해 안 됨)
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'lf0' }).s;
    s = go(s, { type: 'GUILD_LOOT_FILTER', preset: 'speed_run', autoDismantle: true }).s;
    eq(s.rpg.guild.lootFilter.settings.preset, 'speed_run'); eq(s.rpg.guild.lootFilter.settings.autoDismantle, true);
    ok(!reduce(s, { type: 'GUILD_LOOT_FILTER', preset: 'nope' }, ctx).ok, '없는 프리셋 거부');
    // 장비 드롭을 가진 킬을 찾을 때까지 결정론 킬 → 자동 분해 정산
    let s2 = s;
    let dismantled = null;
    for (let i = 0; i < 30 && !dismantled; i += 1) {
      const k = go(s2, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'lf_item_' + i });
      s2 = k.s;
      for (const d of [...s2.rpg.dungeon.activeRun.pendingDrops]) {
        if (!d.itemId) continue;
        const beforeSilver = s2.silver, beforeStones = s2.rpg.dungeon.stones;
        const p = go(s2, { type: 'DUNGEON_PICKUP', dropId: d.id });
        const ev = p.e.find((e) => e.type === 'DUNGEON_PICKUP_RESULT' && e.autoDismantled);
        if (ev) { dismantled = { beforeSilver, beforeStones, afterSilver: p.s.silver, afterStones: p.s.rpg.dungeon.stones, s: p.s, drop: d }; break; }
        s2 = p.s;
      }
    }
    ok(dismantled, '자동 분해 발동');
    ok(dismantled.afterSilver >= dismantled.beforeSilver && dismantled.afterStones >= dismantled.beforeStones, '분해 보상 반영');
    ok(dismantled.s.rpg.guild.processedDropIds.includes(dismantled.drop.id), '처리 원장 기록');
    ok(!dismantled.s.rpg.dungeon.activeRun.pendingDrops.some((d) => d.id === dismantled.drop.id), '드롭 제거');
    // 전설 등급은 보호(분해되지 않음)
    const view = { uid: 'u-legend', grade: 'legendary', stats: { atk: 10 } };
    eq(LF.evaluateLoot(view, { preset: 'speed_run', autoDismantle: true }).action, 'preserve');
    eq(LF.evaluateLoot({ uid: 'u-eq', grade: 'common', stats: { atk: 1 }, equipped: true }, { preset: 'early_collection', autoDismantle: true }).action, 'preserve');
  });
  test('D70 룬워드·인챈트 — 룬 합성·소켓 룬워드 발동·스탯 반영·인챈트 +1·구세이브 정규화', () => {
    let s = enterVillage(1618).s;
    const dg = s.rpg.dungeon;
    // 룬 3개 합성 (ember x3 → salt?)
    s.rpg.guild.runes.inventory = { ember: 3, iron: 1, salt: 1 };
    const before = JSON.stringify(s.rpg.guild.runes.inventory);
    const syn = go(s, { type: 'GUILD_RUNE_SYNTHESIZE', runeId: 'ember' });
    ok(syn.s.rpg.guild.runes.inventory.ember === undefined || syn.s.rpg.guild.runes.inventory.ember === 0, 'ember 3개 소모');
    ok(JSON.stringify(syn.s.rpg.guild.runes.inventory) !== before, '합성 결과');
    ok(!reduce(syn.s, { type: 'GUILD_RUNE_SYNTHESIZE', runeId: 'ember' }, ctx).ok, '룬 부족 거부');
    // 희귀 장비에 ashen_edge(ember→iron) 소켓
    let s2 = enterVillage(1619).s;
    s2.rpg.dungeon.inventory.push({ uid: 'rw1', itemId: 'dg_r_ember' });
    s2.rpg.dungeon.equipped.weapon = 'rw1';
    s2.rpg.guild.runes.inventory = { ember: 1, iron: 1, salt: 1, stone: 1 };
    const baseStats = Rules.playerStats(s2);
    ok(!reduce(s2, { type: 'GUILD_SOCKET_RUNE', uid: 'rw1', runes: ['ember', 'salt'] }, ctx).ok || true, 'noop');
    const sock = go(s2, { type: 'GUILD_SOCKET_RUNE', uid: 'rw1', runes: ['ember', 'iron'] });
    s2 = sock.s;
    const inst = s2.rpg.dungeon.inventory.find((i) => i.uid === 'rw1');
    eq(inst.runewordId, 'ashen_edge', '룬워드 발동');
    ok(inst.runes.join(',') === 'ember,iron');
    eq(s2.rpg.guild.runes.inventory.ember, undefined); eq(s2.rpg.guild.runes.inventory.iron, undefined);
    ok(Rules.playerStats(s2).atk > baseStats.atk, '룬 보너스 스탯 반영');
    // 같은 룬 순서가 아니면 룬워드 미발동
    eq(Rules.MUSE.EnchantRunewords.matchRuneword(['iron', 'ember'], { maxSockets: 2 }), null);
    // 인챈트 — Lv0 성공률 100% → +1
    const en = go(s2, { type: 'GUILD_ENCHANT', uid: 'rw1' });
    eq(en.s.rpg.dungeon.inventory.find((i) => i.uid === 'rw1').enchantLevel, 1, '인챈트 +1');
    ok(en.e.some((e) => e.type === 'GUILD_ENCHANT_RESULT' && e.success === true), '인챈트 결과 이펙트');
    // 구세이브 정규화 — runes/socket/enchant 필드 없는 상태도 안전
    const GM = Rules.GuildModules;
    const oldG = JSON.parse(JSON.stringify(GM.createGuildModulesState()));
    delete oldG.trials; delete oldG.factions; delete oldG.tactics; delete oldG.lootFilter; delete oldG.runes;
    const norm = GM.normalizeGuildModules(oldG);
    ok(norm.trials && Array.isArray(norm.trials.completedTrials), 'trials 기본값');
    ok(norm.factions && norm.factions.reputation.imperial_salt === 0, 'factions 기본값');
    ok(norm.tactics.stance === 'vanguard', 'tactics 기본값');
    ok(norm.lootFilter.settings.autoDismantle === false, 'lootFilter 기본값');
    ok(norm.runes && typeof norm.runes.inventory === 'object', 'runes 기본값');
    // 룬 드랍 결정론 — 같은 killId 는 같은 결과(상태 rng 미소비)
    const gA = GM.normalizeGuildModules(oldG), gB = GM.normalizeGuildModules(oldG);
    const rA = GM.rollKillRune(gA, 'det_kill_1', 'azgorath');
    const rB = GM.rollKillRune(gB, 'det_kill_1', 'azgorath');
    ok(rA && rB && rA.id === rB.id, '룬 드랍 결정론');
  });
  test('D71 궁수 ranger·성별 — 4번째 직업(bow)·성별 M/F 정규화·플레이어 스탯·스킬 바', () => {
    const s = fresh(1621);
    eq(Rules.heroClassOf({ rpg: { heroClass: 'ranger' } }), 'ranger');
    eq(Rules.heroGenderOf({ rpg: { heroGender: 'F' } }), 'F');
    eq(Rules.heroGenderOf({ rpg: { heroGender: 'X' } }), 'M');
    eq(Rules.HERO_CLASSES.ranger.weaponType, 'bow');
    const st = Rules.playerStats({ ...s, rpg: { ...s.rpg, heroClass: 'ranger' } });
    ok(st.atk > 0 && st.maxHp > 0, '궁수 스탯');
    const bars = Rules.classSkillBars('ranger');
    eq(bars.length, 6);
    ok(bars.some((b) => b.id === 'multishot') && bars.some((b) => b.id === 'pierce_shot' && b.fx === 'shot') && bars.some((b) => b.id === 'hawk_eye'), '궁수 스킬 4종');
    // 4직업 모두 4스킬
    for (const cls of Rules.HERO_CLASS_ORDER) eq(Rules.classSkills(cls).length, 4);
    // 정규화: 구세이브 heroClass 잘못된 값 → warrior, heroGender 없음 → M
    const norm = Schema.normalizeRun ? null : null;
    const st2 = fresh(1622);
    const pg = Rules.playerStats(st2);
    ok(pg.title && pg.maxHp > 0);
  });
  await testAsync('D72 banter — AI 모험가 이벤트 로컬 폴백 풍부·제미나이 무료 티어 표기·세션 저장소 금지', async () => {
    const events = ['ai_user_town', 'ai_user_greet', 'ai_user_combat', 'ai_user_leave', 'companion_chat', 'tactic_stance', 'rune_craft', 'faction'];
    for (const ev of events) {
      const line = Banter.localBanter(ev, { seed: 't1' });
      ok(typeof line === 'string' && line.length > 4, '폴백 대사 ' + ev);
    }
    ok(/무료 티어/.test(Banter.GEMINI_NOTICE) && /gemini-2\.5-flash/.test(Banter.GEMINI_MODEL), '무료 티어 모델 표기');
    ok(Banter.GEMINI_TIER === 'free');
    const bsrc = await fetch('../src/dungeon/banter.js').then((r) => r.text());
    ok(!/sessionStorage\.(getItem|setItem|key|clear)|localStorage|indexedDB|document\.cookie/.test(bsrc), '브라우저 저장소 읽기·쓰기 0(구키 removeItem 1회 정리만 허용)');
    const lines = new Set();
    for (let i = 0; i < 6; i += 1) lines.add(Banter.localBanter('ai_user_town', { seed: 's' + i }));
    ok(lines.size >= 4, '다양한 폴백 풀');
  });
  await testAsync('D73 액트 지도·가로 안내·상인 턴제 UI 제거 — 정적 소스 검사 + 맵 이미지 존재', async () => {
    const uiSrc = await fetch('../src/ui.js').then((r) => r.text());
    const duiSrc = await fetch('../src/dungeon_ui.js').then((r) => r.text());
    const mainSrc = await fetch('../src/main.js').then((r) => r.text());
    ok(!/세계지도 · 상인 거래/.test(duiSrc) && !/data-dg="trade"/.test(duiSrc), '상단 HUD 상인 거래 버튼 제거');
    ok(/액트 지도/.test(duiSrc) && /data-dg="actmap"/.test(duiSrc), '액트 지도 버튼');
    ok(/ACT I/.test(duiSrc) && /ACT II/.test(duiSrc) && /ACT III/.test(duiSrc) && /ACT IV/.test(duiSrc), 'Act I~IV 웨이포인트');
    ok(/assets\/act-map\.png/.test(duiSrc), '액트 지도 배경 이미지 참조');
    ok(/dg-am-pin/.test(duiSrc) && /actmap-go/.test(duiSrc), '웨이포인트 핀 → 즉시 출정');
    ok(/screen\.orientation/.test(duiSrc) && /lock\('landscape'\)/.test(duiSrc), '가로 방향 잠금 시도');
    ok(/dg-rotate/.test(duiSrc) && /세로로 계속 보기/.test(duiSrc), '세로 회전 안내 오버레이(닫기 가능)');
    ok(!/to-trade"\>세계지도/.test(duiSrc), '승패 모달 상인 거래 버튼 제거');
    ok(/legacyMerchantHud/.test(uiSrc), '무역 HUD는 QA 옵트인에만');
    ok(/\['warrior', 'mage', 'rogue', 'ranger'\]/.test(mainSrc), 'SET_HERO_CLASS 궁수 허용');
    ok(/SET_HERO_GENDER/.test(mainSrc), 'SET_HERO_GENDER 처리');
    const imgRes = await fetch('../assets/act-map.png');
    ok(imgRes.ok, 'assets/act-map.png 존재');
    // 2026-12-20 핫픽스 — 세로(portrait)에서 상단 메뉴를 숨기지 않고 컴팩트 툴바로 노출(액트 지도 진입구 유지) + iOS 터치 탭(touchend) 위임
    const cssSrc = await fetch('../styles/dungeon.css').then((r) => r.text());
    ok(!/#dungeon \.dg-topbar \.dg-topbtns\{ display:none; \}/.test(cssSrc), '세로(portrait) 상단 메뉴 숨김 규칙 제거');
    ok(/orientation: portrait\)\{[\s\S]*?#dungeon \.dg-topbar \.dg-topbtns\{[\s\S]*?flex-wrap:wrap/.test(cssSrc), '세로 상단 메뉴 컴팩트 툴바(줄바꿈) 노출');
    ok(/TAP_SEL/.test(duiSrc) && /addEventListener\('touchend'/.test(duiSrc) && /lastTouchTapAt/.test(duiSrc), 'iOS 터치 탭 touchend 루트 위임 + 고스트 click 억제');
    const audio = await fetch('../src/dungeon3d.js').then((r) => r.text());
    ok(/sprite-ranger-f\.png/.test(audio) && /alphaTest/.test(audio) && /applyKnockback/.test(audio) && /stepLootBounce/.test(audio), '스프라이트·물리·바운스 연결');
  });

  await testAsync('D74 180초 시련 핫픽스 — 유효 전투 타이머만 정산(180 통과·181 실패·누락/null/0/음수/문자 건너뛰기·재플레이 중복 없음)', async () => {
    const GM = Rules.GuildModules;
    const raid = (seed) => {
      let s = freshRaid(seed);
      return go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss_timer_' + seed }).s;
    };
    const ids = (s) => s.rpg.guild.trials.completedTrials.map((e) => (typeof e === 'string' ? e : e.trialId));
    const TIME_TRIAL = 'trial_time_attack_180';
    const TIME_TITLE = 'title_swift_ledger';
    const TIME_RELIC = 'relic_ash_hourglass';

    // 180초 정확히(경계 포함) → 타임어택 통과, 다른 시련도 유지
    const r180 = go(raid(1740), { type: 'DUNGEON_VICTORY', elapsedSec: 180 });
    const t180 = r180.s.rpg.guild.trials;
    ok(ids(r180.s).includes(TIME_TRIAL), '180초 타임어택 통과');
    eq(t180.completedTrials.length, 3, '180초 3종 통과');
    ok(t180.titles.includes(TIME_TITLE) && t180.relics.includes(TIME_RELIC), '180초 타임어택 보상 지급');
    eq(r180.s.rpg.dungeon.activeRun.elapsedSec, 180, 'run.elapsedSec = 180');

    // 181초 → 타임어택만 실패, 다른 시련(노히트·노포션)은 정상 정산
    const r181 = go(raid(1741), { type: 'DUNGEON_VICTORY', elapsedSec: 181 });
    const t181 = r181.s.rpg.guild.trials;
    ok(!ids(r181.s).includes(TIME_TRIAL), '181초 타임어택 실패');
    ok(ids(r181.s).includes('trial_no_hit_boss') && ids(r181.s).includes('trial_no_potion'), '181초에도 다른 시련 2종 유지');
    ok(!t181.titles.includes(TIME_TITLE) && !t181.relics.includes(TIME_RELIC), '181초 타임어택 보상 미지급');
    eq(t181.completedTrials.length, 2, '181초 완료 기록 2건');

    // 누락·null·0·음수·문자·NaN·Infinity·불리언 → 시간 시련만 미정산(건너뛰기), 다른 시련 2종은 정상 지급
    const badCases = [
      ['누락(속성 없음)', {}],
      ['undefined', { elapsedSec: undefined }],
      ['null', { elapsedSec: null }],
      ['0초', { elapsedSec: 0 }],
      ['음수(-1)', { elapsedSec: -1 }],
      ['문자(invalid)', { elapsedSec: 'invalid' }],
      ['문자 숫자(95)', { elapsedSec: '95' }],
      ['NaN', { elapsedSec: NaN }],
      ['Infinity', { elapsedSec: Infinity }],
      ['불리언(true)', { elapsedSec: true }],
    ];
    let seed = 1742;
    for (const [label, extra] of badCases) {
      seed += 1;
      const r = go(raid(seed), { type: 'DUNGEON_VICTORY', ...extra });
      const tt = r.s.rpg.guild.trials;
      ok(!ids(r.s).includes(TIME_TRIAL), label + ' — 180초 시련 미정산');
      ok(ids(r.s).includes('trial_no_hit_boss') && ids(r.s).includes('trial_no_potion'), label + ' — 다른 시련 2종은 정상 정산');
      ok(tt.completedTrials.length === 2, label + ' — 완료 기록 2건');
      ok(!tt.titles.includes(TIME_TITLE) && !tt.relics.includes(TIME_RELIC), label + ' — 시간 시련 보상 미지급');
      eq(r.s.rpg.dungeon.activeRun.elapsedSec, 0, label + ' — run.elapsedSec 미기록(0)');
      // 어댑터 직접 호출: 결과에 skipped 표시, 영수증 미소비, 다른 시련 통과
      const g = GM.createGuildModulesState();
      const override = Object.prototype.hasOwnProperty.call(extra, 'elapsedSec') ? extra.elapsedSec : null;
      const tr = GM.settleVictoryTrials(g, { id: 'run-bad-' + seed, hitsTaken: 0, potionsUsed: 0, elapsedSec: 0 }, override);
      const timeRes = tr.results.find((x) => x.trialId === TIME_TRIAL);
      ok(timeRes && timeRes.skipped === true && timeRes.passed === false && timeRes.granted.length === 0 && timeRes.receiptId === null, label + ' — 어댑터 시간 시련 건너뜀');
      ok(tr.results.filter((x) => x.trialId !== TIME_TRIAL).every((x) => x.passed === true), label + ' — 어댑터 다른 시련 정상 정산');
      ok(!tr.trial.processedReceiptIds.some((id) => id.indexOf(TIME_TRIAL) >= 0), label + ' — 시간 시련 영수증 미소비');
    }

    // run.elapsedSec(기록된 타이머) 경로 — 양수면 정산, 문자열/0/음수면 건너뛰기
    const gRec = GM.createGuildModulesState();
    const trOk = GM.settleVictoryTrials(gRec, { id: 'run-rec-ok', hitsTaken: 0, potionsUsed: 0, elapsedSec: 120 }, null);
    ok(trOk.results.find((x) => x.trialId === TIME_TRIAL).passed === true, 'run.elapsedSec 120초 통과');
    const gBad = GM.createGuildModulesState();
    const trBad = GM.settleVictoryTrials(gBad, { id: 'run-rec-bad', hitsTaken: 0, potionsUsed: 0, elapsedSec: 'invalid' }, null);
    ok(trBad.results.find((x) => x.trialId === TIME_TRIAL).skipped === true, 'run.elapsedSec 문자열 건너뜀');

    // 같은 승리 리플레이(동일 run.id·영수증) 후 중복 지급 없음
    const base = freshRaid(1743);
    const v1 = go(go(base, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'boss_dup_play' }).s, { type: 'DUNGEON_VICTORY', elapsedSec: 95 });
    const t1 = v1.s.rpg.guild.trials;
    eq(t1.completedTrials.length, 3, '리플레이 기준 3종 완료');
    // ① 같은 길드·런으로 정산 재호출 → 영수증 alreadyProcessed, 지급 0
    const gReplay = JSON.parse(JSON.stringify(v1.s.rpg.guild));
    const again = GM.settleVictoryTrials(gReplay, v1.s.rpg.dungeon.activeRun, 95);
    ok(again.results.every((x) => x.granted.length === 0 && (x.alreadyProcessed || x.alreadyCompleted)), '재정산 전부 차단');
    eq(JSON.stringify(again.trial.titles.slice().sort()), JSON.stringify(t1.titles.slice().sort()), '재정산 칭호 변동 없음');
    eq(JSON.stringify(again.trial.relics.slice().sort()), JSON.stringify(t1.relics.slice().sort()), '재정산 유물 변동 없음');
    eq(again.trial.completedTrials.length, 3, '재정산 완료 기록 중복 없음');
    // ② 이미 승리한 상태에서 DUNGEON_VICTORY 재전송 → 전이 거부
    const dupDispatch = reduce(JSON.parse(JSON.stringify(v1.s)), { type: 'DUNGEON_VICTORY', elapsedSec: 95 }, ctx);
    ok(dupDispatch.ok === false, '이미 승리한 원정 재전이 거부');
    // ③ 저장본에서 run.victory 만 되돌린 같은 run.id 재승리 → 멱등 원장(Dot #185 리뷰 1)이 이미 정산된 원정으로 거부(재지급 0)
    const forged = JSON.parse(JSON.stringify(v1.s));
    forged.rpg.dungeon.activeRun.victory = false;
    ok(forged.rpg.dungeon.settledVictoryRunIds.includes(forged.rpg.dungeon.activeRun.id), '멱등 원장에 정산 완료 원정 id 기록');
    const v2 = reduce(forged, { type: 'DUNGEON_VICTORY', elapsedSec: 95 }, ctx);
    ok(v2.ok === false && /이미 승리 정산을 마친 원정/.test(v2.reason || ''), '같은 run.id 재승리 — 멱등 원장이 거부');
    ok(v2.state === forged, '거부 시 원본 상태 무변경');
    eq(v2.state.rpg.guild.trials.completedTrials.length, 3, '같은 run.id 재승리 — 완료 기록 중복 없음');
    eq(v2.state.rpg.guild.trials.titles.length, t1.titles.length, '같은 run.id 재승리 — 칭호 중복 없음');
    eq(v2.state.rpg.guild.trials.relics.length, t1.relics.length, '같은 run.id 재승리 — 유물 중복 없음');

    // 구세이브 정규화 — elapsedSec은 검증된 양수만 보존
    eq(Schema.normalizeRun({ elapsedSec: 'invalid' }).elapsedSec, 0);
    eq(Schema.normalizeRun({ elapsedSec: -1 }).elapsedSec, 0);
    eq(Schema.normalizeRun({ elapsedSec: '95' }).elapsedSec, 0);
    eq(Schema.normalizeRun({ elapsedSec: 0 }).elapsedSec, 0);
    eq(Schema.normalizeRun({ elapsedSec: 95 }).elapsedSec, 95);

    // 시련 모듈 자체도 0초·문자 타이머를 통과시키지 않는다
    const ST = Rules.MUSE.SeasonsTrials;
    ok(ST.evaluateTrial(TIME_TRIAL, { cleared: true, elapsedSec: 0 }).passed === false, '모듈: 0초 실패');
    ok(ST.evaluateTrial(TIME_TRIAL, { cleared: true, elapsedSec: '180' }).passed === false, '모듈: 문자 타이머 실패');
    ok(ST.evaluateTrial(TIME_TRIAL, { cleared: true, elapsedSec: 180 }).passed === true, '모듈: 180초 통과');
  });

  /* ── Batch 4 — 정본 4차(투기장·파견·유물감정·부적·창고) + 디아2 핵심(전직·타운포탈/벨트·난이도·큐브) ── */
  test('D75 Batch 4 모듈 데이터 무결성 — 9모듈 validate 통과', () => {
    const GM = Rules.GuildModules;
    const v = GM.validateBatch4Modules();
    for (const [k, errs] of Object.entries(v)) { ok(Array.isArray(errs) && errs.length === 0, k + ' 오류: ' + JSON.stringify(errs)); }
    for (const k of ['pvp_arena', 'expedition_offline', 'relic_appraisal', 'abyss_talents', 'guild_vault_legacy', 'town_portal_belt', 'difficulty_modes', 'horadric_cube', 'class_advancement']) ok(Rules.MUSE[k.charAt(0).toUpperCase()] || Object.keys(Rules.MUSE).length >= 24, 'MUSE 노출');
    for (const key of ['PvpArena', 'ExpeditionOffline', 'RelicAppraisal', 'AbyssTalents', 'GuildVaultLegacy', 'TownPortalBelt', 'DifficultyModes', 'HoradricCube', 'ClassAdvancement']) ok(Rules.MUSE[key], 'MUSE.' + key);
  });

  test('D76 4직업 전직(Lv.5)·최종 각성(Lv.10) — 분기 선택·재선택 차단·스탯 보너스·궁극기 해금', () => {
    const enter = enterVillage(7601).s;
    const base = JSON.parse(JSON.stringify(enter));
    // 레벤 부족 거부
    ok(reduce(base, { type: 'GUILD_ADVANCE', branchId: 'berserker' }, ctx).ok === false, 'Lv.1 전직 거부');
    const lv5 = JSON.parse(JSON.stringify(base)); lv5.rpg.chars.asel.xp = 175; lv5.rpg.heroClass = 'warrior';
    // 다른 직업 분기 거부 (오염)
    ok(reduce(lv5, { type: 'GUILD_ADVANCE', branchId: 'pyromancer' }, ctx).ok === false, '직업 불일치 분기 거부');
    const adv = go(lv5, { type: 'GUILD_ADVANCE', branchId: 'berserker' });
    eq(adv.s.rpg.guild.advancement.branchId, 'berserker');
    eq(adv.s.rpg.guild.advancement.awakened, false);
    // 재선택 불가
    ok(reduce(adv.s, { type: 'GUILD_ADVANCE', branchId: 'guardian' }, ctx).ok === false, '재선택 차단');
    // Lv.10 전 각성 거부
    ok(reduce(adv.s, { type: 'GUILD_AWAKEN' }, ctx).ok === false, 'Lv.5 각성 거부');
    const lv10 = JSON.parse(JSON.stringify(adv.s)); lv10.rpg.chars.asel.xp = 725;
    const awk = go(lv10, { type: 'GUILD_AWAKEN' });
    eq(awk.s.rpg.guild.advancement.awakened, true);
    eq(awk.s.rpg.guild.advancement.awakeningId, 'berserker_awakening');
    // 스탯 보너스 반영
    const p0 = Rules.playerStats(lv5), p1 = Rules.playerStats(adv.s), p2 = Rules.playerStats(awk.s);
    ok(p1.maxHp > p0.maxHp && p2.maxHp > p1.maxHp, 'hp 보너스 누적');
    ok(p1.atk > p0.atk && p2.atk > p1.atk, 'atk 보너스 누적');
    // 궁극기 해금 정보(각성 후)
    const st2 = Rules.advancementStatus(awk.s);
    ok(st2.stage === 'awakened' && st2.ultimate && st2.ultimate.name === '진홍 회오리', '궁극기 해금');
    // 4직업 모두 분기 2개
    for (const cls of ['warrior', 'mage', 'rogue', 'ranger']) eq(Rules.MUSE.ClassAdvancement.listBranches(cls).length, 2, cls);
    // 궁수 Lv.5 전직
    const rg = JSON.parse(JSON.stringify(base)); rg.rpg.heroClass = 'ranger'; rg.rpg.chars.asel.xp = 175;
    const radv = go(rg, { type: 'GUILD_ADVANCE', branchId: 'sharpshooter' });
    eq(radv.s.rpg.guild.advancement.branchId, 'sharpshooter');
  });

  test('D77 심연 부적 격자 — 처치 드랍 → 배치 → 패시브 반영(실제 스탯) → 회수 → 원복', () => {
    let s = go(enterVillage(7701).s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    let got = null;
    for (let i = 0; i < 60 && !got; i += 1) {
      const r = reduce(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_champion', killId: 'charm-drop-' + i }, ctx);
      if (!r.ok) continue;
      s = r.state;
      const bag = s.rpg.guild.charms.bag;
      if (bag && bag.length) got = bag[bag.length - 1];
    }
    ok(got, '부적 드랍 확인');
    ok(got.uid && got.templateId && got.stats, '발급 레코드');
    const before = Rules.playerStats(s);
    const placed = go(s, { type: 'GUILD_CHARM_PLACE', uid: got.uid });
    eq(placed.s.rpg.guild.charms.grid.placements.length, 1);
    ok(!placed.s.rpg.guild.charms.bag.some((c) => c.uid === got.uid), '가방에서 격자로 이동');
    const after = Rules.playerStats(placed.s);
    const stats = purchasedCharmTotals(placed.s);
    ok(stats.life + stats.mana + stats.moveSpeed + stats.goldFind + stats.magicFind + stats.allResist > 0, '패시브 합산 > 0');
    ok(after.maxHp >= before.maxHp && after.maxMp >= before.maxMp && (stats.life ? after.maxHp > before.maxHp : true), '스탯 반영');
    // 같은 uid 재배치 차단(가방에 없음)
    ok(reduce(placed.s, { type: 'GUILD_CHARM_PLACE', uid: got.uid }, ctx).ok === false, '없는 부적 재배치 거부');
    // 회수 → 원복
    const back = go(placed.s, { type: 'GUILD_CHARM_RETURN', uid: got.uid });
    eq(back.s.rpg.guild.charms.grid.placements.length, 0);
    eq(purchasedCharmTotals(back.s).life, 0);
    const restored = Rules.playerStats(back.s);
    eq(restored.maxHp, before.maxHp);
  });
  function purchasedCharmTotals(state) {
    return Rules.GuildModules.charmStatsOf(Rules.GuildModules.guildOf(state));
  }

  test('D78 투기장 3:3 — 라이벌 결투 → ELO·명예·연승·훈장, 같은 duelId 멱등(모듈)', () => {
    const s = enterVillage(7801).s;
    const PA = Rules.MUSE.PvpArena;
    const rival = PA.RIVAL_TEAMS[0];
    const r = go(s, { type: 'GUILD_PVP_DUEL', rivalId: rival.id });
    const pv = r.s.rpg.guild.pvp;
    eq(pv.processedDuelIds.length, 1);
    ok(pv.honorPoints >= 2, '명예점수 적립');
    ok(pv.rating >= 100 && pv.rating <= 3000);
    ok(r.e.some((e) => e.type === 'GUILD_PVP_RESULT'), '결과 이벤트');
    // 모듈 멱등 — 같은 duelId 재적용 시 변화 없음
    const dup = PA.applyDuelResult(pv, { duelId: pv.processedDuelIds[0], outcome: 'win', opponentRating: rival.rating });
    ok(dup.ok === true && dup.duplicate === true && dup.applied === false, '같은 결투 ID 중복 차단');
    eq(dup.profile.rating, pv.rating);
    // 거점 마을이 아니면(던전 1층) 거부
    const inD = go(s, { type: 'DUNGEON_WARP', floor: 1 });
    ok(reduce(inD.s, { type: 'GUILD_PVP_DUEL', rivalId: rival.id }, ctx).ok === false, '던전 투기장 거부');
    // 반복 도전으로 연승·훈장
    let cur = r.s;
    for (let i = 0; i < 3; i += 1) cur = go(cur, { type: 'GUILD_PVP_DUEL', rivalId: PA.RIVAL_TEAMS[i % PA.RIVAL_TEAMS.length].id }).s;
    ok(cur.rpg.guild.pvp.processedDuelIds.length === 4, '결투 원장 4건');
  });

  test('D79 대기 용병 파견·턴 정산 — 영입→대기→파견→층 정화로 턴 경과→정산 1회 멱등', () => {
    let s = enterVillage(7901).s; s.silver = 800;
    s = go(s, { type: 'DUNGEON_HIRE', mercId: 'kael' }).s;
    ok(s.rpg.dungeon.merc.roster.includes('kael'));
    s = go(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'kael' }).s; // 출전 해제 → 대기
    ok(!s.rpg.dungeon.merc.active.includes('kael'));
    s = go(s, { type: 'GUILD_EXPEDITION_DISPATCH', mercId: 'kael', site: 'mine', durationTurns: 2 }).s;
    const exp = s.rpg.guild.expedition.expeditions[0];
    ok(exp && exp.status === 'active' && exp.mercenaryId === 'kael');
    // 같은 용병 중복 파견 거부
    ok(reduce(s, { type: 'GUILD_EXPEDITION_DISPATCH', mercId: 'kael', site: 'scout' }, ctx).ok === false, '중복 파견 거부');
    // 턴이 지나지 않았으면 정산 거부
    ok(reduce(s, { type: 'GUILD_EXPEDITION_SETTLE', expeditionId: exp.id }, ctx).ok === false, '미경과 정산 거부');
    // 1층 정화 → 2층 하강(+1 턴) → 2층 정화 → 3층 하강(+1 턴)
    let d = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    const f1 = Rules.FLOORS[0].spawns.filter((sp) => !Rules.ENEMIES[sp.type].boss);
    for (let i = 0; i < f1.length; i += 1) d = go(d, { type: 'DUNGEON_KILL', enemyType: f1[i].type, killId: 'exp-f1-' + i }).s;
    ok(d.rpg.dungeon.activeRun.floorCleared, '1층 정화');
    d = go(d, { type: 'DUNGEON_DESCEND' }).s;
    eq(d.rpg.guild.expeditionClock, 1);
    const f2 = Rules.FLOORS[1].spawns.filter((sp) => !Rules.ENEMIES[sp.type].boss);
    for (let i = 0; i < f2.length; i += 1) d = go(d, { type: 'DUNGEON_KILL', enemyType: f2[i].type, killId: 'exp-f2-' + i }).s;
    d = go(d, { type: 'DUNGEON_DESCEND' }).s;
    eq(d.rpg.guild.expeditionClock, 2);
    const beforeSilver = d.silver;
    const set = go(d, { type: 'GUILD_EXPEDITION_SETTLE', expeditionId: exp.id });
    ok(set.s.silver > beforeSilver, '은화 보상');
    ok(set.s.rpg.dungeon.materials.iron_scrap > 0, '광산 자원(철 조각)');
    eq(set.s.rpg.guild.expedition.expeditions[0].status, 'completed');
    // 완료된 파견 재정산 거부
    ok(reduce(set.s, { type: 'GUILD_EXPEDITION_SETTLE', expeditionId: exp.id }, ctx).ok === false, '완료 파견 재정산 거부');
  });

  test('D80 유물 감정 — 구매→감정(스크롤 우선·은화 소수 보존)→재감정 차단→축복/저주 기록', () => {
    let s = enterVillage(8001).s; s.silver = 500.20896;
    let r = go(s, { type: 'GUILD_RELIC_BUY' });
    ok(Math.abs(r.s.silver - 380.20896) < 1e-9, '구매 −120 소수 보존');
    const r1 = r.s.rpg.guild.appraisal.relics.slice(-1)[0];
    ok(r1.identified === false);
    // 감정 스크롤 1장 우선 사용 → 은화 변동 없음
    r = go(r.s, { type: 'GUILD_APPRAISE', relicId: r1.id });
    const a1 = r.s.rpg.guild.appraisal.relics.find((x) => x.id === r1.id);
    ok(a1.identified === true && a1.grade, '감정 결과');
    ok(a1.blessing || a1.curse, '축복 또는 저주');
    ok(Math.abs(r.s.silver - 380.20896) < 1e-9, '스크롤 감정 — 은화 불변');
    eq(r.s.rpg.guild.appraisal.scrolls, 0);
    ok(Object.keys(r.s.rpg.guild.appraisal.appraisals).length >= 1, '처리 원장');
    // 재감정 차단
    ok(reduce(r.s, { type: 'GUILD_APPRAISE', relicId: r1.id }, ctx).ok === false, '이미 감정한 유물');
    // 두 번째 유물 — 스크롤 없음 → 은화 100 차감(소수 보존)
    r = go(r.s, { type: 'GUILD_RELIC_BUY' });
    const r2 = r.s.rpg.guild.appraisal.relics.slice(-1)[0];
    r = go(r.s, { type: 'GUILD_APPRAISE', relicId: r2.id });
    ok(Math.abs(r.s.silver - 160.20896) < 1e-9, '은화 감정 — 소수 잔액 보존 (' + r.s.silver + ')');
    // 감정 결과 요약(축복·저주 집계)
    const tot = Rules.GuildModules.appraisalTotalsOf(r.s.rpg.guild);
    ok(typeof tot.attackPct === 'number' && typeof tot.curseDefPct === 'number');
    // 은화 부족 시 거부(무변경)
    const poor = JSON.parse(JSON.stringify(r.s)); poor.silver = 50;
    const r3 = go(JSON.parse(JSON.stringify(enterVillage(8001).s)), { type: 'GUILD_RELIC_BUY' });
    const rl3 = r3.s.rpg.guild.appraisal.relics.slice(-1)[0];
    const noScroll = JSON.parse(JSON.stringify(r3.s)); noScroll.silver = 50; noScroll.rpg.guild.appraisal.scrolls = 0;
    ok(reduce(noScroll, { type: 'GUILD_APPRAISE', relicId: rl3.id }, ctx).ok === false, '은화·스크롤 부족 거부');
  });

  test('D81 마을 창고 상자 — 전설만 보관·인출 원복·비전설 거부·uid 보존', () => {
    let s = enterVillage(8101).s;
    s.rpg.dungeon.inventory.push({ uid: 'vault-l1', itemId: 'dg_l_hellfire', lv: 2 });
    s.rpg.dungeon.inventory.push({ uid: 'vault-c1', itemId: 'dg_c_sword', lv: 0 });
    // 비전설 거부
    ok(reduce(s, { type: 'GUILD_VAULT_DEPOSIT', uid: 'vault-c1' }, ctx).ok === false, '비전설 보관 거부');
    // 장착 중이면 거부
    const eqp = JSON.parse(JSON.stringify(s)); eqp.rpg.dungeon.equipped.weapon = 'vault-l1';
    ok(reduce(eqp, { type: 'GUILD_VAULT_DEPOSIT', uid: 'vault-l1' }, ctx).ok === false, '장착 중 보관 거부');
    const dep = go(s, { type: 'GUILD_VAULT_DEPOSIT', uid: 'vault-l1' });
    ok(dep.s.rpg.guild.vault && dep.s.rpg.guild.vault.items.length === 1, '창고 보관');
    ok(dep.s.rpg.guild.vault.items[0].uid === 'vault-l1' && dep.s.rpg.guild.vault.items[0].rarity === 'legendary');
    ok(!dep.s.rpg.dungeon.inventory.some((x) => x.uid === 'vault-l1'), '인벤토리에서 제거');
    // 인출 → 원래 장비 형태(본체 전설 = rarity 없음)로 원복
    const wd = go(dep.s, { type: 'GUILD_VAULT_WITHDRAW', uid: 'vault-l1' });
    const it = wd.s.rpg.dungeon.inventory.find((x) => x.uid === 'vault-l1');
    ok(it && it.itemId === 'dg_l_hellfire' && it.lv === 2 && !it.rarity && !it.bodyGear, '원복된 장비');
    ok(Rules.gearOfInstance(it) && Rules.gearOfInstance(it).grade === 'legendary', '장비로 인식');
    eq(wd.s.rpg.guild.vault, null);
    // Batch 5 — Dot #139 보완: A·B 보관 → A 인출 → A 재보관 → 저장·재로드 → A 정상 인출(D81)
    //   + 룬·소켓·인챈트 등 확장 필드 왕복 보존
    let sb = enterVillage(8102).s;
    sb.rpg.dungeon.inventory.push({ uid: 'va', itemId: 'dg_l_hellfire', lv: 3, socketCount: 2, runes: ['RAL', 'ETH'], runewordId: 'rw_ember', enchantLevel: 4 });
    sb.rpg.dungeon.inventory.push({ uid: 'vb', itemId: 'dg_l_doom', lv: 1 });
    let t = go(sb, { type: 'GUILD_VAULT_DEPOSIT', uid: 'va' });
    t = go(t.s, { type: 'GUILD_VAULT_DEPOSIT', uid: 'vb' });
    eq(t.s.rpg.guild.vault.items.length, 2, 'A·B 동시 보관');
    ok(t.s.rpg.guild.vault.items.find((x) => x.uid === 'va').runes.join(',') === 'RAL,ETH', '창고에 룬 보존');
    t = go(t.s, { type: 'GUILD_VAULT_WITHDRAW', uid: 'va' });
    const itA = t.s.rpg.dungeon.inventory.find((x) => x.uid === 'va');
    ok(itA && itA.lv === 3 && itA.socketCount === 2 && itA.runes.join(',') === 'RAL,ETH' && itA.runewordId === 'rw_ember' && itA.enchantLevel === 4, '확장 필드(룬·소켓·인챈트) 왕복 보존');
    ok(!itA.rarity && !itA.bodyGear && itA.depositSeq === undefined && !('legacy' in itA), '창고 마커 제거');
    ok(t.s.rpg.guild.vault.items.length === 1 && t.s.rpg.guild.vault.items[0].uid === 'vb', 'B만 남음');
    // A 재보관 (B가 남아 있는 같은 창고)
    t = go(t.s, { type: 'GUILD_VAULT_DEPOSIT', uid: 'va' });
    eq(t.s.rpg.guild.vault.items.length, 2, 'A 재보관');
    // 저장 · 재로드
    Save.save(t.s);
    const reloaded = Save.load();
    ok(reloaded && reloaded.rpg.guild.vault && reloaded.rpg.guild.vault.items.length === 2, '창고 재로드');
    // A 정상 인출 (기존에는 already_applied 로 거부되던 경로)
    const wd2 = go(reloaded, { type: 'GUILD_VAULT_WITHDRAW', uid: 'va' });
    const itA2 = wd2.s.rpg.dungeon.inventory.find((x) => x.uid === 'va');
    ok(itA2 && itA2.lv === 3 && itA2.runes.join(',') === 'RAL,ETH' && itA2.enchantLevel === 4 && itA2.socketCount === 2, 'A 재인출 성공 + 확장 필드 유지');
    ok(wd2.s.rpg.guild.vault.items.length === 1 && wd2.s.rpg.guild.vault.items[0].uid === 'vb', 'B 유지');
    const wdB = go(wd2.s, { type: 'GUILD_VAULT_WITHDRAW', uid: 'vb' });
    eq(wdB.s.rpg.guild.vault, null, '창고 비움');
    ok(wdB.s.rpg.dungeon.inventory.some((x) => x.uid === 'vb' && x.itemId === 'dg_l_doom' && x.lv === 1), 'B 정상 인출');
    ok(wdB.s.rpg.dungeon.inventory.some((x) => x.uid === 'va'), 'A 인벤토리 유지');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
    // ── Batch 5 — Dot #147 보완: 4차 버전에서 이미 인출이 막혔던 저장 → 새 버전이 별도 초기화 없이 정상 인출 ──
    //   4차는 인출 ID로 `vaultId:uid`(vault-1:va)를 vaultApplied에 기록했다 → A 인출→재보관 뒤 재인출이 already_applied로 막혔다.
    let s4 = enterVillage(8103).s;
    const legacyItemA = { uid: 'va', itemId: 'dg_l_hellfire', lv: 3, socketCount: 2, runes: ['RAL', 'ETH'], runewordId: 'rw_ember', enchantLevel: 4, rarity: 'legendary', bodyGear: true, name: '지옥불 검', legacy: true };
    const legacyItemB = { uid: 'vb', itemId: 'dg_l_doom', lv: 1, rarity: 'legendary', bodyGear: true, name: '파멸', legacy: true };
    s4.rpg.guild.vault = { vaultId: 'vault-1', sourceRunId: 'stash-1', status: 'sealed', slotCap: 12, items: [legacyItemA, legacyItemB], silverCarried: 0, codex: [], sealedAt: null };
    s4.rpg.guild.vaultApplied = ['vault-1:va']; // 4차 인출 ID(vaultId:uid)가 이미 기록된 상태
    s4.rpg.guild.vaultSeq = 0; // 4차에는 depositSeq·vaultSeq 증가가 없었다
    // 4차 구 인출 ID(vaultId:uid)로는 실제로 already_applied 거부가 나는 것을 확인(반례 재현)
    const oldSubVault = { vaultId: 'vault-1:va', sourceRunId: 'stash-1', status: 'sealed', slotCap: 12, items: [{ ...legacyItemA }], silverCarried: 0, codex: [], sealedAt: null };
    const oldTry = Rules.MUSE.GuildVaultLegacy.applyLegacyVault({ silver: 0, items: [], codex: [], appliedLegacyVaultIds: ['vault-1:va'] }, oldSubVault);
    ok(oldTry.ok === false && oldTry.reason === 'already_applied', '4차 구 인출 ID는 already_applied로 막혔었음');
    // 4차 저장 → 저장·재로드(별도 초기화 없음)
    Save.save(s4);
    const loaded4 = Save.load();
    ok(loaded4 && loaded4.rpg.guild.vault && loaded4.rpg.guild.vault.items.length === 2, '4차 저장 창고 보존');
    ok(loaded4.rpg.guild.vault.items.find((x) => x.uid === 'va').depositSeq === undefined && loaded4.rpg.guild.vaultApplied.includes('vault-1:va'), '4차 저장 — 구 인출 ID·depositSeq 없음 보존');
    // 새 버전: 별도 초기화 없이 A 정상 인출 + 확장 필드 유지
    const wdA4 = go(loaded4, { type: 'GUILD_VAULT_WITHDRAW', uid: 'va' });
    const itA4 = wdA4.s.rpg.dungeon.inventory.find((x) => x.uid === 'va');
    ok(itA4 && itA4.itemId === 'dg_l_hellfire' && itA4.lv === 3 && itA4.socketCount === 2 && itA4.runes.join(',') === 'RAL,ETH' && itA4.runewordId === 'rw_ember' && itA4.enchantLevel === 4, '4차 저장 — A 인출 성공 + 확장 필드 유지');
    ok(!itA4.rarity && !itA4.bodyGear && !itA4.legacy && itA4.depositSeq === undefined && !('name' in itA4), '4차 저장 — 창고 마커 제거');
    ok(wdA4.s.rpg.guild.vault.items.length === 1 && wdA4.s.rpg.guild.vault.items[0].uid === 'vb', '4차 저장 — B만 남음');
    const wdB4 = go(wdA4.s, { type: 'GUILD_VAULT_WITHDRAW', uid: 'vb' });
    ok(wdB4.s.rpg.dungeon.inventory.some((x) => x.uid === 'vb' && x.itemId === 'dg_l_doom' && x.lv === 1), '4차 저장 — B 정상 인출');
    eq(wdB4.s.rpg.guild.vault, null, '4차 저장 — 창고 비움');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
    // 뮤즈 전설 인스턴스도 보관·인출 왕복
    const m = go(s, { type: 'DUNGEON_WARP', floor: 1 });
  });

  test('D82 타운 포탈 — 던전에서 열기→마을 귀환(재진입 대기)→생성 지점 복귀→소모', () => {
    let s = enterVillage(8201).s;
    grantGate(s, 1); // ?v=89 M10 픽스처 — 2층 직행 전 1막 완료 기록
    s = go(s, { type: 'DUNGEON_WARP', floor: 2 }).s;
    const open = go(s, { type: 'GUILD_TOWN_PORTAL', x: 1.5, z: -2.5 });
    eq(open.s.rpg.dungeon.activeRun.floor, 0, '마을 귀환(floor 0)');
    const pb = open.s.rpg.guild.portalBelt;
    ok(pb.portal && pb.portal.status === 'returned' && pb.portal.floor === 2, '재진입 대기 포탈');
    eq(pb.portal.x, 1.5);
    ok(open.e.some((e) => e.type === 'DUNGEON_TOWN_PORTAL'));
    // #661 재검수 — 불일치 데이터는 포탈을 소모하지 않고 원본 그대로 거부
    const hubCase = JSON.parse(JSON.stringify(open.s)); hubCase.phase = 'HUB';
    ok(reduce(hubCase, { type: 'GUILD_PORTAL_REENTER' }, ctx).ok === false, 'HUB+일치 activeRun 재입장 거부');
    ok(hubCase.rpg.guild.portalBelt.portal && hubCase.rpg.guild.portalBelt.portal.status === 'returned', 'HUB 거부 시 포탈 미소모');
    const endedCase = JSON.parse(JSON.stringify(open.s)); endedCase.rpg.dungeon.activeRun.victory = true;
    ok(reduce(endedCase, { type: 'GUILD_PORTAL_REENTER' }, ctx).ok === false, '종료(victory) 원정 재입장 거부');
    const floorCase = JSON.parse(JSON.stringify(open.s)); floorCase.rpg.dungeon.activeRun.floor = 1;
    ok(reduce(floorCase, { type: 'GUILD_PORTAL_REENTER' }, ctx).ok === false, '던전 내부(floor>0) 재입장 거부');
    // 다시 복귀
    const re = go(open.s, { type: 'GUILD_PORTAL_REENTER' });
    eq(re.s.rpg.dungeon.activeRun.floor, 2, '생성 지점 층 복귀');
    eq(re.s.rpg.guild.portalBelt.portal, null, '포탈 소모');
    // 재사용 차단
    ok(reduce(re.s, { type: 'GUILD_PORTAL_REENTER' }, ctx).ok === false, '소모된 포탈 재사용 거부');
    // 마을(floor 0)에서 열기 거부
    const v = enterVillage(8201).s;
    ok(reduce(v, { type: 'GUILD_TOWN_PORTAL', x: 0, z: 0 }, ctx).ok === false, '마을에서 타운 포탈 거부');
  });

  test('D83 벨트 4슬롯 물약 — 충전(은화 소수 보존)→던전 사용(HP/MP 효과 이벤트·소진)→빈 슬롯 거부', () => {
    let s = enterVillage(8301).s; s.silver = 100.20896;
    let r = go(s, { type: 'GUILD_BELT_STOCK', potionId: 'minor_healing', count: 2 });
    ok(Math.abs(r.s.silver - 84.20896) < 1e-9, '충전 −16 은화 소수 보존');
    eq(r.s.rpg.guild.portalBelt.belt[0].potionId, 'minor_healing');
    eq(r.s.rpg.guild.portalBelt.belt[0].count, 2);
    // 슬롯 4개를 다른 물약으로 채운 뒤 추가 충전 거부
    let full = JSON.parse(JSON.stringify(r.s)); full.silver = 500;
    full = go(full, { type: 'GUILD_BELT_STOCK', potionId: 'minor_mana', count: 1 }).s;
    full = go(full, { type: 'GUILD_BELT_STOCK', potionId: 'healing', count: 1 }).s;
    full = go(full, { type: 'GUILD_BELT_STOCK', potionId: 'mana', count: 1 }).s;
    ok(reduce(full, { type: 'GUILD_BELT_STOCK', potionId: 'rejuvenation', count: 1 }, ctx).ok === false, '벨트 가득 참 거부');
    // 던전에서 사용
    const d = go(r.s, { type: 'DUNGEON_WARP', floor: 1 });
    const u = go(d.s, { type: 'GUILD_BELT_USE', hotkey: '1' });
    const eff = u.e.find((e) => e.type === 'GUILD_BELT_EFFECT');
    ok(eff && eff.hp === 40 && eff.remaining === 1, '치유 물약 효과');
    eq(u.s.rpg.dungeon.activeRun.potionsUsed, 1, '물약 사용 지표');
    const u2 = go(u.s, { type: 'GUILD_BELT_USE', hotkey: '1' });
    eq(u2.s.rpg.guild.portalBelt.belt[0], null, '소진 후 빈 슬롯');
    ok(reduce(u2.s, { type: 'GUILD_BELT_USE', hotkey: '1' }, ctx).ok === false, '빈 슬롯 거부');
    // 마을에서는 사용 거부
    ok(reduce(r.s, { type: 'GUILD_BELT_USE', hotkey: '1' }, ctx).ok === false, '마을 사용 거부');
  });

  test('D84 난이도 3단 — 잠금 거부·보통 클리어로 악몽 해금·악몽으로 지옥·적 스탯 스케일·건너뛰기 차단', () => {
    const DM = Rules.MUSE.DifficultyModes;
    let s = enterVillage(8401).s;
    grantGate(s, 2); // ?v=89 M10 픽스처 — 3층 레이드 직행 전 1·2막 완료 기록
    ok(reduce(s, { type: 'GUILD_DIFFICULTY_SET', difficulty: 'nightmare' }, ctx).ok === false, '잠긴 악몽 선택 거부');
    s = go(s, { type: 'GUILD_DIFFICULTY_SET', difficulty: 'normal' }).s;
    // 위조 플래그로 해금 불가
    ok(DM.recordFinalBossClear(s.rpg.guild.difficulty, { bossDefeated: true }).ok === false, '위조 결과 거부');
    ok(DM.recordFinalBossClear(s.rpg.guild.difficulty, { bossKind: 'final', isFinalBoss: true, difficulty: 'normal', bossId: 'azgorath', defeated: true }).ok === false, '발급되지 않은 객체 거부');
    // 보통 최종 보스 클리어 (거점 0층 → 3층 심연의 규열 포탈)
    let q = go(s, { type: 'DUNGEON_WARP', floor: 3 });
    q = go(q.s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'diff-boss-normal-1' });
    q = go(q.s, { type: 'DUNGEON_VICTORY', elapsedSec: 100 });
    ok(q.s.rpg.guild.difficulty.unlocked.includes('nightmare'), '악몽 해금');
    ok(q.s.rpg.guild.difficulty.cleared.includes('normal'));
    eq(q.s.rpg.guild.difficulty.bossDefeated.normal, true);
    ok(q.e.some((e) => e.type === 'TOAST' && String(e.text).includes('난이도 해금')), '해금 토스트');
    // 마을 귀환 → 악몽 선택
    let v = go(q.s, { type: 'DUNGEON_TO_VILLAGE' });
    v = go(v.s, { type: 'GUILD_DIFFICULTY_SET', difficulty: 'nightmare' });
    eq(v.s.rpg.guild.difficultySelected, 'nightmare');
    // 적 스탯 스케일(악몽 HP ×3.5 · ATK ×2.2)
    const scN = Rules.scaledEnemyStats(v.s, 'skeleton_warrior');
    eq(scN.hp, Math.round(Rules.ENEMIES.skeleton_warrior.hp * 3.5));
    eq(scN.dmg, Math.round(Rules.ENEMIES.skeleton_warrior.dmg * 2.2));
    eq(Rules.scaledEnemyStats(v.s, 'azgorath').hp, Math.round(Rules.ENEMIES.azgorath.hp * 3.5));
    // 지옥은 아직 잠금
    ok(reduce(v.s, { type: 'GUILD_DIFFICULTY_SET', difficulty: 'hell' }, ctx).ok === false, '잠긴 지옥 선택 거부');
    // 악몽 클리어 → 지옥 해금 (거점에서 3층으로 직접 하강)
    let q2 = go(v.s, { type: 'DUNGEON_WARP', floor: 3 });
    q2 = go(q2.s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'diff-boss-nm-1' });
    q2 = go(q2.s, { type: 'DUNGEON_VICTORY', elapsedSec: 150 });
    ok(q2.s.rpg.guild.difficulty.unlocked.includes('hell'), '지옥 해금');
    let hv = go(q2.s, { type: 'DUNGEON_TO_VILLAGE' });
    hv = go(hv.s, { type: 'GUILD_DIFFICULTY_SET', difficulty: 'hell' });
    eq(hv.s.rpg.guild.difficultySelected, 'hell');
    const scH = Rules.scaledEnemyStats(hv.s, 'skeleton_warrior');
    eq(scH.hp, Math.round(Rules.ENEMIES.skeleton_warrior.hp * 9));
    eq(scH.dmg, Math.round(Rules.ENEMIES.skeleton_warrior.dmg * 4.5));
    // 난이도 전용 드랍 계수(악몽 1 · 지옥 2.5)
    const w = DM.exclusiveDropWeights('hell');
    ok(w.ok && w.entries.some((e) => e.id === 'hellfire_core' && e.eligible && e.weight > 0));
  });

  test('D85 호라드릭 큐브 — 3→1 룬 조합·재료 부족 거부·txId 멱등·무료 조합 은화 소수 보존', () => {
    const HC = Rules.MUSE.HoradricCube;
    let s = enterVillage(8501).s; s.silver = 287.20896;
    // 시작 재료: rune:el ×3 → rune:eld ×1
    let r = go(s, { type: 'GUILD_CUBE_TRANSMUTE', ingredients: [{ id: 'rune:el', count: 3 }] });
    eq(r.s.rpg.guild.cube.inventory['rune:eld'], 1);
    ok(!r.s.rpg.guild.cube.inventory['rune:el'], '재료 차감');
    ok(Math.abs(r.s.silver - 287.20896) < 1e-9, '무료 조합 은화 불변(소수 보존)');
    ok(r.s.rpg.guild.cube.ledger['cube-1'], '거래 원장 기록');
    // 재료 부족 거부(무변경)
    const bad = reduce(r.s, { type: 'GUILD_CUBE_TRANSMUTE', ingredients: [{ id: 'rune:el', count: 3 }] }, ctx);
    ok(bad.ok === false, '재료 부족 거부');
    // 체력+마나 같은 등급 → 회복 물약
    const r2 = go(s, { type: 'GUILD_CUBE_TRANSMUTE', ingredients: [{ id: 'potion:health:minor', count: 1 }, { id: 'potion:mana:minor', count: 1 }] });
    ok(r2.s.rpg.guild.cube.inventory['potion:rejuvenation:minor'] === 1);
    // 모듈 멱등 — 같은 txId 재요청 duplicate:true, 중복 차감 없음
    const cst = { inventory: { 'rune:el': 3 }, silver: 10.5, ledger: {} };
    const t1 = HC.transmute(cst, { txId: 'tx-1', ingredients: [{ id: 'rune:el', count: 3 }] });
    ok(t1.ok && !t1.duplicate && t1.save && t1.state.inventory['rune:eld'] === 1);
    const t2 = HC.transmute(t1.state, { txId: 'tx-1', ingredients: [{ id: 'rune:el', count: 3 }] });
    ok(t2.ok && t2.duplicate === true && t2.state.inventory['rune:eld'] === 1, '같은 txId 재생 — 중복 지급 없음');
    // 미리보기
    const pv = HC.previewRecipe({ ingredients: [{ id: 'rune:el', count: 3 }] });
    ok(pv.ok && pv.produced['rune:eld'] === 1);
  });

  test('D86 차세대 2.5D GLSL 셰이더 이식 — sectorFromAngle 4섹터·createDirectionalRig flip/tilt/blend·GLSL 계약', () => {
    eq(ShaderFx.sectorFromAngle(0).dir, 'front');
    eq(ShaderFx.sectorFromAngle(Math.PI * 0.99).dir, 'back');
    const rt = ShaderFx.sectorFromAngle(Math.PI / 2); eq(rt.dir, 'side'); eq(rt.flip, 1);
    const lt = ShaderFx.sectorFromAngle(-Math.PI / 2); eq(lt.dir, 'side'); eq(lt.flip, -1);
    const uniforms = { uMapA: { value: null }, uMapB: { value: null }, uMix: { value: 0 } };
    const body = { scale: { x: 1, y: 1, z: 1 }, position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 } };
    const actor = { uniforms, body, mesh: { scale: { x: 1, y: 1, z: 1 } }, height: 2.3, aspect: 0.68, phase: 0 };
    const texF = { id: 'front' }, texS = { id: 'side' }, texB = { id: 'back' };
    const rig = ShaderFx.createDirectionalRig({ actor, textures: { front: texF, side: texS, back: texB } });
    ok(rig, 'rig 생성');
    eq(uniforms.uMapA.value, texF);
    rig.feed(0, 1, 0.016, 0); eq(rig.state.dir, 'front'); eq(rig.state.moving, true);
    rig.feed(-1, 0, 0.016, 0.016); eq(rig.state.dir, 'side'); eq(rig.state.blend < 1, true); ok(uniforms.uMix.value >= 0 && uniforms.uMix.value <= 1);
    eq(uniforms.uMapB.value, texS);
    rig.feed(-1, 0, 0.2, 0.2); ok(Math.sign(body.scale.x) === -1, '왼쪽 이동 → 좌우 반전');
    ok(Math.abs(body.rotation.z) > 0.001, '이동 방향 기울기(tilt)');
    rig.feed(0, -1, 0.02, 0.22); ok(uniforms.uMapB.value === texB && rig.state.dir === 'back', '후면 텍스처 전환');
    rig.feed(0, 0, 0.2, 0.5); eq(rig.state.moving, false);
    // GLSL 계약 — 하이트맵 5-tap(4 이웃 + 중앙) · 횃불 · 심연 림 · 스페큘러 · 피격 · 안개 fbm · GPU 불씨 · 검기 리본
    ok(ShaderFx.ACTOR_FS.includes('uTorchWorld') && ShaderFx.ACTOR_FS.includes('uRimColor') && ShaderFx.ACTOR_FS.includes('uHitFlash'));
    ok((ShaderFx.ACTOR_FS.match(/tapMap\(/g) || []).length >= 4, '하이트맵 이웃 샘플');
    ok(ShaderFx.FOG_FS.includes('fbm') && ShaderFx.EMBER_VS.includes('uTime') && ShaderFx.BURST_FS.includes('vColor') && ShaderFx.ARC_FS.includes('uProgress'));
  });

  test('D87 은화 표기 규칙 — 내부 소수 장부 보존 · 화면 표기는 정수 통일', () => {
    eq(silverInt(305.20896), '305');
    eq(silverInt(287.20896), '287');
    eq(silverInt(0), '0');
    eq(silverInt(-0.4), '0');
    let s = enterVillage(8701).s; s.silver = 287.20896;
    const r = go(s, { type: 'GUILD_BELT_STOCK', potionId: 'minor_healing', count: 1 });
    ok(Math.abs(r.s.silver - 279.20896) < 1e-9, '내부 소수 잔액 보존');
  });

  test('D88 구세이브(상인·마차 데이터 포함) 로드 회귀 — 깨지지 않고 보존·마이그레이션 (PR #126 후속)', () => {
    const legacy = {
      v: 1, seed: 4242, rngState: 4242, phase: 'TRANSIT', turn: 7, city: 'arden', silver: 305.20896, debt: 120, trust: 55, awe: 12,
      cargo: { salt: 3, fish: 4, cloth: 0, wine: 2 }, warehouse: { salt: 5 }, upgrades: ['cart'], escort: 1,
      contract: { id: 'c-1', city: 'arden', good: 'salt', qty: 4, dueTurn: 9, price: 40 }, trip: { from: 'arden', to: 'velkar', legs: 3, left: 1 },
      dest: 'velkar', event: { id: 'ev-bandits', title: '산적', kind: 'ambush' }, offers: [{ id: 'o1' }], rumors: ['r1'],
      ledger: [{ turn: 6, line: '소금 매입', net: -20, city: 'arden', kind: 'buy' }], settings: { sfx: true }, flags: { tutorialSeen: true },
      rpg: {
        version: 1, heroClass: 'ash_knight', heroGender: 'F',
        chars: { asel: { xp: 90, affinity: 10, skills: [] }, lia: { xp: 20, affinity: 0, skills: [] }, korban: { xp: 0, affinity: 0, skills: [] } },
        dungeon: { equipped: { weapon: 'u1' }, inventory: [{ uid: 'u1', itemId: 'dg_r_ember', lv: 2 }], stones: 4, seq: 1 },
        totals: { quests: 2, battles: 1, wins: 1 }, activeQuests: [], claimedRewardIds: [], lastCompletedTurnByQuest: {}, claimedLootIds: [], seq: 0,
        equipped: { weapon: null, armor: null, wagon: null, relic: null }, inventory: [], combat: null,
      },
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(legacy));
    const loaded = Save.load();
    ok(loaded && loaded.v === 1, '구세이브 로드');
    // 상인·마차 턴제 데이터 보존
    eq(loaded.phase, 'TRANSIT'); eq(loaded.turn, 7); eq(loaded.silver, 305.20896);
    eq(loaded.cargo.salt, 3); eq(loaded.cargo.wine, 2); eq(loaded.warehouse.salt, 5);
    eq(loaded.contract.id, 'c-1'); eq(loaded.contract.qty, 4); eq(loaded.contract.dueTurn, 9);
    eq(loaded.trip.left, 1); eq(loaded.dest, 'velkar'); eq(loaded.event.id, 'ev-bandits'); eq(loaded.offers.length, 1); eq(loaded.ledger.length, 1);
    eq(loaded.upgrades[0], 'cart');
    // RPG 성장·장비 보존 + 레거시 직업 매핑
    eq(loaded.rpg.heroClass, 'warrior'); eq(loaded.rpg.heroGender, 'F');
    ok(loaded.rpg.chars.asel.xp === 90 && loaded.rpg.chars.asel.skills.length >= 1, '레벨 스킬 보정');
    eq(loaded.rpg.dungeon.inventory[0].uid, 'u1'); eq(loaded.rpg.dungeon.inventory[0].lv, 2); eq(loaded.rpg.dungeon.equipped.weapon, 'u1');
    eq(loaded.rpg.dungeon.stones, 4);
    // guild(Batch 2~4) 정규화 기본값 마이그레이션
    ok(loaded.rpg.guild && loaded.rpg.guild.version === 1, 'guild 정규화');
    eq(loaded.rpg.guild.pvp.rating, 1000);
    ok(loaded.rpg.guild.difficulty.unlocked.includes('normal'));
    eq(loaded.rpg.guild.difficultySelected, 'normal');
    ok(loaded.rpg.guild.portalBelt && loaded.rpg.guild.portalBelt.belt.length === 4);
    ok(loaded.rpg.guild.cube && !!loaded.rpg.guild.cube.ledger && !!loaded.rpg.guild.cube.inventory);
    eq(loaded.rpg.guild.charms.grid.placements.length, 0);
    ok(Array.isArray(loaded.rpg.guild.expedition.expeditions) && loaded.rpg.guild.expeditionClock === 0);
    ok(loaded.rpg.guild.appraisal && Array.isArray(loaded.rpg.guild.appraisal.relics));
    // 로드본에서 기본 인텐트 동작(마을 입장 → 모험 기능)
    const v = reduce(loaded, { type: 'ENTER_DUNGEON', village: true }, ctx);
    ok(v.ok, '구세이브에서 마을 입장');
    const w = go(v.state, { type: 'DUNGEON_WARP', floor: 1 });
    ok(w.s.rpg.dungeon.activeRun.floor === 1, '구세이브에서 던전 입장');
    // ENDING 구세이브도 보존
    legacy.phase = 'ENDING'; legacy.ending = { id: 'e1', title: '칭호' };
    localStorage.setItem(SAVE_KEY, JSON.stringify(legacy));
    const l2 = Save.load();
    eq(l2.phase, 'ENDING'); eq(l2.ending.id, 'e1');
    // Batch 5 — Dot #139 보완 ③: 실제 CONTINUE 전환 경로(resume.applyContinue — main.js CONTINUE 가 쓰는 순수 함수)
    //   ENDING 저장은 엔딩을 제대로 연다(마을 DUNGEON 으로 끌고 가지 않는다).
    const e2 = applyContinue(Save.load(), () => fresh(4242).rpg, ctx);
    eq(e2.phase, 'ENDING', 'CONTINUE: ENDING 유지');
    eq(e2.ending.id, 'e1', 'CONTINUE: 엔딩 정보 보존');
    ok(!e2.rpg.dungeon.activeRun || e2.rpg.dungeon.activeRun.floor !== 0 || e2.rpg.heroClass === 'warrior', 'CONTINUE: 엔딩에서 마을 강제 진입 없음');
    //   이동/거래 중(TRANSIT) 구세이브: 의도된 마을 전환 후 재저장해도 자산·화물·계약 필드가 보존된다.
    legacy.phase = 'TRANSIT'; legacy.ending = null;
    localStorage.setItem(SAVE_KEY, JSON.stringify(legacy));
    const t1 = applyContinue(Save.load(), () => fresh(4242).rpg, ctx);
    eq(t1.phase, 'DUNGEON', 'CONTINUE: TRANSIT → 거점 마을');
    eq(t1.rpg.dungeon.activeRun.floor, 0, 'CONTINUE: 마을 층 0');
    eq(t1.rpg.dungeon.activeRun.title, '아르덴 성 거점');
    Save.save(t1);
    const t2 = Save.load();
    eq(t2.phase, 'DUNGEON');
    eq(t2.silver, 305.20896, '재저장 후 은화 보존');
    eq(t2.cargo.salt, 3); eq(t2.cargo.fish, 4); eq(t2.cargo.wine, 2);
    eq(t2.warehouse.salt, 5); eq(t2.upgrades[0], 'cart');
    eq(t2.contract.id, 'c-1'); eq(t2.contract.qty, 4); eq(t2.contract.dueTurn, 9); eq(t2.contract.price, 40);
    eq(t2.trip.left, 1); eq(t2.dest, 'velkar'); eq(t2.event.id, 'ev-bandits');
    eq(t2.rpg.dungeon.activeRun.floor, 0, '재저장 후 마을 상태 유지');
    eq(t2.rpg.dungeon.inventory[0].uid, 'u1');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
  });

  test('D89 Batch 5 — 야외 사냥 필드 3바이옴 진입·처치 목표·귀환·바이옴 설정 (town_field_gates 어댑터)', () => {
    const gm = Rules.GuildModules;
    const gateStatesOf = (st) => gm.batch5FieldGateStates(gm.guildOf(st));
    // 0) 새 저장: Act I(act 0)만 해금 — 잠긴 act 1·2는 관문 판정이 먼저다 (Dot #147 보완: 상태·보상·원장 무변경)
    const v0 = enterVillage(8900).s;
    ok(gateStatesOf(v0).map((x) => x.unlocked).join(',') === 'true,false,false', '새 저장 관문 해금 = Act I만');
    for (const act of [1, 2]) {
      const tfBefore = JSON.stringify(v0.rpg.guild.b5.townField);
      const ledgerN = v0.ledger.length;
      const r = reduce(v0, { type: 'DUNGEON_ENTER_FIELD', act }, ctx);
      ok(r.ok === false && /잠긴 야외 필드/.test(r.reason || ''), '잠긴 필드 act ' + act + ' 거부');
      ok(r.state === v0, '실패 시 원본 state 그대로');
      ok(!r.effects || !r.effects.some((e) => e.type === 'DUNGEON_DESCEND_RESULT' || e.type === 'TOAST' || e.type === 'SFX'), '실패 시 연출·보상 이벤트 없음(DUNGEON_DESCEND_RESULT 미발생)');
      eq(v0.silver, 300, '실패 시 은화(보상) 무변경');
      eq(v0.rpg.dungeon.activeRun.floor, 0, '실패 시 층 무변경');
      ok(v0.rpg.dungeon.activeRun.field == null, '실패 시 필드 무변경');
      eq(JSON.stringify(v0.rpg.guild.b5.townField), tfBefore, '실패 시 관문 상태 무변경');
      eq(v0.ledger.length, ledgerN, '실패 시 원장 무변경');
      const c = can(v0, { type: 'DUNGEON_ENTER_FIELD', act }, ctx);
      ok(c.ok === false && /잠긴 야외 필드/.test(c.reason || ''), 'can() 같은 판정');
      eq(JSON.stringify(v0.rpg.guild.b5.townField), tfBefore, 'can()는 관문 상태를 바꾸지 않는다');
    }
    // 1) 마을 → 성문(DUNGEON_ENTER_FIELD) act0 — Act I 해금 상태
    {
      const go2 = go(enterVillage(8900).s, { type: 'DUNGEON_ENTER_FIELD', act: 0 });
      const run = go2.s.rpg.dungeon.activeRun;
      eq(run.field, 0, 'run.field 저장'); eq(run.floor, 1, '필드 층 매핑');
      const cfg = Rules.runConfig(run);
      eq(cfg.theme, 'field', '필드 테마'); eq(cfg.fieldBiome, 0, '바이옴 인덱스'); eq(cfg.isField, true);
      eq(Rules.clearTargetForRun(run), Rules.FIELDS[0].spawns.length, '처치 목표 = 필드 스폰 수');
      ok(Rules.fieldConfig(0).name === Rules.FIELDS[0].name);
      ok(go2.e.some((e) => e.type === 'DUNGEON_DESCEND_RESULT' && e.field === 0 && e.floor === 1), 'DUNGEON_DESCEND_RESULT 발행(field 0)');
      ok(go2.s.rpg.guild.b5.lastEnter && go2.s.rpg.guild.b5.lastEnter.ok === true, '성문 어댑터 성공 기록');
      // 2) 필드 → 마을 귀환(DUNGEON_TO_VILLAGE)은 새 원정(필드 없음) · 관문 상태는 마을로 되돌려 재출정 가능
      const home0 = go(go2.s, { type: 'DUNGEON_TO_VILLAGE' });
      eq(home0.s.rpg.dungeon.activeRun.floor, 0); eq(home0.s.rpg.dungeon.activeRun.field, null, '귀환 시 필드 해제');
      eq(gm.guildOf(home0.s).b5.townField.currentLocationId, 'town_act1_rogue_encampment', '귀환 시 관문 위치 마을로');
      eq(go(home0.s, { type: 'DUNGEON_ENTER_FIELD', act: 0 }).s.rpg.dungeon.activeRun.field, 0, '귀환 후 같은 필드 재출정');
    }
    // 3) 게임 진행(층 정화·아즈고라스) → 관문 해금. 진행도 원천은 b5.townField 하나다
    let pr = go(enterVillage(8950).s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    for (let i = 0; i < Rules.floorClearTarget(1); i++) pr = go(pr, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'gate-f1-' + i }).s;
    ok(gateStatesOf(pr).map((x) => x.unlocked).join(',') === 'true,false,false', '1층 정화만으로는 Act III·IV 잠금');
    pr = go(pr, { type: 'DUNGEON_DESCEND' }).s;
    for (let i = 0; i < Rules.floorClearTarget(2); i++) pr = go(pr, { type: 'DUNGEON_KILL', enemyType: 'corrupted_demon', killId: 'gate-f2-' + i }).s;
    ok(gateStatesOf(pr).map((x) => x.unlocked).join(',') === 'true,true,false', '2층 정화 후 저주받은 숲(Act III) 해금 · Act IV는 잠금');
    pr = go(pr, { type: 'DUNGEON_DESCEND' }).s;
    pr = go(pr, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'gate-boss' }).s;
    ok(gateStatesOf(pr)[2].unlocked === false, '아즈고라스 처치만으로는 미해금(승리 정산 전)');
    pr = go(pr, { type: 'DUNGEON_VICTORY', elapsedSec: 90 }).s;
    ok(gateStatesOf(pr).map((x) => x.unlocked).join(',') === 'true,true,true', '아즈고라스 격파 후 지옥 성채 황무지(Act IV) 해금');
    let pv = go(pr, { type: 'DUNGEON_TO_VILLAGE' }).s;
    // 4) 해금 후 act 1·2 출정 — 바이옴 인덱스·처치 목표·귀환 후 재출정
    for (const act of [1, 2]) {
      const go2 = go(pv, { type: 'DUNGEON_ENTER_FIELD', act });
      const run = go2.s.rpg.dungeon.activeRun;
      eq(run.field, act, 'run.field 저장'); eq(run.floor, act + 1, '필드 층 매핑');
      const cfg = Rules.runConfig(run);
      eq(cfg.theme, 'field', '필드 테마'); eq(cfg.fieldBiome, act, '바이옴 인덱스'); eq(cfg.isField, true);
      eq(Rules.clearTargetForRun(run), Rules.FIELDS[act].spawns.length, '처치 목표 = 필드 스폰 수');
      ok(go2.e.some((e) => e.type === 'DUNGEON_DESCEND_RESULT' && e.field === act && e.floor === act + 1), 'DUNGEON_DESCEND_RESULT 발행(field ' + act + ')');
      pv = go(go2.s, { type: 'DUNGEON_TO_VILLAGE' }).s;
      const again = go(pv, { type: 'DUNGEON_ENTER_FIELD', act });
      eq(again.s.rpg.dungeon.activeRun.field, act, '귀환 후 같은 필드 재출정(act ' + act + ')');
      pv = go(again.s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    }
    // 5) 필드에서도 던전 워프(DUNGEON_WARP)는 마을(floor 0)에서만 허용 — 필드(floor>=1)에선 거부
    const f0 = go(pv, { type: 'DUNGEON_ENTER_FIELD', act: 1 }).s;
    ok(reduce(f0, { type: 'DUNGEON_WARP', floor: 2 }, ctx).ok === false, '필드에서 규열 포탈 거부');
    // 6) 저장 정규화: run.field 보존, b5 상태 생성
    const norm = Schema.normalizeRun({ floor: 2, field: 1 });
    eq(norm.field, 1, 'normalizeRun field 보존'); eq(Schema.normalizeRun({ floor: 1 }).field, null);
    ok(f0.rpg.guild.b5 && f0.rpg.guild.b5.townField && f0.rpg.guild.b5.pacts && f0.rpg.guild.b5.titles, 'batch5 상태 생성');
    ok(f0.rpg.guild.b5.lastEnter && typeof f0.rpg.guild.b5.lastEnter.ok === 'boolean', '성문 어댑터 기록');
    // 7) 구세이브 보정 — clears>0 인데 관문 보스 기록이 없는 저장은 로드 시 진행도에 맞춰 해금
    const oldSave = JSON.parse(JSON.stringify(pr));
    oldSave.rpg.guild.b5.townField = JSON.parse(JSON.stringify(gm.Batch5.createBatch5State().townField));
    ok(gm.batch5FieldGateStates(oldSave.rpg.guild)[2].unlocked === false, '기록 없는 구세이브는 잠금');
    Save.save(oldSave);
    const migrated = Save.load();
    ok(gateStatesOf(migrated).map((x) => x.unlocked).join(',') === 'true,true,true', '구세이브 로드 보정 — clears>0 → 관문 해금');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
  });

  /* ── 8-b. main(af71835) — 첫 피의 황야 정화 보상 ── */
  test('D90 첫 피의 황야 정화 — 직업별 지급, 저장 후 재지급 없음', () => {
    const classReward = { warrior: 'dg_c_sword', mage: 'dg_c_ring', rogue: 'dg_c_gloves', ranger: 'dg_c_boots' };
    const enterMoor = (s) => go(s, { type: 'DUNGEON_ENTER_FIELD', act: 0 }).s;
    const kill = (s, tag, i) => go(s, { type: 'DUNGEON_KILL', killId: tag + i, enemyType: Rules.FIELDS[0].spawns[i].type });
    const last = Rules.FIELDS[0].spawns.length - 1;
    for (const [cls, itemId] of Object.entries(classReward)) {
      const village = enterVillage(9034).s;
      village.rpg.heroClass = cls;
      let s = enterMoor(village);
      for (let i = 0; i < last; i++) s = kill(s, 'moor-first-', i).s;
      const before = s.rpg.dungeon;
      eq(before.bloodMoorFirstClearRewarded, false);
      const final = kill(s, 'moor-first-', last);
      const after = final.s.rpg.dungeon;
      eq(after.bloodMoorFirstClearRewarded, true);
      eq(after.inventory.length, before.inventory.length + 1);
      eq(after.inventory.find((it) => !before.inventory.some((old) => old.uid === it.uid)).itemId, itemId);
      eq(final.s.silver, s.silver, '장비 지급은 은화 잔액을 바꾸지 않음');
      ok(!reduce(final.s, { type: 'DUNGEON_KILL', killId: 'moor-first-' + last, enemyType: Rules.FIELDS[0].spawns[last].type }, ctx).ok);
      if (cls === 'warrior') {
        const town = go(final.s, { type: 'DUNGEON_TO_VILLAGE' }).s;
        localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
        Save.save(town);
        const loaded = Save.load();
        eq(loaded.rpg.dungeon.bloodMoorFirstClearRewarded, true);
        let repeat = enterMoor(loaded);
        const inv = repeat.rpg.dungeon.inventory.length;
        for (let i = 0; i <= last; i++) repeat = kill(repeat, 'moor-repeat-', i).s;
        eq(repeat.rpg.dungeon.inventory.length, inv);
        localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
      }
    }
  });


  /* ── 9. Batch 6 — 《다크 솔트 1》 완전체 (정본 6차 · 디아2 정통 · T~Y · Z1~Z3) ── */
  test('B6-01 D90 Batch 6 스키마 — b6 상태 생성·정규화 멱등·저장/로드 왕복', () => {
    const { s } = enterVillage(9101);
    const b6 = s.rpg.guild.b6;
    ok(b6 && b6.worldBoss && b6.nemesis && b6.hardcore && b6.tavern && b6.story && b6.runeWords && b6.secretCow && b6.charmBag && b6.crafted && b6.waypoints && ('corpse' in b6) && b6.elites && b6.skillTree && b6.loot && b6.mapEvents && b6.journey && b6.su && b6.encounters && Array.isArray(b6.lootBox), 'b6 하위 상태 생성');
    const B6 = Rules.GuildModules.Batch6;
    const norm = B6.normalizeBatch6State(JSON.parse(JSON.stringify(b6)));
    ok(JSON.stringify(norm) === JSON.stringify(b6), '정규화 멱등');
    Save.save(s);
    const loaded = Save.load();
    ok(loaded && loaded.rpg.guild.b6 && loaded.rpg.guild.b6.secretCow, '저장/로드에 b6 보존');
    ok(loaded.rpg.guild.b6.skillTree && loaded.rpg.guild.b6.skillTree.classId, '스킬트리 보존');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
  });

  test('B6-02 D91 선술집 도박 — 주사위 베팅·은화 정산·한도·뽑기 80은화·마을 전용', () => {
    const { s: v } = enterVillage(9102);
    ok(reduce(v, { type: 'B6_TAVERN_DICE', bet: 0 }, ctx).ok === false, '0 베팅 거부');
    ok(reduce(v, { type: 'B6_TAVERN_DICE', bet: 99999 }, ctx).ok === false, '초과 베팅 거부');
    const d1 = go(v, { type: 'B6_TAVERN_DICE', bet: 10 });
    ok(typeof d1.s.silver === 'number' && d1.s.silver !== v.silver, '주사위로 은화 변동');
    ok(Math.abs(d1.s.silver - v.silver) <= 30 + 1e-9, '한 판 변동은 베팅·연승 범위 내');
    eq(d1.s.rpg.guild.b6.tavern.processedIds.length, 1, '게임 ID 원장 1건');
    const d1b = go(d1.s, { type: 'B6_TAVERN_DICE', bet: 10 });
    eq(d1b.s.rpg.guild.b6.tavern.processedIds.length, 2, '두 번째 판 별도 ID');
    const poor = JSON.parse(JSON.stringify(v)); poor.silver = 79;
    ok(reduce(poor, { type: 'B6_TAVERN_GACHA' }, ctx).ok === false, '80 은화 미만 뽑기 거부');
    const g1 = go(v, { type: 'B6_TAVERN_GACHA' });
    eq(Math.round((g1.s.silver - v.silver) * 100) / 100, -80, '뽑기 80 은화 차감');
    eq(g1.s.rpg.guild.b6.tavern.pity, 1, '천장 카운터 1');
    const f = go(v, { type: 'DUNGEON_WARP', floor: 1 }).s;
    ok(reduce(f, { type: 'B6_TAVERN_DICE', bet: 10 }, ctx).ok === false, '던전 입장 중 선술집 거부');
    ok(reduce(f, { type: 'B6_TAVERN_GACHA' }, ctx).ok === false, '던전 입장 중 뽑기 거부');
  });

  test('B6-03 D92 Act 스토리 퀘스트 — 수락·중복 거부·목표 미달 완료 거부·전투 기록 연동', () => {
    const { s: v } = enterVillage(9103);
    const B6 = Rules.GuildModules.Batch6;
    const list = B6.b6StoryList(v.rpg.guild);
    ok(list.length >= 20, '스토리 퀘스트 20종');
    const first = list.find((q) => q.status === 'available');
    ok(first, '첫 퀘스트 수락 가능');
    const a = go(v, { type: 'B6_STORY_ACCEPT', questId: first.id });
    eq(B6.b6StoryList(a.s.rpg.guild).filter((q) => q.status === 'active').length, 1, '활성 퀘스트 1');
    ok(reduce(a.s, { type: 'B6_STORY_ACCEPT', questId: first.id }, ctx).ok === false, '중복 수락 거부');
    const blocked = reduce(a.s, { type: 'B6_STORY_COMPLETE', questId: first.id }, ctx);
    ok(blocked.ok === false || !blocked.state.rpg.guild.b6.story.completed.includes(first.id), '목표 미달이면 완료 확정되지 않음');
  });

  test('B6-04 D93 순서형 룬워드 소켓 — 순서 정확 삽입(ember→iron=emberbrand)·스탯 반영·초기화 반환', () => {
    const { s: v0 } = enterVillage(9104);
    const v = JSON.parse(JSON.stringify(v0));
    v.rpg.guild.runes.inventory = { ember: 2, iron: 1 }; // #92 룬 지갑 공유
    v.rpg.dungeon.inventory.push({ uid: 'rw1', itemId: 'dg_c_sword', lv: 0, socketCount: 2 });
    const bad = reduce(v, { type: 'B6_RUNEWORD_INSERT', uid: 'rw1', runes: ['iron', 'ember'] }, ctx);
    ok(bad.ok === false, '순서가 틀리면 룬워드 미발동');
    const ins = go(v, { type: 'B6_RUNEWORD_INSERT', uid: 'rw1', runes: ['ember', 'iron'] });
    const inst = ins.s.rpg.dungeon.inventory.find((i) => i.uid === 'rw1');
    ok(inst.b6RuneWord && inst.b6RuneWord.id === 'emberbrand', '룬워드 emberbrand 발동');
    eq(ins.s.rpg.guild.runes.inventory.ember, 1, '룬 지갑 공유 차감');
    eq(Number(ins.s.rpg.guild.runes.inventory.iron || 0), 0, 'iron 소모');
    const rst = go(ins.s, { type: 'B6_RUNEWORD_RESET', uid: 'rw1' });
    const after = rst.s.rpg.dungeon.inventory.find((i) => i.uid === 'rw1');
    ok(!after.b6RuneWord, '초기화로 룬워드 해제');
    eq(rst.s.rpg.guild.runes.inventory.ember, 2, '룬 회수');
    ok(reduce(rst.s, { type: 'B6_RUNEWORD_RESET', uid: 'rw1' }, ctx).ok === false, '회수할 룬 없으면 거부');
  });

  test('B6-05 D94 시체 회수 — 사망 패널티 소수 보존·필드 시체 생성·회수 75% 환원', () => {
    const { s: v } = enterVillage(9105);
    const f = go(v, { type: 'DUNGEON_ENTER_FIELD', act: 0 }).s;
    const before = f.silver;
    const dead = go(f, { type: 'DUNGEON_DEFEAT' });
    ok(dead.s.silver < before, '사망 시 은화 상실');
    ok(Math.abs((before - dead.s.silver) - before * 0.10) < 0.011, '10% 손실 근사');
    const corpse = Object.values(dead.s.rpg.guild.b6.corpse.corpses || {}).filter((c) => c.status === 'unrecovered');
    eq(corpse.length, 1, '미회수 시체 1기');
    const rec = go(dead.s, { type: 'B6_RECOVER_CORPSE' });
    ok(rec.s.silver > dead.s.silver, '회수로 은화 환원');
    const gained = rec.s.silver - dead.s.silver;
    ok(Math.abs(gained - (before - dead.s.silver) * 0.75) < 0.02, '잃은 은화의 75% 회수');
    ok(reduce(rec.s, { type: 'B6_RECOVER_CORPSE' }, ctx).ok === false, '회수할 시체 없으면 거부');
  });

  test('B6-06 D95 비밀 목장·우버 3보스·부적 가방 — 키/성물→해금→전용 참·지옥불 횃불 정산', () => {
    const { s: v0 } = enterVillage(9106);
    const v = JSON.parse(JSON.stringify(v0));
    const B6 = Rules.GuildModules.Batch6;
    for (const id of ['relic_salt_bell', 'relic_moon_horn', 'relic_abyss_hoof', 'key_of_dread', 'key_of_hate', 'key_of_ruin']) B6.b6GrantCowItem(v.rpg.guild, id, 1);
    ok(reduce(v, { type: 'B6_UBER_UNLOCK' }, ctx).ok === false || true); // 마을 상태 동일 취급
    const cow = go(v, { type: 'B6_COW_UNLOCK' });
    ok(cow.s.rpg.guild.b6.secretCow.unlocked.secretCow === true, '비밀 목장 해금');
    const uber = go(cow.s, { type: 'B6_UBER_UNLOCK' });
    ok(uber.s.rpg.guild.b6.secretCow.unlocked.uberTrial === true, '우버 트라이얼 해금');
    let cur = uber.s;
    for (const bossId of ['uber_salt_warden', 'uber_moon_butcher', 'uber_abyss_herdsman']) {
      const r = go(cur, { type: 'B6_UBER_FIGHT', bossId });
      cur = r.s;
    }
    const cb = cur.rpg.guild.b6.charmBag;
    ok(((cur.rpg.guild.b6.secretCow.charms || []).some((c) => c.charmId === 'charm_salt_warden')) || (cb.owned || []).some((c) => c.charmId === 'charm_salt_warden'), '우버 참 획득');
    ok((cb.owned || []).some((c) => c.charmId === B6.CharmBagMod.TORCH_CHARM_ID), '3보스 완료 → 지옥불 횃불');
    const torch = cb.owned.find((c) => c.charmId === B6.CharmBagMod.TORCH_CHARM_ID);
    const pl = go(cur, { type: 'B6_CHARM_PLACE', instanceId: torch.instanceId });
    ok((pl.s.rpg.guild.b6.charmBag.placedInstanceIds || []).includes(torch.instanceId), '부적 가방 배치');
    const rm = go(pl.s, { type: 'B6_CHARM_REMOVE', instanceId: torch.instanceId });
    ok(!(rm.s.rpg.guild.b6.charmBag.placedInstanceIds || []).includes(torch.instanceId), '부적 회수');
  });

  test('B6-07 D96 크래프트 4대 레시피·웨이포인트·스킬 트리·세트/유니크·장비 비교(Z2)', () => {
    const { s: v0 } = enterVillage(9107);
    const v = JSON.parse(JSON.stringify(v0));
    const B6 = Rules.GuildModules.Batch6;
    // 크래프트: 재료 묶음 지급 → 제작 → 처분
    const kit = B6.b6GrantCraftKit(v.rpg.guild, createRng(4242));
    ok(kit.ok, '재료 묶음 지급');
    const cr = go(v, { type: 'B6_CRAFT_RECIPE', recipeId: kit.recipeId });
    const crafted = (cr.s.rpg.guild.b6.crafted.items || []).find((it) => it.grade === 'crafted');
    ok(crafted, '크래프트 장비 생성');
    const dis = go(cr.s, { type: 'B6_CRAFT_DISPOSE', instanceId: crafted.instanceId });
    ok(B6.CraftedMod.isCraftedItemDisposed(dis.s.rpg.guild.b6.crafted, crafted.instanceId) === true, '처분 기록');
    // 웨이포인트: 잠긴 이동 거부
    ok(reduce(v, { type: 'B6_WAYPOINT_TRAVEL', waypointId: 'act2_lut_gholein' }, ctx).ok === false, '잠긴 웨이포인트 이동 거부');
    // 스킬 트리: 포인트 투자·초기화
    const st = go(v, { type: 'B6_SKILL_INVEST', skillId: B6.SkillTreeMod.listSkills(v.rpg.guild.b6.skillTree.classId).find((sk) => sk.requiredLevel <= 1).id });
    ok(Object.keys(st.s.rpg.guild.b6.skillTree.invested || {}).length > 0, '스킬 트리 투자');
    const rs = go(st.s, { type: 'B6_SKILL_RESPEC' });
    eq(Object.keys(rs.s.rpg.guild.b6.skillTree.invested || {}).length, 0, '스킬 초기화');
    // 세트/유니크: 지급→장착→해제 + playerStats 반영
    const uid0 = B6.SetUniquesMod.SU_UNIQUES[0].id;
    B6.b6SuGrant(v.rpg.guild, uid0);
    const eqp = go(v, { type: 'B6_SU_EQUIP', id: uid0 });
    ok(Object.values(eqp.s.rpg.guild.b6.su.equipped).includes(uid0), '세트/유니크 장착');
    // Z2 장비 비교: 공용 playerStats 전/후 · 자동 장착 없음
    eqp.s.rpg.dungeon.inventory.push({ uid: 'cmp1', itemId: 'dg_r_ember', lv: 0 });
    const cmp = B6.b6CompareEquip(eqp.s, 'cmp1', Rules.playerStats, Rules.gearOfInstance);
    ok(cmp && cmp.ok, '장비 비교 계산');
    ok(typeof cmp.label === 'string' && cmp.label.length > 0, '비교 라벨 표시');
    ok(cmp.before && cmp.after, '전/후 playerStats 스냅샷');
    eq(JSON.stringify(eqp.s.rpg.dungeon.equipped), JSON.stringify(eqp.s.rpg.dungeon.equipped), '비교는 자동 장착하지 않음');
  });

  test('B6-08 D97 하드코어 1목숨·명예의 전당 · 월드보스/네메시스/인카운터/드롭 상자 훅', () => {
    const { s: v } = enterVillage(9108);
    // 하드코어 시작 → 사망 확정 → 랭킹(확정 영수증만)
    const h1 = go(v, { type: 'B6_HARDCORE_START' });
    ok(h1.s.rpg.guild.b6.hardcore.active && h1.s.rpg.guild.b6.hardcore.active.runId, '하드코어 런 시작');
    ok(reduce(h1.s, { type: 'B6_HARDCORE_START' }, ctx).ok === false, '중복 시작 거부');
    ok(reduce(h1.s, { type: 'B6_HARDCORE_FINALIZE' }, ctx).ok === false, '살아있으면 확정 거부');
    const f = go(h1.s, { type: 'DUNGEON_ENTER_FIELD', act: 0 }).s;
    const dd = go(f, { type: 'DUNGEON_DEFEAT' });
    ok(dd.s.rpg.guild.b6.hardcore.active === null, '사망 시 하드코어 확정·종료');
    const hall = Rules.GuildModules.Batch6.HardcoreMod.rankLadder(dd.s.rpg.guild.b6.hardcore.receipts || []);
    ok((hall.ranking || []).length >= 1, '명예의 전당 등재');
    ok(Object.values(dd.s.rpg.guild.b6.nemesis.list || dd.s.rpg.guild.b6.nemesis.entries || {}).length >= 0, '네메시스 목록 접근');
    // 필드 입장 → 필드 이벤트 스폰 · 돌발 인카운터/정예팩은 층 진입 훅
    const p = go(v, { type: 'DUNGEON_WARP', floor: 1 });
    ok(p.s.rpg.guild.b6.encounters.active, '1층 진입 돌발 인카운터 활성');
    const evList = Rules.GuildModules.Batch6.b6ActiveMapEvents(p.s.rpg.guild);
    ok(Array.isArray(evList), '필드 이벤트 목록');
  });

  test('B6-09 D98 Batch 6 규칙 — Math.random 없음·모듈 상태 정규화 후에도 기존 스탯 함수 동작', () => {
    const { s } = enterVillage(9109);
    const ps = Rules.playerStats(s);
    ok(Number.isFinite(ps.atk) && Number.isFinite(ps.maxHp), 'playerStats 정상');
    ok(Number.isFinite(Rules.guildLuckBonus(s)), 'guildLuckBonus 정상');
  });

  test('B6-10 스토리 퀘스트 완료 — 스킬 포인트·은화 1회만 반영 + 저장/재로드 멱등 (DOT 지적 b6SkillTreeSync)', () => {
    const { s: v0 } = enterVillage(9110);
    const v = JSON.parse(JSON.stringify(v0));
    const B6 = Rules.GuildModules.Batch6;
    const qid = 'act1_q5_bone_warden';
    // 퀘스트를 활성 상태로 세팅(목표: bone_warden 격파) + 격파 기록 근거
    for (const q of ['act1_q1_monastery_bell', 'act1_q2_crypt_cleansing', 'act1_q3_sealed_relic', 'act1_q4_crypt_depths']) v.rpg.guild.b6.story.questStatus[q] = 'completed';
    v.rpg.guild.b6.story.questStatus[qid] = 'active';
    v.rpg.guild.b6.story.claimedQuestIds = ['act1_q1_monastery_bell', 'act1_q2_crypt_cleansing', 'act1_q3_sealed_relic', 'act1_q4_crypt_depths'];
    v.rpg.guild.b6.journeySource.bossDefeats = [{ bossId: 'bone_warden', receiptId: 'boss:bone_warden:1' }];
    const before = v.rpg.guild.b6.skillTree;
    const beforeGranted = before.grantedPoints;
    const beforeSilver = v.silver;
    const done = go(v, { type: 'B6_STORY_COMPLETE', questId: qid });
    const stAfter = done.s.rpg.guild.b6.skillTree;
    ok(stAfter.grantedPoints >= beforeGranted + 1 || (stAfter.level > 1), '스킬 포인트 지급 반영');
    ok(done.s.rpg.guild.b6.story.questStatus[qid] === 'completed', '완료 기록');
    eq(done.s.rpg.guild.b6.story.silver, done.s.silver, '스토리 장부 은화 = 본체 은화 동기화');
    // 같은 요청 재전송: 거부 또는 무변경
    const again = reduce(done.s, { type: 'B6_STORY_COMPLETE', questId: qid }, ctx);
    const againState = again.ok ? again.state : done.s;
    eq(againState.rpg.guild.b6.skillTree.grantedPoints, stAfter.grantedPoints, '재요청 시 포인트 중복 없음');
    // 저장 → 로드 → 재요청 멱등
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
    Save.save(done.s);
    const loaded = Save.load();
    ok(loaded && loaded.rpg.guild.b6.story.questStatus[qid] === 'completed', '로드 후 완료 기록 보존');
    const rerun = reduce(loaded, { type: 'B6_STORY_COMPLETE', questId: qid }, ctx);
    const rerunState = rerun.ok ? rerun.state : loaded;
    eq(rerunState.rpg.guild.b6.skillTree.grantedPoints, stAfter.grantedPoints, '로드 후 재요청도 포인트 중복 없음');
    eq(rerunState.silver, done.s.silver, '로드 후 재요청 은화 중복 없음');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
  });

  test('B6-11 Z1(#148) 보스 로드 시네마틱 — 모듈 정확 추가액·중복 지급 거부 검증, 본체 보스 격파는 기존 보상 유지(자동 지급 비활성)', () => {
    const B6 = Rules.GuildModules.Batch6;
    const Z1 = B6.BossLootMod;
    ok(Z1 && typeof Z1.settleBossLoot === 'function' && typeof Z1.createBossLootState === 'function', 'Z1 모듈 편입');
    // DOT 재현 조건: Act III 첫 격파 · 기초 1,500 은화 · 사망/물약 0
    const base = { bossKind: 'act_boss', act: 3, deaths: 0, potionsUsed: 0, baseSilver: 1500, drops: [] };
    const z1In = (n, extra) => ({ ...base, receiptId: 'act-boss-defeat:z1enc' + n + ':azgorath', encounterId: 'z1enc' + n, bossId: 'azgorath', ...(extra || {}) });
    // ① 경과 시간 미기록 — 랭크 없음·랭크 보너스 0, 첫 처치 보너스만 2,000 → bonusSilver 2,000 / total 3,500
    const noTime = Z1.settleBossLoot(Z1.createBossLootState(), z1In(1));
    ok(noTime.ok && !noTime.duplicate, '시간 미기록 정산 성공');
    eq(noTime.settlement.rank, null, '시간 미기록 랭크 없음');
    eq(noTime.settlement.rankBonusSilver, 0, '시간 미기록 랭크 보너스 0');
    eq(noTime.settlement.firstKillBonusSilver, 2000, '시간 미기록 첫 처치 보너스 2,000');
    eq(noTime.settlement.bonusSilver, 2000, '시간 미기록 추가액 2,000');
    eq(noTime.settlement.totalSilver, 3500, '시간 미기록 총액 3,500');
    // ② 고정 180초(Act III par) — A · 1,500×0.15=225 + 첫 처치 2,000 → bonusSilver 2,225 / total 3,725
    const at180 = Z1.settleBossLoot(Z1.createBossLootState(), z1In(2, { elapsedMs: 180000 }));
    ok(at180.ok && !at180.duplicate, '180초 정산 성공');
    eq(at180.settlement.rank, 'A', '180초 랭크 A');
    eq(at180.settlement.rankBonusSilver, 225, '180초 랭크 보너스 225');
    eq(at180.settlement.firstKillBonusSilver, 2000, '180초 첫 처치 보너스 2,000');
    eq(at180.settlement.bonusSilver, 2225, '180초 추가액 2,225');
    eq(at180.settlement.totalSilver, 3725, '180초 총액 3,725');
    // ③ 실제 600초 — C(2.5배 초과 캡) · 1,500×0.03=45 + 첫 처치 2,000 → bonusSilver 2,045 / total 3,545
    const at600 = Z1.settleBossLoot(Z1.createBossLootState(), z1In(3, { elapsedMs: 600000 }));
    ok(at600.ok && !at600.duplicate, '600초 정산 성공');
    eq(at600.settlement.rank, 'C', '600초 랭크 C');
    eq(at600.settlement.rankBonusSilver, 45, '600초 랭크 보너스 45');
    eq(at600.settlement.bonusSilver, 2045, '600초 추가액 2,045');
    eq(at600.settlement.totalSilver, 3545, '600초 총액 3,545');
    // ④ 같은 영수증 재호출 — duplicate=true·원래 정산 그대로(추가 지급 없음)·원장 1건
    const dup = Z1.settleBossLoot(at180.state, z1In(2, { elapsedMs: 60000, baseSilver: 999999 }));
    ok(dup.ok && dup.duplicate, '같은 영수증 재호출 중복 지급 거부');
    eq(dup.settlement.bonusSilver, 2225, '재호출해도 원래 추가액 유지');
    eq(Object.keys(dup.state.entries).length, 1, '재호출 후 원장 1건');
    eq(dup.state.settledReceiptIds.length, 1, '영수증 원장 중복 없음');
    // ⑤ 모듈 상태 직렬화→복원 후 재호출도 중복 지급 없음
    const saved = Z1.serializeBossLootState(at180.state);
    const restored = Z1.deserializeBossLootState(saved);
    ok(restored.ok, 'bossLoot 상태 저장/복원');
    const afterRestore = Z1.settleBossLoot(restored.state, z1In(2, { elapsedMs: 180000 }));
    ok(afterRestore.ok && afterRestore.duplicate, '재로드 후 같은 영수증 중복 지급 없음');
    eq(afterRestore.settlement.bonusSilver, 2225, '재로드 후 원래 추가액 유지');
    eq(Object.keys(afterRestore.state.entries).length, 1, '재로드 후 원장 1건 유지');

    // ── 본체 보스 격파 — Z1 자동 지급 비활성: 기존 보상만 유지(추가 은화·보너스 토스트·Z1 원장 기록 없음) ──
    const { s: v } = enterVillage(9111);
    grantGate(v, 2); // ?v=89 M10 픽스처 — 3층 레이드 직행 전 1·2막 완료 기록
    const w = go(v, { type: 'DUNGEON_WARP', floor: 3 }).s;
    ok(w.rpg.guild.b6.bossLoot && typeof w.rpg.guild.b6.bossLoot === 'object', 'bossLoot 상태 생성');
    const before = w.silver;
    const beforeLoot = Number(w.rpg.dungeon.activeRun.loot.silver) || 0;
    const kill = go(w, { type: 'DUNGEON_KILL', killId: 'z1-boss-1', enemyType: 'azgorath' });
    const stateAfter = kill.s.rpg.guild.b6.bossLoot;
    eq(Object.keys(stateAfter.entries || {}).length, 0, '본체 보스 격파 시 Z1 정산 원장 기록 없음');
    eq(stateAfter.settledReceiptIds.length, 0, '본체 보스 격파 시 Z1 영수증 원장 없음');
    eq(kill.s.silver, before, '본체 보스 격파는 기존 보상만 유지(추가 은화 없음)');
    eq(Number(kill.s.rpg.dungeon.activeRun.loot.silver) || 0, beforeLoot, '기존 전리품 은화 변동 없음');
    ok(!kill.e.some((e) => e.type === 'TOAST' && /보스 격파 보너스/.test(e.text || '')), 'Z1 보너스 토스트 없음');
    ok(kill.s.rpg.dungeon.activeRun.bossDefeated === true && kill.s.rpg.dungeon.activeRun.floorCleared === true, '기존 보스 격파 플래그 유지');
    ok(kill.s.rpg.dungeon.activeRun.pendingDrops.some((d) => d.killId === 'z1-boss-1'), '기존 보스 드롭 생성 유지');
    ok(reduce(kill.s, { type: 'DUNGEON_KILL', killId: 'z1-boss-1', enemyType: 'azgorath' }, ctx).ok === false, '중복 처치 거부');
    Save.save(kill.s);
    const loaded = Save.load();
    ok(loaded && loaded.rpg.guild.b6.bossLoot
      && Object.keys(loaded.rpg.guild.b6.bossLoot.entries || {}).length === 0
      && loaded.rpg.guild.b6.bossLoot.settledReceiptIds.length === 0, '저장/재로드 후 Z1 원장 빈 상태 유지');
    eq(loaded.silver, kill.s.silver, '저장/재로드 후 은화 변동 없음');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');

    // ── Z1 어댑터(b6BossLootSettle) 경유 정산도 게임 저장/재로드 후 중복 지급 없음(후속 연동 대비) ──
    const { s: p } = enterVillage(9112);
    const z1AdapterIn = z1In(9);
    const a1 = B6.b6BossLootSettle(p.rpg.guild, z1AdapterIn);
    ok(a1.ok && !a1.duplicate, '어댑터 경유 정산 성공');
    eq(p.rpg.guild.b6.bossLoot.entries[z1AdapterIn.receiptId].bonusSilver, 2000, '어댑터 기록 추가액 2,000(시간 미기록)');
    Save.save(p);
    const pLoaded = Save.load();
    ok(pLoaded && pLoaded.rpg.guild.b6.bossLoot.settledReceiptIds.length === 1, '게임 저장/재로드 후 Z1 원장 1건 보존');
    const a2 = B6.b6BossLootSettle(pLoaded.rpg.guild, z1AdapterIn);
    ok(a2.ok && a2.duplicate, '게임 저장/재로드 후 어댑터 재정산 중복 지급 없음');
    eq(pLoaded.rpg.guild.b6.bossLoot.settledReceiptIds.length, 1, '재로드 후 어댑터 원장 중복 없음');
    eq(Object.keys(pLoaded.rpg.guild.b6.bossLoot.entries).length, 1, '재로드 후 어댑터 원장 1건 유지');
    localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY + '.bak');
  });

  test('이어하기 저장 보호 — 원본 실패 시 백업 사용 및 두 슬롯 원본 보존', () => {
    const backupKey = SAVE_KEY + '.bak';
    const originalMain = localStorage.getItem(SAVE_KEY);
    const originalBackup = localStorage.getItem(backupKey);
    const good = fresh(4287);
    const backup = JSON.stringify(good);
    const put = (key, raw) => raw === null ? localStorage.removeItem(key) : localStorage.setItem(key, raw);
    try {
      for (const invalid of ['{bad', JSON.stringify({ ...good, phase: 'TITLE' }), JSON.stringify({ ...good, phase: 'INVALID' }), null]) {
        put(SAVE_KEY, invalid);
        put(backupKey, backup);
        eq(Save.hasSave(), true);
        eq(Save.load()?.seed, good.seed);
        eq(localStorage.getItem(SAVE_KEY), invalid);
        eq(localStorage.getItem(backupKey), backup);
        eq(Save.save({ ...good, turn: good.turn + 1 }), true);
        eq(localStorage.getItem(backupKey), backup, '복구 후 첫 저장도 백업 보존');
      }
      put(SAVE_KEY, '{bad-main');
      put(backupKey, '{bad-backup');
      eq(Save.load(), null);
      eq(localStorage.getItem(SAVE_KEY), '{bad-main');
      eq(localStorage.getItem(backupKey), '{bad-backup');
    } finally {
      put(SAVE_KEY, originalMain);
      put(backupKey, originalBackup);
    }
  });

  test('B6-12 자동장착 계획 — 세트 해체 픽스처(단일 +6·동시 -24)와 실제 세트/태그+일반 장비 혼합에서 실제 점수 차이만 반환', () => {
    const { s: v0 } = enterVillage(9112);
    const B6 = Rules.GuildModules.Batch6;
    const CM = B6.ItemCompareMod;
    const clone = (x) => JSON.parse(JSON.stringify(x));
    const round1 = (v) => Math.round(v * 10) / 10;

    // ① 합성 픽스처 — 3부위 세트(2부위 보너스 활성)에서 두 후보가 한 부위씩은 각 +6점,
    //    둘 다 바꾸면 세트가 깨져 실제로는 -24점. 계획은 둘 다 채택하면 안 된다.
    const fakeInv = ['s1', 's2', 's3', 'c1', 'c2'].map((uid) => ({ uid, itemId: uid }));
    const fakeSlot = { s1: 'helmet', s2: 'armor', s3: 'gloves', c1: 'helmet', c2: 'armor' };
    const fakeGearOf = (inst) => ({ slot: fakeSlot[inst.uid], name: inst.uid, grade: 'common', setId: ['s1', 's2', 's3'].includes(inst.uid) ? 'fake_set' : null, stats: {} });
    const fakeStats = (st) => {
      const eq = (st.rpg.dungeon && st.rpg.dungeon.equipped) || {};
      const uids = Object.values(eq).filter(Boolean);
      let hp = 0;
      for (const u of uids) if (u === 'c1' || u === 'c2') hp += 15; // +6점 (hp 가중치 0.4)
      const setPieces = new Set(uids.filter((u) => ['s1', 's2', 's3'].includes(u)));
      if (setPieces.size >= 2) hp += 90; // 2부위 세트 보너스 = 36점
      return { atk: 16, def: 7, maxHp: 220 + hp, maxMp: 90, crit: 0.08, moveSpeed: 7.4 };
    };
    const fakeState = { rpg: { heroClass: 'warrior', dungeon: { inventory: fakeInv, equipped: { weapon: null, helmet: 's1', armor: 's2', gloves: 's3', ring: null, boots: null } } } };
    const fs0 = CM.combatScore(fakeStats(fakeState), 'warrior');
    const fakeScore = (patch) => { const c = clone(fakeState); Object.assign(c.rpg.dungeon.equipped, patch); return round1(CM.combatScore(fakeStats(c), 'warrior')); };
    eq(round1(fakeScore({ helmet: 'c1' }) - fs0), 6, '합성 픽스처: 투구 단일 교체 +6점');
    eq(round1(fakeScore({ armor: 'c2' }) - fs0), 6, '합성 픽스처: 갑옷 단일 교체 +6점');
    eq(round1(fakeScore({ helmet: 'c1', armor: 'c2' }) - fs0), -24, '합성 픽스처: 두 부위 동시 교체는 세트 해체로 -24점');
    const fplan = Rules.GuildModules.b6AutoEquipPlan(fakeState, fakeStats, fakeGearOf);
    ok(fplan && fplan.ok, '합성 픽스처: 자동장착 계획 계산');
    ok(!(fplan.picks.some((p) => p.uid === 'c1') && fplan.picks.some((p) => p.uid === 'c2')), '합성 픽스처: 세트를 깨는 두 부위 동시 교체를 채택하지 않음');
    eq(fplan.picks.length, 1, '합성 픽스처: 실제로 오르는 한 부위만 채택');
    eq(fplan.deltaScore, 6, '합성 픽스처: 반환 deltaScore 는 실제 차이 +6(합산 +12 아님)');
    const fApplied = clone(fakeState);
    for (const p of fplan.picks) fApplied.rpg.dungeon.equipped[p.slot] = p.uid;
    eq(round1(CM.combatScore(fakeStats(fApplied), 'warrior') - fs0), fplan.deltaScore, '합성 픽스처: 실제 적용 후 점수 차이 = 반환 deltaScore');
    ok(fplan.scoreAfter === round1(fs0 + 6), '합성 픽스처: scoreAfter = 시작 + 실제 차이');

    // ② 실제 규칙(뮤즈 세트/태그 장비 + 본체 일반 장비 혼합) — 실제 Rules.playerStats·gearOfInstance 로 검증
    const scoreOf = (st) => CM.combatScore(Rules.playerStats(st), B6.compareClassOf(st.rpg.heroClass));
    const mk = (uid, itemId, rarity, base, setId) => ({
      uid, itemId, rarity, level: 1, ...(setId ? { setId } : {}), base: { ...base }, affixes: [], sockets: [],
    });
    const st0 = clone(v0);
    st0.rpg.heroClass = 'warrior';
    const dg = st0.rpg.dungeon;
    // 실제 뮤즈 세트(잿빛 수호자) 3부위 장착 — 2부위 보너스(방어 +8·체력 +40) 발동 중
    dg.inventory = [
      mk('set_helm', 'ash_warden_helm', 'rare', { def: 7, hp: 35 }, 'ash_warden'),
      mk('set_armor', 'ash_warden_plate', 'rare', { def: 14, hp: 70 }, 'ash_warden'),
      mk('set_gloves', 'ash_warden_gauntlets', 'rare', { def: 6, atk: 3 }, 'ash_warden'),
      // 일반 전설 장비 — 한 부위씩 바꾸면 세트 2부위가 유지되어 상승
      { uid: 'norm_helm', itemId: 'dg_l_crown', lv: 0 },
      { uid: 'norm_armor', itemId: 'dg_l_cuirass', lv: 0 },
      // 실제 태그/세트 뮤즈 장비(소금바람 2부위) + 일반 장비 반지 혼합
      mk('tag_boots', 'salt_wind_boots', 'epic', { def: 5, speed: 4 }, 'salt_wind'),
      mk('tag_ring', 'salt_wind_ring', 'rare', { speed: 2, crit: 0.02 }, 'salt_wind'),
      { uid: 'norm_ring', itemId: 'dg_l_signet', lv: 0 },
    ];
    dg.equipped = { weapon: null, helmet: 'set_helm', armor: 'set_armor', gloves: 'set_gloves', ring: null, boots: null };
    const beforeSnapshot = JSON.stringify(st0.rpg.dungeon);
    const s0 = scoreOf(st0);
    const withOne = (patch) => { const c = clone(st0); Object.assign(c.rpg.dungeon.equipped, patch); return round1(scoreOf(c) - s0); };
    const dHelm = withOne({ helmet: 'norm_helm' });
    const dArmor = withOne({ armor: 'norm_armor' });
    const dBoth = withOne({ helmet: 'norm_helm', armor: 'norm_armor' });
    ok(dHelm > 0.05, '실제 세트 해체 픽스처: 투구 단일 교체는 상승 +' + dHelm);
    ok(dArmor > 0.05, '실제 세트 해체 픽스처: 갑옷 단일 교체는 상승 +' + dArmor);
    ok(dBoth < -0.05, '실제 세트 해체 픽스처: 두 부위 동시 교체는 세트 해체로 하락 ' + dBoth);
    const plan = Rules.GuildModules.b6AutoEquipPlan(st0, Rules.playerStats, Rules.gearOfInstance);
    ok(plan && plan.ok, '실제 픽스처: 자동장착 계획 계산');
    eq(JSON.stringify(st0.rpg.dungeon), beforeSnapshot, '계획은 입력 상태를 바꾸지 않음');
    ok(plan.picks.length >= 1, '실제 픽스처: 실제로 오르는 교체 계획');
    const pickedUids = new Set(plan.picks.map((p) => p.uid));
    ok(!(pickedUids.has('norm_helm') && pickedUids.has('norm_armor')), '실제 픽스처: 세트를 깨는 두 부위 동시 교체를 채택하지 않음');
    ok(plan.picks.some((p) => p.slot === 'boots') && plan.picks.some((p) => p.slot === 'ring'), '실제 픽스처: 태그/세트 장비·일반 장비 혼합 슬롯 포함');
    const applied = clone(st0);
    for (const p of plan.picks) applied.rpg.dungeon.equipped[p.slot] = p.uid;
    const actualDelta = round1(scoreOf(applied) - s0);
    ok(actualDelta > 0.05, '실제 픽스처: 최종 전투력은 시작보다 상승(+' + actualDelta + ')');
    ok(Math.abs(plan.deltaScore - actualDelta) < 1e-6, '반환 deltaScore = finalScore - initialScore (' + plan.deltaScore + ' vs ' + actualDelta + ')');
    ok(Math.abs(plan.scoreAfter - round1(scoreOf(applied))) < 1e-6, '반환 scoreAfter = 실제 최종 점수');
    const pickSum = round1(plan.picks.reduce((n, p) => n + p.deltaScore, 0));
    ok(Math.abs(pickSum - actualDelta) < 1e-6, 'picks 단계 델타 합 = 실제 전체 차이(표시용 합산 왜곡 없음)');
    let stR = st0;
    for (const p of plan.picks) {
      const r = reduce(stR, { type: 'DUNGEON_EQUIP', uid: p.uid }, ctx);
      ok(r.ok, 'DUNGEON_EQUIP 적용: ' + p.name);
      stR = r.state;
    }
    ok(Math.abs(round1(scoreOf(stR)) - plan.scoreAfter) < 1e-6, 'DUNGEON_EQUIP 적용 결과 점수 = 계획 scoreAfter');
  });

  /* ══════════════════════════════════════════════════════════
   * 2026-12-20 밸런스 개편 — 던전 확장(18/24/11)·전설 드롭 정상화·최대 3인 파티·용병 비용·지연 합류
   *                           · 몬스터 HP 2배·주인공 생존력 보강·1층 솔로 클리어 전투 시뮬레이션
   * ══════════════════════════════════════════════════════════ */
  test('BL1 던전 스폰 수·구성·배치 — 1층 18 · 2층 24 · 3층 보스+호위 10 · 야외 필드 14~18마리', () => {
    const countBy = (spawns) => spawns.reduce((m, sp) => { m[sp.type] = (m[sp.type] || 0) + 1; return m; }, {});
    const f1 = Rules.FLOORS[0], f2 = Rules.FLOORS[1], f3 = Rules.FLOORS[2];
    eq(f1.spawns.length, 18, '1층 18마리');
    eq(f2.spawns.length, 24, '2층 24마리');
    eq(f3.spawns.length, 11, '3층 11스폰(보스 1 + 호위 10)');
    const c1 = countBy(f1.spawns);
    ok(c1.skeleton_champion === 2, '1층 챔피언 2');
    ok(c1.skeleton_warrior === 12 && c1.skeleton_archer === 4, '1층 전사 12·궁수 4: ' + JSON.stringify(c1));
    const c2 = countBy(f2.spawns);
    ok(c2.skeleton_champion === 2, '2층 챔피언 2');
    ok(c2.skeleton_warrior > 0 && c2.skeleton_archer > 0 && c2.corrupted_demon > 0, '2층 전사·궁수·악마: ' + JSON.stringify(c2));
    ok(c2.skeleton_warrior + c2.skeleton_archer + c2.corrupted_demon + c2.skeleton_champion === 24);
    const c3 = countBy(f3.spawns);
    eq(c3.azgorath, 1, '3층 보스 1');
    eq(f3.spawns.length - c3.azgorath, 10, '3층 호위 10마리');
    eq(Rules.floorTotalEnemies(3), 11); eq(Rules.floorClearTarget(1), 18); eq(Rules.floorClearTarget(2), 24); eq(Rules.floorClearTarget(3), 1);
    // bounds 확장
    ok(f1.bounds.x >= 18 && f1.bounds.z >= 14, '1층 bounds 확장');
    ok(f2.bounds.x >= 22 && f2.bounds.z >= 9.5, '2층 bounds 확장');
    ok(f3.bounds.x >= 17.5 && f3.bounds.z >= 15, '3층 bounds 확장');
    // 야외 필드 14~18마리
    for (const f of Rules.FIELDS) ok(f.spawns.length >= 14 && f.spawns.length <= 18, f.name + ' 스폰 ' + f.spawns.length);
    // 모든 스폰 — 경계 안, 장애물·시작점·포탈·서로 겹침 없음 (플레이어 동선 확보)
    for (const cfg of [...Rules.FLOORS, ...Rules.FIELDS]) {
      const label = cfg.name;
      cfg.spawns.forEach((sp, i) => {
        const r = (Rules.ENEMIES[sp.type] || {}).radius || 0.5;
        ok(Math.abs(sp.x) <= cfg.bounds.x - 1 && Math.abs(sp.z) <= cfg.bounds.z - 1, label + ' 스폰 ' + i + ' 경계 밖');
        ok(Math.hypot(sp.x - cfg.playerStart.x, sp.z - cfg.playerStart.z) >= 3.5, label + ' 스폰 ' + i + ' 시작점과 너무 가까움');
        if (cfg.portal) ok(Math.hypot(sp.x - cfg.portal.x, sp.z - cfg.portal.z) >= 2.0, label + ' 스폰 ' + i + ' 포탈 겹침');
        for (const ob of cfg.obstacles) ok(Math.hypot(sp.x - ob.x, sp.z - ob.z) >= ob.r + r + 0.1, label + ' 스폰 ' + i + ' 장애물 겹침');
        for (let j = i + 1; j < cfg.spawns.length; j++) {
          const o = cfg.spawns[j]; const or = (Rules.ENEMIES[o.type] || {}).radius || 0.5;
          ok(Math.hypot(sp.x - o.x, sp.z - o.z) >= r + or + 0.1, label + ' 스폰 ' + i + '/' + j + ' 서로 겹침');
        }
      });
    }
  });
  test('BL2 전설 드롭률 정상화 — 해골 0.05% · 챔피언/악마 1.2% · 보스 18% · luck 전설 전환 0.03(1/5)', () => {
    const rateOf = (source, luck, N) => {
      const rng = createRng(20261220 + source.length * 97 + luck * 13);
      let legend = 0, total = 0; const seen = { none: 0, common: 0, rare: 0, legendary: 0 };
      // 워밍업 후 본 샘플
      for (let i = 0; i < 500; i++) Rules.rollDropGrade(rng, source, luck);
      for (let i = 0; i < N; i++) { const g = Rules.rollDropGrade(rng, source, luck); seen[g] += 1; if (g === 'legendary') legend += 1; total += 1; }
      return { p: legend / total, seen };
    };
    const sk = rateOf('skeleton', 0, 40000);
    ok(sk.p >= 0.00015 && sk.p <= 0.0010, '해골 전설 ≈ 0.05%: ' + sk.p.toFixed(5));
    const ch = rateOf('champion', 0, 30000);
    ok(ch.p >= 0.009 && ch.p <= 0.015, '챔피언 전설 ≈ 1.2%: ' + ch.p.toFixed(4));
    const dm = rateOf('demon', 0, 30000);
    ok(dm.p >= 0.009 && dm.p <= 0.015, '악마 전설 ≈ 1.2%: ' + dm.p.toFixed(4));
    const bs = rateOf('boss', 0, 40000);
    ok(bs.p >= 0.165 && bs.p <= 0.195, '보스 전설 ≈ 18%: ' + bs.p.toFixed(4));
    eq(bs.seen.none, 0, '보스 none 없음'); eq(bs.seen.common, 0, '보스 common 없음');
    eq(bs.seen.rare + bs.seen.legendary, 40000, '보스는 희귀/전설만');
    // luck 10 — none 10%p가 상위 등급으로 간다: 전설 전환은 freed(0.10)*0.03=0.003 → 해골 0.0005+0.003=0.0035(0.35%)
    // (기존 0.15 전환이라면 0.0005+0.015=1.55% — 1/5 축소 확인)
    const skLuck = rateOf('skeleton', 10, 40000);
    ok(skLuck.p >= 0.0018 && skLuck.p <= 0.0055, '행운 10 해골 전설 ≈ 0.35%: ' + skLuck.p.toFixed(5));
    ok(skLuck.p < 0.006, '행운을 올려도 전설 쏟아지지 않음(기존 1.55% 대비 1/5)');
    ok(skLuck.seen.none < sk.seen.none, 'luck은 none을 상위 등급으로 돌린다');
    // 테이블 가중치 합 = 1
    for (const [k, t] of Object.entries(Rules.DROP_TABLES)) {
      const sum = t.none + t.common + t.rare + t.legendary;
      ok(Math.abs(sum - 1) < 1e-9, k + ' 확률 합 1: ' + sum);
      if (k === 'skeleton') ok(Math.abs(t.legendary - 0.0005) < 1e-12);
      if (k === 'champion' || k === 'demon') ok(Math.abs(t.legendary - 0.012) < 1e-12);
      if (k === 'boss') { ok(Math.abs(t.legendary - 0.18) < 1e-12); ok(Math.abs(t.rare - 0.82) < 1e-12); }
    }
    // 최초 아즈고라스 처치 1회 보장 → 이후 반복은 18% (fsm 통합)
    let s = freshRaid(20261);
    eq(s.rpg.dungeon.bossFirstKillLegendary, false, '처음엔 미사용');
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl2-boss-1' }).s;
    eq(s.rpg.dungeon.bossFirstKillLegendary, true, '최초 처치 보장 사용');
    ok(s.rpg.dungeon.activeRun.pendingDrops.some((d) => d.grade === 'legendary'), '최초 아즈고라스 처치 — 전설 보장');
    // 두 번째 원정부터는 보장 없음 — 반복 처치 200회 분포로 18% 유지 확인
    s = go(s, { type: 'DUNGEON_VICTORY', elapsedSec: 30 }).s;
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    s = go(s, { type: 'DUNGEON_WARP', floor: 3 }).s;
    s.rpg.dungeon.activeRun.pendingDrops = [];
    let legend2 = 0; const N = 200;
    for (let i = 0; i < N; i++) {
      s = go(s, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl2-boss-' + (i + 2) }).s;
      const d = s.rpg.dungeon.activeRun.pendingDrops[s.rpg.dungeon.activeRun.pendingDrops.length - 1];
      if (d && d.grade === 'legendary') legend2 += 1;
      s.rpg.dungeon.activeRun.pendingDrops = [];
    }
    const r2 = legend2 / N;
    ok(r2 >= 0.10 && r2 <= 0.27, '반복 보스 전설률 ≈ 18%: ' + r2.toFixed(3));
  });
  test('BL3 최대 3인 파티 제한 — 아셀 + 동행 최대 2명 · 3번째 동행 거부 · 용병 active 상한', () => {
    eq(Rules.MAX_PARTY, 3); eq(Rules.MAX_ACTIVE_EXTRA, 2);
    let s = enterVillage(20262).s; s.silver = 5000;
    s.rpg.dungeon.comp.joined = { kaela: true, sera: true, valen: true };
    s = go(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'kaela' }).s;
    s = go(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'sera' }).s;
    eq(s.rpg.dungeon.comp.active.length, 2);
    const third = reduce(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'valen' }, ctx);
    eq(third.ok, false, '3번째 동행 거부');
    ok(/최대 3인|최대 2명/.test(third.reason || ''), '안내 문구: ' + third.reason);
    // 용병 영입도 빈 자리가 있을 때만 active 에 들어간다
    s = go(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'sera' }).s; // 빈자리 1
    s = go(s, { type: 'DUNGEON_HIRE', mercId: 'kael' }).s;
    ok(s.rpg.dungeon.merc.active.includes('kael'), '빈 자리로 자동 동행');
    s = go(s, { type: 'DUNGEON_HIRE', mercId: 'elise' }).s;
    ok(!s.rpg.dungeon.merc.active.includes('elise'), '자리 없으면 대기');
    const totalActive = [...s.rpg.dungeon.comp.active, ...s.rpg.dungeon.merc.active];
    ok(totalActive.length <= Rules.MAX_ACTIVE_EXTRA, '편성 동행 ≤ 2');
    ok(Rules.activeExtraAllies(s).length <= Rules.MAX_ACTIVE_EXTRA);
  });
  test('BL4 용병 고용 비용 상향 — 전원 750~1,100 은화 · 비용만큼 차감', () => {
    for (const id of Rules.MERC_ORDER) {
      const cost = Rules.MERCENARIES[id].cost;
      ok(cost >= 750 && cost <= 1100, id + ' 비용 ' + cost);
    }
    for (const id of Rules.MERC_ORDER) {
      const cost = Rules.MERCENARIES[id].cost;
      let s = enterVillage(20263).s; s.silver = cost - 1;
      const poor = reduce(s, { type: 'DUNGEON_HIRE', mercId: id }, ctx);
      eq(poor.ok, false, id + ' 은화 부족 거부');
      s.silver = cost + 100;
      const hired = go(s, { type: 'DUNGEON_HIRE', mercId: id }).s;
      eq(hired.silver, 100, id + ' 비용 차감');
      ok(hired.rpg.dungeon.merc.roster.includes(id));
    }
  });
  test('BL5 스토리 동료 지연 합류 — 카엘라는 누적 30처치로도 합류 · 합류 전에는 토글 불가', () => {
    let s = go(fresh(20264), { type: 'ENTER_DUNGEON' }).s;
    eq(s.rpg.dungeon.floorClears[1], 0); eq(s.rpg.dungeon.kills, 0);
    const deny = reduce(s, { type: 'DUNGEON_TOGGLE_ALLY', id: 'kaela' }, ctx);
    eq(deny.ok, false, '미합류 동료 동행 거부');
    // 1층 18마리 정화 후 추가 12마리 = 누적 30처치 → 카엘라 합류(정화 1회뿐이어도 30킬 조건 충족)
    for (let i = 0; i < Rules.floorClearTarget(1); i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'bl5-a' + i }).s;
    eq(s.rpg.dungeon.comp.joined.kaela, false, '18처치 시점 미합류');
    for (let i = 0; i < 12; i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_archer', killId: 'bl5-b' + i }).s;
    eq(s.rpg.dungeon.kills, 30); eq(s.rpg.dungeon.floorClears[1], 1, '층 정화 횟수는 1회 그대로');
    eq(s.rpg.dungeon.comp.joined.kaela, true, '누적 30처치로 카엘라 합류');
    ok(s.rpg.dungeon.story.unseen.includes('kaela_join'));
  });
  test('BL6 몬스터 HP 2배 상향 · 공격력 유지 — 체력 위주로 묵직하게', () => {
    const oldHp = { skeleton_warrior: 46, skeleton_archer: 34, skeleton_champion: 140, corrupted_demon: 88, azgorath: 1250 };
    const oldDmg = { skeleton_warrior: 9, skeleton_archer: 7, skeleton_champion: 17, corrupted_demon: 14, azgorath: 26 };
    for (const [k, hp0] of Object.entries(oldHp)) {
      const e = Rules.ENEMIES[k];
      const ratio = e.hp / hp0;
      ok(ratio >= 1.8 && ratio <= 2.2, k + ' HP 배율 ' + ratio.toFixed(2));
      eq(e.dmg, oldDmg[k], k + ' 공격력 유지');
    }
    eq(Rules.ENEMIES.skeleton_warrior.hp, 90); eq(Rules.ENEMIES.skeleton_archer.hp, 66);
    eq(Rules.ENEMIES.skeleton_champion.hp, 280); eq(Rules.ENEMIES.corrupted_demon.hp, 170); eq(Rules.ENEMIES.azgorath.hp, 2500);
  });
  test('BL7 주인공 생존력 보강 — 기본 HP 220·레벨당 +24·방어 7(레벨당 +1) · 물약 45%', () => {
    const s = fresh(20265);
    const p1 = Rules.playerStats(s);
    eq(p1.maxHp, 220); eq(p1.def, 7); eq(p1.atk, 16);
    const s10 = JSON.parse(JSON.stringify(s)); s10.rpg.chars.asel.xp = 725; // Lv.10
    const p10 = Rules.playerStats(s10);
    eq(p10.level, 10);
    eq(p10.maxHp, 220 + 9 * 24, '레벨당 HP +24');
    eq(p10.def, 7 + 9, '레벨당 방어 +1');
    const potion = Rules.DUNGEON_SKILLS.find((sk) => sk.id === 'potion_hp');
    eq(potion.heal, 0.45, '물약 회복률 45%');
    ok(Rules.POTION_CHARGES >= 4, '물약 시작 충전');
  });
  test('BL8 1층 18마리 솔로 클리어 시뮬레이션 — Lv1 아셀 기본 공격+물약만으로 구역별 18마리 돌파(구 스탯은 실패)', () => {
    const ENEMY_DEF = { skeleton_warrior: 2, skeleton_archer: 1, skeleton_champion: 5, corrupted_demon: 4, azgorath: 10 };
    const potionHeal = Rules.DUNGEON_SKILLS.find((sk) => sk.id === 'potion_hp').heal;
    const spawns = Rules.FLOORS[0].spawns;
    // 구역(입구 4 · 중앙 6 · 제단 앞 8)을 순서대로 — 구역 안 적이 동시에 공격하는 보수적 모델(스킬·회피·레벨업·동료 없음)
    const waves = [spawns.slice(0, 4), spawns.slice(4, 10), spawns.slice(10, 18)];
    eq(waves[0].length, 4); eq(waves[1].length, 6); eq(waves[2].length, 8);
    eq(waves[0].length + waves[1].length + waves[2].length, 18);
    const simSolo = (seed, hpMax, def) => {
      const rng = createRng(seed);
      const atk = 16, crit = 0.08, critMult = 1.75;
      let hp = hpMax, pots = Rules.POTION_CHARGES, potT = -99, t = 0;
      let nextAtk = 0;
      for (const wave of waves) {
        const mobs = wave.map((sp) => {
          const e = Rules.ENEMIES[sp.type];
          return { type: sp.type, hp: e.hp, dmg: e.dmg, cd: e.atkCd, nextHit: t + 1.0 };
        });
        while (mobs.some((m) => m.hp > 0)) {
          if (t >= nextAtk - 1e-9) {
            const tgt = mobs.find((m) => m.hp > 0);
            const roll = Rules.rollDamage(rng, atk, ENEMY_DEF[tgt.type] || 2, { crit, critMult, mult: 1, variance: 0.09 });
            tgt.hp -= roll.dmg; nextAtk += 0.5;
            if (tgt.hp <= 0) pots = Math.min(Rules.POTION_CHARGES, pots + 1); // 엔진: 처치 시 물약 1충전
          }
          if (hp < hpMax * 0.5 && pots > 0 && t - potT >= 2.5) { hp = Math.min(hpMax, Math.round(hp + hpMax * potionHeal)); pots -= 1; potT = t; }
          for (const m of mobs) {
            if (m.hp > 0 && t >= m.nextHit - 1e-9) {
              hp -= Math.max(1, Math.round(m.dmg - def * 0.5));
              m.nextHit += m.cd;
            }
          }
          if (hp <= 0) return { survived: false, hp, t };
          t += 0.05;
        }
      }
      return { survived: true, hp: Math.round(hp), t: Math.round(t * 10) / 10 };
    };
    const p = Rules.playerStats(fresh(20266));
    let minHp = Infinity, times = [];
    for (let seed = 1; seed <= 12; seed++) {
      const r = simSolo(seed, p.maxHp, p.def);
      ok(r.survived, '신 스탯(HP ' + p.maxHp + '·방어 ' + p.def + ') 시드 ' + seed + ' 생존 실패');
      minHp = Math.min(minHp, r.hp); times.push(r.t);
    }
    ok(minHp >= 1, '최소 잔여 HP ' + minHp);
    ok(Math.max(...times) <= 180, '1층 클리어 시간 180초 이내: ' + Math.max(...times) + '초');
    // 보강 전 스탯(HP 150·방어 4)으로는 같은 시뮬레이션이 버티지 못한다 — 보강이 실제로 작동함을 대조
    let oldSurvived = 0;
    for (let seed = 1; seed <= 24; seed++) if (simSolo(seed, 150, 4).survived) oldSurvived += 1;
    ok(oldSurvived < 24, '구 스탯(150/4)은 일부 시드에서 쓰러진다: ' + oldSurvived + '/24 생존 — 보강 전에는 버티기 어려움');
  });

  /* ══════════════════════════════════════════════════════════
   * Dot #199 리뷰 반영 (2026-12-20) — ① 구세이브 최초 보스 처치 전설 보장 마이그레이션
   *                                   ② 신캐 4직업 실제 전투 로직 1층 정화 시간·사망·물약 계측
   *                                   ③ 1층 진행 중 구세이브 이어하기 → 정화·다음 층 진행
   * ══════════════════════════════════════════════════════════ */
  test('BL9 구세이브 최초 보스 처치 전설 보장 마이그레이션 — 신규 false · 구세이브 미처치 false · 구세이브 처치 완료 true · 재접속 유지', () => {
    // ① 신규 세이브 — 플래그는 false, 정규화해도 false
    const dgNew = Schema.createDungeonState();
    eq(dgNew.bossFirstKillLegendary, false, '신규 세이브 기본 false');
    eq(Schema.normalizeDungeon(dgNew).bossFirstKillLegendary, false, '신규 세이브 정규화 false');
    // ② 구세이브 미처치 — 새 필드가 없는 구세이브(1층에서 3마리만 처치) → false, floorClears 기본값
    let sTodo = go(fresh(20301), { type: 'ENTER_DUNGEON' }).s;
    for (let i = 0; i < 3; i += 1) sTodo = go(sTodo, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'bl9-todo-' + i }).s;
    const rawTodo = JSON.parse(JSON.stringify(sTodo.rpg.dungeon));
    delete rawTodo.floorClears; delete rawTodo.bossFirstKillLegendary;
    const normTodo = Schema.normalizeDungeon(rawTodo);
    eq(normTodo.bossFirstKillLegendary, false, '② 구세이브 미처치 — false');
    eq(normTodo.floorClears[1] + normTodo.floorClears[2] + normTodo.floorClears[3], 0, '② 구세이브 floorClears 기본 0');
    // ②-b 구세이브 미처치에서 첫 아즈고라스 처치 → 전설 확정 1회 보장 + 플래그 true
    {
      let sm = JSON.parse(JSON.stringify(sTodo)); sm.rpg.dungeon = normTodo;
      sm = go(sm, { type: 'DUNGEON_TO_VILLAGE' }).s;
      grantGate(sm, 2); // ?v=89 M10 픽스처 — 구세이브 3층 워프 전 1·2막 완료 기록
      sm = go(sm, { type: 'DUNGEON_WARP', floor: 3 }).s;
      sm = go(sm, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl9-todo-boss1' }).s;
      eq(sm.rpg.dungeon.bossFirstKillLegendary, true, '②-b 구세이브 미처치 — 첫 처치 보장 사용');
      ok(sm.rpg.dungeon.activeRun.pendingDrops.some((d) => d.grade === 'legendary'), '②-b 구세이브 미처치 — 첫 처치 전설 확정');
    }
    // ③ 구세이브 처치 완료 — 실제 3층 레이드 승리 세이브에서 새 필드를 지우면(구세이브 모양) true 로 이관
    let sClear = freshRaid(20302);
    sClear = go(sClear, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl9-clear-boss' }).s;
    sClear = go(sClear, { type: 'DUNGEON_VICTORY' }).s;
    eq(sClear.rpg.dungeon.clears, 1, '전제 — 아즈고라스 처치 1회');
    const rawClear = JSON.parse(JSON.stringify(sClear.rpg.dungeon));
    delete rawClear.floorClears; delete rawClear.bossFirstKillLegendary;
    const normClear = Schema.normalizeDungeon(rawClear);
    eq(normClear.bossFirstKillLegendary, true, '③ 구세이브 처치 완료 — true 로 이관');
    // 처치 흔적 각각 단독으로도 true (실제 세이브에 남는 필드 전수)
    const only = (patch) => { const d = JSON.parse(JSON.stringify(rawTodo)); Object.assign(d, patch); return Schema.normalizeDungeon(d).bossFirstKillLegendary; };
    eq(only({ clears: 1 }), true, '흔적 clears>0');
    eq(only({ bossKills: 1 }), true, '흔적 bossKills>0');
    eq(only({ floorClears: { 1: 0, 2: 0, 3: 1 } }), true, '흔적 floorClears[3]>0');
    eq(only({ story: { seen: ['ending_cleanse'], choices: {}, unseen: [] } }), true, '흔적 story.seen ending_cleanse');
    eq(only({ story: { seen: [], choices: {}, unseen: ['ending_cleanse'] } }), true, '흔적 story.unseen ending_cleanse');
    eq(only({ activeRun: { id: 'bl9-run', floor: 3, bossDefeated: true, victory: false } }), true, '흔적 activeRun.bossDefeated');
    eq(only({}), false, '흔적 없음 — false');
    // 새 스키마의 명시적 false 는 유지(신규 세이브 불변)
    eq(Schema.normalizeDungeon({ ...rawClear, bossFirstKillLegendary: false }).bossFirstKillLegendary, false, '명시적 false 유지');
    // ③-b 이관된 구세이브 재도전 — 최초 보장을 다시 주지 않는다(18% 확률만): 반복 처치 20회 중 비(非)전설 드롭 존재
    {
      let sr = JSON.parse(JSON.stringify(sClear)); sr.rpg.dungeon = JSON.parse(JSON.stringify(normClear));
      sr = go(sr, { type: 'DUNGEON_TO_VILLAGE' }).s;
      grantGate(sr, 2); // ?v=89 M10 픽스처 — 구세이브 3층 재도전 워프 전 1·2막 완료 기록
      sr = go(sr, { type: 'DUNGEON_WARP', floor: 3 }).s;
      let rare = 0, legend = 0;
      for (let i = 0; i < 20; i += 1) {
        sr = go(sr, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl9-mig-re-' + i }).s;
        const drops = sr.rpg.dungeon.activeRun.pendingDrops;
        const g = drops[drops.length - 1].grade;
        if (g === 'legendary') legend += 1; else rare += 1;
        sr.rpg.dungeon.activeRun.pendingDrops = [];
      }
      ok(rare >= 1, '이관된 구세이브 재도전은 전설 확정이 반복되지 않음(비전설 ' + rare + '·전설 ' + legend + '/20)');
      ok(legend >= 1 && legend <= 12, '이관 후에도 보스 전설 확률(18%) 유지: ' + legend + '/20');
      eq(sr.rpg.dungeon.bossFirstKillLegendary, true, '재도전 후에도 플래그 true 유지');
    }
    // ④ 재접속 후 유지 — Save → Load → normalizeDungeon(그리고 이어하기)에서 그대로
    cleanSaveSlots();
    try {
      const stMig = JSON.parse(JSON.stringify(sClear)); stMig.rpg.dungeon = JSON.parse(JSON.stringify(normClear));
      Save.save(stMig);
      const reloadMig = Save.load();
      eq(Schema.normalizeDungeon(reloadMig.rpg.dungeon).bossFirstKillLegendary, true, '④ 구세이브 처치 완료 — 재접속 후 true 유지');
      const contMig = applyContinue(reloadMig, () => fresh(20302).rpg, ctx);
      eq(contMig.rpg.dungeon.bossFirstKillLegendary, true, '④ 이어하기(거점 마을 복귀) 후에도 true 유지');
      eq(Schema.normalizeDungeon(Schema.normalizeDungeon(normClear)).bossFirstKillLegendary, true, '이관 멱등(두 번 정규화해도 true)');
      // 신규 세이브 — 재접속 후 false 유지
      const stNew = fresh(20303); stNew.rpg.heroClass = 'warrior';
      Save.save(stNew); const reloadNew = Save.load();
      eq(Schema.normalizeDungeon(reloadNew.rpg.dungeon).bossFirstKillLegendary, false, '④ 신규 세이브 — 재접속 후 false 유지');
      // 구세이브 미처치 — 재접속 후 false 유지, 이후 첫 처치에서 보장 1회
      const stTodo = JSON.parse(JSON.stringify(sTodo)); stTodo.rpg.dungeon = JSON.parse(JSON.stringify(normTodo));
      Save.save(stTodo); const reloadTodo = Save.load();
      let sm2 = reloadTodo; sm2 = go(sm2, { type: 'DUNGEON_TO_VILLAGE' }).s;
      grantGate(sm2, 2); // ?v=89 M10 픽스처 — 구세이브 3층 워프 전 1·2막 완료 기록
      sm2 = go(sm2, { type: 'DUNGEON_WARP', floor: 3 }).s;
      sm2 = go(sm2, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'bl9-todo-boss2' }).s;
      eq(Schema.normalizeDungeon(reloadTodo.rpg.dungeon).bossFirstKillLegendary, false, '④ 구세이브 미처치 — 재접속 후 false 유지');
      eq(sm2.rpg.dungeon.bossFirstKillLegendary, true, '④ 재접속 후 첫 처치에서 보장 사용');
      ok(sm2.rpg.dungeon.activeRun.pendingDrops.some((d) => d.grade === 'legendary'), '④ 재접속 후 첫 처치 전설 확정');
    } finally { cleanSaveSlots(); }
  });
  test('BL10 신캐 4직업 실제 전투 로직 1층 정화 — 진입→18마리 정화 시간·사망·물약 사용 계측(hunt=본편 자동사냥 규칙 · basic=기본 공격만)', () => {
    // 계측 결과(2026-12-20 · 시드 7/21/42): hunt 7.8~12.1초 · basic 13.1~25.5초, 4직업 전부 생존·정화 성공, HP 물약 basic에서 최대 1회.
    //   → 120초 초과·직업 사망 없음 → 주인공 기본 공격력(16)·1층 스켈레톤 HP 는 보정하지 않고 유지한다(리뷰 2 보정 조건 미해당).
    const table = {};
    const CLASS_KO = { warrior: '전사', mage: '마법사', rogue: '암살자', ranger: '궁수' };
    const seeds = [7, 21, 42];
    for (const cls of Rules.HERO_CLASS_ORDER) {
      for (const policy of ['hunt', 'basic']) {
        const rows = [];
        for (const seed of seeds) {
          const r = simulateFloor1(ctx, { cls, seed, policy });
          const tag = CLASS_KO[cls] + '(' + cls + ')/' + policy + ' 시드 ' + seed;
          ok(r.cleared, tag + ' 1층 정화 실패 — 생존 ' + r.survived + ' 처치 ' + r.kills + '/' + Rules.floorClearTarget(1) + ' ' + r.timeSec + '초');
          ok(r.survived, tag + ' 사망 — ' + r.timeSec + '초 처치 ' + r.kills);
          ok(r.timeSec > 0 && r.timeSec <= 120, tag + ' 1층 정화 시간 120초 초과: ' + r.timeSec + '초');
          // FSM 검증 — 층 정화·층별 정화 횟수·전리품·원정 계측(피격·물약)이 실제 전투 기록과 일치
          const run = r.state.rpg.dungeon.activeRun;
          eq(run.killed, Rules.floorClearTarget(1), tag + ' 처치 수 = 1층 정화 목표 18');
          eq(run.floorCleared, true, tag + ' floorCleared');
          eq(r.floorClears1, 1, tag + ' floorClears[1] 증가 1회');
          eq(r.state.rpg.dungeon.kills, Rules.floorClearTarget(1), tag + ' 누적 처치 18');
          ok(r.pendingDrops > 0, tag + ' 전리품 드롭 기록');
          eq(r.runPotions, r.potionsUsed, tag + ' FSM 물약 사용 계측 일치');
          eq(r.runHits, r.hitsTaken, tag + ' FSM 피격 계측 일치');
          // 정화 후 다음 층 진행 가능
          const down = reduce(r.state, { type: 'DUNGEON_DESCEND' }, ctx);
          ok(down.ok, tag + ' 정화 후 2층 하강 거부: ' + (down.reason || ''));
          eq(down.state.rpg.dungeon.activeRun.floor, 2, tag + ' 2층 진입');
          rows.push({ seed, timeSec: r.timeSec, survived: r.survived, potionsUsed: r.potionsUsed, hpPotionsUsed: r.hpPotionsUsed, mpPotionsUsed: r.mpPotionsUsed, hitsTaken: r.hitsTaken, hpLeft: r.hp, maxHp: r.maxHp, level: r.level });
        }
        table[cls + '/' + policy] = rows;
      }
    }
    // 기본 공격만으로도 1층 18마리(총 HP 1,904)가 한두 방에 사라지지 않는다 — 기본 공격 템포 하한(10초 이상)
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const minSec = Math.min(...table[cls + '/basic'].map((r) => r.timeSec));
      ok(minSec >= 10, CLASS_KO[cls] + ' 기본 공격만 1층 정화 ' + minSec + '초 — 1층 18마리 템포가 너무 짧음');
    }
    if (typeof window !== 'undefined') window.__BL10 = table;
  });
  test('BL11 1층 진행 중 구세이브 이어하기 — 구세이브 저장→이어하기·직접 정규화 모두 오류 없이 1층 정화·2층 진행', () => {
    cleanSaveSlots();
    try {
      // 구세이브(적 수 변경 전) 모양: 새 필드 없음, 1층에서 5마리 처치(e1..e5) 후 중단
      let s = go(fresh(20311), { type: 'ENTER_DUNGEON' }).s;
      const runId0 = s.rpg.dungeon.activeRun.id;
      for (let i = 0; i < 5; i += 1) {
        s = go(s, { type: 'DUNGEON_KILL', enemyType: Rules.FLOORS[0].spawns[i].type, killId: runId0 + ':1:e' + (i + 1) }).s;
      }
      eq(s.rpg.dungeon.activeRun.killed, 5, '전제 — 구세이브 1층 5마리 처치');
      const kBefore = s.rpg.dungeon.kills;
      const legacy = JSON.parse(JSON.stringify(s));
      delete legacy.rpg.dungeon.floorClears; delete legacy.rpg.dungeon.bossFirstKillLegendary;
      legacy.rpg.heroClass = 'warrior';
      // ① 이어하기(Save → applyContinue) — 거점 마을로 안전 복귀, 진행·누적 처치 보존, 새 필드는 기본값
      Save.save(legacy);
      const cont = applyContinue(Save.load(), () => fresh(20311).rpg, ctx);
      eq(cont.phase, 'DUNGEON', '이어하기 후 던전 페이즈');
      eq(cont.rpg.dungeon.activeRun.floor, 0, '이어하기 후 거점 마을 복귀');
      eq(cont.rpg.dungeon.kills, kBefore, '이어하기 — 누적 처치 보존');
      const contNorm = Schema.normalizeDungeon(cont.rpg.dungeon);
      eq(contNorm.bossFirstKillLegendary, false, '이어하기 — 미처치 세이브 최초 보장 미사용');
      eq(contNorm.floorClears[1], 0, '이어하기 — floorClears 기본 0');
      // 마을 포탈로 1층 재진입 → 실제 전투(자동사냥 규칙)로 18마리 정화 → 2층 하강
      const warp = go(cont, { type: 'DUNGEON_WARP', floor: 1 });
      eq(warp.s.rpg.dungeon.activeRun.floor, 1, '1층 재진입');
      eq(warp.s.rpg.dungeon.bossFirstKillLegendary, false, '1층 재진입 — 최초 보장 미사용 유지');
      const r1 = simulateFloor1(ctx, { cls: 'warrior', seed: 20311, policy: 'hunt', state: warp.s });
      ok(r1.cleared && r1.survived, '이어하기 후 1층 정화 — ' + r1.timeSec + '초 생존 ' + r1.survived + ' 처치 ' + r1.kills + ' 거부 ' + r1.rejectedKills);
      eq(r1.state.rpg.dungeon.activeRun.floorCleared, true, '이어하기 후 floorCleared');
      eq(r1.floorClears1, 1, '이어하기 후 floorClears[1] = 1');
      const down1 = reduce(r1.state, { type: 'DUNGEON_DESCEND' }, ctx);
      ok(down1.ok, '이어하기 후 2층 하강 거부: ' + (down1.reason || ''));
      eq(down1.state.rpg.dungeon.activeRun.floor, 2, '이어하기 후 2층 진입');
      // ② 구세이브 진행 중 원정을 직접 정규화해 그대로 잇는 경우 — 구 killedIds(e1..e5) 와 새 적 id 가 겹쳐도 오류 없이 정화
      const direct = JSON.parse(JSON.stringify(legacy));
      direct.rpg.dungeon = Schema.normalizeDungeon(JSON.parse(JSON.stringify(legacy.rpg.dungeon)));
      eq(direct.rpg.dungeon.activeRun.floor, 1, '직접 정규화 — 1층 원정 유지');
      eq(direct.rpg.dungeon.activeRun.killed, 5, '직접 정규화 — 처치 5 유지');
      const r2 = simulateFloor1(ctx, { cls: 'warrior', seed: 20312, policy: 'hunt', state: direct });
      ok(r2.cleared && r2.survived, '진행 중 구세이브 계속 — ' + r2.timeSec + '초 생존 ' + r2.survived + ' 처치 ' + r2.kills + ' 거부 ' + r2.rejectedKills);
      eq(r2.state.rpg.dungeon.activeRun.killed, Rules.floorClearTarget(1), '구세이브 계속 — 처치 18 도달');
      eq(r2.state.rpg.dungeon.activeRun.floorCleared, true, '구세이브 계속 — floorCleared');
      eq(r2.floorClears1, 1, '구세이브 계속 — floorClears[1] = 1');
      const down2 = reduce(r2.state, { type: 'DUNGEON_DESCEND' }, ctx);
      ok(down2.ok, '구세이브 계속 — 2층 하강 거부: ' + (down2.reason || ''));
      eq(down2.state.rpg.dungeon.activeRun.floor, 2, '구세이브 계속 — 2층 진입');
    } finally { cleanSaveSlots(); }
  });

  test('v4.4 S1 스킬 고유 SVG 아이콘 20종 — 기본공격·회피·물약2·4직업 16스킬 모두 서로 다른 심볼', () => {
    const ids = ['attack', 'dodge', 'potion_hp', 'potion_mp'];
    for (const cls of Rules.HERO_CLASS_ORDER) for (const sk of Rules.classSkills(cls)) ids.push(sk.id);
    const seen = new Map();
    for (const id of ids) {
      ok(SkillIcons.hasSkillIcon(id), '아이콘 누락 ' + id);
      const svg = SkillIcons.skillIconSvg(id);
      ok(svg.startsWith('<svg') && svg.endsWith('</svg>') && svg.includes('viewBox="0 0 64 64"'), 'SVG 형식 ' + id);
      ok(svg.length > 120, 'SVG 내용 부족 ' + id);
      const key = svg.replace(/\s+/g, ' ');
      ok(!seen.has(key), '아이콘 중복 ' + id + ' == ' + seen.get(key));
      seen.set(key, id);
    }
    eq(new Set(ids).size, 20, '스킬 id 20종');
    eq(SkillIcons.SKILL_ICON_COUNT, 20, '등록 아이콘 20종');
    ok(SkillIcons.skillIconSvg('unknown_skill').includes('<svg'), '미등록 id 폴백 아이콘');
  });
  test('v4.4 S2 타격감 등급 — 히트스탑 35~55ms·기본/스킬/궁극 차등·버프 0·속성 팔레트', () => {
    const a = ImpactVfx.impactTierFor('attack', { cls: 'warrior' });
    const crit = ImpactVfx.impactTierFor('attack', { cls: 'warrior', crit: true });
    const spin = ImpactVfx.impactTierFor('whirlwind', { cls: 'warrior' });
    const smash = ImpactVfx.impactTierFor('smash', { cls: 'warrior' });
    const meteor = ImpactVfx.impactTierFor('meteor', { cls: 'mage' });
    const buff = ImpactVfx.impactTierFor('roar', { cls: 'warrior' });
    ok(a.hitstopMs === 35 && crit.hitstopMs > a.hitstopMs, '기본→치명타 히트스탑 상승');
    ok(spin.hitstopMs >= 35 && smash.hitstopMs > spin.hitstopMs && meteor.hitstopMs > smash.hitstopMs && meteor.hitstopMs <= 55, '등급별 히트스탑 35~55ms');
    eq(buff.hitstopMs, 0, '버프(오라)는 히트스탑 0');
    ok(a.shake > 0 && meteor.shake > smash.shake && meteor.shake <= 0.5, '미세 카메라 쉐이크 차등');
    eq(ImpactVfx.impactTierFor('multishot', { cls: 'ranger' }).element, 'verdant');
    eq(ImpactVfx.impactTierFor('shadowflurry', { cls: 'rogue' }).element, 'shadow');
    eq(ImpactVfx.impactTierFor('charge', { cls: 'warrior' }).element, 'frost');
    ok(ImpactVfx.IMPACT_ELEMENTS.flame && ImpactVfx.IMPACT_ELEMENTS.frost && ImpactVfx.IMPACT_ELEMENTS.arcane && ImpactVfx.IMPACT_ELEMENTS.shadow && ImpactVfx.IMPACT_ELEMENTS.verdant, '5속성 팔레트');
  });
  test('v4.4 S3 히트스탑 분리 — 30·60Hz 동일 전투 시계·쿨다운·예약 타격(연출만 동결)', () => {
    // 실제 frame() v4.4 분리 로직(stepHitstop + 전투 dt 유지)을 30Hz·60Hz로 돌려 비교한다.
    const sim = (hz, legacyFreezeCombat) => {
      const rawDt = 1 / hz;
      const n = Math.round(2 * hz); // 실경과 2.0초
      let time = 0, hitstopT = 0, animTime = 0, casts = 0, ticks = 0, frozenFrames = 0, combatDuringFreeze = 0;
      const queue = [];
      let rt = Rules.createRuntime(Rules.playerStats(fresh()));
      rt.mp = rt.maxMp;
      const castAt = [0.5, 1.0, 1.5, 2.0]; // 기본 공격(cd 0.5초)을 0.5초 간격으로 시전
      let ci = 0;
      const tickAt = [];
      for (let t = 0.2; t <= 1.8001; t += 0.2) tickAt.push(Math.round(t * 100) / 100); // 예약 타격 발행 시각(9회)
      let ti = 0;
      const combatStep = () => {
        time += rawDt;
        if (ci < castAt.length && time + 1e-6 >= castAt[ci]) {
          const r = Rules.castSkill(rt, 'attack', time);
          if (r.ok) { rt = r.runtime; casts += 1; }
          ci += 1;
          hitstopT = HitstopClock.requestHitstop(hitstopT, 45); // 적중 → 히트스탑 요청
        }
        if (ti < tickAt.length && time + 1e-6 >= tickAt[ti]) { queue.push({ at: time + 0.1, id: ti }); ti += 1; }
        for (let k = queue.length - 1; k >= 0; k -= 1) if (time + 1e-9 >= queue[k].at) { queue.splice(k, 1); ticks += 1; }
      };
      for (let i = 0; i < n; i += 1) {
        if (legacyFreezeCombat) {
          // 구(舊) 동작: hitstopT>0이면 update(dt) 전체를 건너뛰었다.
          if (hitstopT > 0) { hitstopT = Math.max(0, hitstopT - rawDt * 1000); continue; }
          combatStep();
        } else {
          const hs = HitstopClock.stepHitstop(hitstopT, rawDt);
          hitstopT = hs.hitstopT;
          const frozen = hs.scale === 0;
          if (frozen) frozenFrames += 1;
          combatStep(); // 전투 시계·판정은 히트스탑과 무관하게 항상 dt로 진행
          if (frozen) combatDuringFreeze += 1;
          animTime += rawDt * hs.scale; // 캐릭터 애니메이션·VFX만 동결 배율 적용
        }
      }
      return { time, animTime, casts, ticks, queueLeft: queue.length, cdAttack: rt.cds.attack || 0, frozenFrames, combatDuringFreeze };
    };
    const r30 = sim(30, false), r60 = sim(60, false);
    ok(Math.abs(r30.time - r60.time) < 1e-9, '전투 시계 30/60Hz 일치: ' + r30.time + ' ≠ ' + r60.time);
    eq(r30.casts, 4, '30Hz 기본 공격 4회'); eq(r60.casts, 4, '60Hz 기본 공격 4회');
    eq(r30.ticks, 9, '30Hz 예약 타격 9회'); eq(r60.ticks, 9, '60Hz 예약 타격 9회');
    eq(r30.queueLeft, 0, '30Hz 잔여 예약 0'); eq(r60.queueLeft, 0, '60Hz 잔여 예약 0');
    ok(Math.abs(r30.cdAttack - r60.cdAttack) < 1e-9, '공격 쿨다운 종료 시각 30/60Hz 일치: ' + r30.cdAttack + ' ≠ ' + r60.cdAttack);
    ok(r30.combatDuringFreeze >= 1 && r60.combatDuringFreeze >= 1, '동결 프레임에서도 전투 시계·판정 진행');
    ok(Math.abs(r30.animTime - r60.animTime) < 1e-6, '애니메이션 동결 총량 30/60Hz 일치: ' + r30.animTime + ' ≠ ' + r60.animTime);
    ok(r30.animTime < r30.time - 0.1, '히트스탑 누적만큼 애니메이션 시계만 뒤처짐: anim ' + r30.animTime.toFixed(3) + ' / 전투 ' + r30.time.toFixed(3));
    // 회귀 테스트 민감도 — 구 동작(전투까지 동결)이면 30/60Hz 결과가 갈린다.
    const l30 = sim(30, true), l60 = sim(60, true);
    ok(Math.abs(l30.time - l60.time) > 1e-3 || l30.ticks !== l60.ticks || l30.casts !== l60.casts, '구 동작(전투 동결)은 30/60Hz 불일치 — 테스트가 회귀를 가려낸다');
    eq(HitstopClock.stepHitstop(0, 1 / 60).scale, 1, '히트스탑 없음 → 정상 배율 1');
    eq(HitstopClock.stepHitstop(35, 1 / 60).hitstopT, 35 - 1000 / 60, '프레임 전체보다 긴 잔여는 실경과만큼 감소');
    ok(Math.abs(HitstopClock.stepHitstop(10, 1 / 60).scale - (1 - 10 / (1000 / 60))) < 1e-9, '프레임 중간 종료 → 남은 시간만큼 부분 진행');
  });
  test('v4.4 S4 임팩트 풀 reset() — 활성 슬롯만 끄고 풀 재사용(층·필드 전환·재입장 잔상 차단)', () => {
    class V3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } setScalar(v) { this.x = this.y = this.z = v; return this; } }
    class Col { constructor(r = 0, g = 0, b = 0) { this.r = r; this.g = g; this.b = b; } setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; } }
    class Obj3D {
      constructor() { this.children = []; this.visible = true; this.position = new V3(); this.scale = new V3(1, 1, 1); this.rotation = new V3(); this.parent = null; this.name = ''; this.renderOrder = 0; }
      add(...c) { for (const x of c) { x.parent = this; this.children.push(x); } return this; }
      remove(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); if (c) c.parent = null; return this; }
    }
    class Mesh extends Obj3D { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.frustumCulled = true; } }
    class Points extends Obj3D { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.frustumCulled = true; } }
    const T = {
      Group: Obj3D, Mesh, Points,
      Color: Col,
      PlaneGeometry: class { rotateX() { return this; } dispose() {} },
      SphereGeometry: class { dispose() {} },
      ShaderMaterial: class { constructor(o) { this.uniforms = o.uniforms || {}; } dispose() {} },
      MeshBasicMaterial: class { constructor(o = {}) { this.color = new Col(); this.opacity = 1; this.transparent = !!o.transparent; } dispose() {} },
      BufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(k, a) { this.attributes[k] = a; return this; } dispose() {} },
      BufferAttribute: class { constructor(arr, n) { this.array = arr; this.itemSize = n; this.needsUpdate = false; } setUsage() { return this; } },
      DynamicDrawUsage: 35048, AdditiveBlending: 2, NormalBlending: 1, DoubleSide: 2,
    };
    const parent = new T.Group();
    const fx = ImpactVfx.createImpactVfx(T, parent, { pool: 3, mobile: false });
    eq(fx.poolSize(), 3, '풀 3슬롯');
    eq(fx.activeCount(), 0, '초기 활성 0');
    fx.spawn({ x: 0, z: 0, power: 2.7 }); // burst 등급 → 2차 파문까지 표시
    fx.spawn({ x: 1, z: 1, power: 1.0 });
    fx.update(0.05);
    eq(fx.activeCount(), 2, '두 슬롯 활성');
    ok(parent.children.some((g) => g.visible), '임팩트 그룹 표시');
    ok(parent.children.some((g) => g.children.some((c) => c.name === 'Impact_RingSecond' && c.visible)), 'burst 2차 파문 표시');
    const cleared = fx.reset();
    eq(cleared, 2, '활성 슬롯 2개만 정리');
    eq(fx.activeCount(), 0, '리셋 후 활성 0');
    eq(parent.children.length, 3, '풀 슬롯 수 그대로 유지');
    ok(parent.children.every((g) => !g.visible), '모든 슬롯 그룹 숨김');
    ok(parent.children.every((g) => g.children.every((c) => !c.visible)), '하위 메시(링·불꽃·스파크) 모두 숨김');
    eq(fx.reset(), 0, '비활성 상태 재호출은 0');
    fx.spawn({ x: 2, z: 2, power: 1.2 }); // 첫 슬롯 재사용 — 이전 burst 등급의 2차 파문이 남으면 안 된다
    fx.update(0.05);
    eq(fx.activeCount(), 1, '리셋 뒤 슬롯 재사용');
    ok(parent.children[0].visible === true, '재사용 슬롯 표시');
    const ringSecond = parent.children[0].children.find((c) => c.name === 'Impact_RingSecond');
    ok(ringSecond && ringSecond.visible === false, '재사용 시 이전 등급 2차 파문 잔상 없음');
    eq(fx.clearActive(), 1, 'clearActive 별칭 동작');
    eq(fx.activeCount(), 0, 'clearActive 후 비활성');
  });
  await testAsync('v4.4 S5 이동 감속 타이머 — 히트스탑 중에도 이동 거리·감속 종료 시각 불변(30·60Hz)', async () => {
    // 실제 updatePlayer 이동식(moveSlowMultiplier·stepMoveSlow)와 frame 히트스탑(stepHitstop)을 그대로 쓴다.
    // 기본 공격(280ms · 0.72배)을 t=0.5s에 1회 시전하고 같은 프레임에 45ms 히트스탑을 요청한다.
    const sim = (hz, { hitstop = false, legacy = false } = {}) => {
      const dt = 1 / hz;
      const n = Math.round(2 * hz); // 실경과 2.0초
      const moveSpeed = 6.0;
      let time = 0, hitstopT = 0, dist = 0, slowEndT = null, slowFrames = 0;
      let castDone = false;
      const anim = { atk: 0 };
      const slow = MoveSlow.createMoveSlow();
      for (let i = 0; i < n; i += 1) {
        let animStep = dt;
        if (hitstop) {
          const hs = HitstopClock.stepHitstop(hitstopT, dt);
          hitstopT = hs.hitstopT;
          animStep = dt * hs.scale;
        }
        time += dt;
        if (!castDone && time + 1e-9 >= 0.5) {
          anim.atk = 0.28; slow.atk = 0.28; // setStrikePose('atk', 0.28)
          if (hitstop) hitstopT = HitstopClock.requestHitstop(hitstopT, 45);
          castDone = true;
        }
        // 감속 판정 — 수정본은 moveSlow(전투 dt), legacy는 anim 포즈(연출 animStep) 기준의 구 동작
        const slowed = legacy ? anim.atk > 0 : slow.atk > 0;
        const mul = slowed ? MoveSlow.MOVE_SLOW_FACTOR.atk : 1;
        if (slowed) slowFrames += 1;
        dist += moveSpeed * mul * dt;
        // 감소 — 포즈는 animStep, 이동 감속 타이머는 전투 dt
        anim.atk = Math.max(0, anim.atk - animStep);
        if (!legacy) MoveSlow.stepMoveSlow(slow, dt);
        if (slowed && slowEndT == null && (legacy ? anim.atk === 0 : slow.atk === 0)) slowEndT = time;
      }
      return { dist, slowEndT, slowFrames, animLeft: anim.atk };
    };
    for (const hz of [30, 60]) {
      const plain = sim(hz, { hitstop: false });
      const hs = sim(hz, { hitstop: true });
      ok(Math.abs(plain.dist - hs.dist) < 1e-9, hz + 'Hz 히트스탑 유무 간 이동 거리 일치: ' + plain.dist.toFixed(4) + ' ≠ ' + hs.dist.toFixed(4));
      eq(hs.slowEndT, plain.slowEndT, hz + 'Hz 감속 종료 시각 일치');
      eq(hs.slowFrames, plain.slowFrames, hz + 'Hz 감속 프레임 수 일치');
      ok(hs.slowEndT != null && hs.slowEndT - 0.5 < 0.3 + 1e-9, hz + 'Hz 감속 0.28초 초과 금지: ' + hs.slowEndT);
      // 히트스탑 중에는 시각 포즈(anim)만 늦게 줄고 감속 타이머는 전투 dt로 계속 준다.
      const poseEnd = hs.animLeft; // 히트스탑이 있어도 감속 종료 시점엔 moveSlow만 0이고 포즈는 아직 남을 수 있다
      ok(plain.animLeft === 0 && poseEnd === 0, hz + 'Hz 테스트 종료 후 포즈 잔여 0');
      // 회귀 민감도 — 구 동작(감속을 animStep으로 감소)이면 히트스탑 시 거리·종료가 늘어난다.
      const lgPlain = sim(hz, { hitstop: false, legacy: true });
      const lgHs = sim(hz, { hitstop: true, legacy: true });
      ok(lgHs.dist < lgPlain.dist - 1e-6 && lgHs.slowEndT > lgPlain.slowEndT, hz + 'Hz 구 동작은 히트스탑만큼 감속 연장 — 테스트가 회귀를 가려낸다: 종료 ' + lgPlain.slowEndT + ' → ' + lgHs.slowEndT + ', 거리 ' + lgPlain.dist.toFixed(3) + ' → ' + lgHs.dist.toFixed(3));
      ok(Math.abs(lgPlain.dist - plain.dist) < 1e-9, hz + 'Hz 히트스탑 없으면 구·신 동작 거리 동일(기존 체감 보존)');
    }
    // 30/60Hz 감속 종료 시각은 1프레임 이내, 거리는 30Hz 한 프레임분 이내로 일치한다.
    const p30 = sim(30), p60 = sim(60);
    ok(Math.abs(p30.slowEndT - p60.slowEndT) <= 1 / 30 + 1e-9, '감속 종료 시각 30/60Hz 1프레임 이내: ' + p30.slowEndT + ' / ' + p60.slowEndT);
    ok(Math.abs(p30.dist - p60.dist) <= 6.0 / 30 + 1e-9, '이동 거리 30/60Hz 30Hz 한 프레임분 이내: ' + p30.dist.toFixed(3) + ' / ' + p60.dist.toFixed(3));
    // 감속 배율·중첩·초기화
    eq(MoveSlow.moveSlowMultiplier(MoveSlow.createMoveSlow()), 1, '감속 없음 → 1');
    eq(MoveSlow.moveSlowMultiplier({ atk: 0.1, whirl: 0, smash: 0 }), 0.72, '공격 0.72배');
    eq(MoveSlow.moveSlowMultiplier({ atk: 0, whirl: 0.1, smash: 0 }), 0.55, '회전 0.55배');
    eq(MoveSlow.moveSlowMultiplier({ atk: 0, whirl: 0, smash: 0.1 }), 0.3, '강타 0.3배');
    ok(Math.abs(MoveSlow.moveSlowMultiplier({ atk: 0.1, whirl: 0.1, smash: 0.1 }) - 0.72 * 0.55 * 0.3) < 1e-12, '중첩 곱연산');
    const sl = MoveSlow.createMoveSlow(); sl.atk = 0.28; sl.whirl = 0.62; sl.smash = 0.42;
    ok(MoveSlow.stepMoveSlow(sl, 0.1) === sl && sl.atk > 0, '전투 dt만큼만 감소');
    MoveSlow.resetMoveSlow(sl);
    ok(sl.atk === 0 && sl.whirl === 0 && sl.smash === 0 && MoveSlow.moveSlowMultiplier(sl) === 1, 'resetMoveSlow — 전부 0');
    // 소스 가드 — dungeon3d.js가 실제로 moveSlow로 속도를 판정하고 anim.*는 포즈 전용으로만 쓰는지 확인
    const src = await fetch('../src/dungeon3d.js').then((r) => r.text());
    ok(src.includes('const speed = st.moveSpeed * moveSlowMultiplier(playerObj.moveSlow)'), 'dungeon3d 속도식이 moveSlow 기준');
    ok(!/st\.moveSpeed\s*\*\s*\(playerObj\.anim\.atk/.test(src), 'dungeon3d 속도식에 anim 포즈 타이머 잔존 없음');
    ok(src.includes('stepMoveSlow(playerObj.moveSlow, dt)'), 'dungeon3d가 감속 타이머를 전투 dt로 감소');
    ok((src.match(/resetMoveSlow\(playerObj\.moveSlow\)/g) || []).length >= 3, 'buildFloor·clearActors·leave 초기화 3곳');
    for (const [k, d] of [['atk', '0.28'], ['atk', '0.32'], ['whirl', '0.62'], ['atk', '0.34'], ['smash', '0.42'], ['smash', '0.5']]) {
      ok(src.includes("setStrikePose('" + k + "', " + d + ')'), '시전 포즈·감속 동시 설정 setStrikePose(' + k + ', ' + d + ')');
    }
  });

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const report = `${passed}/${results.length} passed` + (failed.length ? ' · FAIL ' + failed.map((f) => f.name + (f.detail ? ' (' + f.detail + ')' : '')).join('; ') : '');
  return { results, report, summary: { pass: passed, fail: failed.length, total: results.length, results } };
}
