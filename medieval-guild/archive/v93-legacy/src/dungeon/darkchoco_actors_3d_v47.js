// darkchoco_actors_3d_v47.js — 《다크 솔트》 본편 v4.7 「전 액터 3D 관절 모델」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 박지훈 님 지시: "본편 2D 동료·NPC·몬스터 전부 3D 교체" + "캐릭터 비율도"(템빨 피드백)
//   · 2D 스프라이트 빌보드(동료·마을 NPC·AI 모험가·해골/악마/보스)를 실제 3D 관절 모델로 전면 교체.
//   · 모든 인간형은 6.5~7등신 실사풍 인체 비율(작은 머리·긴 다리·슬림한 허리·자연스러운 어깨).
//   · 22본 스켈레톤(pelvis·spine·chest·neck·head·좌우 어깨/위팔/아래팔/손·좌우 허벅지/정강이/발·망토 3본)
//     — darkchoco_skel_v47 의 v4.7 관절 규약과 동일한 뼈대 축/소켓 개념. 각 뼈에 방어구·무기·소품을 강체 부착.
//   · 걷기(보행 사이클·무릎 굴곡·상체 반동·망토 흔들림) · 공격 스윙(근접/활/주문) · 피격(백열+반동) ·
//     사망(무너짐) · 대기(호흡·고개 돌리기·역할별 동작) 관절 애니메이션을 내장.
//   · 초코 여신(town_npcs_v4 36방향 곡면 아틀라스)은 건드리지 않는다 — 이 모듈은 spriteKey 'choko' 를 만들지 않는다.
//   · 외부 의존 최소: THREE 는 인자 주입(r147 호환) · VFX v4.6 오라(보스/악마/정예)만 상대 import.
//   · Math.random 금지(시드 해시 PRNG) · DOM 전역 접근 없음.
// ════════════════════════════════════════════════════════════════════════════
'use strict';

import { createAuraEffect } from './darkchoco_vfx_v46.js';

export const MODULE_ID = 'darkchoco_actors_3d_v47';
export const MODULE_VERSION = '47.0.0';

/** v4.7 22본 스켈레톤(공통). 모델의 model.bones 에 이름으로 접근한다. */
export const BONES_22 = Object.freeze([
  'pelvis', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'shoulderR', 'upperArmL', 'upperArmR',
  'forearmL', 'forearmR', 'handL', 'handR',
  'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR',
  'cape1', 'cape2', 'cape3',
]);

export const NATURAL_HEIGHT = 1.88; // 기준 인체(6.5~7등신) 자연 키 — 리그 내부 단위
export const GROUP_SCALE_HINT = 1.1; // 본편 actorRoot 그룹 스케일(자연 인체 1.05~1.15배 기준)

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng32(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function darken(hex, k) {
  const r = clamp(Math.round(((hex >> 16) & 255) * k), 0, 255);
  const g = clamp(Math.round(((hex >> 8) & 255) * k), 0, 255);
  const b = clamp(Math.round((hex & 255) * k), 0, 255);
  return (r << 16) | (g << 8) | b;
}
function lighten(hex, k) {
  const r = clamp(Math.round(((hex >> 16) & 255) + (255 - ((hex >> 16) & 255)) * k), 0, 255);
  const g = clamp(Math.round(((hex >> 8) & 255) + (255 - ((hex >> 8) & 255)) * k), 0, 255);
  const b = clamp(Math.round((hex & 255) + (255 - (hex & 255)) * k), 0, 255);
  return (r << 16) | (g << 8) | b;
}

/* ════════════════════════════════════════════════════════════════════════════
   0. 종류(kind) 해석 · 외형표
   ════════════════════════════════════════════════════════════════════════════ */

const HUMAN_KINDS = new Set([
  'ally_lia', 'ally_korban', 'ally_valen', 'ally_mage_f', 'ally_mage_m', 'ally_ranger_m', 'ally_warrior_m',
  'npc_warrior_m', 'npc_warrior_f', 'npc_guard_m', 'npc_villager_m', 'npc_villager_f',
  'npc_smith_m', 'npc_alchemist_f', 'npc_merchant_m', 'npc_guildmaster_m',
  'npc_mage_m', 'npc_mage_f', 'npc_rogue_m', 'npc_rogue_f', 'npc_ranger_m', 'npc_ranger_f',
  'npc_paladin_m', 'npc_assassin_m',
]);
const MONSTER_KINDS = new Set(['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath']);

/** kind → 사람이 읽는 분류(디버그·QA). */
export function actorClassGroup(kind) {
  if (!kind) return null;
  if (kind === 'skeleton_warrior' || kind === 'skeleton_archer' || kind === 'skeleton_champion') return 'skeleton';
  if (kind === 'corrupted_demon' || kind === 'azgorath') return 'demon';
  if (!HUMAN_KINDS.has(kind)) return null;
  if (kind.includes('spear') || kind.includes('korban') || kind.includes('warrior') || kind.includes('guard') || kind.includes('paladin') || kind.includes('guildmaster')) return 'warrior';
  if (kind.includes('ranger') || kind === 'ally_lia') return 'ranger';
  if (kind.includes('mage') || kind.includes('alchemist')) return 'mage';
  if (kind.includes('rogue') || kind.includes('assassin')) return 'rogue';
  if (kind.includes('smith')) return 'smith';
  if (kind.includes('merchant')) return 'merchant';
  if (kind.includes('villager')) return 'villager';
  return 'warrior';
}

/**
 * spriteKey + 역할/이름 → 3D actorKind 해석.
 * (초코 여신 'choko' 는 36방향 아틀라스 유지 — null 반환 → 호출부가 2D 경로 유지)
 */
export function resolveActorKind(opts, spriteKey) {
  const o = opts && typeof opts === 'object' ? opts : {};
  if (typeof o.actorKind === 'string' && (HUMAN_KINDS.has(o.actorKind) || MONSTER_KINDS.has(o.actorKind))) return o.actorKind;
  const key = String(spriteKey || o.sprite || '');
  if (key === 'choko') return null;
  if (key === 'skel' || key === 'boss') {
    if (key === 'boss') return (isNum(o.height) && o.height >= 4.2) ? 'azgorath' : 'corrupted_demon';
    return 'skeleton_warrior';
  }
  const role = o.role ? String(o.role) : '';
  const roleKind = (r) => {
    if (r.includes('연금')) return 'npc_alchemist_f';
    if (r.includes('대장장')) return 'npc_smith_m';
    if (r.includes('상인')) return 'npc_merchant_m';
    if (r.includes('길드장')) return 'npc_guildmaster_m';
    if (r.includes('성기사')) return 'npc_paladin_m';
    if (r.includes('암살')) return 'npc_assassin_m';
    if (r.includes('궁수') || r.includes('순찰')) return key.endsWith('-f') ? 'npc_ranger_f' : 'npc_ranger_m';
    if (r.includes('마법')) return key.endsWith('-f') ? 'npc_mage_f' : 'npc_mage_m';
    if (r.includes('도적')) return key.endsWith('-f') ? 'npc_rogue_f' : 'npc_rogue_m';
    if (r.includes('전사') || r.includes('창병')) return key.endsWith('-f') ? 'npc_warrior_f' : 'npc_warrior_m';
    if (r.includes('경비')) return 'npc_guard_m';
    if (r.includes('주민')) return key.endsWith('-f') ? 'npc_villager_f' : 'npc_villager_m';
    return null;
  };
  if (role) { const k = roleKind(role); if (k) return k; }
  if (key === 'lia') return 'ally_lia';
  if (key === 'warrior' || key === 'warrior-f') return key.endsWith('-f') ? 'npc_warrior_f' : 'npc_warrior_m';
  if (key === 'mage' || key === 'mage-f') return key.endsWith('-f') ? 'npc_mage_f' : 'npc_mage_m';
  if (key === 'rogue' || key === 'rogue-f') return key.endsWith('-f') ? 'npc_rogue_f' : 'npc_rogue_m';
  if (key === 'ranger' || key === 'ranger-f') return key.endsWith('-f') ? 'npc_ranger_f' : 'npc_ranger_m';
  if (o.kind === 'guard') return 'npc_guard_m';
  if (o.kind === 'villager') return 'npc_villager_m';
  return null;
}

/* 인간형 외형표 — 6.5~7등신 비율(키 h 는 actorRoot 그룹 1.1배 전 자연 키). */
const HUMAN_LOOKS = Object.freeze({
  ally_lia: { cls: 'ranger', sex: 'F', h: 1.76, skin: 0xd9b08c, hair: 0x6b3a1f, cloth: 0x25402a, cloth2: 0x3a2c1c, leather: 0x3f2d1c, metal: 0x8b94a0, accent: 0x9fb08a, cape: 0x1d3323, hood: true, longHair: true },
  ally_korban: { cls: 'korban', sex: 'M', h: 1.94, skin: 0xb98a68, hair: 0x9a978f, cloth: 0x6a1620, cloth2: 0x2a2a33, leather: 0x3a2718, metal: 0x9aa4b4, accent: 0xc9a24a, cape: 0x741a24, beard: true, helm: 'open' },
  ally_valen: { cls: 'knight_spear', sex: 'M', h: 1.9, skin: 0xc49a78, hair: 0x3a2c22, cloth: 0x2a3f6a, cloth2: 0x1f232e, leather: 0x33261a, metal: 0xa8b2c2, accent: 0xc9a24a, cape: 0x2c4a80, helm: 'knight' },
  ally_mage_f: { cls: 'mage', sex: 'F', h: 1.74, skin: 0xe0bd9e, hair: 0x3a2418, cloth: 0x45307a, cloth2: 0xc9a24a, leather: 0x2c2238, metal: 0x8b94a0, accent: 0x7fd8ff, cape: 0x382460, longHair: true },
  ally_mage_m: { cls: 'mage', sex: 'M', h: 1.82, skin: 0xc9a07e, hair: 0x2a2320, cloth: 0x2a4680, cloth2: 0xc9a24a, leather: 0x24304a, metal: 0x8b94a0, accent: 0x8fd0ff, cape: 0x22386a },
  ally_ranger_m: { cls: 'ranger', sex: 'M', h: 1.84, skin: 0xc09a78, hair: 0x33261c, cloth: 0x243a28, cloth2: 0x3a2c1e, leather: 0x3a2a1a, metal: 0x8b94a0, accent: 0x9fb08a, cape: 0x1e3224, hood: true },
  ally_warrior_m: { cls: 'warrior', sex: 'M', h: 1.88, skin: 0xc9a07e, hair: 0x3a2a1e, cloth: 0x31456e, cloth2: 0x252a33, leather: 0x3a2718, metal: 0x9aa4b4, accent: 0xc9a24a, cape: 0x7a1e24, helm: 'knight' },
  npc_warrior_m: { cls: 'warrior', sex: 'M', h: 1.88, skin: 0xc69c7a, hair: 0x3a2a1e, cloth: 0x31456e, cloth2: 0x252a33, leather: 0x3a2718, metal: 0x9aa4b4, accent: 0xc9a24a, cape: 0x7a1e24, helm: 'knight' },
  npc_warrior_f: { cls: 'warrior', sex: 'F', h: 1.77, skin: 0xd8b090, hair: 0x5a3320, cloth: 0x7a2a2a, cloth2: 0x252a33, leather: 0x3a2718, metal: 0x9aa4b4, accent: 0xc9a24a, cape: 0x6a1a20, helm: 'open', longHair: true },
  npc_guard_m: { cls: 'guard', sex: 'M', h: 1.87, skin: 0xc09a78, hair: 0x33261c, cloth: 0x2a3f6a, cloth2: 0x8a8f99, leather: 0x33261a, metal: 0x9aa4b4, accent: 0xc9a24a, cape: 0x2c4a80, helm: 'kettle', plume: true },
  npc_villager_m: { cls: 'villager', sex: 'M', h: 1.82, skin: 0xc19975, hair: 0x3a2a1e, cloth: 0x6a5a3c, cloth2: 0x3a3226, leather: 0x4a3320, metal: 0x8b94a0, accent: 0xb8a25a, cape: 0x4a3a2a },
  npc_villager_f: { cls: 'villager', sex: 'F', h: 1.72, skin: 0xdcb693, hair: 0x5a3a22, cloth: 0x5c6a4a, cloth2: 0x3a3226, leather: 0x4a3320, metal: 0x8b94a0, accent: 0xb8a25a, cape: 0x4a3a2a, longHair: true },
  npc_smith_m: { cls: 'smith', sex: 'M', h: 1.92, skin: 0xb0855f, hair: 0x3a2418, cloth: 0x9a8a6e, cloth2: 0x4a3a2a, leather: 0x5a3a22, metal: 0x6a707a, accent: 0xd07a2a, cape: 0x4a3322, beard: true },
  npc_alchemist_f: { cls: 'alchemist', sex: 'F', h: 1.74, skin: 0xe0bd9e, hair: 0x7a4422, cloth: 0x2c5a5e, cloth2: 0xc9a24a, leather: 0x4a3626, metal: 0x8b94a0, accent: 0x9be07a, cape: 0x244a4e, longHair: true },
  npc_merchant_m: { cls: 'merchant', sex: 'M', h: 1.8, skin: 0xc49a76, hair: 0x4a3320, cloth: 0x7a5a2a, cloth2: 0x3e2c1a, leather: 0x4a3320, metal: 0xb8a25a, accent: 0xe0b04a, cape: 0x5a4222, cap: true },
  npc_guildmaster_m: { cls: 'guildmaster', sex: 'M', h: 1.9, skin: 0xc49a76, hair: 0x6a6258, cloth: 0x1f2e55, cloth2: 0xc9a24a, leather: 0x2c2218, metal: 0xa8b2c2, accent: 0xe0b04a, cape: 0x6a1a24, helm: 'open', beard: true },
  npc_mage_m: { cls: 'mage', sex: 'M', h: 1.82, skin: 0xc9a07e, hair: 0x2a2320, cloth: 0x3a3a8a, cloth2: 0xc9a24a, leather: 0x26304a, metal: 0x8b94a0, accent: 0x8fd0ff, cape: 0x2e2e70 },
  npc_mage_f: { cls: 'mage', sex: 'F', h: 1.74, skin: 0xe0bd9e, hair: 0x9a5a2a, cloth: 0x5a2a6a, cloth2: 0xc9a24a, leather: 0x30203a, metal: 0x8b94a0, accent: 0xd09aff, cape: 0x4a2258, longHair: true },
  npc_rogue_m: { cls: 'rogue', sex: 'M', h: 1.8, skin: 0xbf9672, hair: 0x241e1a, cloth: 0x26262e, cloth2: 0x3a2c20, leather: 0x2e241a, metal: 0x7a828e, accent: 0x9fb08a, cape: 0x1c1c24, hood: true },
  npc_rogue_f: { cls: 'rogue', sex: 'F', h: 1.72, skin: 0xdcb693, hair: 0x32241c, cloth: 0x2a2430, cloth2: 0x3a2c20, leather: 0x2e241a, metal: 0x7a828e, accent: 0x9fb08a, cape: 0x1c1c24, hood: true, longHair: true },
  npc_ranger_m: { cls: 'ranger', sex: 'M', h: 1.84, skin: 0xc09a78, hair: 0x3a2c1e, cloth: 0x2e4a2a, cloth2: 0x3a2c1e, leather: 0x3a2a1a, metal: 0x8b94a0, accent: 0x9fb08a, cape: 0x1e3224, hood: true },
  npc_ranger_f: { cls: 'ranger', sex: 'F', h: 1.73, skin: 0xdcb693, hair: 0x7a4020, cloth: 0x2e4a2a, cloth2: 0x3a2c1e, leather: 0x3a2a1a, metal: 0x8b94a0, accent: 0x9fb08a, cape: 0x1e3224, hood: true, longHair: true },
  npc_paladin_m: { cls: 'paladin', sex: 'M', h: 1.9, skin: 0xc9a07e, hair: 0x8a8070, cloth: 0xd8d2c0, cloth2: 0xc9a24a, leather: 0x4a3a24, metal: 0xc4ccd8, accent: 0xe0b04a, cape: 0xd8d2c0, helm: 'open', beard: true },
  npc_assassin_m: { cls: 'assassin', sex: 'M', h: 1.8, skin: 0xbf9672, hair: 0x1c1a1a, cloth: 0x1e1e28, cloth2: 0x3a1e24, leather: 0x241c18, metal: 0x6a7280, accent: 0xc04a5a, cape: 0x16161e, hood: true, mask: true },
});

const MONSTER_SPEC = Object.freeze({
  skeleton_warrior: { race: 'skeleton', variant: 'warrior', h: 2.04, eye: 0x7fe8ff, glow: 0x7fe8ff, cloth: 0x3a3228, cloth2: 0x4a2e22, aura: null },
  skeleton_archer: { race: 'skeleton', variant: 'archer', h: 1.9, eye: 0x8cf07a, glow: 0x8cf07a, cloth: 0x2e3a2a, cloth2: 0x2a3024, aura: null },
  skeleton_champion: { race: 'skeleton', variant: 'champion', h: 2.4, eye: 0xff8a4a, glow: 0xff6a2a, cloth: 0x3a1a18, cloth2: 0x2a2220, aura: 'shadow' },
  corrupted_demon: { race: 'demon', variant: 'demon', h: 2.74, eye: 0xffa23a, glow: 0xff7a1a, cloth: 0x2a1616, cloth2: 0x3a2018, aura: 'flame-sm' },
  azgorath: { race: 'boss', variant: 'boss', h: 4.75, eye: 0xff5a1a, glow: 0xff6a1a, cloth: 0x2a1210, cloth2: 0x3a1a12, aura: 'flame-lg' },
});

export function kindSpec(kind) {
  if (HUMAN_KINDS.has(kind)) return { race: 'human', ...HUMAN_LOOKS[kind] };
  if (MONSTER_KINDS.has(kind)) return { race: MONSTER_SPEC[kind].race, ...MONSTER_SPEC[kind] };
  return null;
}

/* ════════════════════════════════════════════════════════════════════════════
   1. 지오메트리 캐시 · 재질 · 메시 헬퍼
   ════════════════════════════════════════════════════════════════════════════ */

const GEO_BY_THREE = new WeakMap();
function getGeo(THREE, key, make) {
  let store = GEO_BY_THREE.get(THREE);
  if (!store) { store = new Map(); GEO_BY_THREE.set(THREE, store); }
  let g = store.get(key);
  if (!g) { g = make(); g.userData = g.userData || {}; g.userData.actor3DShared = true; store.set(key, g); }
  return g;
}
const G = {
  box: (T, w, h, d) => getGeo(T, 'box|' + w + '|' + h + '|' + d, () => new T.BoxGeometry(w, h, d)),
  cyl: (T, rt, rb, h, seg = 8, open = false) => getGeo(T, 'cyl|' + rt + '|' + rb + '|' + h + '|' + seg + '|' + (open ? 1 : 0), () => new T.CylinderGeometry(rt, rb, h, seg, 1, open)),
  sph: (T, r, ws = 10, hs = 7) => getGeo(T, 'sph|' + r + '|' + ws + '|' + hs, () => new T.SphereGeometry(r, ws, hs)),
  cone: (T, r, h, seg = 8) => getGeo(T, 'cone|' + r + '|' + h + '|' + seg, () => new T.ConeGeometry(r, h, seg)),
  torus: (T, R, t, rs = 5, ts = 12, arc = TAU) => getGeo(T, 'tor|' + R + '|' + t + '|' + rs + '|' + ts + '|' + arc.toFixed(3), () => new T.TorusGeometry(R, t, rs, ts, arc)),
  circle: (T, r, s = 18) => getGeo(T, 'cir|' + r + '|' + s, () => new T.CircleGeometry(r, s)),
  octa: (T, r) => getGeo(T, 'oct|' + r, () => new T.OctahedronGeometry(r, 0)),
};

function P(THREE, bone, geo, mat, x, y, z, rx, ry, rz, sx, sy, sz, name) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x || 0, y || 0, z || 0);
  if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
  m.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
  m.castShadow = false; m.receiveShadow = false;
  if (name) m.name = name;
  bone.add(m);
  return m;
}

/** 재질 세트(액터마다 개별 — 피격 백열 emissive 를 액터 단위로 제어). */
function createMats(THREE, defs) {
  const mats = {};
  const list = [];
  for (const k of Object.keys(defs)) {
    const d = defs[k];
    let m;
    if (d.basic) {
      m = new THREE.MeshBasicMaterial({ color: d.color, transparent: !!d.transparent, opacity: d.opacity == null ? 1 : d.opacity, depthWrite: d.depthWrite !== false, side: d.side == null ? THREE.FrontSide : d.side, toneMapped: false });
    } else {
      m = new THREE.MeshStandardMaterial({
        color: d.color, roughness: d.r == null ? 0.66 : d.r, metalness: d.m == null ? 0.05 : d.m,
        flatShading: !!d.flat, transparent: !!d.transparent, opacity: d.opacity == null ? 1 : d.opacity,
        side: d.side == null ? THREE.FrontSide : d.side, depthWrite: d.depthWrite !== false,
        emissive: d.e == null ? 0x000000 : d.e, emissiveIntensity: d.ei == null ? 0 : d.ei,
      });
    }
    m.name = 'a3d_' + k;
    m.userData.a3dBaseEmissive = new THREE.Color(d.e == null ? 0x000000 : d.e);
    m.userData.a3dBaseIntensity = d.ei == null ? 0 : d.ei;
    mats[k] = m; list.push(m);
  }
  return { mats, list };
}

function buildHumanDefs(look, seed) {
  const rnd = rng32(seed ^ 0x51a7);
  // 주민은 시드별 옷 색을 살짝 바꿔 마을이 단조롭지 않게
  let cloth = look.cloth;
  if (look.cls === 'villager') {
    const sw = [0x6a5a3c, 0x4a5a44, 0x5a4a3a, 0x5c5050, 0x74603a, 0x3f5246];
    cloth = sw[Math.floor(rnd() * sw.length) % sw.length];
  }
  const skin = look.skin;
  const metal = look.metal;
  const d = {
    skin: { color: skin, r: 0.78, m: 0.0 },
    skin2: { color: darken(skin, 0.86), r: 0.8, m: 0.0 },
    hair: { color: look.hair, r: 0.85, m: 0.0 },
    cloth: { color: cloth, r: 0.88, m: 0.0, side: 2 },
    cloth2: { color: look.cloth2, r: 0.82, m: 0.02, side: 2 },
    leather: { color: look.leather, r: 0.72, m: 0.04 },
    leather2: { color: darken(look.leather, 0.62), r: 0.76, m: 0.04 },
    metal: { color: metal, r: 0.36, m: 0.72 },
    metal2: { color: darken(metal, 0.55), r: 0.42, m: 0.66 },
    accent: { color: look.accent, r: 0.32, m: 0.78 },
    wood: { color: 0x6a4a2c, r: 0.86, m: 0.0 },
    wood2: { color: 0x3a2a1a, r: 0.88, m: 0.0 },
    boot: { color: 0x2c2118, r: 0.78, m: 0.03 },
    eye: { color: 0x14100e, r: 0.4, m: 0.0 },
    dark: { color: 0x121216, r: 0.9, m: 0.0 },
    cape: { color: look.cape, r: 0.9, m: 0.0, side: 2 },
    glow: { color: look.accent, basic: true },
    glass: { color: 0xa8d8ff, basic: true, transparent: true, opacity: 0.6 },
    bone: { color: 0xd8d0b6, r: 0.72, m: 0.0 },
    bone2: { color: 0xa39a80, r: 0.78, m: 0.0 },
    rust: { color: 0x6e4e36, r: 0.72, m: 0.35 },
    armor: { color: darken(metal, 0.4), r: 0.4, m: 0.65 },
    armor2: { color: darken(metal, 0.25), r: 0.45, m: 0.6 },
    horn: { color: 0x32261e, r: 0.7, m: 0.05 },
    lava: { color: 0xff7a22, basic: true },
    lavaS: { color: 0xff6a18, r: 0.4, m: 0.2, e: 0xff5a10, ei: 1.6 },
    ember: { color: 0xffb050, basic: true },
    potionR: { color: 0xd84a4a, basic: true },
    potionG: { color: 0x6ad06a, basic: true },
    potionB: { color: 0x5a9ae0, basic: true },
    potionY: { color: 0xe0c04a, basic: true },
    rope: { color: 0x8a7248, r: 0.9, m: 0.0 },
  };
  return d;
}

function buildSkeletonDefs(spec) {
  return {
    bone: { color: 0xd8d0b6, r: 0.72, m: 0.0 },
    bone2: { color: 0xa39a80, r: 0.78, m: 0.0 },
    boneD: { color: 0x6e6654, r: 0.8, m: 0.0 },
    rust: { color: 0x6e4e36, r: 0.7, m: 0.38 },
    cloth: { color: spec.cloth, r: 0.92, m: 0.0, side: 2 },
    cloth2: { color: spec.cloth2, r: 0.9, m: 0.0, side: 2 },
    leather: { color: 0x3a2c20, r: 0.8, m: 0.02 },
    leather2: { color: 0x241c14, r: 0.84, m: 0.02 },
    metal: { color: 0x7a808a, r: 0.42, m: 0.66 },
    metal2: { color: 0x3a3e46, r: 0.46, m: 0.62 },
    armor: { color: 0x24262c, r: 0.44, m: 0.62 },
    armor2: { color: 0x181a20, r: 0.48, m: 0.58 },
    accent: { color: 0x8a6a3a, r: 0.5, m: 0.5 },
    wood: { color: 0x6a4a2c, r: 0.86, m: 0.0 },
    wood2: { color: 0x3a2a1a, r: 0.88, m: 0.0 },
    dark: { color: 0x0c0c10, r: 0.95, m: 0.0 },
    eye: { color: 0x0c0c10, r: 0.9, m: 0.0 },
    glow: { color: spec.glow, basic: true },
    lava: { color: spec.glow, basic: true },
    lavaS: { color: spec.glow, r: 0.4, m: 0.2, e: spec.glow, ei: 1.2 },
    rope: { color: 0x8a7248, r: 0.9, m: 0.0 },
    horn: { color: 0x2a221c, r: 0.72, m: 0.05 },
    glass: { color: 0xa8d8ff, basic: true, transparent: true, opacity: 0.6 },
    skin: { color: 0x8a8070, r: 0.8, m: 0 },
    skin2: { color: 0x6e6658, r: 0.8, m: 0 },
    hair: { color: 0x8a8070, r: 0.85, m: 0 },
    cape: { color: spec.cloth, r: 0.92, m: 0.0, side: 2 },
  };
}

function buildDemonDefs(spec) {
  const boss = spec.race === 'boss';
  const skin = boss ? 0x3a2422 : 0x8a2c24;
  const armor = boss ? 0x1e1a20 : 0x2e2a2c;
  return {
    skin: { color: skin, r: 0.6, m: 0.05 },
    skin2: { color: darken(skin, 0.68), r: 0.64, m: 0.05 },
    hair: { color: 0x1a1210, r: 0.9, m: 0.0 },
    cloth: { color: spec.cloth, r: 0.92, m: 0.0, side: 2 },
    cloth2: { color: spec.cloth2, r: 0.9, m: 0.0, side: 2 },
    leather: { color: 0x2a1c18, r: 0.78, m: 0.03 },
    leather2: { color: 0x1a1210, r: 0.82, m: 0.03 },
    metal: { color: 0x6a6a72, r: 0.4, m: 0.66 },
    metal2: { color: 0x34343a, r: 0.45, m: 0.62 },
    armor: { color: armor, r: 0.4, m: 0.66 },
    armor2: { color: darken(armor, 0.6), r: 0.46, m: 0.6 },
    accent: { color: 0xc9862a, r: 0.42, m: 0.62 },
    horn: { color: 0x2c221c, r: 0.68, m: 0.05 },
    wood: { color: 0x4a3424, r: 0.86, m: 0.0 },
    wood2: { color: 0x2a1e16, r: 0.88, m: 0.0 },
    boot: { color: 0x1c1512, r: 0.78, m: 0.03 },
    eye: { color: 0x0a0808, r: 0.9, m: 0.0 },
    dark: { color: 0x0a0808, r: 0.95, m: 0.0 },
    cape: { color: spec.cloth, r: 0.92, m: 0.0, side: 2 },
    glow: { color: spec.glow, basic: true },
    glass: { color: 0xa8d8ff, basic: true, transparent: true, opacity: 0.6 },
    bone: { color: 0xb8b0a0, r: 0.72, m: 0.0 },
    bone2: { color: 0x8a8474, r: 0.78, m: 0.0 },
    rust: { color: 0x5a3e2c, r: 0.72, m: 0.36 },
    lava: { color: spec.glow, basic: true },
    lavaS: { color: spec.glow, r: 0.36, m: 0.2, e: spec.glow, ei: boss ? 2.2 : 1.4 },
    ember: { color: 0xffc060, basic: true },
    rope: { color: 0x6a5838, r: 0.9, m: 0.0 },
  };
}

/* ════════════════════════════════════════════════════════════════════════════
   2. 22본 스켈레톤(뼈대) — 자연 키 1.88 기준
   ════════════════════════════════════════════════════════════════════════════ */

const BONE_DEFS = [
  // [이름, 부모, 위치, rest 회전(x,y,z)]
  ['pelvis', null, [0, 0.955, 0], [0, 0, 0]],
  ['spine', 'pelvis', [0, 0.135, 0], [0, 0, 0]],
  ['chest', 'spine', [0, 0.17, 0.005], [0, 0, 0]],
  ['neck', 'chest', [0, 0.325, 0], [0, 0, 0]],
  ['head', 'neck', [0, 0.07, 0.007], [0, 0, 0]],
  ['shoulderL', 'chest', [0.115, 0.295, -0.005], [0, 0, 0]],
  ['shoulderR', 'chest', [-0.115, 0.295, -0.005], [0, 0, 0]],
  ['upperArmL', 'shoulderL', [0.10, -0.055, 0.005], [0, 0, 0.1]],
  ['upperArmR', 'shoulderR', [-0.10, -0.055, 0.005], [0, 0, -0.1]],
  ['forearmL', 'upperArmL', [0, -0.30, 0], [-0.14, 0, 0]],
  ['forearmR', 'upperArmR', [0, -0.30, 0], [-0.14, 0, 0]],
  ['handL', 'forearmL', [0, -0.275, 0], [0, 0, 0]],
  ['handR', 'forearmR', [0, -0.275, 0], [0, 0, 0]],
  ['thighL', 'pelvis', [0.105, -0.015, 0], [0, 0, 0]],
  ['thighR', 'pelvis', [-0.105, -0.015, 0], [0, 0, 0]],
  ['shinL', 'thighL', [0, -0.44, 0], [0, 0, 0]],
  ['shinR', 'thighR', [0, -0.44, 0], [0, 0, 0]],
  ['footL', 'shinL', [0, -0.385, 0], [0, 0, 0]],
  ['footR', 'shinR', [0, -0.385, 0], [0, 0, 0]],
  ['cape1', 'chest', [0, 0.27, -0.165], [0.05, 0, 0]],
  ['cape2', 'cape1', [0, -0.30, 0], [0.02, 0, 0]],
  ['cape3', 'cape2', [0, -0.30, 0], [0, 0, 0]],
];

function buildSkeleton22(THREE, parent) {
  const rigRoot = new THREE.Group();
  rigRoot.name = 'Actors3D_RigRoot';
  parent.add(rigRoot);
  const bones = {};
  const BoneCtor = typeof THREE.Bone === 'function' ? THREE.Bone : THREE.Object3D;
  for (let i = 0; i < BONE_DEFS.length; i += 1) {
    const d = BONE_DEFS[i];
    const b = new BoneCtor();
    b.name = d[0];
    b.position.set(d[2][0], d[2][1], d[2][2]);
    b.rotation.set(d[3][0], d[3][1], d[3][2]);
    b.userData.actor3DRest = [d[3][0], d[3][1], d[3][2]];
    bones[d[0]] = b;
    if (d[1]) bones[d[1]].add(b); else rigRoot.add(b);
  }
  rigRoot.updateMatrixWorld(true);
  return { rigRoot, bones };
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 인체 기본 파츠 · 공통 장비 빌더
   ════════════════════════════════════════════════════════════════════════════ */

function addCape(THREE, B, M, matKey, opt = {}) {
  const w = opt.w || 0.46, len = opt.len || 0.30;
  const segs = [B.cape1, B.cape2, B.cape3];
  for (let i = 0; i < 3; i += 1) {
    const ww = w * (1 - i * 0.1);
    P(THREE, segs[i], G.box(THREE, ww, len * 1.06, 0.022), M[matKey], 0, -len * 0.5, -0.012 * i, 0, 0, 0, 1, 1, 1);
  }
  if (opt.clasp !== false) {
    P(THREE, B.chest, G.box(THREE, 0.15, 0.05, 0.05), M[(opt.claspMat || 'accent')], 0, 0.302, -0.135);
    P(THREE, B.chest, G.box(THREE, 0.10, 0.40, 0.03), M[matKey], 0, 0.12, -0.12); // 등 망토 뿌리
  }
}

function addWingCape(THREE, B, M, matKey) {
  // 악마/보스 — 갈라진 날개막(망토 3본을 측면 날개로)
  P(THREE, B.cape1, G.box(THREE, 0.52, 0.46, 0.02), M[matKey], 0.27, 0.04, -0.02, 0, 0, 0.55);
  P(THREE, B.cape1, G.box(THREE, 0.52, 0.46, 0.02), M[matKey], -0.27, 0.04, -0.02, 0, 0, -0.55);
  P(THREE, B.cape2, G.box(THREE, 0.44, 0.42, 0.02), M[matKey], 0.20, -0.16, -0.03, 0, 0, 0.25);
  P(THREE, B.cape2, G.box(THREE, 0.44, 0.42, 0.02), M[matKey], -0.20, -0.16, -0.03, 0, 0, -0.25);
  P(THREE, B.chest, G.box(THREE, 0.08, 0.08, 0.06), M.horn, 0.08, 0.26, -0.14);
  P(THREE, B.chest, G.box(THREE, 0.08, 0.08, 0.06), M.horn, -0.08, 0.26, -0.14);
}

function addHairShort(THREE, B, M, matKey) {
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.102, 12, 8), M[matKey], 0, 0.172, -0.022, 0, 0, 0, 1.0, 0.78, 0.98);
  P(THREE, h, G.sph(THREE, 0.085, 8, 6), M[matKey], 0, 0.10, -0.045, 0, 0, 0, 1.06, 1.0, 0.72);
}
function addHairLong(THREE, B, M, matKey) {
  addHairShort(THREE, B, M, matKey);
  const h = B.head;
  P(THREE, h, G.cyl(THREE, 0.088, 0.066, 0.34, 8), M[matKey], 0, -0.04, -0.052, 0.14, 0, 0, 1, 1, 0.58);
  P(THREE, h, G.sph(THREE, 0.06, 7, 5), M[matKey], 0, -0.20, -0.075, 0.14, 0, 0, 1.15, 0.7, 0.6);
}
function addBeard(THREE, B, M, matKey) {
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.06, 8, 6), M[matKey], 0, 0.035, 0.055, 0, 0, 0, 0.95, 0.95, 0.72);
  P(THREE, h, G.cone(THREE, 0.045, 0.11, 6), M[matKey], 0, -0.005, 0.075, 0.25, 0, 0, 1, 1, 0.7);
}
function addHood(THREE, B, M, matKey) {
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.108, 12, 8), M[matKey], 0, 0.15, -0.048, 0, 0, 0, 1.12, 1.16, 1.0);
  P(THREE, h, G.cone(THREE, 0.115, 0.28, 8), M[matKey], 0, 0.2, -0.1, -0.55, 0, 0, 1, 1, 0.8);
  P(THREE, B.chest, G.cyl(THREE, 0.165, 0.21, 0.13, 9), M[matKey], 0, 0.31, -0.015, 0, 0, 0, 1, 1, 0.8); // 어깨 망토
}
function addMask(THREE, B, M, matKey) {
  P(THREE, B.head, G.box(THREE, 0.15, 0.075, 0.09), M[matKey], 0, 0.07, 0.04);
}
function addCap(THREE, B, M, matKey) {
  P(THREE, B.head, G.cyl(THREE, 0.115, 0.105, 0.07, 10), M[matKey], 0, 0.21, 0.005, 0, 0, 0, 1, 1, 1.05);
  P(THREE, B.head, G.box(THREE, 0.14, 0.02, 0.09), M[matKey], 0, 0.18, 0.09);
}
function addHelm(THREE, B, M, type, look = {}) {
  const h = B.head;
  if (type === 'none') return;
  if (type === 'open') {
    // 이마·관자만 감싸는 반개방 투구(수염·얼굴 보임)
    P(THREE, h, G.sph(THREE, 0.105, 12, 8), M.metal, 0, 0.185, -0.028, 0, 0, 0, 1.02, 0.76, 1.0);
    P(THREE, h, G.box(THREE, 0.24, 0.045, 0.03), M.accent, 0, 0.185, 0.085);
    for (const s of [-1, 1]) P(THREE, h, G.box(THREE, 0.03, 0.13, 0.09), M.metal, s * 0.103, 0.11, 0.015);
    if (look.beard) addBeard(THREE, B, M, 'hair');
    else addHairShort(THREE, B, M, 'hair');
    return;
  }
  if (type === 'kettle') {
    P(THREE, h, G.sph(THREE, 0.106, 12, 8), M.metal, 0, 0.19, 0, 0, 0, 0, 1.03, 0.8, 1.06);
    P(THREE, h, G.cyl(THREE, 0.175, 0.175, 0.02, 14), M.metal2, 0, 0.152, 0, 0, 0, 0, 1, 1, 1.06);
    P(THREE, h, G.box(THREE, 0.032, 0.095, 0.03), M.metal, 0, 0.105, 0.098);
    if (look.plume) P(THREE, h, G.cone(THREE, 0.038, 0.22, 6), M.cloth, 0, 0.29, -0.04, -0.3, 0, 0);
    return;
  }
  // knight — 밀폐형 기사 투구 + 관모
  P(THREE, h, G.sph(THREE, 0.106, 12, 8), M.metal, 0, 0.165, -0.005, 0, 0, 0, 1.02, 1.08, 1.05);
  P(THREE, h, G.box(THREE, 0.14, 0.022, 0.03), M.dark, 0, 0.128, 0.098); // 시야 틈
  P(THREE, h, G.box(THREE, 0.035, 0.12, 0.025), M.metal2, 0, 0.095, 0.1); // 코가드
  P(THREE, h, G.box(THREE, 0.035, 0.16, 0.3), M.accent, 0, 0.28, -0.02); // 관모
  for (const s of [-1, 1]) P(THREE, h, G.box(THREE, 0.02, 0.09, 0.14), M.metal2, s * 0.105, 0.10, 0.0);
}

/* ── 무기/방패 ─────────────────────────────────────────── */

function addSword(THREE, hand, M, opt = {}) {
  const g = new THREE.Group();
  g.name = 'Weapon_Sword';
  hand.add(g);
  const bw = opt.bw || 0.06, bl = opt.bl || 0.76;
  const bladeMat = M[opt.blade || 'metal'], guardMat = M[opt.guard || 'accent'];
  P(THREE, g, G.cyl(THREE, 0.021, 0.023, 0.16, 6), M.leather2, 0, 0.01, 0);
  P(THREE, g, G.sph(THREE, 0.03, 6, 5), guardMat, 0, 0.1, 0);
  P(THREE, g, G.box(THREE, opt.gw || bw * 3.0, 0.034, 0.045), guardMat, 0, -0.085, 0);
  P(THREE, g, G.box(THREE, bw, bl, 0.017), bladeMat, 0, -(0.1 + bl * 0.5), 0);
  P(THREE, g, G.cone(THREE, bw * 0.5, 0.12, 4), bladeMat, 0, -(0.1 + bl + 0.05), 0, 0, 0, Math.PI);
  return g;
}
function addDagger(THREE, hand, M, opt = {}) {
  const g = new THREE.Group(); hand.add(g);
  const bw = 0.042, bl = 0.34;
  P(THREE, g, G.cyl(THREE, 0.017, 0.018, 0.12, 6), M.leather2, 0, 0.0, 0);
  P(THREE, g, G.box(THREE, 0.11, 0.026, 0.036), M.accent, 0, -0.062, 0);
  P(THREE, g, G.box(THREE, bw, bl, 0.013), M[opt.blade || 'metal'], 0, -(0.07 + bl * 0.5), 0);
  P(THREE, g, G.cone(THREE, bw * 0.5, 0.07, 4), M[opt.blade || 'metal'], 0, -(0.07 + bl + 0.028), 0, 0, 0, Math.PI);
  return g;
}
function addAxe(THREE, hand, M, opt = {}) {
  const g = new THREE.Group(); g.name = 'Weapon_Axe'; hand.add(g);
  const shaftLen = opt.shaft || 1.9, headY = opt.headY || 1.05;
  const shaftR = opt.r || 0.035;
  P(THREE, g, G.cyl(THREE, shaftR * 0.9, shaftR, shaftLen, 7), M[opt.shaftMat || 'wood2'], 0, shaftLen * 0.5 - 0.55, 0);
  const matHead = M[opt.blade || 'metal'];
  const edge = M[opt.edge || 'lava'];
  // 양날 도끼 머리
  P(THREE, g, G.box(THREE, 0.16, 0.26, 0.1), M[opt.collar || 'metal2'], 0, headY, 0);
  for (const s of [-1, 1]) {
    P(THREE, g, G.cone(THREE, 0.22, 0.42, 4), matHead, s * 0.3, headY, 0, 0, 0, s * Math.PI * 0.5, 1, 1, 0.28);
    P(THREE, g, G.box(THREE, 0.03, 0.42, 0.05), edge, s * 0.49, headY, 0);
    if (opt.spike) P(THREE, g, G.cone(THREE, 0.05, 0.24, 5), M.horn, s * 0.1, headY + 0.2, 0, 0, 0, s * -0.5);
  }
  P(THREE, g, G.cone(THREE, 0.06, 0.28, 5), M[opt.collar || 'metal2'], 0, headY + 0.3, 0);
  return g;
}
function addHammer(THREE, hand, M) {
  const g = new THREE.Group(); hand.add(g);
  P(THREE, g, G.cyl(THREE, 0.022, 0.026, 0.62, 6), M.wood, 0, 0.08, 0);
  P(THREE, g, G.box(THREE, 0.24, 0.14, 0.14), M.metal, 0, 0.42, 0);
  P(THREE, g, G.box(THREE, 0.05, 0.15, 0.15), M.metal2, 0, 0.42, 0);
  return g;
}
function addStaff(THREE, hand, M, opt = {}) {
  const g = new THREE.Group(); g.name = 'Weapon_Staff'; hand.add(g);
  P(THREE, g, G.cyl(THREE, 0.02, 0.026, 1.72, 7), M[opt.wood || 'wood'], 0, 0.28, 0);
  P(THREE, g, G.torus(THREE, 0.075, 0.016, 5, 10), M.accent, 0, 1.18, 0, Math.PI * 0.5, 0, 0);
  const orb = P(THREE, g, G.octa(THREE, 0.085), M[opt.orb || 'glow'], 0, 1.2, 0.01);
  orb.name = 'Staff_Orb';
  P(THREE, g, G.cone(THREE, 0.06, 0.16, 5), M.accent, 0, 1.32, 0);
  return { group: g, orb };
}
function addSpear(THREE, hand, M, opt = {}) {
  const g = new THREE.Group(); hand.add(g);
  P(THREE, g, G.cyl(THREE, 0.021, 0.024, 2.0, 7), M[opt.shaft || 'wood'], 0, 0.35, 0);
  P(THREE, g, G.cone(THREE, 0.065, 0.34, 4), M.metal, 0, 1.5, 0);
  P(THREE, g, G.box(THREE, 0.03, 0.03, 0.18), M.accent, 0, 1.3, 0);
  return g;
}
function addShield(THREE, B, M, type, opt = {}) {
  const f = B.forearmL;
  const g = new THREE.Group(); g.name = 'Shield'; g.position.set(0.02, -0.17, 0.075); f.add(g);
  if (type === 'round') {
    P(THREE, g, G.cyl(THREE, 0.29, 0.29, 0.045, 16), M[opt.face || 'wood'], 0, 0, 0, Math.PI / 2, 0, 0);
    P(THREE, g, G.torus(THREE, 0.29, 0.022, 5, 16), M.metal2, 0, 0, 0, 0, 0, 0);
    P(THREE, g, G.sph(THREE, 0.075, 8, 6), M.metal, 0, 0, 0.035, 0, 0, 0, 1, 1, 0.7);
  } else if (type === 'kite') {
    P(THREE, g, G.sph(THREE, 0.26, 10, 8), M[opt.face || 'metal'], 0, -0.02, 0, 0, 0, 0, 0.95, 1.45, 0.16);
    P(THREE, g, G.torus(THREE, 0.25, 0.018, 5, 14), M.accent, 0, -0.02, 0, 0, 0, 0, 0.95, 1.45, 0.4);
    P(THREE, g, G.sph(THREE, 0.08, 8, 6), M.accent, 0, 0.02, 0.06, 0, 0, 0, 1, 1.4, 0.5);
  } else {
    // tower — 큰 기사단 방패
    P(THREE, g, G.box(THREE, 0.44, 0.66, 0.055), M[opt.face || 'metal2'], 0, -0.04, 0);
    P(THREE, g, G.box(THREE, 0.34, 0.54, 0.02), M[opt.trim || 'cloth'], 0, -0.04, 0.034);
    P(THREE, g, G.sph(THREE, 0.07, 8, 6), M.accent, 0, 0.0, 0.05, 0, 0, 0, 1, 1.2, 0.6);
  }
  return g;
}
function addQuiver(THREE, B, M, opt = {}) {
  const g = new THREE.Group(); g.position.set(0.12, 0.24, -0.17); g.rotation.set(-0.12, 0, 0.32); B.chest.add(g);
  P(THREE, g, G.cyl(THREE, 0.055, 0.048, 0.42, 8), M[opt.mat || 'leather'], 0, -0.08, 0);
  P(THREE, g, G.torus(THREE, 0.056, 0.012, 5, 10), M.accent, 0, 0.13, 0);
  for (let i = 0; i < 3; i += 1) {
    const ox = (i - 1) * 0.03;
    P(THREE, g, G.cyl(THREE, 0.008, 0.008, 0.34, 5), M.wood, ox, 0.24, 0);
    P(THREE, g, G.cone(THREE, 0.02, 0.07, 4), M.cloth2, ox, 0.41, 0, 0, 0, 0, 1, 1, 0.5);
  }
  return g;
}
function addBow(THREE, B, M, opt = {}) {
  const hand = B.handL;
  const g = new THREE.Group(); g.name = 'Weapon_Bow'; g.position.set(0.0, -0.04, 0.04); hand.add(g);
  // 활몸 — Torus 호(반지름 0.55 · 1.9rad)를 YZ 평면에 세워 위아래 팔이 +Z 로 굽게
  const R = 0.55, arc = 1.9;
  const limb = P(THREE, g, G.torus(THREE, R, 0.016, 5, 14, arc), M[opt.mat || 'wood'], 0, 0, R, 0, 0, 0, 1, 1, 1);
  limb.rotation.order = 'YXZ';
  limb.rotation.set(0, Math.PI / 2, -arc / 2);
  // 손잡이(그립) 감개
  P(THREE, g, G.cyl(THREE, 0.026, 0.026, 0.17, 7), M.leather2, 0, 0, 0.01);
  P(THREE, g, G.torus(THREE, 0.028, 0.008, 5, 8), M.accent, 0, 0.07, 0.01, Math.PI / 2, 0, 0);
  P(THREE, g, G.torus(THREE, 0.028, 0.008, 5, 8), M.accent, 0, -0.07, 0.01, Math.PI / 2, 0, 0);
  // 활시위 — 두 팔 끝(±R·sin(arc/2), z=R-R·cos(arc/2)) 을 잇는 세로 현
  const tipY = R * Math.sin(arc / 2), tipZ = R - R * Math.cos(arc / 2);
  P(THREE, g, G.cyl(THREE, 0.0045, 0.0045, tipY * 2, 4), M.cloth2, 0, 0, tipZ);
  return g;
}
function addApron(THREE, B, M) {
  P(THREE, B.spine, G.box(THREE, 0.25, 0.36, 0.028), M.leather, 0, -0.08, 0.095);
  P(THREE, B.pelvis, G.box(THREE, 0.27, 0.3, 0.028), M.leather, 0, -0.17, 0.1, 0.08, 0, 0);
  P(THREE, B.chest, G.box(THREE, 0.035, 0.26, 0.03), M.leather2, 0.07, 0.2, 0.105, 0, 0, 0.12);
  P(THREE, B.chest, G.box(THREE, 0.035, 0.26, 0.03), M.leather2, -0.07, 0.2, 0.105, 0, 0, -0.12);
  P(THREE, B.pelvis, G.box(THREE, 0.1, 0.1, 0.03), M.metal2, 0, 0.03, 0.12); // 앞치마 주머니
}
function addPotionBelt(THREE, B, M) {
  const cols = ['potionR', 'potionG', 'potionB', 'potionY'];
  for (let i = 0; i < 4; i += 1) {
    const x = -0.13 + i * 0.085;
    P(THREE, B.pelvis, G.sph(THREE, 0.032, 7, 5), M[cols[i]], x, -0.01, 0.125 + (i % 2) * 0.022, 0, 0, 0, 1, 1.25, 1);
    P(THREE, B.pelvis, G.cyl(THREE, 0.013, 0.016, 0.035, 5), M.wood2, x, 0.035, 0.125 + (i % 2) * 0.022);
  }
  P(THREE, B.pelvis, G.box(THREE, 0.33, 0.035, 0.035), M.leather2, 0, 0.055, 0.115);
}
function addBackpack(THREE, B, M) {
  const g = new THREE.Group(); g.position.set(0, 0.17, -0.19); B.chest.add(g);
  P(THREE, g, G.box(THREE, 0.34, 0.42, 0.2), M.leather, 0, 0, 0);
  P(THREE, g, G.box(THREE, 0.36, 0.06, 0.22), M.leather2, 0, 0.12, 0.0);
  P(THREE, g, G.cyl(THREE, 0.07, 0.07, 0.38, 8), M.cloth, 0, 0.27, 0.02, 0, 0, Math.PI / 2);
  P(THREE, g, G.sph(THREE, 0.09, 8, 6), M.rope, 0.14, -0.16, 0.03);
  P(THREE, g, G.sph(THREE, 0.075, 8, 6), M.cloth2, -0.15, -0.18, 0.02);
  return g;
}
function addRobeSkirt(THREE, B, M, matKey, opt = {}) {
  P(THREE, B.pelvis, G.cyl(THREE, 0.155, 0.27, 0.66, 12, true), M[matKey], 0, -0.32, 0, 0, 0, 0, 1, 1, 0.85);
  P(THREE, B.pelvis, G.torus(THREE, 0.268, 0.02, 5, 14), M[(opt.trim || 'accent')], 0, -0.645, 0, Math.PI / 2, 0, 0, 1, 0.85, 1);
  P(THREE, B.pelvis, G.box(THREE, 0.05, 0.62, 0.02), M[(opt.trim || 'accent')], 0, -0.32, 0.215, -0.12, 0, 0);
}
function addArmorPlates(THREE, B, M, opt = {}) {
  const metal = M[opt.metal || 'metal'], trim = M[opt.trim || 'accent'];
  // 가슴 갑옷(흉갑) — 기본 몸통 위에 덧입힘
  P(THREE, B.chest, G.cyl(THREE, 0.182, 0.132, 0.275, 10), metal, 0, 0.165, 0.006, 0, 0, 0, 1.02, 1, 0.68);
  P(THREE, B.chest, G.sph(THREE, 0.162, 10, 6), metal, 0, 0.29, 0, 0, 0, 0, 1.1, 0.44, 0.66);
  // 흉갑 문양/띠
  P(THREE, B.chest, G.box(THREE, 0.05, 0.24, 0.03), trim, 0, 0.17, 0.115);
  P(THREE, B.spine, G.cyl(THREE, 0.13, 0.136, 0.045, 10), M.leather, 0, 0.01, 0, 0, 0, 0, 1, 1, 0.7); // 허리 벨트
  // 견갑(양쪽)
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    P(THREE, B['shoulder' + side], G.sph(THREE, 0.105, 9, 6), metal, s * 0.02, 0.01, 0, 0, 0, s * -0.25, 1.05, 0.78, 0.95);
    P(THREE, B['shoulder' + side], G.torus(THREE, 0.098, 0.014, 5, 10), trim, s * 0.02, -0.025, 0, Math.PI / 2, 0, 0, 1, 0.95, 1);
    // 팔뚝·정강이
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.05, 0.043, 0.17, 8), metal, 0, -0.17, 0);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.06, 0.05, 0.24, 8), metal, 0, -0.24, 0.01);
    P(THREE, B['shin' + side], G.sph(THREE, 0.06, 7, 5), metal, 0, 0.0, 0.02, 0, 0, 0, 1, 0.9, 1.05);
  }
  // 허리 터셋(가죽/금속 스커트)
  P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.185, 0.2, 10, true), M[opt.tasset || 'leather'], 0, -0.09, 0, 0, 0, 0, 1, 1, 0.78);
  P(THREE, B.pelvis, G.box(THREE, 0.14, 0.2, 0.03), metal, 0, -0.1, 0.12, 0.1, 0, 0);
}

/* ════════════════════════════════════════════════════════════════════════════
   4. 인간형 조립 (6.5~7등신)
   ════════════════════════════════════════════════════════════════════════════ */

function addHumanBody(THREE, B, M, cfg) {
  const S = cfg.sex === 'F' ? 0.93 : 1;
  // 골반·허리·흉곽
  P(THREE, B.pelvis, G.cyl(THREE, 0.14 * S, 0.15 * S, 0.15, 8), M[cfg.pants || 'leather2'], 0, -0.005, 0, 0, 0, 0, 1, 1, 0.72);
  P(THREE, B.spine, G.cyl(THREE, 0.118 * S, 0.122 * S, 0.17, 8), M[cfg.top || 'cloth'], 0, 0.085, 0, 0, 0, 0, 1, 1, 0.68);
  P(THREE, B.chest, G.cyl(THREE, 0.172 * S, 0.126 * S, 0.27, 10), M[cfg.top || 'cloth'], 0, 0.165, 0.005, 0, 0, 0, 1, 1, 0.66);
  P(THREE, B.chest, G.sph(THREE, 0.155, 10, 6), M[cfg.top || 'cloth'], 0, 0.285, 0, 0, 0, 0, 1.08 * S, 0.42, 0.64);
  P(THREE, B.pelvis, G.cyl(THREE, 0.148 * S, 0.15 * S, 0.045, 10), M.leather, 0, 0.065, 0, 0, 0, 0, 1, 1, 0.74);
  P(THREE, B.pelvis, G.box(THREE, 0.06, 0.055, 0.03), M.accent, 0, 0.065, 0.11);
  // 목·머리
  P(THREE, B.neck, G.cyl(THREE, 0.04, 0.046, 0.11, 8), M.skin, 0, 0.04, 0);
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.104, 12, 9), M.skin, 0, 0.12, 0.008, 0, 0, 0, 0.9, 1.14, 0.98);
  P(THREE, h, G.sph(THREE, 0.071, 8, 6), M.skin, 0, 0.06, 0.028, 0, 0, 0, 0.92, 0.82, 0.92);
  P(THREE, h, G.cone(THREE, 0.018, 0.055, 5), M.skin2, 0, 0.105, 0.098, Math.PI * 0.5, 0, 0, 1, 1, 0.9);
  for (const s of [-1, 1]) {
    P(THREE, h, G.sph(THREE, 0.0125, 6, 5), M.eye, s * 0.033, 0.132, 0.086, 0, 0, 0, 1, 0.8, 0.6);
    P(THREE, h, G.box(THREE, 0.036, 0.009, 0.012), M.hair, s * 0.033, 0.154, 0.089, 0, 0, s * -0.12);
    P(THREE, h, G.sph(THREE, 0.02, 5, 4), M.skin, s * 0.088, 0.12, 0.01, 0, 0, 0, 0.5, 1, 0.7);
  }
  // 팔
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    P(THREE, B['shoulder' + side], G.sph(THREE, 0.07 * S, 8, 6), M[cfg.sleeve || cfg.top || 'cloth'], sx * 0.025, 0, 0, 0, 0, 0, 1, 0.9, 0.95);
    P(THREE, B['upperArm' + side], G.cyl(THREE, 0.052 * S, 0.044 * S, 0.27, 8), M[cfg.sleeve || cfg.top || 'cloth'], 0, -0.145, 0);
    P(THREE, B['forearm' + side], G.sph(THREE, 0.043 * S, 7, 5), M[cfg.sleeve || cfg.top || 'cloth'], 0, 0, 0);
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.044 * S, 0.034 * S, 0.25, 8), M[cfg.forearm || cfg.sleeve || cfg.top || 'cloth'], 0, -0.14, 0);
    P(THREE, B['hand' + side], G.sph(THREE, 0.046, 7, 5), M[cfg.hand || 'skin'], 0, -0.03, 0.005, 0, 0, 0, 0.85, 1.1, 1.0);
  }
  // 다리
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    P(THREE, B['thigh' + side], G.sph(THREE, 0.08 * S, 8, 6), M[cfg.pants || 'leather2'], sx * -0.005, -0.01, 0, 0, 0, 0, 1, 1, 0.95);
    P(THREE, B['thigh' + side], G.cyl(THREE, 0.076 * S, 0.056 * S, 0.42, 8), M[cfg.pants || 'leather2'], 0, -0.22, 0, 0, 0, 0, 1, 1, 0.95);
    P(THREE, B['shin' + side], G.sph(THREE, 0.056 * S, 7, 5), M[cfg.pants || 'leather2'], 0, 0, 0.005, 0, 0, 0, 1, 0.95, 1);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.055 * S, 0.042 * S, 0.37, 8), M[cfg.greave || cfg.pants || 'leather2'], 0, -0.195, 0);
    P(THREE, B['foot' + side], G.box(THREE, 0.105 * S, 0.085, 0.25), M[cfg.boots || 'boot'], 0, -0.075, 0.055);
    P(THREE, B['foot' + side], G.sph(THREE, 0.06 * S, 7, 5), M[cfg.boots || 'boot'], 0, -0.035, 0.07, 0, 0, 0, 0.9, 0.75, 1.6);
  }
}

function buildHuman(THREE, B, mats, spec, seed) {
  const cls = spec.cls;
  const look = spec;
  let attackStyle = 'melee';
  let hasStaffOrb = null;
  let props = {};

  if (cls === 'warrior') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'leather', pants: 'cloth2', greave: 'metal', boots: 'boot' });
    addArmorPlates(THREE, B, mats, { metal: 'metal', trim: 'accent', tasset: 'cloth2' });
    addHelm(THREE, B, mats, spec.helm || 'knight', spec);
    addCape(THREE, B, mats, 'cape', { w: 0.48, len: 0.31 });
    const sw = addSword(THREE, B.handR, mats, { bw: 0.072, bl: 0.92, gw: 0.22, blade: 'metal', guard: 'accent' });
    addShield(THREE, B, mats, 'kite', { face: 'metal2' });
    props.sword = sw;
  } else if (cls === 'korban') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'metal', forearm: 'metal', pants: 'cloth2', greave: 'metal', boots: 'boot' });
    addArmorPlates(THREE, B, mats, { metal: 'metal', trim: 'accent', tasset: 'cloth' });
    addHelm(THREE, B, mats, 'open', spec);
    addCape(THREE, B, mats, 'cape', { w: 0.56, len: 0.34 });
    addSword(THREE, B.handR, mats, { bw: 0.08, bl: 0.98, gw: 0.24, blade: 'metal', guard: 'accent' });
    addShield(THREE, B, mats, 'kite', { face: 'metal', trim: 'cloth' });
  } else if (cls === 'knight_spear') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'metal', forearm: 'metal', pants: 'cloth2', greave: 'metal', boots: 'boot' });
    addArmorPlates(THREE, B, mats, { metal: 'metal', trim: 'accent', tasset: 'cloth' });
    addHelm(THREE, B, mats, 'knight', spec);
    addCape(THREE, B, mats, 'cape', { w: 0.5, len: 0.32 });
    addSpear(THREE, B.handR, mats, { shaft: 'wood' });
    addShield(THREE, B, mats, 'kite', { face: 'metal2' });
  } else if (cls === 'paladin') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'metal', forearm: 'metal', pants: 'cloth2', greave: 'metal', boots: 'boot' });
    addArmorPlates(THREE, B, mats, { metal: 'metal', trim: 'accent', tasset: 'cloth' });
    addHelm(THREE, B, mats, 'open', spec);
    addCape(THREE, B, mats, 'cape', { w: 0.54, len: 0.34 });
    addSword(THREE, B.handR, mats, { bw: 0.07, bl: 0.9, gw: 0.22, blade: 'metal', guard: 'accent' });
    addShield(THREE, B, mats, 'tower', { face: 'metal', trim: 'cloth' });
  } else if (cls === 'guard') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'leather', forearm: 'metal', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    // 가슴 흉갑 + 문장
    P(THREE, B.chest, G.cyl(THREE, 0.178, 0.13, 0.26, 10), mats.metal, 0, 0.165, 0.005, 0, 0, 0, 1.0, 1, 0.67);
    P(THREE, B.chest, G.box(THREE, 0.16, 0.2, 0.03), mats.cloth, 0, 0.16, 0.11);
    P(THREE, B.chest, G.sph(THREE, 0.05, 8, 5), mats.accent, 0, 0.19, 0.128, 0, 0, 0, 1, 1.1, 0.5);
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.1, 9, 6), mats.metal, (side === 'L' ? 1 : -1) * 0.03, 0.015, 0, 0, 0, (side === 'L' ? 1 : -1) * -0.25, 1.05, 0.75, 0.95);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.05, 0.043, 0.16, 8), mats.metal, 0, -0.17, 0);
      P(THREE, B['shin' + side], G.cyl(THREE, 0.058, 0.047, 0.22, 8), mats.leather2, 0, -0.24, 0.01);
    }
    P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.19, 0.22, 10, true), mats.cloth, 0, -0.1, 0, 0, 0, 0, 1, 1, 0.78);
    addHelm(THREE, B, mats, 'kettle', spec);
    addSpear(THREE, B.handR, mats, { shaft: 'wood' });
    addShield(THREE, B, mats, 'kite', { face: 'cloth', trim: 'accent' });
  } else if (cls === 'ranger') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'leather', sleeve: 'leather', forearm: 'leather2', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    // 가슴 가죽흉갑 + 어깨 망토 + 후드
    P(THREE, B.chest, G.cyl(THREE, 0.176, 0.13, 0.25, 10), mats.leather, 0, 0.17, 0.005, 0, 0, 0, 1.0, 1, 0.68);
    P(THREE, B.chest, G.box(THREE, 0.035, 0.42, 0.03), mats.leather2, 0.02, 0.16, 0.108, 0, 0, 0.62); // 크로스 벨트
    P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.168, 0.14, 10, true), mats.cloth, 0, -0.05, 0, 0, 0, 0, 1, 1, 0.76);
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.085, 8, 6), mats.leather, (side === 'L' ? 1 : -1) * 0.025, 0.005, 0, 0, 0, 0, 1.05, 0.8, 0.95);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.048, 0.04, 0.16, 8), mats.leather, 0, -0.17, 0);
      P(THREE, B['shin' + side], G.cyl(THREE, 0.058, 0.047, 0.2, 8), mats.leather, 0, -0.25, 0.01);
      P(THREE, B['thigh' + side], G.box(THREE, 0.07, 0.16, 0.09), mats.leather, 0, -0.2, 0.06);
    }
    if (spec.hood) addHood(THREE, B, mats, 'cape');
    else addHairShort(THREE, B, mats, 'hair');
    if (spec.hood && spec.longHair) {
      // 후드 아래로 흘러내리는 머리채
      P(THREE, B.head, G.cyl(THREE, 0.075, 0.055, 0.3, 7), mats.hair, 0, -0.02, -0.03, 0.16, 0, 0, 1, 1, 0.6);
    }
    addCape(THREE, B, mats, 'cape', { w: 0.48, len: 0.3, claspMat: 'leather' });
    addBow(THREE, B, mats, { mat: 'wood' });
    addQuiver(THREE, B, mats, { mat: 'leather' });
    addDagger(THREE, B.handR, mats, { blade: 'metal' });
    attackStyle = 'bow';
  } else if (cls === 'mage') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'cloth', pants: 'cloth2', greave: 'cloth2', boots: 'boot' });
    // 로브 상의 + 소매 + 망토 + 띠
    P(THREE, B.chest, G.cyl(THREE, 0.182, 0.136, 0.27, 10), mats.cloth, 0, 0.165, 0.005, 0, 0, 0, 1.0, 1, 0.7);
    P(THREE, B.chest, G.sph(THREE, 0.165, 10, 6), mats.cloth, 0, 0.29, 0, 0, 0, 0, 1.08, 0.44, 0.68);
    P(THREE, B.chest, G.box(THREE, 0.04, 0.4, 0.03), mats.cloth2, 0, 0.16, 0.115, 0, 0, 0.0);
    P(THREE, B.chest, G.torus(THREE, 0.065, 0.016, 5, 10), mats.cloth2, 0, 0.3, 0.09, Math.PI * 0.46, 0, 0); // 목 장식
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.088, 8, 6), mats.cloth, (side === 'L' ? 1 : -1) * 0.025, 0.01, 0, 0, 0, 0, 1.05, 0.85, 0.98);
      P(THREE, B['upperArm' + side], G.cyl(THREE, 0.062, 0.056, 0.27, 8), mats.cloth, 0, -0.145, 0);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.058, 0.048, 0.26, 8), mats.cloth, 0, -0.14, 0);
      P(THREE, B['forearm' + side], G.torus(THREE, 0.05, 0.012, 5, 10), mats.cloth2, 0, -0.25, 0, Math.PI / 2, 0, 0);
    }
    addRobeSkirt(THREE, B, mats, 'cloth', { trim: 'cloth2' });
    addCape(THREE, B, mats, 'cape', { w: 0.44, len: 0.3, claspMat: 'cloth2' });
    if (spec.sex === 'F') {
      addHairLong(THREE, B, mats, 'hair');
      P(THREE, B.head, G.torus(THREE, 0.092, 0.013, 5, 12), mats.cloth2, 0, 0.172, 0.005, Math.PI * 0.08, 0, 0); // 머리띠
    } else {
      addHairShort(THREE, B, mats, 'hair');
      // 마법사 모자
      P(THREE, B.head, G.cone(THREE, 0.15, 0.34, 10), mats.cloth, 0, 0.36, -0.05, -0.28, 0, 0);
      P(THREE, B.head, G.cyl(THREE, 0.25, 0.25, 0.022, 12), mats.cloth, 0, 0.215, -0.015, -0.12, 0, 0);
      P(THREE, B.head, G.torus(THREE, 0.15, 0.015, 5, 12), mats.cloth2, 0, 0.225, -0.02, Math.PI / 2 - 0.12, 0, 0);
    }
    const st = addStaff(THREE, B.handR, mats, { orb: 'glow', wood: 'wood2' });
    hasStaffOrb = st.orb;
    attackStyle = 'cast';
  } else if (cls === 'alchemist') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'cloth', pants: 'cloth2', greave: 'cloth2', boots: 'boot' });
    P(THREE, B.chest, G.cyl(THREE, 0.178, 0.132, 0.265, 10), mats.cloth, 0, 0.165, 0.005, 0, 0, 0, 1, 1, 0.7);
    P(THREE, B.chest, G.sph(THREE, 0.16, 10, 6), mats.cloth, 0, 0.29, 0, 0, 0, 0, 1.08, 0.44, 0.68);
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.086, 8, 6), mats.cloth, (side === 'L' ? 1 : -1) * 0.025, 0.01, 0, 0, 0, 0, 1.05, 0.85, 0.98);
      P(THREE, B['upperArm' + side], G.cyl(THREE, 0.058, 0.05, 0.27, 8), mats.cloth, 0, -0.145, 0);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.052, 0.043, 0.25, 8), mats.cloth, 0, -0.14, 0);
      P(THREE, B['forearm' + side], G.torus(THREE, 0.047, 0.011, 5, 10), mats.cloth2, 0, -0.24, 0, Math.PI / 2, 0, 0);
    }
    addRobeSkirt(THREE, B, mats, 'cloth', { trim: 'cloth2' });
    addApron(THREE, B, mats);
    addPotionBelt(THREE, B, mats);
    addHairLong(THREE, B, mats, 'hair');
    // 연금술 고글(이마)
    for (const s of [-1, 1]) P(THREE, B.head, G.torus(THREE, 0.03, 0.01, 5, 10), mats.accent, s * 0.036, 0.19, 0.088, 0, 0, 0);
    // 왼손에 커다란 플라스크
    P(THREE, B.handL, G.sph(THREE, 0.055, 8, 6), mats.glass, 0, -0.11, 0.03);
    P(THREE, B.handL, G.cyl(THREE, 0.022, 0.03, 0.08, 6), mats.wood2, 0, -0.06, 0.03);
    const st = addStaff(THREE, B.handR, mats, { orb: 'glow', wood: 'wood2' });
    hasStaffOrb = st.orb;
    attackStyle = 'cast';
  } else if (cls === 'merchant') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'cloth', pants: 'cloth2', greave: 'cloth2', boots: 'boot' });
    P(THREE, B.chest, G.cyl(THREE, 0.185, 0.15, 0.29, 10), mats.cloth, 0, 0.16, 0.005, 0, 0, 0, 1, 1, 0.72);
    P(THREE, B.chest, G.sph(THREE, 0.165, 10, 6), mats.cloth, 0, 0.29, 0, 0, 0, 0, 1.08, 0.44, 0.7);
    P(THREE, B.chest, G.box(THREE, 0.05, 0.36, 0.03), mats.cloth2, 0, 0.16, 0.118);
    P(THREE, B.pelvis, G.cyl(THREE, 0.155, 0.175, 0.16, 10, true), mats.cloth2, 0, -0.06, 0, 0, 0, 0, 1, 1, 0.78);
    P(THREE, B.chest, G.torus(THREE, 0.068, 0.017, 5, 10), mats.accent, 0, 0.3, 0.085, Math.PI * 0.46, 0, 0);
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.085, 8, 6), mats.cloth, (side === 'L' ? 1 : -1) * 0.025, 0.01, 0, 0, 0, 0, 1.05, 0.85, 0.98);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.05, 0.042, 0.17, 8), mats.cloth2, 0, -0.17, 0);
    }
    P(THREE, B.pelvis, G.sph(THREE, 0.06, 8, 6), mats.accent, 0.14, 0.0, 0.09, 0, 0, 0, 0.9, 1.1, 0.8); // 은화 주머니
    addHairShort(THREE, B, mats, 'hair');
    addCap(THREE, B, mats, 'cloth2');
    addBackpack(THREE, B, mats);
  } else if (cls === 'smith') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'skin', forearm: 'skin', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    // 민소매 셔츠 — 어깨는 천, 팔은 근육(피부)
    P(THREE, B.chest, G.cyl(THREE, 0.192, 0.15, 0.28, 10), mats.cloth, 0, 0.16, 0.005, 0, 0, 0, 1, 1, 0.72);
    P(THREE, B.chest, G.sph(THREE, 0.175, 10, 6), mats.cloth, 0, 0.29, 0, 0, 0, 0, 1.08, 0.44, 0.7);
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.082, 8, 6), mats.skin, s * 0.02, 0.0, 0, 0, 0, 0, 1.08, 0.95, 1);
      P(THREE, B['upperArm' + side], G.cyl(THREE, 0.062, 0.05, 0.27, 8), mats.skin, 0, -0.145, 0);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.054, 0.043, 0.25, 8), mats.skin, 0, -0.14, 0);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.056, 0.05, 0.12, 8), mats.leather2, 0, -0.2, 0); // 가죽 팔토시
      P(THREE, B['hand' + side], G.sph(THREE, 0.052, 7, 5), mats.leather, 0, -0.03, 0.005, 0, 0, 0, 0.9, 1.1, 1); // 장갑
      P(THREE, B['forearm' + side], G.torus(THREE, 0.052, 0.011, 5, 10), mats.accent, 0, 0.02, 0, Math.PI / 2, 0, 0); // 팔테
    }
    addApron(THREE, B, mats);
    P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.16, 0.1, 10, true), mats.leather, 0, -0.05, 0, 0, 0, 0, 1, 1, 0.76);
    addHairShort(THREE, B, mats, 'hair');
    if (spec.beard) addBeard(THREE, B, mats, 'hair');
    addHammer(THREE, B.handR, mats);
    props.smithIdle = true;
  } else if (cls === 'guildmaster') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'metal', pants: 'cloth2', greave: 'boot', boots: 'boot' });
    addArmorPlates(THREE, B, mats, { metal: 'metal', trim: 'accent', tasset: 'cloth' });
    // 금장 코트 자락 + 어깨 견장
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      P(THREE, B['shoulder' + side], G.box(THREE, 0.12, 0.035, 0.12), mats.accent, s * 0.035, 0.09, 0);
      P(THREE, B.chest, G.box(THREE, 0.03, 0.3, 0.03), mats.accent, s * 0.05, 0.17, 0.115);
      P(THREE, B.pelvis, G.box(THREE, 0.03, 0.42, 0.03), mats.accent, s * 0.11, -0.22, 0.09, 0.08, 0, 0);
    }
    addHelm(THREE, B, mats, 'open', spec);
    addCape(THREE, B, mats, 'cape', { w: 0.62, len: 0.36, claspMat: 'accent' });
    addSword(THREE, B.handR, mats, { bw: 0.065, bl: 0.86, gw: 0.2, blade: 'metal', guard: 'accent' });
  } else if (cls === 'rogue' || cls === 'assassin') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'leather', forearm: 'leather2', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    P(THREE, B.chest, G.cyl(THREE, 0.174, 0.128, 0.25, 10), mats.leather2, 0, 0.167, 0.005, 0, 0, 0, 1.0, 1, 0.68);
    P(THREE, B.chest, G.box(THREE, 0.035, 0.4, 0.03), mats.leather, 0.01, 0.16, 0.106, 0, 0, 0.6);
    P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.17, 0.15, 10, true), mats.cloth, 0, -0.055, 0, 0, 0, 0, 1, 1, 0.76);
    for (const side of ['L', 'R']) {
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.085, 8, 6), mats.leather2, (side === 'L' ? 1 : -1) * 0.025, 0.005, 0, 0, 0, 0, 1.05, 0.8, 0.95);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.05, 0.04, 0.18, 8), mats.leather, 0, -0.17, 0);
      P(THREE, B['forearm' + side], G.torus(THREE, 0.046, 0.01, 5, 10), mats.metal, 0, -0.14, 0, Math.PI / 2, 0, 0);
      P(THREE, B['shin' + side], G.cyl(THREE, 0.058, 0.045, 0.22, 8), mats.leather2, 0, -0.24, 0.01);
      P(THREE, B['thigh' + side], G.box(THREE, 0.06, 0.16, 0.08), mats.leather, 0, -0.18, 0.055);
    }
    addHood(THREE, B, mats, 'cape');
    if (spec.mask) addMask(THREE, B, mats, 'cloth2');
    if (spec.longHair) P(THREE, B.head, G.cyl(THREE, 0.07, 0.05, 0.28, 7), mats.hair, 0, -0.02, -0.035, 0.16, 0, 0, 1, 1, 0.6);
    addCape(THREE, B, mats, 'cape', { w: 0.4, len: 0.26, claspMat: 'leather2' });
    addDagger(THREE, B.handR, mats, { blade: 'metal' });
    addDagger(THREE, B.handL, mats, { blade: 'metal' });
  } else if (cls === 'villager') {
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'skin', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    P(THREE, B.pelvis, G.cyl(THREE, 0.152, 0.172, 0.22, 10, true), mats.cloth2, 0, -0.1, 0, 0, 0, 0, 1, 1, 0.78);
    P(THREE, B.spine, G.cyl(THREE, 0.128, 0.134, 0.06, 10), mats.leather, 0, 0.03, 0, 0, 0, 0, 1, 1, 0.72); // 허리끈
    P(THREE, B.chest, G.cyl(THREE, 0.178, 0.132, 0.26, 10), mats.cloth, 0, 0.165, 0.005, 0, 0, 0, 1, 1, 0.68);
    if (spec.sex === 'F') {
      addHairLong(THREE, B, mats, 'hair');
      P(THREE, B.head, G.torus(THREE, 0.094, 0.016, 5, 12), mats.cloth2, 0, 0.172, 0.004, Math.PI * 0.08, 0, 0); // 두건
    } else {
      addHairShort(THREE, B, mats, 'hair');
    }
    // 왼손에 바구니/보따리
    if (spec.sex === 'F') P(THREE, B.handL, G.sph(THREE, 0.085, 8, 6), mats.wood, 0, -0.12, 0.02, 0, 0, 0, 1, 0.75, 1); // 바구니
  } else {
    // 기본 폴백 — 전사
    addHumanBody(THREE, B, mats, { sex: spec.sex, top: 'cloth', sleeve: 'cloth', forearm: 'leather', pants: 'cloth2', greave: 'leather2', boots: 'boot' });
    addHairShort(THREE, B, mats, 'hair');
    addSword(THREE, B.handR, mats, {});
  }
  return { attackStyle, staffOrb: hasStaffOrb, props };
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 해골 · 악마 · 보스 조립
   ════════════════════════════════════════════════════════════════════════════ */

function addSkeletonBody(THREE, B, M, S) {
  const s = S == null ? 1 : S;
  // 골반 · 넝마
  P(THREE, B.pelvis, G.box(THREE, 0.25 * s, 0.075, 0.13), M.bone, 0, 0, 0);
  P(THREE, B.pelvis, G.sph(THREE, 0.06, 6, 4), M.bone2, 0.11, -0.01, 0.02);
  P(THREE, B.pelvis, G.sph(THREE, 0.06, 6, 4), M.bone2, -0.11, -0.01, 0.02);
  P(THREE, B.pelvis, G.cyl(THREE, 0.142, 0.165, 0.2, 8, true), M.cloth, 0, -0.11, 0, 0, 0, 0, 1, 1, 0.72);
  // 척추
  P(THREE, B.spine, G.cyl(THREE, 0.03, 0.035, 0.17, 6), M.bone, 0, 0.085, -0.025);
  for (let i = 0; i < 3; i += 1) P(THREE, B.spine, G.sph(THREE, 0.032, 6, 4), M.bone2, 0, 0.03 + i * 0.055, -0.03);
  // 갈비뼈 — 흉골 + 5쌍 늑골
  P(THREE, B.chest, G.box(THREE, 0.055, 0.27, 0.04), M.bone, 0, 0.17, 0.086);
  const ribR = [0.142, 0.15, 0.148, 0.136, 0.12];
  for (let i = 0; i < 5; i += 1) {
    P(THREE, B.chest, G.torus(THREE, ribR[i] * s, 0.014, 5, 12), M.bone, 0, 0.07 + i * 0.047, 0.012, Math.PI / 2, 0, 0, 1, 0.6, 1);
  }
  P(THREE, B.chest, G.box(THREE, 0.34 * s, 0.04, 0.05), M.bone2, 0, 0.29, -0.01);
  P(THREE, B.neck, G.cyl(THREE, 0.026, 0.03, 0.09, 6), M.bone, 0, 0.04, 0);
  // 해골 머리
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.094, 12, 9), M.bone, 0, 0.135, 0.012, 0, 0, 0, 0.92, 1.08, 1.02);
  P(THREE, h, G.sph(THREE, 0.06, 8, 6), M.bone, 0, 0.055, 0.036, 0, 0, 0, 0.95, 0.72, 0.95);
  P(THREE, h, G.box(THREE, 0.08, 0.018, 0.02), M.bone2, 0, 0.072, 0.086);
  for (const side of [-1, 1]) {
    P(THREE, h, G.sph(THREE, 0.03, 7, 5), M.dark, side * 0.035, 0.142, 0.082, 0, 0, 0, 1.0, 0.95, 0.55);
    P(THREE, h, G.sph(THREE, 0.013, 6, 4), M.glow, side * 0.035, 0.142, 0.098);
    P(THREE, h, G.box(THREE, 0.03, 0.013, 0.02), M.bone2, side * 0.035, 0.168, 0.09);
    P(THREE, h, G.box(THREE, 0.02, 0.045, 0.03), M.bone2, side * 0.062, 0.075, 0.065); // 광대뼈
  }
  P(THREE, h, G.cone(THREE, 0.014, 0.03, 4), M.dark, 0, 0.11, 0.094, Math.PI * 0.5, 0, 0);
  // 팔다리 뼈
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    P(THREE, B['upperArm' + side], G.sph(THREE, 0.038 * s, 6, 4), M.bone, 0, 0, 0);
    P(THREE, B['upperArm' + side], G.cyl(THREE, 0.024, 0.02, 0.27, 6), M.bone, 0, -0.145, 0);
    P(THREE, B['forearm' + side], G.sph(THREE, 0.034 * s, 6, 4), M.bone2, 0, 0, 0);
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.02, 0.017, 0.25, 6), M.bone, 0, -0.14, 0);
    P(THREE, B['hand' + side], G.sph(THREE, 0.03, 6, 4), M.bone, 0, -0.03, 0.005, 0, 0, 0, 0.8, 1.1, 1);
    P(THREE, B['thigh' + side], G.sph(THREE, 0.045 * s, 6, 4), M.bone, 0, 0, 0);
    P(THREE, B['thigh' + side], G.cyl(THREE, 0.034, 0.026, 0.42, 6), M.bone, 0, -0.22, 0);
    P(THREE, B['shin' + side], G.sph(THREE, 0.042 * s, 6, 4), M.bone2, 0, 0, 0);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.028, 0.022, 0.37, 6), M.bone, 0, -0.195, 0);
    P(THREE, B['foot' + side], G.box(THREE, 0.09, 0.06, 0.22), M.bone, 0, -0.06, 0.05);
    P(THREE, B['foot' + side], G.cyl(THREE, 0.05, 0.055, 0.08, 6), M.cloth, 0, 0.01, 0);
    P(THREE, B['shoulder' + side], G.sph(THREE, 0.04 * s, 6, 4), M.bone, sx * 0.01, 0.0, 0);
  }
}

function buildSkeletonModel(THREE, B, M, spec) {
  const variant = spec.variant;
  let attackStyle = 'melee';
  if (variant === 'warrior') {
    addSkeletonBody(THREE, B, M, 1);
    // 녹슨 반투구·외견갑·찢긴 주름
    P(THREE, B.head, G.sph(THREE, 0.102, 10, 7), M.rust, 0, 0.195, -0.012, 0, 0, 0, 1.02, 0.7, 1.02);
    P(THREE, B.head, G.box(THREE, 0.03, 0.075, 0.028), M.rust, 0, 0.13, 0.098);
    P(THREE, B.shoulderL, G.sph(THREE, 0.085, 8, 6), M.rust, 0.02, 0, 0, 0, 0, 0.2, 1.05, 0.75, 0.95);
    P(THREE, B.chest, G.box(THREE, 0.2, 0.34, 0.025), M.cloth, 0, 0.12, 0.105, 0.06, 0, 0);
    P(THREE, B.pelvis, G.box(THREE, 0.22, 0.3, 0.03), M.cloth, 0, -0.16, 0.085, 0.08, 0, 0);
    addSword(THREE, B.handR, M, { bw: 0.06, bl: 0.72, gw: 0.17, blade: 'rust', guard: 'rust' });
    addShield(THREE, B, M, 'round', { face: 'wood' });
    addCape(THREE, B, M, 'cloth', { w: 0.36, len: 0.26, clasp: false });
  } else if (variant === 'archer') {
    addSkeletonBody(THREE, B, M, 0.95);
    // 낡은 후드 + 어깨망토
    addHood(THREE, B, M, 'cloth');
    P(THREE, B.chest, G.box(THREE, 0.19, 0.3, 0.025), M.cloth2, 0, 0.13, 0.1, 0.05, 0, 0);
    addCape(THREE, B, M, 'cloth', { w: 0.38, len: 0.26, clasp: false });
    addBow(THREE, B, M, { mat: 'wood' });
    addQuiver(THREE, B, M, { mat: 'leather' });
    attackStyle = 'bow';
  } else {
    // champion — 정예: 흑철 갑주·뿔투구·대검·찢긴 핏빛 망토
    addSkeletonBody(THREE, B, M, 1.08);
    // 흉갑·견갑·종아리
    P(THREE, B.chest, G.cyl(THREE, 0.19, 0.14, 0.27, 10), M.armor, 0, 0.16, 0.01, 0, 0, 0, 1, 1, 0.7);
    P(THREE, B.chest, G.sph(THREE, 0.17, 10, 6), M.armor, 0, 0.29, 0, 0, 0, 0, 1.1, 0.45, 0.68);
    P(THREE, B.chest, G.box(THREE, 0.05, 0.24, 0.03), M.accent, 0, 0.17, 0.125);
    P(THREE, B.chest, G.box(THREE, 0.09, 0.09, 0.03), M.lavaS, 0, 0.2, 0.132);
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? 1 : -1;
      P(THREE, B['shoulder' + side], G.sph(THREE, 0.125, 9, 6), M.armor, s * 0.03, 0.015, 0, 0, 0, s * -0.25, 1.1, 0.8, 1);
      for (let k = 0; k < 3; k += 1) P(THREE, B['shoulder' + side], G.cone(THREE, 0.035, 0.17, 5), M.horn, s * (0.07 + k * 0.02), 0.08 - k * 0.01, -0.01 + k * 0.045, 0, 0, s * -0.55);
      P(THREE, B['forearm' + side], G.cyl(THREE, 0.054, 0.045, 0.2, 8), M.armor, 0, -0.16, 0);
      P(THREE, B['shin' + side], G.cyl(THREE, 0.062, 0.05, 0.25, 8), M.armor, 0, -0.24, 0.01);
      P(THREE, B['thigh' + side], G.box(THREE, 0.085, 0.28, 0.1), M.armor, 0, -0.2, 0.03);
    }
    P(THREE, B.pelvis, G.cyl(THREE, 0.158, 0.2, 0.24, 10, true), M.armor2, 0, -0.11, 0, 0, 0, 0, 1, 1, 0.78);
    P(THREE, B.pelvis, G.sph(THREE, 0.07, 8, 6), M.bone, 0, 0.0, 0.125, 0, 0, 0, 1, 1.05, 0.7); // 해골 허리 장식
    // 뿔투구
    P(THREE, B.head, G.sph(THREE, 0.108, 12, 8), M.armor, 0, 0.185, -0.005, 0, 0, 0, 1.04, 0.95, 1.05);
    P(THREE, B.head, G.box(THREE, 0.15, 0.028, 0.03), M.lavaS, 0, 0.135, 0.104);
    for (const side of [-1, 1]) {
      P(THREE, B.head, G.cone(THREE, 0.04, 0.26, 6), M.horn, side * 0.115, 0.26, 0.02, 0, 0, side * -0.75);
      P(THREE, B.head, G.cone(THREE, 0.03, 0.2, 6), M.horn, side * 0.2, 0.34, 0.02, 0, 0, side * -0.35);
    }
    addCape(THREE, B, M, 'cape', { w: 0.56, len: 0.36 });
    addSword(THREE, B.handR, M, { bw: 0.095, bl: 1.12, gw: 0.28, blade: 'armor', guard: 'accent' });
    // 검 붉은 마력 오라(약한 발광 날)
    P(THREE, B.handR, G.box(THREE, 0.012, 0.95, 0.02), M.lavaS, 0.062, -0.72, 0);
  }
  return { attackStyle };
}

function addDemonBody(THREE, B, M, spec) {
  const boss = spec.race === 'boss';
  const s = boss ? 1.18 : 1.04;
  // 골반 · 허리 · 흉근
  P(THREE, B.pelvis, G.cyl(THREE, 0.15 * s, 0.16 * s, 0.16, 8), M.skin2, 0, -0.005, 0, 0, 0, 0, 1, 1, 0.72);
  P(THREE, B.pelvis, G.cyl(THREE, 0.15 * s, 0.19 * s, 0.22, 9, true), M.cloth, 0, -0.13, 0, 0, 0, 0, 1, 1, 0.75);
  P(THREE, B.spine, G.cyl(THREE, 0.125 * s, 0.13 * s, 0.17, 8), M.skin, 0, 0.085, 0, 0, 0, 0, 1, 1, 0.7);
  P(THREE, B.spine, G.box(THREE, 0.11, 0.07, 0.09), M.skin2, 0, 0.08, 0.075); // 복근
  P(THREE, B.chest, G.cyl(THREE, 0.19 * s, 0.135 * s, 0.27, 10), M.skin, 0, 0.165, 0.005, 0, 0, 0, 1, 1, 0.68);
  P(THREE, B.chest, G.sph(THREE, 0.17 * s, 10, 6), M.skin, 0, 0.285, 0, 0, 0, 0, 1.1, 0.46, 0.68);
  P(THREE, B.chest, G.box(THREE, 0.16, 0.09, 0.06), M.skin2, 0, 0.22, 0.09);
  P(THREE, B.neck, G.cyl(THREE, 0.055, 0.06, 0.11, 8), M.skin2, 0, 0.04, 0);
  // 머리 — 악마 두개골 + 뿔 + 이빨
  const h = B.head;
  P(THREE, h, G.sph(THREE, 0.1, 12, 9), M.skin, 0, 0.125, 0.01, 0, 0, 0, 0.94, 1.08, 1.0);
  P(THREE, h, G.sph(THREE, 0.072, 8, 6), M.skin2, 0, 0.06, 0.036, 0, 0, 0, 0.95, 0.8, 0.95);
  for (const side of [-1, 1]) {
    P(THREE, h, G.sph(THREE, 0.025, 6, 4), M.eye, side * 0.036, 0.135, 0.088, 0, 0, 0, 1.1, 0.75, 0.6);
    P(THREE, h, G.sph(THREE, 0.012, 5, 4), M.glow, side * 0.036, 0.135, 0.1);
    P(THREE, h, G.box(THREE, 0.05, 0.016, 0.02), M.skin2, side * 0.036, 0.162, 0.088, 0, 0, side * -0.28);
    // 이빨
    P(THREE, h, G.cone(THREE, 0.014, 0.06, 4), M.bone, side * 0.032, 0.045, 0.088, 0.2, 0, 0);
    // 뿔(2마디 굽은 뿔) + 귀
    P(THREE, h, G.cone(THREE, 0.038, 0.2, 7), M.horn, side * 0.095, 0.22, 0.0, 0, 0, side * -0.65);
    P(THREE, h, G.cone(THREE, 0.024, 0.18, 6), M.horn, side * 0.16, 0.3, 0.0, 0, 0, side * -0.25);
    P(THREE, h, G.cone(THREE, 0.032, 0.12, 5), M.skin2, side * 0.1, 0.125, -0.02, 0, 0, side * -1.1);
  }
  // 팔 — 근육 + 손톱
  for (const side of ['L', 'R']) {
    const sx = side === 'L' ? 1 : -1;
    P(THREE, B['shoulder' + side], G.sph(THREE, 0.09 * s, 8, 6), M.skin, sx * 0.02, 0.01, 0, 0, 0, 0, 1.05, 0.95, 1);
    P(THREE, B['upperArm' + side], G.cyl(THREE, 0.068 * s, 0.055 * s, 0.27, 8), M.skin, 0, -0.145, 0);
    P(THREE, B['forearm' + side], G.sph(THREE, 0.055 * s, 7, 5), M.skin2, 0, 0, 0);
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.056 * s, 0.044 * s, 0.26, 8), M.skin, 0, -0.14, 0);
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.062, 0.056, 0.14, 8), M.armor, 0, -0.18, 0);
    P(THREE, B['hand' + side], G.sph(THREE, 0.055, 7, 5), M.skin2, 0, -0.03, 0.005, 0, 0, 0, 0.9, 1.05, 1);
    for (let k = 0; k < 3; k += 1) P(THREE, B['hand' + side], G.cone(THREE, 0.014, 0.09, 4), M.horn, (k - 1) * 0.03, -0.09, 0.025, 0.2, 0, 0);
  }
  // 다리 — 발굽
  for (const side of ['L', 'R']) {
    P(THREE, B['thigh' + side], G.sph(THREE, 0.09 * s, 8, 6), M.skin, 0, -0.01, 0, 0, 0, 0, 1, 1, 0.95);
    P(THREE, B['thigh' + side], G.cyl(THREE, 0.085 * s, 0.06 * s, 0.42, 8), M.skin, 0, -0.22, 0, 0, 0, 0, 1, 1, 0.95);
    P(THREE, B['shin' + side], G.sph(THREE, 0.06 * s, 7, 5), M.skin2, 0, 0, 0.005);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.06 * s, 0.045 * s, 0.37, 8), M.skin, 0, -0.195, 0);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.064, 0.056, 0.16, 8), M.armor2, 0, -0.26, 0.005);
    P(THREE, B['foot' + side], G.box(THREE, 0.11, 0.085, 0.24), M.horn, 0, -0.075, 0.055);
    P(THREE, B['foot' + side], G.cone(THREE, 0.05, 0.12, 5), M.horn, 0, -0.1, 0.16, Math.PI * 0.5, 0, 0, 1, 1, 0.7);
  }
}

function buildDemonModel(THREE, B, M, spec) {
  const boss = spec.race === 'boss';
  addDemonBody(THREE, B, M, spec);
  if (!boss) {
    // 타락한 악마 — 어깨 가시 갑주 + 가슴 균열 + 갈라진 날개 + 거대 도끼
    P(THREE, B.shoulderL, G.sph(THREE, 0.115, 9, 6), M.armor, 0.02, 0.02, 0, 0, 0, 0.2, 1.1, 0.78, 1);
    P(THREE, B.shoulderL, G.cone(THREE, 0.04, 0.2, 5), M.horn, 0.08, 0.1, 0, 0, 0, -0.5);
    P(THREE, B.chest, G.box(THREE, 0.05, 0.2, 0.035), M.lavaS, 0.04, 0.19, 0.118, 0, 0, 0.3);
    P(THREE, B.chest, G.box(THREE, 0.04, 0.14, 0.035), M.lavaS, -0.05, 0.16, 0.116, 0, 0, -0.4);
    P(THREE, B.pelvis, G.cyl(THREE, 0.16, 0.2, 0.23, 9, true), M.cloth2, 0, -0.13, 0, 0, 0, 0, 1, 1, 0.76);
    addWingCape(THREE, B, M, 'cloth');
    addAxe(THREE, B.handR, M, { shaft: 1.35, headY: 0.82, r: 0.03, blade: 'armor', edge: 'lavaS', collar: 'metal2' });
    return { attackStyle: 'melee', heavy: true };
  }
  // 아즈고라스 — 흑요석 판금 + 용암 균열 + 초대형 뿔투구·양날 도끼·불타는 망토
  P(THREE, B.chest, G.cyl(THREE, 0.215, 0.155, 0.29, 10), M.armor, 0, 0.16, 0.01, 0, 0, 0, 1.02, 1, 0.7);
  P(THREE, B.chest, G.sph(THREE, 0.19, 10, 6), M.armor, 0, 0.295, 0, 0, 0, 0, 1.14, 0.48, 0.7);
  // 가슴 용암 균열
  P(THREE, B.chest, G.box(THREE, 0.06, 0.36, 0.035), M.lavaS, 0, 0.17, 0.142, 0, 0, 0.0);
  P(THREE, B.chest, G.box(THREE, 0.17, 0.045, 0.035), M.lavaS, 0, 0.2, 0.14, 0, 0, 0.0);
  P(THREE, B.spine, G.box(THREE, 0.1, 0.05, 0.035), M.lavaS, 0, 0.09, 0.1);
  P(THREE, B.chest, G.sph(THREE, 0.085, 8, 6), M.lavaS, 0, 0.28, 0.1, 0, 0, 0, 1, 1, 0.6);
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? 1 : -1;
    // 초대형 견갑 + 용암 가시
    P(THREE, B['shoulder' + side], G.sph(THREE, 0.16, 10, 7), M.armor, s * 0.03, 0.03, 0, 0, 0, s * -0.25, 1.12, 0.82, 1.05);
    P(THREE, B['shoulder' + side], G.torus(THREE, 0.14, 0.02, 5, 12), M.accent, s * 0.03, 0.0, 0, Math.PI / 2, 0, 0, 1, 0.9, 1);
    for (let k = 0; k < 3; k += 1) {
      const c = P(THREE, B['shoulder' + side], G.cone(THREE, 0.045, 0.26 - k * 0.04, 6), k === 1 ? M.lavaS : M.horn, s * (0.09 + k * 0.03), 0.14 - k * 0.02, -0.04 + k * 0.06, 0, 0, s * -0.5);
      if (k === 1) c.name = 'Boss_ShoulderLava';
    }
    P(THREE, B['forearm' + side], G.cyl(THREE, 0.072, 0.062, 0.22, 8), M.armor, 0, -0.16, 0);
    P(THREE, B['forearm' + side], G.torus(THREE, 0.068, 0.016, 5, 10), M.accent, 0, -0.05, 0, Math.PI / 2, 0, 0);
    P(THREE, B['shin' + side], G.cyl(THREE, 0.078, 0.064, 0.3, 8), M.armor, 0, -0.23, 0.01);
    P(THREE, B['thigh' + side], G.box(THREE, 0.11, 0.34, 0.12), M.armor2, 0, -0.2, 0.03);
    P(THREE, B['foot' + side], G.box(THREE, 0.13, 0.09, 0.27), M.armor2, 0, -0.07, 0.06);
    P(THREE, B['hand' + side], G.sph(THREE, 0.068, 7, 5), M.armor, 0, -0.03, 0.005, 0, 0, 0, 0.95, 1.05, 1);
  }
  P(THREE, B.pelvis, G.cyl(THREE, 0.175, 0.235, 0.28, 10, true), M.armor2, 0, -0.13, 0, 0, 0, 0, 1, 1, 0.78);
  P(THREE, B.pelvis, G.sph(THREE, 0.085, 8, 6), M.bone, 0.0, 0.0, 0.14, 0, 0, 0, 1, 1.05, 0.7);
  P(THREE, B.pelvis, G.box(THREE, 0.28, 0.05, 0.05), M.accent, 0, 0.06, 0.125);
  // 초대형 뿔투구
  P(THREE, B.head, G.sph(THREE, 0.115, 12, 8), M.armor, 0, 0.185, -0.005, 0, 0, 0, 1.05, 1.0, 1.08);
  P(THREE, B.head, G.box(THREE, 0.17, 0.03, 0.03), M.lavaS, 0, 0.138, 0.11);
  P(THREE, B.head, G.box(THREE, 0.05, 0.12, 0.04), M.armor2, 0, 0.09, 0.108);
  for (const side of [-1, 1]) {
    // 3마디로 굽어 오르는 거대 뿔
    P(THREE, B.head, G.cone(THREE, 0.056, 0.3, 7), M.horn, side * 0.13, 0.25, 0.01, 0, 0, side * -0.82);
    P(THREE, B.head, G.cone(THREE, 0.04, 0.28, 7), M.horn, side * 0.26, 0.37, 0.01, 0, 0, side * -0.3);
    P(THREE, B.head, G.cone(THREE, 0.024, 0.22, 6), M.horn, side * 0.31, 0.53, 0.01, 0, 0, side * 0.38);
    // 볼 가드
    P(THREE, B.head, G.box(THREE, 0.035, 0.14, 0.1), M.armor2, side * 0.108, 0.1, 0.015);
  }
  // 불타는 망토 + 날개막
  addCape(THREE, B, M, 'cape', { w: 0.8, len: 0.44, claspMat: 'lavaS' });
  P(THREE, B.cape3, G.box(THREE, 0.6, 0.05, 0.03), M.lavaS, 0, -0.2, 0.01);
  // 초대형 양날 도끼
  addAxe(THREE, B.handR, M, { shaft: 2.2, headY: 1.28, r: 0.045, blade: 'armor2', edge: 'lavaS', collar: 'accent', spike: true });
  return { attackStyle: 'melee', heavy: true };
}

/* ── 본 단위 정적 메시 병합 — 드로우콜 절감(본별 × 재질별 1메시) ───────────── */
function mergeRigMeshes(THREE, rigRoot, bonesObj) {
  const out = [];
  if (!THREE.BufferGeometry || !THREE.Matrix4 || !THREE.Mesh) return out;
  const boneSet = new Set(Object.keys(bonesObj).map((k) => bonesObj[k]));
  try {
    rigRoot.updateMatrixWorld(true);
    const byBone = new Map();
    rigRoot.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      if (o.userData && o.userData.actor3DNoMerge) return;
      let p = o.parent, anchor = null;
      while (p && p !== rigRoot) { if (boneSet.has(p)) { anchor = p; break; } p = p.parent; }
      if (!anchor) return;
      if (!byBone.has(anchor)) byBone.set(anchor, []);
      byBone.get(anchor).push(o);
    });
    for (const [bone, meshes] of byBone.entries()) {
      const buckets = new Map();
      for (const m of meshes) {
        const key = m.material && m.material.uuid ? m.material.uuid : 'mat';
        if (!buckets.has(key)) buckets.set(key, { mat: m.material, list: [] });
        buckets.get(key).list.push(m);
      }
      const boneInv = new THREE.Matrix4().copy(bone.matrixWorld).invert();
      for (const bk of buckets.values()) {
        if (bk.list.length < 2) continue;
        const parts = [];
        let total = 0;
        let hasUv = true;
        for (const m of bk.list) {
          let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          if (!g.attributes || !g.attributes.position) { try { g.dispose(); } catch (e) { /* noop */ } continue; }
          if (!g.attributes.normal) g.computeVertexNormals();
          const rel = new THREE.Matrix4().copy(boneInv).multiply(m.matrixWorld);
          g.applyMatrix4(rel);
          if (!g.attributes.uv) hasUv = false;
          const n = g.attributes.position.count;
          parts.push({ g, n });
          total += n;
        }
        if (!parts.length) continue;
        const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = hasUv ? new Float32Array(total * 2) : null;
        let o3 = 0, o2 = 0;
        for (const pt of parts) {
          const gp = pt.g.attributes.position.array; const gn = pt.g.attributes.normal.array;
          pos.set(gp, o3); nor.set(gn, o3); o3 += pt.n * 3;
          if (uv) { uv.set(pt.g.attributes.uv.array, o2); o2 += pt.n * 2; }
          try { pt.g.dispose(); } catch (e) { /* noop */ }
        }
        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        if (uv) merged.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        merged.userData.actor3DMerged = true;
        const mm = new THREE.Mesh(merged, bk.mat);
        mm.name = 'Merged_' + bone.name + '_' + (bk.mat.name || 'm');
        mm.castShadow = false; mm.receiveShadow = false;
        bone.add(mm);
        out.push(merged);
        for (const m of bk.list) { if (m.parent) m.parent.remove(m); }
      }
    }
  } catch (e) { return out; }
  return out;
}

/* ── 실제 스킨드 메시(강체 1본 가중) — 재질당 1 드로우콜, THREE.Skeleton 실관절 스키닝 ── */
function skinRigMeshes(THREE, rigRoot, bonesObj) {
  const out = { geos: [], meshes: [] };
  if (typeof THREE.SkinnedMesh !== 'function' || typeof THREE.Skeleton !== 'function' || !THREE.BufferGeometry) return out;
  try {
    const bonesArr = BONES_22.map((n) => bonesObj[n]);
    const idx = {};
    BONES_22.forEach((n, i) => { idx[n] = i; });
    const boneSet = new Set(bonesArr);
    rigRoot.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rigRoot.matrixWorld).invert();
    const buckets = new Map();
    const collected = [];
    rigRoot.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || !o.geometry) return;
      if (o.userData && o.userData.actor3DNoMerge) return; // 스태프 오브 등 개별 스케일 파츠는 강체 자식 유지
      let p = o.parent, anchor = null;
      while (p && p !== rigRoot) { if (boneSet.has(p)) { anchor = p; break; } p = p.parent; }
      if (!anchor) return;
      const bi = idx[anchor.name];
      if (bi == null) return;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (!g.attributes || !g.attributes.position) { try { g.dispose(); } catch (e) { /* noop */ } return; }
      if (!g.attributes.normal) g.computeVertexNormals();
      const rel = new THREE.Matrix4().copy(invRoot).multiply(o.matrixWorld);
      g.applyMatrix4(rel);
      collected.push(o);
      const key = o.material && o.material.uuid ? o.material.uuid : 'mat';
      if (!buckets.has(key)) buckets.set(key, { mat: o.material, parts: [] });
      buckets.get(key).parts.push({ g, bi });
    });
    if (!buckets.size) return out;
    for (const o of collected) { if (o.parent) o.parent.remove(o); }
    const skeleton = new THREE.Skeleton(bonesArr);
    for (const bk of buckets.values()) {
      let total = 0, hasUv = true;
      for (const pt of bk.parts) { total += pt.g.attributes.position.count; if (!pt.g.attributes.uv) hasUv = false; }
      if (!total) continue;
      const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
      const uv = hasUv ? new Float32Array(total * 2) : null;
      const si = new Uint16Array(total * 4), sw = new Float32Array(total * 4);
      let vo = 0, o3 = 0, o2 = 0;
      for (const pt of bk.parts) {
        const n = pt.g.attributes.position.count;
        pos.set(pt.g.attributes.position.array, o3);
        nor.set(pt.g.attributes.normal.array, o3);
        o3 += n * 3;
        if (uv) { uv.set(pt.g.attributes.uv.array, o2); o2 += n * 2; }
        for (let i = 0; i < n; i += 1) { si[(vo + i) * 4] = pt.bi; sw[(vo + i) * 4] = 1; }
        vo += n;
        try { pt.g.dispose(); } catch (e) { /* noop */ }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
      geo.computeBoundingSphere();
      if (geo.boundingSphere) geo.boundingSphere.radius += 1.2;
      geo.userData.actor3DSkinned = true;
      const sm = new THREE.SkinnedMesh(geo, bk.mat);
      sm.name = 'Skin_' + (bk.mat && bk.mat.name ? bk.mat.name : 'mat');
      sm.castShadow = false; sm.receiveShadow = false; sm.frustumCulled = false;
      rigRoot.add(sm);
      sm.bind(skeleton);
      out.geos.push(geo); out.meshes.push(sm);
    }
    rigRoot.userData.actor3DSkeleton = skeleton;
    return out;
  } catch (e) {
    return out;
  }
}

/* ════════════════════════════════════════════════════════════════════════════
   6. 액터 모델 — 계약(2D 스프라이트 액터 호환) + 관절 애니메이션
   ════════════════════════════════════════════════════════════════════════════ */

function makeLimbProxy(handlers) {
  const st = { x: 0, y: 0, z: 0 };
  const rot = {};
  for (const axis of ['x', 'y', 'z']) {
    Object.defineProperty(rot, axis, {
      enumerable: true,
      get() { return st[axis]; },
      set(v) { const n = Number(v); st[axis] = Number.isFinite(n) ? n : 0; if (handlers[axis]) handlers[axis](st[axis]); },
    });
  }
  rot.set = (x, y, z) => { rot.x = x; rot.y = y; rot.z = z; };
  return { rotation: rot };
}

function attachAuraVfx(THREE, kind, spec, model) {
  if (typeof createAuraEffect !== 'function') return null;
  const a = spec.aura;
  if (!a) return null;
  try {
    const cfg = a === 'flame-lg'
      ? { element: 'flame', target: 'character', intensity: 1.15, seed: 4711 }
      : a === 'flame-sm'
        ? { element: 'flame', target: 'ground', intensity: 0.85, seed: 4712 }
        : { element: 'shadow', target: 'ground', intensity: 0.8, seed: 4713 };
    const aura = createAuraEffect(THREE, cfg);
    const sc = clamp(model.height / 2.2, 0.75, 1.9);
    aura.group.scale.setScalar(sc * (a === 'flame-lg' ? 1.0 : 0.9));
    aura.group.name = 'Actors3D_Aura';
    model.group.add(aura.group);
    return aura;
  } catch (e) { return null; }
}

/**
 * 3D 액터 생성 (fail-closed — 알 수 없는 kind/THREE 는 null → 호출부가 2D 폴백).
 * @param {object} THREE three r147+ 네임스페이스
 * @param {string} kind resolveActorKind() 결과
 * @param {object} opts { spriteKey, height, role, name, seed, mobile, enemy, tint }
 */
export function createActor3D(THREE, kind, opts = {}) {
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Group !== 'function') return null;
  const baseSpec = kindSpec(kind);
  if (!baseSpec) return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const seed = isNum(o.seed) ? (o.seed >>> 0) : hashStr(String(kind) + '|' + String(o.name || '') + '|' + String(o.spriteKey || ''));
  const rnd = rng32(seed ^ 0x9e3779b9);
  const phase = rnd() * TAU;

  const group = new THREE.Group(); group.name = 'Actor3D_' + kind;
  const body = new THREE.Group(); body.name = 'Actor3D_Body'; group.add(body);

  const st = {
    t: 0, phase, prevX: null, prevZ: null, moving: false, curSpeed: 0, aiMoving: false,
    extArmRx: 0, extArmRz: 0, extArmLx: 0, extArmLz: 0,
    atkHold: 0, atkPending: false, atkPeak: 0, swingT: 0, swingDur: 0.34, atkStyle: 'melee',
    blockHold: 0, bowHold: 0, flash: 0, deadK: 0, headPhase: rnd() * 10,
    lookAround: kind.startsWith('npc_') || !!o.ai, isMonster: !HUMAN_KINDS.has(kind),
    idleSeed: rnd() * 6.28, heavy: false, smithIdle: false, isBoss: kind === 'azgorath', lastFlashF: -1,
  };

  const model = {
    isActor3D: true, actorKind: kind, spriteKey: o.spriteKey || kind, height: NATURAL_HEIGHT,
    group, body, mesh: null, spriteMesh: null, material: null, uniforms: null, blob: null,
    armL: null, armR: null, legL: null, legR: null, phase, tintBase: new THREE.Color(o.tint == null ? 0xffffff : o.tint),
    billboard: false, opacity: 1, rig: null, baseScale: 1, bones: null, mats: null, stats: null, vfxAura: null,
  };
  model.armR = makeLimbProxy({
    x(v) { st.extArmRx = v; if (v < -0.75) { st.atkHold = 0.14; st.atkPending = true; st.atkPeak = Math.min(st.atkPeak, v); } },
    z(v) { st.extArmRz = v; },
  });
  model.armL = makeLimbProxy({
    x(v) { st.extArmLx = v; if (v < -0.7) st.blockHold = 0.16; },
    z(v) { st.extArmLz = v; if (Math.abs(v) > 0.45) st.bowHold = 0.42; },
  });
  model.legL = makeLimbProxy({});
  model.legR = makeLimbProxy({});

  let rigRoot = null, auraHandle = null, matsObj = null;
  let staffOrb = null, pulseParts = [];
  let mergedGeos = [];

  function buildInto(k) {
    // 기존 리그 정리(공유 지오메트리는 캐시 유지 — 재질만 해제)
    if (rigRoot) { body.remove(rigRoot); rigRoot = null; }
    if (mergedGeos.length) { for (const g of mergedGeos) { try { g.dispose(); } catch (e) { /* noop */ } } mergedGeos = []; }
    if (auraHandle) { try { auraHandle.dispose(); } catch (e) { /* noop */ } if (auraHandle.group && auraHandle.group.parent) auraHandle.group.parent.remove(auraHandle.group); auraHandle = null; }
    if (matsObj) { for (const m of matsObj.list) { try { m.dispose(); } catch (e) { /* noop */ } } matsObj = null; }
    staffOrb = null; pulseParts = [];

    const spec = kindSpec(k);
    if (!spec) return false;
    let defs;
    if (spec.race === 'human') defs = buildHumanDefs(spec, seed);
    else if (spec.race === 'skeleton') defs = buildSkeletonDefs(spec);
    else defs = buildDemonDefs(spec);
    matsObj = createMats(THREE, defs);
    const M = matsObj.mats;
    const rig = buildSkeleton22(THREE, body);
    rigRoot = rig.rigRoot;
    const B = rig.bones;

    let out = { attackStyle: 'melee' };
    if (spec.race === 'human') {
      out = buildHuman(THREE, B, M, spec, seed);
      st.lookAround = k.startsWith('npc_') || !!o.ai;
    } else if (spec.race === 'skeleton') {
      out = buildSkeletonModel(THREE, B, M, spec);
    } else {
      out = buildDemonModel(THREE, B, M, spec);
      if (out.heavy) st.heavy = true;
    }
    st.atkStyle = (out && out.attackStyle) || 'melee';
    if (out && out.staffOrb) { staffOrb = out.staffOrb; staffOrb.userData.actor3DNoMerge = true; pulseParts.push(staffOrb); }
    const sk = skinRigMeshes(THREE, rigRoot, B);
    if (sk && sk.geos.length) mergedGeos = sk.geos;
    else mergedGeos = mergeRigMeshes(THREE, rigRoot, B);
    if (out && out.props && out.props.smithIdle) st.smithIdle = true;

    // 높이 맞춤 — 인간형은 자연 키(그룹 1.1배로 영웅과 같은 체격), 몬스터는 지정 키
    //  (리그 루트를 스케일하지 않고 뼈대 위치·스킨 지오메트리에 직접 굽는다 — SkinnedMesh 바인드 안전)
    const targetH = spec.race === 'human' ? (spec.h || 1.8) : (spec.h || 2.1);
    const sf = targetH / NATURAL_HEIGHT;
    for (const bn of Object.keys(B)) { const b = B[bn]; b.position.multiplyScalar(sf); }
    rigRoot.updateMatrixWorld(true);
    model.height = spec.race === 'human' ? targetH * GROUP_SCALE_HINT : targetH;

    // 발밑 접지 그림자(저비용 원형 반투명)
    if (!model.blob) {
      const blob = new THREE.Mesh(G.circle(THREE, 0.46, 18), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false, toneMapped: false }));
      blob.rotation.x = -Math.PI / 2; blob.position.y = 0.025; blob.scale.setScalar(clamp(sf * 0.95, 0.5, 2.6));
      blob.name = 'Actor3D_Blob'; blob.renderOrder = 1; group.add(blob); model.blob = blob;
    } else {
      model.blob.scale.setScalar(clamp(sf * 0.95, 0.5, 2.6));
    }

    model.bones = B;
    model.mats = M;
    // ?v=86 — 피격 발광(applyFlash) 재질 목록(matsObj.list) 공개 — 확장 모듈의 대비 재질(trim/shade) 합류용
    model.matsList = matsObj.list;
    model.actorKind = k;
    model.stats = computeStats(group, BONES_22.length);
    // 본 소켓 호환용 — 무기 손 본 참조(외부 QA/확장용)
    model.sockets = { handR: B.handR, handL: B.handL, head: B.head, chest: B.chest };
    auraHandle = attachAuraVfx(THREE, k, spec, model);
    model.vfxAura = auraHandle;
    return true;
  }
  if (!buildInto(kind)) return null;

  function computeStats(root, boneCount) {
    let meshes = 0, tris = 0;
    root.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        meshes += 1;
        const g = obj.geometry;
        const cnt = g.index ? g.index.count : (g.attributes && g.attributes.position ? g.attributes.position.count : 0);
        tris += Math.floor(cnt / 3);
      }
    });
    return { bones: boneCount, meshes, tris };
  }

  model.setFlash = (v) => { st.flash = isNum(v) ? Math.max(0, v) : 0; };
  model.triggerAttack = (style, dur) => {
    st.atkStyle = style || st.atkStyle;
    st.swingDur = Math.max(0.18, Math.min(1.0, dur || (st.atkStyle === 'bow' ? 0.28 : 0.36)));
    st.swingT = st.swingDur; st.atkHold = 0;
  };
  model.setSprite = (nextKey, nextTint) => {
    if (nextTint != null && isNum(nextTint)) model.tintBase.setHex(nextTint);
    if (nextKey) model.spriteKey = nextKey;
    const nk = resolveActorKind({ sprite: nextKey, role: o.role, name: o.name }, nextKey);
    if (nk && nk !== model.actorKind && HUMAN_KINDS.has(nk) && HUMAN_KINDS.has(model.actorKind)) {
      if (actorClassGroup(nk) !== actorClassGroup(model.actorKind)) {
        try { if (buildInto(nk)) return; } catch (e) { /* noop */ }
      }
    }
  };
  model.dispose = () => {
    if (auraHandle) { try { auraHandle.dispose(); } catch (e) { /* noop */ } auraHandle = null; }
    if (matsObj) { for (const m of matsObj.list) { try { m.dispose(); } catch (e) { /* noop */ } } matsObj = null; }
    if (mergedGeos.length) { for (const g of mergedGeos) { try { g.dispose(); } catch (e) { /* noop */ } } mergedGeos = []; }
    if (model.blob && model.blob.material) { try { model.blob.material.dispose(); } catch (e) { /* noop */ } }
    if (group.parent) group.parent.remove(group);
  };
  model.debug = () => ({ kind: model.actorKind, spriteKey: model.spriteKey, height: +model.height.toFixed(2), bones: model.stats ? model.stats.bones : 0, meshes: model.stats ? model.stats.meshes : 0, tris: model.stats ? model.stats.tris : 0, style: st.atkStyle, swingT: +st.swingT.toFixed(2), atkHold: +st.atkHold.toFixed(2), deadK: +st.deadK.toFixed(2), moving: st.moving });

  /* ── 관절 애니메이션(매 프레임) ─────────────────────────────────────────
     ctx: { flash, dead, moving } — 본편 updateActorSprites 가 매 프레임 호출. */
  const _t = { }; // 재사용 타깃 저장소
  function applyBones(B, dt, ctx) {
    const rest = (name) => B[name].userData.actor3DRest || [0, 0, 0];
    const setT = (name, x, y, z) => {
      const r = rest(name);
      _t[name] = [r[0] + (x || 0), r[1] + (y || 0), r[2] + (z || 0)];
    };
    const t = st.t;
    const moving = st.moving;
    const heavy = st.heavy;
    const deadK = st.deadK;
    // ── 다리 ──
    let thL = 0, thR = 0, shL = 0, shR = 0;
    if (moving && deadK <= 0.01) {
      const sw = Math.sin(st.phase);
      const amp = heavy ? 0.42 : 0.52;
      thL = -sw * amp; thR = sw * amp;
      shL = Math.max(0, Math.sin(st.phase + 0.55)) * (heavy ? 0.7 : 0.85);
      shR = Math.max(0, Math.sin(st.phase + 0.55 + Math.PI)) * (heavy ? 0.7 : 0.85);
    } else if (deadK > 0.01) {
      thL = -0.75 * deadK; thR = 0.35 * deadK;
      shL = 1.35 * deadK; shR = 0.7 * deadK;
    } else {
      // idle — 미세한 무게중심 흔들림
      const sway = Math.sin(t * 1.25 + st.idleSeed) * 0.025;
      thL = sway; thR = -sway; shL = 0.06; shR = 0.06;
    }
    setT('thighL', thL, 0, 0); setT('thighR', thR, 0, 0);
    setT('shinL', shL, 0, 0); setT('shinR', shR, 0, 0);
    setT('footL', -(thL + shL) * 0.55, 0, 0); setT('footR', -(thR + shR) * 0.55, 0, 0);

    // ── 팔/상체 기본 ──
    const breath = Math.sin(t * 1.7 + st.idleSeed);
    let spineX = breath * 0.012, spineY = 0, spineZ = 0;
    let chestX = breath * 0.018, chestY = 0, chestZ = 0;
    let headX = 0, headY = 0, headZ = 0;
    let armLx = st.extArmLx + (moving ? Math.sin(st.phase) * 0.34 : Math.sin(t * 1.4 + st.idleSeed) * 0.035);
    let armLz = 0, armLy = 0;
    let foreLx = 0;
    let armRx = st.extArmRx + (moving ? -Math.sin(st.phase) * 0.34 : -Math.sin(t * 1.4 + st.idleSeed) * 0.035);
    let armRz = 0, armRy = 0;
    let foreRx = 0;
    let handRx = 0;
    let bodyY = moving ? Math.abs(Math.sin(st.phase * 2)) * 0.028 : breath * 0.009;
    let bodyLean = 0, bodyRoll = 0;

    // 무거운 몬스터는 상체를 더 숙임
    if (heavy) { spineX += 0.08; chestX += 0.08; armLz += -0.06; armRz += 0.06; }
    if (st.atkStyle === 'bow') { armRz = -0.15; }
    if (st.atkStyle === 'cast') { armRz = 0.12; }

    // ── 공격 모션 ──
    const inWindup = st.atkHold > 0;
    const inSwing = st.swingT > 0;
    if (deadK <= 0.01) {
      if (st.atkStyle === 'bow') {
        if (st.bowHold > 0 || inWindup) {
          // 시위 당기기 — 왼팔 활을 앞으로, 오른팔 현을 당김
          armLx = -1.42; armLz = 0.26; foreLx = -0.1;
          armRx = -1.12; armRz = -0.32; foreRx = -1.75;
          chestY = -0.28; headY = 0.22;
        } else if (inSwing) {
          const p = 1 - st.swingT / st.swingDur;
          const k = smooth(0, 0.55, p);
          armLx = -1.42; armLz = 0.26; foreLx = -0.1;
          armRx = lerp(-1.12, -0.35, k); armRz = lerp(-0.32, -0.15, k); foreRx = lerp(-1.75, -0.3, k);
          chestY = lerp(-0.28, 0.05, k); headY = 0.1;
        }
      } else if (st.atkStyle === 'cast') {
        if (inWindup) {
          armRx = Math.min(st.extArmRx, -1.7); armRz = 0.18; foreRx = -0.55; handRx = -0.2;
          armLx = Math.min(armLx, -0.6); foreLx = -0.6;
          chestX -= 0.1; spineX -= 0.06; headX -= 0.08;
        } else if (inSwing) {
          const p = 1 - st.swingT / st.swingDur;
          const k = smooth(0, 0.6, p);
          armRx = lerp(-2.2, -0.95, k); armRz = 0.12; foreRx = lerp(-0.7, -0.15, k); handRx = lerp(-0.25, 0.25, k);
          armLx = lerp(-0.7, -0.25, k); foreLx = -0.5;
          chestX += 0.12 * k; spineX += 0.08 * k; chestY = -0.15 * k;
        }
      } else {
        // melee — 팔을 치켜들었다가 내리쳐 베는 동작(결정타 순간 몸통 회전)
        if (inWindup) {
          const ex = Math.min(st.extArmRx, st.atkPeak || -1.8);
          armRx = ex; armRz = 0.12; foreRx = -0.5; handRx = -0.25;
          chestY = 0.3; spineX -= 0.12; headX -= 0.05;
          if (st.atkStyle === 'dual' || st.atkStyle === 'melee') armLx = Math.min(armLx, -0.55);
        } else if (inSwing) {
          const p = 1 - st.swingT / st.swingDur;
          const k = smooth(0, 0.62, p);
          const top = st.atkPeak || -2.2;
          armRx = lerp(top, 0.55, k); armRz = lerp(0.12, -0.05, k); foreRx = lerp(-0.55, -0.12, k); handRx = lerp(-0.3, 0.15, k);
          chestY = lerp(0.3, -0.32, k); spineX += lerp(-0.12, 0.18, k); chestX += 0.14 * k;
          armLx = lerp(-0.55, 0.35, k); foreLx = -0.35;
          bodyLean += 0.08 * k;
        }
      }
      // 방패 막기(코르반)
      if (st.blockHold > 0) {
        armLx = -1.15; armLz = 0.4; foreLx = -1.25;
      }
      // 대장장이 망치질(대기 중 주기 동작)
      if (st.smithIdle && !moving && !inWindup && !inSwing && st.blockHold <= 0 && st.bowHold <= 0) {
        const u = ((t * 0.55 + st.idleSeed) % 1);
        if (u < 0.22) { const k = u / 0.22; armRx = lerp(-0.35, -2.15, smooth(0, 1, k)); foreRx = -0.5; chestY = 0.16; }
        else if (u < 0.34) { const k = (u - 0.22) / 0.12; armRx = lerp(-2.15, -0.45, k * k); foreRx = -0.2; chestY = lerp(0.16, -0.2, k); spineX += 0.12 * k; }
        else { armRx = -0.35; foreRx = -0.1; chestY = 0; }
      }
      // 대기 중 고개 돌리기(NPC·주민·AI 모험가)
      if (!moving && !inWindup && !inSwing && st.lookAround) {
        headY += (Math.sin(t * 0.55 + st.headPhase) * 0.48 + Math.sin(t * 0.23 + st.headPhase * 1.7) * 0.22);
        chestY += Math.sin(t * 0.42 + st.headPhase) * 0.08;
      }
      // 피격 반동
      if (st.flash > 0.001) {
        const hk = Math.min(1, st.flash / 0.16);
        spineX -= 0.3 * hk; headX -= 0.22 * hk; chestX -= 0.12 * hk;
        armRx -= 0.2 * hk; armLx -= 0.15 * hk;
      }
    } else {
      // 사망 — 팔·고개가 힘없이 늘어짐
      armLx = -0.25 * deadK; armLz = 0.55 * deadK; foreLx = -0.3 * deadK;
      armRx = -0.2 * deadK; armRz = -0.55 * deadK; foreRx = -0.3 * deadK;
      headX = 0.35 * deadK; spineX = 0.2 * deadK; chestY = 0;
    }

    setT('spine', spineX, spineY, spineZ);
    setT('chest', chestX, chestY, chestZ);
    setT('neck', headX * 0.4, headY * 0.4, 0);
    setT('head', headX, headY, headZ);
    setT('upperArmL', armLx, armLy, armLz);
    setT('upperArmR', armRx, armRy, armRz);
    setT('forearmL', foreLx, 0, 0);
    setT('forearmR', foreRx, 0, 0);
    setT('handR', handRx, 0, 0);
    setT('handL', 0, 0, 0);

    // ── 망토/날개 ──
    const flow = moving ? 0.24 : 0.03;
    const capes = ['cape1', 'cape2', 'cape3'];
    for (let i = 0; i < 3; i += 1) {
      const nm = capes[i];
      if (!B[nm]) continue;
      const wav = Math.sin(t * 2.4 + st.idleSeed + i * 0.7) * (moving ? 0.07 : 0.03);
      let cx = flow * (0.7 + i * 0.35) + wav;
      let cz = Math.sin(t * 1.6 + st.idleSeed + i * 0.5) * 0.03;
      if (specAuraWing()) { cz = (i === 0 ? 0 : 0.04) + Math.sin(t * 2.0 + st.idleSeed + i) * 0.06; }
      if (deadK > 0.01) cx += deadK * 0.2;
      setT(nm, cx, 0, cz);
    }

    // ── 관절 보간(과도한 스냅 방지) ──
    const fast = (inSwing || inWindup) ? 22 : 13;
    const kf = dt > 0 ? (1 - Math.exp(-dt * fast)) : 1;
    for (const key of Object.keys(_t)) {
      const b = B[key];
      if (!b) continue;
      const r = rest(key);
      const tg = _t[key];
      b.rotation.x += (tg[0] - b.rotation.x) * kf;
      b.rotation.y += (tg[1] - b.rotation.y) * kf;
      b.rotation.z += (tg[2] - b.rotation.z) * kf;
      void r;
    }

    // 몸통(보브·기울기·숨쉬기)
    const prevY = body.position.y;
    body.position.set(0, prevY + (bodyY - prevY) * kf, 0);
    body.rotation.x += ((bodyLean + chestX * 0.25) - body.rotation.x) * kf;
    body.rotation.z += (bodyRoll - body.rotation.z) * kf;
    body.scale.set(1, 1, 1);
  }

  function specAuraWing() {
    const sp = kindSpec(model.actorKind);
    return !!(sp && (sp.race === 'demon') && model.actorKind === 'corrupted_demon');
  }

  function applyFlash(flash) {
    if (!matsObj) return;
    const f = clamp(flash * 5.2, 0, 0.86);
    if (Math.abs(f - st.lastFlashF) < 0.004) return;
    st.lastFlashF = f;
    for (const m of matsObj.list) {
      const base = m.userData.a3dBaseEmissive;
      const bi = m.userData.a3dBaseIntensity || 0;
      if (!base || !m.emissive) continue;
      if (f <= 0.001) { m.emissive.copy(base); m.emissiveIntensity = bi; }
      else {
        m.emissive.copy(base).lerp(FLASH_COLOR, f);
        m.emissiveIntensity = Math.max(bi, 0) + f * 1.6;
      }
    }
  }
  const FLASH_COLOR = new THREE.Color(0xfff0dc);

  model.update = (dt, t, ctx) => {
    const c = ctx && typeof ctx === 'object' ? ctx : {};
    const d = isNum(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    st.t = isNum(t) ? t : (st.t + d);
    // 이동 감지(그룹 위치 변화 — 액터 로컬 좌표)
    const gx = group.position.x, gz = group.position.z;
    if (st.prevX != null && d > 0) {
      const dist = Math.hypot(gx - st.prevX, gz - st.prevZ);
      st.curSpeed = dist / d;
      st.moving = st.curSpeed > 0.18 || !!st.aiMoving;
    } else if (st.prevX == null) { st.curSpeed = 0; st.moving = !!c.moving; }
    st.prevX = gx; st.prevZ = gz;
    if (st.aiMoving) st.moving = true;
    // 보행 위상
    if (st.moving) {
      const cad = (st.heavy ? 5.2 : 7.4) * clamp(st.curSpeed / 2.2, 0.62, 1.5);
      st.phase += d * (st.curSpeed > 0.05 ? cad : 7.0);
    }
    // 홀드 타이머
    if (st.atkHold > 0) {
      st.atkHold -= d;
      if (st.atkHold <= 0 && st.atkPending) {
        st.atkPending = false;
        st.swingDur = st.atkStyle === 'bow' ? 0.28 : (st.heavy ? 0.46 : 0.36);
        st.swingT = st.swingDur;
      }
    }
    if (st.swingT > 0) st.swingT = Math.max(0, st.swingT - d);
    if (st.swingT === 0 && st.atkPeak < 0) st.atkPeak = 0;
    if (st.blockHold > 0) st.blockHold -= d;
    if (st.bowHold > 0) st.bowHold -= d;
    if (isNum(c.flash)) st.flash = Math.max(0, c.flash);
    else if (d > 0) st.flash = Math.max(0, st.flash - d * 3.5);
    // 사망 판정(그룹 회전 또는 ctx.dead)
    const gxRot = group.rotation.x;
    const deadNow = !!c.dead || gxRot < -0.1;
    if (deadNow) {
      const k = clamp(c.dead ? Math.max(st.deadK + d * 2.4, -gxRot / (Math.PI * 0.48)) : -gxRot / (Math.PI * 0.48), 0, 1);
      st.deadK += (k - st.deadK) * Math.min(1, d * 10 + (d === 0 ? 1 : 0));
    } else {
      st.deadK += (0 - st.deadK) * Math.min(1, d * 10 + (d === 0 ? 1 : 0));
      if (st.deadK < 0.005) st.deadK = 0;
    }
    applyFlash(st.flash);
    applyBones(model.bones, d, c);
    // 스태프 오브·발광 파츠 맥동
    if (staffOrb) {
      const k = 1 + 0.12 * Math.sin(st.t * 3.0 + st.idleSeed) + (st.swingT > 0 || st.atkHold > 0 ? 0.35 : 0);
      staffOrb.scale.setScalar(k);
    }
    if (auraHandle && typeof auraHandle.update === 'function') { try { auraHandle.update(st.t); } catch (e) { /* noop */ } }
    if (model.blob) model.blob.visible = group.visible;
  };

  model.updateState = () => st;
  // 초기 포즈 1회 적용
  applyBones(model.bones, 0, {});
  return model;
}

export default {
  MODULE_ID, MODULE_VERSION, BONES_22, NATURAL_HEIGHT, GROUP_SCALE_HINT,
  resolveActorKind, actorClassGroup, kindSpec, createActor3D,
};
