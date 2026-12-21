# 🛡️ 고급 3D 장비 리모델링 시안 v2 (`gear_detail_v2`)

> 박지훈 님 피드백 **"장비들 디테일좀 업데이트 못하나 / 레고같어"** 대응 시안 (본편 무수정 · PR 전 단계).

## 1. 무엇을 바꾸나

| 기존 (레고풍 박스) | 고급 3D 장비 v2 (`gear_detail_v2.js`) |
|---|---|
| `bag_hero_gear_3d.js` — 육각 `CylinderGeometry` 판자 방패 · `BoxGeometry` 칼날/가드 · 구형 캡 투구 · Lathe 흉갑 (hero3d_v43 박스 영웅 소켓) | **UAL 7등신(`ual_standard.glb`) 모델 좌표**에 곡면 스무딩(`shellGeo`/`loftY`/`tube`/`extrude` + 베벨) 파츠로 재구성 |
| v48 기본 장비 — 평면 라메 흉갑 · 단순 투구 · 단일 판자 방패 · 막대 검 | **7슬롯 신규 블록**: `helm` · `chest`(+`fauld`) · `belt` · `shoulderL/R` · `offhandL` · `weaponR` + `cape`(ClothChainV49) |

### ① 방패 — 곡면 카이트 실드 (`GD2_shield_v2`)
- 가로·세로 굴곡 스무딩 셸(두께 16mm) + 진홍 에나멜 필드(법선 해석적 유지 — 셸 뒤집힘 방지)
- **두꺼운 금테 베벨 2단** (외곽 튜브 r=15.5mm · 안쪽 5mm) + **리벳 16개**
- 중앙 **십자 금판**(곡면 추종) + **사자 얼굴 보스**(갈기 10갈래 · 보석 눈 · 왕관 뾰족 3개 · 주둥이)
- 뒷면: 가죽 패드 · 팔 스트랩 2줄 · 철제 손잡이(금 캡)
- v48 `kite_shield` 와 동일 행렬(`Mx`, 왼 전완)로 `DEF-handL` 에 부착 → 포즈 호환

### ② 투구 — 바이저 슬릿 투구 (`GD2_helmet_v2`)
- 돔(사지갑 융기) + **금빛 눈썹 띠/리벳/이마 보석/쐐기 3개**
- **가로 바이저 슬릿**(어두운 내피 + 슬릿 안쪽 은은한 눈의 잔불) · **코가리개(내살 바)**
- 볼·턱 **비버** + 호흡구 3개 + 바이저 힌지 로제트(좌우) + 챠피 포인트(이마 돌출 챙) + 금빛 눈썹 아치
- **곡선 뿔 2개**(흑요석 + 금 고리 3개 + 룬 팁) · **금빛 크레스트(볏)** + 룬 라인
- **목 보호 판금(고르제 2겹)** + 뒷목 플레어 + 어두운 목 라이닝 → `DEF-head`

### ③ 갑옷 — 다층 곡면 흉갑 · 4겹 겹침 견갑 · 벨트/태셋 · 천 물리 망토
- **흉판(breastplate)** · **복판(plackart)** · **폴드 3겹** 겹침(서로 다른 `out` 로 층위) + 금테 2단 + 리벳 + 룬 인레이
- 가슴 **메달리온**(십자 + 사자 갈기 10갈래 + 보석) · **뒷판**(척추 리지 + 등 메달리온 + 룬 라인) · 어깨 멜리 스트랩
- **견갑 4겹** 겹침 폴드런(상단 돔 캡 + 금 고리) · **금빛 날개 크레스트** + 깃 3장 · 작은 십자 문장/보석 → `DEF-upper_armL/R`
- **벨트**(금장 버클 사자/십자 · 스터드 14) + **태셋 2단**(좌우) + 가운데 폴드 수호판 → `DEF-hips`
- **망토**: `ual_hero_v49` 의 `cloth_cape_v49`(ClothChainV49 4본 Verlet) + 금실 테두리 룬 텍스처(`createLegendCapeTextureV49`)

### ④ 대검 — 양면 베벨 · 룬 홈 · 십자 코등이 (`GD2_greatsword_v2`)
- **다이아 단면(양면 베벨) 날**(`loftY` p=1.12) + 절삭날/능선 **베벨 하이라이트**(`steelLight` — v4.9.9 글린트 톤)
- **중앙 룬 홈**: 어두운 풀러 인레이 + 발광 룬 라인 + 룬 글리프 6개(마름모+가로획) 양면
- **금장 칼라(리카소)** + 보석 · **정교한 십자 코등이**(중심 블록 + S자 곡선 퀼리언 + 카운터 퀼리언 + 보석 4)
- **가죽 나선 감긴 손잡이**(헬릭스 랩 5.5바퀴) + 황동 페룰 2 · **다면체 포멜** + 보석 2 → `DEF-handR`

### 재질 (`createGearDetailMaterialsV2`)
PBR `MeshStandardMaterial` — `steelDark`(단조 강철 metalness .90 / roughness .50) · `steelFace`(바이저 면) ·
`steelLight`(베벨 하이라이트 metalness 1.0 / roughness .26) · `gold` / `goldBright` · `rune`(발광) · `gem` · `horn` ·
`leather` / `leatherDark` · `crimson`(에나멜) · `groove`(풀러) · `dark`(내피). v49 고해상도 노멀맵 공유.
*주의: three r147 레거시 컬러 모드에서는 hex 가 선형으로 취급되므로 어둡게 보정된 hex 를 사용한다.*

## 2. 파일

- `src/dungeon/gear_detail_v2.js` — 신규 모듈(순수, THREE·G·kit 주입, `Math.random`/DOM 없음)
- `qa/gear_detail_v2_preview.html` — QA 프리뷰 (compare 3각도 + closeup 2×2, `window.__GD2`)
- `qa/smoke_gear_detail_v2.py` — Playwright WebGL2 실렌더 + 계약 검증 → `downloads/gear-detail-v2-compare.png`, `downloads/gear-detail-v2-closeup.png`
- `qa/gear_detail_v2_ref/` — BEFORE 비교용 스냅샷(PR #489 `bag_hero_gear_3d*.js`) + v49 의존 4파일(import 경로만 상대 조정) — **시안 프리뷰 전용, 본편 아님**

## 3. 통합 방법 (후속 PR 시)

```js
import { registerGearDetailV2, attachGearDetailV2, GEAR_DETAIL_V2_BLOCKS } from './gear_detail_v2.js';

// 1) ual_hero_v49 — 기존 장비 레지스트리에 v2 블록 7개 등록
const hero = createUALHeroV49(THREE, lib, clips, kit, { cls: 'warrior', ... });
registerGearDetailV2({ THREE, G, kit, registry: kit.__gearRegistry });
hero.setShowHelm(true);
attachGearDetailV2(THREE, hero);           // helm·chest·belt·shoulderL/R·offhandL·weaponR 장착
// 망토는 cloth_cape_v49(ClothChainV49) + 금실 텍스처, 무기 인챈트는 필요 시 끄고 룬 홈 발광만 사용
```

- 궁수·마법사: 현재 v2 블록은 warrior 전용 시안. 확정 후 직업별 변형(후드/안틀러·지팡이/활)을 같은 패턴으로 추가.
- `bag_hero_gear_3d.js`: 권장안은 가방 3D 뷰어의 영웅을 **UAL 7등신 + `ual_hero_v49` + `gear_detail_v2`** 로 교체하는 것(비율·디테일 모두 해결).
  불가피하게 박스 영웅(`hero3d_v43`)을 유지하면 v2 빌더를 소켓 로컬 좌표(`R_SwordSocket`·`L_ShieldSocket`·`HelmetSocket`·`Chest`)로 옮기는 어댑터가 추가로 필요(모듈의 파라미터가 UAL 모델 좌표 기준이므로 스케일·베이크 필요).
- 시안 확정 전까지 본편 파일(`index.html`, `dungeon_ui.js` 등)과 PR 은 건드리지 않는다.

## 4. 검증 (스모크 결과 요약)

`python3 medieval-guild/qa/smoke_gear_detail_v2.py` → `qa/gear_detail_v2_report.json`
- 7슬롯 장착 ✓ · 파츠별 메시/삼각형(총 ~90k tris) ✓ · 곡면 정점 밀도 ✓ · PBR 재질 범위 ✓ · 룬 발광 ✓
- ClothChainV49 망토(스킨 메시) ✓ · 무기 인챈트 OFF ✓ · 지오메트리 누수 0 ✓ · 콘솔 에러 0 ✓
