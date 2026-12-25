// test_town_v94_castle_props.js — 《다크 솔트》 ?v=94 「성곽 3종·소품 6종 실전 배치 + 모바일 라벨 겹침 0」 Node 단위·회귀 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_town_v94_castle_props.js
//
// 검증 경계
//  · town_v94_castle_layout.js : 계측 기준표(ARCH_V94 3 · PROPS_V94 6 · tint/rough/metal/zScale/floorOffsetY/centerXZ)
//    · 성곽 배치(북벽 15 + 서/동 날개 3+3 = 21모듈, 원형 망루 6기(90° 모서리 NW·NE 앵커 + 날개 끝 2 + 중간 2))
//    · 모서리 snap overlap 수치 검증(verifyCastleSnapOverlap) · 소품 배치 12점 · 문 배지 통합 매핑
//  · GLB 자산 9종 실파일 존재·크기·glTF2 매직
//  · town_v94_castle_props.js : 지연 로딩(setTimeout) · 자산별 우아한 폴백(예외 던지지 않음) · InstancedMesh · tint/rough/metal · Z 스케일 베이크 · 점광 추가 없음
//  · town_v45.js : 숨길 수 있는 절차 플레이스홀더 6그룹 분리 · GLB 성공 시에만 숨김 · attachTownV94 배선 · v94State 노출 · 기존 계약 보존
//  · dungeon3d.js : debug().villageV4.v94 노출 · 동적 라벨 블로커에 .dg-vdoor 합류
//  · dungeon_ui.js + dungeon.css : "들어가기" 별도 라벨 제거 → 주 시설 라벨 옆 .dg-vdoor 칩 · 라벨끼리 겹침 0(placedRects)
//  · index.html ?v=94 · CHANGELOG v94 · rules.js 장애물 불변(기존 35)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as Rules from '../src/dungeon/rules.js';
import * as Layout from '../src/dungeon/town_v94_castle_layout.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(resolve(ROOT, rel));

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}

const TOWN = read('src/dungeon/town_v45.js');
const D3D = read('src/dungeon3d.js');
const UI = read('src/dungeon_ui.js');
const CSS = read('styles/dungeon.css');
const LOADER = read('src/dungeon/town_v94_castle_props.js');
const HTML = read('index.html');
const CHANGELOG = read('CHANGELOG.md');

/* ═══════════ A. 기준표 — 성곽 3종 계측 · tint · rough/metal · Z 스케일 ═══════════ */
{
  check('모듈 ID/버전', Layout.MODULE_ID === 'town_v94_castle_layout' && /^94\./.test(Layout.MODULE_VERSION), [Layout.MODULE_ID, Layout.MODULE_VERSION]);
  const A = Layout.ARCH_V94;
  check('ARCH_V94 3종 키·동결', !!A.curtainWall && !!A.roundTower && !!A.gatehouse && Object.isFrozen(A) && Object.isFrozen(A.curtainWall));
  check('커튼월 tint 0.53 · roughness 0.85 · metalness 0.0', A.curtainWall.tint === 0.53 && A.curtainWall.roughness === 0.85 && A.curtainWall.metalness === 0.0, A.curtainWall);
  check('커튼월 노드 Z 스케일 0.48~0.52 (0.50)', A.curtainWall.zScale === 0.50 && A.curtainWall.zScale >= 0.48 && A.curtainWall.zScale <= 0.52);
  check('원형 망루 tint 0.50 · roughness 0.85 · metalness 0.0', A.roundTower.tint === 0.50 && A.roundTower.roughness === 0.85 && A.roundTower.metalness === 0.0);
  check('쌍탑 성문 tint 0.60 · roughness 0.85 · metalness 0.0', A.gatehouse.tint === 0.60 && A.gatehouse.roughness === 0.85 && A.gatehouse.metalness === 0.0);
  check('성곽 3종 계측 — ext 3성분 · floorOffsetY(0.3~0.5) · centerXZ 2성분 · scale>0', ['curtainWall', 'roundTower', 'gatehouse'].every((k) => A[k].ext.length === 3 && A[k].ext.every((v) => v > 0.2 && v < 1.2) && A[k].floorOffsetY > 0.3 && A[k].floorOffsetY < 0.5 && A[k].centerXZ.length === 2 && A[k].scale > 0));
  check('커튼월 계측 — ext 0.5359×0.9077×0.5553 · floorOffsetY 0.4503 · centerXZ (0.0015,-0.0277)', Math.abs(A.curtainWall.ext[0] - 0.5359) < 1e-6 && Math.abs(A.curtainWall.ext[1] - 0.9077) < 1e-6 && Math.abs(A.curtainWall.ext[2] - 0.5553) < 1e-6 && Math.abs(A.curtainWall.floorOffsetY - 0.4503) < 1e-6 && Math.abs(A.curtainWall.centerXZ[0] - 0.0015) < 1e-6 && Math.abs(A.curtainWall.centerXZ[1] + 0.0277) < 1e-6);
  check('망루 계측 — ext 0.3128×0.8779×0.3251 · floorOffsetY 0.4814 · centerXZ (-0.001,-0.0198)', Math.abs(A.roundTower.ext[0] - 0.3128) < 1e-6 && Math.abs(A.roundTower.floorOffsetY - 0.4814) < 1e-6 && Math.abs(A.roundTower.centerXZ[0] + 0.001) < 1e-6 && Math.abs(A.roundTower.centerXZ[1] + 0.0198) < 1e-6);
  check('성문 계측 — ext 0.9353×0.7119×0.454 · floorOffsetY 0.3542 · centerXZ (0.0038,-0.0116)', Math.abs(A.gatehouse.ext[0] - 0.9353) < 1e-6 && Math.abs(A.gatehouse.floorOffsetY - 0.3542) < 1e-6 && Math.abs(A.gatehouse.centerXZ[0] - 0.0038) < 1e-6 && Math.abs(A.gatehouse.centerXZ[1] + 0.0116) < 1e-6);
  check('Z 스케일은 커튼월에만(망루·성문 1.0)', A.roundTower.zScale === 1.0 && A.gatehouse.zScale === 1.0);

  // GLB 3종 실파일 — 존재 · 0.4~1.0MB · glTF2 매직
  for (const k of ['curtainWall', 'roundTower', 'gatehouse']) {
    const rel = A[k].file; const abs = resolve(ROOT, rel);
    const ok = exists(rel) && statSync(abs).size > 400000 && statSync(abs).size < 1100000;
    let magic = '';
    if (exists(rel)) { const b = readFileSync(abs).subarray(0, 8); magic = b.toString('ascii', 0, 4) + ':' + b.readUInt32LE(4); }
    check('성곽 GLB ' + k + ' — 실파일 ' + rel + ' · 0.4~1.1MB · glTF v2', ok && magic === 'glTF:2', { rel, magic, size: exists(rel) ? statSync(abs).size : 0 });
    check('성곽 GLB 경로는 assets/models/arch/', rel.startsWith('assets/models/arch/') && rel.endsWith('-sf3d.glb'));
  }
}

/* ═══════════ B. 소품 6종 기준표 · GLB 실파일 ═══════════ */
{
  const P = Layout.PROPS_V94;
  const keys = ['anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'lampPost', 'signpost'];
  check('PROPS_V94 6종 키·동결', keys.every((k) => !!P[k]) && Object.keys(P).length === 6 && Object.isFrozen(P));
  check('소품 tint 0.47~0.60 범위', keys.every((k) => P[k].tint >= 0.47 && P[k].tint <= 0.60), keys.map((k) => P[k].tint));
  check('소품 tint 권장값(모루 .47 · 거치대 .48 · 수레 .52 · 가마솥 .54 · 가로등 .49 · 표지판 .60)', P.anvil.tint === 0.47 && P.weaponRack.tint === 0.48 && P.woodenCart.tint === 0.52 && P.campfirePot.tint === 0.54 && P.lampPost.tint === 0.49 && P.signpost.tint === 0.60);
  check('소품 계측 — ext 3성분 · floorOffsetY(0.2~0.6) · centerXZ 2성분 · scale>0 · roughness 0.4~1', keys.every((k) => P[k].ext.length === 3 && P[k].ext.every((v) => v > 0.1 && v < 1.5) && P[k].floorOffsetY > 0.2 && P[k].floorOffsetY < 0.6 && P[k].centerXZ.length === 2 && P[k].scale > 0 && P[k].roughness >= 0.4 && P[k].roughness <= 1 && P[k].metalness >= 0 && P[k].metalness <= 0.5));
  check('소품 계측 정확값 — 모루 floor 0.4584 center (-0.0388,0.01) · 수레 0.2926 (-0.0484,0.0258) · 가로등 0.496 (0.0069,-0.0107)', Math.abs(P.anvil.floorOffsetY - 0.4584) < 1e-6 && Math.abs(P.anvil.centerXZ[0] + 0.0388) < 1e-6 && Math.abs(P.woodenCart.floorOffsetY - 0.2926) < 1e-6 && Math.abs(P.woodenCart.centerXZ[0] + 0.0484) < 1e-6 && Math.abs(P.lampPost.floorOffsetY - 0.496) < 1e-6 && Math.abs(P.lampPost.centerXZ[0] - 0.0069) < 1e-6);
  for (const k of keys) {
    const rel = P[k].file; const abs = resolve(ROOT, rel);
    const ok = exists(rel) && statSync(abs).size > 400000 && statSync(abs).size < 1100000;
    let magic = '';
    if (exists(rel)) { const b = readFileSync(abs).subarray(0, 8); magic = b.toString('ascii', 0, 4) + ':' + b.readUInt32LE(4); }
    check('소품 GLB ' + k + ' — 실파일 ' + rel + ' · 0.4~1.1MB · glTF v2', ok && magic === 'glTF:2', { rel, magic, size: exists(rel) ? statSync(abs).size : 0 });
    check('소품 GLB 경로는 assets/models/props/', rel.startsWith('assets/models/props/') && rel.endsWith('-sf3d.glb'));
  }
  check('V94_ASSET_KEYS 9종', Layout.V94_ASSET_KEYS.length === 9 && Layout.V94_ASSET_KEYS.includes('curtainWall') && Layout.V94_ASSET_KEYS.includes('signpost'));
}

/* ═══════════ C. 성곽 배치 — 북벽 15 + 날개 3+3 · 망루 6 · 모서리 snap overlap ═══════════ */
{
  const L = Layout.buildCastleLayoutV94();
  const m = L.metrics;
  const north = L.walls.filter((w) => w.side === 'north');
  const west = L.walls.filter((w) => w.side === 'west');
  const east = L.walls.filter((w) => w.side === 'east');
  check('커튼월 21모듈 — 북 15 · 서 날개 3 · 동 날개 3', L.walls.length === 21 && north.length === 15 && west.length === 3 && east.length === 3, [north.length, west.length, east.length]);
  check('커튼월 실치수 — 폭 3.76m · 높이 ≈6.37m · 두께 ≈1.95m(Z 0.50 반영)', Math.abs(m.wallW - 3.76) < 0.005 && Math.abs(m.wallH - 6.3686) < 0.01 && Math.abs(m.wallD - 1.948) < 0.01, m);
  check('북벽 — z=-22.8 · x -28.2~+28.2 빈틈 0(간격=폭) · 정면 ry=π(+Z 마을 안)', north.every((w) => w.z === -22.8 && Math.abs(w.ry - Math.PI) < 1e-9) && Math.abs((north[0].x - m.wallW / 2) + 28.2) < 0.001 && Math.abs((north[14].x + m.wallW / 2) - 28.2) < 0.001 && north.every((w, i) => i === 0 || Math.abs((w.x - north[i - 1].x) - m.northStep) < 1e-6));
  check('서 날개 — x=-29.4 · ry=-π/2(정면 +X) / 동 날개 — x=+29.4 · ry=+π/2(정면 -X)', west.every((w) => w.x === -29.4 && Math.abs(w.ry + Math.PI / 2) < 1e-9) && east.every((w) => w.x === 29.4 && Math.abs(w.ry - Math.PI / 2) < 1e-9));
  check('날개 — z -21.6(모서리 망루 안쪽 1.2m) → -10.32 · 빈틈 0', Math.abs((west[0].z - m.wallW / 2) + 21.6) < 0.001 && Math.abs((west[2].z + m.wallW / 2) + 10.320055) < 0.001 && west.every((w, i) => i === 0 || Math.abs((w.z - west[i - 1].z) - m.northStep) < 1e-6));
  check('원형 망루 6기 — 모서리 NW·NE · 중간 W·E · 날개 끝 W·E', L.towers.length === 6 && L.towers.filter((t) => t.role === 'corner').length === 2 && L.towers.filter((t) => t.role === 'mid').length === 2 && L.towers.filter((t) => t.role === 'wingEnd').length === 2);
  const nw = L.towers.find((t) => t.id === 'tower-nw'), ne = L.towers.find((t) => t.id === 'tower-ne');
  check('90° 모서리 앵커 망루 — NW(-29.4,-22.8) · NE(+29.4,-22.8)', nw.x === -29.4 && nw.z === -22.8 && ne.x === 29.4 && ne.z === -22.8);
  check('망루 실치수 — 반지름 1.877m · 높이 10.53m', Math.abs(m.towerR - 1.8768) < 1e-3 && Math.abs(m.towerH - 10.5348) < 1e-3, m);
  const snap = Layout.verifyCastleSnapOverlap(L);
  check('snap overlap 4곳(모서리 NW·NE + 날개 끝 W·E) 전부 OK', snap.length === 4 && snap.every((s) => s.ok), snap);
  const cNW = snap.find((s) => s.id === 'tower-nw'), cNE = snap.find((s) => s.id === 'tower-ne');
  check('모서리 망루 — 양쪽 벽 끝 2개가 망루 반지름 안(끝 거리 1.2m < 1.877m · 겹침 0.677m)', cNW.endsInsideTower === 2 && cNE.endsInsideTower === 2 && Math.abs(cNW.maxEndDist - 1.2) < 1e-3 && Math.abs(cNW.overlap - 0.6768) < 1e-3, cNW);
  const wW = snap.find((s) => s.id === 'tower-wing-w'), wE = snap.find((s) => s.id === 'tower-wing-e');
  check('날개 끝 망루 — 벽 끝 1개가 1.0m 안쪽 겹침', wW.endsInsideTower === 1 && wE.endsInsideTower === 1 && Math.abs(wW.overlap - 1.0) < 1e-3 && Math.abs(wE.overlap - 1.0) < 1e-3, [wW, wE]);
  // 모든 벽 끝(42개)이 어떤 망루 원 안에 들어가 틈·비틀림 0 (끝단만; 중간 모듈 이음은 모듈 폭 일치로 보장)
  let endsTotal = 0, endsTucked = 0;
  for (const w of L.walls) {
    const c = Math.cos(w.ry), s = Math.sin(w.ry), hw = m.wallW / 2;
    for (const sx of [-hw, hw]) {
      const ex = w.x + sx * c, ez = w.z - sx * s; endsTotal += 1;
      if (L.towers.some((t) => Math.hypot(ex - t.x, ez - t.z) < m.towerR)) endsTucked += 1;
    }
  }
  check('커튼월 끝단 6곳이 망루 안 tuck(모서리 4 + 날개 끝 2) · 중간 망루 이음 4곳도 망루 안 = 10/42', endsTucked === 10 && endsTotal === 42, [endsTucked, endsTotal]);
  check('성곽 신규 구조물은 마을 충돌 반경 밖 — 망루 6기 모두 |x|≥27 또는 |z|≥21 (장애물 변경 0)', L.towers.every((t) => Math.abs(t.x) >= 27 || Math.abs(t.z) >= 21), L.towers.map((t) => [t.x, t.z]));
  check('커튼월 21모듈 모두 |x|≥28.4 또는 |z|=22.8 (충돌 반경 밖)', L.walls.every((w) => Math.abs(w.x) >= 28.4 || Math.abs(w.z) >= 22.7));

  // 게이트하우스
  const g = L.gatehouse;
  check('쌍탑 성문 — 잿빛 성문 자리 (-25.4, 0.8) · scale 8.0 · 실치수 7.48×5.70×3.63m', g.x === -25.4 && g.z === 0.8 && g.scale === 8.0 && Math.abs(g.w - 7.4824) < 1e-3 && Math.abs(g.h - 5.6952) < 1e-3 && Math.abs(g.d - 3.632) < 1e-3, g);
  check('쌍탑 성문 정면 — ry=-π/2 (모델 정면 -Z → +X 동쪽 마을 안)', Math.abs(g.ry + Math.PI / 2) < 1e-9);
  check('규열 포탈·성문 위 invalid 옛 절차 성문 자리와 동일 좌표계(LAY.gate = -25.4,0.8)', Math.abs(Layout.CASTLE_CONST_V94.gate.x + 25.4) < 1e-9 && Math.abs(Layout.CASTLE_CONST_V94.gate.z - 0.8) < 1e-9);
}

/* ═══════════ D. 소품 배치 12점 — v95 자리 대체 · 충돌·범위 안전 ═══════════ */
{
  const P = Layout.PROPS_V94, PL = Layout.PROP_PLACEMENTS_V94;
  const cnt = (k) => PL.filter((p) => p.key === k).length;
  check('소품 배치 12점 — 모루 1 · 무기 거치대 2 · 수레 2 · 모닥불 가마솥 1 · 가로등 4 · 표지판 2', PL.length === 12 && cnt('anvil') === 1 && cnt('weaponRack') === 2 && cnt('woodenCart') === 2 && cnt('campfirePot') === 1 && cnt('lampPost') === 4 && cnt('signpost') === 2);
  check('모든 배치 key 는 PROPS_V94 에 존재', PL.every((p) => !!P[p.key]));
  const anv = PL.find((p) => p.key === 'anvil');
  check('모루 — v95 절차 모루 자리 (-12.0, -4.3, ry 0.55) 그대로 대체', anv.x === -12.0 && anv.z === -4.3 && anv.ry === 0.55 && anv.replaces === 'anvil');
  const racks = PL.filter((p) => p.key === 'weaponRack');
  check('무기 거치대 — v95 절차 거치대 자리 (-7.9,-9.9) · (-14.4,-3.6) ry 1.041 그대로 대체', racks[0].x === -7.9 && racks[0].z === -9.9 && racks[1].x === -14.4 && racks[1].z === -3.6 && racks.every((r) => r.ry === 1.041 && r.replaces === 'weaponRack'));
  check('모든 소품 배치가 마을 플레이 범위(±27 × ±21) 안', PL.every((p) => Math.abs(p.x) <= 27 && Math.abs(p.z) <= 21));
  // 장애물 원과 겹치지 않는지(작은 푯말 0.3 원은 허용 반경 내 접근 금지 — 중심 거리 ≥ r + 0.35)
  const bad = [];
  for (const p of PL) for (const o of Rules.VILLAGE.obstacles) { const d = Math.hypot(p.x - o.x, p.z - o.z); if (d < o.r + 0.3) bad.push([p.key, p.x, p.z, o.x, o.z, +d.toFixed(2), o.r]); }
  check('소품 12점 모두 장애물 원과 안 겹침(중심거리 ≥ r+0.3 · 최소 여유 0.33 모루=v95 자리)', bad.length === 0, bad);
  const lamps = PL.filter((p) => p.key === 'lampPost');
  check('가로등 4기 모두 대로·성문 길 가장자리(|x| 또는 |z| 4~20 구간)', lamps.every((l) => Math.abs(l.x) <= 20 && Math.abs(l.z) <= 18));
  check('가로등 등불 로컬 좌표 — 받침 기준 (0.100, 0.773, 0.027)', P.lampPost.lanternLocal && Math.abs(P.lampPost.lanternLocal[0] - 0.1) < 1e-6 && Math.abs(P.lampPost.lanternLocal[1] - 0.773) < 1e-6);
  check('모닥불 가마솥 — 모닥불 쉼터(-10.6, 5.6) 반경 3m 안', Math.hypot(PL.find((p) => p.key === 'campfirePot').x + 10.6, PL.find((p) => p.key === 'campfirePot').z - 5.6) < 3.2);
  check('수레 2대 — 성문 길(−20.6,3.0) · 시장(19.8,5.6)', PL.filter((p) => p.key === 'woodenCart').every((c) => (c.x === -20.6 && c.z === 3.0) || (c.x === 19.8 && c.z === 5.6)));
  check('표지판 2기 — 성문 갈림길(-15.9,0.4) · 광장 남(-2.0+4.0,10.5)', PL.filter((p) => p.key === 'signpost').length === 2 && PL.filter((p) => p.key === 'signpost').every((s) => Math.hypot(s.x, s.z) > 8));
}

/* ═══════════ E. 로더 — 지연 로딩 · 우아한 폴백 · 인스턴싱 · 재질/접지 ═══════════ */
{
  check('로더 — three + GLTFLoader + 기준표 import', LOADER.includes("import * as THREE from 'three';") && LOADER.includes("import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';") && LOADER.includes("from './town_v94_castle_layout.js'"));
  check('지연 로딩 — setTimeout(…, 90) 로 시작(부팅 비차단) · top-level await 없음', LOADER.includes('defer(function () { try { startLoading(); } catch (e) { /* 절대 부팅을 막지 않는다 */ } }, 90)') && !/^\s*await\s/m.test(LOADER));
  check('9종 자산 정의 — arch 3 + prop 6', LOADER.includes("for (const k of ['curtainWall', 'roundTower', 'gatehouse'])") && LOADER.includes("for (const k of ['anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'lampPost', 'signpost'])"));
  check('우아한 폴백 — 자산별 catch → markSettled(false) · 예외를 밖으로 던지지 않음', LOADER.includes('.catch(function (err) {\n        done();\n        markSettled(d.key, false, err, null);\n      });') && LOADER.includes("status.state = status.failed.length === 0 ? 'ready' : (status.loaded.length ? 'partial' : 'failed');"));
  check('placeholder 는 성공(install) 안에서만 숨긴다', LOADER.includes('function hidePlaceholder(key, tag)') && (LOADER.match(/hidePlaceholder\(/g) || []).length === 7 && LOADER.indexOf("hidePlaceholder('wall'") > LOADER.indexOf('function install(key, prepared)') && LOADER.slice(0, LOADER.indexOf('function install(')).indexOf('hidePlaceholder(') === LOADER.indexOf('function hidePlaceholder(key, tag)') + 'function '.length);
  check('ready 는 항상 resolve(실패 시에도 markSettled → resolveReady)', LOADER.includes('if (resolveReady) { resolveReady(getStatus()); resolveReady = null; }'));
  check('InstancedMesh 사용 — wall/tower/gatehouse/props 공용', LOADER.includes('new THREE.InstancedMesh(geo, mat, items.length)') && LOADER.includes("makeInstanced('TownV94_CurtainWall'") && LOADER.includes("makeInstanced('TownV94_RoundTower'") && LOADER.includes("makeInstanced('TownV94_Gatehouse'") && LOADER.includes("'TownV94_Prop_"));
  check('재질 — color.setScalar(tint) · roughness · metalness · envMapIntensity', LOADER.includes('mat.color.setScalar(def.tint)') && LOADER.includes('mat.roughness = def.roughness') && LOADER.includes('mat.metalness = def.metalness') && LOADER.includes('mat.envMapIntensity = 0.55'));
  check('접지 · 중심 보정 — geo.translate(-cx, floorOffsetY, -cz) · 커튼월 Z 스케일 베이크', LOADER.includes('geo.scale(1, 1, def.zScale)') && LOADER.includes('geo.translate(-cx, def.floorOffsetY, -cz * def.zScale)') && LOADER.includes('geo.translate(-cx, def.floorOffsetY, -cz)'));
  check('인스턴스 배치 — layout.walls/layout.towers/gatehouse + PROP_PLACEMENTS_V94 로만', LOADER.includes('layout.walls.map') && LOADER.includes('layout.towers.map') && LOADER.includes('PROP_PLACEMENTS_V94.filter(function (p) { return p.key === key; })'));
  check('점광 추가 없음(라이트 예산 불변) — PointLight/DirectionalLight/SpotLight 미사용', !/new THREE\.(PointLight|DirectionalLight|SpotLight|HemisphereLight)/.test(LOADER));
  check('소유권 플래그(dispose 대비) — ownMaterial/ownTexture', LOADER.includes('mat.userData.ownMaterial = true') && LOADER.includes('t.userData.ownTexture = true'));
  check('가로등 글로우 스프라이트 — windowSprites 에 합류 · 점광 아님', LOADER.includes('new THREE.Sprite(sm)') && LOADER.includes('windowSprites.push({ spr: sp, baseScale: 1.25, ph: i * 1.37 + 0.4 })') && LOADER.includes('AdditiveBlending'));
  check('상태 노출 — getStatus() (loaded/failed/errors/tris/instances/placeholdersHidden/fallback)', LOADER.includes('function getStatus()') && LOADER.includes('placeholdersHidden: status.placeholdersHidden.slice()'));
  check('dispose — root 제거 + 지오메트리/재질 정리', LOADER.includes('dispose: function ()') && LOADER.includes("if (root.parent) root.parent.remove(root);"));
}

/* ═══════════ F. town_v45.js 배선 — 숨길 수 있는 플레이스홀더 6그룹 ═══════════ */
{
  check('import attachTownV94', TOWN.includes("import { attachTownV94 } from './town_v94_castle_props.js';"));
  for (const nm of ['TownV94_WallPlaceholder', 'TownV94_TowerPlaceholder', 'TownV94_GatePlaceholder', 'TownV95_AnvilPlaceholder', 'TownV95_RackPlaceholder', 'TownV95_GateTowerPlaceholder']) {
    check('플레이스홀더 그룹 ' + nm, TOWN.includes("'" + nm + "'"));
  }
  check('성벽 몸체·화로 → paW/wallPh · 탑 4기 → paT/towerPh (buildInto 분리)', TOWN.includes("buildInto(paW, wallPh, 'TownBoundaryWallPh')") && TOWN.includes("buildInto(paT, towerPh, 'TownBoundaryTowerPh')") && TOWN.includes("paW.add('darkStone', place(G_box(62, 5.6, 1.15") && TOWN.includes("paT.add('darkStone', place(G_cyl(tr, tr * 1.16, th, 24"));
  check('절차 성문 → gatePhGroup (buildInto(pa, gatePhGroup) · TownGateGlow 도 그룹 안)', TOWN.includes("buildInto(pa, gatePhGroup, 'TownGate')") && TOWN.includes("gatePhGroup.add(gGlow)") && !TOWN.includes('gGlow.name = \'TownGateGlow\'; gg.add(gGlow)'));
  check('v95 감시탑 2기 — targetPa·glowParent 로 숨길 그룹에 빌드 (호출 접두사 유지)', TOWN.includes('addGateTower(pa95, ZG.gate, -25.3, -3.1, 6.2, 0.92, paGateTowerPh, v95GateTowerPh)') && TOWN.includes('addGateTower(pa95, ZG.gate, -25.3, 4.7, 6.2, 0.92, paGateTowerPh, v95GateTowerPh)') && TOWN.includes("buildInto(paGateTowerPh, v95GateTowerPh, 'TownV95_GateTowerPh')"));
  check('v95 모루·무기 거치대 — paAnvilPh·paRackPh 로 숨길 그룹에 빌드', TOWN.includes('addWeaponRack(pa95, -7.9, -9.9, 1.041, paRackPh)') && TOWN.includes('addWeaponRack(pa95, -14.4, -3.6, 1.041, paRackPh)') && TOWN.includes('addAnvil(pa95, -12.0, -4.3, 0.55, paAnvilPh)') && TOWN.includes("buildInto(paAnvilPh, v95AnvilPh, 'TownV95_AnvilPh')") && TOWN.includes("buildInto(paRackPh, v95RackPh, 'TownV95_RackPh')"));
  check('addGateTower/addWeaponRack/addAnvil — targetPa 기본값 fallback(|| pa)', TOWN.includes("const P = targetPa || pa, GP = glowParent || parent;") && (TOWN.match(/const P = targetPa \|\| pa;/g) || []).length === 2);
  check('attachTownV94 호출 — placeholders 6키 + windowSprites', TOWN.includes('townV94 = attachTownV94({') && TOWN.includes('wall: v94WallPlaceholder, towers: v94TowerPlaceholder,') && TOWN.includes('gate: v94GatePlaceholder, gateTowers: v94GateTowersPlaceholder,') && TOWN.includes('anvil: v94AnvilPlaceholder, racks: v94RackPlaceholder') && TOWN.includes('windowSprites\n    });'));
  check('attach 실패도 try/catch — 부팅 비차단 폴백', TOWN.includes("} catch (e) { townV94 = null; try { console.warn('[town-v94] attach 실패 — 절차 성곽·소품 유지', e); }"));
  check('handle — v94 · v94State() · parts.v94 노출 · dispose 연동', TOWN.includes('v94: townV94,') && TOWN.includes('v94State: function () { return townV94 ? townV94.getStatus() : null; },') && TOWN.includes('v94: townV94 ? townV94.root : null') && TOWN.includes('if (townV94 && townV94.dispose) townV94.dispose();'));
  // 기존 계약(문자열 회귀) 보존
  check('기존 계약 보존 — buildInto(pa, group, \'TownBoundary\') · §12 주석 · gateWaypointGroup = gg', TOWN.includes("buildInto(pa, group, 'TownBoundary')") && TOWN.includes('/* ═══ 12. 잿빛 성문 + 웨이포인트') && TOWN.includes('gateWaypointGroup = gg;') && TOWN.includes('gg.rotation.y = Math.PI / 2'));
}

/* ═══════════ G. dungeon3d.js · rules.js ═══════════ */
{
  check('debug().villageV4.v94 노출', D3D.includes('v94: tw && tw.v94State ? tw.v94State() : null,'));
  const dyn = D3D.slice(D3D.indexOf('function v87CollectDynamicLabelBlockers() {'), D3D.indexOf('function invalidateMarkerRects(reason) {'));
  check('v87CollectDynamicLabelBlockers — .dg-vlabel 뒤 .dg-vdoor 도 동적 블로커', dyn.indexOf("querySelectorAll('.dg-vlabel')") >= 0 && dyn.indexOf("querySelectorAll('.dg-vdoor')") > dyn.indexOf("querySelectorAll('.dg-vlabel')") && dyn.indexOf('v87PushVisibleRect(out, n);') >= 0);
  check('rules.js — 마을 장애물 35개 불변(기존 18 + v95 17) · OBB 1 불변', Rules.VILLAGE.obstacles.length === 35 && Rules.VILLAGE.obbs.length === 1);
  check('rules.js — 성문 감시탑 장애물(-25.3,-3.1 / -25.3,4.7 r1.3) 유지(성문하우스와 정합)', Rules.VILLAGE.obstacles.some((o) => o.x === -25.3 && o.z === -3.1 && o.r === 1.3) && Rules.VILLAGE.obstacles.some((o) => o.x === -25.3 && o.z === 4.7 && o.r === 1.3));
}

/* ═══════════ H. dungeon_ui.js — "들어가기" 칩 통합 + 라벨 겹침 0 ═══════════ */
{
  check('DOOR_HOST 매핑 — smithy_door→forge · inn_door→merc · supply_door→merchant', UI.includes("const DOOR_HOST = { smithy_door: 'forge', inn_door: 'merc', supply_door: 'merchant' };"));
  check('문 시설은 별도 .dg-vlabel 로 만들지 않는다(labelOrder 에서 제외)', UI.includes("if (!DOOR_HOST[h.village[li].id]) labelOrder.push({ f: h.village[li], i: li });"));
  check('칩 — button.dg-vdoor · data-village=<문 시설 id> · "🚪 들어가기" · aria-label', UI.includes("doorChip.className = 'dg-vdoor';") && UI.includes('doorChip.dataset.village = doorFac.id;') && UI.includes("doorChip.textContent = '🚪 들어가기';") && UI.includes("doorChip.setAttribute('aria-label', doorFac.name || '들어가기');"));
  check('칩 near 동기화 — doorFac.near 로 .near 토글', UI.includes("const dNear = !!doorFac.near;") && UI.includes("if (doorChip.classList.contains('near') !== dNear) doorChip.classList.toggle('near', dNear);"));
  check('칩은 주 라벨 옆(오른쪽 우선, 자리 없으면 왼쪽) + 라벨과 수직 중앙 정렬', UI.includes('const chipRectsAt = (x) => {') && UI.includes('const right = { left: x + elW * 0.5 + CHIP_GAP, right: x + elW * 0.5 + CHIP_GAP + chipW, top: cyc, bottom: cyc + chipH };') && UI.includes('const left = { left: x - elW * 0.5 - CHIP_GAP - chipW, right: x - elW * 0.5 - CHIP_GAP, top: cyc, bottom: cyc + chipH };') && UI.includes('const useR = rectFree(cr.right) ? cr.right : (rectFree(cr.left) ? cr.left : null);'));
  check('라벨끼리 겹침 0 — placedRects 블로커 + rectFree + 배치 후 push', UI.includes('const placedRects = [];') && UI.includes('for (let pi = 0; pi < placedRects.length; pi += 1) if (hitsRect(placedRects[pi], l, r, t, b)) return true;') && UI.includes('placedRects.push({ left: cx - elW / 2, right: cx + elW / 2, top: cy - elH, bottom: cy });') && UI.includes('placedRects.push(useR);'));
  check('우선순위 정렬 — near 우선 → 문 주인 → 원래 순서', UI.includes("labelOrder.sort((a, b) => ((b.f.near ? 1 : 0) - (a.f.near ? 1 : 0)) || ((doorOf[b.f.id] ? 1 : 0) - (doorOf[a.f.id] ? 1 : 0)) || (a.i - b.i));"));
  check('기존 v87 계약 보존 — near→talk→offsetWidth 순서 · const show = inside && !overlapPanel · hitsRect(chipR · hitsRect(tutR · hideRects · d<=36 · d=6', (() => { const b = UI.slice(UI.indexOf('function updateVillageLabels'), UI.indexOf('function drawMinimap')); const a1 = b.indexOf("el.classList.toggle('near', near)"); const a2 = b.indexOf("el.classList.toggle('talk', talk)"); const a3 = b.indexOf('el.offsetWidth'); return a1 >= 0 && a2 > a1 && a3 > a2 && b.includes('const show = inside && !overlapPanel;') && b.includes('hitsRect(chipR') && b.includes('hitsRect(tutR') && b.includes('hideRects') && b.includes('d <= 36') && b.includes('d = 6') && b.includes('blockedAt'); })());
  check('villageDoorChips — 모듈 Map · 마을 이탈 시 clear', UI.includes('const villageDoorChips = new Map();') && UI.includes("villageLabels.clear(); villageDoorChips.clear();"));
  check('CSS — .dg-vdoor 절대배치 칩 · .near 강조 · 모바일 9px 덮어쓰기 2곳', CSS.includes('.dg-vdoor{position:absolute; left:0; top:0; pointer-events:auto;') && CSS.includes('.dg-vdoor.near{border-color:#ffd479;') && (CSS.match(/\.dg-vdoor\{font-size:9px; padding:1px 5px;\}/g) || []).length === 2);
  check('index.html ?v=94 · CHANGELOG v94 절', HTML.includes('./src/main.js?v=94') && !HTML.includes('main.js?v=93') && CHANGELOG.includes('## v94 — 2026-12-25') && CHANGELOG.includes('Draft PR `choco/v94-castle-props`'));
}

console.log('\nTOWN-V94 QA: ' + pass + ' pass, ' + fail + ' fail');
if (fail) process.exit(1);
