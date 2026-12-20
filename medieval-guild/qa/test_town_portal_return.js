// town_portal_return.js 단위 테스트 (MUSE) — node 실행 전용, 본체와 분리.
// 실행: node medieval-guild/qa/test_town_portal_return.js
import mod, {
  PHASES, PORTAL_COLOR, DEFAULT_ENTRY_RADIUS, DEFAULT_PORTAL_DURATION_MS,
  createTownPortalReturnState, validateTownPortalReturnState,
  remainingGroundLoot, hasRemainingLoot, getPortalStatus, canEnterPortal,
  enterBossSlainLooting, pickUpLoot, openTownPortal, moveCharacter,
  enterTownPortal, closeTownPortal, tick,
} from '../src/town_portal_return.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const snap = (v) => JSON.stringify(v);

function lootingState() {
  const s0 = createTownPortalReturnState();
  const r = enterBossSlainLooting(s0, {
    encounterId: 'boss-1',
    characterPos: { x: 10, y: 10 },
    groundLoot: [
      { id: 'sword', name: '소금검', pos: { x: 11, y: 10 } },
      { id: 'coins', silver: '12.50', pos: { x: 10, y: 12 } },
      { id: 'gem', silver: 0.1 },
    ],
    nowMs: 1000,
  });
  return r.state;
}

// 기본 상태/내보내기
const s0 = createTownPortalReturnState();
check('default export', mod && typeof mod.openTownPortal === 'function');
check('initial phase IDLE', s0.phase === PHASES.IDLE && s0.autoAdvanceTimer === null);
check('fresh state valid', validateTownPortalReturnState(s0).ok);
check('portal color blue', PORTAL_COLOR === 'blue');
check('defaults sane', DEFAULT_ENTRY_RADIUS > 0 && DEFAULT_PORTAL_DURATION_MS > 0);

// --- 보스 처치 -> 루팅, 자동 타이머 없음 ---
const loot1 = lootingState();
check('looting phase', loot1.phase === 'BOSS_SLAIN_LOOTING');
check('no auto timer', loot1.autoAdvanceTimer === null);
check('loot listed', remainingGroundLoot(loot1).length === 3 && hasRemainingLoot(loot1));

// 시간이 아무리 흘러도 자동 턴/마을 전환 없음
const ticked = tick(loot1, { nowMs: 1000 + 10 * 60 * 60 * 1000 });
check('tick never auto-advances', ticked.ok && ticked.state.phase === 'BOSS_SLAIN_LOOTING'
  && ticked.state.groundLoot.length === 3);
const tickDup = tick(ticked.state, { nowMs: 1000 + 10 * 60 * 60 * 1000 });
check('tick retransmit idempotent', tickDup.ok && tickDup.duplicate === true && tickDup.state === ticked.state);
check('tick time regression rejected', !tick(ticked.state, { nowMs: 5 }).ok);

// 같은 조우 재전송은 바닥 전리품을 되돌리지 않음
const picked1 = pickUpLoot(loot1, { lootId: 'sword' });
check('pickup ok', picked1.ok && picked1.remainingLoot.length === 2);
check('pickup input immutable', loot1.groundLoot.length === 3);
const reenter = enterBossSlainLooting(picked1.state, {
  encounterId: 'boss-1', characterPos: { x: 0, y: 0 },
  groundLoot: [{ id: 'sword' }], nowMs: 2000,
});
check('same encounter retransmit idempotent', reenter.ok && reenter.duplicate === true
  && reenter.state.groundLoot.length === 2);
check('other encounter while looting rejected',
  !enterBossSlainLooting(loot1, { encounterId: 'boss-2', characterPos: { x: 0, y: 0 } }).ok);

// --- 줍기: 멱등 + 소수 은화 보존 ---
const pickDup = pickUpLoot(picked1.state, { lootId: 'sword' });
check('pickup duplicate idempotent', pickDup.ok && pickDup.duplicate === true
  && pickDup.state === picked1.state);
check('pickup unknown rejected', !pickUpLoot(loot1, { lootId: 'nope' }).ok);
const coins = pickUpLoot(picked1.state, { lootId: 'coins' });
check('silver decimal kept', coins.collectedSilver === '12.5');
const gem = pickUpLoot(coins.state, { lootId: 'gem' });
check('silver no float drift', gem.collectedSilver === '12.6'); // 12.5 + 0.1
check('all picked', !hasRemainingLoot(gem.state) && remainingGroundLoot(gem.state).length === 0);

// 0.1 + 0.2 = 0.3 정확히
const drift = enterBossSlainLooting(s0, {
  encounterId: 'boss-drift', characterPos: { x: 0, y: 0 },
  groundLoot: [{ id: 'a', silver: 0.1 }, { id: 'b', silver: 0.2 }], nowMs: 0,
}).state;
const drift2 = pickUpLoot(pickUpLoot(drift, { lootId: 'a' }).state, { lootId: 'b' });
check('0.1+0.2=0.3 exact', drift2.collectedSilver === '0.3');

// --- 포탈 열기: 안전 좌표/푸른 포탈/활성 타이머 ---
const opened = openTownPortal(loot1, { portalId: 'p1', nowMs: 2000 });
check('open ok', opened.ok && opened.state.phase === 'BOSS_SLAIN_LOOTING');
check('portal blue + radius + timer', opened.portal.color === 'blue'
  && opened.portal.entryRadius === DEFAULT_ENTRY_RADIUS
  && opened.portal.expiresAtMs === 2000 + DEFAULT_PORTAL_DURATION_MS);
check('portal near character, not on loot/character',
  Math.hypot(opened.portal.portalPos.x - 10, opened.portal.portalPos.y - 10) <= 4
  && !(opened.portal.portalPos.x === 10 && opened.portal.portalPos.y === 10)
  && !(opened.portal.portalPos.x === 11 && opened.portal.portalPos.y === 10)
  && !(opened.portal.portalPos.x === 10 && opened.portal.portalPos.y === 12));
check('open warns loot remaining', opened.warning === 'loot_remaining'
  && opened.remainingLoot.length === 3);
check('open input immutable', loot1.portal === null);
check('portal status active', getPortalStatus(opened.state, 2000).active
  && getPortalStatus(opened.state, 2000).remainingMs === DEFAULT_PORTAL_DURATION_MS);

// 결정적 좌표: 같은 입력 -> 같은 portalPos
const openedAgain = openTownPortal(loot1, { portalId: 'p1', nowMs: 2000 });
check('deterministic portalPos', snap(openedAgain.portal.portalPos) === snap(opened.portal.portalPos));

// 막힌 칸 회피
const blockedAll = [];
for (let dx = -2; dx <= 2; dx += 1) {
  for (let dy = -2; dy <= 2; dy += 1) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) blockedAll.push({ x: 10 + dx, y: 10 + dy });
  }
}
const openedFar = openTownPortal(loot1, { portalId: 'p2', nowMs: 2000, blockedPositions: blockedAll });
check('blocked ring avoided', openedFar.ok
  && Math.max(Math.abs(openedFar.portal.portalPos.x - 10), Math.abs(openedFar.portal.portalPos.y - 10)) === 3);

// 경계 밖으로는 열리지 않고, 안전 좌표가 없으면 거부(단계 유지)
const noSafe = openTownPortal(loot1, {
  portalId: 'p3', nowMs: 2000,
  bounds: { minX: 10, maxX: 10, minY: 10, maxY: 10 },
});
check('no safe position rejected', !noSafe.ok && noSafe.reason === 'no_safe_portal_position'
  && noSafe.state === loot1);

// 재전송: 같은 portalId는 타이머 리셋 없음, 다른 ID는 이미 열림 거부
const openDup = openTownPortal(opened.state, { portalId: 'p1', nowMs: 99999 });
check('open retransmit idempotent, timer kept', openDup.ok && openDup.duplicate === true
  && openDup.portal.expiresAtMs === opened.portal.expiresAtMs);
check('second portal rejected', !openTownPortal(opened.state, { portalId: 'pX', nowMs: 3000 }).ok);

// 루팅 단계가 아니면 열 수 없음
check('open in IDLE rejected', !openTownPortal(s0, { portalId: 'p1' }).ok);

// --- 진입: 반경 밖 명시 진입 거부, walk-in/명시 진입만 귀환 ---
check('canEnter false when far', canEnterPortal(opened.state, { x: 0, y: 0 }) === false);
const farEnter = enterTownPortal(opened.state, { portalId: 'p1', characterPos: { x: 0, y: 0 }, nowMs: 3000 });
check('explicit enter from far rejected', !farEnter.ok && farEnter.reason === 'portal_too_far'
  && farEnter.state === opened.state && farEnter.state.phase === 'BOSS_SLAIN_LOOTING');
check('enter without portal rejected', !enterTownPortal(loot1, { nowMs: 3000 }).ok);
check('enter wrong portal id rejected',
  !enterTownPortal(opened.state, { portalId: 'zzz', nowMs: 3000 }).ok);

// 이동만으로는(반경 밖) 귀환하지 않음
const movedFar = moveCharacter(opened.state, { characterPos: { x: 0, y: 0 }, nowMs: 3000 });
check('move outside radius stays looting', movedFar.ok
  && movedFar.state.phase === 'BOSS_SLAIN_LOOTING');

// walk-in: 무장된 포탈 반경 안으로 걸어 들어가면 귀환
const pp = opened.portal.portalPos;
const walked = moveCharacter(opened.state, { characterPos: { x: pp.x, y: pp.y }, nowMs: 4000 });
check('walk-in returns to town', walked.ok && walked.state.phase === 'RETURN_TO_TOWN'
  && walked.returnInfo.via === 'walk_in' && walked.state.transitionCount === 1);
check('walk-in loot warning + list kept', walked.warning === 'loot_remaining'
  && walked.remainingLoot.length === 3);
check('portal consumed after return', walked.state.portal === null
  && walked.state.usedPortalIds.p1 === true);

// 귀환 재전송 멱등: 전이 횟수 증가 없음
const enterDup = enterTownPortal(walked.state, { portalId: 'p1', nowMs: 5000 });
check('enter retransmit idempotent', enterDup.ok && enterDup.duplicate === true
  && enterDup.state.transitionCount === 1);
check('move after return rejected',
  !moveCharacter(walked.state, { characterPos: { x: 0, y: 0 }, nowMs: 5000 }).ok);
check('pickup after return rejected', !pickUpLoot(walked.state, { lootId: 'sword' }).ok);

// 명시 진입: 반경 안에서 버튼으로 귀환
const nearPos = { x: pp.x + 1, y: pp.y };
const movedNear = moveCharacter(opened.state, { characterPos: { x: pp.x + 5, y: pp.y }, nowMs: 3000 });
check('still looting before explicit', movedNear.state.phase === 'BOSS_SLAIN_LOOTING');
const explicit = enterTownPortal(opened.state, { portalId: 'p1', characterPos: nearPos, nowMs: 3000 });
check('explicit enter within radius returns', explicit.ok
  && explicit.state.phase === 'RETURN_TO_TOWN' && explicit.returnInfo.via === 'explicit');

// --- 처음부터 반경 안: 즉시 빨려 들어가지 않음(armed) ---
// 진입 반경을 크게 잡아 스폰 지점이 반경 안이 되게 한다.
const bigRadius = openTownPortal(loot1, { portalId: 'pBig', nowMs: 2000, entryRadius: 5 });
check('spawn inside radius is unarmed', bigRadius.ok && bigRadius.portal.armed === false);
const stillInside = moveCharacter(bigRadius.state, { characterPos: { x: 10, y: 10 }, nowMs: 3000 });
check('staying inside unarmed portal does not return',
  stillInside.ok && stillInside.state.phase === 'BOSS_SLAIN_LOOTING');
// 명시 진입은 무장 전에도 가능(유저 의도)
const explicitUnarmed = enterTownPortal(bigRadius.state, { portalId: 'pBig', nowMs: 3000 });
check('explicit enter works while unarmed', explicitUnarmed.ok
  && explicitUnarmed.state.phase === 'RETURN_TO_TOWN');
// 밖으로 나갔다 다시 들어오면 walk-in 발동
const steppedOut = moveCharacter(bigRadius.state, { characterPos: { x: 30, y: 30 }, nowMs: 3000 });
check('stepping out arms portal', steppedOut.state.portal.armed === true
  && steppedOut.state.phase === 'BOSS_SLAIN_LOOTING');
const steppedBack = moveCharacter(steppedOut.state, {
  characterPos: { x: bigRadius.portal.portalPos.x, y: bigRadius.portal.portalPos.y }, nowMs: 4000,
});
check('re-entering armed portal returns', steppedBack.state.phase === 'RETURN_TO_TOWN'
  && steppedBack.returnInfo.via === 'walk_in');

// --- 포탈 만료: 포탈만 닫히고 루팅 유지, 재오픈 가능, ID 재사용 불가 ---
const shortPortal = openTownPortal(loot1, { portalId: 'pShort', nowMs: 2000, durationMs: 1000 });
const expiredTick = tick(shortPortal.state, { nowMs: 3000 });
check('expiry closes portal only', expiredTick.ok && expiredTick.portalExpired === true
  && expiredTick.state.phase === 'BOSS_SLAIN_LOOTING' && expiredTick.state.portal === null);
const reopened = openTownPortal(expiredTick.state, { portalId: 'pNew', nowMs: 3000 });
check('reopen after expiry ok', reopened.ok);
check('expired portal id reuse rejected',
  !openTownPortal(expiredTick.state, { portalId: 'pShort', nowMs: 3000 }).ok);
const expiredEnter = enterTownPortal(shortPortal.state, {
  portalId: 'pShort',
  characterPos: { x: shortPortal.portal.portalPos.x, y: shortPortal.portal.portalPos.y },
  nowMs: 3000,
});
check('enter at expiry rejected, looting kept', !expiredEnter.ok
  && expiredEnter.reason === 'portal_expired'
  && expiredEnter.state.phase === 'BOSS_SLAIN_LOOTING' && expiredEnter.state.portal === null);
check('portal status inactive after expiry', getPortalStatus(expiredTick.state, 3000).active === false);

// 닫기: 멱등 + ID 재사용 불가
const closed = closeTownPortal(opened.state, { portalId: 'p1', nowMs: 3000 });
check('close ok, looting kept', closed.ok && closed.state.portal === null
  && closed.state.phase === 'BOSS_SLAIN_LOOTING');
const closeDup = closeTownPortal(closed.state, { portalId: 'p1', nowMs: 3000 });
check('close retransmit idempotent', closeDup.ok && closeDup.duplicate === true);
check('closed portal id reuse rejected',
  !openTownPortal(closed.state, { portalId: 'p1', nowMs: 3000 }).ok);

// --- 다음 조우: 귀환 후 새 보스 루팅 시작, 옛 조우 재사용 불가 ---
const nextBoss = enterBossSlainLooting(walked.state, {
  encounterId: 'boss-2', characterPos: { x: 1, y: 1 }, groundLoot: [], nowMs: 6000,
});
check('next encounter after return', nextBoss.ok
  && nextBoss.state.phase === 'BOSS_SLAIN_LOOTING' && nextBoss.state.transitionCount === 0);
check('old encounter reuse rejected', !enterBossSlainLooting(nextBoss.state, {
  encounterId: 'boss-1', characterPos: { x: 0, y: 0 }, nowMs: 7000,
}).ok);

// --- 오염 입력 거부(예외 없음, 원본 보존) ---
const badInputs = [
  () => enterBossSlainLooting(null, {}),
  () => enterBossSlainLooting(s0, null),
  () => enterBossSlainLooting(s0, { encounterId: '', characterPos: { x: 0, y: 0 } }),
  () => enterBossSlainLooting(s0, { encounterId: 'e', characterPos: { x: NaN, y: 0 } }),
  () => enterBossSlainLooting(s0, {
    encounterId: 'e', characterPos: { x: 0, y: 0 },
    groundLoot: [{ id: 'a' }, { id: 'a' }],
  }),
  () => enterBossSlainLooting(s0, {
    encounterId: 'e', characterPos: { x: 0, y: 0 },
    groundLoot: [{ id: 'a', silver: -1 }],
  }),
  () => enterBossSlainLooting(s0, {
    encounterId: 'e', characterPos: { x: 0, y: 0 },
    groundLoot: [{ id: 'a', silver: 'abc' }],
  }),
  () => openTownPortal(loot1, { portalId: 'p', entryRadius: 0 }),
  () => openTownPortal(loot1, { portalId: 'p', entryRadius: NaN }),
  () => openTownPortal(loot1, { portalId: 'p', durationMs: -5 }),
  () => openTownPortal(loot1, { portalId: 'p', blockedPositions: [{ x: 'a', y: 1 }] }),
  () => openTownPortal(loot1, { portalId: 'p', bounds: { minX: 5, maxX: 1, minY: 0, maxY: 1 } }),
  () => moveCharacter(loot1, { characterPos: { x: Infinity, y: 0 } }),
  () => pickUpLoot(loot1, { lootId: 42 }),
  () => tick(loot1, { nowMs: NaN }),
  () => enterTownPortal(opened.state, { nowMs: -1 }),
];
badInputs.forEach((fn, i) => {
  let r;
  try { r = fn(); } catch (e) { r = null; }
  check(`bad input ${i} rejected without throw`, r !== null && r.ok === false);
});

// 오염된 상태 거부
const corrupted = { ...loot1, autoAdvanceTimer: 12345 };
check('state with auto timer invalid', !validateTownPortalReturnState(corrupted).ok);
check('corrupted state rejected by ops', !tick(corrupted, { nowMs: 1 }).ok
  && tick(corrupted, { nowMs: 1 }).state === corrupted);
const corrupted2 = { ...opened.state, portal: { ...opened.state.portal, color: 'red' } };
check('non-blue portal invalid', !validateTownPortalReturnState(corrupted2).ok);
check('valid opened state passes validation', validateTownPortalReturnState(opened.state).ok);
check('valid returned state passes validation', validateTownPortalReturnState(walked.state).ok);

// 입력 무변경 스냅샷
const before = snap(opened.state);
moveCharacter(opened.state, { characterPos: { x: pp.x, y: pp.y }, nowMs: 4000 });
enterTownPortal(opened.state, { characterPos: nearPos, nowMs: 3000 });
tick(opened.state, { nowMs: 999999999 });
check('inputs never mutated', snap(opened.state) === before);

console.log(`town_portal_return: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
