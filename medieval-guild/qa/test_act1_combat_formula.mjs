// test_act1_combat_formula.mjs — 《다크 솔트》 1막 #74 단일 전투 공식(act1_combat_formula.js) 단위 테스트
// 실행(저장소 루트 또는 medieval-guild 폴더 — 둘 다 동일):
//   node medieval-guild/qa/test_act1_combat_formula.mjs
// (Node 가 없는 환경에서는 같은 검증을 헤드리스 Chromium 안에서 실행한다 — qa/capture_act1_char_window_v3.py FORMULA_JS)
//
// 검증:
//  A. 기준표 상수 — 기본 치명타 8% / 150% · 1:2 황금비 · 상한 60/180/35/75 · 스탯 매핑
//  B. 방어력 경감(원신식) — 방어/(방어+100+공격자Lv×10) · 상한 75% · 최소 피해 1
//  C. 치명타 · 회피 · 공격 속도 상한
//  D. 스탯 매핑 — 힘/민첩/체력/지능 × 직업(전사·마법사·도적·궁수)
//  E. 최종 피해 — (기본공+무기공)×스킬계수×주스탯배율×(1+합산[+]%)×등급/속성/취약[x]×치명타 → 방어 경감
//  F. 캐릭터 시트 — Lv.1 전사 기본값 · player_stats_speed.js 와 1:1 동일
//  G. 소스 위생 — 정적 import 0 · Math.random 0 · DOM 0 · 100% 한글 표시
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
async function loadModule(rel) {
  const src = read(rel);
  return import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
}

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + ' ' + JSON.stringify(detail)); }
}
function section(t) { console.log('\n── ' + t); }

const SRC = read('src/act1/act1_combat_formula.js');
const CF = await loadModule('src/act1/act1_combat_formula.js');
const PSS = await loadModule('src/act1/player_stats_speed.js');

section('A. 기준표 상수 — 기본 치명타 8% / 150% · 상한 · 스탯 매핑');
check('validateCombatFormula()', CF.validateCombatFormula().ok === true, CF.validateCombatFormula());
check('기본 치명타 8% / 150% · 성장비 2', CF.CRIT.baseChancePct === 8 && CF.CRIT.baseDamagePct === 150 && CF.CRIT.growthRatio === 2, CF.CRIT);
check('상한 — 치명타 60% · 공속 180% · 회피 35% · 방어 경감 75%', CF.STAT_CAPS.critChancePct === 60 && CF.STAT_CAPS.attackSpeedPct === 180 && CF.STAT_CAPS.dodgePct === 35 && CF.STAT_CAPS.defenseReductionPct === 75, CF.STAT_CAPS);
check('방어 공식 상수 — 100 + 공격자레벨×10 · 상한 75%', CF.DEFENSE_FORMULA.base === 100 && CF.DEFENSE_FORMULA.perAttackerLevel === 10 && CF.DEFENSE_FORMULA.capPct === 75, CF.DEFENSE_FORMULA);
check('스탯 1점 매핑 — 힘+2 · 민첩 치명+0.5/공속+1/회피+0.4 · 체력 HP+12/방어+1 · 지능 MP+8/증폭+1%',
  CF.STAT_MAPPING.str.atkPerPoint === 2 && CF.STAT_MAPPING.dex.critChancePctPerPoint === 0.5 && CF.STAT_MAPPING.dex.attackSpeedPctPerPoint === 1 && CF.STAT_MAPPING.dex.dodgePctPerPoint === 0.4 && CF.STAT_MAPPING.vit.hpPerPoint === 12 && CF.STAT_MAPPING.vit.defensePerPoint === 1 && CF.STAT_MAPPING.int.mpPerPoint === 8 && CF.STAT_MAPPING.int.magicAmpPctPerPoint === 1, CF.STAT_MAPPING);
check('직업 주스탯 — 전사 힘 · 마법사 지능 · 도적·궁수 민첩', CF.CLASS_MAIN_STAT.warrior === 'str' && CF.CLASS_MAIN_STAT.mage === 'int' && CF.CLASS_MAIN_STAT.rogue === 'dex' && CF.CLASS_MAIN_STAT.ranger === 'dex', CF.CLASS_MAIN_STAT);

section('B. 방어력 경감 (원신식) — 방어 / (방어 + 100 + 공격자레벨×10) · 상한 75%');
{
  const r1 = CF.computeDefenseReduction(100, 1);
  check('방어 100 · 공격자 Lv.1 → 100/210 = 47.62%', r1.pct === 47.62 && r1.levelTerm === 110 && r1.capped === false, r1);
  const r2 = CF.computeDefenseReduction(300, 10);
  check('방어 300 · 공격자 Lv.10 → 300/500 = 60%', r2.pct === 60 && r2.levelTerm === 200 && r2.capped === false, r2);
  const r3 = CF.computeDefenseReduction(100000, 1);
  check('상한 75% — 방어 100000 → rate 0.75 · capped', r3.pct === 75 && r3.rate === 0.75 && r3.capped === true, r3);
  const r4 = CF.computeDefenseReduction(0, 1);
  check('방어 0 → 경감 0%', r4.pct === 0 && r4.rate === 0 && r4.capped === false, r4);
  const r5 = CF.computeDefenseReduction(-50, 1);
  check('음수 방어 → 0% (상태 오염 0)', r5.pct === 0 && r5.rate === 0, r5);
  const r6 = CF.computeDefenseReduction(50, 1);
  const r7 = CF.computeDefenseReduction(200, 1);
  check('단조 증가 — 방어 50 < 방어 200', r6.rate < r7.rate, [r6.rate, r7.rate]);
  check('경감률은 항상 0..0.75', [0, 1, 50, 500, 5000, 1e9].every((d) => { const r = CF.computeDefenseReduction(d, 5); return r.rate >= 0 && r.rate <= 0.75; }));
  check('applyDefense(100, 방어 100000, Lv.1) → 25 (상한 75% 적용)', CF.applyDefense(100, 100000, 1).damage === 25, CF.applyDefense(100, 100000, 1));
  check('applyDefense 최소 피해 1', CF.applyDefense(1, 1e9, 50).damage === 1 && CF.applyDefense(0, 0, 1).damage === 1, CF.applyDefense(1, 1e9, 50));
}

section('C. 치명타 · 회피 · 공격 속도 상한');
{
  const c0 = CF.computeCritProfile({ dex: 5 });
  check('기본(민첩 5) 치명타 — 확률 8% · 피해 150% · 배율 1.5', c0.chancePct === 8 && c0.damagePct === 150 && c0.damageMult === 1.5, c0);
  const c1 = CF.computeCritProfile({ dex: 15 });
  check('민첩 +10 → 치명타 13% · 피해 160% (1:2 황금비)', c1.chancePct === 13 && c1.damagePct === 160 && c1.capped === false, c1);
  const c2 = CF.computeCritProfile({ dex: 400 });
  check('확률 상한 60% · 피해 254% · capped', c2.chancePct === 60 && c2.capped === true && c2.damagePct === 254 && c2.damageMult === 2.54, c2);
  const c3 = CF.computeCritProfile({ dex: 5, critBonusPct: 3 });
  check('장비 치명타 +3%p → 11% · 156%', c3.chancePct === 11 && c3.damagePct === 156, c3);
  const dg1 = CF.computeDodgePct({ dex: 15 });
  check('회피 — 민첩 +10 → 4%', dg1.pct === 4 && dg1.fraction === 0.04 && dg1.capped === false, dg1);
  const dg2 = CF.computeDodgePct({ dex: 200 });
  check('회피 상한 35%', dg2.pct === 35 && dg2.capped === true, dg2);
  const as1 = CF.computeAttackSpeedPct({ dex: 15 });
  check('공격 속도 — 민첩 +10 → 110%', as1.pct === 110 && as1.mult === 1.1 && as1.capped === false, as1);
  const as2 = CF.computeAttackSpeedPct({ dex: 15, gloveBonusPct: 22 });
  check('공격 속도 — 민첩 110% + 장갑 +22% = 132%', as2.pct === 132, as2);
  const as3 = CF.computeAttackSpeedPct({ dex: 200, gloveBonusPct: 10 });
  check('공격 속도 상한 180%', as3.pct === 180 && as3.capped === true && as3.mult === 1.8, as3);
}

section('D. 스탯 매핑 × 직업');
{
  const hurt = (hp) => CF.computeStatContributions(hp, 'warrior');
  check('힘 +1 → 공격력 +2 (전사)', CF.computeStatContributions({ str: 6, dex: 5, int: 5, vit: 5 }, 'warrior').attack === 2 && CF.computeStatContributions({ str: 6, dex: 5, int: 5, vit: 5 }, 'warrior').attackFromStr === 2);
  check('체력 +1 → 생명력 +12 · 방어력 +1 (전 직업)', (() => { const v = hurt({ str: 5, dex: 5, int: 5, vit: 6 }); return v.maxHp === 12 && v.defense === 1; })());
  check('지능 +1 → 마나 +8 · 마법 스킬 증폭 +1% (전사 공격력 +0)', (() => { const i = hurt({ str: 5, dex: 5, int: 6, vit: 5 }); return i.maxMp === 8 && i.magicAmpPct === 1 && i.attack === 0; })());
  check('마법사 지능 +1 → 공격력 +2 함께', (() => { const m = CF.computeStatContributions({ str: 5, dex: 5, int: 6, vit: 5 }, 'mage'); return m.attack === 2 && m.attackFromInt === 2 && m.maxMp === 8; })());
  check('궁수·도적 민첩 +1 → 공격력 +2 함께 · 전사 +0', (() => { const r = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'ranger'); const g = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'rogue'); const w = CF.computeStatContributions({ str: 5, dex: 6, int: 5, vit: 5 }, 'warrior'); return r.attack === 2 && g.attack === 2 && w.attack === 0; })());
  check('민첩 +1 → 치명타 8.5%/151% · 공속 101% · 회피 0.4%', (() => { const s = CF.computeCharacterSheet({ classId: 'warrior', level: 1, stats: { str: 5, dex: 6, int: 5, vit: 5 }, classBase: { hp: 128, mp: 40, atk: 17, def: 6 }, growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 } }); return s.critChancePct === 8.5 && s.critDamagePct === 151 && s.attackSpeedPct === 101 && s.dodgePct === 0.4 && s.attackPower === 17; })());
  check('기본값 5 이하(음수·NaN)는 가산 0', CF.computeStatContributions({ str: -3, dex: NaN, int: 0, vit: 2 }, 'warrior').attack === 0);
}

section('E. 최종 피해 — (기본공+무기공)×스킬계수×주스탯배율×(1+합산[+]%)×등급/속성/취약[x]×치명타 → 방어 경감');
{
  const inp = { baseAtk: 17, weaponAtk: 18, skillCoef: 1, mainStatMult: 1.05, bonusPctSum: 0.1, gradeMult: 1.2, elementMult: 1.1, weaknessMult: 1.25, crit: true, critDamagePct: 150, defense: 50, attackerLevel: 3 };
  const f = CF.computeFinalDamage(inp);
  check('치명타 — 35×1.05×1.1×1.2×1.1×1.25×1.5 = 100.05 → 방어 50(27.78%) → 72', f.damage === 72 && f.raw === 100.05 && f.reduction.pct === 27.78, f);
  const n = CF.computeFinalDamage(Object.assign({}, inp, { crit: false }));
  check('비치명타 — 66.70 → 48', n.damage === 48 && n.critMult === 1, n);
  const cap = CF.computeFinalDamage(Object.assign({}, inp, { defense: 1000000 }));
  check('방어력 상한 75% — 100.05 → 25', cap.damage === 25 && cap.reduction.capped === true && cap.reduction.pct === 75, cap);
  const sk = CF.computeFinalDamage(Object.assign({}, inp, { skillCoef: 2.05, crit: false, bonusPctSum: 0, gradeMult: 1, elementMult: 1, weaknessMult: 1, defense: 0 }));
  check('스킬계수 ×2.05 · 추가 배율 1 → 35×2.05×1.05 = 75.34 → 75', sk.damage === 75, sk);
  const one = CF.computeFinalDamage({ baseAtk: 0, weaponAtk: 0, defense: 0 });
  check('최소 피해 1 · minDamage 0 옵션', one.damage === 1 && CF.computeFinalDamage({ baseAtk: 0, weaponAtk: 0, defense: 0, minDamage: 0 }).damage === 0, one);
  const f0 = CF.computeFinalDamage({ baseAtk: 17, weaponAtk: 18 });
  check('기본값 — 방어 0 · 치명타 없음 · 배율 1 → 35', f0.damage === 35 && f0.reduction.pct === 0, f0);
}

section('F. 캐릭터 시트 — Lv.1 전사 기본값 · player_stats_speed.js 1:1');
{
  const base = CF.computeCharacterSheet({ classId: 'warrior', level: 1, stats: { str: 5, dex: 5, int: 5, vit: 5 }, classBase: { hp: 128, mp: 40, atk: 17, def: 6 }, growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 }, equip: { def: 4 } });
  check('Lv.1 전사 — 공격력 17 · 방어력 10 · 생명력 128 · 마나 40 · 치명타 8%/150% · 회피 0% · 공속 100%',
    base.attackPower === 17 && base.defense === 10 && base.maxHp === 128 && base.maxMp === 40 && base.critChancePct === 8 && base.critDamagePct === 150 && base.dodgePct === 0 && base.attackSpeedPct === 100, base);
  check('주스탯 배율 — 주스탯 5 → ×1.05', base.mainStat === 'str' && base.mainStatMult === 1.05, base.mainStatMult);
  check('무기 분리 — equip atk 82(무기 18 포함) · 힘 7(+4) → 108.2 = 기본공 90.2 + 무기공 18', (() => { const s = CF.computeCharacterSheet({ classId: 'warrior', level: 3, stats: { str: 7, dex: 5, int: 5, vit: 6 }, classBase: { hp: 128, mp: 40, atk: 17, def: 6 }, growth: { hp: 15, mp: 4, atk: 2.6, def: 1.15 }, equip: { atk: 82, def: 71, hp: 48, critPct: 15, weaponAtk: 18 } }); return s.attackPower === 108.2 && s.baseAtk === 90.2 && s.weaponAtk === 18 && s.statAtk === 4 && s.defense === 78 && s.maxHp === 218 && s.maxMp === 48 && s.critChancePct === 23 && s.critDamagePct === 180; })());
  const pss = PSS.computeDerivedStats({ str: 5, dex: 15, int: 5, vit: 15 }, 1);
  const c = CF.computeCritProfile({ dex: 15 }); const dg = CF.computeDodgePct({ dex: 15 }); const as = CF.computeAttackSpeedPct({ dex: 15 });
  check('player_stats_speed 1:1 — 치명타 13%/160% · 회피 4% · 공속 110% · HP 220 · 방어 14',
    pss.critChancePct === c.chancePct && pss.critDamagePct === c.damagePct && pss.dodgeChancePct === dg.pct && pss.attackSpeedPct === as.pct && pss.maxHp === 220 && pss.defense === 14, { pss, c, dg, as });
  check('player_stats_speed 파생 상한 — 치명타 60% · 회피 35% · 공속 180%', (() => { const d = PSS.computeDerivedStats({ str: 5, dex: 400, int: 5, vit: 5 }, 50); return d.critChancePct === 60 && d.dodgeChancePct === 35 && d.attackSpeedPct === 180 && d.critDamagePct === 254; })());
  check('player_stats_speed 공속 상한 180% · 0.24초 하한', (() => { const r = PSS.computeAttackSpeed({ weaponType: 'dagger', gloveGrade: 'mythic', atkSpeedBonus: 0.8 }); return r.atkSpeedMult === 1.8 && r.percent === 180 && r.capped === true && r.effectiveCd === 0.24; })());
  check('formatSheetSummary — 100% 한글 요약', CF.formatSheetSummary(base).indexOf('공격력 17') === 0 && CF.formatSheetSummary(base).indexOf('치명타 8%/150%') > 0, CF.formatSheetSummary(base));
}

section('G. 소스 위생 — 의존성 0 · 난수 0 · DOM 0 · 금지 표현 0');
{
  check('정적 import 0', !/^\s*import\s+/m.test(SRC), 'import 없음');
  check('Math.random 0', SRC.indexOf('Math.random') === -1);
  check('DOM/THREE/localStorage 0', !/\b(document|window|THREE|localStorage)\b/.test(SRC.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
  check('표시 문구 한글 — 영문 사용자 문구 0', CF.describeStat('str').indexOf('공격력') !== -1 && CF.describeStat('vit').indexOf('생명력') !== -1);
}

console.log('\n결과: PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) {
  console.log('❌ 단일 전투 공식 FAIL');
  failures.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
console.log('✅ 단일 전투 공식 PASS — #74 act1_combat_formula.js');
