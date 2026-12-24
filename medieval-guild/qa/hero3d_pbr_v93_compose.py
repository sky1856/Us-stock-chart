#!/usr/bin/env python3
"""?v=93 전/후 비교 합성 — downloads/hero-3d-pbr-before-after-{village,bag}.png

  python3 medieval-guild/qa/hero3d_pbr_v93_compose.py --village-dir-before D --village-dir-after D --bag-before P --bag-after P --out-dir /workspace/downloads
"""
import argparse, json, os, sys
from PIL import Image, ImageDraw, ImageFont

FONT_BOLD = '/workspace/.fonts/NanumGothic-Bold.ttf'
FONT_REG = '/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc'
FALLBACK_FONTS = [
    '/workspace/.fonts/NanumGothic-Bold.ttf', '/workspace/.fonts/NanumGothic-Regular.ttf',
    '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf',
]
FONT_REG = '/workspace/.fonts/NanumGothic-Regular.ttf'


def font(size, bold=True):
    for p in ([FONT_BOLD] if bold else []) + FALLBACK_FONTS:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


KO = {'warrior': ('전사', '옵시디언·건디 코트 + 브러시드 실버 + 크림슨 반망토', '다크 챠콜/흑발'),
      'mage': ('마법사', '아이보리·골드 자수 실크 로브 + 엠버 발광', '소프트 애쉬/브라운'),
      'assassin': ('암살자', '매트 차콜 가죽 + 슬림 스카프(다크 블루·그레이)', '딥 블랙'),
      'rogue': ('암살자', '매트 차콜 가죽 + 슬림 스카프(다크 블루·그레이)', '딥 블랙'),
      'ranger': ('궁수', '포레스트 올리브 울 코트 + 따뜻한 탄 레더', '내추럴 브라운')}


def crop_hero(img, proj, w, h, y_shift=0.0, scale=1.0):
    """proj(canvas px at model y=1.0) 중심으로 히어로 상반신~전신 크롭."""
    cx, cy = proj['x'], proj['y'] + y_shift
    cw, ch = w / scale, h / scale
    x0 = int(max(0, min(img.width - cw, cx - cw / 2)))
    y0 = int(max(0, min(img.height - ch, cy - ch * 0.52)))
    box = (x0, y0, int(x0 + cw), int(y0 + ch))
    return img.crop(box).resize((w, h), Image.LANCZOS)


def draw_band(d, x, y, w, h, color=(16, 14, 12), outline=(92, 74, 48)):
    d.rounded_rectangle([x, y, x + w, y + h], 10, fill=color, outline=outline, width=2)


def compose_village(dir_b, dir_a, out_path, classes=('warrior', 'mage', 'rogue', 'ranger')):
    def load(d):
        meta = json.load(open(os.path.join(d, 'capture.json')))
        return meta, {c: Image.open(os.path.join(d, 'village-%s.png' % c)).convert('RGB') for c in classes if os.path.exists(os.path.join(d, 'village-%s.png' % c))}
    mb, ib = load(dir_b)
    ma, ia = load(dir_a)
    CW, CH = 372, 520
    pad = 26
    W = pad + len(classes) * (CW + 14) + pad - 14
    head = 132
    row_h = 56 + CH + 16
    H = head + row_h * 2 + 34
    canvas = Image.new('RGB', (W, H), (10, 11, 16))
    d = ImageDraw.Draw(canvas)
    # 헤더
    d.rectangle([0, 0, W, head - 8], fill=(15, 14, 18))
    d.text((pad, 16), '인게임 3D 영웅(UAL) — 전 / 후 비교 (마을 근접)', font=font(30), fill=(244, 227, 189))
    d.text((pad, 58), 'v93: 직업별 경갑·코트 팔레트 · PBR 소재 질감 · 은은한 프레넬 림 · 체격 1.00× → 1.25× (0.98 → 1.225 · 접지 y=0 유지)', font=font(16, False), fill=(203, 189, 159))
    d.text((pad, 84), 'before = 1726e28 (v92 · 체격 1.10 · 단조강/심야 로브/궁수 모델 공유)   |   after = v93 (전사·마법사·암살자·궁수 4직업 스타일)', font=font(14, False), fill=(150, 142, 126))

    rows = [('BEFORE  v92', mb, ib, (120, 104, 84)), ('AFTER  v93', ma, ia, (240, 173, 92))]
    for ri, (label, meta, imgs, col) in enumerate(rows):
        y = head + ri * row_h
        d.rectangle([0, y, W, y + 44], fill=(20 + ri * 10, 18 + ri * 6, 16))
        d.text((pad, y + 8), label, font=font(22), fill=col)
        for ci, c in enumerate(classes):
            x = pad + ci * (CW + 14)
            if c not in imgs:
                d.text((x + 20, y + 80), '(캡처 없음)', font=font(16, False), fill=(140, 130, 115)); continue
            proj = (meta['classes'].get(c) or {}).get('proj') or {'x': 576, 'y': 360}
            crop = crop_hero(imgs[c], proj, CW, CH, y_shift=-10)
            canvas.paste(crop, (x, y + 50))
            d.rectangle([x, y + 50, x + CW, y + 50 + CH], outline=(72, 60, 44), width=2)
            ko = KO.get(c, (c, '', ''))
            d.rectangle([x, y + 50, x + CW, y + 78], fill=(8, 8, 10))
            d.text((x + 8, y + 54), ko[0], font=font(18), fill=(244, 227, 189))
            hi = (meta['classes'].get(c) or {}).get('heroInfo') or {}
            if ri == 1:
                sc = ' · 스케일 %.3f (×%s)' % (hi.get('scale', 0), hi.get('scaleGain', '?')) if hi.get('scale') else ''
                d.text((x + 70, y + 57), 'v93' + sc, font=font(13, False), fill=(240, 173, 92) if hi.get('scale') else (240, 173, 92))
            else:
                d.text((x + 70, y + 57), 'v92', font=font(13, False), fill=(160, 150, 130))
            d.rectangle([x, y + 50 + CH - 46, x + CW, y + 50 + CH], fill=(8, 8, 10))
            d.text((x + 8, y + 50 + CH - 42), ko[1], font=font(12, False), fill=(222, 210, 188))
            d.text((x + 8, y + 50 + CH - 24), '헤어: ' + ko[2], font=font(12, False), fill=(168, 158, 140))
    canvas.save(out_path, optimize=True)
    return out_path, canvas.size


def compose_bag(before_path, after_path, out_path):
    b = Image.open(before_path).convert('RGB')
    a = Image.open(after_path).convert('RGB')
    W = max(b.width, a.width)
    head = 108
    cap = 44
    H = head + cap + b.height + cap + a.height + 18
    canvas = Image.new('RGB', (W, H), (10, 11, 16))
    d = ImageDraw.Draw(canvas)
    d.rectangle([0, 0, W, head - 6], fill=(15, 14, 18))
    d.text((26, 12), '가방 3D 뷰어(UAL 히어로) — 전 / 후 비교 (4직업)', font=font(30), fill=(244, 227, 189))
    d.text((26, 54), 'v93: 전사·마법사·암살자·궁수 스타일 팔레트 · PBR 재질(가죽/울/실크/브러시드 메탈) · 은은한 프레넬 림', font=font(16, False), fill=(203, 189, 159))
    d.text((26, 78), 'before = v92 (전사 단조강 · 마법사 심야 로브/은발 · 암살자=궁수 모델 · 궁수)   |   after = v93', font=font(14, False), fill=(150, 142, 126))
    y = head
    d.rectangle([0, y, W, y + cap - 6], fill=(22, 20, 18)); d.text((26, y + 8), 'BEFORE  v92', font=font(22), fill=(160, 144, 120))
    canvas.paste(b, (0, y + cap)); y += cap + b.height
    d.rectangle([0, y, W, y + cap - 6], fill=(30, 24, 16)); d.text((26, y + 8), 'AFTER  v93', font=font(22), fill=(240, 173, 92))
    canvas.paste(a, (0, y + cap))
    canvas.save(out_path, optimize=True)
    return out_path, canvas.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--village-before', default='/workspace/tmp/cap-before')
    ap.add_argument('--village-after', default='/workspace/tmp/cap-after')
    ap.add_argument('--bag-before', default='/workspace/tmp/before-bag-preview.png')
    ap.add_argument('--bag-after', default='/workspace/tmp/after-bag-preview.png')
    ap.add_argument('--out-dir', default='/workspace/downloads')
    ap.add_argument('--only', default='both')
    a = ap.parse_args()
    os.makedirs(a.out_dir, exist_ok=True)
    if a.only in ('both', 'bag') and os.path.exists(a.bag_before) and os.path.exists(a.bag_after):
        print(compose_bag(a.bag_before, a.bag_after, os.path.join(a.out_dir, 'hero-3d-pbr-before-after-bag.png')))
    if a.only in ('both', 'village') and os.path.exists(os.path.join(a.village_before, 'capture.json')) and os.path.exists(os.path.join(a.village_after, 'capture.json')):
        print(compose_village(a.village_before, a.village_after, os.path.join(a.out_dir, 'hero-3d-pbr-before-after-village.png')))


if __name__ == '__main__':
    main()
