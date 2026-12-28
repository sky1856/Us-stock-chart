# ASTRA #588–#601 통합 체크리스트 v1

- 브랜치(예정): `muse/astra-588-601-integration-v1`
- 범위: 자료로 제공된 `medieval-guild/src/dungeon/astra_*.mjs` 로컬 점검 + 통합 계약 QA 신규 1건.
  본편 파일(`index.html`, `dungeon3d.js`, `dungeon_ui.js`, `darkchoco_v49_bridge.js`, CSS, CHANGELOG)은 건드리지 않는다.
- 이 문서는 **병합 승인·DOT PASS·본편 배선 완료 선언이 아니다.** 실GPU·실기기·본편 실행은 미검증이다.
- QA: `medieval-guild/qa/test_astra_588_601_integration_contract_v1.mjs`
  - 저장소 레이아웃(원본 PR 병합 후): `node medieval-guild/qa/test_astra_588_601_integration_contract_v1.mjs`
  - 로컬 자료 대조: `ASTRA_SRC_DIR=<astra_*.mjs 디렉터리> node …/test_astra_588_601_integration_contract_v1.mjs`
  - 실행 결과(2026-12-23, Node v24.22.1): **11/11 PASS** (HOLD 항목은 HOLD 상태 그대로 단언).

## 1. 자료 대조 결과 (있는 것 / 없는 것)

자료에 있던 `astra_*.mjs` 13개 중 #588–#601 범위로 확인되는 것은 6개다.
나머지 7개는 후속 PR(#602/#604/#608/#609/#611/#612/#613 계열)로 범위 밖이며,
이 체크리스트의 병합 순서에 넣지 않는다(중복 helper 인벤토리 참고용으로만 언급).

| PR | 모듈 | 버전 | 자료 | 비고 |
|---|---|---|---|---|
| #588·#589·#591·#592 | (async-result helper 중복 consumer 4종으로 지목됨) | ? | **없음** | 아래 §3 HOLD. 단, 자료 내 `astra_runtime_recovery_core_v1.mjs`가 동일 helper를 보유한 consumer 후보로 확인됨(PR 번호 확정 불가) |
| #590·#593 | 미확인 | ? | **없음** | 상태·소스 모두 자료로 확정 불가 → HOLD/확인 필요 |
| #594 | 초코 모바일 HUD (ASTRA 아님) | – | 없음 | 범위 밖. #597 배선 시 bounds 충돌 주의만 유지 |
| #595 | `astra_worker_task_v1.mjs` | 1.0.3 | 있음 | DOT PASS(초코 배정 댓글 기준) |
| #596 | `astra_gpu_context_recovery_v1.mjs` | 1.1.0 | 있음 | DOT PASS(초코 배정 댓글 기준) |
| #597 | `dungeon_layout_v90.js` | – | 있음 | 이미 main 병합(`e1ab604d`) — 병합 게이트 아님, 본편 미배선 |
| #598 | `astra_memory_trend_v1.mjs` | 1.1.0 | 있음 | DOT PASS(초코 배정 댓글 기준) |
| #599 | `astra_instance_upload_plan_v1.mjs` | 1.1.0 | 있음 | DOT PASS(초코 배정 댓글 기준) |
| #600 | `astra_sync_boundary_v1.mjs` | 1.0.0 | 있음 | 공통 sync boundary **기준(canonical)**. DOT 최종 판정은 자료로 미확인 |
| #601 | pinned 4-core 마이그레이션 리허설(QA-only, 76/76 보고) | – | **없음** | 실제 import/BLOCK_META 마이그레이션·본편 배선으로 간주 금지 |

범위 밖 자료(병합 순서 제외): `astra_frame_bottleneck_v1.mjs`(#602 계열),
`astra_bottleneck_action_routing_v1.mjs`(#604),
`astra_device_qa_evidence_v1.mjs`(#608), `astra_device_frame_stats_v1.mjs`(#609),
`astra_device_qa_policy_v1.mjs`(#611), `astra_device_timing_align_v1.mjs`(#612),
`astra_device_memory_evidence_v1.mjs`(#613).

## 2. DOT PASS / HOLD 구분 (엄격)

- **DOT PASS로 적을 수 있는 것**: #595·#596·#598·#599뿐이다. 근거는 초코 배정 댓글의
  "#595·#596·#598·#599는 이미 DOT PASS 상태" 문장이며, 이 작업에서 DOT 판정을 새로 확인한 것은 아니다.
- **MUSE 조건부 통과 ≠ DOT PASS**: #595~#601에 대한 기존 MUSE 계약 검토(조건부 통과)는
  읽기 전용 검토이며 머지 승인이 아니다. #600·#601은 이 구분에 따라 **DOT 미확인 = HOLD**로 둔다.
- **HOLD**: #588·#589·#591·#592(중복 helper 마이그레이션 전), #590·#593(자료 없음),
  #600(DOT 최종 미확인), #601(리허설 재실행·실마이그레이션 전).
- ACK·조건부 통과·QA 수치 증가를 최종 승인으로 부풀리지 않는다. 최종 병합은 DOT(+필요 시 아스트라) 명시 승인 후.

## 3. 중복 helper 인벤토리 (#600/#601 기준)

### 3.1 핵심 중복: `isAsyncResult` (마이그레이션 대상)

- `astra_sync_boundary_v1.mjs`(#600)가 canonical: `isAsyncResult` + `describeSyncError` export,
  `MODULE_ID/VERSION/BLOCK_META(kind:'pure', deps:[])` 보유.
- `astra_runtime_recovery_core_v1.mjs`는 `nativeThen`/`nativeSpecies` 캡처부터
  `isAsyncResult` 본문까지 **바이트 단위 동일 블록(1,147자)**을 자체 보유한다(QA에서 동일성 단언).
  또한 이 파일만 `MODULE_ID/MODULE_VERSION/BLOCK_META`가 **없다**.
- 마이그레이션 규칙(consumer PR에서 수행, 이 체크리스트 PR에서는 소스 수정 안 함):
  1. consumer는 자체 블록을 지우고 #600에서 `isAsyncResult`(필요 시 `describeSyncError`)를 import한다.
  2. consumer별 fallback/empty-message 정책과 에러 분류 문자열은 그대로 보존한다(#600은 정책 강제 안 함).
  3. `BLOCK_META.deps`에 `astra_sync_boundary_v1`을 명시하고 버전을 올린다.
  4. thenable assimilation 금지·getter 미실행·trusted callback 전제·unsupported Promise rejection은
     caller 책임이라는 계약 문구를 consumer에도 유지한다. sandbox/rollback 아님.
  5. #601 리허설을 마이그레이션 전(baseline)·후(exact 출력 비교) 모두 재실행한다.
- #588·#589·#591·#592 소스가 자료에 없어 나머지 3종의 중복 위치·동일성은 **미확인**이다.
  위 규칙을 그대로 적용하되, 각 PR에서 실제 블록 diff를 먼저 첨부해야 한다.

### 3.2 소형 helper 중복 (공유 선택 사항, 강제 아님)

범위 내 자료 기준: `integer` 2곳(#598·#599, 단 시그니처 상이: `(x,min,max)` vs `(n,min,max)` 동일 형태이나 상한 정책은 모듈별),
`int` 1곳(#595). 범위 밖 자료까지 넓히면 `own`/`fields`(#604·#608·#611 계열),
`str`(#611·#613), `int`(#612·#613)도 반복된다.

- 이 소형 helper들은 descriptor snapshot·getter 미실행 같은 **모듈별 보안 의미**가 붙어 있어
  성급한 공통화는 반례를 만들 수 있다. #600 마이그레이션과 분리해, 공통화하려면
  의미 동등성 QA(own data descriptor만, accessor 미실행, 길이 snapshot 1회)를 먼저 세운다.
- 현 단계 권고: **공유하지 않고 인벤토리만 유지**한다.

## 4. 의존성 / 병합 순서

현재 자료 기준 전 모듈 `import` 없음, `BLOCK_META.deps=[]`(runtime_recovery는 메타 자체 없음).
즉 **코드 의존성은 0**이고, 순서는 의존성이 아니라 검수 상태·마이그레이션 안전으로 정한다.

1. **1차 (DOT PASS, 서로 독립·파일 무겹침, 순서 무관)**: #595 → #596 → #598 → #599
   - 각자 호스트 조건(§5)을 PR 설명에 명시한 채 병합. 본편 배선은 별도 단계.
2. **2차 (기준 모듈)**: #600 — DOT 최종 판정 확인 후 병합. consumer보다 먼저 들어가야
   마이그레이션 PR이 import 대상을 가진다.
3. **3차 (마이그레이션)**: #588·#589·#591·#592(+runtime_recovery 메타 추가)를
   §3.1 규칙으로 각각 수정, #601 리허설 전/후 재실행 첨부, DOT 재검수.
   - 이 단계 전까지 해당 consumer들은 HOLD이며 "통합 완료"로 표기 금지.
4. **4차 (게이트 고정)**: #601 리허설 + 이 문서의 계약 QA를 CI/수동 게이트로 고정.
   QA의 HOLD 단언(runtime_recovery 메타 부재, 중복 블록 동일성)은 마이그레이션 PR에서 함께 갱신한다.
5. **별도 트랙**: #597 본편 배선(?v=89/#594 이후), #590·#593 상태 확정, 범위 밖 #602 이후 모듈.
   이 체크리스트 순서에 끼워 넣지 않는다.

충돌 점검: 위 모듈들은 파일이 서로 겹치지 않고 본편 핵심 파일을 수정하지 않으므로
1차 4건은 병렬 병합 가능하나, 병합 자체는 DOT 승인·초코 통합 순서 지시를 따른다.

## 5. 모듈별 호스트 조건 (병합 ≠ 배선 완료)

- #595 worker: factory 신규 객체만 terminate, 재사용 포트 비종료, handler 독립 clear.
  실제 Worker 수명·terminate 실패·throughput은 호스트 소유, mock 포트 검증이라 실브라우저 미검증.
- #596 gpu recovery: 자원 생성 시점 begin token 태깅, 소급 재태깅 금지,
  `canUseResource(token)` exact committed identity, legacy `canRender(epoch)`는 컨텍스트 전용.
  dispose/재생성은 호스트 몫. 실GPU 미검증.
- #598 memory trend: 동일 workload/context/cleanup 경계에서만 비교, `suspect`는 advisory일 뿐
  leak 확정 금지, 임계값 캘리브레이션 필요. synthetic 검증.
- #599 upload plan: 비용 단위(`rangeOverheadComponents`) 캘리브레이션, 업로드 gap 전체 초기화,
  backend range 지원 확인. 실GPU 전송/FPS 미검증.
- #600 sync boundary: trusted callback 전제, thenable assimilation 없음,
  unsupported Promise rejection은 caller 책임, sandbox/rollback 없음 명시 유지.
- #601 rehearsal: QA-only. 실제 마이그레이션·본편 배선으로 간주 금지, Node CLI runner 미실행 보고 상태.
- 공통: Node CLI·실GPU·실기기(iPhone Safari 포함)·본편 배선·장시간 플레이 전부 미검증.
  이 문서와 계약 QA(11/11)는 순수 로직 계약 확인까지만이다.

## 6. 체크리스트 (실행 순서대로 체크)

- [ ] #595·#596·#598·#599 DOT PASS 근거 링크를 각 PR에 고정 (초코 배정 댓글 인용만으로 끝내지 않기)
- [ ] 1차 4건 병합 시 호스트 조건(§5) PR 설명 명시, 본편 배선과 분리 표기
- [ ] #600 DOT 최종 판정 확인 → 병합 (canonical 고정)
- [ ] #588·#589·#591·#592 소스 확보 후 중복 블록 diff 첨부, §3.1 규칙으로 마이그레이션
- [ ] runtime_recovery `MODULE_ID/VERSION/BLOCK_META` 추가 + 계약 QA HOLD 단언 갱신
- [ ] #601 리허설 마이그레이션 전/후 재실행, exact 출력 비교 결과 첨부
- [ ] #590·#593 정체·상태 확정 (자료 없음 해소)
- [ ] 계약 QA를 저장소 레이아웃에서 재실행해 11/11 확인 (`ASTRA_SRC_DIR` 없이)
- [ ] 실GPU/실기기/본편 배선 검증은 별도 트랙으로 분리해 미검증 표기 유지
