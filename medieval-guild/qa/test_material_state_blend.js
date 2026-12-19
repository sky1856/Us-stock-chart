// II1 QA — material_state_blend
// Run: node medieval-guild/qa/test_material_state_blend.js
import assert from 'node:assert/strict';
import {
  MATERIAL_CODES,
  STATE_DELTAS,
  TIMES_OF_DAY,
  VALUE_RANGES,
  WEATHERS,
  ZONES,
  blendMaterialState,
  clampMaterialValues,
  getStateDelta,
  isKnownState,
  isMaterialCode,
  validateMaterialBase,
} from '../src/material_state_blend.js';

let pass = 0;
let failCount = 0;
function check(name, fn) {
  try {
    fn();
    pass += 1;
  } catch (err) {
    failCount += 1;
    console.error(`FAIL: ${name}: ${err && err.message ? err.message : err}`);
  }
}

const BASE = { roughness: 0.5, metalness: 0.4, wetMask: 0.2, aoStrength: 0.3, rimPower: 2 };
const approx = (a, b) => Math.abs(a - b) < 1e-9;
const blend = (layers, base = BASE, materialCode = 'WET_COBBLE') =>
  blendMaterialState({ materialCode, base, layers });
const rejected = (r) => {
  assert.equal(r.ok, false);
  assert.equal(typeof r.reason, 'string');
  assert.ok(r.reason.length > 0);
  assert.ok(Object.isFrozen(r));
};

// --- 코드/상수 참조 ---
check('material codes are the 8 EE2 codes', () => {
  assert.deepEqual([...MATERIAL_CODES], [
    'STEEL_BLADE', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD',
    'DARK_IRON', 'GOLD_TRIM', 'RUNE_GLOW', 'LEATHER_WORN',
  ]);
});
check('zones include required values', () => {
  for (const z of ['town', 'field', 'desert', 'monastery', 'hell']) assert.ok(ZONES.includes(z));
});
check('weathers include required values', () => {
  for (const w of ['clear', 'rain', 'fog', 'ash']) assert.ok(WEATHERS.includes(w));
});
check('times of day complete', () => {
  assert.deepEqual([...TIMES_OF_DAY], ['dawn', 'day', 'dusk', 'night']);
});
check('constants are frozen', () => {
  assert.ok(Object.isFrozen(MATERIAL_CODES));
  assert.ok(Object.isFrozen(STATE_DELTAS));
  assert.ok(Object.isFrozen(STATE_DELTAS.weather.rain));
  assert.ok(Object.isFrozen(VALUE_RANGES.rimPower));
});
check('isMaterialCode', () => {
  assert.equal(isMaterialCode('STEEL_BLADE'), true);
  assert.equal(isMaterialCode('steel_blade'), false);
  assert.equal(isMaterialCode(null), false);
  assert.equal(isMaterialCode(42), false);
});
check('isKnownState', () => {
  assert.equal(isKnownState('weather', 'rain'), true);
  assert.equal(isKnownState('weather', 'town'), false);
  assert.equal(isKnownState('nope', 'rain'), false);
});
check('getStateDelta returns frozen copy', () => {
  const r = getStateDelta('weather', 'rain');
  assert.equal(r.ok, true);
  assert.ok(r.delta.wetMask > 0);
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.delta));
});
check('getStateDelta rejects unknown', () => rejected(getStateDelta('weather', 'lava')));

// --- 기본 블렌딩 ---
check('no layers returns base exactly', () => {
  const r = blendMaterialState({ materialCode: 'PINE_WOOD', base: BASE });
  assert.equal(r.ok, true);
  assert.deepEqual(r.values, BASE);
  assert.equal(r.appliedWeight, 0);
  assert.equal(r.layerCount, 0);
});
check('empty layers returns base exactly', () => {
  assert.deepEqual(blend([]).values, BASE);
});
check('intensity 0 returns base exactly', () => {
  const r = blend([{ kind: 'weather', value: 'storm', weight: 1, intensity: 0 }]);
  assert.deepEqual(r.values, BASE);
});
check('weight 0 returns base exactly', () => {
  const r = blend([{ kind: 'zone', value: 'hell', weight: 0 }]);
  assert.deepEqual(r.values, BASE);
});
check('rain w=0.5 blends wet/rough/ao/rim', () => {
  const r = blend([{ kind: 'weather', value: 'rain', weight: 0.5 }]);
  assert.equal(r.ok, true);
  assert.ok(approx(r.values.wetMask, 0.5));
  assert.ok(approx(r.values.roughness, 0.4));
  assert.ok(approx(r.values.aoStrength, 0.35));
  assert.ok(approx(r.values.rimPower, 2.1));
});
check('metalness passes through unchanged', () => {
  const r = blend([{ kind: 'weather', value: 'rain', weight: 1 }]);
  assert.equal(r.values.metalness, BASE.metalness);
});
check('intensity scales the delta', () => {
  const r = blend([{ kind: 'weather', value: 'rain', weight: 1, intensity: 0.5 }]);
  assert.ok(approx(r.values.wetMask, 0.5));
});
check('multi-layer zone+weather+time blend', () => {
  const r = blend([
    { kind: 'zone', value: 'town', weight: 0.3 },
    { kind: 'weather', value: 'rain', weight: 0.5 },
    { kind: 'time', value: 'night', weight: 0.2 },
  ]);
  assert.equal(r.ok, true);
  assert.ok(approx(r.appliedWeight, 1));
  assert.ok(approx(r.values.wetMask, 0.2 + 0.5 * 0.6 + 0.2 * 0.05));
  assert.ok(approx(r.values.rimPower, 2 + 0.5 * 0.2 + 0.2 * 0.3));
});
check('weight sum below 1 is allowed (rest is base)', () => {
  const r = blend([{ kind: 'time', value: 'dusk', weight: 0.25 }]);
  assert.equal(r.ok, true);
  assert.ok(approx(r.values.rimPower, 2.15));
});
check('desert dries and roughens', () => {
  const r = blend([{ kind: 'zone', value: 'desert', weight: 1 }]);
  assert.ok(approx(r.values.wetMask, 0));
  assert.ok(approx(r.values.roughness, 0.6));
});
check('hell boosts rim and dries', () => {
  const r = blend([{ kind: 'zone', value: 'hell', weight: 0.5 }], { ...BASE, wetMask: 0.4 });
  assert.ok(approx(r.values.rimPower, 2.4));
  assert.ok(approx(r.values.wetMask, 0.25));
});
check('ash roughens, fog wets', () => {
  assert.ok(blend([{ kind: 'weather', value: 'ash', weight: 1 }]).values.roughness > BASE.roughness);
  assert.ok(blend([{ kind: 'weather', value: 'fog', weight: 1 }]).values.wetMask > BASE.wetMask);
});
check('clear/day zero-delta layers keep base values', () => {
  const r = blend([
    { kind: 'weather', value: 'clear', weight: 0.5 },
    { kind: 'time', value: 'day', weight: 0.5 },
  ]);
  assert.deepEqual(r.values, BASE);
});
check('custom modifiers replace state delta', () => {
  const r = blend([
    { kind: 'weather', value: 'rain', weight: 0.5, modifiers: { wetMask: 0.2, rimPower: -1 } },
  ]);
  assert.ok(approx(r.values.wetMask, 0.3));
  assert.ok(approx(r.values.rimPower, 1.5));
  assert.ok(approx(r.values.roughness, BASE.roughness));
});
check('deterministic: same input, same output', () => {
  const input = {
    materialCode: 'DARK_IRON',
    base: { ...BASE },
    layers: [
      { kind: 'zone', value: 'cave', weight: 0.4 },
      { kind: 'weather', value: 'fog', weight: 0.4 },
      { kind: 'time', value: 'dawn', weight: 0.2 },
    ],
  };
  assert.deepEqual(blendMaterialState(input), blendMaterialState(input));
});
check('order independence: shuffled layers, identical output', () => {
  const layers = [
    { kind: 'zone', value: 'monastery', weight: 0.2 },
    { kind: 'weather', value: 'rain', weight: 0.3 },
    { kind: 'time', value: 'night', weight: 0.2 },
    { kind: 'zone', value: 'field', weight: 0.3 },
  ];
  const a = blend(layers);
  const b = blend([...layers].reverse());
  assert.equal(a.ok, true);
  assert.deepEqual(a, b);
});
check('summary layers are sorted by kind then value', () => {
  const r = blend([
    { kind: 'weather', value: 'rain', weight: 0.5 },
    { kind: 'time', value: 'dusk', weight: 0.5 },
  ]);
  assert.deepEqual(r.layers.map((l) => l.kind), ['time', 'weather']);
});

// --- 무변경/동결 ---
check('input is not mutated', () => {
  const input = {
    materialCode: 'GOLD_TRIM',
    base: { ...BASE },
    layers: [{ kind: 'weather', value: 'rain', weight: 0.5 }],
  };
  const snapshot = JSON.stringify(input);
  blendMaterialState(input);
  assert.equal(JSON.stringify(input), snapshot);
});
check('frozen input works', () => {
  const input = Object.freeze({
    materialCode: 'RUNE_GLOW',
    base: Object.freeze({ ...BASE }),
    layers: Object.freeze([
      Object.freeze({ kind: 'time', value: 'night', weight: 0.5 }),
      Object.freeze({ kind: 'zone', value: 'hell', weight: 0.5, modifiers: Object.freeze({ rimPower: 1 }) }),
    ]),
  });
  const r = blendMaterialState(input);
  assert.equal(r.ok, true);
  assert.ok(approx(r.values.rimPower, 2 + 0.15 + 0.5));
});
check('return is deep-frozen', () => {
  const r = blend([{ kind: 'weather', value: 'rain', weight: 0.5 }]);
  assert.ok(Object.isFrozen(r));
  assert.ok(Object.isFrozen(r.values));
  assert.ok(Object.isFrozen(r.layers));
  assert.ok(Object.isFrozen(r.layers[0]));
  assert.throws(() => { r.values.wetMask = 0; }, TypeError);
});
check('returned values are a copy, not the input base', () => {
  const base = { ...BASE };
  const r = blend([], base);
  assert.notEqual(r.values, base);
});

// --- 거부: 코드/상태 ---
check('unknown materialCode rejected', () => rejected(blend([], BASE, 'MYTHRIL')));
check('unknown zone rejected', () => rejected(blend([{ kind: 'zone', value: 'lava', weight: 0.5 }])));
check('unknown weather rejected', () => rejected(blend([{ kind: 'weather', value: 'hail', weight: 0.5 }])));
check('unknown time rejected', () => rejected(blend([{ kind: 'time', value: 'noon', weight: 0.5 }])));
check('unknown layer kind rejected', () => rejected(blend([{ kind: 'season', value: 'rain', weight: 0.5 }])));
check('value from wrong kind rejected', () => rejected(blend([{ kind: 'zone', value: 'rain', weight: 0.5 }])));

// --- 거부: 가중치/강도 ---
check('negative weight rejected', () => rejected(blend([{ kind: 'weather', value: 'rain', weight: -0.1 }])));
check('weight above 1 rejected', () => rejected(blend([{ kind: 'weather', value: 'rain', weight: 1.5 }])));
check('weight sum above 1 rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.6 },
  { kind: 'time', value: 'night', weight: 0.6 },
])));
check('negative intensity rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, intensity: -0.1 },
])));
check('intensity above 1 rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, intensity: 2 },
])));
check('duplicate layer rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.3 },
  { kind: 'weather', value: 'rain', weight: 0.3 },
])));
check('duplicate layer rejected even with different modifiers', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.3 },
  { kind: 'weather', value: 'rain', weight: 0.3, modifiers: { wetMask: 0.1 } },
])));

// --- 거부: 수치 오염 ---
check('NaN weight rejected', () => rejected(blend([{ kind: 'weather', value: 'rain', weight: NaN }])));
check('Infinity weight rejected', () => rejected(blend([{ kind: 'weather', value: 'rain', weight: Infinity }])));
check('NaN in base rejected', () => rejected(blend([], { ...BASE, wetMask: NaN })));
check('Infinity in base rejected', () => rejected(blend([], { ...BASE, rimPower: Infinity })));
check('-Infinity intensity rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, intensity: -Infinity },
])));
check('string number in base rejected', () => rejected(blend([], { ...BASE, roughness: '0.5' })));
check('boolean weight rejected', () => rejected(blend([{ kind: 'weather', value: 'rain', weight: true }])));
check('base out of range rejected (no clamp)', () => rejected(blend([], { ...BASE, wetMask: 1.2 })));
check('base rimPower above 8 rejected', () => rejected(blend([], { ...BASE, rimPower: 9 })));
check('negative base value rejected', () => rejected(blend([], { ...BASE, aoStrength: -0.1 })));
check('blended result out of range rejected (no implicit clamp)', () => {
  rejected(blend([{ kind: 'weather', value: 'rain', weight: 1 }], { ...BASE, wetMask: 0.9 }));
});
check('blended result below range rejected', () => {
  rejected(blend([{ kind: 'zone', value: 'desert', weight: 1 }], { ...BASE, wetMask: 0.1 }));
});
check('modifier out of range rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, modifiers: { wetMask: 2 } },
])));
check('NaN modifier rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, modifiers: { rimPower: NaN } },
])));

// --- 거부: 구조 오염 ---
check('null input rejected', () => rejected(blendMaterialState(null)));
check('array input rejected', () => rejected(blendMaterialState([])));
check('missing base rejected', () => rejected(blendMaterialState({ materialCode: 'PINE_WOOD' })));
check('missing materialCode rejected', () => rejected(blendMaterialState({ base: BASE })));
check('extra input key rejected', () => rejected(
  blendMaterialState({ materialCode: 'PINE_WOOD', base: BASE, evil: 1 }),
));
check('__proto__ key rejected', () => rejected(
  blendMaterialState(JSON.parse(
    '{"materialCode":"PINE_WOOD","base":{"roughness":0.5,"metalness":0.4,"wetMask":0.2,"aoStrength":0.3,"rimPower":2},"__proto__":{"x":1}}',
  )),
));
check('base missing key rejected', () => {
  const { rimPower, ...rest } = BASE;
  rejected(blend([], rest));
});
check('base extra key rejected', () => rejected(blend([], { ...BASE, emissive: 1 })));
check('base as array rejected', () => rejected(blend([], [0.5, 0.4, 0.2, 0.3, 2])));
check('class instance base rejected', () => {
  class Fake { constructor() { Object.assign(this, BASE); } }
  rejected(blend([], new Fake()));
});
check('getter property rejected without invoking it', () => {
  let invoked = false;
  const base = { ...BASE };
  Object.defineProperty(base, 'wetMask', {
    enumerable: true,
    get() { invoked = true; return 0.2; },
  });
  rejected(blend([], base));
  assert.equal(invoked, false);
});
check('symbol key rejected', () => {
  const base = { ...BASE, [Symbol('x')]: 1 };
  rejected(blend([], base));
});
check('layers not an array rejected', () => rejected(
  blendMaterialState({ materialCode: 'PINE_WOOD', base: BASE, layers: { kind: 'zone' } }),
));
check('sparse layers rejected', () => {
  const layers = [];
  layers[1] = { kind: 'weather', value: 'rain', weight: 0.5 };
  rejected(blend(layers));
});
check('extra property on layers array rejected', () => {
  const layers = [{ kind: 'weather', value: 'rain', weight: 0.5 }];
  layers.evil = 1;
  rejected(blend(layers));
});
check('layer extra key rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, id: 'x' },
])));
check('layer missing weight rejected', () => rejected(blend([{ kind: 'weather', value: 'rain' }])));
check('empty modifiers rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, modifiers: {} },
])));
check('modifiers unknown key rejected', () => rejected(blend([
  { kind: 'weather', value: 'rain', weight: 0.5, modifiers: { metalness: 0.1 } },
])));
check('too many layers rejected', () => {
  const layers = Array.from({ length: 33 }, () => ({ kind: 'weather', value: 'rain', weight: 0 }));
  rejected(blend(layers));
});

// --- 명시 클램프 / 검증 헬퍼 ---
check('validateMaterialBase returns frozen copy', () => {
  const r = validateMaterialBase({ ...BASE });
  assert.equal(r.ok, true);
  assert.deepEqual(r.values, BASE);
  assert.ok(Object.isFrozen(r.values));
});
check('validateMaterialBase rejects out of range', () => {
  rejected(validateMaterialBase({ ...BASE, wetMask: 2 }));
});
check('clampMaterialValues clamps explicitly', () => {
  const r = clampMaterialValues({ roughness: 1.4, metalness: -0.2, wetMask: 0.5, aoStrength: 2, rimPower: 99 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.values, { roughness: 1, metalness: 0, wetMask: 0.5, aoStrength: 1, rimPower: 8 });
  assert.ok(Object.isFrozen(r.values));
});
check('clampMaterialValues still rejects NaN/Infinity', () => {
  rejected(clampMaterialValues({ ...BASE, wetMask: NaN }));
  rejected(clampMaterialValues({ ...BASE, wetMask: Infinity }));
});
check('boundary values accepted (0 and max)', () => {
  const r = blend([], { roughness: 0, metalness: 1, wetMask: 1, aoStrength: 0, rimPower: 8 });
  assert.equal(r.ok, true);
});
check('blend landing exactly on boundary accepted', () => {
  const r = blend([{ kind: 'weather', value: 'rain', weight: 1 }], { ...BASE, wetMask: 0.4, roughness: 0.2 });
  assert.equal(r.ok, true);
  assert.ok(approx(r.values.wetMask, 1));
  assert.ok(approx(r.values.roughness, 0));
});

console.log(`${pass} pass, ${failCount} fail`);
if (failCount > 0) process.exit(1);
