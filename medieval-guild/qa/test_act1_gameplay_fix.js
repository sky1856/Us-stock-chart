// test_act1_gameplay_fix.js — 《다크 솔트》 ?v=89 1막 게임성 보완 회귀 테스트(Draft PR · 액트잠금 M10 / M9 / L2 / L4 / L5)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_act1_gameplay_fix.js
//
//  · M10  Lv.1 신규 캐릭터의 액트 지도 ACT II·III(및 포탈 2·3층) 직행 잠금 — 해금 원천은 b5.townField(defeatedBosses) 하나.
//         ?v=89 보완: UI 차단 + fsm 권위 상태 게이트(DUNGEON_WARP floor 2·3 / GUILD_ABYSS_RIFT / ENTER_DUNGEON raid) — 직접 dispatch 도 차단.
//  · M9   보스 격파 순간 41,891·80,437 같은 비정상 대미지 숫자 폭주 — 원인은 QA killAll() 이 damageEnemy(en, 999) 로
//         ×999 가짜 피해를 실전 산식에 넣고, damageEnemy 의 대미지 숫자 표기만 source!=='debug' 가드 밖에 있던 것.
//         → killAll 은 hp=0 → killEnemy 정규 처치로 바꾸고, damageEnemy 는 debug 처치에 숫자를 띄우지 않는다.
//  · L2   선택지 reply 의 겹따옴표(““…”) 제거(데이터 따옴표 + 템플릿 따옴표).
//  · L4   보스 격파 직후 '50% 이하 광폭화 대비' 체크가 ◇ 로 되돌아가던 상태 역전 수정.
//  · L5   3막 던전 → 마을 귀환 후 상단 막 표기가 '제3막 · 거점' 으로 남던 문제(거점은 항상 제1막 허브).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import * as Fix from '../src/dungeon/act1_gameplay_fix_v89.js';
import { createTownFieldState, recordBossDefeat } from '../src/rpg/town_field_gates.js';
import { batch5ActProgress, batch5SyncTownProgress } from '../src/dungeon/batch5_blocks.js';
import { rollDamage, floorClearTarget } from '../src/dungeon/rules.js';
import { STORY_BEATS } from '../src/dungeon/story.js';
import { createInitialState } from '../src/state.js';
import { reduce, can } from '../src/fsm.js';
import * as GuildModules from '../src/dungeon/guild_modules.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const ui = readFileSync(path.join(MG, 'src/dungeon_ui.js'), 'utf8');
const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
const fsm = readFileSync(path.join(MG, 'src/fsm.js'), 'utf8');
const mod = readFileSync(path.join(MG, 'src/dungeon/act1_gameplay_fix_v89.js'), 'utf8');

let pass = 0; let fail = 0;
function check(name, cond) { if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name); } }
const sliceBetween = (src, a, b) => { const i = src.indexOf(a); if (i < 0) return ''; const j = b ? src.indexOf(b, i) : -1; return j > i ? src.slice(i, j) : src.slice(i, i + 4000); };

/* ════════════════════════════════════════════════════════════════════
   1) M10 — 액트 지도·포탈 층 직행 잠금 (순수 게이트 · 실제 관문 원장 연동)
   ════════════════════════════════════════════════════════════════════ */
{
  check('ACT_LOCK_TABLE: act2 잠금 문구 = "제1막을 완료하면 열립니다."', Fix.ACT_LOCK_TABLE.act2.lockMessage === '제1막을 완료하면 열립니다.');
  check('ACT_LOCK_TABLE: act3 잠금 문구 = "제2막을 완료하면 열립니다."', Fix.ACT_LOCK_TABLE.act3.lockMessage === '제2막을 완료하면 열립니다.');
  check('ACT_LOCK_TABLE: act4(균열) = 아즈고라스 처치 후 개방', /아즈고라스/.test(Fix.ACT_LOCK_TABLE.act4.lockMessage));
  check('ACT_LOCK_TABLE: 1막은 잠금 없음(lockMessage null)', Fix.ACT_LOCK_TABLE.act1.lockMessage === null);

  // 실제 b5.townField 원장으로 진행 사슬 검증
  const freshTf = createTownFieldState();
  const freshProg = batch5ActProgress({ b5: { townField: freshTf } });
  check('신규 저장: b5 진행도 = 1막만 해금 [true,false,false,false]', freshProg.map((p) => p.unlocked).join(',') === 'true,false,false,false');

  const L = (prog, id, opts) => Fix.actLockState(prog, id, opts || { currentFloor: 0 });
  check('M10: Lv.1 신규 캐릭터 ACT I 출정 가능', L(freshProg, 'act1').locked === false && L(freshProg, 'act1').allowed === true);
  check('M10: Lv.1 신규 캐릭터 ACT II 잠금 + "제1막을 완료하면 열립니다." 반환', L(freshProg, 'act2').locked === true && L(freshProg, 'act2').allowed === false && L(freshProg, 'act2').message === '제1막을 완료하면 열립니다.');
  check('M10: Lv.1 신규 캐릭터 ACT III 잠금 + "제2막을 완료하면 열립니다." 반환', L(freshProg, 'act3').locked === true && L(freshProg, 'act3').message === '제2막을 완료하면 열립니다.');
  check('M10: 신규 캐릭터 ACT IV(균열) 잠금 유지', L(freshProg, 'act4').locked === true);
  check('M10: 모르는 액트 id 는 막지 않음(안전 기본값)', Fix.actLockState(freshProg, 'nope', {}).locked === false);

  // 실제 클리어 플래그 사슬: 1층 정화 → boss_andariel, 2층 정화 → boss_duriel, 아즈고라스(blood_lord) → boss_mephisto
  const r1 = recordBossDefeat(freshTf, 'boss_andariel');
  const prog1 = batch5ActProgress({ b5: { townField: r1.state } });
  check('1층 정화(boss_andariel) → ACT II 해금', L(prog1, 'act2').locked === false && L(prog1, 'act3').locked === true);
  const r2 = recordBossDefeat(r1.state, 'boss_duriel');
  const prog2 = batch5ActProgress({ b5: { townField: r2.state } });
  check('2층 정화(boss_duriel) → ACT III 해금 · ACT IV 는 아직 잠금', L(prog2, 'act3').locked === false && L(prog2, 'act4').locked === true);
  const r3 = recordBossDefeat(r2.state, 'boss_mephisto');
  const prog3 = batch5ActProgress({ b5: { townField: r3.state } });
  check('아즈고라스 격파(boss_mephisto) → ACT IV(균열) 해금', L(prog3, 'act4').locked === false);

  // 순서 위반은 관문 원장 자체가 거부한다(잠금 우회 근거 기록 불가)
  const bad = recordBossDefeat(createTownFieldState(), 'boss_duriel');
  check('관문 원장: 1막 미완료 상태의 boss_duriel 기록은 act_locked 로 거부', bad.ok === false && bad.reason === 'act_locked');

  // 이미 그 층에 있는 진행 중 원정은 잠금으로 되돌리지 않는다
  check('현재 2층 진행 중이면 ACT II 직행(다시 도전) 허용', Fix.actLockState(freshProg, 'act2', { currentFloor: 2 }).locked === false && Fix.actLockState(freshProg, 'act2', { currentFloor: 2 }).alreadyThere === true);
  check('3층에 있어도 ACT II(2층)는 잠금 유지', Fix.actLockState(freshProg, 'act2', { currentFloor: 3 }).locked === true);
  check('균열(act4)은 현재층 예외 없음', Fix.actLockState(freshProg, 'act4', { currentFloor: 3 }).locked === true);

  // 포탈 층 선택(1·2·3층)도 같은 게이트
  check('포탈: 1층은 항상 허용', Fix.floorLockState(freshProg, 1).locked === false);
  check('포탈: Lv.1 2층·3층 잠금', Fix.floorLockState(freshProg, 2).locked === true && Fix.floorLockState(freshProg, 3).locked === true);
  check('포탈: 1막 완료 후 2층만 해금', Fix.floorLockState(prog1, 2).locked === false && Fix.floorLockState(prog1, 3).locked === true);
  check('포탈: 없는 층 번호는 막지 않음', Fix.floorLockState(freshProg, 0).locked === false && Fix.floorLockState(freshProg, 9).locked === false);

  // 실제 클리어 플래그 배선(fsm.js) 확인 — 잠금 해금의 원천이 실제 보스 격파 기록인지
  check('fsm: 1층 정화 → syncGateActBoss(s, \'boss_andariel\')', fsm.indexOf("if (run.floor === 1) syncGateActBoss(s, 'boss_andariel');") >= 0);
  check('fsm: 2층 정화 → syncGateActBoss(s, \'boss_duriel\')', fsm.indexOf("else if (run.floor === 2) syncGateActBoss(s, 'boss_duriel');") >= 0);
  check('fsm: 보스 승리 정산(blood_lord) → syncGateActBoss(s, \'boss_mephisto\')', fsm.indexOf("syncGateActBoss(s, 'boss_mephisto');") >= 0);
  const settle = sliceBetween(fsm, 'function settleBossVictoryCore', 'function snapshotVictoryState');
  check('fsm: settleBossVictoryCore 안에서 boss_mephisto 기록', settle.indexOf("syncGateActBoss(s, 'boss_mephisto')") >= 0);

  // dungeon_ui.js 배선 확인
  const actMapGoBody = sliceBetween(ui, 'function actMapGo(act)', 'function tryLockLandscape');
  const iLock = actMapGoBody.indexOf('Act1FixV89.actLockState(');
  const iWarp = actMapGoBody.indexOf("type: 'DUNGEON_WARP'");
  check('dungeon_ui: actMapGo 가 DUNGEON_WARP 전에 actLockState 로 잠금을 검사', iLock >= 0 && iWarp > iLock);
  check('dungeon_ui: 잠금다면 안내 문구를 toast 로 반환하고 return', /if \(lock\.locked\) \{ env\.toast\?\.\(lock\.message\); return lock\.message; \}/.test(actMapGoBody));
  check('dungeon_ui: actmap-go 액션은 actMapGo 를 호출', ui.indexOf("case 'actmap-go': actMapGo(data.act); break;") >= 0);

  const warpCase = sliceBetween(ui, "case 'warp': {", "case 'field-open':");
  check('dungeon_ui: 포탈 warp 액션도 floorLockState 로 잠금 검사', warpCase.indexOf('Act1FixV89.floorLockState(') >= 0 && warpCase.indexOf("type: 'DUNGEON_WARP'") >= 0);
  check('dungeon_ui: 잠긴 warp 는 DUNGEON_WARP 를 디스패치하지 않고 break', /if \(lk\.locked\) \{ env\.toast\?\.\(lk\.message\); renderModal\(\); break; \}/.test(warpCase));
  // ?v=89 보완 — 잠금 액트의 현재 층(구세이브 진행 중 원정)은 '다시 도전'도 새 원정(TO_VILLAGE→WARP)을 열지 않는다(제한된 resume)
  check('dungeon_ui: actMapGo alreadyThere(잠금 액트 현재 층)는 모달만 닫고 새 원정 WARP 를 보내지 않는다', actMapGoBody.indexOf('if (lock.alreadyThere) { closeModal();') >= 0 && actMapGoBody.indexOf('if (lock.alreadyThere)') < iWarp);

  const actMapModal = sliceBetween(ui, "} else if (modal.type === 'actmap') {", "} else if (modal.type === 'tavern') {");
  check('dungeon_ui: 액트 지도 핀·카드가 actLockOf(actLockState) 하나로 잠금 판정', actMapModal.indexOf("const actLockOf = (a) => Act1FixV89.actLockState(gateActs, a.id, { currentFloor: curFloor });") >= 0);
  check('dungeon_ui: 잠금 카드는 dg-am-lock 안내 문구 · 즉시 출정 버튼 미노출', actMapModal.indexOf("action = `<span class=\"dg-am-lock\">🔒 ${esc(lock.message)}</span>`;") >= 0);
  check('dungeon_ui: 잠금 핀 is-locked + title 에 잠금 문구', /const locked = lock\.locked;/.test(actMapModal) && actMapModal.indexOf("${locked ? ' 🔒 ' + lock.message : ''}") >= 0);
  check('dungeon_ui: 옛 무조건 잠금식(a.rift && !abyssUnlocked) 제거', actMapModal.indexOf('a.rift && !abyssUnlocked') < 0);

  const portalModal = sliceBetween(ui, "if (modal.type === 'portal') {", "} else if (modal.type === 'field') {");
  check('dungeon_ui: 포탈 모달 2·3층 버튼도 floorLockState 로 disabled + 잠금 문구', portalModal.indexOf('floorLk2.locked') >= 0 && portalModal.indexOf('floorLk3.locked') >= 0 && portalModal.indexOf('disabled aria-disabled="true"') >= 0);
}

/* ════════════════════════════════════════════════════════════════════
   2) M9 — 보스 격파 순간 비정상 대미지 숫자 폭주 (원인 재현 + 로직 수정 계약)
   ════════════════════════════════════════════════════════════════════ */
{
  // 원인 재현 — killAll() 이 쓰던 damageEnemy(en, 999, {source:'debug'}) 의 산식: atk × 999 × (치명타 배율 등).
  // 1~3층을 정화한 Lv.4~6 전사(atk≈42)에서 999×42 = 41,958 → 화면에 보인 "41,891·43,187·45,179·42,180" 과 일치한다.
  const visRng = () => { let s = 7; return { next() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; } }; };
  const oldDebugRoll = rollDamage(visRng(), 42, 10, { crit: 0.12, critMult: 1.75, mult: 999, variance: 0.09 });
  check('원인 재현: atk 42 × 999(death debug) → 4만~7만대 피해(41,891·43,187 급)', oldDebugRoll.dmg >= 38000 && oldDebugRoll.dmg <= 76000);
  // 정상 전투 배율(전사 최대 스킬 계수 3.2 · 치명타 1.75)로는 그 크기가 나올 수 없다.
  const maxNormal = 42 * 3.2 * 1.09 * 1.75;
  check('정상 산식 상한(계수 3.2 · 치명타 1.75)은 41,891 미만 — 폭주는 ×999 디버그 피해에서만 나온다', maxNormal < 1000);
  check('M9: shouldShowDamageNumber("debug") === false', Fix.shouldShowDamageNumber('debug') === false);
  check('M9: shouldShowDamageNumber("attack") === true · undefined 도 표시', Fix.shouldShowDamageNumber('attack') === true && Fix.shouldShowDamageNumber(undefined) === true);

  const stripComments = (t) => t.replace(/\/\/[^\n]*/g, '');
  const killAllBody = sliceBetween(d3, 'killAll() {', 'hurtBossTo(pct)');
  check('M9: killAll 이 더 이상 damageEnemy(en, 999) 을 쓰지 않는다', stripComments(killAllBody).indexOf('damageEnemy') < 0 && stripComments(killAllBody).indexOf('999') < 0);
  check('M9: killAll 은 hp=0 → killEnemy(en) 정규 처치 경로(전리품·경험치 유지)', /en\.hp = 0;\s*killEnemy\(en\);/.test(stripComments(killAllBody)));
  check('M9: dungeon3d 코드에 ×999 debug 피해 호출이 남아 있지 않다', stripComments(d3).indexOf('damageEnemy(en, 999') < 0);

  const dmgBody = sliceBetween(d3, 'function damageEnemy(en, mult,', 'let _visSeq = 1;');
  check('M9: damageEnemy 가 shouldShowDamageNumber(source) 가드로 숫자 표기를 판정', dmgBody.indexOf('const showDmgNumber = Act1FixV89.shouldShowDamageNumber(source);') >= 0);
  check('M9: GPU 대미지 아틀라스 spawn 이 showDmgNumber 가드 안', /if \(showDmgNumber && V48\.damage\) \{/.test(dmgBody));
  check('M9: DOM 폴백 floatText 도 showDmgNumber 가드 안', /if \(showDmgNumber && !v48DmgShown\) floatText\(/.test(dmgBody));
  check('M9: 디버그 처치에서도 실제 전투 숫자 표기는 그대로(숨김 아님 — 정상 적중은 spawn 경로 존재)', /V48\.damage\.spawn\(\{ kind: roll\.crit \? 'critical' : 'normal', value: Math\.max\(0, Math\.round\(dmg\)\)/.test(dmgBody));
}

/* ════════════════════════════════════════════════════════════════════
   3) L2 — 대사 따옴표 이중(““기사도는 …””) 제거
   ════════════════════════════════════════════════════════════════════ */
{
  const replies = [];
  for (const b of Object.values(STORY_BEATS)) for (const c of (b.choices || [])) if (c.reply) replies.push(c.reply);
  check('story.js 선택지 reply 6개 확인(따옴표 품은 데이터)', replies.length === 6 && replies.some((r) => r.indexOf('기사도는') >= 0));
  for (const r of replies) {
    const q = Fix.quoteReply(r);
    check('L2 quoteReply: 겹따옴표 없음 · 한 겹 “…” (' + r.slice(0, 12) + ')', q.startsWith('“') && q.endsWith('”') && !q.startsWith('““') && !q.endsWith('””') && q.indexOf('“', 1) < 0);
  }
  check('L2 quoteReply: 따옴표 없는 reply 도 “…” 로 감싼다', Fix.quoteReply('안녕') === '“안녕”' && Fix.quoteReply('') === '');
  check('L2 quoteReply: 곧은 따옴표 "…" 도 한 겹으로 정규화', Fix.quoteReply('"좋아"') === '“좋아”');
  check('L2 dungeon_ui: beat-reply 템플릿이 quoteReply 사용', ui.indexOf("actions = `<p class=\"dg-beat-reply\">${esc(Act1FixV89.quoteReply(modal.reply))}</p>") >= 0);
  check('L2 dungeon_ui: 연대기 선택 대사도 quoteReply 사용', ui.indexOf("<i>${esc(Act1FixV89.quoteReply(b.choice.reply))}</i>") >= 0);
  check('L2 dungeon_ui: 옛 “${esc(modal.reply)}” 이중 따옴표 템플릿 제거됨', ui.indexOf('“${esc(modal.reply)}”') < 0 && ui.indexOf('“${esc(b.choice.reply)}”') < 0);
}

/* ════════════════════════════════════════════════════════════════════
   4) L4 — 보스 격파 직후 '50% 이하 광폭화 대비' 체크 상태 역전 수정
   ════════════════════════════════════════════════════════════════════ */
{
  const a = Fix.enrageChecklistState(false, false);
  const b = Fix.enrageChecklistState(false, true);
  const c = Fix.enrageChecklistState(true, false); // 격파 후 h.boss === null → enraged=false
  check('L4: 광폭화 전 = ◇ 50% 이하 광폭화 대비', a.mark === '◇' && a.label === '50% 이하 광폭화 대비' && a.done === false);
  check('L4: 광폭화 중 = ✔ 광폭화 페이즈 돌파', b.mark === '✔' && b.label === '광폭화 페이즈 돌파' && b.done === true);
  check('L4: 보스 격파 후(h.boss null)에도 ✔ 유지 — ◇ 로 되돌아가지 않는다', c.mark === '✔' && c.label === '광폭화 페이즈 돌파' && c.done === true);

  const bossList = sliceBetween(ui, '} else if (h.isBoss) {', '} else {\n      els.quest.innerHTML = `<div class="dg-q-head"><span class="dg-q-k">ABYSSAL DIVE');
  check('L4 dungeon_ui: 보스 체크리스트가 enrageChecklistState(!!h.bossDefeated, enraged) 사용', bossList.indexOf('Act1FixV89.enrageChecklistState(!!h.bossDefeated, !!(h.boss && h.boss.enraged))') >= 0 && bossList.indexOf('${eg.mark} ${eg.label}') >= 0);
  check('L4 dungeon_ui: 옛 조건(h.boss && h.boss.enraged ? ✔ : ◇) 제거', ui.indexOf("h.boss && h.boss.enraged ? '✔ 광폭화 페이즈 돌파' : '◇ 50% 이하 광폭화 대비'") < 0);
  check('L4 dungeon_ui: 퀘스트 갱신 시그니처에 enraged·bossDefeated 포함(광폭화 진입 즉시 갱신)', ui.indexOf('const enragedNow = h.boss ? (h.boss.enraged ? 1 : 0) : \'\';') >= 0 && ui.indexOf('${h.defeated}|${h.bossDefeated ? 1 : 0}|${enragedNow}') >= 0);
}

/* ════════════════════════════════════════════════════════════════════
   5) L5 — 3막 던전에서 마을 귀환 후 상단 표기 '제3막 · 거점' 잔존 수정
   ════════════════════════════════════════════════════════════════════ */
{
  const acts = { 1: { title: '제1막 · 잿빛 소금과 피의 채무' }, 2: { title: '제2막 · 지하묘지의 봉인과 추방자들' }, 3: { title: '제3막 · 심연의 군주 아즈고라스' } };
  check('L5: 거점 상단 표기 = 항상 "제1막 · 거점" (maxAct 3 이어도)', Fix.hubTopActLabel(acts) === '제1막 · 거점');
  check('L5: acts 비어도 안전 폴백', Fix.hubTopActLabel(null) === '제1막 · 거점');

  const sync = sliceBetween(ui, 'export function syncDungeon(state)', 'function questSmallScreen');
  check('L5 dungeon_ui: 거점 라벨이 hubTopActLabel(Story.ACTS) 사용', sync.indexOf("els.act.textContent = cfg.floor === 0 ? Act1FixV89.hubTopActLabel(Story.ACTS) : (ACT_ROMAN[cfg.floor] || acts.title.split(' · ')[0]);") >= 0);
  check('L5 dungeon_ui: 서사 진행도 maxAct 로 만든 옛 거점 라벨 제거', ui.indexOf("acts.title.split(' · ')[0] + ' · 거점'") < 0);
  check('L5 dungeon_ui: 거점 아닌 층 표기(ACT_ROMAN[cfg.floor]) 는 유지', sync.indexOf('ACT_ROMAN[cfg.floor] || acts.title.split') >= 0);
}

/* ════════════════════════════════════════════════════════════════════
   6) 모듈 위생 — 순수 모듈(DOM·전역 난수 없음) · dungeon_ui/dungeon3d import 연결
   ════════════════════════════════════════════════════════════════════ */
{
  check('act1_gameplay_fix_v89.js: DOM/전역 난수 없음', !/document\.|window\.|localStorage|Math\.random/.test(mod));
  check('dungeon_ui.js: 액트잠금 모듈 import', ui.indexOf("import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js';") >= 0);
  check('dungeon3d.js: 대미지 가드 모듈 import', d3.indexOf("import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js';") >= 0);
  check('fsm.js: 액트잠금 모듈 import', fsm.indexOf("import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js';") >= 0);
  check('fsm: DUNGEON_WARP 권위 게이트가 UI 와 같은 floorLockState validator 사용', (() => {
    const warpCan = sliceBetween(fsm, "case 'DUNGEON_WARP': {", "case 'DUNGEON_ENTER_FIELD': {");
    return warpCan.indexOf('Act1FixV89.floorLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), Number(intent.floor))') >= 0
      && warpCan.indexOf('if (floorLock.locked) return { ok: false, reason: floorLock.message };') >= 0;
  })());
  check('fsm: GUILD_ABYSS_RIFT(4막) 권위 게이트가 같은 actLockState validator 사용', (() => {
    const riftCan = sliceBetween(fsm, "case 'GUILD_ABYSS_RIFT': {", '/* ── Batch 4');
    return riftCan.indexOf("Act1FixV89.actLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), 'act4', null)") >= 0
      && riftCan.indexOf('if (riftLock.locked) return { ok: false, reason: riftLock.message };') >= 0;
  })());
  check('fsm: ENTER_DUNGEON raid:true(3층 보스 레이드 직행)도 같은 floorLockState(3) validator 사용', (() => {
    const enterCan = sliceBetween(fsm, "case 'ENTER_DUNGEON': {", "case 'DUNGEON_KILL': {");
    return enterCan.indexOf('if (intent.raid === true) {') >= 0
      && enterCan.indexOf('Act1FixV89.floorLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(state)), 3)') >= 0
      && enterCan.indexOf('if (raidLock.locked) return { ok: false, reason: raidLock.message };') >= 0;
  })());
  check('기존 DUNGEON_WARP 리듀서: 없는 층 거부 계약 유지 + fsm 권위 게이트 적용', fsm.indexOf("case 'DUNGEON_WARP': {") >= 0 && fsm.indexOf("if (![1, 2, 3].includes(Number(intent.floor))) return { ok: false, reason: '없는 층입니다.' };") >= 0);
}

/* ════════════════════════════════════════════════════════════════════
   7) M10 ?v=89 보완 — fsm.js authoritative state gate (직접 dispatch 차단 · 1막 완료 후 허용)
   ════════════════════════════════════════════════════════════════════ */
{
  const B = JSON.parse(readFileSync(path.join(MG, 'data/balance.json'), 'utf8'))._;
  const C = JSON.parse(readFileSync(path.join(MG, 'data/content.json'), 'utf8'));
  const ctx = { B, C };
  const enterVillage = (seed) => {
    let s = createInitialState(seed, ctx);
    s = reduce(s, { type: 'START_GAME' }, ctx).state;
    return reduce(s, { type: 'ENTER_DUNGEON', village: true }, ctx).state;
  };
  const clearFloor = (s, floor, enemyType, tag) => {
    let x = s;
    for (let i = 0; i < floorClearTarget(floor); i += 1) {
      const r = reduce(x, { type: 'DUNGEON_KILL', enemyType, killId: tag + i }, ctx);
      if (!r.ok) throw new Error('픽스처 층 정화 실패: ' + r.reason);
      x = r.state;
    }
    return x;
  };

  // 7-1) 신규 캐릭터 — 콘솔/직접 dispatch 로도 2·3·4막 직행 불가 (reduce 가 state 를 바꾸지 않는다)
  let s = enterVillage(8901);
  check('fsm runtime: 신규 캐릭터 거점(floor 0) 시작', s.phase === 'DUNGEON' && s.rpg.dungeon.activeRun.floor === 0);
  const snap0 = JSON.stringify(s.rpg.dungeon.activeRun);
  const gate2 = reduce(s, { type: 'DUNGEON_WARP', floor: 2 }, ctx);
  check('fsm: 직접 DUNGEON_WARP floor 2 → ok:false · "제1막을 완료하면 열립니다."', gate2.ok === false && gate2.reason === '제1막을 완료하면 열립니다.');
  check('fsm: 거부된 2층 워프는 state 무변경(floor 0 유지)', gate2.state.rpg.dungeon.activeRun.floor === 0 && JSON.stringify(gate2.state.rpg.dungeon.activeRun) === snap0);
  const gate3 = reduce(s, { type: 'DUNGEON_WARP', floor: 3 }, ctx);
  check('fsm: 직접 DUNGEON_WARP floor 3 → ok:false · "제2막을 완료하면 열립니다."', gate3.ok === false && gate3.reason === '제2막을 완료하면 열립니다.');
  check('fsm: can() 도 같은 잠금 판정(2·3층 false)', can(s, { type: 'DUNGEON_WARP', floor: 2 }, ctx).ok === false && can(s, { type: 'DUNGEON_WARP', floor: 3 }, ctx).ok === false);
  const gate1 = reduce(s, { type: 'DUNGEON_WARP', floor: 1 }, ctx);
  check('fsm: 1층 DUNGEON_WARP 은 항상 허용', gate1.ok === true && gate1.state.rpg.dungeon.activeRun.floor === 1);
  const gate4 = reduce(s, { type: 'GUILD_ABYSS_RIFT', stage: 1 }, ctx);
  check('fsm: 직접 GUILD_ABYSS_RIFT(4막 균열) → ok:false · "아즈고라스(Act III) 처치 후 개방"', gate4.ok === false && gate4.reason === '아즈고라스(Act III) 처치 후 개방');
  const gateBadFloor = reduce(s, { type: 'DUNGEON_WARP', floor: 9 }, ctx);
  check('fsm: 없는 층(9)은 기존대로 "없는 층입니다." 거부', gateBadFloor.ok === false && gateBadFloor.reason === '없는 층입니다.');
  // HUB(구 UI) 직접 dispatch — ENTER_DUNGEON raid:true(3층 레이드 직행)도 같은 게이트로 차단
  {
    let h = createInitialState(8902, ctx);
    h = reduce(h, { type: 'START_GAME' }, ctx).state;
    const raidFresh = reduce(h, { type: 'ENTER_DUNGEON', raid: true }, ctx);
    check('fsm: HUB 직접 ENTER_DUNGEON raid:true(3층 레이드) → ok:false · "제2막을 완료하면 열립니다."', raidFresh.ok === false && raidFresh.reason === '제2막을 완료하면 열립니다.' && raidFresh.state.phase === 'HUB');
    const hg = GuildModules.guildOf(h);
    GuildModules.batch5RecordActBoss(hg, 'boss_andariel');
    GuildModules.batch5RecordActBoss(hg, 'boss_duriel');
    h.rpg.guild = hg;
    const raidOk = reduce(h, { type: 'ENTER_DUNGEON', raid: true }, ctx);
    check('fsm: 2막 완료 fixture 후 ENTER_DUNGEON raid:true 허용(3층)', raidOk.ok === true && raidOk.state.rpg.dungeon.activeRun.floor === 3);
  }

  // 7-2) 1막 완료(1층 정화 → boss_andariel) 후 2층 허용 · 3층은 여전히 잠금
  let s1 = clearFloor(gate1.state, 1, 'skeleton_warrior', 'm10-f1-');
  check('fsm: 1층 정화 → 관문 원장 boss_andariel 기록', s1.rpg.guild.b5.townField.defeatedBosses.includes('boss_andariel'));
  const v1 = reduce(s1, { type: 'DUNGEON_TO_VILLAGE' }, ctx).state;
  const afterAct1_floor3 = reduce(v1, { type: 'DUNGEON_WARP', floor: 3 }, ctx);
  check('fsm: 1막 완료만으로는 3층 여전히 잠금("제2막을 완료하면 열립니다.")', afterAct1_floor3.ok === false && afterAct1_floor3.reason === '제2막을 완료하면 열립니다.');
  const afterAct1_floor2 = reduce(v1, { type: 'DUNGEON_WARP', floor: 2 }, ctx);
  check('fsm: 1막 완료 후 2층 DUNGEON_WARP 정상 허용', afterAct1_floor2.ok === true && afterAct1_floor2.state.rpg.dungeon.activeRun.floor === 2);

  // 7-3) 2막 완료(2층 정화 → boss_duriel) 후 3층 허용 → 아즈고라스 격파 정산 → 4막 균열 허용
  let s2 = clearFloor(afterAct1_floor2.state, 2, 'corrupted_demon', 'm10-f2-');
  const v2 = reduce(s2, { type: 'DUNGEON_TO_VILLAGE' }, ctx).state;
  const afterAct2_floor3 = reduce(v2, { type: 'DUNGEON_WARP', floor: 3 }, ctx);
  check('fsm: 2막 완료 후 3층 DUNGEON_WARP 정상 허용', afterAct2_floor3.ok === true && afterAct2_floor3.state.rpg.dungeon.activeRun.floor === 3);
  const bossKill = reduce(afterAct2_floor3.state, { type: 'DUNGEON_KILL', enemyType: 'azgorath', killId: 'm10-f3-boss' }, ctx);
  const victory = reduce(bossKill.state, { type: 'DUNGEON_VICTORY', elapsedSec: 60 }, ctx);
  check('fsm: 3층 아즈고라스 격파 + 승리 정산 ok', bossKill.ok === true && victory.ok === true && victory.state.rpg.dungeon.clears === 1);
  const v3 = reduce(victory.state, { type: 'DUNGEON_TO_VILLAGE' }, ctx).state;
  const afterAct3_rift = reduce(v3, { type: 'GUILD_ABYSS_RIFT', stage: 1 }, ctx);
  check('fsm: 3막 완료(boss_mephisto) 후 4막 균열 GUILD_ABYSS_RIFT 정상 허용', afterAct3_rift.ok === true);

  // 7-4) 구세이브 확정 backfill — clears 가 없어도 실제 층 정화 기록(floorClears)이 있으면 그 단계까지 관문 원장을 채운다
  const syncWith = (dg) => {
    const g = { b5: { townField: createTownFieldState() }, abyss: { highestCleared: 0 } };
    batch5SyncTownProgress(g, { rpg: { dungeon: dg } });
    return g.b5.townField.defeatedBosses.slice();
  };
  check('backfill: 기록 없음(clears 0·floorClears 0) → 아무것도 지급하지 않음', JSON.stringify(syncWith({ clears: 0, floorClears: { 1: 0, 2: 0, 3: 0 } })) === '[]');
  check('backfill: floorClears[1]>0 → boss_andariel 채움(1막 완료 확정)', JSON.stringify(syncWith({ clears: 0, floorClears: { 1: 1, 2: 0, 3: 0 } })) === JSON.stringify(['boss_andariel']));
  check('backfill: floorClears[2]>0 → boss_andariel·boss_duriel 채움(2막 완료 확정)', JSON.stringify(syncWith({ clears: 0, floorClears: { 1: 1, 2: 1, 3: 0 } })) === JSON.stringify(['boss_andariel', 'boss_duriel']));
  check('backfill: clears>0 → 세 보스 모두(기존 동작 유지)', JSON.stringify(syncWith({ clears: 1, floorClears: { 1: 0, 2: 0, 3: 0 } })) === JSON.stringify(['boss_andariel', 'boss_duriel', 'boss_mephisto']));
  {
    const tf = createTownFieldState();
    const g = { b5: { townField: tf }, abyss: { highestCleared: 0 } };
    batch5SyncTownProgress(g, { rpg: { dungeon: { clears: 0, floorClears: { 1: 1, 2: 0, 3: 0 } } } });
    const prog = batch5ActProgress(g);
    check('backfill 후 진행도: ACT II 해금 · ACT III 은 아직 잠금', prog[1].unlocked === true && prog[2].unlocked === false);
  }
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
