// dark_salt_light_ai_v1.js
//
// Dark Salt lightweight character AI — transplantable pure-logic module.
// NOT an LLM, no network, no DOM, zero imports (host injects ctx/deps).
//
// Design: utility AI + behaviour-tree/state-machine hybrid, deterministic
// (seeded hash jitter, Math.random is never used), tick-budget capped for
// web / iPhone. The module only DECIDES and returns intents; the host
// executes movement/combat. Character state stays host-owned; per-
// character AI state (profile, think stagger) is isolated inside.
//
// Transplant lifecycle (DarkChoco block spec):
//   const ai = createLightAiModule({ seed, difficulty, tickBudget, maxActors });
//   ai.init(ctx);            // ctx = { hostId, emitIntent? } injected
//   ai.attach(id, profile);  // per character, personality/tactic weights
//   ai.update(dt, state);    // -> { ok, intents:[...] } host executes
//   ai.swapProfile(id, p);   // hot-swap, validated before replacing
//   ai.detach(id);
//   ai.dispose();            // idempotent
//
// All inputs are hostile: snapshotted through own-property descriptors
// (getters never invoked), exact fields only, bounded finite numbers,
// duplicate IDs rejected, Proxy/revoked-proxy fail closed, and every
// rejection leaves module state unchanged. verified/applied stay false:
// nothing here proves main-game wiring or real-device FPS.

export const BLOCK_META = Object.freeze({
  blockId: 'dark-salt-light-ai-v1',
  version: '1.2.0',
  kind: 'lifecycle',
  deps: Object.freeze([]),
  isLlm: false,
  verified: false,
  applied: false,
  mergeAllowed: false,
  baseMain: '8bdcc7b7',
  note: 'Pure decision module returning intents. Host wiring, balance and real-device FPS are unverified.',
});

export const DIFFICULTY = Object.freeze(['easy', 'normal', 'hard', 'nightmare']);
export const PROFILE_KIND = Object.freeze(['monster', 'companion']);
export const ROLE = Object.freeze(['melee', 'ranger', 'mage', 'support', 'brute', 'skirmisher']);
export const TACTIC = Object.freeze(['balanced', 'focus', 'heal', 'protect', 'retreat']);
export const SKILL_KIND = Object.freeze(['damage', 'heal', 'shield']);
export const ACTION = Object.freeze(['idle', 'chase', 'attack', 'skill', 'heal', 'protect', 'retreat', 'hold', 'dead']);
export const TRAIT = Object.freeze(['none', 'shadow_guard', 'kill_stealer', 'heal_obsessed', 'berserk', 'radius_guard', 'assassin', 'coward', 'greedy', 'duelist',
  'vengeful', 'opportunist', 'executioner', 'bully', 'sniper', 'brawler', 'tactician', 'bodyguard', 'medic', 'shieldbearer',
  'looter', 'gambler', 'stoic', 'hothead', 'cautious', 'reckless', 'loyalist', 'mercenary_pragmatist', 'zealot', 'sadist',
  'protector_of_weak', 'giant_slayer', 'pack_hunter', 'lone_wolf', 'ambusher', 'skirmish_kiter', 'anchor', 'avenger_ward',
  'treasure_hunter', 'bloodthirsty', 'disciplined', 'wild_card', 'sentinel', 'raider', 'duelist_weak', 'oathkeeper']);

// Canonical classes (main-game canon): warrior/ranger/mage/rogue.
// 'archer' is an engine/pack alias for ranger and is normalized at the
// host boundary; paladin is a future class and is rejected for now.
export const CLASS_ID = Object.freeze(['warrior', 'ranger', 'mage', 'rogue']);
export const CLASS_ALIAS = Object.freeze({ archer: 'ranger' });
export const CLASS_KO = Object.freeze({ warrior: '전사', ranger: '궁수', mage: '마법사', rogue: '도적' });
export function normalizeClassId(v) {
  if (typeof v !== 'string') return null;
  if (CLASS_ID.includes(v)) return v;
  return CLASS_ALIAS[v] || null;
}
const CLASS_ROLES = Object.freeze({
  warrior: Object.freeze(['melee', 'brute']),
  ranger: Object.freeze(['ranger']),
  mage: Object.freeze(['mage', 'support']),
  rogue: Object.freeze(['skirmisher']),
});
const CLASS_DEFAULT_ROLE = Object.freeze({ warrior: 'melee', ranger: 'ranger', mage: 'mage', rogue: 'skirmisher' });
// Traits a class may carry: personality never overrides class identity.
export const CLASS_TRAIT_POOL = Object.freeze({
  warrior: Object.freeze(['shadow_guard','berserk','radius_guard','duelist','vengeful','brawler','bodyguard','shieldbearer','stoic','hothead','reckless','loyalist','zealot','protector_of_weak','giant_slayer','anchor','avenger_ward','bloodthirsty','disciplined','oathkeeper','coward','bully','executioner','pack_hunter']),
  ranger: Object.freeze(['kill_stealer','sniper','cautious','skirmish_kiter','sentinel','treasure_hunter','opportunist','loyalist','disciplined','pack_hunter','lone_wolf','ambusher','coward','greedy','mercenary_pragmatist','duelist_weak']),
  mage: Object.freeze(['heal_obsessed','tactician','medic','gambler','cautious','loyalist','disciplined','mercenary_pragmatist','coward','greedy','zealot','opportunist','executioner','sadist']),
  rogue: Object.freeze(['assassin','greedy','opportunist','looter','raider','ambusher','lone_wolf','pack_hunter','sadist','bully','bloodthirsty','wild_card','treasure_hunter','mercenary_pragmatist','duelist_weak','vengeful','executioner','coward']),
});
// Hire-card data contract (설명창): DATA ONLY, no UI code here. Per the
// UI quality gates, any hire-window UI needs a mockup confirmed by the
// user before implementation; this spec is what that mockup must show:
// personality name + one short line + class + 2-3 combat tags, nothing
// more (no text wall; detail belongs to the selected card's one line).
export const HIRE_CARD_SPEC = Object.freeze({
  fields: Object.freeze(['nameKo', 'oneLine', 'classId', 'classKo', 'tags', 'detail']),
  nameKoMaxChars: 16, oneLineMaxChars: 32, tagsMin: 2, tagsMax: 3,
  detailFields: Object.freeze(['behavior', 'strength', 'weakness', 'synergy']),
  detailMaxChars: 56, detailVisibility: 'selected-only',
  uiImplementation: 'mockup-confirm-first',
  note: 'Data contract only. Hire-window UI must pass mockup confirmation before any UI code.',
});
const TRAIT_KO = Object.freeze({
  none:'무난한', shadow_guard:'그림자 방패', kill_stealer:'킬 스틸러', heal_obsessed:'힐 집착', berserk:'광전사',
  radius_guard:'반경 수호자', assassin:'암살자', coward:'겁쟁이', greedy:'탐욕가', duelist:'결투가', vengeful:'복수귀',
  opportunist:'기회주의자', executioner:'처형인', bully:'약자 사냥꾼', sniper:'저격수', brawler:'난투꾼',
  tactician:'전술가', bodyguard:'호위무사', medic:'전장 의무병', shieldbearer:'방패병', looter:'전리품 수집가',
  gambler:'도박꾼', stoic:'금욕 수행자', hothead:'다혈질', cautious:'신중파', reckless:'무모한 돌격병',
  loyalist:'충성파', mercenary_pragmatist:'실리 용병', zealot:'광신도', sadist:'가학자',
  protector_of_weak:'약자 수호자', giant_slayer:'거인 학살자', pack_hunter:'무리 사냥꾼', lone_wolf:'고독한 늑대',
  ambusher:'매복자', skirmish_kiter:'카이팅 달인', anchor:'닻', avenger_ward:'주인공 복수자',
  treasure_hunter:'보물 사냥꾼', bloodthirsty:'피에 굶주린 자', disciplined:'규율 병사', wild_card:'와일드카드',
  sentinel:'파수꾼', raider:'약탈자', duelist_weak:'약자 결투가', oathkeeper:'맹세 지킴이',
});
const TRAIT_TAGS = Object.freeze({
  shadow_guard:['보호','대신맞기'], kill_stealer:['마무리','거리유지'], heal_obsessed:['힐우선','MP절약'],
  berserk:['폭주','후퇴없음'], radius_guard:['반경수호','호위'], assassin:['최약체','잠복'], coward:['도망','복귀'],
  greedy:['전리품우선'], duelist:['1대1','최강자'], vengeful:['복수','집중'], opportunist:['빈틈','마무리'],
  executioner:['처형','스킬'], bully:['약자사냥'], sniper:['저격','거리유지'], brawler:['몸싸움','근접'],
  tactician:['위협제거','전술'], bodyguard:['호위','보호'], medic:['치료우선'], shieldbearer:['방패','보호'],
  looter:['전리품우선'], gambler:['올인','스킬'], stoic:['자리지킴','버티기'], hothead:['돌진','근접'],
  cautious:['거리유지','신중'], reckless:['돌격','후퇴없음'], loyalist:['집중공격','충성'],
  mercenary_pragmatist:['실리','이길싸움만'], zealot:['순교돌진'], sadist:['약자괴롭힘'],
  protector_of_weak:['약자보호'], giant_slayer:['거인전담'], pack_hunter:['집중공격','무리'],
  lone_wolf:['고립사냥'], ambusher:['매복','잠복'], skirmish_kiter:['카이팅','거리유지'], anchor:['자리지킴'],
  avenger_ward:['주인공복수','보호'], treasure_hunter:['전리품우선'], bloodthirsty:['돌진','마무리'],
  disciplined:['지정목표','규율'], wild_card:['예측불가'], sentinel:['반경감시'], raider:['약탈','전리품'],
  duelist_weak:['이길결투만'], oathkeeper:['맹세','보호'], none:['무난'],
});

// Detailed personality explanation: shown ONLY when the card is
// selected/expanded (text-wall gate). Default hire screen stays short.
const TRAIT_DETAIL = Object.freeze({
  none:['시키는 대로 무난하게 싸운다','어디에 넣어도 무난하다','특별히 잘하는 게 없다','아무 조합에나'],
  shadow_guard:['주인공 옆에 붙어 대신 맞는다','주인공이 잘 안 죽는다','혼자서는 화력이 약하다','몸 약한 주인공과'],
  kill_stealer:['다 죽어가는 적만 골라 마무리한다','마무리가 확실하다','멀쩡한 적은 잘 안 친다','화력 강한 아군과'],
  heal_obsessed:['아군 피가 조금만 빠져도 힐부터 한다','파티가 오래 버틴다','공격은 거의 안 한다','탱커와 함께'],
  berserk:['피가 빠질수록 더 세게 달려든다','후반 화력이 무섭다','치료 없으면 빨리 눕는다','힐러와 함께'],
  radius_guard:['지정한 아군 반경을 절대 안 떠난다','호위 대상이 안전하다','멀리 있는 적은 무시한다','궁수·마법사와'],
  assassin:['약한 적 등 뒤만 노리고 기다린다','한 놈은 확실히 지운다','뭉친 적 앞에선 구경만 한다','미끼 역할 아군과'],
  coward:['위험하면 도망갔다가 안전하면 돌아온다','잘 안 죽는다','중요할 때 자리에 없을 수 있다','든든한 전위와'],
  greedy:['전리품이 보이면 싸움을 멈추고 줍는다','돈은 확실히 번다','전투 중에 딴짓을 한다','전위를 맡아줄 아군과'],
  duelist:['가장 강한 적과 1대1만 한다','보스전에서 든든하다','약한 적은 쳐다도 안 본다','잡몹 처리 아군과'],
  vengeful:['자기를 때린 놈부터 끝까지 쫓는다','맞은 만큼 갚아준다','엉뚱한 놈에게 끌려갈 수 있다','힐러와 함께'],
  opportunist:['빈틈이 보일 때만 달려든다','위험한 짓을 안 한다','기회가 없으면 구경만 한다','적을 약하게 만드는 아군과'],
  executioner:['약해진 적을 스킬로 처형한다','마무리가 빠르다','멀쩡한 적에겐 약하다','광역 화력 아군과'],
  bully:['약한 놈만 괴롭히고 강한 놈은 피한다','잡몹 정리가 빠르다','강한 적 앞에선 도망친다','보스 전담 아군과'],
  sniper:['가장 먼 적부터 쏘고 붙으면 빠진다','안전하게 화력을 낸다','가까이 붙으면 약하다','전위를 막아줄 아군과'],
  brawler:['가장 가까운 놈과 몸싸움을 한다','전선이 쉽게 안 밀린다','둘러싸이면 위험하다','힐러와 함께'],
  tactician:['가장 위험한 적부터 제거한다','전투가 깔끔하게 풀린다','화력 자체는 평범하다','아무 조합에나'],
  bodyguard:['주인공 곁에서 떨어지지 않는다','주인공이 안전하다','멀리 있는 적은 못 돕는다','몸 약한 주인공과'],
  medic:['싸움보다 치료를 먼저 한다','파티가 오래 버틴다','공격 기여가 거의 없다','탱커와 함께'],
  shieldbearer:['위협받는 아군에게 방패부터 댄다','아군이 잘 안 죽는다','공격은 약하다','화력 강한 아군과'],
  looter:['전리품이 보이면 전투를 중단한다','수입이 쏠쏠하다','싸움 중에 사라진다','전위를 맡아줄 아군과'],
  gambler:['강한 적에게 스킬을 전부 건다','한 방이 터지면 시원하다','빗나가면 할 게 없다','마무리 아군과'],
  stoic:['맞아도 자리를 지키며 버틴다','전선이 안 무너진다','움직임이 느리다','힐러와 함께'],
  hothead:['가까운 적에게 무조건 돌진한다','시작부터 화력이 세다','혼자 깊이 들어간다','힐러와 함께'],
  cautious:['거리를 유지하며 약해진 적만 친다','잘 안 죽는다','전투가 길어진다','전위 아군과'],
  reckless:['피와 상관없이 돌격한다','초반 화력이 무섭다','빨리 눕기 쉽다','힐러와 함께'],
  loyalist:['주인공이 노리는 적만 함께 친다','집중 화력이 강하다','주인공이 없으면 헤맨다','주인공과 함께'],
  mercenary_pragmatist:['이길 싸움만 골라 붙는다','위험한 짓을 안 한다','불리하면 구경만 한다','강한 아군과'],
  zealot:['가장 강한 적에게 순교하듯 달려든다','보스에게 겁이 없다','빨리 눕기 쉽다','힐러와 함께'],
  sadist:['약한 적을 천천히 괴롭힌다','잡몹이 확실히 준다','강한 적은 피한다','보스 전담 아군과'],
  protector_of_weak:['가장 약한 아군 곁을 지킨다','약한 아군이 산다','공격은 평범하다','마법사·궁수와'],
  giant_slayer:['덩치 큰 적만 골라 친다','보스전에서 강하다','작은 적은 무시한다','잡몹 처리 아군과'],
  pack_hunter:['아군과 같은 적을 집중 공격한다','한 놈씩 확실히 지운다','혼자서는 평범하다','무리와 함께'],
  lone_wolf:['무리에서 떨어진 적만 사냥한다','고립된 적을 잘 지운다','뭉친 적에겐 약하다','미끼 역할 아군과'],
  ambusher:['적이 가까이 올 때까지 잠복한다','첫 한 방이 세다','기다리는 동안은 쉰다','적을 끌어오는 아군과'],
  skirmish_kiter:['붙으면 빠지고 멀면 친다','잘 안 맞는다','화력은 평범하다','전위 아군과'],
  anchor:['한자리를 지키며 오는 적만 친다','자리를 절대 안 뺏긴다','쫓아가지 않는다','원거리 아군과'],
  avenger_ward:['주인공을 위협하는 적부터 제거한다','주인공이 안전하다','다른 아군은 덜 챙긴다','주인공과 함께'],
  treasure_hunter:['전리품이 킬보다 우선이다','돈은 확실히 번다','전투 중에 딴짓을 한다','전위를 맡아줄 아군과'],
  bloodthirsty:['피 냄새 나는 약한 적에게 돌진한다','마무리가 빠르다','깊이 들어가기 쉽다','힐러와 함께'],
  disciplined:['지정 목표만 정확히 수행한다','시키는 대로 한다','융통성이 없다','지휘하는 주인공과'],
  wild_card:['가장 먼 적에게 예측 불가로 돌진한다','가끔 대박이 터진다','어디로 튈지 모른다','수습해줄 아군과'],
  sentinel:['아군 반경 안 침입자만 응징한다','후방이 안전하다','멀리 있는 적은 무시한다','궁수·마법사와'],
  raider:['전리품과 약한 적을 번갈아 노린다','돈과 킬을 둘 다 챙긴다','집중력이 흩어진다','전위 아군과'],
  duelist_weak:['이길 수 있는 상대와만 결투한다','안 지는 싸움만 한다','강한 적은 피한다','보스 전담 아군과'],
  oathkeeper:['주인공 보호 맹세를 최우선으로 지킨다','주인공이 잘 안 죽는다','다른 일은 뒷전이다','몸 약한 주인공과'],
});
function detailFor(trait) {
  const d = TRAIT_DETAIL[trait] || TRAIT_DETAIL.none;
  return Object.freeze({ behavior: d[0], strength: d[1], weakness: d[2], synergy: d[3] });
}

export function hireCardFor(profile, nameKo, oneLine) {
  const p = validProfile(profile);
  if (!p || !p.classId) return fail('INVALID_PROFILE');
  const name = typeof nameKo === 'string' && nameKo.length > 0 && nameKo.length <= HIRE_CARD_SPEC.nameKoMaxChars
    ? nameKo : TRAIT_KO[p.trait];
  const line = typeof oneLine === 'string' && oneLine.length > 0 && oneLine.length <= HIRE_CARD_SPEC.oneLineMaxChars
    ? oneLine : (CLASS_KO[p.classId] + ' · ' + TRAIT_KO[p.trait]);
  const tags = [...(TRAIT_TAGS[p.trait] || ['무난'])];
  if (tags.length < 2) tags.push(CLASS_KO[p.classId]);
  return freeze({ ok: true, hireCard: freeze({
    nameKo: name, oneLine: line, classId: p.classId, classKo: CLASS_KO[p.classId],
    tags: freeze(tags.slice(0, 3)), detail: detailFor(p.trait),
  }), verified: false, applied: false });
}

// Extreme personality presets: each trait visibly changes intent choice
// (proven in QA), not just weight nudges.
const preset = (kind, role, tactic, trait, aggression, retreatHpRatio, weights) =>
  Object.freeze({ kind, role, tactic, trait, aggression, retreatHpRatio, weights: Object.freeze(weights) });
export const PROFILE_PRESETS = Object.freeze({
  shield_shadow: preset('companion', 'melee', 'protect', 'shadow_guard', 0.5, 0.1, { threat: 3, lowHp: 0, proximity: 1, heal: 0, protect: 10, focus: 10 }),
  archer_kill_stealer: preset('companion', 'ranger', 'focus', 'kill_stealer', 0.9, 0.35, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  mage_heal_obsessed: preset('companion', 'mage', 'heal', 'heal_obsessed', 0.2, 0.4, { threat: 0, lowHp: 1, proximity: 0, heal: 10, protect: 1, focus: 0 }),
  berserker: preset('companion', 'brute', 'balanced', 'berserk', 1, 0, { threat: 1, lowHp: 3, proximity: 3, heal: 0, protect: 0, focus: 0 }),
  radius_guardian: preset('companion', 'melee', 'protect', 'radius_guard', 0.4, 0.15, { threat: 2, lowHp: 0, proximity: 5, heal: 0, protect: 5, focus: 5 }),
  assassin: preset('companion', 'skirmisher', 'focus', 'assassin', 0.8, 0.3, { threat: 0, lowHp: 10, proximity: 0, heal: 0, protect: 0, focus: 0 }),
  coward_recruit: preset('companion', 'melee', 'balanced', 'coward', 0.1, 0.55, { threat: 0, lowHp: 1, proximity: 5, heal: 1, protect: 0, focus: 0 }),
  greedy_mercenary: preset('companion', 'skirmisher', 'balanced', 'greedy', 0.6, 0.3, { threat: 1, lowHp: 2, proximity: 1, heal: 0, protect: 0, focus: 0 }),
  honor_duelist: preset('companion', 'melee', 'focus', 'duelist', 0.85, 0.05, { threat: 5, lowHp: 0, proximity: 0, heal: 0, protect: 0, focus: 10 }),
});

// Mercenary roster: 36 unique personalities (name + one-line character +
// hard-branch trait). Mercenaries are numerous, so variety scales with
// headcount: roster presets plus the axis-combination generator below.
const rosterEntry = (id, nameKo, oneLine, role, tactic, trait, aggression, retreatHpRatio, weights) =>
  Object.freeze({ id, nameKo, oneLine, profile: preset('companion', role, tactic, trait, aggression, retreatHpRatio, weights) });
const RW = (threat, lowHp, proximity, heal, protect, focus) => ({ threat, lowHp, proximity, heal, protect, focus });
export const MERCENARY_ROSTER = Object.freeze([
  rosterEntry('shield_shadow','그림자 방패','주인공 그림자처럼 붙어 다닌다','melee','protect','shadow_guard',0.5,0.1,RW(3,0,1,0,10,10)),
  rosterEntry('archer_kill_stealer','킬 스틸러 궁수','마지막 한 대는 내 거','ranger','focus','kill_stealer',0.9,0.35,RW(0,10,0,0,0,0)),
  rosterEntry('mage_heal_obsessed','힐 집착 마법사','피 한 방울도 못 본다','mage','heal','heal_obsessed',0.2,0.4,RW(0,1,0,10,1,0)),
  rosterEntry('berserker','광전사','피 빠질수록 신난다','brute','balanced','berserk',1,0,RW(1,3,3,0,0,0)),
  rosterEntry('radius_guardian','반경 수호자','내 반경에선 못 지나간다','melee','protect','radius_guard',0.4,0.15,RW(2,0,5,0,5,5)),
  rosterEntry('assassin','암살자','약한 놈 등 뒤만 노린다','skirmisher','focus','assassin',0.8,0.3,RW(0,10,0,0,0,0)),
  rosterEntry('coward_recruit','겁쟁이 신병','일단 도망, 그다음 생각','melee','balanced','coward',0.1,0.55,RW(0,1,5,1,0,0)),
  rosterEntry('greedy_mercenary','탐욕 용병','싸움보다 줍는 게 빠르다','skirmisher','balanced','greedy',0.6,0.3,RW(1,2,1,0,0,0)),
  rosterEntry('honor_duelist','명예 기사','약한 놈은 상대 안 한다','melee','focus','duelist',0.85,0.05,RW(5,0,0,0,0,10)),
  rosterEntry('vengeful','복수귀','때린 놈은 꼭 갚는다','melee','focus','vengeful',0.9,0.1,RW(10,0,1,0,0,5)),
  rosterEntry('opportunist','기회주의자','빈틈 보일 때만 달려든다','skirmisher','focus','opportunist',0.7,0.35,RW(0,8,2,0,0,0)),
  rosterEntry('executioner','처형인','약해지면 바로 끝낸다','brute','focus','executioner',0.8,0.2,RW(0,10,0,0,0,0)),
  rosterEntry('bully','약자 사냥꾼','강한 놈 앞에선 조용하다','brute','balanced','bully',0.6,0.4,RW(0,10,1,0,0,0)),
  rosterEntry('sniper','저격수','멀리서 한 발, 붙으면 도망','ranger','focus','sniper',0.7,0.4,RW(2,2,0,0,0,5)),
  rosterEntry('brawler','난투꾼','일단 붙고 본다','brute','balanced','brawler',0.95,0.05,RW(1,0,10,0,0,0)),
  rosterEntry('tactician','전술가','위험한 놈부터 지운다','mage','focus','tactician',0.5,0.3,RW(10,2,0,2,2,5)),
  rosterEntry('bodyguard','호위무사','주인공 옆이 내 자리','melee','protect','bodyguard',0.5,0.15,RW(3,0,3,0,8,8)),
  rosterEntry('medic','전장 의무병','싸움보다 붕대가 먼저','support','heal','medic',0.15,0.45,RW(0,0,0,10,3,0)),
  rosterEntry('shieldbearer','방패병','방패부터 들이민다','melee','protect','shieldbearer',0.4,0.2,RW(2,0,1,0,10,3)),
  rosterEntry('looter','전리품 수집가','반짝이면 전투 중단','skirmisher','balanced','looter',0.5,0.35,RW(0,2,1,0,0,0)),
  rosterEntry('gambler','도박꾼','한 방에 다 건다','mage','balanced','gambler',0.9,0.25,RW(5,0,0,0,0,5)),
  rosterEntry('stoic','금욕 수행자','맞아도 그 자리','melee','protect','stoic',0.3,0.02,RW(2,0,5,2,5,0)),
  rosterEntry('hothead','다혈질','보이면 이미 달리고 있다','brute','balanced','hothead',1,0.1,RW(0,0,10,0,0,0)),
  rosterEntry('cautious','신중파','거리 두고 약해질 때만','ranger','balanced','cautious',0.35,0.45,RW(1,6,0,2,0,0)),
  rosterEntry('reckless','무모한 돌격병','피가 뭐예요? 돌격','brute','balanced','reckless',1,0,RW(1,1,8,0,0,0)),
  rosterEntry('loyalist','충성파','주인공이 치는 놈만 친다','melee','focus','loyalist',0.7,0.15,RW(1,1,1,0,3,10)),
  rosterEntry('pragmatist','실리 용병','이길 싸움만 골라 붙는다','skirmisher','balanced','mercenary_pragmatist',0.55,0.4,RW(0,7,2,0,0,0)),
  rosterEntry('zealot','광신도','가장 강한 놈에게 달려든다','melee','focus','zealot',1,0,RW(8,0,2,0,0,5)),
  rosterEntry('sadist','가학자','약한 놈을 천천히 괴롭힌다','skirmisher','focus','sadist',0.75,0.25,RW(0,10,3,0,0,0)),
  rosterEntry('weak_protector','약자 수호자','가장 약한 아군 옆에 선다','melee','protect','protector_of_weak',0.5,0.15,RW(3,0,2,3,10,3)),
  rosterEntry('giant_slayer','거인 학살자','큰 놈만 골라 팬다','melee','focus','giant_slayer',0.85,0.1,RW(6,0,0,0,0,8)),
  rosterEntry('pack_hunter','무리 사냥꾼','다 같이 한 놈만 팬다','skirmisher','focus','pack_hunter',0.7,0.25,RW(2,3,2,0,0,10)),
  rosterEntry('lone_wolf','고독한 늑대','혼자 떨어진 놈만 사냥한다','skirmisher','focus','lone_wolf',0.8,0.3,RW(0,4,0,0,0,0)),
  rosterEntry('ambusher','매복자','가까이 올 때까지 숨죽인다','skirmisher','balanced','ambusher',0.65,0.3,RW(0,5,5,0,0,0)),
  rosterEntry('kiter','카이팅 달인','붙으면 빠지고 멀면 쏜다','ranger','balanced','skirmish_kiter',0.65,0.4,RW(1,4,0,0,0,0)),
  rosterEntry('anchor','닻','여기서 한 발짝도 안 움직인다','melee','protect','anchor',0.35,0.05,RW(2,0,8,0,6,0)),
  rosterEntry('ward_avenger','주인공 복수자','주인공 건드린 놈부터','melee','protect','avenger_ward',0.85,0.1,RW(5,0,1,0,8,8)),
  rosterEntry('treasure_hunter','보물 사냥꾼','보물 보이면 눈이 뒤집힌다','ranger','balanced','treasure_hunter',0.55,0.35,RW(0,3,1,0,0,0)),
  rosterEntry('bloodthirsty','피에 굶주린 자','피 냄새 맡으면 돌진한다','brute','balanced','bloodthirsty',0.95,0.05,RW(0,10,5,0,0,0)),
  rosterEntry('disciplined','규율 병사','시킨 놈만 정확히 팬다','melee','focus','disciplined',0.6,0.2,RW(2,2,2,1,2,10)),
  rosterEntry('wild_card','와일드카드','어디로 튈지 본인도 모른다','skirmisher','balanced','wild_card',0.9,0.2,RW(0,0,0,0,0,0)),
  rosterEntry('sentinel','파수꾼','반경 안에 들어오면 응징한다','ranger','protect','sentinel',0.5,0.2,RW(4,0,2,0,8,5)),
  rosterEntry('raider','약탈자','줍고, 치고, 또 줍는다','skirmisher','balanced','raider',0.7,0.3,RW(0,6,2,0,0,0)),
  rosterEntry('weak_duelist','약자 결투가','이길 상대랑만 결투한다','melee','focus','duelist_weak',0.6,0.35,RW(0,8,0,0,0,5)),
  rosterEntry('oathkeeper','맹세 지킴이','맹세는 목숨보다 무겁다','melee','protect','oathkeeper',0.55,0.05,RW(3,0,2,2,10,10)),
]);

// Class rosters: 12 personalities per canonical class. Every entry
// carries its hire card (name/one-line/class/tags) for the hire window.
const classEntry = (classId, id, nameKo, oneLine, tactic, trait, aggression, retreatHpRatio, weights, role) => {
  const profile = Object.freeze({ kind: 'companion', classId, role: role || CLASS_DEFAULT_ROLE[classId],
    tactic, trait, aggression, retreatHpRatio, weights: Object.freeze(weights) });
  const tags = [...(TRAIT_TAGS[trait] || ['무난'])];
  if (tags.length < 2) tags.push(CLASS_KO[classId]);
  return Object.freeze({ id, classId, nameKo, oneLine, profile,
    hireCard: Object.freeze({ nameKo, oneLine, classId, classKo: CLASS_KO[classId], tags: Object.freeze(tags.slice(0, 3)), detail: detailFor(trait) }) });
};
export const CLASS_ROSTER = Object.freeze({
  warrior: Object.freeze([
    classEntry('warrior','w_shadow','그림자 방패','주인공 그림자처럼 붙어 다닌다','protect','shadow_guard',0.5,0.1,RW(3,0,1,0,10,10)),
    classEntry('warrior','w_berserk','광전사','피 빠질수록 신난다','balanced','berserk',1,0,RW(1,3,3,0,0,0),'brute'),
    classEntry('warrior','w_duelist','명예 기사','약한 놈은 상대 안 한다','focus','duelist',0.85,0.05,RW(5,0,0,0,0,10)),
    classEntry('warrior','w_vengeful','복수귀','때린 놈은 꼭 갚는다','focus','vengeful',0.9,0.1,RW(10,0,1,0,0,5)),
    classEntry('warrior','w_brawler','난투꾼','일단 붙고 본다','balanced','brawler',0.95,0.05,RW(1,0,10,0,0,0),'brute'),
    classEntry('warrior','w_bodyguard','호위무사','주인공 옆이 내 자리','protect','bodyguard',0.5,0.15,RW(3,0,3,0,8,8)),
    classEntry('warrior','w_shield','방패병','방패부터 들이민다','protect','shieldbearer',0.4,0.2,RW(2,0,1,0,10,3)),
    classEntry('warrior','w_stoic','금욕 수행자','맞아도 그 자리','protect','stoic',0.3,0.02,RW(2,0,5,2,5,0)),
    classEntry('warrior','w_hothead','다혈질','보이면 이미 달리고 있다','balanced','hothead',1,0.1,RW(0,0,10,0,0,0),'brute'),
    classEntry('warrior','w_loyal','충성파','주인공이 치는 놈만 친다','focus','loyalist',0.7,0.15,RW(1,1,1,0,3,10)),
    classEntry('warrior','w_giant','거인 학살자','큰 놈만 골라 팬다','focus','giant_slayer',0.85,0.1,RW(6,0,0,0,0,8)),
    classEntry('warrior','w_oath','맹세 지킴이','맹세는 목숨보다 무겁다','protect','oathkeeper',0.55,0.05,RW(3,0,2,2,10,10)),
  ]),
  ranger: Object.freeze([
    classEntry('ranger','r_killsteal','킬 스틸러','마지막 한 대는 내 거','focus','kill_stealer',0.9,0.35,RW(0,10,0,0,0,0)),
    classEntry('ranger','r_sniper','저격수','멀리서 한 발, 붙으면 도망','focus','sniper',0.7,0.4,RW(2,2,0,0,0,5)),
    classEntry('ranger','r_cautious','신중파','거리 두고 약해질 때만','balanced','cautious',0.35,0.45,RW(1,6,0,2,0,0)),
    classEntry('ranger','r_kiter','카이팅 달인','붙으면 빠지고 멀면 쏜다','balanced','skirmish_kiter',0.65,0.4,RW(1,4,0,0,0,0)),
    classEntry('ranger','r_sentinel','파수꾼','반경 안에 들어오면 응징한다','protect','sentinel',0.5,0.2,RW(4,0,2,0,8,5)),
    classEntry('ranger','r_treasure','보물 사냥꾼','보물 보이면 눈이 뒤집힌다','balanced','treasure_hunter',0.55,0.35,RW(0,3,1,0,0,0)),
    classEntry('ranger','r_opportunist','기회주의자','빈틈 보일 때만 달려든다','focus','opportunist',0.7,0.35,RW(0,8,2,0,0,0)),
    classEntry('ranger','r_lone','고독한 늑대','혼자 떨어진 놈만 사냥한다','focus','lone_wolf',0.8,0.3,RW(0,4,0,0,0,0)),
    classEntry('ranger','r_ambusher','매복자','가까이 올 때까지 숨죽인다','balanced','ambusher',0.65,0.3,RW(0,5,5,0,0,0)),
    classEntry('ranger','r_disciplined','규율 사수','시킨 놈만 정확히 쏜다','focus','disciplined',0.6,0.2,RW(2,2,2,1,2,10)),
    classEntry('ranger','r_pack','무리 사냥꾼','다 같이 한 놈만 쏜다','focus','pack_hunter',0.7,0.25,RW(2,3,2,0,0,10)),
    classEntry('ranger','r_coward','겁쟁이 사수','일단 도망, 그다음 생각','balanced','coward',0.1,0.55,RW(0,1,5,1,0,0)),
  ]),
  mage: Object.freeze([
    classEntry('mage','m_heal','힐 집착 마법사','피 한 방울도 못 본다','heal','heal_obsessed',0.2,0.4,RW(0,1,0,10,1,0)),
    classEntry('mage','m_tactician','전술가','위험한 놈부터 지운다','focus','tactician',0.5,0.3,RW(10,2,0,2,2,5)),
    classEntry('mage','m_medic','전장 의무병','싸움보다 붕대가 먼저','heal','medic',0.15,0.45,RW(0,0,0,10,3,0),'support'),
    classEntry('mage','m_gambler','도박꾼','한 방에 다 건다','balanced','gambler',0.9,0.25,RW(5,0,0,0,0,5)),
    classEntry('mage','m_cautious','신중 마법사','거리 두고 약해질 때만','balanced','cautious',0.35,0.45,RW(1,6,0,2,0,0)),
    classEntry('mage','m_loyal','충성 마법사','주인공이 치는 놈만 친다','focus','loyalist',0.7,0.15,RW(1,1,1,0,3,10)),
    classEntry('mage','m_disciplined','규율 마법사','시킨 놈만 정확히 지진다','focus','disciplined',0.6,0.2,RW(2,2,2,1,2,10)),
    classEntry('mage','m_pragmatist','실리 마법사','이길 싸움만 골라 붙는다','balanced','mercenary_pragmatist',0.55,0.4,RW(0,7,2,0,0,0)),
    classEntry('mage','m_zealot','광신도','가장 강한 놈에게 달려든다','focus','zealot',1,0,RW(8,0,2,0,0,5)),
    classEntry('mage','m_executioner','처형 마법사','약해지면 바로 끝낸다','focus','executioner',0.8,0.2,RW(0,10,0,0,0,0)),
    classEntry('mage','m_sadist','가학자','약한 놈을 천천히 괴롭힌다','focus','sadist',0.75,0.25,RW(0,10,3,0,0,0)),
    classEntry('mage','m_greedy','탐욕 마법사','싸움보다 줍는 게 빠르다','balanced','greedy',0.6,0.3,RW(1,2,1,0,0,0)),
  ]),
  rogue: Object.freeze([
    classEntry('rogue','g_assassin','암살자','약한 놈 등 뒤만 노린다','focus','assassin',0.8,0.3,RW(0,10,0,0,0,0)),
    classEntry('rogue','g_greedy','탐욕 도적','싸움보다 줍는 게 빠르다','balanced','greedy',0.6,0.3,RW(1,2,1,0,0,0)),
    classEntry('rogue','g_opportunist','기회주의자','빈틈 보일 때만 달려든다','focus','opportunist',0.7,0.35,RW(0,8,2,0,0,0)),
    classEntry('rogue','g_looter','전리품 수집가','반짝이면 전투 중단','balanced','looter',0.5,0.35,RW(0,2,1,0,0,0)),
    classEntry('rogue','g_raider','약탈자','줍고, 치고, 또 줍는다','balanced','raider',0.7,0.3,RW(0,6,2,0,0,0)),
    classEntry('rogue','g_ambusher','매복자','가까이 올 때까지 숨죽인다','balanced','ambusher',0.65,0.3,RW(0,5,5,0,0,0)),
    classEntry('rogue','g_lone','고독한 늑대','혼자 떨어진 놈만 사냥한다','focus','lone_wolf',0.8,0.3,RW(0,4,0,0,0,0)),
    classEntry('rogue','g_pack','무리 사냥꾼','다 같이 한 놈만 팬다','focus','pack_hunter',0.7,0.25,RW(2,3,2,0,0,10)),
    classEntry('rogue','g_sadist','가학자','약한 놈을 천천히 괴롭힌다','focus','sadist',0.75,0.25,RW(0,10,3,0,0,0)),
    classEntry('rogue','g_bully','약자 사냥꾼','강한 놈 앞에선 조용하다','balanced','bully',0.6,0.4,RW(0,10,1,0,0,0)),
    classEntry('rogue','g_blood','피에 굶주린 자','피 냄새 맡으면 돌진한다','balanced','bloodthirsty',0.95,0.05,RW(0,10,5,0,0,0)),
    classEntry('rogue','g_wild','와일드카드','어디로 튈지 본인도 모른다','balanced','wild_card',0.9,0.2,RW(0,0,0,0,0,0)),
  ]),
});

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const MAX_ID = 64;
const MAX_ENTITIES = 32;
const MAX_SKILLS = 16;
const MAX_COORD = 100000;
const MAX_HP = 1000000000;
const OPS_PER_ENTITY = 4;
const OPS_PER_SKILL = 2;
const OPS_BASE = 8;

const DIFFICULTY_PROFILE = Object.freeze({
  easy: Object.freeze({ aggressionBonus: -0.15, skillThreshold: 0.75, reactionTicks: 18, retreatBonus: 0.1, damageScale: 0.8 }),
  normal: Object.freeze({ aggressionBonus: 0, skillThreshold: 0.55, reactionTicks: 12, retreatBonus: 0, damageScale: 1 }),
  hard: Object.freeze({ aggressionBonus: 0.12, skillThreshold: 0.4, reactionTicks: 8, retreatBonus: -0.05, damageScale: 1.15 }),
  nightmare: Object.freeze({ aggressionBonus: 0.25, skillThreshold: 0.28, reactionTicks: 5, retreatBonus: -0.1, damageScale: 1.35 }),
});

export function difficultyProfile(level) {
  if (typeof level !== 'string' || !DIFFICULTY.includes(level)) return fail('INVALID_DIFFICULTY');
  return freeze({ ok: true, level, ...DIFFICULTY_PROFILE[level], verified: false, applied: false });
}

// ---------- hostile-input snapshot helpers ----------

function fail(reason) {
  return freeze({ ok: false, reason, verified: false, applied: false });
}
function freeze(o) {
  if (o && typeof o === 'object') {
    for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v);
    Object.freeze(o);
  }
  return o;
}
function isPlainObject(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  try {
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  } catch { return false; }
}
// Snapshot exact fields through descriptors; null on any anomaly.
function snap(obj, fields) {
  try {
    if (!isPlainObject(obj)) return null;
    const keys = Reflect.ownKeys(obj);
    if (keys.length !== fields.length) return null;
    const out = {};
    for (const f of fields) {
      const d = Object.getOwnPropertyDescriptor(obj, f);
      if (!d || !('value' in d) || !d.enumerable) return null;
      out[f] = d.value;
    }
    return out;
  } catch { return null; }
}
function snapArray(arr, max) {
  try {
    if (!Array.isArray(arr) || arr.length > max) return null;
    const out = [];
    for (let i = 0; i < arr.length; i++) {
      const d = Object.getOwnPropertyDescriptor(arr, String(i));
      if (!d || !('value' in d)) return null; // holes / accessors rejected
      out.push(d.value);
    }
    return out;
  } catch { return null; }
}
const isId = (v) => typeof v === 'string' && v.length <= MAX_ID && ID_RE.test(v);
const isNum = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
const isInt = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Deterministic hash jitter in [0,1): seed+tick+ids, no Math.random.
function jitter(seed, tick, a, b) {
  let h = (seed ^ Math.imul(tick + 1, 2654435761)) >>> 0;
  const s = a + '|' + b;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
export function createSeededRng(seed) {
  if (!isInt(seed, 0, 4294967295)) return fail('INVALID_SEED');
  let s = seed >>> 0;
  return freeze({
    ok: true,
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  });
}

// ---------- schema validators ----------

const PROFILE_FIELDS = ['kind', 'role', 'tactic', 'trait', 'aggression', 'retreatHpRatio', 'weights'];
const PROFILE_FIELDS_CLASS = ['kind', 'classId', 'role', 'tactic', 'trait', 'aggression', 'retreatHpRatio', 'weights'];
const WEIGHT_FIELDS = ['threat', 'lowHp', 'proximity', 'heal', 'protect', 'focus'];
function validProfile(p) {
  // Legacy profiles (no classId) stay valid; classed profiles must be
  // class/role/trait consistent. 'archer' normalizes to 'ranger'.
  let s = snap(p, PROFILE_FIELDS_CLASS);
  let classId = null;
  if (s) {
    classId = normalizeClassId(s.classId);
    if (!classId) return null;
    if (!CLASS_ROLES[classId].includes(s.role)) return null;
    if (!CLASS_TRAIT_POOL[classId].includes(s.trait) && s.trait !== 'none') return null;
  } else {
    s = snap(p, PROFILE_FIELDS);
    if (!s) return null;
  }
  if (!PROFILE_KIND.includes(s.kind) || !ROLE.includes(s.role) || !TACTIC.includes(s.tactic) || !TRAIT.includes(s.trait)) return null;
  if (!isNum(s.aggression, 0, 1) || !isNum(s.retreatHpRatio, 0, 0.95)) return null;
  const w = snap(s.weights, WEIGHT_FIELDS);
  if (!w) return null;
  for (const f of WEIGHT_FIELDS) if (!isNum(w[f], 0, 10)) return null;
  const { classId: _raw, ...rest } = s;
  return classId ? { ...rest, classId, weights: w } : { ...rest, weights: w };
}
// Axis-combination generator: courage/greed/loyalty/cruelty/caution/honor
// each 0..3 => 4096 combinations. Deterministic permutation (coprime
// step) yields count-many unique profiles for any headcount, no repeats.
export const PERSONALITY_AXES = Object.freeze(['courage', 'greed', 'loyalty', 'cruelty', 'caution', 'honor']);
const AXIS_TRAITS = Object.freeze({
  courage: ['hothead', 'brawler', 'berserk', 'reckless', 'giant_slayer', 'zealot'],
  greed: ['opportunist', 'gambler', 'greedy', 'raider', 'looter', 'treasure_hunter'],
  loyalty: ['loyalist', 'pack_hunter', 'bodyguard', 'avenger_ward', 'shadow_guard', 'oathkeeper'],
  cruelty: ['duelist_weak', 'vengeful', 'bully', 'bloodthirsty', 'sadist', 'executioner'],
  caution: ['mercenary_pragmatist', 'ambusher', 'cautious', 'sniper', 'coward', 'skirmish_kiter'],
  honor: ['disciplined', 'sentinel', 'stoic', 'anchor', 'radius_guard', 'duelist'],
});
export function generateMercenaryProfiles(input) {
  return generateProfiles(input, null);
}
export function generateClassMercenaryProfiles(input) {
  const s = snap(input, ['seed', 'count', 'classId']);
  if (!s) return fail('INVALID_INPUT');
  const classId = normalizeClassId(s.classId);
  if (!classId) return fail('INVALID_CLASS');
  return generateProfiles({ seed: s.seed, count: s.count }, classId);
}
function generateProfiles(input, fixedClass) {
  const s = snap(input, ['seed', 'count']);
  if (!s || !isInt(s.seed, 0, 4294967295) || !isInt(s.count, 1, 512)) return fail('INVALID_INPUT');
  const total = 4096; // 4^6 axis combinations
  const step = 1021; // coprime with 4096: full-cycle permutation
  const start = (s.seed % total + total) % total;
  const seen = new Set();
  const profiles = [];
  for (let i = 0; i < s.count; i++) {
    const combo = (start + i * step) % total;
    if (seen.has(combo)) return fail('DUPLICATE_COMBINATION');
    seen.add(combo);
    const axes = {};
    let rest = combo;
    for (const axis of PERSONALITY_AXES) { axes[axis] = rest % 4; rest = Math.floor(rest / 4); }
    // Dominant axis (ties broken by axis order) picks the hard-branch trait;
    // strength 1..3 picks which variant. All-zero combo is the pragmatist.
    let dominant = null;
    for (const axis of PERSONALITY_AXES) {
      if (axes[axis] > 0 && (!dominant || axes[axis] > axes[dominant])) dominant = axis;
    }
    const classId = fixedClass || CLASS_ID[combo % CLASS_ID.length];
    let trait = dominant ? AXIS_TRAITS[dominant][((axes[dominant] - 1) * 2 + ((combo >> 3) % 2)) % 6] : 'mercenary_pragmatist';
    const pool = CLASS_TRAIT_POOL[classId];
    if (!pool.includes(trait)) trait = pool[(combo >> 2) % pool.length];
    const role = CLASS_DEFAULT_ROLE[classId];
    const profile = {
      kind: 'companion', classId, role,
      tactic: axes.loyalty >= 2 ? 'protect' : axes.cruelty >= 2 ? 'focus' : 'balanced',
      trait,
      aggression: round(Math.min(1, Math.max(0, 0.3 + axes.courage * 0.2 + axes.cruelty * 0.08 - axes.caution * 0.15))),
      retreatHpRatio: round(Math.min(0.9, Math.max(0, 0.15 + axes.caution * 0.13 - axes.courage * 0.06 - axes.honor * 0.03))),
      weights: {
        threat: axes.honor * 2 + axes.loyalty,
        lowHp: Math.min(10, axes.cruelty * 3 + axes.greed),
        proximity: axes.courage * 2,
        heal: axes.loyalty >= 2 ? 4 : 0,
        protect: axes.loyalty * 3,
        focus: Math.min(10, axes.honor * 2 + axes.loyalty * 2),
      },
    };
    if (!validProfile(profile)) return fail('GENERATED_INVALID');
    const card = hireCardFor(profile);
    if (!card.ok) return fail('GENERATED_INVALID');
    profiles.push(freeze({ id: 'merc_' + combo, combo, classId, axes: freeze({ ...axes }),
      profile: freeze(profile), hireCard: card.hireCard }));
  }
  return freeze({ ok: true, count: profiles.length, profiles: freeze(profiles), verified: false, applied: false });
}

const ENTITY_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'threat'];
function validEntity(e) {
  const s = snap(e, ENTITY_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!isNum(s.threat, 0, 1000000)) return null;
  return s;
}
const SKILL_FIELDS = ['id', 'kind', 'range', 'power', 'ready'];
function validSkill(k) {
  const s = snap(k, SKILL_FIELDS);
  if (!s || !isId(s.id) || !SKILL_KIND.includes(s.kind)) return null;
  if (!isNum(s.range, 0, 1000) || !isNum(s.power, 0, 1000000) || typeof s.ready !== 'boolean') return null;
  return s;
}
function validEntityList(list) {
  const arr = snapArray(list, MAX_ENTITIES);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const e of arr) {
    const v = validEntity(e);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
function validSkillList(list) {
  const arr = snapArray(list, MAX_SKILLS);
  if (!arr) return null;
  const seen = new Set(); const out = [];
  for (const k of arr) {
    const v = validSkill(k);
    if (!v || seen.has(v.id)) return null;
    seen.add(v.id); out.push(v);
  }
  return out;
}
const CHAR_FIELDS = ['id', 'hp', 'maxHp', 'x', 'y', 'hostiles', 'allies', 'skills', 'focusTargetId', 'loot'];
function validCharacter(c) {
  const s = snap(c, CHAR_FIELDS);
  if (!s || !isId(s.id)) return null;
  if (!isNum(s.maxHp, 1, MAX_HP) || !isNum(s.hp, 0, s.maxHp)) return null;
  if (!isNum(s.x, -MAX_COORD, MAX_COORD) || !isNum(s.y, -MAX_COORD, MAX_COORD)) return null;
  if (!(s.focusTargetId === null || isId(s.focusTargetId))) return null;
  const hostiles = validEntityList(s.hostiles);
  const allies = validEntityList(s.allies);
  const skills = validSkillList(s.skills);
  if (!hostiles || !allies || !skills) return null;
  if (hostiles.some((h) => h.id === s.id) || allies.some((a) => a.id === s.id)) return null;
  const loot = s.loot === null ? null : validEntity(s.loot);
  if (s.loot !== null && !loot) return null;
  return { ...s, hostiles, allies, skills, loot };
}

// ---------- core decision (pure) ----------

// Class gate: personality decides, class identity vetoes. A ranger
// never charges into melee, a mage never tanks the front line, a rogue
// never duels the strongest healthy enemy head-on, a warrior does not
// abandon the line while healthy (coward trait excepted).
function decideOne(cfg, profile, ch, tick) {
  const intent = decideRaw(cfg, profile, ch, tick);
  const classId = profile.classId || null;
  if (!classId || ch.hp <= 0) return intent;
  const living = ch.hostiles.filter((h) => h.hp > 0);
  if (!living.length) return intent;
  const nearest = [...living].sort((a, b) => dist(ch, a) - dist(ch, b) || (a.id < b.id ? -1 : 1))[0];
  const weakest = [...living].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0];
  const strongest = [...living].sort((a, b) => b.hp - a.hp || (a.id < b.id ? -1 : 1))[0];
  const base = { characterId: ch.id, targetId: null, skillId: null, move: null };
  const hostileTarget = living.find((h) => h.id === intent.targetId) || null;
  if (classId === 'ranger' || classId === 'mage') {
    const minDist = classId === 'ranger' ? 3 : 3.5;
    if (dist(ch, nearest) < minDist && intent.action !== 'retreat' && intent.action !== 'heal') {
      return { ...base, action: 'retreat', state: classId === 'ranger' ? 'ranger_keep_distance' : 'mage_keep_backline',
        targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    if (intent.action === 'chase' && hostileTarget) {
      // No melee charge: stop at range and shoot/cast instead.
      const dmg = bestSkill(ch.skills, 'damage');
      if (dmg && dist(ch, hostileTarget) <= dmg.range) {
        return { ...base, action: 'skill', state: classId + '_hold_range', targetId: hostileTarget.id, skillId: dmg.id, score: 1 };
      }
      if (dist(ch, hostileTarget) <= 8) {
        return { ...base, action: 'hold', state: classId + '_hold_range', targetId: hostileTarget.id, score: 0 };
      }
    }
    if (classId === 'mage' && intent.action === 'protect') {
      return { ...base, action: 'hold', state: 'mage_no_tank', targetId: intent.targetId, score: 0 };
    }
  }
  if (classId === 'rogue' && hostileTarget && hostileTarget.id === strongest.id &&
      strongest.hp / strongest.maxHp > 0.6 && ['attack', 'skill', 'chase'].includes(intent.action)) {
    if (weakest.id !== strongest.id) {
      return { ...base, action: dist(ch, weakest) <= 1.6 ? 'attack' : 'chase', state: 'rogue_flank_weak',
        targetId: weakest.id, move: dist(ch, weakest) <= 1.6 ? null : dir(ch, weakest), score: 1 };
    }
    return { ...base, action: 'hold', state: 'rogue_stalk', targetId: strongest.id, move: dir(ch, strongest), score: 0 };
  }
  if (classId === 'warrior' && intent.action === 'retreat' && profile.trait !== 'coward' &&
      ch.hp / ch.maxHp > 0.25) {
    return { ...base, action: dist(ch, nearest) <= 1.6 ? 'attack' : 'chase', state: 'warrior_hold_line',
      targetId: nearest.id, move: dist(ch, nearest) <= 1.6 ? null : dir(ch, nearest), score: 1 };
  }
  return intent;
}
function decideRaw(cfg, profile, ch, tick) {
  const diff = DIFFICULTY_PROFILE[cfg.difficulty];
  const hpRatio = ch.hp / ch.maxHp;
  const base = { characterId: ch.id, targetId: null, skillId: null, move: null };
  if (ch.hp <= 0) return { ...base, action: 'dead', state: 'dead', score: 0 };
  const living = ch.hostiles.filter((h) => h.hp > 0);
  const aggression = clamp01(profile.aggression + diff.aggressionBonus);
  const retreatAt = Math.min(0.95, Math.max(0, profile.retreatHpRatio + diff.retreatBonus - aggression * 0.05));
  const wantsRetreat = profile.trait === 'berserk' ? false
    : profile.tactic === 'retreat' || hpRatio <= retreatAt;

  // --- extreme personality traits: hard branches, not weight nudges ---
  const trait = profile.trait;
  const ward = ch.allies.find((a) => a.id === ch.focusTargetId && a.hp > 0)
    || [...ch.allies].filter((a) => a.hp > 0).sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0] || null;
  const weakest = [...living].sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || a.hp - b.hp || (a.id < b.id ? -1 : 1))[0] || null;
  const nearest = [...living].sort((a, b) => dist(ch, a) - dist(ch, b) || (a.id < b.id ? -1 : 1))[0] || null;
  const strike = (t, state) => {
    const dmg = bestSkill(ch.skills, 'damage');
    const d = dist(ch, t);
    const reach = dmg && dmg.range > 2.2 ? dmg.range : 1.6;
    if (d > reach) return { ...base, action: 'chase', state, targetId: t.id, move: dir(ch, t), score: 1 };
    if (dmg && d <= dmg.range && (trait === 'kill_stealer' || trait === 'heal_obsessed'
      ? dmg.power >= t.hp // kill-shot only: MP miser / steal the last hit
      : trait === 'berserk' ? hpRatio < 0.6 : dmg.power >= 80)) {
      return { ...base, action: 'skill', state, targetId: t.id, skillId: dmg.id, score: 1 };
    }
    return { ...base, action: 'attack', state, targetId: t.id, score: 1 };
  };
  if (trait === 'greedy' && ch.loot && hpRatio > 0.3) {
    // Loot first, combat later — even with a killable enemy beside it.
    if (dist(ch, ch.loot) > 0.8) return { ...base, action: 'chase', state: 'loot', targetId: ch.loot.id, move: dir(ch, ch.loot), score: 1 };
    return { ...base, action: 'hold', state: 'loot_pickup', targetId: ch.loot.id, score: 1 };
  }
  if (trait === 'shadow_guard' && ward) {
    const threatToWard = [...living].sort((a, b) => dist(ward, a) - dist(ward, b) || (a.id < b.id ? -1 : 1))[0];
    if (dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'shadow', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const shield = bestSkill(ch.skills, 'shield');
    if (shield && threatToWard && dist(ward, threatToWard) <= 4) {
      return { ...base, action: 'protect', state: 'body_block', targetId: ward.id, skillId: shield.id, score: 1 };
    }
    if (threatToWard) return strike(threatToWard, 'shadow');
    return { ...base, action: 'hold', state: 'shadow', targetId: ward.id, score: 0 };
  }
  if (trait === 'radius_guard' && ward) {
    if (dist(ch, ward) > 6) return { ...base, action: 'chase', state: 'return_to_radius', targetId: ward.id, move: dir(ch, ward), score: 1 };
    const inside = living.filter((h) => dist(ward, h) <= 6);
    if (!inside.length) return { ...base, action: 'hold', state: 'guard_radius', targetId: ward.id, score: 0 };
    return strike(inside.sort((a, b) => dist(ward, a) - dist(ward, b))[0], 'guard_radius');
  }
  if (trait === 'coward') {
    if (nearest && dist(ch, nearest) <= 6 && hpRatio < 0.85) {
      return { ...base, action: 'retreat', state: 'flee', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    if (ward && dist(ch, ward) > 2) return { ...base, action: 'chase', state: 'return', targetId: ward.id, move: dir(ch, ward), score: 0 };
    if (nearest && hpRatio >= 0.85) return strike(nearest, 'brave_moment');
    return { ...base, action: 'idle', state: 'return', score: 0 };
  }
  if (living.length && trait === 'kill_stealer') {
    if (nearest && dist(ch, nearest) < 3) {
      return { ...base, action: 'retreat', state: 'keep_distance', targetId: nearest.id, move: dir(nearest, ch), score: 1 };
    }
    return strike(weakest, 'kill_steal');
  }
  if (living.length && trait === 'assassin') {
    const isolated = living.every((h) => h.id === weakest.id || dist(weakest, h) > 4);
    if (weakest.hp / weakest.maxHp > 0.4 && !isolated) {
      return { ...base, action: 'hold', state: 'stalk', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
    }
    return strike(weakest, 'assassinate');
  }
  if (living.length && trait === 'duelist') {
    const opponent = [...living].sort((a, b) => b.hp - a.hp || b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    return strike(opponent, 'duel'); // strongest only, ignores the weak
  }
  if (living.length && trait === 'berserk') {
    return strike(nearest, hpRatio < 0.35 ? 'rampage' : 'berserk');
  }

  // --- mercenary roster traits: hard branches per personality ---
  if (living.length) {
    const byThreat = [...living].sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    const strongest = [...living].sort((a, b) => b.hp - a.hp || (a.id < b.id ? -1 : 1))[0];
    const farthest = [...living].sort((a, b) => dist(ch, b) - dist(ch, a) || (a.id < b.id ? -1 : 1))[0];
    const focusTarget = living.find((h) => h.id === ch.focusTargetId) || null;
    const wardThreat = ward ? [...living].sort((a, b) => dist(ward, a) - dist(ward, b) || (a.id < b.id ? -1 : 1))[0] : null;
    const weakAlly = [...ch.allies].filter((a) => a.hp > 0).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0] || null;
    const kite = (t, state) => (nearest && dist(ch, nearest) < 3
      ? { ...base, action: 'retreat', state: 'keep_distance', targetId: nearest.id, move: dir(nearest, ch), score: 1 }
      : strike(t, state));
    switch (trait) {
      case 'vengeful': return strike(byThreat, 'revenge');
      case 'opportunist': return weakest.hp / weakest.maxHp < 0.5 ? strike(weakest, 'opportunist') : { ...base, action: 'hold', state: 'wait_opening', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
      case 'executioner': return strike(weakest, 'execute');
      case 'bully': return strongest.hp > ch.hp * 2 && dist(ch, strongest) <= 4
        ? { ...base, action: 'retreat', state: 'flee_strong', targetId: strongest.id, move: dir(strongest, ch), score: 1 }
        : strike(weakest, 'bully_weak');
      case 'sniper': return kite(farthest, 'snipe');
      case 'brawler': return strike(nearest, 'brawl');
      case 'tactician': return strike(byThreat, 'tactical_removal');
      case 'bodyguard': case 'oathkeeper': {
        if (ward && dist(ch, ward) > 2.5) return { ...base, action: 'chase', state: 'guard_ward', targetId: ward.id, move: dir(ch, ward), score: 1 };
        const shield = bestSkill(ch.skills, 'shield');
        if (shield && ward && wardThreat && dist(ward, wardThreat) <= 4) return { ...base, action: 'protect', state: 'guard_ward', targetId: ward.id, skillId: shield.id, score: 1 };
        return wardThreat ? strike(wardThreat, 'guard_ward') : { ...base, action: 'hold', state: 'guard_ward', targetId: ward ? ward.id : null, score: 0 };
      }
      case 'medic': {
        const healSkill = bestSkill(ch.skills, 'heal');
        const hurt = [...ch.allies].filter((a) => a.hp > 0 && a.hp / a.maxHp < 0.9).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0];
        if (healSkill && hurt) {
          return dist(ch, hurt) <= healSkill.range
            ? { ...base, action: 'heal', state: 'medic', targetId: hurt.id, skillId: healSkill.id, score: 1 }
            : { ...base, action: 'chase', state: 'medic', targetId: hurt.id, move: dir(ch, hurt), score: 0 };
        }
        return { ...base, action: 'hold', state: 'medic_wait', targetId: ward ? ward.id : null, score: 0 };
      }
      case 'shieldbearer': {
        const shield = bestSkill(ch.skills, 'shield');
        const threatened = [...ch.allies].filter((a) => a.hp > 0 && a.threat > 0).sort((a, b) => b.threat - a.threat)[0];
        if (shield && threatened) {
          return dist(ch, threatened) <= shield.range
            ? { ...base, action: 'protect', state: 'shield_ally', targetId: threatened.id, skillId: shield.id, score: 1 }
            : { ...base, action: 'chase', state: 'shield_ally', targetId: threatened.id, move: dir(ch, threatened), score: 0 };
        }
        return strike(nearest, 'shield_ally');
      }
      case 'looter': case 'treasure_hunter': case 'raider': {
        if (ch.loot) {
          return dist(ch, ch.loot) > 0.8
            ? { ...base, action: 'chase', state: 'loot', targetId: ch.loot.id, move: dir(ch, ch.loot), score: 1 }
            : { ...base, action: 'hold', state: 'loot_pickup', targetId: ch.loot.id, score: 1 };
        }
        return strike(weakest, trait === 'raider' ? 'raid' : 'loot_hunt');
      }
      case 'gambler': return strike(strongest, 'all_in');
      case 'stoic': case 'anchor': {
        if (nearest && dist(ch, nearest) <= 2.2) return strike(nearest, trait === 'anchor' ? 'hold_ground' : 'stoic_hold');
        return { ...base, action: 'hold', state: trait === 'anchor' ? 'hold_ground' : 'stoic_hold', targetId: nearest ? nearest.id : null, score: 0 };
      }
      case 'hothead': case 'reckless': return strike(nearest, trait === 'hothead' ? 'charge' : 'reckless_charge');
      case 'cautious': return kite(weakest, 'cautious');
      case 'loyalist': case 'pack_hunter': case 'disciplined': return strike(focusTarget || weakest, trait === 'loyalist' ? 'follow_focus' : trait === 'pack_hunter' ? 'pack_focus' : 'ordered_focus');
      case 'mercenary_pragmatist': return weakest.hp / weakest.maxHp < 0.6 ? strike(weakest, 'pragmatic') : { ...base, action: 'hold', state: 'wait_winning', targetId: weakest.id, move: dir(ch, weakest), score: 0 };
      case 'zealot': return strike(strongest, 'martyrdom');
      case 'sadist': return strike(weakest, 'torment');
      case 'protector_of_weak': {
        if (weakAlly && dist(ch, weakAlly) > 2.5) return { ...base, action: 'chase', state: 'protect_weak', targetId: weakAlly.id, move: dir(ch, weakAlly), score: 1 };
        return wardThreat ? strike(wardThreat, 'protect_weak') : { ...base, action: 'hold', state: 'protect_weak', targetId: weakAlly ? weakAlly.id : null, score: 0 };
      }
      case 'giant_slayer': return strike(strongest, 'giant_slay');
      case 'lone_wolf': {
        const isolated = [...living].sort((a, b) => {
          const da = Math.min(...living.filter((h) => h.id !== a.id).map((h) => dist(a, h)), 999);
          const db = Math.min(...living.filter((h) => h.id !== b.id).map((h) => dist(b, h)), 999);
          return db - da || (a.id < b.id ? -1 : 1);
        })[0];
        return strike(isolated, 'lone_hunt');
      }
      case 'ambusher': return nearest && dist(ch, nearest) <= 3 ? strike(nearest, 'ambush') : { ...base, action: 'hold', state: 'ambush_wait', targetId: nearest ? nearest.id : null, score: 0 };
      case 'skirmish_kiter': return kite(nearest, 'kite');
      case 'avenger_ward': return strike(wardThreat || byThreat, 'ward_revenge');
      case 'bloodthirsty': return strike(weakest, 'blood_hunt');
      case 'wild_card': return strike(farthest, 'wild_charge');
      case 'sentinel': {
        const inside = ward ? living.filter((h) => dist(ward, h) <= 6) : [];
        if (!inside.length) return { ...base, action: 'hold', state: 'sentinel_watch', targetId: ward ? ward.id : null, score: 0 };
        return strike(inside.sort((a, b) => dist(ward, a) - dist(ward, b))[0], 'sentinel_watch');
      }
      case 'duelist_weak': return strike(weakest, 'weak_duel');
      default: break;
    }
  }

  // Companion support branches outrank offence unless retreating.
  if (profile.kind === 'companion' && !wantsRetreat) {
    const healSkill = bestSkill(ch.skills, 'heal');
    const hurt = ch.allies.filter((a) => a.hp > 0 && a.hp / a.maxHp < (trait === 'heal_obsessed' ? 0.85 : 0.55))
      .sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp) || (a.id < b.id ? -1 : 1))[0];
    const selfHurt = hpRatio < 0.4;
    if (healSkill && (hurt || selfHurt) &&
        (profile.tactic === 'heal' || profile.weights.heal >= 1 || (hurt && hurt.hp / hurt.maxHp < 0.3))) {
      const target = hurt || { id: ch.id, x: ch.x, y: ch.y };
      const d = dist(ch, target);
      if (d <= healSkill.range) return { ...base, action: 'heal', state: 'support', targetId: target.id, skillId: healSkill.id, score: round(profile.weights.heal * (1 - (hurt ? hurt.hp / hurt.maxHp : hpRatio))) };
      return { ...base, action: 'chase', state: 'support', targetId: target.id, move: dir(ch, target), score: 0 };
    }
    const shieldSkill = bestSkill(ch.skills, 'shield');
    const threatened = ch.allies.filter((a) => a.hp > 0 && a.threat > 0)
      .sort((a, b) => b.threat - a.threat || (a.id < b.id ? -1 : 1))[0];
    if (shieldSkill && threatened && (profile.tactic === 'protect' || profile.weights.protect >= 2)) {
      const d = dist(ch, threatened);
      if (d <= shieldSkill.range) return { ...base, action: 'protect', state: 'support', targetId: threatened.id, skillId: shieldSkill.id, score: round(profile.weights.protect) };
      return { ...base, action: 'chase', state: 'support', targetId: threatened.id, move: dir(ch, threatened), score: 0 };
    }
  }

  if (!living.length) return { ...base, action: 'idle', state: 'idle', score: 0 };

  // Utility target scoring (aggro): threat + low-hp finish + proximity
  // + focus order, tiny deterministic jitter only breaks near-ties.
  const w = profile.weights;
  let best = null;
  for (const h of living) {
    const d = dist(ch, h);
    let score = w.threat * Math.min(1, h.threat / 100)
      + w.lowHp * (1 - h.hp / h.maxHp)
      + w.proximity * (1 / (1 + d / 10))
      + (profile.tactic === 'focus' && ch.focusTargetId === h.id ? w.focus + 2 : 0)
      + jitter(cfg.seed, tick, ch.id, h.id) * 0.001;
    if (!best || score > best.score || (score === best.score && h.id < best.h.id)) best = { h, d, score };
  }
  const target = best.h;

  if (wantsRetreat && aggression < 0.95) {
    return { ...base, action: 'retreat', state: 'retreat', targetId: target.id, move: dir(target, ch), score: round(best.score) };
  }

  const dmg = bestSkill(ch.skills, 'damage');
  const attackRange = dmg ? Math.max(1.6, Math.min(dmg.range, 2.2)) : 1.6;
  if (best.d > attackRange && !(dmg && best.d <= dmg.range && dmg.range > 2.2)) {
    return { ...base, action: 'chase', state: 'chase', targetId: target.id, move: dir(ch, target), score: round(best.score) };
  }
  if (dmg && best.d <= dmg.range) {
    const utility = clamp01(dmg.power / 200 + (1 - target.hp / target.maxHp) * 0.3 + aggression * 0.2);
    if (utility >= diff.skillThreshold && (trait !== 'heal_obsessed' || dmg.power >= target.hp)) {
      return { ...base, action: 'skill', state: 'attack', targetId: target.id, skillId: dmg.id, score: round(utility) };
    }
  }
  return { ...base, action: 'attack', state: 'attack', targetId: target.id, score: round(best.score) };
}
function bestSkill(skills, kind) {
  let best = null;
  for (const k of skills) {
    if (k.kind !== kind || !k.ready) continue;
    if (!best || k.power > best.power || (k.power === best.power && k.id < best.id)) best = k;
  }
  return best;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function dir(from, to) {
  const dx = to.x - from.x; const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: 0, y: 0 };
  return { x: round(dx / len), y: round(dy / len) };
}
const round = (v) => Math.round(v * 1000000) / 1000000;
const opsFor = (ch) => OPS_BASE + (ch.hostiles.length + ch.allies.length) * OPS_PER_ENTITY + ch.skills.length * OPS_PER_SKILL;

// Dynamic difficulty: bounded step, hysteresis band so it cannot flap.
export function adjustDifficulty(input) {
  const s = snap(input, ['current', 'playerDeaths', 'clearTimeRatio', 'hpRemainingRatio', 'ticksSinceChange']);
  if (!s || !DIFFICULTY.includes(s.current)) return fail('INVALID_INPUT');
  if (!isInt(s.playerDeaths, 0, 1000) || !isNum(s.clearTimeRatio, 0, 100) ||
      !isNum(s.hpRemainingRatio, 0, 1) || !isInt(s.ticksSinceChange, 0, 1000000000)) return fail('INVALID_INPUT');
  const idx = DIFFICULTY.indexOf(s.current);
  const pressure = (1 - s.hpRemainingRatio) + Math.min(1, s.playerDeaths / 3) + Math.min(1, Math.max(0, s.clearTimeRatio - 1));
  let next = idx; let reason = 'hold';
  if (s.ticksSinceChange < 600) reason = 'cooldown';
  else if (pressure < 0.35 && idx < 3) { next = idx + 1; reason = 'too_easy'; }
  else if (pressure > 1.6 && idx > 0) { next = idx - 1; reason = 'too_hard'; }
  return freeze({ ok: true, current: s.current, next: DIFFICULTY[next], changed: next !== idx, reason, pressure: round(pressure), verified: false, applied: false });
}

// ---------- transplantable module ----------

const CONFIG_FIELDS = ['seed', 'difficulty', 'tickBudget', 'maxActors'];
export function createLightAiModule(config) {
  const cfg = snap(config, CONFIG_FIELDS);
  if (!cfg) return fail('INVALID_CONFIG');
  if (!isInt(cfg.seed, 0, 4294967295) || !DIFFICULTY.includes(cfg.difficulty) ||
      !isInt(cfg.tickBudget, 16, 100000) || !isInt(cfg.maxActors, 1, 128)) return fail('INVALID_CONFIG');

  let phase = 'created'; // created -> ready -> disposed
  let ctx = null;
  let cursor = 0;
  let busy = false; // reentry guard for host emitIntent callback
  const attached = new Map(); // id -> { profile, thinkEvery, offset }

  const guard = () => (phase === 'disposed' ? 'DISPOSED' : phase !== 'ready' ? 'NOT_INITIALIZED' : busy ? 'REENTRANT' : null);

  const api = {
    meta: BLOCK_META,
    init(hostCtx) {
      if (phase === 'disposed') return fail('DISPOSED');
      if (phase === 'ready') return freeze({ ok: true, alreadyInitialized: true, verified: false, applied: false });
      // ctx is host-injected (import 0): { hostId, emitIntent? }
      let hostId = null; let emitIntent = null;
      try {
        if (!isPlainObject(hostCtx)) return fail('INVALID_CTX');
        const keys = Reflect.ownKeys(hostCtx);
        if (keys.some((k) => k !== 'hostId' && k !== 'emitIntent')) return fail('INVALID_CTX');
        const dId = Object.getOwnPropertyDescriptor(hostCtx, 'hostId');
        if (!dId || !('value' in dId) || !isId(dId.value)) return fail('INVALID_CTX');
        hostId = dId.value;
        const dEmit = Object.getOwnPropertyDescriptor(hostCtx, 'emitIntent');
        if (dEmit) {
          if (!('value' in dEmit) || typeof dEmit.value !== 'function') return fail('INVALID_CTX');
          emitIntent = dEmit.value;
        }
      } catch { return fail('INVALID_CTX'); }
      ctx = { hostId, emitIntent };
      phase = 'ready';
      return freeze({ ok: true, hostId, verified: false, applied: false });
    },
    attach(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId)) return fail('INVALID_CHARACTER_ID');
      if (attached.has(characterId)) return fail('ALREADY_ATTACHED');
      if (attached.size >= cfg.maxActors) return fail('MAX_ACTORS');
      const p = validProfile(profile);
      if (!p) return fail('INVALID_PROFILE');
      const thinkEvery = DIFFICULTY_PROFILE[cfg.difficulty].reactionTicks;
      attached.set(characterId, { profile: p, thinkEvery, offset: attached.size % thinkEvery });
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    detach(characterId) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      attached.delete(characterId);
      return freeze({ ok: true, characterId, attachedCount: attached.size, verified: false, applied: false });
    },
    swapProfile(characterId, profile) {
      const g = guard(); if (g) return fail(g);
      if (!isId(characterId) || !attached.has(characterId)) return fail('NOT_ATTACHED');
      const p = validProfile(profile); // validate fully before replacing: atomic
      if (!p) return fail('INVALID_PROFILE');
      attached.get(characterId).profile = p;
      return freeze({ ok: true, characterId, verified: false, applied: false });
    },
    attachedIds() {
      if (phase === 'disposed') return fail('DISPOSED');
      return freeze({ ok: true, ids: [...attached.keys()].sort(), verified: false, applied: false });
    },
    // state: { tick, characters:[character...] } — only attached ids decide;
    // unattached rows are ignored, attached-but-missing rows hold.
    update(dt, state) {
      const g = guard(); if (g) return fail(g);
      if (!isNum(dt, 0.0001, 0.25)) return fail('INVALID_DT');
      const s = snap(state, ['tick', 'characters']);
      if (!s || !isInt(s.tick, 0, 1000000000)) return fail('INVALID_STATE');
      const rows = snapArray(s.characters, cfg.maxActors);
      if (!rows) return fail('INVALID_STATE');
      const seen = new Set(); const byId = new Map();
      for (const r of rows) {
        const c = validCharacter(r);
        if (!c || seen.has(c.id)) return fail('INVALID_STATE');
        seen.add(c.id); byId.set(c.id, c);
      }
      // Decide within tick budget, round-robin stagger across ticks.
      const ids = [...attached.keys()].sort();
      const intents = [];
      let opsUsed = 0; let deferred = 0;
      const start = ids.length ? cursor % ids.length : 0;
      const ordered = ids.slice(start).concat(ids.slice(0, start));
      let decided = 0;
      for (const id of ordered) {
        const slot = attached.get(id);
        const ch = byId.get(id);
        if (!ch) { intents.push({ characterId: id, action: 'hold', state: 'hold', targetId: null, skillId: null, move: null, score: 0, reason: 'MISSING_STATE' }); continue; }
        const due = (s.tick + slot.offset) % slot.thinkEvery === 0 || ch.hp <= 0;
        if (!due) { intents.push({ characterId: id, action: 'hold', state: 'think_wait', targetId: null, skillId: null, move: null, score: 0 }); continue; }
        const ops = opsFor(ch);
        if (opsUsed + ops > cfg.tickBudget) {
          deferred += 1;
          intents.push({ characterId: id, action: 'hold', state: 'budget_deferred', targetId: null, skillId: null, move: null, score: 0 });
          continue;
        }
        opsUsed += ops; decided += 1;
        intents.push(decideOne(cfg, slot.profile, ch, s.tick));
      }
      cursor = ids.length ? (start + Math.max(1, decided)) % ids.length : 0;
      intents.sort((a, b) => (a.characterId < b.characterId ? -1 : 1));
      const result = freeze({ ok: true, tick: s.tick, intents, opsUsed, tickBudget: cfg.tickBudget, deferred, verified: false, applied: false });
      if (ctx.emitIntent) {
        busy = true;
        try { for (const intent of intents) ctx.emitIntent(intent); }
        catch { return fail('HOST_EMIT_FAILED'); }
        finally { busy = false; }
      }
      return result;
    },
    dispose() {
      if (phase === 'disposed') return freeze({ ok: true, alreadyDisposed: true, verified: false, applied: false });
      phase = 'disposed';
      attached.clear();
      ctx = null;
      return freeze({ ok: true, verified: false, applied: false });
    },
  };
  return freeze({ ok: true, ai: Object.freeze(api), verified: false, applied: false });
}
