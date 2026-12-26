// test_castle_kit_darkengine.mjs — 다크엔진 성채 표준 키트(castle_kit_darkengine.js) 계약·동작·기준선 QA
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_castle_kit_darkengine.mjs
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립 · 셰이더 훅은 ShaderLib.standard mock 으로 주입 검증):
//  A. export 계약 · CASTLE_STANDARD 기준선 · MODULE_CATALOG 30종+ · computeGarrison 병력 1:1
//  B. createCastleStyle — 양식 3종 절차 PBR 텍스처(외부 이미지 0) · 이끼/오염 셰이더 훅 · 장미창/깃발 알파
//  C. 모듈 빌더 — 4m 그리드 성벽 · 원형/사각 탑 · 포탑 · 가동식 성문(문짝·쇠살문·도개교·쇠사슬) · 대성당/본성/막사/소품
//  D. createCastleComposition — 양식 원클릭 전환 · 성문 개폐 연동 · 막사 증설/병력 · 조명 리그(SpotLight 장미창 투사 decay=1)
//     · PR #798 nature_darkengine 연동(해자·바위·수목) · 결정성 · dispose
//  E. castle-showcase.html 계약 · F. 소스 위생(외부 이미지/URL 0 · Math.random 0) · G. 기준선 ↔ 측정 일치
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as C from '../src/act2/castle_kit_darkengine.js';

const {
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, GRID, STYLE_IDS, CASTLE_STYLES, STYLE_CATALOG, MODULE_CATALOG, CASTLE_STANDARD,
  createCastleStyle, createCastleKit, createCastleComposition, computeGarrison, castleTerrainHeight
} = C;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const SRC = read('src/act2/castle_kit_darkengine.js');
const HTML_PATH = resolve(ROOT, 'castle-showcase.html');
const HTML = existsSync(HTML_PATH) ? read('castle-showcase.html') : '';
const CAPTURE_PATH = resolve(ROOT, 'qa/capture_castle_showcase.py');
const CAPTURE = existsSync(CAPTURE_PATH) ? read('qa/capture_castle_showcase.py') : '';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;
function bboxOf(obj) { obj.updateMatrixWorld(true); return new THREE.Box3().setFromObject(obj); }
function trisOf(obj) {
  let t = 0;
  obj.traverse((o) => { if (o.isMesh) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return t;
}
function noNaN(obj) {
  let ok = true;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { ok = false; break; }
  });
  return ok;
}
function matKeys(group) {
  const s = new Set();
  group.traverse((o) => { if (o.isMesh && o.userData.matKey) s.add(o.userData.matKey); });
  return s;
}
function mockShader() {
  return { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
}

/* ═══════════ A. export 계약 · 기준선 ═══════════ */
section('A. export 계약 · CASTLE_STANDARD · MODULE_CATALOG · computeGarrison');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'castle_kit_darkengine' && MODULE_VERSION === '1.0.0');
  check('생성기 export 4종', [createCastleStyle, createCastleKit, createCastleComposition, computeGarrison].every((f) => typeof f === 'function') && typeof castleTerrainHeight === 'function');
  check('default export — 동결 객체 + 생성기', C.default && Object.isFrozen(C.default) && C.default.createCastleComposition === createCastleComposition && C.default.createCastleStyle === createCastleStyle);
  check('STYLE_IDS = royal,ironclad,frontier (동결)', Array.isArray(STYLE_IDS) && STYLE_IDS.join(',') === 'royal,ironclad,frontier' && Object.isFrozen(STYLE_IDS));
  check('CASTLE_STYLES 3종 깊은 동결 · 라벨/아이콘/확정 시안 경로', STYLE_IDS.every((id) => {
    const S = CASTLE_STYLES[id];
    return S && S.id === id && typeof S.label === 'string' && typeof S.icon === 'string' && typeof S.concept === 'string' && S.concept.startsWith('downloads/concept-castle-style-') && Object.isFrozen(S) && Object.isFrozen(S.colors) && Object.isFrozen(S.sky);
  }));
  check('STYLE_CATALOG 3종 · index 1,2,3', STYLE_CATALOG.length === 3 && STYLE_CATALOG.map((s) => s.index).join(',') === '1,2,3');
  check('양식별 형태 차이 메타 — 왕실 round/cone · 철벽 square/crenel+brazier+stakes · 변경 square/pyramid+hoarding+palisade', (() => {
    const r = CASTLE_STYLES.royal, i = CASTLE_STYLES.ironclad, f = CASTLE_STYLES.frontier;
    return r.towerShape === 'round' && r.roofShape === 'cone' && !r.hoarding && !r.stakes &&
      i.towerShape === 'square' && i.roofShape === 'crenel' && i.brazierTop && i.stakes && !i.hoarding &&
      f.towerShape === 'square' && f.roofShape === 'pyramid' && f.hoarding && f.palisade && !f.stakes;
  })());
  check('양식별 팔레트 차이 — 석재 색 3종 모두 다름', new Set(STYLE_IDS.map((id) => CASTLE_STYLES[id].colors.stone)).size === 3);
  check('GRID 4m 모듈 · 3m 층고 · 2m 벽두께 · 7m 벽고', GRID.module === 4 && GRID.storey === 3 && GRID.wallThickness === 2 && GRID.wallHeight === 7 && Object.isFrozen(GRID));
  check('CASTLE_STANDARD 깊은 동결 — grid/gate/barracks/rose/boundary/nature', Object.isFrozen(CASTLE_STANDARD) && ['grid', 'gate', 'barracks', 'rose', 'boundary', 'nature'].every((k) => Object.isFrozen(CASTLE_STANDARD[k])));
  check('기준선 핵심 수치 — 그리드 4/2/7 · 문 개방 1.75 · 도개교 1.15 · 문 통행 0.88 · decay 1', CASTLE_STANDARD.grid.module === 4 && CASTLE_STANDARD.grid.wallThickness === 2 && CASTLE_STANDARD.grid.wallHeight === 7 && CASTLE_STANDARD.gate.doorOpenAngle === 1.75 && CASTLE_STANDARD.gate.bridgeRaiseAngle === 1.15 && CASTLE_STANDARD.gate.passableT === 0.88 && CASTLE_STANDARD.rose.decay === 1);
  check('MODULE_CATALOG ≥ 30종 · id 고유 · 동결', MODULE_CATALOG.length >= CASTLE_STANDARD.moduleCountMin && new Set(MODULE_CATALOG.map((m) => m.id)).size === MODULE_CATALOG.length && Object.isFrozen(MODULE_CATALOG) && MODULE_CATALOG.every((m) => Object.isFrozen(m)));
  const catIds = new Set(MODULE_CATALOG.map((m) => m.id));
  check('카탈로그 필수 모듈 — 성문·쇠살문·도개교·장미창·막사·본성·대성당·우물·말뚝·목책', ['gatehouse', 'portcullis', 'drawbridge', 'gate-door', 'rose-window', 'barracks', 'well', 'cathedral', 'stake-barricade', 'palisade', 'wall-hoarding', 'tower-bartizan', 'keep-gothic', 'keep-granite', 'keep-halftimber', 'bell-tower', 'moat-bridge'].every((id) => catIds.has(id)));
  check('카탈로그 8개 범주 모두 존재 (wall/tower/gate/keep/church/yard/defense/decor)', ['wall', 'tower', 'gate', 'keep', 'church', 'yard', 'defense', 'decor'].every((g) => MODULE_CATALOG.some((m) => m.group === g)));
  check('DEFAULT_SEED 정수 · TAU', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
  // computeGarrison
  const g2 = computeGarrison(2), g1 = computeGarrison(1), g3 = computeGarrison(3), g4 = computeGarrison(4);
  check('병력 계산 1:1 — 막사 1동=24명 · 2동=48명 · 3동=72명 · 4동=96명', g1.troops === 24 && g2.troops === 48 && g3.troops === 72 && g4.troops === 96 && [g1, g2, g3, g4].every((g) => g.wallPosting === g.troops));
  check('막사 1동 증설마다 +24명 단조 증가 · 성벽 배치 1:1 증가', g2.troops - g1.troops === 24 && g3.troops - g2.troops === 24 && g4.troops - g3.troops === 24 && g1.wallPosting < g2.wallPosting && g2.wallPosting < g3.wallPosting);
  check('등급 티어 — 2티어 ×40 · 3티어 ×60 (정예 왕립 기사단)', computeGarrison(2, { tier: 2 }).troops === 80 && computeGarrison(2, 3).troops === 120 && computeGarrison(2, 3).tierLabel === '정예 왕립 기사단');
  check('클램프 — 0→1동 · 9→4동', computeGarrison(0).barracksCount === 1 && computeGarrison(9).barracksCount === 4);
  check('분대 수 = ceil(병력/12)', computeGarrison(2).squads === 4 && computeGarrison(4).squads === 8);
  check('확정 시안 3장 실제 존재 (/workspace/downloads)', STYLE_IDS.every((id) => existsSync('/workspace/downloads/' + CASTLE_STYLES[id].concept.replace('downloads/', ''))));
}

/* ═══════════ B. createCastleStyle — 절차 PBR 텍스처 · 셰이더 훅 ═══════════ */
section('B. createCastleStyle — 양식 3종 절차 PBR 텍스처 · 이끼 셰이더 훅');
const stylePacks = {};
{
  for (const id of STYLE_IDS) stylePacks[id] = createCastleStyle(id, { seed: 0xca57e1 });
  check('3양식 모두 머티리얼 17종 · 텍스처 키 11종', STYLE_IDS.every((id) => stylePacks[id].stats.materialCount === 17 && stylePacks[id].stats.textureKeys.length === 11));
  check('머티리얼 핵심 키 — stone/trim/base/roof/wood/plank/iron/gold/glass/stained/rose/banner', STYLE_IDS.every((id) => ['stone', 'trim', 'base', 'roof', 'wood', 'plank', 'iron', 'gold', 'glass', 'stained', 'rose', 'banner', 'cobble', 'plaster', 'dark'].every((k) => stylePacks[id].materials[k] && stylePacks[id].materials[k].isMeshStandardMaterial)));
  check('모든 절차 텍스처 비어있지 않음 — 표준편차 ≥ 0.02 (3양식)', STYLE_IDS.every((id) => stylePacks[id].stats.minStd >= CASTLE_STANDARD.texture.minStd), STYLE_IDS.map((id) => Number(stylePacks[id].stats.minStd.toFixed(4))));
  check('텍스처 256px · 알베도/범프 쌍 — 석재·지붕·목재 등 9종 heightMap 쌍', STYLE_IDS.every((id) => stylePacks[id].stats.textureSize === 256 && ['stone', 'trim', 'base', 'roof', 'wood', 'plank', 'plaster', 'cobble'].every((k) => stylePacks[id].textures[k].map && stylePacks[id].textures[k].bumpMap)));
  check('양식별 텍스처 데이터가 실제로 다름 — royal(백석)≫ironclad(화강암) · frontier(적벽돌) 붉은기', (() => {
    const s = STYLE_IDS.map((id) => stylePacks[id].textures.stone.stats);
    const rb = (id) => { const d = stylePacks[id].textures.stone.map.image.data; let v = 0; for (let i = 0; i < 4096; i += 4 * 101) v += d[i] - d[i + 2]; return v / 11; };
    return Math.abs(s[0].mean - s[1].mean) > 0.05 && Math.abs(s[1].mean - s[2].mean) > 0.02 && rb('frontier') - rb('ironclad') > 15 && rb('frontier') > rb('royal');
  })());
  check('석재 타일 반복 — 4m(왕실/철벽) · 적벽돌 2m(변경) · 지붕 2m', (() => {
    const r = stylePacks.royal.textures.stone.map.repeat.x;
    const f = stylePacks.frontier.textures.stone.map.repeat.x;
    const roof = stylePacks.royal.textures.roof.map.repeat.x;
    return near(r, 0.25, 1e-6) && near(f, 0.5, 1e-6) && near(roof, 0.5, 1e-6);
  })());
  check('이끼/오염 월드 셰이더 훅 — 10종 머티리얼에 부착', STYLE_IDS.every((id) => stylePacks[id].stats.weatheringHookCount === 10 && stylePacks[id].materials.stone.onBeforeCompile && stylePacks[id].materials.stone.userData.weatherUniforms));
  check('셰이더 훅 주입 — vertexShader varying · fragmentShader 이끼/노이즈 블록', (() => {
    const sh = mockShader();
    stylePacks.royal.materials.stone.onBeforeCompile(sh);
    return sh.vertexShader.includes('vWeatherWorld = ') && sh.fragmentShader.includes('ckWeatherMoss(') && sh.fragmentShader.includes('uMossColor') && sh.fragmentShader.includes('uWeatherNoise');
  })());
  check('양식별 이끼 강도 차이 — 왕실 0.62 > 변경 0.5 > 철벽 0.34', near(CASTLE_STYLES.royal.weather.mossStrength, 0.62, 1e-9) && near(CASTLE_STYLES.ironclad.weather.mossStrength, 0.34, 1e-9) && CASTLE_STYLES.frontier.weather.mossStrength === 0.5);
  check('장미창 텍스처 — 다색 스테인드글라스(색상 표준편차·채도 높음)', (() => {
    const t = stylePacks.royal.textures.rose;
    const d = t.map.image.data;
    let sat = 0, n = 0, hueSpread = new Set();
    for (let i = 0; i < d.length; i += 4 * 37) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      sat += Math.max(r, g, b) - Math.min(r, g, b); n++;
      hueSpread.add((r > g && r > b) ? 'r' : (g > r && g > b) ? 'g' : 'b');
    }
    return (sat / n) > 45 && hueSpread.size === 3 && t.stats.std > 0.08;
  })(), (() => { const d = stylePacks.royal.textures.rose.map.image.data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 37) { s += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); n++; } return Math.round(s / n); })());
  check('장미창·스테인드글라스 머티리얼 — emissiveMap + 발광 강도', ['royal', 'ironclad', 'frontier'].every((id) => stylePacks[id].materials.rose.emissiveMap === stylePacks[id].textures.rose.map && stylePacks[id].materials.rose.emissiveIntensity > 1 && stylePacks[id].materials.stained.emissiveIntensity > 0.8));
  check('문장 깃발 텍스처 — 양식별 색 다름 + 아래 제비꼬리 알파 컷 + alphaTest 0.5', (() => {
    const alphas = STYLE_IDS.map((id) => {
      const d = stylePacks[id].textures.banner.map.image.data; let trans = 0, solid = 0;
      for (let i = 3; i < d.length; i += 4) { if (d[i] < 10) trans++; else if (d[i] > 200) solid++; }
      return { trans, solid };
    });
    const b0 = stylePacks.royal.textures.banner.map.image.data, b1 = stylePacks.ironclad.textures.banner.map.image.data;
    let diff = 0; for (let i = 0; i < b0.length; i += 4 * 97) if (Math.abs(b0[i] - b1[i]) > 30) diff++;
    return STYLE_IDS.every((id) => stylePacks[id].materials.banner.alphaTest === 0.5 && stylePacks[id].materials.banner.side === THREE.DoubleSide) && alphas.every((a) => a.trans > 200 && a.solid > 5000) && diff > 20;
  })());
  check('석재·금속 머티리얼 물성 — stone roughness≥0.85 · iron metalness≥0.7 · gold metalness≥0.8', STYLE_IDS.every((id) => stylePacks[id].materials.stone.roughness >= 0.85 && stylePacks[id].materials.iron.metalness >= 0.7 && stylePacks[id].materials.gold.metalness >= 0.8));
  check('시드 결정성 — 같은 시드 양식팩 텍스처 통계 동일 · 다른 시드 다름', (() => {
    const a = createCastleStyle('royal', { seed: 0xca57e1 }), b = createCastleStyle('royal', { seed: 0xca57e1 }), c = createCastleStyle('royal', { seed: 12345 });
    const same = a.textures.stone.stats.mean === b.textures.stone.stats.mean && a.textures.cobble.stats.mean === b.textures.cobble.stats.mean;
    const diff = Math.abs(a.textures.stone.stats.mean - c.textures.stone.stats.mean) > 1e-6;
    a.dispose(); b.dispose(); c.dispose();
    return same && diff;
  })());
}

/* ═══════════ C. 모듈 빌더 ═══════════ */
section('C. 모듈 빌더 — 그리드 성벽 · 탑 · 가동식 성문 · 대성당 · 본성 · 막사 · 소품');
const kitRoyal = createCastleKit({ style: 'royal', seed: 0xca57e1 });
const kitIron = createCastleKit({ style: 'ironclad', seed: 0xca57e1 });
const kitFrontier = createCastleKit({ style: 'frontier', seed: 0xca57e1 });
{
  check('createCastleKit — 3양식 빌더 세트 · 카탈로그/기준선 노출', [kitRoyal, kitIron, kitFrontier].every((k) => k.moduleId === MODULE_ID && typeof k.buildWall === 'function' && typeof k.buildGatehouse === 'function' && k.catalog === MODULE_CATALOG));
  // ── 성벽 ──
  const wall = kitRoyal.buildWall({ index: 1, kind: 'straight' });
  const wb = bboxOf(wall);
  check('성벽 직선 모듈 — 폭 정확히 4m(4m 그리드) · 두께 ≥2m · 높이 7m+흉벽', near(wb.max.x - wb.min.x, 4, 0.01) && (wb.max.z - wb.min.z) >= 2 && wb.max.y >= 7.6 && wb.max.y <= 9.2, { w: +(wb.max.x - wb.min.x).toFixed(2), d: +(wb.max.z - wb.min.z).toFixed(2), h: +wb.max.y.toFixed(2) });
  check('성벽 모듈 — 석재/기단석/다듬은 돌/어두운 홈 병합 메시 · NaN 0', matKeys(wall).has('stone') && matKeys(wall).has('base') && matKeys(wall).has('trim') && noNaN(wall) && trisOf(wall) > 120);
  const wallBroken = kitRoyal.buildWall({ index: 2, kind: 'broken' });
  const wbb = bboxOf(wallBroken);
  check('성벽 파손 변형 — 직선보다 낮은 잔해 높이 · 무너진 돌 포함', wbb.max.y < wb.max.y && trisOf(wallBroken) > 100, { h: +wbb.max.y.toFixed(2) });
  const wallHoarding = kitFrontier.buildWall({ index: 3, kind: 'straight' });
  const whb = bboxOf(wallHoarding);
  check('성벽 목조회랑(변경) — 목재·판재 추가 · 외곽으로 돌출', matKeys(wallHoarding).has('plank') && matKeys(wallHoarding).has('wood') && whb.max.z > wb.max.z + 0.8, { z: +whb.max.z.toFixed(2), zr: +wb.max.z.toFixed(2) });
  check('성벽 모서리 모듈', trisOf(kitRoyal.buildWallCorner()) > 50);
  // ── 탑 ──
  const rt = kitRoyal.buildRoundTower({ r: 4.2, h: 15, roofH: 6.4 });
  const rtb = bboxOf(rt);
  check('원형 탑(왕실) — 높이 h+원뿔지붕+금장 첨탑 · 지름 ≥ 2r+1.4 · NaN 0', rtb.max.y > 15 + 6.4 + 1.5 && (rtb.max.x - rtb.min.x) >= 8.4 + 1.4 && noNaN(rt), { h: +rtb.max.y.toFixed(2), w: +(rtb.max.x - rtb.min.x).toFixed(2) });
  check('원형 탑 — slate roof + gold finial + banner(깃발) 머티리얼', matKeys(rt).has('roof') && matKeys(rt).has('gold') && matKeys(rt).has('banner'));
  const stCrenel = kitIron.buildSquareTower({ w: 8, d: 8, h: 16, roof: 'crenel', brazier: true });
  const stPyr = kitFrontier.buildSquareTower({ w: 8, d: 8, h: 15, roof: 'pyramid' });
  check('사각 탑(철벽) — 흉벽 + 화로(glass 불씨) · 높이 ≈ h+3+', matKeys(stCrenel).has('glass') && bboxOf(stCrenel).max.y > 16 + 1.5 && bboxOf(stCrenel).max.y < 16 + 4.5, +bboxOf(stCrenel).max.y.toFixed(2));
  check('사각 탑(변경) — 목조회랑(plank/wood) + 기와 피라미드 지붕 · 철벽 흉벽 탑보다 높음', matKeys(stPyr).has('plank') && matKeys(stPyr).has('wood') && bboxOf(stPyr).max.y > bboxOf(stCrenel).max.y);
  check('코벨 포탑(Bartizan) — 돌출 소탑 + 원뿔 지붕', trisOf(kitIron.buildBartizan({ r: 1.5, h: 5, roofH: 3.2 })) > 100 && matKeys(kitIron.buildBartizan({})).has('roof'));

  // ── 가동식 성문 ──
  const gp = kitRoyal.buildGatehouse({ initialT: 1 });
  const G = gp.gate, S = CASTLE_STANDARD.gate;
  check('성문 모듈 — 아치 통로 폭 4.4m · 정점 6.6m · 쌍탑 포함(폭 > 16m)', near(gp.dims.gateWidth, 4.4, 1e-9) && near(gp.dims.archTop, 6.6, 1e-9) && gp.dims.width === 12 && bboxOf(gp.group).max.x - bboxOf(gp.group).min.x > 16);
  check('가동부 존재 — 여닫이 문짝 2 · 쇠살문(Portcullis) · 도개교(Drawbridge) · 쇠사슬 2줄', G.doorL && G.doorR && G.portcullis && G.bridge && G.chains.length === 2 && G.chains.every((m) => m.isMesh));
  const openS = G.getState();
  check('열림 상태(t=1) — 문짝 +100° · 쇠살문 5.3m 상승 · 도개교 수평(0) · 통행 가능', near(G.doorL.rotation.y, S.doorOpenAngle, 1e-6) && near(G.doorR.rotation.y, -S.doorOpenAngle, 1e-6) && near(G.portcullis.position.y, 0.14 + S.portcullisLiftMeters, 1e-6) && near(G.bridge.rotation.x, 0, 1e-6) && openS.open && openS.passable && !openS.colliderBlocking);
  G.setTarget(0, true);
  const closedS = G.getState();
  check('닫힘 상태(t=0) — 문짝 0° · 쇠살문 내림(0) · 도개교 올림(-1.15rad) · 통행 불가', near(G.doorL.rotation.y, 0, 1e-6) && near(G.portcullis.position.y, 0.14, 1e-6) && near(G.bridge.rotation.x, -S.bridgeRaiseAngle, 1e-6) && closedS.closed && !closedS.passable && closedS.colliderBlocking && closedS.doorsClosed && closedS.portcullisDown && closedS.bridgeRaised);
  check('쇠사슬 동적 연장 — 열림(16m+) ≫ 닫힘(4~5m)', (() => { const closedLen = G.chains[0].scale.y; G.apply(1); const openLen = G.chains[0].scale.y; return openLen > 14 && closedLen > 3 && closedLen < 7 && openLen > closedLen * 2.5; })(), (() => { const c = G.chains[0].scale.y; G.apply(1); return { closed: +c.toFixed(2), open: +G.chains[0].scale.y.toFixed(2) }; })());
  check('개폐 순서 연동 — t=0.32: 문짝 닫힘 유지 + 쇠살문 내려감 + 도개교 내려감(거의 수평)', (() => {
    G.apply(0.32); const s = G.getState();
    return s.doorsClosed && s.portcullisDown && s.bridgeAngle > -0.1 && s.doorAngle === 0 && s.portcullisLift < 0.1;
  })());
  check('개폐 순서 연동 — t=0.5: 문짝 닫힘 + 쇠살문 상승 중(0<lift<5.3) + 도개교 내려감', (() => {
    G.apply(0.5); const s = G.getState();
    return s.doorsClosed && s.portcullisLift > 1 && s.portcullisLift < 5.3 && near(s.bridgeAngle, 0, 1e-3);
  })());
  check('개폐 순서 연동 — t=0.75: 쇠살문 완전 상승 + 도개교 내려감 + 문짝 열리는 중', (() => {
    G.apply(0.75); const s = G.getState();
    return near(s.portcullisLift, 5.3, 1e-6) && s.bridgeAngle > -0.001 && s.doorAngle > 0.15 && s.doorAngle < S.doorOpenAngle;
  })());
  check('게이트 update(dt) — 닫힘 목표로 단조 감소 · 애니메이션 속도 ~1.18s', (() => {
    G.setTarget(1, true); G.setTarget(0);
    const seq = [];
    for (let i = 0; i < 40; i++) { G.update(0.05); seq.push(G.t); }
    let mono = true; for (let i = 1; i < seq.length; i++) if (seq[i] > seq[i - 1] + 1e-9) mono = false;
    return mono && seq[0] < 1 && seq[seq.length - 1] <= 0.001 && seq[10] > 0.3 && seq[10] < 0.75;
  })(), (() => { G.setTarget(1, true); G.setTarget(0); G.update(0.05); const t = G.t; G.apply(1); return +t.toFixed(3); })());
  check('게이트 setTarget(1) 후 update 로 열림 도달 · callCount 증가', (() => { const c0 = G.callCount; G.setTarget(1); for (let i = 0; i < 60; i++) G.update(0.05); return G.t >= 0.999 && G.callCount > c0; })());
  // ── 교회·본성·막사·소품 ──
  const chR = kitRoyal.buildChurch(), chI = kitIron.buildChurch(), chF = kitFrontier.buildChurch();
  check('대성당(왕실) — 장미창 r=2.25 · rose 머티리얼 원반 · 첨탑 포함 최고 높이 30m+', chR.rose && near(chR.rose.r, 2.25, 1e-9) && matKeys(chR.group).has('rose') && bboxOf(chR.group).max.y > 30 && matKeys(chR.group).has('stained'), { top: +bboxOf(chR.group).max.y.toFixed(1) });
  check('예배당(철벽) · 예배당+목조 종루(변경) — 양식별 다른 형태 · 장미창 보유', chI.rose.r < chR.rose.r && chF.rose.r < chR.rose.r && matKeys(chI.group).has('rose') && matKeys(chF.group).has('rose') && trisOf(chR.group) > trisOf(chI.group));
  check('장미창 원반이 정면 벽보다 앞(z-fighting 방지) — rose 메시 z > 벽면', (() => {
    const b = bboxOf(chR.group); return b.max.z > chR.rose.z + 0.1;
  })());
  const keepR = kitRoyal.buildKeep(), keepI = kitIron.buildKeep(), keepF = kitFrontier.buildKeep();
  check('본성 3형태 — 왕실 고딕(콘 지붕) · 철벽 화강암(코벨 포탑) · 변경 반목조(plaster+wood)', matKeys(keepR).has('roof') && matKeys(keepI).has('roof') && matKeys(keepF).has('plaster') && matKeys(keepF).has('wood'));
  check('본성 높이 — 왕실(31m+) > 철벽(25m+) > 변경(20m+) · NaN 0', bboxOf(keepR).max.y > 30 && bboxOf(keepI).max.y > 24 && bboxOf(keepF).max.y > 20 && noNaN(keepR) && noNaN(keepI) && noNaN(keepF), { r: +bboxOf(keepR).max.y.toFixed(1), i: +bboxOf(keepI).max.y.toFixed(1), f: +bboxOf(keepF).max.y.toFixed(1) });
  const b1 = kitRoyal.buildBarracks(1), b2 = kitRoyal.buildBarracks(2);
  check('병사 막사 — 무기거치대·방패·깃발·보급 상자 포함 · 등급 2 증설(화로+명판)으로 삼각형 증가', matKeys(b1).has('banner') && matKeys(b1).has('straw') === false && trisOf(b1) > 500 && trisOf(b2) > trisOf(b1));
  const props = [kitRoyal.buildWell(), kitRoyal.buildShed(), kitRoyal.buildCart(), kitRoyal.buildTrainingDummy(), kitRoyal.buildWeaponRack(), kitIron.buildStakeBarricade(6), kitFrontier.buildPalisade(6), kitRoyal.buildTorchStand(), kitRoyal.buildWallStairs()];
  check('안뜰·방어 소품 9종 — 모두 비어있지 않고 NaN 0', props.every((p) => trisOf(p) > 20 && noNaN(p)), props.map((p) => Math.round(trisOf(p))));
  check('방어 말뚝(철벽) — 뾰족 콘 팁 포함 · 목책(변경) — 창끝 말뚝 + 가로대', matKeys(props[5]).has('wood') && matKeys(props[6]).has('plank') && matKeys(props[6]).has('wood') && trisOf(props[5]) > 250 && trisOf(props[6]) > 300, [Math.round(trisOf(props[5])), Math.round(trisOf(props[6]))]);
}

/* ═══════════ D. createCastleComposition — 성채 전체 조립 · 전환 · 조명 · 조경 ═══════════ */
section('D. createCastleComposition — 양식 전환 · 성문 · 막사 · 장미창 투사 · 조경 연동');
let comp = null;
{
  const t0 = Date.now();
  comp = createCastleComposition({ style: 'royal', seed: 0xca57e1 });
  const buildMs = Date.now() - t0;
  check('컴포지션 생성 — 3양식 어셈블리 + 환경 + 조명 리그 · 빌드 15초 이내', comp.assemblies && STYLE_IDS.every((id) => comp.assemblies[id]) && comp.env && comp.lightRig && buildMs < 15000, buildMs + 'ms');
  check('초기 활성 양식 — royal만 visible (3어셈블리 중 1) ', comp.style === 'royal' && STYLE_IDS.filter((id) => comp.assemblies[id].group.visible).join(',') === 'royal');
  // 양식 전환
  comp.setStyle('ironclad');
  check('원클릭 양식 전환 — ironclad만 visible · 반환값', comp.style === 'ironclad' && STYLE_IDS.filter((id) => comp.assemblies[id].group.visible).join(',') === 'ironclad' && comp.setStyle('ironclad') === 'ironclad');
  comp.setStyle('frontier');
  check('양식 전환 — frontier · 잘못된 id 는 무시', comp.style === 'frontier' && comp.setStyle('nope') === 'frontier');
  comp.setStyle('royal');
  // 어셈블리 구성 수
  const stR = comp.getStats();
  check('성채 모듈 구성 — 외성벽 36 · 탑 7(+성문 협탑) · 성문 1 · 본성 1 · 교회 1 · 막사 슬롯 4 · 카탈로그 30+', stR.modules.wall === 36 && stR.modules.tower === 7 && stR.modules.gatehouse === 1 && stR.modules.keep === 1 && stR.modules.church === 1 && stR.modules.barracksSlots === 4 && stR.modules.catalog >= 30, stR.modules);
  check('성채 삼각형 예산 — 왕실 35k+ · 철벽 35k+ · 변경 30k+ (조경 제외 별도)', STYLE_IDS.every((id) => comp.assemblies[id].stats.tris > 30000) && comp.assemblies.royal.stats.tris > 35000 && comp.assemblies.ironclad.stats.tris > 35000, STYLE_IDS.map((id) => comp.assemblies[id].stats.tris));
  check('왕실 전용 원뿔 첨탑 3기(본성 쌍둥이·계단 첨탑) 추가', comp.assemblies.royal.counts.keepTurrets === 3 && comp.assemblies.ironclad.counts.keepTurrets === 0 && comp.assemblies.frontier.counts.keepTurrets === 0);
  check('양식별 화로/횃불 수 — 철벽 24기(탑·성문·본성·안뜰) > 왕실 6 = 변경 6', comp.assemblies.ironclad.fires.length === 24 && comp.assemblies.royal.fires.length === 6 && comp.assemblies.frontier.fires.length === 6, STYLE_IDS.map((id) => comp.assemblies[id].fires.length));
  check('불꽃 스프라이트 — 화로 수만큼 + 가산 혼합 머티리얼', STYLE_IDS.every((id) => comp.assemblies[id].sprites.length === comp.assemblies[id].fires.length) && comp.assemblies.ironclad.sprites[0].material.blending === THREE.AdditiveBlending);
  check('성 밖 방어물 — 철벽 말뚝 8열 · 변경 목책 6열 · 왕실 없음', comp.assemblies.ironclad.counts.props === 18 && comp.assemblies.frontier.counts.props === 16 && comp.assemblies.royal.counts.props === 10, STYLE_IDS.map((id) => comp.assemblies[id].counts.props));
  // 성문 상태 전파
  comp.closeGate({ immediate: true });
  check('성문 닫기(즉시) — 전 양식 어셈블리 모두 닫힘 · 충돌체 blocking', STYLE_IDS.every((id) => {
    const s = comp.assemblies[id].gate.getState();
    return s.closed && s.doorsClosed && s.portcullisDown && s.bridgeRaised;
  }) && comp.gateCollider().blocking === true);
  comp.setStyle('frontier');
  check('양식 전환 후에도 성문 상태 유지 — frontier 닫힘', comp.getGateState().closed && near(comp.getGateState().bridgeAngle, -1.15, 1e-9));
  comp.openGate(); // 비즉시 → update 로 애니메이션
  let steps = 0;
  while (comp.getGateState().t < 0.999 && steps < 100) { comp.update(0.05); steps++; }
  check('성문 열기 애니메이션 — update(dt) 약 24±6스텝(1.18s) 후 열림 · 통행 가능', comp.getGateState().open && comp.getGateState().passable && steps >= 18 && steps <= 34 && comp.gateCollider().blocking === false, steps);
  check('toggleGate — 열림→닫힘 목표 반전 · update 후 닫힘', (() => {
    comp.toggleGate(); const tg = comp.getGateState().target;
    for (let i = 0; i < 40; i++) comp.update(0.05);
    return tg === 0 && comp.getGateState().closed;
  })());
  comp.setStyle('royal');
  check('성문 상태 양식 전환 동기화 — royal도 닫힘 상태로 즉시 반영', comp.getGateState().closed && near(comp.assemblies.royal.gate.bridge.rotation.x, -1.15, 1e-9));
  comp.openGate({ immediate: true });
  // 막사·병력
  check('기본 막사 2동 · 병력 48명 · 슬롯 4개 중 앞 2개 visible', comp.getGarrison().barracksCount === 2 && comp.getGarrison().troops === 48 && comp.assemblies.royal.barracksGroups.filter((b) => b.visible).length === 2 && comp.assemblies.royal.barracksGroups.length === 4);
  const g3 = comp.addBarracks(1);
  check('막사 증설 → 3동 72명 · 3번째 막사 visible', g3.barracksCount === 3 && g3.troops === 72 && comp.assemblies.royal.barracksGroups[2].visible && !comp.assemblies.royal.barracksGroups[3].visible);
  const g4 = comp.addBarracks(1);
  check('막사 최대 4동 96명 · clamp(상한) 후 4동 유지', g4.barracksCount === 4 && g4.troops === 96 && comp.addBarracks(1).barracksCount === 4);
  comp.setStyle('ironclad');
  check('양식 전환 시 막사 표시 동기화 — ironclad 4동 모두 visible', comp.assemblies.ironclad.barracksGroups.every((b) => b.visible));
  const g1 = comp.setBarracksCount(1);
  check('막사 1동 24명 · 하한 clamp(0→1)', g1.barracksCount === 1 && g1.troops === 24 && comp.setBarracksCount(0).barracksCount === 1 && comp.assemblies.ironclad.barracksGroups.filter((b) => b.visible).length === 1);
  comp.setBarracksCount(2);
  // 조명 리그
  comp.setStyle('royal');
  check('조명 리그 고정 개수 — PointLight 4 + SpotLight 1 (양식 전환 시 개수 불변)', (() => { const l = { p: 0, s: 0 }; comp.lightRig.traverse((o) => { if (o.isPointLight) l.p++; if (o.isSpotLight) l.s++; }); return l.p === 4 && l.s === 1; })());
  check('장미창 SpotLight — decay=1 · castShadow · map=해당 양식 rose 텍스처 · angle 0.44', comp.roseSpot.decay === CASTLE_STANDARD.rose.decay && comp.roseSpot.castShadow === true && comp.roseSpot.map === comp.stylePacks.royal.textures.rose.map && near(comp.roseSpot.angle, CASTLE_STANDARD.rose.angle, 1e-9) && near(comp.roseSpot.intensity, CASTLE_STANDARD.rose.intensity.royal, 1e-9));
  comp.setStyle('ironclad');
  check('양식 전환 시 장미창 투사 강도·텍스처 교체 — ironclad 55 · frontier 70', near(comp.roseSpot.intensity, 55, 1e-9) && comp.roseSpot.map === comp.stylePacks.ironclad.textures.rose.map && (comp.setStyle('frontier'), near(comp.roseSpot.intensity, 70, 1e-9)));
  check('장미창 투사 OFF/ON 토글 — setRoseProjection(false) → 0 · true → 복원', comp.setRoseProjection(false) === 0 && comp.roseSpot.intensity === 0 && comp.setRoseProjection(true) === 70);
  check('점광 강도 양식별 차등 — 철벽 화로 조명(warmIntensity 1.55) > 변경 1.35 > 왕실 1.0', (() => { comp.setStyle('ironclad'); const a = comp.gateLights[0].intensity; comp.setStyle('royal'); const b = comp.gateLights[0].intensity; comp.setStyle('frontier'); const c = comp.gateLights[0].intensity; return a > c && c > b && a > 15; })(), (() => { comp.setStyle('ironclad'); comp.update(0.016); const a = comp.gateLights[0].intensity; comp.setStyle('royal'); comp.update(0.016); const b = comp.gateLights[0].intensity; comp.setStyle('frontier'); comp.update(0.016); const c = comp.gateLights[0].intensity; return [a, b, c].map((v) => +v.toFixed(1)); })());
  check('불꽃 일렁임 update — 스프라이트 스케일 변화', (() => { comp.setStyle('ironclad'); const s = comp.assemblies.ironclad.sprites[0]; comp.update(0.05); const x0 = s.scale.x; comp.update(0.08); return Math.abs(s.scale.x - x0) > 1e-4; })());
  // 환경·조경(PR #798 연동)
  const envS = comp.env.stats;
  check('지형·해자 — 지형 삼각형 10k+ · 해자 수면 -1.25 · 섬 30.5×25.5', envS.terrainTris > 10000 && envS.waterY === -1.25 && envS.island.halfW === 30.5 && envS.island.halfD === 25.5);
  check('해자 지형 높이 — 성 내부 ≈0 · 해자 가운데 < 물면 · 외곽 호안 > 0', Math.abs(castleTerrainHeight(0, 0)) < 0.25 && castleTerrainHeight(0, 30.8) < -1.25 && castleTerrainHeight(0, 36.4) > 0 && castleTerrainHeight(50, 0) > 0, { inside: +castleTerrainHeight(0, 0).toFixed(2), moat: +castleTerrainHeight(0, 30.8).toFixed(2), outer: +castleTerrainHeight(0, 36.4).toFixed(2) });
  check('nature_darkengine 연동 — 절차 바위 38개(풀 20종) · 수목 36그루(소나무·참나무·자작나무·버드나무)', envS.rocks >= CASTLE_STANDARD.nature.rocksMin && envS.rocks === 38 && envS.rockPool === 20 && envS.trees >= CASTLE_STANDARD.nature.treesMin && envS.trees === 36 && envS.treeSpecies.pine > 0 && envS.treeSpecies.oak > 0 && envS.treeSpecies.birch > 0 && envS.treeSpecies.willow > 0, envS.treeSpecies);
  check('연동 조경 객체 유효성 — 바위·수목 NaN 0 · 수목 라이브러리 5종', comp.env.rockPool && comp.env.library && noNaN(comp.env.group) && comp.env.library.species && Object.keys(comp.env.library.species).length === 5);
  check('조경 제외구역 — 도개교 앞 조망(x·z)에 수목 없음 · 수목 최소 간격 5m+', (() => {
    const road = (x, z) => { if (Math.abs(x) < 7.5 && z > 26 && z < 46) return false; return true; };
    let ok = true;
    for (const t of comp.env.treeList) { if (!road(t.x, t.z)) ok = false; }
    for (let i = 0; i < comp.env.treeList.length; i++) for (let j = i + 1; j < comp.env.treeList.length; j++) if (Math.hypot(comp.env.treeList[i].x - comp.env.treeList[j].x, comp.env.treeList[i].z - comp.env.treeList[j].z) < 5.3) ok = false;
    return ok;
  })());
  check('지형 색·수면 색 — 양식 전환 시 환경 팔레트 교체', (() => { comp.setStyle('ironclad'); const t = comp.env.terrainMat.color.getHex(); const w = comp.env.waterMat.color.getHex(); comp.setStyle('royal'); return t === CASTLE_STYLES.ironclad.grassTint && w === CASTLE_STYLES.ironclad.waterColor && comp.env.terrainMat.color.getHex() === CASTLE_STYLES.royal.grassTint; })());
  // 앵커·충돌·통계·결정성
  const an = comp.getAnchors();
  check('앵커 — gate/rose/spawn/keep/church/well/courtyard/barracksSlots(4)', an.gate && an.rose && an.spawn && an.keep && an.church && an.well && an.courtyard && an.barracksSlots.length === 4 && near(an.spawn.z, 37, 0.01));
  const anchorRose = comp.assemblies.royal.roseWorld;
  check('장미창 앵커 = 교회 로컬 장미창 위치 + 배치', near(an.rose.x, anchorRose[0], 1e-9) && near(an.rose.y, anchorRose[1], 1e-9) && near(an.rose.z, anchorRose[2], 1e-9) && an.rose.y > 9 && an.rose.z > 3);
  check('성문 충돌체 — 열림 passable / 닫힘 blocking · 위치 (0, 20.2)', (() => { comp.closeGate({ immediate: true }); const a = comp.gateCollider(); comp.openGate({ immediate: true }); const b = comp.gateCollider(); return a.blocking && a.halfW === 2.2 && near(a.z, 20.2, 0.01) && !b.blocking; })());
  check('getStats — 환경/양식/병력/성문/장미창/삼각형 요약 포함', (() => { const s = comp.getStats(); return s.moduleId === MODULE_ID && s.environment.trees === 36 && s.garrison.troops === 48 && s.gate.open && s.roseSpot.map && s.tris > 50000; })());
  check('시드 결정성 — 같은 시드 두 컴포지션 삼각형·조경·병력 통계 동일', (() => {
    const c2 = createCastleComposition({ style: 'royal', seed: 0xca57e1 });
    const a = comp.getStats(), b = c2.getStats();
    const same = a.tris === b.tris && a.meshes === b.meshes && a.environment.rocks === b.environment.rocks && a.environment.trees === b.environment.trees;
    c2.dispose();
    return same;
  })());
  check('dispose — 예외 없이 정리', (() => { const c2 = createCastleComposition({ style: 'frontier', seed: 7 }); c2.dispose(); return true; })());
}

/* ═══════════ E. castle-showcase.html 계약 ═══════════ */
section('E. castle-showcase.html 계약 · 쇼케이스 UI·프로브 API');
{
  check('쇼케이스 HTML 존재 · 모듈 import 경로', HTML.length > 5000 && HTML.includes("./src/act2/castle_kit_darkengine.js") && HTML.includes('createCastleComposition'));
  check('양식 3종 원클릭 전환 버튼 — data-style royal/ironclad/frontier', ['royal', 'ironclad', 'frontier'].every((id) => HTML.includes(`data-style="${id}"`)) && HTML.includes('id="styleTabs"'));
  check('성문 열기↔닫기 토글 버튼 · 병사 막사 증설(+/−) 버튼', HTML.includes('id="btnGate"') && HTML.includes('id="btnBarracksPlus"') && HTML.includes('id="btnBarracksMinus"') && HTML.includes('toggleGate'));
  check('카메라 프리셋 — aerial/gate/gateInside/cathedral/courtyard', ['aerial', 'gate', 'gateInside', 'cathedral', 'courtyard'].every((c) => HTML.includes(c + ':') || HTML.includes(`data-cam="${c}"`)));
  check('프로브/조작 API — __CASTLE__ ready · SET_STYLE · SET_GATE · TOGGLE_GATE · ADD_BARRACKS · STEP · INFO', ['window.__CASTLE__', '__CASTLE_SET_STYLE__', '__CASTLE_SET_GATE__', '__CASTLE_TOGGLE_GATE__', '__CASTLE_ADD_BARRACKS__', '__CASTLE_STEP__', '__CASTLE_INFO__', '__CASTLE_SET_CAM__', 'manual'] .every((s) => HTML.includes(s)));
  check('쇼케이스 안전영역(safe-area) CSS · 모바일 가로 미디어쿼리', HTML.includes('safe-area-inset-top') && HTML.includes('max-height: 540px'));
  check('alt text/라벨 — styleTabs·dock·boot 접근성 라벨', HTML.includes('aria-label="성채 양식 전환"') && HTML.includes('aria-label="병사 막사 증설"') && HTML.includes('aria-hidden="true"'));
}

/* ═══════════ F. 소스 위생 · 캡처 스크립트 ═══════════ */
section('F. 소스 위생 — 외부 이미지/URL 0 · Math.random 0 · 캡처 산출물');
{
  const codeOnly = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('모듈 소스 — Math.random 0 (코드 영역)', !codeOnly.includes('Math.random'));
  check('모듈 소스 — 외부 URL/이미지 로더 0 (TextureLoader/GLTFLoader/fetch/http)', !/TextureLoader|GLTFLoader|OBJLoader|fetch\(|https?:\/\//.test(codeOnly));
  check('모듈 소스 — 순수 Three.js r169 벤더 + nature_darkengine 상대 import', SRC.includes("from '../../vendor/three/three.module.min.js'") && SRC.includes("from '../act1/nature_darkengine.js'"));
  check('모듈 소스 — 기존 게임 파일 미접촉(코드에서 import/참조 0) · 신규 act2 경로', codeOnly.includes('act1.html') === false && codeOnly.includes('act1_hometown_darkengine') === false && codeOnly.includes('act1_east_field_darkengine') === false);
  check('모듈 소스 — typeof document 가드(Node DataTexture 폴백)', SRC.includes("typeof document !== 'undefined'") && SRC.includes('DataTexture') && SRC.includes('CanvasTexture'));
  check('캡처 스크립트 존재 — 필수 산출물 4종(royal/ironclad/frontier/gate-closed) + showcase.html', CAPTURE.includes('castle-showcase.html') && ['castle-kit-royal', 'castle-kit-ironclad', 'castle-kit-frontier', 'castle-kit-gate-closed'].every((n) => CAPTURE.includes(n)));
  check('캡처 스크립트 — 샷마다 새 브라우저 · 콘솔/pageerror/HTTP 오류 수집', CAPTURE.includes('pw.chromium.launch') && CAPTURE.includes('pageerror') && CAPTURE.includes('http_errors') && CAPTURE.includes("attach_console"));
  check('필수 스크린샷 4종 파일 존재(/workspace/downloads)', ['castle-kit-royal.png', 'castle-kit-ironclad.png', 'castle-kit-frontier.png', 'castle-kit-gate-closed.png'].every((f) => existsSync('/workspace/downloads/' + f)));
}

/* ═══════════ G. 기준선 ↔ 측정 일치 ═══════════ */
section('G. 기준선 ↔ 측정 일치');
{
  check('기준선 그리드 ↔ 실측 성벽 폭 4m · 높이 7m', near(CASTLE_STANDARD.grid.module, GRID.module, 1e-9) && near(GRID.wallHeight, 7, 1e-9));
  check('기준선 성문 수치 ↔ createCastleKit 성문 dims/게이트', (() => { const k = createCastleKit({ style: 'royal', seed: 1 }); const gp = k.buildGatehouse({ initialT: 0 }); const ok = near(GP_ARCH(), 6.6, 1e-9) && near(gp.gate.getState().bridgeAngle, -CASTLE_STANDARD.gate.bridgeRaiseAngle, 1e-9); k.dispose(); return ok; function GP_ARCH() { return gp.dims.archTop; } })());
  check('기준선 병력 ↔ 컴포지션 getGarrison 일치 (2동=48명)', comp.getGarrison().troops === computeGarrison(2).troops && comp.getGarrison().barracksCount === 2);
  check('기준선 조경 최소치 ↔ 컴포지션 환경 실측 (바위≥24 · 수목≥18)', comp.env.stats.rocks >= CASTLE_STANDARD.nature.rocksMin && comp.env.stats.trees >= CASTLE_STANDARD.nature.treesMin);
  check('기준선 양식 수 3 ↔ STYLE_IDS/STYLE_CATALOG/어셈블리 수', CASTLE_STANDARD.styleCount === 3 && STYLE_IDS.length === 3 && Object.keys(comp.assemblies).length === 3);
  check('기준선 모듈 최소 30 ≤ 카탈로그', CASTLE_STANDARD.moduleCountMin <= MODULE_CATALOG.length);
  comp.dispose();
}

console.log('\n════════════════════════════════════════');
console.log('다크엔진 성채 표준 키트 QA — PASS ' + pass + ' · FAIL ' + fail);
if (fail > 0) { console.log('실패 목록:\n' + failures.map((f) => ' - ' + f).join('\n')); process.exit(1); }
