// test_village_remodel_v95.js — 《다크 솔트》 v95 「5구역 마을 리모델링 + 실내 3곳(여관·대장간·보급소)」 Node 단위·회귀 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_village_remodel_v95.js
//
// 검증 경계
//  · village_interiors_v95.js : 순수 데이터(5구역 기준표 · 실내 3곳) + DOM 오버레이
//    (history.state 토큰 병합/동일 엔트리 replace/늦은 popstate 흡수 · 배경 inert/Tab trap/포커스 복원
//     · phase 체크 · onRest ACK · forge 미리보기 훅 · safe-area CSS · prefers-reduced-motion)
//  · ui_pause_gate_v49.js     : interior 플래그 · PAUSE_BLOCKING_SELECTORS #vi95Root · 최상단 오버레이 z 순서
//  · town_v45.js              : 5구역 3D 리모델링(등불 기념비·대장간 거리·여관/모닥불·시장 천막·성문 감시탑·돌길·방향 푯말 7) — 기존 #676/#682 보존
//  · dungeon3d.js             : 문 앞 진입점 3곳(inn_door/smithy_door/supply_door) · 겹침 시 가장 가까운 시설 우선 · Rules.VILLAGE_FACILITIES 12종 계약 무변경
//  · dungeon_ui.js            : 실내 mount · 인터랙션 → open · ESC 최상단 1개 · 일시정지 게이트(interior/isActive) · 던전 이탈 시 정리(phase)
//  · rules.js                 : 기존 장애물 18개 보존 + v95 구조물 장애물 추가
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as Rules from '../src/dungeon/rules.js';
import * as VI from '../src/dungeon/village_interiors_v95.js';
import * as Pause from '../src/dungeon/ui_pause_gate_v49.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const read = (rel) => readFileSync(resolve(ROOT, rel), 'utf8');

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : '')); }
}

const VI_SRC = read('src/dungeon/village_interiors_v95.js');
const TOWN = read('src/dungeon/town_v45.js');
const D3D = read('src/dungeon3d.js');
const UI = read('src/dungeon_ui.js');
const RULES = read('src/dungeon/rules.js');

/* ═══════════ A. 데이터 계약 — 5구역 · 실내 3곳 ═══════════ */
{
  check('모듈 ID/버전', VI.MODULE_ID === 'village_interiors_v95' && VI.MODULE_VERSION === '95.1.0');
  const zids = ['plaza', 'smithy', 'inn', 'market', 'gate'];
  check('5구역 기준표 — 고유 id 5 · 번호 1..5 · 동결', Object.keys(VI.VILLAGE_ZONES_V95).length === 5 && Object.isFrozen(VI.VILLAGE_ZONES_V95)
    && zids.every((id, i) => VI.VILLAGE_ZONES_V95[id] && VI.VILLAGE_ZONES_V95[id].no === i + 1 && VI.VILLAGE_ZONES_V95[id].sign && VI.VILLAGE_ZONES_V95[id].signSub));
  check('실내 3종 — inn·smithy·supply · 고유 id · 동결', Array.isArray(VI.INTERIOR_IDS) && VI.INTERIOR_IDS.length === 3
    && VI.INTERIOR_IDS.join(',') === 'inn,smithy,supply' && Object.keys(VI.INTERIORS_V95).length === 3 && Object.isFrozen(VI.INTERIORS_V95));
  check('문 진입점 매핑 — inn_door/smithy_door/supply_door → 실내 id', VI.DOOR_FACILITY_IDS.inn_door === 'inn'
    && VI.DOOR_FACILITY_IDS.smithy_door === 'smithy' && VI.DOOR_FACILITY_IDS.supply_door === 'supply');
  check('getInterior 유효/무효/prototype 안전', VI.getInterior('inn').id === 'inn' && VI.getInterior('smithy').id === 'smithy'
    && VI.getInterior('supply').id === 'supply' && VI.getInterior('constructor') === null && VI.getInterior('__proto__') === null && VI.getInterior(123) === null && VI.getInterior(null) === null);
  check('interiorIds() 복사본 반환', (() => { const a = VI.interiorIds(); a.push('x'); return VI.interiorIds().length === 3; })());

  const inn = VI.INTERIORS_V95.inn, sm = VI.INTERIORS_V95.smithy, su = VI.INTERIORS_V95.supply;
  check('여관 — 벽난로·나무 테이블·호박빛 조명 + 용병/동료 소문 3 + 시간대 휴식 + 나가기', inn.zone === '여관 & 모닥불'
    && inn.action && inn.action.id === 'rest' && inn.action.label.includes('시간대 휴식') && typeof inn.actionDone === 'string' && inn.actionDone.length > 8
    && inn.actionDone.includes('파티 체력·마나 회복 · 물약 보충') && typeof inn.actionFailed === 'string' && !inn.actionFailed.includes('회복')
    && inn.rumors.length === 3 && inn.rumors.every((r) => r.who && r.line && r.line.length > 10)
    && inn.features.some((f) => f.label === '벽난로') && inn.features.some((f) => f.label === '나무 테이블') && inn.features.some((f) => f.label.includes('호박빛')));
  check('대장간 — 화덕 불꽃·모루·무기 선반 + 대장장이 한 마디 + forge_system_v1 미리보기/연결 대기(#707)', sm.zone === '대장간 거리'
    && sm.quote && sm.quoteWho.includes('대장장이') && sm.forgeNote.includes('forge_system_v1') && sm.forgeNote.includes('#707') && sm.forgeNote.includes('연결 대기')
    && sm.action && sm.action.id === 'forge' && sm.action.label.includes('미리보기') && sm.action.hint.includes('연결 대기') && sm.action.hint.includes('#707')
    && sm.actionDone.includes('미리보기') && VI.FORGE_HOOK_ID === 'forge_system_v1' && sm.todo.length === 3
    && sm.features.some((f) => f.label === '화덕 불꽃') && sm.features.some((f) => f.label === '모루') && sm.features.some((f) => f.label === '무기 선반'));
  const goodsNames = su.goods.map((g) => g.name);
  check('보급소 — 여행 소모품 6종(등불 기름·붕대·여행 식량·야영 장작·단조 숫돌·지도 잉크)', su.goods.length === 6
    && ['등불 기름', '붕대', '여행 식량', '야영 장작', '단조 숫돌', '지도 잉크'].every((n, i) => goodsNames[i] === n)
    && su.goods.every((g) => g.icon && g.desc && g.desc.length > 6) && su.features.some((f) => f.label.includes('천막 조명')));
  check('실내 데이터 내부 배열 동결', Object.isFrozen(inn.features) && Object.isFrozen(inn.rumors) && Object.isFrozen(sm.features) && Object.isFrozen(sm.todo)
    && Object.isFrozen(su.goods) && Object.isFrozen(su.features) && Object.isFrozen(inn.action) && Object.isFrozen(sm.action));
  check('실내 hint — E/터치: 여관·대장간·보급소 들어가기', /E\/터치: 여관 들어가기/.test(inn.hint) && /E\/터치: 대장간 들어가기/.test(sm.hint) && /E\/터치: 보급소 들어가기/.test(su.hint));
  check('실내 배경 일러스트 3장 존재(assets/interiors · webp · 30KB 이상)', VI.INTERIOR_IDS.every((id) => {
    const rel = VI.INTERIORS_V95[id].image.replace(/^\.\//, '');
    const p = resolve(ROOT, rel);
    return existsSync(p) && /\.webp$/.test(p) && statSync(p).size > 30 * 1024;
  }) && VI.INTERIOR_IDS.every((id) => VI.INTERIORS_V95[id].image.startsWith('./assets/interiors/')));

  check('모듈 경량 — three import·WebGL·캔버스 렌더 없음 + "FPS 부담 0" 단정 철회(정확한 설명)', !/from ['"]three['"]/.test(VI_SRC)
    && !/WebGL|THREE\./.test(VI_SRC) && !/requestAnimationFrame\(.*render/.test(VI_SRC)
    && VI_SRC.indexOf('FPS 부담 0') === -1 && UI.indexOf('FPS 부담 0') === -1
    && VI_SRC.includes('일시정지 게이트') && VI_SRC.includes('드로우콜'));
  check('전환·접근성 — 페이드 transition · prefers-reduced-motion 존중 · ESC · popstate(뒤로가기) · history push/replace', /transition:opacity/.test(VI_SRC)
    && VI_SRC.includes('prefers-reduced-motion') && VI_SRC.includes('isReducedMotion') && VI_SRC.includes("ev.key === 'Escape'")
    && VI_SRC.includes("addEventListener('popstate'") && VI_SRC.includes('pushState') && VI_SRC.includes('replaceState') && VI_SRC.includes('.back()'));
  check('내부 HTML 이스케이프 · aria(dialog · aria-modal · aria-live · aria-label)', VI_SRC.includes('function escHtml') && VI_SRC.includes("el.setAttribute('role', 'dialog')")
    && VI_SRC.includes("el.setAttribute('aria-modal', 'true')") && VI_SRC.includes('aria-live="polite"') && VI_SRC.includes('aria-label'));
  check('forge_system_v1 훅 — 이벤트 이름·연결 준비 상태(connected:false · preview:true) 노출', VI.FORGE_HOOK_EVENT === 'darksalt:forge-system-v1-hook' && VI_SRC.includes('connected: false') && VI_SRC.includes('preview: true') && VI_SRC.includes('FORGE_HOOK_EVENT'));
  check('mount/unmount 노출 + mount 중복 생성 가드', /export function mountInteriors/.test(VI_SRC) && /export function unmountInteriors/.test(VI_SRC)
    && VI_SRC.includes('_rootEl && _rootEl.isConnected'));
  check('모바일 safe-area — env(safe-area-inset-top/right/bottom/left) 를 실내 CSS 자체에 직접 적용(기본 + max-height:560px + 좁은 세로 max-width:560px) · border-box · 페이드 중 입력 차단', (() => {
    const css = VI_SRC.slice(VI_SRC.indexOf('const CSS = `'), VI_SRC.indexOf('function injectStyle'));
    const base = css.slice(0, css.indexOf('@media (max-height: 560px)'));
    const media = css.slice(css.indexOf('@media (max-height: 560px)'), css.indexOf('@media (max-width: 560px)'));
    const narrow = css.slice(css.indexOf('@media (max-width: 560px)'), css.indexOf('@media (prefers-reduced-motion'));
    const hasAll = (s) => ['safe-area-inset-top', 'safe-area-inset-right', 'safe-area-inset-bottom', 'safe-area-inset-left'].every((k) => s.includes('env(' + k));
    return hasAll(base) && hasAll(media) && hasAll(narrow) && /calc\(\s*\d+px\s*\+\s*env\(safe-area-inset-top/.test(base)
      && css.includes('box-sizing:border-box') && css.includes('top:env(safe-area-inset-top, 0px)')
      && css.includes('#vi95Root.vi95-root.is-closing{pointer-events:none;}') && narrow.includes('flex-direction:column');
  })());
}

/* ═══════════ B. town_v45.js — 5구역 구조화 + 보존 계약 ═══════════ */
{
  check('구역 기준표 import — 실내 3곳과 같은 푯말 이름', TOWN.includes("import { VILLAGE_ZONES_V95 } from './village_interiors_v95.js';"));
  check('5구역 마커 — ①중앙광장 ②대장간 ③여관&모닥불 ④시장&보급 ⑤성문&감시탑', /① 중앙 광장/.test(TOWN) && /② 대장간 거리/.test(TOWN) && /③ 여관 & 모닥불/.test(TOWN)
    && /④ 시장 & 보급 거리/.test(TOWN) && /⑤ 성문 & 감시탑/.test(TOWN));
  check('① 중앙 등불 기념비 + 벤치 + 화단', (TOWN.match(/addLampMonument\(pa95/g) || []).length === 1 && TOWN.includes("'등불 기념비 호박 유리'")
    && TOWN.includes('TownV95_MonumentLight') && TOWN.includes('kind: \'lampCore\'') && (TOWN.match(/addBench\(pa95/g) || []).length === 3 && (TOWN.match(/addPlanter\(pa95/g) || []).length === 2);
  check('② 대장간 거리 — 무기 거치대 2 · 모루 · 담금통 · 숯더미 · 화로 · 화덕 글로우', (TOWN.match(/addWeaponRack\(pa95/g) || []).length === 2
    && TOWN.includes('addAnvil(pa95') && TOWN.includes('addTrough(pa95') && TOWN.includes('addCoalHeap(pa95') && TOWN.includes('addBrazier(pa95, ZG.smithy')
    && TOWN.includes("addGlow(ZG.smithy, -9.5, 1.5, -6.6, 1.9, 'forge'"));
  check('③ 여관 & 모닥불 — 단서 게시판(양피지 5장·랜턴) · 모닥불 벤치 · 동료·용병 모닥불 구역 푯말', TOWN.includes('addClueBoard(pa95, ZG.inn, 7.85, -9.69, -0.965)')
    && TOWN.includes("'단서 게시판 양피지'") && TOWN.includes('addBench(pa95, -11.5, 3.2, 0.36, 1.7)') && TOWN.includes('동료 · 용병 모닥불 구역') && TOWN.includes('COMPANIONS & MERCENARIES'));
  check('④ 시장 & 보급 — 줄무늬 천막 노점 3(적·녹·황토) + 잡화점 · 만물상 입구 + 소모품 진열', (TOWN.match(/addStripedStall\(pa95/g) || []).length === 3
    && TOWN.includes("'stripeRed'") && TOWN.includes("'stripeGreen'") && TOWN.includes("'stripeOchre'") && TOWN.includes('addSupplyShop(pa95, ZG.market)')
    && TOWN.includes('잡화점 · 만물상') && TOWN.includes('잡화점 등불 기름 단지') && TOWN.includes('잡화점 붕대 뭉치') && TOWN.includes('잡화점 여행 식량')
    && TOWN.includes('잡화점 야영 장작') && TOWN.includes('잡화점 단조 숫돌') && TOWN.includes('잡화점 지도 잉크병'));
  check('⑤ 성문 & 감시탑 — 감시탑 2기 · 돌다리 · 화로 2 · 길목 안내 표지판', (TOWN.match(/addGateTower\(pa95/g) || []).length === 2
    && TOWN.includes('addGateBridge(pa95)') && (TOWN.match(/addBrazier\(pa95, ZG.gate/g) || []).length === 2
    && TOWN.includes('야외 사냥터 · 웨이포인트') && TOWN.includes('HUNTING FIELDS & WAYPOINT'));
  check('구역 돌길 5갈래(광장 ↔ 5구역) + 방향 안내 푯말 7면', (TOWN.match(/stonePath\(pa95/g) || []).length === 5 && (TOWN.match(/addSignpost\(pa95/g) || []).length === 6
    && TOWN.includes("addSignMaterial('supply'") && TOWN.includes('VILLAGE_ZONES_V95.smithy.sign') && TOWN.includes('VILLAGE_ZONES_V95.inn.sign')
    && TOWN.includes('VILLAGE_ZONES_V95.market.sign') && TOWN.includes('VILLAGE_ZONES_V95.gate.sign'));
  check('신규 캔버스 — 줄무늬 천막 · 황동 테두리 새김 푯말(Noto Serif CJK KR)', TOWN.includes('function stripedClothCanvas') && TOWN.includes('function zoneSignCanvas')
    && TOWN.includes('Noto Serif CJK KR'));
  check('기존 #676 따뜻한 잔디·노을 톤 보존(추가 코드에 금지 색상 없음)', TOWN.includes('VillageMeadow91.villageLawnCoverage(wx, wz, TOWN_V45_LAYOUT)')
    && TOWN.includes('keyLight: VillageMeadow91.VILLAGE_WARM_THEME.keySun') && ['0x9fd0ec', '0x7fc0ec', '0x1e4444', '0x5e6b92', '0xa8b8ea', '0x4a5360', '0x423c35', '0xa8cce8'].every((h) => !TOWN.includes(h)));
  check('기존 #682 원형 분수(40분할·n:2)·성소·성문·포탈 섹션 마커/계약 보존', TOWN.includes('/* ═══ 6. 원형 돌 분수') && TOWN.includes('/* ═══ 7. 철제 가로등')
    && TOWN.includes('G_loft([\n      { y: 0.26, rx: 1.14, rz: 1.14, n: 2 }') && TOWN.includes('/* ═══ 12. 잿빛 성문 + 웨이포인트')
    && (TOWN.match(/curveSegments: 28/g) || []).length === 2);
  check('기존 마을 좌표·건물 8채·성소(0,0)·분수(-8,1.4)·여관(13,-9)·대장간(-12.5,-8.2) 호환 유지', TOWN.includes('shrine: Object.freeze({ x: 0, z: 0 })')
    && TOWN.includes('well: Object.freeze({ x: -8.0, z: 1.4 })') && TOWN.includes("id: 'smithy', x: -12.5, z: -8.2, ry: 1.041") && TOWN.includes("id: 'tavern', x: 13.0, z: -9.0, ry: -0.965")
    && (TOWN.match(/id: 'house[A-F]'/g) || []).length === 6);
  check('handle 노출 — remodel95 · parts.remodel95 · counts(5구역·푯말·실내 3)', TOWN.includes('remodel95: remodel95Info') && TOWN.includes('remodel95: remodel95Group')
    && TOWN.includes('remodel95Zones: 5, remodel95Signs: remodel95Info ? remodel95Info.signCount : 0, interiors: 3'));
  check('v95 전용 재질 소유(dispose 대상) — stripe* · parch95 · sign95_*', TOWN.includes("name: 'v95_' + sd[0]") && TOWN.includes("name: 'v95_parchment'") && TOWN.includes("name: 'v95_sign_' + key"));
}

/* ═══════════ C. dungeon3d.js / dungeon_ui.js — 진입·닫기·일시정지 배선 ═══════════ */
{
  check('dungeon3d: 실내 기준표 import', D3D.includes("import * as VillageInteriors95 from './dungeon/village_interiors_v95.js';"));
  check('dungeon3d: 문 앞 진입점 3곳 push (inn_door/smithy_door/supply_door · interior 필드 · hint 기준표)', D3D.includes("id: 'inn_door', interior: 'inn'")
    && D3D.includes("id: 'smithy_door', interior: 'smithy'") && D3D.includes("id: 'supply_door', interior: 'supply'")
    && D3D.includes('VillageInteriors95.INTERIORS_V95.inn.hint') && D3D.includes('VillageInteriors95.INTERIORS_V95.smithy.hint') && D3D.includes('VillageInteriors95.INTERIORS_V95.supply.hint'));
  check('dungeon3d: 겹침 시 가장 가까운 시설 선택(문·용병 길드·대장간 겹침 해소)', D3D.includes('let near = null, nearD = Infinity;') && D3D.includes('if (f.near && d <= nearD) { nearD = d; near = f.id; }'));
  check('dungeon3d: 기존 choko 진입점 유지 · Rules.VILLAGE_FACILITIES 12종 무변경', D3D.includes("villageFacilities.push({ id: 'choko'") && Rules.VILLAGE_FACILITIES.length === 12
    && ['forge', 'alchemist', 'merchant', 'board', 'campfire', 'merc', 'portal', 'arena', 'stash', 'cube', 'appraise', 'gate'].every((id, i) => Rules.VILLAGE_FACILITIES[i].id === id));

  check('dungeon_ui: VillageInteriors95 import · initDungeon mount · onRest ACK(true일 때만 requestAdvice) · getPhase · onChange→syncBlockingPause',
    UI.includes("import * as VillageInteriors95 from './dungeon/village_interiors_v95.js';") && UI.includes('VillageInteriors95.mountInteriors(root, {')
    && UI.includes('onRest: () => {') && UI.includes("const ok = env.dispatch({ type: 'DUNGEON_INN' });")
    && UI.includes('if (ok === true) { requestAdvice(); return true; }') && UI.includes("return { ok: false, reason:")
    && UI.includes('getPhase: () => {') && UI.includes('onForgePrepare:') && UI.includes("engine?.invalidateMarkerRects?.('interior')"));
  check('dungeon_ui: mount 옵션 getFloor/getRunId — 마을(activeRun.floor===0 · run.id) 전용 열기/복원 근거 전달',
    UI.includes('getFloor: () => {') && UI.includes('getRunId: () => {') && UI.includes('dungeon.activeRun')
    && UI.includes('return run ? run.floor : null;') && UI.includes("run && run.id != null ? String(run.id) : null;"));
  check('v95 소스: renderOpen 자체 inert 해제 · finishRest 독립 restGen 소유 · finalizeClosed(restoreBackgroundInert 뒤) opener 포커스 · historyRestoreAllowed(floor 0·run 일치)',
    VI_SRC.includes('function finishRest(data, token, gen, btn, ack)') && VI_SRC.includes('let _restGen = 0;')
    && VI_SRC.includes('if (gen !== _restGen || _token !== token) return;')
    && VI_SRC.includes("try { _rootEl.removeAttribute('inert'); } catch (e) { /* noop */ }")
    && /function finalizeClosed\(\)[\s\S]*restoreBackgroundInert\(\);[\s\S]*opener\.focus\(\{ preventScroll: true \}\)/.test(VI_SRC)
    && VI_SRC.includes('function historyRestoreAllowed()') && VI_SRC.includes('Number(f) !== 0') && VI_SRC.includes('currentRunId() !== _openRunId')
    && VI_SRC.includes('function captureOpener()'));
  check('dungeon_ui: blockingOverlayFlags interior → 실내 열림+페이드아웃(isActive) 동안 엔진 일시정지 · 관찰 ID 에 vi95Root',
    UI.includes('interior: (() => { try { return !!VillageInteriors95.isActive(); } catch (e) { return false; } })(),')
    && UI.includes("const PAUSE_OBSERVED_IDS = ['dgModal', 'dgCutscene', 'dgDrawer', 'sheet', 'a1v48Modal', 'a1v48Cut', 'vi95Root'];"));
  check('dungeon_ui: interactVillage — 실내 활성 중 재진입 차단 · 문 3곳 → closeDrawer/closeModal 후 open · 탭 SFX', UI.includes('if (VillageInteriors95.isActive()) return;')
    && UI.includes("else if (id === 'inn_door' || id === 'smithy_door' || id === 'supply_door')") && UI.includes('VillageInteriors95.DOOR_FACILITY_IDS[id]')
    && UI.includes('const opened = VillageInteriors95.open(which);') && UI.includes("if (opened) { env.play?.('tap'); syncBlockingPause(); }"));
  check('dungeon_ui: ESC 최상단 1개만(topmostBlockingOverlay · interior>modal>drawer) · 던전 이탈 시 syncPhase → 실내 정리/마커 제거',
    UI.includes("import { isBlockingOverlayOpen, topmostBlockingOverlay } from './dungeon/ui_pause_gate_v49.js';")
    && UI.includes('const top = topmostBlockingOverlay(blockingOverlayFlags());')
    && UI.includes("if (top === 'interior' && VillageInteriors95.isOpen()) { VillageInteriors95.close(); return true; }")
    && UI.includes("if ((top === 'drawer' || top === 'modal' || top === 'interior') && drawer) { closeDrawer(); return true; }")
    && UI.includes('VillageInteriors95.syncPhase(state && state.phase)'));
}

/* ═══════════ D. rules.js — 장애물: 기존 18개 보존 + v95 구조물 ═══════════ */
{
  const src0 = RULES.slice(RULES.indexOf('export const VILLAGE = Object.freeze({'), RULES.indexOf('spawns: Object.freeze([])'));
  const obsStart = src0.indexOf('obstacles: Object.freeze([');
  const v95At = src0.indexOf('// v95 — 5구역 마을 리모델링 고정 구조물');
  const before = v95At > 0 && obsStart > 0 ? src0.slice(obsStart, v95At) : '';
  check('rules: 기존 마을 장애물 18개 그대로(개수·순서 보존)', (before.match(/Object\.freeze\(\{ x:/g) || []).length === 18
    && Rules.VILLAGE.obstacles[0].x === 0 && Rules.VILLAGE.obstacles[0].z === 0 && Rules.VILLAGE.obstacles[17].x === -13.2 && Rules.VILLAGE.obstacles[17].z === 11.2);
  check('rules: v95 장애물 추가 — 기념비·감시탑 2·천막 3·잡화점·벤치 3·단서 게시판·푯말 5', (Rules.VILLAGE.obstacles || []).length >= 18 + 16
    && Rules.VILLAGE.obstacles.some((o) => o.x === 2.8 && o.z === 3.4) && Rules.VILLAGE.obstacles.some((o) => o.x === -25.3 && o.z === -3.1)
    && Rules.VILLAGE.obstacles.some((o) => o.x === -25.3 && o.z === 4.7) && Rules.VILLAGE.obstacles.some((o) => o.x === 17.5 && o.z === 7.6)
    && Rules.VILLAGE.obstacles.some((o) => o.x === 14.8 && o.z === 8.8) && Rules.VILLAGE.obstacles.some((o) => o.x === 7.85 && o.z === -9.69));
  check('rules: 단서 게시판 최종 좌표(7.85,-9.69) — 주점 OBB LOS 테스트 선(7.75,-7.8→15.5,-1.0)과 충돌하지 않음', (() => {
    const A = { x: 7.75, z: -7.8 }, B = { x: 15.5, z: -1.0 };
    const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz;
    return Rules.VILLAGE.obstacles.every((o) => {
      const t = Math.max(0, Math.min(1, ((o.x - A.x) * dx + (o.z - A.z) * dz) / L2));
      return Math.hypot(A.x + dx * t - o.x, A.z + dz * t - o.z) - o.r >= 0.5;
    });
  })());
  check('rules: 규칙 파일 정적 구문 안전 — VILLAGE_FACILITIES 12종 유지', Rules.VILLAGE_FACILITIES.length === 12);
}

/* ═══════════ E. 에셋 정리 — interiors 폴더 목록 ═══════════ */
{
  const files = readdirSync(resolve(ROOT, 'assets/interiors')).filter((f) => f.endsWith('.webp')).sort();
  check('assets/interiors — webp 3장(inn/smithy/supply)', files.join(',') === 'inn_v95.webp,smithy_v95.webp,supply_v95.webp');
}

/* ═══════════ F. Node 가짜 DOM 픽스처 — 실제 모듈 인스턴스 동작 검증 ═══════════ */
class FakeClassList {
  constructor(el) { this.el = el; }
  _set() { return new Set(String(this.el._className || '').split(/\s+/).filter(Boolean)); }
  _save(s) { this.el._className = Array.from(s).join(' '); }
  add(...c) { const s = this._set(); c.forEach((x) => s.add(x)); this._save(s); }
  remove(...c) { const s = this._set(); c.forEach((x) => s.delete(x)); this._save(s); }
  contains(c) { return this._set().has(c); }
  toggle(c, force) { const s = this._set(); const on = force === undefined ? !s.has(c) : !!force; if (on) s.add(c); else s.delete(c); this._save(s); return on; }
}

function parseAttrs(str) {
  const out = {};
  const re = /([a-zA-Z0-9_:-]+)(?:\s*=\s*"([^"]*)")?/g;
  let m;
  while ((m = re.exec(str))) {
    if (!m[1]) continue;
    out[m[1]] = m[2] === undefined ? '' : m[2];
  }
  return out;
}

function matchSimple(el, sel) {
  sel = sel.trim();
  if (!sel) return false;
  let needNotDisabled = false;
  sel = sel.replace(/:not\(\[disabled\]\)/g, () => { needNotDisabled = true; return ''; });
  if (needNotDisabled && el.disabled) return false;
  const tagM = sel.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
  if (tagM) { if (el.tagName !== tagM[0].toUpperCase()) return false; sel = sel.slice(tagM[0].length); }
  const attrRe = /\[([a-zA-Z0-9_:-]+)(?:="([^"]*)")?\]/g;
  let m;
  while ((m = attrRe.exec(sel))) {
    const name = m[1], val = m[2];
    if (val === undefined) { if (!el.hasAttribute(name)) return false; }
    else if (el.getAttribute(name) !== val) return false;
  }
  sel = sel.replace(attrRe, '');
  for (const c of sel.split('.').filter(Boolean)) if (!el.classList.contains(c)) return false;
  return true;
}

class FakeElement {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.attributes = new Map();
    this._listeners = new Map();
    this._className = '';
    this.hidden = false;
    this.disabled = false;
    this.style = {};
    this.textContent = '';
    this.classList = new FakeClassList(this);
  }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', String(v)); }
  get className() { return this._className; }
  set className(v) { this._className = String(v); }
  get isConnected() { let p = this; while (p.parentNode) p = p.parentNode; return p === this.ownerDocument.documentElement; }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'class') this._className = String(value);
    else if (name === 'hidden') this.hidden = true;
    else if (name === 'disabled') this.disabled = true;
  }
  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }
  hasAttribute(name) { return this.attributes.has(name); }
  removeAttribute(name) {
    this.attributes.delete(name);
    if (name === 'hidden') this.hidden = false;
    else if (name === 'disabled') this.disabled = false;
  }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  removeChild(child) { const i = this.children.indexOf(child); if (i >= 0) this.children.splice(i, 1); child.parentNode = null; return child; }
  addEventListener(type, fn) { if (!this._listeners.has(type)) this._listeners.set(type, []); this._listeners.get(type).push(fn); }
  removeEventListener(type, fn) { const a = this._listeners.get(type) || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
  dispatchEvent(ev) {
    if (!ev.target) ev.target = this;
    const a = this._listeners.get(ev.type) || [];
    for (const fn of a.slice()) fn.call(this, ev);
    return true;
  }
  focus() { this.ownerDocument.activeElement = this; }
  _descendants(out) { for (const c of this.children) { out.push(c); c._descendants(out); } return out; }
  querySelectorAll(sel) {
    const parts = String(sel).split(',').map((s) => s.trim()).filter(Boolean);
    const all = []; this._descendants(all);
    return all.filter((el) => parts.some((p) => matchSimple(el, p)));
  }
  querySelector(sel) { const a = this.querySelectorAll(sel); return a.length ? a[0] : null; }
  set innerHTML(html) {
    this._innerHTML = String(html || '');
    this.children = [];
    const stack = [this];
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*)>/g;
    const voids = { img: 1, br: 1, hr: 1, input: 1, meta: 1, link: 1, source: 1 };
    let m;
    while ((m = re.exec(this._innerHTML))) {
      const closing = m[1] === '/';
      const tag = m[2].toLowerCase();
      if (closing) { if (stack.length > 1) stack.pop(); continue; }
      const el = this.ownerDocument.createElement(tag);
      const attrs = parseAttrs(m[3] || '');
      for (const k of Object.keys(attrs)) el.setAttribute(k, attrs[k]);
      stack[stack.length - 1].appendChild(el);
      const selfClose = /\/\s*$/.test(m[3] || '') || voids[tag];
      if (!selfClose) stack.push(el);
    }
  }
  get innerHTML() { return this._innerHTML; }
}

function makeDoc() {
  const doc = { nodeType: 9, activeElement: null, _listeners: new Map() };
  doc.documentElement = new FakeElement(doc, 'html');
  doc.head = new FakeElement(doc, 'head');
  doc.body = new FakeElement(doc, 'body');
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  doc.createElement = (tag) => new FakeElement(doc, tag);
  doc.getElementById = (id) => {
    const all = doc.documentElement._descendants([]);
    for (const el of all) if (el.id === id) return el;
    return null;
  };
  doc.querySelector = (sel) => doc.documentElement.querySelector(sel);
  doc.addEventListener = (type, fn) => { if (!doc._listeners.has(type)) doc._listeners.set(type, []); doc._listeners.get(type).push(fn); };
  doc.removeEventListener = () => {};
  doc.dispatchEvent = (ev) => { const a = doc._listeners.get(ev.type) || []; for (const fn of a) fn(ev); return true; };
  return doc;
}

function makeWin(doc) {
  const listeners = new Map();
  let now = 0, tid = 1;
  const timers = new Map();
  let reduced = false;
  const h = {
    _entries: [{ state: null }], _idx: 0, _backPending: false,
    get state() { return this._entries[this._idx].state; },
    get length() { return this._entries.length; },
    get __idx() { return this._idx; },
    get __backPending() { return this._backPending; },
    pushState(state) { this._entries = this._entries.slice(0, this._idx + 1); this._entries.push({ state }); this._idx = this._entries.length - 1; },
    replaceState(state) { this._entries[this._idx].state = state; },
    back() { if (this._idx > 0) this._backPending = true; },
  };
  const win = {
    document: doc, history: h,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) { const a = listeners.get(type) || []; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
    dispatchEvent(ev) { if (!ev.target) ev.target = win; const a = listeners.get(ev.type) || []; for (const fn of a.slice()) fn.call(win, ev); return true; },
    setTimeout(fn, ms) { const id = tid++; timers.set(id, { fn, at: now + (Number(ms) || 0) }); return id; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(fn) { return win.setTimeout(() => fn(now), 16); },
    matchMedia(q) { return { matches: /reduced-motion/.test(String(q)) ? reduced : false, addEventListener() {}, removeEventListener() {} }; },
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; this.defaultPrevented = false; } },
    location: { href: 'http://test.local/' },
  };
  win.__setReduced = (v) => { reduced = !!v; };
  win.__advance = (ms) => {
    now += ms;
    for (let guard = 0; guard < 50; guard += 1) {
      const due = Array.from(timers.entries()).filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at);
      if (!due.length) break;
      for (const [id, t] of due) { if (timers.has(id)) { timers.delete(id); t.fn(); } }
    }
  };
  win.__dispatchPop = () => win.dispatchEvent({ type: 'popstate', state: h.state });
  // 브라우저 history.back() 착지 시뮬레이션 — 한 칸 뒤로 이동 후 popstate
  win.__deliverBack = () => {
    if (!h._backPending) return false;
    h._backPending = false;
    if (h._idx > 0) h._idx -= 1;
    win.__dispatchPop();
    return true;
  };
  win.__popDelta = (delta) => { // 사용자 뒤로/앞으로가기
    const ni = h._idx + delta;
    if (ni < 0 || ni >= h._entries.length) return false;
    h._idx = ni;
    win.__dispatchPop();
    return true;
  };
  win.__key = (key, extra) => {
    const ev = Object.assign({ type: 'keydown', key, shiftKey: false, defaultPrevented: false, _stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this._stopped = true; } }, extra || {});
    win.dispatchEvent(ev);
    return ev;
  };
  doc.defaultView = win;
  return win;
}

function makeFixture(opts = {}) {
  const doc = makeDoc();
  const win = makeWin(doc);
  if (opts.initialState) win.history.replaceState(opts.initialState);
  if (opts.reduced) win.__setReduced(true);
  // 배경(캔버스 · HUD · 모달) + 열린 버튼
  const opener = doc.createElement('button'); opener.id = 'villageDoor'; doc.body.appendChild(opener);
  const root = doc.createElement('div'); root.id = 'dungeon'; doc.body.appendChild(root);
  const canvas = doc.createElement('canvas'); canvas.id = 'dungeonCanvas'; root.appendChild(canvas);
  const modal = doc.createElement('div'); modal.id = 'dgModal'; modal.hidden = true; root.appendChild(modal);
  const a1 = doc.createElement('div'); a1.id = 'a1v48Modal'; a1.hidden = true; root.appendChild(a1);
  const pre = doc.createElement('div'); pre.id = 'preAria'; pre.setAttribute('aria-hidden', 'false'); root.appendChild(pre);
  const preInert = doc.createElement('div'); preInert.id = 'preInert'; preInert.setAttribute('inert', 'old'); root.appendChild(preInert);
  let phase = opts.phase || 'DUNGEON';
  let restCalls = 0;
  let restImpl = opts.onRest !== undefined ? opts.onRest : () => true;
  let forgeEvents = [];
  const onChangeLog = [];
  const mountOpts = Object.assign({
    onRest: (info) => { restCalls += 1; return restImpl(info); },
    onForgePrepare: (detail) => { forgeEvents.push(detail); },
    onChange: (open, id) => { onChangeLog.push([open, id]); },
    getPhase: typeof opts.getPhase === 'function' ? opts.getPhase : () => phase,
  }, opts.mountOpts || {});
  VI.mountInteriors(root, mountOpts);
  opener.focus();
  return {
    doc, win, root, opener, canvas, modal, a1, pre, preInert,
    get restCalls() { return restCalls; },
    setRest(fn) { restImpl = fn; },
    get forgeEvents() { return forgeEvents; },
    onChangeLog,
    setPhase(p) { phase = p; },
    rootEl() { return doc.getElementById('vi95Root'); },
    stage() { const r = doc.getElementById('vi95Root'); return r ? r.querySelector('.vi95-stage') : null; },
    status() { const s = this.stage(); const el = s ? s.querySelector('.vi95-status') : null; return el ? el.textContent : null; },
    actionBtn() { const s = this.stage(); return s ? s.querySelector('[data-vi95="action"]') : null; },
    click(el) { this.stage().dispatchEvent({ type: 'click', target: el }); },
    key(k, extra) { return this.win.__key(k, extra); },
    cleanup() {
      try { if (this.win.history.__backPending) this.win.__deliverBack(); } catch (e) { /* */ }
      try { VI.unmountInteriors(); } catch (e) { /* */ }
    },
  };
}

/* ── F-1. P0 — 실내 pause gate 실제 배선(5개 회귀) ── */
{
  check('P0: PAUSE_BLOCKING_SELECTORS 에 #vi95Root 포함 · isBlockingOverlayOpen({interior:true}) = true',
    Pause.PAUSE_BLOCKING_SELECTORS.includes('#vi95Root') && Pause.isBlockingOverlayOpen({ interior: true }) === true
    && Pause.isBlockingOverlayOpen({}) === false);

  // ① 단독 열림 → paused · simDt(.016) === 0
  const gate = Pause.createPauseGate(() => {});
  gate.sync({ interior: true });
  check('P0 ① 단독 열림 → paused · simDt(.016) === 0', gate.paused === true && gate.simDt(0.016) === 0);
  // ② 중첩(일반 modal 함께) → 닫아도 실내 유지 동안 계속 paused
  gate.sync({ interior: true, modal: true });
  const changesAfterNested = gate.changes;
  gate.sync({ interior: true, modal: false });
  check('P0 ② 중첩 modal 닫아도 interior 열림 유지 → 계속 paused · dt 0 · 콜백 변화 0',
    gate.paused === true && gate.simDt(0.016) === 0 && gate.changes === changesAfterNested);
  // ③ 깨끗한 닫힘 → 재개
  gate.sync({ interior: false });
  check('P0 ③ 닫힘 → paused false · simDt(.016) === .016', gate.paused === false && gate.simDt(0.016) === 0.016 && gate.simDt(0.05) === 0.05);
  // ④ 사망·강제 동결 우선순위 보존
  check('P0 ④ 사망/강제 동결 우선순위 — resolveEngineFrozen 유지',
    Pause.resolveEngineFrozen({ uiPaused: false, died: true }) === true && Pause.resolveEngineFrozen({ uiPaused: true, died: false }) === true
    && Pause.resolveEngineFrozen({ uiPaused: false, forced: true }) === true && Pause.resolveEngineFrozen({ uiPaused: false, victory: true }) === true
    && Pause.resolveEngineFrozen({ uiPaused: false }) === false);
  // 최상단 z 순서(ESC 1개만)
  check('P0: topmostBlockingOverlay z 순서 — cutscene>act1Modal>interior>modal>drawer',
    Pause.topmostBlockingOverlay({ modal: true, interior: true }) === 'interior'
    && Pause.topmostBlockingOverlay({ modal: true }) === 'modal'
    && Pause.topmostBlockingOverlay({ act1Modal: true, interior: true }) === 'act1Modal'
    && Pause.topmostBlockingOverlay({ cutscene: true, act1Modal: true }) === 'cutscene'
    && Pause.topmostBlockingOverlay({ drawer: true, modal: true }) === 'modal' && Pause.topmostBlockingOverlay({}) === null);

  // 실제 모듈 + 게이트 통합: 열림 → paused / close 직후 240ms 페이드 동안에도 paused / 페이드 종료 후 재개
  const fx = makeFixture();
  const g2 = Pause.createPauseGate(() => {});
  VI.open('inn'); fx.win.__advance(20);
  g2.sync({ interior: VI.isActive() });
  check('P0 통합: 실제 open(inn) → isActive/isOpen · paused · simDt(.016) === 0',
    VI.isOpen() === true && VI.isActive() === true && g2.paused === true && g2.simDt(0.016) === 0);
  VI.close();
  g2.sync({ interior: VI.isActive() });
  check('P0 통합: close() 직후 240ms 페이드아웃 중 — isOpen=false 이지만 isActive=true → paused 유지 · dt 0 · is-closing',
    VI.isOpen() === false && VI.isActive() === true && g2.paused === true && g2.simDt(0.016) === 0
    && fx.rootEl().classList.contains('is-closing') === true);
  fx.win.__advance(240);
  g2.sync({ interior: VI.isActive() });
  check('P0 통합: 240ms 페이드 종료 후 — isActive=false · root hidden · paused 해제 · dt 재개',
    VI.isActive() === false && g2.paused === false && g2.simDt(0.016) === 0.016 && fx.rootEl().hidden === true);
  fx.cleanup();

  // 중첩: 열린 실내 + modal 함께 플래그 → modal 만 닫아도 paused 유지 (dungeon_ui flags 형태)
  const fx2 = makeFixture();
  VI.open('inn');
  const g3 = Pause.createPauseGate(() => {});
  const flagsWithModal = { interior: VI.isActive(), modal: true };
  g3.sync(flagsWithModal);
  g3.sync({ interior: VI.isActive(), modal: false });
  check('P0 통합: 중첩 modal 플래그만 꺼져도 interior isActive → paused 유지 · simDt(.016)===0', g3.paused === true && g3.simDt(0.016) === 0);
  // 사망 상태와 함께: resolveEngineFrozen 우선순위 유지
  check('P0 통합: died=true + interior 닫힘 후에도 frozen 유지', Pause.resolveEngineFrozen({ uiPaused: g3.paused, died: true }) === true);
  VI.close(); fx2.win.__advance(240);
  g3.sync({ interior: VI.isActive() });
  check('P0 통합: 실내 닫힘 후 재개', g3.paused === false && g3.simDt(0.016) === 0.016);
  fx2.cleanup();
}

/* ── F-2. P1 — history/navigation token 경합 ── */
{
  // open → 기존 history.state 키 보존 + 고유 token 병합
  const fx = makeFixture({ initialState: { keep: 1, nested: { a: 2 } } });
  VI.open('inn');
  let st = fx.win.history.state;
  const tokInn = st && st.vi95Token;
  check('P1: open(inn) → history.state 기존 키 보존 + vi95/vi95Token 병합 · 엔트리 push 1',
    fx.win.history.length === 2 && st.vi95 === 'inn' && typeof tokInn === 'string' && tokInn.includes('inn')
    && st.keep === 1 && st.nested && st.nested.a === 2);
  // 연속 전환 open(inn) → open(supply) — replaceState (엔트리 누적 0)
  VI.open('supply');
  st = fx.win.history.state;
  check('P1: 연속 전환 open(inn)→open(supply) — 같은 엔트리 replaceState(엔트리 2개 누적 금지) · token 갱신 · 다른 키 보존',
    fx.win.history.length === 2 && st.vi95 === 'supply' && st.vi95Token !== tokInn && st.vi95Token.includes('supply')
    && st.keep === 1 && st.nested.a === 2 && VI.currentId() === 'supply' && VI.currentToken() === st.vi95Token);
  // 사용자 뒤로가기 → 실내 닫힘 · 마커 없는 엔트리로
  fx.win.__popDelta(-1);
  check('P1: 뒤로가기(popstate) → 실내 닫힘(fromHistory, back 재호출 0) · 현재 엔트리 marker 없음 · 기존 키 유지',
    VI.isOpen() === false && fx.win.history.state.vi95 === undefined && fx.win.history.state.keep === 1 && fx.win.history.length === 2);
  fx.win.__advance(240);
  // 앞으로가기 → 실내 복원(새 엔트리 push 없음)
  fx.win.__popDelta(1);
  check('P1: 앞으로가기(popstate) → 실내 복원(새 엔트리 push 0 · token 유지)',
    VI.isOpen() === true && VI.currentId() === 'supply' && VI.currentToken() === st.vi95Token && fx.win.history.length === 2);
  // 다시 뒤로가기 → 닫힘
  fx.win.__popDelta(-1);
  fx.win.__advance(240);
  check('P1: 다시 뒤로가기 → 닫힘', VI.isOpen() === false && VI.isActive() === false);
  fx.cleanup();

  // 같은 틱 경합: open(inn) → close() (back 예약) → open(smithy) → 늦은 popstate
  const fx2 = makeFixture({ initialState: { keep: 7 } });
  VI.open('inn');
  VI.close();                       // history.back() 예약(pending)
  const pending = fx2.win.history.__backPending;
  VI.open('smithy');                // 같은 틱 재개방
  check('P1 경합: close() 직후 같은 틱 open(smithy) — back 예약 중 · 새 실내 열림 · 지금은 push 보류(deferred)',
    pending === true && VI.isOpen() === true && VI.currentId() === 'smithy' && fx2.win.history.__idx === 1 && fx2.win.history.length === 2);
  fx2.win.__deliverBack();          // 늦은 popstate 착지
  st = fx2.win.history.state;
  check('P1 경합: 늦은 popstate 가 새 smithy 를 닫지 않음 · marker 를 새 엔트리에 복구(vi95=smithy · token 일치 · keep 보존)',
    VI.isOpen() === true && VI.currentId() === 'smithy' && st && st.vi95 === 'smithy' && st.vi95Token === VI.currentToken()
    && st.keep === 7 && fx2.win.history.length === 2 && fx2.win.history.__idx === 1);
  // 이후 정상 close → back 착지 → 닫힘
  VI.close();
  fx2.win.__deliverBack();
  fx2.win.__advance(240);
  check('P1 경합: 복구 후 정상 close → back 착지 → 닫힘 · marker 제거 · 엔트리 1개',
    VI.isOpen() === false && VI.isActive() === false && fx2.win.history.__idx === 0 && fx2.win.history.state.vi95 === undefined && fx2.win.history.length === 2);
  fx2.cleanup();

  // 빠른 재개방: open(inn) → close() → open(inn) 같은 틱 (같은 id 도 새 token)
  const tokSeq = [];
  const fx3 = makeFixture();
  VI.open('inn'); tokSeq.push(VI.currentToken());
  VI.close();
  VI.open('inn'); tokSeq.push(VI.currentToken());
  fx3.win.__deliverBack();
  check('P1 빠른 재개방: 동일 id 재개방도 새 token · 늦은 popstate 흡수 후 열림 유지 · marker 일치',
    tokSeq[0] !== tokSeq[1] && VI.isOpen() === true && VI.currentId() === 'inn' && fx3.win.history.state.vi95 === 'inn'
    && fx3.win.history.state.vi95Token === tokSeq[1]);
  fx3.cleanup();

  // unmount marker cleanup
  const fx4 = makeFixture({ initialState: { keep: 9 } });
  VI.open('inn');
  check('P1 unmount 전: marker 존재', VI.hasHistoryMarker() === true && fx4.win.history.state.vi95 === 'inn');
  VI.unmountInteriors();
  check('P1 unmount: history.state 의 vi95/vi95Token 제거(replaceState · keep 보존) · root 제거 · isActive false',
    fx4.win.history.state.vi95 === undefined && fx4.win.history.state.vi95Token === undefined && fx4.win.history.state.keep === 9
    && fx4.doc.getElementById('vi95Root') === null && VI.isActive() === false && VI.isOpen() === false);

  // phase 이탈(DUNGEON leave) — syncPhase → marker 제거 · back 없이 replaceState
  const fx5 = makeFixture({ initialState: { keep: 3 } });
  VI.open('inn');
  const idxBefore = fx5.win.history.__idx;
  VI.syncPhase('TITLE');
  fx5.win.__advance(240);
  check('P1 phase 이탈: syncPhase(TITLE) → close + marker 제거(replaceState) · back 없음 · hidden · isActive false',
    VI.isOpen() === false && VI.isActive() === false && fx5.win.history.state.vi95 === undefined && fx5.win.history.state.keep === 3
    && fx5.win.history.__idx === idxBefore && fx5.win.history.__backPending === false && fx5.rootEl().hidden === true);
  // phase 체크: DUNGEON 이 아니면 open 거부
  fx5.setPhase('TITLE');
  check('P1 phase 체크: phase != DUNGEON → open() false', VI.open('inn') === false && VI.isOpen() === false);
  fx5.setPhase('DUNGEON');
  check('P1 phase 체크: DUNGEON → open() true', VI.open('inn') === true && VI.isOpen() === true);
  fx5.cleanup();

  // stale marker 정리: 이전 세션에서 남은 vi95 키가 있어도 fresh open 이 깨끗한 base + 새 marker 로 push
  const fx6 = makeFixture();
  fx6.win.history.replaceState({ vi95: 'smithy', vi95Token: 'stale:1', keep: 5 });
  VI.open('supply');
  check('P1 stale marker: 이전 marker 제거된 base 엔트리 + 새 marker 엔트리 · keep 보존',
    fx6.win.history.length === 2 && fx6.win.history._entries[0].state.vi95 === undefined && fx6.win.history._entries[0].state.keep === 5
    && fx6.win.history.state.vi95 === 'supply' && fx6.win.history.state.keep === 5);
  fx6.cleanup();
}

/* ── F-3. P1 — onRest() false 성공 금지 · 오류/거부/중복 클릭 · 단조 미리보기 ── */
{
  // 성공(true) — 성공 문구 표시 + 같은 틱 연타 무시 + 마이크로태스크 후 버튼 활성
  const fx = makeFixture({ onRest: () => true });
  VI.open('inn'); fx.win.__advance(20);
  const btn = fx.actionBtn();
  check('rest: 여관 열림 → 휴식 버튼 존재 · enabled', !!btn && btn.disabled === false);
  fx.click(btn);
  check('rest 성공 ACK(true): 성공 문구 표시 · 버튼 in-flight disabled(aria-busy)',
    fx.status() === VI.INTERIORS_V95.inn.actionDone && fx.status().includes('파티 체력·마나 회복 · 물약 보충')
    && fx.restCalls === 1 && btn.disabled === true && btn.getAttribute('aria-busy') === 'true');
  fx.click(btn); // 같은 틱 연타 — 무시
  check('rest 중복 클릭(같은 틱): onRest 재호출 0 · 문구 유지', fx.restCalls === 1 && fx.status() === VI.INTERIORS_V95.inn.actionDone);
  await Promise.resolve();
  check('rest 성공 후 마이크로태스크: 버튼 잠금 해제', btn.disabled === false && btn.getAttribute('aria-busy') === null);
  fx.cleanup();

  // 실패(false) — 성공 문구 금지, 정직한 실패 문구, 버튼 해제
  const fx2 = makeFixture({ onRest: () => false });
  VI.open('inn'); fx2.win.__advance(20);
  const btn2 = fx2.actionBtn();
  fx2.click(btn2);
  check('rest onRest()=>false: 성공 문구("회복") 미표시 · 실패 문구 · is-err · 버튼 disabled 아님(마이크로태스크 후)',
    fx2.status().includes('휴식하지 못했습니다') && !fx2.status().includes('회복') && fx2.restCalls === 1
    && fx2.stage().querySelector('.vi95-status').classList.contains('is-err') === true);
  await Promise.resolve();
  check('rest 실패 후 마이크로태스크: 버튼 재활성', btn2.disabled === false);
  fx2.cleanup();

  // 오류 throw
  const fx3 = makeFixture({ onRest: () => { throw new Error('boom'); } });
  VI.open('inn'); fx3.win.__advance(20);
  fx3.click(fx3.actionBtn());
  check('rest onRest throw: 성공 문구 미표시 · 실패 문구 표시', fx3.status().includes('휴식하지 못했습니다') && !fx3.status().includes('회복'));
  await Promise.resolve();
  fx3.cleanup();

  // rejected promise
  const fx4 = makeFixture({ onRest: () => Promise.reject(new Error('denied')) });
  VI.open('inn'); fx4.win.__advance(20);
  const btn4 = fx4.actionBtn();
  fx4.click(btn4);
  check('rest rejected promise: 대기 중 disabled · 아직 성공 문구 없음', btn4.disabled === true && !fx4.status().includes('회복'));
  fx4.click(btn4); // 대기 중 중복 클릭
  await new Promise((r) => setTimeout(r, 0));
  await Promise.resolve();
  check('rest rejected promise: onRest 1회 · 실패 문구 · 버튼 재활성',
    fx4.restCalls === 1 && fx4.status().includes('휴식하지 못했습니다') && btn4.disabled === false);
  fx4.cleanup();

  // resolved promise true
  let resolveRest;
  const fx5 = makeFixture({ onRest: () => new Promise((r) => { resolveRest = r; }) });
  VI.open('inn'); fx5.win.__advance(20);
  const btn5 = fx5.actionBtn();
  fx5.click(btn5);
  check('rest async pending: disabled · 성공 문구 없음', btn5.disabled === true && !fx5.status().includes('회복'));
  resolveRest(true);
  await new Promise((r) => setTimeout(r, 0));
  check('rest async resolve(true): 성공 문구 · 버튼 재활성', fx5.status() === VI.INTERIORS_V95.inn.actionDone && btn5.disabled === false);
  fx5.cleanup();

  // undefined 반환 / onRest 미제공 → 성공 금지
  const fx6 = makeFixture({ onRest: () => undefined });
  VI.open('inn'); fx6.win.__advance(20);
  fx6.click(fx6.actionBtn());
  check('rest onRest()=>undefined: ACK 없음 → 성공 문구 미표시', !fx6.status().includes('회복') && fx6.status().includes('휴식하지 못했습니다'));
  await Promise.resolve();
  fx6.cleanup();

  // 대장간 — forge 버튼은 미리보기/훅 전용 문구 · 이벤트 detail.connected=false · 성공(단조 완료) 아님
  const fx7 = makeFixture();
  VI.open('smithy'); fx7.win.__advance(20);
  const forgeBtn = fx7.actionBtn();
  const sm = VI.INTERIORS_V95.smithy;
  check('forge: 버튼 라벨에 미리보기 · forgeNote/hint 에 forge_system_v1 연결 대기 · #707 표기',
    forgeBtn && forgeBtn.getAttribute('data-vi95') === 'action' && sm.action.label.includes('미리보기')
    && sm.forgeNote.includes('forge_system_v1') && sm.forgeNote.includes('연결 대기') && sm.forgeNote.includes('#707'));
  let hookEvent = null;
  fx7.win.addEventListener(VI.FORGE_HOOK_EVENT, (ev) => { hookEvent = ev.detail; });
  fx7.click(forgeBtn);
  check('forge 클릭: 훅 이벤트 detail.connected=false·preview=true · onForgePrepare 호출 · 상태는 미리보기/연결 대기 문구',
    hookEvent && hookEvent.connected === false && hookEvent.preview === true && hookEvent.hook === 'forge_system_v1'
    && fx7.forgeEvents.length === 1 && fx7.status().includes('미리보기') && fx7.status().includes('연결'));
  fx7.cleanup();
}

/* ── F-4. 접근성 · 모바일 — 배경 inert/aria · Tab trap · 포커스 복원 · ESC 최상단 · 페이드 입력 동기화 ── */
{
  const fx = makeFixture();
  // 열기 전 상태 저장
  check('a11y: 열기 전 배경은 inert/aria-hidden 없음(사전 aria-hidden=false · inert=old 보존 대상 확인)',
    fx.canvas.hasAttribute('inert') === false && fx.pre.getAttribute('aria-hidden') === 'false' && fx.preInert.getAttribute('inert') === 'old');
  VI.open('inn'); fx.win.__advance(20);
  const rootEl = fx.rootEl();
  check('a11y: 열림 → 배경 inert + aria-hidden=true · 기존 값 보존 기록 · 고유 aria-label',
    fx.canvas.hasAttribute('inert') === true && fx.canvas.getAttribute('aria-hidden') === 'true'
    && fx.modal.hasAttribute('inert') === true && fx.pre.getAttribute('aria-hidden') === 'true'
    && rootEl.getAttribute('aria-label').includes('여관') && rootEl.classList.contains('is-open') === true);
  // Tab trap: 열 때 초기 포커스는 primary 버튼
  const focusables = rootEl.querySelectorAll('button, [href], input, select, textarea, [tabindex]');
  check('a11y: 초기 포커스는 실내 버튼 안(primary) · 포커스 가능 요소 3개(뒤로 · 액션 · 나가기)',
    focusables.length === 3 && fx.doc.activeElement === fx.actionBtn());
  // 마지막(나가기 ghost)에서 Tab → 첫 요소(back)
  const lastBtn = focusables[focusables.length - 1];
  lastBtn.focus();
  const tabEv = fx.key('Tab');
  check('a11y: Tab trap — 마지막에서 Tab → 첫 요소로 순환 · preventDefault/stopPropagation',
    fx.doc.activeElement === focusables[0] && tabEv.defaultPrevented === true && tabEv._stopped === true);
  const backEv = fx.key('Tab', { shiftKey: true });
  check('a11y: Shift+Tab trap — 첫 요소에서 Shift+Tab → 마지막 요소로 순환',
    fx.doc.activeElement === focusables[focusables.length - 1] && backEv.defaultPrevented === true);
  // 상위 오버레이가 열려 있으면 ESC/Tab 을 가로채지 않는다
  fx.a1.hidden = false;
  const escTop = fx.key('Escape');
  check('a11y: 상위 a1v48Modal 열림 중 ESC → 실내는 닫지 않고 이벤트를 넘김(최상단 소유)',
    VI.isOpen() === true && escTop.defaultPrevented === false && escTop._stopped === false);
  fx.a1.hidden = true;
  // 하위 modal(dgModal) 함께 열려 있어도 ESC → 실내(34)만 닫고 modal(30)은 유지(연쇄 닫힘 금지)
  fx.modal.hidden = false;
  const escEv = fx.key('Escape');
  check('a11y: ESC 1회 → 최상단 실내만 닫힘(하위 dgModal 유지 · preventDefault)',
    VI.isOpen() === false && fx.modal.hidden === false && escEv.defaultPrevented === true && escEv._stopped === true);
  // 240ms 페이드 중: 입력 무시 + 배경 inert 유지 + opener 포커스는 finalizeClosed(배경 inert 해제 후)에 복원
  check('a11y: close 직후 페이드 중 — root inert(입력 차단) · 배경 inert 유지 · 포커스 opener 아직 미복원 · 추가 ESC 무시',
    rootEl.getAttribute('inert') === '' && fx.canvas.hasAttribute('inert') === true && fx.doc.activeElement !== fx.opener
    && (() => { const ev2 = fx.key('Escape'); return ev2.defaultPrevented === false; })());
  fx.win.__advance(240);
  check('a11y: 페이드 종료 → root hidden · root inert 제거 · 배경 inert/aria 원상 복구(사전 값 보존) · opener 포커스 복원',
    rootEl.hidden === true && rootEl.hasAttribute('inert') === false && fx.canvas.hasAttribute('inert') === false
    && fx.canvas.hasAttribute('aria-hidden') === false && fx.pre.getAttribute('aria-hidden') === 'false' && fx.preInert.getAttribute('inert') === 'old'
    && fx.doc.activeElement === fx.opener);
  // unmount 중 열려 있으면 원상 복구
  VI.open('smithy'); fx.win.__advance(20);
  VI.unmountInteriors();
  check('a11y: 실내 열린 채 unmount → 배경 inert/aria 원상 복구 · root 제거',
    fx.canvas.hasAttribute('inert') === false && fx.canvas.hasAttribute('aria-hidden') === false && fx.pre.getAttribute('aria-hidden') === 'false');

  // ESC 최상단(nested) — 실내 위 상위 a1v48Modal 열리면 실내는 유지, 닫은 뒤 ESC 는 실내만
  const fx2 = makeFixture();
  VI.open('inn'); fx2.win.__advance(20);
  fx2.a1.hidden = false;
  fx2.key('Escape');
  fx2.a1.hidden = true;
  const esc2 = fx2.key('Escape');
  check('a11y: 상위 닫힌 뒤 ESC → 실내 1회만 닫힘', VI.isOpen() === false && esc2.defaultPrevented === true);
  fx2.win.__advance(240);
  fx2.cleanup();

  // 페이드 중 입력·재개방 동기화: close() 후 페이드 중 다시 open → 타이머 취소 · paused 유지 · 페이드 타이머가 새 실내를 숨기지 않음
  const fx3 = makeFixture();
  VI.open('inn'); fx3.win.__advance(20);
  VI.close();
  fx3.win.__advance(120); // 페이드 도중
  VI.open('supply');
  fx3.win.__advance(200); // 원래 hide 타이머 시점 경과
  check('페이드 중 재개방: 이전 hide 타이머 취소 → 새 실내 hidden 아님 · is-open · isActive true',
    fx3.rootEl().hidden === false && VI.isOpen() === true && VI.currentId() === 'supply' && VI.isActive() === true);
  fx3.cleanup();

  // reduced-motion — 즉시 hide · 즉시 해제
  const fx4 = makeFixture({ reduced: true });
  VI.open('inn');
  check('reduced-motion: open 직후 즉시 is-open · close 즉시 hidden(페이드 없음)',
    (fx4.rootEl().classList.contains('is-open') === true));
  VI.close();
  check('reduced-motion: close 즉시 hidden · isActive false', fx4.rootEl().hidden === true && VI.isActive() === false);
  fx4.cleanup();
}

/* ── F-5. DOT 재검증 3건 — ① 재개방 inert 해제 ② 늦은 비동기 ACK 격리 ③ 포커스 시점·마을 전용 복원 ── */
{
  // ①-a 다른 실내로 빠른 재개방(240ms 페이드 이내): close 가 건 inert 가 풀려 클릭·포커스 가능
  const fx = makeFixture();
  VI.open('inn'); fx.win.__advance(20);
  VI.close();
  fx.win.__advance(100); // 240ms 이내
  VI.open('smithy');
  fx.win.__advance(300);
  const rootEl = fx.rootEl();
  check('DOT① 재개방 inert: open(inn)→close→240ms 이내 open(smithy) → #vi95Root inert 없음 · is-open · hidden=false · is-closing 없음',
    rootEl.hasAttribute('inert') === false && rootEl.hidden === false && rootEl.classList.contains('is-open') === true
    && rootEl.classList.contains('is-closing') === false && VI.isOpen() === true && VI.currentId() === 'smithy' && VI.isActive() === true);
  const btn = fx.actionBtn();
  let hook = null;
  fx.win.addEventListener(VI.FORGE_HOOK_EVENT, (ev) => { hook = ev.detail; });
  btn.focus();
  check('DOT① 재개방 inert: 재개방 후 버튼 포커스 가능(activeElement)', !!btn && fx.doc.activeElement === btn && btn.disabled === false);
  fx.click(btn);
  check('DOT① 재개방 inert: 재개방 후 버튼 클릭 디스패치 동작(대장간 미리보기 훅 1회 · 상태 문구)', hook && hook.interior === 'smithy'
    && fx.forgeEvents.length === 1 && fx.status().includes('미리보기'));
  fx.cleanup();

  // ①-b 같은 실내로 빠른 재개방 open(inn)→close→open(inn)
  const fx2 = makeFixture({ onRest: () => true });
  VI.open('inn'); fx2.win.__advance(20);
  VI.close(); fx2.win.__advance(60);
  VI.open('inn'); fx2.win.__advance(300);
  const root2 = fx2.rootEl();
  const btn2 = fx2.actionBtn();
  check('DOT① 재개방 inert(동일 id): open(inn)→close→open(inn) → inert 없음 · is-open · hidden=false',
    root2.hasAttribute('inert') === false && root2.hidden === false && root2.classList.contains('is-open') === true && VI.currentId() === 'inn');
  btn2.focus();
  fx2.click(btn2);
  check('DOT① 재개방 inert(동일 id): 재개방 후 버튼 포커스·클릭 → 휴식 1회 · 성공 문구', fx2.doc.activeElement === btn2 && fx2.restCalls === 1
    && fx2.status() === VI.INTERIORS_V95.inn.actionDone);
  fx2.cleanup();

  // ①-c history forward 복원 후 inert 해제 + 버튼 동작
  const fx3 = makeFixture();
  VI.open('inn'); fx3.win.__advance(20);
  fx3.win.__popDelta(-1); fx3.win.__advance(240);
  fx3.win.__popDelta(1); fx3.win.__advance(20);
  const root3 = fx3.rootEl();
  const btn3 = fx3.actionBtn();
  check('DOT① 재개방 inert(forward): history forward 복원 → inert 없음 · hidden=false · is-open',
    VI.isOpen() === true && VI.currentId() === 'inn' && root3.hasAttribute('inert') === false && root3.hidden === false
    && root3.classList.contains('is-open') === true);
  btn3.focus();
  fx3.click(btn3);
  check('DOT① 재개방 inert(forward): 복원 후 버튼 포커스·휴식 클릭 동작', fx3.doc.activeElement === btn3 && fx3.restCalls === 1
    && fx3.status() === VI.INTERIORS_V95.inn.actionDone);
  fx3.cleanup();

  // ② DOT 정확 회귀: 이전 Promise resolve 가 새 _actionPending 을 풀지 않는다
  const res1 = [];
  const fx4 = makeFixture({ onRest: () => new Promise((r) => { res1.push(r); }) });
  VI.open('inn'); fx4.win.__advance(20);
  fx4.click(fx4.actionBtn()); // inn 휴식 #1 pending
  check('DOT② stale ACK: inn 휴식 #1 pending → restCalls 1 · 버튼 disabled', fx4.restCalls === 1 && res1.length === 1 && fx4.actionBtn().disabled === true);
  VI.open('smithy');
  VI.open('inn');
  fx4.win.__advance(20);
  const btnNow = fx4.actionBtn();
  fx4.click(btnNow); // inn 휴식 #2 pending
  check('DOT② stale ACK: smithy→inn 후 휴식 #2 pending → restCalls 2 · 새 버튼 disabled/aria-busy', fx4.restCalls === 2 && res1.length === 2
    && btnNow.disabled === true && btnNow.getAttribute('aria-busy') === 'true');
  res1[0](true); // 이전 #1 Promise resolve
  await new Promise((r) => setTimeout(r, 0));
  await Promise.resolve();
  check('DOT② stale ACK: 이전 #1 resolve 후에도 새 잠금 유지 — 버튼 disabled·aria-busy 유지 · 성공/오류 문구 미변경',
    btnNow.disabled === true && btnNow.getAttribute('aria-busy') === 'true' && fx4.status() === '');
  fx4.click(btnNow);
  check('DOT② stale ACK(DOT 정확 회귀): 이전 Promise resolve 후 actionBtn 클릭 → restCalls === 2 (3 아님)', fx4.restCalls === 2);
  res1[1](true); // 현재 #2 resolve
  await new Promise((r) => setTimeout(r, 0));
  check('DOT② stale ACK: 현재 #2 resolve → 성공 문구 · 버튼 재활성 · 이후 재클릭 가능(restCalls 3)', fx4.status() === VI.INTERIORS_V95.inn.actionDone
    && btnNow.disabled === false);
  fx4.click(btnNow);
  check('DOT② stale ACK: #2 완료 뒤 새 휴식 #3 시작 가능', fx4.restCalls === 3);
  res1[2](true);
  await new Promise((r) => setTimeout(r, 0));
  fx4.cleanup();

  // ②-b 전환 중 이전 요청 성공/거부가 현재 상태를 건드리지 않는다
  const res2 = [];
  const fx5 = makeFixture({ onRest: () => new Promise((r, j) => { res2.push({ r, j }); }) });
  VI.open('inn'); fx5.win.__advance(20);
  fx5.click(fx5.actionBtn()); // #1
  VI.open('smithy'); fx5.win.__advance(20);
  res2[0].r(true);
  await new Promise((r) => setTimeout(r, 0));
  const forgeBtn = fx5.actionBtn();
  check('DOT② 전환 중 이전 ACK(성공): 현재 smithy 상태·버튼 미변경(성공 문구 없음 · disabled/aria-busy 없음)',
    VI.currentId() === 'smithy' && fx5.status() === '' && forgeBtn.disabled === false && forgeBtn.getAttribute('aria-busy') === null);
  // 거부도 새 요청 대기 중에는 오류 문구를 띄우지 않는다
  VI.open('inn'); fx5.win.__advance(20);
  fx5.click(fx5.actionBtn()); // #2
  VI.open('smithy'); VI.open('inn'); fx5.win.__advance(20);
  const b5 = fx5.actionBtn();
  fx5.click(b5); // #3 pending
  res2[1].j(new Error('old fail'));
  await new Promise((r) => setTimeout(r, 0));
  check('DOT② 전환 중 이전 ACK(거부): 현재 #3 대기 잠금 유지 · 오류 문구 미표시', b5.disabled === true && fx5.status() === '');
  res2[2].r(true);
  await new Promise((r) => setTimeout(r, 0));
  check('DOT② 전환 중 이전 ACK: 현재 #3 정상 성공', fx5.status() === VI.INTERIORS_V95.inn.actionDone && b5.disabled === false);
  fx5.cleanup();

  // ②-c 닫기 페이드 중 이전 요청 완료 → 잠금/상태 미변경 · 재개방 정상
  const res3 = [];
  const fx6 = makeFixture({ onRest: () => new Promise((r) => { res3.push(r); }) });
  VI.open('inn'); fx6.win.__advance(20);
  fx6.click(fx6.actionBtn()); // #1
  VI.close(); fx6.win.__advance(100);
  res3[0](true);
  await new Promise((r) => setTimeout(r, 0));
  check('DOT② 닫기 중 이전 ACK: 페이드 중 resolve → isOpen false · root inert 유지 · 오류/성공 상태 없음',
    VI.isOpen() === false && fx6.rootEl().hasAttribute('inert') === true);
  VI.open('inn'); fx6.win.__advance(20);
  const b6 = fx6.actionBtn();
  check('DOT② 닫기 중 이전 ACK: 재개방 후 새 버튼 enabled(inert 해제 · 이전 ACK 간섭 0)', b6 && b6.disabled === false
    && fx6.rootEl().hasAttribute('inert') === false && fx6.status() === '');
  fx6.cleanup();

  // ③-a 포커스 복원 시점: finalizeClosed + restoreBackgroundInert 뒤
  const fx7 = makeFixture();
  VI.open('inn'); fx7.win.__advance(20);
  check('DOT③ focus 시점: 열림 → 초기 포커스는 실내 버튼(opener 아님)', fx7.doc.activeElement === fx7.actionBtn() && fx7.doc.activeElement !== fx7.opener);
  VI.close();
  check('DOT③ focus 시점: close 직후 페이드 중 — opener 로 포커스 이동 안 함 · 배경 inert 유지 · root inert',
    fx7.doc.activeElement !== fx7.opener && fx7.canvas.hasAttribute('inert') === true && fx7.rootEl().hasAttribute('inert') === true);
  fx7.win.__deliverBack(); // 브라우저 history.back() 착지
  fx7.win.__advance(240);
  check('DOT③ focus 시점: 240ms 페이드 종료 → restoreBackgroundInert 후 opener 포커스 복원',
    fx7.canvas.hasAttribute('inert') === false && fx7.rootEl().hasAttribute('inert') === false && fx7.doc.activeElement === fx7.opener);
  // ③-b 빠른 재개방에도 최초 opener 유지(#vi95Root·stale 버튼으로 덮어쓰지 않음)
  VI.open('inn'); fx7.win.__advance(20);
  VI.close(); fx7.win.__advance(100);
  VI.open('smithy'); fx7.win.__advance(300); // 페이드 이내 재개방(back 예약 중)
  fx7.win.__deliverBack(); // 늦은 back 착지 → defer push 복구
  check('DOT③ opener 보존: 페이드 중 재개방 → 현재 실내 버튼 포커스', fx7.doc.activeElement === fx7.actionBtn() && VI.currentId() === 'smithy');
  VI.close();
  fx7.win.__deliverBack();
  fx7.win.__advance(240);
  check('DOT③ opener 보존: 재개방 뒤 닫아도 최초 opener 로 복원(root·stale 버튼 아님)', fx7.doc.activeElement === fx7.opener);
  VI.open('inn'); fx7.win.__advance(20); VI.close(); fx7.win.__deliverBack(); fx7.win.__advance(240);
  check('DOT③ opener 보존: 다음 열기/닫기도 opener 복원', fx7.doc.activeElement === fx7.opener);
  fx7.cleanup();

  // ③-c 마을(floor 0 · 같은 run) 전용 history forward 복원
  let floor = 0;
  let runId = 'town-1';
  const fx8 = makeFixture({ mountOpts: { getFloor: () => floor, getRunId: () => runId } });
  VI.open('inn'); fx8.win.__advance(20);
  fx8.win.__popDelta(-1); fx8.win.__advance(240); // 뒤로가기 → 닫힘
  check('DOT③ floor: 마을(floor 0) 뒤로가기 → 닫힘', VI.isOpen() === false && VI.isActive() === false);
  floor = 1; // 비마을 던전 층
  fx8.win.__popDelta(1); // 앞으로가기
  check('DOT③ floor: 비마을(floor 1)에서 history forward → 실내 복원 금지 · isOpen false · marker 정리',
    VI.isOpen() === false && VI.isActive() === false && fx8.win.history.state.vi95 === undefined && fx8.win.history.state.vi95Token === undefined);
  check('DOT③ floor: 비마을(floor 1)에서는 open() 도 거부', VI.open('inn') === false && VI.isOpen() === false);
  floor = 0;
  VI.open('inn'); fx8.win.__advance(20);
  fx8.win.__popDelta(-1); fx8.win.__advance(240);
  floor = 2;
  fx8.win.__popDelta(1);
  check('DOT③ floor: floor 2 에서 history forward → 복원 금지 · marker 정리', VI.isOpen() === false && fx8.win.history.state.vi95 === undefined);
  floor = 0;
  VI.open('inn'); fx8.win.__advance(20); // run town-1
  fx8.win.__popDelta(-1); fx8.win.__advance(240);
  runId = 'town-2';
  fx8.win.__popDelta(1);
  check('DOT③ run: floor 0 이라도 다른 마을 run(town-2 ≠ town-1) → forward 복원 금지 · marker 정리',
    VI.isOpen() === false && fx8.win.history.state.vi95 === undefined);
  VI.open('inn'); fx8.win.__advance(20); // run town-2
  fx8.win.__popDelta(-1); fx8.win.__advance(240);
  fx8.win.__popDelta(1); fx8.win.__advance(20);
  check('DOT③ run: 같은 run(town-2)·floor 0 forward → 정상 복원 · inert 없음', VI.isOpen() === true && VI.currentId() === 'inn'
    && fx8.rootEl().hasAttribute('inert') === false);
  fx8.win.__popDelta(-1); fx8.win.__advance(240);
  floor = null; // activeRun 없음
  fx8.win.__popDelta(1);
  check('DOT③ floor: activeRun 없음(floor null) → forward 복원 금지 · marker 정리', VI.isOpen() === false && fx8.win.history.state.vi95 === undefined);
  floor = 0;
  VI.open('inn'); fx8.win.__advance(20);
  fx8.win.__popDelta(-1); fx8.win.__advance(240);
  fx8.setPhase('TITLE');
  fx8.win.__popDelta(1);
  check('DOT③ phase: phase != DUNGEON(floor 0 이라도) → forward 복원 금지 · marker 정리', VI.isOpen() === false && fx8.win.history.state.vi95 === undefined);
  fx8.setPhase('DUNGEON');
  fx8.cleanup();
}

console.log('VILLAGE-REMODEL v95 QA: ' + pass + ' pass, ' + fail + ' fail');
if (fail > 0) process.exit(1);
