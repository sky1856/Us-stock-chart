// 표기 — 숫자는 여기서만 문자열이 된다. 화면은 산술하지 않는다.
const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });
const nfInt = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });

export function silver(n) {
  const v = Math.round(n * 10) / 10;
  return nf.format(v);
}
/** 화면 표시용 은화 정수 포맷(지훈님 요청 — 305.20896 → 305). 장부 원본·정산 계산에는 쓰지 않는다. */
export function silverInt(n) {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : 0;
  return nfInt.format(v === 0 ? 0 : v);
}
/** 표시용 부호 정수 포맷(장부 순증감 등). */
export function signedInt(n, unit = '') {
  const v = typeof n === 'number' && Number.isFinite(n) ? Math.trunc(n) : 0;
  if (v === 0) return '0' + unit;
  return (v > 0 ? '+' : '−') + nfInt.format(Math.abs(v)) + unit;
}
export function integer(n) { return new Intl.NumberFormat('ko-KR').format(Math.round(n)); }
export function signed(n, unit = '') {
  const v = Math.round(n * 10) / 10;
  if (v === 0) return '0' + unit;
  return (v > 0 ? '+' : '−') + nf.format(Math.abs(v)) + unit;
}
export function pct(x, digits = 0) { return (x * 100).toFixed(digits) + '%'; }
export function pctChange(now, ref) {
  if (!ref) return '';
  const d = (now - ref) / ref;
  return (d > 0 ? '▲' : d < 0 ? '▼' : '·') + Math.abs(d * 100).toFixed(0) + '%';
}
export function mult(m) { return '×' + (Math.round(m * 100) / 100).toFixed(2); }
export function dirArrow(dir) { return dir === 'up' ? '▲' : dir === 'down' ? '▼' : '·'; }
export function gradeName(g) { return ({ gossip: '풍문', info: '정보', fact: '확답' })[g] || g; }
export function choiceName(c) {
  return ({ contract: '계약 이행', delay: '지연 납품', greed: '현물 폭리', break: '파기', spot: '현물 판매' })[c] || c;
}
export function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
export function roman(n) {
  return ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'][n - 1] || String(n);
}
