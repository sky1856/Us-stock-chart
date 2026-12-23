// test_monster_ally_detail_v86.js — 《다크 솔트》 v86 몬스터·동료 3D 디테일 고도화 모듈 Node 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_monster_ally_detail_v86.js
//
// · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 를 createRequire 로 불러 실지오메트리로 검증
// · 12종 × PC/모바일 LOD: 파츠 해석(bone·mat·geo) · 삼각형/예산 · 노멀 방향 불일치 0 · 중복 삼각 0 ·
//   퇴화 0 · NaN 0 · rimQuad 0 · 스킨드 메시 22본 결합 · dispose 누수 0/boneInverses 원복 ·
//   fitScale(기본 ON) 좌승 S(sf) / opt-out 보존 · 대비 재질 2종 PBR · 결정론 · fail-closed · idempotent
// · DOT REVIEW 회귀(§8): dispose 2/3회 멱등 · 재부착 후 stale handle dispose 무손상 ·
//   파츠 생성/mesh bind 중 강제 throw 롤백(geos/ownedMats/mesh 누수 0 · 이전 handle 보존) ·
//   애니메이션 중 재부착 안전(rest/bind pose bake) ·
//   rigRoot.add 강제 throw 시 기존 handle/boneInverses 보존 롤백 · createDetailMaterialsV86 shade throw 시 trim dispose 1회
import { createRequire } from 'node:module';
import {
  MODULE_ID, MODULE_VERSION, DETAIL_V86_KINDS, DETAIL_V86_MONSTER_KINDS, DETAIL_V86_ALLY_KINDS,
  DETAIL_V86_LAYERS, DETAIL_V86_LODS, DETAIL_V86_BUDGETS, DETAIL_V86_MOBILE_RATIO_MAX, RIM_QUAD_V86,
  V86_CONTRAST_MAT_KEYS, estimateTris, lowGeoV86, resolveDetailLodV86, buildDetailSpecV86,
  detailSpecStatsV86, checkBudgetV86, createDetailMaterialsV86, makeConeGeomV86,
  attachMonsterAllyDetailV86, validateDetailGeometryV86,
} from '../src/dungeon/monster_ally_detail_v86.js';
import { BONES_22, NATURAL_HEIGHT, kindSpec, createActor3D } from '../src/dungeon/darkchoco_actors_3d_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass += 1; else { fail += 1; console.error('FAIL ' + label); } }
const near = (a, b, eps = 1e-6) => Number.isFinite(a) && Math.abs(a - b) <= eps;

/* ── 1. 상수 ─────────────────────────────────────────────────────────── */
ok(MODULE_ID === 'monster_ally_detail_v86' && MODULE_VERSION === '86.0.0', 'module id/version');
ok(DETAIL_V86_KINDS.length === 12 && DETAIL_V86_MONSTER_KINDS.length === 5 && DETAIL_V86_ALLY_KINDS.length === 7, 'kind groups 5+7');
ok(new Set(DETAIL_V86_KINDS).size === 12, 'kinds unique');
ok(DETAIL_V86_LAYERS.join(',') === 'plate,silhouette,contrast', 'layers');
ok(DETAIL_V86_LODS.join(',') === 'desktop,mobile', 'lods');
ok(RIM_QUAD_V86 === 0, 'RIM_QUAD_V86 === 0');
ok(V86_CONTRAST_MAT_KEYS.join(',') === 'trim,shade', 'contrast mat keys');
ok(DETAIL_V86_MOBILE_RATIO_MAX > 0 && DETAIL_V86_MOBILE_RATIO_MAX <= 0.6, 'mobile ratio cap');

/* ── 2. 지오메트리 지표 vs r147 실지오메트리 ─────────────────────────── */
const GEO_SAMPLES = [
  ['box', 0.1, 0.2, 0.3], ['cyl', 0.05, 0.04, 0.1, 8], ['cyl', 0.05, 0.04, 0.1, 8, true],
  ['cyl', 0.05, 0.04, 0.1, 10, true], ['cone', 0.03, 0.12, 5], ['cone', 0.04, 0.2, 6],
  ['sph', 0.05, 7, 5], ['sph', 0.1, 10, 6], ['torus', 0.1, 0.015, 4, 10], ['torus', 0.17, 0.024, 5, 12],
  ['octa', 0.03],
];
const mkGeo = (g) => {
  const t = g[0];
  if (t === 'box') return new THREE.BoxGeometry(g[1], g[2], g[3]);
  if (t === 'cyl') return new THREE.CylinderGeometry(g[1], g[2], g[3], g[4], 1, !!g[5]);
  if (t === 'cone') return makeConeGeomV86(THREE, g[1], g[2], g[3]);
  if (t === 'sph') return new THREE.SphereGeometry(g[1], g[2], g[3]);
  if (t === 'torus') return new THREE.TorusGeometry(g[1], g[2], g[3], g[4]);
  if (t === 'octa') return new THREE.OctahedronGeometry(g[1], 0);
  return null;
};
for (const g of GEO_SAMPLES) {
  const geo = mkGeo(g);
  const idx = geo.index ? geo.index.count : geo.attributes.position.count;
  ok(Math.round(idx / 3) === estimateTris(g), 'estimateTris ' + g.join(',') + ' ' + (idx / 3) + ' vs ' + estimateTris(g));
  geo.dispose();
}
// 저해상도 변환 — 세그먼트 절반(하한 유지) & 삼각형 감소 또는 동일
for (const g of GEO_SAMPLES) {
  const low = lowGeoV86(g);
  ok(estimateTris(low) <= estimateTris(g), 'lowGeo <= high ' + g.join(','));
  ok(estimateTris(low) >= 0, 'lowGeo tris >= 0 ' + g.join(','));
}
ok(resolveDetailLodV86({}) === 'desktop' && resolveDetailLodV86({ lodge: 0 }) === 'desktop', 'lod default desktop');
ok(resolveDetailLodV86({ mobile: true }) === 'mobile' && resolveDetailLodV86({ lod: 'mobile' }) === 'mobile', 'lod mobile');
ok(resolveDetailLodV86(null) === 'desktop', 'lod null -> desktop');

/* ── 3. 스펙 무결성 ──────────────────────────────────────────────────── */
const BASE_MAT_KEYS = ['cloth', 'cloth2', 'leather', 'leather2', 'metal', 'metal2', 'armor', 'armor2', 'accent', 'horn', 'wood', 'wood2', 'dark', 'eye', 'glow', 'glass', 'bone', 'bone2', 'rust', 'lava', 'lavaS', 'rope', 'cape', 'skin', 'skin2', 'hair', 'boot', 'ember'];
ok(buildDetailSpecV86('__nope__') === null && buildDetailSpecV86('constructor') === null && buildDetailSpecV86(null) === null, 'spec fail-closed');
ok(detailSpecStatsV86('__nope__') === null, 'stats fail-closed');
ok(checkBudgetV86('__nope__', 'desktop', 1, 1).ok === false, 'budget fail-closed');

for (const kind of DETAIL_V86_KINDS) {
  for (const lod of DETAIL_V86_LODS) {
    const parts = buildDetailSpecV86(kind, { lod });
    ok(Array.isArray(parts) && parts.length > 0 && Object.isFrozen(parts), kind + ':' + lod + ' frozen spec');
    let tris = 0; const layers = { plate: 0, silhouette: 0, contrast: 0 }; const ids = new Set();
    let valid = true;
    for (const p of parts) {
      if (!(BONES_22.includes(p.bone) && (BASE_MAT_KEYS.includes(p.mat) || V86_CONTRAST_MAT_KEYS.includes(p.mat)) && DETAIL_V86_LAYERS.includes(p.layer) && estimateTris(p.geo) > 0)) valid = false;
      if (ids.has(p.id)) valid = false; ids.add(p.id);
      if (!(p.pos.length === 3 && p.rot.length === 3 && p.scale.length === 3 && [...p.pos, ...p.rot, ...p.scale].every(Number.isFinite))) valid = false;
      if (p.scale.some((v) => !(v > 0))) valid = false; // 음수 스케일(법선 뒤집힘) 금지
      tris += estimateTris(p.geo); layers[p.layer] += estimateTris(p.geo);
    }
    ok(valid, kind + ':' + lod + ' part fields valid');
    const st = detailSpecStatsV86(kind, { lod });
    ok(st.tris === tris && st.parts === parts.length && st.layers.plate === layers.plate && st.layers.silhouette === layers.silhouette && st.layers.contrast === layers.contrast, kind + ':' + lod + ' stats match');
    ok(layers.plate > 0 && layers.silhouette > 0 && layers.contrast > 0, kind + ':' + lod + ' all 3 layers');
  }
  // 모바일 파츠는 데스크톱 파츠의 부분집합(id 기준)
  const d = buildDetailSpecV86(kind, { lod: 'desktop' }).map((p) => p.id);
  const m = buildDetailSpecV86(kind, { lod: 'mobile' }).map((p) => p.id);
  ok(m.every((id) => d.includes(id)) && m.length <= d.length, kind + ' mobile subset of desktop');
}

/* ── 4. 실부착 — 12종 × 2 LOD ───────────────────────────────────────── */
const snapInv = (sk) => sk ? sk.boneInverses.map((x) => x.elements.slice()) : null;
const invEq = (a, b, sf = 1) => {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) for (let e = 0; e < 16; e += 1) {
    // 기대: S(sf) 좌승 → 3×3 블록(0..2,4..6,8..10)은 sf 배, 그 외는 그대로
    const row = e % 4; // Matrix4.elements 는 열 우선(column-major)
    const expect = (row >= 0 && row <= 2) ? b[i][e] * sf : b[i][e]; // S(sf) 좌승 = 상위 3행 전체(변환열 포함) × sf
    if (Math.abs(a[i][e] - expect) > 1e-9) return false;
  }
  return true;
};
const countDetailMeshes = (model) => { let n = 0; model.group.traverse((o) => { if (o.isMesh && o.name && o.name.startsWith('DetailV86_')) n += 1; }); return n; };
const countNonDetailTris = (model) => { let t = 0; model.group.traverse((o) => { if (o.isMesh && !(o.name && o.name.startsWith('DetailV86_'))) { const g = o.geometry; const c = g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0); t += Math.floor(c / 3); } }); return t; };

for (const kind of DETAIL_V86_KINDS) {
  const spec = kindSpec(kind);
  const sf = (spec.h || NATURAL_HEIGHT) / NATURAL_HEIGHT;
  const baseStats = DETAIL_V86_BUDGETS[kind];
  ok(!!baseStats, kind + ' has budget row');
  let desktopAdded = 0, mobileAdded = 0;
  for (const lod of DETAIL_V86_LODS) {
    const model = createActor3D(THREE, kind, { seed: 7 });
    ok(!!model, kind + ' actor created');
    const rig = model.bones.pelvis.parent;
    const sk = rig && rig.userData ? rig.userData.actor3DSkeleton : null;
    ok(!!sk, kind + ' skeleton exists');
    const invBefore = snapInv(sk);
    const preTris = countNonDetailTris(model);
    // model.stats.tris 는 aura VFX 부착 전 스냅샷(아즈고라스 등은 aura 14 tris 제외) — 예산표 baseTris 와 일치 확인
    ok(model.stats.tris === baseStats.baseTris, kind + ' stats.tris == budget.baseTris ' + model.stats.tris + '/' + baseStats.baseTris);
    const hd = attachMonsterAllyDetailV86(THREE, model, { lod });
    ok(hd.ok === true && hd.kind === kind && hd.lod === lod, kind + ':' + lod + ' attach ok');
    ok(hd.skipped.length === 0, kind + ':' + lod + ' skipped 0: ' + hd.skipped.join(','));
    const st = detailSpecStatsV86(kind, { lod });
    ok(hd.triangles === st.tris, kind + ':' + lod + ' triangles == spec ' + hd.triangles + '/' + st.tris);
    ok(hd.layers.plate === st.layers.plate && hd.layers.silhouette === st.layers.silhouette && hd.layers.contrast === st.layers.contrast, kind + ':' + lod + ' layers match');
    ok(hd.meshes.length >= 1 && hd.meshes.length <= baseStats[lod].meshes, kind + ':' + lod + ' mesh count <= cap ' + hd.meshes.length + '/' + baseStats[lod].meshes);
    const bud = checkBudgetV86(kind, lod, hd.triangles, hd.meshes.length);
    ok(bud.ok === true && hd.triangles <= baseStats[lod].tris, kind + ':' + lod + ' budget ok ' + hd.triangles + '/' + baseStats[lod].tris);
    ok(hd.budget && hd.budget.ok === true, kind + ':' + lod + ' handle.budget ok');
    // 지오메트리 검증
    const vd = validateDetailGeometryV86(THREE, hd);
    ok(vd.ok === true, kind + ':' + lod + ' geometry valid');
    ok(vd.normalMismatch === 0 && vd.normalLengthBad === 0 && vd.degenerate === 0 && vd.duplicateFaces === 0 && vd.rimQuads === 0 && vd.rimQuadDuplicates === 0 && vd.nanCount === 0 && vd.negativeScale === 0, kind + ':' + lod + ' geometry zeros ' + JSON.stringify({ nm: vd.normalMismatch, nl: vd.normalLengthBad, dg: vd.degenerate, dp: vd.duplicateFaces, rq: vd.rimQuads, nn: vd.nanCount, ns: vd.negativeScale }));
    ok(vd.triangles === hd.triangles && vd.checkedMeshes === hd.meshes.length, kind + ':' + lod + ' validated tris/mesh count');
    ok(hd.geos.every((g) => g.userData && g.userData.v86RimQuad === 0 && g.userData.actor3DV86Detail === true), kind + ':' + lod + ' no rimQuad meta');
    // 스킨드 메시 · 22본 공유
    ok(hd.meshes.every((m) => m.isSkinnedMesh && m.skeleton && m.skeleton.bones.length === 22 && m.geometry.attributes.skinIndex && m.geometry.attributes.skinWeight && m.frustumCulled === false), kind + ':' + lod + ' skinned 22-bone');
    ok(hd.meshes.every((m) => m.parent === rig), kind + ':' + lod + ' detail attached to rigRoot');
    // 대비 재질 2종 소유 + 기존 재질 재사용
    ok(Object.keys(hd.materials).length === 2 && hd.materials.trim.roughness === 0.24 && hd.materials.trim.metalness === 0.9 && hd.materials.shade.roughness === 0.96 && hd.materials.shade.metalness === 0, kind + ':' + lod + ' contrast mats');
    ok(!!hd.materials.trim.userData.a3dBaseEmissive && !!hd.materials.shade.userData.a3dBaseEmissive, kind + ':' + lod + ' flash meta');
    // fitScale 기본 ON — boneInverses = S(sf) 좌승
    if (Math.abs(sf - 1) <= 1e-6) {
      ok(hd.fitScale === 0 && invEq(snapInv(sk), invBefore, 1), kind + ':' + lod + ' sf=1 no fit change');
    } else {
      ok(hd.fitScale === sf && invEq(snapInv(sk), invBefore, sf), kind + ':' + lod + ' fitScale S(sf) premultiplied');
    }
    // 원본(비-디테일) 삼각형 수 불변
    ok(countNonDetailTris(model) === preTris, kind + ':' + lod + ' base tris unchanged');
    if (lod === 'desktop') desktopAdded = hd.triangles; else mobileAdded = hd.triangles;
    // update/flash 안전성
    let upOk = true;
    try { model.update(0.016, 2.0, { flash: 0.35, moving: true }); model.update(0.016, 2.2, {}); model.group.updateMatrixWorld(true); } catch (e) { upOk = false; }
    ok(upOk, kind + ':' + lod + ' update/flash safe');
    // dispose — 누수 0 · boneInverses 원복 · 핸들 제거
    hd.dispose();
    ok(countDetailMeshes(model) === 0, kind + ':' + lod + ' dispose removes detail meshes');
    ok(!model.detailV86, kind + ':' + lod + ' dispose clears model.detailV86');
    ok(invEq(snapInv(sk), invBefore, 1), kind + ':' + lod + ' dispose restores boneInverses');
    ok(countNonDetailTris(model) === preTris, kind + ':' + lod + ' dispose base tris unchanged');
    model.dispose();
  }
  ok(mobileAdded / desktopAdded <= DETAIL_V86_MOBILE_RATIO_MAX + 1e-9, kind + ' mobile ratio ' + (mobileAdded / desktopAdded).toFixed(3));
}

/* ── 5. fitScale:false (opt-out) ─────────────────────────────────────── */
for (const kind of ['azgorath', 'corrupted_demon', 'skeleton_champion']) {
  const model = createActor3D(THREE, kind, { seed: 7 });
  const sk = model.bones.pelvis.parent.userData.actor3DSkeleton;
  const invBefore = snapInv(sk);
  const hd = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop', fitScale: false });
  ok(hd.ok && hd.fitScale === 0, kind + ' fitScale:false applied 0');
  ok(invEq(snapInv(sk), invBefore, 1), kind + ' fitScale:false boneInverses preserved');
  hd.dispose(); model.dispose();
}

/* ── 6. idempotent(재부착) & 결정론 ─────────────────────────────────── */
{
  const m = createActor3D(THREE, 'ally_korban', { seed: 7 });
  const h1 = attachMonsterAllyDetailV86(THREE, m, { lod: 'desktop' });
  const t1 = h1.triangles, n1 = countDetailMeshes(m);
  const h2 = attachMonsterAllyDetailV86(THREE, m, { lod: 'desktop' });
  ok(h2.ok && h2.triangles === t1 && countDetailMeshes(m) === n1, 'reattach idempotent (no leak)');
  h2.dispose(); m.dispose();
  const a = createActor3D(THREE, 'azgorath', { seed: 7 });
  const b = createActor3D(THREE, 'azgorath', { seed: 7 });
  const ha = attachMonsterAllyDetailV86(THREE, a, { lod: 'mobile' });
  const hb = attachMonsterAllyDetailV86(THREE, b, { lod: 'mobile' });
  ok(ha.triangles === hb.triangles && ha.meshes.length === hb.meshes.length && ha.meshes.map((x) => x.name).join('|') === hb.meshes.map((x) => x.name).join('|'), 'deterministic mobile');
  ha.dispose(); hb.dispose(); a.dispose(); b.dispose();
}

/* ── 7. 대비 재질 파생 & fail-closed ─────────────────────────────────── */
{
  const mats = createDetailMaterialsV86(THREE, { accent: { color: new THREE.Color(0xc9a24a) }, metal: { color: new THREE.Color(0x9aa4b4) }, cloth: { color: new THREE.Color(0x3a3228) } });
  ok(mats.trim.isMeshStandardMaterial && mats.trim.roughness === 0.24 && mats.trim.metalness === 0.9, 'trim pbr');
  ok(mats.shade.isMeshStandardMaterial && mats.shade.roughness === 0.96 && mats.shade.metalness === 0 && mats.shade.side === THREE.DoubleSide, 'shade pbr');
  ok(mats.shade.roughness - mats.trim.roughness >= 0.6 && mats.trim.metalness - mats.shade.metalness >= 0.8, 'contrast delta');
  ok(mats.trim.name === 'a3d_v86_trim' && mats.shade.name === 'a3d_v86_shade', 'mat names');
  mats.trim.dispose(); mats.shade.dispose();
  const m2 = createDetailMaterialsV86(THREE, null);
  ok(m2.trim && m2.shade, 'materials from null baseMats fallback');
  m2.trim.dispose(); m2.shade.dispose();
}
ok(attachMonsterAllyDetailV86(THREE, null).ok === false, 'null model fail-closed');
ok(attachMonsterAllyDetailV86(null, {}).ok === false, 'null THREE fail-closed');
ok(attachMonsterAllyDetailV86(THREE, { isActor3D: true, actorKind: 'constructor', bones: {}, group: {} }).ok === false, 'prototype kind fail-closed');
{
  const villager = createActor3D(THREE, 'npc_villager_m', { seed: 1 });
  const r = attachMonsterAllyDetailV86(THREE, villager, { lod: 'desktop' });
  ok(r.ok === false && String(r.reason).startsWith('unsupported_kind'), 'unregistered kind fail-closed');
  ok(countDetailMeshes(villager) === 0, 'fail-closed leaves no mesh');
  villager.dispose();
}
ok(validateDetailGeometryV86(THREE, null).ok === false && validateDetailGeometryV86(THREE, { ok: false }).ok === false, 'validate fail-closed');

/* ── 8. DOT REVIEW 차단점 회귀 — dispose 멱등성 · stale handle · throw 롤백 · 애니메이션 안전 bake ── */
const deepInvEq = (a, b, eps = 1e-9) => {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) for (let e = 0; e < 16; e += 1) if (Math.abs(a[i][e] - b[i][e]) > eps) return false;
  return true;
};

/* 8-1. dispose() 2회/3회 반복 멱등성 (sf=2.5급 대형 몬스터 azgorath) */
{
  const kind = 'azgorath';
  const sf = kindSpec(kind).h / NATURAL_HEIGHT;
  ok(Math.abs(sf - 2.5) < 0.1, 'dot1: azgorath sf ~= 2.5 (' + sf.toFixed(3) + ')');
  const model = createActor3D(THREE, kind, { seed: 7 });
  const sk = model.bones.pelvis.parent.userData.actor3DSkeleton;
  const invBefore = snapInv(sk);
  const hd = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  ok(hd.ok === true && Math.abs(hd.fitScale - sf) < 1e-9, 'dot1: fitted attach');
  ok(invEq(snapInv(sk), invBefore, sf), 'dot1: boneInverses = S(sf) after attach');
  let matDispose = 0, geoDispose = 0;
  hd.materials.trim.addEventListener('dispose', () => { matDispose += 1; });
  hd.materials.shade.addEventListener('dispose', () => { matDispose += 1; });
  for (const g of hd.geos) g.addEventListener('dispose', () => { geoDispose += 1; });
  const matN = 2, geoN = hd.geos.length;
  ok(geoN >= 1, 'dot1: has owned geos');
  hd.dispose();
  ok(deepInvEq(snapInv(sk), invBefore), 'dot1: dispose #1 restores original boneInverses (1.0)');
  ok(countDetailMeshes(model) === 0 && !model.detailV86 && hd.disposed === true && hd.fitScale === 0, 'dot1: dispose #1 clears handle/meshes');
  ok(matDispose === matN && geoDispose === geoN, 'dot1: dispose #1 disposes own resources once');
  hd.dispose(); hd.dispose();
  ok(deepInvEq(snapInv(sk), invBefore), 'dot1: dispose #2/#3 keep boneInverses original (no 0.4 shrink)');
  ok(matDispose === matN && geoDispose === geoN, 'dot1: dispose #2/#3 no double dispose');
  ok(countDetailMeshes(model) === 0 && !model.detailV86, 'dot1: state stable after 2/3 calls');
  const hd2 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  ok(hd2.ok && invEq(snapInv(sk), invBefore, sf), 'dot1: reattach after dispose ok');
  hd2.dispose(); hd2.dispose(); hd2.dispose();
  ok(deepInvEq(snapInv(sk), invBefore), 'dot1: 3 repeated disposals restore exactly');
  model.dispose();
}

/* 8-2. 재부착 후 stale handle dispose — 새 모델 boneInverses · mesh 무손상 */
{
  const kind = 'azgorath';
  const sf = kindSpec(kind).h / NATURAL_HEIGHT;
  const model = createActor3D(THREE, kind, { seed: 7 });
  const rig = model.bones.pelvis.parent;
  const sk = rig.userData.actor3DSkeleton;
  const invBefore = snapInv(sk);
  const h1 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  ok(h1.ok && Math.abs(h1.fitScale - sf) < 1e-9, 'dot2: h1 fitted');
  const h2 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  ok(h2.ok === true && h1.disposed === true, 'dot2: reattach auto-disposes h1');
  ok(invEq(snapInv(sk), invBefore, sf), 'dot2: boneInverses = S(sf) once after reattach (not squared)');
  const invWithH2 = snapInv(sk);
  const nH2 = countDetailMeshes(model);
  ok(nH2 === h2.meshes.length && h2.meshes.every((m) => m.parent === rig), 'dot2: h2 meshes attached');
  let h2GeoDispose = 0, h2MatDispose = 0;
  for (const g of h2.geos) g.addEventListener('dispose', () => { h2GeoDispose += 1; });
  h2.materials.trim.addEventListener('dispose', () => { h2MatDispose += 1; });
  h2.materials.shade.addEventListener('dispose', () => { h2MatDispose += 1; });
  h1.dispose(); h1.dispose();
  ok(deepInvEq(snapInv(sk), invWithH2), 'dot2: stale h1.dispose() does not touch new boneInverses');
  ok(countDetailMeshes(model) === nH2 && h2.meshes.every((m) => m.parent === rig), 'dot2: stale dispose keeps h2 meshes attached');
  ok(model.detailV86 === h2 && h2.disposed === false, 'dot2: h2 remains registered');
  ok(h2GeoDispose === 0 && h2MatDispose === 0, 'dot2: stale dispose does not dispose h2 resources');
  ok(validateDetailGeometryV86(THREE, h2).ok === true, 'dot2: h2 geometry still valid after stale dispose');
  h2.dispose();
  ok(deepInvEq(snapInv(sk), invBefore) && countDetailMeshes(model) === 0 && !model.detailV86, 'dot2: h2 dispose restores original');
  h1.dispose();
  ok(deepInvEq(snapInv(sk), invBefore), 'dot2: stale h1.dispose() after h2 dispose leaves boneInverses');
  model.dispose();
}

/* 8-3. 파츠 생성 / mesh bind 도중 강제 throw → geos/ownedMats/mesh 누수 0 · 이전 handle 보존 · boneInverses 원복 */
function makeThrowHarness(THREE) {
  const createdGeos = [], createdMats = [];
  const disposedGeos = new Set(), disposedMats = new Set();
  const O = {
    BoxGeometry: THREE.BoxGeometry, CylinderGeometry: THREE.CylinderGeometry, SphereGeometry: THREE.SphereGeometry,
    TorusGeometry: THREE.TorusGeometry, OctahedronGeometry: THREE.OctahedronGeometry, BufferGeometry: THREE.BufferGeometry,
    SkinnedMesh: THREE.SkinnedMesh, MeshStandardMaterial: THREE.MeshStandardMaterial,
    bgDispose: THREE.BufferGeometry.prototype.dispose, toNonIndexed: THREE.BufferGeometry.prototype.toNonIndexed,
    matDispose: THREE.Material.prototype.dispose, skinnedBind: THREE.SkinnedMesh.prototype.bind,
  };
  THREE.BoxGeometry = function (...a) { const g = new O.BoxGeometry(...a); createdGeos.push(g); return g; };
  THREE.CylinderGeometry = function (...a) { const g = new O.CylinderGeometry(...a); createdGeos.push(g); return g; };
  THREE.SphereGeometry = function (...a) { const g = new O.SphereGeometry(...a); createdGeos.push(g); return g; };
  THREE.TorusGeometry = function (...a) { const g = new O.TorusGeometry(...a); createdGeos.push(g); return g; };
  THREE.OctahedronGeometry = function (...a) { const g = new O.OctahedronGeometry(...a); createdGeos.push(g); return g; };
  THREE.BufferGeometry = function (...a) { const g = new O.BufferGeometry(...a); createdGeos.push(g); return g; };
  THREE.MeshStandardMaterial = function (...a) { const m = new O.MeshStandardMaterial(...a); createdMats.push(m); return m; };
  // 주의: THREE.BufferGeometry 생성자를 래퍼로 바꿨으므로 패치는 원본 클래스의 prototype(O.BufferGeometry.prototype)에 건다.
  const BGP = O.BufferGeometry.prototype;
  BGP.dispose = function () { disposedGeos.add(this); return O.bgDispose.call(this); };
  BGP.toNonIndexed = function () { const r = O.toNonIndexed.call(this); createdGeos.push(r); return r; };
  THREE.Material.prototype.dispose = function () { disposedMats.add(this); return O.matDispose.call(this); };
  return {
    createdGeos, createdMats, disposedGeos, disposedMats, O,
    restore() {
      THREE.BoxGeometry = O.BoxGeometry; THREE.CylinderGeometry = O.CylinderGeometry; THREE.SphereGeometry = O.SphereGeometry;
      THREE.TorusGeometry = O.TorusGeometry; THREE.OctahedronGeometry = O.OctahedronGeometry; THREE.BufferGeometry = O.BufferGeometry;
      THREE.SkinnedMesh = O.SkinnedMesh; THREE.MeshStandardMaterial = O.MeshStandardMaterial;
      BGP.dispose = O.bgDispose; BGP.toNonIndexed = O.toNonIndexed;
      THREE.Material.prototype.dispose = O.matDispose; O.SkinnedMesh.prototype.bind = O.skinnedBind;
    },
  };
}

/* 8-3a. 파츠 생성 도중 throw (BoxGeometry 3번째 호출) */
{
  const model = createActor3D(THREE, 'azgorath', { seed: 7 });
  const rig = model.bones.pelvis.parent;
  const sk = rig.userData.actor3DSkeleton;
  const h1 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  const invH1 = snapInv(sk);
  const nH1 = countDetailMeshes(model);
  const HY = makeThrowHarness(THREE);
  let boxCalls = 0;
  try {
    THREE.BoxGeometry = function (...a) { boxCalls += 1; if (boxCalls === 3) throw new Error('forced_part_throw'); const g = new HY.O.BoxGeometry(...a); HY.createdGeos.push(g); return g; };
    const rf = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
    ok(rf.ok === false && String(rf.reason).startsWith('attach_failed'), 'dot3a: forced part throw -> failHandle (' + rf.reason + ')');
  } finally { HY.restore(); }
  ok(boxCalls >= 3, 'dot3a: throw actually triggered (' + boxCalls + ')');
  ok(model.detailV86 === h1 && h1.disposed === false && countDetailMeshes(model) === nH1, 'dot3a: previous handle & meshes preserved');
  ok(h1.meshes.every((m) => m.parent === rig), 'dot3a: h1 meshes still attached to rig');
  ok(deepInvEq(snapInv(sk), invH1), 'dot3a: boneInverses unchanged (still h1 S(sf))');
  ok(HY.createdGeos.length > 0 && HY.createdGeos.every((g) => HY.disposedGeos.has(g)), 'dot3a: all created geos disposed (' + HY.createdGeos.length + ')');
  ok(HY.createdMats.length === 2 && HY.createdMats.every((m) => HY.disposedMats.has(m)), 'dot3a: owned mats disposed');
  ok(!model.detailV86 || model.detailV86 === h1, 'dot3a: model.detailV86 still h1');
  h1.dispose();
  ok(countDetailMeshes(model) === 0, 'dot3a: h1 still disposable after rollback');
  model.dispose();
}

/* 8-3b. mesh bind 도중 throw (SkinnedMesh.prototype.bind) */
{
  const model = createActor3D(THREE, 'azgorath', { seed: 7 });
  const rig = model.bones.pelvis.parent;
  const sk = rig.userData.actor3DSkeleton;
  const h1 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  const invH1 = snapInv(sk);
  const nH1 = countDetailMeshes(model);
  const HY = makeThrowHarness(THREE);
  let bindCalls = 0;
  try {
    THREE.SkinnedMesh.prototype.bind = function (...a) { bindCalls += 1; if (bindCalls === 1) throw new Error('forced_bind_throw'); return HY.O.skinnedBind.apply(this, a); };
    const rf = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
    ok(rf.ok === false && String(rf.reason).startsWith('attach_failed'), 'dot3b: forced bind throw -> failHandle (' + rf.reason + ')');
  } finally { HY.restore(); }
  ok(bindCalls >= 1, 'dot3b: bind throw triggered (' + bindCalls + ')');
  ok(model.detailV86 === h1 && h1.disposed === false && countDetailMeshes(model) === nH1, 'dot3b: previous handle & meshes preserved');
  ok(deepInvEq(snapInv(sk), invH1), 'dot3b: boneInverses unchanged');
  ok(HY.createdGeos.length > 0 && HY.createdGeos.every((g) => HY.disposedGeos.has(g)), 'dot3b: all merged/temp geos disposed (' + HY.createdGeos.length + ')');
  ok(HY.createdMats.length === 2 && HY.createdMats.every((m) => HY.disposedMats.has(m)), 'dot3b: owned mats disposed');
  ok(countDetailMeshes(model) === nH1, 'dot3b: no new DetailV86_ meshes attached');
  h1.dispose();
  ok(countDetailMeshes(model) === 0, 'dot3b: h1 still disposable after rollback');
  model.dispose();
}

/* 8-4. 애니메이션 중 재부착 안전 계약 — rest/bind pose 기준 bake (현재 포즈를 굽지 않음) */
{
  const kind = 'skeleton_champion';
  const geoSnap = (h) => h.meshes.map((m) => ({ name: m.name, pos: Array.from(m.geometry.attributes.position.array) }));
  const restModel = createActor3D(THREE, kind, { seed: 7 });
  const hRest = attachMonsterAllyDetailV86(THREE, restModel, { lod: 'desktop' });
  const ref = geoSnap(hRest);
  // 애니메이션 진행 + 그룹 이동/회전 후 부착
  const anim = createActor3D(THREE, kind, { seed: 7 });
  anim.update(0.1, 0.5, { moving: true });
  anim.triggerAttack('melee', 0.4);
  for (let i = 0; i < 12; i += 1) anim.update(0.05, 0.6 + i * 0.05, { moving: true, flash: (i % 2) ? 0.3 : 0 });
  anim.group.position.set(3.5, 0, -2.25); anim.group.rotation.y = 0.8; anim.group.updateMatrixWorld(true);
  const skA = anim.bones.pelvis.parent.userData.actor3DSkeleton;
  const invBeforeA = snapInv(skA);
  const sf = kindSpec(kind).h / NATURAL_HEIGHT;
  // sanity — 현재 본 포즈가 bind pose 와 확실히 다르다
  const bi = BONES_22.indexOf('upperArmR');
  const restPoseM = new THREE.Matrix4().fromArray(invBeforeA[bi]).invert();
  let poseDiff = 0;
  for (let e = 0; e < 16; e += 1) poseDiff = Math.max(poseDiff, Math.abs(restPoseM.elements[e] - anim.bones.upperArmR.matrixWorld.elements[e]));
  ok(poseDiff > 0.05, 'dot4: animated pose differs from bind pose (' + poseDiff.toFixed(3) + ')');
  const hAnim = attachMonsterAllyDetailV86(THREE, anim, { lod: 'desktop' });
  ok(hAnim.ok && hAnim.triangles === hRest.triangles, 'dot4: attach mid-animation ok');
  const got = geoSnap(hAnim);
  let sameGeom = ref.length === got.length, maxDelta = 0;
  for (let i = 0; i < ref.length && sameGeom; i += 1) {
    if (ref[i].name !== got[i].name || ref[i].pos.length !== got[i].pos.length) { sameGeom = false; break; }
    for (let k = 0; k < ref[i].pos.length; k += 1) {
      const d = Math.abs(ref[i].pos[k] - got[i].pos[k]);
      if (d > maxDelta) maxDelta = d;
      if (d > 1e-5) { sameGeom = false; break; }
    }
  }
  ok(sameGeom, 'dot4: geometry baked from rest/bind pose, not animated pose (maxDelta ' + maxDelta.toExponential(2) + ')');
  ok(invEq(snapInv(skA), invBeforeA, sf), 'dot4: fitScale S(sf) applied vs original');
  // 재부착도 애니메이션 중 안전
  anim.update(0.05, 3.0, { moving: true });
  const hAnim2 = attachMonsterAllyDetailV86(THREE, anim, { lod: 'desktop' });
  ok(hAnim2.ok && hAnim.disposed === true, 'dot4: reattach mid-animation ok');
  const got2 = geoSnap(hAnim2);
  let same2 = ref.length === got2.length;
  for (let i = 0; i < ref.length && same2; i += 1) {
    if (ref[i].name !== got2[i].name || ref[i].pos.length !== got2[i].pos.length) { same2 = false; break; }
    for (let k = 0; k < ref[i].pos.length; k += 1) if (Math.abs(ref[i].pos[k] - got2[i].pos[k]) > 1e-5) { same2 = false; break; }
  }
  ok(same2, 'dot4: rebake after reattach is still bind pose');
  ok(invEq(snapInv(skA), invBeforeA, sf), 'dot4: reattach boneInverses = S(sf) once');
  hAnim2.dispose();
  ok(deepInvEq(snapInv(skA), invBeforeA), 'dot4: dispose restores original boneInverses');
  hRest.dispose(); restModel.dispose(); anim.dispose();
}

/* 8-5. 원자적 교체 commit — rigRoot.add 강제 throw 시 기존 handle · boneInverses · model.detailV86 보존 */
{
  const model = createActor3D(THREE, 'azgorath', { seed: 7 });
  const rig = model.bones.pelvis.parent;
  const sk = rig.userData.actor3DSkeleton;
  const h1 = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  ok(h1.ok === true, 'dot5: initial attach ok');
  const invH1 = snapInv(sk);
  const nH1 = countDetailMeshes(model);
  const HY = makeThrowHarness(THREE);
  const origAdd = rig.add;
  const addedMeshes = [];
  let addCalls = 0;
  let rf = null;
  try {
    rig.add = function (...a) {
      addCalls += 1;
      if (addCalls === 2) throw new Error('forced_add_throw');
      addedMeshes.push(a[0]);
      return origAdd.apply(this, a);
    };
    rf = attachMonsterAllyDetailV86(THREE, model, { lod: 'desktop' });
  } finally {
    delete rig.add;
    HY.restore();
  }
  ok(addCalls >= 2, 'dot5: rigRoot.add throw triggered (' + addCalls + ')');
  ok(rf && rf.ok === false && String(rf.reason).startsWith('attach_commit_failed'), 'dot5: add throw -> failHandle (' + (rf && rf.reason) + ')');
  ok(h1.disposed === false, 'dot5: old handle NOT disposed (oldDisposed=false)');
  ok(model.detailV86 === h1 && countDetailMeshes(model) === nH1 && h1.meshes.every((m) => m.parent === rig), 'dot5: old meshes preserved (oldPreserved=true, leftover new=0)');
  ok(addedMeshes.length >= 1 && addedMeshes.every((m) => m.parent === null), 'dot5: newly added meshes detached (' + addedMeshes.length + ')');
  ok(deepInvEq(snapInv(sk), invH1), 'dot5: old boneInverses unchanged (still h1 S(sf))');
  ok(HY.createdGeos.length > 0 && HY.createdGeos.every((g) => HY.disposedGeos.has(g)), 'dot5: all new geos disposed (' + HY.createdGeos.length + ')');
  ok(HY.createdMats.length === 2 && HY.createdMats.every((m) => HY.disposedMats.has(m)), 'dot5: new owned mats disposed (trim/shade)');
  h1.dispose();
  ok(countDetailMeshes(model) === 0 && deepInvEq(snapInv(sk), invH1) === false, 'dot5: h1 still disposable after add-throw rollback');
  model.dispose();
}

/* 8-6. createDetailMaterialsV86 — trim 생성 후 shade 생성 throw 시 trim.dispose 1회 호출 · rethrow */
{
  const O_MSM = THREE.MeshStandardMaterial;
  let msCalls = 0;
  let trimDisposeCount = 0;
  let trimRef = null;
  let caught = null;
  THREE.MeshStandardMaterial = function (...a) {
    msCalls += 1;
    if (msCalls === 2) throw new Error('forced_shade_throw');
    const m = new O_MSM(...a);
    if (msCalls === 1) {
      trimRef = m;
      m.addEventListener('dispose', () => { trimDisposeCount += 1; });
    }
    return m;
  };
  try {
    try { createDetailMaterialsV86(THREE, null); } catch (e) { caught = e; }
  } finally {
    THREE.MeshStandardMaterial = O_MSM;
  }
  ok(msCalls === 2 && !!trimRef, 'dot6: shade creation throw triggered (' + msCalls + ')');
  ok(!!caught && String(caught.message).includes('forced_shade_throw'), 'dot6: error rethrown');
  ok(trimDisposeCount === 1, 'dot6: trim disposed exactly once (' + trimDisposeCount + ')');
}

console.log((fail === 0 ? 'PASS' : 'FAIL') + ' — pass ' + pass + ' / fail ' + fail);
process.exit(fail === 0 ? 0 : 1);
