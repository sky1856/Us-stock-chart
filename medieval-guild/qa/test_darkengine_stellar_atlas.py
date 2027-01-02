"""Browser regression checks and offline build of the independent stellar atlas."""
import base64
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ATLAS = ROOT / 'preview/darkengine-stellar-atlas.html'
WORLD = ROOT / 'preview/arca-stellar-world.json'
ENGINE = ROOT / 'src/shared/darkengine_stellar_world_v1.js'
OUT = Path.cwd() / 'gfx-evidence'


def bundle():
    OUT.mkdir(exist_ok=True)
    html = ATLAS.read_text('utf-8')
    module = base64.b64encode(ENGINE.read_bytes()).decode('ascii')
    literal = json.dumps(json.loads(WORLD.read_text('utf-8')), ensure_ascii=False).replace('<', r'\u003c')
    html = html.replace('../src/shared/darkengine_stellar_world_v1.js', 'data:text/javascript;base64,' + module)
    html = html.replace("await (await fetch('./arca-stellar-world.json')).json()", literal)
    assert "fetch(" not in html and 'data:text/javascript;base64,' in html
    path = OUT / 'DarkEngine_Stellar_Atlas.html'
    path.write_text(html, encoding='utf-8')
    return path.as_uri()


def check(browser, url, mobile):
    errors, requests = [], []
    w, h = (390, 844) if mobile else (1440, 900)
    page = browser.new_page(viewport={'width': w, 'height': h}, has_touch=mobile, is_mobile=mobile,
                            device_scale_factor=1)
    page.on('pageerror', lambda e: (errors.append(str(e)), print('Error:', str(e))))
    page.on('request', lambda r: requests.append(r.url) if r.url.startswith('http') else None)
    page.set_default_timeout(12000)
    page.goto(url)
    page.wait_for_selector('#targets button')
    title = 'mobile' if mobile else 'desktop'
    page.screenshot(path=OUT / (title + '.png'), full_page=True)
    text = lambda sel: page.locator('#' + sel).text_content()
    click = lambda sel: page.locator('#' + sel).click()
    select = lambda sel, val: page.locator('#' + sel).select_option(val)
    assert page.locator('.star').count() == 7 and text('duration') == '9일'
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert page.evaluate("""() => {
        const stars=[...document.querySelectorAll('.star')];
        return stars.every(el=>{
            const b=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
        });
    }""")
    click('next')
    assert text('duration') == '15일'
    click('rigTab')
    assert text('power') == '643' and '1,485' in text('rigStats')
    click('next')
    assert '가동 불가' == text('ready') and text('power') == '0'
    assert '미배정' in text('rigStats') and '365일' == text('duration')
    page.screenshot(path=OUT / (title+'-conflict.png'), full_page=True)
    click('prev')
    assert text('power') == '643'
    select('event', '1080')
    assert text('power') == '1,000'
    select('rig', 'silver')
    assert text('ready') == '가동 불가'
    click('routesTab')
    select('event', '0')
    click('arrive')
    assert text('date') == '1년 10일'
    page.locator('#when').fill('0')
    assert text('date') == '1년 1일'
    page.locator('[data-id=vesper]').click()
    assert text('duration') == '0일'
    click('orbit')
    assert page.locator('.star').count() == 4
    page.locator('[data-id=planet2]').click()
    assert '1192일' in text('location')
    page.screenshot(path=OUT / (title+'-orbit.png'), full_page=True)
    def point():
        return page.locator('[data-id=planet2]').evaluate('el=>el.style.left')
    before = point()
    page.locator('#when').fill('91')
    assert point() != before
    page.locator('#when').fill('0')
    assert point() == before
    click('cluster')
    select('to', 'dawn')
    click('flip')
    assert page.locator('#from').input_value() == 'dawn'
    click('flip')
    if not mobile:
        pad = page.locator('#targets').bounding_box()
        x, y = pad['x']+pad['width']*.24, pad['y']+pad['height']*.27
        first = page.locator('[data-id=rill]').evaluate('el=>el.style.left')
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+126,y+28,steps=4)
        page.mouse.up()
        assert page.locator('[data-id=rill]').evaluate('el=>el.style.left') != first
        click('reset')
        assert page.locator('[data-id=rill]').evaluate('el=>el.style.left') == first
    with page.expect_download() as download:
        click('save')
    raw = json.loads(Path(download.value.path()).read_text('utf-8'))
    assert raw == json.loads(WORLD.read_text('utf-8'))

    def load(data):
        page.locator('#file').set_input_files({'name': 'example.json', 'mimeType':'application/json',
                                              'buffer':json.dumps(data).encode()})
    bad = {**raw, 'lanes':[{'id':'x'}]}
    load(bad)
    page.wait_for_function("document.getElementById('notice').textContent.includes('실패')")
    assert text('world') == raw['name'] and text('duration') == '9일'
    imported = {**raw, 'name':'<img src=invalid>','people':[], 'rigs':[], 'systems':raw['systems'][:1],
                'lanes':[], 'events':[], 'planets':[]}
    load(imported)
    page.wait_for_function("document.getElementById('world').textContent.includes('<img')")
    assert page.locator('#world img').count() == 0
    click('rigTab')
    assert text('ready') == '미등록'
    load(raw)
    page.wait_for_function("document.getElementById('world').textContent==='아르카 성단'")
    # Create a connected system, add an event, round-trip the result and undo.
    fill = lambda sel, value: page.locator('#' + sel).fill(str(value))
    click('edit')
    fill('newName', '시연항')
    fill('firstPlanet', '정원')
    page.screenshot(path=OUT / (title+'-editor.png'), full_page=True)
    click('apply')
    assert page.locator('.star').count() == 8 and text('duration') == '5일'
    assert text('focus') == '시연항'
    click('edit')
    select('kind', 'passage')
    fill('newTitle', '국경 폐쇄')
    select('newLane', 'lane1')
    fill('newDay', 120)
    click('apply')
    assert '이미' in text('editError') and page.locator('#editor').is_visible()
    fill('newDay', 2)
    click('apply')
    assert text('duration') == '경로 없음'
    with page.expect_download() as modified:
        click('save')
    custom = json.loads(Path(modified.value.path()).read_text('utf-8'))
    assert len(custom['systems']) == 8 and custom['planets'][-1]['name'] == '정원'
    assert custom['events'][1]['day'] == 2
    click('edit')
    click('undo')
    assert text('focus') == '시연항' and text('duration') == '5일'
    click('edit')
    click('undo')
    assert len(page.locator('.star').all()) == 7
    load(custom)
    page.wait_for_function("document.querySelectorAll('.star').length===8")
    select('from', 'dawn')
    select('to', 'system1')
    assert text('duration') == '경로 없음'  # entering the lane would span the closure
    click('edit')
    select('kind', 'crew')
    select('machine', 'silver')
    select('pilot', 'kairos')
    select('partner', 'serena')
    fill('sync', 72)
    click('apply')
    assert page.locator('#newTitle').evaluate('n => n.validity.valueMissing')
    fill('newTitle', '중복 탑승 시도')
    click('apply')
    assert '배정' in text('editError'), text('editError')
    assert page.locator('#editor').is_visible() and text('duration') == '경로 없음'
    click('cancel')
    for kind in ['control', 'treaty', 'hull', 'crew']:
        click('edit')
        select('kind', kind)
        fill('newTitle', '시험')
        fill('newDay', 6)
        page.locator('#newDay').blur()
        if kind == 'hull':
            fill('hp', 55)
        if kind == 'crew':
            select('partner', '-')
        click('apply')
        assert not page.locator('#editor').is_visible(), text('editError')
        if kind == 'hull':
            assert text('power') == '528'
        if kind == 'crew':
            assert text('power') == '0'
        click('edit')
        click('undo')
    # Keep the real file input and its change handler. Resolve reads explicitly
    # so a fast machine exercises the same completion orders without sleeps.
    load(raw)
    page.wait_for_function("document.querySelectorAll('.star').length===7")
    page.evaluate("""()=>{
        const read=File.prototype.text, input=document.getElementById('file');
        const handle=input.onchange, jobs=new Map();
        File.prototype.text=function(){
            if(!this.name.startsWith('slow-'))return read.call(this);
            return new Promise((resolve,reject)=>{
                jobs.set(this.name, {resolve:()=>resolve(read.call(this)),reject});
            });
        };
        input.onchange=e=>{
            const name=input.files[0]?.name;
            const done=handle(e);
            if(jobs.has(name))jobs.get(name).done=done;
            return done;
        };
        window.finishRead=async ([name,ok])=>{
            const job=jobs.get(name);
            if(!job)throw Error('missing read '+name);
            if(ok)job.resolve();
            else job.reject(new Error('delayed read failure'));
            await job.done;
            jobs.delete(name);
            return jobs.size;
        };
    }""")

    def slow(key):
        page.locator('#file').set_input_files({
            'name':'slow-'+key+'.json','mimeType':'application/json',
            'buffer':json.dumps({**raw,'name':key}).encode()})
        assert page.locator('#load').get_attribute('aria-busy') == 'true'
        assert page.locator('#load').is_enabled()

    def finish(key, ok=True, busy=False):
        remaining = page.evaluate('args=>window.finishRead(args)', ['slow-'+key+'.json',ok])
        assert page.locator('#load').get_attribute('aria-busy') == str(busy).lower()
        return remaining

    def undo():
        click('edit')
        assert page.locator('#undo').is_enabled()
        click('undo')

    for ok in [True, False]:
        slow('pending-edit')
        click('edit')
        assert page.locator('#interrupted').is_visible()
        fill('newName','편집 보존')
        click('apply')
        msg = text('notice')
        assert finish('pending-edit',ok) == 0
        assert text('notice') == msg and text('focus') == '편집 보존'
        assert page.locator('.star').count() == 8
        slow('pending-undo')
        undo()
        msg = text('notice')
        assert finish('pending-undo',ok) == 0
        assert text('notice') == msg and text('world') == raw['name']
        assert page.locator('.star').count() == 7

    slow('pending-form')
    click('edit')
    fill('newName','작성 중인 초안')
    assert finish('pending-form') == 0
    assert page.locator('#newName').input_value() == '작성 중인 초안'
    assert text('world') == raw['name']
    click('cancel')
    slow('earlier')
    slow('late-error')
    slow('latest')
    msg = text('notice')
    assert finish('late-error',False,True) == 2
    assert text('notice') == msg
    # Change the view without editing the document. Undo must use this view.
    select('to','rill')
    page.locator('#when').fill('91')
    click('rigTab')
    select('rig','silver')
    assert finish('latest') == 1
    assert text('world') == 'latest'
    assert finish('earlier') == 0 and text('world') == 'latest'
    undo()
    assert text('world') == raw['name']
    assert page.locator('#to').input_value() == 'rill'
    assert page.locator('#when').input_value() == '91'
    assert page.locator('#rig').input_value() == 'silver'
    assert page.locator('#rigTab').get_attribute('aria-pressed') == 'true'
    slow('stale-success')
    slow('active-error')
    assert finish('active-error',False) == 1
    assert '실패' in text('notice')
    assert finish('stale-success') == 0
    assert '실패' in text('notice') and text('world') == raw['name']
    # No rejected read added an undo entry. We are back at the authored world.
    undo()
    assert page.locator('.star').count() == 8
    print('PASS', title, 'delayed read vs edit, draft, undo, superseded files and commit-time view')
    assert not errors, errors
    if mobile:
        assert not requests, requests
    page.close()
    print('PASS', title, 'atlas, orbital selection, dates, routes, rigs, editor, rollback, import and export')
    return {'width': w, 'height': h, 'httpRequests': len(requests), 'errors': errors}


def main():
    offline = bundle()
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = pw.chromium.launch()
                url = 'http://127.0.0.1:' + str(server.server_port) + '/preview/' + ATLAS.name
                result = {'chromium': browser.version, 'desktop': check(browser, url, False),
                          'offline': check(browser, offline, True)}
                (OUT / 'checks.json').write_text(json.dumps(result, indent=2))
                browser.close()
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
