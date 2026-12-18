// node:url 최소 셰임 — 뮤즈 단위 테스트 원문을 브라우저에서 그대로 실행하기 위한 것.
export function fileURLToPath(u) { return typeof u === 'string' ? u : String(u); }
export function pathToFileURL(p) { return new URL(String(p)); }
export default { fileURLToPath, pathToFileURL };
