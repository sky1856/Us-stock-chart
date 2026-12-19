// GG5 QA — act_boss_3d_kit (node 실행, 실패 시 exit 1)
// 실행: node medieval-guild/qa/test_act_boss_3d_kit.js
import {
  ACTS, BOSS_IDS, EE2_MATERIAL_CODE_REFS, LOOT_RETURN_PHASES,
  listActBosses, getActBossKit, getActBossKitForAct, getBossSocket,
  buildActBoss3dSpec, validateActBossKitCatalog,
  createBossLootReturnState, validateBossLootReturnState,
  getRemainingLootWarning, registerBossDefeat, collectBossLoot,
  tickBossLootReturn, enterBossTownPortal,
} from '../src/act_boss_3d_kit.js';

let pass = 0;
let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
function isFrozenDeep(v) {
  if (v === null || typeof v !== 'object') return true;
  return Object.isFrozen(v) && Object.keys(v).every((k) => isFrozenDeep(v[k]));
}

// ---- 카탈로그 / 3D 규격 ----
check('catalog validates', validateActBossKitCatalog().ok === true);
const listed = listActBosses();
check('three bosses listed', listed.ok && listed.bosses.length === 3);
check('boss ids', JSON.stringify(BOSS_IDS)
  === JSON.stringify(['blood_lord', 'fallen_archbishop', 'abyss_avatar']));
check('acts 1..3 in order', listed.bosses.every((b, i) => b.act === ACTS[i]));
check('boss names', listed.bosses.map((b) => b.nameKo).join(',')
  === '피의 군주,타락한 대주교,심연의 화신');

const expectedDedicated = { blood_lord: 'crown', fallen_archbishop: 'wings', abyss_avatar: 'aura' };
for (const bossId of BOSS_IDS) {
  const { ok, kit } = getActBossKit(bossId);
  check(`${bossId} kit ok`, ok === true);
  check(`${bossId} dedicated socket kind`, kit.dedicatedSocketKind === expectedDedicated[bossId]);
  check(`${bossId} exactly one dedicated socket`,
    kit.sockets.filter((s) => s.kind === kit.dedicatedSocketKind).length === 1);
  check(`${bossId} scale grows with act`, kit.scale.heightM > 1.8 && kit.scale.radiusM > 0);
  check(`${bossId} material codes are EE2 refs only`,
    [...kit.sockets, ...kit.parts].every((p) => EE2_MATERIAL_CODE_REFS.includes(p.materialCode)));
  check(`${bossId} no PBR duplication`,
    [...kit.sockets, ...kit.parts].every((p) => !('roughness' in p) && !('metalness' in p)));
  const partSum = kit.parts.reduce((a, p) => a + p.triangleBudget, 0);
  check(`${bossId} triangle budget sum`, partSum === kit.triangleBudget && kit.triangleBudget <= 60000);
  check(`${bossId} kit frozen deep`, isFrozenDeep(kit));
  const byAct = getActBossKitForAct(kit.act);
  check(`${bossId} lookup by act`, byAct.ok && byAct.kit.bossId === bossId);
}
check('height increases act1<act2<act3',
  getActBossKit('blood_lord').kit.scale.heightM
  < getActBossKit('fallen_archbishop').kit.scale.heightM
  && getActBossKit('fallen_archbishop').kit.scale.heightM
  < getActBossKit('abyss_avatar').kit.scale.heightM);

// 반례: 알 수 없는 보스 / 액트
check('unknown boss rejected', getActBossKit('dragon').ok === false
  && getActBossKit('dragon').error === 'unknown_boss');
check('unknown boss type rejected', getActBossKit(42).ok === false);
check('unknown act rejected', getActBossKitForAct(4).ok === false);
check('act string rejected', getActBossKitForAct('1').ok === false);
check('unknown socket rejected', getBossSocket('blood_lord', 'wings').ok === false);
check('crown socket found', getBossSocket('blood_lord', 'blood_crown').socket.kind === 'crown');
check('wings socket found', getBossSocket('fallen_archbishop', 'fallen_wings').socket.kind === 'wings');
check('aura socket found', getBossSocket('abyss_avatar', 'abyss_aura').socket.kind === 'aura');

// 스펙 빌드 + 액트 불일치 반례
const spec = buildActBoss3dSpec('abyss_avatar', { act: 3, scaleMultiplier: 1.1 });
check('spec build ok', spec.ok === true && spec.spec.renderVerified === false);
check('spec scaled height', Math.abs(spec.spec.scale.heightM - 4.95) < 1e-9);
check('spec triangle budget unchanged by scale', spec.spec.triangleBudget === 40000);
check('spec material codes sorted EE2 refs',
  spec.spec.materialCodes.every((c) => EE2_MATERIAL_CODE_REFS.includes(c)));
check('spec frozen deep', isFrozenDeep(spec));
check('act mismatch rejected', buildActBoss3dSpec('blood_lord', { act: 2 }).error === 'act_mismatch');
check('act mismatch rejected 3', buildActBoss3dSpec('abyss_avatar', { act: 1 }).ok === false);
check('unknown boss spec rejected', buildActBoss3dSpec('nope').ok === false);
check('scale out of range rejected', buildActBoss3dSpec('blood_lord', { scaleMultiplier: 2 }).ok === false);
check('scale NaN rejected', buildActBoss3dSpec('blood_lord', { scaleMultiplier: NaN }).ok === false);
check('extra option key rejected', buildActBoss3dSpec('blood_lord', { evil: 1 }).ok === false);
check('getter option rejected', buildActBoss3dSpec('blood_lord',
  Object.defineProperty({}, 'act', { enumerable: true, get: () => 1 })).ok === false);

// 반환 깊은복사: 원본 카탈로그 오염 불가
const kitA = getActBossKit('blood_lord').kit;
try { kitA.scale.heightM = 99; } catch { /* frozen */ }
check('returned kit mutation does not stick',
  getActBossKit('blood_lord').kit.scale.heightM === 3.24);

// ---- 전리품 귀환 연동 ----
const s0 = createBossLootReturnState().state;
check('initial state idle', s0.phase === LOOT_RETURN_PHASES.IDLE && s0.autoAdvanceTimer === null);
check('initial state frozen', isFrozenDeep(s0));
check('portal before defeat rejected',
  enterBossTownPortal(s0, { receiptId: 'r-early' }).ok === false);

// 반례: 알 수 없는 보스 / 액트 불일치 등록 거부, 상태 불변
const badBoss = registerBossDefeat(s0, {
  encounterId: 'enc-1', bossId: 'unknown_boss', act: 1, loot: [],
});
check('defeat unknown boss rejected', badBoss.ok === false && badBoss.error === 'unknown_boss');
check('defeat unknown boss state unchanged', badBoss.state.phase === 'IDLE');
const badAct = registerBossDefeat(s0, {
  encounterId: 'enc-1', bossId: 'blood_lord', act: 3, loot: [],
});
check('defeat act mismatch rejected', badAct.ok === false && badAct.error === 'act_mismatch');

// 소수 은화: 문자열만, 센트 정밀도 초과/숫자 타입 거부(반올림 손실 방지)
for (const silver of [12.5, '12.345', '-1', '1e2', '', ' 12.5', '.5']) {
  const r = registerBossDefeat(s0, {
    encounterId: 'enc-1', bossId: 'blood_lord', act: 1,
    loot: [{ lootId: 'loot-a', silver }],
  });
  check(`silver rejected: ${JSON.stringify(silver)}`, r.ok === false);
}
check('duplicate loot id rejected', registerBossDefeat(s0, {
  encounterId: 'enc-1', bossId: 'blood_lord', act: 1,
  loot: [{ lootId: 'loot-a', silver: '1' }, { lootId: 'loot-a', silver: '2' }],
}).ok === false);
check('proto loot id rejected', registerBossDefeat(s0, {
  encounterId: 'enc-1', bossId: 'blood_lord', act: 1,
  loot: [{ lootId: '__proto__', silver: '1' }],
}).ok === false);

// 정상 처치 등록: 자동 귀환 없음 + 잔여 전리품 경고
const defeated = registerBossDefeat(s0, {
  encounterId: 'enc-1', bossId: 'fallen_archbishop', act: 2,
  loot: [
    { lootId: 'loot-a', silver: '12.5' },
    { lootId: 'loot-b', silver: '0.25' },
    { lootId: 'loot-c', silver: '7' },
  ],
});
check('defeat ok', defeated.ok === true);
check('defeat stays looting (no auto return)',
  defeated.state.phase === 'BOSS_SLAIN_LOOTING'
  && defeated.transition === null && defeated.autoReturn === false
  && defeated.state.autoAdvanceTimer === null);
check('total silver decimal+cents',
  defeated.state.totalSilver === '19.75' && defeated.state.totalSilverCents === '1975');
check('remaining loot warning on defeat',
  defeated.remainingLootWarning.code === 'remaining_loot'
  && defeated.remainingLootWarning.count === 3
  && defeated.remainingLootWarning.silver === '19.75'
  && defeated.remainingLootWarning.silverCents === '1975');
check('input state not mutated', s0.phase === 'IDLE' && s0.remainingLoot.length === 0);
check('double defeat rejected',
  registerBossDefeat(defeated.state, {
    encounterId: 'enc-2', bossId: 'blood_lord', act: 1, loot: [],
  }).ok === false);

// 반례: 시간이 아무리 흘러도 자동 귀환 없음
const ticked = tickBossLootReturn(defeated.state, { elapsedMs: 10 ** 12 });
check('tick never auto-returns', ticked.ok && ticked.state.phase === 'BOSS_SLAIN_LOOTING'
  && ticked.transition === null);
check('tick negative rejected', tickBossLootReturn(defeated.state, { elapsedMs: -1 }).ok === false);

// 줍기: 소수 은화 보존 (12.5 + 0.25 = 12.75, 센트 1275)
const c1 = collectBossLoot(defeated.state, { lootId: 'loot-a' });
check('collect a ok', c1.ok && c1.state.collectedSilver === '12.50'
  && c1.state.collectedSilverCents === '1250');
const c2 = collectBossLoot(c1.state, { lootId: 'loot-b' });
check('fractional silver preserved', c2.ok && c2.state.collectedSilver === '12.75'
  && c2.state.collectedSilverCents === '1275');
check('remaining warning after collect', c2.remainingLootWarning.count === 1
  && c2.remainingLootWarning.lootIds[0] === 'loot-c'
  && c2.remainingLootWarning.silver === '7.00');
const cDup = collectBossLoot(c2.state, { lootId: 'loot-a' });
check('duplicate collect idempotent no double pay', cDup.ok && cDup.duplicate === true
  && cDup.state.collectedSilverCents === '1275');
check('unknown loot rejected', collectBossLoot(c2.state, { lootId: 'loot-zzz' }).ok === false);
check('state before collect not mutated', defeated.state.collectedSilverCents === '0');
check('getRemainingLootWarning', getRemainingLootWarning(c2.state).warning.count === 1);

// 포탈 진입 시에만 귀환 + 영수증 지급
const returned = enterBossTownPortal(c2.state, { receiptId: 'receipt-1' });
check('portal entry returns', returned.ok
  && returned.state.phase === 'RETURN_TO_TOWN'
  && returned.transition === 'RETURN_TO_TOWN');
check('payout receipt exact silver', returned.payout.receiptId === 'receipt-1'
  && returned.payout.silver === '12.75' && returned.payout.silverCents === '1275'
  && returned.paidSilverCents === '1275' && returned.settlementVerified === false);
check('remaining loot warning on return (not silently dropped)',
  returned.remainingLootWarning.count === 1
  && returned.state.remainingLoot.length === 1
  && returned.state.remainingLoot[0].lootId === 'loot-c');

// 반례: 같은 receiptId 재전송 = 중복 차단, 무지급
const resent = enterBossTownPortal(returned.state, { receiptId: 'receipt-1' });
check('receipt retransmit duplicate blocked', resent.ok && resent.duplicate === true
  && resent.payout === null && resent.paidSilverCents === '0'
  && resent.paidSilver === '0.00' && resent.transition === null);
check('receipt retransmit state unchanged',
  resent.state.phase === 'RETURN_TO_TOWN'
  && resent.state.payoutReceiptId === 'receipt-1');
// 반례: 다른 receiptId로 재지급 시도 거부
const secondPay = enterBossTownPortal(returned.state, { receiptId: 'receipt-2' });
check('second receipt after return rejected', secondPay.ok === false
  && secondPay.error === 'already_returned');
check('collect after return rejected',
  collectBossLoot(returned.state, { lootId: 'loot-c' }).ok === false);
check('tick after return no transition',
  tickBossLootReturn(returned.state, { elapsedMs: 999999 }).state.phase === 'RETURN_TO_TOWN');

// 오염 입력 fail-closed
check('null state rejected', registerBossDefeat(null, {}).ok === false);
check('array state rejected', validateBossLootReturnState([]).ok === false);
const polluted = JSON.parse(JSON.stringify(c2.state));
polluted.autoAdvanceTimer = 1000;
check('auto timer state rejected', validateBossLootReturnState(polluted).ok === false);
const tampered = JSON.parse(JSON.stringify(c2.state));
tampered.collectedSilverCents = '9999';
check('silver/cents mismatch rejected', validateBossLootReturnState(tampered).ok === false);
const wrongActState = JSON.parse(JSON.stringify(c2.state));
wrongActState.act = 1;
check('boss/act mismatch state rejected', validateBossLootReturnState(wrongActState).ok === false);
const extraKey = JSON.parse(JSON.stringify(c2.state));
extraKey.evil = true;
check('extra state key rejected', validateBossLootReturnState(extraKey).ok === false);
check('getter state rejected', validateBossLootReturnState(
  Object.defineProperty({}, 'version', { enumerable: true, get: () => 1 })).ok === false);
check('invalid receipt id rejected',
  enterBossTownPortal(c2.state, { receiptId: '__proto__' }).ok === false);
check('extra portal input key rejected',
  enterBossTownPortal(c2.state, { receiptId: 'r', auto: true }).ok === false);
check('valid state round-trips', validateBossLootReturnState(returned.state).ok === true);
check('all results frozen', isFrozenDeep(returned) && isFrozenDeep(resent)
  && isFrozenDeep(defeated));

console.log(`\nact_boss_3d_kit QA: ${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
