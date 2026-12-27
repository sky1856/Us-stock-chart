#!/usr/bin/env python3
"""Mixamo (mixamorig:*, 65 bones, FBX 7.7) -> warrior-apose-rigged.glb (DEF-*, 53 joints) real mocap retarget.

Five profiles (`python3 retarget.py` = knight, `--pack archer`, `--pack mage`, `--pack rogue`, `--pack greatsword`):
  knight     — Mixamo 'Sword And Shield' 17 clips -> knight-mixamo-retarget.json (v11, unchanged output)
  archer     — Mixamo 'Pro Longbow Pack' 16 clips -> archer-mixamo-retarget.json (same JSON format/quantization)
  mage       — Mixamo 'Pro Magic Pack' 16 clips -> mage-mixamo-retarget.json (same JSON format/quantization)
  rogue      — Mixamo 'Action Adventure Pack' + 7 single clips (rogue stealth/dual-dagger/evasion) -> rogue-mixamo-retarget.json
  greatsword — Mixamo 'Great Sword Pack' 16 clips -> greatsword-mixamo-retarget.json (same JSON format/quantization)

Method (same as v10 PR #745 — motion curves of the 7 existing clips are NOT changed):
  For every mapped bone b:
    S0_b = Mixamo rest world rotation (T-pose), S_b(t) = animated world rotation
    T0_b = DEF rest world rotation (A-pose)
    C_b  = anatomical-frame rest alignment (A-pose vs T-pose; hands/arms use index-pinky axis, legs use toe axis)
    T_b(t) = (S_b(t) * S0_b^T) * C_b * T0_b
    q_local_b(t) = T_parent_b(t)^T * T_b(t)
  Hips translation: target hips world pos = T0_hips + s*(p_src(t) - p_src_rest), s = legT/legS
  Ground contact: raise hips so planted foot/toe never sink below rest ground (5-frame smoothing + 2mm margin)
  In-place lock: hips horizontal axis locked to frame-0 target (attacks: forward Z; block transitions: Z; death: Z)
  Quantization: per-bone quaternions & hips positions stored as base64 little-endian int16 (q/32767, pos*POS_Q).
"""
import sys, json, math, base64, struct, numpy as np
import os as _os
sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
from fbx_anim import FbxClip
from glb_rig import GlbRig, mat_to_quat, quat_to_mat

HERE = _os.path.dirname(_os.path.abspath(__file__))

MAP = {
    'mixamorig:Hips': 'DEF-hips',
    'mixamorig:Spine': 'DEF-spine.001',
    'mixamorig:Spine1': 'DEF-spine.002',
    'mixamorig:Spine2': 'DEF-spine.003',
    'mixamorig:Neck': 'DEF-neck',
    'mixamorig:Head': 'DEF-head',
    'mixamorig:LeftShoulder': 'DEF-shoulder.L',
    'mixamorig:LeftArm': 'DEF-upper_arm.L',
    'mixamorig:LeftForeArm': 'DEF-forearm.L',
    'mixamorig:LeftHand': 'DEF-hand.L',
    'mixamorig:RightShoulder': 'DEF-shoulder.R',
    'mixamorig:RightArm': 'DEF-upper_arm.R',
    'mixamorig:RightForeArm': 'DEF-forearm.R',
    'mixamorig:RightHand': 'DEF-hand.R',
    'mixamorig:LeftUpLeg': 'DEF-thigh.L',
    'mixamorig:LeftLeg': 'DEF-shin.L',
    'mixamorig:LeftFoot': 'DEF-foot.L',
    'mixamorig:LeftToeBase': 'DEF-toe.L',
    'mixamorig:RightUpLeg': 'DEF-thigh.R',
    'mixamorig:RightLeg': 'DEF-shin.R',
    'mixamorig:RightFoot': 'DEF-foot.R',
    'mixamorig:RightToeBase': 'DEF-toe.R',
}
for s, d in [('Left','L'),('Right','R')]:
    for sm, dm in [('Thumb','thumb'),('Index','f_index'),('Middle','f_middle'),('Ring','f_ring'),('Pinky','f_pinky')]:
        for k in (1,2,3):
            MAP[f'mixamorig:{s}Hand{sm}{k}'] = f'DEF-{dm}.0{k}.{d}'

# (fbx file, clip name, loop, lock)  lock: '' none | 'z' forward-Z lock | 'xz' forward+side lock
KNIGHT_CLIPS = [
    ('SwordAndShield_Idle.fbx', 'Mx_Idle', True, ''),
    ('SwordAndShield_Walk.fbx', 'Mx_Walk', True, ''),
    ('SwordAndShield_Run.fbx', 'Mx_Run', True, ''),
    ('SwordAndShield_Slash_DownwardSlash.fbx', 'Mx_Slash_Down', False, 'z'),
    ('SwordAndShield_Slash_CrossSlash.fbx', 'Mx_Slash_Cross', False, 'z'),
    ('SwordAndShield_BlockIdle.fbx', 'Mx_Block_Idle', True, ''),
    ('SwordAndShield_Impact_Unblocked.fbx', 'Mx_Impact', False, ''),
    # ---- v11: remaining 10 Mixamo 'Sword And Shield' clips ----
    ('SwordAndShield_Slash_PowerSlash.fbx', 'Mx_Slash_Power', False, 'z'),
    ('SwordAndShield_Slash_SlashCombo.fbx', 'Mx_Slash_Combo', False, 'z'),
    ('SwordAndShield_Attack_HighAttack.fbx', 'Mx_Attack_High', False, 'xz'),   # 1.13m lateral + 2.69m forward dash -> lock both (in-place)
    ('SwordAndShield_Attack_LowAttack.fbx', 'Mx_Attack_Low', False, 'z'),
    ('SwordAndShield_Casting_SpellCasting.fbx', 'Mx_Cast_Spell', False, ''),
    ('SwordAndShield_Death_FallingBack.fbx', 'Mx_Death_Back', False, 'z'),
    ('SwordAndShield_Block_IdleToBlock.fbx', 'Mx_Block_Enter', False, 'z'),
    ('SwordAndShield_Block_BlockToIdle.fbx', 'Mx_Block_Exit', False, 'z'),
    ('SwordAndShield_Impact_Blocked.fbx', 'Mx_Impact_Blocked', False, ''),
    ('SwordAndShield_Impact_Head.fbx', 'Mx_Impact_Head', False, ''),
]

# ---- archer: Mixamo 'Pro Longbow Pack' (39 clips, work/mixamo-packs/longbow/) — 16 core clips ----
# Pack clips carry root motion (no In-Place option in the pack zip) -> walk/run/aim-walk lock Z,
# dodge/dive lock XZ, death locks Z; aim poses/draw/recoil/impact/equip are already in-place in source.
ARCHER_CLIPS = [
    ('standing idle 01.fbx', 'Ax_Idle', True, ''),                         # 대기 (in-place, loop 0.0°)
    ('standing walk forward.fbx', 'Ax_Walk', True, 'z'),                   # 걷기 (Z 138.8cm root motion locked)
    ('standing run forward.fbx', 'Ax_Run', True, 'z'),                     # 질주 (Z 314.8cm locked)
    ('standing aim walk forward.fbx', 'Ax_Aim_Walk', True, 'z'),           # 조준 보행 (loop 1.9°, Z 138.8cm locked)
    ('standing aim overdraw.fbx', 'Ax_Aim_Hold', False, ''),               # 조준 유지/과다 당김 (aim idle 대체, in-place)
    ('standing draw arrow.fbx', 'Ax_Draw_Arrow', False, ''),               # 시위 당김: Ax_Idle 자세 → 조준 자세로 끝남
    ('standing aim recoil.fbx', 'Ax_Aim_Recoil', False, ''),               # 발사 반동: 조준 자세 → Ax_Idle 자세
    ('standing react small from front.fbx', 'Ax_Impact', False, ''),       # 피격 (전방)
    ('standing death backward 01.fbx', 'Ax_Death_Back', False, 'z'),       # 뒤로 쓰러져 사망 (Z 잠금 + 전신 지면 클램프)
    ('standing dodge backward.fbx', 'Ax_Dodge_Back', False, 'xz'),         # 후퇴 회피 (Z 219.2cm)
    ('standing dodge forward.fbx', 'Ax_Dodge_Forward', False, 'xz'),       # 전방 회피 (Z 215.8cm)
    ('standing dodge left.fbx', 'Ax_Dodge_Left', False, 'xz'),             # 좌측 회피 (X 186.8cm)
    ('standing dodge right.fbx', 'Ax_Dodge_Right', False, 'xz'),           # 우측 회피 (X 192.1cm)
    ('standing dive forward.fbx', 'Ax_Dive_Forward', False, 'xz'),         # 전방 다이브 (Z 361.4cm, 지면 접촉)
    ('standing equip bow.fbx', 'Ax_Equip_Bow', False, ''),                 # 활 장착 (비무장 → 대기 자세)
    ('standing disarm bow.fbx', 'Ax_Disarm_Bow', False, ''),               # 활 해제 (대기 → 비무장 자세)
]

# ---- mage: Mixamo 'Pro Magic Pack' (56 clips, work/mixamo-packs/magic/) — 16 core clips ----
# Pack clips carry root motion (no In-Place option in the pack zip) -> walk/run/sprint/walk-back lock Z,
# attacks/casts/area/death lock Z (forward in place); in-place react is unlocked; death adds full-body floor clamp.
MAGE_CLIPS = [
    ('standing idle 02.fbx', 'Mg_Idle', True, ''),                          # 대기 (5.2s, 완전 루프 0.0°, in-place)
    ('Standing Walk Forward.fbx', 'Mg_Walk', True, 'z'),                    # 걷기 (Z 190.5cm root motion locked)
    ('Standing Run Forward.fbx', 'Mg_Run', True, 'z'),                      # 달리기 (Z 289.2cm locked)
    ('Standing Sprint Forward.fbx', 'Mg_Sprint', True, 'z'),                # 질주 (Z 321.1cm locked)
    ('Standing Walk Back.fbx', 'Mg_Walk_Back', True, 'z'),                  # 후퇴 (Z -144.3cm locked)
    ('standing 1H cast spell 01.fbx', 'Mg_Cast_1H', False, 'z'),            # 1H 시전/버프 (오른손 직상방 제창)
    ('Standing 2H Cast Spell 01.fbx', 'Mg_Cast_2H', False, 'z'),            # 2H 캐스트/오라 (양팔 거양 버프·소환)
    ('Standing 1H Magic Attack 01.fbx', 'Mg_1H_Attack1', False, 'z'),       # 1H 마법 공격 1 (오른팔 전방 돌진)
    ('Standing 1H Magic Attack 02.fbx', 'Mg_1H_Attack2', False, 'z'),       # 1H 마법 공격 2 (전방 런지 투척)
    ('Standing 2H Magic Attack 01.fbx', 'Mg_2H_Attack1', False, 'z'),       # 2H 마법 공격 1 (양팔 거양 → 전방 발사)
    ('Standing 2H Magic Attack 02.fbx', 'Mg_2H_Attack2', False, 'z'),       # 2H 마법 공격 2 (측면 전환 후 양손 발사)
    ('Standing 2H Magic Attack 03.fbx', 'Mg_2H_Attack3', False, 'z'),       # 2H 마법 공격 3 (4.3s 장시간 양손 채널링)
    ('Standing 2H Magic Area Attack 01.fbx', 'Mg_Area01', False, 'z'),      # 광역 마법 1 (양팔 거양 → 지면 내려찍기)
    ('Standing 2H Magic Area Attack 02.fbx', 'Mg_Area02', False, 'z'),      # 광역 마법 2 (양팔 확산 → 저자세 휩쓸기)
    ('Standing React Small From Front.fbx', 'Mg_Impact', False, ''),        # 피격 (전방, in-place 원본)
    ('Standing React Death Forward.fbx', 'Mg_Death', False, 'z'),           # 앞으로 쓰러져 사망 (Z 잠금 + 전신 지면 클램프)
]

# ---- rogue: Mixamo 'Action Adventure Pack' 22 clips + 7 single clips (work/mixamo-packs/rogue/) — 16 core clips ----
# Pack clips carry root motion (no In-Place option in the pack zip) -> walk/run/sneak lock Z/XZ; rolls/dodge/land lock XZ.
# Single clips: only 'Crouched Walking' was downloaded In-Place; the other 6 carry root motion like the pack.
# Rolls (Roll / Sprint_Roll / Fall_Roll) flip the whole body over the floor -> 'roll' full-body ground clamp.
ROGUE_CLIPS = [
    # ---- 7 single Mixamo clips (single/) ----
    ('single/Double Dagger Stab.fbx', 'Rg_Dagger_Stab', False, 'z'),              # 쌍단검 찌르기 (Z 23.2cm 반환형 루트모션 잠금)
    ('single/Stabbing_Knife_RearHand_ReverseGrip.fbx', 'Rg_Reverse_Stab', False, 'z'),  # 역수 칼 찌르기 (Z 25.2cm 잠금)
    ('single/Crouched Walking.fbx', 'Rg_Crouch_Walk', True, ''),                  # 잠행 걷기 (In-Place 다운로드, 루프)
    ('single/Stand To Roll.fbx', 'Rg_Roll', False, 'xz'),                         # 서서 앞구르기 회피 (원본 Z 452.5cm)
    ('single/Sprinting Forward Roll.fbx', 'Rg_Sprint_Roll', False, 'xz'),         # 질주 앞구르기 (원본 Z 580.1cm)
    ('single/Backflip_Standing.fbx', 'Rg_Backflip', False, ''),                   # 제자리 백플립 (Y 78.5cm 점프 후 원위치)
    ('single/Dodging Back.fbx', 'Rg_Dodge_Back', False, 'xz'),                    # 뒤로 점프 회피 (원본 Z 233.7cm)
    # ---- 9 Action Adventure Pack clips (action-adventure-pack/) ----
    ('action-adventure-pack/idle.fbx', 'Rg_Idle', True, ''),                      # 대기 (4.0s, in-place, 루프)
    ('action-adventure-pack/walking.fbx', 'Rg_Walk', True, 'z'),                  # 걷기 (Z 184.5cm 잠금, 루프)
    ('action-adventure-pack/running.fbx', 'Rg_Run', True, 'z'),                   # 달리기 (Z 332.4cm 잠금, 루프)
    ('action-adventure-pack/idle (4).fbx', 'Rg_Crouch_Idle', True, ''),           # 잠행 대기 (웅크린 idle, in-place, 루프)
    ('action-adventure-pack/crouched sneaking left.fbx', 'Rg_Sneak_Left', True, 'xz'),   # 잠행 좌측 (X 134.3cm 잠금, 루프)
    ('action-adventure-pack/crouched sneaking right.fbx', 'Rg_Sneak_Right', True, 'xz'), # 잠행 우측 (X 120.7cm 잠금, 루프)
    ('action-adventure-pack/falling to roll.fbx', 'Rg_Fall_Roll', False, 'xz'),   # 낙하 후 구르기 (원본 Z 301.6cm)
    ('action-adventure-pack/jumping up.fbx', 'Rg_Jump', False, ''),               # 점프 도약 (0.233s, in-place)
    ('action-adventure-pack/hard landing.fbx', 'Rg_Land', False, 'xz'),           # 착지 (원본 Z 38.5cm + X 17.8cm)
]

# ---- greatsword: Mixamo 'Great Sword Pack' (51 clips, work/mixamo-packs/greatsword/) — 16 core clips ----
# Pack clips carry root motion (no In-Place option in the pack zip) -> walk/run lock Z, spin/jump attack and
# block transitions lock XZ, death locks Z, strafes lock X (lateral); idle/attack/block-idle/impact are in-place in source.
GREATSWORD_CLIPS = [
    ('great sword idle.fbx', 'Gs_Idle', True, ''),                         # 대기 (in-place, loop 0.0°)
    ('great sword walk.fbx', 'Gs_Walk', True, 'z'),                        # 걷기 (Z +151.5cm root motion locked)
    ('great sword run (2).fbx', 'Gs_Run', True, 'z'),                      # 질주 (Z +261.3cm locked)
    ('great sword slash.fbx', 'Gs_Slash_1', False, 'z'),                   # 1연타: 수평 베기 (Z +35.5cm locked)
    ('great sword slash (3).fbx', 'Gs_Slash_2', False, 'z'),               # 2연타: 내려찍기 (Z +75.0cm locked)
    ('great sword slash (4).fbx', 'Gs_Slash_3', False, 'z'),               # 3연타: 전진 휘두르기 (Z +115.2cm locked)
    ('great sword high spin attack.fbx', 'Gs_Spin_Attack', False, 'xz'),   # 회전 베기 특수기 (Z +238.4cm)
    ('great sword jump attack.fbx', 'Gs_Jump_Attack', False, 'xz'),        # 도약 내려치기 강타 (Z +324.6cm)
    ('great sword blocking (2).fbx', 'Gs_Block_Idle', True, ''),           # 방어 유지 (in-place, loop 0.0°)
    ('great sword blocking.fbx', 'Gs_Block_Enter', False, 'xz'),           # 방어 진입: 대기 → 방어 자세
    ('great sword blocking (3).fbx', 'Gs_Block_Exit', False, 'xz'),        # 방어 해제: 방어 자세 → 대기
    ('great sword impact (2).fbx', 'Gs_Impact', False, ''),                # 피격 (전방, 뒤로 25cm 밀렸다 복귀, in-place)
    ('great sword impact.fbx', 'Gs_Impact_Blocked', False, ''),            # 방어 피격 (방어 자세 시작/종료, in-place)
    ('two handed sword death (2).fbx', 'Gs_Death', False, 'z'),            # 앞으로 쓰러져 사망 (Z 잠금 + 전신 지면 클램프)
    ('great sword strafe.fbx', 'Gs_Strafe_L', True, 'x'),                  # 좌측 스트레이프 (X +129.4cm locked)
    ('great sword strafe (2).fbx', 'Gs_Strafe_R', True, 'x'),              # 우측 스트레이프 (X -148.4cm locked)
]

# ---- profile selection (env RETARGET_PACK or --pack) ----
_ARGS = sys.argv[1:]
PACK = _ARGS[_ARGS.index('--pack') + 1] if '--pack' in _ARGS else _os.environ.get('RETARGET_PACK', 'knight')

PROFILES = {
    'knight': {
        'clips': KNIGHT_CLIPS,
        'mix': '/workspace/work/mixamo-sword-shield/',
        'out': 'knight-mixamo-retarget.json',
        'version': 11,
        'l_finger_keep': 0.45,   # v11: 방패 팔(왼손) 손가락 주먹 그립 45%만 유지 — IMG_3612
        'body_clamp': {'Mx_Death_Back': 'back'},
        'generator': 'retarget.py — Mixamo Sword And Shield (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp; attacks in-place lock; int16-quantized quats/hips',
        'pack': 'Mixamo Sword And Shield (17 clips)',
    },
    'archer': {
        'clips': ARCHER_CLIPS,
        'mix': '/workspace/work/mixamo-packs/longbow/',
        'out': 'archer-mixamo-retarget.json',
        'version': 1,
        'l_finger_keep': 1.0,    # 궁수: 왼손은 활 그립(모캡 그대로 유지), 오른손 시위 그립도 그대로
        'body_clamp': {'Ax_Death_Back': 'back', 'Ax_Dive_Forward': 'prone'},
        'generator': 'retarget.py — Mixamo Pro Longbow Pack (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'same as knight v11: world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp, death/dive body clamp; walk/run/aim-walk Z lock, dodge/dive XZ lock, death Z lock; int16-quantized quats/hips',
        'pack': 'Mixamo Pro Longbow Pack (16 of 39 clips)',
    },
    'mage': {
        'clips': MAGE_CLIPS,
        'mix': '/workspace/work/mixamo-packs/magic/',
        'out': 'mage-mixamo-retarget.json',
        'version': 1,
        'l_finger_keep': 1.0,    # 마법사: 방패 없음 — 양손 지팡이·대보주 모캡 그립 그대로 유지
        'body_clamp': {'Mg_Death': 'prone'},
        'generator': 'retarget.py — Mixamo Pro Magic Pack (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'same as knight v11: world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp, death body clamp; walk/run/sprint/backpedal & attacks/casts/area Z lock, death Z lock; int16-quantized quats/hips',
        'pack': 'Mixamo Pro Magic Pack (16 of 56 clips)',
    },
    'rogue': {
        'clips': ROGUE_CLIPS,
        'mix': '/workspace/work/mixamo-packs/rogue/',
        'out': 'rogue-mixamo-retarget.json',
        'version': 1,
        'l_finger_keep': 1.0,    # 도적: 양손 단검 = 모캡 그립 그대로 유지
        'body_clamp': {'Rg_Roll': 'roll', 'Rg_Sprint_Roll': 'roll', 'Rg_Fall_Roll': 'roll'},
        'generator': 'retarget.py — Mixamo Action Adventure Pack + 7 single clips (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'same as knight v11: world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp, roll full-body clamp (head/spine/shoulders/arms/legs/hands), walk/run/sneak Z-XZ lock, rolls/dodge/land XZ lock; int16-quantized quats/hips',
        'pack': 'Mixamo Action Adventure Pack (9 of 22) + single rogue clips (7 of 7)',
    },
    'greatsword': {
        'clips': GREATSWORD_CLIPS,
        'mix': '/workspace/work/mixamo-packs/greatsword/',
        'out': 'greatsword-mixamo-retarget.json',
        'version': 1,
        'l_finger_keep': 1.0,    # 양손 대검: 양손 주먹 그립을 모캡 그대로 유지(양손 모두)
        'body_clamp': {'Gs_Death': 'prone_death'},
        'generator': 'retarget.py — Mixamo Great Sword Pack (X Bot 30fps, FBX 7.7) → warrior-apose-rigged.glb (DEF-* 53 joints)',
        'method': 'same as knight v11: world-delta + anatomical rest-frame alignment (A-pose↔T-pose); hips scaled to leg length; ground-contact clamp, death prone body clamp; walk/run Z lock, spin/jump-attack/block-enter/exit XZ lock, death Z lock, strafe X lock; int16-quantized quats/hips',
        'pack': 'Mixamo Great Sword Pack (16 of 51 clips)',
    },
}
if PACK not in PROFILES:
    raise SystemExit('unknown pack %r (knight|archer|mage|rogue|greatsword)' % PACK)
CFG = PROFILES[PACK]
CLIPS = CFG['clips']
MIX = _os.environ.get('MIXAMO_FBX_DIR', CFG['mix'])
GLB = _os.environ.get('RIG_GLB', _os.path.normpath(_os.path.join(HERE, '../../models/test/warrior-apose-rigged.glb')))
OUT_JSON = _os.environ.get('OUT_JSON', _os.path.join(HERE, CFG['out']))

QMAX = 32767
POS_Q = 20000.0   # 1/20000 m = 0.05 mm


def norm(v):
    n = np.linalg.norm(v); return v / n if n > 1e-12 else v

def shortest_arc(a, b):
    a = norm(np.array(a, float)); b = norm(np.array(b, float))
    c = float(np.dot(a, b))
    if c > 1 - 1e-9: return np.eye(3)
    if c < -1 + 1e-9:
        ax = norm(np.cross(a, [1,0,0]) if abs(a[0]) < 0.9 else np.cross(a, [0,1,0]))
        K = np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]])
        return np.eye(3) + 2 * K @ K
    v = np.cross(a, b); q = v / (1 + c)
    K = np.array([[0,-q[2],q[1]],[q[2],0,-q[0]],[-q[1],q[0],0]])
    return np.eye(3) + K + K @ K


def frame_align(y_t, ref_t, y_s, ref_s):
    yt = norm(np.array(y_t, float)); ys = norm(np.array(y_s, float))
    zt = np.array(ref_t, float) - np.dot(ref_t, yt) * yt
    zs = np.array(ref_s, float) - np.dot(ref_s, ys) * ys
    if np.linalg.norm(zt) < 1e-6 or np.linalg.norm(zs) < 1e-6:
        return shortest_arc(yt, ys)
    zt = norm(zt); zs = norm(zs)
    xt = np.cross(yt, zt); xs = np.cross(ys, zs)
    Ft = np.stack([xt, yt, zt], axis=1)
    Fs = np.stack([xs, ys, zs], axis=1)
    return Fs @ Ft.T


def b64_i16(arr):
    """float array -> base64 of little-endian int16 (rounded to nearest, clipped)."""
    a = np.asarray(arr, dtype=np.float64).reshape(-1)
    i = np.clip(np.round(a), -32768, 32767).astype('<i2')
    return base64.b64encode(i.tobytes()).decode('ascii')


def encode_quat(q):     # q in [-1,1]
    return b64_i16(q * QMAX)


def encode_pos(p):      # p in meters
    return b64_i16(p * POS_Q)


L_FINGER_KEEP = CFG['l_finger_keep']   # knight 0.45 (방패 팔 그립 완화) · archer 1.0 (활 그립 유지)


def is_l_finger(name):
    if not name.endswith('.L'):
        return False
    return name.split('.')[0] in ('DEF-f_index', 'DEF-f_middle', 'DEF-f_ring', 'DEF-f_pinky', 'DEF-thumb')


def slerp(a, b, t):
    a = np.asarray(a, float); b = np.asarray(b, float)
    dot = float(a @ b)
    if dot < 0:
        b = -b; dot = -dot
    if dot > 0.9995:
        r = a + t * (b - a); return r / np.linalg.norm(r)
    th = math.acos(max(-1.0, min(1.0, dot))); sn = math.sin(th)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / sn


def main():
    g = GlbRig(GLB)
    tgt_parent = {}
    for s, d in MAP.items():
        i = g.by_name[d]; p = g.parent.get(i); tgt_parent[d] = g.nodes[p]['name'] if p is not None else None
    root_i = g.by_name['root']; rootW = g.world(root_i)
    hipsW_rest = g.world(g.by_name['DEF-hips'])
    def leg_len(rig, a, b): return float(np.linalg.norm(rig.world(rig.by_name[a])[:3,3] - rig.world(rig.by_name[b])[:3,3]))
    legT = leg_len(g, 'DEF-thigh.L', 'DEF-foot.L'); legS = 97.5 - 8.7
    s_scale = legT / legS
    print('legT %.4f legS %.1f scale %.4f' % (legT, legS, s_scale))
    T0 = {}
    for s, d in MAP.items():
        W = g.world(g.by_name[d]); T0[d] = W[:3,:3].copy()
    out_clips = {}
    stats = {}
    for fn, name, loop, lock in CLIPS:
        c = FbxClip(MIX + fn, 'ZYX')
        n = c.nframes
        Wr = c.rest_world()
        S0 = {s: Wr[c.by_name[s]][:3,:3] for s in MAP}
        dirS = {s: S0[s] @ np.array([0,1.0,0]) for s in MAP}
        dirT = {d: T0[d] @ np.array([0,1.0,0]) for d in T0}
        def sref(side, kind):
            if kind == 'hand':
                return Wr[c.by_name[f'mixamorig:{side}HandIndex1']][:3,3] - Wr[c.by_name[f'mixamorig:{side}HandPinky1']][:3,3]
            if kind == 'leg':
                return Wr[c.by_name[f'mixamorig:{side}ToeBase']][:3,3] - Wr[c.by_name[f'mixamorig:{side}Foot']][:3,3]
        def tref(side, kind):
            if kind == 'hand':
                return g.world(g.by_name[f'DEF-f_index.01.{side}'])[:3,3] - g.world(g.by_name[f'DEF-f_pinky.01.{side}'])[:3,3]
            if kind == 'leg':
                return g.world(g.by_name[f'DEF-toe.{side}'])[:3,3] - g.world(g.by_name[f'DEF-foot.{side}'])[:3,3]
        C = {}
        for s, d in MAP.items():
            side = 'L' if d.endswith('.L') else ('R' if d.endswith('.R') else None)
            sside = 'Left' if side == 'L' else 'Right'
            bn = d.split('.')[0]
            if bn in ('DEF-shoulder', 'DEF-upper_arm', 'DEF-forearm', 'DEF-hand', 'DEF-f_index', 'DEF-f_middle', 'DEF-f_ring', 'DEF-f_pinky', 'DEF-thumb'):
                C[s] = frame_align(dirT[d], tref(side, 'hand'), dirS[s], sref(sside, 'hand'))
            elif bn in ('DEF-thigh', 'DEF-shin'):
                C[s] = frame_align(dirT[d], tref(side, 'leg'), dirS[s], sref(sside, 'leg'))
            else:
                C[s] = shortest_arc(dirT[d], dirS[s])
        hips_uid = c.by_name['mixamorig:Hips']
        p_rest = Wr[hips_uid][:3,3].copy()
        z0 = (c.world_at(0)[hips_uid][:3,3][2] - p_rest[2]) * s_scale
        x0 = (c.world_at(0)[hips_uid][:3,3][0] - p_rest[0]) * s_scale
        frames = []
        for fi in range(n):
            W = c.world_at(fi)
            T = {}
            for s, d in MAP.items():
                S = W[c.by_name[s]][:3,:3]
                T[d] = (S @ S0[s].T) @ C[s] @ T0[d]
            q = {}
            order = []
            def emit(d):
                if d in order: return
                p = tgt_parent[d]
                if p in MAP.values(): emit(p)
                order.append(d)
            for d in T0: emit(d)
            for d in order:
                pw = T[tgt_parent[d]] if (tgt_parent[d] in T) else (rootW[:3,:3] if tgt_parent[d] == 'root' else None)
                Rl = pw.T @ T[d]
                q[d] = mat_to_quat(Rl)
            psrc = W[hips_uid][:3,3].copy()
            dp = (psrc - p_rest) * s_scale
            if 'z' in lock: dp[2] = z0
            if 'x' in lock: dp[0] = x0
            pw = hipsW_rest[:3,3] + dp
            pl = np.linalg.inv(rootW) @ np.append(pw, 1.0)
            frames.append((q, pl[:3], pw))
        # ---- ground contact pass ----
        qf = [dict(fr[0]) for fr in frames]
        hipw = [fr[2].copy() for fr in frames]
        contacts = [('DEF-foot.L', 0.10), ('DEF-toe.L', 0.02), ('DEF-foot.R', 0.10), ('DEF-toe.R', 0.02)]
        clamp_kind = CFG['body_clamp'].get(name)
        if clamp_kind == 'back':
            # lying on the back: also keep pelvis / mid-spine / shoulders / head above the floor
            contacts += [('DEF-hips', 0.115), ('DEF-spine.002', 0.12), ('DEF-spine.003', 0.14), ('DEF-neck', 0.13), ('DEF-head', 0.11)]
        elif clamp_kind == 'prone':
            # dive forward: mid-clip the body is horizontal above the ground (chest/head/hands low)
            contacts += [('DEF-hips', 0.115), ('DEF-spine.002', 0.12), ('DEF-spine.003', 0.14), ('DEF-neck', 0.13), ('DEF-head', 0.11),
                         ('DEF-hand.L', 0.05), ('DEF-hand.R', 0.05)]
        elif clamp_kind == 'roll':
            # forward roll: the curled body rolls over the floor — shoulders, back, head, knees, forearms and hands all
            # pass the ground plane (the target DEF torso is longer than Mixamo X Bot, so without this 15~22cm sinks)
            contacts += [('DEF-thigh.L', 0.12), ('DEF-thigh.R', 0.12), ('DEF-shin.L', 0.12), ('DEF-shin.R', 0.12),
                         ('DEF-hips', 0.115), ('DEF-spine.001', 0.12), ('DEF-spine.002', 0.12), ('DEF-spine.003', 0.14),
                         ('DEF-neck', 0.13), ('DEF-head', 0.11), ('DEF-shoulder.L', 0.12), ('DEF-shoulder.R', 0.12),
                         ('DEF-upper_arm.L', 0.10), ('DEF-upper_arm.R', 0.10),
                         ('DEF-forearm.L', 0.06), ('DEF-forearm.R', 0.06), ('DEF-hand.L', 0.05), ('DEF-hand.R', 0.05)]
        elif clamp_kind == 'prone_death':
            # death falling face down: the body ends lying on the floor, so ankle / knee / wrist rest heights
            # are the lying ones (not the standing 0.10 foot / 0.02 toe thresholds) — otherwise the whole body
            # is lifted ~12cm by the stretched foot and floats above the ground.
            contacts = [('DEF-toe.L', 0.02), ('DEF-toe.R', 0.02), ('DEF-foot.L', 0.03), ('DEF-foot.R', 0.03),
                        ('DEF-shin.L', 0.05), ('DEF-shin.R', 0.05),
                        ('DEF-hips', 0.11), ('DEF-spine.002', 0.10), ('DEF-spine.003', 0.105), ('DEF-neck', 0.09), ('DEF-head', 0.09),
                        ('DEF-hand.L', 0.04), ('DEF-hand.R', 0.04)]
        def fk_worlds(qq, hip_local_world):
            Wt = {}
            def rec(d):
                if d in Wt: return Wt[d]
                i = g.by_name[d]
                M = np.eye(4); M[:3,:3] = quat_to_mat(qq[d]); M[:3,3] = g.local[i][:3,3]
                if d == 'DEF-hips': M[:3,3] = (np.linalg.inv(rootW) @ np.append(hip_local_world, 1.0))[:3]
                p = tgt_parent[d]
                if p in Wt or (p in T0):
                    Wt[d] = rec(p) @ M
                else:
                    rr = np.eye(4); rr[:3,:3] = rootW[:3,:3]
                    Wt[d] = rr @ M
                return Wt[d]
            for d in order: rec(d)
            return Wt
        pen = np.zeros(n)
        for fi in range(n):
            Wt = fk_worlds(qf[fi], hipw[fi])
            m = 0.0
            for bn, ry in contacts:
                y = Wt[bn][1,3]
                if ry - y > m: m = ry - y
            pen[fi] = max(0.0, m)
        sm = np.copy(pen)
        for k in range(3):
            sm2 = sm.copy()
            for fi in range(n):
                lo = max(0, fi-2); hi = min(n, fi+3)
                sm2[fi] = sm[lo:hi].mean()
            sm = sm2
        corr = np.maximum(sm, pen) + 0.002
        for fi in range(n):
            pw = frames[fi][2].copy(); pw[1] += corr[fi]
            pl = np.linalg.inv(rootW) @ np.append(pw, 1.0)
            frames[fi] = (frames[fi][0], pl[:3], pw)
        # ---- diagnostics: lowest bones after correction ----
        lows = {}
        for fi in range(n):
            Wt = fk_worlds(qf[fi], frames[fi][2])
            for bn in ('DEF-hips', 'DEF-spine.003', 'DEF-head', 'DEF-foot.L', 'DEF-toe.L', 'DEF-foot.R', 'DEF-toe.R'):
                y = Wt[bn][1,3]
                if bn not in lows or y < lows[bn]: lows[bn] = y
        # ---- per-bone track arrays with quaternion continuity ----
        bones = []
        prev = {}
        q_err_max = 0.0; q_ang_err_max = 0.0     # int16 quantization error (component abs / rotation angle deg)
        for d in order:
            arr = np.zeros((n,4))
            for fi in range(n):
                qq = frames[fi][0][d].copy()
                if d in prev and np.dot(prev[d], qq) < 0: qq = -qq
                prev[d] = qq
                arr[fi] = qq
            if is_l_finger(d):
                qr = np.array(g.nodes[g.by_name[d]].get('rotation', [0, 0, 0, 1]), float)
                out_a = np.zeros_like(arr)
                for fi in range(n):
                    out_a[fi] = slerp(qr, arr[fi], L_FINGER_KEEP)
                arr = out_a
            bones.append({'bone': d, 'q': encode_quat(arr.reshape(-1))})
            # quantization error check: decode int16 grid back and compare with the source quaternion
            qs = arr / np.linalg.norm(arr, axis=1, keepdims=True)
            qh = np.clip(np.round(arr.reshape(-1) * QMAX), -32768, 32767).astype(np.float64) / QMAX
            qh = qh.reshape(-1, 4); qh /= np.linalg.norm(qh, axis=1, keepdims=True)
            q_err_max = max(q_err_max, float(np.abs(qh - qs).max()))
            dot = np.clip(np.abs((qh * qs).sum(1)), -1.0, 1.0)
            q_ang_err_max = max(q_ang_err_max, float(np.degrees(2.0 * np.arccos(dot)).max()))
        hips_local = np.array([frames[fi][1] for fi in range(n)], dtype=np.float64)
        hips_q_err_mm = float(np.abs(np.clip(np.round(hips_local * POS_Q), -32768, 32767) / POS_Q - hips_local).max()) * 1000.0
        dur = round(float(c.times[-1]), 4)
        out_clips[name] = {
            'name': name, 'source': fn, 'frames': n, 'fps': 30, 'duration': dur, 'loop': loop, 'lock': lock or 'none',
            'inPlaceZ': ('z' in lock),
            'bones': bones, 'hips': encode_pos(hips_local.reshape(-1)),
        }
        stats[name] = {'n': n, 'dur': dur, 'corr_max_cm': round(float(corr.max()) * 100, 2),
                       'lows': {k: round(v, 3) for k, v in lows.items()},
                       'hips_x': [round(float(hips_local[:,0].min()),3), round(float(hips_local[:,0].max()),3)],
                       'hips_z': [round(float(hips_local[:,2].min()),3), round(float(hips_local[:,2].max()),3)],
                       'hips_y': [round(float(hips_local[:,1].min()),3), round(float(hips_local[:,1].max()),3)],
                       'q_err_max': q_err_max, 'q_ang_err_deg_max': q_ang_err_max, 'hips_q_err_mm': hips_q_err_mm}
        if loop:
            diffs = [abs(float(np.dot(frames[0][0][d], frames[-1][0][d]))) for d in order]
            hips_d = float(np.linalg.norm(hips_local[0] - hips_local[-1])) * 1000.0
            stats[name]['loop_min_dot'] = min(diffs); stats[name]['loop_hips_end_mm'] = hips_d
            print(f"{name:16s} n={n:3d} dur={dur:.3f} loop  end-match min|dot|={min(diffs):.4f}  hips end Δ {hips_d:.1f}mm  corr max {corr.max()*100:.1f}cm  q_err {q_err_max:.1e} ({q_ang_err_max:.4f}°)")
        else:
            print(f"{name:16s} n={n:3d} dur={dur:.3f} once  lock={lock or '-':2s} corr max {corr.max()*100:.1f}cm  lows hips {lows['DEF-hips']:.3f} head {lows['DEF-head']:.3f} toeL {lows['DEF-toe.L']:.3f}  q_err {q_err_max:.1e} ({q_ang_err_max:.4f}°)")
    out = {
        'version': CFG['version'],
        'generator': CFG['generator'],
        'method': CFG['method'],
        'hipsScale': round(s_scale, 5),
        'qScale': QMAX, 'posScale': POS_Q, 'enc': 'b64-i16le',
        'clips': out_clips,
    }
    import os; os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print('wrote', OUT_JSON, round(os.path.getsize(OUT_JSON)/1024, 1), 'KB')
    json.dump(stats, open(OUT_JSON + '.stats.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
