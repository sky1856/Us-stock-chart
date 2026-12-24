// test_shield_refit_rollback_v91.js — ?v=91b 왼 장갑 교체/단독 해제 방패 재피팅 · rollback 계약 테스트
//  (DOT #8001892954 · #8012134896: "단독 detachBlock('gauntletL') 후 방패가 남으면 이전 장갑 fit 잔류",
//   "장갑 commit 이후 방패를 먼저 dispose 하고 재빌드하면 실패 시 양 슬롯 일관성이 깨진다 → 새 방패 준비/검증 후 교체 · 실패 rollback")
//  ?v=91c (DOT #8014102436 재검수 후속 회귀):
//   §11 weaponR longsword → v83_weapon_hellfire_axe 교체 시 trail 수명주기(hero.trail true 유지 · old dispose 1회 · update · detach)
//   §12 새 장갑 build 후 방패 build throw 주입 — attach 이전 새 장갑 지오메트리 dispose 이벤트 2/2(누수 0)
//   §13 방패 준비 parts 두 번째 position throw — 부분 부착 rollback(새 그룹 parent 제거 · dispose 1회 · orphan 0) + rollback 실패 명시
//
//  · qa/ual_hero_harness_v91.mjs 가 실제 ual_standard.glb(본 53개 + Mannequin 2 primitive)로 만든 SkinnedMesh 로
//    실제 createUALHeroV49 를 실행하고 attachBlock / detachBlock 경로를 직접 돈다.
//  · 검증: 장갑 교체 시 방패가 새 장갑 fit(프로파일)으로 다시 빌드되는지(정점 좌표가 단독 빌드와 일치),
//          detachBlock('gauntletL') 단독 호출 뒤 남은 방패가 기본 fit(gloveId null)으로 재피팅되는지,
//          빌드 실패·검증 실패·교체 도중 실패 각각에서 양 슬롯이 이전 상태 그대로 rollback 되는지.
//
// 실행: node --experimental-default-type=module medieval-guild/qa/test_shield_refit_rollback_v91.js
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadUALRig } from './ual_rig_probe_v91.mjs';
import { createHeroV91 } from './ual_hero_harness_v91.mjs';
import { V83_BLOCK, GEAR_VARIETY_V83_VERSION, SHIELD_GLOVE_FIT_V91 } from '../src/dungeon/gear_variety_v83.js';

let pass = 0, fail = 0;
const fails = [];
function check(name, cond, extra) {
  if (cond) pass += 1;
  else { fail += 1; fails.push(name); console.log('FAIL: ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); }
}

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const GLB = new URL('../assets/models/cc0/ual_standard.glb', import.meta.url).pathname;
const rig = loadUALRig(THREE, GLB);
check('하네스: 실제 GLB 2 primitive(M_Main + M_Joints) 로 SkinnedMesh 2개 생성', rig.primitives.length === 2 && rig.primitives[0].tris === 5732 && rig.primitives[1].tris === 8012, rig.primitives.map((p) => [p.material, p.tris]));

const GLOVES = ['gloves_cloth', 'gloves_leather', 'gloves_steel_gauntlet', 'gloves_rune_gauntlet'];
const SHIELDS = ['round_wooden', 'iron_rim_buckler', 'infantry_tower', 'sanctuary_kite', 'spiked_rune', 'immortal_aegis'];

/** hero.root 에 붙어 있는 슬롯(slot) 파츠 그룹 목록(부착 순서). */
function slotGroups(hero, slot) {
  const out = [];
  hero.root.traverse((n) => { if (n.userData && n.userData.slot === slot) out.push(n); });
  return out;
}
function groupsVerts(groups) {
  const arr = [];
  for (const g of groups) g.traverse((n) => {
    if (!n.isMesh) return;
    const pa = n.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) arr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
  });
  return arr;
}
function standaloneVerts(hero, blockId, gloveId) {
  const entry = hero.kit.__gearRegistry.warrior.offhandL[blockId];
  const parts = entry.build({ THREE, G: heroG, mats: hero.kit.mats, kit: hero.kit, meta: hero.kit.metas.warrior, anchors: hero.anchors, cls: 'warrior', gloveId });
  const arr = [];
  for (const p of parts) p.group.traverse((n) => {
    if (!n.isMesh) return;
    const pa = n.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) arr.push(pa.getX(i), pa.getY(i), pa.getZ(i));
  });
  return arr;
}
function sameVerts(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let mx = 0;
  for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > mx) mx = d; }
  return mx < 1e-9;
}
function shieldVerts(hero) {
  const gs = slotGroups(hero, 'offhandL');
  return gs.length ? groupsVerts(gs) : null;
}
function snapshot(hero) {
  return {
    gauntlet: hero.slots.gauntletL, shield: hero.slots.offhandL,
    shieldVerts: shieldVerts(hero) ? shieldVerts(hero).slice() : null,
    gauntletCount: slotGroups(hero, 'gauntletL').length,
  };
}

const { hero, registry, G: heroG } = createHeroV91(THREE, rig, {});
check('hero 생성: skinnedMeshes 2개(M_Main · M_Joints) · autoEquip off', hero.skinnedMeshes.length === 2 && Object.keys(hero.slots).every((k) => hero.slots[k] === null), { n: hero.skinnedMeshes.length });

const SHIELD_ID = V83_BLOCK.shield.sanctuary_kite;
const shieldBlockId = (sid) => V83_BLOCK.shield[sid];
const gloveBlockId = (g) => V83_BLOCK.glovesL[g];
const origShieldBuild = registry.warrior.offhandL[SHIELD_ID].build;

/* ══ §1 왼 장갑 → 방패 순서: 방패 빌더가 현재 왼 장갑 id 를 받는다 ══════════════════════════ */
hero.attachBlock('gauntletL', gloveBlockId('gloves_rune_gauntlet'));
const rOff = hero.attachBlock('offhandL', SHIELD_ID);
check('§1 방패 부착: v83 방패가 왼 장갑(rune) fit 으로 빌드됨', sameVerts(shieldVerts(hero), standaloneVerts(hero, SHIELD_ID, 'gloves_rune_gauntlet')), { ret: rOff && rOff.blockId });

/* ══ §2 장갑 교체 → 새 방패 '준비·검증' 후 교체(방패 fit 자동 갱신) ═══════════════════════════ */
for (const g of GLOVES) {
  const prevShield = hero.slots.offhandL;
  const before = shieldVerts(hero).slice();
  const ret = hero.attachBlock('gauntletL', gloveBlockId(g));
  const after = shieldVerts(hero);
  check('§2 장갑 ' + g + ' 교체: 방패 슬롯 유지(' + prevShield + ') · shieldRefit ok · gloveId=' + g,
    hero.slots.offhandL === prevShield && ret && ret.shieldRefit && ret.shieldRefit.ok === true && ret.shieldRefit.gloveId === g,
    { shield: hero.slots.offhandL, refit: ret && ret.shieldRefit });
  check('§2 장갑 ' + g + ' 교체: 방패 정점 = 단독 빌드(gloveId=' + g + ') 와 일치', sameVerts(after, standaloneVerts(hero, SHIELD_ID, g)), { n: after && after.length });
  if (g !== 'gloves_rune_gauntlet') check('§2 장갑 ' + g + ' 교체: 이전 fit 정점과 실제로 달라짐(재피팅이 일어남)', !sameVerts(after, before), {});
}

/* ══ §3 detachBlock('gauntletL') 단독 호출 → 남은 방패를 기본 fit(gloveId null)으로 재피팅 ═══════════ */
{
  const prevShield = hero.slots.offhandL;
  const before = shieldVerts(hero).slice();
  const det = hero.detachBlock('gauntletL');
  check('§3 detach gauntletL: 장갑 해제 · 방패 유지 · shieldRefit ok(gloveId null)',
    hero.slots.gauntletL === null && hero.slots.offhandL === prevShield && det.shieldRefit && det.shieldRefit.ok === true && det.shieldRefit.gloveId === null,
    { det, slots: [hero.slots.gauntletL, hero.slots.offhandL] });
  const after = shieldVerts(hero);
  check('§3 detach gauntletL: 남은 방패 정점 = 기본 fit(gloveId null) 단독 빌드와 일치', sameVerts(after, standaloneVerts(hero, SHIELD_ID, null)), {});
  check('§3 detach gauntletL: 이전(장갑 fit) 정점과 달라짐 — 기본 fit 으로 다시 피팅됨', !sameVerts(after, before), {});
  // 장갑 없이 방패 재부착 → 기본 fit
  hero.attachBlock('offhandL', SHIELD_ID);
  hero.detachBlock('offhandL');
  hero.attachBlock('offhandL', SHIELD_ID);
  check('§3 장갑 없는 상태 방패 부착 = 기본 fit', sameVerts(shieldVerts(hero), standaloneVerts(hero, SHIELD_ID, null)), {});
}

/* ══ §4 rollback A — 장갑 교체 중 새 방패 빌드가 throw: 슬롯·정점 모두 이전 상태 유지 ══════════════ */
{
  hero.attachBlock('gauntletL', gloveBlockId('gloves_steel_gauntlet'));
  const snap = snapshot(hero);
  const entry = registry.warrior.offhandL[SHIELD_ID];
  entry.build = () => { throw new Error('injected: shield build failure'); };
  let threw = false;
  try { hero.attachBlock('gauntletL', gloveBlockId('gloves_cloth')); } catch (e) { threw = true; }
  entry.build = origShieldBuild;
  const now = snapshot(hero);
  check('§4 rollback A(방패 빌드 throw): 예외 전파', threw, {});
  check('§4 rollback A: gauntletL·offhandL 슬롯 그대로(양 슬롯 일관성 유지)', now.gauntlet === snap.gauntlet && now.shield === snap.shield && now.gauntlet === gloveBlockId('gloves_steel_gauntlet'), { before: snap, after: now });
  check('§4 rollback A: 방패 정점 그대로(이전 steel fit 유지 · dispose/교체 없음)', sameVerts(now.shieldVerts, snap.shieldVerts), {});
  const st = hero.stats();
  check('§4 rollback A: 지오메트리 누수 0 · 방패 메시 살아 있음', st.leak === 0 && now.shieldVerts && now.shieldVerts.length === snap.shieldVerts.length, { leak: st.leak });
}

/* ══ §5 rollback B — 새 방패가 잘못된 파츠(없는 본)를 반환: 검증 실패 → 교체 전 중단, 상태 유지 ══════════ */
{
  const snap = snapshot(hero);
  const entry = registry.warrior.offhandL[SHIELD_ID];
  entry.build = (ctx) => [{ bone: 'DEF-no_such_bone', group: new THREE.Group() }];
  let err = null;
  try { hero.attachBlock('gauntletL', gloveBlockId('gloves_rune_gauntlet')); } catch (e) { err = e; }
  entry.build = origShieldBuild;
  const now = snapshot(hero);
  check('§5 rollback B(검증 실패: 없는 본): 예외 · 슬롯·정점 이전 그대로', !!err && now.gauntlet === snap.gauntlet && now.shield === snap.shield && sameVerts(now.shieldVerts, snap.shieldVerts), { err: err && err.message });
}

/* ══ §6 rollback C — 교체 커밋 도중 실패(장갑 attach 후 방패 attachParts 가 throw): 양 슬롯 rollback ══════ */
{
  const snap = snapshot(hero);
  const entry = registry.warrior.offhandL[SHIELD_ID];
  let calls = 0;
  entry.build = (ctx) => {
    const parts = origShieldBuild(ctx);
    calls += 1;
    if (calls === 1) {
      // attachParts 가 part.group.position 을 읽을 때 throw 하도록 1회만 프록시로 감싼다(검증 단계는 bone 만 본다).
      const real = parts[0];
      const badGroup = new Proxy(real.group, {
        get(t, p) { if (p === 'position') throw new Error('injected: shield attach failure'); const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; },
      });
      return [Object.assign({}, real, { group: badGroup }), ...parts.slice(1)];
    }
    return parts;
  };
  let err = null;
  try { hero.attachBlock('gauntletL', gloveBlockId('gloves_cloth')); } catch (e) { err = e; }
  entry.build = origShieldBuild;
  const now = snapshot(hero);
  check('§6 rollback C(커밋 중 실패): 예외 전파 · 실패한 새 방패는 1회만 빌드되고 rollback 빌드는 정상', !!err && calls === 2, { err: err && err.message, calls });
  check('§6 rollback C: gauntletL·offhandL 이전 슬롯으로 rollback', now.gauntlet === snap.gauntlet && now.shield === snap.shield, { before: [snap.gauntlet, snap.shield], after: [now.gauntlet, now.shield] });
  const wantShield = standaloneVerts(hero, SHIELD_ID, snap.gauntlet.replace('v83_glovesL_', ''));
  check('§6 rollback C: rollback 된 방패 정점 = 이전 장갑 fit 단독 빌드와 일치', sameVerts(now.shieldVerts, wantShield), {});
  check('§6 rollback C: rollback 된 장갑 파츠 수 · 방패 파츠 수 유지', now.gauntletCount === snap.gauntletCount && now.shieldVerts.length === snap.shieldVerts.length, { gc: now.gauntletCount, sv: now.shieldVerts.length });
  const st = hero.stats();
  check('§6 rollback C: 지오메트리 누수 0', st.leak === 0, { leak: st.leak });
}

/* ══ §7 rollback D — detachBlock('gauntletL') 단독 재피팅 빌드 실패: 남은 방패를 그대로 유지 ══════════ */
{
  const snap = snapshot(hero);
  const entry = registry.warrior.offhandL[SHIELD_ID];
  entry.build = () => { throw new Error('injected: detach refit failure'); };
  const det = hero.detachBlock('gauntletL');
  entry.build = origShieldBuild;
  const now = snapshot(hero);
  check('§7 rollback D: 장갑은 해제되지만 방패는 rollback 로 유지(shieldRefit.ok=false · rolledBack=true)',
    det.detached === true && now.gauntlet === null && det.shieldRefit && det.shieldRefit.ok === false && det.shieldRefit.rolledBack === true && now.shield === snap.shield,
    { det, slots: [now.gauntlet, now.shield] });
  check('§7 rollback D: 방패 정점 이전 상태 그대로', sameVerts(now.shieldVerts, snap.shieldVerts), {});
  // 복구: 장갑 다시 부착 → 재피팅 성공
  const ret = hero.attachBlock('gauntletL', gloveBlockId('gloves_steel_gauntlet'));
  check('§7 복구: 장갑 재부착 시 방패 재피팅 성공', ret.shieldRefit && ret.shieldRefit.ok === true && sameVerts(shieldVerts(hero), standaloneVerts(hero, SHIELD_ID, 'gloves_steel_gauntlet')), { refit: ret.shieldRefit });
}

/* ══ §8 v83 방패가 아닌 블록(v48 kite_shield)은 재피팅 대상이 아니다 ════════════════════════════ */
{
  hero.attachBlock('offhandL', 'kite_shield');
  const snapShield = hero.slots.offhandL;
  const gBefore = shieldVerts(hero);
  const ret = hero.attachBlock('gauntletL', gloveBlockId('gloves_leather'));
  check('§8 비-v83 방패(kite_shield)는 장갑 교체에도 재피팅 없음(그대로 유지)', hero.slots.offhandL === snapShield && !ret.shieldRefit && sameVerts(shieldVerts(hero), gBefore), { refit: ret.shieldRefit });
}

/* ══ §9 모든 v83 방패 × 장갑 교체 스윕 — 정점이 항상 해당 장갑 단독 빌드와 일치 ══════════════════════ */
{
  let allOk = true, detail = null;
  for (const sid of SHIELDS) {
    hero.attachBlock('offhandL', shieldBlockId(sid));
    for (const g of GLOVES) {
      hero.attachBlock('gauntletL', gloveBlockId(g));
      const ok = hero.slots.offhandL === shieldBlockId(sid) && sameVerts(shieldVerts(hero), standaloneVerts(hero, shieldBlockId(sid), g));
      if (!ok) { allOk = false; detail = [sid, g]; break; }
    }
    if (!allOk) break;
  }
  check('§9 6방패 × 4장갑 교체 스윕: 방패 정점 = 해당 장갑 fit 단독 빌드', allOk, detail);
}

/* ══ §10 fit 표 무결성 — 4장갑 프로파일 공개 · 장갑마다 서로 다름 · VERSION 핀 ═══════════════════════ */
check('§10 SHIELD_GLOVE_FIT_V91: 4장갑 세로 컵 프로파일(노트 ≥6) · lat 0~1', GLOVES.every((g) => SHIELD_GLOVE_FIT_V91[g] && SHIELD_GLOVE_FIT_V91[g].profile.length >= 6 && SHIELD_GLOVE_FIT_V91[g].lat >= 0 && SHIELD_GLOVE_FIT_V91[g].lat <= 1), {});
check('§10 장갑별 프로파일이 서로 다르다(4종 모두 다른 표)', new Set(GLOVES.map((g) => JSON.stringify(SHIELD_GLOVE_FIT_V91[g].profile))).size === 4, {});
check('§10 GEAR_VARIETY_V83_VERSION = 1.1.0 (?v=91b 변경 반영)', GEAR_VARIETY_V83_VERSION === '1.1.0', { v: GEAR_VARIETY_V83_VERSION });
const srcOf = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
check('§10 변경 모듈 VERSION 핀 일관 갱신: equip_viewer_3d 2.1.0 · bag_hero_gear_3d 2.1.0 · ual_hero_v49 49.1.0',
  /EQUIP_VIEWER_3D_VERSION = '2\.1\.0'/.test(srcOf('../src/dungeon/equip_viewer_3d.js'))
  && /BAG_HERO_GEAR_3D_VERSION = '2\.1\.0'/.test(srcOf('../src/dungeon/bag_hero_gear_3d.js'))
  && /MODULE_VERSION = '49\.1\.0'/.test(srcOf('../src/dungeon/ual_hero_v49.js')), {});

/* ══ §11 (DOT #8014102436-1) weaponR 교체 trail 수명주기 — longsword → v83_weapon_hellfire_axe ══ */
{
  const AXE_ID = 'v83_weapon_hellfire_axe';
  let t0Dispose = 0, t1Dispose = 0, t2Dispose = 0;
  hero.attachBlock('weaponR', 'longsword');
  const t0 = hero.trail;
  check('§11 longsword 장착: trail 생성 · stats.trail true', !!t0 && hero.stats().trail === true && t0.isDisposed() === false, { trail: !!t0 });
  if (t0) t0.geometry.addEventListener('dispose', () => { t0Dispose += 1; });
  const rSwap = hero.attachBlock('weaponR', AXE_ID);
  const t1 = hero.trail;
  check('§11 hellfire_axe 교체: hero.trail 유지(true) · 새 trail 인스턴스', !!t1 && t1 !== t0 && hero.stats().trail === true && rSwap.blockId === AXE_ID, { trail: !!t1, slot: hero.slots.weaponR });
  check('§11 old trail dispose 1회 · 새 trail 살아 있음', !!t0 && !!t1 && t0.isDisposed() === true && t0Dispose === 1 && t1.isDisposed() === false, { t0Dispose, t1Disposed: t1 ? t1.isDisposed() : null });
  let tp = t1 && t1.mesh.parent, weaponGrp = null;
  while (tp) { if (tp.userData && tp.userData.slot === 'weaponR') { weaponGrp = tp; break; } tp = tp.parent; }
  check('§11 새 trail 메시가 새 무기(weaponR) 그룹 하위', !!weaponGrp && weaponGrp.userData.blockId === AXE_ID, { parent: !!weaponGrp });
  const beforeT = t1 ? t1.material.uniforms.uTime.value : -1;
  hero.update(0.05);
  check('§11 update 후 새 trail 시간 전진', !!t1 && t1.material.uniforms.uTime.value > beforeT, { before: beforeT, after: t1 ? t1.material.uniforms.uTime.value : null });
  if (t1) t1.geometry.addEventListener('dispose', () => { t1Dispose += 1; });
  hero.attachBlock('weaponR', 'longsword');
  const t2 = hero.trail;
  check('§11 두 번째 교체(longsword): trail true · 새 인스턴스 · 이전 trail dispose 1회', !!t2 && !!t1 && t2 !== t1 && hero.stats().trail === true && t1.isDisposed() === true && t1Dispose === 1 && t2.isDisposed() === false, { t1Dispose, trail: !!t2 });
  hero.update(0.05);
  if (t2) t2.geometry.addEventListener('dispose', () => { t2Dispose += 1; });
  hero.detachBlock('weaponR');
  check('§11 detachBlock weaponR: hero.trail null · trail dispose 1회', hero.trail === null && hero.stats().trail === false && !!t2 && t2.isDisposed() === true && t2Dispose === 1, { t2Dispose });
  const st11 = hero.stats();
  check('§11 weaponR 교체·해제 후 누수 0 · enchant attached 0', st11.leak === 0 && !!hero.enchant && hero.enchant.getState().attached === 0, { leak: st11.leak });
}

/* ══ §12 (DOT #8014102436-2) 새 장갑 build 후 방패 build throw — attach 이전 장갑 지오메트리 dispose 2/2 ══ */
{
  hero.attachBlock('gauntletL', gloveBlockId('gloves_steel_gauntlet'));
  hero.attachBlock('offhandL', SHIELD_ID);
  const snap = snapshot(hero);
  const gId = gloveBlockId('gloves_cloth');
  const gEntry = registry.warrior.gauntletL[gId];
  const origG = gEntry.build;
  const disposeCount = new Map();
  const built = [];
  gEntry.build = (ctx) => {
    const parts = origG(ctx);
    for (const p of parts) p.group.traverse((n) => {
      if (!n.isMesh || !n.geometry || built.includes(n.geometry)) return;
      built.push(n.geometry);
      disposeCount.set(n.geometry, 0);
      n.geometry.addEventListener('dispose', () => { disposeCount.set(n.geometry, disposeCount.get(n.geometry) + 1); });
    });
    return parts;
  };
  const entryS = registry.warrior.offhandL[SHIELD_ID];
  entryS.build = () => { throw new Error('injected: shield build failure after glove build'); };
  let err12 = null;
  try { hero.attachBlock('gauntletL', gId); } catch (e) { err12 = e; }
  gEntry.build = origG; entryS.build = origShieldBuild;
  const now = snapshot(hero);
  check('§12 방패 build throw: 예외 전파 · 슬롯·정점 이전 그대로', !!err12 && now.gauntlet === snap.gauntlet && now.shield === snap.shield && sameVerts(now.shieldVerts, snap.shieldVerts), { err: err12 && err12.message });
  check('§12 새 장갑 지오메트리 2개 모두 dispose 이벤트 정확히 1회(attach 이전 파츠 누수 0)', built.length === 2 && built.every((g) => disposeCount.get(g) === 1), { built: built.length, counts: built.map((g) => disposeCount.get(g)) });
  check('§12 장갑·방패 그룹 수 유지(orphan 0) · stats.leak 0', now.gauntletCount === snap.gauntletCount && slotGroups(hero, 'offhandL').length === 1 && hero.stats().leak === 0, { gc: now.gauntletCount, oc: slotGroups(hero, 'offhandL').length, leak: hero.stats().leak });
}

/* ══ §13 (DOT #8014102436-3) 방패 두 번째 파츠 position throw — 부분 부착 rollback · orphan 0 · dispose 1회 ══ */
{
  const snap = snapshot(hero);
  const entryS = registry.warrior.offhandL[SHIELD_ID];
  let calls = 0;
  const disposeCount = new Map();
  const built = [];
  const spyParts = (parts) => {
    for (const p of parts) p.group.traverse((n) => {
      if (!n.isMesh || !n.geometry || built.includes(n.geometry)) return;
      built.push(n.geometry);
      disposeCount.set(n.geometry, 0);
      n.geometry.addEventListener('dispose', () => { disposeCount.set(n.geometry, disposeCount.get(n.geometry) + 1); });
    });
  };
  entryS.build = (ctx) => {
    calls += 1;
    if (calls === 1) {
      // 방패 준비 파츠 2개: 첫 파츠는 정상 부착, 두 번째 파츠는 group.position 접근에서 throw(부분 부착 유도)
      const a = origShieldBuild(ctx);
      const b = origShieldBuild(ctx);
      spyParts(a); spyParts(b);
      const realG = b[0].group;
      const badGroup = new Proxy(realG, {
        get(t, p) { if (p === 'position') throw new Error('injected: second shield part position throw'); const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; },
      });
      return [a[0], Object.assign({}, b[0], { group: badGroup })];
    }
    return origShieldBuild(ctx);
  };
  let err13 = null;
  try { hero.attachBlock('gauntletL', gloveBlockId('gloves_cloth')); } catch (e) { err13 = e; }
  entryS.build = origShieldBuild;
  const now = snapshot(hero);
  check('§13 두 번째 파츠 position throw: 예외 전파 · rollback 빌드 정상(호출 2회)', !!err13 && calls === 2, { err: err13 && err13.message, calls });
  check('§13 rollback 후 이전 장갑·방패 슬롯·정점 유지', now.gauntlet === snap.gauntlet && now.shield === snap.shield && sameVerts(now.shieldVerts, snap.shieldVerts), { before: [snap.gauntlet, snap.shield], after: [now.gauntlet, now.shield] });
  check('§13 root offhandL 그룹 1개 유지(부분 부착 새 그룹 parent 제거 · orphan 0)', slotGroups(hero, 'offhandL').length === 1 && now.gauntletCount === snap.gauntletCount, { og: slotGroups(hero, 'offhandL').length, gc: now.gauntletCount });
  check('§13 실패한 새 방패 파츠 지오메트리 전부 dispose 이벤트 정확히 1회', built.length === 14 && built.every((g) => disposeCount.get(g) === 1), { built: built.length, bad: built.filter((g) => disposeCount.get(g) !== 1).map((g) => disposeCount.get(g)) });
  check('§13 rollback 성공 명시(e.rollback.ok=true · 기존 그룹 유지) · stats.leak 0', !!err13 && err13.rollback && err13.rollback.ok === true && err13.rollback.offhandL === SHIELD_ID && hero.stats().leak === 0, { rollback: err13 && err13.rollback, leak: hero.stats().leak });
}

/* ══ §13b rollback 실패 명시 — 부분 부착 실패 후 rollback 방패 빌드도 throw → e.rollback.ok=false ══ */
{
  const snap = snapshot(hero);
  const entryS = registry.warrior.offhandL[SHIELD_ID];
  let calls = 0;
  entryS.build = (ctx) => {
    calls += 1;
    if (calls === 1) {
      const a = origShieldBuild(ctx);
      const b = origShieldBuild(ctx);
      const realG = b[0].group;
      const badGroup = new Proxy(realG, { get(t, p) { if (p === 'position') throw new Error('injected: second shield part position throw'); const v = t[p]; return typeof v === 'function' ? v.bind(t) : v; } });
      return [a[0], Object.assign({}, b[0], { group: badGroup })];
    }
    throw new Error('injected: rollback shield build failure');
  };
  let err13b = null;
  try { hero.attachBlock('gauntletL', gloveBlockId('gloves_cloth')); } catch (e) { err13b = e; }
  entryS.build = origShieldBuild;
  check('§13b rollback 빌드도 실패: 예외 전파 · e.rollback.ok=false · 실패 사유 명시', !!err13b && err13b.rollback && err13b.rollback.ok === false && typeof err13b.rollback.error === 'string' && /rollback shield build failure/.test(err13b.rollback.error), { rollback: err13b && err13b.rollback });
  check('§13b 장갑은 이전 상태(steel)로 복구 시도 · 방패 없음 명시', !!err13b && !!err13b.rollback && err13b.rollback.gauntletL === snap.gauntlet && err13b.rollback.offhandL === null, { rollback: err13b && err13b.rollback, snapGauntlet: snap.gauntlet });
  // 복구: 방패 재부착 → 재피팅 성공·정점 일치
  const rec = hero.attachBlock('offhandL', SHIELD_ID);
  check('§13b 복구: 방패 재부착 시 이전 장갑 fit 정점 일치 · orphan 0', hero.slots.offhandL === SHIELD_ID && slotGroups(hero, 'offhandL').length === 1 && sameVerts(shieldVerts(hero), snap.shieldVerts), { slot: hero.slots.offhandL, og: slotGroups(hero, 'offhandL').length });
  check('§13b 복구 후 stats.leak 0', hero.stats().leak === 0, { leak: hero.stats().leak });
}

console.log(fail ? ('FAIL ' + fail + ' / PASS ' + pass) : ('TOTAL ' + pass + '/' + (pass + fail) + ' PASS'));
if (fail) process.exit(1);
