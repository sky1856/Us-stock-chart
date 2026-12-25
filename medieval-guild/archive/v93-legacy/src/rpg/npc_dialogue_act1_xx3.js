// XX3 — 1막 마을 NPC 5인 장편 한글 대사 & 호감도 분기 팩
// 순수 데이터/리졸버 모듈. DOM·Math.random 없음. 숫자는 테스트 가설이며
// 본편 NPC ID·호감도 저장·실제 대화 UI 연동은 미검증이다.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'module-qa-only',
  mainIntegration: 'unverified',
  saveMigration: 'unverified',
  device: 'unverified',
});

export const AFFINITY_MIN = 0;
export const AFFINITY_MAX = 100;
export const AFFINITY_DELTA_MIN = -5;
export const AFFINITY_DELTA_MAX = 5;

// 호감도 구간: 하한 포함, 상한 포함. 구간은 빈틈없이 0..100을 덮는다.
export const AFFINITY_TIERS = Object.freeze([
  Object.freeze({ id: 'wary', labelKo: '경계', min: 0, max: 19 }),
  Object.freeze({ id: 'neutral', labelKo: '보통', min: 20, max: 49 }),
  Object.freeze({ id: 'friendly', labelKo: '친근', min: 50, max: 79 }),
  Object.freeze({ id: 'trusted', labelKo: '신뢰', min: 80, max: 100 }),
]);
const TIER_IDS = AFFINITY_TIERS.map((t) => t.id);

// 본편 대조 전 제안 ID. 역할과 1:1로 고정한다.
export const NPC_ROLES = Object.freeze({
  choco_goddess: '초코 여신',
  blacksmith: '대장장이',
  innkeeper: '여관주인',
  herbalist: '약초상',
  town_guard: '경비병',
});
export const NPC_IDS = Object.freeze(Object.keys(NPC_ROLES));
export const ZONE_ID = 'arden_town';
export const TOPICS_PER_NPC = 3;
export const CHOICES_PER_TOPIC = 2;

const ID_RE = /^[a-z][a-z0-9_]{2,63}$/;
const FLAG_RE = /^[a-z][a-z0-9_]{2,63}$/;
const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;

function fail(errors, code) { errors.push(code); }

// descriptor만 읽는 깊은 스냅샷: getter 실행 금지, sparse·순환·비평범 객체 거부.
function snapshot(value, errors, path, seen) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) { fail(errors, `${path}:non-finite`); return null; }
    return value;
  }
  if (typeof value !== 'object') { fail(errors, `${path}:bad-type`); return null; }
  if (seen.has(value)) { fail(errors, `${path}:cycle`); return null; }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      const out = [];
      for (let i = 0; i < value.length; i += 1) {
        const d = Object.getOwnPropertyDescriptor(value, String(i));
        if (!d || !('value' in d)) { fail(errors, `${path}[${i}]:sparse-or-accessor`); out.push(null); continue; }
        out.push(snapshot(d.value, errors, `${path}[${i}]`, seen));
      }
      return out;
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) { fail(errors, `${path}:non-plain`); return null; }
    const out = {};
    for (const key of Object.keys(value)) {
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (!d || !('value' in d)) { fail(errors, `${path}.${key}:accessor`); continue; }
      out[key] = snapshot(d.value, errors, `${path}.${key}`, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function exactKeys(obj, keys, errors, path) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { fail(errors, `${path}:not-object`); return false; }
  const got = Object.keys(obj).sort();
  const want = [...keys].sort();
  if (got.length !== want.length || got.some((k, i) => k !== want[i])) {
    fail(errors, `${path}:keys`);
    return false;
  }
  return true;
}

function koreanLine(value, errors, path, minLen) {
  if (typeof value !== 'string' || value.length < minLen || value.length > 240
    || !HANGUL_RE.test(value) || LATIN_RE.test(value)) {
    fail(errors, `${path}:korean-line`);
    return false;
  }
  return true;
}

function topic(id, labelKo, minAffinity, choices) {
  return { id, labelKo, minAffinity, choices };
}
function choice(id, labelKo, affinityDelta, responseKo, unlockFlag = null) {
  return { id, labelKo, affinityDelta, responseKo, unlockFlag };
}

export const NPC_DIALOGUE_XX3 = Object.freeze({
  version: 1,
  act: 1,
  zoneId: ZONE_ID,
  npcs: [
    {
      id: 'choco_goddess', nameKo: '초코 여신', roleKo: '초코 여신',
      greetings: {
        wary: '아직은 낯선 발걸음이구나. 소금의 가호는 쉽게 내리는 것이 아니니, 먼저 마을 사람들의 이야기를 들어 보렴.',
        neutral: '어서 오렴, 여행자여. 아르덴의 바람이 오늘은 조금 부드럽구나. 네 검에 묻은 먼지가 그동안의 길을 말해 주는구나.',
        friendly: '또 왔구나. 네가 마을을 지킬 때마다 제단의 불꽃이 한결 밝아진단다. 오늘은 어떤 고민을 안고 왔니?',
        trusted: '내 가장 믿음직한 아이야. 피의 군주의 그림자가 짙어질수록 네 빛도 강해지는구나. 언제든 내 곁에서 쉬어 가렴.',
      },
      topics: [
        topic('goddess_blessing', '소금의 가호에 대해 묻는다', 0, [
          choice('ask_humbly', '겸손히 가호의 뜻을 여쭙는다', 3, '소금은 썩지 않게 지키고, 길은 잃지 않게 이어 준단다. 가호란 힘이 아니라 끝까지 버티는 마음에 깃드는 것이란다.', 'learned_salt_blessing'),
          choice('demand_power', '강한 힘을 당장 달라고 조른다', -3, '힘만 탐하는 손에는 가호가 머물지 않는단다. 먼저 누구를 지키고 싶은지 스스로에게 물어 보렴.'),
        ]),
        topic('goddess_blood_lord', '피의 군주에 대해 묻는다', 30, [
          choice('ask_weakness', '피의 군주의 약점을 여쭙는다', 2, '그는 두려움을 먹고 자란단다. 동료의 이름을 부르며 싸우는 자 앞에서는 그 위엄이 흔들리지. 혼자 짊어지지 말렴.', 'learned_blood_lord_hint'),
          choice('boast_victory', '혼자서도 이길 수 있다고 큰소리친다', -2, '용기와 만용은 한 끗 차이란다. 네 목숨은 마을의 희망이기도 하니, 부디 가볍게 걸지 말아 다오.'),
        ]),
        topic('goddess_offering', '제단에 소금을 바친다', 60, [
          choice('offer_salt', '정성껏 소금을 바치고 기도한다', 5, '고맙구나. 이 소금은 네가 지켜 낸 마을의 땀과 같단다. 내 가호가 네 방패 위에 오래 머물기를 바란다.', 'offered_salt_at_altar'),
          choice('offer_showy', '보란 듯이 요란하게 바친다', -1, '마음보다 소리가 크구나. 그래도 찾아와 준 정성은 받겠다만, 다음에는 조용히 기도해 보렴.'),
        ]),
      ],
    },
    {
      id: 'blacksmith', nameKo: '대장장이', roleKo: '대장장이',
      greetings: {
        wary: '무기 손질이면 돈부터 내쇼. 요즘 낯선 놈들이 외상으로 떼먹는 일이 잦아서 말이오.',
        neutral: '왔소? 모루가 뜨거울 때 왔으니 운이 좋소. 검날 상태부터 봐 드리리다.',
        friendly: '자네 왔군! 자네 검은 볼 때마다 손맛이 살아난다니까. 오늘은 뭘 벼려 줄까?',
        trusted: '내 제자나 다름없는 친구 왔구먼. 자네 장비라면 밤을 새워서라도 최고로 만들어 주지.',
      },
      topics: [
        topic('smith_repair', '무기 수리를 맡긴다', 0, [
          choice('pay_fair', '제값을 치르고 꼼꼼히 맡긴다', 3, '역시 자네는 말이 통해. 날을 세우고 손잡이 가죽까지 새로 감아 주지. 이틀은 거뜬할 거요.', 'smith_regular'),
          choice('haggle_hard', '값을 절반으로 깎아 달라고 우긴다', -3, '쇠값이 얼만데 절반이오? 장인 손값을 그렇게 후려치면 다음엔 문전박대요.'),
        ]),
        topic('smith_materials', '좋은 재료 구하는 법을 묻는다', 30, [
          choice('ask_ore', '어디서 좋은 광석이 나는지 묻는다', 2, '피의 황야 바위틈에 붉은 광맥이 있소. 다만 그 근처 몹들이 사나우니 혼자 가지 마쇼.', 'learned_red_ore_spot'),
          choice('mock_craft', '망치질이 뭐 그리 어렵냐고 비웃는다', -4, '뭐요? 그럼 자네가 한번 쳐 보쇼. 쇠는 거짓말을 안 하니 금방 알 게요.'),
        ]),
        topic('smith_masterwork', '명검 제작을 의뢰한다', 60, [
          choice('commission', '재료를 모아 명검을 의뢰한다', 5, '좋소, 내 평생의 솜씨를 걸지. 자네 손에 맞는 무게로, 자네 검술에 맞는 균형으로 벼려 주겠소.', 'commissioned_masterwork'),
          choice('rush_order', '내일까지 무조건 만들라고 재촉한다', -2, '급하게 벼린 검은 전장에서 부러지는 법이오. 목숨 걸 물건이면 시간을 주쇼.'),
        ]),
      ],
    },
    {
      id: 'innkeeper', nameKo: '여관주인', roleKo: '여관주인',
      greetings: {
        wary: '방은 있지만 선불이에요. 소란 피우면 바로 내보낼 거니 조용히 쉬다 가세요.',
        neutral: '어서 오세요. 따뜻한 수프가 막 끓었어요. 먼 길 오셨으니 일단 앉으세요.',
        friendly: '왔어요? 자네 자리 비워 뒀지. 오늘은 수프에 고기를 듬뿍 넣었으니 기대해요.',
        trusted: '우리 단골손님 오셨네! 자네 방은 언제나 제일 따뜻한 쪽으로 준비해 둘게요.',
      },
      topics: [
        topic('inn_rumors', '마을 소문을 묻는다', 0, [
          choice('listen_rumors', '차 한 잔 사며 소문을 듣는다', 3, '숲 쪽에서 밤마다 울음소리가 들린대요. 그리고 경비병이 요즘 순찰을 두 배로 늘렸다는군요.', 'heard_inn_rumors'),
          choice('spread_rumor', '확인도 안 된 소문을 퍼뜨린다', -3, '그런 말 함부로 하면 마을이 불안해져요. 소문은 듣는 데서 그쳐야지요.'),
        ]),
        topic('inn_meal', '특별 요리를 주문한다', 30, [
          choice('order_special', '주인장 추천 요리를 주문한다', 2, '탁월한 선택이에요. 소금에 절인 고기와 허브 수프, 먹고 나면 힘이 날 거예요.', 'tasted_special_meal'),
          choice('complain_food', '음식이 형편없다고 투덜댄다', -3, '입맛에 안 맞을 순 있어도 그렇게 말하면 섭섭하지요. 다음엔 다른 걸 드릴게요.'),
        ]),
        topic('inn_story', '여관의 오래된 이야기를 듣는다', 60, [
          choice('hear_story', '벽난로 곁에서 옛이야기를 듣는다', 5, '이 여관은 할머니 적부터 여행자를 재웠어요. 벽에 새긴 이름들은 다 살아 돌아온 사람들이랍니다.', 'heard_inn_history'),
          choice('interrupt_story', '이야기 중간에 지루하다고 끊는다', -2, '아, 그래요. 이야기는 듣고 싶은 사람에게만 하는 법이지요. 쉬세요.'),
        ]),
      ],
    },
    {
      id: 'herbalist', nameKo: '약초상', roleKo: '약초상',
      greetings: {
        wary: '약초는 함부로 만지지 마세요. 독초와 약초는 잎 모양이 비슷해서 위험하답니다.',
        neutral: '어서 오세요. 상처에 바를 연고와 열 내리는 차가 준비돼 있어요.',
        friendly: '왔군요. 지난번 연고는 효과가 있었나요? 새 약초가 들어왔으니 구경하세요.',
        trusted: '당신이라면 귀한 약초도 믿고 맡길 수 있어요. 숲에서 본 것들을 들려주세요.',
      },
      topics: [
        topic('herb_remedy', '상처 치료법을 묻는다', 0, [
          choice('ask_remedy', '상처에 좋은 약초를 묻는다', 3, '피를 멈추는 잎과 열을 내리는 뿌리가 따로 있어요. 순서가 중요하니 잘 기억하세요.', 'learned_wound_remedy'),
          choice('grab_herbs', '말없이 약초를 한 움큼 집는다', -4, '그건 독성이 있는 잎이에요! 손을 씻고, 다음부터는 꼭 물어보고 만지세요.'),
        ]),
        topic('herb_forest', '저주받은 숲의 약초를 묻는다', 30, [
          choice('ask_forest_herb', '숲 깊은 곳 약초를 묻는다', 2, '늪 안개 속에만 피는 꽃이 있어요. 안개가 짙은 새벽에만 보이니 길을 잃지 않게 조심하세요.', 'learned_swamp_flower'),
          choice('dismiss_herbs', '약초보다 칼이 낫다고 무시한다', -2, '칼로 막지 못하는 병도 많답니다. 언젠가 제 말이 떠오를 거예요.'),
        ]),
        topic('herb_elixir', '귀한 비약 제작을 부탁한다', 60, [
          choice('request_elixir', '재료를 건네며 비약을 부탁한다', 5, '이 재료면 제대로 된 비약을 만들 수 있어요. 사흘 뒤에 오세요, 정성껏 달여 둘게요.', 'requested_elixir'),
          choice('demand_elixir', '지금 당장 내놓으라고 다그친다', -3, '비약은 시간이 만드는 거예요. 재촉한다고 약효가 생기진 않는답니다.'),
        ]),
      ],
    },
    {
      id: 'town_guard', nameKo: '경비병', roleKo: '경비병',
      greetings: {
        wary: '정지. 마을에 무슨 볼일이오? 요즘 수상한 자들이 많아 확인이 필요하오.',
        neutral: '수고 많소. 마을 안은 안전하니 무기는 거두고 편히 다니시오.',
        friendly: '자네 왔군. 자네 덕에 순찰이 한결 수월해졌소. 오늘도 무사히 다녀왔소?',
        trusted: '전우여, 왔구먼. 자네가 성문을 지킨 그날 이후 병사들 사기가 하늘을 찌르오.',
      },
      topics: [
        topic('guard_patrol', '순찰 상황을 묻는다', 0, [
          choice('ask_patrol', '마을 주변 위험을 묻는다', 3, '숲 쪽 길목에 몹 무리가 늘었소. 밤에는 그쪽으로 가지 않는 게 좋겠소.', 'learned_patrol_warning'),
          choice('mock_guard', '경비병은 편하겠다며 비꼰다', -4, '편하다니요. 밤새 성벽에 서 있어 보면 그런 말 못 할 거요.'),
        ]),
        topic('guard_training', '함께 훈련하자고 제안한다', 30, [
          choice('train_together', '병사들과 함께 훈련한다', 4, '좋소! 자네 검술을 보니 병사들이 배울 게 많겠소. 내일 새벽 연병장에서 봅시다.', 'trained_with_guards'),
          choice('show_off', '실력 자랑만 하고 떠난다', -2, '자랑은 됐소. 실력은 전장에서 보이는 법이니까요.'),
        ]),
        topic('guard_oath', '마을을 지키겠다고 맹세한다', 60, [
          choice('swear_oath', '성문 앞에서 수호를 맹세한다', 5, '그 맹세, 병사 전원이 들었소. 아르덴은 자네를 마을의 방패로 기억할 거요.', 'sworn_town_oath'),
          choice('break_promise', '약속한 순찰을 말없이 빠진다', -5, '약속을 어기는 자를 믿고 등을 맡길 순 없소. 실망이 크오.'),
        ]),
      ],
    },
  ],
});

export function tierForAffinity(affinity) {
  if (!Number.isInteger(affinity) || affinity < AFFINITY_MIN || affinity > AFFINITY_MAX) return null;
  return AFFINITY_TIERS.find((t) => affinity >= t.min && affinity <= t.max) || null;
}

export function validateCatalog(catalog = NPC_DIALOGUE_XX3) {
  const errors = [];
  const snap = snapshot(catalog, errors, 'catalog', new Set());
  if (errors.length) return { ok: false, errors };
  if (!exactKeys(snap, ['version', 'act', 'zoneId', 'npcs'], errors, 'catalog')) return { ok: false, errors };
  if (snap.version !== 1) fail(errors, 'catalog:version');
  if (snap.act !== 1) fail(errors, 'catalog:act');
  if (snap.zoneId !== ZONE_ID) fail(errors, 'catalog:zoneId');
  if (!Array.isArray(snap.npcs) || snap.npcs.length !== NPC_IDS.length) {
    fail(errors, 'catalog:npcs-count');
    return { ok: false, errors };
  }
  const seenNpc = new Set();
  snap.npcs.forEach((npc, ni) => {
    const path = `npcs[${ni}]`;
    if (!exactKeys(npc, ['id', 'nameKo', 'roleKo', 'greetings', 'topics'], errors, path)) return;
    if (!Object.prototype.hasOwnProperty.call(NPC_ROLES, npc.id)) { fail(errors, `${path}:unregistered-id`); return; }
    if (seenNpc.has(npc.id)) fail(errors, `${path}:duplicate-id`);
    seenNpc.add(npc.id);
    if (npc.roleKo !== NPC_ROLES[npc.id]) fail(errors, `${path}:role-mismatch`);
    koreanLine(npc.nameKo, errors, `${path}.nameKo`, 2);
    if (exactKeys(npc.greetings, TIER_IDS, errors, `${path}.greetings`)) {
      for (const tierId of TIER_IDS) koreanLine(npc.greetings[tierId], errors, `${path}.greetings.${tierId}`, 30);
    }
    if (!Array.isArray(npc.topics) || npc.topics.length !== TOPICS_PER_NPC) {
      fail(errors, `${path}:topics-count`);
      return;
    }
    const seenTopic = new Set();
    const seenChoice = new Set();
    let prevMin = -1;
    npc.topics.forEach((tp, ti) => {
      const tpPath = `${path}.topics[${ti}]`;
      if (!exactKeys(tp, ['id', 'labelKo', 'minAffinity', 'choices'], errors, tpPath)) return;
      if (typeof tp.id !== 'string' || !ID_RE.test(tp.id)) fail(errors, `${tpPath}:id`);
      if (seenTopic.has(tp.id)) fail(errors, `${tpPath}:duplicate-id`);
      seenTopic.add(tp.id);
      koreanLine(tp.labelKo, errors, `${tpPath}.labelKo`, 4);
      if (!Number.isInteger(tp.minAffinity) || tp.minAffinity < 0 || tp.minAffinity > AFFINITY_MAX) {
        fail(errors, `${tpPath}:minAffinity`);
      } else {
        if (tp.minAffinity < prevMin) fail(errors, `${tpPath}:minAffinity-order`);
        prevMin = tp.minAffinity;
      }
      if (!Array.isArray(tp.choices) || tp.choices.length !== CHOICES_PER_TOPIC) {
        fail(errors, `${tpPath}:choices-count`);
        return;
      }
      let hasPositive = false;
      let hasNegative = false;
      tp.choices.forEach((ch, ci) => {
        const chPath = `${tpPath}.choices[${ci}]`;
        if (!exactKeys(ch, ['id', 'labelKo', 'affinityDelta', 'responseKo', 'unlockFlag'], errors, chPath)) return;
        if (typeof ch.id !== 'string' || !ID_RE.test(ch.id)) fail(errors, `${chPath}:id`);
        if (seenChoice.has(ch.id)) fail(errors, `${chPath}:duplicate-id`);
        seenChoice.add(ch.id);
        koreanLine(ch.labelKo, errors, `${chPath}.labelKo`, 4);
        koreanLine(ch.responseKo, errors, `${chPath}.responseKo`, 20);
        if (!Number.isInteger(ch.affinityDelta)
          || ch.affinityDelta < AFFINITY_DELTA_MIN || ch.affinityDelta > AFFINITY_DELTA_MAX
          || ch.affinityDelta === 0) {
          fail(errors, `${chPath}:affinityDelta`);
        } else if (ch.affinityDelta > 0) hasPositive = true;
        else hasNegative = true;
        if (ch.unlockFlag !== null
          && (typeof ch.unlockFlag !== 'string' || !FLAG_RE.test(ch.unlockFlag))) {
          fail(errors, `${chPath}:unlockFlag`);
        }
      });
      if (!hasPositive || !hasNegative) fail(errors, `${tpPath}:choice-polarity`);
    });
  });
  for (const id of NPC_IDS) if (!seenNpc.has(id)) fail(errors, `catalog:missing-${id}`);
  return { ok: errors.length === 0, errors };
}

export function listNpcs() {
  return NPC_DIALOGUE_XX3.npcs.map((n) => ({ id: n.id, nameKo: n.nameKo, roleKo: n.roleKo }));
}

export function getNpc(npcId) {
  if (typeof npcId !== 'string' || !Object.prototype.hasOwnProperty.call(NPC_ROLES, npcId)) return null;
  return NPC_DIALOGUE_XX3.npcs.find((n) => n.id === npcId) || null;
}

// 순수 계획 함수. 입력 오염 시 fail-closed(ok:false). 호감도 변경은
// 영수증(receiptId)과 함께 원자 저장해야 하며, 이미 수령한 영수증은
// 재접속·재시도에서도 다시 적용되지 않는다.
export function planDialogue(input) {
  const errors = [];
  const snap = snapshot(input, errors, 'input', new Set());
  if (errors.length) return { ok: false, errors };
  if (!exactKeys(snap, ['npcId', 'affinity', 'flags', 'topicId', 'choiceId', 'receiptId', 'claimedReceiptIds'], errors, 'input')) {
    return { ok: false, errors };
  }
  const npc = getNpc(snap.npcId);
  if (!npc) return { ok: false, errors: ['input:unregistered-npc'] };
  const tier = tierForAffinity(snap.affinity);
  if (!tier) return { ok: false, errors: ['input:affinity'] };
  if (!Array.isArray(snap.flags) || snap.flags.length > 64
    || snap.flags.some((f) => typeof f !== 'string' || !FLAG_RE.test(f))
    || new Set(snap.flags).size !== snap.flags.length) {
    return { ok: false, errors: ['input:flags'] };
  }
  if (!Array.isArray(snap.claimedReceiptIds) || snap.claimedReceiptIds.length > 256
    || snap.claimedReceiptIds.some((r) => typeof r !== 'string' || !ID_RE.test(r))
    || new Set(snap.claimedReceiptIds).size !== snap.claimedReceiptIds.length) {
    return { ok: false, errors: ['input:claimedReceiptIds'] };
  }
  const base = {
    ok: true,
    npcId: npc.id,
    nameKo: npc.nameKo,
    tierId: tier.id,
    tierLabelKo: tier.labelKo,
    greetingKo: npc.greetings[tier.id],
    availableTopics: npc.topics
      .filter((t) => snap.affinity >= t.minAffinity)
      .map((t) => ({ id: t.id, labelKo: t.labelKo, minAffinity: t.minAffinity })),
    lockedTopics: npc.topics
      .filter((t) => snap.affinity < t.minAffinity)
      .map((t) => ({ id: t.id, labelKo: t.labelKo, minAffinity: t.minAffinity })),
  };
  if (snap.topicId === null) {
    if (snap.choiceId !== null || snap.receiptId !== null) return { ok: false, errors: ['input:choice-without-topic'] };
    return { ...base, topic: null, choice: null, affinityPlan: null };
  }
  const tp = npc.topics.find((t) => t.id === snap.topicId);
  if (!tp) return { ok: false, errors: ['input:unregistered-topic'] };
  if (snap.affinity < tp.minAffinity) {
    return { ...base, ok: false, errors: ['input:topic-locked'], topic: { id: tp.id, labelKo: tp.labelKo, minAffinity: tp.minAffinity }, choice: null, affinityPlan: null };
  }
  const topicOut = {
    id: tp.id, labelKo: tp.labelKo, minAffinity: tp.minAffinity,
    choices: tp.choices.map((c) => ({ id: c.id, labelKo: c.labelKo })),
  };
  if (snap.choiceId === null) {
    if (snap.receiptId !== null) return { ok: false, errors: ['input:receipt-without-choice'] };
    return { ...base, topic: topicOut, choice: null, affinityPlan: null };
  }
  const ch = tp.choices.find((c) => c.id === snap.choiceId);
  if (!ch) return { ok: false, errors: ['input:unregistered-choice'] };
  if (typeof snap.receiptId !== 'string' || !ID_RE.test(snap.receiptId)) {
    return { ok: false, errors: ['input:receiptId'] };
  }
  const duplicate = snap.claimedReceiptIds.includes(snap.receiptId);
  const delta = duplicate ? 0 : ch.affinityDelta;
  const nextAffinity = Math.min(AFFINITY_MAX, Math.max(AFFINITY_MIN, snap.affinity + delta));
  const flagsToSet = !duplicate && ch.unlockFlag && !snap.flags.includes(ch.unlockFlag)
    ? [ch.unlockFlag] : [];
  return {
    ...base,
    topic: topicOut,
    choice: { id: ch.id, labelKo: ch.labelKo, responseKo: ch.responseKo },
    affinityPlan: {
      delta,
      appliedDelta: nextAffinity - snap.affinity,
      nextAffinity,
      nextTierId: tierForAffinity(nextAffinity).id,
      duplicate,
      receiptId: snap.receiptId,
      idempotencyKey: `xx3:${npc.id}:${tp.id}:${ch.id}:${snap.receiptId}`,
      flagsToSet,
      atomicSaveWith: ['affinity', 'claimedReceiptIds', 'flags'],
    },
  };
}
