# Mixamo 모션캡처 리타게팅 데이터 — 전사 「Sword And Shield」 17클립(?v=11) + 궁수 「Pro Longbow Pack」 16클립

`viewer-apose.html?v=11` 전용(전사). 궁수는 경량 프리뷰 `archer-anim-preview.html`에서 확인한다. GLB(`warrior-apose-rigged.glb`)·기존 46개 UAL 클립·머티리얼/UV/가중치는 손대지 않았고, 아래 JSON만 추가로 읽는다.

## 파일
- `knight-mixamo-retarget.json` — 전사 리타게팅 결과 (30fps, **17클립**, DEF-* 52본 로컬 쿼터니언 + DEF-hips 위치, **int16 base64 양자화**). 뷰어가 `THREE.AnimationClip`으로 만든다. **463,533 B (452.7 KB)** — v10(7클립 534,691 B)보다 작다.
- `archer-mixamo-retarget.json` — 궁수 리타게팅 결과 (30fps, **16클립**, 같은 형식). **486,698 B (475.3 KB)**. `archer-anim-preview.html`이 읽는다.
- `retarget.py` — 생성 스크립트(재현용). `--pack knight`(기본, 출력은 이전과 **바이트 동일**) / `--pack archer`. `fbx_anim.py`(FBX 7.7 바이너리 리더), `glb_rig.py`(GLB 노드 리더) 사용.
- 원본 FBX: 전사 17종(`SwordAndShield_*.fbx`)은 저장소 밖 `work/mixamo-sword-shield/`, 궁수 39종(Pro Longbow Pack)은 `work/mixamo-packs/longbow/`에 보관.

## v11 양자화 형식 (JSON)
- 최상위 `qScale: 32767`, `posScale: 20000`, `enc: "b64-i16le"`.
- `bones[i].q` = 프레임×4 정규화 쿼터니언 ×32767 → int16 배열의 base64 (≤1.5e-5 오차, 각도 ~0.002°).
- `clips[k].hips` = 프레임×3 로컬 위치(m) ×20000 → int16 base64 (0.05mm).
- v10까지의 배열 형식도 뷰어가 그대로 읽는다(하위 호환).

## 클립 17종 (원본 FBX → 뷰어 클립명)

| # | 원본 | 클립명 | 길이 | 루프 | 잠금 | 비고 |
|---|---|---|---|---|---|---|
| 1 | SwordAndShield_Idle.fbx | `Mx_Idle` | 2.533s | 루프 | – | 대기 (기본 클립) |
| 2 | SwordAndShield_Walk.fbx | `Mx_Walk` | 1.100s | 루프 | – | 걷기 (In Place) |
| 3 | SwordAndShield_Run.fbx | `Mx_Run` | 0.700s | 루프 | – | 질주 (In Place, 망토 ~42°) |
| 4 | SwordAndShield_Slash_DownwardSlash.fbx | `Mx_Slash_Down` | 1.500s | 1회 | Z | 기본 베기 |
| 5 | SwordAndShield_Slash_CrossSlash.fbx | `Mx_Slash_Cross` | 1.667s | 1회 | Z | 대각 베기 |
| 6 | SwordAndShield_BlockIdle.fbx | `Mx_Block_Idle` | 1.400s | 루프 | – | 방패 방어 |
| 7 | SwordAndShield_Impact_Unblocked.fbx | `Mx_Impact` | 0.967s | 1회 | – | 피격 |
| 8 | SwordAndShield_Slash_PowerSlash.fbx | `Mx_Slash_Power` | 2.433s | 1회 | Z | v11 · 오버헤드 대형 내려베기 |
| 9 | SwordAndShield_Slash_SlashCombo.fbx | `Mx_Slash_Combo` | 3.533s | 1회 | Z | v11 · 3연격 연속 베기 |
| 10 | SwordAndShield_Attack_HighAttack.fbx | `Mx_Attack_High` | 1.300s | 1회 | **XZ** | v11 · 상단 공격 — 원본의 1.13m 측방 + 2.69m 전방 대시를 모두 잠금 |
| 11 | SwordAndShield_Attack_LowAttack.fbx | `Mx_Attack_Low` | 1.733s | 1회 | Z | v11 · 하단 공격 |
| 12 | SwordAndShield_Casting_SpellCasting.fbx | `Mx_Cast_Spell` | 1.033s | 1회 | – | v11 · 주문 시전 (마법/유품 스킬 공용, In-Place) |
| 13 | SwordAndShield_Death_FallingBack.fbx | `Mx_Death_Back` | 2.300s | 1회 | Z | v11 · 뒤로 넘어짐 — Z 잠금 + 전신 지면 클램프, 종료 후 최종 포즈 유지 |
| 14 | SwordAndShield_Block_IdleToBlock.fbx | `Mx_Block_Enter` | 0.567s | 1회 | Z | v11 · 방어 진입 (종료 → `Mx_Block_Idle` 자동 연결) |
| 15 | SwordAndShield_Block_BlockToIdle.fbx | `Mx_Block_Exit` | 0.667s | 1회 | Z | v11 · 방어 해제 (종료 → `Mx_Idle`) |
| 16 | SwordAndShield_Impact_Blocked.fbx | `Mx_Impact_Blocked` | 0.767s | 1회 | – | v11 · 방패로 막은 피격 (Block_Idle 자세 시작/종료) |
| 17 | SwordAndShield_Impact_Head.fbx | `Mx_Impact_Head` | 0.700s | 1회 | – | v11 · 머리 피격 |

- 잠금: Hips 수평 이동을 프레임 0 값에 고정(In-Place). `Attack_High`만 X·Z 둘 다 고정, 나머지 공격·전환·사망은 Z(전방) 고정.
- `Block_Enter`/`Block_Exit`는 Z 잠금 시 종료 포즈가 각각 `Mx_Block_Idle`/`Mx_Idle` 프레임 0과 정확히 이어지도록 정렬됨(측방 X는 최대 3cm 차이 → 0.22s 크로스페이드).
- `Mx_Death_Back`: 지면 클램프 접점에 발·발끝 외에 골반·척추·목·머리(y 최소 0.11~0.14m)를 추가해 바닥에 누운 자세에서 몸통이 지면을 뚫지 않게 보정(최대 10.7cm 상승 보정).
- v11 왼손(방패 팔) 손가락 그립 완화: 방패가 전완 스트랩이라 손가락 주먹 그립을 45%만 유지(`L_FINGER_KEEP = 0.45`, 저폴리 손 뭉개짐 완화 — IMG_3612). 오른손 검 그립은 불변.
- 그 외 7클립의 모션 커브는 v10과 동일(양자화 오차 2e-5 이내).

## 리타게팅 방식 (v10 PR #745 그대로)
1. **월드 델타 + 휴지 자세 해부학 프레임 정렬**: 뼈마다 `T_b(t) = (S_b(t)·S0_bᵀ) · C_b · T0_b`.
   - `C_b` = Mixamo T포즈 휴지 자세 → DEF A포즈 휴지 자세 정렬. 팔 체인·손가락은 index−pinky 축, 허벅지·정강이는 발끝 방향을 트위스트 기준으로 삼는 해부학 프레임 정렬(`frame_align`). 나머지(척추·목·머리·발·발끝)는 최단호 정렬.
2. **Hips 이동**: `target = T0_hips + s·(src(t) − src_rest)`, `s = 0.8234/88.8` (DEF 다리 길이 ÷ Mixamo 다리 길이).
3. **지면 접지 보정**: FK로 발·발끝 높이를 재서 휴지 지면(0.10/0.02m)보다 내려가면 Hips Y를 그만큼 올린다(5프레임 스무딩 + 침투분 보존 + 2mm 여유).
4. **In-Place 잠금**: 클립별 `lock` — `z`(전방 Z를 프레임0 값으로 고정), `xz`(전방+측방).
5. **복원력 있는 루프**: Idle/Walk/Run/BlockIdle은 첫·끝 프레임 포즈 일치(내적 1.0000) 확인.

## 뷰어(v11) 쪽 변경 요약 (viewer-apose.html)
- `?v=11` · `MIXAMO_URL ?v=11` · 전체 모션 63개(Mixamo 17) · 도크 클립 버튼 4행 20개(모바일 접힘 빠른바는 그대로 대기·베기·걷기·메뉴).
- 원샷 종료 매핑: `Mx_Block_Enter → Mx_Block_Idle`, `Mx_Block_Exit → Mx_Idle`, `Mx_Death_Back`은 최종 포즈 유지(Death01과 동일), 나머지는 `Mx_Idle`.
- 방패 마운트(`SHIELD_MOUNT`): `pos [-0.075, 0.170, -0.012]`, `preRotZ -11.4°` — 전완 테이퍼(팔꿈치 8.7cm → 손목 5.0cm)를 따라 기울여 안쪽 면이 전완 피부에 2~10mm로 나란히 밀착.
- 망토(`updateCape`): 척추 체인 고정 추종 → **중력 드레이프**(상단 앵커에서 척추 접선 → 중력 방향으로 전환 + 척추 체인 거리/프로브 충돌)로 교체 — 깊은 숙임에서 등 위로 뒤집히지 않음.
- 상완·어깨 법선 스무딩(`softenArmNormals`, 라플라시안 8회) · 몸통 roughness ≥ 0.92, metalness 0 (무광).
- `applyHeadSeamTouchup`: 턱·목 이음새 밴드(정지 y 1.492~1.60, 앞·옆)에서 어두운 픽셀만 웜 스킨 톤으로 최대 62% 블렌드(머리카락·눈·입 안 건드림).
- QA 헬퍼: `__aposeBoneInfo`, `__aposeVis`, `__aposeResmoothShoulder`(실험용 — 기본 OFF), `__aposeSetMount`.

## 재생성
```
python3 retarget.py                # work/mixamo-sword-shield/*.fbx → knight-mixamo-retarget.json (17클립, 452.7KB · 바이트 동일)
python3 retarget.py --pack archer  # work/mixamo-packs/longbow/*.fbx → archer-mixamo-retarget.json (16클립, 475.3KB)
```

---

# 궁수 — Mixamo 「Pro Longbow Pack」 16클립 (`archer-mixamo-retarget.json`)

`work/mixamo-packs/longbow/`의 Pro Longbow Pack 39클립 중 핵심 16클립을 전사와 **같은 `retarget.py` 파이프라인**으로 DEF-* 뼈대에 리타게팅. JSON 형식·양자화(`qScale 32767`, `posScale 20000`, `enc "b64-i16le"`)·본 순서는 `knight-mixamo-retarget.json`과 동일하다. 기존 `knight-mixamo-retarget.json`·`act1.html`은 무수정.

- 파일: **486,698 B (475.3 KB)**, 16클립 · 합계 809프레임(26.4s) · 30fps.
- `archer-anim-preview.html` — 경량 프리뷰(공용 GLB + 이 JSON + 뷰어와 같은 분리형 머리 소켓). 클립 버튼 16개, 드래그 회전·휠 확대, `clean=1`로 HUD 숨김. QA API `__archerPauseAt(clip, frac)` · `__archerSetCam` · `__archerState` · `__archerBoneY` · `__archerBonePos`.

## 클립 16종 (원본 FBX → 클립명)

| # | 원본 (longbow/) | 클립명 | 프레임 | 길이 | 루프 | 잠금 | 비고 |
|---|---|---|---:|---:|---|---|---|
| 1 | `standing idle 01.fbx` | `Ax_Idle` | 154 | 5.100s | 루프 | – | 대기 (원본 in-place) · 첫/끝 dot 1.0000 |
| 2 | `standing walk forward.fbx` | `Ax_Walk` | 37 | 1.200s | 루프 | Z | 걷기 (원본 전방 138.8cm 잠금) · dot 1.0000 · 끝 hips Δ0.4mm |
| 3 | `standing run forward.fbx` | `Ax_Run` | 27 | 0.867s | 루프 | Z | 질주 (원본 314.8cm) · dot 1.0000 · Δ0.0mm |
| 4 | `standing aim walk forward.fbx` | `Ax_Aim_Walk` | 37 | 1.200s | 루프 | Z | 조준 보행 (138.8cm) · dot 0.9999 · Δ0.1mm |
| 5 | `standing aim overdraw.fbx` | `Ax_Aim_Hold` | 114 | 3.767s | 1회 | – | **조준 대기(aim idle) 대체** — 팩에 별도 aim idle 루프가 없어 이 클립 사용. 활시위를 끝까지 과다 당기며 유지, 종료 프레임 유지 권장 |
| 6 | `standing draw arrow.fbx` | `Ax_Draw_Arrow` | 32 | 1.033s | 1회 | – | 시위 당김. 프레임0 = `Ax_Idle` 프레임0 자세 → 끝 = 조준 자세(`Ax_Aim_Hold`/`Ax_Aim_Recoil` 프레임0) |
| 7 | `standing aim recoil.fbx` | `Ax_Aim_Recoil` | 22 | 0.700s | 1회 | – | 발사 반동. 조준 자세에서 시작 → 끝 = `Ax_Idle` 프레임0 자세 |
| 8 | `standing react small from front.fbx` | `Ax_Impact` | 39 | 1.267s | 1회 | – | 전방 피격 (원본 14cm 물러남 유지) · 시작/끝 = `Ax_Idle` 자세 |
| 9 | `standing death backward 01.fbx` | `Ax_Death_Back` | 94 | 3.100s | 1회 | Z | 뒤로 쓰러짐 — Z 잠금 + 전신 지면 클램프(발·발끝+골반·척추·목·머리, 최대 10.8cm), 종료 포즈 유지 |
| 10 | `standing dodge backward.fbx` | `Ax_Dodge_Back` | 50 | 1.633s | 1회 | **XZ** | 후퇴 회피 (원본 Z −219.2cm) |
| 11 | `standing dodge forward.fbx` | `Ax_Dodge_Forward` | 31 | 1.000s | 1회 | **XZ** | 전방 회피 (원본 Z +215.8cm) |
| 12 | `standing dodge left.fbx` | `Ax_Dodge_Left` | 30 | 0.967s | 1회 | **XZ** | 좌측 회피 (원본 X +186.8cm) |
| 13 | `standing dodge right.fbx` | `Ax_Dodge_Right` | 30 | 0.967s | 1회 | **XZ** | 우측 회피 (원본 X −192.1cm) |
| 14 | `standing dive forward.fbx` | `Ax_Dive_Forward` | 50 | 1.633s | 1회 | **XZ** | 전방 다이브(앞구르기 회피) — 원본 Z 361.4cm + 손·몸통 지면 클램프(최대 26.2cm) |
| 15 | `standing equip bow.fbx` | `Ax_Equip_Bow` | 28 | 0.900s | 1회 | – | 활 장착: 비무장 자세 → 끝 = `Ax_Idle` 프레임0 자세 |
| 16 | `standing disarm bow.fbx` | `Ax_Disarm_Bow` | 34 | 1.100s | 1회 | – | 활 해제: `Ax_Idle` 자세 → 비무장 자세 |

- **사격 체인(자세 연속 확인)**: `Ax_Idle` → `Ax_Draw_Arrow` → `Ax_Aim_Hold`(유지) → `Ax_Aim_Recoil` → `Ax_Idle`. `Ax_Draw_Arrow` 끝 / `Ax_Aim_Hold` 0% / `Ax_Aim_Recoil` 0%의 DEF 손 위치가 일치(hand.L y1.42 z0.79m · hand.R y1.45 · head y1.51). `Ax_Aim_Hold` 끝(과다 당김) → `Ax_Aim_Recoil` 0% 사이는 오른손 약 17cm 차이 → 0.12~0.2s 크로스페이드 권장.
- **In-Place 잠금**: Pro Longbow Pack zip에는 In-Place 옵션이 없어 클립마다 루트 모션이 들어 있다. `retarget.py`의 `lock` 규칙대로 걷기·질주·조준 보행은 Z(전방), 회피 4종·다이브는 XZ, 사망은 Z를 프레임0 값으로 고정.
- **손가락**: 궁수는 왼손=활 그립, 오른손=시위 그립이므로 전사의 방패 팔 완화(`L_FINGER_KEEP 0.45`)를 쓰지 않고 모캡 그립 그대로(`1.0`).
- **루프 클립 4종**: 첫/끝 프레임 쿼터니언 최소 내적 0.9999~1.0000, Hips 끝 차이 0.0~0.4mm.
- **지면 접지 보정**: 모든 클립 발·발끝 클램프(최대 2.9cm) + `Ax_Death_Back`(뒤로 누운 자세 몸통) 10.8cm · `Ax_Dive_Forward`(몸통+양손) 26.2cm 상승 보정. 보정 후 최저 높이: 사망 hips 0.131m·head 0.138m, 다이브 hips 0.168m·head 0.114m.
- **양자화 오차(q_err)**: 전 클립 max \|Δq\| 1.8e-5~2.1e-5 (회전각 환산 0.0029~0.0032°), hips 위치 ≤0.025mm.
- **남은 후보(미포함 23클립)**: `standing react small from headshot`(머리 피격), `standing death forward 01`, `standing aim walk back/left/right`, `standing run/walk back·left·right`, `standing run forward stop`, `standing melee kick/punch`, `standing turn 90 left/right`, `standing block`, `fall a loop`, `fall a land to standing idle 01 / to run forward`, `standing idle 02 looking / 03 examine`, `unarmed idle 01`.

## 공용 파이프라인 변경 (전사 출력 불변)
- `fbx_anim.py`: Pro Longbow Pack FBX는 **연결된(fbx C OP) 커브가 키프레임 축약**되어 있다(예: `standing idle 01` — 154프레임 클립인데 57키, 키 시각 불규칙; 154키 30fps 원본 커브 156개는 `Objects`에 연결 없는 잔여 객체로 존재). 기존 FbxClip은 노드 순서상 **첫 커브**의 키 시각을 타임라인으로 써서 57프레임(11fps)짜리로 읽었다. → 모든 커브의 끝 시각을 모아 **30fps 균등 그리드**(`np.linspace(0, t_end, round(t_end*30)+1)`)로 각 채널을 보간하도록 수정. 전사 SwordAndShield FBX는 전 커브가 이미 30fps 균등(77/70키)이라 결과가 **바이트 동일**(`knight-mixamo-retarget.json`과 `cmp` 일치 확인).
- `retarget.py`: 프로파일(`--pack knight|archer`) 추가, 클립별 `q_err`·루프 hips 끝 차이 통계 출력. 기본 실행(knight)은 기존과 동일.
- `medieval-guild/assets/anim/mixamo/` 외 파일 변경 없음 — `viewer-apose.html`, `act1.html`, `knight-mixamo-retarget.json`, GLB 모두 무수정.
