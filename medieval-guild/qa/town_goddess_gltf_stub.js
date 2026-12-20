// town_goddess_gltf_stub.js — 초코 여신 GLB 회귀 테스트용 GLTFLoader 스텁.
// 실제 네트워크·GLB 파싱 없이 로더 콜백(onLoad/onError) 도착 시점을 테스트가 직접 제어한다.
export class GLTFLoader {
  constructor() { this.manager = null; }
  load(url, onLoad, onProgress, onError) {
    GLTFLoader.calls.push({ url, onLoad, onError });
  }
}
GLTFLoader.calls = [];
GLTFLoader.reset = function () { GLTFLoader.calls = []; };
GLTFLoader.last = function () { return GLTFLoader.calls[GLTFLoader.calls.length - 1] || null; };
