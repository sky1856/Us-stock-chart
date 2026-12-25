// QA: act3_endgame_contract_suite_v49 (MMM10)
import { evaluate, planGate, canonicalDataset, CONTRACT, VERIFICATION_LEVELS }
  from '../src/rpg/act3_endgame_contract_suite_v49.js';

let pass = 0, fail = 0;
function ok(cond, label) { if (cond) pass++; else { fail++; console.log('FAIL', label); } }
const clone = () => JSON.parse(JSON.stringify(canonicalDataset()));

// 정본 통과 + module/release 분리
{
  const r = evaluate(canonicalDataset());
  ok(r.ok && r.moduleReady && !r.releaseReady, 'canonical moduleReady, release blocked');
  const g = planGate(canonicalDataset());
  ok(g.canRequestReview && !g.canRelease && g.blockers.includes('release.deviceUnverified'), 'gate device blocker');
  const d = clone(); d.verification = { level: 'device', deviceVerified: true };
  ok(evaluate(d).releaseReady && planGate(d).canRelease, 'device verified releaseReady');
  const m = clone(); m.verification = { level: 'module', deviceVerified: true };
  ok(!evaluate(m).ok, 'level mismatch rejected');
  ok(VERIFICATION_LEVELS.join() === 'module,integration,device', 'verification levels');
  ok(CONTRACT.saveByteLimit === 100000 && CONTRACT.ledgerEntryLimit === 1000, 'save limits');
  ok(JSON.stringify(evaluate(clone())) === JSON.stringify(evaluate(clone())), 'deterministic');
}

// 모듈 계약
{
  const d = clone(); d.modules.pop(); ok(!evaluate(d).ok, 'missing module');
  const d2 = clone(); d2.modules[1].slot = 'MMM1'; ok(!evaluate(d2).ok, 'duplicate slot');
  const d3 = clone(); d3.modules[0].file = d3.modules[1].file; ok(!evaluate(d3).ok, 'duplicate file');
  const d4 = clone(); d4.modules[0].entryCount = 2; ok(!evaluate(d4).ok, 'entryCount below min');
  const d5 = clone(); d5.modules[0].qaPass = false; ok(!evaluate(d5).ok, 'qaPass false');
  const d6 = clone(); d6.modules[0].file = 'Bad Name.js'; ok(!evaluate(d6).ok, 'bad filename');
}

// 보스 정본/기록
{
  const d = clone(); d.bosses[0].id = 'azgorath'; ok(!evaluate(d).ok, 'alias boss rejected');
  const d2 = clone(); d2.bosses[1].id = 'blood_lord'; ok(!evaluate(d2).ok, 'duplicate boss');
  const d3 = clone(); d3.bosses[1].bestTurns = 5; ok(!evaluate(d3).ok, 'unkilled bestTurns nonzero');
  const d4 = clone(); d4.bosses[0].bestTurns = 0; ok(!evaluate(d4).ok, 'killed bestTurns zero');
  const d5 = clone(); d5.bosses[0].name = '12345'; ok(!evaluate(d5).ok, 'numeric name rejected');
  const d6 = clone(); d6.bosses[0].name = 'Blood Lord'; ok(!evaluate(d6).ok, 'english name rejected');
}

// 세이브/균열/개수/엔딩
{
  const d = clone(); d.save.bytes = 100001; ok(!evaluate(d).ok, 'save bytes over');
  const d2 = clone(); d2.save.ledgerEntries = 1001; ok(!evaluate(d2).ok, 'ledger over');
  const d3 = clone(); d3.rift.floors[50].power = d3.rift.floors[49].power; ok(!evaluate(d3).ok, 'rift non-monotonic');
  const d4 = clone(); d4.rift.floors.pop(); ok(!evaluate(d4).ok, 'rift 99 floors');
  const d5 = clone(); d5.rift.floors[0].floor = 0; ok(!evaluate(d5).ok, 'rift floor seq');
  const d6 = clone(); d6.runes.runeCount = 23; ok(!evaluate(d6).ok, 'rune count');
  const d7 = clone(); d7.runes.runewordCount = 16; ok(!evaluate(d7).ok, 'runeword count');
  const d8 = clone(); d8.paragon.nodeCount = 35; ok(!evaluate(d8).ok, 'paragon count');
  const d9 = clone(); d9.endings.pop(); ok(!evaluate(d9).ok, 'ending count');
  const d10 = clone(); d10.endings[1].id = d10.endings[0].id; ok(!evaluate(d10).ok, 'ending duplicate');
  const d11 = clone(); d11.endings[0].name = 'Ending One'; ok(!evaluate(d11).ok, 'ending english name');
}

// 오염 fail-closed
{
  let invoked = 0;
  const d = canonicalDataset();
  Object.defineProperty(d.save, 'bytes', { enumerable: true, get() { invoked++; return 1; } });
  ok(!evaluate(d).ok && invoked === 0, 'enumerable getter not invoked');
  const d2 = canonicalDataset();
  Object.defineProperty(d2, 'hidden', { enumerable: false, get() { invoked++; return 1; } });
  ok(!evaluate(d2).ok && invoked === 0, 'non-enumerable getter not invoked');
  const d3 = clone(); d3.modules = new Array(9); ok(!evaluate(d3).ok, 'sparse modules');
  const d4 = clone(); d4.rift.floors = new Array(100); ok(!evaluate(d4).ok, 'sparse floors');
  const d5 = JSON.parse('{"__proto__":{"polluted":true}}');
  ok(!evaluate(d5).ok && ({}).polluted === undefined, '__proto__ rejected, no pollution');
  const d6 = clone(); d6.save.constructor = {}; ok(!evaluate(d6).ok, 'constructor extra key');
  const d7 = clone(); d7.save.bytes = 1e250; ok(!evaluate(d7).ok, '1e250 rejected');
  const d8 = clone(); d8.bosses[0].kills = Number.MAX_VALUE; ok(!evaluate(d8).ok, 'MAX_VALUE rejected');
  const d9 = clone(); d9.rift.floors[99].power = Infinity; ok(!evaluate(d9).ok, 'Infinity rejected');
  const d10 = clone(); d10.extra = 1; ok(!evaluate(d10).ok, 'extra root key');
  const d11 = clone(); delete d11.runes; ok(!evaluate(d11).ok, 'missing root key');
  ok(!evaluate(null).ok && !evaluate([]).ok && !evaluate('x').ok, 'non-object rejected');
  const d12 = clone(); d12.modules[0].entryCount = 3.5; ok(!evaluate(d12).ok, 'non-integer rejected');
  const d13 = clone(); d13.save.bytes = '50000'; ok(!evaluate(d13).ok, 'string number rejected');
}

console.log(`PASS ${pass} FAIL ${fail}`);
if (fail) process.exit(1);
