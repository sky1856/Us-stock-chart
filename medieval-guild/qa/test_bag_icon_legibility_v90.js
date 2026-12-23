// test_bag_icon_legibility_v90.js — 《다크 솔트》 가방 아이콘 확대 · 글자 축소 + 첫 진입 옛 상점/개발 문구 정리 정적 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_bag_icon_legibility_v90.js
//
// 1) 장착 슬롯(투구·장갑 등)·가방 24칸 격자 아이콘: 슬롯의 가시 영역 ~72~80% 수준(이미지 박스 92%)으로 확대 + 밝기·대비·뒤광.
// 2) 슬롯 라벨(투구 · 일반 등)은 플레이트 하단 구석의 작은 캡션(절대배치 · 8px/모바일 7px), E 배지·룬 점·강화 숫자도 축소·구석 배치.
// 3) 첫 진입 부트 카드의 구버전 '심연의 상인' 표기·개발 스택 로그 문구(Three.js · WebGL)를 main.js 가 부팅 즉시 교체(index.html 무수정).
// 4) 구 무역 상점·장부 드로어 잔재 DOM 은 던전 진입 시 비우고, 구 무역 화면 안내 문구도 현재 게임 문구로 정리(경제 원장 state.ledger 무손실).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const css = readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8');
const mainJs = readFileSync(path.join(MG, 'src/main.js'), 'utf8');
const uiJs = readFileSync(path.join(MG, 'src/ui.js'), 'utf8');
const stateJs = readFileSync(path.join(MG, 'src/state.js'), 'utf8');
const fsmJs = readFileSync(path.join(MG, 'src/fsm.js'), 'utf8');
const rulesJs = readFileSync(path.join(MG, 'src/dungeon/rules.js'), 'utf8');
const idx = readFileSync(path.join(MG, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function check(name, cond) { if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name); } }

const rule = (src, selector) => {
  const i = src.indexOf(selector);
  if (i < 0) return '';
  const open = src.indexOf('{', i);
  const close = src.indexOf('}', open);
  return open >= 0 && close > open ? src.slice(open + 1, close) : '';
};
const pct = (decl, prop) => {
  const m = decl.match(new RegExp(prop + '\\s*:\\s*([0-9.]+)%'));
  return m ? Number(m[1]) : NaN;
};
const px = (decl, prop) => {
  const m = decl.match(new RegExp(prop + '\\s*:\\s*([0-9.]+)px'));
  return m ? Number(m[1]) : NaN;
};
const brightnessOf = (decl) => {
  const m = decl.match(/brightness\(\s*([0-9.]+)\s*\)/);
  return m ? Number(m[1]) : NaN;
};
const contrastOf = (decl) => {
  const m = decl.match(/contrast\(\s*([0-9.]+)\s*\)/);
  return m ? Number(m[1]) : NaN;
};

/* ── 1) 장착 슬롯 아이콘 확대 + 뒤광 + 밝기/대비 ── */
{
  const img = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .plate-in img{');
  check('슬롯 아이콘 규칙 존재', img.length > 0);
  check('슬롯 아이콘 박스 >= 88% (기존 70% → 확대 · 투명 여백 감안 가시 영역 ~72~80%)', pct(img, 'width') >= 88 && pct(img, 'height') >= 88);
  check('슬롯 아이콘 밝기(>=1.15)·대비(>=1.08) 보정', brightnessOf(img) >= 1.15 && contrastOf(img) >= 1.08);
  check('슬롯 아이콘 등급 뒤광(glow drop-shadow var(--gcol))', /drop-shadow\(\s*0\s+0\s+[0-9.]+px\s+var\(--gcol/.test(img));
  const glow = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot:not(.empty):not(.gbag-locked) .plate-in::before{');
  check('슬롯 은은한 뒤광(radial-gradient) 규칙 존재', glow.length > 0 && /radial-gradient\(/.test(glow) && /pointer-events\s*:\s*none/.test(glow));
  const emptyImg = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot.empty .plate-in img{');
  check('빈 슬롯 아이콘(실루엣) 규칙 유지 — 확대 필터가 새지 않음', /brightness\(0\)\s+invert\(1\)/.test(emptyImg) && /opacity\s*:\s*\.20/.test(emptyImg));
  const lockedImg = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot.gbag-locked .plate-in img{');
  check('잠긴 슬롯(방패·부적) 규칙 유지', /opacity\s*:\s*\.32/.test(lockedImg));
}

/* ── 2) 슬롯 라벨: 하단 구석의 작은 캡션 ── */
{
  const lbl = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .lbl{');
  check('슬롯 라벨 절대배치 + 하단 구석 앵커', /position\s*:\s*absolute/.test(lbl) && /bottom\s*:\s*[0-9.]+px/.test(lbl) && /left\s*:\s*[0-9.]+px/.test(lbl));
  check('슬롯 라벨 마진 제거(플레이트 아래 한 줄 차지 없음)', !/margin-top\s*:\s*4px/.test(lbl) && /margin-top\s*:\s*0/.test(lbl));
  check('슬롯 라벨 데스크톱 글자 <= 9px · 한 줄 말줄임', px(lbl, 'font-size') > 0 && px(lbl, 'font-size') <= 9 && /white-space\s*:\s*nowrap/.test(lbl) && /text-overflow\s*:\s*ellipsis/.test(lbl));
  check('슬롯 라벨 가독 배경(반투명 캡션)', /background\s*:\s*rgba\(/.test(lbl));
  const lblB = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .lbl b{');
  check('슬롯 라벨 b 크기 <= 9px', px(lblB, 'font-size') > 0 && px(lblB, 'font-size') <= 9);
  const lblM = rule(css, '  .dg-drawer[data-tab="equip"] .gbag-slot .lbl{');
  check('모바일 가로 슬롯 라벨 7px 이하', px(lblM, 'font-size') > 0 && px(lblM, 'font-size') <= 7.5);
  const lv = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .lv{');
  check('슬롯 강화 숫자 <= 9px', px(lv, 'font-size') > 0 && px(lv, 'font-size') <= 9);
  const lvM = rule(css, '  .dg-drawer[data-tab="equip"] .gbag-slot .lv{');
  check('모바일 가로 슬롯 강화 숫자 <= 7px', px(lvM, 'font-size') > 0 && px(lvM, 'font-size') <= 7);
}

/* ── 3) 가방 24칸 격자 아이콘 확대 + 뒤광 ── */
{
  const img = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .cin img{');
  check('격자 아이콘 규칙 존재', img.length > 0);
  check('격자 아이콘 박스 >= 88% (기존 72% → 확대)', pct(img, 'width') >= 88 && pct(img, 'height') >= 88);
  check('격자 아이콘 밝기(>=1.15)·대비(>=1.08) 보정', brightnessOf(img) >= 1.15 && contrastOf(img) >= 1.08);
  check('격자 아이콘 등급 뒤광(glow drop-shadow var(--gcol))', /drop-shadow\(\s*0\s+0\s+[0-9.]+px\s+var\(--gcol/.test(img));
  const cin = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .cin{');
  check('격자 셀 뒤광(radial-gradient) 레이어', /radial-gradient\(circle at 50% 48%, rgba\(255,240,205/.test(cin));
  const selCin = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell.sel .cin{');
  check('선택 셀에도 뒤광 레이어 유지', /radial-gradient\(circle at 50% 48%, rgba\(255,240,205/.test(selCin));
  const emptyCin = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell.empty .cin{');
  check('빈 셀 배경은 뒤광 없이 기존 유지', emptyCin.length > 0 && !/255,240,205/.test(emptyCin));
}

/* ── 4) E 배지 · 강화 숫자 · 룬 점: 작게, 구석으로(겹침 없음) ── */
{
  const eqb = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .eqb{');
  check('E 배지 하단 우측 구석 + 축소(<=14px · 글자 <=8px)', /top\s*:\s*auto/.test(eqb) && /bottom\s*:\s*[0-9.]+px/.test(eqb) && /right\s*:\s*[0-9.]+px/.test(eqb) && px(eqb, 'width') > 0 && px(eqb, 'width') <= 14 && px(eqb, 'font-size') > 0 && px(eqb, 'font-size') <= 8);
  const eqbM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .eqb{');
  check('모바일 E 배지 <= 10px · 글자 <= 6px · 하단 구석', px(eqbM, 'width') > 0 && px(eqbM, 'width') <= 10 && px(eqbM, 'font-size') > 0 && px(eqbM, 'font-size') <= 6 && /top\s*:\s*auto/.test(eqbM) && /bottom\s*:\s*[0-9.]+px/.test(eqbM));
  const runes = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .runes{');
  check('룬 점은 상단 우측으로 이동(E 배지와 겹침 0)', /top\s*:\s*[0-9.]+px/.test(runes) && /bottom\s*:\s*auto/.test(runes));
  const runesM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .runes{');
  check('모바일 룬 점도 상단 우측', /top\s*:\s*[0-9.]+px/.test(runesM) && /bottom\s*:\s*auto/.test(runesM));
  const lv = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .lv{');
  check('격자 강화 숫자 <= 10px', px(lv, 'font-size') > 0 && px(lv, 'font-size') <= 10);
  const lvM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .lv{');
  check('모바일 격자 강화 숫자 <= 8px', px(lvM, 'font-size') > 0 && px(lvM, 'font-size') <= 8);
  // v87 계약 — N 배지(신규) 규칙은 그대로(하단 좌측 · 늘어남 차단)
  check('v87 N 배지 계약 유지(.novb top:auto/right:auto · bottom/left 고정)', /\.dg-inv-cell \.novb\{[^}]*top\s*:\s*auto[^}]*right\s*:\s*auto[^}]*bottom\s*:\s*5px[^}]*left\s*:\s*7px/.test(css));
  check('v87 모바일 N 배지 규칙 유지', /\.dg-inv-cell \.novb\{font-size:7px; bottom:2px; left:3px;/.test(css));
}

/* ── 5) 첫 진입 부트 카드 — 구버전 상인 표기·개발 로그 문구 제거(main.js · index.html 무수정) ── */
{
  check('main.js: refreshBootCard 정의', /function refreshBootCard\(\)/.test(mainJs));
  check('main.js: 부트 카드 문구 교체(현재 게임 문구)', /다크 솔트를 펼치는 중<\/b><span>DARK SALT — 잿빛 소금과 피의 채무/.test(mainJs));
  const fnStart = mainJs.indexOf('function refreshBootCard()');
  const fnEnd = mainJs.indexOf('async function main()', fnStart);
  const fnBody = fnStart >= 0 && fnEnd > fnStart ? mainJs.slice(fnStart, fnEnd) : '';
  check('refreshBootCard 안에 구버전 상인·개발 스택 문구 없음', fnBody.length > 0 && !/심연의 상인/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')) && !/Three\.js/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')));
  check('refreshBootCard 안에 WebGL 개발 로그 문구 없음', fnBody.length > 0 && !/WebGL/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')));
  const mainStart = mainJs.indexOf('async function main()');
  const refreshCall = mainJs.indexOf('refreshBootCard();', mainStart);
  const fetchCall = mainJs.indexOf('loadJson(', mainStart);
  check('main() 첫머리에서 데이터 로드 전에 부트 카드 교체', refreshCall > mainStart && fetchCall > refreshCall);
  check('부트 카드의 옛 무역 디오라마 aria-label 도 교체', /setAttribute\('aria-label', '다크 솔트 3D 월드'\)/.test(mainJs));
  // index.html 은 무수정 — 정적 부트 문구는 남아 있어도 부팅 즉시 main.js 가 교체한다.
  check('index.html 무수정 확인(정적 부트 카드 · main.js?v=90 or later)', /src="\.\/src\/main\.js\?v=(\d+)"/.test(idx) && Number((idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/) || [])[1]) >= 90 && idx.indexOf('sw-boot-card') >= 0);
}

/* ── 6) 구 무역 상점·장부 잔재 정리(기능·경제 원장은 무손실) ── */
{
  check('ui.js: 구 무역 화면 안내 문구 제거', uiJs.indexOf('상인 무역 화면은 정리되었습니다') < 0);
  check('ui.js: 이전 여정 안내를 현재 게임 문구로 교체', uiJs.indexOf('잿빛 성소가 당신을 기다립니다.') >= 0);
  const dungeonBranch = uiJs.slice(uiJs.indexOf("if (state.phase === 'DUNGEON') {"), uiJs.indexOf('// Batch 3 — 소금·마차'));
  check('DUNGEON 진입 시 구 상점/장부 드로어 DOM 비움', /dom\.drawer\.hidden\s*=\s*true;\s*dom\.drawer\.innerHTML\s*=\s*'';/.test(dungeonBranch));
  const legacyBranch = uiJs.slice(uiJs.indexOf('if (!ui.legacyMerchantHud'), uiJs.indexOf('syncDungeon(state);', uiJs.indexOf('if (!ui.legacyMerchantHud')));
  check('구 무역 단계 전환 시 드로어·시트 잔재 DOM 비움', /dom\.drawer\.innerHTML\s*=\s*'';/.test(legacyBranch) && /dom\.sheet\.innerHTML\s*=\s*'';/.test(legacyBranch));
  check('경제 원장 state.ledger 스키마 무손실', /ledger:\s*\[\]/.test(stateJs) && /export function pushLedger/.test(stateJs));
  check('Ledger 렌더 경로(레거시 검증용)는 삭제하지 않음', /function ledgerHtml\(/.test(uiJs));
  check('경제/장부 로직 fsm pushLedger 무손실', /pushLedger\(s,/.test(fsmJs) && /s\.ledger\.length/.test(fsmJs));
  check('대장간 상호작용 안내의 옛 "장비 상점" 표기 → 현재 "장비 가방" 으로 정리', rulesJs.indexOf("hint: '장비 가방 · 장착 · 분해'") >= 0 && rulesJs.indexOf('장비 상점') < 0);
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
