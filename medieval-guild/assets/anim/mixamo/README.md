# Mixamo 「Sword And Shield」 모션캡처 → 전사 뼈대(DEF-*) 리타게팅 데이터 (?v=10)

`viewer-apose.html?v=10` 전용. GLB(`warrior-apose-rigged.glb`)·기존 46개 UAL 클립·머티리얼/UV/가중치는 손대지 않았고, 아래 JSON만 추가로 읽는다.

## 파일
- `knight-mixamo-retarget.json` — 리타게팅 결과 (30fps, 7클립, DEF-* 52본 로컬 쿼터니언 + DEF-hips 위치). 뷰어가 `THREE.AnimationClip`으로 만든다.
- `retarget.py` — 생성 스크립트(재현용). `fbx_anim.py`(FBX 7.7 바이너리 리더), `glb_rig.py`(GLB 노드 리더) 사용.
- 원본 FBX 17종(`SwordAndShield_*.fbx`, X Bot, Without Skin, 30fps)은 저장소 밖 `work/mixamo-sword-shield/`에 보관.

## 클립 (원본 FBX → 뷰어 클립명)
| 원본 | 클립명 | 길이 | 루프 | 비고 |
|---|---|---|---|---|
| SwordAndShield_Idle.fbx | `Mx_Idle` | 2.533s | 루프 | 대기 |
| SwordAndShield_Walk.fbx | `Mx_Walk` | 1.100s | 루프 | 걷기 (In Place) |
| SwordAndShield_Run.fbx | `Mx_Run` | 0.700s | 루프 | 질주 (In Place, 망토 42°) |
| SwordAndShield_Slash_DownwardSlash.fbx | `Mx_Slash_Down` | 1.500s | 1회 | 기본 베기 — 전방 Z 이동 제거(In Place) |
| SwordAndShield_Slash_CrossSlash.fbx | `Mx_Slash_Cross` | 1.667s | 1회 | 대각 베기 — 전방 Z 이동 제거(In Place) |
| SwordAndShield_BlockIdle.fbx | `Mx_Block_Idle` | 1.400s | 루프 | 방패 방어 |
| SwordAndShield_Impact_Unblocked.fbx | `Mx_Impact` | 0.967s | 1회 | 피격 |

## 리타게팅 방식
1. **월드 델타 + 휴지 방향/롤 정렬**: 뼈마다 `T_b(t) = (S_b(t)·S0_bᵀ) · C_b · T0_b`.
   - `C_b` = Mixamo T포즈 휴지 자세 → DEF A포즈 휴지 자세 정렬. 팔 체인(어깨·상완·전완·손·손가락)은 손가락 엇갈림 축(index−pinky), 다리(허벅지·정강이)는 발끝 방향을 트위스트 기준으로 삼는 해부학 프레임 정렬(`frame_align`). 단순 최단호 정렬은 팔에서 롤이 33~35° 어긋나 검·방패가 몸을 관통했다.
   - 나머지(척추·목·머리·발·발끝)는 최단호 정렬.
2. **Hips 이동**: `target = T0_hips + s·(src(t) − src_rest)`, `s = 0.8234/88.8` (DEF 다리 길이 ÷ Mixamo 다리 길이). 좌우·전후 보폭이 다리 비율에 맞게 축소.
3. **지면 접지 보정**: FK로 양 발·발끝 높이를 재서 휴지 지면(0.10/0.02m)보다 내려가면 Hips Y를 그만큼 올린다(클립별 0.6~2.0cm, 5프레임 스무딩 + 침투분 보존 + 2mm 여유).
4. **공격 In Place**: `Mx_Slash_Down`·`Mx_Slash_Cross`는 Hips 전방(Z)을 프레임0 값으로 고정(원본 52.4cm / 50.8cm 런지 이동 제거). 좌우(X)·높이(Y)는 유지.
5. **복원력 있는 루프**: Idle/Walk/Run/BlockIdle은 첫·끝 프레임 포즈 일치(내적 1.0000) 확인.

## 재생성
```
python3 retarget.py    # work/mixamo-sword-shield/*.fbx → knight-mixamo-retarget.json
```
