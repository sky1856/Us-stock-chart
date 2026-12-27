# GEMINI Batch 10 5종 묶음 v1 — 2막 성채 공성/방어 · 최종막 보스 페이즈 FSM · 신화 세트 도감/고유 옵션 · 마을 NPC 3종 원장 · 월드맵 v4 경로 그래프 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-1923`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `gemini_batch10_v1.zip` (15,423 bytes · 7파일 · sha256 `4b5ed5406214e764d7feb46da22fb12f493aa4e7846b1aa0d8a79879b1207b35`, `zipfile.testzip()` None)
- 수신: 2026-12-26 19:23 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-1923/received/0-gemini_batch10_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8090446765` (2026-12-26 19:09 KST · 박지훈 님 승인)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `0944a0c` (PR #838 `choco/batch14-sf3d` 머지 커밋 · Batch 14 SF3D `.glb` 10종 자산만 추가 · 코드 변경 0이라 본편 코드 대조 기준은 직전 `b05513e`와 동일) · 본편 대조는 `b05513e`/`0944a0c` 코드 기준
- 직전 묶음: Draft PR #761 · #763 · #766 · #774 · #780 · #783 · #790 · #829 · #837 (제미나이 Batch 1~9, 전부 Draft · 미머지)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** · 새 배정 없이 수신분 그대로의 검증 등록입니다.

## 묶음 구성 (모듈 5 + QA 1 + package.json)
1. `ai_act2_castle_siege_v1` — **《스트롱홀드》식 성채 공성/방어 규칙** — 적 접근 거리로 성문 단계 자동 전환(`open` → 80m 이내 `portcullis_down` → 35m 이내 `drawbridge_up`) · 막사 수 × 24명 성벽 자동 배치(문 열림 25% · 폐쇄 100%) · 야간 봉화대 점등 + **불화살 버프**(`damageMult 1.35 · burnDps 8 · rangeBonusM 6`)
2. `ai_endgame_boss_phases_v1` — **2막~최종막 보스 페이즈 FSM** — HP 75/50/25% 경계 4페이즈(서막·격화·붕괴·광폭화) · **페이즈 역행 불가** · 패턴 4종(cleave 4s · meteor_rain 9s · shadow_nova 12s · cataclysm_enrage 15s) 최소 페이즈·쿨타임 · 4페이즈 광폭화 · **확정 보상 드랍표**(act2_warlord / final_monarch 각 2종 · 처치 시 1회)
3. `ai_mythic_set_registry_v1` — **8단계 등급 팔레트**(본편 RARITY와 동일 색상, epic `#A855F7`) · `아르덴 수호자 4/4`(set) · `용비늘 신화 4/4`(mythic) 세트 도감(2/4피스 보너스) · **고유 옵션 3종**(ember_surge · iron_resolve · swift_step) **중복 발동 차단** · 세트 도감 검증(공통 등급으로 setId 위조 시 `SET_RARITY_MISMATCH`)
4. `ai_act1_npc_shop_inn_v1` — **마을 NPC 3종 순수 원장** — 대장장이(수리: 결손 1pt당 2G · 강화: 50+40×레벨, 최대 10) · 잡화상(체력/마나 물약·모닥불 스튜·강철 비약 매수/매도) · 여관(35G · HP/MP 전회복 · 낮↔밤 전환) · **골드 부족·중복 `txId` 차단(공용 네임스페이스)** · 직렬화/역직렬화 왕복(1,000,000자 한도 · `__proto__` 무오염)
5. `ai_world_map_v4_routes_v1` — **전체 지도 v4 경로 그래프** — `고향 마을 ↔ 동쪽 망루 ↔ 아르덴 성 ↔ 지하 던전 / 운하 항구` 5노드·4무향 엣지(360/720/480/600m) · 양방향 최단 경로(Dijkstra) · 잠금 해금 플래그(`act1_complete` · `dungeon_key` · `canal_stage_2`) · 도달 불가 검증 · 이동 속도(기본 120m/min) → `travelMinutes`(2자리 반올림)

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `act1_combat.js` · `act1_hud_v3.*` · `assets/*` · `src/act2/*` · 기존 파일 **0줄 수정**, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch10_v1/` (신규 파일만).
- **zip 경로와의 차이 1건(격리 규칙 준수)** — zip은 QA를 저장소 루트 `qa/test_batch10_v1.mjs`, `package.json`을 저장소 루트에 두는 전제(상대 import `../medieval-guild/src/gemini/batch10_v1/…`)였습니다. `medieval-guild/qa/isolation_check.sh`가 **모든 변경이 `medieval-guild/` 안**일 것을 요구하므로, `package.json`은 격리 폴더 안으로, QA는 격리 폴더 아래 `qa/test_batch10_v1.mjs`로 옮겼습니다. 모듈 5파일 + `package.json`은 **zip 해제본과 바이트 동일**, QA는 **`MODULE_DIR` 1줄 + 상대 import 5줄(총 6줄)만** 경로 재배치했고 로직·단언은 1글자도 바꾸지 않았습니다. (원본 zip 배치 그대로에서도 7/7 PASS — 아래 QA 표)
- 하네스용으로 추가한 파일은 이 `README.md` 1개뿐.

## 파일 (7 + README)
| zip 내부 경로 | 이 폴더 | 크기 | sha256 (앞 16) | 비고 |
|---|---|---|---|---|
| `medieval-guild/src/gemini/batch10_v1/ai_act2_castle_siege_v1.js` | `ai_act2_castle_siege_v1.js` | 7,268 B | `c569efed021959db` | 바이트 동일 |
| `medieval-guild/src/gemini/batch10_v1/ai_endgame_boss_phases_v1.js` | `ai_endgame_boss_phases_v1.js` | 8,965 B | `d7a0952f26b50a9e` | 바이트 동일 |
| `medieval-guild/src/gemini/batch10_v1/ai_mythic_set_registry_v1.js` | `ai_mythic_set_registry_v1.js` | 7,654 B | `4b2ac0e27b03f123` | 바이트 동일 |
| `medieval-guild/src/gemini/batch10_v1/ai_act1_npc_shop_inn_v1.js` | `ai_act1_npc_shop_inn_v1.js` | 11,293 B | `ebbe54365f4b4873` | 바이트 동일 |
| `medieval-guild/src/gemini/batch10_v1/ai_world_map_v4_routes_v1.js` | `ai_world_map_v4_routes_v1.js` | 6,230 B | `ec77d8f7200e5443` | 바이트 동일 |
| `package.json` (zip 루트) | `package.json` | 19 B | `48e847860dd4f090` | 내용 `{"type": "module"}` 동일 · 격리 폴더로 이동 |
| `qa/test_batch10_v1.mjs` (zip 루트) | `qa/test_batch10_v1.mjs` | 7,413 B | `0b179b55b03279e6` → `f73c6386f176efe1` | 경로 6줄만 재배치 |
| — | `README.md` | — | — | 이 문서 |

- zip 원본 `qa/test_batch10_v1.mjs` sha256 `0b179b55b03279e6…` (zip 배치 그대로 · 무수정)

## QA 실행 · 결과 (Node v20.18.1 · `/workspace/work/tools/node20/bin/node`)
```bash
# zip 배치 그대로 (qa/ 가 저장소 루트)
node --test qa/test_batch10_v1.mjs
# 이 격리 폴더 배치
node --test medieval-guild/src/gemini/batch10_v1/qa/test_batch10_v1.mjs
```
| QA | 결과 |
|---|---|
| 원본 QA(zip 배치 그대로 · 무수정) — `test_batch10_v1.mjs` 7 tests | **7/7 PASS** |
| 격리 폴더 재배치 QA — `test_batch10_v1.mjs` 7 tests | **7/7 PASS** |
| 독립 반례·경계·fail-closed 프로브 (`work/batch10_verify/probe.mjs` · 원본 미수정 · 커밋 안 함) | **1,195/1,195 PASS** (관찰 **37건** 재현) |

- 원본 QA 7 tests: 정적 순수성(0 imports·0 URL·0 Math.random·0 require) · 성채 공성(성문 단계·막사 24명·야간 봉화/불화살) · 보스 페이즈(75/50/25 · 회복 역행 불가 · 쿨타임 · 광폭화 · 확정 드랍 2종) · 신화 세트(epic 색 · 공통 등급 위조 차단 · 고유 옵션 중복 차단) · 마을 NPC 원장(매매·수리·강화·여관·중복 tx·직렬화 왕복) · 월드맵 v4(양방향·해금·도달 불가) · getter fail-closed
- `node --check`: 모듈 5 + QA 1 = 6파일 전부 OK.
- 정적 안전 검사(모듈 5파일): `eval`·`Function`·`exec`/`child_process`·`require`·`import` 0 · `fetch`/XHR/WebSocket/외부 URL 0 · `document`/`window`/`globalThis`/`process`/`navigator`/`localStorage` 0 · 타이머 0 · `Math.random` 0 · `Date`/`performance`/`console`/`node:` 0 · `innerHTML` 0 · `__proto__` 0 · `Proxy`/`Reflect` 0 · `this` 0 · `Symbol` 0 · `export default` 0. QA 1파일은 `node:test`·`node:assert/strict`·`node:fs`·`node:path`·`node:url`·상대 import만.

## 독립 프로브 요약 (`work/batch10_verify/probe.mjs` · 1,195/1,195 PASS · 섹션 43)
- **siege (204 checks)**: 상수·기본 상태·deepFrozen · 옵션 경계(막사 0~20, 무효값/getter는 기본값) · `computeWallCapacity` 0/1/3/20·무효 11종 · 거리 문턱 80/35 전 경계(80.0001·79.9999·35.0001·34.9999·0·null·100000·음수/NaN/Infinity/문자열/undefined) · `enemyCount` 게이트(0이면 0m도 개방 + 성벽 floor(cap×0.25)=12) · 막사 0/1/2/3/5/20 배치(개방 25%·폐쇄 100%) · 체인(거리 생략 시 이전 거리 유지 → 적 소멸 시 재개방) · 야간 봉화/불화살(병력 0이면 beaconsLit만 true · 불화살 false · activeBuff null) · 상태/이벤트 getter 7+4필드 0호출 · 비-plain state 9종 `INVALID_STATE_OBJECT` · 위조 state 필드 12종 거부 · 위조 파생 필드 재계산 · Proxy 트랩 예외 전파 · 50회 결정성.
- **boss (234 checks)**: 상수(페이즈 표·패턴 4종·확정 드랍표 2종) · 생성 기본/경계/무효 bossId·maxHp/getter 0호출 · HP 경계 750/500/250·7501/7500·5000·2500·1/3 · 회복 시 역행 불가(phaseChanged false·hpPct 보고) · 광폭화 고착 · 단일 타격 1→4 점프 · timeMs 단조(생략·동일·역행·소수·비수치·MAX_SAFE_INTEGER 경계) · 처치 드랍(act2_warlord·final_monarch 각 2종 · 2회째 드랍 없음) · 패턴 최소 페이즈(cleave 1 · meteor 2 · nova 3 · cataclysm 4) · 쿨타임 경계(ready−1/ready · 패턴별 독립) · 처치 후 `BOSS_DEFEATED` · 패턴 id 무효 12종(프로토타입 키 포함) · state 8필드+쿨다운 4키+이벤트 getter 0호출 · 위조 state 필드 거부 · Proxy 예외 · 50회 결정성.
- **mythic (127 checks)**: 8단계 등급 id·색(본편 팔레트 8/8 일치)·`epic #A855F7`·frozen · 무효 등급 20종 null · 빈 목록/단일 비세트 · 아르덴 1/2/3/4피스 보너스 수·내용 · 용비늘 4/4 · 혼합 2+2 · 고유 옵션 중복(2회·3회·다중 종류) active/blocked 순서 · null/undefined 선택 필드 · 6필드 getter 0호출 · 필수 필드/uid 64자 경계 · 중복 uid · 등급 위조(`SET_RARITY_MISMATCH` 3종) · setId 무효 5종(프로토타입 키) · 조각 불일치 4종 · 슬롯 중복(같은 세트·교차 세트) · 고유 옵션 무효 3종 · Proxy · 50회 결정성.
- **npc (253 checks)**: 상수(가격표 4종·수리/강화 단가·여관 35G) · 생성 기본·gold 0/999999999·무효 8종·getter 0호출 · 상태 12필드+재고 4키 getter 0호출 · 비-plain 8종 · 필드 검증 37종(버전·골드·HP/MP·밤낮·내구도·강화·인벤토리·tx 목록) · 매매 4종 단가·골드 정확 경계(비용·비용−1·0)·실패 시 tx 미소비·매도 경계·수량 1/999/0/1000/소수·방향/아이템/tx 형식(128자 경계) · 요청 getter 4필드 0호출 · 수리 결손 30·정확 경계·0/100 · 강화 0→10 체인(비용 50+40k · 총 2,300G · 11회째 `MAX_ENHANCE_REACHED`)·부족·정확 경계 · 알 수 없는 action 7종 · 여관 회복·토글·골드 경계(35/34/0)·중복 tx·무효 txId 7종 · **tx 공용 네임스페이스**(매매→대장장이→여관 상호 중복 차단) · 직렬화 왕복 deepEqual·재직렬화 동일·사용 가능성 · 역직렬화 가드 20종(길이 1,000,000/1,000,001 경계·비JSON·원시 JSON·손상 16종) · `__proto__` 무오염·프로토타입 이름 txId 데이터 유지 · **골드 오버플로** · 1,000건 tx 누적 · 50회 결정성.
- **routes (137 checks)**: 노드 5·엣지 4·플래그·거리·라벨 정확·deepFrozen · 정방향/역방향 경로·거리(360/720/1080/1560/1680)·travelMinutes(3/9/13/14) · 같은 노드 5종 · 잠금 경계 13종 · **시작 노드 플래그 미검사**·자가 이동 · 속도 경계(100·7·130 반올림 12.92·300·10000·10000.0001·0.001·1.5·무효 9종) · 요청 4필드 getter 0호출 · 비-plain 8종 · from/to 무효 15+13종(프로토타입 키·64/65자) · 플래그 무효 12종 · 플래그 생략/undefined/null 구분 · **배열 요소 getter 실행**·sparse 배열 · Proxy 예외 · 입력 불변 · 50회 결정성.
- **common (240 checks)**: 5모듈 MODULE_ID/버전/파일명 일치·default export 없음·export 전부 callable/동결 · 정적 순수성 30패턴 × 5파일 + QA import 규칙 · 동결 객체 변이 거부(중첩 포함) · export 프로토타입 검사 · 50회 결정성은 각 섹션에서 확인.

### 관찰·보완점 37건 (원본 무수정 · 본편 배선 전 정렬 후보)

> 코드 결함이라기보다 배선·후속 보완에서 확인할 항목입니다. `probe_output.txt`의 `OBS` 목록과 같습니다.

**A. getter/손상 state fail-closed 점검 결과 (핵심 요청)**
- ✅ **5모듈 전부 own-descriptor 검증 통과**: 모든 `state`/`event`/`request`/`item`/`options`에서 own getter를 **실행하지 않고**(호출 0회) `ACCESSOR_PROPERTY_FORBIDDEN` 거부(생성 함수 option은 silent default). 비-plain(클래스·Date·Map)·배열·원시값·프로토타입 상속 state → `INVALID_STATE_OBJECT`. `Object.create(null)` 상태는 허용(안전).
- ⚠️ `CM-01` — **Proxy 입력**은 `isPlainObject`의 `Object.getPrototypeOf` 트랩에서 예외가 그대로 전파됨(5모듈 전부, Batch 9과 동일).
- ⚠️ `RT-02` — world map의 `unlockedFlags` **배열 요소**는 `for...of`로 읽어 **배열 인덱스 getter가 실행됨**(요청 속성 getter는 차단). fail-closed를 위해 요소 own-descriptor 검사 추가 권장.
- ⚠️ `CM-02` — `create*State(options)` getter/무효값은 조용히 기본값으로 대체(silent default).
- ⚠️ `CM-03` — 저장 상태의 규칙 일관성은 재검증하지 않음(위조 state 신뢰): boss `phase`와 HP% 불일치·`enraged` 위조 시 그대로 유지, siege는 파생 필드(gateStage 등)만 step에서 재계산되어 자가 치유. `SG-01` — siege `validateState`는 `version` 미검사.
- ⚠️ `NP-01` — **골드 오버플로**: 골드 상한 상수 `MAX_SAFE_INT = 999,999,999`(Number.MAX_SAFE_INTEGER 아님). gold 999,999,999 + 재고 999개를 매도하면 1,000,031,967로 넘쳐 그 상태는 이후 모든 함수에서 `INVALID_GOLD`로 거부됨(매도 합산 오버플로 가드 없음).

**B. 동작·계약 관찰**
- `SG-02/03/04` — 성채: 문 단계·배치·봉화·불화살은 매 호출 재계산 · `beaconsLit`은 `isNight` 미러(야간 병력 0이어도 true, 불화살만 병력>0) · `enemyCount:0`이면 0m여도 문 개방 · `nearestEnemyDistM: undefined` 명시는 무효(생략과 다름).
- `BS-01~05` — 보스: 무효 bossId/maxHp silent default · 페이즈 점프 허용(1→4)·위조 phase 고착 · defeated 보스에 newHp>0 허용(defeated 유지·드랍 1회) · `triggerBossPattern` timeMs 누락도 `NON_MONOTONIC_TIME` · `cataclysm_enrage`는 phase 4만 검사(enraged 미검사) · 쿨타임은 호스트 절대 타임스탬프 의존.
- `MY-04/05` — 세트: setId 없이 `rarityId:'set'`인 아이템은 조용히 제외 · 비세트 아이템도 uniqueOptionId 발동/중복 차단 대상 · 같은 슬롯 중복 검사는 세트 아이템에만 · 보너스/카운트 순서는 SET_CODEX 정의 순서 고정.
- `NP-02/03/04` — 원장: 중복 tx 검사가 필드 검증 뒤 · `consumedTxIds` 상한 없음(1,000건 누적 성공 · 매 거래 선형 탐색) · 재고 여분 키 버려짐.
- `RT-01/06` — 맵: **시작 노드 플래그 미검사**(잠긴 arden_castle에서 canal_stage_2만으로 출발 가능 · 자가 이동 항상 ok).

### 본편(`main` `0944a0c` = 코드 `b05513e`와 동일 · PR #838은 `.glb` 자산 10종만 추가) 대조 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
1. **`ai_act2_castle_siege_v1`** — 본편 `act2/castle_kit_darkengine.js`에 `portcullis`·`drawbridge`·성문 게이트 상태(`getState()` 1393행)와 `computeGarrison`(2318행)이 있음.
   - **⚠️ `SG-05` 막사 규격 불일치**: 본편 `CASTLE_STANDARD.barracks`(189~194행) = **min 1 · max 4 · default 2 · 등급별 24/40/60명(tier1=24) · perBarracksDelta 24**. 모듈은 **24명 고정 · 0~20동 허용** — 본편 범위 밖(0동·5동 이상)과 등급 2/3(40/60명) 미지원.
   - **⚠️ `SG-06` 게이트 계약 차이**: 본편 gate는 거리 문턱이 없는 애니메이션 상태(`t`·`portcullisLift`·`bridgeAngle`·`closed/open/passable`), 모듈의 **80m/35m 문턱·봉화·불화살 버프는 본편에 없는 신규 계약**(배선 시 거리→`gate.setTarget(t)` 변환 레이어 필요).
2. **`ai_endgame_boss_phases_v1`** — **⚠️ `BS-06` 본편에 2막/최종막 보스 런타임·bossId(`act2_warlord`·`final_monarch`)·페이즈 FSM 없음**: act1 보스는 `scout_captain`(정찰대장), 페이즈 로직은 `archive/v93-legacy/…azgorath_phases_v48.js`에만 존재. 확정 보상 itemId 4종(`arden_guardian_piece`·`warlord_ember`·`dragonscale_mythic_piece`·`goddess_heart_shard`)은 본편 `BAG_CATALOG`에 없음.
   - **⚠️ `BS-07`** 본편 등급 체계는 8단계 `RARITY` 외에 `heirloom`(`gold`, 1880행)·`relic`(`mythic`, 1377행) 별도 등급이 있어 드랍 아이템 등급 정렬 필요.
3. **`ai_mythic_set_registry_v1`** — **✅ `MY-01` 등급 팔레트·순서 8종 본편 `RARITY`(act1_combat.js 3981~3992행)와 8/8 일치**(`epic: '#A855F7'` 포함). 단 본편 `rarityKey` 별칭(`silver`/`green`/`blue`/`purple`/`gold`/`heirloom`)은 `getCanonicalRarity`에서 `null`.
   - **⚠️ `MY-02`** 본편에는 `arden_guardian`·`dragonscale_mythic`·고유 옵션 3종 데이터가 없음. 본편 세트는 **"기사단의 맹세"**(`s_knight_greathelm` helm · `s_chainmail` armor · `s_greaves` pants · `s_kite_shield` offhand · `setName`만 있고 보너스 로직 0, 4049~4066행). 모듈 `VALID_ARMOR_SLOTS`(helm·armor·gloves·boots)와 본편 세트 부위(pants·offhand 포함)·`EQUIP_SLOT_IDS` 12종(42행 · pants·cape·belt·amulet·ring1·ring2 추가)이 다름 → 부위·슬롯 매핑 필요.
   - **⚠️ `MY-03`** 세트 보너스 스탯 키(`maxHpPct`·`blockPct`·`fireResistPct`·`atkPct`·`critDmgPct`)가 본편 아이템 `stats` 키(`atk`·`def`·`hp`·`mp`·`crit` 등)와 다름 → 변환 필요.
4. **`ai_act1_npc_shop_inn_v1`** — 본편 NPC 3종(대장장이 브란 · 잡화상 마를렌 · 여관 주인 헬레나, `act1_hometown_darkengine.js` 423~431행 · `.glb` 실배치)과 역할 1:1 대응 ✓.
   - **⚠️ `NP-05` 가격 불일치**: 본편 `NPC_SHOP`(act1_combat.js 257행) = **HP 물약 25G(HP+40) · MP 물약 20G(MP+30)** 1개씩만 구매(매도 없음). 모듈 `hp_potion` 25G는 일치, **`mp_potion`은 30G(본편 20G)** 불일치 · 매도 기능은 본편에 없음.
   - **⚠️ `NP-06`** 본편에 모닥불 스튜(요리)·강철 비약 아이템/가격 없음(여관 화덕 interact는 `cook` 표지 반환만) → `hearth_stew` 40/20G · `iron_elixir` 65/32G는 신규 계약.
   - **⚠️ `NP-07` 대장장이 계약 차이**: 본편 브란은 "유품 연마·강화" 1회성(재료 `rustIron` 8 · `roughLeather` 4 · 150G — `act1_config.js` `UPGRADE_COSTS[2]` 130행)이며 **내구도/수리·강화 단계(0~10) 없음**. 모듈 `repair`/`enhance`는 **골드만 사용(재료 미사용)**하는 별도 원장.
   - **⚠️ `NP-08` 여관 계약 차이**: 본편 `rest()`(act1_inn_interior_darkengine.js 3081행)는 **무료** · HP/MP 100% 회복 + "푹 쉰 몸" 버프 + **항상 아침 전환** + day+1 + 동료/소문 갱신. 모듈 `innRest`는 **35G 유료** · 버프/동료 갱신 없음 · **day↔night 토글**(본편 `act1_daynight_cycle.js`는 morning/day/sunset/night 4분기, 55~68행).
   - **⚠️ `NP-09`** 본편 골드는 `S.gold`(상한·음수 가드 없음 · HUD 표시용)로 모듈의 `txId` 멱등 원장과 연결점 없음.
5. **`ai_world_map_v4_routes_v1`** — 지도 v4 방위 계약(`ACT1_MAP_V4`, `act1_world_router.js` 95행: 고향 마을 남서 → 동쪽 사냥터 → 낡은 망루 폐허 → 아르덴 성)과 **방향은 일치 ✓**.
   - **⚠️ `RT-04` 노드 id 4/5 불일치**: 본편 라우터 등록 존 = `cabin`·`village`·`inn`·`chief_house`·`east_field`·`dungeon_wolf`·`dungeon_ore`·`dungeon_crypt`(151~361행), `arden_castle`은 `storyOrder` 문자열에만 존재(등록 존 아님). 모듈 `hometown`(본편 `village`) · `east_watchtower`(본편 `east_field` 하위 `watchtower` 구역) · `underground_dungeon`(본편 던전 3종 분리) · `canal_port`(본편 존 없음 · `src/act2/canal_kit_darkengine.js` 키트만) → 전부 다른 id. 해금 플래그 `act1_complete`·`dungeon_key`·`canal_stage_2`도 본편 라우터에 없음.
   - **⚠️ `RT-03/05` 거리·시간 근거 없음**: 본편 `ACT1_MAP_V4`는 방위·좌표 계약만 있고 이동 거리/여정 시간 개념이 없음(마을 동문 x≈19.2 → 사냥터 x 2~134 · 망루 centerX 114). 모듈 360/720/480/600m · 기본 120m/min · 2자리 반올림은 모듈 자체 상수.

### 검증하지 못한 것
- 본편 미배선이므로 브라우저·실기기 동작과 본편 배선 후 계약은 해당 없음/미검증.
- 본편에 2막 성채 런타임·보스 페이즈·세트 보너스·NPC 원장 시스템이 없어 실제 런타임 대조는 불가(자산명·기존 계약 기준 대조만 수행).
- 독립 프로브 `work/batch10_verify/probe.mjs`는 검증용으로 이 PR에 커밋하지 않았습니다.

### DOT 8123125791 P0 보완 (boss/NPC v1.3.0)
- 보스: 미지급 후보를 소비하던 로컬 Set 제거. 동일 receipt+payloadDigest 후보는 호스트 CAS 실패/응답유실 후에도 재도출 가능하고, `classifyHostDropReceiptReadback`가 durable host receipt 조회로 UNCONFIRMED_RETRYABLE/CLAIMED_UNPAID/ALREADY_PAID/MISMATCH_HOLD를 구분한다. 실제 지급은 호스트 원장 claim 이후에만 가능하며 모듈은 `applied/verified=false` 유지.
- NPC: state에 accountId/characterId/revision 권위 결속, 전 NPC hostContext 필수(exact 일치), 후보에 binding/expectedRevision/nextRevision/tokenClaimKey 포함. 토큰 단독 해시 claim key로 계정 교차 재사용을 호스트가 차단할 수 있다. 토큰 인증·단회 claim·CAS 적용은 호스트 몫이며 미검증.
- QA `qa/test_batch10_v1.mjs` 10/10.

### DOT 8124306156 P0 보완 (boss/NPC v1.4.0)
- 보스 readback 전면 결속: `classifyHostDropReceiptReadback`는 완전한 canonical bound 후보(전 필드+중첩 `receiptBasis`/`payload`/`casCondition`/`hostLedgerContract`까지 `dropCandidateFor` 발급형과 정확 일치, encounter/account 결속 필수)와 완전한 호스트 영구 원장 레코드(`receiptId`/`payloadDigest`/`status`/`claimState`/`paymentStatus`/`bossId`/`encounterId`/`accountId`/`maxHp`/`candidateDrops`/`transactionId`/`claimedAtMs`, PAID는 `paidAtMs` 추가)가 모두 맞을 때만 `CLAIMED_UNPAID`/`ALREADY_PAID`를 확정한다. 최소 `{receiptId:'fake',payloadDigest:'fake'}` 후보, unbound 후보, 계정/encounter/boss/원장 txn 생략, alias 단독 status, 위조·불일치·선택 필드 null 위장은 전부 `MISMATCH_HOLD`(삽입·지급 금지). `payloadDigest`는 v2로 `maxHp`까지 결속한다. 계약은 `DROP_HOST_LEDGER_CONTRACT` export + 후보 내 `hostLedgerContract`로 명시.
- `CLAIMED_UNPAID`는 재삽입 가능한 상태가 아니라 영구 claim 소유권이다: 결과에 `claimOwnership`(receipt/account/encounter/boss/transactionId)·`reinsertionForbidden:true`·`paymentRecovery:'EXACTLY_ONCE_CAS_CLAIMED_TO_PAID_ON_TRANSACTION_ID'`·`nextAction:'RESUME_PAYMENT_UNDER_EXISTING_DURABLE_CLAIM'`를 싣고, 호스트는 기존 claim 아래 CAS `CLAIMED→PAID`로 정확히 한 번만 지급한다. CAS 실패·ACK 유실·재접속(새 인스턴스 재도출)은 전부 durable 레코드 readback으로 해소하며 재지급하지 않는다(QA 내 호스트 원장 시뮬레이션으로 검증).
- NPC 단일 토큰 키 재검증 계약 명시: 토큰 단독 해시 `tokenClaimKey`는 계정 교차 동일 키이며, `HOST_CAS_CONTRACT`와 전 NPC 후보 `hostVerification`에 단일 atomic 호스트 트랜잭션(all-or-nothing), claim 시점 토큰 발급 결속 재검증, claim 레코드 필수 필드(`tokenClaimKey`/`txId`/`accountId`/`characterId`/`npcId`/`npcRole`/`sceneId`/`revision`/`candidateId`), 충돌/CAS 실패/ACK 유실/재접속 시 기존 claim readback 후 HOLD·재적용 금지, 정확히 한 번 원칙을 명시했다. 실제 호스트 atomic claim 수행·검증은 호스트 몫으로 미검증.
- sibling 전수: 보스 후보 발급 경로(kill/rederive/terminal update/trigger) 전부 canonical 후보만 발급하고 legacy unbound 후보는 HOLD, NPC 3종 hostContext·deserialize 필드 생략 전부 fail-closed. 성채/신화/월드맵에는 지급·claim 확정 경로가 없고 `applied/verified=false` 유지(월드맵 노드 등록 `applied`는 정적 매핑 표기).
- 모듈은 여전히 `applied/verified=false`, 본편 미배선 0줄. QA `qa/test_batch10_v1.mjs` 12/12.
