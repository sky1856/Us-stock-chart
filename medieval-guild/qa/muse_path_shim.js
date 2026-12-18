// node:path 최소 셰임 — 브라우저에서는 URL 문자열 경로를 그대로 다룬다.
export function dirname(p) { p = String(p); const i = p.lastIndexOf('/'); return i <= 0 ? '/' : p.slice(0, i); }
export function basename(p) { p = String(p); const i = p.lastIndexOf('/'); return i < 0 ? p : p.slice(i + 1); }
export function extname(p) { const b = basename(p); const i = b.lastIndexOf('.'); return i < 0 ? '' : b.slice(i); }
export function join(...parts) {
  const raw = parts.filter((x) => x !== undefined && x !== null && x !== '').map(String).join('/');
  if (/^https?:\/\//.test(raw)) return new URL(raw).href;
  const abs = raw.startsWith('/');
  const out = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); }
    else out.push(seg);
  }
  return (abs ? '/' : '') + out.join('/');
}
export function resolve(...parts) { return join(...parts); }
export default { dirname, basename, extname, join, resolve };
