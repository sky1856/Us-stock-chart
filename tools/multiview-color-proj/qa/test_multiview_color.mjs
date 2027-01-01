import assert from "node:assert";
import { rgbToLab, labToRgb, deltaE2000, harmonize, twoClassCenters } from "../multiview-color.js";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log("ok", name); };

check("lab roundtrip", () => {
  for (const rgb of [[255,255,255],[0,0,0],[200,160,60],[240,235,220]]) {
    const back = labToRgb(...rgbToLab(...rgb));
    rgb.forEach((v, i) => assert.ok(Math.abs(v - back[i]) <= 2, `${rgb} -> ${back}`));
  }
});
check("deltaE2000 Sharma pair", () => {
  const d = deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485]);
  assert.ok(Math.abs(d - 2.0425) < 0.001, d);
  assert.equal(deltaE2000([50,0,0],[50,0,0]), 0);
});
const make = (shift) => {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const i = (y * 16 + x) * 4;
    const c = x < 8 ? [240 + shift, 235 + shift, 220] : [200 + shift, 160, 60];
    data.set([...c, 255], i);
  }
  return { width: 16, height: 16, data };
};
check("harmonize texel improves", () => {
  const { image, report } = harmonize({
    base: make(-25),
    views: { front: make(0), side: make(-10), back: make(5) },
  });
  assert.equal(report.mode, "texel");
  assert.equal(image.data.length, 16 * 16 * 4);
  for (let ci = 0; ci < 2; ci++) {
    assert.ok(report.baseVsTargetAfter[ci].mean < report.baseVsTargetBefore[ci].mean);
  }
  assert.equal(report.verified, false);
  assert.equal(report.applied, false);
});
check("two classes", () => {
  const labs = [rgbToLab(240,235,220), rgbToLab(200,160,60), rgbToLab(238,233,218), rgbToLab(198,158,62)];
  const [porcelain, metal] = twoClassCenters(labs);
  assert.ok(porcelain[0] > metal[0]);
});
check("rejects hostile input", () => {
  assert.throws(() => harmonize({ base: make(0), views: {} }));
  assert.throws(() => harmonize({ base: make(0), views: { front: make(0) }, strength: NaN }));
  const evil = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.throws(() => harmonize({ base: make(0), views: { front: make(0) }, ...evil }));
  assert.equal({}.polluted, undefined);
  const getter = { base: make(0), views: { front: make(0) } };
  Object.defineProperty(getter, "strength", { get: () => 0.5, enumerable: true });
  assert.throws(() => harmonize(getter));
});
console.log(`${passed} passed`);
