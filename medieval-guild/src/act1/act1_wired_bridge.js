/* ============================================================================
 * act1_wired_bridge.js — 《꺼져가는 등불의 순례》 1막 본편 통합 배선 브리지 (ES 모듈)
 * ────────────────────────────────────────────────────────────────────────────
 * · PR #843 (landscape_fullscreen · rank_ceremony · mount_system) +
 *   PR #844 (player_stats_speed · save_and_respawn · enemy_ai_balance) 6모듈을
 *   클래식 스크립트 act1_combat.js 가 한 곳(window.Act1Wired)에서 쓰도록 묶는다.
 * · DOM/genre 무관 — 모듈 자체는 의존성 0 그대로 두고, 인스턴스 생성·전역 노출만 한다.
 *
 * 전역: window.Act1Wired = {
 *   landscape, ceremony, mount, stats, speed, save, respawn, enemyAI,
 *   computeMoveSpeed, computeAttackSpeed, formatMoveSpeed, formatAttackSpeed
 * }
 * ========================================================================== */
import { createLandscapeFullscreen } from './landscape_fullscreen.js';
import {
  showRankCeremony, hideRankCeremony, installCeremonyAudioUnlock, createCeremonyAudio,
  isCeremonyActive, getActiveCeremony, playCeremonyFanfare, getCeremonyAudioState, CEREMONY_DURATION_MS
} from './rank_ceremony.js';
import {
  createMountSystem, computeMoveSpeed as mountComputeMoveSpeed, MOUNT_MODELS, MOUNT_STATE, MOUNT_DEFAULTS,
  resolveShoeGrade, resolveShoeBonus, MOUNT_SPEED_MULT, MOUNT_SPEED_CAP_MULT, SADDLE_BAG_SLOTS
} from './mount_system.js?v=2';
import * as Stats from './player_stats_speed.js?v=2';
import * as CombatFormula from './act1_combat_formula.js?v=1';
import { createSaveSystem, createRespawnSystem, snapshotValuables, verifyNoLoss, DEFAULT_CHECKPOINTS, RESPAWN_RULES } from './save_and_respawn.js';
import { act1Storage, resetAct1Journey } from './act1_economy_storage.js';
import * as EnemyAI from './enemy_ai_balance.js';
import { attachWeaponFX, computeWeaponFXFit, detectWeaponFXType, detectWeaponFXElement, resolveWeaponFXElement, resolveWeaponFXRarity, WEAPONFX_RARITIES, WEAPONFX_ELEMENTS, WEAPONFX_STANDARD, WEAPONFX_TYPE_ORDER, WEAPONFX_ELEMENT_ORDER } from './glb_toolkit_darkengine.js';

export const MODULE_ID = 'act1_wired_bridge';
export const MODULE_VERSION = '1.0.0';

const hasDoc = typeof document !== 'undefined' && !!document;

/* ── ① PR #843-1 가로 전체화면 — 안드로이드 첫 터치 자동 전체화면 + iOS 홈 화면 추가 팁 ── */
const landscape = createLandscapeFullscreen({ autoInstall: false });
/* #7 가로 전체화면 — 안드로이드/iOS 등 터치 기기에서만 첫 터치 1회에 자동 시도.
 *  (데스크톱 브라우저는 전체화면 강제가 불필요하고, 캡처·QA 중 창이 전체화면으로 바뀌지 않게) */
/* UA 기준 — Android·iOS·모바일 브라우저만(데스크톱·터치 노트북·QA 캡처 창은 건드리지 않는다) */
const _lsfsTouch = (typeof window !== 'undefined') && /Android|iPhone|iPad|iPod|Mobile/i.test((navigator && navigator.userAgent) || '');
try { if (_lsfsTouch) landscape.install(); } catch (e) { /* noop */ }

/* ── ② PR #843-2 서임 배너 + 북/나팔 팡파르 (iOS 첫 터치 언락 미리 설치) ── */
try { installCeremonyAudioUnlock(); } catch (e) { /* noop */ }

/** 직위 id → 2.5초 앤틱골드 명조 서임 배너 + 북/나팔 팡파르. act1_rank_titles 의 서임 서술자를 그대로 쓴다. */
function showRankFor(rankId, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  let desc = null;
  try {
    const RT = (typeof window !== 'undefined') ? window.Act1RankTitles : null;
    if (RT && typeof RT.buildCeremonyDescriptor === 'function') desc = RT.buildCeremonyDescriptor(rankId);
  } catch (e) { desc = null; }
  if (!desc) return showRankCeremony(rankId || '서임', o.subtitleKo || '', o);
  return showRankCeremony(desc.nameKo, desc.lineKo, Object.assign({
    kickerKo: desc.kickerKo, glyph: desc.glyph, fanfare: desc.fanfare,
    tierKo: desc.chapterLabelKo || desc.tierKo || '', durationMs: o.durationMs || CEREMONY_DURATION_MS,
    colors: desc.colors, hold: o.hold === true
  }, o));
}

const ceremony = {
  showRankFor,
  showRankCeremony,
  hideRankCeremony,
  installCeremonyAudioUnlock,
  createCeremonyAudio,
  isCeremonyActive,
  getActiveCeremony,
  playCeremonyFanfare,
  getCeremonyAudioState
};

/* ── ③ PR #843-3 군마 — 호루라기 소환·탑승(175%)·하차·질주(210%)·마상 베기·안장 가방 +12칸 ── */
const mount = createMountSystem({ modelId: 'old_warhorse' });

/* ── ④ PR #844 — #1 자유 스탯(+3점/레벨) · #2 이동 속도 · #3 공격 속도 ── */
const stats = Stats.createPlayerStats({ level: 1, maxLevel: 10 });

/* ── ⑤ PR #844 — #4 자동 저장·이어하기 · #5 가벼운 사망·부활 ── */
act1Storage.recover();
const save = createSaveSystem({ slot: 'auto', storage: act1Storage });
const respawn = createRespawnSystem({ initialCheckpoint: 'cabin' });

/* ── ⑥ PR #844 — #9 선공/비선공 & 몰림 방지 AI (전투 루프에서 createEnemyAI 로 실사용) ── */
const enemyAI = {
  createEnemyAI: EnemyAI.createEnemyAI,
  ENEMY_PROFILES: EnemyAI.ENEMY_PROFILES,
  AGGRO_MODE: EnemyAI.AGGRO_MODE,
  PASSIVE_TYPES: EnemyAI.PASSIVE_TYPES,
  AGGRESSIVE_TYPES: EnemyAI.AGGRESSIVE_TYPES,
  resolveEnemyType: EnemyAI.resolveEnemyType,
  getEnemyProfile: EnemyAI.getEnemyProfile,
  isAggressive: EnemyAI.isAggressive,
  isPassive: EnemyAI.isPassive,
  getAggroRadius: EnemyAI.getAggroRadius,
  getLeashRadius: EnemyAI.getLeashRadius,
  resolveChaserCap: EnemyAI.resolveChaserCap,
  computeAttackStaggerMs: EnemyAI.computeAttackStaggerMs,
  validateAiBalance: EnemyAI.validateAiBalance,
  FIELD_CHASER_CAP: EnemyAI.FIELD_CHASER_CAP,
  FIELD_BOSS_CHASER_CAP: EnemyAI.FIELD_BOSS_CHASER_CAP,
  DEFAULT_DUNGEON_CHASER_CAP: EnemyAI.DEFAULT_DUNGEON_CHASER_CAP,
  SOCIAL_AGGRO: EnemyAI.SOCIAL_AGGRO
};

/* ── 속도 단일 공식(가방 스탯 표시 = 인게임 player.speed = 군마) ── */
const speed = {
  computeMoveSpeed: Stats.computeMoveSpeed,
  formatMoveSpeed: Stats.formatMoveSpeed,
  computeAttackSpeed: Stats.computeAttackSpeed,
  formatAttackSpeed: Stats.formatAttackSpeed,
  effectiveCooldown: Stats.effectiveCooldown,
  resolveWeaponType: Stats.resolveWeaponType,
  resolveGloveGrade: Stats.resolveGloveGrade,
  resolveShoeGrade: Stats.resolveShoeGrade,
  resolveShoeBonus: Stats.resolveShoeBonus,
  STAT_INFO: Stats.STAT_INFO,
  STAT_KEYS: Stats.STAT_KEYS,
  POINTS_PER_LEVEL: Stats.POINTS_PER_LEVEL,
  WEAPON_TYPES: Stats.WEAPON_TYPES,
  BASE_WALK_SPEED: Stats.BASE_WALK_SPEED
};

const playerStats = {
  createPlayerStats: Stats.createPlayerStats,
  restorePlayerStats: Stats.restorePlayerStats,
  computeDerivedStats: Stats.computeDerivedStats,
  formatStatSummary: Stats.formatStatSummary,
  POINTS_PER_LEVEL: Stats.POINTS_PER_LEVEL,
  STAT_KEYS: Stats.STAT_KEYS,
  STAT_INFO: Stats.STAT_INFO
};

/* ── ⑦ PR #865 · glb_toolkit v2.4.0 — 무기 전체 공통 발광/불꽃 attachWeaponFX (#24/#28 본편 무기 소켓 실연결) ── */
const weaponFX = {
  MODULE_ID: 'glb_toolkit_darkengine', MODULE_VERSION: '2.4.0',
  attachWeaponFX, computeWeaponFXFit, detectWeaponFXType, detectWeaponFXElement, resolveWeaponFXElement, resolveWeaponFXRarity,
  WEAPONFX_RARITIES, WEAPONFX_ELEMENTS, WEAPONFX_STANDARD, WEAPONFX_TYPE_ORDER, WEAPONFX_ELEMENT_ORDER
};

const API = {
  MODULE_ID, MODULE_VERSION,
  landscape, ceremony, mount, stats, playerStats, save, resetAct1Journey, respawn, enemyAI, speed, weaponFX, combatFormula: CombatFormula,
  computeMoveSpeed: Stats.computeMoveSpeed,
  computeAttackSpeed: Stats.computeAttackSpeed,
  formatMoveSpeed: Stats.formatMoveSpeed,
  formatAttackSpeed: Stats.formatAttackSpeed,
  mountComputeMoveSpeed,
  MOUNT_MODELS, MOUNT_STATE, MOUNT_DEFAULTS,
  MOUNT_SPEED_MULT, MOUNT_SPEED_CAP_MULT, SADDLE_BAG_SLOTS,
  snapshotValuables, verifyNoLoss, DEFAULT_CHECKPOINTS, RESPAWN_RULES
};

if (typeof window !== 'undefined') {
  window.Act1Wired = API;
  try { window.dispatchEvent(new CustomEvent('act1-wired-ready')); } catch (e) { /* noop */ }
}
export default API;
