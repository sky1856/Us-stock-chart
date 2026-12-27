// test_act1_walk_gait.mjs — 《다크 솔트》 1막 캐릭터 이동 속도 · Mixamo 보폭 동기화(발 미끄러짐) 계약 QA (2026-12-27)
// 실행(저장소 루트 또는 medieval-guild 폴더):
//   node medieval-guild/qa/test_act1_walk_gait.mjs
//
// 검증:
//  A. 속도 정본 — 야외 기본 3.40 m/s(맨발 100%) · 실내 ×0.60 = 2.04 m/s · 신발 8등급(+4~20%) · 벌꿀 빵 +10% · 상한 135%(4.59 / 2.754)
//     · 군마 175%(5.95) · 질주 210%(7.14) — player_stats_speed.js 와 mount_system.js 1:1
//  B. Mixamo 클립 자연 속도(실측 상수) — Mx_Walk 1.40 m/s · Mx_Run 3.75 m/s (knight-mixamo-retarget.json DEF-foot/DEF-toe 접지면 실측)
//     · timeScale = speed ÷ natSpeed · 저속/실내는 Mx_Walk · 2.6 m/s 이상은 Mx_Run (히스테리시스 2.3 m/s)
//     · 모든 이동 상태에서 비율 speed / (natSpeed × timeScale) ∈ [0.95, 1.05]
//  C. 본편 배선 — act1_combat.js 가 프레임 이동 속도(gaitSpeed)로 rig.setGait() 를 호출 · 실내 모드 단일 기준표 · 옛 고정 Mx_Walk 1.3 제거
//  D. 캐시 무효화 — act1.html 이 바뀐 스크립트 버전(?v=)을 올렸는지 · bridge 가 바뀐 모듈 버전을 가리키는지
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
async function loadModule(rel) {
  const src = read(rel);
  return import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
}
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;
let pass = 0, fail = 0; const fails = [];
function check(name, ok, detail) {
  if (ok) pass += 1; else { fail += 1; fails.push(name); }
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined && (!ok || process.env.VERBOSE) ? ' — ' + JSON.stringify(detail) : ''));
}

const PSS = await loadModule('src/act1/player_stats_speed.js');
const MS = await loadModule('src/act1/mount_system.js');
const HERO_SRC = read('src/act1/act1_hero_mixamo.js');
const COMBAT_SRC = read('src/act1/act1_combat.js');
const HTML_SRC = read('act1.html');
const BRIDGE_SRC = read('src/act1/act1_wired_bridge.js');

/* ── A. 속도 정본 ── */
check('야외 기본 3.40 m/s · 실내 ×0.60 = 2.04 m/s 상수(두 모듈 동일)',
  PSS.BASE_WALK_SPEED === 3.4 && MS.BASE_WALK_SPEED === 3.4 && PSS.INDOOR_SPEED_MULT === 0.6 && MS.INDOOR_SPEED_MULT === 0.6 &&
  PSS.INDOOR_WALK_SPEED === 2.04 && MS.INDOOR_WALK_SPEED === 2.04);
check('상한 135% — 야외 4.59 · 실내 2.754 · 군마 5.95 · 질주 7.14 (두 모듈 동일)',
  PSS.WALK_SPEED_CAP === 4.59 && MS.WALK_SPEED_CAP === 4.59 && PSS.INDOOR_WALK_SPEED_CAP === 2.754 && MS.INDOOR_WALK_SPEED_CAP === 2.754 &&
  PSS.MOUNT_BASE_SPEED === 5.95 && MS.MOUNT_BASE_SPEED === 5.95 && PSS.MOUNT_SPEED_CAP === 7.14 && MS.MOUNT_SPEED_CAP === 7.14);
const bareOut = PSS.computeMoveSpeed({});
const bareIn = PSS.computeMoveSpeed({ indoor: true });
check('맨발(0% 보너스) — 야외 3.40 m/s · 실내 2.04 m/s (둘 다 100%)', bareOut.speed === 3.4 && bareIn.speed === 2.04 && bareOut.percent === 100 && bareIn.percent === 100);
check('시작 장비(천 신발 · 일반 +4%) — 야외 3.536 m/s · 실내 2.122 m/s',
  PSS.computeMoveSpeed({ shoeGrade: 'common' }).speed === 3.536 && PSS.computeMoveSpeed({ shoeGrade: 'common', indoor: true }).speed === 2.122);
check('실내가 야외보다 항상 느림(같은 신발)', ['common', 'rare', 'epic', 'mythic'].every((g) => PSS.computeMoveSpeed({ shoeGrade: g, indoor: true }).speed < PSS.computeMoveSpeed({ shoeGrade: g }).speed));
check('신발 보너스 체감 — 야외 신화(+20%) 4.08 m/s · 상한 135% 4.59 m/s (맨발 3.40 대비 +20% / +35%)',
  PSS.computeMoveSpeed({ shoeGrade: 'mythic' }).speed === 4.08 && PSS.computeMoveSpeed({ shoeBonus: 0.9 }).speed === 4.59);

let parityBad = 0, parityN = 0;
for (const g of [undefined, 'common', 'advanced', 'rare', 'epic', 'set', 'legendary', 'unique', 'mythic']) {
  for (const walkBuffPct of [0, 0.10, 0.3]) for (const indoor of [false, true]) for (const mounted of [false, true]) for (const charging of [false, true]) {
    const input = { shoeGrade: g, walkBuffPct, indoor, mounted, charging };
    const a = PSS.computeMoveSpeed(input), b = MS.computeMoveSpeed(input); parityN += 1;
    if (a.speed !== b.speed || a.percent !== b.percent || a.multiplier !== b.multiplier || a.baseSpeed !== b.baseSpeed || a.indoorMult !== b.indoorMult || a.indoor !== b.indoor) parityBad += 1;
  }
}
check('player_stats_speed.js ↔ mount_system.js 전 조합(' + parityN + ') 동일', parityN >= 200 && parityBad === 0, { parityN, parityBad });

/* ── B. Mixamo 보폭 동기화 — GAIT 상수(act1_hero_mixamo.js 실측값과 일치해야 한다) ── */
const GAIT = {
  walk: { clip: 'Mx_Walk', natSpeed: 1.40, minScale: 0.25, maxScale: 1.90 },
  run: { clip: 'Mx_Run', natSpeed: 3.75, minScale: 0.60, maxScale: 1.90 },
  runEnterSpeed: 2.6, runExitSpeed: 2.3, idleSpeed: 0.15
};
check('hero_mixamo GAIT 실측 상수 — Mx_Walk natSpeed 1.40 · Mx_Run natSpeed 3.75 · 전환 2.6/2.3',
  /walk:\s*\{\s*clip:\s*'Mx_Walk',\s*natSpeed:\s*1\.40,\s*minScale:\s*0\.25,\s*maxScale:\s*1\.90\s*\}/.test(HERO_SRC) &&
  /run:\s*\{\s*clip:\s*'Mx_Run',\s*natSpeed:\s*3\.75,\s*minScale:\s*0\.60,\s*maxScale:\s*1\.90\s*\}/.test(HERO_SRC) &&
  /runEnterSpeed:\s*2\.6,\s*runExitSpeed:\s*2\.3,\s*idleSpeed:\s*0\.15/.test(HERO_SRC) &&
  /rig\.setGait\s*=\s*function/.test(HERO_SRC) && /rig\.GAIT\s*=\s*GAIT/.test(HERO_SRC) && /gait:\s*gaitState/.test(HERO_SRC));

function gait(speed, prevRun) {
  if (!(speed >= GAIT.idleSpeed)) return { clip: 'Mx_Idle', run: false, timeScale: 1, natSpeed: 0, ratio: 1 };
  const run = prevRun ? speed >= GAIT.runExitSpeed : speed >= GAIT.runEnterSpeed;
  const spec = run ? GAIT.run : GAIT.walk;
  const raw = speed / spec.natSpeed;
  const ts = Math.min(spec.maxScale, Math.max(spec.minScale, raw));
  return { clip: spec.clip, run, timeScale: ts, natSpeed: spec.natSpeed, ratio: speed / (spec.natSpeed * ts), clamped: Math.abs(ts - raw) > 1e-9 };
}

const states = [];
const grades = [['bare', undefined], ['common', 'common'], ['advanced', 'advanced'], ['rare', 'rare'], ['epic', 'epic'], ['set', 'set'], ['legendary', 'legendary'], ['unique', 'unique'], ['mythic', 'mythic']];
for (const indoor of [false, true]) {
  for (const [gName, g] of grades) {
    states.push({ label: (indoor ? '실내' : '야외') + '·' + gName, speed: PSS.computeMoveSpeed({ shoeGrade: g, indoor }).speed, expectClip: indoor ? 'Mx_Walk' : 'Mx_Run' });
  }
  states.push({ label: (indoor ? '실내' : '야외') + '·벌꿀 빵 +10%', speed: PSS.computeMoveSpeed({ walkBuffPct: 0.10, indoor }).speed, expectClip: indoor ? 'Mx_Walk' : 'Mx_Run' });
  states.push({ label: (indoor ? '실내' : '야외') + '·신화+빵 130%', speed: PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.10, indoor }).speed });
  states.push({ label: (indoor ? '실내' : '야외') + '·상한 135%', speed: PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.30, indoor }).speed });
}
states.push({ label: '군마 탑승(맨발) 175%', speed: PSS.computeMoveSpeed({ mounted: true }).speed, expectClip: 'Mx_Run' });
states.push({ label: '군마 탑승(신화) 192.5%', speed: PSS.computeMoveSpeed({ mounted: true, shoeGrade: 'mythic' }).speed, expectClip: 'Mx_Run' });
states.push({ label: '군마 질주 210%', speed: PSS.computeMoveSpeed({ mounted: true, charging: true }).speed, expectClip: 'Mx_Run' });

const rows = states.map((s) => Object.assign({ label: s.label }, s, gait(s.speed, false)));
const badRatio = rows.filter((r) => !(r.ratio >= 0.95 && r.ratio <= 1.05));
const badClip = rows.filter((r) => r.expectClip && r.clip !== r.expectClip);
if (process.env.VERBOSE || badRatio.length || badClip.length) {
  for (const r of rows) console.log('   ' + r.label.padEnd(24) + ' speed=' + r.speed.toFixed(3) + ' m/s → ' + r.clip + ' ×' + r.timeScale.toFixed(3) + ' (nat ' + r.natSpeed + ') ratio=' + r.ratio.toFixed(3));
}
check('모든 이동 상태(' + rows.length + ') 비율 speed/(natSpeed×timeScale) = 0.95~1.05', badRatio.length === 0, badRatio.map((r) => [r.label, r.ratio]));
check('클립 전환 — 실내는 전부 Mx_Walk · 야외 기본/신발/상한·군마는 Mx_Run', badClip.length === 0, badClip.map((r) => [r.label, r.clip]));
check('실내 기본 = Mx_Walk ×1.457 · 야외 기본 = Mx_Run ×0.907',
  near(rows[0].timeScale, 3.4 / 3.75, 1e-9) && rows[0].clip === 'Mx_Run' && near(rows.find((r) => r.label === '실내·bare').timeScale, 2.04 / 1.40, 1e-9));
const lowStick = gait(0.68, false);
check('모바일 조이스틱 저속(0.68 m/s) → Mx_Walk ×0.486 · 비율 1.00', lowStick.clip === 'Mx_Walk' && near(lowStick.ratio, 1, 1e-9));
check('히스테리시스 — Run 중 2.4 m/s 로 내려가면 Walk 유지, 2.3 미만이면 Walk', gait(2.4, true).clip === 'Mx_Run' && gait(2.29, true).clip === 'Mx_Walk' && gait(2.4, false).clip === 'Mx_Walk' && gait(2.6, false).clip === 'Mx_Run');
check('이전 방식(고정 Mx_Walk ×1.3 = 발 1.82 m/s) 비율 — 야외 4.2 → 2.31 (발 미끄러짐 원인) vs 새 방식 1.00', near(4.2 / (1.4 * 1.3), 2.3077, 1e-3) && near(rows[0].ratio, 1, 1e-9));

/* ── C. 본편 배선 ── */
check('act1_combat.js — 프레임 이동 속도로 rig.setGait() 호출 · 옛 고정 Mx_Walk 1.3 제거',
  /rig\.setGait\(spd, \{ mounted: !!player\.mounted \}\)/.test(COMBAT_SRC) && !/rig\.setBase\('Mx_Walk', 1\.3\)/.test(COMBAT_SRC));
check('act1_combat.js — gaitSpeed = S.speed × inp.len (부분 조이스틱 비례) · 돌진 S.speed · 실내 단일 기준표',
  /gaitSpeed = S\.speed \* inp\.len;/.test(COMBAT_SRC) && /gaitSpeed = S\.speed;/.test(COMBAT_SRC) &&
  /function isIndoorLikeMode\(m\) \{ return m === 'indoor' \|\| m === 'chief' \|\| m === 'inn' \|\| m === 'dungeon' \|\| m === 'well'; \}/.test(COMBAT_SRC) &&
  /updateHeroRig\(dt, moving, gaitSpeed\)/.test(COMBAT_SRC));
check('act1_combat.js — moveSpeedInfo 가 indoor 를 두 경로(mount.getMoveSpeed · computeMoveSpeed)에 전달',
  /m\.getMoveSpeed\(\{ indoor: indoorNow \}\)/.test(COMBAT_SRC) && /W\.computeMoveSpeed\(\{ shoeGrade: shoeG, walkBuffPct: walkBuffPctNow\(\), indoor: indoorNow \}\)/.test(COMBAT_SRC));
check('act1_combat.js — 캐릭터 시트 이동 속도 표시도 indoor 반영', /formatMoveSpeed\(\{ mounted:.*indoor: isIndoorLikeMode\(A1\.mode\) \}\)/.test(COMBAT_SRC));
check('mount_system.js — getMoveSpeed 가 위치(야외/실내)로 indoor 자동 판정', /indoor: o\.indoor != null \? !!o\.indoor : !outdoor/.test(read('src/act1/mount_system.js')));
check('금지 구간 무수정 — act1_hud_v3.js 에 이동속도/걷기 로직 없음(건드리지 않음)', !/setGait|isIndoorLikeMode|BASE_WALK_SPEED/.test(read('src/act1/act1_hud_v3.js')));

/* ── D. 캐시 무효화 ── */
check('act1.html — act1_combat.js?v=11 · act1_hero_mixamo.js?v=5 · act1_wired_bridge.js?v=3',
  /act1_combat\.js\?v=11/.test(HTML_SRC) && /act1_hero_mixamo\.js\?v=5/.test(HTML_SRC) && /act1_wired_bridge\.js\?v=3/.test(HTML_SRC));
check('act1_wired_bridge.js — 바뀐 모듈 import 에 ?v=2', /from '\.\/mount_system\.js\?v=2'/.test(BRIDGE_SRC) && /from '\.\/player_stats_speed\.js\?v=2'/.test(BRIDGE_SRC));
check('act1.html 초기 문구 — 3.4 m/s', /csMoveSpeed">이동 속도 100% \(3\.4 m\/s · 도보\)/.test(HTML_SRC));

console.log('\n════════════════════════════════════════');
console.log('PASS ' + pass + ' / FAIL ' + fail + ' (total ' + (pass + fail) + ')');
if (fail) { console.log('FAILED: ' + fails.join(' | ')); process.exit(1); }
