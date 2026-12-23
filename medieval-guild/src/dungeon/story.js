// story.js — 《다크 솔트》 1~3막 다크 판타지 서사(순수 데이터·함수).
// '잿빛 성소의 봉인 · 검은 소금의 저주/타락' → 지하묘지 봉인 → 심연의 군주 아즈고라스 토벌로 이어지는 3막 아크를 만든다.
// (구 무역 상인 게임 시절의 '아버지의 빚 3,000 은화 · 찢긴 장부' 서사는 v90 에서 다크 판타지 RPG 세계관으로 교체)
// 스토리 이벤트(초상화 + 대사 + 선택지/호감도), 연대기 해금, Gemini 프롬프트용 세계관 컨텍스트를 제공한다.

export const ACTS = Object.freeze({
  1: Object.freeze({ id: 1, title: '제1막 · 잿빛 소금과 피의 채무', sub: 'ACT I — ASHEN SALT, BLOODY DEBT' }),
  2: Object.freeze({ id: 2, title: '제2막 · 지하묘지의 봉인과 추방자들', sub: 'ACT II — THE SEAL AND THE EXILES' }),
  3: Object.freeze({ id: 3, title: '제3막 · 심연의 군주 아즈고라스', sub: 'ACT III — AZGORATH, LORD OF THE ABYSS' }),
});

export const WORLD_CONTEXT = '《다크 솔트》 — 중세 다크 판타지 RPG. 주인공 아셀은 돌아가신 아버지가 남긴 마지막 기록과, 꺼져 가는 잿빛 성소의 봉인을 이어받았다. 대륙의 소금 광산에서 캐낸 ‘검은 소금’이 사람과 짐승을 저주받은 심연의 악마로 타락시키고 있었고, 황실과 은빛 길드는 그 타락을 숨기려 아셀의 아버지를 배신했다. 아르덴 성 지하의 고딕 지하묘지에는 고대의 봉인이 서 있고, 피의 회랑 너머 불타는 심연 제단에는 모든 타락과 저주의 배후인 심연의 군주 아즈고라스가 옥좌를 지키고 있다. 동료: 길드장 아셀, 소문상 리아, 은빛 길드의 전위 탱커 코르반, 그리고 추방 마법사 카엘라·성소 치유사 세라·몰락 기사단 창병 발렌.';

// beats: id → { id, act, title, kicker, lines:[{who, icon, text}], choices?:[{label, affinity?:{id:n}, reply}] }
export const STORY_BEATS = Object.freeze({
  act1_arrival: Object.freeze({
    id: 'act1_arrival', act: 1, title: '잿빛 소금과 피의 채무', kicker: '제1막 · 아르덴 성 거점',
    lines: [
      { who: '아셀', icon: '🛡', text: '아버지가 남긴 마지막 기록은 거기서 끊겨 있었다. 잿빛 성소의 봉인이 흔들리고, 검은 소금의 저주가 깨어난다.' },
      { who: '리아', icon: '🗡', text: '그런데 이상해요. 대륙의 소금이 요즘 검게 변하고 있어요 — 검은 소금을 먹은 광부들이… 사라졌고요.' },
      { who: '코르반', icon: '🔰', text: '은빛 길드가 입을 다물고 있습니다. 이 저주에는 우리가 모르는 내막이 있어.' },
      { who: '아셀', icon: '🛡', text: '아르덴 성 거점을 다시 세우자. 심연의 균열이 열려 있다면 — 그 너머에 아즈고라스와 답이 있어.' },
    ],
  }),
  floor1_enter: Object.freeze({
    id: 'floor1_enter', act: 2, title: '봉인의 첫 번째 문', kicker: '2막 · 고딕 지하묘지',
    lines: [
      { who: '아셀', icon: '🛡', text: '아르덴 성 아래, 잊힌 성자들의 묘역이다. 공기가 무겁다.' },
      { who: '리아', icon: '🗡', text: '저 벽 아치 좀 봐요… 봉인 문양이 긁혀 있어요. 누군가 안에서 열려고 한 흔적이에요.' },
      { who: '코르반', icon: '🔰', text: '스켈레톤 전사들 — 품 안에 검은 소금 결정이 박혀 있어. 무덤이 오염됐어.' },
    ],
  }),
  kaela_join: Object.freeze({
    id: 'kaela_join', act: 2, title: '불꽃의 추방 마법사 · 카엘라', kicker: '스토리 동료 합류',
    lines: [
      { who: '카엘라', icon: '🔥', text: '추방당한 마법사 카엘라다. 이 봉인을 먼저 긁어놓은 게 바로 나야.' },
      { who: '아셀', icon: '🛡', text: '왜 봉인을 깨려 한 거지?' },
      { who: '카엘라', icon: '🔥', text: '봉인 아래에 심연의 군주가 잠들어 있어. 황실과 은빛 길드는 그걸 팔아먹었고, 네 아버지가 그 기록을 남겼지.' },
    ],
    choices: [
      { label: '함께 가자, 카엘라.', affinity: { kaela: 12 }, reply: '“좋아. 불꽃 뒤에 숨지 마라?”' },
      { label: '먼저 진실을 확인하겠다.', affinity: { kaela: 4 }, reply: '“현명하네. 진실은 이 아래 더 깊이 잠겨 있어.”' },
    ],
  }),
  floor2_enter: Object.freeze({
    id: 'floor2_enter', act: 2, title: '피의 회랑', kicker: '2막 · 피의 회랑',
    lines: [
      { who: '코르반', icon: '🔰', text: '은빛 길드의 붉은 배너… 나의 기사단 맹세를 걸었던 자리다. 이제는 배신의 문장이 되어 버렸군.' },
      { who: '리아', icon: '🗡', text: '저 소문들이? 내가 소문상이 된 이유… 도망치듯 숨겨야 했던 과거가 저 안에 있어요.' },
      { who: '아셀', icon: '🛡', text: '지금은, 함께 지나간다.' },
    ],
  }),
  sera_join: Object.freeze({
    id: 'sera_join', act: 2, title: '잿빛 성소의 치유사 · 세라', kicker: '스토리 동료 합류',
    lines: [
      { who: '세라', icon: '✨', text: '…살아 계셨네요. 잿빛 성소가 무너질 때부터 기다렸어요.' },
      { who: '세라', icon: '✨', text: '검은 소금에 감염된 사람들을 치유할 수 있어요. 단, 아즈고라스를 쓰러뜨리지 못하면 모두 잿가루로 돌아갈 뿐이에요.' },
    ],
    choices: [
      { label: '부탁한다, 세라. 우리를 지켜줘.', affinity: { sera: 12 }, reply: '“제 뒤에 계세요. 모두 무사히 돌아갑시다.”' },
      { label: '치료법을 먼저 배울 수 있나?', affinity: { sera: 5 }, reply: '“이 재를 품으면… 조금은 괜찮아지실 거예요.”' },
    ],
  }),
  floor3_enter: Object.freeze({
    id: 'floor3_enter', act: 3, title: '불타는 심연 제단', kicker: '3막 · 아즈고라스의 옥좌',
    lines: [
      { who: '발렌', icon: '🛡', text: '몰락한 기사단의 마지막 창병, 발렌. 이 창은 아즈고라스를 찌르기 위해 남겨두었다.' },
      { who: '카엘라', icon: '🔥', text: '제단 너머… 저 불꽃은 내가 태운 게 아니야. 저건 스스로 살아 있어.' },
      { who: '아셀', icon: '🛡', text: '이 끝에서 — 저주의 내막도, 모든 타락의 시작도 끝난다.' },
    ],
    choices: [
      { label: '발렌, 나와 함께 가자.', affinity: { valen: 12 }, reply: '“기사도는 배신당해도 꺾이지 않는다. 앞을 보라.”' },
      { label: '놈의 약점이 무엇인가?', affinity: { valen: 5 }, reply: '“심장의 불꽃을 부수면 광폭화가 시작된다. 조심하라.”' },
    ],
  }),
  azgorath_encounter: Object.freeze({
    id: 'azgorath_encounter', act: 3, title: '심연의 군주 아즈고라스', kicker: '보스 로어 · 조우',
    lines: [
      { who: '아즈고라스', icon: '👹', text: '……검은 소금의 저주는 내가 시작했고, 네 아비의 기록도 나를 위해 쓰였다.' },
      { who: '아셀', icon: '🛡', text: '아버지의 이름으로 — 이 저주, 이 자리에서 끊어낸다.' },
      { who: '코르반', icon: '🔰', text: '붉은 예고 장판이 깔리면 반드시 피하라! 놈이 광폭화하면 누구도 버텨주지 못해!' },
    ],
  }),
  ending_cleanse: Object.freeze({
    id: 'ending_cleanse', act: 3, title: '길드 재건 · 심연 정화', kicker: '엔딩',
    lines: [
      { who: '리아', icon: '🗡', text: '해냈어요… 검은 소금의 변이가 멈췄어요! 소문이 잦아들고 있어요.' },
      { who: '세라', icon: '✨', text: '잿빛 성소의 종이 다시 울립니다. 사람들이 돌아오고 있어요.' },
      { who: '아셀', icon: '🛡', text: '아버지의 기록 마지막 장을 새로 쓴다 — “잿빛 길드, 다시 서다. 검은 소금의 저주는 끊겼고, 성소의 종이 다시 울린다.”' },
    ],
  }),
});

export const BEAT_IDS = Object.freeze(Object.keys(STORY_BEATS));

export function getBeat(id) { return STORY_BEATS[id] || null; }

/** 연대기 목록 — 해금된 서사(seen)와 보스 로어를 시간순으로 돌려준다. */
export function chronicle(state) {
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : null;
  const seen = (dg && dg.story && Array.isArray(dg.story.seen)) ? dg.story.seen : [];
  const choices = (dg && dg.story && dg.story.choices) || {};
  return BEAT_IDS.filter((id) => seen.includes(id)).map((id) => ({
    ...STORY_BEATS[id], choice: choices[id] != null ? (STORY_BEATS[id].choices || [])[choices[id]] || null : null,
  }));
}

/** 아직 보여주지 않은 스토리 이벤트 목록(큐). */
export function pendingBeats(state) {
  const dg = state && state.rpg && state.rpg.dungeon ? state.rpg.dungeon : null;
  const unseen = (dg && dg.story && Array.isArray(dg.story.unseen)) ? dg.story.unseen : [];
  return unseen.map(getBeat).filter(Boolean);
}

/** 진행도 요약 — 현재 막·해금 수. */
export function storyProgress(state) {
  const c = chronicle(state);
  const acts = new Set(c.map((b) => b.act));
  return { unlocked: c.length, total: BEAT_IDS.length, maxAct: acts.size ? Math.max(...acts) : 0 };
}
