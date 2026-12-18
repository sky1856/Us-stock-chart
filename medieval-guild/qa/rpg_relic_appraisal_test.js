// relic_appraisal.js 단위 테스트 (MUSE, 블록18) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_relic_appraisal_test.js
import {
  APPRAISAL_SILVER_COST, CURSE_CHANCE, RELIC_GRADES, BLESSING_OPTIONS,
  CURSE_OPTIONS, quoteAppraisal, isAppraised, settleAppraisal,
  validateRelicAppraisalData,
} from '../src/rpg/relic_appraisal.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 결정론 rng: 값 배열을 순서대로, 소진 시 마지막 값 반복. 추첨 횟수 기록.
function seqRng(values) {
  let i = 0;
  const rng = () => values[Math.min(i++, values.length - 1)];
  rng.draws = () => i;
  return rng;
}
function seqEngineRng(values) {
  let i = 0;
  return { draws: () => i, next() { return values[Math.min(i++, values.length - 1)]; } };
}
function baseState(over = {}) {
  return {
    silver: 500,
    appraisalScrolls: 0,
    relics: [{ id: 'relic_1', identified: false, name: '낡은 성배' }],
    appraisals: {},
    other: { keep: true },
    ...over,
  };
}
// 등급 common(0) + 축복(0.9) + 공격(0) 고정 추첨
const BLESS = [0, 0.9, 0];
// 등급 common(0) + 저주(0) + 첫 저주(0)
const CURSE = [0, 0, 0];

// 데이터 무결성
check('data valid', validateRelicAppraisalData().length === 0);
check('grade weights 100', RELIC_GRADES.reduce((s, g) => s + g.weight, 0) === 100);
check('blessing stats attack/drop/cooldown',
  eq(BLESSING_OPTIONS.map((b) => b.stat), ['attack', 'drop', 'cooldown']));
check('curse chance in (0,1)', CURSE_CHANCE > 0 && CURSE_CHANCE < 1);

// 스크롤 우선: 스크롤+은화 둘 다 있어도 스크롤만 차감
{
  const s = baseState({ appraisalScrolls: 2, silver: 500 });
  const r = settleAppraisal(s, { processingId: 'p1', relicId: 'relic_1' }, seqRng(BLESS));
  check('scroll priority ok', r.ok && r.cost.type === 'scroll');
  check('scroll priority deduct scroll only',
    r.state.appraisalScrolls === 1 && r.state.silver === 500);
  check('input state unmutated', s.appraisalScrolls === 2 && !s.relics[0].identified
    && eq(s.appraisals, {}));
  check('relic identified with grade/blessing',
    r.state.relics[0].identified === true && r.state.relics[0].grade === 'common'
    && r.state.relics[0].blessing.stat === 'attack' && r.state.relics[0].curse === null);
  check('relic other fields kept', r.state.relics[0].name === '낡은 성배');
  check('state other fields kept', r.state.other.keep === true);
  check('ledger record atomic (cost+result+id)',
    r.state.appraisals.p1.processingId === 'p1'
    && r.state.appraisals.p1.relicId === 'relic_1'
    && eq(r.state.appraisals.p1.cost, r.cost)
    && eq(r.state.appraisals.p1.result, r.result));
  check('isAppraised', isAppraised(r.state, 'relic_1') && !isAppraised(s, 'relic_1'));
}

// 스크롤 있고 은화 부족해도 스크롤로 성공
{
  const r = settleAppraisal(baseState({ appraisalScrolls: 1, silver: 0 }),
    { processingId: 'p2', relicId: 'relic_1' }, seqRng(BLESS));
  check('scroll covers silver shortage', r.ok && r.state.appraisalScrolls === 0 && r.state.silver === 0);
}

// 은화 경로: 스크롤 0, 정확히 비용만큼 있으면 성공해 0이 됨
{
  const r = settleAppraisal(baseState({ silver: APPRAISAL_SILVER_COST }),
    { processingId: 'p3', relicId: 'relic_1' }, seqRng(BLESS));
  check('silver exact cost ok', r.ok && r.cost.type === 'silver' && r.state.silver === 0);
}

// 부족 실패 무변경: 스크롤 0 + 은화 비용-1 -> state 동일 참조, 추첨 0, 원장 없음
{
  const s = baseState({ silver: APPRAISAL_SILVER_COST - 1 });
  const rng = seqRng(BLESS);
  const r = settleAppraisal(s, { processingId: 'p4', relicId: 'relic_1' }, rng);
  check('insufficient fails', !r.ok && r.reason === 'insufficient_funds');
  check('insufficient no change (same ref)', r.state === s);
  check('insufficient zero cost', eq(r.cost, { type: null, scrolls: 0, silver: 0 }));
  check('insufficient no rng draw', rng.draws() === 0);
  // 실패는 처리ID를 소모하지 않음: 은화를 채운 뒤 같은 ID로 재시도 성공
  const topped = { ...s, silver: APPRAISAL_SILVER_COST };
  const retry = settleAppraisal(topped, { processingId: 'p4', relicId: 'relic_1' }, seqRng(BLESS));
  check('insufficient retry same id succeeds', retry.ok && !retry.duplicate);
}

// 동일 유물 이중감정 차단(다른 처리ID): 비용 무차감, 추첨 0, 무변경
{
  const first = settleAppraisal(baseState(), { processingId: 'p5', relicId: 'relic_1' }, seqRng(BLESS));
  const rng = seqRng(CURSE);
  const second = settleAppraisal(first.state, { processingId: 'p6', relicId: 'relic_1' }, rng);
  check('double appraisal blocked', !second.ok && second.reason === 'already_appraised');
  check('double appraisal no deduction/change', second.state === first.state
    && eq(second.cost, { type: null, scrolls: 0, silver: 0 }));
  check('double appraisal no rng draw', rng.draws() === 0);
  // 원장 없이 사전 감정된 유물도 차단
  const pre = baseState({ relics: [{ id: 'relic_1', identified: true, grade: 'rare' }] });
  const r = settleAppraisal(pre, { processingId: 'p7', relicId: 'relic_1' }, seqRng(BLESS));
  check('pre-identified blocked no change', !r.ok && r.reason === 'already_appraised' && r.state === pre);
}

// 멱등 재시도: 같은 처리ID+같은 유물 -> 같은 결과/비용, 재차감·재추첨 없음
{
  const first = settleAppraisal(baseState(), { processingId: 'p8', relicId: 'relic_1' }, seqRng(BLESS));
  const rng = seqRng(CURSE); // 다른 추첨이 나와도 무시돼야 함
  const retry = settleAppraisal(first.state, { processingId: 'p8', relicId: 'relic_1' }, rng);
  check('retry duplicate ok', retry.ok && retry.duplicate === true);
  check('retry same result/cost', eq(retry.result, first.result) && eq(retry.cost, first.cost));
  check('retry no deduction/change', retry.state === first.state);
  check('retry no rng draw', rng.draws() === 0);
}

// 처리ID 충돌: 같은 ID를 다른 유물에 재사용 -> 차단, 무변경, 무차감
{
  const s = baseState({
    relics: [
      { id: 'relic_1', identified: false },
      { id: 'relic_2', identified: false },
    ],
  });
  const first = settleAppraisal(s, { processingId: 'p9', relicId: 'relic_1' }, seqRng(BLESS));
  const rng = seqRng(BLESS);
  const clash = settleAppraisal(first.state, { processingId: 'p9', relicId: 'relic_2' }, rng);
  check('processing id conflict blocked', !clash.ok && clash.reason === 'processing_id_conflict');
  check('conflict no change/draw', clash.state === first.state && rng.draws() === 0);
  check('conflict relic2 still unidentified', !first.state.relics[1].identified);
}

// 부분 저장 복구: 원장은 있는데 유물 반영만 빠짐 -> 추가 차감 없이 완성
{
  const first = settleAppraisal(baseState(), { processingId: 'p10', relicId: 'relic_1' }, seqRng(BLESS));
  const partial = {
    ...first.state,
    relics: [{ id: 'relic_1', identified: false, name: '낡은 성배' }],
  };
  const rng = seqRng(CURSE);
  const healed = settleAppraisal(partial, { processingId: 'p10', relicId: 'relic_1' }, rng);
  check('partial save healed duplicate', healed.ok && healed.duplicate === true);
  check('healed relic identified from ledger',
    healed.state.relics[0].identified === true
    && healed.state.relics[0].grade === first.result.grade
    && eq(healed.state.relics[0].blessing, first.result.blessing));
  check('healed no extra deduction/draw',
    healed.state.silver === first.state.silver && rng.draws() === 0);
}

// 양날 저주 배타: 저주면 blessing=null, 이득+/대가- 동시, 축복과 동시 보유 불가
{
  const r = settleAppraisal(baseState(), { processingId: 'p11', relicId: 'relic_1' }, seqRng(CURSE));
  check('curse result exclusive', r.ok && r.result.blessing === null && r.result.curse !== null);
  check('curse double-edged signs',
    r.result.curse.upside.value > 0 && r.result.curse.downside.value < 0
    && r.result.curse.upside.stat !== r.result.curse.downside.stat);
  check('curse on relic exclusive',
    r.state.relics[0].blessing === null && r.state.relics[0].curse.id === r.result.curse.id);
  // 전 구간 스윕: 어떤 추첨에서도 blessing/curse 동시 존재 없음, 정확히 하나만
  let exclusive = true;
  for (let g = 0; g < 1; g += 0.07) {
    for (let c = 0; c < 1; c += 0.11) {
      for (let o = 0; o < 1; o += 0.13) {
        const x = settleAppraisal(baseState(),
          { processingId: 'sweep', relicId: 'relic_1' }, seqRng([g, c, o]));
        const hasB = x.result.blessing !== null;
        const hasC = x.result.curse !== null;
        if (hasB === hasC) exclusive = false;
        if (hasB && !['attack', 'drop', 'cooldown'].includes(x.result.blessing.stat)) exclusive = false;
      }
    }
  }
  check('blessing xor curse sweep', exclusive);
}

// 등급 경계: 누적 가중치 경계값에서 등급이 갈림 (55/85/97)
{
  const gradeAt = (v) => settleAppraisal(baseState(),
    { processingId: 'g', relicId: 'relic_1' }, seqRng([v, 0.9, 0])).result.grade;
  check('grade common below 55', gradeAt(0.5499) === 'common');
  check('grade rare at 55', gradeAt(0.55) === 'rare');
  check('grade epic at 85', gradeAt(0.85) === 'epic');
  check('grade legendary at 97', gradeAt(0.97) === 'legendary');
  check('grade legendary near 1', gradeAt(0.9999) === 'legendary');
  // 등급이 높을수록 같은 축복 수치 증가
  const atkAt = (v) => settleAppraisal(baseState(),
    { processingId: 'g', relicId: 'relic_1' }, seqRng([v, 0.9, 0])).result.blessing.value;
  check('blessing scales with grade', atkAt(0) < atkAt(0.6) && atkAt(0.6) < atkAt(0.9)
    && atkAt(0.9) < atkAt(0.99));
}

// 축복 옵션 3종 선택 (공격/드롭/쿨감)
{
  const statAt = (o) => settleAppraisal(baseState(),
    { processingId: 'b', relicId: 'relic_1' }, seqRng([0, 0.9, o])).result.blessing.stat;
  check('blessing attack/drop/cooldown',
    statAt(0) === 'attack' && statAt(0.5) === 'drop' && statAt(0.99) === 'cooldown');
}

// RNG 양쪽 형식 동일 결과 + 추첨 정확히 3회
{
  const values = [0.6, 0.9, 0.5];
  const fnRng = seqRng(values);
  const a = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, fnRng);
  const engRng = seqEngineRng(values);
  const b = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, engRng);
  check('rng forms agree', eq(a.result, b.result) && eq(a.cost, b.cost));
  check('rng draws exactly 3 both forms', fnRng.draws() === 3 && engRng.draws() === 3);
  // 무효 rng는 0 취급으로 결정론 유지 (양쪽)
  const c = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, {});
  const d = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, { next: () => NaN });
  const e = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, () => 0);
  check('invalid rng fallback 0', eq(c.result, e.result) && eq(d.result, e.result));
  // 범위 밖 rng 클램프: 1 이상은 최상위, 음수는 최하위
  const hi = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, () => 1);
  const lo = settleAppraisal(baseState(), { processingId: 'r', relicId: 'relic_1' }, () => -5);
  check('rng clamp high legendary', hi.result.grade === 'legendary');
  check('rng clamp low common', lo.result.grade === 'common');
}

// 잘못된 입력 반례: 전부 무변경 실패, 추첨 0
{
  const s = baseState();
  const cases = [
    ['missing processingId', s, { relicId: 'relic_1' }, 'invalid_request'],
    ['empty processingId', s, { processingId: '', relicId: 'relic_1' }, 'invalid_request'],
    ['missing relicId', s, { processingId: 'x' }, 'invalid_request'],
    ['unknown relic', s, { processingId: 'x', relicId: 'nope' }, 'relic_not_found'],
    ['null state', null, { processingId: 'x', relicId: 'relic_1' }, 'invalid_state'],
    ['relics not array', baseState({ relics: {} }), { processingId: 'x', relicId: 'relic_1' }, 'invalid_state'],
    ['silver NaN', baseState({ silver: NaN }), { processingId: 'x', relicId: 'relic_1' }, 'invalid_state'],
    ['scrolls NaN', baseState({ appraisalScrolls: NaN }), { processingId: 'x', relicId: 'relic_1' }, 'invalid_state'],
    ['ledger not object', baseState({ appraisals: [] }), { processingId: 'x', relicId: 'relic_1' }, 'invalid_state'],
    ['duplicate relic id', baseState({
      relics: [{ id: 'relic_1', identified: false }, { id: 'relic_1', identified: false }],
    }), { processingId: 'x', relicId: 'relic_1' }, 'duplicate_relic_id'],
  ];
  for (const [name, state, req, reason] of cases) {
    const rng = seqRng(BLESS);
    const r = settleAppraisal(state, req, rng);
    check(`invalid: ${name}`, !r.ok && r.reason === reason && r.state === state && rng.draws() === 0);
  }
}

// 잔액 경계 반례: 음수/소수 잔액에서 비용만큼만 변함
{
  // 은화 음수 + 스크롤 있음: 스크롤 차감, 은화는 그대로(정규화 이득 없음)
  const r = settleAppraisal(baseState({ silver: -50, appraisalScrolls: 1 }),
    { processingId: 'n1', relicId: 'relic_1' }, seqRng(BLESS));
  check('negative silver untouched on scroll path', r.ok && r.state.silver === -50
    && r.state.appraisalScrolls === 0);
  // 스크롤 0.9장은 없는 것으로 취급 -> 은화 경로
  const r2 = settleAppraisal(baseState({ appraisalScrolls: 0.9, silver: 500 }),
    { processingId: 'n2', relicId: 'relic_1' }, seqRng(BLESS));
  check('fractional scroll not usable', r2.ok && r2.cost.type === 'silver'
    && r2.state.appraisalScrolls === 0.9);
  // 은화 소수 잔액: 정확히 비용만큼만 차감
  const r3 = settleAppraisal(baseState({ silver: APPRAISAL_SILVER_COST + 0.5 }),
    { processingId: 'n3', relicId: 'relic_1' }, seqRng(BLESS));
  check('fractional silver exact deduction', r3.ok && r3.state.silver === 0.5);
}

// 원장 없는 state(appraisals 미존재)에서도 정산되고 원장이 생김
{
  const s = baseState();
  delete s.appraisals;
  const r = settleAppraisal(s, { processingId: 'm1', relicId: 'relic_1' }, seqRng(BLESS));
  check('missing ledger created on success', r.ok && r.state.appraisals.m1.relicId === 'relic_1');
  check('missing ledger input unmutated', !('appraisals' in s));
}

// quoteAppraisal: 무변경 견적, 스크롤 우선 표시, 부족/감정완료 구분
{
  const s = baseState({ appraisalScrolls: 1 });
  const q = quoteAppraisal(s, 'relic_1');
  check('quote scroll first', q.ok && q.cost.type === 'scroll');
  check('quote no mutation', s.appraisalScrolls === 1 && !s.relics[0].identified);
  check('quote silver', quoteAppraisal(baseState(), 'relic_1').cost.type === 'silver');
  check('quote insufficient', quoteAppraisal(
    baseState({ silver: 0 }), 'relic_1').reason === 'insufficient_funds');
  check('quote already appraised', quoteAppraisal(
    baseState({ relics: [{ id: 'relic_1', identified: true }] }), 'relic_1',
  ).reason === 'already_appraised');
  check('quote unknown relic', quoteAppraisal(s, 'nope').reason === 'relic_not_found');
}

// 반환 결과 변형이 원장/유물에 새지 않음 (복사본 분리)
{
  const r = settleAppraisal(baseState(), { processingId: 'c1', relicId: 'relic_1' }, seqRng(BLESS));
  r.result.blessing.value = 9999;
  r.cost.silver = 9999;
  check('returned copies isolated from ledger',
    r.state.appraisals.c1.result.blessing.value !== 9999
    && r.state.appraisals.c1.cost.silver !== 9999
    && r.state.relics[0].blessing.value !== 9999);
}

console.log(`rpg_relic_appraisal_test: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
