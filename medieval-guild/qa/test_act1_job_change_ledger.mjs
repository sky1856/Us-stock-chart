#!/usr/bin/env node
/* Batch 12 (PR #868) 본편 브리지 — 호스트 원장 논리 검증 (Node · 브라우저 없음)
 *   node --experimental-default-type=module qa/test_act1_job_change_ledger.mjs
 *
 *   가짜 A1/로컬스토리지 환경에서 act1_job_change.js · act1_shared_stash.js 의 실제 호스트 흐름을 호출한다:
 *   전직(promoteCharacter) → 상점(purchaseFromShop) → 학습(canUseSkillBook/applySkillBook)
 *   → 공유 창고(shared_stash_ledger) 왕복 영수증 → 전직 변경(changePromotionWithScroll)
 *   → 드랍(rollDropBook) · 보스 보상 변환 · 재로드 복원.
 *
 *   산출: /workspace/work/act1_job_change_ledger_probe.json (PASS/FAIL)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.dirname(HERE);
const PROBE = process.env.UC_LEDGER_PROBE || '/workspace/work/act1_job_change_ledger_probe.json';

const results = [];
function add(name, ok, detail = '') {
  results.push({ name, ok: !!ok, detail: String(detail).slice(0, 700) });
  console.log((ok ? 'PASS ' : 'FAIL ') + name + ' — ' + String(detail).slice(0, 300));
}

/* ── 가짜 브라우저 환경 ── */
const store = new Map();
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
let resetStatsCalls = 0;
const S = {
  classId: 'warrior', level: 4, gold: 2000, exp: 0,
  mats: { rustIron: 5, roughLeather: 0 },
  backpack: [{ id: 'u_leather_armor', name: '가죽 갑옷', slot: 'armor', rarity: 'uncommon', stats: { def: 3 } }],
  kills: 0, skillBooks: [], potions: { hp: 2, mp: 1 },
};
const A1 = {
  S, player: { x: 8.0, z: 5.2 }, mode: 'outdoor', bagOpen: false,
  updateHud() {}, saveNow() { return { ok: true }; }, recalcStats() {},
  openBag() {}, closeBag() {}, closeNpcTalk() {}, closeMenu() {},
  saveState() { return { bootMode: null }; },
  npcTalkState() { return { open: false, npcs: [{ id: 'generalMerchant', name: '잡화상 마를렌', x: 8.394, z: 5.397 }] }; },
};
globalThis.window = {
  A1, localStorage, location: { search: '' },
  Act1Wired: { stats: { resetStats() { resetStatsCalls += 1; return { ok: true }; } } },
};

const J = (await import('../src/act1/act1_job_change.js')).default;
const ST = (await import('../src/act1/act1_shared_stash.js')).default;
await new Promise((r) => setTimeout(r, 50));

/* ── 1. 초기 상태 ── */
let info = J.info();
add('boot-catalog-65', info.catalogTotal === 65 && info.skillCatalogCount === 65 && J.catalog().length === 65 && J.branches().length === 10,
  `catalog=${J.catalog().length} branches=${J.branches().length}`);
add('boot-stash-fresh', ST.info().ledger.revision === 0 && ST.info().slots.max === 24 && ST.info().ledger.moduleId === 'shared_stash_ledger_v1',
  JSON.stringify(ST.info().ledger));

/* ── 2. 전직 게이트 → 1차 전직 ── */
J.setAtNpc(true);
add('promote-needs-level', J.promote('shield_knight').error === 'LEVEL_NOT_MET', J.promote('shield_knight').error);
S.level = 5;
J.setAtNpc(false);
add('promote-needs-npc', J.promote('shield_knight').error === 'NPC_REQUIRED', J.promote('shield_knight').error);
J.setAtNpc(true);
add('promote-wrong-class-branch', J.promote('sage').error === 'BRANCH_CLASS_MISMATCH', J.promote('sage').error);
A1.player.x = 30; A1.player.z = 30;
add('promote-distance-guard', J.promote('shield_knight').error === 'NPC_REQUIRED', J.promote('shield_knight').error);
A1.player.x = 8.0; A1.player.z = 5.2;
const pr = J.promote('shield_knight');
const st1 = J.state();
const h0 = st1.job && st1.job.history[0];
add('promote-committed', pr.ok === true && st1.job.promotionTier === 1 && st1.job.branchId === 'shield_knight' && st1.job.revision === 1 && st1.job.history.length === 1,
  `ok=${pr.ok} err=${pr.error || ''} tier=${st1.job && st1.job.promotionTier} branch=${st1.job && st1.job.branchId}`);
add('promote-evidence', h0 && h0.kind === 'PROMOTE_TIER_1' && h0.questId === 'promotion_shield_knight' && h0.npcId === 'npc_promotion_warrior' && Math.abs(h0.distanceM - 0.447) < 0.01 && !!h0.questReceiptId,
  h0 && JSON.stringify({ kind: h0.kind, questId: h0.questId, npcId: h0.npcId, distanceM: h0.distanceM, receipt: h0.questReceiptId }));
add('promote-once-only', J.promote('berserker').error === 'ALREADY_PROMOTED_USE_CHANGE_SCROLL', J.promote('berserker').error);

/* ── 3. 상점 — purchaseFromShop (상점/드랍 분리) ── */
const b1 = J.buySkillBook('sk_shield_knight_shield_bash');
const b2 = J.buySkillBook('sk_shield_knight_iron_guard');
add('shop-buy-two-books', b1.ok === true && b1.price === 120 && b2.ok === true && S.gold === 1760 && J.state().books.length === 2,
  `gold=${S.gold} books=${J.state().books.length}`);
add('shop-rejects-drop-only', J.buySkillBook('sk_shield_knight_bastion_charge').error === 'NOT_SOLD_IN_SHOP' && J.buySkillBook('aura_flame').error === 'NOT_SOLD_IN_SHOP',
  `${J.buySkillBook('sk_shield_knight_bastion_charge').error} / ${J.buySkillBook('aura_flame').error}`);
const sc1 = J.buyChangeScroll();
add('shop-buy-change-scroll', sc1.ok === true && sc1.price === 1500 && S.gold === 260 && J.countScrolls() === 1, `gold=${S.gold} scrolls=${J.countScrolls()}`);
const g0 = S.gold; S.gold = 10;
add('shop-insufficient-gold', J.buySkillBook('sk_berserker_war_cry').error === 'INSUFFICIENT_GOLD', J.buySkillBook('sk_berserker_war_cry').error);
S.gold = g0;

/* ── 4. 학습 — 타 직업/다른 갈래 차단 · 공통 오라 · 중복 강화 ── */
const gBers = J.qaGrantBook('sk_berserker_war_cry');
const gSage = J.qaGrantBook('sk_sage_arcane_dart');
const gAura = J.qaGrantBook('aura_flame');
add('learn-wrong-branch', J.learnBook(gBers.uid).error === 'wrong_branch' && J.canLearn('sk_berserker_war_cry').reason === 'wrong_branch',
  `${J.learnBook(gBers.uid).error} / ${J.canLearn('sk_berserker_war_cry').reason}`);
add('learn-wrong-class', J.learnBook(gSage.uid).error === 'wrong_class' && J.canLearn('sk_sage_arcane_dart').reason === 'wrong_class',
  `${J.learnBook(gSage.uid).error} / ${J.canLearn('sk_sage_arcane_dart').reason}`);
const la = J.learnBook(gAura.uid);
add('learn-shared-aura-allowed', la.ok === true && la.action === 'learned' && la.newLevel === 1 && J.skillStateOf('aura_flame').level === 1, JSON.stringify(la).slice(0, 200));
const sbUid = J.state().books.find((b) => b.itemId === 'skill_book:sk_shield_knight_shield_bash').uid;
const l1 = J.learnBook(sbUid);
add('learn-first-book', l1.ok === true && l1.action === 'learned' && l1.newLevel === 1 && J.skillStateOf('sk_shield_knight_shield_bash').level === 1, JSON.stringify(l1).slice(0, 160));
const gSb2 = J.qaGrantBook('sk_shield_knight_shield_bash');
const l2 = J.learnBook(gSb2.uid);
add('learn-duplicate-upgrades', l2.ok === true && l2.action === 'upgraded' && l2.newLevel === 2 && Math.abs(J.skillStateOf('sk_shield_knight_shield_bash').power - 1.12) < 1e-9,
  `${l2.action} lv=${l2.newLevel} power=${l2.powerMultiplier}`);
add('rare-book-learnable-not-sold', J.canLearn('sk_shield_knight_bastion_charge').allowed === true && J.canLearn('sk_shield_knight_bastion_charge').reason === 'class_match',
  JSON.stringify(J.canLearn('sk_shield_knight_bastion_charge')).slice(0, 160));

/* ── 5. 공유 창고 — 정본 원장(스킬책·변경권) + 호스트(장비·재료) ── */
const scrollUid = Object.keys(J.state().scrolls)[0];
const d1 = ST.depositBook(scrollUid);
const stAfterD1 = J.state();
add('stash-deposit-scroll', d1.ok === true && ST.info().slots.canon === 1 && ST.info().ledger.revision === 1 && stAfterD1.scrolls[scrollUid].qty === 0
  && stAfterD1.scrolls[scrollUid].ledgerRevision === 1 && stAfterD1.scrolls[scrollUid].receipts.length === 1 && stAfterD1.scrolls[scrollUid].receipts[0].kind === 'stash_deposit',
  `slots=${JSON.stringify(ST.info().slots)} ledgerRev=${ST.info().ledger.revision}`);
add('stash-deposit-again-rejected', ST.depositBook(scrollUid).ok === false, ST.depositBook(scrollUid).error);

const dg = ST.depositGear(0);
add('stash-deposit-gear', dg.ok === true && S.backpack.length === 0 && ST.state().host.items.length === 1 && ST.state().host.items[0].kind === 'gear', JSON.stringify(ST.state().host.items).slice(0, 160));
const wg = ST.withdrawGear(dg.uid);
add('stash-withdraw-gear', wg.ok === true && S.backpack.length === 1 && ST.state().host.items.length === 0, `bp=${S.backpack.length}`);

const dm = ST.depositMaterial('rustIron', 5);
add('stash-deposit-material', dm.ok === true && S.mats.rustIron === 0 && ST.state().host.items.length === 1 && ST.state().host.items[0].qty === 5, `iron=${S.mats.rustIron} host=${JSON.stringify(ST.state().host.items)}`);
const wm = ST.withdrawMaterial(ST.state().host.items[0].uid, 2);
add('stash-withdraw-material-partial', wm.ok === true && S.mats.rustIron === 2 && ST.state().host.items[0].qty === 3, `iron=${S.mats.rustIron} host=${JSON.stringify(ST.state().host.items)}`);
ST.withdrawMaterial(ST.state().host.items[0].uid, null);

const wd1 = ST.withdrawCanonical(scrollUid);
const scBack = J.state().scrolls[scrollUid];
add('stash-withdraw-scroll-lineage', wd1.ok === true && scBack.qty === 1 && scBack.ledgerRevision === 2
  && scBack.receipts.map((r) => r.kind).join(',') === 'stash_deposit,stash_withdraw' && ST.info().slots.canon === 0,
  `qty=${scBack.qty} rev=${scBack.ledgerRevision} receipts=${scBack.receipts.map((r) => r.kind)}`);

const dSage = ST.depositBook(gSage.uid);
add('stash-deposit-cross-class-book', dSage.ok === true && ST.info().slots.canon === 1 && ST.info().ledger.revision === 3
  && ST.listStash('all').some((x) => x.name.includes(J.displayName('sk_sage_arcane_dart')) && x.sub.includes('마법사')),
  JSON.stringify(ST.listStash('all').map((x) => x.name + '|' + x.sub)));
add('stash-24-slot-counter', ST.slotsInfo().used === 1 && ST.slotsInfo().max === 24, JSON.stringify(ST.slotsInfo()));

const beforeReload = { stash: ST.info(), job: J.info() };
const rSt = ST.reload(); const rJ = J.reload();
add('persist-reload-digest', rSt.slots.used === beforeReload.stash.slots.used && rSt.ledger.revision === 3 && rSt.ledger.digest === beforeReload.stash.ledger.digest
  && rJ.tier === 1 && rJ.branchId === 'shield_knight' && rJ.revision === beforeReload.job.revision,
  `stashRev=${rSt.ledger.revision} digest=${rSt.ledger.digest} job=${rJ.branchId}/${rJ.revision}`);
add('persist-keys', (store.get('darksalt_shared_stash_v1') || '').includes('shared_stash_ledger_v1') && (store.get('darksalt_act1.job_change_v1') || '').includes('PROMOTE_TIER_1'),
  `stashKey=${(store.get('darksalt_shared_stash_v1') || '').length}B jobKey=${(store.get('darksalt_act1.job_change_v1') || '').length}B`);

/* ── 6. 전직 변경 — 변경권 + NPC, 창고 왕복 계보 영수증 체인 포함 ── */
J.setAtNpc(false);
add('change-needs-npc', J.changeBranch('berserker').error === 'NPC_REQUIRED', J.changeBranch('berserker').error);
J.setAtNpc(true);
add('change-same-branch', J.changeBranch('shield_knight').error === 'SAME_BRANCH_NO_CHANGE', J.changeBranch('shield_knight').error);
add('change-wrong-class', J.changeBranch('sage').error === 'BRANCH_CLASS_MISMATCH', J.changeBranch('sage').error);
const ch = J.changeBranch('berserker');
const stCh = J.state();
const hist = stCh.job.history;
const last = hist[hist.length - 1];
const extKinds = (last.scrollExternalTransitions || []).map((r) => r.kind).join(',');
add('change-committed-with-lineage', ch.ok === true && stCh.job.promotionTier === 1 && stCh.job.branchId === 'berserker' && stCh.job.revision === 2 && hist.length === 2
  && last.kind === 'CHANGE_BRANCH' && last.fromBranchId === 'shield_knight' && last.toBranchId === 'berserker'
  && extKinds === 'stash_deposit,stash_withdraw' && last.scrollExternalLedgerRevision === 2 && last.scrollRemainingQty === 0
  && stCh.job.consumedScrollItemUids.includes(scrollUid),
  `ok=${ch.ok} err=${ch.error || ''} branch=${stCh.job.branchId} rev=${stCh.job.revision} ext=${extKinds} ledgerRev=${last && last.scrollExternalLedgerRevision}`);
add('change-reset-policy', J.skillStateOf('aura_flame').level === 1 && J.skillStateOf('sk_shield_knight_shield_bash').level === 0 && J.countScrolls() === 0 && resetStatsCalls >= 1,
  `aura=${J.skillStateOf('aura_flame').level} old=${J.skillStateOf('sk_shield_knight_shield_bash').level} scrolls=${J.countScrolls()} resetStats=${resetStatsCalls}`);
add('change-needs-scroll-after', J.changeBranch('lancer').error === 'CHANGE_SCROLL_REQUIRED', J.changeBranch('lancer').error);
add('change-reload-same', J.reload().branchId === 'berserker' && J.state().job.revision === 2, JSON.stringify({ b: J.info().branchId, r: J.info().jobRevision }));

/* ── 7. 드랍 분리 규칙 (rollDropBook) · 보스 보상 S.skillBooks 변환 ── */
const dField = J.rollDrop('field');
const dFieldLeg = J.rollDrop('field', { rarity: 'legendary' });
const dDunEpic = J.rollDrop('dungeon', { rarity: 'epic' });
const dBossLeg = J.rollDrop('boss', { rarity: 'legendary' });
add('drop-field-rare-only', dField.ok === true && dField.rarity === 'rare' && /^(skill_book|aura_book):/.test(dField.itemId) && dFieldLeg.ok === false && dFieldLeg.error === 'EMPTY_DROP_POOL',
  `field=${dField.skillId}/${dField.rarity} fieldLegendary=${dFieldLeg.error}`);
add('drop-dungeon-epic-boss-legendary', dDunEpic.ok === true && dDunEpic.rarity === 'epic' && dBossLeg.ok === true && dBossLeg.rarity === 'legendary',
  `dungeon=${dDunEpic.skillId}/${dDunEpic.rarity} boss=${dBossLeg.skillId}/${dBossLeg.rarity}`);

const booksBeforeBoss = J.info().books;
S.skillBooks.push({ id: 'class_rare_warrior', name: '전사의 희귀 스킬책', kind: 'class', at: Date.now() });
S.skillBooks.push({ id: 'aura_common', name: '공통 보조 오라 책', kind: 'aura', at: Date.now() });
J.syncDrops();
const tail = J.state().books.slice(-2).map((b) => b.itemId);
add('boss-legacy-books-to-canon', J.info().books === booksBeforeBoss + 2 && tail.some((x) => x.startsWith('skill_book:sk_')) && tail.some((x) => x.startsWith('aura_book:aura_')),
  `before=${booksBeforeBoss} after=${J.info().books} tail=${tail}`);

A1.mode = 'east';
const booksBeforeKills = J.info().books;
for (let i = 0; i < 320; i++) { S.kills += 1; J.syncDrops(); }
const killDrops = J.info().books - booksBeforeKills;
A1.mode = 'outdoor';
add('field-kill-drops', killDrops >= 1 && J.state().stats.drops >= 4, `fieldKillDrops=${killDrops} totalDrops=${J.state().stats.drops}`);

/* ── 마무리 ── */
const fails = results.filter((r) => !r.ok);
const out = { pass: fails.length === 0, total: results.length, fails: fails.map((f) => `${f.name} — ${f.detail}`), results };
try {
  fs.mkdirSync(path.dirname(PROBE), { recursive: true });
  fs.writeFileSync(PROBE, JSON.stringify(out, null, 1));
} catch (e) { /* noop */ }
console.log(`\n===== LEDGER PASS=${out.pass} (${results.length - fails.length}/${results.length}) =====`);
if (fails.length) { for (const f of fails) console.log('FAIL:', f.name, '—', f.detail); }
process.exit(fails.length ? 1 : 0);
