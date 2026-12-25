// marker_lifecycle_v49.js — 《다크 솔트》 ?v=89 (DOT RECHECK #7993559286) marker 겹침 감시자 수명주기
//   · v48UpdateMarkers 의 "마커 rect 캐시 즉시 무효화" 감시자(MutationObserver + window/visualViewport/mediaQuery 리스너)를
//     attach()/detach() 가 한 쌍인 그룹으로 묶는다.
//   · attach() 는 싱글톤(이미 붙어 있으면 중복 부착 0) · detach() 는 등록한 리스너를 전부 removeEventListener 하고
//     observer.disconnect() 후 참조를 비운다 → 100회 enter/leave 누수 0.
//   · DOM · MutationObserver 는 주입(env)으로 받아 브라우저 없이 Node 단위 테스트가 가능하다.
//   · classifyMarkerMutations() 는 레코드 배열 → 무효화 사유('resize' 는 리스너가 직접 호출) 문자열 판정 순수 함수.

/** MutationObserver 레코드에서 마커 rect 캐시를 무효화할 사유를 판정한다. 없으면 ''. */
export function classifyMarkerMutations(records, watchSel) {
  for (let i = 0; i < (records ? records.length : 0); i += 1) {
    const r = records[i];
    if (!r) continue;
    if (r.type === 'childList') {
      for (const n of r.addedNodes || []) {
        if (!n || n.nodeType !== 1) continue;
        if ((n.matches && n.matches(watchSel)) || (n.querySelector && n.querySelector(watchSel))) return 'class';
      }
      continue;
    }
    const t = r.target;
    if (!t || !t.matches || !t.matches(watchSel)) continue;
    if (r.attributeName === 'style' && t.classList && t.classList.contains('dg-vlabel')) {
      // .dg-vlabel 은 위치(transform)를 매 프레임 갱신한다 → 표시 여부(pointerEvents)가 바뀔 때만 무효화.
      const pe = (t.style && t.style.pointerEvents) || '';
      if (pe === t._vPrevPE) continue;
      t._vPrevPE = pe;
      return 'label-vis';
    }
    return (r.attributeName === 'class' && t.classList && t.classList.contains('dg-vlabel')) ? 'near' : 'class';
  }
  return '';
}

/**
 * 마커 rect 무효화 감시자 그룹.
 * env: { win, doc, MutationObserverCtor, invalidate, watchSel, rootId }
 *   - rootId(기본 'dungeon') 가 있으면 document.body 대신 그 루트만 subtree 감시(범위 축소).
 */
export function createMarkerWatcherGroup(env = {}) {
  const win = env.win || null;
  const doc = env.doc || null;
  const MO = env.MutationObserverCtor || null;
  const invalidate = typeof env.invalidate === 'function' ? env.invalidate : () => {};
  const watchSel = env.watchSel || '';
  const rootId = env.rootId || 'dungeon';

  let attached = false;
  let listenerCount = 0;
  let observerActive = false;
  let attachCount = 0;
  let detachCount = 0;
  let maxLive = 0;
  let observedTarget = null;
  let mo = null;
  const removers = [];

  function addListener(target, type, fn, opts) {
    if (!target || typeof target.addEventListener !== 'function') return false;
    try { target.addEventListener(type, fn, opts); } catch (e) { return false; }
    listenerCount += 1;
    if (listenerCount + (observerActive ? 1 : 0) > maxLive) maxLive = listenerCount + (observerActive ? 1 : 0);
    removers.push(() => {
      try { target.removeEventListener(type, fn, opts); } catch (e) { /* noop */ }
      listenerCount -= 1;
    });
    return true;
  }

  function attach() {
    if (attached) return false; // 싱글톤 — 이미 감시 중이면 중복 등록 0
    attached = true;
    attachCount += 1;
    const inv = (why) => invalidate(why);
    addListener(win, 'resize', () => inv('resize'), { passive: true });
    addListener(win, 'orientationchange', () => inv('orientationchange'), { passive: true });
    try {
      if (win && win.visualViewport) addListener(win.visualViewport, 'resize', () => inv('safe-area'), { passive: true });
    } catch (e) { /* noop */ }
    try {
      const mqO = win && win.matchMedia ? win.matchMedia('(orientation: portrait)') : null;
      if (mqO && mqO.addEventListener) addListener(mqO, 'change', () => inv('safe-area'));
    } catch (e) { /* noop */ }
    try {
      if (typeof MO === 'function') {
        const target = (doc && ((doc.getElementById && rootId && doc.getElementById(rootId)) || doc.body)) || null;
        if (target) {
          mo = new MO((records) => {
            const why = classifyMarkerMutations(records, watchSel);
            if (why) invalidate(why);
          });
          mo.observe(target, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] });
          observerActive = true;
          observedTarget = target;
          if (listenerCount + 1 > maxLive) maxLive = listenerCount + 1;
        } else {
          mo = null;
        }
      }
    } catch (e) { mo = null; observerActive = false; observedTarget = null; }
    return true;
  }

  function detach() {
    if (!attached) return false;
    attached = false;
    detachCount += 1;
    while (removers.length) {
      const r = removers.pop();
      try { r(); } catch (e) { /* noop */ }
    }
    if (mo) { try { mo.disconnect(); } catch (e) { /* noop */ } }
    mo = null;
    observerActive = false;
    observedTarget = null;
    return true;
  }

  return {
    attach,
    detach,
    get attached() { return attached; },
    get listenerCount() { return listenerCount; },
    get observerActive() { return observerActive; },
    get attachCount() { return attachCount; },
    get detachCount() { return detachCount; },
    get maxLive() { return maxLive; },
    get liveCount() { return listenerCount + (observerActive ? 1 : 0); },
    get observedTarget() { return observedTarget; },
  };
}

/**
 * 오버레이 일시정지 MutationObserver(app) 수명주기 컨트롤러.
 * env: { doc, MutationObserverCtor, onChange, ids, attributeFilter }
 *   - ensure(): 싱글톤 observer + 이미 관찰 중인 노드는 다시 observe 하지 않는다(중복 0).
 *   - dispose(): disconnect() 후 모든 참조를 비운다 → 100회 enter/leave 누수 0.
 */
export function createPauseObserverController(env = {}) {
  const doc = env.doc || null;
  const MO = env.MutationObserverCtor || null;
  const onChange = typeof env.onChange === 'function' ? env.onChange : () => {};
  const ids = env.ids || [];
  const filter = env.attributeFilter || ['hidden', 'style', 'class'];

  let observer = null;
  let observerActive = false;
  let ensureCount = 0;
  let disposeCount = 0;
  let observeAdds = 0;
  let maxObservers = 0;
  const observed = new Set();

  function ensure() {
    if (typeof MO !== 'function' || !doc) return false;
    ensureCount += 1;
    if (!observer) {
      observer = new MO(() => onChange());
      maxObservers = Math.max(maxObservers, 1);
    }
    for (const id of ids) {
      const n = doc.getElementById ? doc.getElementById(id) : null;
      if (!n || observed.has(n)) continue;
      observed.add(n);
      try {
        observer.observe(n, { attributes: true, attributeFilter: filter });
        observerActive = true;
        observeAdds += 1;
      } catch (e) { /* noop */ }
    }
    return !!observer;
  }

  function dispose() {
    if (!observer) { observed.clear(); observerActive = false; return false; }
    disposeCount += 1;
    try { observer.disconnect(); } catch (e) { /* noop */ }
    observer = null;
    observed.clear();
    observerActive = false;
    return true;
  }

  return {
    ensure,
    dispose,
    get observerActive() { return observerActive; },
    get observedCount() { return observed.size; },
    get ensureCount() { return ensureCount; },
    get disposeCount() { return disposeCount; },
    get observeAdds() { return observeAdds; },
    get maxObservers() { return maxObservers; },
    get liveCount() { return observerActive ? 1 : 0; },
  };
}
