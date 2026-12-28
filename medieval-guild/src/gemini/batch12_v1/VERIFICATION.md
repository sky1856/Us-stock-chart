# GEMINI Batch 12 (`batch12_v1`) — 독립 검증 기록 (미배선 · Draft 검수용 · `verified:false` / `applied:false`)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-27-1618`)로 수신한 제미나이(`@SSONG-HA`) 완성본
  `gemini_batch12_v1.zip` (19,466 bytes · 8파일 · sha256 `7d2481efa13cf17f2a25ddc1bcdee1eadbf63eb222f4eb2ff92ccd13298ac2a2` · `zipfile.testzip()` None)
- 수신: 2026-12-27 16:18 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-27-1618/received/0-gemini_batch12_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8114632103` (2026-12-27 16:15 KST · 박지훈 님 승인)
- 검증·Draft 등록: 2026-12-27 · base `main` `1361f62fe45f0505c58aa36cc01f7697f7f4ee34` (PR #867 `choco/batch22-sf3d` 머지 커밋 — `.glb` 12개 추가뿐 코드 변경 0줄)
- 직전 묶음: 제미나이 Batch 1~11 전부 Draft · 미머지 (Batch 11 = Draft PR #861 `choco/gemini-batch11-v1`)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** — 제미나이 원본 파일은 1바이트도 수정하지 않았습니다.
- 모든 모듈은 `applied:false · verified:false · requiresHostCas:true` 를 반환하며 본편 미배선 상태입니다(영속 host CAS 미연결).

## 묶음 구성 (zip 8파일 = 모듈 5 + QA 1 + README 1 + package.json 1)
1. `job_promotion_tree_v1.mjs` — 4직업 → 10갈래 고정 전직 트리(방패기사·광전사·창기사 / 레인저·명사수 / 현자·대마법사 / 암살자·혈조·검무사), 최종 전직, 전직 변경권/마을 NPC 리셋 정책
2. `skill_catalog_65_v1.mjs` — 스킬 65종 정규 카탈로그 (`10갈래 × 6종 = 60` + 공통 보조 오라 5종 `flame/frost/lightning/holy/venom`, 몸/발밑 전용 FX 분리)
3. `skill_book_rules_v1.mjs` — 타 직업 스킬책 차단(`reason:'wrong_class'`), 공통 보조 오라 5종 전 직업 허용, 중복 강화(레벨업)·필요 권수·배율 순수 함수
4. `skill_shop_drop_ledger_v1.mjs` — 마을 상점(일반/고급 기본 스킬책 + 전직 변경권) vs 필드/던전/보스 드랍(희귀~신화 + 보조 오라, 타 직업 드랍 허용) 분리 원장 및 NPC 판매
5. `shared_stash_ledger_v1.mjs` — 계정 공유 창고(부캐 연계) 순수 원장 (슬롯 상한 24/60, 중복 UID/txId 방어, JSON 스냅샷 직렬화/복원)
6. `qa/test_batch12.mjs` — 원본 QA (5 tests)
7. `README.md` — 제미나이 원본 문서 (무수정 · 배정 댓글 링크·Batch 11 리뷰 반영·미검증 한계 기재)
8. `package.json` — `{"type":"module"}` + `npm test` 스크립트 (**zip 동봉 확인** — Batch 11 zip 누락 지적 반영)

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `act1_combat.js` · `act1_hud_v3.*` · `assets/*` · `src/act2/*` · 기존 파일 **0줄 수정**, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch12_v1/` (신규 파일만 · Batch 11 `Draft PR #861` 과 동일 경로 규칙). `qa/isolation_check.sh origin/main` → ✅ 격리 OK.
- zip 구조 그대로 배치(루트 평면 + `qa/test_batch12.mjs`, 상대 import `../…_v1.mjs` 그대로 성립).
- **zip 8파일은 바이트 동일**(sha256 대조 완료 — 아래 표).
- 하네스 추가 파일 1개(원본 아님): `VERIFICATION.md` — 이 문서. (`package.json` 은 이번엔 zip 에 동봉되어 있음)

## 파일 (zip 8 + 하네스 1)
| 파일 | 크기 | sha256 앞 16 | 비고 |
|---|---|---|---|
| `job_promotion_tree_v1.mjs` | 13,731 B | `8a2f8cdcf4cc87c5` | zip 과 바이트 동일 |
| `shared_stash_ledger_v1.mjs` | 11,715 B | `c9df10d3195b4516` | zip 과 바이트 동일 |
| `skill_shop_drop_ledger_v1.mjs` | 9,928 B | `1638fca20c52fdad` | zip 과 바이트 동일 |
| `skill_catalog_65_v1.mjs` | 7,125 B | `b3022e7024d38567` | zip 과 바이트 동일 |
| `skill_book_rules_v1.mjs` | 6,524 B | `8230df428fe55118` | zip 과 바이트 동일 |
| `qa/test_batch12.mjs` | 8,536 B | `28fea03d106751fa` | 원본 QA · 바이트 동일(무수정) |
| `README.md` | 2,083 B | `10ea5af3680eec14` | 제미나이 원본 문서 · 바이트 동일 |
| `package.json` | 170 B | `a7a2a9d0be35484a` | zip 동봉 · 바이트 동일 (`"type":"module"`) |
| `VERIFICATION.md` | — | — | 하네스 추가 (이 문서) |

## QA 실행 · 결과 (Node v20.18.1 · `/workspace/work/tools/node20/bin/node`)
```bash
# zip 배치 그대로 (무수정)
node --test qa/test_batch12.mjs                                    # → 5/5 PASS
# 이 격리 폴더 배치
node --test medieval-guild/src/gemini/batch12_v1/qa/test_batch12.mjs  # → 5/5 PASS
```
| QA | 결과 |
|---|---|
| 원본 QA — zip 배치 무수정 · `node --test qa/test_batch12.mjs` | **5/5 PASS** (package.json 동봉으로 별도 플래그 불필요) |
| 격리 폴더 배치 QA · `node --test medieval-guild/src/gemini/batch12_v1/qa/test_batch12.mjs` | **5/5 PASS** |
| `package.json` `scripts.test` 동등 실행 (`node --test qa/test_batch12.mjs`) | **5/5 PASS** (휴대 런타임에 `npm` CLI 미포함이라 스크립트 명령을 직접 실행) |
| ESM 문법 검사 (`node --input-type=module --check` ×5모듈 + `node --check` QA) | 6/6 OK |
| 독립 반례·경계 프로브 (`work/batch12_verify/probe.mjs` · 원본 미수정 · 커밋 안 함) | **18,102/18,102 PASS · 0 FAIL** · 관찰 **37건** |
| 정적 안전 검사 (모듈 5파일 · 주석/문자열 제외 코드 기준) | **0건** — `eval`·`Function`·`require`·`import`·`fetch`·XHR/WebSocket/URL·`Math.random`·`document`/`window`/`globalThis`/`process`/`navigator`/`localStorage`·타이머·`Date`/`performance`/`console`·`node:`·`innerHTML`·`__proto__`·`new Proxy`/`Reflect`·`child_process`·`Buffer`·`this`·`export default`·`async/await/Promise`·`Object.assign`·`delete` 0. `Symbol` 은 own `Symbol.iterator` 가드만(총 4곳) |

- 원본 QA 5 tests: 전직 트리(4→10·잠금·최종 전직·변경권 리셋 정책) / 스킬 65종 카탈로그·FX 분리 / 스킬책 규칙(`wrong_class`·오라 허용·중복 강화) / 상점·드랍 분리·골드 오버플로·결정론 드랍 / 공유 창고(입금·중복·슬롯 상한·직렬화·복원·revoked Proxy).
- 독립 프로브 섹션별 PASS: promotion 829 · catalog 1,238 · book 710 · shop 14,077 · stash 441 · security 441 · common 366.

## 독립 프로브 핵심 (과제 지정 반례)
- **타 직업 스킬책 거부 `wrong_class`**: 4직업 × 타 직업 갈래 7종 = **28조합 전부** `{ok:false, reason:'wrong_class', error:'wrong_class', applied:false, verified:false, requiresHostCas:true}` · 동일 직업 갈래 10종 `class_match` · 분기 다른 책 `wrong_branch` · 미전직 캐릭터의 분기 전용서 `promotion_required` · 직업 공용서(`bookBranchId:null`) 허용.
- **공통 보조 오라 5종 전 직업 허용**: `aura_flame/frost/lightning/holy/venom` × 4직업 = **20조합 전부** `shared_aura_allowed`(미전직 포함) · `applySkillBook` 도 4직업 전부 학습 성공 · `listSharedAuras()` 5종 `sharedAllClasses:true`, `fxLayer:'character_body_feet_only'`, `separateFromWeaponFx:true`.
- **중복 강화 상한·음수·0**: `booksQty` 0/−1/101/1.5/문자열 → `invalid_books_qty` · `currentLevel` −1/11/1.5 → `invalid_current_level` · `maxLevel` 0/−1/11 → `invalid_max_level` · `storedDuplicates` −1/1001 → `invalid_stored_duplicates` · `revision` −1/1e9 → `revision_exhausted` · 최대 레벨 `already_max_level` · `currentLevel>maxLevel` `invalid_level_state` · 0→1권 학습 · 1→Lv10 46권 누적표(45권 Lv9+dup8 · 100권 Lv10+dup54) · `booksRequiredForNextLevel` 0→1, n→n · 배율 Lv1 1.00 → Lv10 2.08(+0.12/레벨).
- **상점 vs 드랍 분리**: 상점 3종(`book_common` 120G · `book_uncommon` 320G · `promotion_change_scroll` 1,500G)만 구매 허용 · 드랍 등급(`rare`~`mythic`)·스킬 id·오라 id → `NOT_SOLD_IN_SHOP` · 상점 등급(common/uncommon)은 어떤 드랍 풀에도 없음 · `field`=[rare] · `dungeon`=[rare,epic] · `boss`=[rare,epic,legendary,mythic] (각 300 seeds 전 풀 도달 확인) · 정확 골드 경계·부족 시 `INSUFFICIENT_GOLD` detail · 매도 상한 경계 `GOLD_OVERFLOW` · `__proto__`/`constructor`/`toString` 해시 키 차단.
- **전직 변경권 리셋**: 변경권 없음/문자열 `true`/NPC 아님 → `CHANGE_SCROLL_REQUIRED`/`VILLAGE_NPC_REQUIRED` · 같은 갈래 `SAME_BRANCH_NO_CHANGE` · 타 직업 갈래 `BRANCH_CLASS_MISMATCH` · 미전직 `NOT_YET_PROMOTED` · 허용 4직업 모든 (from→to) 쌍(동일 직업 3·2·2·3갈래 순열 = warrior 6 · archer 2 · mage 2 · rogue 6 = **16조합 × (tier1·tier2) 32케이스**) 상태 `promotionTier:1` 리셋 · `resetPolicy = { resetBranchSkills:true, resetStatAllocation:true, preserveSharedAuras:true, refundSkillPoints:true, preserveTier:false }` · 2차→변경 후 `advanceFinalPromotion` 재이행 시 새 갈래 `finalNameKo` 반환 · 연속 2회 변경 체인 tx 누적.
- **공유 창고 슬롯 상한·스냅샷 복원**: 슬롯 상한 1·3·24(기본)·60(하드) 만석 후 `STASH_FULL`(detail cap) · 출금 후 재입금 성공 · `maxSlots` 0/61 → `INVALID_MAX_SLOTS` · 중복 UID `DUPLICATE_ITEM_UID` · 중복 tx `DUPLICATE_TX_ID` · tx 원장 2048 `TX_LEDGER_FULL` · 직렬화 JSON = 상태 · `restoreSharedStash` 왕복 deep-equal · 변조 스냅샷(version·필드 누락·`maxSlots`·슬롯 초과·중복 uid·중복 tx·잘못된 qty/kind) 전부 거부 · JSON `__proto__` 키 무해 · 512,000자 경계.
- **`getter`·revoked `Proxy` 트랩 fail-closed**: 65개 own getter 벡터 전수 **실행 0회**로 `ACCESSOR_PROPERTY_FORBIDDEN` · revoked Proxy → `INVALID_INPUT`/`INVALID_STATE`(catalog 문자열 인자 `INVALID_SKILL_ID`/`INVALID_BRANCH_ID`, `restoreSharedStash` `INVALID_SNAPSHOT_JSON`) · `getPrototypeOf` 트랩 → `INVALID_INPUT` · `getOwnPropertyDescriptor` 트랩 → `PROXY_OR_TRAP_ERROR` · `get`/`has`/`ownKeys` 트랩은 **호출 0회**(descriptor 전용 읽기) · 배열 Proxy `getOwnPropertyDescriptor` 트랩 `PROXY_OR_TRAP_ERROR` · 배열 요소 getter 0호출 · sparse/custom `Symbol.iterator`/중복/길이 초과 거부 · `toString`/`valueOf`/`Symbol.toPrimitive` 강제변환 0회 · 비-plain(클래스·Date·Map·Set·RegExp·Error·상속·배열·원시) 거부 · `Object.create(null)` 허용 · 프로토타입 오염 0 · 반환 deepFreeze · 입력과 참조 분리 · 50회 결정성.

## 관찰 · 보완 포인트 37건 (원본 미수정 · `@MUSE` 보완 인계 후보)

### 1) skill_book_rules_v1 — ⚠️ 보완 권장 (핵심)
- ⚠️ **`BK-01` 화이트리스트 대조 없음** — `canUseSkillBook` 은 `characterClass === bookBaseClass` 동등성만 검사. `characterClass:'paladin'` = `bookBaseClass:'paladin'`, 존재하지 않는 `bookBranchId:'x'` = `characterBranch:'x'` 도 `class_match` 통과. `skill_catalog_65_v1`(스킬 id)이나 `PROMOTION_BRANCHES`/`BASE_CLASSES` 허용 id 검증 추가 권장.
- ⚠️ **`BK-02` `isSharedAura` 불리언을 호출자 값만 신뢰** — 타 직업 전용서(`bookBaseClass:'mage'`, `bookBranchId:'archmage'`)를 `isSharedAura:true` 로 넘기면 warrior 도 `shared_aura_allowed` 통과. `skillId → SKILL_CATALOG.sharedAllClasses` 교차 검증 없음(입력에 skillId 자체가 없음).
- **`BK-03`** `characterClass` 임의 문자열 + `isSharedAura:true` 도 허용(공통 오라 경로 직업 미검증). `BK-04` `bookBranchId` 키 누락(undefined)은 직업 공용서로 통과, own 속성 `undefined` 는 `invalid_book_branch` — 미세한 의미 차이.
- ⚠️ **`BK-05` `storedDuplicates` 상한(1000) 미클램프** — 입력 1000 + `booksQty` 100 → `storedDuplicates` **1099**(maxLevel 1) / **1055**(Lv10) 반환. 반환 state 재투입 시 `invalid_stored_duplicates`(이미 최대 레벨 state 라 실사용 영향은 작음 · 위조 세이브 시 `already_max_level` 대신 이 코드).
- **`BK-06`** `applySkillBook` 은 `maxLevel` 을 호출자 값으로만 받고 카탈로그(`legendary` 5 · 그 외 10)를 조회하지 않음. `MAX_SKILL_LEVEL_RARE=5` 상수는 export 되나 로직 미사용(카탈로그 legendary maxLevel 5 와 값 일치). **`BK-07`** `booksRequiredForNextLevel(10)` 은 기본 상한 레벨(10)에서도 10을 반환(maxLevel 인자 없음). **`BK-08`** 실패 코드 세분화 양호(음수·비정수 revision 도 `revision_exhausted`).

### 2) skill_shop_drop_ledger_v1 — ⚠️ 보완 권장
- ⚠️ **`SD-02` boss 드랍 `mythic` 이 카탈로그에 없음** — boss 풀에 `mythic` 포함(seed 6 등 실제 산출)이지만 `skill_catalog_65_v1` 65종 최고 등급은 `legendary`(스킬 3등급 rare/epic/legendary · 오라 rare/epic/legendary). `rarity:'mythic'` 드랍을 매핑할 신화 스킬·오라가 0종. boss 풀에서 mythic 제외하거나 신화 스킬 정의 필요. `SD-05` `sellBookToNpc` 매도표에도 `mythic` 3,200G 존재.
- **`SD-03`** `rollDropBook` 은 등급(rarity)만 반환하고 실제 스킬 id(갈래 6종 중 1종)를 고르지 않음 — 호스트 매핑 필요. `txId` 는 결과에 echo 만 하고 원장(`consumedTxIds`) 대조 없음(순수 roll · 중복 tx 차단 없음).
- **`SD-04`** 구매 `GOLD_OVERFLOW` 분기는 카탈로그 최고가 1,500G × 999 = 1,498,500G 로 `MAX_GOLD`(999,999,999)에 못 미쳐 도달 불가한 방어 분기(매도에서는 실제 동작). **`SD-06`** 매도 등급 조회는 `hasOwnProperty` 로 `__proto__`/`constructor`/`toString` 차단 확인.
- **`SD-01` / `SD-07`** 상점 3종만 구매 가능·드랍 등급은 `NOT_SOLD_IN_SHOP` 분리 확인. 300 seeds 분포: field=rare · dungeon=rare/epic · boss=rare/epic/legendary/mythic 전 풀 도달.

### 3) skill_catalog_65_v1 — 카탈로그 구성 ✓ · 표시명 ⚠️
- ✅ **`CT-01`** 65종 구성(10갈래 × 6 = 60 + 오라 5) · 갈래별 등급 순서 [common, common, uncommon, rare, epic, legendary] · source [shop×3, drop×3] · `maxLevel` 전설 5 / 그 외 10.
- ⚠️ **`CT-03` 명칭 대조** — `notes/darksalt-skill-catalog.md` 초안 스킬명 65개 중 모듈 `nameKo` 와 완전 일치 **3개**(철벽 태세 · 조준 사격 · 급소 찌르기)뿐. 예: 노트 "방패 가격"↔모듈 "방패 강타", "대지 가르기"↔"묵직한 내려베기", "화염의 가호"↔"화염 보조 오라". 모듈 고유명 62개 — 배선 시 스킬 id↔표시명·역할 매핑표 필요(노트는 초안·id 없음).
- ⚠️ **`CT-04` / `PM-01` 2차 전직 표시명** — 노트 초안(성기사·파멸기사·용기사·순찰자·명사수·현자·대마법사·암살자·혈조·검무사) vs 모듈 `finalNameKo`(성벽 수호기사·혈풍의 파쇄자·철창의 선봉장·바람추적 사냥꾼·철시위 저격수·비전 서고장·별빛 대현자·그림자 송곳니·붉은 발톱·쌍인 무희): 완전 일치 **0/10**. 갈래 id 10종은 배정 공지 문구와 일치.
- ⚠️ **`CT-02` 오라 source** — 공통 보조 오라 5종 `source` 전부 `drop`(rare 2 · epic 2 · legendary 1). 노트 초안은 오라를 "드랍·상점 혼합"으로 기술 — 상점 판매(예: 화염의 가호) 계획이 있으면 `source`·`SHOP_CATALOG` 확장 필요.

### 4) job_promotion_tree_v1 — 동작 ✓ · 관찰
- ✅ 10갈래 id·직업 배분(3/2/2/3) · 갈래별 `weaponLine` 10종 · `tier 1 / finalTier 2` · 최종 전직 `meetsQuestRequirement` 불리언 필수 · 잠금 · tx 원장(2048·중복·`DUPLICATE_ARRAY_ELEMENT`) · 리비전 상한 · 상태 불일치(`INCONSISTENT_TIER_0`/`INCONSISTENT_PROMOTED_STATE`) 차단.
- **`PM-02`** `changePromotionWithScroll` 는 2차 전직 상태에서도 변경 허용하되 `promotionTier:1` 로 내림(`preserveTier:false`, 2차 전직 재수행). **`PM-03`** 변경권은 `hasChangeScroll:true` 확인만 하고 소비(차감)·잔량 반환 없음 — 호스트가 1장 차감. **`PM-05`** `resetPolicy` 필드는 반환하나 실제 스킬/스탯 리셋 실행은 호스트 몫.
- **`PM-04`** `consumedTxIds` 중복 오류 코드가 job 은 `DUPLICATE_ARRAY_ELEMENT`, shop/stash 는 `DUPLICATE_TX_ID` — 모듈 간 코드명 불일치.

### 5) shared_stash_ledger_v1 — 동작 ✓ · 관찰
- ✅ 슬롯 24/60 · 4 kind(`skill_book`·`aura_book`·`equipment`·`consumable`) · 중복 UID/tx · 스냅샷 왕복 · 변조 거부.
- **`ST-01`** `validateItem` 은 6필드만 검증·보존 — 알 수 없는 `itemId`·`targetClass:'paladin'` 도 통과, `skill_catalog_65_v1`/`SHOP_CATALOG` 대조 없음, `kind:'aura_book'` ↔ `targetClass:null` 강제 없음.
- **`ST-02`** 중복 검사 순서 `DUPLICATE_TX_ID` → `TX_LEDGER_FULL` → `REVISION_EXHAUSTED` → `DUPLICATE_ITEM_UID` → `STASH_FULL`(tx 가 uid 보다 먼저). **`ST-03`** `withdrawnBy` 임의 문자열 허용(타 직업 출고 허용은 부캐 공유 설계 의도와 일치, 캐릭터 대조 없음). **`ST-04`** 스냅샷 미지의 여분 키는 조용히 버림 · `targetClass` 생략은 `null` 보정.

### 6) 공통 · 보안 (CM/SEC)
- **`CM-00`** 5모듈 모두 `MODULE_VERSION '1.0.0'` 만(`MODULE_ID` 없음 · Batch 11 동일) · default export 없음 · export 상수/배열/중첩 객체 전부 freeze. **`CM-04`** 정적 순수성 통과(코드 기준 0 import · 0 URL · 0 `Math.random` · 0 DOM/타이머/Date/console/Proxy/Reflect/eval/Function). `package.json` 동봉 확인(`"type":"module"` · `scripts.test`).
- **`SEC-01`** own getter 65벡터 전수 실행 0회 차단. **`SEC-02`** Proxy 트랩 fail-closed · `get`/`has`/`ownKeys` 트랩 호출 0회. **`SEC-03`** 비열거 own data 속성도 유효 필드로 읽힘(허용) · own getter 은 enumerable 무관 차단. **`SEC-04`** deepFreeze · 입력과 참조 분리 · 50회 결정성.

## 검증하지 못한 것
- 본편 미배선이라 브라우저·실기기·WebGL/UI 동작은 해당 없음(미검증).
- 본편에 전직·스킬책·공유 창고 런타임/`act1.html` 연동 코드가 없어 런타임 대조 불가(배정 공지·`notes/darksalt-skill-catalog.md` 초안 기준 대조만 수행).
- 휴대 Node v20.18.1 런타임에 `npm` CLI 가 없어 `npm test` 는 `scripts.test` 명령(`node --test qa/test_batch12.mjs`) 직접 실행으로 대체 확인.
- 영속 host CAS·저장소 연동은 모듈 범위 밖(`requiresHostCas:true`).
- PR #1 인계 코멘트는 본 Draft PR 등록 후 CHOCO가 게시 · 송정우 님 피클 회신은 메인 처리.

## v1.1.0 보완 (MUSE, DOT 8115139547)
- QA 5/5 (반례 묶음 포함), 모듈별 자체 프로브 promotion 72 · book 68 · shop 43(1500 seed) · stash 98 · catalog 전수.
- Draft 유지, 본편 미배선, host CAS/실기기 미검증, verified/applied=false.

## v1.3.0 보완 (MUSE, DOT 8124306156 P1 3건 · 로컬 작업)
- 기준: Draft #868 exact head `d2fa0c334470eb2c0915b5888bc58fb4b7535245` 로컬 사본에서만 작업, 본편 0줄, 머지 금지 유지.
- 반례 재현(수정 전): `sk_ranger_snap_shot`+`characterClass:'ranger'` → `invalid_character_class` / 선택권 전환 API 없음 / `applySkillBook` itemUid 1개+`booksQty:100` → aura_flame Lv5·dup89·소비 100 후보 생성. 수정 후 셋 다 뒤집힘을 QA로 고정.
- P1-1: `ranger`↔`archer` 단일 매핑 정본을 `job_promotion_tree_v1.mjs`에 두고 카탈로그·스킬책·상점/드랍·창고가 import. 전직/구매/드랍/매도/창고/학습 왕복 QA + 호스트형 증거·state 표기 프로브 통과.
- P1-2: `redeemSkillBookChoice` 추가(1 UID·1권·1회, 정본 등급/스킬 선택, 영수증·소비/생산 결속 CAS 후보, `applied:false`). 구매→창고→출고→전환→학습/매도 왕복과 타 등급·오라·스택·증거 위조·재사용 거부 QA.
- P1-3: 책 전 종류 1 UID=1권 통일(창고 선택권 maxQty 1, 구매 `requiredItemUidCount`). `applySkillBook`은 UID 개수=권수+호스트 원장 `inventoryEvidence` 필수, 미보유/부족/소비 UID 차단, 만렙 초과분 UID 단위 반환(오라 100권 → 소비 11·반환 89·dup 0), 이미 만렙 `already_max_level` 유지.
- QA: `node --test qa/test_batch12.mjs` 7/7 PASS (기존 4 + P1 3건), 독립 sibling 프로브 29/29 PASS (로컬 /tmp, 커밋 안 함).
- 미검증: host CAS 실연결·본편 배선·실기기·구 state 마이그레이션. `verified:false`/`applied:false` 유지.

## v1.4.0 보완 (MUSE, DOT 8126861781 P1 2건 · 로컬 작업)
- 기준: Draft #868 exact head `4a6c3420b63980d0db564e19333fd76ff92169ae` 로컬 사본(shop blob SHA 대조), 본편 0줄, 머지 금지 유지.
- 반례 재현(수정 전): 변경권 2개 구매(stackAllowed=true)→창고 단일 UID qty2 입출고 성공→NPC 매도 qty2 단일 UID `ITEM_UID_COUNT_MISMATCH` / `sellBookToNpc({itemId:'book_common',qty:1,itemUid:'nonexistent',...})` → ok:true, goldGained=40, evidenceComplete=true.
- P1-1: 스택 소모품 계약 분리(구매 분할 `stackQtys`, 창고 합치기/부분 출고 신규 UID 분리, 매도 부분 소비 remainingQty, 전직 변경 스택 계보 owned→remaining). 책 1 UID=1권 유지.
- P1-2: 매도 권위 재고 스냅샷 exact 증거 필수, 위조 가족(미보유/계정/캐릭터/item/kind/revision/소비/위치/수량/여분·누락 필드/getter/tx 충돌) 거부 QA. 선택권→책 전환 UID 매도는 전환 영수증 결속 시 허용.
- QA: `node --test qa/test_batch12.mjs` 8/8 PASS (기존 7 + v1.4.0 P1 1건 묶음).
- 미검증: host CAS 실연결·본편 배선·실기기. `verified:false`/`applied:false` 유지.

## v1.5.0 보완 (MUSE, DOT 8133324532 조건부 HOLD 1건 · 로컬 작업)
- 기준: Draft #868 exact head `859cef1ce5e6244759afc8f0133ed31d498c08d5` 로컬 사본, 본편 0줄, 머지 금지 유지.
- 반례 재현(수정 전): 동일 UID 변경권 3장 → 전직 소비 잔2 → NPC 매도 잔1 → 남은 1장 전직 변경이 직전 잔량=현재 보유량 강제로 `SCROLL_ALREADY_CONSUMED` 거부.
- 수정: 외부 전이 영수증 체인(`externalTransitions`)으로 매도/창고 입출고/구매/드랍의 정당한 보유량 변화를 결속하고, 무영수증 위조 증가/감소·체인 공백·kind 부호 불일치·순변화 0 우회·영수증 재사용·종단 UID 부활은 거부. 계보는 history에 기록돼 재로드 재도출·변조 검출까지 이어진다.
- QA: `node --test qa/test_batch12.mjs` 9/9 PASS (기존 8 + v1.5.0 혼합 경로 3→2→1→0 묶음).
- 미검증: host CAS/재고 원장 실연결·본편 배선·실기기. `verified:false`/`applied:false` 유지.

## v1.6.0 보완 (MUSE, DOT 8134072611 마지막 P1 · 로컬 작업)
- 기준: Draft #868 exact head `43eea18065bbdf3d673aaa0f0c57b41f24fa6950` 로컬 사본, 본편 0줄, Draft 유지, 머지 금지.
- 반례 재현(수정 전): 전직 잔2에서 `npc_sale` 2→0 뒤 `shop_purchase` 0→1을 같은 UID로 결속하면 성공(부활). 동일 수량 왕복 2→1→2는 영수증을 붙여도 `SCROLL_QTY_LINEAGE_NET_ZERO`로 거부되고, 영수증을 생략하면 보유2 그대로 성공해 왕복을 숨길 수 있었다.
- 수정: (1) `npc_sale`→0은 UID 종단 소비(`SCROLL_UID_TERMINALLY_SOLD`, 새 구매는 신규 UID). (2) `stash_deposit`→0 뒤 복귀는 `stash_withdraw` 창고 영수증만 허용, 영수증 없음/구매·드랍 0 경계 부활 거부. (3) 왕복(2→1→2)은 영수증 체인+UID 스택 원장 revision 결속(영수증별 `ledgerRevisionBefore/After`, 증거 `externalLedgerRevision`=`hostContext.hostScrollLedgerRevision` 최신값, 직전 기록 `scrollExternalLedgerRevision`에서 연속)으로 허용하고, 생략 시 최신 revision 불일치로 거부. 구형 증거 형태 거부, history 재도출·변조 검출·v1.5.0 state 업그레이드 포함.
- QA: `node --test qa/test_batch12.mjs` 10/10 PASS (기존 9 + v1.6.0 P1 묶음: 완전 매도 부활 3종 거부·신규 UID 허용·창고 복귀/전량 복귀·무영수증/0 경계 거부·왕복 허용/생략·revision 공백·stale·끝점 불일치·구형 형태 거부·위조 증가/감소·영수증 재사용·재로드/변조·업그레이드 회귀).
- 미검증: host 권위 원장/CAS 실연결·본편 배선·실기기. `verified:false`/`applied:false` 유지. 모듈 QA 통과는 머지 승인 아님.
