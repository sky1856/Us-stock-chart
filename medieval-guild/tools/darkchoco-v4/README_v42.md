# 다크초코 3D 엔진 v4.2 — 여성 4직업 · 5소켓 장비 탈착 13종 · GLB 애니메이션 + v5.0 알짜 통합 (2026-12-19)

> **v4.3 공유 안내 (2026-12-20)**: 이 폴더의 엔진은 v4.3(`README_v43.md`)으로 갱신되었습니다. v4.2 뷰어 주소 `dark-salt-3d-engine-v4.html`은 이전 공유 링크 유지를 위해 `dark-salt-3d-engine-v43.html`로 자동 이동하는 안내 페이지만 남아 있습니다. 아래 v4.2 문서는 이력 참고용으로 보존합니다.

`downloads/dark-salt-3d-engine-v4.html` 단일 파일(Three.js r147 + OrbitControls + GLTFExporter 임베드, 1.08MB).
100% 자체 프로시저럴 파츠 · 공용 23관절 + 직업별 5소켓 · 남녀 8직업 · PBR 19세트 57맵.

## 1. v4.2 목표 3축
### 1) `.glb` 애니메이션 클립 내장 (`41_glb_anim.js`)
- `ANIM.bakeClips(rig, cls)` — Idle(4.0s) / Run(0.62s) / Attack(1.05·1.36·1.28·0.82s)을 30fps 샘플링해 표준 `THREE.AnimationClip`(관절별 `QuaternionKeyframeTrack` + `Pelvis.position`)으로 베이킹 → `GLTFExporter.parse(..., { animations })`로 .glb에 임베드.
- Attack 타임라인 정규화 수정: `ANIM.apply`가 초 단위 t를 직업 공격 지속시간으로 나눠 0..1로 전달(이전에는 1초 초과분이 잘림).
- **검증**: `verify_all_glb.py`(파이썬 GLB 파서: 클립명/채널/보간 LINEAR/시간 오름차순/길이/쿼터니언 단위/모든 채널 변동) + `verify_anim_glb.py`(Three.js r147 `GLTFLoader` + `AnimationMixer` 재생 — 클립 3개, 22~23트랙, Idle/Run/Attack 모션 회전·이동량 측정, 스킨 23본 바인딩) **16파일 ALL PASS**.

### 2) 5개 소켓 실시간 장비 탈착 UI + 3D 드롭 아이템 13종 (`39_items.js`)
| # | 이름 | 등급 | 소켓 | 구성 |
|---|---|---|---|---|
| 1 | 화염 대검 FLAME GREATSWORD | 전설 | R_SwordSocket | 용융 풀러(발광) · 화염 설화 4쌍 · 불티 · 화염 오라 셸 |
| 2 | 서리 장궁 FROST LONGBOW | 전설 | R_SwordSocket | 빙결 활대 · 얼음 파편 · 서리 오라 |
| 3 | 룬 오브 스태프 RUNE ORB STAFF | 전설 | R_SwordSocket | 발광 룬 오브 + 코어 + 후광 · 회전 궤도 링 · 부유 결정 |
| 4 | 암흑 쌍단검 SHADOW TWIN DAGGERS | 전설 | R_SwordSocket + L_ShieldSocket | 곡선 흑요 블레이드 · 발광 칼날선 · 양손 한 쌍 |
| 5 | 뇌전 스피어 STORM SPEAR | 희귀 | R_SwordSocket | 번개 문양 코어 · 측면 갈퀴 · 스파크 · 뇌전 오라 |
| 6 | 황금 카이트 실드 GOLDEN KITE SHIELD | 전설 | L_ShieldSocket | 태양 엠블럼 + 12광선 + 루비 + 황금 오라 장막 |
| 7 | 가시 원형 방패 THORN ROUND SHIELD | 희귀 | L_ShieldSocket | 목판 원방 + 가시 12 + 독액 핵 + 가시 오라 |
| 8 | 왕관 투구 CROWN HELM | 전설 | HelmetSocket | 왕관 봉 8 + 홍옥 + 코등 가드 + 회전 오라 링 |
| 9 | 후드 마스크 HOOD MASK | 희귀 | HelmetSocket | 라운딩 후드 + 가죽 반가면 + 발광 눈 + 그림자 오라 |
| 10 | 서리 서클릿 FROST CIRCLET | 희귀 | HelmetSocket | 은띠 2열 + 빙결 결정 7 + 서리 오라 링 |
| 11 | 용비늘 폴드론 DRAGONSCALE PAULDRON | 전설 | L/R_PauldronSocket | 비늘 캡 + 겹판 2단 + 용뿔 크레스트 + 등가시 + 녹빛 문양 |
| 12 | 황금 견갑 GOLDEN PAULDRON | 전설 | L/R_PauldronSocket | 황금 캡 + 라메 2단 + 세공 문양 + 홍옥 |
| 13 | 흑요석 견갑 OBSIDIAN PAULDRON | 희귀 | L/R_PauldronSocket | 흑요석 결정 5 + 균열 발광 + 가시 못 + 보라 오라 |

- 좌측 `장비 소켓 EQUIP` 그룹: 투구 / 좌 어깨 / 우 어깨 / 우손 무기 / 좌손 장비 드롭다운(클래스 기본 · 아이템 · 비움(탈착)), 헤더에 장착 수 n/5. `V4.setEquip(sock, id)` · `V4.setEquipBulk({...})` · `V4.getEquipInfo()`.
- 아이템 그룹은 **소켓 노드의 자식(rigid)** 으로 지연 생성·캐시 → 스킨 배칭·GLB 내보내기와 무충돌. 소켓별 기본 장비 메시(`M_<Socket>_*`)는 교체 시 숨김.
- 클래스별 소켓 캐논 프레임 보정(무기 `sword/bow/staff/daggerR/daggerL`, 방패 `shield`), 여성 체형은 자동 스케일(투구 0.94 / 견갑 0.90 / 무기·방패 0.97).
- 13종 전용 재질: gold · obsidian · dragonScale · thornWood · frostSteel · stormSteel + 발광 코어 9 + 가산 오라 8 + 보석 3. 오라 맥동·회전 링은 tick에서 구동.

### 3) 여성 4직업 체형 프리셋 + 후드 곡률 라운딩 (`38_female.js`)
- `여전사(fwarrior)·여궁수(farcher)·여법사(fmage)·여암살자(fassassin)` — 남성과 **동일한 23관절 + 5소켓 이름/계약**.
- 여성 모프: 허리 0.79 · 어깨 0.86 · 힙 0.905 · 사지 0.86 슬림(본 축 기준) · 버스트 성형(전면 가우시안) · 목/투구/견갑 스케일.
- 여성 얼굴 `CHAR.buildFaceFemale`: 타원형 두상·부드러운 턱선, 큰 아몬드 눈 + 쌍 캐치라이트, 윙 속눈썹 라인 + 외곽 속눈썹 3가닥, 아치 눈썹, 풍성한 로즈 립. 전용 재질 `lip`(SSS) · `eyeWhiteF`.
- 헤어 4종: 하이 포니테일(여전사) · 어깨 위 땋은 머리(여궁수) · 긴 백발(여법사) · 슬릭 하이 테일(여암살자).
- 전용 의상: 여전사(흉갑 금 V 트림·가슴 보석·가죽 코르셋·분할 전투 스커트·히프 벨트) / 여궁수(레이스 보디스·린넨 앞판·허리 벨트·레인저 힙 드레이프·사선 가슴 벨트) / 여법사(허리 사시·룬 브로치·자수 로브 판넬·오프숄더 칼라·사이드 슬릿 스커트) / 여암살자(크로스 하네스·자수정 버클·허리 사시·하이 칼라·웨이스트 테일).
- 후드 곡률 라운딩: 궁수/마법사/암살자 후드 크라운을 `CHAR.hoodCrownRings`(코사인 돔 10링 · n=2.0 순타원)로 교체, 후드 띠 상단 0.90 테이퍼. 남/여 공통.
- UI: 남성/여성 토글(키 `g`), 직업 버튼·키(Shift 없이 현재 성별 유지), HUD/통계/트리/파츠 목록 갱신.

## 2. v5.0 개선판(사용자 전달 HTML)에서 통합한 기법
1. **셰이더 패치 (`onBeforeCompile`, r147 청크 호환 확인)**: ORM 1회 샘플링(roughness/metalness/ao 공용 `ormT`) · 피부·입술 SSS wrap diffuse · 프레넬 림라이트(`uRim`, 스튜디오 0.07 ↔ 던전 0.13). 맵은 그대로 유지해 GLTFExporter 텍스처 출력 보존.
2. **모바일 Device Tier + 던전 횃불 프리할당**: `?tier=mobile`(또는 UA)에서 DPR ≤1.5 · 1024² 텍스처 → 512²(`TQ`) · 그림자 1024·PCF · 보조 조명 2개 비활성. `torch` PointLight(던전 2.3 + 흔들림, 스튜디오 0)를 상시 배치해 토글 시 셰이더 재컴파일 없음. 환경 토글 버튼/키 `d`(`V4.setEnv('studio'|'dungeon')`) — 원본의 `scene.background.setHex` 버그는 스튜디오 텍스처 ↔ 던전 Color 분기로 수정.
3. **망토 3-bone 스프링 관성(`capeStep`)**: Chest 월드 속도 기반 3본 스프링-댐퍼를 키프레임 망토 위에 곱연산. `V4.setCape(on)`, 캡처 재현성을 위해 setAnim/setTime/setClass에서 스프링 리셋. GLB 베이킹은 `ANIM.apply`만 샘플링하므로 결정적.
4. **재질별 SkinnedMesh 배칭 + 상수 관절 키프레임 제거**: 본 노드 파츠를 재질당 1개 `SkinnedMesh`로 베이킹(리지드 1본 + Cape 3본 블렌딩), 소켓(Object3D) 자식 장비는 rigid 유지 → **5소켓 실시간 탈착·GLB 스킨/애니메이션 내보내기와 무충돌 검증**. `mergeGeos`가 skinIndex/skinWeight를 병합(GL slash 반영). GLB 클립에서 상수 관절 트랙 제거(Attack 22~23트랙). `?rigid=1`로 배칭 해제 가능.
- **캡처 안정화**: `V4.capture`를 오프스크린 MSAA 렌더타깃(4x) + sRGB LUT 리드백 + 재사용 2D 캔버스로 교체하고, clean 모드에서는 tick의 캔버스 상시 렌더를 생략 → SwiftShader 반복 캡처 컨텍스트 손실 해결(22연속 캡처 확인). 배치 캡처는 `cap42.py`(세션당 ~7컷, 자동 재시도).

## 3. 삼각형 예산 (남녀 8직업)
| 직업 | 풀 tris | verts | 메시 | LOD tris | LOD verts | 감소율 |
|---|---:|---:|---:|---:|---:|---:|
| warrior | 76,004 | 74,575 | 27 | 13,762 | 16,921 | 81.9% |
| archer | 51,730 | 70,606 | 29 | 14,147 | 23,495 | 72.7% |
| mage | 48,178 | 44,307 | 33 | 12,478 | 13,854 | 74.1% |
| assassin | 47,762 | 59,812 | 27 | 13,694 | 20,382 | 71.3% |
| fwarrior | 81,970 | 80,051 | 29 | 13,923 | 17,615 | 83.0% |
| farcher | 58,384 | 76,625 | 30 | 13,007 | 19,722 | 77.7% |
| fmage | 52,946 | 48,992 | 33 | 12,763 | 14,775 | 75.9% |
| fassassin | 54,796 | 67,532 | 29 | 14,341 | 22,161 | 73.8% |
LOD 8직업 모두 8,000–15,000 tris. 메시 수는 스킨 배칭으로 대폭 감소(전사 78→27, 드로우콜 34).

## 4. 검증 (CDP + WebGL2 SwiftShader, 콘솔/페이지 에러 0)
- `stats8.py` — 8직업 부팅·트라이 수·LOD 범위(13s, 에러 0)
- `dump_stats.py` — `v42_stats.json` (통계·아이템 목록)
- `cap42.py female|items|male` — 4방향/클로즈업/아이템/탈착 캡처 (`tmp/ds-v4/cap42/`)
- `compose42.py` — 검수 시트 합성
- `export_glb42.py` — 8직업 × full/LOD GLB 16파일 추출
- `verify_all_glb.py` — GLB 16파일 구조 PASS: 23관절+5소켓+루트, 스킨 23본·JOINTS_0/WEIGHTS_0(가중치 합 1), 소켓 rigid 메시, 트라이 수 엔진 통계 일치, LOD 범위, 애니메이션 3클립 구조·길이·변동·단위쿼터니언
- `verify_anim_glb.py` — GLTFLoader + AnimationMixer 재생 16파일 ALL PASS (모션 회전/이동량, 스킨 바인딩 23본)
- `uitest42.py` — 2세션 UI 테스트 전 항목 통과: 8직업·성별 토글, 장비 5소켓 교체/유지/복귀/비움, LOD 유지, 환경 토글(횃불 점등·소등), 케이프, 뼈대/와이어/자전/재생/속도/텍스처 탭/키보드/스텝
- `test_mobile_tier.py` — ?tier=mobile: 512² 텍스처·보조 조명 비활성·에러 0

## 5. 산출물 (downloads/)
- `dark-salt-3d-engine-v4.html` — 최신 엔진(v4.2 겸용, 1.08MB)
- `dark-salt-3d-v4-female.png` — 여성 4직업 × 4방향 시트 (1546×2154)
- `dark-salt-3d-v4-items.png` — 5소켓 탈착 3단계 + 전설·희귀 장비 13종 프리뷰 시트 (1546×2858)
- `dark-salt-3d-v4-4classes.png` — 남성 4직업 × 4방향 (v4.2 리프레시)
- `dark-salt-3d-v4-ui.png` — UI 스크린샷 (여전사 + 전설 풀세트, 1600×900)
- `dark-salt-v4-{warrior,archer,mage,assassin,fwarrior,farcher,fmage,fassassin}.glb` / `…-lod.glb` — GLB 16파일(애니메이션 클립 3종 내장)
- (v4.1 유지) `dark-salt-3d-v4-4classes-motion.png`, `-face.png`, `-lod.png`, `-4views.png`, `-motion.png`

## 6. 소스 구성 (저장소 경로 `medieval-guild/tools/darkchoco-v4/`)
`build.py` → `template.html` + `00_util.js` `10_textures.js` `20_geom.js` `30_character.js` `36_face.js` `31_limbs.js` `32_warrior.js` `37_soft.js` `33_archer.js` `34_mage.js` `35_assassin.js` **`38_female.js`** **`39_items.js`** `40_anim.js` **`41_glb_anim.js`** `50_app.js`

### 재빌드 (저장소 체크아웃에서 그대로)
```bash
cd medieval-guild/tools/darkchoco-v4
python3 build.py            # → ./dark-salt-3d-engine-v4.html (기본과 동일 결과)
python3 build.py --out /tmp/out.html   # 다른 경로 (상위 폴더 자동 생성)
```
- 의존 라이브러리는 `vendor/`에 r147로 고정해 동봉: `three.min.js`, `OrbitControls.r147.js`, `GLTFExporter.r147.js` (출처·sha256은 `vendor/README.md`).
- 스크립트 파일명은 고정 16개(위 순서)이며, 새 파츠 파일을 추가하면 `build.py`의 `APP_PARTS`에도 넣는다.
