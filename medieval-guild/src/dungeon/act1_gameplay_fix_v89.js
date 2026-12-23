// act1_gameplay_fix_v89.js — 《다크 솔트》 1막 게임성 보완(?v=89) 공용 순수 로직(DOM·전역 난수 없음).
//   · M10 액트 지도·포탈 층 직행 잠금 게이트 — 해금 원천은 야외 필드 관문과 같은 b5.townField(getActProgress) 하나다.
//   · M9  QA/디버그 처치(source==='debug')는 실전 피해가 아니므로 대미지 숫자를 띄우지 않는 가드.
//   · L2  선택지 대사(reply) 따옴표 정규화 — 데이터가 이미 “…” 를 품고 있어 템플릿과 겹치면 ““…”” 가 되던 문제.
//   · L4  보스방 체크리스트 '50% 이하 광폭화 대비' 항목 — 격파 후에도 완료(✔)를 유지하는 상태 계산.
//   · L5  거점(아르덴 성) 상단 막 표기 — 귀환 시 서사 진행도(maxAct)와 무관하게 제1막 거점으로 고정.

/** ACT 지도 카드/핀 ↔ 던전 층 매핑. 잠금 해금 액트(unlockAct)는 b5.townField.getActProgress()의 unlocked를 그대로 읽는다.
 *  진행 사슬(실제 클리어 원장 — fsm.js):
 *   1층 정화 → syncGateActBoss('boss_andariel') → 2막 해금
 *   2층 정화 → syncGateActBoss('boss_duriel')   → 3막 해금
 *   3층 보스 blood_lord(아즈고라스) 격파 → settleBossVictoryCore → syncGateActBoss('boss_mephisto') → 4막(균열) 해금 */
export const ACT_LOCK_TABLE = Object.freeze({
  act1: Object.freeze({ actId: 'act1', floor: 1, rift: false, unlockAct: 1, requiredBossId: null, requiredBossName: null, lockMessage: null }),
  act2: Object.freeze({ actId: 'act2', floor: 2, rift: false, unlockAct: 2, requiredBossId: 'boss_andariel', requiredBossName: '제1막 · 고딕 지하묘지', lockMessage: '제1막을 완료하면 열립니다.' }),
  act3: Object.freeze({ actId: 'act3', floor: 3, rift: false, unlockAct: 3, requiredBossId: 'boss_duriel', requiredBossName: '제2막 · 피의 회랑', lockMessage: '제2막을 완료하면 열립니다.' }),
  act4: Object.freeze({ actId: 'act4', floor: 0, rift: true, unlockAct: 4, requiredBossId: 'boss_mephisto', requiredBossName: '심연의 군주 아즈고라스', lockMessage: '아즈고라스(Act III) 처치 후 개방' }),
});

const ACT_IDS = Object.freeze(Object.keys(ACT_LOCK_TABLE));
const FLOOR_TO_ACT = Object.freeze({ 1: 'act1', 2: 'act2', 3: 'act3' });

function lockResult(def, extra) {
  return Object.freeze({
    actId: def ? def.actId : null,
    locked: false, allowed: true, message: null,
    unlockAct: def ? def.unlockAct : null,
    requiredBossId: def ? def.requiredBossId : null,
    requiredBossName: def ? def.requiredBossName : null,
    ...(extra || {}),
  });
}

/** 액트 지도 직행 잠금 판정(순수).
 *  progress : GuildModules.batch5ActProgress(guild) 결과 배열([{act, unlocked, ...}])
 *  actId    : 'act1' | 'act2' | 'act3' | 'act4'
 *  opts.currentFloor : 지금 진행 중인 던전 층. 잠금 액트라도 이미 그 층에 있으면 alreadyThere 로 표시해
 *                      현재 원정을 계속 진행(resume)할 수 있게 한다 — 새 원정(WARP)은 아니다.
 *                      fsm DUNGEON_WARP 권위 게이트는 거점(floor 0)에서만 실행되므로 이 예외로 새 원정을 열 수 없다.
 *  반환 { actId, locked, allowed, message, unlockAct, requiredBossId, requiredBossName, alreadyThere? } */
export function actLockState(progress, actId, opts) {
  const def = ACT_LOCK_TABLE[actId] || null;
  if (!def) return lockResult(null);
  if (!def.lockMessage) return lockResult(def, { unlocked: true }); // 1막은 잠금 대상이 아니다(해금 선행 액트 없음)
  const list = Array.isArray(progress) ? progress : [];
  const entry = list.find((p) => p && p.act === def.unlockAct) || null;
  if (entry && entry.unlocked === true) return lockResult(def, { unlocked: true });
  const curFloor = Math.max(0, Math.floor(Number(opts && opts.currentFloor) || 0));
  if (!def.rift && def.floor > 0 && curFloor === def.floor) return lockResult(def, { alreadyThere: true });
  return Object.freeze({
    actId: def.actId, locked: true, allowed: false, message: def.lockMessage,
    unlockAct: def.unlockAct, requiredBossId: def.requiredBossId, requiredBossName: def.requiredBossName,
  });
}

/** 던전 포탈 층 선택(1·2·3층) 잠금 판정 — 액트 지도·fsm DUNGEON_WARP 권위 게이트와 같은 게이트를 쓴다. */
export function floorLockState(progress, floor) {
  const f = Math.floor(Number(floor) || 0);
  const actId = FLOOR_TO_ACT[f] || null;
  if (!actId) return lockResult(null);
  return actLockState(progress, actId, null);
}

/** M9 — source==='debug'(QA killAll 등)는 실전 피해가 아니므로 대미지 숫자를 띄우지 않는다.
 *  종전 killAll() 은 damageEnemy(en, 999, {source:'debug'}) 로 ×999 피해를 흘려보내
 *  약 41,891 · 80,437 같은 비정상 숫자가 보스 격파 순간 화면을 덮었다. */
export function shouldShowDamageNumber(source) {
  return String(source == null ? 'hit' : source) !== 'debug';
}

const OUTER_QUOTES_RE = /^[\s"'“”‘’]+|[\s"'“”‘’]+$/g;

/** L2 — 대사(reply) 양 끝의 따옴표를 한 겹만 남긴다. 데이터가 이미 “…” 를 품고 있어도 ““…”” 가 되지 않는다. */
export function quoteReply(text) {
  const inner = String(text == null ? '' : text).replace(OUTER_QUOTES_RE, '');
  return inner ? '“' + inner + '”' : '';
}

/** L4 — 보스방 체크리스트 광폭화 항목. 보스 격파(h.bossDefeated) 후에는 h.boss 가 null 이 되어도 완료를 유지한다. */
export function enrageChecklistState(bossDefeated, enraged) {
  const done = !!(bossDefeated || enraged);
  return Object.freeze({
    done, mark: done ? '✔' : '◇', label: done ? '광폭화 페이즈 돌파' : '50% 이하 광폭화 대비',
  });
}

/** L5 — 거점(아르덴 성)은 서사 진행도(maxAct)와 무관하게 제1막 허브다. 상단 막 표기를 '제1막 · 거점' 으로 고정한다. */
export function hubTopActLabel(acts) {
  const a = acts && acts[1];
  const title = a && typeof a.title === 'string' ? a.title : '제1막';
  return title.split(' · ')[0] + ' · 거점';
}

export const ACT1_FIX_ACT_IDS = ACT_IDS;
