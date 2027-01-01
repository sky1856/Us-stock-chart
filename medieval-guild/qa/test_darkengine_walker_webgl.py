"""Check the real WebGL walker, then make the same viewer available offline."""
import base64
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / 'preview/darkengine-walker.html'
OUT = Path.cwd() / 'gfx-evidence'


def bundle():
    OUT.mkdir(exist_ok=True)

    def uri(data):
        return 'data:text/javascript;base64,' + base64.b64encode(data).decode('ascii')

    shared = ROOT / 'src/shared'
    core = uri((shared / 'darkengine_walker_v1.js').read_bytes())
    rig = (shared / 'darkengine_walker_rig_v1.js').read_text('utf-8')
    rig = rig.replace('./darkengine_walker_v1.js', core)
    html = DEMO.read_text('utf-8')
    html = html.replace('../src/shared/darkengine_walker_v1.js', core)
    html = html.replace('../src/shared/darkengine_walker_rig_v1.js', uri(rig.encode()))
    html = html.replace('../vendor/three/three.module.min.js',
                        uri((ROOT / 'vendor/three/three.module.min.js').read_bytes()))
    assert '../src/' not in html and 'from \'../vendor' not in html
    path = OUT / 'DarkEngine_Walker.html'
    path.write_text(html, 'utf-8')
    return path.as_uri()


def viewer(browser, url, mobile):
    errors, requests = [], []
    w, h = (390, 844) if mobile else (1440, 900)
    name = 'mobile' if mobile else 'desktop'
    page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=1,
                            is_mobile=mobile, has_touch=mobile, reduced_motion='no-preference')

    def log(msg):
        if msg.type == 'error' or 'WebGL: INVALID' in msg.text:
            errors.append(msg.text[:1200])
            print('Console Error', errors[-1])

    page.set_default_timeout(45000)
    page.on('console', log)
    page.on('pageerror', lambda exc: (errors.append(str(exc)), print('Error', str(exc)[:500])))
    page.on('request', lambda req: requests.append(req.url) if req.url.startswith('http') else None)
    page.goto(url+'?qa=1')
    page.wait_for_function('!!window.__WALKER_QA__')
    click = lambda sel: page.locator(sel).click()

    def advance(n=0, verify_model=False):
        info = page.evaluate("""([n,verify])=>{
            const q=window.__WALKER_QA__,s=q.advance(n),r=q.renderer,p=q.walker.pose;
            const gl=r.getContext(), x=Math.floor(gl.drawingBufferWidth/2),y=Math.floor(gl.drawingBufferHeight/2);
            const data=new Uint8Array(96*96*4);
            gl.readPixels(x-48,y-48,96,96,gl.RGBA,gl.UNSIGNED_BYTE,data);
            let low=256,high=-1;
            for(let i=0;i<data.length;i+=4){low=Math.min(low,data[i]);high=Math.max(high,data[i]);}
            let changed=0;
            if(verify){
                // Draw-call counts alone cannot catch a hangar wall hiding the walker.
                const blank=new Uint8Array(data.length);
                q.model.root.visible=false;
                r.render(q.scene,q.camera);
                gl.readPixels(x-48,y-48,96,96,gl.RGBA,gl.UNSIGNED_BYTE,blank);
                q.model.root.visible=true;
                r.render(q.scene,q.camera);
                for(let i=0;i<data.length;i+=4){
                    const diff=Math.abs(data[i]-blank[i])+Math.abs(data[i+1]-blank[i+1])+Math.abs(data[i+2]-blank[i+2]);
                    if(diff>18)changed++;
                }
            }
            return {...s,z:p.z,support:p.support,changed,visible:r.info.render.calls,contrast:high-low,
                camera:q.camera.position.toArray(),stats:q.model.stats,memory:{...r.info.memory},
                paused:q.paused,error:gl.getError()};
        }""", [n, verify_model])
        if verify_model:
            assert info['changed'] > 1350, info
        assert info['error'] == 0 and info['visible'] > 0 and not info['fault'] and not errors, (info, errors)
        return info

    def shot(title):
        page.evaluate('window.scrollTo(0,0)')
        page.screenshot(path=OUT / (name+'-'+title+'.png'), full_page=True)

    main = advance(153, True)
    shot('walk')
    assert main['contrast'] > 20 and main['steps'] >= 1, main
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    click('#storePose')
    assert advance(46)['z'] > main['z']
    click('#restorePose')
    paused = advance(150)
    assert paused['paused'] and paused['z'] == main['z'] and paused['elapsed'] == main['elapsed']
    click('#pause')
    assert advance(35)['z'] > main['z']
    click('#pause')
    assert advance(1)['paused']
    click('[data-angle="1.571"]')
    side = advance(verify_model=True)
    assert side['camera'] != main['camera']
    shot('side')
    click('[data-shell="off"]')
    diag = advance(verify_model=True)
    shot('joints')
    assert main['visible'] > diag['visible']
    click('[data-shell="on"]')
    click('[data-angle="0"]')
    front=advance(verify_model=True)
    shot('front')
    click('[data-action="stand"]')
    assert advance(480)['mode'] == 'idle'
    count = advance()['steps']
    click('[data-action="single"]')
    once = advance(340)
    assert once['mode'] == 'idle' and once['steps'] == count+1, once
    click('[data-action="walk"]')
    page.locator('#speed').fill('1.3')
    click('[data-angle=".48"]')
    for track in ['ramp','stairs']:
        click('[data-track="'+track+'"]')
        assert page.locator('#restorePose').is_disabled()
        gait = advance(248, True)
        assert gait['steps'] >= 2
        shot(track)
    click('#storePose')
    page.locator('#condition').select_option('120')
    assert page.locator('#restorePose').is_disabled()
    damaged = advance(60)
    assert abs(damaged['power']-.643)<1e-6
    page.locator('#condition').select_option('360')
    assert page.locator('[data-action=walk]').is_disabled()
    parked = advance(650)
    assert parked['mode'] == 'offline' and parked['support'] == 'both', parked
    page.locator('#condition').select_option('720')
    assert advance()['mode'] == 'idle'
    click('#reset')
    assert advance(50)['steps'] == 0
    click('#pause')
    # Three lazily uploads newly visible meshes. Compare the same camera and pose
    # after one full cycle, including the diagnostics and wall segments.
    def cycle():
        click('[data-shell="off"]')
        inner = advance(12)
        click('[data-shell="on"]')
        outer = advance(12)
        assert inner['paused'] and inner['z'] == outer['z']
        return [inner['memory'], outer['memory']]

    warm = cycle()
    for _ in range(4):
        current = cycle()
        assert warm == current, (warm, current)
    print('Stable', name, warm, 'camera pixels', main['changed'], front['changed'], side['changed'])
    assert page.evaluate("""()=>{
        const q=window.__WALKER_QA__;q.dispose();q.dispose();
        return q.walker.status.disposed && q.model.root.parent===null;
    }""")
    assert not errors, errors
    if mobile:
        assert not requests, requests
    page.close()
    print('PASS', name, 'WebGL, controls, restore, single step, loss of power, recovery and disposal', main['stats'])
    return {'size':[w,h], 'main':main, 'inspect':diag, 'offlineState':parked,
            'front':front, 'side':side, 'stableMemory':warm,
            'errors':errors, 'httpRequests': len(requests)}


def main():
    offline = bundle()
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=str(ROOT))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader',
                                                  '--enable-unsafe-swiftshader'])
                url='http://127.0.0.1:'+str(server.server_port)+'/preview/'+DEMO.name
                result={'chromium':browser.version,'backend':'SwiftShader',
                        'desktop':viewer(browser,url,False),'mobile':viewer(browser,offline,True)}
                # Verify the autonomous animation loop without the deterministic test hook.
                page=browser.new_page(viewport={'width':700,'height':780})
                page.goto(offline)
                page.wait_for_function("document.getElementById('distance').textContent!=='0.0 m'")
                page.locator('#pause').click()
                page.wait_for_function("document.getElementById('state').textContent==='일시 정지'")
                assert not page.evaluate('!!window.__WALKER_QA__')
                page.close()
                print('PASS offline production animation and pause')
                (OUT / 'checks.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
                browser.close()
        finally:
            server.shutdown()


if __name__=='__main__':
    main()
