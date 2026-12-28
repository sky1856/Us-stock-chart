/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 → 2막 — ② 성문 언덕길 「아덴 외성 성문 경비병」 대화창
 * act1_arden_gate.js  (DOM 전용 · 의존성 0 · 100% 한글 · 2026-12-28)
 * ─────────────────────────────────────────────────────────────────────────────
 * · ② 성문 언덕길 동쪽 끝(아덴 외성 성문 앞)에서 경비병과 대화 →
 *     [아덴 외성 구경하기 →]  (정찰대장 토벌 전 · PR #901 잠금 대사 유지)
 *     [아덴 외성으로 들어가기 →] (정찰대장 토벌 후 · 2막 개방)
 *   → 같은 2막 페이지 act2_arden.html 로 이동한다.
 * · 단일 기준표: act1_arden_road_darkengine.ARDEN_GATE_LINK (getSpec() 으로 주입)
 * · 화법: act1.html 의 NPC 대화 카드 클래스(.a1-nt-card 등)를 그대로 재사용 —
 *         다크 에스프레소 + 앤틱 골드 1px · 100% 한글 · 새 CSS 는 오버레이 배치만.
 * · 사용:
 *     const gate = createArdenGate({ getSpec, onGo(isOpen), onClose() });
 *     gate.open({ open: false });  gate.close();  gate.state();
 * ========================================================================== */
export const MODULE_ID = 'act1_arden_gate';
export const MODULE_VERSION = '1.0.0';

const STYLE_ID = 'a1ArdenGateStyle';
const FALLBACK_SPEC = Object.freeze({
  id: 'arden_outer_gate', to: 'arden_outer', page: 'act2_arden.html', url: './act2_arden.html',
  guard: Object.freeze({ role: '성문 경비', name: '아덴 외성 성문 경비병' }),
  prompt: '성문 경비병과 대화',
  labels: Object.freeze({ locked: '아덴 외성 구경하기 →', open: '아덴 외성으로 들어가기 →' }),
  lines: Object.freeze({
    locked: '아덴 외성 성문 — 경비병이 통행을 통제한다. 성문 너머로 아덴 대도시가 펼쳐진다.',
    open: '아덴성의 인장이 찍힌 명령서를 지녔군. 성문을 열어 주겠다 — 아덴 외성 대도시로 들어가 보게.'
  }),
  notes: Object.freeze({
    locked: '<span class="ng">통행 통제</span> — 동쪽 망루의 잿빛 깃발을 걷어 내기 전까지 성문 안으로는 들이지 않는다. 다만 성문 밖에서 <b>아덴 외성</b>을 둘러보는 것은 허락하지. (2막 개방 예정)',
    open: '<span class="ok">성문 개방</span> — 정찰대장을 꺾었다. 아덴 외성 대도시로 들어가는 길이 열렸다.'
  })
});

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const css = document.createElement('style');
  css.id = STYLE_ID;
  css.textContent =
    '#a1ArdenGate{position:fixed;inset:0;z-index:58;display:flex;align-items:center;justify-content:flex-start;' +
    'padding:calc(10px + env(safe-area-inset-top,0px)) calc(14px + env(safe-area-inset-right,0px)) calc(10px + env(safe-area-inset-bottom,0px)) calc(clamp(18px,4vw,64px) + env(safe-area-inset-left,0px));' +
    'background:radial-gradient(120% 100% at 50% 38%,rgba(13,11,9,.46) 0%,rgba(6,5,4,.78) 100%);}' +
    '@media (max-width:1100px){#a1ArdenGate{justify-content:center;padding-left:calc(14px + env(safe-area-inset-left,0px));}}' +
    '#a1ArdenGate.a1-hidden{display:none !important;}' +
    '#a1ArdenGate .a1-nt-card{animation:a1GatePop .22s cubic-bezier(.2,1.15,.4,1);}' +
    '@keyframes a1GatePop{from{opacity:0;transform:translateY(9px) scale(.985);}to{opacity:1;transform:none;}}' +
    '#a1ArdenGate .ag-gateart{display:flex;align-items:center;gap:8px;margin:0 0 9px;padding:6px 10px;border-radius:9px;' +
    'border:1px solid rgba(226,181,106,.26);background:linear-gradient(180deg,rgba(46,33,20,.62),rgba(16,12,8,.62));' +
    'font-size:11px;color:#d6c8ac;letter-spacing:.02em;line-height:1.4;}' +
    '#a1ArdenGate .ag-gateart b{font-family:var(--serif,serif);font-size:12.5px;color:#f6dca0;letter-spacing:.04em;}' +
    '#a1ArdenGate .ag-gateart i{font-style:normal;flex:none;width:7px;height:7px;transform:rotate(45deg);' +
    'background:linear-gradient(135deg,#ffe2a1,#b8862f);box-shadow:0 0 6px rgba(226,180,96,.7);}' +
    '@media (max-height:420px){#a1ArdenGate .ag-gateart{margin-bottom:6px;padding:4px 8px;font-size:10px;}}';
  (document.head || document.documentElement).appendChild(css);
}

export function createArdenGate(opts = {}) {
  const getSpec = typeof opts.getSpec === 'function' ? opts.getSpec : function () { return null; };
  const onGo = typeof opts.onGo === 'function' ? opts.onGo : function () {};
  const onCloseCb = typeof opts.onClose === 'function' ? opts.onClose : function () {};

  const st = { open: false, opens: 0, closes: 0, go: 0, openState: false, mounted: false, last: null };
  let root = null, elName = null, elRole = null, elLine = null, elNote = null, elGo = null, elClose = null, elCloseX = null;

  function specNow() {
    const s = getSpec();
    return {
      url: (s && s.url) || FALLBACK_SPEC.url,
      guard: Object.assign({}, FALLBACK_SPEC.guard, (s && s.guard) || {}),
      labels: Object.assign({}, FALLBACK_SPEC.labels, (s && s.labels) || {}),
      lines: Object.assign({}, FALLBACK_SPEC.lines, (s && s.lines) || {}),
      notes: Object.assign({}, FALLBACK_SPEC.notes, (s && s.notes) || {})
    };
  }

  function build() {
    if (root || typeof document === 'undefined') return !!root;
    ensureStyle();
    root = document.createElement('div');
    root.id = 'a1ArdenGate';
    root.className = 'a1-hidden';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'agName');
    root.innerHTML =
      '<div class="a1-nt-card" id="agCard">' +
        '<div class="a1-nt-head">' +
          '<span class="a1-nt-role" id="agRole"></span>' +
          '<span class="a1-nt-name" id="agName"></span>' +
          '<button type="button" class="a1-nt-x" id="agCloseX" aria-label="대화 닫기">×</button>' +
        '</div>' +
        '<div class="ag-gateart"><i aria-hidden="true"></i><b>아덴 외성 성문</b><span>— 쌍탑과 쇠창살 너머로 아덴 대도시가 펼쳐진다</span></div>' +
        '<p class="a1-nt-line" id="agLine"></p>' +
        '<div class="a1-nt-note" id="agNote"></div>' +
        '<div class="a1-nt-actions">' +
          '<button type="button" class="a1-nt-btn primary" id="agGo"></button>' +
          '<button type="button" class="a1-nt-btn" id="agClose">닫기</button>' +
        '</div>' +
        '<div class="a1-nt-foot"><span>아덴 외성 대도시 · 《꺼져가는 등불의 순례》 2막</span></div>' +
      '</div>';
    document.body.appendChild(root);
    elName = root.querySelector('#agName'); elRole = root.querySelector('#agRole');
    elLine = root.querySelector('#agLine'); elNote = root.querySelector('#agNote');
    elGo = root.querySelector('#agGo'); elClose = root.querySelector('#agClose'); elCloseX = root.querySelector('#agCloseX');
    elClose.addEventListener('click', function () { close(); });
    elCloseX.addEventListener('click', function () { close(); });
    elGo.addEventListener('click', function () {
      const isOpen = !!st.openState;
      st.go++;
      st.last = { action: 'go', open: isOpen, at: Date.now() };
      onGo(isOpen);
    });
    root.addEventListener('click', function (e) { if (e.target === root) close(); });
    st.mounted = true;
    return true;
  }

  function open(arg) {
    if (!build()) return false;
    const o = arg || {};
    const sp = specNow();
    st.openState = !!o.open;
    elRole.textContent = sp.guard.role || FALLBACK_SPEC.guard.role;
    elName.textContent = sp.guard.name || FALLBACK_SPEC.guard.name;
    elLine.textContent = st.openState ? sp.lines.open : sp.lines.locked;
    elNote.innerHTML = st.openState ? sp.notes.open : sp.notes.locked;
    elGo.textContent = st.openState ? sp.labels.open : sp.labels.locked;
    elGo.setAttribute('data-mode', st.openState ? 'open' : 'visit');
    root.classList.remove('a1-hidden');
    root.setAttribute('aria-hidden', 'false');
    st.open = true; st.opens++;
    st.last = { action: 'open', open: st.openState, at: Date.now() };
    try { const b = elGo; if (b && b.focus) b.focus({ preventScroll: true }); } catch (e) {}
    return true;
  }

  function close() {
    if (!st.open) return false;
    if (root) { root.classList.add('a1-hidden'); root.setAttribute('aria-hidden', 'true'); }
    st.open = false; st.closes++;
    st.last = { action: 'close', at: Date.now() };
    try { onCloseCb(); } catch (e) {}
    return true;
  }

  function state() {
    const sp = specNow();
    return {
      module: MODULE_ID, version: MODULE_VERSION, open: st.open, opens: st.opens, closes: st.closes, go: st.go,
      openState: st.openState, mounted: st.mounted, url: sp.url, last: st.last,
      visible: !!(root && !root.classList.contains('a1-hidden')),
      title: elName ? elName.textContent : null,
      role: elRole ? elRole.textContent : null,
      line: elLine ? elLine.textContent : null,
      note: elNote ? elNote.textContent : null,
      goLabel: elGo ? elGo.textContent : null,
      goMode: elGo ? elGo.getAttribute('data-mode') : null
    };
  }

  return { open, close, state, MODULE_ID, MODULE_VERSION };
}

export default createArdenGate;
