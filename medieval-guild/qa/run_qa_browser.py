#!/usr/bin/env python3
"""중세 길드 QA 러너 — 헤드리스 Chromium으로 run.html / rpg_muse.html / dungeon.html을 연다.

사용: python3 qa/run_qa_browser.py
  저장소 루트에서 로컬 HTTP 서버를 스스로 띄운다.
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser(
    '~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))

PAGES = [
    ('run.html', 'window.__QA'),
    ('rpg_muse.html', 'window.__RM'),
    ('dungeon.html', 'window.__DQ'),
    ('muse_blocks.html', 'window.__MB'),
]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_server(root):
    handler = functools.partial(QuietHandler, directory=root)
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    srv.daemon_threads = True
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, port


def read_page(pg, var):
    return pg.evaluate('''(varName) => {
        const v = window[String(varName).replace('window.', '')];
        if (v && typeof v.report === 'string') {
            const head = v.report.split(String.fromCharCode(10))[0];
            const mm = head.match(/TOTAL ([0-9]+)\/([0-9]+) PASS/);
            if (mm) return { total: parseInt(mm[2], 10), passed: parseInt(mm[1], 10), failed: [], text: head };
        }
        if (v && Array.isArray(v.results)) {
            const r = v.results;
            const failed = r.filter(x => !x.ok);
            return { total: r.length, passed: r.length - failed.length,
                     failed: failed.map(x => ({ name: x.name, detail: x.detail || '' })),
                     text: (v.report ? v.report.split('\\n')[0] : (document.getElementById('summary')?.innerText || '')) };
        }
        const items = [...document.querySelectorAll('li')];
        if (items.length) {
            const failed = items.filter(li => li.classList.contains('fail'));
            return { total: items.length, passed: items.length - failed.length,
                     failed: failed.map(li => ({ name: li.textContent, detail: '' })),
                     text: document.getElementById('summary')?.innerText || '' };
        }
        return { total: 0, passed: 0, failed: [], text: (document.getElementById('out')?.innerText || '').slice(0, 600) };
    }''', var)


def main():
    srv, port = start_server(ROOT)
    base = f'http://127.0.0.1:{port}/medieval-guild'
    out = {}
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog'])
        ctx = b.new_context(viewport={'width': 1280, 'height': 900})
        for page_name, var in PAGES:
            if not os.path.exists(os.path.join(HERE, page_name)):
                out[page_name] = {'total': 0, 'passed': 0, 'failed': [], 'text': 'missing'}
                continue
            pg = ctx.new_page()
            pg.on('pageerror', lambda e, n=page_name: errors.append(f'{n}: {str(e)[:200]}'))
            pg.on('console', lambda m, n=page_name: errors.append(f'{n}: console {m.text[:200]}') if m.type == 'error' else None)
            try:
                pg.goto(f'{base}/qa/{page_name}', wait_until='load', timeout=120000)
                pg.wait_for_function('''(varName) => {
                    const v = window[String(varName).replace('window.', '')];
                    if (v && Array.isArray(v.results) && v.results.length > 0) return true;
                    if (v && typeof v.report === 'string' && v.report !== 'RUNNING') return true;
                    const items = document.querySelectorAll('li');
                    const out = document.getElementById('out');
                    return items.length > 0 || (out && out.innerText && !out.innerText.startsWith('RUNNING'));
                }''', arg=var, timeout=120000)
            except Exception as e:
                errors.append(f'{page_name}: wait failed {str(e)[:160]}')
            out[page_name] = read_page(pg, var)
            pg.close()
        b.close()
    srv.shutdown()
    print(json.dumps({'pages': out, 'errors': errors}, ensure_ascii=False, indent=2))
    ok_all = all(v['passed'] == v['total'] and v['total'] > 0 for k, v in out.items() if k != 'dungeon.html') and not errors
    sys.exit(0 if ok_all else 1)


if __name__ == '__main__':
    main()
