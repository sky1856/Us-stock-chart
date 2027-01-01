"""Desktop/mobile WebGL smoke test. Requires playwright and installed Chromium."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "flight-evidence"
OUT.mkdir(exist_ok=True)

@contextmanager
def serve():
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=ROOT))
    worker = Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        yield f"http://127.0.0.1:{server.server_port}/medieval-guild/preview/darkengine-flight-integration-v1.html"
    finally:
        server.shutdown()
        server.server_close()
        worker.join()

with serve() as url, sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    page = browser.new_page(viewport={"width": 1280, "height": 850})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.wait_for_function("Number(document.querySelector('#scene').dataset.frames)>3")
    assert int(page.locator("#scene").get_attribute("data-triangles")) > 100
    page.screenshot(path=OUT / "desktop.png")
    page.select_option("#budget", "100")
    assert "85 kg" in page.locator("#route").inner_text()
    page.select_option("#budget", "40")
    assert "예산 내 항로 없음" in page.locator("#route").inner_text()
    page.click("#camera")
    page.wait_for_function("document.querySelector('#telemetry').dataset.camera==='cockpit'")
    page.click("#camera")
    page.wait_for_function("document.querySelector('#telemetry').dataset.camera==='chase'")
    page.click("#auto")
    page.click("#door")
    page.wait_for_function("document.querySelector('#telemetry').dataset.door==='true'", timeout=20000)
    page.wait_for_function("document.querySelector('#telemetry').dataset.docking==='docked'", timeout=120000)
    print("Desktop:", page.locator("#telemetry").inner_text(), flush=True)
    page.screenshot(path=OUT / "docked.png")
    page.set_viewport_size({"width": 390, "height": 844})
    page.click("#reset")
    page.wait_for_function("document.querySelector('#telemetry').dataset.docking==='approaching'")
    assert page.evaluate("document.documentElement.scrollWidth<=window.innerWidth")
    page.screenshot(path=OUT / "mobile.png")
    assert not errors, errors
    print("PASS: WebGL, route, cockpit, door, docking, reset, mobile layout", flush=True)
    browser.close()
