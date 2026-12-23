// QA — #576 DOT 7988560461. 정규식/복제 조건이 아니라 실제
// updateVillageLabels 함수를 소스에서 추출해 DOM rect mock 으로 실행한다.
// 844x390 / 844x280 / 1440x900 에서 라벨·퀘스트 버튼 rect 비겹침과
// 양쪽 pointerEvents, 기존 marker(미니맵) 회피를 검증한다.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const ui = readFileSync(join(here, '../src/dungeon_ui.js'), 'utf8');
const css = readFileSync(join(here, '../styles/mobile-overlap-integrated-v86.css'), 'utf8');
const index = readFileSync(join(here, '../index.html'), 'utf8');

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };

function extractFn(src, name) {
  const start = src.indexOf(`function ${name}(`);
  assert.ok(start >= 0, name + ' found');
  let i = src.indexOf('{', start), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(start, j + 1);
  }
  throw new Error('unbalanced');
}
const fnText = extractFn(ui, 'updateVillageLabels');

function run({ vw, vh, quest, minimap, anchor, near = true }) {
  const rectNode = (r) => r && ({ getBoundingClientRect: () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top }) });
  const nodes = { '#dgQuest': rectNode(quest), '.dg-minimap': rectNode(minimap) };
  const document = {
    querySelector: (sel) => nodes[sel] || null,
    getElementById: () => null,
    createElement: () => ({
      className: '', dataset: {}, style: {}, innerHTML: '',
      offsetWidth: 90, offsetHeight: 56,
      classList: { _s: new Set(), toggle(c, on) { on ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    }),
  };
  const villageLabels = new Map();
  const els = { vlabels: { appendChild() {} } };
  const engine = { project: () => ({ x: anchor[0], y: anchor[1], visible: true }) };
  const factory = new Function('document', 'window', 'getComputedStyle', 'villageLabels', 'els', 'engine', 'TALK_FACILITY_IDS', 'esc',
    fnText + '\nreturn updateVillageLabels;');
  const update = factory(document, { innerWidth: vw, innerHeight: vh }, () => ({}),
    villageLabels, els, engine, { inn: true }, (s) => s);
  update({ village: [{ id: 'inn', icon: 'i', name: 'Inn', sub: 'rest', x: 0, y: 0, z: 0, near }] });
  const el = villageLabels.get('inn');
  const m = /translate\((-?\d+)px, (-?\d+)px\)/.exec(el.style.transform);
  const cx = +m[1], cy = +m[2];
  return { el, label: { left: cx - 45, right: cx + 45, top: cy - 56, bottom: cy } };
}
const overlaps = (a, b) => a.left < b.right + 4 && a.right > b.left - 4 && a.top < b.bottom + 4 && a.bottom > b.top - 4;

// DOT 반례 좌표: 라벨 중심이 퀘스트 중심과 동일
for (const [vw, vh] of [[844, 390], [844, 280], [1440, 900]]) {
  t(`${vw}x${vh} near+collapsed quest: label moved, both operable`, () => {
    const quest = { left: vw / 2 - 110, right: vw / 2 + 110, top: 31, bottom: 87 };
    const toggle = { left: quest.right - 52, right: quest.right - 8, top: 37, bottom: 81 }; // 44px
    const { el, label } = run({ vw, vh, quest, anchor: [vw / 2, 100] });
    assert.equal(el.style.opacity, '1');
    assert.equal(el.style.pointerEvents, 'auto');
    assert.ok(!overlaps(label, quest), 'label must not cover quest');
    assert.ok(!overlaps(label, toggle), 'label must not cover quest toggle');
  });
}
t('quest open large: never covered (moved or label hidden)', () => {
  const quest = { left: 300, right: 544, top: 31, bottom: 260 };
  const { el, label } = run({ vw: 844, vh: 390, quest, anchor: [422, 150] });
  if (el.style.opacity === '1') assert.ok(!overlaps(label, quest));
  else assert.equal(el.style.pointerEvents, 'none');
});
t('non-near label also avoids quest', () => {
  const quest = { left: 312, right: 532, top: 31, bottom: 87 };
  const { el, label } = run({ vw: 844, vh: 390, quest, anchor: [422, 100], near: false });
  assert.equal(el.style.opacity, '1');
  assert.ok(!overlaps(label, quest));
});
t('existing marker (minimap) still avoided', () => {
  const minimap = { left: 770, right: 836, top: 26, bottom: 92 };
  const { el, label } = run({ vw: 844, vh: 390, quest: null, minimap, anchor: [785, 100] });
  assert.equal(el.style.opacity, '1');
  assert.ok(!overlaps(label, minimap));
});
t('no quest exception in source', () => {
  assert.ok(ui.includes("'#dgQuest', '.dg-minimap'"));
  assert.ok(!/questRect/.test(ui));
});
t('css wired in index after dungeon.css, quest z not lowered', () => {
  assert.ok(index.indexOf('mobile-overlap-integrated-v86.css') > index.indexOf('styles/dungeon.css'));
  assert.ok(!/dg-quest[^{]*\{[^}]*z-index:\s*5/.test(css));
  assert.ok(/dg-q-toggle\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px/.test(css));
  assert.ok(/dg-quest:not\(\.is-open\)\s*\{[^}]*max-height:\s*none/.test(css));
});
console.log(`PASS ${n}/${n}`);
