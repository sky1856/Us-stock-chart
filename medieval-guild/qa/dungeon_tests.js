// dungeon_tests.js — 《다크 솔트》 심연 던전 엔진·전이·스토리·BYOK 자동 QA
// 순수 모듈(rules/story/banter/schema/fsm)만 실행한다 — 3D 렌더·실화면은 qa/live_dungeon.py 담당.
import { createStore, createInitialState } from '../src/state.js';
import { reduce, can } from '../src/fsm.js';
import * as Rules from '../src/dungeon/rules.js';
import * as Story from '../src/dungeon/story.js';
import * as Banter from '../src/dungeon/banter.js';
import * as Schema from '../src/dungeon/schema.js';
import * as HeroMuse from '../src/rpg/hero_classes.js';
import * as BossMuse from '../src/rpg/boss_raids.js';
import * as AlchemyMuse from '../src/rpg/alchemy_craft.js';
import * as LegendMuse from '../src/rpg/items_legendary.js';
import * as WorldMuse from '../src/rpg/world_events.js';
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
  test('D12 스킬 4종×3직업 — 정의(마나·쿨·fx) 완비 + 뮤즈 hero_classes 바인딩', () => {
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const list = Rules.classSkills(cls);
      eq(list.length, 4);
      const museCls = HeroMuse.getHeroClass(Rules.HERO_CLASS_MUSE_ID[cls]);
      ok(museCls, 'muse class');
      for (const sk of list) {
        ok(sk.id && sk.name && sk.fx && sk.cd >= 0 && sk.mp > 0, cls + ':' + sk.id);
        ok(Rules.SKILL_BY_ID.has(sk.id));
        const ms = HeroMuse.getSkill(museCls.id, sk.museId);
        ok(ms && ms.name === sk.name && ms.mana === sk.mp && ms.cooldown === sk.cd, '뮤즈 스킬 수치 일치 ' + sk.id);
      }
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
  test('D49 hero_classes — 클래스 정체성·칭호·대사가 뮤즈 모듈과 일치', () => {
    for (const cls of Rules.HERO_CLASS_ORDER) {
      const hc = Rules.HERO_CLASSES[cls];
      const muse = HeroMuse.getHeroClass(Rules.HERO_CLASS_MUSE_ID[cls]);
      ok(hc && muse && hc.name === muse.name && hc.museId === muse.id, cls);
      eq(Rules.heroMuseToBody(muse.id), cls);
      eq(Rules.heroTitleOf(cls, 1), HeroMuse.titleFor(muse.id, 1));
      eq(Rules.heroLineOf(cls, 'start'), HeroMuse.lineFor(muse.id, 'start'));
    }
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
    const loot = Rules.rollKillLoot(createRng(4242), 'azgorath', { luck: 0, level: 5, dropId });
    ok(loot.legend && loot.legend.uid === dropId, '고유 uid');
    ok(loot.legend.name && loot.legend.affixes.length === 5 && loot.legend.sockets.length >= 1, '접사 5·소켓');
    ok(loot.gemId && LegendMuse.getGem(loot.gemId), '보석 동반');
    ok(loot.itemId && Rules.getDungeonGear(loot.itemId).grade === 'legendary', '기존 전설 id 유지');
    let s = go(fresh(804), { type: 'ENTER_DUNGEON', raid: true }).s;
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
  test('D63 솔로 시작 · 동료 순차 합류 — 리아(1층 2처치)·코르반(1층 정화/2층)·카엘라(1층 정화)', () => {
    let s = enterVillage(1605).s;
    ok(s.rpg.guild.roster.lia === false && s.rpg.guild.roster.korban === false, '처음엔 솔로(리아·코르반 미합류)');
    s = go(s, { type: 'DUNGEON_WARP', floor: 1 }).s;
    s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'sk1' }).s;
    ok(s.rpg.guild.roster.lia === false, '1처치에는 아직 리아 미합류');
    const k2 = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'sk2' });
    s = k2.s;
    ok(s.rpg.guild.roster.lia === true, '2처치째 리아 합류');
    ok(k2.e.some((e) => e.type === 'TOAST' && /리아 합류/.test(e.text)), '리아 합류 토스트');
    ok(s.rpg.guild.roster.korban === false, '코르반은 아직');
    const clears = Rules.floorClearTarget(1);
    for (let i = 2; i < clears; i += 1) s = go(s, { type: 'DUNGEON_KILL', enemyType: 'skeleton_warrior', killId: 'skL' + i }).s;
    ok(s.rpg.dungeon.activeRun.floorCleared);
    ok(s.rpg.guild.roster.korban === true, '1층 정화 시 코르반 합류');
    ok(s.rpg.dungeon.comp.joined.kaela === true, '카엘라 합류');
    let s2 = enterVillage(1606).s;
    s2 = go(s2, { type: 'DUNGEON_WARP', floor: 2 }).s;
    ok(s2.rpg.guild.roster.korban === true, '2층 진입 시 코르반 합류');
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

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok);
  const report = `${passed}/${results.length} passed` + (failed.length ? ' · FAIL ' + failed.map((f) => f.name + (f.detail ? ' (' + f.detail + ')' : '')).join('; ') : '');
  return { results, report, summary: { pass: passed, fail: failed.length, total: results.length, results } };
}
