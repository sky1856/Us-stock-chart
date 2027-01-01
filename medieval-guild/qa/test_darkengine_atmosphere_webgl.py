"""Run with Playwright/Chromium. Only local game assets may be requested."""
import base64
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = Path.cwd() / 'gfx-evidence'
DEMO = ROOT / 'preview/darkengine-atmosphere.html'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if args[1] != '200':
            print(fmt % args)


def standalone():
    """Bundle only the two local ES modules, preserving their license headers."""
    source = DEMO.read_text('utf-8')
    for rel in ('../vendor/three/three.module.min.js', '../src/shared/darkengine_atmosphere_v1.js'):
        assert source.count(rel) == 1
        data = base64.b64encode((DEMO.parent / rel).read_bytes()).decode('ascii')
        source = source.replace(rel, 'data:text/javascript;base64,' + data)
    path = OUT / 'DarkEngine_Atmosphere.html'
    path.write_text(source, encoding='utf-8')
    return path.as_uri()


def tab(browser, url, width, height, before_load=None):
    page = browser.new_page(viewport={'width': width, 'height': height},
                            device_scale_factor=1, reduced_motion='reduce')
    page.set_default_timeout(90000)
    errors = []

    def log(msg):
        if msg.type == 'error' or 'WebGL: INVALID' in msg.text:
            # Arden's optional web font is deliberately offline.
            if msg.location.get('url', '').startswith('https://fonts.'):
                return
            errors.append(msg.text[:1800])
            print('Console:', msg.text[:1800])

    page.on('pageerror', lambda error: (errors.append(str(error)[:800]), print('Page:', str(error)[:800])))
    page.on('console', log)
    page.route('https://**/*', lambda route: route.fulfill(content_type='text/css', body=''))
    if before_load:
        before_load(page)
    page.goto(url, wait_until='load')
    return page, errors


# Read pixels synchronously in the same turn as the draw. No preserveDrawingBuffer.
SAMPLE = """() => {
    const {frame,renderer} = window.__ATMOSPHERE_TEST__;
    frame(0);
    const gl=renderer.getContext(), w=gl.drawingBufferWidth, h=gl.drawingBufferHeight;
    const pix=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pix);
    let sum=0, sq=0, count=0, signature=0;
    for(let y=Math.floor(h*0.76);y<h;y+=3) for(let x=0;x<w;x+=3){
        const i=(y*w+x)*4, v=(pix[i]+2*pix[i+1]+pix[i+2])/4;
        sum+=v; sq+=v*v; count++;
        signature=(Math.imul(signature,31)+pix[i]+pix[i+2]*256)|0;
    }
    return {mean:sum/count, sigma:Math.sqrt(Math.max(0,sq/count-(sum/count)**2)),
        signature, error:gl.getError(), width:w, height:h};
}"""


def sample(page):
    s = page.evaluate(SAMPLE)
    assert s['error'] == 0 and s['sigma'] > 1 and 3 < s['mean'] < 253, s
    return s


def lake(browser, base):
    page, errors = tab(browser, base + '/preview/darkengine-atmosphere.html?qa=1', 1280, 720)
    page.wait_for_function('!!window.__ATMOSPHERE_TEST__')
    # Every host instance is scaled by its supplied physical dimensions.
    # A non-unit cylinder can otherwise stretch through the entire skyline.
    bounds = page.evaluate("""() => {
        const {scene} = window.__ATMOSPHERE_TEST__;
        return scene.children.filter(o=>o.isInstancedMesh).map(o=>{
            o.computeBoundingBox();
            return [o.geometry.type, o.boundingBox.min.y, o.boundingBox.max.y];
        });
    }""")
    assert bounds and all(-10 < y0 < y1 < 25 for _, y0, y1 in bounds), bounds
    frames = {}
    for preset in ('clear', 'sunset', 'moonlit'):
        page.locator('[data-preset="' + preset + '"]').click()
        frames[preset] = sample(page)
        assert page.locator('[data-preset][aria-pressed=true]').evaluate(
            "el=>getComputedStyle(el).backgroundColor==='rgb(246, 232, 201)'")
        page.screenshot(path=OUT / ('lake-' + preset + '.png'))
    assert len({f['signature'] for f in frames.values()}) == 3, frames
    assert frames['clear']['mean'] > frames['moonlit']['mean'] + 15, frames
    page.locator('[data-preset="clear"]').click()
    page.mouse.move(600, 350)
    page.mouse.down()
    page.mouse.move(644, 368)
    page.mouse.up()
    assert sample(page)['signature'] != frames['clear']['signature']
    page.mouse.dblclick(644, 368)
    assert sample(page)['signature'] == frames['clear']['signature']
    page.locator('#clouds').fill('0')
    dry = sample(page)
    page.locator('#clouds').fill('100')
    assert dry['signature'] != sample(page)['signature']
    page.locator('#pause').click()
    assert page.evaluate("""() => {
        const {frame,atmo} = window.__ATMOSPHERE_TEST__;
        frame(80);
        return atmo.group.children[0].material.uniforms.uWind.value.x > 0;
    }""")
    page.locator('#pause').click()
    metrics = page.evaluate("""() => {
        const {renderer,scene,camera,atmo,frame,uniforms} = window.__ATMOSPHERE_TEST__;
        const records=[];
        for (const tier of ['high','mobile','high','mobile','high']) {
            atmo.setTier(tier);
            frame(120);
            const hidden=scene.children.filter(c=>c!==atmo.group && c.visible);
            for(const c of hidden)c.visible=false;
            renderer.render(scene,camera);
            const {calls,triangles}=renderer.info.render;
            const {textures,geometries}=renderer.info.memory;
            records.push({tier,calls,triangles,textures,geometries,
                bound: uniforms.uSunDir.value===atmo.group.children[0].material.uniforms.uSunDir.value});
            for(const c of hidden)c.visible=true;
        }
        atmo.dispose();
        renderer.render(scene,camera);
        return {records,after:{...renderer.info.memory}, error:renderer.getContext().getError()};
    }""")
    stats = metrics['records']
    for f in stats:
        assert f['calls'] == 2 and f['bound'], f
        assert f['triangles'] == {'high': 17409, 'mobile': 3937}[f['tier']], f
    assert stats[0] == stats[2] == stats[4] and stats[1] == stats[3], stats
    assert metrics['after']['textures'] == stats[-1]['textures'] - 1, metrics
    assert metrics['after']['geometries'] == stats[-1]['geometries'] - 2, metrics
    assert not errors and metrics['error'] == 0, (errors, metrics)
    page.close()
    print('PASS lake, pixels, tier cycling and disposal', stats[0], stats[1])
    return {'frames': frames, 'memory': metrics}


def portrait(browser):
    page, errors = tab(browser, standalone(), 390, 844)
    page.wait_for_selector('[data-tier="mobile"][aria-pressed=true]')
    page.locator('[data-preset="sunset"]').click()
    page.wait_for_function("document.querySelector('#label').textContent==='황혼의 물결'")
    page.wait_for_timeout(350)
    page.screenshot(path=OUT / 'lake-mobile.png')
    assert page.evaluate("""() => Array.from(document.querySelectorAll('button,input')).every(el=>{
        const r=el.getBoundingClientRect();
        return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.width>0;
    })""")
    page.locator('[data-tier="high"]').click()
    page.wait_for_selector('[data-tier="high"][aria-pressed=true]')
    page.locator('[data-tier="mobile"]').click()
    page.wait_for_selector('[data-tier="mobile"][aria-pressed=true]')
    assert not errors, errors
    page.close()
    print('PASS offline standalone, 390x844 controls')


def arden(browser, base):
    url = base + '/act2_arden.html?preview=1&manual=1&clean=1&cam=gate&atmosphere=mobile'
    page, errors = tab(browser, url, 960, 540)
    page.wait_for_function('window.__ARDEN__?.ready', timeout=150000)
    page.wait_for_selector('#boot', state='hidden')
    state = page.evaluate("""() => {
        const scene=__ARDEN_SCENE__, world=__ARDEN_WORLD__;
        const a=scene.getObjectByName('DarkEngine.Sky')?.material.uniforms, w=world.waterUniforms;
        return {stats:__ARDEN_INFO__().atmosphere, assets:world.status.assets,
            error:__ARDEN__.atmosphereError, errors:__ARDEN__.errors,
            original:['ArdenOuterSkyDome','ArdenOuterDistantRidge'].map(n=>scene.getObjectByName(n).visible),
            linked:!!a && w.uSunDir.value===a.uSunDir.value && w.uSunColor.value===a.uLight.value &&
                w.uSkyHorizon.value===a.uHorizon.value && w.uSkyZenith.value===a.uZenith.value};
    }""")
    print('Arden', state)
    assert not state.get('error') and not state['errors'] and state['linked'], state
    assert state['stats']['tier'] == 'mobile' and state['original'] == [False, False], state
    for key in ('glb', 'b30', 'b31', 'b36'):
        group = state['assets'][key]
        assert group['loaded'] > 0 and group['failed'] == 0, group
    page.evaluate("""() => {
        __ARDEN_SIM__(2,0.033);
        __ARDEN_SNAP_CAM__([10,14,36],0.28,0.075,102,49);
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    }""")
    assert page.evaluate('!!__ARDEN_INFO__().atmosphere')
    page.screenshot(path=OUT / 'arden-upgrade.png')
    result = page.evaluate("""() => {
        const s=__ARDEN_SCENE__, r=__ARDEN_RENDERER__, cam=__ARDEN_CAMERA__;
        const w=__ARDEN_WORLD__.waterUniforms, linked=w.uSunDir.value;
        function draw(){
            r.shadowMap.needsUpdate=false;
            r.render(s,cam);
            const {calls,triangles}=r.info.render;
            return {calls,triangles,error:r.getContext().getError()};
        }
        const upgrade=draw();
        window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));
        const original=draw();
        return {upgrade,original,detached:!s.getObjectByName('DarkEngine.Atmosphere') &&
            !__ARDEN_INFO__().atmosphere && linked!==w.uSunDir.value &&
            ['ArdenOuterSkyDome','ArdenOuterDistantRidge'].every(n=>s.getObjectByName(n).visible)};
    }""")
    page.screenshot(path=OUT / 'arden-original.png')
    assert result['detached'] and not errors, (result, errors)
    assert result['upgrade']['calls'] == result['original']['calls'], result
    assert result['upgrade']['error'] == result['original']['error'] == 0, result
    assert (OUT / 'arden-original.png').read_bytes() != (OUT / 'arden-upgrade.png').read_bytes()
    page.close()
    print('PASS Arden water, geometry, restore and paired camera', result)
    return {'state': state, 'draws': result}


def check_default_and_fallback(browser, base):
    # An unavailable optional module must not stop the original game.
    for option in ('', '&atmosphere=high'):
        requests = []

        def intercept(route):
            requests.append(route.request.url)
            route.fulfill(content_type='text/javascript',
                          body="throw new Error('atmosphere unavailable in test');")

        url = base + '/act2_arden.html?preview=1&manual=1&clean=1' + option
        page, errors = tab(browser, url, 640, 360, lambda p: p.route(
            '**/darkengine_atmosphere_v1.js*', intercept))
        page.wait_for_function('window.__ARDEN__?.ready', timeout=150000)
        check = page.evaluate("""() => ({
            restored: !__ARDEN_INFO__().atmosphere && !__ARDEN_SCENE__.getObjectByName('DarkEngine.Atmosphere') &&
                ['ArdenOuterSkyDome','ArdenOuterDistantRidge'].every(n=>__ARDEN_SCENE__.getObjectByName(n).visible),
            failure: __ARDEN__.atmosphereError || '', errors:__ARDEN__.errors
        })""")
        assert len(requests) == int(bool(option)), (requests, option)
        assert check['restored'] and not check['errors'] and not errors, (check, errors)
        assert check['failure'] == ('atmosphere unavailable in test' if option else ''), check
        page.close()
    print('PASS Arden default bypass and injected optional-module failure')


def main():
    OUT.mkdir(exist_ok=True)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(ROOT))) as server:
        base = 'http://127.0.0.1:' + str(server.server_port)
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader',
                                                  '--enable-unsafe-swiftshader'])
                results = {'chromium': browser.version, 'renderer': 'ANGLE SwiftShader',
                           'lake': lake(browser, base)}
                portrait(browser)
                results['arden'] = arden(browser, base)
                check_default_and_fallback(browser, base)
                results['arden']['defaultAndFallback'] = True
                (OUT / 'checks.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
                browser.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
