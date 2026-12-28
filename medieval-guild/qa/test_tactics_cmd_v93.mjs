// test_tactics_cmd_v93.mjs — 《다크 솔트》 실시간 전술 지휘 MVP(darkchoco_tactics_cmd_v93) Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node medieval-guild/qa/test_tactics_cmd_v93.mjs
//
// 검증 항목
//   A. 한국어 한 줄 명령 파싱 30+ 케이스 (구어체 + 중세 기사단장 어조 + 오인식 방지)
//   B. 원터치 4전술 상태 전환 (charge → assassinate → firepower → rally) + 이력
//   C. 타겟 락 (적 탭 → 우선 집중 → 처치 시 자동 해제 · 무효 대상 거절)
//   D. 0.2× 슬로우모션 타임스케일 복원 (명령 시 1.5초 자동 · 전술 시야 토글 지속)
//   E. 웨이브 승패 판정 (전멸 승리 · 분대 전멸 패배 · 원클릭 retry)
//   F. 바닥 핑(황금 깃발 진형 이동) + 전술 시야 예측(예상 화살표·적 예고 범위)
//   G. 자율 AI 상태기계 (탐색·접근·스킬·회피·지원·집결) 관측
import {
  createTacticsEngine, parseKoreanCommand, TACTICS, ALLY_DEFS, ENEMY_DEFS, WAVES, ARENA, SLOWMO,
  TACTICS_CMD_ID, TACTICS_CMD_VERSION, TACTIC_IDS,
} from '../src/dungeon/darkchoco_tactics_cmd_v93.mjs';

let pass = 0;
let fail = 0;
function check(name, cond, detail) {
  if (cond) { pass += 1; return true; }
  fail += 1;
  console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : ''));
  return false;
}
function section(title) { console.log('\n■ ' + title); }

/* ───────────────────────── A. 한국어 명령 파싱 ───────────────────────── */
section('A. 한국어 한 줄 명령 파싱 (구어체 + 기사단장 어조)');

const PARSE_CASES = [
  // [명령, 기대 전술, 기대 표적, 기대 후퇴]
  ['돌격', 'charge', null, false],
  ['전열을 밀어라', 'charge', null, false],
  ['앞장서라', 'charge', null, false],
  ['공격!', 'charge', null, false],
  ['궁수 끊어', 'assassinate', 'archer', false],
  ['원거리 놈들을 끊어라', 'assassinate', 'archer', false],
  ['궁수 뒤를 잡아라', 'assassinate', 'archer', false],
  ['마법사 잡아', 'firepower', 'caster', false],
  ['마법사를 잡아라', 'firepower', 'caster', false],
  ['주술사 먼저 베어라', 'assassinate', 'caster', false],
  ['마법사 끊어', 'assassinate', 'caster', false],
  ['힐러 먼저', 'firepower', 'healer', false],
  ['사제를 노려라', 'firepower', 'healer', false],
  ['치유사를 먼저 끊어라', 'assassinate', 'healer', false],
  ['모여!', 'rally', null, false],
  ['집결!', 'rally', null, false],
  ['방진을 세워라', 'rally', null, false],
  ['원진을 갖춰라', 'rally', null, false],
  ['후퇴', 'rally', null, true],
  ['물러나라', 'rally', null, true],
  ['성채로 회군하라', 'rally', null, true],
  ['불 질러', 'firepower', null, false],
  ['불을 퍼부어라', 'firepower', null, false],
  ['화염을 퍼부어라', 'firepower', null, false],
  ['화력을 집중하라', 'firepower', null, false],
  ['보스에게 화력을 집중하라', 'firepower', 'boss', false],
  ['집행관을 노려라', 'firepower', 'boss', false],
  ['보스 노려라', 'firepower', 'boss', false],
  ['뒤통수를 노려라', 'assassinate', null, false],
  ['암살', 'assassinate', null, false],
  ['자객을 조준하라', 'firepower', 'assassin', false],
];
check('파싱 케이스 30개 이상', PARSE_CASES.length >= 30, PARSE_CASES.length);
for (const [text, tactic, targetRole, retreat] of PARSE_CASES) {
  const r = parseKoreanCommand(text);
  check(`파싱 "\(${text}\)" ok`, r.ok === true, r);
  check(`파싱 "\(${text}\)" → ${tactic}`, r.tactic === tactic, { got: r.tactic, targetRole: r.targetRole });
  check(`파싱 "\(${text}\)" 표적 ${targetRole}`, r.targetRole === targetRole, { got: r.targetRole });
  check(`파싱 "\(${text}\)" 후퇴 ${retreat}`, r.retreat === retreat, { got: r.retreat });
  check(`파싱 "\(${text}\)" 동료 응답 4개`, Array.isArray(r.replies) && r.replies.length === 4, r.replies);
}

for (const bad of ['', '   ', '!!!', '안녕', '아무도 없다', '오늘 날씨 어때']) {
  const r = parseKoreanCommand(bad);
  check(`무효 명령 "${bad}" 거절`, r.ok === false && r.tactic === null, r);
}
{
  const r = parseKoreanCommand('원거리 놈들을 끊어라');
  check('기사단장 어조 라벨에 암살·궁수 표적 포함', /암살/.test(r.label) && /궁수/.test(r.label), r.label);
  const a = r.replies.find((x) => x.role === 'assassin');
  check('암살 명령 응답에 궁수 언급', !!a && /궁수/.test(a.text), a);
  check('표적 명령 신뢰도 0.9 이상', r.confidence >= 0.9, r.confidence);
}

/* ───────────────────────── B. 4전술 상태 전환 ───────────────────────── */
section('B. 원터치 4전술 상태 전환');
{
  const e = createTacticsEngine({ seed: 7 });
  check('초기 전술 = 돌격', e.state.tactic === 'charge', e.state.tactic);
  check('전술 카탈로그 4종', TACTIC_IDS.length === 4 && TACTIC_IDS.every((id) => !!TACTICS[id] && !!TACTICS[id].label && !!TACTICS[id].crest));
  check('명패 라벨: 돌격·암살·화력·집결', TACTICS.charge.label === '돌격' && TACTICS.assassinate.label === '암살' && TACTICS.firepower.label === '화력' && TACTICS.rally.label === '집결');

  const seq = ['charge', 'assassinate', 'firepower', 'rally'];
  for (const id of seq) {
    const res = e.issueTactic(id, { slowmo: false, source: 'test' });
    check(`issueTactic(${id}) ok`, res.ok === true && e.state.tactic === id, res);
  }
  check('전술 이력 4건', e.state.tacticHistory.length === 4, e.state.tacticHistory.length);
  check('전술 이력 순서 charge→assassinate→firepower→rally',
    e.state.tacticHistory.map((h) => h.to).join('>') === 'charge>assassinate>firepower>rally', e.state.tacticHistory);
  check('잘못된 전술 id 거절', e.issueTactic('nope').ok === false);
  check('응답 말풍선(동료 4명) 생성', e.state.bubbles.length === 4, e.state.bubbles.length);

  // 암살 전술의 상태 배수: 암살자 이속/피해 증가
  e.issueTactic('assassinate', { slowmo: false });
  const assassin = e.state.units.find((u) => u.id === 'a_assassin');
  check('암살 전술 시 암살자 존재', !!assassin && assassin.role === 'assassin');

  // 집결 → 기본 방진 위치
  e.issueTactic('rally', { slowmo: false, retreat: true });
  check('후퇴 집결 → rallyPoint 후방(196,360)', e.state.rallyPoint.x === 196 && e.state.rallyPoint.y === 360, e.state.rallyPoint);
  check('retreatFlag 기록', e.state.retreatFlag === true);
}

/* ───────────────────────── C. 타겟 락 ───────────────────────── */
section('C. 적 탭 타겟 락 · 우선 집중');
{
  const e = createTacticsEngine({ seed: 11 });
  check('초기 targetLock 없음', e.state.targetLock === null);
  check('무효 대상 탭 거절', e.tapEnemy('no-such').ok === false);
  check('아군 id 탭 거절', e.tapEnemy('a_warrior').ok === false);

  const archer = e.state.units.find((u) => u.team === 'enemy' && u.role === 'archer');
  const r = e.tapEnemy(archer.id);
  check('적 탭 → targetLock 설정', r.ok === true && e.state.targetLock === archer.id, r);
  check('탭 후 targetRoleLock 해제', e.state.targetRoleLock === null);
  e.issueTactic('firepower', { slowmo: false });
  advance(e, 400);
  const lockedAllies = e.state.units.filter((u) => u.team === 'ally' && u.alive);
  check('모든 아군이 락 대상(또는 사망 시 null)을 targetId 로 삼음',
    lockedAllies.every((u) => u.targetId === archer.id || !archer.alive), lockedAllies.map((u) => [u.role, u.targetId]));
  const snap = e.getSnapshot();
  check('스냅샷 targetLock 반영', snap.targetLock === archer.id);

  // 락 대상 처치까지 진행 → 사망 시 자동 락 해제
  let guard = 0;
  while (archer.alive && e.state.status === 'fighting' && guard < 2000) { e.step(50); guard += 1; }
  check('락 대상 처치됨', archer.alive === false, { hp: archer.hp, guard });
  check('처치 시 targetLock 자동 해제', e.state.targetLock !== archer.id, e.state.targetLock);
  check('사망 대상 재탭 거절', e.tapEnemy(archer.id).ok === false);

  // 수동 해제
  const grunt = e.state.units.find((u) => u.team === 'enemy' && u.alive && u.role === 'grunt');
  if (grunt) {
    e.tapEnemy(grunt.id);
    e.clearTargetLock();
    check('clearTargetLock 해제', e.state.targetLock === null && e.state.targetRoleLock === null);
  }

  // 명령 파서의 표적 지정 → 일치 적 자동 락
  const e2 = createTacticsEngine({ seed: 3 });
  const p = e2.issueKoreanCommand('마법사 잡아', { slowmo: false });
  const caster = e2.state.units.find((u) => u.team === 'enemy' && u.role === 'caster');
  check('한국어 표적 명령 → targetRoleLock=caster', p.ok && e2.state.targetRoleLock === 'caster', e2.state.targetRoleLock);
  check('한국어 표적 명령 → 주술사 자동 락', e2.state.targetLock === caster.id, { lock: e2.state.targetLock, caster: caster.id });
}

/* ───────────────────────── D. 슬로우모션 타임스케일 ───────────────────────── */
section('D. 0.2× 슬로우모션 · 1.5초 후 타임스케일 복원');
{
  const e = createTacticsEngine({ seed: 5 });
  check('기본 timeScale 1', e.getTimeScale() === 1 && e.state.timeScale === 1);

  // 명령 시 1.5초 자동 슬로우
  const res = e.issueTactic('firepower');
  check('명령 → slowmoRemainingMs 1500', e.state.slowmoRemainingMs === SLOWMO.durationMs && res.slowmoMs === 1500, e.state.slowmoRemainingMs);
  check('명령 직후 timeScale 0.2', e.getTimeScale() === SLOWMO.scale && e.state.timeScale === 0.2, e.getTimeScale());

  const t0 = e.state.time;
  advance(e, 1500, 25);
  const gameAdvanced = e.state.time - t0;
  check('슬로우 1.5초(실시간) 동안 게임 시간 ≈ 0.3초(0.2×)', Math.abs(gameAdvanced - 0.3) < 0.02, gameAdvanced);
  check('1.5초 경과 후 slowmoRemainingMs 0', e.state.slowmoRemainingMs === 0, e.state.slowmoRemainingMs);
  check('1.5초 경과 후 timeScale 자동 복원 1.0', e.getTimeScale() === 1 && e.state.timeScale === 1, { ts: e.getTimeScale(), stateTs: e.state.timeScale });

  const t1 = e.state.time;
  advance(e, 500, 25);
  check('복원 후 0.5초(실시간) → 게임 시간 ≈ 0.5초', Math.abs((e.state.time - t1) - 0.5) < 0.02, e.state.time - t1);

  // 슬로우 유지 중 추가 명령 → 연장
  e.issueTactic('rally');
  advance(e, 800, 25);
  check('슬로우 중간 timeScale 0.2 유지', e.getTimeScale() === 0.2);
  const res2 = e.issueTactic('charge');
  check('중첩 명령 시 슬로우 최대 1500ms 로 연장', e.state.slowmoRemainingMs > 700 && e.state.slowmoRemainingMs <= 1500, e.state.slowmoRemainingMs);
  advance(e, 1600, 25);
  check('연장 후에도 자동 복원', e.getTimeScale() === 1 && e.state.slowmoRemainingMs === 0);

  // 전술 시야 토글: 지속 0.2× → 끄면 1.0×
  e.setTacticsView(true);
  check('전술 시야 ON → timeScale 0.2', e.getTimeScale() === 0.2 && e.state.tacticsView === true);
  const t2 = e.state.time;
  advance(e, 1000, 25);
  check('전술 시야 1초 → 게임 시간 0.2초', Math.abs((e.state.time - t2) - 0.2) < 0.02, e.state.time - t2);
  check('전술 시야는 자동 복원되지 않음', e.getTimeScale() === 0.2);
  e.setTacticsView(false);
  check('전술 시야 OFF → timeScale 1 복원', e.getTimeScale() === 1 && e.state.tacticsView === false);
  advance(e, 300, 25);
  check('전술 시야 OFF 후 정상 속도', e.getTimeScale() === 1);
  e.toggleTacticsView();
  check('toggleTacticsView ON', e.state.tacticsView === true && e.getTimeScale() === 0.2);
  e.toggleTacticsView();
  check('toggleTacticsView OFF', e.state.tacticsView === false && e.getTimeScale() === 1);

  // 슬로우 중 발행된 예측 데이터
  e.setTacticsView(true);
  const fc = e.getForecast();
  check('전술 시야 active + 동료 4명 예상 화살표', fc.active === true && fc.arrows.length === 4, fc.arrows.length);
  check('화살표마다 방향/길이 유효', fc.arrows.every((a) => Number.isFinite(a.dirX) && Number.isFinite(a.dirY) && a.len > 0));
  e.setTacticsView(false);
  check('전술 시야 OFF → forecast 비활성', e.getForecast().active === false);
}

/* ───────────────────────── F. 바닥 핑 · 진형 이동 ───────────────────────── */
section('F. 바닥 핑(황금 깃발) + 진형 이동 + 예측');
{
  const e = createTacticsEngine({ seed: 9 });
  e.issueTactic('charge', { slowmo: false });
  const ping = e.pingGround(520, 300);
  check('핑 생성', !!ping && ping.x === 520 && ping.y === 300 && e.state.pings.length === 1, ping);
  check('핑 → moveOrder 설정', !!e.state.moveOrder && e.state.moveOrder.x === 520 && e.state.moveOrder.until > e.state.time);
  check('핑 → rallyPoint 갱신', e.state.rallyPoint.x === 520 && e.state.rallyPoint.y === 300);

  const before = e.state.units.filter((u) => u.team === 'ally').map((u) => Math.hypot(u.x - 520, u.y - 300));
  advance(e, 1800, 50);
  const after = e.state.units.filter((u) => u.team === 'ally').map((u) => Math.hypot(u.x - 520, u.y - 300));
  check('분대가 핑 지점으로 진형 이동(평균 거리 감소)', after.reduce((a, b) => a + b, 0) < before.reduce((a, b) => a + b, 0) - 30, { before, after });
  check('이동 중 아군 상태 = rally(진형 이동)', e.state.units.filter((u) => u.team === 'ally').every((u) => u.state === 'rally' || u.state === 'evade'), e.state.units.map((u) => u.state));
  // 진형 슬롯이 겹치지 않게 분산(4명 각자 다른 슬롯)
  const slots = e.state.units.filter((u) => u.team === 'ally').map((u) => ({ x: Math.round(u.x / 20), y: Math.round(u.y / 20) }));
  check('4인 진형 슬롯 분산(겹침 없음)', new Set(slots.map((s) => s.x + ',' + s.y)).size === 4, slots);

  // 핑 좌표 클램핑
  const clamped = e.pingGround(-999, 99999);
  check('핑 좌표 아레나 경계 클램핑', clamped.x >= ARENA.pad && clamped.y <= ARENA.h - ARENA.pad, clamped);
  check('핑 최대 3개 유지', e.state.pings.length <= 3, e.state.pings.length);

  // 예측: ping 이동 목표가 forecast 화살표에 반영
  e.setTacticsView(true);
  const fc = e.getForecast();
  check('전술 시야에서 동료 화살표 4개', fc.arrows.length === 4);
  e.setTacticsView(false);
}

/* ───────────────────────── G. 자율 AI 상태기계 ───────────────────────── */
section('G. 자율 AI 상태기계 (탐색·접근·스킬·회피·지원·집결)');
{
  const e = createTacticsEngine({ seed: 2 });
  const seen = new Set();
  // 지원(support): 마법사를 크게 다치게 한 뒤 전사가 곧장 달려가 엄호하는지
  const mage = e.state.units.find((u) => u.id === 'a_mage');
  mage.hp = mage.maxHp * 0.4;
  e.issueTactic('firepower', { slowmo: false });
  let supportSeen = false;
  for (let i = 0; i < 40 && !supportSeen; i += 1) {
    e.step(25);
    const w = e.state.units.find((u) => u.id === 'a_warrior');
    if (w.state === 'support') supportSeen = true;
    for (const u of e.state.units) if (u.team === 'ally' && u.alive) seen.add(u.state);
  }
  check('지원(support): 동료 위기 시 전사가 달려가 엄호', supportSeen, [...seen]);

  // 집결(rally)
  e.issueTactic('rally', { slowmo: false });
  advance(e, 200, 25);
  check('집결(rally): 명령 시 아군 상태 rally', e.state.units.filter((u) => u.team === 'ally').every((u) => u.state === 'rally' || u.state === 'evade'), e.state.units.map((u) => u.state));
  seen.add('rally');

  // 접근/스킬/회피는 전투가 이어지면 자연 발생
  e.issueTactic('charge', { slowmo: false });
  let guard = 0;
  while (guard < 1200 && e.state.status === 'fighting' && e.state.waveIndex === 0) {
    e.step(50); guard += 1;
    for (const u of e.state.units) if (u.team === 'ally' && u.alive) seen.add(u.state);
  }
  check('접근(approach) 상태 발생', seen.has('approach'), [...seen]);
  check('스킬(skill) 상태 발생', seen.has('skill'), [...seen]);
  check('자율 교전으로 제1물결 돌파', e.state.waveIndex >= 1 || e.state.status === 'victory' || e.state.status === 'defeat', e.state.status);
  // 물결 사이(적 없음) 또는 전투 중 회피/탐색 관측
  if (e.state.intermission) {
    advance(e, 100, 25);
    for (const u of e.state.units) if (u.team === 'ally' && u.alive) seen.add(u.state);
  }
  check('AI 상태 최소 4종 이상 관측', seen.size >= 4, [...seen]);
}

/* ───────────────────────── E. 웨이브 승패 판정 ───────────────────────── */
section('E. 웨이브 승패 판정 · 원클릭 재도전');
{
  // 패배: 분대 전멸
  const eLose = createTacticsEngine({ seed: 1 });
  for (const u of eLose.state.units) {
    if (u.team === 'ally') { u.hp = 0; u.alive = false; }
  }
  advance(eLose, 100, 25);
  check('분대 전멸 → status defeat', eLose.state.status === 'defeat', eLose.state.status);
  check('패배 result.outcome = defeat', !!eLose.state.result && eLose.state.result.outcome === 'defeat' && eLose.state.result.survivors === 0, eLose.state.result);
  const aliveBeforeRetry = eLose.state.units.filter((u) => u.team === 'ally' && u.alive).length;
  eLose.retry();
  check('패배 후 retry() → 다시 전투 중', eLose.state.status === 'fighting' && eLose.state.result === null, eLose.state.status);
  check('retry 후 아군 4명 부활 · 제1물결 재소환', aliveBeforeRetry === 0 && eLose.state.units.filter((u) => u.team === 'ally' && u.alive).length === 4 && eLose.state.waveIndex === 0 && eLose.state.units.filter((u) => u.team === 'enemy' && u.alive).length === WAVES[0].enemies.length);

  // 승리: 명령 전략으로 실제 1판 완주(기본 시드 · 결정적)
  const e = createTacticsEngine({ seed: 0x51a7 });
  let realMs = 0;
  let cmdTimer = 0;
  let last = '';
  let rallySince = -1;
  const waveSeen = new Set();
  const hasAlive = (role) => e.state.units.find((u) => u.team === 'enemy' && u.alive && u.role === role);
  while (e.state.status === 'fighting' && realMs < 180000) {
    e.step(50); realMs += 50; cmdTimer -= 50;
    waveSeen.add(e.state.waveIndex);
    if (cmdTimer > 0) continue;
    cmdTimer = 1500;
    const allies = e.state.units.filter((u) => u.team === 'ally' && u.alive);
    if (!allies.length) break;
    const lowest = Math.min(...allies.map((a) => a.hp / a.maxHp));
    let cmd = null;
    if (e.state.tactic === 'rally') {
      rallySince = rallySince < 0 ? realMs : rallySince;
      if (lowest > 0.6 || realMs - rallySince > 4500) {
        rallySince = -1;
        cmd = hasAlive('boss') ? '보스에게 화력을 집중하라' : '돌격';
      }
    } else {
      rallySince = -1;
      if (lowest < 0.42) cmd = '방진을 세워라';
      else if (hasAlive('healer')) cmd = '힐러 먼저 끊어라';
      else if (hasAlive('caster')) cmd = '마법사 잡아';
      else if (hasAlive('archer')) cmd = '궁수 끊어';
      else if (hasAlive('boss')) cmd = '보스에게 화력을 집중하라';
      else if (hasAlive('grunt')) cmd = '돌격';
    }
    if (cmd && cmd !== last) { e.issueKoreanCommand(cmd); last = cmd; }
  }
  check('명령 지휘로 제1·2물결 모두 진행', waveSeen.has(0) && waveSeen.has(1), [...waveSeen]);
  check('최종 승리(victory)', e.state.status === 'victory', { status: e.state.status, time: e.state.time, kills: e.state.stats.kills });
  check('승리 result.outcome = victory · 웨이브 2/2', !!e.state.result && e.state.result.outcome === 'victory' && e.state.result.wave === 2 && e.state.result.waveCount === 2, e.state.result);
  check('적 전멸(15기 제거)', e.state.result && e.state.result.kills === WAVES[0].enemies.length + WAVES[1].enemies.length && e.state.units.filter((u) => u.team === 'enemy' && u.alive).length === 0, e.state.result && e.state.result.kills);
  check('1판 소요 45~120초 (실시간)', realMs >= 40000 && realMs <= 130000, realMs / 1000);
  check('명령 통계 기록(commands >= 5)', e.state.stats.commands >= 5, e.state.stats.commands);
  check('승리 후에도 step 안전(예외 0)', (() => { try { e.step(100); return true; } catch { return false; } })());

  // 승리 후 retry
  e.retry();
  check('승리 후 retry → fighting · wave 0 · 적 재소환', e.state.status === 'fighting' && e.state.waveIndex === 0 && e.state.units.filter((u) => u.team === 'enemy' && u.alive).length === WAVES[0].enemies.length);
}

/* ───────────────────────── H. 동료 순차 합류 · 전술 해금 ───────────────────────── */
section('H. 동료 순차 합류 · 전술 순차 해금 (암살 → 화력 → 집결)');
{
  const e = createTacticsEngine({ seed: 0x51a7, sequential: true });
  const snap0 = e.getSnapshot();
  check('순차 모드: 시작 시 주인공(전사) 1명', snap0.allies === 1 && snap0.joinedRoles.join(',') === 'warrior', snap0.joinedRoles);
  check('순차 모드: 시작 해금은 돌격뿐', snap0.unlockedTactics.join(',') === 'charge', snap0.unlockedTactics);
  check('순차 모드: 미합류 동료는 pendingJoins 3명', snap0.pendingJoins.join(',') === 'assassin,mage,archer', snap0.pendingJoins);
  const lockedT = e.issueTactic('assassinate');
  check('잠긴 전술 issueTactic 거절(locked)', lockedT.ok === false && lockedT.error === 'locked', lockedT);
  const lockedC = e.issueKoreanCommand('궁수 끊어', { slowmo: false });
  check('잠긴 전술 한국어 명령도 거절 + 안내 문구', lockedC.ok === false && lockedC.locked === true && /열리지 않았/.test(lockedC.note), lockedC.note);
  check('거절된 명령은 전술 상태를 바꾸지 않음', e.state.tactic === 'charge' && e.state.slowmoRemainingMs === 0);

  advance(e, 4300, 50); // 4.2s 실시간 → 암살자 합류
  check('4.2초 후 암살자(실비아) 합류', e.state.units.find((u) => u.id === 'a_assassin').joined === true && e.getSnapshot().allies === 2);
  check('암살 합류 → 암살 전술 해금', e.state.unlockedTactics.includes('assassinate'), e.state.unlockedTactics);
  check('합류 시 짧은 슬로우모션 발동', e.state.slowmoRemainingMs > 0, e.state.slowmoRemainingMs);
  const joinBubble = e.state.bubbles.find((b) => b.unitId === 'a_assassin');
  check('합류 한 줄 명대사 말풍선', !!joinBubble && /뒤는 제가/.test(joinBubble.text), joinBubble && joinBubble.text);
  check('합류 후 암살 전술 사용 가능', e.issueTactic('assassinate', { slowmo: false }).ok === true);

  advance(e, 4900, 50); // 누적 9.2s → 마법사 합류
  check('9초 후 마법사(모르간) 합류 + 화력 해금', e.state.units.find((u) => u.id === 'a_mage').joined === true && e.state.unlockedTactics.includes('firepower'), e.state.unlockedTactics);
  advance(e, 4900, 50); // 누적 14.1s → 궁수 합류
  check('13.8초 후 궁수(로웬) 합류 + 집결 해금', e.state.units.find((u) => u.id === 'a_archer').joined === true && e.state.unlockedTactics.includes('rally'), e.state.unlockedTactics);
  check('합류 순서 기록: assassin → mage → archer', e.state.joinsLog.map((j) => j.role).join(',') === 'assassin,mage,archer', e.state.joinsLog.map((j) => j.role));
  check('합류 후 4인 분대 · 4전술 전부 해금', e.getSnapshot().allies === 4 && TACTIC_IDS.every((id) => e.state.unlockedTactics.includes(id)));

  // `4인 합류` 빠른 버튼
  const e2 = createTacticsEngine({ seed: 2, sequential: true });
  e2.step(100);
  const ja = e2.joinAllCompanions();
  check('4인 합류 버튼 → 남은 3명 즉시 합류', ja.ok === true && ja.joined === 3 && e2.getSnapshot().allies === 4, ja);
  check('4인 합류 버튼 → 네 전술 전부 해금', TACTIC_IDS.every((id) => e2.state.unlockedTactics.includes(id)));
  check('4인 합류 버튼 → 슬로우모션 1회', e2.state.slowmoRemainingMs > 0 && e2.state.slowmoRemainingMs <= 1300, e2.state.slowmoRemainingMs);
  e2.retry();
  check('retry 후에도 순차 모드 유지(전사 1명 · 돌격만)', e2.state.sequential === true && e2.getSnapshot().allies === 1 && e2.state.unlockedTactics.join(',') === 'charge');
}

/* ───────────────────────── H-2. 순차 합류 모드 실제 1판 완주 ───────────────────────── */
{
  const e3 = createTacticsEngine({ seed: 0x51a7, sequential: true });
  const hasA = (role) => e3.state.units.find((u) => u.team === 'enemy' && u.alive && u.role === role);
  let realMs = 0;
  let cmdTimer = 0;
  let last = '';
  let rallySince = -1;
  while (e3.state.status === 'fighting' && realMs < 180000) {
    e3.step(50); realMs += 50; cmdTimer -= 50;
    if (cmdTimer > 0) continue;
    cmdTimer = 1500;
    const allies = e3.state.units.filter((u) => u.team === 'ally' && u.alive && u.joined !== false);
    if (!allies.length) break;
    const un = e3.state.unlockedTactics;
    const lowest = Math.min(...allies.map((a) => a.hp / a.maxHp));
    let cmd = null;
    if (e3.state.tactic === 'rally') {
      rallySince = rallySince < 0 ? realMs : rallySince;
      if (lowest > 0.6 || realMs - rallySince > 4500) { rallySince = -1; cmd = hasA('boss') ? '보스에게 화력을 집중하라' : '돌격'; }
    } else {
      rallySince = -1;
      if (lowest < 0.42 && un.includes('rally')) cmd = '방진을 세워라';
      else if (hasA('healer') && un.includes('assassinate')) cmd = '힐러 먼저 끊어라';
      else if (hasA('caster') && un.includes('firepower')) cmd = '마법사 잡아';
      else if (hasA('archer') && un.includes('assassinate')) cmd = '궁수 끊어';
      else if (hasA('boss') && un.includes('firepower')) cmd = '보스에게 화력을 집중하라';
      else if (hasA('grunt')) cmd = '돌격';
    }
    if (cmd && cmd !== last) { const r = e3.issueKoreanCommand(cmd); if (r.ok) last = cmd; }
  }
  check('순차 합류 모드(전사 1명 출발) 실제 1판 승리', e3.state.status === 'victory', { status: e3.state.status, realMs, kills: e3.state.stats.kills });
  check('순차 자동 합류 3명 완료 · 네 전술 전부 해금', e3.state.joinsLog.length === 3 && TACTIC_IDS.every((id) => e3.state.unlockedTactics.includes(id)), e3.state.joinsLog.map((j) => j.role));
  check('순차 모드 1판 60~120초 · 명령 5회 이상', realMs >= 60000 && realMs <= 130000 && e3.state.stats.commands >= 5, { realMs, cmds: e3.state.stats.commands });
}

/* ───────────────────────── 공통 헬퍼 ───────────────────────── */
function advance(engine, ms, chunk = 50) {
  let remain = ms;
  while (remain > 0) {
    const s = Math.min(chunk, remain);
    engine.step(s);
    remain -= s;
  }
}

/* ───────────────────────── 요약 ───────────────────────── */
section('요약');
check('모듈 ID/버전 상수', TACTICS_CMD_ID === 'darkchoco_tactics_cmd_v93' && !!TACTICS_CMD_VERSION);
check('분대 4직업(전사·마법사·암살자·궁수)', ALLY_DEFS.map((a) => a.role).join(',') === 'warrior,mage,assassin,archer');
check('적 5종(보병·궁수·주술사·사제·보스)', ['grunt', 'archer', 'caster', 'healer', 'boss'].every((r) => !!ENEMY_DEFS[r]));
console.log(`\n${pass} PASS · ${fail} FAIL`);
if (fail > 0) process.exit(1);
