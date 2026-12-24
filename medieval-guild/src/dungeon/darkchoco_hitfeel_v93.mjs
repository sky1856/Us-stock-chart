/* darkchoco_hitfeel_v93.mjs — 《다크 솔트》 v93 「타격감 혁명(Hit-feel) + 원테이크 시네마틱 진입·보스 레터박스」
 * ════════════════════════════════════════════════════════════════════════════
 * 박지훈 님 승인(2026-12-24): 《다크 솔트》를 혁신적으로 끌어올리는 1·2번 —
 *   ① 타격감 혁명(Hit-feel)  ② 원테이크 시네마틱 진입(검은 화면 즉시 컷 최소화)
 *
 * 이미 본편에 있는 자산(중복 없이 확장·고도화):
 *   · 히트스톱/마이크로 쉐이크 코어(darkchoco_combat_feel_v48.js) — 방향성 스프링 쉐이크는
 *     v48 의 createMicroShake 를 그대로 재사용하고, 히트스톱만 v93 구간표(일반 18~26ms ·
 *     강공격/스킬 32~48ms · 크리티컬 55~75ms)와 중첩 쿨다운·크리티컬 마이크로 슬로우로 확장한다.
 *   · 기존 액터 피격 발광(en.flash / a3dBaseEmissive)과 공존 — v93 HitFlashBank 는 재질별 원본
 *     emissive/emissiveIntensity 를 따로 보관해 100% 복원을 보장하고, 액터 기본값(userData.a3dBase*)이
 *     있으면 그것을 정본 원본으로 삼는다.
 *   · 기존 공간 SFX(v48Sfx)·타격음(onSfx)·검기 트레일(V47.trail)·스파크(V47.sparks)는 본편이
 *     단일 호출로 유지한다 — 이 모듈은 소리를 내지 않는다(중복 실행 0).
 *
 *  ■ ① createHitFeelV93(THREE, opts)
 *    · 히트스톱: 일반 light 18~26ms · 강공격/스킬 heavy 32~48ms · 보스 boss 40~48ms · 크리티컬 crit 55~75ms.
 *      본편(dungeon3d.js)은 전투 시계(플레이어 이동·적 AI·쿨다운·판정 dt)와 카메라(cameraDt)·HUD(hudDt)·
 *      오디오를 실경과로 그대로 진행하고, 캐릭터 애니메이션(animDt → animStep/animTime)과 파티클·VFX
 *      (particleDt → vfxStep)만 잠시 정지한다(기존 밸런스 변경 없음 · 연출만 정지).
 *      중첩 쿨다운(cooldownMs 70): 같은/약한 타격의 연타는 남은 동결을 연장하지 않고(가산 금지 · max 병합),
 *      마지막 적용 등급은 remainingMs 가 0 이 돼도 실제 쿨다운(70ms) 경과까지 보존해 같은/약한 등급은
 *      쿨다운 안에서 거절하고, 더 강한 등급(crit 등)만 상향 병합한다. 전체 상한 75ms.
 *      resetFx() 는 잔여 히트스톱·슬로우·셰이크·플래시·링과 함께 마지막 적용 시각(lastAppliedAtMs)까지 초기화.
 *    · 크리티컬 마이크로 슬로우: 히트스톱이 끝난 뒤 0.35× · 90ms(실경과) — animDt 만 0.35 배율.
 *      히트스톱이 실제 적용된 크리티컬에만 발동하고, 슬로우가 남아 있거나 재무장 간격
 *      (slowCooldownMs 250ms 실경과) 안에는 재무장하지 않는다 — 지속 크리티컬 연타로 슬로우가 영구화되지 않음.
 *    · 방향성 미세 카메라 셰이크: v48 createMicroShake 재사용, 공격 방향/강도 감쇠 스프링.
 *      prefers-reduced-motion 이면 셰이크·슬로우를 끈다(어지럼 방지).
 *    · 피격 플래시(Hit Flash): 적 재질 emissive 를 웜-화이트(crit)/엠버(일반)로 짧게 물들이고
 *      저장해 둔 원래 emissive 채널(origR/G/B 부동소수)을 setRGB 로 그대로 복원한다(8bit 양자화 없음 ·
 *      a3dBase 정본도 동일) + emissiveIntensity 100% 복원(파괴/층 이동/처치 시 즉시 복원).
 *      재질당 슬롯 1개 재사용(할당 최소) · 이미 켜진 플래시는 원본을 덮어쓰지 않는다.
 *      비활성 슬롯을 다시 쓸 때는 peak 를 현재 등급 값으로 재설정한다(이전 활성의 peak 잔상 0 ·
 *      active 중 재타격에만 max 병합).
 *    · 임팩트 링 풀: 크리티컬/강타 순간 재사용 링(최대 5개 · 지오메트리 1개 공유, 드로우콜 폭증 금지).
 *    · 계측: debug()/stats() — hitstop · shake · flash · rings · hits 횟수/상한/복원 카운트.
 *
 *  ■ ② 원테이크 시네마틱 진입 · 보스 레터박스
 *    · createEntryCinematicV93(opts): 1.1s ease-out 카메라 워킹(하늘 높은 곳 → 마을/성소로 하강·줌인) +
 *      웜 골든 비네팅 감쇠. begin()/step(dtMs)/sample()/skip()/complete() — 스킵 가능 · 입력 즉시 해제.
 *      prefers-reduced-motion 이면 begin() 이 즉시 완료(reduced-instant) — 카메라 워킹 없음.
 *    · createEntryVignetteOverlay(doc, parent): 골든 비네팅 DOM 오버레이(포인터 이벤트 0).
 *    · createBossIntroV93(opts): 보스방 최초 조우용 슬림 레터박스(상하 7%) + 이름 타이틀 페이드(2.0s).
 *      shouldYieldBossIntroToExisting(doc, flags) 로 기존 1막 컷신/모달이 열려 있으면 양보(중복 금지).
 *    · attachSkipInput(doc, cb): pointerdown/keydown/touchstart/wheel 캡처 리스너(입력 즉시 해제 · preventDefault 없음).
 *
 *  · 결정론(Math.random 없음) · THREE 는 인자 주입(없어도 순수 로직 동작) · DOM 전역 의존 없음(doc 주입).
 *  · 모든 단계 try/catch 격리 가능 — 본편에서 실패 시 기존 V48.feel 경로 그대로(안전 폴백).
 * ════════════════════════════════════════════════════════════════════════════ */
'use strict';

import { createMicroShake } from './darkchoco_combat_feel_v48.js';

export const HITFEEL_V93_ID = 'darkchoco_hitfeel_v93';
export const HITFEEL_V93_VERSION = '93.0.0';
export const DARKSALT_HITFEEL_KEY = 'DARKSALT_HITFEEL';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/* ════════════════════════════════════════════════════════════════════════
   ① 히트스톱 구간표 · 순수 함수
   ════════════════════════════════════════════════════════════════════════ */
export const HITFEEL_KINDS = Object.freeze(['light', 'heavy', 'boss', 'crit']);
export const HITFEEL_KIND_ALIASES = Object.freeze({
  normal: 'light', attack: 'light', basic: 'light', hurt: 'light', player: 'light', skill: 'heavy',
});
/** 등급별 히트스톱 구간(ms) — 일반 18~26 · 강공격/스킬 32~48 · 보스 40~48 · 크리티컬 55~75. */
export const HITFEEL_BANDS = Object.freeze({
  light: Object.freeze({ min: 18, max: 26, def: 22 }),
  heavy: Object.freeze({ min: 32, max: 48, def: 40 }),
  boss: Object.freeze({ min: 40, max: 48, def: 44 }),
  crit: Object.freeze({ min: 55, max: 75, def: 64 }),
});
export const HITFEEL_KIND_RANK = Object.freeze({ light: 1, heavy: 2, boss: 2, crit: 3 });
export const HITFEEL_TUNING = Object.freeze({
  maxHitstopMs: 75,        // 전체 상한(크리티컬 상한과 동일)
  cooldownMs: 70,          // 중첩 쿨다운 — 같은/약한 연타의 히트스톱 연장 금지(등급은 쿨다운 경과까지 보존)
  slowScale: 0.35,         // 크리티컬 마이크로 슬로우 배율
  slowDurationMs: 90,      // 크리티컬 마이크로 슬로우 지속(실경과 ms)
  slowCooldownMs: 250,     // 크리티컬 슬로우 재무장 최소 간격(실경과 ms) — 지속 연타로 슬로우 영구화 금지
  flashMs: Object.freeze({ light: 110, heavy: 140, boss: 150, crit: 190 }),
  ringMs: Object.freeze({ crit: 0.30, heavy: 0.22 }),
  shakeScale: Object.freeze({ light: 0.5, heavy: 0.85, boss: 1.05, crit: 1.2 }),
});
export const HITFEEL_FLASH_PEAK = Object.freeze({ light: 1.05, heavy: 1.45, boss: 1.55, crit: 2.1 });
export const FLASH_COLOR_CRIT = Object.freeze([1.00, 0.94, 0.82]); // 웜-화이트
export const FLASH_COLOR_EMBER = Object.freeze([1.00, 0.60, 0.30]); // 엠버

/** 타입 별칭 정규화 · crit===true 면 항상 crit. 알 수 없는 값은 light(안전). */
export function normalizeHitFeelKind(kind, crit) {
  if (crit === true) return 'crit';
  const k = String(kind == null ? 'light' : kind);
  const mapped = Object.prototype.hasOwnProperty.call(HITFEEL_KIND_ALIASES, k) ? HITFEEL_KIND_ALIASES[k] : k;
  return HITFEEL_KINDS.includes(mapped) ? mapped : 'light';
}

/** 등급(또는 override ms) → 실제 히트스톱 ms. override 도 그 등급 구간 안으로 클램프하고 0 이하는 0. */
export function resolveHitstopMs(kind, opts) {
  const k = normalizeHitFeelKind(kind, opts && opts.crit);
  const b = HITFEEL_BANDS[k];
  const o = opts && typeof opts === 'object' ? opts : {};
  const ms = isNum(o.ms) ? o.ms : b.def;
  if (ms <= 0) return 0;
  return clamp(ms, b.min, Math.min(b.max, HITFEEL_TUNING.maxHitstopMs));
}

/* ════════════════════════════════════════════════════════════════════════
   ① 피격 플래시(Hit Flash) 뱅크 — 원래 머티리얼 값 100% 복원 보장
   ════════════════════════════════════════════════════════════════════════ */
export function createHitFlashBank(THREE, opts) {
  const o = opts || {};
  const maxMaterials = clamp(Math.round(isNum(o.maxMaterials) ? o.maxMaterials : 192), 8, 1024);
  const entries = new Map(); // material -> entry (재질당 슬롯 1개 재사용)
  const st = {
    triggers: 0, materialsFlashed: 0, captured: 0, restored: 0, cleared: 0,
    active: 0, maxActive: 0, overCap: 0, missingEmissive: 0,
  };

  function canFlash(m) {
    return !!(m && m.emissive && typeof m.emissive.getHex === 'function'
      && typeof m.emissive.setRGB === 'function' && typeof m.emissive.setHex === 'function');
  }

  /** 원본 캡처 — 액터3D 정본 베이스(userData.a3dBase*)가 있으면 그 값을 정본으로 삼는다. */
  function capture(mat) {
    const ud = mat.userData || {};
    const baseE = ud.a3dBaseEmissive;
    const hasBase = !!(baseE && typeof baseE.getHex === 'function' && isNum(baseE.r) && isNum(baseE.g) && isNum(baseE.b));
    const hasIntProp = typeof mat.emissiveIntensity === 'number' || Object.prototype.hasOwnProperty.call(mat, 'emissiveIntensity');
    if (hasBase) {
      return {
        origHex: baseE.getHex(), origR: baseE.r, origG: baseE.g, origB: baseE.b,
        origIntensity: isNum(ud.a3dBaseIntensity) ? ud.a3dBaseIntensity : 0, hadIntensity: true, fromBase: true,
      };
    }
    return {
      origHex: mat.emissive.getHex(), origR: mat.emissive.r, origG: mat.emissive.g, origB: mat.emissive.b,
      origIntensity: isNum(mat.emissiveIntensity) ? mat.emissiveIntensity : 1, hadIntensity: hasIntProp, fromBase: false,
    };
  }

  function restore(entry) {
    const m = entry.mat;
    if (canFlash(m)) {
      // 저장해 둔 부동소수 채널을 그대로 복원한다(setHex 는 8bit 양자화로 비정수 채널이 손실된다).
      m.emissive.setRGB(entry.origR, entry.origG, entry.origB);
      if (entry.hadIntensity) m.emissiveIntensity = entry.origIntensity;
      else { try { delete m.emissiveIntensity; } catch (e) { /* noop */ } }
    }
    entry.active = false;
    entry.root = null;
    st.restored += 1;
  }

  const scratch = [];
  function flashMaterial(m, root, durMs, peak, col, kind) {
    if (!canFlash(m)) { st.missingEmissive += 1; return false; }
    let e = entries.get(m);
    if (!e) {
      if (entries.size >= maxMaterials) {
        let pruned = 0;
        for (const [k, v] of entries) { if (!v.active) { entries.delete(k); pruned += 1; if (pruned >= 16) break; } }
        if (entries.size >= maxMaterials) { st.overCap += 1; return false; }
      }
      e = {
        mat: m, origHex: 0, origR: 0, origG: 0, origB: 0, origIntensity: 0, hadIntensity: true,
        r: 0, g: 0, b: 0, peak: 0, tMs: 0, durMs: 0, active: false, kind: 'light', root: null,
      };
      entries.set(m, e);
      st.captured += 1;
    }
    const wasActive = e.active;
    if (!wasActive) {
      // 비활성 슬롯은 원본을 다시 캡처한다(그 사이 머티리얼이 바뀌었을 수 있음 — 활성 중에는 절대 덮어쓰지 않는다).
      const cap = capture(m);
      e.origHex = cap.origHex; e.origR = cap.origR; e.origG = cap.origG; e.origB = cap.origB;
      e.origIntensity = cap.origIntensity; e.hadIntensity = cap.hadIntensity;
      e.peak = peak; // 비활성 재사용: 이전 활성의 peak 잔상을 지우고 현재 등급 값으로 시작한다.
    } else {
      e.peak = Math.max(e.peak, peak); // active 중 재타격에만 상향 병합
    }
    e.active = true;
    e.root = root || null;
    e.tMs = 0;
    e.durMs = Math.max(30, durMs);
    e.r = col[0]; e.g = col[1]; e.b = col[2]; e.kind = kind;
    if (!wasActive) {
      st.active += 1;
      st.materialsFlashed += 1;
      if (st.active > st.maxActive) st.maxActive = st.active;
    }
    return true;
  }

  function trigger(target, fopts) {
    if (!target) return 0;
    const fo = fopts || {};
    const kind = normalizeHitFeelKind(fo.kind, fo.crit);
    const durMs = isNum(fo.ms) ? fo.ms : HITFEEL_TUNING.flashMs[kind];
    const peak = HITFEEL_FLASH_PEAK[kind];
    const col = kind === 'crit' ? FLASH_COLOR_CRIT : FLASH_COLOR_EMBER;
    const root = (target && typeof target.traverse === 'function') ? target : (fo.root || null);
    let n = 0;
    scratch.length = 0;
    if (Array.isArray(target)) {
      for (let i = 0; i < target.length; i += 1) {
        const m = target[i];
        if (!m || scratch.indexOf(m) >= 0) continue;
        scratch.push(m);
        if (flashMaterial(m, root, durMs, peak, col, kind)) n += 1;
      }
    } else if (target && typeof target.traverse === 'function') {
      target.traverse((node) => {
        if (!node || node.isMesh !== true || !node.material) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        for (let i = 0; i < mats.length; i += 1) {
          const m = mats[i];
          if (!m || scratch.indexOf(m) >= 0) continue;
          scratch.push(m);
          if (flashMaterial(m, root, durMs, peak, col, kind)) n += 1;
        }
      });
    } else if (canFlash(target)) {
      // 단일 재질 직접 지정 편의(루트 가운데 파츠 플래시 등) — root 미지정 시 재질 자신을 키로 쓴다.
      if (flashMaterial(target, root || target, durMs, peak, col, kind)) n += 1;
    }
    if (n > 0) { st.triggers += 1; return n; }
    return 0;
  }

  function update(dt) {
    const dtMs = isNum(dt) && dt > 0 ? dt * 1000 : 0;
    if (dtMs <= 0 || st.active <= 0) return;
    for (const e of entries.values()) {
      if (!e.active) continue;
      e.tMs += dtMs;
      const k = 1 - e.tMs / e.durMs;
      if (k <= 0) { restore(e); st.active -= 1; continue; }
      const f = clamp(e.peak * k * k, 0, 1);
      const m = e.mat;
      if (canFlash(m)) {
        m.emissive.setRGB(
          e.origR + (e.r - e.origR) * f,
          e.origG + (e.g - e.origG) * f,
          e.origB + (e.b - e.origB) * f,
        );
        if (e.hadIntensity) m.emissiveIntensity = e.origIntensity + e.peak * 0.9 * f;
        else m.emissiveIntensity = e.peak * 0.9 * f;
      }
    }
  }

  function clearForRoot(root) {
    if (!root) return 0;
    let n = 0;
    for (const e of entries.values()) {
      if (e.active && e.root === root) { restore(e); st.active -= 1; n += 1; }
    }
    if (n > 0) st.cleared += n;
    return n;
  }

  function resetAll() {
    let n = 0;
    for (const e of entries.values()) {
      if (e.active) { restore(e); st.active -= 1; n += 1; }
    }
    if (n > 0) st.cleared += n;
    return n;
  }

  function dispose() {
    resetAll();
    entries.clear();
  }

  function stats() {
    let activeEntries = 0;
    for (const e of entries.values()) if (e.active) activeEntries += 1;
    return { ...st, active: activeEntries, entries: entries.size, maxMaterials };
  }

  return {
    kind: 'hit_flash_bank_v93', trigger, update, clearForRoot, resetAll, dispose, stats,
    activeCount: () => st.active, maxMaterials,
    _capture: capture, // QA 검수용
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ① 임팩트 링 풀 — 크리티컬/강타 순간 재사용 링(지오메트리 1개 공유)
   ════════════════════════════════════════════════════════════════════════ */
export function createHitRingPool(THREE, opts) {
  const o = opts || {};
  if (!THREE || typeof THREE.RingGeometry !== 'function' || typeof THREE.Mesh !== 'function'
    || typeof THREE.Group !== 'function' || typeof THREE.MeshBasicMaterial !== 'function') {
    return null;
  }
  const capacity = clamp(Math.round(isNum(o.capacity) ? o.capacity : 5), 1, 12);
  const group = new THREE.Group();
  group.name = 'v93_hitfeel_rings';
  const geo = new THREE.RingGeometry(0.74, 1.0, 36);
  geo.userData.keepGeo = true;
  const slots = [];
  for (let i = 0; i < capacity; i += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
      depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 7;
    mesh.name = 'v93_hit_ring_' + i;
    group.add(mesh);
    slots.push({ mesh, mat, active: false, t: 0, dur: 0.24, scale: 1.2, peak: 0.9, kind: 'light' });
  }
  let next = 0;
  const st = { spawned: 0, active: 0, capacity, peakActive: 0 };

  function recount() {
    let n = 0;
    for (let i = 0; i < slots.length; i += 1) if (slots[i].active) n += 1;
    st.active = n;
    if (n > st.peakActive) st.peakActive = n;
  }

  function spawn(pos, popts) {
    if (!pos) return -1;
    const po = popts || {};
    const idx = next;
    next = (next + 1) % capacity;
    const s = slots[idx];
    const isCrit = !!po.crit;
    const kind = isCrit ? 'crit' : (po.kind || 'heavy');
    const strength = clamp(isNum(po.strength) ? po.strength : 0.7, 0, 1.5);
    s.active = true;
    s.t = 0;
    s.dur = isCrit ? HITFEEL_TUNING.ringMs.crit : HITFEEL_TUNING.ringMs.heavy;
    s.scale = (isCrit ? 2.15 : 1.45) * (0.85 + 0.22 * strength);
    s.peak = isCrit ? 0.95 : 0.6;
    s.kind = kind;
    s.mat.color.setHex(isCrit ? 0xffe6b0 : 0xff9a4a);
    s.mesh.position.set(isNum(pos.x) ? pos.x : 0, isNum(pos.y) ? pos.y : 0.07, isNum(pos.z) ? pos.z : 0);
    s.mesh.scale.set(0.3, 0.3, 0.3);
    s.mat.opacity = 0;
    s.mesh.visible = true;
    st.spawned += 1;
    recount();
    return idx;
  }

  function update(dt) {
    const d = isNum(dt) && dt > 0 ? dt : 0;
    if (d <= 0 || st.active <= 0) return;
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      if (!s.active) continue;
      s.t += d / s.dur;
      if (s.t >= 1) {
        s.active = false;
        s.mesh.visible = false;
        s.mat.opacity = 0;
        continue;
      }
      const e = easeOutCubicV93(s.t);
      const sc = 0.3 + s.scale * e;
      s.mesh.scale.set(sc, sc, sc);
      s.mat.opacity = s.peak * Math.pow(1 - s.t, 1.6) * (0.35 + 0.65 * Math.min(1, s.t / 0.12));
    }
    recount();
  }

  function reset() {
    for (let i = 0; i < slots.length; i += 1) {
      const s = slots[i];
      s.active = false; s.t = 0; s.mesh.visible = false; s.mat.opacity = 0;
    }
    st.active = 0;
  }

  function dispose() {
    reset();
    try { geo.dispose(); } catch (e) { /* noop */ }
    for (let i = 0; i < slots.length; i += 1) { try { slots[i].mat.dispose(); } catch (e) { /* noop */ } }
  }

  return {
    kind: 'hit_ring_pool_v93', group, capacity, spawn, update, reset, dispose,
    activeCount: () => st.active,
    debug: () => ({ ...st }),
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ① 타격감 코어 — 히트스톱 + 크리티컬 슬로우 + 방향 셰이크 + 플래시 + 링
   ════════════════════════════════════════════════════════════════════════ */
export function createHitFeelV93(THREE, opts) {
  const o = opts || {};
  const reducedMotion = !!o.reducedMotion;
  const cooldownMs = isNum(o.cooldownMs) ? clamp(o.cooldownMs, 0, 400) : HITFEEL_TUNING.cooldownMs;
  const maxMs = HITFEEL_TUNING.maxHitstopMs;
  const ringPool = o.rings === false ? null : createHitRingPool(THREE, { capacity: isNum(o.ringCapacity) ? o.ringCapacity : 5 });
  const group = ringPool ? ringPool.group : null;
  const flash = createHitFlashBank(THREE, { maxMaterials: o.maxFlashMaterials });
  const shake = createMicroShake({
    stiffness: 250, damping: 19, impulse: 1.05,
    maxOffset: isNum(o.shakeMaxOffset) ? o.shakeMaxOffset : 0.038,
    maxAccum: 1.4, maxImpulse: 1.6,
  });

  let remainingMs = 0;
  let slowRemainingMs = 0;
  let elapsedMs = 0;
  let lastAppliedAtMs = -1e9;
  let lastAppliedRank = 0;
  let lastSlowArmedAtMs = -1e9;
  const slowCooldownMs = isNum(o.slowCooldownMs) ? clamp(o.slowCooldownMs, 0, 5000) : HITFEEL_TUNING.slowCooldownMs;

  const hs = {
    triggers: 0, applied: 0, merged: 0, cooldownRejected: 0, upgraded: 0, capped: 0,
    lastMs: 0, peakMs: 0, totalFrozenMs: 0, frozenFrames: 0, frames: 0,
    critSlowStarted: 0, critSlowCompleted: 0, critSlowSkippedReduced: 0,
    critSlowRejectedHitstop: 0, critSlowRejectedCooldown: 0,
    lastRequestedMs: 0, lastRejectedKind: null,
  };
  const hits = { total: 0, light: 0, heavy: 0, boss: 0, crit: 0 };

  const out = {
    rawDt: 0, animDt: 0, particleDt: 0, cameraDt: 0, hudDt: 0, animScale: 1,
    remainingMs: 0, hitstopActive: false, frozenMs: 0, critSlowActive: false, critSlowMs: 0,
    shakeX: 0, shakeY: 0, shakeMag: 0,
  };
  const shakeOut = { x: 0, y: 0, vx: 0, vy: 0, magnitude: 0, active: false };

  /** 히트스톱 요청 — 중첩 쿨다운·상향 병합·상한 75ms. 적용된 ms(거부 시 0) 반환. */
  function requestHitstop(kind, overrideMs) {
    hs.triggers += 1;
    const k = normalizeHitFeelKind(kind);
    const rank = HITFEEL_KIND_RANK[k];
    let ms = resolveHitstopMs(k, { ms: overrideMs });
    hs.lastRequestedMs = ms;
    if (ms > maxMs) { ms = maxMs; hs.capped += 1; }
    if (ms <= 0) return 0;
    const inCooldown = (elapsedMs - lastAppliedAtMs) < cooldownMs;
    if (remainingMs > 0) hs.merged += 1;
    if (inCooldown && rank <= lastAppliedRank) { hs.cooldownRejected += 1; hs.lastRejectedKind = k; return 0; }
    if (ms <= remainingMs) { hs.cooldownRejected += 1; hs.lastRejectedKind = k; return 0; }
    if (inCooldown) hs.upgraded += 1;
    remainingMs = Math.min(ms, maxMs);
    lastAppliedAtMs = elapsedMs;
    lastAppliedRank = rank;
    hs.applied += 1;
    hs.lastMs = ms;
    if (remainingMs > hs.peakMs) hs.peakMs = remainingMs;
    return ms;
  }

  function onHit(hit) {
    const h = (hit && typeof hit === 'object') ? hit : {};
    const kind = normalizeHitFeelKind(h.kind, h.crit);
    hits.total += 1;
    hits[kind] = (hits[kind] || 0) + 1;
    const appliedMs = requestHitstop(kind, h.ms);
    let slowMs = 0;
    if (kind === 'crit') {
      // 슬로우 정책: ① 히트스톱이 실제 적용된 크리티컬에만 ② 슬로우 지속 중이 아니고
      // ③ 마지막 슬로우 무장 뒤 slowCooldownMs(실경과) 가 지났을 때만 재무장한다.
      if (reducedMotion) hs.critSlowSkippedReduced += 1;
      else if (appliedMs <= 0) hs.critSlowRejectedHitstop += 1;
      else if (slowRemainingMs > 0 || (elapsedMs - lastSlowArmedAtMs) < slowCooldownMs) hs.critSlowRejectedCooldown += 1;
      else {
        slowRemainingMs = HITFEEL_TUNING.slowDurationMs;
        lastSlowArmedAtMs = elapsedMs;
        hs.critSlowStarted += 1;
        slowMs = HITFEEL_TUNING.slowDurationMs;
      }
    }
    let shakeSpeed = 0;
    if (!reducedMotion) {
      const power = isNum(h.power) ? clamp(h.power, 0, 1.6) : 1;
      const d = h.dir && typeof h.dir === 'object' ? h.dir : {};
      const dir = { x: isNum(d.x) ? d.x : 0, y: isNum(d.y) ? d.y : 0, z: isNum(d.z) ? d.z : 1 };
      try { shakeSpeed = shake.trigger(dir, power * HITFEEL_TUNING.shakeScale[kind], h.basis); }
      catch (e) { shakeSpeed = 0; }
    }
    let flashCount = 0;
    if (h.root || h.materials) {
      try { flashCount = flash.trigger(h.materials || h.root, { kind, crit: kind === 'crit', root: h.root || null }); }
      catch (e) { flashCount = 0; }
    }
    let ringSpawned = false;
    if (ringPool && h.hitPoint && (kind === 'crit' || kind === 'heavy')) {
      const idx = ringPool.spawn(h.hitPoint, { crit: kind === 'crit', kind, strength: isNum(h.strength) ? h.strength : (kind === 'crit' ? 1 : 0.7) });
      ringSpawned = idx >= 0;
    }
    return { kind, hitstopMs: appliedMs, slowMs, shakeSpeed, flashCount, ringSpawned, crit: kind === 'crit' };
  }

  /** 프레임 스텝 — 반환 채널: animDt/particleDt(동결·슬로우 반영) · cameraDt/hudDt(실경과) · animScale · remainingMs. */
  function step(rawDt) {
    const dt = isNum(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.25) : 0;
    const dtMs = dt * 1000;
    elapsedMs += dtMs;
    hs.frames += 1;
    let frozenMs = 0;
    let scale = 1;
    if (remainingMs > 0) {
      if (dtMs > 0) {
        frozenMs = Math.min(remainingMs, dtMs);
        remainingMs -= frozenMs;
        scale = 1 - frozenMs / dtMs;
        hs.totalFrozenMs += frozenMs;
        hs.frozenFrames += 1;
      } else scale = 0;
    }
    // 등급 기억은 remainingMs 가 0 이 돼도 실제 쿨다운(70ms)이 경과할 때까지 보존한다(r147 재현 보완).
    // → 같은/약한 등급은 쿨다운 안에서 거절되고 더 강한 등급만 상향 병합된다.
    if (lastAppliedRank !== 0 && (elapsedMs - lastAppliedAtMs) >= cooldownMs) lastAppliedRank = 0;
    let slowActive = slowRemainingMs > 0;
    if (frozenMs === 0 && slowRemainingMs > 0 && dtMs > 0 && !reducedMotion) {
      const used = Math.min(slowRemainingMs, dtMs);
      slowRemainingMs -= used;
      const k = used / dtMs;
      scale = k * HITFEEL_TUNING.slowScale + (1 - k);
      slowActive = slowRemainingMs > 0;
      if (slowRemainingMs <= 0) hs.critSlowCompleted += 1;
    } else if (reducedMotion) slowRemainingMs = 0;
    // 카메라 셰이크는 히트스톱에 동결되지 않는다 — 실경과(dt)로 감쇠.
    if (!reducedMotion) shake.step(dt, shakeOut);
    else { shakeOut.x = 0; shakeOut.y = 0; shakeOut.magnitude = 0; shakeOut.active = false; }
    const animDt = dt * scale;
    out.rawDt = dt;
    out.animDt = animDt;
    out.particleDt = animDt;
    out.cameraDt = dt;
    out.hudDt = dt;
    out.animScale = clamp(scale, 0, 1);
    out.remainingMs = remainingMs;
    out.hitstopActive = remainingMs > 0;
    out.frozenMs = frozenMs;
    out.critSlowActive = slowActive;
    out.critSlowMs = slowRemainingMs;
    out.shakeX = reducedMotion ? 0 : shakeOut.x;
    out.shakeY = reducedMotion ? 0 : shakeOut.y;
    out.shakeMag = reducedMotion ? 0 : shakeOut.magnitude;
    return out;
  }

  /** 파티클 채널 dt(동결 중 0)로 플래시·링을 갱신 — 액터 갱신 뒤에 호출한다(액터 applyFlash 덮어쓰기 방지). */
  function updateFx(dt) {
    const d = isNum(dt) && dt > 0 ? dt : 0;
    if (d <= 0) return;
    try { flash.update(d); } catch (e) { /* noop */ }
    if (ringPool) { try { ringPool.update(d); } catch (e) { /* noop */ } }
  }

  function clearForRoot(root) {
    try { return flash.clearForRoot(root); } catch (e) { return 0; }
  }

  function resetFx() {
    try { flash.resetAll(); } catch (e) { /* noop */ }
    if (ringPool) { try { ringPool.reset(); } catch (e) { /* noop */ } }
    remainingMs = 0;
    slowRemainingMs = 0;
    lastAppliedRank = 0;
    lastAppliedAtMs = -1e9;
    lastSlowArmedAtMs = -1e9;
    try { shake.reset(); } catch (e) { /* noop */ }
    shakeOut.x = 0; shakeOut.y = 0; shakeOut.magnitude = 0;
  }

  /** 본편의 기존 en.flash(피격 반동·스케일 팝)에 넘길 권장 값 — 크리티컬만 더 묵직하게. */
  function flashValueFor(kind, crit) {
    const k = normalizeHitFeelKind(kind, crit);
    return k === 'crit' ? 0.22 : 0.16;
  }

  function dispose() {
    resetFx();
    try { flash.dispose(); } catch (e) { /* noop */ }
    if (ringPool) {
      try { if (group && group.parent) group.parent.remove(group); } catch (e) { /* noop */ }
      try { ringPool.dispose(); } catch (e) { /* noop */ }
    }
  }

  function debug() {
    return {
      id: HITFEEL_V93_ID, version: HITFEEL_V93_VERSION, reducedMotion,
      hitstop: {
        ...hs,
        remainingMs: +remainingMs.toFixed(2), slowRemainingMs: +slowRemainingMs.toFixed(2),
        cooldownMs, maxMs, bands: HITFEEL_BANDS, slowScale: HITFEEL_TUNING.slowScale, slowDurationMs: HITFEEL_TUNING.slowDurationMs,
        slowCooldownMs, lastAppliedRank, cooldownRemainingMs: +Math.max(0, cooldownMs - (elapsedMs - lastAppliedAtMs)).toFixed(2),
      },
      shake: reducedMotion ? { disabled: true, triggers: 0 } : { disabled: false, ...shake.stats() },
      flash: flash.stats(),
      rings: ringPool ? ringPool.debug() : { available: false },
      hits: { ...hits },
      groupAttached: !!(group && group.parent),
    };
  }

  return {
    kind: HITFEEL_V93_ID, version: HITFEEL_V93_VERSION, reducedMotion,
    onHit, requestHitstop, step, updateFx, clearForRoot, resetFx, dispose,
    flash, shake, rings: ringPool, group, shakeMaxOffset: shake.options.maxOffset,
    flashValueFor, debug, stats: debug,
    getRemainingMs: () => remainingMs,
    getSlowRemainingMs: () => slowRemainingMs,
    isActive: () => remainingMs > 0 || slowRemainingMs > 0,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ② 원테이크 시네마틱 진입 — 1.1s ease-out 하강·줌인 + 웜 골든 비네팅
   ════════════════════════════════════════════════════════════════════════ */
export const ENTRY_CINE_DEFAULTS = Object.freeze({
  durationMs: 1100,
  startLift: 9.5,      // 시작 카메라 높이 가산(m)
  startBack: 8.5,      // 시작 카메라 뒤쪽 거리 가산(m)
  startFovDelta: 9,    // 시작 FOV 가산(넓게 → 좁아지며 줌인)
  startLookLift: 2.8,  // 시작 시선 고도 가산(m) — 하늘/원경을 보며 내려온다
  vignetteMax: 0.85,   // 시작 웜 골든 비네팅 알파
});

export function easeOutCubicV93(t) {
  const x = clamp(isNum(t) ? t : 0, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** 순수 샘플 — progress(0..1) → ease-out 카메라 오프셋·비네팅. */
export function sampleEntryOffsets(cfg, progress) {
  const c = cfg || ENTRY_CINE_DEFAULTS;
  const k = clamp(isNum(progress) ? progress : 0, 0, 1);
  const e = easeOutCubicV93(k);
  const inv = 1 - e;
  return {
    progress: k, ease: e,
    lift: (isNum(c.startLift) ? c.startLift : ENTRY_CINE_DEFAULTS.startLift) * inv,
    back: (isNum(c.startBack) ? c.startBack : ENTRY_CINE_DEFAULTS.startBack) * inv,
    fovDelta: (isNum(c.startFovDelta) ? c.startFovDelta : ENTRY_CINE_DEFAULTS.startFovDelta) * inv,
    lookLift: (isNum(c.startLookLift) ? c.startLookLift : ENTRY_CINE_DEFAULTS.startLookLift) * inv,
    vignette: (isNum(c.vignetteMax) ? c.vignetteMax : ENTRY_CINE_DEFAULTS.vignetteMax) * inv,
  };
}

export function createEntryCinematicV93(opts) {
  const o = opts || {};
  const reducedMotion = !!o.reducedMotion;
  const cfg = Object.freeze({
    ...ENTRY_CINE_DEFAULTS,
    ...(isNum(o.durationMs) && o.durationMs > 0 ? { durationMs: o.durationMs } : {}),
    ...(isNum(o.startLift) ? { startLift: o.startLift } : {}),
    ...(isNum(o.startBack) ? { startBack: o.startBack } : {}),
    ...(isNum(o.startFovDelta) ? { startFovDelta: o.startFovDelta } : {}),
    ...(isNum(o.startLookLift) ? { startLookLift: o.startLookLift } : {}),
    ...(isNum(o.vignetteMax) ? { vignetteMax: o.vignetteMax } : {}),
  });
  let active = false;
  let tMs = 0;
  const st = { plays: 0, completed: 0, skipped: 0, reducedInstant: 0, lastReason: null, lastDurationMs: 0 };

  const idleOut = { active: false, progress: 1, ease: 1, lift: 0, back: 0, fovDelta: 0, lookLift: 0, vignette: 0 };
  const liveOut = { active: true, progress: 0, ease: 0, lift: 0, back: 0, fovDelta: 0, lookLift: 0, vignette: 0 };

  function sample(target) {
    const t = target || (active ? liveOut : idleOut);
    if (!active) {
      t.active = false; t.progress = 1; t.ease = 1; t.lift = 0; t.back = 0; t.fovDelta = 0; t.lookLift = 0; t.vignette = 0;
      return t;
    }
    const s = sampleEntryOffsets(cfg, tMs / cfg.durationMs);
    t.active = true; t.progress = s.progress; t.ease = s.ease;
    t.lift = s.lift; t.back = s.back; t.fovDelta = s.fovDelta; t.lookLift = s.lookLift; t.vignette = s.vignette;
    return t;
  }

  /** 시작. prefers-reduced-motion 이면 즉시 완료(false 반환 · 카메라 워킹 없음). */
  function begin() {
    st.plays += 1;
    tMs = 0;
    if (reducedMotion) {
      active = false;
      st.reducedInstant += 1;
      st.completed += 1;
      st.lastReason = 'reduced-motion';
      st.lastDurationMs = 0;
      return false;
    }
    active = true;
    st.lastReason = null;
    st.lastDurationMs = 0;
    return true;
  }

  function step(dtMs) {
    if (!active) return sample();
    const d = isNum(dtMs) && dtMs > 0 ? dtMs : 0;
    tMs += d;
    if (tMs >= cfg.durationMs) {
      tMs = cfg.durationMs;
      active = false;
      st.completed += 1;
      st.lastReason = st.lastReason || 'done';
      st.lastDurationMs = cfg.durationMs;
    }
    return sample();
  }

  /** 입력 즉시 해제 — 남은 워킹을 건너뛰고 현재 오프셋을 0 으로. */
  function skip(reason) {
    if (!active) return false;
    st.skipped += 1;
    st.lastReason = reason || 'skip';
    st.lastDurationMs = +tMs.toFixed(1);
    active = false;
    tMs = cfg.durationMs;
    return true;
  }

  function complete(reason) {
    if (!active) return false;
    st.completed += 1;
    st.lastReason = reason || 'force';
    st.lastDurationMs = +tMs.toFixed(1);
    active = false;
    tMs = cfg.durationMs;
    return true;
  }

  function reset() { active = false; tMs = 0; }

  return {
    kind: 'entry_cinematic_v93', options: cfg, reducedMotion,
    begin, step, sample, skip, complete, reset,
    isActive: () => active,
    getElapsedMs: () => tMs,
    stats: () => ({ ...st, active, elapsedMs: +tMs.toFixed(1), durationMs: cfg.durationMs }),
  };
}

/** 웜 골든 비네팅 DOM 오버레이 — 포인터 이벤트 0 · alpha 만 제어. */
export const ENTRY_OVERLAY_CLASS = 'dc93-entry-vignette';
export const ENTRY_OVERLAY_CSS = 'position:absolute;inset:0;pointer-events:none;z-index:5;opacity:0;'
  + 'background:radial-gradient(ellipse at 50% 44%, rgba(255,206,130,0) 24%, rgba(255,178,88,.20) 54%, rgba(150,78,24,.52) 82%, rgba(60,26,8,.80) 100%);';

export function createEntryVignetteOverlay(doc, parent) {
  let el = null;
  const hasDom = !!(doc && parent && typeof doc.createElement === 'function' && typeof parent.appendChild === 'function');
  function ensure() {
    if (el || !hasDom) return el;
    el = doc.createElement('div');
    el.className = ENTRY_OVERLAY_CLASS;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = ENTRY_OVERLAY_CSS;
    el.hidden = true;
    el.style.display = 'none';
    parent.appendChild(el);
    return el;
  }
  return {
    get el() { return el; },
    setAlpha(a) {
      if (!hasDom) return;
      ensure();
      el.style.opacity = String(clamp(isNum(a) ? a : 0, 0, 1));
    },
    show() {
      if (!hasDom) return;
      ensure();
      el.hidden = false;
      el.style.display = 'block';
    },
    hide() {
      if (!el) return;
      el.style.opacity = '0';
      el.hidden = true;
      el.style.display = 'none';
    },
    isShown: () => !!(el && el.hidden !== true && el.style.display !== 'none'),
    dispose() {
      if (el && el.parentNode && typeof el.parentNode.removeChild === 'function') el.parentNode.removeChild(el);
      el = null;
    },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ② 보스방 최초 조우 — 슬림 레터박스 + 이름 타이틀 페이드 (기존 컷신 있으면 양보)
   ════════════════════════════════════════════════════════════════════════ */
export const BOSS_INTRO_DEFAULTS = Object.freeze({
  durationMs: 2000, barInMs: 220, fadeOutMs: 300, barHeightPct: 7, titleDelayMs: 140, titleInMs: 420,
});
export const BOSS_INTRO_CLASS = 'dc93-bossintro';

/** 기존 1막 컷신(레터박스)·모달·컷신 MP4 가 열려 있거나 엔진이 정지 중이면 양보(중복 금지). */
export function shouldYieldBossIntroToExisting(doc, flags) {
  const f = flags || {};
  if (f.frozen || f.uiPaused) return true;
  if (!doc || typeof doc.getElementById !== 'function') return false;
  const ids = ['a1v48Cut', 'a1v48Modal', 'dgModal', 'dgCutscene'];
  for (let i = 0; i < ids.length; i += 1) {
    const el = doc.getElementById(ids[i]);
    if (el && el.hidden !== true) return true;
  }
  return false;
}

export function createBossIntroV93(opts) {
  const o = opts || {};
  const doc = o.doc || null;
  const parent = o.parent || null;
  const reducedMotion = !!o.reducedMotion;
  const cfg = Object.freeze({
    ...BOSS_INTRO_DEFAULTS,
    ...(isNum(o.durationMs) && o.durationMs > 0 ? { durationMs: o.durationMs } : {}),
    ...(isNum(o.barHeightPct) ? { barHeightPct: o.barHeightPct } : {}),
  });
  const hasDom = !!(doc && parent && typeof doc.createElement === 'function' && typeof parent.appendChild === 'function');
  let active = false;
  let tMs = 0;
  let durMs = cfg.durationMs;
  let curTitle = '';
  let curSub = '';
  let els = null;
  const st = { plays: 0, completed: 0, skipped: 0, reducedInstant: 0, lastTitle: null, lastReason: null };

  function ensureDom() {
    if (els || !hasDom) return els;
    const root = doc.createElement('div');
    root.className = BOSS_INTRO_CLASS;
    root.setAttribute('aria-hidden', 'true');
    root.hidden = true;
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:9;overflow:hidden;display:none;';
    const mkBar = (pos) => {
      const b = doc.createElement('i');
      b.className = 'dc93-bar dc93-bar-' + pos;
      b.style.cssText = 'position:absolute;left:0;right:0;height:' + cfg.barHeightPct + '%;background:#000;opacity:0;will-change:transform,opacity;'
        + (pos === 't' ? 'top:0;' : 'bottom:0;');
      root.appendChild(b);
      return b;
    };
    const barT = mkBar('t');
    const barB = mkBar('b');
    const box = doc.createElement('div');
    box.className = 'dc93-boss-title';
    box.style.cssText = 'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;opacity:0;will-change:transform,opacity;padding:8px 26px 10px;';
    const bEl = doc.createElement('b');
    bEl.style.cssText = 'display:block;font:800 34px/1.15 "Noto Serif KR",serif;letter-spacing:.12em;color:#ffe6b8;text-shadow:0 2px 14px rgba(0,0,0,.95),0 0 22px rgba(255,120,40,.42);';
    const sEl = doc.createElement('span');
    sEl.style.cssText = 'display:block;margin-top:6px;font:600 13px/1.2 "Noto Serif KR",serif;letter-spacing:.32em;color:#d9a969;text-shadow:0 1px 8px rgba(0,0,0,.9);';
    box.appendChild(bEl); box.appendChild(sEl); root.appendChild(box);
    const hint = doc.createElement('div');
    hint.className = 'dc93-skip-hint';
    hint.textContent = '화면을 누르면 건너뜁니다';
    hint.style.cssText = 'position:absolute;right:16px;bottom:2%;font:600 10px/1 "Noto Sans KR",sans-serif;color:rgba(255,230,190,.55);letter-spacing:.08em;';
    root.appendChild(hint);
    parent.appendChild(root);
    els = { root, barT, barB, box, bEl, sEl, hint };
    return els;
  }

  function applyVisual(t) {
    if (!els) return;
    const dur = durMs;
    const inK = easeOutCubicV93(clamp(t / cfg.barInMs, 0, 1));
    const outK = easeOutCubicV93(clamp((dur - t) / cfg.fadeOutMs, 0, 1));
    const vis = Math.min(inK, outK);
    const slide = 1 - vis;
    els.barT.style.opacity = String(+(0.92 * vis).toFixed(3));
    els.barB.style.opacity = String(+(0.92 * vis).toFixed(3));
    els.barT.style.transform = 'translateY(' + (-100 * slide).toFixed(2) + '%)';
    els.barB.style.transform = 'translateY(' + (100 * slide).toFixed(2) + '%)';
    const titleIn = easeOutCubicV93(clamp((t - cfg.titleDelayMs) / cfg.titleInMs, 0, 1));
    const titleOut = easeOutCubicV93(clamp((dur - t) / cfg.fadeOutMs, 0, 1));
    const to = Math.min(titleIn, titleOut);
    els.box.style.opacity = String(+to.toFixed(3));
    els.box.style.transform = 'translate(-50%,-50%) scale(' + (0.96 + 0.04 * to).toFixed(4) + ')';
    els.hint.style.opacity = String(+(0.55 * Math.min(inK, outK)).toFixed(3));
  }

  function hideDom() {
    if (!els) return;
    els.root.hidden = true;
    els.root.style.display = 'none';
  }

  function play(popts) {
    const p = popts || {};
    curTitle = String(p.title == null ? '아즈고라스' : p.title);
    curSub = String(p.sub == null ? '불타는 심연의 군주' : p.sub);
    durMs = isNum(p.durationMs) && p.durationMs > 0 ? p.durationMs : cfg.durationMs;
    st.plays += 1;
    st.lastTitle = curTitle;
    tMs = 0;
    if (reducedMotion) {
      active = false;
      st.reducedInstant += 1;
      st.completed += 1;
      st.lastReason = 'reduced-motion';
      return false;
    }
    active = true;
    st.lastReason = null;
    if (hasDom) {
      ensureDom();
      els.bEl.textContent = curTitle;
      els.sEl.textContent = curSub;
      els.root.hidden = false;
      els.root.style.display = 'block';
      applyVisual(0);
    }
    return true;
  }

  function step(dtMs) {
    if (!active) return sample();
    const d = isNum(dtMs) && dtMs > 0 ? dtMs : 0;
    tMs += d;
    if (tMs >= durMs) {
      active = false;
      st.completed += 1;
      st.lastReason = st.lastReason || 'done';
      hideDom();
    } else applyVisual(tMs);
    return sample();
  }

  function sample() {
    return { active, tMs: +tMs.toFixed(1), durationMs: durMs, title: curTitle, sub: curSub };
  }

  function skip(reason) {
    if (!active) return false;
    active = false;
    st.skipped += 1;
    st.lastReason = reason || 'skip';
    hideDom();
    return true;
  }

  function complete(reason) {
    if (!active) return false;
    active = false;
    st.completed += 1;
    st.lastReason = reason || 'force';
    hideDom();
    return true;
  }

  function dispose() {
    hideDom();
    if (els && els.root && els.root.parentNode && typeof els.root.parentNode.removeChild === 'function') els.root.parentNode.removeChild(els.root);
    els = null;
    active = false;
  }

  return {
    kind: 'boss_intro_v93', options: cfg, reducedMotion,
    play, step, sample, skip, complete, dispose,
    isActive: () => active,
    stats: () => ({ ...st, active, tMs: +tMs.toFixed(1) }),
  };
}

/** 입력 즉시 해제용 캡처 리스너(pointerdown/keydown/touchstart/wheel) — preventDefault 하지 않는다(게임 입력 유지). */
let activeSkipInputs = 0;
/** QA 계측 — 현재 붙어 있는 v93 스킵 입력 리스너 묶음 수(진입 + 보스 레터박스). 퇴장/층 이동/dispose 후 0 이어야 한다. */
export function getActiveSkipInputCount() { return activeSkipInputs; }

export function attachSkipInput(doc, cb, opts) {
  if (!doc || typeof doc.addEventListener !== 'function' || typeof cb !== 'function') return () => {};
  const o = opts || {};
  const events = Array.isArray(o.events) ? o.events : ['pointerdown', 'keydown', 'touchstart', 'wheel'];
  let done = false;
  const handler = (e) => {
    if (done) return;
    if (e && e.type === 'keydown' && e.repeat) return;
    done = true;
    try { cb(e); } catch (err) { /* noop */ }
  };
  for (let i = 0; i < events.length; i += 1) {
    try { doc.addEventListener(events[i], handler, { capture: true, passive: true }); } catch (e) { try { doc.addEventListener(events[i], handler, true); } catch (e2) { /* noop */ } }
  }
  activeSkipInputs += 1;
  return function unbind() {
    if (unbind._removed) return;
    unbind._removed = true;
    activeSkipInputs = Math.max(0, activeSkipInputs - 1);
    for (let i = 0; i < events.length; i += 1) {
      try { doc.removeEventListener(events[i], handler, { capture: true }); } catch (e) { try { doc.removeEventListener(events[i], handler, true); } catch (e2) { /* noop */ } }
    }
  };
}
