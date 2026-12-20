# CC0 3D GLB 자산 — 《다크 솔트》 다크초코 3D 엔진 v4.8

`work/dark-engine-research-v3.md` §1-10·`work/dark-engine-research-v2.md` §3-3 에서 검증한 **CC0 1.0 (퍼블릭 도메인)** 3D GLB 6종을 실제로 내려받아 배치한 폴더입니다.
전부 `curl`/Poly Haven API 로 2026-12-21 에 실제 다운로드했고, three.js r147 `GLTFLoader` 로 파싱해 검증했습니다.
라이선스 원문과 출처는 같은 폴더의 [`LICENSE-CC0.txt`](./LICENSE-CC0.txt) 에 모아 두었습니다(전부 CC0 — 표기 의무 없음, 출처 보존용).

## 수록 파일

| 파일 | 바이트 | sha256 | 원본 · 출처 | 라이선스 | 내용 |
|---|---:|---|---|---|---|
| `knight.glb` | 3,659,532 | `60428e3abc09ba83e595d256e3af8c5c976b46cdae599f0802fc82b4a3445168` | KayKit Character Pack: Adventurers 1.0 — `Knight.glb` (원본 그대로) · [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | CC0 1.0 (Kay Lousberg) | 기사 캐릭터 · 41본 · **76애니** · 메시 15 · 1024 PNG 아틀라스 1 |
| `skeleton_warrior.glb` | 4,863,620 | `178b6fda810b814c250d8a2010c24dfd9b458b9006dd323353e620b7ff118bbe` | KayKit Character Pack: Skeletons 1.0 — `Skeleton_Warrior.glb` (원본 그대로) · [GitHub](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | CC0 1.0 (Kay Lousberg) | 해골 전사 몬스터 · 41본 · **95애니** · 메시 10 · 1024 PNG 아틀라스 1 |
| `ual_standard.glb` | 6,671,104 | `1b7bf67866360665426bb99e4c71bd619f19b408453c24e30f0c3071601eee5c` | Quaternius Universal Animation Library (Standard) — zip 안 `Godot/AnimationLibrary_Godot_Standard.glb` (GLB 만 추출, 원본 그대로) · [OpenGameArt](https://opengameart.org/content/universal-animation-library) | CC0 1.0 (@Quaternius) | 표준 휴머노이드 모션 레퍼런스 · 53본(rigify `DEF-*`) · **46애니** · 메시 1 · 재질 2 · 이미지 0 |
| `wine_barrel_01.glb` | 922,024 | `94809a87a09be63986d9faa93ad67b3155a3c7b04468adae20e13f2fae879123` | Poly Haven `wine_barrel_01` 1k glTF → 단일 GLB 로 재포장 · [polyhaven.com](https://polyhaven.com/a/wine_barrel_01) | CC0 1.0 (James Ray Cock / Poly Haven) | 나무 와인통 소품 · 1k JPEG 3장 임베드 |
| `wooden_crate_01.glb` | 2,274,892 | `7708c30c6839976fd3394285827d570f0300e002e96f628ebd15c7380d8e58e0` | Poly Haven `wooden_crate_01` 1k glTF → 단일 GLB 로 재포장 · [polyhaven.com](https://polyhaven.com/a/wooden_crate_01) | CC0 1.0 (James Ray Cock / Poly Haven) | 나무 상자 소품 · 1k JPEG 3장 임베드 |
| `wooden_lantern_01.glb` | 3,765,136 | `68d5c8d9fabfcf83092850a4e52d7a638e58ea83b6f71b8de5cbd71816b67b97` | Poly Haven `wooden_lantern_01` 1k glTF → 단일 GLB 로 재포장 · [polyhaven.com](https://polyhaven.com/a/wooden_lantern_01) | CC0 1.0 (James Ray Cock / Poly Haven) | 나무 랜턴(유리 재질 포함) · 1k JPEG 6장 임베드 |
| `LICENSE-CC0.txt` | — | — | CC0 1.0 전문 + 자산별 출처·저작자 고지 | — | 라이선스 원문·출처 |

### 다운로드 원본 URL

- `knight.glb` — https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0/main/addons/kaykit_character_pack_adventures/Characters/gltf/Knight.glb
- `skeleton_warrior.glb` — https://raw.githubusercontent.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0/main/addons/kaykit_character_pack_skeletons/Characters/gltf/Skeleton_Warrior.glb
- `ual_standard.glb` — https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip 안 `Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb`
- Poly Haven 3종 — `https://api.polyhaven.com/files/{id}` 의 `gltf.1k.gltf` + `include`(bin·1k JPEG) 를 받아 하나의 GLB 로 묶음 (`wine_barrel_01` · `wooden_crate_01` · `wooden_lantern_01`)

### 용량 메모 (GitHub Pages 부하 방지)

- UAL 원본 zip 은 **14,541,205 B(> 10MB)** 이라 zip·Unity/Unreal FBX·Preview.png 는 커밋하지 않고 **Godot GLB 6.67MB + License.txt 만** 추출해 넣었습니다.
- Poly Haven 은 `.gltf + .bin + 텍스처 JPG` 가 흩어져 있어 1k 그대로 단일 `.glb`(텍스처 임베드)로 재포장했습니다 — 6종 합계 약 **22.2MB**, 파일당 최대 6.67MB (< 10MB).
- 전부 CC0 라 공개 저장소(`Us-stock-chart`) 커밋 가능(자료집 §1-2·v2 라이선스 표 [검증]).

## 상태 클립 매핑 (`darkchoco_glb_loader_v48.js` `CC0_MODELS`)

| key | kind | idle | walk | attack | hit | death |
|---|---|---|---|---|---|---|
| `knight` | actor | `Idle` | `Walking_A` | `1H_Melee_Attack_Chop` | `Hit_A` | `Death_A` |
| `skeleton_warrior` | actor | `Idle` | `Walking_A` | `1H_Melee_Attack_Chop` | `Hit_A` | `Death_A` |
| `ual_standard` | actor | `Idle_Loop` | `Walk_Loop` | `Sword_Attack` | `Hit_Chest` | `Death01` |
| `wine_barrel_01` | prop | — | — | — | — | — |
| `wooden_crate_01` | prop | — | — | — | — | — |
| `wooden_lantern_01` | prop | — | — | — | — | — |

> KayKit 두 모델은 41본 리그를 공유하고 클립 이름 규칙도 같습니다(점이 제거된 `upperarml` 등).
> `Skeleton_Warrior` 는 `Death_A` 외에 `Death_C_Skeletons`·`Death_C_Skeletons_Resurrect`·`Skeletons_Awaken_*` 도 보유 — 추후 몬스터 전용 클립으로 확장 가능.
> Poly Haven 소품은 애니메이션이 없고 `SkeletonUtils.clone` 으로 지오메트리·재질을 공유하는 인스턴스를 여러 개 놓을 수 있습니다.

## 검증 (2026-12-21 실측)

- `qa/qa_v48_glb_loader.mjs` — Node **224/224 PASS**: GLB 매직/JSON 청크·애니 이름·상태 클립 실재·sha256·용량 검사 + 실제 r147 THREE/SkeletonUtils 로 상태기계·dispose 단위 QA.
- `qa/smoke_darkchoco_v48_glb.py` + `qa/v48_glb_loader_preview.html` — Playwright WebGL2(1920×1080) **PREVIEW CHECKS 29/29 · SMOKE OK**: r147 `GLTFLoader` 로 6종 실파싱(애니 76·95·46 실측)·실렌더·애니메이션 재생·crossFade·dispose 후 GPU 자원 반환 확인. 스크린샷 `downloads/darkchoco-v48-glb-models.png`.
- 엔진 번들용 r147 전역 빌드: `tools/darkchoco-v4/vendor/GLTFLoader.r147.js` (sha256 `b2edda923572c73e6b30b139756d182c87e2c34d022845c6e067a9a0a9544e01`) · `tools/darkchoco-v4/vendor/SkeletonUtils.r147.js` (sha256 `ad2dc432b0e10ea30b19dca3dfcd8c03a5c4d6284e6c691f0c6f1b45a70c3b0d`) — `three.min.js` 와 같은 r147, MIT.
