#!/usr/bin/env python3
"""1막 경량화 전/후 비교 이미지 생성 — /workspace/work/perf_shots/{village,east_field}_{before,after}.png → /workspace/downloads/act1-perf-before-after.png
   (스크린샷은 qa/act1_perf_lite_qa.py <zone> shot 으로 캡처: PERF_MEASURE=0 PERF_RS=0.5 PERF_VW=1280 PERF_VH=720)"""
from PIL import Image, ImageDraw, ImageFont
import numpy as np, os, json

F = '/workspace/.fonts/NanumGothic-Bold.ttf'
R = '/workspace/.fonts/NanumGothic-Regular.ttf'
def font(sz, bold=True):
    return ImageFont.truetype(F if bold else R, sz)

W = 1600
PAD = 28
BG = (13, 11, 9); GOLD = (242, 220, 166); SALT = (243, 231, 206); MUTED = (165, 151, 127); LINE = (120, 96, 52)
im = Image.new('RGB', (W, 10), BG)
# layout numbers
tw, th = 760, 428
# header
d0 = ImageDraw.Draw(im)
hdr = 132
img_h = hdr + 2 * (th + 58) + 60 + 150 + 80
im = Image.new('RGB', (W, img_h + 40), BG)
d = ImageDraw.Draw(im)
d.rectangle([0, 0, W, hdr - 8], fill=(20, 16, 12))
d.text((PAD, 18), '《다크 솔트: 꺼져가는 등불의 순례》 1막 본편 — 다크엔진 경량화 전 / 후', font=font(30), fill=GOLD)
d.text((PAD, 62), '박지훈 님 원칙: "경량화 한다고 퀄리티가 줄어들면 안된다" — 화질·조명·그림자 해상도 그대로, 숨은 낭비(2K VRAM · 중복 그림자 패스)만 제거', font=font(17, False), fill=MUTED)
d.text((PAD, 88), '같은 구역 다크엔진 모듈 · 같은 카메라/조명/해상도(내부 640×360) · 헤드리스 Chromium(SwiftShader) · 그림자 ON · 좌: ?a1perf=0(전) / 우: 기본(후)', font=font(15, False), fill=MUTED)

def load(p): return Image.open(p).convert('RGB')
v_b = load('/workspace/work/perf_shots/village_before.png').resize((tw, th), Image.LANCZOS)
v_a = load('/workspace/work/perf_shots/village_after.png').resize((tw, th), Image.LANCZOS)
e_b = load('/workspace/work/perf_shots/east_field_before.png').resize((tw, th), Image.LANCZOS)
e_a = load('/workspace/work/perf_shots/east_field_after.png').resize((tw, th), Image.LANCZOS)

def stat(a, b):
    aa = np.asarray(a, dtype=np.float32); bb = np.asarray(b, dtype=np.float32)
    dd = np.abs(aa - bb); mse = float(((aa - bb) ** 2).mean())
    return dd.mean(), 10 * np.log10(255 ** 2 / max(mse, 1e-9)), 100 * (dd.max(axis=2) > 8).mean()

rows = [
    ('① 고향 마을 (act1_hometown_darkengine)', v_b, v_a,
     'VRAM 432.8 → 160.7 MB (-62.9%)  ·  GL 드로우/프레임 712 → 546 (-23.3%)  ·  삼각형 1.22M → 0.99M (-18.8%)',
     'village'),
    ('② 동쪽 초보 사냥터 (act1_east_field_darkengine)', e_b, e_a,
     'VRAM 139.1 → 75.0 MB (-46.1%)  ·  GL 드로우/프레임 426 → 393 (-7.7%)  ·  삼각형 925k → 804k (-13.1%)',
     'east'),
]
y = hdr
for title, b, a, cap, zd in rows:
    d.text((PAD, y), title, font=font(22), fill=GOLD)
    y += 32
    x1 = PAD; x2 = PAD + tw + 20
    im.paste(b, (x1, y)); im.paste(a, (x2, y))
    d.rectangle([x1 - 1, y - 1, x1 + tw, y + th], outline=LINE)
    d.rectangle([x2 - 1, y - 1, x2 + tw, y + th], outline=LINE)
    d.rectangle([x1 + 8, y + 8, x1 + 116, y + 36], fill=(10, 8, 6)); d.text((x1 + 18, y + 12), '전  ?a1perf=0', font=font(15), fill=SALT)
    d.rectangle([x2 + 8, y + 8, x2 + 100, y + 36], fill=(10, 8, 6)); d.text((x2 + 18, y + 12), '후  경량화', font=font(15), fill=SALT)
    # diff badge
    bb = load('/workspace/work//workspace/work/perf_shots/%s_before.png' % ('village' if zd == 'village' else 'east_field')); aa = load('/workspace/work//workspace/work/perf_shots/%s_after.png' % ('village' if zd == 'village' else 'east_field'))
    m, psnr, pct = stat(bb, aa)
    d.text((x1, y + th + 6), cap, font=font(17), fill=SALT)
    d.text((x1, y + th + 30), '화면 픽셀 차이: 평균 절대차 %.2f/255 · PSNR %.1f dB · 8단계 초과 픽셀 %.2f%%' % (m, psnr, pct), font=font(15, False), fill=MUTED)
    y += th + 58

# NPC crop row
ca = load('/workspace/work/perf_shots/village_before.png').convert('RGB').crop((470, 240, 720, 420)).resize((560, 404), Image.LANCZOS)
cb = load('/workspace/work/perf_shots/village_after.png').convert('RGB').crop((470, 240, 720, 420)).resize((560, 404), Image.LANCZOS)
d.text((PAD, y + 8), '③ 고향 마을 인물 확대(×2.3) — 2K→1K 텍스처 다운스케일 후에도 윤곽·의상 디테일 유지 (전 | 후)', font=font(18), fill=GOLD)
y += 38
im.paste(ca, (PAD, y)); im.paste(cb, (PAD + 580, y))
d.rectangle([PAD - 1, y - 1, PAD + 560, y + 404], outline=LINE); d.rectangle([PAD + 579, y - 1, PAD + 1140, y + 404], outline=LINE)
d.text((PAD + 1180, y + 8), '인물·소품 2K 텍스처 → 1K (소형 소품 512)', font=font(16), fill=SALT)
d.text((PAD + 1180, y + 36), '그림자 해상도·타입·조명 그대로', font=font(16), fill=SALT)
d.text((PAD + 1180, y + 64), '그림자 맵만 2프레임마다 갱신', font=font(16), fill=SALT)
d.text((PAD + 1180, y + 92), '→ 정지 프레임에서 그림자 패스 절반', font=font(16, False), fill=MUTED)
d.text((PAD + 1180, y + 132), '한계: 실기기 iPhone FPS·발열은', font=font(15, False), fill=MUTED)
d.text((PAD + 1180, y + 154), '이 환경에서 측정 불가 (헤드리스', font=font(15, False), fill=MUTED)
d.text((PAD + 1180, y + 176), 'SwiftShader 실측만 보고)', font=font(15, False), fill=MUTED)

y += 404 + 18
d.text((PAD, y), '※ 전/후 모두 같은 QA 벤치(qa/act1_perf_lite_bench.html)에서 구역 모듈을 본편과 같은 품질 인자로 단독 생성 후 캡처 · 의상·이펙트 애니메이션 위상 차이로 미세 픽셀 차이 포함', font=font(14, False), fill=MUTED)
os.makedirs('/workspace/downloads', exist_ok=True)
out = '/workspace/downloads/act1-perf-before-after.png'
im.save(out)
print('saved', out, im.size)
