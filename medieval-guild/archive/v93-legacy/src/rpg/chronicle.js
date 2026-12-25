// 《잿빛 길드: 심연의 상인》 — 서사/로어 순수 데이터 모듈 (MUSE)
// 규칙: DOM 접근 없음, 난수 없음(결정론), 상태 저장 없음(입력 -> 반환).
// progress 입력 형태(본체 조립 시 초코가 state에서 매핑):
//   { act, flags:{...}, debt, trust, dread, affinityById:{kaela,sera,valen},
//     bossDefeated:{azgoras:true}, turnsUsed }

export const ACTS = Object.freeze([
  {
    act: 1, id: 'act1_black_salt', title: '1막 — 검은 소금의 저주',
    summary: '살트미어의 소금이 검게 변하고, 소문을 사던 상인들이 하나둘 사라진다. 길드는 빚 3,000은화의 장부를 네 손에 쥐여 준다.',
    beats: [
      { id: 'act1_tavern_met', text: '선술집에서 잿빛 검객 카엘라를 만난다.' },
      { id: 'act1_alchemist_met', text: '연금술사 세라가 검은 소금의 성분을 분석한다.' },
      { id: 'act1_first_dungeon', text: '소금 광산 던전에서 저주의 근원을 목격한다.' },
    ],
    unlock: { requiredFlags: [] },
  },
  {
    act: 2, id: 'act2_debt_secret', title: '2막 — 3,000은화 빚의 비밀',
    summary: '장부의 마지막 장은 비어 있다. 빚의 채권자는 사람이 아니라, 심연과 계약한 옛 길드장이었다는 소문이 돈다.',
    beats: [
      { id: 'act2_chapel_met', text: '폐허 예배당에서 파문당한 성기사 발렌을 만난다.' },
      { id: 'act2_ledger_truth', text: '빚이 은화가 아니라 이름으로 갚는 계약임을 안다.' },
      { id: 'act2_portal_open', text: '거점 마을 아래 심연 포탈이 열린다.' },
    ],
    unlock: { requiredFlags: ['act1_first_dungeon'] },
  },
  {
    act: 3, id: 'act3_azgoras', title: '3막 — 아즈고라스',
    summary: '심연의 상인 아즈고라스가 장부를 들고 나타난다. 갚을 것인가, 거래할 것인가, 빼앗을 것인가.',
    beats: [
      { id: 'act3_descent', text: '파티와 함께 심연 던전을 내려간다.' },
      { id: 'act3_azgoras_met', text: '아즈고라스가 마지막 거래를 제안한다.' },
      { id: 'act3_verdict', text: '장부의 판결문이 쓰인다.' },
    ],
    unlock: { requiredFlags: ['act2_portal_open'] },
  },
]);

export const PERSONAL_STORIES = Object.freeze({
  kaela_ashen_oath: {
    companionId: 'kaela', title: '잿빛 맹세',
    summary: '카엘라의 검은 불탄 마을의 재로 벼려졌다. 복수의 상대는 괴물이 아니라, 마을을 팔아넘긴 옛 동료다.',
    unlockAffinity: 50,
  },
  sera_black_salt: {
    companionId: 'sera', title: '검은 소금의 레시피',
    summary: '세라의 스승은 저주를 치료하려다 소금이 되었다. 레시피의 마지막 재료는 아직 비어 있다.',
    unlockAffinity: 50,
  },
  valen_broken_oath: {
    companionId: 'valen', title: '깨진 맹세',
    summary: '발렌이 파문당한 이유는 명령을 어겨서가 아니라, 명령을 지켜서였다. 그날의 진실이 예배당에 묻혀 있다.',
    unlockAffinity: 50,
  },
});

export const BOSSES = Object.freeze([
  {
    id: 'salt_wraith', name: '소금 망령', act: 1,
    lore: '소금 광산에서 죽은 광부들의 마지막 한숨이 굳은 존재. 빛기둥 전설 장비의 첫 수문장.',
  },
  {
    id: 'ledger_keeper', name: '장부지기', act: 2,
    lore: '옛 길드장의 그림자. 빚진 자의 이름을 읽어 공격한다. 이름을 지우면 약해진다.',
  },
  {
    id: 'azgoras', name: '아즈고라스, 심연의 상인', act: 3,
    lore: '모든 빚의 최종 채권자. 싸움보다 거래를 좋아하지만, 거래가 깨지면 광폭화한다. 3~5인 파티 레이드 보스.',
  },
]);

export const DUNGEONS = Object.freeze([
  { id: 'salt_mine', name: '검은 소금 광산', act: 1, lore: '저주가 시작된 곳. 벽의 소금이 속삭인다.' },
  { id: 'ruined_chapel', name: '폐허 예배당', act: 2, lore: '발렌의 맹세가 깨진 곳. 종은 울리지 않는데 소리가 난다.' },
  { id: 'abyss_depths', name: '심연 하층', act: 3, lore: '아즈고라스의 장고. 전설 빛기둥이 가장 짙게 떨어지는 곳.' },
]);

// 멀티 엔딩: priority 낮을수록 먼저 판정. condition은 progress 순수 판정.
export const ENDINGS = Object.freeze([
  {
    id: 'abyss_merchant', title: '심연의 상인', priority: 1,
    verdict: '너는 빚을 갚지 않았다. 빚의 주인이 되었다. 장부의 마지막 장에, 이제 네 이름이 채권자로 적힌다.',
  },
  {
    id: 'bonded_legend', title: '동료와 함께한 전설', priority: 2,
    verdict: '빚은 사라졌고, 곁에는 세 사람이 남았다. 잿빛 길드의 간판 아래, 오늘도 모닥불이 탄다.',
  },
  {
    id: 'debt_free_merchant', title: '빚 없는 상인', priority: 3,
    verdict: '3,000은화의 장부가 닫혔다. 소문은 여전히 팔리지만, 이제 네 이름은 그 어디에도 빚져 있지 않다.',
  },
  {
    id: 'guild_master', title: '잿빛 길드장', priority: 4,
    verdict: '신뢰가 너를 길드장의 자리에 앉혔다. 장부는 남았지만, 갚는 방식은 이제 네가 정한다.',
  },
  {
    id: 'cursed_ledger', title: '저주받은 장부', priority: 5,
    verdict: '장부는 닫히지 않았다. 검은 소금이 네 그림자부터 갉아먹기 시작한다. 다음 상인이 이 장부를 펼칠 것이다.',
  },
]);

function flagsOf(progress) {
  return (progress && progress.flags) || {};
}

export function getAct(act) {
  return ACTS.find((a) => a.act === act) || null;
}

export function actUnlocked(act, progress = {}) {
  const a = getAct(act);
  if (!a) return false;
  const flags = flagsOf(progress);
  return a.unlock.requiredFlags.every((f) => !!flags[f]);
}

export function personalStoryUnlocked(storyId, progress = {}) {
  const story = PERSONAL_STORIES[storyId];
  if (!story) return false;
  const affinity = (progress.affinityById && progress.affinityById[story.companionId]) || 0;
  return affinity >= story.unlockAffinity;
}

function endingCondition(id, p) {
  const flags = flagsOf(p);
  const debt = Number.isFinite(p.debt) ? p.debt : Infinity;
  const trust = Number.isFinite(p.trust) ? p.trust : 0;
  const dread = Number.isFinite(p.dread) ? p.dread : 0;
  const affinity = p.affinityById || {};
  const bondedCount = ['kaela', 'sera', 'valen'].filter((k) => (affinity[k] || 0) >= 80).length;
  const azgorasDown = !!(p.bossDefeated && p.bossDefeated.azgoras);
  switch (id) {
    case 'abyss_merchant':
      return !!flags.accepted_abyss_deal && dread >= 60;
    case 'bonded_legend':
      return azgorasDown && debt <= 0 && bondedCount >= 2;
    case 'debt_free_merchant':
      return debt <= 0;
    case 'guild_master':
      return trust >= 80 && debt <= 1000;
    case 'cursed_ledger':
      return true; // 기본 판결: 위 조건이 모두 없을 때
    default:
      return false;
  }
}

// 해금 가능한 엔딩 목록(priority 순). cursed_ledger는 항상 포함(기본 판결).
export function availableEndings(progress = {}) {
  return [...ENDINGS]
    .sort((a, b) => a.priority - b.priority)
    .filter((e) => endingCondition(e.id, progress))
    .map((e) => e.id);
}

// 최종 판결: priority 순 첫 번째 해금 엔딩. 항상 하나는 반환한다.
export function resolveEnding(progress = {}) {
  const ids = availableEndings(progress);
  const ending = ENDINGS.find((e) => e.id === ids[0]);
  return { id: ending.id, title: ending.title, verdict: ending.verdict };
}

export function chronicleEntry(id) {
  const act = ACTS.find((a) => a.id === id);
  if (act) return { kind: 'act', ...act };
  if (PERSONAL_STORIES[id]) return { kind: 'personal', id, ...PERSONAL_STORIES[id] };
  const boss = BOSSES.find((b) => b.id === id);
  if (boss) return { kind: 'boss', ...boss };
  const dungeon = DUNGEONS.find((d) => d.id === id);
  if (dungeon) return { kind: 'dungeon', ...dungeon };
  const ending = ENDINGS.find((e) => e.id === id);
  if (ending) return { kind: 'ending', ...ending };
  return null;
}

export function validateChronicleData() {
  const errors = [];
  if (ACTS.length !== 3) errors.push('acts must be 3');
  const ids = new Set();
  const all = [
    ...ACTS.map((a) => a.id),
    ...Object.keys(PERSONAL_STORIES),
    ...BOSSES.map((b) => b.id),
    ...DUNGEONS.map((d) => d.id),
    ...ENDINGS.map((e) => e.id),
  ];
  for (const id of all) {
    if (ids.has(id)) errors.push(`duplicate id: ${id}`);
    ids.add(id);
  }
  for (const a of ACTS) {
    if (!a.beats.length) errors.push(`${a.id} needs beats`);
  }
  const priorities = ENDINGS.map((e) => e.priority);
  if (new Set(priorities).size !== priorities.length) errors.push('ending priorities must be unique');
  if (!BOSSES.some((b) => b.id === 'azgoras')) errors.push('azgoras boss missing');
  return errors;
}
