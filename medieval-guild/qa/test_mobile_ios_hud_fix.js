// test_mobile_ios_hud_fix.js — 《다크 솔트》 ?v=89 iPhone 가로(IMG_3597) HUD 결함·일시정지·입장 안전·컷신 길이 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_mobile_ios_hud_fix.js
//
// 1) 우측 원형 링 정체 = #dungeon .dg-wheel-plate(장식 원판) → 모바일 숨김
// 2) 우하단 컴팩트 스킬 클러스터(공격 72 · 스킬 46 · 물약 44 · 회피 44) 좌표 겹침 0
// 3) 토스트: 다크 고딕 칩 · 상단 중앙 · pointer-events:none · 최대 폭 제한
// 4) 상단바 ≡ 잘림 해소 + 미니맵 지명 라벨 캡션 + safe-area 일관 반영
// 5) 퀘스트 카드(#a1v48Chip): 모바일 가로 기본 접힘 1줄 미니 칩 · 탭 펼침 · 바깥 탭 접힘
// 6) 오버레이(모달·컷신·드로어·설정 시트·1막 모달/컷) 열림 동안 엔진 일시정지(update dt 0) → 닫힘 재개 (단위 + 정적 계약)
// 7) 입장 안전 반경 6.5 · 유예 2.0초 · 타입별 어글 반경 · 맵 확장/구역 분산 (단위 + 정적 계약)
// 8) 스토리 컷신 길이 연장(17~18.5초 · 자막 4.8~5.6초) + 엔딩 5컷 자동 진행 6.0~9.5초
// 9) 렌더 루프 성능: 마커 실측 캐시 · 기존 v87 블로커 120ms 캐시 유지
// 10) DOT HOLD #1 — EntrySafety.updateEntryGate tick당 1회(적 수 무관 · 119프레임 유지 / 120프레임 해제)
// 11) DOT HOLD #2 — UI 일시정지 중 전투 시계(time) 완전 동결 · 연출(presentationTime) 분리 · 양 경로 동일 · 즉시 gate sync
// 12) DOT HOLD #3 — 400ms 라벨 rect 캐시(및 v88 120ms 블로커 캐시) 즉시 무효화(near/class/resize/safe-area)
// 13) 박지훈 님 지시 — 중복 HP/MP 하단 구슬(오브) 제거 + null 안전 + 상단 아셀 HP/MP 바 유지
// 14) 박지훈 님 확정 + DOT P0 UX #7993590242 — 상단 HP/MP 바(.dg-mhud) 데스크톱에서도 항상 표시 · 데스크톱/모바일 겹침 0 계약
// 15) DOT RECHECK #7993559286 — marker/observer 수명주기(attach/detach · 100회 enter/leave 누수 0) + 동적 .dg-vlabel rect 분리
// 16) ?v=89 후속 — 모바일 물약 벨트(Z/X/C/V) 숨김 · 중복 원형 몹 레이더(.dg-v48-radar) 숨김
// 17) ?v=89 후속 보완 (DOT HOLD #7995000844) — HUD .dg-belt 숨김 유지 + 모험→벨트 터치 [사용]으로 산 물약 1탭 사용(중복 차감 0) + PC 유지
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as Rules from '../src/dungeon/rules.js';
import * as Entry from '../src/dungeon/entry_safety_v49.js';
import * as Pause from '../src/dungeon/ui_pause_gate_v49.js';
import * as SC from '../src/dungeon/act1_story_cinematics_v49.js';
import * as Lifecycle from '../src/dungeon/marker_lifecycle_v49.js';
import { createInitialState } from '../src/state.js';
import { reduce as reduceFsm } from '../src/fsm.js';
import * as TownPortalBelt from '../src/rpg/town_portal_belt.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const css = readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8');
const ui = readFileSync(path.join(MG, 'src/dungeon_ui.js'), 'utf8');
const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
const bridge = readFileSync(path.join(MG, 'src/dungeon/act1_full_bridge_v48.js'), 'utf8');
const rulesSrc = readFileSync(path.join(MG, 'src/dungeon/rules.js'), 'utf8');
const fsmSrc = readFileSync(path.join(MG, 'src/fsm.js'), 'utf8');
const idx = readFileSync(path.join(MG, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name); } }
const between = (src, start, end) => { const a = src.indexOf(start); if (a < 0) return ''; const b = src.indexOf(end, a + start.length); return src.slice(a, b < 0 ? undefined : b); };

/* ── 1) 우측 원형 = dg-wheel-plate (이동 버튼 아님) ── */
{
  check('dg-wheel-plate 를 모바일에서 display:none', /#dungeon \.dg-wheel-plate \{ display: none !important; \}/.test(css));
  check('dg-wheel-plate 는 장식 원판(pointer-events:none) — 이동 조이스틱(.dg-joy)은 좌하단 1개뿐', css.indexOf('#dungeon .dg-wheel-plate { position: absolute; left: auto; top: auto; right: 6px; bottom: 6px;') >= 0 && css.indexOf('.dg-joy{display:block; left:calc(14px') >= 0);
}

/* ── 2) 컴팩트 스킬 클러스터 ── */
{
  const v89 = css.slice(css.lastIndexOf('?v=89 — 실기기'));
  check('v89 블록 존재', v89.length > 500);
  const nums = (re) => { const m = v89.match(re); return m ? Number(m[1]) : NaN; };
  const atkW = nums(/#dungeon \.dg-attack \{\s*right:[^;]*;\s*bottom:[^;]*;\s*width: (\d+)px/);
  const dodgeW = nums(/#dungeon \.dg-dodge \{[^}]*width: (\d+)px/);
  const skillW = nums(/#dungeon \.dg-slots \.dg-slot-skill \{ width: (\d+)px/);
  const potionW = nums(/#dungeon \.dg-slots \.dg-slot-potion \{ width: (\d+)px/);
  check('공격 버튼 68~74px (72)', atkW >= 68 && atkW <= 74);
  check('스킬 44~48px (46)', skillW >= 44 && skillW <= 48);
  check('회피 44px · 최소 터치 44 유지', dodgeW === 44);
  check('물약 44px · 최소 터치 44 유지', potionW === 44);
  const slots = {};
  for (const id of ['s1', 's2', 's3', 's4', 'hp', 'mp']) {
    const m = v89.match(new RegExp('#dungeon \\.dg-slots \\.dg-slot-' + id + ' \\{[^}]*right: calc\\((\\d+)px[^}]*bottom: calc\\((\\d+)px'));
    slots[id] = m ? { r: Number(m[1]), b: Number(m[2]) } : null;
  }
  const mr = /#dungeon \.dg-dodge \{[^}]*right: calc\((\d+)px[^}]*bottom: calc\((\d+)px/.exec(v89);
  const ma = /#dungeon \.dg-attack \{[^}]*right: calc\((\d+)px[^}]*bottom: calc\((\d+)px/.exec(v89);
  check('스킬 4·물약 2 좌표 파싱', Object.values(slots).every(Boolean) && !!mr && !!ma);
  if (Object.values(slots).every(Boolean) && mr && ma) {
    const boxes = [];
    const push = (name, right, bottom, size) => boxes.push({ name, l: right, r: right + size, b: bottom, t: bottom + size });
    push('attack', Number(ma[1]), Number(ma[2]), atkW);
    push('dodge', Number(mr[1]), Number(mr[2]), dodgeW);
    push('skill1', slots.s1.r, slots.s1.b, skillW); push('skill2', slots.s2.r, slots.s2.b, skillW);
    push('skill3', slots.s3.r, slots.s3.b, skillW); push('skill4', slots.s4.r, slots.s4.b, skillW);
    push('potionHp', slots.hp.r, slots.hp.b, potionW); push('potionMp', slots.mp.r, slots.mp.b, potionW);
    let overlaps = 0, minGap = 999;
    for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i], b = boxes[j];
      const gx = Math.max(a.l, b.l) - Math.min(a.r, b.r);
      const gy = Math.max(a.b, b.b) - Math.min(a.t, b.t);
      if (gx < 0 && gy < 0) overlaps += 1;
      const gap = Math.hypot(Math.max(0, gx), Math.max(0, gy));
      if (gap < minGap) minGap = gap;
    }
    check('클러스터 8버튼 서로 겹침 0', overlaps === 0);
    check('버튼 간 최소 4px 이상 간격', minGap >= 4);
    check('오른쪽 모서리 밖으로 나가는 버튼 없음', boxes.every((b) => b.l >= 0));
  }
  check('공격·스킬 SVG 축소(34·28·22·20)', /#dungeon \.dg-attack \.dg-skill-svg \{ width: 34px/.test(v89) && /\.dg-slot-skill \.dg-skill-svg \{ width: 28px/.test(v89) && /\.dg-slot-potion \.dg-skill-svg \{ width: 22px/.test(v89) && /\.dg-dodge \.dg-skill-svg \{ width: 20px/.test(v89));
}

/* ── 3) 토스트 다크 고딕 칩 ── */
{
  const toast = between(css, 'body.dg-on #toast.sw-toast {', '}');
  check('토스트 다크 고딕 칩 규칙', toast.includes('top: calc(64px + env(safe-area-inset-top, 0px))') && toast.includes('bottom: auto') && toast.includes('border-radius: 999px') && toast.includes('rgba(201,164,76,.55)') && toast.includes('pointer-events: none'));
  check('토스트 최대 폭·컴팩트 패딩', /max-width: min\(320px, 46vw\)/.test(toast) && /padding: 5px 12px 6px/.test(toast));
  check('토스트 밝은 배경(--salt-100) 아님', toast.indexOf('var(--salt-100)') < 0 && toast.indexOf('background: linear-gradient(180deg, rgba(18,16,14,.92)') >= 0);
  check('토스트 상단 중앙 정렬(translateX(-50%))', toast.includes('left: 50%') && toast.includes('translateX(-50%)'));
}

/* ── 4) 상단바 ≡ · 미니맵 라벨 · safe-area ── */
{
  const v89 = css.slice(css.lastIndexOf('?v=89 — 실기기'));
  check('상단바 컴팩트(버튼 패딩 0 4px · 8.5px · flex-wrap nowrap)', /\.dg-topbtns \{ flex: 0 1 auto; min-width: 0; flex-wrap: nowrap; gap: 2px;/.test(v89) && /\.dg-tb \{ height: 23px; padding: 0 4px; gap: 2px; font-size: 8\.5px; \}/.test(v89));
  check('미니맵 라벨 원 아래 캡션 + 말줄임 + 안전 폭', /#dungeon \.dg-minimap \{ overflow: visible;/.test(v89) && /\.dg-mm-label \{[^}]*top: calc\(100% - 3px\)[^}]*max-width: 112px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;/.test(v89));
  check('미니맵 캔버스 원형 클리핑 유지', /#dungeon \.dg-minimap canvas \{ border-radius: 50%; \}/.test(v89));
  check('safe-area: 상단바 · 좌측 HUD · 미니맵 · 조이스틱 일관 반영', /#dungeon \.dg-topbar \{[^}]*env\(safe-area-inset-right, 0px\)[^}]*env\(safe-area-inset-left, 0px\)/.test(v89)
    && /#dungeon \.dg-mhud \{ left: calc\(6px \+ env\(safe-area-inset-left, 0px\)\); top: calc\(4px \+ env\(safe-area-inset-top, 0px\)\); \}/.test(v89)
    && /#dungeon \.dg-minimap \{ right: calc\(4px \+ env\(safe-area-inset-right, 0px\)\); top: calc\(26px \+ env\(safe-area-inset-top, 0px\)\); \}/.test(v89)
    && /#dungeon \.dg-joy \{ left: calc\(10px \+ env\(safe-area-inset-left, 0px\)\); bottom: calc\(10px \+ env\(safe-area-inset-bottom, 0px\)\); \}/.test(v89));
  check('스킬 클러스터 전 버튼 safe-area inset 사용', (v89.match(/right: calc\(\d+px \+ env\(safe-area-inset-right, 0px\)\); bottom: calc\(\d+px \+ env\(safe-area-inset-bottom, 0px\)\);/g) || []).length >= 8);
  check('viewport-fit=cover 유지', idx.indexOf('viewport-fit=cover') >= 0);
}

/* ── 5) 퀘스트 카드 접힘 미니 칩 ── */
{
  check('a1v48-chip 마크업 미니 행(ACT I · n/10 · ▾) + 자세히 행', bridge.indexOf('class="a1v48-chip-mini"') >= 0 && bridge.indexOf('id="a1v48ChipMini"') >= 0 && bridge.indexOf('id="a1v48ChipMore"') >= 0);
  check('기본 상태 is-min · aria-expanded=false', bridge.indexOf('class="a1v48-chip is-min" id="a1v48Chip"') >= 0 && bridge.indexOf('aria-expanded="false"') >= 0);
  check('접힘 CSS: k/t/o/bar/bless/bark/more 숨김 + mini 표시', bridge.indexOf('.a1v48-chip.is-min .a1v48-chip-k,.a1v48-chip.is-min .a1v48-chip-t,.a1v48-chip.is-min .a1v48-chip-o') >= 0 && bridge.indexOf('.a1v48-chip.is-min .a1v48-chip-mini{display:flex;}') >= 0);
  check('미니 칩 위치: 미니맵 바로 아래 우상단(우 safe-area · top 104px)', bridge.indexOf('top:calc(104px + env(safe-area-inset-top,0px))') >= 0 && bridge.indexOf('right:calc(4px + env(safe-area-inset-right,0px))') >= 0);
  check('탭 펼침/재탭 접힘 + 바깥 pointerdown 캡처 접힘', bridge.indexOf('chipExpanded = !chipExpanded; applyChipMode()') >= 0 && bridge.indexOf("document.addEventListener('pointerdown'") >= 0 && bridge.indexOf('collapseChip();') >= 0);
  check('모달 열리면 칩 접힘(openModal)', between(bridge, 'function openModal(state) {', 'function closeModal').indexOf('chipExpanded = false; applyChipMode();') >= 0);
  check('모바일 판정 미디어쿼리 = 스킬/터치와 동일 기준', bridge.indexOf("matchMedia('(max-width: 960px), (max-height: 560px), (pointer: coarse)')") >= 0);
}

/* ── 6) 오버레이 일시정지 ── */
{
  // 단위: 게이트
  const calls = [];
  const gate = Pause.createPauseGate((p) => calls.push(p));
  gate.sync({ modal: true });
  check('모달 열림 → paused · dt 0 (AI/쿨다운 정지)', gate.paused === true && gate.simDt(0.05) === 0);
  gate.sync({ modal: true });
  check('같은 상태 재동기화 → 콜백 1회만', calls.length === 1);
  gate.sync({ modal: false });
  check('모달 닫힘 → paused false · dt 재개', gate.paused === false && gate.simDt(0.05) === 0.05 && calls.join(',') === 'true,false');
  check('비차단(토스트·칩)은 일시정지 아님', Pause.isBlockingOverlayOpen({}) === false && Pause.PAUSE_NONBLOCKING_SELECTORS.includes('#toast') && Pause.PAUSE_NONBLOCKING_SELECTORS.includes('#a1v48Chip'));
  check('일시정지 대상 6종 목록', ['#dgModal', '#dgCutscene', '#dgDrawer', '#sheet', '#a1v48Modal', '#a1v48Cut'].every((s) => Pause.PAUSE_BLOCKING_SELECTORS.includes(s)));
  check('resolveEngineFrozen: 오버레이 열림 → true · 닫힘 → false', Pause.resolveEngineFrozen({ uiPaused: true }) === true && Pause.resolveEngineFrozen({ uiPaused: false }) === false);
  check('승리/사망 frozen 은 오버레이 닫혀도 유지', Pause.resolveEngineFrozen({ uiPaused: false, victory: true }) === true && Pause.resolveEngineFrozen({ uiPaused: false, died: true }) === true);
  // 정적 계약
  check('dungeon_ui: blockingOverlayFlags + syncBlockingPause + engine.setUiPaused', ui.indexOf('function blockingOverlayFlags()') >= 0 && ui.indexOf('function syncBlockingPause()') >= 0 && ui.indexOf('engine.setUiPaused(paused)') >= 0);
  check('dungeon_ui: onHud 마다 오버레이 감시 보강 + 동기화 · 모달/컷신/드로어 열고 닫을 때 즉시 동기화', ui.indexOf('function onHud(h) {\n  lastHud = h;\n  if (!isOpen()) return;\n  ensureOverlayPauseObserver();\n  syncBlockingPause();') >= 0 && (ui.match(/syncBlockingPause\(\);/g) || []).length >= 6);
  check('dungeon3d: uiPaused/forcedFrozen 플래그 · applyFrozenFromFlags · setUiPaused API', d3.indexOf('let uiPaused = false, forcedFrozen = false') >= 0 && d3.indexOf('function applyFrozenFromFlags()') >= 0 && d3.indexOf('setUiPaused(v) { uiPaused = !!v; applyFrozenFromFlags(); return uiPaused; }') >= 0);
  check('dungeon3d: syncState 가 uiPaused 를 존중(오버레이 중 상태 변경에도 풀리지 않음)', /else if \(!died\) frozen = resolveEngineFrozen\(\{ uiPaused, forced: forcedFrozen, died \}\);/.test(d3));
  check('dungeon3d: frozen 이면 update(dt) 미호출 구조 유지', d3.indexOf('function v48SubActors') >= 0 && between(d3, 'function v48SubActors', 'function v48SubParticles').indexOf('if (!frozen) {') >= 0 && between(d3, 'function legacyFrameStep', 'function frame(').indexOf('if (!frozen) {') >= 0);
}

/* ── 7) 입장 안전 반경 · 유예 · 어글 반경 · 맵 확장/분산 ── */
{
  const cfg = Rules.FLOORS[0];
  const gate = Entry.createEntryGate(cfg);
  check('입장 유예 2.0초', Entry.ENTRY_GRACE_SEC === 2.0 && gate.graceT === 2.0 && gate.unlocked === false);
  const dummy = { alive: true, aggro: false, type: 'skeleton_warrior', def: Rules.ENEMIES.skeleton_warrior };
  check('유예 중 가까운 몹도 어글 0', Entry.shouldAggro(dummy, 2.0, gate, 6.5) === false);
  Entry.updateEntryGate(gate, 1.0, cfg.playerStart.x, cfg.playerStart.z, false);
  check('1초 경과(유예 중) 여전히 어글 0', gate.unlocked === false && Entry.shouldAggro(dummy, 2.0, gate, 6.5) === false);
  Entry.updateEntryGate(gate, 1.1, cfg.playerStart.x, cfg.playerStart.z, false);
  check('2초 경과 → 유예 해제 · 반경 안 어글', gate.unlocked === true && Entry.shouldAggro(dummy, 5.0, gate, 6.5) === true);
  check('반경 밖(dist 7.0) 어글 0', Entry.shouldAggro(dummy, 7.0, gate, 6.5) === false);
  const g2 = Entry.createEntryGate(cfg);
  Entry.updateEntryGate(g2, 0.1, cfg.playerStart.x, cfg.playerStart.z, true);
  check('플레이어가 먼저 공격 → 즉시 해제', g2.unlocked === true);
  const g3 = Entry.createEntryGate(cfg);
  Entry.updateEntryGate(g3, 0.1, cfg.playerStart.x + 1.7, cfg.playerStart.z, false);
  check('안전 반경 밖(1.6m)으로 이동 → 즉시 해제', g3.unlocked === true);
  check('어글 반경: 전사 6.5 · 궁수 8.5 · 챔피언 8.0 · 악마 7.0 · 보스 12 (기존 무한 추격 대비 축소)', Entry.AGGRO_RADIUS.skeleton_warrior === 6.5 && Entry.AGGRO_RADIUS.skeleton_archer === 8.5 && Entry.AGGRO_RADIUS.skeleton_champion === 8.0 && Entry.AGGRO_RADIUS.corrupted_demon === 7.0 && Entry.AGGRO_RADIUS.azgorath === 12.0 && Entry.AGGRO_RADIUS.default < 7);
  check('아군(리아·코르반)은 깨어난 적만 교전(잠든 적 선제 어그로 방지)', d3.indexOf('if (!en.alive || !en.aggro) continue;') >= 0);
  check('먼저 맞은 몹은 en.aggro 로 즉시 깨어남', Entry.shouldAggro({ alive: true, aggro: true, type: 'skeleton_warrior' }, 50, { graceT: 2, unlocked: false }, 6.5) === true);

  // 맵 확장
  const f1 = Rules.FLOORS[0], f2 = Rules.FLOORS[1], f3 = Rules.FLOORS[2];
  check('던전 확장: 1층 26×19(기존 18×14)', f1.bounds.x === 26 && f1.bounds.z === 19);
  check('던전 확장: 2층 32×14(기존 22×9.5)', f2.bounds.x === 32 && f2.bounds.z === 14);
  check('던전 확장: 3층 26×21(기존 17.5×15)', f3.bounds.x === 26 && f3.bounds.z === 21);
  check('야외 필드 확장: 20×15(기존 15×11.5)', Rules.FIELDS.every((f) => f.bounds.x === 20 && f.bounds.z === 15));
  check('스폰 수 계약 유지 — 1층 18 · 2층 24 · 3층 11 · 필드 14/16/18', f1.spawns.length === 18 && f2.spawns.length === 24 && f3.spawns.length === 11 && Rules.FIELDS.map((f) => f.spawns.length).join(',') === '14,16,18');

  let minEntry = 999, badBounds = 0, badOverlap = 0, badObst = 0, badPortal = 0;
  for (const c of [...Rules.FLOORS, ...Rules.FIELDS]) {
    c.spawns.forEach((sp, i) => {
      const r = (Rules.ENEMIES[sp.type] || {}).radius || 0.5;
      const d = Math.hypot(sp.x - c.playerStart.x, sp.z - c.playerStart.z);
      if (d < minEntry) minEntry = d;
      if (Math.abs(sp.x) > c.bounds.x - 1 || Math.abs(sp.z) > c.bounds.z - 1) badBounds += 1;
      if (c.portal && Math.hypot(sp.x - c.portal.x, sp.z - c.portal.z) < 2.0) badPortal += 1;
      for (const ob of c.obstacles) if (Math.hypot(sp.x - ob.x, sp.z - ob.z) < ob.r + r + 0.1) badObst += 1;
      for (let j = i + 1; j < c.spawns.length; j += 1) {
        const o = c.spawns[j]; const or = (Rules.ENEMIES[o.type] || {}).radius || 0.5;
        if (Math.hypot(sp.x - o.x, sp.z - o.z) < r + or + 0.1) badOverlap += 1;
      }
    });
  }
  check('모든 층·필드: 입구 안전 반경 6.5 밖 스폰 (최소 ' + minEntry.toFixed(2) + 'm)', minEntry >= Entry.ENTRY_SAFE_RADIUS);
  check('모든 스폰 확장 경계 안 · 포탈/장애물/상호 겹침 0', badBounds === 0 && badPortal === 0 && badObst === 0 && badOverlap === 0);

  // 구역별 분산: 입구(z>start-6.5) 비어 있고 z 구간이 3밴드 이상
  for (const c of [f1, f2, f3, ...Rules.FIELDS]) {
    const bands = new Set(c.spawns.map((sp) => Math.floor((sp.z - (c.bounds.z - 4)) / 4)));
    check(c.name + ' 스폰 z 밴드 ≥3(구역 분산)', bands.size >= 3);
    check(c.name + ' 입구 안전존(z>start.z-6.5) 스폰 0', c.spawns.every((sp) => !(Math.abs(sp.x) < 5 && sp.z > c.playerStart.z - 6.5)));
  }
  // 3층: 호위는 입구~중반~안쪽, 보스는 안쪽
  check('3층: 초입 호위 2 + 중반 호위 + 안쪽 정예 + 보스 최안쪽', f3.spawns.filter((s) => s.type === 'skeleton_warrior').every((s) => s.z > -2) && f3.spawns.some((s) => s.type === 'skeleton_champion' && s.z < -5) && f3.spawns.find((s) => s.type === 'azgorath').z < -10);

  // 정적 계약: 엔진 배선
  check('dungeon3d: entryGate 생성·게이트 갱신·어글 판정·피격 시 어글', d3.indexOf("entryGate = EntrySafety.createEntryGate(nextCfg, playerObj.x, playerObj.z);") >= 0 && d3.indexOf('EntrySafety.updateEntryGate(entryGate, dt, playerObj.x, playerObj.z, attackHeld || (time - lastPlayerAttackT) < 0.25);') >= 0 && d3.indexOf('if (EntrySafety.shouldAggro(en, dist, entryGate, EntrySafety.aggroRadiusFor(def, en.type))) en.aggro = true;') >= 0 && d3.indexOf('en.aggro = true;\n    if (entryGate) entryGate.unlocked = true;') >= 0);
  check('dungeon3d: 깨어나지 않은 몹은 추격/공격 없이 대기(continue)', d3.indexOf("if (!en.aggro) {\n        en.aiState = 'spawn';") >= 0);
  // 미니맵·경계·카메라·충돌이 같은 bounds 를 쓰는지(정적)
  check('미니맵 좌표 정규화 = h.minimap.bounds 한 기준값', ui.indexOf('const b = h.minimap.bounds;') >= 0 && ui.indexOf('const sc = Math.min((W * 0.86) / (b.x * 2 + 2), (H * 0.86) / (b.z * 2 + 2));') >= 0 && ui.indexOf('c.rect(x0, y0, b.x * 2 * sc, b.z * 2 * sc)') >= 0);
  // #603 — 보스방 카메라 여유(6m→12m)로 리터럴 + 6 이 `camMargin = cfg2.isBoss ? 12 : 6` 로 바뀌었다(리터럴이 아니라 의도 기준으로 단언).
  check('엔진 스냅샷 bounds = cfg.bounds · physics/nav/camera clamp 모두 cfg.bounds', d3.indexOf('bounds: cfg.bounds, floor: cfg.floor,') >= 0 && d3.indexOf('physWorld = Physics.buildWorld({ bounds: { x: cfg.bounds.x - 0.3, z: cfg.bounds.z - 0.3 }') >= 0 && d3.indexOf('const camMargin = cfg2.isBoss ? 12 : 6;') >= 0 && d3.indexOf('const bxw = cfg2.bounds.x * WORLD_SCALE + camMargin, bzw = cfg2.bounds.z * WORLD_SCALE + camMargin;') >= 0);
}

/* ── 8) 컷신 길이 ── */
{
  const list = SC.listCinematics();
  check('스토리 컷신 6컷 길이 17~18.5초(기존 10~12초)', list.every((c) => c.duration >= 17 && c.duration <= 18.5));
  check('자막 지속 4.5~6초(기존 2.7~4.0초)', SC.STORY_CINEMATICS.every((c) => c.subtitles.every((s) => s.dur >= 4.5 && s.dur <= 6)));
  const total = list.reduce((a, c) => a + c.duration, 0);
  check('6컷 총 길이 105초 내외(기존 64.2초)', total > 100 && total < 110);
  check('validateCatalog ok', SC.validateCatalog().ok === true);
  check('bridge: 엔딩 5컷 자동 진행 6.0~9.5초 + 계속 버튼 유지', bridge.indexOf('const ENDING_AUTO_MIN_MS = 6000, ENDING_AUTO_MAX_MS = 9500') >= 0 && bridge.indexOf('function scheduleEndingAuto()') >= 0 && bridge.indexOf('data-a1="ending-next">계속 ▸</button>') >= 0 && bridge.indexOf('clearTimeout(endingAutoT)') >= 0);
  check('bridge: scene 대사 길이 비례 함수 + 자동 진행 표시', bridge.indexOf('function endingSceneAutoMs(scene)') >= 0 && bridge.indexOf('자동 진행 ${(endingSceneAutoMs(M.scene) / 1000).toFixed(1)}초') >= 0);
  check('dungeon_ui: MP4 컷신 종영 후 1.1초 여운 + 실영상 길이 기반 타임아웃(최소 12초)', ui.indexOf('setTimeout(() => endCutscene(false), 1100)') >= 0 && ui.indexOf('Math.max(12000, Math.ceil(dur * 1000) + 3600)') >= 0);
}

/* ── 9) 성능(렌더 루프) ── */
{
  check('마커 offsetWidth/Height 400ms 실측 캐시(매 프레임 레이아웃 읽기 제거)', d3.indexOf('el._mW = el.offsetWidth || 1') >= 0 && d3.indexOf('_nowM - el._mAt > 400') >= 0);
  check('v88 블로커 캐시 120ms 유지', d3.indexOf('const V87_BLOCKER_CACHE_MS = 120;') >= 0 && d3.indexOf('if (cache.at >= 0 && (now - cache.at) < V87_BLOCKER_CACHE_MS) return cache.list;') >= 0);
  check('iOS 는 블룸/컴포저 비활성 유지 · 모바일 블룸 half-res 유지 · 픽셀비 상한 1.5 유지', d3.indexOf('const PIXEL_RATIO_CAP = 1.5;') >= 0 && d3.indexOf('bloom.setSize(Math.max(1, Math.round(w * dpr * 0.5))') >= 0 && d3.indexOf("rtProbe = 'ios-bypass'") >= 0);
}

/* ── 10) DOT HOLD #1 — EntrySafety.updateEntryGate tick당 정확히 1회 ── */
{
  const upd = between(d3, 'function update(dt, o = {}) {', 'function telemetryRealSec');
  const enem = between(d3, 'function updateEnemies(dt) {', 'function faceModel');
  check('update(dt): 플레이어 이동(updatePlayer) 직후 updateEntryGate 1회 · updateEnemies 진입 전', (upd.match(/EntrySafety\.updateEntryGate\(/g) || []).length === 1 && upd.indexOf('updatePlayer(dt);') >= 0 && upd.indexOf('updatePlayer(dt);') < upd.indexOf('EntrySafety.updateEntryGate(') && upd.indexOf('EntrySafety.updateEntryGate(') < upd.indexOf('updateEnemies(dt);'));
  check('updateEnemies(dt): for(en of enemies) 안 updateEntryGate 호출 0회', (enem.match(/EntrySafety\.updateEntryGate\(/g) || []).length === 0);
  check('dungeon3d 전체에서 updateEntryGate 호출처는 update(dt) 1곳뿐', (d3.match(/EntrySafety\.updateEntryGate\(/g) || []).length === 1);

  // 60fps 무입력 시뮬레이션 — 신규 구조(tick당 1회)는 적 수와 무관하게 119프레임 유지 · 120프레임(2.0s) 해제.
  const cfg = Rules.FLOORS[0];
  function simGate(enemyCount, frames, oncePerTick) {
    const gate = Entry.createEntryGate(cfg);
    const dt = 1 / 60;
    let unlockedAt = -1;
    for (let f = 1; f <= frames; f += 1) {
      const calls = oncePerTick ? 1 : enemyCount;
      for (let c = 0; c < calls; c += 1) Entry.updateEntryGate(gate, dt, cfg.playerStart.x, cfg.playerStart.z, false);
      if (gate.unlocked && unlockedAt < 0) unlockedAt = f;
    }
    return { gate, unlockedAt };
  }
  const a119 = simGate(1, 119, true), b119 = simGate(24, 119, true);
  const a120 = simGate(1, 120, true), b120 = simGate(24, 120, true);
  check('60fps 무입력 119프레임(1.983s) 동안 1마리·24마리 모두 유예 유지', !a119.gate.unlocked && !b119.gate.unlocked && b119.gate.graceT > 0);
  check('120프레임(2.0s)에서 유예 종료 — 1마리·24마리 동일', a120.gate.unlocked === true && b120.gate.unlocked === true && a120.unlockedAt === 120 && b120.unlockedAt === 120);
  const old24 = simGate(24, 30, false);
  check('회귀 확인: 구 per-enemy 호출 구조라면 24마리는 ≤6프레임(0.1s) 만에 유예 종료', old24.unlockedAt > 0 && old24.unlockedAt <= 6);
}

/* ── 11) DOT HOLD #2 — UI 일시정지 중 전투 시계 완전 동결 · 양 경로 동일 ── */
{
  check('Pause.combatClockDt: frozen → 0 · 해제 → dt', Pause.combatClockDt(1 / 60, true) === 0 && Math.abs(Pause.combatClockDt(1 / 60, false) - 1 / 60) < 1e-12);
  check('Pause.presentationClockDt: frozen → 0.4·dt · 해제 → dt', Math.abs(Pause.presentationClockDt(1 / 60, true) - (1 / 60) * 0.4) < 1e-12 && Math.abs(Pause.presentationClockDt(1 / 60, false) - 1 / 60) < 1e-12);

  const v48Blk = between(d3, 'function v48SubActors', 'function v48SubParticles');
  const legBlk = between(d3, 'function legacyFrameStep', 'function frame(');
  check('v48SubActors: frozen 시 time += combatClockDt(raw, true)=0 · presentationTime 분리', v48Blk.indexOf('time += combatClockDt(raw, true);') >= 0 && v48Blk.indexOf('presentationTime += presentationClockDt(raw, true);') >= 0 && !/time \+= raw/.test(v48Blk));
  check('legacyFrameStep: frozen 시 time += combatClockDt(dt, true)=0 · presentationTime 분리', legBlk.indexOf('time += combatClockDt(dt, true);') >= 0 && legBlk.indexOf('presentationTime += presentationClockDt(dt, true);') >= 0 && !/time \+= dt \* 0\.4/.test(legBlk));
  check('dungeon3d: presentationTime 선언 · HUD 스냅샷 노출 · time += raw * 0.4 / dt * 0.4 잔존 0', d3.indexOf('time = 0, presentationTime = 0') >= 0 && d3.indexOf('frozen, uiPaused, died, time, presentationTime,') >= 0 && !/time \+= raw \* 0\.4/.test(d3) && !/time \+= dt \* 0\.4/.test(d3));

  // 300프레임(5초) 일시정지: 전투 time 0 증가 · dodgeReadyAt/invuln 경과 0 · presentationTime만 ≈2.0s.
  const sim = { time: 0, presentationTime: 0, dodgeReadyAt: 1.5, invuln: 0.44 };
  for (let i = 0; i < 300; i += 1) {
    sim.time += Pause.combatClockDt(1 / 60, true);
    sim.presentationTime += Pause.presentationClockDt(1 / 60, true);
  }
  check('300프레임 paused: 전투 time 증가 0 · dodgeReadyAt/invuln 경과 0', sim.time === 0 && (sim.dodgeReadyAt - sim.time) === 1.5 && (sim.invuln - sim.time) === 0.44);
  check('300프레임 paused: presentationTime ≈ 2.0s(VFX만 ×0.4 진행)', Math.abs(sim.presentationTime - 300 * (1 / 60) * 0.4) < 1e-9);

  // 닫힘(재개) — 즉시 정상 진행해 회피 쿨(1.5s)이 90프레임 만에 끝난다.
  let t2 = sim.time, unlockedFrame = -1;
  for (let i = 1; i <= 90; i += 1) { t2 += Pause.combatClockDt(1 / 60, false); if (unlockedFrame < 0 && t2 >= sim.dodgeReadyAt - 1e-9) unlockedFrame = i; }
  check('닫힘 후 재개: 90프레임(1.5s)에서 회피 쿨 종료 — 즉시 정상 재개', unlockedFrame === 90);

  // onHud 66ms 폴백 외에, #sheet·1막 모달/컷신도 attribute 변경 즉시 gate sync(MutationObserver).
  check('dungeon_ui: ensureOverlayPauseObserver — 7개 오버레이 attribute 감시(vi95Root 포함) + 즉시 syncBlockingPause (싱글톤 컨트롤러)', ui.indexOf('function ensureOverlayPauseObserver()') >= 0 && ui.indexOf("const PAUSE_OBSERVED_IDS = ['dgModal', 'dgCutscene', 'dgDrawer', 'sheet', 'a1v48Modal', 'a1v48Cut', 'vi95Root'];") >= 0 && ui.indexOf("attributeFilter: ['hidden', 'style', 'class']") >= 0 && ui.indexOf('onChange: () => { syncBlockingPause(); }') >= 0 && ui.indexOf('pauseObserverCtl = createPauseObserverController({') >= 0 && ui.indexOf('ensureOverlayPauseObserver();') >= 0);
  check('dungeon3d: update(dt)는 frozen 이면 호출되지 않고(frozen 경로) 해제 시 즉시 재개', between(d3, 'function v48SubActors', 'function v48SubParticles').indexOf('if (!frozen) {') >= 0 && between(d3, 'function v48SubActors', 'function v48SubParticles').indexOf('update(raw, {') >= 0);
  check('dungeon_ui: syncBlockingPause — active 엔진 교체 시 재적용 · setUiPaused 실패는 캐시하지 않고 재시도', ui.indexOf('if (paused === lastUiPaused && engine === lastPauseEngine) return paused;') >= 0 && ui.indexOf('catch (e) { return lastUiPaused; } // 실패는 캐시하지 않고 다음 동기화에서 재시도') >= 0 && ui.indexOf('lastPauseEngine = engine;') >= 0);
}

/* ── 12) DOT HOLD #3 → RECHECK #7993559286 — 400ms 라벨 rect 캐시 무효화 + marker/observer 수명주기(모듈 attach/detach) ── */
{
  const ml = readFileSync(path.join(MG, 'src/dungeon/marker_lifecycle_v49.js'), 'utf8');
  check('d3: invalidateMarkerRects — 라벨(400ms)·블로커(120ms) 캐시 즉시 리셋', d3.indexOf('function invalidateMarkerRects(reason)') >= 0 && d3.indexOf('c.at = -1e9') >= 0 && d3.indexOf('els[i]._mW = 0; els[i]._mH = 0; els[i]._mAt = 0;') >= 0);
  check('d3: text 변경 시 _mW/_mH/_mAt 즉시 초기화', d3.indexOf('if (el.textContent !== txt) { el.textContent = txt; el._mW = 0; el._mH = 0; el._mAt = 0; }') >= 0);
  check('수명주기 모듈: resize · orientationchange · visualViewport · portrait mediaQuery 리스너 + removeEventListener 정리', ml.indexOf("addListener(win, 'resize', () => inv('resize'), { passive: true })") >= 0 && ml.indexOf("addListener(win, 'orientationchange', () => inv('orientationchange'), { passive: true })") >= 0 && ml.indexOf("addListener(win.visualViewport, 'resize', () => inv('safe-area'), { passive: true })") >= 0 && ml.indexOf("win.matchMedia('(orientation: portrait)')") >= 0 && ml.indexOf("addListener(mqO, 'change', () => inv('safe-area'))") >= 0 && ml.indexOf('removeEventListener(type, fn, opts)') >= 0);
  check('수명주기 모듈: MutationObserver observe(root #dungeon subtree) + disconnect() + attributeFilter class/hidden/style', ml.indexOf("mo.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] })") >= 0 && ml.indexOf('mo.disconnect()') >= 0 && ml.indexOf("const rootId = env.rootId || 'dungeon';") >= 0);
  check('수명주기 모듈: 레코드 판정 — childList 신규 노드 · .dg-vlabel class(near) · style pointerEvents(label-vis)만', ml.indexOf("if (r.type === 'childList')") >= 0 && ml.indexOf("(r.attributeName === 'class' && t.classList && t.classList.contains('dg-vlabel')) ? 'near' : 'class'") >= 0 && ml.indexOf("return 'label-vis';") >= 0 && ml.indexOf('if (pe === t._vPrevPE) continue;') >= 0);
  check('d3: ensureMarkerRectInvalidationWatchers — 그룹 싱글톤 attach · observe 범위 rootId dungeon(document.body 아님)', d3.indexOf('V48._markerRectWatchers = MarkerLifecycle.createMarkerWatcherGroup({') >= 0 && d3.indexOf("rootId: 'dungeon',") >= 0 && d3.indexOf('V48._markerRectWatchers.attach();') >= 0 && d3.indexOf('V48._markerRectMO') < 0 && d3.indexOf("const watchSel = V87_MARKER_BLOCKERS + ', .dg-vlabel';") >= 0);
  check('d3: disposeMarkerRectWatchers — leave()·dispose() 에서 명시 해제 + leave 시 캐시 리셋', d3.indexOf('function disposeMarkerRectWatchers()') >= 0 && between(d3, 'function leave() {', 'function debug() {').indexOf('disposeMarkerRectWatchers();') >= 0 && between(d3, 'dispose() {\n      leave();', 'try { if (player.hero)').indexOf('disposeMarkerRectWatchers();') >= 0 && between(d3, 'function leave() {', 'function debug() {').indexOf("invalidateMarkerRects('leave');") >= 0);
  check('d3: v48UpdateMarkers 첫 프레임에 감시 시작 · 외부 훅 invalidateMarkerRects 공개 · QA markerWatchers()', d3.indexOf('ensureMarkerRectInvalidationWatchers();') >= 0 && d3.indexOf('invalidateMarkerRects(reason) { return invalidateMarkerRects(reason || \'manual\'); },') >= 0 && d3.indexOf('markerWatchers() {') >= 0);
  check('ui: 시설 라벨 near 전환 시 즉시 engine.invalidateMarkerRects(\'near\')', ui.indexOf('const nearChanged = el.classList.contains(\'near\') !== near;') >= 0 && ui.indexOf("engine?.invalidateMarkerRects?.('near')") >= 0);
  check('ui: 오버레이 pause observer 도 싱글톤 + 퇴장 시 disconnect(disposeOverlayPauseObserver)', ui.indexOf('pauseObserverCtl = createPauseObserverController({') >= 0 && ui.indexOf('function disposeOverlayPauseObserver()') >= 0 && between(ui, 'export function syncDungeon(state) {', 'if (root.hidden) {').indexOf('disposeOverlayPauseObserver();') >= 0);
}

/* ── 13) 박지훈 님 확정 지시 — 중복 HP/MP 하단 구슬(오브) 제거 ── */
{
  check('HP/MP 구슬 DOM 제거(dgHpOrb · dgMpOrb · dgHpFill · dgMpFill · dgHpNum · dgMpNum)', ui.indexOf('id="dgHpOrb"') < 0 && ui.indexOf('id="dgMpOrb"') < 0 && ui.indexOf('dgHpFill') < 0 && ui.indexOf('dgMpFill') < 0 && ui.indexOf('dgHpNum') < 0 && ui.indexOf('dgMpNum') < 0);
  check('onHud: 구슬 갱신 제거 · 상단 아셀 HP/MP 바(mhud)는 유지 · null 안전', !/els\.hpFill/.test(ui) && !/els\.mpFill/.test(ui) && !/els\.hpNum/.test(ui) && !/els\.mpNum/.test(ui) && ui.indexOf('if (els.mhudHp) els.mhudHp.style.width') >= 0 && ui.indexOf('if (els.mhudMp) els.mhudMp.style.width') >= 0 && ui.indexOf('if (els.mhudHpNum) els.mhudHpNum.textContent') >= 0 && ui.indexOf('if (els.mhudMpNum) els.mhudMpNum.textContent') >= 0);
  check('CSS: 잔여 .dg-orb 숨김 가드(데스크톱·모바일 공통)', /\.dg-orb\{display:none !important;\}/.test(css));
  check('vlabel 가림 목록에서 구슬 선택자 제거 · 상단 HUD 바 요소(id=dgMHudHp/dgMHudMp) 존재', ui.indexOf("'#dgHpOrb', '#dgMpOrb'") < 0 && ui.indexOf("['#dgQuest', '.dg-minimap', '#dgMHud', '#dgParty']") >= 0 && ui.indexOf('id="dgMHudHp"') >= 0 && ui.indexOf('id="dgMHudMp"') >= 0);
}

/* ── 14) 박지훈 님 확정 + DOT P0 UX #7993590242 — 상단 HP/MP 바(.dg-mhud) 데스크톱에서도 항상 표시 · 겹침 0 ── */
{
  const rect = (l, t, r, b) => ({ l, t, r, b });
  const overlap = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
  check('CSS: .dg-mhud display:none 규칙 제거(데스크톱·모바일 공통 표시)', !/\.dg-mhud\{[^}]*display\s*:\s*none/.test(css));
  const baseM = /\.dg-mhud\{position:absolute; left:calc\((\d+)px \+ env\(safe-area-inset-left,0px\)\); top:calc\((\d+)px \+ env\(safe-area-inset-top,0px\)\); z-index:14; display:flex; align-items:center; gap:5px; width:(\d+)px; pointer-events:none;\}/.exec(css);
  check('CSS 데스크톱 기본 .dg-mhud: display:flex · left 12 · top 48 · width 206', !!baseM && baseM[1] === '12' && baseM[2] === '48' && baseM[3] === '206');
  const mobM = /@media \(max-width: 960px\), \(max-height: 560px\), \(pointer: coarse\)\{\n  \/\* ── 좌상단: 영웅 초상화 \+ 레벨 \+ HP\/MP\/XP 바 \(모바일\/터치\) ── \*\/\n  \.dg-mhud\{position:absolute; left:calc\((\d+)px \+ env\(safe-area-inset-left,0px\)\); top:calc\((\d+)px \+ env\(safe-area-inset-top,0px\)\); z-index:14; display:flex;/.exec(css);
  check('CSS 모바일 .dg-mhud: display:flex 유지 · left 6 · top 4', !!mobM && mobM[1] === '6' && mobM[2] === '4');
  check('CSS: 상단 HUD 내부 요소(초상화·HP/MP·XP 바)가 모바일 밖 전역에서도 정의됨', /^\.dg-mhud-frame\{/m.test(css) && /^\.dg-mhud-bars\{/m.test(css) && /^\.dg-mhud-hp u\{/m.test(css) && /^\.dg-mhud-xp u\{/m.test(css));
  const tbPad = /#dungeon \.dg-topbar\{ padding: calc\((\d+)px \+ env\(safe-area-inset-top,0px\)\) calc\(12px \+ env\(safe-area-inset-right,0px\)\) (\d+)px calc\(12px \+ env\(safe-area-inset-left,0px\)\);/.exec(css);
  const zoneH = Number((/#dungeon \.dg-topbar \.dg-zone\{ position:relative; height:(\d+)px;/.exec(css) || [])[1]);
  check('데스크톱 상단바 높이(3+36+3=42) < mhud top 48 (간격 ≥6)', !!tbPad && +tbPad[1] === 3 && +tbPad[2] === 3 && zoneH === 36 && (3 + zoneH + 3) <= 48 - 6);
  const partyBase = /\.dg-party\{position:absolute; left:(\d+)px; top:(\d+)px; z-index:9; display:flex; flex-direction:column; gap:5px; width:(\d+)px;\}/.exec(css);
  const partySafe = css.indexOf('.dg-party{left: calc(8px + env(safe-area-inset-left, 0px)); top: calc(108px + env(safe-area-inset-top, 0px));}') >= 0;
  const tutBase = /\.dg-tut\{position:absolute; left:calc\((\d+)px \+ env\(safe-area-inset-left, 0px\)\); top:calc\((\d+)px \+ env\(safe-area-inset-top, 0px\)\); bottom:auto; z-index:15; display:block; width:min\(236px, 27vw\);/.exec(css);
  check('CSS 데스크톱: 파티 top 108(left 8·width 132) · safe-area 규칙도 108', !!partyBase && partyBase[1] === '8' && partyBase[2] === '108' && partyBase[3] === '132' && partySafe);
  check('CSS 데스크톱: 초코 가이드 left 148 · top 108 (파티 오른쪽·mhud 아래)', !!tutBase && tutBase[1] === '148' && tutBase[2] === '108');

  const W = 1440, H = 900;
  const mh = rect(12, 48, 12 + 206, 48 + 48);
  const boxes = {
    topbar: rect(0, 0, W, 42),
    mhud: mh,
    party: rect(8, 108, 8 + 132, 108 + 152),
    tut: rect(148, 108, 148 + 236, 108 + 140),
    minimap: rect(W - 10 - 118, 44, W - 10, 44 + 118),
    quest: rect(W - 10 - 190, 158, W - 10, 158 + 120),
    bossbar: rect(W / 2 - 215, 44, W / 2 + 215, 44 + 60),
    targetbar: rect(W / 2 - 145, 46, W / 2 + 145, 46 + 40),
  };
  const pairs = [['mhud','topbar'],['mhud','party'],['mhud','tut'],['mhud','minimap'],['mhud','quest'],['mhud','bossbar'],['mhud','targetbar'],['party','tut'],['party','topbar'],['tut','topbar'],['tut','minimap'],['tut','quest'],['tut','bossbar'],['tut','targetbar'],['party','minimap']];
  const hits = pairs.filter(([a, b]) => overlap(boxes[a], boxes[b]) > 0);
  check('데스크톱 1440×900: mhud · 상단바 · 파티 · 가이드 · 미니맵 · 퀘스트 · 보스/대상 바 겹침 0' + (hits.length ? ' (' + hits.map((p) => p.join('↔')).join(',') + ')' : ''), hits.length === 0);
  check('데스크톱: mhud 화면 안 · topbar 아래 6px 간격', mh.r <= W && mh.b <= H && (mh.t - boxes.topbar.b) >= 6);

  const MW = 844;
  const mmh = rect(6, 4, 6 + 206, 4 + 48);
  const mob = {
    topbarButtons: rect(218, 2, MW - 6, 2 + 25),
    mhud: mmh,
    party: rect(6, 54, 6 + 112, 54 + 120),
    minimap: rect(MW - 4 - 66, 26, MW - 4, 26 + 66),
    questChip: rect(MW / 2 - 70, 31, MW / 2 + 70, 31 + 20),
    skillbar: rect(MW - 236, 390 - 150, MW, 390),
    joy: rect(10, 390 - 10 - 128, 10 + 128, 390 - 10),
  };
  const mpairs = [['mhud','topbarButtons'],['mhud','party'],['mhud','minimap'],['mhud','questChip'],['mhud','skillbar'],['mhud','joy'],['party','minimap'],['questChip','minimap']];
  const mhits = mpairs.filter(([a, b]) => overlap(mob[a], mob[b]) > 0);
  check('모바일 844×390: mhud(좌상단) · 상단바 버튼(218px~) · 파티(54px) · 미니맵 · 퀘스트 칩 · 스킬 · 조이스틱 겹침 0' + (mhits.length ? ' (' + mhits.map((p) => p.join('↔')).join(',') + ')' : ''), mhits.length === 0);
  check('모바일: mhud 우단 212 < 상단바 좌측 여백 218 · mhud 하단 52 < 파티 top 54', mmh.r < 218 && mmh.b < mob.party.t);
  check('CSS 모바일 상단바 좌측 여백 218px · 파티 top 54px 유지', /#dungeon \.dg-topbar \{\s*padding: calc\(2px \+ env\(safe-area-inset-top, 0px\)\) calc\(6px \+ env\(safe-area-inset-right, 0px\)\) 2px calc\(218px \+ env\(safe-area-inset-left, 0px\)\);/.test(css) && /\.dg-party\{ top:calc\(54px \+ env\(safe-area-inset-top,0px\)\); \}/.test(css));
}

/* ── 15) DOT RECHECK #7993559286 — marker/observer 수명주기: 100회 enter/leave 누수 0 단위 테스트 ── */
{
  function fakeEnv() {
    let liveListeners = 0, liveObservers = 0;
    const listenerLog = [];
    const target = (name) => ({
      name,
      addEventListener(type, fn) { liveListeners += 1; listenerLog.push({ name, type, fn }); },
      removeEventListener(type, fn) { const i = listenerLog.findIndex((x) => x.name === name && x.type === type && x.fn === fn); if (i >= 0) { listenerLog.splice(i, 1); liveListeners -= 1; } },
    });
    const win = target('window');
    win.visualViewport = target('visualViewport');
    const mq = target('matchMedia:portrait');
    win.matchMedia = (q) => (/portrait/.test(q) ? mq : null);
    const root = { id: 'dungeon', tagName: 'DIV', nodeType: 1, matches: () => false, querySelector: () => null };
    const body = { id: 'body', tagName: 'BODY', nodeType: 1 };
    const nodes = {};
    for (const id of ['dgModal', 'dgCutscene', 'dgDrawer', 'sheet', 'a1v48Modal', 'a1v48Cut']) nodes[id] = { id, hidden: true };
    const doc = { body, getElementById: (id) => (id === 'dungeon' ? root : nodes[id] || null) };
    const observers = [];
    class FakeMO {
      constructor(cb) { this.cb = cb; this.active = false; this.target = null; this.disconnectCalls = 0; this.observeCalls = 0; observers.push(this); }
      observe(t, o) { this.target = t; this.options = o; this.observeCalls += 1; if (!this.active) { this.active = true; liveObservers += 1; } }
      disconnect() { if (this.active) { this.active = false; liveObservers -= 1; } this.disconnectCalls += 1; }
    }
    return { win, doc, root, body, nodes, FakeMO, observers, listenerLog, stats: () => ({ liveListeners, liveObservers }), fire: (name, type) => { for (const l of listenerLog.filter((x) => x.name === name && x.type === type)) l.fn(); } };
  }

  // (a) marker watcher group — 싱글톤 attach · detach · 100회 enter/leave 누수 0 · observer 범위 #dungeon 축소
  {
    const env = fakeEnv();
    const invalid = [];
    const g = Lifecycle.createMarkerWatcherGroup({ win: env.win, doc: env.doc, MutationObserverCtor: env.FakeMO, invalidate: (why) => invalid.push(why), watchSel: '#a1v48Chip, .dg-mhud, .dg-vlabel', rootId: 'dungeon' });
    g.attach();
    check('attach: 리스너 4개(window resize·orientationchange·visualViewport·portrait MQ) + observer 1', g.listenerCount === 4 && g.observerActive === true && g.liveCount === 5 && env.stats().liveListeners === 4 && env.stats().liveObservers === 1);
    check('observer 범위 = document.body 아님 · #dungeon 루트 subtree (축소)', env.observers.length === 1 && env.observers[0].target === env.root && env.observers[0].options.subtree === true && env.observers[0].options.attributeFilter.join(',') === 'class,hidden,style' && env.observers[0].options.childList === true);
    g.attach(); g.attach();
    check('attach 싱글톤: 중복 attach 0 (리스너 4·observer 1 유지 · attachCount 1)', g.attachCount === 1 && g.listenerCount === 4 && env.stats().liveListeners === 4 && env.stats().liveObservers === 1);
    env.fire('window', 'resize'); env.fire('window', 'orientationchange'); env.fire('visualViewport', 'resize'); env.fire('matchMedia:portrait', 'change');
    check('리스너 → 즉시 무효화 사유(resize/orientationchange/safe-area×2)', invalid.join(',') === 'resize,orientationchange,safe-area,safe-area');
    g.detach();
    check('detach: 리스너 전부 removeEventListener · observer.disconnect → live 0', g.listenerCount === 0 && g.observerActive === false && g.liveCount === 0 && env.stats().liveListeners === 0 && env.stats().liveObservers === 0 && env.observers[0].disconnectCalls >= 1);
    g.detach();
    check('detach 멱등: 중복 detach 0', g.detachCount === 1);
    let peak = 0, leaked = 0;
    for (let i = 0; i < 100; i += 1) {
      g.attach();
      if (g.liveCount > peak) peak = g.liveCount;
      if (g.liveCount !== 5) leaked += 1;
      g.detach();
      if (g.liveCount !== 0 || env.stats().liveListeners !== 0 || env.stats().liveObservers !== 0) leaked += 1;
    }
    check('100회 enter/leave: 매 주기 live 5→0 · 누수 0 · 최대 live 5 · attach/detach 101/101', leaked === 0 && peak === 5 && g.attachCount === 101 && g.detachCount === 101 && env.stats().liveListeners === 0 && env.stats().liveObservers === 0);
  }

  // (b) classifyMarkerMutations — childList 신규 노드 · .dg-vlabel class(near) · style pointerEvents(label-vis)만
  {
    const label = { nodeType: 1, classList: { contains: (c) => c === 'dg-vlabel' }, style: { pointerEvents: '' }, matches: (s) => s.indexOf('.dg-vlabel') >= 0, _vPrevPE: '' };
    check('classify: .dg-vlabel class 변경 → near', Lifecycle.classifyMarkerMutations([{ type: 'attributes', attributeName: 'class', target: label }], '.dg-mhud, .dg-vlabel') === 'near');
    check('classify: .dg-vlabel style(transform) 변화는 pointerEvents 동일 → 무시', Lifecycle.classifyMarkerMutations([{ type: 'attributes', attributeName: 'style', target: label }], '.dg-mhud, .dg-vlabel') === '');
    label.style.pointerEvents = 'none';
    check('classify: .dg-vlabel pointerEvents 표시 전환 → label-vis', Lifecycle.classifyMarkerMutations([{ type: 'attributes', attributeName: 'style', target: label }], '.dg-mhud, .dg-vlabel') === 'label-vis');
    const hud = { nodeType: 1, classList: { contains: () => false }, matches: (s) => s.indexOf('.dg-mhud') >= 0 };
    check('classify: HUD .dg-mhud class/hidden 변경 → class', Lifecycle.classifyMarkerMutations([{ type: 'attributes', attributeName: 'class', target: hud }], '.dg-mhud, .dg-vlabel') === 'class' && Lifecycle.classifyMarkerMutations([{ type: 'attributes', attributeName: 'hidden', target: hud }], '.dg-mhud, .dg-vlabel') === 'class');
    const added = { nodeType: 1, matches: (s) => s.indexOf('#dgQuest') >= 0, querySelector: () => null };
    check('classify: childList 신규 HUD 노드 → class, 무관 노드 → 무시', Lifecycle.classifyMarkerMutations([{ type: 'childList', addedNodes: [added] }], '#dgQuest, .dg-vlabel') === 'class' && Lifecycle.classifyMarkerMutations([{ type: 'childList', addedNodes: [{ nodeType: 1, matches: () => false, querySelector: () => null }] }], '#dgQuest, .dg-vlabel') === '');
  }

  // (c) pause observer controller — 6개 오버레이 싱글톤 · dispose disconnect · 100회 enter/leave 누수 0
  {
    const env = fakeEnv();
    const changes = [];
    const ids = ['dgModal', 'dgCutscene', 'dgDrawer', 'sheet', 'a1v48Modal', 'a1v48Cut'];
    const ctl = Lifecycle.createPauseObserverController({ doc: env.doc, MutationObserverCtor: env.FakeMO, onChange: () => changes.push(1), ids });
    ctl.ensure(); ctl.ensure(); ctl.ensure();
    check('ensure: observer 1개 · 6개 노드 각 1회 observe(중복 0) · live 1', ctl.observerActive === true && ctl.observeAdds === 6 && ctl.observedCount === 6 && env.observers.length === 1 && env.observers[0].observeCalls === 6 && env.stats().liveObservers === 1);
    env.observers[0].cb([{ type: 'attributes' }]);
    check('observer 콜백 → onChange 즉시 호출', changes.length === 1);
    ctl.dispose();
    check('dispose: disconnect · observed 0 · live 0', ctl.observerActive === false && ctl.observedCount === 0 && env.stats().liveObservers === 0 && ctl.liveCount === 0);
    let peak = 0, leaked = 0;
    for (let i = 0; i < 100; i += 1) {
      ctl.ensure();
      if (ctl.liveCount > peak) peak = ctl.liveCount;
      ctl.dispose();
      if (ctl.liveCount !== 0 || env.stats().liveObservers !== 0) leaked += 1;
    }
    check('100회 enter/leave: 오버레이 observer 누수 0 · 최대 1 · observeAdds 6+600 · dispose 101', leaked === 0 && peak === 1 && ctl.observeAdds === 606 && ctl.disposeCount === 101 && env.stats().liveObservers === 0);
  }

  // (d) 정적 블로커 캐시 vs 동적 .dg-vlabel 분리 — 움직이는 라벨은 120ms 캐시에 들어가지 않는다
  {
    const staticFn = between(d3, 'function v87CollectMarkerBlockers() {', 'function v87CollectDynamicLabelBlockers() {');
    const dynFn = between(d3, 'function v87CollectDynamicLabelBlockers() {', 'function invalidateMarkerRects(reason) {');
    const upd = between(d3, 'function v48UpdateMarkers(w, h) {', 'function v48UpdateRadar(');
    check('v87CollectMarkerBlockers: 정적 HUD 블로커만 캐시(120ms) — .dg-vlabel 선택자 없음', staticFn.indexOf('querySelectorAll(V87_MARKER_BLOCKERS)') >= 0 && staticFn.indexOf("querySelectorAll('.dg-vlabel')") < 0 && staticFn.indexOf('V87_BLOCKER_CACHE_MS') >= 0);
    check('v87CollectDynamicLabelBlockers: .dg-vlabel 매 프레임 실측 — 캐시(at/캐시 조회) 없음', dynFn.indexOf("querySelectorAll('.dg-vlabel')") >= 0 && dynFn.indexOf('cache.at') < 0 && dynFn.indexOf('V87_BLOCKER_CACHE_MS') < 0);
    check('v48UpdateMarkers: 캐시 복사본 + 이번 프레임 라벨 rect 합류', upd.indexOf('const blockers = v87CollectMarkerBlockers().slice();') >= 0 && upd.indexOf('v87CollectDynamicLabelBlockers();') >= 0 && upd.indexOf('blockers.push(dynLabels[di]);') >= 0);
  }
}

/* ── 16) ?v=89 후속 — 모바일 물약 벨트(Z/X/C/V) 숨김 · 중복 원형 몹 레이더(.dg-v48-radar) 숨김 ── */
{
  // 16-1) .dg-belt — 박지훈 님 지시 "폰에선 지워". 모바일/터치 미디어쿼리에서만 display:none !important, PC(fine pointer)는 기존대로 표시.
  const beltHideIdx = css.indexOf('.dg-belt { display: none !important; }');
  const beltHideMq = beltHideIdx >= 0 ? css.lastIndexOf('@media', beltHideIdx) : -1;
  const beltHideHead = beltHideMq >= 0 ? css.slice(beltHideMq, css.indexOf('{', beltHideMq)) : '';
  check('모바일 .dg-belt 숨김 규칙(display:none !important)', beltHideIdx >= 0);
  check('벨트 숨김은 모바일/터치 미디어쿼리 안(<=960px · max-height 560px · coarse)', beltHideHead.includes('(max-width: 960px)') && beltHideHead.includes('(max-height: 560px)') && beltHideHead.includes('(pointer: coarse)'));
  check('PC 기본 .dg-belt 은 display:flex 유지(모바일 밖에서 숨김 0)', /^\.dg-belt\{position:absolute;[^}]*display:flex;/m.test(css) && !/^\.dg-belt\{[^}]*display\s*:\s*none/m.test(css.slice(0, Math.max(0, beltHideMq))));
  check('벨트 JS null 안전(els.belt 없으면 return · hidden 토글 유지)', ui.indexOf('function renderBelt(st, h) {\n  if (!els.belt) return;') >= 0 && ui.indexOf('els.belt.hidden = !inDungeon;') >= 0);
  check('벨트 JS: 숨겨진 벨트는 마커 블로커에서 자동 제외(display:none 스킵)', d3.indexOf("if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;") >= 0 && d3.indexOf("const V87_MARKER_BLOCKERS = '#a1v48Chip, #dgQuest, .dg-minimap, .dg-mhud, .dg-party, .dg-tut, .dg-vact, .dg-interact, .dg-belt, .dg-topbar';") >= 0);

  // 16-2) .dg-v48-radar — 우상단 미니맵(#dgMinimap)과 중복되는 2번째 원형 몹 레이더. 모바일에서만 숨김(PC 는 유지).
  const radarHideIdx = css.indexOf('#dungeon .dg-v48-radar { display: none !important; }');
  const radarHideMq = radarHideIdx >= 0 ? css.lastIndexOf('@media', radarHideIdx) : -1;
  const radarHideHead = radarHideMq >= 0 ? css.slice(radarHideMq, css.indexOf('{', radarHideMq)) : '';
  check('모바일 .dg-v48-radar 숨김 규칙(display:none !important)', radarHideIdx >= 0);
  check('레이더 숨김은 모바일/터치 미디어쿼리 안(<=960px · max-height 560px · coarse)', radarHideHead.includes('(max-width: 960px)') && radarHideHead.includes('(max-height: 560px)') && radarHideHead.includes('(pointer: coarse)'));
  check('레이더 정체: createMinimapRadar → canvas.dg-v48-radar 240×240 · 표시 112×112(우 8 · 상 128, 모바일 티어)', d3.indexOf('V48.radar = SpatialUiV48.createMinimapRadar({ capacity: 128, rangeMeters: 40, updateHz: 10, radiusPx: MOBILE_TIER ? 46 : 56 });') >= 0 && d3.indexOf("rc.className = 'dg-v48-radar'; rc.width = 240; rc.height = 240;") >= 0 && d3.indexOf("'px;width:112px;height:112px;pointer-events:none;z-index:7;border-radius:50%;background:rgba(8,10,16,.58);border:1px solid rgba(150,128,82,.55);opacity:.94;'") >= 0 && d3.indexOf("'position:absolute;right:' + (MOBILE_TIER ? 8 : 12) + 'px;top:' + (MOBILE_TIER ? 128 : 168) + 'px;") >= 0);
  check('레이더 JS: 모바일 판정 = CSS 와 같은 미디어쿼리 · wantHide(마을) || 모바일', d3.indexOf('function v89IsMobileRadarHidden()') >= 0 && d3.indexOf("window.matchMedia('(max-width: 960px), (max-height: 560px), (pointer: coarse)').matches") >= 0 && d3.indexOf('const wantHide = !!(cfg && cfg.isVillage) || v89IsMobileRadarHidden();') >= 0);
  check('레이더 JS null 안전: radarEl 없어도 숨김 판정 후 early return · 숨김 중 2D 페인트 생략', d3.indexOf('if (V48.radarEl) {\n        const disp = wantHide ?') >= 0 && between(d3, 'function v48UpdateRadar(', 'function v48ResetFloor').indexOf('if (wantHide) return;') >= 0 && between(d3, 'function v48UpdateRadar(', 'function v48ResetFloor').indexOf('if (V48.radarEl.style.display !== disp) V48.radarEl.style.display = disp;') >= 0);
  check('중복 근거: 미니맵(#dgMinimap)이 이미 적·플레이어를 표시한다', ui.indexOf('for (const e of h.minimap.enemies) {') >= 0 && ui.indexOf('// 플레이어 — 방향 화살표') >= 0 && ui.indexOf('id="dgMinimap"') >= 0);
}

/* ── 17) ?v=89 후속 보완 (DOT HOLD #7995000844) — 모바일 HUD 벨트 숨김은 유지, 모험→벨트 터치 [사용]으로 산 물약 1탭 사용 ── */
{
  // 17-1) HUD .dg-belt 숨김 유지(모바일/터치) + PC 유지
  const beltHideIdx = css.indexOf('.dg-belt { display: none !important; }');
  const beltHideMq = beltHideIdx >= 0 ? css.lastIndexOf('@media', beltHideIdx) : -1;
  const beltHideHead = beltHideMq >= 0 ? css.slice(beltHideMq, css.indexOf('{', beltHideMq)) : '';
  check('HUD .dg-belt 모바일 숨김 유지 — 모바일/터치 미디어쿼리 안 display:none !important', beltHideIdx >= 0 && beltHideHead.includes('(max-width: 960px)') && beltHideHead.includes('(max-height: 560px)') && beltHideHead.includes('(pointer: coarse)'));
  check('PC .dg-belt display:flex 유지 + HUD 4칸 belt-use 마크업·키 Z/X/C/V 그대로', /^\.dg-belt\{position:absolute;[^}]*display:flex;/m.test(css.slice(0, Math.max(0, beltHideMq))) && ui.indexOf('class="dg-belt-slot ${b ? \'\' : \'empty\'}" data-dg-act="belt-use" data-slot="${i}"') >= 0 && d3.indexOf("if (code === 'KeyZ') onIntent({ type: 'GUILD_BELT_USE', hotkey: '1' });") >= 0 && d3.indexOf("else if (code === 'KeyX') onIntent({ type: 'GUILD_BELT_USE', hotkey: '2' });") >= 0 && d3.indexOf("else if (code === 'KeyC') onIntent({ type: 'GUILD_BELT_USE', hotkey: '3' });") >= 0 && d3.indexOf("else if (code === 'KeyV') onIntent({ type: 'GUILD_BELT_USE', hotkey: '4' });") >= 0);

  // 17-2) 모험 → 벨트 드로어: 보유 슬롯마다 터치 [사용] 버튼 (data-dg-act='belt-use' · data-slot)
  const drawerBelt = between(ui, '/* 9) 벨트·타운 포탈 */', 'const stockBtns =');
  check('드로어 벨트: 보유 슬롯에 data-dg-act="belt-use" data-slot [사용] 버튼 · 빈 슬롯은 비면 표시', drawerBelt.indexOf('if (!b) return `<span class="dg-orb-pill">${i + 1}: 비면</span>`;') >= 0 && drawerBelt.indexOf('class="dg-btn primary dg-belt-use" data-dg-act="belt-use" data-slot="${i}" data-belt-src="drawer"') >= 0 && drawerBelt.indexOf('>사용</button></span>') >= 0);
  check('드로어 [사용] 버튼: 던전 floor>=1 · 승패 전에만 활성(그 외 disabled) — fsm can()과 동일', drawerBelt.indexOf("const canBeltUse = st.phase === 'DUNGEON' && !!ar && ar.floor >= 1 && !ar.victory && !ar.defeated;") >= 0 && drawerBelt.indexOf("${canBeltUse ? '' : 'disabled'}") >= 0);
  check('fsm can(GUILD_BELT_USE): DUNGEON · floor>=1 · !victory · !defeated', between(fsmSrc, "case 'GUILD_BELT_USE': {", "case 'GUILD_TOWN_PORTAL': {").indexOf("state.phase !== 'DUNGEON' || !run || run.floor < 1") >= 0);
  check('belt-use 액션은 GUILD_BELT_USE slot 하나만 디스패치(이중 발사 없음)', ui.indexOf("case 'belt-use': env.dispatch({ type: 'GUILD_BELT_USE', slot: Number(data.slot) }); break;") >= 0);
  check('터치 1탭 1회 발사 가드: touchend preventDefault + 500ms 고스트 click 무시', ui.indexOf('if (tapNow() - lastTouchTapAt < 500) return;') >= 0 && ui.indexOf("lastTouchTapAt = tapNow();\n    if (e.cancelable) e.preventDefault(); // iOS 고스트 click 억제(위 500ms 무시와 이중 방어)\n    activateFrom(t);") >= 0);
  check('CSS: 드로어 [사용] 터치 크기 40px 이상(모바일/터치) + pill 레이아웃', css.indexOf('.dg-orb-pill.dg-belt-pill{display:inline-flex;') >= 0 && css.indexOf('.dg-belt-use { min-height: 40px; min-width: 64px; padding: 0 14px; font-size: 11.5px; }') >= 0);

  // 17-3) 기능(fsm reduce): 폰 터치 [사용](slot 0..2)으로 활력·상급 치유·마나 물약 1개씩만 소모 · 중복 차감 0
  const B = JSON.parse(readFileSync(path.join(MG, 'data/balance.json'), 'utf8'));
  const C = JSON.parse(readFileSync(path.join(MG, 'data/content.json'), 'utf8'));
  const ctx = { B: B._, C };
  let st = createInitialState(777, ctx);
  let rr = reduceFsm(st, { type: 'START_GAME' }, ctx);
  rr = reduceFsm(rr.state, { type: 'ENTER_DUNGEON', village: true }, ctx);
  st = rr.state; st.silver = 300;
  rr = reduceFsm(st, { type: 'GUILD_BELT_STOCK', potionId: 'rejuvenation', count: 2 }, ctx);
  st = rr.state;
  const s0ok = rr.ok && st.rpg.guild.portalBelt.belt[0].potionId === 'rejuvenation' && st.rpg.guild.portalBelt.belt[0].count === 2;
  rr = reduceFsm(st, { type: 'GUILD_BELT_STOCK', potionId: 'greater_healing', count: 2 }, ctx);
  st = rr.state;
  rr = reduceFsm(st, { type: 'GUILD_BELT_STOCK', potionId: 'mana', count: 2 }, ctx);
  st = rr.state;
  check('충전: 슬롯 0 활력×2 · 슬롯 1 상급 치유×2 · 슬롯 2 마나×2', s0ok && st.rpg.guild.portalBelt.belt[1].count === 2 && st.rpg.guild.portalBelt.belt[2].count === 2);
  rr = reduceFsm(st, { type: 'DUNGEON_WARP', floor: 1 }, ctx);
  check('1층 던전 — 드로어 [사용] 버튼 활성 조건(phase DUNGEON · floor 1)', rr.ok && rr.state.phase === 'DUNGEON' && rr.state.rpg.dungeon.activeRun.floor === 1);
  st = rr.state;

  rr = reduceFsm(st, { type: 'GUILD_BELT_USE', slot: 0 }, ctx);
  const eff0 = (rr.effects || []).filter((e) => e.type === 'GUILD_BELT_EFFECT');
  check('터치 1회 = 활력 물약 1개만 소모(×2→×1) · HP+120/MP+60 효과 1회 · potionsUsed 1', rr.ok && rr.state.rpg.guild.portalBelt.belt[0].count === 1 && eff0.length === 1 && eff0[0].potionId === 'rejuvenation' && eff0[0].hp === 120 && eff0[0].mp === 60 && eff0[0].remaining === 1 && rr.state.rpg.dungeon.activeRun.potionsUsed === 1);
  st = rr.state;
  rr = reduceFsm(st, { type: 'GUILD_BELT_USE', slot: 1 }, ctx);
  const eff1 = (rr.effects || []).filter((e) => e.type === 'GUILD_BELT_EFFECT');
  check('터치 1회 = 상급 치유 물약 1개만 소모(×2→×1) · HP+220', rr.ok && rr.state.rpg.guild.portalBelt.belt[1].count === 1 && eff1.length === 1 && eff1[0].hp === 220 && eff1[0].mp === 0);
  st = rr.state;
  rr = reduceFsm(st, { type: 'GUILD_BELT_USE', slot: 2 }, ctx);
  const eff2 = (rr.effects || []).filter((e) => e.type === 'GUILD_BELT_EFFECT');
  check('터치 1회 = 마나 물약 1개만 소모(×2→×1) · MP+80', rr.ok && rr.state.rpg.guild.portalBelt.belt[2].count === 1 && eff2.length === 1 && eff2[0].hp === 0 && eff2[0].mp === 80);
  st = rr.state;

  // 중복 차감 없음 — consumeId 멱등 + 매 [사용]마다 새 seq/consumeId로 정확히 1개만 차감
  const probe = TownPortalBelt.consumePotion(st.rpg.guild.portalBelt, { slot: 0, consumeId: 'dup-probe' });
  const dup = TownPortalBelt.consumePotion(probe.state, { slot: 0, consumeId: 'dup-probe' });
  check('consumeId 멱등: 같은 소모 키 재실행은 duplicate_consume 거부(추가 차감 0)', probe.ok && probe.remaining === 0 && dup.ok === false && dup.reason === 'duplicate_consume' && dup.state.belt[0] === null);
  const txBefore = (st.rpg.guild.seq4 && st.rpg.guild.seq4.tx) || 0;
  rr = reduceFsm(st, { type: 'GUILD_BELT_USE', slot: 0 }, ctx);
  check('다음 [사용] = 새 consumeId(seq tx+1) · ×1→빈 슬롯 1개만 차감 · potionsUsed 4', rr.ok && rr.state.rpg.guild.seq4.tx === txBefore + 1 && rr.state.rpg.guild.portalBelt.belt[0] === null && rr.state.rpg.dungeon.activeRun.potionsUsed === 4);
  st = rr.state;
  const emptyUse = reduceFsm(st, { type: 'GUILD_BELT_USE', slot: 0 }, ctx);
  check('빈 슬롯 [사용]은 거부 — 다른 슬롯 잔여 물약 무영향', emptyUse.ok === false && emptyUse.state.rpg.guild.portalBelt.belt[1].count === 1 && emptyUse.state.rpg.guild.portalBelt.belt[2].count === 1);

  // 거점(floor 0)에서는 [사용] 거부(드로어 버튼 disabled) · PC 키보드(hotkey) 경로는 그대로
  const vv = reduceFsm(st, { type: 'DUNGEON_TO_VILLAGE' }, ctx);
  const vUse = reduceFsm(vv.state, { type: 'GUILD_BELT_USE', slot: 1 }, ctx);
  check('거점(floor 0) [사용] 거부 · 잔여 물약 보존', vv.ok && vUse.ok === false && vUse.state.rpg.guild.portalBelt.belt[1].count === 1);
  const pc = reduceFsm(vv.state, { type: 'DUNGEON_WARP', floor: 1 }, ctx).state;
  const kUse = reduceFsm(pc, { type: 'GUILD_BELT_USE', hotkey: '2' }, ctx);
  check('PC 단축키 경로(hotkey "2" → 슬롯 1) 그대로 동작 — 상급 치유 ×1→빈 슬롯', kUse.ok && kUse.state.rpg.guild.portalBelt.belt[1] === null && (kUse.effects || []).some((e) => e.type === 'GUILD_BELT_EFFECT' && e.hp === 220));
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
