"""Independent browser smoke, requires Playwright Chromium."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "arca-evidence"
OUT.mkdir(exist_ok=True)

@contextmanager
def serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=ROOT))
    t = Thread(target=server.serve_forever, daemon=True)
    t.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/medieval-guild/preview/darkengine-arca-world-integration-v1.html"
    finally:
        server.shutdown()
        server.server_close()
        t.join()

with serve() as url, sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page = b.new_page(viewport={"width":1280,"height":850})
    errors = []
    page.on("pageerror", lambda e:errors.append(str(e)))
    page.goto(url)
    page.wait_for_function("Number(document.querySelector('#status').dataset.frames)>3")
    for layer in ("planet","city","ground"):
        page.click(f'[data-layer="{layer}"]')
        page.wait_for_function("(layer)=>document.querySelector('#status').dataset.layer===layer",arg=layer)
    page.click("#save")
    page.keyboard.down("ArrowRight")
    page.wait_for_function("Number(document.querySelector('#status').dataset.x)>1")
    page.keyboard.up("ArrowRight")
    page.click("#restore")
    page.wait_for_function("Number(document.querySelector('#status').dataset.x)===0")
    page.screenshot(path=OUT/"ground.png")
    page.click('[data-layer="hangar"]')
    page.wait_for_function("document.querySelector('#status').dataset.layer==='hangar'")
    page.select_option("#pilot","1")
    page.click("#board")
    page.wait_for_function("document.querySelector('#status').dataset.pilot==='aboard'")
    page.wait_for_timeout(400)
    page.screenshot(path=OUT/"cockpit.png")
    page.click("#board")
    page.wait_for_function("document.querySelector('#status').dataset.pilot==='outside'")
    page.set_viewport_size({"width":390,"height":844})
    page.select_option("#quality","low")
    page.wait_for_timeout(300)
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.screenshot(path=OUT/"mobile.png")
    assert not errors, errors
    print("PASS: staged world, movement, save/restore, two-scale boarding, WebGL and mobile layout",flush=True)
    b.close()
