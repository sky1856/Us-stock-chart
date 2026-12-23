// test_darkchoco_v86_wiring.js — 《다크 솔트》 ?v=86 몬스터·동료 3D 디테일(v86) 본편 배선 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_v86_wiring.js
//
// · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) + v47 createActor3D + 실제 createFresnelRimBank 로 검증
// · 검증
//   1) wireMonsterAllyDetailV86 — 대상 12종 부착 · 비대상 kind(npc_*)는 fail-closed(기존 모델 유지)
//   2) PC/모바일 LOD 전달(lod 'desktop'/'mobile' · 미지정/오염 값은 desktop) · 모바일 삼각형 < 데스크톱
//   3) 피격 발광(hit flash) — v86 대비 재질(trim/shade)이 v47 applyFlash 재질 목록(model.matsList)에 합류,
//      a3dBaseEmissive 메타 보유, flash>0 에서 emissive 발광·flash=0 에서 원복
//   4) V48 프레넬 피격 림 뱅크 패치(선택) — trim/shade 패치 1회 · throw 시에도 부착 유지
//   5) dispose 훅 — v86 핸들 먼저 정리(DetailV86_* 메시 detach · 지오메트리/재질 dispose 각 1회 · boneInverses 원복 ·
//      matsList 에서 v86 재질 제거 → v47 dispose 와 중복 dispose 0) · 2회 호출 안전
//   6) 재부착(wire 2회) — 이전 v86 재질은 matsList 에서 제거되고 새 재질만 남는다(중복 0)
//   7) DOT REVIEW #7975851667 수명주기 누수 회귀 —
//      7a) 실제 createFresnelRimBank × 150회 wire→model.dispose(층/actor 교체 모사 · dungeon3d 처럼 traverse patch + bindActorFresnelCleanup 포함):
//          매 회차 bank.patchedCount() baseline(0) 복귀 · patches === unpatches · exactly-once
//      7b) 직접 h.dispose() → rewire: 이전 trim/shade matsList 제거·unpatch(disposed 재질 피격 갱신 0) · 새 재질 최대 2개
//      7c) 소유권 — 공유 재질(group traverse 로 patch 된 모델 밖 재질)은 model.dispose 로 premature unpatch 되지 않음
//      7d) fresnel.unpatch throw 예외에도 matsList 제거는 수행(독립 try/catch)
//   8) 본편 배선 소스 계약 — dungeon3d.js makeSpriteActor 가 createActor3D 직후 wireMonsterAllyDetailV86 를
//      MOBILE_TIER ? 'mobile' : 'desktop' 로 호출 · bindActorFresnelCleanup 설치 · index.html ?v=86
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { wireMonsterAllyDetailV86, bindActorFresnelCleanup, V86_WIRING_ID, V86_WIRING_VERSION } from '../src/dungeon/monster_ally_detail_v86_wiring.js';
import { createActor3D } from '../src/dungeon/darkchoco_actors_3d_v47.js';
import { createFresnelRimBank } from '../src/dungeon/darkchoco_combat_feel_v48.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass += 1; else { fail += 1; console.error('FAIL ' + label); } }

const snapInv = (sk) => sk.boneInverses.map((m) => Array.from(m.elements));
const invEq = (a, b, eps = 1e-5) => a.length === b.length && a.every((el, i) => el.every((v, j) => Math.abs(v - b[i][j]) <= eps));
const countDetailMeshes = (model) => { let n = 0; model.group.traverse((o) => { if (o && o.isMesh && o.name && String(o.name).startsWith('DetailV86_')) n += 1; }); return n; };
const inList = (list, m) => Array.isArray(list) && list.indexOf(m) >= 0;
const newBank = () => createFresnelRimBank(THREE, { power: 3.0 });
// dungeon3d.js makeSpriteActor 와 같은 순서: traverse patch → bindActorFresnelCleanup
function patchGroupLikeMain(model, bank) {
  if (!bank || !model.group) return 0;
  let n = 0;
  model.group.traverse((node) => {
    if (node && node.isMesh && node.material && node.material.isMeshStandardMaterial && !bank.has(node.material)) { bank.patch(node.material); n += 1; }
  });
  return n;
}

function makeFresnelStub(throwOnPatch = false) {
  return {
    patched: new Set(), calls: 0, unpatches: 0,
    has(m) { return this.patched.has(m); },
    patch(m) { this.calls += 1; if (throwOnPatch) throw new Error('fresnel patch boom'); this.patched.add(m); },
    unpatch(m) { if (this.patched.has(m)) { this.patched.delete(m); this.unpatches += 1; return true; } return false; },
  };
}

/* ── 1. 상수 · 입력 가드 ─────────────────────────────────────────────── */
ok(V86_WIRING_ID === 'monster_ally_detail_v86_wiring' && V86_WIRING_VERSION === '86.1.0', 'module id/version');
ok(wireMonsterAllyDetailV86(THREE, null, { lod: 'desktop' }) === null, 'null model → null');
ok(wireMonsterAllyDetailV86(THREE, {}, { lod: 'desktop' }) === null, 'non-actor model → null');
ok(wireMonsterAllyDetailV86(null, { isActor3D: true }, { lod: 'desktop' }) === null, 'no THREE → null');

/* ── 2. 대상 부착 + 피격 발광 목록 합류 + LOD ─────────────────────────── */
{
  const m = createActor3D(THREE, 'skeleton_warrior', { seed: 7 });
  ok(!!m && m.isActor3D === true, 'skeleton_warrior actor created');
  ok(Array.isArray(m.matsList) && m.matsList.length > 5, 'v47 model.matsList exposed: ' + (m.matsList && m.matsList.length));
  const baseLen = m.matsList.length;
  const f = makeFresnelStub();
  const h = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: f });
  ok(!!h && h.ok === true && h.kind === 'skeleton_warrior' && h.lod === 'desktop', 'wire desktop attach ok');
  ok(m.detailV86 === h, 'model.detailV86 === handle');
  ok(m.matsList.length === baseLen + 2, 'matsList +2 (trim/shade): ' + m.matsList.length + '/' + baseLen);
  const trim = h.materials.trim, shade = h.materials.shade;
  ok(inList(m.matsList, trim) && inList(m.matsList, shade), 'trim/shade included in model.matsList');
  ok(trim.userData.a3dBaseEmissive instanceof THREE.Color && shade.userData.a3dBaseEmissive instanceof THREE.Color, 'trim/shade a3dBaseEmissive meta');
  ok(m.matsList.every((mt) => !mt.userData.a3dBaseEmissive || mt.userData.a3dBaseEmissive.isColor), 'all matsList entries carry emissive meta');
  ok(f.patched.has(trim) && f.patched.has(shade) && f.calls === 2, 'fresnel patched trim/shade once: ' + f.calls);
  ok(countDetailMeshes(m) === h.meshes.length && h.meshes.length > 0, 'DetailV86 meshes attached: ' + countDetailMeshes(m));

  // 피격 발광 — flash>0 → trim/shade emissive 발광, flash=0 → 원복
  const trimBase = trim.emissive.getHex(), shadeBase = shade.emissive.getHex();
  ok(trimBase === 0 && shadeBase === 0 && trim.userData.a3dBaseIntensity === 0 && shade.userData.a3dBaseIntensity === 0, 'trim/shade base emissive meta (0 intensity)');
  m.update(0.016, 0.9, { flash: 0 }); // 첫 프레임 applyFlash 가 a3dBaseIntensity(0) 로 정규화
  ok(trim.emissiveIntensity === 0 && shade.emissiveIntensity === 0, 'trim/shade emissiveIntensity normalized 0 by applyFlash');
  m.update(0.016, 1.0, { flash: 0.16 });
  ok(trim.emissive.getHex() !== trimBase && shade.emissive.getHex() !== shadeBase, 'hit flash lights trim/shade emissive');
  ok(trim.emissiveIntensity > 0 && shade.emissiveIntensity > 0, 'hit flash raises trim/shade emissiveIntensity');
  const baseFlashLit = m.matsList.some((mt) => mt !== trim && mt !== shade && mt.userData.a3dBaseEmissive && mt.emissive && mt.emissiveIntensity > 0);
  ok(baseFlashLit, 'existing actor mats flash in same frame');
  m.update(0.016, 1.016, { flash: 0 });
  ok(trim.emissive.getHex() === trimBase && shade.emissive.getHex() === shadeBase && trim.emissiveIntensity === 0 && shade.emissiveIntensity === 0, 'hit flash restores trim/shade base');
  h.dispose(); m.dispose();
  ok(f.unpatches === 2 && f.patched.size === 0, 'direct h.dispose → fresnel unpatch exactly twice: ' + f.unpatches);
}

/* ── 3. 비대상 kind — fail-closed · 기존 모델 유지 ─────────────────────── */
{
  const m = createActor3D(THREE, 'npc_warrior_m', { seed: 3 });
  const baseLen = m.matsList.length;
  const baseDispose = m.dispose;
  const f = makeFresnelStub();
  const h = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: f });
  ok(!!h && h.ok === false, 'npc kind rejected ok:false: ' + (h && h.reason));
  ok(m.detailV86 === undefined, 'npc kind no detailV86');
  ok(m.matsList.length === baseLen, 'npc kind matsList unchanged');
  ok(m.dispose === baseDispose && f.calls === 0, 'npc kind dispose/fresnel untouched');
  ok(countDetailMeshes(m) === 0, 'npc kind no DetailV86 meshes');
  m.dispose();
}

/* ── 4. 12종 전부 부착 + LOD(desktop/mobile) 분기 ─────────────────────── */
{
  const KINDS = ['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath',
    'ally_lia', 'ally_korban', 'ally_valen', 'ally_mage_f', 'ally_mage_m', 'ally_ranger_m', 'ally_warrior_m'];
  let attached = 0, mobileLtDesktop = 0;
  for (const kind of KINDS) {
    const d = createActor3D(THREE, kind, { seed: 7 });
    const hd = wireMonsterAllyDetailV86(THREE, d, { lod: 'desktop' });
    if (hd && hd.ok && hd.lod === 'desktop') attached += 1;
    const m = createActor3D(THREE, kind, { seed: 7 });
    const hm = wireMonsterAllyDetailV86(THREE, m, { lod: 'mobile' });
    if (hm && hm.ok && hm.lod === 'mobile' && hm.triangles < hd.triangles) mobileLtDesktop += 1;
    ok(inList(d.matsList, hd.materials.trim) && inList(m.matsList, hm.materials.trim), kind + ' trim in matsList both LODs');
    hd.dispose(); d.dispose(); hm.dispose(); m.dispose();
  }
  ok(attached === 12, 'all 12 kinds attached desktop: ' + attached);
  ok(mobileLtDesktop === 12, 'mobile tris < desktop tris for all 12: ' + mobileLtDesktop);
  const z = createActor3D(THREE, 'ally_lia', { seed: 7 });
  const hz = wireMonsterAllyDetailV86(THREE, z, { lod: 'tablet' });
  ok(hz.ok && hz.lod === 'desktop', 'unknown lod falls back desktop');
  hz.dispose(); z.dispose();
}

/* ── 5. dispose 훅 — v86 먼저 정리 · 원복 · 중복 dispose 0 ─────────────── */
{
  const m = createActor3D(THREE, 'azgorath', { seed: 7 });
  const sk = m.bones.pelvis.parent.userData.actor3DSkeleton;
  const invBefore = snapInv(sk);
  const h = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop' });
  ok(h.ok && h.fitScale > 1.5, 'azgorath fitScale applied: ' + h.fitScale);
  const trim = h.materials.trim, shade = h.materials.shade;
  const geo = h.geos[0];
  let matDispose = 0, geoDispose = 0;
  trim.addEventListener('dispose', () => { matDispose += 1; });
  geo.addEventListener('dispose', () => { geoDispose += 1; });
  const lenBefore = m.matsList.length;
  m.dispose();
  ok(h.disposed === true && m.detailV86 === undefined, 'model.dispose → v86 handle disposed & cleared');
  ok(countDetailMeshes(m) === 0, 'model.dispose → DetailV86 meshes detached');
  ok(!inList(m.matsList, trim) && !inList(m.matsList, shade), 'model.dispose → trim/shade removed from matsList');
  ok(m.matsList.length === lenBefore - 2, 'matsList length -2 after dispose');
  ok(matDispose === 1 && geoDispose === 1, 'trim/geo dispose exactly once (no double): mat=' + matDispose + ' geo=' + geoDispose);
  ok(invEq(snapInv(sk), invBefore, 1e-5), 'boneInverses restored to baseline after dispose');
  ok(h.fitScale === 0, 'handle fitScale reset 0');
  let threw = false;
  try { m.dispose(); } catch (e) { threw = true; }
  ok(!threw && h.disposed === true, 'model.dispose idempotent (2nd call safe)');
}

/* ── 6. fresnel stub 오류에도 부착 유지 · 재부착 시 이전 재질 정리 ──────── */
{
  const m = createActor3D(THREE, 'ally_lia', { seed: 7 });
  const h0 = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: makeFresnelStub(true) });
  ok(h0 && h0.ok === true, 'fresnel patch throw → attach still ok');
  ok(inList(m.matsList, h0.materials.trim), 'fresnel throw → trim still in matsList');
  h0.dispose(); m.dispose();

  const m2 = createActor3D(THREE, 'ally_korban', { seed: 7 });
  const baseLen = m2.matsList.length;
  const h1 = wireMonsterAllyDetailV86(THREE, m2, { lod: 'desktop' });
  const h2 = wireMonsterAllyDetailV86(THREE, m2, { lod: 'desktop' });
  ok(h1.disposed === true && m2.detailV86 === h2 && h2.ok, 'rewire → old handle disposed, new handle active');
  ok(!inList(m2.matsList, h1.materials.trim) && !inList(m2.matsList, h1.materials.shade), 'rewire → old trim/shade removed');
  ok(inList(m2.matsList, h2.materials.trim) && inList(m2.matsList, h2.materials.shade), 'rewire → new trim/shade included');
  ok(m2.matsList.length === baseLen + 2, 'rewire → matsList back to base+2: ' + m2.matsList.length);
  ok(countDetailMeshes(m2) === h2.meshes.length, 'rewire → only new DetailV86 meshes attached');
  m2.dispose();
  ok(h2.disposed === true && countDetailMeshes(m2) === 0, 'dispose after rewire cleans new handle');
}

/* ── 7a. DOT REVIEW #7975851667 — 실제 프레넬 뱅크 150회 층/actor 교체 누수 0 ── */
{
  const bank = newBank();
  const KINDS = ['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath',
    'ally_lia', 'ally_korban', 'ally_valen', 'ally_mage_f', 'ally_mage_m', 'ally_ranger_m', 'ally_warrior_m'];
  ok(bank.patchedCount() === 0, 'fresnel bank baseline 0');
  let badCount = 0, badPatches = 0;
  for (let i = 0; i < 150; i += 1) {
    const kind = KINDS[i % KINDS.length];
    const m = createActor3D(THREE, kind, { seed: 7 });
    const lod = (i % 2 === 0) ? 'desktop' : 'mobile';
    const h = wireMonsterAllyDetailV86(THREE, m, { lod, fresnel: bank });
    if (!h || !h.ok) { badPatches += 1; continue; }
    patchGroupLikeMain(m, bank); // dungeon3d 처럼 그룹의 모든 MeshStandardMaterial 패치
    bindActorFresnelCleanup(m, bank);
    const patchedWhileAlive = bank.patchedCount();
    if (patchedWhileAlive <= 2) badPatches += 1;
    m.dispose();
    if (bank.patchedCount() !== 0) badCount += 1;
  }
  const st = bank.stats();
  ok(badPatches === 0, '150회 교체: 생존 중 뱅크 패치 수 정상(>2): bad=' + badPatches);
  ok(badCount === 0, '150회 wire→dispose 후 bank.patchedCount() 매 회 baseline 0: bad=' + badCount + ' last=' + bank.patchedCount());
  ok(bank.patchedCount() === 0, '150회 후 최종 patchedCount 0');
  ok(st.patches === st.unpatches && st.patches > 150 * 2, 'patches === unpatches (exactly-once): ' + st.patches + '/' + st.unpatches);
}

/* ── 7b. 직접 h.dispose() → rewire — disposed 재질 잔류·피격 갱신 0 ──────── */
{
  const bank = newBank();
  const m = createActor3D(THREE, 'ally_korban', { seed: 7 });
  const baseLen = m.matsList.length;
  const h1 = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: bank });
  const oldTrim = h1.materials.trim, oldShade = h1.materials.shade;
  ok(m.matsList.length === baseLen + 2 && bank.patchedCount() === 2, 'wire1 → matsList base+2 · bank 2');
  h1.dispose(); // 모델 dispose 가 아닌 직접 handle.dispose()
  ok(h1.disposed === true && m.detailV86 === undefined, 'direct handle.dispose → disposed & model.detailV86 cleared');
  ok(!inList(m.matsList, oldTrim) && !inList(m.matsList, oldShade) && m.matsList.length === baseLen, 'direct handle.dispose → old trim/shade removed from matsList');
  ok(bank.patchedCount() === 0 && !bank.has(oldTrim) && !bank.has(oldShade), 'direct handle.dispose → bank unpatch (0)');
  const h2 = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: bank });
  ok(h2.ok && m.detailV86 === h2, 'rewire after direct dispose ok');
  ok(m.matsList.length === baseLen + 2, 'rewire after direct dispose → matsList base+2 (not 4): ' + m.matsList.length);
  ok(inList(m.matsList, h2.materials.trim) && inList(m.matsList, h2.materials.shade) && !inList(m.matsList, oldTrim) && !inList(m.matsList, oldShade), 'rewire → only new trim/shade present');
  ok(bank.patchedCount() === 2 && bank.has(h2.materials.trim) && bank.has(h2.materials.shade), 'rewire → bank holds only new trim/shade');
  const oldHex = oldTrim.emissive.getHex();
  m.update(0.016, 1.0, { flash: 0.16 });
  ok(oldTrim.emissive.getHex() === oldHex, 'disposed old trim not touched by hit flash');
  ok(h2.materials.trim.emissiveIntensity > 0 && h2.materials.shade.emissiveIntensity > 0, 'new trim/shade flash works after rewire');
  m.dispose();
  ok(bank.patchedCount() === 0 && countDetailMeshes(m) === 0, 'dispose after rewire → bank 0 · meshes 0');
}

/* ── 7c. 소유권 — 공유 재질 premature unpatch 0 ───────────────────────── */
{
  const bank = newBank();
  const m = createActor3D(THREE, 'ally_lia', { seed: 7 });
  const shared = new THREE.MeshStandardMaterial({ color: 0x445566, roughness: 0.6, metalness: 0.1 });
  const sharedMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), shared);
  m.group.add(sharedMesh); // 모델 그룹에 섞인 공유 재질(오라 등) 모사 — matsList 에는 없음
  const h = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: bank });
  patchGroupLikeMain(m, bank);
  bindActorFresnelCleanup(m, bank);
  ok(bank.has(shared), 'shared material patched via group traverse');
  m.dispose();
  ok(bank.has(shared), 'shared (non-owned) material NOT unpatched by model.dispose (premature unpatch 0)');
  ok(!inList(m.matsList, shared), 'shared material was never in owned matsList');
  ok(!bank.has(h.materials.trim) && !bank.has(h.materials.shade), 'owned trim/shade unpatched on dispose');
  bank.unpatch(shared); shared.dispose(); sharedMesh.geometry.dispose();
  ok(bank.patchedCount() === 0, 'cleanup shared → 0');
}

/* ── 7d. fresnel.unpatch 예외에도 matsList 제거는 수행(독립 try/catch) ──── */
{
  const m = createActor3D(THREE, 'skeleton_archer', { seed: 7 });
  const baseLen = m.matsList.length;
  const badBank = { has: () => true, patch: () => {}, unpatch: () => { throw new Error('unpatch boom'); }, patchedCount: () => 0 };
  const h = wireMonsterAllyDetailV86(THREE, m, { lod: 'desktop', fresnel: badBank });
  ok(h.ok && m.matsList.length === baseLen + 2, 'bad bank wire ok');
  let threw = false;
  try { m.dispose(); } catch (e) { threw = true; }
  ok(!threw, 'unpatch throw does not break model.dispose');
  ok(m.matsList.length === baseLen && !inList(m.matsList, h.materials.trim), 'unpatch throw → matsList still cleaned: ' + m.matsList.length);
  ok(h.disposed === true, 'unpatch throw → handle still disposed');
}

/* ── 8. 본편 배선 소스 계약 ───────────────────────────────────────────── */
{
  const d3 = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
  const iCreate = d3.indexOf('Actors3DV47.createActor3D(THREE, aKind, {');
  const iWire = d3.indexOf('attachMonsterAllyDetailV86Wired(m3)');
  ok(iCreate > 0 && iWire > iCreate, 'dungeon3d: wire called after createActor3D');
  ok(iWire - iCreate < 1200, 'dungeon3d: wire call sits right after createActor3D');
  ok(d3.includes("wireMonsterAllyDetailV86, bindActorFresnelCleanup } from './dungeon/monster_ally_detail_v86_wiring.js'"), 'dungeon3d: imports wiring adapter + cleanup');
  ok(d3.includes("lod: MOBILE_TIER ? 'mobile' : 'desktop'"), 'dungeon3d: lod from MOBILE_TIER');
  ok(d3.includes('fresnel: V48.fresnel'), 'dungeon3d: passes V48.fresnel to wiring');
  ok(d3.includes('bindActorFresnelCleanup(m3, V48.fresnel)'), 'dungeon3d: bindActorFresnelCleanup installed per actor');
  ok(d3.includes('v86() { return debug().v86; }') && d3.includes('v86: (() => {'), 'dungeon3d: debug().v86 + api.v86 exposed');
  const idx = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // v87 — 캐시 버전은 이후 버전(?v=87…)으로 범프될 수 있으므로 "86 이상"을 확인한다.
  const vMatch = idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/);
  ok(!!vMatch && Number(vMatch[1]) >= 86, 'index.html bumped to ?v=86 or later');
  const v47 = readFileSync(new URL('../src/dungeon/darkchoco_actors_3d_v47.js', import.meta.url), 'utf8');
  ok(v47.includes('model.matsList = matsObj.list;'), 'v47 exposes matsList (same array as matsObj.list)');
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
