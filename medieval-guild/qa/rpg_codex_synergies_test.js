// rpg_codex_synergies_test.js — codex_synergies 반례 테스트
// 실행: node medieval-guild/qa/rpg_codex_synergies_test.js
// 브라우저에서도 import 해 runCodexSynergiesTests() 로 돌릴 수 있다.

import synergies, {
  KNOWN_TAGS,
  STAT_CAPS,
  SYNERGIES,
  normalizeTags,
  listSynergies,
  getSynergyById,
  getActiveSynergies,
  hasSynergy,
  missingTags,
  computeSynergies,
  computeBonusStats,
  validateSynergyData,
} from '../src/rpg/codex_synergies.js';

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond) {
  if (cond) { passed += 1; } else { failed += 1; failures.push(name); }
}
function eq(name, actual, expected) {
  check(`${name} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`,
    JSON.stringify(actual) === JSON.stringify(expected));
}

export function runCodexSynergiesTests() {
  passed = 0; failed = 0; failures.length = 0;

  // --- 1. 데이터 무결성: 25종, ID 중복 없음, 요구 태그 실재 ---
  eq('시너지 25종', SYNERGIES.length, 25);
  eq('ID 중복 없음', new Set(SYNERGIES.map((s) => s.id)).size, 25);
  check('요구 태그 전부 KNOWN_TAGS 에 실재',
    SYNERGIES.every((s) => s.requires.every((t) => KNOWN_TAGS.includes(t))));
  check('요구 태그 중복/빈 요구 없음',
    SYNERGIES.every((s) => s.requires.length >= 2
      && new Set(s.requires).size === s.requires.length));
  check('보너스 키 전부 STAT_CAPS 에 실재, 값 양수·캡 이하',
    SYNERGIES.every((s) => Object.entries(s.bonus).every(
      ([k, v]) => k in STAT_CAPS && Number.isFinite(v) && v > 0 && v <= STAT_CAPS[k])));
  check('이름/설명 비어 있지 않음',
    SYNERGIES.every((s) => s.name.length > 0 && s.desc.length > 0));
  const validation = validateSynergyData();
  check('validateSynergyData ok', validation.ok && validation.count === 25);
  eq('예시 시너지 존재: 화염+흡혈', getSynergyById('ember_vampire').requires, ['fire', 'lifesteal']);
  eq('예시 시너지 존재: 번개+치명', getSynergyById('storm_executioner').requires, ['lightning', 'crit']);
  eq('listSynergies 25종 복사본', listSynergies().length, 25);
  check('default export 에 핵심 함수 포함',
    typeof synergies.computeSynergies === 'function'
    && typeof synergies.getActiveSynergies === 'function');

  // --- 2. 기본 발동/미발동 ---
  const basic = computeSynergies(['fire', 'lifesteal']);
  eq('fire+lifesteal 발동', basic.active, ['ember_vampire']);
  eq('흡혈 보너스', basic.stats.lifestealPct, 4);
  eq('원소 보너스', basic.stats.elementalDamagePct, 10);
  eq('무관 스탯은 0', basic.stats.dropRatePct, 0);
  eq('태그 하나만으로는 미발동', computeSynergies(['fire']).active, []);
  eq('빈 배열은 빈 결과', computeSynergies([]).active, []);
  check('hasSynergy 참', hasSynergy(['lightning', 'crit'], 'storm_executioner'));
  check('hasSynergy 거짓', !hasSynergy(['lightning'], 'storm_executioner'));
  eq('missingTags 부족분', missingTags(['fire'], 'ember_vampire'),
    { id: 'ember_vampire', active: false, missing: ['lifesteal'] });
  eq('missingTags 발동 시', missingTags(['fire', 'lifesteal'], 'ember_vampire'),
    { id: 'ember_vampire', active: true, missing: [] });
  eq('3태그 시너지는 2개로 미발동',
    computeSynergies(['fire', 'frost']).active.includes('elemental_trinity'), false);
  check('3태그 시너지 발동',
    computeSynergies(['fire', 'frost', 'lightning']).active.includes('elemental_trinity'));

  // --- 3. 반례: 같은 태그 중복 입력 → 중복 발동 금지 ---
  const dup = computeSynergies(['fire', 'fire', 'lifesteal', 'lifesteal', 'fire']);
  eq('중복 태그여도 1회만 발동', dup.active, ['ember_vampire']);
  eq('중복 태그여도 스탯 동일', dup.stats, basic.stats);
  eq('중복 제거된 태그 목록', dup.tags, ['fire', 'lifesteal']);

  // --- 4. 반례: 미지 태그 무시/보고, 대소문자·공백 정규화 ---
  const unknown = computeSynergies(['fire', 'lifesteal', 'plasma', 'plasma', '???']);
  eq('미지 태그는 발동에 영향 없음', unknown.active, ['ember_vampire']);
  eq('미지 태그는 ignoredTags 로 보고(중복 제거)', unknown.ignoredTags, ['plasma', '???']);
  eq('대소문자/공백 정규화', computeSynergies([' Fire ', 'LIFESTEAL']).active, ['ember_vampire']);
  eq('normalizeTags 빈 문자열 무시', normalizeTags(['', '  ', 'fire']).tags, ['fire']);

  // --- 5. 반례: 캡 초과 합산 → 상한 적용 ---
  const all = computeSynergies([...KNOWN_TAGS]);
  eq('전 태그 보유 시 25종 전부 발동', all.active.length, 25);
  eq('흡혈 캡 12 적용', all.stats.lifestealPct, STAT_CAPS.lifestealPct);
  eq('쿨감 캡 30 적용', all.stats.cooldownReductionPct, STAT_CAPS.cooldownReductionPct);
  eq('드롭률 캡 50 적용', all.stats.dropRatePct, STAT_CAPS.dropRatePct);
  check('캡 전 합산은 캡 초과였음(흡혈)',
    all.rawStats.lifestealPct > STAT_CAPS.lifestealPct);
  check('캡 전 합산은 캡 초과였음(쿨감)',
    all.rawStats.cooldownReductionPct > STAT_CAPS.cooldownReductionPct);
  check('캡 전 합산은 캡 초과였음(드롭률)',
    all.rawStats.dropRatePct > STAT_CAPS.dropRatePct);
  check('cappedStats 에 캡 걸린 스탯 보고',
    ['lifestealPct', 'cooldownReductionPct', 'dropRatePct']
      .every((k) => all.cappedStats.includes(k)));
  check('어떤 스탯도 캡을 넘지 않음',
    Object.entries(all.stats).every(([k, v]) => v <= STAT_CAPS[k]));
  eq('캡 미달 시 cappedStats 비어 있음', basic.cappedStats, []);

  // --- 6. 반례: 오염 입력 → TypeError 없이 빈 결과 ---
  const polluted = [null, undefined, 'fire', 42, true, {}, { tags: 'fire' },
    { equipped: 'fire' }, [null, 42, true, [], {}], NaN];
  for (const bad of polluted) {
    let result = null;
    let threw = false;
    try { result = computeSynergies(bad); } catch { threw = true; }
    check(`오염 입력 무예외: ${String(bad)}`, !threw);
    check(`오염 입력 빈 결과: ${String(bad)}`,
      result !== null && result.active.length === 0
      && Object.values(result.stats).every((v) => v === 0));
  }
  eq('미지 id 조회는 null', getSynergyById('no_such_synergy'), null);
  eq('오염 id 조회는 null', getSynergyById(42), null);
  eq('미지 id hasSynergy false', hasSynergy(['fire', 'lifesteal'], 'nope'), false);
  eq('미지 id missingTags', missingTags(['fire'], 'nope'),
    { id: null, active: false, missing: [] });

  // --- 7. 아이템 객체 입력 형태 ---
  eq('아이템 배열 입력',
    computeSynergies([{ tags: ['fire'] }, { tags: ['lifesteal', 'plasma'] }]).active,
    ['ember_vampire']);
  eq('{tags} 객체 입력', computeSynergies({ tags: ['lightning', 'crit'] }).active,
    ['storm_executioner']);
  eq('{equipped} 객체 입력',
    computeSynergies({ equipped: [{ tags: ['frost'] }, { tag: 'shield' }] }).active,
    ['frozen_shield']);
  eq('computeBonusStats 축약형 일치',
    computeBonusStats(['fire', 'lifesteal']), basic.stats);

  // --- 8. 결정론 + 입력 무변경 + 반환값 격리 ---
  const input = ['lifesteal', 'fire', 'crit', 'lightning'];
  const snapshot = JSON.stringify(input);
  const first = computeSynergies(input);
  const second = computeSynergies(input);
  eq('같은 입력 같은 출력(결정론)', second, first);
  eq('입력 순서 바꿔도 같은 활성/스탯',
    computeSynergies([...input].reverse()).active, first.active);
  eq('입력 무변경', JSON.stringify(input), snapshot);
  const frozenInput = Object.freeze(['fire', 'lifesteal']);
  eq('얼린 입력도 처리 가능', computeSynergies(frozenInput).active, ['ember_vampire']);
  const itemInput = [{ tags: ['fire', 'lifesteal'] }];
  const itemSnapshot = JSON.stringify(itemInput);
  computeSynergies(itemInput);
  eq('아이템 입력 무변경', JSON.stringify(itemInput), itemSnapshot);
  const leaked = getActiveSynergies(['fire', 'lifesteal']);
  leaked[0].bonus.lifestealPct = 999;
  leaked[0].requires.push('crit');
  eq('반환값 변조가 원본에 영향 없음',
    computeSynergies(['fire', 'lifesteal']).stats.lifestealPct, 4);
  eq('원본 데이터 동결', Object.isFrozen(SYNERGIES) && Object.isFrozen(SYNERGIES[0]), true);

  // --- 9. 통합: equipped + items(가방) 동시 입력 → 장착 슬롯만 반영 ---
  // 닷 보완 반례: 캐릭터 객체를 통째로 넘기면 미장착품(가방) 태그까지
  // 합산돼 시너지가 발동하던 문제. 가방 장비로는 발동하면 안 된다.
  const bagOnly = {
    equipped: [{ id: 'sword', tags: ['fire'] }],
    items: [{ id: 'bag_ring', tags: ['lifesteal'] }],
  };
  const bagResult = computeSynergies(bagOnly);
  eq('가방 태그로는 미발동(equipped+items)', bagResult.active, []);
  eq('가방 태그는 수집 자체가 안 됨', bagResult.tags, ['fire']);
  eq('가방 태그 보너스 없음', bagResult.stats.lifestealPct, 0);
  check('hasSynergy 도 가방 미반영', !hasSynergy(bagOnly, 'ember_vampire'));
  eq('missingTags 도 가방 미반영', missingTags(bagOnly, 'ember_vampire'),
    { id: 'ember_vampire', active: false, missing: ['lifesteal'] });
  eq('getActiveSynergies 도 가방 미반영', getActiveSynergies(bagOnly), []);
  eq('computeBonusStats 도 가방 미반영',
    computeBonusStats(bagOnly), computeSynergies(['fire']).stats);

  // 장착으로 발동한 시너지는 유지되고, 가방이 만드는 추가 시너지만 차단
  const mixed = {
    equipped: [{ tags: ['fire'] }, { tag: 'lifesteal' }],
    items: [{ tags: ['lightning', 'crit', 'frost'] }],
  };
  const mixedResult = computeSynergies(mixed);
  eq('장착 시너지만 발동, 가방 시너지 차단', mixedResult.active, ['ember_vampire']);
  eq('가방 합산 없는 스탯 = 장착만 계산한 스탯', mixedResult.stats, basic.stats);
  eq('normalizeTags 도 장착만', normalizeTags(mixed).tags, ['fire', 'lifesteal']);

  // 경계: 장착이 비었거나 items 단독이면 가방만으로 발동 금지
  eq('equipped 비고 가방만 있으면 미발동',
    computeSynergies({ equipped: [], items: [{ tags: ['fire', 'lifesteal'] }] }).active, []);
  eq('items 단독 입력은 가방으로 보고 미발동',
    computeSynergies({ items: [{ tags: ['fire', 'lifesteal'] }] }).active, []);
  // equipped 와 함께 온 tags/tag 도 합산 금지 (장착 슬롯이 기준)
  eq('equipped+tags 동시 입력도 장착만',
    computeSynergies({ equipped: [{ tags: ['fire'] }], tags: ['lifesteal'] }).active, []);
  eq('equipped 오염 시 tags/items 로 폴백 금지',
    computeSynergies({
      equipped: 'fire',
      tags: ['fire', 'lifesteal'],
      items: [{ tags: ['fire', 'lifesteal'] }],
    }).active, []);
  // 캐릭터 객체 입력 무변경
  const mixedSnapshot = JSON.stringify(mixed);
  computeSynergies(mixed);
  eq('캐릭터 객체 입력 무변경', JSON.stringify(mixed), mixedSnapshot);

  return { passed, failed, failures: failures.slice() };
}

const isDirectRun = typeof process !== 'undefined'
  && Array.isArray(process.argv)
  && typeof process.argv[1] === 'string'
  && process.argv[1].endsWith('rpg_codex_synergies_test.js');

if (isDirectRun) {
  const { passed: p, failed: f, failures: fs } = runCodexSynergiesTests();
  for (const name of fs) console.error(`FAIL: ${name}`);
  console.log(`rpg_codex_synergies_test: ${p} passed, ${f} failed`);
  if (f > 0) process.exit(1);
}

export default runCodexSynergiesTests;
