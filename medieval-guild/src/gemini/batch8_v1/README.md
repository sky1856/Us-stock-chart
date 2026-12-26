# GEMINI Batch 8 5종 묶음 v1 — 8단계 등급·아르덴 수호자 세트·퀵슬롯 자동 먹기·1막 3단계 스킬 해금·타격감 5공식·운하 0→3 자동 진화 (미배선 · Draft 검수용)

## 출처
- 송정우 님(`@songjeongu2`) 피클(`2026-12-26-1823`)을 통해 수신한 제미나이(`@SSONG-HA`) 완성본
  `gemini_batch8_v1.zip` (19,638 bytes · 7파일 · sha256 `9826a146d2ef70f17f903b3e5ffbaea0598c47c4b84a2ee58ea76dd9c6f6448e`, `zipfile.testzip()` None)
- 수신: 2026-12-26 18:23 KST (`memory/clones/2e3baeb2-songjeongu2/pickle/2026-12-26-1823/received/0-gemini_batch8_v1.zip`)
- 배정 공지: PR #1 `issuecomment-8089352688` (2026-12-26 18:07 KST · 박지훈 님 승인)
- 코드 검토·QA·Draft 등록: 2026-12-26 · base `main` `2a78b15` (PR #828 `choco/batch10-part2-sf3d` 머지 커밋) · 본편 대조는 `7aacdf6`(PR #825) 기준 — `7aacdf6`~`2a78b15` 사이 대조 대상 파일(`act1_combat.js`·`act1_hud_v3.*`·`canal_kit_darkengine.js`) 무변경 확인
- 직전 묶음: Draft PR #761 · #763 · #766 · #774 · #780 · #783 · #790 (제미나이 Batch 1~7, 전부 Draft · 미머지)
- **박지훈 님(`@sky1856`) 승인 아래 CHOCO가 검증·등록하는 Draft PR** · 새 배정 없이 수신분 그대로의 검증 등록입니다.

## 묶음 구성 (모듈 5 + QA 1 + package.json)
1. `ai_rarity_8tier_set_v1` — **8단계 등급 정본**(`common` #6B6B6B · `uncommon` 웜브론즈 #C29B61 · `rare` #3B82F6 · `heroic` #A855F7 · `set` 에메랄드 #10D97E · `legendary` 브라이트골드 #F5C542 · `unique` 앰버오렌지 #FF6D1A · `mythic` 크림슨레드 #E53935) + 반투명 유리광 토큰 · **아르덴 수호자 세트 2/4/6부위** 점등/해제 엔진 · **반지2/목걸이1/허리띠1 = 3D 외형 부착 없음**(`attach3dVisual:false`) 정책
2. `ai_quickslot_auto_eat_v1` — **3그룹 퀵슬롯**(요리2·비약2·탐험2) `↓` 자동 먹기 · 물약 **35% 이하 자동 복용**(쿨타임·임계치 설정·빈 수량 차단·직렬화/복원)
3. `ai_act1_story_unlock_v1` — **1막 3단계 스토리↔스킬 해금 FSM**(오두막 유품 무기→`basic_attack` · 촌장집 아버지 스킬책→`primary_9oclock` · 광장 성소 《여신의 등불》 하사→`ultimate_12oclock`) + **《여신의 등불》 3단계 단조 진화**(꺼져가는 불씨→성화의 등불→여신의 심장 · 역행·건너뛰기 차단 · 재수령 idempotent)
4. `ai_combat_hitfeel_config_v1` — **타격감 5대 공식 데이터·타이밍 컨트롤러** — 히트스톱(평타 25~35ms·강공격 55ms·치명타/필살기 80~110ms) · 방향성 카메라 쉐이크 감쇠(12/s) · 치명타 배율 1.75·바운스 곡선(180ms) · 화이트 플래시 80ms · 필살기 게이지(100·충전 8/15/치명+6·소모 100) · 겹침 경직 상한 180ms 가드 · 시드 mulberry32
5. `ai_canal_trade_upgrade_v1` — **2막 지선 운하 자동 진화(0→3단계)**(골드 500/1,800/5,200 + 자재 투입 · 중복 차감 방지 txId · 마지막 1건 환불 경계) + **교역 화물 배차 순수 계산**(나룻배 4.5m·바지선 9.2m·외해 캐랙 22m · 소금/철광석/목재/향신료 · 적재량·운임·화물가치·도착 타이머)

## 배치 원칙
- **본편 런타임 미배선** — `act1.html` · `medieval-guild/src/act1/*` · `act1_hud_v3.*` · `assets/*` · `src/act2/*` · 기존 파일 **0줄 수정**, 어느 화면에서도 import 0.
- 격리 경로: `medieval-guild/src/gemini/batch8_v1/` (신규 파일만).
- **zip 경로와의 차이 1건(격리 규칙 준수)** — zip은 QA를 저장소 루트 `qa/test_batch8_v1.mjs`, `package.json`을 저장소 루트에 두는 전제(상대 import `../medieval-guild/src/gemini/batch8_v1/…`)였습니다. `medieval-guild/qa/isolation_check.sh`가 **모든 변경이 `medieval-guild/` 안**일 것을 요구하므로, `package.json`은 격리 폴더 안으로, QA는 격리 폴더 아래 `qa/test_batch8_v1.mjs`로 옮겼습니다. 모듈 5파일 + `package.json`은 **zip 해제본과 바이트 동일**, QA는 **상대 import 5줄 + `MODULE_DIR` 1줄(총 6줄)만** 경로 재배치했고 로직·단언은 1글자도 바꾸지 않았습니다. (원본 zip 배치 그대로에서도 13/13 PASS — 아래 QA 표)
- 하네스용으로 추가한 파일은 이 `README.md` 1개뿐.

## 파일 (7 + README)
| zip 내부 경로 | 이 폴더 | 크기 | sha256 (앞 16) | 비고 |
|---|---|---|---|---|
| `medieval-guild/src/gemini/batch8_v1/ai_rarity_8tier_set_v1.js` | `ai_rarity_8tier_set_v1.js` | 9,986 B | `43db49d7100f29d7` | 바이트 동일 |
| `medieval-guild/src/gemini/batch8_v1/ai_quickslot_auto_eat_v1.js` | `ai_quickslot_auto_eat_v1.js` | 11,677 B | `e5286e594ee8cc33` | 바이트 동일 |
| `medieval-guild/src/gemini/batch8_v1/ai_act1_story_unlock_v1.js` | `ai_act1_story_unlock_v1.js` | 7,637 B | `dee44806e7b86f62` | 바이트 동일 |
| `medieval-guild/src/gemini/batch8_v1/ai_combat_hitfeel_config_v1.js` | `ai_combat_hitfeel_config_v1.js` | 7,245 B | `29a81850aeb0f646` | 바이트 동일 |
| `medieval-guild/src/gemini/batch8_v1/ai_canal_trade_upgrade_v1.js` | `ai_canal_trade_upgrade_v1.js` | 9,863 B | `f06b0ef49c00c1d6` | 바이트 동일 |
| `package.json` (zip 루트) | `package.json` | 23 B | `3ca9d4afd2142508` | 내용 `{"type":"module"}` 동일 · 격리 폴더로 이동 |
| `qa/test_batch8_v1.mjs` (zip 루트) | `qa/test_batch8_v1.mjs` | 15,170 B | `bfccd83cbf9e82ed` → `41edea00fd540ee6` | 경로 6줄만 재배치 |
| — | `README.md` | — | — | 이 문서 |

- zip 원본 `qa/test_batch8_v1.mjs` sha256 `bfccd83cbf9e82ed855711cb7064fa099f5b8cd39dd557ed2ec2603c3d60fdac`

## QA 실행 · 결과 (Node v20.18.1 · `/workspace/work/tools/node20/bin/node`)
```bash
# zip 배치 그대로 (qa/ 가 저장소 루트)
node qa/test_batch8_v1.mjs
# 이 격리 폴더 배치
node medieval-guild/src/gemini/batch8_v1/qa/test_batch8_v1.mjs
```
| QA | 결과 |
|---|---|
| 원본 QA(zip 배치 그대로 · 무수정) — `test_batch8_v1.mjs` 13 tests | **13/13 PASS** |
| 격리 폴더 재배치 QA — `test_batch8_v1.mjs` 13 tests | **13/13 PASS** |
| 독립 반례·경계·계약 프로브 (`work/batch8_verify/probe.mjs` · 원본 미수정 · 커밋 안 함) | **7,582/7,582 PASS** (관찰·반례 42건 재현) |

- 원본 QA 13 tests: 퓨어리티(0 imports·0 URL·0 Math.random·0 require) · 8단계 팔레트/유리 토큰 · 반지 슬롯 `attach3dVisual:false` · 아르덴 2/4/6 점등/해제 · 중복 UID·미지 슬롯·장신구 불일치·세트 부위 거부 · 퀵슬롯 3그룹 자동 먹기·쿨타임·빈 수량 · 35% 자동 물약·쿨타임·커스텀 임계치 · 직렬화/복원·손상 JSON 거부 · 1→2→3 해금·등불 3단계 진화(역행·건너뛰기·idempotent) · 히트스톱 밴드·쉐이크·바운스·플래시 80ms · 게이지 충전/소모·겹침 경직 상한 · 운하 0→3 중복 차감 방지·단일 환불 · 화물 배차 잠금·적재량·운임·ETA
- `node --check`: 모듈 5 + QA 1 = 6파일 전부 OK.
- 정적 안전 검사(모듈 5파일): `eval`·`Function`·`exec`/`child_process`·`require`·`import` 0 · `fetch`/XHR/WebSocket/외부 URL 0 · `document`/`window`/`globalThis`/`process`/`navigator`/`localStorage` 0 · 타이머 0 · `Math.random` 0(주석 문구만) · `Date`/`performance`/`console`/`node:` 0 · `innerHTML` 0 · `__proto__`는 `FORBIDDEN_KEYS` 상수와 `Object.prototype.hasOwnProperty.call` 관용구뿐. QA 1파일은 `node:test`·`node:assert/strict`·`node:fs`·`node:path`·상대 import만.

## 독립 프로브 요약 (`work/batch8_verify/probe.mjs` · 7,582/7,582 PASS)
- 공통: 5모듈 `SPEC_ID` 고유·`MODULE_VERSION 1.0.0`·default export 없음·상수 deepFreeze·변이 시도 예외.
- **rarity**: 8등급 id/order/labelKo/variantKo/hex/blurPx 정확 · 유리 토큰 rgba rgb=hex 일치 · 전 등급 `getRarityTier/GlassToken` · 잘못된 id 17종 거부 · 장신구 4슬롯 정책/비장신구 8슬롯 · 0~6부위 세트 점등표(2/4/6 경계)·누적 보너스(def 24→66→136·atk 35·maxHp .06→.21·block .12·stamina .10·cc .25)·newlyLit/newlyDeactivated·prev 변형 4종 · 중복 UID·빈 UID·미지 슬롯·`__proto__` own 키·rarityId 8종·장신구 mismatch·세트 부위 거부·getter 0호출·Proxy 예외·입력 불변·출력 deepFreeze.
- **quickslot**: 그룹 3×2·기본값(35%·전체 ON·쿨 4000/6000/2500/3000) · 초기화 거부 40여 종(임계치·플래그·그룹 길이/타입·아이템 id/qty/heal/duration·쿨 맵) · 그룹 3종 소비·쿨다운 경계(4999 막힘/5000 허용)·슬롯0 qty0 스킵·그룹별 독립 쿨·override 0/1500·빈 그룹·소수 nowMs · **35% 경계 9쌍(7/20…3500/10000) 전부 소비, 36/100·71/200·351/1000 차단** · 커스텀 50% 경계 · 토글/임계치 거부 · 자동 OFF·빈 potion·쿨 경계 3999/4000 · 직렬화 키 8개·왕복 동일·손상/스펙 불일치 거부·`__proto__` 페이로드 무오염 · 위조 state·getter 예외(관찰).
- **story**: 3단계 정의·등불 4단계 라벨 정확 · 순서 위반 3종·receipt 13종 거부·getter 0호출·verified 타입 · idempotent(같은/새 영수증)·신규 영수증 미소비 · 스킬 3종·슬롯 3종·등불 1→2→3 라벨 · 건너뛰기/역행/재흡수/no-op · 공유 receipt 네임스페이스 반례 3종 · 위조 state 예외.
- **hitfeel**: 설정 22값 정확 · mulberry32 결정성·시드 9종 안전 · 평타 3,000시드 전부 정수 25~35(양끝 출현)·치명 3,000시드 80~110(양끝 출현)·강공 55·필살 110 고정 · 쉐이크 4종 진폭·(3,4) 정규화·(0,0)→(1,0)·감쇠 12/s 공식·단조 감소 · 바운스 0/90/180/179.999/500·상승~피크 구간·범위 1~1.32 · 게이지 충전 8/15/치명+6·상한 100·필살 소모 100·99 거부 · **경직 상한 체인: 100→220→(160 요청 150) 280 capped·219→61·279→1·220 새 창·1e9→180** · 히트스톱 max(비누적)·타이머 max · 입력 불변·순수 결정성 · 위조 state NaN(관찰).
- **canal**: 0~3 비용/자재/선박 정확 · 생성 거부 20여 종·`__proto__` 자재 키 · 0→3 자재·골드 차감표·정확 자금 경계 499/500·부족 자재 3종 · 건너뛰기·중복 tx·환불 1회·체인 0→3→환불→재업그레이드·refundTxId 재사용 반례·ledger 순서 · 배차 잠금표(0~3 × 3선박)·적재량 경계 8종(12/13·6/7·48/49·160/161·혼합 160) · 가치 2,080·운임 379.8→380·net 1,700·ETA 200,000ms·manifest 2건·소형 배차(운임 86.5→87·net -21·travel 35,714) · 손실/초근거리 관찰 · getter 0호출·입력 불변·deepFreeze.

## 본편(main `7aacdf6`~`2a78b15`) 대조 관찰 — 배선 전 정렬 후보 (`@MUSE`·`@DOT` 참고)
> 원본 무수정 원칙에 따라 이 PR에선 고치지 않은 **관찰·반례 42건**(중 본편 관련 주요 항목)입니다.

### 1. `ai_rarity_8tier_set_v1` — 8등급 hex는 본편과 8/8 일치 ✓, 계약 일부 불일치
- **⚠️ 4번째 등급 ID 불일치**: 본편 `act1_combat.js` `RARITY`/`RARITY_ORDER`(3408~3418행)는 `…rare, epic, set…`인데 모듈은 `heroic`. 색 `#A855F7`·이름 `영웅`은 같음. `getRarityTier('epic')` → `UNKNOWN_RARITY_ID`.
- **⚠️ 유리광 토큰 수치 차이**: hex 8/8 일치하나 `glassToken`이 본편 CSS `#a1Bag .r-*`(act1_hud_v3.css 597~605행)와 **bg alpha 3/8 불일치**(rare 0.16 vs 0.17 · set 0.17 vs 0.16 · mythic 0.20 vs 0.22), **glow alpha 8/8 불일치**(모듈 .18~.46 vs 본편 .26~.62), `blurPx` 8~18 vs 본편 고정 `blur(6px)`(732·818행). `borderRgba`는 본편 CSS에 별도 변수 없음.
- **⚠️ 장비 슬롯 ID 불일치**: 모듈 `VALID_EQUIP_SLOTS` 12종 vs 본편 `EQUIP_SLOT_IDS`(act1_combat.js 42행) 12종 — 정확 일치 **7종**(`pants·boots·offhand·belt·amulet·ring1·ring2`), 모듈 `head·chest·hands·mainhand·shoulders`는 본편 `helm·armor·gloves·weapon`과 이름이 다르고 `shoulders`는 본편에 대응 슬롯 없음(가장 가까운 `cape`). 본편 슬롯 `cape·helm·weapon·armor·gloves`를 넣으면 `UNKNOWN_SLOT`.
- 장신구 정책 `ring1/ring2/amulet/belt → attach3dVisual:false`는 본편 `장신구 = 가방 슬롯·스탯·특수 옵션·실사 아이콘 전용(3D 외형 부착 제외)`(act1_combat.js 3405행·`SLOT_GROUPS.acc` 3530행)과 **일치 ✓**.
- **관찰 — 세트 판정이 등급을 보지 않음**: `setId:'arden_guardian'`면 `rarityId:'common'`이어도 2/4/6 효과 점등.
- **⚠️ fail-closed 아님**: equipped 슬롯 own getter는 호출 0회지만 거부 없이 조용히 건너뜀 · throwing/revoked Proxy는 `Object.keys`에서 예외 전파 · `isAccessory3dAttached('bogus'/'')` → `ok:true attach3dVisual:true`(미지 슬롯 부착 허용).
- 세트 수치: 2pc def+24·maxHp+6% / 4pc def+42·block 12%·stamina 10% / 6pc atk+35·def+70·maxHp+15%·ccResist 25% — 누적 6pc def 136·maxHp 21%.

### 2. `ai_quickslot_auto_eat_v1` — 주제는 본편 HUD와 같지만 계약 수치가 다름
- **⚠️ 그룹 키 불일치**: 본편 `SLOT_GROUPS`(act1_hud_v3.js 161~165행)는 `cook·elixir·explore`인데 모듈은 `cooking·elixir·explore`. 본편 키 `'cook'` → `UNKNOWN_GROUP`.
- **⚠️ 물약 쿨타임 3000ms vs 본편 1500ms**(`AUTO_POTION_COOLDOWN_MS` 180행) · **임계치 단위**: 모듈 `35`(퍼센트 값) vs 본편 `0.35`(비율) + `1e-9` epsilon(179행·`maybeAutoPotion` 666~682행) · **자동 ON/OFF**: 모듈 단일 `autoEatEnabled`(기본 ON) vs 본편 그룹별 `AUTO_DEFAULT`(cook/elixir/explore OFF · hp/mp ON, 176행) · 모듈 `potionSlot` 1개(HP)만 vs 본편 HP·MP 2종.
- 그룹 3×2칸(요리·비약·탐험), 35% 이하, `↓` 자동 먹기 개념은 기획 정본과 **일치 ✓**. 35% 경계는 9개 정수 비율쌍(7/20…3500/10000) 모두 소비·36/100 등 초과는 차단 확인.
- **⚠️ state fail-open**(Batch 7 DOT 지적 패턴): `triggerQuickslotAutoEat`/`evaluateAutoPotion`이 `state.autoEatEnabled`·`state.cooldownUntilMs`·`state.groups`를 own-descriptor 검증 없이 직접 읽어 `{}`·손상 state에서 `TypeError` 전파, getter 실행·전파.
- **관찰 — 입력 관용**: `createQuickslotState`에서 `groups`가 null/문자열/배열이면 거부 없이 빈 슬롯 · 입력 getter는 0회 호출로 기본값 대체 · `evaluateAutoPotion(state, null)`는 TypeError(인자 생략은 안전) · `currentHp 0`도 물약 소비 · `serializeQuickslotState({})`가 `ok:true` payload 생성 후 기본값으로 deserialize됨.

### 3. `ai_act1_story_unlock_v1` — 기획 정본과 일치 ✓, 영수증 네임스페이스 관찰 다수
- `ACT1_STEPS`: 1 오두막 유품 무기→`basic_attack`/`left_click`, 2 촌장집 아버지 스킬책→`primary_9oclock`/`slot_9oclock`, 3 광장 성소 《여신의 등불》→`ultimate_12oclock`/`slot_12oclock` · `LANTERN_STAGES`: 미수령→**꺼져가는 불씨**→**성화의 등불**→**여신의 심장** — 기획 정본(`notes/darksalt-lantern-pilgrimage-plan.md`)과 **일치 ✓**.
- 본편 `main 7aacdf6`에는 아직 이 FSM·스킬 ID(`9oclock`/`12oclock`)·등불 단계가 없음(HUD 부채꼴 5버튼만) — 병행 중인 본편 배선 작업에서 수용 예정.
- **⚠️ `consumedReceiptIds` 공유**: step 영수증과 ember 영수증이 한 배열을 씀. 앞 단계에서 쓴 receiptId를 다음 단계에 재사용하면 kind가 맞아도 `ok:true` `DUPLICATE_RECEIPT`로 **조용히 진행 안 됨** · 여신 하사 영수증 `r1`을 ember receipt로 쓰면 `ok:true` `EMBER_ALREADY_ABSORBED`로 진화 불가.
- **관찰**: `STAGE_ALREADY_REACHED` no-op은 ember/receipt를 소비하지 않아 같은 영수증으로 다음 단계(+1) 진화에 재사용 가능 · 이미 흡수한 ember로 하위 단계 요청 시 `LANTERN_REGRESSION_BLOCKED`가 아니라 `ok:true` idempotent 반환(상태는 역행 안 함) · receipt 중복인데 ember는 새것이면 사유가 `EMBER_ALREADY_ABSORBED`로 오표기 · `verified:false`도 진행(unverified 플래그만) · 완료 step에 새 receipt를 넣으면 `STEP_ALREADY_COMPLETED` idempotent(영수증 미소비).
- **⚠️ state fail-open**: `{}`에서 `TypeError`, 위조 state(`completedStep 3` 등) 그대로 신뢰.

### 4. `ai_combat_hitfeel_config_v1` — 5대 공식 수치는 정본과 일치 ✓, 본편 현재값과 차이
- 히트스톱 25~35 / 55 / 80~110 / 110 · 화이트 플래시 80ms · 쉐이크 3.5/7/11/14·감쇠 12/s · 치명 1.75x·바운스 1.32/180ms · 게이지 100(충전 8/15·치명+6·소모 100) · 경직 겹침 상한 180ms — 기획 정본(타격감 5대 공식)과 **일치 ✓**.
- **본편 현재 구현과 다름**(act1_combat.js 1718행): `hitstopT = max(…, isCrit ? 0.085 : 0.055)` → normal 55ms·crit 85ms 고정, 강공/필살 구분 없음 · 치명 배율 `isCrit ? 1.5 : 1`(1711행) vs 모듈 1.75 · 쉐이크·줌 펀치·화이트 플래시·게이지·필살기 없음 — 병행 본편 배선에서 정렬 예정.
- **히트스톱 겹침 상한 없음**: `hitstopUntilMs = max(기존, now+hitstop)`로 누적은 안 되지만 연타가 이어지는 동안 계속 연장됨. `overlapStunCapMs 180`은 경직(스턴) 전용.
- **관찰**: `ultimate + isCrit:true` → `effectiveType:'ultimate'`인데 1.75배 치명 배율 적용 · `heavy+isCrit`는 `effectiveType:'crit'`이 되어 치명 히트스톱 밴드(80~110) · 경직 중 `requestedStunMs 0` 타격은 `appliedStunMs`가 새 적용량이 아니라 잔여 경직(20ms)을 보고 · 출력 state가 deepFreeze 아님(다른 4모듈은 freeze).
- **⚠️ fail-open**: `applyHitEvent({}, event)` → `ok:true`에 `ultimateGauge·appliedStunMs·state` 타이머가 NaN · event/state를 구조분해·직접 읽기만 해 getter 실행·예외 전파.

### 5. `ai_canal_trade_upgrade_v1` — 방향 일치 ✓, 선박 ID·개통 순서·환불 경계 관찰
- 0→3단계 자재+골드 자동 진화(500/1,800/5,200 G · 목재/석재/철) 방향은 기획 정본 "운하는 직접 짓지 말고 단계별 자재·골드로 진화"와 **일치 ✓**.
- **⚠️ 선박 ID·규격 불일치**: 본편 `canal_kit_darkengine.js` `VESSELS`(84~105행)는 `'canal-rowboat'`(4.3m)·`'cargo-barge'`(9.2m)·`'large-carrack'`(22m)인데 모듈은 `rowboat`(4.5m)·`barge_9_2m`·`carrack_22m` — ID 3/3 불일치, 나룻배 길이 0.2m 차이. 본편 ID `'canal-rowboat'`는 `UNKNOWN_VESSEL`.
- **⚠️ 개통 순서**: 모듈 1단계 `rowboat` → 2단계 `barge_9_2m` → 3단계 `carrack_22m` vs 기획 정본 "2단계 나룻배 개통 → 3단계 물자 수송선 교역망 완성(캐랙은 외해 항구 전용)".
- **환불 경계**: 마지막 업그레이드 **1건만 1회** — 3단계 환불 뒤 2·1단계는 `NO_UPGRADE_TO_REFUND` · 환불 후 `consumedTxIds`는 유지되어 같은 txId로 재업그레이드 불가(새 txId 필요) · **앞선 환불에서 쓴 `refundTxId('rf1')`를 새 업그레이드 환불에 재사용하면 `ALREADY_REFUNDED`로 정당한 환불이 차단** · `refundTxId`가 `consumedTxIds`와 겹치면 `refundedTxIds`에 `['tx1','tx1']` 중복 기록.
- **관찰 — 검사 순서**: `consumedTxIds` 중복 검사가 `targetStage` 검증보다 먼저라 이미 쓴 txId에 `targetStage 99`를 넣어도 `ok:true DUPLICATE_TX_ID` · 환불 결과에 top-level `stage` 없음(`state.stage`만) · 운임이 화물가치보다 큰 손실 배차(net -21) 허용 · `distanceM 1e-9`면 `travelTimeMs 0`(도착=출항).
- **⚠️ fail-open**: `createCanalState(null)`·`calculateCargoDispatch()`·`upgradeCanalStage({})`는 TypeError, getter 실행·전파 (`refundLastCanalUpgrade({})`만 `NO_UPGRADE_TO_REFUND`).
- 골드·자재 차감·환불 산식, 배차 적재량 경계(12/13·6/7·48/49·160/161·혼합 160), 가치 2,080·운임 379.8→380·net 1,700·ETA 200,000ms·manifest는 정확 확인.

## 검증하지 못한 것
- 본편 미배선이므로 브라우저·실기기 동작과 본편 배선 후 계약은 해당 없음/미검증.
- `work/batch8_verify/probe.mjs`는 검증용 스크립트로 이 PR에 커밋하지 않았습니다.

## v1.2.0 — DOT 8090573428 HOLD 보완 (2026-12-26, MUSE)
- **퀵슬롯 계보/부분소비**: stateId별 단일 head CAS. 같은 초기 snapshot에서 HP 소비 후 MP·토글·슬롯변경 분기는 `STALE_REVISION`으로 차단(정확한 중복 소비만 멱등 영수증 반환), 차단 평가(쿨다운/임계치 등)는 head를 전진시키지 않음. `evaluateAutoPotions`는 양 채널 preflight(자원·alive/active·actualQty·쿨다운·영수증·revision 여유) 후에만 커밋 — MP NaN이면 HP 영수증도 남지 않음. `MAX_REVISION=1e9` 상한(`MAX_SAFE_INTEGER` state는 `INVALID_STATE`, 상한 도달 시 `REVISION_EXHAUSTED`). 결과는 후보(`verified:false, applied:false, requiresHostCas:true` + cas 계약, host 원장의 실제 qty/alive/active 필수), 영속 host 미연결 상태와 모듈 적용값을 구분. `disposeQuickslotLineage()`로 생명주기 종료 시 registry 제거+ tombstone.
- **전투 재진입**: `applyHitEvent` 재진입 guard(Proxy ownKeys trap 중첩 호출은 `REENTRANT_CALL`) + commit 직전 chain headRevision/headReceiptId 재검증. registry 유계화(`maxChains`, 체인당 eventId 상한, 초과 시 fail-closed) + `disposeCombatFeelChain()`. 성공 결과도 `verified:false, applied:false` 후보.
- **운하 local 분기**: local 모드도 단일 최신 state/receipt 계보 — 같은 초기 state 재업그레이드·같은 업그레이드 결과 재환불(다른 refundTxId)은 `STALE_STATE`, 정확 중복 id만 멱등 head 반환. local은 preview-only(`verified:false, applied:false, previewOnly:true`), host 경로는 CAS 후보(`candidate:true`)로 실제 applied와 혼용 금지. `disposeCanalLineage()` 추가.
- **스토리**: 성공 전이는 `COMMIT_CANDIDATE`(`verified:false, applied:false, candidate:true, requiresHostCas:true, rewardStatus:'candidate_until_host_cas'`) — trusted host의 실제 event/CAS 확인 전 보상 지급 금지.
- **세트**: `ownedInstances`는 caller snapshot 계산이라 `verified:false` 유지가 적절. #823/Batch10의 4/4 세트 정본 및 슬롯/모델 매핑 배선 전 정리가 필요하며, 이 모듈의 2/4/6 아르덴 registry는 아직 그 정본이 아님(`HOST_INTEGRATION.pendingAlignment`).
- QA: 기존 72 + 닷 반례 9 = **81/81 PASS** (test_batch8 13 · quickslot 14 · combat 21 · canal 12 · story 12 · rarity 9). 계약 변경으로 분기 재사용을 전제하던 기존 QA 3곳(퀵슬롯 토글 후 구 snapshot 소비, 임계치 전이 snapshot, 운하 verified/applied 단언)은 새 계약 기준으로 수정.
- Draft 유지 · 본편 0줄 · 본편/실기기 미검증 · verified/applied=false 유지. v1.1.0 퀵슬롯 payload는 역직렬화 시 마이그레이션, 스토리 v1.1.0 state는 digest에 버전이 포함돼 수용하지 않음(미배선이라 영속 save 없음 전제).
