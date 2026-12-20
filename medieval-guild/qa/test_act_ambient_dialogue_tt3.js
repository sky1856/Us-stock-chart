import assert from 'node:assert';
import {
  ZONE_AMBIENT, BOSS_DIALOGUE, QUEST_TRIGGERS, ZONE_IDS, BOSS_IDS, DIALOGUE_MOMENTS,
  validateCatalog, getZoneAmbient, getBossLine, planTriggers, VERIFICATION_LEVELS,
} from '../src/rpg/act_ambient_dialogue_tt3.js';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, e.message); } };
const clone = () => JSON.parse(JSON.stringify({ ambient: ZONE_AMBIENT, dialogue: BOSS_DIALOGUE, triggers: QUEST_TRIGGERS }));

t('기본 카탈로그 통과', () => assert.equal(validateCatalog().ok, true, validateCatalog().errors.join(',')));
t('전 구역 환경음 존재', () => { for (const z of ZONE_IDS) assert.ok(getZoneAmbient(z), z); });
t('미등록 구역 null', () => assert.equal(getZoneAmbient('constructor'), null));
t('보스 전 모먼트 대사', () => { for (const b of BOSS_IDS) for (const m of DIALOGUE_MOMENTS) assert.ok(getBossLine(b, m)?.line); });
t('미등록 보스/모먼트 null', () => { assert.equal(getBossLine('fly', 'intro'), null); assert.equal(getBossLine('blood_lord', 'fly'), null); });
t('VERIFICATION_LEVELS 미검증 구분', () => assert.equal(VERIFICATION_LEVELS.audioPlayback, 'unverified'));

t('빈 섹션 거부', () => { const c = clone(); c.ambient = []; assert.equal(validateCatalog(c).ok, false); });
t('구역 누락 거부', () => { const c = clone(); c.ambient.pop(); assert.equal(validateCatalog(c).ok, false); });
t('중복 구역 거부', () => { const c = clone(); c.ambient[1].zoneId = c.ambient[0].zoneId; assert.equal(validateCatalog(c).ok, false); });
t('미등록 레이어 거부', () => { const c = clone(); c.ambient[0].layers[0].kind = 'siren'; assert.equal(validateCatalog(c).ok, false); });
t('중복 레이어 거부', () => { const c = clone(); c.ambient[0].layers[1].kind = c.ambient[0].layers[0].kind; assert.equal(validateCatalog(c).ok, false); });
t('과대 게인 거부', () => { const c = clone(); c.ambient[0].layers[0].gainDb = 0; assert.equal(validateCatalog(c).ok, false); });
t('NaN 게인 거부', () => { const c = clone(); c.ambient[0].layers[0].gainDb = NaN; assert.equal(validateCatalog(c).ok, false); });
t('거대 크로스페이드 거부', () => { const c = clone(); c.ambient[0].crossfadeMs = 1e250; assert.equal(validateCatalog(c).ok, false); });
t('빈 레이어 거부', () => { const c = clone(); c.ambient[0].layers = []; assert.equal(validateCatalog(c).ok, false); });
t('act 위조 거부', () => { const c = clone(); c.ambient[0].act = 3; assert.equal(validateCatalog(c).ok, false); });

t('대사 누락 거부', () => { const c = clone(); c.dialogue.pop(); assert.equal(validateCatalog(c).ok, false); });
t('대사 중복 거부', () => { const c = clone(); c.dialogue[1].moment = 'intro'; assert.equal(validateCatalog(c).ok, false); });
t('긴 대사 거부', () => { const c = clone(); c.dialogue[0].line = '가'.repeat(81); assert.equal(validateCatalog(c).ok, false); });
t('숫자 대사 거부', () => { const c = clone(); c.dialogue[0].line = 42; assert.equal(validateCatalog(c).ok, false); });
t('once=false 대사 거부', () => { const c = clone(); c.dialogue[0].once = false; assert.equal(validateCatalog(c).ok, false); });
t('미등록 모먼트 거부', () => { const c = clone(); c.dialogue[0].moment = 'constructor'; assert.equal(validateCatalog(c).ok, false); });

t('미등록 트리거 유형 거부', () => { const c = clone(); c.triggers[0].type = 'fly'; assert.equal(validateCatalog(c).ok, false); });
t('유형-대상 불일치 거부(zone에 stage)', () => { const c = clone(); c.triggers[0].targetId = 'harbor_arrival'; assert.equal(validateCatalog(c).ok, false); });
t('boss_moment 대상 위조 거부', () => { const c = clone(); c.triggers[4].targetId = 'blood_lord:fly'; assert.equal(validateCatalog(c).ok, false); });
t('미등록 cue 거부', () => { const c = clone(); c.triggers[0].cue = 'ambient:nowhere'; assert.equal(validateCatalog(c).ok, false); });
t('once+쿨다운 충돌 거부', () => { const c = clone(); c.triggers[2].cooldownSec = 10; assert.equal(validateCatalog(c).ok, false); });
t('중복 트리거 id 거부', () => { const c = clone(); c.triggers[1].id = c.triggers[0].id; assert.equal(validateCatalog(c).ok, false); });
t('거대 우선순위 거부', () => { const c = clone(); c.triggers[0].priority = Number.MAX_VALUE; assert.equal(validateCatalog(c).ok, false); });

t('던지는 getter 거부(미실행)', () => {
  const c = clone(); let ran = false;
  Object.defineProperty(c.ambient[0], 'zoneId', { get() { ran = true; throw new Error('x'); } });
  assert.equal(validateCatalog(c).ok, false); assert.equal(ran, false);
});
t('sparse 배열 거부', () => { const c = clone(); delete c.triggers[1]; assert.equal(validateCatalog(c).ok, false); });
t('여분 키 거부', () => { const c = clone(); c.triggers[0].extra = 1; assert.equal(validateCatalog(c).ok, false); });
t('null 카탈로그 거부', () => assert.equal(validateCatalog(null).ok, false));

t('구역 진입 계획', () => {
  const r = planTriggers({ type: 'zone_enter', targetId: 'arden_castle_town' });
  assert.equal(r.ok, true); assert.equal(r.plan[0].cue, 'ambient:arden_castle_town');
});
t('보스 등장 계획', () => {
  const r = planTriggers({ type: 'boss_moment', targetId: 'blood_lord:intro' });
  assert.equal(r.plan[0].cue, 'dialogue:blood_lord:intro');
});
t('1회 트리거 재발동 차단', () => {
  const r = planTriggers({ type: 'boss_moment', targetId: 'blood_lord:intro' }, ['trg_blood_lord_intro']);
  assert.equal(r.plan.length, 0);
});
t('반복 트리거는 fired여도 발동', () => {
  const r = planTriggers({ type: 'zone_enter', targetId: 'blood_wasteland' }, ['trg_wasteland_enter']);
  assert.equal(r.plan.length, 1);
});
t('미등록 이벤트 유형 거부·대체 없음', () => {
  const r = planTriggers({ type: 'fly', targetId: 'x' });
  assert.equal(r.ok, false); assert.equal(r.plan.length, 0);
});
t('위조 firedOnceIds 거부', () => assert.equal(planTriggers({ type: 'zone_enter', targetId: 'blood_wasteland' }, [42]).ok, false));
t('이벤트 여분 키 거부', () => assert.equal(planTriggers({ type: 'zone_enter', targetId: 'blood_wasteland', x: 1 }).ok, false));
t('없는 대상은 빈 계획(정상)', () => {
  const r = planTriggers({ type: 'npc_talk', targetId: 'korvan' });
  assert.equal(r.ok, true); assert.equal(r.plan.length, 0);
});

console.log(`TT3 QA: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
