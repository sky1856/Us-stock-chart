// entry_safety_v49.js — 《다크 솔트》 던전·필드 입장 안전장치 (순수 로직 · DOM/THREE 없음)
// ?v=89 — 실기기 피드백("던전에 들어가자마자 몹이 개때같이 달라붙어") 대응.
//  1) 입장 스폰 안전 반경: playerStart 반경 ENTRY_SAFE_RADIUS 안에는 스폰을 두지 않는다(맵 확장 + 구역별 분산과 세트).
//  2) 입장 유예 시간(ENTRY_GRACE_SEC): 입장 직후 2초 동안은 어글/추격/선공을 하지 않는다.
//     단, 플레이어가 먼저 공격(스킬·기본공격)하거나 안전 반경 밖으로 걸어 나가면 즉시 해제한다.
//  3) 어글(감지) 반경: 공용 무한 추격을 없애고 타입별 감지 반경 안에 들어온 몹만 깨어난다.
//     한 번 깨어난 몹(en.aggro)은 기존처럼 교전한다(후퇴 이탈 어그로 리셋은 하지 않음 — 밸런스 보존).

export const ENTRY_GRACE_SEC = 2.0;
export const ENTRY_SAFE_RADIUS = 6.5;
export const ENTRY_UNLOCK_MOVE_DIST = 1.6;
export const ENTRY_MIN_SPAWN_GAP = 2.2;

/** 타입별 어글(감지) 반경 — 기존에는 사실상 무한(전 맵 추격)이었다. */
export const AGGRO_RADIUS = Object.freeze({
  default: 6.5,
  skeleton_warrior: 6.5,
  skeleton_archer: 8.5,
  skeleton_champion: 8.0,
  corrupted_demon: 7.0,
  azgorath: 12.0,
});

export function aggroRadiusFor(def, type) {
  if (type && Object.prototype.hasOwnProperty.call(AGGRO_RADIUS, type)) return AGGRO_RADIUS[type];
  if (def && def.boss) return AGGRO_RADIUS.azgorath;
  if (def && def.ranged) return AGGRO_RADIUS.skeleton_archer;
  if (def && def.elite) return AGGRO_RADIUS.skeleton_champion;
  return AGGRO_RADIUS.default;
}

/** 입장 게이트 상태 — 층/필드 빌드 때마다 새로 만든다. */
export function createEntryGate(cfg, playerX, playerZ) {
  const px = Number.isFinite(playerX) ? playerX : (cfg && cfg.playerStart ? cfg.playerStart.x : 0);
  const pz = Number.isFinite(playerZ) ? playerZ : (cfg && cfg.playerStart ? cfg.playerStart.z : 0);
  return { graceT: ENTRY_GRACE_SEC, startX: px, startZ: pz, unlocked: false };
}

/**
 * 입장 게이트 진행. dt 초마다 유예 시간을 줄이고, 플레이어가 먼저 공격하거나
 * 안전 반경 밖으로 나가면 유예를 즉시 해제한다.
 */
export function updateEntryGate(gate, dt, playerX, playerZ, playerAttacked) {
  if (!gate) return null;
  if (gate.unlocked) return gate;
  if (playerAttacked) gate.unlocked = true;
  else if (Math.hypot((playerX || 0) - gate.startX, (playerZ || 0) - gate.startZ) >= ENTRY_UNLOCK_MOVE_DIST) gate.unlocked = true;
  gate.graceT = Math.max(0, (gate.graceT || 0) - Math.max(0, dt || 0));
  // ?v=89 (DOT HOLD #1) — 60fps 부동소수 누적(120프레임 뒤 ~2e-15 잔차)까지 0으로 정규화해
  //   정확히 120프레임(2.0s)에 유예가 끝나게 한다(119프레임까지는 0.0167s 여유로 유지).
  if (gate.graceT <= 1e-9) { gate.graceT = 0; gate.unlocked = true; }
  return gate;
}

/** 이 몹이 지금 어글을 얻어야 하는가(순수). */
export function shouldAggro(en, dist, gate, radius) {
  if (!en || !en.alive) return false;
  if (en.aggro) return true;
  if (gate && !gate.unlocked) return false;
  return dist <= (radius != null ? radius : aggroRadiusFor(en.def, en.type));
}

/** 스폰 좌표가 입장 안전 반경 밖인가. */
export function isOutsideEntrySafeZone(cfg, sp, radius = ENTRY_SAFE_RADIUS) {
  if (!cfg || !cfg.playerStart || !sp) return false;
  return Math.hypot(sp.x - cfg.playerStart.x, sp.z - cfg.playerStart.z) >= radius;
}
