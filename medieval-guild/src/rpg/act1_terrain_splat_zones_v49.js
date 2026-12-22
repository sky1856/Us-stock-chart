// HHH2 — 1막 지형 스플랫 구역 가중치 (v4.9 연동용 순수 데이터/로직)
// 아르덴 성~들판~카타콤 입구, 4채널: 돌길(stone)·잔디(grass)·진흙(mud)·물가(shore)
// 좌표/반경/가중치는 테스트 가설이며 본편 지형 통합·실기기 렌더는 미검증이다.
export const VERIFICATION_LEVELS = Object.freeze({ module: 'module-qa-only', integration: 'not-verified', device: 'not-verified' });
export const SPLAT_CHANNELS = Object.freeze(['stone', 'grass', 'mud', 'shore']);
export const CHANNEL_LABELS_KO = Object.freeze({ stone: '돌길', grass: '잔디', mud: '진흙', shore: '물가' });
export const ZONE_REGIONS = Object.freeze(['castle', 'field', 'catacombs']);
export const MAX_COORD = 1000;
export const MAX_RADIUS = 200;
export const MAX_FALLOFF = 100;
export const MAX_GRID_CELLS = 65536;
const ZONE_IDS = Object.freeze(['arden_castle_court', 'arden_gate_road', 'field_road', 'blood_meadow', 'mud_flats', 'riverbank', 'catacombs_approach', 'catacombs_entrance']);
function zone(id, nameKo, region, x, z, radius, falloff, stone, grass, mud, shore) {
  return Object.freeze({ id, nameKo, region, center: Object.freeze({ x, z }), radius, falloff, weights: Object.freeze({ stone, grass, mud, shore }) });
}
export const TERRAIN_SPLAT_ZONES = Object.freeze([
  zone('arden_castle_court', '아르덴 성 안뜰', 'castle', 0, 0, 28, 10, 0.85, 0.10, 0.05, 0),
  zone('arden_gate_road', '아르덴 성문 길', 'castle', 0, 34, 20, 12, 0.70, 0.20, 0.10, 0),
  zone('field_road', '들판 길', 'field', 8, 68, 24, 16, 0.35, 0.45, 0.20, 0),
  zone('blood_meadow', '피의 초원', 'field', -28, 88, 26, 16, 0.05, 0.80, 0.10, 0.05),
  zone('mud_flats', '진흙 벌판', 'field', 28, 106, 24, 16, 0.05, 0.25, 0.65, 0.05),
  zone('riverbank', '강가 물가', 'field', 0, 126, 22, 14, 0.10, 0.20, 0.20, 0.50),
  zone('catacombs_approach', '카타콤 접근로', 'catacombs', 0, 154, 20, 12, 0.55, 0.15, 0.30, 0),
  zone('catacombs_entrance', '카타콤 입구', 'catacombs', 0, 176, 16, 10, 0.80, 0.05, 0.15, 0),
]);
const ZONE_BY_ID = new Map(TERRAIN_SPLAT_ZONES.map((z) => [z.id, z]));
function snapshot(value, depth = 0) {
  if (depth > 6) return { ok: false, reason: 'too-deep' };
  if (value === null || typeof value !== 'object') return { ok: true, value };
  if (Array.isArray(value)) {
    if (Object.keys(value).length !== value.length) return { ok: false, reason: 'sparse-array' };
    const out = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (!d || !('value' in d)) return { ok: false, reason: 'accessor' };
      const s = snapshot(d.value, depth + 1);
      if (!s.ok) return s;
      out.push(s.value);
    }
    return { ok: true, value: out };
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { ok: false, reason: 'not-plain-object' };
  const out = {};
  for (const key of Object.getOwnPropertyNames(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !('value' in d)) return { ok: false, reason: 'accessor' };
    if (!d.enumerable) continue;
    const s = snapshot(d.value, depth + 1);
    if (!s.ok) return s;
    out[key] = s.value;
  }
  return { ok: true, value: out };
}
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const hasKorean = (v) => typeof v === 'string' && /[가-힣]/.test(v) && v.length >= 2 && v.length <= 40;
export function validateWeights(weights) {
  const s = snapshot(weights);
  if (!s.ok) return { ok: false, reason: s.reason };
  const w = s.value;
  if (!w || typeof w !== 'object' || Array.isArray(w)) return { ok: false, reason: 'weights-shape' };
  const keys = Object.keys(w);
  if (keys.length !== SPLAT_CHANNELS.length || !SPLAT_CHANNELS.every((c) => keys.includes(c))) return { ok: false, reason: 'weights-channels' };
  let sum = 0;
  for (const c of SPLAT_CHANNELS) {
    if (!isFiniteNum(w[c]) || w[c] < 0 || w[c] > 1) return { ok: false, reason: 'weights-range' };
    sum += w[c];
  }
  if (Math.abs(sum - 1) > 1e-6) return { ok: false, reason: 'weights-sum', sum };
  return { ok: true, weights: w, sum };
}
export function validateZone(input) {
  const s = snapshot(input);
  if (!s.ok) return { ok: false, reason: s.reason };
  const z = s.value;
  if (!z || typeof z !== 'object' || Array.isArray(z)) return { ok: false, reason: 'zone-shape' };
  if (!ZONE_IDS.includes(z.id)) return { ok: false, reason: 'zone-id' };
  if (!hasKorean(z.nameKo)) return { ok: false, reason: 'zone-name' };
  if (!ZONE_REGIONS.includes(z.region)) return { ok: false, reason: 'zone-region' };
  const c = z.center;
  if (!c || typeof c !== 'object' || Array.isArray(c)) return { ok: false, reason: 'center-shape' };
  if (!isFiniteNum(c.x) || !isFiniteNum(c.z) || Math.abs(c.x) > MAX_COORD || Math.abs(c.z) > MAX_COORD) return { ok: false, reason: 'center-range' };
  if (!isFiniteNum(z.radius) || z.radius <= 0 || z.radius > MAX_RADIUS) return { ok: false, reason: 'radius-range' };
  if (!isFiniteNum(z.falloff) || z.falloff < 0 || z.falloff > MAX_FALLOFF) return { ok: false, reason: 'falloff-range' };
  const wv = validateWeights(z.weights);
  if (!wv.ok) return wv;
  if ((z.region === 'castle' || z.id === 'catacombs_entrance') && z.weights.stone < 0.5) return { ok: false, reason: 'stone-dominance' };
  if (z.id !== 'riverbank' && z.weights.shore > 0.1) return { ok: false, reason: 'shore-placement' };
  if (z.id === 'riverbank' && z.weights.shore < 0.4) return { ok: false, reason: 'shore-dominance' };
  return { ok: true, zone: z };
}
export function validateCatalog(catalog = TERRAIN_SPLAT_ZONES) {
  const s = snapshot(catalog);
  if (!s.ok) return { ok: false, reason: s.reason };
  const list = s.value;
  if (!Array.isArray(list) || list.length !== ZONE_IDS.length) return { ok: false, reason: 'catalog-size' };
  const seen = new Set(); const centers = new Set();
  for (const z of list) {
    const v = validateZone(z);
    if (!v.ok) return v;
    if (seen.has(z.id)) return { ok: false, reason: 'catalog-duplicate' };
    seen.add(z.id);
    const key = `${z.center.x},${z.center.z}`;
    if (centers.has(key)) return { ok: false, reason: 'catalog-center-duplicate' };
    centers.add(key);
  }
  if (!ZONE_IDS.every((id) => seen.has(id))) return { ok: false, reason: 'catalog-missing' };
  return { ok: true, count: list.length };
}
export function getZone(id) {
  if (typeof id !== 'string' || !ZONE_BY_ID.has(id)) return null;
  return ZONE_BY_ID.get(id);
}
export function listZones(region) {
  if (region === undefined) return [...TERRAIN_SPLAT_ZONES];
  if (!ZONE_REGIONS.includes(region)) return [];
  return TERRAIN_SPLAT_ZONES.filter((z) => z.region === region);
}
function roundWeights(raw) {
  const rounded = {}; let sum = 0; let largest = SPLAT_CHANNELS[0];
  for (const c of SPLAT_CHANNELS) {
    rounded[c] = Math.round(raw[c] * 1e6) / 1e6;
    sum += rounded[c];
    if (rounded[c] > rounded[largest]) largest = c;
  }
  rounded[largest] = Math.round((rounded[largest] + (1 - sum)) * 1e6) / 1e6;
  return rounded;
}
export function dominantChannel(weights) {
  const v = validateWeights(weights);
  if (!v.ok) return null;
  let best = SPLAT_CHANNELS[0];
  for (const c of SPLAT_CHANNELS) if (v.weights[c] > v.weights[best]) best = c;
  return best;
}
export function sampleSplat(input) {
  const s = snapshot(input);
  if (!s.ok) return { ok: false, reason: s.reason, weights: null };
  const p = s.value;
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, reason: 'point-shape', weights: null };
  if (!isFiniteNum(p.x) || !isFiniteNum(p.z) || Math.abs(p.x) > MAX_COORD || Math.abs(p.z) > MAX_COORD) return { ok: false, reason: 'point-range', weights: null };
  const raw = { stone: 0, grass: 0, mud: 0, shore: 0 };
  let totalInfluence = 0; const contributing = [];
  for (const z of TERRAIN_SPLAT_ZONES) {
    const dist = Math.hypot(p.x - z.center.x, p.z - z.center.z);
    let influence;
    if (dist <= z.radius) influence = 1;
    else if (z.falloff > 0 && dist < z.radius + z.falloff) {
      const t = 1 - (dist - z.radius) / z.falloff;
      influence = t * t * (3 - 2 * t);
    } else influence = 0;
    if (influence <= 0) continue;
    contributing.push(z.id);
    totalInfluence += influence;
    for (const c of SPLAT_CHANNELS) raw[c] += z.weights[c] * influence;
  }
  if (totalInfluence === 0) return { ok: true, covered: false, contributing, weights: { stone: 0, grass: 1, mud: 0, shore: 0 }, dominant: 'grass' };
  for (const c of SPLAT_CHANNELS) raw[c] /= totalInfluence;
  const weights = roundWeights(raw);
  return { ok: true, covered: true, contributing, weights, dominant: dominantChannel(weights) };
}
export function planSplatGrid(input) {
  const s = snapshot(input);
  if (!s.ok) return { ok: false, reason: s.reason };
  const g = s.value;
  if (!g || typeof g !== 'object' || Array.isArray(g)) return { ok: false, reason: 'grid-shape' };
  const { minX, maxX, minZ, maxZ, cols, rows } = g;
  for (const v of [minX, maxX, minZ, maxZ]) if (!isFiniteNum(v) || Math.abs(v) > MAX_COORD) return { ok: false, reason: 'grid-bounds' };
  if (maxX <= minX || maxZ <= minZ) return { ok: false, reason: 'grid-bounds' };
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols > 512 || rows > 512) return { ok: false, reason: 'grid-size' };
  if (cols * rows > MAX_GRID_CELLS) return { ok: false, reason: 'grid-capacity' };
  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = cols === 1 ? (minX + maxX) / 2 : minX + ((maxX - minX) * c) / (cols - 1);
    const z = rows === 1 ? (minZ + maxZ) / 2 : minZ + ((maxZ - minZ) * r) / (rows - 1);
    const sample = sampleSplat({ x, z });
    cells.push({ x, z, weights: sample.weights, dominant: sample.dominant, covered: sample.covered });
  }
  return { ok: true, cols, rows, channels: [...SPLAT_CHANNELS], cells };
}
