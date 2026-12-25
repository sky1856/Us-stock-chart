// src/v2/config.js — 《꺼져가는 등불의 순례》 v2 단일 기준표 (순수 데이터 · THREE 의존 0 · Node QA에서 바로 import)
// ─────────────────────────────────────────────────────────────────────────────
// · 4직업 고유 파티 규칙: ['warrior','mage','rogue','ranger'] 중 1명 선택 → 나머지 3직업이 고정 순서로 자동 합류(중복 0).
// · 신/인간 로열 로스터: 신 = 여신 초코 v3 (달빛 백금) · 인간 = 아르덴 공주 v6 (흑발 · 진주빛 청람).
//   지금은 절차 폴백(플레이스홀더)이며, 2K .glb 가 도착하면 asset_slots.js 의 glbPath 한 줄만 켜면 된다.
// · 문 훅(inn · forge · shop): interior3d_v95.js(#727) 병합 후 DOOR_HOOKS.interior.ready = true 한 줄로 연결.
// ─────────────────────────────────────────────────────────────────────────────

export const V2_VERSION = '2.0.0';
export const TITLE = '꺼져가는 등불의 순례';
export const SUBTITLE = '새 판 v2 · 아르덴 성채 마을';
export const LEGACY_ARCHIVE_NOTE = 'v93 구버전은 archive/v93-legacy/ 에 안전 보관 · 언제든 복구 가능';

/* ═══════════════════════════════════════════════════════════════════════════
   1) 4직업 · 고유 파티 규칙 (단일 기준표)
   ═══════════════════════════════════════════════════════════════════════════ */
export const CLASS_IDS = Object.freeze(['warrior', 'mage', 'rogue', 'ranger']);
export const PARTY_SIZE = 4;

export const CLASSES = Object.freeze({
  warrior: Object.freeze({
    id: 'warrior', order: 0, name: '전사', en: 'Warrior', icon: '⚔️', role: '근접 선봉',
    color: '#d0533f', accent: '#ff9a78', dark: '#3a1712',
    blurb: '판금과 장검으로 앞줄을 지키는 방패.',
    weaponSlotId: 'weapon-longsword',
  }),
  mage: Object.freeze({
    id: 'mage', order: 1, name: '마법사', en: 'Mage', icon: '🔮', role: '원소 술사',
    color: '#7d6cf0', accent: '#b7acff', dark: '#1a1640',
    blurb: '달빛과 불꽃을 엮는 원소의 지팡이.',
    weaponSlotId: 'weapon-staff',
  }),
  rogue: Object.freeze({
    id: 'rogue', order: 2, name: '도적', en: 'Rogue', icon: '🗡️', role: '그림자 추적',
    color: '#3fae84', accent: '#8ff0c6', dark: '#0f2c22',
    blurb: '발소리 없이 급소를 노리는 쌍단검.',
    weaponSlotId: 'weapon-dagger',
  }),
  ranger: Object.freeze({
    id: 'ranger', order: 3, name: '궁수', en: 'Ranger', icon: '🏹', role: '원거리 사냥꾼',
    color: '#d9a441', accent: '#ffe08a', dark: '#3a2a10',
    blurb: '성벽 너머 바람을 읽는 궁과 화살.',
    weaponSlotId: 'weapon-dagger',
  }),
});

/* 아버지의 유품(시작 무기) 단일 기준표 — 2단계 미리보기(charselect.js)와 3단계 오두막 프롤로그(opening.js)가 같은 값을 쓴다.
 * 2026-12-25 박지훈 님 확정본: 이름·설명란·공통 태그는 이 표가 유일한 원본이다. */
export const HEIRLOOM_TAG = '판매·분해 불가 · 퀘스트 진행 시 5단계(불꽃 오라)까지 자연 진화';
export const FATHER_HEIRLOOMS = Object.freeze({
  warrior: Object.freeze({ name: '녹슨 아버지의 쇠검', desc: '오두막 참나무 상자에 남겨진 낡은 검. 날은 무디고 녹이 슬었지만, 자루를 쥐면 이상할 만큼 손에 익숙하다.' }),
  mage: Object.freeze({ name: '금 간 참나무 지팡이', desc: '오두막 벽에 기대 놓았던 옛 지팡이. 금이 간 수정 끝에서 희미한 온기가 식지 않고 남았다.' }),
  rogue: Object.freeze({ name: '이빨 나간 쌍단검', desc: '낡은 천에 감싸 숨겨 두었던 쌍단검. 손잡이 가죽은 닳았지만 무게중심이 기묘하게 맞는다.' }),
  ranger: Object.freeze({ name: '느슨한 사냥 나무활', desc: '세월을 버틴 묵은 주목나무 활. 시위는 느슨해졌으나 당길 때마다 숲바람이 귓가를 스친다.' }),
});

/**
 * 4직업 고유 파티 규칙 — 플레이어가 1직업 선택 → 나머지 3직업이 '고정 순서'(CLASS_IDS 순)로 자동 합류.
 * 같은 직업은 절대 겹치지 않는다 (ZERO duplicate class).
 * @param {string} pickId
 */
export function computeParty(pickId) {
  if (!CLASS_IDS.includes(pickId)) throw new Error('computeParty: unknown class "' + pickId + '"');
  const companions = CLASS_IDS.filter((id) => id !== pickId); // 고정 순서 유지
  const party = [pickId, ...companions];
  return Object.freeze({
    pickId,
    pick: CLASSES[pickId],
    companions: Object.freeze(companions.map((id) => CLASSES[id])),
    companionIds: Object.freeze(companions),
    party: Object.freeze(party.map((id) => CLASSES[id])),
    partyIds: Object.freeze(party),
    uniqueCount: new Set(party).size,
    duplicateCount: party.length - new Set(party).size,
  });
}

/** 파티 규칙 전수 검증 — 4직업 각각 선택 시 [나 1 + 동료 3] = 4명 전원 고유. Node QA용. */
export function verifyUniquePartyRule() {
  const results = [];
  let ok = true;
  for (const pickId of CLASS_IDS) {
    const p = computeParty(pickId);
    const pass = p.partyIds.length === PARTY_SIZE && p.uniqueCount === PARTY_SIZE && p.duplicateCount === 0
      && !p.companionIds.includes(pickId) && p.companionIds.length === 3;
    if (!pass) ok = false;
    results.push({ pickId, partyIds: [...p.partyIds], companionIds: [...p.companionIds], unique: p.uniqueCount, pass });
  }
  return { ok, results };
}

/* ═══════════════════════════════════════════════════════════════════════════
   2) 신 · 인간 로열 로스터 (2K GLB 교체 대기 플레이스홀더)
   ═══════════════════════════════════════════════════════════════════════════ */
export const ROYAL_ROSTER = Object.freeze({
  goddess: Object.freeze({
    id: 'goddess', side: '신', name: '여신 초코', en: 'Goddess Choco', version: 'v3', slotId: 'goddess',
    hair: '달빛 백금 (moonlight platinum)', palette: Object.freeze(['#eef2ff', '#c3ceff', '#8894e0']),
    glow: '#bfd0ff', glbPath: null, plannedGlb: 'assets/models/characters/goddess-choco-v3.glb',
    note: '달빛 백금 — 2K .glb 도착 시 asset_slots.js 의 goddess.glbPath 한 줄 교체',
  }),
  princess: Object.freeze({
    id: 'princess', side: '인간', name: '아르덴 공주', en: 'Princess Arden', version: 'v6', slotId: 'princess',
    hair: '흑발 (raven hair)', dress: '진주빛 청람 (pearl-blue)', palette: Object.freeze(['#1b1a22', '#dfe9ff', '#6fa8d8']),
    glow: '#8fc4f0', glbPath: null, plannedGlb: 'assets/models/characters/princess-arden-v6.glb',
    note: '흑발 · 진주빛 청람 — 2K .glb 도착 시 asset_slots.js 의 princess.glbPath 한 줄 교체',
  }),
});

/* ═══════════════════════════════════════════════════════════════════════════
   3) 문 훅 — 여관 · 대장간 · 잡화점 (interior3d_v95.js · Draft #727 병합 후 자동 연결)
   ═══════════════════════════════════════════════════════════════════════════ */
export const DOOR_HOOKS = Object.freeze({
  inn: Object.freeze({
    id: 'inn', roomId: 'inn', zone: 'southwest', label: '여관', name: '여관 「잿빛 멧돼지」', icon: '🏠',
    pendingToast: '3D 실내 연결 준비 (#727) — 여관 「잿빛 멧돼지」',
  }),
  forge: Object.freeze({
    id: 'forge', roomId: 'forge', zone: 'east', label: '대장간', name: '대장간 「브란의 화덕」', icon: '🔥',
    pendingToast: '3D 실내 연결 준비 (#727) — 대장간 「브란의 화덕」',
  }),
  shop: Object.freeze({
    id: 'shop', roomId: 'shop', zone: 'southeast', label: '잡화점', name: '잡화점 「만물상」', icon: '🛒',
    pendingToast: '3D 실내 연결 준비 (#727) — 잡화점 「만물상」',
  }),
});

/** interior3d_v95.js 모듈 훅 — Draft #727 (choco/interior3d-v95) 병합 시 ready:true 한 줄이면 문이 열린다. */
export const INTERIOR_MODULE = Object.freeze({
  path: '../../interior3d_v95.js',          // medieval-guild/interior3d_v95.js (src/v2 기준 상대경로)
  ready: false,                              // #727 병합 후 true — 그 전에는 404 없이 준비 토스트만 표시
  exportName: 'createInterior3D',
  note: 'createInterior3D({ container, onExit }) → enterRoom(roomId) / update(dt) / exit() / dispose()',
});

/* ═══════════════════════════════════════════════════════════════════════════
   4) 5구역 마을 기준표 (중앙 신전 광장 + 4방위 구역)
   ═══════════════════════════════════════════════════════════════════════════ */
export const ZONES = Object.freeze({
  center: Object.freeze({ id: 'center', name: '여신 초코 신전 광장', short: '여신 광장', en: 'Goddess Choco Shrine Plaza', icon: '🌙', pos: Object.freeze([0, 0]), accent: '#b9c8ff' }),
  west: Object.freeze({ id: 'west', name: '잿빛 성문', short: '잿빛 성문', en: 'Ashen Gatehouse', icon: '🏰', pos: Object.freeze([-24, 0]), accent: '#d9b98a' }),
  east: Object.freeze({ id: 'east', name: '브란의 화덕', short: '브란의 화덕', en: "Bran's Forge", icon: '🔥', pos: Object.freeze([18.6, -4.4]), accent: '#ff9a52', door: 'forge' }),
  southwest: Object.freeze({ id: 'southwest', name: '잿빛 멧돼지', short: '잿빛 멧돼지', en: 'The Ashen Boar Inn', icon: '🍺', pos: Object.freeze([-11.5, 12.5]), accent: '#ffc46b', door: 'inn' }),
  southeast: Object.freeze({ id: 'southeast', name: '만물상', short: '만물상', en: 'General Store', icon: '🛒', pos: Object.freeze([12.2, 12.0]), accent: '#e7c979', door: 'shop' }),
});
export const ZONE_ORDER = Object.freeze(['center', 'west', 'east', 'southwest', 'southeast']);

/* 아르덴 성채 마을 세계 좌표계 — +X 동쪽 · +Z 남쪽(카메라 쪽) · 1유닛 = 1m */
export const VILLAGE_BOUNDS = Object.freeze({
  halfW: 24, halfD: 16,           // 커튼월 중심선 (모서리 원형 망루 4개)
  plazaRadius: 7.2,               // 중앙 신전 광장 반경
  runeRadius: 4.9,                // 발밑 룬 오라 원판 반경
  towerRadius: 1.87,              // 원형 망루 반경(10.6m 높이 기준)
  gateInnerX: -21.1,              // 성문 안쪽 면
});

/* 카메라 프리셋 — 넓고 시원한 5구역 조망 (데스크톱 1280×720 · 아이폰 가로 844×390 공용) */
export const CAMERA_PRESETS = Object.freeze({
  overview: Object.freeze({ pos: [-1.0, 15.5, 48.5], target: [-1.0, 2.5, -2.2], fov: 45 }),
  center: Object.freeze({ pos: [0.8, 6.4, 13.5], target: [0, 2.4, -0.5], fov: 42 }),
  west: Object.freeze({ pos: [-8.5, 5.6, 9.5], target: [-21.5, 4.6, 0], fov: 44 }),
  east: Object.freeze({ pos: [5.8, 5.8, 6.8], target: [17.2, 2.5, -4.4], fov: 44 }),
  southwest: Object.freeze({ pos: [-2.8, 5.4, 17.5], target: [-11.8, 2.8, 10.5], fov: 44 }),
  southeast: Object.freeze({ pos: [3.2, 5.4, 17.5], target: [12.2, 2.6, 11.0], fov: 44 }),
});

export const HERO_START = Object.freeze({ pos: Object.freeze([0, 0, 5.9]), rotY: Math.PI, radius: 0.42 });
