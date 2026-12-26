# GEMINI Batch 6 5종 묶음 v1.2.0 — 마을 안전지대·확장 단계·유품 5단계·정착민 일과·던전 퍼즐 (미배선 · Draft 검수용)

## 상태
- 모듈 5종 + QA 5종, 전부 `VERSION = '1.2.0'`.
- **본편 런타임 미배선** — 어느 화면에서도 import 0. 격리 경로: `medieval-guild/src/gemini/batch6_v1/`
- v1.2.0은 닷 반례(PR #1 8080695972) 보완판이다. 아래 상태 스키마 변경은
  v1.1.0 저장 상태와 호환되지 않으며, 구 스키마 상태는 fail-closed로 거부된다.

## 묶음 구성 (모듈 5 + QA 5)
1. `ai_village_safe_zone_leash_v1` — 마을 안전지대(타원 목책 + 돌출부 + 문 4곳 통로) 몹 진입 차단·리쉬 복귀 FSM(`Idle`/`Chase`/`Leashing`) · 복귀 시 초당 25% 재생
2. `ai_village_expansion_stages_v1` — 마을 복원 항목 5종(`well`·`hearth`·`inn`·`palisade_watchtower`·`campfire`) → 확장 4단계(`palisade` 18 → `reinforced_outpost` 24 → `stone_wall` 32 → `grand_citadel` 42)
3. `ai_heirloom_5tier_balance_v1` — 아버지의 유품 5단계(Lv1/12/24/36/45, 골드 0/150/600/2000/5000) · 기존 공격 보너스(0/8/22/46/84)와 밸런스 제안(18/64/145/235/340, `verified:false, applied:false`) 분리 · 실패/파괴 0%
4. `ai_resident_npc_daily_v1` — 주민 5인 시간대(morning[06,10) · day[10,16.5) · sunset[16.5,19.5) · night[19.5,06))별 일과 · 정착민 1세대 `arrived → housed → settled`
5. `ai_dungeon_puzzle_lever_v1` — 던전 퍼즐 FSM: `visit_fork` → `unlock_hidden_room` · 레버 분리(`gateLever`→철창, `shortcutLever`→숏컷 문) · `light_brazier`

## v1.2.0 반례 보완
- **안전지대 HP**: 자칭 receipt(`{}`, `true`, `'fake'` 등)로 hp를 바꿀 수 없다.
  HP 변경은 `{kind:'mob_hp', eventId, accountId, mobId, hp}` receipt가
  state의 계정/몹/목표 HP에 묶이고, 호스트 소비 원장 포트
  `hostPort.consumeHpReceipt(event)`(함수 또는 plain 객체)가 정확히 `true`를
  반환할 때만 적용된다. `eventId`는 `state.consumedHpEventIds`에도 기록되어
  같은 계보 재사용이 포트 호출 전에 거부된다. 포트는 호스트 전용 의존성으로,
  몹이 제어하는 receipt/port를 전달하면 안 된다.
  생성: `createMobLeashState(spawnX, spawnZ, maxHp, {accountId, mobId, mobRadius, expansionTierIndex})`
  (계정/몹 ID는 함께 지정; 없으면 이동만 가능하고 HP 변경 불가).
- **안전지대 경계 접선**: 고정 간격 샘플링을 제거했다. 몹 반경
  (`mobRadius`, 기본 0.5m, 0~5) + 경계 여유를 적용한 구역과의 구간 교차를
  Lipschitz/Taylor 구간 하한 부분분할(목책)과 정확한 slab clip(문 통로)으로
  판정하므로, 접선 슬리버(`z=-18.999999999`, `x=-1.001 → 0.102`)도 차단된다.
  spawn/현재 위치가 몹 반경만큼 구역에 겹치면 거부되고, 최종 위치는 반환 전
  재검증된다. 경계에 정확히 붙은 몹이 멀어지는 이동은 막히지 않는다.
- **확장 단계 위조**: `restored`/`tierIndex`는 receipts와 1:1로 묶인다.
  복원마다 `restore:<item>`, 도달 단계마다 `upgrade:<tier>`/`citadel_charter`
  receipt가 정확히 1개씩 있어야 하고, receipt 열을 재생해 순서(각 upgrade
  시점의 복원 요구 충족, 복원 순서 일치)를 검증한다. 모든 receipt는 state의
  `accountId`/`ledgerId`와 일치하고 `receipt.revision`이 1..N으로
  `state.revision`(= receipts 수)과 이어져야 한다. 신규 receipt도
  `revision === state.revision + 1`이어야 한다.
  생성: `createVillageExpansionState({accountId, ledgerId})` (생략 시 첫
  receipt가 확정). receipt 형식:
  `{id, kind, ledgerId, amountGold, accountId, revision}`.
- **던전 숏컷**: `open_shortcut`은 개방 상태 확인 전용 no-op이다. 반복
  호출해도 이벤트 0, 상태 불변. `SHORTCUT_DOOR_OPENED`는 shortcut 레버를
  당기는 순간 1회만 발행된다.
- **공통**: revoked Proxy를 포함한 모든 외부 입력 예외는 try 경계에서
  fail-closed `{ok:false}`로 변환된다(`Array.isArray` 자체가 던지는 경우
  포함). getter는 실행하지 않고 descriptor snapshot으로만 읽는다.
- **유지**: 시간대 경계, 유품 Lv36 경계와 기존 공격 보너스 분리, 레버 분리.

## 파일
| 파일 | 크기 | sha256 (앞 16) |
|---|---|---|
| `modules/ai_village_safe_zone_leash_v1.js` | 30,845 B | `37e5aada68d15bd9` |
| `modules/ai_village_expansion_stages_v1.js` | 16,281 B | `076abd4332d1399a` |
| `modules/ai_heirloom_5tier_balance_v1.js` | 15,399 B | `d97db3ef40f39c8b` |
| `modules/ai_resident_npc_daily_v1.js` | 10,178 B | `60d397b604915a6d` |
| `modules/ai_dungeon_puzzle_lever_v1.js` | 16,720 B | `992fc39bebc7ba07` |
| `qa/test_ai_village_safe_zone_leash_v1.mjs` | 17,583 B | `c25c17ac956ad5ee` |
| `qa/test_ai_village_expansion_stages_v1.mjs` | 16,321 B | `4d222fac4e2719b7` |
| `qa/test_ai_heirloom_5tier_balance_v1.mjs` | 11,118 B | `2568b9535a513b5d` |
| `qa/test_ai_resident_npc_daily_v1.mjs` | 11,983 B | `f27d61b675179122` |
| `qa/test_ai_dungeon_puzzle_lever_v1.mjs` | 17,189 B | `be11c1eaa0331bea` |
| `package.json` | `{"type":"module"}` (이 폴더 한정) | — |

## QA 실행 · 결과 (Node v24.22.1)
```bash
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_village_safe_zone_leash_v1.mjs
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_village_expansion_stages_v1.mjs
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_heirloom_5tier_balance_v1.mjs
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_resident_npc_daily_v1.mjs
node medieval-guild/src/gemini/batch6_v1/qa/test_ai_dungeon_puzzle_lever_v1.mjs
```
| QA | 결과 |
|---|---|
| `test_ai_village_safe_zone_leash_v1.mjs` | **14/14 PASS** |
| `test_ai_village_expansion_stages_v1.mjs` | **11/11 PASS** |
| `test_ai_heirloom_5tier_balance_v1.mjs` | **9/9 PASS** |
| `test_ai_resident_npc_daily_v1.mjs` | **8/8 PASS** |
| `test_ai_dungeon_puzzle_lever_v1.mjs` | **11/11 PASS** |
| 합계 | **53/53 PASS** |

- `node --check` 모듈 5파일 + QA 5파일 전부 OK.
- 정적 스캔(모듈 5파일): `import`/`require`/`fetch`/XHR/WebSocket/`eval`/
  `Function`/`document`/`window`/`globalThis`/`localStorage`/`process`/타이머/
  `Math.random`/`Date`/`performance.now`/`console`/`node:` 0. 전부 순수 함수 +
  동결 출력이며, 호스트 포트 콜백(안전지대 HP 소비)만 외부 호출이다.

## 미검증 범위
- 본편 배선 없음: 호스트 어댑터(계정/몹 ID 발급, HP 소비 원장 포트, 확장
  receipt 발급 원장, 저장 스키마 마이그레이션)는 아직 없다.
- 실기기(iPhone Safari 등) 검증 없음. 순수 로직 모듈이라 렌더링 경로는 없지만,
  본편 통합 시 프레임당 호출 비용(특히 경계 근처 구간 판정)은 실측이 필요하다.
- 몹 반경 기본값 0.5m는 모듈 기본값이며, 본편 몹별 실제 반경과의 정합은
  배선 시 호스트가 `mobRadius`로 지정해 맞춰야 한다.
