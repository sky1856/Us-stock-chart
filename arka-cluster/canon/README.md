# 《아르카 성단》 단일 정본 DB (`arka-cluster/canon/`) — Zero-Drift Gate

> **한 곳에서만 정의하고, 어긋나면 자동으로 막는다.**
> 사용자 지시: `"세계관 및 인물관계 기체연동 등 중요한 사항들은 계속 기록 연동하고 로직 작성저장"`, `"전체적으로 세계관이 연결되어야하고 부분수정하면서 따로 안맞게 노는게 없도록"` (2027-01-02)
> 설계 스펙: `notes/arka-canon-sync-spec.md` · 협업 규칙: `arka-cluster/COLLAB_HUB.md §6`

## 1. 파일 지도

| 파일 | 역할 | 핵심 원칙 (`Issue #1027`) |
| --- | --- | --- |
| `world_timeline.json` | 행성 4 · 게이트 1 · 세력 4 · 가문/기사단 4 · 시대 5 · 사건 5 · 제작 연혁 | **서사 시계 2개 분리** — `storyDate`(작중 역사) vs `revealOrder`(열람 순서) |
| `characters.json` | 정본 인물 8인(주역 4 + 부하 4) + 확장 로스터 | **독립 ID** · 소속/역할은 덮어쓰지 않고 `affiliations[]` · `machineLinks[]` · `events[]` 이력으로만 누적 |
| `relationships.json` | 기사 ↔ 별의 신부 ↔ 가문/기사단 ↔ 세력 ↔ 기체 관계 30건 | 시점별 유효일 `effectiveFrom/To`(사건 ID 참조) · `trust/bond/rivalry` · `contract` · `history[]` |
| `machines.json` | 기체 1~5호기 · 격납고 5(정본 2 + 자리표시자 3) · 전투기술 15 · 판본(GTM/MH) · GLB · 손 소켓 | `bayId` · `combatArts[].ritualId` · `canonViews` · `handSocket` 직접 참조, **판본 태그 분리** |
| `sync_manifest.json` | 동기화 시각 · 머지 PR 커밋 · 소스 검증 플래그 · 정본 SHA-256 · 어댑터/별칭 표 | **검증기 통과 시에만 갱신** — 정본 JSON 해시가 다르면 FAIL |
| `verify_canon_sync.py` | Zero-Drift 자동 검증기 (오류 0 이어야 통과 + 음성 셀프테스트 10건) | 고아 ID · 중복 · 날짜 모순 · 죽은 경로 · 모듈 불일치 · 해시 불일치를 FAIL |
| `README.md` | 이 문서 | Zero-Drift 규칙 · ID 규칙 · 갱신 절차 |

## 2. 실행

```bash
python3 arka-cluster/canon/verify_canon_sync.py                  # 전체 검증 + 음성 셀프테스트
python3 arka-cluster/canon/verify_canon_sync.py --no-self-test   # 본 검증만
```

- 종료 코드 `0` = PASS(오류 0 + 셀프테스트 PASS), `1` = FAIL.
- 로컬 전용(미푸시) 경로는 `workspace-local` 스코프로 선언하며 **경고만** 남기고 오류로 세지 않는다. `repo` 스코프 경로가 하나라도 없으면 `E-PATH-DEAD` 로 FAIL.
- 로컬 루트 자동 판별: `ARKA_LOCAL_ROOT` 환경변수 → 없으면 저장소 상위 2단계의 `arka-cluster/` 존재 여부. 로컬 루트가 없으면(CI 등) 로컬 전용 경로 검사는 조용히 건너뛴다.
- `--no-git` 으로 git 커밋 계보 검사 생략 가능, `--no-hash` 로 매니페스트 해시 검사 생략 가능.

### 마지막 검증 결과 (2027-01-02)
- `checks=1362 · errors=0 · warnings=0` — **PASS** (2027-01-02 1호기 v4.1 통합 마스터 · 21.0 m 정본 · 형제의 나라 설정 반영 후 재검증)
- 음성 셀프테스트 **10/10 PASS**: 고아 `relationship.from` · 중복 기체 ID · 타임라인 40년 침묵 모순 · 죽은 repo 경로 · 미선언 의식 명칭 이탈 · 미선언 전투기술 별칭 · living-world 소유 불일치 · `revealOrder` 중복 · 매니페스트 해시 불일치

## 3. Zero-Drift 규칙

1. **단일 정본 강제** — 행성·세력·인물·관계·기체·격납고·전투기술·리깅 스펙은 `arka-cluster/canon/*.json` 한 곳에서만 정의한다. 문서·코드·검증기·시뮬레이션은 모두 이 정본 ID 를 참조하며, 다른 파일에 이름/관계/좌표를 하드코딩 복사하지 않는다.
2. **부분 수정 자동 차단** — `verify_canon_sync.py` 가 아래 중 하나라도 잡으면 FAIL (머지·푸시 보류):
   - 고아 ID 참조 (`relationships.from/to`, `pilotId/partnerId`, `bayId`, `planetId`, `factionId`, `eventId`, `staffSlotId`, `ritualId`, `brideId`, `causes`)
   - 중복 ID · 네임스페이스 충돌(예: 인물과 기체가 같은 canon ID)
   - 타임라인 날짜 모순 (`storyDate.sortKey` ↔ 달력/연도 불일치, `dateInvariants` 위반, `revealOrder` 1..N 중복/누락)
   - 죽은 `repo` 경로 (art·models·modulePaths·adapters)
   - 병합 모듈과의 불일치 (아래 §4 표)
   - `sync_manifest.json` 해시 불일치 (정본 JSON 을 고치고 매니페스트를 안 고친 경우)
3. **확정 시 한 묶음 갱신** — 새 인물·기체·행성·격납고·PR 이 확정될 때마다 문서 메모만 남기지 않고 `canon/*.json` + `sync_manifest.json` + `verify_canon_sync.py` 통과를 한 커밋으로 갱신한다.
4. **외부 원본 분리** — MUSE `arka-all-share.zip` · `arka-planets-12.zip` 등 외부 원본은 `externalSources[]` 에 `verified:false · reviewStatus:"external-unreviewed"` 로만 기록하며, 검토 전에는 정본에 섞지 않는다.

## 4. 병합 모듈 1:1 대조 (검증기가 실제 코드를 파싱)

| 모듈 | PR | 정본이 대조하는 것 |
| --- | --- | --- |
| `arka-cluster/sim/arka-world-sim-v1.js` | `#1040` (`33f8513b`) | `ROLES` 6종 ↔ `characters[].worldSimRole`, `ERAS` 5시대 ↔ `world_timeline.eras`, `DAYS_PER_YEAR` 360 ↔ `calendar.daysPerYear` |
| `arka-cluster/sim/arka-world-sim-v2.js` | `#1041` (`d90ba329`) | `BOND_KINDS` ↔ `relationships[].bondKind` |
| `tools/multiview-color-proj/*` | `#1048` (`fe1a3820`) | 3뷰(front/side/back) 계약 ↔ `machines[].canonViews.multiviewInput` |
| `arka-cluster/ritual/arka-ritual-sequence-v1.js` · `arka-resonance-sync-v1.js` | `#1051` (`f36a0b26`) | `RITUALS` 15종 ↔ `combatArts[].ritualId/ritualMachine/tier/haloStage/ritualName` (15종 1:1), 공명 임계값 ↔ `machines.resonance` |
| `arka-cluster/laws/combat-arts.md` | 동기화 `584b3a27` | 15 전투기술 이름·순서 ↔ `combatArts[].name` |
| `arka-cluster/living-world/arka-living-definition.js` | 본문 내장 | 거점 5 ↔ planets+gateways, 세력 4, 교역로 8쌍, 기체 5(rigId·owner·site·parts·name) ↔ `machines[].livingWorld` |
| `arka-cluster/data/world-data.js` | 라이브 | `MACHINES` 5(unit·nameKo) ↔ `machines`, `RELATIONS` 비구조 엣지 9건 ↔ `relationships[].worldData` (양방향 커버리지) |
| `arka-cluster/data/staff-roster.js` | 라이브 | 12직위 `systemId`·`linkMachineId`·`charId` ↔ `characters[].staffSlotId` |

## 5. ID 규칙과 공식 별칭표 (`sync_manifest.json`)

### 5-1. 기체 canon ID ↔ 라이브 코드 ID
| 정본 기체 ID | 이름 | 라이브 코드 ID (`liveIds`) | 상태 |
| --- | --- | --- | --- |
| `golden-shadow` | 〈황금의 그림자〉 | `golden-shadow` | canon |
| `silver-dawn` | 〈백은의 새벽〉 | `silver-dawn` | canon |
| `crimson-guard` | 〈진홍 수호기〉 | `imperial-guard` | draft (설정 미확정) |
| `karkados-craft` | 〈카르카도스 공방기〉 | `carcados-artisan` | draft |
| `idra-scribe` | 〈이드라 기록자〉 | `idra-archivist` | draft |

- **주의(네임스페이스)**: 라이브 rig ID `idra-archivist` 는 인물 canon ID `idra-archivist`(심연 기록관)와 문자열만 같다. 정본 파일 안에서는 항상 **기체 = `idra-scribe`, 인물 = `idra-archivist`** 로 구분한다. 검증기가 교차 네임스페이스 충돌을 FAIL 로 막는다.
- 라이브 코드가 canon ID 로 이행하면 `machines[].liveIds` 와 `sync_manifest.idAliases` 를 같은 커밋에서 갱신한다.

### 5-2. 세력 · 인물 · 가문 별칭
- 세력: `arcadia` ↔ world-data `arcadia-royal` · `dawn` ↔ `dawn-republic` (living-world 는 canon 과 동일 ID)
- 인물: `karkados-master` ↔ 라이브 가칭 `forge_master` · `idra-archivist` ↔ `gate_archivist` (staff-roster `charId`)
- 부하 4인은 `staffSlotId` 로 라이브 12직위 슬롯과 1:1 연결: `aurelion-captain`↔`aurelion-guard-captain`, `selene-scribe`↔`selene-council-scribe`, `karkados-master`↔`carcados-forge-master`, `idra-archivist`↔`idra-gate-archivist`
- 가문/기사단: `house-arcadia-royal` ↔ `arcadia-royal`, `house-kairos-border`(가문명 미확정), `order-white-silver`(백은기사단), `guild-carcados-forge`(draft)

### 5-3. 의식 명칭 선언 별칭 8건 (`machines.nameAliases`)
`laws/combat-arts.md` v1.0(draft) 기술명과 `#1051` 의식 모듈 명칭이 아래 8건에서 다르다. **선언되지 않은 불일치는 FAIL**, 선언된 별칭은 경고 없이 대조 통과한다. 별칭이 더 이상 불일치가 아니게 되면(명칭 통일) 별칭 제거를 요구한다.

| ritualId | 기체 | combat-arts.md 기술명 | #1051 의식 모듈 명칭 |
| --- | --- | --- | --- |
| `ritual-1` | golden-shadow | 황혼의 발도 | 황혼의 서곡 |
| `ritual-2` | golden-shadow | 성관의 낙뢰 | 성관의 공명 |
| `ritual-3` | golden-shadow | 침묵의 수호 | 침묵의 장막 |
| `ritual-4` | silver-dawn | 월광의 관통 | 월광의 도약 |
| `ritual-7` | crimson-guard | 단죄의 수직선 | 수직의 성광 |
| `ritual-8` | crimson-guard | 성전의 종소리 | 성전의 울림 |
| `ritual-10` | karkados-craft | 황동의 절단 | 황동의 회랑 |
| `ritual-12` | karkados-craft | 구리 쐐기 방벽 | 구리빛 육각 장막 |

(나머지 7건은 명칭 일치: ritual-5 은하의 잔상 · ritual-6 빙청의 베일 · ritual-9 진홍의 장막 · ritual-11 성좌의 보정 · ritual-13 심연의 공명곡 · ritual-14 잊힌 서고의 해독 · ritual-15 보라빛 정적)

### 5-4. 서사 시계 2개 (`world_timeline.json`)
- `storyDate` — 작중 역사 시점. 달력 2종: `imperial`(제국력, order 0) · `sin`(신력, order 1). 비교 키는 `[calendar.order, year]` 이며 `storyDate.sortKey` 와 정확히 같아야 한다.
- `revealOrder` — 독자에게 공개되는 순서(1..N 유일). `storyDate` 와 독립이며 역전될 수 있다 (예: `ev-golden-shadow-fallen` 은 신력 412년이지만 1화 도입에서 가장 먼저 공개되어 revealOrder 2, `ev-golden-shadow-awakening` 은 신력 452년 현재 본편으로 revealOrder 5).
- `dateInvariants` — 데이터로 선언한 날짜 불변식: 40년 침묵(`412 → 452 = 40`) · 현재 본편 452년 · 선후 관계 3건. 위반 시 `E-INVARIANT`.
- `productionLog[]` — 현실 제작 이정표(MUSE 1~3차 목표·Batch 1 머지·정본 DB 신설). 작중 역사(`events[]`)와 섞지 않는다.

### 5-5. 1호기 21.0 m 확정 프레임 · 황금↔백은 형제의 나라 (`machines.frame21m` · `siblingLineage`)
- **전고 21.0 m** (외장 20.995 m = 19.0 m × 1.105) — `machines[golden-shadow].height = "21.0m"`.
- **탑승자**: 별의 기사 카이로스 **y 14.2 m** (F1 반좌식) · 별의 신부 세레나 **y 15.9 m · X=0.000 m 정중앙** — **둘 다 +Z 정면**. 흉강 y 13.50–16.63 m(실내 높이 3.13 m), 해치 스트로크 1.1713 m/매.
- **별에너지 코어 1기**: 복부 단전(중심 `[0, 11.61, 0.09]`) · **Ø 1.92 m** 케이지 · 이중 격벽 간격 0.61 m — 단일 코어(무릎 구슬 없음).
- **2단계 광배 `GS_V4_Halo`**: 기본 idle = `Halo_Ring_00` 1겹 / 각성 = `Halo_Ring_01~05` + `Halo_Bridge_Cross`(중심 `[0, 18.288, −1.967]` · R 2.674 m).
- **형제의 나라**: 황금(아우렐리온 · 1호기 〈황금의 그림자〉) ↔ 백은(셀레네 · 2호기 〈백은의 새벽〉)은 **원래 한 뿌리 형제의 나라**. 같은 계보의 기체 설계 양식(유사한 슬렌더 도자기 실루엣 · 투구 라인 · 21.0 m 표준 프레임)을 공유하며 **태양/황금/대검 ↔ 달(초승달)/백은/직창**의 대칭 구도. → `world_timeline.siblingLineage` · `machines[].siblingLineage` · `relationships[rel-arcadia-dawn-sibling-origin]`(type `lineage`). 지금의 냉전(`rel-arcadia-dawn-coldwar`)·숙명의 라이벌(`rel-goldenshadow-silverdawn-rivalry`)과 별개로, 뿌리는 하나다.

## 6. 경로 스코프
| scope | 의미 | 검증기 처리 |
| --- | --- | --- |
| `repo` | `origin/main` 에 머지된 파일 | 없으면 **FAIL** (`E-PATH-DEAD`) |
| `workspace-local` | 작업 워크스페이스에만 있는 파일(미푸시 문서·로컬 GLB·canon-complete PNG·Hand Kit 등) | 로컬 루트가 있으면 존재 확인, 없으면 경고/건너뜀 |
| `external` | MUSE 공유 zip 등 외부 원본 | 검사 안 함(출처만 기록) |

## 7. 갱신 절차 (체크리스트)
1. `canon/*.json` 해당 항목을 고친다 — 소속/역할 변화는 기존 값 덮어쓰기 금지, 새 `events[]`/`affiliations[]`/`history[]` 로 추가.
2. 새 사건이면 `world_timeline.events[]` 에 `storyDate` + `revealOrder` + `chronologyIndex` 를 부여하고, 필요하면 `dateInvariants` 를 추가.
3. 새 기체/격납고/전투기술이면 `machines.json` 의 `bays`·`combatArts`·`canonViews`·`glb`·`livingWorld` 를 함께 채우고 `nameAliases` 를 갱신.
4. 새 관계면 `relationships.json` 에 `from/to`(정본 ID 만) · `effectiveFrom` · `contract` · `history` 를 채운다. 라이브 world-data 엣지와 연결되면 `worldData` 매핑을 명시한다.
5. `sync_manifest.json` 의 `canonFiles[].sha256` · `syncedAt` (해당 시 `sources[]`·`idAliases`) 를 갱신한다.
6. `python3 arka-cluster/canon/verify_canon_sync.py` → `errors=0` + `self-test 10/10 PASS` 확인 후 커밋.

## 8. 미해결 · 후속 정렬 항목 (`sync_manifest.pendingAlignments`)
- **의식 명칭 8건**: `combat-arts.md`(draft) ↔ `#1051` 모듈 명칭 차이 — 현재 선언 별칭으로 관리. 후속 PR 에서 한쪽을 정본에 맞춰 통일.
- **기체 3·4·5호기 라이브 ID**: `crimson-guard`/`karkados-craft`/`idra-scribe` ↔ `imperial-guard`/`carcados-artisan`/`idra-archivist`. `idAliases` 로 1:1 대조 중. 라이브 코드 이행은 후속 PR.
- **로컬 전용 문서/아트**: `machines/*.md`·`characters/*.md`·`chronicles/*.md`·`laws/world-logic.md` 는 main 미동기. 인물 05~08 정본 3뷰 PNG(`art/characters/canon/…`)와 기체 `art/machines/canon-complete/unit-{1..5}/` PNG 는 로컬 전용이며, 라이브로는 `art/canon/…` webp(주역 4인 + 1~5호기)만 repo 에 있다.
- **3D GLB**: 1호기는 **v4.1 통합 마스터 1파일**(`models/golden_shadow_v4_1_master.glb` · 23.61 MiB · 21.0 m · `body_shell`·HandKit v2.4-cowl·`GS21_Interior_v4`·`GS21_AbdomenCoreV2`·`sword_socket`·`GS_V4_Halo`·Idle/Walk/TwilightDraw)이 repo 실배선 검증됨(2027-01-02, 구 v4.3 본체·콕핏 v2·대검 v4.1 파일 대체). 2호기(v4.3 압축본)도 repo 실배선. 3호기 v4.3 은 로컬(`downloads/unit-3-crimson-guard-3d/v4_3/`)만 존재, 4·5호기는 `glbStatus:"pending"`.
- **격납고**: 정본 2종(아우렐리온 지하 원형 왕실 사일로 · 셀레네 빙하 대리석 수면 도크)만 canon bay. 3~5호기 bay 는 placeholder (MUSE M-2 3호기 격납고 시안 · GEMINI G-2 베이 레지스트리 수령 전).
- **Hand Kit v2**: `wrist_socket_R/L` 좌표 원본(`downloads/golden-shadow-3d-canon/final_master_v3/wrist_socket.json`)과 손 4종 GLB(`downloads/hand-kit-v2/`)는 로컬 전용(draft). 5기체 공통 적용 예정.
- **검증 상태**: `#1040`/`#1041`/`#1051`/`#1048` 모듈은 `verified=false · applied=false`(호스트 실배선 전)이며, 본 정본 게이트는 **스키마·ID·경로·수치의 1:1 대조**를 보증한다(런타임 동작 검증은 각 모듈 QA 소관).
- **실기기**: 실제 iPhone Safari FPS·발열은 미측정(기존 한계 유지).
