// legacy_gate_v90.js — 구 무역 단계(MARKET/ROUTE/TRANSIT/COMBAT/SETTLE) 구세이브 → 거점 마을 복귀 게이트(순수 모듈 · DOM 없음)
// v90 보완(DOT ③)
//  · 예전 게이트 버튼은 TITLE 전용 START_GAME 을 보내 can=false(죽은 버튼)였고, 1회 플래그(legacyGateShown) 때문에
//    다음 렌더에서 카드가 사라졌다. 여기서는 단계 판정·안내 마크업·행동 이름을 순수 함수로 고정하고,
//    실제 상태 전이는 fsm 의 명시적 마이그레이션 인텐트 LEGACY_TO_VILLAGE 가 담당한다(원장·자산 보존·거점 마을 복귀).
//  · 이 파일은 qa/test_bag_icon_legibility_v90.js 가 Node 에서 그대로 import 해 반복 렌더·버튼 회귀를 검사한다.

export const LEGACY_MERCHANT_PHASES = Object.freeze(['MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE']);
export const LEGACY_GATE_ACTION = 'legacy-village';
export const LEGACY_GATE_INTENT = 'LEGACY_TO_VILLAGE';

/** 구 무역 단계(이전 여정 화면)에 머문 구세이브인지. TITLE/ENDING/DUNGEON/HUB 은 해당 없음. */
export function isLegacyMerchantPhase(phase) {
  return LEGACY_MERCHANT_PHASES.includes(phase);
}

/** 거점 마을 안내 게이트 카드 마크업 — 반복 렌더에서도 항상 같은 마크업을 다시 그린다(1회 플래그 없음). */
export function legacyGateHtml() {
  return `<section class="sw-title"><div class="sw-title-copy"><span class="sw-kicker">DARK SALT</span><h1>다크 솔트</h1><p>잿빛 성소가 당신을 기다립니다.<br>아르덴 성 거점 마을에서 심연으로 출정하세요.</p></div><div class="sw-title-actions"><button class="sw-btn sw-primary" data-act="${LEGACY_GATE_ACTION}">심연으로 내려간다</button></div></section>`;
}

/** 렌더 결과(순수) — visible=true 이면 stage 에 html 을 매번 다시 쓴다. */
export function legacyGateView(state) {
  const phase = state && state.phase;
  const visible = isLegacyMerchantPhase(phase);
  return visible ? { visible: true, phase, html: legacyGateHtml(), action: LEGACY_GATE_ACTION, intent: LEGACY_GATE_INTENT } : { visible: false, phase, html: '', action: null, intent: null };
}
