// bag_hero_gear_3d.js — 《다크 솔트》 가방 3D 영웅 '실제 장착 외형' 오버레이
//
// 왜 필요한가
//  · PR #222 의 equip_viewer_3d(hero3d_v43.setEquip) 는 무기 종류(검/대검/활/지팡이/단검)와
//    등급(rare/legendary)만 반영하고, 일반 등급 장비·투구·장갑·반지·부츠·해제(빈손/민머리)는
//    외형 변화가 사실상 없었다.
//  · 이 모듈은 기존 뷰어/영웅 파일을 건드리지 않고(신규 모듈), 왼쪽 3D 영웅의 실제 리그 노드
//    (R_SwordSocket · L_ShieldSocket · HelmetSocket · Chest · L/R_Hand · L/R_Foot)에
//    장착 장비별 3D 파츠를 등급 색·재질·발광으로 즉시 교체·제거한다.
//  · 무기(검·대검·도끼·쌍단검·활·지팡이) / 방패(직업 자동 · 등급 연동) / 투구(캡·뿔·왕관·후드·바이저)
//    / 갑옷(흉갑 셸) / 장갑(건틀릿) / 부츠 / 반지 — 장착하면 나타나고, 해제하면 사라진다(빈손·민머리).
//
// 사용: const overlay = createBagHeroGearOverlay(viewer); overlay.sync({ cls, gender, gear });
//       (viewer.applyBagLoadout(...) 직후 매 렌더 동기화 때 호출 · 같은 장비면 즉시 반환)
//       overlay.dispose() — 붙인 파츠·지오메트리/재질 해제.

import * as THREE from 'three';
import {
  BAG_HERO_GEAR_SLOTS, gradeTier, normalizeGrade, normalizeBagGear, bagGearSignature,
  weaponKindOf, helmetKindOf, armorKindOf, shieldStyleOf, GEAR_GRADE_STYLE,
} from './bag_hero_gear_presets.js';

export const BAG_HERO_GEAR_3D_SOURCE = 'bag_hero_gear_3d';
export const BAG_HERO_GEAR_3D_VERSION = '1.0.0';

const CLASS_ALIAS = Object.freeze({ warrior: 'warrior', knight: 'warrior', ranger: 'archer', archer: 'archer', mage: 'mage', wizard: 'mage', rogue: 'assassin', assassin: 'assassin' });

export function baseClassOf(cls, hero) {
  const b = hero && hero.inst && hero.inst.baseCls;
  if (b && CLASS_ALIAS[b]) return CLASS_ALIAS[b];
  return CLASS_ALIAS[String(cls || '').trim().toLowerCase()] || 'warrior';
}

/* ── 리그 로컬 좌표 기준 (hero3d_v43 실측) ────────────────────────────────
 *  R_SwordSocket : 손잡이 중심 = 원점, 칼날 = -Y (검/대검/도끼/단검/지팡이 공통 프레임)
 *  L_ShieldSocket: XY 평면 · 정면 +Z · 위 +Y (활은 좌우 ±Y · 배 +Z)
 *  HelmetSocket  : 머리 정수리 소켓(원점 = 세계 y≈1.79) → 돔 중심 y≈0.0
 *  Chest         : 흉갑 y 범위 로컬 -0.205 ~ +0.352
 *  L/R_Hand      : 손목 원점, 손끝 -Y, 손등 +X
 *  L/R_Foot      : 발목 원점, 발바닥 y=-0.115, 발끝 +Z
 * ─────────────────────────────────────────────────────────────────────── */

function gl2(geo, fn) { if (fn) fn(geo); return geo; }

export function createBagHeroGearOverlay(viewer) {
  let rig = null;
  let curSig = '';
  let disposed = false;
  let owned = [];      // [{ group, parent }]
  let hiddenCount = 0;
  let entries = [];
  let matBag = [];

  function styleOf(grade, lv) {
    const st = GEAR_GRADE_STYLE[normalizeGrade(grade)] || GEAR_GRADE_STYLE.common;
    const lvl = Math.max(0, Math.min(10, Number(lv) || 0));
    const glowK = 1 + lvl * 0.08;
    const push = (m) => { matBag.push(m); return m; };
    const metal = push(new THREE.MeshStandardMaterial({ color: st.metal, metalness: 0.84, roughness: 0.30, emissive: st.emissive, emissiveIntensity: st.emissiveIntensity * glowK }));
    const accent = push(new THREE.MeshStandardMaterial({ color: st.accent, metalness: 0.72, roughness: 0.38, emissive: st.emissive, emissiveIntensity: st.emissiveIntensity * 0.55 * glowK }));
    const leather = push(new THREE.MeshStandardMaterial({ color: st.leather, metalness: 0.08, roughness: 0.86, emissive: st.emissive, emissiveIntensity: st.emissiveIntensity * 0.12 }));
    const edge = push(new THREE.MeshStandardMaterial({ color: st.gem, metalness: 0.35, roughness: 0.32, emissive: st.emissive, emissiveIntensity: Math.max(0.22, st.emissiveIntensity * 1.25) * glowK }));
    const gem = push(new THREE.MeshStandardMaterial({ color: st.gem, metalness: 0.2, roughness: 0.18, emissive: st.emissive, emissiveIntensity: (st.emissiveIntensity + 0.55) * glowK }));
    return { metal, accent, leather, edge, gem, glow: st.glow, emissiveIntensity: st.emissiveIntensity };
  }

  function mesh(group, geo, mat, name, pos, rot, scl) {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    if (scl) m.scale.set(scl[0], scl[1], scl[2]);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    return m;
  }

  /* ── 무기 ── */
  function buildSword(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.019, 0.021, 0.15, 10), m.leather, 'BGG_grip', [0, 0.012, 0]);
    mesh(g, new THREE.SphereGeometry(0.027, 12, 8), m.metal, 'BGG_pommel', [0, 0.10, 0]);
    mesh(g, new THREE.BoxGeometry(0.21, 0.028, 0.042), m.accent, 'BGG_guard', [0, -0.075, 0]);
    mesh(g, new THREE.BoxGeometry(0.06, 0.62, 0.016), m.metal, 'BGG_blade', [0, -0.39, 0]);
    mesh(g, gl2(new THREE.ConeGeometry(0.0424, 0.13, 4), (geo) => { geo.rotateY(Math.PI / 4); geo.scale(1, 1, 0.267); geo.rotateX(Math.PI); }), m.metal, 'BGG_tip', [0, -0.765, 0]);
    mesh(g, new THREE.BoxGeometry(0.014, 0.50, 0.019), m.edge, 'BGG_fuller', [0, -0.39, 0]);
    return g;
  }

  function buildGreatsword(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.021, 0.023, 0.24, 10), m.leather, 'BGG_grip', [0, 0.03, 0]);
    mesh(g, new THREE.SphereGeometry(0.034, 12, 8), m.metal, 'BGG_pommel', [0, 0.165, 0]);
    mesh(g, new THREE.BoxGeometry(0.31, 0.038, 0.052), m.accent, 'BGG_guard', [0, -0.10, 0]);
    mesh(g, new THREE.BoxGeometry(0.094, 0.84, 0.02), m.metal, 'BGG_blade', [0, -0.53, 0]);
    mesh(g, gl2(new THREE.ConeGeometry(0.0665, 0.17, 4), (geo) => { geo.rotateY(Math.PI / 4); geo.scale(1, 1, 0.215); geo.rotateX(Math.PI); }), m.metal, 'BGG_tip', [0, -1.035, 0]);
    mesh(g, new THREE.BoxGeometry(0.024, 0.72, 0.025), m.edge, 'BGG_fuller', [0, -0.53, 0]);
    mesh(g, new THREE.BoxGeometry(0.012, 0.80, 0.023), m.edge, 'BGG_edgeL', [-0.043, -0.51, 0]);
    mesh(g, new THREE.BoxGeometry(0.012, 0.80, 0.023), m.edge, 'BGG_edgeR', [0.043, -0.51, 0]);
    return g;
  }

  function buildAxe(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.021, 0.024, 0.88, 10), m.leather, 'BGG_shaft', [0, -0.26, 0]);
    mesh(g, new THREE.SphereGeometry(0.03, 12, 8), m.metal, 'BGG_pommel', [0, 0.19, 0]);
    mesh(g, new THREE.BoxGeometry(0.045, 0.30, 0.055), m.accent, 'BGG_socket', [0.07, -0.56, 0]);
    mesh(g, new THREE.BoxGeometry(0.15, 0.30, 0.022), m.metal, 'BGG_head', [0.16, -0.56, 0]);
    mesh(g, new THREE.BoxGeometry(0.024, 0.33, 0.026), m.edge, 'BGG_edge', [0.238, -0.56, 0]);
    mesh(g, gl2(new THREE.ConeGeometry(0.032, 0.15, 4), (geo) => geo.rotateZ(Math.PI / 2)), m.metal, 'BGG_spike', [-0.105, -0.50, 0]);
    return g;
  }

  function buildDagger(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.015, 0.017, 0.10, 8), m.leather, 'BGG_grip', [0, -0.015, 0]);
    mesh(g, new THREE.SphereGeometry(0.019, 10, 8), m.metal, 'BGG_pommel', [0, 0.042, 0]);
    mesh(g, new THREE.BoxGeometry(0.10, 0.02, 0.03), m.accent, 'BGG_guard', [0, -0.072, 0]);
    mesh(g, new THREE.BoxGeometry(0.036, 0.28, 0.012), m.metal, 'BGG_blade', [0, -0.222, 0]);
    mesh(g, gl2(new THREE.ConeGeometry(0.0255, 0.08, 4), (geo) => { geo.rotateY(Math.PI / 4); geo.scale(1, 1, 0.33); geo.rotateX(Math.PI); }), m.metal, 'BGG_tip', [0, -0.402, 0]);
    mesh(g, new THREE.BoxGeometry(0.010, 0.22, 0.015), m.edge, 'BGG_fuller', [0, -0.222, 0]);
    return g;
  }

  function buildStaff(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.018, 0.022, 1.28, 10), m.leather, 'BGG_shaft', [0, 0.12, 0]);
    mesh(g, new THREE.SphereGeometry(0.026, 10, 8), m.metal, 'BGG_pommel', [0, -0.53, 0]);
    mesh(g, new THREE.TorusGeometry(0.092, 0.013, 8, 22), m.metal, 'BGG_cage', [0, 0.86, 0], [Math.PI / 2, 0, 0]);
    mesh(g, new THREE.SphereGeometry(0.076, 16, 12), m.gem, 'BGG_orb', [0, 0.86, 0]);
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      mesh(g, new THREE.ConeGeometry(0.016, 0.11, 6), m.accent, 'BGG_claw' + i, [Math.cos(a) * 0.092, 0.775, Math.sin(a) * 0.092], [0, 0, 0]);
    }
    return g;
  }

  function buildBow(m, g) {
    mesh(g, new THREE.CylinderGeometry(0.02, 0.022, 0.19, 10), m.leather, 'BGG_grip', [0, 0, 0]);
    mesh(g, new THREE.CylinderGeometry(0.014, 0.018, 0.52, 8), m.metal, 'BGG_limbTop', [0, 0.33, -0.005], [-0.10, 0, 0]);
    mesh(g, new THREE.CylinderGeometry(0.018, 0.014, 0.52, 8), m.metal, 'BGG_limbBot', [0, -0.33, -0.005], [0.10, 0, 0]);
    mesh(g, new THREE.CylinderGeometry(0.003, 0.003, 1.16, 6), m.edge, 'BGG_string', [0, 0, -0.031]);
    mesh(g, new THREE.SphereGeometry(0.018, 10, 8), m.gem, 'BGG_tipTop', [0, 0.585, -0.031]);
    mesh(g, new THREE.SphereGeometry(0.018, 10, 8), m.gem, 'BGG_tipBot', [0, -0.585, -0.031]);
    return g;
  }

  function buildWeapon(kind, m) {
    const g = new THREE.Group();
    g.name = 'BGG_w_' + kind;
    g.userData.bggPart = 'weapon';
    if (kind === 'greatsword') return buildGreatsword(m, g);
    if (kind === 'axe') return buildAxe(m, g);
    if (kind === 'daggers') return buildDagger(m, g);
    if (kind === 'staff') return buildStaff(m, g);
    if (kind === 'bow') return buildBow(m, g);
    return buildSword(m, g);
  }

  /* ── 방패 (L_ShieldSocket · XY 평면, 정면 +Z, 위 +Y) ── */
  function buildShield(shieldKind, m) {
    const g = new THREE.Group();
    g.name = 'BGG_shield_' + shieldKind;
    g.userData.bggPart = 'shield';
    const plateMat = shieldKind === 'wood' ? m.leather : m.metal;
    mesh(g, gl2(new THREE.CylinderGeometry(0.30, 0.355, 0.055, 6), (geo) => { geo.rotateX(Math.PI / 2); geo.scale(1, 1.22, 1); }), plateMat, 'BGG_shieldPlate', [0, 0, 0.02]);
    mesh(g, gl2(new THREE.CylinderGeometry(0.205, 0.25, 0.05, 6), (geo) => { geo.rotateX(Math.PI / 2); geo.scale(1, 1.22, 1); }), m.accent, 'BGG_shieldFace', [0, 0, 0.052]);
    mesh(g, gl2(new THREE.SphereGeometry(0.062, 14, 10), (geo) => geo.scale(1, 1, 0.55)), m.metal, 'BGG_shieldBoss', [0, 0.02, 0.085]);
    mesh(g, new THREE.SphereGeometry(0.034, 12, 10), m.gem, 'BGG_shieldGem', [0, 0.075, 0.098]);
    if (shieldKind === 'gold') {
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 2;
        mesh(g, new THREE.ConeGeometry(0.026, 0.12, 4), m.edge, 'BGG_shieldRay' + i, [Math.cos(a) * 0.30, Math.sin(a) * 0.30 * 1.22, 0.03], [0, 0, a - Math.PI / 2]);
      }
    }
    return g;
  }

  /* ── 투구 (HelmetSocket · 원점 = 정수리 위, 머리 중심 ≈ +0.0) ── */
  function buildHelmet(kind, m) {
    const g = new THREE.Group();
    g.name = 'BGG_h_' + kind;
    g.userData.bggPart = 'helmet';
    const domeMat = kind === 'hood' ? m.leather : m.metal;
    mesh(g, gl2(new THREE.SphereGeometry(0.118, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.60), (geo) => geo.scale(1, 1.08, 1.14)), domeMat, 'BGG_helmetDome', [0, 0.015, 0]);
    mesh(g, gl2(new THREE.TorusGeometry(0.121, 0.013, 8, 26), (geo) => { geo.rotateX(Math.PI / 2); geo.scale(1, 1, 1.14); }), m.accent, 'BGG_helmetRim', [0, 0.018, 0]);
    mesh(g, new THREE.BoxGeometry(0.03, 0.12, 0.022), m.accent, 'BGG_helmetNose', [0, -0.035, 0.123]);
    if (kind === 'visor' || kind === 'cap') {
      mesh(g, new THREE.BoxGeometry(0.17, 0.05, 0.022), m.metal, 'BGG_helmetBrow', [0, 0.03, 0.122]);
    }
    if (kind === 'horned' || kind === 'crown') {
      mesh(g, new THREE.ConeGeometry(0.034, 0.18, 8), m.metal, 'BGG_hornL', [0.122, 0.105, 0.0], [0, 0, 1.02]);
      mesh(g, new THREE.ConeGeometry(0.034, 0.18, 8), m.metal, 'BGG_hornR', [-0.122, 0.105, 0.0], [0, 0, -1.02]);
    }
    if (kind === 'crown') {
      mesh(g, gl2(new THREE.TorusGeometry(0.104, 0.018, 8, 22), (geo) => geo.rotateX(Math.PI / 2)), m.edge, 'BGG_crownBand', [0, 0.078, 0]);
      for (let i = 0; i < 5; i += 1) {
        const a = (-0.9 + i * 0.45) * Math.PI / 2;
        mesh(g, new THREE.ConeGeometry(0.022, 0.10, 4), m.edge, 'BGG_crownSpike' + i, [Math.sin(a) * 0.104, 0.125, Math.cos(a) * 0.118]);
      }
    }
    if (kind === 'hood') {
      mesh(g, new THREE.BoxGeometry(0.20, 0.20, 0.06), m.leather, 'BGG_hoodDrape', [0, -0.05, -0.10]);
    }
    return g;
  }

  /* ── 견갑(폴드론) — 갑옷 장착 시 어깨 소켓 양쪽(좌우 대칭) ── */
  function buildPauldron(m, side) {
    const g = new THREE.Group();
    g.name = 'BGG_pauldron_' + side;
    g.userData.bggPart = 'armor';
    const out = side === 'L' ? 1 : -1;
    const sx = side === 'L' ? 1 : -1;
    mesh(g, gl2(new THREE.SphereGeometry(0.132, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), (geo) => geo.scale(1.0, 0.72, 1.08)), m.metal, 'BGG_pauldronCap' + side, [out * -0.004, -0.014, 0.008], null, [sx, 1, 1]);
    mesh(g, gl2(new THREE.TorusGeometry(0.126, 0.012, 8, 22), (geo) => { geo.rotateX(Math.PI / 2); geo.scale(1, 1, 1.08); }), m.accent, 'BGG_pauldronRim' + side, [out * -0.004, -0.05, 0.008], null, [sx, 1, 1]);
    mesh(g, new THREE.ConeGeometry(0.028, 0.13, 6), m.edge, 'BGG_pauldronSpike' + side, [out * 0.085, 0.045, 0.0], [0, 0, out * -0.75]);
    return g;
  }

  /* ── 갑옷 흉갑 셸 (Chest 로컬: 세계 y 1.26 기준) ── */
  const CHEST_PROFILE = Object.freeze([[-0.205, 0.176], [-0.155, 0.184], [-0.075, 0.196], [0.02, 0.210], [0.12, 0.224], [0.21, 0.224], [0.285, 0.200], [0.328, 0.152], [0.352, 0.116]]);
  function buildChest(kind, m) {
    const g = new THREE.Group();
    g.name = 'BGG_armor_' + kind;
    g.userData.bggPart = 'armor';
    const pts = CHEST_PROFILE.map(([y, r]) => new THREE.Vector2(r, y));
    const shell = gl2(new THREE.LatheGeometry(pts, 24), (geo) => geo.scale(1, 1, 0.78));
    const shellMat = kind === 'leather' || kind === 'robe' ? m.leather : m.metal;
    mesh(g, shell, shellMat, 'BGG_cuirass', [0, 0, 0.006]);
    mesh(g, gl2(new THREE.OctahedronGeometry(0.05, 0), (geo) => geo.scale(1, 1.4, 0.4)), m.gem, 'BGG_chestEmblem', [0, 0.13, 0.168]);
    mesh(g, gl2(new THREE.TorusGeometry(0.198, 0.014, 8, 24), (geo) => { geo.rotateX(Math.PI / 2); geo.scale(1, 1, 0.78); }), m.accent, 'BGG_belt', [0, -0.12, 0.004]);
    return g;
  }

  /* ── 장갑 (Hand 로컬: 손목 원점, 손끝 -Y, 손등 +X) ── */
  function buildGauntlet(m) {
    const g = new THREE.Group();
    g.name = 'BGG_gauntlet';
    g.userData.bggPart = 'gloves';
    mesh(g, new THREE.CylinderGeometry(0.058, 0.054, 0.085, 12), m.metal, 'BGG_cuff', [0, 0.006, 0.004]);
    mesh(g, new THREE.BoxGeometry(0.056, 0.10, 0.105), m.metal, 'BGG_handPlate', [0.006, -0.062, 0.006]);
    mesh(g, new THREE.BoxGeometry(0.062, 0.032, 0.11), m.accent, 'BGG_knuckle', [-0.004, -0.10, 0.006]);
    return g;
  }

  /* ── 부츠 (Foot 로컬: 발목 원점, 발바닥 y=-0.115, 발끝 +Z) ── */
  function buildBoot(m) {
    const g = new THREE.Group();
    g.name = 'BGG_boot';
    g.userData.bggPart = 'boots';
    mesh(g, new THREE.CylinderGeometry(0.066, 0.072, 0.14, 12), m.metal, 'BGG_bootCuff', [0, 0.02, 0]);
    mesh(g, new THREE.BoxGeometry(0.112, 0.082, 0.25), m.leather, 'BGG_bootFoot', [0, -0.068, 0.055]);
    mesh(g, new THREE.BoxGeometry(0.102, 0.066, 0.078), m.metal, 'BGG_bootToe', [0, -0.078, 0.16]);
    return g;
  }

  /* ── 반지 (R_Hand 로컬) ── */
  function buildRing(m) {
    const g = new THREE.Group();
    g.name = 'BGG_ring';
    g.userData.bggPart = 'ring';
    mesh(g, new THREE.TorusGeometry(0.027, 0.008, 8, 16), m.edge, 'BGG_ringBand', [0.034, -0.058, 0.02], [0, Math.PI / 2, 0]);
    mesh(g, new THREE.SphereGeometry(0.015, 10, 8), m.gem, 'BGG_ringGem', [0.052, -0.058, 0.02]);
    return g;
  }

  /** 소켓 노드의 기본(M_*)·프리셋(itemGroup) 메시를 숨겨 오버레이 파츠만 보이게 한다.
   *  (heroApplyEquip 이 매번 가시성을 되돌리므로 복원하지 않고, 동기화 때마다 다시 숨긴다.) */
  function takeSocket(node) {
    if (!node || !node.children) return 0;
    let n = 0;
    for (let i = 0; i < node.children.length; i += 1) {
      const ch = node.children[i];
      if (ch.userData && ch.userData.bggOwned) continue; // 오버레이 그룹은 건드리지 않음
      const isBase = ch.isMesh && typeof ch.name === 'string' && ch.name.indexOf('M_') === 0;
      const isPreset = ch.userData && ch.userData.itemGroup;
      if (isBase || isPreset) { ch.visible = false; n += 1; }
    }
    return n;
  }

  function attach(parent, group, slot, meta) {
    if (!parent || !group) return;
    parent.add(group);
    group.userData.bggOwned = true;
    owned.push({ group, parent });
    let meshes = 0; let tris = 0;
    group.traverse((n) => {
      if (n.isMesh) {
        meshes += 1;
        const geo = n.geometry;
        if (geo) tris += Math.round(((geo.index ? geo.index.count : (geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0)) / 3));
      }
    });
    entries.push(Object.freeze({ slot, part: group.userData.bggPart || slot, kind: meta.kind, id: meta.id || null, grade: meta.grade, lv: meta.lv, group: group.name, meshes, tris }));
  }

  function countHidden() { let n = 0; for (const chList of arguments) n += chList || 0; return n; }

  function clear() {
    for (const o of owned) {
      try { if (o.group && o.group.parent) o.group.parent.remove(o.group); } catch (e) { /* noop */ }
      try {
        o.group.traverse((n) => {
          if (n.isMesh && n.geometry && typeof n.geometry.dispose === 'function') n.geometry.dispose();
        });
      } catch (e) { /* noop */ }
    }
    for (const m of matBag) { try { if (m && typeof m.dispose === 'function') m.dispose(); } catch (e) { /* noop */ } }
    owned = []; matBag = []; entries = []; hiddenCount = 0;
  }

  function sync(loadout) {
    if (disposed || !viewer) return null;
    const hero = viewer.hero || null;
    const rigObj = hero && hero.inst && hero.inst.rig ? hero.inst.rig : null;
    const cls = (loadout && (loadout.cls || loadout.classId || loadout.class)) || (hero && hero.inst && hero.inst.baseCls) || 'warrior';
    const gender = (loadout && loadout.gender) || (hero && hero.inst && hero.inst.gender) || 'M';
    const gear = normalizeBagGear(loadout && loadout.gear);
    const sig = bagGearSignature(cls, gender, gear);
    if (rigObj && rigObj === rig && sig === curSig) return debug();
    clear();
    rig = rigObj; curSig = sig;
    if (!rigObj || !rigObj.nodes) return debug();
    const nodes = rigObj.nodes;
    const base = baseClassOf(cls, hero);
    const has = (slot) => !!gear[slot];

    // 재질 팔레트 — 등급별로 필요할 때 만들고, 같은 등급은 재사용한다.
    const styles = {};
    const styleFor = (grade, lv) => {
      const k = normalizeGrade(grade) + ':' + (lv || 0);
      if (!styles[k]) styles[k] = styleOf(grade, lv);
      return styles[k];
    };

    /* ① 무기 + ② 방패/보조손 */
    const wg = gear.weapon;
    const wKind = wg ? weaponKindOf(wg) : null;
    const bowOnLeft = base === 'archer' && wKind === 'bow';
    hiddenCount += takeSocket(nodes.R_SwordSocket);
    if (wg && !bowOnLeft) {
      const st = styleFor(wg.grade, wg.lv);
      attach(nodes.R_SwordSocket, buildWeapon(wKind, st), 'weapon', { kind: wKind, id: wg.id, grade: wg.grade, lv: wg.lv });
    }
    if (base === 'warrior') {
      hiddenCount += takeSocket(nodes.L_ShieldSocket);
      const sh = shieldStyleOf(gear, base);
      const shStyle = styleFor(sh.grade, 0);
      attach(nodes.L_ShieldSocket, buildShield(sh.kind, shStyle), 'shield', { kind: sh.kind, id: 'auto:' + sh.kind, grade: sh.grade, lv: 0 });
    } else if (base === 'archer') {
      hiddenCount += takeSocket(nodes.L_ShieldSocket);
      if (bowOnLeft) {
        const st = styleFor(wg.grade, wg.lv);
        attach(nodes.L_ShieldSocket, buildWeapon('bow', st), 'weapon', { kind: 'bow', id: wg.id, grade: wg.grade, lv: wg.lv });
      }
    } else if (base === 'assassin') {
      hiddenCount += takeSocket(nodes.L_ShieldSocket);
      if (wg && wKind === 'daggers') {
        const st = styleFor(wg.grade, wg.lv);
        attach(nodes.L_ShieldSocket, buildWeapon('daggers', st), 'weapon', { kind: 'daggers', id: wg.id, grade: wg.grade, lv: wg.lv });
      }
    } else if (base === 'mage') {
      // 마법사 왼손 소켓은 기본 오브(M_) — 무기가 없으면 같이 숨겨 빈손을 보여 준다.
      if (!wg) hiddenCount += takeSocket(nodes.L_ShieldSocket);
    }

    /* ③ 투구 */
    hiddenCount += takeSocket(nodes.HelmetSocket);
    if (gear.helmet) {
      const hKind = helmetKindOf(gear.helmet);
      attach(nodes.HelmetSocket, buildHelmet(hKind, styleFor(gear.helmet.grade, gear.helmet.lv)), 'helmet', { kind: hKind, id: gear.helmet.id, grade: gear.helmet.grade, lv: gear.helmet.lv });
    }

    /* ④ 갑옷 (흉갑 셸 + 양어깨 견갑) */
    if (gear.armor && nodes.Chest) {
      const aKind = armorKindOf(gear.armor);
      const aSty = styleFor(gear.armor.grade, gear.armor.lv);
      attach(nodes.Chest, buildChest(aKind, aSty), 'armor', { kind: aKind, id: gear.armor.id, grade: gear.armor.grade, lv: gear.armor.lv });
      // 내장 등급 프리셋(흑요석·용비늘·황금 견갑) 대신 장착 갑옷 등급 색으로 통일한다.
      hiddenCount += takeSocket(nodes.L_PauldronSocket);
      hiddenCount += takeSocket(nodes.R_PauldronSocket);
      if (nodes.L_PauldronSocket) attach(nodes.L_PauldronSocket, buildPauldron(aSty, 'L'), 'armor', { kind: 'pauldron', id: gear.armor.id, grade: gear.armor.grade, lv: gear.armor.lv });
      if (nodes.R_PauldronSocket) attach(nodes.R_PauldronSocket, buildPauldron(aSty, 'R'), 'armor', { kind: 'pauldron', id: gear.armor.id, grade: gear.armor.grade, lv: gear.armor.lv });
    }

    /* ⑤ 장갑 (양손) */
    if (gear.gloves) {
      const st = styleFor(gear.gloves.grade, gear.gloves.lv);
      if (nodes.L_Hand) attach(nodes.L_Hand, buildGauntlet(st), 'gloves', { kind: 'gauntlet', id: gear.gloves.id, grade: gear.gloves.grade, lv: gear.gloves.lv });
      if (nodes.R_Hand) attach(nodes.R_Hand, buildGauntlet(st), 'gloves', { kind: 'gauntlet', id: gear.gloves.id, grade: gear.gloves.grade, lv: gear.gloves.lv });
    }

    /* ⑥ 부츠 (양발) */
    if (gear.boots) {
      const st = styleFor(gear.boots.grade, gear.boots.lv);
      if (nodes.L_Foot) attach(nodes.L_Foot, buildBoot(st), 'boots', { kind: 'boots', id: gear.boots.id, grade: gear.boots.grade, lv: gear.boots.lv });
      if (nodes.R_Foot) attach(nodes.R_Foot, buildBoot(st), 'boots', { kind: 'boots', id: gear.boots.id, grade: gear.boots.grade, lv: gear.boots.lv });
    }

    /* ⑦ 반지 */
    if (gear.ring && nodes.R_Hand) {
      attach(nodes.R_Hand, buildRing(styleFor(gear.ring.grade, gear.ring.lv)), 'ring', { kind: 'ring', id: gear.ring.id, grade: gear.ring.grade, lv: gear.ring.lv });
    }

    return debug();
  }

  function debug() {
    const parts = entries.map((e) => ({ slot: e.slot, part: e.part, kind: e.kind, id: e.id, grade: e.grade, lv: e.lv, group: e.group, meshes: e.meshes, tris: e.tris }));
    return {
      source: BAG_HERO_GEAR_3D_SOURCE, version: BAG_HERO_GEAR_3D_VERSION, disposed, rigBound: !!rig, sig: curSig,
      hiddenBase: hiddenCount, parts,
      totalMeshes: parts.reduce((a, p) => a + p.meshes, 0), totalTris: parts.reduce((a, p) => a + p.tris, 0),
      slots: parts.reduce((acc, p) => { acc[p.slot] = (acc[p.slot] || 0) + 1; return acc; }, {}),
    };
  }

  function dispose() {
    if (disposed) return { alreadyDisposed: true };
    clear();
    disposed = true; rig = null; curSig = '';
    return { alreadyDisposed: false };
  }

  return { source: BAG_HERO_GEAR_3D_SOURCE, version: BAG_HERO_GEAR_3D_VERSION, sync, clear, debug, dispose, _slots: BAG_HERO_GEAR_SLOTS };
}

export default { BAG_HERO_GEAR_3D_SOURCE, BAG_HERO_GEAR_3D_VERSION, baseClassOf, createBagHeroGearOverlay };
