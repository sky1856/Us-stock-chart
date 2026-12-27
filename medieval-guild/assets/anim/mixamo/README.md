# Mixamo 모션캡처 리타게팅 데이터 — 전사 「Sword And Shield」 17클립(?v=11) + 궁수 「Pro Longbow Pack」 16클립 + 마법사 「Pro Magic Pack」 16클립 + 도적 「Action Adventure Pack」·단일 7클립 16클립 + 양손 대검 전사 「Great Sword Pack」 16클립

`viewer-apose.html?v=11` 전용(전사). 궁수는 경량 프리뷰 `archer-anim-preview.html`, 마법사는 `mage-anim-preview.html`, 도적은 `rogue-anim-preview.html`, 양손 대검 전사는 `greatsword-anim-preview.html`에서 확인한다. GLB(`warrior-apose-rigged.glb`)·기존 46개 UAL 클립·머티리얼/UV/가중치는 손대지 않았고, 아래 JSON만 추가로 읽는다.

## 파일
- `knight-mixamo-retarget.json` — 전사 리타게팅 결과 (30fps, **17클립**, DEF-* 52본 로컬 쿼터니언 + DEF-hips 위치, **int16 base64 양자화**). 뷰어가 `THREE.AnimationClip`으로 만든다. **463,533 B (452.7 KB)** — v10(7클립 534,691 B)보다 작다.
- `archer-mixamo-retarget.json` — 궁수 리타게팅 결과 (30fps, **16클립**, 같은 형식). **486,698 B (475.3 KB)**. `archer-anim-preview.html`이 읽는다.
- `mage-mixamo-retarget.json` — 마법사 리타게팅 결과 (30fps, **16클립**, 같은 형식). **690,310 B (674.1 KB)**. `mage-anim-preview.html`이 읽는다.
- `rogue-mixamo-retarget.json` — 도적 리타게팅 결과 (30fps, **16클립**, 같은 형식). **543,634 B (530.9 KB)**. `rogue-anim-preview.html`이 읽는다.
- `greatsword-mixamo-retarget.json` — 양손 대검 전사 리타게팅 결과 (30fps, **16클립**, 같은 형식). **408,196 B (398.6 KB)**. `greatsword-anim-preview.html`이 읽는다.
- `retarget.py` — 생성 스크립트(재현용). `--pack knight`(기본, 출력은 이전과 **바이트 동일**) / `--pack archer` / `--pack mage` / `--pack rogue` / `--pack greatsword`. `fbx_anim.py`(FBX 7.7 바이너리 리더), `glb_rig.py`(GLB 노드 리더) 사용.
- 원본 FBX: 전사 17종(`SwordAndShield_*.fbx`)은 저장소 밖 `work/mixamo-sword-shield/`, 궁수 39종(Pro Longbow Pack)은 `work/mixamo-packs/longbow/`, 마법사 56종(Pro Magic Pack)은 `work/mixamo-packs/magic/`, 도적은 `work/mixamo-packs/rogue/`(Action Adventure Pack 22클립 + `single/` 단일 7클립), 대검 51종(Great Sword Pack)은 `work/mixamo-packs/greatsword/`에 보관.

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
python3 retarget.py --pack archer  # work/mixamo-packs/longbow/*.fbx → archer-mixamo-retarget.json (16클립, 475.3KB · 바이트 동일)
python3 retarget.py --pack mage    # work/mixamo-packs/magic/*.fbx   → mage-mixamo-retarget.json (16클립, 674.1KB)
python3 retarget.py --pack greatsword  # work/mixamo-packs/greatsword/*.fbx → greatsword-mixamo-retarget.json (16클립, 398.6KB)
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

---

# 마법사 — Mixamo 「Pro Magic Pack」 16클립 (`mage-mixamo-retarget.json`)

`work/mixamo-packs/magic/`의 Pro Magic Pack 56클립 중 핵심 16클립을 전사·궁수와 **같은 `retarget.py` 파이프라인**으로 DEF-* 뼈대에 리타게팅. JSON 형식·양자화(`qScale 32767`, `posScale 20000`, `enc "b64-i16le"`)·본 순서(52본)는 `knight-mixamo-retarget.json`과 동일하다. 기존 `knight-mixamo-retarget.json`·`archer-mixamo-retarget.json`·`act1.html`은 무수정.

- 파일: **690,310 B (674.1 KB)**, 16클립 · 합계 1,171프레임(38.5s) · 30fps.
- `mage-anim-preview.html` — 경량 프리뷰(공용 GLB + 이 JSON + 뷰어와 같은 분리형 머리 소켓). 클립 버튼 16개, 드래그 회전·휠 확대, `clean=1`로 HUD 숨김. QA API `__magePauseAt(clip, frac)` · `__mageSetCam` · `__mageState` · `__mageBoneY` · `__mageBonePos`.

## 클립 16종 (원본 FBX → 클립명)

| # | 원본 (magic/) | 클립명 | 프레임 | 길이 | 루프 | 잠금 | 비고 |
|---|---|---|---:|---:|---|---|---|
| 1 | `standing idle 02.fbx` | `Mg_Idle` | 157 | 5.200s | 루프 | – | 대기 (원본 in-place, 첫/끝 dot 1.0000) · 5.2s 절차 대기 |
| 2 | `Standing Walk Forward.fbx` | `Mg_Walk` | 35 | 1.133s | 루프 | Z | 걷기 (원본 전방 190.5cm 잠금) · dot 1.0000 |
| 3 | `Standing Run Forward.fbx` | `Mg_Run` | 23 | 0.733s | 루프 | Z | 달리기 (원본 289.2cm) · dot 1.0000 |
| 4 | `Standing Sprint Forward.fbx` | `Mg_Sprint` | 18 | 0.567s | 루프 | Z | 질주 (원본 321.1cm) · dot 1.0000 |
| 5 | `Standing Walk Back.fbx` | `Mg_Walk_Back` | 37 | 1.200s | 루프 | Z | 후퇴(카이팅) — 원본 Z −144.3cm 잠금 · dot 0.9999998 |
| 6 | `standing 1H cast spell 01.fbx` | `Mg_Cast_1H` | 69 | 2.267s | 1회 | Z | 1H 시전/버프 — 오른손 직상방 제창 (원본 in-place) |
| 7 | `Standing 2H Cast Spell 01.fbx` | `Mg_Cast_2H` | 66 | 2.167s | 1회 | Z | 2H 캐스트/오라 — 양팔 거양·저자세 휘두름 (버프·소환) |
| 8 | `Standing 1H Magic Attack 01.fbx` | `Mg_1H_Attack1` | 70 | 2.300s | 1회 | Z | 1H 마법 공격 1 — 오른팔 전방 돌진 |
| 9 | `Standing 1H Magic Attack 02.fbx` | `Mg_1H_Attack2` | 67 | 2.200s | 1회 | Z | 1H 마법 공격 2 — 전방 런지 투척 |
| 10 | `Standing 2H Magic Attack 01.fbx` | `Mg_2H_Attack1` | 82 | 2.700s | 1회 | Z | 2H 마법 공격 1 — 양팔 거양 → 전방 발사 |
| 11 | `Standing 2H Magic Attack 02.fbx` | `Mg_2H_Attack2` | 80 | 2.633s | 1회 | Z | 2H 마법 공격 2 — 측면 전환 후 양손 발사 |
| 12 | `Standing 2H Magic Attack 03.fbx` | `Mg_2H_Attack3` | 130 | 4.300s | 1회 | Z | 2H 마법 공격 3 — 4.3s 장시간 양손 채널링 |
| 13 | `Standing 2H Magic Area Attack 01.fbx` | `Mg_Area01` | 90 | 2.967s | 1회 | Z | 광역 마법 1 — 양팔 거양 → 지면 내려찍기 |
| 14 | `Standing 2H Magic Area Attack 02.fbx` | `Mg_Area02` | 99 | 3.267s | 1회 | Z | 광역 마법 2 — 양팔 확산 → 저자세 휩쓸기 |
| 15 | `Standing React Small From Front.fbx` | `Mg_Impact` | 37 | 1.200s | 1회 | – | 전방 피격 (원본 in-place) |
| 16 | `Standing React Death Forward.fbx` | `Mg_Death` | 111 | 3.667s | 1회 | Z | 앞으로 쓰러져 사망 — Z 잠금 + 전신 지면 클램프(최대 14.9cm), 종료 포즈 유지 |

- **In-Place 잠금**: Pro Magic Pack zip에는 In-Place 옵션이 없어 모든 클립에 루트 모션이 들어 있다. `retarget.py`의 `lock` 규칙대로 걷기·달리기·질주·후퇴·1H/2H 공격·시전·광역·사망은 Z(전방)를 프레임0 값으로 고정(사후 검증: 잠금 클립 전부 전방 이동폭 0.0cm). `Mg_Impact`는 원본이 in-place라 잠금 없음.
- **손가락**: 마법사는 방패가 없으므로 전사의 방패 팔 완화(`L_FINGER_KEEP 0.45`)를 쓰지 않고 모캡 그립 그대로(`1.0`).
- **루프 클립 5종**: `Mg_Idle`·`Mg_Walk`·`Mg_Run`·`Mg_Sprint`·`Mg_Walk_Back` — 첫/끝 프레임 쿼터니언 최소 내적 0.9999998~1.0000(최대 각도차 0.075°), Hips 끝 차이 0.0~0.03mm.
- **지면 접지 보정**: 모든 클립 발·발끝 클램프(최대 3.8cm — `Mg_Sprint`), `Mg_Death`는 몸통 클램프(골반·척추·목·머리·양손, 최대 14.9cm)로 바닥에 엎드린 자세에서 몸통이 지면을 뚫지 않게 보정. 보정 후 최저 높이: 사망 hips 0.123m·head 0.126m·spine.003 0.160m, 그 외 전 클립 발 최소 0.102m·발끝 0.022m. (사망 손가락 끝이 최대 −3.5cm까지 내려가는 것은 기사 `Mx_Death_Back`(−8.2cm)과 같은 특성.)
- **양자화 오차(q_err)**: 전 클립 max \|Δq\| 1.8e-5~2.1e-5 (회전각 환산 0.0030~0.0033°), hips 위치 ≤0.025mm.
- **`Mg_Idle` 스웨이**: 원본이 in-place지만 5.2s 동안 골반이 X 9.7cm·Z 10.0cm 범위로 무게중심을 옮기는 자세(원본 그대로, 잠금 없음). 루프는 첫 프레임과 완전히 일치.
- **`Mg_2H_Attack3`**은 4.3s로 다른 공격(2.2~2.7s)보다 길다 — 강한 스킬/채널링에 배정하면 좋다.
- **남은 후보(미포함 40클립)**: `Standing 1H Magic Attack 03`, `Standing 2H Magic Attack 04/05`, `Standing Run Back`(후퇴 달리기), `Standing Run/Walk Left·Right`, `Standing Turn Left/Right 90`, `Standing Jump`·`Jump Running`, `Crouch *` 8종, `Standing Block Start/Idle/End/React Large`, `Standing Idle 03/04`(343f/225f 장시간 대기), `Standing React Death Backward/Left/Right`, `Standing React Large From *`, `Standing React Small From Back/Left/Right`, `Standing Land To Standing Idle`, `Crouch To Standing Idle`, `Standing Idle To Crouch`.

## 파이프라인 메모 (마법사)
- Pro Magic Pack FBX도 궁수 팩과 같은 **키프레임 축약 연결 커브** 문제를 갖는다. 이미 궁수 작업에서 수정된 `fbx_anim.py`(모든 커브 끝 시각 기준 30fps 균등 그리드)로 56/56클립 프레임 수가 `work/mixamo-packs/MANIFEST.md`와 정확히 일치함을 확인했다(수정 전에는 예: `Standing 1H Magic Attack 01` 70f → 54f·24.5fps로 읽힘).
- `retarget.py`: `--pack mage` 프로파일 추가(`MAGE_CLIPS` 16종, `l_finger_keep 1.0`, `body_clamp {'Mg_Death': 'prone'}`). 전사(`python3 retarget.py`)·궁수(`--pack archer`) 출력이 기존 커밋 JSON과 `cmp` **바이트 동일**임을 재확인.
- `medieval-guild/assets/anim/mixamo/`·`mage-anim-preview.html` 외 파일 변경 없음 — `viewer-apose.html`, `act1.html`, `knight-mixamo-retarget.json`, `archer-mixamo-retarget.json`, GLB 모두 무수정.

---

# 도적 — Mixamo 「Action Adventure Pack」 9클립 + 단일 7클립 = 16클립 (`rogue-mixamo-retarget.json`)

`work/mixamo-packs/rogue/`의 **`single/` 단일 7클립 전부 + `action-adventure-pack/` 22클립 중 9클립**을 전사·궁수와 **같은 `retarget.py` 파이프라인**으로 DEF-* 뼈대에 리타게팅. JSON 형식·양자화(`qScale 32767`, `posScale 20000`, `enc "b64-i16le"`)·본 순서는 `knight-mixamo-retarget.json`과 동일하다. 기존 `knight`·`archer` JSON과 `act1.html`·`viewer-apose.html`은 무수정.

- 파일: **543,634 B (530.9 KB)**, 16클립 · 합계 910프레임(29.8s) · 30fps.
- 프리뷰: `rogue-anim-preview.html` — 경량 프리뷰(공용 GLB + 이 JSON + 뷰어와 같은 분리형 머리 소켓). 클립 버튼 16개, 드래그 회전·휠 확대, `clean=1`로 HUD 숨김. QA API `__roguePauseAt(clip, frac)` · `__rogueSetCam` · `__rogueState` · `__rogueBoneY` · `__rogueBonePos` · `__roguePlay`.
- 동작 시트: `downloads/rogue-mixamo-preview.png` (1524×2678, 30컷).

## 클립 16종 (원본 FBX → 클립명)

| # | 원본 (`work/mixamo-packs/rogue/`) | 클립명 | 프레임 | 길이 | 루프 | 잠금 | 비고 |
|---|---|---|---:|---:|---|---|---|
| 1 | `single/Double Dagger Stab.fbx` | `Rg_Dagger_Stab` | 93 | 3.067s | 1회 | Z | 쌍단검 2연 찌르기 (원본 Z 23.2cm 반환형 → 잠금) |
| 2 | `single/Stabbing_Knife_RearHand_ReverseGrip.fbx` | `Rg_Reverse_Stab` | 80 | 2.633s | 1회 | Z | 역수 그립 후방 손 찌르기 (원본 Z 25.2cm → 잠금) |
| 3 | `single/Crouched Walking.fbx` | `Rg_Crouch_Walk` | 32 | 1.033s | 루프 | – | **잠행 걷기** — 뷰어 In-Place 체크로 받은 원본 그대로(in-place) · dot 1.0000 |
| 4 | `single/Stand To Roll.fbx` | `Rg_Roll` | 72 | 2.367s | 1회 | **XZ** | 서서 앞구르기 회피 (원본 Z 452.5cm) + 전신 지면 클램프 22.3cm |
| 5 | `single/Sprinting Forward Roll.fbx` | `Rg_Sprint_Roll` | 36 | 1.167s | 1회 | **XZ** | 질주 앞구르기 (원본 Z 580.1cm) + 전신 클램프 18.2cm |
| 6 | `single/Backflip_Standing.fbx` | `Rg_Backflip` | 66 | 2.167s | 1회 | – | 제자리 백플립 (hips Y 0.578→1.285m, 착지 후 시작점 복귀 0.1mm) |
| 7 | `single/Dodging Back.fbx` | `Rg_Dodge_Back` | 81 | 2.667s | 1회 | **XZ** | 뒤로 점프 회피 (원본 Z 233.7cm) |
| 8 | `action-adventure-pack/idle.fbx` | `Rg_Idle` | 121 | 4.000s | 루프 | – | 대기 (in-place, 루프 dot 0.9996 · hips 끝 2.1mm) |
| 9 | `action-adventure-pack/walking.fbx` | `Rg_Walk` | 32 | 1.033s | 루프 | Z | 걷기 (원본 Z 184.5cm 잠금) · dot 1.0000 |
| 10 | `action-adventure-pack/running.fbx` | `Rg_Run` | 22 | 0.700s | 루프 | Z | 달리기 (원본 Z 332.4cm 잠금) · dot 1.0000 |
| 11 | `action-adventure-pack/idle (4).fbx` | `Rg_Crouch_Idle` | 78 | 2.567s | 루프 | – | 잠행 대기 — 웅크린 idle (hips 0.507m · head 최저 1.122m, in-place) · dot 1.0000 |
| 12 | `action-adventure-pack/crouched sneaking left.fbx` | `Rg_Sneak_Left` | 39 | 1.267s | 루프 | **XZ** | 잠행 좌측 (원본 X 134.3cm 잠금) · dot 1.0000 |
| 13 | `action-adventure-pack/crouched sneaking right.fbx` | `Rg_Sneak_Right` | 34 | 1.100s | 루프 | **XZ** | 잠행 우측 (원본 X 120.7cm 잠금) · dot 0.9935(왼발 14.9° 잔차) |
| 14 | `action-adventure-pack/falling to roll.fbx` | `Rg_Fall_Roll` | 55 | 1.800s | 1회 | **XZ** | 낙하 후 구르기 (원본 Z 301.6cm) + 전신 클램프 16.2cm |
| 15 | `action-adventure-pack/jumping up.fbx` | `Rg_Jump` | 8 | 0.233s | 1회 | – | 점프 도약 (in-place, 원본 이동폭 X 5.0·Z 6.5cm, 끝 8.5cm 전진) |
| 16 | `action-adventure-pack/hard landing.fbx` | `Rg_Land` | 61 | 2.000s | 1회 | **XZ** | 하드 랜딩 (원본 Z 38.5cm + X 17.8cm) — 착지 크라우치 → 기립 |

- **잠금**: `single/` 7클립 중 `Crouched Walking`만 Mixamo 뷰어에서 In-Place 체크로 받았고 나머지 6클립과 Action Adventure Pack 9클립은 루트 모션이 들어 있다. `retarget.py` `lock` 규칙대로 **걷기·달리기 Z**, **잠행 좌우(X 134.3/120.7cm)·구르기 3종·후퇴 회피·착지 XZ**, **찌르기 2종 Z**를 프레임0 값으로 고정. 잠금 클립의 Hips 월드 X/Z 이동폭은 0.000m, 비잠금 in-place 클립은 `Rg_Idle` 3.1/2.1cm · `Rg_Crouch_Walk` 3.3/3.6cm · `Rg_Crouch_Idle` 0.2/0.2cm.
- **전신 지면 클램프 (`roll`) — 이번에 추가**: `Rg_Roll`·`Rg_Sprint_Roll`·`Rg_Fall_Roll`은 구르는 동안 어깨·등·머리·무릎·팔·손이 바닥을 지난다. DEF 리그 토르소가 Mixamo X Bot보다 길어 기존 발·발끝 클램프만으로는 **머리·목·척추·어깨 15~22cm가 지면을 뚫었다**(`dbg_pen` 실측: `Rg_Roll` 목 22.1cm·`Rg_Sprint_Roll` 목 18.0cm·`Rg_Fall_Roll` 척추 15.9cm). → `body_clamp`에 `'roll'` 종류를 추가해 허벅지·정강이(무릎) 0.12m, 골반 0.115m, 척추 0.12~0.14m, 목 0.13m, 머리 0.11m, 쇄골 0.12m, 상박 0.10m, 전완 0.06m, 손 0.05m를 접지면으로 삼았다. 상승 보정은 각각 **22.3 / 18.2 / 16.2cm**, 보정 후 전체 20개 접지 본이 기준 반경 이상(5mm 미만 침투 0프레임). 보정 후 최저 높이 — `Rg_Roll` hips 0.217·head 0.112m, `Rg_Sprint_Roll` hips 0.206·head 0.124m, `Rg_Fall_Roll` hips 0.186·head 0.201m.
- **그 외 클램프**: 발·발끝 클램프 최대 `Rg_Backflip` 4.6cm(착지), `Rg_Land` 3.2cm, `Rg_Run` 2.0cm, `Rg_Sneak_Right` 1.8cm.
- **루프 7종**: `Rg_Idle` 0.9996(hips 끝 2.1mm) · `Rg_Walk` 1.0000(3.2mm) · `Rg_Run` 1.0000(0.0mm) · `Rg_Crouch_Idle` 1.0000(0.0mm) · `Rg_Crouch_Walk` 1.0000(0.1mm) · `Rg_Sneak_Left` 1.0000(0.0mm) · `Rg_Sneak_Right` **0.9935**(3.1mm). `Rg_Sneak_Right`만 첫/끝에서 왼발이 14.9° 어긋난다 — 원본 `crouched sneaking right.fbx` 자체가 시작·끝 발이 정확히 겹치지 않는 사이클이다(보간·잠금 후에도 잔차 유지). 루프 재생 시 0.08~0.12s 크로스페이드 권장.
- **양자화 오차(q_err)**: 전 클립 max \|Δq\| 1.7e-5~2.1e-5 (회전각 환산 0.0029~0.0033°), hips 위치 ≤0.025mm.
- **손가락**: 도적은 양손 단검 그립이므로 전사의 방패 팔 완화(`L_FINGER_KEEP 0.45`)를 쓰지 않고 모캡 그립 그대로(`1.0`).
- **미포함 후보(13클립)**: `stand to cover (2)/stand to cover`·`cover to stand (2)/cover to stand`(엄폐 진입/이탈), `left cover sneak`·`right cover sneak`(입선 잠행 — 선 자세), `left turn`·`right turn`(제자리 90° 회전), `run to stop`, `falling idle`(낙하 루프), `idle (2)`(10s)·`idle (3)`(3.27s, Z 24.9cm 이동)·`idle (5)`(2.27s).
- **시각적 한계**: 전용 도적 리깅 모델이 없어 프리뷰·시트는 공용 `warrior-apose-rigged.glb`(기사 리그)+분리형 머리 소켓에 도적 모션을 입힌 것이다. **쌍단검·단검 프롭은 표시하지 않는다**(손 그립 모양만 모캡). `Rg_Roll`·`Rg_Sprint_Roll`·`Rg_Fall_Roll`은 토르소 길이 차이를 전신 클램프로 보정해 원본보다 hips가 16~22cm 높게(구를 때 0.19~0.22m) 지나간다 — 기사 사망(10.7cm)·궁수 다이브(26.2cm)와 같은 방식. In-Place 잠금 클립은 제자리에서 구르므로 실제 전방 이동은 컨트롤러 몫이다. `Rg_Jump`는 8프레임(0.233s) 도약 시작만 있고 상승/체공 루프 클립은 없다(필요 시 `falling idle` 추가 가능). 실기기 iPhone Safari 실측은 불가(헤드리스 Chromium SwiftShader만 검증).

## 재생성
```
python3 retarget.py --pack rogue    # work/mixamo-packs/rogue/**/*.fbx → rogue-mixamo-retarget.json (16클립, 530.9KB)
python3 retarget.py                 # knight — 바이트 동일 유지 확인(추가 프로파일·'roll' 클램프 분기는 다른 프로파일 출력에 영향 없음)
python3 retarget.py --pack archer   # archer — 바이트 동일 유지 확인
```

---

# 양손 대검 전사 — Mixamo 「Great Sword Pack」 16클립 (`greatsword-mixamo-retarget.json`)

`work/mixamo-packs/greatsword/`의 Great Sword Pack 51클립 중 핵심 16클립을 전사·궁수와 **같은 `retarget.py` 파이프라인**(`--pack greatsword`)으로 DEF-* 뼈대에 리타게팅. JSON 형식·양자화(`qScale 32767`, `posScale 20000`, `enc "b64-i16le"`)·본 순서는 `knight-mixamo-retarget.json`·`archer-mixamo-retarget.json`과 동일하다. 기존 JSON·`act1.html`·`viewer-apose.html`은 무수정.

- 파일: **408,196 B (398.6 KB)** · 16클립 · 670프레임(21.8s) · 30fps · sha256 `02a37c9a2bd41e0d147c0b567c50d89da53810333ed576b3e58a718d441e4940`.
- `greatsword-anim-preview.html` — 경량 프리뷰(공용 GLB + 이 JSON + 뷰어와 같은 분리형 머리 소켓). 클립 버튼 16개(한글 라벨), 드래그 회전·휠 확대, `clean=1`로 HUD 숨김. QA API `__gsPauseAt(clip, frac)` · `__gsSetCam({yaw,pitch,dist,targetY,targetX,targetZ})` · `__gsState` · `__gsBoneY` · `__gsBonePos` · `__gsPlay` · `__gsResume`. (궁수 프리뷰와 달리 카메라 타깃 `targetX/targetZ`를 지원 — 이동 클립을 화면 중앙에 두고 캡처하기 위함.)

## 클립 16종 (원본 FBX → 클립명)

| # | 원본 (`greatsword/`) | 클립명 | 프레임 | 길이 | 루프 | 잠금 | 비고 |
|---|---|---|---:|---:|---|---|---|
| 1 | `great sword idle.fbx` | `Gs_Idle` | 61 | 2.000s | 루프 | – | 대기 (원본 in-place) · 첫/끝 dot 1.0000 · 끝 hips Δ0.0mm |
| 2 | `great sword walk.fbx` | `Gs_Walk` | 42 | 1.367s | 루프 | Z | 걷기 (원본 전방 151.5cm 잠금) · dot 1.0000 · Δ1.1mm |
| 3 | `great sword run (2).fbx` | `Gs_Run` | 19 | 0.600s | 루프 | Z | 질주 (원본 261.3cm, 전방 달리기 2형 중 +Z 방향) · dot 1.0000 · Δ0.0mm |
| 4 | `great sword slash.fbx` | `Gs_Slash_1` | 39 | 1.267s | 1회 | Z | **1연타** 수평 베기 (원본 35.5cm) · 끝 = `Gs_Idle` 자세 |
| 5 | `great sword slash (3).fbx` | `Gs_Slash_2` | 56 | 1.833s | 1회 | Z | **2연타** 내려찍기 (75.0cm) · 끝 = `Gs_Idle` 자세(손 3.1cm 차이) |
| 6 | `great sword slash (4).fbx` | `Gs_Slash_3` | 55 | 1.800s | 1회 | Z | **3연타** 전진 휘두르기 (115.2cm) · 끝 = `Gs_Idle` 자세 |
| 7 | `great sword high spin attack.fbx` | `Gs_Spin_Attack` | 57 | 1.867s | 1회 | **XZ** | **회전 베기 특수기** — 360° 회전 후려치기 (원본 238.4cm) |
| 8 | `great sword jump attack.fbx` | `Gs_Jump_Attack` | 66 | 2.167s | 1회 | **XZ** | **도약 내려치기 강타** — 도약 후 착지 내려찍기 (원본 324.6cm) · 끝 = `Gs_Idle` 자세 |
| 9 | `great sword blocking (2).fbx` | `Gs_Block_Idle` | 30 | 0.967s | 루프 | – | 방어 유지 (원본 in-place) · dot 1.0000 · Δ0.1mm |
| 10 | `great sword blocking.fbx` | `Gs_Block_Enter` | 16 | 0.500s | 1회 | **XZ** | 방어 진입: 대기 → 방어 자세 |
| 11 | `great sword blocking (3).fbx` | `Gs_Block_Exit` | 16 | 0.500s | 1회 | **XZ** | 방어 해제: 방어 자세 → 대기 |
| 12 | `great sword impact (2).fbx` | `Gs_Impact` | 37 | 1.200s | 1회 | – | 피격(전방) — 뒤로 25cm 밀렸다 복귀(원본 in-place) · 시작/끝 = `Gs_Idle` 자세 |
| 13 | `great sword impact.fbx` | `Gs_Impact_Blocked` | 27 | 0.867s | 1회 | – | 방어 피격 — 방어 자세로 시작/종료 (원본 in-place) |
| 14 | `two handed sword death (2).fbx` | `Gs_Death` | 79 | 2.600s | 1회 | Z | 앞으로 무릎 꿇고 엎어져 사망 — Z 잠금 + `prone_death` 지면 클램프(최대 9.4cm), 종료 포즈 유지 |
| 15 | `great sword strafe.fbx` | `Gs_Strafe_L` | 34 | 1.100s | 루프 | **X** | 좌측 스트레이프 (원본 +X 129.4cm) · dot 1.0000 · Δ0.8mm |
| 16 | `great sword strafe (2).fbx` | `Gs_Strafe_R` | 36 | 1.167s | 루프 | **X** | 우측 스트레이프 (원본 −X 148.4cm) · dot 1.0000 · Δ2.9mm |

- **3연타 콤보(자세 연속)**: `Gs_Slash_1` → `Gs_Slash_2` → `Gs_Slash_3` → `Gs_Idle`. 세 클립 모두 시작/끝이 기준 대기 자세(양손 그립)와 일치 — DEF 손 위치 차이 `Slash_1` 끝→`Idle` 0.0cm · `Slash_1` 끝→`Slash_2` 0% 0.1cm · `Slash_2` 끝→`Slash_3` 0% 3.1cm · `Slash_3` 끝→`Idle` 0.2cm(크로스페이드 0.08~0.12s 권장).
- **방어 체인(자세 연속)**: `Gs_Idle` → `Gs_Block_Enter` → `Gs_Block_Idle` → `Gs_Block_Exit` → `Gs_Idle`. `Block_Enter` 끝 ↔ `Block_Idle` 0% 쿼터니언 최대 0.1°·손 0.5cm, `Block_Idle` ↔ `Block_Exit` 0% 0.0°, `Block_Exit` 끝 ↔ `Idle` 손 0.5cm. 방어 피격 `Gs_Impact_Blocked`는 `Block_Idle` 0%와 0.0°로 일치(끝 1.2°·0.7~0.9cm).
- **특수기 2종은 시작 자세가 대기와 다름**: `Gs_Spin_Attack`·`Gs_Jump_Attack` 0%는 양손을 살짝 든 전투 준비 자세(대기 대비 손 21~27cm)이고, `Gs_Jump_Attack` 끝은 대기 자세(1.2~1.6cm)로 복귀, `Gs_Spin_Attack` 끝은 준비 자세(손 14~23cm·hips 3.6cm)로 끝남 → 재생 시 0.12~0.2s 크로스페이드 권장.
- **In-Place 잠금**: Great Sword Pack zip에는 In-Place 옵션이 없어 클립마다 루트 모션이 들어 있다. `retarget.py`의 `lock` 규칙대로 **걷기·질주·베기 3연타 Z**, **회전 베기·도약 강타·방어 진입/해제 XZ**, **사망 Z**, **스트레이프 좌/우 X**를 프레임0 값으로 고정. `Gs_Impact`는 원본에서 25cm 밀렸다 제자리로 복귀하는 동작이라 잠그지 않았다(궁수 `Ax_Impact`와 같은 처리). 블록 진입/해제는 원본에서 X가 10cm(왼쪽) 이동하는데, 잠그지 않으면 `Block_Idle` 0%와 10cm 어긋나므로 XZ 잠금으로 자세를 맞췄다.
- **지면 접지 보정**: 전 클립 발·발끝 클램프(최대 3.6cm — `Gs_Spin_Attack`). `Gs_Death`는 전용 `prone_death` 클램프(최대 9.4cm — 엎어지는 순간 손·가슴). 보정 후 `Gs_Death` 최저 높이: hips 0.160m · spine.003 0.126m · neck 0.133m · head 0.162m · shin.L 0.052m · hand.L 0.042m · foot.L 0.032m · toe 0.022m — 지면 뚫림 없음.
  - **`prone_death` 클램프 신설 이유**: 엎드린 자세에서는 발목·무릎·손목의 지면 높이가 서 있는 자세 기준값(발 0.10m)보다 낮다. 기존 상수(발 0.10)를 그대로 쓰면 마지막 프레임에서 왼발(발목)이 12cm 관통으로 잡혀 몸 전체가 12cm 떠오른다 → 엎드린 상태 기준값(발목 0.03 · 정강이/무릎 0.05 · 손목 0.04 · hips 0.11 · 척추 0.10~0.105 · 목 0.09 · 머리 0.09 · 발끝 0.02)으로 교체. 기존 `back`/`prone`(전사 v11·궁수)은 그대로.
- **루프 6종**: `Gs_Idle`·`Gs_Walk`·`Gs_Run`·`Gs_Block_Idle`·`Gs_Strafe_L`·`Gs_Strafe_R` — 첫/끝 쿼터니언 최소 내적 모두 1.0000, hips 끝 차이 0.0~2.9mm.
- **양자화 오차(q_err)**: 전 클립 max |Δq| 1.7e-5~2.1e-5 (회전각 0.0029~0.0033°), hips 위치 ≤0.025mm. `hips_q_err_mm`가 전 클립 0.02~0.03mm — int16 위치 범위(±1.64m)를 넘는 클립 없음(잠금 덕분).
- **손가락**: 양손 주먹 그립 모두 모캡 그대로(`l_finger_keep 1.0`). 전사 v11의 방패 팔 완화(0.45)는 미적용.
- **원본과의 차이(참고)**: `great sword walk (2)`·`great sword run`은 -Z(뒤로) 이동 클립이라 제외 — `run (2)`가 +Z 전방 질주. `great sword blocking`/`blocking (3)`은 각각 방어 진입/해제(0%·끝 자세로 확인). `great sword impact.fbx`가 방어 자세 기반 피격, `impact (2)`가 비방어 피격.
- **남은 후보(미포함 35클립)**: `great sword attack`(37f in-place 짧은 공격), `great sword slash (2)`(107f 3.53s 전방 316cm 3연속 콤보), `great sword slash (5)`(44f 낮은 자세 베기), `great sword slide attack`(65f 2.13s 돌진 베기 355cm), `great sword jump`/`jump (2)`, `great sword kick`/`kick (2)`, `great sword 180 turn`/`(2)`, `great sword turn`/`(2)`, `great sword walk (2)`(뒤로 걷기), `great sword run`(뒤로 질주), `great sword strafe (3)/(4)`(짧은 스트레이프), `crouching` 6종, `casting`(145f 4.8s), `power up`(106f), `spell cast`, `draw a great sword 1/2`, `idle (2)~(5)`, `impact (3)/(4)/(5)`, `two handed sword death`(옆으로 쓰러짐).

## 공용 파이프라인 변경 (전사·궁수 출력 불변)
- `retarget.py`: 프로파일 `greatsword` 추가(`GREATSWORD_CLIPS`), `body_clamp` 종류 `prone_death` 추가. 그 외 로직 변경 없음 — `python3 retarget.py` → `knight-mixamo-retarget.json` **`cmp` 바이트 동일**, `--pack archer` → `archer-mixamo-retarget.json` **`cmp` 바이트 동일**, `--pack mage`·`--pack rogue` → 기존 JSON **`cmp` 바이트 동일** 확인.
- `medieval-guild/assets/anim/mixamo/` + `greatsword-anim-preview.html` 외 파일 변경 없음 — `act1.html`, `viewer-apose.html`, `knight/archer-mixamo-retarget.json`, GLB 모두 무수정.
