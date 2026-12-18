// node:fs 최소 셰임 — node 전용 뮤즈 단위 테스트 원문을 브라우저에서 그대로 실행하기 위한 것.
// 테스트가 소스 파일을 readFileSync(new URL('../src/...', import.meta.url))로 읽을 때 동기 XHR로 대신 읽는다.
export function readFileSync(pathOrUrl, encoding) {
  const url = typeof pathOrUrl === 'string' ? pathOrUrl : String(pathOrUrl);
  const xhr = new XMLHttpRequest();
  xhr.open('GET', url, false);
  xhr.send(null);
  if (xhr.status >= 400 || (xhr.status === 0 && !xhr.responseText)) throw new Error('readFileSync 실패: ' + url + ' (' + xhr.status + ')');
  return encoding ? xhr.responseText : xhr.response;
}

export default { readFileSync };
