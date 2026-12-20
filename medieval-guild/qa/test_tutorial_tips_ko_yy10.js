// YY10 QA — tutorial_tips_ko_yy10
import {
  TUTORIAL_TIPS, TIP_KINDS, TIP_CATEGORIES, KIND_COUNTS, LIMITS,
  validateTip, validateCatalog, getTip, listTips, planTipRotation,
} from '../src/rpg/tutorial_tips_ko_yy10.js';

let pass = 0; let fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => TUTORIAL_TIPS.map((t) => ({ ...t }));

// 카탈로그 기본
const cat = validateCatalog();
ok(cat.ok, 'catalog ok: ' + cat.errors.join(','));
ok(cat.count === 30, 'count 30');
for (const k of TIP_KINDS) ok(cat.kindCount[k] === KIND_COUNTS[k], `kind ${k}=10`);
ok(new Set(TUTORIAL_TIPS.map((t) => t.id)).size === 30, 'ids unique');
ok(new Set(TUTORIAL_TIPS.map((t) => t.titleKo)).size === 30, 'titles unique');
for (const c of TIP_CATEGORIES) ok(TUTORIAL_TIPS.some((t) => t.category === c), `category ${c} present`);
for (const t of TUTORIAL_TIPS) {
  ok(validateTip(t).ok, `tip ${t.id} valid`);
  ok(t.titleKo.length <= LIMITS.titleMax && t.bodyKo.length <= LIMITS.bodyMax, `tip ${t.id} length`);
  ok(!/[A-Za-z]/.test(t.titleKo + t.bodyKo), `tip ${t.id} korean only`);
}

// getTip / listTips
ok(getTip('tip_move_stick').ok, 'getTip ok');
ok(!getTip('constructor').ok, 'getTip constructor rejected');
ok(!getTip('tip_nope').ok, 'getTip unregistered rejected');
ok(!getTip(123).ok, 'getTip numeric rejected');
ok(listTips().count === 30, 'list all');
ok(listTips({ kind: 'loading' }).count === 10, 'list loading');
ok(listTips({ category: 'boss' }).count >= 2, 'list boss');
ok(listTips({ maxLevel: 1 }).tips.every((t) => t.unlockLevel <= 1), 'list maxLevel');
ok(!listTips({ kind: 'fly' }).ok, 'list bad kind');
ok(!listTips({ category: 'constructor' }).ok, 'list proto category');
ok(!listTips({ maxLevel: 1e250 }).ok, 'list huge level');
ok(!listTips({ extra: 1 }).ok, 'list unknown key');

// validateTip 반례
const base = { ...TUTORIAL_TIPS[0] };
ok(!validateTip({ ...base, id: 'Move' }).ok, 'bad id');
ok(!validateTip({ ...base, kind: 'popup' }).ok, 'bad kind');
ok(!validateTip({ ...base, category: '__proto__' }).ok, 'proto category');
ok(!validateTip({ ...base, titleKo: 'Move' }).ok, 'english title');
ok(!validateTip({ ...base, titleKo: 123 }).ok, 'numeric title');
ok(!validateTip({ ...base, bodyKo: '짧' }).ok, 'short body');
ok(!validateTip({ ...base, bodyKo: '가'.repeat(91) }).ok, 'long body');
ok(!validateTip({ ...base, unlockLevel: 0 }).ok, 'level 0');
ok(!validateTip({ ...base, unlockLevel: 1.5 }).ok, 'level float');
ok(!validateTip({ ...base, priority: 99 }).ok, 'priority huge');
ok(!validateTip({ ...base, extra: 1 }).ok, 'unknown key');
const missing = { ...base }; delete missing.bodyKo;
ok(!validateTip(missing).ok, 'missing body');
ok(!validateTip(null).ok && !validateTip([base]).ok && !validateTip('x').ok, 'non-object');
let getterCalls = 0;
const evil = { ...base };
Object.defineProperty(evil, 'titleKo', { get() { getterCalls++; throw new Error('boom'); } });
ok(!validateTip(evil).ok && getterCalls === 0, 'throwing getter not executed');

// validateCatalog 반례
ok(!validateCatalog([]).ok, 'empty catalog');
ok(!validateCatalog(clone().slice(0, 29)).ok, '29 catalog');
const dup = clone(); dup[1] = { ...dup[1], id: dup[0].id };
ok(!validateCatalog(dup).ok, 'duplicate id');
const dupTitle = clone(); dupTitle[1] = { ...dupTitle[1], titleKo: dupTitle[0].titleKo };
ok(!validateCatalog(dupTitle).ok, 'duplicate title');
const kindShift = clone(); kindShift[0] = { ...kindShift[0], kind: 'loading' };
ok(!validateCatalog(kindShift).ok, 'kind count shift');
const sparse = clone(); delete sparse[3];
ok(!validateCatalog(sparse).ok, 'sparse catalog');
ok(!validateCatalog('nope').ok, 'catalog non-array');

// planTipRotation
const rot = planTipRotation({ kind: 'loading', level: 30, count: 3, seenIds: [] });
ok(rot.ok && rot.count === 3 && rot.poolCount === 10, 'rotation basic');
ok(rot.tips[0].priority >= rot.tips[1].priority, 'rotation priority order');
const rotSeen = planTipRotation({ kind: 'loading', level: 30, count: 3, seenIds: [rot.tips[0].id] });
ok(rotSeen.ok && rotSeen.tips[0].id !== rot.tips[0].id, 'seen pushed back');
const rotLow = planTipRotation({ kind: 'tooltip', level: 1, count: 10 });
ok(rotLow.ok && rotLow.tips.every((t) => t.unlockLevel <= 1), 'rotation level gate');
ok(!planTipRotation({ kind: 'fly', level: 1, count: 1 }).ok, 'rotation bad kind');
ok(!planTipRotation({ kind: 'loading', level: 0, count: 1 }).ok, 'rotation level 0');
ok(!planTipRotation({ kind: 'loading', level: 1, count: 0 }).ok, 'rotation count 0');
ok(!planTipRotation({ kind: 'loading', level: 1, count: 11 }).ok, 'rotation count 11');
ok(!planTipRotation({ kind: 'loading', level: 1, count: 1, seenIds: ['tip_nope'] }).ok, 'rotation seen unregistered');
ok(!planTipRotation({ kind: 'loading', level: 1, count: 1, seenIds: ['tip_salt_trade', 'tip_salt_trade'] }).ok, 'rotation seen duplicate');
const sparseSeen = ['tip_salt_trade']; delete sparseSeen[0];
ok(!planTipRotation({ kind: 'loading', level: 1, count: 1, seenIds: sparseSeen }).ok, 'rotation sparse seen');
let g2 = 0;
const evilInput = { kind: 'loading', level: 1, count: 1 };
Object.defineProperty(evilInput, 'seenIds', { get() { g2++; throw new Error('boom'); } });
ok(!planTipRotation(evilInput).ok && g2 === 0, 'rotation getter not executed');

console.log(`YY10 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
