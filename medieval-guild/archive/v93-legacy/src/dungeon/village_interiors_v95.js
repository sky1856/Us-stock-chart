// village_interiors_v95.js — 《다크 솔트》 v95 「5구역 마을 리모델링 — 전용 실내 3곳(여관 · 대장간 · 보급소)」 (ES 모듈)
// ─────────────────────────────────────────────────────────────────────────
// · 박지훈 님 확정 시안(downloads/village-remodel-5zone-concept-v1.png) 기준:
//   ① 중앙 광장 ② 대장간 거리 ③ 여관 & 모닥불 ④ 시장 & 보급 거리 ⑤ 성문 & 감시탑
// · 실내는 3D 를 새로 만들지 않는 전용 DOM 오버레이(풀블리드 배경 일러스트 + 고딕 패널)다.
//   별도 3D 렌더러·새 3D 드로우콜을 추가하지 않는다. 다만 기존 캔버스·렌더 루프는 마운트 유지되므로
//   실내가 열려 있는 동안에는 일시정지 게이트(ui_pause_gate_v49)가 시뮬레이션 dt 를 0 으로 멈춘다.
//   진입: 마을의 [E]/터치 상호작용(inn_door · smithy_door · supply_door) → open(id)
//   닫기: [나가기] 버튼 · ESC · 브라우저/시스템 뒤로가기(popstate) · prefers-reduced-motion 존중.
// · 데이터(INTERIORS_V95 · VILLAGE_ZONES_V95)는 순수 상수 — town_v45.js(3D 푯말)와 dungeon_ui.js 가 함께 읽는다.
//   DOM 조작은 mountInteriors() 이후에만 일어난다(모듈 import 시점에 document 접근 없음).
// ─────────────────────────────────────────────────────────────────────────

export const MODULE_ID = 'village_interiors_v95';
export const MODULE_VERSION = '95.1.0';
export const INTERIOR_IDS = Object.freeze(['inn', 'smithy', 'supply']);
export const DOOR_FACILITY_IDS = Object.freeze({ inn_door: 'inn', smithy_door: 'smithy', supply_door: 'supply' });
export const FORGE_HOOK_ID = 'forge_system_v1';
export const FORGE_HOOK_EVENT = 'darksalt:forge-system-v1-hook';
export const FADE_MS = 240;

/* ── 5구역 기준표(시안 조감도) — 3D 푯말 라벨과 실내 화면이 같은 이름을 쓴다 ── */
export const VILLAGE_ZONES_V95 = Object.freeze({
  plaza: Object.freeze({
    id: 'plaza', no: 1, icon: '✦', name: '중앙 광장', en: 'CENTRAL PLAZA',
    sign: '중앙 광장', signSub: 'CENTRAL PLAZA',
    desc: '원형 분수대 · 여신 성소 · 중앙 등불 기념비'
  }),
  smithy: Object.freeze({
    id: 'smithy', no: 2, icon: '🔨', name: '대장간 거리', en: 'SMITHY STREET',
    sign: '대장간 거리', signSub: 'SMITHY STREET',
    desc: '화덕 · 모루 · 무기 거치대 · 굴뚝 연기 · 화로 조명'
  }),
  inn: Object.freeze({
    id: 'inn', no: 3, icon: '🏠', name: '여관 & 모닥불', en: 'INN & CAMPFIRE',
    sign: '여관 · 모닥불', signSub: 'INN & CAMPFIRE',
    desc: '아늑한 여관 · 모닥불 · 나무 벤치 · 단서/의뢰 게시판'
  }),
  market: Object.freeze({
    id: 'market', no: 4, icon: '⚖', name: '시장 & 보급 거리', en: 'MARKET & SUPPLY',
    sign: '시장 · 보급 거리', signSub: 'MARKET & SUPPLY',
    desc: '줄무늬 천막 노점 · 나무 상자/오크통 · 잡화점 · 만물상'
  }),
  gate: Object.freeze({
    id: 'gate', no: 5, icon: '⛩', name: '성문 & 감시탑', en: 'GATE & WATCH',
    sign: '성문 · 감시탑', signSub: 'GATE & WATCH',
    desc: '묵직한 성문 · 횃불 · 돌다리 길목 안내 표지판'
  })
});

/* ── 실내 3곳 데이터 ── */
export const INTERIORS_V95 = Object.freeze({
  inn: Object.freeze({
    id: 'inn', no: '03', icon: '🏠', zone: '여관 & 모닥불', zoneEn: 'INN & CAMPFIRE',
    name: '여관 「잿빛 멧돼지」', en: 'THE ASHEN BOAR INN',
    image: './assets/interiors/inn_v95.webp',
    tagline: '벽난로의 온기가 손끝까지 번지는 밤',
    desc: '아르덴 성의 여행자와 용병들이 불을 쬐러 모이는 2층 여관입니다. 불을 지피고 잠시 눈을 붙이면 파티의 체력과 마나가 회복되고 물약이 보충됩니다.',
    features: Object.freeze([
      Object.freeze({ icon: '🔥', label: '벽난로', text: '장작이 넉넉히 쌓여 있다' }),
      Object.freeze({ icon: '🍻', label: '나무 테이블', text: '촛불과 나무 잔이 놓인 긴 상' }),
      Object.freeze({ icon: '🏮', label: '호박빛 조명', text: '철제 랜턴이 천장에 매달려 있다' }),
      Object.freeze({ icon: '🛏', label: '2층 침실', text: '다락 침상에서 하룻밤을 쉴 수 있다' })
    ]),
    panelTitle: '🔥 벽난로 곁의 소문',
    panelKind: 'rumors',
    rumors: Object.freeze([
      Object.freeze({ who: '여관 주인 · 마르타', role: '잿빛 멧돼지', line: '오늘 밤 장작은 넉넉해요. 길을 나설 영웅은 따뜻하게 재워 드릴게요.' }),
      Object.freeze({ who: '코르반', role: '은빛 길드 · 전위 탱커', line: '대장간 거리의 화덕이 밤새 꺼지지 않는다. 저 안쪽에서 무언가를 벼리는 중이지.' }),
      Object.freeze({ who: '리아', role: '소문상 · 원거리 은신 단검', line: '보급소의 지도 잉크가 잘 팔려. 잿빛 성문 너머 지형이 바뀌었다는 소문이거든.' })
    ]),
    action: Object.freeze({ id: 'rest', label: '🔥 시간대 휴식', hint: '체력·마나 회복 · 물약 보충' }),
    actionDone: '불을 지피고 잠시 눈을 붙였다 — 파티 체력·마나 회복 · 물약 보충',
    actionFailed: '⚠ 휴식하지 못했습니다 — 지금은 쉴 수 없습니다.',
    hint: 'E/터치: 여관 들어가기 — 벽난로 · 시간대 휴식'
  }),
  smithy: Object.freeze({
    id: 'smithy', no: '02', icon: '🔨', zone: '대장간 거리', zoneEn: 'SMITHY STREET',
    name: '대장간 — 브란의 화덕', en: 'BRAN\'S FORGE',
    image: './assets/interiors/smithy_v95.webp',
    tagline: '쇠가 달궈지는 냄새와 메아리치는 망치 소리',
    desc: '아르덴 성의 모든 칼날이 이 화덕 앞에서 태어납니다. 모루와 담금통, 벽에 걸린 무기 선반이 한눈에 들어옵니다.',
    features: Object.freeze([
      Object.freeze({ icon: '🔥', label: '화덕 불꽃', text: '숯이 이글거리며 불티가 튄다' }),
      Object.freeze({ icon: '⚒', label: '모루', text: '참나무 토막 위 검은 모루' }),
      Object.freeze({ icon: '🗡', label: '무기 선반', text: '장검 · 손도끼 · 철퇴가 정렬돼 있다' }),
      Object.freeze({ icon: '🪣', label: '담금통', text: '뜨거운 쇠를 식히는 물이 김을 낸다' })
    ]),
    panelTitle: '🔨 대장장이 브란의 한 마디',
    panelKind: 'smithy',
    quote: '쇠는 거짓말을 안 해. 손이 뜨거우면 칼도 제대로 서지.',
    quoteWho: '브란 · 아르덴 성 대장장이',
    forgeNote: '단조 미리보기(연결 전) — 화덕 온도 980℃ · 모루 · 담금통 · 무기 선반이 준비되어 있습니다. 정식 단조 시스템(forge_system_v1) 연결 대기 — #707 검증 후 연동됩니다.',
    action: Object.freeze({ id: 'forge', label: '🔨 단조 준비 (미리보기)', hint: 'forge_system_v1 연결 대기 · #707 검증 후 연동' }),
    actionDone: '단조 준비 미리보기 훅(forge_system_v1)을 호출했습니다 — 정식 단조는 #707 검증 후 연결됩니다.',
    todo: Object.freeze([
      '재료 — 철광석 · 단조 숫돌',
      '설비 — 화덕 화력 · 모루 · 담금통',
      '결과 — 무기 강화 · 장비 재단조 (forge_system_v1 · 연결 대기)'
    ]),
    hint: 'E/터치: 대장간 들어가기 — 화덕 · 모루 · 무기 선반'
  }),
  supply: Object.freeze({
    id: 'supply', no: '04', icon: '🎒', zone: '시장 & 보급 거리', zoneEn: 'MARKET & SUPPLY',
    name: '잡화점 · 만물상', en: 'GENERAL SUPPLY',
    image: './assets/interiors/supply_v95.webp',
    tagline: '여행자가 잊지 말아야 할 것들',
    desc: '천막 조명 아래 선반마다 등불 기름과 붕대, 식량, 장작, 숫돌, 지도 잉크가 가지런히 놓여 있습니다. 잿빛 성문 너머로 떠나기 전 꼭 들러야 할 곳입니다.',
    features: Object.freeze([
      Object.freeze({ icon: '🏮', label: '천막 조명', text: '따뜻한 호박빛 랜턴이 선반을 비춘다' }),
      Object.freeze({ icon: '🧺', label: '나무 선반', text: '항아리 · 말린 약초 · 등불 기름' }),
      Object.freeze({ icon: '🧾', label: '저울과 장부', text: '상인이 은화를 세는 카운터' })
    ]),
    panelTitle: '🎒 여행 소모품 6종',
    panelKind: 'supply',
    goods: Object.freeze([
      Object.freeze({ icon: '🪔', name: '등불 기름', desc: '묘역과 성벽 길의 횃불·등불 연료' }),
      Object.freeze({ icon: '🩹', name: '붕대', desc: '출혈·부상 응급 처치에 쓰는 아마포' }),
      Object.freeze({ icon: '🥖', name: '여행 식량', desc: '캠프 휴식 때 회복을 돕는 건빵과 육포' }),
      Object.freeze({ icon: '🪵', name: '야영 장작', desc: '야외 모닥불을 피우는 마른 참나무' }),
      Object.freeze({ icon: '🪨', name: '단조 숫돌', desc: '무기 날을 갈아 내구를 보충하는 연마석' }),
      Object.freeze({ icon: '🖋', name: '지도 잉크', desc: '미지의 길목과 웨이포인트를 기록하는 잉크' })
    ]),
    supplyNote: '보급소 거래는 길드 보급소(⚖)에서 — 상단 [모험] 탭의 길드 원정 지도에서 이용하세요.',
    action: Object.freeze({ id: 'leave', label: '나가기', hint: '시장 거리로 돌아갑니다' }),
    hint: 'E/터치: 보급소 들어가기 — 잡화점 · 만물상'
  })
});

export function getInterior(id) {
  return (typeof id === 'string' && Object.prototype.hasOwnProperty.call(INTERIORS_V95, id)) ? INTERIORS_V95[id] : null;
}
export function interiorIds() { return INTERIOR_IDS.slice(); }

/* ── DOM 오버레이 ───────────────────────────────────────────────────────── */
const STYLE_ID = 'vi95Style';
const HIGHER_OVERLAY_IDS = Object.freeze(['dgCutscene', 'a1v48Modal', 'a1v48Cut', 'sheet']);
const INERT_EXEMPT_IDS = Object.freeze({ dgCutscene: 1, a1v48Modal: 1, a1v48Cut: 1 });
const FOCUSABLE_SEL = 'button, [href], input, select, textarea, [tabindex]';

let _doc = null;
let _win = null;
let _rootEl = null;
let _stageEl = null;
let _openId = null;
let _active = false;          // 열림 또는 240ms 페이드아웃 중 — 입력 차단 · 일시정지 유지
let _token = null;            // 열림 1회당 고유 modal token(history.state.vi95Token)
let _tokenSeq = 0;
let _pendingBackToken = null; // close() 가 history.back() 을 예약한 token — 늦은 popstate 흡수용
let _deferredPush = null;     // back 예약 중 새로 열린 실내의 marker — popstate 착지 후 push
let _hideTimer = 0;
let _statusTimer = 0;
let _actionPending = false;
let _restGen = 0;             // 휴식 요청 소유 세대(단조 증가) — 늦게 끝난 이전 요청이 새 잠금을 풀지 못하게
let _openRunId = null;        // 실내를 연 마을 run.id — history forward 복원 시 같은 마을 run 인지 확인
let _lastFocus = null;
let _inertRecords = [];
let _listenersOn = false;
let _opts = {};

const CSS = `
#vi95Root.vi95-root{position:absolute; inset:0; z-index:34; pointer-events:auto; color:#efe2c6; font-family:var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); user-select:none; -webkit-user-select:none; opacity:0; transition:opacity .24s ease;}
#vi95Root.vi95-root, #vi95Root.vi95-root *{box-sizing:border-box;}
#vi95Root.vi95-root.is-open{opacity:1;}
#vi95Root.vi95-root.is-closing{pointer-events:none;}
#vi95Root.vi95-root[hidden]{display:none!important;}
#vi95Root .vi95-stage{position:absolute; inset:0; overflow:hidden; background:#0a0806;}
#vi95Root .vi95-bg{position:absolute; inset:0; width:100%; height:100%; object-fit:cover; object-position:center; filter:saturate(1.02) brightness(1.02); transform:scale(1.015); pointer-events:none;}
#vi95Root .vi95-shade{position:absolute; inset:0; pointer-events:none; background:linear-gradient(90deg, rgba(8,6,4,.62) 0%, rgba(8,6,4,.30) 30%, rgba(8,6,4,.08) 52%, rgba(8,6,4,.55) 100%), linear-gradient(180deg, rgba(6,5,4,.62) 0%, rgba(6,5,4,0) 18%, rgba(6,5,4,0) 72%, rgba(6,5,4,.68) 100%);}
#vi95Root .vi95-vignette{position:absolute; inset:0; pointer-events:none; box-shadow:inset 0 0 110px 14px rgba(0,0,0,.52);}
#vi95Root .vi95-embers{position:absolute; inset:0; pointer-events:none; overflow:hidden;}
#vi95Root .vi95-embers i{position:absolute; bottom:-8px; width:5px; height:5px; border-radius:50%; background:radial-gradient(circle,#ffe0a0 0%,#ff9a3a 45%,rgba(255,120,30,0) 72%); opacity:.0; animation:vi95Ember 7.5s linear infinite;}
@keyframes vi95Ember{0%{transform:translate3d(0,0,0); opacity:0} 12%{opacity:.85} 70%{opacity:.55} 100%{transform:translate3d(34px,-72vh,0); opacity:0}}

#vi95Root .vi95-head{position:absolute; left:0; right:0; top:env(safe-area-inset-top, 0px); display:flex; align-items:flex-start; gap:14px; padding:16px calc(22px + env(safe-area-inset-right, 0px)) 8px calc(22px + env(safe-area-inset-left, 0px)); pointer-events:none;}
#vi95Root .vi95-head > *{pointer-events:auto;}
#vi95Root .vi95-back{display:inline-flex; align-items:center; gap:7px; height:36px; padding:0 14px; border:1px solid #8a6a34; border-radius:4px; background:linear-gradient(180deg, rgba(42,30,16,.94), rgba(16,12,8,.94)); color:#ffe2a8; font:700 13px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif; cursor:pointer; box-shadow:0 4px 14px rgba(0,0,0,.5);}
#vi95Root .vi95-back:hover{border-color:#e0b354; color:#fff; background:linear-gradient(180deg, rgba(66,46,20,.96), rgba(24,16,10,.96));}
#vi95Root .vi95-back kbd{font:700 9.5px/1 monospace; border:1px solid #6a5a3a; border-radius:2px; padding:2px 4px; color:#cbb283; background:rgba(8,6,4,.7);}
#vi95Root .vi95-title{flex:1; min-width:0; padding-top:1px;}
#vi95Root .vi95-zone{display:inline-flex; align-items:center; gap:6px; font:700 11px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif; letter-spacing:.16em; color:#e5c07a; text-shadow:0 1px 3px #000; text-transform:uppercase;}
#vi95Root .vi95-title h2{margin:4px 0 2px; font:800 clamp(20px,2.6vw,30px)/1.12 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); letter-spacing:.02em; color:#ffe9c2; text-shadow:0 2px 8px rgba(0,0,0,.85), 0 0 22px rgba(255,170,70,.16); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;}
#vi95Root .vi95-en{margin:0; font:600 10.5px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif; letter-spacing:.26em; color:#b79b6c; text-shadow:0 1px 2px #000;}
#vi95Root .vi95-badge{align-self:flex-start; margin-top:2px; padding:5px 10px; border:1px solid #6a5a3a; border-radius:3px; background:rgba(14,11,8,.82); font:700 10px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif; letter-spacing:.14em; color:#d8bd86; white-space:nowrap;}

#vi95Root .vi95-body{position:absolute; left:calc(22px + env(safe-area-inset-left, 0px)); right:calc(22px + env(safe-area-inset-right, 0px)); top:calc(96px + env(safe-area-inset-top, 0px)); bottom:calc(76px + env(safe-area-inset-bottom, 0px)); display:flex; align-items:flex-end; justify-content:space-between; gap:18px; pointer-events:none; min-height:0;}
#vi95Root .vi95-body > *{pointer-events:auto;}
#vi95Root .vi95-left{max-width:min(46%, 560px); display:flex; flex-direction:column; gap:9px; padding-bottom:4px; min-width:0;}
#vi95Root .vi95-tagline{margin:0; font:700 clamp(13px,1.5vw,17px)/1.4 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); color:#ffe0ac; text-shadow:0 2px 6px #000; letter-spacing:.01em;}
#vi95Root .vi95-desc{margin:0; font:500 clamp(11px,1.05vw,13px)/1.62 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#d8cbb0; text-shadow:0 1px 3px #000; max-width:52ch;}
#vi95Root .vi95-features{list-style:none; margin:4px 0 0; padding:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px 8px;}
#vi95Root .vi95-features li{display:flex; align-items:center; gap:7px; min-width:0; padding:5px 8px; border:1px solid rgba(120,96,56,.55); border-radius:3px; background:linear-gradient(180deg, rgba(22,17,11,.86), rgba(10,8,6,.86)); box-shadow:0 2px 8px rgba(0,0,0,.35);}
#vi95Root .vi95-features i{font-style:normal; font-size:15px; line-height:1; color:#ffcf8a;}
#vi95Root .vi95-features b{display:block; font:700 11.5px/1.25 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); color:#f6e0b4; white-space:nowrap;}
#vi95Root .vi95-features small{display:block; font:500 9.5px/1.3 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#a99a80; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}

#vi95Root .vi95-panel{width:min(430px, 44vw); max-height:100%; overflow-y:auto; padding:14px 16px 13px; border:1px solid #6d5a36; border-radius:5px; background:linear-gradient(180deg, rgba(20,15,10,.93), rgba(9,7,6,.94)); box-shadow:0 14px 38px rgba(0,0,0,.62), inset 0 0 0 1px rgba(224,179,84,.12), inset 0 0 26px rgba(0,0,0,.42); backdrop-filter:blur(2px); scrollbar-width:thin; scrollbar-color:#5a4a2c transparent;}
#vi95Root .vi95-panel h3{margin:0 0 9px; padding-bottom:7px; border-bottom:1px solid rgba(160,130,74,.38); font:800 15px/1.25 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); color:#ffe0a4; letter-spacing:.02em;}
#vi95Root .vi95-rumor{display:flex; flex-direction:column; gap:2px; padding:8px 9px; margin-top:7px; border-left:2px solid #b08a4a; background:linear-gradient(90deg, rgba(64,46,22,.42), rgba(20,14,8,.12)); border-radius:0 3px 3px 0;}
#vi95Root .vi95-rumor b{font:700 11.5px/1.2 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#f2d49a;}
#vi95Root .vi95-rumor em{font:600 9.5px/1.2 "Noto Sans KR","Noto Sans CJK KR",sans-serif; font-style:normal; color:#a08c6a; letter-spacing:.03em;}
#vi95Root .vi95-rumor p{margin:3px 0 0; font:500 11.5px/1.5 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#e4d8be;}
#vi95Root .vi95-quote{margin:2px 0 8px; padding:10px 11px; border-left:3px solid #c9963e; background:linear-gradient(90deg, rgba(84,54,20,.48), rgba(24,16,8,.10)); border-radius:0 3px 3px 0;}
#vi95Root .vi95-quote p{margin:0; font:700 13px/1.5 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); color:#ffe3b2;}
#vi95Root .vi95-quote span{display:block; margin-top:5px; font:600 10px/1.2 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#b59b6f;}
#vi95Root .vi95-note{margin:8px 0 0; padding:8px 9px; border:1px dashed rgba(160,130,74,.5); border-radius:3px; font:500 10.5px/1.5 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#cdbb95; background:rgba(40,30,16,.35);}
#vi95Root .vi95-todo{list-style:none; margin:8px 0 0; padding:0; display:flex; flex-direction:column; gap:4px;}
#vi95Root .vi95-todo li{font:500 10.5px/1.35 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#d6c5a3; padding-left:12px; position:relative;}
#vi95Root .vi95-todo li::before{content:'◆'; position:absolute; left:0; top:0; font-size:7px; color:#c9963e; line-height:1.9;}
#vi95Root .vi95-goods{list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px;}
#vi95Root .vi95-goods li{display:flex; align-items:flex-start; gap:7px; padding:7px 8px; border:1px solid rgba(120,96,56,.45); border-radius:3px; background:linear-gradient(180deg, rgba(30,23,14,.72), rgba(12,9,6,.72)); min-width:0;}
#vi95Root .vi95-goods i{font-style:normal; font-size:17px; line-height:1.1; flex:none;}
#vi95Root .vi95-goods b{display:block; font:700 11.5px/1.25 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); color:#f7e1b6; white-space:nowrap;}
#vi95Root .vi95-goods small{display:block; margin-top:2px; font:500 9.5px/1.38 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#b3a386;}

#vi95Root .vi95-foot{position:absolute; left:calc(22px + env(safe-area-inset-left, 0px)); right:calc(22px + env(safe-area-inset-right, 0px)); bottom:calc(16px + env(safe-area-inset-bottom, 0px)); display:flex; align-items:center; justify-content:space-between; gap:14px; pointer-events:none;}
#vi95Root .vi95-foot > *{pointer-events:auto;}
#vi95Root .vi95-status{flex:1; min-width:0; font:600 11.5px/1.4 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#ffe0a0; text-shadow:0 1px 3px #000; opacity:0; transition:opacity .2s ease; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;}
#vi95Root .vi95-status.is-on{opacity:1;}
#vi95Root .vi95-status.is-err{color:#ff9b7a;}
#vi95Root .vi95-actions{display:flex; align-items:center; gap:9px;}
#vi95Root .vi95-btn{height:40px; padding:0 20px; border-radius:4px; border:1px solid #8a6a34; background:linear-gradient(180deg,#3c2812,#1a1008); color:#ffe2a8; font:800 13.5px/1 var(--dg-serif,"Noto Serif KR","Noto Serif CJK KR",serif); letter-spacing:.02em; cursor:pointer; box-shadow:0 5px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,220,170,.14); white-space:nowrap;}
#vi95Root .vi95-btn small{display:inline-block; margin-left:8px; font:600 10px/1 "Noto Sans KR","Noto Sans CJK KR",sans-serif; color:#c9ae7c;}
#vi95Root .vi95-btn.primary{border-color:#e0b354; background:radial-gradient(circle at 36% 26%, #b8481e, #5a1c0c 55%, #2a0c04); color:#fff0d0; box-shadow:0 0 20px rgba(255,130,40,.28), 0 5px 16px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,220,170,.22);}
#vi95Root .vi95-btn.ghost{background:linear-gradient(180deg, rgba(34,30,26,.92), rgba(14,12,10,.92)); color:#e6d6b6;}
#vi95Root .vi95-btn:hover{border-color:#ffd98a; color:#fff;}
#vi95Root .vi95-btn[disabled]{opacity:.55; cursor:wait; filter:grayscale(.2);}
#vi95Root .vi95-btn:focus-visible,#vi95Root .vi95-back:focus-visible{outline:2px solid #ffd98a; outline-offset:2px;}

/* 모바일 가로(844×390 등 짧은 화면) — 겹침 0: 좌측 소개는 최소화, 패널은 컴팩트 스크롤 · safe-area insets 반영 */
@media (max-height: 560px){
  #vi95Root .vi95-head{padding:8px calc(12px + env(safe-area-inset-right, 0px)) 4px calc(12px + env(safe-area-inset-left, 0px)); gap:10px;}
  #vi95Root .vi95-back{height:30px; padding:0 10px; font-size:11px;}
  #vi95Root .vi95-title h2{font-size:18px; margin:2px 0 1px;}
  #vi95Root .vi95-zone{font-size:9px;}
  #vi95Root .vi95-en{font-size:8px; letter-spacing:.2em;}
  #vi95Root .vi95-badge{display:none;}
  #vi95Root .vi95-body{left:calc(12px + env(safe-area-inset-left, 0px)); right:calc(12px + env(safe-area-inset-right, 0px)); top:calc(66px + env(safe-area-inset-top, 0px)); bottom:calc(52px + env(safe-area-inset-bottom, 0px)); gap:10px;}
  #vi95Root .vi95-left{max-width:40%; gap:5px;}
  #vi95Root .vi95-tagline{font-size:11px; line-height:1.35;}
  #vi95Root .vi95-desc{font-size:9.5px; line-height:1.45; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;}
  #vi95Root .vi95-features{grid-template-columns:1fr 1fr; gap:4px;}
  #vi95Root .vi95-features li{padding:3px 6px; gap:4px;}
  #vi95Root .vi95-features i{font-size:12px;}
  #vi95Root .vi95-features b{font-size:10px;}
  #vi95Root .vi95-features small{display:none;}
  #vi95Root .vi95-panel{width:min(330px, 42vw); padding:8px 10px; border-radius:4px;}
  #vi95Root .vi95-panel h3{font-size:11.5px; margin-bottom:5px; padding-bottom:4px;}
  #vi95Root .vi95-rumor{padding:5px 7px; margin-top:4px;}
  #vi95Root .vi95-rumor b{font-size:10px;}
  #vi95Root .vi95-rumor em{font-size:8px;}
  #vi95Root .vi95-rumor p{font-size:9.5px; line-height:1.38; margin-top:2px;}
  #vi95Root .vi95-quote{padding:6px 8px; margin-bottom:5px;}
  #vi95Root .vi95-quote p{font-size:10.5px; line-height:1.4;}
  #vi95Root .vi95-quote span{font-size:8.5px; margin-top:3px;}
  #vi95Root .vi95-note{font-size:9px; line-height:1.4; padding:5px 7px; margin-top:5px;}
  #vi95Root .vi95-todo{gap:2px; margin-top:5px;}
  #vi95Root .vi95-todo li{font-size:9px;}
  #vi95Root .vi95-goods{gap:4px;}
  #vi95Root .vi95-goods li{padding:4px 6px; gap:4px;}
  #vi95Root .vi95-goods i{font-size:13px;}
  #vi95Root .vi95-goods b{font-size:9.5px;}
  #vi95Root .vi95-goods small{font-size:8px; line-height:1.28; margin-top:1px;}
  #vi95Root .vi95-foot{left:calc(12px + env(safe-area-inset-left, 0px)); right:calc(12px + env(safe-area-inset-right, 0px)); bottom:calc(8px + env(safe-area-inset-bottom, 0px)); gap:8px;}
  #vi95Root .vi95-status{font-size:9.5px;}
  #vi95Root .vi95-btn{height:32px; padding:0 12px; font-size:11.5px;}
  #vi95Root .vi95-btn small{display:none;}
}
@media (max-width: 560px){
  #vi95Root .vi95-head{gap:8px; padding:10px calc(14px + env(safe-area-inset-right, 0px)) 6px calc(14px + env(safe-area-inset-left, 0px));}
  #vi95Root .vi95-back{height:32px; padding:0 9px; font-size:11px; flex:none;}
  #vi95Root .vi95-zone{font-size:9px; letter-spacing:.08em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:100%;}
  #vi95Root .vi95-title h2{font-size:18px; margin:2px 0 1px;}
  #vi95Root .vi95-en{font-size:8px; letter-spacing:.16em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;}
  #vi95Root .vi95-badge{display:none;}
  #vi95Root .vi95-body{left:calc(14px + env(safe-area-inset-left, 0px)); right:calc(14px + env(safe-area-inset-right, 0px)); top:calc(70px + env(safe-area-inset-top, 0px)); bottom:calc(60px + env(safe-area-inset-bottom, 0px)); flex-direction:column; align-items:stretch; justify-content:flex-start; gap:8px;}
  #vi95Root .vi95-left{max-width:none; gap:4px; padding-bottom:0; flex:none;}
  #vi95Root .vi95-tagline{font-size:12px; line-height:1.35;}
  #vi95Root .vi95-desc{font-size:9.5px; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;}
  #vi95Root .vi95-features{grid-template-columns:1fr 1fr; gap:4px; margin-top:2px;}
  #vi95Root .vi95-features li{padding:3px 6px; gap:4px;}
  #vi95Root .vi95-features i{font-size:12px;}
  #vi95Root .vi95-features b{font-size:9.5px;}
  #vi95Root .vi95-features small{display:none;}
  #vi95Root .vi95-panel{width:auto; max-width:none; flex:1; min-height:0; padding:9px 11px; border-radius:4px; overflow-y:auto;}
  #vi95Root .vi95-panel h3{font-size:12.5px; margin-bottom:6px; padding-bottom:5px;}
  #vi95Root .vi95-rumor{padding:6px 8px; margin-top:5px;}
  #vi95Root .vi95-rumor b{font-size:10.5px;}
  #vi95Root .vi95-rumor em{font-size:8.5px;}
  #vi95Root .vi95-rumor p{font-size:10px; line-height:1.4;}
  #vi95Root .vi95-quote{padding:7px 9px; margin-bottom:6px;}
  #vi95Root .vi95-quote p{font-size:11px;}
  #vi95Root .vi95-quote span{font-size:8.5px;}
  #vi95Root .vi95-note{font-size:9px; line-height:1.4; padding:6px 8px; margin-top:5px;}
  #vi95Root .vi95-todo{gap:3px; margin-top:5px;}
  #vi95Root .vi95-todo li{font-size:9px;}
  #vi95Root .vi95-goods{gap:4px;}
  #vi95Root .vi95-goods li{padding:4px 6px; gap:4px;}
  #vi95Root .vi95-goods i{font-size:13px;}
  #vi95Root .vi95-goods b{font-size:9.5px;}
  #vi95Root .vi95-goods small{font-size:8px; line-height:1.3;}
  #vi95Root .vi95-foot{left:calc(14px + env(safe-area-inset-left, 0px)); right:calc(14px + env(safe-area-inset-right, 0px)); bottom:calc(10px + env(safe-area-inset-bottom, 0px)); gap:8px;}
  #vi95Root .vi95-status{font-size:9.5px;}
  #vi95Root .vi95-btn{height:34px; padding:0 11px; font-size:11px; flex:none;}
  #vi95Root .vi95-btn small{display:none;}
}
@media (prefers-reduced-motion: reduce){
  #vi95Root.vi95-root{transition:none;}
  #vi95Root .vi95-embers{display:none;}
  #vi95Root .vi95-status{transition:none;}
}
`;

function injectStyle(doc) {
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(st);
}

function escHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function buildPanelHtml(data) {
  if (data.panelKind === 'rumors') {
    return data.rumors.map((r) => `<div class="vi95-rumor"><b>${escHtml(r.who)}</b><em>${escHtml(r.role)}</em><p>“${escHtml(r.line)}”</p></div>`).join('');
  }
  if (data.panelKind === 'smithy') {
    return `<div class="vi95-quote"><p>“${escHtml(data.quote)}”</p><span>— ${escHtml(data.quoteWho)}</span></div>`
      + `<p class="vi95-note">${escHtml(data.forgeNote)}</p>`
      + `<ul class="vi95-todo">${data.todo.map((t) => `<li>${escHtml(t)}</li>`).join('')}</ul>`;
  }
  if (data.panelKind === 'supply') {
    return `<ul class="vi95-goods">${data.goods.map((g) => `<li><i aria-hidden="true">${g.icon}</i><span><b>${escHtml(g.name)}</b><small>${escHtml(g.desc)}</small></span></li>`).join('')}</ul>`
      + `<p class="vi95-note">${escHtml(data.supplyNote)}</p>`;
  }
  return '';
}

function buildStageHtml(data) {
  const zone = VILLAGE_ZONES_V95[data.id] || null;
  const features = data.features.map((f) => `<li><i aria-hidden="true">${f.icon}</i><span><b>${escHtml(f.label)}</b><small>${escHtml(f.text)}</small></span></li>`).join('');
  // 엠버 파티클 — 위치/지연은 결정론
  let embers = '';
  for (let i = 0; i < 10; i += 1) {
    const left = (6 + i * 9.3) % 100;
    const delay = (i * 0.77) % 7.5;
    const dur = 6.4 + (i % 4) * 0.9;
    embers += `<i style="left:${left.toFixed(1)}%; animation-delay:-${delay.toFixed(2)}s; animation-duration:${dur.toFixed(1)}s;"></i>`;
  }
  const actionBtn = data.action && data.action.id !== 'leave'
    ? `<button type="button" class="vi95-btn primary" data-vi95="action">${escHtml(data.action.label)}<small>${escHtml(data.action.hint || '')}</small></button>`
    : '';
  return `
    <img class="vi95-bg" src="${escHtml(data.image)}" alt="" draggable="false">
    <div class="vi95-shade" aria-hidden="true"></div>
    <div class="vi95-vignette" aria-hidden="true"></div>
    <div class="vi95-embers" aria-hidden="true">${embers}</div>
    <header class="vi95-head">
      <button type="button" class="vi95-back" data-vi95="close" aria-label="실내에서 나가기">← 나가기<kbd>ESC</kbd></button>
      <div class="vi95-title">
        <span class="vi95-zone">${zone ? escHtml(zone.icon + ' ' + zone.no + '구역 · ' + zone.name) : escHtml(data.zone)}</span>
        <h2>${escHtml(data.name)}</h2>
        <p class="vi95-en">${escHtml(data.en)}</p>
      </div>
      <span class="vi95-badge">실내 · ${escHtml(data.zoneEn)}</span>
    </header>
    <div class="vi95-body">
      <section class="vi95-left" aria-label="실내 소개">
        <p class="vi95-tagline">${escHtml(data.tagline)}</p>
        <p class="vi95-desc">${escHtml(data.desc)}</p>
        <ul class="vi95-features">${features}</ul>
      </section>
      <aside class="vi95-panel" aria-label="${escHtml(data.panelTitle)}">
        <h3>${escHtml(data.panelTitle)}</h3>
        ${buildPanelHtml(data)}
      </aside>
    </div>
    <footer class="vi95-foot">
      <div class="vi95-status" role="status" aria-live="polite"></div>
      <div class="vi95-actions">
        ${actionBtn}
        <button type="button" class="vi95-btn ghost" data-vi95="close">나가기</button>
      </div>
    </footer>
  `;
}

function isReducedMotion() {
  try { return !!(_win && _win.matchMedia && _win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; }
}

/* ── 포커스 · 배경 inert ─────────────────────────────────────────────── */
function focusablesIn(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  let list = [];
  try { list = Array.prototype.slice.call(root.querySelectorAll(FOCUSABLE_SEL)); } catch (e) { return []; }
  return list.filter((el) => el && !el.disabled && el.getAttribute && el.getAttribute('tabindex') !== '-1' && !el.hidden);
}

function trapTab(ev) {
  const items = focusablesIn(_rootEl);
  if (!items.length) { try { ev.preventDefault(); } catch (e) { /* noop */ } return; }
  const active = _doc && _doc.activeElement;
  let idx = items.indexOf(active);
  if (idx < 0) idx = ev.shiftKey ? 0 : -1;
  const next = ev.shiftKey
    ? (idx <= 0 ? items.length - 1 : idx - 1)
    : (idx >= items.length - 1 ? 0 : idx + 1);
  try { ev.preventDefault(); ev.stopPropagation(); } catch (e) { /* noop */ }
  try { items[next].focus({ preventScroll: true }); } catch (e) { /* noop */ }
}

function applyBackgroundInert() {
  if (!_rootEl || !_rootEl.parentNode || _inertRecords.length) return;
  const parent = _rootEl.parentNode;
  const siblings = parent.children || parent.childNodes || [];
  for (let i = 0; i < siblings.length; i += 1) {
    const el = siblings[i];
    if (!el || el === _rootEl || el.nodeType !== 1) continue;
    const eid = el.id || (el.getAttribute && el.getAttribute('id')) || '';
    if (INERT_EXEMPT_IDS[eid]) continue; // 상위 오버레이(a1v48 모달·컷신 등)는 그쪽 핸들러가 관리
    const hadInert = typeof el.hasAttribute === 'function' ? el.hasAttribute('inert') : false;
    const inertVal = typeof el.getAttribute === 'function' ? (el.getAttribute('inert') || '') : '';
    const hadAria = typeof el.hasAttribute === 'function' ? el.hasAttribute('aria-hidden') : false;
    const ariaVal = typeof el.getAttribute === 'function' ? el.getAttribute('aria-hidden') : null;
    _inertRecords.push({ el, hadInert, inertVal, hadAria, ariaVal });
    try { el.setAttribute('inert', ''); el.setAttribute('aria-hidden', 'true'); } catch (e) { /* noop */ }
  }
}

function restoreBackgroundInert() {
  while (_inertRecords.length) {
    const r = _inertRecords.pop();
    try {
      if (r.hadInert) r.el.setAttribute('inert', r.inertVal); else r.el.removeAttribute('inert');
      if (r.hadAria) r.el.setAttribute('aria-hidden', r.ariaVal); else r.el.removeAttribute('aria-hidden');
    } catch (e) { /* noop */ }
  }
}

/* ── history.state token (다른 키 보존 · 동일 엔트리 replace · 늦은 popstate 흡수) ── */
function hist() {
  try { return (_win && _win.history) ? _win.history : null; } catch (e) { return null; }
}
function stateObj() {
  try { const h = hist(); const s = h && h.state; return (s && typeof s === 'object') ? s : {}; } catch (e) { return {}; }
}
function withMarker(base, id, token) {
  const next = Object.assign({}, (base && typeof base === 'object') ? base : {});
  delete next.vi95;
  delete next.vi95Token;
  if (id) { next.vi95 = id; next.vi95Token = token; }
  return next;
}
function writePush(id, token) {
  try { const h = hist(); if (h && typeof h.pushState === 'function') h.pushState(withMarker(stateObj(), id, token), ''); } catch (e) { /* noop */ }
}
function writeReplace(id, token) {
  try { const h = hist(); if (h && typeof h.replaceState === 'function') h.replaceState(withMarker(stateObj(), id, token), ''); } catch (e) { /* noop */ }
}
function hasMarkerInState() {
  const st = stateObj();
  return !!(st.vi95 || st.vi95Token);
}
function stripMarkerFromState() {
  if (!hasMarkerInState()) return false;
  writeReplace(null, null);
  return true;
}
function nextToken(id) {
  _tokenSeq += 1;
  return 'vi95:' + id + ':' + _tokenSeq;
}

/* ── 상태 표시 · 액션 ACK ─────────────────────────────────────────────── */
function setStatus(text, kind) {
  if (!_stageEl) return;
  const el = _stageEl.querySelector('.vi95-status');
  if (!el) return;
  el.textContent = text || '';
  if (el.classList) {
    el.classList.toggle('is-on', !!text);
    el.classList.toggle('is-err', !!text && kind === 'error');
  }
  if (_statusTimer) { try { _win.clearTimeout(_statusTimer); } catch (e) { /* noop */ } _statusTimer = 0; }
  if (text) {
    try {
      _statusTimer = _win.setTimeout(() => {
        _statusTimer = 0;
        if (el) { el.classList.remove('is-on'); if (el.classList) el.classList.remove('is-err'); el.textContent = ''; }
      }, 4200);
    } catch (e) { /* noop */ }
  }
}

/** onRest()/env.dispatch 결과를 ACK 로 해석한다 — 명시적 성공(true·ok:true·status:'ok')만 성공이다. */
function ackOf(res) {
  if (res === true) return { ok: true };
  if (typeof res === 'number' && res > 0) return { ok: true };
  if (res === 'ok' || res === 'accepted' || res === 'success') return { ok: true };
  if (res && typeof res === 'object') {
    if (res.ok === false || res.success === false || res.status === 'denied' || res.status === 'error') {
      return { ok: false, reason: typeof res.reason === 'string' ? res.reason : (typeof res.error === 'string' ? res.error : '') };
    }
    if (res.ok === true || res.success === true || res.ack === true || res.status === 'ok' || res.status === 'accepted' || res.status === 'success') {
      return { ok: true };
    }
    return { ok: false, reason: typeof res.reason === 'string' ? res.reason : '' };
  }
  return { ok: false, reason: '' };
}

function actionButton() {
  if (!_stageEl) return null;
  return _stageEl.querySelector('[data-vi95="action"]') || _stageEl.querySelector('.vi95-btn.primary');
}

function setActionBusy(btn, busy) {
  if (!btn) return;
  try {
    btn.disabled = !!busy;
    if (busy) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  } catch (e) { /* noop */ }
}

function finishRest(data, token, gen, btn, ack) {
  // 소유 세대/토큰이 다르면 이 요청은 이미 버려진 것 — 새 요청의 _actionPending·버튼·상태를 절대 건드리지 않는다
  if (gen !== _restGen || _token !== token) return;
  if (ack && ack.ok) {
    setStatus(data.actionDone, 'ok');
  } else {
    const reason = ack && typeof ack.reason === 'string' ? ack.reason.trim() : '';
    setStatus((data.actionFailed || '⚠ 휴식하지 못했습니다 — 지금은 쉴 수 없습니다.') + (reason ? ' (' + reason + ')' : ''), 'error');
  }
  // 같은 틱 연타 방지 — 버튼 잠금 해제는 마이크로태스크에서(표시는 지금 동기로)
  const unlock = () => { if (gen === _restGen && _token === token) { _actionPending = false; setActionBusy(btn, false); } };
  if (typeof Promise === 'function') Promise.resolve().then(unlock); else unlock();
}

function startRest(data) {
  if (_actionPending) return;
  const token = _token;
  _restGen += 1;
  const gen = _restGen;
  const btn = actionButton();
  _actionPending = true;
  setActionBusy(btn, true);
  let res;
  let thrown = null;
  try {
    res = (_opts && typeof _opts.onRest === 'function') ? _opts.onRest({ id: data.id }) : undefined;
  } catch (e) {
    thrown = e || new Error('rest error');
  }
  if (thrown) {
    finishRest(data, token, gen, btn, { ok: false, reason: (thrown && thrown.message) || '' });
    return;
  }
  if (res && typeof res.then === 'function') {
    // 비동기 ACK — 버튼 비활성 유지한 채 확정 결과를 기다린다
    try {
      res.then(
        (v) => finishRest(data, token, gen, btn, ackOf(v)),
        (e) => finishRest(data, token, gen, btn, { ok: false, reason: (e && e.message) || '' })
      );
    } catch (e) {
      finishRest(data, token, gen, btn, { ok: false, reason: '' });
    }
    return;
  }
  finishRest(data, token, gen, btn, ackOf(res));
}

function handleAction(data) {
  if (!data || !data.action) return;
  if (data.action.id === 'rest') { startRest(data); return; }
  if (data.action.id === 'forge') {
    if (_actionPending) return;
    // 단조 훅은 아직 연결 전(미리보기) — 정식 단조는 forge_system_v1 연결 대기 · #707 검증 후 연동
    const detail = { hook: FORGE_HOOK_ID, interior: data.id, at: Date.now(), connected: false, preview: true };
    try {
      if (_opts && typeof _opts.onForgePrepare === 'function') _opts.onForgePrepare(detail);
      if (_win && typeof _win.dispatchEvent === 'function' && typeof _win.CustomEvent === 'function') {
        _win.dispatchEvent(new _win.CustomEvent(FORGE_HOOK_EVENT, { detail }));
      }
    } catch (e) { /* noop */ }
    setStatus(data.actionDone, 'preview');
    return;
  }
  closeInterior();
}

/* ── 이벤트 ───────────────────────────────────────────────────────────── */
function onClick(ev) {
  if (!_openId) return;
  let t = ev.target;
  while (t && t !== _stageEl) {
    if (t.getAttribute && t.getAttribute('data-vi95')) {
      const act = t.getAttribute('data-vi95');
      if (act === 'close') { closeInterior(); return; }
      if (act === 'action') { handleAction(getInterior(_openId)); return; }
    }
    t = t.parentNode;
  }
}

function higherOverlayOpen() {
  if (!_doc || typeof _doc.getElementById !== 'function') return false;
  for (let i = 0; i < HIGHER_OVERLAY_IDS.length; i += 1) {
    const el = _doc.getElementById(HIGHER_OVERLAY_IDS[i]);
    if (el && !el.hidden) return true;
  }
  return false;
}

function onKeyDown(ev) {
  if (!_active) return;
  if (!phaseAllowed()) { leaveInterior(); return; }
  if (!_openId) return; // 240ms 페이드아웃 중 — 새 입력을 받지 않는다(다른 오버레이도 건드리지 않음)
  if (higherOverlayOpen()) return; // 상위 오버레이(a1v48 모달·컷신·설정 시트 등)가 ESC/Tab 소유
  if (ev.key === 'Escape' || ev.key === 'Esc') {
    try { ev.preventDefault(); ev.stopPropagation(); } catch (e) { /* noop */ }
    closeInterior();
    return;
  }
  if (ev.key === 'Tab') { trapTab(ev); return; }
}

function onPopState() {
  const st = stateObj();
  const stTok = (typeof st.vi95Token === 'string' && st.vi95Token) ? st.vi95Token : null;
  const stId = (typeof st.vi95 === 'string') ? st.vi95 : null;
  if (!phaseAllowed()) { leaveInterior(); return; }

  if (_pendingBackToken) {
    // close() 가 예약한 history.back() 이 뒤늦게 착지 — 이 popstate 는 닫기 트래버설이다
    _pendingBackToken = null;
    if (_openId) {
      // 같은 틱에 새 실내가 열렸다 — 절대 닫지 않고, marker 만 새 엔트리에 다시 붙인다
      if (!(_deferredPush && _deferredPush.token === _token) && stTok === _token) return;
      _deferredPush = null;
      if (stTok !== _token) writePush(_openId, _token);
      return;
    }
    _deferredPush = null;
    return;
  }
  if (_openId) {
    if (stTok === _token) return; // 현재 실내 자신의 엔트리로 착지(앞으로가기 등) — 유지
    closeInternal({ fromHistory: true }); // 사용자가 뒤로가기로 실내 엔트리를 이탈
    return;
  }
  // 닫힌 상태에서 앞으로가기로 실내 엔트리에 착지 → 마을(floor 0 · 같은 run)일 때만 실내 복원(새 엔트리 push 없음)
  if (stTok && stId && getInterior(stId)) {
    if (historyRestoreAllowed()) restoreFromHistory(stId, stTok);
    else stripMarkerFromState();
  }
}

/* ── 열기/닫기 ─────────────────────────────────────────────────────────── */
function currentRunId() {
  if (_opts && typeof _opts.getRunId === 'function') {
    try { const v = _opts.getRunId(); return v == null ? null : String(v); } catch (e) { return null; }
  }
  return null;
}

/** 마을(floor 0)에서만 — 비마을 던전 층에서 실내가 열리거나 되살아나지 않는다. 옵션이 없으면 허용(단위 테스트 기본). */
function townAllowed() {
  if (_opts && typeof _opts.getFloor === 'function') {
    try { const f = _opts.getFloor(); if (f == null || Number(f) !== 0) return false; } catch (e) { return false; }
  } else if (_opts && typeof _opts.isVillage === 'function') {
    try { if (_opts.isVillage() !== true) return false; } catch (e) { return false; }
  }
  return true;
}

function phaseAllowed() {
  if (_opts && typeof _opts.getPhase === 'function') {
    try { if (_opts.getPhase() !== 'DUNGEON') return false; } catch (e) { return false; }
  }
  return townAllowed();
}

/** history forward/popstate 복원 — phase DUNGEON + 마을 floor 0 + (있으면) 그때 연 run.id 와 현재 run.id 일치. */
function historyRestoreAllowed() {
  if (!phaseAllowed()) return false;
  if (_opts && typeof _opts.getRunId === 'function' && _openRunId != null) {
    if (currentRunId() !== _openRunId) return false;
  }
  return true;
}

function renderOpen(data, token) {
  _stageEl.setAttribute('data-id', data.id);
  _stageEl.innerHTML = buildStageHtml(data);
  _rootEl.hidden = false;
  _rootEl.classList.remove('is-closing');
  // 페이드아웃 중 close 가 건 inert 를 반드시 여기서 푼다 — finalizeClosed 가 생략되는 재개방에서도 클릭·포커스 가능
  try { _rootEl.removeAttribute('inert'); } catch (e) { /* noop */ }
  try { _rootEl.setAttribute('aria-label', data.name + ' 실내'); } catch (e) { /* noop */ }
  applyBackgroundInert();
  const reveal = () => { if (_openId === data.id && _token === token && _rootEl) _rootEl.classList.add('is-open'); };
  if (isReducedMotion()) reveal();
  else {
    try { (_win.requestAnimationFrame ? _win.requestAnimationFrame(reveal) : _win.setTimeout(reveal, 16)); } catch (e) { reveal(); }
  }
  try {
    const btn = _stageEl.querySelector('.vi95-btn.primary') || _stageEl.querySelector('.vi95-back');
    if (btn && typeof btn.focus === 'function') btn.focus({ preventScroll: true });
  } catch (e) { /* noop */ }
}

export function openInterior(id) {
  const data = getInterior(id);
  if (!data || !_rootEl || !_stageEl) return false;
  if (!phaseAllowed()) return false;
  if (_openId === id && _active) return true;
  const switching = !!_openId;
  if (!switching) { captureOpener(); _openRunId = currentRunId(); }
  if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } _hideTimer = 0; }
  _openId = id;
  _active = true;
  _actionPending = false;
  _token = nextToken(id);
  renderOpen(data, _token);

  const st = stateObj();
  if (_pendingBackToken) {
    // back 트래버설이 아직 착지 전 — 새 엔트리를 지금 push 하면 늦은 popstate 가 그것을 밀어낸다.
    // popstate 가 착지한 뒤 onPopState 가 marker 를 push 한다.
    _deferredPush = { token: _token, id };
  } else if (switching) {
    // 연속 전환(inn→supply) — 같은 엔트리에서 replaceState 한 번만(엔트리 2개 누적 금지)
    if (st.vi95 || st.vi95Token) writeReplace(id, _token);
    else writePush(id, _token);
  } else {
    if (st.vi95 || st.vi95Token) writeReplace(null, null); // 이전 세션에서 남은 stale marker 제거 후
    writePush(id, _token);
  }
  try { _opts.onOpen && _opts.onOpen({ id, data }); } catch (e) { /* noop */ }
  try { _opts.onChange && _opts.onChange(true, id); } catch (e) { /* noop */ }
  return true;
}

function captureOpener() {
  if (_lastFocus) return; // 페이드 중 재개방 — 최초 opener 를 유지한다(실내 내부 버튼·root 로 덮어쓰지 않음)
  const ae = _doc && _doc.activeElement;
  if (!ae || ae === _doc.body) return;
  if (_rootEl && (ae === _rootEl || nodeWithin(ae, _rootEl))) return;
  _lastFocus = ae;
}

function nodeWithin(el, ancestor) {
  let p = el;
  while (p) { if (p === ancestor) return true; p = p.parentNode; }
  return false;
}

function restoreFromHistory(id, token) {
  const data = getInterior(id);
  if (!data || !_rootEl || !_stageEl) return false;
  if (!historyRestoreAllowed()) return false;
  captureOpener();
  if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } _hideTimer = 0; }
  _openId = id;
  _active = true;
  _actionPending = false;
  _openRunId = currentRunId();
  _token = token;
  renderOpen(data, token);
  try { _opts.onOpen && _opts.onOpen({ id, data, restored: true }); } catch (e) { /* noop */ }
  try { _opts.onChange && _opts.onChange(true, id); } catch (e) { /* noop */ }
  return true;
}

function finalizeClosed() {
  if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } _hideTimer = 0; }
  if (_openId) return; // 그새 다시 열림
  if (_stageEl) { _stageEl.innerHTML = ''; _stageEl.removeAttribute('data-id'); }
  if (_rootEl) {
    _rootEl.hidden = true;
    _rootEl.classList.remove('is-closing');
    _rootEl.classList.remove('is-open');
    try { _rootEl.removeAttribute('inert'); } catch (e) { /* noop */ }
  }
  restoreBackgroundInert();
  const opener = _lastFocus;
  _lastFocus = null;
  const wasActive = _active;
  _active = false;
  _actionPending = false;
  if (wasActive) { try { _opts.onChange && _opts.onChange(false, null); } catch (e) { /* noop */ } }
  // 배경 inert 를 되돌린 뒤에야 opener 로 포커스가 들어간다(inert 자식은 focus 불가) — 페이드 종료 시점에 복원
  if (opener) { try { if (typeof opener.focus === 'function' && opener.isConnected !== false) opener.focus({ preventScroll: true }); } catch (e) { /* noop */ } }
}

function closeInternal(opt) {
  if (!_openId) return;
  const o = opt || {};
  const fromHistory = o.fromHistory === true;
  const stripHistory = o.stripHistory === true;
  const immediate = o.immediate === true;
  const token = _token;
  const id = _openId;
  const cbOpts = _opts;
  _openId = null;
  _token = null;
  _deferredPush = null;
  _actionPending = false;
  if (_statusTimer) { try { _win.clearTimeout(_statusTimer); } catch (e) { /* noop */ } _statusTimer = 0; }
  if (_rootEl) {
    _rootEl.classList.remove('is-open');
    _rootEl.classList.add('is-closing');
    try { _rootEl.setAttribute('inert', ''); } catch (e) { /* noop */ }
  }
  if (immediate || isReducedMotion()) finalizeClosed();
  else {
    if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } }
    try { _hideTimer = _win.setTimeout(() => { _hideTimer = 0; finalizeClosed(); }, FADE_MS); } catch (e) { finalizeClosed(); }
  }
  // history 정리
  const st = stateObj();
  if (stripHistory) {
    stripMarkerFromState();
  } else if (!fromHistory) {
    if (!_pendingBackToken && st.vi95Token === token) {
      _pendingBackToken = token;
      try {
        const h = hist();
        if (h && typeof h.back === 'function') h.back();
        else { _pendingBackToken = null; stripMarkerFromState(); }
      } catch (e) { _pendingBackToken = null; stripMarkerFromState(); }
    } else if (!_pendingBackToken && (st.vi95 || st.vi95Token)) {
      stripMarkerFromState();
    }
  }
  // 포커스 복원은 finalizeClosed(배경 inert 해제 후)로 옮긴다 — 페이드 중 배경은 아직 inert
  try { cbOpts.onClose && cbOpts.onClose({ id }); } catch (e) { /* noop */ }
}

export function closeInterior() { closeInternal({}); }

/** DUNGEON 이탈 · phase 변경 시: 페이드/타이머 즉시 정리 + history marker 제거(back 없이 replaceState). */
export function leaveInterior() {
  if (_openId) {
    closeInternal({ stripHistory: true, immediate: true });
  } else {
    if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } _hideTimer = 0; }
    finalizeClosed();
    stripMarkerFromState();
  }
  return true;
}

export function syncPhase(phase) {
  if (phase !== 'DUNGEON') { leaveInterior(); return true; }
  return false;
}

export function isInteriorOpen() { return !!_openId; }
export function currentInteriorId() { return _openId; }
/** 열림 + 240ms 페이드아웃 중까지 true — 일시정지 게이트/입력 차단이 이 값 하나를 본다. */
export function isInteriorActive() { return !!_active; }
export function hasHistoryMarker() { return hasMarkerInState(); }
export function currentToken() { return _token; }

// 별칭 — dungeon_ui.js 등 호출부 가독성용
export const open = openInterior;
export const close = closeInterior;
export const isOpen = isInteriorOpen;
export const isActive = isInteriorActive;
export const currentId = currentInteriorId;

/** rootEl(#dungeon) 안에 실내 오버레이 1개를 붙인다. 재호출 시 옵션만 갱신(중복 DOM 0). */
export function mountInteriors(rootEl, opts = {}) {
  if (!rootEl || !rootEl.ownerDocument) return null;
  const doc = rootEl.ownerDocument;
  _opts = Object.assign({}, _opts, opts || {});
  if (_rootEl && _rootEl.isConnected && _rootEl.ownerDocument === doc) {
    _doc = doc; _win = doc.defaultView || null;
    return api;
  }
  _doc = doc; _win = doc.defaultView || null;
  injectStyle(doc);
  const el = doc.createElement('div');
  el.id = 'vi95Root';
  el.className = 'vi95-root';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '마을 실내');
  el.innerHTML = '<div class="vi95-stage" data-vi95-stage="1"></div>';
  rootEl.appendChild(el);
  _rootEl = el;
  _stageEl = el.querySelector('.vi95-stage') || el.children[0] || null;
  if (_stageEl && _stageEl.addEventListener) _stageEl.addEventListener('click', onClick);
  if (!_listenersOn) {
    _listenersOn = true;
    if (_win && _win.addEventListener) {
      _win.addEventListener('keydown', onKeyDown, true);
      _win.addEventListener('popstate', onPopState);
    }
  }
  return api;
}

export function unmountInteriors() {
  if (_openId) closeInternal({ stripHistory: true, immediate: true });
  else {
    if (_hideTimer) { try { _win.clearTimeout(_hideTimer); } catch (e) { /* noop */ } _hideTimer = 0; }
    if (_statusTimer) { try { _win.clearTimeout(_statusTimer); } catch (e) { /* noop */ } _statusTimer = 0; }
    finalizeClosed();
    stripMarkerFromState();
  }
  restoreBackgroundInert();
  if (_win && _win.removeEventListener) {
    _win.removeEventListener('keydown', onKeyDown, true);
    _win.removeEventListener('popstate', onPopState);
  }
  _listenersOn = false;
  if (_rootEl && _rootEl.parentNode) _rootEl.parentNode.removeChild(_rootEl);
  _rootEl = null; _stageEl = null; _doc = null; _win = null;
  _openId = null; _active = false; _token = null; _pendingBackToken = null; _deferredPush = null;
  _actionPending = false; _lastFocus = null; _openRunId = null;
}

const api = {
  MODULE_ID, MODULE_VERSION, INTERIOR_IDS, DOOR_FACILITY_IDS, VILLAGE_ZONES_V95, INTERIORS_V95,
  FORGE_HOOK_ID, FORGE_HOOK_EVENT, FADE_MS,
  getInterior, interiorIds, mountInteriors, unmountInteriors,
  open: openInterior, close: closeInterior, isOpen: isInteriorOpen, currentId: currentInteriorId,
  isActive: isInteriorActive, isInteriorActive, leaveInterior, syncPhase, hasHistoryMarker, currentToken
};

export default api;
