// rpg_mobile_save_audit_test.js — CC3 반례 중심 단위/통합 테스트 (Node 실행)
// 실행: node medieval-guild/qa/rpg_mobile_save_audit_test.js
// 스냅샷 객체만으로 판정한다. 실기기·실제 저장소 검증이 아니다(미검증).
import { readFileSync } from 'node:fs';
import audit, {
  MIN_TOUCH_TARGET_PX,
  applyContinueAudit,
  auditContinueIdempotency,
  auditMobileSave,
  auditRestartResurrection,
  auditTitleEntry,
  auditTouchTargets,
  canonicalStringify,
  classifySave,
  describeContinue,
  describeRestart,
  protectedFingerprint,
} from './mobile_save_audit.js';

let checks = 0;
let failures = 0;
function check(name, condition) {
  checks += 1;
  if (condition) {
    console.log(`ok ${checks} - ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${checks} - ${name}`);
  }
}

function validSave(overrides = {}) {
  return {
    v: 1, seed: 4242, rngState: 987654, phase: 'HUB', turn: 7, city: 'arden',
    silver: 12345, debt: 8000, trust: 12, awe: 3,
    cargo: { salt: 4, grain: 0 }, warehouse: { salt: 2 }, upgrades: ['cart'],
    escort: 1, rumors: [], rumorShop: [], shocks: [], depth: {}, grudge: {},
    contract: { id: 'c1' }, offers: [], trip: null, dest: null, event: null,
    eventsThisTrip: 0, lastEventId: null, verdictLog: [{ text: 'x' }],
    ledger: [{ turn: 6, line: '판매', net: 300 }], settledIds: ['kill-1', 'quest-2'],
    brokeTurns: 0, settleChoice: null, settleResult: null, ending: null,
    partners: {}, settings: { sfx: false }, flags: { tutorialSeen: true },
    startedAt: 123,
    rpg: {
      heroClass: 'mage', heroName: '아셀',
      equipment: { weapon: { id: 'staff-9', atk: 30 } },
      dungeon: { runs: 3, activeRun: { id: 'run-4242-7-3', floor: 5, origin: 'city' } },
    },
    ...overrides,
  };
}
const frozen = (o) => canonicalStringify(o);

// 1) 세이브 없음 → TITLE, 캐릭터 선택, CONTINUE 숨김
{
  const t = auditTitleEntry(null);
  check('세이브 없음: TITLE 진입', t.entryPhase === 'TITLE');
  check('세이브 없음: CONTINUE 숨김', t.showContinue === false && t.savedExists === false);
  check('세이브 없음: 캐릭터 선택 노출', t.showCharacterSelect === true && t.branch === 'character-select');
  check('세이브 없음: CONTINUE descriptor 거부', describeContinue(null).ok === false);
  check('세이브 없음: applyContinueAudit null', applyContinueAudit(null) === null);
  check('undefined도 absent', classifySave(undefined).status === 'absent');
}

// 2) 유효 세이브 → CONTINUE/RESTART 분기
{
  const s = validSave();
  const t = auditTitleEntry(s);
  check('유효 세이브: valid', classifySave(s).status === 'valid');
  check('유효 세이브: CONTINUE 노출', t.showContinue === true && t.branch === 'continue-restart');
  check('유효 세이브: 캐릭터 선택 숨김', t.showCharacterSelect === false);
  const d = describeContinue(s);
  check('CONTINUE: HUB→DUNGEON 거점 복귀', d.ok && d.fromPhase === 'HUB' && d.toPhase === 'DUNGEON');
  check('CONTINUE: resume run id 결정적', d.resumeRunId === 'resume-4242-7' && d.resumeRun.floor === 0);
  check('CONTINUE: 전환 후 재저장', d.persistAfter === true);
}

// 3) TITLE/ENDING 세이브는 그 화면 그대로
for (const phase of ['TITLE', 'ENDING']) {
  const s = validSave({ phase });
  const d = describeContinue(s);
  check(`${phase} 세이브: 같은 phase 유지`, d.ok && d.toPhase === phase && d.createsResumeRun === false);
  const out = applyContinueAudit(s);
  check(`${phase} 세이브: 내용 불변`, frozen(out) === frozen(s) && out !== s);
}

// 4) applyContinue 멱등성: 두 번/세 번 적용해도 잔액·장비·보상 이력 불변
{
  const s = validSave({ phase: 'DUNGEON' });
  const before = frozen(s);
  const once = applyContinueAudit(s);
  const twice = applyContinueAudit(once);
  const thrice = applyContinueAudit(twice);
  check('CONTINUE 1회: DUNGEON 거점 floor 0', once.phase === 'DUNGEON' && once.rpg.dungeon.activeRun.floor === 0);
  check('CONTINUE 2회: 1회와 동일(멱등)', frozen(twice) === frozen(once));
  check('CONTINUE 3회: 고정점 유지', frozen(thrice) === frozen(once));
  check('보호 필드 지문 불변', protectedFingerprint(once) === protectedFingerprint(s));
  check('잔액·부채 불변', once.silver === s.silver && once.debt === s.debt);
  check('장비 불변', frozen(once.rpg.equipment) === frozen(s.rpg.equipment));
  check('보상 이력(settledIds/ledger) 불변',
    frozen(once.settledIds) === frozen(s.settledIds) && frozen(once.ledger) === frozen(s.ledger));
  check('입력 무변경', frozen(s) === before);
  const idem = auditContinueIdempotency(s, 3);
  check('멱등성 감사 통과', idem.ok && idem.idempotent && idem.protectedUnchanged && idem.applications === 3);
  // 재접속 시나리오: 저장된 전환 결과(once)를 다시 불러 CONTINUE
  check('재접속 CONTINUE도 멱등', frozen(applyContinueAudit(once)) === frozen(once));
  // resume run에 진행 필드가 쌓인 뒤 재적용해도 run을 리셋하지 않는다
  const progressed = applyContinueAudit(s);
  progressed.rpg.dungeon.activeRun.kills = 11;
  const reapplied = applyContinueAudit(progressed);
  check('진행 중인 resume run 리셋 금지', reapplied.rpg.dungeon.activeRun.kills === 11);
}

// 5) 깨진/오염 세이브 거부·격리
{
  const cases = [
    ['버전 불일치', validSave({ v: 2 })],
    ['phase 없음', validSave({ phase: undefined })],
    ['phase 중첩 객체', validSave({ phase: { name: 'HUB' } })],
    ['알 수 없는 phase', validSave({ phase: 'NOWHERE' })],
    ['은화 NaN', validSave({ silver: NaN })],
    ['은화 음수', validSave({ silver: -5 })],
    ['turn 0', validSave({ turn: 0 })],
    ['cargo 음수 수량', validSave({ cargo: { salt: -1 } })],
    ['ledger가 배열 아님', validSave({ ledger: {} })],
    ['rpg가 문자열', validSave({ rpg: 'broken' })],
    ['배열 세이브', [1, 2, 3]],
    ['문자열 세이브', 'save'],
  ];
  for (const [name, s] of cases) {
    const c = classifySave(s);
    check(`오염 거부: ${name}`, c.status === 'corrupt' && c.canContinue === false && c.quarantine === true);
    const t = auditTitleEntry(s);
    check(`오염 격리: ${name} CONTINUE 숨김`, t.showContinue === false && t.branch === 'quarantine');
    check(`오염 적용 거부: ${name}`, applyContinueAudit(s) === null);
  }
  const polluted = JSON.parse('{"v":1,"phase":"HUB","__proto__":{"x":1}}');
  check('__proto__ 오염 키 격리', classifySave(polluted).quarantine === true);
  check('오염 사유 기록', classifySave(validSave({ v: 9 })).reasons.includes('bad-version'));
}

// 6) 부분 세이브(구세이브): rpg 없음 → 이관 가능, CONTINUE 허용
{
  const old = validSave();
  delete old.rpg;
  delete old.settings;
  const c = classifySave(old);
  check('구세이브: partial + 이관 필요', c.status === 'partial' && c.migrationNeeded === true && c.canContinue === true);
  check('구세이브: CONTINUE 노출', auditTitleEntry(old).showContinue === true);
  const out = applyContinueAudit(old);
  check('구세이브: rpg/dungeon 보강 후 거점 복귀',
    out.phase === 'DUNGEON' && out.rpg.dungeon.activeRun.id === 'resume-4242-7');
  check('구세이브: 입력에 rpg 생기지 않음(무변경)', !('rpg' in old));
  check('구세이브 멱등', auditContinueIdempotency(old, 2).idempotent === true);
}

// 7) RESTART: 두 슬롯 삭제, 보존 없음, 구세이브 부활 차단
{
  const s = validSave();
  const d = describeRestart(s);
  check('RESTART: 주+백업 슬롯 모두 삭제', frozen(d.clearSlots) === frozen(['primary', 'backup']));
  check('RESTART: TITLE 복귀 + CONTINUE 숨김', d.toPhase === 'TITLE' && d.showContinueAfter === false);
  check('RESTART: 세이브 내 보존 항목 없음', d.preserveInSave.length === 0 && d.resetFields.includes('silver'));
  check('RESTART: 트레일러 기록은 세이브 밖 보존', d.preserveOutsideSave.includes('ds:trailerSeen:v1'));
  check('RESTART 후 양쪽 비면 부활 없음',
    auditRestartResurrection({ primary: null, backup: null }).resurrects === false);
  const viaBackup = auditRestartResurrection({ primary: null, backup: s });
  check('백업만 남으면 부활 탐지(폴백)', viaBackup.resurrects === true && viaBackup.via === 'backup');
  const viaPrimary = auditRestartResurrection({ primary: s, backup: null });
  check('주 슬롯 남으면 부활 탐지', viaPrimary.resurrects === true && viaPrimary.via === 'primary');
  check('오염 백업은 부활 아님(격리)',
    auditRestartResurrection({ primary: null, backup: validSave({ v: 2 }) }).resurrects === false);
}

// 8) 터치 타겟 44px 감사
{
  check('기준 44px', MIN_TOUCH_TARGET_PX === 44);
  const ok = auditTouchTargets([
    { id: 'csContinue', width: 160, height: 48 },
    { id: 'csNew', width: 44, height: 44 },
  ]);
  check('44px 이상 통과', ok.ok && ok.checked === 2 && ok.violations.length === 0);
  const bad = auditTouchTargets([
    { id: 'csContinue', width: 160, height: 48 },
    { id: 'tiny', width: 32, height: 48 },
    { id: 'short', width: 80, height: 43.9 },
    { id: 'no-size' },
    { id: 'nan', width: NaN, height: 50 },
    { id: 'hidden-tiny', width: 10, height: 10, visible: false },
  ]);
  check('미달 탐지', bad.ok === false && bad.violations.length === 4);
  check('미달 id 기록', bad.violations.some((v) => v.id === 'tiny' && v.reason === 'below-minimum'));
  check('크기 누락 탐지', bad.violations.some((v) => v.id === 'no-size' && v.reason === 'missing-size'));
  check('숨김 항목 제외', bad.skippedHidden === 1 && !bad.violations.some((v) => v.id === 'hidden-tiny'));
  check('빈 목록은 위반 없음(검사 0)', auditTouchTargets([]).ok === true && auditTouchTargets([]).checked === 0);
  check('비배열 입력 방어', auditTouchTargets(null).ok === true);
}

// 9) 통합 감사 + 결정론 + 순수성(소스 검사)
{
  const s = validSave();
  const before = frozen(s);
  const report = auditMobileSave(s, [{ id: 'csContinue', width: 44, height: 44 }]);
  check('통합: TITLE/CONTINUE/RESTART/멱등/터치 묶음',
    report.title.showContinue && report.continue.ok && report.restart.ok
    && report.idempotency.idempotent && report.touch.ok);
  check('통합: 입력 무변경', frozen(s) === before);
  check('결정론: 같은 입력 같은 판정',
    frozen(auditMobileSave(s, [])) === frozen(auditMobileSave(validSave(), [])));
  check('default export 존재', typeof audit.classifySave === 'function');
  const src = readFileSync(new URL('./mobile_save_audit.js', import.meta.url), 'utf8');
  check('DOM/저장소/난수 미사용', !/document\.|window\.|localStorage|Math\.random/.test(
    src.replace(/\/\/[^\n]*/g, ''),
  ));
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
