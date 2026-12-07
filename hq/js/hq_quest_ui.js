/* ChoKo QUANT 가상사옥 — hq_quest_ui
   hq/index.html 단일 파일(연계모듈 분리·경량화 2026-12-01)에서 기능별로 분리한 모듈.
   퀘스트 모듈 · QA 노출 · 3메뉴/관리자 창 · 뒤로가기 · 이름 배너
   · 이 파일은 '선언'만 담는다(FunctionDeclaration·VariableDeclaration·ClassDeclaration).
   · 원본에서 이 구간에 있던 실행문은 파일 끝 __HQ_BOOT 큐로 옮겼고, hq_boot.js 가 마지막에
     모든 모듈의 선언이 준비된 뒤 원래 순서대로 실행한다(원본 IIFE 와 같은 실행 시점). */
'use strict';

  /* ── 🎯 퀘스트 모듈 ─────────────────────────────────────────────── */
/* ══════════════════════════════════════════════════════════════════════════
   🎯 오늘의 퀘스트 — 2026-11-30 (hq/index.html 라이브 반영)
     · 🧩 데일리 차트 퀴즈(실제 OHLC 10문제 · 블라인드)   · ✅ 일일 퀘스트 3종 + 올클리어
     · 🔥 연속 출석 스트릭(7일 순환)                      · 🎖️ 직급 승진 성과급(1회)
     · 🌙 오늘 밤 장 예측 챌린지(랜덤 3종목 1위 픽 · QQQ 업/다운)
   · work/_hqrev/hq_quest_preview.html 사본에서 검증 후 라이브에 주입했다.
   · 돈은 모두 SHOP.earn(현금성 수입)으로 넣는다 → 직급 승진은 오직 운용손익(prize)으로만.
   ══════════════════════════════════════════════════════════════════════════ */
  var QST_CHARTS;

/* 보상표 — PLAN(회장님 1차 지시 원안) / TUNED(밸런스 검증 후 추천안) */
  var QST_PLAN;
  var QST_TUNED;
  var QV;                       /* 기본 = 추천안 (검증 결과는 보고서 참조) */
  var QST_TIERS;
  var QST_TRIAL;                        /* 오늘 밤 3종목 대결 */
  var QST_STAKES;
  var QST_TOP_MUL;          /* 1위 2.0배 · 2위 1.2배 · 3위 꽝 */
  var QST_QQQ_MUL;

  var QST_UI;

function qstHash(str) {
  var h = 2166136261, s = String(str || '');
  for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
  return h >>> 0;
}
function qstRand(key) { return (qstHash(key) % 10000) / 10000; }
function qstToday() { return quizToday(); }
function qstAttendanceDay(now) {
  return new Date((now == null ? Date.now() : now) + 9 * 3600000).toISOString().slice(0, 10);
}
function qstYday(day) {
  var d = new Date(String(day) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function qstDeviceAttendance() {
  var w = window.ckqDeviceWallet;
  return w && w.hasAttendance() ? w : null;
}
function qstAttendAmount(v) { return qstDeviceAttendance() ? Number(v).toLocaleString('ko-KR') + ' G' : hqGold(v); }
function qstAttendRewards() { var w = qstDeviceAttendance(); return w ? w.attendanceRewards : QV.att; }
var qstAttendanceBusy;
function qstAttendanceStatus(q, day) {
  day = day || qstAttendanceDay();
  var w = qstDeviceAttendance();
  if (w) {
    var a = w.attendanceState(day);
    return a ? { day: day, done: a.done, streak: a.streak, next: a.streak % 7, best: a.best, balance: a.game_cents/100 }
      : { day: day, pending: true, done: false, streak: 0, next: 0, best: 0 };
  }
  var done = q.attDay === day;
  var streak = (done || q.attDay === qstYday(day)) ? Math.max(0, Math.floor(qstNum(q.streak))) : 0;
  return { day: day, done: done, streak: streak, next: streak % 7 };
}
function qstKstMin() {
  var d = new Date();
  return (d.getUTCHours() * 60 + d.getUTCMinutes() + 540) % 1440;   /* KST = UTC+9 */
}
function qstOpen() { return qstKstMin() < 23 * 60; }                 /* 마감 = 밤 11시(KST) */
function qstNum(v, d) { var n = Number(v); return isFinite(n) ? n : (d == null ? 0 : d); }
function qstPctOf(v) {
  if (v == null) return null;
  var n = Number(String(v).replace(/[%,\s+]/g, '').replace(/\u2212/g, '-'));
  return isFinite(n) ? n : null;
}
function qstSign(v) { var n = qstNum(v); return (n >= 0 ? '+' : '\u2212') + hqGold(Math.abs(n)); }
function qstTierIdx(t) {
  if (/회장|대표/.test(String(t || ''))) return 99;
  var i = QST_TIERS.indexOf(String(t || ''));
  return i < 0 ? 0 : i;
}
function qstSymName(t) {
  var S = window.CKQ_SCAN && window.CKQ_SCAN.tickers;
  var d = S && S[t];
  return (d && d.n) ? d.n : t;
}

/* ── 상태 ────────────────────────────────────────────────────────────── */
function qstState() {
  if (!SHOP.quest || typeof SHOP.quest !== 'object') SHOP.quest = {};
  var q = SHOP.quest, day = qstToday();
  if (q.day !== day) {                       /* 매일 리셋 — 일일 퀘스트 3종 + 올클리어 */
    q.day = day;
    q.tasks = { check: 0, meet: 0, quiz: 0 };
    q.clear = 0;
  }
  if (!q.tasks || typeof q.tasks !== 'object') q.tasks = { check: 0, meet: 0, quiz: 0 };
  if (typeof q.streak !== 'number') q.streak = 0;
  if (typeof q.best !== 'number') q.best = 0;
  if (!q.promo || typeof q.promo !== 'object') q.promo = {};
  if (!Array.isArray(q.hist)) q.hist = [];
  if (!q.pred || typeof q.pred !== 'object') q.pred = {};
  return q;
}
/* 보상 지급 — 현금(SHOP.earn)만. 직급 승진 기준(prize)은 건드리지 않는다. */
function qstPay(usd, xp) {
  var v = Math.round(qstNum(usd) * 100) / 100;
  if (v) SHOP.earn = Math.round((hqNum(SHOP.earn) + v) * 100) / 100;
  var before = myLvInfo().lv;
  if (xp) SHOP.myXpBonus = hqNum(SHOP.myXpBonus) + qstNum(xp);
  shopSave();
  var after = myLvInfo().lv;
  if (after > before) hqToast('⭐ 레벨업 — 내 캐릭터 Lv.' + after + ' (보너스 +' + Math.round(myLvInfo().bonus * 100) + '%)', 'ok');
  return v;
}
/* 🔀 기기 지갑 게스트의 퀘스트 보상 정합 — 2026-12-08 (표준안: 창업 게이트 13,000 G + 지갑 이원화 유지)
   · 기기 지갑이 연결된 신규 게스트는 출석·퀴즈·점검 보상이 서버 게임머니(game_cents)로만 들어가
     회의실 지갑(SHOP.earn)이 비어 창업 53일이 걸리던 문제가 있었다.
   · 서버가 applied:true(또는 출석 reward_cents>0)로 **확정한 보상만** 같은 G액을 회의실 지갑에도 넣는다.
     단위는 1:1 그대로(센트/100) — 출석 20~140 · 퀴즈 60/15 · 퀴즈 미션 35 · 차트 점검 30 G.
   · 지급 여부는 서버가 하루 1회로 판정하므로 이중 지급이 아니고, 로컬 초기화 뒤 재수령도 applied:false 로 막힌다.
   · 역할은 그대로 나눈다: 게임머니 = 서버 검증 상점(의상·가구) / 회의실 지갑 = 창업·직급·순위 재원.
     상점 가격·기존 게스트 잔액·배틀·예측은 건드리지 않는다. 직급 승진 기준(prize)도 불변. */
function qstPayVerified(cents, xp) {
  var g = Math.round(qstNum(cents)) / 100;
  if (g > 0) return qstPay(g, xp);
  return xp ? qstPay(0, xp) : 0;
}

/* ── 🔥 연속 출석 ─────────────────────────────────────────────────────── */
function qstAttend() {
  var wallet = qstDeviceAttendance();
  if (wallet) {
    if (qstAttendanceBusy) return 0;
    qstAttendanceBusy = true;
    var b = document.querySelector('[data-qst-att]');
    if (b) b.disabled = true;
    return wallet.claimAttendance().then(function(a) {
      qstPayVerified(a.reward_cents, 0);      /* 서버가 지급한 출석 보상을 회의실 지갑에도 같은 G로 */
      hqToast(a.reward_cents ? '연속 ' + a.streak + '일 출석 · ' + qstAttendAmount(a.reward_cents / 100) + ' 지급'
        : '오늘 출석은 이미 완료했습니다', a.reward_cents ? 'ok' : 'warn');
      return a.reward_cents / 100;
    }).catch(function() {
      hqToast('출석을 확인하지 못했어요. 다시 눌러 주세요.', 'warn');
      return 0;
    }).finally(function() {
      qstAttendanceBusy = false;
      paintQuest();
    });
  }
  var q = qstState(), att = qstAttendanceStatus(q);
  if (att.done) { hqToast('오늘 출석은 이미 완료했습니다 — 내일 또 만나요', 'warn'); return 0; }
  q.streak = att.streak + 1;
  q.attDay = att.day;
  q.best = Math.max(qstNum(q.best), q.streak);
  var pay = QV.att[(q.streak - 1) % 7];
  qstPay(pay, 0);
  hqToast('🔥 연속 ' + q.streak + '일 출석 — ' + hqGold(pay) + ' 입금 (최고 ' + q.best + '일)', 'ok');
  try { paintQuest(); } catch (e) {}
  try { paintShop(); } catch (e) {}
  return pay;
}

/* ── 🎖️ 직급 승진 성과급 ───────────────────────────────────────────────── */
function qstPromoSync(quiet) {
  var q = qstState(), idx = qstTierIdx(myRank()), got = [], r;
  Object.keys(QV.promo).forEach(function (t) {
    var need = QST_TIERS.indexOf(t);
    if (idx >= need && q.promo[t] == null) { q.promo[t] = 1; got.push(t); }
  });
  if (got.length) {
    shopSave();
    if (!quiet) hqToast('🎖️ 승진 달성 — ' + got[got.length - 1] + ' 성과급을 받을 수 있습니다', 'ok');
  }
  return got;
}
function qstPromoList() {
  var out = [];
  Object.keys(QV.promo).forEach(function (t) {
    if (QST_TIERS.indexOf(t) >= 0) out.push(t);
  });
  return out;
}
function qstPromoClaim(t) {
  var q = qstState();
  if (q.promo[t] !== 1) return 0;
  q.promo[t] = 2;
  var pay = QV.promo[t];
  qstPay(pay, 0);
  hqToast('🎖️ ' + t + ' 승진 성과급 ' + hqGold(pay) + ' 입금', 'ok');
  try { paintQuest(); } catch (e) {}
  return pay;
}

/* ── ✅ 일일 퀘스트 ────────────────────────────────────────────────────── */
function qstTask(key, st) {          /* st: 1 = 완료(미수령) · 2 = 수령완료 */
  var q = qstState(), cur = qstNum(q.tasks[key]);
  if (st === 1 && cur === 0) { q.tasks[key] = 1; shopSave(); }
  try { qstBadge(); } catch (e) {}
}
var qstMissionBonusBusy=false;
function qstTaskAmount(key,v){return qstDeviceAttendance()&&['quiz','check'].includes(key)?(key==='quiz'?'35 G':'30 G'):hqGold(v);}
async function qstClaimQuizGold(){
  var device=qstQuizDevice();
  if(!device||qstMissionBonusBusy||qstState().tasks.quiz!==1)return 0;
  qstMissionBonusBusy=true;paintQuest();
  try {
    var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-quiz',{
      method:'POST',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',
      headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({action:'mission_bonus',character_id:device.id,device_key:device.token})
    });
    var a=await r.json();
    if(qstQuizDevice()?.id!==device.id)return 0;
    if(a.status==='quiz_required'){hqToast('먼저 오늘의 차트 퀴즈를 풀어 주세요.','warn');return 0;}
    if(!r.ok||a.status!=='mission_bonus'||a.character_id!==device.id||a.day!==qstAttendanceDay()||a.reward_cents!==3500||typeof a.applied!=='boolean'||!Number.isSafeInteger(a.game_cents)||a.game_cents<0)throw Error('mission');
    qstState().tasks.quiz=2;
    qstPayVerified(a.applied?a.reward_cents:0,a.applied?40:0);
    window.ckqDeviceWallet.showGameBalance(a.game_cents);
    hqToast(a.applied?'차트 퀴즈 미션 완료 · 35 G · +40 XP':'오늘의 차트 퀴즈 미션 보상은 이미 수령했습니다.','ok');
    return a.applied?35:0;
  }catch(_){hqToast('보상을 확인하지 못했습니다. 다시 눌러도 G가 중복 지급되지 않습니다.','warn');return 0;}
  finally{qstMissionBonusBusy=false;paintQuest();}
}
var qstChartCheckBusy=false;
async function qstChartCheckGold(claim){
  var device=qstQuizDevice();
  if(!device||qstChartCheckBusy)return 0;
  if(!claim&&!Object.keys(window.CKQ_SCAN?.tickers||{}).length){
    hqToast('차트 목록을 불러오지 못했습니다. 목록이 보이면 다시 점검해 주세요.','warn');return 0;
  }
  qstChartCheckBusy=true;paintQuest();
  try{
    var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-quiz',{
      method:'POST',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',
      headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
      body:JSON.stringify({action:claim?'chart_check_claim':'chart_check_mark',character_id:device.id,device_key:device.token})
    });
    var a=await r.json();
    if(qstQuizDevice()?.id!==device.id)return 0;
    if(a.status==='check_required'){qstState().tasks.check=0;shopSave();hqToast('오늘 차트 목록을 먼저 열어 주세요.','warn');return 0;}
    if(!r.ok||a.status!=='chart_check'||a.character_id!==device.id||a.day!==qstAttendanceDay()||a.reward_cents!==3000||typeof a.applied!=='boolean'||typeof a.claimed!=='boolean'||!Number.isSafeInteger(a.game_cents)||a.game_cents<0||(claim&&!a.claimed))throw Error('chart');
    if(a.claimed){
      qstState().tasks.check=2;
      qstPayVerified(a.applied?a.reward_cents:0,a.applied?30:0);
      if(claim)window.ckqDeviceWallet.showGameBalance(a.game_cents);
      if(claim)hqToast(a.applied?'차트 점검 완료 · 30 G · +30 XP':'오늘의 차트 점검 보상은 이미 받았습니다.','ok');
    }else qstTask('check',1);
    return a.applied?30:0;
  }catch(_){hqToast('서버 확인이 안 됐습니다. 다시 눌러도 G는 한 번만 지급됩니다.','warn');return 0;}
  finally{qstChartCheckBusy=false;paintQuest();}
}
function qstClaim(key) {
  if(key==='check'&&qstDeviceAttendance())return qstChartCheckGold(true);
  if(key==='quiz'&&qstDeviceAttendance())return qstClaimQuizGold();
  var q = qstState();
  if (q.tasks[key] !== 1) return 0;
  q.tasks[key] = 2;
  var p = QV.task[key] || [0, 0];
  qstPay(p[0], p[1]);
  hqToast('✅ 퀘스트 완료 — ' + hqGold(p[0]) + ' · +' + p[1] + ' XP', 'ok');
  try { paintQuest(); } catch (e) {}
  return p[0];
}
function qstClearClaim() {
  var q = qstState();
  if (q.clear || q.tasks.check !== 2 || q.tasks.meet !== 2 || q.tasks.quiz !== 2) return 0;
  q.clear = 1;
  qstPay(QV.clear[0], QV.clear[1]);
  hqToast('🎉 올클리어! ' + hqGold(QV.clear[0]) + ' · +' + QV.clear[1] + ' XP', 'ok');
  try { paintQuest(); } catch (e) {}
  return QV.clear[0];
}

/* ── 🧩 데일리 차트 퀴즈 ───────────────────────────────────────────────── */
var qstServerQuiz, qstServerQuizBusy, qstServerQuizError, qstServerQuizTry;
function qstQuizDevice() {
  try {
    if (!qstDeviceAttendance()) return null;
    var id = localStorage.getItem('ckq.game.device-character.v1');
    var token = localStorage.getItem('ckq.game.device-wallet.v1');
    return id && /^[a-f0-9]{64}$/.test(token || '') ? {id:id, token:token} : null;
  } catch (_) {return null;}
}
function qstQuizAmount(v) {return qstDeviceAttendance() ? Number(v).toLocaleString('ko-KR') + ' G' : hqGold(v);}
async function qstServerQuizRequest(device, choice) {
  var action=choice==null?'load':'submit';
  var body={action:action,character_id:device.id,device_key:device.token};
  if(choice!=null){body.day=qstServerQuiz.day;body.quiz_id=qstServerQuiz.quiz_id;body.answer=choice;}
  var r=await fetch('https://ysetufmhcimqtpwvewmw.supabase.co/functions/v1/ckq-device-quiz',{
    method:'POST',signal:AbortSignal.timeout(8500),credentials:'omit',cache:'no-store',
    headers:{apikey:SB_KEY,Authorization:'Bearer '+SB_KEY,'Content-Type':'application/json'},
    body:JSON.stringify(body)
  });
  var a=await r.json();
  if(!r.ok||a.status!=='quiz'||a.character_id!==device.id||qstQuizDevice()?.id!==device.id||
      !/^\d{4}-\d{2}-\d{2}$/.test(a.day)||typeof a.quiz_id!=='string'||
      !Number.isSafeInteger(a.game_cents)||a.game_cents<0||
      ![null,0,1,2].includes(a.answer)||![0,1500,6000].includes(a.reward_cents)||
      !a.chart||!['o','h','l','c'].every(function(k){return Array.isArray(a.chart[k])&&a.chart[k].length===45&&a.chart[k].every(Number.isFinite);})) throw Error(a.status);
  qstServerQuiz=a;
  if(a.answer!=null){
    var q=qstState();
    var marker='ckq.game.quiz-xp.v1:'+device.id;
    if(localStorage.getItem(marker)!==a.day){
      localStorage.setItem(marker,a.day);
      try {qstPay(0,a.reward_cents===6000?60:20);} catch (_) {}
    }
    /* 서버가 확정한 퀴즈 보상만 회의실 지갑에도 같은 G로 — applied 는 서버의 하루 1회 지급 판정 */
    if(a.applied){ try {qstPayVerified(a.reward_cents,0);} catch (_) {} }
    // The preexisting optional quiz mission is separate from the quiz payout.
    if (q.tasks.quiz===0) qstTask('quiz',1);
    var balance=document.querySelector('[data-ckq-device-game-balance]');
    if(a.applied && window.ckqDeviceWallet?.showGameBalance) window.ckqDeviceWallet.showGameBalance(a.game_cents);
    else if(a.applied && balance)balance.textContent='게임머니 '+(a.game_cents/100).toLocaleString('ko-KR',{maximumFractionDigits:2})+' G';
  }
  return a;
}
function qstServerQuizLoad(force) {
  var device=qstQuizDevice();
  if(!device||qstServerQuizBusy)return;
  var localDay=qstAttendanceDay();
  if(!force&&qstServerQuizTry===localDay)return;
  qstServerQuiz=null;qstServerQuizError=false;
  qstServerQuizTry=localDay;
  qstServerQuizBusy=true;
  qstServerQuizRequest(device,null).catch(function(){qstServerQuizError=true;}).finally(function(){qstServerQuizBusy=false;paintQuest();});
}
function qstServerQuizAnswer(choice) {
  var device=qstQuizDevice();
  if(!device||qstServerQuizBusy||!qstServerQuiz||qstServerQuiz.answer!==null||![0,1,2].includes(choice))return;
  qstServerQuizBusy=true;
  document.querySelectorAll('[data-qst-quiz]').forEach(function(b){b.disabled=true;});
  return qstServerQuizRequest(device,choice).then(function(a){
    var ok=a.reward_cents===6000;
    if(a.applied)hqToast((ok?'정답! +':'참여 보상 +')+qstQuizAmount(a.reward_cents/100),ok?'ok':'warn');
  }).catch(function(e){
    if(e.message==='stale_or_invalid'){
      qstServerQuiz=null;
      qstServerQuizError=true;
      hqToast('출제일이 바뀌었습니다. 새 문제를 불러와 주세요.','warn');
    }else hqToast('퀴즈 결과를 확인하지 못했어요. 다시 눌러 주세요.','warn');
  }).finally(function(){qstServerQuizBusy=false;paintQuest();});
}

function qstQuizItem() {
  var n = QST_CHARTS.length;
  if (!n) return null;
  var d = quizDayNo(0);
  return QST_CHARTS[((d % n) + n) % n];
}
function qstMA(arr, k) {
  var out = [];
  for (var i = 0; i < arr.length; i++) {
    if (i < k - 1) { out.push(null); continue; }
    var s = 0;
    for (var j = 0; j < k; j++) s += arr[i - j];
    out.push(s / k);
  }
  return out;
}
/* 🧩 데일리 차트 퀴즈 — 실제 일봉 캔들 + 검색기와 같은 5·20·60·120·240일선
   · 값은 data.js 실제 종가(앞쪽 240거래일 포함)로 계산해 QST_CHARTS[i].ma 에 들어 있다
   · 색·굵기는 검색기(차트분석기)와 같다 — 가는 5·60·120 위에 굵은 20·240, 240이 가장 굵다 */
  var QST_MA;
function qstMASeries(c) {
  return QST_MA.map(function (d) {
    var v = c.ma ? c.ma[String(d.k)] : null;
    if (!v) v = qstMA(c.c, d.k);            /* 예비 — 창 안에서만 계산(240은 모자라면 null) */
    return { d: d, v: v };
  });
}
function qstChartSVG(c, reveal) {
  var W = 340, H = 196, L = 34, R = 8, T = 26, B = 20;
  var n = c.c.length;
  var hi = Math.max.apply(null, c.h), lo = Math.min.apply(null, c.l);
  var series = qstMASeries(c);
  /* y축 범위 — 캔들 + 이평선을 함께 담되, 캔들이 납작해지지 않게 최대 2.4배까지만 늘린다
     (그 밖의 이평선은 아래 clipPath 로 잘려 가장자리에 닿은 선으로만 보인다) */
  var ml = Infinity, mh = -Infinity;
  series.forEach(function (s) {
    (s.v || []).forEach(function (v) { if (v != null) { if (v < ml) ml = v; if (v > mh) mh = v; } });
  });
  var cr = (hi - lo) || Math.max(1, hi * 0.02);
  var ulo = Math.min(lo, ml), uhi = Math.max(hi, mh);
  if (uhi - ulo > cr * 2.4) {
    var mid = (hi + lo) / 2, half = cr * 1.2;
    uhi = mid + half; ulo = mid - half;
  }
  var pad = (uhi - ulo) * 0.045 || 1;
  hi = uhi + pad; lo = ulo - pad;
  function X(i) { return L + (W - L - R) * i / Math.max(1, n - 1); }
  function Y(v) { return T + (H - T - B) * (1 - (v - lo) / Math.max(1e-9, hi - lo)); }
  var step = (W - L - R) / Math.max(1, n - 1), bw = Math.max(1.6, step * 0.62);
  var s = '<svg class="qst-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="블라인드 미니 캔들 차트 · 5·20·60·120·240일 이동평균선">';
  s += '<defs><clipPath id="qstPlot"><rect x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></clipPath></defs>';
  s += '<rect x="0" y="0" width="' + W + '" height="' + H + '" rx="10" fill="#081422"/>';
  for (var g = 0; g <= 3; g++) {
    var gy = T + (H - T - B) * g / 3;
    s += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="rgba(146,190,255,.12)" stroke-width="1"/>';
  }
  /* ── 이평선 범례 (검색기와 같은 색) ── */
  var ly = 14;
  s += '<text x="' + L + '" y="' + (ly + 2.6).toFixed(1) + '" font-size="6.8" fill="#7E93AB">이동평균</text>';
  var lx = L + 33;
  series.forEach(function (o, k) {
    var d = o.d;
    s += '<line x1="' + lx.toFixed(1) + '" y1="' + ly + '" x2="' + (lx + 11).toFixed(1) + '" y2="' + ly + '" stroke="' + d.color
      + '" stroke-width="' + Math.min(3, d.w).toFixed(1) + '" stroke-linecap="round" opacity="' + d.a + '"/>';
    s += '<text x="' + (lx + 14).toFixed(1) + '" y="' + (ly + 2.6).toFixed(1) + '" font-size="7.4" font-weight="700" fill="' + d.color + '">' + d.label + '</text>';
    lx += 14 + d.label.length * 4.7 + (k === series.length - 1 ? 0 : 8);
  });
  if (reveal) {
    s += '<line x1="' + L + '" y1="' + Y(c.res).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(c.res).toFixed(1) + '" stroke="rgba(255,140,120,.75)" stroke-width="1" stroke-dasharray="4 3"/>';
    s += '<line x1="' + L + '" y1="' + Y(c.sup).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(c.sup).toFixed(1) + '" stroke="rgba(120,220,180,.7)" stroke-width="1" stroke-dasharray="4 3"/>';
    s += '<text x="' + (W - R - 2) + '" y="' + (Y(c.res) - 3).toFixed(1) + '" text-anchor="end" font-size="7.4" fill="#FFB4A4">저항 ' + hqGold(c.res) + '</text>';
    s += '<text x="' + (W - R - 2) + '" y="' + (Y(c.sup) + 8).toFixed(1) + '" text-anchor="end" font-size="7.4" fill="#8FE8C0">지지 ' + hqGold(c.sup) + '</text>';
  }
  s += '<g clip-path="url(#qstPlot)">';
  for (var i = 0; i < n; i++) {
    var up = c.c[i] >= c.o[i], col = up ? '#5BE0A8' : '#FF8E7A';
    var x = X(i);
    s += '<line x1="' + x.toFixed(1) + '" y1="' + Y(c.h[i]).toFixed(1) + '" x2="' + x.toFixed(1) + '" y2="' + Y(c.l[i]).toFixed(1) + '" stroke="' + col + '" stroke-width="1"/>';
    var y1 = Math.min(Y(c.o[i]), Y(c.c[i])), y2 = Math.max(Y(c.o[i]), Y(c.c[i]));
    s += '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, y2 - y1).toFixed(1) + '" fill="' + col + '" rx=".6"/>';
  }
  /* 이평선 — 가는 선(5·60·120)을 먼저 깔고 굵은 20·240을 위에 (검색기와 같은 순서) */
  function poly(o, op) {
    var pts = [];
    for (var i = 0; i < n; i++) {
      var v = o.v[i];
      if (v != null) pts.push(X(i).toFixed(1) + ',' + Y(v).toFixed(1));
    }
    if (pts.length < 2) return '';
    return '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + o.d.color + '" stroke-width="' + o.d.w
      + '" stroke-linecap="round" stroke-linejoin="round" opacity="' + (op == null ? o.d.a : op) + '"/>';
  }
  s += poly(series[0]) + poly(series[2]) + poly(series[3]);
  s += poly(series[4]) + poly(series[1]);
  s += '</g>';
  s += '<text x="' + L + '" y="' + (H - 5) + '" font-size="7.2" fill="#7E93AB">실제 일봉 ' + n + '봉</text>';
  s += '<text x="' + (W - R) + '" y="' + (H - 5) + '" text-anchor="end" font-size="7.2" fill="' + (reveal ? '#A9C0D8' : '#F6CD7A') + '">' + (reveal ? esc(c.d) : '🔒 날짜 가림') + '</text>';
  s += '<text x="' + (L - 4) + '" y="' + (Y(hi) + 8).toFixed(1) + '" text-anchor="end" font-size="7" fill="#7E93AB">' + Math.round(hi) + '</text>';
  s += '<text x="' + (L - 4) + '" y="' + (Y(lo) - 1).toFixed(1) + '" text-anchor="end" font-size="7" fill="#7E93AB">' + Math.round(lo) + '</text>';
  s += '</svg>';
  return s;
}
  var QST_ANS;
function qstQuizWhy(c) {
  var nm = qstSymName(c.t);
  var line = nm + '(' + c.t + ') · 기준일 ' + c.d + ' · 다음 10거래일 실제 결과: ';
  if (c.a === 0) {
    var p = (c.hit / c.res - 1) * 100;
    return '정답 ① 상승 돌파 — ' + line + c.k + '거래일째 고가 ' + hqGold(c.hit) + '로 20봉 저항선 '
      + hqGold(c.res) + '를 넘었습니다(저항 대비 +' + p.toFixed(1) + '%, 10거래일 종가 ' + (c.pct >= 0 ? '+' : '') + c.pct + '%). '
      + '저항 돌파는 거래량 동반이 핵심 — 거래량이 줄면 되돌림이 잦습니다.';
  }
  if (c.a === 1) {
    var q = (c.hit / c.sup - 1) * 100;
    return '정답 ② 하락 이탈 — ' + line + c.k + '거래일째 저가 ' + hqGold(c.hit) + '로 20봉 지지선 '
      + hqGold(c.sup) + '를 깼습니다(지지 대비 ' + q.toFixed(1) + '%, 10거래일 종가 ' + (c.pct >= 0 ? '+' : '') + c.pct + '%). '
      + '지지 이탈 뒤에는 손절이 먼저 — 버티기보다 원금 방어가 우선입니다.';
  }
  return '정답 ③ 박스권 횡보 — ' + line + '저항 ' + hqGold(c.res) + ' ~ 지지 ' + hqGold(c.sup) + ' 사이에서만 움직였습니다'
    + '(10거래일 종가 ' + (c.pct >= 0 ? '+' : '') + c.pct + '%). 박스 안에서는 관망이 정답 — 상·하단을 깰 때만 움직입니다.';
}
function qstQuizAnswer(i) {
  if (qstDeviceAttendance()) return qstServerQuizAnswer(i);
  var q = qstState(), day = qstToday();
  if (q.quizDay === day) return;
  var c = qstQuizItem(); if (!c) return;
  q.quizDay = day; q.quizAns = i;
  var ok = (i === c.a);
  var p = ok ? QV.quizWin : QV.quizLose;
  qstPay(p[0], p[1]);
  qstTask('quiz', 1);
  hqToast(ok ? '🧩 정답! +' + hqGold(p[0]) + ' · +' + p[1] + ' XP' : '🧩 오답 — 참여 보상 +' + hqGold(p[0]) + ' · +' + p[1] + ' XP', ok ? 'ok' : 'warn');
  try { paintQuest(); } catch (e) {}
}

/* ── 🌙 오늘 밤 장 예측 챌린지 ─────────────────────────────────────────── */
function qstPool() {
  var S = window.CKQ_SCAN, out = [];
  if (S && S.tickers) Object.keys(S.tickers).forEach(function (k) { out.push(k); });
  if (!out.length) out = ['QQQ', 'NVDA', 'MSFT', 'GOOGL', 'NKE'];
  return out.sort();
}
/* 날짜 시드 3종목 — 오늘은 같은 3파전, 내일은 다른 3파전 */
function qstNightTriple(dayKey) {
  var pool = qstPool(), seed = qstHash('night|' + String(dayKey || qstToday())), out = [];
  var a = pool.slice();
  for (var i = a.length - 1; i > 0; i--) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    var j = Math.abs(seed) % (i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
  }
  for (var k = 0; k < QST_TRIAL && k < a.length; k++) out.push(a[k]);
  return out;
}
function qstMarketAsOf() {
  var M = window.CKQ_MARKET || window.CKQ_WALL || {};
  return String(M.asOf || '');
}
function qstLivePct(t) {
  var M = window.CKQ_MARKET || window.CKQ_WALL || {};
  var d = M.tickers && M.tickers[t];
  if (d && d.c != null) { var v = qstPctOf(d.c); if (v != null) return v; }
  var S = window.CKQ_SCAN && window.CKQ_SCAN.tickers && window.CKQ_SCAN.tickers[t];
  if (S && S.c != null) { var v2 = qstPctOf(S.c); if (v2 != null) return v2; }
  if (String(t).toUpperCase() === 'QQQ' && M.qqq && M.qqq.chg != null) return qstNum(M.qqq.chg) * 100;
  return null;
}
/* 아침 자동 정산 — 데이터 asOf 가 예측 날짜 이상으로 갱신되면 실제 등락률로 정산 */
function qstSettlePred(force) {
  var q = qstState(), p = q.pred;
  if (!p || !p.day || p.settled) return null;
  var asOf = qstMarketAsOf();
  if (!force && (!asOf || asOf < p.day)) return null;
  var out = { day: p.day, items: [] };
  /* ① 3종목 상승 1위 픽 */
  if (p.top && p.top.pick) {
    var tri = p.top.tri && p.top.tri.length ? p.top.tri : qstNightTriple(p.day);
    var rows = tri.map(function (t) { return { t: t, pct: qstLivePct(t) }; })
      .filter(function (r) { return r.pct != null; })
      .sort(function (a, b) { return b.pct - a.pct; });
    if (rows.length === tri.length) {
      var rank = -1;
      rows.forEach(function (r, i) { if (r.t === p.top.pick) rank = i; });
      var mul = rank >= 0 ? QST_TOP_MUL[rank] : 0;
      var pay = Math.round(qstNum(p.top.stake) * mul * 100) / 100;
      if (pay > 0) { SHOP.earn = Math.round((hqNum(SHOP.earn) + pay) * 100) / 100; }
      out.items.push({ k: 'top', pick: p.top.pick, stake: p.top.stake, rank: rank + 1, mul: mul, pay: pay, rows: rows });
    }
  }
  /* ② QQQ 업/다운 */
  if (p.qqq && p.qqq.dir) {
    var qp = qstLivePct('QQQ');
    if (qp != null) {
      var dir = qp >= 0.5 ? 'up' : (qp <= -0.5 ? 'down' : 'flat');
      var win = (dir === p.qqq.dir);
      var pay2 = win ? Math.round(qstNum(p.qqq.stake) * QST_QQQ_MUL * 100) / 100 : 0;
      if (pay2) SHOP.earn = Math.round((hqNum(SHOP.earn) + pay2) * 100) / 100;
      out.items.push({ k: 'qqq', dir: p.qqq.dir, stake: p.qqq.stake, actual: dir, pct: qp, mul: win ? QST_QQQ_MUL : 0, pay: pay2 });
    }
  }
  p.settled = 1;
  p.result = out;
  p.asOf = asOf;
  q.hist.unshift({ day: p.day, at: Date.now(), result: out.items });
  if (q.hist.length > 12) q.hist.length = 12;
  shopSave();
  var msg = out.items.map(function (x) {
    if (x.k === 'top') return '🏆 1위 픽 ' + x.pick + ' → ' + (x.rank ? x.rank + '위' : '결과없음') + (x.pay ? ' · +' + hqGold(x.pay) : ' · 꽝');
    return '📈 QQQ ' + (x.actual === 'up' ? '상승' : x.actual === 'down' ? '하락' : '보합') + ' ' + (x.pct >= 0 ? '+' : '') + x.pct.toFixed(2) + '%' + (x.pay ? ' · +' + hqGold(x.pay) : ' · 꽝');
  }).join(' / ');
  if (msg) hqToast('🌙 어젯밤 예측 정산 — ' + msg, 'ok');
  try { paintQuest(); } catch (e) {}
  return out;
}
function qstCanPredict() {
  var q = qstState();
  if (!qstOpen()) return '⏰ 오늘 밤 예측 마감 — 밤 11시(KST) 정규장 개장 전까지만 참여할 수 있습니다';
  var asOf = qstMarketAsOf();
  if (asOf && asOf >= qstToday()) return '🌙 오늘 밤 종가 데이터가 이미 나왔습니다 — 내일 밤에 참여해 주세요';
  if (q.pred && q.pred.day === qstToday() && (q.pred.top || q.pred.qqq)) return '';
  return '';
}
function qstPlaceTop() {
  var q = qstState(), day = qstToday();
  if (!qstOpen()) { hqToast('⏰ 마감됐습니다 — 밤 11시(KST) 이전에 참여해 주세요', 'warn'); return; }
  if (q.pred.day !== day) { q.pred = { day: day }; }
  if (q.pred.top) { hqToast('오늘 밤 1위 픽은 이미 제출했습니다', 'warn'); return; }
  if (!QST_UI.pick) { hqToast('상승할 종목 1개를 골라 주세요', 'warn'); return; }
  var stake = qstNum(QST_UI.stake) || 300;
  if (shopBalance() < stake) { hqToast('지갑 잔액이 부족합니다 — 참가비 ' + hqGold(stake), 'warn'); return; }
  SHOP.earn = Math.round((hqNum(SHOP.earn) - stake) * 100) / 100;    /* 참가비 차감 */
  q.pred.top = { pick: QST_UI.pick, stake: stake, tri: qstNightTriple(day) };
  shopSave();
  hqToast('🏆 3파전 참가 — ' + QST_UI.pick + ' 1위 픽 · 참가비 ' + hqGold(stake), 'ok');
  try { paintQuest(); } catch (e) {}
}
function qstPlaceQqq() {
  var q = qstState(), day = qstToday();
  if (!qstOpen()) { hqToast('⏰ 마감됐습니다 — 밤 11시(KST) 이전에 참여해 주세요', 'warn'); return; }
  if (q.pred.day !== day) { q.pred = { day: day }; }
  if (q.pred.qqq) { hqToast('오늘 밤 QQQ 예측은 이미 제출했습니다', 'warn'); return; }
  if (!QST_UI.dir) { hqToast('QQQ 방향을 골라 주세요', 'warn'); return; }
  var stake = qstNum(QST_UI.qstake) || 300;
  if (shopBalance() < stake) { hqToast('지갑 잔액이 부족합니다 — 참가비 ' + hqGold(stake), 'warn'); return; }
  SHOP.earn = Math.round((hqNum(SHOP.earn) - stake) * 100) / 100;
  q.pred.qqq = { dir: QST_UI.dir, stake: stake };
  shopSave();
  hqToast('📈 QQQ ' + (QST_UI.dir === 'up' ? '+0.5%↑ 상승' : QST_UI.dir === 'down' ? '-0.5%↓ 하락' : '보합') + ' 예측 · 참가비 ' + hqGold(stake), 'ok');
  try { paintQuest(); } catch (e) {}
}
/* 우리 팀 힌트 — CKQ_SCAN 추세/스윙 점수 + AI 팀원 이름 */
function qstHints(tri) {
  var S = (window.CKQ_SCAN && window.CKQ_SCAN.tickers) || {};
  var sc = function (t, k) { var d = S[t]; return d ? qstNum(d[k]) : 0; };
  var byT = tri.slice().sort(function (a, b) { return sc(b, 'ts') - sc(a, 'ts'); });
  var byW = tri.slice().sort(function (a, b) { return sc(b, 'ws') - sc(a, 'ws'); });
  var crew = [];
  try { crew = crewPeople().filter(function (p) { return p && p.role; }); } catch (e) { crew = []; }
  var n1 = crew[0] ? personName(crew[0]) : '추세 애널리스트';
  var n2 = crew[1] ? personName(crew[1]) : '스윙 스카우터';
  var lowT = Math.min.apply(null, tri.map(function (t) { return sc(t, 'ts'); }));
  var out = [];
  out.push(n1 + ': ' + byT[0] + ' 단기 추세 점수 우위 (' + sc(byT[0], 'ts') + ' vs ' + lowT + ')');
  out.push(n2 + ': ' + byW[0] + ' 스윙 점수 ' + sc(byW[0], 'ws') + ' — ' + ((S[byW[0]] && S[byW[0]].wst) || '관망'));
  return out;
}

/* ── 📖 게임 설명서 ⑦단계 — 보상 숫자를 QV 에서 그대로 뽑아 쓴다 ───────── */
function qstManualHTML() {
  var a = qstAttendRewards();
  return '<p><a class="qst-btn gold" style="display:inline-flex;align-items:center;min-height:44px;text-decoration:none" href="blind-paper.html">블라인드 모의투자 바로가기</a></p>'
    + '<b>🧩 실전 차트 퀴즈</b> — 실제 미국주식 일봉(종목·날짜를 가린 블라인드 차트)을 보고 '
    + '“다음 10거래일 방향”을 ① 상승 돌파 · ② 하락 이탈 · ③ 박스권 횡보 중에 고릅니다. '
    + '정답 <b>+' + qstQuizAmount(qstDeviceAttendance()?60:QV.quizWin[0]) + ' · +' + QV.quizWin[1] + ' XP</b>, 오답도 <b>+' + qstQuizAmount(qstDeviceAttendance()?15:QV.quizLose[0]) + ' · +' + QV.quizLose[1] + ' XP</b> (1일 1회).'
    + '<br><b>✅ 일일 미션 3종</b> — 🔍 차트·종목 1회 점검(+' + qstTaskAmount('check',QV.task.check[0]) + ') · 🏢 회의실 참여 1회(+' + hqGold(QV.task.meet[0]) + ') · 🧩 오늘의 차트 퀴즈(+' + qstTaskAmount('quiz',QV.task.quiz[0]) + '). '
    + '3종을 모두 수령하면 <b>🎉 올클리어 +' + hqGold(QV.clear[0]) + ' · +' + QV.clear[1] + ' XP</b> (매일 리셋).'
    + '<br><b>🔥 연속 출석</b> — 매일 첫 출석으로 1일 ' + qstAttendAmount(a[0]) + ' → 7일 ' + qstAttendAmount(a[6]) + ' (7일마다 한 바퀴). '
    + '<b>🎖️ 승진 성과급</b> — 선임 ' + hqGold(QV.promo['선임']) + ' · 책임 ' + hqGold(QV.promo['책임']) + ' · 수석 ' + hqGold(QV.promo['수석']) + ' · 팀장 ' + hqGold(QV.promo['팀장']) + ' (직급에 처음 오를 때 1회).'
    + '<br><b>🌙 오늘 밤 장 예측 챌린지</b> — 밤 11시(KST) 정규장 개장 전까지, 시총 상위에서 매일 새로 뽑히는 <b>3종목</b> 중 '
    + '상승 1위를 고르거나(1위 <b>2.0배</b> · 2위 <b>1.2배</b> · 3위 <b>꽝</b>) <b>QQQ 업/다운</b>(적중 <b>2.0배</b>)에 참가비 100 G / 300 G / 500 G 으로 참여합니다. '
    + '다음 날 시세 데이터가 갱신되면 <b>실제 등락률로 자동 정산</b>됩니다.'
    + (qstDeviceAttendance() ? '<br>※ 출석·차트 퀴즈 보상은 <b>게임머니 지갑</b>에만 들어갑니다. 실전투자금은 바뀌지 않습니다.'
      : '<br>※ 퀴즈·미션·출석·예측 당첨금은 <b>현금(지갑)에만</b> 들어가고, <b>직급 승진(총수익)에는 반영되지 않습니다</b>.');
}
function qstPaintManual() {
  var el = document.querySelector('[data-qst-manual]');
  if (el) el.innerHTML = qstManualHTML();
}

/* ── 배지 · 화면 ──────────────────────────────────────────────────────── */
function qstClaimable() {
  var q = qstState(), day = qstToday(), n = 0;
  if (!qstAttendanceStatus(q).done) n++;
  if (q.tasks.check === 1 || q.tasks.meet === 1 || q.tasks.quiz === 1) n++;
  if (!q.clear && q.tasks.check === 2 && q.tasks.meet === 2 && q.tasks.quiz === 2) n++;
  if (q.quizDay !== day) n++;
  var pr = Object.keys(q.promo).filter(function (t) { return q.promo[t] === 1; });
  n += pr.length;
  if (q.pred && q.pred.day && !q.pred.settled && qstMarketAsOf() >= q.pred.day) n++;
  return n;
}
function qstBadge() {
  var on = qstClaimable() > 0;
  Array.prototype.forEach.call(document.querySelectorAll('[data-room-open="quest"]'), function (b) {
    b.classList.toggle('qbadge', on);
  });
  var t = document.querySelector('[data-qst-banner]');
  if (t) t.classList.toggle('qbadge', on);
}
function qstChipHTML(att) {
  var done = att.done, st = att.streak;
  var completed = st ? ((st - 1) % 7) + 1 : 0;
  if (!done && att.next === 0) completed = 0;
  var out = '';
  for (var i = 0; i < 7; i++) {
    var lit = i < completed, next = i === att.next && !lit;
    out += '<span class="qst-chip' + (lit ? ' on' : '') + (next ? ' next' : '') + '"'
      + (lit ? ' aria-label="' + (i + 1) + '일 출석 완료"' : next ? ' aria-label="' + (i + 1) + '일 ' + (done ? '다음 보상' : '출석 가능') + '"' : '') + '>'
      + '<b>' + (i + 1) + '일</b><i>' + qstAttendAmount(qstAttendRewards()[i]) + '</i></span>';
  }
  return out;
}
function qstHeroHTML(q) {
  var att = qstAttendanceStatus(q), done = att.done, st = att.streak;
  var rewards = qstAttendRewards(), next = rewards[att.next];
  var server = qstDeviceAttendance();
  return '<div class="qst-hero">'
    + '<div class="qst-hero-top"><span class="qst-fire">🔥</span>'
    + '<div class="qst-hero-tx"><b>' + (att.pending ? '연속 출석' : '연속 출석 ' + st + '일') + '</b>'
    + '<i>최고 ' + qstNum(server ? att.best : q.best) + '일 · 7일마다 한 바퀴 (1일 ' + qstAttendAmount(rewards[0]) + ' → 7일 ' + qstAttendAmount(rewards[6]) + ')</i></div>'
    + '<span class="qst-wal">🪙 ' + (server ? (att.pending ? '게임머니 지갑' : qstAttendAmount(att.balance)) : hqGold(shopBalance())) + '</span></div>'
    + '<div class="qst-chips">' + qstChipHTML(att) + '</div>'
    + '<button class="qst-btn ' + (done ? 'done' : 'gold') + '" type="button" data-qst-att="1"' + (done || qstAttendanceBusy ? ' disabled' : '') + '>'
    + (done ? '✓ 오늘 출석 완료 · 내일 +' + qstAttendAmount(next) : att.pending ? '🔥 출석 체크' : '🔥 출석 체크 +' + qstAttendAmount(next)) + '</button>'
    + '</div>';
}
function qstTaskRow(key, em, nm, sub, q, extra, label) {
  var st = qstNum(q.tasks[key]);
  var p = QV.task[key] || [0, 0];
  var right = '';
  if (st === 2) right = '<button class="qst-claim done" type="button" disabled>✓ 수령</button>';
  else if (st === 1) right = '<button class="qst-claim" type="button" data-qst-claim="' + key + '"' + ((key==='quiz'&&qstMissionBonusBusy)||(key==='check'&&qstChartCheckBusy)?' disabled':'') + '>수령 +' + qstTaskAmount(key,p[0]) + '</button>';
  else right = '<button class="qst-go" type="button" ' + (extra || '') + '>' + (label || '진행') + '</button>';
  return '<div class="qst-task' + (st === 2 ? ' fin' : '') + '">'
    + '<span class="qst-em">' + em + '</span>'
    + '<div class="qst-tx"><b>' + nm + '</b><i>' + sub + '</i>'
    + '<em>+' + qstTaskAmount(key,p[0]) + ' · +' + p[1] + ' XP</em></div>' + right + '</div>';
}
function qstTasksHTML(q) {
  var h = '';
  h += qstTaskRow('check', '🔍', '차트·종목 1회 점검', '오늘의 추세·스윙 상위 종목을 확인합니다',
    q, 'data-qst="check"', '점검하기');
  if (QST_UI.scan) {
    var S = (window.CKQ_SCAN && window.CKQ_SCAN.tickers) || {};
    var arr = Object.keys(S).map(function (t) { return { t: t, n: S[t].n || t, p: S[t].p, c: S[t].c, ts: qstNum(S[t].ts), ws: qstNum(S[t].ws), tst: S[t].tst, wst: S[t].wst }; });
    var topT = arr.slice().sort(function (a, b) { return b.ts - a.ts; }).slice(0, 3);
    var topW = arr.slice().sort(function (a, b) { return b.ws - a.ws; }).slice(0, 3);
    var line = function (r, k, kt) {
      return '<li><b>' + r.t + '</b> ' + esc(r.n) + ' <span>' + hqGold(r.p) + '</span>'
        + '<i>' + kt + ' ' + r[k] + ' · ' + esc(k === 'ts' ? (r.tst || '') : (r.wst || '')) + '</i></li>';
    };
    h += '<div class="qst-scan"><b>📊 오늘의 점검 — ' + esc((window.CKQ_SCAN || {}).asOf || '') + ' 기준</b>'
      + '<div class="qst-scan-2"><div><span>추세 상위</span><ul>' + topT.map(function (r) { return line(r, 'ts', '추세'); }).join('') + '</ul></div>'
      + '<div><span>스윙 상위</span><ul>' + topW.map(function (r) { return line(r, 'ws', '스윙'); }).join('') + '</ul></div></div>'
      + '<i>점검을 마쳤습니다 — 보상을 수령하세요</i></div>';
  }
  h += qstTaskRow('meet', '🏢', '회의실 참여 1회', '본사 대회의실 또는 내 회의실에서 회의 1회',
    q, 'data-qst-go="meet"', '참여하기');
  h += qstTaskRow('quiz', '🧩', '오늘의 차트 퀴즈', '블라인드 차트의 다음 10거래일 방향 맞히기',
    q, 'data-qst-go="quiz"', '풀기');
  var all = (q.tasks.check === 2 && q.tasks.meet === 2 && q.tasks.quiz === 2);
  var clearSt = qstNum(q.clear);
  h += '<div class="qst-clear' + (clearSt ? ' fin' : '') + '">'
    + '<div><b>🎉 올클리어 보너스</b><i>3종을 모두 수령하면 한 번 더</i></div>'
    + (clearSt ? '<button class="qst-claim done" type="button" disabled>✓ 수령</button>'
      : '<button class="qst-claim' + (all ? '' : ' off') + '" type="button" data-qst-claim="clear"' + (all ? '' : ' disabled') + '>+'
        + hqGold(QV.clear[0]) + '</button>')
    + '</div>';
  /* 🎖️ 승진 성과급 */
  var idx = qstTierIdx(myRank());
  var rows = qstPromoList().map(function (t) {
    var need = QST_TIERS.indexOf(t);
    var stt = q.promo[t];
    var right;
    if (stt === 2) right = '<button class="qst-claim done" type="button" disabled>✓ 수령</button>';
    else if (stt === 1) right = '<button class="qst-claim" type="button" data-qst-promo="' + t + '">수령 +' + hqGold(QV.promo[t]) + '</button>';
    else right = '<span class="qst-lock">' + (idx >= need ? '' : '🔒 직급 ' + t + ' 달성 시') + '</span>';
    return '<div class="qst-task' + (stt === 2 ? ' fin' : '') + '"><span class="qst-em">🎖️</span>'
      + '<div class="qst-tx"><b>' + t + ' 승진 성과급</b><i>' + QST_TIERS[need - 1] + ' → ' + t + ' · 1회</i>'
      + '<em>+' + hqGold(QV.promo[t]) + '</em></div>' + right + '</div>';
  }).join('');
  h += '<div class="qst-sec">🎖️ 직급 승진 성과급 <span>현재 ' + esc(myRank()) + '</span></div>' + rows;
  return h;
}
function qstQuizHTML(q) {
  var server=qstDeviceAttendance(), device=qstQuizDevice();
  if (server && !device) return '<p class="qst-note">게임머니 지갑을 확인할 수 없습니다.</p>';
  if (server && qstServerQuiz?.character_id!==device.id) {
    return qstServerQuizError
      ? '<p class="qst-note">퀴즈를 불러오지 못했어요.</p><button class="qst-btn gold" type="button" data-qst-quiz-reload="1">다시 불러오기</button>'
      : '<p class="qst-note">오늘의 문제를 불러오는 중…</p>';
  }
  var c = server ? qstServerQuiz.chart : qstQuizItem();
  if (!c) return '<p class="qst-note">문제 데이터가 없습니다</p>';
  var answered = server ? qstServerQuiz.answer!==null : (q.quizDay === qstToday());
  var my = server ? qstServerQuiz.answer : qstNum(q.quizAns, -1);
  var blind = !answered;
  var h = '<div class="qst-qcard">';
  h += '<div class="qst-qh"><b>🧩 데일리 차트 퀴즈</b><span>' + (answered ? '오늘 완료' : '1일 1회 · 정답 +' + qstQuizAmount(qstDeviceAttendance()?60:QV.quizWin[0]) + ' · +' + QV.quizWin[1] + ' XP') + '</span></div>';
  h += qstChartSVG(c, answered);
  h += '<div class="qst-blind">' + (answered
    ? '<b>' + esc(qstSymName(c.t)) + ' (' + esc(c.t) + ')</b><span>' + esc(c.d) + ' 기준 · 45봉</span>'
    : '<b>종목 ??? · 날짜 ????-??-??</b><span>실제 미국주식 일봉 45개 · 캔들 + 5·20·60·120·240일선</span>') + '</div>';
  h += '<p class="qst-q">다음 10거래일 방향은?</p><div class="qst-opts">';
  QST_ANS.forEach(function (t, i) {
    var cls = 'qst-opt';
    if (answered && i === c.a) cls += ' ok';
    if (answered && i === my && i !== c.a) cls += ' no';
    if (answered) cls += ' off';
    h += '<button class="' + cls + '" type="button" data-qst-quiz="' + i + '"' + (answered ? ' disabled' : '') + '>' + t + '</button>';
  });
  h += '</div>';
  if (answered) {
    var ok = (my === c.a);
    h += '<div class="qst-res ' + (ok ? 'ok' : 'no') + '"><b>' + (ok ? '✅ 정답 +' + qstQuizAmount(qstDeviceAttendance()?60:QV.quizWin[0]) + ' · +' + QV.quizWin[1] + ' XP' : '❌ 아쉽습니다 +' + qstQuizAmount(qstDeviceAttendance()?15:QV.quizLose[0]) + ' · +' + QV.quizLose[1] + ' XP')
      + '</b><p>' + esc(qstQuizWhy(c)) + '</p></div>';
  }
  h += '</div>';
  return h;
}
function qstNightHTML(q) {
  var day = qstToday(), tri = qstNightTriple(day), p = q.pred || {};
  var mine = (p.day === day) ? p : {};
  var reopened = !qstOpen();
  var asOf = qstMarketAsOf();
  var settled = (mine.settled && mine.result) ? (mine.result.items || mine.result) : null;   /* p.result = {day, items} */
  var h = '<div class="qst-night">';
  h += '<div class="qst-nh"><b>🌙 오늘 밤 장 예측 챌린지</b><span>' + (reopened ? '⏰ 오늘 마감' : '마감 밤 11:00 KST · 정규장 개장 전') + '</span></div>';
  h += '<div class="qst-nsub">기준 종가 ' + esc(asOf || '—') + ' · 내일 아침 데이터가 갱신되면 실제 등락률로 자동 정산</div>';
  /* ① 3종목 1위 픽 */
  var rows = tri.map(function (t) {
    var pc = qstLivePct(t), sel = (QST_UI.pick === t);
    var picked = mine.top && mine.top.pick === t;
    return '<button class="qst-pick' + (sel ? ' on' : '') + (picked ? ' mine' : '') + '" type="button" data-qst-pick="' + t + '"'
      + (mine.top ? ' disabled' : '') + '><b>' + t + '</b><i>' + esc(qstSymName(t)) + '</i>'
      + '<em class="' + (pc >= 0 ? 'up' : 'dn') + '">' + (pc == null ? '—' : (pc >= 0 ? '+' : '') + pc.toFixed(2) + '%') + '</em></button>';
  }).join('');
  h += '<div class="qst-block"><div class="qst-bh"><b>🏆 상승 1위 픽</b><span>오늘의 3파전 · 1위 2.0배 · 2위 1.2배 · 3위 꽝</span></div>'
    + '<div class="qst-picks">' + rows + '</div>';
  if (!mine.top) {
    h += '<div class="qst-row"><span class="qst-lbl">참가비</span>' + QST_STAKES.map(function (v) {
      return '<button class="qst-chip-b' + (QST_UI.stake === v ? ' on' : '') + '" type="button" data-qst-stake="' + v + '">' + hqGold(v) + '</button>';
    }).join('') + '</div>'
      + '<button class="qst-btn gold" type="button" data-qst-top-go="1"' + (reopened ? ' disabled' : '') + '>'
      + (reopened ? '⏰ 마감 — 내일 밤에' : '🏆 ' + (QST_UI.pick || '종목 선택') + ' 1위 픽 참가 ' + hqGold(QST_UI.stake)) + '</button>';
  } else {
    h += '<div class="qst-mine">내 픽 <b>' + mine.top.pick + '</b> · 참가비 ' + hqGold(mine.top.stake)
      + (settled ? '' : ' · ⏳ 정산 대기') + '</div>';
  }
  h += '</div>';
  /* ② QQQ 업/다운 */
  var dirs = [['up', '▲ +0.5%↑ 상승'], ['flat', '▬ 보합'], ['down', '▼ -0.5%↓ 하락']];
  h += '<div class="qst-block"><div class="qst-bh"><b>📈 나스닥(QQQ) 업 / 다운</b><span>적중 2.0배</span></div>';
  if (!mine.qqq) {
    h += '<div class="qst-row qst-dirs">' + dirs.map(function (d) {
      return '<button class="qst-dir' + (QST_UI.dir === d[0] ? ' on' : '') + '" type="button" data-qst-dir="' + d[0] + '">' + d[1] + '</button>';
    }).join('') + '</div>'
      + '<div class="qst-row"><span class="qst-lbl">참가비</span>' + QST_STAKES.map(function (v) {
        return '<button class="qst-chip-b' + (QST_UI.qstake === v ? ' on' : '') + '" type="button" data-qst-qstake="' + v + '">' + hqGold(v) + '</button>';
      }).join('') + '</div>'
      + '<button class="qst-btn" type="button" data-qst-qqq-go="1"' + (reopened ? ' disabled' : '') + '>'
      + (reopened ? '⏰ 마감 — 내일 밤에' : '📈 예측 참가 ' + hqGold(QST_UI.qstake)) + '</button>';
  } else {
    h += '<div class="qst-mine">내 예측 <b>' + (mine.qqq.dir === 'up' ? '+0.5%↑ 상승' : mine.qqq.dir === 'down' ? '-0.5%↓ 하락' : '보합') + '</b> · 참가비 '
      + hqGold(mine.qqq.stake) + (settled ? '' : ' · ⏳ 정산 대기') + '</div>';
  }
  h += '</div>';
  /* 힌트 */
  h += '<div class="qst-hint"><b>🤖 우리 팀 힌트</b>' + qstHints(tri).map(function (x) { return '<i>' + esc(x) + '</i>'; }).join('') + '</div>';
  /* 정산 결과 */
  if (settled && settled.length) {
    h += '<div class="qst-settle"><b>🌅 어젯밤 정산 결과</b>' + settled.map(function (x) {
      if (x.k === 'top') {
        return '<div class="qst-srow"><span>🏆 ' + x.pick + ' → ' + (x.rank ? x.rank + '위' : '—') + '</span><b class="' + (x.pay ? 'up' : 'dn') + '">' + (x.pay ? '+' + hqGold(x.pay) : '꽝') + '</b></div>'
          + (x.rows ? '<div class="qst-srows">' + x.rows.map(function (r, i) { return (i + 1) + '. ' + r.t + ' ' + (r.pct >= 0 ? '+' : '') + r.pct.toFixed(2) + '%'; }).join(' · ') + '</div>' : '');
      }
      return '<div class="qst-srow"><span>📈 QQQ ' + (x.actual === 'up' ? '상승' : x.actual === 'down' ? '하락' : '보합') + ' ' + (x.pct >= 0 ? '+' : '') + x.pct.toFixed(2) + '%</span><b class="' + (x.pay ? 'up' : 'dn') + '">' + (x.pay ? '+' + hqGold(x.pay) : '꽝') + '</b></div>';
    }).join('') + '</div>';
  }
  if (q.hist && q.hist.length) {
    h += '<div class="qst-hist"><b>최근 결과</b>' + q.hist.slice(0, 3).map(function (x) {
      var sum = (x.result || []).reduce(function (a, b) { return a + qstNum(b.pay); }, 0);
      return '<span>' + x.day + ' · ' + (sum ? '+' + hqGold(sum) : '참가비 손실') + '</span>';
    }).join('') + '</div>';
  }
  h += '</div>';
  return h;
}
function qstTabsHTML() {
  var q = qstState();
  var dots = { quest: (q.tasks.check === 1 || q.tasks.meet === 1 || q.tasks.quiz === 1 || (!q.clear && q.tasks.check === 2 && q.tasks.meet === 2 && q.tasks.quiz === 2)),
    quiz: q.quizDay !== qstToday(),
    night: !!(q.pred && q.pred.day && !q.pred.settled && qstMarketAsOf() >= q.pred.day) };
  var t = function (k, nm) {
    return '<button class="qst-tab' + (QST_UI.tab === k ? ' on' : '') + '" type="button" role="tab" aria-selected="' + (QST_UI.tab === k)
      + '" data-qst-tab="' + k + '">' + nm + (dots[k] ? '<i class="qst-dot"></i>' : '') + '</button>';
  };
  return '<div class="qst-tabs" role="tablist" aria-label="퀘스트 구역 이동">' + t('quest', '🎯 퀘스트') + t('quiz', '🧩 차트 퀴즈') + t('night', '🌙 장 예측') + '</div>';
}
function paintQuest() {
  var host = document.getElementById('qstBody');
  if (!host) return;
  if (qstDeviceAttendance()) qstServerQuizLoad(false);
  var wallet = qstDeviceAttendance();
  if (wallet && !wallet.attendanceState(qstAttendanceDay())) {
    var status = wallet.attendanceStatus();
    if (status) status.then(function(a) { if (a && a.day === qstAttendanceDay()) paintQuest(); }).catch(function(){});
  }
  try { qstRoomReady(); } catch (e) {}
  try { qstPromoSync(true); } catch (e) {}
  try { qstSettlePred(); } catch (e) {}
  var q = qstState();
  var keep = host.scrollTop || 0;
  host.innerHTML = qstHeroHTML(q) + qstTabsHTML()
    + '<div class="qst-cols">'
    + '<div class="qst-col" data-k="quest" id="qstSecQuest">' + qstTasksHTML(q) + '</div>'
    + '<div class="qst-col" data-k="quiz" id="qstSecQuiz">' + qstQuizHTML(q) + '</div>'
    + '<div class="qst-col" data-k="night" id="qstSecNight">' + qstNightHTML(q) + '</div>'
    + '</div>';
  host.scrollTop = keep;
  qstBadge();
  var sub = document.getElementById('qstSub');
  if (sub) sub.textContent = '일일 퀘스트 3종 · 차트 퀴즈 · 연속 출석 ' + qstAttendanceStatus(q).streak + '일 · 장 예측';
}

/* ── 이벤트 ──────────────────────────────────────────────────────────── */


/* ── 🏢 회의실 참여 퀘스트 — ① 본사 대회의실에 한마디 ② 내 회의실 결론 카드 ── */

/* ── 🏢 회의실 참여 퀘스트 연동 (회의 1회 = 결론 카드 생성) ─────────────── */


/* ── 🧪 AI 시뮬레이션 — AI 참가자도 매일 출석·퀴즈·퀘스트·장예측을 한다 ── */
  var QST_SIM;
function qstSimReset() {
  QST_SIM = { days: 0, streak: 0, att: 0, quizPay: 0, quizWin: 0, taskPay: 0, clearPay: 0, promo: 0,
    betStake: 0, betPay: 0, topWin: 0, topTry: 0, qqqWin: 0, qqqTry: 0, xp: 0 };
}
  var QST_SIM_OFF;
function qstSimDay(d, rep) {
  if (QST_SIM_OFF) { if (rep) rep.quest = null; return; }
  if (!QST_SIM) qstSimReset();
  var q = qstState();
  QST_SIM.days++;
  /* ① 출석 스트릭 */
  QST_SIM.streak++;
  var att = QV.att[(QST_SIM.streak - 1) % 7];
  SHOP.earn = Math.round((hqNum(SHOP.earn) + att) * 100) / 100;
  QST_SIM.att += att;
  /* ② 차트 퀴즈 — AI 정답률 55% */
  var win = qstRand('quiz|' + d) < 0.55;
  var qp = win ? QV.quizWin : QV.quizLose;
  SHOP.earn = Math.round((hqNum(SHOP.earn) + qp[0]) * 100) / 100;
  SHOP.myXpBonus = hqNum(SHOP.myXpBonus) + qp[1];
  QST_SIM.quizPay += qp[0]; QST_SIM.xp += qp[1];
  if (win) QST_SIM.quizWin++;
  /* ③ 일일 퀘스트 3종 + 올클리어 */
  ['check', 'meet', 'quiz'].forEach(function (k) {
    SHOP.earn = Math.round((hqNum(SHOP.earn) + QV.task[k][0]) * 100) / 100;
    SHOP.myXpBonus = hqNum(SHOP.myXpBonus) + QV.task[k][1];
    QST_SIM.taskPay += QV.task[k][0]; QST_SIM.xp += QV.task[k][1];
  });
  SHOP.earn = Math.round((hqNum(SHOP.earn) + QV.clear[0]) * 100) / 100;
  SHOP.myXpBonus = hqNum(SHOP.myXpBonus) + QV.clear[1];
  QST_SIM.clearPay += QV.clear[0]; QST_SIM.xp += QV.clear[1];
  /* ④ 승진 성과급 — 운용손익(prize)이 직급선을 넘을 때 1회 */
  var idx = qstTierIdx(tierOf(shopPnl()));
  qstPromoList().forEach(function (t) {
    var need = QST_TIERS.indexOf(t);
    if (idx >= need && q.promo[t] == null) {
      q.promo[t] = 2;
      SHOP.earn = Math.round((hqNum(SHOP.earn) + QV.promo[t]) * 100) / 100;
      QST_SIM.promo += QV.promo[t];
    }
  });
  /* ⑤ 🌙 장 예측 — 3종목 1위 픽 + QQQ 업/다운 */
  try {
    var dayKey = 'sim-' + d;
    var tri = qstNightTriple(dayKey);
    var base = function (t) {
      var S = window.CKQ_SCAN && window.CKQ_SCAN.tickers && window.CKQ_SCAN.tickers[t];
      var p = S ? hqNum(String(S.p).replace(/,/g, '')) : 0;
      return p > 0 ? p : 100;
    };
    var pct = function (t) {
      var a = meetSimPrice(t, d, base(t)), b2 = meetSimPrice(t, d + 1, base(t));
      return (b2 / a - 1) * 100;
    };
    if (tri.length === 3) {
      var pcts = tri.map(function (t) { return { t: t, p: pct(t) }; }).sort(function (a, b) { return b.p - a.p; });
      var S2 = (window.CKQ_SCAN && window.CKQ_SCAN.tickers) || {};
      var best = tri.slice().sort(function (a, b) { return qstNum((S2[b] || {}).ts) - qstNum((S2[a] || {}).ts); })[0];
      /* AI 픽 = 추세 1위(70%) · 나머지 중 하나(30%) */
      var pick = best;
      if (qstRand('pick|' + d) > 0.7) { var rest = tri.filter(function (t) { return t !== best; }); pick = rest[qstRand('pk2|' + d) < 0.5 ? 0 : 1]; }
      var rank = pcts.findIndex(function (r) { return r.t === pick; });
      var stake = shopBalance() > 2000 ? 300 : 100;
      var mul = QST_TOP_MUL[rank];
      var pay = Math.round(stake * mul * 100) / 100;
      SHOP.earn = Math.round((hqNum(SHOP.earn) - stake + pay) * 100) / 100;
      QST_SIM.betStake += stake; QST_SIM.betPay += pay; QST_SIM.topTry++;
      if (rank === 0) QST_SIM.topWin++;
      /* QQQ 업/다운 — AI 적중률 55% */
      var qq = pct('QQQ');
      var actual = qq >= 0.5 ? 'up' : (qq <= -0.5 ? 'down' : 'flat');
      var guess = qstRand('qq|' + d) < 0.55 ? actual : (actual === 'up' ? 'down' : actual === 'down' ? 'up' : (qstRand('qf|' + d) < 0.5 ? 'up' : 'down'));
      var st2 = shopBalance() > 2000 ? 300 : 100;
      var ok2 = (guess === actual);
      var pay2 = ok2 ? Math.round(st2 * QST_QQQ_MUL * 100) / 100 : 0;
      SHOP.earn = Math.round((hqNum(SHOP.earn) - st2 + pay2) * 100) / 100;
      QST_SIM.betStake += st2; QST_SIM.betPay += pay2; QST_SIM.qqqTry++;
      if (ok2) QST_SIM.qqqWin++;
    }
  } catch (e) { if (rep && rep.errors) rep.errors.push('quest bet day ' + d + ': ' + (e && e.message || e)); }
  if (rep) rep.quest = QST_SIM;
}
function qstSimReportHTML(rep) {
  var s = rep && rep.quest;
  if (!s) return '';
  var gross = s.att + s.quizPay + s.taskPay + s.clearPay + s.promo;
  var bet = s.betPay - s.betStake;
  var grow = hqNum(rep.end) - hqNum(rep.start);
  var share = grow > 0 ? Math.round((gross + bet) / grow * 100) : null;
  return '\n🎯 퀘스트·출석·퀴즈 신규 수입 <b>+' + hqGold(gross) + '</b> (정산 ' + s.days + '일 · 하루 ' + hqGold((gross - s.promo) / Math.max(1, s.days)) + ')'
    + (s.promo ? ' · 승진 성과급 ' + hqGold(s.promo) + ' 별도' : '')
    + ' · 🌙 장예측 <b>' + qstSign(bet) + '</b> (참가 ' + hqGold(s.betStake) + ' · 1위 ' + s.topWin + '/' + s.topTry + ' · QQQ ' + s.qqqWin + '/' + s.qqqTry + ')'
    + (share == null ? '\n지갑은 이 기간 ' + qstSign(grow) + ' (회의실·사무실 구매 지출 포함) — 신규 수입은 그 위에 더해진 몫'
                     : '\n신규 수입 = 지갑 성장의 <b>' + share + '%</b> — 나머지는 기존 매매·팀원 손익');
}

/* ── 창 열기 연결 · 시작 ─────────────────────────────────────────────── */
function qstOpenModal() {
  QST_UI.scan = 1;
  try { qstPromoSync(true); } catch (e) {}
  try { qstSettlePred(); } catch (e) {}
  paintQuest();
}
/* HQ_ROOMS 는 이 모듈 뒤에서 정의된다(호이스팅) — 열 때 반드시 채워 넣는다 */
function qstRoomReady() {
  try { if (HQ_ROOMS && typeof HQ_ROOMS === 'object' && HQ_ROOMS.quest !== 'questModal') HQ_ROOMS.quest = 'questModal'; } catch (e) {}
}








  /* ══ QA·디버그용 노출 ════════════════════════════════════════════════════ */
  

  /* ══ 🧭 3메뉴(🛏️ 게스트룸 · 🛍️ 상점 · 🏦 은행) + 🔐 관리자 창 ══════════════
     · 네 창은 서로 독립 — 한 번에 하나만 열린다(다른 창은 자동으로 닫힌다).
     · 관리자 창은 PIN 인증(관리자 모드 ON)을 통과해야 열린다. */
    var HQ_ROOMS;   /* 6차 — 🏢 회사방문 · 🏆 명예의 전당 */
  function hqRoomEl(k) { return document.getElementById(HQ_ROOMS[k] || ''); }
  function syncRoomBtns() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-room-open]'), function (b) {
      var el = hqRoomEl(b.getAttribute('data-room-open'));
      var on = !!(el && el.classList.contains('open'));
      b.setAttribute('aria-expanded', on ? 'true' : 'false');
      b.classList.toggle('on', on);
    });
  }
  /* ══ 📱 P1 (2026-11-30) — 뒤로가기 = 열린 창 닫기 ══════════════════════════
     · 창을 처음 열 때 history 에 한 칸 쌓고, 뒤로가기(popstate)에서 창을 닫는다.
     · 창을 ✕/ESC 로 닫으면 그 칸을 history.back() 으로 되돌려, 뒤로가기 한 번에
       사이트를 떠나던 문제(about:blank 이탈)를 없앤다. */
    var HQ_HIST;
    var HQ_ROOM_STACK;   /* 🪜 하위 창 ✕ → 직전 부모 창 복귀 스택 (2026-12-01 #34518·#34523·#34528) */
  function hqRoomOpenCount() {
    var n = 0;
    Object.keys(HQ_ROOMS).forEach(function (k) {
      var el = hqRoomEl(k);
      if (el && el.classList.contains('open')) n++;
    });
    return n;
  }
  function hqSyncHist() {
    if (HQ_HIST.popping) return;
    /* 🏆 2026-12-01 #33847 — 창 전환 중에는 history 를 건드리지 않는다.
       openRoom 이 다른 창들을 닫을 때 마지막 하나가 닫히는 순간 '열린 창 0' 이 되어
       history.back() 이 걸리고, 그 popstate 가 방금 연 창까지 closeAllRooms 로 닫아 버렸다
       (게스트룸 → 🏆 명예의 전당 버튼이 안 열리던 원인). */
    if (HQ_HIST.switching) return;
    var open = hqRoomOpenCount() > 0;
    if (open && !HQ_HIST.armed) {
      HQ_HIST.armed = true;
      try { history.pushState({ hqRoom: 1 }, ''); } catch (e) {}
    } else if (!open && HQ_HIST.armed) {
      HQ_HIST.armed = false;
      try { history.back(); } catch (e) {}
    }
  }
  
  function closeRoomEl(el) {
    if (!el) return;
    if (!el.classList.contains('open')) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
    if (el.id === 'shopModal') { try { shopTryReset(); } catch (e) {} }
    syncRoomBtns();
    try { hqSyncHist(); } catch (e) {}
  }
  function closeAllRooms() {
    Object.keys(HQ_ROOMS).forEach(function (k) { closeRoomEl(hqRoomEl(k)); });
  }
  function hqStaffRoomLocked(k) {
    return (k === 'sec' || k === 'adv') && (typeof meetRoom !== 'function' || !meetRoom());
  }
  function hqSyncStaffRoomLock(locked) {
    ['sec', 'adv'].forEach(function (k) {
      var room = hqRoomEl(k);
      if (locked && room) closeRoomEl(room);
      Array.prototype.forEach.call(document.querySelectorAll('[data-room-open="' + k + '"]'), function (b) {
        if (locked) b.setAttribute('data-meet-locked', '');
        else b.removeAttribute('data-meet-locked');
      });
    });
  }
  function openRoom(k, opt) {
    opt = opt || {};
    if (k === 'company' && !SHOP.company) {
      if (!opt.restore) hqOpenLockShop(false, !!opt.nav, opt.trigger);
      return;
    }
    if (hqStaffRoomLocked(k)) {
      if (!opt.restore) {
        hqToast('🔒 현재 사무실의 회의실을 먼저 구매해 주세요', 'warn');
        hqOpenLockShop(true, !!opt.nav, opt.trigger);
      }
      return;
    }
    if (k === 'admin' && !adminMode()) {      /* 👑 2026-12-01 #33534 — 이미 PIN 을 통과한 회장 기기(adm-known)는 다시 묻지 않는다 */
      var known = false;
      try { known = !!admKnownDevice(); } catch (e1) { known = false; }
      if (known) { try { setAdminMode(true); } catch (e2) {} }
      else if (typeof openPinModal === 'function') {
        openPinModal(function () { setAdminMode(true); openRoom('admin'); },
          '🔐 관리자 창 인증 (PIN 4자리)', '🔓 관리자 창 열기');
        return;
      }
    }
    /* 🔓 2026-12-02 회장님 지시 — 비서·고문 고용은 **이 방 안**에서 한다.
       그래서 미고용이어도 비서실·전략실은 **빈 방 + 고용 목록**으로 열린다.
       (상점 [회사 → 👥 AI 팀원·비서·고문]은 프로필 카탈로그만 — 2026-12-01 #35752 잠금/상점 이동은 해제) */
    if (k === 'sec' || k === 'adv') {
      var hasStaff = false;
      try { hasStaff = (k === 'sec') ? !!mySec() : (advHired().length > 0); } catch (eS) { hasStaff = false; }
      if (!hasStaff) {
        try {
          hqToast((k === 'sec'
            ? '💼 비서실 — 아직 전담 비서가 없습니다. 이 방에서 바로 고용할 수 있습니다'
            : '🎯 전략실 — 아직 전략 고문이 없습니다. 이 방에서 바로 영입할 수 있습니다'), 'ok');
        } catch (eT) {}
      }
    }
    var el = hqRoomEl(k);
    if (!el) return;
    /* ══ 🪜 창 스택 (2026-12-01 #34518·#34523·#34528) ═══════════════════════
       · 창 안에서 다른 창으로 들어가면 지금 열려 있던 창을 부모로 쌓아 둔다
         (게스트룸 → 🏆 명예의 전당 · 상점 → 보관함/아이템 · 비서실 → 상점 …).
       · 하위 창을 ✕ 로 닫으면 메인으로 빠지지 않고 직전 부모 창을 다시 연다.
       · 상단 메인 메뉴(nav.mroom · nav.roommenu · 사이드바)에서 직접 연 경우엔
         스택을 비워 ✕ 가 곧바로 메인으로 닫힌다. */
    var prevKey = null;
    Object.keys(HQ_ROOMS).forEach(function (x) {
      if (prevKey || x === k) return;
      var pe = hqRoomEl(x);
      if (pe && pe.classList.contains('open')) prevKey = x;
    });
    if (opt.nav) { HQ_ROOM_STACK.length = 0; }
    else if (!opt.restore && prevKey && prevKey !== k) {
      var prev = hqRoomEl(prevKey), prevBody = prev.querySelector('.hq-body');
      var opener = opt.trigger || document.activeElement;
      HQ_ROOM_STACK.push({ key: prevKey, scroll: prevBody ? prevBody.scrollTop : 0,
        focus: opener && prev.contains(opener) ? opener : null,
        shopView: prevKey === 'shop' && SHOP_VIEW ? { big: SHOP_VIEW.big, pane: SHOP_VIEW.pane } : null,
        shopSum: prevKey === 'shop' && SHOP_SUM ? SHOP_SUM.open : null });
    }
    HQ_HIST.switching = true;
    try {
      Object.keys(HQ_ROOMS).forEach(function (x) {
        if (x === k) return;
        var e = hqRoomEl(x);
        if (e) closeRoomEl(e);
      });
    } finally { HQ_HIST.switching = false; }
    if (k === 'guest') customTarget = 'me';        /* 게스트룸 = 내 캐릭터 꾸미기 */
    /* 9차-fix — 은행 창은 열 때마다 항상 기본 은행 화면(VIP 상담실 해제)으로 시작 */
    if (k === 'bank') { window.ckqBankDesk?.reset(); try { closeVip(); } catch (e) { var _bs = document.querySelector('#bankModal .hqsheet'); if (_bs) _bs.classList.remove('vip-on'); } }
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    try {
      if (k === 'guest') { syncCustomizer(); paintBattles(); try { paintCharisma(); } catch (e) {} }
      if (k === 'company') { paintCompany(); paintOfficeTeam(); }
      if (k === 'shop' && opt.restore && opt.restore.shopView) SHOP_VIEW = opt.restore.shopView;
      if (k === 'shop' || k === 'bank' || k === 'admin') paintShop();
      if (k === 'shop') {
        if (opt.restore && typeof opt.restore.shopSum === 'boolean') shopSumApply(opt.restore.shopSum);
        else shopSumInit();
      }
      if (k === 'bank') { try { paintBank(); paintBankSub(); } catch (e) {} }
      if (k === 'sec') { try { paintSecRoom(); } catch (e) {} }
      if (k === 'adv') { try { paintAdvRoom(); } catch (e) {} }
      if (k === 'motors') { try { paintMotors(); } catch (e) {} }
      if (k === 'garage') { try { paintGarage(); } catch (e) {} }
      if (k === 'visit') { try { paintVisitHub(); } catch (e) {} }
      if (k === 'hall') { try { paintHall(); } catch (e) {} }
      if (k === 'admin') { paintAdminDash(); paintAccessLog(true); }
    } catch (e) {}
    syncRoomBtns();
    var body = el.querySelector('.hq-body');
    var sheet = el.querySelector('.hqsheet');
    var savedFocus = opt.restore && opt.restore.focus;
    var focus = savedFocus && savedFocus.isConnected && el.contains(savedFocus) ? savedFocus : sheet;
    if (focus) { try { focus.focus({ preventScroll: true }); } catch (e) {} }
    if (body) body.scrollTop = opt.restore ? opt.restore.scroll : 0;
    if (k === 'shop') { try { shopPinSync(); } catch (e) {} }
    try { hqSyncHist(); } catch (e) {}
  }
  
  

  /* ── 🎖️ 다음 승진까지 남은 총수익 ─────────────────────────────────── */
  function hqNextTier(pnl) {
    var v = hqNum(pnl), cur = -1;
    for (var i = TIERS.length - 1; i >= 0; i--) if (v >= TIERS[i][0]) { cur = i; break; }
    var name = cur < 0 ? '사원' : TIERS[cur][1];
    var base = cur < 0 ? 0 : TIERS[cur][0];
    var nxt = cur < 0 ? TIERS[TIERS.length - 1] : (cur > 0 ? TIERS[cur - 1] : null);
    return { name: name, base: base, next: nxt ? nxt[1] : '',
             need: nxt ? Math.max(0, nxt[0] - v) : 0, to: nxt ? nxt[0] : 0 };
  }
  /* ── ✅ v5 이벤트 위임 (확인창 · 아이템 · 경험치책 · 부서 · 이름 · PB) ──── */
  
  
  

  /* ── ✏️ AI 직원 이름 수정 (대표) ──────────────────────────────────── */
  function renamePerson(pid) {
    var p = personById(pid);
    if (!p) return;
    if (!canManageCrew()) { hqToast('🏢 대표(창업)만 직원 이름을 바꿀 수 있습니다', 'warn'); return; }
    var nm = window.prompt('👤 ' + personName(p) + ' 님의 새 이름 (최대 10자)', personName(p));
    if (nm == null || !hqAcceptPlayerText(nm)) return;
    nm = String(nm).replace(/\s+/g, ' ').trim().slice(0, 10);
    if (!nm) { hqToast('이름을 적어 주세요', 'warn'); return; }
    if (crewPeople().some(function (q) { return q.id !== pid && q.name === nm; })) { hqToast('같은 이름의 팀원이 있습니다 — 다른 이름을 써 주세요', 'warn'); return; }
    var old = personName(p);
    p.name = nm;
    shopSave();
    try { lbPush(true); paintOfficeTeam(); paintResume(pid); paintCrew(); paintShop(); } catch (x) {}
    hqToast('✏️ 이름 수정 — ' + old + ' → ' + nm + ' (이력서·카드·순위에 반영)', 'ok');
  }

  /* ── 🪪 첫 방문 이름 입력 · 내 이름 변경 ───────────────────────────── */
  /* 🎭 입장 창의 캐릭터 외형 고르기 — 성별 × 무료 의상 3종 (모두 기본 보유) */
    var NB_LOOK;
  /* 🪄 2026-11-30 사본 프리뷰 A안 — 6장 2×3 그리드 → 성별 토글 + 외형 3장(56px). 선택지는 3개, 결정은 1개. */
    var NB_FITS;
  function nbLookImg(sex, fit) {
    try { return ASSETS[(GUEST_PHOTOS[sex] || GUEST_PHOTOS.m)[fit]] || ''; } catch (e) { return ''; }
  }
  function paintNameBannerLooks() {
    /* 🚻 성별 토글 — 남/여를 먼저 고르면 아래 외형 카드 3장이 그 성별로 바뀐다 */
    var sexHost = document.getElementById('nameBannerSex');
    if (sexHost) {
      sexHost.innerHTML = [['m', '남'], ['f', '여']].map(function (s) {
        var on = NB_LOOK.sex === s[0];
        return '<button type="button" class="' + (on ? 'on' : '') + '" data-nb-sex="' + s[0] + '"'
          + ' aria-pressed="' + (on ? 'true' : 'false') + '">' + s[1] + '</button>';
      }).join('');
    }
    var host = document.getElementById('nameBannerLooks');
    if (!host) return;
    host.innerHTML = NB_FITS.map(function (l) {
      var on = (NB_LOOK.fit === l.fit);
      var src = nbLookImg(NB_LOOK.sex, l.fit);
      return '<button type="button" class="nb-look' + (on ? ' on' : '') + '" data-nb-look="' + NB_LOOK.sex + ':' + l.fit + '"'
        + ' aria-pressed="' + (on ? 'true' : 'false') + '" aria-label="' + escAttr((NB_LOOK.sex === 'f' ? '여' : '남') + ' ' + l.nm) + '">'
        + (src ? '<img alt="" src="' + src + '">' : '<span style="font-size:22px">' + (NB_LOOK.sex === 'f' ? '👩' : '👨') + '</span>')
        + '<span>' + esc(l.nm) + '</span></button>';
    }).join('');
  }
  function showNameBanner(edit) {
    var el = document.getElementById('nameBanner');
    if (!el) return;
    var inp = document.getElementById('nameBannerIn');
    if (inp) inp.value = edit ? (isGuestName(lbName()) ? '' : lbName()) : '';
    try {
      var j = JSON.parse(localStorage.getItem(ME_KEY_LS) || 'null');
      if (j && j.fit) NB_LOOK = { sex: j.sex === 'f' ? 'f' : 'm', fit: j.fit };
    } catch (e) {}
    paintNameBannerLooks();
    var err = document.getElementById('nameBannerErr');
    if (err) err.textContent = '';
    el.classList.add('on');
    setTimeout(function () { try { inp && inp.focus(); } catch (x) {} }, 120);
  }
  function nbPickLook(v) {
    var p = String(v || '').split(':');
    if (p.length < 2) return;
    NB_LOOK = { sex: p[0] === 'f' ? 'f' : 'm', fit: outfitOf(p[1]) ? p[1] : 'black' };
    paintNameBannerLooks();
  }
  async function applyMyName(v) {
    /* 🪪 2026-12-02 회장님 지시 — 캐릭터 이름은 5자까지. 넘치면 자르지 않고 안내하고 멈춘다. */
    var nmRaw = (typeof hqNameTrim === 'function') ? hqNameTrim(v) : String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    var nm = (typeof hqNameClean === 'function') ? hqNameClean(v) : nmRaw.slice(0, 5);
    /* 🪄 B안 — 이 브라우저에 이름이 저장돼 있지 않았으면 '첫 입장'이다(새로고침 뒤 환영 토스트로 분기) */
    var hadName = '';
    try { hadName = localStorage.getItem('ckq.my.name') || ''; } catch (e) {}
    var errEl = document.getElementById('nameBannerErr');
    var fail = function (t) { if (errEl) errEl.textContent = t; hqToast('🪪 ' + t, 'warn'); };
    /* 🪪 이름 길이 — 5자 초과는 받지 않는다(입력칸 maxlength=5 와 같은 규칙) */
    if (typeof hqNameLong === 'function' && hqNameLong(v)) {
      var inpEl = document.getElementById('nameBannerIn');
      if (inpEl) { inpEl.value = nm; try { inpEl.focus(); } catch (e) {} }
      fail(hqNameRuleText()); return;
    }
    /* 🪪 입장은 이름(2자 이상) + 캐릭터(외형)가 필수 — 건너뛰기·닫기는 없다. */
    if (nm.length < 2) { fail('이름을 2자 이상 적어 주세요 (예: 김철수)'); return; }
    /* 🛡️ 2026-11-30 회장님 지시 — 아무 이름이나 쓸 수 없다.
       ① 욕설·비방 필터 ② 운영진·AI 사칭(박지훈·초코·관리자·회장·대표·AI·임직원 이름) 차단.
       회장 본인(관리자 PIN 인증 또는 회장 지갑)과 지금 쓰는 자기 이름은 예외. */
    var meNow = lbName();
    var privileged = nm === meNow;
    try { if (adminVerified() || looksLikeOwner()) privileged = true; } catch (e) {}
    if (!privileged) {
      try {
        var gh = hqBadWordCheck(nm);
        if (gh && gh.blocked) { fail('사용할 수 없는 이름입니다 — 욕설·비방이 포함되어 있어요'); return; }
      } catch (e) {}
      var RESERVED_NAME = /(박지훈|초코|관리자|회장|대표|운영진|임직원|시스템|AI\s*팀|에이아이)/i;
      if (RESERVED_NAME.test(nm) || /^(ai|admin|system)$/i.test(nm)) {
        fail('사용할 수 없는 이름입니다 — 운영진·AI 이름은 쓸 수 없어요'); return;
      }
      try { if (typeof hqStaffOf === 'function' && hqStaffOf(nm)) { fail('사용할 수 없는 이름입니다 — 임직원 이름은 쓸 수 없어요'); return; } } catch (e) {}
      try {
        var advHit = (typeof SEC_LIST !== 'undefined' && SEC_LIST.some(function (x) { return x.nm === nm; }))
          || (typeof ADV_LIST !== 'undefined' && ADV_LIST.some(function (x) { return x.nm === nm; }));
        if (advHit) { fail('사용할 수 없는 이름입니다 — 임직원 이름은 쓸 수 없어요'); return; }
      } catch (e) {}
    }
    if (!hadName && typeof curSlot === 'function' && curSlot() === 'main' && !(typeof looksLikeOwner === 'function' && looksLikeOwner())) {
      if (!window.ckqDeviceWallet) { fail('지갑을 준비하지 못했어요. 새로고침 후 다시 시도해 주세요.'); return; }
      try { await window.ckqDeviceWallet.create(nm); }
      catch (e) {
        fail(e && e.message === 'name_unavailable' ? '이미 사용 중인 이름입니다. 다른 이름을 적어 주세요.'
          : e && e.message === 'device_already_bound' ? '이 기기에 이미 서버 캐릭터가 있습니다. 처음 등록한 이름으로 다시 시도해 주세요.'
          : '게임 지갑을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
        return;
      }
    }
    /* 🪪 고유 이름을 적었으면 그 이름 그대로 쓴다 — 게스트N 은 '이름 없이 들어온 사람'에게만 붙는다. */
    try { localStorage.setItem('ckq.my.name', nm); localStorage.removeItem('ckq.my.name.skip'); } catch (e) {}
    guestSelfSave(null);
    try { SHOP.name = nm; shopSave(); } catch (e) {}
    /* 🎭 고른 캐릭터(외형)를 상석 캐릭터로 저장 — 다음 접속부터 이 모습으로 앉는다 */
    try {
      localStorage.setItem(ME_KEY_LS, JSON.stringify({ sex: NB_LOOK.sex, fit: NB_LOOK.fit, acc: 'none', face: '1' }));
    } catch (e) {}
    /* 🆔 피클 ID 입력은 2026-12-01 전부 제거했다 — 이름과 캐릭터만 저장한다. */
    /* 검색기 회의실 가상투자 기록(ckq.hq.invest.v1)의 이름도 같이 바꿔 준다.
       안 바꾸면 이름을 바꾼 순간 내 보유 주식 평가액이 0 이 되어 총순자산이 폭락한다(P0-9). */
    try {
      var o = JSON.parse(localStorage.getItem(investKeyOf(curSlot())) || 'null');
      if (o && typeof o === 'object') {
        o.name = nm;                                  /* 이름을 바꾸면 보유 주식 평가액이 0 이 되지 않게 함께 바꾼다 */
        localStorage.setItem(investKeyOf(curSlot()), JSON.stringify(o));
      }
    } catch (e) {}
    /* 🪄 B안 — 첫 입장이면 새로고침 뒤 전면 출근 리포트 대신 환영 토스트 1개만 띄운다 */
    try {
      if (!hadName) localStorage.setItem('ckq.first.welcome', (function () { try { return quizToday(); } catch (e) { return '1'; } })());
    } catch (e) {}
    try { window.__nameGate = false; } catch (e) {}
    hqToast('🪪 이름을 ' + nm + ' 님으로 설정했습니다 — 새로고침합니다', 'ok');
    setTimeout(function () { try { location.reload(); } catch (e) {} }, 700);
  }
  /* ✕ 로 배너를 닫은 게스트 — 게스트N 번호를 그대로 정식 이름으로 쓴다(일급 25 G/일 정상 지급) */
  function guestStay() {
    var self = guestSelf();
    var nm = (self && guestNo(self.name)) ? self.name : (isGuestName(MY_NAME) ? MY_NAME : nextGuestName());
    try { localStorage.setItem('ckq.my.name', nm); localStorage.removeItem('ckq.my.name.skip'); } catch (e) {}
    guestSelfSave({ name: nm, provisional: false, at: new Date().toISOString(), named: false });
    MY_NAME = nm;
    try { if (typeof LIVE !== 'undefined') LIVE.myName = nm; } catch (e) {}
    try { SHOP.name = nm; shopSave(); } catch (e) {}
    var nb = document.getElementById('nameBanner');
    if (nb) nb.classList.remove('on');
    hqToast('🪪 ' + nm + '(으)로 입장했습니다 — 게스트룸에서 이름·캐릭터를 바꿀 수 있어요', 'ok');
    try { logVisit('입장하기'); } catch (e) {}
    try { lbPush(true); } catch (e) {}
    try { paintGrRoom(); } catch (e) {}
  }
  function maybeNameBanner() {
    var saved = '';
    try { saved = localStorage.getItem('ckq.my.name') || ''; } catch (e) {}
    var skip = '';
    try { skip = localStorage.getItem('ckq.my.name.skip') || ''; } catch (e) {}
    var hasWallet = false;
    try { hasWallet = !!localStorage.getItem(walletKeyOf(curSlot())); } catch (e) {}
    /* 첫 방문 = 이 브라우저에 지갑이 없던 순간(window.__ckFirst). 지금은 shopInit 이 지갑을 만들어 두었으므로
       저장소 존재 여부가 아니라 그 플래그로 판단한다. */
    /* 🪪 이름이 저장돼 있으면(회장 포함) 바로 입장 — 없으면 이름·캐릭터를 받고 들어간다.
       · 옛 'ckq.my.name.skip'(✕ 로 닫기)은 더 이상 입장을 건너뛰지 못한다. */
    if (saved) { try { nameFirstWelcome(); } catch (e) {} return; }
    /* 🪄 B안 — 입장 창 하나만: 이름을 정하기 전에는 출근 리포트 자동 팝업을 막는다(레이어 1장). */
    try { window.__nameGate = true; } catch (e) {}
    setTimeout(function () { showNameBanner(false); }, 1200);
  }
  /* 🪄 B안 — 입장 완료 직후: 전면 출근 리포트(844/900px) 대신 환영 + 10,000 G + 오늘 요약 1줄 토스트 1개 */
  function nameFirstWelcome() {
    var day = '';
    try { day = localStorage.getItem('ckq.first.welcome') || ''; } catch (e) { return; }
    if (!day) return;
    try { window.__firstWelcome = true; } catch (e) {}
    /* 같은 날 다시 들어와도 리포트가 또 튀어나오지 않게 오늘 몫으로 처리해 둔다(내일은 새 리포트). */
    try { if (SHOP.morning && SHOP.morning.day) { SHOP.morningSeen = SHOP.morning.day; shopSave(); } } catch (e) {}
    setTimeout(function () {
      try {
        try { localStorage.removeItem('ckq.first.welcome'); } catch (e) {}
        var nm = lbName();
        var pay = 0, gain = 0;
        try { if (SHOP.morning) { pay = hqNum(SHOP.morning.pay); gain = hqNum(SHOP.morning.crewGain); } } catch (e) {}
        var sum = pay + gain;
        var bal = 0; try { bal = shopBalance(); } catch (e) {}
        hqToast('🪪 ' + nm + ' 님, 입장 완료 — 지갑 ' + hqGold(HQ_BASE) + ' 지급 · 오늘 ' + hqSigned(sum) + ' · 잔액 ' + hqGold(bal), 'ok');
      } catch (e) {}
    }, 1300);
  }

  /* ── 🎫 게스트 입장 환영 인사 (세션당 1회 · 서버에 쓰지 않는다) ─────────── */
    var GUEST_WELCOME_KEY;
  function maybeGuestWelcome() {
    try {
      if (hqChair()) return;
      var nm = lbName();
      if (!nm) return;
      if (sessionStorage.getItem(GUEST_WELCOME_KEY)) return;
      sessionStorage.setItem(GUEST_WELCOME_KEY, '1');
      var hi = (isGuestName(nm) ? '게스트' : nm);
      extra.push({ a: 'choko', t: nowLabel(), tag: 'general', kind: 'chat',
        x: hi + ' 님, 초코퀀트 대회의실에 오신 걸 환영해요! 편하게 구경하시고 궁금한 점 물어보세요 😊' });
      try { lastSpokeAt = Date.now(); } catch (e) {}
      render();
    } catch (e) {}
  }
  /* 입력창 안내 문구도 호칭 규칙을 따른다 — 회장님 / '{이름} {직급}님' */
  function paintComposerHint() {
    try {
      /* 👑 2026-12-01 회장님 지시(#32674·IMG_3350) — PIN 인증된 회장 기기(adm-known)는
         관리자 모드 ON/OFF 와 무관하게 항상 '회장님' 호칭·안내문을 유지한다. */
      var chairish = false;
      try { chairish = hqChair(); } catch (e) { chairish = false; }
      if (!chairish) { try { chairish = !!admKnownDevice(); } catch (e2) {} }
      /* 최종 안전장치 — 부팅·PIN 직후처럼 메모리 플래그가 아직 늦게 맞는 순간에도
         저장된 회장 기기 표식(ckq.adm.known=1)만 보고 '회장님'으로 그린다. */
      if (!chairish) { try { chairish = localStorage.getItem('ckq.adm.known') === '1'; } catch (e3) {} }
      var el = document.getElementById('input');
      if (el) {
        /* 📱 2026-12-01 — 폭 900px 이하는 한 줄짜리 안내로 줄인다(두 줄 placeholder 가 입력창 아래로 잘리던 문제).
           PC 는 Enter/Shift+Enter 안내까지 그대로 보여 준다. */
        var narrow = false;
        try { narrow = (window.innerWidth || 0) <= 900; } catch (e4) { narrow = false; }
        el.placeholder = chairish
          ? (narrow ? '회장님, 한마디 남겨보세요' : '회장님, 대회의실에 한마디 남겨보세요 (Enter 전송 · Shift+Enter 줄바꿈)')
          : hqHonorName() + (narrow ? ', 한마디 남겨보세요' : ', 대회의실에 한마디 남겨보세요 (Enter 전송 · Shift+Enter 줄바꿈)');
      }
      var hint = document.querySelector('.composer .hint span');
      if (hint) {
        hint.textContent = chairish
          ? '회장님 메시지에는 초코·고문·디자이너·QA가 실시간으로 답장합니다'
          : (hqHonorName() + ' 메시지에는 초코와 담당 팀장이 실시간으로 답장합니다');
      }
    } catch (e) {}
  }



/* ── 이 구간의 실행문 — hq_boot.js 가 원본 순서대로 실행한다 ──────────────── */
(window.__HQ_BOOT = window.__HQ_BOOT || []).push(function () {
  QST_CHARTS = [{"t":"NVDA","d":"2025-05-19","o":[122.74,118.0,117.27,116.55,116.94,119.88,120.55,118.73,111.35,111.49,105.13,108.52,107.29,103.51,98.91,87.46,103.81,98.89,109.37,108.5,114.11,110.97,104.55,104.45,98.77,98.78,104.52,103.48,106.85,109.69,107.67,104.47,113.08,114.18,112.91,111.48,113.05,118.25,117.35,121.97,124.98,133.2,134.29,136.22,132.39],"h":[122.89,119.02,120.45,120.2,117.99,122.22,121.29,118.84,114.45,112.87,110.96,110.2,111.98,105.63,100.13,101.75,105.85,115.1,110.86,111.55,114.29,113.62,106.79,104.47,99.44,99.81,104.8,106.54,111.92,110.37,110.2,108.92,114.94,115.4,114.67,114.74,117.68,118.68,118.23,123.0,131.22,135.44,136.3,136.35,135.87],"l":[118.03,114.54,115.68,116.47,115.42,119.34,118.92,112.71,110.66,109.07,103.65,106.47,106.79,101.6,92.11,86.62,94.46,97.53,99.15,107.48,109.07,110.5,100.45,100.05,95.04,97.28,102.02,103.11,105.73,106.02,107.44,104.08,111.3,113.37,112.66,110.82,112.28,115.85,115.21,120.28,124.47,131.68,132.66,133.46,132.39],"c":[119.53,115.43,117.52,118.53,117.7,121.41,120.69,113.76,111.43,109.67,108.38,110.15,110.42,101.8,94.31,97.64,96.3,114.33,107.57,110.93,110.71,112.2,104.49,101.49,96.91,98.89,102.71,106.43,111.01,108.73,109.02,108.92,111.61,114.5,113.82,113.54,117.06,117.37,116.65,123.0,129.93,135.34,134.83,135.4,135.57],"res":136.35,"sup":97.28,"a":0,"k":2,"hit":137.4,"fwd":141.22,"pct":4.17,"ma":{"5":[116.26,117.59,117.95,118.54,117.74,118.12,119.17,118.42,117.0,115.39,112.79,110.68,110.01,108.08,105.01,102.86,100.09,100.88,102.03,105.35,107.97,111.15,109.18,107.96,105.16,102.8,100.9,101.29,103.19,105.55,107.58,108.82,109.86,110.56,111.57,112.48,114.11,115.26,115.69,117.52,120.8,124.46,127.95,131.7,134.21],"20":[122.26,121.07,119.98,118.9,118.07,117.62,117.32,116.45,116.01,115.25,114.97,114.67,114.33,113.89,112.97,112.51,111.88,111.81,111.41,110.87,110.43,110.27,109.62,108.77,107.73,106.6,105.7,105.34,105.32,105.27,105.3,105.24,105.3,105.93,106.91,107.71,108.74,108.9,109.35,109.95,110.91,112.07,113.59,115.28,117.22],"60":[130.06,129.81,129.62,129.41,129.13,128.83,128.5,128.06,127.64,127.17,126.74,126.27,125.71,124.91,124.15,123.44,122.78,122.47,122.06,121.64,121.26,120.83,120.23,119.47,118.63,117.9,117.64,117.26,117.05,116.79,116.6,116.47,116.36,116.18,115.94,115.67,115.39,115.13,114.89,114.69,114.54,114.47,114.4,114.32,114.34],"120":[133.32,133.32,133.29,133.25,133.2,133.2,133.19,133.16,133.1,132.99,132.85,132.71,132.52,132.26,131.92,131.61,131.27,131.12,130.89,130.67,130.44,130.18,129.86,129.54,129.18,128.82,128.51,128.21,127.98,127.78,127.56,127.33,127.1,126.84,126.55,126.26,126.03,125.77,125.52,125.32,125.22,125.18,125.08,124.99,124.9],"240":[121.29,121.4,121.52,121.66,121.78,121.92,122.07,122.18,122.27,122.36,122.45,122.55,122.66,122.73,122.8,122.88,122.94,123.08,123.18,123.28,123.38,123.48,123.57,123.64,123.67,123.7,123.75,123.82,123.91,123.99,124.07,124.14,124.21,124.29,124.38,124.46,124.55,124.65,124.7,124.77,124.83,124.92,125.02,125.13,125.21]}},{"t":"MSFT","d":"2024-10-24","o":[424.36,416.98,416.37,412.86,414.88,414.94,415.6,417.91,405.91,407.62,409.06,407.24,408.2,415.5,423.31,425.83,430.6,440.23,435.0,441.23,437.22,434.28,433.0,429.83,435.09,431.52,428.21,428.45,422.58,417.63,418.24,416.0,410.9,415.86,415.23,416.14,417.77,422.18,415.17,422.36,417.14,416.12,418.49,430.86,425.33],"h":[426.79,419.26,417.28,414.36,415.0,422.05,417.49,419.88,411.24,413.1,410.65,408.65,416.33,423.99,427.37,431.83,433.53,441.85,436.03,441.5,439.24,436.46,433.35,433.12,435.3,431.85,430.42,428.48,422.82,419.55,419.75,417.11,415.66,420.38,417.35,417.13,424.04,422.48,416.36,422.5,419.65,418.96,430.58,431.08,425.98],"l":[414.61,412.09,411.34,410.25,407.31,410.6,412.13,407.03,404.37,406.13,400.8,402.15,407.7,409.58,419.75,425.46,428.22,432.27,430.41,436.9,434.22,430.39,426.1,428.57,429.13,427.47,425.37,418.81,416.71,414.29,414.97,409.0,408.17,414.3,413.15,413.25,417.52,415.26,410.48,415.59,416.26,413.75,418.04,422.53,422.4],"c":[415.55,416.79,413.49,413.84,410.6,413.12,417.14,409.44,408.9,408.39,401.7,405.72,414.2,423.04,427.0,430.59,431.34,435.15,430.81,438.69,435.27,433.51,429.17,432.11,431.31,428.02,430.3,420.69,417.13,416.54,416.06,409.54,414.71,417.46,415.84,416.32,419.14,418.74,416.12,416.72,418.16,418.78,427.51,424.6,424.73],"res":431.85,"sup":408.17,"a":0,"k":4,"hit":438.5,"fwd":425.43,"pct":0.16,"ma":{"5":[420.9,420.56,418.95,416.76,414.05,413.57,413.64,412.83,411.84,411.4,409.11,406.83,407.78,410.61,414.33,420.11,425.23,429.42,430.98,433.32,434.25,434.69,433.49,433.75,432.27,430.82,430.18,428.49,425.49,422.54,420.14,415.99,414.8,414.86,414.72,414.77,416.69,417.5,417.23,417.41,417.78,417.7,419.46,421.15,422.76],"20":[414.2,413.77,413.11,412.66,412.27,412.07,412.5,413.22,413.68,414.18,414.13,414.12,414.49,414.94,415.44,415.92,416.57,417.25,417.55,418.27,419.26,420.1,420.88,421.79,422.83,423.57,424.23,424.8,425.21,425.61,426.33,426.52,426.55,426.27,425.71,425.0,424.39,423.57,422.83,421.73,420.88,420.14,420.06,419.68,419.36],"60":[432.93,432.72,432.7,432.68,432.63,432.58,432.47,432.22,431.97,431.64,431.13,430.54,430.08,429.76,429.4,429.14,428.9,428.65,428.37,428.17,427.89,427.56,427.27,426.86,426.39,425.85,425.22,424.47,423.76,422.93,422.29,421.55,420.9,420.36,419.9,419.5,419.2,418.8,418.32,418.12,418.11,418.0,418.02,418.05,418.15],"120":[424.29,424.3,424.39,424.49,424.5,424.56,424.67,424.62,424.57,424.43,424.3,424.21,424.15,424.13,424.11,424.12,424.19,424.31,424.39,424.54,424.62,424.73,424.8,424.92,424.96,424.99,425.03,425.01,424.92,424.87,424.89,424.85,424.87,424.98,425.12,425.25,425.35,425.43,425.57,425.66,425.79,426.03,426.31,426.53,426.68],"240":[395.72,396.05,396.39,396.72,397.02,397.36,397.73,398.07,398.43,398.8,399.16,399.52,399.95,400.41,400.88,401.36,401.81,402.32,402.79,403.29,403.74,404.17,404.59,405.0,405.42,405.84,406.24,406.61,406.98,407.33,407.7,408.04,408.39,408.71,409.08,409.44,409.78,410.11,410.4,410.69,410.96,411.22,411.5,411.76,412.02]}},{"t":"AAPL","d":"2024-05-03","o":[179.55,176.15,170.76,171.06,169.15,169.0,172.94,173.15,172.77,172.91,171.17,175.57,174.34,175.72,177.05,171.76,170.57,170.0,170.41,171.75,171.19,169.08,168.79,170.29,169.59,169.03,168.7,168.8,168.34,174.26,175.36,171.75,169.61,168.03,166.21,165.52,165.35,166.54,169.53,169.88,173.37,173.33,169.58,172.51,186.65],"h":[180.53,176.9,172.04,171.24,170.73,173.7,174.38,174.03,173.19,174.31,172.62,177.71,176.61,178.67,177.49,173.05,171.94,171.42,173.6,172.23,171.25,169.34,170.68,171.92,170.39,169.2,170.08,169.09,175.46,178.36,176.63,173.76,170.65,168.64,166.4,167.26,167.05,169.3,170.61,171.34,176.03,174.99,172.71,173.42,187.0],"l":[177.38,173.79,169.62,168.68,168.49,168.94,172.05,171.01,170.76,172.05,170.29,173.52,173.03,175.09,170.84,170.06,169.45,169.58,170.11,170.51,169.48,168.23,168.58,168.82,168.95,168.24,168.35,167.11,168.16,174.21,172.5,168.27,168.0,166.55,164.08,164.77,164.92,166.21,168.15,169.18,173.1,170.0,169.11,170.89,182.66],"c":[179.66,175.1,170.12,169.12,169.0,170.73,172.75,173.23,171.13,173.0,172.62,173.72,176.08,178.67,171.37,172.28,170.85,169.71,173.31,171.48,170.03,168.84,169.65,168.82,169.58,168.45,169.67,167.78,175.04,176.55,172.69,169.38,168.0,167.04,165.0,165.84,166.9,169.02,169.89,169.3,173.5,170.33,169.3,173.03,183.38],"res":187.0,"sup":164.08,"a":0,"k":7,"hit":188.3,"fwd":189.87,"pct":3.54,"ma":{"5":[181.12,179.91,177.41,174.95,172.6,170.81,170.34,170.97,171.37,172.17,172.55,172.74,173.31,174.82,174.49,174.42,173.85,172.58,171.5,171.53,171.08,170.67,170.66,169.76,169.38,169.07,169.23,168.86,170.1,171.5,172.35,172.29,172.33,170.73,168.42,167.05,166.56,166.76,167.33,168.19,169.72,170.41,170.46,171.09,173.91],"20":[184.42,183.88,183.0,181.99,180.97,180.09,179.29,178.59,177.89,177.34,176.78,176.35,176.07,175.89,175.24,174.73,174.21,173.57,173.16,172.7,172.22,171.9,171.88,171.86,171.89,171.78,171.62,171.35,171.55,171.73,171.73,171.51,171.11,170.53,170.21,169.89,169.69,169.65,169.48,169.37,169.55,169.62,169.6,169.81,170.5],"60":[188.71,188.41,188.04,187.62,187.17,186.8,186.43,186.02,185.57,185.16,184.78,184.39,184.08,183.81,183.44,183.09,182.72,182.32,182.0,181.77,181.53,181.31,181.12,180.84,180.58,180.29,180.02,179.72,179.57,179.47,179.21,178.84,178.41,177.94,177.45,176.97,176.55,176.17,175.87,175.62,175.39,175.13,174.83,174.56,174.46],"120":[183.93,183.9,183.85,183.8,183.75,183.71,183.67,183.62,183.58,183.58,183.56,183.54,183.57,183.64,183.65,183.66,183.63,183.61,183.61,183.58,183.52,183.43,183.36,183.27,183.17,183.09,183.01,182.93,182.93,182.94,182.93,182.9,182.86,182.82,182.81,182.79,182.76,182.75,182.71,182.64,182.62,182.54,182.44,182.36,182.36],"240":[180.85,180.92,180.97,181.02,181.06,181.1,181.16,181.23,181.27,181.31,181.35,181.38,181.42,181.48,181.51,181.55,181.6,181.64,181.67,181.7,181.72,181.72,181.73,181.74,181.76,181.77,181.8,181.82,181.84,181.87,181.88,181.89,181.89,181.9,181.86,181.83,181.81,181.79,181.77,181.76,181.77,181.76,181.74,181.74,181.77]}},{"t":"GOOGL","d":"2023-12-08","o":[134.01,136.94,138.5,138.58,141.05,139.38,138.17,138.63,139.45,138.5,137.33,135.04,137.83,128.16,123.27,122.88,123.21,125.06,124.07,128.42,128.02,129.05,130.71,130.97,131.96,130.1,131.78,134.19,134.87,135.19,136.0,133.69,136.29,137.47,138.03,136.03,136.08,137.57,135.05,131.86,129.88,128.95,131.44,135.04,134.2],"h":[138.16,138.94,139.72,141.11,141.22,140.0,139.63,139.9,140.72,139.66,137.87,137.66,139.36,128.31,124.33,123.31,125.4,125.37,126.49,128.98,129.53,130.34,131.91,132.21,132.55,132.8,132.59,135.7,135.03,137.22,136.06,136.66,137.18,139.42,138.13,138.42,137.25,138.29,135.55,132.11,130.03,132.14,131.84,138.56,136.4],"l":[134.01,135.61,137.33,138.58,138.26,136.62,137.99,137.18,137.38,137.38,135.08,133.95,137.42,125.07,121.27,120.21,122.75,122.69,123.72,126.93,127.86,128.67,129.88,130.78,130.07,129.41,131.25,133.32,133.57,134.32,133.65,133.62,135.96,137.47,135.99,136.0,135.42,134.84,131.28,130.67,127.9,128.25,129.88,134.7,134.03],"c":[137.58,138.42,138.06,140.55,138.97,137.36,139.1,139.72,137.96,137.75,135.6,136.5,138.81,125.61,122.28,122.17,124.46,124.08,126.45,127.49,129.1,130.25,130.97,131.84,130.24,132.59,132.09,133.62,134.62,136.93,135.31,136.25,136.97,138.49,136.69,136.41,137.2,134.99,132.53,131.86,129.27,130.99,130.02,136.93,134.99],"res":139.42,"sup":127.9,"a":0,"k":8,"hit":141.7,"fwd":141.49,"pct":4.82,"ma":{"5":[134.9,135.75,136.87,137.94,138.72,138.67,138.81,139.14,138.62,138.38,138.03,137.51,137.32,134.85,131.76,129.07,126.67,123.72,123.89,124.93,126.32,127.47,128.85,129.93,130.48,131.18,131.55,132.08,132.63,133.97,134.51,135.35,136.02,136.79,136.74,136.96,137.15,136.76,135.56,134.6,133.17,131.93,130.93,131.81,132.44],"20":[134.15,134.23,134.36,134.55,134.6,134.6,134.64,134.72,134.94,135.3,135.57,135.84,136.35,136.1,135.6,135.17,134.68,134.26,133.83,133.45,133.02,132.61,132.26,131.82,131.39,131.15,130.8,130.49,130.33,130.29,130.27,130.26,130.17,130.81,131.53,132.24,132.88,133.43,133.73,133.95,133.96,133.99,133.95,134.2,134.44],"60":[131.1,131.32,131.54,131.82,132.1,132.4,132.72,133.03,133.29,133.43,133.53,133.6,133.7,133.6,133.5,133.39,133.33,133.21,133.13,133.09,133.08,133.09,133.09,133.12,133.15,133.19,133.27,133.36,133.45,133.52,133.62,133.72,133.82,133.89,133.9,133.9,133.93,133.92,133.88,133.83,133.71,133.61,133.52,133.53,133.47],"120":[124.17,124.45,124.73,125.03,125.3,125.57,125.86,126.16,126.41,126.67,126.9,127.16,127.44,127.62,127.76,127.88,128.02,128.12,128.2,128.29,128.39,128.48,128.56,128.64,128.7,128.77,128.84,128.95,129.04,129.15,129.24,129.35,129.47,129.58,129.67,129.75,129.87,129.97,130.06,130.13,130.17,130.24,130.28,130.39,130.49],"240":[110.02,110.17,110.31,110.5,110.69,110.86,111.05,111.25,111.47,111.69,111.9,112.1,112.31,112.47,112.58,112.69,112.81,112.92,113.03,113.15,113.29,113.43,113.57,113.71,113.85,114.0,114.15,114.29,114.43,114.58,114.73,114.89,115.07,115.26,115.44,115.62,115.79,115.96,116.13,116.3,116.47,116.65,116.82,117.02,117.21]}},{"t":"META","d":"2025-02-21","o":[629.98,626.17,621.0,610.39,590.58,589.6,602.72,605.48,599.41,588.75,592.27,589.72,604.76,611.83,631.7,613.4,610.03,607.1,605.07,610.21,611.5,624.05,617.83,623.3,627.36,636.4,626.61,666.0,675.0,696.82,691.0,675.91,702.5,703.55,705.88,716.8,718.56,713.32,715.3,721.52,726.14,736.0,704.1,697.28,696.58],"h":[631.15,632.37,627.36,611.52,603.11,601.09,607.99,606.3,601.85,596.94,593.97,604.91,609.5,630.99,632.1,616.44,629.91,608.97,605.49,622.46,616.25,624.97,621.5,633.7,636.6,652.0,663.87,682.58,681.05,710.79,705.3,704.0,707.71,718.14,718.9,725.01,721.2,723.66,727.1,729.0,740.91,737.0,707.0,705.63,703.87],"l":[618.58,616.54,596.32,595.0,580.0,586.25,599.28,598.94,589.8,585.58,583.85,587.82,596.41,605.62,608.23,602.79,597.34,598.45,588.55,606.5,609.71,603.67,609.01,619.43,621.15,634.2,625.1,659.47,665.67,676.1,685.58,675.25,691.61,699.01,703.5,711.75,711.33,710.04,712.6,718.04,725.62,706.44,695.39,693.64,682.36],"c":[624.24,619.44,597.19,595.57,585.25,599.85,607.75,603.35,599.81,591.24,585.51,599.24,604.63,630.2,617.89,610.72,615.86,608.33,594.25,617.12,611.3,612.77,616.46,623.5,636.45,647.49,659.88,674.33,676.49,687.0,689.18,697.46,704.19,704.87,711.99,714.52,717.4,719.8,725.38,728.56,736.67,716.37,703.77,694.84,683.55],"res":740.91,"sup":625.1,"a":1,"k":10,"hit":600.61,"fwd":625.66,"pct":-8.47,"ma":{"5":[625.48,625.5,618.4,611.36,604.34,599.46,597.12,598.35,599.2,600.4,597.53,595.83,596.09,602.16,607.49,612.54,615.86,616.6,609.41,609.26,609.37,608.75,610.38,616.23,620.1,627.33,636.76,648.33,658.93,669.04,677.38,684.89,690.86,696.54,701.54,706.61,710.59,713.72,717.82,721.13,725.56,725.36,722.15,716.04,707.04],"20":[593.97,597.22,599.02,600.53,601.63,603.67,605.8,607.29,608.82,609.67,609.3,608.58,608.12,609.19,608.89,608.75,608.58,607.36,605.53,605.37,604.72,604.39,605.35,606.75,609.31,611.69,614.3,617.85,621.68,626.47,631.65,636.57,641.54,645.28,649.98,655.17,660.25,665.82,672.38,677.95,684.22,689.4,693.76,697.33,699.69],"60":[583.09,584.0,584.57,585.02,585.31,585.85,586.44,586.89,587.34,587.48,587.31,587.55,587.74,588.41,588.97,589.32,589.74,590.11,590.4,591.07,591.65,592.28,592.85,593.85,594.99,596.23,597.59,598.94,600.36,602.35,604.38,606.66,608.86,611.07,613.07,615.16,617.4,619.65,622.07,624.59,627.64,630.34,632.71,634.87,636.88],"120":[546.14,546.97,547.74,548.5,549.13,549.88,550.45,551.06,551.64,552.12,552.72,553.56,554.46,555.63,556.93,558.06,559.21,560.22,561.1,562.4,563.72,564.94,566.2,567.53,568.88,570.13,571.56,573.22,574.74,576.39,577.88,579.38,580.95,582.42,583.96,585.44,587.02,588.61,590.26,591.88,593.58,595.15,596.67,598.14,599.53],"240":[506.9,508.04,509.06,510.04,510.99,511.95,512.94,513.89,514.86,515.79,516.66,517.56,518.49,519.51,520.46,521.37,522.29,523.15,523.96,524.91,525.81,526.38,527.04,527.74,528.44,529.18,529.98,530.83,531.73,532.62,533.48,534.41,535.38,536.37,537.31,538.27,539.25,540.22,541.23,542.22,543.2,544.11,545.0,545.82,546.54]}},{"t":"TSLA","d":"2023-09-14","o":[274.59,277.01,286.63,290.15,296.04,279.56,268.0,255.85,272.38,263.25,268.31,259.86,267.48,266.26,255.57,252.04,260.97,251.45,247.45,250.87,245.4,241.77,235.7,238.73,228.02,226.06,214.12,221.55,240.25,229.34,238.66,231.31,242.58,238.58,254.2,255.98,257.26,245.0,255.14,245.07,251.22,264.27,270.76,270.07,271.32],"h":[279.45,285.3,292.23,295.26,299.29,280.93,268.0,269.85,272.9,268.04,269.13,267.25,269.08,266.47,259.52,260.49,264.77,253.65,250.92,251.1,251.8,243.79,240.66,240.5,233.97,226.74,217.58,232.13,240.82,238.98,238.92,239.0,244.38,257.48,260.51,261.18,259.08,258.0,255.39,252.81,256.52,274.85,278.39,274.98,276.71],"l":[270.6,276.31,283.57,286.01,289.52,261.2,255.8,254.12,265.0,261.75,255.3,258.23,263.78,260.25,250.49,252.0,253.11,242.76,245.01,241.9,243.0,238.02,233.75,232.61,225.38,218.83,212.36,220.58,229.55,229.29,228.18,230.35,235.35,237.77,250.59,255.05,242.01,244.86,245.06,243.27,246.67,260.61,266.6,268.1,270.42],"c":[277.9,281.38,290.38,293.34,291.26,262.9,260.02,269.06,265.28,264.35,255.71,266.44,267.43,261.07,254.11,259.32,253.86,251.45,249.7,242.19,245.34,242.65,239.76,232.96,225.6,219.22,215.49,231.28,233.19,236.86,230.04,238.59,238.82,257.18,256.9,258.08,245.01,256.49,251.92,251.49,248.5,273.58,267.48,271.3,276.04],"res":278.39,"sup":212.36,"a":2,"k":10,"hit":246.38,"fwd":246.38,"pct":-10.74,"ma":{"5":[272.74,274.13,278.29,283.0,286.85,283.85,279.58,275.32,269.7,264.32,262.88,264.17,263.84,263.0,260.95,261.67,259.16,255.96,253.69,251.3,248.51,246.27,243.93,240.58,237.26,232.04,226.61,224.91,224.96,227.21,229.37,233.99,235.5,240.3,244.31,249.91,251.2,254.73,253.68,252.6,250.68,256.4,258.59,262.47,267.38],"20":[264.88,266.11,267.84,269.48,270.32,270.49,270.26,270.88,272.09,272.8,272.78,273.22,273.51,272.57,271.15,270.29,269.26,268.35,267.35,265.86,264.23,262.29,259.76,256.74,253.46,251.28,249.05,247.16,245.56,244.18,242.9,241.51,240.07,239.88,240.02,239.96,239.52,239.77,239.88,240.34,240.5,242.05,243.43,245.35,247.87],"60":[212.21,213.83,215.66,217.83,219.93,221.6,223.26,225.18,226.93,228.6,230.16,231.93,233.71,235.38,236.78,238.24,239.65,241.03,242.33,243.56,244.88,246.15,247.25,248.18,248.94,249.44,249.94,250.75,251.56,252.29,252.77,253.34,253.87,254.59,255.24,255.85,256.19,256.56,256.68,256.71,256.54,256.82,257.01,257.19,257.22],"120":[199.8,201.03,202.25,203.5,204.72,205.57,206.26,207.11,207.88,208.57,209.13,209.77,210.38,210.91,211.35,211.78,212.26,212.73,213.07,213.3,213.66,213.95,214.3,214.57,214.77,214.95,215.02,215.23,215.48,215.87,216.14,216.51,216.94,217.56,218.26,218.97,219.56,220.17,220.76,221.32,221.89,222.64,223.23,223.9,224.59],"240":[210.36,210.3,210.27,210.24,210.17,209.98,209.86,209.77,209.7,209.57,209.44,209.3,209.13,208.94,208.73,208.55,208.37,208.21,208.02,207.79,207.58,207.39,207.2,207.01,206.81,206.56,206.34,206.16,205.95,205.73,205.44,205.16,204.94,204.75,204.56,204.37,204.1,203.88,203.68,203.53,203.41,203.4,203.34,203.27,203.3]}},{"t":"AMZN","d":"2024-07-02","o":[182.75,181.09,181.64,180.85,186.99,186.28,188.92,187.44,188.88,189.16,188.0,183.82,185.97,185.6,183.76,184.34,182.3,183.88,183.66,181.65,179.93,181.7,181.31,178.3,177.7,177.64,180.1,181.75,184.9,184.07,187.06,188.02,186.09,183.08,182.52,183.74,182.91,187.8,189.33,186.81,186.92,195.01,197.73,193.49,197.28],"h":[183.53,182.99,185.15,185.1,187.87,188.75,189.94,188.43,191.7,189.89,188.31,187.72,186.72,187.31,185.3,186.67,183.26,185.22,184.76,182.44,182.24,184.08,181.34,179.21,178.7,179.82,181.5,185.0,186.29,187.23,187.77,188.35,187.67,183.72,185.0,184.29,186.51,189.28,191.0,188.84,194.8,199.84,198.85,198.3,200.43],"l":[179.39,174.8,176.56,179.91,185.42,184.8,187.31,186.39,187.44,186.93,185.36,183.45,182.73,183.46,183.35,183.28,180.75,181.97,180.08,180.3,179.49,181.55,178.36,173.87,175.92,176.44,178.75,181.49,183.36,183.79,184.54,185.43,182.67,182.23,181.22,181.43,182.72,185.86,185.33,185.42,186.26,194.2,192.5,192.82,195.93],"c":[180.96,175.0,179.0,184.72,186.21,188.7,188.76,188.0,189.5,187.48,186.57,187.07,185.99,183.63,184.7,183.54,183.15,183.13,181.05,180.75,182.15,182.02,179.32,176.44,178.34,179.34,181.28,185.0,184.3,187.06,187.23,186.89,183.83,183.66,184.06,182.81,186.1,189.08,185.57,186.34,193.61,197.85,193.25,197.2,200.0],"res":200.43,"sup":176.44,"a":2,"k":10,"hit":187.93,"fwd":187.93,"pct":-6.04,"ma":{"5":[178.08,177.17,177.65,179.86,181.18,182.73,185.48,187.28,188.23,188.49,188.06,187.72,187.32,186.15,185.59,184.99,184.2,183.63,183.11,182.32,182.05,181.82,181.06,180.14,179.65,179.09,178.94,180.08,181.65,183.4,184.97,186.1,185.86,185.73,185.13,184.25,184.09,185.14,185.52,185.98,188.14,190.49,191.32,193.65,196.38],"20":[181.49,181.21,181.04,181.27,181.33,181.51,181.66,181.76,181.78,181.85,182.0,182.19,182.42,182.64,183.15,183.46,183.64,183.97,184.34,184.4,184.45,184.81,184.82,184.41,184.01,183.55,183.17,183.02,182.76,182.74,182.77,182.77,182.66,182.66,182.63,182.59,182.74,183.04,183.26,183.54,184.11,184.91,185.6,186.64,187.72],"60":[176.8,176.85,177.0,177.26,177.52,177.83,178.07,178.33,178.68,178.96,179.24,179.53,179.84,180.09,180.26,180.41,180.55,180.71,180.84,180.9,180.97,181.04,181.13,181.18,181.2,181.27,181.43,181.59,181.71,181.85,182.07,182.27,182.41,182.5,182.6,182.66,182.77,182.95,183.04,183.14,183.35,183.64,183.82,184.11,184.36],"120":[163.24,163.53,163.84,164.19,164.57,164.95,165.33,165.68,166.07,166.44,166.79,167.13,167.48,167.79,168.1,168.4,168.7,169.01,169.3,169.58,169.89,170.18,170.47,170.72,170.98,171.26,171.54,171.84,172.15,172.46,172.73,173.01,173.27,173.52,173.78,174.02,174.29,174.59,174.87,175.18,175.55,176.0,176.4,176.8,177.2],"240":[146.7,146.95,147.22,147.5,147.79,148.1,148.4,148.7,149.01,149.29,149.56,149.84,150.1,150.35,150.6,150.83,151.09,151.34,151.58,151.8,152.03,152.27,152.48,152.7,152.91,153.14,153.35,153.59,153.82,154.07,154.31,154.55,154.78,155.0,155.22,155.45,155.68,155.94,156.18,156.41,156.66,156.92,157.17,157.44,157.71]}},{"t":"JPM","d":"2026-11-11","o":[353.51,358.32,354.23,351.0,353.38,352.25,347.89,353.67,352.0,337.61,338.12,340.77,341.83,337.0,334.89,328.75,334.0,333.31,332.73,327.2,327.25,331.2,334.3,339.97,327.17,337.25,339.45,339.22,333.97,337.12,332.28,333.0,334.0,337.04,337.38,344.51,345.29,340.94,340.0,346.0,358.64,333.15,339.0,343.96,342.89],"h":[354.22,360.05,355.28,354.7,355.6,353.49,349.67,354.5,352.1,341.44,339.37,343.31,342.0,338.75,336.34,333.58,334.85,333.75,333.79,329.87,332.31,333.54,336.34,344.36,336.2,337.25,344.4,341.01,339.86,337.12,336.62,335.14,336.49,337.51,340.88,345.75,345.29,342.43,340.75,352.33,359.8,341.79,343.67,344.85,345.0],"l":[351.12,354.79,347.55,343.07,344.69,345.27,345.01,350.08,337.3,336.98,335.28,338.64,336.3,333.33,330.83,325.87,330.0,330.59,330.93,325.07,325.63,330.58,333.55,331.17,326.4,332.24,337.52,333.22,332.55,332.65,332.26,330.4,333.16,334.5,335.17,342.35,335.12,339.92,335.82,342.21,335.93,333.0,335.0,341.26,340.82],"c":[353.56,356.23,350.13,352.49,348.92,349.31,349.67,352.04,340.0,337.53,338.56,343.06,336.59,334.98,330.83,333.18,332.38,332.38,331.28,329.58,331.42,332.99,334.3,331.43,335.28,335.53,339.72,333.53,335.26,335.19,336.54,331.58,334.04,335.79,339.3,343.58,337.04,340.58,337.98,352.11,337.34,334.49,342.08,342.07,343.39],"res":359.8,"sup":330.4,"a":1,"k":4,"hit":328.74,"fwd":316.74,"pct":-7.76,"ma":{"5":[356.5,355.33,353.63,353.42,352.27,351.42,350.1,350.49,347.99,345.71,343.56,342.24,339.15,338.14,336.8,335.73,333.59,332.75,332.01,331.76,331.41,331.53,331.91,331.94,333.08,333.91,335.25,335.1,335.86,335.85,336.05,334.42,334.52,334.63,335.45,336.86,337.95,339.26,339.7,342.26,341.01,340.5,340.8,341.62,339.87],"20":[357.08,356.74,356.1,355.68,354.96,354.56,354.47,354.49,353.67,352.72,351.82,351.26,350.21,349.16,347.95,346.8,345.32,344.0,342.89,341.63,340.53,339.37,338.57,337.52,336.84,336.15,335.65,334.73,334.49,334.37,334.27,333.7,333.57,333.61,334.03,334.55,334.79,335.2,335.53,336.66,336.96,337.03,337.42,337.95,338.36],"60":[347.91,348.33,348.61,349.06,349.35,349.6,349.87,350.16,350.34,350.47,350.66,350.81,350.85,350.8,350.66,350.7,350.65,350.58,350.53,350.31,350.05,349.88,349.77,349.64,349.48,349.27,349.1,348.77,348.42,348.05,347.91,347.59,347.3,347.02,346.71,346.45,346.13,345.85,345.48,345.32,344.86,344.38,344.03,343.72,343.39],"120":[326.13,326.71,327.21,327.71,328.16,328.64,329.2,329.76,330.15,330.5,330.86,331.26,331.59,331.81,331.98,332.18,332.33,332.51,332.72,332.89,333.06,333.19,333.37,333.53,333.72,333.95,334.18,334.37,334.58,334.77,334.97,335.17,335.37,335.55,335.82,336.17,336.48,336.77,337.09,337.52,337.85,338.13,338.52,338.85,339.19],"240":[317.05,317.22,317.37,317.52,317.68,317.85,318.02,318.2,318.33,318.47,318.61,318.78,318.9,319.04,319.15,319.29,319.44,319.56,319.7,319.85,320.0,320.14,320.27,320.37,320.5,320.61,320.73,320.83,320.94,321.03,321.13,321.2,321.27,321.36,321.44,321.58,321.72,321.88,322.05,322.25,322.41,322.56,322.75,322.91,323.06]}},{"t":"COST","d":"2024-12-20","o":[885.76,889.0,890.98,896.02,901.5,895.65,895.99,890.0,886.38,877.2,874.27,881.34,888.0,898.28,898.62,914.0,943.8,935.95,930.0,927.0,917.74,910.64,928.0,925.08,935.0,962.74,975.0,964.0,971.46,968.09,971.36,974.69,982.0,986.66,982.26,997.01,989.73,995.0,1001.68,981.0,989.05,994.0,982.0,974.51,949.39],"h":[890.61,891.4,894.89,905.68,903.5,901.62,895.99,891.17,886.57,877.65,879.41,887.0,895.58,899.9,919.48,962.0,951.28,939.56,937.59,931.15,920.55,925.94,934.0,928.8,958.49,976.3,975.0,974.37,972.29,973.27,976.5,983.0,991.15,990.13,997.71,997.01,994.99,1007.8,1002.47,1006.68,1008.25,996.92,985.6,974.64,961.94],"l":[883.75,883.7,884.31,894.99,888.26,890.0,890.0,874.09,877.37,868.65,867.34,876.73,886.8,886.28,894.37,913.75,931.44,927.0,923.2,922.17,905.56,907.11,916.36,916.5,930.0,958.52,949.69,960.89,958.59,962.47,964.76,970.76,977.55,978.2,982.26,980.5,985.88,993.59,987.21,965.73,986.37,980.76,964.0,953.51,943.05],"c":[889.56,886.77,893.49,899.17,893.42,891.22,890.96,886.99,879.09,874.18,877.31,886.07,890.17,899.25,913.93,943.8,932.88,932.38,933.73,923.89,907.07,919.51,930.15,928.08,955.65,964.01,960.89,971.5,961.55,971.88,975.0,982.15,990.92,982.26,992.61,987.86,993.4,994.69,988.39,989.35,992.87,982.08,964.74,954.8,954.07],"res":1008.25,"sup":943.05,"a":1,"k":1,"hit":937.0,"fwd":921.37,"pct":-3.43,"ma":{"5":[889.32,888.72,888.5,890.86,892.48,892.81,893.65,892.35,888.34,884.49,881.71,880.73,881.36,885.4,893.35,906.64,916.01,924.45,931.34,933.34,925.99,923.32,922.87,921.74,928.09,939.48,947.76,956.03,962.72,965.97,968.16,972.42,976.3,980.44,984.59,987.16,989.41,990.16,991.39,990.74,991.74,989.48,983.49,976.77,969.71],"20":[890.88,889.37,888.97,888.5,888.1,888.38,888.6,889.08,889.11,889.04,888.75,889.37,889.36,888.87,889.88,892.62,894.78,896.67,898.98,900.91,901.79,903.43,905.26,906.7,909.82,913.45,916.95,921.18,925.3,930.18,935.07,939.87,944.91,949.06,953.0,955.2,958.22,961.34,964.07,967.35,971.64,974.76,976.49,977.83,977.75],"60":[876.64,877.79,879.09,880.58,881.77,883.0,884.15,885.57,886.61,887.67,888.3,888.82,889.27,889.84,890.69,891.8,892.84,893.84,894.8,895.51,896.0,896.67,897.3,897.62,898.74,900.03,901.18,902.73,903.92,905.35,906.99,908.42,910.03,911.39,912.68,913.88,915.31,916.93,918.53,920.0,921.44,922.52,923.57,924.35,925.22],"120":[850.34,851.7,853.13,854.52,855.76,856.89,857.88,858.91,859.75,860.47,861.32,862.23,863.08,863.97,864.95,866.21,867.31,868.4,869.54,870.49,871.28,872.22,873.17,874.16,875.33,876.47,877.52,878.6,879.56,880.59,881.64,882.76,883.97,885.02,886.06,887.04,888.13,889.35,890.52,891.63,892.77,893.86,894.82,895.73,896.52],"240":[766.63,767.95,769.3,770.68,772.05,773.36,774.67,775.9,777.08,778.31,779.56,780.83,782.1,783.4,784.74,786.19,787.61,789.04,790.46,791.83,793.11,794.42,795.77,797.09,798.52,799.94,801.32,802.69,804.07,805.38,806.6,807.87,809.24,810.57,811.9,813.21,814.57,815.95,817.32,818.73,820.18,821.57,822.86,824.08,825.27]}},{"t":"LLY","d":"2023-06-20","o":[375.0,373.0,370.55,371.39,378.01,385.24,385.05,381.12,391.26,398.0,397.26,407.0,415.03,431.45,428.1,426.2,431.77,426.06,436.7,440.16,435.37,434.2,438.8,436.51,439.0,444.31,432.92,424.0,426.38,424.9,423.79,427.0,430.27,439.96,443.0,447.83,440.2,435.88,449.3,446.15,443.67,444.29,448.0,455.8,445.86],"h":[375.9,374.26,371.28,376.06,386.27,387.05,390.48,381.5,398.53,404.31,407.35,411.54,434.2,432.7,431.27,435.0,435.6,438.39,436.85,445.54,436.0,438.48,438.95,439.52,447.51,454.95,435.89,428.96,428.2,431.67,428.73,430.56,436.79,444.7,447.8,448.87,446.69,447.47,449.3,446.99,447.4,448.78,456.58,456.98,454.88],"l":[371.16,369.66,367.35,369.76,378.0,381.63,384.0,370.68,380.77,392.51,392.26,399.26,414.31,425.22,424.56,423.0,428.05,426.06,431.12,434.42,430.67,430.66,432.73,433.59,439.0,432.39,421.51,420.26,419.8,423.67,422.06,424.01,428.13,436.78,441.71,440.02,435.68,432.34,442.6,438.68,442.25,443.54,447.69,447.5,445.11],"c":[372.35,369.91,370.47,374.81,385.24,383.35,384.84,376.27,390.35,395.86,405.81,404.2,431.19,428.44,427.81,432.72,428.38,435.92,435.55,434.43,434.51,436.65,437.47,437.89,442.38,433.99,423.21,425.77,427.31,425.79,427.24,429.46,436.49,442.33,444.26,443.07,436.37,445.66,446.04,445.31,445.72,447.72,453.93,447.71,451.95],"res":456.98,"sup":419.8,"a":0,"k":2,"hit":462.26,"fwd":465.7,"pct":3.04,"ma":{"5":[371.06,372.24,372.52,372.45,374.56,376.76,379.74,380.9,384.01,386.13,390.63,394.5,405.48,413.1,419.49,424.87,429.71,430.65,432.08,433.4,433.76,435.41,435.72,436.19,437.78,437.68,434.99,432.65,430.53,427.21,425.86,427.11,429.26,432.26,435.96,439.12,440.5,442.34,443.08,443.29,443.82,446.09,447.74,448.08,449.41],"20":[350.74,352.56,354.53,356.72,359.35,361.71,364.22,366.15,368.88,371.64,374.76,377.43,381.26,384.57,387.54,390.83,394.05,397.39,400.41,403.39,406.5,409.84,413.19,416.34,419.2,421.73,423.65,426.13,427.97,429.47,430.54,431.81,432.07,432.76,433.59,434.1,434.5,434.99,435.52,436.06,436.62,437.17,438.0,438.49,438.97],"60":[337.9,338.29,338.76,339.24,339.83,340.42,341.13,341.73,342.5,343.39,344.64,345.72,347.28,348.76,350.21,351.73,353.12,354.54,356.01,357.66,359.47,361.28,363.11,364.92,366.84,368.71,370.49,372.39,374.28,376.13,377.94,379.78,381.88,384.04,386.17,388.3,390.16,392.14,394.08,396.01,397.96,399.86,401.91,403.85,405.84],"120":[349.63,349.82,349.98,350.12,350.36,350.55,350.74,350.94,351.24,351.52,351.92,352.25,352.79,353.33,353.82,354.49,355.1,355.81,356.5,357.12,357.72,358.35,358.99,359.62,360.27,360.84,361.33,361.79,362.26,362.69,363.17,363.68,364.21,364.8,365.5,366.13,366.77,367.46,368.18,368.89,369.62,370.36,371.07,371.76,372.46],"240":[331.58,331.92,332.24,332.58,332.95,333.34,333.76,334.13,334.54,334.97,335.42,335.85,336.41,337.01,337.54,338.08,338.59,339.13,339.64,340.1,340.61,341.13,341.69,342.26,342.84,343.35,343.81,344.32,344.86,345.42,345.99,346.56,347.17,347.81,348.42,348.99,349.5,350.0,350.5,351.03,351.54,352.05,352.59,353.09,353.6]}}];
  QST_PLAN = {
  att: [100, 150, 250, 300, 400, 500, 700],
  task: { check: [120, 30], meet: [150, 40], quiz: [150, 40] },
  clear: [300, 50], quizWin: [250, 80], quizLose: [50, 25],
  promo: { '선임': 500, '책임': 1000, '수석': 2000, '팀장': 3500 }
};
  QST_TUNED = {
  att: [20, 30, 50, 60, 80, 100, 140],
  task: { check: [30, 30], meet: [35, 40], quiz: [35, 40] },
  clear: [70, 50], quizWin: [60, 60], quizLose: [15, 20],
  promo: { '선임': 150, '책임': 300, '수석': 600, '팀장': 1000 }
};
  QV = QST_TUNED;
  QST_TIERS = ['사원', '선임', '책임', '수석', '팀장', '부서장', '실장', '부사장'];
  QST_TRIAL = 3;
  QST_STAKES = [100, 300, 500];
  QST_TOP_MUL = [2.0, 1.2, 0];
  QST_QQQ_MUL = 2.0;
  QST_UI = { tab: 'quest', pick: '', stake: 300, dir: '', qstake: 300, scan: 0 };
  QST_MA = [
  { k: 5, color: '#38BDF8', w: 1.3, a: .85, label: '5' },
  { k: 20, color: '#FBBF24', w: 2.3, a: 1, label: '20' },
  { k: 60, color: '#34D399', w: 1.25, a: .8, label: '60' },
  { k: 120, color: '#A78BFA', w: 1.25, a: .8, label: '120' },
  { k: 240, color: '#F97316', w: 2.85, a: 1, label: '240' }
];
  QST_ANS = ['① 상승 돌파', '② 하락 이탈', '③ 박스권 횡보'];
document.addEventListener('click', function (e) {
  var t = e.target;
  if (!t || !t.closest) return;
  var m = t.closest('#questModal');
  if (!m) return;
  var b;
  if ((b = t.closest('[data-qst-quiz-reload]'))) { e.preventDefault(); qstServerQuizLoad(true); return; }
  if ((b = t.closest('[data-qst-att]'))) { e.preventDefault(); qstAttend(); return; }
  if ((b = t.closest('[data-qst-tab]'))) {
    e.preventDefault();
    QST_UI.tab = b.getAttribute('data-qst-tab');
    var sec = document.getElementById('qstSec' + QST_UI.tab.charAt(0).toUpperCase() + QST_UI.tab.slice(1));
    paintQuest();
    sec = document.getElementById('qstSec' + QST_UI.tab.charAt(0).toUpperCase() + QST_UI.tab.slice(1));
    if (sec && sec.scrollIntoView) { try { sec.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (err) { sec.scrollIntoView(); } }
    return;
  }
  if ((b = t.closest('[data-qst="check"]'))) {
    e.preventDefault(); QST_UI.scan = 1; if(qstDeviceAttendance())qstChartCheckGold(false);else qstTask('check', 1); paintQuest(); return;
  }
  if ((b = t.closest('[data-qst-go]'))) {
    e.preventDefault();
    var go = b.getAttribute('data-qst-go');
    if (go === 'quiz') {
      QST_UI.tab = 'quiz'; paintQuest();
      var qs = document.getElementById('qstSecQuiz');
      if (qs && qs.scrollIntoView) { try { qs.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (err) { qs.scrollIntoView(); } }
      return;
    }
    if (go === 'meet') {
      try { closeRoomEl(document.getElementById('questModal')); } catch (err) {}
      try { openRoom('meet'); } catch (err) {}
      return;
    }
  }
  if ((b = t.closest('[data-qst-claim]'))) {
    e.preventDefault();
    var k = b.getAttribute('data-qst-claim');
    if (k === 'clear') qstClearClaim(); else qstClaim(k);
    return;
  }
  if ((b = t.closest('[data-qst-promo]'))) { e.preventDefault(); qstPromoClaim(b.getAttribute('data-qst-promo')); return; }
  if ((b = t.closest('[data-qst-quiz]'))) { e.preventDefault(); qstQuizAnswer(qstNum(b.getAttribute('data-qst-quiz'))); return; }
  if ((b = t.closest('[data-qst-pick]'))) { e.preventDefault(); QST_UI.pick = b.getAttribute('data-qst-pick'); paintQuest(); return; }
  if ((b = t.closest('[data-qst-stake]'))) { e.preventDefault(); QST_UI.stake = qstNum(b.getAttribute('data-qst-stake')); paintQuest(); return; }
  if ((b = t.closest('[data-qst-qstake]'))) { e.preventDefault(); QST_UI.qstake = qstNum(b.getAttribute('data-qst-qstake')); paintQuest(); return; }
  if ((b = t.closest('[data-qst-dir]'))) { e.preventDefault(); QST_UI.dir = b.getAttribute('data-qst-dir'); paintQuest(); return; }
  if (t.closest('[data-qst-top-go]')) { e.preventDefault(); qstPlaceTop(); return; }
  if (t.closest('[data-qst-qqq-go]')) { e.preventDefault(); qstPlaceQqq(); return; }
});
try {
  var qstSend0 = send;
  send = function (text) {
    if (String(text == null ? '' : text).trim()) { try { qstTask('meet', 1); } catch (e) {} }
    return qstSend0.apply(this, arguments);
  };
} catch (e) {}
try {
  var qstMeetBuild0 = meetBuildCard;
  meetBuildCard = function () {
    var r = qstMeetBuild0.apply(this, arguments);
    if (r) { try { qstTask('meet', 1); } catch (e) {} }
    return r;
  };
} catch (e) {}
  QST_SIM = null;
  QST_SIM_OFF = false;
try {
  var qstOpen0 = openRoom;
  openRoom = function (k) {
    qstRoomReady();
    qstOpen0.apply(this, arguments);
    if (k === 'quest') { try { qstOpenModal(); } catch (e) {} }
  };
} catch (e) {}
qstRoomReady();
(function qstBoot() {
  try { qstState(); } catch (e) {}
  var run = function () {
    try { qstRoomReady(); } catch (e) {}
    try { qstPromoSync(false); } catch (e) {}
    try { qstSettlePred(); } catch (e) {}
    try { qstBadge(); } catch (e) {}
    try { qstPaintManual(); } catch (e) {}
    try {
      var bs = document.querySelector('[data-qst-banner-sub]');
      if (bs) {
        var q = qstState(), n = qstClaimable();
        bs.textContent = '연속 출석 ' + qstAttendanceStatus(q).streak + '일 · 일일 퀘스트 3종 · 🧩 차트 퀴즈 · 🌙 장 예측'
          + (n ? ' · 미수령 ' + n + '건' : '');
      }
    } catch (e) {}
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  setTimeout(run, 900);
  setTimeout(run, 2600);
})();
try {
  window.__CKQ_QUEST = {
    open: function () { try { qstRoomReady(); openRoom('quest'); } catch (e) {} },
    roomReady: qstRoomReady,
    close: function () { try { closeRoomEl(document.getElementById('questModal')); } catch (e) {} },
    paint: paintQuest, state: qstState, attend: qstAttend, claim: qstClaim, clearClaim: qstClearClaim,
    quizAnswer: qstQuizAnswer, quizItem: qstQuizItem, promoClaim: qstPromoClaim, promoSync: qstPromoSync,
    triple: qstNightTriple, placeTop: qstPlaceTop, placeQqq: qstPlaceQqq, settle: qstSettlePred,
    setUI: function (k, v) { QST_UI[k] = v; },
    payPlan: function (which) { QV = (which === 'plan') ? QST_PLAN : QST_TUNED; paintQuest(); },
    get QV() { return QV; }, get QST_SIM() { return QST_SIM; },
    claimable: qstClaimable, tierOf: function (v) { return tierOf(v); },
    manual: qstManualHTML, paintManual: qstPaintManual,
    markTask: function (k) { qstTask(k, 1); paintQuest(); },
    earn: function () { return hqNum(SHOP.earn); }, xp: function () { return hqNum(SHOP.myXpBonus); },
    balance: shopBalance, rank: myRank, reset: function () { delete SHOP.quest; paintQuest(); },
    nightTriple: qstNightTriple, livePct: qstLivePct, marketAsOf: qstMarketAsOf,
    sim: function (days) { var r = runFullSim(days || 40); return r; },
    simOff: function (v) { QST_SIM_OFF = !!v; },
    simTryOff: function () { QST_SIM_OFF = true; try { return runFullSim(40); } finally { QST_SIM_OFF = false; } }
  };
} catch (e) {}
try {
    window.__CK4 = {
      insQuote: insQuote, insBuy: insBuy, insSettle: insSettle, insState: insState,
      pbRel: pbRel, pbRelLv: pbRelLv, pbAddRel: pbAddRel, bankLoanRateNow: bankLoanRateNow,
      openVip: openVip, closeVip: closeVip, paintVip: paintVip,
      secHire: secHire, secState: secState, paintSecRoom: paintSecRoom, secBuyUp: secBuyUp,
      advHire: advHire, advState: advState, advCap: advCap, paintAdvRoom: paintAdvRoom,
      fireCrew: fireCrew, hrProposalHTML: hrProposalHTML,
      giftOpen: giftOpen, giftBuy: giftBuy, giftSend: giftSend,
      roomBuy: roomBuy, paintRoomFurn: paintRoomFurn,
      poachConsume: poachConsume, insRuinShield: insRuinShield,
      SEC: SEC, ADV: ADV, GIFTS: GIFTS, ROOM_SEC: ROOM_SEC, ROOM_ADV: ROOM_ADV, SEC_UP: SEC_UP,
      market: ck4Market, marketF: ck4MarketF, recommend: insRecommend,
      openRoom: openRoom, paintBank: paintBank, paintShop: paintShop,
      crewPeople: crewPeople, personById: personById, crewCap: crewCap,
      hqTotalNet: hqTotalNet, bankLimit: bankLimit, shopBalance: shopBalance,
      insMorningHTML: insMorningHTML, extraMorningHTML: extraMorningHTML,
      openVisit: openVisit, vstName: function () { return vstName; }
    };
  } catch (e) {}
  HQ_ROOMS = { guest: 'grModal', company: 'companyModal', shop: 'shopModal', bank: 'bankModal', admin: 'admModal', sec: 'secModal', adv: 'advModal', motors: 'motorsModal', garage: 'garageModal',
    visit: 'visitModal', hall: 'hallModal' };
  HQ_ROOM_STACK = [];
  /* ── 🪜 ✕ · 배경 클릭 · ESC = '직전 부모 창으로' 복귀 (공통 처리) ──────────── */
  function hqOpenLockShop(meeting, nav, trigger) {
    var hasCo = !!SHOP.company;
    openRoom('shop', { nav: nav, trigger: trigger });
    var el = hqRoomEl('shop');
    if (!el || !el.classList.contains('open')) return;
    var toMeet = meeting && hasCo;
    shopViewGo('company', toMeet ? 'meet' : 'office');
    if (!toMeet) shopSumApply(true);
    var body = el.querySelector('.hq-body');
    if (!body) return;
    var target = body.querySelector(toMeet ? '#meetShopSec' : '[data-company-box]');
    if (toMeet) {
      var mine = meetOwnRoom();
      if (mine) Array.prototype.some.call(body.querySelectorAll('[data-mrc]'), function (card) {
        if (card.getAttribute('data-mrc') !== mine.k) return false;
        target = card;
        return true;
      });
    }
    if (target) {
      var tabs = body.querySelector('#shopCat'), sub = body.querySelector('#shopSub');
      body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top
        - (toMeet ? ((tabs ? tabs.offsetHeight : 0) + (sub ? sub.offsetHeight : 0) + 8) : 8);
    }
  }
  function hqRoomCloseWithBack(el) {
    if (!el) return;
    // The bank and its embedded VIP view share a modal. Treat VIP as its own
    // back step, without consuming the room stack or closing the bank.
    if (el.id === 'bankModal' && el.classList.contains('open') &&
        el.querySelector('.hqsheet.vip-on') && typeof closeVip === 'function') {
      closeVip(true);
      return;
    }
    var k = null;
    Object.keys(HQ_ROOMS).forEach(function (x) { if (hqRoomEl(x) === el) k = x; });
    var parent = null;
    while (HQ_ROOM_STACK.length) {
      var p = HQ_ROOM_STACK.pop();
      if (p && p.key !== k && HQ_ROOMS[p.key] && !hqStaffRoomLocked(p.key)) { parent = p; break; }
    }
    if (!parent) { closeRoomEl(el); return; }
    HQ_HIST.switching = true;
    try { closeRoomEl(el); } finally { HQ_HIST.switching = false; }
    openRoom(parent.key, { restore: parent });
  }
  window.__HQ_ROOM_STACK = function () { return HQ_ROOM_STACK.map(function (p) { return p.key; }); };
  HQ_HIST = { armed: false, popping: false, switching: false };
  window.addEventListener('popstate', function () {
    if (!HQ_HIST.armed) return;
    HQ_HIST.armed = false;
    HQ_HIST.popping = true;
    try {
      var confirm = document.getElementById('confirmModal'), detail = document.getElementById('vstModal');
      if (confirm && confirm.classList.contains('open') && typeof closeConfirm === 'function') { closeConfirm(false); return; }
      if (detail && detail.classList.contains('open') && typeof closeVisit === 'function') { closeVisit(); return; }
      var active = null;
      Object.keys(HQ_ROOMS).some(function (k) {
        var el = hqRoomEl(k);
        if (!el || !el.classList.contains('open')) return false;
        active = el;
        return true;
      });
      try { if (typeof setSide === 'function') setSide(false); } catch (e) {}
      if (active) hqRoomCloseWithBack(active);
    } finally {
      HQ_HIST.popping = false;
      hqSyncHist();
    }
  });
document.addEventListener('click', function (e) {
    var op = e.target.closest('[data-room-open]');
    if (op) {
      e.preventDefault();
      var opk = op.getAttribute('data-room-open');
      if (opk === 'shop' && op.hasAttribute('data-lock-shop')) { hqOpenLockShop(true, false, op); return; }
      /* 🏢 내 회사 (#34219) — 회의실 창이 아니라 '내 사무실' 회사 화면을 연다.
         그 화면 안의 🏛️ 내 회의실 버튼이 전용 회의실로 들어간다. */
      if (opk === 'company') {
        try { closeAllRooms(); } catch (e1) {}
        try { HQ_ROOM_STACK.length = 0; } catch (e0b) {}
        var hasCo = false;
        try { hasCo = !!SHOP.company; } catch (e2) {}
        if (!hasCo) { hqToast('🔒 내 회사는 창업 후 열립니다 — 🛍️ 상점에서 회사를 설립해 주세요', 'warn'); try { hqOpenLockShop(false, true, op); } catch (e3) {} return; }
        try { meetView('office'); } catch (e4) {}
        openRoom('company', { nav: true, trigger: op });
        return;
      }
      /* 상단 메인 메뉴에서 직접 열면 스택을 비운다 — ✕ 는 곧바로 메인으로 닫힌다 */
      openRoom(opk, { nav: !!op.closest('nav.mroom, nav.roommenu, .sidenav'), trigger: op });
      return;
    }
    var cl = e.target.closest('[data-room-close]');
    if (cl) { e.preventDefault(); hqRoomCloseWithBack(cl.closest('.hqm')); return; }
    if (e.target.classList && e.target.classList.contains('hqm')) { hqRoomCloseWithBack(e.target); return; }
    if (e.target.closest('[data-adm-off]')) {
      e.preventDefault();
      setAdminMode(false);
      closeRoomEl(hqRoomEl('admin'));
      return;
    }
    if (e.target.closest('[data-side-open]')) {
      e.preventDefault();
      setSide(true);
      return;
    }
    var tb = e.target.closest('[data-try]');
    if (tb) {
      e.preventDefault();
      shopTry(tb.getAttribute('data-try'));
      return;
    }
    var atb = e.target.closest('[data-acctry]');
    if (atb) { e.preventDefault(); shopTryAcc(atb.getAttribute('data-acctry')); return; }
    var stb = e.target.closest('[data-settry]');
    if (stb) { e.preventDefault(); shopTrySet(stb.getAttribute('data-settry')); return; }
    if (e.target.closest('[data-try-reset]')) {
      e.preventDefault();
      shopTryReset();
      return;
    }
    var ab = e.target.closest('[data-adm-bank]');
    if (ab) {
      e.preventDefault();
      if (!shopIsAdmin()) return;
      bankAct(ab.getAttribute('data-adm-bank'), null);
      paintAdminDash();
      return;
    }
  });
document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var any = null;
    Object.keys(HQ_ROOMS).forEach(function (k) {
      var el = hqRoomEl(k);
      if (el && el.classList.contains('open')) any = el;
    });
    var confirm = document.getElementById('confirmModal'), detail = document.getElementById('vstModal');
    if (confirm && confirm.classList.contains('open') && typeof closeConfirm === 'function') { closeConfirm(false); return; }
    if (detail && detail.classList.contains('open') && typeof closeVisit === 'function') { closeVisit(); return; }
    if (any) { try { e.stopPropagation(); } catch (err) {} hqRoomCloseWithBack(any); }
  });
document.addEventListener('click', function (e) {
    var cf = e.target.closest('[data-cf]');
    if (cf) { e.preventDefault(); closeConfirm(cf.getAttribute('data-cf') === 'yes'); return; }
    if (e.target.id === 'confirmModal') { closeConfirm(false); return; }
    var ib = e.target.closest('[data-itembuy]');
    if (ib) { e.preventDefault(); itemBuy(ib.getAttribute('data-itembuy')); return; }
    var ia = e.target.closest('[data-itemadd]');
    if (ia) { e.preventDefault(); equipItem(ia.getAttribute('data-bkcrew'), ia.getAttribute('data-itemadd')); return; }
    var ir = e.target.closest('[data-itemrm]');
    if (ir) { e.preventDefault(); unequipItem(ir.getAttribute('data-bkcrew'), ir.getAttribute('data-itemrm')); return; }
    var xb = e.target.closest('[data-xpbook]');
    if (xb) { e.preventDefault(); openXpBook(xb.getAttribute('data-xpbook')); return; }
    /* 📦 서적 보관함에서 꺼내 쓰기 (2026-12-01 #33137·#33149) */
    var xu = e.target.closest('[data-xpuse]');
    if (xu) { e.preventDefault(); useBagBook(xu.getAttribute('data-xpuse')); return; }
    var xt = e.target.closest('[data-xp-to]');
    if (xt) { e.preventDefault(); xpApplyTo(xt.getAttribute('data-xp-to')); return; }
    if (e.target.closest('[data-xp-close]') || e.target.id === 'xpModal') { closeXpModal(); return; }
    var lock = e.target.closest('[data-dept-auto-lock]');
    if (lock) { e.preventDefault(); toggleDeptAutoLock(lock.getAttribute('data-dept-auto-lock')); return; }
    if (e.target.closest('[data-dept-new]')) { e.preventDefault(); createDept(); return; }
    var rn = e.target.closest('[data-rn]');
    if (rn) { e.preventDefault(); renamePerson(rn.getAttribute('data-rn')); return; }
    var pbOpener=e.target.closest('[data-pb-open]');
    if (pbOpener) { e.preventDefault(); try { openVip(pbOpener); } catch (err) { openPbModal(); } return; }
    if (e.target.closest('[data-pb-close]') || e.target.id === 'pbModal') { closePbModal(); return; }
    var pa = e.target.closest('[data-pb-ask]');
    if (pa) {
      e.preventDefault();
      var quick = pa.getAttribute('data-pb-ask');
      // VIP insurance is handled by the active quote panel, not the separate PB modal.
      if ((quick === 'ins' || quick === 'insq') && pa.closest('#bankModal [data-vip-view]')) return;
      var pm = document.getElementById('pbModal');
      var bm4 = document.getElementById('bankModal');
      var inBank = !!(bm4 && bm4.classList.contains('open'));
      if (!pm || !pm.classList.contains('open')) { if (inBank) { try { openVip(); } catch (err) { openPbModal(); } } else { openPbModal(); } }
      pbAsk(pa.getAttribute('data-pb-ask'));
      return;
    }
    if (e.target.closest('[data-name-edit]')) {
      e.preventDefault();
      showNameBanner(true);
      return;
    }
    if (e.target.closest('[data-nm-go]')) {
      e.preventDefault();
      applyMyName((document.getElementById('nameBannerIn') || {}).value);
      return;
    }
    if (e.target.closest('[data-nb-sex]')) {
      e.preventDefault();
      var sx = e.target.closest('[data-nb-sex]').getAttribute('data-nb-sex');
      NB_LOOK = { sex: sx === 'f' ? 'f' : 'm', fit: NB_LOOK.fit };
      paintNameBannerLooks();
      return;
    }
    if (e.target.closest('[data-nb-look]')) {
      e.preventDefault();
      nbPickLook(e.target.closest('[data-nb-look]').getAttribute('data-nb-look'));
      return;
    }
  });
document.addEventListener('change', function (e) {
    var ds = e.target.closest('[data-dept-sel]');
    if (ds) { setPersonDept(ds.getAttribute('data-dept-sel'), ds.value); paintOfficeTeam(); }
  });
document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'nameBannerIn') {
      e.preventDefault();
      applyMyName(e.target.value);
    }
    if (e.key === 'Escape') {
      try { closeConfirm(false); } catch (x) {}
      try { closePbModal(); } catch (x) {}
      try { closeXpModal(); } catch (x) {}
    }
  });
  NB_LOOK = { sex: 'm', fit: 'black' };
  NB_FITS = [
    { fit: 'black', nm: '블랙 수트' }, { fit: 'navy', nm: '네이비 수트' }, { fit: 'hood', nm: '블랙 후드' }
  ];
  GUEST_WELCOME_KEY = 'ckq.guest.welcomed';
});
