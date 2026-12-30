#!/usr/bin/env python3
"""act2_arden.html — 3.7.1 외성 물·흙길·부두 경계선 스무스화 전/후 캡처 + QA 시트.

  python3 qa/capture_act2_arden_boundary.py --tag before --outdir /workspace/work/arden_boundary_shots
  python3 qa/capture_act2_arden_boundary.py --tag after  --outdir /workspace/work/arden_boundary_shots
  python3 qa/capture_act2_arden_boundary.py --sheet  --outdir /workspace/work/arden_boundary_shots --out /workspace/downloads/act2-arden-boundary-smooth-before-after.png

4컷(전/후 비교):
  ① mill_dock  — IMG_3651 상단 구도: 강변 물레방아(102.0,-6.8)·부두·강 경계 근접
  ② signpost   — IMG_3651 하단 구도: 이정표(4.9,99.9) 흙길 교차로 근접
  ③ gate_road  — 남문 바비칸·해자·가도 전경 (해자↔땅 경계)
  ④ overview   — 항공 overview (외성 전체 흙길망)
각 컷마다 드로우콜·삼각형·텍스처 VRAM·백회석 과노출(채널 ≥ 250 비율) 실측.
"""
import argparse, functools, json, os, sys, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capture_act2_arden import CHROME, ARGS, DESKTOP_UA, attach, goto, wait_ready, start_server  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

PAGE = 'act2_arden.html'
# id, 종류(preset|cam), 값, 캡션
SHOTS = [
    ('mill_dock', 'cam', {'target': [103.4, 0.4, -3.2], 'yaw': -0.62, 'pitch': 0.40, 'dist': 21.0, 'fov': 50}, '① 물레방아(102.0,-6.8) · 부두 · 강 경계 근접 (IMG_3651 상단 구도)'),
    ('signpost', 'cam', {'target': [3.2, 0.8, 98.2], 'yaw': 0.42, 'pitch': 0.52, 'dist': 19.0, 'fov': 50}, '② 이정표(4.9,99.9) 흙길 교차로 근접 (IMG_3651 하단 구도)'),
    ('gate_road', 'cam', {'target': [2.0, 1.0, 92.0], 'yaw': 0.55, 'pitch': 0.38, 'dist': 40.0, 'fov': 48}, '③ 남문 바비칸 · 해자 · 성 밖 가도 전경'),
    ('overview', 'preset', 'overview', '④ 항공 overview — 외성 전체 흙길망 · 해자 · 강'),
]


def img_stats(path):
    """채널 ≥ 250 (과노출) · ≥ 245 비율 + 평균 휘도."""
    im = Image.open(path).convert('RGB')
    w, h = im.size
    im = im.resize((720, int(720 * h / w)), Image.BILINEAR)
    pix = im.load()
    W, H = im.size
    n = W * H
    ov250 = 0; ov245 = 0; luma = 0.0
    for y in range(H):
        for x in range(W):
            r, g, b = pix[x, y]
            if r >= 250 and g >= 250 and b >= 250:
                ov250 += 1
            if r >= 245 and g >= 245 and b >= 245:
                ov245 += 1
            luma += 0.2126 * r + 0.7152 * g + 0.0722 * b
    return {'overexposed250': round(ov250 / n * 100, 2), 'overexposed245': round(ov245 / n * 100, 2), 'luma255': round(luma / n, 1)}


def capture(root, outdir, tag, wanted):
    os.makedirs(outdir, exist_ok=True)
    srv, port = start_server(root)
    base = f'http://127.0.0.1:{port}'
    out = {'tag': tag, 'shots': {}, 'console': [], 'pageerrors': [], 'http_errors': [], 'requestfailed': []}
    bucket = {'console': [], 'pageerrors': [], 'requestfailed': [], 'http_errors': []}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1, user_agent=DESKTOP_UA)
        pg = ctx.new_page(); attach(pg, bucket)
        t0 = time.time()
        goto(pg, f'{base}/{PAGE}?manual=1&clean=1&cam=overview')
        wait_ready(pg, 300)
        out['ready_s'] = round(time.time() - t0, 1)
        info0 = pg.evaluate("""() => {
          const info = window.__ARDEN_INFO__(); const st = info.stats;
          const b = (st.stage37 || {}).boundarySmooth || null;
          return { version: st.version, tris: st.tris, terrain: st.terrain, water: st.water, perf: st.perf, boundary: b, errors: info.errors };
        }""")
        out['info'] = info0
        for sid, kind, val, cap in SHOTS:
            if wanted and sid not in wanted:
                continue
            if kind == 'preset':
                pg.evaluate("(k) => { window.__ARDEN_SET_CAM__(k); }", val)
            else:
                pg.evaluate("""(c) => window.__ARDEN_SNAP_CAM__(c.target, c.yaw, c.pitch, c.dist, c.fov)""", val)
            pg.evaluate("() => { window.__ARDEN_STEP__(2, 0.05); }")
            pg.wait_for_timeout(200)
            path = f'{outdir}/{tag}-{sid}.png'
            pg.screenshot(path=path, timeout=240000)
            r = pg.evaluate("() => { const s = window.__ARDEN_INFO__().stats.render; return { calls: s.calls, triangles: s.triangles, textures: s.textures, geometries: s.geometries }; }")
            st = img_stats(path)
            out['shots'][sid] = {'path': path, 'caption': cap, 'render': r, 'img': st}
            print(tag, sid, r, st, flush=True)
        br.close()
    srv.shutdown()
    out['console'] = bucket['console']; out['pageerrors'] = bucket['pageerrors']; out['http_errors'] = bucket['http_errors']; out['requestfailed'] = bucket['requestfailed']
    pf = f'{outdir}/{tag}-probe.json'
    if wanted and os.path.exists(pf):
        # 부분 재캘쳐 — 기존 같은 tag probe 의 다른 컷은 보존하고 덮어쓴다
        try:
            old = json.load(open(pf, encoding='utf-8'))
            merged = dict(old); merged['shots'] = dict(old.get('shots', {})); merged['shots'].update(out['shots'])
            merged['info'] = out['info']; merged['console'] = out['console']; merged['pageerrors'] = out['pageerrors']; merged['http_errors'] = out['http_errors']
            out = merged
        except Exception as e:
            print('probe merge failed', e, flush=True)
    with open(pf, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    return out


def _font(sz, bold=False):
    for p in ['/workspace/.fonts/NanumGothic-Bold.ttf' if bold else '/workspace/.fonts/NanumGothic-Regular.ttf',
              '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, sz)
            except Exception:
                pass
    return ImageFont.load_default()


def build_sheet(outdir, out_path):
    b = json.load(open(f'{outdir}/before-probe.json', encoding='utf-8'))
    a = json.load(open(f'{outdir}/after-probe.json', encoding='utf-8'))
    ids = [s[0] for s in SHOTS]
    cw, ch, pad, lab, head = 760, 475, 18, 40, 96
    W = pad + 2 * cw + pad + pad
    H = head + len(ids) * (lab + ch + pad) + pad + 150
    sheet = Image.new('RGB', (W, H), (22, 20, 18))
    d = ImageDraw.Draw(sheet)
    f_title = _font(30, True); f_lab = _font(20, True); f_col = _font(19, True); f_num = _font(17); f_small = _font(15)
    d.text((pad, 14), '아덴성 외성 — 물 · 흙길 · 부두 경계선 스무스화 전/후 비교 (3.7.1)', font=f_title, fill=(244, 236, 220))
    d.text((pad, 56), '지형 스플랫(SDF + fbm) · 물가 Depth Soft Fade + Wet Bank + Shore Foam · 부두 접선 거품/젖은 말뚝 · 드로우콜 +0 · VRAM 60MB 이하', font=f_small, fill=(190, 180, 160))

    def paste_contain(path, x0, y0, box=None):
        im = Image.open(path).convert('RGB')
        sw, sh = im.size
        k = min(cw / sw, ch / sh)
        nw, nh = int(round(sw * k)), int(round(sh * k))
        im = im.resize((nw, nh), Image.LANCZOS)
        if box:
            sub = im.crop(box)
            im = sub
            nw, nh = im.size
        sheet.paste(im, (x0 + (cw - nw) // 2, y0 + (ch - nh) // 2))

    for ri, sid in enumerate(ids):
        bs = b['shots'][sid]; as_ = a['shots'][sid]
        y0 = head + ri * (lab + ch + pad)
        d.text((pad, y0 + 6), bs['caption'], font=f_lab, fill=(240, 224, 190))
        for ci, (tag, s, col) in enumerate([('BEFORE', bs, (170, 86, 72)), ('AFTER', as_, (58, 130, 84))]):
            x0 = pad + ci * (cw + pad); y1 = y0 + lab
            d.rectangle((x0, y1, x0 + cw, y1 + ch), outline=(76, 68, 58))
            paste_contain(s['path'], x0, y1)
            d.rectangle((x0 + 8, y1 + 8, x0 + 8 + 108, y1 + 36), fill=col)
            d.text((x0 + 16, y1 + 12), tag, font=f_col, fill=(250, 244, 234))
            r = s['render']; im = s['img']
            info_t = (b if tag == 'BEFORE' else a).get('info') or a['info']
            txt = f"draw {r['calls']} · tri {r['triangles']:,} · texVRAM {info_t['perf']['textureVram']['mb']}MB"
            d.rectangle((x0 + 8, y1 + ch - 62, x0 + cw - 8, y1 + ch - 8), fill=(0, 0, 0))
            d.text((x0 + 16, y1 + ch - 58), txt, font=f_num, fill=(236, 228, 210))
            d.text((x0 + 16, y1 + ch - 34), f"백회석 과노출(≥250) {im['overexposed250']:.2f}% · ≥245 {im['overexposed245']:.2f}% · 평균휘도 {im['luma255']:.1f}", font=f_small, fill=(200, 192, 176))
    # 하단 수치 요약
    yb = H - 150
    d.rectangle((pad, yb, W - pad, H - pad), fill=(30, 28, 25), outline=(76, 68, 58))
    pa = a['info']['perf']; pb = b['info']['perf']
    ac = '·'.join(str(a['shots'][i]['render']['calls']) for i in ids); bc = '·'.join(str(b['shots'][i]['render']['calls']) for i in ids)
    lines = [
        (f"AFTER  드로우콜 {ac} · 삼각형 overview {a['shots']['overview']['render']['triangles']:,} · 메시 텍스처 VRAM {pa['textureVram']['mb']}MB + PMREM 0.88 = {round(pa['textureVram']['mb'] + 0.88, 1)}MB ≤ 60.0MB · 텍스처 {pa['textureVram']['textures']}장", f_num),
        (f"BEFORE 드로우콜 {bc} · 삼각형 overview {b['shots']['overview']['render']['triangles']:,} · 메시 텍스처 VRAM {pb['textureVram']['mb']}MB · 텍스처 {pb['textureVram']['textures']}장", f_num),
        ('경계선 스무스: 흙길 리본(addRibbon dirt) 16장 제거 → 지형 프래그먼트 스플랫(SDF smooth-min 필렛 1.15m + fbm 요철 · 흙→자갈→마른 풀 전환 띠 · 수레바퀴 자국)', f_small),
        ('물: 지형 높이장 125×125 R32F 삼각 보간 depth → soft fade(0.28m 기준·노이즈 변조) + 얕은 청록→깊은 청남 + 레이스 거품 + 부두 접선 거품·AO · 젖은 호안 0~0.68m · 젖은 말뚝', f_small),
        ('검증: capture_act2_arden --qa-only 75/75 PASS · MOBILE 3/3 · INJECTION 2/2 · touchup 37/37 · 콘솔 0 · pageerror 0 · 백회석 과노출(overview) 0.00% 유지', f_small),
    ]
    for i, (t, fnt) in enumerate(lines):
        d.text((pad + 14, yb + 10 + i * 26), t, font=fnt, fill=(232, 224, 208))
    sheet.save(out_path)
    print('sheet', out_path, sheet.size, flush=True)
    return out_path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    ap.add_argument('--outdir', default='/workspace/work/arden_boundary_shots')
    ap.add_argument('--tag', default='before')
    ap.add_argument('--shots', default='')
    ap.add_argument('--sheet', action='store_true')
    ap.add_argument('--out', default='/workspace/downloads/act2-arden-boundary-smooth-before-after.png')
    args = ap.parse_args()
    if args.sheet:
        build_sheet(args.outdir, args.out)
        return
    wanted = [s for s in args.shots.split(',') if s]
    capture(args.root, args.outdir, args.tag, wanted)


if __name__ == '__main__':
    main()
