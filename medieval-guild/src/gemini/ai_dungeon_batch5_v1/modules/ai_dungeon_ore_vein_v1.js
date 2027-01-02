// ai_dungeon_ore_vein_v1 v1.9.3 — 반복 던전 순수 모듈 (본편 미배선)
// v1.9.3 (#780 alias 소유권 P0, 닷 8114988620): 토큰만으로는 같은
//   토큰 재사용(A), 토큰 없는 성공 영수증 복사(B), readback
//   ownershipTokens 위조(C, digest 미결합)를 막지 못해 DROP이 2회
//   발행됐다. 영속 원장에 이벤트 발행권 single-claim 상태를 둔다:
//   착지는 eventClaims='unclaimed', DROP 확정 직전 같은 요청의
//   compareAndCommit 재호출이 원자적으로 'claimed'+claimAttemptId로
//   전이시켜야만 확정되며, 이미 다른 attempt가 claimed면 토큰이
//   같거나 없어도 무소유 확정(restore-only)이다. attemptId는 모듈이
//   step 호출마다 새로 발급해 exact attempt에 결속하고 성공 영수증과
//   readback(attemptIds/claimAttemptIds)에 함께 실리며, 소유 상태
//   전체는 ownershipDigest로 결합돼 토큰/claim만 바꾼 readback은
//   digest 불일치로 HOLD다. claim 증거가 없는 착지는 exact success
//   복사여도 확정하지 않는다. 정상 owner ack-loss와 pending resume은
//   unclaimed 상태에서 claim 전이를 거쳐 정확히 1회만 확정된다.
//   verified/applied=false 유지.
// v1.9.2 (#780 패자 응답 유실, 닷 8114083609): alias inner가 먼저
//   착지하고 outer CAS가 alreadyCommitted/ownership:other를 돌려줘도
//   호스트 래퍼가 그 응답을 버리고 throw/Promise/undefined로 바꾸면,
//   종전 indeterminate()가 착지 여부만 보고 outer를 recovered 확정해
//   DROP이 2회 발행됐다. 착지 증거는 이벤트 소유권 증거가 아니다:
//   호스트 readback은 receipt/day/revision 위치에 결속된
//   ownershipTokens를 함께 돌려줘야 하며, 사후 분류는 그 토큰으로
//   owner/other/unknown/none을 판정한다. other/unknown 착지는 응답
//   형태(throw/thenable/undefined/false/indeterminate/성공 복사)와
//   무관하게 DROP 없는 무소유 확정(패자 restore-only)이고, 소유권
//   증거가 전혀 없는(none) 모호한 응답은 recovered 확정이 아니라
//   indeterminate HOLD다. exact 토큰 owner의 ack-loss와 pending
//   resume만 1회 recovered 확정하며, 정확한 success 응답은 소유권
//   반대 증거가 없을 때만 확정한다. verified/applied=false 유지.
// v1.9.1 (#780 alias 교차 인스턴스, 닷 8092364110): 같은 파일을
//   normal+?alias로 import한 별도 모듈 인스턴스는 v1.9.0의 모듈 단위
//   선점을 공유하지 못한다. outer compareAndCommit이 alias step을 먼저
//   실행하면 inner DROP 뒤 outer 참조 CAS가 SAVE_REVISION_CONFLICT만
//   돌려줘 사후 착지를 자기 복원으로 오인, DROP이 2회 발행됐다.
//   참조 어댑터가 직접 판정한다: receipt와 함께 영속한 exact
//   ownershipToken이 일치할 때만 소유자 ack-loss 복원 확정이고, 토큰이
//   다르거나 없으면(unknown) alreadyCommitted:true+ownership
//   ('other'|'unknown')의 무소유 확정 응답으로 패자를 끝낸다. 착지
//   사실은 이 호출의 지급 권리가 아니며 패자 동기화는 restore-only만
//   허용된다. 토큰은 실행마다 유일하고 같은 실행의 재시도에서는
//   동일하게 유지해야 한다(hostReceipt.ownershipToken). pending 해소·
//   persist 사후 착지도 같은 토큰 대조를 거친다. verified/applied=
//   false, 실제 host CAS/본편/실기기 미검증, Draft 전용 유지.
// v1.9.0 (#780 이벤트 중복, 닷 8090419747): outer compareAndCommit
//   콜백 안에서 같은 account/day/tx의 stepOreVein을 참조 원장에 먼저
//   실행하면 inner confirmed+DROP 뒤 outer도 사후 착지를 자기 커밋으로
//   오인해 recovered confirmed+DROP을 재발행했다(revision/inventory는
//   1회 유지, 지급 이벤트만 2회). 영속 CAS 착지와 지급 이벤트 소유권을
//   구분한다: defeat_boss는 어떤 호스트 콜백(readback/compareAndCommit)
//   보다 먼저 동일 account/dungeon/receipt tx의 이벤트 소유권을 모듈
//   단위로 선점하고, 선점 중 재진입한 같은 tx 실행은 adapter alias·
//   원장 인스턴스가 달라도 DROP 없는 중복 거부(LEDGER_COMMIT_IN_PROGRESS)
//   로 끝낸다. 패자는 이후 깨끗한 착지 readback에서 중복 거부되거나
//   recoverOreVeinRewardState로 restore-only 동기화만 받는다. 호스트가
//   다른 실행자(다른 프로세스/모듈 복사본)의 승리를 아는 경우에는
//   alreadyCommitted:true로 명시해야 하며, 그 응답은 착지가 입증돼도
//   recovered DROP이 아니라 중복 거부다. 응답 유실(착지 후 throw/false,
//   alreadyCommitted 없음)은 종전대로 소유자 1회만 recovered 확정하고,
//   pending 해소·순차 동일 tx 경쟁도 같은 묶음으로 회귀 검증한다.
//   모듈 복사본/프로세스를 넘는 단일 실행은 호스트 잠금 의무이며 실제
//   영속 host CAS/본편/실기기는 미검증, verified/applied=false 유지.
// v1.8.2 (#780 동일 tx 재생, 닷 8089623060): 커밋 전 readback이
//   깨끗한 착지(pre.classification==='landed')를 입증하면 이미 지급이
//   끝난 동일 tx이므로 compareAndCommit 자체를 호출하지 않고 DROP 없는
//   중복 거부로 끝낸다. 종전에는 throw/indeterminate/thenable/불일치/
//   기존 성공 영수증 replay 응답이 사후 착지 증거와 결합돼 복제 초기
//   save에서 confirmed+DROP을 재발행했다. 자기 pending+착지 입증의
//   해소 예외만 같은 요청 호출을 허용하되, pending이 지워진 깨끗한
//   사후 readback에서 정확히 1회만 확정하고 이후 재생은 위 중복
//   거부로 막는다.
// v1.8.1 (#780 pending 경계, 닷 8089294495): 사후 readback에
//   recoveryRequired/pendingReceiptId가 남아 있으면 착지 분류만으로
//   confirmed/DROP을 주지 않는다. pending 검증은 단일 분류 함수
//   classifyCommitReadback에서 일괄 수행해 throw/indeterminate/정확한
//   success 응답 모두 indeterminate HOLD이며, recoverOreVeinRewardState도
//   미착지/착지 양쪽 모두 pending이면 확정/재시도 금지다. 해소는 정확히
//   같은 요청의 compareAndCommit이 pending을 지운 뒤 깨끗한 readback으로만
//   가능하다.
// v1.8.0 (#780 P0, 닷 8088482410): compareAndCommit이 실제로 착지한 뒤
//   호스트가 LEDGER_PERSIST_FAILED/SAVE_REVISION_CONFLICT/
//   LEDGER_COMMIT_IN_PROGRESS 같은 확정 거절 문자열로 false를 반환해도
//   그 문자열만으로 not_committed/retryable을 단정하던 모순을 차단한다.
//   커밋 호출 후 모든 부정 응답은 정본 readback이 우선한다: 이번 호출에서
//   착지한 동일 tx 입증 시 recovered 확정 1회, 미착지 입증+pending 없음
//   일 때만 not_committed, 그 외(readback 불가 포함)는 indeterminate
//   HOLD로 재시도를 금지한다. 커밋 전부터 착지해 있던 동일 tx의 중복
//   거절은 이번 시도가 새로 커밋하지 않았으므로 not_committed이되
//   retryable=false로 재지급/재시도를 모두 막는다.
// v1.7.0 (#780 P0, 닷 8087683767): revision 숫자만 같으면 서로 다른
//   원장 A/B의 이력이 섞이던 경로(state [A,C] vs 원장 [B,C])를 차단한다.
//   CAS 요청에 기존 receipt/day/inventory prefix 전체와 그 정본 digest를
//   실어 원장이 원자 연산 안에서 대조하게 하고, 커밋 전·후 readback도
//   같은 prefix에 결합한다. prefix/digest 불일치는 커밋 호출 전 또는
//   원장 내부에서 무변경 거부되며, 이미 착지했어도 prefix가 다르면
//   지급 확정 없이 indeterminate HOLD다. 아울러 compareAndCommit의
//   timeout 등 모호한 부정 결과는 반환값만으로 not_committed/retryable을
//   주지 않는다: readback이 착지를 입증하면 정확히 같은 tx만 recovered로
//   확정하고, 미착지를 입증할 때만 not_committed(안전 재시도), 어느 쪽도
//   입증 못 하면 indeterminate(재시도 금지)다.
// v1.6.0 (#780 P0): durableStore.write()가 false/예외인데 blob은 이미
//   저장돼 readback revision 1이 잔존하고, 호출자는 실패로 알아 재시도가
//   영구 conflict가 되던 경로를 차단한다. write/CAS 반환값만으로 확정하지
//   않고 커밋 직후 readback 증거로 세 가지를 구분한다:
//   confirmed(readback이 쓴 payload/receipt를 증명 -> 복원 동기화 후
//   정확히 1회 지급), not_committed(readback이 커밋 전 상태임을 증명 ->
//   안전 재시도 가능), indeterminate(readback이 어느 쪽도 증명 못 함 ->
//   무조건 재시도/재지급 금지, 원장 잠금 후 readback 해소 시에만 정확히
//   같은 요청의 복원 또는 recoverOreVeinRewardState로 동기화).
//   다중 writer 원자성은 durableStore.compareAndWrite(expected,next)
//   원자 CAS가 있을 때만 보장되며, legacy read/write는 단일 writer 전용이다.
//   실제 durable host CAS와 오두막 소비+save 원자 연동은 별도 미검증이며
//   가짜 PASS로 치지 않는다. 지급 확률(35%)·정본 정책 무변경,
//   verified/applied=false 유지.
export const MODULE_ID = 'ai_dungeon_ore_vein_v1';
export const VERSION = '1.9.3';

// Canonical IDs (main DUNGEON_META.ore_vein). Legacy aliases
// ('hidden_ore_vein' / 'rusty_pickaxe_giant' / 'wind_ripper_boots')
// are rejected fail-closed instead of being silently mapped.
export const DUNGEON_ID = 'ore_vein';
export const BOSS_ID = 'boss_rustpick';
export const UNIQUE_DROP_ID = 'wind_boots';
export const MAX_BLUE_ORE_NODES = 3;
export const UNIQUE_DROP_RATE = 0.35;

// 공통 영속 원장 계약 (호스트 구현 의무). 순수 모듈은 원장을 소유하지 않으며,
// defeat_boss는 아래 포트의 atomic compare-and-commit이 성공한 뒤에만
// DROP/보상 receipt를 확정한다. 복제된 초기 save 두 개가 같은 receiptId를
// 들고 와도, 먼저 커밋한 쪽만 지급되고 나머지는 revision 충돌 또는
// receipt/day 중복으로 무지급이다.
export const ORE_VEIN_LEDGER_CONTRACT = Object.freeze({
  contractId: 'ore-vein-reward-ledger-cas-v4',
  // 원장 레코드의 유일 키. 같은 계정·던전·day 또는 같은 receiptId의
  // 두 번째 커밋은 반드시 실패해야 한다 (DB unique 제약/트랜잭션 등).
  keyFields: Object.freeze(['accountId', 'dungeonId', 'dayKey', 'receiptId']),
  // compare 조건: revision 숫자만이 아니다. 원장의 현재 receiptIds/
  // dayKeys/inventory가 요청의 expectedReceiptIds/expectedDayKeys/
  // expectedInventory prefix와 원소 단위로 정확히 같고, 그 prefix의
  // 정본 digest(expectedLedgerDigest)까지 일치할 때만, 같은 원자 연산
  // 안에서 receipt/day 기록과 revision 증가(expected -> expected+1)가
  // 함께 커밋돼야 한다. revision만 같은 다른 원장(교차 원장)이나 갈라진
  // 이력은 LEDGER_PREFIX_MISMATCH로 무변경 거부해야 한다. 검사와 기록
  // 사이에 await/콜백 등 끼어들 지점이 있으면 계약 위반이다.
  compareFields: Object.freeze(['accountId', 'dungeonId', 'expectedSaveRevision',
    'expectedReceiptIds', 'expectedDayKeys', 'expectedInventory',
    'expectedLedgerDigest']),
  port: 'ports.rewardLedger.compareAndCommit(request{..., '
    + 'expectedReceiptIds, expectedDayKeys, expectedInventory, expectedLedgerDigest}) -> '
    + '{ ok:true, committed:true, inventoryCommitted:true, saveCommitted:true, '
    + 'accountId, dungeonId, dayKey, receiptId, grantedDropId, '
    + 'previousRevision, committedRevision, committedLedgerDigest, '
    + 'ownershipToken, attemptId, eventClaim, claimAttemptId } '
    + '| { ok:false, reason } (동기 반환)',
  transaction: 'CAS+inventory grant+save revision are one atomic commit; '
    + 'interrupt/refresh after commit replays receipt, never re-grants or loses drop',
  // 실패/롤백/예외/비동기(Promise) 반환/결과 불일치는 전부 무지급이며
  // 모듈 state는 바뀌지 않는다. 호스트는 실패한 커밋의 부분 기록을
  // 롤백해야 하고, 원장은 save 복제·프로세스 재시작에도 살아남는
  // 영속 저장소여야 한다 (메모리 전용 원장은 계약 테스트용일 뿐이다).
  onFailure: 'no-reward, state unchanged, host rolls back partial writes',
  persistence: 'host durable store required; in-memory reference is contract-test only',
  readback: 'ports.rewardLedger.readback({accountId,dungeonId}) -> '
    + '{ ok:true, accountId, dungeonId, revision, savedRevision, receiptIds, dayKeys, inventory, ownershipTokens, attemptIds, eventClaims, claimAttemptIds, ledgerDigest, ownershipDigest } '
    + 'canonical requery before/after commit and after restart, bound to the '
    + 'expected receipt/day/inventory prefix + digest; ownershipTokens, '
    + 'attemptIds, eventClaims and claimAttemptIds are parallel to '
    + 'receiptIds/dayKeys (same index = same account/dungeon/day/receipt/'
    + 'revision) and record which execution owns the DROP event for that '
    + 'receipt and whether its single emission claim is unclaimed or '
    + 'claimed; ownershipDigest binds the whole ownership/claim state so '
    + 'a readback that only rewrites ownershipTokens or eventClaims fails '
    + 'digest verification; prefix mismatch = '
    + 'no-change rejection before commit, unprovable after commit = HOLD, never re-grant',
  // 커밋 결과는 세 가지뿐이며 반환값이 아니라 readback 증거가 결정한다.
  commitOutcomes: Object.freeze(['confirmed', 'not_committed', 'indeterminate']),
  // 커밋 호출 후 부정 응답은 사유가 확정 거절 문자열이어도 그 자체로
  // not_committed가 아니다 (실제로 착지한 뒤 false를 반환하는 호스트
  // 모순이 가능하다). readback이 이번 호출에서 착지한 동일 tx를 입증하면
  // recovered 확정 1회, 미착지를 입증하고 pending이 없을 때만
  // not_committed, 그 외(readback 불가 포함)에는 indeterminate로 잠가
  // 재시도를 금지한다. 명시적 indeterminate 응답은 미착지 readback만으로
  // 풀지 않으며 복원 경로로만 해소한다.
  ambiguousNegative: 'every negative after a commit call (definitive '
    + 'rejection strings included) is decided by canonical readback, never '
    + 'by the reason string: proof this call landed the exact tx = '
    + 'recovered confirm once, proof of non-landing with no pending = '
    + 'not_committed, otherwise indeterminate (no retry)',
  // 참조 원장의 durableStore 명시 계약: read()는 string|null(빈 저장소)만,
  // write(string)는 동기 성공 시 정확히 true만 반환해야 한다. 다만
  // false/undefined/예외인데 blob이 이미 저장된 모호한 결과는 실패로
  // 단정하지 않는다: 직후 readback이 쓴 payload(또는 receipt/day/
  // inventory 증거)를 보이면 confirmed로 복원 동기화하고, 커밋 전
  // payload를 보이면 not_committed(안전 재시도), 손상/읽기 실패/제3의
  // 상태라 어느 쪽도 증명 못 하면 indeterminate로 잠근다. Promise 등
  // 비동기 반환은 동기 계약 위반이며, 호스트는 지연 착지를 보장 없이
  // 남겨선 안 된다 (그럴 수 있으면 원자 CAS/트랜잭션이 필수다).
  durableStore: 'synchronous {read()->string|null, write(string)->true}; '
    + 'ambiguous write return is decided by immediate readback proof: '
    + 'landed payload = confirmed+recovered sync, pre-commit payload = '
    + 'not_committed (safe retry), unprovable = indeterminate (locked, '
    + 'never unconditional retry or re-grant)',
  // 다중 writer 원자성: compareAndWrite(expectedRaw, nextPayload)는
  // 현재 blob이 expectedRaw와 같을 때만 한 원자 연산으로 교체하고
  // 정확히 true, 다르면 아무것도 쓰지 않고 정확히 false를 반환해야
  // 한다. false인데 저장된 경우도 readback 증거가 우선한다. CAS가 없는
  // legacy read/write 참조 원장은 단일 writer 전용이며, 동시 writer의
  // lost-update를 막지 못한다.
  atomicCas: 'durableStore.compareAndWrite(expectedRaw, nextPayload)->true|false '
    + 'atomic swap required for multi-writer; legacy read/write is single-writer only',
  // 미확정 복원: indeterminate 뒤에는 같은 요청을 무조건 재전송해
  // 재지급받지 않는다. readback이 해소되면 정확히 같은 요청 1회만
  // recovered로 확정되거나, 재시작 후에는 recoverOreVeinRewardState가
  // readback 증거(revision+1, receipt/day prefix, inventory)로 state를
  // 동기화한다 (DROP 이벤트 재발행 없음, 이미 복원된 state는 재지급 불가).
  recovery: 'indeterminate/pending (recoveryRequired or pendingReceiptId on '
    + 'readback) -> no confirm and no retry from classification alone, on '
    + 'either the commit or recoverOreVeinRewardState path, landed or not; '
    + 'only the exact request compareAndCommit clearing pending followed by '
    + 'a clean readback confirms once; a clean pre-commit landed readback '
    + 'is a same-tx replay: compareAndCommit is not called at all and the '
    + 'result is a duplicate rejection with no DROP re-emission, whatever '
    + 'response shape (throw/indeterminate/success-replay/negative) the '
    + 'host would have returned; no re-grant',
  // 단일 실행/이벤트 소유권: 영속 CAS가 착지했다는 사실과 DROP 이벤트를
  // 발행할 권리는 별개다. 동일 account/dungeon/receipt tx는 한 번에
  // 하나의 실행만 소유할 수 있다. 같은 모듈 인스턴스 안에서는
  // stepOreVein이 호스트 콜백 전에 tx를 선점해, compareAndCommit/
  // readback 콜백 속 재진입 실행(adapter alias·원장 인스턴스 무관)을
  // DROP 없는 LEDGER_COMMIT_IN_PROGRESS 중복 거부로 끝낸다. 모듈
  // 복사본/프로세스를 넘는 동시 실행은 호스트가 같은 키로 직렬화
  // (single-flight 잠금)해야 하며, 다른 실행자가 이미 이긴 것을 아는
  // 호스트는 부정 응답에 alreadyCommitted:true를 실어 패자임을 명시해야
  // 한다. 그 경우 착지가 입증돼도 recovered DROP이 아니라 중복
  // 거부이며, 패자 state 동기화는 recoverOreVeinRewardState의
  // restore-only 경로(DROP 없음)만 허용된다. alreadyCommitted 없는
  // 착지 후 throw/false는 소유자의 응답 유실로 보고 정확히 1회만
  // recovered 확정한다.
  singleFlight: 'host must serialize the same accountId+dungeonId+receiptId '
    + 'across adapter aliases, module copies and processes; in one module '
    + 'instance stepOreVein claims the tx before any host callback and a '
    + 'reentrant same-tx execution is rejected LEDGER_COMMIT_IN_PROGRESS '
    + 'with no DROP, whatever alias or ledger instance it uses',
  eventOwnership: 'only the tx owner emits DROP; a loser gets a duplicate '
    + 'rejection or restore-only recoverOreVeinRewardState sync, never a '
    + 'second DROP. A negative CAS response carrying alreadyCommitted:true '
    + 'means another executor won: even with landed readback it is a '
    + 'duplicate rejection, not a recovered grant. Landed-then-throw/false '
    + 'without that flag is the owner losing its response and confirms '
    + 'exactly once; the reference adapter persists an exact '
    + 'ownershipToken (hostReceipt.ownershipToken, unique per execution, '
    + 'reused verbatim on that execution retry) beside each receipt: a '
    + 'same receipt/day/revision conflict with a matching token is the '
    + 'owner ack-loss recovery, a different or missing token returns '
    + 'alreadyCommitted:true with ownership other/unknown as a '
    + 'definitive no-ownership response, and landing alone never grants '
    + 'this call payout rights (restore-only sync for the loser). The '
    + 'same ownership verdict is re-derived from readback ownershipTokens '
    + 'after every commit call, so a host wrapper that discards the '
    + 'alreadyCommitted response and throws, returns a Promise, or '
    + 'returns undefined/false/an indeterminate or copied success still '
    + 'cannot turn the loser into a recovered DROP: other/unknown '
    + 'landing is a duplicate rejection, an ambiguous response with no '
    + 'ownership evidence at all is an indeterminate HOLD, and only an '
    + 'exact-token owner ack-loss or pending resume confirms recovered '
    + 'exactly once. Single-claim (v1.9.3): landing alone never emits; '
    + 'the ledger persists eventClaims unclaimed on landing and the '
    + 'confirming step must atomically transition it to claimed with its '
    + 'exact attemptId (module-issued per step call, echoed in the '
    + 'success receipt) via a second compareAndCommit of the same '
    + 'request before any DROP is emitted. A receipt already claimed by '
    + 'another attempt is a duplicate/restore-only loser even when the '
    + 'ownershipToken is identical or null on both sides, and a copied '
    + 'success receipt bound to another attemptId/token/claim never '
    + 'confirms. Landed readback without claim evidence or with a stale '
    + 'ownershipDigest is an indeterminate HOLD, never a grant. The '
    + 'ownershipToken must be host-issued unique per execution and bound '
    + 'to the exact attempt; reusing one token across executions does '
    + 'not create a second emission right',
  // 미검증 범위 명시: 참조 원장 통과는 실제 호스트 영속 CAS나 오두막
  // 소비+save 원자 연동의 검증이 아니다.
  unverified: Object.freeze([
    'real durable host CAS (DB unique/transaction)',
    'cross-process/module-copy single-flight lock for the same tx',
    'legacy read/write multi-writer atomicity (compareAndWrite CAS required)',
    'cabin receipt consumption + save atomic integration',
    'real-device / main wiring',
  ]),
  verified: false,
  applied: false,
});

const BOSS_PATTERNS = new Set(['idle', 'pickaxe_slam_telegraph', 'defeated']);
const RECEIPT_FIELDS = [
  'receiptId', 'accountId', 'dungeonId', 'bossId', 'dayKey', 'canonicalDay',
  'seed', 'roll', 'grantedDropId', 'saveRevision',
];
const STATE_FIELDS = [
  'moduleId', 'version', 'accountId', 'saveRevision', 'dungeonId', 'dayKey',
  'canonicalDay', 'highestCanonicalDay', 'seed', 'blueOreMined', 'bossId',
  'bossPattern', 'bossDefeated', 'drops', 'dailyCompleted', 'rewardReceipts',
  'uniqueDropGranted',
];
const ACCOUNT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

// 지급 이벤트 소유권 선점 집합 (accountId|dungeonId|receiptId).
// defeat_boss 커밋이 진행 중인 tx만 담기며, 호스트 콜백(readback/
// compareAndCommit) 안에서 같은 tx가 재진입하면 adapter alias나 원장
// 인스턴스가 달라도 패자로 거부해 DROP 중복 발행을 막는다. 순차
// 재시도/응답 유실 복원/pending 해소는 선점이 풀린 뒤라 영향이 없고,
// 모듈 복사본/프로세스를 넘는 단일 실행은 호스트 계약 의무다.
const inFlightRewardTxs = new Set();

// exact attempt 결속: step 호출마다 모듈이 새로 발급한다. 호스트가
// 같은 ownershipToken을 재사용하거나 성공 영수증을 복사해도 attempt가
// 달라 claim 소유자를 구분할 수 있다 (alias 별도 인스턴스 포함).
let attemptCounter = 0;
function newAttemptId() {
  attemptCounter += 1;
  let rand = '';
  try {
    rand = globalThis.crypto?.randomUUID?.() ?? '';
  } catch { rand = ''; }
  if (!rand) {
    rand = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
      + `-${Math.random().toString(36).slice(2)}`;
  }
  return `att-${attemptCounter}-${rand}`.slice(0, 128);
}

function isValidAccountId(accountId) {
  return typeof accountId === 'string' && ACCOUNT_ID_RE.test(accountId);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Canonical day keys are exactly `day_<positive integer>` with no leading
// zeros, so one calendar day has exactly one key and days compare
// monotonically by their integer. Aliases such as `day_01` are invalid,
// which closes the alias-reset re-grant path.
export function canonicalDayOf(dayKey) {
  if (typeof dayKey !== 'string') return null;
  const match = /^day_([1-9]\d*)$/.exec(dayKey);
  if (!match) return null;
  const day = Number(match[1]);
  return Number.isSafeInteger(day) ? day : null;
}

function isValidSeed(seed) {
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;
}

// Content-based drop roll: FNV-1a over the full dungeon/boss/seed/dayKey
// string, so same-length day keys (day_1 vs day_2) roll independently
// instead of sharing the old length-only seed. Deterministic in [0, 1);
// a drop is rolled when roll < UNIQUE_DROP_RATE (0.35).
export function uniqueDropRoll(seed, dayKey) {
  if (!isValidSeed(seed) || canonicalDayOf(dayKey) === null) return null;
  const text = `${DUNGEON_ID}:${BOSS_ID}:${seed}:${dayKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return mulberry32(hash >>> 0)();
}

// Reads one own data property exactly once via its descriptor. Accessors
// are never invoked, inherited properties are ignored, and throwing or
// revoked Proxies fail closed. Callers must use only the returned snapshot
// value, never re-read the source object, so a Proxy cannot present one
// value during validation and another during use.
function readOwnValue(obj, key) {
  if (obj === null || typeof obj !== 'object') return { ok: false, reason: 'INVALID_OBJECT' };
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(obj, key);
  } catch {
    return { ok: false, reason: 'PROXY_TRAP_ERROR' };
  }
  if (!desc) return { ok: true, exists: false, value: undefined };
  if (typeof desc.get === 'function' || typeof desc.set === 'function') {
    return { ok: false, reason: 'ACCESSOR_FORBIDDEN' };
  }
  return { ok: true, exists: true, value: desc.value };
}

// Snapshots the named own data fields of a plain (non-array) object once.
// Returns null on any accessor, Proxy trap, or missing required field.
function snapshotFields(obj, fields, { requireAll = true } = {}) {
  if (obj === null || typeof obj !== 'object') return null;
  let isArray;
  try {
    isArray = Array.isArray(obj);
  } catch {
    return null;
  }
  if (isArray) return null;
  const snapshot = {};
  for (const field of fields) {
    const read = readOwnValue(obj, field);
    if (!read.ok || (requireAll && !read.exists)) return null;
    snapshot[field] = read.value;
  }
  return snapshot;
}

// Snapshots an array's elements once via descriptors; holes, accessors,
// and Proxy traps fail closed. Returns fresh plain values only.
function snapshotArray(value, maxLength) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch {
    return null;
  }
  if (!isArray) return null;
  const lengthRead = readOwnValue(value, 'length');
  if (!lengthRead.ok || !lengthRead.exists) return null;
  const length = lengthRead.value;
  if (!Number.isSafeInteger(length) || length < 0 || length > maxLength) return null;
  const items = [];
  for (let i = 0; i < length; i += 1) {
    const read = readOwnValue(value, String(i));
    if (!read.ok || !read.exists) return null;
    items.push(read.value);
  }
  return items;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  const keys = Object.keys(value);
  for (let i = 0; i < keys.length; i += 1) deepFreeze(value[keys[i]]);
  return value;
}

function fail(reason, ledgerReason = undefined, extras = undefined) {
  return deepFreeze({
    ok: false, moduleId: MODULE_ID, version: VERSION, reason,
    ...(typeof ledgerReason === 'string' && ledgerReason ? { ledgerReason } : {}),
    ...(extras && typeof extras === 'object' ? extras : {}),
    verified: false, applied: false,
  });
}

function arraysEqual(a, b) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

// 정본 원장 digest: account/dungeon/revision과 receipt/day/inventory
// prefix 전체를 canonical JSON으로 묶은 FNV-1a 64-bit 지문이다. 암호학적
// 서명이 아니라 이력 결합용이며, 권위는 prefix 원소 대조 자체에 있다.
// revision이 같아도 이력이 다르면 digest가 달라 교차 원장을 가려낸다.
function computeLedgerDigest(accountId, revision, receiptIds, dayKeys, inventory) {
  const text = JSON.stringify(
    [accountId, DUNGEON_ID, revision, receiptIds, dayKeys, inventory],
  );
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

// 소유 상태 digest: prefix 이력에 ownershipTokens/attemptIds/
// eventClaims/claimAttemptIds 전체를 결합한다. readback이 토큰이나
// claim만 바꿔 쓰면(닷 8114988620 C) 이 digest와 어긋나 HOLD다.
function computeOwnershipDigest(accountId, revision, receiptIds, dayKeys,
  inventory, ownershipTokens, attemptIds, eventClaims, claimAttemptIds) {
  const text = JSON.stringify(
    ['ownership-v1', accountId, DUNGEON_ID, revision, receiptIds, dayKeys,
      inventory, ownershipTokens, attemptIds, eventClaims, claimAttemptIds],
  );
  let hash = 0xcbf29ce484222325n;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return hash.toString(16).padStart(16, '0');
}

function isTokenOrNull(x) {
  return x === null || (typeof x === 'string' && !!x && x.length <= 128);
}

// 호스트가 readback 소유 상태 결합에 쓸 정본 digest. 입력은 descriptor
// snapshot으로만 읽고 형식이 어긋나면 null이다.
export function oreVeinOwnershipDigest(accountId, revision, receiptIds,
  dayKeys, inventory, ownershipTokens, attemptIds, eventClaims,
  claimAttemptIds) {
  if (!isValidAccountId(accountId)
    || !Number.isSafeInteger(revision) || revision < 0) return null;
  const receipts = snapshotArray(receiptIds, 100000);
  const days = snapshotArray(dayKeys, 100000);
  const items = snapshotArray(inventory, 1);
  const tokens = snapshotArray(ownershipTokens, 100000);
  const attempts = snapshotArray(attemptIds, 100000);
  const claims = snapshotArray(eventClaims, 100000);
  const claimAttempts = snapshotArray(claimAttemptIds, 100000);
  if (!receipts || !days || !items || !tokens || !attempts || !claims
    || !claimAttempts
    || receipts.length !== revision || days.length !== revision
    || tokens.length !== revision || attempts.length !== revision
    || claims.length !== revision || claimAttempts.length !== revision
    || receipts.some((x) => typeof x !== 'string' || !x || x.length > 128)
    || days.some((x) => canonicalDayOf(x) === null)
    || items.some((x) => x !== UNIQUE_DROP_ID)
    || tokens.some((x) => !isTokenOrNull(x))
    || attempts.some((x) => !isTokenOrNull(x))
    || claimAttempts.some((x) => !isTokenOrNull(x))
    || claims.some((x) => x !== 'unclaimed' && x !== 'claimed')) return null;
  return computeOwnershipDigest(accountId, revision, receipts, days, items,
    tokens, attempts, claims, claimAttempts);
}

// 호스트가 CAS/readback 결합에 쓸 정본 digest. 입력은 descriptor
// snapshot으로만 읽고(getter/Proxy 방어), 형식이 어긋나면 null이다.
export function oreVeinLedgerDigest(accountId, revision, receiptIds, dayKeys, inventory) {
  if (!isValidAccountId(accountId)
    || !Number.isSafeInteger(revision) || revision < 0) return null;
  const receipts = snapshotArray(receiptIds, 100000);
  const days = snapshotArray(dayKeys, 100000);
  const items = snapshotArray(inventory, 1);
  if (!receipts || !days || !items
    || receipts.length !== revision || days.length !== revision
    || receipts.some((x) => typeof x !== 'string' || !x || x.length > 128)
    || days.some((x) => canonicalDayOf(x) === null)
    || items.some((x) => x !== UNIQUE_DROP_ID)) return null;
  return computeLedgerDigest(accountId, revision, receipts, days, items);
}

// Validates one persisted reward receipt against the state seed and the
// unique grants that precede it. The roll is recomputed from content, so a
// forged or edited receipt (wrong roll, duplicate unique, wrong day) is
// inconsistent with the snapshot and rejected.
function snapshotReceipt(raw, stateSeed, uniqueAlreadyGranted, accountId, expectedRevision) {
  const receipt = snapshotFields(raw, RECEIPT_FIELDS);
  if (!receipt) return null;
  const {
    receiptId, dungeonId, bossId, dayKey, canonicalDay, seed, roll, grantedDropId,
    saveRevision,
  } = receipt;
  if (typeof receiptId !== 'string' || !receiptId || receiptId.length > 128) return null;
  // 영속 원장 바인딩: receipt는 이 계정의 것이어야 하고, 커밋 revision이
  // 1부터 순서대로 이어져야 한다 (복제/편집된 이력은 여기서 탈락).
  if (!isValidAccountId(accountId) || receipt.accountId !== accountId) return null;
  if (saveRevision !== expectedRevision) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  if (seed !== stateSeed) return null;
  if (roll !== uniqueDropRoll(seed, dayKey)) return null;
  const expectedGrant = roll < UNIQUE_DROP_RATE && !uniqueAlreadyGranted
    ? UNIQUE_DROP_ID
    : null;
  if (grantedDropId !== expectedGrant) return null;
  return {
    receiptId, accountId, dungeonId, bossId, dayKey, canonicalDay, seed, roll,
    grantedDropId, saveRevision,
  };
}

// Takes one consistent, fully validated snapshot of `state`. Every field
// is read exactly once through its descriptor and all cross-field
// invariants are checked on that snapshot; anything else fails closed
// with INVALID_STATE. Returns fresh plain objects, so freezing the output
// never freezes (or aliases) caller-owned state.
function snapshotState(state) {
  const snap = snapshotFields(state, STATE_FIELDS);
  if (!snap) return null;
  const {
    moduleId, version, accountId, saveRevision, dungeonId, dayKey, canonicalDay,
    highestCanonicalDay, seed, blueOreMined, bossId, bossPattern, bossDefeated,
    dailyCompleted, uniqueDropGranted,
  } = snap;
  if (moduleId !== MODULE_ID || version !== VERSION) return null;
  if (accountId !== null && !isValidAccountId(accountId)) return null;
  if (!Number.isSafeInteger(saveRevision) || saveRevision < 0) return null;
  if (dungeonId !== DUNGEON_ID || bossId !== BOSS_ID) return null;
  if (canonicalDayOf(dayKey) === null || canonicalDayOf(dayKey) !== canonicalDay) return null;
  // The monotonic watermark only ever advances together with the current
  // day (daily_reset is the sole day transition), so they must agree.
  if (highestCanonicalDay !== canonicalDay) return null;
  if (!isValidSeed(seed)) return null;
  if (!Number.isInteger(blueOreMined) || blueOreMined < 0 || blueOreMined > MAX_BLUE_ORE_NODES) {
    return null;
  }
  if (!BOSS_PATTERNS.has(bossPattern)) return null;
  if (typeof bossDefeated !== 'boolean' || typeof dailyCompleted !== 'boolean') return null;
  if (dailyCompleted !== bossDefeated) return null;
  if ((bossPattern === 'defeated') !== bossDefeated) return null;
  if (typeof uniqueDropGranted !== 'boolean') return null;

  const rawReceipts = snapshotArray(snap.rewardReceipts, 100000);
  if (!rawReceipts) return null;
  const rewardReceipts = [];
  const seenReceiptIds = new Set();
  let uniqueGranted = false;
  let previousDay = 0;
  for (const raw of rawReceipts) {
    const receipt = snapshotReceipt(
      raw, seed, uniqueGranted, accountId, rewardReceipts.length + 1,
    );
    if (!receipt) return null;
    if (seenReceiptIds.has(receipt.receiptId)) return null;
    seenReceiptIds.add(receipt.receiptId);
    if (receipt.canonicalDay <= previousDay || receipt.canonicalDay > canonicalDay) return null;
    previousDay = receipt.canonicalDay;
    if (receipt.grantedDropId === UNIQUE_DROP_ID) uniqueGranted = true;
    rewardReceipts.push(receipt);
  }
  if (uniqueGranted !== uniqueDropGranted) return null;
  // saveRevision은 원장 커밋 횟수와 1:1이다. 보상 이력이 있는데 revision이
  // 어긋나거나 계정이 바인딩되지 않은 save는 인정하지 않는다.
  if (saveRevision !== rewardReceipts.length) return null;
  if (rewardReceipts.length > 0 && accountId === null) return null;

  const todayReceipt = rewardReceipts.find((r) => r.canonicalDay === canonicalDay) ?? null;
  if (bossDefeated !== (todayReceipt !== null)) return null;

  const drops = snapshotArray(snap.drops, 1);
  if (!drops) return null;
  const expectedDrops = todayReceipt?.grantedDropId ? [todayReceipt.grantedDropId] : [];
  if (drops.length !== expectedDrops.length || drops[0] !== expectedDrops[0]) return null;

  return {
    moduleId,
    version,
    accountId,
    saveRevision,
    dungeonId,
    dayKey,
    canonicalDay,
    highestCanonicalDay,
    seed,
    blueOreMined,
    bossId,
    bossPattern,
    bossDefeated,
    drops,
    dailyCompleted,
    rewardReceipts,
    uniqueDropGranted,
  };
}

export function createOreVeinState(dayKey = 'day_1', seed = 7201, options = undefined) {
  const canonicalDay = canonicalDayOf(dayKey);
  if (canonicalDay === null) return fail('INVALID_DAY_KEY');
  if (!isValidSeed(seed)) return fail('INVALID_SEED');
  // 계정 바인딩: 보상 커밋의 원장 키에 쓰인다. 바인딩 없는 state는
  // 채굴/리셋만 가능하고 defeat 보상은 fail-closed로 막힌다.
  let accountId = null;
  if (options !== undefined) {
    const opts = snapshotFields(options, ['accountId']);
    if (!opts || !isValidAccountId(opts.accountId)) return fail('INVALID_ACCOUNT_ID');
    accountId = opts.accountId;
  }
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    state: {
      moduleId: MODULE_ID,
      version: VERSION,
      accountId,
      saveRevision: 0,
      dungeonId: DUNGEON_ID,
      dayKey,
      canonicalDay,
      highestCanonicalDay: canonicalDay,
      seed,
      blueOreMined: 0,
      bossId: BOSS_ID,
      bossPattern: 'idle',
      bossDefeated: false,
      drops: [],
      dailyCompleted: false,
      rewardReceipts: [],
      uniqueDropGranted: false,
    },
  });
}

// 계약 테스트용 참조 구현. 동기 실행이라 검사-기록 사이가 원자적이지만
// 메모리에만 있어 영속성이 없다 — 실제 호스트는 같은 compare-and-commit
// 의미를 영속 저장소(유일 제약 + 트랜잭션 등)로 구현해야 하며, 이 참조
// 구현을 본편 원장으로 쓰면 안 된다 (verified/applied=false).
export function createOreVeinRewardLedgerReference(durableStore = undefined) {
  // durableStore: 동기 {read()->string|null, write(string)->true} 또는
  // 원자 {read(), compareAndWrite(expectedRaw,next)->true|false} 주입 시
  // 커밋마다 영속화하고 새 인스턴스가 복원한다 (재시작/재접속 시뮬레이션).
  // 없으면 메모리 전용 계약 테스트용이다. 손상된 영속 데이터는 빈 원장으로
  // 시작하지 않고 corrupt로 표시돼 커밋/readback 모두 fail-closed다.
  let accounts = new Map(); // `${accountId}|${dungeonId}` -> record
  let corrupt = false;
  let lastRaw = null; // 마지막으로 검증한 durable blob 원문 (CAS expected)
  // 미확정 커밋: write 결과가 모호하고 readback이 착지/미착지를 증명하지
  // 못한 상태. 해소될 때까지 모든 커밋을 잠가 덮어쓰기·재지급을 막는다.
  let pending = null; // {payload, previousPayload, info}
  // 착지가 readback으로 증명됐지만 호출자에게 아직 확정 응답을 주지 못한
  // 커밋. 정확히 같은 요청의 재시도 1회만 recovered로 확정되고, 다른
  // 커밋은 복원 완료 전까지 LEDGER_RECOVERY_REQUIRED로 잠긴다.
  let unacknowledged = null; // info
  // pending 해소 결과 착지는 했으나 소유권이 내 실행의 것이 아님이
  // 확정된 tx. 같은 요청이 다시 오면 무소유 확정 응답을 돌려준다.
  let lastAlreadyCommitted = null; // info
  let inFlight = false; // store 콜백 재진입 가드
  const cloneAccounts = (src) => new Map([...src.entries()].map(([k, r]) => [k, {
    revision: r.revision, savedRevision: r.savedRevision,
    receiptIds: new Set(r.receiptIds), dayKeys: new Set(r.dayKeys),
    inventory: [...r.inventory],
    ownershipTokens: [...(r.ownershipTokens ?? Array(r.revision).fill(null))],
    attemptIds: [...(r.attemptIds ?? Array(r.revision).fill(null))],
    eventClaims: [...(r.eventClaims ?? Array(r.revision).fill('claimed'))],
    claimAttemptIds: [...(r.claimAttemptIds ?? Array(r.revision).fill(null))],
  }]));
  const serialize = (src) => JSON.stringify([...src.entries()].map(([k, r]) => [k, {
    revision: r.revision, savedRevision: r.savedRevision,
    receiptIds: [...r.receiptIds], dayKeys: [...r.dayKeys], inventory: [...r.inventory],
    ownershipTokens: [...(r.ownershipTokens ?? Array(r.revision).fill(null))],
    attemptIds: [...(r.attemptIds ?? Array(r.revision).fill(null))],
    eventClaims: [...(r.eventClaims ?? Array(r.revision).fill('claimed'))],
    claimAttemptIds: [...(r.claimAttemptIds ?? Array(r.revision).fill(null))],
  }]));
  // 영속 payload 엄격 검증: 구조가 조금이라도 어긋나면 null(손상).
  const parseStore = (raw) => {
    if (raw === null) return new Map();
    if (typeof raw !== 'string' || !raw) return null;
    let rows;
    try { rows = JSON.parse(raw); } catch { return null; }
    if (!Array.isArray(rows)) return null;
    const out = new Map();
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2) return null;
      const [key, r] = row;
      if (typeof key !== 'string' || out.has(key)) return null;
      const sep = key.lastIndexOf('|');
      if (sep <= 0 || key.slice(sep + 1) !== DUNGEON_ID
        || !isValidAccountId(key.slice(0, sep))) return null;
      if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
      if (!Number.isSafeInteger(r.revision) || r.revision < 0
        || r.savedRevision !== r.revision) return null;
      if (!Array.isArray(r.receiptIds) || !Array.isArray(r.dayKeys)
        || !Array.isArray(r.inventory)) return null;
      if (r.receiptIds.length !== r.revision || r.dayKeys.length !== r.revision) return null;
      if (r.receiptIds.some((x) => typeof x !== 'string' || !x || x.length > 128)
        || new Set(r.receiptIds).size !== r.receiptIds.length) return null;
      let prevDay = 0;
      for (const d of r.dayKeys) {
        const day = canonicalDayOf(d);
        if (day === null || day <= prevDay) return null;
        prevDay = day;
      }
      if (r.inventory.length > 1
        || r.inventory.some((x) => x !== UNIQUE_DROP_ID)) return null;
      // 소유권 토큰: receipt와 나란히 영속한다. 구 payload(필드 없음)는
      // 소유권 unknown(null)으로 복원해 어떤 호출자에게도 지급 권리를
      // 주지 않는다. 필드가 있으면 revision과 길이가 정확히 같고 각
      // 항목은 null 또는 비어 있지 않은 문자열이어야 한다.
      let ownershipTokens;
      if (r.ownershipTokens === undefined) {
        ownershipTokens = Array(r.revision).fill(null);
      } else {
        if (!Array.isArray(r.ownershipTokens)
          || r.ownershipTokens.length !== r.revision
          || r.ownershipTokens.some((x) => !isTokenOrNull(x))) return null;
        ownershipTokens = [...r.ownershipTokens];
      }
      // single-claim 상태: 구 payload(필드 없음)는 이미 발행됐을 수
      // 있으므로 claimed로 복원해 재발행을 막는다. 필드가 있으면
      // revision과 길이가 정확히 같아야 하고 unclaimed에 claim
      // attempt가 붙어 있으면 손상이다.
      const parallel = (value, legacy) => {
        if (value === undefined) return legacy;
        if (!Array.isArray(value) || value.length !== r.revision) return null;
        return [...value];
      };
      const attemptIds = parallel(r.attemptIds, Array(r.revision).fill(null));
      const eventClaims = parallel(r.eventClaims,
        Array(r.revision).fill('claimed'));
      const claimAttemptIds = parallel(r.claimAttemptIds,
        Array(r.revision).fill(null));
      if (!attemptIds || !eventClaims || !claimAttemptIds
        || attemptIds.some((x) => !isTokenOrNull(x))
        || claimAttemptIds.some((x) => !isTokenOrNull(x))
        || eventClaims.some((x) => x !== 'unclaimed' && x !== 'claimed')
        || eventClaims.some((x, i) => x === 'unclaimed'
          && claimAttemptIds[i] !== null)) return null;
      out.set(key, {
        revision: r.revision, savedRevision: r.savedRevision,
        receiptIds: new Set(r.receiptIds), dayKeys: new Set(r.dayKeys),
        inventory: [...r.inventory], ownershipTokens,
        attemptIds, eventClaims, claimAttemptIds,
      });
    }
    return out;
  };
  const getStoreFn = (method) => {
    try {
      if (!durableStore || (typeof durableStore !== 'object' && typeof durableStore !== 'function')) {
        return { ok: false, fn: null };
      }
      const fn = durableStore[method];
      return { ok: true, fn: typeof fn === 'function' ? fn : null, present: fn !== undefined };
    } catch { return { ok: false, fn: null }; }
  };
  const callStoreFn = (fn, args) => {
    try {
      const out = fn.apply(durableStore, args);
      if (out !== null && (typeof out === 'object' || typeof out === 'function')) {
        const thenDesc = Object.getOwnPropertyDescriptor(out, 'then');
        if (thenDesc && !('value' in thenDesc)) return { ok: false };
        if (typeof out.then === 'function') return { ok: false }; // 비동기 금지
      }
      return { ok: true, value: out };
    } catch { return { ok: false }; }
  };
  const callStore = (method, args = []) => {
    const got = getStoreFn(method);
    if (!got.ok || !got.fn) return { ok: false };
    return callStoreFn(got.fn, args);
  };
  // 정본 재조회 1회: raw + 엄격 검증된 parsed + canonical 직렬화.
  const readParsed = () => {
    const read = callStore('read');
    if (!read.ok) return { ok: false };
    const parsed = parseStore(read.value);
    if (!parsed) return { ok: false, raw: read.value };
    return { ok: true, raw: read.value, parsed, canonical: serialize(parsed) };
  };
  // 이 커밋이 원장에 착지했다는 증거: 기존 prefix(receipt/day/inventory)가
  // 그대로 이어지고 expected 위치에 정확히 이 receipt/day가 있으며
  // revision이 그 이상이고 inventory가 커밋 후 상태와 정확히 같다.
  // revision과 이번 receipt만 같고 prefix가 다른 교차 원장은 증거가 아니다.
  const commitProof = (parsed, info) => {
    const record = parsed.get(`${info.accountId}|${DUNGEON_ID}`);
    if (!record || record.revision < info.nextSaveRevision) return false;
    const receiptIds = [...record.receiptIds];
    const dayKeys = [...record.dayKeys];
    if (!arraysEqual(receiptIds.slice(0, info.expectedSaveRevision),
      info.expectedReceiptIds)) return false;
    if (!arraysEqual(dayKeys.slice(0, info.expectedSaveRevision),
      info.expectedDayKeys)) return false;
    if (receiptIds[info.expectedSaveRevision] !== info.receiptId) return false;
    if (dayKeys[info.expectedSaveRevision] !== info.dayKey) return false;
    const afterInventory = info.expectedInventory.includes(UNIQUE_DROP_ID)
      || info.grantedDropId === UNIQUE_DROP_ID ? [UNIQUE_DROP_ID] : [];
    return arraysEqual(record.inventory, afterInventory);
  };
  const sameCommit = (req, info) => req.accountId === info.accountId
    && req.dayKey === info.dayKey && req.receiptId === info.receiptId
    && req.expectedSaveRevision === info.expectedSaveRevision
    && req.nextSaveRevision === info.nextSaveRevision
    && req.grantedDropId === info.grantedDropId
    && arraysEqual(req.expectedReceiptIds, info.expectedReceiptIds)
    && arraysEqual(req.expectedDayKeys, info.expectedDayKeys)
    && arraysEqual(req.expectedInventory, info.expectedInventory)
    && req.expectedLedgerDigest === info.expectedLedgerDigest
    && (req.ownershipToken ?? null) === (info.ownershipToken ?? null);
  // 착지한 receipt의 영속 소유권 판정. exact 토큰 일치만 소유자이고,
  // 토큰 불일치는 다른 실행자, 어느 한쪽이라도 없으면 unknown이다.
  // unknown은 지급 권리가 아니라 restore-only 동기화만 허용된다.
  const ownershipOf = (parsed, info) => {
    const record = parsed.get(`${info.accountId}|${DUNGEON_ID}`);
    const stored = record?.ownershipTokens?.[info.expectedSaveRevision] ?? null;
    const mine = info.ownershipToken ?? null;
    if (stored !== null && mine !== null) return stored === mine ? 'owner' : 'other';
    return 'unknown';
  };
  // 영속 single-claim 상태. claimed인 receipt는 claimAttempt가 이
  // exact attempt일 때만 같은 발행권의 재확인이고, 그 외에는 토큰이
  // 같거나 없어도 이미 발행된 패자다 (닷 8114988620 A/B).
  const claimOf = (parsed, info) => {
    const record = parsed.get(`${info.accountId}|${DUNGEON_ID}`);
    const idx = info.expectedSaveRevision;
    return {
      claim: record?.eventClaims?.[idx] ?? 'claimed',
      claimAttemptId: record?.claimAttemptIds?.[idx] ?? null,
      attemptId: record?.attemptIds?.[idx] ?? null,
    };
  };
  const claimVerdict = (parsed, info) => {
    const { claim, claimAttemptId } = claimOf(parsed, info);
    if (claim !== 'claimed') return 'unclaimed';
    return claimAttemptId !== null && claimAttemptId === (info.attemptId ?? null)
      ? 'claimed-mine' : 'claimed-other';
  };
  // 정본 재조회: durableStore가 있으면 매 커밋/readback 전에 다시 읽어
  // 검증된 상태만 채택한다. 손상이면 corrupt로 잠근다.
  const refresh = () => {
    if (!durableStore) return !corrupt;
    const read = readParsed();
    if (!read.ok) { corrupt = true; return false; }
    accounts = read.parsed;
    lastRaw = read.raw;
    corrupt = false;
    return true;
  };
  // 미확정 커밋 해소 시도. readback 증거로만 판정한다:
  // 착지 증명 -> unacknowledged로 동기화, 미착지 증명 -> 잠금 해제,
  // 그 외(손상/읽기 실패/제3의 상태) -> indeterminate 유지.
  const resolvePending = () => {
    if (!pending) return 'none';
    const read = readParsed();
    if (!read.ok) return 'indeterminate';
    if (read.canonical === pending.payload || commitProof(read.parsed, pending.info)) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      const { info, payload } = pending;
      pending = null;
      // payload 원문 일치는 토큰까지 포함한 내 write의 착지다. 그 외
      // 착지는 영속 토큰이 exact 일치할 때만 소유자 복원이고, 토큰이
      // 다르거나 없으면 다른 실행자의 착지/소유권 unknown이라
      // unacknowledged 확정 기회를 주지 않는 무소유 확정으로 해소한다.
      if (read.canonical !== payload
        && ownershipOf(read.parsed, info) !== 'owner'
        && !(claimOf(read.parsed, info).attemptId !== null
          && claimOf(read.parsed, info).attemptId === (info.attemptId ?? null)
          && (info.ownershipToken ?? null) === null)) {
        lastAlreadyCommitted = info;
        return 'already_committed';
      }
      unacknowledged = info;
      return 'landed';
    }
    if (read.canonical === pending.previousPayload) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      pending = null;
      return 'not_committed';
    }
    return 'indeterminate';
  };
  const notCommitted = (reason, retryable) => deepFreeze({
    ok: false, reason, outcome: 'not_committed', commitOutcome: 'not_committed',
    retryable, recoveryRequired: false, recovered: false,
  });
  // 무소유 확정 응답: 같은 tx가 이미 착지했지만 이 호출은 소유자가
  // 아니다. 착지 사실만으로 recovered/DROP 권리를 주지 않으며,
  // 호출자 state 동기화는 restore-only 복원 경로만 허용된다.
  const alreadyCommitted = (info, ownership) => deepFreeze({
    ok: false, reason: 'RECEIPT_ALREADY_COMMITTED',
    outcome: 'not_committed', commitOutcome: 'not_committed',
    retryable: false, recoveryRequired: false, recovered: false,
    alreadyCommitted: true, ownership,
    accountId: info.accountId, dungeonId: DUNGEON_ID, dayKey: info.dayKey,
    receiptId: info.receiptId,
    previousRevision: info.expectedSaveRevision,
    committedRevision: info.nextSaveRevision,
  });
  const indeterminate = (info) => deepFreeze({
    ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE',
    outcome: 'indeterminate', commitOutcome: 'indeterminate',
    retryable: false, recoveryRequired: true, recovered: false,
    accountId: info.accountId, dungeonId: DUNGEON_ID, dayKey: info.dayKey,
    receiptId: info.receiptId, previousRevision: info.expectedSaveRevision,
    pendingRevision: info.nextSaveRevision,
  });
  const confirmed = (req, recovered, claimState = 'unclaimed', claimAttemptId = null) => deepFreeze({
    ok: true,
    committed: true,
    inventoryCommitted: true,
    saveCommitted: true,
    outcome: 'confirmed',
    commitOutcome: 'confirmed',
    recovered,
    retryable: false,
    recoveryRequired: false,
    grantedDropId: req.grantedDropId,
    accountId: req.accountId,
    dungeonId: req.dungeonId,
    dayKey: req.dayKey,
    receiptId: req.receiptId,
    previousRevision: req.expectedSaveRevision,
    committedRevision: req.nextSaveRevision,
    ownershipToken: req.ownershipToken ?? null,
    attemptId: req.attemptId ?? null,
    eventClaim: claimState,
    claimAttemptId,
    committedLedgerDigest: computeLedgerDigest(
      req.accountId, req.nextSaveRevision,
      [...req.expectedReceiptIds, req.receiptId],
      [...req.expectedDayKeys, req.dayKey],
      req.expectedInventory.includes(UNIQUE_DROP_ID)
        || req.grantedDropId === UNIQUE_DROP_ID ? [UNIQUE_DROP_ID] : [],
    ),
  });
  // 영속화 + 확정 판정. write/CAS 반환값은 증거가 아니다:
  // - readback이 쓴 payload/착지 증거를 보이면 confirmed (false/예외인데
  //   저장된 경우도 복원 동기화해 정확히 1회만 확정한다)
  // - readback이 커밋 전 payload를 보이면 not_committed (안전 재시도)
  // - 원자 CAS가 false이고 readback이 제3의(동시 writer) 상태면
  //   not_committed CAS 충돌로 최신 상태에 동기화한다 (lost-update 금지)
  // - 그 외에는 indeterminate로 잠그고 덮어쓰지 않는다
  const persist = (snapshot, info) => {
    if (!durableStore) return { outcome: 'confirmed', recovered: false };
    const payload = serialize(accounts);
    const previousPayload = serialize(snapshot);
    const cas = getStoreFn('compareAndWrite');
    if (!cas.ok) {
      accounts = snapshot;
      return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
    }
    let mode;
    let written;
    if (cas.present) {
      if (!cas.fn) {
        accounts = snapshot;
        return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
      }
      mode = 'cas';
      written = callStoreFn(cas.fn, [lastRaw, payload]);
    } else {
      mode = 'write';
      written = callStore('write', [payload]);
    }
    const cleanReturn = written.ok && written.value === true;
    const read = readParsed();
    if (read.ok && (read.canonical === payload || commitProof(read.parsed, info))) {
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      // payload 원문 일치(토큰 포함)나 exact 토큰 일치만 내 착지다.
      // 다른 실행자가 같은 tx를 먼저 착지시킨 경우 토큰이 다르거나
      // 없어 무소유 확정으로 끝낸다 (사후 착지 != 지급 권리).
      if (read.canonical !== payload
        && ownershipOf(read.parsed, info) !== 'owner'
        && !(claimOf(read.parsed, info).attemptId !== null
          && claimOf(read.parsed, info).attemptId === (info.attemptId ?? null)
          && (info.ownershipToken ?? null) === null)) {
        return { outcome: 'already_committed',
          ownership: ownershipOf(read.parsed, info) };
      }
      return { outcome: 'confirmed', recovered: !cleanReturn || read.canonical !== payload };
    }
    if (read.ok && read.canonical === previousPayload) {
      accounts = snapshot;
      lastRaw = read.raw;
      return { outcome: 'not_committed', reason: 'LEDGER_PERSIST_FAILED', retryable: true };
    }
    if (mode === 'cas' && written.ok && written.value === false && read.ok) {
      // 원자 CAS 불일치: 동시 writer의 상태를 덮지 않고 그쪽에 동기화한다.
      accounts = read.parsed;
      lastRaw = read.raw;
      corrupt = false;
      return { outcome: 'not_committed', reason: 'LEDGER_CAS_CONFLICT', retryable: false };
    }
    pending = { payload, previousPayload, info };
    accounts = snapshot;
    return { outcome: 'indeterminate' };
  };
  if (durableStore) refresh();
  // single-claim 전이: 착지한 receipt의 발행권을 이 exact attempt로
  // 원자적으로 claimed로 바꾼 뒤에만 확정 응답을 준다. 이미 다른
  // attempt가 claimed면 토큰 동일/부재와 무관하게 무소유 확정이다.
  const claimTransition = (req, info) => {
    const verdict = claimVerdict(accounts, info);
    const ownership = ownershipOf(accounts, info);
    if (verdict === 'claimed-mine'
      && (ownership === 'owner'
        || ((info.ownershipToken ?? null) === null
          && (accounts.get(`${info.accountId}|${DUNGEON_ID}`)
            ?.ownershipTokens?.[info.expectedSaveRevision] ?? null) === null))) {
      return confirmed(req, true, 'claimed', req.attemptId ?? null);
    }
    if (verdict === 'claimed-other') {
      return alreadyCommitted(info,
        ownership === 'owner' ? 'claimed' : ownership);
    }
    const bothNull = (info.ownershipToken ?? null) === null
      && (accounts.get(`${info.accountId}|${DUNGEON_ID}`)
        ?.ownershipTokens?.[info.expectedSaveRevision] ?? null) === null;
    if (ownership !== 'owner' && !bothNull) {
      return alreadyCommitted(info, ownership);
    }
    const snapshot = cloneAccounts(accounts);
    const record = accounts.get(`${info.accountId}|${DUNGEON_ID}`);
    const idx = info.expectedSaveRevision;
    record.eventClaims = [...(record.eventClaims
      ?? Array(record.revision).fill('claimed'))];
    record.claimAttemptIds = [...(record.claimAttemptIds
      ?? Array(record.revision).fill(null))];
    record.eventClaims[idx] = 'claimed';
    record.claimAttemptIds[idx] = req.attemptId ?? null;
    const claimInfo = { ...info, attemptId: req.attemptId ?? null };
    const result = persist(snapshot, claimInfo);
    if (result.outcome === 'confirmed') {
      return confirmed(req, true, 'claimed', req.attemptId ?? null);
    }
    if (result.outcome === 'already_committed') {
      return alreadyCommitted(claimInfo, result.ownership);
    }
    if (result.outcome === 'indeterminate') return indeterminate(claimInfo);
    return notCommitted(result.reason, result.retryable);
  };
  const commitInner = (req) => {
    // 미확정/미확인 커밋이 있으면 새 커밋보다 복원이 먼저다.
    if (pending && resolvePending() === 'indeterminate') {
      return indeterminate(pending.info);
    }
    if (lastAlreadyCommitted) {
      const info = lastAlreadyCommitted;
      lastAlreadyCommitted = null;
      if (sameCommit(req, info)) {
        return alreadyCommitted(info,
          ownershipOf(accounts, info) === 'other' ? 'other' : 'unknown');
      }
    }
    if (unacknowledged) {
      if (!sameCommit(req, unacknowledged)) {
        return deepFreeze({
          ok: false, reason: 'LEDGER_RECOVERY_REQUIRED',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          retryable: false, recoveryRequired: true, recovered: false,
          pendingReceiptId: unacknowledged.receiptId,
        });
      }
      // 정확히 같은 요청: 착지 증거를 다시 확인한 뒤 1회만 확정한다.
      if (durableStore) {
        const read = readParsed();
        if (!read.ok || !commitProof(read.parsed, unacknowledged)) {
          return indeterminate(unacknowledged);
        }
        accounts = read.parsed;
        lastRaw = read.raw;
        corrupt = false;
      }
      const info = { ...unacknowledged, attemptId: req.attemptId ?? null };
      unacknowledged = null;
      // pending resume도 발행권 claim 전이를 거쳐야만 확정된다.
      return claimTransition(req, info);
    }
    // 손상된 영속 기록 위에서는 어떤 기록도 하지 않는다 (fail-closed).
    if (!refresh()) return notCommitted('LEDGER_STORE_CORRUPT', false);
    const key = `${req.accountId}|${req.dungeonId}`;
    const existing = accounts.get(key);
    const record = existing
      ? cloneAccounts(new Map([[key, existing]])).get(key)
      : { revision: 0, receiptIds: new Set(), dayKeys: new Set(), inventory: [],
        savedRevision: 0, ownershipTokens: [], attemptIds: [],
        eventClaims: [], claimAttemptIds: [] };
    // 같은 receipt/day가 expected 위치에 이미 착지한 exact tx 충돌은
    // revision 충돌로 뭉개지 않는다 (닷 8092364110): 영속 토큰이
    // exact 일치하면 소유자 ack-loss 복원 확정 1회, 다르거나 없으면
    // alreadyCommitted 무소유 확정으로 패자를 끝낸다. alias 별도 모듈
    // 인스턴스가 먼저 착지시킨 경우도 여기서 패자로 확정된다.
    const reqInfo = {
      accountId: req.accountId, dayKey: req.dayKey, receiptId: req.receiptId,
      expectedSaveRevision: req.expectedSaveRevision,
      nextSaveRevision: req.nextSaveRevision, grantedDropId: req.grantedDropId,
      expectedReceiptIds: req.expectedReceiptIds,
      expectedDayKeys: req.expectedDayKeys,
      expectedInventory: req.expectedInventory,
      expectedLedgerDigest: req.expectedLedgerDigest,
      ownershipToken: req.ownershipToken ?? null,
      attemptId: req.attemptId ?? null,
    };
    if (commitProof(accounts, reqInfo)) {
      // 착지 재호출 = 발행권 claim 전이 시도다. unclaimed+소유자만
      // claimed로 전이해 확정하고, claimed-other는 패자다.
      return claimTransition(req, reqInfo);
    }
    // compare: 복제 save의 stale revision, 이미 커밋된 receiptId/day는
    // 전부 여기서 막힌다. 아래 기록까지 동기 구간이라 원자적이다.
    if (req.expectedSaveRevision !== record.revision) {
      return notCommitted('SAVE_REVISION_CONFLICT', false);
    }
    // revision이 같아도 이력이 다르면 다른 원장이다: 기존 receipt/day/
    // inventory prefix와 정본 digest가 전부 일치할 때만 이어서 커밋하고,
    // 불일치는 어떤 기록도 하지 않고 거부한다 (교차 원장 무변경 거부).
    if (!arraysEqual([...record.receiptIds], req.expectedReceiptIds)
      || !arraysEqual([...record.dayKeys], req.expectedDayKeys)
      || !arraysEqual(record.inventory, req.expectedInventory)
      || computeLedgerDigest(req.accountId, record.revision,
        [...record.receiptIds], [...record.dayKeys], record.inventory)
        !== req.expectedLedgerDigest) {
      return notCommitted('LEDGER_PREFIX_MISMATCH', false);
    }
    if (record.receiptIds.has(req.receiptId)) {
      return notCommitted('RECEIPT_ALREADY_COMMITTED', false);
    }
    if (record.dayKeys.has(req.dayKey)) {
      return notCommitted('DAY_ALREADY_COMMITTED', false);
    }
    if (req.inventoryGrant !== req.grantedDropId
      || req.saveCommit !== req.nextSaveRevision) {
      return notCommitted('TRANSACTION_FIELDS_MISMATCH', false);
    }
    // 커밋 전 스냅샷: 미착지가 증명되면 기존 inventory 포함 전체가
    // 그대로다 (부분 기록·기존 아이템 삭제 금지).
    const snapshot = cloneAccounts(accounts);
    record.receiptIds.add(req.receiptId);
    record.dayKeys.add(req.dayKey);
    record.ownershipTokens = [...(record.ownershipTokens ?? []),
      req.ownershipToken ?? null];
    record.attemptIds = [...(record.attemptIds ?? []), req.attemptId ?? null];
    record.eventClaims = [...(record.eventClaims ?? []), 'unclaimed'];
    record.claimAttemptIds = [...(record.claimAttemptIds ?? []), null];
    if (req.grantedDropId && !record.inventory.includes(req.grantedDropId)) {
      record.inventory.push(req.grantedDropId);
    }
    record.revision = req.nextSaveRevision;
    record.savedRevision = req.nextSaveRevision;
    accounts.set(key, record);
    const info = {
      accountId: req.accountId, dayKey: req.dayKey, receiptId: req.receiptId,
      expectedSaveRevision: req.expectedSaveRevision,
      nextSaveRevision: req.nextSaveRevision, grantedDropId: req.grantedDropId,
      expectedReceiptIds: [...req.expectedReceiptIds],
      expectedDayKeys: [...req.expectedDayKeys],
      expectedInventory: [...req.expectedInventory],
      expectedLedgerDigest: req.expectedLedgerDigest,
      ownershipToken: req.ownershipToken ?? null,
      attemptId: req.attemptId ?? null,
    };
    const result = persist(snapshot, info);
    if (result.outcome === 'confirmed') {
      return confirmed(req, result.recovered, 'unclaimed', null);
    }
    if (result.outcome === 'already_committed') {
      return alreadyCommitted(info, result.ownership);
    }
    if (result.outcome === 'indeterminate') return indeterminate(info);
    return notCommitted(result.reason, result.retryable);
  };
  return Object.freeze({
    compareAndCommit(request) {
      const req = snapshotFields(request, [
        'contractId', 'accountId', 'dungeonId', 'bossId', 'dayKey',
        'canonicalDay', 'receiptId', 'expectedSaveRevision',
        'nextSaveRevision', 'grantedDropId', 'roll', 'inventoryGrant', 'saveCommit',
        'expectedReceiptIds', 'expectedDayKeys', 'expectedInventory',
        'expectedLedgerDigest',
      ]);
      const tokenSnap = snapshotFields(request, ['ownershipToken', 'attemptId'],
        { requireAll: false });
      if (req && tokenSnap) {
        req.ownershipToken = tokenSnap.ownershipToken ?? null;
        req.attemptId = tokenSnap.attemptId ?? null;
      }
      if (!req || !tokenSnap || req.contractId !== ORE_VEIN_LEDGER_CONTRACT.contractId
        || !isValidAccountId(req.accountId) || req.dungeonId !== DUNGEON_ID
        || req.bossId !== BOSS_ID || canonicalDayOf(req.dayKey) !== req.canonicalDay
        || typeof req.receiptId !== 'string' || !req.receiptId || req.receiptId.length > 128
        || !Number.isSafeInteger(req.expectedSaveRevision) || req.expectedSaveRevision < 0
        || req.nextSaveRevision !== req.expectedSaveRevision + 1
        || (req.ownershipToken !== undefined && req.ownershipToken !== null
          && (typeof req.ownershipToken !== 'string' || !req.ownershipToken
            || req.ownershipToken.length > 128))
        || (req.attemptId !== undefined && req.attemptId !== null
          && (typeof req.attemptId !== 'string' || !req.attemptId
            || req.attemptId.length > 128))
        || (req.grantedDropId !== null && req.grantedDropId !== UNIQUE_DROP_ID)) {
        return notCommitted('LEDGER_REQUEST_INVALID', false);
      }
      // prefix는 descriptor snapshot으로만 읽는다 (getter/Proxy 방어).
      // 길이=revision, receipt 유일, day 엄격 증가+오늘보다 과거,
      // inventory는 unique 최대 1개, digest는 prefix 정본과 일치해야 한다.
      const expectedReceiptIds = snapshotArray(req.expectedReceiptIds, 100000);
      const expectedDayKeys = snapshotArray(req.expectedDayKeys, 100000);
      const expectedInventory = snapshotArray(req.expectedInventory, 1);
      if (!expectedReceiptIds || !expectedDayKeys || !expectedInventory
        || expectedReceiptIds.length !== req.expectedSaveRevision
        || expectedDayKeys.length !== req.expectedSaveRevision
        || expectedReceiptIds.some((x) => typeof x !== 'string' || !x || x.length > 128)
        || new Set(expectedReceiptIds).size !== expectedReceiptIds.length
        || expectedReceiptIds.includes(req.receiptId)
        || expectedInventory.some((x) => x !== UNIQUE_DROP_ID)
        || (req.grantedDropId === UNIQUE_DROP_ID
          && expectedInventory.includes(UNIQUE_DROP_ID))
        || typeof req.expectedLedgerDigest !== 'string'
        || !/^[0-9a-f]{16}$/.test(req.expectedLedgerDigest)
        || req.expectedLedgerDigest !== computeLedgerDigest(
          req.accountId, req.expectedSaveRevision,
          expectedReceiptIds, expectedDayKeys, expectedInventory)) {
        return notCommitted('LEDGER_REQUEST_INVALID', false);
      }
      let previousPrefixDay = 0;
      for (const prefixDayKey of expectedDayKeys) {
        const prefixDay = canonicalDayOf(prefixDayKey);
        if (prefixDay === null || prefixDay <= previousPrefixDay
          || prefixDay >= req.canonicalDay) {
          return notCommitted('LEDGER_REQUEST_INVALID', false);
        }
        previousPrefixDay = prefixDay;
      }
      req.expectedReceiptIds = expectedReceiptIds;
      req.expectedDayKeys = expectedDayKeys;
      req.expectedInventory = expectedInventory;
      // store 콜백이 같은 원장으로 재진입하면 stale 상태로 커밋하지 않는다.
      if (inFlight) return notCommitted('LEDGER_COMMIT_IN_PROGRESS', true);
      inFlight = true;
      try {
        return commitInner(req);
      } finally {
        inFlight = false;
      }
    },
    readback(query) {
      const q = snapshotFields(query, ['accountId', 'dungeonId']);
      if (!q || !isValidAccountId(q.accountId) || q.dungeonId !== DUNGEON_ID) {
        return deepFreeze({ ok: false, reason: 'READBACK_QUERY_INVALID',
          outcome: 'not_committed', commitOutcome: 'not_committed' });
      }
      if (inFlight) {
        return deepFreeze({ ok: false, reason: 'LEDGER_COMMIT_IN_PROGRESS',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true });
      }
      // 미확정 커밋은 readback으로 먼저 해소한다. 해소 전에는 revision을
      // 확정값처럼 보여주지 않는다.
      if (pending && resolvePending() === 'indeterminate') {
        return indeterminate(pending.info);
      }
      if (!pending && !refresh()) {
        return deepFreeze({ ok: false, reason: 'LEDGER_STORE_CORRUPT',
          outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true });
      }
      const record = accounts.get(`${q.accountId}|${q.dungeonId}`);
      const recovery = unacknowledged
        ? { outcome: 'indeterminate', commitOutcome: 'indeterminate',
          recoveryRequired: true, pendingReceiptId: unacknowledged.receiptId }
        : { outcome: 'confirmed', commitOutcome: 'confirmed', recoveryRequired: false };
      if (!record) {
        return deepFreeze({ ok: true, accountId: q.accountId, dungeonId: q.dungeonId,
          revision: 0, savedRevision: 0, receiptIds: [], dayKeys: [], inventory: [],
          ownershipTokens: [], attemptIds: [], eventClaims: [],
          claimAttemptIds: [],
          ledgerDigest: computeLedgerDigest(q.accountId, 0, [], [], []),
          ownershipDigest: computeOwnershipDigest(q.accountId, 0, [], [], [],
            [], [], [], []),
          ...recovery });
      }
      return deepFreeze({ ok: true, accountId: q.accountId, dungeonId: q.dungeonId,
        revision: record.revision, savedRevision: record.savedRevision,
        receiptIds: [...record.receiptIds], dayKeys: [...record.dayKeys],
        inventory: [...record.inventory],
        ownershipTokens: [...(record.ownershipTokens
          ?? Array(record.revision).fill(null))],
        attemptIds: [...(record.attemptIds
          ?? Array(record.revision).fill(null))],
        eventClaims: [...(record.eventClaims
          ?? Array(record.revision).fill('claimed'))],
        claimAttemptIds: [...(record.claimAttemptIds
          ?? Array(record.revision).fill(null))],
        ledgerDigest: computeLedgerDigest(q.accountId, record.revision,
          [...record.receiptIds], [...record.dayKeys], record.inventory),
        ownershipDigest: computeOwnershipDigest(q.accountId, record.revision,
          [...record.receiptIds], [...record.dayKeys], record.inventory,
          [...(record.ownershipTokens ?? Array(record.revision).fill(null))],
          [...(record.attemptIds ?? Array(record.revision).fill(null))],
          [...(record.eventClaims ?? Array(record.revision).fill('claimed'))],
          [...(record.claimAttemptIds ?? Array(record.revision).fill(null))]),
        ...recovery });
    },
  });
}

// 호스트 receipt 검증 (defeat/recovery 공용). state snapshot 기준으로만
// 대조하며, replay 여부는 호출자가 구분한다.
function validateHostReceipt(snap, rawHostReceipt) {
  if (rawHostReceipt === undefined || rawHostReceipt === null) {
    return { reason: 'HOST_RECEIPT_REQUIRED' };
  }
  const host = snapshotFields(
    rawHostReceipt,
    ['receiptId', 'accountId', 'dungeonId', 'bossId', 'dayKey', 'expectedSaveRevision'],
  );
  // ownershipToken: 실행마다 유일하고 같은 실행 재시도에서는 동일한
  // 호스트 발급 토큰(선택). 없으면 소유권 unknown으로 취급돼, 이미
  // 착지한 tx에 대해서는 지급 권리가 아니라 restore-only만 허용된다.
  const tokenSnap = snapshotFields(rawHostReceipt, ['ownershipToken'],
    { requireAll: false });
  if (!host || !tokenSnap || typeof host.receiptId !== 'string'
    || !host.receiptId || host.receiptId.length > 128
    || (tokenSnap.ownershipToken !== undefined
      && tokenSnap.ownershipToken !== null
      && (typeof tokenSnap.ownershipToken !== 'string'
        || !tokenSnap.ownershipToken
        || tokenSnap.ownershipToken.length > 128))) {
    return { reason: 'INVALID_HOST_RECEIPT' };
  }
  host.ownershipToken = tokenSnap.ownershipToken ?? null;
  if (snap.accountId === null || host.accountId !== snap.accountId) {
    return { reason: 'HOST_RECEIPT_ACCOUNT_MISMATCH' };
  }
  if (host.expectedSaveRevision !== snap.saveRevision) {
    return { reason: 'SAVE_REVISION_CONFLICT' };
  }
  if (host.dayKey !== snap.dayKey) return { reason: 'HOST_RECEIPT_DAY_MISMATCH' };
  if (host.dungeonId !== DUNGEON_ID) return { reason: 'HOST_RECEIPT_DUNGEON_MISMATCH' };
  if (host.bossId !== BOSS_ID) return { reason: 'HOST_RECEIPT_BOSS_MISMATCH' };
  return { host };
}

function ledgerFromPorts(ports) {
  const portsSnap = snapshotFields(ports, ['rewardLedger'], { requireAll: false });
  const ledger = portsSnap?.rewardLedger;
  if (!ledger || (typeof ledger !== 'object' && typeof ledger !== 'function')) return null;
  return ledger;
}

// 원장 readback 1회 호출 + 엄격 검증. 실패는 확정/미확정을 구분해
// 돌려준다: 원장이 indeterminate라고 명시하면 그 사유를 그대로 살리고,
// 그 외 손상/불일치는 증거가 없으므로 indeterminate HOLD다.
function callLedgerReadback(ledger, accountId) {
  let fn;
  try { fn = ledger.readback; } catch {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  if (typeof fn !== 'function') {
    return { ok: false, reason: 'LEDGER_READBACK_REQUIRED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  let result;
  try { result = fn.call(ledger, deepFreeze({ accountId, dungeonId: DUNGEON_ID })); }
  catch {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  if (isThenable(result)) {
    return { ok: false, reason: 'LEDGER_READBACK_FAILED', commitOutcome: 'indeterminate', recoveryRequired: true };
  }
  const parsed = parseReadbackResult(result, accountId);
  if (parsed) return { ok: true, parsed };
  const res = snapshotFields(result, ['ok', 'reason', 'outcome', 'commitOutcome'],
    { requireAll: false });
  const ledgerReason = res && typeof res.reason === 'string'
    && /^[A-Z][A-Z0-9_]*$/.test(res.reason) ? res.reason : undefined;
  return {
    ok: false,
    reason: ledgerReason ?? 'LEDGER_READBACK_MISMATCH',
    ledgerReason,
    commitOutcome: 'indeterminate',
    recoveryRequired: true,
  };
}

// 정본 재조회: 커밋 직후/재시작 후 호스트 원장 readback을 대조한다.
// then getter 예외·비동기·필드 불일치는 전부 HOLD(ok:false)로 격리하고,
// 미확정 커밋이 남아 있으면 recoveryRequired로 구분해 보여준다.
export function readOreVeinLedgerState(ports, accountId) {
  if (!isValidAccountId(accountId)) return fail('INVALID_ACCOUNT_ID');
  const ledger = ledgerFromPorts(ports);
  if (!ledger) return fail('REWARD_LEDGER_REQUIRED');
  const read = callLedgerReadback(ledger, accountId);
  if (!read.ok) {
    return fail(read.reason, read.ledgerReason, {
      commitOutcome: read.commitOutcome, recoveryRequired: true, retryable: false,
    });
  }
  const { parsed } = read;
  return deepFreeze({ ok: true, moduleId: MODULE_ID, version: VERSION,
    accountId, dungeonId: DUNGEON_ID, revision: parsed.revision,
    receiptIds: parsed.receiptIds, dayKeys: parsed.dayKeys,
    inventory: parsed.inventory, ledgerDigest: parsed.ledgerDigest,
    ...(parsed.ownershipTokens ? {
      ownershipTokens: parsed.ownershipTokens,
      attemptIds: parsed.attemptIds,
      eventClaims: parsed.eventClaims,
      claimAttemptIds: parsed.claimAttemptIds,
      ownershipDigest: parsed.ownershipDigest,
    } : {}),
    commitOutcome: parsed.recoveryRequired ? 'indeterminate' : 'confirmed',
    recoveryRequired: parsed.recoveryRequired,
    ...(parsed.pendingReceiptId ? { pendingReceiptId: parsed.pendingReceiptId } : {}),
    verified: false, applied: false });
}

// 재시작/응답 유실 후 readback 복원 동기화. 무조건 재지급이 아니다:
// readback이 revision+1, 기존 receipt/day prefix, 이번 receipt/day,
// inventory까지 정확히 증명할 때만 state를 그 커밋으로 동기화하며
// DROP 이벤트를 재발행하지 않는다 (inventory는 원장에 이미 1회 커밋됨).
// readback이 미착지를 증명하면 not_committed(안전 재시도), 그 외에는
// indeterminate HOLD로 어떤 지급도 하지 않는다.
export function recoverOreVeinRewardState(state, input, ports = undefined) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { host, reason } = validateHostReceipt(snap, inputSnap.hostReceipt);
  if (!host) return fail(reason);
  if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
    return fail('REWARD_ALREADY_RECOVERED', undefined, {
      commitOutcome: 'confirmed', recovered: false, retryable: false,
      recoveryRequired: false,
    });
  }
  if (snap.dailyCompleted || snap.bossDefeated) return fail('DAILY_LIMIT_REACHED');
  const ledger = ledgerFromPorts(ports);
  if (!ledger) return fail('REWARD_LEDGER_REQUIRED');
  const read = callLedgerReadback(ledger, snap.accountId);
  if (!read.ok) {
    return fail(read.reason, read.ledgerReason, {
      commitOutcome: 'indeterminate', recoveryRequired: true, retryable: false,
      recovered: false,
    });
  }
  const rb = read.parsed;
  // pending 경계(닷 8089294495): 미착지/착지 어느 쪽이든 pending이
  // 남아 있으면 회복 API는 확정도 재시도 가능 표시도 주지 않는다.
  // 해소는 정확히 같은 요청의 compareAndCommit이 pending을 지운 뒤
  // 깨끗한 readback으로 다시 들어오는 경로뿐이다.
  if (rb.recoveryRequired === true || rb.pendingReceiptId !== undefined) {
    return fail('LEDGER_RECOVERY_HOLD', undefined, {
      commitOutcome: 'indeterminate', recovered: false, retryable: false,
      recoveryRequired: true,
      ...(rb.pendingReceiptId ? { pendingReceiptId: rb.pendingReceiptId } : {}),
    });
  }
  const prefixReceipts = snap.rewardReceipts.map((r) => r.receiptId);
  const prefixDays = snap.rewardReceipts.map((r) => r.dayKey);
  const prefixMatches = (count) => rb.receiptIds.slice(0, count).join('\n') === prefixReceipts.join('\n')
    && rb.dayKeys.slice(0, count).join('\n') === prefixDays.join('\n');
  // 미착지 증명: revision 그대로 + receipt/day/inventory prefix 일치 +
  // 이번 receipt/day 없음. inventory까지 다르면 교차 원장이라 증명이 아니다.
  const expectedInventory = snap.uniqueDropGranted ? [UNIQUE_DROP_ID] : [];
  if (rb.revision === snap.saveRevision && prefixMatches(snap.saveRevision)
    && arraysEqual(rb.inventory, expectedInventory)
    && rb.ledgerDigest === computeLedgerDigest(snap.accountId, snap.saveRevision,
      prefixReceipts, prefixDays, expectedInventory)
    && !rb.receiptIds.includes(host.receiptId) && !rb.dayKeys.includes(snap.dayKey)) {
    return fail('LEDGER_COMMIT_NOT_COMMITTED', undefined, {
      commitOutcome: 'not_committed', recovered: false, retryable: true,
      recoveryRequired: false,
    });
  }
  const roll = uniqueDropRoll(snap.seed, snap.dayKey);
  const grantedDropId = roll < UNIQUE_DROP_RATE && !snap.uniqueDropGranted
    ? UNIQUE_DROP_ID : null;
  const uniqueAfter = snap.uniqueDropGranted || grantedDropId !== null;
  const landed = rb.revision === snap.saveRevision + 1
    && prefixMatches(snap.saveRevision)
    && rb.receiptIds[snap.saveRevision] === host.receiptId
    && rb.dayKeys[snap.saveRevision] === snap.dayKey
    && rb.inventory.length === (uniqueAfter ? 1 : 0)
    && (!uniqueAfter || rb.inventory[0] === UNIQUE_DROP_ID);
  if (!landed) {
    return fail('LEDGER_RECOVERY_HOLD', undefined, {
      commitOutcome: 'indeterminate', recovered: false, retryable: false,
      recoveryRequired: true,
    });
  }
  const receipt = {
    receiptId: host.receiptId,
    accountId: snap.accountId,
    dungeonId: DUNGEON_ID,
    bossId: BOSS_ID,
    dayKey: snap.dayKey,
    canonicalDay: snap.canonicalDay,
    seed: snap.seed,
    roll,
    grantedDropId,
    saveRevision: snap.saveRevision + 1,
  };
  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    commitOutcome: 'confirmed',
    recovered: true,
    inventoryAlreadyCommitted: true,
    events: ['ORE_VEIN_REWARD_RECOVERED'],
    receipt,
    state: {
      ...snap,
      saveRevision: snap.saveRevision + 1,
      bossDefeated: true,
      dailyCompleted: true,
      bossPattern: 'defeated',
      drops: grantedDropId ? [grantedDropId] : [],
      rewardReceipts: [...snap.rewardReceipts.map((r) => ({ ...r })), receipt],
      uniqueDropGranted: uniqueAfter,
    },
  });
}

// readback 반환값 엄격 검증. 손상/불일치면 null (fail-closed).
function parseReadbackResult(result, accountId) {
  if (isThenable(result)) return null;
  const res = snapshotFields(result, ['ok', 'accountId', 'dungeonId', 'revision',
    'savedRevision', 'receiptIds', 'dayKeys', 'inventory', 'ownershipTokens',
    'attemptIds', 'eventClaims', 'claimAttemptIds', 'ownershipDigest',
    'recoveryRequired', 'pendingReceiptId', 'ledgerDigest'], { requireAll: false });
  if (!res || res.ok !== true || res.accountId !== accountId || res.dungeonId !== DUNGEON_ID
    || !Number.isSafeInteger(res.revision) || res.revision < 0
    || res.savedRevision !== res.revision) return null;
  if (res.recoveryRequired !== undefined && typeof res.recoveryRequired !== 'boolean') return null;
  if (res.pendingReceiptId !== undefined
    && (typeof res.pendingReceiptId !== 'string' || !res.pendingReceiptId
      || res.pendingReceiptId.length > 128)) return null;
  const receiptIds = snapshotArray(res.receiptIds, 100000);
  const dayKeys = snapshotArray(res.dayKeys, 100000);
  const inventory = snapshotArray(res.inventory, 1000);
  if (!receiptIds || !dayKeys || !inventory
    || receiptIds.length !== res.revision || dayKeys.length !== res.revision
    || new Set(receiptIds).size !== receiptIds.length
    || receiptIds.some((x) => typeof x !== 'string' || !x || x.length > 128)
    || dayKeys.some((x) => canonicalDayOf(x) === null)
    || new Set(dayKeys).size !== dayKeys.length
    || inventory.length > 1 || inventory.some((x) => x !== UNIQUE_DROP_ID)) {
    return null;
  }
  // 소유권/claim 증거: 일부라도 제시하면 전부 제시해야 한다.
  // ownershipTokens/attemptIds/eventClaims/claimAttemptIds는
  // receiptIds와 나란하고 ownershipDigest가 그 전체를 결합해야 하며,
  // 토큰이나 claim만 바꾼 readback(닷 8114988620 C)은 digest 불일치로
  // 전체 무효다. 증거가 전혀 없으면 legacy로 취급하되 착지 확정
  // 근거로는 쓰지 않는다 (claim 증거 없는 확정 금지).
  let ownershipTokens;
  let attemptIds;
  let eventClaims;
  let claimAttemptIds;
  let ownershipDigest;
  const hasOwnershipEvidence = res.ownershipTokens !== undefined
    || res.attemptIds !== undefined || res.eventClaims !== undefined
    || res.claimAttemptIds !== undefined || res.ownershipDigest !== undefined;
  if (hasOwnershipEvidence) {
    ownershipTokens = snapshotArray(res.ownershipTokens, 100000);
    attemptIds = snapshotArray(res.attemptIds, 100000);
    eventClaims = snapshotArray(res.eventClaims, 100000);
    claimAttemptIds = snapshotArray(res.claimAttemptIds, 100000);
    if (!ownershipTokens || !attemptIds || !eventClaims || !claimAttemptIds
      || ownershipTokens.length !== res.revision
      || attemptIds.length !== res.revision
      || eventClaims.length !== res.revision
      || claimAttemptIds.length !== res.revision
      || ownershipTokens.some((x) => !isTokenOrNull(x))
      || attemptIds.some((x) => !isTokenOrNull(x))
      || claimAttemptIds.some((x) => !isTokenOrNull(x))
      || eventClaims.some((x) => x !== 'unclaimed' && x !== 'claimed')
      || eventClaims.some((x, i) => x === 'unclaimed'
        && claimAttemptIds[i] !== null)) return null;
    ownershipDigest = computeOwnershipDigest(accountId, res.revision,
      receiptIds, dayKeys, inventory, ownershipTokens, attemptIds,
      eventClaims, claimAttemptIds);
    if (res.ownershipDigest !== ownershipDigest) return null;
  }
  // digest를 제시하면 정본 prefix와 정확히 맞아야 한다 (위조 readback 차단).
  const ledgerDigest = computeLedgerDigest(
    accountId, res.revision, receiptIds, dayKeys, inventory,
  );
  if (res.ledgerDigest !== undefined && res.ledgerDigest !== ledgerDigest) return null;
  return {
    revision: res.revision, receiptIds, dayKeys, inventory, ownershipTokens,
    attemptIds, eventClaims, claimAttemptIds, ownershipDigest,
    ledgerDigest,
    // pendingReceiptId만 있어도 pending이다: 플래그 누락으로 확정 경로를
    // 우회하지 못하게 여기서 recoveryRequired로 정규화한다.
    recoveryRequired: res.recoveryRequired === true
      || res.pendingReceiptId !== undefined,
    pendingReceiptId: res.pendingReceiptId,
  };
}

// then getter가 throw하는 반환 객체도 step 밖으로 전파되지 않게 격리한다.
function isThenable(value) {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return false;
  try {
    const desc = Object.getOwnPropertyDescriptor(value, 'then');
    if (desc && !('value' in desc)) return true; // accessor then = 비동기 취급 거부
    return typeof value.then === 'function';
  } catch { return true; }
}

// readback 1회로 이 tx의 상태를 세 가지로만 분류한다. 둘 다 기존
// receipt/day/inventory prefix와 정본 digest에 결합되며, revision과
// 이번 receipt만 같은 교차 원장은 어느 쪽 증거도 되지 못한다:
// - landed: prefix 그대로 이어지고 expected 위치에 이번 receipt/day,
//   inventory가 커밋 후 상태와 정확히 일치 (이후 커밋이 더 쌓여도 성립)
// - not_committed: revision/prefix/inventory/digest가 커밋 전과 정확히
//   같고 이번 receipt/day가 없음 (안전 재시도의 유일한 근거)
// - pending: recoveryRequired/pendingReceiptId가 남아 있음. 착지/미착지
//   분류(underlying)와 무관하게 확정·재시도 근거가 되지 못한다 (닷
//   8089294495). pending 검증은 이 단일 분류 함수에서만 일괄 수행한다.
// - unprovable: readback 실패/손상/prefix 불일치/부분 착지 등 그 외 전부
function classifyCommitReadback(ledger, request) {
  const read = callLedgerReadback(ledger, request.accountId);
  if (!read.ok) return { classification: 'unprovable', underlying: 'unprovable', pending: false, ownership: 'none', claim: 'none', claimAttemptId: null, storedAttemptId: null, read, rb: null };
  const rb = read.parsed;
  // 이 tx 위치(expectedSaveRevision)의 영속 소유권 판정. 착지와
  // 소유권은 별개다: exact 토큰 일치만 owner, 토큰 불일치는 other,
  // 한쪽만 있으면 unknown, 증거 자체가 없으면 none이다.
  const storedToken = rb.ownershipTokens
    ? rb.ownershipTokens[request.expectedSaveRevision] ?? null : null;
  const mineToken = request.ownershipToken ?? null;
  const ownership = storedToken !== null && mineToken !== null
    ? (storedToken === mineToken ? 'owner' : 'other')
    : (storedToken !== null || mineToken !== null ? 'unknown' : 'none');
  // single-claim 상태: 증거 없으면 none(확정 근거 없음), claimed면
  // claimAttempt가 이 exact attempt인지로 내 발행권인지 가른다.
  const claim = rb.eventClaims
    ? rb.eventClaims[request.expectedSaveRevision] ?? 'none' : 'none';
  const claimAttemptId = rb.claimAttemptIds
    ? rb.claimAttemptIds[request.expectedSaveRevision] ?? null : null;
  const storedAttemptId = rb.attemptIds
    ? rb.attemptIds[request.expectedSaveRevision] ?? null : null;
  const pending = rb.recoveryRequired === true || rb.pendingReceiptId !== undefined;
  const prefixReceiptsMatch = arraysEqual(
    rb.receiptIds.slice(0, request.expectedSaveRevision), request.expectedReceiptIds,
  );
  const prefixDaysMatch = arraysEqual(
    rb.dayKeys.slice(0, request.expectedSaveRevision), request.expectedDayKeys,
  );
  const afterInventory = request.expectedInventory.includes(UNIQUE_DROP_ID)
    || request.grantedDropId === UNIQUE_DROP_ID ? [UNIQUE_DROP_ID] : [];
  if (rb.revision >= request.nextSaveRevision && prefixReceiptsMatch && prefixDaysMatch
    && rb.receiptIds[request.expectedSaveRevision] === request.receiptId
    && rb.dayKeys[request.expectedSaveRevision] === request.dayKey
    && arraysEqual(rb.inventory, afterInventory)) {
    return { classification: pending ? 'pending' : 'landed', underlying: 'landed', pending, ownership, claim, claimAttemptId, storedAttemptId, read, rb };
  }
  if (rb.revision === request.expectedSaveRevision
    && arraysEqual(rb.receiptIds, request.expectedReceiptIds)
    && arraysEqual(rb.dayKeys, request.expectedDayKeys)
    && arraysEqual(rb.inventory, request.expectedInventory)
    && rb.ledgerDigest === request.expectedLedgerDigest
    && !rb.receiptIds.includes(request.receiptId)
    && !rb.dayKeys.includes(request.dayKey)) {
    return { classification: pending ? 'pending' : 'not_committed', underlying: 'not_committed', pending, ownership, claim, claimAttemptId, storedAttemptId, read, rb };
  }
  return { classification: pending ? 'pending' : 'unprovable', underlying: 'unprovable', pending, ownership, claim, claimAttemptId, storedAttemptId, read, rb };
}

function readbackProvesCommit(ledger, request) {
  return classifyCommitReadback(ledger, request).classification === 'landed';
}

// 호스트 원장 포트 호출 + 결과 대조. 확정/미확정을 구분한다:
// - 커밋 전 readback이 기존 prefix와 어긋나면(교차 원장/갈라진 이력)
//   compareAndCommit을 부르지도 않고 무변경 거부한다. 전후 readback
//   사이의 경합은 요청에 실린 prefix/digest CAS가 원장 안에서 막는다.
// - 커밋 호출 후 부정 응답은 확정 거절 문자열이어도 반환값만으로
//   not_committed/retryable을 주지 않는다 (착지 후 false 모순 가능):
//   사후 readback이 이번 호출의 착지를 입증하면 정확히 같은 tx만
//   recovered 확정, 미착지 입증+pending 없음일 때만 not_committed,
//   그 외 indeterminate(재시도 금지)다. 커밋 전부터 착지해 있던
//   동일 tx의 중복 거절은 not_committed/retryable=false다.
//   명시적 indeterminate는 착지 입증이 없으면 미착지 readback만으로
//   풀지 않는다.
// - 예외/비동기/결과 불일치도 착지 입증이 있을 때만 복원 확정한다.
// - 단, 커밋 전부터 깨끗하게 착지해 있던 동일 tx(pre landed)는 이미
//   지급이 끝난 재생이다: compareAndCommit 자체를 호출하지 않으므로
//   throw/indeterminate/성공 영수증 replay 등 어떤 응답 형태도
//   confirmed/DROP 재발행으로 바꿀 수 없다 (닷 8089623060). 자기
//   pending+착지 입증의 해소 예외만 호출을 허용하고, pending이 지워진
//   깨끗한 사후 readback에서 정확히 1회만 확정한다.
// 포트는 호스트 코드이므로 메서드는 한 번만 읽어 한 번만 부른다.
function commitRewardToLedger(ports, request) {
  const ledger = ledgerFromPorts(ports);
  if (!ledger) {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  // 착지한 tx의 지급 권리 판정 (닷 8114083609). 착지 증거만으로는
  // 확정하지 않는다: readback 소유권이 other/unknown이면 응답 형태와
  // 무관하게 DROP 없는 무소유 확정(패자 restore-only)이고, 소유권
  // 증거가 전혀 없는(none) 모호한 응답은 indeterminate HOLD다.
  // exact 토큰 owner의 ack-loss만 recovered 확정이며, 정확한 success
  // 응답은 소유권 반대 증거가 없을 때만 확정한다.
  let commitFn = null;
  const duplicateDecision = (ownership) => ({ ok: false,
    reason: 'LEDGER_COMMIT_REJECTED',
    ledgerReason: 'RECEIPT_ALREADY_COMMITTED',
    commitOutcome: 'not_committed', retryable: false,
    recoveryRequired: false, alreadyCommitted: true, ownership });
  const holdDecision = (ledgerReason = 'OWNERSHIP_UNCONFIRMED') => ({
    ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE', ledgerReason,
    commitOutcome: 'indeterminate', retryable: false,
    recoveryRequired: true, ownership: 'unknown' });
  // 착지한 tx의 발행권 판정 (닷 8114988620). 착지/토큰만으로는
  // 확정하지 않는다: claimed-other는 토큰 동일/부재와 무관하게
  // 패자, unclaimed owner(또는 exact success+attempt 일치)는 claim
  // 전이를 거쳐야 확정, claim 증거 없음은 HOLD다.
  const landedDecision = (post, exactSuccess = false) => {
    if (post.classification !== 'landed') return null;
    if (post.claim === 'claimed') {
      if (post.claimAttemptId !== null
        && post.claimAttemptId === request.attemptId
        && (post.ownership === 'owner' || post.ownership === 'none')) {
        return { ok: true, recovered: !exactSuccess };
      }
      return duplicateDecision(
        post.ownership === 'other' || post.ownership === 'unknown'
          ? post.ownership : 'claimed');
    }
    if (post.claim === 'unclaimed') {
      if (post.ownership === 'other' || post.ownership === 'unknown') {
        return duplicateDecision(post.ownership);
      }
      if (post.ownership === 'owner') {
        return { claimRequired: true, recovered: !exactSuccess };
      }
      // 토큰 없음(none): exact success이고 착지 attempt가 이 호출과
      // 같을 때만 claim 전이를 허용한다. 모호한 응답의 토큰 없는
      // ack-loss는 소유자를 입증할 수 없어 HOLD/restore-only다.
      if (exactSuccess
        && (post.storedAttemptId === null
          || post.storedAttemptId === request.attemptId)) {
        return { claimRequired: true, recovered: false };
      }
      if (exactSuccess) return duplicateDecision('other');
      return holdDecision();
    }
    return holdDecision();
  };
  // claim 전이 실행: 같은 요청 compareAndCommit 재호출 1회. 응답
  // 형태(throw/복사 success/false)는 믿지 않고 사후 readback의
  // claimed+claimAttempt 일치로만 확정한다.
  const resolveDecision = (decision) => {
    if (!decision?.claimRequired) return decision;
    let fn = commitFn;
    if (typeof fn !== 'function') {
      try { fn = ledger.compareAndCommit; } catch { fn = null; }
    }
    if (typeof fn !== 'function') return holdDecision('EVENT_CLAIM_UNCONFIRMED');
    let claimResult;
    try { claimResult = fn.call(ledger, deepFreeze({ ...request })); }
    catch { claimResult = undefined; /* readback 판정 */ }
    // claim 호출이 명시적 무소유 확정을 돌려주면 readback이 claimed-mine
    // 으로 위조돼 있어도 확정하지 않는다 (모순은 패자/HOLD 쪽으로).
    if (!isThenable(claimResult)) {
      const claimRes = snapshotFields(claimResult,
        ['alreadyCommitted', 'ownership'], { requireAll: false });
      if (claimRes?.alreadyCommitted === true) {
        return duplicateDecision(
          claimRes.ownership === 'other' || claimRes.ownership === 'unknown'
            || claimRes.ownership === 'claimed'
            ? claimRes.ownership : 'claimed');
      }
    }
    const post = classifyCommitReadback(ledger, request);
    const after = landedDecision(post);
    if (after && !after.claimRequired) {
      return after.ok ? { ok: true, recovered: decision.recovered } : after;
    }
    return holdDecision('EVENT_CLAIM_UNCONFIRMED');
  };
  const indeterminate = (reason, ledgerReason) => {
    const post = classifyCommitReadback(ledger, request);
    return resolveDecision(landedDecision(post))
      ?? { ok: false, reason, ledgerReason, commitOutcome: 'indeterminate',
        retryable: false, recoveryRequired: true };
  };
  // 커밋 전 정본 대조를 compareAndCommit 접근보다 먼저 한다: 원장이
  // 이미 다른 이력이거나 동일 tx가 깨끗하게 착지해 있으면 커밋 메서드를
  // 읽지도/부르지도 않아 상대 원장과 지급 이벤트를 건드리지 않는다.
  const pre = classifyCommitReadback(ledger, request);
  // pending 진입 규칙: 다른 tx의 pending이거나, 자기 pending이라도 아직
  // 착지가 입증되지 않았으면 재시도/확정 금지 HOLD다. 자기 pending +
  // 착지 입증(underlying landed)인 경우만 정확히 같은 요청의
  // compareAndCommit으로 pending을 지우는 해소 경로를 허용하고, 그 뒤
  // 사후 readback이 깨끗할 때만 확정한다.
  if (pre.pending
    && !(pre.rb.pendingReceiptId === request.receiptId
      && pre.underlying === 'landed')) {
    return { ok: false, reason: 'LEDGER_RECOVERY_REQUIRED',
      ledgerReason: 'LEDGER_RECOVERY_REQUIRED',
      commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
  }
  if (pre.classification === 'landed'
    && !(pre.claim === 'unclaimed' && pre.ownership === 'owner')) {
    // 동일 tx 재생: 발행권이 이미 claimed거나 내 것이 아니다. 응답
    // 형태를 만들 기회 자체를 주지 않는 중복 거부이며 DROP은
    // 재발행되지 않는다. 복원은 recoverOreVeinRewardState의
    // restore-only 동기화만 허용된다. unclaimed owner만 아래 claim
    // 전이 CAS로 resume해 정확히 1회 확정될 수 있다.
    return { ok: false, reason: 'LEDGER_COMMIT_REJECTED',
      ledgerReason: 'RECEIPT_ALREADY_COMMITTED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false,
      ...(pre.claim === 'claimed' || pre.ownership === 'other'
        || pre.ownership === 'unknown'
        ? { alreadyCommitted: true,
          ownership: pre.ownership === 'other' || pre.ownership === 'unknown'
            ? pre.ownership : 'claimed' }
        : {}) };
  }
  if (pre.classification === 'unprovable') {
    if (pre.rb) {
      // 읽힌 원장이 이 state의 이력과 다르다: 무변경 거부. 원장이 이미
      // 앞서간 stale state는 revision 충돌로, revision이 같은데 이력이
      // 다른 교차 원장은 prefix 불일치로 구분한다.
      const recoveryRequired = pre.rb.recoveryRequired === true;
      const stale = pre.rb.revision > request.expectedSaveRevision;
      const mismatchReason = stale
        ? 'SAVE_REVISION_CONFLICT' : 'LEDGER_PREFIX_MISMATCH';
      return { ok: false, reason: mismatchReason, ledgerReason: mismatchReason,
        commitOutcome: recoveryRequired ? 'indeterminate' : 'not_committed',
        retryable: false, recoveryRequired };
    }
    const readReason = pre.read.reason;
    if (readReason === 'LEDGER_COMMIT_IN_PROGRESS') {
      return { ok: false, reason: 'LEDGER_COMMIT_REJECTED',
        ledgerReason: readReason,
        commitOutcome: 'not_committed', retryable: true, recoveryRequired: false };
    }
    if (readReason === 'LEDGER_STORE_CORRUPT') {
      return { ok: false, reason: 'LEDGER_COMMIT_REJECTED',
        ledgerReason: readReason,
        commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
    }
    if (readReason === 'LEDGER_READBACK_REQUIRED') {
      // readback 자체가 없으면 착지 입증도 불가능하다. 커밋 메서드까지
      // 없으면 종전대로 원장 포트 부재로 구분한다 (착지 재생 경로와 무관).
      let commit;
      try { commit = ledger.compareAndCommit; } catch {
        return { ok: false, reason: 'LEDGER_COMMIT_FAILED',
          commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
      }
      if (typeof commit !== 'function') {
        return { ok: false, reason: 'REWARD_LEDGER_REQUIRED',
          commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
      }
      return { ok: false, reason: 'LEDGER_READBACK_MISMATCH',
        ledgerReason: readReason,
        commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
    }
    return { ok: false,
      reason: readReason === 'LEDGER_COMMIT_INDETERMINATE'
        || readReason === 'LEDGER_RECOVERY_REQUIRED'
        ? readReason : 'LEDGER_COMMIT_INDETERMINATE',
      ledgerReason: pre.read.ledgerReason ?? readReason,
      commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
  }
  let commit;
  try {
    commit = ledger.compareAndCommit;
  } catch {
    return { ok: false, reason: 'LEDGER_COMMIT_FAILED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  if (typeof commit !== 'function') {
    return { ok: false, reason: 'REWARD_LEDGER_REQUIRED',
      commitOutcome: 'not_committed', retryable: false, recoveryRequired: false };
  }
  commitFn = commit;
  let result;
  try {
    result = commit.call(ledger, deepFreeze({ ...request }));
  } catch {
    return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  }
  // 비동기 반환/then getter 예외는 atomic 계약 위반: 착지 증거가 있을
  // 때만 확정하고, 없으면 미확정으로 격리한다.
  if (isThenable(result)) {
    return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  }
  const res = snapshotFields(result, [
    'ok', 'committed', 'inventoryCommitted', 'saveCommitted', 'grantedDropId', 'accountId', 'dungeonId', 'dayKey', 'receiptId',
    'previousRevision', 'committedRevision', 'reason', 'outcome', 'commitOutcome',
    'retryable', 'recovered', 'recoveryRequired', 'committedLedgerDigest',
    'alreadyCommitted', 'ownership', 'ownershipToken', 'attemptId',
    'eventClaim', 'claimAttemptId',
  ], { requireAll: false });
  if (!res) return indeterminate('LEDGER_COMMIT_INDETERMINATE', 'LEDGER_COMMIT_FAILED');
  if (res.ok !== true) {
    const ledgerReason = typeof res.reason === 'string' && res.reason
      ? res.reason : undefined;
    const outcome = res.commitOutcome ?? res.outcome;
    // alreadyCommitted 무소유 확정은 indeterminate 표기보다 우선한다:
    // 착지가 입증돼도 이 호출은 패자라 recovered DROP으로 바꾸지
    // 않는다. 착지 입증이 없으면 플래그만 믿지 않고 HOLD다.
    if (res.alreadyCommitted === true) {
      const post = classifyCommitReadback(ledger, request);
      const hasPending = post.rb !== null && post.rb !== undefined
        && (post.rb.recoveryRequired === true
          || post.rb.pendingReceiptId !== undefined);
      if (post.classification === 'landed' && !hasPending) {
        if (post.claim === 'claimed' && post.claimAttemptId !== null
          && post.claimAttemptId === request.attemptId
          && (post.ownership === 'owner' || post.ownership === 'none')) {
          return { ok: true, recovered: true };
        }
        return { ok: false, reason: 'LEDGER_COMMIT_REJECTED',
          ledgerReason: 'RECEIPT_ALREADY_COMMITTED',
          commitOutcome: 'not_committed', retryable: false,
          recoveryRequired: false, alreadyCommitted: true,
          ownership: post.ownership === 'other' || post.ownership === 'unknown'
            ? post.ownership
            : (post.claim === 'claimed' ? 'claimed'
              : (res.ownership === 'other' ? 'other' : 'unknown')) };
      }
      return { ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE',
        ledgerReason: ledgerReason ?? 'RECEIPT_ALREADY_COMMITTED',
        commitOutcome: 'indeterminate', retryable: false,
        recoveryRequired: true, alreadyCommitted: true,
        ownership: res.ownership === 'other' || res.ownership === 'claimed'
          ? res.ownership : 'unknown' };
    }
    const explicitIndeterminate = outcome === 'indeterminate'
      || res.recoveryRequired === true
      || ledgerReason === 'LEDGER_COMMIT_INDETERMINATE'
      || ledgerReason === 'LEDGER_RECOVERY_REQUIRED';
    if (explicitIndeterminate) {
      return indeterminate(ledgerReason ?? 'LEDGER_COMMIT_INDETERMINATE', ledgerReason);
    }
    // 확정 거절 문자열도 믿지 않는다: 실제로 착지한 뒤 false를 반환하는
    // 호스트 모순(LEDGER_PERSIST_FAILED/SAVE_REVISION_CONFLICT/
    // LEDGER_COMMIT_IN_PROGRESS+retryable 등)이 가능하므로, 커밋 호출 후
    // 모든 부정 응답은 사후 정본 readback으로만 분류한다.
    const ambiguousReason = typeof ledgerReason === 'string'
      && /timeout|timed[ _-]?out|indeterminate|ambiguous|unknown|ack[ _-]?lost|connection[ _-]?lost|network/i
        .test(ledgerReason);
    const post = classifyCommitReadback(ledger, request);
    const hasPending = post.rb !== null && post.rb !== undefined
      && (post.rb.recoveryRequired === true
        || post.rb.pendingReceiptId !== undefined);
    if (post.classification === 'landed' && !hasPending) {
      // 여기 도달하는 pre는 not_committed(이번 호출에서 착지)이거나
      // 자기 pending+착지 입증(이번 호출이 pending을 지움)뿐이다.
      // 깨끗한 착지는 pre에서 이미 중복 거부로 끝났으므로, 거절
      // 문자열과 무관하게 소유권 판정으로만 확정한다: owner만
      // recovered 1회, other/unknown은 무소유 확정, 증거 없음은 HOLD.
      return resolveDecision(landedDecision(post));
    }
    // 미착지 입증: 커밋 전 prefix 그대로이거나, prefix를 유지한 채 다른
    // tx가 먼저 착지해 revision이 앞섰고 이번 receipt가 원장에 없다.
    // pending이 남아 있으면 어느 쪽도 확정하지 않는다.
    const prefixKept = post.rb !== null && post.rb !== undefined
      && arraysEqual(
        post.rb.receiptIds.slice(0, request.expectedSaveRevision),
        request.expectedReceiptIds,
      )
      && arraysEqual(
        post.rb.dayKeys.slice(0, request.expectedSaveRevision),
        request.expectedDayKeys,
      );
    const provenNotLanded = !hasPending
      && (post.classification === 'not_committed'
        || (prefixKept
          && post.rb.revision > request.expectedSaveRevision
          && !post.rb.receiptIds.includes(request.receiptId)));
    if (provenNotLanded) {
      const nonRetryableReasons = new Set([
        'SAVE_REVISION_CONFLICT', 'RECEIPT_ALREADY_COMMITTED',
        'DAY_ALREADY_COMMITTED', 'LEDGER_PREFIX_MISMATCH',
        'LEDGER_STORE_CORRUPT', 'LEDGER_CAS_CONFLICT',
        'LEDGER_REQUEST_INVALID', 'TRANSACTION_FIELDS_MISMATCH',
      ]);
      return {
        ok: false,
        reason: ledgerReason ? 'LEDGER_COMMIT_REJECTED' : 'LEDGER_COMMIT_FAILED',
        ledgerReason,
        commitOutcome: 'not_committed',
        retryable: !nonRetryableReasons.has(ledgerReason)
          && (res.retryable === true || ambiguousReason
            || ledgerReason === 'LEDGER_PERSIST_FAILED'
            || ledgerReason === 'LEDGER_COMMIT_IN_PROGRESS'),
        recoveryRequired: false,
      };
    }
    // 입증 불가(readback 실패/손상/pending/부분 착지): 재시도 금지 잠금.
    return { ok: false, reason: 'LEDGER_COMMIT_INDETERMINATE', ledgerReason,
      commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
  }
  if (res.committed !== true || res.inventoryCommitted !== true
    || res.saveCommitted !== true || res.grantedDropId !== request.grantedDropId
    || res.accountId !== request.accountId
    || res.dungeonId !== request.dungeonId || res.dayKey !== request.dayKey
    || res.receiptId !== request.receiptId
    || res.previousRevision !== request.expectedSaveRevision
    || res.committedRevision !== request.nextSaveRevision
    || (res.committedLedgerDigest !== undefined
      && res.committedLedgerDigest !== computeLedgerDigest(
        request.accountId, request.nextSaveRevision,
        [...request.expectedReceiptIds, request.receiptId],
        [...request.expectedDayKeys, request.dayKey],
        request.expectedInventory.includes(UNIQUE_DROP_ID)
          || request.grantedDropId === UNIQUE_DROP_ID ? [UNIQUE_DROP_ID] : []))
    // 성공 영수증 소유 결속: 제시하면 이 exact attempt/토큰/claim과
    // 일치해야 한다. 다른 실행자의 성공 복사(B)는 여기서 탈락하고
    // 사후 readback claim 판정으로 패자/HOLD가 된다.
    || (res.attemptId !== undefined && res.attemptId !== request.attemptId)
    || (res.ownershipToken !== undefined
      && res.ownershipToken !== (request.ownershipToken ?? null))
    || (res.eventClaim !== undefined
      && res.eventClaim !== 'unclaimed' && res.eventClaim !== 'claimed')
    || (res.eventClaim === 'claimed'
      && res.claimAttemptId !== request.attemptId)
    || (res.eventClaim === 'unclaimed'
      && res.claimAttemptId !== undefined && res.claimAttemptId !== null)) {
    return indeterminate('LEDGER_COMMIT_MISMATCH', undefined);
  }
  // 커밋 응답만 믿지 않는다: 정본 readback이 receipt/day/inventory까지
  // 증명해야 지급을 확정한다. 증명 못 하면 실패로 단정하지 않고
  // indeterminate HOLD이며, 재지급은 readback 복원 경로로만 가능하다.
  const post = classifyCommitReadback(ledger, request);
  const decision = landedDecision(post, true);
  if (!decision) {
    return { ok: false, reason: 'LEDGER_READBACK_MISMATCH',
      commitOutcome: 'indeterminate', retryable: false, recoveryRequired: true };
  }
  if (decision.claimRequired) {
    return resolveDecision({ ...decision, recovered: res.recovered === true });
  }
  if (!decision.ok) return decision;
  return { ok: true, recovered: res.recovered === true };
}

export function stepOreVein(state, input, ports = undefined) {
  const snap = snapshotState(state);
  if (!snap) return fail('INVALID_STATE');
  const inputSnap = snapshotFields(input, ['action', 'dayKey', 'hostReceipt'], { requireAll: false });
  if (!inputSnap) return fail('ACCESSOR_OR_PROXY_FORBIDDEN');
  const { action } = inputSnap;
  const events = [];
  let receipt = null;
  let commitRecovered = false;

  const next = {
    ...snap,
    drops: [...snap.drops],
    rewardReceipts: snap.rewardReceipts.map((r) => ({ ...r })),
  };

  if (action === 'daily_reset') {
    const newDay = canonicalDayOf(inputSnap.dayKey);
    if (newDay === null) return fail('INVALID_DAY_KEY');
    if (newDay === snap.canonicalDay) return fail('ALREADY_RESET_TODAY');
    // Monotonic canonical day: resetting backwards (e.g. day_2 -> day_1)
    // can never reopen an already-rewarded day.
    if (newDay < snap.highestCanonicalDay) return fail('DAY_REGRESSION_BLOCKED');
    next.dayKey = inputSnap.dayKey;
    next.canonicalDay = newDay;
    next.highestCanonicalDay = newDay;
    next.blueOreMined = 0;
    next.bossPattern = 'idle';
    next.bossDefeated = false;
    next.drops = [];
    next.dailyCompleted = false;
    // rewardReceipts and uniqueDropGranted persist across resets: they are
    // the durable record that blocks re-grants and duplicate uniques.
    events.push(`ORE_VEIN_RESET:${next.dayKey}`);
  } else if (action === 'mine_blue_ore') {
    if (snap.blueOreMined >= MAX_BLUE_ORE_NODES) return fail('ORE_NODES_DEPLETED');
    next.blueOreMined = snap.blueOreMined + 1;
    events.push(`BLUE_ORE_MINED:${next.blueOreMined}`);
  } else if (action === 'boss_slam_telegraph') {
    if (snap.bossDefeated) return fail('BOSS_ALREADY_DEFEATED');
    next.bossPattern = 'pickaxe_slam_telegraph';
    events.push('PICKAXE_SLAM_TELEGRAPH');
  } else if (action === 'defeat_boss') {
    if (snap.dailyCompleted || snap.bossDefeated) return fail('DAILY_LIMIT_REACHED');
    // The host must present its defeat receipt for this exact day and
    // canonical dungeon/boss; a stale-day or replayed receipt grants
    // nothing.
    const { host, reason: hostReason } = validateHostReceipt(snap, inputSnap.hostReceipt);
    if (!host) return fail(hostReason);
    if (snap.rewardReceipts.some((r) => r.receiptId === host.receiptId)) {
      return fail('HOST_RECEIPT_REPLAYED');
    }

    const roll = uniqueDropRoll(snap.seed, snap.dayKey);
    const rolledDrop = roll < UNIQUE_DROP_RATE;
    const grantedDropId = rolledDrop && !snap.uniqueDropGranted ? UNIQUE_DROP_ID : null;
    // 지급 확정 전 영속 원장 atomic compare-and-commit. 복제된 초기 save가
    // 같은 receiptId로 다시 와도 원장의 revision/receipt/day 검사가 막는다.
    // not_committed면 무지급·state 무변경이고, indeterminate면 역시
    // 무지급이되 무조건 재시도를 금지하고 readback 복원을 요구한다.
    // CAS 조건은 revision 숫자가 아니라 기존 이력 전체다: receipt/day/
    // inventory prefix와 정본 digest를 실어, revision만 같은 교차 원장이나
    // 갈라진 이력 위에 이어 붙는 커밋을 원자 연산 안에서 거부하게 한다.
    // 이벤트 소유권 선점: 어떤 호스트 콜백보다 먼저 같은 tx를 잡는다.
    // 선점 중 재진입한 동일 tx 실행은 원장을 건드리지도, DROP을
    // 발행하지도 못하고 중복 거부로 끝난다 (패자는 이후 순차 재생의
    // 중복 거부나 restore-only 복원만 받는다).
    const txKey = `${snap.accountId}|${DUNGEON_ID}|${host.receiptId}`;
    if (inFlightRewardTxs.has(txKey)) {
      return fail('LEDGER_COMMIT_IN_PROGRESS', 'LEDGER_COMMIT_IN_PROGRESS', {
        commitOutcome: 'not_committed', retryable: true,
        recoveryRequired: false, recovered: false,
      });
    }
    const expectedReceiptIds = snap.rewardReceipts.map((r) => r.receiptId);
    const expectedDayKeys = snap.rewardReceipts.map((r) => r.dayKey);
    const expectedInventory = snap.uniqueDropGranted ? [UNIQUE_DROP_ID] : [];
    inFlightRewardTxs.add(txKey);
    let commit;
    try {
      commit = commitRewardToLedger(ports, {
        contractId: ORE_VEIN_LEDGER_CONTRACT.contractId,
        accountId: snap.accountId,
        dungeonId: DUNGEON_ID,
        bossId: BOSS_ID,
        dayKey: snap.dayKey,
        canonicalDay: snap.canonicalDay,
        receiptId: host.receiptId,
        expectedSaveRevision: snap.saveRevision,
        nextSaveRevision: snap.saveRevision + 1,
        grantedDropId,
        roll,
        inventoryGrant: grantedDropId,
        saveCommit: snap.saveRevision + 1,
        expectedReceiptIds,
        expectedDayKeys,
        expectedInventory,
        expectedLedgerDigest: computeLedgerDigest(
          snap.accountId, snap.saveRevision,
          expectedReceiptIds, expectedDayKeys, expectedInventory,
        ),
        ownershipToken: host.ownershipToken ?? null,
        attemptId: newAttemptId(),
      });
    } finally {
      inFlightRewardTxs.delete(txKey);
    }
    if (!commit.ok) {
      return fail(commit.reason, commit.ledgerReason, {
        commitOutcome: commit.commitOutcome,
        retryable: commit.retryable === true,
        recoveryRequired: commit.recoveryRequired === true,
        recovered: false,
        ...(commit.alreadyCommitted === true
          ? { alreadyCommitted: true, ownership: commit.ownership }
          : (commit.ownership ? { ownership: commit.ownership } : {})),
      });
    }
    commitRecovered = commit.recovered === true;
    receipt = {
      receiptId: host.receiptId,
      accountId: snap.accountId,
      dungeonId: DUNGEON_ID,
      bossId: BOSS_ID,
      dayKey: snap.dayKey,
      canonicalDay: snap.canonicalDay,
      seed: snap.seed,
      roll,
      grantedDropId,
      saveRevision: snap.saveRevision + 1,
    };
    next.saveRevision = snap.saveRevision + 1;
    next.bossDefeated = true;
    next.dailyCompleted = true;
    next.bossPattern = 'defeated';
    next.drops = grantedDropId ? [grantedDropId] : [];
    next.rewardReceipts = [...next.rewardReceipts, receipt];
    next.uniqueDropGranted = snap.uniqueDropGranted || grantedDropId !== null;
    events.push('ORE_VEIN_BOSS_DEFEATED');
    // 모호한 write가 readback 증거로 확정된 경우: 지급은 이번 1회뿐이며
    // 복원 확정임을 이벤트로 구분한다.
    if (commitRecovered) events.push('ORE_VEIN_REWARD_RECOVERED');
    if (grantedDropId) {
      events.push(`DROP:${grantedDropId}`);
    } else if (rolledDrop) {
      // Rolled the unique again on a later day: already owned, never a
      // second copy.
      events.push(`UNIQUE_DROP_ALREADY_GRANTED:${UNIQUE_DROP_ID}`);
    }
  } else {
    return fail('INVALID_ACTION');
  }

  return deepFreeze({
    ok: true,
    moduleId: MODULE_ID,
    version: VERSION,
    verified: false,
    applied: false,
    commitOutcome: receipt ? 'confirmed' : null,
    recovered: commitRecovered,
    events,
    receipt,
    state: next,
  });
}
