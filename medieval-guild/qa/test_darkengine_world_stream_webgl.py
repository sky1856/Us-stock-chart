"""Assemble the offline build from pinned inputs and exercise the actual WebGL app."""
import base64
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IN = Path(os.environ.get('WORLD_DEPS', 'inputs'))
OUT = Path.cwd() / 'world-evidence'


def bundle():
    def dep(name, path):
        return (IN / name / 'medieval-guild' / path).read_text('utf-8')

    def js(text):
        return 'data:text/javascript;base64,' + base64.b64encode(text.encode()).decode()

    sample = json.loads(dep('stellar', 'preview/arca-stellar-world.json'))
    rig = dep('walker', 'src/shared/darkengine_walker_rig_v1.js')
    imports = {
        'three': js((ROOT / 'vendor/three/three.module.min.js').read_text('utf-8')),
        'de-stream': js(dep('stream', 'src/dungeon/astra_stream_coordination_v1.mjs')),
        'de-sky': js(dep('atmosphere', 'src/shared/darkengine_atmosphere_v1.js')),
        'de-world': js(dep('stellar', 'src/shared/darkengine_stellar_world_v1.js')),
        'de-data': js('export default ' + json.dumps(sample) + ';'),
        'de-drive': js(dep('walker', 'src/shared/darkengine_walker_v1.js')),
        'de-rig': js(rig.replace('./darkengine_walker_v1.js', 'de-drive')),
        'de-surface': js((ROOT / 'src/shared/darkengine_surface_v1.js').read_text('utf-8')),
        'de-tiles': js(dep('terrain', 'src/dungeon/astra_terrain_lod_edge_plan_v1.mjs')),
        'de-lod': js(dep('lod', 'src/dungeon/darkchoco_world_lod_v47.js')),
        'de-router': js((ROOT / 'src/shared/darkengine_world_stream_v1.js').read_text('utf-8')),
        'de-scenes': js((ROOT / 'preview/darkengine-world-scenes.js').read_text('utf-8'))
    }
    template = (ROOT / 'preview/darkengine-world-stream.html').read_text('utf-8')
    assert template.count('<!--IMPORTS-->') == 1
    html = template.replace('<!--IMPORTS-->',
                            '<script type="importmap">' + json.dumps({'imports': imports}) + '</script>')
    OUT.mkdir(exist_ok=True)
    file = OUT / 'DarkEngine_World_Stream.html'
    file.write_text(html, encoding='utf-8')
    return file.as_uri()


def exercise(browser, url, mobile):
    name = 'mobile' if mobile else 'desktop'
    size = {'width':390,'height':844} if mobile else {'width':1440,'height':900}
    page = browser.new_page(viewport=size, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    page.set_default_timeout(35000)
    errors, remote = [], []

    def log(msg):
        if msg.type == 'error' or 'INVALID_' in msg.text:
            errors.append(msg.text[:800])
            print('WebGL error', errors[-1])

    def error(exc):
        print('Page error', str(exc)[:800])
        errors.append(str(exc)[:800])

    page.on('console', log)
    page.on('pageerror', error)
    page.on('request', lambda req: remote.append(req.url[:80]) if req.url.startswith('http') else None)
    page.goto(url + '?qa=1')
    page.wait_for_function('!!window.__DE_WORLD__')
    click = lambda sel: page.locator(sel).tap() if mobile else page.locator(sel).click()
    evaluate = lambda code: page.evaluate('()=>{const q=window.__DE_WORLD__,n=q.nav;' + code + '}')

    def wait(layer=None):
        page.wait_for_function('!window.__DE_WORLD__.nav.target')
        assert not errors, errors
        if layer is not None:
            assert evaluate('return n.state?.layer') == layer, page.locator('body').inner_text()[:600]

    def move(layer):
        click('nav [data-layer="'+layer+'"]')
        wait(layer)

    def shot(key):
        page.screenshot(path=OUT/(name+'-'+key+'.png'))

    def inspect(key=None):
        data = evaluate("""
            q.draw();
            const r=q.renderer,gl=r.getContext(), pixels=new Uint8Array(128*128*4);
            gl.readPixels(Math.floor(gl.drawingBufferWidth/2)-64,Math.floor(gl.drawingBufferHeight/2)-64,
                128,128,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            let lo=255,hi=0;
            for(let j=0;j<pixels.length;j+=4){
                lo=Math.min(lo,pixels[j]);hi=Math.max(hi,pixels[j]);
            }
            return {layer:n.state.layer,calls:r.info.render.calls,triangles:r.info.render.triangles,
                peak:hi-lo,err:gl.getError(),mem:{...r.info.memory},queue:n.stats,
                power:n.current.drive?.status.power,position:n.state.position,terrain:n.current.terrain?.stats};
        """)
        if key:
            shot(key)
        assert not errors and data['err'] == 0 and data['calls'] > 0 and data['triangles'] > 0, data
        assert data['queue']['releaseErrors'] == 0, data
        assert data['peak'] > 13 or data['layer']=='cluster', data
        return data

    wait('planet')
    initial=inspect('planet')
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert page.locator('#title').inner_text()=='황금정원'
    click('#closer')
    before=evaluate('return n.save()')
    assert before['cameras']['planet'][2]<1
    click('#save')
    click('#home')
    click('#back')
    wait('cluster')
    chart=inspect('cluster')
    assert page.locator('.pin').count()==7
    click('.pin.hot')
    wait('planet')
    assert evaluate('return n.save()')=={**before,'cameras':{k:[0,0,1] for k in before['cameras']}}
    click('#recall')
    wait('planet')
    assert evaluate('return n.save()')==before
    click('#home')
    click('.pin.hot')
    wait('city')
    city=inspect('city')
    profile=city['terrain']
    assert profile['wards']==14 and profile['buildings']>1000
    assert 0<profile['visible']<profile['buildings'] and sum(profile['levels'])==profile['visible']
    assert 0<profile['triangles']<profile['reference']
    # A fixed view must not rewrite the tile index buffer or instance transforms.
    assert inspect()['terrain']==profile
    def eye():
        return evaluate('q.draw();return n.current.camera.position.toArray()')

    camera=evaluate('return n.save().cameras.city')
    street_eye=eye()
    click('#survey')
    survey=inspect('relief')
    assert page.locator('#survey').get_attribute('aria-pressed')=='true'
    assert '20 m' in page.locator('#status').text_content()
    assert survey['terrain']['gridUpdates']>profile['gridUpdates']
    assert survey['terrain']['cityUpdates']>profile['cityUpdates']
    assert eye()!=street_eye
    click('#closer')
    survey_eye=eye()
    click('#save')
    assert evaluate('return n.state.cameras.city') == camera
    click('#about')
    assert '표시 대상 건물' in page.locator('#details').inner_text()
    original='mobile' if mobile else 'high'
    page.locator('#quality').select_option('high' if mobile else 'mobile')
    wait('city')
    assert page.locator('#survey').get_attribute('aria-pressed')=='true'
    assert eye()==survey_eye
    click('#survey')
    assert eye()==street_eye
    other=inspect()
    assert [other['terrain'][k] for k in ['buildings','wards','seed']]==[profile[k] for k in ['buildings','wards','seed']]
    click('#about')
    page.locator('#quality').select_option(original)
    wait('city')
    click('#recall')
    wait('city')
    assert page.locator('#survey').get_attribute('aria-pressed')=='true'
    assert eye()==survey_eye
    for day in ['360','0']:
        page.locator('#date').select_option(day)
        wait('city')
        assert evaluate('return n.state.day')==int(day)
        assert page.locator('#survey').get_attribute('aria-pressed')=='true'
        assert eye()==survey_eye
    click('#survey')
    assert eye()==street_eye
    print('PASS',name,'contours, camera return, quality, date changes and survey bookmark')
    click('#survey')
    click('#next')
    wait('ground')
    ground=inspect('ground')
    assert evaluate('return n.state.cameras.city')==camera
    assert ground['power']==.96
    assert ground['terrain']['buildings']==profile['buildings']
    assert ground['terrain']['visible']<ground['terrain']['buildings']
    print('DETAIL',name,'city',city['triangles'],'ground',ground['triangles'],'city breakdown',profile)
    # Last known fixed-camera reference was a5670b1c, before dynamic city LOD.
    assert city['triangles']<(146099 if mobile else 200447)
    assert ground['triangles']<(156701 if mobile else 211049)
    click('#move')
    evaluate('for(let i=0;i<12;i++)q.draw(.1);')
    click('#move')
    evaluate('for(let i=0;i<24;i++)q.draw(.1);')
    spot=evaluate('return n.state.position')
    assert spot[2]>1,spot
    click('#save')
    click('#next')
    wait('hangar')
    hangar=inspect('hangar')
    assert evaluate('return n.state.position')==spot
    click('#back')
    wait('ground')
    assert evaluate('return n.state.position')==spot
    page.locator('#date').select_option('360')
    wait('ground')
    assert inspect()['power']==0
    assert page.locator('#move').is_disabled()
    page.locator('#site').select_option('iris')
    wait('planet')
    assert '새벽 공화국' in page.locator('#desc').text_content()
    assert evaluate('return n.state.position')==[0,0,0]
    click('#recall')
    wait('ground')
    assert evaluate('return n.state.position')==spot
    assert inspect()['power']==.96

    # Exercise the real renderer, cleanup callbacks and an aborted planet bake.
    check = page.evaluate("""async()=>{
        const q=window.__DE_WORLD__,n=q.nav, old=n.current;
        const go=q.travel({layer:'planet'});
        document.getElementById('cancel').click();
        if(await go || n.current!==old)return false;
        const one=q.travel({layer:'planet'}),two=q.travel({layer:'city'}),three=q.travel({layer:'hangar'});
        return !(await one)&&!(await two)&&(await three)&&n.state.layer==='hangar';
    }""")
    assert check
    page.wait_for_function('window.__DE_WORLD__.nav.stats.pending===0')
    warm=inspect()
    for _ in range(2):
        for layer in ['cluster','planet','city','ground','hangar']:
            move(layer)
        returned=inspect()
        assert returned['mem']==warm['mem'],(warm,returned)
        assert returned['position']==spot

    click('#about')
    new_quality='high' if mobile else 'mobile'
    page.locator('#quality').select_option(new_quality)
    wait('hangar')
    assert evaluate('return n.state.quality')==new_quality
    assert not remote and not errors, (remote,errors)
    disposed=evaluate("""q.dispose();q.dispose();return {info:{...q.renderer.info.memory},stats:n.stats};""")
    assert disposed['info']=={'textures':0,'geometries':0} and disposed['stats']['closed'],disposed
    assert not remote and not errors
    page.close()
    print('PASS',name,'5 scenes, touch/click, saves, time, pilot, cancellation, returns, quality, cleanup', warm['mem'])
    return {'viewport':size,'visits':[chart,initial,city,ground,hangar],'position':spot,
            'stable':warm['mem'],'survey':survey,'otherQuality':other,'disposed':disposed,'network':remote,'errors':errors}


def main():
    url=bundle()
    if '--build' in sys.argv:
        print(url)
        return
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        reports={'browser':browser.version,'backend':'SwiftShader'}
        for mobile in [False, True]:
            reports['mobile' if mobile else 'desktop']=exercise(browser,url,mobile)
        page=browser.new_page(viewport={'width':1000,'height':780})
        page.goto(url)
        page.wait_for_function("!document.getElementById('save').disabled && document.getElementById('loading').hidden")
        assert not page.evaluate('!!window.__DE_WORLD__')
        page.locator('nav [data-layer="ground"]').click()
        page.locator('#move').click()
        page.wait_for_function("parseFloat(document.getElementById('status').textContent)>0.5")
        page.locator('#save').click()
        page.reload()
        page.locator('#recall').click()
        page.wait_for_function("document.getElementById('app').dataset.layer==='ground'")
        assert page.evaluate("parseFloat(document.getElementById('status').textContent)>0")
        print('PASS production animation, reload and saved position')
        (OUT/'checks.json').write_text(json.dumps(reports,indent=2),'utf-8')
        browser.close()


if __name__=='__main__':
    main()
