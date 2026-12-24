// test_fitting_fix_v89.js — 《다크 솔트》 ?v=89 3D 피팅 보정 계약 테스트 (방패·기본 복장·보스 프레이밍)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_fitting_fix_v89.js
//
//  · 방패(v83): 6종 전부 빌드 · 부착 본 DEF-forearmL · 깊이(모델 Y) ≤ 0.13m(기존 ~0.42m 돔 → 눕힘) ·
//      전완 중심 정렬 · 180° 반전 방향 보존(타워실드 윗변 넓음 > 아랫변) · 부착 행렬 안정(NaN 0)
//  · 기본 복장(v89 novice_outfit_v89): 하네스 블록 3직업 등록 · 튜닉(DEF-spine003) + 벨트/주머니(DEF-hips) ·
//      몸통 실측 범위 안 · NaN 0 · 삼각형 예산 · body 재질 톤 보정(금속도↓ 거칠기↑ 아마 맵) 멱등
//  · 보스방 프레이밍(dungeon3d.js): BOSS_FOCUS_V89 상수·bossCamFocus 분기·거리/시선/피치 적용, 야외/실내 기본값 불변
//  · 격리: 금지 파일(index.html·CHANGELOG.md·styles/dungeon.css·dungeon_ui.js·darkchoco_v49_bridge.js) 미변경 확인은 git diff 로 별도
import { createRequire, register } from 'node:module';
import { readFileSync } from 'node:fs';
import { createGeomKit } from '../src/dungeon/ual_pbr_geometry_v48.js';
import { registerGearVarietyV83, V83_BLOCK, SHIELD_FIT_V91 } from '../src/dungeon/gear_variety_v83.js';
import {
  registerNoviceOutfitV89, buildNoviceHarnessV89, tuneNoviceBodyMaterialV89,
  NOVICE_V89_BLOCK, NOVICE_OUTFIT_V89_SOURCE, NOVICE_OUTFIT_V89_VERSION, NOVICE_V89_OVERLAP_CONTRACT, noviceMatsV89,
} from '../src/dungeon/novice_outfit_v89.js';

let pass = 0, fail = 0;
const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
function check(name, cond, extra) { if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name + (extra ? ' :: ' + JSON.stringify(extra) : '')); } }
const near = (a, b, eps) => Math.abs(a - b) <= eps;

const G = createGeomKit(THREE);
const ARML = Object.freeze({ e: [0.4663, 1.4408, -0.0701], w: [0.7389, 1.4408, -0.0654], hand: [0.843, 1.4397, -0.0692] });
const kitBase = { mats: {} };
const registry = {};
registerGearVarietyV83({ THREE, G, kit: kitBase, registry });
registerNoviceOutfitV89({ THREE, G, kit: kitBase, registry });

function buildBlock(cls, slot, id) {
  const entry = registry[cls] && registry[cls][slot] && registry[cls][slot][id];
  if (!entry) throw new Error('no entry ' + cls + '/' + slot + '/' + id);
  return entry.build({ THREE, G, kit: kitBase, anchors: { armL: ARML }, cls, meta: {} });
}
function bbox(parts) {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; let meshes = 0, tris = 0, nan = 0;
  for (const p of parts) p.group.traverse((n) => {
    if (!n.isMesh) return; meshes += 1;
    const pa = n.geometry.attributes.position;
    const ix = n.geometry.index;
    tris += Math.round((ix ? ix.count : pa.count) / 3);
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) { nan += 1; continue; }
      if (x < min[0]) min[0] = x; if (y < min[1]) min[1] = y; if (z < min[2]) min[2] = z;
      if (x > max[0]) max[0] = x; if (y > max[1]) max[1] = y; if (z > max[2]) max[2] = z;
    }
  });
  return { min, max, meshes, tris, nan };
}
/* 방패 기하의 “깊이” = 방패 법선 방향(전완 축 둘레 roll 38° 반영) 두께 + 볼록 — 2D bbox Y 가 아니라 법선 투영.
 *  법선(모델) = rollArm X축 회전 0.663 라디안 적용 후 (0, cos, sin). */
function shieldPlaneStats(parts) {
  // ?v=91 물리 정합 배치 기준: 법선 n = normalize(u − tiltK·ax) · roll = SHIELD_FIT_V91.rollRad
  const roll = SHIELD_FIT_V91.rollRad, kk = SHIELD_FIT_V91.tiltK;
  const nl = Math.hypot(kk, 1);
  const nx = -kk / nl, ny = Math.cos(roll) / nl, nz = Math.sin(roll) / nl;
  const fcX = (ARML.e[0] + ARML.w[0]) / 2, fcY = (ARML.e[1] + ARML.w[1]) / 2, fcZ = (ARML.e[2] + ARML.w[2]) / 2;
  const ref = fcX * nx + fcY * ny + fcZ * nz;   // 전완 중심선 → 법선 방향 기준값
  const ds = []; let nan = 0; const pts = [];
  for (const p of parts) p.group.traverse((n) => {
    if (!n.isMesh) return; const pa = n.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) { nan += 1; continue; }
      ds.push(x * nx + y * ny + z * nz - ref); pts.push([x, y, z]);
    }
  });
  ds.sort((a, b) => a - b);
  const q = (f) => ds[Math.min(ds.length - 1, Math.floor(f * ds.length))];
  return { depth: q(1) - q(0), p05: q(0.05), p50: q(0.5), p95: q(0.95), board: q(0.95) - q(0.05), nan, pts };
}
const round3 = (v) => +v.toFixed(4);

/* ── 1. 방패 6종 ─────────────────────────────────────────────────────────── */
const shieldIds = ['round_wooden', 'iron_rim_buckler', 'infantry_tower', 'sanctuary_kite', 'spiked_rune', 'immortal_aegis'];
const mids = { round_wooden: 0.05, iron_rim_buckler: 0.0272, infantry_tower: 0.094, sanctuary_kite: 0.0736, spiked_rune: 0.0756, immortal_aegis: 0.0828 };
const dims = { round_wooden: [0.62, 0.62], iron_rim_buckler: [0.34, 0.34], infantry_tower: [0.58, 1.18], sanctuary_kite: [0.56, 0.92], spiked_rune: [0.66, 0.78], immortal_aegis: [0.72, 1.02] };
const fcX = (ARML.e[0] + ARML.w[0]) / 2;
for (const id of shieldIds) {
  const parts = buildBlock('warrior', 'offhandL', V83_BLOCK.shield[id]);
  check('방패 ' + id + ': 단일 파츠 · 부착 본 DEF-forearmL', parts.length === 1 && parts[0].bone === 'DEF-forearmL', { bone: parts[0] && parts[0].bone });
  const b = bbox(parts);
  const pl = shieldPlaneStats(parts);
  const w = dims[id][0], h = dims[id][1];
  check('방패 ' + id + ': NaN 0 · 메시/삼각형 > 0', b.nan === 0 && pl.nan === 0 && b.meshes > 0 && b.tris > 100, { nan: b.nan, meshes: b.meshes, tris: b.tris });
  // 깊이(법선 방향) — 방판 두께+볼록(p05~p95) ≤ 0.12m · 장식(보스·엠블럼) 포함 전체 ≤ 0.26m
  //  (기존 c*10 돔은 방판만 0.25~0.42m → 방패 몸통이 팔 앞으로 떠 보였다)
  check('방패 ' + id + ': 방판 깊이(p05~p95) ≤ 0.12m · 전체 ≤ 0.26m (부유 방지)', pl.board <= 0.12 && pl.depth <= 0.26 && pl.board > 0.02, { board: round3(pl.board), depth: round3(pl.depth) });
  // 높이(모델 X)는 h 근사(커브·테두리 포함) — 0.9h ~ 1.3h
  const heightX = b.max[0] - b.min[0];
  check('방패 ' + id + ': 세로 높이 ≈ heightM', heightX >= h * 0.9 && heightX <= h * 1.3, { heightX: round3(heightX), h });
  // 전완 중심 정렬 — 방패 세로 중심(x)이 전완 중점과 ±0.14m(커브·튜브 여유) 이내
  const cx = (b.min[0] + b.max[0]) / 2;
  check('방패 ' + id + ': 전완 중점 정렬', Math.abs(cx - fcX) <= 0.14, { cx: round3(cx), fcX: round3(fcX) });
  // 전완 표면 밀착 — 뒤판(p05)이 전완 반지름 0.06m 바깥 0.06~0.11m(간격 0~5cm). 손잡이 튜브(p0)만 팔에 살짝 파고든다.
  check('방패 ' + id + ': 전완 표면에 밀착(뒤판 거리 0.06~0.11m)', pl.p05 >= 0.06 && pl.p05 <= 0.11, { p05: round3(pl.p05), p50: round3(pl.p50) });
  check('방패 ' + id + ': 그룹 이름 이식', parts[0].group.name === 'V83_shield_' + id, { name: parts[0].group.name });
}

/* 180° 반전 방향 보존 — 타워실드는 Idle 에서 윗변(넓은 쪽)이 위로 가야 한다(모델 -X 쪽 = 위).
 *  부착 행렬의 up 축(모델 -X) 방향으로 가장 높은 16% 띠의 폭(Z) > 가장 낮은 16% 띠의 폭. */
{
  // 180° 반전 방향 보존 — 카이트 실드는 Idle 에서 윗변(넓은 쪽)이 위로 가야 한다(모델 -X 쪽 = 위).
  const parts = buildBlock('warrior', 'offhandL', V83_BLOCK.shield.sanctuary_kite);
  const pl = shieldPlaneStats(parts);
  const pts = pl.pts;
  const xs = pts.map((p) => p[0]); const mn = Math.min(...xs), mx = Math.max(...xs), span = mx - mn;
  const tt = pts.map((p) => (mx - p[0]) / span); // 작을수록 모델 +X(아래) · 1에 가까울수록 모델 -X(위)
  const rollV = SHIELD_FIT_V91.rollRad;
  const bandW = (lo, hi) => { let a = 1e9, b = -1e9, n = 0; for (let i = 0; i < pts.length; i++) { if (tt[i] < lo || tt[i] > hi) continue; const w = -pts[i][1] * Math.sin(rollV) + pts[i][2] * Math.cos(rollV); if (w < a) a = w; if (w > b) b = w; n++; } return { n, w: b - a }; };
  const top = bandW(0.84, 1.0), bot = bandW(0, 0.16);
  check('방패 방향(180° 보존): 카이트 실드 윗변(모델 -X)이 아랫변보다 넓다', top.n > 0 && bot.n > 0 && top.w > bot.w * 1.3, { top: round3(top.w), bot: round3(bot.w) });
  const b = bbox(parts);
  check('방패 부착 위치: 기존 x=0.585 고정에서 전완 중점(≈0.603)+midY 로 이동', (b.min[0] + b.max[0]) / 2 > 0.56, { cx: round3((b.min[0] + b.max[0]) / 2) });
}

/* ── 2. 기본 복장(v89) ─────────────────────────────────────────────────── */
check('novice 모듈 상수', NOVICE_OUTFIT_V89_SOURCE === 'novice_outfit_v89' && NOVICE_V89_BLOCK.harness === 'v89_novice_harness' && NOVICE_OUTFIT_V89_VERSION === '1.0.0');
for (const cls of ['warrior', 'archer', 'mage']) {
  const e = registry[cls] && registry[cls].belt && registry[cls].belt[NOVICE_V89_BLOCK.harness];
  check('기본 복장 등록: ' + cls + '/belt/' + NOVICE_V89_BLOCK.harness, !!(e && e.v89 && typeof e.build === 'function'));
}
{
  const parts = buildNoviceHarnessV89({ THREE, G, kit: kitBase, anchors: {} });
  check('기본 복장 파츠 2개: 튜닉(DEF-spine003) + 벨트/주머니(DEF-hips)',
    parts.length === 2 && parts[0].bone === 'DEF-spine003' && parts[1].bone === 'DEF-hips' && parts[0].group.name === 'V89_novice_tunic_harness' && parts[1].group.name === 'V89_novice_belt',
    parts.map((p) => [p.bone, p.group && p.group.name]));
  const bt = bbox([parts[0]]), bb = bbox([parts[1]]);
  check('튜닉: 몸통 안(±0.25 X · 0.86~1.58 Y · ±0.22 Z) · NaN 0 · 삼각형 ≥ 1000',
    bt.nan === 0 && bt.min[0] >= -0.26 && bt.max[0] <= 0.26 && bt.min[1] >= 0.86 && bt.max[1] <= 1.58 && bt.min[2] >= -0.23 && bt.max[2] <= 0.23 && bt.tris >= 1000 && bt.tris <= 20000,
    { min: bt.min.map(round3), max: bt.max.map(round3), tris: bt.tris, meshes: bt.meshes });
  check('벨트/주머니: 허리띠 높이(0.92~1.13) · NaN 0 · 삼각형 500~8000',
    bb.nan === 0 && bb.min[1] >= 0.92 && bb.max[1] <= 1.13 && bb.tris >= 500 && bb.tris <= 8000,
    { min: bb.min.map(round3), max: bb.max.map(round3), tris: bb.tris, meshes: bb.meshes });
  check('튜닉 메시 > 5 (튜닉·밑단·깃·플래킷·주름)', bt.meshes >= 6, { meshes: bt.meshes });
  check('벨트 파츠 메시 > 10 (밴드·버클·꼬리·주머니)', bb.meshes >= 10, { meshes: bb.meshes });
  // 재질: 아마·가죽·놋쇠 대비 — 금속은 놋쇠뿐(r>0.4), 아마는 비금속(r≥0.9)
  const mats = noviceMatsV89(THREE, kitBase);
  check('기본 복장 재질 대비: 아마(비금속·거칠기≥0.9) · 가죽(금속≤0.05) · 놋쇠(금속≥0.8)',
    mats.linen.metalness === 0 && mats.linen.roughness >= 0.9 && mats.leather.metalness <= 0.05 && mats.brass.metalness >= 0.8 && mats.linen.side === THREE.DoubleSide,
    { linen: [mats.linen.metalness, mats.linen.roughness], leather: [mats.leather.metalness, mats.leather.roughness], brass: [mats.brass.metalness, mats.brass.roughness] });
  check('재질 캐시 공유(재호출 동일 인스턴스)', noviceMatsV89(THREE, kitBase).linen === mats.linen);
  // 알려진 중첩 계약 — chest traveler_cloth 와 상반신 튜닉이 겹침을 명시(정리는 후속 PR) · 모듈은 belt 슬롯만 소유
  check('기본 복장 중첩 계약: traveler_cloth 와 중첩 명시 · belt 슬롯만 소유 · 실측 mesh/tris 일치',
    NOVICE_V89_OVERLAP_CONTRACT.overlapsWith === 'chest:traveler_cloth' && NOVICE_V89_OVERLAP_CONTRACT.ownedSlot === 'belt'
    && NOVICE_V89_OVERLAP_CONTRACT.touchingSlots.length === 1 && NOVICE_V89_OVERLAP_CONTRACT.touchingSlots[0] === 'belt'
    && NOVICE_V89_OVERLAP_CONTRACT.tunicMeshes === bt.meshes && NOVICE_V89_OVERLAP_CONTRACT.tunicTris === bt.tris
    && NOVICE_V89_OVERLAP_CONTRACT.beltMeshes === bb.meshes && NOVICE_V89_OVERLAP_CONTRACT.beltTris === bb.tris,
    { c: NOVICE_V89_OVERLAP_CONTRACT, bt: [bt.meshes, bt.tris], bb: [bb.meshes, bb.tris] });
}
/* body 재질 톤 보정 */
{
  const kit = { mats: { body: new THREE.MeshStandardMaterial({ color: 0x4a4e56, roughness: 0.72, metalness: 0.55 }), clothLinen: { map: { isTexture: true, name: 'linen' } }, clothDark: { map: { name: 'dark' } } } };
  const kit2 = { mats: { body: new THREE.MeshStandardMaterial({ color: 0x4a4e56, roughness: 0.72, metalness: 0.55 }), clothLinen: { map: { isTexture: true, name: 'linen' } } } };
  const r1 = tuneNoviceBodyMaterialV89(kit);
  const b = kit.mats.body;
  check('body 재질 톤: chainmail 금속 0.55 → 아마 비금속(금속≤0.05 · 거칠기≥0.92) · 아마 맵',
    r1 && r1.tuned && b.metalness <= 0.05 && b.roughness >= 0.92 && b.map === kit.mats.clothLinen.map && b.color.getHex() !== 0x4a4e56,
    { metalness: b.metalness, roughness: b.roughness, hex: b.color.getHex().toString(16) });
  const r1b = tuneNoviceBodyMaterialV89(kit);
  check('body 재질 톤: 멱등(재호출 동일 · 재설정 없음)', r1b === r1);
  check('body 재질 톤: body 없으면 null(fail-safe)', tuneNoviceBodyMaterialV89({ mats: {} }) === null && tuneNoviceBodyMaterialV89(null) === null);
  check('body 재질 톤: clothLinen 맵 없으면 clothDark/기존 맵 유지', tuneNoviceBodyMaterialV89(kit2) && kit2.mats.body.roughness >= 0.92);
}

/* ── 3. 보스방 프레이밍(dungeon3d.js) ───────────────────────────────────── */
{
  const src = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
  check('dungeon3d: BOSS_FOCUS_V89 상수(피치 24° · 거리 28.5m · 시선 4.2m · 26%)',
    /const BOSS_FOCUS_V89 = Object\.freeze\(\{ basePitchDeg: 24, dist: 28\.5, lookY: 4\.2, bias: 0\.26 \}\)/.test(src));
  check('dungeon3d: 보스방 카메라 여유 12m(다른 층 6m) — 벽 클램프가 피치를 깨지 않게', /const camMargin = cfg2\.isBoss \? 12 : 6;/.test(src));
  check('dungeon3d: 보스 생존 중에만 bossCamFocus = (cfg.isBoss && boss && boss.alive)', /const BOSS_FOCUS = !!\(cfg && cfg\.isBoss && boss && boss\.alive\);\s*\n\s*bossCamFocus = BOSS_FOCUS;/.test(src));
  check('dungeon3d: camPitchLimits 실내 기본 30° 유지 · 보스방만 25°', /outdoor \? 18 : \(bossCamFocus \? BOSS_FOCUS_V89\.basePitchDeg : 30\)/.test(src));
  check('dungeon3d: 보스 거리 분기(생존 28.5m / 사망 후 23.0m · 던전/필드 23.0m · 마을 21.5m)', /cfg\.isBoss \? \(BOSS_FOCUS \? BOSS_FOCUS_V89\.dist : 23\.0\) : cfg\.isVillage \? 21\.5 : 23\.0/.test(src));
  check('dungeon3d: 시선 고도 분기(보스 4.2m / 실내 2.5m)', /BOSS_FOCUS \? BOSS_FOCUS_V89\.lookY : 2\.5/.test(src));
  check('dungeon3d: 시선을 보스 쪽으로 bias 만큼 당김', /const bossBiasX = BOSS_FOCUS \? \(boss\.x - playerObj\.x\) \* BOSS_FOCUS_V89\.bias : 0;/.test(src) && /const bossBiasZ = BOSS_FOCUS \? \(boss\.z - playerObj\.z\) \* BOSS_FOCUS_V89\.bias : 0;/.test(src));
  // 프레이밍 수치 검증 — 같은 카메라 식(원근 투영)으로 1440×900 에서 보스 머리·플레이어 발이 화면 안에 오는지 계산
  const WS = 1.5, YAW = Math.atan2(0.68, 1);
  const D2R = Math.PI / 180;
  function proj(pitchDeg, dist, bias, lookY, bossZ = -7.5, playerZ = 11.8) {
    const p = pitchDeg * D2R;
    const lx = bias * (0 - 0), lz = playerZ - 0.9 + bias * (bossZ - playerZ);
    const L = [lx * WS, lookY, lz * WS - 0.8];
    const C = [L[0] + dist * Math.cos(p) * Math.sin(YAW), L[1] + dist * Math.sin(p), L[2] + dist * Math.cos(p) * Math.cos(YAW)];
    const f = [-Math.cos(p) * Math.sin(YAW), -Math.sin(p), -Math.cos(p) * Math.cos(YAW)];
    const rl = Math.hypot(f[2], f[0]); const r = [-f[2] / rl, 0, f[0] / rl];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const ndc = (P) => { const rel = [P[0] - C[0], P[1] - C[1], P[2] - C[2]]; const d = rel[0] * f[0] + rel[1] * f[1] + rel[2] * f[2]; const up = rel[0] * u[0] + rel[1] * u[1] + rel[2] * u[2]; return (up / d) / Math.tan(22 * D2R); }; // v91: 실내 FOV 44°(반각 22°)
    return { bossTop: ndc([0, 7.125, bossZ * WS]), pHead: ndc([0, 2.82, playerZ * WS]), pFeet: ndc([0, 0, playerZ * WS]) };
  }
  const before = proj(30, 22.5, 0, 2.5);
  const after = proj(24, 28.5, 0.26, 4.2);
  check('프레이밍 BEFORE 재현: 보스 머리 상단 NDC ≥ 0.9(잘림)', before.bossTop >= 0.88, before);
  check('프레이밍 AFTER: 보스 머리 상단 NDC ≤ 0.78(상단 HUD·명패 아래)', after.bossTop <= 0.78, after);
  check('프레이밍 AFTER: 플레이어 머리·발이 화면 안(NDC -0.95 ~ 0.5)', after.pHead > -0.85 && after.pHead < 0.3 && after.pFeet > -0.98, after);
}

/* ── 4. 초코 여신 — 고정 월드 정면(34°) + 빌보드 홀더 분리 (DOT HOLD 해소) ──
 *  · 이전(?v=89): holder 요와 셀 k=3(34°)을 둘 다 고정 → 50° FrontSide 곡면이라 124°/214°/304° 시점에서
 *    뒤통수를 보여 절단(Raycaster hit 0 = 여신이 사라짐).
 *  · 수정(?v=89b): 월드 정면은 GODDESS_FIXED_DEG(34°)로 고정하되 ① 홀더(빌보드)는 항상 카메라를 향해 회전,
 *    ② 방향 셀 k 는 고정 월드 정면 기준 상대 카메라 방위각(camAz − 34°)으로만 계산한다. DoubleSide 금지. */
{
  const npcSrc = readFileSync(new URL('../src/dungeon/town_npcs_v4.js', import.meta.url), 'utf8');
  check('여신: GODDESS_FIXED_DEG = 34.0 · 상대 방위(camAz − GODDESS_FIXED_DEG)로 셀 k 계산',
    /const GODDESS_FIXED_DEG = 34\.0;/.test(npcSrc)
    && /const relDeg = \(\(\(camAz - GODDESS_FIXED_DEG\) % 360\) \+ 360\) % 360;/.test(npcSrc)
    && /const k = \(\(Math\.round\(relDeg \/ ATLAS_STEP\) % 36\) \+ 36\) % 36;/.test(npcSrc));
  check('여신: 홀더는 카메라 방위각(atan2(camera−goddess)) 빌보드 · 셀과 분리 · 부유 유지',
    /Math\.atan2\(camera\.position\.x - _atlasWorld\.x, camera\.position\.z - _atlasWorld\.z\)/.test(npcSrc)
    && /atlasHolder\.rotation\.y = \(camAz \* Math\.PI \/ 180\) - rootYaw;/.test(npcSrc)
    && /const float = 0\.035/.test(npcSrc));
  check('여신: 고정 deg=34 대입 제거 · 곡면은 FrontSide 유지(DoubleSide 금지)',
    !/atlas\.deg = GODDESS_FIXED_DEG/.test(npcSrc)
    && /name: 'choco_atlas_arc'[^\n]*side: THREE\.FrontSide/.test(npcSrc)
    && !/choco_atlas_arc[^\n]*DoubleSide/.test(npcSrc));

  // 실동작 검증 — town_npcs_v4.js 를 Node ESM 어댑터(three → r147 vendor)로 불러 4방위 Raycaster·셀·UV·빌보드를 확인
  const prevDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      if (tag !== 'canvas') return { style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {} };
      return { width: 128, height: 128, getContext() { return makeCanvasCtxStub(); } };
    },
    createElementNS(ns, tag) { return { tagName: tag, style: {}, addEventListener() {}, removeEventListener() {}, setAttribute() {}, width: 0, height: 0 }; },
  };
  function makeCanvasCtxStub() {
    const grad = { addColorStop() {} };
    return new Proxy({}, {
      get(t, p) {
        if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => grad;
        if (p === 'createImageData' || p === 'getImageData') return () => ({ data: new Uint8ClampedArray(4) });
        return () => undefined;
      },
      set() { return true; },
    });
  }
  let g = null;
  try {
    register(new URL('./three_node_loader_v89.mjs', import.meta.url).href, import.meta.url);
    const { createChocoGoddess } = await import('../src/dungeon/town_npcs_v4.js');
    g = createChocoGoddess();
    const root = g.group;
    root.position.set(0, 0.43, 0);
    root.rotation.y = 0.42;                // dungeon3d.js 실제 마을 배치
    root.updateMatrixWorld(true);
    // 아틀라스 로드 완료 상태 주입(TextureLoader 는 브라우저 비동기 — Node 테스트에서는 로드된 텍스처로 대체)
    const fakeTex = new THREE.Texture();
    fakeTex.repeat.set(1 / 6, 1 / 6);
    fakeTex.offset.set(0, 1 - 1 / 6);      // k=0 셀 (좌상단)
    g.atlas.tex = fakeTex; g.atlas.loaded = true;
    const holder = root.getObjectByName('Choco_Atlas_Holder');
    const atlasMesh = new THREE.Mesh(g.atlas.geo, g.atlas.mat);
    atlasMesh.name = 'Choco_Atlas_Arc'; atlasMesh.frustumCulled = false;
    holder.add(atlasMesh); g.atlas.mesh = atlasMesh;
    check('여신: 아틀라스 재질 FrontSide · 메시/홀더 연결', g.atlas.mat.side === THREE.FrontSide && holder != null);

    const D2R = Math.PI / 180;
    const R = 8, CAM_Y = 2.2;
    function shoot(rootPos, azDeg) {
      const rad = azDeg * D2R;
      const cam = new THREE.PerspectiveCamera(50, 1.6, 0.1, 100);
      cam.position.set(rootPos.x + Math.sin(rad) * R, CAM_Y, rootPos.z + Math.cos(rad) * R);
      const target = new THREE.Vector3(rootPos.x, rootPos.y + 0.97, rootPos.z);
      cam.lookAt(target); cam.updateMatrixWorld(true);
      g.update(1, 1 / 60, cam);
      root.updateMatrixWorld(true);
      const dir = target.clone().sub(cam.position).normalize();
      const hits = new THREE.Raycaster(cam.position.clone(), dir).intersectObject(atlasMesh, false);
      const fwd = new THREE.Vector3(0, 0, 1).transformDirection(holder.matrixWorld);
      const holderAz = ((Math.atan2(fwd.x, fwd.z) * 180 / Math.PI) + 360) % 360;
      return { hits: hits.length, holderAz };
    }
    const expected = [[34, 0], [124, 9], [214, 18], [304, 27]];   // [카메라 방위, 기대 셀 k] — 0/90/180/270° 상대
    for (const [azDeg, expK] of expected) {
      const r = shoot(root.position, azDeg);
      const expRel = (azDeg - 34 + 360) % 360;
      const expCol = expK % 6, expRow = Math.floor(expK / 6);
      check(`여신 4방위 ${azDeg}°: Raycaster hit > 0 (여신이 보임)`, r.hits > 0, { hits: r.hits, k: g.atlas.k });
      check(`여신 4방위 ${azDeg}°: 월드 정면 34° 기준 상대 셀 k=${expK} 선택`, g.atlas.k === expK && near(g.atlas.deg, expRel, 1e-6) && near(g.atlas.relDeg, expRel, 1e-6),
        { k: g.atlas.k, deg: g.atlas.deg, expK, expRel });
      check(`여신 4방위 ${azDeg}°: 셀 UV offset = (${expCol}/6, 1-${expRow + 1}/6)`,
        near(fakeTex.offset.x, expCol / 6, 1e-9) && near(fakeTex.offset.y, 1 - (expRow + 1) / 6, 1e-9), { x: fakeTex.offset.x, y: fakeTex.offset.y });
      check(`여신 4방위 ${azDeg}°: 홀더 빌보드가 카메라 방위(±1°)를 향함`, Math.abs(((r.holderAz - azDeg + 540) % 360) - 180) < 1, { holderAz: +r.holderAz.toFixed(2), azDeg });
    }
    // 셀 경계·랩어라운드 — 정면 기준 상대 방위만으로 k 가 정해진다
    shoot(root.position, 40);   // rel 6° → k=1
    check('여신: 상대 6°(카메라 40°) → 셀 k=1', g.atlas.k === 1, { k: g.atlas.k, deg: g.atlas.deg });
    shoot(root.position, 20);   // rel 346° → k=35 (랩어라운드)
    check('여신: 상대 346°(카메라 20°) → 셀 k=35 (랩어라운드)', g.atlas.k === 35, { k: g.atlas.k, deg: g.atlas.deg });
    // 36방향 전수 스윕 — 카메라를 10°씩 한 바퀴 돌려도 매번 보이고(절단 0) 셀이 상대 방위를 따라 순환
    let sweepHits = 0, sweepCells = true;
    for (let i = 0; i < 36; i++) {
      const az = (34 + i * 10) % 360;
      const s = shoot(root.position, az);
      if (s.hits > 0) sweepHits += 1;
      if (g.atlas.k !== i) sweepCells = false;
    }
    check('여신: 36방향 전수 스윕 Raycaster hit > 0 (36/36)', sweepHits === 36, { sweepHits });
    check('여신: 36방향 전수 스윕 셀 k = 상대 방위/10 (0..35 순환)', sweepCells);
    // 루트 회전·위치가 달라도 같은 월드 카메라 방위면 같은 셀 · 여전히 보인다(월드 정면 고정 + 루트 요 보정)
    root.position.set(4, 0.43, -3);
    root.rotation.y = 0.85;
    root.updateMatrixWorld(true);
    const rr = shoot(root.position, 124);
    check('여신: 루트를 회전·이동해도 월드 카메라 124° → 셀 k=9 · Raycaster hit > 0 · 빌보드 유지',
      g.atlas.k === 9 && rr.hits > 0 && Math.abs(((rr.holderAz - 124 + 540) % 360) - 180) < 1,
      { k: g.atlas.k, hits: rr.hits, holderAz: +rr.holderAz.toFixed(2) });
  } finally {
    try { if (g) g.dispose(); } catch (e) { /* noop */ }
    globalThis.document = prevDoc;
  }
}

console.log(fail ? 'FAIL ' + fail + ' / PASS ' + pass : 'TOTAL ' + pass + '/' + (pass + fail) + ' PASS');
if (fail) process.exit(1);
