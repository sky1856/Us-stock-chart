// test_v87_ui_overlap.js — 《다크 솔트》 ?v=87 UI 결함 수정 정적 계약 테스트(가방 N 배지 · 모바일 가로 겹침 2건)
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_v87_ui_overlap.js
//
// 1) 가방 슬롯 노란 빈 사각형(N 아이템): .dg-inv-cell i{right;top} 규칙이 .novb 의 bottom/left 와 만나
//    absolute 요소가 셀 전체로 늘어나던 문제 → .novb 에 top:auto; right:auto; 명시 확인.
// 2) [💬 대화] 배지 in-flow: .dg-vlabel.near.talk::before 가 position:static · order:-1 로 라벨 플레이트 안에 들어감.
// 3) updateVillageLabels: near/talk 클래스 토글이 offsetHeight 측정보다 먼저 · 겹침 시 좌우 6~36px 밀기(blockedAt).
// 4) v48 거리 마커: v87CollectMarkerBlockers + hitAt 겹침 회피(HUD #a1v48Chip·.dg-vlabel 등), 위로 비켜 세우기.
// 5) index.html: main.js?v=87.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const css = readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8');
const ui = readFileSync(path.join(MG, 'src/dungeon_ui.js'), 'utf8');
const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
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

/* 1) 가방 N 배지 — 늘어남 원인 차단 */
{
  const novb = rule(css, '.dg-drawer[data-tab="equip"] .dg-inv-cell .novb{');
  check('.novb 규칙 존재', novb.length > 0);
  check('.novb: top:auto · right:auto (제네릭 .dg-inv-cell i 의 right/top 무력화)', /top\s*:\s*auto/.test(novb) && /right\s*:\s*auto/.test(novb));
  check('.novb: bottom/left 앵커 유지 · width/height auto', /bottom\s*:\s*5px/.test(novb) && /left\s*:\s*7px/.test(novb) && /width\s*:\s*auto/.test(novb) && /height\s*:\s*auto/.test(novb));
  check('.novb 모바일 규칙 유지', /\.dg-inv-cell \.novb\{font-size:7px; bottom:2px; left:3px;/.test(css));
}

/* 2) [💬 대화] 배지 in-flow */
{
  const badge = rule(css, '.dg-vlabel.near.talk::before{');
  check('대화 배지 규칙 존재', badge.length > 0);
  check('대화 배지: position:static · order:-1 (in-flow 첫 줄)', /position\s*:\s*static/.test(badge) && /order\s*:\s*-1/.test(badge));
  check('대화 배지: 라벨 밖 절대배치(bottom:100%) 제거', !/bottom\s*:\s*100%/.test(badge) && !/position\s*:\s*absolute/.test(badge));
  check('대화 배지: transform 제거 · margin 유지', /transform\s*:\s*none/.test(badge) && /margin\s*:\s*0 0 4px/.test(badge));
}

/* 3) updateVillageLabels — 측정 순서 · 회피 이동 */
{
  const start = ui.indexOf('function updateVillageLabels(h)');
  const end = ui.indexOf('function drawMinimap(h)', start);
  const body = ui.slice(start, end);
  const iToggle = body.indexOf("el.classList.toggle('near', near)");
  const iToggleTalk = body.indexOf("el.classList.toggle('talk', talk)");
  const iMeasure = body.indexOf('el.offsetWidth');
  check('near/talk 토글이 offsetWidth/offsetHeight 측정보다 먼저', iToggle > 0 && iToggleTalk > iToggle && iMeasure > iToggleTalk);
  check('겹침 시 좌우 6px~36px 회피 이동(blockedAt)', body.indexOf('blockedAt') >= 0 && body.indexOf('d <= 36') >= 0 && body.indexOf('d = 6') >= 0);
  check('이동도 실패하면 기존처럼 숨김(show = inside && !overlapPanel)', /const show = inside && !overlapPanel/.test(body));
  check('겹침 판정에 ACT I 칩(chipR) · 튜토리얼(tutR) · hideRects 포함', body.indexOf('hitsRect(chipR') >= 0 && body.indexOf('hitsRect(tutR') >= 0 && body.indexOf('hideRects') >= 0);
}

/* 4) v48 거리 마커 충돌 회피 */
{
  const start = d3.indexOf('const V87_MARKER_BLOCKERS');
  const end = d3.indexOf('function v48UpdateRadar', start);
  const body = d3.slice(start, end);
  check('V87_MARKER_BLOCKERS 에 #a1v48Chip · #dgQuest · .dg-minimap 포함', body.indexOf("'#a1v48Chip, #dgQuest, .dg-minimap") >= 0);
  check('v87CollectMarkerBlockers: HUD + 표시 중 .dg-vlabel 수집', body.indexOf('function v87CollectMarkerBlockers') >= 0 && body.indexOf("querySelectorAll('.dg-vlabel')") >= 0);
  check('v48UpdateMarkers: 겹침 시 위로 비켜 세우기(hitAt · hitR.top) + 자리 없으면 숨김', body.indexOf('const hitAt =') >= 0 && body.indexOf('hitR.top - 4 - mh / 2') >= 0 && body.indexOf("el.style.display = 'none'; continue;") >= 0);
  check('배치된 마커도 블로커로 누적(마커끼리 겹침 방지)', body.indexOf('blockers.push({ left: sx - mw / 2') >= 0);
}

/* 5) 버전 — v88 이후 캐시 버전은 "87 이상"을 확인한다. */
{
  const vM = idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/);
  check('index.html: main.js?v=87 or later', !!vM && Number(vM[1]) >= 87);
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
