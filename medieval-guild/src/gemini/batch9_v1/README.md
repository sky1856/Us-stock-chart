# GEMINI Batch 9 5종 묶음 v1 — 무기 장착 4대 분류·용병 분대·GLB 좌우 분리 매핑·2막 제작/교역 원장·씬별 LOD 정책 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-1908`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `gemini_batch9_v1.zip` (16,762 bytes · 7파일 · sha256 `7208ff13743b6a12e477b30ad83f85ad86e451bf31a3cc6240779598c5339402`, `zipfile.testzip()` None)
- 수신: 2026-12-26 19:08 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-1908/received/0-gemini_batch9_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8090323797` (2026-12-26 19:01 KST · 박지훈 님 승인)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `b05513e` (PR #836 `choco/act1-hitfeel-ult` 머지 커밋) · 본편 대조는 `b05513e` 기준
- 직전 묶음: Draft PR #761 · #763 · #766 · #774 · #780 · #783 · #790 · #829 (제미나이 Batch 1~8, 전부 Draft · 미머지)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** · 새 배정 없이 수신분 그대로의 검증 등록입니다.

## 묶음 구성 (모듈 5 + QA 1 + package.json)
1. `ai_weapon_pairing_rules_v1` — **4대 무기 장착 분류 공식** — 한손검+방패 전용(한손검 2개 동시 장착 `DUAL_ONE_HAND_SWORD_FORBIDDEN`) · 양손 무기 7종(대검·양손 도끼·양손 망치·장창·활·석궁·대지팡이) → **보조칸 자동 잠금·기존 보조 비움**(`OFFHAND_LOCKED`) · 쌍검·쌍단검(도적 `rogue`·암살자 `assassin`) → **양손 점유**(`iconMode:'crossed'`·`meshMode:'single-clone'`·`occupiesBothHands`) · 완드+마법서 세트(`wand_spellbook_set`) · 반지 2·목걸이 1·허리띠 1은 **가방/스탯 전용 `attach3dVisual:false`**(`isAccessory3dAttached` 장신구 4슬롯 `false`·미지 슬롯 `null`)
2. `ai_mercenary_squad_v1` — **용병 4종**(방패 전사·장궁 궁수·화염 마법사·치유 사제) 고용(`hireCost` 120/140/180/160) · 해고 · 편성 **최대 3인**(`MAX_SQUAD_SIZE 3`) · 사이클 **유지비**(18/20/26/22 · `balanced_trio` 10% 할인) · 3종 파티 시너지 · `faceCovered:true` 기본 · txId 중복 차단
3. `ai_glb_pair_slot_map_v1` — **가방 아이콘 1장 ↔ 3D 좌/우 분리 매핑 8종** — 장갑·부츠 `x-cut`(오른손 `hand_r`/왼손 `hand_l`·오른발 `foot_r`/왼발 `foot_l`) · 쌍검·쌍단검 `single-clone`(오른손 `sword_main`·왼손 `sword_clone` 복제) · 투구·갑옷·무기·방패 `none`
4. `ai_act2_crafting_ledger_v1` — **제작 도구 4종**(곡괭이·벌목도끼·대장간 망치·낚싯대) + **운하 교역 화물 6종**(목재·석재·철괴·밀 포대·향신료 상자·술통) 순수 원장 — 부족 자재/골드 차단 · **중복 txId 차단** · 입출고 델타 · 직렬화/역직렬화 왕복
5. `ai_glb_lod_policy_v1` — **씬별 `.glb` 삼각형 예산·LOD 정책** — `act1_small` 2K 원본(LOD0 18,000/6,500/4,800/3,000 · 예산 250,000) · `act2_siege` 1K 경량(방어구 `LOD2 4,200` 고정 · 12m/30m 경계로 `LOD1/LOD2` · 예산 120,000) · **반지·목걸이·허리띠 = `0 tris` (`NONE_STAT_ONLY`, `attach3dVisual:false`)**

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `act1_combat.js` · `act1_hud_v3.*` · `assets/*` · `src/act2/*` · 기존 파일 **0줄 수정**, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch9_v1/` (신규 파일만).
- **zip 경로와의 차이 1건(격리 규칙 준수)** — zip은 QA를 저장소 루트 `qa/test_batch9_v1.mjs`, `package.json`을 저장소 루트에 두는 전제(상대 import `../medieval-guild/src/gemini/batch9_v1/…`)였습니다. `medieval-guild/qa/isolation_check.sh`가 **모든 변경이 `medieval-guild/` 안**일 것을 요구하므로, `package.json`은 격리 폴더 안으로, QA는 격리 폴더 아래 `qa/test_batch9_v1.mjs`로 옮겼습니다. 모듈 5파일 + `package.json`은 **zip 해제본과 바이트 동일**, QA는 **`MODULE_DIR` 1줄 + 상대 import 5줄(총 6줄)만** 경로 재배치했고 로직·단언은 1글자도 바꾸지 않았습니다. (원본 zip 배치 그대로에서도 9/9 PASS — 아래 QA 표)
- 하네스용으로 추가한 파일은 이 `README.md` 1개뿐.

## 파일 (7 + README)
| zip 내부 경로 | 이 폴더 | 크기 | sha256 (앞 16) | 비고 |
|---|---|---|---|---|
| `medieval-guild/src/gemini/batch9_v1/ai_weapon_pairing_rules_v1.js` | `ai_weapon_pairing_rules_v1.js` | 14,644 B | `60f9993d82081c89` | 바이트 동일 |
| `medieval-guild/src/gemini/batch9_v1/ai_mercenary_squad_v1.js` | `ai_mercenary_squad_v1.js` | 12,063 B | `764a984ecb0a12f7` | 바이트 동일 |
| `medieval-guild/src/gemini/batch9_v1/ai_glb_pair_slot_map_v1.js` | `ai_glb_pair_slot_map_v1.js` | 6,158 B | `63de23fd2801ffe4` | 바이트 동일 |
| `medieval-guild/src/gemini/batch9_v1/ai_act2_crafting_ledger_v1.js` | `ai_act2_crafting_ledger_v1.js` | 10,154 B | `c800c55e00b4b4a6` | 바이트 동일 |
| `medieval-guild/src/gemini/batch9_v1/ai_glb_lod_policy_v1.js` | `ai_glb_lod_policy_v1.js` | 6,376 B | `a5d2064be3eba0dc` | 바이트 동일 |
| `package.json` (zip 루트) | `package.json` | 19 B | `48e847860dd4f090` | 내용 `{"type": "module"}` 동일 · 격리 폴더로 이동 |
| `qa/test_batch9_v1.mjs` (zip 루트) | `qa/test_batch9_v1.mjs` | 10,037 B | `2d27ebf53a8314a5` → `cfbd0eb8a129dbd2` | 경로 6줄만 재배치 |
| — | `README.md` | — | — | 이 문서 |

- zip 원본 `qa/test_batch9_v1.mjs` sha256 `2d27ebf53a8314a5e69927b822d3bba226d2a8c2398c7e10d50dc3b0fb1d916b`

## QA 실행 · 결과 (Node v20.18.1 · `/workspace/work/tools/node20/bin/node`)
```bash
# zip 배치 그대로 (qa/ 가 저장소 루트)
node --test qa/test_batch9_v1.mjs
# 이 격리 폴더 배치
node --test medieval-guild/src/gemini/batch9_v1/qa/test_batch9_v1.mjs
```
| QA | 결과 |
|---|---|
| 원본 QA(zip 배치 그대로 · 무수정) — `test_batch9_v1.mjs` 9 tests | **9/9 PASS** |
| 격리 폴더 재배치 QA — `test_batch9_v1.mjs` 9 tests | **9/9 PASS** |
| 독립 반례·경계·계약 프로브 (`work/batch9_verify/probe.mjs` · 원본 미수정 · 커밋 안 함) | **3,685/3,685 PASS** (관찰 **21건** 재현) |

- 원본 QA 9 tests: 정적 순수성(0 imports·0 URL·0 Math.random·0 require) · 한손검+방패 허용/이중 한손검 차단 · 양손 무기 보조 잠금+비움/쌍검 직업 제한(rogue·assassin) · 완드+마법서 세트·장신구 3D 제외 fail-closed · getter fail-closed · 용병 고용/최대 3인/시너지/faceCovered/유지비 dedup · GLB 좌우 분리 모드 · 제작·교역 원장·tx 중복·직렬화 왕복 · LOD 정책(act1 2K·act2 방어구 경량·장신구 0 tris)
- `node --check`: 모듈 5 + QA 1 = 6파일 전부 OK.
- 정적 안전 검사(모듈 5파일): `eval`·`Function`·`exec`/`child_process`·`require`·`import` 0 · `fetch`/XHR/WebSocket/외부 URL 0 · `document`/`window`/`globalThis`/`process`/`navigator`/`localStorage` 0 · 타이머 0 · `Math.random` 0(주석 문구만) · `Date`/`performance`/`console`/`node:` 0 · `innerHTML` 0 · `__proto__` 0 · `Proxy`/`Reflect` 0 · `Object.prototype.hasOwnProperty.call` 관용구만. QA 1파일은 `node:test`·`node:assert/strict`·`node:fs`·`node:path`·`node:url`·상대 import만.

## 독립 프로브 요약 (`work/batch9_verify/probe.mjs` · 3,685/3,685 PASS)
- 공통: 5모듈 `MODULE_ID` 고유·파일명 일치·`MODULE_VERSION 1.0.0`·default export 없음·export 상수 전부 deepFreeze·변이 시도 예외 · 50회 반복 결정성 · `Object.prototype` 오염 0 · 프로토타입 키(`__proto__`/`constructor`/`toString`…) 5모듈 전부 거부.
- **weapon (1,000 checks)**: 13카테고리 스펙(handedness·allowedSlots·iconMode·meshMode·locksOffhand) 정확 · 양손 7종 라벨·잠금·기존 보조(방패·마법서) 비움·교체 시 유지·무기 해제 시 해제 · 쌍검/쌍단검 `crossed`/`single-clone`/`occupiesBothHands`·rogue/assassin만 허용·대소문자·타직업 거부·해제 후 방패 가능 · **이중 한손검 5직업 전부 차단** · 완드+마법서 세트·완드+방패 차단·1h 검으로 교체 시 마법서 자동 비움·완드가 방패 비움 · 슬롯 호환(방패→무기칸·마법서→무기칸·완드→보조칸 등 11종 `INVALID_SLOT_FOR_CATEGORY`) · 장신구 4슬롯 정상 장착(`attach3dVisual:false`·`statOnly:true`)·불일치 21조합 거부·양손 잠금 중에도 장신구 가능·ring1/ring2 독립 · `isAccessory3dAttached` 4슬롯 `false`·미지/빈값 `null` · 상태 검증: null/원시값/Date/Map/프로토타입 상속/비-plain 全거부·`classId`/`slots`/`offhandLocked`/`offhandLockReason`·`slots.*` getter 실행 0회 + `ACCESSOR_PROPERTY_FORBIDDEN`·손상 아이템 `CORRUPTED_SLOT_ITEM` · 해제 6슬롯·미지 슬롯 거부 · 원본 상태 불변·출력 deepFreeze.
- **mercenary (545 checks)**: 로스터 4종 수치·시너지 3규칙 정의 정확 · 고용 4종 비용/차감/`faceCovered` 기본 true·명시 false·비-bool → true · tx 중복·id 중복·동시 충돌 시 tx 우선·미지 타입 · **골드 경계(비용−1 거부 / 비용 정확 승인 → 0) 4종** · MAX_SAFE_GOLD · 실패 고용은 tx 미소비 · 편성 1→2→3인 성공·4인째 `SQUAD_CAPACITY_FULL`·중복 `ALREADY_DEPLOYED`·미고용 거부·해고 후 슬롯 회수·해고된 id 재편성 불가 · 해고 시 편성 제거·골드 유지·재고용(새 tx)·옛 tx 차단 · **시너지 12조합**(frontline/elemental/balanced_trio 역할·인원 조건표)·할인 10% floor(66→59·60→54)·2인 이하 trio 없음 · **유지비 청구**: 3인 54·tx 중복·골드 정확 54 승인/53 거부(required 54·tx 미소비)·사이클 누적·빈 분대 0골드 청구 · 상태 검증 getter 5필드×6함수 0호출·손상 고용주/편성/용역 목록 거부·편성 4인 `SQUAD_OVER_CAPACITY`.
- **pair (457 checks)**: 8카테고리 정의 순서·각 매핑(targets side/bone/meshPart/axisCut/cloneFromSource)·장갑·부츠 `x-cut` 우 `x>=0`/좌 `x<0`·쌍검 `sword_main`/`sword_clone`(우 false·좌 true)·단검 `dagger_main`/`dagger_clone`·단일 4종 `none` · 프로토타입 키·대소문자·공백 거부 · `resolveGlbAttachments` 8카테고리 전 필드·`sourceMeshId` 1~128자 경계·129 거부 · `overrideSplitMode` 일치 8·불일치 16 `SPLIT_MODE_MISMATCH`·무효 7×8 `INVALID_SPLIT_MODE`·`undefined` 허용 · getter 3필드 0호출·요청 불변·출력 deepFreeze·호출마다 새 attachments.
- **ledger (598 checks)**: 도구 4종 비용(60/55/90/45)·자재(목재/철괴)·내구도·화물 6종 무게/가치 정확 · 초기 상태 기본 500·옵션 델타 병합·무효값 0/500 대체 · 입출고 6종·정확 0 경계·부족 거부·MAX 경계(`998+1` 허용 → 999,999,999 / `998+2` `OVERFLOW_LIMIT`)·수량 11종·방향 10종·화물 id·txId 128자 경계 거부 · **제작 4종 정확 차감·골드/자재 경계(비용−1·0·자재 need−1 全케이스 `INSUFFICIENT_MATERIAL`+missingMaterial/required/available)·목재→철괴 검사 순서**·실패 시 tx 미소비→같은 tx 재시도 성공 · **중복 tx 차단(제작·입출고 공용 네임스페이스)** · 직렬화 왕복 deepEqual·재직렬화 동일 · 역직렬화: 비JSON 4종·타입 8종·1,000,000 경계·버전 불일치·손상 화물/도구/tx 목록/골드 전 케이스 거부·`__proto__` 페이로드 무오염 · 상태 getter 5필드+화물 6+도구 4 0호출.
- **lod (578 checks)**: 예산 2씬·프로파일 4종 12수치 정확 · act1 4카테고리×6거리 전부 `LOD0` · act2 방어구 6거리 전부 `LOD2`·무기/방패/소품 12m·30m 경계 전수(11.999/12/29.999/30/30.0001/10000) · **장신구 4슬롯×2씬 = 0 tris `NONE_STAT_ONLY`·`attach3dVisual:false`**(카테고리 없이·무효 카테고리/음수 거리여도 단락) · 거리 경계(−0.1·10000·10000.0001·NaN·Infinity·문자열)·`sceneId`/`assetCategory` getter 0호출 · `evaluateSceneBudget` 합산·**정확 예산 120,000(act2 33항목)·250,000(act1 16항목) `withinBudget:true`, 초과 120,700/253,000 `withinBudget:false`(ok true)** · **`TRI_BUDGET_OVERFLOW` 2,778번째 방어구(50,004,000) 경계 vs 2,777개(49,986,000)** · 항목 getter 0호출·뒤 항목 오류 시 전체 실패.

### 관찰·보완점 21건 (원본 무수정 · 본편 배선 전 정렬 후보)

> 코드 결함이라기보다 배선·후속 보완에서 확인할 항목입니다. `probe_output.txt`의 `OBS` 목록과 같습니다.

**A. getter/손상 state fail-closed 점검 결과 (핵심 요청)**
- ✅ **5모듈 전부 own-descriptor 검증 통과**: 모든 `state`/`event`/`request`/`item` 입력에서 own property getter를 **실행하지 않고**(호출 0회) `ACCESSOR_PROPERTY_FORBIDDEN`으로 거부. Batch 6·7·8에서 지적된 "state를 직접 읽음" 패턴이 **Batch 9에서는 해소**됨.
- ✅ 비-plain 객체(클래스 인스턴스·Date·Map)·배열·원시값·프로토타입 상속 state → `INVALID_STATE_OBJECT`(모듈 공통). `Object.create(null)` 상태는 허용(안전).
- ⚠️ `FW-02`·`MC-03`·`FP-04` — **Proxy 입력**은 `isPlainObject`의 `Object.getPrototypeOf` 트랩에서 예외가 그대로 전파됨(잡히지 않음 → 예외로 차단되지만 `{ok:false}` 반환은 아님). 전 5모듈 공통.
- ⚠️ `FW-01`·`MC-02`·`LC-02` — **생성 함수 `create*State(options)`**는 options 내 getter/무효값을 실행하지 않고(0호출) 조용히 기본값으로 대체(warrior / 500 G / 500 G·0) — 거부가 아닌 silent default.
- ⚠️ `FW-03`~`FW-06` — `validateState`는 구조는 검증하지만 **저장된 상태의 규칙 일관성은 재검증하지 않음**(위조 state 신뢰): ①양손 무기 저장 + `offhandLocked:false` → 보조칸 방패 장착 허용 ②`classId:'warrior'` + `dual_swords` 저장 → `dual_wield` 그대로 보고 ③`shield` 카테고리가 무기칸에 저장 → `pairingType:'empty'`인데 `iconMode:'single'` ④`one_hand_sword`가 보조칸에 저장 → `offhand_only` 보고. 모듈 자신이 만든 상태는 항상 일관되지만, 외부 저장·복원(세이브) 경로 배선 시 재검증이 필요합니다.
- ⚠️ `FW-08` — 저장 아이템의 `slot` 필드는 선택값(비문자열·누락 → `null` 정규화). `id`·`category`는 엄격.
- ⚠️ `MC-01` — `mercenary`의 `state.consumedTxIds`는 **중복 항목을 허용**(`['a','a']` → ok:true). `ledger`는 중복 → `CORRUPTED_TX_LIST`로 거부(두 모듈 정책 차이).

**B. 동작·계약 관찰**
- `FW-07` — `equipItem`이 주무기 교체 시 **충돌하는 보조를 조용히 자동 해제**(한손검 장착 → 마법서 비움, 완드 장착 → 방패 비움, 양손/쌍검 → 보조 비움). 반환에 해제 사유 필드 없음.
- `MC-04` — 빈 분대에서 `chargeUpkeepCycle` 성공(`chargedGold 0`, 사이클 +1, tx 소비).
- `LC-01` — `craftTool`/`recordCargoDelta`는 **중복 tx 검사보다 필드 검증이 먼저** → 이미 쓴 txId + 미지 도구는 `DUPLICATE_TX_ID`가 아니라 `UNKNOWN_TOOL_ID`.
- `LC-03` — `craftTool`의 잘못된 `txId`(빈 값·비문자열·129자)도 `UNKNOWN_TOOL_ID`로 보고(사유 문구 부정확).
- `LD-01` — `evaluateSceneBudget`은 예산 초과 시 **`ok:true` + `withinBudget:false`**(소프트 플래그) — 호출부가 `withinBudget`을 확인해야 함.
- `LD-02` — `selectLodForAsset`은 장신구 슬롯이면 `assetCategory`/`distanceMeters` 검증 전에 0 tris로 단락(형제 필드 무효값 무시).
- `FP-01` — **좌우 X축 부호 규약이 본편 `glb_toolkit_darkengine.js`(PR #834 `splitLeftRightGLB`)와 반대**: 본편은 `left = +X / right = −X`("DEF-hand.L 이 +X → 왼쪽 = +X"), 모듈 장갑·부츠 `axisCut`은 `right: 'x>=0' / left: 'x<0'`. 배선 시 `axisCut` 문자열을 그대로 쓰면 좌우가 뒤집힙니다.
- `FP-02` — 매핑의 뼈대 이름(`hand_r`·`hand_l`·`foot_r`·`foot_l`·`weapon_r`·`weapon_l`·`offhand_l`·`head`·`spine_torso`)이 본편 히어로 리그 뼈대(`DEF-hand.R` 무기·`DEF-forearm.L` 방패·`DEF-foot.L/R` 등, `act1_hero_mixamo.js` 401~416행)와 다름 — 이름 변환 레이어 필요.
- `FP-03` — 본편 `syncHeroEquipment`/`equipOn`(act1_combat.js)·`setEquipment`(act1_hero_mixamo.js)에는 **gloves 외형 부착이 아예 없음**(장갑 슬롯은 현재 가방/스탯 전용). 실제 GLB 자산명은 `eq-gauntlets`·`eq-cloth-boots`·`b12-gloves-*`·`b12-boots-*`·`b11-wpn-assassin-twin`·`my-crystal-twinblade` 등으로 매핑 카테고리명(일반명)과 다름.

### 본편(`main` `b05513e`) 대조 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
1. **`ai_weapon_pairing_rules_v1`** — 관리 슬롯 6종(`weapon`·`offhand`·`ring1`·`ring2`·`amulet`·`belt`)은 본편 `EQUIP_SLOT_IDS`(act1_combat.js 42행, 12종)와 **6/6 정확 일치 ✓** · 장신구 4슬롯 3D 제외(`attach3dVisual:false`)는 본편 "장신구(반지·목걸이·허리띠) 3D 외형 부착 제외"/`syncHeroEquipment`(무기·보조·망토·투구·갑옷·바지·신발만 전달)와 **일치 ✓**
   - **⚠️ 본편은 장착 규칙 미구현**: `equipGear`(1910~1922행)는 슬롯 존재만 확인 — 양손 잠금·쌍검 직업 제한·한손검 이중 차단·완드+마법서 조합이 전혀 없음(병행 배선 대상). 본편 보조 아이템은 방패 3종뿐(마법서 보조 없음).
   - **⚠️ `e_grimoire`(고대 달의 마법서) 슬롯 불일치**: 본편 카탈로그(4070행)는 **`slot:'weapon'`(주무기)**, 모듈 `spellbook`은 **`offhand` 전용 + 주무기 `wand` 필요** — 본편 그대로 넘기면 `INVALID_SLOT_FOR_CATEGORY`, 완드 없이 마법서를 끼우던 본편 동작과 충돌.
   - **⚠️ 본편 아이템에 `category` 필드 없음**(카탈로그는 `id`·`glb`·`slot`만) — `glb` 기준 매핑표 필요: `wpn-longsword`→`one_hand_sword` · `wpn-greatsword`→`two_hand_greatsword` · `wpn-warhammer`/`wpn-mace`→`two_hand_hammer`(추정) · `wpn-halberd`/`wpn-spear`→`two_hand_spear` · `wpn-battleaxe`→`two_hand_axe` · `wpn-bow`/`wpn-crossbow`→`two_hand_bow`/`two_hand_crossbow` · `wpn-staff`→`two_hand_staff` · `wpn-wand`→`wand` · `wpn-shield`/`wpn-wood-shield`/`wpn-kite-shield`→`shield` · `wpn-dagger`→ **대응 카테고리 없음**(단독 단검 카테고리 부재 — 기본 유품 무기 `rogue: wpn-dagger`가 매핑 불가).
   - **⚠️ 직업 ID**: 본편 `CLASSES`는 `warrior`·`mage`·`rogue`·`ranger`(act1_config.js 39~77행) · 모듈 쌍수 허용 클래스는 `rogue`·`assassin` — `assassin`은 본편에 없고 `ranger`는 쌍수 불가. `rogue`만 일치.
   - 관찰: 본편 카탈로그에 **쌍검·쌍단검 아이템 미등재**(자산만 `b11-wpn-assassin-twin`·`my-crystal-twinblade`·`b12-wpn-*-scimitar-single` 등 존재).
2. **`ai_mercenary_squad_v1`** — 4종 라벨(방패 전사·장궁 궁수·화염 마법사·치유 사제)이 본편 용병 `.glb` 4종(PR #833)과 **일치 ✓** · `faceCovered:true` 기본.
   - **⚠️ 용병 id ↔ 자산 슬러그 2/4 불일치**: 모듈 `shield_warrior`·`longbow_archer`·`fire_mage`·`healing_priest` vs 자산 `merc-shield-warrior.glb`·`merc-longbow-archer.glb`·`merc-flame-mage.glb`·`merc-healer-priest.glb` (`fire_mage`↔`flame-mage`, `healing_priest`↔`healer-priest`).
   - 본편에는 아직 용병 시스템 코드(고용·편성·유지비·시너지·`faceCovered`)가 없음(신규 배선 대상) · `upkeepCyclesPaid`·사이클 길이 정의도 모듈에 없음(호출부 결정).
3. **`ai_glb_pair_slot_map_v1`** — `x-cut`/`single-clone`/`none` 3모드·장갑·부츠 좌우 분리·쌍검 1소스→2부착 개념이 본편 `glb_toolkit_darkengine.js`의 `splitLeftRightGLB`와 **방향 일치 ✓** · 단일 4종(투구·갑옷·무기·방패) `none`은 본편 자산 체계와 부합.
   - **⚠️ `FP-01` 좌우 부호 반대** · **⚠️ `FP-02` 뼈대명 불일치** · **⚠️ `FP-03` 장갑 3D 부착 미구현·자산명 불일치**.
   - 관찰: `mirrorRightToLeft:true`(장갑·부츠)는 `resolveGlbAttachments` 출력에 포함되지 않아 배선 시 매핑 원본(`PAIR_SLOT_MAPPINGS`)을 직접 봐야 함.
4. **`ai_act2_crafting_ledger_v1`** — 도구 4종·화물 6종·부족 자재/골드 차단·tx 중복 차단·직렬화 왕복 방향 일치.
   - **⚠️ 재료 id 체계 불일치**: 모듈 `cargo`는 `wood`·`stone`·`iron_ingot`·`wheat_sack`·`spice_crate`·`barrel`, 도구 자재는 `wood`·`iron_ingot` — 본편 `ACT1.MATERIALS`(act1_config.js 137행~)는 `rustIron`·`roughLeather`·`steelIngot`·`blueCrystal`·`starlightOre`·`officerToken`·`eternalEmber`·`relicShard`로 **겹치는 id 0개**(`iron_ingot`은 `steelIngot`과 유사하나 별개). 배선 시 별도 화물 인벤토리 또는 매핑 필요.
   - 본편에 제작 도구 4종/교역 화물 6종 시스템 없음(신규 배선 대상) · `gold`는 차감만 있고 획득 API 없음(외부에서 500 초기값 조정만 가능).
5. **`ai_glb_lod_policy_v1`** — `act1_small`(2K 원본)/`act2_siege`(1K 경량) 2씬 정책·장신구 0 tris는 기획("act1 2K 원본 그대로 · act2 방어구 경량 LOD 전환 · 반지·목걸이·허리띠 0 tris")과 **일치 ✓**.
   - **⚠️ 본편에 `act1_small`/`act2_siege` 씬 id와 LOD 예산 로직이 아직 없음**: `act2`는 `src/act2/castle_kit_darkengine.js`·`canal_kit_darkengine.js` 키트만 있고 씬 런타임(LOD) 미배선 — `act1_world_router.js`에도 LOD/예산 참조 없음.
   - 관찰: `ASSET_LOD_PROFILES` 카테고리 4종(`armor`·`weapon`·`shield`·`prop`) 외 룬/투구/장갑/부츠/망토 등은 `prop`으로 매핑해야 함(정책에 별도 프로파일 없음) · `evaluateSceneBudget` 항목은 `slotId`/`assetCategory`/`distanceMeters`만 인식.

## 검증하지 못한 것
- 본편 미배선이므로 브라우저·실기기 동작과 본편 배선 후 계약은 해당 없음/미검증.
- 본편 `act2` 씬·용병·제작 시스템이 아직 없어 실제 런타임 대조는 불가(자산명·기존 계약 기준 대조만 수행).
- 독립 프로브 `work/batch9_verify/probe.mjs`는 검증용으로 이 PR에 커밋하지 않았습니다.

## v1.1.0 보완 (MUSE, DOT 8090861929 HOLD 대응)

5종 전부 v1.1.0, `verified/applied=false` (host 미연결·본편 미배선·실기기 미검증, Draft 유지·머지 금지).

- 무기: 동일 id/UID 중복 점유·이동 거부, 교체/자동 정리 반환 receipt, 빈 main spellbook 거부·wand 해제 시 정리, `e_grimoire` 주무기 정본 어댑터, 위조 state 정본 재도출 거부, 직업 warrior/mage/rogue/ranger(assassin 거부), 단독 단검 `single_dagger`(wpn-dagger), 12+2 슬롯 매핑.
- 용병: 고용 자체 최대 3명, faceCovered 전원 true 강제(거부), upkeep 상한 사전 검증·cycleId/time/owner/CAS 결속 후보, 빈 분대 무소비 거부, consumedTxIds 중복 거부, 자산 슬러그 정렬(merc-flame-mage/merc-healer-priest 등).
- GLB 페어: left=+X/right=-X 정본, DEF-hand.R/DEF-forearm.L/DEF-foot.L·R 뼈대명, mirrorRightToLeft 출력, 장갑 3D 미구현·미배선 명시, split 검증은 host/툴킷 몫.
- 제작 원장: 상한 사전 검증(성공 후보는 항상 serialize 가능), 후보(candidate) 경계+hostContext CAS 결속, 입고 무단 신뢰 금지, 재료 id 매핑 경계(겹침 0, 추정 표기), LC-01/LC-03 오류 순서·코드 정정.
- LOD: 추정≠실측(실측 없으면 withinBudget=null), 실측 index/instance/메모리·로드 상태 분리, LOD1/2 자산 없으면 HOLD, 12m/30m·0-tris 장신구 유지, LD-02 검증 후 단락.
- 공통: 배열 own data descriptor snapshot(getter 0회·holes/iterator/Proxy fail-closed), Proxy 예외 전파 없이 {ok:false}, create options silent default 제거.

QA: 원본 9/9(정본 변경 2단언 갱신) + 모듈별 회귀 qa/test_batch9_*_fix.mjs.

## v1.2.0 LOD 보완 (MUSE, DOT 8092379964 LOD 경계 4건 대응)

LOD 모듈만 v1.2.0 (타 4모듈 v1.1.0 유지), `verified/applied=false`, Draft 유지·머지 금지·본편 0줄.

- 수치 합산과 정책/자산/로드 증거 분리: `measuredTris`만으로 선택 LOD·자산 존재·로드를 확정하지 않음. 실측 수치는 `measuredTotalTris`/`numericMeasuredWithinBudget`로 보존하되, 증거 부족 시 `withinBudget=null`·HOLD.
- 확정 결속: `assetId` + `measuredIndexCount` + 정책과 같은 명시 `measuredLodLevel` + 정책 LOD를 포함하는 `availableLodLevels` + `selectedLodAssetId`/`selectedLodAssetVersion` + `loadStatus:'loaded'` + `loadReceiptId`. 하나라도 없으면 `HOLD_LOD_EVIDENCE_INCOMPLETE`, `availableLodLevels=[LOD0]`/`[]` 등 모순이면 `HOLD_EVIDENCE_CONTRADICTION`·`effectiveLodLevel=null`.
- 집계 hold 우선: 명시 실측 LOD0가 act2 정책 LOD2와 다르면 행 HOLD가 집계에도 반영돼 `HOLD_MEASURED_LOD_DIFFERS_FROM_POLICY` (기존 `MEASURED_WITHIN_BUDGET` 오확정 제거).
- 빈 목록은 `EMPTY_SCENE_NO_ASSETS`(`withinBudget=null`)로, 장신구만 있는 `STAT_ONLY_WITHIN_BUDGET`와 구분.
- 비고: 향후 #842 실 LOD 3단계 재질 그룹/거리 순서 검사는 별도이며, 본 모듈은 선언 증거 결속만 수행하고 GLB 재질 그룹을 검사하지 않음.

QA: Batch9 전체 77/77 (LOD 회귀 20건, DOT 4건 + 완전 증거 확정/조각 제거 HOLD 포함).

## v1.3.0 LOD 보완 (MUSE, DOT 8107496500 선언 증거 경계 2건 대응)

LOD 모듈만 v1.3.0 (타 4모듈 v1.1.0 유지), `verified/applied=false`, Draft 유지·머지 금지·본편 0줄.

- receipt 결속: `loadReceiptId`는 선택 자산 id·버전, 실측 LOD, 실측 index count, `loadRuntimeGeneration` 하나의 증거 튜플에만 결속. 같은 receipt를 다른 튜플로 재사용하면 공유 행 전부 `LOAD_RECEIPT_TUPLE_CONFLICT` HOLD·집계 `HOLD_EVIDENCE_CONTRADICTION` (실측 수치는 보존). 동일 튜플 공유 리소스만 재사용 허용. `loadRuntimeGeneration` 누락은 증거 불완전 HOLD.
- 장신구 stat-only 충돌: ring1 등 `NONE_STAT_ONLY` 슬롯에 실제 시각 로드 증거(loaded, 선택 LOD 자산/버전, receipt/generation, 0 아닌 texture/memory bytes)가 붙으면 `STAT_ONLY_EVIDENCE_CONFLICT` HOLD — `STAT_ONLY_WITHIN_BUDGET` 확정 금지. 선언 증거 검사이며 실제 렌더 호스트 증거 검증과는 구분 (`verified/applied=false` 유지).

QA: LOD 회귀 22/22 (DOT2 반례 2건 포함).

## v1.4.0 LOD 보완 (MUSE, DOT 8114745497 선언 증거 경계 2건 대응)

LOD 모듈만 v1.4.0 (타 4모듈 v1.1.0 유지), `verified/applied=false`, Draft 유지·머지 금지·본편 0줄.

- stat-only 가용성 배타성: ring1 등 `NONE_STAT_ONLY` 슬롯의 선언 `availableLodLevels`가 정확히 `['NONE_STAT_ONLY']`가 아니면(예: `['NONE_STAT_ONLY','LOD0_ORIGINAL']` 혼재, 시각 LOD만, `[]`) 3D 가용 증거 혼재로 `STAT_ONLY_AVAILABILITY_NOT_EXCLUSIVE`(+시각 LOD 선언 시 `STAT_ONLY_EVIDENCE_CONFLICT`) HOLD — `STAT_ONLY_WITHIN_BUDGET` 확정 금지, 집계 `HOLD_EVIDENCE_CONTRADICTION`·`withinBudget=null`. 대칭으로 시각 자산이 `availableLodLevels`에 `NONE_STAT_ONLY`를 선언하면(혼재·단독 모두) `AVAILABLE_LOD_INCLUDES_STAT_ONLY` 모순 HOLD·`effectiveLodLevel=null`.
- 공유 자원 동일 메타 계약: receipt 결속 튜플에 `assetCategory`, 선언 `availableLodLevels`(집합 비교), 인스턴스당 `textureBytes`/`memoryBytes`를 추가. 같은 receipt·자산·generation·index 행끼리 메타가 다르면(예: bytes 1 vs 99,999,999, 선언 vs 누락 포함) 공유 행 전부 `LOAD_RECEIPT_TUPLE_CONFLICT` HOLD. 동일 메타만 receipt 공유 허용. 숫자 추정·타 행 값 추론 없음(선언값 그대로 비교, 실측 수치 보존), 실제 호스트 증거는 별도이며 `verified/applied=false` 유지.

QA: Batch9 전체 81/81 (LOD 회귀 24/24, DOT3 반례 2건 포함).
