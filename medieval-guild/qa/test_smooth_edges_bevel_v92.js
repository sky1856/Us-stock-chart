// test_smooth_edges_bevel_v92.js — 《다크 솔트》 v92 「곡면 스무딩 · 필요한 각/베벨」 Node 단위·회귀 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_smooth_edges_bevel_v92.js
//
// 아트 디렉션(박지훈 님 2026-12-24 09:40): 「필요한 각만 살리고 라운드 필요한 부분은 부드럽게
//   만들기 위한 노력을 해야 함」
//  · 부드럽게(세그먼트 상향 + 스무스 노멀)
//      1) 던전 기둥 몸통: CylinderGeometry radialSegments 8각 → 28각
//      2) 마을 여신 성소 원형 단상·기둥·화로: 24각→48각 · 10각→20각 · 관 40분할
//      3) 마을 원형 분수/우물: G_loft n:20(초타원 지수 = 사각형에 가까움) → n:2(진짜 원) + 40분할,
//         기단·기둥·윗그릇·테두리·물표면 스무스
//      4) 아치문·원형 테두리·모닥불 링·웨이포인트·포탈 기단·감시탑·통·수레바퀴 등 시야에 걸리는 원형 곡선
//  · 각 유지(Flat/Bevel): 사각 받침·기둥머리, 성벽 흉벽, 성문 석주, 포탈 룬석 아치 블록, 상자·판석,
//       석재 단차 프로파일(분수 0.90→0.98 테두리, 성소 1단→2단→상판) — 소스에서 그대로 남아 있음을 대조한다.
//  · 성능 안전: 새 메시(드로우콜) 없음 — 편집한 블록의 add/메시 수가 그대로임을 센다.
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail ? ' ' + JSON.stringify(detail) : '')); }
}

const D3D = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
const TV45 = readFileSync(new URL('../src/dungeon/town_v45.js', import.meta.url), 'utf8');
const TP4 = readFileSync(new URL('../src/dungeon/town_plaza_v4.js', import.meta.url), 'utf8');
const NPCS = readFileSync(new URL('../src/dungeon/town_npcs_v4.js', import.meta.url), 'utf8');
const TOWN_CORE_SRC = readFileSync(new URL('../src/dungeon/town_core_v4.js', import.meta.url), 'utf8');

/* ── 공통 곡면 판정 도구 ─────────────────────────────────────────────
   부드러운 원형 실루엣 기준: 이웃 분할 사이 각도 간격 ≤ 15° (24각 이상). 8각=45°, 12각=30°, 18각=20° 는 실패. */
const MAX_STEP_DEG = 15;
function maxStep(segs, totalDeg = 360) { return totalDeg / segs; }

/* 스무스 노멀 판정: 원통 옆면 정점 법선의 방위각이 정점 자신의 방위각과 일치하면(면 법선이 아니라 보간 법선)
   스무스 셰이딩이다. 플랫 셰이딩이면 이웃 정점이 같은 면 법선(반 스텝 어긋난 각)을 공유해 오차가 생긴다. */
function cylinderSmoothNormal(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const p = geo.parameters;
  // r147 CylinderGeometry 배치: 앞쪽 (radialSegments+1)×(heightSegments+1) 정점이 옆면(원통 몸통), 그 뒤가 위·아래 캡.
  const torsoCount = (p.radialSegments + 1) * ((p.heightSegments || 1) + 1);
  let worst = 0, samples = 0;
  for (let i = 0; i < Math.min(torsoCount, pos.count); i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    if (r < 1e-6) continue;
    const vAz = Math.atan2(pos.getX(i), pos.getZ(i));
    const nAz = Math.atan2(nor.getX(i), nor.getZ(i));
    let d = Math.abs(vAz - nAz); if (d > Math.PI) d = 2 * Math.PI - d;
    worst = Math.max(worst, d * 180 / Math.PI); samples += 1;
  }
  return { worstDeg: worst, samples };
}

function normalAzimuths(geo) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const out = [];
  for (let i = 0; i < pos.count; i++) {
    if (Math.hypot(pos.getX(i), pos.getZ(i)) < 1e-6) continue;
    if (Math.abs(nor.getY(i)) > 0.5) continue;
    out.push(Math.atan2(nor.getX(i), nor.getZ(i)));
  }
  out.sort((a, b) => a - b);
  const uniq = [];
  for (const a of out) if (!uniq.length || Math.abs(a - uniq[uniq.length - 1]) > 1e-4) uniq.push(a);
  let mx = 0;
  for (let i = 1; i < uniq.length; i++) mx = Math.max(mx, uniq[i] - uniq[i - 1]);
  if (uniq.length > 1) mx = Math.max(mx, (uniq[0] + 2 * Math.PI) - uniq[uniq.length - 1]);
  return { count: uniq.length, maxStepDeg: mx * 180 / Math.PI };
}

/* ════════════════════════════════════════════════════════════════
   1) 던전 기둥 (src/dungeon3d.js)
   ════════════════════════════════════════════════════════════════ */
{
  const mSeg = D3D.match(/const SMOOTH_CYL_SEG = (\d+);/);
  const mBowl = D3D.match(/const SMOOTH_BOWL_SEG = (\d+);/);
  check('던전: SMOOTH_CYL_SEG 상수 28각', !!mSeg && Number(mSeg[1]) === 28, mSeg && mSeg[1]);
  check('던전: SMOOTH_BOWL_SEG 상수 24각', !!mBowl && Number(mBowl[1]) === 24, mBowl && mBowl[1]);
  check('던전: 기둥 몸통은 SMOOTH_CYL_SEG 로 생성(구 8각 하드코딩 제거)',
    /const pil = addCyl\(ob\.r \* 0\.86, ob\.r, 5\.0, pillarMat, ob\.x, 2\.5, ob\.z, SMOOTH_CYL_SEG\);/.test(D3D)
    && !/CylinderGeometry\(ob\.r \* 0\.86, ob\.r, 5\.0, 8\)/.test(D3D));
  check('던전: 기둥 받침·기둥머리 사각 블록(각 유지) 그대로',
    /addBox\(ob\.r \* 2\.5, 0\.42, ob\.r \* 2\.5, pillarMat, ob\.x, 0\.21, ob\.z\)/.test(D3D)
    && /addBox\(ob\.r \* 2\.5, 0\.42, ob\.r \* 2\.5, pillarMat, ob\.x, 5\.05, ob\.z\)/.test(D3D));
  check('던전: 반원 아치 TorusGeometry 36분할·관 8분할(구 6,18)',
    /TorusGeometry\(w \/ 2, 0\.16, 8, 36, Math\.PI\)/.test(D3D) && !/TorusGeometry\(w \/ 2, 0\.16, 6, 18, Math\.PI\)/.test(D3D));
  check('던전: 아치 기둥·창살 사각 부재(각 유지) 그대로',
    /new THREE\.BoxGeometry\(0\.32, h, 0\.34\)/.test(D3D) && /new THREE\.BoxGeometry\(0\.05, h \* 0\.92, 0\.05\)/.test(D3D));
  check('던전: 화롯대·무쇠 화로 20~24각 스무스(SMOOTH_BOWL_SEG/20/24)',
    /addCyl\(ob\.r \* 0\.62, ob\.r \* 0\.4, 1\.3, pillarMat, ob\.x, 0\.65, ob\.z, SMOOTH_BOWL_SEG\)/.test(D3D)
    && /addCyl\(0\.42, 0\.3, 0\.95, MAT\.boneIron, fx2, 0\.48, fz2, 20\)/.test(D3D)
    && /addCyl\(0\.55, 0\.4, 0\.9, MAT\.boneIron, fx2, 0\.45, fz2, 24\)/.test(D3D));
  check('던전: 심연 옥좌 기둥 원통 28각 · 뿔 12각', /addCyl\(0\.55, 0\.7, 5\.2, pillarMat, sx, 2\.6, -bz \+ 1\.2, SMOOTH_CYL_SEG\)/.test(D3D)
    && /new THREE\.ConeGeometry\(0\.5, 2\.6, 12\)/.test(D3D));
  check('던전: 포탈 빛기둥 24각(구 14각)', (D3D.match(/CylinderGeometry\(0\.6, 1\.05, 7, 24, 1, true\)/g) || []).length === 2
    && !/CylinderGeometry\(0\.6, 1\.05, 7, 14, 1, true\)/.test(D3D));

  // 드로우콜 회귀 — 장애물 루프의 메시 추가 횟수(구성) 그대로: addBox 2 + addCyl 3 + coals Mesh 1
  const i0 = D3D.indexOf("if (theme !== 'village') for (const ob of obstacles)");
  const i1 = D3D.indexOf('// 테마별 소품', i0);
  const blk = D3D.slice(i0, i1);
  check('던전: 장애물 블록 메시 수 동일(드로우콜 증가 0)',
    (blk.match(/addBox\(/g) || []).length === 2 && (blk.match(/addCyl\(/g) || []).length === 3 && (blk.match(/new THREE\.Mesh\(/g) || []).length === 1,
    { box: (blk.match(/addBox\(/g) || []).length, cyl: (blk.match(/addCyl\(/g) || []).length, mesh: (blk.match(/new THREE\.Mesh\(/g) || []).length });

  // 실제 three r147 지오메트리로 실루엣·스무스 노멀 검증
  const g28 = new THREE.CylinderGeometry(0.4, 0.45, 5.0, 28);
  const g8 = new THREE.CylinderGeometry(0.4, 0.45, 5.0, 8);
  check('던전 기둥: 28각 radialSegments 파라미터', g28.parameters.radialSegments === 28 && g8.parameters.radialSegments === 8);
  const n28 = normalAzimuths(g28), n8 = normalAzimuths(g8);
  check('던전 기둥: 28각 이웃 분할 간격 12.86° ≤ 15° (부드러운 실루엣)', n28.count === 28 && n28.maxStepDeg <= MAX_STEP_DEG + 0.01 && Math.abs(n28.maxStepDeg - 360 / 28) < 0.01, n28);
  check('던전 기둥: 구 8각(45°)은 기준 초과 — 회귀가 의미 있음', n8.maxStepDeg > MAX_STEP_DEG, n8);
  const sn28 = cylinderSmoothNormal(g28);
  check('던전 기둥: 스무스 노멀(정점 법선=방사형, 오차 < 0.001°)', sn28.samples > 0 && sn28.worstDeg < 0.001, sn28);

  const tArc = new THREE.TorusGeometry(1.0, 0.16, 8, 36, Math.PI);
  const tOld = new THREE.TorusGeometry(1.0, 0.16, 6, 18, Math.PI);
  check('던전 아치: TorusGeometry(8, 36, π) 분할 간격 5° ≤ 7.5°', tArc.parameters.tubularSegments === 36 && tArc.parameters.radialSegments === 8 && maxStep(tArc.parameters.tubularSegments, 180) <= 7.5);
  check('던전 아치: 구 (6,18)은 반원 간격 10° — 기준 초과', maxStep(tOld.parameters.tubularSegments, 180) > 7.5);
}

/* ════════════════════════════════════════════════════════════════
   2) 마을 여신 성소 (src/dungeon/town_plaza_v4.js · createGoddessShrine)
   ════════════════════════════════════════════════════════════════ */
{
  const i0 = TP4.indexOf('export function createGoddessShrine');
  const i1 = TP4.indexOf('export const OUTER_SCENERY_SPEC', i0);
  const sh = TP4.slice(i0, i1);
  check('성소: 단상 4개 원판 48각 + keepRes', (sh.match(/G_cyl\(3\.78, 3\.82, 0\.07, 48, \{ tile: 1\.6, keepRes: true \}\)/g) || []).length === 1
    && /G_cyl\(3\.48, 3\.66, 0\.20, 48, \{ tile: 1\.6, keepRes: true \}\)/.test(sh)
    && /G_cyl\(2\.74, 2\.92, 0\.20, 48, \{ tile: 1\.5, keepRes: true \}\)/.test(sh)
    && /G_cyl\(2\.46, 2\.46, 0\.02, 48, \{ tile: 1\.5, keepRes: true \}\)/.test(sh)
    && !/G_cyl\(3\.78, 3\.82, 0\.07, 24/.test(sh));
  check('성소: 기둥 몸통 20각(구 10각) · 밑 황동 띠 28분할', /G_cyl\(0\.175, 0\.215, COL_H, 20, \{ tile: 1\.2, keepRes: true \}\)/.test(sh)
    && /G_torus\(0\.20, 0\.022, 6, 28\)/.test(sh) && !/G_cyl\(0\.175, 0\.215, COL_H, 10/.test(sh));
  check('성소: 주춧돌·기둥머리 사각 대좌(각 유지) 그대로', /G_box\(0\.48, 0\.16, 0\.48/.test(sh) && /G_box\(0\.44, 0\.16, 0\.44/.test(sh) && /G_box\(0\.54, 0\.09, 0\.54/.test(sh));
  check('성소: 아치 상인방·아래 띠 관 40/34분할(구 26/22)', /G_tube\(pts, 0\.105, \{ closed: false, seg: 40, rad: 8/.test(sh)
    && /G_tube\(pts2, 0\.055, \{ closed: false, seg: 34, rad: 7/.test(sh) && !/seg: 26, rad: 6/.test(sh));
  check('성소: 황금 화로 16~28각 스무스', /G_lathe\(\[\[0\.10, 0\.0\], \[0\.29, 0\.06\], \[0\.36, 0\.20\], \[0\.335, 0\.26\]\], 20,/.test(sh)
    && /G_torus\(0\.345, 0\.022, 6, 28\)/.test(sh));
  check('성소: 단차 프로파일(1단 3.48/3.66→2단 2.74/2.92→상판 2.46 · 높이 0.135/0.30/0.405) 유지',
    /3\.48, 3\.66, 0\.20, 48[^\n]*0\.135/.test(sh) && /2\.74, 2\.92, 0\.20, 48[^\n]*0\.30/.test(sh) && /2\.46, 2\.46, 0\.02, 48[^\n]*0\.405/.test(sh));
  // 드로우콜 회귀 — pa.add 17 · ba.add 6 그대로
  check('성소: 메시 추가 수 동일(드로우콜 증가 0)', (sh.match(/pa\.add\(/g) || []).length === 17 && (sh.match(/ba\.add\(/g) || []).length === 6,
    { pa: (sh.match(/pa\.add\(/g) || []).length, ba: (sh.match(/ba\.add\(/g) || []).length });
}

/* ════════════════════════════════════════════════════════════════
   3) 마을 원형 분수/우물 (src/dungeon/town_v45.js) + 런타임 G_loft/G_cyl 검증
   ════════════════════════════════════════════════════════════════ */
{
  const i0 = TV45.indexOf('/* ═══ 6. 원형 돌 분수');
  const i1 = TV45.indexOf('/* ═══ 7. 철제 가로등', i0);
  const w = TV45.slice(i0, i1);
  check('분수: 물그릇 G_loft 초타원 지수 n:20 → n:2(진짜 원) 9개 링 전부', (w.match(/n: 2 \}/g) || []).length === 9 && !/n: 20 \}/.test(w));
  check('분수: 물그릇 40분할(구 20) · 기단 40각 · 상단 테두리 48분할', /G_loft\(\[[\s\S]*?\], 40, \{ uTile: 4\.4, vTile: 1\.1, keepRes: true \}\)/.test(w)
    && /G_cyl\(1\.30, 1\.40, 0\.16, 40, \{ tile: tt\('stoneCoolDark'\), keepRes: true \}\)/.test(w)
    && /G_cyl\(1\.14, 1\.22, 0\.10, 40, \{ tile: tt\('stoneCool'\), keepRes: true \}\)/.test(w)
    && /G_torus\(1\.11, 0\.055, 8, 48\)/.test(w));
  check('분수: 중앙 받침·기둥·윗그릇·꼭지·물표면 스무스(24/20/24/16/44/36각)',
    /G_cyl\(0\.30, 0\.38, 0\.34, 24,/.test(w) && /G_cyl\(0\.16, 0\.22, 0\.98, 20,/.test(w)
    && /0\.14, 0\.08\]\], 24, \{ uTile: 2\.6, vTile: 0\.7, keepRes: true \}\)/.test(w)
    && /G_disc\(0\.91, 44\)/.test(w) && /G_disc\(0\.43, 36\)/.test(w));
  check('분수: 상단 석재 단차(0.90 테두리 1.15 → 0.98 1.06 → 0.98 0.88 안쪽) 프로파일 유지',
    /y: 0\.90, rx: 1\.15, rz: 1\.15, n: 2 \}/.test(w) && /y: 0\.98, rx: 1\.06, rz: 1\.06, n: 2 \}/.test(w) && /y: 0\.98, rx: 0\.88, rz: 0\.88, n: 2 \}/.test(w));
  check('분수: 옆 돌 받침 2개는 사각 G_box(각 유지) 그대로', /G_box\(0\.42, 0\.3, 0\.34/.test(w) && (w.match(/G_box\(0\.42, 0\.3, 0\.34/g) || []).length === 1);
  check('분수: 메시 추가 수 동일(드로우콜 증가 0)', (w.match(/pa\.add\(/g) || []).length === 11 && (w.match(/new THREE\.Mesh\(/g) || []).length === 3 && (w.match(/new THREE\.Sprite\(/g) || []).length === 1,
    { add: (w.match(/pa\.add\(/g) || []).length, mesh: (w.match(/new THREE\.Mesh\(/g) || []).length, sprite: (w.match(/new THREE\.Sprite\(/g) || []).length });

  // 런타임 — 실제 town_core_v4 지오메트리 빌더로 원형도 검증(three r147 어댑터 로더)
  register(new URL('./three_node_loader_v89.mjs', import.meta.url).href, import.meta.url);
  const CORE = await import('../src/dungeon/town_core_v4.js');
  check('town_core: TQ 기본 1', CORE.TQ.seg === 1 && CORE.TQ.patch === 1 && CORE.TQ.rad === 1);
  const gcyl = CORE.G_cyl(1.30, 1.40, 0.16, 40, { keepRes: true });
  check('G_cyl 40각: radialSegments 40', gcyl.parameters && gcyl.parameters.radialSegments === 40);
  const sn = cylinderSmoothNormal(gcyl);
  check('G_cyl 40각: 스무스 노멀(정점 법선=방사형)', sn.samples > 0 && sn.worstDeg < 0.001, sn);

  // G_loft 초타원 지수: n=2 는 모든 방위에서 반지름 일정(원), n=20 은 45° 모서리에서 36% 부풀어 사각형처럼 보인다
  function ringRoundness(rings, seg) {
    const g = CORE.G_loft(rings, seg, { keepRes: true });
    const pos = g.attributes.position;
    const rx = rings[0].rx;
    let minR = Infinity, maxR = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i); if (Math.abs(y - rings[0].y) > 1e-6) continue;
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    }
    return { minR, maxR, dev: (maxR - minR) / rx, verts: pos.count };
  }
  const newRing = ringRoundness([{ y: 0.26, rx: 1.14, rz: 1.14, n: 2 }, { y: 0.40, rx: 1.12, rz: 1.12, n: 2 }], 40);
  const oldRing = ringRoundness([{ y: 0.26, rx: 1.14, rz: 1.14, n: 20 }, { y: 0.40, rx: 1.12, rz: 1.12, n: 20 }], 40);
  check('G_loft n:2+40분할: 링 반지름 편차 < 0.1%(진짜 원)', newRing.deg === undefined && newRing.dev < 0.001 && newRing.verts === 82, newRing);
  check('G_loft 구 n:20: 반지름 편차 > 30%(모서리 있는 초타원 — 회귀가 의미 있음)', oldRing.dev > 0.3, oldRing);
  const lOld = CORE.G_loft([{ y: 0.26, rx: 1.14, rz: 1.14, n: 2 }, { y: 0.40, rx: 1.12, rz: 1.12, n: 2 }], 20, { keepRes: true });
  check('G_loft 40분할: 정점 82개(구 20분할 42개 → 실루엣 2배)', newRing.verts === 82 && lOld.attributes.position.count === 42);

  // 공유 재질·드로우콜 — 분수는 PartAssembler 병합 1메시(pa.add 수 그대로) · town_core G_cyl 은 qseg 로 TQ 만 곱한다
  check('town_core: G_cyl 은 qseg(TQ.seg 기본 1)만 사용 — 세그먼트 하드 축소 없음', /export function G_cyl\(rTop, rBot, h, seg, opt\)[\s\S]*?qseg\(seg \|\| 16, opt\)/.test(TOWN_CORE_SRC));
}

/* ════════════════════════════════════════════════════════════════
   4) 마을 아치문·성문·웨이포인트·포탈·감시탑·모닥불·통·수레 (town_v45.js)
   ════════════════════════════════════════════════════════════════ */
{
  check('아치문: G_archDoorGeo·G_halfDiscGeo curveSegments 28(구 10)',
    (TV45.match(/curveSegments: 28/g) || []).length === 2 && !/curveSegments: 10 \}\)/.test(TV45));
  check('성문 아치: 32표본·관 40분할(구 14표본·22분할)', /for \(let i = 0; i <= 32; i\+\+\) \{ const a = Math\.PI \* \(i \/ 32\); archPts\.push/.test(TV45)
    && /G_tube\(archPts, 0\.36, \{ closed: false, seg: 40, rad: 9/.test(TV45));
  check('성문 석주·문루·쇠창살 사각 부재(각 유지) 그대로', /G_box\(1\.05, 4\.3, 1\.0/.test(TV45) && /성문 쇠창살/.test(TV45));
  check('웨이포인트: 기단 36각 · 황동 테두리 48분할 · 모서리 돌기둥 사각 G_box 유지',
    /G_cyl\(0\.98, 1\.08, 0\.09, 36, \{ tile: tt\('rubbleDark'\), keepRes: true \}\)/.test(TV45)
    && /G_torus\(0\.78, 0\.028, 6, 48\)/.test(TV45) && /G_box\(0\.20, 0\.8, 0\.20/.test(TV45));
  check('포탈: 기단 48각 · 수호 룬석 16각 · 빛기둥 32각, 룬석 아치 블록 12개 G_box(각 유지) 그대로',
    /G_cyl\(2\.55, 2\.85, 0\.16, 48, \{ tile: tt\('rubbleDark'\), keepRes: true \}\)/.test(TV45)
    && /G_cyl\(0\.34, 0\.46, 2\.1, 16,/.test(TV45)
    && /CylinderGeometry\(0\.55, 1\.0, 5\.6, 32, 1, true\)/.test(TV45)
    && /for \(let i = 0; i < 12; i\+\+\) \{\s*const a = \(i \/ 12\) \* TAU \+ 0\.26;/.test(TV45) && /포탈 룬석 아치 블록/.test(TV45));
  check('감시탑: 몸통·띠·상단 24각 · 지붕 원뿔 24각(구 12각)',
    /G_cyl\(tr, tr \* 1\.16, th, 24, \{ tile: tt\('darkStone'\), keepRes: true \}\)/.test(TV45)
    && /new THREE\.ConeGeometry\(tr \* 1\.32, tr \* 2\.2, 24\)/.test(TV45));
  check('모닥불: 돌 고리 입자 세부도 1 · 재받이 24각 · 통나무 의자 16각',
    /G_ico\(0\.11 \+ rng\(\) \* 0\.05, 1\)/.test(TV45) && /G_cyl\(0\.44, 0\.48, 0\.04, 24,/.test(TV45) && /G_cyl\(0\.19, 0\.21, 1\.35, 16,/.test(TV45));
  check('통·수레바퀴: 통 옆판 20각 · 철테 24분할 · 뚜껑 20각 · 수레 테두리 32분할 · 축 16각',
    /G_lathe\(prof, 20, \{ uTile: r \* 4, vTile: h \/ 0\.6, keepRes: true \}\)/.test(TV45)
    && /G_torus\(\(k === 0\.5 \? r : r \* 0\.90\) \+ 0\.012, 0\.022, 6, 24\)/.test(TV45)
    && /G_disc\(r \* 0\.82, 20\)/.test(TV45) && /G_torus\(0\.5, 0\.065, 8, 32\)/.test(TV45) && /G_cyl\(0\.11, 0\.11, 0\.2, 16,/.test(TV45));
  check('가로등: 돌 받침 16각 · 철제 기둥 16각 · 호박 등 유리 10각 · 사각 등갓 판 유지', /G_cyl\(0\.24, 0\.34, 0\.34, 16,/.test(TV45)
    && /G_cyl\(0\.05, 0\.09, 3\.15, 16,/.test(TV45) && /G_cyl\(0\.13, 0\.155, 0\.32, 10,/.test(TV45) && /G_box\(0\.22, 0\.06, 0\.22/.test(TV45));
}

/* ════════════════════════════════════════════════════════════════
   5) 여신 아틀라스 곡면 아치 (town_npcs_v4.js) — 50° 호 12분할 → 24분할
   ════════════════════════════════════════════════════════════════ */
{
  check('여신 아틀라스: 곡면 아치 24분할(구 12분할)', /CylinderGeometry\(ATLAS_R, ATLAS_R, ATLAS_H, 24, 1, true, -ATLAS_ARC \/ 2, ATLAS_ARC\)/.test(NPCS)
    && !/CylinderGeometry\(ATLAS_R, ATLAS_R, ATLAS_H, 12, 1, true/.test(NPCS));
  check('여신 아틀라스: 삼각형 통계 48(12분할×2→24분할×2)', /step: ATLAS_STEP, tris: 48, arcDeg:/.test(NPCS));
  check('여신 아틀라스: FrontSide·고정 정면 계약 유지(기존 v89 테스트 대상)', /name: 'choco_atlas_arc'[^\n]*side: THREE\.FrontSide/.test(NPCS));
}

console.log(`SMOOTH-EDGES v92 QA: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
