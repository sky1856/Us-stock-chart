// test_act1_combat_decals_presets_v49.js — III6 독립 Node QA (프레임워크 없음)
// 실행: node medieval-guild/qa/test_act1_combat_decals_presets_v49.js
import assert from 'node:assert/strict';
import {
  DECAL_PRESETS, DECAL_KINDS, DECAL_TRIGGERS, LIMITS, VERIFICATION_LEVELS,
  getDecalPreset, listDecalPresets, validateDecalPreset, validateDecalPresetList,
  planDecalSpawn, planDecalExpiry,
} from '../src/rpg/act1_combat_decals_presets_v49.js';

let checks = 0;
function check(name, fn) {
  fn();
  checks += 1;
  console.log(`ok ${checks} - ${name}`);
}
function clonePreset(id) {
  const p = getDecalPreset(id);
  return { ...p, triggers: [...p.triggers] };
}

// --- 내장 프리셋 -----------------------------------------------------------
check('내장 프리셋 9개, 3종류 x 3트리거 커버리지 검증 통과', () => {
  assert.equal(DECAL_PRESETS.length, 9);
  const result = validateDecalPresetList(DECAL_PRESETS.map((p) => clonePreset(p.id)));
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  for (const kind of DECAL_KINDS) {
    for (const trigger of DECAL_TRIGGERS) {
      assert.equal(listDecalPresets({ kind, trigger }).length, 1);
    }
  }
});

check('모든 프리셋 mobile <= desktop, 크기/수명/페이드 순서, 동결', () => {
  for (const p of DECAL_PRESETS) {
    assert.ok(p.maxSlotsMobile <= p.maxSlotsDesktop, p.id);
    assert.ok(p.sizeMin <= p.sizeMax, p.id);
    assert.ok(p.fadeMs <= p.lifetimeMs, p.id);
    assert.ok(Object.isFrozen(p) && Object.isFrozen(p.triggers), p.id);
  }
  assert.ok(Object.isFrozen(DECAL_PRESETS));
});

check('VERIFICATION_LEVELS: 모듈 QA만 verified, 통합/렌더/실기기 unverified', () => {
  const byLevel = Object.fromEntries(VERIFICATION_LEVELS.map((v) => [v.level, v.status]));
  assert.equal(byLevel['module-qa'], 'verified-by-node-tests');
  assert.equal(byLevel['main-integration'], 'unverified');
  assert.equal(byLevel['decal-render'], 'unverified');
  assert.equal(byLevel['real-device'], 'unverified');
});

check('get/list 조회와 필터, 위조 필터 거부', () => {
  assert.equal(getDecalPreset('blood_kill').nameKo, '혈흔 처치');
  assert.equal(getDecalPreset('nope'), null);
  assert.equal(getDecalPreset('__proto__'), null);
  assert.equal(getDecalPreset('constructor'), null);
  assert.equal(getDecalPreset(42), null);
  assert.equal(listDecalPresets().length, 9);
  assert.equal(listDecalPresets({ kind: 'blood' }).length, 3);
  assert.equal(listDecalPresets({ trigger: 'kill' }).length, 3);
  assert.throws(() => listDecalPresets({ kind: 'BLOOD' }), /invalid:kind/);
  assert.throws(() => listDecalPresets({ trigger: 'kill ' }), /invalid:trigger/);
  assert.throws(() => listDecalPresets({ kind: 'blood', extra: 1 }), /extra:extra/);
});

// --- 크기 클램프 (피해량 비례) ----------------------------------------------
check('크기: 피해 0=sizeMin, 기준 절반=중간, 기준 이상=sizeMax 클램프', () => {
  const at = (damage) => planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage, nowMs: 1000, device: 'desktop' }, [],
  ).size;
  assert.equal(at(0), 0.3);
  assert.equal(at(50), 0.6);
  assert.equal(at(100), 0.9);
  assert.equal(at(999999), 0.9);
});

check('생성 계획 필드: 수명/페이드/투명도/색/우선순위 파생', () => {
  const plan = planDecalSpawn(
    { kind: 'ice_frost', trigger: 'skill', damage: 150, nowMs: 10000, device: 'mobile' }, [],
  );
  assert.equal(plan.action, 'spawn');
  assert.equal(plan.presetId, 'ice_frost_skill');
  assert.equal(plan.size, 1.3);
  assert.equal(plan.expiresAtMs, 19000);
  assert.equal(plan.fadeStartMs, 16500);
  assert.equal(plan.opacity, 0.7);
  assert.equal(plan.colorHex, '#D8F1FA');
  assert.equal(plan.capacity, 16);
  assert.equal(plan.evictSlotId, null);
  assert.ok(Object.isFrozen(plan));
});

// --- 슬롯 경계/교체 -----------------------------------------------------------
function fillPool(presetId, count, startMs) {
  return Array.from({ length: count }, (_, i) => ({
    slotId: `s${i}`, presetId, spawnedAtMs: startMs + i,
  }));
}

check('슬롯 경계: 상한-1이면 교체 없이 생성, 상한이면 최고령 저우선 교체', () => {
  const cap = getDecalPreset('blood_hit').maxSlotsMobile; // 24
  const under = planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 10, nowMs: 5000, device: 'mobile' },
    fillPool('blood_hit', cap - 1, 1000),
  );
  assert.equal(under.action, 'spawn');
  assert.equal(under.evictSlotId, null);
  const full = planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 10, nowMs: 5000, device: 'mobile' },
    fillPool('blood_hit', cap, 1000),
  );
  assert.equal(full.action, 'spawn');
  assert.equal(full.evictSlotId, 's0'); // 동률 우선순위 -> 가장 오래된 것
});

check('교체 우선순위: 처치(90)가 가득 찬 풀에서 타격(30)부터 교체', () => {
  const cap = getDecalPreset('blood_kill').maxSlotsMobile;
  const active = [
    ...fillPool('blood_kill', cap - 1, 1000),
    { slotId: 'hit-old', presetId: 'blood_hit', spawnedAtMs: 4000 },
  ];
  const plan = planDecalSpawn(
    { kind: 'blood', trigger: 'kill', damage: 500, nowMs: 5000, device: 'mobile' }, active,
  );
  assert.equal(plan.action, 'spawn');
  assert.equal(plan.evictSlotId, 'hit-old');
});

check('전부 고우선이면 skip (타격이 처치 데칼을 밀어내지 않음)', () => {
  const cap = getDecalPreset('blood_hit').maxSlotsMobile;
  const plan = planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 10, nowMs: 5000, device: 'mobile' },
    fillPool('blood_kill', cap, 1000),
  );
  assert.equal(plan.action, 'skip');
  assert.equal(plan.reason, 'slot-full-higher-priority');
  assert.equal(plan.evictSlotId, null);
});

check('만료된 슬롯이 먼저 비워져 교체 없이 생성', () => {
  const cap = getDecalPreset('blood_hit').maxSlotsMobile;
  const active = fillPool('blood_hit', cap, 0); // 수명 8000, now=9000이면 전부 만료
  const plan = planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 10, nowMs: 9000, device: 'mobile' }, active,
  );
  assert.equal(plan.action, 'spawn');
  assert.equal(plan.evictSlotId, null);
  assert.equal(plan.poolCount, 0);
  assert.equal(plan.expiredSlotIds.length, cap);
});

check('다른 종류 풀은 서로 영향을 주지 않음', () => {
  const cap = getDecalPreset('fire_scorch_hit').maxSlotsMobile;
  const plan = planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 10, nowMs: 5000, device: 'mobile' },
    fillPool('fire_scorch_kill', cap, 1000),
  );
  assert.equal(plan.action, 'spawn');
  assert.equal(plan.poolCount, 0);
});

// --- 만료/페이드 계획 ---------------------------------------------------------
check('만료 경계: expiresAt 정확히 도달하면 만료, 직전은 페이드 중', () => {
  const active = [{ slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 1000 }];
  // lifetime 8000 -> 만료 9000, fade 2000 -> 페이드 시작 7000
  const before = planDecalExpiry(active, 6999);
  assert.equal(before.expiredCount, 0);
  assert.equal(before.fading.length, 0);
  assert.equal(before.liveCount, 1);
  const mid = planDecalExpiry(active, 8000);
  assert.equal(mid.fading.length, 1);
  assert.equal(mid.fading[0].fadeProgress, 0.5);
  assert.equal(mid.fading[0].opacity, 0.375);
  const at = planDecalExpiry(active, 9000);
  assert.equal(at.expiredCount, 1);
  assert.equal(at.expired[0].slotId, 'a');
  assert.equal(at.liveCount, 0);
});

check('만료 계획 정렬 결정성: 만료 시각 -> slotId', () => {
  const active = [
    { slotId: 'b', presetId: 'blood_hit', spawnedAtMs: 0 },
    { slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 0 },
    { slotId: 'c', presetId: 'ice_frost_hit', spawnedAtMs: 0 },
  ];
  const plan = planDecalExpiry(active, 100000);
  assert.deepEqual(plan.expired.map((e) => e.slotId), ['c', 'a', 'b']);
});

// --- 닷 반례: descriptor 스냅샷 fail-closed ----------------------------------
check('던지는 getter는 실행되지 않고 거부된다 (이벤트/프리셋/중첩)', () => {
  let invoked = 0;
  const evilEvent = { kind: 'blood', trigger: 'hit', nowMs: 0, device: 'desktop' };
  Object.defineProperty(evilEvent, 'damage', {
    enumerable: true, get() { invoked += 1; throw new Error('boom'); },
  });
  assert.throws(() => planDecalSpawn(evilEvent, []), /accessor-or-hidden-field/);
  const evilPreset = clonePreset('blood_hit');
  Object.defineProperty(evilPreset, 'sizeMin', {
    enumerable: true, get() { invoked += 1; return 0.3; },
  });
  assert.equal(validateDecalPreset(evilPreset).ok, false);
  const evilActive = [{ slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 0 }];
  Object.defineProperty(evilActive[0], 'spawnedAtMs', {
    enumerable: true, get() { invoked += 1; return 0; },
  });
  assert.throws(() => planDecalExpiry(evilActive, 0), /accessor-or-hidden-field/);
  assert.equal(invoked, 0);
});

check('sparse 배열 거부 (triggers/활성 목록/프리셋 목록)', () => {
  const p = clonePreset('blood_hit');
  p.triggers = new Array(2);
  p.triggers[0] = 'hit';
  assert.equal(validateDecalPreset(p).ok, false);
  const sparseActive = new Array(2);
  sparseActive[1] = { slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 0 };
  assert.throws(() => planDecalExpiry(sparseActive, 0), /sparse-or-extra-array/);
  const sparseList = new Array(1);
  assert.equal(validateDecalPresetList(sparseList).ok, false);
});

check('프로토타입 키 거부와 오염 없음', () => {
  const parsed = JSON.parse('{"__proto__":{"polluted":true}}');
  assert.equal(validateDecalPreset(parsed).ok, false);
  assert.equal({}.polluted, undefined);
  const p = clonePreset('blood_hit');
  p.id = 'constructor';
  assert.equal(validateDecalPreset(p).ok, false);
  assert.throws(
    () => planDecalSpawn({ kind: 'blood', trigger: '__proto__', damage: 1, nowMs: 0, device: 'desktop' }, []),
    /invalid:trigger/,
  );
  const customProto = Object.create({ inherited: 1 });
  Object.assign(customProto, clonePreset('blood_hit'));
  assert.equal(validateDecalPreset(customProto).ok, false);
});

check('중복/누락/추가 필드 거부', () => {
  const list = DECAL_PRESETS.map((p) => clonePreset(p.id));
  list.push(clonePreset('blood_hit'));
  assert.equal(validateDecalPresetList(list).ok, false);
  const missing = DECAL_PRESETS.slice(0, 8).map((p) => clonePreset(p.id));
  const missingResult = validateDecalPresetList(missing);
  assert.equal(missingResult.ok, false);
  assert.ok(missingResult.errors.some((e) => e.startsWith('missing-combo:')));
  const p = clonePreset('blood_hit');
  delete p.opacity;
  assert.equal(validateDecalPreset(p).ok, false);
  const extra = { ...clonePreset('blood_hit'), speed: 1 };
  assert.equal(validateDecalPreset(extra).ok, false);
  const dupTrigger = clonePreset('blood_hit');
  dupTrigger.triggers = ['hit', 'hit'];
  assert.equal(validateDecalPreset(dupTrigger).ok, false);
  assert.throws(() => planDecalExpiry([
    { slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 0 },
    { slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 1 },
  ], 10), /duplicate:slotId/);
});

check('종류별 슬롯 풀 상한 불일치 거부', () => {
  const list = DECAL_PRESETS.map((p) => clonePreset(p.id));
  list[0].maxSlotsDesktop = 47;
  const result = validateDecalPresetList(list);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((e) => e.startsWith('slot-pool-mismatch:')));
});

// --- 닷 반례: 수치/이름/위조 ---------------------------------------------------
check('거대 수치/NaN/Infinity/음수 거부', () => {
  const base = { kind: 'blood', trigger: 'hit', damage: 1, nowMs: 0, device: 'desktop' };
  for (const damage of [NaN, Infinity, -Infinity, -1, LIMITS.maxDamage + 1, '10', null]) {
    assert.throws(() => planDecalSpawn({ ...base, damage }, []), /invalid:damage/);
  }
  for (const nowMs of [NaN, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => planDecalSpawn({ ...base, nowMs }, []), /invalid:nowMs/);
  }
  const huge = clonePreset('blood_hit');
  huge.sizeMax = 1e9;
  assert.equal(validateDecalPreset(huge).ok, false);
  const hugeSlots = clonePreset('blood_hit');
  hugeSlots.maxSlotsDesktop = 1e9;
  assert.equal(validateDecalPreset(hugeSlots).ok, false);
  const nanOpacity = clonePreset('blood_hit');
  nanOpacity.opacity = NaN;
  assert.equal(validateDecalPreset(nanOpacity).ok, false);
});

check('크기/수명 역전, mobile>desktop, 경계값', () => {
  const inverted = clonePreset('blood_hit');
  inverted.sizeMin = 1;
  inverted.sizeMax = 0.5;
  assert.ok(validateDecalPreset(inverted).errors.includes('size-inverted'));
  const fadeOver = clonePreset('blood_hit');
  fadeOver.fadeMs = fadeOver.lifetimeMs + 1;
  assert.ok(validateDecalPreset(fadeOver).errors.includes('fade-exceeds-lifetime'));
  const mobileOver = clonePreset('blood_hit');
  mobileOver.maxSlotsMobile = mobileOver.maxSlotsDesktop + 1;
  assert.ok(validateDecalPreset(mobileOver).errors.includes('mobile-slots-exceed-desktop'));
  const edge = clonePreset('blood_hit');
  edge.sizeMin = edge.sizeMax;
  edge.fadeMs = edge.lifetimeMs;
  edge.maxSlotsMobile = edge.maxSlotsDesktop;
  edge.opacity = 1;
  assert.equal(validateDecalPreset(edge).ok, true);
  const zeroSlots = clonePreset('blood_hit');
  zeroSlots.maxSlotsMobile = 0;
  assert.equal(validateDecalPreset(zeroSlots).ok, false);
  const fractional = clonePreset('blood_hit');
  fractional.priority = 30.5;
  assert.equal(validateDecalPreset(fractional).ok, false);
});

check('숫자·영어 이름 거부, 한글 이름만 허용', () => {
  for (const nameKo of ['Blood Hit', '혈흔1', '123', '', ' 혈흔', '혈흔 ', '혈흔!']) {
    const p = clonePreset('blood_hit');
    p.nameKo = nameKo;
    assert.equal(validateDecalPreset(p).ok, false, nameKo);
  }
  const ok = clonePreset('blood_hit');
  ok.nameKo = '붉은 혈흔';
  assert.equal(validateDecalPreset(ok).ok, true);
});

check('트리거/종류/기기 위조 거부', () => {
  const base = { kind: 'blood', trigger: 'hit', damage: 1, nowMs: 0, device: 'desktop' };
  for (const trigger of ['HIT', 'hit ', ' hit', 'hits', '', 1, null]) {
    assert.throws(() => planDecalSpawn({ ...base, trigger }, []), /invalid:trigger/);
  }
  for (const kind of ['Blood', 'blood ', 'fire', '__proto__']) {
    assert.throws(() => planDecalSpawn({ ...base, kind }, []), /invalid:kind/);
  }
  for (const device of ['Mobile', 'tablet', '']) {
    assert.throws(() => planDecalSpawn({ ...base, device }, []), /invalid:device/);
  }
  const p = clonePreset('blood_hit');
  p.triggers = ['HIT'];
  assert.equal(validateDecalPreset(p).ok, false);
});

check('활성 데칼 위조 거부: 미지 프리셋/미래 생성/우선순위 주입', () => {
  assert.throws(() => planDecalExpiry(
    [{ slotId: 'a', presetId: 'blood_hacked', spawnedAtMs: 0 }], 10,
  ), /unknown:presetId/);
  assert.throws(() => planDecalSpawn(
    { kind: 'blood', trigger: 'hit', damage: 1, nowMs: 100, device: 'desktop' },
    [{ slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 101 }],
  ), /spawned-in-future/);
  assert.throws(() => planDecalExpiry(
    [{ slotId: 'a', presetId: 'blood_hit', spawnedAtMs: 0, priority: 100 }], 10,
  ), /extra:priority/);
  assert.throws(() => planDecalExpiry(
    [{ slotId: '__proto__', presetId: 'blood_hit', spawnedAtMs: 0 }], 10,
  ), /invalid:slotId/);
});

check('색상 형식, id-종류 불일치 거부', () => {
  for (const colorHex of ['7A1014', '#7a1014', '#7A101', '#GGGGGG', 'red']) {
    const p = clonePreset('blood_hit');
    p.colorHex = colorHex;
    assert.equal(validateDecalPreset(p).ok, false, colorHex);
  }
  const mismatch = clonePreset('blood_hit');
  mismatch.id = 'ice_frost_hit';
  assert.ok(validateDecalPreset(mismatch).errors.includes('id-kind-mismatch'));
});

check('입력 불변과 결정성: 같은 입력 같은 계획, 원본 무변경', () => {
  const event = { kind: 'fire_scorch', trigger: 'kill', damage: 250, nowMs: 5000, device: 'desktop' };
  const active = [{ slotId: 'x', presetId: 'fire_scorch_hit', spawnedAtMs: 1000 }];
  const eventCopy = JSON.stringify(event);
  const activeCopy = JSON.stringify(active);
  const first = planDecalSpawn(event, active);
  const second = planDecalSpawn(event, active);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(event), eventCopy);
  assert.equal(JSON.stringify(active), activeCopy);
});

check('취소된 프록시 등 descriptor 접근 실패도 fail-closed', () => {
  const { proxy, revoke } = Proxy.revocable({}, {});
  revoke();
  assert.equal(validateDecalPreset(proxy).ok, false);
  assert.throws(() => planDecalExpiry(proxy, 0));
});

console.log(`PASS ${checks}/${checks}`);
