# Dark Salt — GEMINI Batch 12 (`batch12_v1`)

순수 ESM 데이터·로직 모듈 5종 (외부 의존성 0 · import 0 · `Math.random` 미사용 · `package.json` 동봉).
배정 댓글: `https://github.com/sky1856/Us-stock-chart/pull/1#issuecomment-8114632103` (2026-12-27 16:15 KST, 박지훈 님 승인).

## 포함 파일
1. `job_promotion_tree_v1.mjs` — 4직업 → 10갈래 고정 전직 트리(방패기사·광전사·창기사 / 레인저·명사수 / 현자·대마법사 / 암살자·혈조·검무사), 최종 전직, 전직 변경권/마을 NPC 리셋 정책
2. `skill_catalog_65_v1.mjs` — 스킬 65종 정규 카탈로그 (`10갈래 × 6종 = 60` + 공통 보조 오라 `5종` `flame/frost/lightning/holy/venom`, 몸/발밑 전용 FX 분리)
3. `skill_book_rules_v1.mjs` — 타 직업 스킬책 사용 차단(`reason: 'wrong_class'`), 공통 보조 오라 5종 전 직업 허용, 중복 강화(레벨업)·필요 권수·배율 계산 순수 함수
4. `skill_shop_drop_ledger_v1.mjs` — 마을 상점(일반/고급 기본 스킬책 + 전직 변경권) vs 필드/던전/보스 드랍(희귀~신화 + 보조 오라, 타 직업 드랍 허용) 분리 원장 및 NPC 판매
5. `shared_stash_ledger_v1.mjs` — 계정 공유 창고(부캐 연계) 순수 원장 (슬롯 상한, 중복 UID/txId 방어, JSON 스냅샷 직렬화/복원)
6. `package.json`, `qa/test_batch12.mjs`, `README.md`

## Batch 11 리뷰 반영 (보안/견고성)
- `safeIsPlainObject`의 `Array.isArray` 호출을 `try/catch` 내부로 이동 → **revoked Proxy**에서도 예외 전파 없이 fail-closed.
- `toString`/`valueOf` 강제변환 차단(`typeof === 'string'` 선검증).
- 모든 외부 객체·배열 요소에 `Object.getOwnPropertyDescriptor` own data descriptor 스냅샷 적용 (getter 0호출).
- 모든 상태 변경 반환값에 `applied: false, verified: false, requiresHostCas: true` 명시.

## 실행
```bash
npm test
# 또는 node --test qa/test_batch12.mjs
```

## 미검증 한계
- 본편(`act1.html` 등) 미배선·실기기 미검증, 영속 host CAS 미연결.

## v1.1.0 (DOT 8115139547 보완)
- 5종 MODULE_ID/1.1.0. 전이·구매·매도·창고는 hostCasCandidate(applied:false, verified:false) 후보만 반환, 실제 적용은 호스트 CAS.
- skillId/itemId 정본 도출, mythic 정본 없음(드랍·매도 제거), 드랍은 실제 skillId 반환.
- 전직 위조 state, isSharedAura 위조, storedDuplicates 상한, 창고 계정/캐릭터 결속·복원 기대값 검증.

## v1.2.0 (DOT 8122860344 통합 반례 보완)
- 단일 canonical item 계약: 갈래 60종 `skill_book:<skillId>`, 오라 5종 `aura_book:<skillId>`, 선택권 `skill_book_choice:common|uncommon`(skillId=null, 확정 시 canonical 교체). 구매/드랍/매도/창고/학습 전 구간 itemId·kind·skillId 보존, 65종 왕복 QA.
- 전직: 정본 questId·영수증 소유/소비·host history 재도출·NPC 거리 증거 결속. 타 갈래 퀘스트·branch/revision 위조 거부.
- 학습: 도달 불가능 level/dup 상태 거부, 이전 상태·재고 CAS 후보 결속.
- 창고 복원: 권위 `expectedStateDigest`(또는 슬롯+아이템 기대값) 필수, 내용 변조 거부. 구 스냅샷 마이그레이션은 호스트 책임.
- 전부 applied:false/verified:false, 실제 host CAS·본편 배선·실기기 미검증.

## v1.3.0 (DOT 8124306156 P1 3건)
- P1-1 직업 매핑: 호스트 정본 `ranger` ↔ 모듈 내부 `archer` 단일 매핑 정본은 `job_promotion_tree_v1.mjs`의 `HOST_CLASS_TO_MODULE_CLASS`/`MODULE_CLASS_TO_HOST_CLASS`(+`toModuleClassId`/`toHostClassId`/`HOST_BASE_CLASSES`) 하나뿐이며 전 모듈이 import/재노출한다. 나머지 3직업(warrior/mage/rogue)은 항등. 전직(create/list/증거/state)·카탈로그 항목·구매/드랍 필터/매도·창고 targetClass·학습 characterClass 전부 호스트형 `ranger` 입력을 받아 정규화하고, 반환은 모듈형(`baseClass:'archer'`)과 호스트형(`hostBaseClass:'ranger'`)을 함께 싣는다. `sk_ranger_snap_shot`+`characterClass:'ranger'`+branch `ranger` 학습 가능.
- P1-2 선택권 전환: `redeemSkillBookChoice`(별칭 `convertSkillBookChoice`, `skill_book_rules_v1` 정의·`skill_shop_drop_ledger_v1` 재노출)가 `book_common`/`skill_book_choice:common`(uncommon 동일) 1 UID·1권·1회를 같은 등급 상점 갈래 스킬의 canonical 책으로 바꾸는 CAS 후보+영수증(`receiptId`/`txId`/소비·생산 UID 결속, `applied:false`)을 만든다. 호스트 원장 증거(소유·미소비·qty=1) 필수, 타 등급/오라/스택/소비 원장 재사용 거부.
- P1-3 UID/스택 통일: 모든 책(`skill_book`/`aura_book`/`skill_book_choice`)은 1 UID = 1권, 스택 금지(창고 선택권 `maxQty` 99→1, 구매 후보 `requiredItemUidCount=qty`). `applySkillBook`은 `itemUids` 개수=`booksQty`와 호스트 원장 `inventoryEvidence`(소유·미소비 UID 목록) 필수 — 미보유/수량 부족/소비된 UID는 후보 없음. 만렙 초과분은 dup로 잠그지 않고 `booksReturned`/`returnedItemUids`로 미소비 반환(예: 오라 Lv0+100권 → Lv5, 소비 11, 반환 89, dup 0). 이미 만렙 재투입은 `already_max_level` 거부 유지.
- 전부 `applied:false`/`verified:false`, 실제 host CAS·본편 배선·실기기 미검증. 구 버전 state/스냅샷 마이그레이션은 호스트 책임.

## v1.4.0 (DOT 8126861781 P1 2건)
- P1-1 스택 소모품 분기: `promotion_change_scroll`은 책이 아닌 스택 소모품(`stackable_consumable`, 단일 스택 상한 99). 구매 qty는 `stackQtys`(예: 166→99+67)·`requiredItemUidCount=ceil(qty/99)`로 분할 발행 계약을 명시하고, 창고 입고/합치기(같은 UID 합계 99 이내)/부분 출고(잔량은 원래 UID, 출고분은 호스트 발행 `withdrawnItemUid`로 분리)·NPC 부분 매도·전직 변경 사용(보유 2→1→0, 잔량 0에서만 종단 소비)이 같은 UID·수량 계보로 이어진다. 책/선택권은 계속 1 UID = 1권, 스택 매도 불가.
- P1-2 매도 권위 증거: `sellBookToNpc`는 호스트 원장 `inventoryEvidence`(accountId/characterId/canonical itemId/skillId/kind/itemUid/itemUids/ownedQty/observedRevision/consumed=false/previousItemId/transitionReceiptId/location='inventory', exact 필드)를 필수로 요구한다. 미보유·수량 부족·이미 소비·계정/캐릭터/revision/item 불일치는 후보 없음, `evidenceComplete`는 검증 통과 후에만 true. 선택권→책 전환 UID는 `previousItemId`+`transitionReceiptId`로 구분해 정상 매도를 막지 않고, 전환 영수증 없는 이전 타입 주장은 거부한다. 호스트 CAS는 UID 소진/스택 차감+금화 증가를 같은 tx로 원자 적용해야 한다.
- 선택권 전환 증거 `ownedQty`는 소유 총수(>=1)로 정정(2개 소유 시 전환 가능). v1.3.0 전직/창고 state는 검증 후 v1.4.0으로 올려 수용한다.
- 전부 `applied:false`/`verified:false`, 실제 host CAS·본편 배선·실기기 미검증.

## v1.5.0 (DOT 8133324532 조건부 HOLD 1건)
- 변경권 스택 외부 전이 계보: 같은 UID 3장 → 전직 소비(잔2) → NPC 1장 매도(잔1) → 마지막 1장 전직 변경(잔0) 혼합 경로 허용. 직전 전직 잔량과 현재 보유량이 다르면 `scrollEvidence.externalTransitions`에 호스트 재고 원장 전이 영수증 체인(`receiptId/kind/accountId/characterId/itemUid/itemId/qtyBefore/qtyAfter/deltaQty`, kind 부호·체인 연속성·영수증 1회 사용)이 필수이며, 무영수증 증가/감소·체인 공백·부호 불일치·순변화 0 우회·영수증 재사용은 거부한다. 잔량 0 종단 소비 UID는 구매 영수증으로도 되살릴 수 없다.
- 계보 영수증은 history `scrollExternalTransitions`에 기록돼 재로드 재도출에서도 검증되고, `hostCasCandidate.scrollExternalTransitionReceiptIds`로 호스트가 자기 원장에서 각 영수증을 정확히 한 번 대조·소비해야 한다. v1.4.0/v1.3.0 전직·창고 state는 검증 후 v1.5.0으로 올려 수용한다.
- 전부 `applied:false`/`verified:false`, 실제 host CAS·본편 배선·실기기 미검증.

## v1.6.0 (DOT 8134072611 마지막 P1)
- 완전 매도 종단: `npc_sale`로 보유량이 0이 되면 그 UID는 종단 소비다. 같은 UID로 `shop_purchase`/`stash_withdraw`/`drop_grant` 어떤 증가 영수증을 붙여도 `SCROLL_UID_TERMINALLY_SOLD`로 거부하고, 새 구매는 신규 UID가 필수다.
- 창고 0 경계: `stash_deposit` 2→0은 캐릭터 보유량만 0이므로 종단이 아니다. 단 0에서의 증가는 직전 입고에 이은 `stash_withdraw`(실제 창고 영수증)만 허용하며, 영수증 없으면 `SCROLL_QTY_LINEAGE_REQUIRED`, 구매/드랍으로 0을 건너뛰면 `SCROLL_UID_ZERO_RESURRECTION_FORBIDDEN`으로 거부한다.
- 동일 수량 왕복·revision 결속: 잔2→`npc_sale` 1→`shop_purchase` 2 같은 왕복도 정상 전이로 허용하되 영수증 체인 선언이 필수다. 각 영수증은 해당 UID 스택 원장 revision 구간(`ledgerRevisionBefore`/`ledgerRevisionAfter`, 스택별 revision이며 그 스택의 외부 전이마다 전진)을 싣고, `scrollEvidence.externalLedgerRevision`은 `hostContext.hostScrollLedgerRevision`(호스트가 자기 원장에서 읽은 그 스택 최신 revision)과 같아야 하며, 체인은 직전 전직 기록 `scrollExternalLedgerRevision`에서 최신 revision까지 끊김 없이 이어져야 한다. 전이가 없으면 빈 체인+revision 불변이어야 하므로 왕복을 영수증 생략으로 숨기면 `SCROLL_LEDGER_REVISION_MISMATCH`로 거부된다. 구형 증거 형태는 받지 않는다. `hostCasCandidate`는 prior/latest revision·전이 수·영수증 id 목록을 실어 호스트가 자기 원장에서 정확히 한 번 대조·소비하게 한다.
- v1.5.0/v1.4.0/v1.3.0 전직·창고 state는 검증 후 v1.6.0으로 올려 수용하되, 완전 매도 후 부활 체인이 든 이력은 재도출에서 거부된다.
- 전부 `applied:false`/`verified:false`, 실제 host 권위 원장/CAS·본편 배선·실기기 미검증.
