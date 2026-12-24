import * as M from '../src/rpg/bag_sort_filter_v49.js';
let pass = 0, fail = 0; const eq = (n, c) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
const ids = (r) => (r.ok ? r.ids.join(',') : 'ERR:' + r.reason);

eq('catalog', M.validateCatalog() === true);
eq('levels', M.VERIFICATION_LEVELS.module === 'module-qa' && M.VERIFICATION_LEVELS.integration === 'unverified' && M.VERIFICATION_LEVELS.device === 'unverified');
eq('categories-ko', M.CATEGORIES.map((c) => c.label).join('/') === '무기/갑옷/장신구/소모품');

const bag = [
  { id: 'sword_a', name: '낡은 검', grade: 'common', power: 120, category: 'weapon', acquiredAt: 1000 },
  { id: 'sword_b', name: '용검', grade: 'legendary', power: 900, category: 'weapon', acquiredAt: 3000 },
  { id: 'armor_a', name: '강철 갑옷', grade: 'rare', power: 500, category: 'armor', acquiredAt: 2000 },
  { id: 'ring_a', name: '루비 반지', grade: 'epic', power: 500, category: 'accessory', acquiredAt: 4000 },
  { id: 'potion_a', name: '회복 물약', grade: 'common', power: 0, category: 'consumable', qty: 5, acquiredAt: 5000 },
  { id: 'amulet_a', name: '신화 목걸이', grade: 'mythic', power: 300, category: 'accessory', acquiredAt: 500 },
];
// 등급순: mythic > legendary > epic > rare > common(전투력 높은 sword_a 먼저)
eq('sort-grade', ids(M.sortBag(bag, 'grade')) === 'amulet_a,sword_b,ring_a,armor_a,sword_a,potion_a');
// 전투력순: 900 > 500(등급 높은 ring_a 먼저) > 300 > 120 > 0
eq('sort-power', ids(M.sortBag(bag, 'power')) === 'sword_b,ring_a,armor_a,amulet_a,sword_a,potion_a');
// 부위별: 무기(등급순) → 갑옷 → 장신구 → 소모품
eq('sort-category', ids(M.sortBag(bag, 'category')) === 'sword_b,sword_a,armor_a,amulet_a,ring_a,potion_a');
// 획득순: 최신 먼저
eq('sort-acquired', ids(M.sortBag(bag, 'acquired')) === 'potion_a,ring_a,sword_b,armor_a,sword_a,amulet_a');
eq('sort-default-grade', ids(M.sortBag(bag)) === ids(M.sortBag(bag, 'grade')));
eq('sort-bad-mode', M.sortBag(bag, 'name').ok === false);
eq('sort-empty', M.sortBag([], 'grade').ok && M.sortBag([], 'grade').count === 0);

// 결정론 동점: 전부 동점이면 id 사전순, 입력 순서 바꿔도 동일
const tie = [
  { id: 'item_c', grade: 'rare', power: 100, category: 'weapon', acquiredAt: 100 },
  { id: 'item_a', grade: 'rare', power: 100, category: 'weapon', acquiredAt: 100 },
  { id: 'item_b', grade: 'rare', power: 100, category: 'weapon', acquiredAt: 100 },
];
eq('tie-id-order', ids(M.sortBag(tie, 'grade')) === 'item_a,item_b,item_c');
eq('tie-deterministic', ids(M.sortBag([...tie].reverse(), 'power')) === 'item_a,item_b,item_c');
// 동점 시 획득 최신 우선(id보다 앞)
const tie2 = [
  { id: 'item_a', grade: 'rare', power: 100, category: 'weapon', acquiredAt: 100 },
  { id: 'item_z', grade: 'rare', power: 100, category: 'weapon', acquiredAt: 999 },
];
eq('tie-acquired-first', ids(M.sortBag(tie2, 'grade')) === 'item_z,item_a');

// 필터: 부위/최소등급/조합, 원본 순서 유지
eq('filter-weapon', ids(M.filterBag(bag, { category: 'weapon' })) === 'sword_a,sword_b');
eq('filter-armor', ids(M.filterBag(bag, { category: 'armor' })) === 'armor_a');
eq('filter-accessory', ids(M.filterBag(bag, { category: 'accessory' })) === 'ring_a,amulet_a');
eq('filter-consumable', ids(M.filterBag(bag, { category: 'consumable' })) === 'potion_a');
eq('filter-all', M.filterBag(bag, { category: 'all' }).count === 6);
eq('filter-min-grade', ids(M.filterBag(bag, { minGrade: 'epic' })) === 'sword_b,ring_a,amulet_a');
eq('filter-combo', ids(M.queryBag(bag, { category: 'accessory', minGrade: 'epic', sortBy: 'power' })) === 'ring_a,amulet_a');
eq('filter-bad-category', M.filterBag(bag, { category: 'shield' }).ok === false);
eq('filter-bad-grade', M.filterBag(bag, { minGrade: 'god' }).ok === false);
eq('filter-sortby-rejected', M.filterBag(bag, { sortBy: 'grade' }).ok === false);
eq('query-unknown-key', M.queryBag(bag, { search: '검' }).ok === false);
eq('counts', (() => { const r = M.categoryCounts(bag); return r.ok && r.total === 6 && r.counts.weapon === 2 && r.counts.armor === 1 && r.counts.accessory === 2 && r.counts.consumable === 1; })());

// NEW 상태관리
const s0 = M.createNewState();
eq('new-create', s0.ok && s0.count === 0);
const s1 = M.markNew(s0.state, ['sword_b', 'potion_a']);
eq('new-mark', s1.ok && s1.count === 2 && s1.state.newIds.join(',') === 'sword_b,potion_a');
const s2 = M.markNew(s1.state, ['sword_b', 'ring_a']); // 중복 추가 무시
eq('new-mark-dedup', s2.ok && s2.count === 3 && s2.state.newIds.join(',') === 'sword_b,potion_a,ring_a');
eq('new-immutable-prev', s1.count === 2 && s0.count === 0);
eq('new-isnew', M.isNew(s2.state, 'ring_a').badge === 'NEW' && M.isNew(s2.state, 'sword_a').badge === null);
const s3 = M.markSeen(s2.state, ['sword_b']);
eq('new-seen', s3.ok && s3.state.newIds.join(',') === 'potion_a,ring_a');
eq('new-seen-missing-ok', M.markSeen(s3.state, ['sword_a']).count === 2);
eq('new-all-seen', M.markAllSeen(s3.state).count === 0);
eq('new-count', M.countNew(s2.state).count === 3);
eq('new-count-with-bag', (() => { const r = M.countNew({ newIds: ['sword_b', 'gone_item'] }, bag); return r.ok && r.count === 1 && r.stale === 1; })());
eq('new-prune', M.pruneNew({ newIds: ['sword_b', 'gone_item', 'ring_a'] }, bag).state.newIds.join(',') === 'sword_b,ring_a');
// 배지 장식 + onlyNew 필터 + newCount
const q = M.queryBag(bag, { sortBy: 'grade', newState: s2.state });
eq('badge-decorate', q.ok && q.newCount === 3 && q.items.find((i) => i.id === 'sword_b').badge === 'NEW' && q.items.find((i) => i.id === 'sword_a').badge === null && q.items.find((i) => i.id === 'ring_a').isNew === true);
eq('filter-only-new', ids(M.queryBag(bag, { onlyNew: true, sortBy: 'acquired', newState: s2.state })) === 'potion_a,ring_a,sword_b');
eq('filter-only-new-no-state', M.queryBag(bag, { onlyNew: true }).count === 0);
eq('counts-new', M.categoryCounts(bag, s2.state).newCount === 3);
// NEW 상태 이상 입력
eq('new-dup-state-rejected', M.markNew({ newIds: ['sword_b', 'sword_b'] }, ['ring_a']).ok === false);
eq('new-bad-id', M.markNew(s0.state, ['Sword B']).ok === false);
eq('new-unknown-state-key', M.markNew({ newIds: [], extra: 1 }, ['ring_a']).ok === false);
eq('new-capacity', M.markNew({ newIds: Array.from({ length: 500 }, (_, i) => 'item_' + i) }, ['ring_a']).reason === 'new-capacity');
eq('new-state-not-object', M.markSeen(['sword_b'], ['sword_b']).ok === false);

// 입력 무변경 + 출력 동결
const before = JSON.stringify(bag);
const out = M.queryBag(bag, { sortBy: 'power', newState: s2.state });
eq('input-unchanged', JSON.stringify(bag) === before && bag[0].id === 'sword_a');
eq('output-frozen', Object.isFrozen(out) && Object.isFrozen(out.items) && Object.isFrozen(out.items[0]) && Object.isFrozen(out.ids));
eq('state-frozen', Object.isFrozen(s2.state) && Object.isFrozen(s2.state.newIds));
eq('normalized-defaults', (() => { const r = M.sortBag([{ id: 'x_item', grade: 'rare', power: 1, category: 'armor' }]); return r.ok && r.items[0].qty === 1 && r.items[0].acquiredAt === 0 && r.items[0].name === null && r.items[0].gradeRank === 2; })());

// fail-closed: getter 미실행 / sparse / 프로토타입 / 거대수치 / 중복 / 미지 키
let calls = 0; const evil = { id: 'evil_item', grade: 'rare', category: 'weapon' };
Object.defineProperty(evil, 'power', { enumerable: true, get() { calls++; throw 0; } });
eq('getter-not-run', M.sortBag([evil]).ok === false && calls === 0);
let calls2 = 0; const evilQ = {}; Object.defineProperty(evilQ, 'sortBy', { enumerable: true, get() { calls2++; return 'grade'; } });
eq('getter-query', M.queryBag(bag, evilQ).ok === false && calls2 === 0);
const sparse = []; sparse.length = 2; sparse[1] = bag[0];
eq('sparse-rejected', M.sortBag(sparse).ok === false);
const sparseIds = []; sparseIds.length = 1;
eq('sparse-ids-rejected', M.markNew(s0.state, sparseIds).ok === false);
eq('proto-key-rejected', M.sortBag([JSON.parse('{"id":"x_item","grade":"rare","power":1,"category":"weapon","__proto__":{"a":1}}')]).ok === false);
eq('constructor-id-safe', (() => { const r = M.sortBag([{ id: 'constructor', grade: 'rare', power: 1, category: 'weapon' }]); return r.ok && r.items[0].id === 'constructor' && ({}).polluted === undefined; })());
eq('class-instance-rejected', M.sortBag([Object.assign(Object.create({ power: 999 }), { id: 'x_item', grade: 'rare', category: 'weapon' })]).ok === false);
eq('huge-power', M.sortBag([{ id: 'x_item', grade: 'rare', power: 1e250, category: 'weapon' }]).ok === false);
eq('power-over-cap', M.sortBag([{ id: 'x_item', grade: 'rare', power: M.MAX_POWER + 1, category: 'weapon' }]).ok === false);
eq('power-nan', M.sortBag([{ id: 'x_item', grade: 'rare', power: NaN, category: 'weapon' }]).ok === false);
eq('power-float', M.sortBag([{ id: 'x_item', grade: 'rare', power: 1.5, category: 'weapon' }]).ok === false);
eq('power-negative', M.sortBag([{ id: 'x_item', grade: 'rare', power: -1, category: 'weapon' }]).ok === false);
eq('huge-acquired', M.sortBag([{ id: 'x_item', grade: 'rare', power: 1, category: 'weapon', acquiredAt: Number.MAX_SAFE_INTEGER }]).ok === false);
eq('qty-zero', M.sortBag([{ id: 'x_item', grade: 'common', power: 0, category: 'consumable', qty: 0 }]).ok === false);
eq('dup-id-rejected', M.sortBag([bag[0], bag[0]]).ok === false);
eq('unknown-item-key', M.sortBag([{ id: 'x_item', grade: 'rare', power: 1, category: 'weapon', price: 100 }]).ok === false);
eq('bad-grade', M.sortBag([{ id: 'x_item', grade: 'god', power: 1, category: 'weapon' }]).ok === false);
eq('bad-category', M.sortBag([{ id: 'x_item', grade: 'rare', power: 1, category: 'shield' }]).ok === false);
eq('not-array', M.sortBag({ 0: bag[0] }).ok === false && M.sortBag(null).ok === false && M.sortBag('bag').ok === false);
eq('over-capacity', M.sortBag(Array.from({ length: M.MAX_ITEMS + 1 }, (_, i) => ({ id: 'item_' + i, grade: 'common', power: 1, category: 'weapon' }))).ok === false);
eq('extra-array-key', (() => { const a = [bag[0]]; a.extra = 1; return M.sortBag(a).ok === false; })());
eq('symbol-key', (() => { const o = { id: 'x_item', grade: 'rare', power: 1, category: 'weapon' }; o[Symbol('s')] = 1; return M.sortBag([o]).ok === false; })());

console.log(pass + ' pass, ' + fail + ' fail'); if (fail) process.exit(1);
