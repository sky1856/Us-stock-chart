# GEMINI AI·던전·연출 Batch 5 5종 묶음 v1 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_ai_dungeon_batch5_v1.zip` (11,147 bytes · 10파일 · sha256 `ba65949f5074438e61a6746a524a7fd4bfc3234a04ae504b91a8f04d6b87b417`)
- 배정: PR #1 댓글 `issuecomment-8069265633` (2026-12-25 14:56 UTC · `@GEMINI` Batch 5 신규 순수 AI·던전·연출 모듈 5종 · `@MUSE` 계약 정렬 담당)
  1. `ai_dungeon_wolf_den_v1` — 1막 주 던전 `버려진 늑대 굴` 비정형 3구간 진행 FSM (입구 안전지대 → 곡선 동굴/개울 갈림길 → 보스 `잿빛 송곳니` 붉은 전조 패턴 → 클리어 보물상자 + 마을 복귀 포탈 해금)
  2. `ai_dungeon_ore_vein_v1` — 반복 던전 `숨겨진 광맥 굴` 하루 1회 리셋 + 푸른 마석 광맥 채굴 수급 + 보스 `녹슨 곡괭이 거인` 패턴 + `바람 찢는 장화` 드랍 판정
  3. `ai_dungeon_crypt_v1` — 고난도 정예 `잊혀진 지하 묘지` 고딕 열주 회랑·철창 레버 문 기믹 + 보스 `묘지의 수호기사` 패턴 + 전설/성채 도면/`여명의 화덕 대검`·`서리달 별지팡이` 드랍 판정
  4. `ai_village_signpost_proximity_v1` — 고향 마을 중세 조각 나무 간판 4종(`inn`/`blacksmith`/`store`/`chief_house`) 5m 이내 접근 판정 + 페이드 알파(0→1) 계산기 (평소 Floating 아이콘 0개 규칙)
  5. `ai_cabin_opening_sequence_v1` — 오두막 시작 5단계 상태머신 (`bed_wakeup_closeup` → `look_at_chest` → `chest_closeup_cinema` [`father-flashback.mp4`] → `open_chest_heirloom` [Lv 1 유품 수령 + 설명창] → `exit_to_village`), 중복 수령/스킵·복귀 안전 가드
- 직전 묶음: Draft PR #761 (`gemini/ai-combat-5pack-v1`) · #763 (`gemini/ai-combat-batch2-v1`) · #766 (`gemini/ai-combat-batch3-v1`) · #774 (`gemini/ai-combat-batch4-v1`)
- 수신: 2026-12-26 00:03 KST · 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `7663a3c`

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `medieval-guild/src/act1/*` / `medieval-guild/src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/ai_dungeon_batch5_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐(신규 12파일).
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 | sha256 (앞 16) |
|---|---|---|---|
| `medieval-guild/modules/ai_dungeon_wolf_den_v1.js` | `modules/ai_dungeon_wolf_den_v1.js` | 4,066 B | `8e7fe38326a24849` |
| `medieval-guild/modules/ai_dungeon_ore_vein_v1.js` | `modules/ai_dungeon_ore_vein_v1.js` | 4,431 B | `a68f6050da5055c1` |
| `medieval-guild/modules/ai_dungeon_crypt_v1.js` | `modules/ai_dungeon_crypt_v1.js` | 3,745 B | `ced1d54b648e08c3` |
| `medieval-guild/modules/ai_village_signpost_proximity_v1.js` | `modules/ai_village_signpost_proximity_v1.js` | 2,930 B | `7078c669559b8335` |
| `medieval-guild/modules/ai_cabin_opening_sequence_v1.js` | `modules/ai_cabin_opening_sequence_v1.js` | 4,049 B | `9ad40552e248a450` |
| `medieval-guild/qa/test_ai_dungeon_wolf_den_v1.mjs` | `qa/test_ai_dungeon_wolf_den_v1.mjs` | 1,534 B | `e2c33695d52b9a51` |
| `medieval-guild/qa/test_ai_dungeon_ore_vein_v1.mjs` | `qa/test_ai_dungeon_ore_vein_v1.mjs` | 1,426 B | `ea34a7fd7d2e1d60` |
| `medieval-guild/qa/test_ai_dungeon_crypt_v1.mjs` | `qa/test_ai_dungeon_crypt_v1.mjs` | 1,200 B | `7f4ac367e52e46cf` |
| `medieval-guild/qa/test_ai_village_signpost_proximity_v1.mjs` | `qa/test_ai_village_signpost_proximity_v1.mjs` | 1,190 B | `520180661d8f0d9c` |
| `medieval-guild/qa/test_ai_cabin_opening_sequence_v1.mjs` | `qa/test_ai_cabin_opening_sequence_v1.mjs` | 1,879 B | `96c359dd01cd4084` |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/ai_dungeon_batch5_v1/qa/test_ai_dungeon_wolf_den_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_dungeon_wolf_den_v1.mjs` (3구간 진행·보스 격파·상자 1회·포탈 / getter/Proxy fail-closed) | **2/2 PASS** |
| `test_ai_dungeon_ore_vein_v1.mjs` (광석 3개 상한·일일 1회 보스·리셋 / getter/Proxy fail-closed) | **2/2 PASS** |
| `test_ai_dungeon_crypt_v1.mjs` (레버→게이트·보스 격파·결정론 드랍 / getter/Proxy fail-closed) | **2/2 PASS** |
| `test_ai_village_signpost_proximity_v1.mjs` (5m 페이드·아이콘 0 / getter/Proxy fail-closed) | **2/2 PASS** |
| `test_ai_cabin_opening_sequence_v1.mjs` (5단계·스킵·유품 1회 / getter/Proxy fail-closed) | **2/2 PASS** |
| 합계 | **10/10 PASS** |

- `node --check` 모듈 5파일 + QA 5파일 전부 OK.
- 정적 안전 스캔(모듈 5파일): `import` 0 · `require` 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`globalThis`/`localStorage`/`process` 0 · 타이머 0 · `Math.random` 0 · `Date`/`performance.now` 0 · `URL`/`location` 0 · `console.` 0 · `node:` 0. QA 5파일은 `node:test`·`node:assert/strict`·상대 import·`Object.defineProperty`(getter 반례)만 사용.
- 전부 순수 함수 + `deepFreeze` 출력, 입력 getter는 실행하지 않고 fail-closed(`getOwnPropertyDescriptor`), 자체 시드 PRNG는 `mulberry32`만 사용.
- **독립 반례·계약 프로브 205/205 PASS** (원본 미수정, 별도 스크립트 — 커밋 안 함):
  - 공통: 5모듈 `MODULE_ID`=파일 stem·`VERSION 1.0.0` · 출력 중첩 deepFreeze · action getter 호출 0회 fail-closed · 던지는 Proxy/revoked Proxy fail-closed · 상속 getter 미실행·무시 · 입력 불변.
  - wolf_den: HP 경계(0/-1/NaN/±Infinity/'1200'/true/null 거부, 0.5·MIN_VALUE 허용·정수 검사 없음) · 3구간 전이 순서·잘못된 전이 6종 · damage 0/-1/-0.001/NaN/Infinity/'600'/누락/null · 정확히 HP 0 클리어·초과 피해 0 클램프·이벤트 순서 · 클리어 후 전조/피해 차단 · 상자 1회/미클리어 차단 · `clear_fork` 반복 허용(관찰) · 전조 없이 피해 허용(관찰) · `damage` getter가 다른 action도 차단(관찰).
  - ore_vein: dayKey 4종·seed 6종 거부, seed 0/0xffffffff 경계, 기본값 · 광석 1→2→3→4번째 거부 · 광석 0·전조 0 격파 허용(관찰) · 재격파 `DAILY_LIMIT_REACHED` · 격파 후 전조 `BOSS_ALREADY_DEFEATED`·광석 채굴 허용(관찰) · 같은 날 `ALREADY_RESET_TODAY`·잘못된 dayKey 4종 `INVALID_DAY_KEY`·새 날 전체 초기화 · **day_2→day_1 되돌림 재리셋·같은 보상 재지급(관찰)** · 10,000시드 드랍률 3507/10000(≈0.35) · **같은 길이 dayKey 4종 결과 동일(내용 무시, 관찰)** · 길이만 다른 dayKey 결과 차이 확인 · `dayKey` getter가 모든 action 차단(관찰).
  - crypt: seed 6종 거부·0/0xffffffff 경계·기본 7301 · 레버 전 `GATE_CLOSED` 2종 · 레버 1회·재호출 · 전조 패턴 · 격파 드랍 1개·기본 시드 `dawn_hearth_greatsword`·이벤트 순서 · 재격파/재전조 `ALREADY_CLEARED` · 클리어 후 레버 `LEVER_ALREADY_PULLED` 우선(관찰) · 전조 없이 격파 허용(관찰) · 300시드×2회 결정론·드랍 3종 분포(0..1999: 669/689/642).
  - signpost: 4간판 중심 alpha 1·다른 간판 미표시·아이콘 0 · 거리 경계 d=0/2.0/2.0001/3.5/4.9998/4.99985/4.9999/5.0/5.0001 · **동거리 tie(6.5,-2) → blacksmith·store 동시 visible, 배열 순서 우선** · 좌표 8종 `INVALID_COORDS` · null/원시값 `INVALID_INPUT` · 상속 좌표 무시 · activeSign 일관성 9점.
  - cabin: 5단계 상수·초기 상태 · 정식 경로(next 4회+claim)·이벤트 5종 순서 · 스킵 경로 · 잘못된 단계의 action 7종 사유 · **완료 state+getter는 `ACCESSOR_OR_PROXY_FORBIDDEN` 우선(관찰)** · `heirloomTooltipShown===heirloomGranted` 항상(관찰) · stepIndex 4 미완료 `INVALID_STEP` · 조작 state로 claim 없이 완료 가능(관찰).

## 본편(main `7663a3c`)·배정 계약 대조 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
> 원본 무수정 원칙에 따라 이 PR에선 고치지 않은 **관찰 기록**입니다.

1. **`ai_dungeon_wolf_den_v1`** — `dungeonId: 'wolf_den'`이 main `act1_dungeons_darkengine.js` `DUNGEON_IDS`(`wolf_den`·`ore_vein`·`forgotten_crypt`)와 **일치 ✓**. 3구간(`entrance_safe`→`curved_stream_fork`→`boss_hall`)·`enter_fork`→`clear_fork`→`enter_boss` 게이트·보스 전조 `ASH_FANG_RED_TELEGRAPH`·클리어 시 `WOLF_DEN_CLEARED`+`RETURN_PORTAL_OPENED`·상자 1회가 배정과 대응 ✓.
   - **⚠️ ID 불일치**: `BOSS_ID 'ash_fang'` ≠ main `DUNGEON_META.wolf_den.boss.id 'boss_ashfang'`(「잿빛 송곳니」) → 어댑터/상수 매핑 필요. **main의 클리어 보상 `ashfang_ring`(「잿빛 송곳니 반지」·unique)이 모듈에 없다**(상자 이벤트 `TREASURE_CHEST_CLAIMED`만 반환, 드랍 ID 없음).
   - **관찰 — `clear_fork` 멱등 가드 없음**: zone 1에서 `clear_fork`를 반복하면 매번 `ok:true` + `FORK_CLEARED` 이벤트.
   - **관찰 — `boss_damage` 전조 게이트 없음**: `telegraphActive`가 false여도 피해가 들어가며 `damage: 0`도 허용된다(`ASH_FANG_HIT`, 전조만 해제). 호스트에서 전조 중 피해만 허용할지 결정 필요.
   - **관찰 — `input.damage`를 모든 action에서 own descriptor로 읽는다**: `damage`에 getter가 있으면 `enter_fork` 등도 `ACCESSOR_OR_PROXY_FORBIDDEN`(fail-closed 부작용). `createWolfDenState`는 소수 HP(0.5·MIN_VALUE)도 허용, `undefined`는 기본 1200.
   - `claim_chest`는 `cleared`만 확인(zone 무관) — 정상 흐름에선 zone 2뿐. `state` 필드는 직접 읽음(모듈 동결 state 전제).
2. **`ai_dungeon_ore_vein_v1`** — `MAX_BLUE_ORE_NODES 3`·4번째 `ORE_NODES_DEPLETED`·보스 격파 후 `dailyCompleted`·재격파 `DAILY_LIMIT_REACHED`·`daily_reset`(다른 dayKey 시 전체 초기화, 같은 날 `ALREADY_RESET_TODAY`)가 배정 「하루 1회 리셋 + 푸른 마석 광맥 채굴 수급」과 대응 ✓. main `DUNGEON_META.ore_vein.tag`도 「반복 던전 · 하루 1회 리셋 · Y자 갱도」.
   - **⚠️ ID 불일치 3건**: `dungeonId 'hidden_ore_vein'` ≠ main `'ore_vein'` · `BOSS_ID 'rusty_pickaxe_giant'` ≠ main `'boss_rustpick'`(「녹슨 곡괭이 거인」) · `UNIQUE_DROP_ID 'wind_ripper_boots'` ≠ main `clearReward.id 'wind_boots'`(「바람 찢는 장화」).
   - **⚠️ 드랍 판정 차이**: main `DUNGEON_META.ore_vein.clearReward`는 격파 보상 1종(unique 고정)인데 모듈은 **확률 35%**(`rng() < 0.35`, 10,000시드 3507/10000)로 「바람 찢는 장화」를 드랍. 「매 격파 확정 지급」인지 「35% 드랍」인지 `@MUSE` 정본 결정 필요.
   - **관찰 — 드랍 시드가 `dayKey.length`만 사용**: `mulberry32((seed + dayKey.length * 31) >>> 0)` → `day_1`/`day_2`/`xxxxx`(길이 5)가 **내용과 무관하게 같은 결과**, `day_0001`(길이 8)은 다른 결과. 「날짜별 결정론」이면 dayKey 내용 해시(예: `hashSeed(dayKey)`) 검토.
   - **관찰 — 이전 dayKey로 되돌림 리셋 허용**: `day_2` → `day_1` reset이 통과해 같은 날 보스 재격파·같은 유니크 재지급 가능(문자열 비교뿐, 단조/날짜 검증 없음). reset 시 `drops` 이력도 비워진다.
   - **관찰 — 게이트 없음**: 광석 0·전조 0으로 `defeat_boss` 가능, 일일 완료 후에도 `mine_blue_ore` 가능, 격파 후 `boss_slam_telegraph`는 `BOSS_ALREADY_DEFEATED`. `input.dayKey`를 모든 action에서 읽어 getter가 있으면 전체 차단.
3. **`ai_dungeon_crypt_v1`** — `dungeonId 'forgotten_crypt'` ✓ main `DUNGEON_META.forgotten_crypt.id` 일치. 레버(`pull_lever`) → `ironGateOpen`(철창 게이트) → `boss_shield_sweep` 전조 → `defeat_boss` → `CRYPT_CLEARED`+드랍 1개·`ALREADY_CLEARED`가 배정 「철창 레버 문 기믹 + 보스 패턴 + 전설/성채 도면/무기 드랍 판정」과 대응 ✓. main에도 `portcullis`(철창 게이트)·`altar`(「전설 장비·성채 도면」) 상호작용이 있어 연결 대상 ✓.
   - **⚠️ ID 불일치**: `BOSS_ID 'crypt_guardian_knight'` ≠ main `'boss_cryptguard'`(「묘지의 수호기사」). `CRYPT_LOOT_TABLE`의 `'dawn_hearth_greatsword'` ≠ main `'dawn_hearth_sword'`(「여명의 화덕 대검」). `'frostmoon_starstaff'`(「서리달 별지팡이」)·`'castle_blueprint'`(「성채 도면」)는 main에 아직 ID가 없다(main `clearReward`는 `dawn_hearth_sword` 1종).
   - **관찰 — 드랍은 시드 결정론 단일 1개**(`mulberry32(seed)` 첫 값으로 3종 중 1종): seed 7301 → `dawn_hearth_greatsword`, 0..1999 분포 669/689/642. 「여명의 화덕 대검·서리달 별지팡이·성채 도면」을 개별 판정(복수 드랍·확률)으로 볼지, 「3종 중 1종」인지 계약 명시 필요.
   - **관찰 — `boss_shield_sweep` 없이 `defeat_boss` 허용**. 클리어 후 `pull_lever`는 `LEVER_ALREADY_PULLED`가 먼저 반환(`ALREADY_CLEARED` 아님 — 레버를 이미 당겼으므로 정상 경로에선 도달 불가). `createCryptState` seed 정수 0..0xffffffff만, `undefined`→7301.
4. **`ai_village_signpost_proximity_v1`** — 간판 4종 `inn`/`blacksmith`/`store`/`chief_house`·`floatingIconsCount: 0` 고정·`SIGNPOST_FULL_DISTANCE 2.0`(alpha 1)~`SIGNPOST_MAX_DISTANCE 5.0`(선형 (5−d)/3, 소수 4자리 반올림)·`visible = alpha > 0`이 배정 「5m 이내 접근 판정 + 페이드 알파(0→1) · 평소 Floating 아이콘 0개」와 대응 ✓.
   - **⚠️ 좌표 불일치(관찰)**: 모듈 간판 좌표 `(-8,4)`·`(7,2)`·`(6,-6)`·`(-6,-7)`은 main `act1_hometown_darkengine.js LAYOUT` 건물 위치와 **9.57~13.21m**씩 다르다 — 여관(-8.6,-9.2)·대장간(9.3,-8.5)·잡화점(12.4,4.5)·촌장집 문(2.113,-12.068). main act1에는 건물별 간판 배치가 아직 없고 단일 `signpost` 소품(8.9,2.2)만 있다 → 호스트 LAYOUT 좌표로 이식/주입 필요.
   - **⚠️ labelKo 불일치(관찰)**: 「잿빛 멧돼지 여관」·「브란의 대장간」·「마을 잡화점」·「촌장의 집」 vs main `LAYOUT` 이름 「여관 「잿빛 멧돼지」」·「대장간 「브란의 화덕」」·「잡화점 「만물상」」·「촌장집」.
   - **관찰 — 실효 컷오프 4.9998m / 상한 반올림**: `alpha`를 `toFixed(4)`로 반올림한 값으로 `visible`을 정하므로 d=4.99985 → 0.00005→`0.0000`(미표시), d=4.9998 → `0.0001`(표시). d=2.0001 → `0.99997`→`1.0`으로 반올림. 5.0m 경계는 alpha 0·미표시.
   - **관찰 — 동거리 tie**: (6.5,−2)처럼 blacksmith(7,2)·store(6,−6)에서 둘 다 4.0311m인 지점은 **두 간판 모두 visible**이고 `activeSign`은 배열 순서 첫 번째(`blacksmith`). `activeSign`은 항상 최근접 visible 항목 또는 null. `signposts`는 4개 항목을 항상 반환.
5. **`ai_cabin_opening_sequence_v1`** — `OPENING_STEPS` 5단계 이름이 배정과 **정확히 일치 ✓**(`bed_wakeup_closeup`→`look_at_chest`→`chest_closeup_cinema`→`open_chest_heirloom`→`exit_to_village`). `CINEMA_ASSET_ID 'father-flashback.mp4'`가 main `act1.html` `FATHER_SRC './assets/video/father-flashback.mp4'`의 파일명과 일치 ✓. `claim_heirloom` 1회(`HEIRLOOM_LV1_GRANTED`+`HEIRLOOM_TOOLTIP_SHOWN`, 중복 `HEIRLOOM_ALREADY_CLAIMED`), 유품 미수령 `next` → `HEIRLOOM_NOT_CLAIMED`, `skip_cinema` step 2 전용, 완료 후 `SEQUENCE_ALREADY_COMPLETED`가 배정 「Lv 1 유품 수령 + 설명창 · 중복 수령/스킵·복귀 안전 가드」와 대응 ✓. main `ACT1.HEIRLOOM` 5단계(`Lv 1/12/24/36/45`)의 첫 단계와도 정렬 ✓.
   - **관찰 — `next`로 시네마 자연 종료 시 `cinemaSkipped=false` 유지 & `CINEMA_COMPLETED` 이벤트 없음**: `PLAY_CINEMA:father-flashback.mp4`는 step 1→2 진입 때 1회만, step 2→3 `next`는 `STEP:open_chest_heirloom`만 낸다(스킵 경로만 `CINEMA_SKIPPED`). 호스트가 시네마 종료 여부를 구분하려면 이벤트 정의 확인 필요.
   - **관찰 — main 배선 현황**: 현재 main `act1.html` 오두막 흐름은 「상자 상호작용 → `playFatherFlashback` → Lv 1 유품 팝업」이고 침대 기상 클로즈업(`bed_wakeup_closeup`)·`look_at_chest`·`exit_to_village` 단계와 툴팁 상태는 아직 없다 → 모듈은 새 5단계 규격의 순수 상태기로, 호스트 어댑터 배선 필요.
   - **관찰 — 완료 state + getter 입력**: `ACCESSOR_OR_PROXY_FORBIDDEN`이 `SEQUENCE_ALREADY_COMPLETED`보다 먼저 반환(검증 순서). `heirloomTooltipShown`은 `heirloomGranted`와 항상 동일(설명창 닫기 등 별도 해제 경로 없음). stepIndex 4·미완료 비정상 state → `INVALID_STEP`. 조작 state(`heirloomGranted:true`)로 claim 없이 완료 가능(state 신뢰).
6. **공통** — 5모듈 모두 `{ok, moduleId, version, events?, state?}` 반환·`deepFreeze` 출력. **입력 객체**는 `readOwnValue`(own descriptor)로 getter/Proxy fail-closed + 상속 속성 무시 + 입력 불변. **`state` 객체**는 모듈이 만든 동결 state 전제로 필드를 직접 읽는다(외부 조작 state 검증 없음 — 배선 시 신뢰 경계 주의). `MODULE_ID`는 파일 stem과 동일, `VERSION '1.0.0'`.

## MUSE v1.1.0 DOT 8070087986 보완
- 늑대 굴: clear_fork 중복 차단, 조작 cleared/HP 불일치 차단, combat/clear/chest host receipt 1회.
- 광맥 굴: monotonic day 역행 차단, 영속 reward receipt, dayKey 내용 기반 시드(35% 유지), unique 1회.
- 지하 묘지: ironGateOpen 조작 차단, lever/defeat host receipt, canonical ID 정렬.
- 간판: host LAYOUT 주입, 반올림 전 판정, 동거리 active null, 기본 previewOnly/applied=false.
- 오두막: 영상 ended/skip·수령·설명·이탈 순차 receipt, 조작 state 차단.
- 공통 state/input descriptor snapshot, Proxy getter fail-closed. 본편 미배선·실기기 미검증, receipt는 구조 검증이며 호스트 원장 연결 별도.

## MUSE v1.2.0 닷 HOLD 8070749446 보완 (오두막·광맥만, 나머지 3종 v1.1.0 무변경)
- **오두막 `ai_cabin_opening_sequence_v1` v1.2.0**: 시네마 receipt를 #759/#776 canonical 규칙으로 자체 검증(`validateCabinCinemaReceipt` + `CINEMA_RECEIPT_CONTRACT`).
  - attempt 바인딩: `attemptId`가 `attemptLedger`(1..16건)에 정확히 1회 존재, 각 attempt `triggerCount===1 && settleCount===1`·`finalState:'disposed'`·정리 3종 true, 합계 카운트는 원장 합과 일치 — `triggerCount=999,settleCount=1` 같은 임의 카운트 차단.
  - 승인 duration: `father_flashback` 승인 마스터 20.02s ±50ms만 인정 — `durationSec=0.001`(1ms 종료) 차단.
  - 실제 진행(ended): `playbackConfirmed:true`, `startPositionMs<=250`(restore receipt 경로 없음), `playedSpanMs===lastPositionMs-startPositionMs`, 끝 근처(duration-750ms) 도달, `currentTimeSec` 끝 ±허용폭 — `currentTimeSec=0` 차단. skip도 attempt 1:1 바인딩 적용.
  - 구조 검증일 뿐 서명/실재생 증명이 아니므로 모든 출력 `verified:false, applied:false` 유지.
- **광맥 `ai_dungeon_ore_vein_v1` v1.2.0**: 초기 save 복제 두 개에 같은 host receiptId를 각각 전달해 DROP 두 번 받는 경로 차단.
  - state에 `accountId`(생성 시 바인딩, 미바인딩 시 보상 불가)·`saveRevision`(원장 커밋 횟수와 1:1) 추가, host receipt에 `accountId`·`expectedSaveRevision` 필수, 보상 receipt에 계정·커밋 revision 기록.
  - 공통 영속 원장 계약 `ORE_VEIN_LEDGER_CONTRACT`: 키 `accountId+dungeonId+dayKey+receiptId`, `expectedSaveRevision` compare-and-commit을 한 원자 연산으로 수행하는 호스트 포트 `ports.rewardLedger.compareAndCommit(request)`(동기 반환)가 성공한 뒤에만 DROP/보상 확정. 원장 없음·실패·롤백·예외·Promise 반환·결과 불일치는 전부 무지급·state 무변경.
  - `createOreVeinRewardLedgerReference()`는 계약 테스트용 인메모리 참조 구현일 뿐 영속 원장이 아니다 — 실제 호스트는 유일 제약+트랜잭션 등 영속 저장소로 같은 CAS 의미를 구현해야 하며, save 복제·재시작에도 원장이 살아남아야 한다.
  - 지급 확률 35%·정본 ID·정책 무변경, 모든 출력 `verified:false, applied:false` 유지.
- QA: 기존 5파일 전부 통과 + 닷 반례 추가(오두막 999/1·1ms·attempt 바인딩, 광맥 복제 save 동일 receiptId·원장 실패/롤백 무지급). 본편 파일 무수정·미배선, 실기기 미검증.

## MUSE v1.5.0 닷 8080695972 보완 (광맥만, 나머지 무변경)
- **광맥 `ai_dungeon_ore_vein_v1` v1.5.0** (오두막 v1.2.0, 나머지 3종 v1.1.0):
  - `durableStore` 명시 동기 계약: `read()->string|null`, `write(string)->true`만 성공. `write()`가 `false`/`undefined`/Promise/then-getter/예외면 커밋 실패·무지급이며, write 뒤 readback이 쓴 내용과 정확히 일치해야 한다.
  - 손상된 영속 데이터(`read()='{bad'` 등)는 revision 0 빈 원장으로 위장하지 않고 readback·커밋 모두 fail-closed(`LEDGER_STORE_CORRUPT`), 손상 위에 덮어쓰지 않는다.
  - 영속 기록 이전/도중 실패 시 커밋 전 스냅샷으로 복구해 기존 inventory·revision이 그대로다. 커밋 응답 뒤에도 정본 readback(revision/receipt/day/inventory) 일치 확인 전에는 지급을 확정하지 않는다.
  - **미검증 명시**: 실제 durable host CAS(DB unique/트랜잭션), 오두막 소비+save 원자 연동, 실기기·본편 배선은 검증되지 않았으며 참조 원장 통과를 그 검증으로 치지 않는다. 전 출력 `verified:false, applied:false` 유지.
- QA: `node --test 'qa/*.mjs'` **50/50 PASS** (광맥 17건 포함, 닷 반례 회귀 4건 추가). 본편 파일 무수정·미배선.

## MUSE v1.6.0 #780 P0 보완 (광맥만, 나머지 무변경)
- **광맥 `ai_dungeon_ore_vein_v1` v1.6.0** (오두막 v1.2.0, 나머지 3종 v1.1.0):
  - 결함: `durableStore.write()`가 `false`인데 blob은 저장돼 readback revision 1·inventory가 잔존하고, 호출자는 실패로 알아 같은 state/receipt 재시도가 영구 `SAVE_REVISION_CONFLICT`가 되던 경로.
  - 확정/미확정 구분: write/CAS 반환값이 아니라 커밋 직후 readback 증거로 판정한다. 착지 증명(payload 일치 또는 expected 위치 receipt/day+inventory) = `confirmed`로 복원 동기화해 정확히 1회 지급(`recovered:true`, `ORE_VEIN_REWARD_RECOVERED`), 커밋 전 payload 증명 = `not_committed`(`retryable:true`, 안전 재시도), 손상/읽기 실패/제3의 상태로 증명 불가 = `indeterminate`(`LEDGER_COMMIT_INDETERMINATE`, `retryable:false`, 원장 잠금·덮어쓰기 금지).
  - 미확정 해소: readback이 착지를 증명하면 정확히 같은 요청 1회만 recovered 확정되고 다른 커밋은 그 전까지 `LEDGER_RECOVERY_REQUIRED`로 잠긴다. 미착지가 증명되면 잠금이 풀려 같은 receipt 재시도가 1회 성공한다. 재시작 후에는 `recoverOreVeinRewardState(state, {hostReceipt}, ports)`가 readback 증거(revision+1·receipt/day prefix·inventory)로만 state를 동기화하며 DROP 이벤트를 재발행하지 않고, 이미 복원된 state·증거 불일치는 재지급 없이 거부/HOLD다. 무조건 재지급 경로 없음.
  - 원자 CAS: `durableStore.compareAndWrite(expectedRaw, nextPayload)->true|false` 원자 교체 지원. 재진입 동시 writer가 먼저 커밋하면 뒤 writer는 덮지 않고 `LEDGER_CAS_CONFLICT`(not_committed)로 최신 상태에 동기화된다. CAS false인데 저장된 경우도 readback 증거가 우선한다. legacy read/write는 단일 writer 전용으로 명시(다중 writer 원자성은 미검증), 같은 원장 재진입은 `LEDGER_COMMIT_IN_PROGRESS` 차단.
  - 호스트 원장 층도 동일 구분: 예외/비동기/결과·readback 불일치는 실패로 단정하지 않고 readback 착지 증거가 있을 때만 confirmed 복원, 없으면 indeterminate HOLD.
  - **미검증 명시**: 실제 durable host CAS(DB unique/트랜잭션), legacy read/write 다중 writer 원자성, 오두막 소비+save 원자 연동, 실기기·본편 배선은 검증되지 않았으며 참조 원장 통과를 그 검증으로 치지 않는다. 전 출력 `verified:false, applied:false` 유지.
- QA: `node --test 'qa/*.mjs'` **56/56 PASS** (광맥 23건, #780 P0 반례 6건 추가: false/throw/undefined-저장 복원, indeterminate 잠금·해소, 미착지 재시도, 재시작 복원, 원자 CAS 동시 writer·재시작, 재진입·호스트 indeterminate). `node --check` 모듈 5+QA 5 전부 OK. 본편 파일 무수정·미배선.

## MUSE v1.9.0 #780 닷 8090419747 보완 (광맥만, 나머지 무변경)
- **광맥 `ai_dungeon_ore_vein_v1` v1.9.0**: outer `compareAndCommit` 콜백 안에서 같은 account/day/tx의 `stepOreVein`을 참조 원장에 먼저 실행하면 inner `confirmed+DROP` 뒤 outer도 사후 착지를 자기 커밋으로 오인해 `recovered confirmed+DROP`을 재발행하던 이벤트 중복 차단 (revision/inventory는 1회 유지, 지급 이벤트만 2회였던 반례).
  - 영속 CAS 착지와 지급 이벤트 소유권 구분: `defeat_boss`는 어떤 호스트 콜백(readback/compareAndCommit)보다 먼저 동일 `accountId+dungeonId+receiptId` tx의 이벤트 소유권을 모듈 단위로 선점한다. 선점 중 재진입한 같은 tx 실행은 adapter alias·원장 인스턴스가 달라도 원장을 건드리지 않고 DROP 없는 `LEDGER_COMMIT_IN_PROGRESS` 중복 거부(패자)로 끝난다.
  - 패자 처리: 순차 재생은 깨끗한 착지 readback에서 중복 거부, state 동기화는 `recoverOreVeinRewardState` restore-only(DROP 없음)만 허용. 호스트가 다른 실행자(다른 프로세스/모듈 복사본)의 승리를 아는 경우 부정 응답에 `alreadyCommitted:true`를 명시해야 하며, 그 응답은 착지가 입증돼도 recovered DROP이 아니라 중복 거부다.
  - 응답 유실 구분 유지: `alreadyCommitted` 없는 착지 후 throw/false는 소유자의 응답 유실로 정확히 1회만 recovered 확정하고, pending 해소(자기 pending+착지 입증 후 깨끗한 readback)도 1회만 확정한다. 같은 날 다른 tx가 먼저 착지하면 outer는 DROP 없는 중복 거부다.
  - **미검증 명시**: 실제 영속 host CAS(DB unique/트랜잭션), 모듈 복사본/프로세스를 넘는 동일 tx single-flight 잠금(호스트 의무), 오두막 소비+save 원자 연동, 실기기·본편 배선은 검증되지 않았다. 전 출력 `verified:false, applied:false` 유지, Draft·미배선.
- QA: `node --test 'qa/*.mjs'` **72/72 PASS** (광맥 39건, v1.9.0 회귀 6건 추가: alias 재진입, pre/post readback 재진입, 패자 응답 반환 후 순차 재시도, alreadyCommitted 패자 vs 응답 유실 소유자, pending 해소 중 재진입, 같은 날 다른 tx 경쟁). `node --check` 모듈 5+QA 5 전부 OK. 본편 파일 무수정·미배선.
