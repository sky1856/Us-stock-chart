#!/usr/bin/env python3
"""UAL 7등신 PBR 영웅 시안 — 실사 얼굴 전체 UV 텍스처 가공 (crop · sharpen · normal · roughness · hair strand).

눈·눈꺼풀·홍채·속눈썹·눈썹·코·입이 모두 실사 사진 그대로 살아 있는 일체형 얼굴 텍스처를 만든다(눈 부위 인페인트 없음).
입력: assets/models/ual-pbr/tex/{warrior,archer,mage}_face_raw.png  (images 명령으로 생성한 정면 실사 두상)
출력: 같은 폴더의 <cls>_face.png · <cls>_face_nor.png · <cls>_face_rough.png · <cls>_skin.json · hair_*.png

  python3 medieval-guild/qa/ual_pbr_face_textures.py
"""
import json
import os
import numpy as np
import cv2
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
TEX = os.path.abspath(os.path.join(HERE, '..', 'assets', 'models', 'ual-pbr', 'tex'))

# 크롭 박스(원본 정규화 x0,y0,x1,y1) · 랜드마크(원본 정규화 x,y) · 스킨 색
# 2026-12-21: 기본 3직업을 20대 세련된 훈남·미녀 영웅 얼굴로 교체, 기존 중년/할아버지 얼굴은
#   마을 NPC·장로용 블록(warrior_veteran · archer_veteran · mage_elder)으로 그대로 보존.
SPEC = {
    # ── 기본 주인공 (20대) ──
    'warrior': {  # 20대 중반 카리스마 훈남 검사 · 수염 없음
        'crop': (0.15, 0.205, 0.85, 0.765),
        'eyeL': (0.370, 0.432), 'eyeR': (0.628, 0.432), 'eyeHalfU': 0.047, 'eyeHalfV': 0.021,
        'browY': 0.375, 'noseTipY': 0.532, 'alarY': 0.548, 'noseBaseY': 0.562,
        'mouthY': 0.637, 'mouthHalfU': 0.072, 'chinY': 0.730, 'hairlineY': 0.245,
        'beard': 'none', 'hairColor': '#1b1714', 'hairHighlight': '#4a3a2c',
        'skinBox': (0.285, 0.530, 0.335, 0.610),
    },
    'archer': {  # 20대 초반 세련된 미녀 여궁수
        'crop': (0.15, 0.170, 0.85, 0.760),
        'eyeL': (0.372, 0.428), 'eyeR': (0.625, 0.428), 'eyeHalfU': 0.048, 'eyeHalfV': 0.021,
        'browY': 0.372, 'noseTipY': 0.522, 'alarY': 0.546, 'noseBaseY': 0.560,
        'mouthY': 0.636, 'mouthHalfU': 0.075, 'chinY': 0.728, 'hairlineY': 0.208,
        'beard': 'none', 'hairColor': '#231a13', 'hairHighlight': '#6a4a2e',
        'skinBox': (0.285, 0.510, 0.335, 0.590),
    },
    'mage': {  # 20대 중반 냉철한 미남 마법사 · 수염 없음 · 은발
        'crop': (0.15, 0.180, 0.85, 0.705),
        'eyeL': (0.370, 0.385), 'eyeR': (0.628, 0.385), 'eyeHalfU': 0.048, 'eyeHalfV': 0.020,
        'browY': 0.345, 'noseTipY': 0.493, 'alarY': 0.507, 'noseBaseY': 0.518,
        'mouthY': 0.558, 'mouthHalfU': 0.067, 'chinY': 0.676, 'hairlineY': 0.215,
        'beard': 'none', 'hairColor': '#c4cad6', 'hairHighlight': '#f6f8fc',
        'skinBox': (0.285, 0.455, 0.335, 0.530),
    },
    # ── 마을 NPC·장로 보존 블록 (기존 중년/할아버지 얼굴) ──
    'warrior_veteran': {  # 중년 노련한 검사 · 짧은 수염
        'crop': (0.12, 0.11, 0.88, 0.95),
        'eyeL': (0.312, 0.455), 'eyeR': (0.678, 0.455), 'eyeHalfU': 0.078, 'eyeHalfV': 0.040,
        'browY': 0.372, 'noseTipY': 0.625, 'alarY': 0.640, 'noseBaseY': 0.660,
        'mouthY': 0.745, 'mouthHalfU': 0.118, 'chinY': 0.935, 'hairlineY': 0.14,
        'beard': 'stubble', 'hairColor': '#1b1714', 'hairHighlight': '#4a3a2c',
    },
    'archer_veteran': {  # 중년 베테랑 여궁수
        'crop': (0.10, 0.12, 0.90, 0.96),
        'eyeL': (0.305, 0.455), 'eyeR': (0.675, 0.455), 'eyeHalfU': 0.076, 'eyeHalfV': 0.042,
        'browY': 0.368, 'noseTipY': 0.638, 'alarY': 0.652, 'noseBaseY': 0.672,
        'mouthY': 0.752, 'mouthHalfU': 0.105, 'chinY': 0.945, 'hairlineY': 0.155,
        'beard': 'none', 'hairColor': '#231a13', 'hairHighlight': '#6a4a2e',
    },
    'mage_elder': {  # 장로 대마법사 · 장백수염
        'crop': (0.13, 0.06, 0.87, 0.97),
        'eyeL': (0.335, 0.415), 'eyeR': (0.665, 0.415), 'eyeHalfU': 0.072, 'eyeHalfV': 0.038,
        'browY': 0.308, 'noseTipY': 0.615, 'alarY': 0.630, 'noseBaseY': 0.652,
        'mouthY': 0.800, 'mouthHalfU': 0.098, 'chinY': 0.945, 'hairlineY': 0.075,
        'beard': 'long', 'hairColor': '#c9c7c1', 'hairHighlight': '#f4f1e8',
    },
}


def normal_from_height(height, strength=1.6):
    h = cv2.GaussianBlur(height.astype(np.float32), (0, 0), 1.1)
    gx = cv2.Sobel(h, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(h, cv2.CV_32F, 0, 1, ksize=3)
    nx = -gx * strength
    ny = gy * strength          # OpenGL(+Y up): 이미지 y는 아래로 증가
    nz = np.ones_like(nx)
    n = np.stack([nx, ny, nz], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-8
    return (np.clip(n * 0.5 + 0.5, 0, 1) * 255).astype(np.uint8)


def process(name, sp):
    raw = Image.open(os.path.join(TEX, name + '_face_raw.png')).convert('RGB')
    W0, H0 = raw.size
    x0, y0, x1, y1 = sp['crop']
    box = (int(x0 * W0), int(y0 * H0), int(x1 * W0), int(y1 * H0))
    face = raw.crop(box).resize((1024, 1024), Image.LANCZOS)
    arr = np.array(face)

    def uv(px, py):
        return ((px - x0) / (x1 - x0), 1.0 - (py - y0) / (y1 - y0))

    eyeL = uv(*sp['eyeL']); eyeR = uv(*sp['eyeR'])
    # 업스케일로 흐려진 눈·눈꺼풀·속눈썹·입술·콧대 디테일 보강(언샤프 마스크 — 인페인트 없이 실사 눈 그대로 유지)
    arrf = arr.astype(np.float32)
    blur = cv2.GaussianBlur(arrf, (0, 0), 1.35)
    arr = np.clip(arrf + 0.80 * (arrf - blur), 0, 255).astype(np.uint8)

    # 약간의 다크 톤 보정(중세 다크 — 채도 -6%, 밝기 -4%)
    hsv = cv2.cvtColor(arr, cv2.COLOR_RGB2HSV).astype(np.float32)
    hsv[..., 1] *= 0.94
    hsv[..., 2] *= 0.96
    arr = cv2.cvtColor(np.clip(hsv, 0, 255).astype(np.uint8), cv2.COLOR_HSV2RGB)
    Image.fromarray(arr).save(os.path.join(TEX, name + '_face.png'))

    # normal: luminance high-pass → 미세 피부 요철 + 눈꺼풀·속눈썹·입술·콧대 윤곽
    lum = cv2.cvtColor(arr, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255.0
    detail = lum - cv2.GaussianBlur(lum, (0, 0), 6.0)
    nrm = normal_from_height(detail * 3.3, strength=1.05)
    Image.fromarray(nrm).save(os.path.join(TEX, name + '_face_nor.png'))

    # roughness: 피부 ~0.60, 이마·코·볼 광택 ~0.45, 입술 ~0.30, 눈(각막·공막) ~0.15(자연스러운 눈빛 반사), 눈썹/수염 ~0.85
    rough = np.full((1024, 1024), 0.60, np.float32)
    rough -= np.clip(detail * 2.0, -0.12, 0.15)
    # 눈 — 홍채·공막 부위만 젖은 표면처럼 매끄럽게
    for ex, ey in (eyeL, eyeR):
        cx, cy = int(ex * 1024), int((1 - ey) * 1024)
        ax = max(2, int(sp['eyeHalfU'] / (x1 - x0) * 1024 * 0.92))
        ay = max(2, int(sp['eyeHalfV'] / (y1 - y0) * 1024 * 0.78))
        em = np.zeros((1024, 1024), np.float32)
        cv2.ellipse(em, (cx, cy), (ax, ay), 0, 0, 360, 1.0, -1)
        em = cv2.GaussianBlur(em, (0, 0), 6.0)
        rough = rough * (1 - em) + 0.15 * em
    # 입술
    m = np.zeros((1024, 1024), np.float32)
    mouthX, mouthY = uv(0.5, sp['mouthY'])
    cv2.ellipse(m, (int(mouthX * 1024), int((1 - mouthY) * 1024)), (int(0.105 * 1024), int(0.04 * 1024)), 0, 0, 360, 1.0, -1)
    m = cv2.GaussianBlur(m, (0, 0), 3.0)
    rough = rough * (1 - m) + 0.30 * m
    # 눈썹 밴드
    brX, brY = uv(0.5, sp['browY'])
    for sgn in (-1, 1):
        bx = int((0.5 + sgn * 0.235) * 1024); by = int((1 - brY) * 1024)
        cv2.ellipse(rough, (bx, by), (int(0.16 * 1024), int(0.028 * 1024)), sgn * 8, 0, 360, 0.84, -1)
    rough = np.clip(rough, 0.08, 1.0)
    Image.fromarray((rough * 255).astype(np.uint8)).save(os.path.join(TEX, name + '_face_rough.png'))

    # 스킨 색(측면·뒤통수·목·눈꺼풀): 볼 가장자리 샘플
    #  새 20대 원본은 얼굴이 프레임 안에서 작아진 만큼, 피부색을 뺨(광대 아래) 실측 박스에서 샘플한다.
    sb = sp.get('skinBox')
    if sb:
        # 좌우 뺨 박스를 모두 샘플해 조명 기울기(밝은 쪽·그늘 쪽)를 평균낸 실제 피부톤을 얻는다
        ch = []
        for bx in (sb, (1 - sb[2], sb[1], 1 - sb[0], sb[3])):
            patch = raw.crop((int(bx[0] * W0), int(bx[1] * H0), int(bx[2] * W0), int(bx[3] * H0))).resize((64, 64), Image.BILINEAR)
            ch.append(np.array(patch).reshape(-1, 3).mean(0))
        cheek = (ch[0] + ch[1]) * 0.5
    else:
        cheek = arr[int(0.62 * 1024):int(0.72 * 1024), int(0.06 * 1024):int(0.16 * 1024)].reshape(-1, 3).mean(0)
    skin = [int(cheek[0]), int(cheek[1]), int(cheek[2])]
    meta = {
        'crop': sp['crop'], 'eyeL': [round(v, 4) for v in eyeL], 'eyeR': [round(v, 4) for v in eyeR],
        'eyeHalfU': round(sp['eyeHalfU'] / (x1 - x0), 4), 'eyeHalfV': round(sp['eyeHalfV'] / (y1 - y0), 4),
        'browY': round(uv(0.5, sp['browY'])[1], 4),
        'noseTipY': round(uv(0.5, sp['noseTipY'])[1], 4), 'alarY': round(uv(0.5, sp['alarY'])[1], 4),
        'noseBaseY': round(uv(0.5, sp['noseBaseY'])[1], 4),
        'mouthY': round(uv(0.5, sp['mouthY'])[1], 4), 'mouthHalfU': round(sp['mouthHalfU'] / (x1 - x0), 4),
        'chinY': round(uv(0.5, sp['chinY'])[1], 4), 'hairlineY': round(uv(0.5, sp['hairlineY'])[1], 4),
        'skin': skin, 'skinHex': '#%02x%02x%02x' % tuple(skin),
        'beard': sp['beard'], 'hairColor': sp['hairColor'], 'hairHighlight': sp['hairHighlight'],
    }
    json.dump(meta, open(os.path.join(TEX, name + '_face.json'), 'w'), ensure_ascii=False, indent=1)
    print(name, 'skin', meta['skinHex'], 'eyeL', meta['eyeL'], 'mouthY', meta['mouthY'])


def make_hair_textures():
    """머리카락 결·광택 텍스처 + 알파 끝처리 (256x512 tileable strands, v=0 root → v=1 tip)."""
    rng = np.random.default_rng(20261221)
    W, H = 256, 512
    yy = np.linspace(0, 1, H)[:, None]
    xx = np.linspace(0, 1, W)[None, :]
    for name, base, hi in (('dark', (28, 22, 18), (120, 92, 66)), ('brown', (46, 32, 22), (150, 104, 62)),
                           ('white', (176, 174, 168), (250, 248, 240)), ('grey', (96, 94, 92), (190, 188, 182)),
                           ('black', (18, 17, 17), (84, 78, 74)), ('silver', (158, 166, 182), (248, 250, 255))):
        img = np.zeros((H, W, 4), np.float32)
        alpha = np.zeros((H, W), np.float32)
        tone = np.zeros((H, W), np.float32)
        # 메인 결: 사인파 가닥 여러 겹
        for k in range(120):
            cx = rng.uniform(0, 1)
            freq = rng.uniform(1.5, 3.5)
            amp = rng.uniform(0.004, 0.018)
            phase = rng.uniform(0, 6.28)
            wdt = rng.uniform(0.005, 0.016)
            bright = rng.uniform(0.25, 1.0)
            xc = cx + amp * np.sin(yy * freq * 6.28 + phase) + (yy - 0.5) * rng.uniform(-0.08, 0.08)
            d = np.abs(((xx - xc + 0.5) % 1.0) - 0.5)
            line = np.clip(1.0 - d / wdt, 0, 1) ** 1.6
            a = line * (0.55 + 0.45 * np.sin(np.clip(yy * 1.4, 0, 1) * 3.14) ** 0.6)
            alpha = np.maximum(alpha, a * 0.98)
            tone = np.maximum(tone, line * bright * (0.55 + 0.45 * np.exp(-((yy - 0.28) / 0.22) ** 2)))
        # 끝부분 페이드(alpha 끝처리): root 0~0.05 페이드인, tip 0.80~1.0 페이드아웃 + 가늘게 갈라짐
        end_fade = np.clip((1.0 - yy) / 0.22, 0, 1) ** 0.8
        root_fade = np.clip(yy / 0.04, 0, 1)
        alpha *= (0.25 + 0.75 * end_fade) * root_fade
        # 광택 하이라이트 밴드
        band = np.exp(-((yy - 0.28) / 0.16) ** 2) * 0.35 + np.exp(-((xx - 0.5) / 0.35) ** 2) * 0.15
        t = np.clip(tone * 0.85 + band * 0.6, 0, 1)[..., None]
        col = np.array(base, np.float32) * (1 - t) + np.array(hi, np.float32) * t
        img[..., :3] = col / 255.0
        img[..., 3] = np.clip(alpha, 0, 1)
        out = (np.clip(img, 0, 1) * 255).astype(np.uint8)
        Image.fromarray(out, 'RGBA').save(os.path.join(TEX, 'hair_%s.png' % name))
    print('hair textures ok')


if __name__ == '__main__':
    for n, sp in SPEC.items():
        process(n, sp)
    make_hair_textures()
