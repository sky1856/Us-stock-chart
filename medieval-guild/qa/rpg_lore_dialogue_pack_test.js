// lore_dialogue_pack 반례 테스트 (MUSE) — 실행: node medieval-guild/qa/rpg_lore_dialogue_pack_test.js
import assert from 'node:assert/strict';
import pack, {
  SITUATIONS, SPEAKERS, DIALOGUE_LINES, LORE_TOOLTIPS,
  drawRng, linesFor, pickLine, getLoreTooltip, listLoreTooltips, validateLorePack,
} from '../src/rpg/lore_dialogue_pack.js';

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepEqual(a, b, msg); };

// 결정론 seed RNG (mulberry32) — 함수형 / {next()} 양쪽
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1) 총량/중복/검증
ok(DIALOGUE_LINES.length >= 150, `대사 총량 >=150 (실제 ${DIALOGUE_LINES.length})`);
eq(new Set(DIALOGUE_LINES.map((l) => l.id)).size, DIALOGUE_LINES.length, '중복 대사 id 없음');
eq(new Set(LORE_TOOLTIPS.map((t) => t.id)).size, LORE_TOOLTIPS.length, '중복 툴팁 id 없음');
const v = validateLorePack();
ok(v.ok && v.issues.length === 0, `validateLorePack ok: ${v.issues.join(',')}`);
eq(v.lineCount, DIALOGUE_LINES.length, 'lineCount 일치');

// 2) 카테고리 커버리지: 주인공 3직업 / 동료 5 / 용병 / 빌런 2, 상황 커버리지
const byKind = (kind) => Object.values(SPEAKERS).filter((s) => s.kind === kind).map((s) => s.id);
eq(byKind('hero').sort(), ['ash_knight', 'flame_mage', 'shadow_assassin'], '주인공 3직업');
for (const id of ['lia', 'corban', 'kaela', 'sera', 'valen']) ok(SPEAKERS[id]?.kind === 'companion', `동료 ${id}`);
ok(byKind('mercenary').length >= 4, '용병 4인 이상');
eq(byKind('villain').sort(), ['azgoras', 'nemesis'], '아즈고라스/네메시스');
for (const id of Object.keys(SPEAKERS)) ok(linesFor({ speaker: id }).length >= 5, `${id} 대사 >=5줄`);
for (const sit of ['greet', 'battle_start', 'victory', 'low_hp', 'loot_legendary', 'boss_meet']) {
  ok(linesFor({ situation: sit }).length > 0, `상황 커버리지 ${sit}`);
  ok(SITUATIONS.includes(sit), `SITUATIONS 포함 ${sit}`);
}
for (const kind of ['legendary', 'relic', 'set']) ok(listLoreTooltips(kind).length >= 3, `툴팁 ${kind} >=3`);

// 3) 미지 입력 fallback 무throw (닷 기준: 새 콘텐츠 없어도 플레이 안 멈춤)
for (const q of [
  { speaker: 'no_such_hero', situation: 'no_such_situation', rng: seeded(1) },
  { speaker: 'ash_knight', situation: 'no_such_situation', rng: seeded(2) },
  { speaker: 'no_such_hero', situation: 'victory', rng: seeded(3) },
  {}, null, undefined, 'garbage', 42,
  { speaker: 123, situation: {}, rng: 'not-a-function' },
  { speaker: 'lia', situation: 'greet', rng: () => { throw new Error('rng boom'); } },
  { speaker: 'lia', situation: 'greet', rng: () => NaN },
  { speaker: 'lia', situation: 'greet', rng: () => 999 },
]) {
  const line = pickLine(q);
  ok(line && typeof line.text === 'string' && line.text.length > 0, `fallback 대사 반환: ${JSON.stringify(q)}`);
}
ok(pickLine({ speaker: '???', situation: '???', rng: seeded(7) }).fallback === true, '완전 미지 -> fallback 표시');
ok(pickLine({ speaker: 'kaela', situation: 'victory', rng: seeded(7) }).fallback === false, '정상 입력 -> fallback 아님');
eq(linesFor({ speaker: '???' }), [], '미지 화자 linesFor 빈 배열');
eq(linesFor(null).length, DIALOGUE_LINES.length, 'linesFor(null) 전체 반환 무throw');

// 4) 같은 seed 결정론 + RNG 양쪽 형식 동일 결과 + 정확히 필요한 추첨만
const seqFn = []; const seqObj = [];
const rngFn = seeded(42); const rngObjInner = seeded(42);
const rngObj = { next: () => rngObjInner() };
for (let i = 0; i < 20; i += 1) {
  seqFn.push(pickLine({ speaker: 'sera', situation: 'camp', rng: rngFn }).id);
  seqObj.push(pickLine({ speaker: 'sera', situation: 'camp', rng: rngObj }).id);
}
eq(seqFn, seqObj, 'RNG 함수형/{next()} 동일 결과');
const again = []; const rngAgain = seeded(42);
for (let i = 0; i < 20; i += 1) again.push(pickLine({ speaker: 'sera', situation: 'camp', rng: rngAgain }).id);
eq(seqFn, again, '같은 seed 결정론');
let draws = 0;
const counting = () => { draws += 1; return 0.5; };
pickLine({ speaker: 'pyromancer', situation: 'greet', rng: counting }); // 후보 1개
eq(draws, 0, '후보 1개면 추첨 0회');
pickLine({ speaker: 'kaela', situation: 'victory', rng: counting }); // 후보 2개
eq(draws, 1, '후보 여러 개면 정확히 1회 추첨');
eq(drawRng(null), 0, 'drawRng(null)=0');
eq(drawRng({ next: () => 0.25 }), 0.25, 'drawRng {next()}');
eq(drawRng(() => 2), 0.999999, 'drawRng 상한 clamp');

// 5) excludeIds / 입력 무변경 / 반환 복사본
const first = pickLine({ speaker: 'valen', situation: 'greet', rng: seeded(5) });
const second = pickLine({ speaker: 'valen', situation: 'greet', rng: seeded(5), excludeIds: [first.id] });
ok(second.id !== first.id, 'excludeIds 제외 동작');
const input = { speaker: 'lia', situation: 'victory', excludeIds: ['lia.victory.0'] };
const snapshot = JSON.stringify(input);
pickLine({ ...input, rng: seeded(9) });
eq(JSON.stringify(input), snapshot, '입력 무변경');
const copy = linesFor({ speaker: 'lia' })[0];
copy.text = '변조';
ok(linesFor({ speaker: 'lia' })[0].text !== '변조', '반환 복사본(원본 불변)');

// 6) 툴팁 선택기: 정상/미지 fallback 무throw
const tip = getLoreTooltip('w_saltbrand');
ok(tip.fallback === false && tip.kind === 'legendary' && tip.flavor.length > 0, '전설 툴팁 조회');
for (const bad of ['no_such_item', '', null, undefined, 42, {}]) {
  const t = getLoreTooltip(bad);
  ok(t.fallback === true && t.flavor.length > 0, `미지 툴팁 fallback: ${String(bad)}`);
}
eq(listLoreTooltips('no_such_kind'), [], '미지 kind 빈 배열');
eq(listLoreTooltips().length, LORE_TOOLTIPS.length, '전체 툴팁 목록');
ok(pack && pack.pickLine === pickLine && pack.getLoreTooltip === getLoreTooltip, 'default export 동일 함수');

console.log(`rpg_lore_dialogue_pack_test: ${checks} checks passed, lines=${DIALOGUE_LINES.length}, tooltips=${LORE_TOOLTIPS.length}`);
