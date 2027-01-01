# 《아르카 성단》 살아 있는 성단 — Living World v1 어댑터 계약

> 원형 계약: **DOT PR #1038 `DarkEngine Living World v1` (VERSION 1.0.0)** — `medieval-guild/` 의 참고 모듈은 읽기 전용으로만 참고했고, `arka-cluster/living-world/` 안에 **독립 구현**으로 통합했다. 《다크 솔트》 파일은 수정·복제하지 않는다.
> 위치: `living-world/living-world-core.js` (코어) · `living-world/arka-living-definition.js` (승인 정의) · `living-world/living-world-adapter.js` (호스트 어댑터) · `data/staff-roster.js` (부하 12직위)

## 1. 코어 표면 (`ARKA_LIVING_WORLD`, VERSION `1.0.0`)
| 멤버 | 계약 |
| --- | --- |
| `createLivingWorld(definition)` | JSON 호환 정의(출처 · 세력 · 거점 · 교역로 · 기체 · 출처 사건)를 검증·동결해 결정적 살아 있는 성단을 만든다. `definitionId` = 정의 JSON의 FNV-1a 8자리 지문(변경 감지용 · 암호 인증 아님). |
| `world.advanceTo(target, {maxDays})` | `target >= day`, `maxDays 1..3660`. 날짜를 건너뛰지 않고 하루씩 정확히 전진(시간 압축). `{day,target,complete,remaining}` 동결 반환. |
| `world.view(focus, hour)` | `focus` 는 있으면 거점 id·없으면 `null`, `hour 0..23`. 집중 거점만 `detail:'local-hourly'` + `visualActivity:{hour, trafficIndex, origin:'procedural-visual-only'}`, 나머지는 `detail:'remote-daily'`. **시각 지표는 경제·정본 상태를 바꾸지 않는다.** |
| `world.rigState(rigId)` | 단일 기체 런타임 읽기(운용 h · 마모 · 부품 · 위치 · 소유 · history) — 상태 변경 없음(어댑터 편의). |
| `world.serviceRig(rigId, action)` | 절차적 기록만: `operate{hours 1..24, 하루 합계 ≤24}` · `repair{amount 1..10000}` · `replace-part{part ∈ rig.parts}`. 소유권 · 위치 · 항로는 바꾸지 못한다(예외 발생 · 원자적). |
| `world.save()` | `{version, definitionId, day, serviceLog}` 동결. 소유권/항로 주장은 저장하지 않는다. |
| `restoreLivingWorld(def, saved, {maxReplayDays})` | 버전·지문 검증 → 출처 사건과 `serviceLog`를 날짜 순서대로 **재생**해 같은 상태를 복원. `saved`의 임의 소유권/항로 필드는 무시한다. |

## 2. 일일 원장 규칙 (수지 보존)
1. `day++` → 그 날짜의 **출처 고정 사건**을 정확히 적용(`site-owner` · `link-open` · `rig-owner` · `rig-site`).
2. 거점마다 `available = stock + production`; `exportable = max(0, available − demand)`, `deficit = max(0, demand − available)`.
3. 교역로를 **id 사전순**으로: 열려 있으면 `q = min(capacity, exportable[from], deficit[to])` 만큼 방향 수송(당일 재수출 금지).
4. `used = min(remaining, demand)` → `stored = min(left, capacity)` → `lost = left − stored`(넘침) → `miss = demand − used`(부족).
5. 불변식: `before + produced === after + consumed + overflow` (위반 시 예외).
6. 누적 `totals`(produced · consumed · overflow · unmet · traded)와 `audit`(마지막 날 `moves` 포함)를 `view()` 로 노출.

## 3. 아르카 승인 정의 (`ARKA_LIVING_DEFINITION`)
- **거점 5**: ① 아우렐리온(arcadia, 120/30/26/320) · ② 셀레네(dawn, 0/22/28/300) · ③ 카르카도스(marches, 110/34/30/360) · ④ 이드라(archive, 0/14/22/240) · ✦ 아르카 게이트(archive, 160/16/10/600) — *재고/생산/소비/용량*. 하루 생산 116 = 소비 116.
- **교역로 8** (3D 씬 항로와 1:1): 외곽 순환 `aurelion-selene(4)` · `selene-carcados(6)` · `carcados-idra(4)` · `idra-aurelion(6)` / 게이트 항로 `gate-aurelion(10)` · `gate-selene(6)` · `gate-carcados(10)` · `gate-idra(8)`.
- **기체 5** (`rigs`): golden-shadow · silver-dawn · imperial-guard · carcados-artisan · idra-archivist — 초기 소유 진영 · 소재 항성계 · 부품 4종.
- **출처 3**: `arka-relationships-s2` · `arka-machines-codex` (`user-reviewed`, 정본 문서) / `arka-living-sim` (`fictional` — 비정본 시뮬레이션 사건 8건).
- **비정본 시뮬레이션 사건** (정본 연표 불변): D+6~11 `gate-selene` 차단(셀레네 부족 2/일) → D+12 재개(0 회복) · D+15~20 `gate-idra` 차단(이드라 부족 4/일) → D+21 재개(0 회복) · D+10~17 `carcados-artisan` 게이트 이동 + 심연 기록소 임시 관할 → D+18 복귀.

## 4. 호스트 어댑터 (`ARKA_LIVING_ADAPTER`) — 시간의 호흡 연동
- `stepDay(world, ctx)` = `advanceTo(day+1)` + `autoObserve(world, day, ctx)`. `syncToDay(world, ctx, targetDay, 128)` 를 `animate()` 에서 `floor(timeFlow.day())` 로 호출 → **⏸ 정지 · 1× 0.5일/초 · 5× 2.5일/초 · 30× 15일/초**.
- `autoObserve`: 하루가 지날 때마다 기체 5기(정렬 순)에 대해 `rigId:day` FNV 해시로 결정적 **관측 운용 4~8h**, 마모 ≥ 1500 이면 **정기 정비 −600**, `day % 30 === 0` 이면 **정기 부품 교체**(250). 자동 기록 상한 `AUTO_LOG_CAP = 320`건(기록 스냅샷 크기 보호). 같은 날 수동 기록이 시간 한도를 채웠으면 그 항목만 건너뛴다.
- `manualService(world, ctx, rigId, kind)`: `operate`(8h) · `repair`(400) · `replace-part`(parts 순환). 실패는 `friendlyError()` 로 한국어 안내.
- **기록(연대기) 연동**: `sealChronicle()` 이 `living.world.save()` 를 스냅샷에 포함 → `restoreChronicle(id)` 가 `restoreWorld()` 로 재생 복원 + `timeFlow.setDay(snap.day)` 동기화.
- **직위 연결**: `tradeClerk(siteId)` · `routeObserver()` · `machineStaff(machineId)` — `draft · 이름 미확정` 배지 그대로 로그에 표시.

## 5. 검증 (`ARKA_LIVING_ADAPTER.verify()`)
1. **수지 보존** — 500일: 불변식 위반 0 · 재고 `[0, capacity]` 이탈 0 · D+6/11 셀레네 부족 2 → D+12 0 / D+15/20 이드라 부족 4 → D+21 0 · 누적 부족 36 · 넘침 0.
2. **시간 압축 동치** — 90일 일괄 `advanceTo(90)` = 90회 1일 스텝 = 7일 예산 재개(13배치) `view()` 완전 일치 · `focus/hour` 변경 시 시각 지표·detail만 변하고 `save()` 불변 · 집중=`local-hourly` / 원거리=`remote-daily` · 원거리 `visualActivity` 없음.
3. **기체 생애 이벤트 재생 복원** — 운용 8h(마모 80) → 정비 −30(50) → 부품 교체(0) → 재운용 6h(60) 후 `save()` → `restoreLivingWorld()` `view()` 완전 일치 · `carcados-artisan` 출처 사건 D+10 게이트/기록소 → D+17 유지 → D+18 카르카도스/변경 복귀 · 저장본 동결 · 개정 지문 불일치 거부 · 위조 소유권/항로 필드 무시 · `rig-owner` 서비스 거부 · 잘못된 동작 원자성 · 자동 기록 24일→40일 연속성 일치.
