// DOT v1.8 audit. Node 24, repository root. No save writes or game imports in production.
// Optional cross-PR fixtures: fetch PR heads first, then use these commands.
// d=$(mktemp -d)
// git archive 7f22b47393fdbfcecdaadac911203644c23999d6 medieval-guild/src/rpg/party_4class_unique_v1.mjs | tar -x -C "$d"
// git archive 1cff217ebf2e5173a430e28e0e7815e9c61abfef medieval-guild/modules/act1_economy_balance_v1.js | tar -x -C "$d"
// git archive b21b5555ea7da231b69042bf1357138a9f1d7fd5 medieval-guild/modules/act2_mine_swamp_quests_v1.js medieval-guild/modules/ending_epilogue_state_v1.js | tar -x -C "$d"
// git archive a23bc6d8e1d8aaa16bd2b0550286ac4cb18c26a3 medieval-guild/src/gemini/batch10_v1/ai_endgame_boss_phases_v1.js | tar -x -C "$d"
// node medieval-guild/qa/test_astra_story_gates_v18.mjs "$d/medieval-guild" --strict
// Diagnostic mode reports HOLD without failing CI. --strict returns 1 on unresolved findings.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as ranks from '../src/act1/act1_rank_titles.js';
import * as bridge from '../src/act1/act1_hud_bridge.js';

const findings = [];
const read = name => readFileSync(new URL('../src/act1/'+name+'.js', import.meta.url),'utf8');
const combat = read('act1_combat');
const config = {window:{}};
runInNewContext(read('act1_config'),config,{timeout:1000});
const cap = config.window.Act1Config.MAX_LEVEL;
console.log('Act 1 cap',cap);

// Execute the actual promotion functions with the real HUD singleton and no DOM.
const extract = name => {
  const fn = combat.match(new RegExp('^  function '+name+'\\([^\\n]*?\\) \\{[\\s\\S]*?^  \\}', 'm'));
  assert(fn, 'refresh isolated probe for '+name);
  return fn[0];
};
const ctx = {S:{level:1},hdBridge:()=>bridge,showRankBanner:()=>true};
runInNewContext(['promoteAndCeremony','checkRankPromotion'].map(extract).join('\n'),ctx);
assert.equal(bridge.rankSnapshot().rankId,'youth');
ctx.checkRankPromotion();
assert.equal(bridge.rankSnapshot().rankId,'youth');
ctx.S.level=2;
ctx.checkRankPromotion();
if (bridge.rankSnapshot().rankId !== 'youth') findings.push('Lv2 promotes without princess order');
const preview = combat.match(/^  A1\.rankCeremonyCheck = function[\s\S]*?^  \};/m);
assert(preview,'refresh preview probe');
ctx.A1={};
runInNewContext(preview[0],ctx);
const beforePreview=bridge.rankSnapshot().rankId;
ctx.A1.rankCeremonyCheck(true);
if (bridge.rankSnapshot().rankId!==beforePreview) findings.push('preview promoted '+beforePreview+' -> '+bridge.rankSnapshot().rankId);
if (ranks.RANKS.pilgrim_knight.requirementKo.includes('군마')) findings.push('stale mount requirement');
for (const [i,rankId] of ranks.RANK_ORDER.entries()) {
  const state = ranks.createRankTitleState({rankId});
  state.promoteTo('pilgrim_knight');
  state.promoteTo('pilgrim_knight');
  assert.equal(state.getRankLevel(),Math.max(i+1,2));
  assert.equal(state.getState().ceremonyCount,i===0?1:0);
  assert.equal(state.canRecruitTroops(),i>=2);
  assert.equal(state.canBuildWallDefense(),i>=2);
  assert.equal(state.canBuildSiegeOffense(),i>=3);
}
console.log('5 rank replay / privilege cases OK');

const root = process.argv.slice(2).find(x=>!x.startsWith('--'));
if (!root) findings.push('cross-PR fixtures absent');
else {
  const load = p=>import(pathToFileURL(resolve(root,p)).href);
  const party=await load('src/rpg/party_4class_unique_v1.mjs');
  const econ=await load('modules/act1_economy_balance_v1.js');
  const {default:q}=await load('modules/act2_mine_swamp_quests_v1.js');
  const {default:end}=await load('modules/ending_epilogue_state_v1.js');
  const boss=await load('src/gemini/batch10_v1/ai_endgame_boss_phases_v1.js');
  // Reference route only. These labels never grant quest completion or rewards.
  const route=[
    'chest','letter','lantern','field','report','camp','polish','tower','captain','chief',
    'gate_denied','crypt_infiltration','inn_order','investigation','wall_support','ledger',
    'enter_abandoned_mine','clear_collapsed_gallery','defeat_mine_warden','escape_flooded_shaft',
    'evidence','act2_warlord'
  ];
  assert.equal(new Set(route).size,22);
  assert.deepEqual(q.MAIN_STEPS.slice(0,4).map(x=>x.id),route.slice(16,20));
  assert.equal(q.MAIN_STEPS[5].id,'rescue_swamp_guide');
  assert.equal(boss.PHASE_THRESHOLDS.length,4);
  assert.ok(boss.GUARANTEED_REWARD_TABLE[route.at(-1)]);
  assert.deepEqual(end.STAGES.slice(0,4).map(x=>x.id),[
    'outer_siege','courtyard_street_battle','great_hall_father_purify','rescue_king'
  ]);
  assert.equal(party.CLASSES.length,4);
  for (const hero of party.CLASSES) {
    let p=party.createParty(hero);
    for (const [i,step] of [...route,'enter_mist_swamp','rescue_swamp_guide'].entries()) {
      if (['captain','inn_order','rescue_swamp_guide'].includes(step)) {
        p=party.joinNextCompanion(JSON.parse(JSON.stringify(p.party)));
      }
      assert.ok(p.ok);
      assert.equal(p.size,i<8?1:i<12?2:i<23?3:4);
      assert.equal(new Set(p.classes).size,p.size);
      assert.deepEqual(p.party.members.map(m=>m.chapter),[0,1,2,3].slice(0,p.size));
    }
    assert.equal(party.joinNextCompanion(p.party).ok,false);
  }
  console.log('Reference route 4 classes x 24 checkpoints OK');
  const xp=l=>econ.cumulativeExpForLevel(l).cumulativeExp;
  const first=q.MAIN_STEPS[0].minLevel;
  if(cap<first) findings.push('verify Act 2 level handoff '+cap+' -> '+first);
  let s=q.createState().state;
  const gaps=[];
  for(const [i,step] of q.MAIN_STEPS.entries()){
    assert.equal(step.minLevel,[16,17,18,19,20,21,22,24][i]);
    const event={kind:'main',stepId:step.id,playerLevel:step.minLevel};
    assert.equal(q.applyEvent(s,{...event,playerLevel:step.minLevel-1}).reason,'level-too-low');
    if(i+1<q.MAIN_STEPS.length) {
      assert.equal(q.applyEvent(s,{...event,stepId:q.MAIN_STEPS[i+1].id,playerLevel:50}).ok,false);
    }
    if(i===4 && q.applyEvent(s,event).ok) findings.push('host must guard swamp with Act 2 report and boss receipt');
    const r=q.applyEvent(s,event);
    assert.ok(r.ok);
    s=r.state;
    assert.deepEqual(q.applyEvent(s,event).state,s);
    const next=q.MAIN_STEPS[i+1];
    if(next) gaps.push(xp(next.minLevel)-xp(step.minLevel)-step.xp);
  }
  assert.deepEqual(s.materials,econ.RELIC_STAGES[2].materials);
  assert.ok(s.goldGranted>=econ.RELIC_STAGES[2].gold && s.tornMapUnlocked);
  console.log('8 level boundaries + replay OK',s.materials,s.goldGranted,'gold');
  console.log('XP gaps assuming exact level thresholds and quest XP only',gaps);
  if(gaps.some(n=>n>0)) findings.push('verify combat and story XP budget before Lv24');
}
console.log('Integration findings',findings);
if(findings.length && process.argv.includes('--strict')) process.exitCode=1;
