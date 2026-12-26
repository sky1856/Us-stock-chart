// test_nature_darkengine.mjs — 다크엔진 공식 자연·조경 표준(nature_darkengine.js) 계약·동작·기준선 QA
// 실행(medieval-guild 폴더에서):
//   node --experimental-default-type=module qa/test_nature_darkengine.mjs
//
// 검증 경계(헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 조립 · 셰이더 훅은 ShaderLib.physical mock 으로 주입 검증):
//  A. export 계약 · NATURE_STANDARD 기준선 동결
//  B. ① createFracturedRockPool — 감자/거북이 돌 탈출: 절단면 3~6 · 파단 노멀 · Cavity · 접지 · 20종 고유성 · 셰이더 훅
//  C. ② createTreeLibrary — 5종 수목: 알파 카드(256px 아틀라스 · alphaTest 0.5 · transparent false · DoubleSide)
//     · 빈 여백 최소화 · 구형 노멀 · 안쪽 굵은 가지 · 밑동 뿌리 퍼짐 · 바람/껍질 셰이더 훅 · 높이/기울기/색 변주
//  D. ③ scatterLandscape — 조경 6대 공식: 군락/빈 여백 · 침엽수/활엽수 패치 · 밑동 3단 식재 · 숲 속 고사목 혼합
//     · 제외 구역 100% 비움 · 원거리 castShadow=false · 결정성 · 갱신/dispose
//  E. 쇼케이스 HTML 계약 · F. 소스 위생(외부 이미지/URL 0 · Math.random 0) · G. 기준선↔측정 일치
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as THREE from '../vendor/three/three.module.min.js';
import * as N from '../src/act1/nature_darkengine.js';

const {
  MODULE_ID, MODULE_VERSION, DEFAULT_SEED, TAU, SPECIES_IDS, SPECIES, NATURE_STANDARD,
  createFracturedRockPool, createTreeLibrary, scatterLandscape,
  mulberry32, hashSeed, fbm2, fbm3, distanceToPolyline, nearestOnPolyline
} = N;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const SRC = read('src/act1/nature_darkengine.js');
const HTML_PATH = resolve(ROOT, 'nature-showcase.html');
const HTML = existsSync(HTML_PATH) ? read('nature-showcase.html') : '';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const countOcc = (s, sub) => s.split(sub).length - 1;
function mockShader() {
  return { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
}
function triFaceNormal(p, f) {
  const ax = p.getX(f), ay = p.getY(f), az = p.getZ(f);
  const bx = p.getX(f + 1), by = p.getY(f + 1), bz = p.getZ(f + 1);
  const cx = p.getX(f + 2), cy = p.getY(f + 2), cz = p.getZ(f + 2);
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return [nx / nl, ny / nl, nz / nl];
}
const noNaN = (attr) => { for (let i = 0; i < attr.array.length; i++) if (!Number.isFinite(attr.array[i])) return false; return true; };

/* ═══════════ A. export 계약 · 기준선 ═══════════ */
section('A. export 계약 · NATURE_STANDARD');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'nature_darkengine' && MODULE_VERSION === '1.0.0');
  check('생성기 3종 export', typeof createFracturedRockPool === 'function' && typeof createTreeLibrary === 'function' && typeof scatterLandscape === 'function');
  check('default export — 동결 객체 + 생성기 3종', N.default && Object.isFrozen(N.default) && N.default.createFracturedRockPool === createFracturedRockPool && N.default.createTreeLibrary === createTreeLibrary && N.default.scatterLandscape === scatterLandscape);
  check('유틸 export', [mulberry32, hashSeed, fbm2, fbm3, distanceToPolyline, nearestOnPolyline].every((f) => typeof f === 'function'));
  check('SPECIES_IDS = pine,oak,birch,willow,dead (동결)', Array.isArray(SPECIES_IDS) && SPECIES_IDS.join(',') === 'pine,oak,birch,willow,dead' && Object.isFrozen(SPECIES_IDS));
  check('SPECIES 5종 메타 — 한국어 라벨/높이/수종류', SPECIES_IDS.every((id) => SPECIES[id] && typeof SPECIES[id].label === 'string' && SPECIES[id].height > 4 && ['conifer', 'broadleaf', 'riparian', 'dead'].includes(SPECIES[id].kind)));
  check('NATURE_STANDARD 깊은 동결 — rock/tree/scatter', Object.isFrozen(NATURE_STANDARD) && Object.isFrozen(NATURE_STANDARD.rock) && Object.isFrozen(NATURE_STANDARD.tree) && Object.isFrozen(NATURE_STANDARD.scatter));
  check('기준선 핵심 수치 — 바위 절단 3~6 · alphaTest 0.5 · 카드 256px · 군락 42% · 그림자 26m', NATURE_STANDARD.rock.cutsMin === 3 && NATURE_STANDARD.rock.cutsMax === 6 && NATURE_STANDARD.tree.alphaTest === 0.5 && NATURE_STANDARD.tree.cardSize === 256 && NATURE_STANDARD.scatter.forestCoverage === 0.42 && NATURE_STANDARD.scatter.shadowDistance === 26);
  check('DEFAULT_SEED 정수 · TAU', Number.isInteger(DEFAULT_SEED) && near(TAU, Math.PI * 2, 1e-12));
  check('mulberry32 결정성 · fbm2/fbm3 범위 [0,1]', (() => { const a = mulberry32(7), b = mulberry32(7); const same = a() === b() && a() === b(); let ok = true; for (let i = 0; i < 50; i++) { const v = fbm2(i * 1.37, i * 0.71, 11, 3), w = fbm3(i * 0.9, i * 1.3, i * 0.4, 13, 2); if (!(v >= 0 && v <= 1 && w >= 0 && w <= 1)) ok = false; } return same && ok; })());
  check('distanceToPolyline — 선분 중앙 거리 / nearestOnPolyline', near(distanceToPolyline([[0, 0], [10, 0]], 5, 3), 3, 1e-9) && near(nearestOnPolyline([[0, 0], [10, 0]], 14, 4).dist, Math.hypot(4, 4), 1e-9));
}

/* ═══════════ B. ① 바위 풀 20종 ═══════════ */
section('B. ① createFracturedRockPool — 감자/거북이 돌 탈출');
const pool = createFracturedRockPool({ count: 20, seed: DEFAULT_SEED });
{
  const R = NATURE_STANDARD.rock;
  check('20종 · 고유 지문 20 · 총 삼각형 예산', pool.count === 20 && pool.rocks.length === 20 && pool.geometries.length === 20 && pool.stats.uniqueHashes === 20 && pool.rocks.every((r) => r.meta.tris > 60 && r.meta.tris <= R.maxTris), pool.rocks.map((r) => r.meta.tris).slice(0, 6));
  check('절단면 3~6개 — 모든 값(3,4,5,6) 등장', pool.rocks.every((r) => r.meta.cuts >= R.cutsMin && r.meta.cuts <= R.cutsMax) && [3, 4, 5, 6].every((c) => pool.stats.cuts.includes(c)), pool.stats.cuts);
  check('버텍스 속성 — position/normal/uv/aCut/aCavity · NaN 0', pool.rocks.every((r) => { const g = r.geometry; return ['position', 'normal', 'uv', 'aCut', 'aCavity'].every((k) => g.attributes[k]) && ['position', 'normal', 'aCut', 'aCavity'].every((k) => noNaN(g.attributes[k])); }));
  check('감자 탈출 — radialCV 모든 바위 ≥ ' + R.minRadialCV + ' · 평균 ≥ 0.13', pool.stats.radialCVMin >= R.minRadialCV && pool.stats.radialCVAvg >= 0.13, { min: pool.stats.radialCVMin, avg: pool.stats.radialCVAvg });
  check('각진 파단면 — facetRatio 모든 바위 ≥ ' + R.minFacetRatio + ' · 평균 ≥ 0.20', pool.stats.facetRatioMin >= R.minFacetRatio && pool.stats.facetRatioAvg >= 0.20, { min: pool.stats.facetRatioMin, avg: pool.stats.facetRatioAvg });
  check('날카로운 모서리(이면각>25°) 비율 ≥ ' + R.minSharpEdgeRate, pool.stats.sharpEdgeRateMin >= R.minSharpEdgeRate, pool.rocks.map((r) => Number(r.meta.sharpEdgeRate.toFixed(3))));
  check('밑면 납작 접지 — bbox.min.y = 0 · baseContact ≥ ' + R.minBaseContact, pool.rocks.every((r) => { const bb = r.geometry.boundingBox; return Math.abs(bb.min.y) < 1e-6 && r.meta.baseContact >= R.minBaseContact && r.meta.baseContact <= 0.5; }));
  check('Fracture Normals — 동일 평면 절단 삼각형: 면 노멀 · 정점 노멀(평면 법선) 정렬 ≥ ' + R.minFractureDot, (() => {
    let minSigned = 1, totalPlaneTris = 0;
    for (const r of pool.rocks) {
      const g = r.geometry, p = g.attributes.position, n = g.attributes.normal, cut = g.attributes.aCut;
      let planeTris = 0;
      for (let f = 0; f < p.count; f += 3) {
        if (!(cut.getX(f) === 1 && cut.getX(f + 1) === 1 && cut.getX(f + 2) === 1)) continue;
        const same = n.getX(f) * n.getX(f + 1) + n.getY(f) * n.getY(f + 1) + n.getZ(f) * n.getZ(f + 1) > 0.9999 &&
          n.getX(f) * n.getX(f + 2) + n.getY(f) * n.getY(f + 2) + n.getZ(f) * n.getZ(f + 2) > 0.9999;
        if (!same) continue;
        planeTris++;
        const fn = triFaceNormal(p, f);
        const d = fn[0] * n.getX(f) + fn[1] * n.getY(f) + fn[2] * n.getZ(f);
        if (d < minSigned) minSigned = d;
      }
      totalPlaneTris += planeTris;
      if (planeTris / (p.count / 3) < 0.12) return false;
    }
    return totalPlaneTris > 600 && minSigned >= R.minFractureDot;
  })());
  check('감기(와인딩) 정상 — 면 노멀 · 정점 노멀 내적 > 0 비율 ≥ 0.98', (() => {
    for (const r of pool.rocks) {
      const g = r.geometry, p = g.attributes.position, n = g.attributes.normal; let pos = 0, tot = 0;
      for (let f = 0; f < p.count; f += 3) {
        const fn = triFaceNormal(p, f);
        const d = fn[0] * (n.getX(f) + n.getX(f + 1) + n.getX(f + 2)) + fn[1] * (n.getY(f) + n.getY(f + 1) + n.getY(f + 2)) + fn[2] * (n.getZ(f) + n.getZ(f + 1) + n.getZ(f + 2));
        if (d > 0) pos++; tot++;
      }
      if (pos / tot < 0.98) return false;
    }
    return true;
  })());
  check('Cavity 정점 속성 — 전 바위 최소<' + R.cavityMinBelow + ' · 최대>' + R.cavityMaxAbove + ' · 표준편차 ≥ 0.08', pool.rocks.every((r) => {
    const cav = r.geometry.attributes.aCavity;
    let mn = Infinity, mx = -Infinity, mean = 0;
    for (let i = 0; i < cav.count; i++) { const v = cav.getX(i); if (v < mn) mn = v; if (v > mx) mx = v; mean += v; }
    mean /= cav.count; let vr = 0; for (let i = 0; i < cav.count; i++) vr += (cav.getX(i) - mean) ** 2;
    return mn < R.cavityMinBelow && mx > R.cavityMaxAbove && Math.sqrt(vr / cav.count) >= 0.08;
  }));
  check('aCut 속성 — 절단 정점(1) ≥ 15% · 비절단(0) ≥ 8% · 값 범위 [0,1]', pool.rocks.every((r) => {
    const c = r.geometry.attributes.aCut; let ones = 0, zeros = 0, bad = 0;
    for (let i = 0; i < c.count; i++) { const v = c.getX(i); if (v === 1) ones++; else if (v === 0) zeros++; if (v < 0 || v > 1) bad++; }
    return ones / c.count >= 0.15 && zeros / c.count >= 0.08 && bad === 0;
  }));
  check('결정성 — 같은 시드 동일 · 다른 시드 상이', (() => {
    const a = createFracturedRockPool({ count: 2, seed: 12345 }), b = createFracturedRockPool({ count: 2, seed: 12345 }), c = createFracturedRockPool({ count: 2, seed: 54321 });
    const pa = a.rocks[0].geometry.attributes.position.array, pb = b.rocks[0].geometry.attributes.position.array, pc = c.rocks[0].geometry.attributes.position.array;
    let same = pa.length === pb.length, diff = false;
    for (let i = 0; i < pa.length; i++) { if (pa[i] !== pb[i]) same = false; if (pa[i] !== pc[i]) diff = true; }
    a.dispose(); b.dispose(); c.dispose();
    return same && diff;
  })());
  // 셰이더 훅(mock)
  {
    const mock = mockShader();
    pool.material.onBeforeCompile(mock);
    check('바위 머티리얼 — MeshStandardMaterial · onBeforeCompile · 캐시키', pool.material.isMeshStandardMaterial && typeof pool.material.onBeforeCompile === 'function' && typeof pool.material.customProgramCacheKey() === 'string');
    check('바위 셰이더 uniforms — 256px 절차 노이즈 · Triplanar 배율 · 지층 · 이끼 방향 · cut roughness', mock.uniforms.uRockNoise && mock.uniforms.uRockNoise.value.isDataTexture && mock.uniforms.uRockNoise.value.image.width === 256 && mock.uniforms.uRockNoise.value.wrapS === THREE.RepeatWrapping && mock.uniforms.uRockScale.value > 0 && mock.uniforms.uRockStrata.value > 0 && mock.uniforms.uMossWindDir.value.isVector3 && mock.uniforms.uCutRoughness.value < 0.9);
    check('바위 버텍스 셰이더 — 오브젝트/world varying · 인스턴싱 대응 · 중복 선언 0', mock.vertexShader.includes('vRockObjPos = position;') && mock.vertexShader.includes('USE_INSTANCING') && mock.vertexShader.includes('vRockCut = aCut;') && countOcc(mock.vertexShader, 'attribute float aCut;') === 1 && countOcc(mock.vertexShader, 'varying vec3 vRockWPos;') === 1);
    check('바위 프래그먼트 셰이더 — Triplanar 지층 + 윗면/비바람 이끼 + cut/weathered roughness 분리', mock.fragmentShader.includes('rkTriW') && mock.fragmentShader.includes('sin(vRockObjPos.y * uRockStrata') && mock.fragmentShader.includes('uMossWindDir') && mock.fragmentShader.includes('mix(rkBase, rkMossCol, rkMossOut)') && mock.fragmentShader.includes('roughnessFactor = mix(roughnessFactor * (0.86 + 0.22 * rkTri.g), uCutRoughness, vRockCut)') && countOcc(mock.fragmentShader, 'float rkMossOut') === 1);
    check('바위 재질 기본값 — 거칠기 0.92 · 금속 0 · dispose 존재', pool.material.roughness >= 0.85 && pool.material.metalness === 0 && typeof pool.dispose === 'function');
  }
}

/* ═══════════ C. ② 수목 5종 라이브러리 ═══════════ */
section('C. ② createTreeLibrary — 원뿔/종이 탈출 수목 5종');
const lib = createTreeLibrary({ seed: DEFAULT_SEED });
{
  const T = NATURE_STANDARD.tree;
  check('5종 지오메트리 · 머티리얼 · 텍스처 구성', SPECIES_IDS.every((id) => lib.species[id] && lib.species[id].trunkGeo.isBufferGeometry && lib.species[id].foliageGeo.isBufferGeometry && lib.species[id].foliageMaterial && lib.textures[id]));
  for (const id of SPECIES_IDS) {
    const sp = lib.species[id], m = sp.meta, g = sp.foliageGeo, tg = sp.trunkGeo;
    const tex = sp.texture;
    // 카드 · 알파
    check(`[${id}] 카드 수 ${T.cardsMin}~${T.cardsMax}장 · 큰/중간/작은 묶음 모두`, m.cards.total >= T.cardsMin && m.cards.total <= T.cardsMax && m.cards.big >= 4 && m.cards.small >= 4 && m.cards.total === m.cards.big + m.cards.medium + m.cards.small && m.cards.total === g.attributes.position.count / 6, m.cards);
    const fm = sp.foliageMaterial;
    check(`[${id}] 알파 카드 규격 — alphaTest 0.5 · transparent false · DoubleSide · map · vertexColors`, fm.alphaTest === 0.5 && fm.transparent === false && fm.side === THREE.DoubleSide && fm.map === tex && fm.vertexColors === true);
    check(`[${id}] 256px 절차 아틀라스(512×512 2×2 · 4셀)`, tex.userData.cellSize === 256 && tex.userData.atlasSize === 512 && tex.userData.cells === 4 && tex.image.width === 512 && tex.image.height === 512 && tex.userData.rgba.length === 512 * 512 * 4);
    const cs = tex.userData.cellStats;
    check(`[${id}] 빈 여백 최소화 — 큰 카드 불투명 비율≥${T.minOpaqueCoverage} · 내용 폭/높이 점유 ≥ ${T.minBBoxFillX}/${T.minBBoxFillY}`, cs.length === 4 && cs.every((c) => c.coverage >= T.minOpaqueCoverage) && cs[0].fillX >= T.minBBoxFillX && cs[0].fillY >= T.minBBoxFillY && cs[0].bboxFill >= 0.68, cs.map((c) => ({ cov: Number(c.coverage.toFixed(2)), fx: Number(c.fillX.toFixed(2)), fy: Number(c.fillY.toFixed(2)) })));
    // 투명 여백 실존(알파 카드다운 컷아웃)
    {
      const rgba = tex.userData.rgba; let zero = 0, opaque = 0;
      for (let i = 3; i < rgba.length; i += 4) { if (rgba[i] === 0) zero++; if (rgba[i] === 255) opaque++; }
      check(`[${id}] 알파 컷아웃 — 완전 투명 픽셀 > 25% · 불투명 픽셀 > 5%`, zero / (512 * 512) > 0.25 && opaque / (512 * 512) > 0.05, { zero: zero / (512 * 512), opaque: opaque / (512 * 512) });
    }
    // 구형 노멀
    {
      const p = g.attributes.position, n = g.attributes.normal, cc = m.crownCenter;
      let minDot = 2, maxDot = -1, flatSum = 0, flatN = 0;
      for (let i = 0; i < p.count; i++) {
        const dx = p.getX(i) - cc[0], dy = p.getY(i) - cc[1], dz = p.getZ(i) - cc[2];
        const dl = Math.hypot(dx, dy, dz) || 1;
        const d = (n.getX(i) * dx + n.getY(i) * dy + n.getZ(i) * dz) / dl;
        if (d < minDot) minDot = d; if (d > maxDot) maxDot = d;
      }
      for (let f = 0; f < p.count; f += 3) {
        const fn = triFaceNormal(p, f);
        flatSum += (Math.abs(fn[0] * n.getX(f) + fn[1] * n.getY(f) + fn[2] * n.getZ(f)) + Math.abs(fn[0] * n.getX(f + 1) + fn[1] * n.getY(f + 1) + fn[2] * n.getZ(f + 1)) + Math.abs(fn[0] * n.getX(f + 2) + fn[1] * n.getY(f + 2) + fn[2] * n.getZ(f + 2))) / 3;
        flatN++;
      }
      const meanFlat = flatSum / flatN;
      check(`[${id}] 구형 노멀 — 수관 중심 바깥 방향 내적 ≥ ${T.minSphericalDot} · 평면 카드 노멀 아님(평균 |면·정점| ≤ 0.80)`, minDot >= T.minSphericalDot && maxDot > 0.9 && meanFlat <= 0.80, { minDot: Number(minDot.toFixed(3)), meanFlat: Number(meanFlat.toFixed(3)) });
    }
    // 안쪽 굵은 가지 · 밑동 뿌리 퍼짐 · 껍질 이끼
    check(`[${id}] 안쪽 굵은 가지 ≥ ${T.innerLimbsMin} · 뿌리 ≥ ${T.rootsMin} · 밑동 퍼짐 비율 ≥ ${T.minRootFlareRatio}`, m.innerLimbs >= T.innerLimbsMin && m.roots >= T.rootsMin && m.rootFlareRatio >= T.minRootFlareRatio, { limbs: m.innerLimbs, roots: m.roots, flare: Number(m.rootFlareRatio.toFixed(2)) });
    check(`[${id}] 눈높이 밑동 뿌리 퍼짐 실측 — y<0.1m 에서 반경 0.35m 이상 바깥 정점 ≥ 12`, (() => {
      const p = tg.attributes.position; let out = 0;
      for (let i = 0; i < p.count; i++) { if (p.getY(i) < 0.1 && Math.hypot(p.getX(i), p.getZ(i)) > 0.35) out++; }
      return out >= 12;
    })());
    check(`[${id}] 껍질 이끼 속성 — aBarkMoss 존재 · 밑동(≥0.6) 정점과 위쪽(≤0.1) 정점 공존`, (() => {
      const mo = tg.attributes.aBarkMoss; if (!mo) return false; let hi = 0, lo = 0;
      for (let i = 0; i < mo.count; i++) { const v = mo.getX(i); if (v >= 0.6) hi++; if (v <= 0.1) lo++; }
      return hi > 20 && lo > 20;
    })());
    check(`[${id}] 바람 훅 — aSway 존재 · 최대 ${0.02}~0.35m · 상단 카드일수록 큼`, (() => {
      const sw = g.attributes.aSway; if (!sw) return false;
      let mx = 0, mn = Infinity; for (let i = 0; i < sw.count; i++) { const v = sw.getX(i); if (v > mx) mx = v; if (v < mn) mn = v; }
      return mx >= 0.02 && mx <= 0.36 && mn >= 0 && near(mx, m.swayMax, 1e-9);
    })());
    // 지오메트리 건전성
    check(`[${id}] 지오메트리 NaN 0 · 높이 근사(수관 상단 0.78~1.25H) · 삼각형 예산`, ['position', 'normal', 'uv', 'color'].every((k) => g.attributes[k] && tg.attributes[k]) && noNaN(g.attributes.position) && noNaN(tg.attributes.position) && noNaN(g.attributes.normal) && m.foliageTris !== 0 && (() => { const bb = g.boundingBox; return bb.max.y >= SPIES_H(id) * 0.78 && bb.max.y <= SPIES_H(id) * 1.28 && (m.tris.trunk + m.tris.foliage) < 1400; })(), { top: Number(g.boundingBox.max.y.toFixed(2)), H: SPIES_H(id) });
    // 잎 셰이더 바람 훅(수종별) — 아래 5종 일괄 검사와 별개로 현재 수종도 직접 확인
    {
      const mock = mockShader(); fm.onBeforeCompile(mock);
      check(`[${id}] 잎 바람 셰이더 훅 — uTime/uWindStrength/uWindDir · aSway · 인스턴싱 · 중복 선언 0`, mock.uniforms.uTime && mock.uniforms.uWindStrength && mock.uniforms.uWindDir && mock.vertexShader.includes('attribute float aSway;') && countOcc(mock.vertexShader, 'attribute float aSway;') === 1 && mock.vertexShader.includes('transformed += uWindDir * (folWave * aSway * uWindStrength)') && mock.vertexShader.includes('instanceMatrix * folW'));
    }
  }
  // 5종 잎 머티리얼 바람 훅 일괄 확인
  check('5종 잎 머티리얼 모두 동일 바람 훅 · 캐시키 공유', SPECIES_IDS.every((id) => { const fm = lib.species[id].foliageMaterial; const mock = mockShader(); fm.onBeforeCompile(mock); return mock.vertexShader.includes('uWindDir * (folWave * aSway * uWindStrength)') && fm.customProgramCacheKey() === 'natureFoliageV1'; }));
  // 껍질 셰이더
  {
    const bm = lib.materials.bark; const mock = mockShader(); bm.onBeforeCompile(mock);
    const bd = { isStd: !!bm.isMeshStandardMaterial, vc: bm.vertexColors === true, uNoise: !!mock.uniforms.uBarkNoise, uMoss: !!mock.uniforms.uBarkMossColor, a: mock.vertexShader.includes('vBarkMoss = aBarkMoss;'), b: countOcc(mock.vertexShader, 'attribute float aBarkMoss;') === 1, c: mock.fragmentShader.includes('float bkMoss = smoothstep('), d: mock.fragmentShader.includes('uBarkMossColor'), e: typeof bm.customProgramCacheKey === 'function' };
    check('껍질 머티리얼 — vertexColors · aBarkMoss 속성 훅 · 밑동 이끼(bkMoss, uBarkMossColor) · 중복 선언 0', Object.values(bd).every(Boolean), bd);
  }
  // build() 변주
  {
    const y0 = 2.0;
    const t1 = lib.build('pine', { height: SPECIES.pine.height * 1.2, position: [y0, 0, 0], tiltZ: 0.08, yaw: 1.1, canopyTint: 0xccdd99 });
    check('build() — Group + trunk/foliage 2메시 · 높이/기울기/회전 반영', t1.isGroup && t1.children.length === 2 && t1.children[0].name === 'trunk' && t1.children[1].name === 'foliage' && near(t1.scale.y, 1.2, 1e-9) && near(t1.rotation.z, 0.08, 1e-9) && near(t1.rotation.y, 1.1, 1e-9) && t1.position.x === y0 && t1.children[0].castShadow === true && t1.children[1].castShadow === true);
    const orig = lib.species.pine.foliageMaterial;
    check('build() — canopyTint 수관 색 변주(머티리얼 클론 · 원본 불변 · alphaTest 유지)', t1.children[1].material !== orig && t1.children[1].material.color.getHex() === 0xccdd99 && orig.color.getHex() === 0xffffff && t1.children[1].material.alphaTest === 0.5 && t1.children[1].material.map === orig.map);
    check('build() — 잘못된 수종은 예외', (() => { try { lib.build('cactus'); return false; } catch (e) { return true; } })());
  }
  // 관목 · 고사리(밑동 3단 식재용)
  {
    const sh = lib.understory.shrub, fe = lib.understory.fern;
    check('관목·고사리 — 지오메트리 · alphaTest 0.5 · DoubleSide · 256px 절차 카드', sh.geometry.isBufferGeometry && fe.geometry.isBufferGeometry && sh.geometry.attributes.aSway && fe.geometry.attributes.aSway && sh.material.alphaTest === 0.5 && fe.material.alphaTest === 0.5 && sh.material.side === THREE.DoubleSide && sh.texture.image.width === 256 && fe.texture.image.width === 256);
    check('관목·고사리 카드 — 불투명 비율 ≥ 0.15 · 빈 여백 최소', sh.meta.cellStats[0].coverage >= 0.15 && fe.meta.cellStats[0].coverage >= 0.15 && sh.meta.cellStats[0].fillX >= 0.70 && fe.meta.cellStats[0].fillX >= 0.80);
  }
  // 바람 시계 갱신 · 결정성
  check('setWindTime/update — 모든 잎 머티리얼 uTime 동기(수목 5 + 관목 + 고사리)', (() => {
    lib.setWindTime(1.25);
    const all1 = [...SPECIES_IDS.map((id) => lib.species[id].foliageMaterial.userData.uniforms), lib.materials.shrub.userData.uniforms, lib.materials.fern.userData.uniforms].every((u) => u.uTime.value === 1.25);
    lib.update(0.5);
    const all2 = [...SPECIES_IDS.map((id) => lib.species[id].foliageMaterial.userData.uniforms), lib.materials.shrub.userData.uniforms, lib.materials.fern.userData.uniforms].every((u) => near(u.uTime.value, 1.75, 1e-9));
    return all1 && all2;
  })());
  check('수목 결정성 — 같은 시드 동일 위치 · 다른 시드 상이', (() => {
    const la = createTreeLibrary({ seed: 4242 }), lb = createTreeLibrary({ seed: 4242 }), lc = createTreeLibrary({ seed: 2424 });
    const pa = la.species.oak.foliageGeo.attributes.position.array, pb = lb.species.oak.foliageGeo.attributes.position.array, pc = lc.species.oak.foliageGeo.attributes.position.array;
    let same = pa.length === pb.length, diff = false;
    for (let i = 0; i < Math.min(pa.length, 300); i++) { if (pa[i] !== pb[i]) same = false; if (pa[i] !== pc[i]) diff = true; }
    la.dispose(); lb.dispose(); lc.dispose();
    return same && diff;
  })());
}
function SPIES_H(id) { return SPECIES[id].height; }

/* ═══════════ D. ③ scatterLandscape — 조경 6대 공식 ═══════════ */
section('D. ③ scatterLandscape — 중세 조경 6대 공식');
{
  const S = NATURE_STANDARD.scatter;
  const heightAt = (x, z) => 0.4 * Math.sin(x * 0.1) + 0.3 * Math.cos(z * 0.12);
  const PATH = [[-30, 28], [-20, 18], [-16, 4], [-4, -4], [8, 2], [10, 14], [20, 22], [30, 26]];
  const STREAM = { pts: [[-40, -24], [-20, -20], [0, -24], [20, -18], [40, -22]], width: 4, clear: 1.5 };
  const CLEARINGS = [{ x: 0, z: 4, r: 5 }, { x: -24, z: 22, r: 3 }];
  const EXCLUSIONS = [{ x: 14, z: -8, r: 4 }, { minX: -34, maxX: -30, minZ: -20, maxZ: -14 }];
  const SC_OPTS = {
    seed: DEFAULT_SEED, library: lib, rockPool: pool,
    bounds: { minX: -40, maxX: 40, minZ: -32, maxZ: 32 }, heightAt,
    path: PATH, pathClear: 2.8, stream: STREAM, clearings: CLEARINGS, exclusions: EXCLUSIONS,
    treeCount: 120, rockCount: 24, shadowCenter: [0, 2], shadowDistance: 22
  };
  const sc = scatterLandscape(SC_OPTS);
  const st = sc.stats;
  const streamClear = STREAM.width / 2 + STREAM.clear;

  check('기본 구성 — Group · InstancedMesh ' + st.meshCount + '개 · 교목 120그루 · 수종 4종+', sc.group.isGroup && st.meshCount >= 20 && sc.group.children.length === st.meshCount && st.trees.total === 120 && Object.values(st.trees.bySpecies).filter((n) => n > 0).length >= 4 && Object.values(st.trees.bySpecies).reduce((a, b) => a + b, 0) === st.trees.total, st.trees.bySpecies);

  // ① 군락 + 빈 여백 + 패치 분리
  check('① 군락/빈 여백 — 실제 숲 피복률 ' + (st.cluster.forestCoverage * 100).toFixed(1) + '% (목표 42%) · 빈 여백 ' + (st.cluster.gladeCoverage * 100).toFixed(1) + '%', st.cluster.forestCoverage >= 0.36 && st.cluster.forestCoverage <= 0.48 && st.cluster.gladeCoverage >= 0.50);
  check('① 군락 임계값 — 필드 분위수 기반(표본 재검증 일치)', (() => {
    let n = 0, hit = 0;
    for (let gx = 0; gx < 40; gx++) for (let gz = 0; gz < 32; gz++) {
      const x = -40 + (gx + 0.5) / 40 * 80, z = -32 + (gz + 0.5) / 32 * 64;
      if (sc._test.hardExcluded(x, z, 0)) continue;
      n++; if (sc._test.fieldAt(x, z) >= st.cluster.fieldThreshold) hit++;
    }
    const cov = hit / n;
    return n > 400 && near(cov, st.cluster.forestCoverage, 0.03) && cov >= 0.36 && cov <= 0.48;
  })());
  check('① 군집성 — 간격 ≥ minSpacing · 8×6 격자 분산지수(var/mean) ≥ 1.6 · 빈 격자 ≥ 20% · 3m 이내 이웃 ≥ 50%', (() => {
    const ts = sc.instances.trees; const nns = []; let minPair = Infinity;
    for (let i = 0; i < ts.length; i++) {
      let nn = Infinity;
      for (let j = 0; j < ts.length; j++) {
        if (i === j) continue;
        const d = Math.hypot(ts[i].x - ts[j].x, ts[i].z - ts[j].z);
        if (d < nn) nn = d; if (d < minPair) minPair = d;
      }
      nns.push(nn);
    }
    const mean = nns.reduce((a, b) => a + b, 0) / nns.length;
    const closeFrac = nns.filter((d) => d < 3.0).length / nns.length;
    const cx = 8, cz = 6, counts = new Array(cx * cz).fill(0);
    for (const t of ts) { const ix = Math.min(cx - 1, Math.floor((t.x + 40) / 80 * cx)); const iz = Math.min(cz - 1, Math.floor((t.z + 32) / 64 * cz)); counts[iz * cx + ix]++; }
    const m = counts.reduce((a, b) => a + b, 0) / counts.length;
    const variance = counts.reduce((a, b) => a + (b - m) ** 2, 0) / counts.length;
    const dispersion = variance / m;
    const emptyFrac = counts.filter((c) => c === 0).length / counts.length;
    return minPair >= S.minSpacing - 1e-6 && mean < 3.5 && closeFrac >= 0.5 && dispersion >= 1.6 && emptyFrac >= 0.2;
  })());
  check('① 침엽수/활엽수 패치 분리 — 침엽 패치 소나무 비율 ≥ 0.50 · 활엽 패치 참나무+자작나무 비율 ≥ 0.55', st.cluster.coniferCount >= 10 && st.cluster.broadleafCount >= 10 && st.cluster.coniferPineFrac >= 0.50 && st.cluster.broadleafOakBirchFrac >= 0.55, { coniferPineFrac: Number(st.cluster.coniferPineFrac.toFixed(2)), broadleafOakBirchFrac: Number(st.cluster.broadleafOakBirchFrac.toFixed(2)) });

  // ② 밑동 3단 식재
  check('② 밑동 3단 식재 — 관목·고사리·작은 돌 3층 모두 · 그루당 관목 1~3 · 고사리 2~5 · 작은 돌 1~2', st.understory.shrubs > 0 && st.understory.ferns > 0 && st.understory.smallRocks > 0 && st.understory.perTree.shrubs >= S.understory.shrubMin && st.understory.perTree.shrubs <= S.understory.shrubMax && st.understory.perTree.ferns >= S.understory.fernMin && st.understory.perTree.ferns <= S.understory.fernMax && st.understory.perTree.rocks >= S.understory.rockMin && st.understory.perTree.rocks <= S.understory.rockMax, st.understory.perTree);
  check('② 밑동 3단 식재 — 모든 교목 밑동 3.2m 안에 관목≥1 · 고사리≥2 · 작은 돌≥1', (() => {
    const ts = sc.instances.trees;
    for (const t of ts) {
      let sh = 0, fe = 0, sr = 0;
      for (const u of sc.instances.shrubs) if (Math.hypot(u.x - t.x, u.z - t.z) < 3.2) sh++;
      for (const u of sc.instances.ferns) if (Math.hypot(u.x - t.x, u.z - t.z) < 3.2) fe++;
      for (const u of sc.instances.smallRocks) if (Math.hypot(u.x - t.x, u.z - t.z) < 3.2) sr++;
      if (sh < 1 || fe < 2 || sr < 1) return false;
    }
    return ts.length === 120;
  })());
  check('② 빈터 보강 관목·고사리 — 군락 안쪽 자연 보강 > 0', st.understory.ambientShrubs > 10 && st.understory.ambientFerns > 10);

  // ③ 줄기 밀도 트릭 — 숲 안쪽 고사목 혼합
  check('③ 숲 안쪽 고사목 혼합 — deep ' + st.trees.deep + '그루 중 고사목 ' + st.trees.deadInDeep + ' (' + (st.trees.deadInDeepFrac * 100).toFixed(0) + '%) · deep 필드 ≥ deepThreshold', st.trees.deep > 0 && st.trees.deadInDeep >= 3 && st.trees.deadInDeepFrac >= 0.12 && sc.instances.trees.filter((t) => t.deep).every((t) => t.field >= st.cluster.deepThreshold && t.field >= st.cluster.fieldThreshold));
  check('③ 고사목은 깊은 군락에 더 많음 — deep 고사목 비율 ≥ 얕은 곳 비율', (() => {
    const deepT = sc.instances.trees.filter((t) => t.deep), shallow = sc.instances.trees.filter((t) => !t.deep);
    const df = deepT.filter((t) => t.species === 'dead').length / Math.max(1, deepT.length);
    const sf = shallow.filter((t) => t.species === 'dead').length / Math.max(1, shallow.length);
    return df > sf;
  })());

  // ④ 제외 구역 우선 필터 — 100% 비움
  check('④ 제외 구역 100% 비움 — 위반 0 · 경로/개울/빈터/제외원/경계 전수 검사', (() => {
    const all = [...sc.instances.trees, ...sc.instances.boulders, ...sc.instances.smallRocks, ...sc.instances.shrubs, ...sc.instances.ferns];
    let bad = 0, minPath = Infinity, minStream = Infinity;
    for (const p of all) {
      const dp = distanceToPolyline(PATH, p.x, p.z), ds = distanceToPolyline(STREAM.pts, p.x, p.z);
      if (dp < minPath) minPath = dp; if (ds < minStream) minStream = ds;
      if (dp < 2.8 - 1e-9 || ds < streamClear - 1e-9) bad++;
      for (const c of CLEARINGS) if (Math.hypot(p.x - c.x, p.z - c.z) < c.r - 1e-9) bad++;
      for (const e of EXCLUSIONS) {
        if (e.r != null && Math.hypot(p.x - e.x, p.z - e.z) < e.r - 1e-9) bad++;
        if (e.minX != null && p.x > e.minX && p.x < e.maxX && p.z > e.minZ && p.z < e.maxZ) bad++;
      }
      if (p.x < -40 + 1.0 - 1e-9 || p.x > 40 - 1.0 + 1e-9 || p.z < -32 + 1.0 - 1e-9 || p.z > 32 - 1.0 + 1e-9) bad++;
    }
    return bad === 0 && st.exclusionViolations === 0 && minPath >= 2.8 - 1e-6 && minStream >= streamClear - 1e-6 && all.length > 500;
  })());
  check('④ 전투 시야 중심(빈터) — 중심에서 반경 r 안에 인스턴스 0 · 빈터 경계까지 최소 거리 ≥ 0', (() => {
    const all = [...sc.instances.trees, ...sc.instances.boulders, ...sc.instances.shrubs, ...sc.instances.ferns, ...sc.instances.smallRocks];
    for (const c of CLEARINGS) {
      let mn = Infinity;
      for (const p of all) mn = Math.min(mn, Math.hypot(p.x - c.x, p.z - c.z));
      if (mn < c.r - 1e-6) return false;
    }
    return st.minDistances.clearing >= -1e-6;
  })());

  // ⑤ 원거리 castShadow=false 성능 옵션
  check('⑤ 원거리 castShadow=false — 원거리/근거리 분리 · 원거리 메시 castShadow false · 근거리 true', (() => {
    let nearTreeMesh = 0, farTreeMesh = 0, badFalse = 0, badTrue = 0, farMin = Infinity, nearMax = -1;
    for (const m of sc.meshes) {
      if (!m.isInstancedMesh || !m.userData.natureKind || m.userData.natureKind !== 'tree') continue;
      if (m.userData.tier === 'far') { farTreeMesh++; if (m.castShadow !== false) badFalse++; }
      if (m.userData.tier === 'near') { nearTreeMesh++; if (m.castShadow !== true) badTrue++; }
    }
    for (const t of sc.instances.trees) {
      const d = Math.hypot(t.x - 0, t.z - 2);
      if (t.far) { farMin = Math.min(farMin, d); } else { nearMax = Math.max(nearMax, d); }
    }
    return nearTreeMesh >= 4 && farTreeMesh >= 4 && badFalse === 0 && badTrue === 0 && farMin > 22 && nearMax <= 22 && st.shadow.farTrees > 0 && st.shadow.nearTrees > 0 && farMin === Math.min(...sc.instances.trees.filter((t) => t.far).map((t) => Math.hypot(t.x - 0, t.z - 2)));
  })());
  check('⑤ 그림자 옵션 — shadowDistance 크게 주면 전부 근거리(원거리 0 · 모두 castShadow true)', (() => {
    const sc2 = scatterLandscape(Object.assign({}, SC_OPTS, { shadowDistance: 1000, treeCount: 40, rockCount: 8, understory: false }));
    const ok = sc2.stats.shadow.farTrees === 0 && sc2.stats.trees.near === 40 && sc2.meshes.filter((m) => m.userData.natureKind === 'tree').every((m) => m.castShadow === true);
    sc2.dispose();
    return ok;
  })());

  // 바위 · 접지 · 간격
  check('바위 군집 — 24개 · 나무/바위 간격 ≥ 1.15/1.5m · 지형 접지(y = heightAt - 0.055·scale)', (() => {
    const bs = sc.instances.boulders, ts = sc.instances.trees;
    if (bs.length !== 24) return false;
    for (const b of bs) {
      if (!near(b.y, heightAt(b.x, b.z) - b.scale * 0.055, 1e-9)) return false;
      for (const t of ts) if (Math.hypot(t.x - b.x, t.z - b.z) < 1.15 - 1e-6) return false;
      for (const o of bs) if (o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 1.5 - 1e-6) return false;
    }
    return st.boulders.total === 24 && st.boulders.byGeometry === 20;
  })());
  check('접지 — 모든 교목 y = heightAt(x,z) - 0.05 · 경계 안 · 높이 = 수종 표준×scale', sc.instances.trees.every((t) => near(t.y, heightAt(t.x, t.z) - 0.05, 1e-9) && near(t.height, SPECIES[t.species].height * t.scale, 1e-9) && Math.abs(t.tiltX) < 0.25 && Math.abs(t.tiltZ) < 0.25));
  check('밑동 3단 식재 바위·관목·고사리 접지', sc.instances.shrubs.every((u) => near(u.y, heightAt(u.x, u.z), 1e-9)) && sc.instances.ferns.every((u) => near(u.y, heightAt(u.x, u.z), 1e-9)) && sc.instances.smallRocks.every((u) => near(u.y, heightAt(u.x, u.z) - u.scale * 0.06, 1e-9)));

  // 물가 버드나무 · 물 쪽 기울기
  check('물가 버드나무 — 버드나무 전부 개울에서 3.5~11m · 물 쪽으로 기울임(|tilt| ≥ 0.09)', (() => {
    const ws = sc.instances.trees.filter((t) => t.species === 'willow');
    if (ws.length === 0) return false;
    return ws.every((t) => { const d = distanceToPolyline(STREAM.pts, t.x, t.z); const tilt = Math.hypot(t.tiltX, t.tiltZ); return d >= streamClear - 1e-6 && d <= streamClear + 5.5 + 1e-6 && tilt >= 0.09; });
  })());

  // 결정성 · 갱신 · dispose
  check('결정성 — 같은 시드/옵션 재실행 시 교목 좌표 완전 동일', (() => {
    const sc2 = scatterLandscape(Object.assign({}, SC_OPTS, { understory: false }));
    let same = sc2.instances.trees.length === sc.instances.trees.length;
    for (let i = 0; i < sc.instances.trees.length && same; i++) {
      const a = sc.instances.trees[i], b = sc2.instances.trees[i];
      if (a.species !== b.species || a.x !== b.x || a.z !== b.z || a.scale !== b.scale || a.yaw !== b.yaw) same = false;
    }
    sc2.dispose();
    return same;
  })());
  check('setWindTime/update — 라이브러리 uTime 전파 · update 누적', (() => {
    sc.setWindTime(3.5);
    const ok1 = SPECIES_IDS.every((id) => lib.species[id].foliageMaterial.userData.uniforms.uTime.value === 3.5);
    sc.update(0.5);
    const ok2 = SPECIES_IDS.every((id) => near(lib.species[id].foliageMaterial.userData.uniforms.uTime.value, 4.0, 1e-9));
    return ok1 && ok2;
  })());
  check('dispose — 인스턴스 메시 정리(공유 라이브러리/풀은 유지)', (() => {
    const sc3 = scatterLandscape(Object.assign({}, SC_OPTS, { treeCount: 30, rockCount: 6, understory: false }));
    const before = sc3.group.children.length;
    sc3.dispose();
    return before > 0 && sc3.group.children.length === 0 && sc3.meshes.length === 0 && lib.species.pine.trunkGeo.attributes.position.count > 0;
  })());
  check('heightAt 생략 — 기본 평지(y=0)로도 동작', (() => {
    const sc4 = scatterLandscape({ seed: 7, library: lib, rockPool: pool, treeCount: 20, rockCount: 4, understory: false, shadowDistance: 999, bounds: { minX: -20, maxX: 20, minZ: -20, maxZ: 20 } });
    const ok = sc4.instances.trees.length > 0 && sc4.instances.trees.every((t) => near(t.y, -0.05, 1e-9));
    sc4.dispose();
    return ok;
  })());
  // sc 정리(라이브러리/풀은 공유이므로 유지)
  sc.dispose();
}

/* ═══════════ E. 쇼케이스 HTML 계약 ═══════════ */
section('E. nature-showcase.html 계약');
{
  check('파일 존재 · 다크엔진 한국어 타이틀', HTML.length > 3000 && HTML.includes('다크엔진 자연·조경 표준'));
  check('three importmap(로컬 벤더) · 모듈 import 3생성기 + 표준', HTML.includes('"three": "./vendor/three/three.module.min.js"') && HTML.includes("from './src/act1/nature_darkengine.js'") && ['createFracturedRockPool', 'createTreeLibrary', 'scatterLandscape', 'NATURE_STANDARD'].every((k) => HTML.includes(k)));
  check('탭 3종 — 바위 풀 20종 / 수목 5종 비교 / 조경 군락 데모', HTML.includes('data-tab="rocks"') && HTML.includes('data-tab="trees"') && HTML.includes('data-tab="landscape"') && HTML.includes('바위 풀 20종') && HTML.includes('수목 5종 비교') && HTML.includes('조경 군락 데모'));
  check('QA 프로브 — __NATURE__ / __NATURE_TAB__ / __NATURE_STEP__ / __NATURE_INFO__', ['window.__NATURE__', 'window.__NATURE_TAB__', 'window.__NATURE_STEP__', 'window.__NATURE_INFO__'].every((k) => HTML.includes(k)));
  check('수동 스텝(?manual=1) 지원 · 탭 쿼리(?tab=)', HTML.includes("params.get('manual') === '1'") && HTML.includes("params.get('tab')"));
  check('시냇가·흙길·S자 유도선 데모 상수 — STREAM_PTS · PATH_PTS · CLEARINGS', HTML.includes('STREAM_PTS') && HTML.includes('PATH_PTS') && HTML.includes('CLEARINGS') && HTML.includes('scatterLandscape({'));
  check('수목 5종 라벨 · 바위 20종 턴테이블', HTML.includes('treeLabel') && HTML.includes('rockSpinners') && HTML.includes('SPECIES_IDS.forEach'));
  check('HTML 외부 URL/CDN 0', !/https?:\/\//.test(HTML));
}

/* ═══════════ F. 소스 위생 ═══════════ */
section('F. 소스 위생');
{
  check('Math.random 호출 0건', !/Math\.random\s*\(/.test(SRC));
  check('외부 URL(http/https) 0건', !/https?:\/\//.test(SRC));
  check('외부 이미지/모델 확장자 참조 0건 (.png/.jpg/.jpeg/.webp/.glb/.gltf)', !/\.(png|jpe?g|webp|glb|gltf)\b/i.test(SRC));
  check('이미지 태그/fetch 0건', !/createElement\(\s*['"]img['"]\s*\)/.test(SRC) && !/\bfetch\s*\(/.test(SRC) && !/new Image\s*\(/.test(SRC));
  check('three 는 로컬 벤더만 import', SRC.includes("from '../../vendor/three/three.module.min.js'") && countOcc(SRC, 'import ') <= 2);
  check('파일 크기 합리적(문서 주석 포함) · export default', SRC.length > 30000 && SRC.includes('export default Object.freeze('));
}

/* ═══════════ G. 기준선 ↔ 측정 일치 ═══════════ */
section('G. 기준선 ↔ 측정 일치');
{
  const R = NATURE_STANDARD.rock, T = NATURE_STANDARD.tree;
  check('바위 기준선 실측 초과 — radialCV/facet/sharp/base/fracture', pool.stats.radialCVMin >= R.minRadialCV && pool.stats.facetRatioMin >= R.minFacetRatio && pool.stats.sharpEdgeRateMin >= R.minSharpEdgeRate && pool.stats.baseContactMin >= R.minBaseContact && pool.stats.fractureDotMin >= R.minFractureDot);
  check('수목 기준선 — 모든 수종 카드 수/안쪽 가지/뿌리/퍼짐/구형 노멀/이끼/aSway 충족', SPECIES_IDS.every((id) => { const m = lib.species[id].meta; return m.cards.total >= T.cardsMin && m.cards.total <= T.cardsMax && m.innerLimbs >= T.innerLimbsMin && m.roots >= T.rootsMin && m.rootFlareRatio >= T.minRootFlareRatio && m.swayMax >= 0.02; }));
  check('scatter 기준선 — 경로 2.8m · 개울 여유 1.8m · 간격 1.9m · 그림자 26m · 군락 42%', NATURE_STANDARD.scatter.pathClear === 2.8 && NATURE_STANDARD.scatter.streamClearPad === 1.8 && NATURE_STANDARD.scatter.minSpacing === 1.9 && NATURE_STANDARD.scatter.shadowDistance === 26 && NATURE_STANDARD.scatter.forestCoverage === 0.42 && NATURE_STANDARD.scatter.deepDeadChance >= 0.15);
}
lib.dispose();
pool.dispose();

console.log('\n════════════════════════════════════════');
console.log(`다크엔진 자연·조경 표준 QA — PASS ${pass} · FAIL ${fail}`);
if (fail > 0) { console.log('실패 목록:'); for (const f of failures) console.log(' - ' + f); process.exitCode = 1; }
