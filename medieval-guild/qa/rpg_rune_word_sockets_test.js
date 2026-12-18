// I 모듈 룬워드 소켓 반례 테스트 — node medieval-guild/qa/rpg_rune_word_sockets_test.js
import {
  SOURCE, RUNES, RUNE_WORDS, RUNE_WORD_BY_ID,
  validateInsertion, evaluateRuneword, computeRunewordBonuses, computeEquipmentStats,
  createState, insertRunes, resetSockets, serializeState, deserializeState, drawRoll,
  formatSilverDisplay,
} from '../src/rpg/rune_word_sockets.js';

let pass = 0, fail = 0;
const check = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL:', name); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const sword = (over = {}) => ({
  id: 'sword1', part: 'weapon', rarity: 'normal', socketCount: 3,
  baseStats: { atk: 20 }, mods: [{ source: 'orb_crafting', stat: 'atk', value: 3 }], ...over,
});
const mkState = (over = {}) => createState({
  inventory: { runes: { ember: 2, storm: 1, iron: 2, frost: 1, tide: 1, shadow: 1, venom: 1, blood: 1 }, silver: 100.75 },
  equipment: { sword1: sword() },
  ...over,
}).state;

// ── 카탈로그 ──────────────────────────────────────────────────
check('룬워드 12종 이상', RUNE_WORDS.length >= 12);
check('소켓 수 전부 2~4', RUNE_WORDS.every(w => w.sockets >= 2 && w.sockets <= 4 && w.runes.length === w.sockets));
check('부위 전부 무기/갑옷/방패/투구', RUNE_WORDS.every(w => ['weapon', 'armor', 'shield', 'helm'].includes(w.part)));
check('부위 4종 모두 존재', new Set(RUNE_WORDS.map(w => w.part)).size === 4);
check('룬워드 id 유일', new Set(RUNE_WORDS.map(w => w.id)).size === RUNE_WORDS.length);
check('오라 id 유일', new Set(RUNE_WORDS.map(w => w.aura.id)).size === RUNE_WORDS.length);
check('스킬 id 유일', new Set(RUNE_WORDS.map(w => w.skill.id)).size === RUNE_WORDS.length);
check('모든 룬워드 룬이 실재', RUNE_WORDS.every(w => w.runes.every(r => RUNES.some(x => x.id === r))));
check('같은 부위+같은 순서 중복 없음',
  new Set(RUNE_WORDS.map(w => w.part + ':' + w.runes.join(','))).size === RUNE_WORDS.length);

// ── 정상 활성화 ───────────────────────────────────────────────
{
  const st = mkState();
  const before = JSON.stringify(st);
  const r = insertRunes(st, { txId: 'tx1', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  check('정상 삽입 성공', r.ok && r.runewordId === 'stormforge');
  check('입력 state 무변경', JSON.stringify(st) === before);
  check('룬 차감', r.state.inventory.runes.ember === 1 && r.state.inventory.runes.storm === 0 && r.state.inventory.runes.iron === 1);
  check('출처 태그 기록', r.state.equipment.sword1.runeWord.source === SOURCE);
  const ev = evaluateRuneword(r.state.equipment.sword1);
  check('활성 판정', ev.active && ev.runeword.id === 'stormforge');
  const stats = computeEquipmentStats(r.state.equipment.sword1);
  check('스탯 = 기본+오브mod+룬워드', stats.ok && stats.stats.atk > 23 && stats.aura && stats.skill);
  check('오라/스킬 출처 태그', stats.aura.source === SOURCE && stats.skill.source === SOURCE);
}
// 한국어 부위 별칭
check('한국어 부위 별칭', validateInsertion(sword({ part: '무기' }), ['ember', 'storm', 'iron']).ok);

// ── 순서 뒤바뀜 ───────────────────────────────────────────────
{
  const st = mkState();
  const r = insertRunes(st, { txId: 'tx-ord', equipId: 'sword1', runeIds: ['storm', 'ember', 'iron'] });
  check('순서 뒤바뀜 거부', !r.ok && r.reason === 'order_mismatch');
  check('순서 실패 시 원본 참조 반환·무차감', r.state === st && st.inventory.runes.ember === 2);
  const ev = evaluateRuneword(sword({ socketed: ['iron', 'storm', 'ember'] }));
  check('뒤바뀐 순서 비활성', !ev.active && ev.reason === 'order_mismatch');
}
// ── 소켓 초과/부족/범위 밖 ────────────────────────────────────
check('소켓 초과 거부', validateInsertion(sword(), ['ember', 'storm', 'iron', 'ash']).reason === 'socket_overflow');
check('소켓 부족(미완성) 거부', validateInsertion(sword(), ['ember', 'storm']).reason === 'incomplete_sockets');
check('소켓 5개 장비 거부', validateInsertion(sword({ socketCount: 5 }),
  ['ember', 'storm', 'iron', 'ash', 'blood']).reason === 'socket_count_out_of_range');
check('소켓 1개 장비 거부', validateInsertion(sword({ socketCount: 1 }), ['ember']).reason === 'socket_count_out_of_range');
check('박힌 룬이 소켓보다 많으면 비활성',
  evaluateRuneword(sword({ socketed: ['ember', 'storm', 'iron', 'ash'] })).reason === 'socket_overflow');
check('부분 삽입 비활성', evaluateRuneword(sword({ socketed: ['ember', 'storm'] })).reason === 'incomplete_sockets');
check('빈 소켓 비활성', evaluateRuneword(sword()).reason === 'empty_sockets');
// 소켓 수가 룬워드와 다르면(순서 맞아도) 비활성: 2소켓 룬워드를 3소켓 무기에
check('소켓 수 불일치 비활성',
  !evaluateRuneword(sword({ socketed: ['ember', 'iron', 'storm'] })).active);

// ── 부위 불일치 ───────────────────────────────────────────────
{
  // ember+iron은 무기 룬워드. 갑옷(2소켓)에 넣으면 부위 불일치.
  const armor = { id: 'a1', part: 'armor', rarity: 'normal', socketCount: 2, baseStats: { def: 10 } };
  const v = validateInsertion(armor, ['ember', 'iron']);
  check('부위 불일치 거부', !v.ok && v.reason === 'part_mismatch');
  check('부위 불일치 비활성', evaluateRuneword({ ...armor, socketed: ['ember', 'iron'] }).reason === 'part_mismatch');
}
// ── 매직/유니크 등 등급 차단 ──────────────────────────────────
for (const rarity of ['magic', 'unique', 'rare', 'set', 'legendary']) {
  check(`${rarity} 장비 삽입 차단`,
    validateInsertion(sword({ rarity }), ['ember', 'storm', 'iron']).reason === 'rarity_blocked');
  check(`${rarity} 장비 비활성`,
    evaluateRuneword(sword({ rarity, socketed: ['ember', 'storm', 'iron'] })).reason === 'rarity_blocked');
}
check('superior 허용', validateInsertion(sword({ rarity: 'superior' }), ['ember', 'storm', 'iron']).ok);

// ── 삽입 실패 무차감 (룬 부족/미지 룬/장비 없음) ──────────────
{
  const st = mkState();
  st.inventory.runes.storm = 0;
  const snap = JSON.stringify(st);
  const r = insertRunes(st, { txId: 'tx-short', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  check('룬 부족 거부', !r.ok && r.reason === 'insufficient_runes');
  check('룬 부족 시 무차감·무변경', r.state === st && JSON.stringify(st) === snap);
  check('미지 룬 거부', insertRunes(mkState(), { txId: 't', equipId: 'sword1', runeIds: ['ember', 'storm', 'nope'] }).reason === 'unknown_rune');
  check('없는 장비 거부', insertRunes(mkState(), { txId: 't', equipId: 'ghost', runeIds: ['ember', 'storm', 'iron'] }).reason === 'equipment_not_found');
  // 같은 룬 2개 필요한데 1개만 있는 경우(중복 카운트)
  const st2 = createState({
    inventory: { runes: { iron: 1, stone: 1, thorn: 1, gold: 1 }, silver: 0 },
    equipment: { sh: { id: 'sh', part: 'shield', rarity: 'normal', socketCount: 4, baseStats: {} } },
  }).state;
  check('정상 4소켓 삽입', insertRunes(
    createState({ inventory: { runes: { iron: 1, stone: 1, thorn: 1, gold: 1 }, silver: 0 },
      equipment: { sh: { id: 'sh', part: 'shield', rarity: 'normal', socketCount: 4, baseStats: {} } } }).state,
    { txId: 'tx4', equipId: 'sh', runeIds: ['iron', 'stone', 'thorn', 'gold'] }).ok);
  void st2;
}

// ── 중복 적용 차단 ────────────────────────────────────────────
{
  const st = mkState();
  const r1 = insertRunes(st, { txId: 'tx-a', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  const r2 = insertRunes(r1.state, { txId: 'tx-b', equipId: 'sword1', runeIds: ['shadow', 'venom', 'blood'] });
  check('이미 박힌 장비 재삽입 차단', !r2.ok && r2.reason === 'already_socketed' && r2.state === r1.state);
  // 출처 태그만 남은 장비(오브 시스템이 복사한 경우 등)도 차단
  const tagged = sword({ mods: [{ source: SOURCE, stat: 'atk', value: 99 }] });
  check('출처 태그 잔존 장비 삽입 차단', validateInsertion(tagged, ['ember', 'storm', 'iron']).reason === 'duplicate_source');
  check('장비 mods 내 출처 중복 합산 차단', computeEquipmentStats(
    sword({ socketed: ['ember', 'storm', 'iron'], mods: [{ source: SOURCE, stat: 'atk', value: 99 }] })).reason === 'duplicate_source');
  check('외부 mods 출처 중복 병합 차단', computeEquipmentStats(r1.state.equipment.sword1,
    [{ source: SOURCE, stat: 'atk', value: 5 }]).reason === 'duplicate_source');
  check('외부 mods 동일 출처+id 중복 차단', computeEquipmentStats(sword(), [
    { source: 'orb_crafting', id: 'm1', stat: 'atk', value: 1 },
    { source: 'orb_crafting', id: 'm1', stat: 'atk', value: 1 },
  ]).reason === 'duplicate_source');
  check('타 출처 mods는 정상 합산', computeEquipmentStats(sword(),
    [{ source: 'set_bonus', id: 's1', stat: 'hp', value: 10 }]).stats.hp === 10);
}

// ── 초기화 원복 + 재요청 이중 반환 차단 ──────────────────────
{
  const st = mkState();
  const baseStats = computeEquipmentStats(st.equipment.sword1).stats;
  const r1 = insertRunes(st, { txId: 'tx-in', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: 12.5 });
  check('삽입 수수료 소수 은화 보존', r1.state.inventory.silver === 88.25);
  const r2 = resetSockets(r1.state, { txId: 'tx-out', equipId: 'sword1', feeSilver: 0.25 });
  check('초기화 성공·룬 반환', r2.ok && eq(r2.returnedRunes, ['ember', 'storm', 'iron'])
    && r2.state.inventory.runes.ember === 2 && r2.state.inventory.runes.storm === 1);
  check('초기화 수수료 소수 보존', r2.state.inventory.silver === 88);
  check('초기화 후 스탯 원복', eq(computeEquipmentStats(r2.state.equipment.sword1).stats, baseStats));
  check('초기화 후 비활성·태그 제거', !evaluateRuneword(r2.state.equipment.sword1).active
    && r2.state.equipment.sword1.runeWord === undefined);
  check('초기화 입력 무변경', r1.state.equipment.sword1.socketed.length === 3);
  // 같은 txId 재요청: 멱등, 두 번 반환 없음
  const r3 = resetSockets(r2.state, { txId: 'tx-out', equipId: 'sword1', feeSilver: 0.25 });
  check('초기화 재요청 멱등', r3.ok && r3.idempotent && r3.state === r2.state
    && r3.state.inventory.runes.ember === 2);
  // 새 txId로 빈 장비 초기화: 거부, 반환 없음
  const r4 = resetSockets(r2.state, { txId: 'tx-out-2', equipId: 'sword1' });
  check('빈 장비 초기화 거부', !r4.ok && r4.reason === 'nothing_to_reset' && r4.state === r2.state);
  // 삽입 txId 재사용(같은 내용): 멱등, 이중 차감 없음
  const r5 = insertRunes(r1.state, { txId: 'tx-in', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: 12.5 });
  check('삽입 재요청 멱등·이중 차감 없음', r5.ok && r5.idempotent && r5.state === r1.state);
  // 같은 txId 다른 내용: 충돌 거부
  check('txId 충돌 거부', insertRunes(r1.state,
    { txId: 'tx-in', equipId: 'sword1', runeIds: ['shadow', 'venom', 'blood'], feeSilver: 12.5 }).reason === 'tx_conflict');
  check('삽입 txId를 초기화에 재사용 시 충돌',
    resetSockets(r1.state, { txId: 'tx-in', equipId: 'sword1' }).reason === 'tx_conflict');
  // 은화 부족 시 초기화 거부·룬 반환 없음
  const poor = resetSockets(r1.state, { txId: 'tx-poor', equipId: 'sword1', feeSilver: 9999 });
  check('은화 부족 초기화 거부·무변경', !poor.ok && poor.reason === 'insufficient_silver' && poor.state === r1.state);
}

// ── 저장·재로드 멱등 ──────────────────────────────────────────
{
  const st = mkState();
  const r1 = insertRunes(st, { txId: 'tx-save', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  const ser = serializeState(r1.state);
  check('직렬화 성공', ser.ok && typeof ser.json === 'string');
  const de = deserializeState(ser.json);
  check('재로드 성공·동일 상태', de.ok && eq(de.state, r1.state));
  const replay = insertRunes(de.state, { txId: 'tx-save', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  check('재로드 후 삽입 재요청 멱등', replay.ok && replay.idempotent && replay.state === de.state);
  const out = resetSockets(de.state, { txId: 'tx-save-out', equipId: 'sword1' });
  const de2 = deserializeState(serializeState(out.state).json);
  const replayOut = resetSockets(de2.state, { txId: 'tx-save-out', equipId: 'sword1' });
  check('재로드 후 초기화 재요청 이중 반환 없음', replayOut.ok && replayOut.idempotent
    && replayOut.state.inventory.runes.ember === 2);
  check('깨진 JSON 거부', !deserializeState('{oops').ok);
  check('오염 JSON 거부', !deserializeState('{"__proto__":{"x":1}}').ok);
  check('{} 오염 안 됨', ({}).x === undefined);
}

// ── RNG 양쪽 호환·비정상 무변경 거부 ─────────────────────────
{
  const st = mkState();
  const a = insertRunes(st, { txId: 'rng-fn', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], rng: () => 0.25 });
  check('RNG 함수형', a.ok && a.roll === 0.25);
  const b = insertRunes(st, { txId: 'rng-obj', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], rng: { next: () => 0.75 } });
  check('RNG {next()}형', b.ok && b.roll === 0.75);
  check('roll 높을수록 스탯 큼', b.bonuses.stats.atk > a.bonuses.stats.atk);
  for (const [name, rng] of [['NaN', () => NaN], ['1 이상', () => 1], ['음수', () => -0.1],
    ['문자열', () => '0.5'], ['예외', () => { throw new Error('x'); }], ['형식 오류', 42], ['next 없음', {}]]) {
    const r = insertRunes(st, { txId: 'rng-bad', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], rng });
    check(`비정상 RNG(${name}) 무변경 거부`, !r.ok && r.reason === 'invalid_rng' && r.state === st);
  }
  check('drawRoll 정상', drawRoll(() => 0) === 0 && drawRoll({ next: () => 0.5 }) === 0.5);
  check('drawRoll 비정상 null', drawRoll(() => Infinity) === null && drawRoll(null) === null);
  // 실패 검증이 RNG보다 먼저: 순서 틀리면 RNG 소비 없음
  let consumed = 0;
  insertRunes(st, { txId: 'rng-noconsume', equipId: 'sword1', runeIds: ['storm', 'ember', 'iron'],
    rng: () => { consumed++; return 0.5; } });
  check('검증 실패 시 RNG 미소비', consumed === 0);
}

// ── 가변 스탯 순수 함수 ───────────────────────────────────────
{
  const lo = computeRunewordBonuses('stormforge', { roll: 0, level: 1 });
  const hi = computeRunewordBonuses('stormforge', { roll: 0.999, level: 1 });
  check('roll 범위 내 스탯', lo.stats.atk === 16 && hi.stats.atk > 25 && hi.stats.atk <= 26);
  const lv = computeRunewordBonuses('stormforge', { roll: 0, level: 50 });
  check('레벨 스케일', lv.stats.atk > lo.stats.atk && lv.aura.power > lo.aura.power && lv.skill.power > lo.skill.power);
  check('비율 스탯 레벨 무스케일', lv.stats.attackSpeedPct === lo.stats.attackSpeedPct);
  check('결정적(같은 입력 같은 출력)', eq(computeRunewordBonuses('stormforge', { roll: 0.3, level: 7 }),
    computeRunewordBonuses('stormforge', { roll: 0.3, level: 7 })));
  for (const w of RUNE_WORDS) {
    const b = computeRunewordBonuses(w.id, { roll: 0.5, level: 10 });
    check(`${w.id} 고유 오라/스킬 산출`, b.ok && b.aura.id === w.aura.id && b.skill.id === w.skill.id
      && Object.keys(b.stats).length >= 2);
  }
  check('미지 룬워드 거부', !computeRunewordBonuses('nope').ok);
  check('roll NaN 거부', computeRunewordBonuses('stormforge', { roll: NaN }).reason === 'invalid_roll');
  check('roll 1 거부', computeRunewordBonuses('stormforge', { roll: 1 }).reason === 'invalid_roll');
  check('level NaN 거부', computeRunewordBonuses('stormforge', { level: NaN }).reason === 'invalid_level');
  check('위조 룬워드 객체 거부', !computeRunewordBonuses({ id: 'stormforge', stats: {} }).ok);
  void RUNE_WORD_BY_ID;
}

// ── 오염/NaN 입력 무예외 거부 ─────────────────────────────────
{
  const st = mkState();
  const polluted = JSON.parse('{"txId":"t","equipId":"sword1","runeIds":["ember","storm","iron"],"__proto__":{"x":1}}');
  let threw = false, r;
  try { r = insertRunes(st, polluted); } catch { threw = true; }
  check('오염 요청 무예외 처리', !threw && ({}).x === undefined);
  void r;
  const badState = mkState(); badState.inventory.silver = NaN;
  check('NaN 은화 state 거부', insertRunes(badState,
    { txId: 't', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] }).reason === 'invalid_silver');
  const nanEq = sword({ baseStats: { atk: NaN } });
  check('NaN 기본 스탯 거부', validateInsertion(nanEq, ['ember', 'storm', 'iron']).reason === 'invalid_base_stats');
  check('null 장비 무예외', !evaluateRuneword(null).active && !validateInsertion(null, []).ok);
  check('null state 무예외', !insertRunes(null, { txId: 't', equipId: 's', runeIds: [] }).ok);
  check('null 요청 무예외', !insertRunes(st, null).ok && !resetSockets(st, null).ok);
  const cyclic = { id: 'c', part: 'weapon', rarity: 'normal', socketCount: 3 };
  cyclic.self = cyclic;
  check('순환 참조 무예외 거부', !validateInsertion(cyclic, ['ember', 'storm', 'iron']).ok);
  check('createState 오염 거부', !createState(JSON.parse('{"__proto__":{"x":1}}')).ok);
  check('createState NaN 은화 거부', !createState({ inventory: { runes: {}, silver: NaN } }).ok);
  check('createState 음수 룬 거부', !createState({ inventory: { runes: { ember: -1 } } }).ok);
  check('createState 소수 룬 거부', !createState({ inventory: { runes: { ember: 1.5 } } }).ok);
  check('수수료 NaN 거부', insertRunes(st,
    { txId: 't', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: NaN }).reason === 'invalid_fee');
  check('수수료 음수 거부', resetSockets(st,
    { txId: 't', equipId: 'sword1', feeSilver: -5 }).reason === 'invalid_fee');
}

// ── 장비 배열 형태 state ──────────────────────────────────────
{
  const created = createState({
    inventory: { runes: { ember: 1, iron: 1 }, silver: 10.5 },
    equipment: [{ id: 'w2', part: 'weapon', rarity: 'normal', socketCount: 2, baseStats: { atk: 5 } }],
  });
  check('배열 장비 정규화', created.ok && created.state.equipment.w2.id === 'w2');
  const r = insertRunes(created.state, { txId: 'tx-arr', equipId: 'w2', runeIds: ['ember', 'iron'] });
  check('2소켓 룬워드 활성화', r.ok && r.runewordId === 'emberbrand');
  check('원장 기록', r.state.ledger.entries.length === 1 && r.state.ledger.processed['tx-arr'].type === 'insert');
}

// ── 은화 잔액 보존 (닷 반례: 무료 작업에서 round6로 잔액이 바뀌면 안 됨) ──
{
  const mkRich = () => createState({
    inventory: { runes: { ember: 1, storm: 1, iron: 1 }, silver: 287.2089609 },
    equipment: { sword1: sword() },
  }).state;
  check('createState 은화 무반올림 보존', mkRich().inventory.silver === 287.2089609);
  // 무료 삽입(수수료 미지정): 287.2089609 → 287.208961 로 바뀌면 실패
  const freeIn = insertRunes(mkRich(), { txId: 'tx-free-in', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'] });
  check('무료 삽입 잔액 그대로', freeIn.ok && freeIn.state.inventory.silver === 287.2089609);
  // 무료 삽입(수수료 0 명시)
  const freeIn0 = insertRunes(mkRich(), { txId: 'tx-free-in0', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: 0 });
  check('무료(0) 삽입 잔액 그대로', freeIn0.ok && freeIn0.state.inventory.silver === 287.2089609);
  // 무료 초기화: 잔액 그대로
  const freeOut = resetSockets(freeIn.state, { txId: 'tx-free-out', equipId: 'sword1' });
  check('무료 초기화 잔액 그대로', freeOut.ok && freeOut.state.inventory.silver === 287.2089609);
  const freeOut0 = resetSockets(freeIn0.state, { txId: 'tx-free-out0', equipId: 'sword1', feeSilver: 0 });
  check('무료(0) 초기화 잔액 그대로', freeOut0.ok && freeOut0.state.inventory.silver === 287.2089609);
  // 유료 삽입: 소수 자릿수 완전 보존 (287.2089609 - 12.5 = 274.7089609)
  const paidIn = insertRunes(mkRich(), { txId: 'tx-paid-in', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: 12.5 });
  check('유료 삽입 소수 완전 보존', paidIn.ok && paidIn.state.inventory.silver === 274.7089609);
  // 유료 초기화: 274.7089609 - 7 = 267.7089609
  const paidOut = resetSockets(paidIn.state, { txId: 'tx-paid-out', equipId: 'sword1', feeSilver: 7 });
  check('유료 초기화 소수 완전 보존', paidOut.ok && paidOut.state.inventory.silver === 267.7089609);
  // 아주 작은 수수료도 정확히 차감 (287.2089609 - 0.0000001 = 287.2089608)
  const tinyIn = insertRunes(mkRich(), { txId: 'tx-tiny-in', equipId: 'sword1', runeIds: ['ember', 'storm', 'iron'], feeSilver: 0.0000001 });
  check('미세 수수료 정확 차감', tinyIn.ok && tinyIn.state.inventory.silver === 287.2089608);
  // 저장·재로드에서도 잔액 보존
  const de = deserializeState(serializeState(freeIn.state).json);
  check('직렬화 왕복 잔액 보존', de.ok && de.state.inventory.silver === 287.2089609);
  // 표시는 표시 전용: 잔액을 바꾸지 않는다
  check('표시 전용 포맷', formatSilverDisplay(287.2089609) === '287.21'
    && freeIn.state.inventory.silver === 287.2089609);
}

console.log(`\nrune_word_sockets: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
