// test_bag_icon_legibility_v90.js — 《다크 솔트》 가방 아이콘 확대 · 글자 축소 + 첫 진입 옛 상점/개발 문구 정리 + DOT 3건 보완 정적/런타임 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-detect-module medieval-guild/qa/test_bag_icon_legibility_v90.js
//
// 1) 장착 슬롯(투구·장갑 등)·가방 24칸 격자 아이콘: 슬롯의 가시 영역 ~72~80% 수준(이미지 박스 92%)으로 확대 + 밝기·대비·뒤광.
// 2) 슬롯 라벨(투구 · 일반 등)은 플레이트 하단 구석의 작은 캡션(절대배치 · 8px/모바일 7px), E 배지·룬 점·강화 숫자도 축소·구석 배치.
// 3) 첫 진입 부트 카드의 구버전 '심연의 상인' 표기·개발 스택 로그 문구(Three.js · WebGL)를 index.html 정적 마크업에서도 교체,
//    main.js 의 refreshBootCard 는 1회만(중복 호출 제거).
// 4) 구 무역 상점·장부 드로어 잔재 DOM 은 던전 진입 시 비우고, 구 무역 화면 안내 문구도 현재 게임 문구로 정리(경제 원장 state.ledger 무손실).
// 5) v90 보완(DOT ②) — .gem 소켓 점을 상단 우측으로 올려 .lbl 캡션과 수평 겹침 0(슬롯 58px/모바일 가로 56px, 격자 +N/룬/N/E 동시 박스 기하 검산).
// 6) v90 보완(DOT ③) — 구 무역 단계(MARKET/ROUTE/TRANSIT/COMBAT/SETTLE) 구세이브의 legacy gate:
//    TITLE 전용 START_GAME 대신 명시적 마이그레이션 인텐트 LEGACY_TO_VILLAGE 로 원장·자산 보존 + 거점 마을 복귀, 반복 렌더·버튼 회귀.
// 7) v90 보완(사용자 지적) — 1막 아버지 빚·장부 서사와 마을 '상인 거래소' 표기를 《다크 솔트》 다크 판타지 세계관으로 교체(facility id·원장 계약 보존).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { reduce, can } from '../src/fsm.js';
import { createInitialState } from '../src/state.js';
import * as Story from '../src/dungeon/story.js';
import * as Rules from '../src/dungeon/rules.js';
import * as LegacyGate from '../src/dungeon/legacy_gate_v90.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const css = readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8');
const mainJs = readFileSync(path.join(MG, 'src/main.js'), 'utf8');
const uiJs = readFileSync(path.join(MG, 'src/ui.js'), 'utf8');
const stateJs = readFileSync(path.join(MG, 'src/state.js'), 'utf8');
const fsmJs = readFileSync(path.join(MG, 'src/fsm.js'), 'utf8');
const rulesJs = readFileSync(path.join(MG, 'src/dungeon/rules.js'), 'utf8');
const storyJs = readFileSync(path.join(MG, 'src/dungeon/story.js'), 'utf8');
const cutsceneJs = readFileSync(path.join(MG, 'src/dungeon/darkchoco_cutscene_v48.js'), 'utf8');
const banterJs = readFileSync(path.join(MG, 'src/dungeon/banter.js'), 'utf8');
const dungeonUiJs = readFileSync(path.join(MG, 'src/dungeon_ui.js'), 'utf8');
const gateJs = readFileSync(path.join(MG, 'src/dungeon/legacy_gate_v90.js'), 'utf8');
const idx = readFileSync(path.join(MG, 'index.html'), 'utf8');
const balance = JSON.parse(readFileSync(path.join(MG, 'data/balance.json'), 'utf8'));
const content = JSON.parse(readFileSync(path.join(MG, 'data/content.json'), 'utf8'));
const ctx = { B: balance._, C: content };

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

/* ── 4-B) v90 보완(DOT ②) — .gem 소켓 점 상단 우측 이동 + CSS 수치 기반 박스 기하 겹침 0 검산 ──
 *  브라우저 미기동(실브라우저 DOM rect·스크린샷 아님) — 실제 CSS 선언값으로 박스 좌표를 계산해 겹침을 검산한다. */
{
  const gem = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .gem{');
  const gemDot = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .gem i{');
  check('DOT② 슬롯 .gem 은 상단 우측(top 고정 · bottom:auto · right 고정)', /top\s*:\s*[0-9.]+px/.test(gem) && /bottom\s*:\s*auto/.test(gem) && /right\s*:\s*[0-9.]+px/.test(gem) && !/bottom\s*:\s*[0-9.]+px/.test(gem));
  check('DOT② 모바일 가로 .gem 은 기존처럼 숨김(display:none)', /\.gbag-slot \.gem\{display:none;\}/.test(css));

  const rectHit = (a, b) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;
  // 문자 폭 보수 추정 — ASCII 부호/숫자 0.62em · 한글 1em. 실제 글꼴 폭의 상한 쪽으로 잡는다.
  const textW = (s, fs) => Array.from(s).reduce((w, ch) => w + ((ch.codePointAt(0) > 0x2e80 ? 1 : 0.62) * fs), 0);

  // 슬롯(데스크톱 최소 58px · 최대 92px) — .lv(+N) / .gem(소켓 2점) / .lbl(하단 캡션) 동시 표시
  const lvD = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .lv{');
  const lblD = rule(css, '.dg-drawer[data-tab="equip"] .gbag-slot .lbl{');
  const slotLv = { top: px(lvD, 'top'), left: px(lvD, 'left'), fs: px(lvD, 'font-size') };
  const slotGem = { top: px(gem, 'top'), right: px(gem, 'right'), dot: px(gemDot, 'width'), gap: (gem.match(/gap\s*:\s*([0-9.]+)px/) || [])[1] };
  const lblPad = (lblD.match(/padding\s*:\s*([0-9.]+)px\s+([0-9.]+)px/) || []).slice(1).map(Number);
  const lblLh = Number((lblD.match(/line-height\s*:\s*([0-9.]+)/) || [])[1]);
  const slotLbl = { left: px(lblD, 'left'), bottom: px(lblD, 'bottom'), fs: px(lblD, 'font-size'), padY: lblPad[0], padX: lblPad[1], lh: lblLh };
  const maxWm = lblD.match(/max-width\s*:\s*calc\(100%\s*-\s*([0-9.]+)px\)/);
  const lblMaxInset = maxWm ? Number(maxWm[1]) : NaN;

  let slotOverlap = 0;
  for (const S of [58, 72, 92]) {
    const lvText = '+99'; // 최대 2자리 강화
    const lvBox = { x: slotLv.left, y: slotLv.top, w: textW(lvText, slotLv.fs), h: slotLv.fs * 1.2 };
    const gemW = slotGem.dot * 2 + Number(slotGem.gap);
    const gemBox = { x: S - slotGem.right - gemW, y: slotGem.top, w: gemW, h: slotGem.dot };
    const lblW = Math.min(S - lblMaxInset, textW('투구 · 일반', slotLbl.fs) + slotLbl.padX * 2);
    const lblH = slotLbl.fs * slotLbl.lh + slotLbl.padY * 2;
    const lblBox = { x: slotLbl.left, y: S - slotLbl.bottom - lblH, w: lblW, h: lblH };
    if (rectHit(lvBox, gemBox)) slotOverlap += 1;
    if (rectHit(lblBox, gemBox)) slotOverlap += 1;
    if (rectHit(lblBox, lvBox)) slotOverlap += 1;
  }
  check('DOT② 슬롯 58/72/92px — +N·소켓점·캡션 박스 겹침 0 (수치 기반 검산)', slotOverlap === 0 && !Number.isNaN(lblMaxInset) && lblMaxInset >= 4);

  // 슬롯 모바일 가로 56px — .gem 은 숨김, .lv(+N) / .lbl 만
  const lvMd = rule(css, '  .dg-drawer[data-tab="equip"] .gbag-slot .lv{');
  const lblMd = rule(css, '  .dg-drawer[data-tab="equip"] .gbag-slot .lbl{');
  {
    const S = 56;
    const lvBox = { x: px(lvMd, 'left'), y: px(lvMd, 'top'), w: textW('+99', px(lvMd, 'font-size')), h: px(lvMd, 'font-size') * 1.2 };
    const fs = px(lblMd, 'font-size');
    const padM = (lblMd.match(/padding\s*:\s*([0-9.]+)px\s+([0-9.]+)px/) || []).slice(1).map(Number);
    const insetM = Number((lblMd.match(/max-width\s*:\s*calc\(100%\s*-\s*([0-9.]+)px\)/) || [])[1]);
    const lblBox = { x: px(lblMd, 'left'), y: S - px(lblMd, 'bottom') - (fs * 1.1 + padM[0] * 2), w: Math.min(S - insetM, textW('투구 · 일반', fs) + padM[1] * 2), h: fs * 1.1 + padM[0] * 2 };
    check('DOT② 모바일 가로 슬롯 56px — +N·캡션 박스 겹침 0', !rectHit(lvBox, lblBox));
  }

  // 24칸 격자 — .lv(상단 좌) · .runes(상단 우) · .novb(하단 좌) · .eqb(하단 우) 4종 동시 표시
  const gLv = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .lv{');
  const gRunes = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .runes{');
  const gRunesDot = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .runes i{');
  const gEqb = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .eqb{');
  const gNovb = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .novb{');
  const gLvM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .lv{');
  const gRunesM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .runes{');
  const gRunesDotM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .runes i{');
  const gEqbM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .eqb{');
  const gNovbM = rule(css, '  .dg-drawer[data-tab="equip"] .dg-inv-cell .novb{');

  const gridBoxes = (W, set) => {
    const lvFs = px(set.lv, 'font-size');
    const rDot = px(set.runesDot, 'width');
    const rGap = Number((set.runes.match(/gap\s*:\s*([0-9.]+)px/) || [])[1]);
    const rW = rDot * 2 + rGap;
    const eqW = px(set.eqb, 'width');
    const nFs = Number((set.novb.match(/font(?:-size)?\s*:\s*(?:[0-9]+\s+)?([0-9.]+)px/) || [])[1]) || 9;
    const nPadM = set.novb.match(/padding\s*:\s*([0-9.]+)px\s+([0-9.]+)px/);
    const nPadY = nPadM ? Number(nPadM[1]) : 0, nPadX = nPadM ? Number(nPadM[2]) : 0;
    const nW = textW('N', nFs) + nPadX * 2;
    const nH = nFs + nPadY * 2;
    return {
      lv: { x: px(set.lv, 'left'), y: px(set.lv, 'top'), w: textW('+99', lvFs), h: lvFs * 1.2 },
      runes: { x: W - px(set.runes, 'right') - rW, y: px(set.runes, 'top'), w: rW, h: rDot },
      eqb: { x: W - px(set.eqb, 'right') - eqW, y: W - px(set.eqb, 'bottom') - eqW, w: eqW, h: eqW },
      novb: { x: px(set.novb, 'left'), y: W - px(set.novb, 'bottom') - nH, w: nW, h: nH },
    };
  };
  // 1440px 데스크톱 격자 셀 ≈ 43px(880px 드로어 3열 1.14fr·gap 8) · 390px 세로 셀 ≈ 50px · 모바일 가로(844×390) 셀 ≈ 47px
  const desktopSets = [{ lv: gLv, runes: gRunes, runesDot: gRunesDot, eqb: gEqb, novb: gNovb }];
  const mobileSets = [{ lv: gLvM, runes: gRunesM, runesDot: gRunesDotM, eqb: gEqbM, novb: gNovbM }];
  let gridOverlap = 0;
  for (const W of [43, 50, 60, 80]) {
    for (const set of desktopSets) {
      const bx = gridBoxes(W, set);
      const keys = Object.keys(bx);
      for (let i = 0; i < keys.length; i += 1) for (let j = i + 1; j < keys.length; j += 1) if (rectHit(bx[keys[i]], bx[keys[j]])) gridOverlap += 1;
    }
  }
  for (const W of [40, 47, 56]) {
    for (const set of mobileSets) {
      const bx = gridBoxes(W, set);
      const keys = Object.keys(bx);
      for (let i = 0; i < keys.length; i += 1) for (let j = i + 1; j < keys.length; j += 1) if (rectHit(bx[keys[i]], bx[keys[j]])) gridOverlap += 1;
    }
  }
  check('DOT② 격자 40~80px — +N·룬·N·E 4종 동시 박스 겹침 0 (수치 기반 검산)', gridOverlap === 0);
}

/* ── 5) 첫 진입 부트 카드 — 구버전 상인 표기·개발 로그 문구 제거(index.html 정적 + main.js 1회 보강) ── */
{
  check('DOT① index.html 정적 부트 카드 — 현재 게임 문구로 교체', /<div class="sw-boot-card"><b>다크 솔트를 펼치는 중<\/b><span>DARK SALT — 잿빛 소금과 피의 채무<\/span><\/div>/.test(idx));
  check('DOT① index.html 에 구버전 "심연의 상인" 표기 없음', !idx.includes('심연의 상인'));
  check('DOT① index.html 에 개발 스택 로그(Three.js · WebGL) 없음', !idx.includes('Three.js') && !idx.includes('WebGL'));
  check('DOT① index.html #world aria-label = 다크 솔트 3D 월드 (구 대륙 무역 디오라마 제거)', /<canvas id="world" aria-label="다크 솔트 3D 월드">/.test(idx) && !idx.includes('대륙 무역'));
  check('index.html ?v=90 유지', /src="\.\/src\/main\.js\?v=(\d+)"/.test(idx) && Number((idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/) || [])[1]) >= 90);
  check('main.js: refreshBootCard 정의 + 현재 게임 문구', /function refreshBootCard\(\)/.test(mainJs) && /다크 솔트를 펼치는 중<\/b><span>DARK SALT — 잿빛 소금과 피의 채무/.test(mainJs));
  check('main.js: refreshBootCard 는 1회만 호출(중복 호출 제거)', (mainJs.match(/refreshBootCard\(\);/g) || []).length === 1);
  const fnEnd = mainJs.indexOf('async function main()');
  const callIdx = mainJs.indexOf('refreshBootCard();');
  const mainCallIdx = mainJs.indexOf('\nmain();');
  check('main.js: 부팅 즉시 모듈 평가 시 1회 호출(main() 내부 재호출 없음)', callIdx > fnEnd && mainCallIdx > callIdx);
  const fnBody = fnEnd > 0 ? mainJs.slice(mainJs.indexOf('function refreshBootCard()'), fnEnd) : '';
  check('refreshBootCard 안에 구버전 상인·개발 스택 문구 없음', fnBody.length > 0 && !/심연의 상인/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')) && !/Three\.js/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')) && !/WebGL/.test(fnBody.replace(/\/\*[\s\S]*?\*\//g, '')));
  check('부트 카드의 옛 무역 디오라마 aria-label 도 교체', /setAttribute\('aria-label', '다크 솔트 3D 월드'\)/.test(mainJs));
}

/* ── 6) 구 무역 상점·장부 잔재 정리(기능·경제 원장은 무손실) ── */
{
  check('ui.js: 구 무역 화면 안내 문구 제거', uiJs.indexOf('상인 무역 화면은 정리되었습니다') < 0);
  check('ui.js: 이전 여정 안내를 현재 게임 문구로 교체', uiJs.indexOf('잿빛 성소가 당신을 기다립니다.') >= 0 || gateJs.indexOf('잿빛 성소가 당신을 기다립니다.') >= 0);
  const dungeonBranch = uiJs.slice(uiJs.indexOf("if (state.phase === 'DUNGEON') {"), uiJs.indexOf('// Batch 3 — 소금·마차'));
  check('DUNGEON 진입 시 구 상점/장부 드로어 DOM 비움', /dom\.drawer\.hidden\s*=\s*true;\s*dom\.drawer\.innerHTML\s*=\s*'';/.test(dungeonBranch));
  const legacyBranch = uiJs.slice(uiJs.indexOf('if (!ui.legacyMerchantHud'), uiJs.indexOf('syncDungeon(state);', uiJs.indexOf('if (!ui.legacyMerchantHud')));
  check('구 무역 단계 전환 시 드로어·시트 잔재 DOM 비움', /dom\.drawer\.innerHTML\s*=\s*'';/.test(legacyBranch) && /dom\.sheet\.innerHTML\s*=\s*'';/.test(legacyBranch));
  check('경제 원장 state.ledger 스키마 무손실', /ledger:\s*\[\]/.test(stateJs) && /export function pushLedger/.test(stateJs));
  check('Ledger 렌더 경로(레거시 검증용)는 삭제하지 않음', /function ledgerHtml\(/.test(uiJs));
  check('경제/장부 로직 fsm pushLedger 무손실', /pushLedger\(s,/.test(fsmJs) && /s\.ledger\.length/.test(fsmJs));
  check('대장간 상호작용 안내의 옛 "장비 상점" 표기 → 현재 "장비 가방" 으로 정리', rulesJs.indexOf("hint: '장비 가방 · 장착 · 분해'") >= 0 && rulesJs.indexOf('장비 상점') < 0);
}

/* ── 7) v90 보완(사용자 지적) — 1막 아버지 빚/장부 서사 · 마을 '상인 거래소' 표기 → 《다크 솔트》 세계관 ── */
{
  const act1 = Story.STORY_BEATS.act1_arrival;
  const act1Text = act1.lines.map((l) => l.who + ':' + l.text).join(' | ');
  check('스토리 act1_arrival id·4라인 계약 유지', act1.id === 'act1_arrival' && act1.lines.length === 4 && act1.act === 1);
  check('act1_arrival 에 "아버지의 빚/3,000 은화/찢긴 장부" 옛 무역 서사 없음', !/아버지의 빚|3,000 은화|찢긴 장부|장부/.test(act1Text));
  check('act1_arrival 이 다크 판타지 세계관(잿빛 성소 · 검은 소금의 저주 · 아즈고라스)으로 교체', /잿빛 성소/.test(act1Text) && /저주/.test(act1Text) && /아즈고라스/.test(act1Text));
  check('WORLD_CONTEXT 에 옛 빚/장부 서사 없음 + 다크 판타지 세계관', !/3,000 은화|빚|장부/.test(Story.WORLD_CONTEXT) && /잿빛 성소/.test(Story.WORLD_CONTEXT) && /아즈고라스/.test(Story.WORLD_CONTEXT));
  const otherBeats = ['floor3_enter', 'azgorath_encounter', 'ending_cleanse'].map((id) => Story.STORY_BEATS[id].lines.map((l) => l.text).join(' ')).join(' | ');
  check('후속 스토리 비트의 옛 빚/장부·"심연의 상인" 표기 정리', !/빚|장부|심연의 상인/.test(otherBeats));
  check('1막 컷신 자막에서 옛 아버지 빚/3,000 은화 제거', !/아버지의 빚|3,000 은화|찢겨 있었다|아비의 빚/.test(cutsceneJs));
  check('거점 상인 잡담에서 "상인 거래소" 제거', !banterJs.includes('상인 거래소') && !banterJs.includes('세계지도'));
  // facility id·좌표·개수 계약은 무손실, 표기만 길드 보급소로 교체
  const ids = Rules.VILLAGE_FACILITIES.map((f) => f.id);
  check('VILLAGE_FACILITIES 12종 facility id 무손실', Rules.VILLAGE_FACILITIES.length === 12 && ['forge', 'alchemist', 'merchant', 'board', 'campfire', 'merc', 'portal', 'arena', 'stash', 'cube', 'appraise', 'gate'].every((id) => ids.includes(id)));
  const merchant = Rules.VILLAGE_FACILITIES.find((f) => f.id === 'merchant');
  check('merchant 시설 — id/좌표/반경 유지 · 표기 "길드 보급소" 로 교체', merchant.x === 11.2 && merchant.z === 9.0 && merchant.r === 1.7 && merchant.name === '길드 보급소' && !/상인 거래소|세계지도|시세|빚/.test(merchant.name + merchant.sub + merchant.hint));
  check('merchant 힌트에 다크 판타지 키워드(길드 원정 지도 · 아즈고라스 토벌)', /길드 원정 지도/.test(merchant.hint) && /아즈고라스 토벌/.test(merchant.hint));
  check('dungeon_ui 거점 안내 목록에 "길드 보급소" · "상인 거래소" 없음', dungeonUiJs.includes('⚖ 길드 보급소') && !dungeonUiJs.includes('상인 거래소'));
  check('rules.js/dungeon3d.js 에 구 "상인 거래소" 표기 없음', !rulesJs.includes('상인 거래소') && !readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8').includes('상인 거래소'));
  check('story.js 소스 전반에 옛 아버지 빚/장부 서사 없음', !/아버지의 빚|아버지의 장부|3,000 은화|찢긴 장부/.test(storyJs.replace(/^\s*\/\/.*$/gm, '')));
}

/* ── 8) v90 보완(DOT ③) — 구세이브 legacy gate: 명시적 마이그레이션(원장·자산 보존 · 거점 복귀) + 반복 렌더·버튼 회귀 ── */
{
  check('fsm TRANSITIONS — 5개 구 무역 단계 모두 LEGACY_TO_VILLAGE → DUNGEON', ['MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE'].every((ph) => new RegExp('\\b' + ph + '\\s*:\\s*\\{[^}]*LEGACY_TO_VILLAGE\\s*:\\s*\'DUNGEON\'').test(fsmJs)));
  check('fsm can/reduce — LEGACY_TO_VILLAGE 명시 케이스 존재 + ENTER_DUNGEON(village:true) 재사용', /case 'LEGACY_TO_VILLAGE'/.test(fsmJs) && /reduce\(s, \{ type: 'ENTER_DUNGEON', village: true \}, ctx\)/.test(fsmJs));
  check('ui.js — 1회 플래그(legacyGateShown) 제거 + 매 렌더 legacyGateView 로 다시 그림', !uiJs.includes('legacyGateShown') && /LegacyGate\.legacyGateView\(state\)/.test(uiJs) && /dom\.stage\.hidden = !gate\.visible;\s*dom\.stage\.innerHTML = gate\.html;/.test(uiJs));
  check('ui.js — 게이트 버튼은 legacy-village 액션 → LEGACY_TO_VILLAGE 인텐트(옛 data-act="start" 아님)', /case 'legacy-village'/.test(uiJs) && /LegacyGate\.LEGACY_GATE_INTENT/.test(uiJs) && !/data-act="start">심연으로 내려간다/.test(uiJs));
  check('legacy_gate_v90.js — 순수 모듈(구무역 5단계 · 액션 legacy-village · 인텐트 LEGACY_TO_VILLAGE)', gateJs.includes("['MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE']") && gateJs.includes("LEGACY_GATE_ACTION = 'legacy-village'") && gateJs.includes("LEGACY_GATE_INTENT = 'LEGACY_TO_VILLAGE'"));

  // 런타임 — 실제 fsm.reduce 로 5개 구 무역 단계 구세이브를 마이그레이션한다.
  let base = createInitialState(12345, ctx);
  base = reduce(base, { type: 'START_GAME' }, ctx).state;
  base = reduce(base, { type: 'ENTER_DUNGEON', village: true }, ctx).state;
  const legacyPhases = ['MARKET', 'ROUTE', 'TRANSIT', 'COMBAT', 'SETTLE'];
  let runtimeOk = true, gateRenderOk = true, preserveOk = true, repeatGuardOk = true, startDeadOk = true, nonLegacyOk = true;

  for (const ph of legacyPhases) {
    const st = JSON.parse(JSON.stringify(base));
    st.phase = ph;
    st.silver = 777.5; st.debt = 123; st.turn = 4;
    st.cargo = { ...st.cargo, salt: 3 };
    st.upgrades = ['wagon1'];
    st.rumors = [{ id: 'r1' }];
    st.ledger.push({ turn: 3, line: '[턴 03] 구세이브 거래 기록', net: -50, city: 'arden', kind: 'buy' });
    const ledgerBefore = JSON.stringify(st.ledger);
    const invBefore = JSON.stringify(st.rpg.dungeon.inventory || []);
    const heroBefore = st.rpg.heroClass;

    // (a) 옛 버튼(START_GAME)은 이 단계에서 여전히 can=false — 왜 옛 게이트가 죽은 버튼이었는지 회귀 고정
    if (can(st, { type: 'START_GAME' }, ctx).ok !== false) startDeadOk = false;

    // (b) 반복 렌더 3회 — 매번 같은 게이트가 다시 그려지고(숨김·비움 없음) 버튼이 살아 있는 마크업
    const fakeStage = { hidden: true, innerHTML: '' };
    for (let i = 0; i < 3; i += 1) {
      const view = LegacyGate.legacyGateView(st);
      fakeStage.hidden = !view.visible;
      fakeStage.innerHTML = view.html;
      if (!view.visible || fakeStage.hidden || !fakeStage.innerHTML.includes('data-act="legacy-village"') || fakeStage.innerHTML.includes('data-act="start"') || view.intent !== 'LEGACY_TO_VILLAGE') gateRenderOk = false;
    }

    // (c) 버튼 클릭 = LEGACY_TO_VILLAGE 인텐트 실행 → 실제 거점 마을 복귀
    const r = reduce(st, { type: LegacyGate.LEGACY_GATE_INTENT }, ctx);
    if (!r.ok) { runtimeOk = false; continue; }
    const ns = r.state;
    if (ns.phase !== 'DUNGEON') runtimeOk = false;
    const run = ns.rpg.dungeon.activeRun;
    if (!run || run.origin !== 'village' || run.floor !== 0 || run.title !== '아르덴 성 거점') runtimeOk = false;
    if (!(ns.rpg.dungeon.story.unseen.includes('act1_arrival') || ns.rpg.dungeon.story.seen.includes('act1_arrival'))) runtimeOk = false;

    // (d) 원장·자산 무손실 — 은화/화물/업그레이드/소문/장부 접두 그대로 + rpg(장비·직업) 보존 + 장부에 복귀 기록 1줄 추가
    if (ns.silver !== 777.5 || ns.cargo.salt !== 3 || ns.upgrades[0] !== 'wagon1' || ns.rumors[0].id !== 'r1') preserveOk = false;
    if (ns.debt !== 123 || ns.turn !== 4 || ns.rpg.heroClass !== heroBefore) preserveOk = false;
    if (JSON.stringify(ns.rpg.dungeon.inventory || []) !== invBefore) preserveOk = false;
    if (ns.ledger.length < st.ledger.length || JSON.stringify(ns.ledger.slice(0, st.ledger.length)) !== ledgerBefore) preserveOk = false;
    if (!ns.ledger.some((e) => /거점 마을 입장/.test(e.line || ''))) preserveOk = false;

    // (e) 이동 후 반복 방지 — 이미 거점(DUNGEON)에서는 게이트도, LEGACY_TO_VILLAGE 도 없다
    if (can(ns, { type: LegacyGate.LEGACY_GATE_INTENT }, ctx).ok !== false) repeatGuardOk = false;
    if (LegacyGate.legacyGateView(ns).visible !== false) repeatGuardOk = false;
  }
  // 비(非)구무역 단계에서는 게이트가 보이지 않는다
  for (const ph of ['TITLE', 'ENDING', 'DUNGEON', 'HUB', undefined]) {
    if (LegacyGate.legacyGateView(ph ? { phase: ph } : null).visible !== false) nonLegacyOk = false;
  }
  check('런타임: 옛 START_GAME 버튼은 구 무역 5단계에서 can=false (죽은 버튼 회귀 고정)', startDeadOk);
  check('런타임: 반복 렌더 3회에도 안내 게이트 유지 + 버튼(legacy-village) 마크업 · 인텐트', gateRenderOk);
  check('런타임: LEGACY_TO_VILLAGE → 5단계 모두 DUNGEON 거점 마을(village·0층·아르덴 성 거점) 복귀', runtimeOk);
  check('런타임: 원장·자산(은화·화물·업그레이드·소문·장비·직업) 무손실 + 거점 마을 입장 기록 추가', preserveOk);
  check('런타임: 복귀 후 재실행/게이트 반복 없음 · 비구무역 단계에서는 게이트 없음', repeatGuardOk && nonLegacyOk);
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
