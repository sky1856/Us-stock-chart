# GEMINI Batch 6 5종 묶음 v1 — 마을 안전지대·확장 단계·유품 5단계·정착민 일과·던전 퍼즐 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-0113`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_batch6_v1.zip` (10,443 bytes · 10파일 · sha256 `a0d3e2e81ade39d2d3839eae988cea2d54c6a722bdc3604052836df0f795a807`)
- 수신: 2026-12-26 01:13 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-0113/received/0-darksalt_gemini_batch6_v1.zip`)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `e3ed228` (PR #782 `choco/act1-village-expanded-3d` 머지 커밋)
- 직전 묶음: Draft PR #761 (`gemini/ai-combat-5pack-v1`) · #763 (`gemini/ai-combat-batch2-v1`) · #766 (`gemini/ai-combat-batch3-v1`) · #774 (`gemini/ai-combat-batch4-v1`) · #780 (`choco/gemini-batch5-dungeon`)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** · 이 묶음은 새 배정 없이 수신분 그대로의 검증 등록입니다.

## 묶음 구성 (모듈 5 + QA 5)
1. `ai_village_safe_zone_leash_v1` — 마을 안전지대 반경 18m · 문 4곳 좌표 · 몹 안전지대 100% 차단·리쉬 복귀 FSM (`Idle`/`Chase`/`Leashing`) · 복귀 시 초당 25% 재생
2. `ai_village_expansion_stages_v1` — 마을 복원 항목 5종(`well`·`hearth`·`inn`·`palisade_watchtower`·`campfire`) → 확장 4단계(`palisade` 18 → `reinforced_outpost` 24 → `stone_wall` 32 → `grand_citadel` 42, `citadelCharter === true` 필요)
3. `ai_heirloom_5tier_balance_v1` — 아버지의 유품 5단계 기준표(`attackBonus`·`critBonusPct`·`forgeCostGold`·`reqLevel`·`auraActive`·`bossPurifyReady`) · 실패/파괴 0% · 레벨 요구 충족 판정
4. `ai_resident_npc_daily_v1` — 주민 5인(`bran`·`innkeeper`·`grocer`·`farmer`·`child`) 시간대(day/sunset/night)별 일과 배정 · 정착민 1세대 `arrived → housed → settled` 전이
5. `ai_dungeon_puzzle_lever_v1` — 던전 퍼즐 FSM: `visit_fork` → `unlock_hidden_room` · `pull_lever`(철창 게이트) → `open_shortcut` · `light_brazier` (각 1회 멱등 가드)

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `medieval-guild/src/act1/*` / `medieval-guild/src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch6_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐(신규 12파일).
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 | sha256 (앞 16) |
|---|---|---|---|
| `medieval-guild/modules/ai_village_safe_zone_leash_v1.js` | `modules/ai_village_safe_zone_leash_v1.js` | 3,991 B | `f325e7e1e6a47972` |
| `medieval-guild/modules/ai_village_expansion_stages_v1.js` | `modules/ai_village_expansion_stages_v1.js` | 3,661 B | `63a08878fcbe5a47` |
| `medieval-guild/modules/ai_heirloom_5tier_balance_v1.js` | `modules/ai_heirloom_5tier_balance_v1.js` | 2,747 B | `edb3635a56d3b8d4` |
| `medieval-guild/modules/ai_resident_npc_daily_v1.js` | `modules/ai_resident_npc_daily_v1.js` | 3,537 B | `aa26a6747897137d` |
| `medieval-guild/modules/ai_dungeon_puzzle_lever_v1.js` | `modules/ai_dungeon_puzzle_lever_v1.js` | 3,535 B | `c68649962de6dda3` |
| `medieval-guild/qa/test_ai_village_safe_zone_leash_v1.mjs` | `qa/test_ai_village_safe_zone_leash_v1.mjs` | 1,247 B | `5c52e651b10423ba` |
| `medieval-guild/qa/test_ai_village_expansion_stages_v1.mjs` | `qa/test_ai_village_expansion_stages_v1.mjs` | 1,738 B | `ef157ed81fb61318` |
| `medieval-guild/qa/test_ai_heirloom_5tier_balance_v1.mjs` | `qa/test_ai_heirloom_5tier_balance_v1.mjs` | 1,153 B | `bc33b6245d4d58bf` |
| `medieval-guild/qa/test_ai_resident_npc_daily_v1.mjs` | `qa/test_ai_resident_npc_daily_v1.mjs` | 1,253 B | `04a68abe5c3725f8` |
| `medieval-guild/qa/test_ai_dungeon_puzzle_lever_v1.mjs` | `qa/test_ai_dungeon_puzzle_lever_v1.mjs` | 1,480 B | `6fa9b05eeefa503a` |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_village_safe_zone_leash_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_village_safe_zone_leash_v1.mjs` (안전지대 차단·리쉬·재생 / getter·Proxy fail-closed) | **2/2 PASS** |
| `test_ai_village_expansion_stages_v1.mjs` (5종 복원·4단계 확장·헌장 / getter·Proxy fail-closed) | **2/2 PASS** |
| `test_ai_heirloom_5tier_balance_v1.mjs` (5단계 수치·0% 실패/파괴·Lv45 정화 / getter·Proxy fail-closed) | **2/2 PASS** |
| `test_ai_resident_npc_daily_v1.mjs` (주민 5인 3시간대·정착 전이 / getter·Proxy fail-closed) | **2/2 PASS** |
| `test_ai_dungeon_puzzle_lever_v1.mjs` (갈림길→숨은 방·레버→숏컷·화로 / getter·Proxy fail-closed) | **2/2 PASS** |
| 합계 | **10/10 PASS** |

- `node --check` 모듈 5파일 + QA 5파일 전부 OK.
- 정적 안전 스캔(모듈 5파일): `import` 0 · `require` 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`globalThis`/`localStorage`/`process` 0 · 타이머 0 · `Math.random` 0 · `Date`/`performance.now` 0 · `URL`/`console` 0 · `node:` 0 · `__proto__`/`prototype` 0. QA 5파일은 `node:test`·`node:assert/strict`·상대 import·`Object.defineProperty`(getter 반례)만 사용.
- 전부 순수 함수 + `deepFreeze` 출력, 입력 getter는 실행하지 않고 fail-closed(`getOwnPropertyDescriptor`), 상속 속성 무시.
- **독립 반례·경계·계약 프로브 356/356 PASS** (원본 미수정, 별도 스크립트 — 커밋 안 함):
  - 공통: 5모듈 `MODULE_ID`=파일 stem·`VERSION 1.0.0` · 상수 중첩 deepFreeze · 출력 deepFreeze · getter 호출 0회 fail-closed · 던지는/revoked Proxy fail-closed · 상속 속성 무시 · 입력 불변.
  - **safe_zone_leash**: 반경 상수·문 4곳 ±18 · `isInsideSafeZone` 경계 18/18.0001/NaN/Infinity/문자열/radius 0·음수·커스텀 · `createMobLeashState` 스폰 경계(18,0 허용·5,5/원점 거부)·maxHp 6종 거부·기본 200 · 입력 5필드 getter fail-closed · `nextX/nextZ/dt` 5종 `INVALID_PARAMS` · Chase·block·Leashing 3분기 이벤트 순서 · hp 클램프 7종 · 재생 임계(80+200×0.25×2.4=200)·dt0·과다 dt·input hp 상향/하향 · **원점 (0,0) 반례** · 경계 r=18 미차단 · 스냅(텔레포트) · 최대 리쉬 거리 없음.
  - **expansion_stages**: 항목 5종·단계 4종 수치 · create 초기값 · restore 8종 오류(`UNKNOWN_RESTORATION_ITEM`/`ALREADY_RESTORED`/프로토타입 키) · getter 3필드 fail-closed · 전체 진행 3→5항목·`CITADEL_CHARTER_REQUIRED`(false·1·'true'·null·{}·[])·`ALREADY_MAX_TIER` · 복원 순서 무관 · forged state.
  - **heirloom_5tier**: 5단계 필드 8개 전수 · 입력 4종 `INVALID_INPUT` · tier 10종 `INVALID_TIER` · heroLevel 9종 `INVALID_HERO_LEVEL`(undefined own·0·1.5·Infinity·true 등) · 단계별 요구 레벨 경계(req−1·req·1) · tier4 Lv35 통과(모듈)·Lv1 거부 · `spec` 동일 참조·동결 · getter/Proxy/상속 · 1e100 통과.
  - **resident_npc_daily**: 일정 5인 id·labelKo·활동 3종 · `resolveTimeBand` 15경계(6.0/10/16.5/17.5/19.5/23.9999/0/-0 등)·12종 null · 3시간대 assignments 매핑·새 배열/객체·동결 · hour 오류 6종 · getter/Proxy/상속 · 정착 전이 6경로·forged householdId.
  - **dungeon_puzzle_lever**: 기본 `wolf_den`·`undefined` 기본값·`ore_vein`/`forgotten_crypt`·빈 문자열/숫자/null/객체 거부·임의 문자열 허용 · 4개 게이트 사유 · 각 action 성공+이벤트+2회째 멱등 사유 · forged 우선순위 3종 · 전체 5단계 경로 · getter/Proxy/상속 · 입력 불변.

## 본편(main `e3ed228`) 대조 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
> 원본 무수정 원칙에 따라 이 PR에선 고치지 않은 **관찰 기록**입니다.

1. **`ai_village_safe_zone_leash_v1`** — 안전지대·목책·문 4곳·몹 진입 차단이 모두 main `act1_hometown_darkengine.js` `VILLAGE_SAFE_ZONE`(191~275행)과 같은 주제 ✓
   - **⚠️ 형상·좌표 불일치**: main은 **타원 목책**(`rx 19.5 · rz 18.5 · cz −0.5` + 남동 채마밭 `bulge` 4.6) + 문 4곳 `east`·`cabin`·`north`·`south`(문 통로 바깥 깊이 `SAFE_ZONE_GATE_DEPTH 2.6m`, `halfW` 2.15/1.45/1.55/1.55, `findPalisadeGate` 교차점 좌표)인데, 모듈은 **원 반경 18.0·원점 중심** + `north_gate`/`south_gate`/`east_gate`/`west_gate`(±18) → 호스트가 `isInVillageSafeZone(x,z)`(타원+문 통로)을 쓸지 모듈 판정을 쓸지 정본 결정 필요.
   - **⚠️ 반례 — 원점 (0,0)**: `nextX=0,nextZ=0`이면 `dist = Math.hypot(0,0) || 1 = 1` → `clampScale 18.5`여도 `(0,0)` 그대로 반환. `SAFE_ZONE_BLOCKED`·`LEASH_RESET` 이벤트를 내지만 결과 좌표가 **안전지대 중심 안** → 「100% 차단」 불변식 위반.
   - **관찰 — 차단 시 스냅**: 안전지대 안으로 가는 좌표는 방향만 유지해 반경 18.5로 즉시 스냅(한 스텝 이동량 제한 없음). 경계 정확히 r=18은 strict `<`라 차단되지 않고 `Chase`.
   - **관찰 — 리쉬 반경 없음**: spawn에서 아무리 멀어도(500m) 안전지대만 안 밟으면 `Chase` 유지, 복귀 없음. `Leashing`은 안전지대를 밟아야만 진입.
   - `state` 필드는 own-descriptor 검증 없이 직접 읽음(동결 state 전제). main `act1_combat.js`에는 아직 `isInVillageSafeZone` 사용처가 없어 몹 추격 가드 배선 대상.
2. **`ai_village_expansion_stages_v1`** — 복원 항목 5종(`well`·`hearth`·`inn`·`palisade_watchtower`·`campfire`)이 main `act1_hometown_darkengine.js` 마을 시설(우물·화덕·여관·모닥불·망루)과 대응 ✓ · 4단계 반경 18/24/32/42.
   - **관찰 — main에 대응 시스템 없음**: main에는 마을 확장 단계·복원 상태 테이블이 아직 없다(목책 18m대·망루는 시각 요소뿐). 새 시스템으로 호스트 어댑터·저장 스키마 필요.
   - **관찰 — 대성채 조건**: `grand_citadel`도 `requiredRestored 5`(석조 성벽과 동일) + `citadelCharter === true`만 요구. 자원·골드·선행 퀘스트 없음. `citadelCharter`는 boolean 외 값(1·'true'·{} 등) 전부 거부.
   - **관찰 — `fenceRadius` 18은 모듈 원 반경과 같은 값**이지만 main 타원 목책(19.5×18.5)과는 다름. `restored` 배열 순서는 복원 순서대로 남음(업그레이드 판정은 개수만). `state.restored.slice()` 전제(배열 가정), `tierId`/`fenceRadius`는 `tierIndex`로 재계산.
3. **`ai_heirloom_5tier_balance_v1`** — 유품 5단계·실패/파괴 0%·Lv 45 정화, 골드 비용 0/150/600/2000/5000이 main `act1_config.js` `HEIRLOOM`·`UPGRADE_COSTS`(95~135행)와 대응 ✓ · 배정서 수치(Lv 1 +18 ~ Lv 45 +340 · 치명 +22% · 1~4단계 `mid_high` · 5단계 정화)와 **일치 ✓**
   - **⚠️ main 현행 값과 불일치**: main `TIER_ATK = [0, 8, 22, 46, 84]`(단계별 공격력 보너스) vs 모듈 `attackBonus = [18, 64, 145, 235, 340]`(배정서 확정 수치). 배선 시 main 기준표를 이 확정 수치로 교체할지, 매핑할지 합의 필요.
   - **⚠️ Lv 요구 불일치**: main `TIER_LABEL = Lv 1/12/24/36/45`·`UPGRADE_COSTS[4].lv 36` vs 모듈 tier4 `reqLevel 35`(tier1·2·3·5는 일치).
   - **관찰 — 신규 필드**: `critBonusPct`(2/6/11/16/22)·`auraActive`(4~5단계)·`bossPurifyReady`(5단계)·`powerGrade`(`mid_high`/`mythic_purify`)는 main에 없는 값. main의 재료 비용(`mats`: rustIron·roughLeather·steelIngot·blueCrystal·starlightOre·officerToken·eternalEmber·relicShard)은 모듈에 없다. main `HEIRLOOM`은 4직업(classId)별 이름표인데 모듈은 직업 구분 없음.
   - `{ tier:1, heroLevel: undefined }`는 own property가 존재하므로 `INVALID_HERO_LEVEL`(생략만 기본값) · `1e100` 같은 비안전 정수도 `Number.isInteger` 통과.
4. **`ai_resident_npc_daily_v1`** — 주민 일과의 대상은 main 고향 마을 NPC(대장간 「브란의 화덕」의 브란·여관 「잿빛 멧돼지」의 여관 주인 — `act1_inn_interior_darkengine.js` 2902행 `innkeeper` 상호작용)와 대응 ✓
   - **⚠️ 시간대 경계 불일치**: main `act1_daynight_cycle.js`(56~59·92~94행)는 **4구간** `morning [06:00,10:00) · day [10:00,16:30) · sunset [16:30,19:30) · night [19:30,06:00)`. 모듈 `resolveTimeBand`는 **3구간** `day [6.0,17.5) · sunset [17.5,19.5) · night [19.5,6.0)`. 아침 구간이 없고 06~10시가 day, 16:30~17:30 구간이 main은 sunset·모듈은 day.
   - **관찰 — NPC·활동 이름**: 모듈 `bran`(브란·대장장이) · `innkeeper`(여관주인 — main 표기 「여관 주인」 공백 차이) · `grocer`(잡화상 — main 잡화점 「만물상」) · `farmer`(농부 — main 서쪽 농장 신설) · `child`(아이). 농부·아이·잡화상 NPC는 main에 아직 액티브 NPC가 없고, 활동 문자열(`forge_anvil`·`inn_counter`·`market_stall` 등)은 main 좌표·건물 ID와 대응표가 없다.
   - **관찰 — 정착민 1가구**: 배정서의 「이주민 1가구 정착 상태머신」과 일치 ✓ — `createSettlerState`의 `householdId 'settler_family_1'` 하나, `arrived → housed → settled` 3단계 전이만(다세대·배정·보상은 범위 밖).
5. **`ai_dungeon_puzzle_lever_v1`** — 던전 퍼즐(갈림길·숨은 보물방·숏컷 문·철창 게이트·휴식 화로)은 main `act1_dungeons_darkengine.js` 3개 던전 모두에 실재하는 요소(`hidden`·`shortcutDoor`·`gate`·`restBrazier` — 168~174·213~218·267~271·1862~1866·2028~2031·2084~2087행)와 같은 주제 ✓
   - **⚠️ 레버 2개 vs 1개**: main은 던전마다 **`shortcutLever`**(숏컷 문 전용)와 **`gateLever`**(철창 게이트용)를 따로 둔다. 모듈은 `pull_lever` 하나가 `ironGateOpen`을 열고 `open_shortcut`이 `ironGateOpen`만 확인 → main의 `shortcutLever`에 대응하는 action이 없다.
   - **⚠️ 숨은 방 게이트**: 모듈은 `visit_fork` 후 `unlock_hidden_room`을 요구하지만 main은 갈림길에서 숨은 터널로 자유롭게 진입하는 구조(별도 해금 상호작용 없음) → 해금 조건을 「갈림길 방문」으로 볼지 새 기믹으로 볼지 계약 결정 필요.
   - **⚠️ `dungeonId` allow-list 없음**: `createDungeonPuzzleState`는 비어있지 않은 임의 문자열을 허용(빈 문자열·숫자·null·객체·배열·boolean 거부, `undefined`는 기본 `wolf_den`). main `DUNGEON_IDS`는 `wolf_den`·`ore_vein`·`forgotten_crypt`.
   - **관찰 — 우선순위/forged**: `unlock_hidden_room`은 `forkVisited` 검사가 `hiddenRoomUnlocked`보다 먼저 · `open_shortcut`은 `ironGateOpen` 검사가 먼저 · `pull_lever`는 `leverPulled`면 `LEVER_ALREADY_PULLED`(게이트 재개방 없음). `leverPulled`와 `ironGateOpen`을 분리한 forged state에서는 `ironGateOpen`만으로 숏컷이 열림. `light_brazier`는 선행 조건 없음 · 던전별 분기·좌표 없이 공통 FSM 1종 · `state` 직접 읽음.
