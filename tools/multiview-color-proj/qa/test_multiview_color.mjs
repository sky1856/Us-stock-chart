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
const px = (rgba) => ({ width: 1, height: 1, data: new Uint8ClampedArray(rgba) });
const row = (pixels) => ({
  width: pixels.length, height: 1,
  data: new Uint8ClampedArray(pixels.flat()),
});
check("transparent view not in denominator", () => {
  // DOT HOLD repro: transparent side must not darken front/base 210 -> 99
  for (const side of [[0,0,0,0], [255,255,255,0], [0,0,0,7]]) {
    const { image } = harmonize({
      base: px([210,210,210,255]),
      views: { front: px([210,210,210,255]), side: px(side) },
      strength: 1, baseWeight: 0,
    });
    assert.deepEqual([...image.data], [210,210,210,255], `${side}`);
  }
});
check("all unobserved keeps base", () => {
  const views = { front: px([255,0,0,0]), side: px([0,255,0,7]), back: px([0,0,255,0]) };
  for (const baseWeight of [0, 0.85]) {
    const { image } = harmonize({
      base: px([80,120,200,255]), views, strength: 1, baseWeight,
    });
    assert.deepEqual([...image.data], [80,120,200,255], `${baseWeight}`);
  }
});
check("transparent boundary alpha 8", () => {
  // alpha 7 = unobserved -> keep base; alpha 8 = observed -> view wins
  const out7 = harmonize({
    base: px([210,210,210,255]), views: { front: px([0,0,0,7]) },
    strength: 1, baseWeight: 0,
  }).image;
  assert.deepEqual([...out7.data], [210,210,210,255]);
  const out8 = harmonize({
    base: px([210,210,210,255]), views: { front: px([0,0,0,8]) },
    strength: 1, baseWeight: 0,
  }).image;
  assert.deepEqual([...out8.data], [0,0,0,255]);
});
check("transparent mask per texel", () => {
  // texel 0 observed by front only, texel 1 observed by nobody:
  // both keep base exactly, transparent junk RGB never leaks in
  const base = row([[210,210,210,255], [80,120,200,255]]);
  const { image } = harmonize({
    base,
    views: {
      front: row([[210,210,210,255], [255,0,0,0]]),
      side: row([[0,0,0,0], [0,255,0,7]]),
    },
    strength: 1, baseWeight: 0,
  });
  assert.deepEqual([...image.data], [...base.data]);
  // bake pointing at side (+X): transparent side's large angle weight
  // must not enter the denominator either
  const baked = harmonize({
    base: px([210,210,210,255]),
    views: { front: px([210,210,210,255]), side: px([0,0,0,0]) },
    bake: px([255,128,128,255]), bakeKind: "normal",
    strength: 1, baseWeight: 0,
  }).image;
  assert.deepEqual([...baked.data], [210,210,210,255]);
  // baseWeight scales with the valid weight sum only:
  // base black + front 210 at baseWeight=1 -> Lab midpoint
  const mid = harmonize({
    base: px([0,0,0,255]),
    views: { front: px([210,210,210,255]), side: px([0,0,0,0]) },
    strength: 1, baseWeight: 1,
  }).image;
  const expected = labToRgb(...rgbToLab(0,0,0).map((a, j) => (a + rgbToLab(210,210,210)[j]) / 2));
  assert.deepEqual([...mid.data.slice(0, 3)], expected);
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
