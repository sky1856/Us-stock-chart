"""Run with Python + Playwright. Serve the listed game modules on loopback."""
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
        elif self.path in (
            "/act1_economy_storage.js", "/save_and_respawn.js", "/act1_save_boot.js",
            "/act1_shared_stash.js", "/act1_job_change.js",
        ):
            self.path = "/act1" + self.path
            super().do_GET()
        elif self.path.split("?", 1)[0] in (
            "/gemini/batch12_v1/job_promotion_tree_v1.mjs",
            "/gemini/batch12_v1/skill_catalog_65_v1.mjs",
            "/gemini/batch12_v1/skill_book_rules_v1.mjs",
            "/gemini/batch12_v1/skill_shop_drop_ledger_v1.mjs",
            "/gemini/batch12_v1/shared_stash_ledger_v1.mjs",
        ):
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
      window.marker = m.ECONOMY_JOURNAL_KEY;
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


def check_interrupted_trade(browser, url):
    # Keep an unconfirmed writer alive. A second document must not undo its
    # journal until the writer closes and a new session owns the Web Lock.
    with browser.new_context() as context:
        writer = open_tab(context, url)
        result = writer.evaluate("""() => {
          const keys = Object.values(k);
          keys.forEach(key => store.setItem(key, 'old'));
          const get = Storage.prototype.getItem;
          let lost = false;
          Storage.prototype.getItem = function(key) {
            const value = get.call(this, key);
            if (this === localStorage && key === k.character && value === 'new') lost = true;
            if (lost) throw Error('injected readback loss');
            return value;
          };
          try {
            return store.transact(keys, () => {
              keys.forEach(key => store.setItem(key, 'new'));
              return {ok: true};
            });
          } finally {
            Storage.prototype.getItem = get;
          }
        }""")
        assert result["reason"] == "recovery_required"
        raw_values = "Object.values(k).map(key => localStorage.getItem(key))"
        assert writer.evaluate(raw_values) == ["new"] + ["old"] * 4
        undo = writer.evaluate("localStorage.getItem(marker)")
        assert undo and not writer.evaluate("store.recover()")
        observer = open_tab(context, url)
        assert not observer.evaluate("store.recover()")
        assert observer.evaluate("localStorage.getItem(marker)") == undo
        assert observer.evaluate("Object.values(k).map(key => store.getItem(key))") == ["old"] * 5
        assert observer.evaluate(raw_values) == ["new"] + ["old"] * 4
        writer.close()
        assert not observer.evaluate("store.recover()")
        observer.close()
        fresh = open_tab(context, url)
        assert fresh.evaluate("store.recover()")
        assert fresh.evaluate(raw_values) == ["old"] * 5
        assert fresh.evaluate("localStorage.getItem(marker)") is None
        assert fresh.evaluate("trade('retry').ok")
        print("interrupted writer, blocked peer and fresh recovery PASS")


def check_quota(browser, url):
    with browser.new_context() as context:
        page = open_tab(context, url)
        page.add_script_tag(url=url + "act1_save_boot.js")
        result = page.evaluate("""async () => {
          const {createAct1SaveSystem} = await import('/act1_economy_storage.js');
          const seed = createAct1SaveSystem();
          if (!seed.save({v:1, classId:'warrior', gold:123}).ok) throw Error('seed failed');
          const original = localStorage.getItem(k.character);
          // Exhaust only this temporary browser context's real localStorage.
          let size = 1024 * 1024, fills = 0;
          while (size && fills < 64) {
            try {
              localStorage.setItem('fill-' + fills, 'x'.repeat(size));
              fills++;
            } catch (e) {
              if (e.name !== 'QuotaExceededError') throw e;
              size = Math.floor(size / 2);
            }
          }
          const save = createAct1SaveSystem();
          const messages = [], A1 = {mode:'indoor'};
          const sb = Act1SaveBoot.create({
            A1, S:{classId:'warrior', gold:124, hp:5, mp:1, mats:{}, potions:{}, unlocked:{},
              backpack:[], equipped:{}, quest:[], subQuest:[]},
            wired:()=>({save}), toast:message=>messages.push(message), EQUIP_SLOT_IDS:[],
            WPS:{discovered:{}}, INDOOR_STATE:{}, CHIEF_STATE:{}, WORLD:{INDOOR:{}},
            dogKit:()=>null, player:{x:0,z:0,yaw:0},
          });
          const gold = save.resume().payload.gold;
          const blocked = A1.saveNow();
          A1.saveNow();
          const preserved = localStorage.getItem(k.character) === original && sb.SAVE_UI.count === 0;
          for (let i=0; i<fills; i++) localStorage.removeItem('fill-' + i);
          const retry = A1.saveNow();
          return {gold, blocked:blocked.ok, volatile:blocked.volatile, preserved, warnings:messages.length,
            retry:retry.ok, error:sb.SAVE_UI.error, count:sb.SAVE_UI.count};
        }""")
        assert result == dict(gold=123, blocked=False, volatile=False, preserved=True,
                              warnings=1, retry=True, error=None, count=1), result
        page.close()
        fresh = open_tab(context, url)
        assert fresh.evaluate("JSON.parse(store.getItem(k.character)).payload.gold") == 124
        print("real quota, save warning, retry and reopen PASS")


def check_boot_wait(browser, url):
    with browser.new_context() as context:
        page = open_tab(context, url)
        page.add_script_tag(url=url + "act1_save_boot.js")
        page.evaluate("""() => {
          history.replaceState(null, '', '?mode=new');
          window.Act1World = {}; window.Act1Config = {}; window.THREE = {};
          window.api = {}; window.calls = 0; window.resets = 0; window.bridge = null;
          window.sb = Act1SaveBoot.create({A1:api, wired:()=>bridge, el:()=>null});
          sb.start();
        }""")
        assert page.evaluate("!api._bootError && !sb.SAVE_UI.error")
        page.evaluate("""() => {
          window.bridge = {
            save:{resume(){ calls++; return {canResume:false, reason:'read_failed', shouldReset:false}; }},
            resetAct1Journey(){ resets++; return {ok:true}; }
          };
        }""")
        page.wait_for_function("calls > 0", timeout=3000)
        assert page.evaluate("calls === 1 && resets === 0 && !api._bootError && sb.SAVE_UI.error === 'save_unconfirmed'")
        print("delayed save bridge and refused read preserve journey PASS")


def check_gear_and_stash(browser, url):
    # Each page gets a new WeakMap and new module instances. Only persisted
    # character and stash records can bridge the three pages.
    def game(context):
        page = open_tab(context, url)
        page.add_script_tag(url=url + "act1_save_boot.js")
        page.evaluate("""async () => {
          const m = await import('/act1_economy_storage.js');
          const save = m.createAct1SaveSystem();
          window.axe = {kind:'gear', id:'u_battleaxe', slot:'weapon', name:'도끼', stats:{atk:12}};
          window.state = {classId:'warrior', gold:100, level:3, hp:5, mp:1, maxHp:5, maxMp:1,
            mats:{}, potions:{}, quest:[], subQuest:[], unlocked:{}, backpack:[], equipped:{weapon:null}};
          window.A1 = {S:state, mode:'indoor', toast(){}, updateHud(){}};
          const sb = Act1SaveBoot.create({
            A1, S:state, wired:()=>({save}), EQUIP_SLOT_IDS:['weapon'], GEAR_ITEMS:{},
            CATALOG_BY_ID:{u_battleaxe:axe}, cloneCatalog:()=>structuredClone(axe),
            CFG:{MAX_LEVEL:10}, WPS:{discovered:{}, portals:{}}, INDOOR_STATE:{},
            WORLD:{INDOOR:{}}, CHIEF_STATE:{}, CHIEF_MEET:{}, player:{x:0,z:0,yaw:0},
            dogKit:()=>null, recalcStats(){}, refreshHeirloomItem(){}, makeEmptyEquipped:()=>({weapon:null}),
            attachWeapon(){}, syncHeroEquipment(){}, icoSvg:()=>'', toast(){},
          });
          if (save.resume().canResume && !sb.initSave()) throw Error('gear restore failed');
          await import('/act1_job_change.js');
          window.stash = (await import('/act1_shared_stash.js')).default;
        }""")
        return page

    with browser.new_context() as context:
        first = game(context)
        result = first.evaluate("""() => {
          state.equipped.weapon = {...axe, uid:'axe-1', stats:{atk:27}};
          state.backpack = [{...axe, stats:{atk:42}, opt:[{n:'힘',d:'+8'}]}];
          const key = stash.listCarried('gear')[0].key;
          if (!A1.saveNow().ok) throw Error('initial save');
          const moved = stash.depositBatch([key, key]);
          const row = stash.state().host.items[0];
          return {key, moved:moved.moved, duplicates:moved.duplicates, slot:row.uid, uid:row.snapshot.uid};
        }""")
        assert (result["moved"], result["duplicates"]) == (1, 1)
        assert result["key"] == "g:" + result["uid"]
        first.close()
        second = game(context)
        assert second.evaluate("state.backpack.length === 0 && state.equipped.weapon.uid === 'axe-1'")
        assert second.evaluate("slot => stash.withdrawGear(slot).ok", result["slot"])
        assert not second.evaluate("slot => stash.withdrawGear(slot).ok", result["slot"])
        second.close()
        third = game(context)
        assert third.evaluate("stash.state().host.items.length") == 0
        assert third.evaluate("stash.listCarried('gear').map(v => v.key)") == [result["key"]]
        assert third.evaluate("""[state.equipped.weapon.stats.atk, state.backpack[0].stats.atk,
            state.backpack[0].opt[0].d, state.backpack[0].uid]""") == [27, 42, "+8", result["uid"]]
        print("gear UID and attributes across three documents and stash transfer PASS")

    with browser.new_context() as context:
        first = game(context)
        original = first.evaluate("""() => {
          state.backpack = [{...axe, uid:'safe-axe'}, {...axe, uid:'still-carried'}];
          if (!stash.depositGear('safe-axe').ok) throw Error('initial deposit');
          const raw = localStorage.getItem(k.stash);
          localStorage.setItem(k.stash, raw.slice(0, -1));
          return raw;
        }""")
        first.close()
        # Observe the module's delayed startup read before calling its API.
        context.add_init_script("""{
          const read = Storage.prototype.getItem;
          window.bootReads = 0;
          Storage.prototype.getItem = function(key) {
            if (key === 'darksalt_shared_stash_v1') ++bootReads;
            return read.call(this, key);
          };
        }""")
        second = game(context)
        second.wait_for_function("window.bootReads > 0", timeout=5000)
        assert second.evaluate("localStorage.getItem(k.stash)") == original[:-1]
        assert second.evaluate("""() => {
          const before = JSON.stringify([state, localStorage.getItem(k.character),
            localStorage.getItem(k.backup), localStorage.getItem(k.stash)]);
          const messages = [];
          A1.toast = m => messages.push(m);
          const info = stash.info();
          return info.readOnly && !info.saved && info.slots.used === null &&
            !stash.open() && messages.some(m => m.includes('창고')) && !stash.uiState().open &&
            stash.depositBatch(['g:still-carried']).error === 'STASH_PROTECTED' &&
            stash.withdrawGear('st_g1').error === 'STASH_PROTECTED' &&
            !localStorage.getItem(marker) && before === JSON.stringify([state,
              localStorage.getItem(k.character), localStorage.getItem(k.backup), localStorage.getItem(k.stash)]);
        }""")
        # A known valid copy is explicitly restored by this test, never by
        # guessing the contents of a truncated snapshot in the game.
        assert second.evaluate("""raw => {
          localStorage.setItem(k.stash, raw);
          return stash.reload().saved && stash.open() && stash.uiState().stashRows === 1;
        }""", original)
        second.locator('#a1StItems [data-uid="st_g1"]').click()
        second.locator('#a1StFoot [data-st-act="foot"]').click()
        assert second.evaluate("stash.uiState().lastAction.ok && stash.slots().used === 0")
        second.close()
        third = game(context)
        assert third.evaluate("state.backpack.map(it => it.uid)") == ["still-carried", "safe-axe"]
        assert third.evaluate("stash.info().saved && stash.slots().used === 0")
        print("protected startup, explicit restore, UI withdrawal and reopening PASS")

    with browser.new_context() as context:
        first = game(context)
        first.evaluate("""async () => {
          const l = await import('/gemini/batch12_v1/shared_stash_ledger_v1.mjs');
          state.mats.rustIron = 8;
          if (!stash.depositMaterial('rustIron', 3).ok) throw Error('material setup');
          const raw = JSON.parse(localStorage.getItem(k.stash));
          const accountId = raw.accountId, characterId = 'char_warrior';
          let old = l.createSharedStashState({accountId, characterIds:[...stash.CHARACTER_IDS], maxSlots:24}).state;
          const book = Act1JobChange.catalog()[0].itemId;
          const binding = n => ({accountId, characterId, expectedRevision:n-1, txId:'stx_' + n});
          old = l.depositToSharedStash(old, {...binding(1), item:{itemUid:'old',itemId:book,qty:1}}).state;
          old = l.withdrawFromSharedStash(old, {...binding(2), itemUid:'old'}).state;
          old = l.depositToSharedStash(old, {...binding(3), item:{itemUid:'keep',itemId:book,qty:1}}).state;
          raw.maxSlots = 24;
          raw.txSeq = 3;
          raw.canon = {json:l.serializeSharedStash(old).json, revision:3, digest:old.stateDigest};
          localStorage.setItem(k.stash, JSON.stringify(raw));
        }""")
        first.close()
        second = game(context)
        assert second.evaluate("stash.ledger().consumedTxIds") == ["stx_1", "stx_2", "stx_3"]
        assert second.evaluate("stash.ledger().maxSlots === 48 && stash.slots().used === 2")
        assert second.evaluate("stash.withdrawCanonical('keep').txId") == "stx_4"
        second.close()
        third = game(context)
        assert third.evaluate("stash.ledger().consumedTxIds") == ["stx_1", "stx_2", "stx_3", "stx_4"]
        assert third.evaluate("stash.state().host.items[0].qty === 3 && state.mats.rustIron === 5")
        assert third.evaluate("Act1JobChange.getState().books.filter(b => b.uid === 'keep').length") == 1
        print("legacy 24-to-48 expansion with real withdrawal history across documents PASS")

    for filled in (0, 47):
        with browser.new_context() as context:
            first = game(context)
            assert first.evaluate("""filled => {
              state.mats.rustIron = 200;
              state.mats.roughLeather = filled * 99;
              if (!stash.depositMaterial('rustIron', 98).ok) return false;
              if (filled && !stash.depositMaterial('roughLeather', filled * 99).ok) return false;
              return stash.open();
            }""", filled)
            first.locator('#a1StSelMode').click()
            first.locator('#a1StCarry [data-key="m:rustIron"]').click()
            action = first.locator('#a1StFoot [data-st-act="foot"]')
            assert action.is_enabled()
            assert action.inner_text() == ("1개 맡기기" if filled else "102개 맡기기")
            action.click()
            result = first.evaluate("stash.uiState().lastAction")
            assert result["ok"] and result["moved"] == 1
            assert result["movedQty"] == (1 if filled else 102)
            assert result["partial"] == bool(filled)
            assert result["remainingQty"] == (101 if filled else 0)
            if filled:
                assert "101개 남음" in result["message"]
                first.locator('#a1StCarry [data-key="m:rustIron"]').click()
                assert action.is_disabled()
            first.close()
            second = game(context)
            assert second.evaluate("state.mats.rustIron") == (101 if filled else 0)
            stacks = second.evaluate("stash.state().host.items.filter(r=>r.key==='rustIron').map(r=>r.qty)")
            assert stacks == ([99] if filled else [99, 99, 2])
            assert second.evaluate("stash.slots().used") == (48 if filled else 3)
            print("UI batch stack placement and reopen", filled, "other stacks PASS")


def check(browser, url):
    check_gear_and_stash(browser, url)
    check_quota(browser, url)
    check_boot_wait(browser, url)
    check_interrupted_trade(browser, url)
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
    root = Path(__file__).resolve().parents[1] / "src"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(root))) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                binary = which("chromium") if not Path(pw.chromium.executable_path).exists() else None
                with pw.chromium.launch(executable_path=binary) as browser:
                    check(browser, f"http://127.0.0.1:{server.server_port}/")
        finally:
            server.shutdown()
