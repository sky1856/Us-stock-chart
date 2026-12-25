// dungeon_ui.js — 《다크 솔트》 다크 RPG HUD·드로어·스토리·거점 UI.
// 계산은 하지 않는다 — 상태(state)는 store, 전투 런타임은 dungeon3d 엔진, 여기는 그리기·입력 배선만.
import * as Rules from './dungeon/rules.js';
import * as Story from './dungeon/story.js';
import * as Banter from './dungeon/banter.js';
import { createDungeon } from './dungeon3d.js';
import { rpgOf, xpProgress } from './rpg/progression.js';
import * as GuildModules from './dungeon/guild_modules.js';
import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js'; // ?v=89 — 1막 게임성 보완(M10 잠금·L2·L4·L5)
import { silverInt } from './format.js';
import { skillIconSvg } from './dungeon/skill_icons.js';
// ?v=89 — 오버레이(모달·컷신·드로어·설정 시트) 열림 동안 엔진 일시정지 게이트(순수 모듈)
import { isBlockingOverlayOpen, topmostBlockingOverlay } from './dungeon/ui_pause_gate_v49.js';
// ?v=89 (DOT RECHECK #7993559286) — 오버레이 감시 MutationObserver 수명주기(dispose 시 disconnect)
import { createPauseObserverController } from './dungeon/marker_lifecycle_v49.js';
// ⚔️ 가방(장비) 3D 회전 영웅 뷰어 v2 — 실제 3D 영웅(hero3d_v43) + 6.5~7등신 비율 리거 + v4.6 자체 화염·오라 셰이더
import { createEquipViewer3D } from './dungeon/equip_viewer_3d.js';
// 🎒 고딕 RPG 가방 UI(v49) — 3D 영웅 '실제 장착 외형' 오버레이 + 등급/방패 기준표
import { createBagHeroGearOverlay } from './dungeon/bag_hero_gear_3d.js';
import { BAG_HERO_GEAR_SLOTS, normalizeGrade, shieldStyleOf } from './dungeon/bag_hero_gear_presets.js';
// ?v=95 — 5구역 마을 리모델링: 전용 실내 3곳(여관 · 대장간 · 보급소) DOM 오버레이 — 3D 추가 0(새 드로우콜 없음).
//   기존 캔버스·렌더 루프는 마운트 유지되므로, 열림+240ms 페이드아웃 동안 일시정지 게이트가 시뮬레이션 dt 를 0 으로 멈춘다.
import * as VillageInteriors95 from './dungeon/village_interiors_v95.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GRADE_LABEL = Rules.GRADE_LABEL;
const ORB_RARITY_LABEL = Object.freeze({ normal: '일반', magic: '마법', rare: '희귀' });
const ORB_MOD_LABEL = Object.freeze({ atk: '공격력', atkPct: '공격력%', hp: '생명력', def: '방어력', critChance: '치명타%', speedPct: '이동속도%', mp: '마나', resFire: '화염저항', resCold: '냉기저항', lifeLeechPct: '생명력 흡수%' });
const FACILITY_BUFF_LABEL = Object.freeze({ craftDiscountPct: '제작·강화 할인', potionPotencyPct: '물약 효능', mercenarySlots: '용병 고용 슬롯', storageSlots: '창고', dropBonusPct: '드롭 확률' });
const SLOT_LABEL = Rules.SLOT_LABEL;

const SLOT_ICON = { weapon: '⚔', helmet: '⛑', armor: '🛡', gloves: '🥊', ring: '💍', boots: '🥾' };
/* 🎨 상단 메뉴 — 단조 철제/황동 각인 느낌의 인라인 SVG 아이콘(이모지 제로). 24×24 · currentColor 상속. */
const TB_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';
const TB_ICONS = Object.freeze({
  swords: TB_ICON_SVG + '<path d="M4 4l11.5 11.5M20 4L8.5 15.5"/><path d="M13.3 17.7l4.4-4.4M10.7 13.3L6.3 17.7"/><path d="M15.5 15.5l2.9 2.9M8.5 15.5l-2.9 2.9"/><circle cx="19.2" cy="19.2" r="1" fill="currentColor" stroke="none"/><circle cx="4.8" cy="19.2" r="1" fill="currentColor" stroke="none"/></svg>',
  helm: TB_ICON_SVG + '<path d="M5 13.5V11a7 7 0 0 1 14 0v2.5"/><path d="M4.2 13.5h15.6"/><path d="M5 13.5l-.9 4.7 3.1.9v-5.6M19 13.5l.9 4.7-3.1.9v-5.6"/><path d="M12 4.2v15.6"/><path d="M8.2 15.3h2.8M13 15.3h2.8"/></svg>',
  shield: TB_ICON_SVG + '<path d="M12 3.2l7.2 2.4v6.1c0 4.3-2.9 7.5-7.2 9.6-4.3-2.1-7.2-5.3-7.2-9.6V5.6L12 3.2z"/><path d="M12 4v16.6M4.9 9.3h14.2"/></svg>',
  anvil: TB_ICON_SVG + '<path d="M4.6 8.2H18.4V11H15.2C15 13 13.6 14.3 12 14.8V18H15.2V20H8.8V18H12V14.8C10.4 14.3 9 13 8.8 11H4.6Z"/><path d="M4.6 8.2L2.4 9.7L4.6 11"/></svg>',
  compass: TB_ICON_SVG + '<circle cx="12" cy="12" r="8.6"/><path d="M15.8 8.2l-2.2 5.4-5.4 2.2 2.2-5.4 5.4-2.2z"/><circle cx="12" cy="12" r=".9" fill="currentColor" stroke="none"/></svg>',
  scroll: TB_ICON_SVG + '<path d="M8.4 3.4h9.4v14.2H8.4a2.2 2.2 0 0 0-2.2 2.2V5.6a2.2 2.2 0 0 1 2.2-2.2z"/><path d="M6.2 19.8a2.2 2.2 0 0 0 2.2 2.2h10.8v-4.4"/><path d="M10.2 7.2h5M10.2 10.2h5M10.2 13.2h3.2"/></svg>',
  rune: TB_ICON_SVG + '<circle cx="12" cy="12" r="8.8"/><path d="M12 4.8v14.4M12 4.8l-3.4 3.6M12 4.8l3.4 3.6"/><circle cx="7.6" cy="16" r=".9" fill="currentColor" stroke="none"/><circle cx="16.4" cy="16" r=".9" fill="currentColor" stroke="none"/></svg>',
  portal: TB_ICON_SVG + '<path d="M5.5 20.4V10.6C5.5 7.4 8.3 4.6 12 3.4c3.7 1.2 6.5 4 6.5 7.2v9.8"/><path d="M9.2 20.4V11c0-1.9 1.2-3.4 2.8-4.2 1.6.8 2.8 2.3 2.8 4.2v9.4"/><path d="M3.4 20.4h17.2"/></svg>',
  lens: TB_ICON_SVG + '<circle cx="10.6" cy="10.6" r="6.1"/><path d="M15.2 15.2l5.3 5.3"/><path d="M8.3 9.4a2.6 2.6 0 0 1 2-2.1"/></svg>',
  map: TB_ICON_SVG + '<path d="M3.5 6.4L9 4.4l6 2 5.5-2v13.2l-5.5 2-6-2-5.5 2V6.4z"/><path d="M9 4.4v13.2M15 6.4v13.2"/><path d="M11.2 10.4l1.6 1.6M12.8 10.4l-1.6 1.6"/></svg>',
  menu: TB_ICON_SVG + '<path d="M4.5 7h15M4.5 12h15M4.5 17h15" stroke-width="1.9"/></svg>',
});
const tbIc = (name) => `<span class="dg-ic" aria-hidden="true">${TB_ICONS[name] || ''}</span>`;
const SLOT_ORDER = Rules.DUNGEON_SLOTS;
const SKILL_ICON = { attack: '⚔', whirlwind: '🌀', smash: '🔥', charge: '🛡', roar: '🩸', potion_hp: '🧪', potion_mp: '🔮', meteor: '☄', chain: '⚡', flamewave: '🌊', manashield: '🔵', shadowflurry: '🌀', bladefan: '🗡', shadowdash: '💨', mark: '🎯' };
// v4.3 — 마을에서 "말을 걸 수 있는" NPC·대화 시설(초코 여신·대장장이란·용병단장 코르반·동료 모닥불) — 근본 근접 시 [대화] 를 강조한다.
const TALK_FACILITY_IDS = Object.freeze({ choko: 1, forge: 1, merc: 1, campfire: 1 });

let env = null; // { ctx, store, dispatch, play, toast, onOpenTrade, onOpenSettings }
let engine = null;
let root = null, canvas = null, fxEl = null;
const els = {};
let lastHud = null;
let hudState = null;
let partySig = '';
let drawer = null; // null | { tab: 'equip'|'allies'|'story', selUid: null, confirmSalvage: null }
// v88 — [모험] 탭 접기 카드(details) 열림 상태 — 다시 그려도 펼침 유지(null 이면 기본: 직업 스킬만 펼침).
let advOpenSecs = null;
const ADV_DEFAULT_OPEN = Object.freeze({ 'adv-skills': true });
// 같은 이벤트/마이크로태스크에서 방금 연 드로어 — 시설 라벨·[상호작용] 탭이 연 창을 같은 탭에서 바로 닫지 않는다.
let drawerOpenedPulse = false;
let drawerOpenedToken = 0;
let modal = null;   // null | { type: 'portal'|'alchemist'|'beat'|'victory'|'defeat'|'cutscene', ... }
let beatQueueShown = null;
let cutscene = null; // { act, videoEl }
let villageLabels = new Map();
// ?v=94 — 문(여관·대장간·보급소 들어가기) 배지 칩: 주 시설 라벨 옆에 붙는 별도 버튼(호스트 id → 칩 엘리먼트)
const villageDoorChips = new Map();
let vlabelThrottle = 0;
let banterBusy = false;
let cutsceneSeen = new Set();
let currentRunId = null;
// ?v=89 — "이벤트창이 열리는데 몹들이 공격해" 대응: 차단 오버레이가 떠 있으면 엔진 update(dt)를 멈춘다.
let lastUiPaused = false;
let lastPauseEngine = null; // 마지막으로 게이트 상태를 전달한 엔진 — 재진입·엔진 교체 시 같은 값이라도 다시 적용한다.
function blockingOverlayFlags() {
  const vis = (n) => !!(n && !n.hidden);
  const byId = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
  return {
    modal: vis(els.modal), cutscene: vis(els.cutscene), drawer: vis(els.drawer),
    sheet: vis(byId('sheet')),
    act1Modal: vis(byId('a1v48Modal')), act1Cut: vis(byId('a1v48Cut')),
    // v95 — 실내 3곳(여관·대장간·보급소) 오버레이도 열림 + 240ms 페이드아웃 동안 엔진을 일시정지한다
    interior: (() => { try { return !!VillageInteriors95.isActive(); } catch (e) { return false; } })(),
  };
}
function syncBlockingPause() {
  const paused = isBlockingOverlayOpen(blockingOverlayFlags());
  // ?v=89 (DOT HOLD #2) — 같은 값이라도 active 엔진이 바뀌었으면 다시 전달(교체된 엔진이 게이트를 놓치지 않게).
  if (paused === lastUiPaused && engine === lastPauseEngine) return paused;
  if (engine && typeof engine.setUiPaused === 'function') {
    try { engine.setUiPaused(paused); } catch (e) { return lastUiPaused; } // 실패는 캐시하지 않고 다음 동기화에서 재시도
    lastUiPaused = paused;
    lastPauseEngine = engine;
  }
  return lastUiPaused;
}
// ?v=89 (DOT HOLD #2) — onHud(66ms) 폴백에만 의존하지 않고 오버레이(#sheet · 1막 모달/컷신 포함)가 열리거나
//   닫히는 순간 게이트를 즉시 동기화한다. 내부 3종(모달·컷신·드로어)은 render/close 에서 직접 호출하고,
//   전부 attribute 변경(hidden/style/class)을 MutationObserver 로 감시해 어떤 모듈이 토글해도 같은 틱에 반영한다.
// ?v=89 (DOT RECHECK #7993559286) — 오버레이 감시자도 attach/detach 쌍으로 관리한다.
//   ensureOverlayPauseObserver(): 싱글톤 observer + 관찰 중 노드 재등록 0.
//   disposeOverlayPauseObserver(): 던전 퇴장(syncDungeon !inDungeon) 시 disconnect → 100회 enter/leave 누수 0.
let pauseObserverCtl = null;
const PAUSE_OBSERVED_IDS = ['dgModal', 'dgCutscene', 'dgDrawer', 'sheet', 'a1v48Modal', 'a1v48Cut', 'vi95Root']; // v95 — #vi95Root 포함
function ensureOverlayPauseObserver() {
  if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  if (!pauseObserverCtl) {
    pauseObserverCtl = createPauseObserverController({
      doc: document, MutationObserverCtor: MutationObserver,
      onChange: () => { syncBlockingPause(); },
      ids: PAUSE_OBSERVED_IDS,
      attributeFilter: ['hidden', 'style', 'class'],
    });
  }
  pauseObserverCtl.ensure();
}
function disposeOverlayPauseObserver() {
  if (pauseObserverCtl) { try { pauseObserverCtl.dispose(); } catch (e) { /* */ } }
}
let victoryTimer = null;
let victoryAway = false; // 승리 정산 모달에서 [전리품 누르기]로 가방을 열었을 때 — 가방을 닫으면 정산 모달로 복귀한다.
// ⚔️ 가방 3D 영웅 뷰어 — 드로어(장비 탭)가 열려 있는 동안만 구동하는 단일 인스턴스(재렌더 시 캔버스만 새 자리에 재부착).
let bagHeroViewer = null;
let bagHeroHost = null;
let bagHeroSyncRaf = 0;
// 🎒 가방 3D 영웅 장비 외형 오버레이 — 장착/해제 즉시 실제 3D 파츠·색·재질을 교체(뷰어당 1개).
let bagHeroGearOverlay = null;
// 3단계 카메라 줌(1x 근접 · 2x 표준 · 3x 광각). 기본 2x(표준) — localStorage 에 선택을 기억한다.
const ZOOM_KEY = 'dg.camZoomLevel';
const ZOOM_LABELS = { 1: '근접', 2: '표준', 3: '광각' };
function loadZoomLevel() {
  try { const v = Number(localStorage.getItem(ZOOM_KEY)); if (v === 1 || v === 2 || v === 3) return v; } catch (e) { /* */ }
  return 2;
}
let camZoomLevel = loadZoomLevel();
function updateZoomBtn() {
  if (!els.zoomBtn) return;
  const lv = camZoomLevel;
  // 🎨 이모지 제거 — SVG 돋보기 아이콘은 그대로 두고 숫자 라벨만 갱신한다.
  const zl = document.getElementById('dgZoomLbl');
  if (zl) zl.textContent = `${lv}x`;
  els.zoomBtn.title = `카메라 시야 ${lv}단계 · ${ZOOM_LABELS[lv]} — 누를 때마다 근접(1x) → 표준(2x) → 광각(3x)`;
  els.zoomBtn.dataset.zoom = String(lv);
  els.zoomBtn.classList.toggle('is-wide', lv === 3);
  els.zoomBtn.setAttribute('aria-label', `카메라 시야 ${lv}x ${ZOOM_LABELS[lv]}`);
}
function cycleCameraZoom() {
  camZoomLevel = camZoomLevel >= 3 ? 1 : camZoomLevel + 1;
  try { localStorage.setItem(ZOOM_KEY, String(camZoomLevel)); } catch (e) { /* */ }
  if (engine && engine.setCameraZoom) engine.setCameraZoom(camZoomLevel);
  updateZoomBtn();
  env.toast?.(`🔍 카메라 시야 ${camZoomLevel}x — ${ZOOM_LABELS[camZoomLevel]}`);
  env.play?.('tap');
  return camZoomLevel;
}
export function getCameraZoomLevel() { return camZoomLevel; }
// Batch 3 — 액트 지도(디아블로2식 웨이포인트) · 가로 모드 안내/잠금
let riftPick = 1;
let rotateDismissed = false;
const ACT_MAP_ACTS = [
  { id: 'act1', roman: 'ACT I', title: '아르덴 성 & 지하묘지', sub: '고딕 수도원 · 잊힌 성자의 묘역', floor: 1, lv: 'Lv.1~4', boss: '스켈레톤 챔피언 · 봉인 수호자', x: 20, y: 38, tone: 'gold', desc: '아르덴 성 거점에서 이어지는 첫 심연. 해골 병사·궁수·챔피언이 묻힌 고딕 지하묘지.' },
  { id: 'act2', roman: 'ACT II', title: '잿빛 사막 유적', sub: '피의 회랑 · 붉은 성찬의 복도', floor: 2, lv: 'Lv.4~8', boss: '타락한 악마 · 정예 챔피언', x: 42, y: 70, tone: 'amber', desc: '모래에 묻힌 붉은 성찬의 복도. 타락한 악마와 정예 챔피언이 길을 막는다.' },
  { id: 'act3', roman: 'ACT III', title: '저주받은 늪지 신전', sub: '불타는 심연 제단 · 아즈고라스의 옥좌', floor: 3, lv: 'Lv.8~12', boss: '심연의 군주 아즈고라스', x: 80, y: 45, tone: 'blue', desc: '저주받은 늪지 너머 불타는 제단. 보스 아즈고라스와 최종 결전.' },
  { id: 'act4', roman: 'ACT IV', title: '심연의 지옥 성채', sub: '무한 심연 균열 · 끝없는 하강', floor: 0, rift: true, lv: 'Lv.12+', boss: '균열 단계별 정예 어픽스', x: 70, y: 15, tone: 'hell', desc: '화산 지옥 성채의 심연 균열. 아즈고라스를 넘어선 자만이 1~20단계에 도전한다.' },
];
const ACT_ROMAN = { 0: '거점', 1: 'ACT I', 2: 'ACT II', 3: 'ACT III' };

/* Batch 5 — 야외 필드 관문 해금 문구. 해금 원천은 fsm 진입 판정과 같은 b5.townField(batch5FieldGateStates)뿐이다. */
function fieldGateLockText(gs) {
  if (gs && gs.requiredBossName) return '「' + gs.requiredBossName + '」 격파 후 해금';
  return '이전 액트 보스 격파 후 해금';
}

const s = () => env.store.state;

export function initDungeon(opts) {
  env = opts;
  root = document.getElementById('dungeon');
  if (!root) return null;
  buildShell();
  // v95 — 실내 3곳 오버레이(#vi95Root)를 #dungeon 안에 붙인다(중복 mount 시 옵션만 갱신)
  try {
    VillageInteriors95.mountInteriors(root, {
      // v95 (DOT P1) — env.dispatch(DUNGEON_INN) 가 true(실제 반영 ACK) 일 때만 성공을 돌려준다.
      //   false/예외/거부는 { ok:false, reason } 로 그대로 전달해 실내가 정직한 실패 문구를 띄운다.
      onRest: () => {
        try {
          const ok = env.dispatch({ type: 'DUNGEON_INN' });
          if (ok === true) { requestAdvice(); return true; }
          return { ok: false, reason: (ok && typeof ok.reason === 'string') ? ok.reason : '지금은 쉴 수 없습니다.' };
        } catch (e) {
          return { ok: false, reason: '휴식 처리 중 오류가 발생했습니다.' };
        }
      },
      onForgePrepare: () => { try { env.play?.('tap'); } catch (e) { /* */ } },
      // phase 체크 — DUNGEON 이외 phase 에서는 실내를 열지 않는다
      getPhase: () => { try { return env.store.state.phase; } catch (e) { return null; } },
      // v95 (DOT P1) — 마을(floor 0)에서만 열기/복원. 비마을 던전 층에서 history forward 로 실내가 되살아나지 않게 run.floor·run.id 까지 본다.
      getFloor: () => { try { const run = env.store.state.rpg && env.store.state.rpg.dungeon ? env.store.state.rpg.dungeon.activeRun : null; return run ? run.floor : null; } catch (e) { return null; } },
      getRunId: () => { try { const run = env.store.state.rpg && env.store.state.rpg.dungeon ? env.store.state.rpg.dungeon.activeRun : null; return run && run.id != null ? String(run.id) : null; } catch (e) { return null; } },
      onChange: () => { try { syncBlockingPause(); } catch (e) { /* */ } try { engine?.invalidateMarkerRects?.('interior'); } catch (e) { /* */ } },
    });
  } catch (e) { console.warn('[village-interiors-v95] mount 실패', e); }
  canvas = document.getElementById('dungeonCanvas');
  if (!canvas) return null;
  engine = createDungeon(canvas, {
    fxEl,
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    onIntent: (intent) => env.dispatch(intent),
    onHud: (hud) => onHud(hud),
    onSfx: (id) => env.play(id),
    onDenied: (skillId, msg) => flashSlot(skillId),
    onToggleInventory: () => toggleDrawer('equip'),
    onHurt: () => pulseHurt(),
    onBossHazard: (kind, data) => { if (kind === 'enrage') banter('enrage', { who: '코르반', persona: '코르반 — 은빛 길드의 전위 탱커, 과묵하고 단단한 말투.' }); else if (kind === 'charge') banter('hazard_charge', { who: '리아', persona: '리아 — 소문상, 영리하고 빠른 말투.' }); else if (kind === 'eruption') banter('hazard_eruption', { who: '리아', persona: '리아 — 소문상, 영리하고 빠른 말투.' }); else if (kind === 'sweep') banter('hazard_sweep', { who: '코르반', persona: '코르반 — 은빛 길드의 전위 탱커.' }); },
    onVillageInteract: (id) => interactVillage(id),
    // 핫픽스 — 마을 성문 문턱을 걸어 나가면 상호작용 없이 바로 야외 사냥 필드로 직행
    onVillageGateWalk: () => autoEnterFieldFromGate(),
    // Batch 5 — 보스 처치 순간 화면 플래시(웅장한 클리어 연출)
    onBossSlain: () => { if (els.bossFlash) { els.bossFlash.classList.remove('on'); void els.bossFlash.offsetWidth; els.bossFlash.classList.add('on'); } },
    onMapPing: undefined,
    // Batch 3 — AI 모험가 대사: 로컬 말풍선 즉시 표시 후 Gemini BYOK 응답이 오면 말풍선 교체(키 없으면 로컬 유지·외부 호출 0)
    onAiBanter: (event, data) => {
      Banter.requestBanter(event, { ...data, seed: String((s() && s().turn) || 0) })
        .then((res) => { if (res && res.text && data && data.userId && engine) engine.aiUserSay(data.userId, res.text); })
        .catch(() => {});
    },
  });
  if (!engine) return null;
  if (engine.setCameraZoom) engine.setCameraZoom(camZoomLevel);
  updateZoomBtn();
  window.addEventListener('resize', () => { if (isOpen()) { engine.resize(); updateRotateGuide(); } scheduleBagHeroSync(); });
  window.addEventListener('orientationchange', () => { updateRotateGuide(); scheduleBagHeroSync(); setTimeout(() => { if (isOpen()) { engine.resize(); updateRotateGuide(); } scheduleBagHeroSync(); }, 140); setTimeout(() => { if (isOpen()) { engine.resize(); updateRotateGuide(); } scheduleBagHeroSync(); }, 420); });
  try { if (window.visualViewport) window.visualViewport.addEventListener('resize', () => { updateRotateGuide(); if (isOpen()) engine.resize(); scheduleBagHeroSync(); }); } catch (e) { /* */ }
  try { const mqO = window.matchMedia('(orientation: portrait)'); if (mqO && mqO.addEventListener) mqO.addEventListener('change', () => { updateRotateGuide(); if (isOpen()) engine.resize(); }); } catch (e) { /* */ }
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) tryLockLandscape(); updateRotateGuide(); });
  wireInputs();
  return engine;
}

export function getDungeonEngine() { return engine; }
export function isOpen() { return root && !root.hidden; }

/* ── DOM 셸 ────────────────────────────────────────────── */
function buildShell() {
  root.innerHTML = `
    <canvas id="dungeonCanvas" class="dg-canvas" aria-label="심연 던전 3D"></canvas>
    <div class="dg-vignette" aria-hidden="true"></div>
    <div class="dg-hurt" id="dgHurt" aria-hidden="true"></div>
    <div class="dg-bossflash" id="dgBossFlash" aria-hidden="true"></div>
    <div class="dg-fx" id="dgFx" aria-hidden="true"></div>
    <header class="dg-topbar">
      <div class="dg-zone">
        <span class="dg-brand">다크 솔트</span>
        <span class="dg-act" id="dgAct">제1막</span>
        <b class="dg-floor" id="dgFloorName">아르덴 성 거점</b>
      </div>
      <div class="dg-topbtns" role="toolbar" aria-label="상단 메뉴">
        <button type="button" class="dg-tb" data-dg="inventory" title="장비 · 인벤토리 (B)">${tbIc('swords')}<span class="dg-tb-lbl">장비</span><kbd>B</kbd></button>
        <button type="button" class="dg-tb" data-dg="allies" title="동료 · 용병 편성">${tbIc('helm')}<span class="dg-tb-lbl">동료</span></button>
        <button type="button" class="dg-tb" data-dg="guild" title="길드 — 업적 · 도감 · 거점">${tbIc('shield')}<span class="dg-tb-lbl">길드</span></button>
        <button type="button" class="dg-tb" data-dg="craft" title="제작 — 오브 · 스킬 젬 · 패시브">${tbIc('anvil')}<span class="dg-tb-lbl">제작</span></button>
        <button type="button" class="dg-tb" data-dg="adventure" title="모험 — 전직 · 투기장 · 파견 · 유물 감정 · 부적 · 창고 · 큐브">${tbIc('compass')}<span class="dg-tb-lbl">모험</span></button>
        <button type="button" class="dg-tb" data-dg="story" title="연대기 · 스토리">${tbIc('scroll')}<span class="dg-tb-lbl">연대기</span></button>
        <span class="dg-tb-sep" aria-hidden="true"></span>
        <button type="button" class="dg-tb dg-tb-auto" data-dg="auto" id="dgAutoBtn" title="자동 사냥 (AUTO) — 토글" aria-pressed="false">${tbIc('rune')}<span class="dg-tb-lbl" id="dgAutoLbl">자동</span></button>
        <button type="button" class="dg-tb dg-tb-tp" id="dgTpBtn" data-dg-act="tp-quick" title="원터치 마을 귀환 포탈 (TP)">${tbIc('portal')}<span class="dg-tb-lbl">마을</span></button>
        <button type="button" class="dg-tb dg-tb-zoom" id="dgZoomBtn" data-dg="camzoom" title="카메라 시야 3단계 — 누를 때마다 근접(1x) → 표준(2x) → 광각(3x)" aria-label="카메라 시야 3단계 전환">${tbIc('lens')}<span class="dg-tb-lbl" id="dgZoomLbl">2x</span></button>
        <button type="button" class="dg-tb dg-tb-map" data-dg="actmap" title="액트 지도 — 디아블로2식 웨이포인트 (사냥터·던전)">${tbIc('map')}<span class="dg-tb-lbl">액트 지도</span></button>
        <button type="button" class="dg-tb dg-tb-icon" data-dg="settings" aria-label="설정" title="설정">${tbIc('menu')}</button>
      </div>
    </header>
    <aside class="dg-tut" id="dgTut" hidden aria-label="초코 여신의 안내">
      <div class="dg-tut-card">
        <div class="dg-tut-port"><img id="dgTutPortrait" src="./assets/sprite-choko-goddess.png" alt="초코 여신"></div>
        <div class="dg-tut-bubble">
          <div class="dg-tut-top"><b>초코 여신</b><em id="dgTutStep"></em><button type="button" class="dg-tut-min" id="dgTutMin" data-dg-act="tutorial-min" aria-label="안내 닫기" title="안내 닫기">×</button></div>
          <p class="dg-tut-line" id="dgTutLine"></p>
          <div class="dg-tut-actions">
            <button type="button" class="dg-tut-act" id="dgTutAct" data-dg-act="tutorial-act" hidden></button>
            <button type="button" class="dg-tut-skip" id="dgTutSkip" data-dg-act="tutorial-skip" aria-label="튜토리얼 건너뛰기">건너뛰기</button>
          </div>
        </div>
      </div>
      <button type="button" class="dg-tut-reopen" id="dgTutReopen" data-dg-act="tutorial-reopen" aria-label="초코 여신 안내 다시 열기" title="초코 여신 안내 다시 열기"><img src="./assets/sprite-choko-goddess.png" alt=""><span aria-hidden="true">✨</span></button>
    </aside>
    <div class="dg-bossbar" id="dgBossBar" hidden>
      <div class="dg-boss-emblem" aria-hidden="true">☠</div>
      <div class="dg-boss-name"><b>아즈고라스</b><i>불타는 심연의 군주</i><em id="dgBossEnrage" hidden>광폭화</em></div>
      <div class="dg-boss-track"><u id="dgBossFill"></u><span id="dgBossPct">100%</span></div>
    </div>
    <div class="dg-targetbar" id="dgTargetBar" hidden><b id="dgTargetName"></b><span class="dg-target-track"><u id="dgTargetFill"></u></span></div>
    <div class="dg-mhud" id="dgMHud" aria-hidden="true">
      <div class="dg-mhud-frame"><img id="dgMHudPort" src="./assets/sprites/sprite-warrior.png" alt=""><span class="dg-mhud-lv" id="dgMHudLv">Lv.1</span></div>
      <div class="dg-mhud-bars">
        <div class="dg-mhud-name"><b id="dgMHudName">아셀</b><em id="dgMHudCls">잿빛 기사</em></div>
        <div class="dg-mhud-hp"><u id="dgMHudHp"></u><span id="dgMHudHpNum">0/0</span></div>
        <div class="dg-mhud-mp"><u id="dgMHudMp"></u><span id="dgMHudMpNum">0/0</span></div>
        <div class="dg-mhud-xp"><u id="dgMHudXp"></u></div>
      </div>
    </div>
    <div class="dg-party" id="dgParty"></div>
    <div class="dg-quest" id="dgQuest"></div>
    <div class="dg-minimap"><canvas id="dgMinimap" width="220" height="220"></canvas><span class="dg-mm-label" id="dgMinimapFloor">1층</span><div class="dg-mm-frame" aria-hidden="true"></div></div>
    <div class="dg-skillbar">
      <span class="dg-wheel-plate" aria-hidden="true"></span>
      <div class="dg-xp"><u id="dgXpFill"></u><span id="dgXpText"></span></div>
      <div class="dg-slots" id="dgSlots"></div>
    </div>
    <div class="dg-joy" id="dgJoy" aria-label="가상 조이스틱"><div class="dg-joy-ring"></div><div class="dg-joy-knob" id="dgJoyKnob"></div></div>
    <button type="button" class="dg-attack" id="dgAttack" aria-label="기본 공격">${skillIconSvg('attack')}<span>공격</span></button>
    <button type="button" class="dg-dodge" id="dgDodge" aria-label="구르기 회피 (Space)">${skillIconSvg('dodge')}<span>회피</span><i class="dg-dodge-cd" aria-hidden="true"></i></button>
    <button type="button" class="dg-vact" id="dgVillageAct" aria-label="상호작용 — 시설·NPC·성문 열기" hidden><i>🤝</i><b>상호작용</b><em>시설 · NPC · 성문</em></button>
    <div class="dg-vlabels" id="dgVLabels"></div>
    <div class="dg-belt" id="dgBelt" aria-label="벨트 물약 4슬롯"></div>
    <div class="dg-interact" id="dgInteract" hidden></div>
    <div class="dg-banter" id="dgBanter" role="status" aria-live="polite"></div>
    <div class="dg-boss-clear" id="dgBossClear" hidden>
      <span class="dg-boss-clear-txt"><b>☠ 보스 격파!</b> <em id="dgBossClearTxt">전리품 흡수 중…</em></span>
      <button type="button" class="dg-btn primary" data-dg-act="boss-victory" id="dgBossNext">다음으로 ▸</button>
    </div>
    <aside class="dg-drawer" id="dgDrawer" hidden></aside>
    <div class="dg-modal" id="dgModal" hidden></div>
    <div class="dg-cutscene" id="dgCutscene" hidden>
      <video id="dgVideo" playsinline muted preload="metadata"></video>
      <div class="dg-cut-bar">
        <button type="button" class="dg-cut-btn" id="dgCutSound">🔊 소리 켜기</button>
        <button type="button" class="dg-cut-btn" id="dgCutSkip">건너뛰기 ▸</button>
      </div>
    </div>
    <div class="dg-rotate" id="dgRotate" hidden>
      <div class="dg-rotate-card">
        <div class="dg-rotate-ico" aria-hidden="true">📱↻</div>
        <b>📱 기기를 가로로 돌려주세요 (회전 잠금 해제)</b>
        <p>《다크 솔트》는 가로 화면에 맞춰져 있어요. 아이폰 제어 센터에서 <em>세로 방향 잠금</em>을 끄고 기기를 가로로 돌리면 안내가 사라지고 전투 화면이 넓어집니다.</p>
        <button type="button" class="dg-btn primary" data-dg-rotate-keep="1">세로로 계속 보기</button>
      </div>
    </div>
  `;
  fxEl = document.getElementById('dgFx');
  els.act = document.getElementById('dgAct');
  els.floorName = document.getElementById('dgFloorName');
  els.bossBar = document.getElementById('dgBossBar');
  els.bossFill = document.getElementById('dgBossFill');
  els.bossPct = document.getElementById('dgBossPct');
  els.bossEnrage = document.getElementById('dgBossEnrage');
  els.targetBar = document.getElementById('dgTargetBar');
  els.targetName = document.getElementById('dgTargetName');
  els.targetFill = document.getElementById('dgTargetFill');
  els.party = document.getElementById('dgParty');
  els.mhud = document.getElementById('dgMHud');
  els.mhudPort = document.getElementById('dgMHudPort');
  els.mhudLv = document.getElementById('dgMHudLv');
  els.mhudCls = document.getElementById('dgMHudCls');
  els.mhudHp = document.getElementById('dgMHudHp');
  els.mhudHpNum = document.getElementById('dgMHudHpNum');
  els.mhudMp = document.getElementById('dgMHudMp');
  els.mhudMpNum = document.getElementById('dgMHudMpNum');
  els.mhudXp = document.getElementById('dgMHudXp');
  els.quest = document.getElementById('dgQuest');
  els.minimap = document.getElementById('dgMinimap');
  els.minimapFloor = document.getElementById('dgMinimapFloor');
  els.xpFill = document.getElementById('dgXpFill');
  els.xpText = document.getElementById('dgXpText');
  els.slots = document.getElementById('dgSlots');
  els.joy = document.getElementById('dgJoy');
  els.joyKnob = document.getElementById('dgJoyKnob');
  els.attack = document.getElementById('dgAttack');
  els.dodge = document.getElementById('dgDodge');
  els.vlabels = document.getElementById('dgVLabels');
  els.belt = document.getElementById('dgBelt');
  els.interact = document.getElementById('dgInteract');
  els.banter = document.getElementById('dgBanter');
  els.bossClear = document.getElementById('dgBossClear');
  els.bossClearTxt = document.getElementById('dgBossClearTxt');
  els.bossNext = document.getElementById('dgBossNext');
  els.zoomBtn = document.getElementById('dgZoomBtn');
  els.drawer = document.getElementById('dgDrawer');
  // v88 — [모험] 탭 details/summary(toggle 은 버블되지 않아 캡처 단계에서 받는다) 열림 상태 기억.
  try {
    els.drawer.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!d || !d.classList || !d.classList.contains('dg-adv-sec')) return;
      if (!advOpenSecs) advOpenSecs = new Set();
      const id = d.dataset && d.dataset.advSec;
      if (!id) return;
      if (d.open) advOpenSecs.add(id); else advOpenSecs.delete(id);
    }, true);
  } catch (e) { /* noop */ }
  els.modal = document.getElementById('dgModal');
  els.cutscene = document.getElementById('dgCutscene');
  els.video = document.getElementById('dgVideo');
  els.rotate = document.getElementById('dgRotate');
  els.cutSound = document.getElementById('dgCutSound');
  els.cutSkip = document.getElementById('dgCutSkip');
  els.hurt = document.getElementById('dgHurt');
  els.autoBtn = document.getElementById('dgAutoBtn');
  els.tpBtn = document.getElementById('dgTpBtn');
  els.bossFlash = document.getElementById('dgBossFlash');
  els.vact = document.getElementById('dgVillageAct');
  els.tut = document.getElementById('dgTut');
  els.tutPortrait = document.getElementById('dgTutPortrait');
  els.tutStep = document.getElementById('dgTutStep');
  els.tutLine = document.getElementById('dgTutLine');
  els.tutAct = document.getElementById('dgTutAct');
  els.tutSkip = document.getElementById('dgTutSkip');
  els.tutMin = document.getElementById('dgTutMin');
  els.tutReopen = document.getElementById('dgTutReopen');
  // 스킬 바 — 기본 공격 + 직업 스킬 4 + 체력 물약 + 마나 물약(미니)
  buildSlotButtons('warrior');
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('is-touch');
  window.addEventListener('touchstart', () => document.body.classList.add('is-touch'), { once: true, passive: true });
  // BGM — 마음/대륙 town · 던전/보스 battle. 첫 사용자 제스처 후 재생(브라우저 자동재생 정책).
  bgm.el = document.createElement('audio');
  bgm.el.id = 'dgBgm'; bgm.el.loop = true; bgm.el.preload = 'none'; bgm.el.style.display = 'none';
  root.appendChild(bgm.el);
  const firstGesture = () => { if (bgm.enabled && bgm.cur) bgm.el.play?.().catch(() => {}); };
  document.addEventListener('pointerdown', firstGesture, { once: true, capture: true });
  window.addEventListener('keydown', firstGesture, { once: true, capture: true });
}

const bgm = { el: null, cur: null, enabled: true };
/** v4.4 — 스킬별 고유 SVG 아이콘(기본 공격·4직업×4스킬·체력/마나 물약·회피 = 20종, skill_icons.js). */
function skillIconImg(id) {
  return skillIconSvg(id);
}

/* v4.4 — 원형/부채꼴 스킬 휠: 허브(기본 공격/대형 #dgAttack) 둘레에 직업 스킬 1~4가 호를 이루고,
   물약(체력·마나)은 바깥쪽 미니 슬롯. 위치는 클래스로만 잡는다(CSS nth-child 의존 제거). */
function buildSlotButtons(cls) {
  const c = Rules.HERO_CLASSES[cls] ? cls : 'warrior';
  if (!els.slots || els.slots.dataset.class === c) return;
  els.slots.dataset.class = c;
  const bars = Rules.classSkillBars(c);
  let skillIdx = 0;
  const skillBtns = bars.map((sk) => {
    const isAttack = sk.id === 'attack';
    const isPotion = sk.id === 'potion_hp';
    let posCls = 'dg-slot-attack';
    if (!isAttack) {
      skillIdx += 1;
      posCls = isPotion ? 'dg-slot-potion dg-slot-hp' : ('dg-slot-skill dg-slot-s' + skillIdx);
    }
    const mpCost = sk.mp != null ? sk.mp : 0;
    const tip = (sk.desc || sk.name) + (mpCost > 0 ? ' · 마나 ' + mpCost : '');
    return `
    <button type="button" class="dg-slot ${posCls} ${isAttack ? 'is-attack' : ''}" data-skill="${sk.id}" data-mp="${mpCost}" title="${esc(tip)}" aria-label="${esc(sk.name + (sk.keyLabel ? ' (' + sk.keyLabel + ')' : ''))}">
      <span class="dg-slot-ico">${skillIconImg(sk.id)}</span>
      <span class="dg-slot-name">${esc(sk.name)}</span>
      <kbd class="dg-slot-key">${esc(sk.keyLabel)}</kbd>
      <i class="dg-slot-cd" data-cd="${sk.id}"></i>
      <b class="dg-slot-cdnum" data-cdnum="${sk.id}"></b>
      <em class="dg-slot-charge" data-charge="${sk.id}"></em>
    </button>`;
  }).join('');
  const mpPotion = `
    <button type="button" class="dg-slot dg-slot-mini dg-slot-potion dg-slot-mp" data-skill="${Rules.MANA_POTION.id}" data-mp="0" title="${esc(Rules.MANA_POTION.desc)}" aria-label="${esc(Rules.MANA_POTION.name)} (E)">
      <span class="dg-slot-ico">${skillIconImg('potion_mp')}</span>
      <kbd class="dg-slot-key">E</kbd><i class="dg-slot-cd" data-cd="potion_mp"></i><b class="dg-slot-cdnum" data-cdnum="potion_mp"></b><em class="dg-slot-charge" data-charge="potion_mp"></em>
    </button>`;
  els.slots.innerHTML = skillBtns + mpPotion;
}

/** BGM 전환 — town(마을·대륙) / battle(던전·보스) / null(정지). */
export function setBgm(kind) {
  if (!bgm.el) return;
  // Batch 5 — town(마을) / battle(던전) / boss(보스전) / field(야외 사냥 필드) 4트랙
  if (kind !== 'town' && kind !== 'battle' && kind !== 'boss' && kind !== 'field') { bgm.el.pause?.(); bgm.cur = null; return; }
  if (bgm.cur === kind) { if (bgm.enabled) bgm.el.play?.().catch(() => {}); return; }
  bgm.cur = kind;
  bgm.el.src = `./assets/audio/guild-bgm-${kind}.mp3`;
  bgm.el.volume = kind === 'boss' ? 0.5 : kind === 'battle' ? 0.42 : kind === 'field' ? 0.38 : 0.34;
  if (bgm.enabled) bgm.el.play?.().catch(() => {});
}
export function setBgmEnabled(on) {
  bgm.enabled = !!on && !(s() && s().settings && s().settings.sfx === false);
  if (!bgm.el) return;
  if (!bgm.enabled) bgm.el.pause?.();
  else if (bgm.cur) bgm.el.play?.().catch(() => {});
}

/* ── 입력 배선 ─────────────────────────────────────────── */
function wireInputs() {
  /* 루트 위임 활성화 — 데스크톱 click 과 iOS Safari 터치 탭(touchend)이 같은 경로를 쓴다.
     iOS Safari 는 스크롤/제스처 판정 중 버튼의 합성 click 을 먹어 버리는 경우가 있어(PR #157 charselect 와 같은 원인),
     🗺️ 액트 지도 같은 상단 메뉴·모달·드로어 버튼은 touchend 를 직접 받아 동작한다. */
  const activateFrom = (target) => {
    if (!target || !target.closest) return;
    const tb = target.closest('[data-dg]');
    if (tb) {
      const a = tb.dataset.dg;
      if (a === 'inventory') toggleDrawer('equip');
      else if (a === 'allies') toggleDrawer('allies');
      else if (a === 'guild') toggleDrawer('guild');
      else if (a === 'craft') toggleDrawer('craft');
      else if (a === 'adventure') toggleDrawer('adventure');
      else if (a === 'story') toggleDrawer('story');
      else if (a === 'actmap' || a === 'trade') openActMap();
      else if (a === 'auto') toggleAutoHunt();
      else if (a === 'camzoom') cycleCameraZoom();
      else if (a === 'settings') env.onOpenSettings?.();
      return;
    }
    const rk = target.closest('[data-dg-rotate-keep]');
    if (rk) { rotateDismissed = true; updateRotateGuide(); return; }
    const qt = target.closest('[data-dg-q]');
    if (qt) { toggleQuestBox(); return; }
    const sk = target.closest('[data-skill]');
    if (sk && engine) { engine.cast(sk.dataset.skill); return; }
    const act = target.closest('[data-dg-act]');
    if (act) { handleAction(act.dataset.dgAct, act.dataset); return; }
    const close = target.closest('[data-dg-close]');
    if (close) { closeModal(); return; }
    const va = target.closest('#dgVillageAct');
    if (va && engine) { if (engine.villageNear && engine.villageNear()) engine.interactNearest(); else env.toast?.('시설·NPC·성문 가까이 다가가세요'); return; }
    const vlab = target.closest('[data-village]');
    if (vlab) { interactVillage(vlab.dataset.village); return; }
  };
  const TAP_SEL = '[data-dg],[data-dg-act],[data-dg-rotate-keep],[data-dg-q],[data-skill],[data-dg-close],[data-village],#dgVillageAct';
  // 드로어 바깥 판정에서 제외할 '창을 여는 UI·컨트롤' — 드로어 내부·상단바·모달·설정 시트·근접 프롬프트·
  // 마을 시설 라벨/버튼([상호작용])·각종 탭 컨트롤은 빈 바깥이 아니다(시설 라벨 탭이 연 창을 바로 닫던 회귀 방지).
  const DRAWER_OUTSIDE_GUARD_SEL = `${TAP_SEL}, #dgDrawer, .dg-topbar, #dgModal, #sheet, #dgInteract, #dgVLabels`;
  const tapNow = () => (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  let lastTouchTapAt = 0;
  // 모달 백드롭(빈 바깥 영역) 클릭 — 반드시 #dgModal 자체가 타깃일 때만 닫는다.
  const tapModalBackdrop = (t) => {
    if (!els.modal || els.modal.hidden) return false;
    if (t !== els.modal) return false;
    closeModal();
    return true;
  };
  // 드로어 바깥 클릭으로 닫기 — '이 탭 전부터 드로어가 열려 있었고', 탭 지점이 드로어·상단바·모달·설정 시트·
  // 창을 여는 UI가 아닌 빈 바깥일 때만 닫는다. 방금 연 창은 같은 이벤트/마이크로태스크에서 닫지 않는다.
  const closeDrawerIfOutside = (t) => {
    if (!drawer || !els.drawer || els.drawer.hidden) return;
    if (drawerOpenedPulse) return; // 시설 라벨·[상호작용] 탭이 직전에 연 창 — 같은 탭에서 바로 닫지 않는다
    if (!t || !t.closest) return;
    if (t.closest(DRAWER_OUTSIDE_GUARD_SEL)) return;
    closeDrawer();
  };
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (tapModalBackdrop(t)) return;
    const el = t && t.closest ? t.closest(TAP_SEL) : null;
    if (!el) { closeDrawerIfOutside(t); return; }
    // 터치 탭 직후 따라오는 iOS 고스트 click 무시(터치 연타 자체는 touchend 에서 항상 동작)
    if (tapNow() - lastTouchTapAt < 500) return;
    activateFrom(t);
    // activateFrom이 연 창(드로어/모달)은 같은 탭에서 닫지 않는다 — 바깥 닫기는 위 !el(빈 영역) 경로에서만.
  });
  let tsx = 0, tsy = 0, tMoved = false;
  root.addEventListener('touchstart', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t) { tsx = t.clientX; tsy = t.clientY; }
    tMoved = false;
  }, { passive: true });
  root.addEventListener('touchmove', (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (t && (Math.abs(t.clientX - tsx) > 14 || Math.abs(t.clientY - tsy) > 14)) tMoved = true; // 스크롤·드래그는 탭이 아님
  }, { passive: true });
  root.addEventListener('touchcancel', () => { tMoved = true; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (tMoved || (e.touches && e.touches.length)) return;
    const t = e.target;
    if (tapModalBackdrop(t)) { lastTouchTapAt = tapNow(); if (e.cancelable) e.preventDefault(); return; }
    const el = t && t.closest ? t.closest(TAP_SEL) : null;
    if (!el) { closeDrawerIfOutside(t); return; }
    if (!root.contains(el)) return;
    if (el.matches && el.matches('input, textarea, select, option, a[href]')) return;
    lastTouchTapAt = tapNow();
    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제(위 500ms 무시와 이중 방어)
    activateFrom(t);
    // activateFrom이 연 창(드로어/모달)은 같은 탭에서 닫지 않는다 — 바깥 닫기는 위 !el(빈 영역) 경로에서만.
  }, { passive: false });
  // Esc — ui.js의 단일 키다운 핸들러가 최상단 설정 시트 다음으로 handleDungeonEscape()를 호출해
  // 모달 → 드로어를 1회당 1개씩만 닫는다(여기서 별도 window 리스너를 두면 Esc 한 번에 둘 다 닫혀 회귀).
  // 조이스틱
  const joy = els.joy;
  let joyId = null;
  const joyMove = (e) => {
    if (joyId !== e.pointerId) return;
    const r = joy.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let dx = (e.clientX - cx) / (r.width * 0.42), dy = (e.clientY - cy) / (r.height * 0.42);
    const n = Math.hypot(dx, dy);
    if (n > 1) { dx /= n; dy /= n; }
    els.joyKnob.style.transform = `translate(${(dx * r.width * 0.26).toFixed(1)}px, ${(dy * r.height * 0.26).toFixed(1)}px)`;
    engine?.setMove(dx, dy);
  };
  joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture?.(e.pointerId); joyMove(e); e.preventDefault(); });
  joy.addEventListener('pointermove', joyMove);
  const joyEnd = (e) => { if (joyId !== e.pointerId) return; joyId = null; els.joyKnob.style.transform = 'translate(0,0)'; engine?.setMove(0, 0); };
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
  // 공격 버튼
  els.attack.addEventListener('pointerdown', (e) => { e.preventDefault(); els.attack.classList.add('down'); engine?.setAttackHeld(true); engine?.cast('attack'); });
  const atkUp = () => { els.attack.classList.remove('down'); engine?.setAttackHeld(false); };
  els.attack.addEventListener('pointerup', atkUp); els.attack.addEventListener('pointercancel', atkUp); els.attack.addEventListener('pointerleave', atkUp);
  // POE2식 긴급 구르기 회피 버튼
  els.dodge.addEventListener('pointerdown', (e) => { e.preventDefault(); els.dodge.classList.add('down'); engine?.dodge(); setTimeout(() => els.dodge.classList.remove('down'), 220); });
  // 컷신
  els.cutSound.addEventListener('click', () => {
    if (!els.video) return;
    els.video.muted = !els.video.muted;
    els.video.volume = 0.85;
    els.cutSound.textContent = els.video.muted ? '🔊 소리 켜기' : '🔇 소리 끄기';
  });
  els.cutSkip.addEventListener('click', () => endCutscene(true));
  // ?v=89 — 컷신이 너무 짧게 끝난다는 피드백: 종영 후 마지막 장면을 잠시 여운으로 보여 준다.
  els.video.addEventListener('ended', () => { clearTimeout(playCutscene._hold); playCutscene._hold = setTimeout(() => endCutscene(false), 1100); });
  els.video.addEventListener('error', () => endCutscene(true));
  els.video.addEventListener('loadeddata', () => { els.video.play?.().catch(() => {}); });
  els.video.addEventListener('loadedmetadata', () => {
    // 실제 영상 길이 + 여운(1.1s) + 안전 여유 — 12초 고정 타임아웃이 긴 컷신을 중간에 끊지 않도록.
    const dur = Number(els.video.duration);
    if (cutscene && Number.isFinite(dur) && dur > 0) {
      const n = cutscene.act;
      clearTimeout(playCutscene._t);
      playCutscene._t = setTimeout(() => { if (cutscene && cutscene.act === n) endCutscene(true); }, Math.max(12000, Math.ceil(dur * 1000) + 3600));
    }
  });
  ensureOverlayPauseObserver();
}

/** Batch 5 — 🤖 자동 사냥 토글(던전·야외 필드 전용, 마을에서는 꺼짐). */
function toggleAutoHunt() {
  if (!engine) return;
  const st = s();
  const run = st.rpg && st.rpg.dungeon ? st.rpg.dungeon.activeRun : null;
  const inVillage = run && run.floor === 0;
  if (inVillage) { env.toast?.('자동 사냥은 던전·야외 필드에서만 켜집니다'); return; }
  const on = engine.setAutoHunt(!engine.isAutoHunt());
  updateAutoBtn(on, inVillage);
  env.toast?.(on ? '🤖 자동 사냥 ON — 수동 조작하면 즉시 우선합니다' : '🤖 자동 사냥 OFF');
  env.play?.('tap');
}
function updateAutoBtn(on, inVillage) {
  if (!els.autoBtn) return;
  els.autoBtn.hidden = !!inVillage;
  els.autoBtn.classList.toggle('on', !!on);
  els.autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  const al = document.getElementById('dgAutoLbl');
  if (al) al.textContent = on ? '자동 ON' : '자동 OFF';
}
/* 🎨 상단 메뉴 활성 탭 표시 — 열려 있는 드로어 탭/액트 지도에 호박빛 보석 발광(.on)을 켠다. */
function syncTopActive() {
  if (!root) return;
  const tabMap = { equip: 'inventory', allies: 'allies', guild: 'guild', craft: 'craft', adventure: 'adventure', story: 'story' };
  const act = drawer ? (tabMap[drawer.tab] || null) : null;
  const mapOn = !!(modal && modal.type === 'actmap');
  root.querySelectorAll('.dg-topbar .dg-tb[data-dg]').forEach((b) => {
    const k = b.dataset.dg;
    if (k === 'auto' || k === 'camzoom' || k === 'settings') return;
    const on = k === 'actmap' ? mapOn : k === act;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function handleAction(act, data) {
  switch (act) {
    case 'equip': env.dispatch({ type: 'DUNGEON_EQUIP', uid: data.uid }); break;
    case 'auto-equip': autoEquipBest(); break;
    case 'unequip': env.dispatch({ type: 'DUNGEON_UNEQUIP', slot: data.slot }); break;
    /* v88 — 단건 분해는 1단계 확인을 거친다(추천·고강화 장비 실수 소멸 방지). */
    case 'salvage': {
      if (!drawer) break;
      if (drawer.confirmSalvage === data.uid) {
        drawer.confirmSalvage = null;
        env.dispatch({ type: 'DUNGEON_SALVAGE', uid: data.uid });
        drawer.selUid = null;
        renderDrawer();
      } else {
        drawer.confirmSalvage = data.uid;
        renderDrawer();
      }
      break;
    }
    case 'salvage-cancel': if (drawer) { drawer.confirmSalvage = null; renderDrawer(); } break;
    case 'enhance': env.dispatch({ type: 'DUNGEON_ENHANCE', uid: data.uid }); renderDrawer(); break;
    case 'craft': env.dispatch({ type: 'DUNGEON_CRAFT', recipeId: data.recipe }); if (modal && modal.type === 'alchemist') renderModal(); break;
    case 'socket-gem': env.dispatch({ type: 'DUNGEON_SOCKET_GEM', uid: data.uid, gemId: data.gem }); renderDrawer(); break;
    case 'extract-gem': env.dispatch({ type: 'DUNGEON_EXTRACT_GEM', uid: data.uid, socketIndex: Number(data.idx) }); renderDrawer(); break;
    case 'select': if (drawer) { const next = drawer.selUid === data.uid ? null : data.uid; if (next !== drawer.selUid) drawer.confirmSalvage = null; drawer.selUid = next; renderDrawer(); } break;
    case 'bag-filter-grade': if (drawer) { drawer.gradeFilter = data.grade || 'all'; renderDrawer(); } break;
    case 'bag-filter-slot': if (drawer) { drawer.slotFilter = data.slot || 'all'; renderDrawer(); } break;
    case 'drawer-tab': if (drawer) { drawer.tab = data.tab; drawer.selUid = null; drawer.confirmSalvage = null; renderDrawer(); } break;
    /* ── Batch 2 (블록 6~10) 길드 어댑터 ── */
    case 'guild-upgrade': env.dispatch({ type: 'GUILD_UPGRADE', facilityId: data.facility }); renderDrawer(); break;
    case 'bestiary-claim': env.dispatch({ type: 'GUILD_BESTIARY_CLAIM', speciesId: data.species }); renderDrawer(); break;
    case 'orb-use': env.dispatch({ type: 'GUILD_ORB_USE', uid: data.uid, orbId: data.orb }); renderDrawer(); break;
    case 'passive-alloc': env.dispatch({ type: 'GUILD_PASSIVE_ALLOCATE', nodeId: data.node }); renderDrawer(); break;
    case 'passive-refund': env.dispatch({ type: 'GUILD_PASSIVE_REFUND', nodeId: data.node }); renderDrawer(); break;
    case 'passive-reset': env.dispatch({ type: 'GUILD_PASSIVE_RESET' }); renderDrawer(); break;
    case 'gem-link': env.dispatch({ type: 'GUILD_GEM_LINK', skillId: data.skillId, gemId: data.gem }); renderDrawer(); break;
    case 'gem-unlink': env.dispatch({ type: 'GUILD_GEM_UNLINK', skillId: data.skillId, gemId: data.gem }); renderDrawer(); break;
    case 'rift-enter': closeModal(); env.dispatch({ type: 'GUILD_ABYSS_RIFT', stage: Number(data.stage) }); break;
    case 'drawer-close': closeDrawer(); break;
    case 'hire': env.dispatch({ type: 'DUNGEON_HIRE', mercId: data.id }); break;
    case 'ally-toggle': env.dispatch({ type: 'DUNGEON_TOGGLE_ALLY', id: data.id }); if (engine) engine.syncState(s()); break;
    // ?v=89 (M10) — 포탈 층 선택도 액트 지도와 같은 잠금 게이트를 거친다(이전 막 완료 전 2·3층 직행 차단).
    case 'warp': {
      const lk = Act1FixV89.floorLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(s())), Number(data.floor));
      if (lk.locked) { env.toast?.(lk.message); renderModal(); break; }
      closeModal(); env.dispatch({ type: 'DUNGEON_WARP', floor: Number(data.floor) }); break;
    }
    case 'field-open': modal = { type: 'field' }; renderModal(); break;
    case 'field-go': closeModal(); env.dispatch({ type: 'DUNGEON_ENTER_FIELD', act: Number(data.act) || 0 }); break;
    case 'field-back': closeModal(); env.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); break;
    case 'buy': env.dispatch({ type: 'DUNGEON_BUY_POTION', kind: data.kind }); closeModal(); break;
    case 'inn': env.dispatch({ type: 'DUNGEON_INN' }); break;
    case 'to-village': closeModal(); if (s().phase === 'DUNGEON' && s().rpg.dungeon.activeRun && s().rpg.dungeon.activeRun.floor === 0) closeDrawer(); else env.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); break;
    case 'to-trade': openActMap(); break;
    /* ── Batch 3 — 액트 지도(웨이포인트) · 가로 안내 ── */
    case 'actmap-open': openActMap(); break;
    case 'actmap-go': actMapGo(data.act); break;
    case 'actmap-rift-dec': riftPick = Math.max(1, riftPick - 1); renderModal(); break;
    case 'actmap-rift-inc': riftPick = Math.min(Rules.MUSE.EndgameAbyss.ABYSS_MAX_STAGE, riftPick + 1); renderModal(); break;
    case 'rotate-keep': rotateDismissed = true; updateRotateGuide(); break;
    case 'next-run': closeModal(); env.dispatch({ type: 'DUNGEON_NEXT_RUN' }); break;
    case 'beat-choice': {
      const idx = Number(data.idx);
      const beat = modal && modal.beat;
      env.dispatch({ type: 'DUNGEON_STORY_CHOICE', beatId: beat.id, choiceIndex: idx });
      modal = { type: 'beat', beat, reply: (beat.choices[idx] || {}).reply || '' };
      renderModal();
      break;
    }
    case 'beat-next': {
      const beat = modal && modal.beat;
      if (beat) env.dispatch({ type: 'DUNGEON_STORY_SEEN', beatId: beat.id });
      if (modal && modal.reply) { closeModal(); }
      else {
        const next = Story.pendingBeats(s()).find((b) => !beat || b.id !== beat.id);
        if (next) showBeat(next); else closeModal();
      }
      break;
    }
    case 'cut-play': playCutscene(data.act, { force: true }); break;
    case 'modal-close': closeModal(); break;
    case 'village-act': if (engine) { if (engine.villageNear && engine.villageNear()) engine.interactNearest(); else env.toast?.('시설·NPC·성문 가까이 다가가세요'); } break;
    case 'bulk-sell': bulkSellCommon(); break;
    case 'continue-run': closeModal(); env.dispatch({ type: 'DUNGEON_NEXT_RUN' }); break;
    /* ── 핫픽스 — 보스 격파 후 전리품 회수·정산 흐름 ── */
    case 'boss-victory': {
      // 자동 전환 타이머 없음 — 유저가 바닥 전리품을 감상·회수한 뒤 [다음으로]를 눌러야 승리 정산으로 넘어간다.
      const tel = engine && engine.runTelemetry ? engine.runTelemetry() : null;
      env.dispatch({ type: 'DUNGEON_VICTORY', elapsedSec: tel ? tel.elapsedSec : undefined });
      break;
    }
    case 'victory-open-bag': {
      // BOSS SLAIN 정산 창에서 방금 얻은 전리품을 누르면 가방 [장비] 탭을 그 아이템이 선택된 채로 연다.
      victoryAway = true;
      closeModal(true);
      drawer = { tab: 'equip', selUid: data.uid || null };
      if (els.drawer) els.drawer.hidden = false;
      renderDrawer();
      break;
    }
    /* ── Batch 4 — 정본 4차 · 디아2 핵심 ── */
    case 'advance': env.dispatch({ type: 'GUILD_ADVANCE', branchId: data.branch }); renderDrawer(); break;
    case 'awaken': env.dispatch({ type: 'GUILD_AWAKEN' }); renderDrawer(); break;
    case 'pvp-duel': env.dispatch({ type: 'GUILD_PVP_DUEL', rivalId: data.rival || undefined }); renderDrawer(); break;
    case 'exp-dispatch': env.dispatch({ type: 'GUILD_EXPEDITION_DISPATCH', mercId: data.merc, site: data.site }); renderDrawer(); break;
    case 'exp-settle': env.dispatch({ type: 'GUILD_EXPEDITION_SETTLE', expeditionId: data.exp }); renderDrawer(); break;
    case 'exp-recall': env.dispatch({ type: 'GUILD_EXPEDITION_RECALL', expeditionId: data.exp }); renderDrawer(); break;
    case 'relic-buy': env.dispatch({ type: 'GUILD_RELIC_BUY' }); renderDrawer(); renderModalIfOpen(); break;
    case 'appraise': env.dispatch({ type: 'GUILD_APPRAISE', relicId: data.relic }); renderDrawer(); break;
    case 'charm-place': env.dispatch({ type: 'GUILD_CHARM_PLACE', uid: data.uid }); renderDrawer(); break;
    case 'charm-return': env.dispatch({ type: 'GUILD_CHARM_RETURN', uid: data.uid }); renderDrawer(); break;
    case 'vault-deposit': env.dispatch({ type: 'GUILD_VAULT_DEPOSIT', uid: data.uid }); renderDrawer(); break;
    case 'vault-withdraw': env.dispatch({ type: 'GUILD_VAULT_WITHDRAW', uid: data.uid }); renderDrawer(); break;
    case 'belt-stock': env.dispatch({ type: 'GUILD_BELT_STOCK', potionId: data.potion, count: Number(data.count) || 1 }); renderDrawer(); renderModalIfOpen(); break;
    case 'belt-use': env.dispatch({ type: 'GUILD_BELT_USE', slot: Number(data.slot) }); break;
    case 'tp-open': case 'tp-quick': closeModal(); {
      const p = engine && engine.playerPos ? engine.playerPos() : { x: 0, z: 0 };
      if (data.type === 'tp-quick' && typeof env.toast === 'function') env.toast('🌀 타운 포탈 시전 — 발밑 푸른 마법진이 열리며 거점 마을로 귀환');
      const go = () => env.dispatch({ type: 'GUILD_TOWN_PORTAL', x: p.x, z: p.z });
      // v4.9 — 즉시 순간이동 대신 발밑 푸른 마법진 타운 포탈이 열린 뒤 귀환한다(엔진 없으면 즉시 폴백).
      if (engine && typeof engine.startTownPortal === 'function' && engine.startTownPortal(go)) { renderDrawer(); break; }
      go();
      renderDrawer();
      break;
    }
    case 'portal-reenter': env.dispatch({ type: 'GUILD_PORTAL_REENTER' }); closeDrawer(); closeModal(); break;
    case 'diff-set': env.dispatch({ type: 'GUILD_DIFFICULTY_SET', difficulty: data.diff }); renderModalIfOpen(); renderDrawer(); break;
    case 'cube-transmute': {
      let ing = [];
      try { ing = JSON.parse(data.ing || '[]'); } catch (e) { ing = []; }
      env.dispatch({ type: 'GUILD_CUBE_TRANSMUTE', ingredients: ing });
      renderDrawer();
      break;
    }
    /* ── Batch 6 — 완전체 ── */
    case 'tutorial-skip': env.dispatch({ type: 'B6_TUTORIAL_SKIP' }); updateTutorialUi(); break;
    // v4.3 — 가이드 말풍선 [×] 닫기 / 미니 아이콘으로 다시 열기(닫힘 상태는 localStorage 에 기억)
    case 'tutorial-min': tutMinimized = true; try { localStorage.setItem(TUT_MIN_KEY, '1'); } catch (e) { /* */ } applyTutMin(); break;
    case 'tutorial-reopen': tutMinimized = false; try { localStorage.removeItem(TUT_MIN_KEY); } catch (e) { /* */ } applyTutMin(); break;
    case 'tutorial-act': tutorialAct(data.dgMode); break;
    case 'tutorial-focus': if (data.close) closeModal(); tutorialFocus(); break;
    case 'choko-open': modal = { type: 'choko' }; env.dispatch({ type: 'B6_GODDESS_TALK' }); renderModalIfOpen(); break;
    case 'b6-goddess-bless': env.dispatch({ type: 'B6_GODDESS_BLESS' }); renderModalIfOpen(); renderDrawer(); break;
    case 'b6-goddess-relay-claim': env.dispatch({ type: 'B6_GODDESS_RELAY_CLAIM' }); renderModalIfOpen(); renderDrawer(); break;
    case 'tavern-open': modal = { type: 'tavern' }; renderModal(); break;
    case 'b6-tavern-dice': env.dispatch({ type: 'B6_TAVERN_DICE', bet: Number(data.bet) || 10 }); renderModalIfOpen(); renderDrawer(); break;
    case 'b6-tavern-gacha': env.dispatch({ type: 'B6_TAVERN_GACHA' }); renderModalIfOpen(); renderDrawer(); break;
    case 'b6-story-accept': env.dispatch({ type: 'B6_STORY_ACCEPT', questId: data.quest }); renderDrawer(); break;
    case 'b6-story-complete': env.dispatch({ type: 'B6_STORY_COMPLETE', questId: data.quest }); renderDrawer(); break;
    case 'b6-rw-insert': env.dispatch({ type: 'B6_RUNEWORD_INSERT', uid: data.uid, runes: String(data.runes || '').split(',').filter(Boolean) }); renderDrawer(); break;
    case 'b6-rw-reset': env.dispatch({ type: 'B6_RUNEWORD_RESET', uid: data.uid }); renderDrawer(); break;
    case 'b6-cow-unlock': env.dispatch({ type: 'B6_COW_UNLOCK' }); renderDrawer(); break;
    case 'b6-uber-unlock': env.dispatch({ type: 'B6_UBER_UNLOCK' }); renderDrawer(); break;
    case 'b6-uber-fight': env.dispatch({ type: 'B6_UBER_FIGHT', bossId: data.boss }); renderDrawer(); break;
    case 'b6-charm-place': env.dispatch({ type: 'B6_CHARM_PLACE', instanceId: data.id }); renderDrawer(); break;
    case 'b6-charm-remove': env.dispatch({ type: 'B6_CHARM_REMOVE', instanceId: data.id }); renderDrawer(); break;
    case 'b6-charm-discard': env.dispatch({ type: 'B6_CHARM_DISCARD', instanceId: data.id }); renderDrawer(); break;
    case 'b6-craft': env.dispatch({ type: 'B6_CRAFT_RECIPE', recipeId: data.recipe }); renderDrawer(); break;
    case 'b6-craft-dispose': env.dispatch({ type: 'B6_CRAFT_DISPOSE', instanceId: data.id }); renderDrawer(); break;
    case 'b6-wp-travel': env.dispatch({ type: 'B6_WAYPOINT_TRAVEL', waypointId: data.wp }); renderDrawer(); break;
    case 'b6-recover-corpse': env.dispatch({ type: 'B6_RECOVER_CORPSE' }); renderDrawer(); break;
    case 'b6-skill-invest': env.dispatch({ type: 'B6_SKILL_INVEST', skillId: data.skill }); renderDrawer(); break;
    case 'b6-skill-respec': env.dispatch({ type: 'B6_SKILL_RESPEC' }); renderDrawer(); break;
    case 'b6-loot-take': env.dispatch({ type: 'B6_LOOT_TAKE', dropId: data.drop }); renderDrawer(); break;
    case 'b6-map-open': env.dispatch({ type: 'B6_MAP_EVENT_OPEN', eventId: data.ev, nowMs: b6NowMs() }); renderDrawer(); break;
    case 'b6-map-settle': env.dispatch({ type: 'B6_MAP_EVENT_SETTLE', eventId: data.ev }); renderDrawer(); break;
    case 'b6-journey-claim': env.dispatch({ type: 'B6_JOURNEY_CLAIM', milestoneId: data.ms }); renderDrawer(); break;
    case 'b6-su-equip': env.dispatch({ type: 'B6_SU_EQUIP', id: data.id }); renderDrawer(); break;
    case 'b6-su-unequip': env.dispatch({ type: 'B6_SU_UNEQUIP', slot: data.slot }); renderDrawer(); break;
    case 'b6-enc-choice': env.dispatch({ type: 'B6_ENCOUNTER_RESOLVE', choiceId: data.choice }); renderDrawer(); break;
    case 'b6-wb-claim': env.dispatch({ type: 'B6_WORLDBOSS_CLAIM' }); renderDrawer(); break;
    case 'b6-nem-claim': env.dispatch({ type: 'B6_NEMESIS_CLAIM', rewardId: data.reward }); renderDrawer(); break;
    case 'b6-hc-start': env.dispatch({ type: 'B6_HARDCORE_START' }); renderDrawer(); break;
    case 'b6-hc-abandon': env.dispatch({ type: 'B6_HARDCORE_ABANDON' }); renderDrawer(); break;
    case 'b6-hc-finalize': env.dispatch({ type: 'B6_HARDCORE_FINALIZE' }); renderDrawer(); break;
    default: break;
  }
}
function b6NowMs() { const g = GuildModules.guildOf(s()); return 10000 + Math.floor(Number(g.b6 && g.b6.seq ? g.b6.seq.event : 0) || 0) * 1000 + 500; }

/* ── Batch 3 — 액트 지도(디아블로2식 웨이포인트) · 가로 모드 안내 ────────────
 * 소금·마차 턴제(세계지도·상인 거래) UI는 제거했다. 상단 🗺️ 액트 지도 버튼과 길드 보급소 시설이
 * 이 패널을 열고, 지도 위 4개 액트 랜드마크 웨이포인트 핀을 탭하면 즉시 해당 던전/균열로 출정한다. */
function openActMap() {
  closeDrawer();
  const st = s();
  const guild = st.rpg && st.rpg.guild ? GuildModules.guildOf(st) : null;
  const highest = guild && guild.abyss ? (guild.abyss.highestCleared || 0) : 0;
  riftPick = Math.max(1, Math.min(Rules.MUSE.EndgameAbyss.ABYSS_MAX_STAGE, highest + 1));
  modal = { type: 'actmap' };
  renderModal();
}
function actMapGo(act) {
  const st = s();
  const run = st.rpg && st.rpg.dungeon ? st.rpg.dungeon.activeRun : null;
  const curFloor = run ? run.floor : 0;
  if (act === 'village') { closeModal(); if (curFloor !== 0) env.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); closeDrawer(); return; }
  // ?v=89 (M10) — 이전 막을 완료하기 전에는 다음 막(2·3막·균열)으로 직행할 수 없다. 해금 원천은 야외 필드 관문과 같은 b5.townField 다.
  const lock = Act1FixV89.actLockState(GuildModules.batch5ActProgress(GuildModules.guildOf(st)), act, { currentFloor: curFloor });
  if (lock.locked) { env.toast?.(lock.message); return lock.message; }
  // ?v=89 (M10) — 진행 중인 잠금 액트의 현재 층(구세이브)은 '다시 도전'도 새 원정을 열지 않는다: 거점 경유 DUNGEON_WARP 는 fsm 권위 게이트가 거부하므로
  //   지금 층에서 계속 진행(resume)만 허용하고 모달만 닫는다.
  if (lock.alreadyThere) { closeModal(); env.toast?.('이미 진행 중인 원정입니다 — 현재 층에서 계속 진행하세요.'); return '이미 진행 중인 원정입니다 — 현재 층에서 계속 진행하세요.'; }
  if (act === 'act4') {
    closeModal();
    if (curFloor !== 0) env.dispatch({ type: 'DUNGEON_TO_VILLAGE' });
    env.dispatch({ type: 'GUILD_ABYSS_RIFT', stage: riftPick });
    env.play?.('portal');
    return;
  }
  const def = ACT_MAP_ACTS.find((a) => a.id === act);
  if (!def || !def.floor) return;
  closeModal();
  // 어느 층에서든 웨이포인트 탭 = 즉시 출정(거점을 거쳐 해당 층으로)
  if (curFloor !== 0) env.dispatch({ type: 'DUNGEON_TO_VILLAGE' });
  env.dispatch({ type: 'DUNGEON_WARP', floor: def.floor });
  env.play?.('portal');
}
function tryLockLandscape() {
  try {
    if (screen && screen.orientation && typeof screen.orientation.lock === 'function') {
      const p = screen.orientation.lock('landscape');
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  } catch (e) { /* 미지원 브라우저(데스크톱·iOS) — 세로 안내 오버레이로 대체 */ }
}
function updateRotateGuide() {
  if (!els.rotate) return;
  const vv = window.visualViewport;
  const vw = vv ? vv.width : window.innerWidth;
  const vh = vv ? vv.height : window.innerHeight;
  let mqPortrait = false;
  try { mqPortrait = !!(window.matchMedia && window.matchMedia('(orientation: portrait)').matches); } catch (e) { mqPortrait = false; }
  const portrait = mqPortrait || vh > vw;
  const show = isOpen() && portrait && !rotateDismissed;
  els.rotate.hidden = !show;
  if (root) root.classList.toggle('dg-portrait', show);
  // 가로 전환 즉시 3D 캔버스를 visualViewport 100dvh(--vvh)에 맞춘다.
  if (isOpen() && engine && !portrait) {
    try { document.documentElement.style.setProperty('--vvh', Math.round(vh) + 'px'); engine.resize(); } catch (e) { /* */ }
  }
}
export function lockDungeonLandscape() { tryLockLandscape(); }
export function refreshRotateGuide() { updateRotateGuide(); }

/* ── Batch 6 — 온보딩: 화면 왼쪽 초코 여신 말풍선 가이드 + 금빛 펄스 하이라이트 ──
 * 유저 조작을 빼앗지 않는다 — 15Hz HUD 갱신에서 setNavTarget 을 반복 호출하지 않는다.
 * [성문 이동]·[게시판 이동] 버튼을 누를 때만 1회 길찾기를 걸고, 유저가 직접 조작(키·조이스틱·클릭)하면
 * 엔진의 수동 입력 처리가 navTarget 을 즉시 지운다. */
function isVillageScene(st) {
  return !!(st && st.rpg && st.rpg.dungeon && st.rpg.dungeon.activeRun && st.rpg.dungeon.activeRun.floor === 0);
}
const TUT_GATE_NAV = Object.freeze({ x: -22.0, z: 0.8 });    // v4.5 큰 마을 — 서쪽 잿빛 성문
const TUT_BOARD_NAV = Object.freeze({ x: -13.2, z: 11.2 });  // 길드 의뢰 게시판
/** 1회성 길찾기 — 버튼을 눌렀을 때만 호출한다. 수동 조작이 들어오면 엔진이 navTarget 을 지운다. */
function tutorialNavOnce(x, z, toastText) {
  if (!engine || !engine.setNavTarget) return false;
  if (engine.setAutoHunt) engine.setAutoHunt(false);
  engine.setNavTarget(x, z);
  if (toastText) env.toast?.(toastText);
  env.play?.('tap');
  return true;
}
function tutorialAct(mode) {
  const st = s(); if (!st) return;
  if (mode === 'equip') { toggleDrawer('equip', true); setTimeout(updateTutorialUi, 30); return; }
  if (mode === 'gate') {
    if (!isVillageScene(st)) { modal = { type: 'field' }; renderModal(); return; }
    closeDrawer();
    tutorialNavOnce(TUT_GATE_NAV.x, TUT_GATE_NAV.z, '✨ 초코 여신의 안내 — 서쪽 잿빛 성문으로 이동합니다 (직접 조작하면 멈춥니다)');
    setTimeout(updateTutorialUi, 30);
    return;
  }
  if (mode === 'board') {
    if (!isVillageScene(st)) return;
    closeDrawer();
    tutorialNavOnce(TUT_BOARD_NAV.x, TUT_BOARD_NAV.z, '📜 길드 게시판으로 이동합니다 (직접 조작하면 멈춥니다)');
    setTimeout(updateTutorialUi, 30);
  }
}
const TUT_GUIDES = Object.freeze({
  1: Object.freeze({ step: '1 / 3', line: '수습 모험가님, 어서 오세요 ✨ 장비 가방에 초보 장비를 넣어 두었어요. <b>[장비]</b>에서 바로 착용해 보세요!', mode: 'equip', btn: '장비 열기' }),
  2: Object.freeze({ step: '2 / 3', line: '착용 완료! 이제 서쪽 <b>잿빛 성문</b>으로 나가 ‘피의 황야’ 첫 사냥을 시작해요.', mode: 'gate', btn: '성문 이동' }),
  3: Object.freeze({ step: '3 / 3', line: '첫 적을 처치하고 전리품을 획득해 보세요 — 제 축복이 함께합니다 ✨', mode: null, btn: '' }),
  gear: Object.freeze({ step: '', line: '🎁 초보 장비 획득 — <b>[장비]</b>에서 비교·장착해 보세요!', mode: 'equip', btn: '장비 열기' }),
  board: Object.freeze({ step: '', line: '📜 Act I 퀘스트 — <b>길드 게시판</b>에서 의뢰를 확인해 보세요!', mode: 'board', btn: '게시판 이동' }),
});
// v4.3 — 초코 여신 안내 말풍선 접기 상태(기본 펼침, [×] 로 닫으면 작은 미니 아이콘만 남는다)
const TUT_MIN_KEY = 'dg.tutMin';
let tutMinimized = false;
try { tutMinimized = localStorage.getItem(TUT_MIN_KEY) === '1'; } catch (e) { /* */ }
function applyTutMin() {
  if (!els.tut) return;
  els.tut.classList.toggle('is-min', !!tutMinimized);
  if (els.tutMin) els.tutMin.setAttribute('aria-expanded', String(!tutMinimized));
  if (els.tutReopen) els.tutReopen.setAttribute('aria-expanded', String(!tutMinimized));
}
function updateTutorialUi() {
  if (!els.tut) return;
  document.querySelectorAll('.tutorial-pulse').forEach((e) => { try { e.classList.remove('tutorial-pulse'); } catch (err) { /* */ } });
  if (!isOpen()) { els.tut.hidden = true; return; }
  // 모달·컷신·가방(드로어)이 열려 있으면 겹치지 않게 자동 숨김.
  //   단, 가방 [장비] 탭이 열려 있을 때는 1단계 초보 장비 칸 펄스만 계속 표시한다.
  if (modal || cutscene || drawer) {
    els.tut.hidden = true;
    const sd = s();
    if (drawer && drawer.tab === 'equip' && !els.drawer.hidden && sd) {
      const gd = GuildModules.guildOf(sd);
      if (GuildModules.Batch6.b6TutorialStep(gd) === 1) {
        for (const inst of (sd.rpg.dungeon.inventory || [])) if (inst && inst.novice) { const el = document.querySelector('.dg-inv-cell[data-uid="' + inst.uid + '"]'); if (el) el.classList.add('tutorial-pulse'); }
      }
    }
    return;
  }
  const st = s(); if (!st) { els.tut.hidden = true; return; }
  const g = GuildModules.guildOf(st);
  const tut = g.b6 && g.b6.tutorial;
  const step = GuildModules.Batch6.b6TutorialStep(g);
  // [건너뛰기] — 명시적으로 건너뛴 저장에는 튜토리얼·후속 안내를 다시 띄우지 않는다.
  if (!step && tut && tut.skipped && !tut.completed) { els.tut.hidden = true; return; }
  const invNow = st.rpg.dungeon.inventory || [];
  const unEqNovice = invNow.some((it) => it && it.novice && !Rules.isEquippedUid(st.rpg.dungeon, it.uid));
  // 튜토리얼 종료 후에도 (미착용 초보 장비 → 장비 열기 / Act I 퀘스트 → 게시판) 같은 스타일로 비강제 안내한다.
  let guide = null;
  if (step) guide = TUT_GUIDES[step];
  else if (unEqNovice) guide = TUT_GUIDES.gear;
  else if (isVillageScene(st)) {
    // Act I 첫 메인 퀘스트(수도원의 종소리)가 진행 전·진행 중일 때만 게시판 안내를 띄운다.
    const storyList = GuildModules.Batch6.b6StoryList(g) || [];
    const firstQ = storyList.find((q) => q && q.id === 'act1_q1_monastery_bell');
    if (firstQ && (firstQ.status === 'active' || firstQ.status === 'available')) guide = TUT_GUIDES.board;
  }
  if (!guide) { els.tut.hidden = true; return; }
  els.tut.hidden = false;
  applyTutMin();
  els.tut.dataset.step = String(step || 0);
  els.tut.dataset.mode = guide.mode || 'info';
  const sig = (step || 0) + '|' + guide.step + '|' + guide.line + '|' + (guide.mode || '') + '|' + guide.btn;
  if (els.tut.dataset.sig !== sig) {
    els.tut.dataset.sig = sig;
    if (els.tutStep) { els.tutStep.textContent = guide.step || '안내'; els.tutStep.hidden = !guide.step; }
    if (els.tutLine) els.tutLine.innerHTML = guide.line;
    if (els.tutAct) {
      if (guide.mode) { els.tutAct.hidden = false; els.tutAct.textContent = guide.btn; els.tutAct.dataset.dgMode = guide.mode; }
      else { els.tutAct.hidden = true; delete els.tutAct.dataset.dgMode; }
    }
    if (els.tutSkip) els.tutSkip.hidden = !step;
  }
  if (step === 1) {
    const btn = document.querySelector('.dg-tb[data-dg="inventory"]'); if (btn) btn.classList.add('tutorial-pulse');
  } else if (step === 2) {
    if (isVillageScene(st) && els.vact && !els.vact.hidden) els.vact.classList.add('tutorial-pulse');
  } else if (step === 3) {
    const atk = document.getElementById('dgAttack'); if (atk && !atk.hidden) atk.classList.add('tutorial-pulse');
    const au = document.getElementById('dgAutoBtn'); if (au) au.classList.add('tutorial-pulse');
  }
}
function tutorialFocus() {
  // 초코 여신 대화 모달의 [온보딩 시작 — 장비 열기] 등에서 호출 — 버튼을 누른 그 순간에만 동작한다.
  const st = s(); if (!st) return;
  const g = GuildModules.guildOf(st);
  const step = GuildModules.Batch6.b6TutorialStep(g);
  const invNow = (st.rpg.dungeon && st.rpg.dungeon.inventory) || [];
  const unEqNovice = invNow.some((it) => it && it.novice && !Rules.isEquippedUid(st.rpg.dungeon, it.uid));
  if (step === 1 || (step === 0 && unEqNovice)) { toggleDrawer('equip', true); }
  else if (step === 2) {
    if (isVillageScene(st)) {
      closeDrawer();
      tutorialNavOnce(TUT_GATE_NAV.x, TUT_GATE_NAV.z, '✨ 초코 여신의 안내 — 잿빛 성문으로 이동합니다 (직접 조작하면 멈춥니다)');
    } else { modal = { type: 'field' }; renderModal(); }
  } else if (step === 3) {
    if (engine && engine.setAutoHunt) { engine.setAutoHunt(true); env.toast?.('🤖 자동 사냥을 켰습니다 — 첫 적을 처치하세요'); }
  }
  setTimeout(updateTutorialUi, 30);
}
function interactVillage(id) {
  if (!isOpen() || s().phase !== 'DUNGEON') return;
  // v95 — 실내 오버레이가 열려 있거나 페이드아웃 중이면 E/터치 연타로 다른 시설이 겹쳐 열리지 않게 한다(ESC·나가기로 닫는다).
  if (VillageInteriors95.isActive()) return;
  if (id === 'forge') toggleDrawer('equip', true);
  else if (id === 'alchemist') { modal = { type: 'alchemist' }; renderModal(); }
  else if (id === 'merchant') openActMap(); // 길드 보급소 → 액트 지도(웨이포인트) 안내
  else if (id === 'board') { toggleDrawer('guild', true); env.toast?.('길드 게시판 — [길드] 탭에서 세력 의뢰·시즌 시련·도감을 확인하세요'); }
  else if (id === 'campfire') { env.dispatch({ type: 'DUNGEON_INN' }); requestAdvice(); }
  else if (id === 'merc') { modal = { type: 'tavern' }; renderModal(); }
  else if (id === 'choko') { env.dispatch({ type: 'B6_GODDESS_TALK' }); modal = { type: 'choko' }; renderModal(); }
  else if (id === 'field_gate') { env.dispatch({ type: 'DUNGEON_TO_VILLAGE' }); closeDrawer(); closeModal(true); env.toast?.('⛩ 마을 성문 통과 — 아르덴 성 거점으로 귀환'); }
  else if (id === 'gate') { modal = { type: 'field' }; renderModal(); }
  else if (id === 'portal') {
    // Batch 4 — 타운 포탈로 귀환해 둔 상태라면 먼저 재진입, 아니면 액트 지도
    const pb = s().rpg && s().rpg.guild && s().rpg.guild.portalBelt;
    if (pb && pb.portal && pb.portal.status === 'returned') { env.dispatch({ type: 'GUILD_PORTAL_REENTER' }); closeDrawer(); closeModal(); }
    else openActMap();
  }
  else if (id === 'arena' || id === 'stash' || id === 'cube' || id === 'appraise') {
    // Batch 4 — 거점 신규 시설: [모험] 탭의 해당 섹션으로 안내
    toggleDrawer('adventure', true);
    env.toast?.({ arena: '투기장 — 3:3 라이벌 결투', stash: '마을 창고 — 전설 장비 보관', cube: '호라드릭 큐브 — 룬·보석·물약 조합', appraise: '유물 감정소 — 미확인 유물 감정' }[id] || '');
  }
  else if (id === 'inn_door' || id === 'smithy_door' || id === 'supply_door') {
    // v95 — 5구역 마을 리모델링: 여관 · 대장간 · 보급소 전용 실내(3D 추가 없는 가벼운 전용 화면)
    const which = VillageInteriors95.DOOR_FACILITY_IDS[id];
    if (which) {
      if (modal) closeModal(true);
      if (drawer) closeDrawer();
      const opened = VillageInteriors95.open(which);
      if (opened) { env.play?.('tap'); syncBlockingPause(); }
    }
  }
}
function renderModalIfOpen() { if (modal) renderModal(); }

/** 핫픽스 — 성문 워크스루 자동 출정: 현재 해금된 가장 높은 액트의 야외 사냥 필드로 바로 진입한다.
 *  모달·가방·컷신이 열려 있으면 건너뛰고, 잠김 등으로 거불되면 필드 선택 창으로 폴백한다. */
function autoEnterFieldFromGate() {
  if (!isOpen() || s().phase !== 'DUNGEON') return true;
  // 모달·가방·컷신 중에는 건너뛰고 이번 진입을 소비한다 — 창을 닫자마자 튀어나가지 않게.
  if (modal || cutscene || drawer) return true;
  const run = s().rpg && s().rpg.dungeon ? s().rpg.dungeon.activeRun : null;
  if (!run || run.floor !== 0) return true;
  // 온보딩 1단계(초보 장비 장착 전)에는 성문 앞 초코 여신에게 가는 길을 가로막지 않는다 — 소비하지 않고 양보.
  const g0 = GuildModules.guildOf(s());
  const tut = g0 && g0.b6 && g0.b6.tutorial;
  if (tut && !tut.skipped && !tut.completed && GuildModules.Batch6.b6TutorialStep(g0) === 1) return false;
  const gates = GuildModules.batch5FieldGateStates(g0) || [];
  let best = -1;
  for (const gs of gates) if (gs && gs.ok === true) best = Math.max(best, gs.act);
  if (best < 0) best = 0; // 신규 저장 — Act I 피의 황야
  const f = Rules.FIELDS[best];
  const ok = env.dispatch({ type: 'DUNGEON_ENTER_FIELD', act: best });
  if (ok === false) { modal = { type: 'field' }; renderModal(); return true; }
  env.play?.('portal');
  env.toast?.('⛩ 성문을 지나 ' + ((f && f.name) || '야외 사냥 필드') + '로 출정');
  return true;
}

/* ── 동기화(ui.render → 여기) ──────────────────────────────── */
function cfg0Theme(state) {
  const run = state.rpg && state.rpg.dungeon && state.rpg.dungeon.activeRun;
  return run ? Rules.runConfig(run).theme : 'village';
}

export function syncDungeon(state) {
  if (!root) return;
  const inDungeon = state && state.phase === 'DUNGEON';
  if (!inDungeon) {
    // v95 — DUNGEON 이탈 시 실내 오버레이 정리 + history.state 의 vi95 marker 제거(back 없이 replaceState)
    try { VillageInteriors95.syncPhase(state && state.phase); } catch (e) { /* */ }
    if (!root.hidden) { root.hidden = true; }
    if (engine && engine.active) engine.leave();
    disposeOverlayPauseObserver(); // ?v=89 (DOT RECHECK #7993559286) — 퇴장 시 오버레이 MutationObserver disconnect
    closeDrawer(); closeModal(true);
    if (lastUiPaused) { lastUiPaused = false; lastPauseEngine = null; try { engine?.setUiPaused?.(false); } catch (e) { /* */ } }
    hudState = null; lastHud = null;
    document.body.classList.remove('dg-on');
    return;
  }
  if (root.hidden) {
    root.hidden = false;
    tryLockLandscape(); // Batch 3 — 게임 진입 시 가로 방향 잠금 시도(미지원 시 세로 안내 오버레이)
    rotateDismissed = false;
  }
  document.body.classList.add('dg-on');
  updateRotateGuide();
  ensureOverlayPauseObserver();
  if (!engine) return;
  const run = state.rpg && state.rpg.dungeon ? state.rpg.dungeon.activeRun : null;
  if (!run) return;
  if (engine.active === false) engine.enter(state); else engine.syncState(state);
  hudState = state;
  // 직업 클래스에 맞는 스킬 바·BGM
  const heroCls = Rules.heroClassOf(state);
  buildSlotButtons(heroCls);
  // Batch 3 (모바일 HUD) — 좌상단 영웅 초상화: 2.5D 실사 스프라이트(직업·성별)를 그대로 쓴다
  if (els.mhudPort) {
    const gKey = Rules.heroGenderOf(state) === 'F' ? '-f' : '';
    const src = './assets/sprites/sprite-' + heroCls + gKey + '.png';
    if (els.mhudPort.getAttribute('src') !== src) els.mhudPort.setAttribute('src', src);
    const hc = Rules.HERO_CLASSES[heroCls] || {};
    if (els.mhudCls) els.mhudCls.textContent = (hc.name || '전사') + ' · ' + (hc.role || '');
  }
  bgm.enabled = !(state.settings && state.settings.sfx === false);
  { const rc = Rules.runConfig(run); setBgm(rc.theme === 'village' ? 'town' : rc.theme === 'field' ? 'field' : (rc.isBoss ? 'boss' : 'battle')); }
  // 정적 헤더
  const cfg = Rules.runConfig(run);
  const sp = Story.storyProgress(state);
  const acts = Story.ACTS[Math.min(3, Math.max(1, sp.maxAct || 1))];
  // ?v=89 (L5) — 거점(아르덴 성)은 서사 진행도와 무관하게 제1막 허브다(3막 던전 귀환 후 '제3막 · 거점'으로 남지 않게).
  els.act.textContent = cfg.floor === 0 ? Act1FixV89.hubTopActLabel(Story.ACTS) : (ACT_ROMAN[cfg.floor] || acts.title.split(' · ')[0]);
  els.floorName.textContent = cfg.name;
  els.minimapFloor.textContent = cfg.floor === 0 ? '거점' : cfg.floor + '층 · ' + cfg.name;
  // 스킬바(마을에선 숨김) · Batch 5 — 마을 전용 간편 HUD(상호작용 버튼) · 자동 사냥 토글 상태
  root.dataset.scene = cfg.theme;
  root.dataset.floor = String(cfg.floor);
  const inVillageNow = cfg.floor === 0;
  if (inVillageNow && engine && engine.isAutoHunt && engine.isAutoHunt()) engine.setAutoHunt(false);
  updateAutoBtn(engine && engine.isAutoHunt ? engine.isAutoHunt() : false, inVillageNow);
  // v4.3 — 이미 마을에 있으면 상단 [마을] 귀환 버튼을 숨긴다(던전·필드에서만 표시)
  if (els.tpBtn) els.tpBtn.hidden = inVillageNow;
  // 핫픽스 — 보스 처치 후 자동으로 승리 정산/다음 단계로 넘기지 않는다.
  //   보스가 쓰러지면 바닥 전리품이 약 3.4초 동안 자동 자석 흡입되고, 하단 [다음으로] 버튼을 누를 때만 BOSS SLAIN 정산으로 넘어간다.
  const bossLootPhase = !!(run.bossDefeated && !run.victory && !run.defeated);
  if (els.bossClear) {
    els.bossClear.hidden = !bossLootPhase;
    if (bossLootPhase) {
      const leftN = Array.isArray(run.pendingDrops) ? run.pendingDrops.length : 0;
      if (els.bossClearTxt) els.bossClearTxt.textContent = leftN > 0 ? `전리품 ${leftN}개 흡수 중…` : '전리품 모두 획득 — 감상 후 다음으로';
      if (els.bossNext) els.bossNext.textContent = '다음으로 ▸';
    }
  }
  // 승리/패배/스토리 모달
  if (run.victory && !(modal && modal.type === 'victory') && !victoryAway) { modal = { type: 'victory', run }; renderModal(); }
  else if (run.defeated && !(modal && modal.type === 'defeat')) { modal = { type: 'defeat', run }; renderModal(); }
  // 스토리 큐 — 모달/컷신이 비어 있을 때 다음 비트를 띄운다
  if (!modal && !cutscene) {
    const pending = Story.pendingBeats(state)[0];
    if (pending && beatQueueShown !== pending.id) {
      beatQueueShown = pending.id;
      maybeCutsceneFor(pending, () => showBeat(pending));
      return;
    }
    if (!pending) beatQueueShown = null;
  }
  if (drawer) renderDrawer();
  if (currentRunId !== run.id) { currentRunId = run.id; closeDrawer(); }
  updateTutorialUi();
}

/* ── 우측 안내/퀘스트 박스 접기·펼치기 (모바일 가로에서 마나 구체와 겹침 방지) ── */
function questSmallScreen() { return !!(window.matchMedia && window.matchMedia('(max-height: 560px)').matches); }
function questBoxExpanded() {
  if (!els.quest) return true;
  return questSmallScreen() ? els.quest.classList.contains('is-open') : !els.quest.classList.contains('is-collapsed');
}
function toggleQuestBox() {
  if (!els.quest) return;
  if (questSmallScreen()) els.quest.classList.toggle('is-open');
  else els.quest.classList.toggle('is-collapsed');
  const b = els.quest.querySelector('.dg-q-toggle');
  if (b) b.textContent = questBoxExpanded() ? '▴' : '▾';
}

/* ── HUD 프레임 갱신 ──────────────────────────────────────── */
function onHud(h) {
  lastHud = h;
  if (!isOpen()) return;
  ensureOverlayPauseObserver();
  syncBlockingPause();
  // HP/MP 비율 — 상단 아셀 초상화 옆 HP/MP 바가 표시한다.
  const hpPct = Math.max(0, Math.min(1, h.hp / Math.max(1, h.maxHp)));
  const mpPct = Math.max(0, Math.min(1, h.mp / Math.max(1, h.maxMp)));
  // ?v=89 (박지훈 님 지시) — 하단 양끝의 중복 HP/MP 구슬(오브) 제거: DOM·갱신 코드 삭제(상단 아셀 초상화 옆 바가 같은 정보를 보여준다).
  // Batch 3 (모바일 HUD · 디아블로 이모탈 식) — 좌상단 초상화 옆 HP/MP 바·레벨
  if (els.mhudHp) els.mhudHp.style.width = (hpPct * 100).toFixed(1) + '%';
  if (els.mhudMp) els.mhudMp.style.width = (mpPct * 100).toFixed(1) + '%';
  if (els.mhudHpNum) els.mhudHpNum.textContent = h.hp + '/' + h.maxHp;
  if (els.mhudMpNum) els.mhudMpNum.textContent = h.mp + '/' + h.maxMp;
  if (els.mhudLv) { const stl = hudState || s(); const xpl = xpProgress((rpgOf(stl).chars.asel || {}).xp || 0); els.mhudLv.textContent = 'Lv.' + xpl.level; if (els.mhudXp) els.mhudXp.style.width = Math.round(Math.min(1, xpl.pct) * 100) + '%'; }
  // XP 바
  const st = hudState || s();
  const xp = xpProgress((rpgOf(st).chars.asel || {}).xp || 0);
  els.xpFill.style.width = Math.round(Math.min(1, xp.pct) * 100) + '%';
  els.xpText.textContent = '아셀 Lv.' + xp.level + ' · XP ' + Math.round(xp.into) + '/' + (xp.need || 'MAX');
  // 스킬 쿨다운 · 충전 · 마나 피드백(마나 부족 시 슬롯 청색 감광 + denied 진동)
  for (const k of Object.keys(h.cds)) {
    const cdEl = els.slots.querySelector(`[data-cd="${k}"]`);
    if (cdEl) cdEl.style.setProperty('--cd', h.cds[k] > 0.01 ? (h.cds[k] * 100).toFixed(0) + '%' : '0%');
    const chEl = els.slots.querySelector(`[data-charge="${k}"]`);
    if (chEl) chEl.textContent = k === 'potion_hp' ? '×' + h.potions.hp : k === 'potion_mp' ? '×' + h.potions.mp : '';
    const cnEl = els.slots.querySelector(`[data-cdnum="${k}"]`);
    if (cnEl) {
      const totalCd = k === 'potion_hp' || k === 'potion_mp' ? 2.5 : ((Rules.classSkills(Rules.heroClassOf(st)).find((x) => x.id === k) || {}).cd || (k === 'attack' ? 0.5 : 0));
      const rem = (h.cds[k] || 0) * totalCd;
      cnEl.textContent = rem > 0.05 ? String(Math.ceil(rem)) : '';
    }
    const slotEl = els.slots.querySelector(`[data-skill="${k}"]`);
    if (slotEl) {
      const mpCost = +(slotEl.dataset.mp || 0);
      slotEl.classList.toggle('is-nomana', mpCost > 0 && h.mp < mpCost);
    }
  }
  // 회피 쿨다운 링(구르기 무적 쿨 1.5s) — #dgDodge 원형 게이지
  if (els.dodge) {
    const dcd = typeof h.dodgeCd === 'number' ? h.dodgeCd : 0;
    els.dodge.style.setProperty('--cd', (Math.max(0, Math.min(1, dcd)) * 100).toFixed(0) + '%');
    els.dodge.classList.toggle('is-cooling', dcd > 0.01);
  }
  // 보스 바
  if (h.boss) {
    els.bossBar.hidden = false;
    els.bossFill.style.width = (h.boss.hpPct * 100).toFixed(1) + '%';
    els.bossPct.textContent = Math.max(0, Math.ceil(h.boss.hpPct * 100)) + '%';
    els.bossEnrage.hidden = !h.boss.enraged;
    els.bossBar.classList.toggle('enraged', !!h.boss.enraged);
  } else { els.bossBar.hidden = true; els.bossBar.classList.remove('enraged'); }
  // 대상 바 (챔피언·정예·최근 타격)
  if (h.target && (h.target.elite || h.target.boss)) {
    els.targetBar.hidden = false;
    els.targetName.textContent = h.target.en + ' ' + h.target.lvl;
    els.targetFill.style.width = (h.target.hpPct * 100).toFixed(1) + '%';
  } else els.targetBar.hidden = true;
  // 파티 HP 바 (좌측)
  const sig = h.party.map((p) => p.id).join(',');
  if (sig !== partySig) {
    partySig = sig;
    els.party.innerHTML = h.party.map((p) => {
      const port = p.id === 'asel' ? 'assets/portraits/asel.webp' : p.id === 'lia' ? 'assets/portraits/lia.webp' : p.id === 'korban' ? 'assets/portraits/korban.webp' : null;
      return `<div class="dg-pmember ${p.story ? 'story' : ''}" data-id="${p.id}">
        <span class="dg-pm-port">${port ? `<img src="${port}" alt="" />` : `<i>${p.icon || '✦'}</i>`}</span>
        <div class="dg-pm-main"><b>${esc(p.name)}</b><span class="dg-pm-track"><u data-php="${p.id}"></u></span><em data-phn="${p.id}"></em><small data-pai="${p.id}"></small></div>
      </div>`;
    }).join('');
  }
  for (const p of h.party) {
    const bar = els.party.querySelector(`[data-php="${p.id}"]`);
    if (bar) bar.style.width = Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100)).toFixed(0) + '%';
    const num = els.party.querySelector(`[data-phn="${p.id}"]`);
    if (num) num.textContent = p.alive ? p.hp + '/' + p.maxHp : '쓰러짐';
    const ai = els.party.querySelector(`[data-pai="${p.id}"]`);
    if (ai) ai.textContent = p.alive ? ({ dodge: '회피', block: '방패 막기', chase: '전진', kite: '거리 유지', fire: '사격', backstep: '후퇴', support: '지원', follow: '대기', engage: '교전' }[p.ai] || p.role || '') : '복귀 대기';
  }
  // 퀘스트/층 진행
  const enragedNow = h.boss ? (h.boss.enraged ? 1 : 0) : '';
  if (els.quest.dataset.sig !== `${h.floor}|${h.kills}|${h.clearTarget}|${h.floorCleared}|${h.victory}|${h.defeated}|${h.bossDefeated ? 1 : 0}|${enragedNow}`) {
    els.quest.dataset.sig = `${h.floor}|${h.kills}|${h.clearTarget}|${h.floorCleared}|${h.victory}|${h.defeated}|${h.bossDefeated ? 1 : 0}|${enragedNow}`;
    const run = s().rpg.dungeon.activeRun || {};
    if (h.isVillage) {
      els.quest.innerHTML = `<div class="dg-q-head"><span>거점 · 아르덴 성</span><span class="dg-q-hr"><em>SAFEHAVEN</em><button type="button" class="dg-q-toggle" data-dg-q="1" aria-label="안내 박스 접기/펼치기">▾</button></span></div>
        <p>시설에 다가가거나 클릭해 상호작용하세요.</p>
        <ul class="dg-q-list"><li>🔨 대장간 · ⚗ 연금술사 · ⚖ 길드 보급소</li><li>📜 의뢰 게시판 · 🛡 용병 길드 · 🔥 모닥불</li><li>🌀 심연의 규열 포탈 — 1·2·3층 · 균열</li></ul>`;
    } else if (h.isBoss) {
      // ?v=89 (L4) — 보스 격파 후 h.boss 가 null 이 되어도 광폭화 항목 완료(✔)를 유지한다.
      const eg = Act1FixV89.enrageChecklistState(!!h.bossDefeated, !!(h.boss && h.boss.enraged));
      els.quest.innerHTML = `<div class="dg-q-head"><span class="dg-q-k">QUEST · SANCTUARY OF SOULS</span><span class="dg-q-hr"><em>${h.floor}층</em><button type="button" class="dg-q-toggle" data-dg-q="1" aria-label="안내 박스 접기/펼치기">▾</button></span></div>
        <h3>심연의 성소</h3>
        <ul class="dg-q-list"><li>${h.bossDefeated ? '✔' : '◇'} 아즈고라스 처치 <b>${h.boss ? Math.ceil(h.boss.hpPct * 100) + '%' : (h.bossDefeated ? '완료' : '')}</b></li><li>◇ 지옥불 폭격 장판 회피</li><li>${eg.mark} ${eg.label}</li></ul>`;
    } else {
      els.quest.innerHTML = `<div class="dg-q-head"><span class="dg-q-k">ABYSSAL DIVE · ${esc(run.title || '심연 던전')}</span><span class="dg-q-hr"><em>${h.floor}층</em><button type="button" class="dg-q-toggle" data-dg-q="1" aria-label="안내 박스 접기/펼치기">▾</button></span></div>
        <h3>${esc(h.floorName)}</h3>
        <ul class="dg-q-list"><li>${h.floorCleared ? '✔' : '◇'} 적 처치 <b>${Math.min(h.kills, h.clearTarget)} / ${h.clearTarget}</b></li><li>${h.floorCleared ? '✔ 심연의 포탈로 다음 층' : '◇ 모두 처치하면 포탈이 열립니다'}</li><li>남은 적 <b>${h.enemiesAlive}</b></li></ul>`;
    }
    const qBtn = els.quest.querySelector('.dg-q-toggle');
    if (qBtn) qBtn.textContent = questBoxExpanded() ? '▴' : '▾';
  }
  // 마을 시설 라벨
  if (h.village) updateVillageLabels(h);
  else if (villageLabels.size) { els.vlabels.innerHTML = ''; villageLabels.clear(); villageDoorChips.clear(); }
  // 근접 상호작용 프롬프트
  if (h.villageNear) {
    const f = h.village ? h.village.find((x) => x.id === h.villageNear) : null;
    const talk = !!(f && TALK_FACILITY_IDS[f.id]);
    els.interact.hidden = false;
    els.interact.classList.toggle('talk', talk);
    els.interact.innerHTML = f ? `${talk ? '<em class="dg-talk-tag">💬 대화</em>' : ''}<kbd>E</kbd> <b>${f.icon} ${esc(f.name)}</b><span>${esc(f.hint)}</span>` : `<kbd>E</kbd> <b>⛩ 마을 성문</b><span>상호작용 — 아르덴 성 거점으로 귀환</span>`;
  } else { els.interact.hidden = true; els.interact.classList.remove('talk'); }
  // Batch 5 — 마을 전용 간편 HUD(상호작용 버튼) · 자동 상호 토글 상태
  if (els.vact) {
    const inV = h.floor === 0 || h.isVillage;
    const atFieldGate = h.villageNear === 'field_gate';
    const nearF = h.villageNear && h.village ? h.village.find((x) => x.id === h.villageNear) : null;
    const talk = !!(inV && nearF && TALK_FACILITY_IDS[nearF.id]);
    els.vact.hidden = !(inV || atFieldGate);
    els.vact.classList.toggle('talk-near', talk);
    if (inV || atFieldGate) {
      const ic = els.vact.querySelector('i'); if (ic) ic.textContent = talk ? '💬' : '🤝';
      const b = els.vact.querySelector('b'); if (b) b.textContent = nearF ? (nearF.icon + ' ' + nearF.name) : atFieldGate ? '⛩ 마을 성문' : '상호작용';
      const em = els.vact.querySelector('em'); if (em) em.textContent = talk ? '💬 대화 — 누르거나 E' : (nearF ? '탭하여 이용' : '시설 · NPC · 성문');
    }
  }
  if (els.autoBtn) updateAutoBtn(engine && engine.isAutoHunt ? engine.isAutoHunt() : false, h.floor === 0 || h.isVillage);
  // v4.3 — 마을(floor 0)에서는 [마을] 귀환 버튼을 숨긴다(던전·필드에서만 표시)
  if (els.tpBtn) els.tpBtn.hidden = !!(h.floor === 0 || h.isVillage);
  // 미니맵
  drawMinimap(h);
  renderBelt(st, h);
  updateTutorialUi();
}

/* ── Batch 4 — 벨트 4슬롯 물약 HUD (던전에서 Z/X/C/V 또는 탭) ── */
function renderBelt(st, h) {
  if (!els.belt) return;
  const pb = st && st.rpg && st.rpg.guild && st.rpg.guild.portalBelt;
  const belt = (pb && Array.isArray(pb.belt)) ? pb.belt : [null, null, null, null];
  const inDungeon = !h.isVillage;
  const sig = belt.map((b) => (b ? b.potionId + ':' + b.count : '-')).join('|') + '|' + (inDungeon ? 1 : 0);
  if (els.belt.dataset.sig === sig) return;
  els.belt.dataset.sig = sig;
  const beltIco = (id) => { const f = /mana/.test(id) ? 'mp_potion.png' : 'hp_potion.png'; return `<img class="dg-belt-img" src="./assets/skills/${f}" alt="">`; };
  const keys = ['Z', 'X', 'C', 'V'];
  els.belt.hidden = !inDungeon;
  els.belt.innerHTML = belt.map((b, i) => {
    const pot = b ? (GuildModules.BELT_POTIONS[b.potionId] || null) : null;
    const eff = pot ? (pot.hp ? 'HP +' + pot.hp : '') + (pot.hp && pot.mp ? ' · ' : '') + (pot.mp ? 'MP +' + pot.mp : '') : '';
    return `<button type="button" class="dg-belt-slot ${b ? '' : 'empty'}" data-dg-act="belt-use" data-slot="${i}" ${b ? '' : 'disabled'} title="${b ? esc((pot ? pot.name : b.potionId) + ' — ' + eff) : '빈 슬롯'} (단축키 ${keys[i]})"><kbd>${keys[i]}</kbd><i>${b ? beltIco(b.potionId) : '·'}</i><b>${b ? '×' + b.count : ''}</b></button>`;
  }).join('');
}

function updateVillageLabels(h) {
  // v4.8.3 (?v=79) — 아이폰 가로 좌측 잘림·UI 겹침 정리:
  //   세이프에어리어(노치·다이내믹 아일랜드) 안으로 클램프 · 화면 밖 앵커는 숨김 ·
  //   튜토리얼 카드·ACT I 칩과 겹치는 라벨은 잠시 숨김.
  const vw = (typeof window !== 'undefined' ? window.innerWidth : 1280) || 1280;
  const vh = (typeof window !== 'undefined' ? window.innerHeight : 800) || 800;
  let padL = 10, padR = 10, padT = 44;
  try {
    const tb = document.querySelector && document.querySelector('.dg-topbar');
    if (tb) { const cs = getComputedStyle(tb); padL = (parseFloat(cs.paddingLeft) || 8) + 4; padR = (parseFloat(cs.paddingRight) || 8) + 4; padT = (parseFloat(cs.paddingTop) || 4) + 34; }
  } catch (e) { /* noop */ }
  let tutR = null, chipR = null;
  const hideRects = [];
  try {
    const te = document.getElementById('dgTut'); if (te && !te.hidden) { const r = te.getBoundingClientRect(); if (r.width > 2 && r.height > 2) tutR = r; }
    const ce = document.getElementById('a1v48Chip'); if (ce) { const r = ce.getBoundingClientRect(); if (r.width > 2 && r.height > 2) chipR = r; }
    // v4.8.3 — 우상단 안내박스(dgQuest)·미니맵·영웅 HUD 위로 라벨이 비치지 않게 가림
    // ?v=89 (박지훈 님 지시) — HP/MP 구슬 제거로 구슬 선택자 2종 삭제
    for (const sel of ['#dgQuest', '.dg-minimap', '#dgMHud', '#dgParty']) {
      const n = document.querySelector(sel); if (!n) continue;
      const r = n.getBoundingClientRect(); if (r.width > 2 && r.height > 2) hideRects.push(r);
    }
  } catch (e) { /* noop */ }
  // ?v=94 — 모바일 라벨 겹침 0: "들어가기" 배지를 별도 .dg-vlabel 로 띄우지 않고 주 시설 라벨 옆의 [🚪 들어가기] 칩으로 합친다.
  //   (대장간 들어가기 ↔ 대장간 · 여관 들어가기 ↔ 용병 길드 · 보급소 들어가기 ↔ 길드 보급소)
  const DOOR_HOST = { smithy_door: 'forge', inn_door: 'merc', supply_door: 'merchant' };
  const doorOf = {};
  for (let di = 0; di < h.village.length; di += 1) { const df = h.village[di]; const hostId = DOOR_HOST[df.id]; if (hostId) doorOf[hostId] = df; }
  const labelOrder = [];
  for (let li = 0; li < h.village.length; li += 1) { if (!DOOR_HOST[h.village[li].id]) labelOrder.push({ f: h.village[li], i: li }); }
  // ?v=94 — near 라벨 우선 → 문 칩이 붙은 주 시설 라벨 → 나머지(원래 순서). 라벨끼리 겹치면 뒤 순서 라벨이 비키거나 숨는다.
  labelOrder.sort((a, b) => ((b.f.near ? 1 : 0) - (a.f.near ? 1 : 0)) || ((doorOf[b.f.id] ? 1 : 0) - (doorOf[a.f.id] ? 1 : 0)) || (a.i - b.i));
  const placedRects = []; // 이번 프레임 먼저 배치된 라벨(·문 칩) 사각형 — 겹침 0 보장
  const CHIP_GAP = 5;
  for (const item of labelOrder) {
    const f = item.f;
    const doorFac = doorOf[f.id] || null;
    let el = villageLabels.get(f.id);
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'dg-vlabel';
      el.dataset.village = f.id;
      el.innerHTML = `<i>${f.icon}</i><b>${esc(f.name)}</b><em>${esc(f.sub)}</em>`;
      els.vlabels.appendChild(el);
      villageLabels.set(f.id, el);
    }
    let doorChip = null;
    if (doorFac) {
      doorChip = villageDoorChips.get(f.id);
      if (!doorChip) {
        doorChip = document.createElement('button');
        doorChip.type = 'button';
        doorChip.className = 'dg-vdoor';
        doorChip.dataset.village = doorFac.id;
        doorChip.textContent = '🚪 들어가기';
        doorChip.setAttribute('aria-label', doorFac.name || '들어가기');
        els.vlabels.appendChild(doorChip);
        villageDoorChips.set(f.id, doorChip);
      }
      const dNear = !!doorFac.near;
      if (doorChip.classList.contains('near') !== dNear) doorChip.classList.toggle('near', dNear);
    }
    const sc = engine.project(f.x, f.y, f.z);
    // v87 — near/talk 클래스를 측정보다 먼저 반영한다. 대화 배지가 라벨 플레이트 안(in-flow)으로 들어와
    //   offsetHeight 에 포함되므로, 최초 근접 프레임부터 높이·겹침 판정이 실제 박스와 일치한다(DOT #7980000850).
    const near = !!f.near;
    const talk = !!(near && TALK_FACILITY_IDS[f.id]);
    const nearChanged = el.classList.contains('near') !== near;
    el.classList.toggle('near', near);
    el.classList.toggle('talk', talk);
    // ?v=89 (DOT HOLD #3) — near 전환(금색 강조·크기 변동)은 마커 라벨/블로커 캐시를 즉시 무효화한다.
    if (nearChanged) { try { engine?.invalidateMarkerRects?.('near'); } catch (e) { /* */ } }
    const elW = el.offsetWidth || 72, elH = el.offsetHeight || 34;
    const chipW = doorChip ? (doorChip.offsetWidth || 58) : 0;
    const chipH = doorChip ? (doorChip.offsetHeight || 18) : 0;
    let cx = Math.min(Math.max(sc.x, padL + elW * 0.5), Math.max(padL + elW * 0.5, vw - padR - elW * 0.5));
    const cy = Math.min(Math.max(sc.y, padT + elH), Math.max(padT + elH, vh - 6));
    const inside = sc.visible && sc.x >= padL + elW * 0.5 && sc.x <= vw - padR - elW * 0.5 && sc.y >= padT + elH * 0.6 && sc.y <= vh - 4;
    const hitsRect = (R, l, r, t, b) => !!R && (r > R.left - 4 && l < R.right + 4 && b > R.top - 4 && t < R.bottom + 4);
    // ?v=94 — 문 칩은 주 라벨 오른쪽(자리가 없으면 왼쪽)에 라벨과 같은 높이 중심으로 붙는다.
    const chipRectsAt = (x) => {
      if (!doorChip) return null;
      const cyc = Math.round(cy - elH * 0.5 - chipH * 0.5);
      const right = { left: x + elW * 0.5 + CHIP_GAP, right: x + elW * 0.5 + CHIP_GAP + chipW, top: cyc, bottom: cyc + chipH };
      const left = { left: x - elW * 0.5 - CHIP_GAP - chipW, right: x - elW * 0.5 - CHIP_GAP, top: cyc, bottom: cyc + chipH };
      return { right: right, left: left };
    };
    const rectFree = (R) => {
      if (!R) return true;
      if (R.left < padL || R.right > vw - padR || R.top < padT || R.bottom > vh - 6) return false;
      if (hitsRect(tutR, R.left, R.right, R.top, R.bottom) || hitsRect(chipR, R.left, R.right, R.top, R.bottom)) return false;
      for (let hi = 0; hi < hideRects.length; hi += 1) if (hitsRect(hideRects[hi], R.left, R.right, R.top, R.bottom)) return false;
      for (let pi = 0; pi < placedRects.length; pi += 1) if (hitsRect(placedRects[pi], R.left, R.right, R.top, R.bottom)) return false;
      return true;
    };
    const blockedAt = (x) => {
      const l = x - elW / 2, r = x + elW / 2, t = cy - elH, b = cy;
      if (hitsRect(tutR, l, r, t, b) || hitsRect(chipR, l, r, t, b)) return true;
      for (let hi = 0; hi < hideRects.length; hi += 1) if (hitsRect(hideRects[hi], l, r, t, b)) return true;
      // ?v=94 — 라벨끼리 겹침: 먼저 배치된 라벨 사각형도 블로커로 본다(겹침 0).
      for (let pi = 0; pi < placedRects.length; pi += 1) if (hitsRect(placedRects[pi], l, r, t, b)) return true;
      if (doorChip) { const cr = chipRectsAt(x); if (!rectFree(cr.right) && !rectFree(cr.left)) return true; }
      return false;
    };
    let overlapPanel = inside && blockedAt(cx);
    if (overlapPanel) {
      // v87 — 겹치면 곧바로 숨기지 않고, 퀘스트 카드·튜토리얼 카드 밖으로 좌우 6px씩 최대 36px 밀어낸다.
      //   밀어낸 자리가 안전 영역 안이고 겹침이 사라질 때만 채택하고, 자리가 없으면 기존처럼 숨긴다.
      const minX = padL + elW * 0.5, maxX = Math.max(minX, vw - padR - elW * 0.5);
      for (let d = 6; d <= 36; d += 6) {
        const lx = cx - d, rx = cx + d;
        if (lx >= minX && !blockedAt(lx)) { cx = lx; overlapPanel = false; break; }
        if (rx <= maxX && !blockedAt(rx)) { cx = rx; overlapPanel = false; break; }
      }
    }
    const show = inside && !overlapPanel;
    el.style.transform = `translate(-50%,-100%) translate(${cx.toFixed(0)}px, ${cy.toFixed(0)}px)`;
    el.style.opacity = show ? '1' : '0';
    el.style.pointerEvents = show ? 'auto' : 'none';
    if (show) {
      placedRects.push({ left: cx - elW / 2, right: cx + elW / 2, top: cy - elH, bottom: cy });
      if (doorChip) {
        const cr = chipRectsAt(cx);
        const useR = rectFree(cr.right) ? cr.right : (rectFree(cr.left) ? cr.left : null);
        if (useR) {
          doorChip.style.transform = `translate(${useR.left.toFixed(0)}px, ${useR.top.toFixed(0)}px)`;
          doorChip.style.opacity = '1';
          doorChip.style.pointerEvents = 'auto';
          placedRects.push(useR);
        } else { doorChip.style.opacity = '0'; doorChip.style.pointerEvents = 'none'; }
      }
    } else if (doorChip) { doorChip.style.opacity = '0'; doorChip.style.pointerEvents = 'none'; }
  }
}

function drawMinimap(h) {
  const cv = els.minimap;
  if (!cv) return;
  const c = cv.getContext('2d');
  const W = cv.width, H = cv.height, cx = W / 2, cy = H / 2;
  c.clearRect(0, 0, W, H);
  c.save();
  c.beginPath(); c.arc(cx, cy, W * 0.47, 0, Math.PI * 2); c.clip();
  c.fillStyle = '#0b0d12'; c.fillRect(0, 0, W, H);
  const b = h.minimap.bounds;
  const sc = Math.min((W * 0.86) / (b.x * 2 + 2), (H * 0.86) / (b.z * 2 + 2));
  const pt = (x, z) => [cx + x * sc, cy + z * sc];
  // 바닥 경계
  const [x0, y0] = pt(-b.x, -b.z);
  c.fillStyle = h.theme === 'abyss' ? '#241512' : h.isVillage ? '#182030' : '#1a1c20';
  c.strokeStyle = h.theme === 'abyss' ? '#8a3a1a' : '#5a544a';
  c.lineWidth = 2;
  c.beginPath(); c.rect(x0, y0, b.x * 2 * sc, b.z * 2 * sc); c.fill(); c.stroke();
  // 장애물
  { const _r = s() && s().rpg && s().rpg.dungeon ? s().rpg.dungeon.activeRun : null; }
  const cfg = (() => { const _r = s() && s().rpg && s().rpg.dungeon ? s().rpg.dungeon.activeRun : null; return _r && _r.field != null ? Rules.fieldConfig(_r.field) : Rules.floorConfig(h.floor); })();
  c.fillStyle = h.theme === 'abyss' ? '#7a2f14' : '#3c3a36';
  for (const ob of cfg.obstacles) { const [ox, oy] = pt(ob.x, ob.z); c.beginPath(); c.arc(ox, oy, Math.max(2.5, ob.r * sc * 0.8), 0, Math.PI * 2); c.fill(); }
  if (h.isVillage && h.village) {
    for (const f of h.village) { const [fx, fy] = pt(f.x, f.z); c.fillStyle = f.id === 'portal' ? '#b06bff' : '#c9a44a'; c.beginPath(); c.arc(fx, fy, 4.5, 0, Math.PI * 2); c.fill(); }
  }
  // 포탈
  if (h.minimap.portal) {
    const [px, py] = pt(h.minimap.portal.x, h.minimap.portal.z);
    c.strokeStyle = h.minimap.portal.active ? '#5fd0ff' : '#3a5a6a'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(px, py, 8, 0, Math.PI * 2); c.stroke();
    if (h.minimap.portal.active) { c.fillStyle = 'rgba(95,208,255,0.5)'; c.beginPath(); c.arc(px, py, 5, 0, Math.PI * 2); c.fill(); }
  }
  // 드롭
  for (const d of h.minimap.drops) {
    const [dx, dy] = pt(d.x, d.z);
    c.fillStyle = d.grade === 'legendary' ? '#ff8a2a' : d.grade === 'rare' ? '#ffd24a' : '#ffe0a0';
    c.beginPath(); c.arc(dx, dy, d.grade === 'legendary' ? 4 : 2.6, 0, Math.PI * 2); c.fill();
  }
  // 적
  for (const e of h.minimap.enemies) {
    const [ex, ey] = pt(e.x, e.z);
    c.fillStyle = e.boss ? '#ff2a1a' : e.type === 'corrupted_demon' ? '#ff5a3a' : e.elite ? '#ff8a3a' : '#e04030';
    c.beginPath(); c.arc(ex, ey, e.boss ? 7 : e.elite ? 4.5 : 3.2, 0, Math.PI * 2); c.fill();
    if (e.boss) { c.strokeStyle = '#ffd27a'; c.lineWidth = 1.5; c.stroke(); }
  }
  // 플레이어 — 방향 화살표
  const [plx, ply] = pt(h.minimap.player.x, h.minimap.player.z);
  const ang = Math.atan2(h.minimap.player.fx, h.minimap.player.fz);
  c.save();
  c.translate(plx, ply); c.rotate(ang);
  c.fillStyle = '#f0e6d2'; c.strokeStyle = '#1a1410'; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fill(); c.stroke();
  c.restore();
  c.restore();
}

/* ── 드로어: 장비/동료/연대기 ─────────────────────────────── */
function toggleDrawer(tab, force) {
  if (drawer && drawer.tab === tab && !force) { closeDrawer(); return; }
  drawer = { tab: tab || 'equip', selUid: drawer ? drawer.selUid : null };
  // 방금 연 창 — 같은 이벤트/마이크로태스크 안에서는 바깥 클릭으로 바로 닫지 않는다(시설 라벨 탭 회귀 방지).
  drawerOpenedToken++;
  const openTok = drawerOpenedToken;
  drawerOpenedPulse = true;
  queueMicrotask(() => { if (drawerOpenedToken === openTok) drawerOpenedPulse = false; });
  renderDrawer();
  syncTopActive();
}
export function openDungeonDrawer(tab) { toggleDrawer(tab || 'equip', true); }
/** Esc 단일 처리 경로 — ui.js 키다운 핸들러가 설정 시트 다음 순위로 호출한다.
 *  모달 → 드로어 순으로 Esc 1회에 1개만 닫고, 하나라도 닫았으면 true를 반환한다. */
export function handleDungeonEscape() {
  if (!isOpen()) return false;
  // v95 (DOT) — ESC 는 z-index 최상단 활성 오버레이 "하나"만 닫는다(연쇄 닫힘 금지).
  //   dgDrawer 20 < dgModal 30 < #vi95Root 34 < a1v48Cut 42 < a1v48Modal 44 < dgCutscene 50.
  //   상위(a1v48·컷신)는 각자 캡처 핸들러가 소유하므로 여기서는 건드리지 않는다.
  const top = topmostBlockingOverlay(blockingOverlayFlags());
  if (top === 'cutscene' || top === 'act1Modal' || top === 'act1Cut') return false;
  if (top === 'interior' && VillageInteriors95.isOpen()) { VillageInteriors95.close(); return true; }
  if ((top === 'modal' || top === 'interior') && els.modal && !els.modal.hidden) { closeModal(); return true; }
  if ((top === 'drawer' || top === 'modal' || top === 'interior') && drawer) { closeDrawer(); return true; }
  // 플래그 판정과 DOM 이 어긋난 경우(예: modal 플래그만 stale)에도 1개만 닫도록 안전 폴백
  if (VillageInteriors95.isOpen()) { VillageInteriors95.close(); return true; }
  if (els.modal && !els.modal.hidden) { closeModal(); return true; }
  if (drawer) { closeDrawer(); return true; }
  return false;
}
function closeDrawer() {
  if (!els.drawer) return;
  drawer = null;
  drawerOpenedToken++;
  drawerOpenedPulse = false;
  stopBagHeroView();
  els.drawer.hidden = true;
  els.drawer.innerHTML = '';
  syncBlockingPause();
  syncTopActive();
  if (typeof updateTutorialUi === 'function') updateTutorialUi();
  // 승리 정산 창에서 가방으로 넘어온 경우 — 가방을 닫으면 BOSS SLAIN 정산 창으로 돌아간다.
  if (victoryAway) {
    victoryAway = false;
    const run = s().rpg && s().rpg.dungeon ? s().rpg.dungeon.activeRun : null;
    if (run && run.victory && !(modal && modal.type === 'victory')) { modal = { type: 'victory', run }; renderModal(); }
  }
}

function renderDrawer() {
  if (!drawer) { els.drawer.hidden = true; syncBlockingPause(); return; }
  const st = s();
  const dg = st.rpg.dungeon;
  els.drawer.hidden = false;
  syncBlockingPause();
  els.drawer.dataset.tab = drawer.tab;
  const tabs = [['equip', '장비'], ['allies', '동료'], ['guild', '길드'], ['craft', '제작'], ['adventure', '모험'], ['story', '연대기']];
  let body = '';
  try {
    if (drawer.tab === 'equip') body = equipTab(st, dg);
    else if (drawer.tab === 'allies') body = alliesTab(st, dg);
    else if (drawer.tab === 'guild') body = guildTab(st, dg);
    else if (drawer.tab === 'craft') body = craftTab(st, dg);
    else if (drawer.tab === 'adventure') body = adventureTab(st, dg);
    else body = storyTab(st, dg);
  } catch (err) {
    // 탭 본문 렌더 예외가 헤더·탭·✕ 닫기까지 날려 화면을 잠그지 않도록 방어한다.
    console.error('[dungeon_ui] drawer tab render failed:', drawer.tab, err);
    body = `<div class="dg-sheet"><p class="dg-fine">⚠ 이 탭을 그리는 중 오류가 발생했습니다. 다른 탭을 누르거나 ✕로 닫아 주세요.</p><p class="dg-fine">${esc(String((err && err.message) || err))}</p><button type="button" class="dg-btn ghost" data-dg-act="drawer-close">닫기</button></div>`;
  }
  const isEquip = drawer.tab === 'equip';
  const brandHtml = isEquip ? `<div class="gbag-brand"><svg class="crest" aria-hidden="true"><use href="#gbag-crest"/></svg><div class="bt"><em>Dark Salt</em><b>장비 가방</b></div></div>` : '';
  const resHtml = isEquip ? `<div class="gbag-res"><span class="chip gold">${BAG_ICON.coin}<b>${silverInt(st.silver)}</b></span><span class="chip">${BAG_ICON.gem}<b>${dg.stones}</b></span></div>` : '';
  els.drawer.innerHTML = `
    <div class="dg-dr-head${isEquip ? ' dg-ghead' : ''}">
      ${brandHtml}
      <div class="dg-dr-tabs">${tabs.map(([id, label]) => `<button type="button" role="tab" class="${drawer.tab === id ? 'on' : ''}" data-dg-act="drawer-tab" data-tab="${id}">${isEquip ? `<span class="tabic" aria-hidden="true">${BAG_ICON[BAG_TAB_ICON[id]] || ''}</span>` : ''}<span>${label}</span></button>`).join('')}</div>
      ${resHtml}
      <button type="button" class="dg-dr-close" data-dg-act="drawer-close" aria-label="닫기">✕</button>
    </div>
    <div class="dg-dr-body">${body}</div>`;
  if (typeof updateTutorialUi === 'function') updateTutorialUi();
  if (drawer.tab === 'equip') scheduleBagHeroSync(); else stopBagHeroView();
}

/* ── ⚔️ 가방 3D 영웅 뷰어 — 2D 종이인형(img.dg-hero-sprite) 자리를 대체한다 ──
 *  · 실제 3D 영웅(hero3d_v43) + 6.5~7등신 비율(hero_proportions_v48) + v4.6 화염·오라(darkchoco_vfx_v46).
 *  · 드로어가 다시 그려질 때마다 캔버스를 새 .dg-hero-view 자리에 옮기고 장착 장비를 즉시 반영한다.
 *  · 탭을 닫거나 다른 탭으로 가면 정지(RAF/렌더 중단), 다시 열면 재개 — dispose 는 엔진 종료 시. */
function bagGearSnapshot(st, dg) {
  const inv = Array.isArray(dg.inventory) ? dg.inventory : [];
  const byUid = new Map(inv.map((it) => [it.uid, it]));
  const gear = {};
  for (const slot of BAG_HERO_GEAR_SLOTS) {
    const uid = dg.equipped ? dg.equipped[slot] : null;
    const inst = uid ? byUid.get(uid) : null;
    const g = inst ? Rules.gearOfInstance(inst) : null;
    gear[slot] = g ? { id: g.id, grade: g.grade, name: (inst && inst.noviceName) || g.name, en: g.en || '', lv: (inst && inst.lv) || 0 } : null;
  }
  return gear;
}
export function getBagHeroViewer() { return bagHeroViewer; }
export function getBagHeroGearOverlay() { return bagHeroGearOverlay; }
function stopBagHeroView() { if (bagHeroViewer) { try { bagHeroViewer.stop(); } catch (e) { /* noop */ } } }
function syncBagHeroView() {
  bagHeroSyncRaf = 0;
  const host = drawer && drawer.tab === 'equip' && els.drawer && !els.drawer.hidden ? els.drawer.querySelector('.dg-hero-view') : null;
  if (!host) { stopBagHeroView(); return null; }
  const st = s(); const dg = st.rpg.dungeon;
  const rect = host.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width || host.clientWidth || 220));
  const h = Math.max(140, Math.round(rect.height || host.clientHeight || 260));
  let v = bagHeroViewer;
  if (!v) {
    try {
      // ?v=91 뷰어 자동 회전 OFF — 실제 caller 가 기본값(VIEWER_DEFAULTS: autoRotate false · initialYaw 0.235)을 그대로 쓴다.
      v = createEquipViewer3D({ container: host, width: w, height: h, maxPixelRatio: 2 });
    } catch (e) {
      console.warn('[bag-hero-3d] 3D 영웅 뷰어 생성 실패', e);
      host.classList.add('failed');
      return null;
    }
    bagHeroViewer = v; bagHeroHost = host;
  } else if (v.canvas.parentNode !== host) {
    host.appendChild(v.canvas);
    v.resize(w, h);
    bagHeroHost = host;
  } else {
    const d = v.debug();
    if (Math.abs(d.sizes.cssW - w) > 1 || Math.abs(d.sizes.cssH - h) > 1) v.resize(w, h);
  }
  try {
    const loadout = { cls: Rules.heroClassOf(st), gender: Rules.heroGenderOf(st), gear: bagGearSnapshot(st, dg) };
    v.applyBagLoadout(loadout);
    if (!bagHeroGearOverlay) bagHeroGearOverlay = createBagHeroGearOverlay(v);
    bagHeroGearOverlay.sync(loadout);
    v.start();
  } catch (e) { console.warn('[bag-hero-3d] 장비 반영 실패', e); }
  return v;
}
function scheduleBagHeroSync() {
  if (bagHeroSyncRaf) return;
  bagHeroSyncRaf = requestAnimationFrame(() => { try { syncBagHeroView(); } catch (e) { bagHeroSyncRaf = 0; } });
}

function statLine(label, v, suffix = '') { return `<span><em>${label}</em><b>${v}${suffix}</b></span>`; }

/** Batch 5 — 디아블로4 스타일 고퀄리티 장비 아이콘(assets/icons/*.png) 경로. */
function gearIconOf(gear) {
  if (!gear) return './assets/icons/sword.png';
  if (gear.slot === 'weapon') {
    const nm = String((gear.name || '') + ' ' + (gear.en || '')).toLowerCase();
    if (/활|장궁|평궁|단궁|bow|ranger/.test(nm)) return './assets/icons/bow.png';
    if (/지팡이|마법|화염|staff|wand|orb|mage/.test(nm)) return './assets/icons/staff.png';
    if (/단검|dagger|rogue|암살/.test(nm)) return './assets/icons/dagger.png';
    return './assets/icons/sword.png';
  }
  if (gear.slot === 'helmet') return './assets/icons/helm.png';
  if (gear.slot === 'armor') return './assets/icons/armor.png';
  if (gear.slot === 'gloves') return './assets/icons/gloves.png';
  if (gear.slot === 'ring') return './assets/icons/ring.png';
  if (gear.slot === 'boots') return './assets/icons/boots.png';
  return './assets/icons/amulet.png';
}

/* ══ 🎒 고딕 RPG 가방 UI (v49) — work/bag-ui-redesign 시안 100% 이식 ══════════════════════════════
 *  좌: 성소 원형 오라 위 실시간 360° 3D 영웅 + 8부위 등급 발광 슬롯(실제 6부위 + 3D 자동 방패 + 미개방 부적)
 *  중: 등급·부위 필터 칩 · 슬롯 미터 · 자동장착 / 하급 일괄 분해(+미리보기 카드) · 등급 테두리 24칸 격자
 *  우: 등급 배너 · 메달리온 · 현재 장착 대비 스탯 증감(▲/▼/±0) · 특수 옵션 · 세트(활성/비활성) · 소켓 · 분해 가치 · 장착/분해/강화
 *  기존 로직(장착·해제·강화·분해·자동장착·일괄판매·소켓/보석·창고·저장)은 data-dg-act 연결을 그대로 보존한다. */

const BAG_GRADE_RANK = Object.freeze({ legendary: 0, rare: 1, common: 2 });
const BAG_SLOT_RANK = Object.freeze({ weapon: 0, helmet: 1, armor: 2, gloves: 3, boots: 4, ring: 5 });
const BAG_SLOT_GROUP = Object.freeze({ weapon: 'weapon', helmet: 'armor', armor: 'armor', gloves: 'armor', boots: 'armor', ring: 'accessory' });
const BAG_GROUP_LABEL = [['all', '전체'], ['weapon', '무기'], ['armor', '방어구'], ['accessory', '장신구']];
const BAG_GRADE_CHIP = [['all', '전체', null], ['common', '일반', '#9ba1a8'], ['rare', '희귀', '#4d93e6'], ['legendary', '전설', '#f0a23c']];
const BAG_SLOT_ICON = Object.freeze({ weapon: 'sword', helmet: 'helm', armor: 'armor', gloves: 'gloves', ring: 'ring', boots: 'boots', shield: 'shield', amulet: 'amulet' });
const BAG_ICON = Object.freeze({
  bolt: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  broom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3l7 7M13 8l-9 9 3 3 9-9M8.5 12.5l3 3M4 20l2-2"/></svg>',
  hammer: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3l7 7-3 3-7-7 3-3zM11 8l-8 8 4 4 8-8M3 21l2-2"/></svg>',
  sword: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 3.5 11 13M20.5 3.5l-3.2-.8-7.6 7.6 3.5 3.5 7.6-7.6-.3-2.7zM4 20l3.4-3.4M5.6 14.4l4 4"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3.4 2.7-5.2 5.5-5.2s4.9 1.8 5.5 5.2M16 5.2a3 3 0 0 1 0 5.8M17.2 14.6c1.8.5 3 2.2 3.4 4.9"/></svg>',
  banner: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 2.5 20 5.5v6.2c0 4.4-3.2 7.9-8 9.8-4.8-1.9-8-5.4-8-9.8V5.5l8-3zM12 7v6M9.5 9.5h5"/></svg>',
  anvil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h12c0 3-1 5-3 6h3l1 4H8l1-4h3c-3 0-6-1-9-4V8zM9 21h7"/></svg>',
  compass: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2z"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5c2.8-1 5.4-1 8 .5 2.6-1.5 5.2-1.5 8-.5v13c-2.8-1-5.4-1-8 .5-2.6-1.5-5.2-1.5-8-.5v-13zM12 6v13"/></svg>',
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m12 7 3.2 5-3.2 5-3.2-5L12 7z"/></svg>',
  gem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12l4 5-10 11L2 9l4-5zM2 9h20M9 4 7 9l5 11 5-11-2-5"/></svg>',
  sort: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M7 20l-3-4M7 20l3-4M17 20V4M17 4l-3 4M17 4l3 4"/></svg>',
  star4: '<svg class="star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 1.5c.8 5.5 3.2 8.2 9.5 10.5-6.3 2.3-8.7 5-9.5 10.5-.8-5.5-3.2-8.2-9.5-10.5C8.8 9.7 11.2 7 12 1.5z"/></svg>',
});
const BAG_TAB_ICON = Object.freeze({ equip: 'sword', allies: 'users', guild: 'banner', craft: 'anvil', adventure: 'compass', story: 'book' });
const BAG_GRADE_KEY = { common: 'common', rare: 'rare', legendary: 'legendary' };

/** 고딕 SVG defs(그라디언트·필리그리·문장) — 가방 드로어 안에 1회만 넣는다. */
function bagGothicDefs() {
  return `<svg class="gbag-defs" width="0" height="0" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="gbag-gr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe9b8"/><stop offset=".5" stop-color="#d9b56e"/><stop offset="1" stop-color="#8a6a30"/></linearGradient>
      <linearGradient id="gbag-gr2" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#8a6a30"/><stop offset=".5" stop-color="#f4d894"/><stop offset="1" stop-color="#8a6a30"/></linearGradient>
      <linearGradient id="gbag-flame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#c9973f"/><stop offset="1" stop-color="#ffe6a8"/></linearGradient>
      <filter id="gbag-soft"><feGaussianBlur stdDeviation="1.1"/></filter>
      <symbol id="gbag-crest" viewBox="0 0 48 52">
        <path d="M24 2 44 8v18c0 11-8.5 19.5-20 24C12.5 45.5 4 37 4 26V8L24 2z" fill="none" stroke="url(#gbag-gr)" stroke-width="2"/>
        <path d="M24 7 39 11.5V26c0 8.8-6.6 15.6-15 19.4C15.6 41.6 9 34.8 9 26V11.5L24 7z" fill="rgba(30,22,12,.75)" stroke="rgba(244,216,148,.4)" stroke-width=".8"/>
        <path d="M24 12c3.6 4.4 6.2 7.2 6.2 11.4 0 3.6-2.6 6-6.2 6s-6.2-2.4-6.2-6C17.8 19.2 20.4 16.4 24 12z" fill="url(#gbag-flame)"/>
        <path d="M24 18.5c1.6 2 2.6 3.4 2.6 5.2 0 1.6-1.1 2.7-2.6 2.7s-2.6-1.1-2.6-2.7c0-1.8 1-3.2 2.6-5.2z" fill="#fff4d0"/>
        <path d="M13 34l11 5 11-5M13 38l11 5 11-5" fill="none" stroke="url(#gbag-gr)" stroke-width="1.4" stroke-linecap="round"/>
      </symbol>
      <symbol id="gbag-filigree" viewBox="0 0 56 56">
        <path d="M3 30V12c0-5 4-9 9-9h18" fill="none" stroke="url(#gbag-gr2)" stroke-width="2" stroke-linecap="round"/>
        <path d="M8 32V15c0-3.4 2.6-6 6-6h17" fill="none" stroke="rgba(244,216,148,.45)" stroke-width="1"/>
        <path d="M14 14c5 0 9 3 10 8M14 14c0 5 3 9 8 10" fill="none" stroke="url(#gbag-gr2)" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="25" cy="23" r="2.2" fill="url(#gbag-gr2)"/>
        <circle cx="3.2" cy="30" r="2.6" fill="url(#gbag-gr2)"/>
        <path d="M30 3c5 2 9 1 12-2M3 30c2 5 1 9-2 12" fill="none" stroke="rgba(244,216,148,.6)" stroke-width="1.2" stroke-linecap="round"/>
      </symbol>
    </defs>
  </svg>`;
}

function bagAuraSvg() {
  const cx = 210; const cy = 210;
  let ticks = '';
  for (let i = 0; i < 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    const major = i % 6 === 0;
    const r1 = major ? 146 : 157; const r2 = 167;
    ticks += `<line x1="${(cx + Math.cos(a) * r1).toFixed(1)}" y1="${(cy + Math.sin(a) * r1).toFixed(1)}" x2="${(cx + Math.cos(a) * r2).toFixed(1)}" y2="${(cy + Math.sin(a) * r2).toFixed(1)}" stroke="${major ? 'rgba(255,226,170,.85)' : 'rgba(255,214,140,.38)'}" stroke-width="${major ? 1.8 : 1}"/>`;
  }
  let runes = '';
  for (let i = 0; i < 8; i += 1) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * 162; const y = cy + Math.sin(a) * 162;
    runes += `<rect x="-4" y="-4" width="8" height="8" fill="${i % 2 ? '#ffe6b0' : 'rgba(255,214,140,.4)'}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${i * 45 + 45}) rotate(45)"/>`;
  }
  const arc = (r, a0, a1) => {
    const x0 = cx + Math.cos(a0) * r; const y0 = cy + Math.sin(a0) * r;
    const x1 = cx + Math.cos(a1) * r; const y1 = cy + Math.sin(a1) * r;
    const large = (a1 - a0) > Math.PI ? 1 : 0;
    return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`;
  };
  return `<svg viewBox="0 0 420 420" class="gbag-aura-svg" aria-hidden="true">
    <circle cx="210" cy="210" r="200" fill="none" stroke="rgba(255,214,140,.30)" stroke-width="1"/>
    <circle cx="210" cy="210" r="186" fill="none" stroke="rgba(255,224,160,.50)" stroke-width="1.2" stroke-dasharray="2 7"/>
    <circle cx="210" cy="210" r="162" fill="none" stroke="rgba(255,220,150,.66)" stroke-width="1.8"/>
    <circle cx="210" cy="210" r="152" fill="none" stroke="rgba(255,230,180,.26)" stroke-width="7" stroke-dasharray="18 46"/>
    <circle cx="210" cy="210" r="128" fill="none" stroke="rgba(255,220,160,.42)" stroke-width="1" stroke-dasharray="1 5"/>
    <circle cx="210" cy="210" r="106" fill="none" stroke="rgba(255,228,170,.66)" stroke-width="1.3"/>
    <g>${ticks}</g><g>${runes}</g>
    <path d="${arc(162, -2.55, -1.35)}" fill="none" stroke="#ffe7b4" stroke-width="2.6" stroke-linecap="round" filter="url(#gbag-soft)"/>
    <path d="${arc(162, 0.55, 1.2)}" fill="none" stroke="#ffd07a" stroke-width="2" stroke-linecap="round" filter="url(#gbag-soft)" opacity=".85"/>
    <path d="${arc(106, 0.25, 1.15)}" fill="none" stroke="#ffe7b4" stroke-width="1.8" stroke-linecap="round" filter="url(#gbag-soft)" opacity=".7"/>
  </svg>`;
}

function bagEmbersHtml() {
  let seed = 20261221;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  let out = '';
  for (let i = 0; i < 26; i += 1) {
    const left = 12 + rnd() * 76; const top = 18 + rnd() * 68; const sz = 1.4 + rnd() * 2.2; const op = (0.25 + rnd() * 0.6).toFixed(2);
    out += `<i class="ember" style="left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;width:${sz.toFixed(1)}px;height:${sz.toFixed(1)}px;opacity:${op}"></i>`;
  }
  return out;
}

/** 소켓/룬 점 표시(가방 셀 'runes' · 슬롯 판 'gem'). */
function bagSocketDots(inst, kind) {
  if (!inst) return '';
  let arr = null;
  if (Array.isArray(inst.sockets) && inst.sockets.length) arr = inst.sockets.map((g) => !!g);
  else if (Array.isArray(inst.runes) && inst.runes.length) arr = inst.runes.map(() => true);
  else if (inst.socketCount) arr = Array.from({ length: Math.min(2, inst.socketCount) }, () => false);
  if (!arr) return '';
  return `<span class="${kind === 'runes' ? 'runes' : 'gem'}">${arr.map((on) => `<i class="${on ? '' : 'off'}"></i>`).join('')}</span>`;
}

function equipTab(st, dg) {
  const ps = Rules.playerStats(st);
  const dgs = Rules.equippedGearStats(dg);
  const inv = Array.isArray(dg.inventory) ? dg.inventory : [];
  const byUid = new Map(inv.map((it) => [it.uid, it]));
  const heroCls = Rules.heroClassOf(st);
  const heroInfo = Rules.HERO_CLASSES[heroCls] || { name: '전사' };
  const heroName = (st.rpg && st.rpg.heroName) || '아셀';
  const heroG = Rules.heroGenderOf(st) === 'F';
  const gradeFilter = drawer.gradeFilter || 'all';
  const slotFilter = drawer.slotFilter || 'all';
  const items = inv.map((inst) => { const g = Rules.gearOfInstance(inst); return g ? { inst, g } : null; }).filter(Boolean);
  const gKey = (g) => normalizeGrade(g && g.grade);

  /* ── 배열된 장비(슬롯 판·방패 표시용) ── */
  const gearMap = {};
  const gearSummary = {};
  for (const slot of SLOT_ORDER) {
    const uid = dg.equipped ? dg.equipped[slot] : null;
    const inst = uid ? byUid.get(uid) : null;
    const g = inst ? Rules.gearOfInstance(inst) : null;
    gearMap[slot] = g ? { g, inst } : null;
    gearSummary[slot] = g ? { id: g.id, grade: gKey(g), name: (inst && inst.noviceName) || g.name, en: g.en || '', lv: (inst && inst.lv) || 0 } : null;
  }
  const equippedCount = SLOT_ORDER.filter((sl) => !!gearMap[sl]).length;
  const curArmorGrade = (() => { const g = gearMap.armor ? gearMap.armor.g : (gearMap.weapon ? gearMap.weapon.g : null); return g ? g.grade : 'common'; })();

  /* ── 슬롯 판(옥타곤 금속판) ── */
  const slotPlate = (slot) => {
    const info = gearMap[slot];
    if (!info) {
      return `<button type="button" class="dg-eq-slot gbag-slot gbag-empty empty" data-dg-act="none" data-slot="${slot}" title="${SLOT_LABEL[slot]} — 빈 슬롯">
        <span class="plate"><span class="plate-in"><img src="./assets/icons/${BAG_SLOT_ICON[slot]}.png" alt=""></span></span>
        <span class="lbl">${SLOT_LABEL[slot]}</span></button>`;
    }
    const { g, inst } = info;
    const gr = gKey(g);
    const lv = inst.lv ? `<span class="lv">+${inst.lv}</span>` : '';
    return `<button type="button" class="dg-eq-slot gbag-slot g-${gr} grade-${g.grade}" data-dg-act="select" data-uid="${inst.uid}" title="${esc((inst.noviceName || g.name))}${inst.lv ? ' +' + inst.lv : ''} — ${GRADE_LABEL[g.grade]} · ${SLOT_LABEL[slot]}">
      <span class="plate"><span class="plate-in"><img src="${gearIconOf(g)}" alt="">${lv}${bagSocketDots(inst, 'gem')}</span></span>
      <span class="lbl"><b>${SLOT_LABEL[slot]}</b> · <span class="gc-${gr}">${GRADE_LABEL[g.grade]}</span></span></button>`;
  };
  const sh = shieldStyleOf(gearSummary, heroCls);
  const shGr = normalizeGrade(sh.grade);
  const shStats = sh.stats ? Object.entries(sh.stats).map(([k, v]) => `${({ def: '방어', hp: '생명력', mp: '마나', atk: '공격력', crit: '치명타', speed: '이동' }[k] || k)} +${k === 'crit' ? Math.round(v * 100) + '%' : v}`).join(' · ') : '';
  const shieldPlate = sh.active && heroCls === 'warrior'
    ? `<div class="dg-eq-slot gbag-slot gbag-auto g-${shGr}" data-shield-shape="${esc(sh.shapeId || '')}" title="${esc(sh.name)} — ${esc(shStats)} · 직업·등급 연동 3D 자동 방패(장착 조작 없음)">
        <span class="plate"><span class="plate-in"><img src="./assets/icons/shield.png" alt=""></span></span>
        <span class="lbl"><b>방패</b> · <span class="gc-${shGr}">${GRADE_LABEL[sh.grade] || '일반'}</span></span></div>`
    : `<div class="dg-eq-slot gbag-slot gbag-locked empty" title="방패 — 이 직업은 방패를 들지 않습니다">
        <span class="plate"><span class="plate-in"><img src="./assets/icons/shield.png" alt=""></span></span>
        <span class="lbl">방패</span></div>`;
  const amuletPlate = `<div class="dg-eq-slot gbag-slot gbag-locked empty" title="부적 — 아직 개방되지 않은 슬롯">
      <span class="plate"><span class="plate-in"><img src="./assets/icons/amulet.png" alt=""></span></span>
      <span class="lbl">부적</span></div>`;

  /* ── 필터 칩(등급·부위)과 개수 ── */
  const gradeCounts = { all: items.length, common: 0, rare: 0, legendary: 0 };
  for (const { g } of items) gradeCounts[gKey(g)] += 1;
  const groupCounts = { all: items.length, weapon: 0, armor: 0, accessory: 0 };
  for (const { g } of items) groupCounts[BAG_SLOT_GROUP[g.slot] || 'armor'] += 1;
  const gradeChips = BAG_GRADE_CHIP.filter(([id]) => id === 'all' || gradeCounts[id] > 0)
    .map(([id, label, color]) => `<button type="button" class="fchip${gradeFilter === id ? ' on' : ''}" data-dg-act="bag-filter-grade" data-grade="${id}"${color ? ` style="--c:${color}"` : ''}>${color ? '<span class="dot"></span>' : ''}${label} <i>${gradeCounts[id]}</i></button>`).join('');
  const groupChips = BAG_GROUP_LABEL.filter(([id]) => id === 'all' || groupCounts[id] > 0)
    .map(([id, label]) => `<button type="button" class="fchip${slotFilter === id ? ' on' : ''}" data-dg-act="bag-filter-slot" data-slot="${id}">${label} <i>${groupCounts[id]}</i></button>`).join('');

  /* ── 24칸 격자(필터·등급순 정렬 · 남는 칸은 빈 칸) ── */
  const shown = items
    .filter(({ g }) => (gradeFilter === 'all' || gKey(g) === gradeFilter) && (slotFilter === 'all' || (BAG_SLOT_GROUP[g.slot] || 'armor') === slotFilter))
    .sort((a, b) => (BAG_GRADE_RANK[gKey(a.g)] - BAG_GRADE_RANK[gKey(b.g)]) || ((BAG_SLOT_RANK[a.g.slot] == null ? 9 : BAG_SLOT_RANK[a.g.slot]) - (BAG_SLOT_RANK[b.g.slot] == null ? 9 : BAG_SLOT_RANK[b.g.slot])) || ((b.inst.lv || 0) - (a.inst.lv || 0)));
  const cellHtml = ({ inst, g }) => {
    const gr = gKey(g);
    const eq = Rules.isEquippedUid(dg, inst.uid);
    const sel = drawer.selUid === inst.uid;
    const dispName = inst.noviceName || g.name;
    return `<button type="button" class="dg-inv-cell g-${gr} grade-${g.grade}${eq ? ' is-eq' : ''}${sel ? ' sel' : ''}" data-dg-act="select" data-uid="${inst.uid}" data-novice="${inst.novice ? '1' : '0'}" title="${esc(dispName)}${inst.lv ? ' +' + inst.lv : ''} · ${GRADE_LABEL[g.grade] || ''} ${SLOT_LABEL[g.slot] || ''}">
      <span class="cplate"></span><span class="cin"><img src="${gearIconOf(g)}" alt="">${inst.lv ? `<em class="lv">+${inst.lv}</em>` : ''}${bagSocketDots(inst, 'runes')}${eq ? '<i class="eqb">E</i>' : ''}${inst.novice ? '<i class="novb">N</i>' : ''}</span></button>`;
  };
  const emptyCell = '<span class="dg-inv-cell empty"><span class="cplate"></span><span class="cin"><i class="corner-mark"></i></span></span>';
  const cellList = shown.map(cellHtml);
  while (cellList.length < 24) cellList.push(emptyCell);
  const shownNote = (gradeFilter !== 'all' || slotFilter !== 'all') ? `<em class="gbag-shownnote">필터 결과 ${shown.length}점</em>` : '';

  /* ── 하급 일괄 분해 미리보기(기존 bulkSellCommon 과 같은 기준: 미장착 · 비전설) ── */
  const hasGearInv = items.length > 0;
  let bulkN = 0; let bulkSilver = 0; let bulkStones = 0;
  for (const { inst, g } of items) {
    if (Rules.isEquippedUid(dg, inst.uid)) continue;
    if (g.grade === 'legendary') continue;
    const sv = Rules.salvageValue(g);
    bulkN += 1; bulkSilver += sv.silver || 0; bulkStones += sv.stones || 0;
  }
  const bulky = bulkN > 0;
  const slotPct = Math.max(0, Math.min(100, Math.round((inv.length / 24) * 100)));
  const meterCls = slotPct >= 100 ? 'over' : (slotPct >= 75 ? 'warn' : '');

  /* ── 오른쪽: 상세·비교 패널 ── */
  let detail = `<div class="dg-bag-empty gbag-empty"><b>장비를 선택하세요</b><p>가방 격자의 아이템을 탭하면 오른쪽에 <em>현재 장착 장비와 나란한 비교</em>와 <em>[장착]·[분해]</em> 버튼이 표시됩니다.</p></div>`;
  if (drawer.selUid) {
    const inst = byUid.get(drawer.selUid);
    const cmp = Rules.compareWithEquipped(dg, drawer.selUid);
    if (cmp) {
      const candG = gKey(cmp.candidate);
      const eqd = Rules.isEquippedUid(dg, drawer.selUid);
      const curUid = dg.equipped[cmp.slot];
      const curInst = curUid ? byUid.get(curUid) : null;
      const curItem = curInst ? Rules.gearOfInstance(curInst) : null;
      const curStats = curItem ? Rules.gearStatsAtLevel(curItem, curInst.lv || 0) : {};
      const candStats = Rules.gearStatsAtLevel(cmp.candidate, cmp.lv || 0);
      const b6cmp = !eqd ? GuildModules.b6CompareEquip(st, drawer.selUid, Rules.playerStats, Rules.gearOfInstance) : null;
      const useB6 = !!(b6cmp && b6cmp.ok);
      const STAT_ROWS = useB6
        ? [['atk', '공격력'], ['def', '방어력'], ['maxHp', '생명력'], ['maxMp', '마나'], ['crit', '치명타'], ['moveSpeed', '이동']]
        : [['atk', '공격력'], ['def', '방어력'], ['hp', '생명력'], ['mp', '마나'], ['crit', '치명타'], ['speed', '이동']];
      const fmtVal = (k, v) => (k === 'crit' ? Math.round(v * 100) + '%' : String(Math.round(v * 100) / 100));
      /* v88 — 이미 장착한 장비를 골랐을 때는 자기 자신과 비교(“1→1 ±0”)하지 않고 현재 스탯만 보여준다. */
      const dispName = (inst && inst.noviceName) || cmp.candidate.name;
      const selfEquipped = eqd;
      const rowsData = [];
      for (const [k, label] of STAT_ROWS) {
        let a; let b;
        if (useB6) { a = Number(b6cmp.before[k]) || 0; b = Number(b6cmp.after[k]) || 0; }
        else { a = curItem ? (Number(curStats[k]) || 0) : 0; b = Number(candStats[k]) || 0; }
        if (!a && !b) continue;
        const d = Math.round((b - a) * 1000) / 1000;
        rowsData.push({ k, label, a, b, d, cls: d > 0 ? 'up' : (d < 0 ? 'dn' : 'eq'), txt: selfEquipped ? '' : (d > 0 ? `▲ +${fmtVal(k, Math.abs(d))}` : (d < 0 ? `▼ −${fmtVal(k, Math.abs(d))}` : '±0')) });
      }
      const diffRows = rowsData.map((r) => `<div class="dg-srow dg-cmp-row ${!selfEquipped && r.d !== 0 ? 'key' : ''}"><span class="sl">${r.label}</span><span class="so dg-cmp-cur">${selfEquipped ? fmtVal(r.k, r.b) : (curItem || useB6 ? fmtVal(r.k, r.a) : '—')}</span><span class="sn dg-cmp-new">${selfEquipped ? '' : fmtVal(r.k, r.b)}</span><span class="sd"><span class="delta ${r.cls}">${r.txt}</span></span></div>`).join('');
      // 대표 스탯(가장 눈에 띄는 변화 — 없으면 첫 행)
      const prio = ['atk', 'def', 'hp', 'maxHp', 'mp', 'maxMp', 'crit', 'speed', 'moveSpeed'];
      const keyRow = rowsData.slice().sort((a, b) => (Math.abs(b.d) - Math.abs(a.d)) || (prio.indexOf(a.k) - prio.indexOf(b.k)))[0] || null;
      const keyRowByPrio = rowsData.find((r) => r.d !== 0 && prio.indexOf(r.k) <= 3) || keyRow;
      const sv = Rules.salvageValue(cmp.candidate);
      const quote = Rules.enhanceQuote(st, drawer.selUid);
      const enhSub = quote.cost ? `성공률 ${Math.round(quote.rate * 100)}% · 은화 ${quote.cost.silver} · 강화석/철 ${quote.cost.iron_scrap}${quote.cost.salt_shard ? ' · 소금 파편 ' + quote.cost.salt_shard : ''}` : '';
      const enhBtn = quote.level < Rules.MAX_ENHANCE
        ? `<button type="button" class="dg-btn primary dg-enh-btn gbag-enh gbag-enh-btn" data-dg-act="enhance" data-uid="${drawer.selUid}" ${quote.ok ? '' : 'disabled'} title="${esc((quote.reason ? quote.reason + ' — ' : '') + '강화 +' + quote.level + ' → +' + (quote.level + 1) + ' (' + enhSub + ')')}">${BAG_ICON.hammer}<span class="dg-enh-main">강화 +${quote.level} → +${quote.level + 1}</span><span class="dg-enh-sub">${esc(enhSub)}</span></button>${quote.ok ? '' : `<em class="dg-fine gbag-enhwhy">${esc(quote.reason || '')}</em>`}`
        : '<em class="dg-fine gbag-enhwhy">최대 강화(+10)에 도달했습니다.</em>';

      /* 특수 옵션 — 오브·접사·룬·소켓·인챈트 */
      const specials = [];
      if (inst && inst.orbs) { const ov = GuildModules.orbViewOf(inst); if (ov && ov.mods.length) specials.push('<b>오브 속성</b> — ' + esc(ov.mods.map((m) => (ORB_MOD_LABEL[m.stat] || m.stat) + ' +' + (m.stat === 'critChance' ? m.value + '%' : m.value)).join(' · '))); }
      if (inst && Array.isArray(inst.affixes) && inst.affixes.length) specials.push('<b>접사</b> — ' + esc(inst.affixes.map((a) => (a.label || '') + ' ' + (a.stat === 'crit' ? Math.round(a.value * 100) + '%' : a.value)).join(' · ')));
      if (inst && Array.isArray(inst.runes) && inst.runes.length) specials.push('<b>룬</b> — ' + esc(inst.runes.join(' · ')) + (inst.runewordId ? ' <i>(' + esc(inst.runewordId) + ')</i>' : ''));
      if (inst && inst.enchantLevel) specials.push('<b>인챈트</b> — +' + inst.enchantLevel);
      const specialHtml = specials.length
        ? `<div class="orn-div"><i class="dia"></i><span>특수 옵션</span><i class="dia"></i></div><div class="gbag-tipsec">${specials.map((x) => `<div class="opt">${BAG_ICON.star4}<span>${x}</span></div>`).join('')}</div>`
        : '';

      /* 세트 · 소켓 */
      const L = Rules.MUSE.Legendary;
      const instRarity = inst && inst.rarity ? L.getRarity(inst.rarity) : null;
      const setDef = inst && inst.setId ? L.getSet(inst.setId) : null;
      const sockList = Array.isArray(inst && inst.sockets) ? inst.sockets : [];
      const socketBtns = sockList.map((gid, idx) => (gid
        ? `<button type="button" class="dg-btn ghost gbag-sockbtn" data-dg-act="extract-gem" data-uid="${inst.uid}" data-idx="${idx}">${esc((L.getGem(gid) || {}).name || gid)} 추출</button>`
        : `<em class="dg-fine gbag-sockempty">빈 소켓 ${idx + 1}</em>`)).join(' ');
      const gemBtns = Object.entries(dg.gems || {}).filter(([, n]) => n > 0).map(([gemId, n]) => {
        const gem = L.getGem(gemId);
        return `<button type="button" class="dg-btn ghost gbag-sockbtn" data-dg-act="socket-gem" data-uid="${inst.uid}" data-gem="${gemId}">${esc(gem ? gem.name : gemId)} ×${n} 장착</button>`;
      }).join(' ');
      let setBoxHtml = '';
      let setCount = 0;
      if (setDef) {
        const eqSetSlots = new Set();
        for (const sl of SLOT_ORDER) { const u = dg.equipped[sl]; const ii = u ? byUid.get(u) : null; if (ii && ii.setId === setDef.id) eqSetSlots.add(sl); }
        setCount = eqSetSlots.size;
        const tpls = (L.ITEM_TEMPLATES || []).filter((t) => t.setId === setDef.id);
        const slotOfTpl = { weapon: 'weapon', helm: 'helmet', armor: 'armor', gloves: 'gloves', boots: 'boots', ring: 'ring', amulet: 'ring' };
        const pieceHtml = tpls.map((t) => {
          const on = (inst && inst.itemId === t.id) || eqSetSlots.has(slotOfTpl[t.slot]);
          return `<span class="piece${on ? ' on' : ''}"><i></i>${esc(t.name)}</span>`;
        }).join('');
        setBoxHtml = `<div class="orn-div"><i class="dia"></i><span>세트 · 소켓</span><i class="dia"></i></div>
        <div class="gbag-tipsec"><div class="setbox">
          <div class="shead"><b>${esc(setDef.name)}</b><em>${setCount} / 4 세트</em></div>
          <div class="pieces">${pieceHtml}</div>
          <div class="setbonus${setCount >= 2 ? ' on' : ''}"><span class="n">2세트</span><span>${esc(setDef.desc2 || '')}</span></div>
          <div class="setbonus${setCount >= 4 ? ' on' : ''}"><span class="n">4세트</span><span>${esc(setDef.desc4 || '')}</span></div>
        </div></div>`;
      }
      const sockHtml = (sockList.length || gemBtns)
        ? `${setDef ? '' : '<div class="orn-div"><i class="dia"></i><span>세트 · 소켓</span><i class="dia"></i></div>'}<div class="gbag-tipsec"><div class="gbag-sockrow">${socketBtns || `<em class="dg-fine gbag-sockempty">소켓 없음</em>`}${gemBtns ? ` ${gemBtns}` : ''}</div></div>`
        : '';
      const loreHtml = instRarity ? `<div class="gbag-lore"><em>${esc(instRarity.name)} · ${esc((L.getTemplate(inst.itemId) || {}).name || '')}</em></div>` : '';
      const socketsCount = (inst && inst.socketCount) || sockList.length || 0;
      const socketSummary = socketsCount ? `소켓 ${sockList.length ? sockList.map((gid) => (gid ? ((L.getGem(gid) || {}).name || gid) : '빈 소켓')).join(' · ') : socketsCount + '칸'}` : '';
      const metaHtml = `<div class="gbag-tipmeta">${socketSummary ? `<span>${esc(socketSummary)}</span>` : '<span></span>'}<span class="r">분해 시 은화 <b>${sv.silver}</b> · 강화석 <b>${sv.stones}</b></span></div>`;

      /* 비교 표시 — 현재 장착 장비 */
      const curLabel = eqd
        ? `<div class="gbag-cmplabel self"><span>현재 장착 중</span><b>${esc(SLOT_LABEL[cmp.candidate.slot] || '')}${cmp.lv ? ' · 강화 +' + cmp.lv : ''}${cmp.candidate.grade === 'legendary' ? ' · 전설' : ''}</b><span class="r">선택한 장비</span></div>`
        : (curItem
          ? `<div class="gbag-cmplabel"><img src="${gearIconOf(curItem)}" alt=""><span>현재 장착</span><b class="gc-${gKey(curItem)}">${esc((curInst && curInst.noviceName) || curItem.name)}${curInst && curInst.lv ? ' +' + curInst.lv : ''}</b><span class="r">기준 장비</span></div>`
          : '<div class="gbag-cmplabel"><span>현재 장착</span><b>없음</b><span class="r">빈 슬롯</span></div>');
      const recBadge = eqd ? '' : (useB6
        ? (b6cmp.label ? `<span class="dg-reco tag gold${b6cmp.deltaScore < 0 ? ' down' : ''}" title="공용 playerStats 로 장착 전/후를 계산한 실제 스탯 비교(룬·세트·시너지 포함) · 전투력 점수는 Z2 item_compare_score">${esc(b6cmp.label)}</span>` : '')
        : ((cmp.score > 0 || (!curItem && cmp.candidate)) ? `<span class="dg-reco tag gold" title="룬·오브·세트 효과를 뺀 기본 장비 스탯 점수 비교입니다">▲ 장비 점수 추천 · +${Math.max(1, Math.round(Math.abs(cmp.score)))}</span>` : (cmp.score < 0 ? '<span class="dg-reco tag down" title="룬·오브·세트 효과를 뺀 기본 장비 스탯 점수 비교입니다">▼ 현 장비가 더 좋음</span>' : '')));
      const vaultBtn = cmp.candidate.grade === 'legendary' && !eqd ? `<button type="button" class="dg-btn ghost gbag-vaultbtn" data-dg-act="vault-deposit" data-uid="${drawer.selUid}" title="창고 보관 — 마을 창고로 옮깁니다">보관</button>` : '';
      const bigStatHtml = (!selfEquipped && keyRowByPrio)
        ? `<div class="gbag-bigstat"><span class="lbl">${keyRowByPrio.label}</span><span class="old">${fmtVal(keyRowByPrio.k, keyRowByPrio.a)}</span><span class="arr">→</span><span class="new">${fmtVal(keyRowByPrio.k, keyRowByPrio.b)}</span><span class="delta ${keyRowByPrio.cls}">${keyRowByPrio.txt}</span></div>`
        : '';
      const statRowsHtml = selfEquipped
        ? `<div class="dg-fine gbag-selfnote">현재 장착 중 — 이 장비의 스탯입니다. 다른 장비를 탭하면 비교가 표시됩니다.</div>${diffRows}`
        : (diffRows || '<div class="dg-cmp-row eq"><span class="sl">스탯 변화 없음</span></div>');
      /* v88 — 단건 분해 1단계 확인(실수 소멸 방지) */
      const salvageBtn = selfEquipped ? '' : (drawer.confirmSalvage === drawer.selUid
        ? `<button type="button" class="dg-btn primary gbag-salvbtn confirm" data-dg-act="salvage" data-uid="${drawer.selUid}" title="다시 누르면 분해합니다">정말 분해?<small>+${sv.silver} 은화 · 되돌릴 수 없음</small></button><button type="button" class="dg-btn ghost gbag-salvbtn" data-dg-act="salvage-cancel" title="취소">취소</button>`
        : `<button type="button" class="dg-btn ghost gbag-salvbtn" data-dg-act="salvage" data-uid="${drawer.selUid}" title="분해하면 되돌릴 수 없습니다 — 한 번 더 확인합니다">분해<small>+${sv.silver} 은화</small></button>`);
      const bannerExtras = [SLOT_LABEL[cmp.candidate.slot] || '', cmp.lv ? '강화 +' + cmp.lv : ''].filter(Boolean).map((t) => `<em>·</em><em>${esc(t)}</em>`).join('');
      detail = `<div class="gbag-tipframe g-${candG}">
        <div class="gbag-tip grade-${cmp.candidate.grade}">
          <div class="gbag-tipscroll">
            <div class="gbag-banner"><i class="dv"></i><span>${GRADE_LABEL[cmp.candidate.grade] || '일반'}</span><i class="dv"></i>${bannerExtras}</div>
            <div class="gbag-tiphero">
              <div class="gbag-medal"><span class="ring dash"></span><span class="ring"></span><img src="${gearIconOf(cmp.candidate)}" alt="">${cmp.lv ? `<span class="lv">+${cmp.lv}</span>` : ''}</div>
              <div class="gbag-tipname"><h3 class="gg-${candG}">${esc(dispName)}</h3>${cmp.candidate.en ? `<div class="en">${esc(cmp.candidate.en)}</div>` : ''}
                <div class="gbag-tags"><span class="tag gold">${GRADE_LABEL[cmp.candidate.grade] || '일반'}</span><span class="tag">${SLOT_LABEL[cmp.candidate.slot] || ''}</span>${cmp.lv ? `<span class="tag">강화 +${cmp.lv}</span>` : ''}${recBadge}</div>
              </div>
            </div>
            ${curLabel}
            ${bigStatHtml}
            <div class="gbag-statrows">${statRowsHtml}</div>
            ${specialHtml}
            ${setBoxHtml}
            ${sockHtml}
            ${loreHtml}
          </div>
          ${metaHtml}
          <div class="gbag-tipacts">
            ${eqd ? `<button type="button" class="dg-btn ghost gbag-equipbtn" data-dg-act="unequip" data-slot="${cmp.candidate.slot}">해제</button>`
              : `<button type="button" class="dg-btn primary gbag-equipbtn" data-dg-act="equip" data-uid="${drawer.selUid}">${BAG_ICON.sword}<span>장착</span></button>`}
            ${salvageBtn}
            ${vaultBtn}
          </div>
          <div class="gbag-enhrow">${enhBtn}</div>
        </div>
      </div>`;
    }
  }

  const heroSub = `Lv.${ps.level} · <b>${esc(heroInfo.name || '전사')}</b> · ${heroG ? '여성' : '남성'}${ps.title ? ' · ' + esc(ps.title) : ''}`;
  return `<section class="dg-sheet dg-bag dg-gothic-bag">
    ${bagGothicDefs()}
    <div class="gbag-frame"><div class="gbag-sheet">
      <svg class="corner tl" aria-hidden="true"><use href="#gbag-filigree"/></svg>
      <svg class="corner tr" aria-hidden="true"><use href="#gbag-filigree"/></svg>
      <svg class="corner bl" aria-hidden="true"><use href="#gbag-filigree"/></svg>
      <svg class="corner br" aria-hidden="true"><use href="#gbag-filigree"/></svg>
      <div class="dg-bag3col">
        <div class="dg-bag-hero" aria-label="현재 착용 장비">
          <div class="dg-hero-stage grade-${curArmorGrade}">
            <div class="gbag-aura"><div class="aura-glow"></div><div class="beam"></div><div class="beam alt"></div>${bagAuraSvg()}</div>
            <div class="gbag-floor"></div>
            <div class="dg-hero-view" aria-label="${esc(heroInfo.name || '전사')} 3D 영웅 — 드래그해 360° 회전"></div>
            <div class="gbag-shade l"></div><div class="gbag-shade r"></div>
            <div class="gbag-embers">${bagEmbersHtml()}</div>
            <div class="gbag-nameplate" title="Lv.${ps.level} · 공격 ${ps.atk} · 방어 ${ps.def} · 생명 ${ps.maxHp} · 마나 ${ps.maxMp} · 치명타 ${Math.round(ps.crit * 100)}%"><div class="nm">${esc(heroName)}</div><div class="sub">${heroSub}</div></div>
            <div class="gbag-slots">
              <div class="dg-hero-col left">${slotPlate('weapon')}${slotPlate('gloves')}${slotPlate('ring')}${shieldPlate}</div>
              <div class="dg-hero-col right">${slotPlate('helmet')}${slotPlate('armor')}${slotPlate('boots')}${amuletPlate}</div>
            </div>
            <div class="gbag-stagefoot">지금 착용한 ${equippedCount}부위 · <b>드래그해 360° 회전</b></div>
          </div>
        </div>
        <div class="dg-bag-mid">
          <div class="gbag-baghead">
            <div class="gbag-bagtitle"><h2>가방</h2><span>INVENTORY</span><em>보유 <b>${inv.length}</b> / 24칸</em></div>
            <div class="gbag-meters"><div class="meter"><div class="mt"><span>무게 · 슬롯</span><b>${inv.length} / 24</b></div><div class="track"><i class="${meterCls}" style="width:${slotPct}%"></i></div></div></div>
          </div>
          <div class="gbag-filters">
            <div class="frow"><em>등급</em>${gradeChips}</div>
            <div class="frow"><em>부위</em>${groupChips}<span class="gbag-sort">${BAG_ICON.sort}등급순</span></div>
          </div>
          <div class="gbag-acts">
            <button type="button" class="gbtn primary" data-dg-act="auto-equip" ${hasGearInv ? '' : 'disabled'} title="보유 장비 중 슬롯별 최고 전투력 장비를 찾아 한 번에 장착합니다">${BAG_ICON.bolt}자동장착</button>
            <button type="button" class="gbtn ghost" data-dg-act="bulk-sell" ${bulky ? '' : 'disabled'} title="미장착 일반·희귀 장비를 한 번에 분해합니다(전설·장착 중 제외)">${BAG_ICON.broom}하급 일괄 분해 · <b>${bulkN}점</b></button>
            <span class="hint">전설·장착 중 제외</span>
          </div>
          <div class="dg-inv-grid">${cellList.join('')}</div>
          <div class="gbag-salvage${bulky ? '' : ' off'}">
            <div class="salvage-in">
              <span class="halo">${BAG_ICON.hammer}</span>
              <div class="tx"><b>하급 일괄 분해 미리보기 — ${bulkN}점</b><span>장착 중·전설 장비는 자동 제외 · <em>되돌릴 수 없음</em></span></div>
              <div class="val"><b>+${bulkSilver}<small>은화</small></b><em>강화석 <i>+${bulkStones}</i></em></div>
            </div>
          </div>
          <div class="gbag-bagfoot">
            <span>탭하여 <b>상세 비교</b></span><i class="sep"></i><span>하급 일괄 분해는 <b>미장착 일반·희귀</b>만</span>${shownNote}
            <span class="r">빈 칸 <b>${Math.max(0, 24 - inv.length)}</b> / 24</span>
          </div>
        </div>
        <div class="dg-bag-right" id="dgBagDetail">${detail}</div>
      </div>
    </div></div>
  </section>`;
}
/* ── 가방 [⚡ 자동장착] — 슬롯별 최고 전투력 장비를 찾아 기존 DUNGEON_EQUIP 규칙으로 일괄 장착 ── */
function autoEquipBest() {
  const st = s(); if (!st || !st.rpg || !st.rpg.dungeon) return;
  const scoreBefore = GuildModules.b6CombatScoreOf(st, Rules.playerStats);
  const plan = GuildModules.b6AutoEquipPlan(st, Rules.playerStats, Rules.gearOfInstance);
  if (!plan || !plan.ok) { env.toast?.('⚡ 자동장착 — 장비 정보를 읽을 수 없습니다'); return; }
  if (!plan.picks.length) { env.toast?.('⚡ 자동장착 — 지금 장착한 장비가 가장 좋습니다'); env.play?.('tap'); return; }
  const done = [];
  for (const p of plan.picks) {
    const ok = env.dispatch({ type: 'DUNGEON_EQUIP', uid: p.uid });
    if (ok !== false) done.push(p);
  }
  if (!done.length) { env.toast?.('⚡ 자동장착 — 장착할 수 있는 장비가 없습니다'); return; }
  // 토스트 점수는 계획의 합산이 아니라 실제 교체 전후 전체 전투력 차이만 표시한다.
  const scoreAfter = GuildModules.b6CombatScoreOf(s(), Rules.playerStats);
  const total = (typeof scoreBefore === 'number' && typeof scoreAfter === 'number')
    ? Math.round((scoreAfter - scoreBefore) * 10) / 10
    : Math.round((plan.deltaScore || 0) * 10) / 10;
  env.toast?.('⚡ 자동장착 — ' + done.length + '부위 교체 · ' + done.map((p) => p.name).join(' · ') + ' · 전투력 ' + (total > 0 ? '+' : '') + total + '점');
  renderDrawer();
  updateTutorialUi();
}

function bulkSellCommon() {
  const st = s();
  const dg = st.rpg.dungeon;
  let n = 0, silver = 0;
  for (const inst of [...(dg.inventory || [])]) {
    if (Rules.isEquippedUid(dg, inst.uid)) continue;
    const g = Rules.gearOfInstance(inst);
    if (!g || g.grade === 'legendary') continue;
    const sv = Rules.salvageValue(g);
    const res = env.dispatch({ type: 'DUNGEON_SALVAGE', uid: inst.uid });
    if (res !== false) { n += 1; silver += sv.silver || 0; }
  }
  env.toast?.(n ? `일반·매직 ${n}점 일괄 판매 — +${silver} 은화 · 강화석` : '정리할 일반·매직 장비가 없습니다');
  renderDrawer();
}

function statText(stats) {
  const p = [];
  for (const k of ['atk', 'def', 'hp', 'mp', 'crit', 'speed']) {
    if (!stats[k]) continue;
    p.push(k.toUpperCase() + ' +' + (k === 'crit' ? Math.round(stats[k] * 100) + '%' : stats[k]));
  }
  return p.join(' · ');
}

function alliesTab(st, dg) {
  const activeAll = [...dg.comp.active, ...dg.merc.active];
  const compCards = Rules.COMPANION_ORDER.map((id) => {
    const def = Rules.STORY_COMPANIONS[id];
    const joined = !!dg.comp.joined[id];
    const lv = Rules.companionLevel(st, id);
    const aff = Rules.companionAffinity(st, id);
    const xp = dg.comp.xp[id] ? dg.comp.xp[id].xp : 0;
    const active = dg.comp.active.includes(id);
    const stt = joined ? Rules.companionStats(st, id) : null;
    return `<article class="dg-ally-card story ${joined ? '' : 'locked'} ${active ? 'is-active' : ''}">
      <span class="dg-ally-ico">${def.icon}</span>
      <div class="dg-ally-main">
        <b>${esc(def.name)} <i>${esc(def.title)}</i></b>
        <em>전용 스킬 · ${esc(def.skill.name)} — ${esc(def.skill.desc)}</em>
        ${joined ? `<div class="dg-ally-xp"><span>Lv.${lv}</span><span class="dg-load"><u style="width:${Math.min(100, Math.round((xp / 725) * 100))}%"></u></span><em>XP ${xp}/725 · 호감도 ${aff}/100</em></div>
        <small>${esc(def.persona.slice(0, 46))}…</small>
        <span class="dg-ally-stats">HP ${stt.maxHp} · ATK ${stt.atk} · DEF ${stt.def}</span>` : `<small>합류 조건 · ${esc((Rules.STORY_RECRUIT && Rules.STORY_RECRUIT[id] && Rules.STORY_RECRUIT[id].text) || (id === 'kaela' ? '1층 고딕 지하묘지 2회 정화 또는 누적 30처치' : id === 'sera' ? '2층 피의 회랑 2회 정화' : '3층 불타는 심연 제단 1회 돌파 후 재도전'))}</small>`}
      </div>
      ${joined ? `<button type="button" class="dg-btn ${active ? 'ghost' : 'primary'}" data-dg-act="ally-toggle" data-id="${id}">${active ? '동행 해제' : '동행'}</button>` : '<span class="dg-lock">미합류</span>'}
    </article>`;
  }).join('');
  const mercCards = Rules.MERC_ORDER.map((id) => {
    const def = Rules.MERCENARIES[id];
    const hired = dg.merc.roster.includes(id);
    const active = dg.merc.active.includes(id);
    const stt = Rules.mercStats(st, id);
    return `<article class="dg-ally-card merc ${hired ? '' : ''} ${active ? 'is-active' : ''}">
      <span class="dg-ally-ico">${def.icon}</span>
      <div class="dg-ally-main"><b>${esc(def.name)} <i>${esc(def.role)}</i></b>
        <em>HP ${stt.maxHp} · ATK ${stt.atk} · DEF ${stt.def}</em>
        <small>선술집 용병 길드 — 은화 ${def.cost}으로 영입</small></div>
      ${hired
        ? `<button type="button" class="dg-btn ${active ? 'ghost' : 'primary'}" data-dg-act="ally-toggle" data-id="${id}">${active ? '동행 해제' : '동행'}</button>`
        : `<button type="button" class="dg-btn primary" data-dg-act="hire" data-id="${id}" ${st.silver < def.cost ? 'disabled' : ''}>영입 −${def.cost}</button>`}
    </article>`;
  }).join('');
  return `<section class="dg-sheet">
    <p class="dg-fine">원정대 편성 — 아셀 1인으로 출발, 동행 최대 ${Rules.MAX_ACTIVE_EXTRA}명(원정대 최대 ${Rules.MAX_PARTY}인). 리아·코르반은 3층 보스 레이드에서 빈 자리에만 합류. 카엘라·세라·발렌은 합류 조건 달성 시 영입. 현재 동행 ${activeAll.length}/${Rules.MAX_ACTIVE_EXTRA} · 은화 ${silverInt(st.silver)}</p>
    <h4 class="dg-sec-h">스토리 동료 <span>서사로 합류 · 전용 스킬 · 성장/호감도</span></h4>
    <div class="dg-ally-list">${compCards}</div>
    <h4 class="dg-sec-h">용병 길드 — 고용 용병 <span>은화로 영입</span></h4>
    <div class="dg-ally-list">${mercCards}</div>
  </section>`;
}

/* ── 길드 탭 (Batch 2: 업적 #83 · 도감 #88 · 거점 #86) ─────────── */
function guildTab(st, dg) {
  const guild = GuildModules.guildOf(st);
  const A = Rules.MUSE.Achievements;
  const B = Rules.MUSE.MonsterBestiary;
  const GB = Rules.MUSE.GuildBase;
  const stats = GuildModules.achievementStatsOf(st);
  const prog = A.achievementProgress(guild.achievements, stats);
  const unlocked = prog.filter((p) => p.unlocked).length;
  const bonus = GuildModules.achievementBonusOf(guild);
  const codex = A.codexProgress(guild.achievements);
  const guildLv = GuildModules.guildLevelOf(st);
  const buffs = GuildModules.guildBuffsOf(guild);
  const facRows = GB.FACILITIES.map((f) => {
    const lv = GB.facilityLevel(guild.base, f.id);
    const q = GuildModules.facilityQuote(st, guild, f.id);
    const pips = '●'.repeat(lv) + '○'.repeat(5 - lv);
    const reqTxt = q.ok ? '' : ({
      guild_level_too_low: '길드 Lv.' + q.requiredGuildLevel + ' 필요',
      prerequisite_not_met: (q.requires ? ((GB.getFacility(q.requires.id) || {}).name || q.requires.id) + ' ' + q.requires.level + '단계 필요' : '선행 시설 필요'),
      not_enough_silver: '은화 ' + silverInt(Math.max(1, Math.ceil(q.missingSilver || 0))) + ' 부족',
      max_level: '최대 단계',
    }[q.reason] || '업그레이드 불가');
    const buffNow = f.buffKey === 'mercenarySlots' ? '고용 슬롯 +' + lv : f.buffKey === 'storageSlots' ? '창고 +' + Math.round(lv * f.buffPerLevel) + '칸' : (FACILITY_BUFF_LABEL[f.buffKey] || f.buffKey) + ' +' + Math.round(lv * f.buffPerLevel * 1000) / 10 + '%';
    const nextTxt = q.reason === 'max_level' ? '최대 단계(5/5)' : ('다음 Lv.' + q.toLevel + ' — ' + silverInt(q.cost || 0) + ' 은화 · 길드 Lv.' + q.requiredGuildLevel + (reqTxt ? ' · ' + reqTxt : ''));
    return `<article class="dg-fac ${q.ok ? '' : 'is-locked'}">
      <div class="dg-fac-head"><b>${esc(f.name)}</b><em>${lv}/5</em><span class="dg-fac-pips">${pips}</span></div>
      <div class="dg-fac-main"><span>${esc(buffNow)}</span><em>${esc(nextTxt)}</em></div>
      <button type="button" class="dg-btn ${q.ok ? 'primary' : ''}" data-dg-act="guild-upgrade" data-facility="${f.id}" ${q.ok ? '' : 'disabled'} title="${esc(reqTxt || '')}">${q.reason === 'max_level' ? '최대' : '업그레이드 −' + silverInt(q.cost || 0)}</button>
    </article>`;
  }).join('');
  const achRows = prog.map((p) => `<li class="dg-ach ${p.unlocked ? 'on' : ''}"><b>${p.unlocked ? '✔ ' : '◇ '}${esc(p.name)}</b><span>${p.unlocked ? '달성' : (p.current >= 1 ? Math.floor(p.current) : Math.round(p.current * 100) / 100) + '/' + p.threshold}</span></li>`).join('');
  const spRows = B.SPECIES.map((sp) => {
    const kills = guild.bestiary.kills[sp.id] || 0;
    const b = B.bestiaryBonus(kills);
    const claimed = Number.isFinite(guild.bestiary.claimedTier[sp.id]) ? guild.bestiary.claimedTier[sp.id] : -1;
    const cl = B.claimBestiaryBonus(guild.bestiary, sp.id);
    const canClaim = cl.ok && (cl.granted.dmgBonusPct || cl.granted.dropBonusPct);
    const nextKills = b.tier + 1 < B.BESTIARY_TIERS.length ? B.BESTIARY_TIERS[b.tier + 1].kills : null;
    return `<article class="dg-fac ${canClaim ? '' : 'is-locked'}">
      <div class="dg-fac-head"><b>${esc(sp.name)}</b><em>처치 ${kills}</em></div>
      <div class="dg-fac-main"><span>도감 단계 ${b.tier + 1}/${B.BESTIARY_TIERS.length} — 피해 +${b.dmgBonusPct}% · 드롭 +${b.dropBonusPct}%</span><em>수령 단계 ${claimed + 1} · 다음 목표 ${nextKills != null ? nextKills + '마리' : '완료'}</em></div>
      <button type="button" class="dg-btn ${canClaim ? 'primary' : ''}" data-dg-act="bestiary-claim" data-species="${sp.id}" ${canClaim ? '' : 'disabled'}>${canClaim ? '수령 +' + cl.granted.dmgBonusPct + '/' + cl.granted.dropBonusPct + '%' : (b.tier < 0 ? '미도달' : claimed >= b.tier ? '수령 완료' : '미도달')}</button>
    </article>`;
  }).join('');
  const monRows = A.MONSTERS.map((m) => { const n = guild.achievements.monsters[m.id] || 0; return `<span class="dg-mon ${n ? 'on' : ''}" title="${esc(m.name)}">${esc(m.name)}${n ? ' ×' + n : ''}</span>`; }).join('');
  const legRows = A.LEGENDS.map((l) => { const got = guild.achievements.legends.includes(l.id); return `<span class="dg-mon ${got ? 'on' : ''}">${esc(l.name)}</span>`; }).join('');
  return `<section class="dg-sheet dg-guild">
    <div class="dg-guild-head"><h3>길드 — 길드 Lv.${guildLv}</h3>
      <p class="dg-fine">업적 ${unlocked}/${prog.length} · 도감 ${codex.monsters.seen}/${codex.monsters.total} 몬스터 · ${codex.legends.seen}/${codex.legends.total} 전설 · 영구 보너스 ATK +${bonus.atk} · DEF +${bonus.def} · HP +${bonus.hp} · 치명타 +${Math.round(bonus.critRate * 100)}%</p></div>
    <h4 class="dg-sec-h">거점 시설 5종 <span>업그레이드 → 영구 버프 · 출전 3인 고정 · 선술집은 고용 슬롯만</span></h4>
    <div class="dg-fac-list">${facRows}</div>
    <p class="dg-fine">시설 버프 — 제작·강화 은화 −${Math.round(buffs.craftDiscountPct * 100)}% · 물약 효능 +${Math.round(buffs.potionPotencyPct * 100)}% · 용병 고용 슬롯 +${buffs.mercenarySlots} · 창고 +${buffs.storageSlots}칸 · 드롭 +${Math.round(buffs.dropBonusPct * 100)}%</p>
    <h4 class="dg-sec-h">도감 — 정예 종족 4종 <span>같은 처치는 1회만 · 수령은 단계별 1회</span></h4>
    <div class="dg-fac-list">${spRows}</div>
    <h4 class="dg-sec-h">업적 ${unlocked}/${prog.length} <span>달성 시 영구 패시브 보너스</span></h4>
    <ul class="dg-ach-list">${achRows}</ul>
    <h4 class="dg-sec-h">몬스터 도감 <span>${codex.monsters.seen}/${codex.monsters.total}</span></h4>
    <div class="dg-mon-grid">${monRows}</div>
    <h4 class="dg-sec-h">전설 도감 <span>${codex.legends.seen}/${codex.legends.total}</span></h4>
    <div class="dg-mon-grid">${legRows}</div>
  </section>`;
}

/* ── 제작 탭 (Batch 2 #78 poe: 오브 · 스킬 젬 링크 · 패시브 트리) ─── */
function craftTab(st, dg) {
  const guild = GuildModules.guildOf(st);
  const P = Rules.MUSE.PoeGems;
  const inv = dg.inventory || [];
  const orbWallet = P.ORBS.map((o) => `<span class="dg-orb-pill ${guild.orbs[o.id] ? 'on' : ''}" title="${esc(o.desc)}">${esc(o.name)} ×${guild.orbs[o.id] || 0}</span>`).join('');
  const orbItems = inv.map((inst) => {
    const gear = Rules.gearOfInstance(inst);
    if (!gear) return '';
    const view = GuildModules.orbTargetOf(inst, gear);
    if (!view) return '';
    const modsTxt = view.mods.length ? view.mods.map((m) => (ORB_MOD_LABEL[m.stat] || m.stat) + ' +' + (m.stat === 'critChance' ? m.value + '%' : m.value)).join(' · ') : '속성 없음';
    const btns = P.ORBS.map((o) => {
      const reason = GuildModules.orbUseReason(guild, inst, gear, o.id);
      return `<button type="button" class="dg-btn ${reason ? '' : 'ghost'}" data-dg-act="orb-use" data-uid="${inst.uid}" data-orb="${o.id}" ${reason ? 'disabled' : ''} title="${esc(reason || o.desc)}">${esc(o.name)}${guild.orbs[o.id] ? ' ×' + guild.orbs[o.id] : ''}</button>`;
    }).join('');
    return `<article class="dg-fac dg-orb-item">
      <div class="dg-fac-head"><b>${esc(inst.noviceName || gear.name)}${inst.lv ? ' +' + inst.lv : ''}</b><em>${ORB_RARITY_LABEL[view.rarity] || view.rarity} · ${SLOT_LABEL[gear.slot] || ''}</em></div>
      <div class="dg-fac-main"><span>${esc(modsTxt)}</span></div>
      <div class="dg-orb-btns">${btns}</div>
    </article>`;
  }).join('') || '<p class="dg-fine">오브를 사용할 일반·희귀 장비가 인벤토리에 없습니다.</p>';
  const skills = Rules.classSkills(Rules.heroClassOf(st));
  const linkRows = skills.map((sk) => {
    const gems = guild.gemLinks[sk.id] || [];
    const comp = GuildModules.computeGemSkill(guild, sk);
    const linked = gems.length ? gems.map((gId) => { const g = P.GEM_BY_ID[gId]; return `<span class="dg-gem on">${esc(g ? g.name : gId)} <button type="button" data-dg-act="gem-unlink" data-skill-id="${sk.id}" data-gem="${gId}" aria-label="해제">✕</button></span>`; }).join('') : '<em class="dg-fine">링크 없음 — 기본 성능</em>';
    const addBtns = P.SUPPORT_GEMS.map((g) => {
      if (gems.includes(g.id)) return '';
      const owned = guild.supportGems[g.id] || 0;
      if (!owned) return '';
      const chk = GuildModules.gemLinkCheck(guild, sk, g.id);
      return `<button type="button" class="dg-btn ${chk.ok ? 'ghost' : ''}" data-dg-act="gem-link" data-skill-id="${sk.id}" data-gem="${g.id}" ${chk.ok ? '' : 'disabled'} title="${esc(chk.ok ? g.name + ' — ' + (g.effects ? '보조 효과' : '') : chk.reason)}">+ ${esc(g.name)}${owned > 1 ? ' ×' + owned : ''}</button>`;
    }).join('');
    const stat = comp && comp.ok ? `more ×${Math.round(comp.more * 100) / 100} · 마나 ${comp.manaCost} · 치명타 ${Math.round(comp.critChance * 100)}% · DPS ${Math.round(comp.dps)}` : `기본 — 마나 ${sk.mp || 0} · 쿨 ${sk.cd || 0}s`;
    return `<article class="dg-fac dg-gem-row">
      <div class="dg-fac-head"><b>${esc(sk.name)}</b><em>${esc((sk.tags || []).join(' / '))}</em></div>
      <div class="dg-fac-main"><span>${linked}</span><em>${esc(stat)}</em></div>
      <div class="dg-orb-btns">${addBtns || '<em class="dg-fine">추가할 보유 보조 젬 없음</em>'}</div>
    </article>`;
  }).join('');
  const pstate = guild.passives;
  const alloc = new Set(pstate.allocated || []);
  const nodes = P.PASSIVE_NODES;
  const pos = (n) => [150 + n.x * 32, 250 - n.y * 38];
  const edges = [];
  const seenE = new Set();
  for (const n of nodes) {
    const [x1, y1] = pos(n);
    for (const e of n.edges) {
      const key = [n.id, e].sort().join('|');
      if (seenE.has(key)) continue;
      seenE.add(key);
      const t = P.NODE_BY_ID[e];
      if (!t) continue;
      const [x2, y2] = pos(t);
      edges.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${alloc.has(n.id) && alloc.has(e) ? 'on' : ''}" />`);
    }
  }
  const nodeEls = nodes.map((n) => {
    const [x, y] = pos(n);
    const on = alloc.has(n.id);
    const canAlloc = !on && pstate.availablePoints > 0 && n.edges.some((e) => alloc.has(e));
    const act = n.id === P.START_NODE ? '' : (on ? 'passive-refund' : 'passive-alloc');
    const eff = Object.entries(n.effects || {}).map(([k, v]) => k + ' ' + (v > 0 ? '+' : '') + v).join(', ') || '시작점';
    return `<g class="dg-pnode ${on ? 'on' : ''} ${n.tier} ${canAlloc ? 'can' : ''}" ${act ? `data-dg-act="${act}" data-node="${n.id}"` : ''}><title>${esc(n.name)} — ${esc(eff)}</title><circle cx="${x}" cy="${y}" r="${n.tier === 'keystone' ? 11 : n.tier === 'notable' ? 9 : 7}"></circle><text x="${x}" y="${y + 3}" text-anchor="middle">${n.tier === 'keystone' ? '★' : n.tier === 'notable' ? '◆' : on ? '●' : '○'}</text></g>`;
  }).join('');
  const pt = GuildModules.passiveTotalsOf(guild).totals;
  const ptTxt = Object.keys(pt).length ? Object.entries(pt).map(([k, v]) => k + ' ' + (v > 0 ? '+' : '') + Math.round(v * 100) / 100).join(' · ') : '없음';
  return `<section class="dg-sheet dg-craft">
    <h3>제작 — 오브 · 스킬 젬 · 패시브</h3>
    <h4 class="dg-sec-h">오브 크래프팅 <span>일반·희귀 장비 속성 변경 — 전투 승리·심연 균열 보상으로 획득</span></h4>
    <div class="dg-orb-wallet">${orbWallet}</div>
    <div class="dg-fac-list">${orbItems}</div>
    <h4 class="dg-sec-h">스킬 젬 링크 <span>보조 젬 ${P.SUPPORT_GEMS.length}종 · 최대 ${P.MAX_LINKS}소켓(보조 ${P.MAX_LINKS - 1}) — 링크한 스킬의 피해가 전투에 반영</span></h4>
    <div class="dg-fac-list">${linkRows}</div>
    <h4 class="dg-sec-h">패시브 트리 <span>가용 ${pstate.availablePoints} / 총 ${pstate.totalPoints} (레벨·보스 처치·심연 클리어로 획득)</span></h4>
    <p class="dg-fine">투자 효과: ${esc(ptTxt)}</p>
    <div class="dg-passive-wrap">
      <svg class="dg-passive-svg" viewBox="0 0 300 262" role="img" aria-label="패시브 트리">${edges.join('')}${nodeEls}</svg>
      <div class="dg-passive-side">
        <p class="dg-fine">노드를 눌러 투자(인접 노드 필요) · 투자한 노드를 눌러 환불(연결이 끊기면 차단).</p>
        <button type="button" class="dg-btn ghost" data-dg-act="passive-reset">패시브 초기화</button>
      </div>
    </div>
  </section>`;
}

function storyTab(st, dg) {
  const list = Story.chronicle(st);
  const prog = Story.storyProgress(st);
  const cuts = [1, 2, 3].map((n) => `<button type="button" class="dg-btn ghost" data-dg-act="cut-play" data-act="${n}">▶ ${n}막 컷신 다시 보기</button>`).join('');
  const actsHtml = [1, 2, 3].map((a) => {
    const entries = list.filter((b) => b.act === a);
    return `<section class="dg-chron-act"><h4>${esc(Story.ACTS[a].title)} <i>${esc(Story.ACTS[a].sub)}</i></h4>
      ${entries.length ? entries.map((b) => `<article class="dg-chron-entry"><b>${esc(b.title)}</b><em>${esc(b.kicker)}</em>
        ${b.lines.map((l) => `<p><span>${l.icon} ${esc(l.who)}</span>${esc(l.text)}</p>`).join('')}
        ${b.choice ? `<p class="dg-chron-choice">선택 — ${esc(b.choice.label)} <i>${esc(Act1FixV89.quoteReply(b.choice.reply))}</i></p>` : ''}</article>`).join('') : '<p class="dg-fine">아직 해금되지 않은 서사입니다.</p>'}
    </section>`;
  }).join('');
  return `<section class="dg-sheet dg-chron">
    <div class="dg-chron-head"><b>연대기 · 스토리</b><span>해금 ${prog.unlocked}/${prog.total}</span><div class="dg-chron-cuts">${cuts}</div></div>
    <p class="dg-fine">${esc(Story.WORLD_CONTEXT)}</p>
    ${actsHtml}
  </section>`;
}

/* ── v88 — [모험] 탭 정리: 과도한 장문 덤프를 섹션 접기 카드(details/summary)로 나누고, 내부 개발 문구를 플레이어 문구로 바꾼다. ── */
function advSecIsOpen(id) { return advOpenSecs ? advOpenSecs.has(id) : !!ADV_DEFAULT_OPEN[id]; }
function advSec(id, title, sub, body) {
  const open = advSecIsOpen(id);
  return `<details class="dg-adv-sec" data-adv-sec="${esc(id)}"${open ? ' open' : ''}><summary class="dg-sec-h dg-adv-head">${title}${sub ? ` <span>${sub}</span>` : ''}</summary><div class="dg-adv-body">${body}</div></details>`;
}
/* 드롭 상자 버튼의 내부 영문 코드(kind/grade/detail) → 플레이어용 한국어 */
const DROP_KIND_KO = Object.freeze({ weapon: '무기', armor: '방어구', shield: '방패', helm: '투구', gloves: '장갑', boots: '장화', belt: '벨트', amulet: '목걸이', ring: '반지', rune: '룬', gem: '보석', charm: '부적', potion: '물약' });
const DROP_GRADE_KO = Object.freeze({ normal: '일반', magic: '매직', rare: '희귀', set: '세트', unique: '유니크' });
const DROP_GEM_KO = Object.freeze({ ruby: '루비', sapphire: '사파이어', emerald: '에메랄드', topaz: '토파즈', amethyst: '자수정', diamond: '다이아몬드', skull: '해골' });
const DROP_CHARM_KO = Object.freeze({ small: '소형 부적', large: '대형 부적', grand: '거대 부적' });
const DROP_POTION_KO = Object.freeze({ health: '생명 물약', mana: '마나 물약' });
function dropLabelOf(d) {
  const kind = d && d.kind;
  const icon = ({ weapon: '⚔', armor: '🛡', shield: '🛡', helm: '⛑', gloves: '🥊', boots: '🥾', belt: '🥾', amulet: '💍', ring: '💍', rune: '🔮', gem: '💎', charm: '🔖', potion: '🧪' }[kind] || '🎁');
  const dt = d && d.detail;
  let detail = '';
  if (dt) {
    if (kind === 'rune') detail = (GuildModules.Batch6.RuneWordMod && GuildModules.Batch6.RuneWordMod.RUNE_BY_ID[dt] && GuildModules.Batch6.RuneWordMod.RUNE_BY_ID[dt].name) || ((Rules.MUSE.EnchantRunewords.getRune(dt) || {}).name) || String(dt).toUpperCase();
    else if (kind === 'gem') detail = DROP_GEM_KO[dt] || dt;
    else if (kind === 'charm') detail = DROP_CHARM_KO[dt] || dt;
    else if (kind === 'potion') detail = DROP_POTION_KO[dt] || dt;
    else detail = dt;
  }
  const nm = DROP_KIND_KO[kind] || '전리품';
  const grade = d && d.grade ? (DROP_GRADE_KO[d.grade] || d.grade) : '';
  return `${icon} ${nm}${detail ? ' · ' + detail : ''}${grade ? ' · ' + grade : ''}`;
}
/* 스토리 퀘스트 목표 내부 키(type/targetId) → 플레이어용 한국어 */
const STORY_OBJ_KO = Object.freeze({ reach_zone: '구역 도달', clear_zone: '구역 정화', defeat_boss: '보스 격파', collect_item: '아이템 수집', slay: '처치' });
const STORY_TARGET_KO = Object.freeze({ arden_monastery: '아르덴 수도원', monastery_crypt: '지하묘지', crypt_depths: '묘지 심층부', ashen_desert: '잿빛 사막', sunken_ruins: '가라앉은 유적', tomb_of_kings: '왕들의 무덤', cursed_swamp: '저주받은 늪지', swamp_temple: '늪지 신전', azgoras_lair: '아즈고라스의 소굴', hell_fortress_gate: '지옥 성채 성문', hell_fortress: '지옥 성채', abyss_throne: '심연의 옥좌', crypt_skeleton: '묘지 해골', sand_wraith: '모래 망령', swamp_acolyte: '늪지 사제', hell_legionnaire: '지옥 군단병', sealed_relic: '봉인된 성유물', tomb_key_shard: '무덤 열쇠 조각', purifying_incense: '정화 향', abyss_rune_stone: '심연 룬석', abyss_throne_cleared: '심연의 옥좌 정화', bone_warden: '뼈의 감시자', sand_sovereign: '모래의 군주', azgoras: '아즈고라스', abyss_lord: '심연 군주' });
function storyObjText(obj) { return `${STORY_OBJ_KO[obj.type] || '목표'} — ${STORY_TARGET_KO[obj.targetId] || '알 수 없는 대상'} ×${obj.count || 1}`; }

/* ── Batch 6 — 《다크 솔트 1》 완전체: 선술집 도박 · 스토리 퀘스트 · 순서형 룬워드 · 비밀 목장/우버 · 부적 가방 · 크래프트 · 웨이포인트 · 시체 회수 · 스킬 트리 · TC 상자 · 필드 이벤트 · 모험 일지 · 세트/유니크 · 월드 보스 · 네메시스 · 하드코어 명예의 전당 ── */
function batch6Html(st, dg, guild) {
  const B6 = GuildModules.Batch6;
  const b6 = guild.b6;
  const inVillage = st.phase === 'HUB' || (dg.activeRun && dg.activeRun.floor === 0);
  const inField = st.phase === 'DUNGEON' && dg.activeRun && dg.activeRun.field != null;
  const run = dg.activeRun || {};
  const seq = int0(b6.seq.tx);
  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

  /* 1) 선술집 도박 */
  const tv = b6.tavern || {};
  const tavernHtml = `<p class="dg-fine">연승 ${tv.winStreak || 0} (배수 ×${B6.TavernMod.streakMultiplier(tv.winStreak || 0)}) · 천장 ${tv.pity || 0}/${B6.TavernMod.PITY_LIMIT} · 하루 주사위 ${B6.TavernMod.DAILY_DICE_LIMIT}판·뽑기 ${B6.TavernMod.DAILY_GACHA_LIMIT}회 (턴 ${st.turn})</p>
    <div class="dg-orb-btns">
      <button type="button" class="dg-btn primary" data-dg-act="b6-tavern-dice" data-bet="10" ${inVillage ? '' : 'disabled'}>🎲 주사위 10</button>
      <button type="button" class="dg-btn primary" data-dg-act="b6-tavern-dice" data-bet="50" ${inVillage ? '' : 'disabled'}>🎲 50</button>
      <button type="button" class="dg-btn ghost" data-dg-act="b6-tavern-gacha" ${inVillage && st.silver >= 80 ? '' : 'disabled'}>🎁 미확인 장비 뽑기 — 80 은화</button>
      <button type="button" class="dg-btn ghost" data-dg-act="tavern-open" ${inVillage ? '' : 'disabled'}>🍺 선술집 열기</button>
    </div>`;

  /* 2) Act I~IV 스토리 퀘스트 */
  const sqList = B6.b6StoryList(guild) || [];
  const curQuest = sqList.find((q) => q.status === 'active') || sqList.find((q) => q.status === 'available');
  const sqNext = sqList.find((q) => q.status === 'available' && (!curQuest || q.id !== curQuest.id));
  const sqDone = sqList.filter((q) => q.status === 'completed').length;
  const questRow = (q) => {
    if (!q) return '';
    const obj = q.objective || {};
    const target = q.act ? `제${q.act}막 · ${q.title}` : q.title;
    const objTxt = storyObjText(obj);
    const btn = q.status === 'available' ? `<button type="button" class="dg-btn primary" data-dg-act="b6-story-accept" data-quest="${esc(q.id)}">📜 수락 — ${esc(q.giver || '')}</button>`
      : q.status === 'active' ? `<button type="button" class="dg-btn primary" data-dg-act="b6-story-complete" data-quest="${esc(q.id)}">✔ 완료 확인 — ${esc(objTxt)}</button>` : '';
    return `<article class="dg-fac ${q.status === 'active' ? '' : 'is-locked'}"><div class="dg-fac-head"><b>${esc(target)}</b><em>${esc(q.status === 'active' ? '진행 중' : q.status === 'available' ? '수락 가능' : '완료')}</em></div>
      <div class="dg-fac-main"><span>목표 ${esc(objTxt)} · 보상 스킬+${q.reward.skillPoints || 0} / 스탯+${q.reward.statPoints || 0} / 은화 ${q.reward.silver || 0}${q.reward.unlockZone ? ' / 구역 ' + esc(STORY_TARGET_KO[q.reward.unlockZone] || q.reward.unlockZone) : ''}</span></div>${btn}</article>`;
  };
  const storyHtml = `<p class="dg-fine">1막~4막 메인 스토리 ${sqDone}/${sqList.length} 완료 — 앞선 퀘스트를 마쳐야 다음 장이 열립니다.</p>${questRow(curQuest)}${sqNext && sqNext.id !== (curQuest && curQuest.id) ? questRow(sqNext) : ''}`;

  /* 3) 순서형 룬워드 소켓 (#128) — #92 룬 지갑 공유 */
  const rwRows = [];
  for (const inst of (dg.inventory || [])) {
    const gear = Rules.gearOfInstance(inst);
    if (!gear) continue;
    const cands = B6.b6RuneWordCandidates(guild, inst, gear) || [];
    if (!cands.length) continue;
    const eq = dg.equipped && Object.values(dg.equipped).includes(inst.uid);
    const active = inst.b6RuneWord ? `<em class="dg-reco">발동 — ${esc(inst.b6RuneWord.id)} (${esc((inst.b6Socketed || []).join(' → '))})</em>` : '';
    const btns = inst.b6RuneWord
      ? `<button type="button" class="dg-btn ghost" data-dg-act="b6-rw-reset" data-uid="${esc(inst.uid)}">룬 회수(초기화)</button>`
      : cands.map((c) => `<button type="button" class="dg-btn ${c.can ? 'primary' : ''}" data-dg-act="b6-rw-insert" data-uid="${esc(inst.uid)}" data-runes="${esc(c.runes.join(','))}" ${c.can ? '' : 'disabled'} title="${esc(c.can ? c.name + ' — ' + c.runes.join(' → ') : '룬 부족: ' + c.missing.join(', '))}">${esc(c.name)} (${esc(c.runes.join('→'))})${c.missing.length ? ' 🔒' : ''}</button>`).join('');
    rwRows.push(`<article class="dg-fac"><div class="dg-fac-head"><b>${esc(inst.noviceName || gear.name)}${inst.lv ? ' +' + inst.lv : ''}${eq ? ' · 장착' : ''}</b><em>소켓 ${inst.socketCount || 0}칸</em></div><div class="dg-fac-main"><span>${active || '순서형 룬워드 후보'}</span></div><div class="dg-orb-btns">${btns}</div></article>`);
  }
  const runeWallet = Object.entries((guild.runes && guild.runes.inventory) || {}).filter(([, n]) => n > 0).map(([id, n]) => `${esc(B6.RuneWordMod.RUNE_BY_ID[id] ? B6.RuneWordMod.RUNE_BY_ID[id].name : ((Rules.MUSE.EnchantRunewords.getRune(id) || {}).name || id))}×${n}`).join(' · ') || '없음';
  const rwHtml = `<p class="dg-fine">룬 지갑: ${esc(runeWallet)} — 일반·상급 장비의 실제 소켓 수(2칸)에 룬을 정확한 순서로 새기면 룬워드가 발동합니다.</p>${rwRows.join('') || '<p class="dg-fine">소켓(2칸)이 있는 일반·상급 장비가 없습니다 — 대장간 [장비] 탭에서 룬 소켓을 만든 장비가 대상입니다.</p>'}`;

  /* 4) 비밀 심연 목장 · 우버 3보스 (#129) + 부적 가방 (#130) */
  const sc = b6.secretCow;
  const invKeys = Object.entries(sc.inventory || {}).filter(([, n]) => n > 0).map(([id, n]) => `${esc(B6.B6_ITEM_LABEL[id] || id)}×${n}`).join(' · ') || '없음';
  const uberRows = sc.unlocked.uberTrial ? B6.SecretCowMod.UBER_BOSSES.map((ub) => `<button type="button" class="dg-btn primary" data-dg-act="b6-uber-fight" data-boss="${esc(ub.id)}">⚔ ${esc(ub.name)} 도전</button>`).join('') : '';
  const cowCharmRows = (sc.charms || []).map((c) => `<span class="dg-orb-pill on">${esc(c.charmId)} — 올스킬 +${c.skillBonus} · 저항 +${c.allResist}</span>`).join('') || '<em class="dg-fine">보유한 우버 참 없음</em>';
  const cowHtml = `<p class="dg-fine">성물·열쇠: ${esc(invKeys)} · 목장 ${sc.unlocked.secretCow ? '열림' : '잠김'} · 우버 트라이얼 ${sc.unlocked.uberTrial ? '열림' : '잠김'}</p>
    <div class="dg-orb-wallet">${cowCharmRows}</div>
    <div class="dg-orb-btns">
      <button type="button" class="dg-btn primary" data-dg-act="b6-cow-unlock" ${B6.SecretCowMod.canUnlockSecretCow(sc) ? '' : 'disabled'}>🐄 비밀 심연 목장 해금 — 성물 3종</button>
      <button type="button" class="dg-btn primary" data-dg-act="b6-uber-unlock" ${B6.SecretCowMod.canUnlockUberTrial(sc) ? '' : 'disabled'}>💀 우버 트라이얼 해금 — 열쇠 3종</button>
      ${uberRows}
    </div>`;
  const cb = b6.charmBag;
  const cbOwned = cb.owned || [];
  const cbRows = cbOwned.map((c) => {
    const placed = (cb.placedInstanceIds || []).includes(c.instanceId);
    const stats = [c.charmAllSkills ? '올스킬+' + c.charmAllSkills : '', c.charmLife ? '생명+' + c.charmLife : '', c.charmMana ? '마나+' + c.charmMana : '', c.charmAllResist ? '저항+' + c.charmAllResist : '', c.charmMagicFindPct ? '매찬+' + c.charmMagicFindPct + '%' : '', c.charmGoldFindPct ? '금화+' + c.charmGoldFindPct + '%' : ''].filter(Boolean).join(' · ');
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(c.name || c.charmId)}</b><em>${esc(c.size || '')} · ${c.cells || 1}칸 ${placed ? '· 배치됨' : ''}</em></div><div class="dg-fac-main"><span>${esc(stats || '옵션 없음')}</span></div>
      <div class="dg-orb-btns">${placed ? `<button type="button" class="dg-btn ghost" data-dg-act="b6-charm-remove" data-id="${esc(c.instanceId)}">회수</button>` : `<button type="button" class="dg-btn primary" data-dg-act="b6-charm-place" data-id="${esc(c.instanceId)}">배치</button>`}<button type="button" class="dg-btn ghost" data-dg-act="b6-charm-discard" data-id="${esc(c.instanceId)}">폐기</button></div></article>`;
  }).join('') || '<p class="dg-fine">보유 부적이 없습니다 — 처치 드랍으로 모으세요.</p>';
  const usedCells = (cb.placedInstanceIds || []).length ? B6.CharmBagMod.charmBagUsedCells(cb) : 0;
  const bagHtml = `<p class="dg-fine">부적 가방 ${usedCells}/40칸 · 보유 ${cbOwned.length}개 · 지옥불 횃불 ${B6.CharmBagMod.ownsCharm(cb, B6.CharmBagMod.TORCH_CHARM_ID) ? '보유' : '없음 (우버 3보스 완료 정산)'}</p>${cbRows}`;

  /* 5) 크래프트 (#131) */
  const cr = b6.crafted;
  const crRecipes = B6.CraftedMod.CRAFTED_RECIPES;
  const matEq = (cr.items || []).filter((it) => it.kind === 'equipment' && it.grade === 'magic');
  const matRunes = (cr.items || []).filter((it) => it.kind === 'rune');
  const matGems = (cr.items || []).filter((it) => it.kind === 'gem');
  const matJewels = (cr.items || []).filter((it) => it.kind === 'jewel');
  const crReady = [];
  for (const rc of crRecipes) {
    const okEq = matEq.find((it) => it.slot === rc.slot);
    const okR = matRunes.find((it) => it.runeId === rc.runeId);
    const okG = matGems.find((it) => it.gemId === rc.gemId);
    if (okEq && okR && okG && matJewels.length) crReady.push(rc);
  }
  const craftBtns = crReady.slice(0, 4).map((rc) => `<button type="button" class="dg-btn primary" data-dg-act="b6-craft" data-recipe="${esc(rc.id)}">⚒ ${esc(rc.name)} 제작</button>`).join('') || '<em class="dg-fine">지금 완성 가능한 레시피가 없습니다 — 승리 보상으로 재료 묶음을 모으세요.</em>';
  const craftedItems = (cr.items || []).filter((it) => it.kind === 'equipment' && it.grade === 'crafted');
  const craftedRows = craftedItems.map((it) => {
    const st2 = B6.CraftedMod.summarizeCraftedStats(it) || { stats: {} };
    const rc = B6.CraftedMod.getRecipe(it.recipeId);
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(rc ? rc.name : it.recipeId)}</b><em>${esc(it.slot)} · Lv.${it.requiredLevel}</em></div><div class="dg-fac-main"><span>${esc(Object.entries(st2.stats).map(([k, v]) => k + ' +' + v).join(' · '))}</span></div><button type="button" class="dg-btn ghost" data-dg-act="b6-craft-dispose" data-id="${esc(it.instanceId)}">처분</button></article>`;
  }).join('');
  const craftHtml = `<p class="dg-fine">재료 — 매직 장비 ${matEq.length} · 룬 ${matRunes.length} · 최상급 보석 ${matGems.length} · 주얼 ${matJewels.length}</p><div class="dg-orb-btns">${craftBtns}</div>${craftedRows}`;

  /* 6) 웨이포인트 (#132) */
  const wp = b6.waypoints;
  const wps = B6.WaypointsMod.WAYPOINTS.filter((w) => wp.unlockedWaypoints.includes(w.id) && w.id !== wp.currentWaypointId).slice(0, 8)
    .map((w) => `<button type="button" class="dg-btn ghost" data-dg-act="b6-wp-travel" data-wp="${esc(w.id)}" ${inVillage ? '' : 'disabled'} title="이동 비용 ${w.travelCost} 은화">${esc(w.name)} (${w.travelCost})</button>`).join('');
  const wpBosses = (wp.defeatedBosses || []).map((b) => `<span class="dg-orb-pill on">${esc((B6.WaypointsMod.getActBoss(b) || {}).name || b)}</span>`).join('') || '<em class="dg-fine">격파한 액트 보스 없음</em>';
  const wpHtml = `<p class="dg-fine">해금 웨이포인트 ${wp.unlockedWaypoints.length}/${B6.WaypointsMod.WAYPOINTS.length} · 현재 ${esc(wp.currentWaypointId)} · 조합 유물 ${(wp.assembledRelics || []).length}</p><div class="dg-orb-wallet">${wpBosses}</div><div class="dg-orb-btns">${wps || '<em class="dg-fine">이동할 웨이포인트가 없습니다 — 스토리 퀘스트를 완료하면 해금 근거가 열립니다.</em>'}</div>`;

  /* 7) 시체 회수 (#140) */
  const unrecovered = b6.corpse ? Object.values(b6.corpse.corpses || {}).filter((c) => c.status === 'unrecovered') : [];
  const corpseHtml = unrecovered.length
    ? `<p class="dg-fine">미회수 시체 ${unrecovered.length}기 — ${unrecovered.map((c) => `Act ${c.act} ${esc(c.zoneId)} · 은화 ${(c.silverRecoverableCents / 100)} 회수 가능`).join(' / ')}</p><button type="button" class="dg-btn primary" data-dg-act="b6-recover-corpse" ${inField ? '' : 'disabled'}>⚰ 시체 회수</button>`
    : '<p class="dg-fine">회수할 시체가 없습니다. 사망하면 필드에 시체가 남고, 되찾으면 잃은 은화의 75%를 되찾습니다.</p>';

  /* 8) 스킬 시너지 트리 (#142) */
  const stree = b6.skillTree;
  let skillHtml = '<p class="dg-fine">스킬 트리를 준비할 수 없습니다.</p>';
  if (stree) {
    const sum = B6.SkillTreeMod.summary(stree) || {};
    const list = B6.SkillTreeMod.listSkills(stree.classId);
    const skRows = list.filter((sk) => (stree.classId === sk.classId) && (sk.tier === 1 || sk.tier === 2 || B6.SkillTreeMod.directRank(stree, sk.prerequisites[0].skillId) > 0 || sk.tier === 3)).slice(0, 6).map((sk) => {
      const rank = B6.SkillTreeMod.directRank(stree, sk.id);
      return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(sk.nameKo)}</b><em>랭크 ${rank}/${sk.maxRank} · 요구 Lv.${sk.requiredLevel}</em></div><div class="dg-fac-main"><span>${esc(sk.kind === 'passive' ? '패시브 — ' + sk.passive.stat + ' +' + sk.passive.perRank + '/랭크' : '액티브 — 기본 피해 ' + sk.baseDamage)}</span></div><button type="button" class="dg-btn ${sum.unspentPoints > 0 ? 'primary' : ''}" data-dg-act="b6-skill-invest" data-skill="${esc(sk.id)}" ${sum.unspentPoints > 0 ? '' : 'disabled'}>+1 투자</button></article>`;
    }).join('');
    skillHtml = `<p class="dg-fine">${esc((B6.SkillTreeMod.CLASS_NAMES || {})[stree.classId] || stree.classId)} · Lv.${stree.level} — 포인트 ${sum.unspentPoints}/${sum.grantedPoints} · 초기화 ${sum.respecCount}회</p>${skRows}<div class="dg-orb-btns"><button type="button" class="dg-btn ghost" data-dg-act="b6-skill-respec">스킬 초기화</button></div>`;
  }

  /* 9) TC 드롭 상자 (#143) */
  const boxAvail = (b6.lootBox || []).filter((d) => d.status === 'available');
  const boxRows = boxAvail.slice(-12).reverse().map((d) => `<button type="button" class="dg-btn ghost" data-dg-act="b6-loot-take" data-drop="${esc(d.dropId)}">${esc(dropLabelOf(d))}</button>`).join('') || '<em class="dg-fine">상자에 쌓인 드롭이 없습니다 — 처치하면 드롭 상자에 쌓입니다.</em>';
  const boxHtml = `<p class="dg-fine">드롭 상자 — 보유 ${boxAvail.length}개 (처치 1건당 1개 생성 · 같은 상자는 한 번만 열 수 있음)</p><div class="dg-orb-btns">${boxRows}</div>`;

  /* 10) 필드 이벤트·상자 (#144) */
  const mevs = B6.b6ActiveMapEvents(guild).filter((e) => e.status === 'spawned' || e.status === 'active' || e.status === 'completed').slice(-6);
  const mevRows = mevs.map((e) => {
    const kindName = (B6.MapEventsMod.MAP_EVENT_KINDS[e.kind] || {}).name || e.kind;
    const btn = e.status === 'spawned' ? `<button type="button" class="dg-btn primary" data-dg-act="b6-map-open" data-ev="${esc(e.eventId)}">열기</button>`
      : e.status === 'active' ? `<span class="dg-orb-pill">${e.killCount}/${e.requiredKills} 처치</span>`
      : `<button type="button" class="dg-btn primary" data-dg-act="b6-map-settle" data-ev="${esc(e.eventId)}">정산</button>`;
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(kindName)}</b><em>${esc(e.fieldId)} · ${esc(e.status)}</em></div><div class="dg-fac-main"><span>${esc(e.eventId)}</span></div>${btn}</article>`;
  }).join('') || '<p class="dg-fine">활성 필드 이벤트가 없습니다 — 야외 필드에 출정하면 결정론으로 1개 등장합니다.</p>';
  const mevHtml = `<p class="dg-fine">피의 황야 · 저주받은 숲 · 지옥 황무지 — 처치 ID 원장으로 이벤트 간 중복 적립을 차단합니다.</p>${mevRows}`;

  /* 11) Act 모험 일지 (#145) */
  const jv = B6.b6JourneyView(guild);
  const jRows = jv ? jv.milestones.slice(0, 8).map((m) => `<article class="dg-fac ${m.status === 'eligible' ? '' : 'is-locked'}"><div class="dg-fac-head"><b>${esc(m.title)}</b><em>${esc(m.metric)} ${m.metricValue == null ? '—' : m.metricValue} / ${m.threshold}${m.direction === 'lte' ? ' 이하' : ''}</em></div><div class="dg-fac-main"><span>보상 은화 ${m.rewardSilver}</span></div>${m.status === 'eligible' ? `<button type="button" class="dg-btn primary" data-dg-act="b6-journey-claim" data-ms="${esc(m.milestoneId)}">청구</button>` : `<em class="dg-fine">${m.status === 'claimed' ? '청구 완료' : '미달성'}</em>`}</article>`).join('') : '';
  const jHtml = jv ? `<p class="dg-fine">처치 ${jv.totals.kills || 0} · 보스 ${jv.totals.bossesDefeated || 0}/4 · 웨이포인트 ${jv.totals.waypointsDiscovered || 0}/15 · 유니크 ${jv.totals.uniquesDiscovered || 0}/15 · 칭호 ${(jv.titles || []).length}</p>${jRows}` : '<p class="dg-fine">모험 일지를 불러올 수 없습니다.</p>';

  /* 12) 세트/유니크 (#121) */
  const suOwned = b6.su.owned || [];
  const suEq = b6.su.equipped || {};
  const suBonus = B6.b6SuBonuses(guild);
  const suRows = suOwned.slice(-8).reverse().map((id) => {
    const piece = B6.SetUniquesMod.getSuSetPiece(id); const uniq = B6.SetUniquesMod.getSuUnique(id); const def = piece || uniq;
    const slot = def.slot; const eqId = suEq[slot];
    return `<article class="dg-fac ${eqId === id ? '' : 'is-locked'}"><div class="dg-fac-head"><b>${esc(def.name)}</b><em>${esc(slot)} · ${piece ? '세트' + (piece.setId || '') : '유니크'}${eqId === id ? ' · 착용' : ''}</em></div><div class="dg-fac-main"><span>${esc(Object.entries(def.stats || {}).map(([k, v]) => k + ' +' + v).join(' · '))}</span></div>${eqId === id ? `<button type="button" class="dg-btn ghost" data-dg-act="b6-su-unequip" data-slot="${esc(slot)}">해제</button>` : `<button type="button" class="dg-btn primary" data-dg-act="b6-su-equip" data-id="${esc(id)}">장착</button>`}</article>`;
  }).join('') || '<p class="dg-fine">보유한 세트/유니크가 없습니다 — 최종 보스 승리 보상으로 1점씩 획득합니다.</p>';
  const suHtml = `<p class="dg-fine">착용 ${Object.values(suEq).filter(Boolean).length}부위 · 보너스 ${esc(Object.entries(suBonus.stats || {}).map(([k, v]) => k + ' +' + (typeof v === 'number' ? Math.round(v * 100) / 100 : v)).join(' · ') || '없음')}</p>${suRows}`;

  /* 13) 월드 보스 (#99) */
  const wb = b6.worldBoss.current;
  const sched = B6.WorldBossMod.invasionSchedule({ turn: Math.max(1, Math.floor(num(guild.expeditionClock) + 1)) });
  let wbHtml = '';
  if (wb) {
    const boss = B6.WorldBossMod.getWorldBoss(wb.bossId) || { name: wb.bossId };
    wbHtml = `<p class="dg-fine">${wb.status === 'active' ? '침공 중' : wb.status === 'defended' ? '방어 성공(' + (wb.outcome || '') + ')' : '성문 함락'} — ${esc(boss.name)} · 보스 HP ${wb.hp}/${wb.maxHp} · 성문 ${wb.gateHp}/${wb.maxGateHp} · 기여도 ${wb.contribution}</p>
      ${wb.status !== 'active' && !wb.rewardClaimed ? `<button type="button" class="dg-btn primary" data-dg-act="b6-wb-claim">🎁 방어 보상 수령</button>` : `<em class="dg-fine">${wb.rewardClaimed ? '보상 수령 완료' : (wb.status === 'active' ? '침공 진행 중 — 처치로 기여하세요' : '')}</em>`}`;
  } else {
    wbHtml = `<p class="dg-fine">현재 침공 없음 — 다음 성문 침공까지 ${sched && sched.startsIn != null ? sched.startsIn + '턴' : '—'} (게임 턴 ${Math.floor(num(guild.expeditionClock) + 1)} · 40턴 주기 중 31~40턴)</p>`;
  }

  /* 14) 네메시스 (#101) */
  const nem = B6.b6NemesisList(guild);
  const nemRows = nem.list.map((n) => `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(n.name)}</b><em>${esc(n.title)} Lv.${n.level} · 처치 ${n.kills}</em></div><div class="dg-fac-main"><span>ATK ${n.stats ? n.stats.atk : '-'} · HP ${n.stats ? n.stats.hp : '-'} · ${esc(n.trait || '')}</span></div></article>`).join('') || '<p class="dg-fine">활성 네메시스 없음 — 정예에게 쓰러지면 네메시스로 각성합니다.</p>';
  const nemRw = (nem.rewards || []).filter((r) => !r.claimed).map((r) => `<button type="button" class="dg-btn primary" data-dg-act="b6-nem-claim" data-reward="${esc(r.rewardId)}">💀 ${esc(r.title || '복수')} 보상 — 은화 +${r.silver}</button>`).join('') || '<em class="dg-fine">대기 중인 복수 보상 없음</em>';

  /* 15) 하드코어 · 명예의 전당 (#102) */
  const hc = b6.hardcore;
  const hall = B6.HardcoreMod.rankLadder(hc.receipts || []);
  const hallRows = (hall.ranking || []).slice(0, 5).map((r) => `<li class="dg-ach on"><b>${r.rank}. ${esc(r.name)} — ${esc(r.epithet)}</b><span>${r.status === 'cleared' ? '클리어' : '사망'} · 깊이 ${r.bestDepth} · 최고 단타 ${r.bestSingleHit}${r.clearTurns != null ? ' · ' + r.clearTurns + '턴' : ''}</span></li>`).join('') || '<li class="dg-ach"><b>아직 명예의 전당이 비어 있습니다</b><span>하드코어 1목숨 런을 시작하세요</span></li>';
  const hcHtml = `<p class="dg-fine">${hc.active ? '진행 중인 하드코어 런 — ' + esc(hc.active.name || '') + ' · 깊이 ' + hc.active.depth + ' · 턴 ' + hc.active.turns + ' · 단타 ' + Math.round(hc.active.bestSingleHit || 0) : '진행 중인 하드코어 런 없음 · 1목숨 — 사망하면 확정되어 명예의 전당에 오릅니다'}</p>
    <div class="dg-orb-btns">${hc.active ? `<button type="button" class="dg-btn ghost" data-dg-act="b6-hc-abandon">런 포기</button>` : `<button type="button" class="dg-btn primary" data-dg-act="b6-hc-start" ${inVillage ? '' : 'disabled'}>💀 하드코어 1목숨 시작</button>`}</div>
    <ul class="dg-ach-list">${hallRows}</ul>`;

  /* 16) 돌발 인카운터 (#115) */
  const enc = b6.encounters.active;
  let encHtml = '<p class="dg-fine">진행 중인 돌발 인카운터가 없습니다 — 층에 내려가면 결정론으로 1개 등장합니다.</p>';
  if (enc) {
    const def = B6.EncountersMod.getEncounter(enc.encounterId);
    if (def) {
      encHtml = `<p class="dg-fine">${esc(def.name)} — ${esc(def.desc || '')}</p><div class="dg-orb-btns">${def.choices.map((c) => `<button type="button" class="dg-btn ${c.id === 'leave' ? 'ghost' : 'primary'}" data-dg-act="b6-enc-choice" data-choice="${esc(c.id)}" title="${esc((c.success || {}).message || '')}">${esc(c.label)}${c.costSilver ? ' (−' + c.costSilver + ')' : ''}</button>`).join('')}</div>`;
    }
  }

  return `${advSec('adv-b6-tavern', '선술집 — 주사위 대결 · 미확인 장비', '하루 한도 적용', tavernHtml)}
    ${advSec('adv-b6-story', '1막~4막 스토리 퀘스트', '전투·구역 기록으로 목표 판정', storyHtml)}
    ${advSec('adv-b6-story2', '돌발 인카운터', '층별 35종', encHtml)}
    ${advSec('adv-b6-rune', '순서형 룬워드 소켓', '일반·상급 장비 2칸', rwHtml)}
    ${advSec('adv-b6-cow', '비밀 심연 목장 · 우버 3보스', '전용 참(올스킬·저항)', cowHtml)}
    ${advSec('adv-b6-charmbag', '부적 가방 · 횃불', '40칸 · 3보스 완료 → 지옥불 횃불', bagHtml)}
    ${advSec('adv-b6-craft', '크래프트 — 4대 레시피', '매직 장비 + 룬 + 최상급 보석 + 주얼', craftHtml)}
    ${advSec('adv-b6-wp', '웨이포인트', '액트 보스 격파·근거 기록', wpHtml)}
    ${advSec('adv-b6-corpse', '시체 회수', '소수 은화 보존 · 75% 복구', corpseHtml)}
    ${advSec('adv-b6-skill', '스킬 시너지 트리', '4직업 × 3갈래', skillHtml)}
    ${advSec('adv-b6-loot', '드롭 상자', '처치 1건당 1개 · 같은 상자 1회', boxHtml)}
    ${advSec('adv-b6-fieldev', '야외 필드 이벤트 · 상자', '황금상자 · 저주 궤짝 · 돌발 웨이브', mevHtml)}
    ${advSec('adv-b6-journey', '모험 일지 · 마일스톤', '칭호·보상 1회', jHtml)}
    ${advSec('adv-b6-su', '세트 · 유니크', '6세트 · 18유니크', suHtml)}
    ${advSec('adv-b6-wb', '성문 침공 — 월드 보스', '40턴 주기 중 31~40턴', wbHtml)}
    ${advSec('adv-b6-nemesis', '정예 네메시스 라이벌', '쓰러지면 각성 · 복수 보상', `${nemRows}<div class="dg-orb-btns">${nemRw}</div>`)}
    ${advSec('adv-b6-hc', '하드코어 1목숨 · 명예의 전당', '한 번 죽으면 끝', hcHtml)}`;
}
function int0(v) { const n = Number(v); return Number.isFinite(n) ? Math.floor(n) : 0; }

/* ── 모험 탭 (Batch 4: 전직·각성 #120 · 투기장 #93 · 파견 #94 · 유물 감정 #95 · 부적 격자 #97 · 창고 #108 · 큐브 #119 · 난이도 #118 · 벨트/타운포탈 #117) ── */
function adventureTab(st, dg) {
  const guild = GuildModules.guildOf(st);
  const CA = Rules.MUSE.ClassAdvancement;
  const PA = Rules.MUSE.PvpArena;
  const EX = Rules.MUSE.ExpeditionOffline;
  const RA = Rules.MUSE.RelicAppraisal;
  const AT = Rules.MUSE.AbyssTalents;
  const HC = Rules.MUSE.HoradricCube;
  const DM = Rules.MUSE.DifficultyModes;
  const TB = Rules.MUSE.TownPortalBelt;
  const cls = Rules.heroClassOf(st);
  const clsDef = CA.getClassAdvancement(cls);
  const adv = Rules.advancementStatus(st);
  const inVillage = st.phase === 'HUB' || (dg.activeRun && dg.activeRun.floor === 0);

  /* 1) 전직/각성 */
  let advHtml = '';
  if (!adv || !adv.ok) advHtml = '<p class="dg-fine">전직 상태를 읽을 수 없습니다.</p>';
  else if (adv.stage === 'base') {
    const branches = CA.listBranches(cls) || [];
    advHtml = `<p class="dg-fine">${esc(clsDef ? clsDef.name : cls)} · Lv.${adv.level} — Lv.${CA.ADVANCEMENT_LEVEL}에 1차 전직(2분기 중 1개 선택, 재선택 불가) · Lv.${CA.AWAKENING_LEVEL}에 최종 각성</p>
      <p class="dg-fine">기본 패시브: ${esc(clsDef && clsDef.passive ? clsDef.passive.name : '')} — ${esc(clsDef && clsDef.passive ? (clsDef.passive.desc || '') : '')}</p>
      ${branches.map((b) => `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(b.name)}</b><em>HP +${b.statBonuses.hp} · ATK +${b.statBonuses.atk} · DEF +${b.statBonuses.def}${b.statBonuses.crit ? ' · 치명 +' + Math.round(b.statBonuses.crit * 100) + '%' : ''}</em></div><div class="dg-fac-main"><span>패시브 ${esc(b.passive.name)} — ${esc(b.passive.desc || '')}</span><em>각성 ${esc(b.awakening.title)} · 궁극기 ${esc(b.ultimate.name)}</em></div><button type="button" class="dg-btn ${adv.canAdvance ? 'primary' : ''}" data-dg-act="advance" data-branch="${b.id}" ${adv.canAdvance ? '' : 'disabled'}>${adv.canAdvance ? '1차 전직 — ' + esc(b.name) : 'Lv.' + CA.ADVANCEMENT_LEVEL + ' 필요 (' + adv.levelsToAdvancement + ' 남음)'}</button></article>`).join('')}`;
  } else {
    const b = CA.getBranch(cls, adv.branchId);
    advHtml = `<p class="dg-fine">${esc(clsDef ? clsDef.name : cls)} · Lv.${adv.level} · 분기 <b>${esc(b ? b.name : adv.branchId)}</b>${adv.awakened ? ' · 각성 완료' : ''}</p>
      <p class="dg-fine">패시브: ${adv.passive ? esc(adv.passive.name) + ' — ' + esc(adv.passive.desc || '') : ''}</p>
      ${adv.awakened && adv.ultimate ? `<p class="dg-fine">궁극기 해금: <b>${esc(adv.ultimate.name)}</b> — ${esc(adv.ultimate.description || '')} (마나 ${adv.ultimate.mana} · 쿨 ${adv.ultimate.cooldown}s)</p>` : `<button type="button" class="dg-btn ${adv.canAwaken ? 'primary' : ''}" data-dg-act="awaken" ${adv.canAwaken ? '' : 'disabled'}>${adv.canAwaken ? '최종 각성 — ' + esc(b ? b.awakening.title : '') : 'Lv.' + CA.AWAKENING_LEVEL + ' 필요 (' + adv.levelsToAwakening + ' 남음)'}</button><p class="dg-fine">각성 시 — ${esc(b ? b.awakening.title + ' · ' + b.awakening.passive.name + ' · 궁극기 ' + b.ultimate.name : '')}</p>`}`;
  }

  /* 2) 투기장 */
  const pv = guild.pvp;
  const tierNow = PA.tierForRating(pv.rating);
  const medalChips = PA.HONOR_MEDALS.map((m) => `<span class="dg-orb-pill ${pv.medals.includes(m.id) ? 'on' : ''}" title="${esc(m.desc)}">${esc(m.name)}</span>`).join('');
  const rivalRows = PA.RIVAL_TEAMS.map((rv) => `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(rv.name)}</b><em>등급 ${rv.rating} · ${rv.members.map((m) => esc(m.name)).join(' / ')}</em></div><div class="dg-fac-main"><span>${rv.members.map((m) => esc(m.name) + ' HP' + m.hp + ' ATK' + m.atk + ' DEF' + m.def + ' SPD' + m.spd).join(' · ')}</span></div><button type="button" class="dg-btn primary" data-dg-act="pvp-duel" data-rival="${rv.id}" ${inVillage ? '' : 'disabled'}>⚔ 도전</button></article>`).join('');
  const pvpHtml = `<p class="dg-fine">등급 <b>${pv.rating}</b> (${esc(tierNow ? tierNow.name : '')}) · 전적 ${pv.wins}승 ${pv.losses}패 ${pv.draws}무 · 연승 ${pv.streak} (최고 ${pv.bestStreak}) · 명예 ${pv.honorPoints}</p>
    <div class="dg-orb-wallet">${medalChips}</div>
    <div class="dg-fac-list">${rivalRows}</div>`;

  /* 3) 대기 용병 파견 */
  const expState = guild.expedition || EX.createExpeditionState();
  const activeExps = (expState.expeditions || []).filter((e) => e.status === 'active');
  const hiredIdle = (dg.merc.roster || []).filter((id) => !(dg.merc.active || []).includes(id) && !activeExps.some((e) => e.mercenaryId === id));
  const expRows = activeExps.map((e) => {
    const site = EX.getSite(e.siteId); const md = Rules.allyDef(e.mercenaryId);
    const prog = EX.expeditionProgress(e, { currentTurn: guild.expeditionClock });
    const done = EX.isExpeditionComplete(e, { currentTurn: guild.expeditionClock });
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(md ? md.name : e.mercenaryId)} → ${esc(site ? site.name : e.siteId)}</b><em>턴 ${Math.min(guild.expeditionClock - e.startTurn, e.durationTurns)}/${e.durationTurns} · ${Math.round(prog * 100)}%${done ? ' · 완료' : ''}</em></div><div class="dg-fac-main"><span>${esc(site ? site.desc : '')}</span></div><div class="dg-orb-btns"><button type="button" class="dg-btn ${done ? 'primary' : ''}" data-dg-act="exp-settle" data-exp="${esc(e.id)}">정산 (턴 ${guild.expeditionClock})</button><button type="button" class="dg-btn ghost" data-dg-act="exp-recall" data-exp="${esc(e.id)}">조기 귀환</button></div></article>`;
  }).join('') || '<p class="dg-fine">진행 중인 파견이 없습니다.</p>';
  const idleRows = hiredIdle.map((id) => {
    const md = Rules.allyDef(id);
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(md ? md.name : id)}</b><em>대기 중</em></div><div class="dg-orb-btns">${EX.EXPEDITION_SITES.map((s) => `<button type="button" class="dg-btn ghost" data-dg-act="exp-dispatch" data-merc="${id}" data-site="${s.id}" ${inVillage ? '' : 'disabled'} title="${esc(s.desc)}">${esc(s.name)} (${s.minTurns}~${s.maxTurns}턴)</button>`).join('')}</div></article>`;
  }).join('') || '<p class="dg-fine">대기 중인 영입 용병이 없습니다 — 용병 길드에서 용병을 영입하고 동행에서 빼면 파견할 수 있습니다.</p>';
  const expHtml = `<p class="dg-fine">게임 턴 <b>${guild.expeditionClock}</b> — 층 정화·보스 처치로 턴이 흐릅니다. 용병 길드에서 영입한 용병 중 출전하지 않은 대기 용병을 파견합니다.</p>
    ${expRows}<h4 class="dg-sec-h">대기 용병</h4>${idleRows}`;

  /* 4) 유물 감정 */
  const relics = (guild.appraisal && guild.appraisal.relics) || [];
  const scrolls = (guild.appraisal && guild.appraisal.scrolls) || 0;
  const relicRows = relics.slice().reverse().map((r) => {
    if (!r.identified) {
      return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(r.name || r.id)}</b><em>미확인</em></div><div class="dg-fac-main"><span>감정 비용 — 감정 스크롤 1개 우선, 없으면 은화 ${RA.APPRAISAL_SILVER_COST}</span></div><button type="button" class="dg-btn primary" data-dg-act="appraise" data-relic="${esc(r.id)}">🔍 감정하기</button></article>`;
    }
    const res = r.curse ? `저주 — ${esc(r.curse.name)} (축복 ${esc(r.curse.upside.name)} +${r.curse.upside.value}% / 저주 ${esc(r.curse.downside.name)} ${r.curse.downside.value}%)` : (r.blessing ? `축복 — ${esc(r.blessing.name)} +${r.blessing.value}%` : '');
    const gName = (RA.RELIC_GRADES.find((g) => g.id === r.grade) || {}).name || r.grade || '';
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(r.name || r.id)}</b><em>${esc(gName)}${r.curse ? ' · 저주' : ' · 축복'}</em></div><div class="dg-fac-main"><span>${res}</span></div></article>`;
  }).join('') || '<p class="dg-fine">보유한 유물이 없습니다 — 처치 드랍 또는 구매(−120 은화)로 모으세요.</p>';
  const relicHtml = `<p class="dg-fine">감정 스크롤 ×${scrolls} · 은화 ${silverInt(st.silver)} — 축복은 공격력·드롭률·쿨감에, 저주는 방어·이동에 반영됩니다.</p>
    <div class="dg-fac-list">${relicRows}</div>
    <button type="button" class="dg-btn ghost" data-dg-act="relic-buy" ${inVillage && st.silver >= 120 ? '' : 'disabled'}>미확인 유물 구매 — 120 은화 (${inVillage ? '' : '거점 마을 전용'})</button>`;

  /* 5) 심연 부적 격자 6×4 */
  const grid = guild.charms.grid;
  const placements = AT.listPlacements(grid);
  const occupied = {};
  for (const p of placements) for (const cell of AT.cellsFor(p.size, p.x, p.y)) occupied[cell.x + ',' + cell.y] = p;
  const cols = [];
  for (let x = 0; x < AT.GRID_WIDTH; x += 1) {
    for (let y = 0; y < AT.GRID_HEIGHT; y += 1) { occupied[x + ',' + y] = occupied[x + ',' + y]; }
  }
  const gridCells = [];
  for (let y = 0; y < AT.GRID_HEIGHT; y += 1) for (let x = 0; x < AT.GRID_WIDTH; x += 1) {
    const p = occupied[x + ',' + y];
    if (p && p.x === x && p.y === y) gridCells.push(`<button type="button" class="dg-charm-cell ${p.size}" data-dg-act="charm-return" data-uid="${esc(p.uid)}" style="grid-column:${x + 1};grid-row:${y + 1} / span ${p.height}" title="${esc(p.name)} — ${esc(p.desc || '')}">${esc(p.name)}<em>${p.size === 'small' ? '소' : p.size === 'medium' ? '중' : '대'}</em></button>`);
    else if (!p) gridCells.push(`<span class="dg-charm-cell empty" style="grid-column:${x + 1};grid-row:${y + 1}"></span>`);
  }
  const statTxt = (s) => ['life', 'mana', 'moveSpeed', 'allResist', 'goldFind', 'magicFind'].filter((k) => s[k]).map((k) => ({ life: '생명', mana: '마나', moveSpeed: '이동', allResist: '저항', goldFind: '골드', magicFind: '드롭' }[k]) + ' +' + s[k]).join(' · ');
  const bagRows = (guild.charms.bag || []).map((c) => `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(c.name)}</b><em>${({ small: '소형 1칸', medium: '중형 2칸', large: '대형 3칸' }[c.size] || c.size)}</em></div><div class="dg-fac-main"><span>${esc(statTxt(c.stats || {}))}</span></div><button type="button" class="dg-btn primary" data-dg-act="charm-place" data-uid="${esc(c.uid)}">배치</button></article>`).join('') || '<p class="dg-fine">가방에 부적이 없습니다 — 처치 드랍으로 모으세요.</p>';
  const cSt = GuildModules.charmStatsOf(guild);
  const charmHtml = `<p class="dg-fine">패시브 합산 — ${esc(statTxt(cSt)) || '없음'} · 드롭 상한 ${AT.MAGIC_FIND_CAP}%p</p>
    <div class="dg-charm-grid" role="group" aria-label="심연 부적 격자 6×4">${gridCells.join('')}</div>
    <h4 class="dg-sec-h">부적 가방 <span>${(guild.charms.bag || []).length}개</span></h4>
    <div class="dg-fac-list">${bagRows}</div>`;

  /* 6) 마을 창고 (전설 장비) */
  const GV = Rules.MUSE.GuildVaultLegacy;
  const vaultItems = guild.vault && Array.isArray(guild.vault.items) ? guild.vault.items : [];
  const vaultRows = vaultItems.map((it) => {
    const gv = it.rarity && !it.bodyGear ? Rules.gearOfInstance(it) : { name: it.name || it.itemId, grade: 'legendary' };
    return `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(gv ? gv.name : it.itemId)}</b><em>전설</em></div><div class="dg-fac-main"><span>uid ${esc(it.uid)}</span></div><button type="button" class="dg-btn primary" data-dg-act="vault-withdraw" data-uid="${esc(it.uid)}">꺼내기</button></article>`;
  }).join('') || '<p class="dg-fine">창고가 비어 있습니다.</p>';
  const legendInv = (dg.inventory || []).filter((it) => { const gv = Rules.gearOfInstance(it); return gv && gv.grade === 'legendary'; });
  const depositRows = legendInv.map((it) => { const gv = Rules.gearOfInstance(it); const eq = Rules.isEquippedUid(dg, it.uid); return `<button type="button" class="dg-btn ghost" data-dg-act="vault-deposit" data-uid="${esc(it.uid)}" ${eq ? 'disabled' : ''} title="${eq ? '장착 중' : '창고에 보관'}">${esc(gv.name)}${it.lv ? ' +' + it.lv : ''} 보관</button>`; }).join('') || '<em class="dg-fine">보관 가능한 전설 장비가 없습니다.</em>';
  const vaultHtml = `<p class="dg-fine">마을 창고 상자 — 전설 장비를 최대 ${GV.LEGACY_RULES.slotCap}개까지 보관합니다. 보관·인출은 기존 uid 를 그대로 보존합니다.</p>
    <div class="dg-fac-list">${vaultRows}</div>
    <h4 class="dg-sec-h">보관할 전설 장비 <span>${legendInv.length}점</span></h4>
    <div class="dg-orb-btns">${depositRows}</div>`;

  /* 7) 호라드릭 큐브 */
  const cubeInv = GuildModules.cubeInventoryView(guild);
  const cubeKeys = Object.keys(cubeInv).filter((k) => cubeInv[k] > 0);
  const cubeChips = cubeKeys.map((k) => `<span class="dg-orb-pill on">${esc(k)} ×${cubeInv[k]}</span>`).join('') || '<em class="dg-fine">큐브 재료가 없습니다.</em>';
  const recipes = [];
  const tryAdd = (label, ingredients) => { const pv2 = HC.previewRecipe({ ingredients }); if (pv2.ok) recipes.push({ label, ingredients, produced: Object.entries(pv2.produced || {}).map(([k, n]) => k + ' ×' + n).join(', '), recipe: pv2.recipe }); };
  for (const k of cubeKeys) {
    if (cubeInv[k] >= 3) tryAdd('3 → 1', [{ id: k, count: 3 }]);
  }
  for (const grade of HC.POTION_GRADES) {
    const h = 'potion:health:' + grade, m = 'potion:mana:' + grade;
    if ((cubeInv[h] || 0) >= 1 && (cubeInv[m] || 0) >= 1) tryAdd('회복 물약', [{ id: h, count: 1 }, { id: m, count: 1 }]);
  }
  const recipeRows = recipes.map((rc) => `<article class="dg-fac"><div class="dg-fac-head"><b>${esc(rc.recipe)}</b><em>${esc(rc.produced)}</em></div><div class="dg-fac-main"><span>${esc(rc.ingredients.map((x) => x.id + ' ×' + x.count).join(' + '))}</span></div><button type="button" class="dg-btn primary" data-dg-act="cube-transmute" data-ing="${esc(JSON.stringify(rc.ingredients))}">조합</button></article>`).join('') || '<p class="dg-fine">지금 조합할 수 있는 재료가 없습니다.</p>';
  const cubeHtml = `<p class="dg-fine">심연의 큐브 — 같은 룬/보석/물약 3개 → 상위 1개, 체력+마나 같은 등급 → 회복 물약. 처치 드랍으로 재료를 모읍니다.</p>
    <div class="dg-orb-wallet">${cubeChips}</div>
    <div class="dg-fac-list">${recipeRows}</div>`;

  /* 8) 난이도 */
  const diffRows = DM.DIFFICULTIES.map((id) => {
    const p = DM.DIFFICULTY_PROFILES[id];
    const unlocked = guild.difficulty.unlocked.includes(id);
    const sel = guild.difficultySelected === id;
    const cleared = guild.difficulty.cleared.includes(id);
    return `<article class="dg-fac ${unlocked ? '' : 'is-locked'}"><div class="dg-fac-head"><b>${esc(p.label)}${sel ? ' · 선택됨' : ''}</b><em>${cleared ? '클리어' : unlocked ? '열림' : '🔒 잠김'}</em></div><div class="dg-fac-main"><span>적 체력 ×${p.hpMultiplier} · 공격 ×${p.atkMultiplier} · 드롭 ×${p.dropRateMultiplier} · 전용 드랍 ${p.exclusiveDropCoefficient ? '×' + p.exclusiveDropCoefficient : '없음'}</span></div><button type="button" class="dg-btn ${sel ? 'ghost' : 'primary'}" data-dg-act="diff-set" data-diff="${id}" ${unlocked && !sel ? '' : 'disabled'}>${sel ? '사용 중' : unlocked ? '선택' : '최종 보스 클리어로 해금'}</button></article>`;
  }).join('');
  const diffHtml = `<p class="dg-fine">보통 클리어 → 악몽, 악몽 클리어 → 지옥 해금. 난이도는 던전 입장 시 적 스탯과 전용 드랍에 반영됩니다.</p><div class="dg-fac-list">${diffRows}</div>`;

  /* 9) 벨트·타운 포탈 */
  const pb = guild.portalBelt;
  const belt = Array.isArray(pb.belt) ? pb.belt : [null, null, null, null];
  // ?v=89 후속 (DOT HOLD #7995000844) — 모바일 HUD .dg-belt(PC Z/X/C/V 4칸)는 숨김 유지하되, 여기 [모험 → 벨트]에서
  //   보유 중인 portalBelt 슬롯을 터치 1회로 사용한다. HUD 와 같은 belt-use(GUILD_BELT_USE · slot) → 원장 1개만 차감
  //   (fsm consumePotion + nextSeq4 consumeId · 터치 touchend 는 preventDefault + 500ms 고스트 click 가드로 1회만 발사).
  const ar = dg.activeRun;
  const canBeltUse = st.phase === 'DUNGEON' && !!ar && ar.floor >= 1 && !ar.victory && !ar.defeated;
  const beltSlots = belt.map((b, i) => {
    if (!b) return `<span class="dg-orb-pill">${i + 1}: 비면</span>`;
    const pot = TB.POTIONS[b.potionId] || null;
    const potName = esc(pot ? pot.name : b.potionId);
    const eff = pot ? ((pot.hp ? 'HP+' + pot.hp : '') + (pot.hp && pot.mp ? ' · ' : '') + (pot.mp ? 'MP+' + pot.mp : '')) : '';
    return `<span class="dg-orb-pill on dg-belt-pill" data-belt-slot="${i}"><b>${i + 1}: ${potName} ×${b.count}</b>${eff ? `<em>${eff}</em>` : ''}<button type="button" class="dg-btn primary dg-belt-use" data-dg-act="belt-use" data-slot="${i}" data-belt-src="drawer" ${canBeltUse ? '' : 'disabled'} aria-label="${potName} 사용 (잔여 ${b.count})" title="${canBeltUse ? potName + ' 사용 — 터치 1회 1개 소모 · 잔여 ' + b.count + '개' : '던전·야외 필드에서만 사용할 수 있습니다'}">사용</button></span>`;
  }).join('');
  const stockBtns = Object.values(TB.POTIONS).map((p) => `<button type="button" class="dg-btn ghost" data-dg-act="belt-stock" data-potion="${p.potionId}" data-count="1" ${inVillage && st.silver >= 1 ? '' : 'disabled'} title="HP +${p.hp} / MP +${p.mp}">${esc(p.name)} 충전</button>`).join('');
  const portalRow = (pb.portal && pb.portal.status === 'returned') ? `<button type="button" class="dg-btn primary" data-dg-act="portal-reenter">🌀 타운 포탈로 복귀 — ${pb.portal.floor}층</button>` : (dg.activeRun && dg.activeRun.floor >= 1 ? `<button type="button" class="dg-btn primary" data-dg-act="tp-open">🌀 타운 포탈 열기 — 거점 귀환</button>` : '<em class="dg-fine">던전에서 타운 포탈을 열면 거점 마을로 돌아갔다가 같은 자리로 복귀합니다.</em>');
  const beltHtml = `<p class="dg-fine">벨트 4슬롯 — 던전 Z/X/C/V(PC) · 폰은 각 칸의 [사용] 버튼(터치 1회 = 1개 소모) — 가격: 하급 치유 8 · 치유 15 · 상급 치유 30 · 하급 마나 8 · 마나 15 · 활력 25 은화</p>
    <div class="dg-orb-wallet">${beltSlots}</div>
    <div class="dg-orb-btns">${stockBtns}</div>
    <p class="dg-fine">${portalRow}</p>`;

  /* Batch 5 — 뮤즈 N~S · 정본 5차 5블록 요약(어댑터 batch5_blocks) */
  const b5 = GuildModules.batch5Summary(guild);
  const b5Gate = GuildModules.batch5FieldGateStates(guild);
  const b5Fields = Rules.FIELDS.map((f) => { const gs = b5Gate[f.act]; const locked = !(gs && gs.unlocked); return `<button type="button" class="dg-btn ghost" data-dg-act="field-open" title="${esc(locked ? fieldGateLockText(gs) : f.name)}">${['🐺', '🌲', '🔥'][f.act]} ${esc(f.name)}${locked ? ' 🔒' : ''}</button>`; }).join('');
  const MASTERY_KO = { greatsword: '대검', staff: '지팡이', twin_daggers: '쌍단검', shield: '방패' };
  const b5Html = `<div class="dg-b5-summary">
    <p class="dg-fine">일일 현상금 3종 + 주간 1종 · 마스터리 ${b5.masteryTop ? esc(MASTERY_KO[b5.masteryTop.id] || '무기 숙련') + ' Lv.' + b5.masteryTop.level : '없음'} · 정복자 Lv.${b5.paragonLevel} · 펫 ${b5.pets} · 저주 계약 ${b5.pacts}/2 · 칭호·오라·문장 ${b5.titles} · 활성 성소 ${b5.shrinesActive} · NPC 대사 ${b5.npcDialogues}종</p>
    <p class="dg-fine">야외 사냥 필드(성문에서 무료 출정 · 3D 바이옴 렌더):</p>
    <div class="dg-orb-btns">${b5Fields}</div>
  </div>`;
  const skillStrip = `<div class="dg-adv-skills">${Rules.classSkillBars(cls).filter((sk) => sk.id !== 'attack').map((sk) => `<span class="dg-adv-skill" title="${esc(sk.desc || sk.name)}"><i>${skillIconImg(sk.id)}</i><b>${esc(sk.name)}</b><em>${esc(sk.keyLabel || '')}</em></span>`).join('')}</div>`;
  return `<section class="dg-sheet dg-adventure">
    <h3>모험 — 전직 · 투기장 · 파견 · 유물 · 부적 · 창고 · 큐브</h3>
    ${advSec('adv-skills', '직업 스킬', `${esc(clsDef ? clsDef.name : cls)} — 단축키와 아이콘`, skillStrip)}
    ${advSec('adv-advancement', '전직 · 각성', `Lv.${CA.ADVANCEMENT_LEVEL} 1차 전직 · Lv.${CA.AWAKENING_LEVEL} 최종 각성 — 4직업 2분기`, advHtml)}
    ${advSec('adv-pvp', '투기장 3:3', 'ELO 등급·연승·명예훈장 — 거점 마을 전용', pvpHtml)}
    ${advSec('adv-expedition', '대기 용병 파견', '턴 기반 정산 — 층 정화·보스 처치로 턴 경과', expHtml)}
    ${advSec('adv-appraise', '유물 감정', '미확인 유물 → 등급·축복 또는 양날 저주', relicHtml)}
    ${advSec('adv-charms', '심연 부적 격자', '6×4 · 소형 1칸 · 중형 2칸 · 대형 3칸 · 배치된 부적의 패시브가 실제 스탯에 반영', charmHtml)}
    ${advSec('adv-vault', '마을 창고 상자', '전설 장비 보관·인출', vaultHtml)}
    ${advSec('adv-cube', '호라드릭 큐브', '룬 · 보석 · 물약 조합', cubeHtml)}
    ${advSec('adv-difficulty', '난이도', '보통 → 악몽 → 지옥', diffHtml)}
    ${advSec('adv-belt', '벨트 · 타운 포탈', '물약 4슬롯 · 던전 귀환/복귀', beltHtml)}
    ${advSec('adv-b5', '야외 사냥터 · 현상금 · 숙련도 · 저주 계약 · 칭호', '일일/주간 · 성문 3바이옴', b5Html)}
    ${batch6Html(st, dg, guild)}
  </section>`;
}

/* ── 모달(포탈·연금술·스토리 비트·승패 배너) ─────────────────── */
function renderModal() {
  syncTopActive();
  if (!modal) { els.modal.hidden = true; els.modal.innerHTML = ''; syncBlockingPause(); return; }
  els.modal.hidden = false;
  syncBlockingPause();
  if (els.tut) els.tut.hidden = true; // 모달 위로 튜토리얼 배너가 겹치지 않게 숨김
  const st = s();
  let html = '';
  if (modal.type === 'portal') {
    const guild = GuildModules.guildOf(st);
    const EA = Rules.MUSE.EndgameAbyss;
    const unlocked = EA.isAbyssUnlocked(GuildModules.abyssUnlockStateOf(st));
    const highest = guild.abyss.highestCleared || 0;
    // ?v=89 (M10) — 포탈 층 버튼도 액트 지도와 같은 잠금 게이트(floorLockState)로 이전 막 완료 전 잠근다.
    const floorProg = GuildModules.batch5ActProgress(guild) || [];
    const floorLk2 = Act1FixV89.floorLockState(floorProg, 2);
    const floorLk3 = Act1FixV89.floorLockState(floorProg, 3);
    let riftHtml = '';
    if (unlocked) {
      const maxStage = Math.min(EA.ABYSS_MAX_STAGE, highest + 1);
      const btns = [];
      for (let i = 1; i <= maxStage; i += 1) {
        const sc = EA.stageScaling(i);
        const replay = i <= highest;
        btns.push(`<button type="button" class="dg-portal-btn dg-rift-btn ${i === maxStage ? 'boss' : ''}" data-dg-act="rift-enter" data-stage="${i}"><b>균열 ${i}단계${replay ? ' · 재도전' : ' · 신규'}</b><em>적 체력 ×${sc.hpMul} · 공격 ×${sc.atkMul} · 정예 어픽스 ${sc.affixCount}종</em></button>`);
      }
      riftHtml = `<h3 class="dg-sec-h">심연 균열 — 무한 심연 쐬기 <span>최고 정화 ${highest}/${EA.ABYSS_MAX_STAGE}단계 · 1층 정화 시 1회 보상</span></h3><div class="dg-rift-list">${btns.join('')}</div>`;
    } else {
      riftHtml = `<h3 class="dg-sec-h">심연 균열 — 무한 심연 쐬기</h3><p class="dg-fine">3층 보스 아즈고라스를 처치하면 심연 균열 1~${EA.ABYSS_MAX_STAGE}단계가 열립니다. (현재 최고 정화 ${highest}단계)</p>`;
    }
    html = `<div class="dg-mbox dg-portal-box">
      <div class="dg-mk">ABYSSAL RIFT · 심연의 규열 포탈</div><h2>어느 층으로 내려갈까</h2>
      <button type="button" class="dg-portal-btn" data-dg-act="warp" data-floor="1"><b>1층 · 고딕 지하묘지</b><em>스켈레톤 무리 · 첫 봉인 · 카엘라와의 조우</em></button>
      <button type="button" class="dg-portal-btn${floorLk2.locked ? ' is-locked' : ''}" data-dg-act="warp" data-floor="2"${floorLk2.locked ? ' disabled aria-disabled="true"' : ''} title="${esc(floorLk2.locked ? floorLk2.message : '2층 · 피의 회랑')}"><b>2층 · 피의 회랑${floorLk2.locked ? ' 🔒' : ''}</b><em>${floorLk2.locked ? esc(floorLk2.message) : '타락한 악마 · 챔피언 · 세라의 성소'}</em></button>
      <button type="button" class="dg-portal-btn boss${floorLk3.locked ? ' is-locked' : ''}" data-dg-act="warp" data-floor="3"${floorLk3.locked ? ' disabled aria-disabled="true"' : ''} title="${esc(floorLk3.locked ? floorLk3.message : '3층 · 불타는 심연 제단 — 보스 레이드')}"><b>3층 · 불타는 심연 제단 — 보스 레이드${floorLk3.locked ? ' 🔒' : ''}</b><em>${floorLk3.locked ? esc(floorLk3.message) : '심연의 군주 아즈고라스 · 전설 18% (첫 처치 1회 확정)'}</em></button>
      ${riftHtml}
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button></div>`;
  } else if (modal.type === 'field') {
    // Batch 5 — 잿빛 성문 & 웨이포인트: 야외 사냥 필드 3바이옴 선택 (해금 상태 = 관문 원천 b5.townField)
    const gateStates = GuildModules.batch5FieldGateStates(GuildModules.guildOf(st));
    const rows = Rules.FIELDS.map((f) => {
      const gs = gateStates[f.act];
      const locked = !(gs && gs.unlocked);
      const lockTxt = locked ? '🔒 ' + fieldGateLockText(gs) : '';
      return `<button type="button" class="dg-portal-btn${locked ? ' is-locked' : ''}" data-dg-act="field-go" data-act="${f.act}" ${locked ? 'disabled aria-disabled="true"' : ''} title="${esc(locked ? lockTxt : f.name + ' — ' + f.en)}"><b>${['🐺', '🌲', '🔥'][f.act]} ${esc(f.name)} — ${esc(f.en)}${locked ? ' 🔒' : ''}</b><em>${locked ? esc(lockTxt) : esc(f.sub) + ' · 적 ' + f.spawns.length + ' · 클리어 시 귀환 포탈'}</em></button>`;
    }).join('');
    html = `<div class="dg-mbox dg-portal-box">
      <div class="dg-mk">⛩ ASHEN GATE · 잿빛 성문 & 웨이포인트</div><h2>야외 사냥 필드로 출정</h2>
      <p class="dg-fine">성문은 무료다(은화 0). 필드를 정화하면 귀환 포탈이 열린다. 잠긴 필드는 이전 액트 보스 격파로 열린다.</p>
      ${rows}
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button></div>`;
  } else if (modal.type === 'alchemist') {
    const ref = Rules.POTION_CHARGES;
    const dgm = st.rpg.dungeon;
    const RECIPE_ICON = { hp_potion: '🧪', mp_potion: '💧', elixir_power: '🔥', elixir_guard: '🛡', elixir_vitality: '💗', sharpening_stone: '🪨', armor_patch: '🧵' };
    const matLine = Object.entries(dgm.materials || {}).filter(([, n]) => n > 0).map(([k, n]) => (Rules.MATERIAL_LABEL[k] || k) + ' ' + n).join(' · ') || '없음';
    const craftRows = Rules.ALCHEMY_RECIPES.map((r) => {
      const q = Rules.craftQuote(st, r.id);
      const costTxt = Object.entries(r.cost).map(([k, n]) => (Rules.MATERIAL_LABEL[k] || k) + ' ' + n).join(' · ');
      return `<button type="button" class="dg-portal-btn dg-craft-btn" data-dg-act="craft" data-recipe="${r.id}" ${q.ok ? '' : 'disabled'} title="${esc(q.reason || '')}"><b>${RECIPE_ICON[r.id] || '⚗'} ${esc(r.name)} — 제작</b><em>${esc(costTxt)}${q.ok ? '' : ' · ' + esc(q.reason || '부족')}</em></button>`;
    }).join('');
    html = `<div class="dg-mbox dg-alchemy-box">
      <div class="dg-mk">⚗ 연금술사 노점 · 🔨 대장간</div><h2>물약 · 영약 · 대장간 제작</h2>
      <p class="dg-fine">보유 은화 ${silverInt(st.silver)} · 강화석 ${dgm.stones} · 재료: ${esc(matLine)}</p>
      <button type="button" class="dg-portal-btn" data-dg-act="buy" data-kind="hp"><b>체력 물약 보충 — 15 은화</b><em>체력 물약 ×${ref} 충전</em></button>
      <button type="button" class="dg-portal-btn" data-dg-act="buy" data-kind="mp"><b>마나 물약 보충 — 15 은화</b><em>마나 물약 ×${ref} 충전</em></button>
      <button type="button" class="dg-portal-btn boss" data-dg-act="buy" data-kind="elixir" ${st.rpg.dungeon.elixir ? 'disabled' : ''}><b>전투 영약 — 40 은화${st.rpg.dungeon.elixir ? ' (보유 중)' : ''}</b><em>다음 원정 시작 시 공격력 +15%</em></button>
      <h3 class="dg-sec-h">연금술 · 대장간 제작 <span>재료를 모아 직접 제작 — 장비 강화는 [장비] 탭에서</span></h3>
      <div class="dg-craft-list">${craftRows}</div>
      <h3 class="dg-sec-h">벨트 물약 충전 <span>4슬롯 — 던전 Z/X/C/V · 하급 치유 8 · 치유 15 · 상급 치유 30 · 하급 마나 8 · 마나 15 · 활력 25 은화</span></h3>
      <div class="dg-orb-btns">${Object.values(Rules.MUSE.TownPortalBelt.POTIONS).map((p) => `<button type="button" class="dg-btn ghost" data-dg-act="belt-stock" data-potion="${p.potionId}" data-count="1" ${st.silver >= 1 ? '' : 'disabled'}>${esc(p.name)}${p.hp ? ' (HP+' + p.hp + ')' : ''}${p.mp ? ' (MP+' + p.mp + ')' : ''}</button>`).join('')}</div>
      <h3 class="dg-sec-h">유물 감정소 <span>미확인 유물 구매 −120 은화 · 감정은 [모험] 탭</span></h3>
      <button type="button" class="dg-portal-btn" data-dg-act="relic-buy" ${st.silver >= 120 ? '' : 'disabled'}><b>미확인 유물 구매 — 120 은화</b><em>감정하면 등급·축복(또는 저주)이 붙는다</em></button>
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button></div>`;
  } else if (modal.type === 'beat') {
    const b = modal.beat;
    const linesHtml = b.lines.map((l) => `<p class="dg-beat-line"><span class="dg-beat-who">${l.icon} <b>${esc(l.who)}</b></span>${esc(l.text)}</p>`).join('');
    let actions = '';
    if (modal.reply) {
      actions = `<p class="dg-beat-reply">${esc(Act1FixV89.quoteReply(modal.reply))}</p><button type="button" class="dg-btn primary" data-dg-act="beat-next">계속</button>`;
    } else if (b.choices && b.choices.length) {
      actions = `<div class="dg-beat-choices">${b.choices.map((c, i) => `<button type="button" class="dg-choice" data-dg-act="beat-choice" data-idx="${i}">${esc(c.label)}</button>`).join('')}</div>`;
    } else {
      actions = `<button type="button" class="dg-btn primary" data-dg-act="beat-next">계속</button>`;
    }
    html = `<div class="dg-mbox dg-beat-box">
      <div class="dg-mk">${esc(b.kicker)}</div><h2>${esc(b.title)}</h2>
      <div class="dg-beat-lines">${linesHtml}</div>
      ${actions}
    </div>`;
  } else if (modal.type === 'victory') {
    const r = modal.run;
    const elapsed = Number(r.elapsedSec) || 0;
    const mm = Math.floor(elapsed / 60), ss = Math.floor(elapsed % 60);
    const timeTxt = elapsed > 0 ? `${mm}:${String(ss).padStart(2, '0')} (${Math.round(elapsed)}초)` : '—';
    const drops = Array.isArray(r.victoryDrops) ? r.victoryDrops : [];
    const gradeKo = { legendary: '전설', rare: '희귀', common: '일반' };
    const LL = Rules.MUSE.Legendary;
    const dropList = drops.length ? drops.map((d) => {
      const gem = d.gemId ? LL.getGem(d.gemId) : null;
      const isCoin = !d.legend && !d.itemId && !gem && d.silver > 0;
      const isStone = !d.legend && !d.itemId && !gem && !isCoin && d.stones > 0;
      const dGear = d.legend ? { slot: 'weapon', name: d.legend.name, grade: 'legendary' } : (d.itemId ? Rules.getDungeonGear(d.itemId) : null);
      const nm = d.legend ? d.legend.name : gem ? gem.name + ' 보석' : d.itemId ? ((dGear || {}).name || d.itemId) : isCoin ? '은화 +' + d.silver : isStone ? '강화석 +' + d.stones : '전리품';
      const gr = d.legend ? '전설' : gem ? '보석' : (isCoin ? '재화' : isStone ? '재료' : (gradeKo[d.grade] || '전리품'));
      const cls = d.legend ? 'legendary' : gem ? 'rare' : (isCoin || isStone ? 'gold' : (d.grade || 'gold'));
      const dIco = dGear ? gearIconOf(dGear) : (isStone ? './assets/icons/shield.png' : './assets/icons/ring.png');
      const extra = (!isCoin && !isStone) ? `${d.silver ? ' · +' + d.silver + ' 은화' : ''}${d.stones ? ' · +' + d.stones + ' 강화석' : ''}` : '';
      const inner = `<img class="dg-vdrop-ico" src="${dIco}" alt=""><b>${esc(nm)}</b><em>${esc(gr + extra)}</em>`;
      // 방금 얻은 장비·전설은 누르면 가방 [장비] 탭에서 바로 비교·장착할 수 있게 연결한다.
      if (d.uid) return `<li><button type="button" class="dg-vdrop dg-vdrop-btn grade-${esc(cls)}" data-dg-act="victory-open-bag" data-uid="${esc(d.uid)}" title="가방에서 비교·장착하기">${inner}<span class="dg-vdrop-go">비교 ▸</span></button></li>`;
      return `<li class="dg-vdrop grade-${esc(cls)}">${inner}</li>`;
    }).join('') : '<li class="dg-vdrop dim">바닥 전리품 없음 — 레이드 보상만 정산</li>';
    const gNow = GuildModules.guildOf(st);
    const diffLabel = ({ normal: '보통', nightmare: '악몽', hell: '지옥' })[gNow.difficultySelected] || '보통';
    const xpTotal = Math.round((rpgOf(st).chars && rpgOf(st).chars.asel ? rpgOf(st).chars.asel.xp : 0) || 0);
    html = `<div class="dg-mbox dg-end-box victory dg-boss-slain">
      <div class="dg-vs-emblem" aria-hidden="true">☠</div>
      <div class="dg-mk">BOSS SLAIN · ${esc(diffLabel)} 난이도 · 심연 정화</div>
      <h2>BOSS SLAIN — 아즈고라스를 쓰러뜨렸다</h2>
      <p class="dg-end-sub">모든 검은 소금의 변이가 멈추고, 잿빛 길드가 다시 섰다.</p>
      <div class="dg-end-stats">
        <span><em>처치 경과 시간</em><b>${timeTxt}</b></span>
        <span><em>처치 수</em><b>${r.killed}</b></span>
        <span><em>획득 은화</em><b>+${r.loot.silver + Rules.RAID_REWARD.silver}</b></span>
        <span><em>획득 경험치(누적)</em><b>${xpTotal} XP</b></span>
        <span><em>강화석</em><b>+${r.loot.stones}</b></span>
        <span><em>전설</em><b>${r.loot.legendary}</b></span>
        <span><em>레이드 보상</em><b>+${Rules.RAID_REWARD.silver} 은화 · 신뢰 +${Rules.RAID_REWARD.trust} · 위압 +${Rules.RAID_REWARD.awe}</b></span>
      </div>
      <h3 class="dg-vs-h">획득 전리품 <span class="dg-vs-hint">— 장비를 누르면 가방에서 바로 비교·장착</span></h3>
      <ul class="dg-vdrops">${dropList}</ul>
      <p class="dg-vs-next">다음 행선지 — 🗺️ 액트 지도에서 다음 층·액트(지옥 성채·무한 균열) 또는 난이도(보통→악몽→지옥) 해금을 확인하세요.</p>
      <div class="dg-end-acts">
        <button type="button" class="dg-btn primary" data-dg-act="continue-run">⚔ 다음으로 — 다음 회차</button>
        <button type="button" class="dg-btn" data-dg-act="to-village">🏘 마을로</button>
        <button type="button" class="dg-btn ghost" data-dg-act="actmap-open">🗺️ 액트 지도</button>
      </div></div>`;
  } else if (modal.type === 'defeat') {
    const r = modal.run;
    html = `<div class="dg-mbox dg-end-box defeat">
      <div class="dg-mk">DEFEAT · 잿빛에 스러지다</div><h2>심연에 쓰러졌다</h2>
      <p class="dg-end-sub">은화 일부를 잃고 쓰러졌다. 시체는 필드에 남았고, 마을에서 부활하면 가이드라인이 시체 위치로 안내합니다 — 시체를 되찾으면 잃은 은화의 75%를 회수합니다.</p>
      <div class="dg-end-acts">
        <button type="button" class="dg-btn primary dg-revive-big" data-dg-act="to-village">⚰ 마을에서 부활 (원터치)</button>
        <button type="button" class="dg-btn ghost" data-dg-act="actmap-open">🗺️ 액트 지도</button>
      </div></div>`;
  } else if (modal.type === 'actmap') {
    // ── 디아블로2식 액트 지도(웨이포인트) — 16:9 고딕 양피지 대륙 지도 배경 + 랜드마크 4개 웨이포인트 핀 ──
    const run = (st.rpg && st.rpg.dungeon && st.rpg.dungeon.activeRun) || {};
    const curFloor = Number(run.floor) || 0;
    const guild = GuildModules.guildOf(st) || {};
    const EA = Rules.MUSE.EndgameAbyss;
    // Batch 5 — Dot #147 보완: 액트 지도의 진행도 원천은 관문(b5.townField) 하나다 — fsm 진입 판정·성문 UI와 같은 값.
    const gateActs = GuildModules.batch5ActProgress(guild) || [];
    // ?v=89 (M10) — 핀·카드 잠금은 이 한 함수(actLockState) 하나로 판정한다 — 이전 막 완료 전 다음 막 직행 차단.
    const actLockOf = (a) => Act1FixV89.actLockState(gateActs, a.id, { currentFloor: curFloor });
    const gateFieldStates = GuildModules.batch5FieldGateStates(guild);
    const gateFieldByAct = new Map(gateFieldStates.map((gs) => [gs.gateAct, gs]));
    const highest = guild.abyss ? (Number(guild.abyss.highestCleared) || 0) : 0;
    const maxStage = Math.min(EA.ABYSS_MAX_STAGE, highest + 1);
    const heroCls = Rules.heroClassOf(st);
    const clsName = (Rules.HERO_CLASSES[heroCls] || {}).name || '전사';
    const pins = ACT_MAP_ACTS.map((a) => {
      const cur = a.rift ? (run.riftStage ? true : false) : (curFloor === a.floor);
      const lock = actLockOf(a);
      const locked = lock.locked;
      const label = a.rift ? `${a.roman} · ${a.title}${locked ? ' 🔒 ' + lock.message : ' · 균열 ' + riftPick + '단계'}` : `${a.roman} · ${a.title}${locked ? ' 🔒 ' + lock.message : ''}`;
      return `<button type="button" class="dg-am-pin tone-${a.tone} ${cur ? 'is-cur' : ''} ${locked ? 'is-locked' : ''}" data-dg-act="actmap-go" data-act="${a.id}" style="left:${a.x}%;top:${a.y}%" aria-label="${esc(label)}${locked ? '' : ' — 즉시 출정'}" title="${esc(label)}">
        <span class="dg-am-pin-glow" aria-hidden="true"></span>
        <span class="dg-am-pin-core" aria-hidden="true"></span>
        <span class="dg-am-pin-num">${a.roman.replace('ACT ', '')}</span>
        <em class="dg-am-pin-tag"><b>${a.roman}</b>${esc(a.title)}${locked ? ' · 🔒' : ''}</em>
      </button>`;
    }).join('');
    const cards = ACT_MAP_ACTS.map((a) => {
      const lock = actLockOf(a);
      const locked = lock.locked;
      const cur = a.rift ? !!run.riftStage : curFloor === a.floor;
      // 야외 사냥터 해금 표시 — 성문 모달과 같은 관문 원천(batch5FieldGateStates)을 그대로 쓴다.
      const actNum = Number(String(a.id).replace('act', '')) || 0;
      const fgs = gateFieldByAct.get(actNum);
      const fcfg = fgs ? Rules.FIELDS[fgs.act] : null;
      const fieldNote = fcfg ? `<span class="dg-am-field${fgs.unlocked ? '' : ' is-locked'}">야외 사냥터 · ${['🐺', '🌲', '🔥'][fcfg.act]} ${esc(fcfg.name)} — ${fgs.unlocked ? '해금 ✓' : '🔒 ' + esc(fieldGateLockText(fgs))}</span>` : '';
      let action = '';
      if (a.rift) {
        action = locked
          ? `<span class="dg-am-lock">🔒 ${esc(lock.message)} · 최고 정화 ${highest}/${EA.ABYSS_MAX_STAGE}</span>`
          : `<div class="dg-am-rift"><button type="button" class="dg-am-step" data-dg-act="actmap-rift-dec" aria-label="단계 내리기">−</button><b>균열 ${riftPick}단계</b><button type="button" class="dg-am-step" data-dg-act="actmap-rift-inc" aria-label="단계 올리기">＋</button><button type="button" class="dg-btn primary" data-dg-act="actmap-go" data-act="act4">🌀 즉시 출정</button></div>`;
      } else if (locked) {
        action = `<span class="dg-am-lock">🔒 ${esc(lock.message)}</span>`;
      } else {
        action = `<button type="button" class="dg-btn ${cur ? 'ghost' : 'primary'}" data-dg-act="actmap-go" data-act="${a.id}">${cur ? '🔄 다시 도전' : '⚔ 즉시 출정'}</button>`;
      }
      return `<div class="dg-am-card tone-${a.tone} ${cur ? 'is-cur' : ''} ${locked ? 'is-locked' : ''}">
        <div class="dg-am-card-head"><span class="dg-am-roman">${a.roman}</span><b>${esc(a.title)}</b>${cur ? '<em class="dg-am-here">현재 위치</em>' : ''}</div>
        <span class="dg-am-sub">${esc(a.sub)}</span>
        <p class="dg-am-desc">${esc(a.desc)}</p>
        <div class="dg-am-meta"><span class="dg-am-lv">${a.lv}</span><span class="dg-am-boss">☠ ${esc(a.boss)}</span></div>
        ${fieldNote}
        ${action}
      </div>`;
    }).join('');
    html = `<div class="dg-mbox dg-actmap-box">
      <div class="dg-am-head">
        <div><div class="dg-mk">WAYPOINT · ACT MAP</div><h2>액트 지도 <span>디아블로2식 웨이포인트 — 랜드마크 핀을 누르면 즉시 출정</span></h2></div>
        <button type="button" class="dg-dr-close" data-dg-act="modal-close" aria-label="닫기">✕</button>
      </div>
      <div class="dg-am-map" style="background-image:url('./assets/act-map.png')" role="group" aria-label="액트 지도 — 웨이포인트 4곳">
        <div class="dg-am-vignette" aria-hidden="true"></div>
        ${pins}
        ${curFloor === 0 && !run.riftStage ? '<div class="dg-am-here-pin" style="left:31%;top:50%"><span>🏰</span>아르덴 성 거점</div>' : ''}
        <div class="dg-am-legend"><span><i class="tone-gold"></i>Act I</span><span><i class="tone-amber"></i>Act II</span><span><i class="tone-blue"></i>Act III</span><span><i class="tone-hell"></i>Act IV</span></div>
      </div>
      <div class="dg-am-acts">${cards}</div>
      <div class="dg-am-foot">
        <span class="dg-fine">현재: ${curFloor === 0 ? '🏰 아르덴 성 거점' : (ACT_ROMAN[curFloor] + ' · ' + Rules.floorConfig(curFloor).name)} · ${esc(clsName)} · 은화 ${silverInt(st.silver)}</span>
        <span class="dg-am-foot-btns">
          ${curFloor !== 0 ? '<button type="button" class="dg-btn primary" data-dg-act="tp-open">🌀 타운 포탈 — 거점 귀환</button>' : ''}
          ${curFloor !== 0 ? '<button type="button" class="dg-btn ghost" data-dg-act="actmap-go" data-act="village">🏰 거점으로 귀환</button>' : ''}
          <button type="button" class="dg-btn ghost" data-dg-act="modal-close">닫기</button>
        </span>
      </div>
      <div class="dg-am-foot dg-am-diff">
        <span class="dg-fine">난이도 — 보통 → 악몽 → 지옥 (최종 보스 클리어로 해금)</span>
        <span class="dg-am-foot-btns">${Rules.MUSE.DifficultyModes.DIFFICULTIES.map((id) => { const p = Rules.MUSE.DifficultyModes.DIFFICULTY_PROFILES[id]; const unlocked = ((guild.difficulty && Array.isArray(guild.difficulty.unlocked)) ? guild.difficulty.unlocked : ['normal']).includes(id); const sel = guild.difficultySelected === id; return `<button type="button" class="dg-btn ${sel ? 'ghost' : ''}" data-dg-act="diff-set" data-diff="${id}" ${unlocked && !sel && curFloor === 0 ? '' : 'disabled'} title="${unlocked ? '적 체력 ×' + p.hpMultiplier + ' · 공격 ×' + p.atkMultiplier : '잠김 — 이전 난이도 최종 보스 클리어로 해금'}">${esc(p.label)}${sel ? ' · 사용 중' : unlocked ? '' : ' 🔒'}</button>`; }).join('')}</span>
      </div>
    </div>`;
  } else if (modal.type === 'tavern') {
    // Batch 6 #114 — 선술집: 주사위 대결 + 미확인 장비 뽑기 + 용병 편성 진입
    const guild = GuildModules.guildOf(st);
    const B6 = GuildModules.Batch6;
    const tv = guild.b6.tavern;
    html = `<div class="dg-mbox dg-tavern-box">
      <div class="dg-mk">TAVERN GAMBLE · 붉은 등불 선술집</div><h2>선술집 주사위 · 미확인 장비</h2>
      <p class="dg-fine">은화 ${silverInt(st.silver)} · 연승 ${tv.winStreak || 0} (배수 ×${B6.TavernMod.streakMultiplier(tv.winStreak || 0)}) · 뽑기 천장 ${tv.pity || 0}/${B6.TavernMod.PITY_LIMIT} · 하루 주사위 10판·뽑기 10회 (게임 턴 ${st.turn})</p>
      <h3 class="dg-sec-h">주사위 대결 <span>나·여관 각 2d6 — 높은 쪽 승리, 동점은 반환</span></h3>
      <div class="dg-orb-btns">
        <button type="button" class="dg-btn primary" data-dg-act="b6-tavern-dice" data-bet="10">🎲 10 은화</button>
        <button type="button" class="dg-btn primary" data-dg-act="b6-tavern-dice" data-bet="50">🎲 50 은화</button>
        <button type="button" class="dg-btn primary" data-dg-act="b6-tavern-dice" data-bet="100">🎲 100 은화</button>
      </div>
      <h3 class="dg-sec-h">미확인 장비 뽑기 <span>80 은화 · 일반/정교/희귀/유물 · 30회째 유물 확정</span></h3>
      <div class="dg-orb-btns">
        <button type="button" class="dg-btn ${st.silver >= 80 ? 'primary' : ''}" data-dg-act="b6-tavern-gacha" ${st.silver >= 80 ? '' : 'disabled'}>🎁 뽑기 — 80 은화</button>
        <button type="button" class="dg-btn ghost" data-dg-act="drawer-tab" data-tab="allies">🛡 용병 편성</button>
      </div>
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button>
    </div>`;
  } else if (modal.type === 'choko') {
    // Batch 6 — ✨ 초코 여신: 온보딩 퀘스트 안내 + 일일 축복(공/경험치) + 릴레이 퀘스트
    const g = GuildModules.guildOf(st);
    const B6 = GuildModules.Batch6;
    const t = g.b6.tutorial;
    const dk = 'turn' + st.turn;
    const step = B6.b6TutorialStep(g);
    const dialog = step === 1 ? '어서 오세요, 수습 모험가님 ✨ 장비 가방에 초보 장비를 넣어 두었어요. [장비]에서 바로 착용해 보세요!'
      : step === 2 ? '착용 완료! 이제 서쪽 성문으로 나가 ‘피의 황야’ 첫 사냥을 시작해 봐요. 퀘스트 칩을 누르면 제가 길을 안내해 드릴게요!'
      : step === 3 ? '첫 적을 처치하고 전리품을 획득해 보세요 — 제 축복이 함께합니다 ✨'
      : (t.blessDay === dk ? '오늘의 축복은 이미 드렸어요. 일일 릴레이 퀘스트로 적 3마리를 처치해 오세요 ✨' : '수고 많으셨어요 ✨ 오늘의 축복(공격력 +10% 또는 경험치 +15%)과 릴레이 퀘스트를 드릴게요!');
    const blessed = t.blessDay === dk;
    const bt = t.blessBuff === 'atk10' ? '공격력 +10%' : t.blessBuff === 'xp15' ? '경험치 +15%' : '';
    const relayK = t.relayDay === dk ? t.relayKills : 0;
    const relayDone = t.relayDay === dk && t.relayClaimed;
    html = `<div class="dg-mbox dg-choko-box">
      <div class="dg-mk">CHOKO GODDESS · ✨ 초코 여신</div><h2>✨ 초코 여신</h2>
      <div class="dg-choko-port"><img src="./assets/sprite-choko-goddess.png" alt="초코 여신"><div class="dg-choko-line">${esc(dialog)}</div></div>
      <h3 class="dg-sec-h">여신의 축복 <span>일일 1회 멱등 — ${blessed ? '오늘 완료: ' + bt : '오늘 아직 받지 않음'}</span></h3>
      <div class="dg-orb-btns"><button type="button" class="dg-btn ${blessed ? '' : 'primary'}" data-dg-act="b6-goddess-bless" ${blessed ? 'disabled' : ''}>✨ 축복 받기 (1일 1회)</button></div>
      <h3 class="dg-sec-h">일일 릴레이 퀘스트 <span>적 3마리 처치 → 은화 +30</span></h3>
      <div class="dg-orb-btns"><span class="dg-orb-pill ${relayK >= 3 ? 'on' : ''}">${relayK}/3 처치${relayDone ? ' · 완료' : ''}</span>${relayK >= 3 && !relayDone ? '<button type="button" class="dg-btn primary" data-dg-act="b6-goddess-relay-claim">보상 받기 — 은화 +30</button>' : ''}</div>
      ${step === 1 ? '<div class="dg-orb-btns"><button type="button" class="dg-btn primary" data-dg-act="tutorial-focus" data-close="1">📜 온보딩 시작 — [장비] 열기</button></div>' : ''}
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button>
    </div>`;
  }
  els.modal.innerHTML = html;
}
function closeModal(silent) {
  modal = null;
  if (els.modal) { els.modal.hidden = true; els.modal.innerHTML = ''; }
  syncBlockingPause();
  syncTopActive();
  if (!silent) { setTimeout(() => { if (!modal && !cutscene) { syncAfterModal(); if (typeof updateTutorialUi === 'function') updateTutorialUi(); } }, 30); }
}
function syncAfterModal() {
  const st = s();
  if (st.phase === 'DUNGEON') syncDungeon(st);
}

function showBeat(beat) {
  modal = { type: 'beat', beat, reply: '' };
  renderModal();
  if (beat.id === 'act1_arrival' || beat.id === 'floor3_enter' || beat.id === 'azgorath_encounter') requestAdvice();
}

/* ── 스토리 컷신 MP4 ─────────────────────────────────────── */
function maybeCutsceneFor(beat, then) {
  let act = null;
  if (beat.id === 'act1_arrival') act = 1;
  else if (beat.id === 'floor1_enter' || beat.id === 'floor2_enter') act = 2;
  else if (beat.id === 'floor3_enter' || beat.id === 'azgorath_encounter') act = 3;
  if (act && !cutsceneSeen.has(act) && !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    playCutscene(act, { then: then || null });
  } else { then?.(); }
}
export function playCutscene(act, { then = null, force = false } = {}) {
  const n = Math.max(1, Math.min(3, Number(act) || 1));
  if (root && root.hidden) root.hidden = false;
  cutsceneSeen.add(n);
  cutscene = { act: n, then };
  els.cutscene.hidden = false;
  els.cutscene.dataset.act = String(n);
  els.video.muted = true;
  els.cutSound.textContent = '🔊 소리 켜기';
  els.video.src = `./assets/videos/guild-cutscene-act${n}.mp4`;
  try { els.video.currentTime = 0; els.video.play?.().catch(() => {}); } catch { /* */ }
  // 자동 진행 실패(코덱·자동재생 차단) 대비 — 12초 뒤 자동 종료
  clearTimeout(playCutscene._t);
  playCutscene._t = setTimeout(() => { if (cutscene && cutscene.act === n) endCutscene(true); }, 18000);
  syncBlockingPause();
}
function endCutscene(skipped) {
  clearTimeout(playCutscene._t);
  clearTimeout(playCutscene._hold);
  if (!cutscene) return;
  const { then } = cutscene;
  cutscene = null;
  try { els.video.pause?.(); } catch { /* */ }
  els.video.removeAttribute('src');
  els.cutscene.hidden = true;
  syncBlockingPause();
  if (skipped) els.cutscene.dataset.skipped = '1';
  if (then) then();
  else syncAfterModal();
}

/* ── 동료 대사(Gemini BYOK · 폴백) ─────────────────────────── */
function showBanter(text, source) {
  els.banter.innerHTML = `<span class="dg-banter-tag">${source === 'gemini' ? '✦ ' : ''}동료의 속삭임</span><p>${esc(text)}</p>`;
  els.banter.classList.add('on');
  clearTimeout(showBanter._t);
  showBanter._t = setTimeout(() => els.banter.classList.remove('on'), 5200);
}
async function banter(event, data = {}) {
  if (banterBusy) return;
  banterBusy = true;
  try {
    const res = await Banter.requestBanter(event, { ...data, seed: String((s() && s().turn) || 0) });
    if (isOpen() || cutscene) showBanter(res.text, res.source);
  } finally { banterBusy = false; }
}
function requestAdvice() {
  const st = s();
  const dg = st.rpg.dungeon;
  const joined = Rules.COMPANION_ORDER.find((id) => dg.comp.joined[id]);
  const comp = joined ? Rules.STORY_COMPANIONS[joined] : null;
  banter('advice', comp ? { who: comp.name, persona: comp.persona } : { who: '리아', persona: '리아 — 소문상, 영리하고 빠른 말투.' });
}

function flashSlot(skillId) {
  const el = els.slots.querySelector(`[data-skill="${skillId}"]`);
  if (!el) return;
  el.classList.remove('denied'); void el.offsetWidth; el.classList.add('denied');
}
function pulseHurt() {
  if (!els.hurt) return;
  els.hurt.classList.remove('pulse'); void els.hurt.offsetWidth; els.hurt.classList.add('pulse');
}

/* ── effects 처리(ui.handleEffects에서 호출) ───────────────── */
export function dungeonHandleEffect(e) {
  if (!e) return;
  switch (e.type) {
    case 'DUNGEON_REST': engine?.restAll(); break;
    case 'DUNGEON_BUY_RESULT': if (e.kind === 'hp' || e.kind === 'mp') engine?.refillPotions(e.kind); else if (e.kind === 'elixir') showBanter('연금술사: 전투 영약이 준비됐습니다. 다음 원정에서 공격력이 오릅니다.', 'local'); break;
    case 'DUNGEON_COMPANION_JOIN': {
      const def = Rules.STORY_COMPANIONS[e.id];
      if (def) banter('companion_join', { who: def.name, persona: def.persona, detail: def.title, fallbackLine: def.name + ': ' + def.lines[0] });
      break;
    }
    case 'DUNGEON_PICKUP_RESULT': if (e.grade === 'legendary') banter('legendary_drop', { who: '리아', persona: '리아 — 소문상, 영리하고 빠른 말투.' }); break;
    case 'DUNGEON_VICTORY_RESULT': banter('boss_enter', { who: '승리', persona: '기쁨과 안도를 담은 동료의 말투.' }); break;
    case 'DUNGEON_DESCEND_RESULT': if (e.floor === 1 || e.floor === 3) banter('floor_enter', { detail: e.name }); break;
    case 'DUNGEON_WORLD_EVENT': {
      const label = { secret_room: '비밀 보물방을 발견했다!', treasure_goblin: '보물 고블린을 처치했다!', treasure_goblin_escaped: '보물 고블린이 도망쳤다…', cursed_chest: e.cursed ? '저주받은 궤적 — 저주가 내렸다.' : '저주받은 궤적 — 횡재를 얻었다!' }[e.kind];
      if (label) env?.toast?.(label);
      if (e.kind === 'secret_room' || e.kind === 'treasure_goblin' || e.kind === 'cursed_chest') banter('dungeon_event', { detail: label });
      break;
    }
    case 'STORY_REPLY': if (e.reply) showBanter(e.reply, 'local'); break;
    /* ── Batch 3 (블록 11~15) ── */
    case 'GUILD_COMBO_RESULT': engine?.applyComboBonus?.(e); break;
    case 'GUILD_TRIAL_RESULT': env?.toast?.('시즌 시련 돌파 — ' + (e.name || '') + (e.granted && e.granted.length ? ' · ' + e.granted.join(', ') : '')); break;
    /* ── Batch 4 ── */
    case 'GUILD_BELT_EFFECT': engine?.applyBeltEffect?.(e.hp || 0, e.mp || 0, e.name || '물약'); break;
    case 'GUILD_PVP_RESULT': if (e && e.newMedals && e.newMedals.length) env?.toast?.('투기장 훈장 획득 — ' + e.newMedals.join(', ')); break;
    default: break;
  }
}

/** 연대기·컷신 등 — ui.js help 시트에서도 호출 가능하도록 내보낸다. */
export function getLastHud() { return lastHud; }
export function forceCloseCutscene() { endCutscene(true); }
