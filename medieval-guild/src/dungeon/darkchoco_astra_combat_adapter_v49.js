// darkchoco_astra_combat_adapter_v49.js — 《다크 솔트》 다크초코 3D 엔진 v4.9.19 (차기 21탄)
//   「ASTRA 물리 CCD(#502) · 동적 Swept CCD 브로드페이즈(#508) · Replay Core v1(#509) ↔ 다크초코 v4.9 전투/투사체/리플레이 실전 어댑터」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~20탄/모바일/astra 코어 파일 무수정 ·
// import 없는(Three.js · 코어 모듈을 인자로 주입받는) 독립 어댑터 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(추가 0MB) · RenderTarget 0 · 라이트 추가 0 · 드로우콜 추가 0 · Math.random 없음 · DOM 없음 · 결정론.
//
//  이 모듈은 새 렌더러/이펙트가 아니라, main 에 병합된 ASTRA 코어 3종의 계약 위에서 v4.9 전투·투사체·리플레이를
//  안전하게 연결하는 «접착제» 다.  코어 인스턴스/네임스페이스는 호주가 주입한다:
//    · #508 astra_dynamic_ccd_broadphase_v49.js → createDynamicCcdSnapshot
//    · #502 astra_physics_ccd_v49.js            → traceProjectile · createTargetGenerations · createProjectileLedger
//    · #509 astra_replay_core_v1.mjs             → recordReplay · verifyReplay · checksum (VERSION 1)
//
//  ■ ① AstraCombatBroadphaseAdapter — createAstraCombatBroadphaseAdapter(THREE, broadphase, physics, opts)
//    · Three.js 액터 Object3D(또는 {position:{x,y,z}})를 «슬롯 + 세대번호» 로 등록한다(#502 createTargetGenerations).
//      액터는 발밑(월드 위치)~머리 높이의 수직 캡슐(a/b · radius · yOffset)로 스냅샷에 들어간다.
//    · 벽 OBB(#502 sweepSphereOBB 규격 {center, half, yaw})를 직접 넣거나 Three.js Object3D 메시로 등록한다
//      (Object3D 의 월드 위치 center · 월드 Y회전 yaw · userData 없이도 반지름/높이만 지정).
//    · syncSnapshot(): 매 프레임 모든 액터의 Object3D 월드 위치를 읽어 «직전 스냅샷 위치 → 현재 월드 위치» 의 이동량 delta 를 계산하고
//      #508 createDynamicCcdSnapshot 으로 «불변 프레임 스냅샷» 을 만든다(벽 Object3D 도 함께 갱신).
//      스냅샷의 캡슐은 «직전 스냅샷 시점 월드 위치(구간 시작)» 에서 «현재 월드 위치» 까지 delta 로 이동한 스윕(같은 구간을 이동한
//      투사체 p0→p1 과 짝)이다. 첫 스냅샷은 현재 위치 · delta 0. 액터가 멈춰 있으면 delta 0 · 현재 위치 그대로다.
//    · traceProjectile({ p0, p1, type?, radius?, pierce?, ledger?, bounds?, walls?, excludeSlots? }):
//        - 투사체 프리셋 PROJECTILE_PRESETS(arrow · fireball · dash) 또는 비슷한 radius/pierce 로 1틱 선분 p0→p1 을 스윕.
//        - #508 snapshot.query(p0,p1,radius) 로 후보만 추려 #502 traceProjectile 로 «뚫림 없는» 정확한 최초 접촉을 계산한다.
//        - 반환: hits[](관통 포함 접촉 순서) · stop(정지 원인) · stopKind('actor'|'wall'|'boundary'|'none') ·
//          remainingPierce · 각 접촉의 point(월드 피격점) · normal(법선) · t · travel(선분 진행 거리) · 라이브 액터 해석.
//    · commitHits(result, { ledger?, onHit?, onWall?, onBoundary? }): 데미지 확정 직전 «세대번호 라이브 확인 →
//        원장 중복 차단(#502 ledger.record 를 데미지 전에) → onHit» 순으로 접촉을 커밋한다.
//        스냅샷 촬영 후 슬롯이 회수·재사용된 경우(세대번호 불일치)와 이미 맞힌 세대번호는 skipped 로 격리한다.
//    · 등록/해제: registerActor(object, { slot?, radius?, height?, yOffset?, meta? }) → handle.release() · unregisterActor(slot, generation)
//        addWall({ id?, center, half, yaw?, meta? } | { id?, object, half, yawOffset?, meta? }) · removeWall(id) · syncWalls()
//    · createLedger() · getActor(slot) · getWall(id) · stats() · inspect() · dispose() (멱등).
//
//  ■ ② AstraCombatReplayAdapter — createAstraCombatReplayAdapter(replayCore, opts)
//    · #509 astra_replay_core_v1 위에서 1막 전투/보스전 «시드 기반 고정 스텝» 리플레이 테이프를 기록·검증한다.
//    · normalizeZero(value): JSON 안전 값을 깊은 복사하며 -0 → +0 정규화(비유한 수·순환·비JSON 값은 fail-closed TypeError).
//      상태·입력·step 반환값 모두 정규화하므로 -0/0 차이가 해시를 가르는 위양성을 없앤다.
//    · record({ initialState, seed, stepMs, inputs }, step) → tape (기존 core 형식 그대로: version/seed/stepMs/frames[]).
//        옵션 기본값(defaultSeed · defaultStepMs)과 maxTicks 상한을 적용한다. step 오류 시 core 처럼 tick 이 붙은 Error 를 던진다.
//    · tryRecord(config, step) → 오류 tick 을 «격리» 해 { ok:false, tick, reason, kind:'step-or-state-error' } 로 반환(던지지 않음).
//    · verify(tape, step) → { ok, ticks, state, lastHash } 또는
//        해시 발산 { ok:false, kind:'hash-divergence', tick, divergenceTick, expected, actual } 또는
//        step 오류 { ok:false, kind:'step-or-state-error', tick, errorTick, reason } — 오류가 난 tick 을 정확히 보고.
//    · compareTapes(a, b) → 두 테이프의 frames 해시를 tick 순으로 비교해 첫 불일치 tick 을 찾는다.
//    · checksum(value) · stats() · inspect() · dispose() (멱등).
//
//  ■ ③ 통합 메타: BLOCK_META { kind:'combat', deps: ADAPTER_DEPENDENCY_IDS(#502 물리 CCD · #508 Swept 브로드페이즈 · #509 Replay Core) } ·
//      BUDGET_META(추가 드로우콜/텍스처/라이트 0 등). dispose 이후 「동작」 메서드는 모두 DISPOSED_RESULT({ ok:false, reason:'disposed' }) 를 반환한다
//      (MUSE REVIEW #7936312505 반영). commitHits 는 원장 기록(ledger.record) → committed → onHit 순서를 유지하되,
//      onHit·onWall·onBoundary 콜백이 던져도 커밋 보고를 잃지 않도록 try/catch 로 callbackErrors 에 모아 반환한다(원장에 이미 기록된
//      타격은 완료로 남으므로 재커밋해도 ledger 스킵으로 중복 데미지가 없다 — DOT #7936529041 지적 반영).
//
//  ■ 검증: qa/test_darkchoco_v49_part21.js (실제 r147 three.min.js + main 의 #502/#508/#509 코어 실연동 계약 테스트) ·
//          qa/v49_part21_preview.html + qa/smoke_darkchoco_v49_part21.py (Playwright WebGL2 실렌더 스모크) ·
//          python3 qa/lint_modules.py.
// ════════════════════════════════════════════════════════════════════════════

export const MODULE_ID = 'darkchoco_astra_combat_adapter_v49';
export const MODULE_VERSION = '49.19.0';

export const ASTRA_CORE_IDS = Object.freeze({
  physicsCcd: 'astra_physics_ccd_v49',
  dynamicCcdBroadphase: 'astra_dynamic_ccd_broadphase_v49',
  replayCore: 'astra_replay_core_v1',
});
export const ADAPTER_DEPENDENCY_IDS = Object.freeze([
  ASTRA_CORE_IDS.physicsCcd, ASTRA_CORE_IDS.dynamicCcdBroadphase, ASTRA_CORE_IDS.replayCore,
]);
/** dispose 이후 「동작」 메서드가 공통으로 반환하는 동결 결과(다크초코 아스트라 어댑터 5종 공통 규약). */
export const DISPOSED_RESULT = Object.freeze({ ok: false, reason: 'disposed' });

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 유틸 (v4.9 모듈 규격과 동일 — fail-closed)
   ════════════════════════════════════════════════════════════════════════ */
const MAX_COORD = 1e6;
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round6 = (v) => Math.round(v * 1e6) / 1e6;
const errMessage = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 240);
const cleanZero = (n) => (n === 0 ? 0 : n);

function assertOptionKeys(input, allowed, label) {
  if (input === undefined || input === null) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return cleanZero(v);
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readName(v, fallback, label) {
  if (v === undefined) return fallback;
  if (typeof v !== 'string' || !v.length || v.length > 64) throw new TypeError(label + ': name 은 1~64자 문자열이어야 합니다');
  return v;
}
function readIdString(v, name, label) {
  if (typeof v !== 'string' || !v.trim().length || v.length > 96) throw new TypeError(label + ': ' + name + ' 는 1~96자 문자열이어야 합니다');
  return v;
}
function readVec3(v, name, label) {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(label + ': ' + name + ' 는 [x,y,z] 배열이어야 합니다');
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    if (!isFiniteNum(v[i])) throw new TypeError(label + ': ' + name + '[' + i + '] 가 유한한 수가 아닙니다');
    if (Math.abs(v[i]) > MAX_COORD) throw new RangeError(label + ': ' + name + '[' + i + '] 좌표 범위 초과');
    out[i] = cleanZero(v[i]);
  }
  return Object.freeze(out);
}
function readBounds(b, label) {
  if (!isPlainObject(b)) throw new TypeError(label + ': bounds 는 {min,max} 객체여야 합니다');
  for (const k of Object.keys(b)) if (k !== 'min' && k !== 'max') throw new TypeError(label + ': bounds 알 수 없는 키 ' + k);
  const min = readVec3(b.min, 'bounds.min', label);
  const max = readVec3(b.max, 'bounds.max', label);
  for (let j = 0; j < 3; j += 1) if (min[j] > max[j]) throw new RangeError(label + ': bounds.min[' + j + '] > max');
  return Object.freeze({ min, max });
}
function assertCore(core, fns, label) {
  if (!core || (typeof core !== 'object' && typeof core !== 'function')) throw new TypeError(label + ': 코어 모듈을 주입해야 합니다');
  for (const k of fns) if (typeof core[k] !== 'function') throw new TypeError(label + ': 코어에 ' + k + ' 함수가 필요합니다');
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ① 전투 브로드페이즈 어댑터 — #508 스냅샷 + #502 물리 CCD
   ════════════════════════════════════════════════════════════════════════ */
/** 투사체 프리셋 — 화살(얇음·단일) · 파이어볼(큼·첫 피격 폭발) · 대쉬(몸통 캡슐 스윕·첫 차단자 정지). */
export const PROJECTILE_PRESETS = Object.freeze({
  arrow: Object.freeze({ kind: 'arrow', radius: 0.06, pierce: 0, maxSpeedHint: 60, note: '궁수 화살 — 얇은 스윕, 첫 피격에서 정지' }),
  fireball: Object.freeze({ kind: 'fireball', radius: 0.28, pierce: 0, maxSpeedHint: 24, note: '마법사 파이어볼 — 첫 피격에서 폭발(Pierce 0)' }),
  dash: Object.freeze({ kind: 'dash', radius: 0.45, pierce: 0, maxSpeedHint: 40, note: '전사 돌진/대쉬 — 몸통 캡슐 스윕으로 첫 차단자에서 정지' }),
});
export const PROJECTILE_KINDS = Object.freeze(Object.keys(PROJECTILE_PRESETS));

export const COMBAT_ADAPTER_OPTION_KEYS = Object.freeze([
  'name', 'capacity', 'cellSize', 'maxTargets', 'maxCellsPerTarget', 'maxCellsPerQuery', 'maxReferences',
  'bounds', 'defaultActorRadius', 'defaultActorHeight', 'defaultActorYOffset',
]);
export const ACTOR_SPEC_KEYS = Object.freeze(['slot', 'radius', 'height', 'yOffset', 'meta']);
export const WALL_SPEC_KEYS = Object.freeze(['id', 'center', 'half', 'yaw', 'object', 'yawOffset', 'meta']);
export const TRACE_QUERY_KEYS = Object.freeze(['p0', 'p1', 'type', 'radius', 'pierce', 'ledger', 'bounds', 'walls', 'excludeSlots']);
export const COMMIT_OPTION_KEYS = Object.freeze(['ledger', 'onHit', 'onWall', 'onBoundary']);

function readWorldPos(object, out, labelText) {
  if (!object || typeof object !== 'object') throw new TypeError(labelText + ': Object3D(또는 {position}) 이 필요합니다');
  if (object.matrixWorld && object.matrixWorld.elements && typeof object.updateWorldMatrix === 'function') {
    object.updateWorldMatrix(true, false);
    const e = object.matrixWorld.elements;
    const x = e[12], y = e[13], z = e[14];
    if (!isFiniteNum(x) || !isFiniteNum(y) || !isFiniteNum(z) || Math.abs(x) > MAX_COORD || Math.abs(y) > MAX_COORD || Math.abs(z) > MAX_COORD) {
      throw new RangeError(labelText + ': Object3D 월드 좌표가 유효하지 않습니다');
    }
    out[0] = cleanZero(x); out[1] = cleanZero(y); out[2] = cleanZero(z);
    return out;
  }
  const p = (object.position && isFiniteNum(object.position.x)) ? object.position : object;
  if (!p || !isFiniteNum(p.x) || !isFiniteNum(p.y) || !isFiniteNum(p.z)) {
    throw new TypeError(labelText + ': Object3D 또는 {position:{x,y,z}} 가 필요합니다');
  }
  if (Math.abs(p.x) > MAX_COORD || Math.abs(p.y) > MAX_COORD || Math.abs(p.z) > MAX_COORD) {
    throw new RangeError(labelText + ': 좌표 범위 초과');
  }
  out[0] = cleanZero(p.x); out[1] = cleanZero(p.y); out[2] = cleanZero(p.z);
  return out;
}
// Three.js 월드 행렬의 Y축 회전(yaw) 추출: X축(cos,0,-sin) · Z축(sin,0,cos) → atan2(m[8], m[0]).
// #502 sweepSphereOBB 의 yaw 규약(local=[c*x-s*z, y, s*x+c*z])과 같은 회전 방향이다.
function readObjectYaw(object) {
  if (object && object.matrixWorld && object.matrixWorld.elements && typeof object.updateWorldMatrix === 'function') {
    object.updateWorldMatrix(true, false);
    const e = object.matrixWorld.elements;
    return Math.atan2(e[8], e[0]);
  }
  if (object && object.rotation && isFiniteNum(object.rotation.y)) return object.rotation.y;
  if (object && isFiniteNum(object.yaw)) return object.yaw;
  return 0;
}

export function createAstraCombatBroadphaseAdapter(THREE, broadphase, physics, opts) {
  const label = 'astraCombatBroadphaseAdapter';
  if (!THREE || typeof THREE !== 'object' || typeof THREE.Vector3 !== 'function') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  assertCore(broadphase, ['createDynamicCcdSnapshot'], label + '.broadphase');
  assertCore(physics, ['traceProjectile', 'createTargetGenerations', 'createProjectileLedger'], label + '.physics');
  const o = assertOptionKeys(opts, COMBAT_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_combat_broadphase_adapter', label);
  const capacity = o.capacity === undefined ? 256 : readIntRange(o.capacity, [1, 65536], 'capacity', label);
  const cellSize = o.cellSize === undefined ? 4 : readNumRange(o.cellSize, [0.01, MAX_COORD], 'cellSize', label);
  const maxTargets = o.maxTargets === undefined ? 65536 : readIntRange(o.maxTargets, [1, 65536], 'maxTargets', label);
  const maxCellsPerTarget = o.maxCellsPerTarget === undefined ? 128 : readIntRange(o.maxCellsPerTarget, [1, 65536], 'maxCellsPerTarget', label);
  const maxCellsPerQuery = o.maxCellsPerQuery === undefined ? 4096 : readIntRange(o.maxCellsPerQuery, [1, 65536], 'maxCellsPerQuery', label);
  const maxReferences = o.maxReferences === undefined ? 262144 : readIntRange(o.maxReferences, [0, 1048576], 'maxReferences', label);
  const fixedBounds = (o.bounds === undefined || o.bounds === null) ? null : readBounds(o.bounds, label);
  const defaultActorRadius = o.defaultActorRadius === undefined ? 0.42 : readNumRange(o.defaultActorRadius, [1e-6, MAX_COORD], 'defaultActorRadius', label);
  const defaultActorHeight = o.defaultActorHeight === undefined ? 1.8 : readNumRange(o.defaultActorHeight, [1e-6, MAX_COORD], 'defaultActorHeight', label);
  const defaultActorYOffset = o.defaultActorYOffset === undefined ? 0 : readNumRange(o.defaultActorYOffset, [-MAX_COORD, MAX_COORD], 'defaultActorYOffset', label);

  const generations = physics.createTargetGenerations(capacity);
  const actors = new Map(); // slot -> { slot, generation, object, radius, height, yOffset, meta, prev:[3], cur:[3], hasPrev }
  const walls = new Map(); // id -> { id, center:[3], half:[3], yaw, object, yawOffset, meta }
  const state = { disposed: false };
  let wallCounter = 0;
  let snapshot = null;
  let lastSnapshotInfo = null;
  let frame = 0;
  let traces = 0;
  let commits = 0;
  let actorHitsCommitted = 0;
  let staleSkipped = 0;
  let ledgerSkipped = 0;
  let wallBlocks = 0;
  let boundaryBlocks = 0;
  let callbackErrorCount = 0;
  let actorsRegistered = 0;
  let actorsUnregistered = 0;
  let wallsAdded = 0;
  let wallsRemoved = 0;

  function findFreeSlot() {
    for (let s = 0; s < capacity; s += 1) if (!actors.has(s)) return s;
    return -1;
  }

  /* ── 액터 등록/해제 ── */
  function registerActor(object, spec) {
    if (state.disposed) return DISPOSED_RESULT;
    const sp = assertOptionKeys(spec, ACTOR_SPEC_KEYS, label + '.registerActor');
    if (!object || typeof object !== 'object') throw new TypeError(label + '.registerActor: Object3D(또는 {position}) 이 필요합니다');
    const probe = [0, 0, 0];
    readWorldPos(object, probe, label + '.registerActor');
    const slot = sp.slot === undefined ? findFreeSlot() : readIntRange(sp.slot, [0, capacity - 1], 'slot', label + '.registerActor');
    if (slot < 0) throw new RangeError(label + '.registerActor: 액터 슬롯 용량(' + capacity + ') 초과');
    if (actors.has(slot)) throw new Error(label + '.registerActor: 슬롯 ' + slot + ' 이 이미 사용 중입니다');
    const radius = sp.radius === undefined ? defaultActorRadius : readNumRange(sp.radius, [1e-6, MAX_COORD], 'radius', label + '.registerActor');
    const height = sp.height === undefined ? defaultActorHeight : readNumRange(sp.height, [1e-6, MAX_COORD], 'height', label + '.registerActor');
    const yOffset = sp.yOffset === undefined ? defaultActorYOffset : readNumRange(sp.yOffset, [-MAX_COORD, MAX_COORD], 'yOffset', label + '.registerActor');
    if (sp.meta !== undefined && !isPlainObject(sp.meta)) throw new TypeError(label + '.registerActor: meta 는 객체여야 합니다');
    const generation = generations.allocate(slot);
    const rec = {
      slot, generation, object, radius, height, yOffset,
      meta: sp.meta ? Object.freeze(Object.assign({}, sp.meta)) : null,
      prev: [probe[0], probe[1], probe[2]], cur: [probe[0], probe[1], probe[2]], hasPrev: false,
    };
    actors.set(slot, rec);
    actorsRegistered += 1;
    return Object.freeze({
      kind: 'astra_combat_actor', slot, generation, radius, height, yOffset, meta: rec.meta,
      get object() { return rec.object; },
      release() { return unregisterActor(slot, generation); },
    });
  }
  function unregisterActor(slot, generation) {
    readIntRange(slot, [0, capacity - 1], 'slot', label + '.unregisterActor');
    readIntRange(generation, [1, Number.MAX_SAFE_INTEGER], 'generation', label + '.unregisterActor');
    const removed = generations.remove(slot, generation);
    if (!removed) return false;
    const rec = actors.get(slot);
    if (rec && rec.generation === generation) { actors.delete(slot); actorsUnregistered += 1; }
    return true;
  }
  function getActor(slot) {
    if (!isInt(slot) || slot < 0 || slot >= capacity) return null;
    const rec = actors.get(slot);
    if (!rec) return null;
    return Object.freeze({
      slot: rec.slot, generation: rec.generation, radius: rec.radius, height: rec.height, yOffset: rec.yOffset,
      meta: rec.meta, live: generations.isCurrent(rec.slot, rec.generation), position: Object.freeze(rec.cur.slice()),
    });
  }

  /* ── 벽 OBB 등록/해제 ── */
  function addWall(wall) {
    if (state.disposed) return DISPOSED_RESULT;
    const w = assertOptionKeys(wall, WALL_SPEC_KEYS, label + '.addWall');
    if (!isPlainObject(w)) throw new TypeError(label + '.addWall: 벽 객체가 필요합니다');
    let id = w.id;
    if (id === undefined) {
      do { wallCounter += 1; id = 'wall_' + wallCounter; } while (walls.has(id));
    } else {
      readIdString(id, 'id', label + '.addWall');
    }
    if (walls.has(id)) throw new Error(label + '.addWall: 벽 id 중복 ' + id);
    const half = readVec3(w.half, 'half', label + '.addWall');
    for (let j = 0; j < 3; j += 1) if (!(half[j] >= 1e-6)) throw new RangeError(label + '.addWall: half[' + j + '] 는 1e-6 이상이어야 합니다');
    if (w.meta !== undefined && !isPlainObject(w.meta)) throw new TypeError(label + '.addWall: meta 는 객체여야 합니다');
    let object = null, center, yaw, yawOffset = 0;
    if (w.object !== undefined) {
      if (w.center !== undefined) throw new TypeError(label + '.addWall: center 와 object 를 함께 지정할 수 없습니다');
      if (w.yaw !== undefined) throw new TypeError(label + '.addWall: object 벽의 회전은 yawOffset 만 허용합니다');
      object = w.object;
      const tmp = [0, 0, 0];
      readWorldPos(object, tmp, label + '.addWall');
      center = tmp.slice();
      yawOffset = w.yawOffset === undefined ? 0 : readNumRange(w.yawOffset, [-MAX_COORD, MAX_COORD], 'yawOffset', label + '.addWall');
      yaw = cleanZero(readObjectYaw(object) + yawOffset);
    } else {
      if (w.center === undefined) throw new TypeError(label + '.addWall: center 또는 object 가 필요합니다');
      if (w.yawOffset !== undefined) throw new TypeError(label + '.addWall: yawOffset 은 object 벽에서만 사용합니다');
      center = readVec3(w.center, 'center', label + '.addWall').slice();
      yaw = w.yaw === undefined ? 0 : readNumRange(w.yaw, [-MAX_COORD, MAX_COORD], 'yaw', label + '.addWall');
    }
    const rec = { id, center, half, yaw, object, yawOffset, meta: w.meta ? Object.freeze(Object.assign({}, w.meta)) : null };
    walls.set(id, rec);
    wallsAdded += 1;
    return Object.freeze({
      kind: 'astra_combat_wall', id, half, meta: rec.meta,
      get center() { return rec.center.slice(); },
      get yaw() { return rec.yaw; },
      release() { return removeWall(id); },
    });
  }
  function removeWall(id) {
    if (typeof id !== 'string' || !walls.has(id)) return false;
    walls.delete(id);
    wallsRemoved += 1;
    return true;
  }
  function syncWalls() {
    const tmp = [0, 0, 0];
    for (const rec of walls.values()) {
      if (!rec.object) continue;
      readWorldPos(rec.object, tmp, label + '.syncWalls');
      rec.center[0] = tmp[0]; rec.center[1] = tmp[1]; rec.center[2] = tmp[2];
      rec.yaw = cleanZero(readObjectYaw(rec.object) + rec.yawOffset);
    }
    return walls.size;
  }
  function getWall(id) {
    const rec = walls.get(id);
    if (!rec) return null;
    return Object.freeze({ id: rec.id, center: Object.freeze(rec.center.slice()), half: rec.half, yaw: rec.yaw, meta: rec.meta, objectBacked: !!rec.object });
  }
  function wallList() {
    const list = [];
    for (const rec of walls.values()) list.push({ id: rec.id, center: rec.center, half: rec.half, yaw: rec.yaw });
    return list;
  }

  /* ── 매 프레임 스냅샷 ── */
  function syncSnapshot() {
    if (state.disposed) return DISPOSED_RESULT;
    syncWalls();
    const targets = [];
    for (const rec of actors.values()) {
      readWorldPos(rec.object, rec.cur, label + '.syncSnapshot');
      // 구간 시작 = 직전 스냅샷 월드 위치(첫 스냅샷은 현재 위치), delta = 현재 − 직전 (이번 구간 실제 이동량).
      const bx = rec.hasPrev ? rec.prev[0] : rec.cur[0];
      const by = rec.hasPrev ? rec.prev[1] : rec.cur[1];
      const bz = rec.hasPrev ? rec.prev[2] : rec.cur[2];
      const dx = rec.hasPrev ? cleanZero(rec.cur[0] - rec.prev[0]) : 0;
      const dy = rec.hasPrev ? cleanZero(rec.cur[1] - rec.prev[1]) : 0;
      const dz = rec.hasPrev ? cleanZero(rec.cur[2] - rec.prev[2]) : 0;
      rec.prev[0] = rec.cur[0]; rec.prev[1] = rec.cur[1]; rec.prev[2] = rec.cur[2];
      rec.hasPrev = true;
      const footY = cleanZero(by + rec.yOffset);
      targets.push({
        slot: rec.slot, generation: rec.generation,
        a: [bx, footY, bz],
        b: [bx, cleanZero(footY + rec.height), bz],
        delta: [dx, dy, dz],
        radius: rec.radius,
      });
    }
    if (targets.length > maxTargets) throw new RangeError(label + '.syncSnapshot: 액터 수(' + targets.length + ') > maxTargets(' + maxTargets + ')');
    const snap = broadphase.createDynamicCcdSnapshot(targets, { cellSize, maxTargets, maxCellsPerTarget, maxCellsPerQuery, maxReferences });
    snapshot = snap;
    frame += 1;
    const info = Object.freeze({ frame, actors: targets.length, walls: walls.size, stats: snap.stats });
    lastSnapshotInfo = info;
    return info;
  }

  /* ── 투사체 스윕 ── */
  function resolveActor(slot, generation) {
    const rec = actors.get(slot);
    if (!rec || rec.generation !== generation) return null;
    if (!generations.isCurrent(slot, generation)) return null;
    return rec;
  }
  function decorateHit(h, seg) {
    if (!h) return null;
    const point = Object.freeze([cleanZero(h.point[0]), cleanZero(h.point[1]), cleanZero(h.point[2])]);
    const normal = Object.freeze([cleanZero(h.normal[0]), cleanZero(h.normal[1]), cleanZero(h.normal[2])]);
    const t = cleanZero(h.t);
    const travel = round6(h.t * seg);
    if (h.kind === 'actor') {
      const rec = resolveActor(h.slot, h.generation);
      const actorOut = rec ? Object.freeze({
        slot: rec.slot, generation: rec.generation, object: rec.object, radius: rec.radius, height: rec.height, meta: rec.meta,
      }) : null;
      return Object.freeze({ kind: 'actor', slot: h.slot, generation: h.generation, t, travel, point, normal, live: !!rec, actor: actorOut });
    }
    return Object.freeze({ kind: h.kind, id: h.id === undefined ? null : h.id, t, travel, point, normal });
  }
  function traceProjectile(query) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!snapshot) throw new Error(label + '.traceProjectile: 먼저 syncSnapshot() 으로 프레임 스냅샷을 만들어야 합니다');
    const q = assertOptionKeys(query, TRACE_QUERY_KEYS, label + '.traceProjectile');
    if (!isPlainObject(q)) throw new TypeError(label + '.traceProjectile: 질의 객체가 필요합니다');
    let preset = null;
    if (q.type !== undefined) {
      if (typeof q.type !== 'string' || !hasOwn(PROJECTILE_PRESETS, q.type)) throw new TypeError(label + '.traceProjectile: 알 수 없는 투사체 type ' + String(q.type));
      preset = PROJECTILE_PRESETS[q.type];
    }
    if (q.radius === undefined && !preset) throw new TypeError(label + '.traceProjectile: radius 또는 type 이 필요합니다');
    const radius = q.radius === undefined ? preset.radius : readNumRange(q.radius, [1e-6, MAX_COORD], 'radius', label + '.traceProjectile');
    const pierce = q.pierce === undefined ? (preset ? preset.pierce : 0) : readIntRange(q.pierce, [0, 128], 'pierce', label + '.traceProjectile');
    const p0 = readVec3(q.p0, 'p0', label + '.traceProjectile');
    const p1 = readVec3(q.p1, 'p1', label + '.traceProjectile');
    let ledger = null;
    if (q.ledger !== undefined && q.ledger !== null) {
      ledger = q.ledger;
      if (typeof ledger !== 'object' || typeof ledger.has !== 'function' || typeof ledger.record !== 'function') throw new TypeError(label + '.traceProjectile: ledger 형식이 아닙니다');
    }
    let bounds = fixedBounds;
    if (q.bounds !== undefined) bounds = q.bounds === null ? null : readBounds(q.bounds, label + '.traceProjectile');
    let wallsArr;
    if (q.walls !== undefined) {
      if (!Array.isArray(q.walls)) throw new TypeError(label + '.traceProjectile: walls 는 배열이어야 합니다');
      wallsArr = q.walls;
    } else {
      wallsArr = wallList();
    }
    let exclude = null;
    if (q.excludeSlots !== undefined) {
      if (!Array.isArray(q.excludeSlots)) throw new TypeError(label + '.traceProjectile: excludeSlots 는 배열이어야 합니다');
      exclude = new Set();
      for (const s of q.excludeSlots) exclude.add(readIntRange(s, [0, capacity - 1], 'excludeSlots', label + '.traceProjectile'));
    }
    const res = snapshot.query(p0, p1, radius);
    traces += 1;
    let targets = res.targets;
    if (exclude && exclude.size) targets = targets.filter((t) => !exclude.has(t.slot));
    const out = physics.traceProjectile({ p0, p1, radius, targets, walls: wallsArr, bounds, pierce, ledger });
    const seg = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const hits = out.hits.map((h) => decorateHit(h, seg));
    const stop = decorateHit(out.stop, seg);
    return Object.freeze({
      ok: true,
      type: q.type === undefined ? null : q.type,
      radius, pierce,
      p0, p1, segmentLength: round6(seg),
      hits: Object.freeze(hits),
      hitCount: hits.length,
      stop,
      stopKind: stop ? stop.kind : 'none',
      stopped: stop !== null,
      remainingPierce: out.remainingPierce,
      candidateCount: targets.length,
      candidates: Object.freeze({
        fallback: res.stats.fallback === true,
        scanned: res.stats.scanned,
        candidates: res.stats.candidates,
        total: res.stats.total,
      }),
      frame: lastSnapshotInfo ? lastSnapshotInfo.frame : frame,
    });
  }

  /* ── 피격 커밋: 세대번호 라이브 확인 → 원장 기록(데미지 전) → committed → onHit ──
   *  콜백 실패 규약: onHit/onWall/onBoundary 가 던져도 commitHits 는 던지지 않고 콜백 오류를 callbackErrors 에 모아
   *  동결 보고를 반환한다. 원장 기록이 콜백보다 먼저이므로 콜백이 실패해도 그 타격은 완료 원장에 남고(재커밋 시 ledger 스킵 → 중복 데미지 없음),
   *  호스트는 보고의 committed/callbackErrors 로 보상을 결정한다. */
  function commitHits(result, options) {
    if (state.disposed) return DISPOSED_RESULT;
    if (!result || typeof result !== 'object' || !Array.isArray(result.hits)) throw new TypeError(label + '.commitHits: traceProjectile 결과가 필요합니다');
    const co = assertOptionKeys(options, COMMIT_OPTION_KEYS, label + '.commitHits');
    let ledger = null;
    if (co.ledger !== undefined && co.ledger !== null) {
      ledger = co.ledger;
      if (typeof ledger !== 'object' || typeof ledger.has !== 'function' || typeof ledger.record !== 'function') throw new TypeError(label + '.commitHits: ledger 형식이 아닙니다');
    }
    if (co.onHit !== undefined && typeof co.onHit !== 'function') throw new TypeError(label + '.commitHits: onHit 은 함수여야 합니다');
    if (co.onWall !== undefined && typeof co.onWall !== 'function') throw new TypeError(label + '.commitHits: onWall 은 함수여야 합니다');
    if (co.onBoundary !== undefined && typeof co.onBoundary !== 'function') throw new TypeError(label + '.commitHits: onBoundary 은 함수여야 합니다');
    commits += 1;
    const committed = [];
    const skipped = [];
    const callbackErrors = [];
    for (let i = 0; i < result.hits.length; i += 1) {
      const h = result.hits[i];
      if (!h || h.kind !== 'actor') continue;
      if (!generations.isCurrent(h.slot, h.generation)) {
        staleSkipped += 1;
        skipped.push(Object.freeze({ slot: h.slot, generation: h.generation, reason: 'stale-generation', t: h.t, travel: h.travel }));
        continue;
      }
      if (ledger) {
        const already = ledger.has(h.slot, h.generation);
        const recorded = already ? false : ledger.record(h.slot, h.generation);
        if (already || recorded === false) {
          ledgerSkipped += 1;
          skipped.push(Object.freeze({ slot: h.slot, generation: h.generation, reason: 'ledger', t: h.t, travel: h.travel }));
          continue;
        }
      }
      const rec = actors.get(h.slot);
      const isStop = !!(result.stop && result.stop.kind === 'actor' && result.stop.slot === h.slot
        && result.stop.generation === h.generation && i === result.hits.length - 1);
      const entry = Object.freeze({
        slot: h.slot, generation: h.generation, t: h.t, travel: h.travel,
        point: h.point, normal: h.normal, actor: h.actor, meta: rec ? rec.meta : null,
        index: i, isStop,
      });
      committed.push(entry);
      actorHitsCommitted += 1;
      if (co.onHit) {
        try {
          co.onHit(entry, committed.length - 1);
        } catch (e) {
          callbackErrorCount += 1;
          callbackErrors.push(Object.freeze({
            callback: 'onHit', slot: entry.slot, generation: entry.generation, index: entry.index,
            error: errMessage(e), ledgerRecorded: ledger !== null,
          }));
        }
      }
    }
    let wallHit = null;
    let boundaryHit = null;
    if (result.stop && result.stop.kind === 'wall') {
      wallHit = result.stop;
      wallBlocks += 1;
      if (co.onWall) {
        try { co.onWall(wallHit); }
        catch (e) {
          callbackErrorCount += 1;
          callbackErrors.push(Object.freeze({ callback: 'onWall', id: wallHit.id === undefined ? null : wallHit.id, error: errMessage(e) }));
        }
      }
    } else if (result.stop && result.stop.kind === 'boundary') {
      boundaryHit = result.stop;
      boundaryBlocks += 1;
      if (co.onBoundary) {
        try { co.onBoundary(boundaryHit); }
        catch (e) {
          callbackErrorCount += 1;
          callbackErrors.push(Object.freeze({ callback: 'onBoundary', error: errMessage(e) }));
        }
      }
    }
    return Object.freeze({
      committed: Object.freeze(committed),
      skipped: Object.freeze(skipped),
      committedCount: committed.length,
      skippedCount: skipped.length,
      callbackErrors: Object.freeze(callbackErrors),
      callbackErrorCount: callbackErrors.length,
      ledgerUsed: ledger !== null,
      ledgerOrder: 'record-before-callback',
      wallHit, boundaryHit,
      stoppedBy: result.stop ? result.stop.kind : 'none',
      remainingPierce: result.remainingPierce,
    });
  }

  function createLedger() { return physics.createProjectileLedger(); }

  function stats() {
    return Object.freeze({
      frames: frame, traces, commits, actorHitsCommitted, staleSkipped, ledgerSkipped, wallBlocks, boundaryBlocks,
      callbackErrors: callbackErrorCount,
      activeActors: actors.size, activeWalls: walls.size, actorsRegistered, actorsUnregistered, wallsAdded, wallsRemoved,
      snapshotReady: snapshot !== null, disposed: state.disposed,
    });
  }
  function inspect() {
    const actorList = [];
    for (const rec of actors.values()) {
      actorList.push(Object.freeze({
        slot: rec.slot, generation: rec.generation, radius: rec.radius, height: rec.height, yOffset: rec.yOffset,
        meta: rec.meta, live: generations.isCurrent(rec.slot, rec.generation),
        position: Object.freeze(rec.cur.slice()), moved: rec.hasPrev,
      }));
    }
    const wallListOut = [];
    for (const rec of walls.values()) {
      wallListOut.push(Object.freeze({ id: rec.id, center: Object.freeze(rec.center.slice()), half: rec.half, yaw: rec.yaw, meta: rec.meta, objectBacked: !!rec.object }));
    }
    return Object.freeze({
      kind: 'astra_combat_broadphase_adapter', name, disposed: state.disposed, capacity,
      config: Object.freeze({
        cellSize, maxTargets, maxCellsPerTarget, maxCellsPerQuery, maxReferences,
        bounds: fixedBounds, defaultActorRadius, defaultActorHeight, defaultActorYOffset,
      }),
      actors: Object.freeze(actorList), walls: Object.freeze(wallListOut),
      snapshot: lastSnapshotInfo, stats: stats(),
    });
  }
  let disposeReport = null;
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    const actorsCleared = actors.size;
    const wallsCleared = walls.size;
    for (const rec of actors.values()) generations.remove(rec.slot, rec.generation);
    actors.clear();
    walls.clear();
    snapshot = null;
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_combat_broadphase_adapter', name,
      actorsCleared, wallsCleared, frames: frame, traces, commits, errors: 0,
      actorHitsCommitted, staleSkipped, ledgerSkipped, wallBlocks, boundaryBlocks, callbackErrors: callbackErrorCount,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_combat_broadphase_adapter', name,
    registerActor, unregisterActor, getActor, addWall, removeWall, syncWalls, getWall,
    syncSnapshot, traceProjectile, commitHits, createLedger,
    stats, inspect, dispose,
    get disposed() { return state.disposed; },
    get frames() { return frame; },
    get snapshotReady() { return snapshot !== null; },
  });
}

/* ════════════════════════════════════════════════════════════════════════
   ■ ② 전투 리플레이 어댑터 — #509 astra_replay_core_v1 고정 스텝 테이프
   ════════════════════════════════════════════════════════════════════════ */
export const REPLAY_ADAPTER_OPTION_KEYS = Object.freeze(['name', 'defaultSeed', 'defaultStepMs', 'maxTicks']);
export const REPLAY_CONFIG_KEYS = Object.freeze(['initialState', 'seed', 'stepMs', 'inputs']);

/** JSON 안전 값을 깊은 복사하며 -0 → +0 정규화. 비유한 수·순환·비JSON 값은 TypeError(fail-closed). */
export function normalizeZero(value) {
  const seen = new Set();
  function walk(v, path) {
    if (v === null || typeof v === 'boolean' || typeof v === 'string') return v;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw new TypeError('normalizeZero: 유한하지 않은 수 ' + path);
      return v === 0 ? 0 : v;
    }
    if (!v || typeof v !== 'object' || seen.has(v)) throw new TypeError('normalizeZero: JSON 값이 아님 ' + path);
    seen.add(v);
    let out;
    if (Array.isArray(v)) {
      if (Object.keys(v).length !== v.length) throw new TypeError('normalizeZero: 희소 배열 ' + path);
      out = new Array(v.length);
      for (let i = 0; i < v.length; i += 1) out[i] = walk(v[i], path + '[' + i + ']');
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw new TypeError('normalizeZero: 일반 객체가 아님 ' + path);
      out = {};
      for (const k of Object.keys(v)) out[k] = walk(v[k], path + '.' + k);
    }
    seen.delete(v);
    return out;
  }
  return walk(value, '$');
}

export function createAstraCombatReplayAdapter(replayCore, opts) {
  const label = 'astraCombatReplayAdapter';
  assertCore(replayCore, ['recordReplay', 'verifyReplay', 'checksum'], label);
  if (replayCore.VERSION !== 1) throw new TypeError(label + ': astra_replay_core_v1 (VERSION 1) 이 필요합니다');
  const o = assertOptionKeys(opts, REPLAY_ADAPTER_OPTION_KEYS, label);
  const name = readName(o.name, 'astra_combat_replay_adapter', label);
  const defaultSeed = o.defaultSeed === undefined ? undefined : readIntRange(o.defaultSeed, [0, 0xffffffff], 'defaultSeed', label);
  const defaultStepMs = o.defaultStepMs === undefined ? undefined : readNumRange(o.defaultStepMs, [1e-6, 1e6], 'defaultStepMs', label);
  const maxTicks = o.maxTicks === undefined ? 100000 : readIntRange(o.maxTicks, [1, 1000000], 'maxTicks', label);

  const state = { disposed: false };
  let records = 0;
  let verifies = 0;
  let okVerifies = 0;
  const divergenceTicks = [];
  const errorTicks = [];
  let lastResult = null;

  function wrapStep(step) {
    if (typeof step !== 'function') throw new TypeError(label + ': step 함수가 필요합니다');
    return function astraCombatReplayStep(current, input, ctx) {
      return normalizeZero(step(current, input, ctx));
    };
  }
  function normalizeConfig(config) {
    if (!isPlainObject(config)) throw new TypeError(label + ': 리플레이 설정 객체가 필요합니다');
    for (const k of Object.keys(config)) if (REPLAY_CONFIG_KEYS.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 설정 키 ' + k);
    const seed = config.seed === undefined ? defaultSeed : config.seed;
    if (seed === undefined) throw new TypeError(label + ': seed 가 필요합니다');
    readIntRange(seed, [0, 0xffffffff], 'seed', label);
    const stepMs = config.stepMs === undefined ? defaultStepMs : config.stepMs;
    if (stepMs === undefined) throw new TypeError(label + ': stepMs 가 필요합니다');
    readNumRange(stepMs, [1e-6, 1e6], 'stepMs', label);
    if (config.initialState === undefined) throw new TypeError(label + ': initialState 가 필요합니다');
    if (!Array.isArray(config.inputs)) throw new TypeError(label + ': inputs 배열이 필요합니다');
    if (config.inputs.length > maxTicks) throw new RangeError(label + ': inputs 길이(' + config.inputs.length + ') > maxTicks(' + maxTicks + ')');
    return {
      initialState: normalizeZero(config.initialState),
      seed,
      stepMs: cleanZero(stepMs),
      inputs: normalizeZero(config.inputs),
    };
  }
  function record(config, step) {
    if (state.disposed) return DISPOSED_RESULT;
    const cfg = normalizeConfig(config);
    const stepFn = wrapStep(step);
    const tape = replayCore.recordReplay(cfg, stepFn);
    records += 1;
    lastResult = Object.freeze({ kind: 'record', ok: true, ticks: tape.frames.length, seed: cfg.seed });
    return tape;
  }
  function tryRecord(config, step) {
    if (state.disposed) return DISPOSED_RESULT;
    try {
      const tape = record(config, step);
      if (tape && tape.ok === false && tape.reason === 'disposed') return tape;
      return Object.freeze({ ok: true, tape, ticks: tape.frames.length });
    } catch (err) {
      if (err && typeof err.tick === 'number') {
        errorTicks.push(err.tick);
        lastResult = Object.freeze({ kind: 'record-error', ok: false, tick: err.tick, reason: errMessage(err) });
        return Object.freeze({ ok: false, tick: err.tick, reason: errMessage(err), kind: 'step-or-state-error' });
      }
      throw err;
    }
  }
  function verify(tape, step) {
    if (state.disposed) return DISPOSED_RESULT;
    const stepFn = wrapStep(step);
    const res = replayCore.verifyReplay(tape, stepFn);
    verifies += 1;
    if (res.ok) {
      okVerifies += 1;
      const frames = res.frames;
      const out = Object.freeze({
        ok: true, kind: 'ok', ticks: frames.length,
        state: res.state,
        lastHash: frames.length ? frames[frames.length - 1].hash : null,
      });
      lastResult = out;
      return out;
    }
    if (res.kind === 'step-or-state-error') {
      errorTicks.push(res.tick);
      const out = Object.freeze({
        ok: false, kind: 'step-or-state-error', tick: res.tick,
        errorTick: res.tick, divergenceTick: null, failedAt: res.tick, reason: res.reason,
      });
      lastResult = out;
      return out;
    }
    divergenceTicks.push(res.tick);
    const out = Object.freeze({
      ok: false, kind: 'hash-divergence', tick: res.tick,
      errorTick: null, divergenceTick: res.tick, failedAt: res.tick,
      expected: res.expected, actual: res.actual,
    });
    lastResult = out;
    return out;
  }
  function compareTapes(a, b) {
    if (!a || !b || !Array.isArray(a.frames) || !Array.isArray(b.frames)) throw new TypeError(label + ': 테이프 frames 배열이 필요합니다');
    const n = Math.min(a.frames.length, b.frames.length);
    for (let i = 0; i < n; i += 1) {
      const fa = a.frames[i], fb = b.frames[i];
      if (!fa || !fb || fa.tick !== i || fb.tick !== i || fa.hash !== fb.hash) {
        return Object.freeze({ equal: false, ticksA: a.frames.length, ticksB: b.frames.length, firstMismatchTick: i });
      }
    }
    if (a.frames.length !== b.frames.length) {
      return Object.freeze({ equal: false, ticksA: a.frames.length, ticksB: b.frames.length, firstMismatchTick: n });
    }
    return Object.freeze({ equal: true, ticksA: a.frames.length, ticksB: b.frames.length, firstMismatchTick: null });
  }
  function checksum(value) {
    return replayCore.checksum(normalizeZero(value));
  }
  function stats() {
    return Object.freeze({
      records, verifies, okVerifies,
      divergences: divergenceTicks.length, errors: errorTicks.length,
      divergenceTicks: Object.freeze(divergenceTicks.slice()),
      errorTicks: Object.freeze(errorTicks.slice()),
      disposed: state.disposed,
    });
  }
  function inspect() {
    return Object.freeze({
      kind: 'astra_combat_replay_adapter', name, disposed: state.disposed,
      core: Object.freeze({ id: ASTRA_CORE_IDS.replayCore, version: replayCore.VERSION }),
      config: Object.freeze({ defaultSeed: defaultSeed === undefined ? null : defaultSeed, defaultStepMs: defaultStepMs === undefined ? null : defaultStepMs, maxTicks }),
      stats: stats(), lastResult,
    });
  }
  let disposeReport = null;
  function dispose() {
    if (disposeReport) return disposeReport;
    state.disposed = true;
    disposeReport = Object.freeze({
      disposed: true, kind: 'astra_combat_replay_adapter', name,
      records, verifies, okVerifies, divergences: divergenceTicks.length, errors: errorTicks.length, errorsCount: 0,
    });
    return disposeReport;
  }

  return Object.freeze({
    kind: 'astra_combat_replay_adapter', name,
    normalizeState: normalizeZero,
    record, tryRecord, verify, compareTapes, checksum,
    stats, inspect, dispose,
    get disposed() { return state.disposed; },
  });
}

/* ════════════════════════════════════════════════════════════════════════
   설명 핸들 (brief 이름 그대로 · 동결)
   ════════════════════════════════════════════════════════════════════════ */
export const AstraCombatBroadphaseAdapterV49 = Object.freeze({
  id: 'AstraCombatBroadphaseAdapterV49',
  create: createAstraCombatBroadphaseAdapter,
  projectilePresets: PROJECTILE_PRESETS,
  projectileKinds: PROJECTILE_KINDS,
});
export const AstraCombatReplayAdapterV49 = Object.freeze({
  id: 'AstraCombatReplayAdapterV49',
  create: createAstraCombatReplayAdapter,
  normalizeZero,
  coreVersion: 1,
});

/* ════════════════════════════════════════════════════════════════════════
   통합 편의 메타 (export 상수 2종)
   ════════════════════════════════════════════════════════════════════════ */
export const BLOCK_META = Object.freeze({ id: MODULE_ID, version: MODULE_VERSION, kind: 'combat', deps: ADAPTER_DEPENDENCY_IDS });
export const BUDGET_META = Object.freeze({
  textureMemoryMB: 0, renderTargets: 0, extraLights: 0,
  drawCallsAddedPerCombatAdapter: 0, drawCallsAddedPerReplayAdapter: 0,
  maxActorsRecommended: 256, maxWallsRecommended: 64, defaultCellSize: 4,
  maxPierce: 128, maxReplayTicksRecommended: 36000,
});

const DEFAULT_EXPORT = Object.freeze({
  MODULE_ID, MODULE_VERSION, ASTRA_CORE_IDS, ADAPTER_DEPENDENCY_IDS, DISPOSED_RESULT, BLOCK_META, BUDGET_META,
  PROJECTILE_PRESETS, PROJECTILE_KINDS,
  COMBAT_ADAPTER_OPTION_KEYS, ACTOR_SPEC_KEYS, WALL_SPEC_KEYS, TRACE_QUERY_KEYS, COMMIT_OPTION_KEYS,
  REPLAY_ADAPTER_OPTION_KEYS, REPLAY_CONFIG_KEYS,
  normalizeZero,
  createAstraCombatBroadphaseAdapter, AstraCombatBroadphaseAdapterV49,
  createAstraCombatReplayAdapter, AstraCombatReplayAdapterV49,
});
export default DEFAULT_EXPORT;
