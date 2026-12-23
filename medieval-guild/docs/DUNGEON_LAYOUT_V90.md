# 멀티룸 던전 구조 v9.0 (`dungeon_layout_v90.js`)

《다크 솔트》 **"통네모 방" 탈출 — 층별 복합 멀티룸 던전**의 독립 순수 설계 모듈입니다.
벽 · 바닥 · 충돌 · 스폰 · 아치/문틀 · 기둥 · 미니맵 · **쿼터뷰 시야 컷어웨이** 가 전부 같은 좌표계(XZ 미터, +z = 남)와
같은 기하 원본(rooms + corridors + arena polygon)에서 파생됩니다.

- 모듈: `medieval-guild/src/dungeon/dungeon_layout_v90.js` (신규 · 독립 모듈)
- 테스트: `medieval-guild/qa/test_dungeon_layout_v90.js` → **3700 pass / 0 fail — ALL PASS**
- 평면도: `/workspace/downloads/dungeon-layout-v90-blueprints.png`
- **본편 무수정** — `index.html` · `CHANGELOG.md` · `styles/dungeon.css` · `src/dungeon_ui.js` · `src/dungeon3d.js` ·
  `src/dungeon/darkchoco_v49_bridge.js` 를 건드리지 않았습니다. 배선은 `?v=89/?v=90` 통합 단계에서.

실행:

```bash
node --experimental-default-type=module medieval-guild/qa/test_dungeon_layout_v90.js
# ── v90 멀티룸 던전 구조 QA: 3700 pass, 0 fail ──
# ALL PASS
```

---

## 1. 3층 구성

| 층 | id | 이름 | 크기 (X×Z) | 방 | 복도 | 기둥 | 아치 | 벽 | 스폰 | 보행면적 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `catacomb` | 카타콤 미궁 | 37 × 32 m | 5 | 4 | 8 | 9 | 40 | 18 | 472.25 m² |
| 2 | `cloister` | 순환 회랑 | 35.1 × 41 m | 4 | 11 | 4 | 8 | 52 | 24 | 646.5 m² |
| 3 | `cathedral_boss` | 잿불 대성당 | 28 × 55.01 m | 3 | 2 | 6 | 3 | 24 | 22 | 1054 m² |

### 1층 · 카타콤 미궁 (`catacomb`)
- **입구 안전방**(`entry_hall` 10×8, 몹 0) → **꺾인 좁은 복도**(`c_bend` 폭 3.0, 3구간 L자 + 복도 문틀 아치) →
  **갈래길 회랑**(`crossroads` 8×6) → **서쪽 납골당**(`ossuary` 12×9, 기둥 4 엄폐) / **동쪽 제단방**(`altar_chamber` 10×10, 기둥 4 + 제단) →
  **계단실**(`stairwell` 10×8, 출구 `(8, -8.6)` + 정예).
- 지형지물: 기둥 8(납골당 4 · 제단방 4), 아치 9(벽문 8 + 복도 프레임 1), 스폰 구역 6.

### 2층 · 순환 회랑 (`cloister`)
- **입구 전실**(`entry_vestibule` 10×8, 몹 0) → 남쪽 회랑 → **중앙 안뜰 · 기둥실**(`garth` 11×12.5, 기둥 4) +
  **좌·우 우회 회랑**(`cloister_west` / `cloister_east` 폭 3.2) + 남·북 회랑(`south_ambulatory` / `north_ambulatory`)의 **고리 루프** →
  안뜰 사방 관문(남/서/동/북) → **북쪽 심층 통로**(`c_deep`) → **북쪽 출구 전실**(`descent_hall`, 계단 출구) .
- **숨겨진 성물 보관소**(`reliquary_vault` 8×8, `arch_vault` hidden, 통로 폭 2.8) — 동쪽 회랑 밖 보물/정예 방(챔피언 1 + 악마 2 + 보물상자).
- 몰이·카이트 루트: 남→서→북 / 남→동→북 우회 2갈래 + 안뜰 관통 4방향 관문(각 통과 폭 ≥ 3.0 m, 기둥 간격 ≥ 4.1 m).
- 스폰 구역 8(안전·초입·회랑 4·출구 정예·보관소 정예).

### 3층 · 잿불 대성당 (`cathedral_boss`)
- **입구 성소 전실**(`sanctum_vestibule` 10×8, 몹 0) → **중앙 신랑**(`nave` 28×17: 좌우 기둥열 x=±5 각 3개 — 간격 4.5 m,
  중앙 통로 8.4 m + 좌우 대칭 곁복도 8.2 m) → **아치 관문**(`c_gate` 폭 8.0, `arch_rood_screen` / `arch_arena_gate` 개구부 실측 8.0 m) →
  **팔각 보스 제단 아레나**(`boss_arena`, 중심 `(0, -28)`, 외접원 R=13.0 → 내접원 r=12.0104, 면이 N/S/E/W 축과 평행).
- 보스 아레나 기준: 내접원 12.01 m ≥ 10, **보스 벽 여유 = r − 아즈고라스 반경 1.9 = 10.11 m ≥ 6**,
  중심 반경 8 m **회피 링 72샘플 전부 보행 가능**, **아레나 내부 기둥 0**(전신 시야), 보스 스폰 `(0, -34)` 벽 여유 6.01 m ≥ 1.9+2.0,
  관문 개구부 8.0 m ≥ 6.0. 제단 장식 `(0, -38.2)` r=2.4(비충돌), 출구 = 제단(`boss_altar`, 격파 후 귀환).
- 스폰 구역 6: 신랑 초입 3 · 신랑 중반 4 · 좌우 곁복도 4 · 관문 정예 2 · **보스방 9(아즈고라스 1 + 호위 8)**.

---

## 2. 스폰 구성 (총 64)

| 층 | safe | threshold(초입 소규모) | mid(중반 분대) | deep(심층 정예) | boss(보스방) | 합 |
|---|---|---|---|---|---|---|
| 1 | 0 | 3 | 12 | 3 | – | **18** |
| 2 | 0 | 3 | 15 | 6 | – | **24** |
| 3 | 0 | 3 | 8 | 2 | 9 | **22** |

- 1층: 해골 전사 12 · 궁수 4 · 챔피언 2 (기존 1층과 같은 18마리 구성)
- 2층: 전사 9 · 궁수 5 · 타락한 악마 8 · 챔피언 2 (기존과 같은 24마리, 악마 비중↑)
- 3층: 아즈고라스 1 · 전사 9 · 궁수 6 · 악마 4 · 챔피언 2 (기존 11 → 22마리, 아치 관문·곁복도 전투 추가)
- 안전 구역: 각 층 `entry_safe` 구역은 0마리이며, 모든 스폰 포인트는 안전 구역 경계에서 **≥ 1.0 m**(`SPAWN_SAFE_MARGIN`) 밖.

---

## 3. 단일 기준 데이터 → 파생

```
FLOOR_SOURCES (rooms · corridors · arches · pillars · arena · spawnZones · exit · props)
        │
        ├─ rooms(rect/polygon) + corridors(축 정렬 폴리라인 × 폭, rect 목록) ──▶ walkRects ∪ polygon
        │        │
        │        └─ 좌표 압축 격자 경계 추출(+정8각형 변 교차 절단) ──▶ colliders[] (안쪽 법선 nx,nz + facing/cutawayRole)
        ├─ entrySafeZone = 입구 방 rect · exit · playerStart
        ├─ spawnZones → spawnPoints[] (type→radius = rules.js ENEMIES 와 동일 사본)
        ├─ minimap: 모든 형상을 bounds 기준 [0,1] 정규화(u,v / ru,rv / widthU,V) — 여백 0.02
        └─ stats: 티어·타입 집계, 보행 면적(0.5m 샘플)
```

- 문 개구부는 "복도 rect 가 방 벽을 뚫은 실제 빈 구간"으로 **자동 생성**되며, `measureArchClearance()` 로 실측합니다
  (1층 3.0 m · 2층 3.2/3.0/2.8 m · 3층 5.0/8.0/8.0 m — 모두 `MIN_ARCH_WIDTH = 2.8` 이상, `arch.width = 개구부 + 0.6` 문틀).
- 모든 좌표는 미터 단위 XZ 평면이며 +z 가 남쪽(미니맵 v=0 이 북쪽). 방·복도 좌표는 0.1 m 격자에 정렬됩니다.
- `PLAYER_RADIUS = ALLY_RADIUS = 0.5`, `MIN_PASSAGE_WIDTH = 2.4`(플레이어+동료 통과 최소 폭), `MIN_ARCH_WIDTH = 2.8`,
  `MIN_PILLAR_GAP = 2.4`, `MIN_PILLAR_WALL_CLEARANCE = 1.0`.
- `validateLayout(layout)` 이 위 불변식 전부(개구부 실측 · 기둥/스폰 간격 · 법선 프로브 · 티어 쿼터 · 미니맵 [0,1] ·
  보스 아레나 기준 · 컷어웨이 메타 정합)를 검사합니다 → `validateAllLayouts().ok === true`.

---

## 4. 쿼터뷰 시야 컷어웨이 — "벽이있어도 앞에 시야를 안가리게" · "벽뒤에 몹이랑 싸우는데 안보여"

기본 쿼터뷰 카메라는 **남쪽(+z) 위에서 북쪽(-z)을 내려다봅니다**.

### 벽 세그먼트 메타
| 필드 | 값 | 의미 |
|---|---|---|
| `facing` | `north` `south` `east` `west` + 4 대각(3층 팔각) | 벽면이 향하는 8방위 = 보행 가능한 안쪽 법선 방향 |
| `facingAngleDeg` | 0~360 | 법선 각도(+x=0°, +z=90°=남) |
| `cutawayRole` | `low_south` / `side` / `tall_back` (기둥은 `pillar`) | 컷어웨이 역할 |
| `cutaway` | `CUTAWAY_GUIDE[cutawayRole]` | 권장 `{ opacity, heightScale, fade }` |

- `low_south` — 안쪽 법선이 북(-z) 성분: 방의 **남쪽 경계 = 화면 전경 벽**. 시선을 가릴 수 있어
  **`opacity: 0.22 · heightScale: 0.35`** 로 컷어웨이. (3층 층별 low_south 벽: 10 / 13 / 7개)
- `side` — 동/서 측벽(법선 ±x): 가려질 때만 `opacity: 0.45 · heightScale: 0.6`.
- `tall_back` — 안쪽 법선이 남(+z) 성분: 방의 **북쪽 경계 = 배경 벽**. 기본 카메라에서는 시선이 닿지 않아
  **`opacity: 1.0 · heightScale: 1.0`** 유지. 방 안쪽에서 북을 보는 등 비정상 각도에서 실제로 시선을 가릴 때만
  `OCCLUSION_CUTAWAY_GUIDE.tall_back` (`0.35 · 0.5`)을 적용합니다.
- `pillar` — 기둥(원형): `PILLAR_CUTAWAY_GUIDE` (`0.25 · 0.4`).
- 가려진 몹 실루엣(X-ray outline): `SILHOUETTE_GUIDE = { xray: true, depthTest: false, depthWrite: false, outline: true,
  outlineColor: 0xff7a3c, outlineWidth: 2.2, fillOpacity: 0.5, renderOrder: 40 }`.

### API
```js
// ① 단일 시선(플레이어) — opts.actors 를 주면 활성 몹 시선까지 합산
getOccludingWalls(camPos, playerPos, floorRef, opts?) 
//   camPos/playerPos: {x,z} | {x,y,z} | [x,z]  (Y는 무시 — 쿼터뷰 수직 장애물 XZ 투영)
//   opts: { rayRadius=0.35, actors?: [{id,type,x,z,alive?,active?,hp?}], walls=true, pillars=true, activeOnly=true }
//   → { floor, cam, target, rayLength, rayRadius, occluding, count,
//       occluders: [{ kind:'wall'|'pillar', id, occluding:true, cutawayRole, facing?, t, distance,
//                     opacity, heightScale, guide, standingGuide, blocks:['player'|몹id...] }],
//       wallIds, pillarIds, playerBlockedBy, cutaway: { [id]: {opacity,heightScale} }, guide }

// ② 플레이어 + 활성 몹별 가림 판정 → 실루엣 대상 + 가림 벽/기둥 집계
getOccludedActors(camPos, playerPos, actors, floorRef, opts?)
//   actors: [{ id, type?, kind?, x, z, alive?, active?, dead?, hp? }]  — 기본 활성만(alive!==false, active!==false, hp>0)
//   → { floor, cam, playerPos, rayRadius, occluding, playerOccluded, player: Report,
//       actors: Report[], occludedActors: [id], silhouettes: [{id,kind,type,x,z,style:SILHOUETTE_GUIDE}],
//       occluders[], count, cutawayWalls[], cutawayPillars[], cutaway{}, guide, silhouetteGuide }
//   Report = { id, kind, type, x, z, occluded, silhouette, occluderIds[], occluders[], silhouetteStyle? }

// ③ 변환
toMinimap(floor, x, z) / fromMinimap(floor, u, v) / getMinimap(floor)
```

- 시선 판정: 카메라→대상 2D 선분을 반경 `OCCLUSION_RAY_RADIUS = 0.35` m 캡슐로 두고, 벽 세그먼트와의 최근접 거리(≤ 0.35) /
  기둥 원(표면 거리 ≤ 0.35)과 교차하면 occluder. 교차 파라미터 `t ∈ (0, 1]` — 가까운 순 정렬.
  개구부(폭 2.8~8.0 m)는 반폭 ≥ 1.4 m > 0.35 이므로 문으로 보는 시선은 가리지 않습니다.
- `blocks` 에 플레이어(`'player'`)와 가려진 몹 id 목록이 실리므로, 렌더러는
  `cutaway[id]` 로 벽/기둥 투명도·높이를 적용하고 `silhouettes` 로 가려진 몹 외곽선을 그리면 됩니다.

### 검증 시나리오 (QA §E)
- **남쪽 벽 뒤에 선 플레이어** `(0, 19.6)` ← 카메라 `(0, 26)` → 남쪽 벽 `w020`(z=21, `low_south`)이 `occluding:true` · `opacity 0.22` ·
  `heightScale 0.35` 로 검출, `tall_back` 벽은 미검출.
- **북쪽 벽 근처 플레이어** `(3, 14.4)` → 북쪽 벽(z=13, `tall_back`) **미검출**.
- 아치 개구부(중앙 x=0) 너머는 미검출, `rayRadius` 1.6 으로 키우면 문틀 벽이 잡힘(파라미터 동작 확인).
- 기둥 가림: 납골당 기둥 `p_ossuary_4`(`-3.5, 5.5`) 뒤 플레이어 → `pillarIds` 에 포함, `0.25 · 0.4`.
- **벽 뒤 활성 몹**: 플레이어는 보이는데 `m_cross`(갈래길 10, 4.4)만 벽 뒤에 있으면
  `occludedActors=['m_cross']` · `silhouettes[0].style===SILHOUETTE_GUIDE` · `cutawayWalls` 에 가림 벽이 잡힘
  (죽은/비활성/hp 0 몹은 제외, `activeOnly:false` 면 포함). 아치로 보이는 몹은 미검출.
- 전장 시나리오: 안전방에서 북쪽 전장(1층 스폰 18마리 활성 몹)을 남쪽 카메라로 볼 때 — 18마리 중 ≥ 15마리 가림 → 실루엣 대상,
  가림 벽 ≥ 5 + 기둥 ≥ 1 이 `cutawayWalls/cutawayPillars` 에 집계.
- 2층 서쪽 회랑 몹 가림 → `cutawayWalls + silhouettes`, 3층 열린 보스 아레나 내부(기둥 0)는 시선 맑음.

---

## 5. QA (`qa/test_dungeon_layout_v90.js`) — 3700 pass / 0 fail

| 구역 | 내용 |
|---|---|
| A | 모듈 표면 · 캐시 identity · 동결 · 무효 참조 null · validateAllLayouts ok |
| B (3층 공통) | ① 안전 구역 스폰 0 + 경계 여유 ② BFS 100% (모든 방 중심·전 샘플 도달, 출구 도달) ③ 복도 폭·중심선 플레이어+동료(r=1.0) 통과·아치 개구부 실측 ④ 기둥-벽/기둥-기둥/기둥-스폰 간격 ⑤ 보스 아레나 내접원·회피 링 72샘플·보스 벽 여유·기둥 0·관문 8 m ⑥ 미니맵 [0,1] 경계·카운트·왕복 변환 ≤ 0.02 m ⑦ 벽 법선 프로브·isWalkable·resolveCircleCollision (기둥 중심 / 벽 바깥·안쪽·선 위 / 185점 스윕 / 랜덤 300점 × 3층 / 결정론) |
| C | 3층 설계 의도 — 1층 꺾인 복도·납골당/제단방 기둥 엄폐, 2층 고리 루프·숨겨진 보관소·우회 회랑 통과, 3층 대칭 기둥열·곁복도·관문 |
| D | 요약 통계 정합 · 티어/타입 합계 · 포화 없는 참조 |
| E | 쿼터뷰 컷어웨이 — facing/cutawayRole/가이드 상수 · 남쪽 벽 검출 / 북쪽 벽 미검출 / 문 개구부 / 기둥 / 활성 몹 합산(`opts.actors`) / `getOccludedActors` 실루엣·컷어웨이 집계 / 2·3층 |

BFS 샘플 수(0.5 m 격자, 반경 0.5): 1층 1,385 / 2층 1,929 / 3층 3,776 샘플 **전수 도달(100%)**.

---

## 6. 평면도

`/workspace/downloads/dungeon-layout-v90-blueprints.png` (3710×1568) — 1·2·3층 나란히, 고딕 다크 톤.
입구 안전 구역 초록 · 복도/문틀 노랑 · 기둥 회색 · 몹 분대 빨강(초입·중반·심층 별) · 보스 제단/아레나 보라 ·
벽은 `tall_back` 실선 / `side` 얇은 실선 / `low_south` 파선(전경 컷어웨이 대상)으로 구분 표기.

---

## 7. 통합 메모 (?v=89/?v=90 예정)

- 본편 렌더러(`dungeon3d.js`)는 아직 이 모듈을 쓰지 않습니다. 통합 시:
  - `getFloorLayout(floor)` → `walkRects/polygon` 으로 바닥 메시, `colliders` 로 벽 메시(+ `cutawayRole` 로 높이/재질 분기),
    `pillars` → 기둥 인스턴스, `arches` → 문틀, `spawnZones` → 스폰 테이블.
  - `physics3d.js` 대체 또는 병행: `isWalkable(floor, x, z, radius)` / `resolveCircleCollision(floor, x, z, radius)`.
  - 카메라 루프에서 `getOccludedActors(cam.xz, player.xz, activeMonsters, floor)` → `cutaway[id]` 를 벽/기둥 재질 opacity·scale 에,
    `silhouettes` 를 몹 X-ray 외곽선 패스에 적용(프레임마다 호출해도 O(벽×대상) 소형 — 벽 24~52개).
  - 미니맵(`dungeon_ui.js` `drawMinimap`)은 `getMinimap(floor)` 의 정규화 폴리곤/세그먼트로 교체 가능.
- 알려진 한계: 시선 판정은 XZ 2D 투영(벽 높이·카메라 고도·기울기 미반영). 벽 높이 기반 정밀 컷어캐스트는
  렌더러 통합 단계에서 `cutawayRole` / `OCCLUSION_CUTAWAY_GUIDE` 위에 얹으면 됩니다.
