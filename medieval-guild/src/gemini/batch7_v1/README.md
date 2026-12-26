# GEMINI Batch 7 5종 묶음 v1.2.0(장비)·v1.1.0(그 외) — 장비 자동 슬롯·낡은 군마·사운드 디렉터·몹 리쉬/리스폰·마을 복귀 포탈 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-0923`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_batch7_v1.zip` (11,535 bytes · 10파일 · sha256 `6242bbded012b0e92128d5f7a9077186d940e8354e6030457ad1564908719ec8`, `zipfile.testzip()` None)
- 수신: 2026-12-26 09:23 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-0923/received/0-darksalt_gemini_batch7_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8079914529` (2026-12-26 오전 · 박지훈 님 승인)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `db9970e` (PR #789 `choco/hair-color-match` 머지 커밋 · 2026-12-26 09:39 KST)
- 직전 묶음: Draft PR #761 · #763 · #766 · #774 · #780 · #783 (`choco/gemini-batch6-v1`)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR**
- **v1.1.0 (2026-12-26)**: 닷 반례(PR #1 `8080695972` + 장비 슬롯 `8080794332`) 보완으로
  모듈 5 + QA 5를 수정했다. 원본 zip 바이트 동일이 아니며, 아래 계약이 현행이다.

## 묶음 구성 (모듈 5 + QA 5)
1. `ai_equip_auto_slot_v1` v1.2.0 — 본편 12장비(`helm·cloak·armor·pants·gloves·boots·weapon·offhand·belt·amulet·ring1·ring2`) + 물약 2(`potion_hp·potion_mp`), #749와 `SHARED_EQUIP_SPEC` 단일 공유 · 초기 상의·바지·신발 3종 · **자칭 `item_acquire` receipt는 권위 없음: 카탈로그/host 발급·소비 원장 연결 전 acquire 전부 `UNVERIFIED_CATALOG_HOST_LEDGER` 차단(`verified=false`), made-up 아이템 ok 불가** · 초기 3종 `swap_from_bag`/`unequip` · `totalAtk`·`totalDef`·`visuals` 동기
2. `ai_mount_old_warhorse_v1` — `scout_captain` 격파 receipt 해금 `old_warhorse` · 소환/탑승/하차/마을 진입 자동 하차 FSM · 탑승 시 속도 ×1.65
3. `ai_act1_sound_director_v1` — 7곳 필드(`village_day`·`village_night`·`hunting_field`·`dungeon_wolf_den`·`dungeon_ore_vein`·`dungeon_crypt`·`boss_arena`) BGM 크로스페이드(1200ms) · SFX allow-list 14종 쿨다운 120ms 고정/음소거 FSM
4. `ai_mob_leash_respawn_v1` — 어그로 반경 8.5 · 동시 추격 상한 3 · 안전지대 정본 입력 필수 · 리쉬 거리 복귀 · 리스폰 지연 시드 18~25초(포함) + 팝인 가드 14m
5. `ai_town_portal_return_v1` — 사냥터/던전→마을 복귀 포탈 3초 채널링(피격 취소) · 30초 쿨다운 · 복귀 좌표 `(0, 0)` `village_square`

## v1.1.0 공통 계약 (닷 반례 보완)
- **state descriptor/범위 검증**: 다섯 모듈 모두 state/input/receipt를 descriptor
  snapshot으로만 읽는다. getter/setter, 던지는/revoked Proxy, 여분/누락 필드,
  비plain 객체, 범위 밖 수치, 일관성 불변식 위반(위조 state)은 예외 전파 없이
  `{ok:false}`로 fail-closed. 출력은 동결(freeze)된다.
- **host receipt**: 권한 있는 전이는 호스트 receipt 필수. receipt는
  `{id, kind, serial, ...바인딩 값}` 형태이고 바인딩 값이 입력/아이템과 정확히
  일치해야 하며, state가 있는 모듈은 `serial` 단조 증가만 허용한다(재사용/역행
  거부). 실패한 액션은 receipt/serial을 소모하지 않는다. 저장/복원 시 호스트는
  `validate*State`로 state를 검증해야 한다.
- **장비**: 아이템 UID 필수, 같은 UID 복제 거부, 스탯 정수 상한(atk/def 각
  0..1000)으로 `atkBonus=99999999` 거부, acquire receipt가 UID/아이템/스탯과
  바인딩. `accessory` 무조건 순차 장착 금지 — 목걸이는 `amulet`, 반지는
  `ring1→ring2` 호환 슬롯만, 도구/방패는 `offhand`, 망토는 `cape`, 물약은
  `potion1→potion2`. 임의 슬롯 신설 금지. 천옷/유품 각 1개만, 유품(정본 4종)은
  무기 종류만. `bag:null` 등 위조 state 거부(아이템 수 = 1 + 소모 receipt 수,
  totals/visuals 재계산 일치 불변식).
- **군마**: `bossId` 문자열만으로 해금 불가 — `boss_defeated` receipt
  (`bossId:'scout_captain'`, `zoneId:'watchtower'`) 필수. `inVillage`는 strict
  boolean + zone allow-list 일치(`'true'` 거부). 중복 소환/탑승 거부, 마을 진입
  자동 하차 + 소환 해제.
- **사운드**: SFX 키 allow-list(main 14종)로 `__proto__` 등 프로토타입 키 차단,
  쿨다운 120ms 고정, `nowMs` 시간 단조성, 감독(`audio_director_host`) receipt
  권위. 음소거 중 필드 진입은 `BGM_CROSSFADE`를 내지 않고 mute 유지
  (`BGM_SUPPRESSED_MUTED`), 해제 시 `BGM_RESUME`. **실제 음원은 미검증**
  (`AUDIO_ASSETS_VERIFIED=false`, 이벤트는 재생 의도일 뿐 실제 출력 아님).
- **어그로**: `inVillageSafeZone` 누락/비boolean이면 `allowChase` 없이 거부
  (fail-closed). `seed.valueOf` 등 코어션 예외 전파 없음(seed는 0..2^31-1 안전
  정수만, 무효 시 `seededRespawnDelay`는 `null`). cap/리스폰은 직렬 host receipt
  바인딩 검증. 상태 없는 판정 함수라 같은 receipt 재제출은 같은 판정만 돌려주며
  serial 단조성 보장은 호스트 책임이다.
- **포탈**: zone allow-list(미지 zone 시작 거부), 채널 시작·피격·쿨다운 tick 전부
  receipt 바인딩, `dt`는 `0<dt<=1`초, 정본 복귀 좌표, 위조 channeling/elapsed
  state 거부.

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `index.html` · `medieval-guild/src/act1/*` · 기존 파일 0줄 수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch7_v1/` · 하네스용 `package.json`(`{"type":"module"}` — 이 폴더 한정)과 이 `README.md` 포함 신규 12파일.

## 파일 (10 + 2) — v1.1.0
| 이 폴더 | 크기 | sha256 (앞 16) |
|---|---|---|
| `modules/ai_equip_auto_slot_v1.js` | 22,091 B | `a20e84a9255d3569` |
| `modules/ai_mount_old_warhorse_v1.js` | 13,624 B | `4bfd4c8e98c27199` |
| `modules/ai_act1_sound_director_v1.js` | 13,420 B | `f2b251cbad0d7592` |
| `modules/ai_mob_leash_respawn_v1.js` | 11,153 B | `717bb69bb351d276` |
| `modules/ai_town_portal_return_v1.js` | 13,886 B | `dc61f2f9f038be73` |
| `qa/test_ai_equip_auto_slot_v1.mjs` | 6,876 B | `b0bc1f5cf43300f0` |
| `qa/test_ai_mount_old_warhorse_v1.mjs` | 5,938 B | `75aec865d059a8d7` |
| `qa/test_ai_act1_sound_director_v1.mjs` | 5,930 B | `a5e3568d5ee57c7f` |
| `qa/test_ai_mob_leash_respawn_v1.mjs` | 5,119 B | `a5a247e3031e8ca4` |
| `qa/test_ai_town_portal_return_v1.mjs` | 5,609 B | `8dd1c1c2616682e1` |

## QA 실행 · 결과 (Node v24.22.1)
```bash
node medieval-guild/src/gemini/batch7_v1/qa/test_ai_equip_auto_slot_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_equip_auto_slot_v1.mjs` (12+2·초기 상의/바지/신발·자칭 receipt made-up 차단 unverified·위조 state·getter/Proxy/revoked) | **6/6 PASS** |
| `test_ai_mount_old_warhorse_v1.mjs` (격파 receipt 해금·strict inVillage·자동 하차·중복 거부·위조 state·fail-closed) | **4/4 PASS** |
| `test_ai_act1_sound_director_v1.mjs` (7필드·SFX allow-list/`__proto__` 차단·mute 유지·시간 단조성·감독 receipt·fail-closed) | **6/6 PASS** |
| `test_ai_mob_leash_respawn_v1.mjs` (안전지대 필수·리쉬·cap/리스폰 직렬 receipt·seed strict·fail-closed) | **5/5 PASS** |
| `test_ai_town_portal_return_v1.mjs` (zone allow-list·피격/쿨다운 receipt·위조 channeling 거부·fail-closed) | **4/4 PASS** |
| 합계 | **25/25 PASS** |

- `node --check` 모듈 5 + QA 5 전부 OK.
- 정적 안전 스캔(모듈 5파일): `import` 0 · `require`/`fetch`/XHR/WebSocket 0 ·
  `document`/`window`/`globalThis`/`localStorage` 0 · 타이머 0 · `Math.random` 0 ·
  `Date`/`performance` 0 · `console`/`innerHTML` 0. (`evaluate*` 함수명의 `eval`
  부분 문자열 외 실행 계열 0.)

## 미검증 (배선 전 정렬 후보)
- **본편 배선 0**: 어느 화면에서도 import되지 않으며 CHOCO 본편 파일은 수정하지 않았다.
- **실기기 미검증**: iPhone Safari 등 실기기 동작을 확인하지 않았다.
- **실음원 미검증**: 사운드 모듈 이벤트는 의도(intent)이며 실제 음원 파일·재생
  품질·main `act1_audio.js` 트랙 ID(여관 BGM 포함 8곡)와의 대응표는 미정합이다.
- 장비 아이템/외형 ID 카탈로그(`cloth_tunic` 등)와 main `ICON_CATALOG` 대조,
  천옷 `armor` 슬롯 UI 표시, 군마 소환/탑승 본편 시스템(현재 main은 보스 격파 훅과
  고정 연출만), 어그로 타입별 반경(5.2/4.2/6.2)·리스폰 범위(18~24)·팝인 가드
  (5.0m)와의 수치 정합, 포탈 main 계약(보스 격파 후 walk-in·채널링 없음)과
  복귀 좌표(광장 중심/스폰) 정합은 배선 시 확정 필요.
- host receipt의 실제 발급·서명·저장 무결성은 호스트 책임이며 이 모듈들은
  receipt 형태·바인딩·serial 단조성만 검증한다.
