// hero_classes.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_hero_classes_test.js
import {
  HERO_CLASSES, getHeroClass, classStats, titleFor, lineFor,
  getSkill, canCast, castSkill, tickCooldowns, drawRng,
} from '../src/rpg/hero_classes.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}

// 데이터 무결성: 3클래스, 각 액티브 4개(쿨다운·마나·계수·사거리)
check('classes 3', HERO_CLASSES.length === 3);
check('class names', ['잿빛 기사', '화염 마법사', '그림자 암살자']
  .every((n) => HERO_CLASSES.some((c) => c.name === n)));
check('each 4 skills', HERO_CLASSES.every((c) => c.skills.length === 4));
check('skill fields', HERO_CLASSES.every((c) => c.skills.every((s) =>
  Number.isFinite(s.mana) && s.mana > 0
  && Number.isFinite(s.cooldown) && s.cooldown >= 0
  && Number.isFinite(s.coef) && s.coef >= 0
  && Number.isFinite(s.range) && s.range >= 0)));
check('skill ids unique', new Set(HERO_CLASSES.flatMap((c) => c.skills.map((s) => s.id))).size === 12);
check('base stats positive', HERO_CLASSES.every((c) =>
  ['hp', 'mp', 'atk', 'def', 'speed'].every((k) => c.base[k] > 0)
  && c.base.crit > 0 && c.base.crit < 1));
check('traits by level', HERO_CLASSES.every((c) =>
  c.traits.length >= 2 && c.traits.every((t) => t.level > 1 && t.name && t.effects)));
check('unknown class null', getHeroClass('nope') === null && classStats('nope', 5) === null);
check('unknown skill null', getSkill('ash_knight', 'nope') === null);

// 레벨 스탯·특성
const k1 = classStats('ash_knight', 1);
const k10 = classStats('ash_knight', 10);
check('level1 = base', k1.hp === 180 && k1.atk === 16 && k1.level === 1);
check('level growth', k10.hp > k1.hp && k10.atk > k1.atk && k10.mp > k1.mp);
check('trait applied at 5 (불굴 def+4)', classStats('ash_knight', 5).def
  === Math.round((14 + 1.8 * 4 + 4) * 100) / 100);
check('trait not before level', classStats('ash_knight', 4).def
  === Math.round((14 + 1.8 * 3) * 100) / 100);
check('level clamp', classStats('ash_knight', 0).level === 1
  && classStats('ash_knight', 999).level === 99);
check('crit clamped', classStats('shadow_assassin', 99).crit <= 0.75);

// 칭호/대사 헬퍼
check('title by level', titleFor('ash_knight', 1) === '잿빛 순례자'
  && titleFor('ash_knight', 10) === '심연의 기사'
  && titleFor('ash_knight', 25) === '잿빛 군주');
check('title unknown null', titleFor('nope', 1) === null);
check('line helper', typeof lineFor('flame_mage', 'start') === 'string'
  && lineFor('flame_mage', 'nope') === null && lineFor('nope', 'start') === null);

// 닷 반례: 마나 부족 차단 — 상태 무변경
const lowMp = { classId: 'flame_mage', level: 1, mp: 5, cooldowns: {} };
const lowChk = canCast(lowMp, 'mage_meteor');
check('mana 부족 차단', lowChk.ok === false && lowChk.reason === 'not_enough_mana'
  && lowChk.need === 60 && lowChk.have === 5);
const lowCast = castSkill(lowMp, 'mage_meteor', { rng: () => 0.5 });
check('mana 부족 시전 실패·무변경', lowCast.ok === false && lowCast.damage === 0
  && lowCast.state === lowMp && lowMp.mp === 5);

// 닷 반례: 쿨다운 차단 — 마나가 충분해도 차단, 상태 무변경
const onCd = { classId: 'ash_knight', level: 10, mp: 999, cooldowns: { knight_judgement: 3 } };
const cdChk = canCast(onCd, 'knight_judgement');
check('cooldown 차단', cdChk.ok === false && cdChk.reason === 'cooldown' && cdChk.remaining === 3);
const cdCast = castSkill(onCd, 'knight_judgement', { rng: () => 0.5 });
check('cooldown 시전 실패·무변경', cdCast.ok === false && cdCast.state === onCd && onCd.mp === 999);
check('unknown skill 차단', canCast(onCd, 'nope').reason === 'unknown_skill');
check('no state 차단', canCast(null, 'knight_slash').reason === 'no_state');

// 정상 시전: 마나 차감·쿨다운 설정·입력 불변
const st = { classId: 'ash_knight', level: 1, mp: 60, cooldowns: {} };
const cast = castSkill(st, 'knight_slash', { rng: () => 0.99 });
check('cast ok', cast.ok === true && cast.crit === false);
check('cast damage coef', cast.damage === Math.round(16 * 1.2));
check('cast mp/cooldown', cast.state.mp === 52 && cast.state.cooldowns.knight_slash === 0);
check('cast input immutable', st.mp === 60 && Object.keys(st.cooldowns).length === 0);
const ult = castSkill({ classId: 'ash_knight', level: 1, mp: 60, cooldowns: {} },
  'knight_judgement', { rng: () => 0.99 });
check('ult cooldown set', ult.ok && ult.state.cooldowns.knight_judgement === 24 && ult.state.mp === 20);

// RNG 양쪽 호환: 함수형 / {next()} 동일 결과, 각 1회 추첨
let fnDraws = 0; let objDraws = 0;
const fnRng = () => { fnDraws += 1; return 0.01; };
const objRng = { next() { objDraws += 1; return 0.01; } };
const critFn = castSkill(st, 'knight_slash', { rng: fnRng });
const critObj = castSkill(st, 'knight_slash', { rng: objRng });
check('rng forms agree (crit)', critFn.crit === true && critObj.crit === true
  && critFn.damage === critObj.damage);
check('rng draws once each', fnDraws === 1 && objDraws === 1);
check('drawRng clamp', drawRng(() => 2) < 1 && drawRng({ next: () => -1 }) === 0
  && drawRng(null) === 0 && drawRng(() => NaN) === 0);

// 쿨다운 틱
const ticked = tickCooldowns({ classId: 'ash_knight', mp: 10, cooldowns: { a: 3, b: 0.5 } }, 1);
check('tick cooldowns', ticked.cooldowns.a === 2 && ticked.cooldowns.b === 0);
check('tick negative seconds ignored', tickCooldowns(ticked, -5).cooldowns.a === 2);

console.log(`hero_classes: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
