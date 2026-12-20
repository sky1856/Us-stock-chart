// BBB1 QA: act1_cutscenes_v48 (node 실행, 모듈 QA만 — 본편 통합/실렌더/실기기 미검증)
import {
  CUTSCENES, validateCutscene, validateCatalog, getCutscene, listCutscenes,
  planCutscene, planSkip,
} from '../src/rpg/act1_cutscenes_v48.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL ${name}`); }
}
const clone = (v) => JSON.parse(JSON.stringify(v));

// 카탈로그 기본
check('catalog ok', validateCatalog().ok === true);
check('4 cutscenes', CUTSCENES.length === 4);
check('list 4', listCutscenes().length === 4);
check('ids', ['choco_goddess_descent', 'ashen_gate_departure', 'catacomb_seal_release', 'azgoras_arrival']
  .every((id) => getCutscene(id) !== null));
check('unknown null', getCutscene('constructor') === null && getCutscene(42) === null && getCutscene(null) === null);
for (const c of CUTSCENES) {
  const v = validateCutscene(c);
  check(`valid ${c.id}`, v.ok && v.beatCount === 6 && v.totalSec >= 24 && v.totalSec <= 90);
}

// 재생 계획
const descent = getCutscene('choco_goddess_descent');
const plan = planCutscene({ cutsceneId: descent.id, records: [descent.triggerRecord] });
check('plan ok', plan.ok && plan.steps.length === 6 && plan.alreadySeen === false && plan.skippable === false);
check('plan completion record', plan.completionRecordToSaveAtomically === descent.completionRecord);
check('plan steps monotonic', plan.steps.every((s, i) => i === 0 || s.startSec >= plan.steps[i - 1].endSec));
check('plan speaker ko', plan.steps[2].speakerKo === '초코 여신');
check('trigger missing 거부', planCutscene({ cutsceneId: descent.id, records: [] }).ok === false);
check('위조 기록 거부', planCutscene({ cutsceneId: descent.id, records: [123] }).ok === false);
check('unknown 거부', planCutscene({ cutsceneId: 'nope_nope', records: [] }).ok === false);
check('extra key 거부', planCutscene({ cutsceneId: descent.id, records: [descent.triggerRecord], x: 1 }).ok === false);

const seen = planCutscene({ cutsceneId: descent.id, records: [descent.triggerRecord, descent.completionRecord] });
check('seen skippable', seen.ok && seen.alreadySeen && seen.skippable && seen.completionRecordToSaveAtomically === null);
const seal = getCutscene('catacomb_seal_release');
const sealSeen = planCutscene({ cutsceneId: seal.id, records: [seal.triggerRecord, seal.completionRecord] });
check('seal not skippable', sealSeen.ok && sealSeen.skippable === false);

// 건너뛰기
check('skip first view 거부', planSkip({ cutsceneId: descent.id, records: [descent.triggerRecord], elapsedSec: 3 }).ok === false);
check('skip rewatch ok', planSkip({ cutsceneId: descent.id, records: [descent.triggerRecord, descent.completionRecord], elapsedSec: 3 }).ok === true);
check('skip seal 거부', planSkip({ cutsceneId: seal.id, records: [seal.triggerRecord, seal.completionRecord], elapsedSec: 3 }).ok === false);
check('skip huge elapsed 거부', planSkip({ cutsceneId: descent.id, records: [descent.triggerRecord, descent.completionRecord], elapsedSec: 1e250 }).ok === false);
check('skip negative 거부', planSkip({ cutsceneId: descent.id, records: [descent.triggerRecord, descent.completionRecord], elapsedSec: -1 }).ok === false);

// 변조 반례
const bad1 = clone(descent); bad1.beats[1].atSec = 1; // 겹침
check('overlap 거부', validateCutscene(bad1).ok === false);
const bad2 = clone(descent); bad2.beats[0].atSec = 2;
check('first at 거부', validateCutscene(bad2).ok === false);
const bad3 = clone(descent); bad3.beats[0].speaker = 'constructor';
check('prototype speaker 거부', validateCutscene(bad3).ok === false);
const bad4 = clone(descent); bad4.beats[0].cameraMove = 'teleport';
check('미등록 카메라 거부', validateCutscene(bad4).ok === false);
const bad5 = clone(descent); bad5.beats[0].fov = Number.MAX_VALUE;
check('거대 fov 거부', validateCutscene(bad5).ok === false);
const bad6 = clone(descent); bad6.beats[0].lineKo = 42;
check('숫자 대사 거부', validateCutscene(bad6).ok === false);
const bad7 = clone(descent); bad7.beats[0].lineKo = 'english only line';
check('비한글 대사 거부', validateCutscene(bad7).ok === false);
const bad8 = clone(descent); bad8.completionRecord = 'cutscene:other:seen';
check('완료 기록 불일치 거부', validateCutscene(bad8).ok === false);
const bad9 = clone(descent); bad9.beats[1].id = bad9.beats[0].id;
check('beat 중복 거부', validateCutscene(bad9).ok === false);
const bad10 = clone(descent); bad10.extra = 1;
check('extra key 거부', validateCutscene(bad10).ok === false);
const bad11 = clone(CUTSCENES); bad11[1].triggerRecord = bad11[0].triggerRecord;
check('catalog trigger 중복 거부', validateCatalog(bad11).ok === false);
check('catalog 3종 거부', validateCatalog(clone(CUTSCENES).slice(0, 3)).ok === false);
check('null 거부', validateCutscene(null).ok === false && planCutscene(null).ok === false);

// sparse / 던지는 getter 미실행
const sparse = clone(descent); sparse.beats = new Array(6); sparse.beats[0] = clone(descent.beats[0]);
check('sparse 거부', validateCutscene(sparse).ok === false);
let getterCalls = 0;
const evil = { cutsceneId: descent.id };
Object.defineProperty(evil, 'records', { enumerable: true, get() { getterCalls += 1; throw new Error('boom'); } });
check('getter 미실행 plan', planCutscene(evil).ok === false && getterCalls === 0);
const evilBeat = clone(descent);
Object.defineProperty(evilBeat.beats[0], 'lineKo', { enumerable: false, get() { getterCalls += 1; throw new Error('boom'); } });
check('비열거 getter 미실행', validateCutscene(evilBeat).ok === false && getterCalls === 0);
const sparseRecords = [descent.triggerRecord]; sparseRecords.length = 3;
check('sparse records 거부', planCutscene({ cutsceneId: descent.id, records: sparseRecords }).ok === false);

console.log(`BBB1 QA ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
