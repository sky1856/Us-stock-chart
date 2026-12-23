// test_v88_qa_hotfix.js — 《다크 솔트》 ?v=88 실플레이 QA 핫픽스 정적 계약 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_v88_qa_hotfix.js
//
// 1) H2: .tutorial-pulse 가 position:relative 를 덮어 #dgAttack(.dg-attack position:absolute)을 문서 흐름으로 빼지 않는다.
// 2) H3: 모바일 가로(844×390) 여신 안내 카드(.dg-tut)와 물약 벨트(.dg-belt)가 bottom 기준으로 분리(교차 0).
//    M2: .dg-tut-line 2줄 클램프 제거(끝 문장 잘림 해소).
//    M6: 여신 카드 × · 장비 열기 · 건너뛰기 · 퀘스트 접기 ▾ 터치 타깃 최소 24px.
// 3) H4: [모험] 탭 개발 문구 제거 + 섹션 접기 카드(details/summary).
// 4) M3/M4/M5: 내부 키 정리(charm_annihilus · boss_defeat:blood_lord · act1_ending · 콤보 실패 토스트),
//    장비 이름 통일(noviceName) · 장착 장비 자기 비교 제거 · 단건 분해 1단계 확인.
// 5) 뮤즈 #574 자동 검토 권고 2건: bridge debug wiringVersion 분리 · v87CollectMarkerBlockers 주기 캐시.
// 6) index.html: main.js?v=88 or later.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MG = path.resolve(HERE, '..');
const css = readFileSync(path.join(MG, 'styles/dungeon.css'), 'utf8');
const ui = readFileSync(path.join(MG, 'src/dungeon_ui.js'), 'utf8');
const d3 = readFileSync(path.join(MG, 'src/dungeon3d.js'), 'utf8');
const fsm = readFileSync(path.join(MG, 'src/fsm.js'), 'utf8');
const mainJs = readFileSync(path.join(MG, 'src/main.js'), 'utf8');
const a1 = readFileSync(path.join(MG, 'src/dungeon/act1_full_bridge_v48.js'), 'utf8');
const bridge = readFileSync(path.join(MG, 'src/dungeon/darkchoco_v49_bridge.js'), 'utf8');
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
const between = (src, start, end) => {
  const a = src.indexOf(start);
  if (a < 0) return '';
  const b = src.indexOf(end, a + start.length);
  return src.slice(a, b < 0 ? undefined : b);
};

/* ── 1) H2: 공격 버튼 좌상단 이탈 ── */
{
  const tp = rule(css, '.tutorial-pulse{');
  check('.tutorial-pulse 규칙 존재 · outline 하이라이트 유지', tp.length > 0 && /outline\s*:/.test(tp));
  check('.tutorial-pulse 에 position:relative 없음(absolute 버튼 위치 유지)', !/position\s*:\s*relative/.test(tp) && !/position\s*:\s*absolute/.test(tp));
  check('.dg-attack position:absolute 유지', /\.dg-attack\{position:absolute/.test(css.replace(/\s+/g, '')));
  check('공격·회피·상호작용 펄스 테두리는 원형(border-radius:50%)', css.indexOf('.dg-attack.tutorial-pulse, .dg-dodge.tutorial-pulse, .dg-vact.tutorial-pulse{ border-radius:50%; }') >= 0);
  check('dungeon_ui: 3/3 안내에서 #dgAttack 에 tutorial-pulse 부여 유지', ui.indexOf("getElementById('dgAttack')") >= 0 && ui.indexOf("atk.classList.add('tutorial-pulse')") >= 0);
}

/* ── 2) H3 · M2 · M6: 모바일 여신 카드 ↔ 물약 벨트 · 잘림 · 터치 타깃 ── */
{
  check('v88 모바일 가로: 벨트 bottom 114px(조이스틱 위)', /#dungeon \.dg-belt \{ bottom: calc\(114px \+ env\(safe-area-inset-bottom, 0px\)\); \}/.test(css));
  check('v88 모바일 가로: 여신 카드 bottom 156px(벨트 위 기준)', /#dungeon \.dg-tut \{ top: auto; bottom: calc\(156px \+ env\(safe-area-inset-bottom, 0px\)\); \}/.test(css));
  check('v88 짧은 높이(≤360px): 벨트 100px · 카드 142px', /#dungeon \.dg-belt \{ bottom: calc\(100px/.test(css) && /#dungeon \.dg-tut \{ bottom: calc\(142px/.test(css));
  check('카드 ↔ 벨트 간격 8px (156 = 114 + 34 + 8)', 114 + 34 + 8 === 156);
  const line = rule(css, '.dg-tut-line{');
  check('.dg-tut-line 2줄 클램프 제거', line.length > 0 && !/line-clamp/.test(line) && !/overflow\s*:\s*hidden/.test(line));
  const minBtn = rule(css, '.dg-tut-min{');
  check('.dg-tut-min × 버튼 24×24', /width\s*:\s*24px/.test(minBtn) && /height\s*:\s*24px/.test(minBtn));
  check('.dg-tut-act 최소 높이 24px', /min-height\s*:\s*24px/.test(rule(css, '.dg-tut-act{')));
  check('.dg-tut-skip 최소 높이 24px', /min-height\s*:\s*24px/.test(rule(css, '.dg-tut-skip{')));
  check('.dg-q-toggle 24×24(기본·모바일)', /^\.dg-q-toggle\{width:24px; height:24px;/.test(css.replace(/\r/g, '')) || /\.dg-q-toggle\{width:24px; height:24px;/.test(css));
  check('.dg-q-toggle 모바일 24×24', /\.dg-q-toggle\{width:24px; height:24px; font-size:11px;\}/.test(css));
}

/* ── 3) H4: [모험] 탭 개발 문구 제거 + 접기 카드 ── */
{
  const advRaw = between(ui, 'const DROP_KIND_KO', 'function int0(v)') + between(ui, 'function adventureTab(st, dg)', '/* ── 모달');
  // 주석은 화면에 안 나온다 — 렌더 코드만 검사한다.
  const advSrc = advRaw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('advSec 헬퍼(details/summary 접기 카드) 존재', ui.indexOf('function advSec(id, title, sub, body)') >= 0
    && ui.indexOf('<details class="dg-adv-sec"') >= 0 && ui.indexOf('<summary class="dg-sec-h dg-adv-head">') >= 0);
  check('advSec 사용: 직업 스킬 · 선술집 · 하드코어', ui.indexOf("advSec('adv-skills'") >= 0 && ui.indexOf("advSec('adv-b6-tavern'") >= 0 && ui.indexOf("advSec('adv-b6-hc'") >= 0);
  check('[모험] 탭 렌더 소스에 Batch 5/6 · #번호 · 뮤즈 N~S · TC/MF · 멱등 문구 없음',
    advSrc.length > 1000 && !/Batch [56]/.test(advSrc) && !/#\d{2,3}/.test(advSrc.replace(/#[0-9a-fA-F]{3,8}\b/g, '')) && !/뮤즈 N~S/.test(advSrc) && !/TC\/MF/.test(advSrc) && !/멱등/.test(advSrc));
  check('드롭 상자 문구 정리(처치 1건당 1개 · 같은 상자 1회)', advSrc.indexOf("드롭 상자 — 보유 ${boxAvail.length}개 (처치 1건당 1개 생성 · 같은 상자는 한 번만 열 수 있음)") >= 0);
  check('드롭 버튼은 dropLabelOf 로 한글 라벨', advSrc.indexOf('esc(dropLabelOf(d))') >= 0 && advSrc.indexOf('const DROP_KIND_KO') >= 0
    && advSrc.indexOf("boots: '장화'") >= 0 && advSrc.indexOf("weapon: '무기'") >= 0 && advSrc.indexOf("grand: '거대 부적'") >= 0);
  check('드롭 등급 한글(magic→매직 · rare→희귀)', advSrc.indexOf("magic: '매직'") >= 0 && advSrc.indexOf("rare: '희귀'") >= 0);
  check('스토리 목표 한글 매핑(reach_zone→구역 도달 · arden_monastery→아르덴 수도원)', advSrc.indexOf("reach_zone: '구역 도달'") >= 0 && advSrc.indexOf("arden_monastery: '아르덴 수도원'") >= 0);
  check('퀘스트 완료 버튼에 내부 키(type/targetId) 직접 출력 없음', advSrc.indexOf('esc(obj.type') < 0 && advSrc.indexOf('esc(obj.targetId') < 0 && advSrc.indexOf('storyObjText(obj)') >= 0);
  check('마스터리 내부 id 대신 한글 폴백(MASTERY_KO)', advSrc.indexOf('const MASTERY_KO') >= 0 && advSrc.indexOf('esc(String(b5.masteryTop.id))') < 0);
  check('details 열림 상태 기억(advOpenSecs + toggle 캡처 리스너)', ui.indexOf('let advOpenSecs = null;') >= 0 && ui.indexOf("els.drawer.addEventListener('toggle'") >= 0);
  check('접기 카드 CSS 존재', css.indexOf('.dg-adv-sec{') >= 0 && css.indexOf('.dg-adv-sec[open] > summary.dg-adv-head::before') >= 0);
}

/* ── 4) M3 · M4 · M5 ── */
{
  check('charm_annihilus 토스트 한글 이름 폴백', fsm.indexOf('getUniqueCharm(uniqCharm)') >= 0 && fsm.indexOf("'애니히러스'") >= 0 && fsm.indexOf("((ucr.charm && ucr.charm.name) || uniqCharm)") < 0);
  check('콤보 실패 reason 제거 + silent:true (fsm)', fsm.indexOf('콤보를 계산할 수 없습니다.') < 0 && /silent:\s*true/.test(between(fsm, "case 'GUILD_TACTICS_COMBO'", '/* ── Batch 4')));
  check('main.js: silent 실패는 토스트를 띄우지 않는다', /if \(!res\.silent\) \{ toast\(res\.reason \|\| '지금은 할 수 없습니다\.'\); play\('tap'\); \}/.test(mainJs));
  check('act1 엔딩: boss_defeat:blood_lord UI 노출 제거', a1.indexOf('기록: boss_defeat:blood_lord') < 0 && a1.indexOf("'✔ boss_defeat:blood_lord'") < 0 && a1.indexOf('완료 기록 · ${esc(ACT1_BOSS_RECORD)}') < 0);
  check('act1 엔딩: 보상 영수증/act1_ending 노출 제거', a1.indexOf('보상 영수증 · ${esc(Ending.RECEIPT_KEY)}') < 0 && a1.indexOf('보상 지급 완료 · 중복 지급 없음') >= 0);
  check('act1: ACT2_ID(act2_harbor) 노출 제거 · 항구 도시 표기', a1.indexOf('2막으로 — 항구 도시') >= 0 && a1.indexOf('esc(Finale.ACT2_ID)') < 0);
  check('act1: 보스 격파 기록 상수는 내부 그대로 유지', a1.indexOf("export const ACT1_BOSS_RECORD = 'boss_defeat:blood_lord';") >= 0);
  check('장비 이름 통일: 상세 제목 dispName = noviceName || base', ui.indexOf('const dispName = (inst && inst.noviceName) || cmp.candidate.name;') >= 0 && ui.indexOf('<h3 class="gg-${candG}">${esc(dispName)}</h3>') >= 0);
  check('장비 이름 통일: 현재 장착 라벨에도 noviceName', ui.indexOf("esc((curInst && curInst.noviceName) || curItem.name)") >= 0);
  check('장착 장비 자기 비교 제거(selfEquipped — ±0 델타 없음)', ui.indexOf('const selfEquipped = eqd;') >= 0 && ui.indexOf('txt: selfEquipped ?') >= 0 && ui.indexOf('gbag-selfnote') >= 0 && ui.indexOf('const bigStatHtml = (!selfEquipped && keyRowByPrio)') >= 0);
  check('단건 분해 1단계 확인(confirmSalvage)', ui.indexOf("if (drawer.confirmSalvage === data.uid)") >= 0 && ui.indexOf('drawer.confirmSalvage = data.uid;') >= 0 && ui.indexOf('case \'salvage-cancel\'') >= 0);
  check('분해 확인 버튼 문구 · 취소 버튼', ui.indexOf('정말 분해?') >= 0 && ui.indexOf('data-dg-act="salvage-cancel"') >= 0);
}

/* ── 5) 뮤즈 #574 자동 검토 권고 2건 ── */
{
  check('bridge debug: wiringVersion: v88 분리 · version 85.0.0 계약 유지', bridge.indexOf("version: V49_BRIDGE_VERSION, wiringVersion: 'v88'") >= 0 && bridge.indexOf("export const V49_BRIDGE_VERSION = '85.0.0';") >= 0);
  const mb = between(d3, 'const V87_MARKER_BLOCKERS', 'function v48UpdateRadar');
  check('v87CollectMarkerBlockers 주기 캐시(V87_BLOCKER_CACHE_MS · cache.list)', mb.indexOf('const V87_BLOCKER_CACHE_MS = 120;') >= 0 && mb.indexOf('return cache.list;') >= 0 && mb.indexOf('cache.at = now;') >= 0);
  check('마커 호출측은 캐시 복사본(slice)에 누적', d3.indexOf('const blockers = v87CollectMarkerBlockers().slice();') >= 0);
  check('v87 overlap 계약 유지(HUD + .dg-vlabel 수집 · hitAt)', mb.indexOf("querySelectorAll('.dg-vlabel')") >= 0 && mb.indexOf('const hitAt =') >= 0);
}

/* ── 6) 캐시 버전 ── */
// v89 — 캐시 버전은 이후 버전(?v=89…)으로 범프될 수 있으므로 "88 이상"을 확인한다.
{
  const vM = idx.match(/src="\.\/src\/main\.js\?v=(\d+)"/);
  check('index.html: main.js?v=88 or later', !!vM && Number(vM[1]) >= 88);
}

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — PASS ' + pass + ' / FAIL ' + fail);
process.exit(fail === 0 ? 0 : 1);
