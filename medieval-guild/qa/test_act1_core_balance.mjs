// test_act1_core_balance.mjs — 《다크 솔트》 1막 기본기·밸런스·AI 코어 모듈 3종 (#1~#5 · #9) 계약·동작 QA
// 실행(저장소 루트 또는 medieval-guild 폴더 — 둘 다 동일):
//   node medieval-guild/qa/test_act1_core_balance.mjs
//
// 검증 경계:
//  A. #1 player_stats_speed.js — 레벨업 +3점 · allocateStat/allocateStats/resetStats · 경계/원자성 · 파생 전투 스탯
//  B. #2 이동 속도 정본 — 야외 3.40 / 실내 2.04(×0.60) / 135%(4.59·2.754) / 신발 8등급 / 벌꿀 빵 +10% / 군마 175%(5.95)·질주 210%(7.14)·신발 50% 반영 · mount_system.js 1:1 전수 대조
//  C. #3 공격 속도 정본 — 무기 8종 기본 쿨타임 · 장갑 8등급 · 180% 상한(#74 단일 전투 공식) · 최소 0.24s · effectiveCd 공식
//  D. #4 save_and_respawn.js — 안전 localStorage 래퍼(거부·용량·미지원 폴백) · save_envelope_v1 체크섬 · 자동 저장 · 손상 복구/초기화 · 이어하기
//  E. #5 가벼운 사망·부활 — 모닥불/오두막 체크포인트 · HP/MP 풀 회복 · 장비/유품/골드 손실 0
//  F. #9 enemy_ai_balance.js — 선공/비선공 · 동시 추적 상한(필드 2·보스 3·던전 3~4) · 리쉬 12~14m 복귀+회복 · 스태거 0.4~0.7s · 개별 인식 · 안전지대/사망
//  G. 소스 위생 — 정적 import 0 · Math.random 0 · 100% 한글 표시 · 금지 파일 무수정(미배선)
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');        // medieval-guild/
const REPO = resolve(ROOT, '..');        // 저장소 루트
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');
const exists = (rel) => existsSync(resolve(ROOT, rel));

// 정적 import 0 인 단일 파일 모듈 → data: URL 로 평가(package.json type 없이도 실행).
async function loadModule(rel) {
  const src = read(rel);
  return import('data:text/javascript;base64,' + Buffer.from(src, 'utf8').toString('base64'));
}

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else {
    fail += 1;
    failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
    console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : ''));
  }
}
function section(t) { console.log('\n── ' + t); }
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

const PSS_SRC = read('src/act1/player_stats_speed.js');
const SR_SRC = read('src/act1/save_and_respawn.js');
const AI_SRC = read('src/act1/enemy_ai_balance.js');
const MS_SRC = read('src/act1/mount_system.js');

const PSS = await loadModule('src/act1/player_stats_speed.js');
const SR = await loadModule('src/act1/save_and_respawn.js');
const AI = await loadModule('src/act1/enemy_ai_balance.js');
const MS = await loadModule('src/act1/mount_system.js');

/* ═══════════════════════════════════════════════════════════════════════════
   A. #1 레벨업 자유 스탯 분배 (+3점)
   ═══════════════════════════════════════════════════════════════════════════ */
section('A. #1 레벨업 자유 스탯 분배 — 힘·민첩·지능·체력, 레벨당 +3점');
{
  check('상수 — 레벨당 3점 · 스탯 키 4종', PSS.POINTS_PER_LEVEL === 3 && PSS.STAT_KEYS.join(',') === 'str,dex,int,vit');
  check('한글 이름 — 힘·민첩·지능·체력', PSS.STAT_INFO.str.nameKo === '힘' && PSS.STAT_INFO.dex.nameKo === '민첩' && PSS.STAT_INFO.int.nameKo === '지능' && PSS.STAT_INFO.vit.nameKo === '체력');

  const s = PSS.createPlayerStats();
  const st0 = s.getState();
  check('Lv 1 시작 — 기본 스탯 5/5/5/5 · 미분배 0점', st0.level === 1 && st0.stats.str === 5 && st0.stats.dex === 5 && st0.stats.int === 5 && st0.stats.vit === 5 && st0.unspentPoints === 0 && st0.spentPoints === 0);
  check('파생 스탯 기준값 — HP 100 · MP 60 · 물공 12 · 마공 12 · 방어 4 · 치명 8% · 치명피해 150% · 회피 0% · 공속 100% (#74 단일 전투 공식)',
    st0.derived.maxHp === 100 && st0.derived.maxMp === 60 && st0.derived.physicalAttack === 12 && st0.derived.magicAttack === 12 && st0.derived.defense === 4 && st0.derived.critChancePct === 8 && st0.derived.critDamagePct === 150 && st0.derived.dodgeChancePct === 0 && st0.derived.attackSpeedPct === 100, st0.derived);
  check('Lv 1 — 분배할 점수 없음(allocateStat 실패)', s.allocateStat('str', 1).ok === false && s.allocateStat('str', 1).reason === 'not_enough_points' && s.getStats().str === 5);

  const lv2 = s.levelUp();
  check('levelUp() — 레벨 +1 · +3점 · 미분배 3', lv2.ok === true && lv2.levelsGained === 1 && lv2.gainedPoints === 3 && s.level === 2 && s.getUnspentPoints() === 3 && s.unspentPoints === 3, lv2);

  const a1 = s.allocateStat('str', 1);
  check('allocateStat("str", 1) — 힘 6 · 미분배 2 · 물공 +2 (12 → 14)', a1.ok === true && a1.statValue === 6 && a1.unspentPoints === 2 && s.getStats().str === 6 && s.getDerivedStats().physicalAttack === 14, a1);
  const a2 = s.allocateStat('str');
  check('allocateStat("str") 기본값 = 1점', a2.ok === true && a2.amount === 1 && s.getStats().str === 7 && s.getUnspentPoints() === 1);

  const before = JSON.stringify(s.getState().stats) + '|' + s.getUnspentPoints();
  const bad1 = s.allocateStat('str', 5);
  const bad2 = s.allocateStat('luck', 1);
  const bad3 = s.allocateStat('dex', 0);
  const bad4 = s.allocateStat('dex', -1);
  const bad5 = s.allocateStat('dex', 1.5);
  const bad6 = s.allocateStat('__proto__', 1);
  const bad7 = s.allocateStat(null, 1);
  check('잘못된 분배 — 부족/미지 키/0/음수/소수/프로토타입 키 전부 거부',
    bad1.reason === 'not_enough_points' && bad2.reason === 'unknown_stat' && bad3.reason === 'invalid_amount' && bad4.reason === 'invalid_amount' && bad5.reason === 'invalid_amount' && bad6.reason === 'unknown_stat' && bad7.reason === 'unknown_stat', [bad1.reason, bad2.reason, bad3.reason, bad4.reason, bad5.reason, bad6.reason, bad7.reason]);
  check('거부된 분배 — 상태 변화 0 · 프로토타입 오염 0', before === (JSON.stringify(s.getState().stats) + '|' + s.getUnspentPoints()) && ({}).polluted === undefined);

  s.allocateStat('dex', 1); // 다 씀(미분배 0)
  const lv3 = s.levelUp(2);
  check('levelUp(2) — 레벨 4 · +6점 · 미분배 6', lv3.ok === true && lv3.levelsGained === 2 && lv3.gainedPoints === 6 && s.level === 4 && s.getUnspentPoints() === 6, lv3);
  const atomicFail = s.allocateStats({ int: 2, nope: 1 });
  const atomicFail2 = s.allocateStats({ int: 2, vit: 5 });
  check('allocateStats 원자성 — 하나라도 실패하면 0점 소모', atomicFail.ok === false && atomicFail2.ok === false && s.getUnspentPoints() === 6 && s.getStats().int === 5 && s.getStats().vit === 5);
  const mapOk = s.allocateStats({ int: 2, vit: 4 });
  check('allocateStats({int:2, vit:4}) — 지능 7 · 체력 9 · 미분배 0',
    mapOk.ok === true && s.getStats().int === 7 && s.getStats().vit === 9 && s.getUnspentPoints() === 0 && mapOk.unspentPoints === 0, mapOk);
  const d = s.getDerivedStats();
  // Lv 4 · 분배: int 7(분배 2) · vit 9(분배 4) → maxHp = 100 + 4*12 + 3*5 = 163 · maxMp = 60 + 2*8 + 3*2 = 82 · 방어 4+4=8 · 마공 12+4=16
  check('파생 전투 스탯 — Lv 4 체력 분배 4 → HP 163 · 지능 분배 2 → MP 82 · 마공 16 · 방어 8',
    d.maxHp === 163 && d.maxMp === 82 && d.magicAttack === 16 && d.defense === 8, d);

  const rs = s.resetStats();
  check('resetStats() — 전액 환급 9점 · 스탯 기본값 복귀 · 레벨 유지',
    rs.ok === true && rs.refunded === 9 && rs.unspentPoints === 9 && s.getStats().str === 5 && s.getStats().dex === 5 && s.getStats().int === 5 && s.getStats().vit === 5 && s.level === 4, rs);

  const cap = PSS.createPlayerStats({ level: 50 });
  const capRes = cap.levelUp();
  check('Lv 50 — 추가 레벨업 거부(max_level)', capRes.ok === false && capRes.reason === 'max_level' && cap.level === 50);
  check('Lv 50 총점 = 3 × 49 = 147점', cap.getUnspentPoints() === 147, cap.getUnspentPoints());
  const capAlloc = cap.allocateStat('str', 99);
  const capRoom = cap.allocateStat('str', 94);
  check('스탯 상한 99 — 기본 5 + 94까지만 허용, 95점째 거부', capAlloc.ok === false && capAlloc.reason === 'stat_cap' && capRoom.ok === true && cap.getStats().str === 99, [capAlloc.reason, capRoom && capRoom.statValue]);

  const over = PSS.createPlayerStats({ level: 3 });
  const ovRes = over.levelUp(1000);
  check('levelUp(1000) — Lv 50 에서 캡(capped:true · 47레벨 상승)', ovRes.ok === true && over.level === 50 && ovRes.capped === true && ovRes.levelsGained === 47 && ovRes.gainedPoints === 141, ovRes);

  const snapshot = s.serialize();
  const restored = PSS.restorePlayerStats(snapshot);
  check('serialize/restore 왕복 — 레벨·분배·미분배 동일', restored.level === s.level && JSON.stringify(restored.getAllocated()) === JSON.stringify(s.getAllocated()) && restored.getUnspentPoints() === s.getUnspentPoints());
  const trimmed = PSS.createPlayerStats({ level: 2, allocated: { str: 10, dex: 10, int: 10, vit: 10 } });
  check('초과 배분 복원 — 받을 수 있는 3점만 반영(무결성 유지)', trimmed.getUnspentPoints() === 0 && trimmed.getSpentPoints() === 3 && trimmed.validate().ok === true, trimmed.getState().allocated);

  const dexer = PSS.createPlayerStats({ level: 50, allocated: { dex: 147 } });
  check('스탯 상한 99 — 레벨 50 이라도 단일 스탯은 기본 5 + 94까지만 반영(나머지 53점 미분배 유지)', dexer.getStats().dex === 99 && dexer.getUnspentPoints() === 53 && dexer.validate().ok === true, dexer.getState().stats);
  const dd = PSS.computeDerivedStats({ str: 5, dex: 400, int: 5, vit: 5 }, 50);
  check('파생 상한 — 치명타 60% · 회피 35% · 공속 180% 상한 (#74)', dd.critChancePct === 60 && dd.dodgeChancePct === 35 && dd.attackSpeedPct === 180 && dd.critDamagePct === 254, dd);

  let hookHits = 0;
  const hooked = PSS.createPlayerStats({ onLevelUp() { hookHits += 1; }, onStatAllocate() { throw new Error('hook'); } });
  hooked.levelUp();
  const hk = hooked.allocateStat('vit', 1);
  check('훅 — onLevelUp 호출 · throwing 훅이 분배를 막지 않는다', hookHits === 1 && hk.ok === true && hooked.getStats().vit === 6);

  check('validate() — 정상 상태 통과 · 문제 상태 리포트', PSS.createPlayerStats({ level: 10 }).validate().ok === true && Array.isArray(PSS.createPlayerStats().validate().problems));
  check('formatStatSummary 한글 — "힘 7 · 민첩 6 · 지능 5 · 체력 5"', /힘 \d+ · 민첩 \d+ · 지능 \d+ · 체력 \d+ \(미분배 \d+점\)/.test(PSS.formatStatSummary(s.getState())), PSS.formatStatSummary(s.getState()));
  check('쓰레기 입력 안전 — createPlayerStats(null/문자열) throw 없음', PSS.createPlayerStats(null).level === 1 && PSS.createPlayerStats('x').level === 1);
  check('가방/캐릭터 창 호출용 위임 — getMoveSpeed · getAttackSpeed', s.getMoveSpeed({ shoeGrade: '신화' }).speed === 4.08 && s.getMoveSpeed({ indoor: true }).speed === 2.04 && s.getAttackSpeed({ weaponType: '단검', gloveGrade: '신화' }).effectiveCd === 0.344);
}

/* ═══════════════════════════════════════════════════════════════════════════
   B. #2 이동 속도 밸런스 (mount_system.js 1:1)
   ═══════════════════════════════════════════════════════════════════════════ */
section('B. #2 이동 속도 밸런스 — 확정 공식 · mount_system.js 1:1 대조');
{
  check('상수 — 야외 도보 3.40 · 실내 ×0.60=2.04 · 상한 135%(4.59·2.754) · 군마 175%/5.95 · 질주 210%/7.14 · 탑승 신발 50% · 벌꿀 빵 +10%',
    PSS.BASE_WALK_SPEED === 3.4 && PSS.INDOOR_SPEED_MULT === 0.6 && PSS.INDOOR_WALK_SPEED === 2.04 && PSS.WALK_SPEED_CAP_MULT === 1.35 && PSS.WALK_SPEED_CAP === 4.59 && PSS.INDOOR_WALK_SPEED_CAP === 2.754 &&
    PSS.MOUNT_SPEED_MULT === 1.75 && PSS.MOUNT_BASE_SPEED === 5.95 && PSS.MOUNT_SHOE_REFLECT === 0.5 && PSS.MOUNT_CHARGE_BOOST === 1.2 && PSS.MOUNT_SPEED_CAP_MULT === 2.1 && PSS.MOUNT_SPEED_CAP === 7.14 && PSS.HONEY_BREAD_BUFF === 0.10);

  const bare = PSS.computeMoveSpeed({});
  check('맨발 도보(야외) — 3.40 m/s · 100%', bare.speed === 3.4 && bare.percent === 100 && bare.walkCapped === false && bare.mounted === false && bare.indoor === false);
  const bareIn = PSS.computeMoveSpeed({ indoor: true });
  check('맨발 도보(실내) — ×0.60 = 2.04 m/s · 100%', bareIn.speed === 2.04 && bareIn.percent === 100 && bareIn.indoor === true && bareIn.baseSpeed === 2.04 && bareIn.indoorMult === 0.6);

  const expectShoe = [['common', '일반', 0.04, 3.536, 104], ['advanced', '고급', 0.07, 3.638, 107], ['rare', '희귀', 0.10, 3.74, 110], ['epic', '영웅', 0.13, 3.842, 113],
    ['set', '세트', 0.15, 3.91, 115], ['legendary', '전설', 0.16, 3.944, 116], ['unique', '유니크', 0.18, 4.012, 118], ['mythic', '신화', 0.20, 4.08, 120]];
  const expectShoeIn = [2.122, 2.183, 2.244, 2.305, 2.346, 2.366, 2.407, 2.448];
  let shoeOk = true; const shoeBad = [];
  for (const [key, ko, bonus, speed, pct] of expectShoe) {
    const byKey = PSS.computeMoveSpeed({ shoeGrade: key });
    const byKo = PSS.computeMoveSpeed({ shoeGrade: ko });
    const grade = PSS.SHOE_GRADES[key];
    if (!grade || grade.nameKo !== ko || grade.bonus !== bonus || byKey.speed !== speed || byKey.percent !== pct || byKo.speed !== speed) { shoeOk = false; shoeBad.push([key, grade, byKey.speed, byKey.percent, byKo.speed]); }
  }
  check('신발 8등급 — 일반 +4% … 신화 +20% 전 등급 정확(영문 키·한글 이름 모두 · 야외 3.40 기준)', shoeOk, shoeBad);
  let shoeInOk = true; const shoeInBad = [];
  expectShoe.forEach(([key, , , , pct], i) => {
    const r = PSS.computeMoveSpeed({ shoeGrade: key, indoor: true });
    if (r.speed !== expectShoeIn[i] || r.percent !== pct || r.indoor !== true) { shoeInOk = false; shoeInBad.push([key, r.speed, expectShoeIn[i], r.percent]); }
  });
  check('실내 신발 8등급 — 2.04×(1+보너스) 정확(2.122 … 2.448 m/s)', shoeInOk, shoeInBad);
  check('모르는 신발 등급 → 보너스 0(도보 100%)', PSS.computeMoveSpeed({ shoeGrade: '전설급???' }).speed === 3.4 && PSS.resolveShoeGrade('없는등급') === null);

  const bread = PSS.computeMoveSpeed({ walkBuffPct: PSS.HONEY_BREAD_BUFF });
  check('벌꿀 빵 +10% — 110% · 3.74 m/s', bread.speed === 3.74 && bread.percent === 110 && bread.walkCapped === false);
  const mythBread = PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.10 });
  check('신화 신발(+20%) + 벌꿀 빵(+10%) = 130% · 4.42 m/s (상한 미달)', mythBread.speed === 4.42 && mythBread.percent === 130 && mythBread.walkCapped === false);
  const mythBreadIn = PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.10, indoor: true });
  check('실내 신화+벌꿀 빵 130% · 2.652 m/s', mythBreadIn.speed === 2.652 && mythBreadIn.percent === 130);
  const capped = PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.30 });
  check('도보 최종 상한 135% — 초과 보너스는 1.35배로 고정 · 야외 4.59 m/s · walkCapped', capped.speed === 4.59 && capped.percent === 135 && capped.walkCapped === true && capped.walkMult === 1.35, capped);
  const cappedIn = PSS.computeMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.30, indoor: true });
  check('실내 도보 상한 135% — 2.754 m/s · walkCapped', cappedIn.speed === 2.754 && cappedIn.percent === 135 && cappedIn.walkCapped === true);
  const extreme = PSS.computeMoveSpeed({ shoeBonus: 0.9, walkBuffPct: 0.9 });
  check('극단 중첩 — 보너스 100% 클램프 후 상한 135% 고정', extreme.speed === 4.59 && extreme.walkCapped === true && extreme.totalBonus === 1);

  const mountBare = PSS.computeMoveSpeed({ mounted: true });
  check('군마 탑승(맨발) — 175% · 5.95 m/s', mountBare.speed === 5.95 && mountBare.percent === 175 && mountBare.mounted === true && mountBare.charging === false);
  const mountMyth = PSS.computeMoveSpeed({ mounted: true, shoeGrade: 'mythic' });
  check('군마 탑승 + 신화 신발 — 신발 옵션 50%만 반영(×1.75 × 1.10 = 192.5% · 6.545 m/s)', near(mountMyth.speed, 6.545, 1e-9) && near(mountMyth.percent, 192.5, 1e-9) && mountMyth.mountCapped === false, mountMyth);
  const chargeBare = PSS.computeMoveSpeed({ mounted: true, charging: true });
  check('군마 질주(맨발) — 1.75 × 1.2 = 210% · 7.14 m/s', chargeBare.speed === 7.14 && chargeBare.percent === 210 && chargeBare.charging === true && chargeBare.chargeCapped === false);
  const chargeMyth = PSS.computeMoveSpeed({ mounted: true, charging: true, shoeGrade: 'mythic' });
  check('군마 질주 + 신화 신발 — 2.31배 → 최종 상한 210% · 7.14 m/s', chargeMyth.speed === 7.14 && chargeMyth.percent === 210 && chargeMyth.chargeCapped === true);
  const notMountedCharge = PSS.computeMoveSpeed({ charging: true, shoeGrade: 'mythic' });
  check('탑승 없이 charging:true → 무시(도보 120% 4.08)', notMountedCharge.charging === false && notMountedCharge.speed === 4.08);

  // mount_system.js 와 1:1 전수 대조(슈즈 8등급 × 보너스 조합 × 도보/탑승/질주 × 야외/실내 indoor)
  let parityChecks = 0; const mismatches = [];
  const buffs = [0, 0.10, 0.25];
  for (const [key] of expectShoe) {
    for (const walkBuffPct of buffs) {
      for (const mounted of [false, true]) {
        for (const charging of [false, true]) {
          for (const indoor of [false, true]) {
          const input = { mounted, charging, shoeGrade: key, walkBuffPct, indoor };
          const a = PSS.computeMoveSpeed(input);
          const b = MS.computeMoveSpeed(input);
          parityChecks += 1;
          if (a.speed !== b.speed || a.percent !== b.percent || a.multiplier !== b.multiplier || a.walkMult !== b.walkMult || a.walkSpeed !== b.walkSpeed ||
              a.mountMult !== b.mountMult || a.mountSpeed !== b.mountSpeed || a.chargeMult !== b.chargeMult || a.chargeSpeed !== b.chargeSpeed ||
              a.walkCapped !== b.walkCapped || a.mountCapped !== b.mountCapped || a.chargeCapped !== b.chargeCapped ||
              a.indoor !== b.indoor || a.baseSpeed !== b.baseSpeed || a.indoorMult !== b.indoorMult) {
            mismatches.push({ input, a: { speed: a.speed, percent: a.percent, mult: a.multiplier }, b: { speed: b.speed, percent: b.percent, mult: b.multiplier } });
          }
          }
        }
      }
    }
  }
  for (const shoeBonus of [0.04, 0.13, 0.20, 0.5]) {
    for (const mounted of [false, true]) {
      const input = { mounted, charging: mounted, shoeBonus, buffPct: 0.1 };
      const a = PSS.computeMoveSpeed(input); const b = MS.computeMoveSpeed(input);
      parityChecks += 1;
      if (a.speed !== b.speed || a.percent !== b.percent || a.multiplier !== b.multiplier) mismatches.push({ input, a: a.speed, b: b.speed });
    }
  }
  check('mount_system.js computeMoveSpeed 와 1:1 전수 대조 — ' + parityChecks + '조합(야외·실내 포함) 전부 동일', parityChecks >= 200 && mismatches.length === 0, mismatches.slice(0, 3));
  check('formatMoveSpeed 한글 표시 — "이동 속도 130% (4.42 m/s · 도보)"', PSS.formatMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.10 }) === '이동 속도 130% (4.42 m/s · 도보)', PSS.formatMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.10 }));
  check('formatMoveSpeed 실내 표시 — "이동 속도 100% (2.04 m/s · 도보·실내)"', PSS.formatMoveSpeed({ indoor: true }) === '이동 속도 100% (2.04 m/s · 도보·실내)', PSS.formatMoveSpeed({ indoor: true }));
  check('formatMoveSpeed 상한 표시 — "·상한" 문구', PSS.formatMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.30 }).includes('135%') && PSS.formatMoveSpeed({ shoeGrade: 'mythic', walkBuffPct: 0.30 }).includes('상한'));
  check('쓰레기 입력 안전 — computeMoveSpeed(null/숫자) throw 없음', PSS.computeMoveSpeed(null).speed === 3.4 && PSS.computeMoveSpeed(42).speed === 3.4);
}

/* ═══════════════════════════════════════════════════════════════════════════
   C. #3 공격 속도 밸런스 (확정 공식)
   ═══════════════════════════════════════════════════════════════════════════ */
section('C. #3 공격 속도 밸런스 — 무기 8종 · 장갑 8등급 · 180% 상한 · 최소 0.24s');
{
  check('상수 — 공속 상한 180% · 최소 쿨타임 0.24s', PSS.ATK_SPEED_CAP_MULT === 1.80 && PSS.MIN_EFFECTIVE_CD === 0.24);

  const weaponExpect = [['dagger', '단검', 0.42], ['twin_dagger', '쌍검', 0.42], ['one_hand_sword', '한손검', 0.58], ['bow', '활', 0.65], ['wand', '완드', 0.68], ['staff', '지팡이', 0.68], ['greatsword', '양손 대검', 0.95], ['warhammer', '워해머', 0.95]];
  let wOk = true; const wBad = [];
  for (const [key, ko, cd] of weaponExpect) {
    const w = PSS.WEAPON_TYPES[key];
    const byKo = PSS.resolveWeaponType(ko);
    const byObj = PSS.resolveWeaponType({ weaponType: ko });
    const r = PSS.computeAttackSpeed({ weaponType: ko });
    if (!w || w.nameKo !== ko || w.baseCd !== cd || byKo !== key || byObj !== key || r.ok !== true || r.baseCd !== cd || r.effectiveCd !== cd || r.percent !== 100) { wOk = false; wBad.push([key, w, byKo, byObj, r]); }
  }
  check('무기 8종 기본 쿨타임 — 단검/쌍검 0.42 · 한손검 0.58 · 활 0.65 · 완드/지팡이 0.68 · 양손 대검/워해머 0.95', wOk, wBad);

  const gloveExpect = [['common', '일반', 0.00], ['advanced', '고급', 0.04], ['rare', '희귀', 0.08], ['epic', '영웅', 0.12], ['set', '세트', 0.14], ['legendary', '전설', 0.16], ['unique', '유니크', 0.18], ['mythic', '신화', 0.22]];
  let gOk = true; const gBad = [];
  for (const [key, ko, bonus] of gloveExpect) {
    const g = PSS.GLOVE_GRADES[key];
    const r = PSS.computeAttackSpeed({ weaponType: 'one_hand_sword', gloveGrade: ko });
    const expectCd = Math.round((0.58 / (1 + bonus)) * 1000) / 1000;
    if (!g || g.nameKo !== ko || g.bonus !== bonus || PSS.resolveGloveGrade(ko) !== key || r.gloveBonus !== bonus || r.effectiveCd !== expectCd || r.percent !== Math.round((1 + bonus) * 10000) / 100) { gOk = false; gBad.push([key, g, r]); }
  }
  check('장갑 8등급 — 일반 +0% · 고급 +4% · 희귀 +8% · 영웅 +12% · 세트 +14% · 전설 +16% · 유니크 +18% · 신화 +22%', gOk, gBad);

  const dMyth = PSS.computeAttackSpeed({ weaponType: 'twin_dagger', gloveGrade: 'mythic' });
  check('쌍검 + 신화 장갑 — 122% · 0.42 / 1.22 = 0.344초', dMyth.effectiveCd === 0.344 && dMyth.percent === 122 && dMyth.capped === false && dMyth.atkSpeedMult === 1.22, dMyth);
  const gsMyth = PSS.computeAttackSpeed({ weaponType: '양손 대검', gloveGrade: '신화' });
  check('양손 대검 + 신화 장갑 — 0.95 / 1.22 = 0.779초', gsMyth.effectiveCd === 0.779 && gsMyth.percent === 122, gsMyth);
  const staffMyth = PSS.computeAttackSpeed({ weaponType: 'staff', gloveGrade: '유니크' });
  check('지팡이 + 유니크 장갑(+18%) — 0.68 / 1.18 = 0.576초', staffMyth.effectiveCd === 0.576 && staffMyth.percent === 118, staffMyth);

  const overCap = PSS.computeAttackSpeed({ weaponType: 'dagger', gloveGrade: 'mythic', atkSpeedBonus: 0.8 });
  check('공속 상한 180% — 총 보너스 102%여도 1.8배로 고정 · dagger 0.42/1.8 = 0.233 → 최소 쿨타임 0.24초 · capped', overCap.atkSpeedMult === 1.8 && overCap.percent === 180 && overCap.capped === true && overCap.effectiveCd === 0.24, overCap);
  const gsCap = PSS.computeAttackSpeed({ weaponType: 'greatsword', gloveGrade: 'mythic', atkSpeedBonus: 0.7 });
  check('양손 대검 + 초과 보너스 — 0.95 / 1.8 = 0.528초(상한 적용)', gsCap.effectiveCd === 0.528 && gsCap.capped === true, gsCap);

  check('최소 쿨타임 0.24초 — effectiveCooldown(0.30, 1.8) = 0.24 (0.1667 → 하한)', PSS.effectiveCooldown(0.30, 1.8) === 0.24 && PSS.effectiveCooldown(0.24, 1.8) === 0.24);
  check('effectiveCooldown 공식 — max(0.24, baseCd / min(1.8, mult))', near(PSS.effectiveCooldown(0.42, 1.22), 0.42 / 1.22, 1e-12) && near(PSS.effectiveCooldown(0.95, 9), 0.95 / 1.8, 1e-12) && PSS.effectiveCooldown(NaN, 1) === null && PSS.effectiveCooldown(-1, 1) === null);

  const bareDagger = PSS.computeAttackSpeed({ weaponType: 'dagger' });
  check('무기만(장갑 없음) — 0.42초 · 초당 2.381회', bareDagger.effectiveCd === 0.42 && bareDagger.attacksPerSecond === 2.381 && bareDagger.percent === 100 && bareDagger.gloveBonus === 0, bareDagger);

  const unknown = PSS.computeAttackSpeed({ weaponType: '장창' });
  check('미지 무기 — unknown_weapon · effectiveCd null(상태 변화 없음)', unknown.ok === false && unknown.reason === 'unknown_weapon' && unknown.effectiveCd === null, unknown);
  const noWeapon = PSS.computeAttackSpeed({});
  check('무기 누락 — unknown_weapon', noWeapon.ok === false && noWeapon.reason === 'unknown_weapon');
  const weirdGlove = PSS.computeAttackSpeed({ weaponType: 'bow', gloveGrade: '전설급???' });
  check('모르는 장갑 등급 → 보너스 0(활 0.65초)', weirdGlove.ok === true && weirdGlove.effectiveCd === 0.65 && weirdGlove.gloveBonus === 0);
  const negBonus = PSS.computeAttackSpeed({ weaponType: 'bow', gloveBonus: -0.5, atkSpeedBonus: NaN });
  check('음수/NaN 보너스 — 0으로 클램프(활 0.65초)', negBonus.ok === true && negBonus.effectiveCd === 0.65 && negBonus.gloveBonus === 0 && negBonus.extraBonus === 0);

  check('formatAttackSpeed 한글 표시 — "공격 속도 122% (0.344초 · 초당 2.91회 · 쌍검)"', PSS.formatAttackSpeed({ weaponType: '쌍검', gloveGrade: '신화' }) === '공격 속도 122% (0.344초 · 초당 2.91회 · 쌍검)', PSS.formatAttackSpeed({ weaponType: '쌍검', gloveGrade: '신화' }));
  check('formatAttackSpeed — 무기 없음 한글 안내', PSS.formatAttackSpeed({}).includes('무기 정보 없음'));
  check('쓰레기 입력 안전 — computeAttackSpeed(null) throw 없음', PSS.computeAttackSpeed(null).ok === false);
}

/* ═══════════════════════════════════════════════════════════════════════════
   D. #4 자동 저장 · 이어하기 (save_envelope_v1)
   ═══════════════════════════════════════════════════════════════════════════ */
section('D. #4 자동 저장 · 이어하기 — localStorage 안전 래퍼 · save_envelope_v1 · 손상 복구');
function makeFakeStorage() {
  const map = new Map();
  return {
    map,
    getItem(k) { const key = String(k); return map.has(key) ? map.get(key) : null; },
    setItem(k, v) { map.set(String(k), String(v)); },
    removeItem(k) { map.delete(String(k)); }
  };
}
function makeThrowingStorage() {
  return { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
}
function makeQuotaStorage(limitBytes) {
  const map = new Map();
  return {
    map,
    getItem(k) { const key = String(k); return map.has(key) ? map.get(key) : null; },
    setItem(k, v) {
      let total = 0;
      for (const [kk, vv] of map) if (kk !== String(k)) total += vv.length;
      if (total + String(v).length > limitBytes) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      map.set(String(k), String(v));
    },
    removeItem(k) { map.delete(String(k)); }
  };
}
{
  check('상수 — save_envelope_v1 · version 1 · 자동 저장 이벤트(퀘스트·강화·레벨업·체크포인트·지역)', SR.SAVE_FORMAT === 'save_envelope_v1' && SR.SAVE_VERSION === 1 && ['quest', 'upgrade', 'levelup', 'checkpoint', 'zone'].every((e) => SR.AUTO_SAVE_EVENTS.includes(e)));

  // 안전 래퍼
  const okStore = makeFakeStorage();
  const good = SR.createSafeStorage(okStore);
  check('안전 래퍼 — 정상 저장소 available:true · 프로브 잔여물 0', good.available === true && good.volatile === false && okStore.map.size === 0, { a: good.available, size: okStore.map.size });
  const denied = SR.createSafeStorage(makeThrowingStorage());
  check('안전 래퍼 — 접근 거부 저장소 → 세션 메모리 폴백(volatile:true, throw 0)', denied.available === false && denied.volatile === true && denied.reason === 'storage_denied' && denied.setItem('k', 'v').ok === true && denied.getItem('k') === 'v');
  const deniedNoFallback = SR.createSafeStorage(makeThrowingStorage(), { memoryFallback: false });
  check('안전 래퍼 — memoryFallback:false → 쓰기 실패 반환', deniedNoFallback.volatile === false && deniedNoFallback.setItem('k', 'v').ok === false && deniedNoFallback.getItem('k') === null);
  const nullStore = SR.createSafeStorage(null);
  check('안전 래퍼 — 저장소 null → 세션 메모리 폴백', nullStore.volatile === true && nullStore.reason === 'no_storage');
  const deadProbe = { getItem() { return null; }, setItem() {}, removeItem() {} };
  check('안전 래퍼 — 저장이 안 먹는 저장소(probe_failed) → 폴백', SR.createSafeStorage(deadProbe).volatile === true && SR.createSafeStorage(deadProbe).reason === 'probe_failed');

  // 체크섬 · 안정 직렬화 · 엔벨로프
  const c1 = SR.computeChecksum(SR.stableStringify({ b: 1, a: [2, { y: '가', x: '나' }] }));
  const c2 = SR.computeChecksum(SR.stableStringify({ a: [2, { x: '나', y: '가' }], b: 1 }));
  check('안정 직렬화 — 키 순서와 무관하게 같은 체크섬(fnv1a32)', c1 === c2 && c1.startsWith('fnv1a32:'), [c1, c2]);
  const env = SR.createSaveEnvelope({ hp: 10, name: '순례자' }, { savedAt: 1234, slot: 'auto', reason: 'quest', auto: true });
  check('createSaveEnvelope — 형식·버전·체크섬·auto', env.format === 'save_envelope_v1' && env.version === 1 && env.savedAt === 1234 && env.auto === true && env.reason === 'quest' && SR.computeChecksum(SR.stableStringify({ hp: 10, name: '순례자' })) === env.checksum);
  check('verifyEnvelope — 정상 통과', SR.verifyEnvelope(env).ok === true);
  check('verifyEnvelope — 비객체/형식/버전/페이로드/체크섬 누락/변조 거부',
    SR.verifyEnvelope(null).reason === 'not_object' && SR.verifyEnvelope({ ...env, format: 'x' }).reason === 'bad_format' && SR.verifyEnvelope({ ...env, version: 2 }).reason === 'unsupported_version' &&
    SR.verifyEnvelope({ ...env, payload: [] }).reason === 'bad_payload' && SR.verifyEnvelope({ ...env, checksum: '' }).reason === 'missing_checksum' &&
    SR.verifyEnvelope({ ...env, payload: { hp: 999 } }).reason === 'checksum_mismatch');
  let cyclicErr = null; const cyc = { a: 1 }; cyc.self = cyc;
  try { SR.stableStringify(cyc); } catch (e) { cyclicErr = e.message; }
  check('stableStringify — 순환 참조 탐지', cyclicErr === 'cyclic_structure');

  // 저장 → 불러오기 → 이어하기
  const store = makeFakeStorage();
  let clock = 1766700000000;
  const save = SR.createSaveSystem({ storage: store, now: () => clock, slot: 'auto' });
  check('키 이름 — save_envelope_v1 포함', save.keys.main === 'darksalt_act1.auto.save_envelope_v1' && save.keys.backup === 'darksalt_act1.auto.save_envelope_v1.bak', save.keys);
  check('빈 저장소 — load missing · resume 새로 시작', save.load().ok === false && save.load().reason === 'missing' && save.load().shouldReset === true && save.resume().canResume === false && save.resume().freshStart === true && save.resume().labelKo === '새로 시작');

  const P1 = { level: 4, hp: 180, maxHp: 205, questStage: 2, gold: 320, equipment: ['녹슨 아버지의 쇠검', '천 상의'], relics: ['여신의 등불'] };
  const sv = save.save(P1, { reason: 'quest', savedAt: clock });
  check('save() — 성공 · savedAt/checksum/bytes · 키 포함', sv.ok === true && sv.savedAt === clock && sv.checksum.startsWith('fnv1a32:') && sv.bytes > 50 && store.map.has(save.keys.main), sv);
  const ld = save.load();
  check('load() — 페이로드 완전 일치 · recovered:false · source main', ld.ok === true && ld.recovered === false && ld.source === 'main' && JSON.stringify(ld.payload) === JSON.stringify(P1) && ld.savedAt === clock);
  check('hasSave() · resume() 이어하기', save.hasSave() === true && save.resume().canResume === true && save.resume().labelKo === '이어하기' && save.resume().payload.level === 4);

  clock += 5000;
  const auto1 = save.autosave('levelup', { ...P1, level: 5, hp: 205 });
  clock += 5000;
  const auto2 = save.autosave('upgrade', { ...P1, level: 5, atkUpgrade: 2 });
  clock += 5000;
  const auto3 = save.autosave('quest', { ...P1, level: 5, questStage: 3 });
  check('autosave — 레벨업/강화/퀘스트 3연속 자동 저장 · autoSaveCount 3 · 한글 라벨', auto1.ok && auto2.ok && auto3.ok && auto1.auto === true && auto1.knownEvent === true && auto1.event === 'levelup' && auto1.labelKo === '레벨업' && save.autoSaveCount === 3 && save.getState().lastSave.reason === 'quest', [auto1.labelKo, save.autoSaveCount]);
  check('autosave — 빈 이벤트 거부', save.autosave('', P1).ok === false && save.autosave('', P1).reason === 'invalid_event');
  check('load() — 최신 퀘스트 저장이 최신', save.load().payload.questStage === 3 && save.getState().autoSaveCount === 3);

  // 백업 승격 — 직전 정상 저장이 .bak 에 있다
  check('직전 정상 저장 .bak 승격', store.map.has(save.keys.backup) && JSON.parse(store.map.get(save.keys.backup)).payload.questStage === 2, JSON.parse(store.map.get(save.keys.backup)).payload.questStage);

  // 메인 손상(잘못된 JSON) → 백업 자동 복구 + 메인 재기록
  store.map.set(save.keys.main, '{broken json!!');
  const rec1 = save.load();
  check('메인 손상(bad_json) → 직전 백업 복구 · recovered true · source backup', rec1.ok === true && rec1.recovered === true && rec1.source === 'backup' && rec1.recoveryReason === 'bad_json' && rec1.payload.questStage === 2, { ok: rec1.ok, recovered: rec1.recovered, reason: rec1.recoveryReason, stage: rec1.payload && rec1.payload.questStage });
  const rec2 = save.load();
  check('복구 후 메인 재기록 — 다음 load 는 정상(main) · recovered false', rec2.ok === true && rec2.recovered === false && rec2.source === 'main' && rec2.payload.questStage === 2);

  // 체크섬 변조 → 백업 복구
  const tampered = JSON.parse(store.map.get(save.keys.main));
  tampered.payload.gold = 999999;
  store.map.set(save.keys.main, JSON.stringify(tampered));
  const rec3 = save.load();
  check('체크섬 변조 → 복구 · recoveryReason checksum_mismatch', rec3.ok === true && rec3.recovered === true && rec3.recoveryReason === 'checksum_mismatch' && rec3.payload.gold !== 999999, { recovered: rec3.recovered, reason: rec3.recoveryReason });

  // 버전 불일치 + 백업도 불량 → 초기화 폴백
  const v2 = JSON.parse(store.map.get(save.keys.main)); v2.version = 2;
  store.map.set(save.keys.main, JSON.stringify(v2));
  store.map.set(save.keys.backup, '{"format":"save_envelope_v1"');
  const badBoth = save.load();
  check('메인 버전 불일치 + 백업 손상 → ok:false · unsupported_version · shouldReset', badBoth.ok === false && badBoth.reason === 'unsupported_version' && badBoth.shouldReset === true && badBoth.triedBackup === true && badBoth.payload === null, badBoth);
  const resetRes = save.loadOrReset();
  check('loadOrReset() — 손상 데이터 초기화 폴백(메인·백업 제거) · 새 시작', resetRes.ok === false && resetRes.reset === true && resetRes.freshStart === true && save.hasSave() === false && store.map.size === 0 && save.resume().labelKo === '새로 시작');

  // 잘못된 페이로드
  check('save(null/배열/문자열) → invalid_payload · 저장 변화 0', save.save(null).reason === 'invalid_payload' && save.save([1, 2]).reason === 'invalid_payload' && save.save('x').reason === 'invalid_payload' && save.hasSave() === false);
  check('save(순환 참조) → not_serializable', save.save(cyc).ok === false && save.save(cyc).reason === 'not_serializable');

  // 용량 초과 — 기존 저장 유지
  const qStore = makeQuotaStorage(1200);
  const qSave = SR.createSaveSystem({ storage: qStore, now: () => 5000 });
  const q1 = qSave.save({ small: 'a'.repeat(100) });
  const q2 = qSave.save({ big: 'b'.repeat(3000) });
  check('용량 초과(QuotaExceeded) — write_failed · 직전 정상 저장 유지', q1.ok === true && q2.ok === false && q2.reason === 'write_failed' && qSave.load().ok === true && qSave.load().payload.small.length === 100, { q1: q1.ok, q2: q2.reason, load: qSave.load().ok });

  // 저장소 거부 환경 — 세션 메모리 폴백으로 세션 내 저장/이어하기 동작
  const deniedSave = SR.createSaveSystem({ storage: makeThrowingStorage(), now: () => 7777 });
  const dSave = deniedSave.save({ level: 2, hp: 150 });
  const dLoad = deniedSave.load();
  check('저장소 거부 환경 — 세션 메모리 폴백 · volatile:true · 이어하기 동작', dSave.ok === true && dSave.volatile === true && dLoad.ok === true && dLoad.payload.level === 2 && deniedSave.getState().storageAvailable === false);
  const dAuto = deniedSave.autosave('checkpoint', { checkpointId: 'cabin' });
  check('폴백 환경 autosave 동작', dAuto.ok === true && dAuto.event === 'checkpoint' && deniedSave.autoSaveCount === 1);

  // 슬롯 정규화 · 클리어 · 기본 슬롯
  const weird = SR.createSaveSystem({ storage: makeFakeStorage(), slot: ' my/slot !! ' });
  check('슬롯 정규화 — 특수문자 치환 · throw 없음', weird.keys.main.startsWith('darksalt_act1.') && weird.keys.main.endsWith('.save_envelope_v1') && !/[ !/]/.test(weird.keys.main), weird.keys.main);
  const defSave = SR.createSaveSystem({ storage: makeFakeStorage() });
  check('기본 슬롯 auto', defSave.keys.main === 'darksalt_act1.auto.save_envelope_v1');
  const cleared = save.save(P1);
  const rm = save.clear();
  check('clear() — 메인·백업 제거 후 hasSave false', cleared.ok && rm.ok && rm.removed.length === 2 && save.hasSave() === false);
  const st = save.getState();
  check('getState() — 모듈 ID·저장소 상태·autoSaveCount', st.module === 'act1_save_and_respawn' && st.storageAvailable === true && st.autoSaveCount === 3 && st.hasSave === false);
}

/* ═══════════════════════════════════════════════════════════════════════════
   E. #5 가벼운 사망 · 부활 — 체크포인트 · 풀 회복 · 손실 0
   ═══════════════════════════════════════════════════════════════════════════ */
section('E. #5 가벼운 사망 · 부활 — 최근 모닥불/오두막 복귀 · HP/MP 풀 회복 · 장비/유품/골드 손실 0');
{
  check('기본 체크포인트 — 오두막(cabin) · 마을 모닥불 · 모닥불 야영지(안전지대)', SR.DEFAULT_CHECKPOINT_IDS.join(',') === 'cabin,village_bonfire,safe_camp_bonfire');
  const cpCabin = SR.DEFAULT_CHECKPOINTS.cabin, cpCamp = SR.DEFAULT_CHECKPOINTS.safe_camp_bonfire;
  check('체크포인트 좌표 — 오두막 문앞(-19.3, 16.0) · 야영지 모닥불(68.6, -1.4)', cpCabin.x === -19.3 && cpCabin.z === 16.0 && cpCabin.kind === 'cabin' && cpCamp.x === 68.6 && cpCamp.z === -1.4 && cpCamp.kind === 'bonfire' && cpCamp.nameKo.includes('모닥불'));
  check('손실 규칙 상수 — 장비 0 · 유품 0 · 골드 0 · HP/MP 100%', SR.RESPAWN_RULES.equipmentLoss === 0 && SR.RESPAWN_RULES.relicLoss === 0 && SR.RESPAWN_RULES.goldLoss === 0 && SR.RESPAWN_RULES.restoreHpPct === 100 && SR.RESPAWN_RULES.restoreMpPct === 100);

  const rs = SR.createRespawnSystem();
  check('시작 체크포인트 = 오두막 · 목록 3곳', rs.getActiveCheckpoint().id === 'cabin' && rs.listCheckpoints().length === 3);
  check('미지 체크포인트 거부', rs.setCheckpoint('nope').ok === false && rs.setCheckpoint('nope').reason === 'unknown_checkpoint' && rs.getActiveCheckpoint().id === 'cabin');
  check('registerCheckpoint — 잘못된 kind/좌표 거부 · 정상 등록', rs.registerCheckpoint({ id: 'bad', kind: 'inn', x: 0, z: 0 }).reason === 'invalid_kind' && rs.registerCheckpoint({ id: 'bad2', kind: 'bonfire', x: NaN, z: 0 }).reason === 'invalid_position' && rs.registerCheckpoint({ id: 'dungeon_camp', kind: 'bonfire', nameKo: '던전 입구 화로', x: 61.0, z: 2.0, yaw: 0, zone: 'dungeon_wolf' }).ok === true && rs.getCheckpoint('dungeon_camp').nameKo === '던전 입구 화로');
  check('restAtBonfire — 오두막은 not_bonfire · 모닥불은 체크포인트+회복', rs.restAtBonfire('cabin').reason === 'not_bonfire' && (() => { const p = { hp: 10, maxHp: 200, mp: 2, maxMp: 80, x: 0, z: 0 }; const r = rs.restAtBonfire('safe_camp_bonfire', p); return r.ok === true && r.checkpoint.id === 'safe_camp_bonfire' && p.hp === 200 && p.mp === 80; })());

  // 모닥불 도달 → 사망 → 부활
  const cpSet = rs.setCheckpoint('safe_camp_bonfire');
  check('setCheckpoint("safe_camp_bonfire") — 활성 체크포인트 갱신', cpSet.ok === true && rs.getActiveCheckpoint().id === 'safe_camp_bonfire' && rs.getActiveCheckpoint().nameKo === '모닥불 야영지 · 등불 안전지대');

  const player = {
    hp: 0, maxHp: 260, mp: 8, maxMp: 112, x: 74.5, z: 4.5, yaw: 1.1, dead: true, gold: 320,
    equipment: [{ id: 'heirloom-sword', name: '녹슨 아버지의 쇠검' }, { id: 'cloth-top', name: '천 상의' }, { id: 'cloth-boots', name: '천 신발' }],
    relics: ['여신의 등불'], heirlooms: ['아버지의 유품']
  };
  const snapshotBefore = JSON.stringify({ gold: player.gold, equipment: player.equipment, relics: player.relics, heirlooms: player.heirlooms });

  check('respawn() 데스 기록 전 호출 → not_dead', rs.respawn(player).ok === false && rs.respawn(player).reason === 'not_dead');
  const plan = rs.die(player);
  check('die() — 부활 계획만 계산 · 플레이어 미변경(hp 0 그대로) · 패널티 0', plan.ok === true && plan.died === true && plan.checkpoint.id === 'safe_camp_bonfire' && plan.penalty.equipmentLost === 0 && plan.penalty.relicLost === 0 && plan.penalty.goldLost === 0 && plan.restore.hpPct === 100 && player.hp === 0 && player.x === 74.5 && rs.hasPendingDeath() === true, plan);

  const back = rs.respawn(player);
  check('respawn() — HP 260/260 · MP 112/112 풀 회복', back.ok === true && back.respawned === true && player.hp === 260 && player.mp === 112 && back.hp === 260 && back.mp === 112, back);
  check('respawn() — 최근 모닥불 좌표로 복귀(x 68.6, z -1.4) · yaw 복원 · dead 해제', player.x === 68.6 && player.z === -1.4 && player.yaw === SR.DEFAULT_CHECKPOINTS.safe_camp_bonfire.yaw && player.dead === false && back.position.x === 68.6);
  check('respawn() — 장비/유품/골드 손실 0 (losses 전부 0 · 원본 객체 그대로)', back.losses.ok === true && back.losses.goldLost === 0 && back.losses.equipmentLost === 0 && back.losses.relicLost === 0 && snapshotBefore === JSON.stringify({ gold: player.gold, equipment: player.equipment, relics: player.relics, heirlooms: player.heirlooms }));
  check('respawn() — 사망 1 · 부활 1 · 대기 상태 해제', back.deathCount === 1 && back.respawnCount === 1 && rs.hasPendingDeath() === false && rs.getState().deathCount === 1);

  // 오두막 체크포인트로 다시
  rs.setCheckpoint('cabin');
  player.hp = 0; player.x = 10; player.z = 10;
  rs.die(player);
  const back2 = rs.respawn(player);
  check('오두막 체크포인트 부활 — (-19.3, 16.0) · HP 풀 · 손실 0', back2.ok === true && player.x === -19.3 && player.z === 16.0 && player.hp === 260 && back2.losses.ok === true && back2.deathCount === 2 && back2.respawnCount === 2);

  // verifyNoLoss — 손실 감지
  const b = SR.snapshotValuables(player);
  const afterLoss = JSON.parse(JSON.stringify(player)); afterLoss.gold = 100; afterLoss.equipment.pop();
  const l1 = SR.verifyNoLoss(b, SR.snapshotValuables(afterLoss));
  check('verifyNoLoss — 골드 220 · 장비 1개 손실 감지(ok:false)', l1.ok === false && l1.goldLost === 220 && l1.equipmentLost === 1 && l1.relicLost === 0, l1);
  const afterRelic = JSON.parse(JSON.stringify(player)); afterRelic.relics = []; afterRelic.heirlooms = [];
  const l2 = SR.verifyNoLoss(b, SR.snapshotValuables(afterRelic));
  check('verifyNoLoss — 유품 손실 감지(relicLost 2: relics + heirlooms)', l2.ok === false && l2.relicLost === 2, l2);
  check('verifyNoLoss — 동일 스냅샷이면 ok', SR.verifyNoLoss(b, SR.snapshotValuables(player)).ok === true);

  // healFull · 잘못된 플레이어 · 시리얼라이즈
  const hp = rs.healFull({ hp: 1, maxHp: 90, mp: 0, maxMp: 40 });
  check('healFull — HP/MP 풀 회복', hp.ok === true && hp.hp === 90 && hp.mp === 40);
  check('잘못된 플레이어 거부 — invalid_player / invalid_max_hp', rs.die(null).reason === 'invalid_player' && rs.die({ hp: 0 }).reason === 'invalid_max_hp' && rs.respawn('x').ok === false);
  rs.die(player);
  check('respawn(잘못된 플레이어) → 실패 · 대기 유지', rs.respawn({}).ok === false && rs.hasPendingDeath() === true);
  rs.respawn(player);

  const ser = rs.serialize();
  const rs2 = SR.createRespawnSystem();
  const rest = rs2.restore(ser);
  check('serialize/restore — 체크포인트·사망/부활 횟수 복원', rest.ok === true && rs2.getActiveCheckpoint().id === ser.checkpointId && rs2.getState().deathCount === ser.deathCount && rs2.getState().respawnCount === ser.respawnCount);
  check('restore(잘못된 상태) → invalid_state · 모르는 체크포인트 무시', rs2.restore(null).reason === 'invalid_state' && (() => { const before = rs2.getActiveCheckpoint().id; rs2.restore({ checkpointId: 'nope' }); return rs2.getActiveCheckpoint().id === before; })());

  // 저장 시스템과 이어 붙이기 — 부활 상태를 save_envelope_v1 페이로드에 넣어 왕복
  const store = makeFakeStorage();
  const save = SR.createSaveSystem({ storage: store, now: () => 99000 });
  save.autosave('checkpoint', { checkpointId: rs.serialize().checkpointId, respawn: rs.serialize(), player: { hp: player.hp, gold: player.gold } });
  const loaded = save.load();
  check('저장 ↔ 부활 연동 — 체크포인트·부활 횟수를 save_envelope_v1 로 왕복', loaded.ok === true && loaded.payload.respawn.checkpointId === 'cabin' && loaded.payload.respawn.respawnCount === ser.respawnCount, loaded.payload);
}

/* ═══════════════════════════════════════════════════════════════════════════
   F. #9 몬스터 선공/비선공 & 몰림 방지 AI
   ═══════════════════════════════════════════════════════════════════════════ */
section('F. #9 몬스터 선공/비선공 & 몰림 방지 AI');
{
  const bal = AI.validateAiBalance();
  check('밸런스 기준표 무결성 — validateAiBalance ok', bal.ok === true, bal.problems);
  check('비선공 = 들쥐 · 잿빛 슬라임', bal.passive.join(',') === 'ash_slime,field_mouse' && AI.isPassive('들쥐') && AI.isPassive('잿빛 슬라임') && AI.isAggressive('들쥐') === false);
  const aggressiveRoster = {
    young_wolf: '어린 늑대', goblin: '떠돌이 고블린', scout_captain: '정찰대장',
    dungeon_elite: '던전 정예', dungeon_boss: '던전 보스',
    road_boar: '들멧돼지', road_bandit: '산적 잔당', arden_crossbow_guard: '아덴 석궁병',
  };
  check('선공 8종 — 기본 5종과 연결 가도·아덴 3종의 한글 명칭 및 ID',
    bal.aggressive.join(',') === Object.keys(aggressiveRoster).sort().join(',') &&
    Object.entries(aggressiveRoster).every(([id, name]) => AI.resolveEnemyType(name) === id && AI.isAggressive(name)));
  check('한글 프로필 이름 100%', AI.getEnemyProfile('들쥐').nameKo === '들쥐' && AI.getEnemyProfile('잿빛 슬라임').nameKo === '잿빛 슬라임' && AI.getEnemyProfile('어린 늑대').nameKo === '어린 늑대' && AI.getEnemyProfile('goblin').nameKo === '떠돌이 고블린' && AI.getEnemyProfile('정찰대장').nameKo === '정찰대장' && AI.getEnemyProfile('dungeon_elite').nameKo === '던전 정예' && AI.getEnemyProfile('dungeon_boss').nameKo === '던전 보스');
  check('별칭 해석 — mouse/rat/wolf/slime/captain/elite/boss', AI.resolveEnemyType('mouse') === 'field_mouse' && AI.resolveEnemyType('wolf') === 'young_wolf' && AI.resolveEnemyType('slime') === 'ash_slime' && AI.resolveEnemyType('정찰대장') === 'scout_captain' && AI.resolveEnemyType('elite') === 'dungeon_elite' && AI.resolveEnemyType('nope') === null);
  let leashOk = true; for (const k of AI.ENEMY_TYPE_ORDER) { const r = AI.getLeashRadius(k); if (!(r >= 12 && r <= 14)) leashOk = false; }
  check('리쉬 거리 — 전 몬스터 스폰 이탈 12~14m 범위', leashOk && AI.LEASH_RANGE_MIN === 12 && AI.LEASH_RANGE_MAX === 14);

  check('동시 추적 상한 상수 — 필드 2 · 보스전 3 · 던전 3~4', AI.FIELD_CHASER_CAP === 2 && AI.FIELD_BOSS_CHASER_CAP === 3 && AI.DUNGEON_CHASER_CAP_MIN === 3 && AI.DUNGEON_CHASER_CAP_MAX === 4);
  check('resolveChaserCap — field 2 · fieldBoss 3 · dungeon 기본 4 · dungeonCap 3 · 9→4 클램프', AI.resolveChaserCap({ zone: 'field' }).cap === 2 && AI.resolveChaserCap({ zone: 'field', bossFight: true }).cap === 3 && AI.resolveChaserCap({ zone: 'dungeon' }).cap === 4 && AI.resolveChaserCap({ zone: 'dungeon', dungeonCap: 3 }).cap === 3 && AI.resolveChaserCap({ zone: 'dungeon', dungeonCap: 9 }).cap === 4 && AI.resolveChaserCap({ zone: 'dungeon', dungeonCap: 9 }).clamped === true && AI.resolveChaserCap({ zone: 'field_boss' }).cap === 3);

  check('공격 시차 스태거 — 1마리 400 · 2마리 400/700 · 3마리 400/550/700 · 4마리 400/500/600/700',
    AI.computeAttackStaggerMs(0, 1) === 400 && AI.computeAttackStaggerMs(0, 2) === 400 && AI.computeAttackStaggerMs(1, 2) === 700 &&
    [0, 1, 2].map((i) => AI.computeAttackStaggerMs(i, 3)).join(',') === '400,550,700' && [0, 1, 2, 3].map((i) => AI.computeAttackStaggerMs(i, 4)).join(',') === '400,500,600,700');
  check('스태거 범위 — 어떤 입력도 400~700ms 밖으로 안 나감(클램프)', (() => { for (let c = 1; c <= 8; c++) for (let i = -3; i < 12; i++) { const v = AI.computeAttackStaggerMs(i, c); if (v < 400 || v > 700) return false; } return AI.computeAttackStaggerMs(99, 3) === 700 && AI.computeAttackStaggerMs(-5, 3) === 400 && AI.computeAttackStaggerMs(NaN, NaN) === 400; })());

  // ── 비선공: 먼저 공격해야 반격 ──
  const passiveAI = AI.createEnemyAI({ zone: 'field' });
  passiveAI.addEnemy({ id: 'mouse-1', type: '들쥐', x: 2.0, z: 0 });
  passiveAI.addEnemy({ id: 'slime-1', type: '잿빛 슬라임', x: 0, z: 2.0 });
  const pNear = { x: 0, z: 0, inSafeZone: false, isDead: false };
  for (let i = 0; i < 60; i++) passiveAI.tick(50, pNear); // 3초간 2m 앞에 있어도
  let st = passiveAI.getState();
  check('비선공 — 2m 앞에 3초 서 있어도 들쥐·슬라임이 먼저 덮치지 않는다', st.chaserCount === 0 && st.enemies.every((e) => e.state === 'idle' && e.aggro === false), st.enemies.map((e) => [e.id, e.state, e.aggro]));
  check('비선공 — 공격 0회', st.counters.attacks === 0 && st.counters.engages === 0);

  // 때리면 반격 — 같은 거리(1.0m)의 다른 들쥐는 가만히(개별 인식)
  const pAI = AI.createEnemyAI({ zone: 'field' });
  pAI.addEnemy({ id: 'm1', type: 'field_mouse', x: 1.0, z: 0 });
  pAI.addEnemy({ id: 'm2', type: 'field_mouse', x: 1.8, z: 0 });
  const p0 = { x: 0, z: 0 };
  const prov = pAI.onPlayerAttack('m1', p0);
  check('비선공 반격 — 때린 들쥐만 반응 · 옆 들쥐는 대기(개별 인식)', prov.ok === true && prov.engaged === true && prov.helpers.length === 0 && prov.chaserCount === 1 && pAI.getEnemy('m2').aggro === false, prov);
  let firstAttackAt = null;
  for (let t = 50; t <= 600; t += 50) { pAI.tick(50, p0); if (firstAttackAt === null && pAI.getState().counters.attacks > 0) firstAttackAt = t; }
  check('비선공 반격 — 0.4초 스태거(400ms) 후 첫 공격 · 옆 들쥐 공격 0', firstAttackAt === 400 && pAI.getEnemy('m2').state === 'idle' && pAI.getEnemy('m1').lastReason === 'provoked', { firstAttackAt, m2: pAI.getEnemy('m2').state });

  // ── 선공: 인식 반경 안이면 자동 추격 ──
  const aggroAI = AI.createEnemyAI({ zone: 'field' });
  aggroAI.addEnemy({ id: 'wolf-far', type: '어린 늑대', x: 12.0, z: 0 });
  aggroAI.addEnemy({ id: 'wolf-near', type: '어린 늑대', x: 6.0, z: 0 });
  aggroAI.tick(50, p0);
  check('선공 — 인식 반경 8.5m 안(6m) 늑대만 추격 시작 · 12m 늑대는 대기', aggroAI.getEnemy('wolf-near').aggro === true && aggroAI.getEnemy('wolf-near').state === 'chase' && aggroAI.getEnemy('wolf-far').aggro === false && aggroAI.getState().chaserCount === 1, aggroAI.getState().chasers);
  const w0 = aggroAI.getEnemy('wolf-near');
  aggroAI.tick(100, p0);
  const w1 = aggroAI.getEnemy('wolf-near');
  check('선공 — 추격 이동(100ms 에 0.43m 전진) · 스태거 400ms 예약(50ms+400ms=450ms)', near(w0.x - w1.x, 0.43, 1e-6) && w1.staggerMs === 400 && near(w1.nextAttackAt, 450, 1e-9), { w0x: w0.x, w1x: w1.x, next: w1.nextAttackAt });

  // ── 필드 동시 추적 상한 2마리 ──
  const capAI = AI.createEnemyAI({ zone: 'field' });
  for (let i = 0; i < 5; i++) capAI.addEnemy({ id: 'w' + i, type: 'young_wolf', x: 3.0 + i * 0.4, z: 0 });
  for (let i = 0; i < 40; i++) capAI.tick(50, p0); // 2초
  const capSt = capAI.getState();
  check('필드 상한 — 늑대 5마리 중 동시 추적 최대 2마리 · 나머지 대기', capSt.chaserCount === 2 && capSt.chaserCap === 2 && capSt.maxChasersSeen === 2 && capSt.enemies.filter((e) => e.state === 'idle').length === 3, { ch: capSt.chaserCount, seen: capSt.maxChasersSeen });

  // 한 마리가 떨어져 나가면(상한이 줄면 evict) 다음 후보가 채운다
  const shrunk = capAI.setZone('field', { bossFight: true });
  check('보스전 전환 — 상한 3 · 부하 포함 3마리까지 추격', shrunk.cap === 3 && shrunk.zone === 'field' && shrunk.bossFight === true);
  capAI.tick(50, p0);
  check('상한 3 확대 후 다음 후보 합류 → 3마리(최대 3 초과 0)', capAI.getState().chaserCount === 3 && capAI.getState().maxChasersSeen === 3);
  const back2 = capAI.setZone('field', { bossFight: false });
  check('상한 2로 복귀 — 초과 추격자 즉시 어그로 해제(evicted 1) · chaserCount 2', back2.cap === 2 && back2.evicted.length === 1 && capAI.getState().chaserCount === 2 && capAI.getState().chaserCount <= capAI.getState().chaserCap, back2);

  // ── 던전 상한 3~4 ──
  const dunAI = AI.createEnemyAI({ zone: 'dungeon' });
  for (let i = 0; i < 6; i++) dunAI.addEnemy({ id: 'e' + i, type: 'dungeon_elite', x: 3.0 + i * 0.3, z: 0 });
  for (let i = 0; i < 20; i++) dunAI.tick(50, p0);
  check('던전 상한 — 기본 최대 4마리', dunAI.getState().chaserCap === 4 && dunAI.getState().chaserCount === 4 && dunAI.getState().maxChasersSeen === 4);
  const dc3 = dunAI.setDungeonCap(3);
  check('던전 상한 3 — 즉시 3마리로 축소 · clamped false', dc3.ok === true && dc3.cap === 3 && dc3.evicted.length === 1 && dunAI.getState().chaserCount === 3);
  check('setDungeonCap(7) → 4 클램프 · 잘못된 값 거부', dunAI.setDungeonCap(7).cap === 4 && dunAI.setDungeonCap(7).clamped === true && dunAI.setDungeonCap(2.5).ok === false);

  // ── 리쉬: 스폰 12~14m 이탈 → 즉시 해제 → 복귀 + HP 회복(풀) ──
  const leashAI = AI.createEnemyAI({ zone: 'field' });
  leashAI.addEnemy({ id: 'wolf', type: 'young_wolf', x: 0, z: 0, hp: 40, maxHp: 100 });
  const pLeash = { x: 5, z: 0 };
  leashAI.tick(50, pLeash);
  check('리쉬 준비 — 5m 거리 늑대 추격 시작(스폰 (0,0))', leashAI.getEnemy('wolf').aggro === true);
  let leashBrokeAt = null; let maxSpawnDist = 0;
  for (let step = 0; step < 120; step++) {
    pLeash.x += 0.25; // 플레이어가 서쪽으로 계속 도망
    leashAI.tick(50, pLeash);
    const e = leashAI.getEnemy('wolf');
    maxSpawnDist = Math.max(maxSpawnDist, Math.hypot(e.x - 0, e.z - 0));
    if (leashBrokeAt === null && e.state === 'return') leashBrokeAt = { dist: Math.hypot(e.x, e.z), reason: e.lastReason };
  }
  const ls = leashAI.getState();
  check('리쉬 — 스폰 12m 초과 즉시 어그로 해제(reason leash) · 최대 이탈 12m 직후 · return 상태', leashBrokeAt !== null && leashBrokeAt.reason === 'leash' && maxSpawnDist > 12 && maxSpawnDist <= 12 + 0.3 && ls.disengageReasons.leash >= 1, { leashBrokeAt, maxSpawnDist });
  // 이제 플레이어를 멀리 두고(또는 치워두고) 복귀 완료까지 진행
  for (let i = 0; i < 120; i++) leashAI.tick(50, { x: 200, z: 0 });
  const lr = leashAI.getEnemy('wolf');
  check('복귀 완료 — 스폰(0,0) 제자리 · HP 풀 회복(100/100) · state idle · aggro false', lr.state === 'idle' && lr.aggro === false && near(lr.x, 0, 1e-9) && near(lr.z, 0, 1e-9) && lr.hp === 100, lr);
  check('복귀 카운터 — returns ≥ 1', leashAI.getState().counters.returns >= 1);

  // ── 추적 포기(원거리 이탈) ──
  const lostAI = AI.createEnemyAI({ zone: 'field' });
  lostAI.addEnemy({ id: 'gob', type: 'goblin', x: 2, z: 0 });
  lostAI.tick(50, { x: 0, z: 0 });
  check('추적 포기 준비 — 2m 고블린 추격', lostAI.getEnemy('gob').aggro === true);
  lostAI.tick(50, { x: 60, z: 0 });
  check('추적 포기 — 인식 반경×1.9(17.1m) 밖 60m → lost 해제 · 제자리 복귀 완료(idle)', lostAI.getState().disengageReasons.lost === 1 && lostAI.getEnemy('gob').state === 'idle' && lostAI.getEnemy('gob').aggro === false && near(lostAI.getEnemy('gob').x, 2, 1e-9), lostAI.getEnemy('gob'));

  // ── 공격 시차 스태거: 3마리가 동시에 붙어도 같은 프레임 겹침 0 ──
  const stagAI = AI.createEnemyAI({ zone: 'dungeon' });
  stagAI.addEnemy({ id: 's0', type: 'young_wolf', x: 1.5, z: 0 });
  stagAI.addEnemy({ id: 's1', type: 'young_wolf', x: 0, z: 1.5 });
  stagAI.addEnemy({ id: 's2', type: 'young_wolf', x: -1.5, z: 0 });
  const attackLog = [];
  for (let i = 0; i < 80; i++) { // 4초
    stagAI.tick(50, p0);
    for (const ev of stagAI.getState().events) if (ev.type === 'attack') attackLog.push({ id: ev.id, at: ev.at });
  }
  const firstRound = attackLog.filter((a) => a.at <= 750);
  const times = attackLog.map((a) => a.at);
  const uniqueTimes = new Set(times).size === times.length;
  const sorted = times.slice().sort((a, b) => a - b);
  let minGap = Infinity; for (let i = 1; i < sorted.length; i++) minGap = Math.min(minGap, sorted[i] - sorted[i - 1]);
  check('스태거 — 3마리 첫 공격이 400ms / 550ms / 700ms(교전 시각 50ms 기준) 로 분산', firstRound.length === 3 && firstRound.map((a) => a.at - 50).join(',') === '400,550,700', attackLog.slice(0, 6));
  check('스태거 — 4초간 공격 ' + attackLog.length + '회 어떤 두 공격도 같은 프레임/120ms 미만 겹침 0', attackLog.length >= 6 && uniqueTimes && minGap >= 120, { count: attackLog.length, uniqueTimes, minGap });
  check('스태거 — 각 개체 공격 쿨타임(1.2s) 준수', (() => { const byId = {}; for (const a of attackLog) (byId[a.id] = byId[a.id] || []).push(a.at); return Object.values(byId).every((arr) => arr.every((t, i) => i === 0 || t - arr[i - 1] >= 1200 - 1e-9)); })(), attackLog);

  // ── 개별 인식(사회적 어그로): 한 마리 쳐도 가까운 1마리만 합류 ──
  const socialAI = AI.createEnemyAI({ zone: 'field' });
  socialAI.addEnemy({ id: 'w0', type: 'young_wolf', x: 0, z: 0 });
  socialAI.addEnemy({ id: 'w1', type: 'young_wolf', x: 3.0, z: 0 });   // 3.0m — 가장 가까움
  socialAI.addEnemy({ id: 'w2', type: 'young_wolf', x: 3.5, z: 0.5 }); // 3.54m — 반경 4m 안이지만 두 번째
  socialAI.addEnemy({ id: 'w3', type: 'young_wolf', x: 8.0, z: 0 });   // 8m — 반경 밖
  socialAI.addEnemy({ id: 'w4', type: 'young_wolf', x: -8.0, z: 0 });  // 8m — 반경 밖
  const soc = socialAI.onPlayerAttack('w0', { x: 0, z: 1.2 });
  check('사회적 어그로 — 맞은 늑대 + 4m 내 가장 가까운 늑대 1마리만 합류(최대 1)', soc.ok === true && soc.engaged === true && soc.helpers.length === 1 && soc.helpers[0] === 'w1' && soc.chaserCount === 2 && socialAI.getEnemy('w2').aggro === false && socialAI.getEnemy('w3').aggro === false && socialAI.getEnemy('w4').aggro === false, soc);

  // 상한이 이미 찼으면 합류 0 — 다만 직접 때린 몹은 반드시 반격(가장 먼 추격자 1마리 교체, 상한 유지)
  const capProv = AI.createEnemyAI({ zone: 'field' });
  capProv.addEnemy({ id: 'a1', type: 'young_wolf', x: 4.0, z: 0 });
  capProv.addEnemy({ id: 'a2', type: 'young_wolf', x: 4.6, z: 0 });
  capProv.addEnemy({ id: 'a3', type: 'young_wolf', x: 6.0, z: 0 });
  const cp0 = { x: 0, z: 0 };
  for (let i = 0; i < 4; i++) capProv.tick(50, cp0); // a1, a2 추격(2/2), a3 대기
  check('상한 포화 준비 — a1·a2 추격 중(a3 대기)', capProv.getState().chasers.slice().sort().join(',') === 'a1,a2' && capProv.getEnemy('a3').aggro === false);
  const cpv = capProv.onPlayerAttack('a3', cp0);
  const cps = capProv.getState();
  check('직접 피격 반격 — 상한 포화여도 때린 몹은 반응(가장 먼 a2 교체) · chaserCount 2 유지', cpv.ok === true && cps.chaserCount === 2 && capProv.getEnemy('a2').state === 'return' && capProv.getEnemy('a2').lastReason === 'cap_evicted' && capProv.getEnemy('a1').aggro === true && capProv.getEnemy('a3').aggro === true && cps.counters.evictions === 1, { ch: cps.chaserCount, a2: capProv.getEnemy('a2').state, a3: capProv.getEnemy('a3').aggro, ev: cps.counters.evictions });

  // ── 안전지대 · 플레이어 사망 → 즉시 해제 ──
  const safeAI = AI.createEnemyAI({ zone: 'field' });
  safeAI.addEnemy({ id: 'w', type: 'young_wolf', x: 4, z: 0 });
  safeAI.tick(50, { x: 0, z: 0, inSafeZone: false, isDead: false });
  for (let i = 0; i < 5; i++) safeAI.tick(50, { x: 0, z: 0, inSafeZone: false, isDead: false }); // 스폰에서 떨어진 추격 상태
  check('안전지대 준비 — 추격 중(스폰 이탈)', safeAI.getEnemy('w').aggro === true && safeAI.getEnemy('w').x < 3.9);
  safeAI.tick(50, { x: 0, z: 0, inSafeZone: true, isDead: false });
  check('안전지대 진입 — 즉시 safe_zone 해제 · return · 새 인식 0', safeAI.getEnemy('w').state === 'return' && safeAI.getEnemy('w').aggro === false && safeAI.getState().disengageReasons.safe_zone === 1 && safeAI.getState().chaserCount === 0, safeAI.getEnemy('w'));
  for (let i = 0; i < 60; i++) safeAI.tick(50, { x: 0, z: 0, inSafeZone: true, isDead: false });
  check('안전지대 체류 — 복귀 후에도 다시 달려들지 않음(idle)', safeAI.getEnemy('w').state === 'idle' && safeAI.getEnemy('w').aggro === false);
  const deadAI = AI.createEnemyAI({ zone: 'field' });
  deadAI.addEnemy({ id: 'w', type: 'young_wolf', x: 4, z: 0 });
  deadAI.tick(50, { x: 0, z: 0 });
  for (let i = 0; i < 5; i++) deadAI.tick(50, { x: 0, z: 0 });
  deadAI.tick(50, { x: 0, z: 0, isDead: true });
  check('플레이어 사망 — 즉시 player_dead 해제', deadAI.getEnemy('w').state === 'return' && deadAI.getEnemy('w').aggro === false && deadAI.getState().disengageReasons.player_dead === 1, deadAI.getEnemy('w'));

  // ── 잘못된 입력 ──
  const vAI = AI.createEnemyAI({ zone: 'field' });
  check('addEnemy 잘못된 입력 — 미지 타입/중복 id/NaN 좌표/빈 id 거부', vAI.addEnemy({ id: 'x', type: '용', x: 0, z: 0 }).reason === 'unknown_type' && vAI.addEnemy({ id: 'x', type: '들쥐', x: 0, z: 0 }).ok === true && vAI.addEnemy({ id: 'x', type: '들쥐', x: 1, z: 1 }).reason === 'duplicate_id' && vAI.addEnemy({ id: 'y', type: '들쥐', x: NaN, z: 0 }).reason === 'invalid_position' && vAI.addEnemy({ type: '들쥐', x: 0, z: 0 }).reason === 'missing_id' && vAI.addEnemy(null).reason === 'invalid_spec' && vAI.getState().enemies.length === 1);
  const beforeBad = JSON.stringify(vAI.getState());
  vAI.tick(-5, p0); vAI.tick(NaN, p0); vAI.tick('x', p0);
  check('음수/NaN dt → 상태 무변화', beforeBad === JSON.stringify(vAI.getState()));
  check('provoke/removeEnemy 미지 id 거부', vAI.provoke('nope').reason === 'unknown_enemy' && vAI.removeEnemy('nope').reason === 'unknown_enemy' && vAI.removeEnemy('x').ok === true && vAI.getState().enemies.length === 0);
  check('죽은 몹 도발 거부 — dead_enemy', (() => { const d = AI.createEnemyAI(); d.addEnemy({ id: 'm', type: '들쥐', x: 1, z: 0, hp: 0, maxHp: 30 }); const r = d.provoke('m'); return r.ok === false && r.reason === 'dead_enemy'; })());

  // ── 훅 · 리셋 · 결정성 ──
  let engagedHook = 0, attackHook = 0, disHook = 0, retHook = 0;
  const hooked = AI.createEnemyAI({ onEngage() { engagedHook += 1; }, onAttack() { attackHook += 1; }, onDisengage() { disHook += 1; }, onReturn() { retHook += 1; throw new Error('hook'); } });
  hooked.addEnemy({ id: 'w', type: 'young_wolf', x: 4, z: 0 });
  for (let i = 0; i < 30; i++) hooked.tick(50, p0); // 1.5초 — 접근(0.51s) + 스태거(0.4s) 후 첫 공격
  hooked.tick(50, { x: 0, z: 0, inSafeZone: true });
  for (let i = 0; i < 80; i++) hooked.tick(50, { x: 0, z: 0, inSafeZone: true });
  check('훅 호출 — onEngage/onAttack/onDisengage/onReturn(throw 훅도 진행 무방)', engagedHook >= 1 && attackHook >= 1 && disHook === 1 && retHook === 1, [engagedHook, attackHook, disHook, retHook]);
  const resetSt = hooked.reset();
  check('reset() — 몬스터·카운터 초기화', resetSt.enemies.length === 0 && resetSt.counters.attacks === 0 && resetSt.counters.engages === 0 && resetSt.now === 0);

  function runScenario() {
    const a = AI.createEnemyAI({ zone: 'field' });
    a.addEnemy({ id: 'w0', type: 'young_wolf', x: 3, z: 0 });
    a.addEnemy({ id: 'w1', type: 'young_wolf', x: 3.4, z: 0.5 });
    a.addEnemy({ id: 'm0', type: '들쥐', x: 1.5, z: 0 });
    const log = [];
    a.onPlayerAttack('m0', { x: 0, z: 0 });
    for (let i = 0; i < 40; i++) { a.tick(50, { x: 0, z: 0 }); log.push(a.getState().enemies.map((e) => [e.id, e.x, e.z, e.state, e.aggro, e.hp])); }
    return JSON.stringify(log);
  }
  check('결정성 — 같은 입력 2회 완전 동일(난수 0)', runScenario() === runScenario());
}

/* ═══════════════════════════════════════════════════════════════════════════
   G. 소스 위생 · 미배선(금지 파일 무수정) · 100% 한글
   ═══════════════════════════════════════════════════════════════════════════ */
section('G. 소스 위생 · 미배선 확인');
{
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const ALL_SRC = [['player_stats_speed.js', stripComments(PSS_SRC)], ['save_and_respawn.js', stripComments(SR_SRC)], ['enemy_ai_balance.js', stripComments(AI_SRC)]];
  for (const [name, src] of ALL_SRC) {
    check(name + ' — 정적 import 0 · require 0 (독립 모듈)', !/^\s*import\s/m.test(src) && !/\brequire\(/.test(src));
    check(name + ' — Math.random 0 (결정적)', !/Math\.random/.test(src));
    check(name + ' — THREE 0 · document 0 · window 0', !/\bTHREE\b/.test(src) && !/\bdocument\b/.test(src) && !/\bwindow\b/.test(src));
    check(name + ' — 외부 URL 0', !/https?:\/\//.test(src));
  }
  check('player_stats_speed.js — localStorage 0 (순수 로직)', !/localStorage/.test(stripComments(PSS_SRC)));
  check('enemy_ai_balance.js — localStorage 0 (순수 로직)', !/localStorage/.test(stripComments(AI_SRC)));
  check('save_and_respawn.js — localStorage 접근은 try/catch 래퍼 안에서만', /globalThis\.localStorage/.test(stripComments(SR_SRC)) && !/localStorage\s*\.\s*(getItem|setItem)\s*\(/.test(stripComments(SR_SRC)));
  check('모듈 ID 3종 서로 다름', new Set([PSS.MODULE_ID, SR.MODULE_ID, AI.MODULE_ID]).size === 3 && PSS.MODULE_ID === 'act1_player_stats_speed' && SR.MODULE_ID === 'act1_save_and_respawn' && AI.MODULE_ID === 'act1_enemy_ai_balance');

  check('100% 한글 표시 — 스탯 4종·이동/공격 속도·이어하기·오두막·모닥불·몬스터 7종 이름', ['힘', '민첩', '지능', '체력'].every((s) => PSS_SRC.includes(s)) && PSS_SRC.includes('이동 속도') && PSS_SRC.includes('공격 속도') && SR_SRC.includes('이어하기') && SR_SRC.includes('아버지의 오두막') && SR_SRC.includes('모닥불') && ['들쥐', '잿빛 슬라임', '어린 늑대', '떠돌이 고블린', '정찰대장', '던전 정예', '던전 보스'].every((s) => AI_SRC.includes(s)));

  // 새 모듈 3종 + QA 파일 실존(비어있지 않음)
  check('신규 파일 4종 실존 — 모듈 3종 + QA', ['src/act1/player_stats_speed.js', 'src/act1/save_and_respawn.js', 'src/act1/enemy_ai_balance.js', 'qa/test_act1_core_balance.mjs'].every((f) => exists(f) && statSync(resolve(ROOT, f)).size > 2000));

  // 2026-12-26 통합 배선 완료 — PR #843·#844 6모듈이 act1_wired_bridge.js(ES 모듈)로 act1.html 본편에 실배선됐다.
  //  · 배선 지점: act1.html(<script type=module src=act1_wired_bridge.js>) → act1_wired_bridge.js(6모듈 import) → act1_combat.js(window.Act1Wired 사용)
  //  · 여전히 동결(무수정): 설정·월드·오프닝·통합 E2E — 배선은 브리지 계층에서만.
  const bridgePath = resolve(ROOT, 'src/act1/act1_wired_bridge.js');
  const bridgeSrc = exists(bridgePath) ? read(bridgePath) : '';
  const wiredRe = /player_stats_speed|save_and_respawn|enemy_ai_balance|landscape_fullscreen|rank_ceremony|mount_system/;
  const htmlSrc = exists(resolve(ROOT, 'act1.html')) ? read(resolve(ROOT, 'act1.html')) : '';
  const combatSrc = exists(resolve(ROOT, 'src/act1/act1_combat.js')) ? read(resolve(ROOT, 'src/act1/act1_combat.js')) : '';
  check('배선 완료 — act1_wired_bridge 6모듈 import · act1.html 브리지 로드 · act1_combat.js 실사용', exists(bridgePath) && wiredRe.test(bridgeSrc) && /act1_wired_bridge\.js/.test(htmlSrc) && /Act1Wired|wired\(\)/.test(combatSrc));

  const UNTOUCHED = ['src/act1/act1_config.js', 'src/act1/act1_world.js', 'index.html', 'src/v2/opening.js', 'qa/live_v2_opening_flow.py', 'qa/test_unified_entry_flow.py'];
  const untouchedSrc = UNTOUCHED.filter((f) => exists(resolve(ROOT, f))).map((f) => read(resolve(ROOT, f))).join('\n');
  check('동결 6파일 — 설정·월드·오프닝·통합 E2E 에는 모듈 참조 0', !/player_stats_speed|save_and_respawn|enemy_ai_balance|act1_wired_bridge/.test(untouchedSrc));

  // git 기준 — origin/main 대비 동결 6파일 변경 0줄 (act1.html·act1_combat.js 만 배선 수정 허용 · git 저장소일 때만)
  const probe = spawnSync('git', ['-C', REPO, 'rev-parse', '--is-inside-work-tree'], { encoding: 'utf8' });
  if (probe.status === 0 && String(probe.stdout).trim() === 'true') {
    // PR runners have a detached merge checkout. Compare against the exact
    // base from the event and fail if it wasn't fetched, instead of skipping.
    const pull = process.env.GITHUB_EVENT_NAME === 'pull_request' && process.env.GITHUB_EVENT_PATH
      ? JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')).pull_request : null;
    const base = pull?.base.ref === 'main' ? pull.base.sha : 'origin/main';
    const hasOrigin = spawnSync('git', ['-C', REPO, 'rev-parse', '--verify', base], { encoding: 'utf8' }).status === 0;
    if (hasOrigin || base !== 'origin/main') {
      const diff = spawnSync('git', ['-C', REPO, 'diff', '--name-only', base, '--', ...UNTOUCHED.map((f) => 'medieval-guild/' + f)], { encoding: 'utf8' });
      const changed = String(diff.stdout || '').split('\n').map((s) => s.trim()).filter(Boolean);
      check('git diff ' + base + ' — 동결 6파일 0줄 수정', diff.status === 0 && changed.length === 0, changed);
    } else {
      console.log('(참고: origin/main 참조 없음 — git 동결 파일 대조 생략)');
    }
  } else {
    console.log('(참고: git 저장소 아님 — git 동결 파일 대조 생략)');
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   결과 요약
   ═══════════════════════════════════════════════════════════════════════════ */
console.log('\n════════════════════════════════════════');
console.log('PASS ' + pass + ' / FAIL ' + fail + ' (total ' + (pass + fail) + ')');
console.log('════════════════════════════════════════');
if (fail > 0) {
  console.log('\n실패 목록:');
  for (const f of failures) console.log(' - ' + f);
  process.exit(1);
}
