// 시드 난수 — 결정론. 모든 무작위는 이 파일을 지난다(Math.random 금지).
export function createRng(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  return {
    state() { return s >>> 0; },
    restore(v) { s = (v >>> 0) || 0x9e3779b9; },
    next() {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(n) { return n <= 0 ? 0 : Math.floor(this.next() * n); },
    pick(arr) { return arr[this.int(arr.length)]; },
    chance(p) { return this.next() < p; },
    range(a, b) { return a + this.next() * (b - a); },
  };
}

export function newSeed() {
  // 화면 첫 진입에서만 시각을 섞는다. 게임 내부 난수는 전부 시드를 지난다.
  return (Date.now() ^ (Math.floor(performance.now() * 1000) << 0)) >>> 0;
}
