#!/usr/bin/env python3
"""act2 아덴성 3.3.0(내성 둔턱 잔디 + 완전 백색성) before/after 비교 시트 생성.

  위 행: BEFORE 3.2.0  downloads/act2-arden-white-{front,citadel,market,overview}.png
  아래 행: AFTER 3.3.0  downloads/act2-arden-mound-grass-{front,citadel,market,overview}.png
  맨 아래: 내성 둔턱 확대 크롭 (BEFORE / AFTER) — 연두색 돌출 조각 0 · 계단/성벽 침범 0 확인용
산출: /workspace/downloads/act2-arden-mound-grass-before-after.png
"""
from PIL import Image, ImageDraw, ImageFont

D = '/workspace/downloads'
OUT = f'{D}/act2-arden-mound-grass-before-after.png'
FONT_B = '/workspace/.fonts/NanumGothic-Bold.ttf'
FONT_R = '/workspace/.fonts/NanumGothic-Regular.ttf'

W = 2048
GAP = 12
PAD = 16
COLS = 4
CELL_W = (W - PAD * 2 - GAP * (COLS - 1)) // COLS          # 497
IMG_H = round(CELL_W * 900 / 1440)                           # 311

BG = (14, 16, 22)
BAR_B = (120, 36, 36)      # BEFORE 라벨 바 (어두운 붉은색)
BAR_A = (26, 74, 44)       # AFTER 라벨 바 (어두운 초록)
BAR_D = (30, 36, 52)

COLUMNS = [
    ('front', '정면 3/4 전경'),
    ('citadel', '내성 성채'),
    ('market', '중앙 시장 광장'),
    ('overview', '항공 전체'),
]


def font(path, size):
    return ImageFont.truetype(path, size)


def main():
    title_f, lab_f, cap_f, det_f = font(FONT_B, 34), font(FONT_B, 22), font(FONT_R, 16), font(FONT_B, 20)
    rows = [
        ('before', 'BEFORE · 3.2.0 (아이보리 백석 + 흙 둔턱)', 'act2-arden-white', BAR_B),
        ('after', 'AFTER · 3.3.0 (내성 둔턱 잔디·흙 혼합 + 완전 백색성 · 얇은 쿨그레이 줄눈)', 'act2-arden-mound-grass', BAR_A),
    ]
    det_h = round(((1100 - 200) * 340 / 900) * 2 * 0 + 380)
    pad_top, title_h, label_h, cap_h = 14, 48, 36, 26
    row_h = label_h + IMG_H + cap_h + 8
    detail_label_h = 34
    H = pad_top + title_h + row_h * 2 + detail_label_h + det_h + 18

    sheet = Image.new('RGB', (W, H), BG)
    dr = ImageDraw.Draw(sheet)
    dr.text((PAD, pad_top), '아덴성 외곽 대도시 — 3.3.0 내성 둔턱 잔디 + 완전 백색성 (위: 3.2.0 → 아래: 3.3.0)', font=title_f, fill=(240, 240, 244))

    y = pad_top + title_h
    for key, label, prefix, barcol in rows:
        dr.rectangle([PAD, y, W - PAD, y + label_h - 4], fill=barcol)
        dr.text((PAD + 10, y + 4), label, font=lab_f, fill=(250, 250, 250))
        y += label_h
        for i, (cam, camname) in enumerate(COLUMNS):
            x = PAD + i * (CELL_W + GAP)
            fn = f'{D}/{prefix}-{cam}.png'
            im = Image.open(fn).convert('RGB').resize((CELL_W, IMG_H), Image.LANCZOS)
            sheet.paste(im, (x, y))
            tag = 'BEFORE 3.2.0' if key == 'before' else 'AFTER 3.3.0'
            dr.text((x, y + IMG_H + 4), f'{tag} · {camname} ({prefix}-{cam}.png)', font=cap_f, fill=(196, 200, 208))
        y += IMG_H + cap_h + 8

    # 내성 둔턱 확대 크롭 (좌 BEFORE / 우 AFTER)
    dr.rectangle([PAD, y, W - PAD, y + detail_label_h - 4], fill=BAR_D)
    dr.text((PAD + 10, y + 4), '확대 · 내성 성채 둔턱 (좌: BEFORE 3.2.0 흙 둔턱 / 우: AFTER 3.3.0 잔디·흙 혼합 둔턱 + 작은 풀 포기)', font=det_f, fill=(240, 240, 244))
    y += detail_label_h
    box = (200, 560, 1100, 900)       # 1440×900 citadel 샷 기준 둔턱 크롭
    pw = (W - PAD * 2 - GAP) // 2
    ph = round(pw * (box[3] - box[1]) / (box[2] - box[0]))
    for i, (prefix, tag) in enumerate([('act2-arden-white', 'BEFORE 3.2.0'), ('act2-arden-mound-grass', 'AFTER 3.3.0')]):
        im = Image.open(f'{D}/{prefix}-citadel.png').convert('RGB').crop(box).resize((pw, ph), Image.LANCZOS)
        x = PAD + i * (pw + GAP)
        sheet.paste(im, (x, y))
        dr.rectangle([x, y, x + 196, y + 28], fill=(0, 0, 0))
        dr.text((x + 8, y + 3), tag, font=cap_f, fill=(250, 250, 250))
    sheet.save(OUT)
    print('saved', OUT, sheet.size)


if __name__ == '__main__':
    main()
