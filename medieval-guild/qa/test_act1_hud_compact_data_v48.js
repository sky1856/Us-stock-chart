// DDD7 QA: 컴팩트 HUD · 시설 거리 마커 · 월드맵 한글 라벨
import {
  VERIFICATION_LEVELS, HUD_ELEMENTS, FACILITIES, WORLD_LABELS,
  validateHudElement, validateFacility, validateWorldLabel, validateCatalog,
  getHudElement, getFacility, getWorldLabel, koreanLabelFor,
  distanceLabel, bearingLabel, planFacilityMarkers, planCompactHud,
  planWorldMapLabels,
} from '../src/rpg/act1_hud_compact_data_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass++; } else { fail++; console.log('FAIL', name); }
}
const clone = (o) => JSON.parse(JSON.stringify(o));

// 카탈로그 기본
check('verification levels', VERIFICATION_LEVELS.module === 'module-qa-only'
  && VERIFICATION_LEVELS.integration === 'unverified');
check('counts', HUD_ELEMENTS.length === 12 && FACILITIES.length === 8 && WORLD_LABELS.length === 16);
check('catalog ok', validateCatalog({
  hudElements: HUD_ELEMENTS, facilities: FACILITIES, worldLabels: WORLD_LABELS,
}).ok);
check('all hud valid', HUD_ELEMENTS.every((e) => validateHudElement(e).ok));
check('all facility valid', FACILITIES.every((e) => validateFacility(e).ok));
check('all label valid', WORLD_LABELS.every((e) => validateWorldLabel(e).ok));
check('korean labels', koreanLabelFor('blood_lord') === null
  && koreanLabelFor('abyss_altar') === '심연 제단'
  && koreanLabelFor('blacksmith') === '대장간'
  && koreanLabelFor('facility_markers') === '시설 안내'
  && koreanLabelFor('constructor') === null
  && koreanLabelFor('__proto__') === null
  && koreanLabelFor(42) === null);
check('getters reject forged', getHudElement('archer') === null
  && getFacility('paladin') === null && getWorldLabel('constructor') === null);

// 항목 반례
{
  const e = clone(HUD_ELEMENTS[0]); e.label = 'HP Bar';
  check('english hud label rejected', !validateHudElement(e).ok);
  const e2 = clone(HUD_ELEMENTS.find((x) => x.id === 'menu_button')); e2.width = 43;
  check('touch <44 rejected', !validateHudElement(e2).ok);
  const e3 = clone(HUD_ELEMENTS.find((x) => x.id === 'facility_markers')); e3.anchor = 'top_right';
  check('marker anchor fixed top_left', !validateHudElement(e3).ok);
  const e4 = clone(HUD_ELEMENTS[0]); e4.width = 1e250;
  check('huge width rejected', !validateHudElement(e4).ok);
  const e5 = clone(HUD_ELEMENTS[0]); e5.extra = 1;
  check('extra key rejected', !validateHudElement(e5).ok);
  const f = clone(FACILITIES[0]); f.zoneId = 'byron_plain';
  check('facility outside town rejected', !validateFacility(f).ok);
  const f2 = clone(FACILITIES[0]); f2.x = Number.MAX_VALUE;
  check('huge coord rejected', !validateFacility(f2).ok);
  const l = clone(WORLD_LABELS.find((x) => x.id === 'merchant')); l.minZoom = 0;
  check('facility label low zoom rejected', !validateWorldLabel(l).ok);
  const l2 = clone(WORLD_LABELS[0]); l2.zoneId = 'byron_plain';
  check('zone label mismatch rejected', !validateWorldLabel(l2).ok);
  const l3 = clone(WORLD_LABELS[0]); l3.shortLabel = '아르덴성마을긴이름';
  check('long shortLabel rejected', !validateWorldLabel(l3).ok);
}
// 카탈로그 반례: 중복/누락/라벨 불일치/간격
{
  const dup = clone(HUD_ELEMENTS); dup[1] = clone(dup[0]);
  check('duplicate hud rejected', !validateCatalog({
    hudElements: dup, facilities: FACILITIES, worldLabels: WORLD_LABELS,
  }).ok);
  const missing = clone(FACILITIES).slice(0, 7);
  check('missing facility rejected', !validateCatalog({
    hudElements: HUD_ELEMENTS, facilities: missing, worldLabels: WORLD_LABELS,
  }).ok);
  const mismatch = clone(WORLD_LABELS);
  mismatch.find((x) => x.id === 'merchant').label = '잡화점';
  check('facility label mismatch rejected', !validateCatalog({
    hudElements: HUD_ELEMENTS, facilities: FACILITIES, worldLabels: mismatch,
  }).ok);
  const crowded = clone(FACILITIES);
  crowded[1].x = crowded[0].x + 1; crowded[1].z = crowded[0].z;
  check('facility gap rejected', !validateCatalog({
    hudElements: HUD_ELEMENTS, facilities: crowded, worldLabels: WORLD_LABELS,
  }).ok);
  const sparse = clone(HUD_ELEMENTS); delete sparse[3];
  check('sparse hud rejected', !validateCatalog({
    hudElements: sparse, facilities: FACILITIES, worldLabels: WORLD_LABELS,
  }).ok);
}
// 던지는 getter 미실행
{
  let calls = 0;
  const evil = { ...clone(HUD_ELEMENTS[0]) };
  Object.defineProperty(evil, 'label', {
    enumerable: true, get() { calls++; throw new Error('boom'); },
  });
  check('throwing getter not called (hud)', !validateHudElement(evil).ok && calls === 0);
  const evilInput = { zoneId: 'arden_castle', playerX: 0, playerZ: 0 };
  Object.defineProperty(evilInput, 'discoveredIds', {
    enumerable: false, get() { calls++; throw new Error('boom'); },
  });
  check('non-enumerable getter not called (markers)',
    !planFacilityMarkers(evilInput).ok && calls === 0);
  const evilArr = ['merchant'];
  Object.defineProperty(evilArr, '0', {
    enumerable: true, get() { calls++; throw new Error('boom'); },
  });
  check('array element getter not called',
    !planFacilityMarkers({
      zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: evilArr,
    }).ok && calls === 0);
}

// 거리 라벨 경계
check('distance labels', distanceLabel(0) === '도착' && distanceLabel(3) === '도착'
  && distanceLabel(3.4) === '3m' && distanceLabel(42.4) === '42m'
  && distanceLabel(999.4) === '999m' && distanceLabel(1000) === '1.0km'
  && distanceLabel(12345) === '12.3km'
  && distanceLabel(-1) === null && distanceLabel(NaN) === null
  && distanceLabel(Infinity) === null && distanceLabel(1e250) === null
  && distanceLabel('42') === null);
check('bearings', bearingLabel(0, -10) === '북' && bearingLabel(10, 0) === '동'
  && bearingLabel(0, 10) === '남' && bearingLabel(-10, 0) === '서'
  && bearingLabel(10, -10) === '북동' && bearingLabel(-10, 10) === '남서'
  && bearingLabel(0, 0) === '도착' && bearingLabel(NaN, 0) === null);

// 시설 마커 계획
{
  const all = FACILITIES.map((f) => f.id);
  const plan = planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 18, playerZ: -6, discoveredIds: all,
  });
  check('markers sorted + arrival first', plan.ok && plan.visible
    && plan.anchor === 'top_left' && plan.markers.length === 3
    && plan.markers[0].id === 'merchant' && plan.markers[0].arrived
    && plan.markers[0].text === '상인 도착'
    && plan.markers[1].distanceM <= plan.markers[2].distanceM
    && /m$/.test(plan.markers[1].distanceLabel));
  const capped = planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: all, maxMarkers: 8,
  });
  check('markers cap 8', capped.ok && capped.markers.length === 8);
  const partial = planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: ['guild'],
  });
  check('undiscovered excluded', partial.ok && partial.markers.length === 1
    && partial.markers[0].id === 'guild');
  const field = planFacilityMarkers({
    zoneId: 'blood_wasteland', playerX: 0, playerZ: 0, discoveredIds: all,
  });
  check('markers hidden outside town', field.ok && field.visible === false
    && field.markers.length === 0);
  check('forged discovered rejected', !planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: ['constructor'],
  }).ok);
  check('duplicate discovered rejected', !planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: ['guild', 'guild'],
  }).ok);
  check('huge player coord rejected', !planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 1e250, playerZ: 0, discoveredIds: all,
  }).ok);
  check('bad maxMarkers rejected', !planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: all, maxMarkers: 9,
  }).ok && !planFacilityMarkers({
    zoneId: 'arden_castle', playerX: 0, playerZ: 0, discoveredIds: all, maxMarkers: 0,
  }).ok);
}

// 컴팩트 HUD 배치
{
  const town = planCompactHud({ width: 390, height: 844, context: 'town' });
  const ids = town.elements.map((e) => e.id);
  check('portrait town layout', town.ok && town.compact
    && ids.includes('facility_markers') && !ids.includes('boss_bar')
    && town.collapsed.includes('silver_counter')
    && town.collapsed.includes('menu_button'));
  const markerRect = town.elements.find((e) => e.id === 'facility_markers');
  check('facility markers top-left', markerRect.x === 8 && markerRect.y === 48);
  const boss = planCompactHud({ width: 390, height: 844, context: 'boss' });
  check('boss layout has boss bar, no facility markers', boss.ok
    && boss.elements.some((e) => e.id === 'boss_bar')
    && !boss.elements.some((e) => e.id === 'facility_markers'));
  const land = planCompactHud({ width: 844, height: 390, context: 'boss' });
  check('landscape not compact, nothing collapsed', land.ok && !land.compact
    && land.collapsed.length === 0
    && land.elements.some((e) => e.id === 'menu_button'));
  const explore = planCompactHud({ width: 844, height: 390, context: 'explore' });
  check('explore hides town/boss elements', explore.ok
    && !explore.elements.some((e) => e.id === 'facility_markers')
    && !explore.elements.some((e) => e.id === 'boss_bar'));
  check('narrow viewport overflow fail-closed',
    !planCompactHud({ width: 320, height: 844, context: 'town' }).ok);
  check('short viewport overlap fail-closed',
    !planCompactHud({ width: 390, height: 240, context: 'boss' }).ok);
  check('huge viewport rejected',
    !planCompactHud({ width: 1e250, height: 844, context: 'town' }).ok);
  check('forged context rejected',
    !planCompactHud({ width: 390, height: 844, context: 'constructor' }).ok);
  // 모든 요소가 화면 안에 있고 겹치지 않음 (대표 해상도 전 컨텍스트)
  let allFit = true;
  for (const [w, h] of [[390, 844], [844, 390], [820, 1180], [360, 740]]) {
    for (const ctx of ['town', 'explore', 'combat', 'boss']) {
      const p = planCompactHud({ width: w, height: h, context: ctx });
      if (!p.ok) { allFit = false; console.log('layout fail', w, h, ctx, p.reason); }
    }
  }
  check('representative layouts all fit', allFit);
}

// 월드맵 라벨 계획
{
  const z0 = planWorldMapLabels({ zoom: 0, discoveredZoneIds: ['arden_castle'] });
  check('zoom0 zone labels only', z0.ok && z0.labels.length === 4
    && z0.labels.every((l) => l.kind === 'zone'));
  const known = z0.labels.find((l) => l.id === 'arden_castle');
  const unknown = z0.labels.find((l) => l.id === 'blood_wasteland');
  check('undiscovered zone masked', known.label === '아르덴 성' && known.known
    && unknown.label === '미발견 지역' && unknown.shortLabel === '미발견'
    && unknown.known === false);
  const z2 = planWorldMapLabels({
    zoom: 2,
    discoveredZoneIds: ['arden_castle', 'byron_plain', 'blood_wasteland',
      'cursed_forest', 'catacombs', 'blood_corridor', 'abyss_altar'],
  });
  check('zoom2 all labels known', z2.ok && z2.labels.length === 16
    && z2.labels.every((l) => l.known)
    && z2.labels.find((l) => l.id === 'goddess_shrine').label === '여신 성소'
    && z2.labels.find((l) => l.id === 'ash_gate').label === '잿빛 성문');
  const z2unknown = planWorldMapLabels({ zoom: 2, discoveredZoneIds: [] });
  check('facility labels masked without town discovery', z2unknown.ok
    && z2unknown.labels.filter((l) => l.kind === 'facility')
      .every((l) => l.label === '미발견 지역'));
  check('bad zoom rejected', !planWorldMapLabels({ zoom: 4, discoveredZoneIds: [] }).ok
    && !planWorldMapLabels({ zoom: 1.5, discoveredZoneIds: [] }).ok);
  check('forged zone rejected', !planWorldMapLabels({
    zoom: 0, discoveredZoneIds: ['constructor'],
  }).ok);
}

console.log(`QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
