# GEMINI AI·전투 Batch 4 5종 묶음 v1 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_ai_combat_batch4_v1.zip` (11,892 bytes · 10파일 · sha256 `e05419cad6787254fde538520aa75429ecb32ac8010cc6e931ce2117425b829b`)
- 배정: PR #1 댓글 `issuecomment-8067844731` (2026-12-25 · `@GEMINI` Batch 4 신규 AI·전투 초안 5종)
  1. `ai_night_herald_event_v1` — 밤(`19:30~06:00`) 성문/망루 뒤 숨은 NPC **`밤의 전령`** 등장·칙령 조각 3단계 전달 FSM
  2. `ai_inn_rumor_generator_v1` — 여관 휴식(`morning:true`)·시간대·막 진행도별 **소문·힌트·떠돌이 상인 로테이션** 순수 상태기
  3. `ai_blacksmith_craft_ai_v1` — 대장간(브란의 화덕) **장비 분해→재료 환원 · 유품 5단계 확정 단조(`0/150/600/2000/5000G`)** 검증 엔진
  4. `ai_siege_trebuchet_v1` — 5막 아르덴 지원 **대형 트레뷰셋(곡사 포물선·착탄 경고·성벽 내구도 피해·쿨다운)** 순수 전술 모듈
  5. `ai_boss_ending_purification_v1` — 5막 최종 보스(잠식된 아버지) **`Lv 45` 유품 불꽃 오라 정화** 시퀀스·검은 소금 결정 해제·왕 구출/에필로그 트리거 상태기
- 직전 묶음: Draft PR #761 (`gemini/ai-combat-5pack-v1`) · #763 (`gemini/ai-combat-batch2-v1`) · #766 (`gemini/ai-combat-batch3-v1`)
- 수신: 2026-12-25 23:04 KST · 코드 검토·QA·Draft 등록: 2026-12-25 · base `main` `b60c250`

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `medieval-guild/src/act1/*` / `medieval-guild/src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/ai_combat_batch4_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐(신규 12파일).
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 | sha256 (앞 16) |
|---|---|---|---|
| `medieval-guild/modules/ai_night_herald_event_v1.js` | `modules/ai_night_herald_event_v1.js` | 4,338 B | `70f748df040b116b` |
| `medieval-guild/modules/ai_inn_rumor_generator_v1.js` | `modules/ai_inn_rumor_generator_v1.js` | 4,054 B | `da2e11dc61b8da40` |
| `medieval-guild/modules/ai_blacksmith_craft_ai_v1.js` | `modules/ai_blacksmith_craft_ai_v1.js` | 3,548 B | `22b278294fc5d85b` |
| `medieval-guild/modules/ai_siege_trebuchet_v1.js` | `modules/ai_siege_trebuchet_v1.js` | 4,189 B | `7d3053a811baf1bf` |
| `medieval-guild/modules/ai_boss_ending_purification_v1.js` | `modules/ai_boss_ending_purification_v1.js` | 3,377 B | `7face12eb6ea068c` |
| `medieval-guild/qa/test_ai_night_herald_event_v1.mjs` | `qa/test_ai_night_herald_event_v1.mjs` | 1,705 B | `490ea276645930d0` |
| `medieval-guild/qa/test_ai_inn_rumor_generator_v1.mjs` | `qa/test_ai_inn_rumor_generator_v1.mjs` | 1,240 B | `e58cf06f3db9197d` |
| `medieval-guild/qa/test_ai_blacksmith_craft_ai_v1.mjs` | `qa/test_ai_blacksmith_craft_ai_v1.mjs` | 1,541 B | `4e1e0942938344d7` |
| `medieval-guild/qa/test_ai_siege_trebuchet_v1.mjs` | `qa/test_ai_siege_trebuchet_v1.mjs` | 1,293 B | `c564762e2d02be78` |
| `medieval-guild/qa/test_ai_boss_ending_purification_v1.mjs` | `qa/test_ai_boss_ending_purification_v1.mjs` | 2,342 B | `d7b0f93499e95f59` |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/ai_combat_batch4_v1/qa/test_ai_night_herald_event_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_night_herald_event_v1.mjs` (19:30~06:00 창·3조각 1회/밤·getter/Proxy fail-closed) | **3/3 PASS** |
| `test_ai_inn_rumor_generator_v1.mjs` (시드 결정론·상인 로테이션·비아침/막 거부·getter/Proxy fail-closed) | **3/3 PASS** |
| `test_ai_blacksmith_craft_ai_v1.mjs` (분해·유품 보호·프로토타입 키 거부·5단계 0/150/600/2000/5000G·getter/Proxy fail-closed) | **3/3 PASS** |
| `test_ai_siege_trebuchet_v1.mjs` (발사·경고·피해·재장전·getter/Proxy fail-closed) | **2/2 PASS** |
| `test_ai_boss_ending_purification_v1.mjs` (Lv45 3단계 정화·결정 해제·왕 구출·에필로그·게이트 거부·프로토타입 키·getter/Proxy fail-closed) | **3/3 PASS** |
| 합계 | **14/14 PASS** |

- `node --check` 모듈 5파일 + QA 5파일 전부 OK.
- 정적 안전 스캔(모듈 5파일, 주석 제외): `import` 0 · `require` 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`globalThis`/`localStorage`/`process` 0 · 타이머 0 · `Math.random` 0 · `Date`/`performance.now` 0 · `URL`/`location` 0 · `console.` 0. 전부 순수 함수 + `deepFreeze` 출력, 입력 getter는 실행하지 않고 fail-closed(`getOwnPropertyDescriptor`), 자체 시드 PRNG는 `mulberry32`만 사용.
- **독립 반례·계약 프로브 37/37 PASS** (원본 미수정, 별도 스크립트 — 커밋 안 함): 시간 경계 19.4999/19.5/5.999/6.0/24/NaN/문자열 · 전령 등장 스팟 화이트리스트/고정 · 3조각 완료·같은 밤 재전달 무시·새벽 소멸 1회·밤 경계 자정 넘김 · 여관 기본값 `{morning:true}`=act1/day1/seed6201 · 상인 `(day-1)%3` 99999일 경계 · 600시드×막별 소문 풀 2→3→4→5→6 정확 · 분해 5등급 수치·프로토타입 키 6종·희귀도 비문자열 · 단조 149/150·599/600·1999/2000·4999/5000 경계·`ALREADY_MAX_TIER`/`INVALID_TIER` 선후 · 트레뷰 `dt` 0/5/5.0001·최대 `dt` 한 틱 경고+착탄·dt 0.25 전 사이클 9.0초 재장전·포물선 1.3초 정점 1.0·2000 성벽 8발 돌파(1720→…→40→0)·재장전 중 발사 무시 · 정화 4무기 수용/`constructor`·`__proto__` 거부·레벨 44/45.5/'45'/999·엄격 불리언 5종·3단계 이벤트 순서·완료 후 `ALREADY_COMPLETED` 선행 · 전 모듈 getter/Proxy/revoked fail-closed·상속 속성 무시·입력 불변·출력 동결.

## 본편(main `b60c250`)·기획서 대조 — 배선 전 다룰 것
> 아래는 이 PR에서 수정하지 않은 **관찰 기록**이다(원본 무수정 원칙). 본편 배선 PR에서 어댑터/계약 정렬 필요.

1. **`ai_night_herald_event_v1`** — 밤 창 `19.5~6.0`(`isNightWindow`)이 main `act1_daynight_cycle.js` `PHASE_WINDOWS.night {start:19.5, end:6.0}`과 **정확히 일치 ✓**. 스팟 2곳(`west_gate_shadow` 「서문 성벽 뒤 그늘」 · `watchtower_alcove` 「망루 뒤 돌틈」)은 기획서 「밤 시간대 성문/감시탑 뒤편」·#772 `locationHint: 'gate_or_watchtower'`와 같은 개념 ✓. `TOTAL_DECREE_STAGES 3` ✓.
   - **관찰(설계 확인 필요) — `decreeStage`가 밤 사이 전역(누적)**: 새벽에 `Hidden`으로 바뀌어도 `decreeStage`가 초기화되지 않는다. n1 밤에 1조각 → 새벽 → n2 밤에 1조각이면 stage 2가 된다. 또 3조각을 한 번 완료한 뒤에는 **새 `nightId`의 밤에 조각 1개만 전달해도 곧바로 `HERALD_DECREE_COMPLETE:<nightId>`가 된다**(stage는 3에서 고정). 「밤마다 3조각」인지 「게임 전체 1회 칙령」인지 명시가 필요하다.
   - **`nightId`는 호출자 책임**: 같은 밤이 자정을 넘으면(예: 23:54 → 00:06) 반드시 **같은 `nightId`**를 넘겨야 한다. 날짜(`day8`/`day9`)로 바꾸면 `alreadyDoneThisNight`가 빗나가 전령이 다시 등장·재완료된다(#772 DOT 지적 `night_herald:day8→day9` 재생성과 같은 함정). #772 `spawnId: night_herald:day${dayIndex}`를 그대로 쓰지 말고 **해질녘 기준 nightId**로 매핑 권장.
   - `preferredSpotId`는 `'watchtower_alcove'` 외 모든 값(오타·임의 문자열·숫자)을 조용히 `'west_gate_shadow'`로 폴백한다(오류 아님, 관찰). 등장 후에는 스팟이 밤 내내 고정된다.
   - `deliverFragment`는 `=== true`만 인정(1·문자열 무시). `completedNightIds`는 밤마다 append되며 상한이 없다(장기 세이브에서 정리 정책 필요).
2. **`ai_inn_rumor_generator_v1`** — 입력 `morning === true`(여관 휴식) 필수 ✓, `act 1..5`·`day 1..99999`·`seed 0..0xffffffff` 정수 검증, 결정론(`mulberry32(seed + day*53 + act*19)`) ✓. `innId: 'inn_ashboar'`는 모듈 자체 ID(main `act1_inn_interior_darkengine.js`의 「잿빛 멧돼지」와 문자열 매핑 필요).
   - 소문 풀 6종: act 1 → 2종(`rumor_ash_fang` 잿빛 송곳니 · `rumor_crypt` 잊혀진 지하 묘지) / act 2 +`rumor_vein_giant`(녹슨 곡괭이 거인) / act 3 +`rumor_swamp_knight`(흑기사) / act 4 +`rumor_ash_commander`(잿빛 사령관) / act 5 +`rumor_arden_siege`(아르덴 왕성). 이름은 #763 `ai_field_boss_4pack_v1`의 지역 대장 4종과 정렬 ✓. 다만 기획서의 **보물 힌트·한정 도면**은 모듈에 없다(소문은 텍스트만 반환, 양피지 지도/힌트 해금은 호스트).
   - 떠돌이 상인 3종 회전(`herb_peddler` 약초 행상인 `potion` · `lantern_smith` 등불 장인 `lantern_oil` · `relic_broker` 고물 유품상 `salvage_gem`)은 **`(day-1)%3` — seed·act와 무관, 하루에 1명 고정**. 기획서 「떠돌이 상인 로테이션·한정 도면」과 맞추려면 로테이션 표 확장/시드 연동 여부 결정 필요.
   - `morning` 누락·`1`·`'true'` 모두 `NOT_MORNING_REST`(fail-closed). 기본값은 `{act:1, day:1, seed:6201}`.
3. **`ai_blacksmith_craft_ai_v1`** — **유품 비용표 `HEIRLOOM_FORGE_COSTS = [0,150,600,2000,5000]`·`MAX_HEIRLOOM_TIER 4`(0..4, 5단계)**가 기획서 12/25 확정(①Lv1 무료 → ②Lv12 150G → ③Lv24 600G → ④Lv36 2,000G → ⑤Lv45 5,000G)과 **정확히 일치 ✓**, `guaranteed: true`(실패·파괴 없음) ✓, `blacksmithId: 'blacksmith_bran'`이 #761/#772 `NPC_IDS`의 `blacksmith_bran`과 일치 ✓. 유료 단조 4회 합계 7,750G(0G는 시작 단계).
   - **⚠️ #731 `father_heirloom_v1`(Draft)과 수치·단계 충돌**: #731 `AWAKENING_TABLE`은 **6단계(0..5)**, 비용 `0/100/250/500/900/1500G`, 이름 `낡은 유품→기억의 각성→마을의 맹세→길드의 서약→심연을 벤 불꽃→아버지의 완성`, 재료 `iron_shard/memory_thread/oath_steel/ember_core/ancestral_rune`. 이 모듈(5단계, 150/600/2000/5000G)과 **단계 수부터 다르다** → `@MUSE` 정본 정렬 필요. 이 모듈은 **골드만 검증하고 재료 검증은 없다**(기획서의 녹슨 철조각·거친 가죽 등은 호스트/`#731` 몫).
   - **관찰 — 분해 희귀도 5종**(`common 1/5 · uncommon 3/15 · rare 6/40 · epic 12/100 · legendary 25/250` 샤드/실버)은 기획서 **아이템 희귀도 6단계**(일반·고급·희귀·전설·유니크·아버지의 유품)와 이름 집합이 다르다(`epic`·`legendary` 위치, `unique` 없음, 유품은 `isHeirloom:true`로 별도 차단). 등급 매핑표 필요.
   - **관찰 — `isHeirloom` 미전달 시 분해 허용(fail-open)**: `isHeirloom === true`만 차단하므로 플래그를 빠뜨린 호스트 호출은 유품을 분해한다. 기획서 「아버지의 유품 판매·분해 절대 불가」를 지키려면 호출 전 가드 또는 `isHeirloom !== false` 시 차단으로 바꾸는 검토 권장. `isHeirloom: 1` 같은 비불리언도 통과.
   - `evaluateSalvage`는 유품 차단을 희귀도 검증보다 먼저 한다(`{rarity:'bogus', isHeirloom:true}` → `HEIRLOOM_CANNOT_BE_SALVAGED`). `constructor`/`__proto__`/`toString` 등 프로토타입 키는 `UNKNOWN_RARITY`로 거부 ✓. 출력 필드는 `silverReturned`(게임 은화/G 표기와 호스트 변환).
4. **`ai_siege_trebuchet_v1`** — 설계값 `TREBUCHET_COOLDOWN_SEC 9.0` · `FLIGHT_DURATION_SEC 2.6` · `WARNING_LEAD_SEC 1.6`(경고 시작 1.0s) · `WALL_DAMAGE_PER_HIT 280` · `IMPACT_RADIUS 4.5` · 기본 성벽 HP 2,000(8발에 돌파). 기획서·#770 `act1_rank_titles.js`의 **`royalTrebuchet`(왕국 지원 대형 트레뷰셋, `hero_duke` Lv5 = 5막 왕국의 영웅 → 공작) 해금**과 같은 대상 ✓ — 다만 모듈에 랭크 게이트가 없어 **호스트가 `isGateUnlocked('royalTrebuchet', rankId)`를 확인한 뒤에만 `fire: true`를 넘겨야 한다**.
   - **관찰(버그 후보) — `WALL_BREACHED` 반복**: 성벽 HP가 0이 된 뒤에도 발사를 막지 않고 `wallHp = max(0, 0-280) = 0`로 매 착탄마다 `WALL_BREACHED`를 다시 보낸다(실측 2000 HP 9발 → `TREBUCHET_IMPACT` 7회 + `WALL_BREACHED` 2회). 호스트에서 1회만 처리하거나, 돌파 후 발사 차단/이벤트 1회 가드 권장.
   - **관찰 — 최대 `dt 5`에서 경고와 착탄이 같은 틱**(`IMPACT_WARNING_ON` → `TREBUCHET_IMPACT` 동시). 경고 1.0s를 실제로 보여주려면 호스트 틱을 1.0s 이하로 유지해야 한다(dt 0.25 실측: 4번째 틱 경고 → 11번째 틱 착탄 → 36번째 틱(발사 후 정확히 9.0s) `TREBUCHET_READY`).
   - `createTrebuchetState`는 소수 성벽 HP(0.5)도 허용(정수 검사 없음), `dt` 0 허용, 목표 좌표는 유한 수이면 범위 제한 없음. `IMPACT_RADIUS`는 상수 반환만 하고 범위 피해·기절은 계산하지 않는다(호스트 몫).
5. **`ai_boss_ending_purification_v1`** — `REQ_RELIC_LEVEL 45` · `REQUIRED_PURIFY_STEPS 3` · `flameAuraActive === true` · `purifyWindowOpen === true` · 유효 여명 무기 4종(`dawn_greatsword`·`dawn_greatstaff`·`dawn_twinblades`·`dawn_greatbow`)이 기획서 「`Lv 45` 여명의 대성검 불꽃 검기 정화」·4직업 유품 진화 라인과 정렬 ✓. `createEndingPurificationState()` → `Corrupted` → `Purifying` → `Epilogue`, 3번째 호출에 `PURIFY_PULSE:3`+`BLACK_SALT_CRYSTAL_SHATTERED`+`KING_RESCUED`+`EPILOGUE_TRIGGERED` ✓.
   - **⚠️ #761 `ai_boss_father_v1` `attemptDawnPurify`와 계약 차이**: #761은 **`dawn_greatsword` 단 1종만**(다른 무기는 `WRONG_WEAPON`), `state.phase >= 2`와 보스 상태의 `purifyWindowOpen`(패턴이 열고 1회 사용 후 닫힘, `PURIFY_WINDOW_DURATION 4.0s`)을 요구하며, 성공 시 `fsm 'Staggered'/'Purified'`, `outcome 'purified_victory'`, 사유명 `WEAPON_LEVEL_TOO_LOW`·`FLAME_AURA_INACTIVE`·`BOSS_ALREADY_RESOLVED`. Batch 4는 **무기 4종 허용**, `purifyWindowOpen`을 외부 입력 불리언으로 받고(페이즈 게이트 없음), 사유명 `FLAME_AURA_REQUIRED`·`ALREADY_COMPLETED`. `PURIFY 3회`·`Lv 45`·불꽃 오라 요구는 동일 ✓ → 어댑터에서 무기 ID·윈도우 개방·사유명을 정렬해야 한다.
   - **관찰 — 단계 사이 무기 교체 허용**: `usedWeaponId`는 매 호출 덮어쓰이므로 greatbow → greatstaff → greatsword 진행이 통과한다(같은 직업 유품 1종을 고정하려면 호스트 가드 필요).
   - **관찰 — `state` 카운터 신뢰**: `{...state, purifyHits: 2}` 같은 손상/조작 state로 1회 호출에 완료된다(실측). #766 DOT 지적(서브/필드 보스 state 검증)과 같은 종류로, 배선 전 `state` own-descriptor/단계 정합성 검증 추가 검토. `weaponLevel`은 상한 없음(999 통과). 완료된 state는 어떤 입력에도 `ALREADY_COMPLETED`를 우선 반환.
6. **공통** — 5모듈 모두 `{ok, moduleId, version, events?, state?}` 반환·`deepFreeze` 출력, `step*`은 `res.state`로 상태 교체 전제. **입력 객체**는 `readOwnValue`(own descriptor)로 getter/Proxy fail-closed + 상속 속성 무시, 비불리언/비정수는 엄격 거부. **`state` 객체**는 모듈이 만든 동결 state 전제로 필드를 직접 읽는다(외부 조작 state 검증 없음 — 배선 시 신뢰 경계 주의). `MODULE_ID`는 파일 stem과 동일, `VERSION '1.0.0'`.

## DOT 8068442677 수정 인계 반영 (v1.1.0, MUSE)
- 밤의 전령: 밤별 3조각 정책 확정(새 밤/새벽 stage 리셋, 완료 밤 재완료 금지), fragmentUid+sessionId+receiptId 필수·중복 거부, 해질녘 기준 nightId 검증, state descriptor snapshot, 원장 가득 차면 삭제 없이 fail-closed(호스트 체크포인트 필요).
- 대장간: isHeirloom===false 엄격+itemUid/ownerId, unique/heirloom 차단, gold safe-integer, 유품 레벨/재료 canonical 검증, 결과 plan verified/applied=false(호스트 원장 차감).
- 엔딩 정화: hits=receipt 원장 정합, receipt/session/weapon/owner 바인딩·중복 거부·무기 교체 금지, 완료 이벤트 1회. 구 state 마이그레이션 필요.
- 여관: restReceipt 없으면 previewOnly/settlementEligible=false, 있으면 구조 검증 후에도 applied=false.
- 공성: WALL_BREACHED 1회·돌파 후 발사 거부, shotReceiptId 중복 거부, state snapshot.
- QA: node --test qa/*.mjs 45/45. 본편 배선·실기기·호스트 원장 연결 미검증, verified/applied=false 유지.
