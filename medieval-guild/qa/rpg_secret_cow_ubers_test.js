// secret_cow_ubers.js 단위 테스트 (MUSE, J 모듈) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/rpg_secret_cow_ubers_test.js
import {
  SECRET_RELIC_IDS, UBER_KEY_IDS, UBER_BOSSES,
  CHARM_SKILL_CAP, CHARM_RESIST_CAP,
  getUberBoss, drawRng, createSecretCowState, normalizeSecretCowState,
  serializeSecretCowState, deserializeSecretCowState,
  unlockSecretCow, unlockUberTrial, canUnlockSecretCow, canUnlockUberTrial,
  rollCharm, recordUberKill, charmPassiveBonus, applyCharmPassives,
} from '../src/rpg/secret_cow_ubers.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (v) => JSON.parse(JSON.stringify(v));
const seqRng = (values) => { let i = 0; return () => values[i++]; };

const fullInventory = () => Object.fromEntries(
  [...SECRET_RELIC_IDS, ...UBER_KEY_IDS].map((id) => [id, 2]),
);
const fresh = () => createSecretCowState({ silver: 123.45, inventory: fullInventory() });

// 데이터 무결성
check('relics 3 unique', SECRET_RELIC_IDS.length === 3 && new Set(SECRET_RELIC_IDS).size === 3);
check('uber keys 3 unique', UBER_KEY_IDS.length === 3 && new Set(UBER_KEY_IDS).size === 3);
check('uber bosses 3', UBER_BOSSES.length === 3);
check('boss charm unique', new Set(UBER_BOSSES.map((b) => b.charmId)).size === 3);
check('getUberBoss', getUberBoss(UBER_BOSSES[0].id).id === UBER_BOSSES[0].id
  && getUberBoss('nope') === null && getUberBoss(42) === null);

// 생성·소수 은화 보존
{
  const s = fresh();
  check('create ok', s !== null && s.silver === 123.45 && !s.unlocked.secretCow);
  check('create default', createSecretCowState().silver === 0);
  check('create invalid silver', createSecretCowState({ silver: NaN }) === null
    && createSecretCowState({ silver: -1 }) === null);
  check('create invalid inventory', createSecretCowState({ inventory: { a: -1 } }) === null
    && createSecretCowState({ inventory: { a: 1.5 } }) === null
    && createSecretCowState({ inventory: { a: NaN } }) === null);
  check('create polluted', createSecretCowState(JSON.parse('{"inventory":{"__proto__":1}}')) === null);
}

// 비밀 심연 목장 해금: 3종 차감+해금+원장 원자적, 입력 무변경
{
  const s0 = fresh();
  const before = clone(s0);
  check('can unlock secret', canUnlockSecretCow(s0));
  const r = unlockSecretCow(s0);
  check('unlock secret ok', r.ok && r.state.unlocked.secretCow);
  check('unlock secret consumed 1 each',
    SECRET_RELIC_IDS.every((id) => r.state.inventory[id] === 1)
    && UBER_KEY_IDS.every((id) => r.state.inventory[id] === 2));
  check('unlock secret ledger', r.state.ledger.length === 1
    && r.state.ledger[0].type === 'unlock_secret_cow' && r.state.ledger[0].seq === 1);
  check('unlock input unchanged', eq(s0, before));
  check('silver preserved', r.state.silver === 123.45);
  // 이미 해금 재해금 차단 (무차감)
  const r2 = unlockSecretCow(r.state);
  check('re-unlock blocked', !r2.ok && r2.reason === 'already_unlocked'
    && eq(r2.state, r.state));
  check('can unlock after false', !canUnlockSecretCow(r.state));
  // 조합 순서 무관
  const r3 = unlockSecretCow(fresh(), [...SECRET_RELIC_IDS].reverse());
  check('combo order free', r3.ok);
}

// 해금 반례: 미보유·중복 조합·오염 조합 무차감 거부
{
  const poor = createSecretCowState({
    inventory: { [SECRET_RELIC_IDS[0]]: 1, [SECRET_RELIC_IDS[1]]: 1 },
  });
  const r = unlockSecretCow(poor);
  check('missing relic rejected', !r.ok && r.reason === 'missing_items'
    && eq(r.missing, [SECRET_RELIC_IDS[2]]));
  check('missing no deduction', eq(r.state, poor) && !r.state.unlocked.secretCow);
  check('can unlock missing false', !canUnlockSecretCow(poor));

  const s = fresh();
  const dup = [SECRET_RELIC_IDS[0], SECRET_RELIC_IDS[0], SECRET_RELIC_IDS[1]];
  const rd = unlockSecretCow(s, dup);
  check('duplicate combo rejected no deduction', !rd.ok && rd.reason === 'invalid_combo'
    && eq(rd.state, s));
  check('short combo rejected', unlockSecretCow(s, SECRET_RELIC_IDS.slice(0, 2)).reason === 'invalid_combo');
  check('extra combo rejected', unlockSecretCow(s, [...SECRET_RELIC_IDS, 'x']).reason === 'invalid_combo');
  check('unknown combo rejected',
    unlockSecretCow(s, [SECRET_RELIC_IDS[0], SECRET_RELIC_IDS[1], 'nope']).reason === 'invalid_combo');
  check('non-array combo rejected', unlockSecretCow(s, 'all').reason === 'invalid_combo'
    && unlockSecretCow(s, null).reason === 'invalid_combo');
  check('uber keys do not unlock secret',
    unlockSecretCow(s, [...UBER_KEY_IDS]).reason === 'invalid_combo');
}

// 우버 트라이얼 해금: 열쇠 3종, 비밀 목장과 독립
{
  const s0 = fresh();
  check('can unlock uber', canUnlockUberTrial(s0));
  const r = unlockUberTrial(s0, [...UBER_KEY_IDS]);
  check('unlock uber ok', r.ok && r.state.unlocked.uberTrial && !r.state.unlocked.secretCow);
  check('uber keys consumed', UBER_KEY_IDS.every((id) => r.state.inventory[id] === 1)
    && SECRET_RELIC_IDS.every((id) => r.state.inventory[id] === 2));
  const r2 = unlockUberTrial(r.state);
  check('uber re-unlock blocked', !r2.ok && r2.reason === 'already_unlocked' && eq(r2.state, r.state));
  const noKeys = createSecretCowState({ inventory: { [UBER_KEY_IDS[0]]: 3 } });
  const r3 = unlockUberTrial(noKeys);
  check('uber missing keys no deduction', !r3.ok && r3.reason === 'missing_items' && eq(r3.state, noKeys));
}

// RNG 양쪽 호환 + 비정상 거부
check('drawRng function', drawRng(() => 0.5) === 0.5);
check('drawRng engine object', drawRng({ next: () => 0.5 }) === 0.5);
check('drawRng abnormal null', drawRng(() => NaN) === null && drawRng(() => 1) === null
  && drawRng(() => -0.1) === null && drawRng(() => Infinity) === null
  && drawRng(() => '0.5') === null && drawRng(undefined) === null
  && drawRng({}) === null && drawRng(() => { throw new Error('x'); }) === null);

// 참 굴림 결정론: 스킬 +2~3, 모든 저항 +10~20, 양쪽 RNG 동일
{
  const boss = UBER_BOSSES[0];
  const low = rollCharm(boss.id, seqRng([0, 0]));
  check('charm roll min', low.skillBonus === 2 && low.allResist === 10
    && low.charmId === boss.charmId);
  const high = rollCharm(boss.id, seqRng([0.999, 0.999]));
  check('charm roll max', high.skillBonus === 3 && high.allResist === 20);
  const midFn = rollCharm(boss.id, seqRng([0.5, 0.5]));
  let i = 0; const vals = [0.5, 0.5];
  const midObj = rollCharm(boss.id, { next: () => vals[i++] });
  check('charm roll rng forms same', eq(midFn, midObj) && midFn.skillBonus === 3);
  check('charm roll abnormal rng null', rollCharm(boss.id, seqRng([0.5, NaN])) === null
    && rollCharm(boss.id, () => 2) === null && rollCharm('nope', () => 0) === null);
}

// 처치 보상: 트라이얼 잠금 상태 거부, 해금 후 최초 1회 지급
{
  const locked = fresh();
  const r0 = recordUberKill(locked, UBER_BOSSES[0].id, () => 0);
  check('kill while locked rejected', !r0.ok && r0.reason === 'trial_locked' && eq(r0.state, locked));

  const s = unlockUberTrial(fresh()).state;
  const before = clone(s);
  const r = recordUberKill(s, UBER_BOSSES[0].id, seqRng([0.999, 0]), { killId: 'kill-1' });
  check('first kill rewarded', r.ok && r.rewarded && !r.duplicate);
  check('charm in inventory+charms', r.state.inventory[UBER_BOSSES[0].charmId] === 1
    && r.state.charms.length === 1 && r.charm.skillBonus === 3 && r.charm.allResist === 10);
  check('kill+reward ledger', eq(r.state.ledger.map((e) => e.type),
    ['unlock_uber_trial', 'kill', 'charm_reward'])
    && r.state.ledger[2].killId === 'kill-1' && r.state.kills[UBER_BOSSES[0].id] === 1);
  check('kill input unchanged', eq(s, before));
  check('silver preserved after kill', r.state.silver === 123.45);

  // 같은 killId 재전송: 멱등 무변경 (RNG 미소비)
  let calls = 0;
  const dup = recordUberKill(r.state, UBER_BOSSES[0].id,
    () => { calls += 1; return 0; }, { killId: 'kill-1' });
  check('same killId idempotent', dup.ok && dup.duplicate && !dup.rewarded
    && eq(dup.state, r.state) && calls === 0);
  // 같은 killId 다른 보스: 거부
  const conflict = recordUberKill(r.state, UBER_BOSSES[1].id, () => 0, { killId: 'kill-1' });
  check('killId conflict rejected', !conflict.ok && conflict.reason === 'kill_id_conflict'
    && eq(conflict.state, r.state));

  // 같은 보스 재처치(새 killId): 처치 수만 증가, 참 중복 지급 없음, RNG 미소비
  const again = recordUberKill(r.state, UBER_BOSSES[0].id,
    () => { calls += 1; return 0.999; }, { killId: 'kill-2' });
  check('repeat kill no second charm', again.ok && !again.rewarded
    && again.state.charms.length === 1 && again.state.kills[UBER_BOSSES[0].id] === 2
    && calls === 0);
  check('repeat kill ledger no extra reward',
    again.state.ledger.filter((e) => e.type === 'charm_reward').length === 1);

  // killId 생략 시 결정론 생성 + 재처치도 보상 없음
  const auto = recordUberKill(again.state, UBER_BOSSES[0].id, () => 0);
  check('auto killId deterministic', auto.ok && auto.killId === `kill:${UBER_BOSSES[0].id}:3`
    && !auto.rewarded);
}

// JSON 저장·재로드 후에도 해금/보상 1회만 (닷 반례)
{
  let s = unlockSecretCow(fresh()).state;
  s = unlockUberTrial(s).state;
  s = recordUberKill(s, UBER_BOSSES[1].id, seqRng([0, 0.999]), { killId: 'save-kill' }).state;
  const json = serializeSecretCowState(s);
  check('serialize ok', typeof json === 'string');
  const loaded = deserializeSecretCowState(json);
  check('reload equal + silver decimal', eq(loaded, s) && loaded.silver === 123.45);
  check('reload re-unlock blocked', !unlockSecretCow(loaded).ok
    && !unlockUberTrial(loaded).ok);
  const replay = recordUberKill(loaded, UBER_BOSSES[1].id, () => 0.999, { killId: 'save-kill' });
  check('reload same kill no duplicate reward', replay.ok && replay.duplicate
    && replay.state.charms.length === 1);
  const newKill = recordUberKill(loaded, UBER_BOSSES[1].id, () => 0.999, { killId: 'save-kill-2' });
  check('reload new kill still one charm', newKill.ok && !newKill.rewarded
    && newKill.state.charms.length === 1);
  check('deserialize garbage null', deserializeSecretCowState('{bad') === null
    && deserializeSecretCowState('null') === null && deserializeSecretCowState(42) === null);
  check('serialize invalid null', serializeSecretCowState({ version: 9 }) === null);
}

// 원장 위조 저장본 거부: 원장만 지우거나 플래그만 켜면 무효
{
  let s = unlockUberTrial(fresh()).state;
  s = recordUberKill(s, UBER_BOSSES[0].id, seqRng([0, 0]), { killId: 'forge-1' }).state;
  const erased = clone(s);
  erased.ledger = erased.ledger.filter((e) => e.type !== 'charm_reward');
  erased.ledger.forEach((e, i) => { e.seq = i + 1; });
  check('erased reward ledger invalid', normalizeSecretCowState(erased) === null
    && deserializeSecretCowState(JSON.stringify(erased)) === null);
  const flagged = fresh();
  flagged.unlocked.uberTrial = true;
  check('flag without ledger invalid', normalizeSecretCowState(flagged) === null);
  const dupLedger = clone(s);
  dupLedger.ledger.push({ ...dupLedger.ledger[2], seq: dupLedger.ledger.length + 1 });
  check('duplicate reward ledger invalid', normalizeSecretCowState(dupLedger) === null);
  const inflated = clone(s);
  inflated.inventory[UBER_BOSSES[0].charmId] = 2;
  check('charm count 2 invalid', normalizeSecretCowState(inflated) === null);
  const killMismatch = clone(s);
  killMismatch.kills[UBER_BOSSES[0].id] = 99;
  check('kill count mismatch invalid', normalizeSecretCowState(killMismatch) === null);
}

// 비정상 RNG: 처치 기록까지 무변경 거부, 이후 정상 재시도 가능
{
  const s = unlockUberTrial(fresh()).state;
  for (const bad of [() => NaN, () => 1, () => -1, undefined, {}, () => { throw new Error('x'); }]) {
    const r = recordUberKill(s, UBER_BOSSES[2].id, bad, { killId: 'bad-rng' });
    check('abnormal rng no change', !r.ok && r.reason === 'invalid_rng' && eq(r.state, s));
  }
  const halfBad = recordUberKill(s, UBER_BOSSES[2].id, seqRng([0.5, Infinity]), { killId: 'bad-rng' });
  check('second draw abnormal no change', !halfBad.ok && eq(halfBad.state, s));
  const retry = recordUberKill(s, UBER_BOSSES[2].id, seqRng([0.5, 0.5]), { killId: 'bad-rng' });
  check('retry after bad rng rewarded', retry.ok && retry.rewarded);
}

// 오염 입력 무예외 거부
{
  const s = unlockUberTrial(fresh()).state;
  const cases = [
    null, undefined, 42, 'state', [], { version: 1 },
    { ...clone(s), silver: NaN }, { ...clone(s), silver: -0.5 },
    { ...clone(s), inventory: { a: -1 } }, { ...clone(s), inventory: { a: '1' } },
    { ...clone(s), unlocked: { secretCow: 'yes', uberTrial: true } },
    { ...clone(s), charms: [{ charmId: 'x', bossId: 'y', skillBonus: 99, allResist: 99 }] },
    { ...clone(s), ledger: 'x' }, { ...clone(s), extra: 1 },
    JSON.parse('{"version":1,"silver":0,"inventory":{"__proto__":1},'
      + '"unlocked":{"secretCow":false,"uberTrial":false},"charms":[],"kills":[],"ledger":[]}'),
  ];
  for (const bad of cases) {
    let threw = false; let r;
    try { r = unlockSecretCow(bad); } catch { threw = true; }
    check('polluted state rejected no throw', !threw && !r.ok && r.reason === 'invalid_state');
  }
  check('unknown boss rejected', recordUberKill(s, 'nope', () => 0).reason === 'unknown_boss'
    && recordUberKill(s, null, () => 0).reason === 'unknown_boss');
  check('invalid killId rejected',
    recordUberKill(s, UBER_BOSSES[0].id, () => 0, { killId: '' }).reason === 'invalid_kill_id'
    && recordUberKill(s, UBER_BOSSES[0].id, () => 0, { killId: 7 }).reason === 'invalid_kill_id'
    && recordUberKill(s, UBER_BOSSES[0].id, () => 0, 'x').reason === 'invalid_options');
}

// 참 패시브: 보유 시 반영, 중복 이중 적용 차단, 합산 캡
{
  let s = unlockUberTrial(fresh()).state;
  check('no charm no bonus', eq(charmPassiveBonus(s),
    { skillBonus: 0, allResist: 0, appliedCharmIds: [], ignoredCharmIds: [] }));
  s = recordUberKill(s, UBER_BOSSES[0].id, seqRng([0.999, 0.999]), { killId: 'p1' }).state;
  const one = charmPassiveBonus(s);
  check('one charm bonus', one.skillBonus === 3 && one.allResist === 20
    && eq(one.appliedCharmIds, [UBER_BOSSES[0].charmId]));
  const base = { skills: { slash: 10, heal: 1 }, resistances: { fire: 5, cold: -10 } };
  const applied = applyCharmPassives(base, s);
  check('passive applied to all skills/resists',
    applied.skills.slash === 13 && applied.skills.heal === 4
    && applied.resistances.fire === 25 && applied.resistances.cold === 10);
  check('passive input unchanged', base.skills.slash === 10 && base.resistances.fire === 5);

  // 3보스 참 전부: 합산하되 캡 (+5/+30)
  s = recordUberKill(s, UBER_BOSSES[1].id, seqRng([0.999, 0.999]), { killId: 'p2' }).state;
  s = recordUberKill(s, UBER_BOSSES[2].id, seqRng([0.999, 0.999]), { killId: 'p3' }).state;
  const all = charmPassiveBonus(s);
  check('three charms capped', all.skillBonus === CHARM_SKILL_CAP
    && all.allResist === CHARM_RESIST_CAP && all.appliedCharmIds.length === 3);

  // 동일 charmId 중복 배열: 최고 1개만
  const dupCharms = [
    { charmId: UBER_BOSSES[0].charmId, bossId: UBER_BOSSES[0].id, skillBonus: 2, allResist: 10 },
    { charmId: UBER_BOSSES[0].charmId, bossId: UBER_BOSSES[0].id, skillBonus: 3, allResist: 20 },
    { charmId: UBER_BOSSES[0].charmId, bossId: UBER_BOSSES[0].id, skillBonus: 3, allResist: 20 },
  ];
  const dupBonus = charmPassiveBonus(dupCharms);
  check('duplicate charm single apply', dupBonus.skillBonus === 3 && dupBonus.allResist === 20
    && dupBonus.appliedCharmIds.length === 1 && dupBonus.ignoredCharmIds.length === 2);

  check('passive polluted null', charmPassiveBonus(null) === null
    && charmPassiveBonus([{ charmId: 'x' }]) === null
    && applyCharmPassives({ skills: { a: NaN } }, s) === null
    && applyCharmPassives({ skills: { a: -1 } }, s) === null
    && applyCharmPassives(null, s) === null
    && applyCharmPassives({ resistances: { fire: Infinity } }, s) === null);
  check('passive empty base ok', eq(applyCharmPassives({}, s).skills, {}));
}

// 명시 ID ↔ 자동 ID 충돌 (닷 반례): ok:true인데 저장본 무효 금지
{
  const boss = UBER_BOSSES[0]; // uber_salt_warden
  const killIdsOf = (s) => s.ledger.filter((e) => e.type === 'kill').map((e) => e.killId);
  const roundTripOk = (s) => normalizeSecretCowState(s) !== null
    && eq(deserializeSecretCowState(serializeSecretCowState(s)), s);

  // 닷 정확 시퀀스: 첫 처치 명시 kill:uber_salt_warden:2, 두 번째 ID 생략
  let s = unlockUberTrial(fresh()).state;
  const first = recordUberKill(s, boss.id, seqRng([0, 0]),
    { killId: 'kill:uber_salt_warden:2' });
  check('dot counterexample first rewarded', first.ok && first.rewarded
    && first.killId === 'kill:uber_salt_warden:2' && first.state.charms.length === 1);
  const second = recordUberKill(first.state, boss.id, () => 0);
  check('dot counterexample second auto ok distinct', second.ok && !second.duplicate
    && !second.rewarded && second.killId !== 'kill:uber_salt_warden:2'
    && second.killId === 'kill:uber_salt_warden:3');
  check('dot counterexample counts', second.state.kills[boss.id] === 2
    && second.state.charms.length === 1
    && second.state.ledger.filter((e) => e.type === 'charm_reward').length === 1
    && new Set(killIdsOf(second.state)).size === 2);
  check('dot counterexample normalize+roundtrip valid', roundTripOk(second.state));
  // 이어서 생략 반복해도 계속 유일
  const third = recordUberKill(second.state, boss.id, () => 0);
  const fourth = recordUberKill(third.state, boss.id, () => 0);
  check('auto after collision stays unique', third.ok && fourth.ok
    && eq(killIdsOf(fourth.state), [
      'kill:uber_salt_warden:2', 'kill:uber_salt_warden:3',
      'kill:uber_salt_warden:4', 'kill:uber_salt_warden:5',
    ]) && fourth.state.kills[boss.id] === 4 && fourth.state.charms.length === 1
    && roundTripOk(fourth.state));
  // 자동 ID를 명시로 재전송하면 멱등 중복 (이중 보상·처치 수 증가 없음)
  const replayAuto = recordUberKill(fourth.state, boss.id, () => 0,
    { killId: 'kill:uber_salt_warden:3' });
  check('explicit replay of skipped auto id idempotent', replayAuto.ok
    && replayAuto.duplicate && !replayAuto.rewarded
    && eq(replayAuto.state, fourth.state));

  // 명시 ID가 이전 자동 ID와 동일: 같은 보스 멱등, 다른 보스 거부
  s = unlockUberTrial(fresh()).state;
  const autoFirst = recordUberKill(s, boss.id, seqRng([0.999, 0.999]));
  check('auto first id', autoFirst.ok && autoFirst.rewarded
    && autoFirst.killId === `kill:${boss.id}:1`);
  const explicitSame = recordUberKill(autoFirst.state, boss.id, () => 0,
    { killId: autoFirst.killId });
  check('explicit equal prior auto id duplicate', explicitSame.ok
    && explicitSame.duplicate && !explicitSame.rewarded
    && explicitSame.state.kills[boss.id] === 1
    && explicitSame.state.charms.length === 1 && roundTripOk(explicitSame.state));
  const explicitOtherBoss = recordUberKill(autoFirst.state, UBER_BOSSES[1].id,
    seqRng([0, 0]), { killId: autoFirst.killId });
  check('explicit equal prior auto id other boss conflict',
    !explicitOtherBoss.ok && explicitOtherBoss.reason === 'kill_id_conflict'
    && eq(explicitOtherBoss.state, autoFirst.state));

  // 명시 고번호 ID 뒤 생략 다회: 전부 유일, 참 1회만
  s = unlockUberTrial(fresh()).state;
  let r = recordUberKill(s, boss.id, seqRng([0, 0]),
    { killId: `kill:${boss.id}:999` });
  check('explicit high-number first rewarded', r.ok && r.rewarded);
  const seen = [r.killId];
  for (let i = 0; i < 3; i += 1) {
    r = recordUberKill(r.state, boss.id, () => 0);
    check('omitted after high-number ok', r.ok && !r.rewarded);
    seen.push(r.killId);
  }
  check('omitted after high-number unique', new Set(seen).size === 4
    && r.state.kills[boss.id] === 4 && r.state.charms.length === 1
    && r.state.ledger.filter((e) => e.type === 'charm_reward').length === 1
    && roundTripOk(r.state));
}

console.log(`secret_cow_ubers: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
