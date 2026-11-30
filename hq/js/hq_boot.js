/* ChoKo QUANT 가상사옥 — 부트 (2026-12-01 연계모듈 분리)
   · 각 기능 모듈(hq_*.js)은 '선언'만 담고, 원본 단일 IIFE 에서 그 구간에 있던 실행문은
     __HQ_BOOT 큐에 담아 둔다.
   · 이 파일이 마지막에 로드되어 큐를 모듈 로드 순서 = 원본 순서 그대로 비운다.
     → 원본처럼 "모든 선언이 준비된 뒤 실행문이 순서대로" 돈다.

   ⚠️ 큐가 돌기 전에는 모듈의 var 값이 아직 비어 있다(선언만 hoisting). 그래서 아래 첫 블록은
      함수 대신 localStorage 키를 직접 읽는다 — 그래야 부팅 첫 순간부터 회장 기기를 알아본다. */
'use strict';

/* 👑 2026-12-01 회장님 지시(#32754·#32883) — 로고 2연속 클릭 → PIN 으로 한 번 인증한 기기
   (ckq.adm.known=1)는 새로고침·재접속 때 남아 있던 옛 '게스트1/게스트2' 이름 때문에 게스트로
   들어가지 않고, 곧바로 '박지훈 회장'으로 들어간다.
   · 게스트 입장(이름) 창이 뜨지 않도록 이름을 미리 되돌려 둔다.
   · 보조 캐릭터 슬롯(ckq.hq.slot ≠ main)은 건드리지 않는다.
   · hq_wallets 서버 쓰기 금지는 그대로 — 회장 행은 어떤 경우에도 올리지 않는다. */
try {
  var _dk = null, _slot = 'main';
  try { _dk = localStorage.getItem('ckq.adm.known'); } catch (e) {}
  try { _slot = localStorage.getItem('ckq.hq.slot') || 'main'; } catch (e) {}
  if (_dk === '1' && _slot === 'main') {
    try { localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {}
    try { localStorage.setItem('ckq.my.name.skip', '1'); } catch (e) {}
  }
} catch (e) {}

(function () {
  var q = window.__HQ_BOOT || [];
  for (var i = 0; i < q.length; i++) q[i]();
  /* 실행문이 모두 돈 뒤 한 번 더 — 이미 그려진 이름·호칭·입력창·관리자 배지를 회장 기준으로 맞춘다 */
  try {
    if (typeof admKnownDevice === 'function' && admKnownDevice()) {
      if (typeof MY_NAME !== 'undefined' && MY_NAME !== '박지훈') {
        try { MY_NAME = '박지훈'; localStorage.setItem('ckq.my.name', '박지훈'); } catch (e) {}
      }
      if (typeof paintAdminMode === 'function') paintAdminMode();
      if (typeof paintMyIdentity === 'function') paintMyIdentity();
      if (typeof paintComposerHint === 'function') paintComposerHint();
      if (typeof paintGrRoom === 'function') paintGrRoom();
      if (typeof render === 'function') render();
    }
  } catch (e) {}
})();
