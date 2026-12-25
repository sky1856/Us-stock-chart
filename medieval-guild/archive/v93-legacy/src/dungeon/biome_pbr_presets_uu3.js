// UU3 — 1~2막 바이옴 실사 PBR 조명·색온도·환경 프리셋 (DARK ENGINE RENDER 표준 데이터)
// 순수 ES module: DOM/Math.random 없음, 입력→반환, 오염 입력 fail-closed.
// 숫자는 테스트 가설이며 실제 렌더/실기기 검증 전에는 확정값이 아니다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'data-validated',
  render: 'render-unverified',
  device: 'device-unverified',
});

export const BIOME_IDS = Object.freeze([
  'hub_arden', 'blood_wastes', 'cursed_forest', 'catacombs', 'act2_harbor_fortress',
]);
const BIOME_SET = new Set(BIOME_IDS);

// 바닥/벽 PBR 재질 등록 목록 (미등록 재질·프로토타입 키 거부)
export const MATERIAL_IDS = Object.freeze([
  'cobblestone_wet', 'plaster_timber', 'cracked_blood_earth', 'basalt_shard',
  'mossy_forest_floor', 'gnarled_bark', 'catacomb_flagstone', 'bone_inlaid_stone',
  'harbor_salt_stone', 'fortress_rampart_stone',
]);
const MATERIAL_SET = new Set(MATERIAL_IDS);

export const LIMITS = Object.freeze({
  roughness: [0.05, 1], metalness: [0, 0.6], normalScale: [0, 2],
  aoIntensity: [0, 1.5], envMapIntensity: [0, 1.5],
  textureRepeat: [0.25, 64], fogDensity: [0, 0.08], fogNear: [0, 200], fogFar: [10, 600],
  colorTempK: [1200, 9000], intensity: [0, 4], exposure: [0.4, 2],
  desktopTexturePx: 2048, mobileTexturePx: 1024,
});

const HEX = /^#[0-9a-f]{6}$/i;
const ID_RE = /^[a-z][a-z0-9_]*$/;

// descriptor 스냅샷: getter를 실행하지 않고 접근자/오염 입력을 거부한다.
function snapshot(value, depth = 0) {
  if (depth > 8) return { ok: false };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, i);
      if (!d || !('value' in d)) return { ok: false }; // sparse/accessor
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false };
  const out = {};
  for (const key of Object.keys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false }; // throwing getter 미실행 거부
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}

const isNum = (v, [lo, hi]) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isHex = (v) => typeof v === 'string' && HEX.test(v);
const keysExact = (obj, keys) => {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
};

function validateSurface(s, label, errors) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) { errors.push(`${label}:not-object`); return; }
  if (!keysExact(s, ['materialId', 'baseColor', 'roughness', 'metalness', 'normalScale',
    'aoIntensity', 'envMapIntensity', 'textureRepeat', 'desktopTexturePx', 'mobileTexturePx'])) {
    errors.push(`${label}:keys`); return;
  }
  if (!MATERIAL_SET.has(s.materialId)) errors.push(`${label}:unregistered-material`);
  if (!isHex(s.baseColor)) errors.push(`${label}:baseColor`);
  if (!isNum(s.roughness, LIMITS.roughness)) errors.push(`${label}:roughness`);
  if (!isNum(s.metalness, LIMITS.metalness)) errors.push(`${label}:metalness`);
  if (!isNum(s.normalScale, LIMITS.normalScale)) errors.push(`${label}:normalScale`);
  if (!isNum(s.aoIntensity, LIMITS.aoIntensity)) errors.push(`${label}:aoIntensity`);
  if (!isNum(s.envMapIntensity, LIMITS.envMapIntensity)) errors.push(`${label}:envMapIntensity`);
  if (!Array.isArray(s.textureRepeat) || s.textureRepeat.length !== 2 ||
      !s.textureRepeat.every((v) => isNum(v, LIMITS.textureRepeat))) errors.push(`${label}:textureRepeat`);
  for (const [k, cap] of [['desktopTexturePx', LIMITS.desktopTexturePx], ['mobileTexturePx', LIMITS.mobileTexturePx]]) {
    if (!Number.isInteger(s[k]) || s[k] < 64 || s[k] > cap || (s[k] & (s[k] - 1)) !== 0) errors.push(`${label}:${k}`);
  }
  if (Number.isInteger(s.desktopTexturePx) && Number.isInteger(s.mobileTexturePx) &&
      s.mobileTexturePx > s.desktopTexturePx) errors.push(`${label}:mobile>desktop`);
}

export function validatePreset(raw) {
  const snap = snapshot(raw);
  if (!snap.ok) return { ok: false, errors: ['polluted-input'] };
  const p = snap.value;
  const errors = [];
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, errors: ['not-object'] };
  if (!keysExact(p, ['id', 'nameKo', 'act', 'floor', 'wall', 'fog', 'lighting'])) errors.push('keys');
  if (typeof p.id !== 'string' || !ID_RE.test(p.id) || !BIOME_SET.has(p.id)) errors.push('unregistered-biome');
  if (typeof p.nameKo !== 'string' || p.nameKo.length === 0 || p.nameKo.length > 40) errors.push('nameKo');
  if (p.act !== 1 && p.act !== 2) errors.push('act');
  if (p.id === 'act2_harbor_fortress' && p.act !== 2) errors.push('act-mismatch');
  if (typeof p.id === 'string' && p.id !== 'act2_harbor_fortress' && BIOME_SET.has(p.id) && p.act !== 1) errors.push('act-mismatch');
  validateSurface(p.floor, 'floor', errors);
  validateSurface(p.wall, 'wall', errors);
  if (p.floor && p.wall && p.floor.materialId && p.floor.materialId === p.wall.materialId) errors.push('floor-wall-same-material');

  const fog = p.fog;
  if (!fog || typeof fog !== 'object' || Array.isArray(fog) ||
      !keysExact(fog, ['color', 'density', 'near', 'far'])) errors.push('fog:keys');
  else {
    if (!isHex(fog.color)) errors.push('fog:color');
    if (!isNum(fog.density, LIMITS.fogDensity)) errors.push('fog:density');
    if (!isNum(fog.near, LIMITS.fogNear)) errors.push('fog:near');
    if (!isNum(fog.far, LIMITS.fogFar)) errors.push('fog:far');
    if (isNum(fog.near, LIMITS.fogNear) && isNum(fog.far, LIMITS.fogFar) && fog.far <= fog.near) errors.push('fog:far<=near');
  }

  const li = p.lighting;
  if (!li || typeof li !== 'object' || Array.isArray(li) ||
      !keysExact(li, ['keyColorTempK', 'keyIntensity', 'fillColorTempK', 'fillIntensity',
        'ambientIntensity', 'hemisphereSky', 'hemisphereGround', 'exposure'])) errors.push('lighting:keys');
  else {
    if (!isNum(li.keyColorTempK, LIMITS.colorTempK)) errors.push('lighting:keyColorTempK');
    if (!isNum(li.fillColorTempK, LIMITS.colorTempK)) errors.push('lighting:fillColorTempK');
    for (const k of ['keyIntensity', 'fillIntensity', 'ambientIntensity']) {
      if (!isNum(li[k], LIMITS.intensity)) errors.push(`lighting:${k}`);
    }
    if (isNum(li.keyIntensity, LIMITS.intensity) && isNum(li.fillIntensity, LIMITS.intensity) &&
        li.fillIntensity > li.keyIntensity) errors.push('lighting:fill>key');
    if (!isHex(li.hemisphereSky)) errors.push('lighting:hemisphereSky');
    if (!isHex(li.hemisphereGround)) errors.push('lighting:hemisphereGround');
    if (!isNum(li.exposure, LIMITS.exposure)) errors.push('lighting:exposure');
  }
  return { ok: errors.length === 0, errors };
}

const surf = (materialId, baseColor, roughness, metalness, normalScale, aoIntensity,
  envMapIntensity, textureRepeat, desktopTexturePx = 2048, mobileTexturePx = 1024) =>
  ({ materialId, baseColor, roughness, metalness, normalScale, aoIntensity,
     envMapIntensity, textureRepeat, desktopTexturePx, mobileTexturePx });

export const BIOME_PBR_PRESETS = Object.freeze([
  { id: 'hub_arden', nameKo: '아르덴 거점', act: 1,
    floor: surf('cobblestone_wet', '#6b6257', 0.62, 0.02, 1.1, 0.9, 0.7, [12, 12]),
    wall: surf('plaster_timber', '#a08b6d', 0.88, 0, 0.6, 0.8, 0.45, [6, 3]),
    fog: { color: '#b8c4c9', density: 0.006, near: 40, far: 260 },
    lighting: { keyColorTempK: 5600, keyIntensity: 2.6, fillColorTempK: 7500, fillIntensity: 0.7,
      ambientIntensity: 0.55, hemisphereSky: '#cfe4f2', hemisphereGround: '#6a5c48', exposure: 1.05 } },
  { id: 'blood_wastes', nameKo: '피의 황야', act: 1,
    floor: surf('cracked_blood_earth', '#5e2a22', 0.94, 0, 1.4, 1.0, 0.3, [16, 16]),
    wall: surf('basalt_shard', '#3d3236', 0.82, 0.08, 1.5, 1.1, 0.35, [8, 5]),
    fog: { color: '#7a3b30', density: 0.02, near: 18, far: 150 },
    lighting: { keyColorTempK: 3800, keyIntensity: 2.2, fillColorTempK: 5200, fillIntensity: 0.45,
      ambientIntensity: 0.38, hemisphereSky: '#c98a6a', hemisphereGround: '#40231d', exposure: 0.95 } },
  { id: 'cursed_forest', nameKo: '저주받은 숲', act: 1,
    floor: surf('mossy_forest_floor', '#33402a', 0.96, 0, 1.2, 1.2, 0.25, [18, 18]),
    wall: surf('gnarled_bark', '#43332a', 0.92, 0, 1.6, 1.25, 0.22, [5, 8]),
    fog: { color: '#4c5e4e', density: 0.032, near: 10, far: 110 },
    lighting: { keyColorTempK: 4800, keyIntensity: 1.7, fillColorTempK: 6800, fillIntensity: 0.5,
      ambientIntensity: 0.42, hemisphereSky: '#9db8a0', hemisphereGround: '#2c3324', exposure: 0.9 } },
  { id: 'catacombs', nameKo: '카타콤', act: 1,
    floor: surf('catacomb_flagstone', '#4a474e', 0.78, 0.03, 1.3, 1.3, 0.3, [10, 10]),
    wall: surf('bone_inlaid_stone', '#5c554b', 0.86, 0, 1.1, 1.35, 0.25, [7, 4]),
    fog: { color: '#232228', density: 0.045, near: 6, far: 80 },
    lighting: { keyColorTempK: 2700, keyIntensity: 1.9, fillColorTempK: 4200, fillIntensity: 0.35,
      ambientIntensity: 0.22, hemisphereSky: '#4a4a58', hemisphereGround: '#1e1c20', exposure: 0.85 } },
  { id: 'act2_harbor_fortress', nameKo: '2막 항구 요새', act: 2,
    floor: surf('harbor_salt_stone', '#71685c', 0.7, 0.02, 1.0, 0.95, 0.65, [14, 14]),
    wall: surf('fortress_rampart_stone', '#7d766b', 0.84, 0.01, 1.2, 1.0, 0.5, [9, 6]),
    fog: { color: '#a9bcc2', density: 0.012, near: 30, far: 220 },
    lighting: { keyColorTempK: 5200, keyIntensity: 2.4, fillColorTempK: 8000, fillIntensity: 0.8,
      ambientIntensity: 0.5, hemisphereSky: '#c4dbe8', hemisphereGround: '#5c554a', exposure: 1.0 } },
].map((p) => Object.freeze(p)));

export function validateCatalog(raw) {
  const snap = snapshot(raw);
  if (!snap.ok) return { ok: false, errors: ['polluted-input'] };
  const list = snap.value;
  const errors = [];
  if (!Array.isArray(list) || list.length === 0) return { ok: false, errors: ['empty-catalog'] };
  const seen = new Set();
  for (const p of list) {
    const v = validatePreset(p);
    if (!v.ok) errors.push(...v.errors.map((e) => `${p && p.id}:${e}`));
    if (p && typeof p.id === 'string') {
      if (seen.has(p.id)) errors.push(`duplicate:${p.id}`);
      seen.add(p.id);
    }
  }
  for (const id of BIOME_IDS) if (!seen.has(id)) errors.push(`missing-required:${id}`);
  return { ok: errors.length === 0, errors };
}

export function getPreset(id) {
  if (typeof id !== 'string' || !BIOME_SET.has(id)) return null;
  return BIOME_PBR_PRESETS.find((p) => p.id === id) || null;
}

export function listPresets(act) {
  if (act === undefined) return [...BIOME_PBR_PRESETS];
  if (act !== 1 && act !== 2) return [];
  return BIOME_PBR_PRESETS.filter((p) => p.act === act);
}

const hexLerp = (a, b, t) => {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const lerp = (a, b, t) => a + (b - a) * t;

// 바이옴 전환 보간 계획: t는 [0,1]만 허용, 범위 밖/오염 입력은 fail-closed.
export function planBiomeTransition(fromId, toId, t) {
  const from = getPreset(fromId);
  const to = getPreset(toId);
  if (!from || !to) return { ok: false, errors: ['unregistered-biome'] };
  if (typeof t !== 'number' || !Number.isFinite(t) || t < 0 || t > 1) {
    return { ok: false, errors: ['t-out-of-range'] };
  }
  return {
    ok: true,
    fromId, toId, t,
    fog: { color: hexLerp(from.fog.color, to.fog.color, t),
      density: lerp(from.fog.density, to.fog.density, t),
      near: lerp(from.fog.near, to.fog.near, t), far: lerp(from.fog.far, to.fog.far, t) },
    lighting: { keyColorTempK: Math.round(lerp(from.lighting.keyColorTempK, to.lighting.keyColorTempK, t)),
      keyIntensity: lerp(from.lighting.keyIntensity, to.lighting.keyIntensity, t),
      exposure: lerp(from.lighting.exposure, to.lighting.exposure, t) },
    floorMaterialId: t < 0.5 ? from.floor.materialId : to.floor.materialId,
    wallMaterialId: t < 0.5 ? from.wall.materialId : to.wall.materialId,
  };
}
