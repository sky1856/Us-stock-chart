# GEMINI 전투·AI 5종 묶음 v1 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `darksalt_gemini_ai_combat_5pack_v1.zip` (17,681 bytes · 10파일 · sha256 `07840df7b3690ced6d6df01573aff4157756ca5094c193e155f51f241b7d3909`)
- 배정: PR #1 댓글 `issuecomment-8060553139` (2026-12-25 17:06 KST · 전투·AI 특화 신규 순수 모듈 5종)
- 수신: 2026-12-25 20:03 KST · 코드 검토·QA·Draft 등록: 2026-12-25

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` / `index.html` / `viewer-apose.html` / `src/act1/*` / `src/v2/*` 무수정, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/ai_combat_5pack_v1/`
- 제미나이 원본 10파일은 **바이트 동일(무수정)**. 하네스용으로 추가한 파일은 `package.json`(`type: module` — 이 폴더 한정)과 이 `README.md` 2개뿐.
- `modules/`와 `qa/`의 상대 import(`../modules/...`)를 그대로 유지하기 위해 묶음 폴더 안에 원래 구조를 보존했다.

## 파일 (10 + 2)
| 원본 경로 | 이 폴더 | 크기 |
|---|---|---|
| `medieval-guild/modules/ai_monster_fsm_v1.js` | `modules/ai_monster_fsm_v1.js` | 14,308 B |
| `medieval-guild/modules/ai_boss_father_v1.js` | `modules/ai_boss_father_v1.js` | 9,223 B |
| `medieval-guild/modules/ai_squad_tactics_v1.js` | `modules/ai_squad_tactics_v1.js` | 7,349 B |
| `medieval-guild/modules/combat_balance_sim_v1.js` | `modules/combat_balance_sim_v1.js` | 5,559 B |
| `medieval-guild/modules/npc_daily_schedule_v1.js` | `modules/npc_daily_schedule_v1.js` | 5,492 B |
| `medieval-guild/qa/test_ai_monster_fsm_v1.mjs` | `qa/test_ai_monster_fsm_v1.mjs` | 3,731 B |
| `medieval-guild/qa/test_ai_boss_father_v1.mjs` | `qa/test_ai_boss_father_v1.mjs` | 3,306 B |
| `medieval-guild/qa/test_ai_squad_tactics_v1.mjs` | `qa/test_ai_squad_tactics_v1.mjs` | 2,494 B |
| `medieval-guild/qa/test_combat_balance_sim_v1.mjs` | `qa/test_combat_balance_sim_v1.mjs` | 1,549 B |
| `medieval-guild/qa/test_npc_daily_schedule_v1.mjs` | `qa/test_npc_daily_schedule_v1.mjs` | 2,090 B |

## QA 실행 · 결과 (Node v20.18.1)
```bash
node medieval-guild/src/gemini/ai_combat_5pack_v1/qa/test_ai_monster_fsm_v1.mjs
# ... 나머지 4개 동일 (package.json type:module 덕분에 --experimental-default-type 불필요)
```
| QA | 결과 |
|---|---|
| `test_ai_monster_fsm_v1.mjs` | **6/6 PASS** |
| `test_ai_boss_father_v1.mjs` | **4/4 PASS** |
| `test_ai_squad_tactics_v1.mjs` | **5/5 PASS** |
| `test_combat_balance_sim_v1.mjs` | **4/4 PASS** |
| `test_npc_daily_schedule_v1.mjs` | **4/4 PASS** |
| 합계 | **23/23 PASS** |

정적 안전 스캔(모듈 5파일): import 0 · `fetch`/XHR/WebSocket 0 · `eval`/`Function` 0 · `document`/`window`/`localStorage`/`process` 0 · URL 0 · `Math.random`/`Date.now`/타이머 0. 전부 순수 함수 + 시드 PRNG(Mulberry32) + `deepFreeze` 출력, 입력 getter는 실행하지 않고 `ACCESSOR_FORBIDDEN`로 fail-closed.

## 현재 본편(v93 《꺼져가는 등불의 순례》) 계약 대조 — 배선 전 다룰 것
> 아래는 이 PR에서 수정하지 않은 **관찰 기록**이다(원본 무수정 원칙). 본편 배선 PR에서 어댑터/계약 정렬 필요.

1. **`ai_monster_fsm_v1`** — 몬스터 이름 3종(들개·잿빛 슬라임·들판 도적) 일치. 단 게임 `ACT1.MONSTERS` 키는 `dog`/`slime`/`bandit` → 모듈 `wild_dog`/`ash_slime`/`field_bandit` **id 매핑 필요**. 수치도 독립 설계값(HP 75/90/135 vs 게임 34/48/86 · aggro 9.0/7.0/10.5 vs 8.5/7.5/9.5 · attackRange 2.1/1.8/2.4 vs 1.7/1.65/1.9 · moveSpeed 5.2/2.8/4.1 vs 4.25/2.65/3.7). `scout_captain`(Lv 미상 보스형)은 게임 데이터에 없음.
2. **`ai_boss_father_v1`** — 2페이즈 · `Lv 45` · 불꽃 오라 정화 골격 일치. 불일치 2건:
   - `PHASE2_HP_RATIO = 0.55`(55%) vs 마스터 기획서 「보스 2페이즈: **HP 50%** 시 전환」 → `0.50` 정렬 필요.
   - `attemptDawnPurify`가 `weaponId === 'dawn_greatsword'` **하드코딩** → 마스터 기획서·`ACT1.HEIRLOOM`의 Lv45 유품은 4직업별(여명의 대성검·대성지팡이·쌍성검·대성궁) → 법사·도적·궁수는 정화 불가. 4직업 매핑/플래그 필요.
   - `BOSS_MAX_HP = 12000` · `PURIFY_MAX_CHARGES = 3` · 정화 창 4.0s · 패턴 배율은 기획서 미규정(제미나이 설계값, DOT 밸런스 검토 대상). `slain_victory`(HP 0) / `purified_victory`(정화 3회) 분기는 정상.
3. **`ai_squad_tactics_v1`** — `TACTIC_SLOW_FACTOR = 0.2`가 Draft PR #703(`tactics.html`)의 「0.2× 슬로우모션 전술 시야」와 일치 ✓. 본편 `act1`에는 아직 분대 조향/치유사 배선 없음(#703 MVP 몫).
4. **`combat_balance_sim_v1`** — Lv 1~50 범위가 기획서 「영웅 만렙 Lv 50」과 일치(1막 `ACT1.MAX_LEVEL = 10` 포함). 단 `getLevelBaseline`과 물약(45% 회복·42% 자동 트리거)은 게임 수치가 아닌 **자체 기준표** — 현 `act1_combat.js` 물약은 고정 +40, 자동 물약은 기획서의 「자동 먹기/자동 물약 ON·OFF」 예정 기능. 본편 대조 시 `playerHp/playerDps/monsterHp/monsterDps` 주입 필요. 기본 40 trials 전 구간 감사: 50레벨 · 이상 0 · 승률 1.0 · TTK 5.33~9.99s.
5. **`npc_daily_schedule_v1`** — `blacksmith_bran` ↔ 대장간 「브란의 화덕」 ✓ · `campfire_dog` ↔ 모닥불 강아지 「잿빛」 ✓(이름 미표기). `innkeeper_mira`(여관 주인 미라)·`merchant_tomas`(만물상 토마스)는 현재 게임에 근거 이름 없음(여관 「잿빛 멧돼지」·잡화점 「만물상」). 시간대 4분할(06/11/18/22시) vs 기획서 「아침/노을/밤」 3구분 → 배선 시 매핑 필요. 공성 > 비(밤엔 비 덮어쓰기 미적용) 우선순위는 정상.

## 경미한 관찰 (차단 아님)
- `combat_balance_sim_v1.simulateLevelBracket`/`runFullCurveAudit`와 `npc_daily_schedule_v1`의 context는 `readOwnValue` 없이 일반 속성으로 읽어 **옵션 getter가 실행됨**(다른 3모듈은 `ACCESSOR_FORBIDDEN` fail-closed). 내부 호출 전용이면 영향 없음.
- `stepMonsterFsm`/`attemptDawnPurify`는 `{...state}` 스프레드를 쓰므로, 비정상(accessor 포함) state를 넣으면 getter가 실행될 수 있음 — 모듈 산출 state는 plain/frozen이라 정상 경로 영향 없음.
- `stepMonsterFsm`에서 `state.targetId`/`slotIndex`/`slotAngleRad`/`entityId`는 직접 접근(검증은 입출력 필드 위주). `slotPos`가 무효 형식이면 오류 대신 조용히 `targetPos`로 폴백.
