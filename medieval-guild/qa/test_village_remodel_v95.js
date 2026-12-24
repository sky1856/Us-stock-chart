// test_village_remodel_v95.js — 《다크 솔트》 v95 「5구역 마을 리모델링 + 실내 3곳(여관·대장간·보급소)」 Node 단위·회귀 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_village_remodel_v95.js
//
// 검증 경계
//  · village_interiors_v95.js : 순수 데이터(5구역 기준표 · 실내 3곳) + DOM 오버레이(3D 추가 0 · prefers-reduced-motion · ESC · popstate)
//  · town_v45.js              : 5구역 3D 리모델링(등불 기념비·대장간 거리·여관/모닥불·시장 천막·성문 감시탑·돌길·방향 푯말 7) — 기존 #676/#682 보존
//  · dungeon3d.js             : 문 앞 진입점 3곳(inn_door/smithy_door/supply_door) · 겹침 시 가장 가까운 시설 우선 · Rules.VILLAGE_FACILITIES 12종 계약 무변경
//  · dungeon_ui.js            : 실내 mount · 인터랙션 → open · ESC 닫기 · 일시정지 게이트(interior) · 던전 이탈 시 정리
//  · rules.js                 : 기존 장애물 18개 보존 + v95 구조물 장애물 추가
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as Rules from '../src/dungeon/rules.js';
import * as VI from '../src/dungeon/village_interiors_v95.js';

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
  check('모듈 ID/버전', VI.MODULE_ID === 'village_interiors_v95' && VI.MODULE_VERSION === '95.0.0');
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
    && inn.rumors.length === 3 && inn.rumors.every((r) => r.who && r.line && r.line.length > 10)
    && inn.features.some((f) => f.label === '벽난로') && inn.features.some((f) => f.label === '나무 테이블') && inn.features.some((f) => f.label.includes('호박빛')));
  check('대장간 — 화덕 불꽃·모루·무기 선반 + 대장장이 한 마디 + forge_system_v1 훅', sm.zone === '대장간 거리'
    && sm.quote && sm.quoteWho.includes('대장장이') && sm.forgeNote.includes('forge_system_v1')
    && sm.action && sm.action.id === 'forge' && VI.FORGE_HOOK_ID === 'forge_system_v1' && sm.todo.length === 3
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

  check('모듈 가벼움 — 3D(three import)·WebGL·캔버스 없음(모바일 FPS 부담 0)', !/from ['"]three['"]/.test(VI_SRC) && !/WebGL|THREE\./.test(VI_SRC) && !/requestAnimationFrame\(.*render/.test(VI_SRC));
  check('전환·접근성 — 페이드 transition · prefers-reduced-motion 존중 · ESC · popstate(뒤로가기) · history.pushState', /transition:opacity/.test(VI_SRC)
    && VI_SRC.includes('prefers-reduced-motion') && VI_SRC.includes('isReducedMotion') && VI_SRC.includes("ev.key === 'Escape'")
    && VI_SRC.includes("addEventListener('popstate'") && VI_SRC.includes('history.pushState') && VI_SRC.includes('history.back()'));
  check('내부 HTML 이스케이프 · aria(dialog · aria-modal · aria-live)', VI_SRC.includes('function escHtml') && VI_SRC.includes("el.setAttribute('role', 'dialog')")
    && VI_SRC.includes("el.setAttribute('aria-modal', 'true')") && VI_SRC.includes('aria-live="polite"'));
  check('forge_system_v1 훅 — 이벤트 이름·연결 준비 상태 노출', VI.FORGE_HOOK_EVENT === 'darksalt:forge-system-v1-hook' && VI_SRC.includes('connected: false') && VI_SRC.includes('FORGE_HOOK_EVENT'));
  check('mount/unmount 노출 + mount 중복 생성 가드', /export function mountInteriors/.test(VI_SRC) && /export function unmountInteriors/.test(VI_SRC)
    && VI_SRC.includes('_rootEl && _rootEl.isConnected'));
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
  check('dungeon_ui: VillageInteriors95 import · initDungeon mount(rest→DUNGEON_INN+requestAdvice · forge 훅 · onChange→syncBlockingPause)',
    UI.includes("import * as VillageInteriors95 from './dungeon/village_interiors_v95.js';") && UI.includes('VillageInteriors95.mountInteriors(root, {')
    && UI.includes("onRest: () => { env.dispatch({ type: 'DUNGEON_INN' }); requestAdvice(); }") && UI.includes('onForgePrepare:') && UI.includes("engine?.invalidateMarkerRects?.('interior')"));
  check('dungeon_ui: blockingOverlayFlags interior → 실내 열림 동안 엔진 일시정지', UI.includes('interior: (() => { try { return !!VillageInteriors95.isOpen(); } catch (e) { return false; } })(),'));
  check('dungeon_ui: interactVillage — 실내 열림 중 재진입 차단 · 문 3곳 → closeDrawer/closeModal 후 open · 탭 SFX', UI.includes('if (VillageInteriors95.isOpen()) return;')
    && UI.includes("else if (id === 'inn_door' || id === 'smithy_door' || id === 'supply_door')") && UI.includes('VillageInteriors95.DOOR_FACILITY_IDS[id]')
    && UI.includes('const opened = VillageInteriors95.open(which);') && UI.includes("if (opened) { env.play?.('tap'); syncBlockingPause(); }"));
  check('dungeon_ui: ESC → 실내 먼저 닫기 · 던전 이탈 시 실내 정리', UI.includes('if (VillageInteriors95.isOpen()) { VillageInteriors95.close(); return true; }')
    && UI.includes('if (VillageInteriors95.isOpen()) VillageInteriors95.close(); } catch (e) { /* */ } // v95'));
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

console.log('VILLAGE-REMODEL v95 QA: ' + pass + ' pass, ' + fail + ' fail');
if (fail > 0) process.exit(1);
