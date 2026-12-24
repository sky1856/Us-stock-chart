#!/usr/bin/env python3
"""🎬 ?v=93 — 《다크 솔트: 꺼져가는 등불의 순례》 28초 5컷 21:9 오프닝 트레일러 실화면 QA.

  python3 medieval-guild/qa/live_trailer_v93.py [--out /workspace/downloads]

검증 항목
  A) 첫 진입 자동 재생 · ds:trailerSeen:v1 계약 · #csTrailerBtn 트레일러 다시보기 유지
  B) 21:9 레터박스(1440×900 · 844×390) · 자막/컨트롤 겹침 0 · safe-area 패딩 규칙
  C) 5컷 콘티: 컷1 등불 3개 차례로 소등(캔버스 픽셀 실측) → 컷2 키아트 줌 → 컷3 실루엣 3컷 교차
     → 컷4 등불 클로즈업(불씨 플리커·쇠칼 글린트) → 컷5 DARK SALT 타이틀 페이드인
  D) 건너뛰기 버튼 · 아무 곳 탭 즉시 종료 · Escape · 종료 콜백(ds:trailer-end: skip/ended)
  E) prefers-reduced-motion: 정적 2컷(6초) · 모션/파티클 없음
  F) WebAudio: 유저 제스처(다시보기) 후 재생 · 소리 토글 · 차단돼도 에러 0
  G) 콘솔/페이지/HTTP 에러 0 · 스크린샷 2장 저장
     (trailer-v93-cut2-desktop.png · trailer-v93-cut5-title-mobile.png)
"""
import argparse
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))

ARGS = ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
        '--autoplay-policy=no-user-gesture-required']


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class SeqServer(socketserver.TCPServer):
    allow_reuse_address = True
    request_queue_size = 128
    daemon_threads = True


def serve():
    # 스레드 풀 없이 순차 처리 — 스레드 제한 환경에서도 안정적으로 로컬 서빙
    srv = SeqServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def skip_if_open(pg):
    try:
        if pg.evaluate("!document.getElementById('trailerModal').hidden"):
            pg.evaluate("document.getElementById('trailerSkip').click()")
            pg.wait_for_timeout(350)
    except Exception:
        pass


def wait_boot(pg, base):
    for attempt in range(3):
        try:
            pg.goto(base + '/medieval-guild', wait_until='domcontentloaded', timeout=90000)
            pg.wait_for_function("window.__SW && document.getElementById('boot').hidden", timeout=120000)
            return True
        except Exception as e:
            print('BOOT-RETRY', attempt, str(e)[:120], flush=True)
            pg.wait_for_timeout(1200)
    return False


def rects(pg):
    return pg.evaluate("""() => {
      const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),right:Math.round(b.right),bottom:Math.round(b.bottom)}; };
      const fr = document.querySelector('.tr-frame');
      return {
        win: {w: innerWidth, h: innerHeight}, frame: r(fr), aspect: +(fr.getBoundingClientRect().width / fr.getBoundingClientRect().height).toFixed(4),
        sub: r(document.getElementById('trSubtitle')), skip: r(document.getElementById('trailerSkip')), sound: r(document.getElementById('trailerSound')),
        timer: r(document.getElementById('trailerTimer')), title: r(document.querySelector('.tr-title')), titleSub: r(document.querySelector('.tr-title-sub')),
      };
    }""")


def overlap(a, b):
    if not a or not b:
        return False
    return not (a['right'] <= b['x'] or b['right'] <= a['x'] or a['bottom'] <= b['y'] or b['bottom'] <= a['y'])


def inside(inner, outer, pad=0):
    return (inner['x'] >= outer['x'] - pad and inner['y'] >= outer['y'] - pad and
            inner['right'] <= outer['right'] + pad and inner['bottom'] <= outer['bottom'] + pad)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/workspace/downloads' if os.path.isdir('/workspace/downloads') else os.path.join(ROOT, 'downloads'))
    args = ap.parse_args()
    os.makedirs(args.out, exist_ok=True)

    srv, port = serve()
    base = f'http://127.0.0.1:{port}'
    checks = []
    t_start = time.time()
    errors = []

    def chk(name, cond, detail=''):
        checks.append((name, bool(cond), detail))
        print(('[%5.1fs] ' % (time.time() - t_start)) + ('PASS ' if cond else 'FAIL ') + name + ((' :: ' + str(detail)[:400]) if detail and not cond else ''), flush=True)

    def attach_errors(pg, tag=''):
        pg.on('pageerror', lambda e: errors.append(f'{tag}PAGEERROR ' + str(e)[:300]))
        pg.on('console', lambda m: errors.append(f'{tag}CONSOLE ' + m.text[:220]) if m.type == 'error' else None)
        pg.on('response', lambda r: errors.append(f'{tag}HTTP {r.status} {r.url[:160]}') if r.status >= 400 else None)

    with sync_playwright() as p:
        # ══ DESKTOP 1440×900 ══
        b = p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = b.new_context(viewport={'width': 1440, 'height': 900})
        pg = ctx.new_page()
        attach_errors(pg)
        ok = wait_boot(pg, base)
        chk('desktop: 부트 완료', ok)
        try:
            pg.wait_for_function("window.__DS_TRAILER_V93 && !document.getElementById('trailerModal').hidden", timeout=8000)
        except Exception:
            pass
        pg.wait_for_timeout(250)

        st = pg.evaluate("window.__DS_TRAILER_V93 && window.__DS_TRAILER_V93.state()")
        chk('desktop: 첫 진입 자동 재생(열림 · ds:trailerSeen 미설정 · 컷1 시작)', st and st['open'] and not st['modalHidden'] and (not st['seen']) and st['cut'] in (1, 2), st)
        chk('desktop: 기존 계약 유지 — #trailerModal/#trailerVideo/#trailerSkip/#trailerSound/#trailerTimer/#csTrailerBtn',
            pg.evaluate("!!(document.getElementById('trailerModal') && document.getElementById('trailerVideo') && document.getElementById('trailerSkip') && document.getElementById('trailerSound') && document.getElementById('trailerTimer') && document.getElementById('csTrailerBtn'))"))
        chk('desktop: Skip 라벨 유지("건너뛰기 Skip ▸") · 옛 mp4 참조 제거',
            ('Skip' in pg.evaluate("document.getElementById('trailerSkip').textContent")) and ('dark-salt-trailer-complete' not in pg.evaluate("document.documentElement.innerHTML")) and pg.evaluate("document.getElementById('trailerVideo').getAttribute('src') === null"))
        # DOT #8034803460 — 열림 중 배경 inert + aria-hidden · 포커스 모달 이동 · Tab 트랩 · 배경 시작 버튼 차단
        inert_state = pg.evaluate("""(() => ({
          csInert: document.getElementById('charSelect').inert === true && document.getElementById('charSelect').hasAttribute('inert'),
          csAria: document.getElementById('charSelect').getAttribute('aria-hidden'),
          appInert: document.getElementById('app').inert === true,
          focusId: document.activeElement && document.activeElement.id,
          inModal: !!(document.activeElement && document.getElementById('trailerModal').contains(document.activeElement)),
        }))()""")
        chk('모달 계약: 열림 중 배경 #charSelect/#app inert + aria-hidden="true" · 포커스 모달 내부(#trailerSkip)',
            inert_state['csInert'] and inert_state['csAria'] == 'true' and inert_state['appInert'] and inert_state['inModal'] and inert_state['focusId'] == 'trailerSkip', inert_state)
        pg.evaluate("document.getElementById('csStart').click(); document.getElementById('csStart').dispatchEvent(new MouseEvent('click', {bubbles:true, cancelable:true, view:window}));")
        pg.wait_for_timeout(150)
        bg = pg.evaluate("({phase: window.__SW.state.phase, hidden: document.getElementById('trailerModal').hidden, open: window.__DS_TRAILER_V93.state().open})")
        chk('반례1: 트레일러 열림 중 배경 [모험 시작] 강제 클릭 → phase=TITLE 유지 · 모달 열림 유지', bg['phase'] == 'TITLE' and (not bg['hidden']) and bg['open'] is True, bg)
        trap = pg.evaluate("""(() => {
          const m = document.getElementById('trailerModal');
          const skip = document.getElementById('trailerSkip'), sound = document.getElementById('trailerSound');
          skip.focus();
          skip.dispatchEvent(new KeyboardEvent('keydown', {key:'Tab', bubbles:true, cancelable:true}));
          const a = document.activeElement && document.activeElement.id;
          sound.focus();
          sound.dispatchEvent(new KeyboardEvent('keydown', {key:'Tab', bubbles:true, cancelable:true, shiftKey:true}));
          const b = document.activeElement && document.activeElement.id;
          return {a, b, inModal: m.contains(document.activeElement)};
        })()""")
        chk('Tab/Shift+Tab 트랩: 마지막(skip)→Tab→첫(sound) / 첫(sound)→Shift+Tab→마지막(skip)', trap['a'] == 'trailerSound' and trap['b'] == 'trailerSkip' and trap['inModal'], trap)
        ta, tb = pg.evaluate("() => new Promise((res) => { const a = window.__DS_TRAILER_V93.state().t; setTimeout(() => res([a, window.__DS_TRAILER_V93.state().t]), 900); })")
        chk('desktop: 실시간 타임라인 진행(rAF 루프 · 시간 경과)', 500 <= (tb - ta) <= 6000, [ta, tb])
        chk('desktop: 21:9 레터박스 프레임(비율 2.333 · 1440×617 · 상하 검은 바)',
            abs(rects(pg)['aspect'] - 21 / 9) < 0.01 and abs(rects(pg)['frame']['w'] - 1440) <= 1 and abs(rects(pg)['frame']['h'] - 617) <= 1 and rects(pg)['frame']['y'] > 80, rects(pg))
        chk('desktop: 옛 12MB mp4 파일 제거', not os.path.exists(os.path.join(ROOT, 'medieval-guild', 'assets', 'videos', 'dark-salt-trailer-complete.mp4')))

        # ── 컷 1: 등불 3개 차례로 소등 (캔버스 픽셀 실측) ──
        def lamp_pixels(ms, idxs):
            return pg.evaluate("""([ms, idxs]) => {
              window.__DS_TRAILER_V93.seek(ms, {still:true});
              const cv = document.getElementById('trCanvas1');
              const w = cv.clientWidth, h = cv.clientHeight, dpr = cv.width / w;
              const iw = 1344, ih = 756; const s = Math.max(w / iw, h / ih); const dw = iw * s, dh = ih * s; const dy = (h - dh) * 0.5;
              const L = window.__DS_TRAILER_V93.timeline.LAMPS;
              const ctx = cv.getContext('2d');
              return idxs.map((i) => {
                const x = L[i].x * dw * dpr; const y = (dy + L[i].y * dh) * dpr;
                const d = ctx.getImageData(Math.round(x) - 4, Math.round(y) - 4, 9, 9).data;
                let r = 0; for (let k = 0; k < d.length; k += 4) r += d[k];
                return Math.round(r / (d.length / 4));
              });
            }""", [ms, idxs])

        p1500 = lamp_pixels(1500, [0, 1, 2])
        pg.wait_for_timeout(120)  # RAF 1프레임이 사후 clearRect 로 덮지 않도록 still 상태 확인
        p2600 = lamp_pixels(2600, [0, 1, 2])
        p4200 = lamp_pixels(4200, [0, 1, 2])
        p5500 = lamp_pixels(5500, [0, 1, 2])
        chk('컷1: 1.5s 세 등불 모두 켜짐', all(v >= 90 for v in p1500), p1500)
        chk('컷1: 2.6s 첫 번째 등불만 꺼짐', p2600[0] <= 45 and p2600[1] >= 80 and p2600[2] >= 80, p2600)
        chk('컷1: 4.2s 앞 두 등불 꺼짐 · 세 번째 유지', p4200[0] <= 45 and p4200[1] <= 45 and p4200[2] >= 80, p4200)
        chk('컷1: 5.5s 세 등불 모두 꺼짐', all(v <= 45 for v in p5500), p5500)
        sub1 = pg.evaluate("(() => { window.__DS_TRAILER_V93.seek(2800, {still:true}); return [document.getElementById('trSubtitle').textContent, +document.getElementById('trSubtitle').style.opacity]; })()")
        chk('컷1 자막 "왕이 흔적도 없이 사라진 밤," 표시', sub1[0] == '왕이 흔적도 없이 사라진 밤,' and sub1[1] > 0.5, sub1)

        # ── 컷 2: 키아트 줌 + 자막 + 컨트롤 겹침 0 + 스크린샷 ──
        pg.evaluate("window.__DS_TRAILER_V93.seek(9300, {still:true})")
        pg.wait_for_timeout(400)
        c2 = pg.evaluate("""() => {
          const cut = document.querySelector('.tr-cut2');
          const ken = cut.querySelector('.tr-ken');
          const img = cut.querySelector('img.tr-img');
          return { on: cut.classList.contains('is-on'), op: +cut.style.opacity, transform: ken.style.transform, imgOk: img.complete && img.naturalWidth > 0, nat: [img.naturalWidth, img.naturalHeight], sub: document.getElementById('trSubtitle').textContent };
        }""")
        chk('컷2: 노을 절벽 4인 키아트 WebP 로드 + 서서히 줌인 중', c2['on'] and c2['op'] > 0.99 and c2['imgOk'] and c2['nat'][0] == 1344 and 'scale(1.1' in c2['transform'], c2)
        chk('컷2 자막 "영지의 등불이 하나씩 꺼져 갔다."', c2['sub'] == '영지의 등불이 하나씩 꺼져 갔다.' and pg.evaluate("+document.getElementById('trSubtitle').style.opacity") > 0.6, c2)
        r2 = rects(pg)
        chk('데스크톱: 자막이 프레임 안 · 건너뛰기/소리 버튼과 겹침 0', inside(r2['sub'], r2['frame']) and not overlap(r2['sub'], r2['skip']) and not overlap(r2['sub'], r2['sound']) and inside(r2['skip'], r2['frame']) and inside(r2['sound'], r2['frame']), r2)
        sh_d = os.path.join(args.out, 'trailer-v93-cut2-desktop.png')
        pg.screenshot(path=sh_d)
        chk('desktop: 캡처 저장 — trailer-v93-cut2-desktop.png', os.path.exists(sh_d) and os.path.getsize(sh_d) > 30000, os.path.getsize(sh_d) if os.path.exists(sh_d) else 0)

        # ── 컷 3: 실루엣 3컷 교차 + 챕터 타이포 + 점층 색온도 ──
        c3 = {}
        for ms, key, idx, chap in [(14100, 'inn', 0, '잿빛 여관'), (16500, 'monastery', 1, '안개 수도원'), (18700, 'castle', 2, '종탑의 고성')]:
            pg.evaluate(f"window.__DS_TRAILER_V93.seek({ms}, {{still:true}})")
            pg.wait_for_timeout(120)
            c3[key] = pg.evaluate("""(idx) => {
              const sils = [...document.querySelectorAll('.tr-sil')];
              const c3 = document.querySelector('.tr-cut3');
              const act = sils.map((s) => +s.style.opacity);
              const chap = sils[idx].querySelector('.tr-chap');
              const img = sils[idx].querySelector('img.tr-img');
              return { cutOn: c3.classList.contains('is-on'), op: act, chap: chap.textContent.replace(/\\s+/g,' ').trim(), chapOp: +chap.style.opacity, imgOk: img.complete && img.naturalWidth > 0, tint: getComputedStyle(sils[idx].querySelector('.tr-sil-tint')).backgroundImage.slice(0, 60), sub: document.getElementById('trSubtitle').textContent };
            }""", idx)
            chk(f'컷3-{key}: 실루엣 {idx+1} 활성 · 챕터 타이포 "{chap}" · 자막 공통',
                c3[key]['cutOn'] and c3[key]['op'][idx] > 0.8 and sum(c3[key]['op']) < 1.25 and c3[key]['chapOp'] > 0.5 and chap in c3[key]['chap'] and c3[key]['imgOk'] and c3[key]['sub'] == '소문은 역병이라 했고, 귀족은 반란이라 했다.', c3[key])
        chk('컷3: 장면별 색온도 오버레이 3종 상이', len({c3['inn']['tint'], c3['monastery']['tint'], c3['castle']['tint']}) == 3, {k: v['tint'] for k, v in c3.items()})

        # ── 컷 4: 등불 클로즈업 · 불씨 플리커 · 쇠칼 글린트 ──
        pg.evaluate("window.__DS_TRAILER_V93.seek(22300, {still:true})")
        pg.wait_for_timeout(150)
        c4 = pg.evaluate("""() => {
          const cut = document.querySelector('.tr-cut4'); const img = cut.querySelector('img.tr-img');
          return { on: cut.classList.contains('is-on'), imgOk: img.complete && img.naturalWidth > 0, glow: +document.querySelector('.tr-flame-glow').style.opacity, core: +document.querySelector('.tr-flame-core').style.opacity, ken: cut.querySelector('.tr-c4-ken').style.transform, glint: +document.querySelector('.tr-glint').style.opacity, sub: document.getElementById('trSubtitle').textContent };
        }""")
        chk('컷4: 등불 클로즈업 이미지 + 불씨 글로우 플리커', c4['on'] and c4['imgOk'] and c4['glow'] > 0.5 and c4['core'] > 0.4 and 'scale(1.0' in c4['ken'], c4)
        chk('컷4 자막 "진실은, 아직 꺼지지 않은 마지막 불빛 너머에 있다."', c4['sub'] == '진실은, 아직 꺼지지 않은 마지막 불빛 너머에 있다.', c4['sub'])
        pg.evaluate("window.__DS_TRAILER_V93.seek(21550, {still:true})")
        glint_on = pg.evaluate("+document.querySelector('.tr-glint').style.opacity")
        pg.evaluate("window.__DS_TRAILER_V93.seek(22900, {still:true})")
        glint_off = pg.evaluate("+document.querySelector('.tr-glint').style.opacity")
        chk('컷4: 21.55s 쇠칼 글린트 1회 번쩍임 → 소멸', glint_on > 0.5 and glint_off < 0.05, [glint_on, glint_off])

        # ── 컷 5: 타이틀 ──
        pg.evaluate("window.__DS_TRAILER_V93.seek(26600, {still:true})")
        pg.wait_for_timeout(150)
        c5 = pg.evaluate("""() => {
          const cut = document.querySelector('.tr-cut5');
          return { on: cut.classList.contains('is-on'), op: +cut.style.opacity, title: document.querySelector('.tr-title').textContent.trim(), titleOp: +document.querySelector('.tr-title').style.opacity, sub: document.querySelector('.tr-title-sub').textContent.trim(), subOp: +document.querySelector('.tr-title-sub').style.opacity, ruleOp: +document.querySelector('.tr-title-rule').style.opacity, rootOp: +document.getElementById('trailerModal').style.opacity };
        }""")
        chk('컷5: DARK SALT / 꺼져가는 등불의 순례 타이틀 페이드인', c5['on'] and c5['title'] == 'DARK SALT' and c5['titleOp'] > 0.9 and c5['sub'] == '꺼져가는 등불의 순례' and c5['subOp'] > 0.5 and c5['ruleOp'] > 0.5, c5)
        r5 = rects(pg)
        chk('데스크톱: 타이틀·서브타이틀 컨트롤과 겹침 0', not overlap(r5['title'], r5['skip']) and not overlap(r5['titleSub'], r5['skip']) and not overlap(r5['titleSub'], r5['sub']), r5)

        # ── 건너뛰기 버튼 + 콜백 ──
        pg.evaluate("window.__TEV = []; document.addEventListener('ds:trailer-end', (e) => window.__TEV.push(e.detail));")
        # 다시 재생 시작 상태로
        pg.evaluate("window.__DS_TRAILER_V93.seek(1000, {still:false})")
        pg.wait_for_timeout(200)
        pg.evaluate("document.getElementById('trailerSkip').click()")
        pg.wait_for_timeout(250)
        sk = pg.evaluate("({state: window.__DS_TRAILER_V93.state(), seen: localStorage.getItem('ds:trailerSeen:v1'), hidden: document.getElementById('trailerModal').hidden, csHidden: document.getElementById('charSelect').hidden, tev: window.__TEV.slice()})")
        chk('건너뛰기 버튼 → 즉시 첫 화면 · ds:trailerSeen:v1=1 · 콜백 reason=skip',
            sk['hidden'] and sk['seen'] == '1' and sk['state']['open'] is False and (not sk['csHidden']) and sk['tev'] and sk['tev'][-1]['reason'] == 'skip', sk)
        # 닫힘 후 배경 복원 · 포커스 복원
        after_close = pg.evaluate("""(() => ({
          csInert: document.getElementById('charSelect').inert === true, csInertAttr: document.getElementById('charSelect').hasAttribute('inert'),
          csAria: document.getElementById('charSelect').getAttribute('aria-hidden'), appInert: document.getElementById('app').inert === true,
          focusId: document.activeElement && document.activeElement.id, inModal: !!(document.activeElement && document.getElementById('trailerModal').contains(document.activeElement)),
          bgInert: window.__DS_TRAILER_V93.state().backgroundInert,
        }))()""")
        chk('닫힘 후 복원: 배경 inert/aria-hidden 해제 · 포커스 모달 밖 #charSelect 내부로',
            (not after_close['csInert']) and (not after_close['csInertAttr']) and after_close['csAria'] is None and (not after_close['appInert']) and (not after_close['bgInert'])
            and (not after_close['inModal']) and after_close['focusId'] in ('csTrailerBtn', 'csStart'), after_close)

        # ── 다시보기 버튼(유저 제스처) → 재생 · 오디오 · 소리 토글 ──
        pg.wait_for_timeout(450)
        pg.evaluate("document.getElementById('csTrailerBtn').click()")
        pg.wait_for_timeout(450)
        rw = pg.evaluate("window.__DS_TRAILER_V93.state()")
        chk('트레일러 다시보기 → 재열림 · 타임라인 리셋(컷1)', rw['open'] and not rw['modalHidden'] and 0 <= rw['t'] < 5500 and rw['cut'] == 1, rw)
        chk('WebAudio: 다시보기 유저 제스처 후 running', rw['soundRunning'] is True, rw)
        pg.evaluate("document.getElementById('trailerSound').click()")
        pg.wait_for_timeout(150)
        s1 = pg.evaluate("({st: window.__DS_TRAILER_V93.state(), txt: document.getElementById('trailerSound').textContent, open: !document.getElementById('trailerModal').hidden})")
        pg.evaluate("document.getElementById('trailerSound').click()")
        pg.wait_for_timeout(150)
        s2 = pg.evaluate("({st: window.__DS_TRAILER_V93.state(), txt: document.getElementById('trailerSound').textContent, open: !document.getElementById('trailerModal').hidden})")
        chk('소리 버튼: 음소거 ↔ 해제 토글(트레일러는 닫히지 않음)', s1['st']['soundMuted'] is True and s1['open'] and '🔇' in s1['txt'] and s2['st']['soundMuted'] is False and s2['open'] and '🔊' in s2['txt'], [s1, s2])

        # ── 아무 곳 탭 → 즉시 종료 ──
        pg.evaluate("window.__TEV = [];")
        pg.mouse.click(720, 450)
        pg.wait_for_timeout(250)
        tap = pg.evaluate("({hidden: document.getElementById('trailerModal').hidden, open: window.__DS_TRAILER_V93.state().open, tev: window.__TEV.slice()})")
        chk('아무 곳 탭 → 즉시 첫 화면 전환 · reason=skip', tap['hidden'] and tap['open'] is False and tap['tev'] and tap['tev'][-1]['reason'] == 'skip', tap)

        # ── 다시보기 → Escape ──
        pg.wait_for_timeout(450)
        pg.evaluate("document.getElementById('csTrailerBtn').click()")
        pg.wait_for_timeout(450)
        pg.evaluate("window.__TEV = []; document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true})); document.body.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));")
        pg.wait_for_timeout(250)
        esc = pg.evaluate("({hidden: document.getElementById('trailerModal').hidden, tev: window.__TEV.slice()})")
        chk('Escape → 트레일러 닫힘', esc['hidden'] and (not esc['tev'] or esc['tev'][-1]['reason'] == 'skip'), esc)

        # ── 다시보기 → 자연 종료(28초 끝) ──
        pg.wait_for_timeout(450)
        pg.evaluate("document.getElementById('csTrailerBtn').click()")
        pg.wait_for_timeout(450)
        pg.evaluate("window.__TEV = []; window.__DS_TRAILER_V93.seek(27700, {still:false});")
        try:
            pg.wait_for_function("document.getElementById('trailerModal').hidden", timeout=4000)
        except Exception:
            pass
        pg.wait_for_timeout(200)
        en = pg.evaluate("({state: window.__DS_TRAILER_V93.state(), hidden: document.getElementById('trailerModal').hidden, seen: localStorage.getItem('ds:trailerSeen:v1'), csHidden: document.getElementById('charSelect').hidden, tev: window.__TEV.slice()})")
        chk('28초 종료 → 자동 닫힘 · reason=ended · 첫 화면 연결',
            en['hidden'] and en['seen'] == '1' and (not en['csHidden']) and en['tev'] and en['tev'][-1]['reason'] == 'ended' and en['state']['open'] is False, en)

        # ── ds:trailerSeen:v1 재방문 계약: 새로고침 시 자동 재생 안 함 ──
        pg2 = ctx.new_page()
        attach_errors(pg2, 'revisit ')
        wait_boot(pg2, base)
        pg2.wait_for_timeout(1500)
        rv = pg2.evaluate("({hidden: document.getElementById('trailerModal').hidden, seen: localStorage.getItem('ds:trailerSeen:v1'), csHidden: document.getElementById('charSelect').hidden})")
        chk('재방문(ds:trailerSeen:v1=1): 트레일러 자동 재생 없음 · 첫 화면 바로 표시', rv['hidden'] and rv['seen'] == '1' and (not rv['csHidden']), rv)
        pg2.close()
        # ── 반례2: 첫 진입 420ms 대기 중 phase 가 GAME 으로 바뀌면(notify 없이) 콜백 재검증으로 재오픈 차단 ──
        ctx3 = b.new_context(viewport={'width': 1440, 'height': 900})
        pg3 = ctx3.new_page()
        # phase 를 외부에서 강제 변경하는 시험용 페이지 — 그 부작용으로 세계 렌더 셰이더 콘솔 경고가 나므로
        # 진짜 JS 예외(pageerror / 4xx·5xx)만 수집하고 THREE 셰이더 경고는 이 페이지에 한해 제외한다.
        pg3.on('pageerror', lambda e: errors.append('earlyphase PAGEERROR ' + str(e)[:300]))
        pg3.on('response', lambda r: errors.append(f'earlyphase HTTP {r.status} {r.url[:160]}') if r.status >= 400 else None)
        pg3.add_init_script("""(() => {
          const iv = setInterval(() => {
            try {
              if (window.__SW && window.__SW.store && window.__SW.state && window.__SW.state.phase === 'TITLE') {
                window.__SW.store.state.phase = 'GAME'; // sync 없이 phase 만 변경 — 타이머는 살아 있다
                clearInterval(iv);
              }
            } catch (e) { /* noop */ }
          }, 5);
        })()""")
        pg3.goto(base + '/medieval-guild', wait_until='domcontentloaded', timeout=90000)
        pg3.wait_for_timeout(1400)
        ep = pg3.evaluate("({hidden: document.getElementById('trailerModal').hidden, open: window.__DS_TRAILER_V93 && window.__DS_TRAILER_V93.state().open, phase: window.__SW && window.__SW.state.phase, seen: localStorage.getItem('ds:trailerSeen:v1')})")
        chk('반례2: 420ms 대기 중 phase=GAME 전환 → 콜백 재검증으로 트레일러 재오픈 차단', ep['phase'] == 'GAME' and ep['hidden'] is True and ep['open'] is False and ep['seen'] is None, ep)
        pg3.close()
        ctx3.close()
        pg.close()
        ctx.close()

        # ── 모바일 가로 844×390 ──
        ctxm = b.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1)
        pm = ctxm.new_page()
        attach_errors(pm, 'mobile ')
        wait_boot(pm, base)
        try:
            pm.wait_for_function("window.__DS_TRAILER_V93 && !document.getElementById('trailerModal').hidden", timeout=8000)
        except Exception:
            pass
        pm.wait_for_timeout(300)
        pm.evaluate("window.__DS_TRAILER_V93.seek(9300, {still:true})")
        pm.wait_for_timeout(350)
        rm = rects(pm)
        chk('모바일 844×390: 21:9 프레임(844×362) · 자막/컨트롤 프레임 안 · 겹침 0',
            abs(rm['aspect'] - 21 / 9) < 0.01 and abs(rm['frame']['w'] - 844) <= 1 and abs(rm['frame']['h'] - 362) <= 1 and inside(rm['sub'], rm['frame']) and inside(rm['skip'], rm['frame']) and inside(rm['sound'], rm['frame'])
            and not overlap(rm['sub'], rm['skip']) and not overlap(rm['sub'], rm['sound']) and not overlap(rm['skip'], rm['timer']) and not overlap(rm['sound'], rm['timer']), rm)
        css93 = open(os.path.join(ROOT, 'medieval-guild', 'styles', 'trailer_v93.css'), encoding='utf-8').read()
        top_pad = pm.evaluate("(() => { const s = getComputedStyle(document.querySelector('.tr-top')); return [parseFloat(s.paddingLeft), parseFloat(s.paddingRight), parseFloat(s.paddingTop)]; })()")
        chk('모바일: 컨트롤 safe-area 패딩 규칙(env inset 반영) 적용',
            all(k in css93 for k in ['env(safe-area-inset-left', 'env(safe-area-inset-right', 'env(safe-area-inset-top', 'env(safe-area-inset-bottom']) and top_pad[0] >= 14 and top_pad[1] >= 14, top_pad)
        sub_m = pm.evaluate("({txt: document.getElementById('trSubtitle').textContent, op: +document.getElementById('trSubtitle').style.opacity})")
        chk('모바일: 컷2 자막 표시(1줄)', sub_m['txt'] == '영지의 등불이 하나씩 꺼져 갔다.' and sub_m['op'] > 0.6 and rm['sub']['h'] <= 44, sub_m)

        # 컷4 최장 자막 모바일 겹침/줄바꿈 확인
        pm.evaluate("window.__DS_TRAILER_V93.seek(22300, {still:true})")
        pm.wait_for_timeout(250)
        r4m = rects(pm)
        chk('모바일: 컷4 최장 자막도 프레임 안 · 컨트롤 겹침 0', inside(r4m['sub'], r4m['frame']) and not overlap(r4m['sub'], r4m['skip']) and not overlap(r4m['sub'], r4m['sound']) and r4m['sub']['h'] <= 58, r4m)

        # 컷5 타이틀 모바일 캡처
        pm.evaluate("window.__DS_TRAILER_V93.seek(26600, {still:true})")
        pm.wait_for_timeout(350)
        r5m = rects(pm)
        chk('모바일 컷5: 타이틀·서브타이틀 프레임 안 · 컨트롤 겹침 0', inside(r5m['title'], r5m['frame']) and inside(r5m['titleSub'], r5m['frame']) and not overlap(r5m['title'], r5m['skip']) and not overlap(r5m['titleSub'], r5m['skip']) and not overlap(r5m['titleSub'], r5m['timer']), r5m)
        sh_m = os.path.join(args.out, 'trailer-v93-cut5-title-mobile.png')
        pm.screenshot(path=sh_m)
        chk('mobile: 캡처 저장 — trailer-v93-cut5-title-mobile.png', os.path.exists(sh_m) and os.path.getsize(sh_m) > 20000, os.path.getsize(sh_m) if os.path.exists(sh_m) else 0)
        # 모바일 탭 종료
        pm.mouse.click(422, 195)
        pm.wait_for_timeout(200)
        chk('모바일: 아무 곳 탭 → 즉시 종료', pm.evaluate("document.getElementById('trailerModal').hidden && localStorage.getItem('ds:trailerSeen:v1') === '1'"))
        ctxm.close()
        b.close()

        # ══ 모바일 가로 + safe-area 주입(좌·우 64px 노치 + 하단 21px 홈 인디케이터) ══
        b3 = p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctxs = b3.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1, is_mobile=True, has_touch=True)
        ps = ctxs.new_page()
        attach_errors(ps, 'safearea ')
        cdp = ctxs.new_cdp_session(ps)
        sa_ok = True
        try:
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets': {'top': 0, 'bottom': 21, 'left': 64, 'right': 64}})
        except Exception as e:
            sa_ok = False
            print('SAFEAREA-OVERRIDE-FAIL', str(e)[:120], flush=True)
        wait_boot(ps, base)
        try:
            ps.wait_for_function("window.__DS_TRAILER_V93 && !document.getElementById('trailerModal').hidden", timeout=8000)
        except Exception:
            pass
        ps.wait_for_timeout(250)
        ps.evaluate("window.__DS_TRAILER_V93.seek(22300, {still:true})")
        ps.wait_for_timeout(300)
        rs = rects(ps)
        padtop = ps.evaluate("(() => { const s = getComputedStyle(document.querySelector('.tr-top')); return [parseFloat(s.paddingLeft), parseFloat(s.paddingRight)]; })()")
        chk('모바일 safe-area 주입(좌·우 64px 노치 + 하단 21px): 컨트롤·자막 회피 · 프레임/겹침 0',
            sa_ok and abs(padtop[0] - 74) <= 1 and abs(padtop[1] - 74) <= 1 and rs['timer']['x'] >= 64 and rs['skip']['right'] <= 844 - 64 and rs['sound']['right'] <= rs['skip']['x']
            and rs['sub']['bottom'] <= 390 - 21 and inside(rs['sub'], rs['frame']) and not overlap(rs['sub'], rs['skip']) and not overlap(rs['skip'], rs['timer']), {'pad': padtop, 'rs': rs})
        ctxs.close()
        b3.close()

        # ══ prefers-reduced-motion ══
        b2 = p.chromium.launch(executable_path=CHROME, args=ARGS)
        ctxr = b2.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce')
        pr = ctxr.new_page()
        attach_errors(pr, 'reduced ')
        wait_boot(pr, base)
        try:
            pr.wait_for_function("window.__DS_TRAILER_V93 && !document.getElementById('trailerModal').hidden", timeout=8000)
        except Exception:
            pass
        pr.wait_for_timeout(250)
        sr = pr.evaluate("window.__DS_TRAILER_V93.state()")
        chk('reduced-motion: 자동 재생 · reduced=true · 총 6초 정적 모드', sr['open'] and sr['reduced'] is True and sr['total'] == 6000, sr)
        rs = pr.evaluate("(() => { const b = document.getElementById('trailerSound'); return {disabled: b.disabled, aria: b.getAttribute('aria-label'), title: b.getAttribute('title'), ariaDisabled: b.getAttribute('aria-disabled')}; })()")
        chk('reduced-motion: 소리 버튼 disabled + aria-label/title 무음 안내', rs['disabled'] is True and rs['ariaDisabled'] == 'true' and '저모션' in (rs['aria'] or '') and bool(rs['title']), rs)
        pr.evaluate("window.__DS_TRAILER_V93.seek(800, {still:true})")
        pr.wait_for_timeout(120)
        rr = pr.evaluate("""() => {
          const ken = document.querySelector('.tr-cut2 .tr-ken');
          const fx = document.getElementById('trFx');
          const ctx = fx.getContext('2d'); const d = ctx.getImageData(0, 0, fx.width, fx.height).data; let nz = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) nz++;
          return { ken: ken.style.transform, cut2: +document.querySelector('.tr-cut2').style.opacity, fxPixels: nz, sub: document.getElementById('trSubtitle').textContent };
        }""")
        chk('reduced-motion: 컷2 정적(변형 없음) · 파티클 0 · 자막 유지', rr['ken'] == 'none' and rr['cut2'] > 0.9 and rr['fxPixels'] == 0 and rr['sub'] == '영지의 등불이 하나씩 꺼져 갔다.', rr)
        pr.evaluate("window.__DS_TRAILER_V93.seek(3600, {still:true})")
        pr.wait_for_timeout(120)
        rt = pr.evaluate("""() => ({ cut5: +document.querySelector('.tr-cut5').style.opacity, title: +document.querySelector('.tr-title').style.opacity, titleTf: document.querySelector('.tr-title').style.transform, sub: document.querySelector('.tr-title-sub').textContent })""")
        chk('reduced-motion: 컷5 타이틀 정적 표시', rt['cut5'] > 0.9 and rt['title'] > 0.8 and rt['titleTf'] == 'none' and rt['sub'] == '꺼져가는 등불의 순례', rt)
        pr.evaluate("window.__TEVR = []; document.addEventListener('ds:trailer-end', (e) => window.__TEVR.push(e.detail)); window.__DS_TRAILER_V93.seek(5700, {still:false});")
        try:
            pr.wait_for_function("document.getElementById('trailerModal').hidden", timeout=4000)
        except Exception:
            pass
        pr.wait_for_timeout(150)
        re = pr.evaluate("({hidden: document.getElementById('trailerModal').hidden, seen: localStorage.getItem('ds:trailerSeen:v1'), tev: window.__TEVR.slice(), subRunning: window.__DS_TRAILER_V93.state().soundRunning})")
        chk('reduced-motion: 6초 종료 콜백(ended) · 자동 닫힘 · 소리 미사용', re['hidden'] and re['seen'] == '1' and re['tev'] and re['tev'][-1]['reason'] == 'ended', re)
        ctxr.close()
        b2.close()

    # ══ 에러 0 ══
    chk('콘솔/페이지/HTTP 에러 0', len(errors) == 0, errors[:8])

    passed = sum(1 for c in checks if c[1])
    failed = [c for c in checks if not c[1]]
    print('\n==== trailer v93 QA: %d/%d PASS ====' % (passed, len(checks)), flush=True)
    if failed:
        print('FAILED:', flush=True)
        for n, _, d in failed:
            print(' - ' + n + ' :: ' + str(d)[:600], flush=True)
    srv.shutdown()
    sys.exit(0 if not failed else 1)


if __name__ == '__main__':
    main()
