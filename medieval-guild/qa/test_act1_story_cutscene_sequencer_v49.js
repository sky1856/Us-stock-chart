// RRR2 QA: node medieval-guild/qa/test_act1_story_cutscene_sequencer_v49.js
import {
  BLOCK_META, ACT1_STORY_CUTS, ACT1_ZONES, CUT_IDS, TOTAL_BUDGET_MS,
  BOSS_CANONICAL_ID, BOSS_DEFEAT_RECORD, MOBILE_REFERENCE_WIDTH_PX,
  resolveBossId, validateCut, validateSequence, getCut, listCuts,
  planSequence, planSkip, planMobileGuard, planEpilogueView,
  createAct1StoryCutsceneSequencer,
} from '../src/rpg/act1_story_cutscene_sequencer_v49.js';

let pass = 0, fail = 0;
const eq = (name, cond) => { if (cond) pass++; else { fail++; console.log('FAIL', name); } };
const clone = () => JSON.parse(JSON.stringify(ACT1_STORY_CUTS));

// 메타/카탈로그
eq('BLOCK_META freeze', Object.isFrozen(BLOCK_META) && BLOCK_META.id === 'act1_story_cutscene_sequencer'
  && BLOCK_META.version === 49 && BLOCK_META.kind === 'pure' && Object.isFrozen(BLOCK_META.deps));
eq('컷 6개', ACT1_STORY_CUTS.length === 6 && CUT_IDS.length === 6);
eq('구역 4개', ACT1_ZONES.length === 4);
eq('컷 순서', CUT_IDS.join(',') === 'arden_departure,wasteland_encounter,catacombs_entry,boss_appearance,boss_defeat,epilogue');
eq('구역 흐름', ACT1_STORY_CUTS.map((c) => c.zoneId).join(',')
  === 'arden_castle,wasteland,catacombs,boss_arena,boss_arena,arden_castle');
eq('시퀀스 검증 ok', validateSequence().ok && validateSequence().count === 6);
eq('총 시간 예산 내', validateSequence().totalMs === 54800 && validateSequence().cutDurationMs === 52000 && validateSequence().fadeMs === 2800 && validateSequence().totalMs <= TOTAL_BUDGET_MS);
eq('listCuts 순서', listCuts().map((c) => c.id).join() === CUT_IDS.join());
eq('getCut 미등록/constructor', getCut('nope') === null && getCut('constructor') === null && getCut(null) === null);
eq('컷 데이터 freeze', Object.isFrozen(ACT1_STORY_CUTS[0]) && Object.isFrozen(ACT1_STORY_CUTS[0].camera));

// 보스 정본/별칭 (매핑 1곳)
eq('정본 blood_lord', BOSS_CANONICAL_ID === 'blood_lord');
eq('별칭 azgorath', resolveBossId('azgorath') === 'blood_lord');
eq('별칭 아즈고라스', resolveBossId('아즈고라스') === 'blood_lord');
eq('정본 그대로', resolveBossId('blood_lord') === 'blood_lord');
eq('별칭 constructor 거부', resolveBossId('constructor') === null && resolveBossId('__proto__') === null);
eq('별칭 숫자/null 거부', resolveBossId(123) === null && resolveBossId(null) === null);
eq('보스 컷 bossId 정본', getCut('boss_appearance').bossId === 'blood_lord' && getCut('boss_defeat').bossId === 'blood_lord');
eq('비보스 컷 bossId null', ACT1_STORY_CUTS.filter((c) => c.zoneId !== 'boss_arena').every((c) => c.bossId === null));

// 각 컷 필드 완전성
for (const c of ACT1_STORY_CUTS) {
  eq(`validateCut ${c.id}`, validateCut(c).ok);
  eq(`카메라 ${c.id}`, c.camera.from && c.camera.to && c.camera.targetFrom && c.camera.targetTo
    && c.camera.fovDeg >= 30 && c.camera.moveMs <= c.durationMs);
  eq(`대사 한국어 ${c.id}`, c.dialogue.length >= 1 && c.dialogue.every((d) => /[가-힣]/.test(d.textKo)));
  eq(`payout 0 ${c.id}`, c.payout === 0 && c.grantsReward === false);
}
eq('연결 체인', ACT1_STORY_CUTS.slice(0, 5).every((c, i) => c.nextCutId === CUT_IDS[i + 1])
  && ACT1_STORY_CUTS[5].nextCutId === null);

// 재생 계획
const plan = planSequence({ viewportWidthPx: 390, viewCount: 0 });
eq('plan ok/조회전용/payout0', plan.ok && plan.readOnly === true && plan.payout === 0 && plan.grantsReward === false);
eq('plan 타임라인 6컷 연속', plan.timeline.length === 6
  && plan.timeline.every((t, i) => i === 0 ? t.startMs === 0 : t.startMs === plan.timeline[i - 1].endMs + (plan.timeline[i-1].transitionToNext?.fadeMs ?? 0))
  && plan.timeline[5].endMs === plan.totalMs);
eq('plan 별칭 bossId 허용', planSequence({ bossId: 'azgorath' }).ok && planSequence({ bossId: '아즈고라스' }).bossId === 'blood_lord');
eq('plan 위조 bossId 거부', !planSequence({ bossId: 'fallen_archbishop' }).ok);
eq('plan 기본값(390px)', planSequence().ok && planSequence().mobileGuard.viewportWidthPx === 390);
eq('plan 거대 viewCount 거부', !planSequence({ viewCount: 1e250 }).ok);
eq('plan 미등록 키 거부', !planSequence({ reward: 100 }).ok);

// 모바일 가드 / 스킵
const guard390 = planMobileGuard({ viewportWidthPx: 390 });
eq('390px 모바일 가드', guard390.ok && guard390.isMobile && guard390.referenceWidthPx === MOBILE_REFERENCE_WIDTH_PX
  && guard390.skipButtonMinPx >= 44 && guard390.subtitleMaxCharsPerLine <= 18);
eq('데스크톱 가드', planMobileGuard({ viewportWidthPx: 1440 }).layout === 'desktop');
eq('거대 viewport 거부', !planMobileGuard({ viewportWidthPx: Number.MAX_VALUE }).ok);
eq('너무 좁은 viewport 거부', !planMobileGuard({ viewportWidthPx: 200 }).ok);
eq('소수 viewport 거부', !planMobileGuard({ viewportWidthPx: 390.5 }).ok);
eq('첫 시청 출발 스킵 가능', planSkip({ cutId: 'arden_departure', viewCount: 0 }).canSkip === true);
eq('첫 시청 보스 등장 스킵 불가', planSkip({ cutId: 'boss_appearance', viewCount: 0 }).canSkip === false);
eq('첫 시청 격파/에필로그 스킵 불가', planSkip({ cutId: 'boss_defeat', viewCount: 0 }).canSkip === false
  && planSkip({ cutId: 'epilogue', viewCount: 0 }).canSkip === false);
eq('재시청 전부 스킵 가능', CUT_IDS.every((id) => planSkip({ cutId: id, viewCount: 1 }).canSkip));
eq('스킵 미등록 컷 거부', !planSkip({ cutId: 'constructor', viewCount: 0 }).ok);
eq('plan canSkip 반영', plan.timeline[0].canSkip === true && plan.timeline[3].canSkip === false
  && planSequence({ viewCount: 2 }).timeline.every((t) => t.canSkip));

// 에필로그: 보상 분리와 격파 기록 게이트
eq('기록 없는 에필로그 거부', !planEpilogueView({ bossId: 'blood_lord', records: [] }).ok);
const epi = planEpilogueView({ bossId: 'azgorath', records: [BOSS_DEFEAT_RECORD] });
eq('정본 기록 에필로그 조회', epi.ok && epi.cut.cutId === 'epilogue' && epi.payout === 0
  && epi.grantsReward === false && epi.grantsRecord === null && epi.readOnly === true);
eq('위조 기록 에필로그 거부', !planEpilogueView({ records: ['boss_defeat:azgorath'] }).ok);
const sparseRecords = [BOSS_DEFEAT_RECORD]; sparseRecords.length = 3;
eq('sparse records 거부', !planEpilogueView({ records: sparseRecords }).ok);

// deps 주입 팩토리
const seq = createAct1StoryCutsceneSequencer({ totalBudgetMs: 60000 });
eq('팩토리 ok', seq.ok && seq.validateSequence().ok && seq.planSequence({ viewportWidthPx: 390 }).ok);
eq('팩토리 예산 초과 거부', !createAct1StoryCutsceneSequencer({ totalBudgetMs: 10000 }).validateSequence().ok);
eq('팩토리 거대 예산 거부', !createAct1StoryCutsceneSequencer({ totalBudgetMs: 1e250 }).ok);
eq('팩토리 미등록 deps 거부', !createAct1StoryCutsceneSequencer({ random: true }).ok);

// ---- 반례: 누락/중복/사이클/끊긴 연결 ----
eq('컷 누락(5개) 거부', !validateSequence(clone().slice(0, 5)).ok);
eq('컷 추가(7개) 거부', !validateSequence([...clone(), clone()[0]]).ok);
const dup = clone(); dup[5] = { ...dup[4] };
eq('컷 중복 거부', !validateSequence(dup).ok);
const cycle = clone(); cycle[5].nextCutId = 'arden_departure';
cycle[5].transitionToNext = { type: 'fade', fadeMs: 600 };
eq('사이클 거부', validateSequence(cycle).reason === 'cycle-detected');
const midCycle = clone(); midCycle[2].nextCutId = 'wasteland_encounter';
eq('중간 사이클 거부', !validateSequence(midCycle).ok);
const broken = clone(); broken[1].nextCutId = 'nowhere_cut';
eq('끊긴 연결 거부', validateSequence(broken).reason === 'broken-link');
const skipLink = clone(); skipLink[0].nextCutId = 'catacombs_entry';
eq('건너뛴 연결(도달 불가) 거부', !validateSequence(skipLink).ok);
const reversed = clone().reverse();
eq('순서 역행 거부', !validateSequence(reversed).ok);
const zoneSwap = clone(); zoneSwap[1].zoneId = 'catacombs'; zoneSwap[2].zoneId = 'wasteland';
eq('구역 흐름 위조 거부', !validateSequence(zoneSwap).ok);
const sparseSeq = clone(); delete sparseSeq[2];
eq('sparse 시퀀스 거부', !validateSequence(sparseSeq).ok);

// ---- 반례: 카메라 연속성/전환 ----
const camJump = clone(); camJump[4].camera.from = { x: 400, y: 4, z: 10 };
eq('같은 구역 카메라 점프 거부', validateSequence(camJump).reason === 'camera-discontinuity');
const fadeSame = clone(); fadeSame[3].transitionToNext = { type: 'fade', fadeMs: 600 };
eq('같은 구역 fade 거부', !validateSequence(fadeSame).ok);
const contZone = clone(); contZone[0].transitionToNext = { type: 'continuous', fadeMs: 0 };
eq('구역 변경 continuous 거부', !validateSequence(contZone).ok);

// ---- 반례: 시간 예산 ----
const slow = clone(); slow.forEach((c) => { c.durationMs = 20000; c.camera.moveMs = 10000; });
eq('총 시간 예산 초과 거부', validateSequence(slow).reason === 'total-duration-over-budget');
eq('예산 주입 축소 거부', !validateSequence(clone(), { totalBudgetMs: 30000 }).ok);
eq('거대 예산 옵션 거부', !validateSequence(clone(), { totalBudgetMs: Number.MAX_VALUE }).ok);
const moveOver = clone(); moveOver[0].camera.moveMs = moveOver[0].durationMs + 1;
eq('카메라 이동>컷 길이 거부', !validateSequence(moveOver).ok);

// ---- 반례: 컷 필드 오염 ----
const good = clone()[3];
eq('별칭 bossId 데이터 거부', !validateCut({ ...good, bossId: 'azgorath' }).ok);
eq('payout 끼워넣기 거부', !validateCut({ ...good, payout: 500 }).ok);
eq('grantsReward 위조 거부', !validateCut({ ...good, grantsReward: true }).ok);
eq('미등록 키 거부', !validateCut({ ...good, rewardSilver: 100 }).ok);
eq('거대 좌표 거부', !validateCut({ ...good, camera: { ...good.camera, from: { x: 1e250, y: 0, z: 0 } } }).ok);
eq('비유한 FOV 거부', !validateCut({ ...good, camera: { ...good.camera, fovDeg: Infinity } }).ok);
eq('NaN duration 거부', !validateCut({ ...good, durationMs: NaN }).ok);
eq('MAX_VALUE duration 거부', !validateCut({ ...good, durationMs: Number.MAX_VALUE }).ok);
eq('영어 대사 거부', !validateCut({ ...good, dialogue: [{ speakerId: 'blood_lord', speakerLabelKo: '아즈고라스', textKo: 'pay me' }] }).ok);
eq('대사 누락 거부', !validateCut({ ...good, dialogue: [] }).ok);
eq('미등록 motion 거부', !validateCut({ ...good, action: { ...good.action, motion: 'constructor' } }).ok);
eq('미등록 zone 거부', !validateCut({ ...good, zoneId: '__proto__' }).ok);

// ---- 반례: getter/sparse/프로토타입 ----
let getterCalls = 0;
const evilCut = clone()[0];
Object.defineProperty(evilCut, 'durationMs', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('던지는 getter 미실행(컷)', !validateCut(evilCut).ok && getterCalls === 0);
const evilSeq = clone();
Object.defineProperty(evilSeq, '1', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('던지는 getter 미실행(시퀀스 원소)', !validateSequence(evilSeq).ok && getterCalls === 0);
const evilInput = { viewportWidthPx: 390 };
Object.defineProperty(evilInput, 'viewCount', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('던지는 getter 미실행(입력)', !planSequence(evilInput).ok && getterCalls === 0);
const evilNested = clone()[0];
Object.defineProperty(evilNested.camera, 'fovDeg', { enumerable: true, get() { getterCalls++; throw new Error('boom'); } });
eq('던지는 getter 미실행(중첩 카메라)', !validateCut(evilNested).ok && getterCalls === 0);
const sparseDialogue = clone()[0]; sparseDialogue.dialogue.length = 3;
eq('sparse 대사 거부', !validateCut(sparseDialogue).ok);
const protoCut = JSON.parse('{"__proto__":{"polluted":true}}');
eq('프로토타입 오염 키 거부', !validateCut({ ...clone()[0], ...protoCut }).ok && ({}).polluted === undefined);
class FakeCut {}
eq('클래스 인스턴스 거부', !validateCut(Object.assign(new FakeCut(), clone()[0])).ok);
eq('null/배열 입력 거부', !validateCut(null).ok && !validateSequence(null).ok && !planSequence([]).ok);


// DOT 회귀: 전체 계획은 미리보기 전용, 페이드는 컷 시간과 별도 합산.
const dotPlan = planSequence({});
eq('DOT 전체 계획 미리보기·에필로그 기록 필요 명시', dotPlan.previewOnly === true && !!dotPlan.epilogueRequiresRecord);
eq('DOT 페이드 2.8초 포함 총시간', dotPlan.cutDurationMs === 52000 && dotPlan.fadeMs === 2800 && dotPlan.totalMs === 54800);
eq('DOT 페이드 포함 예산 이내', dotPlan.totalMs <= dotPlan.budgetMs);

console.log(`QA ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
