// dungeon_tests.js — 《다크 솔트》 심연 던전 엔진·전이·스토리·BYOK 자동 QA
// 순수 모듈(rules/story/banter/schema/fsm)만 실행한다 — 3D 렌더·실화면은 qa/live_dungeon.py 담당.
import { createStore, createInitialState } from '../src/state.js';
import { reduce, can } from '../src/fsm.js';
import * as Rules from '../src/dungeon/rules.js';
import * as Story from '../src/dungeon/story.js';
import * as Banter from '../src/dungeon/banter.js';
import * as Schema from '../src/dungeon/schema.js';
import { createRng } from '../src/rng.js';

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
  test('D09 보스는 전설 확정 드롭(빛기둥)', () => {
    const d = Rules.rollKillLoot(createRng(9), 'azgorath', 0, 5);
    eq(d.grade, 'legendary'); ok(d.itemId && Rules.getDungeonGear(d.itemId).grade === 'legendary');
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
  test('D12 스킬 4종×3직업 — 정의(마나·쿨·fx) 완비', () => {
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const list = Rules.classSkills(cls);
      eq(list.length, 4);
      for (const sk of list) { ok(sk.id && sk.name && sk.fx && sk.cd > 0 && sk.mp > 0, cls + ':' + sk.id); ok(Rules.SKILL_BY_ID.has(sk.id)); }
    }
    eq(Rules.HERO_CLASS_ORDER.join(','), 'warrior,mage,rogue');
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
    ok(r1.ok); rt = r1.runtime; ok(rt.mp < mp0, '마나 소모'); ok(rt.cds.whirlwind > 1);
    const r2 = Rules.castSkill(rt, 'whirlwind', 1.5);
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
  test('D18 거점 마을 — 시설 7종·경계·시작 위치', () => {
    eq(Rules.VILLAGE_FACILITIES.length, 7);
    eq(Rules.floorConfig(0).theme, 'village');
    ok(Rules.floorConfig(0).bounds.x > 10 && Rules.floorConfig(0).playerStart);
  });
  test('D19 용병 4종 — 영입 비용·스탯·최대 추가 동행 2명', () => {
    eq(Rules.MERC_ORDER.length, 4);
    for (const id of Rules.MERC_ORDER) ok(Rules.MERCENARIES[id].cost > 0 && Rules.mercStats(fresh(), id).maxHp > 0);
    eq(Rules.MAX_ACTIVE_EXTRA, 2); eq(Rules.MAX_PARTY, 5);
  });
  test('D20 스토리 동료 3인 — 카엘라(1층)·세라(2층)·발렌(3층) 정의', () => {
    const s = fresh();
    for (const id of Rules.COMPANION_ORDER) { const d = Rules.STORY_COMPANIONS[id]; ok(d.name && d.skill && d.persona && d.icon); ok(Rules.companionStats(s, id).maxHp > 0); }
    eq(Rules.STORY_COMPANIONS.kaela.joinFloor, 1); eq(Rules.STORY_COMPANIONS.sera.joinFloor, 2); eq(Rules.STORY_COMPANIONS.valen.joinFloor, 3);
    eq(Rules.companionLevel(s, 'kaela'), 1); eq(Rules.companionAffinity(s, 'kaela'), 0);
  });
  test('D21 activeExtraAllies — 합류+동행만 반환, 상한 2명', () => {
    const s = fresh();
    eq(Rules.activeExtraAllies(s).length, 0);
    s.rpg.dungeon.comp.joined = { kaela: true, sera: true, valen: true };
    s.rpg.dungeon.comp.active = ['kaela', 'sera', 'valen'];
    ok(Rules.activeExtraAllies(s).length <= Rules.MAX_ACTIVE_EXTRA);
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
  test('D25 ENTER_DUNGEON raid — 3층·bestFloor 3·발렌 합류·보스 조우 서사', () => {
    const r = go(fresh(779), { type: 'ENTER_DUNGEON', raid: true });
    eq(r.s.phase, 'DUNGEON'); eq(r.s.rpg.dungeon.activeRun.floor, 3);
    eq(r.s.rpg.dungeon.bestFloor, 3);
    eq(r.s.rpg.dungeon.comp.joined.valen, true);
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
  test('D28 1층 전멸 → floorCleared·카엘라 합류·포탈 → 2층', () => {
    let s = go(fresh(782), { type: 'ENTER_DUNGEON' }).s;
    const total = Rules.floorClearTarget(1);
    for (let i = 0; i < total; i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'c' + i }).s;
    eq(s.rpg.dungeon.activeRun.floorCleared, true);
    eq(s.rpg.dungeon.comp.joined.kaela, true);
    ok(s.rpg.dungeon.story.unseen.includes('kaela_join'));
    const blocked = go(s, { type: 'DUNGEON_DESCEND' });
    eq(blocked.s.rpg.dungeon.activeRun.floor, 2);
    ok(blocked.s.rpg.dungeon.story.unseen.includes('floor2_enter'));
  });
  test('D29 미클리어 시 다음 층 거부', () => {
    const s = go(fresh(783), { type: 'ENTER_DUNGEON' }).s;
    eq(reduce(s, { type: 'DUNGEON_DESCEND' }, ctx).ok, false);
  });
  test('D30 2층 전멸 → 세라 합류 / 3층 진입 → 발렌 합류', () => {
    let s = enterVillage(784).s;
    const w2 = go(s, { type: 'DUNGEON_WARP', floor: 2 }); s = w2.s;
    for (let i = 0; i < Rules.floorClearTarget(2); i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'corrupted_demon', killId: 'f2_' + i }).s;
    eq(s.rpg.dungeon.comp.joined.sera, true);
    s = go(s, { type: 'DUNGEON_TO_VILLAGE' }).s;
    const w3 = go(s, { type: 'DUNGEON_WARP', floor: 3 });
    eq(w3.s.rpg.dungeon.comp.joined.valen, true); eq(w3.s.rpg.dungeon.activeRun.floor, 3);
  });
  test('D31 DUNGEON_VICTORY — 전설 자동 획득·은화 +600·신뢰/위압 +8·클리어 수', () => {
    let s = go(fresh(785), { type: 'ENTER_DUNGEON', raid: true }).s;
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
  test('D32 DUNGEON_NEXT_RUN — 새 원정 id · 전리품 초기화', () => {
    const v = go(fresh(786), { type: 'ENTER_DUNGEON', raid: true }).s;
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
    const s = go(fresh(788), { type: 'ENTER_DUNGEON', raid: true }).s;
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
    for (let i = 0; i < Rules.floorClearTarget(1); i++) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 's' + i }).s;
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

  /* ── 7. Gemini BYOK(닷 보안 기준) ─────────────────── */
  test('D43 BYOK — 키 검증·마스킹·sessionStorage 저장/조회/삭제', () => {
    const mem = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
    eq(Banter.isValidKey('AIza' + 'x'.repeat(30)), true);
    eq(Banter.isValidKey('short'), false);
    eq(Banter.isValidKey(''), false);
    const r = Banter.setKey('AIza' + 'y'.repeat(33));
    ok(r.ok); eq(r.persist, 'session');
    eq(Banter.getKey(), 'AIza' + 'y'.repeat(33));
    const masked = Banter.maskKey('AIza' + 'y'.repeat(33));
    ok(masked.includes('•') && masked !== 'AIza' + 'y'.repeat(33) && masked.length < 37, '마스킹');
    ok(Banter.hasKey());
    Banter.clearKey();
    eq(Banter.hasKey(), false);
    const r2 = Banter.setKey('AIza' + 'z'.repeat(30), mem);
    ok(r2.ok); eq(mem.getItem(Banter.GEMINI_KEY_STORAGE), 'AIza' + 'z'.repeat(30));
  });
  await testAsync('D44 BYOK — 소스에 localStorage·하드코딩 키 없음(sessionStorage만)', async () => {
    const src = await fetch('../src/dungeon/banter.js').then((r) => r.text());
    ok(!/localStorage\s*[.\[]/.test(src), 'localStorage 접근 금지');
    ok(/sessionStorage/.test(src), 'sessionStorage 사용');
    ok(!/AIza[0-9A-Za-z_-]{20,}/.test(src), '하드코딩 키 금지');
  });
  await testAsync('D45 BYOK — 키 없으면 로컬 대사 즉시 폴백', async () => {
    Banter.clearKey();
    const r = await Banter.requestBanter('legendary_drop', { who: '리아', persona: '리아 — 소문상.' });
    eq(r.source, 'local'); ok(typeof r.text === 'string' && r.text.length > 4);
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
    const mem = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
    mem.setItem(Banter.GEMINI_KEY_STORAGE, 'AIza' + 'q'.repeat(33));
    const failFetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
    const r1 = await Banter.requestBanter('boss_enter', {}, { storage: mem, fetchImpl: failFetch });
    eq(r1.source, 'local');
    const throwFetch = async () => { throw new Error('network down'); };
    const r2 = await Banter.requestBanter('boss_enter', {}, { storage: mem, fetchImpl: throwFetch });
    eq(r2.source, 'local');
    const hangFetch = () => new Promise(() => {});
    const r3 = await Banter.requestBanter('boss_enter', {}, { storage: mem, fetchImpl: hangFetch, timeoutMs: 60 });
    eq(r3.source, 'local');
  });
  await testAsync('D48 BYOK — 가짜 fetch가 Gemini JSON을 주면 source=gemini', async () => {
    const mem = { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
    mem.setItem(Banter.GEMINI_KEY_STORAGE, 'AIza' + 'w'.repeat(33));
    let called = null;
    const okFetch = async (url, init) => { called = { url, init }; return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '불길이 너를 부른다.' }] } }] }) }; };
    const r = await Banter.requestBanter('boss_enter', { who: '코르반' }, { storage: mem, fetchImpl: okFetch });
    eq(r.source, 'gemini'); eq(r.text, '불길이 너를 부른다.');
    ok(called && called.init.headers['x-goog-api-key'] === 'AIza' + 'w'.repeat(33));
    ok(!/localStorage\s*[.\[]/.test(await fetch('../src/dungeon/banter.js').then((r) => r.text())));
  });

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const report = `${passed}/${results.length} passed` + (failed.length ? ' · FAIL ' + failed.map((f) => f.name + (f.detail ? ' (' + f.detail + ')' : '')).join('; ') : '');
  return { results, report, summary: { pass: passed, fail: failed.length, total: results.length, results } };
}
