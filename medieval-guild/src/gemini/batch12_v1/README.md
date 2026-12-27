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
