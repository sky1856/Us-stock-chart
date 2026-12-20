// ZZ3 QA — node medieval-guild/qa/qa_npc_dialogue_cards_zz3.mjs
import {
  CARD_LAYOUT, DIALOGUE_CARDS, NPCS, SKIP_FLAGS, TRIGGERS,
  getCard, listCards, planQueue, planShow, planSkip, validateCard, validateCatalog,
} from '../src/rpg/npc_dialogue_cards_zz3.js';

let pass = 0; let failCount = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { failCount += 1; console.log(`FAIL: ${name}`); }
}
const clone = (c) => ({ ...c, lines: c.lines.slice() });
const base = () => clone(DIALOGUE_CARDS[0]);

// 카탈로그 기본
const cat = validateCatalog();
check('catalog ok', cat.ok === true);
check('catalog 36 cards', cat.count === 36);
check('act1 18 / act2 18', cat.perAct[1] === 18 && cat.perAct[2] === 18);
check('npc 12', NPCS.length === 12);
check('layout right/2lines', CARD_LAYOUT.anchor === 'right' && CARD_LAYOUT.maxLines === 2);
check('all triggers covered', TRIGGERS.every((t) => DIALOGUE_CARDS.some((c) => c.trigger === t)));
check('all skip flags used', SKIP_FLAGS.every((s) => DIALOGUE_CARDS.some((c) => c.skip === s)));
check('every card valid', DIALOGUE_CARDS.every((c) => validateCard(clone(c)).ok));
check('lines exactly 2, <=24 chars, korean',
  DIALOGUE_CARDS.every((c) => c.lines.length === 2
    && c.lines.every((l) => [...l].length <= 24 && /^[가-힣]/.test(l))));
check('portrait key format', DIALOGUE_CARDS.every((c) => c.portraitKey === `npc/${c.npcId}/${c.mood}`));

// validateCard 반례
check('1 line rejected', !validateCard({ ...base(), lines: ['한 줄만'] }).ok);
check('3 lines rejected', !validateCard({ ...base(), lines: ['하나', '둘', '셋'] }).ok);
check('long line rejected', !validateCard({ ...base(), lines: ['가'.repeat(25), '둘째 줄'] }).ok);
check('english line rejected', !validateCard({ ...base(), lines: ['Hello there', '둘째 줄'] }).ok);
check('numeric line rejected', !validateCard({ ...base(), lines: [123, '둘째 줄'] }).ok);
check('duplicate lines rejected', !validateCard({ ...base(), lines: ['같은 말', '같은 말'] }).ok);
check('portrait mismatch rejected', !validateCard({ ...base(), portraitKey: 'npc/other/neutral' }).ok);
check('mood mismatch rejected', !validateCard({ ...base(), mood: 'smile' }).ok);
check('unregistered npc rejected', !validateCard({ ...base(), npcId: 'constructor', portraitKey: 'npc/constructor/neutral' }).ok);
check('act mismatch rejected', !validateCard({ ...base(), act: 2 }).ok);
check('bad trigger rejected', !validateCard({ ...base(), trigger: 'fly' }).ok);
check('casual skip not always rejected', !validateCard({ ...base(), skip: 'after_first' }).ok);
const quest = clone(DIALOGUE_CARDS.find((c) => c.trigger === 'quest_offer'));
check('story skip always rejected', !validateCard({ ...quest, skip: 'always' }).ok);
check('never on quest rejected', !validateCard({ ...quest, skip: 'never' }).ok);
check('huge priority rejected', !validateCard({ ...base(), priority: 1e250 }).ok);
check('MAX_VALUE cooldown rejected', !validateCard({ ...base(), cooldownSec: Number.MAX_VALUE }).ok);
check('extra key rejected', !validateCard({ ...base(), extra: 1 }).ok);
check('missing key rejected', !validateCard((() => { const c = base(); delete c.mood; return c; })()).ok);
check('null rejected', !validateCard(null).ok);
check('array rejected', !validateCard([]).ok);

// getter 미실행 (descriptor 스냅샷)
let getterCalls = 0;
const evil = base();
Object.defineProperty(evil, 'lines', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('throwing getter rejected', !validateCard(evil).ok);
check('getter not executed', getterCalls === 0);
const evilLine = base();
const sparseLines = ['첫째 줄'];
sparseLines.length = 2; // hole
check('sparse lines rejected', !validateCard({ ...evilLine, lines: sparseLines }).ok);
const evilElem = ['첫째 줄', '둘째 줄'];
Object.defineProperty(evilElem, '1', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('array element getter rejected', !validateCard({ ...base(), lines: evilElem }).ok);
check('getter still not executed', getterCalls === 0);

// 카탈로그 반례
const dup = DIALOGUE_CARDS.map(clone); dup.push(clone(DIALOGUE_CARDS[0]));
check('duplicate id catalog rejected', !validateCatalog(dup).ok);
const noAct2 = DIALOGUE_CARDS.filter((c) => c.act === 1).map(clone);
check('act coverage rejected', !validateCatalog(noAct2).ok);
check('sparse catalog rejected', !validateCatalog(new Array(36)).ok);

// get/list
check('getCard ok', getCard('zz3_hale_warning').ok);
check('getCard constructor rejected', !getCard('constructor').ok);
check('getCard numeric rejected', !getCard(42).ok);
check('list act2 = 18', listCards({ act: 2 }).cards.length === 18);
check('list npc = 3', listCards({ npcId: 'smuggler_vex' }).cards.length === 3);
check('list bad trigger rejected', !listCards({ trigger: 'fly' }).ok);
check('list extra key rejected', !listCards({ act: 1, hack: 1 }).ok);
let filterGetter = 0;
const evilFilter = {};
Object.defineProperty(evilFilter, 'act', { enumerable: true, get() { filterGetter += 1; throw new Error('boom'); } });
check('list getter rejected', !listCards(evilFilter).ok && filterGetter === 0);

// planShow / planSkip
const showQuestFirst = planShow({ cardId: quest.id, seenCount: 0, currentAct: 2 });
check('quest first view shows, not skippable', showQuestFirst.ok && showQuestFirst.show && showQuestFirst.skippable === false);
const showQuestAgain = planShow({ cardId: quest.id, seenCount: 1, currentAct: 2 });
check('quest repeat skippable', showQuestAgain.skippable === true);
const act2Card = DIALOGUE_CARDS.find((c) => c.act === 2);
const locked = planShow({ cardId: act2Card.id, seenCount: 0, currentAct: 1 });
check('act2 card locked in act1', locked.ok && locked.show === false && locked.reason === 'act_locked');
check('planShow anchor right', showQuestFirst.anchor === 'right' && showQuestFirst.maxLines === 2);
check('planShow bad seenCount', !planShow({ cardId: quest.id, seenCount: -1, currentAct: 1 }).ok);
check('planShow huge seenCount', !planShow({ cardId: quest.id, seenCount: 1e250, currentAct: 1 }).ok);
check('planShow unknown card', !planShow({ cardId: 'zz3_nope_nope', seenCount: 0, currentAct: 1 }).ok);
check('skip casual allowed', planSkip({ cardId: DIALOGUE_CARDS[0].id, seenCount: 0 }).allowed === true);
check('skip quest first denied', planSkip({ cardId: quest.id, seenCount: 0 }).allowed === false);
check('skip quest repeat allowed', planSkip({ cardId: quest.id, seenCount: 3 }).allowed === true);
const neverSkip = planSkip({ cardId: 'zz3_hale_warning', seenCount: 99 });
check('skip never denied always', neverSkip.allowed === false && neverSkip.reason === 'skip_never');

// planQueue
const q = planQueue({
  cardIds: ['zz3_rowen_greet', 'zz3_hale_warning', 'zz3_rowen_greet', act2Card.id],
  seenCounts: { zz3_hale_warning: 5 },
  currentAct: 1,
  maxCards: 10,
});
check('queue ok, dedupe+locked excluded', q.ok && q.queue.length === 2);
check('queue priority order', q.queue[0].cardId === 'zz3_hale_warning');
check('queue never card not skippable', q.queue[0].skippable === false);
const qCap = planQueue({
  cardIds: DIALOGUE_CARDS.filter((c) => c.act === 1).map((c) => c.id),
  seenCounts: {}, currentAct: 1, maxCards: 3,
});
check('queue cap + dropped', qCap.ok && qCap.queue.length === 3 && qCap.dropped === 15);
check('queue forged card fail-closed', !planQueue({
  cardIds: ['zz3_rowen_greet', 'forged'], seenCounts: {}, currentAct: 1, maxCards: 3,
}).ok);
check('queue forged seenCounts fail-closed', !planQueue({
  cardIds: ['zz3_rowen_greet'], seenCounts: { constructor: 1 }, currentAct: 1, maxCards: 3,
}).ok);
check('queue bad maxCards', !planQueue({
  cardIds: [], seenCounts: {}, currentAct: 1, maxCards: 0,
}).ok);
let queueGetter = 0;
const evilQueue = { seenCounts: {}, currentAct: 1, maxCards: 3 };
Object.defineProperty(evilQueue, 'cardIds', { enumerable: true, get() { queueGetter += 1; throw new Error('boom'); } });
check('queue getter rejected, not executed', !planQueue(evilQueue).ok && queueGetter === 0);

console.log(`ZZ3 QA: ${pass} pass, ${failCount} fail`);
process.exit(failCount === 0 ? 0 : 1);
