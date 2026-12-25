// test_interior3d_v95.js — 《다크 솔트: 꺼져가는 등불의 순례》 v95 「소형 3D 실내 모듈(여관·대장간·잡화점)」 Node 계약·동작·수명주기 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_interior3d_v95.js
//       (또는 medieval-guild 폴더에서 node --experimental-default-type=module qa/test_interior3d_v95.js)
//
// 검증 경계 (헤드리스 — WebGL 렌더러·DOM 없이 실제 Three.js r169 씬 그래프로 시뮬레이션):
//  A. 모듈·방 데이터 계약(여관·대장간·잡화점 3곳 · 이름 · 경계 · 출입구 · 스폰 · 충돌체 · NPC)
//  B. 방 형상·충돌 데이터 정합성(충돌체 경계·스폰/웨이포인트 비겹침·도달 가능성)
//  C. createInterior3D 라이프사이클(enterRoom/exit/update/dispose · 별칭 · 잘못된 id)
//  D. 벽·가구 AABB 충돌 클램프(순수 함수 단위 + 실제 이동 시뮬레이션 — 카운터·모루·상점 카운터 관통 금지)
//  E. 클릭/터치 이동 목적지 · 키보드(WASD/방향키) · 대각 정규화 · 가상 D-패드 · dt 클램프
//  F. 출입구 발광 패드 도달 → onExit(roomId,{reason:'doorway'}) 정확히 1회 · exit() API · 재입장
//  G. NPC 존재·이름·정지/순찰 · 40초 순찰이 방 경계·충돌체를 벗어나지 않고 모든 웨이포인트 방문
//  H. 3/4 돌하우스 카메라 추적·클램프·벽 높이 위 고정(벽 뒤 클리핑 방지)
//  I. 방별 씬 내용(메시·조명·불꽃 엠버 Points·GLB 앵커/anvil·weaponRack 절차 폴백)
//  J. 방 전환 30회 메모리 누수 0 + exit/dispose 후 live 자원 0
//  K. 시드 결정성
//  L. GLB 소품 폴백 계약 · 소스 위생(Math.random 금지 · 금지 파일 import 없음)
//  M. 미리보기 HTML 계약(룸 전환 버튼 · 마을로 나가기 · 터치 D-패드 · safe-area · reduced-motion)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as I3D from '../interior3d_v95.js';

const {
  createInterior3D, ROOMS, ROOM_IDS, ROOM_ALIASES, resolveRoomId,
  resolvePlayerMove, isBlocked, inDoorway, clamp,
  PLAYER_RADIUS, PLAYER_SPEED, MAX_DT, WALL_PAD, CAMERA, DEFAULT_SEED, PROP_PATHS,
  MODULE_ID, MODULE_VERSION
} = I3D;

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..'); // medieval-guild/
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) { pass += 1; }
  else { fail += 1; failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}
function section(title) { console.log('\n── ' + title); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const inBounds = (b, x, z, inset = 0) => x >= b.minX + inset && x <= b.maxX - inset && z >= b.minZ + inset && z <= b.maxZ - inset;
function step(c, seconds, dt = 1 / 60) { const n = Math.round(seconds / dt); for (let i = 0; i < n; i++) c.update(dt); }
function walkUntil(c, cond, maxSec = 12, dt = 1 / 60) { const n = Math.round(maxSec / dt); for (let i = 0; i < n; i++) { if (cond()) return true; c.update(dt); } return cond(); }

const SRC = read('interior3d_v95.js');
const HTML = read('interior3d-preview.html');

/* ═══════════ A. 모듈 · 방 데이터 계약 ═══════════ */
section('A. 모듈 · 방 데이터 계약');
{
  check('MODULE_ID / MODULE_VERSION', MODULE_ID === 'interior3d_v95' && MODULE_VERSION === '95.2.0');
  check('ROOM_IDS = inn,forge,shop (동결)', Array.isArray(ROOM_IDS) && ROOM_IDS.join(',') === 'inn,forge,shop' && Object.isFrozen(ROOM_IDS));
  check('ROOMS 3곳 · 동결', Object.keys(ROOMS).length === 3 && Object.isFrozen(ROOMS) && ROOM_IDS.every((id) => ROOMS[id] && ROOMS[id].id === id));
  check('방 이름 — 여관 「잿빛 멧돼지」 · 대장간 「브란의 화덕」 · 잡화점 「만물상」',
    ROOMS.inn.name === '여관 「잿빛 멧돼지」' && ROOMS.forge.name === '대장간 「브란의 화덕」' && ROOMS.shop.name === '잡화점 「만물상」');
  check('별칭 — smithy→forge · supply→shop · tavern→inn', resolveRoomId('smithy') === 'forge' && resolveRoomId('supply') === 'shop' && resolveRoomId('tavern') === 'inn');
  check('무효 별칭 — prototype 오염 안전', resolveRoomId('constructor') === null && resolveRoomId('__proto__') === null && resolveRoomId('toString') === null && resolveRoomId(123) === null && resolveRoomId(null) === null && Object.isFrozen(ROOM_ALIASES));
  check('createInterior3D 함수 export · default export 동일', typeof createInterior3D === 'function' && I3D.default === createInterior3D);

  for (const id of ROOM_IDS) {
    const d = ROOMS[id];
    const b = d.bounds;
    check(`[${id}] bounds 유효(폭·깊이 ≥ 10m · 남쪽이 +Z)`, b.maxX - b.minX >= 10 && b.maxZ - b.minZ >= 9 && Object.isFrozen(b));
    check(`[${id}] wallHeight 3.2~4.0 · style · tagline · icon`, d.wallHeight >= 3.2 && d.wallHeight <= 4.0 && d.style && typeof d.tagline === 'string' && d.tagline.length > 6 && d.icon);
    check(`[${id}] spawn 방 안쪽 + 출입구 밖`, inBounds(b, d.spawn.x, d.spawn.z, PLAYER_RADIUS + 0.2) && !inDoorway(d.doorway, d.spawn.x, d.spawn.z) && typeof d.spawn.facing === 'number');
    check(`[${id}] doorway 남쪽 벽 개구부(x ±0.9 · z 끝자락)`, d.doorway.minX === -0.9 && d.doorway.maxX === 0.9 && d.doorway.maxZ === b.maxZ && d.doorway.minZ <= b.maxZ - 0.9 && d.doorway.label === '나가기' && Object.isFrozen(d.doorway));
    check(`[${id}] colliders 5개 이상 · 동결 · AABB 유효(min<max)`, d.colliders.length >= 5 && Object.isFrozen(d.colliders) && d.colliders.every((c) => c.id && c.minX < c.maxX && c.minZ < c.maxZ && Object.isFrozen(c)));
    check(`[${id}] 충돌체 전부 방 안(벽 밖으로 안 나감 · 최소 0.4m²)`, d.colliders.every((c) => c.minX >= b.minX - 1e-9 && c.maxX <= b.maxX + 1e-9 && c.minZ >= b.minZ - 1e-9 && c.maxZ <= b.maxZ + 1e-9 && (c.maxX - c.minX) * (c.maxZ - c.minZ) >= 0.16));
    check(`[${id}] 충돌체 id 고유`, new Set(d.colliders.map((c) => c.id)).size === d.colliders.length);
    check(`[${id}] NPC 1명 이상 · 필수 필드 · 동결`, d.npcs.length >= 1 && Object.isFrozen(d.npcs) && d.npcs.every((n) => n.id && n.name && n.role && n.kind && typeof n.x === 'number' && typeof n.z === 'number'));
    check(`[${id}] 스폰·NPC 위치가 충돌체와 겹치지 않음`, !isBlocked(d.colliders, d.spawn.x, d.spawn.z, PLAYER_RADIUS) && d.npcs.every((n) => !isBlocked(d.colliders, n.x, n.z, 0.18)));
    for (const n of d.npcs) {
      if (n.motion !== 'patrol') continue;
      const wps = n.waypoints;
      check(`[${id}:${n.id}] 순찰 웨이포인트 3~5개 · 방 안 · 충돌체 비겹침(반경 0.2)`, Array.isArray(wps) && wps.length >= 3 && wps.length <= 5
        && wps.every((w) => inBounds(b, w[0], w[1], 0.3) && !isBlocked(d.colliders, w[0], w[1], 0.2)));
      // 연속 웨이포인트 사이 구간도 안전한지(0.1m 간격 샘플)
      let clear = true;
      for (let i = 0; i < wps.length; i++) {
        const a = wps[i], c2 = wps[(i + 1) % wps.length];
        const len = Math.hypot(c2[0] - a[0], c2[1] - a[1]);
        const steps = Math.ceil(len / 0.1);
        for (let s = 0; s <= steps; s++) {
          const x = a[0] + (c2[0] - a[0]) * s / steps, z = a[1] + (c2[1] - a[1]) * s / steps;
          if (!inBounds(b, x, z, 0.2) || isBlocked(d.colliders, x, z, 0.2)) { clear = false; break; }
        }
        if (!clear) break;
      }
      check(`[${id}:${n.id}] 순찰 구간 전체가 방 안·가구 비겹침`, clear);
      check(`[${id}:${n.id}] waits 범위 유효`, Array.isArray(n.waits) && n.waits.length === 2 && n.waits[0] > 0 && n.waits[1] > n.waits[0] && n.speed > 0.5);
    }
  }
  check('여관 NPC — 여관 주인(그렛) · 용병 동료 · 여관 개 「잿빛」', ROOMS.inn.npcs.map((n) => n.role).join(',') === 'innkeeper,companion,dog' && ROOMS.inn.npcs[0].name.includes('그렛') && ROOMS.inn.npcs[2].kind === 'dog');
  check('대장간 NPC — 대장장이 브란(+ 견습생)', ROOMS.forge.npcs.some((n) => n.role === 'blacksmith' && n.name.includes('브란')) && ROOMS.forge.npcs.some((n) => n.role === 'apprentice'));
  check('잡화점 NPC — 상인 모리', ROOMS.shop.npcs.some((n) => n.role === 'merchant' && n.name.includes('모리')));
  check('상수 — PLAYER_RADIUS 0.3 · SPEED 3.4 · MAX_DT 0.05 · CAMERA 벽보다 높음', PLAYER_RADIUS === 0.3 && PLAYER_SPEED === 3.4 && MAX_DT === 0.05 && CAMERA.height > Math.max(ROOMS.inn.wallHeight, ROOMS.forge.wallHeight, ROOMS.shop.wallHeight) + 2);
  check('기본 시드 상수', typeof DEFAULT_SEED === 'number' && DEFAULT_SEED > 0);
}

/* ═══════════ B. 도달 가능성(스폰 → 출입구 · 주요 가구 앞) ═══════════ */
section('B. 도달 가능성 · 스폰→출입구');
{
  for (const id of ROOM_IDS) {
    const d = ROOMS[id];
    // 스폰에서 출입구까지 직선 남하가 막히지 않는지: x=0 축을 따라 0.1m 샘플
    let blockedBy = null;
    for (let z = d.spawn.z; z <= d.doorway.minZ + 0.1; z += 0.1) {
      const hit = isBlocked(d.colliders, 0, z, PLAYER_RADIUS);
      if (hit) { blockedBy = { z: +z.toFixed(2), hit }; break; }
    }
    check(`[${id}] 스폰(x=0) → 출입구(x=0) 직선 경로 가구 비겹침`, blockedBy === null, blockedBy);
    check(`[${id}] doorway.minZ > 스폰 z`, d.doorway.minZ > d.spawn.z + 0.5);
  }
}

/* ═══════════ C. 라이프사이클 ═══════════ */
section('C. createInterior3D 라이프사이클');
let exits = [];
let c = createInterior3D({ headless: true, seed: 4242, onExit: (id, info) => exits.push({ id, reason: info && info.reason }) });
{
  for (const fn of ['enterRoom', 'exit', 'update', 'dispose', 'setMoveTarget', 'setPlayerPos', 'setKey', 'setVirtualMove', 'getActiveRoom', 'getNPCs', 'getPlayer', 'getCamera', 'getResourceStats']) {
    check(`API ${fn} 노출`, typeof c[fn] === 'function');
  }
  check('생성 직후 — 헤드리스 · 방 없음 · 자원 0', c.isHeadless() === true && c.getActiveRoom() === null && c.getPlayer && c.getResourceStats().meshes === 0 && c.getResourceStats().geometries === 0 && c.getNPCs().length === 0);
  let threw = false; try { c.update(0.016); c.update(); } catch (e) { threw = true; }
  check('방 없이 update() 안전(no-op)', !threw && c.getActiveRoom() === null);

  const info = c.enterRoom('inn');
  const st = c.getResourceStats();
  check('enterRoom(\'inn\') → 정보 반환 · 활성 방 inn', info.id === 'inn' && info.name === ROOMS.inn.name && c.getActiveRoom() === 'inn' && Array.isArray(info.npcs) && info.npcs.length === 3);
  check('여관 씬 구성 — 메시 ≥ 60 · 조명 ≥ 4 · 스프라이트 ≥ 8 · 엠버 Points ≥ 1', st.meshes >= 60 && st.lights >= 4 && st.sprites >= 8 && st.points >= 1, st);
  check('여관 지오메트리/재질/텍스처 추적 > 0', st.geometries >= 20 && st.materials >= 40 && st.textures >= 3, st);
  check('플레이어 스폰 위치', near(c.getPlayer().x, ROOMS.inn.spawn.x) && near(c.getPlayer().z, ROOMS.inn.spawn.z));

  c.enterRoom('smithy');
  check('별칭 enterRoom(\'smithy\') → forge', c.getActiveRoom() === 'forge');
  c.enterRoom('supply');
  check('별칭 enterRoom(\'supply\') → shop', c.getActiveRoom() === 'shop');
  c.enterRoom('tavern');
  check('별칭 enterRoom(\'tavern\') → inn', c.getActiveRoom() === 'inn');

  // 활성 중 다른 방으로 전환해도 onExit 는 불리지 않는다
  const before = exits.length;
  c.enterRoom('forge');
  check('방 직접 전환 시 onExit 미발생 · 방 그룹 1개만', exits.length === before && c.getScene().children.length === 1 && c.getScene().children[0].name === 'interior3d:forge');

  let bad = 0;
  for (const v of ['dungeon', '', null, undefined, 'constructor', '__proto__', 'toString', 42, {}]) {
    try { c.enterRoom(v); } catch (e) { bad++; }
  }
  check('알 수 없는 방 id 9종 전부 throw · 활성 방 유지', bad === 9 && c.getActiveRoom() === 'forge');
}
c.dispose();

/* ═══════════ D. 벽·가구 AABB 충돌 클램프 ═══════════ */
section('D. AABB 충돌 클램프');
{
  // 순수 함수 단위
  const b = { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
  const box = [{ id: 'box', minX: -1, maxX: 1, minZ: -1, maxZ: 1 }];
  const r = 0.3;
  let p = resolvePlayerMove(b, [], 0, 0, 99, -99, r);
  check('벽 클램프 — +X/-Z 경계에서 r+pad 안쪽', near(p.x, 5 - r - WALL_PAD) && near(p.z, -5 + r + WALL_PAD), p);
  p = resolvePlayerMove(b, box, 0, -2, 0, 0, r);
  check('상자 정면(-Z쪽) 접근 → minZ-r 에서 정지', near(p.x, 0) && near(p.z, -1 - r), p);
  p = resolvePlayerMove(b, box, 0, 2, 0, 0, r);
  check('상자 뒷면(+Z쪽) 접근 → maxZ+r 에서 정지', near(p.z, 1 + r), p);
  p = resolvePlayerMove(b, box, -2, 0, 0, 0.5, r);
  check('측면 슬라이드 — X 막히고 Z 는 이동', near(p.x, -1 - r) && near(p.z, 0.5), p);
  p = resolvePlayerMove(b, box, -2, -2, 0, 0, r);
  check('모서리 대각 진입 — 상자 모서리 밖에서 정지', near(p.x, 0) && near(p.z, -1 - r), p);
  p = resolvePlayerMove(b, box, 0, 0, 0.9, 0.9, r);
  check('이미 겹친 상태에서 시작 → 관통 이동 없음', Math.abs(p.x) <= r && Math.abs(p.z) <= r, p);
  const big = [{ id: 'w', minX: -4, maxX: 4, minZ: -0.4, maxZ: 0.4 }];
  p = resolvePlayerMove(b, big, 0, -2, 0, 2, r);
  check('두꺼운 장애물(폭 0.8m) 관통 불가 — 앞에서 정지', near(p.z, -0.4 - r), p);
  check('clamp 헬퍼', clamp(5, 0, 3) === 3 && clamp(-5, 0, 3) === 0 && clamp(2, 0, 3) === 2);
  check('inDoorway 경계 포함', inDoorway({ minX: -1, maxX: 1, minZ: 2, maxZ: 3 }, 1, 3) === true && inDoorway({ minX: -1, maxX: 1, minZ: 2, maxZ: 3 }, 1.01, 3) === false);
}

// 실제 이동 시뮬레이션 — 모든 방·모든 충돌체에 정면으로 걸어가 막히는지
{
  for (const id of ROOM_IDS) {
    const d = ROOMS[id], b = d.bounds;
    const ctl = createInterior3D({ headless: true, seed: 999 });
    ctl.enterRoom(id);
    let allBlocked = true, detail = null, stepsOk = true;
    for (const col of d.colliders) {
      const cx = (col.minX + col.maxX) / 2, cz = (col.minZ + col.maxZ) / 2;
      const cands = [
        { x: col.minX - 0.55, z: cz, from: 'west' },
        { x: col.maxX + 0.55, z: cz, from: 'east' },
        { x: cx, z: col.minZ - 0.55, from: 'north' },
        { x: cx, z: col.maxZ + 0.55, from: 'south' }
      ];
      let start = null;
      for (const s of cands) {
        if (inBounds(b, s.x, s.z, PLAYER_RADIUS + 0.06) && !isBlocked(d.colliders, s.x, s.z, PLAYER_RADIUS + 0.02) && !inDoorway(d.doorway, s.x, s.z)) { start = s; break; }
      }
      if (!start) { stepsOk = false; detail = { col: col.id, why: 'no-start' }; break; }
      ctl.enterRoom(id);
      ctl.setPlayerPos(start.x, start.z);
      ctl.setMoveTarget(cx, cz);
      let breached = false;
      for (let i = 0; i < 120; i++) {
        ctl.update(1 / 60);
        const pp = ctl.getPlayer();
        if (isBlocked(d.colliders, pp.x, pp.z, PLAYER_RADIUS - 0.02) || !inBounds(b, pp.x, pp.z, PLAYER_RADIUS - 0.02)) { breached = true; break; }
        if (ctl.getActiveRoom() !== id) { breached = true; break; }
      }
      // 관통 검사: 시작한 쪽의 반대편까지 넘어가지 않았는지
      const pp = ctl.getPlayer();
      let passedThrough = false;
      if (start.from === 'west' && pp.x > col.minX + 0.02) passedThrough = true;
      if (start.from === 'east' && pp.x < col.maxX - 0.02) passedThrough = true;
      if (start.from === 'north' && pp.z > col.minZ + 0.02) passedThrough = true;
      if (start.from === 'south' && pp.z < col.maxZ - 0.02) passedThrough = true;
      if (breached || passedThrough) { allBlocked = false; detail = { col: col.id, start, pp }; break; }
    }
    check(`[${id}] 모든 충돌체(${d.colliders.length}개) 정면 충돌 시 관통 0 · 방 밖 이탈 0`, stepsOk && allBlocked, detail);
    ctl.dispose();
  }
}

// 대표 가구 — 카운터·술대·모루·상점 카운터
{
  const ctl = createInterior3D({ headless: true, seed: 777 });
  ctl.enterRoom('inn'); ctl.setPlayerPos(2.4, -2.6); ctl.setMoveTarget(2.4, -4.7); step(ctl, 1.5);
  let pp = ctl.getPlayer();
  check('여관 — 술대(카운터) 정면 정지: z ≥ -3.35 (bar.maxZ -3.65 + r 0.30) · 관통 없음', pp.z >= -3.65 + PLAYER_RADIUS - 0.02 && pp.z <= -3.65 + PLAYER_RADIUS + 0.12, pp);
  check('여관 — 막힌 목적지는 잠시 후 포기(target 해제 · 제자리걸음 없음)', pp.target === null && pp.moving === false, pp);

  ctl.enterRoom('forge'); ctl.setPlayerPos(-1.5, -1.0); ctl.setMoveTarget(-1.5, -2.2); step(ctl, 1.2);
  pp = ctl.getPlayer();
  check('대장간 — 모루 앞 정지: z ≥ -1.40 (anvil.maxZ -1.7 + r 0.30)', pp.z >= -1.7 + PLAYER_RADIUS - 0.02 && pp.z <= -1.7 + PLAYER_RADIUS + 0.12, pp);

  ctl.enterRoom('forge'); ctl.setPlayerPos(0.5, -2.0); ctl.setMoveTarget(1.3, -3.3); step(ctl, 1.2);
  pp = ctl.getPlayer();
  check('대장간 — 작업대 앞 정지: z ≥ -2.50 (workTable.maxZ -2.8 + r 0.30)', pp.z >= -2.8 + PLAYER_RADIUS - 0.02, pp);

  ctl.enterRoom('shop'); ctl.setPlayerPos(0.1, -0.1); ctl.setMoveTarget(0.1, -1.4); step(ctl, 1.2);
  pp = ctl.getPlayer();
  check('잡화점 — 카운터 앞 정지: z ≥ -0.60 (counter.maxZ -0.9 + r 0.30)', pp.z >= -0.9 + PLAYER_RADIUS - 0.02 && pp.z <= -0.9 + PLAYER_RADIUS + 0.12, pp);

  // 벽 클램프 via 키보드
  ctl.enterRoom('inn'); ctl.setPlayerPos(-2, 2.0); ctl.setKey('KeyS', true); step(ctl, 4);
  pp = ctl.getPlayer();
  check('여관 — 남쪽 벽(문 밖 x=-2) 클램프: z = maxZ - r - pad (5.68)', near(pp.z, ROOMS.inn.bounds.maxZ - PLAYER_RADIUS - WALL_PAD, 1e-6) && ctl.getActiveRoom() === 'inn', pp);
  ctl.setKey('KeyS', false);
  ctl.setPlayerPos(-5, 3.0); ctl.setKey('KeyA', true); step(ctl, 4);
  pp = ctl.getPlayer();
  check('여관 — 서쪽 벽 클램프: x = minX + r + pad (-7.68)', near(pp.x, ROOMS.inn.bounds.minX + PLAYER_RADIUS + WALL_PAD, 1e-6), pp);
  ctl.setKey('KeyA', false);
  ctl.dispose();
}

/* ═══════════ E. 클릭 이동 · 키보드 · D-패드 · dt 클램프 ═══════════ */
section('E. 이동 입력');
{
  const ctl = createInterior3D({ headless: true, seed: 31337 });
  ctl.enterRoom('inn');
  ctl.setPlayerPos(0, 3.3);
  ctl.setMoveTarget(-1.5, 0.5);
  check('setMoveTarget → 목적지 설정', ctl.getPlayer().target && near(ctl.getPlayer().target.x, -1.5) && near(ctl.getPlayer().target.z, 0.5));
  const arrived = walkUntil(ctl, () => ctl.getPlayer().target === null, 6);
  const pp = ctl.getPlayer();
  check('클릭 이동 — 목적지 도착 후 정지(오차 ≤ 0.08m)', arrived && Math.hypot(pp.x - (-1.5), pp.z - 0.5) <= 0.08 && pp.moving === false, pp);

  ctl.setMoveTarget(99, 99);
  const tgt = ctl.getPlayer().target;
  check('목적지 방 경계 클램프', tgt && near(tgt.x, ROOMS.inn.bounds.maxX - PLAYER_RADIUS - WALL_PAD) && near(tgt.z, ROOMS.inn.bounds.maxZ - PLAYER_RADIUS - WALL_PAD), tgt);
  check('무효 좌표(NaN) 목적지 거부', ctl.setMoveTarget(NaN, 0) === false);

  // 키보드 WASD
  ctl.enterRoom('shop');
  ctl.setPlayerPos(0, 1.0);
  ctl.setKey('KeyW', true); step(ctl, 0.2); ctl.setKey('KeyW', false);
  let p1 = ctl.getPlayer();
  check('KeyW 0.2초 — 북쪽(-Z) 약 0.68m 이동 · x 유지', near(p1.x, 0, 1e-6) && near(p1.z, 1.0 - PLAYER_SPEED * 0.2, 0.06), p1);
  const zAfterW = p1.z;
  ctl.setKey('ArrowDown', true); step(ctl, 0.2); ctl.setKey('ArrowDown', false);
  p1 = ctl.getPlayer();
  check('ArrowDown 0.2초 — 남쪽(+Z) 복귀', near(p1.z, zAfterW + PLAYER_SPEED * 0.2, 0.06), p1);

  // 대각 정규화 + 회전
  ctl.setPlayerPos(0, 1.0);
  ctl.setKey('KeyW', true); ctl.setKey('KeyD', true); step(ctl, 0.5); ctl.setKey('KeyW', false); ctl.setKey('KeyD', false);
  p1 = ctl.getPlayer();
  const diag = Math.hypot(p1.x - 0, p1.z - 1.0);
  check('대각(W+D) 0.5초 이동량 ≈ 1.70m (√2 배속 아님 · 정규화)', near(diag, PLAYER_SPEED * 0.5, 0.08), { diag, x: p1.x, z: p1.z });
  check('플레이어가 이동 방향(+x/-z = 북동)을 바라봄 — heading ≈ 3π/4 (2.356)', near(p1.heading, Math.PI * 0.75, 0.08), { heading: p1.heading });

  // dt 클램프 — update(10) 한 번에 순간이동 금지
  ctl.enterRoom('inn'); ctl.setPlayerPos(0, 3.0);
  ctl.setKey('KeyS', true); ctl.update(10); ctl.setKey('KeyS', false);
  p1 = ctl.getPlayer();
  check('dt 클램프 — update(10) 1회 이동량 ≤ SPEED*MAX_DT (0.17m)', p1.z - 3.0 <= PLAYER_SPEED * MAX_DT + 1e-6 && p1.z - 3.0 > 0.1, p1);
  ctl.update(NaN); ctl.update(-5); ctl.update();
  check('이상 dt(NaN·음수·undefined) 안전', ctl.getActiveRoom() === 'inn');

  // 가상 D-패드(터치)
  ctl.enterRoom('shop'); ctl.setPlayerPos(-0.5, 1.5);
  ctl.setVirtualMove(0, -1); step(ctl, 0.2); ctl.setVirtualMove(0, 0);
  p1 = ctl.getPlayer();
  check('가상 D-패드(위) 0.2초 — 약 0.68m 북쪽 이동 후 정지', near(p1.z, 1.5 - PLAYER_SPEED * 0.2, 0.06) && near(p1.x, -0.5, 1e-6), p1);

  // 키보드 입력이 클릭 목적지를 덮어쓴다
  ctl.enterRoom('inn'); ctl.setPlayerPos(0, 3.3);
  ctl.setMoveTarget(-1.5, 0.5);
  ctl.setKey('KeyA', true); ctl.update(1 / 60); ctl.setKey('KeyA', false);
  check('이동 키 입력 시 클릭 목적지 해제', ctl.getPlayer().target === null);
  ctl.dispose();
}

/* ═══════════ F. 출입구 도달 → onExit · exit() API ═══════════ */
section('F. 출입구 퇴장 · exit API');
{
  exits = [];
  const ctl = createInterior3D({ headless: true, seed: 2024, onExit: (id, info) => exits.push({ id, reason: info && info.reason }) });
  ctl.enterRoom('inn');
  check('입장 직후 exit 카운트 0', ctl.getExitCount() === 0 && exits.length === 0);
  ctl.setMoveTarget(0, 5.4); // 출입구 패드로 걸어가기(클릭/터치 이동)
  const left = walkUntil(ctl, () => ctl.getActiveRoom() === null, 6);
  check('출입구 패드 도달 → 방 종료 · onExit 정확히 1회 · reason doorway',
    left && exits.length === 1 && exits[0].id === 'inn' && exits[0].reason === 'doorway' && ctl.getExitCount() === 1 && ctl.getLastExit().roomId === 'inn', { exits, active: ctl.getActiveRoom() });
  const stExit = ctl.getResourceStats();
  check('퇴장 후 자원 전부 0(메시·지오·재질·텍스처·조명)', stExit.geometries === 0 && stExit.materials === 0 && stExit.textures === 0 && stExit.meshes === 0 && stExit.lights === 0 && stExit.objects === 0, stExit);
  step(ctl, 0.5);
  check('퇴장 후 추가 update 안전 · 중복 onExit 없음', exits.length === 1 && ctl.getActiveRoom() === null);

  // 직접 출입구 안으로 배치(forge)
  ctl.enterRoom('forge');
  ctl.setPlayerPos(0, 4.4);
  ctl.update(1 / 60);
  check('대장간 출입구 구역 진입 → onExit(forge, doorway)', exits.length === 2 && exits[1].id === 'forge' && exits[1].reason === 'doorway');

  // exit() API
  ctl.enterRoom('shop');
  const ok = ctl.exit('button');
  check('exit("button") → true · onExit(shop, button) · 방 해제', ok === true && exits.length === 3 && exits[2].id === 'shop' && exits[2].reason === 'button' && ctl.getActiveRoom() === null);
  check('방 없을 때 exit() → false · 중복 콜백 없음', ctl.exit() === false && exits.length === 3);

  // 재입장 + 콜백 예외 안전
  const info = ctl.enterRoom('inn');
  check('퇴장 후 재입장 정상(리소스 재생성)', info.id === 'inn' && ctl.getResourceStats().meshes > 60 && ctl.getNPCs().length === 3);
  ctl.exit('api');
  check('exit("api") reason 기록', exits.length === 4 && exits[3].reason === 'api');

  // onExit 콜백이 throw 해도 컨트롤러가 죽지 않는다
  const ctl2 = createInterior3D({ headless: true, onExit: () => { throw new Error('boom'); } });
  ctl2.enterRoom('inn');
  const errLog = console.error; console.error = () => {};
  let out = null; try { out = ctl2.exit('x'); } catch (e) { out = 'threw'; }
  console.error = errLog;
  check('onExit 예외 격리 — exit() 정상 반환 · 방 해제', out === true && ctl2.getActiveRoom() === null);
  ctl2.dispose();
  ctl.dispose();
}

/* ═══════════ G. NPC · 순찰 ═══════════ */
section('G. NPC 존재 · 순찰');
{
  const ctl = createInterior3D({ headless: true, seed: 555 });
  ctl.enterRoom('inn');
  let npcs = ctl.getNPCs();
  check('여관 NPC 3명 — innkeeper/companion/dog', npcs.length === 3 && npcs.map((n) => n.id).join(',') === 'innkeeper,companion,dog');
  const before = npcs.map((n) => ({ x: n.x, z: n.z }));
  step(ctl, 3.0);
  npcs = ctl.getNPCs();
  const ik = npcs[0], comp = npcs[1], dog = npcs[2];
  check('여관 주인은 술대 뒤 고정(정지)', near(ik.x, before[0].x) && near(ik.z, before[0].z) && ik.moving === false);
  check('용병 동료가 3초 안에 걸어 다님(> 0.8m)', Math.hypot(comp.x - before[1].x, comp.z - before[1].z) > 0.8, { comp, before: before[1] });
  check('여관 개도 3초 안에 뛰어 다님(> 1.0m)', Math.hypot(dog.x - before[2].x, dog.z - before[2].z) > 1.0, { dog, before: before[2] });

  // 45초 장기 순찰 — 경계·충돌체 이탈 0 · 모든 웨이포인트 방문
  ctl.enterRoom('inn');
  const def = ROOMS.inn;
  const visited = { companion: new Set(), dog: new Set() };
  let outOfBounds = 0, blockedHits = 0;
  for (let i = 0; i < 45 * 60; i++) {
    ctl.update(1 / 60);
    for (const n of ctl.getNPCs()) {
      if (!n.waypoints) continue;
      if (!inBounds(def.bounds, n.x, n.z, 0.1) || isBlocked(def.colliders, n.x, n.z, 0.12)) { if (!inBounds(def.bounds, n.x, n.z, 0.1)) outOfBounds++; else blockedHits++; }
      n.waypoints.forEach((w, k) => { if (Math.hypot(n.x - w[0], n.z - w[1]) < 0.25) visited[n.id].add(k); });
    }
  }
  check('여관 45초 순찰 — NPC 방 밖 이탈 0 · 충돌체 진입 0', outOfBounds === 0 && blockedHits === 0, { outOfBounds, blockedHits });
  check('용병 동료 — 4개 웨이포인트 전부 방문', visited.companion.size === 4, [...visited.companion]);
  check('여관 개 — 4개 웨이포인트 전부 방문', visited.dog.size === 4, [...visited.dog]);

  ctl.enterRoom('forge');
  npcs = ctl.getNPCs();
  check('대장간 NPC — 대장장이 브란 · 견습생 픽(2명)', npcs.length === 2 && npcs[0].id === 'blacksmith' && npcs[0].name.includes('브란') && npcs[1].id === 'apprentice');
  const posF = npcs.map((n) => ({ x: n.x, z: n.z }));
  step(ctl, 2.0);
  check('대장간 NPC — 모루·작업대 자리 고정', ctl.getNPCs().every((n, i) => near(n.x, posF[i].x) && near(n.z, posF[i].z) && !n.moving));
  check('대장간 NPC — 충돌체·방 밖 비겹침', ctl.getNPCs().every((n) => inBounds(ROOMS.forge.bounds, n.x, n.z, 0.2) && !isBlocked(ROOMS.forge.colliders, n.x, n.z, 0.18)));

  ctl.enterRoom('shop');
  npcs = ctl.getNPCs();
  check('잡화점 NPC — 상인 모리(카운터 뒤) · 충돌체 비겹침', npcs.length === 1 && npcs[0].id === 'merchant' && npcs[0].name.includes('모리') && !isBlocked(ROOMS.shop.colliders, npcs[0].x, npcs[0].z, 0.18));
  ctl.dispose();
}

/* ═══════════ H. 카메라 추적 · 벽 위 고정 ═══════════ */
section('H. 카메라');
{
  const ctl = createInterior3D({ headless: true, seed: 88 });
  const camRange = (def) => {
    const b = def.bounds, cx = (b.minX + b.maxX) / 2;
    const xr = Math.max(1.5, (b.maxX - b.minX) / 2 - 4.1);
    const tzC = b.maxZ - 4.85;
    return { xr, cx, minZ: tzC - 0.2, maxZ: tzC + 0.2 };
  };
  for (const id of ROOM_IDS) {
    const def = ROOMS[id];
    const cr = camRange(def);
    ctl.enterRoom(id);
    let cam = ctl.getCamera();
    check(`[${id}] 카메라 높이 > 벽 높이 + 2m (벽 뒤 클리핑 방지) · 시선 3/4`, cam.y >= def.wallHeight + 2 && cam.y >= CAMERA.height - 0.01, cam);
    check(`[${id}] 카메라가 플레이어 남쪽(+Z) 위 — targetZ + dist`, near(cam.z, cam.targetZ + CAMERA.dist * (cam.aspect > 1.9 ? 1.1 : 1.0), 1e-6));
    // 이동 키로 걸어가면 카메라 타깃이 부드럽게 추적(1프레임에 순간이동하지 않음)
    const x0 = cam.targetX;
    ctl.setKey('KeyA', true);
    ctl.update(1 / 60);
    ctl.setKey('KeyA', false);
    const x1 = ctl.getCamera().targetX;
    check(`[${id}] 카메라 추적 시작 — 1프레임에 일부만 따라감(부드러움)`, x1 < x0 && x1 > x0 - 0.06, { x0, x1 });
    ctl.setKey('KeyA', true); step(ctl, 3.0); ctl.setKey('KeyA', false);
    cam = ctl.getCamera();
    const expectX = clamp(ctl.getPlayer().x, cr.cx - cr.xr, cr.cx + cr.xr);
    check(`[${id}] 카메라 타깃 수렴 · 플레이어 추적 범위로 클램프`, near(cam.targetX, expectX, 0.03) && cam.targetX >= cr.cx - cr.xr - 1e-9 && cam.targetX <= cr.cx + cr.xr + 1e-9, { cam, expectX, cr });
    // 모서리로 몰아도 카메라 타깃은 범위 안에 머문다(방 전체 프레이밍 유지)
    ctl.setPlayerPos(def.bounds.maxX - 0.5, def.bounds.minZ + 0.5);
    step(ctl, 3.0);
    cam = ctl.getCamera();
    check(`[${id}] 모서리에서도 카메라 타깃 클램프(범위 ±${cr.xr.toFixed(1)} · 남북 고정) · 항상 벽 위`, near(cam.targetX, cr.cx + cr.xr, 0.02) && near(cam.targetZ, cr.minZ, 0.02) && cam.y >= def.wallHeight + 2, cam);
  }
  ctl.dispose();
}

/* ═══════════ I. 방별 씬 내용 · GLB 앵커 ═══════════ */
section('I. 방별 씬 내용');
{
  const ctl = createInterior3D({ headless: true, seed: 101 });
  // 여관
  ctl.enterRoom('inn');
  let st = ctl.getResourceStats();
  check('여관 — 메시 80+ · 조명 5+ · 스프라이트 10+ · 엠버 Points 1', st.meshes >= 80 && st.lights >= 5 && st.sprites >= 10 && st.points >= 1, st);
  check('여관 — 플레이어 + NPC 리그 존재(머리·다리 등 파츠 그룹 20+)', (() => { const sc = ctl.getScene(); let g = 0; sc.traverse((o) => { if (o.isGroup) g++; }); return g >= 20; })());
  // 대장간
  ctl.enterRoom('forge');
  st = ctl.getResourceStats();
  let anvilAnchor = null, rackAnchor = null, anvilFallback = null, rackFallback = null, fallbackVisible = false;
  ctl.getScene().traverse((o) => {
    if (o.name === 'anvilAnchor') anvilAnchor = o;
    if (o.name === 'weaponRackAnchor') rackAnchor = o;
    if (o.name === 'anvilFallback') { anvilFallback = o; fallbackVisible = o.visible && o.children.length >= 5; }
    if (o.name === 'weaponRackFallback') { rackFallback = o; }
  });
  check('대장간 — 메시 90+ · 조명 3+ · 엠버 Points 1', st.meshes >= 90 && st.lights >= 3 && st.points >= 1, st);
  check('대장간 — GLB 앵커(anvilAnchor·weaponRackAnchor) + 절차 폴백(모루·무기) 기본 표시', !!anvilAnchor && !!rackAnchor && !!anvilFallback && !!rackFallback && fallbackVisible && rackFallback.children.length >= 6);
  check('대장간 — 앵커 위치가 충돌체 중심(모루 -1.5,-2.2 · 거치대 4.9,-4.92)', near(anvilAnchor.position.x, -1.5) && near(anvilAnchor.position.z, -2.2) && near(rackAnchor.position.x, 4.9) && near(rackAnchor.position.z, -4.92));
  check('대장간 — 헤드리스 기본 propStatus = procedural(둘 다)', ctl.getPropStatus().anvil === 'procedural' && ctl.getPropStatus().weaponRack === 'procedural');
  // 잡화점
  ctl.enterRoom('shop');
  st = ctl.getResourceStats();
  check('잡화점 — 메시 60+ · 조명 5+ · 스프라이트 6+', st.meshes >= 60 && st.lights >= 5 && st.sprites >= 6, st);
  ctl.dispose();
}

/* ═══════════ J. 방 전환 30회 메모리 누수 0 ═══════════ */
section('J. 방 전환 메모리 누수');
{
  const ctl = createInterior3D({ headless: true, seed: 30303 });
  ctl.enterRoom('inn');
  const base = ctl.getResourceStats();
  const keys = ['geometries', 'materials', 'textures', 'objects', 'meshes', 'lights', 'sprites', 'points'];
  let stable = true, leakDetail = null, childrenOk = true, maxCreated = null;
  for (let i = 0; i < 30; i++) {
    ctl.enterRoom('forge'); ctl.enterRoom('shop'); ctl.enterRoom('inn');
    const s = ctl.getResourceStats();
    for (const k of keys) if (s[k] !== base[k]) { stable = false; leakDetail = { i, k, got: s[k], base: base[k] }; break; }
    if (!stable) break;
    if (ctl.getScene().children.length !== 1) childrenOk = false;
    maxCreated = s.created;
  }
  check('30사이클(90회 전환) 뒤 live 자원 수 = 첫 입장과 완전 동일(누수 0)', stable, leakDetail);
  check('방 그룹은 항상 scene 에 1개', childrenOk && ctl.getScene().children.length === 1);
  check('생성 누적(created)은 증가(실제로 새로 만들고 해제함을 확인)', maxCreated && maxCreated.geometries > base.geometries * 10 && maxCreated.materials > base.materials * 10, maxCreated);
  check('기준 수치 — 여관 지오메트리/재질/텍스처', base.geometries >= 20 && base.materials >= 40 && base.textures >= 3, base);

  ctl.exit();
  const zero = ctl.getResourceStats();
  check('exit() 후 live 자원 0 (지오·재질·텍스처·메시·조명·스프라이트·Points)', zero.geometries === 0 && zero.materials === 0 && zero.textures === 0 && zero.meshes === 0 && zero.lights === 0 && zero.sprites === 0 && zero.points === 0, zero);

  ctl.enterRoom('forge');
  ctl.dispose();
  const after = ctl.getResourceStats();
  check('dispose() 후 live 자원 0 · isDisposed true', after.geometries === 0 && after.materials === 0 && after.textures === 0 && after.meshes === 0 && ctl.isDisposed() === true, after);
  let safe = true; try { ctl.dispose(); ctl.update(1 / 60); ctl.setKey('KeyW', true); ctl.setMoveTarget(1, 1); ctl.setPlayerPos(0, 0); } catch (e) { safe = false; }
  check('dispose 후 중복 dispose·update·입력 호출 안전(예외 0)', safe && ctl.getActiveRoom() === null && ctl.getNPCs().length === 0);
  let threw = false; try { ctl.enterRoom('inn'); } catch (e) { threw = true; }
  check('dispose 후 enterRoom → throw', threw);

  // 다른 컨트롤러와 독립
  const ctlB = createInterior3D({ headless: true, seed: 1 });
  ctlB.enterRoom('shop');
  check('컨트롤러 간 독립 — dispose 된 쪽과 무관하게 새 컨트롤러 정상', ctlB.getActiveRoom() === 'shop' && ctlB.getResourceStats().meshes >= 60);
  ctlB.dispose();
}

/* ═══════════ K. 시드 결정성 ═══════════ */
section('K. 시드 결정성');
{
  const a = createInterior3D({ headless: true, seed: 20261225 });
  const b = createInterior3D({ headless: true, seed: 20261225 });
  a.enterRoom('inn'); b.enterRoom('inn');
  const sa = a.getResourceStats(), sb = b.getResourceStats();
  check('같은 시드 — 씬 자원 수·생성 수 동일', ['geometries', 'materials', 'textures', 'objects', 'meshes', 'sprites', 'points'].every((k) => sa[k] === sb[k]) && sa.created.geometries === sb.created.geometries && sa.created.materials === sb.created.materials, { sa, sb });
  step(a, 8); step(b, 8);
  const na = a.getNPCs(), nb = b.getNPCs();
  check('같은 시드 — 8초 순찰 결과 NPC 좌표 완전 동일', na.every((n, i) => near(n.x, nb[i].x, 1e-9) && near(n.z, nb[i].z, 1e-9)), { na, nb });
  a.dispose(); b.dispose();
}

/* ═══════════ L. GLB 폴백 계약 · 소스 위생 ═══════════ */
section('L. GLB 폴백 계약 · 소스 위생');
{
  check('PROP_PATHS — v94 소품 경로(assets/models/props/prop-anvil-sf3d.glb · prop-weapon-rack-sf3d.glb)', PROP_PATHS.anvil === 'assets/models/props/prop-anvil-sf3d.glb' && PROP_PATHS.weaponRack === 'assets/models/props/prop-weapon-rack-sf3d.glb' && Object.isFrozen(PROP_PATHS));
  check('모듈 소스 — GLTFLoader 동적 import · 폴백 그룹(anvilFallback/weaponRackFallback) · propStatus glb/procedural', SRC.includes("addons/loaders/GLTFLoader.js") && SRC.includes('anvilFallback') && SRC.includes('weaponRackFallback') && SRC.includes("propStatus[r.key] = 'glb'") && SRC.includes("propStatus.anvil = 'procedural'"));
  check('모듈 소스 — Math.random 사용 0 · 시드 PRNG(mulberry32)만', !/Math\.random\s*\(/.test(SRC) && SRC.includes('function mulberry32') && SRC.includes('mulberry32('));
  check('모듈 소스 — 금지 파일 import/참조 없음(town_v45 · dungeon3d · viewer-*)', !/town_v45|dungeon3d|viewer-apose|viewer-goddess|viewer-trex|village_interiors_v95/.test(SRC.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')));
  const imports = [...SRC.matchAll(/^\s*import\s+[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  check('정적 import 는 벤더 three 하나뿐 · 나머지는 동적/자체', imports.length === 1 && imports[0] === './vendor/three/three.module.min.js');
  check('벤더 Three.js 존재(로컬 경로 · 600KB+)', existsSync(resolve(ROOT, 'vendor/three/three.module.min.js')) && statSync(resolve(ROOT, 'vendor/three/three.module.min.js')).size > 600 * 1024);
  check('모듈 파일 크기(실코드 60KB+)', statSync(resolve(ROOT, 'interior3d_v95.js')).size > 60 * 1024, statSync(resolve(ROOT, 'interior3d_v95.js')).size);
  check('DataTexture 절차 텍스처 — 바닥·벽·룬·발광·접지 그림자', ['texWoodFloor', 'texStoneWall', 'texRug', 'texGlow', 'texBlobShadow', 'texRing', 'texBrick', 'texSlateFloor', 'texPlaster'].every((f) => SRC.includes('function ' + f)));
  check('헤드리스 DOM 가드 — typeof document === \'undefined\' 시 캔버스 라벨 생략', SRC.includes("typeof document === 'undefined'") && SRC.includes('new THREE.CanvasTexture'));
}

/* ═══════════ M. 미리보기 HTML 계약 ═══════════ */
section('M. 미리보기 HTML 계약');
{
  check('interior3d-preview.html 존재 · 모듈 import(./interior3d_v95.js)', existsSync(resolve(ROOT, 'interior3d-preview.html')) && HTML.includes("from './interior3d_v95.js'"));
  check('importmap — three / three/addons 로컬 벤더 경로', HTML.includes('type="importmap"') && HTML.includes('"./vendor/three/three.module.min.js"') && HTML.includes('"./vendor/three/addons/"'));
  check('룸 전환 버튼 3종(여관 · 대장간 · 잡화점)', /data-room="inn"[^>]*>🏠 여관/.test(HTML) && /data-room="forge"[^>]*>🔨 대장간/.test(HTML) && /data-room="shop"[^>]*>🏪 잡화점/.test(HTML));
  check('「마을로 나가기」 버튼 + 출입구 퇴장 오버레이(다시 입장 버튼)', HTML.includes('id="exitBtn"') && HTML.includes('마을로 나가기') && HTML.includes('id="exitOverlay"') && HTML.includes('마을로 돌아왔습니다') && (HTML.match(/data-room="(inn|forge|shop)"/g) || []).length === 6);
  check('터치 D-패드(위/아래/왼쪽/오른쪽) + 가상 이동 setVirtualMove', ['data-dir="up"', 'data-dir="down"', 'data-dir="left"', 'data-dir="right"'].every((s) => HTML.includes(s)) && HTML.includes('controller.setVirtualMove') && HTML.includes('pointerdown'));
  check('바닥 탭 이동 — 캔버스 pointerdown 레이캐스트(interior3d_v95.js onPointerDown → setMoveTarget)', SRC.includes("canvas.addEventListener('pointerdown', onPointerDown)") && SRC.includes('raycaster.ray.intersectPlane(floorPlane'));
  check('모바일 safe-area(Dynamic Island 회피) — viewport-fit=cover · env(safe-area-inset-left)', HTML.includes('viewport-fit=cover') && HTML.includes('env(safe-area-inset-left') && HTML.includes('--sal:'));
  check('모바일 가로(높이 ≤ 540px) 컴팩트 HUD 미디어 쿼리', HTML.includes('@media (max-height: 540px)'));
  check('prefers-reduced-motion 존중(HTML + 모듈)', HTML.includes('prefers-reduced-motion') && SRC.includes('reducedMotion'));
  check('QA 프로브 노출(window.__I3D · window.__INTERIOR3D__) · 에러 수집', HTML.includes('window.__I3D = probe') && HTML.includes('window.__INTERIOR3D__') && HTML.includes("addEventListener('error'") && HTML.includes("addEventListener('unhandledrejection'"));
  check('시작 방 쿼리(?room=) · GLB 소품 옵트인(?props=1)', HTML.includes("params.get('room')") && HTML.includes("params.get('props') === '1'") && HTML.includes('loadProps: useGlbProps'));
  check('헤드리스 Node 테스트 명령 안내(모듈 헤더 + 테스트 헤더)', SRC.includes('qa/test_interior3d_v95.js') && read('qa/test_interior3d_v95.js').includes('test_interior3d_v95.js'));
}

/* ═══════════ 결과 ═══════════ */
console.log('\n════════════════════════════════════════');
console.log(`interior3d_v95 QA: ${pass} PASS / ${fail} FAIL (total ${pass + fail})`);
if (fail > 0) { console.log('실패 목록:'); failures.forEach((f) => console.log(' - ' + f)); }
process.exit(fail > 0 ? 1 : 0);
