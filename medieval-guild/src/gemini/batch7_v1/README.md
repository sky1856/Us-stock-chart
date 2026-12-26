# GEMINI Batch 7 5종 묶음 v1 — 천옷 자동 장착·낡은 군마·사운드 디렉터·몹 리쉬/리스폰·마을 복귀 포탈 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-0923`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_batch7_v1.zip` (11,535 bytes · 10파일 · sha256 `6242bbded012b0e92128d5f7a9077186d940e8354e6030457ad1564908719ec8`, `zipfile.testzip()` None)
- 수신: 2026-12-26 09:23 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-0923/received/0-darksalt_gemini_batch7_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8079914529` (2026-12-26 오전 · 박지훈 님 승인)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `db9970e` (PR #789 `choco/hair-color-match` 머지 커밋 · 2026-12-26 09:39 KST)
- 직전 묶음: Draft PR #761 · #763 · #766 · #774 · #780 · #783 (`choco/gemini-batch6-v1`)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** · 새 배정 없이 수신분 그대로의 검증 등록입니다.

## 묶음 구성 (모듈 5 + QA 5)
1. `ai_equip_auto_slot_v1` — `천옷` 초기 장비화(`armor` 슬롯 `cloth_tunic`, `defBonus 2`) · 빈 슬롯 자동 장착 / 찬 슬롯 가방 보관 / `swap_from_bag` 교체 / `unequip` 해제 · `totalAtk`·`totalDef`·`visuals` 동기 + `SYNC_STATS_AND_VISUALS` 이벤트
2. `ai_mount_old_warhorse_v1` — `scout_captain` 격파 해금 `old_warhorse` · 소환/탑승/하차/마을 진입 자동 하차 FSM · 탑승 시 속도 ×1.65
3. `ai_act1_sound_director_v1` — 7곳 필드(`village_day`·`village_night`·`hunting_field`·`dungeon_wolf_den`·`dungeon_ore_vein`·`dungeon_crypt`·`boss_arena`) BGM 크로스페이드(1200ms) · SFX 쿨다운(기본 120ms)/음소거 FSM
4. `ai_mob_leash_respawn_v1` — 어그로 반경 8.5 · 동시 추격 상한 3 · 안전지대 플래그 시 `SAFE_ZONE_LEASH_RETURN` · 리스폰 지연 시드 18~25초(포함) + 팝인 가드 14m
5. `ai_town_portal_return_v1` — 사냥터/던전→마을 복귀 포탈 3초 채널링(피격 취소) · 30초 쿨다운 · 복귀 좌표 `(0, 0)` `village_square`

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `index.html` · `medieval-guild/src/act1/*` · 기존 파일 0줄 수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch7_v1/` · zip 내부 경로(`medieval-guild/modules/…`, `medieval-guild/qa/…`)는 Batch 1~6 과 같은 격리 폴더 아래로 그대로 옮겨 담았고(10파일 **바이트 동일 무수정**), QA의 상대 import(`../modules/ai_*.js`)는 수정 없이 동작합니다.
- 하네스용으로 추가한 파일은 `package.json`(`{"type":"module"}` — 이 폴더 한정)과 이 `README.md` 2개뿐(신규 12파일).

## 파일 (10 + 2)
| zip 내부 경로 | 이 폴더 | 크기 | sha256 (앞 16) |
|---|---|---|---|
| `medieval-guild/modules/ai_equip_auto_slot_v1.js` | `modules/ai_equip_auto_slot_v1.js` | 5,959 B | `ff10ef77be197362` |
| `medieval-guild/modules/ai_mount_old_warhorse_v1.js` | `modules/ai_mount_old_warhorse_v1.js` | 3,736 B | `265fd6a74fa18d39` |
| `medieval-guild/modules/ai_act1_sound_director_v1.js` | `modules/ai_act1_sound_director_v1.js` | 4,417 B | `859e33b705bbee0f` |
| `medieval-guild/modules/ai_mob_leash_respawn_v1.js` | `modules/ai_mob_leash_respawn_v1.js` | 4,153 B | `cb3f6d54a50ce396` |
| `medieval-guild/modules/ai_town_portal_return_v1.js` | `modules/ai_town_portal_return_v1.js` | 3,745 B | `ad3cb5b8e0760a4e` |
| `medieval-guild/qa/test_ai_equip_auto_slot_v1.mjs` | `qa/test_ai_equip_auto_slot_v1.mjs` | 1,560 B | `7eec922200882629` |
| `medieval-guild/qa/test_ai_mount_old_warhorse_v1.mjs` | `qa/test_ai_mount_old_warhorse_v1.mjs` | 1,434 B | `38f46e82e3c547ac` |
| `medieval-guild/qa/test_ai_act1_sound_director_v1.mjs` | `qa/test_ai_act1_sound_director_v1.mjs` | 1,573 B | `e91093964e6f3664` |
| `medieval-guild/qa/test_ai_mob_leash_respawn_v1.mjs` | `qa/test_ai_mob_leash_respawn_v1.mjs` | 1,468 B | `f4902dc35e8bf302` |
| `medieval-guild/qa/test_ai_town_portal_return_v1.mjs` | `qa/test_ai_town_portal_return_v1.mjs` | 1,506 B | `080a31841bc30c36` |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/batch7_v1/qa/test_ai_equip_auto_slot_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_equip_auto_slot_v1.mjs` (천옷 시작·빈 슬롯 자동·가방 보관·교체 / getter·Proxy fail-closed) | **2/2 PASS** |
| `test_ai_mount_old_warhorse_v1.mjs` (정찰대장 해금·마을 밖 소환/탑승·마을 진입 자동 하차 / fail-closed) | **2/2 PASS** |
| `test_ai_act1_sound_director_v1.mjs` (7필드 크로스페이드·SFX 쿨다운·음소거 / fail-closed) | **2/2 PASS** |
| `test_ai_mob_leash_respawn_v1.mjs` (어그로·동시 추격 3·안전지대·18~25초·팝인 가드 / fail-closed) | **2/2 PASS** |
| `test_ai_town_portal_return_v1.mjs` (피격 취소·3초 전송·30초 쿨다운 / fail-closed) | **2/2 PASS** |
| 합계 | **10/10 PASS** |

- `node --check` 모듈 5 + QA 5 전부 OK.
- 정적 안전 스캔(모듈 5파일): `eval`·`Function`·`exec`/`child_process`·`require`·`import` 0 · `fetch`/XHR/WebSocket/외부 URL 0 · `document`/`window`/`globalThis`/`process`/`navigator`/`localStorage` 0 · 타이머 0 · `Math.random` 0 · `Date`/`performance` 0 · `URL`/`console`/`node:` 0 · `innerHTML` 0 · `__proto__` 0 (`Object.prototype.hasOwnProperty.call` 2곳만 — 프로토타입 키 거부용 안전 관용구). QA 5파일은 `node:test`·`node:assert/strict`·상대 import·`Object.defineProperty`(getter 반례)만 사용.
- 입력은 getter 실행 0회로 fail-closed(`getOwnPropertyDescriptor`), 상속 속성 무시, 출력 `deepFreeze`.
- **독립 반례·경계·계약 프로브 1,469/1,469 PASS** (원본 미수정, 별도 스크립트 — 커밋 안 함 · 반례 35건 재현 포함):
  - 공통: 5모듈 `MODULE_ID`=파일 stem · `VERSION 1.0.0` · default export 없음 · 출력 deepFreeze · getter 호출 0회 fail-closed · 던지는/revoked Proxy no-throw fail-closed · 상속 속성 무시 · 입력 불변.
  - **equip**: 천옷 시작 상태(6슬롯 중 armor만 채움·`defBonus 2`) · 유품 무기 자동 장착(`totalAtk 18`) · 찬 armor → 가방 · `swap_from_bag` 교체/빈 슬롯 장착 · `unequip`/`SLOT_ALREADY_EMPTY`/`UNKNOWN_SLOT`(프로토타입 키 포함) · 기본값 정규화·여분 속성 제거·`1e100`/`-0` 통과 · 잘못된 item 16종·index 7종 거부 · getter 4필드 fail-closed.
  - **mount**: 잠금·오보스 거부 · 해금·중복 해금 `ALREADY_UNLOCKED` · 마을 안 `CANNOT_SUMMON_IN_VILLAGE` · 소환 전 `NOT_SUMMONED` · 탑승 속도 1.65 · 하차 1.0 · 마을 진입 `AUTO_DISMOUNT_VILLAGE`·소환 해제 · 비탑승 마을 진입 이벤트만 · getter 3필드 fail-closed.
  - **sound**: 필드 7키·초기 `village_day`/`bgm_village_day` · 같은 필드 재진입 crossfade 0·이벤트 0 · 미지 필드/프로토타입 키/대소문자 거부 · SFX 쿨다운 경계(1099/1150ms·기본 120ms 경계 1119/1120) · SFX별 독립 쿨다운 · 시간 파라미터 7종·sfxId 3종 거부 · 음소거 on/off·억제 시각 불변·해제 후 재생 · muted 타입 3종 거부 · getter 6필드 fail-closed.
  - **mob**: 어그로 상수 4종 · 거리/추격 수/상한 11종 검증 거부 · 경계 8.5(허용)/8.5001(밖) · 상한 도달·maxChasers 1/2/3 · 안전지대 최우선·거리>상한 순서 · `inVillageSafeZone`는 `=== true`만 · 시드 1000개 전부 18~25 정수·전 값(8값) 출현·결정적/음수 abs/문자열 숫자/NaN/Infinity/`2^53` · 리스폰 경계(elapsed req−0.001/req, dist 13.999/14) · 타이머 우선 · getter 7필드 fail-closed.
  - **portal**: 상수 3초/30초/(0,0) `village_square` · 마을 안 시작 거부 · 채널링 중 재시작 거부 · 피격 취소·비채널링 피격 거부 · 2.999/3.000 경계 전송 · 1/60초×180프레임 = 정확히 180번째에 전송 · 0.01초×300 · 쿨다운 29.999→0.001→0 경계 · 마을 판정이 쿨다운보다 우선 · dt 5종 거부 · getter 3필드 fail-closed.

## 본편(main `db9970e`) 대조 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
> 원본 무수정 원칙에 따라 이 PR에선 고치지 않은 **관찰·반례 기록**입니다(35건 중 본편 관련 주요 항목).

1. **`ai_equip_auto_slot_v1`** — 확정 규칙 3개(천옷 1벌만 초기 장비 · 유품 수령 시 무기 슬롯 추가 · 빈 슬롯 자동 장착 / 찬 슬롯 가방)와 **의도는 일치** ✓ (기동 시 `armor=cloth_tunic` 하나만 채움, 나머지 5슬롯 `null`, 유품 `weapon` 획득 → 자동 장착, 찬 슬롯은 `STORED_IN_BAG`).
   - **⚠️ 슬롯 ID 계약 불일치**: main `SLOT_DEFS`(`act1_combat.js` 2651행~)·`SLOT_IDS`(`act1_item_icons_hd.js` 2186행)는 **11슬롯** `helm·cape·armor·gloves·boots·weapon·offhand·belt·amulet·ring1·ring2`. 모듈 `EQUIP_SLOTS`는 **6키** `armor·cloak·weapon·shield·helm·accessory` — 정확히 일치 3, main `SLOT_ALIASES`(cloak→cape, shield→offhand) 경유 2, **대응 없음 `accessory`**(main은 amulet/ring1/ring2), 모듈이 다룰 수 없는 main 슬롯 6종(gloves·boots·belt·amulet·ring1·ring2).
   - **⚠️ 아이템·외형 ID 미대응**: main `ICON_CATALOG`에 `cloth_tunic`/`armor_cloth_tunic` 없음(main 천옷은 `act1_hero_mixamo.js` 절차 파츠 26개), 유품 ID는 4직업 `heirloom_rusty_sword`·`heirloom_oak_staff`·`heirloom_tooth_daggers`·`heirloom_hunt_bow` — 모듈 QA의 `fathers_heirloom`은 main에 없는 임시 ID. `defBonus 2`·`totalDef`·`visuals` 장비 스탯 계약도 main에 없음(main은 유품 `TIER_ATK`만).
   - **관찰 — main UI 미배선**: main `act1_combat.js` `renderSlots()`(2695행)는 `filled = d.id === 'weapon' && S.heirloom` — 천옷 `armor` 슬롯은 아직 비어 보임(MUSE 정합 작업 대기).
   - **⚠️ state fail-closed 아님**(Batch 6 DOT 지적과 같은 패턴): `state.equipped`/`state.bag`를 own-descriptor 검증 없이 직접 읽어 getter 예외·`bag:null` TypeError가 step 밖으로 전파 · 위조 스냅샷(`atkBonus 999999`) 그대로 합산 · 위조 가방 아이템 `slot:"bogus"`가 `equipped.bogus`로 신설.
2. **`ai_mount_old_warhorse_v1`** — `scout_captain`·`old_warhorse` ID가 main `act1_east_field_darkengine.js` `ZONES.watchtower.boss.id`·`notifyBossDefeated() → unlockId:'old_warhorse'`와 일치 ✓
   - **⚠️ main에 탑승 시스템 없음**: 보스 격파 훅(말 좌표 x≈120.6, z≈2.7)만 있고 말은 망루 옆 고정 연출(머리·꼬리 미세 흔들림). 소환·탑승·하차·`MOUNT_SPEED_MULT 1.65`의 근거 상수가 main에 없음(직업 기본 speed 4.55/4.35/5.35/4.95). 동쪽 사냥터는 아직 `act1.html` 미배선(`east-field-preview.html`).
   - **관찰 — 중복 가드 없음**: 소환된 상태 `summon` 재호출·탑승 상태 `mount` 재호출 모두 `ok:true` + 이벤트 중복 발행.
   - **⚠️ `inVillage` 타입 미검증**: `=== true`만 마을로 보고 그 외(문자열 `'true'`, `1`)는 "마을 밖"으로 해석 → 마을 안에서도 소환 통과.
   - **⚠️ state fail-closed 아님**: `state.unlocked` getter 예외 전파 · 위조 스냅샷(`mountId:'evil_horse'`) 그대로 응답에 반영.
3. **`ai_act1_sound_director_v1`** — 7곳 필드 BGM·SFX·음소거 주제는 main `act1_audio.js`(PR #786)와 같지만 **계약이 전부 다름**:
   - **⚠️ 필드/트랙 ID 0/7 일치**: main `TRACKS` `village·village-night·field·dungeon1·dungeon2·dungeon3·boss` vs 모듈 `village_day·village_night·hunting_field·dungeon_wolf_den·dungeon_ore_vein·dungeon_crypt·boss_arena`(`bgm_*` ID) — 대응표 없음.
   - **⚠️ 크로스페이드 1200ms vs main 1.4초(1400ms)** · main엔 SFX 쿨다운 개념 없음(호출마다 카운트).
   - **⚠️ 여관 BGM 누락**: 1막 BGM 8곡 확정(`bgm-act1-inn.mp3` 여관 실내 추가) 중 여관 트랙이 모듈 필드 7곳에 없음 · main SFX 14종(swing·hit·heavy·skill·guard·dodge·drop·pickup·levelup·portal·hurt·door·forge·ui)과 모듈 `sfxId` 문자열 allow-list 없음(임의 문자열 통과).
   - **⚠️ 반례 — `sfxId:'__proto__'`**: `sfxLastPlayedMs` 일반 객체에 소유 속성으로 기록되지 않아(프로토타입 setter 무시) **쿨다운이 영구히 우회**됨(1ms 간격 3연속 `SFX_PLAY`).
   - **⚠️ state fail-closed 아님**: `state.activeBgm` getter 예외 전파 · 위조 스냅샷(`activeBgm:'bgm_fake'`) 수용.
4. **`ai_mob_leash_respawn_v1`** — 동시 추격 상한 3은 main `ACT1.AGGRO.maxChasers 3`과 일치 ✓ · 안전지대 시 추격 금지·리스폰 18~25초 문구는 배정서와 맞음.
   - **⚠️ 리쉬 거리 규칙이 없음(이름과 불일치)**: `distanceFromSpawn`/`leashDist`/`maxLeash`를 넣어도 무시하고 `CHASE_ALLOWED` — main은 스폰 기준 `leashDist 11m × leashMul`(dog 1.0·slime 0.9·bandit 1.15), 동쪽 사냥터는 `maxLeash 26m` + `VILLAGE_SAFE_X 5.0` 선 경계. 모듈의 "리쉬 복귀"는 안전지대 불리언 플래그 하나뿐.
   - **⚠️ 어그로 8.5는 #786 이전 값**: main 현행 들개 **5.2**·슬라임 **4.2**·도적 **6.2**(`act1_config.js` 153~169행). 거리 6.0이면 모듈은 추격 허용·main 들개/슬라임은 반경 밖. 모듈은 타입별 배율 없음.
   - **⚠️ 안전지대 판정 없음(플래그만)**: main 마을은 `VILLAGE_SAFE_ZONE`(목책 타원 rx 19.5·rz 18.5 + 문 4곳 통로 2.6m, `contains(x,z,r)` · `act1_hometown_darkengine.js` 239행~), 동쪽 사냥터는 `isVillageSafeZone(x,z)`(x<5.0 · `VILLAGE_SAFE_X` 337행) — 좌표→판정을 호스트가 해 넣어야 함.
   - **⚠️ 리스폰 범위 18~25(포함) vs main 18~24**: main `SPAWN_DELAY_MIN 18.0 + SPAWN_DELAY_VAR 6.0` → [18,24). 모듈은 `seed 0 → 25초`. 배정서 문구("18~25초")와 main 구현이 1초 다름 — 기준 확정 필요.
   - **⚠️ 팝인 가드 14.0m vs main 5.0m**: main `RESPAWN_GUARD_RADIUS 5.0`(`act1_combat.js` 75행) — main은 6m 거리에서 바로 리스폰하지만 모듈은 `DEFERRED_POPIN_GUARD`. `maxChasers` 허용 범위 1~3(배정서 "2~3"보다 1까지 허용).
   - `seededRespawnDelay`는 `Infinity→18`, `NaN`/비숫자 문자열→seed 0과 동일(예외 없음).
5. **`ai_town_portal_return_v1`** — 3초 채널링·30초 쿨다운·피격 취소 FSM 자체는 QA대로 동작 ✓ (`1/60초×180` 정확히 3.0초 · `2.999/3.000` 경계 정상).
   - **⚠️ main 복귀 포탈과 다른 계약**: main 동쪽 사냥터 포탈은 `archive/v93-legacy/src/town_portal_return.js`(`act1_east_field_darkengine.js` `PORTAL` 169행 · `notifyBossDefeated` 4009행) — **보스 격파 후 열림** · 반경 `1.5m` walk-in · `180초` 지속 · **채널링·쿨다운 없음** · `onReturnToVillage` 콜백(preview는 toast만). main에 채널/쿨다운 상수 0건, 마을 복귀 실좌표 배선 없음.
   - **⚠️ 복귀 좌표 미정합**: `VILLAGE_RETURN_SPAWN (0, 0)` vs main 광장 중심 `WORLD.plaza (0, 0.5)`(0.5m 차) · 광장 스폰 `SPAWNS.squareCenter (0, 4.2)`(4.2m 차). `zoneId 'village_square'`는 main zone 문자열에 없음(본편 zone `cabin·homestead·chiefHouse·chief·village·east·north`, audio zone `cabin·chief·village·field·dungeon1~3·boss`).
   - **⚠️ zone allow-list 없음(fail-open)**: `'village_square'` 정확히 일치할 때만 `ALREADY_IN_VILLAGE` — `currentZone` 미전달·`'village'`·`'cabin'`·`'Village_Square'`·빈 문자열·`123` 모두 채널 시작 통과. 초기/예시 zone `hunting_field`·`dungeon_crypt`도 main ID(던전 `wolf_den·ore_vein·forgotten_crypt`, 사냥터 3구역 `meadow·pinehill·watchtower`)와 불일치.
   - **관찰 — 큰 dt**: `tick dt 1000` 한 번이면 채널 완료와 함께 남은 시간이 버려져 쿨다운이 30.0 그대로. 위조 스냅샷은 `returnSpawn` 상수 덮어쓰기 외엔 통과 · `state.channeling` getter 예외 전파.
