// 표기 — 숫자는 여기서만 문자열이 된다. 화면은 산술하지 않는다.
const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

export function silver(n) {
  const v = Math.round(n * 10) / 10;
  return nf.format(v);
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
