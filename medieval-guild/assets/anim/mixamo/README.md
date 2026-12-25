# Mixamo 「Sword And Shield」 모션캡처 17종 → 전사 뼈대(DEF-*) 리타게팅 데이터 (?v=11)

`viewer-apose.html?v=11` 전용. GLB(`warrior-apose-rigged.glb`)·기존 46개 UAL 클립·머티리얼/UV/가중치는 손대지 않았고, 아래 JSON만 추가로 읽는다.

## 파일
- `knight-mixamo-retarget.json` — 리타게팅 결과 (30fps, **17클립**, DEF-* 52본 로컬 쿼터니언 + DEF-hips 위치, **int16 base64 양자화**). 뷰어가 `THREE.AnimationClip`으로 만든다. **463,533 B (452.7 KB)** — v10(7클립 534,691 B)보다 작다.
- `retarget.py` — 생성 스크립트(재현용). `fbx_anim.py`(FBX 7.7 바이너리 리더), `glb_rig.py`(GLB 노드 리더) 사용.
- 원본 FBX 17종(`SwordAndShield_*.fbx`, X Bot, Without Skin, 30fps)은 저장소 밖 `work/mixamo-sword-shield/`에 보관.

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
python3 retarget.py    # work/mixamo-sword-shield/*.fbx → knight-mixamo-retarget.json (17클립, 452.7KB)
```
