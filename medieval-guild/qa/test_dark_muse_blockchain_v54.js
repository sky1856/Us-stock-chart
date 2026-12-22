import assert from 'node:assert/strict';
import * as bc from '../src/rpg/dark_muse_blockchain_v54.js';
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('ok', name); };
const tx = (id, nonce = 0, amount = 10) => ({ id, from: 'alice', to: 'bob', amount, nonce });
t('version', () => assert.equal(bc.ENGINE_VERSION, '0.9.0'));
t('merkle root deterministic', () => assert.equal(bc.merkleRoot(['a','b','c']).root, bc.merkleRoot(['a','b','c']).root));
t('merkle proof verifies', () => { const p = bc.merkleProof(['a','b','c','d','e'], 3); assert.equal(bc.verifyMerkleProof('d', p.proof, p.root).ok, true); });
t('merkle proof tamper fails', () => { const p = bc.merkleProof(['a','b','c'], 1); assert.equal(bc.verifyMerkleProof('x', p.proof, p.root).ok, false); });
t('genesis and append', () => { const g = bc.genesisBlock(100).block; const r = bc.planAppendBlock([g], [tx('tx1')], { timestamp: 101, work: 2 }); assert.equal(r.ok, true); assert.equal(bc.verifyChain(r.nextChain).totalWork, 3); });
t('duplicate tx rejected', () => { const g = bc.genesisBlock(1).block; const c = bc.planAppendBlock([g], [tx('tx1')], { timestamp: 2 }).nextChain; assert.equal(bc.planAppendBlock(c, [tx('tx1', 1)], { timestamp: 3 }).ok, false); });
t('tampered chain rejected', () => { const g = bc.genesisBlock(1).block; const c = bc.planAppendBlock([g], [tx('tx1')], { timestamp: 2 }).nextChain; const bad = [c[0], { ...c[1], txs: [tx('tx1', 0, 999)] }]; assert.equal(bc.verifyChain(bad).ok, false); });
t('commit reveal', () => { const c = bc.planCommitment({ drop: 'sword' }, 'nonce-1234'); assert.equal(bc.verifyCommitment({ drop: 'sword' }, 'nonce-1234', c.commitment).ok, true); assert.equal(bc.verifyCommitment({ drop: 'shield' }, 'nonce-1234', c.commitment).ok, false); });
t('utxo spend creates change outputs and fee', () => { const r = bc.planUtxoSpend([{id:'a:0',owner:'alice',amount:6},{id:'a:1',owner:'alice',amount:4}], ['a:0','a:1'], [{owner:'bob',amount:7},{owner:'alice',amount:2}]); assert.equal(r.fee, 1); assert.equal(r.nextUtxos.length, 2); });
t('utxo double spend rejected', () => assert.equal(bc.planUtxoSpend([{id:'a:0',owner:'alice',amount:6}], ['a:0','a:0'], [{owner:'bob',amount:1}]).ok, false));
t('utxo overspend rejected', () => assert.equal(bc.planUtxoSpend([{id:'a:0',owner:'alice',amount:6}], ['a:0'], [{owner:'bob',amount:7}]).ok, false));
t('account nonce transfer', () => { const r = bc.planAccountTransfer({id:'alice',balance:10,nonce:0},{id:'bob',balance:0,nonce:0},{from:'alice',to:'bob',amount:7,nonce:0}); assert.equal(r.nextSender.nonce, 1); assert.equal(r.nextRecipient.balance, 7); });
t('account replay rejected', () => assert.equal(bc.planAccountTransfer({id:'alice',balance:3,nonce:1},{id:'bob',balance:7,nonce:0},{from:'alice',to:'bob',amount:7,nonce:0}).reason, 'nonce-replay-or-gap'));
t('fork chooses most work', () => { const g = bc.genesisBlock(1).block; const a = bc.planAppendBlock([g], [], {timestamp:2,work:2}).nextChain; const b = bc.planAppendBlock([g], [], {timestamp:2,work:5}).nextChain; assert.equal(bc.chooseFork([a,b]).chosen.index, 1); });
t('finality confirmations', () => { let c = [bc.genesisBlock(1).block]; const h = c[0].hash; for (let i=2;i<=7;i++) c = bc.planAppendBlock(c, [], {timestamp:i}).nextChain; assert.equal(bc.planFinality(c,h,6).finalized, true); });
t('state root order independent', () => assert.equal(bc.stateRoot([{id:'b',balance:1,nonce:0},{id:'a',balance:2,nonce:1}]).root, bc.stateRoot([{id:'a',balance:2,nonce:1},{id:'b',balance:1,nonce:0}]).root));
t('throwing getter not executed', () => { let called=0; const bad={}; Object.defineProperty(bad,'id',{enumerable:true,get(){called++; throw new Error('x');}}); assert.equal(bc.merkleRoot([bad]).ok,false); assert.equal(called,0); });
t('sparse and prototype rejected', () => { const s=[]; s[1]='x'; assert.equal(bc.merkleRoot(s).ok,false); assert.equal(bc.stateRoot([JSON.parse('{"id":"a","balance":1,"nonce":0,"__proto__":{}}')]).ok,false); });
t('huge amount rejected', () => assert.equal(bc.planUtxoSpend([{id:'a:0',owner:'alice',amount:Number.MAX_VALUE}], ['a:0'], [{owner:'bob',amount:1}]).ok,false));

t('nonce overflow preserves balances', () => {
  const r=bc.planAccountTransfer({id:'alice',balance:10,nonce:Number.MAX_SAFE_INTEGER},{id:'bob',balance:5,nonce:0},{from:'alice',to:'bob',amount:1,nonce:Number.MAX_SAFE_INTEGER});
  assert.equal(r.ok,false); assert.equal(r.reason,'nonce-overflow');
  assert.equal(r.senderBalance,10); assert.equal(r.recipientBalance,5);
});

console.log(`${pass} pass, 0 fail`);
