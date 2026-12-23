# 《다크 솔트》 CHANGELOG

`medieval-guild/index.html` 의 `src/main.js?v=` 캐시 버전 기준. 버전 태그는 차트분석기 태그와 겹치지 않게 `darksalt-vNN` 을 사용한다.

---

## v86 — 2026-12-23 · 태그 `darksalt-v86`

**캐시 버전**: `main.js?v=86` · **통합 PR**: [#558](https://github.com/sky1856/Us-stock-chart/pull/558) (merge `2507d4a` 2026-12-23T02:04:43Z) · **핫픽스 PR**: [#559](https://github.com/sky1856/Us-stock-chart/pull/559) (merge `60c459e` 2026-12-23T02:19:53Z)

### 핵심 변경
- **다종 갑옷·두건 디테일 (PR #552 → #558 포함, merge `1a4449a` · head `8285b8c`)** — `gear_variety_v83.js`: 흉갑 6종(천옷·가죽 조끼·사슬·아르덴 판금·룬 경갑·성소 황금) 다층 고딕 구조(고르제·플라카트·라메·메달리온·리벳), 견갑 6종, 가죽 두건(아치 개구부·2겹 어깨 카울), 투구 확장. `shellGeoV85` 강건 법선/와인딩. PC/모바일 LOD(`resolveGearLodV85`). 방패 180°·긴 망토 경로 유지.
- **몬스터·동료 3D 디테일 (PR #555 → #558 포함, merge `984cd62` · head `7fce4a6`)** — 신규 `monster_ally_detail_v86.js`: 몬스터 5종 + 동료 7종(12종) 다층 파츠(plate/silhouette/contrast)·대비 재질 `trim`/`shade`·`fitScale` 리그 스케일 정합·PC/모바일 LOD 예산. dispose 멱등·원자적 교체·rest-pose bake.
- **본편 배선 (PR #558, `a167379`)** — `dungeon3d.js` `makeSpriteActor`: `createActor3D` 직후 `wireMonsterAllyDetailV86(THREE, model, { lod: MOBILE_TIER ? 'mobile' : 'desktop', fresnel: V48.fresnel })`. 신규 `monster_ally_detail_v86_wiring.js`. 피격 발광 목록(`model.matsList`= `matsObj.list`)에 `trim`/`shade` 합류 · dispose 훅 · `debug().v86`/`api.v86()`. `darkchoco_actors_3d_v47.js` `model.matsList` 공개(2줄).
- **핫픽스 (PR #559, `04e2879`)** — DOT REVIEW #7975851667: V48 프레넬 뱅크 강참조 Map 누수 차단. 소유 대비 재질 `dispose` 이벤트 1회 정리 훅(unpatch + matsList 제거) · WeakMap 소유 레코드(직접 `handle.dispose()`→`rewire` 대응) · `bindActorFresnelCleanup`(모든 액터 소유 재질만 unpatch, 공유 재질 premature unpatch 0).

### 검증
- Node: `test_monster_ally_detail_v86.js` **859/859** · `test_darkchoco_v86_wiring.js` **92/92**(실제 `createFresnelRimBank` 150회 교체 회귀 포함) · `test_darkchoco_v49_bridge.js` **36/36** · `test_darkchoco_actors_3d_v47.js` **204/204** · `test_darkchoco_v85_wiring.js` **60/60**
- WebGL2 QA: `smoke_gear_v85.py` OK(errors 0 · desktop 86,624 / mobile 35,408 tris · 법선 불일치 0·중복 0·퇴화 0) · `smoke_monster_ally_v86.py` OK(계약 23/23 · errors 0)
- 헤드리스 실부팅 스모크 `qa/live_v86_integration.py` (데스크톱 1440×900 · 모바일 가로 844×390@2x): 콘솔/페이지/HTTP 에러 **0** · `v49 features 40/40`(모바일 38/38) ok
  - v85 갑옷·두건(가방 3D 영웅): 흉갑 `v83_armor_arden_plate` **7,348 tris → 모바일 2,904** · 두건 `v83_helm_leather_hood` **4,332 → 1,876**
  - v86 몬스터·동료: 던전 1층 `attached 20/22` (skeleton_warrior/archer/champion · ally_mage_f · ally_valen) · 보스 3층 `attached 13/14` (azgorath fitScale 2.527 포함) · 전 항목 `lod` 일치 · `budgetOk` · `flashMats true` (데스크톱 skeleton 890 → 모바일 508 · azgorath 1,456 → 670)
- 무접촉: 제미나이 act2 패치(#557) · `gear_variety_v83` stats/블록 ID · 시세 데이터

### 참고 (남은 한계)
- iPhone 실기기 GPU/발열/FPS 미측정(헤드리스 Chromium SwiftShader).
- 라이브 던전 실부착 확인은 12종 중 7종(skeleton 3 · corrupted_demon · azgorath · ally_mage_f · ally_valen), 나머지 동료 5종은 Node 계약·preview 하네스 검증.

---

## v85 — 2026-12-22 · 태그 없음(`darksalt-v86` 이전)

**캐시 버전**: `main.js?v=85` · **PR**: [#551](https://github.com/sky1856/Us-stock-chart/pull/551) (merge `e36dbd8` 2026-12-22T23:33:25Z)

### 핵심 변경
- **다크초코 3D 엔진 v4.9 ?v=85 실배선** — ASTRA 어댑터 10개(shader→WaterCaustics · scene→PhaseAtmosphere · frameBudget · #543 ImportanceRefresh · #527 resourceStream · #531 visibility/indirectLight/gpuFootprint+WebGL2 폴백 · #549/#550 controlCap · #518 broadphase/replay · #530 meleeCcd · #527 CSM `active` 모드) + #497/#504 시각 모듈 6종(WaterCaustics·AmbientDrift·BossArenaBarrier·LightShafts·StepRipples·PhaseAtmosphere). 브리지 버전 `85.0.0`.
- (`?v=85` 갑옷·두건 모듈 PR #552 는 v86 통합 PR #558 로 함께 반영)

### 검증
- `test_darkchoco_v85_wiring.js` 60/60 · `test_darkchoco_v49_bridge.js` 36/36
- 헤드리스 실부팅(v85): `v49 features 40/40`(모바일 38/38) ok · ASTRA 어댑터 11개 생성 · 콘솔/페이지/HTTP 에러 0 · 캡처 `downloads/live-v85-engine.png`(1440×900) · `live-v85-mobile.png`(844×390@2x)

---

## v84 — 2026-12-22 · 태그 없음(`darksalt-v86` 이전)

**캐시 버전**: `main.js?v=84` · **PR**: [#534](https://github.com/sky1856/Us-stock-chart/pull/534) (merge `238e8ac` 2026-12-22T05:53:39Z)

### 핵심 변경
- **다크초코 3D 엔진 v4.9 통합** — 13~24탄 12 PR(#460·#471·#476·#490·#497·#499·#504·#511·#518·#527·#530·#531) 병합 + MUSE 4건·DOT 반례 4건 보완 + 본편 브리지(`darkchoco_v49_bridge.js`) 연결.

### 검증
- 헤드리스 실부팅(v84): `main.js?v=84` · 콘솔/페이지 에러 0 · `darkchoco_v49_bridge` 로드 · 캡처 `downloads/live-v84-engine.png`
