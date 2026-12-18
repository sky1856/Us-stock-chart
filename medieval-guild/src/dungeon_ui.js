// dungeon_ui.js — 《다크 솔트》 다크 RPG HUD·드로어·스토리·거점 UI.
// 계산은 하지 않는다 — 상태(state)는 store, 전투 런타임은 dungeon3d 엔진, 여기는 그리기·입력 배선만.
import * as Rules from './dungeon/rules.js';
import * as Story from './dungeon/story.js';
import * as Banter from './dungeon/banter.js';
import { createDungeon } from './dungeon3d.js';
import { rpgOf, xpProgress } from './rpg/progression.js';
import * as GuildModules from './dungeon/guild_modules.js';
import { silverInt } from './format.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const GRADE_LABEL = Rules.GRADE_LABEL;
const ORB_RARITY_LABEL = Object.freeze({ normal: '일반', magic: '마법', rare: '희귀' });
const ORB_MOD_LABEL = Object.freeze({ atk: '공격력', atkPct: '공격력%', hp: '생명력', def: '방어력', critChance: '치명타%', speedPct: '이동속도%', mp: '마나', resFire: '화염저항', resCold: '냉기저항', lifeLeechPct: '생명력 흡수%' });
const FACILITY_BUFF_LABEL = Object.freeze({ craftDiscountPct: '제작·강화 할인', potionPotencyPct: '물약 효능', mercenarySlots: '용병 고용 슬롯', storageSlots: '창고', dropBonusPct: '드롭 확률' });
const SLOT_LABEL = Rules.SLOT_LABEL;

const SLOT_ICON = { weapon: '⚔', helmet: '⛑', armor: '🛡', gloves: '🥊', ring: '💍', boots: '🥾' };
const SLOT_ORDER = Rules.DUNGEON_SLOTS;
const SKILL_ICON = { attack: '⚔', whirlwind: '🌀', smash: '🔥', charge: '🛡', roar: '🩸', potion_hp: '🧪', potion_mp: '🔮', meteor: '☄', chain: '⚡', flamewave: '🌊', manashield: '🔵', shadowflurry: '🌀', bladefan: '🗡', shadowdash: '💨', mark: '🎯' };

let env = null; // { ctx, store, dispatch, play, toast, onOpenTrade, onOpenSettings }
let engine = null;
let root = null, canvas = null, fxEl = null;
const els = {};
let lastHud = null;
let hudState = null;
let partySig = '';
let drawer = null; // null | { tab: 'equip'|'allies'|'story', selUid: null }
let modal = null;   // null | { type: 'portal'|'alchemist'|'beat'|'victory'|'defeat'|'cutscene', ... }
let beatQueueShown = null;
let cutscene = null; // { act, videoEl }
let villageLabels = new Map();
let vlabelThrottle = 0;
let banterBusy = false;
let cutsceneSeen = new Set();
let currentRunId = null;
let victoryTimer = null;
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

const s = () => env.store.state;

export function initDungeon(opts) {
  env = opts;
  root = document.getElementById('dungeon');
  if (!root) return null;
  buildShell();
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
    // Batch 3 — AI 모험가 대사: 로컬 말풍선 즉시 표시 후 Gemini BYOK 응답이 오면 말풍선 교체(키 없으면 로컬 유지·외부 호출 0)
    onAiBanter: (event, data) => {
      Banter.requestBanter(event, { ...data, seed: String((s() && s().turn) || 0) })
        .then((res) => { if (res && res.text && data && data.userId && engine) engine.aiUserSay(data.userId, res.text); })
        .catch(() => {});
    },
  });
  if (!engine) return null;
  window.addEventListener('resize', () => { if (isOpen()) { engine.resize(); updateRotateGuide(); } });
  window.addEventListener('orientationchange', () => setTimeout(updateRotateGuide, 140));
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
    <div class="dg-fx" id="dgFx" aria-hidden="true"></div>
    <header class="dg-topbar">
      <div class="dg-zone">
        <span class="dg-brand">다크 솔트</span>
        <span class="dg-act" id="dgAct">제1막</span>
        <b class="dg-floor" id="dgFloorName">아르덴 성 거점</b>
      </div>
      <div class="dg-topbtns">
        <button type="button" class="dg-tb" data-dg="inventory" title="장비 · 인벤토리 (B)">장비 <kbd>B</kbd></button>
        <button type="button" class="dg-tb" data-dg="allies" title="동료 · 용병 편성">동료</button>
        <button type="button" class="dg-tb" data-dg="guild" title="길드 — 업적 · 도감 · 거점">길드</button>
        <button type="button" class="dg-tb" data-dg="craft" title="제작 — 오브 · 스킬 젬 · 패시브">제작</button>
        <button type="button" class="dg-tb" data-dg="story" title="연대기 · 스토리">연대기</button>
        <button type="button" class="dg-tb dg-tb-map" data-dg="actmap" title="액트 지도 — 디아블로2식 웨이포인트 (사냥터·던전)">🗺️ 액트 지도</button>
        <button type="button" class="dg-tb dg-tb-icon" data-dg="settings" aria-label="설정">☰</button>
      </div>
    </header>
    <div class="dg-bossbar" id="dgBossBar" hidden>
      <div class="dg-boss-emblem" aria-hidden="true">☠</div>
      <div class="dg-boss-name"><b>AZGORATH, LORD OF THE BURNING ABYSS</b><i>불타는 심연의 군주 · 아즈고라스</i><em id="dgBossEnrage" hidden>광폭화</em></div>
      <div class="dg-boss-track"><u id="dgBossFill"></u><span id="dgBossPct">100% HP</span></div>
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
    <div class="dg-orb dg-orb-hp" id="dgHpOrb"><div class="dg-orb-fill" id="dgHpFill"></div><div class="dg-orb-gloss" aria-hidden="true"></div><div class="dg-orb-num" id="dgHpNum">0 / 0</div><span class="dg-orb-lbl">생명력</span></div>
    <div class="dg-orb dg-orb-mp" id="dgMpOrb"><div class="dg-orb-fill" id="dgMpFill"></div><div class="dg-orb-gloss" aria-hidden="true"></div><div class="dg-orb-num" id="dgMpNum">0 / 0</div><span class="dg-orb-lbl">마나</span></div>
    <div class="dg-skillbar">
      <div class="dg-xp"><u id="dgXpFill"></u><span id="dgXpText"></span></div>
      <div class="dg-slots" id="dgSlots"></div>
    </div>
    <div class="dg-joy" id="dgJoy" aria-label="가상 조이스틱"><div class="dg-joy-ring"></div><div class="dg-joy-knob" id="dgJoyKnob"></div></div>
    <button type="button" class="dg-attack" id="dgAttack" aria-label="기본 공격">⚔<span>공격</span></button>
    <button type="button" class="dg-dodge" id="dgDodge" aria-label="구르기 회피 (Space)">💨<span>회피</span></button>
    <div class="dg-vlabels" id="dgVLabels"></div>
    <div class="dg-interact" id="dgInteract" hidden></div>
    <div class="dg-banter" id="dgBanter" role="status" aria-live="polite"></div>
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
        <b>가로로 돌려 주세요</b>
        <p>《다크 솔트》는 가로 화면에 맞춰져 있어요. 기기를 가로로 돌리면 전투가 훨씬 편해집니다.</p>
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
  els.hpFill = document.getElementById('dgHpFill');
  els.hpNum = document.getElementById('dgHpNum');
  els.mpFill = document.getElementById('dgMpFill');
  els.mpNum = document.getElementById('dgMpNum');
  els.xpFill = document.getElementById('dgXpFill');
  els.xpText = document.getElementById('dgXpText');
  els.slots = document.getElementById('dgSlots');
  els.joy = document.getElementById('dgJoy');
  els.joyKnob = document.getElementById('dgJoyKnob');
  els.attack = document.getElementById('dgAttack');
  els.dodge = document.getElementById('dgDodge');
  els.vlabels = document.getElementById('dgVLabels');
  els.interact = document.getElementById('dgInteract');
  els.banter = document.getElementById('dgBanter');
  els.drawer = document.getElementById('dgDrawer');
  els.modal = document.getElementById('dgModal');
  els.cutscene = document.getElementById('dgCutscene');
  els.video = document.getElementById('dgVideo');
  els.rotate = document.getElementById('dgRotate');
  els.cutSound = document.getElementById('dgCutSound');
  els.cutSkip = document.getElementById('dgCutSkip');
  els.hurt = document.getElementById('dgHurt');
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
function buildSlotButtons(cls) {
  const c = Rules.HERO_CLASSES[cls] ? cls : 'warrior';
  if (!els.slots || els.slots.dataset.class === c) return;
  els.slots.dataset.class = c;
  const bars = Rules.classSkillBars(c);
  els.slots.innerHTML = bars.map((sk) => `
    <button type="button" class="dg-slot ${sk.id === 'attack' ? 'is-attack' : ''}" data-skill="${sk.id}" title="${esc(sk.desc || sk.name)}">
      <span class="dg-slot-ico">${SKILL_ICON[sk.id] || '✦'}</span>
      <span class="dg-slot-name">${esc(sk.name)}</span>
      <kbd class="dg-slot-key">${esc(sk.keyLabel)}</kbd>
      <i class="dg-slot-cd" data-cd="${sk.id}"></i>
      <em class="dg-slot-charge" data-charge="${sk.id}"></em>
    </button>`).join('') + `
    <button type="button" class="dg-slot dg-slot-mini" data-skill="${Rules.MANA_POTION.id}" title="${esc(Rules.MANA_POTION.desc)}">
      <span class="dg-slot-ico">${SKILL_ICON.potion_mp}</span>
      <kbd class="dg-slot-key">E</kbd><i class="dg-slot-cd" data-cd="potion_mp"></i><em class="dg-slot-charge" data-charge="potion_mp"></em>
    </button>`;
}

/** BGM 전환 — town(마을·대륙) / battle(던전·보스) / null(정지). */
export function setBgm(kind) {
  if (!bgm.el) return;
  if (kind !== 'town' && kind !== 'battle') { bgm.el.pause?.(); bgm.cur = null; return; }
  if (bgm.cur === kind) { if (bgm.enabled) bgm.el.play?.().catch(() => {}); return; }
  bgm.cur = kind;
  bgm.el.src = `./assets/audio/guild-bgm-${kind}.mp3`;
  bgm.el.volume = kind === 'battle' ? 0.42 : 0.34;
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
  root.addEventListener('click', (e) => {
    const tb = e.target.closest('[data-dg]');
    if (tb) {
      const a = tb.dataset.dg;
      if (a === 'inventory') toggleDrawer('equip');
      else if (a === 'allies') toggleDrawer('allies');
      else if (a === 'guild') toggleDrawer('guild');
      else if (a === 'craft') toggleDrawer('craft');
      else if (a === 'story') toggleDrawer('story');
      else if (a === 'actmap' || a === 'trade') openActMap();
      else if (a === 'settings') env.onOpenSettings?.();
      return;
    }
    const rk = e.target.closest('[data-dg-rotate-keep]');
    if (rk) { rotateDismissed = true; updateRotateGuide(); return; }
    const qt = e.target.closest('[data-dg-q]');
    if (qt) { toggleQuestBox(); return; }
    const sk = e.target.closest('[data-skill]');
    if (sk && engine) { engine.cast(sk.dataset.skill); return; }
    const act = e.target.closest('[data-dg-act]');
    if (act) { handleAction(act.dataset.dgAct, act.dataset); return; }
    const close = e.target.closest('[data-dg-close]');
    if (close) { closeModal(); return; }
    const vlab = e.target.closest('[data-village]');
    if (vlab) { interactVillage(vlab.dataset.village); return; }
  });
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
  els.video.addEventListener('ended', () => endCutscene(false));
  els.video.addEventListener('error', () => endCutscene(true));
  els.video.addEventListener('loadeddata', () => { els.video.play?.().catch(() => {}); });
}

function handleAction(act, data) {
  switch (act) {
    case 'equip': env.dispatch({ type: 'DUNGEON_EQUIP', uid: data.uid }); break;
    case 'unequip': env.dispatch({ type: 'DUNGEON_UNEQUIP', slot: data.slot }); break;
    case 'salvage': env.dispatch({ type: 'DUNGEON_SALVAGE', uid: data.uid }); if (drawer) drawer.selUid = null; break;
    case 'enhance': env.dispatch({ type: 'DUNGEON_ENHANCE', uid: data.uid }); renderDrawer(); break;
    case 'craft': env.dispatch({ type: 'DUNGEON_CRAFT', recipeId: data.recipe }); if (modal && modal.type === 'alchemist') renderModal(); break;
    case 'socket-gem': env.dispatch({ type: 'DUNGEON_SOCKET_GEM', uid: data.uid, gemId: data.gem }); renderDrawer(); break;
    case 'extract-gem': env.dispatch({ type: 'DUNGEON_EXTRACT_GEM', uid: data.uid, socketIndex: Number(data.idx) }); renderDrawer(); break;
    case 'select': if (drawer) { drawer.selUid = drawer.selUid === data.uid ? null : data.uid; renderDrawer(); } break;
    case 'drawer-tab': if (drawer) { drawer.tab = data.tab; drawer.selUid = null; renderDrawer(); } break;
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
    case 'warp': closeModal(); env.dispatch({ type: 'DUNGEON_WARP', floor: Number(data.floor) }); break;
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
    default: break;
  }
}

/* ── Batch 3 — 액트 지도(디아블로2식 웨이포인트) · 가로 모드 안내 ────────────
 * 소금·마차 턴제(세계지도·상인 거래) UI는 제거했다. 상단 🗺️ 액트 지도 버튼과 상인 거래소 시설이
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
  const portrait = window.innerHeight > window.innerWidth;
  const show = isOpen() && portrait && !rotateDismissed;
  els.rotate.hidden = !show;
  if (root) root.classList.toggle('dg-portrait', show);
}
export function lockDungeonLandscape() { tryLockLandscape(); }
export function refreshRotateGuide() { updateRotateGuide(); }

function interactVillage(id) {
  if (!isOpen() || s().phase !== 'DUNGEON') return;
  if (id === 'forge') toggleDrawer('equip', true);
  else if (id === 'alchemist') { modal = { type: 'alchemist' }; renderModal(); }
  else if (id === 'merchant') openActMap(); // 상인 거래소 → 액트 지도(웨이포인트) 안내
  else if (id === 'board') { toggleDrawer('guild', true); env.toast?.('길드 게시판 — [길드] 탭에서 세력 의뢰·시즌 시련·도감을 확인하세요'); }
  else if (id === 'campfire') { env.dispatch({ type: 'DUNGEON_INN' }); requestAdvice(); }
  else if (id === 'merc') toggleDrawer('allies', true);
  else if (id === 'portal') openActMap(); // 심연의 규열 포탈 → 액트 지도 웨이포인트
}

/* ── 동기화(ui.render → 여기) ──────────────────────────────── */
function cfg0Theme(state) {
  const run = state.rpg && state.rpg.dungeon && state.rpg.dungeon.activeRun;
  return run ? Rules.floorConfig(run.floor).theme : 'village';
}

export function syncDungeon(state) {
  if (!root) return;
  const inDungeon = state && state.phase === 'DUNGEON';
  if (!inDungeon) {
    if (!root.hidden) { root.hidden = true; }
    if (engine && engine.active) engine.leave();
    closeDrawer(); closeModal(true);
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
  setBgm(cfg0Theme(state) === 'village' ? 'town' : 'battle');
  // 정적 헤더
  const cfg = Rules.floorConfig(run.floor);
  const sp = Story.storyProgress(state);
  const acts = Story.ACTS[Math.min(3, Math.max(1, sp.maxAct || 1))];
  els.act.textContent = cfg.floor === 0 ? (acts.title.split(' · ')[0] + ' · 거점') : (ACT_ROMAN[cfg.floor] || acts.title.split(' · ')[0]);
  els.floorName.textContent = cfg.name;
  els.minimapFloor.textContent = cfg.floor === 0 ? '거점' : cfg.floor + '층 · ' + cfg.name;
  // 스킬바(마을에선 숨김)
  root.dataset.scene = cfg.theme;
  root.dataset.floor = String(cfg.floor);
  // 보스 처치 → 잠깐(전설 빛기둥이 떨어지는 걸 보여준 뒤) 승리 전이
  if (run.bossDefeated && !run.victory && !run.defeated && !victoryTimer) {
    victoryTimer = setTimeout(() => {
      victoryTimer = null;
      const cur = s();
      const cr = cur.rpg && cur.rpg.dungeon && cur.rpg.dungeon.activeRun;
      if (cur.phase === 'DUNGEON' && cr && cr.bossDefeated && !cr.victory) {
        // Batch 3 시련 타임어택 — 엔진 전투 계측 경과 초를 영수증(run.elapsedSec)으로 함께 넘긴다.
        const tel = engine && engine.runTelemetry ? engine.runTelemetry() : null;
        env.dispatch({ type: 'DUNGEON_VICTORY', elapsedSec: tel ? tel.elapsedSec : undefined });
      }
    }, 2000);
  }
  // 승리/패배/스토리 모달
  if (run.victory && !(modal && modal.type === 'victory')) { modal = { type: 'victory', run }; renderModal(); }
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
  // 구체
  const hpPct = Math.max(0, Math.min(1, h.hp / Math.max(1, h.maxHp)));
  const mpPct = Math.max(0, Math.min(1, h.mp / Math.max(1, h.maxMp)));
  els.hpFill.style.height = (hpPct * 100).toFixed(1) + '%';
  els.mpFill.style.height = (mpPct * 100).toFixed(1) + '%';
  els.hpNum.textContent = h.hp + ' / ' + h.maxHp;
  els.mpNum.textContent = h.mp + ' / ' + h.maxMp;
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
  // 스킬 쿨다운
  for (const k of Object.keys(h.cds)) {
    const cdEl = els.slots.querySelector(`[data-cd="${k}"]`);
    if (cdEl) cdEl.style.setProperty('--cd', h.cds[k] > 0.01 ? (h.cds[k] * 100).toFixed(0) + '%' : '0%');
    const chEl = els.slots.querySelector(`[data-charge="${k}"]`);
    if (chEl) chEl.textContent = k === 'potion_hp' ? '×' + h.potions.hp : k === 'potion_mp' ? '×' + h.potions.mp : '';
  }
  // 보스 바
  if (h.boss) {
    els.bossBar.hidden = false;
    els.bossFill.style.width = (h.boss.hpPct * 100).toFixed(1) + '%';
    els.bossPct.textContent = Math.max(0, Math.ceil(h.boss.hpPct * 100)) + '% HP';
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
  if (els.quest.dataset.sig !== `${h.floor}|${h.kills}|${h.clearTarget}|${h.floorCleared}|${h.victory}|${h.defeated}`) {
    els.quest.dataset.sig = `${h.floor}|${h.kills}|${h.clearTarget}|${h.floorCleared}|${h.victory}|${h.defeated}`;
    const run = s().rpg.dungeon.activeRun || {};
    if (h.isVillage) {
      els.quest.innerHTML = `<div class="dg-q-head"><span>거점 · 아르덴 성</span><span class="dg-q-hr"><em>SAFEHAVEN</em><button type="button" class="dg-q-toggle" data-dg-q="1" aria-label="안내 박스 접기/펼치기">▾</button></span></div>
        <p>시설에 다가가거나 클릭해 상호작용하세요.</p>
        <ul class="dg-q-list"><li>🔨 대장간 · ⚗ 연금술사 · ⚖ 상인 거래소</li><li>📜 의뢰 게시판 · 🛡 용병 길드 · 🔥 모닥불</li><li>🌀 심연의 규열 포탈 — 1·2·3층 · 균열</li></ul>`;
    } else if (h.isBoss) {
      els.quest.innerHTML = `<div class="dg-q-head"><span class="dg-q-k">QUEST · SANCTUARY OF SOULS</span><span class="dg-q-hr"><em>${h.floor}층</em><button type="button" class="dg-q-toggle" data-dg-q="1" aria-label="안내 박스 접기/펼치기">▾</button></span></div>
        <h3>심연의 성소</h3>
        <ul class="dg-q-list"><li>${h.bossDefeated ? '✔' : '◇'} 아즈고라스 처치 <b>${h.boss ? Math.ceil(h.boss.hpPct * 100) + '%' : (h.bossDefeated ? '완료' : '')}</b></li><li>◇ 지옥불 폭격 장판 회피</li><li>${h.boss && h.boss.enraged ? '✔ 광폭화 페이즈 돌파' : '◇ 50% 이하 광폭화 대비'}</li></ul>`;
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
  else if (villageLabels.size) { els.vlabels.innerHTML = ''; villageLabels.clear(); }
  // 근접 상호작용 프롬프트
  if (h.villageNear) {
    const f = h.village.find((x) => x.id === h.villageNear);
    els.interact.hidden = false;
    els.interact.innerHTML = `<kbd>E</kbd> <b>${f.icon} ${esc(f.name)}</b><span>${esc(f.hint)}</span>`;
  } else els.interact.hidden = true;
  // 미니맵
  drawMinimap(h);
}

function updateVillageLabels(h) {
  for (const f of h.village) {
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
    const sc = engine.project(f.x, f.y, f.z);
    el.style.transform = `translate(-50%,-100%) translate(${sc.x.toFixed(0)}px, ${sc.y.toFixed(0)}px)`;
    el.style.opacity = sc.visible ? '1' : '0';
    el.classList.toggle('near', !!f.near);
    el.style.pointerEvents = sc.visible ? 'auto' : 'none';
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
  const cfg = Rules.floorConfig(h.floor);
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
  renderDrawer();
}
export function openDungeonDrawer(tab) { toggleDrawer(tab || 'equip', true); }
function closeDrawer() {
  if (!els.drawer) return;
  drawer = null;
  els.drawer.hidden = true;
  els.drawer.innerHTML = '';
}

function renderDrawer() {
  if (!drawer) { els.drawer.hidden = true; return; }
  const st = s();
  const dg = st.rpg.dungeon;
  els.drawer.hidden = false;
  els.drawer.dataset.tab = drawer.tab;
  const tabs = [['equip', '장비'], ['allies', '동료'], ['guild', '길드'], ['craft', '제작'], ['story', '연대기']];
  let body = '';
  if (drawer.tab === 'equip') body = equipTab(st, dg);
  else if (drawer.tab === 'allies') body = alliesTab(st, dg);
  else if (drawer.tab === 'guild') body = guildTab(st, dg);
  else if (drawer.tab === 'craft') body = craftTab(st, dg);
  else body = storyTab(st, dg);
  els.drawer.innerHTML = `
    <div class="dg-dr-head">
      <div class="dg-dr-tabs">${tabs.map(([id, label]) => `<button type="button" role="tab" class="${drawer.tab === id ? 'on' : ''}" data-dg-act="drawer-tab" data-tab="${id}">${label}</button>`).join('')}</div>
      <button type="button" class="dg-dr-close" data-dg-act="drawer-close" aria-label="닫기">✕</button>
    </div>
    <div class="dg-dr-body">${body}</div>`;
}

function statLine(label, v, suffix = '') { return `<span><em>${label}</em><b>${v}${suffix}</b></span>`; }

function equipTab(st, dg) {
  const ps = Rules.playerStats(st);
  const dgs = Rules.equippedGearStats(dg);
  const inv = dg.inventory || [];
  const byUid = new Map(inv.map((it) => [it.uid, it]));
  const slots = SLOT_ORDER.map((slot) => {
    const uid = dg.equipped[slot];
    const inst = uid ? byUid.get(uid) : null;
    const item = inst ? Rules.gearOfInstance(inst) : null;
    return `<button type="button" class="dg-eq-slot ${item ? 'grade-' + item.grade : 'empty'}" data-dg-act="${item ? 'select' : 'none'}" data-uid="${uid || ''}" title="${item ? esc(item.name) + (inst && inst.lv ? ' +' + inst.lv : '') : SLOT_LABEL[slot]}">
      <span class="dg-eq-ico">${item ? SLOT_ICON[slot] : SLOT_ICON[slot]}</span>
      <b>${item ? esc(item.name) + (inst && inst.lv ? ' +' + inst.lv : '') : SLOT_LABEL[slot]}</b>
      <i>${item ? GRADE_LABEL[item.grade] + (item.muse ? ' · 접사' : '') : '빈 슬롯'}</i>
    </button>`;
  }).join('');
  const cells = [];
  for (let i = 0; i < 24; i++) {
    const inst = inv[i];
    if (!inst) { cells.push('<span class="dg-inv-cell empty"></span>'); continue; }
    const item = Rules.gearOfInstance(inst);
    if (!item) { cells.push('<span class="dg-inv-cell empty"></span>'); continue; }
    const eq = Rules.isEquippedUid(dg, inst.uid);
    const lvTag = inst.lv ? `<em>+${inst.lv}</em>` : '';
    cells.push(`<button type="button" class="dg-inv-cell grade-${item.grade} ${eq ? 'is-eq' : ''} ${drawer.selUid === inst.uid ? 'sel' : ''}" data-dg-act="select" data-uid="${inst.uid}" title="${esc(item.name)}${inst.lv ? ' +' + inst.lv : ''}">
      <span>${SLOT_ICON[item.slot]}${lvTag}</span>${eq ? '<i>E</i>' : ''}</button>`);
  }
  const matTxt = Object.entries(dg.materials || {}).filter(([, n]) => n > 0).map(([k, n]) => (Rules.MATERIAL_LABEL[k] || k) + ' ' + n).join(' · ');
  let detail = '<p class="dg-inv-hint">전리품을 선택하면 스탯 비교 · 장착 · 분해 · 대장간 강화를 할 수 있습니다.</p>';
  if (drawer.selUid) {
    const inst = byUid.get(drawer.selUid);
    const cmp = Rules.compareWithEquipped(dg, drawer.selUid);
    if (cmp) {
      const eqd = Rules.isEquippedUid(dg, drawer.selUid);
      const diffs = Object.entries(cmp.diff).filter(([, v]) => v !== 0).map(([k, v]) => `<span class="${v > 0 ? 'up' : 'down'}">${k.toUpperCase()} ${v > 0 ? '+' : ''}${k === 'crit' ? Math.round(v * 100) + '%' : v}</span>`).join('');
      const sv = Rules.salvageValue(cmp.candidate);
      const quote = Rules.enhanceQuote(st, drawer.selUid);
      const enhTxt = quote.cost ? `강화 +${quote.level} → +${quote.level + 1} (성공률 ${Math.round(quote.rate * 100)}% · 은화 ${quote.cost.silver} · 강화석/철 ${quote.cost.iron_scrap}${quote.cost.salt_shard ? ' · 소금 파편 ' + quote.cost.salt_shard : ''})` : '최대 강화';
      const enhBtn = quote.level < Rules.MAX_ENHANCE
        ? `<button type="button" class="dg-btn primary" data-dg-act="enhance" data-uid="${drawer.selUid}" ${quote.ok ? '' : 'disabled'} title="${esc(quote.reason || '')}">⚒ 강화 — ${enhTxt}</button>${quote.ok ? '' : `<em class="dg-fine">${esc(quote.reason || '')}</em>`}`
        : '<em class="dg-fine">최대 강화(+10)에 도달했습니다.</em>';
      let legendHtml = '';
      if (inst && inst.rarity) {
        const L = Rules.MUSE.Legendary;
        const rarity = L.getRarity(inst.rarity);
        const set = inst.setId ? L.getSet(inst.setId) : null;
        const affixTxt = (inst.affixes || []).map((a) => esc((a.label || '') + ' ' + a.stat + ' +' + (a.stat === 'crit' ? Math.round(a.value * 100) + '%' : a.value))).join(' · ');
        const socketBtns = (inst.sockets || []).map((g, idx) => g
          ? `<button type="button" class="dg-btn ghost" data-dg-act="extract-gem" data-uid="${inst.uid}" data-idx="${idx}">${esc((L.getGem(g) || {}).name || g)} 추출</button>`
          : `<em class="dg-fine">빈 소켓 ${idx + 1}</em>`).join(' ');
        const gemBtns = Object.entries(dg.gems || {}).filter(([, n]) => n > 0).map(([gemId, n]) => {
          const gem = L.getGem(gemId);
          return `<button type="button" class="dg-btn ghost" data-dg-act="socket-gem" data-uid="${inst.uid}" data-gem="${gemId}">${esc(gem ? gem.name : gemId)} ×${n} 장착</button>`;
        }).join(' ');
        legendHtml = `<div class="dg-id-lore"><em>${esc(rarity ? rarity.name : '')} · ${esc((L.getTemplate(inst.itemId) || {}).name || '')}</em>
          <span>접사 — ${affixTxt || '없음'}</span>${set ? `<span>세트 ${esc(set.name)}: ${esc(set.desc2)} / ${esc(set.desc4)}</span>` : ''}
          <div class="dg-id-sockets">소켓: ${socketBtns || '없음'} ${gemBtns}</div></div>`;
      }
      let orbHtml = '';
      if (inst && !inst.rarity && inst.orbs) {
        const ov = GuildModules.orbViewOf(inst);
        if (ov) orbHtml = `<div class="dg-id-lore"><em>오브 속성 — ${ORB_RARITY_LABEL[ov.rarity] || ov.rarity}</em><span>${ov.mods.length ? esc(ov.mods.map((m) => (ORB_MOD_LABEL[m.stat] || m.stat) + ' +' + (m.stat === 'critChance' ? m.value + '%' : m.value)).join(' · ')) : '속성 없음'}</span></div>`;
      }
      detail = `<div class="dg-item-detail grade-${cmp.candidate.grade}">
        <div class="dg-id-head"><span>${Rules.GRADE_EN[cmp.candidate.grade]}${cmp.lv ? ' +' + cmp.lv : ''}</span><b>${esc(cmp.candidate.name)}</b><i>${esc(cmp.candidate.en)} · ${SLOT_LABEL[cmp.candidate.slot]}</i></div>
        <div class="dg-id-stats"><span>${statText(cmp.candidate.stats)}</span></div>
        <div class="dg-id-diff"><em>장착 비교</em>${eqd ? '<span class="eq">현재 장착 중</span>' : (diffs || '<span class="dim">변화 없음</span>')}</div>
        ${orbHtml}${legendHtml}
        <div class="dg-id-acts">
          ${eqd ? `<button type="button" class="dg-btn" data-dg-act="unequip" data-slot="${cmp.candidate.slot}">해제</button>`
            : `<button type="button" class="dg-btn primary" data-dg-act="equip" data-uid="${drawer.selUid}">장착</button>`}
          ${eqd ? '' : `<button type="button" class="dg-btn ghost" data-dg-act="salvage" data-uid="${drawer.selUid}">분해 (+${sv.silver} 은화 · 강화석 +${sv.stones})</button>`}
        </div>
        <div class="dg-id-acts dg-forge-acts">${enhBtn}</div>
      </div>`;
    }
  }
  return `
    <section class="dg-sheet">
      <div class="dg-eq-head"><h3>아셀 · Lv.${ps.level}${ps.title ? ' · ' + esc(ps.title) : ''}</h3><div class="dg-statgrid">
        ${statLine('공격력', ps.atk)}${statLine('방어력', ps.def)}${statLine('생명력', ps.maxHp)}${statLine('마나', ps.maxMp)}${statLine('치명타', Math.round(ps.crit * 100), '%')}
      </div><p class="dg-fine">심연 장비 보너스 — ATK +${dgs.atk} · DEF +${dgs.def} · HP +${dgs.hp} · MP +${dgs.mp} · 치명타 +${Math.round(dgs.crit * 100)}% · 이동 +${dgs.speed}${dg.forgeBonus && (dg.forgeBonus.atk || dg.forgeBonus.def) ? ' · 대장간 +' + dg.forgeBonus.atk + '/' + dg.forgeBonus.def : ''}</p></div>
      <div class="dg-eq-wrap">
        <div class="dg-eq-slots">${slots}</div>
        <div class="dg-inv-gridwrap"><h4>인벤토리 <span>${inv.length}/24 · 강화석 ${dg.stones}${matTxt ? ' · ' + esc(matTxt) : ''}</span></h4><div class="dg-inv-grid">${cells.join('')}</div>${detail}</div>
      </div>
    </section>`;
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
        <span class="dg-ally-stats">HP ${stt.maxHp} · ATK ${stt.atk} · DEF ${stt.def}</span>` : `<small>합류 조건 · ${id === 'kaela' ? '1층 고딕 지하묘지 정화' : id === 'sera' ? '2층 피의 회랑 정화' : '3층 불타는 심연 제단 진입'}</small>`}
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
    <p class="dg-fine">원정대 편성 — 솔로 시작으로 동료를 순차 합류(리아 · 1층 탐험 / 코르반 · 1층 정화·2층 진입 / 카엘라·세라·발렌 서사). 기본 3인 + 추가 최대 ${Rules.MAX_ACTIVE_EXTRA}명 = 최대 ${Rules.MAX_PARTY}인. 현재 추가 동행 ${activeAll.length}/${Rules.MAX_ACTIVE_EXTRA} · 은화 ${silverInt(st.silver)}</p>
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
    <h4 class="dg-sec-h">거점 시설 5종 <span>업그레이드 → 영구 버프 · 출전 5인 고정 · 선술집은 고용 슬롯만</span></h4>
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
      <div class="dg-fac-head"><b>${esc(gear.name)}${inst.lv ? ' +' + inst.lv : ''}</b><em>${ORB_RARITY_LABEL[view.rarity] || view.rarity} · ${SLOT_LABEL[gear.slot] || ''}</em></div>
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
        ${b.choice ? `<p class="dg-chron-choice">선택 — ${esc(b.choice.label)} <i>“${esc(b.choice.reply)}”</i></p>` : ''}</article>`).join('') : '<p class="dg-fine">아직 해금되지 않은 서사입니다.</p>'}
    </section>`;
  }).join('');
  return `<section class="dg-sheet dg-chron">
    <div class="dg-chron-head"><b>연대기 · 스토리</b><span>해금 ${prog.unlocked}/${prog.total}</span><div class="dg-chron-cuts">${cuts}</div></div>
    <p class="dg-fine">${esc(Story.WORLD_CONTEXT)}</p>
    ${actsHtml}
  </section>`;
}

/* ── 모달(포탈·연금술·스토리 비트·승패 배너) ─────────────────── */
function renderModal() {
  if (!modal) { els.modal.hidden = true; els.modal.innerHTML = ''; return; }
  els.modal.hidden = false;
  const st = s();
  let html = '';
  if (modal.type === 'portal') {
    const guild = GuildModules.guildOf(st);
    const EA = Rules.MUSE.EndgameAbyss;
    const unlocked = EA.isAbyssUnlocked(GuildModules.abyssUnlockStateOf(st));
    const highest = guild.abyss.highestCleared || 0;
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
      <button type="button" class="dg-portal-btn" data-dg-act="warp" data-floor="2"><b>2층 · 피의 회랑</b><em>타락한 악마 · 챔피언 · 세라의 성소</em></button>
      <button type="button" class="dg-portal-btn boss" data-dg-act="warp" data-floor="3"><b>3층 · 불타는 심연 제단 — 보스 레이드</b><em>심연의 군주 아즈고라스 · 전설 확정 드롭</em></button>
      ${riftHtml}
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
      <button type="button" class="dg-btn ghost" data-dg-act="modal-close">돌아가기</button></div>`;
  } else if (modal.type === 'beat') {
    const b = modal.beat;
    const linesHtml = b.lines.map((l) => `<p class="dg-beat-line"><span class="dg-beat-who">${l.icon} <b>${esc(l.who)}</b></span>${esc(l.text)}</p>`).join('');
    let actions = '';
    if (modal.reply) {
      actions = `<p class="dg-beat-reply">“${esc(modal.reply)}”</p><button type="button" class="dg-btn primary" data-dg-act="beat-next">계속</button>`;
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
    html = `<div class="dg-mbox dg-end-box victory">
      <div class="dg-mk">VICTORY · 길드 재건 · 심연 정화</div><h2>아즈고라스를 쓰러뜨렸다</h2>
      <p class="dg-end-sub">모든 검은 소금의 변이가 멈추고, 잿빛 길드가 다시 섰다.</p>
      <div class="dg-end-stats">
        <span><em>처치</em><b>${r.killed}</b></span>
        <span><em>획득 은화</em><b>+${r.loot.silver}</b></span>
        <span><em>강화석</em><b>+${r.loot.stones}</b></span>
        <span><em>전설</em><b>${r.loot.legendary}</b></span>
        <span><em>레이드 보상</em><b>+${Rules.RAID_REWARD.silver} 은화 · 신뢰 +${Rules.RAID_REWARD.trust} · 위압 +${Rules.RAID_REWARD.awe}</b></span>
      </div>
      <div class="dg-end-acts">
        <button type="button" class="dg-btn primary" data-dg-act="next-run">다음 회차 시작</button>
        <button type="button" class="dg-btn" data-dg-act="to-village">거점 마을로 귀환</button>
        <button type="button" class="dg-btn ghost" data-dg-act="actmap-open">🗺️ 액트 지도</button>
      </div></div>`;
  } else if (modal.type === 'defeat') {
    const r = modal.run;
    html = `<div class="dg-mbox dg-end-box defeat">
      <div class="dg-mk">DEFEAT · 잿빛에 스러지다</div><h2>심연에 쓰러졌다</h2>
      <p class="dg-end-sub">은화 10%를 잃고 간신히 물러났다. 거점에서 다시 정비하자.</p>
      <div class="dg-end-acts">
        <button type="button" class="dg-btn primary" data-dg-act="to-village">거점 마을로 귀환</button>
        <button type="button" class="dg-btn ghost" data-dg-act="actmap-open">🗺️ 액트 지도</button>
      </div></div>`;
  } else if (modal.type === 'actmap') {
    // ── 디아블로2식 액트 지도(웨이포인트) — 16:9 고딕 양피지 대륙 지도 배경 + 랜드마크 4개 웨이포인트 핀 ──
    const run = st.rpg.dungeon.activeRun || {};
    const curFloor = Number(run.floor) || 0;
    const guild = GuildModules.guildOf(st);
    const EA = Rules.MUSE.EndgameAbyss;
    const abyssUnlocked = EA.isAbyssUnlocked(GuildModules.abyssUnlockStateOf(st));
    const highest = guild.abyss.highestCleared || 0;
    const maxStage = Math.min(EA.ABYSS_MAX_STAGE, highest + 1);
    const heroCls = Rules.heroClassOf(st);
    const clsName = (Rules.HERO_CLASSES[heroCls] || {}).name || '전사';
    const pins = ACT_MAP_ACTS.map((a) => {
      const cur = a.rift ? (run.riftStage ? true : false) : (curFloor === a.floor);
      const locked = a.rift && !abyssUnlocked;
      const label = a.rift ? `${a.roman} · ${a.title}${locked ? ' 🔒' : ' · 균열 ' + riftPick + '단계'}` : `${a.roman} · ${a.title}`;
      return `<button type="button" class="dg-am-pin tone-${a.tone} ${cur ? 'is-cur' : ''} ${locked ? 'is-locked' : ''}" data-dg-act="actmap-go" data-act="${a.id}" style="left:${a.x}%;top:${a.y}%" aria-label="${esc(label)} — 즉시 출정" title="${esc(label)}">
        <span class="dg-am-pin-glow" aria-hidden="true"></span>
        <span class="dg-am-pin-core" aria-hidden="true"></span>
        <span class="dg-am-pin-num">${a.roman.replace('ACT ', '')}</span>
        <em class="dg-am-pin-tag"><b>${a.roman}</b>${esc(a.title)}${locked ? ' · 🔒' : ''}</em>
      </button>`;
    }).join('');
    const cards = ACT_MAP_ACTS.map((a) => {
      const locked = a.rift && !abyssUnlocked;
      const cur = a.rift ? !!run.riftStage : curFloor === a.floor;
      let action = '';
      if (a.rift) {
        action = locked
          ? `<span class="dg-am-lock">🔒 아즈고라스(Act III) 처치 후 개방 · 최고 정화 ${highest}/${EA.ABYSS_MAX_STAGE}</span>`
          : `<div class="dg-am-rift"><button type="button" class="dg-am-step" data-dg-act="actmap-rift-dec" aria-label="단계 내리기">−</button><b>균열 ${riftPick}단계</b><button type="button" class="dg-am-step" data-dg-act="actmap-rift-inc" aria-label="단계 올리기">＋</button><button type="button" class="dg-btn primary" data-dg-act="actmap-go" data-act="act4">🌀 즉시 출정</button></div>`;
      } else {
        action = `<button type="button" class="dg-btn ${cur ? 'ghost' : 'primary'}" data-dg-act="actmap-go" data-act="${a.id}">${cur ? '🔄 다시 도전' : '⚔ 즉시 출정'}</button>`;
      }
      return `<div class="dg-am-card tone-${a.tone} ${cur ? 'is-cur' : ''} ${locked ? 'is-locked' : ''}">
        <div class="dg-am-card-head"><span class="dg-am-roman">${a.roman}</span><b>${esc(a.title)}</b>${cur ? '<em class="dg-am-here">현재 위치</em>' : ''}</div>
        <span class="dg-am-sub">${esc(a.sub)}</span>
        <p class="dg-am-desc">${esc(a.desc)}</p>
        <div class="dg-am-meta"><span class="dg-am-lv">${a.lv}</span><span class="dg-am-boss">☠ ${esc(a.boss)}</span></div>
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
          ${curFloor !== 0 ? '<button type="button" class="dg-btn ghost" data-dg-act="actmap-go" data-act="village">🏰 거점으로 귀환</button>' : ''}
          <button type="button" class="dg-btn ghost" data-dg-act="modal-close">닫기</button>
        </span>
      </div>
    </div>`;
  }
  els.modal.innerHTML = html;
}
function closeModal(silent) {
  modal = null;
  if (els.modal) { els.modal.hidden = true; els.modal.innerHTML = ''; }
  if (!silent) { setTimeout(() => { if (!modal && !cutscene) syncAfterModal(); }, 30); }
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
  playCutscene._t = setTimeout(() => { if (cutscene && cutscene.act === n) endCutscene(true); }, 12000);
}
function endCutscene(skipped) {
  clearTimeout(playCutscene._t);
  if (!cutscene) return;
  const { then } = cutscene;
  cutscene = null;
  try { els.video.pause?.(); } catch { /* */ }
  els.video.removeAttribute('src');
  els.cutscene.hidden = true;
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
    default: break;
  }
}

/** 연대기·컷신 등 — ui.js help 시트에서도 호출 가능하도록 내보낸다. */
export function getLastHud() { return lastHud; }
export function forceCloseCutscene() { endCutscene(true); }
