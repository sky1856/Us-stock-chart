// test_existing_bgm_props_v93.mjs — 《다크 솔트》 ?v=93 「기존 보유 에셋 2그룹 점검 · CC0 소품 GLB 3종 실배치」 Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_existing_bgm_props_v93.mjs
//
//  A. BGM MP3 4종 — ?v=92 전수 점검에서 "미참조"로 잡혔지만 실제로는 dungeon_ui.js setBgm 이
//     동적 템플릿(`./assets/audio/guild-bgm-${kind}.mp3`)으로 이미 재생 중임을 파일·소스·동작으로 증명한다.
//     (dungeon_ui.js 의 setBgm / setBgmEnabled 실제 본문을 떼어내 mock <audio> 로 상태 전환·음소거·unlock 을 실행)
//  B. CC0 3D 소품 GLB 3종(와인통·나무상자·랜턴) — 신규 town_props_glb_v93 모듈의
//     슬롯 앵커/폴백 · lazy-load · 캐시 · 실패 폴백 · keepGeo 소유권 · dispose 를 실제 three r147 + SkeletonUtils 로 검증.
//  C. dungeon3d.js 실배선(import · villageAssets.propsGlb93 · dispose · debug) · v48 BGM 중복 방지(setBgmMuted) 확인.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as TP from '../src/dungeon/town_props_glb_v93.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..'); // medieval-guild
const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
globalThis.THREE = THREE;
const SKEL_SRC = readFileSync(path.join(ROOT, 'tools/darkchoco-v4/vendor/SkeletonUtils.r147.js'), 'utf8');
new Function(SKEL_SRC)();
const SkeletonUtils = THREE.SkeletonUtils;

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ('  → ' + JSON.stringify(detail)) : '')); }
}
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
const near2 = (a, b, eps = 0.02) => near(a, b, eps);
const isFrozenDeep = (o) => {
  if (!o || typeof o !== 'object') return true;
  if (!Object.isFrozen(o)) return false;
  return Object.keys(o).every((k) => isFrozenDeep(o[k]));
};
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:])\/\/.*$/, '$1')).join('\n');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const sha256 = (rel) => createHash('sha256').update(readFileSync(path.join(ROOT, rel))).digest('hex');

const D3D = read('src/dungeon3d.js');
const DUI = read('src/dungeon_ui.js');
const UI = read('src/ui.js');
const STATE = read('src/state.js');
const MAIN = read('src/main.js');
const PROPS_SRC = read('src/dungeon/town_props_glb_v93.js');

/* ════════════════════════════════════════════════════════════════════
   A. BGM MP3 4종 — 이미 실연결(동적 로더) 증거 + 실제 동작 검증
   ════════════════════════════════════════════════════════════════════ */
{
  const BGM = [
    ['town', 'assets/audio/guild-bgm-town.mp3', 2318038, 'fee00992bbb46aa7b4a960bd965a31dc25b193de8e7e41cafdcd5478078c0d30'],
    ['field', 'assets/audio/guild-bgm-field.mp3', 2180111, '2cd3a457a22651baf77f051643af0be9d5574923e0de9f2e95ef219eb742d279'],
    ['battle', 'assets/audio/guild-bgm-battle.mp3', 2216474, '34f88dd9edd52b213b647208afba5d5bec86017a3d4f03d6a62fb7e664626d46'],
    ['boss', 'assets/audio/guild-bgm-boss.mp3', 2412079, '248b4f2efcec1d411e3be729570f3b7643be16a4186de7223c89527575eef467'],
  ];
  for (const [kind, rel, size, hash] of BGM) {
    const abs = path.join(ROOT, rel);
    check('A. BGM 파일 존재 ' + kind, existsSync(abs));
    check('A. BGM 크기 ' + kind, existsSync(abs) && statSync(abs).size === size);
    check('A. BGM sha256 ' + kind, sha256(rel) === hash);
    check('A. BGM ID3 헤더 ' + kind, existsSync(abs) && readFileSync(abs).subarray(0, 3).toString('latin1') === 'ID3');
  }
  check('A. dungeon_ui.js 가 동적 경로로 4트랙 모두 재생', DUI.includes('bgm.el.src = `./assets/audio/guild-bgm-${kind}.mp3`;')
    && DUI.includes("kind !== 'town' && kind !== 'battle' && kind !== 'boss' && kind !== 'field'"));
  check('A. <audio id=dgBgm loop preload=none> 생성 + 첫 제스처 unlock(pointerdown/keydown)',
    DUI.includes("bgm.el.id = 'dgBgm'; bgm.el.loop = true; bgm.el.preload = 'none'")
    && DUI.includes('const firstGesture = () => { if (bgm.enabled && bgm.cur) bgm.el.play?.().catch(() => {}); };')
    && DUI.includes("document.addEventListener('pointerdown', firstGesture, { once: true, capture: true });")
    && DUI.includes("window.addEventListener('keydown', firstGesture, { once: true, capture: true });"));
  check('A. syncDungeon 상태 매핑 — village→town · field→field · boss→boss · 그 외 battle',
    DUI.includes("setBgm(rc.theme === 'village' ? 'town' : rc.theme === 'field' ? 'field' : (rc.isBoss ? 'boss' : 'battle'));"));
  check('A. ui.js — DUNGEON 렌더마다 sfx 설정 → setBgmEnabled · 비던전은 town/null',
    UI.includes('setBgmEnabled(state.settings ? state.settings.sfx : true);')
    && UI.includes("setBgm(state.settings && state.settings.sfx === false ? null : 'town');"));
  check('A. 소리 토글 배선 — state 기본 sfx:true · toggleMute→SET_SFX · main SET_SFX 리듀서',
    STATE.includes('settings: { sfx: true }') && UI.includes("dispatch({ type: 'SET_SFX', value: on })") && MAIN.includes("if (intent.type === 'SET_SFX')"));
  check('A. v48 절차 BGM 은 음소거(이중 음악 방지) — mp3 BGM 이 주 BGM',
    D3D.includes('try { V48.audio.setBgmMuted(true); } catch (e) { /* noop */ }') && D3D.includes('이중 음악 방지'));

  // 실제 본문 추출 실행 — mock <audio>
  const start = DUI.indexOf('export function setBgm(kind) {');
  const enStart = DUI.indexOf('export function setBgmEnabled(on) {', start);
  const end = enStart > 0 ? DUI.indexOf('\n}\n', enStart) + 3 : -1;
  check('A. setBgm/setBgmEnabled 본문 추출', start > 0 && enStart > start && end > enStart);
  let factory = null;
  if (start > 0 && enStart > start && end > enStart) {
    const code = DUI.slice(start, end).replace(/export /g, '');
    factory = new Function('bgm', 's', code + '\nreturn { setBgm, setBgmEnabled };');
  }
  function makeAudioMock() {
    const calls = { play: 0, pause: 0 };
    const el = {
      src: '', volume: 1,
      play() { calls.play += 1; return Promise.resolve(); },
      pause() { calls.pause += 1; },
    };
    const bgm = { el, cur: null, enabled: true };
    const st = { settings: { sfx: true } };
    const api = factory(bgm, () => st);
    return { bgm, st, api, calls, el };
  }
  if (factory) {
    const m = makeAudioMock();
    m.api.setBgm('town');
    check('A-동작 town: src·volume 0.34·play 1회', m.bgm.cur === 'town' && m.el.src === './assets/audio/guild-bgm-town.mp3' && near(m.el.volume, 0.34) && m.calls.play === 1, { cur: m.bgm.cur, src: m.el.src, v: m.el.volume, p: m.calls.play });
    const playBefore = m.calls.play;
    m.api.setBgm('town');
    check('A-동작 같은 kind 재호출 — src 재설정 없음·play 재시도만', m.bgm.cur === 'town' && m.el.src === './assets/audio/guild-bgm-town.mp3' && m.calls.play === playBefore + 1);
    m.api.setBgm('field');
    check('A-동작 field: src·volume 0.38', m.bgm.cur === 'field' && m.el.src === './assets/audio/guild-bgm-field.mp3' && near(m.el.volume, 0.38));
    m.api.setBgm('battle');
    check('A-동작 battle: src·volume 0.42', m.bgm.cur === 'battle' && m.el.src === './assets/audio/guild-bgm-battle.mp3' && near(m.el.volume, 0.42));
    m.api.setBgm('boss');
    check('A-동작 boss: src·volume 0.5', m.bgm.cur === 'boss' && m.el.src === './assets/audio/guild-bgm-boss.mp3' && near(m.el.volume, 0.5));
    const p2 = m.calls.play, pa2 = m.calls.pause;
    m.api.setBgm(null);
    check('A-동작 null: pause·cur=null', m.bgm.cur === null && m.calls.pause === pa2 + 1 && m.calls.play === p2);
    // 음소거(setBgmEnabled(false)) → 정지 + 전환 시 재생 안 함
    m.api.setBgmEnabled(false);
    check('A-동작 setBgmEnabled(false): enabled false·pause', m.bgm.enabled === false && m.calls.pause >= pa2 + 2);
    const p3 = m.calls.play;
    m.api.setBgm('town');
    check('A-동작 음소거 중 전환: src 는 바뀌어도 play 안 함', m.bgm.cur === 'town' && m.el.src.endsWith('guild-bgm-town.mp3') && m.calls.play === p3);
    m.api.setBgmEnabled(true);
    check('A-동작 음소거 해제: 현재 곡 재생 재개', m.bgm.enabled === true && m.calls.play === p3 + 1);
    // 설정 sfx=false 면 setBgmEnabled(true) 여도 꺼진 상태 유지 (이중 기준 방지)
    m.st.settings.sfx = false;
    m.api.setBgmEnabled(true);
    check('A-동작 settings.sfx=false → enabled false 강제', m.bgm.enabled === false);
    // el 없는 초기 상태 가드
    const m2 = { bgm: { el: null, cur: null, enabled: true }, api: null };
    m2.api = factory(m2.bgm, () => ({ settings: { sfx: true } }));
    let threw = false;
    try { m2.api.setBgm('town'); m2.api.setBgmEnabled(false); } catch (e) { threw = true; }
    check('A-동작 el=null 가드(예외 0·cur 유지)', !threw && m2.bgm.cur === null && m2.bgm.enabled === false);
  }
}

/* ════════════════════════════════════════════════════════════════════
   B. CC0 소품 GLB 3종 — town_props_glb_v93 모듈
   ════════════════════════════════════════════════════════════════════ */
{
  const CODE = stripComments(PROPS_SRC);
  check('B. 모듈 ID/버전', TP.MODULE_ID === 'town_props_glb_v93' && TP.MODULE_VERSION === '93.0.0');
  check('B. Math.random / Date.now / performance.now 없음', !CODE.includes('Math.random(') && !CODE.includes('Date.now') && !CODE.includes('performance.now'));
  check('B. DOM(window/document/navigator) 코드 의존 없음', !/\b(window|document|navigator)\./.test(CODE));
  check('B. 상수 deep freeze', isFrozenDeep(TP.DEFAULT_OPTIONS) && isFrozenDeep(TP.VILLAGE_SLOTS) && Object.isFrozen(TP.PROP_KEYS) && Object.isFrozen(TP.FLAG_NAME));
  check('B. PROP_KEYS = CC0 소품 3종', TP.PROP_KEYS.join(',') === 'wine_barrel_01,wooden_crate_01,wooden_lantern_01');

  // 슬롯 구조 불변식
  const ids = TP.VILLAGE_SLOTS.map((s) => s.id);
  check('B. 슬롯 12개 · id 중복 0', TP.VILLAGE_SLOTS.length === 12 && new Set(ids).size === ids.length, ids);
  check('B. 모든 슬롯 prop ∈ PROP_KEYS · scale>0 · offset/fallback 유효',
    TP.VILLAGE_SLOTS.every((s) => TP.PROP_KEYS.includes(s.prop) && s.scale > 0 && Array.isArray(s.offset) && s.offset.length === 2 && s.offset.every(Number.isFinite)
      && Array.isArray(s.fallback) && s.fallback.length === 2 && s.fallback.every(Number.isFinite) && Math.abs(s.fallback[0]) <= 27 && Math.abs(s.fallback[1]) <= 21));
  check('B. 슬롯 3종(통·상자·랜턴) 모두 포함', ['wine_barrel_01', 'wooden_crate_01', 'wooden_lantern_01'].every((k) => TP.VILLAGE_SLOTS.some((s) => s.prop === k)));
  const mobileSlots = TP.VILLAGE_SLOTS.filter((s) => s.mobile);
  check('B. 모바일 슬롯 4개 · 3종 모두 포함(통1·상자1·랜턴2)', mobileSlots.length === 4 && mobileSlots.filter((s) => s.prop === 'wine_barrel_01').length === 1
    && mobileSlots.filter((s) => s.prop === 'wooden_crate_01').length === 1 && mobileSlots.filter((s) => s.prop === 'wooden_lantern_01').length === 2);

  // 플래그
  check('B. 플래그 기본 enabled', TP.parsePropFlags('').enabled === true && TP.parsePropFlags('').forced === false);
  check('B. ?glbprops=0|off|false → explicitOff', ['?glbprops=0', '?v=93&glbprops=off', 'glbprops=false'].every((s) => { const f = TP.parsePropFlags(s); return f.enabled === false && f.explicitOff === true; }));
  check('B. ?glbprops=1|on|true → forced optIn', ['?glbprops=1', '?glbprops=on', 'v=93&glbprops=TRUE'].every((s) => { const f = TP.parsePropFlags(s); return f.enabled === true && f.forced === true && f.optIn === true; }));

  // 실제 TOWN_V45_LAYOUT 앵커 재현
  function makeTownGroup(withAnchors = true) {
    const town = new THREE.Group(); town.name = 'place_town_v45';
    if (!withAnchors) return town;
    const add = (name, x, z, ry = 0) => { const g = new THREE.Group(); g.name = name; g.position.set(x, 0, z); g.rotation.y = ry; town.add(g); return g; };
    add('TownV48_Cart', 6.4, 10.2, 0.55); add('TownV48_Cart', 17.2, -12.2, 1.15); add('TownV48_Cart', -15.9, 9.8, -0.35);
    add('TownV48_Barrels', 17.3, -3.9, 0.4); add('TownV48_Barrels', -8.4, -6.3, -0.5); add('TownV48_Barrels', 13.1, 10.9, 0.9); add('TownV48_Barrels', 14.1, -3.6, 0.2);
    [[-5.8, 9.4], [5.8, 9.2], [-7.8, -4.6], [11.8, -4.9], [16.4, 12.8], [-10.0, 12.8]].forEach((p, i) => add('TownV48_Lamp_' + i, p[0], p[1], 0));
    return town;
  }
  const town = makeTownGroup(true);
  const resDesk = TP.resolveVillageSlots(town, { mobile: false });
  const resMob = TP.resolveVillageSlots(town, { mobile: true });
  check('B. resolve: 데스크톱 12 · 모바일 4 · 전부 앵커 발견', resDesk.length === 12 && resMob.length === 4 && resDesk.every((s) => s.anchored && s.anchor) && resMob.every((s) => s.anchored));
  check('B. 앵커 계산 = fallback 좌표와 일치(현 배치 기준, ±0.01)',
    resDesk.every((s) => { const slot = TP.VILLAGE_SLOTS.find((x) => x.id === s.id); return near2(s.x, slot.fallback[0], 0.01) && near2(s.z, slot.fallback[1], 0.01); }),
    resDesk.map((s) => [s.id, +s.x.toFixed(3), +s.z.toFixed(3)]));
  const b0 = resDesk.find((s) => s.id === 'barrel_cluster0');
  check('B. barrel_cluster0 월드 좌표·회전(앵커 ry 0.4 + 상대 0.42)', near2(b0.x, 17.8347, 0.002) && near2(b0.z, -3.1489, 0.002) && near(b0.rotY, 0.82, 1e-9) && b0.y === TP.DEFAULT_OPTIONS.propY);
  const c0 = resDesk.find((s) => s.id === 'crate_cart0');
  check('B. crate_cart0 월드 좌표·회전(앵커 ry 0.55 − 0.35)', near2(c0.x, 6.6253, 0.002) && near2(c0.z, 8.6543, 0.002) && near(c0.rotY, 0.2, 1e-9));
  // 앵커가 옮겨지면 슬롯도 따라간다 (리모델링 대비)
  const townMoved = makeTownGroup(true);
  const movedAnchor = townMoved.children.find((c) => c.name === 'TownV48_Barrels');
  movedAnchor.position.set(20, 0, 0); movedAnchor.rotation.y = 0;
  const movedRes = TP.resolveVillageSlots(townMoved, { mobile: false }).find((s) => s.id === 'barrel_cluster0');
  check('B. 앵커 이동 시 슬롯 추적(offset 0.2,0.9 → 20.2,0.9)', near2(movedRes.x, 20.2, 1e-6) && near2(movedRes.z, 0.9, 1e-6));
  // 앵커 없음 → fallback
  const resEmpty = TP.resolveVillageSlots(new THREE.Group(), { mobile: false });
  check('B. 앵커 없음 → anchored false · fallback 좌표 그대로',
    resEmpty.length === 12 && resEmpty.every((s) => !s.anchored && TP.VILLAGE_SLOTS.find((x) => x.id === s.id).fallback[0] === s.x && TP.VILLAGE_SLOTS.find((x) => x.id === s.id).fallback[1] === s.z));
  // computeSlotWorld 회전 규약
  const w = TP.computeSlotWorld(10, 5, Math.PI / 2, [1, 0]);
  check('B. computeSlotWorld Y회전 규약(x=ax+dz, z=az−dx)', near(w.x, 10, 1e-9) && near(w.z, 4, 1e-9));

  // 스텁 GLTFLoader (실제 three 오브젝트로 합성 gltf) — qa_v48_glb_loader.mjs 와 같은 패턴
  const disposed = { geos: 0, mats: 0, texs: 0 };
  function makePropGltf(key) {
    const root = new THREE.Group(); root.name = 'StubPropRoot:' + key;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    geo.dispose = () => { disposed.geos += 1; };
    const tex = new THREE.Texture(); tex.dispose = () => { disposed.texs += 1; };
    const mat = new THREE.MeshStandardMaterial({ map: tex, name: 'Stub' + key }); mat.dispose = () => { disposed.mats += 1; };
    const mesh = new THREE.Mesh(geo, mat); mesh.name = key + '_Mesh'; root.add(mesh);
    return { scene: root, animations: [] };
  }
  function makeStubLoader(behavior = {}) {
    const calls = [];
    class StubGLTFLoader {
      loadAsync(url) {
        calls.push(url);
        const file = url.split('/').pop();
        const key = TP.PROP_KEYS.find((k) => k + '.glb' === file);
        if (!key) return Promise.reject(new Error('unexpected ' + url));
        if (behavior[key] === 'fail') return Promise.reject(new Error('404 ' + file));
        return Promise.resolve(makePropGltf(key));
      }
    }
    return { StubGLTFLoader, calls };
  }
  const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };

  // ── B1. 비활성(플래그 off · 저사양 · 데이터 절약) ──
  {
    const { StubGLTFLoader, calls } = makeStubLoader();
    const off = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { search: '?glbprops=0' });
    check('B1. ?glbprops=0 → 비활성(flag-off)', off.enabled === false && off.disabledReason === 'flag-off');
    const pg = new THREE.Group();
    const h = off.mount({ townGroup: town, parent: pg });
    h.update(0); h.update(100); await flush();
    check('B1. 비활성 마운트: 로더 호출 0 · 부모에 미부착 · 슬롯 0', calls.length === 0 && pg.children.length === 0 && h.slots.length === 0 && h.stats().spawned === 0);
    const low = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { deviceMemory: 2 });
    check('B1. deviceMemory 2GB → 저사양 비활성', low.enabled === false && low.disabledReason === 'low-memory');
    const sd = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { saveData: true });
    check('B1. saveData → 비활성(save-data)', sd.enabled === false && sd.disabledReason === 'save-data');
    const forced = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { saveData: true, search: '?glbprops=1' });
    check('B1. ?glbprops=1 → 강제 활성', forced.enabled === true && forced.disabledReason === null);
    const mem4 = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { deviceMemory: 4 });
    check('B1. deviceMemory 4GB → 정상 활성', mem4.enabled === true);
  }

  // ── B2. lazy-load 펌프 · 순서 · 간격 · 배치 결과 ──
  {
    const { StubGLTFLoader, calls } = makeStubLoader();
    const ctl = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { baseUrl: 'https://cdn.example/cc0/' });
    const parent = new THREE.Group(); parent.name = 'floorGroup';
    const h = ctl.mount({ townGroup: town, parent });
    check('B2. 마운트 즉시 group 부착 · 슬롯 12 · 로더 호출 0(아직 지연 전)', parent.children.includes(h.group) && h.slots.length === 12 && calls.length === 0 && h.group.userData.keepGeo === true);
    h.update(10.0);              // firstTime = 10.0
    h.update(10.5); await flush();
    check('B2. lazyDelay(0.8s) 전 → 로더 호출 0', calls.length === 0);
    h.update(10.81); await flush();   // barrel 시작
    check('B2. 지연 후 1번째 키 = 와인통 1회 요청', calls.length === 1 && calls[0].endsWith('/wine_barrel_01.glb'), calls);
    check('B2. 와인통 복제 4개 · children 4', h.group.children.length === 4 && h.stats().spawned === 4);
    h.update(10.9); await flush();    // 간격(0.25s) 전
    check('B2. 키 간격(keyGapSec) 전 → 2번째 요청 없음', calls.length === 1);
    h.update(11.07); await flush();   // crate 시작
    check('B2. 2번째 키 = 나무상자', calls.length === 2 && calls[1].endsWith('/wooden_crate_01.glb'));
    check('B2. 나무상자 복제 3개(누적 7)', h.stats().spawned === 7 && h.group.children.length === 7);
    h.update(11.35); await flush();   // lantern 시작
    check('B2. 3번째 키 = 랜턴', calls.length === 3 && calls[2].endsWith('/wooden_lantern_01.glb'));
    check('B2. 랜턴 복제 5개(누적 12)', h.stats().spawned === 12 && h.group.children.length === 12);
    h.update(12.0); await flush();
    check('B2. 큐 소진 후 finished · 추가 요청 0', h.stats().finished === true && calls.length === 3);
    // 배치 트랜스폼 · 이름 · keepGeo
    const root0 = h.group.getObjectByName('TownProp93_barrel_cluster0');
    const s0 = resDesk.find((s) => s.id === 'barrel_cluster0');
    check('B2. 복제 루트 이름·위치·회전·스케일 일치', !!root0 && near(root0.position.x, s0.x, 1e-6) && near(root0.position.z, s0.z, 1e-6) && near(root0.position.y, s0.y, 1e-9)
      && near(root0.rotation.y, s0.rotY, 1e-9) && near(root0.scale.x, 1.0, 1e-9));
    let allKeep = true; let meshCount = 0;
    h.group.traverse((o) => {
      if (o.isMesh) { meshCount += 1; if (!(o.userData && o.userData.keepGeo === true)) allKeep = false; }
    });
    check('B2. 모든 노드 userData.keepGeo=true (floor 스윕에서 공유 지오메트리 보호)', allKeep && meshCount === 12, { meshCount, allKeep });
    // layering: clones share source geometry (not cloned geometry)
    const rootA = h.group.children[0], rootB = h.group.children[1];
    const meshA = rootA.children.find((c) => c.isMesh), meshB = rootB.children.find((c) => c.isMesh);
    check('B2. 복제체끼리 지오메트리·재질 공유(메모리 절약)', !!meshA && !!meshB && meshA.geometry === meshB.geometry && meshA.material === meshB.material);
    check('B2. controller.debug — 로드 3키·실패 0', (() => { const d = ctl.debug(); return d.state.keysLoaded.length === 3 && d.state.keysFailed.length === 0 && d.lib && d.lib.loads === 3; })());

    // ── B3. 캐시 — 층 재진입(마운트 재생성) 시 재다운로드 0 · 즉시 복제 ──
    h.dispose();
    check('B3. 마운트 dispose — 부모에서 분리·자식 핸들 정리·그룹 비어 있음', !parent.children.includes(h.group) && h.group.children.length === 0 && h.isDisposed() === true);
    const parent2 = new THREE.Group();
    const h2 = ctl.mount({ townGroup: town, parent: parent2 });
    check('B3. 재마운트 즉시 캐시 복제 12개(지연 없음) · 로더 호출 3회 그대로', h2.group.children.length === 12 && h2.stats().spawned === 12 && calls.length === 3 && h2.stats().finished === true, { kids: h2.group.children.length, calls: calls.length });
    h2.update(20); await flush();
    check('B3. 재마운트 후 update 도 추가 요청 없음', calls.length === 3);
    // dispose 후 controller 는 아직 살아 있어 라이브러리 캐시 유지
    check('B3. 마운트 dispose 는 라이브러리 자원을 해제하지 않는다(공유 캐시 유지)', disposed.geos === 0 && disposed.texs === 0 && disposed.mats === 0);

    // ── B4. controller.dispose — 공유 자원 1회 해제·이후 마운트 차단 ──
    h2.dispose();
    const ok = ctl.dispose();
    check('B4. controller.dispose — 라이브러리 공유 자원(지오메트리 3·재질 3·텍스처 3) 1회 해제', ok === true && disposed.geos === 3 && disposed.mats === 3 && disposed.texs === 3, disposed);
    check('B4. dispose 후 isDisposed · 재마운트 null · 이중 dispose false', ctl.isDisposed() === true && ctl.mount({ townGroup: town, parent: new THREE.Group() }) === null && ctl.dispose() === false);
  }

  // ── B5. 실패 폴백 — 한 키가 실패해도 나머지는 배치, 기존 절차형 소품 유지(아무것도 덮지 않음) ──
  {
    const { StubGLTFLoader, calls } = makeStubLoader({ wooden_crate_01: 'fail' });
    const ctl = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { lazyDelaySec: 0, keyGapSec: 0 });
    const parent = new THREE.Group();
    const h = ctl.mount({ townGroup: town, parent });
    h.update(0); await flush();   // barrel
    h.update(0.01); await flush(); // crate → 실패
    h.update(0.02); await flush(); // lantern
    h.update(0.03); await flush();
    const st = h.stats();
    check('B5. 실패 키(crate)는 error · 나머지(barrel 4·lantern 5) 배치 = 9', st.keyState.wooden_crate_01 === 'error' && st.spawned === 9 && h.group.children.length === 9 && st.keysFailed.join() === 'wooden_crate_01', st);
    check('B5. 실패해도 예외 없이 예정된 3키 모두 시도', calls.length === 3 && st.finished === true);
    check('B5. 실패 상세(modelId 포함) 기록', String(ctl.debug().state.lastError || '').includes('wooden_crate_01'));
    check('B5. 실패 시 기존 절차형 소품은 건드리지 않음(숨김·공유 재질 직접 dispose 없음)', (() => { const c = stripComments(PROPS_SRC); return !c.includes('visible = false') && !/townGroup\.remove/.test(c) && !/townV45\.remove/.test(c); })());
    ctl.dispose();
  }

  // ── B6. 모바일 모드 — 4슬롯만 · 더 긴 지연 ──
  {
    const { StubGLTFLoader, calls } = makeStubLoader();
    const ctl = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { mobile: true });
    const parent = new THREE.Group();
    const h = ctl.mount({ townGroup: town, parent });
    check('B6. 모바일 슬롯 4개(통1·상자1·랜턴2)', h.slots.length === 4 && h.slots.map((s) => s.prop).sort().join() === ['wine_barrel_01', 'wooden_crate_01', 'wooden_lantern_01', 'wooden_lantern_01'].sort().join());
    h.update(0); h.update(0.9); await flush();
    check('B6. 모바일 지연(1.2s) 전 요청 없음', calls.length === 0);
    h.update(1.21); await flush();
    check('B6. 모바일 지연 후 와인통 1개만 배치', calls.length === 1 && h.stats().spawned === 1);
    h.update(1.5); await flush();
    h.update(1.8); await flush();
    check('B6. 모바일 총 4개 복제(3키 순차)', h.stats().spawned === 4 && calls.length === 3);
    ctl.dispose();
  }

  // ── B7. 앵커 없는 마을(폴백 경로) — fallback 좌표로 정상 배치 ──
  {
    const { StubGLTFLoader, calls } = makeStubLoader();
    const ctl = TP.createTownPropsGlb93(THREE, StubGLTFLoader, SkeletonUtils, { lazyDelaySec: 0, keyGapSec: 0 });
    const parent = new THREE.Group();
    const h = ctl.mount({ townGroup: null, parent });
    h.update(0); await flush(); h.update(0.01); await flush(); h.update(0.02); await flush();
    const r0 = h.group.getObjectByName('TownProp93_barrel_cluster0');
    check('B7. townGroup=null 이어도 fallback 좌표로 12개 배치', h.stats().spawned === 12 && !!r0 && near2(r0.position.x, 17.8347, 1e-3) && near2(r0.position.z, -3.1489, 1e-3));
    ctl.dispose();
  }

  // ── B8. 원본 소품 GLB 3종 파일 검수 ──
  const propManifest = {
    'wine_barrel_01.glb': 922024, 'wooden_crate_01.glb': 2274892, 'wooden_lantern_01.glb': 3765136,
  };
  for (const [file, size] of Object.entries(propManifest)) {
    const rel = 'assets/models/cc0/' + file;
    const abs = path.join(ROOT, rel);
    check('B8. 소품 GLB 존재·크기 ' + file, existsSync(abs) && statSync(abs).size === size);
    check('B8. GLB magic ' + file, existsSync(abs) && readFileSync(abs).subarray(0, 4).toString('latin1') === 'glTF');
  }
  check('B8. CC0 라이선스 문서 존재', existsSync(path.join(ROOT, 'assets/models/cc0/LICENSE-CC0.txt')) && existsSync(path.join(ROOT, 'assets/models/cc0/README.md')));
}

/* ════════════════════════════════════════════════════════════════════
   C. dungeon3d.js 실배선 확인 (v95 5구역 마을 리모델링과 충돌 최소)
   ════════════════════════════════════════════════════════════════════ */
{
  check('C. import TownPropsGlb93', D3D.includes("import * as TownPropsGlb93 from './dungeon/town_props_glb_v93.js';"));
  check('C. ensureTownPropsGlb93Mount 정의 — createTownPropsGlb93 호출·cc0 경로·MOBILE_TIER 전달',
    D3D.includes('function ensureTownPropsGlb93Mount(townV45Handle, parent) {')
    && D3D.includes('TownPropsGlb93.createTownPropsGlb93(THREE, GLTFLoaderESM, SkeletonUtilsESM, {')
    && D3D.includes("new URL('../assets/models/cc0/', import.meta.url).href")
    && D3D.includes('baseUrl: cc0Base, search, mobile: MOBILE_TIER, saveData, deviceMemory,'));
  check('C. 마을 블록에서 마운트 → villageAssets.propsGlb93 등록(update 루프·dispose 경로 자동 연결)',
    D3D.includes('const propsGlb93 = ensureTownPropsGlb93Mount(townV45, floorGroup);')
    && D3D.includes('korvan: korvanV4, ria: riaV4, propsGlb93 };'));
  check('C. api.dispose 에서 controller.dispose 1회', D3D.includes('try { if (townProps93Ctl) townProps93Ctl.dispose(); townProps93Ctl = null; } catch (e) { /* noop */ }'));
  check('C. debug().propsGlb93 노출', D3D.includes('propsGlb93: (villageAssets && villageAssets.propsGlb93) ? (() => { try { return villageAssets.propsGlb93.debug(); }'));
  // 던전(비마을) 경로는 무변경 — buildDungeonV47 본문에 모듈 없음
  const dIdx = D3D.indexOf('function buildDungeonV47');
  const dEnd = D3D.indexOf('function applyThemeEnvV47', dIdx);
  check('C. buildDungeonV47(던전 바닥) 본문은 소품 모듈과 무관(마을 전용 배치)', dIdx > 0 && dEnd > dIdx && !D3D.slice(dIdx, dEnd).includes('TownPropsGlb93'));
  // v95 마을 리모델링이 수정한 영역(import 직후·villageFacilities.push·근접 판정)과 겹치지 않는 위치에만 손댔는지 — 우리 import 는 GlbV48 뒤
  const impIdx = D3D.indexOf("import * as TownPropsGlb93 from './dungeon/town_props_glb_v93.js';");
  const glbIdx = D3D.indexOf("import * as GlbV48 from './dungeon/darkchoco_glb_loader_v48.js';");
  const townImpIdx = D3D.indexOf("import { createLargeTown, TOWN_V45_LAYOUT } from './dungeon/town_v45.js';");
  const clampIdx = D3D.indexOf('const clamp = (v, lo, hi)');
  const lineOf = (idx) => D3D.slice(0, idx).split('\n').length;
  check('C. import 위치 = GlbV48 뒤·상단 town_v45 import(v95 hunk) 옆에서 분리', impIdx > glbIdx && impIdx < clampIdx && lineOf(impIdx) - lineOf(townImpIdx) > 5, { impLine: lineOf(impIdx), glbLine: lineOf(glbIdx), townLine: lineOf(townImpIdx) });
  check('C. v95 가 추가한 villageFacilities 대장간/여관/보급소 문 좌표 블록을 건드리지 않음(new Reference 없음)', !D3D.includes('VILLAGE_ZONES_V95'));
  // existing v93 옵트인(mobile opt)과 공존
  check('C. 기존 v93 ASTRA 모바일 최적화 배선 유지', D3D.includes("import { createAstraMobileOptV93 } from './dungeon/darkchoco_astra_mobile_opt_v93.mjs';") && D3D.includes('if (V93.opt) { try { V93.opt.onFloorBuilt(theme); }'));
  // villageAssets 정리 경로가 propsGlb93.dispose 를 호출함을 정적 확인
  check('C. disposeVillageAssets 일반 핸들 경로(a.dispose)에 propsGlb93 포함', D3D.includes('else if (a.dispose) a.dispose();') && D3D.includes('if (g && g.parent === floorGroup) floorGroup.remove(g);'));
  // BGM: village/boss mp3 4종을 여전히 참조(변경 없음)
  check('C. BGM 배선 변경 없음(setBgm 호출·템플릿 경로 그대로)', DUI.includes("bgm.el.src = `./assets/audio/guild-bgm-${kind}.mp3`;"));
}

console.log('\nPASS ' + pass + ' / ' + (pass + fail) + (fail ? ('  FAIL ' + fail) : '  ALL PASS'));
process.exit(fail ? 1 : 0);
