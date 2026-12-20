// XX9 — 모바일 가로/세로 HUD 레이아웃 규격 (순수 데이터/리졸버, DOM 없음)
// 엄지 조이스틱(좌하단) · 부채꼴 스킬 휠(우하단) · 컴팩트 한글 HUD의
// 좌표/터치 규격을 뷰포트에서 결정론적으로 계산한다.
// 숫자는 테스트 가설이며 실제 렌더·터치·실기기(iPhone Safari) 미검증.

export const VERIFICATION_LEVELS = Object.freeze({
  data: 'layout/touch-resolution logic only',
  integration: 'not verified: main HUD wiring',
  device: 'not verified: real iPhone Safari touch/render',
});

export const ORIENTATIONS = Object.freeze(['portrait', 'landscape']);

// 터치 규격 가설: 최소 타깃 44px, 인터랙티브 요소 간 최소 간격 8px.
export const TOUCH_SPEC = Object.freeze({
  minTargetPx: 44,
  minGapPx: 8,
  joystickDeadzone: 0.18, // 반경 대비 비율, [0,1)
  joystickKnobRatio: 0.42, // 노브 지름 / 베이스 지름
  fanRadiusPx: 110,
  fanSlotPx: 48,
  mainAttackPx: 76,
});

// 부채꼴 스킬 휠: 기본 공격(중심) 둘레로 화면 안쪽(위·왼쪽) 부채꼴 배치.
// 각도는 화면 좌표계(0=오른쪽, -90=위, 180/-180=왼쪽), 단조 증가 강제.
export const FAN_SLOTS = Object.freeze([
  Object.freeze({ id: 'skill_1', labelKo: '스킬1', angleDeg: -180 }),
  Object.freeze({ id: 'skill_2', labelKo: '스킬2', angleDeg: -150 }),
  Object.freeze({ id: 'skill_3', labelKo: '스킬3', angleDeg: -120 }),
  Object.freeze({ id: 'dodge', labelKo: '회피', angleDeg: -90 }),
]);

export const ELEMENT_IDS = Object.freeze([
  'hp_bar', 'mp_bar', 'quest_label', 'boss_bar', 'minimap', 'menu_button',
  'joystick', 'potion_button', 'main_attack',
  'skill_1', 'skill_2', 'skill_3', 'dodge',
]);

const LABELS_KO = Object.freeze({
  hp_bar: '체력', mp_bar: '마나', quest_label: '퀘스트', boss_bar: '보스 체력',
  minimap: '미니맵', menu_button: '메뉴', joystick: '이동',
  potion_button: '물약', main_attack: '공격',
  skill_1: '스킬1', skill_2: '스킬2', skill_3: '스킬3', dodge: '회피',
});

const INTERACTIVE = new Set([
  'minimap', 'menu_button', 'joystick', 'potion_button', 'main_attack',
  'skill_1', 'skill_2', 'skill_3', 'dodge',
]);
const ROUND = new Set([
  'joystick', 'potion_button', 'main_attack', 'skill_1', 'skill_2', 'skill_3', 'dodge',
]);

// 기준 프리셋(가설 뷰포트): 세로/가로 대표 기기 크기.
export const VIEWPORT_PRESETS = Object.freeze([
  Object.freeze({ id: 'portrait_390', width: 390, height: 844 }),
  Object.freeze({ id: 'portrait_360', width: 360, height: 640 }),
  Object.freeze({ id: 'landscape_844', width: 844, height: 390 }),
  Object.freeze({ id: 'landscape_640', width: 640, height: 360 }),
]);

const HANGUL_RE = /[가-힣]/;
const LATIN_RE = /[A-Za-z]/;
const ID_RE = /^[a-z][a-z0-9_]*$/;
const VIEWPORT_KEYS = Object.freeze(['width', 'height', 'safeArea']);
const SAFE_KEYS = Object.freeze(['top', 'right', 'bottom', 'left']);
const ELEMENT_KEYS = Object.freeze(['id', 'labelKo', 'interactive', 'shape', 'rect', 'center']);
const RECT_KEYS = Object.freeze(['x', 'y', 'w', 'h']);
const CENTER_KEYS = Object.freeze(['x', 'y']);
const LAYOUT_KEYS = Object.freeze(['orientation', 'viewport', 'elements', 'joystick', 'fan']);
const JOYSTICK_KEYS = Object.freeze(['deadzone', 'knobDiameterPx', 'travelRadiusPx']);
const FAN_KEYS = Object.freeze(['centerId', 'radiusPx', 'slotPx', 'anglesDeg']);

const MIN_VIEWPORT = 320;
const MAX_VIEWPORT = 1400;
const MAX_SAFE = 96;

function snapshot(obj, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const out = {};
  for (const key of Object.keys(obj)) {
    const d = Object.getOwnPropertyDescriptor(obj, key);
    if (!d || !('value' in d)) return null; // 던지는 getter 등 접근자 거부(미실행)
    out[key] = d.value;
  }
  if (keys) for (const k of Object.keys(out)) if (!keys.includes(k)) return null;
  return out;
}

function denseArray(arr) {
  if (!Array.isArray(arr)) return false;
  for (let i = 0; i < arr.length; i++) if (!(i in arr)) return false; // sparse 거부
  return true;
}

function finiteIn(v, lo, hi) {
  return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
}

function round2(v) { return Math.round(v * 100) / 100; }

function element(id, x, y, w, h) {
  return Object.freeze({
    id,
    labelKo: LABELS_KO[id],
    interactive: INTERACTIVE.has(id),
    shape: ROUND.has(id) ? 'circle' : 'rect',
    rect: Object.freeze({ x: round2(x), y: round2(y), w: round2(w), h: round2(h) }),
    center: Object.freeze({ x: round2(x + w / 2), y: round2(y + h / 2) }),
  });
}

function readViewport(input) {
  const v = snapshot(input, VIEWPORT_KEYS);
  if (!v) return null;
  if (!finiteIn(v.width, MIN_VIEWPORT, MAX_VIEWPORT)) return null;
  if (!finiteIn(v.height, MIN_VIEWPORT, MAX_VIEWPORT)) return null;
  const safe = { top: 0, right: 0, bottom: 0, left: 0 };
  if (v.safeArea !== undefined) {
    const s = snapshot(v.safeArea, SAFE_KEYS);
    if (!s) return null;
    for (const k of SAFE_KEYS) {
      if (s[k] === undefined) continue;
      if (!finiteIn(s[k], 0, MAX_SAFE)) return null;
      safe[k] = s[k];
    }
  }
  // 안전 영역이 화면을 과하게 먹으면 거부 (남은 폭/높이 하한)
  if (v.width - safe.left - safe.right < 300) return null;
  if (v.height - safe.top - safe.bottom < 300) return null;
  return { width: v.width, height: v.height, safe };
}

// 뷰포트 -> 레이아웃. 오염 입력은 null(fail-closed), 대체 레이아웃 없음.
export function planLayout(input) {
  const v = readViewport(input);
  if (!v) return null;
  const { width: W, height: H, safe } = v;
  const orientation = H >= W ? 'portrait' : 'landscape';
  const portrait = orientation === 'portrait';
  const L = safe.left, R = W - safe.right, T = safe.top, B = H - safe.bottom;

  const barW = Math.min(portrait ? 168 : 184, (R - L) * 0.42);
  const minimapPx = portrait ? 72 : 80;
  const menuPx = 48;
  // 좁은 세로 화면에서는 조이스틱·휠을 함께 줄여 좌우 엄지 영역 충돌을 막는다.
  const narrow = portrait && (R - L) < 360;
  const joyPx = narrow ? 96
    : Math.round(Math.min(148, Math.max(112, Math.min(W, H) * 0.36)));
  const mainPx = narrow ? 64 : TOUCH_SPEC.mainAttackPx;
  const slotPx = narrow ? TOUCH_SPEC.minTargetPx : TOUCH_SPEC.fanSlotPx;
  const fanR = narrow ? 104 : TOUCH_SPEC.fanRadiusPx;
  const knobRatio = narrow ? 0.48 : TOUCH_SPEC.joystickKnobRatio;

  const joyX = L + 20;
  const joyY = B - 28 - joyPx;
  const mainCx = R - 24 - mainPx / 2;
  const mainCy = B - 36 - mainPx / 2;

  const elements = [
    element('hp_bar', L + 16, T + 12, barW, 18),
    element('mp_bar', L + 16, T + 36, barW, 12),
    element('quest_label', L + 16, T + 56, barW, 20),
    // 보스 체력바: 상단 중앙, 미니맵/체력바 아래 줄로 분리해 겹침 차단
    element('boss_bar', L + (R - L) * (portrait ? 0.22 : 0.34), T + (portrait ? 92 : 12),
      Math.min(360, (R - L) * (portrait ? 0.56 : 0.32)), 16),
    element('minimap', R - 16 - minimapPx, T + 12, minimapPx, minimapPx),
    element('menu_button', R - 16 - minimapPx - 12 - menuPx, T + 12, menuPx, menuPx),
    element('joystick', joyX, joyY, joyPx, joyPx),
    element('potion_button', joyX, joyY - 16 - 52, 52, 52),
    element('main_attack', mainCx - mainPx / 2, mainCy - mainPx / 2, mainPx, mainPx),
  ];
  for (const slot of FAN_SLOTS) {
    const rad = (slot.angleDeg * Math.PI) / 180;
    const cx = mainCx + fanR * Math.cos(rad);
    const cy = mainCy + fanR * Math.sin(rad);
    elements.push(element(slot.id, cx - slotPx / 2, cy - slotPx / 2, slotPx, slotPx));
  }

  const layout = {
    orientation,
    viewport: Object.freeze({ width: W, height: H }),
    elements: Object.freeze(elements),
    joystick: Object.freeze({
      deadzone: TOUCH_SPEC.joystickDeadzone,
      knobDiameterPx: round2(joyPx * knobRatio),
      travelRadiusPx: round2(joyPx / 2 - (joyPx * knobRatio) / 2),
    }),
    fan: Object.freeze({
      centerId: 'main_attack',
      radiusPx: fanR,
      slotPx,
      anglesDeg: Object.freeze(FAN_SLOTS.map((s) => s.angleDeg)),
    }),
  };
  // 자체 검증 실패 시 레이아웃을 내보내지 않는다.
  return validateLayout(layout).ok ? Object.freeze(layout) : null;
}

function shapesTooClose(a, b, gap) {
  if (a.shape === 'circle' && b.shape === 'circle') {
    return Math.hypot(a.center.x - b.center.x, a.center.y - b.center.y)
      < a.rect.w / 2 + b.rect.w / 2 + gap;
  }
  if (a.shape === 'circle' || b.shape === 'circle') {
    const c = a.shape === 'circle' ? a : b;
    const r = (a.shape === 'circle' ? b : a).rect;
    const nx = Math.max(r.x, Math.min(c.center.x, r.x + r.w));
    const ny = Math.max(r.y, Math.min(c.center.y, r.y + r.h));
    return Math.hypot(c.center.x - nx, c.center.y - ny) < c.rect.w / 2 + gap;
  }
  return a.rect.x - gap < b.rect.x + b.rect.w && b.rect.x - gap < a.rect.x + a.rect.w
    && a.rect.y - gap < b.rect.y + b.rect.h && b.rect.y - gap < a.rect.y + a.rect.h;
}

export function validateLayout(input) {
  const errors = [];
  const layout = snapshot(input, LAYOUT_KEYS);
  if (!layout) return { ok: false, errors: ['layout:not-plain-object'] };
  for (const k of LAYOUT_KEYS) if (!(k in layout)) errors.push(`layout:missing:${k}`);

  if (!ORIENTATIONS.includes(layout.orientation)) errors.push('orientation:unregistered');
  const vp = snapshot(layout.viewport, ['width', 'height']);
  if (!vp || !finiteIn(vp.width, MIN_VIEWPORT, MAX_VIEWPORT)
      || !finiteIn(vp.height, MIN_VIEWPORT, MAX_VIEWPORT)) {
    errors.push('viewport:bad');
  } else if (ORIENTATIONS.includes(layout.orientation)) {
    const expect = vp.height >= vp.width ? 'portrait' : 'landscape';
    if (layout.orientation !== expect) errors.push('orientation:mismatch-viewport');
  }

  const joy = snapshot(layout.joystick, JOYSTICK_KEYS);
  if (!joy) errors.push('joystick:not-plain-object');
  else {
    if (!finiteIn(joy.deadzone, 0, 0.9) || joy.deadzone >= 1) errors.push('joystick:deadzone');
    if (!finiteIn(joy.knobDiameterPx, TOUCH_SPEC.minTargetPx, 200)) errors.push('joystick:knob');
    if (!finiteIn(joy.travelRadiusPx, 8, 120)) errors.push('joystick:travel');
  }

  const fan = snapshot(layout.fan, FAN_KEYS);
  if (!fan) errors.push('fan:not-plain-object');
  else {
    if (fan.centerId !== 'main_attack') errors.push('fan:center');
    if (!finiteIn(fan.radiusPx, 64, 200)) errors.push('fan:radius');
    if (!finiteIn(fan.slotPx, TOUCH_SPEC.minTargetPx, 96)) errors.push('fan:slot-px');
    if (!denseArray(fan.anglesDeg) || fan.anglesDeg.length !== FAN_SLOTS.length) {
      errors.push('fan:angles-length');
    } else {
      fan.anglesDeg.forEach((a, i) => {
        if (a !== FAN_SLOTS[i].angleDeg) errors.push(`fan:angle:${i}`);
      });
    }
  }

  if (!denseArray(layout.elements) || layout.elements.length !== ELEMENT_IDS.length) {
    errors.push('elements:length');
    return { ok: false, errors };
  }
  const seen = new Set();
  const rects = [];
  layout.elements.forEach((raw, i) => {
    const e = snapshot(raw, ELEMENT_KEYS);
    if (!e) { errors.push(`element:${i}:not-plain-object`); return; }
    if (typeof e.id !== 'string' || !ID_RE.test(e.id) || !ELEMENT_IDS.includes(e.id)) {
      errors.push(`element:${i}:unregistered-id`); return;
    }
    if (seen.has(e.id)) errors.push(`element:duplicate:${e.id}`);
    seen.add(e.id);
    if (e.labelKo !== LABELS_KO[e.id]) errors.push(`element:${e.id}:label`);
    if (typeof e.labelKo === 'string' && (!HANGUL_RE.test(e.labelKo) || LATIN_RE.test(e.labelKo))) {
      errors.push(`element:${e.id}:label-not-korean`);
    }
    if (e.interactive !== INTERACTIVE.has(e.id)) errors.push(`element:${e.id}:interactive`);
    if (e.shape !== (ROUND.has(e.id) ? 'circle' : 'rect')) errors.push(`element:${e.id}:shape`);
    const r = snapshot(e.rect, RECT_KEYS);
    const c = snapshot(e.center, CENTER_KEYS);
    if (!r || !c) { errors.push(`element:${e.id}:rect`); return; }
    if (![r.x, r.y, r.w, r.h, c.x, c.y].every((n) => Number.isFinite(n))) {
      errors.push(`element:${e.id}:non-finite`); return;
    }
    if (r.w <= 0 || r.h <= 0 || r.w > 400 || r.h > 400) errors.push(`element:${e.id}:size`);
    if (e.interactive && (r.w < TOUCH_SPEC.minTargetPx || r.h < TOUCH_SPEC.minTargetPx)) {
      errors.push(`element:${e.id}:touch-too-small`);
    }
    if (e.shape === 'circle' && Math.abs(r.w - r.h) > 0.01) errors.push(`element:${e.id}:not-circle`);
    if (Math.abs(c.x - (r.x + r.w / 2)) > 0.01 || Math.abs(c.y - (r.y + r.h / 2)) > 0.01) {
      errors.push(`element:${e.id}:center-mismatch`);
    }
    if (vp && (r.x < 0 || r.y < 0 || r.x + r.w > vp.width || r.y + r.h > vp.height)) {
      errors.push(`element:${e.id}:out-of-viewport`);
    }
    rects.push({ id: e.id, interactive: e.interactive, shape: e.shape, rect: r, center: c });
  });
  for (const id of ELEMENT_IDS) if (!seen.has(id)) errors.push(`elements:missing:${id}`);

  // 인터랙티브 요소끼리 최소 간격 포함 겹침 금지 (원형은 원 거리 기준)
  const actives = rects.filter((r) => r.interactive);
  for (let i = 0; i < actives.length; i++) {
    for (let j = i + 1; j < actives.length; j++) {
      if (shapesTooClose(actives[i], actives[j], TOUCH_SPEC.minGapPx)) {
        errors.push(`overlap:${actives[i].id}:${actives[j].id}`);
      }
    }
  }

  // 부채꼴 슬롯이 중심에서 반경/각도 규격대로 놓였는지 대조
  const main = rects.find((r) => r.id === 'main_attack');
  if (main && fan && finiteIn(fan.radiusPx, 64, 200)) {
    for (const slot of FAN_SLOTS) {
      const el = rects.find((r) => r.id === slot.id);
      if (!el) continue;
      const rad = (slot.angleDeg * Math.PI) / 180;
      const ex = main.center.x + fan.radiusPx * Math.cos(rad);
      const ey = main.center.y + fan.radiusPx * Math.sin(rad);
      if (Math.abs(el.center.x - ex) > 0.6 || Math.abs(el.center.y - ey) > 0.6) {
        errors.push(`fan:position:${slot.id}`);
      }
    }
  }
  // 조이스틱은 좌하단, 스킬 휠 중심은 우하단 (엄지 규격)
  const joyEl = rects.find((r) => r.id === 'joystick');
  if (joyEl && vp && !(joyEl.center.x < vp.width / 2 && joyEl.center.y > vp.height / 2)) {
    errors.push('joystick:not-bottom-left');
  }
  if (main && vp && !(main.center.x > vp.width / 2 && main.center.y > vp.height / 2)) {
    errors.push('main_attack:not-bottom-right');
  }
  return { ok: errors.length === 0, errors };
}

export function validateCatalog() {
  const errors = [];
  const layouts = [];
  for (const preset of VIEWPORT_PRESETS) {
    const layout = planLayout({ width: preset.width, height: preset.height });
    if (!layout) { errors.push(`preset:${preset.id}:no-layout`); continue; }
    const v = validateLayout(layout);
    if (!v.ok) errors.push(`preset:${preset.id}:${v.errors.join(',')}`);
    layouts.push({ presetId: preset.id, orientation: layout.orientation });
  }
  const orientations = new Set(layouts.map((l) => l.orientation));
  if (!orientations.has('portrait') || !orientations.has('landscape')) {
    errors.push('catalog:orientation-coverage');
  }
  return { ok: errors.length === 0, errors, layouts };
}

// 터치 지점 -> 요소. 조이스틱은 데드존 적용 정규화 벡터 동반.
// 무효 입력/레이아웃은 null, 빈 곳은 { id: null }.
export function resolveTouch(layoutInput, pointInput) {
  if (!validateLayout(layoutInput).ok) return null;
  const p = snapshot(pointInput, CENTER_KEYS);
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  const { width: W, height: H } = layoutInput.viewport;
  if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) return null;
  for (const e of layoutInput.elements) {
    if (!e.interactive) continue;
    const inside = e.shape === 'circle'
      ? Math.hypot(p.x - e.center.x, p.y - e.center.y) <= e.rect.w / 2
      : p.x >= e.rect.x && p.x <= e.rect.x + e.rect.w
        && p.y >= e.rect.y && p.y <= e.rect.y + e.rect.h;
    if (!inside) continue;
    if (e.id !== 'joystick') return Object.freeze({ id: e.id, labelKo: e.labelKo });
    const radius = e.rect.w / 2;
    let dx = (p.x - e.center.x) / radius;
    let dy = (p.y - e.center.y) / radius;
    const mag = Math.hypot(dx, dy);
    if (mag <= layoutInput.joystick.deadzone) {
      return Object.freeze({ id: 'joystick', labelKo: e.labelKo, vector: Object.freeze({ x: 0, y: 0 }), magnitude: 0 });
    }
    if (mag > 1) { dx /= mag; dy /= mag; }
    return Object.freeze({
      id: 'joystick', labelKo: e.labelKo,
      vector: Object.freeze({ x: round2(dx), y: round2(dy) }),
      magnitude: round2(Math.min(1, mag)),
    });
  }
  return Object.freeze({ id: null });
}

export function getElement(layoutInput, id) {
  if (typeof id !== 'string' || !ELEMENT_IDS.includes(id)) return null;
  if (!validateLayout(layoutInput).ok) return null;
  return layoutInput.elements.find((e) => e.id === id) || null;
}
