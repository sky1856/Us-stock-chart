import assert from 'node:assert';
import * as M from '../src/rpg/act1_to_act2_bridge_v44.js';
let pass = 0; const t = (name, fn) => { fn(); pass++; };
const clone = (o) => JSON.parse(JSON.stringify(o));
const ready = { level: 12, defeatedBossIds: [M.ACT1_BOSS_ID], talkedNpcIds: [M.CAPTAIN_NPC_ID], state: 'locked', claimedReceiptIds: [] };

t('bridge valid', () => assert.equal(M.validateBridgeData().ok, true));
t('captain/handoff/quest ids', () => { assert.equal(M.BRIDGE.handoffNpcId, 'harbormaster_bren'); assert.equal(M.BRIDGE.activatesQuestId, 'harbor_arrival'); assert.equal(M.CAPTAIN_NPC.zoneId, 'arden_castle_town'); });
t('empty conditions rejected', () => { const d = clone(M.BRIDGE); d.conditions = []; assert.equal(M.validateBridgeData(d).ok, false); });
t('missing boss condition rejected', () => { const d = clone(M.BRIDGE); d.conditions = d.conditions.slice(1); assert.equal(M.validateBridgeData(d).ok, false); });
t('unregistered type fly rejected', () => { const d = clone(M.BRIDGE); d.conditions[0].type = 'fly'; assert.equal(M.validateBridgeData(d).ok, false); });
t('constructor type rejected', () => { const d = clone(M.BRIDGE); d.conditions[0].type = 'constructor'; assert.equal(M.validateBridgeData(d).ok, false); });
t('wrong boss target rejected', () => { const d = clone(M.BRIDGE); d.conditions[0].targetId = 'other_boss'; assert.equal(M.validateBridgeData(d).ok, false); });
t('duplicate objective rejected', () => { const d = clone(M.BRIDGE); d.conditions.push(clone(d.conditions[0])); assert.equal(M.validateBridgeData(d).ok, false); });
t('huge reward rejected', () => { const d = clone(M.BRIDGE); d.reward.silver = 1e250; assert.equal(M.validateBridgeData(d).ok, false); });
t('unregistered reward item rejected', () => { const d = clone(M.BRIDGE); d.reward.itemIds = ['constructor']; assert.equal(M.validateBridgeData(d).ok, false); });
t('wrong quest rejected', () => { const d = clone(M.BRIDGE); d.activatesQuestId = 'dim_lighthouse'; assert.equal(M.validateBridgeData(d).ok, false); });
t('throwing getter rejected', () => { const d = clone(M.BRIDGE); Object.defineProperty(d, 'id', { get() { throw new Error('x'); } }); assert.equal(M.validateBridgeData(d).ok, false); });
t('sparse conditions rejected', () => { const d = clone(M.BRIDGE); d.conditions = [d.conditions[0], , d.conditions[2]]; assert.equal(M.validateBridgeData(d).ok, false); });
t('numeric captain rejected', () => { const d = clone(M.BRIDGE); d.captainNpcId = 42; assert.equal(M.validateBridgeData(d).ok, false); });
for (const [a, b] of [['locked','ready'],['ready','boarded'],['boarded','arrived'],['arrived','completed']])
  t(`transition ${a}->${b}`, () => assert.equal(M.validateTransition(a, b).ok, true));
for (const [a, b] of [['locked','boarded'],['locked','completed'],['ready','locked'],['completed','ready'],['arrived','boarded'],['ready','ready']])
  t(`illegal ${a}->${b}`, () => assert.equal(M.validateTransition(a, b).ok, false));
t('unregistered state rejected', () => assert.equal(M.validateTransition('constructor', 'ready').ok, false));
t('all conditions met -> ready', () => { const r = M.planDeparture(ready); assert.equal(r.ok, true); assert.equal(r.state, 'ready'); assert.equal(r.unmet.length, 0); });
t('no boss -> locked unmet', () => { const r = M.planDeparture({ ...ready, defeatedBossIds: [] }); assert.equal(r.state, 'locked'); assert.ok(r.unmet.includes('defeat_act1_boss')); });
t('low level -> locked unmet', () => { const r = M.planDeparture({ ...ready, level: 11 }); assert.ok(r.unmet.includes('reach_departure_level')); });
t('no talk -> locked unmet', () => { const r = M.planDeparture({ ...ready, talkedNpcIds: [] }); assert.ok(r.unmet.includes('talk_captain_sella')); });
t('forged arrived without boss rejected', () => assert.equal(M.planDeparture({ ...ready, state: 'arrived', defeatedBossIds: [] }).ok, false));
t('arrived reward plan once', () => { const r = M.planDeparture({ ...ready, state: 'arrived' }); assert.equal(r.rewardPlan.receiptId, M.BRIDGE.rewardReceiptId); assert.equal(r.rewardPlan.activatesQuestId, 'harbor_arrival'); });
t('claimed receipt -> no reward', () => assert.equal(M.planDeparture({ ...ready, state: 'arrived', claimedReceiptIds: [M.BRIDGE.rewardReceiptId] }).rewardPlan, null));
t('completed -> no reward', () => assert.equal(M.planDeparture({ ...ready, state: 'completed', claimedReceiptIds: [M.BRIDGE.rewardReceiptId] }).rewardPlan, null));
t('bad level NaN rejected', () => assert.equal(M.planDeparture({ ...ready, level: NaN }).ok, false));
t('duplicate defeated rejected', () => assert.equal(M.planDeparture({ ...ready, defeatedBossIds: [M.ACT1_BOSS_ID, M.ACT1_BOSS_ID] }).ok, false));
t('sparse talked rejected', () => assert.equal(M.planDeparture({ ...ready, talkedNpcIds: [,] }).ok, false));
t('getter player rejected', () => { const p = { ...ready }; Object.defineProperty(p, 'level', { get() { throw new Error('x'); } }); assert.equal(M.planDeparture(p).ok, false); });
t('verification levels', () => { assert.equal(M.MODULE_VERIFICATION.loadVerified, false); assert.equal(M.MODULE_VERIFICATION.numbersAreTestHypotheses, true); });
console.log(`QQ3 QA ${pass} pass, 0 fail`);
