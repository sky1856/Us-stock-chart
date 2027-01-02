# GEMINI AI·전투 Batch 3 5종 묶음 v1 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_ai_combat_batch3_v1.zip` (14,073 bytes · 10파일 · sha256 `352a30c43fff9dfa769c0ff4adc7a6e033ba6191f4a2b8e22e7f2abdc615aac1`)
- 배정: PR #1 댓글 `issuecomment-8066036803` (2026-12-25 · `@GEMINI` Batch 3 신규 AI·전투 초안 5종)
  1. `ai_sub_dungeon_boss_v1` — 서브 던전 2곳(잊혀진 지하 묘지 · 숨겨진 광맥) 보스 패턴 FSM
  2. `ai_field_boss_4pack_v1` — 지역 필드 대장 4종(`잿빛 송곳니` · `녹슨 곡괭이 거인` · `늪의 흑기사` · `잿빛 사령관`) 고유 AI
  3. `ai_companion_3hero_v1` — 4직업 중복 ZERO 동료 3인 자동 전투·치유·어그로 보조 AI
  4. `ai_mounted_cavalry_v1` — 군마 질주 돌진·마상 베기·중기병대 대형 AI
  5. `ai_courtyard_skirmish_v1` — 5막 2페이즈 안뜰 시가전 웨이브·포위 전술 AI
- 직전 묶음: Draft PR #761 (`gemini/ai-combat-5pack-v1`, 23/23 PASS) · Draft PR #763 (`gemini/ai-combat-batch2-v1`, 20/20 PASS)
- 수신: 2026-12-25 21:33 KST · 코드 검토·QA·Draft 등록: 2026-12-25 · base `main` `08ae43d`

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `medieval-guild/src/act1/*` / `medieval-guild/src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/ai_combat_batch3_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐.
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 |
|---|---|---|
| `medieval-guild/modules/ai_sub_dungeon_boss_v1.js` | `modules/ai_sub_dungeon_boss_v1.js` | 6,796 B |
| `medieval-guild/modules/ai_field_boss_4pack_v1.js` | `modules/ai_field_boss_4pack_v1.js` | 6,559 B |
| `medieval-guild/modules/ai_companion_3hero_v1.js` | `modules/ai_companion_3hero_v1.js` | 6,257 B |
| `medieval-guild/modules/ai_mounted_cavalry_v1.js` | `modules/ai_mounted_cavalry_v1.js` | 4,727 B |
| `medieval-guild/modules/ai_courtyard_skirmish_v1.js` | `modules/ai_courtyard_skirmish_v1.js` | 4,485 B |
| `medieval-guild/qa/test_ai_sub_dungeon_boss_v1.mjs` | `qa/test_ai_sub_dungeon_boss_v1.mjs` | 1,599 B |
| `medieval-guild/qa/test_ai_field_boss_4pack_v1.mjs` | `qa/test_ai_field_boss_4pack_v1.mjs` | 1,814 B |
| `medieval-guild/qa/test_ai_companion_3hero_v1.mjs` | `qa/test_ai_companion_3hero_v1.mjs` | 1,703 B |
| `medieval-guild/qa/test_ai_mounted_cavalry_v1.mjs` | `qa/test_ai_mounted_cavalry_v1.mjs` | 1,443 B |
| `medieval-guild/qa/test_ai_courtyard_skirmish_v1.mjs` | `qa/test_ai_courtyard_skirmish_v1.mjs` | 1,625 B |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/ai_combat_batch3_v1/qa/test_ai_sub_dungeon_boss_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_sub_dungeon_boss_v1.mjs` (던전 2곳·프로토타입 키 거부·50% 전환·Dead·getter/Proxy fail-closed) | **3/3 PASS** |
| `test_ai_field_boss_4pack_v1.mjs` (대장 4종·격노/리쉬 리셋·getter/Proxy fail-closed) | **3/3 PASS** |
| `test_ai_companion_3hero_v1.mjs` (직업 4종 액션·마법사 힐·중복 역할·sparse/getter fail-closed) | **3/3 PASS** |
| `test_ai_mounted_cavalry_v1.mjs` (대형 3종·돌진/마상 베기·getter fail-closed) | **3/3 PASS** |
| `test_ai_courtyard_skirmish_v1.mjs` (포위 슬롯·3웨이브 클리어·getter fail-closed) | **2/2 PASS** |
| 합계 | **14/14 PASS** |

- `node --check` 모듈 5파일 OK.
- 정적 안전 스캔(모듈 5파일): import 0 · `require` 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`localStorage`/`process` 0 · URL 0 · `Math.random`/`Date.now`/타이머 0 · `console.` 0. 전부 순수 함수 + `deepFreeze` 출력, 입력 getter는 실행하지 않고 fail-closed(`getOwnPropertyDescriptor`).
- **독립 반례·계약 프로브 27/27 PASS** (원본 미수정, 별도 스크립트): 서브 보스 50% 경계·`PhaseTransition` 1.2s·패턴 순환·Dead 무시·`engage` 게이트 · 필드 대장 이름/임계·리쉬 리셋·`dt` 5 경계 · 동료 `ranger` 키·파티 0/3/4 경계·DOWN/RETREAT(25%)/HEAL(55%) 경계·hp>maxHp 클램프 · 기병 대형 경계(count 20/21·spacing 10)·돌진 구간 3~12·속도 상한 14·쿨다운 게이트 · 안뜰 시드/결정론·과잉 처치 1웨이브 제한·반경 5.5/6.2/6.8·클리어 후 고정 · 5모듈 전부 getter/Proxy fail-closed.

## 본편(main `08ae43d`)·기획서 대조 — 배선 전 다룰 것
> 아래는 이 PR에서 수정하지 않은 **관찰 기록**이다(원본 무수정 원칙). 본편 배선 PR에서 어댑터/계약 정렬 필요.

1. **`ai_sub_dungeon_boss_v1`** — `forgotten_crypt` 「잊혀진 지하 묘지」·`hidden_vein` 「숨겨진 광맥」 2곳, `phase2HpRatio 0.5`(기획서 「보스 2페이즈 HP 50% 시 전환」 ✓) · 패턴 6종 타이밍/배율 1.25~1.85·`PhaseTransition` 1.2s·보스 HP 3200/4100·보스명(`묘지의 파수꾼`·`광맥의 거신`)은 제미나이 설계값 → DOT 밸런스 검토 대상.
   - 기획서 명칭은 **`⛏️ 숨겨진 광맥 굴`** → 모듈 `dungeonNameKo` 「숨겨진 광맥」과 「굴」 접미 차이. 본편 던전 레지스트리 ID 매핑 필요(현 `main`에 서브 던전 데이터 없음).
   - FSM 입력은 `dt`(0~5) + `engage === true` 불리언뿐 — **거리·어그로·리쉬 없음**, 호스트가 교전 판정을 `engage`로 넘겨야 한다. `seed`는 검증·보관만 하고 미사용(FSM 자체가 결정론).
   - `stepSubDungeonBoss`는 `state.dungeonId`·`state.maxHp`를 직접 읽는다(모듈이 만든 동결 state 전달 전제). 반환 `res.state`로 교체하는 방식.
   - 기획서의 서브 던전 드랍(여명의 화덕 대검·서리달 별지팡이·바람 찢는 장화)은 모듈 범위 밖.
2. **`ai_field_boss_4pack_v1`** — ID 4종·한글명 4종이 배정·기획서의 지역별 필드 대장(1막 잿빛 송곳니 · 2막 녹슨 곡괭이 거인 · 3막 늪의 흑기사 · 4막 잿빛 사령관)과 **문자열 일치 ✓**. 단 막 번호·유니크 드랍(잿빛 송곳니 반지 등)은 모듈에 없음 → 호스트 막 테이블 매핑 필요.
   - 설계값: maxHp 2400/3800/4200/5000 · enrageRatio 0.35/0.40/0.35/0.45 · leashRange 30/26/28/34 · telegraphSec 0.85/1.3/1.0/1.15 · recoverSec 1.0/1.45/1.15/1.25 · `archetype`/`signaturePattern` 문자열(`beast_lunge`/`pack_howl_lunge` 등)은 애니메이션·모션 매핑표 필요.
   - FSM `Idle→Chase(거리≤16)→Telegraph(거리≤5.5)→Attack→Recover→Telegraph/Chase` · `Dead` · `homeDist > leashRange`면 만피 리셋(`LEASH_RESET`) — 카이팅 리셋 허용 여부는 밸런스 결정. 격노 시 telegraph ×0.85 · `signatureReady`는 격노에서 **1회 재장전**(리쉬 리셋 전까지 시그니처 최대 2회).
   - `dt` 필수(0~5), `damageTaken`·`distanceToTarget`·`distanceFromHome` 선택(기본 0/99/0).
3. **`ai_companion_3hero_v1`** — `CLASS_ORDER`가 게임 `ACT1.CLASS_ORDER` `['warrior','mage','rogue','ranger']`와 **완전 일치 ✓**(`ranger` 사용 — Batch 2 `ai_boss_father_v1`의 `archer` 정렬 건과 무관).
   - **직업 중복 ZERO 파티 규칙 ✓** — 영웅+동료 역할 유일, `MAX_COMPANIONS = 3`(1·2장 순차 합류용 1~2명 허용, 0명 거부). `uniqueRoleCount = 동료 수 + 1`.
   - 임계값: `RETREAT_HP_RATIO 0.25`(#761 `ai_squad_tactics_v1` `RETREAT_HP_THRESHOLD 0.25`·#763 `siege_ai_director_v1` `RETREAT_HP_RATIO 0.25`와 동일 ✓) · `HEAL_TRIGGER_RATIO 0.55`(영웅 HP만 기준, #761 `HEAL_URGENT_HP_RATIO 0.4`와 의미·대상 다름) · aggroWeight 2.0/0.9/0.8/0.7/0.6/0.2은 설계값.
   - 액션 어휘 `TAUNT_ENGAGE`·`GUARD_HERO`·`FLANK_STRIKE`·`SHADOW_FOLLOW`·`VOLLEY_SUPPORT`·`SCOUT_FOLLOW`·`ARCANE_BOLT`·`HEAL_HERO`·`DOWN`·`RETREAT`는 #761 `ai_squad_tactics_v1` 주문(`ENGAGE/FLANK/EVADE/RETREAT/HOLD`)·`computeSteeringVector`와 **어휘가 달라 매핑 필요**(이 모듈은 역할별 계획, #761은 조향 — 겹침 정리 대상). 거리·시야·대상 HP·쿨다운 없음.
   - 입력 `{heroRole, heroHpRatio?, focusTargetId?, companions:[{id, role, hp, maxHp}]}` · 출력 `targetId`는 `focusTargetId` 또는 `'hero'` 리터럴 → 호스트 엔티티 id 매핑 필요. `hp > maxHp`는 클램프.
4. **`ai_mounted_cavalry_v1`** — 기획서 군마 5종 중 **질주 돌진(`GALLOP_CHARGE`) · 마상 베기(`MOUNTED_SLASH`)**와 대형 3종(`wedge`/`line`/`column`)만 포함. 이동속도 ×2 · 안장 가방 +12칸 · 호루라기 소환은 모듈 범위 밖, **돌진의 「짧은 기절」 필드 없음**(`damageMultiplier`·`knockbackForce`만 반환) → @MUSE 보완 후보.
   - **`wedge` 슬롯 기하 이상(실측)** — count 6: `(0,0) (-1.25,-2.5) (-5,-5) (-2.5,-5) (-8.75,-7.5) (-6.25,-7.5)`. `rank = Math.ceil((sqrt(8i+1)-1)/2)` 때문에 2번째 줄이 1명에서 끝나고 3번째 줄로 건너뛰며 좌표가 **한쪽(−X)으로만** 쏠림(정상 쐐기 1·2·3·4명). `Math.ceil → Math.floor` 수정 + 좌우 대칭 테스트 권장.
   - `evaluateMountedAction`은 쿨다운을 **감소시키지 않음** — 호스트가 `nextCooldownSec`(4.5)로 관리. 입력 `speed`는 필수이며 14로 클램프(게임 영웅 기본 속도 4.95의 ×2 ≈ 9.9), `MIN_CHARGE_SPEED 6.0` 이상·거리 3.0~12.0·`chargeCooldownRemaining ≤ 0`일 때만 돌진, 3.0 미만은 마상 베기, 그 밖은 `APPROACH`(피해 0). `knockbackForce = speed × 0.85` 단위는 호스트 변환 필요.
   - 전술 진형 3종(방패벽·창진·오목 협공, 공성 UI)과는 **다른 개념**(기병 대형) — 혼용 금지.
5. **`ai_courtyard_skirmish_v1`** — 3웨이브(`1차 안뜰 수비대` 6 · `2차 중장갑 돌격조` 8 · `3차 근위 포위조` 10), 반경 5.5/6.2/6.8, `ENCIRCLE_SLOTS 6` · 시드 각도 오프셋(mulberry32 `seed + waveIndex*97 + tickCount`)으로 **결정론 ✓**. 웨이브명·수치는 설계값.
   - 배정은 「5막 2페이즈 안뜰 시가전」이나 기획서 클라이맥스는 「적 대성채 **3페이즈**」 → 모듈은 페이즈 필드 없이 **웨이브 3개**만 모델링, 호스트가 5막 2페이즈에 매핑. #763 `siege_ai_director_v1`의 `PHASES` 중 **`courtyard_skirmish`와 같은 단계** ✓ — 외성 돌파 뒤 인계 어댑터 필요(포위 역할 `PIN_FRONT`/`FLANK_REAR` ↔ 공성 병과 `infantry`/`cavalry` 매핑, 좌표 `anchorX/anchorZ` 공급).
   - `stepCourtyardSkirmish` 입력 `{enemiesDefeatedThisTick, anchorX?, anchorZ?}` — 적 잔여 0이면 **한 틱에 1웨이브만** 진행(초과 처치 버림), 이벤트 `WAVE_START:<n>`·`COURTYARD_CLEARED`, `cleared` 후 이벤트 없음. 포위 슬롯 수 = `min(잔여, 6)`.
   - 기획서 안뜰 시가전의 「우회 샛길」·lane 전술은 모듈에 없음. `createCourtyardSkirmishState(...).state`를 `step`에 넘기는 래퍼 구조 주의.
6. **공통** — 5모듈 모두 `{ok, moduleId, version, events?, state?}` 반환·동결 출력, `step*`은 `res.state`로 상태 교체 전제. `readOwnValue`로 입력 getter/Proxy fail-closed(단 `state.*` 필드는 직접 접근 — 모듈 생성 동결 state 전제). `ai_sub_dungeon_boss_v1`·`ai_field_boss_4pack_v1`의 `seed`는 보관만 하고 미사용.
