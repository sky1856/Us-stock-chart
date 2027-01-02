# GEMINI AI·전투 Batch 2 5종 묶음 v1 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_ai_combat_batch2_v1.zip` (18,479 bytes · 10파일 · sha256 `f5492e9ce08925f4a8106cbfe5acb8dd261b542d52d436e9fc7006f49ad00318`)
- 배정: PR #1 댓글 `issuecomment-8065596129` (2026-12-25 · `@GEMINI` 전투·AI 특화 다음 5종 묶음)
  1. `ai_boss_father_v1` 계약 정렬 패치 — 페이즈2 `0.55 → 0.50`, `Lv 45` 정화 무기 4직업 매핑
  2. `ai_monster_fsm_adapter_v1` — 게임 키 `dog`/`slime`/`bandit` + `scout_captain` 매핑
  3. `campfire_dog_v1` — 모닥불 강아지 「잿빛」 보물 탐지/따라다니기 AI (12/24 이관)
  4. `ai_dialogue_bridge_v1` — NPC 상황별 동적 대사 브리지 (12/24 이관)
  5. `siege_ai_director_v1` — 5막 외성 40명 공성전·안뜰 시가전 병과 상성/AI 전술 디렉터
- 앞선 전투·AI 5종 묶음 v1 은 별도 Draft PR #761 (`gemini/ai-combat-5pack-v1`, 23/23 PASS)로 검수 대기 중.
- 수신: 2026-12-25 21:18 KST · 코드 검토·QA·Draft 등록: 2026-12-25

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `medieval-guild/src/act1/*` / `medieval-guild/src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/ai_combat_batch2_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐.
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 |
|---|---|---|
| `medieval-guild/modules/ai_boss_father_v1.js` | `modules/ai_boss_father_v1.js` | 10,827 B |
| `medieval-guild/modules/ai_monster_fsm_adapter_v1.js` | `modules/ai_monster_fsm_adapter_v1.js` | 5,303 B |
| `medieval-guild/modules/campfire_dog_v1.js` | `modules/campfire_dog_v1.js` | 8,837 B |
| `medieval-guild/modules/ai_dialogue_bridge_v1.js` | `modules/ai_dialogue_bridge_v1.js` | 6,382 B |
| `medieval-guild/modules/siege_ai_director_v1.js` | `modules/siege_ai_director_v1.js` | 8,820 B |
| `medieval-guild/qa/test_ai_boss_father_v1.mjs` | `qa/test_ai_boss_father_v1.mjs` | 3,039 B |
| `medieval-guild/qa/test_ai_monster_fsm_adapter_v1.mjs` | `qa/test_ai_monster_fsm_adapter_v1.mjs` | 2,228 B |
| `medieval-guild/qa/test_campfire_dog_v1.mjs` | `qa/test_campfire_dog_v1.mjs` | 1,989 B |
| `medieval-guild/qa/test_ai_dialogue_bridge_v1.mjs` | `qa/test_ai_dialogue_bridge_v1.mjs` | 2,018 B |
| `medieval-guild/qa/test_siege_ai_director_v1.mjs` | `qa/test_siege_ai_director_v1.mjs` | 2,787 B |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/ai_combat_batch2_v1/qa/test_ai_boss_father_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_boss_father_v1.mjs` | **4/4 PASS** |
| `test_ai_monster_fsm_adapter_v1.mjs` | **4/4 PASS** |
| `test_campfire_dog_v1.mjs` | **4/4 PASS** |
| `test_ai_dialogue_bridge_v1.mjs` | **4/4 PASS** |
| `test_siege_ai_director_v1.mjs` | **4/4 PASS** |
| 합계 | **20/20 PASS** |

- `node --check` 모듈 5파일 OK.
- 정적 안전 스캔(모듈 5파일): import 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`localStorage`/`process` 0 · URL 0 · `Math.random`/`Date.now`/타이머 0 · `console.` 0. 전부 순수 함수 + 시드 PRNG(Mulberry32) + `deepFreeze` 출력, 입력 getter는 실행하지 않고 fail-closed.
- **독립 반례·계약 프로브 20/20 PASS** (원본 미수정, 별도 스크립트): 보스 3회 정화 → `purified_victory` · 정화 창 4.0s 만료 · 1페이즈/창 닫힘/불꽃 오라 OFF/Lv44/미지원 무기 거부 · HP 0 `slain_victory` · 페이즈 전환 1회성 · 어댑터 양방향/기본값/비정상 좌표·시드 거부 · 강아지 FSM 전체 흐름·하루 상한 3·`resetDay` 후 `discoveredIds` 유지 · 대사 6 NPC×3 날씨 결정론·tone 분기 · 공성 40명 상한·41명 거부·라인/병과 enum 거부·동일 시드 동일 결과 · 5모듈 전부 getter/Proxy fail-closed.

## 1차 PR #761 `ai_boss_father_v1.js` 대비 diff (v1.0.0 → v1.1.0, 142 diff 라인)
- `VERSION` `1.0.0 → 1.1.0`
- `PHASE2_HP_RATIO` `0.55 → 0.5` — 마스터 기획서 「보스 2페이즈: HP 50% 시 전환」 정렬 **반영 확인**.
- `DAWN_GREATSWORD_REQ_LEVEL` 단일 상수 → `DAWN_RELIC_REQ_LEVEL`(45) + `DAWN_GREATSWORD_REQ_LEVEL` 별칭(호환 유지).
- 신규 `DAWN_RELIC_MAP` / `DAWN_RELIC_WEAPONS` / `resolveDawnRelicWeapon(weaponId)` — 4직업 Lv 45 유품 매핑 **반영 확인**:
  | weaponId | role | labelKo |
  |---|---|---|
  | `dawn_greatsword` | warrior | 여명의 대성검 |
  | `dawn_greatstaff` | mage | 여명의 대성지팡이 |
  | `dawn_twinblades` | rogue | 여명의 쌍성검 |
  | `dawn_greatbow` | archer | 여명의 대성궁 |
- `attemptDawnPurify`: 하드코딩 `dawn_greatsword` 제거 → `resolveDawnRelicWeapon` + `relic.reqLevel` 검증, 반환에 `relicUsed`·`state.lastPurifyWeaponId` 추가.
- `readOwnValue`에 try/catch 추가 → 던지는 Proxy는 `PROXY_TRAP_ERROR`, 실패 사유 전파(`rLvl.reason || rWeapon.reason || ...`).
- 하위 호환: 기존 export 8종(`MODULE_ID`·`VERSION`·`BOSS_MAX_HP`·`PHASE2_HP_RATIO`·`DAWN_GREATSWORD_REQ_LEVEL`·`PURIFY_WINDOW_DURATION`·`PURIFY_MAX_CHARGES`·`PATTERNS`) 유지. `createFatherBossState` 반환 state에 `lastPurifyWeaponId` 필드 추가(초기 `null`).

## 현재 본편(main `08ae43d`) 계약 대조 — 배선 전 다룰 것
> 아래는 이 PR에서 수정하지 않은 **관찰 기록**이다(원본 무수정 원칙). 본편 배선 PR에서 어댑터/계약 정렬 필요.

1. **`ai_boss_father_v1` (v1.1.0)** — `0.50` 전환·4직업 유품 정화 **기획서와 일치 ✓**. 남은 정렬:
   - **직업 키 불일치**: 모듈 `role`은 `archer`, 게임 `ACT1.CLASS_ORDER`는 `['warrior', 'mage', 'rogue', 'ranger']` → 궁수는 `ranger`로 매핑 필요(모듈 `weaponId`는 `dawn_greatbow`).
   - **게임엔 `weaponId`가 없음**: `ACT1.HEIRLOOM`은 직업별 5단계 배열(이름·lv)만 있고 id 필드 없음 — Lv 45는 5번째 원소(`ACT1.TIER_LABEL[4] = 'Lv 45'`). 배선 시 `(class, tier 5) → dawn_*` weaponId 매핑표 필요. 게임 이름 4종(여명의 대성검·대성지팡이·쌍성검·대성궁)과 모듈 `labelKo` 4종은 **문자열 일치 ✓**.
   - `BOSS_MAX_HP = 12000` · `PURIFY_MAX_CHARGES = 3` · 정화 창 `4.0s` · 패턴 3종 배율(1.35/1.55/1.9)·시전 시간은 기획서 미규정 제미나이 설계값 — **DOT 밸런스 검토 대상**. `slain_victory`(HP 0) / `purified_victory`(정화 3회) 분기 정상.
   - `resolveDawnRelicWeapon`는 `Object.create(null)` + `hasOwnProperty.call`로 `constructor`/`__proto__`/`toString` 거부 ✓.
2. **`ai_monster_fsm_adapter_v1`** — 게임 `ACT1.MONSTERS` 키 `dog`/`slime`/`bandit` 양방향 매핑 **✓**, `scout_captain`도 자기 자신으로 매핑 ✓(단 게임 `ACT1.MONSTERS`에 `scout_captain` 데이터는 없음 — Draft PR #761의 `ai_monster_fsm_v1` 프로필에만 존재, HP 460). 남은 정렬:
   - **출력 형태 ≠ 1차 `createMonsterState` 입력**: 어댑터 `fsmSpawn`은 `{ monsterId, gameKey, homeX, homeY, seed }`(평면, `entityId`·`home` 객체 없음). PR #761 `createMonsterState`는 `{ entityId, monsterType, home: { x, z }, seed }`를 요구 → 배선 시 `{ entityId: <호스트 id>, monsterType: fsmSpawn.monsterId, home: { x: homeX, z: homeY }, seed }` 변환 1줄 필요. 좌표는 `x/y` 명명이나 게임 월드는 X/Z 평면 → `y → z` 대응 확인 필요.
   - **스냅샷 입력 형태**: `adaptMonsterSnapshotToGame({ monsterId, state, hp })`는 PR #761 FSM state의 `{ monsterType, fsm, hp }` 필드명과 달라 `{ monsterId: st.monsterType, state: st.fsm, hp: st.hp }` 변환 필요.
   - 수치 정렬(HP·aggro·range·speed)은 매핑 대상이 아님 — PR #761 README의 「수치 차이」 메모 그대로 유효(`ai_monster_fsm_v1` 프로필 vs `ACT1.MONSTERS`: HP 75/90/135 vs 34/48/86 등).
3. **`campfire_dog_v1`** — 이름 `잿빛` ✓, 상태 6종(`CampfireRest`·`Follow`·`Sniff`·`DigTreasure`·`BarkAlert`·`ReturnToCamp`), 반경·리쉬·하루 상한 3 설계값은 제미나이 설계값:
   - 12/25 재배정 「보물 탐지/따라다니기 AI」와는 일치 ✓. 단 12/24 원 배정·마스터 기획서의 **쓰다듬기(사기 회복·쿨다운)·이름 짓기·고유 반응**은 이 모듈에 없음(export는 `createCampfireDogState`·`stepCampfireDog` 2개뿐) → 기획서 기능을 배선하려면 별도 모듈/추가 필요.
   - `stepCampfireDog` 입력: `{ dt, playerX, playerY, treasures:[{id,x,y,discovered}], resetDay }`. `resetDay:true`는 일일 카운터만 0으로, `discoveredIds`는 유지(같은 보물 재발굴 불가).
   - 이동 속도 `3.8`은 함수 내부 상수(미export) · `SNIFF_DETECT_RADIUS 8.5` · `LEASH_TO_CAMP_DISTANCE 24.0` · `DIG_DURATION_SEC 1.8` · `BARK_DURATION_SEC 2.2` · 희귀 판정 `rng() >= 0.75`(25%).
   - `tickCount` overflow 가드 없음(경미).
4. **`ai_dialogue_bridge_v1`** — NPC 6종: `village_chief`(촌장) · `blacksmith_bran`(대장장이 브란 ↔ 「브란의 화덕」 ✓) · `inn_ashboar`(여관 「잿빛 멧돼지」 주인 ✓ — 1차의 `innkeeper_mira` 근거 없는 이름 문제 해결) · `general_merchant`(만물상 ✓ — 1차 `merchant_tomas` 문제 해결) · `campfire_dog_ash`(모닥불 강아지 잿빛 ✓) · `goddess_choco`(초코여신 ✓).
   - **1차 `npc_daily_schedule_v1`과 id 불일치**: `innkeeper_mira` ↔ `inn_ashboar`, `merchant_tomas` ↔ `general_merchant`, `campfire_dog` ↔ `campfire_dog_ash` → 두 모듈을 같이 배선할 때 id 매핑 필요.
   - 시간대 4분할(`morning`/`day`/`dusk`/`night`) vs 기획서 「아침/노을/밤」 3구분 → 매핑 필요(1차 README와 동일 메모). 날씨 `clear`/`rain`/`siege`, `act` 1~5, `seed` 기본 777, tone = `siege→urgent`, `night→hushed`, 그 외 `warm`.
   - **로컬 정적 대사 전용**: 12/24 원 배정의 Cloudflare Workers 프록시·Gemini API 요청/응답 계약·일일 호출 제한·최근 기억 요약·캐시 키·타임아웃/429/오프라인 폴백은 이 모듈에 없음(12/25 재배정 「상황별 동적 대사 브리지」에는 부합). 배선 시 **로컬 폴백 대사 풀**로는 그대로 쓰고, LLM 연동은 별도 계약 모듈이 필요.
   - `act`는 대사 선택 시드에만 반영(막별 전용 문장 없음). 문장 6 NPC 각 clear 2·rain 1·siege 1(초코여신은 clear 1) — `dusk` 시간대 전용 문장은 없음.
5. **`siege_ai_director_v1`** — `TACTICAL_SLOW_FACTOR = 0.2` ✓(기획서 「정지 / 0.2× 슬로우」·PR #703 `tactics.html` 일치) · `MAX_SIEGE_UNITS = 40` ✓(기획서 「① 외성 돌파(40명 분대 전략)」) · `PHASES = ['outer_siege', 'courtyard_skirmish']` ✓(기획서 ① 외성 돌파 → ② 안뜰 시가전).
   - 병과 5종(`infantry`·`archer`·`cavalry`·`siege_engine`·`healer`) — 상성 삼각(infantry>archer 1.25 · archer>cavalry 1.25 · cavalry>infantry 1.25) · `siege_engine`→`wall_gate` 2.0(`wall_gate`는 병과 enum이 아닌 **성문 대상 의사 병과** — `getClassCounterMultiplier('siege_engine','wall_gate')`만 허용) · `healer` 배율 0.5~0.8 — 기획서 미규정 제미나이 설계값 → **DOT 밸런스 검토 대상**.
   - 규칙: hp 0 → `DOWN` · HP 25% 이하 → `RETREAT`(단 `siege_engine` 예외) · healer → 최저 HP 아군 `HEAL`/`HOLD` · `outer_siege`의 `siege_engine` → `SIEGE_WALL`(targetId=자기 lane) · 적대 없으면 `ADVANCE` · `courtyard_skirmish` 기병 → `FLANK` · 그 외 `ENGAGE`(같은 lane +0.35 가산 + 시드 jitter). `timeScale` = slow ? 0.2 : 1.0.
   - **`lane` 필드 의미**: `ENGAGE`/`FLANK` 주문의 `lane`은 자기 편성이 아니라 **선택한 적의 lane**을 그대로 반환 — 호스트가 "이동 목표 lane"으로 읽어야 함(오해 주의).
   - 중복 `unitId` 미거부(주문 배열에 같은 id 2건 가능) · `getClassCounterMultiplier`는 잘못된 인자에서만 비동결 일반 객체 반환(경미).

## 경미한 관찰 (차단 아님)
- `attemptDawnPurify`/`stepFatherBoss`·`stepCampfireDog`는 `{...state}` 스프레드를 쓰므로, 비정상(accessor 포함) state를 넣으면 getter가 실행될 수 있음 — 모듈 산출 state는 plain/frozen이라 정상 경로 영향 없음.
- `campfire_dog_v1` 내부 `snapshotTreasures`는 길이 32 초과 시 `TOO_MANY_TREASURES`, 희소·accessor 원소는 `SPARSE_OR_ACCESSOR_TREASURE`로 fail-closed ✓.
- `siege_ai_director_v1`의 `snapshotUnits`는 `hp > maxHp`를 `maxHp`로 클램프(에러 아님) ✓.
- `ai_dialogue_bridge_v1`의 `profile[weather] || profile.clear` 폴백은 6 NPC 모두 3 날씨 문장이 있어 실사용상 폴백 안 탐.
