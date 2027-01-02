from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
server=ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=root))
Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/preview/darkengine-living-world.html'
with sync_playwright() as pw:
    kwargs={'headless':True,'args':['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']}
    if os.environ.get('CHROMIUM'):kwargs['executable_path']=os.environ['CHROMIUM']
    b=pw.chromium.launch(**kwargs)
    for width,height in [(1440,900),(390,844)]:
        p=b.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500)
        errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
        p.goto(url);p.wait_for_selector('#siteRows .row')
        p.locator('#operate').click();p.locator('#next').click();p.locator('#save').click()
        assert p.locator('#day').inner_text()=='1'
        p.locator('#skip').click();assert p.locator('#day').inner_text()=='31'
        assert 'rig-owner' in p.locator('#history').inner_text()
        p.locator('#focus').select_option('city');p.locator('#hour').select_option('3')
        assert '집중' in p.locator('#siteRows').inner_text()
        p.locator('#restore').click();assert p.locator('#day').inner_text()=='1'
        assert '8 h' in p.locator('#rig').inner_text()
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        assert p.locator('canvas').count()==1 and not errors,errors
        p.screenshot(path=str(root.parent/f'preview-{width}.png'),full_page=True)
        p.wait_for_timeout(100)
        assert not errors,errors
        print('PASS',width,height,'WebGL, operating history, 30-day compression, focus, restore, layout; errors',errors)
        p.close()
    b.close()
server.shutdown()
