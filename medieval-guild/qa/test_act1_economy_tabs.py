"""Run with Python + Playwright. Serve only the two modules on loopback."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(b"<!doctype html><title>Act1 storage QA</title>")
        elif self.path in ("/act1_economy_storage.js", "/save_and_respawn.js"):
            super().do_GET()
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


def open_tab(context, url):
    page = context.new_page()
    page.goto(url)
    page.evaluate("""async () => {
      const m = await import('/act1_economy_storage.js');
      window.store = m.act1Storage;
      window.k = m.ECONOMY_KEYS;
      window.events = [];
      addEventListener('storage', e => events.push(e.key));
      window.trade = value => store.transact([k.character, k.stash], () => {
        store.setItem(k.character, value);
        store.setItem(k.stash, value);
        return {ok:true};
      });
      store.getItem(k.character);
    }""")
    return page


def check(browser, url):
    # Simulate a legacy browser with storage notifications still queued.
    with browser.new_context() as context:
        context.add_init_script("""Object.defineProperty(navigator, 'locks', {value: undefined});
          addEventListener('storage', event => event.stopImmediatePropagation(), true);""")
        first = open_tab(context, url)
        assert first.evaluate("trade('start').ok")
        old = open_tab(context, url)
        assert old.evaluate("!navigator.locks && store.recover()")
        assert first.evaluate("trade('committed').ok")
        assert old.evaluate("trade('stale').reason") == "recovery_required"
        assert old.evaluate("events.length === 0")
        assert old.locator("#act1-save-blocked").is_visible()
        assert first.evaluate("[store.getItem(k.character),store.getItem(k.stash)]") == ["committed"] * 2
        print("no-locks delayed notification PASS")

    for action in ("trade", "clear", "autosave", "reset"):
        with browser.new_context() as context:
            first = open_tab(context, url)
            assert first.evaluate("trade('start').ok")
            old = open_tab(context, url)
            first.evaluate("""() => {
              localStorage.setItem('settings', 'music');
              sessionStorage.setItem(k.character, 'unrelated');
            }""")
            old.wait_for_function("events.includes('settings')", timeout=3000)
            assert first.evaluate("store.recover()")
            assert old.evaluate("!!navigator.locks && !store.recover()")
            assert old.locator("#act1-save-blocked").is_visible()
            assert old.evaluate("trade('early').reason") == "recovery_required"
            if action == "clear":
                first.evaluate("localStorage.clear()")
                old.wait_for_function("events.includes(null)", timeout=3000)
            else:
                assert first.evaluate("trade('new').ok")
                old.wait_for_function("events.includes(k.stash)", timeout=3000)
            if action == "autosave":
                assert old.evaluate("""() => {
                  try { store.setItem(k.character,'stale'); return false; }
                  catch (e) { return /reload required/.test(e.message); }
                }""")
            elif action == "reset":
                assert old.evaluate("""async () =>
                  (await import('/act1_economy_storage.js')).resetAct1Journey().reason
                """) == "recovery_required"
            else:
                assert old.evaluate("trade('stale').reason") == "recovery_required", action
            assert not old.evaluate("store.recover()")
            expected = None if action == "clear" else "new"
            assert first.evaluate("[store.getItem(k.character),store.getItem(k.stash)]") == [expected]*2
            first.close()
            assert not old.evaluate("store.recover()")
            old.close()
            assert open_tab(context, url).evaluate("trade('fresh').ok")
            print(action, "PASS")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1] / "src" / "act1"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                binary = which("chromium") if not Path(pw.chromium.executable_path).exists() else None
                with pw.chromium.launch(executable_path=binary) as browser:
                    check(browser, f"http://127.0.0.1:{server.server_port}/")
        finally:
            server.shutdown()
