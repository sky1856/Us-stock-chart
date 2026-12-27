# GEMINI Batch 11 (`batch11_v1`) — 독립 검증 기록 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-27-1508`)로 수신한 제미나이(`@SSONG-HA`) 완성본
  `gemini_batch11_v1.zip` (24,379 bytes · 7파일 · sha256 `ec50522aa48bb016296d91367c832fef69f0386be3d65c835f0591c843edc782` · `zipfile.testzip()` None)
- 수신: 2026-12-27 15:08 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-27-1508/received/0-gemini_batch11_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8113388963` (2026-12-27 15:00 KST · 박지훈 님 승인)
- 검증·Draft 등록: 2026-12-27 · base `main` `a60a5a8a6bc9ef6b0876b646d3de0724081f76f5` (PR #860 `choco/batch20-sf3d` 머지 커밋 — 그 위 #858 Batch 19·#859 Batch 21 은 모두 `.glb` 자산 추가뿐 코드 변경 0이라 대조 기준 코드는 `84cfa850` 시점과 동일)
- 직전 묶음: Draft PR #829(#837 · #839) 등 제미나이 Batch 1~10 전부 Draft · 미머지
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** — 제미나이 원본 파일은 1바이트도 수정하지 않았습니다.

## 묶음 구성 (zip 7파일 = 모듈 5 + QA 1 + README 1)
1. `wild_horse_taming_v1.js` — 무안장 야생마 길들이기 & 가죽 안장/기사 안장/마갑 분리 장착 상태 머신 (시드 기반 결정론적 난수)
2. `bowstring_fx_policy_v1.js` — 활시위 8단계 등급 발광/불꽃 쉐이더 정책표 + `setDraw(0..1)` 곡선 계산기
3. `detail_prop_interaction_v1.js` — 여관·오두막·던전 디테일 소품 10종 상호작용 & 연출 원장 (한국어 툴팁·1회성/거리/생존 가드)
4. `combat_speed_balance_v1.js` — 이동·공격 속도 통합 밸런스 계산기
5. `aggro_leash_director_v1.js` — 선공/비선공 & 몰림 방지 AI 디렉터
6. `qa/test_batch11.mjs` — 원본 QA (6 tests)
7. `README.md` — 제미나이 원본 문서 (무수정)

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `act1_combat.js` · `act1_hud_v3.*` · `assets/*` · `src/act2/*` · 기존 파일 **0줄 수정**, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch11_v1/` (신규 파일만). `qa/isolation_check.sh origin/main` → ✅ 격리 OK.
- zip 은 루트 평면 배치(`qa/test_batch11.mjs` + 모듈 5 + `README.md`)이므로 **zip 구조 그대로** 옮겼습니다(상대 import `../…_v1.js` 가 그대로 성립).
- **zip 7파일은 바이트 동일**(sha256 대조 완료).
- 하네스 보완으로 추가한 파일 2개(원본 아님):
  - `package.json` = `{"type": "module"}` — **zip 에 누락돼 있었음**(Batch 9·10 zip 은 루트 동봉). 저장소 어디에도 package.json 이 없어 Node v20 이 `.js` 를 CommonJS 로 판정 → 이 파일 없이는 QA 실행 불가.
  - `VERIFICATION.md` — 이 문서.

## 파일 (zip 7 + 하네스 2)
| 파일 | 크기 | sha256 앞 16 | 비고 |
|---|---|---|---|
| `wild_horse_taming_v1.js` | 18,884 B | `d112a823323bdf84` | zip 과 바이트 동일 |
| `aggro_leash_director_v1.js` | 11,939 B | `c538f9e60a3449d9` | zip 과 바이트 동일 |
| `detail_prop_interaction_v1.js` | 11,799 B | `0780f25059934373` | zip 과 바이트 동일 |
| `combat_speed_balance_v1.js` | 10,468 B | `e5909bb5ed86534f` | zip 과 바이트 동일 |
| `bowstring_fx_policy_v1.js` | 8,695 B | `7605a09c83c13031` | zip 과 바이트 동일 |
| `README.md` | 2,550 B | `c05cfb2229d5516a` | 제미나이 원본 문서 · 바이트 동일 |
| `qa/test_batch11.mjs` | 13,301 B | `cd8baab0fd83d186` | 원본 QA · 바이트 동일(무수정) |
| `package.json` | 19 B | — | 하네스 추가 (`{"type":"module"}`) |
| `VERIFICATION.md` | — | — | 이 문서 |

## QA 실행 · 결과 (Node v20.18.1 · `/workspace/work/tools/node20/bin/node`)
```bash
# zip 배치 그대로 (package.json 없음 · 무수정)
node --test qa/test_batch11.mjs                                   # → FAIL (CJS 판정 · SyntaxError: Named export not found)
node --experimental-default-type=module --test qa/test_batch11.mjs  # → 6/6 PASS
# 이 격리 폴더 배치
node --test medieval-guild/src/gemini/batch11_v1/qa/test_batch11.mjs # → 6/6 PASS
```
| QA | 결과 |
|---|---|
| 원본 QA — zip 배치 무수정 · `node --test` | ❌ 0/1 (zip 에 package.json 이 없어 `.js` 가 CJS 로 로드됨 · `ERR_TEST_FAILURE`) |
| 원본 QA — zip 배치 무수정 · `--experimental-default-type=module` | **6/6 PASS** |
| 격리 폴더 배치 QA(하네스 `package.json` 포함) | **6/6 PASS** |
| ESM 문법 검사 (`node --input-type=module --check` ×6파일) | 6/6 OK |
| 독립 반례·경계·정본 대조 프로브 (`work/batch11_verify/probe.mjs` · 원본 미수정 · 커밋 안 함) | **1,484/1,484 PASS** · 관찰 **29건** |

- 원본 QA 6 tests: 말 길들이기 전체 생애주기·속도 캡 / own getter·배열 요소 getter·Proxy·야생 마갑 위조 차단 / 활시위 8등급 정책·`setDraw`·이중 오라·저사양 가드 / 소품 툴팁·1회성·단서 원장·거리/생존·getter / 이동·공격 속도 캡·동결 하한·버프 만료 / 어그로 비선공·상한·리쉬·시차·안전지대.
- 정적 안전 검사(모듈 5파일 · 주석/문자열 제외 코드 기준): `eval`·`Function`·`require`·`import`·`fetch`·XHR/WebSocket/URL·`Math.random`·`document`/`window`/`globalThis`/`process`/`navigator`/`localStorage`·타이머·`Date`/`performance`/`console`·`node:`·`innerHTML`·`__proto__`·`new Proxy`/`Reflect`·`child_process`·`Buffer`·`this`·`export default` **전부 0**. `Symbol` 은 배열 own `Symbol.iterator` 검사 1곳씩만 사용(배열 iterator 주입 차단 목적). export 상수·배열·중첩 객체 전부 freeze.

## 독립 프로브 요약 (`work/batch11_verify/probe.mjs` · 1,484/1,484 PASS · 관찰 29)
- **common (313)**: 5모듈 `MODULE_VERSION 1.0.0`·default export 없음·export 상수 deepFreeze·함수명 고유·정적 순수성·프로토타입 오염 0.
- **wild_horse (385)**: 생성 3아키타입·초기 상태·경계(seed 0/0xffffffff · timeMs 0/MAX · horseUid 128) · state 17필드 missing/getter(0호출)·getter 0회 실행·Proxy 2트랩(`INVALID_INPUT`/`PROXY_OR_TRAP_ERROR`)·consumedTxIds(sparse/iterator/dup/2048 경계) · approach/calm/attempt_tame(roll·threshold 공식 재현 — 시드 동일 재현)·register_stable·equip/unequip 4종 교체 반환·tx 중복/시간 역행/원장 2048/리비전 MAX/실패 시 tx 미소비 · 속도(아키타입·4택 조합·질주 캡 210·armor/stamina).
- **bow (167)**: 8등급 정책표·`getBowstringPolicy` 방어복사·오류 9종·`draw` 0/1 경계·`qualityTier`·`elapsedSec` 1e6 경계·tension/pull 곡선(0.25/0.5/1)·비발광 4등급 영값·세트·전설·유니크·신화 glow/nockLight/flicker(±0.08)/ember/perfGuard 경계(0.46↔0.47)·`pow(draw,1.35)`·`setDraw` opts getter 0호출·비강제변환·50회 결정성.
- **detail_prop (243)**: 카탈로그 10종(장면·타입·반복·effect 10종 전수)·툴팁·상위 3배열 6필드 missing/getter/sparse/요소 getter/iterator/dup/256·2048 경계·거리 3.5 경계·actorAlive·1회성/반복성·clue 중복 방지·tx 중복/2048/실패 시 미소비/리비전 MAX·원본 불변·50회 결정성.
- **combat_speed (198)**: 상수 정본 대조·무기 8종 기본 쿨타임 전수·gloves/boots 경계(4/20·0/22·3.9 거부)·nowMs·modifier 32개 상한/목록·만료 경계(`>` vs `<=`)·pct −95/100 경계·32×±100% 오버플로 클램프·탑승 175/210/동결/보너스 무시·공격 122%/165 캡/60%/35 하한·cd 4자리·aps·도보 135 캡·floor 25·50회 결정성.
- **aggro (178)**: 상수/caps/프로필 7종·입력 6필드 getter·enemies 64/65 경계·12필드 검증·아키타입별 인식 경계 5종·리쉬 12/13/14 경계·dead/leash 우선순위·field 2/boss 3/dungeon 3/dungeon_hard 4 상한·보스 우선 정렬·동률 entityId 정렬·시드 스태거 공식 재현·3마리 누적(>700ms)·안전지대 즉시 해제·원본 불변·50회 결정성.

## 관찰 · 보완 포인트 (⚠️ = 정본/과제 수치와 불일치 · 원본 미수정 · `@MUSE` 보완 인계)

### 과제 지정 정본 수치 대조
| 항목 | 정본 | 모듈 | 판정 |
|---|---|---|---|
| 도보 기본 | 4.20 m/s (100%) | `BASE_WALK_MPS 4.20` | ✅ |
| 도보 상한 | 135% (5.67 m/s) | `WALK_SPEED_CAP_PCT 135` · 5.67 | ✅ |
| 군마/질주 캡 | 175% (7.35) / 210% (8.82) | `WARHORSE_BASE_PCT 175` · `MOUNT_SPRINT_CAP_PCT 210` · 7.35/8.82 | ⚠️ 상수는 일치하나 계산식·변형은 SP-04 참조 |
| 공속 상한 | 165% | `ATTACK_SPEED_CAP_PCT 165` | ✅ |
| 전설/유니크/신화 색 | `#F5C542` / `#FF6D1A` / `#E53935` | 동일 · 신화 이중 오라 | ✅ 3/3 |
| 하위 5등급 색 | `#6B6B6B/#C29B61/#3B82F6/#A855F7/#10D97E` | `#9E9E9E/#4CAF50/#2196F3/#9C27B0/#10B981` | ⚠️ BW-01 |
| 비선공 | 들쥐(`field_mouse`)·잿빛 슬라임(`ash_slime`) | `field_rat`·`ash_slime` | ⚠️ AG-01 |
| 리쉬 | 12~14m (프로필별 12/12/12/13/14/13/14) | 12~14m 전역 1개(기본 13) | ✅ 범위 · ⚠️ 개체별 AG-05 |
| 공격 시차 | 0.4~0.7s (균등 분배) | 400~700ms (시드 의사난수 누적) | ✅ 상수 · ⚠️ 스케줄 AG-06 |

### 1. combat_speed_balance_v1 (SP)
- ⚠️ **SP-01** 무기별 기본 공속 쿨타임이 본편 정본 `player_stats_speed.js` `WEAPON_TYPES`(433~441행 · 2026-12-26 20:40 확정)와 **전면 불일치**.
  - 정본: 단검/쌍검 0.42 · 한손검 0.58 · 활 0.65 · 완드/지팡이 0.68 · 양손 대검/워해머 0.95
  - 모듈: dagger 0.48 · sword 0.68 · mace 0.85 · spear 0.80 · greatsword 1.15 · bow 0.90 · wand 0.72 · staff 1.05
  - 정본 id `twin_dagger`·`one_hand_sword`·`warhammer` 는 `UNKNOWN_WEAPON_TYPE` 로 거부, 정본에 없는 `sword`·`mace`·`spear` 허용.
- ⚠️ **SP-04** 탑승 속도: 정본 `mount_system.js`/`player_stats_speed.js` = `1.75 × (1 + (신발+벌꿀빵) × 0.5)` → 상한 210%, 질주 = 탑승 배율 × 1.20. 모듈은 탑승 시 신발·벌꿀 빵 등 이동 보너스를 전부 무시하고 175%(질주 210%) 고정 + `modifiers` 만 가산. 신화 신발(+20%) 탑승 시 정본 192.5%(8.09 m/s) vs 모듈 175%(7.35 m/s).
- **SP-02** 정본 공식 `effectiveCd = max(0.24, baseCd / min(1.65, atkSpeedMult))` 의 최소 쿨타임 0.24s 와 `1 + clamp(gloveBonus+extra,0,1)` 구조 없음. 모듈은 동결 −40% 로 100% 미만(하한 35%)까지 내려감. 모듈 자체 수치(최속 dagger 0.48@165%=0.2909s)에서는 0.24s 미달 사례 없음.
- **SP-03** 정본은 신발 8등급(4/7/10/13/15/16/18/20%)·장갑 8등급(0/4/8/12/14/16/18/22%)의 이산 등급표. 모듈은 연속 숫자(신발 4~20 · 장갑 0~22)만 받아 19.5·1.5 같은 비정본 값도 통과 — 등급 변환은 호스트 책임.
- **SP-05** 동결 디버프(−55% 이동 · −40% 공속 · 이동 하한 25% · 공속 하한 35%)는 본편에 없는 모듈 신규 규칙. 정본은 보너스를 0~100%로만 clamp 해 100% 미만으로 안 내려감.
- **SP-06** `attacksPerSec` 는 4자리 반올림 `cooldownSec` 의 역수(정본은 round3 cd · 반올림 전 cdRaw 기준). 예: dagger 122% → 모듈 cd 0.3934 vs 정본 0.393.

### 2. aggro_leash_director_v1 (AG) — 본편 `enemy_ai_balance.js` 대조
- ⚠️ **AG-01** 비선공 들쥐 id 불일치: 정본 `field_mouse` · 모듈 `field_rat` (본편 별칭에 `field_rat` 없음 → 본편 id 그대로 넣으면 `UNKNOWN_ENEMY_ARCHETYPE`).
- ⚠️ **AG-02** 던전 몹 id 불일치: 정본 `dungeon_elite`(던전 정예) · 모듈 `dungeon_skeleton`(던전 해골병 — 본편에 없는 이름).
- ⚠️ **AG-03** 인식 반경 불일치: young_wolf 7.5(정본 8.5) · goblin 8.5(정본 9.0) · scout_captain 10.0(정본 11.0) · dungeon_boss 11.5(정본 11.0). 정본 nameKo: 떠돌이 고블린 · 던전 정예.
- **AG-04** 던전 동시 추적 상한: 정본 `resolveChaserCap` 던전 기본 4(허용 3~4 · `DEFAULT_DUNGEON_CHASER_CAP 4`) · 모듈은 `dungeon` 3 / `dungeon_hard` 4 분리(정본 기본 4는 `dungeon_hard` 지정 시). 필드 2 · 보스 3 일치.
- **AG-05** 리쉬: 정본은 프로필별 `leashRadius`(12/12/12/13/14/13/14) · 모듈은 전역 `leashDistanceM` 1개(기본 13·12~14). 정본의 사회 어그로(`SOCIAL_AGGRO` 4.0m·헬퍼 1) · 추적 포기 배율(`LOST_RANGE_MUL 1.9`) · 복귀 회복(`RETURN_HEAL_PER_SEC 0.25`) 없음.
- **AG-06** 공격 시차: 정본은 슬롯 균등 분배(1마리 400 · 2마리 400/700 · 3마리 400/550/700 · 4마리 400/500/600/700ms, 첫 공격도 now+400ms). 모듈은 시드 의사난수 누적(첫 추적자 `attackAtMs = nowMs` 지연 0, 이후 후보 index 별 400~700ms 누적 → 3마리면 2번째 +400~700, 3번째 +800~1400ms — 첫 공격 대비 700ms 초과).
- **AG-07** `scout_captain` 은 정본 `group:'field_boss'`(필드 보스)지만 모듈 `isBoss:false` → `field` 에서 일반 몹과 2마리 상한 경합. 필드 보스전(상한 3)은 `encounterType:'boss_with_adds'` 호출자 지정 필요.
- **AG-08** 시드 기본 1337 은 모듈 상수(생략 시). 정본 스태거는 시드 무관 결정적 — 모듈은 seed 에 따라 2번째 지연이 달라져 재현 시 seed 고정 필요.
- 비선공 판정(`provoked` 없으면 `idle/PASSIVE_NEUTRAL`, 맞으면 반격 추적) · 안전지대 즉시 해제 · 리쉬 초과 즉시 복귀 · 보스 우선 배정은 과제대로 동작.

### 3. wild_horse_taming_v1 (HR) — 본편 `mount_system.js` 대조
- **HR-02** (보완 권장) `calm` 은 `calmed` 상태에서도 반복 가능하고 `calmSteps` 상한(validate 20)을 검사하지 않음. `plains_bay`(calmNeeded 2)에서 21번째 calm 이 `ok:true`·`calmSteps 21` state 를 반환하지만 이후 모든 소비 함수가 `INVALID_CALM_COUNT` 로 거부 → 상태 고착. (원본 미수정)
- **HR-01** `stabled:false, status:'stabled', stableId:null` 조합은 validate 통과(일방향 불일치만 검사).
- **HR-03** 비질주 `effectiveCap = max(175, archetype.baseSpeedPct)` 라서 ash(175)·ridge(180) 는 비질주 시 안장/마갑 `speedBonus(+8/+2)` 가 상한에 먹혀 미반영(ash full kit raw 185→175 · ridge raw 190→180). plains 만 165→175 반영.
- ⚠️ **HR-04** `ridge_stallion` 기본 180% 는 정본 군마 175%(본편 5종 전부 ×1.75)와 다름. 질주 `+20%p` 는 정본 "탑승 배율 ×1.20" 과 계산식이 다름(캡 210% = 8.82 m/s 는 일치). 3아키타입(165/175/180)은 본편에 없는 신규.
- **HR-05** 야생마 길들이기·안장/마갑 분리 장착은 본편에 없는 신규 계약(본편 `mount_system.js` 는 소환/탑승/질주/안장가방 5기능 + `.glb` 레지스트리 5종 `barding:boolean` 만 존재) — 4종 택 카탈로그 매핑 레이어 필요.
- own getter 0호출 차단 · Proxy 트랩 fail-closed(`INVALID_INPUT`/`PROXY_OR_TRAP_ERROR`) · tx 중복/원장 2048/리비전 상한/실패 시 미소비 · roll·threshold 공식 재현 가능.

### 4. bowstring_fx_policy_v1 (BW) — 본편 `bowstring-preview.html`·`RARITY` 대조
- ⚠️ **BW-01** 하위 5등급 팔레트 불일치: common `#9E9E9E`(정본 `#6B6B6B`) · uncommon `#4CAF50`(`#C29B61`) · rare `#2196F3`(`#3B82F6`) · epic `#9C27B0`(`#A855F7`) · set `#10B981`(`#10D97E`). 과제 지정 3색(전설·유니크·신화)은 3/3 일치. 본편 출처: `act1_combat.js` `RARITY` 4703~4712행 · `bowstring-preview.html` `expectedPalette`.
- **BW-02** `glowIntensity` 상한 클램프 없음: draw 1 + 양(+) flicker 시 legendary 1.33(정책 max 1.25) · mythic 2.03(1.95) 까지 상승(하한 0 클램프만 존재).
- **BW-03** mythic + `qualityTier:'low'` 는 draw 0 에서도 targetEmbers 7>6 로 성능 가드(activeEmbers 6·perfGuardApplied true).
- **BW-04** 본편에 순수 로직 모듈 없음(`bowstring-preview.html` WebGL 프리뷰만). 프리뷰 의미(일반~희귀 glow 0 · 영웅 약한 퍼플 윤기 · 세트 중간 · 전설/유니크 노크 빛 · 신화 이중 오라)와 모듈 의미는 일치하나, 모듈은 0~2 스칼라 `glowIntensity` 를 내고 프리뷰는 `material.glow/core.emissive/glow2.opacity` 로 렌더 → 배선 시 파라미터 매핑 필요. 한국어 별칭(`setRarity('전설')`)은 모듈 미지원.

### 5. detail_prop_interaction_v1 (PR) — 본편 여관/오두막/던전 내부 대조
- **PR-01** `consumedPropIds` 상한(256) 미검사: 256개 찬 위조/복원 state 에서 새 비반복 소품 상호작용이 `ok:true`·257개 state 반환 → 이후 모든 호출 `ARRAY_LENGTH_INVALID`(정상 카탈로그 8종만으론 도달 불가 · 위조 세이브 주의). `discoveredClueIds` 256 동일 구조(단서 2종뿐).
- **PR-02** `state.sceneId` 와 `prop.scene`(inn/cabin/dungeon) 교차 검증 없음 — `inn_oak_01` 원장에서 dungeon 소품 `ancient_key` 획득 가능. 소품 배치·거리(3.5m)는 호스트 책임.
- **PR-03** 본편 내부는 맥주잔·빵 도마·촛불 같은 시각 소품만 있고 상호작용 원장은 없음(신규 계약). 모듈 itemId 4종(`item_brass_compass`·`item_herb_bundle`·`item_velvet_crown`·`item_ancient_key`)은 본편 `BAG_CATALOG` 에 없고 `clue/journal/buffId` 도 본편에 없음 — 카탈로그·저널·버프 연동 필요.
- 소품 10종·타입 5종(`inspect/pickup/buff/clue/decor`)·툴팁 전부 한국어 · 1회성/반복(`iron_shackles`·`tallow_candle` 만 반복) · 거리 3.5m 경계 · `actorAlive:false` 차단 · 단서 중복 방지 · tx 2048 · 배열 요소 getter 0호출 정상.

### 6. 공통 (CM)
- **CM-00** 5모듈 모두 export 상수 freeze + 중첩 freeze · 함수 export · default export 없음 · `MODULE_ID` 미제공(README/배정과 달리 `MODULE_VERSION 1.0.0` 만).
- **CM-04** 정적 순수성 통과(코드 기준 0 import·0 URL·0 Math.random·0 DOM/타이머/Date/console/Proxy/Reflect).
- **CM-05** **zip 에 `package.json` 누락**(Batch 9·10 은 동봉). zip 배치 그대로 `node --test qa/test_batch11.mjs` 실패 → 하네스로 `{"type":"module"}` 1개 추가함.

## 검증하지 못한 것
- 본편 미배선이라 브라우저·실기기·WebGL 동작은 해당 없음(미검증).
- 본편에 야생마 길들이기·활시위 쉐이더 로직 모듈·소품 상호작용 원장이 없어 런타임 대조 불가(정본 상수·표·프리뷰 기준 대조만 수행).
- 본편 대조 기준은 base `a60a5a8a`(= 코드 `84cfa850`)의 `act1_combat.js`·`enemy_ai_balance.js`·`mount_system.js`·`player_stats_speed.js`·`bowstring-preview.html`·내부 데코 파일이며, 이후 main 변경은 재대조 필요.


## MUSE v1.1.0 보완 (DOT 8113981613)
- 5모듈 revoked Proxy 전 경계 fail-closed, 버전 1.1.0.
- horse: archetypeId 문자열 선검증, calm 상한 20, mount_system 매핑(175/×1.20/210) 후보 경계 verified/applied=false.
- bow: BW-01 정본 팔레트, glow 상한 클램프.
- prop: actorAlive/distanceM·hostContext 필수, CAS 후보 applied/verified=false, 256 상한, scene 교차검증.
- speed: 중복 modifier 거부, 무기/탑승/등급 정본, 동결 비정본 거부.
- aggro: field_mouse/dungeon_elite, 정본 반경·프로필 리쉬·던전 cap4·슬롯 시차, provoked 원거리 추적 금지.
- 실제 host CAS·본편 배선·실기기 미검증.
