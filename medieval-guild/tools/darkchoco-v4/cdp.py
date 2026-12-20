#!/usr/bin/env python3
"""Minimal Chrome DevTools Protocol driver over websocket (no playwright driver process).
Retries chromium launch with lean flags until a WebGL2-capable session comes up
(the sandbox thread budget is tight, so GPU process startup can fail intermittently)."""
import os, shutil, subprocess, time, json, base64, asyncio, sys
import requests, websockets


def _find_chrome():
    """Headless Chromium binary: $CHROME_BIN, then common names on PATH, then the workspace cache."""
    env_bin = os.environ.get('CHROME_BIN')
    if env_bin and os.path.isfile(env_bin):
        return env_bin
    for name in ('chromium', 'chromium-browser', 'google-chrome', 'chrome-headless-shell', 'chrome'):
        p = shutil.which(name)
        if p:
            return p
    for p in ('/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
              '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'):
        if os.path.isfile(p):
            return p
    return 'chromium'


CHROME = _find_chrome()
LEAN = ['--disable-background-networking', '--disable-sync', '--disable-extensions', '--num-raster-threads=1',
        '--disable-breakpad', '--disable-crash-reporter', '--no-first-run',
        '--disable-features=AudioServiceOutOfProcess,MediaRouter,Translate,OptimizationHints,InterestCohort,AutofillServerCommunication,CalculateNativeWinOcclusion']


def base_env():
    env = os.environ.copy()
    libs = env.get('LD_LIBRARY_PATH', '')
    extra = '/workspace/.libs/chromium'
    if os.path.isdir(extra) and extra not in libs.split(':'):
        env['LD_LIBRARY_PATH'] = (libs + ':' if libs else '') + extra
    return env


class Browser:
    def __init__(self, port, width, height):
        self.port = port; self.width = width; self.height = height
        self.proc = None; self.ws = None; self._id = 0
        self.console_errors = []
        self.http = f'http://127.0.0.1:{port}'

    def try_launch(self):
        args = [CHROME, '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox',
                '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
                f'--remote-debugging-port={self.port}', f'--window-size={self.width},{self.height}', 'about:blank'] + LEAN
        for _try in range(5):
            try:
                self.proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=base_env())
                break
            except BlockingIOError:
                time.sleep(1.5)
        if self.proc is None or self.proc.poll() is not None:
            return False
        t0 = time.time()
        up = False
        while time.time() - t0 < 8:
            time.sleep(0.25)
            if self.proc.poll() is not None:
                return False
            try:
                requests.get(self.http + '/json/version', timeout=1)
                up = True; break
            except Exception:
                pass
        if not up:
            self.kill()
            return False
        return True

    async def check_gl(self):
        try:
            t = requests.put(self.http + '/json/new?about:blank', timeout=3).json()
        except Exception:
            return False, 'no-target'
        async def ev():
            async with websockets.connect(t['webSocketDebuggerUrl'], max_size=2 ** 26, open_timeout=6) as ws:
                await ws.send(json.dumps({'id': 1, 'method': 'Runtime.evaluate', 'params': {
                    'expression': "(()=>{const c=document.createElement('canvas'); const gl=c.getContext('webgl2')||c.getContext('webgl'); return gl? gl.getParameter(gl.VERSION) : 'NO GL';})()",
                    'returnByValue': True}}))
                while True:
                    m = json.loads(await asyncio.wait_for(ws.recv(), timeout=15))
                    if m.get('id') == 1:
                        return m.get('result', {}).get('result', {}).get('value')
        try:
            res = await ev()
        except Exception as e:
            return False, 'exc ' + str(e)[:60]
        ok = bool(res) and ('WebGL' in str(res))
        return ok, res

    async def connect(self, time_budget=180):
        """launch (with retries) and connect to the debug target already used for the GL check"""
        t0 = time.time(); n = 0
        self.port_attempt = 0
        while time.time() - t0 < time_budget:
            n += 1
            self.port = self.port + 1 if n > 1 else self.port
            self.http = f'http://127.0.0.1:{self.port}'
            if not self.try_launch():
                time.sleep(2.0); continue
            ok, res = await self.check_gl()
            if not ok:
                self.kill(); time.sleep(2.0); continue
            # connect to the freshly created about:blank tab
            ts = requests.get(self.http + '/json', timeout=3).json()
            page = None
            for t in ts:
                if t.get('type') == 'page' and t.get('url') == 'about:blank':
                    page = t
            if page is None:
                page = requests.put(self.http + '/json/new?about:blank', timeout=3).json()
            self.ws = await websockets.connect(page['webSocketDebuggerUrl'], max_size=200 * 1024 * 1024, open_timeout=20)
            await self.send('Page.enable')
            await self.send('Runtime.enable')
            await self.send('Emulation.setDeviceMetricsOverride', {'width': self.width, 'height': self.height, 'deviceScaleFactor': 1, 'mobile': False})
            print('browser up after %d attempt(s) on port %d (%.1fs) gl=%s' % (n, self.port, time.time() - t0, res), flush=True)
            return
        raise RuntimeError('could not bring up WebGL browser within %ss' % time_budget)

    async def send(self, method, params=None):
        self._id += 1
        mid = self._id
        await self.ws.send(json.dumps({'id': mid, 'method': method, 'params': params or {}}))
        while True:
            raw = await self.ws.recv()
            msg = json.loads(raw)
            if msg.get('id') == mid:
                if 'error' in msg:
                    raise RuntimeError('CDP %s error: %s' % (method, msg['error']))
                return msg.get('result', {})
            else:
                self._on_event(msg)

    def _on_event(self, msg):
        m = msg.get('method'); p = msg.get('params', {})
        if m == 'Runtime.consoleAPICalled':
            if p.get('type') in ('error', 'assert'):
                try:
                    txt = ' '.join(str(a.get('value', a.get('description', ''))) for a in p.get('args', []))
                except Exception:
                    txt = '?'
                self.console_errors.append(txt[:400])
        elif m == 'Runtime.exceptionThrown':
            d = p.get('exceptionDetails', {})
            txt = (d.get('text', '') + ' ' + str(d.get('exception', {}).get('description', ''))).strip()
            self.console_errors.append('EXC: ' + txt[:400])

    async def evaluate(self, expr, await_promise=True, timeout=170):
        r = await asyncio.wait_for(self.send('Runtime.evaluate', {'expression': expr, 'returnByValue': True, 'awaitPromise': await_promise}), timeout=timeout)
        if 'exceptionDetails' in r:
            d = r['exceptionDetails']
            raise RuntimeError('JS exception: ' + str(d.get('exception', {}).get('description', d.get('text')))[:800])
        return r.get('result', {}).get('value')

    async def goto(self, url):
        await self.send('Page.navigate', {'url': url})

    async def screenshot(self, path):
        r = await self.send('Page.captureScreenshot', {'format': 'png', 'captureBeyondViewport': False})
        data = base64.b64decode(r['data'])
        open(path, 'wb').write(data)
        return len(data)

    async def save_data_url(self, data_url, path):
        b64 = data_url.split(',', 1)[1]
        data = base64.b64decode(b64)
        open(path, 'wb').write(data)
        return len(data)

    def kill(self):
        try:
            if self.proc and self.proc.poll() is None:
                self.proc.kill(); self.proc.wait(timeout=5)
        except Exception:
            pass
        self.proc = None
        time.sleep(0.8)

    def close(self):
        self.kill()


def run(coro_fn, port=9310, width=1600, height=900, budget=180):
    async def wrapper():
        b = Browser(port=port, width=width, height=height)
        try:
            await b.connect(budget)
            return await coro_fn(b)
        finally:
            b.close()
    return asyncio.run(wrapper())
