#!/usr/bin/env python3
"""타 직업 Mixamo 팩(궁수·마법사·도적·양손 대검) 걷기·달리기 자연 속도 실측 — PR #880 전사(timeScale 보폭 동기화)와 같은 정의.

  헤드리스 Chromium에서 qa/class_motion_gait_probe.html 을 열어
  각 팩의 걷기·달리기 클립을 DEF 리그에 재생하고 "접지 발 후방 속도(m/s)"를 잰다.
    · 접지 = 발 본 높이가 그 발의 최저 높이 + 0.012m 이내(발바닥이 지면에 붙은 프레임)
    · 자연 속도(원측정) = 접지 프레임의 |발 z 이동 ÷ 프레임 시간| 평균(양발)
    · 전사 정본 보정 — 같은 방법으로 잰 전사 Mx_Walk 1.323 → 정본 1.40(×1.058) · Mx_Run 3.758 → 정본 3.75(×0.998)
      타 직업은 같은 보정계수를 적용해 act1_class_motion.js 의 natSpeed 로 채택한다.
  결과: /workspace/work/act1_class_motion_gait_measure.json
"""
import functools, http.server, json, os, socketserver, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium:/workspace/.libdl/usr/lib/x86_64-linux-gnu')

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
        '--mute-audio', '--disable-extensions', '--no-first-run']
OUT = '/workspace/work/act1_class_motion_gait_measure.json'
EPS = 0.012                      # 발바닥 접지 허용 높이(m)
CANON = {'Mx_Walk': 1.40, 'Mx_Run': 3.75}          # act1_hero_mixamo.js GAIT 정본(PR #880)
ADOPTED = {   # act1_class_motion.js PACKS[*].gait 에 채택한 값
    'knight': {'walk': ('Mx_Walk', 1.40), 'run': ('Mx_Run', 3.75)},
    'archer': {'walk': ('Ax_Walk', 1.03), 'run': ('Ax_Run', 2.69)},
    'mage': {'walk': ('Mg_Walk', 1.54), 'run': ('Mg_Run', 2.70)},
    'rogue': {'walk': ('Rg_Walk', 1.59), 'run': ('Rg_Run', 3.81)},
    'greatsword': {'walk': ('Gs_Walk', 1.02), 'run': ('Gs_Run', 3.74)},
}
PACKS = {
    'knight': ['Mx_Walk', 'Mx_Run'],
    'archer': ['Ax_Walk', 'Ax_Run'],
    'mage': ['Mg_Walk', 'Mg_Run', 'Mg_Sprint'],
    'rogue': ['Rg_Walk', 'Rg_Run'],
    'greatsword': ['Gs_Walk', 'Gs_Run'],
}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def planted_speed(raw, dur, n, side, eps=EPS):
    dt = dur / (n - 1)
    ys = [raw[i][side][1] for i in range(n)]
    mn = min(ys)
    vals = []
    for i in range(n):
        a, b = raw[i], raw[i + 1]
        if a[side][1] <= mn + eps and b[side][1] <= mn + eps:
            vals.append(abs(b[side][2] - a[side][2]) / dt)
    return vals


def main():
    from playwright.sync_api import sync_playwright
    srv = ThreadedServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/medieval-guild/qa/class_motion_gait_probe.html' % port
    raw_all = {}
    meta_all = {}
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        page = br.new_page()
        page.goto(url)
        for pack, clips in PACKS.items():
            r = page.evaluate('([pack, clips]) => window.__probeGait(pack, clips, true)', [pack, clips])
            raw_all[pack] = r
            meta_all[pack] = {k: {kk: vv for kk, vv in v.items() if kk != 'perFoot'} for k, v in r.items() if not k.endswith('__raw')}
            for name in clips:
                m = meta_all[pack][name]
                raw = r[name + '__raw']
                vals = planted_speed(raw, m['duration'], m['frames'], 'f') + planted_speed(raw, m['duration'], m['frames'], 'fr')
                m['plantedFrames'] = len(vals)
                m['unitSpeedRaw'] = round(sum(vals) / len(vals), 3) if vals else 0
        br.close()
    srv.shutdown()

    # 전사 정본 보정계수 (같은 방법으로 잰 전사 실측 ↔ PR #880 정본)
    kw = meta_all['knight']['Mx_Walk']['unitSpeedRaw']; kr = meta_all['knight']['Mx_Run']['unitSpeedRaw']
    fw = CANON['Mx_Walk'] / kw; fr = CANON['Mx_Run'] / kr
    out = {'eps': EPS, 'canon': CANON, 'knightMeasured': {'Mx_Walk': kw, 'Mx_Run': kr}, 'calibration': {'walk': round(fw, 4), 'run': round(fr, 4)}, 'packs': {}}
    print('knight measured walk %.3f run %.3f → calibration walk ×%.3f run ×%.3f' % (kw, kr, fw, fr))
    for pack, clips in PACKS.items():
        out['packs'][pack] = {}
        for name in clips:
            m = meta_all[pack][name]
            kind = 'run' if ('Run' in name or 'Sprint' in name) else 'walk'
            cal = round(m['unitSpeedRaw'] * (fw if kind == 'walk' else fr), 3)
            m['calibrated'] = cal
            out['packs'][pack][name] = m
            adopt = ADOPTED[pack]['run' if kind == 'run' else 'walk'][1] if kind in ('walk', 'run') else None
            print('%-11s %-11s raw %.3f m/s · 보정 %.3f · 채택 %s · 지속 %.3fs · 접지 %d프레임' % (pack, name, m['unitSpeedRaw'], cal, adopt, m['duration'], m['plantedFrames']))
    with open(OUT, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print('saved', OUT)
    # 채택값 일치 확인
    bad = []
    for pack, d in ADOPTED.items():
        for kind in ('walk', 'run'):
            clip, val = d[kind]
            got = out['packs'][pack][clip]['calibrated']
            if abs(got - val) > 0.005:
                bad.append((pack, clip, val, got))
    print('채택 natSpeed ↔ 실측 보정 일치:', 'OK' if not bad else ('MISMATCH ' + str(bad)))
    return 0 if not bad else 1


if __name__ == '__main__':
    raise SystemExit(main())
