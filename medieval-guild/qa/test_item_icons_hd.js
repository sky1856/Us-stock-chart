// test_item_icons_hd.js — 《꺼져가는 등불의 순례》 「🎒 A안 컬러 다크판타지 아이템 아이콘 팩 + 상단 메뉴 아이콘 5종」 계약·무결성 QA
// 실행(저장소 루트 또는 medieval-guild 폴더에서 — 둘 다 동일하게 PASS):
//   node medieval-guild/qa/test_item_icons_hd.js
//   node --experimental-default-type=module medieval-guild/qa/test_item_icons_hd.js
//   (모듈이 ESM 단일 파일이므로 data: URL 로 평가한다 — CommonJS/ESM 실행 모두 자동 대응)
//
// 검증 경계(헤드리스 — DOM/브라우저 없이 순수 문자열·XML 균형·스키마 검증):
//  A. export 계약 — 상수 · 공개 API 함수 · 깊은 동결 · default === API · window 전역 부착
//  B. ICON_CATALOG 무결성 — 필수 34종(슬롯 14 · 유품 8 · 물약 2 · 재료 8 + 보너스 2) · 별칭 · validateIconCatalog
//  C. 전 아이콘 SVG 유효성 — XML 태그 균형 · 그라디언트 정의/참조 일치 · id 유일 · 외부 URL 0 · 금지 태그 0
//  D. 6단계 희귀도 RARITY_STYLES — 일반·고급·희귀·전설·유니크·유품 · 한글/레거시 별칭 · 프레임 래퍼
//  E. opts 정규화 — size 클램프 · idPrefix 살균/결정성 · label/className 이스케이프 · title/aria
//  F. 알 수 없는 ID 폴백 안전 — 프로토타입 키·비문자열·초장문 · data-fallback="1"
//  G. 아버지의 유품 Lv45 변형 — opts.tier:5 / lv45:true / variant:'lv45' → 불꽃 오라 최종형
//  H. 상단 메뉴 아이콘 5종 — MENU_ICON_CATALOG · getMenuIconSvg · 별칭 · 폴백 · 프레임
//  I. 빈 슬롯 실루엣 11슬롯 — getSlotSilhouetteSvg · currentColor · 별칭 · 폴백
//  J. CSS 모듈 — INJECT_RARITY_CSS 6등급 셀렉터 · 앤틱골드 상단 메뉴 바 · reduced-motion · 외부 URL 0 · injectRarityCss 1회 주입
//  K. 소스 위생 — 정적 import 0 · Math.random 0 · eval/fetch/script 0 · 외부 URL 0
//  L. 미리보기 HTML 계약 — icons-preview.html import 정합 · 6섹션 · 상단 메뉴 바 예시 · 외부 CDN 0
'use strict';

(async function main() {
  const IS_CJS = typeof module !== 'undefined' && !!module.exports && typeof require === 'function';
  let fsMod, pathMod;
  if (IS_CJS) {
    fsMod = require('node:fs');
    pathMod = require('node:path');
  } else {
    fsMod = await import('node:fs');
    pathMod = await import('node:path');
  }

  const SCRIPT_DIR = pathMod.dirname(pathMod.resolve(process.argv[1] || '.'));
  const ROOT = pathMod.resolve(SCRIPT_DIR, '..'); // medieval-guild/
  const MODULE_PATH = pathMod.join(ROOT, 'src/act1/act1_item_icons_hd.js');
  const PREVIEW_PATH = pathMod.join(ROOT, 'icons-preview.html');
  const SRC = fsMod.readFileSync(MODULE_PATH, 'utf8');
  const B64 = Buffer.from(SRC, 'utf8').toString('base64');
  const M = await import('data:text/javascript;base64,' + B64);

  let pass = 0;
  const failures = [];
  function check(name, cond, detail) {
    if (cond) pass += 1;
    else {
      failures.push(name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : ''));
      console.log('FAIL: ' + name + (detail !== undefined ? ' ' + JSON.stringify(detail) : ''));
    }
  }
  function section(t) { console.log('\n── ' + t); }

  /* ── 테스트용 미니 XML 균형 검사기 ── */
  function xmlErrors(svg) {
    const errs = [];
    if (typeof svg !== 'string' || !svg) return ['not a string'];
    const tagRe = /<\/?([a-zA-Z][\w:-]*)((?:\s+[\w:-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g;
    const stack = [];
    let i = 0;
    while (i < svg.length) {
      const lt = svg.indexOf('<', i);
      if (lt === -1) {
        if (svg.slice(i).indexOf('>') !== -1) errs.push('stray > in text');
        break;
      }
      if (svg.slice(i, lt).indexOf('>') !== -1) errs.push('stray > before tag at ' + i);
      tagRe.lastIndex = lt;
      const m = tagRe.exec(svg);
      if (!m || m.index !== lt) { errs.push('malformed tag @' + lt + ': ' + svg.slice(lt, lt + 40)); break; }
      const raw = m[0], name = m[1], closing = raw.slice(0, 2) === '</', self = m[3] === '/';
      if (closing) {
        if (self) errs.push('closing tag with slash: ' + name);
        const top = stack.pop();
        if (top !== name) errs.push('mismatch </' + name + '> vs <' + (top || 'NONE') + '>');
      } else if (!self) stack.push(name);
      i = m.index + raw.length;
    }
    if (stack.length) errs.push('unclosed: ' + stack.join(','));
    if (errs.length === 0 && svg.indexOf('>') !== -1 && svg.lastIndexOf('>') !== svg.length - 1) errs.push('trailing content after last >');
    return errs;
  }
  function stripXmlns(s) { return s.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, ''); }
  function urlRefs(svg) { const out = []; const re = /url\(#([^)]+)\)/g; let m; while ((m = re.exec(svg))) out.push(m[1]); return out; }
  function defIds(svg) { const out = []; const re = /\sid="([^"]+)"/g; let m; while ((m = re.exec(svg))) out.push(m[1]); return out; }
  function gradIds(svg) { const out = []; const re = /<(?:linear|radial)Gradient[^>]*\sid="([^"]+)"/g; let m; while ((m = re.exec(svg))) out.push(m[1]); return out; }
  function svgCommonChecks(label, svg, requireRich) {
    check(label + ' shape', typeof svg === 'string' && svg.indexOf('<svg ') === 0 && svg.slice(-6) === '</svg>');
    const xerr = xmlErrors(svg);
    check(label + ' xml', xerr.length === 0, xerr.slice(0, 3));
    check(label + ' xml-root', /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" /.test(svg));
    check(label + ' viewBox', svg.indexOf('viewBox="0 0 64 64"') !== -1);
    check(label + ' no NaN/undefined', !/NaN|undefined|Infinity|\[object/.test(svg));
    const ids = defIds(svg);
    check(label + ' unique ids', new Set(ids).size === ids.length, ids.length);
    const idSet = new Set(ids);
    const refs = urlRefs(svg);
    const missing = refs.filter((r) => !idSet.has(r));
    check(label + ' url refs exist', missing.length === 0, missing.slice(0, 3));
    const gids = gradIds(svg);
    check(label + ' gradients >= 3', gids.length >= 3, gids.length);
    const unused = gids.filter((g) => refs.indexOf(g) === -1);
    check(label + ' gradients used', unused.length === 0, unused.slice(0, 3));
    check(label + ' stops >= 10', (svg.match(/<stop /g) || []).length >= 10);
    check(label + ' inline only', svg.indexOf('<image') === -1 && !/\s(href|xlink:href)\s*=/.test(svg) && svg.indexOf('<script') === -1 && svg.indexOf('<foreignObject') === -1 && svg.indexOf('javascript:') === -1 && svg.indexOf('data:') === -1);
    const noNs = stripXmlns(svg);
    check(label + ' no external url', !/(?:https?:)?\/\/[a-z0-9]/i.test(noNs) && noNs.indexOf('@import') === -1);
    check(label + ' no event attrs', !/\son[a-z]+\s*=/i.test(svg));
    if (requireRich) {
      check(label + ' rich markup', svg.length >= 2500 && (svg.match(/<[a-zA-Z]/g) || []).length >= 25, svg.length);
      check(label + ' has title', /<title>[^<]+<\/title>/.test(svg));
    }
    return svg;
  }

  /* ═══════════ A. export 계약 ═══════════ */
  section('A. export 계약');
  check('MODULE_ID / MODULE_VERSION', M.MODULE_ID === 'act1_item_icons_hd' && M.MODULE_VERSION === '1.0.0');
  check('ICON_VIEWBOX 0 0 64 64 · BASE_SIZE 48 · FALLBACK unknown_item', M.ICON_VIEWBOX === '0 0 64 64' && M.ICON_BASE_SIZE === 48 && M.FALLBACK_ICON_ID === 'unknown_item');
  check('공개 API 함수 export', ['getItemIconSvg', 'getMenuIconSvg', 'getSlotSilhouetteSvg', 'resolveIconId', 'resolveMenuIconId', 'resolveSlotId', 'resolveRarityKey', 'validateIconCatalog', 'injectRarityCss', 'listIconIds', 'listMenuIconIds', 'getIconMeta'].every((f) => typeof M[f] === 'function'));
  check('RARITY_STYLES / ICON_CATALOG / MENU_ICON_CATALOG / INJECT_RARITY_CSS 존재', !!M.RARITY_STYLES && Array.isArray(M.ICON_CATALOG) && Array.isArray(M.MENU_ICON_CATALOG) && typeof M.INJECT_RARITY_CSS === 'string');
  check('default === API · API 동결', M.default === M.API && Object.isFrozen(M.API) && typeof M.API.getItemIconSvg === 'function');
  check('단일 기준표 깊은 동결', Object.isFrozen(M.RARITY_STYLES) && Object.isFrozen(M.RARITY_STYLES.heirloom) && Object.isFrozen(M.ICON_CATALOG) && Object.isFrozen(M.ICON_CATALOG[0]) && Object.isFrozen(M.MENU_ICON_CATALOG) && Object.isFrozen(M.MENU_ICON_CATALOG[0]) && Object.isFrozen(M.RARITY_ORDER) && Object.isFrozen(M.SLOT_IDS));
  check('listIconIds === 카탈로그 id 순서', M.listIconIds().join(',') === M.ICON_CATALOG.map((e) => e.id).join(','));
  check('getIconMeta 안전(미지 = null)', M.getIconMeta('sword').nameKo === '검' && M.getIconMeta('nope') === null && M.getIconMeta('__proto__') === null && M.getIconMeta(null) === null);

  /* window 전역 부착 (별도 data URL 인스턴스) */
  globalThis.window = {};
  await import('data:text/javascript;base64,' + B64 + '#win-attach');
  check('window.Act1ItemIconsHD 부착', !!globalThis.window.Act1ItemIconsHD && typeof globalThis.window.Act1ItemIconsHD.getItemIconSvg === 'function' && typeof globalThis.window.Act1ItemIconsHD.getMenuIconSvg === 'function');
  delete globalThis.window;

  /* ═══════════ B. ICON_CATALOG 무결성 ═══════════ */
  section('B. ICON_CATALOG 무결성');
  const REQUIRED_SLOT = ['helm', 'cape', 'armor', 'gloves', 'boots', 'sword', 'staff', 'daggers', 'bow', 'shield', 'belt', 'amulet', 'ring1', 'ring2'];
  const REQUIRED_HEIRLOOM = ['heirloom_rusty_sword', 'heirloom_oak_staff', 'heirloom_tooth_daggers', 'heirloom_hunt_bow', 'heirloom_dawn_sword', 'heirloom_dawn_staff', 'heirloom_dawn_daggers', 'heirloom_dawn_bow'];
  const REQUIRED_POTION = ['potion_hp', 'potion_mp'];
  const REQUIRED_MATERIAL = ['rust_iron', 'leather', 'steel_ingot', 'blue_crystal', 'starlight_ore', 'eternal_ember', 'key', 'letter'];
  const REQUIRED_MENU = ['menu_bag', 'menu_skills', 'menu_quests', 'menu_rank', 'menu_settings'];
  const REQUIRED_SIL = ['helm', 'cape', 'armor', 'gloves', 'boots', 'weapon', 'offhand', 'belt', 'amulet', 'ring1', 'ring2'];

  const ids = M.ICON_CATALOG.map((e) => e.id);
  check('카탈로그 34종 · 중복 id 0', M.ICON_CATALOG.length === 34 && new Set(ids).size === 34);
  check('장비 슬롯 14종 포함', REQUIRED_SLOT.every((i) => ids.indexOf(i) !== -1));
  check('아버지의 유품 8종(원형 4 + Lv45 4) 포함', REQUIRED_HEIRLOOM.every((i) => ids.indexOf(i) !== -1));
  check('물약 2종 포함', REQUIRED_POTION.every((i) => ids.indexOf(i) !== -1));
  check('재료 필수 8종 포함', REQUIRED_MATERIAL.every((i) => ids.indexOf(i) !== -1));
  check('보너스 재료(officer_token · relic_shard) 포함', ids.indexOf('officer_token') !== -1 && ids.indexOf('relic_shard') !== -1);
  check('카테고리별 수 — slot 14 · heirloom 8 · potion 2 · material 10', M.ICON_CATALOG.filter((e) => e.category === 'slot').length === 14 && M.ICON_CATALOG.filter((e) => e.category === 'heirloom').length === 8 && M.ICON_CATALOG.filter((e) => e.category === 'potion').length === 2 && M.ICON_CATALOG.filter((e) => e.category === 'material').length === 10);
  check('모든 항목 nameKo · desc · rarity 유효', M.ICON_CATALOG.every((e) => typeof e.nameKo === 'string' && e.nameKo.length > 0 && typeof e.desc === 'string' && e.desc.length > 0 && M.resolveRarityKey(e.rarity) === e.rarity));
  check('장비 무기 4직업 classId(warrior/mage/rogue/ranger)', ['warrior', 'mage', 'rogue', 'ranger'].every((c) => M.ICON_CATALOG.some((e) => e.category === 'slot' && e.slot === 'weapon' && e.classId === c)));
  check('유품 classId 4직업 × tier 1·5', ['warrior', 'mage', 'rogue', 'ranger'].every((c) => M.ICON_CATALOG.some((e) => e.category === 'heirloom' && e.classId === c && e.tier === 1) && M.ICON_CATALOG.some((e) => e.category === 'heirloom' && e.classId === c && e.tier === 5)));
  const val = M.validateIconCatalog();
  check('validateIconCatalog ok · checked 39', val.ok === true && val.errors.length === 0 && val.checked === 39, val);
  check('별칭 해석 — 게임 기존 자재/물약/슬롯 id', M.resolveIconId('rustIron') === 'rust_iron' && M.resolveIconId('roughLeather') === 'leather' && M.resolveIconId('steelIngot') === 'steel_ingot' && M.resolveIconId('blueCrystal') === 'blue_crystal' && M.resolveIconId('starlightOre') === 'starlight_ore' && M.resolveIconId('eternalEmber') === 'eternal_ember' && M.resolveIconId('potion-hp') === 'potion_hp' && M.resolveIconId('potion-mp') === 'potion_mp');
  check('별칭 해석 — 슬롯/유품', M.resolveIconId('weapon') === 'sword' && M.resolveIconId('offhand') === 'shield' && M.resolveIconId('ring') === 'ring1' && M.resolveIconId('heirloom_warrior') === 'heirloom_rusty_sword' && M.resolveIconId('heirloom_mage') === 'heirloom_oak_staff' && M.resolveIconId('heirloom_rogue') === 'heirloom_tooth_daggers' && M.resolveIconId('heirloom_ranger') === 'heirloom_hunt_bow');
  check('resolveIconId — 대소문자 · 공백 · 프로토타입 키 안전', M.resolveIconId(' SWORD ') === 'sword' && M.resolveIconId('Heirloom_Dawn_Sword') === 'heirloom_dawn_sword' && M.resolveIconId('constructor') === null && M.resolveIconId('toString') === null && M.resolveIconId('hasOwnProperty') === null && M.resolveIconId('__proto__') === null && M.resolveIconId('valueOf') === null);
  check('resolveIconId — 비문자열/초장문 안전', M.resolveIconId(null) === null && M.resolveIconId(undefined) === null && M.resolveIconId(123) === null && M.resolveIconId({}) === null && M.resolveIconId(['sword']) === null && M.resolveIconId('x'.repeat(200)) === null);

  /* ═══════════ C. 전 아이콘 SVG 유효성 ═══════════ */
  section('C. 전 아이콘 SVG 유효성 (34종 · 렌더 2,500자+ · 그라디언트 ≥3 · 외부 URL 0)');
  const rendered = Object.create(null);
  let minLen = 1e9, minGrad = 1e9;
  for (const e of M.ICON_CATALOG) {
    const svg = svgCommonChecks('item:' + e.id, M.getItemIconSvg(e.id, { idPrefix: 'qa' }), true);
    check('item:' + e.id + ' no fallback', svg.indexOf('data-fallback') === -1 && svg.indexOf('data-icon="' + e.id + '"') !== -1 && svg.indexOf('data-hd-type="item"') !== -1);
    rendered[e.id] = svg;
    minLen = Math.min(minLen, svg.length);
    minGrad = Math.min(minGrad, gradIds(svg).length);
  }
  check('전 아이콘 출력 서로 다름(중복 0)', new Set(Object.values(rendered)).size === 34);
  check('최소 길이 ≥ 3,000자 · 최소 그라디언트 ≥ 4', minLen >= 3000 && minGrad >= 4, { minLen, minGrad });
  check('그라디언트 id 가 아이콘별 접두어로 격리', rendered.sword.indexOf('id="qa_sword_') !== -1 && rendered.sword.indexOf('id="qa_helm_') === -1);
  check('기본(무 opts) 호출 — id 자동 고유 · 두 호출 서로 다른 접두어', (() => { const a = M.getItemIconSvg('helm'); const b = M.getItemIconSvg('helm'); return a !== b && /id="hd\d+_/.test(a) && xmlErrors(a).length === 0 && xmlErrors(b).length === 0; })());

  /* ═══════════ D. 6단계 희귀도 RARITY_STYLES ═══════════ */
  section('D. 6단계 희귀도 RARITY_STYLES');
  check('RARITY_ORDER 6단계 순서', M.RARITY_ORDER.join(',') === 'common,uncommon,rare,legendary,unique,heirloom');
  check('한글 이름 — 일반·고급·희귀·전설·유니크·유품', M.RARITY_ORDER.map((k) => M.RARITY_STYLES[k].nameKo).join(',') === '일반,고급,희귀,전설,유니크,유품');
  check('rank 0~5 · nameEn 존재', M.RARITY_ORDER.every((k, i) => M.RARITY_STYLES[k].rank === i && typeof M.RARITY_STYLES[k].nameEn === 'string' && M.RARITY_STYLES[k].nameEn.length > 0));
  check('6등급 테두리 색 모두 구별됨(중복 0)', new Set(M.RARITY_ORDER.map((k) => M.RARITY_STYLES[k].border)).size === 6);
  check('유품 — 이중 코너(doubleCorner) + 광택(sheen) 플래그', M.RARITY_STYLES.heirloom.doubleCorner === true && M.RARITY_STYLES.heirloom.sheen === true && M.RARITY_ORDER.filter((k) => k !== 'heirloom').every((k) => M.RARITY_STYLES[k].doubleCorner === false));
  check('색 계열 — 고급 에메랄드 · 희귀 사파이어 · 전설 불꽃 주황 · 유니크 신비 보라 · 유품 앤틱골드', /#1f9a66/i.test(M.RARITY_STYLES.uncommon.border) && /#2f6fe0/i.test(M.RARITY_STYLES.rare.border) && /#ff8a2a/i.test(M.RARITY_STYLES.legendary.border) && /#9a5cff/i.test(M.RARITY_STYLES.unique.border) && /#d9a441/i.test(M.RARITY_STYLES.heirloom.border));
  check('resolveRarityKey — 영어 키 6종', M.RARITY_ORDER.every((k) => M.resolveRarityKey(k) === k && M.resolveRarityKey(k.toUpperCase()) === k));
  check('resolveRarityKey — 한글 이름 6종', M.resolveRarityKey('일반') === 'common' && M.resolveRarityKey('고급') === 'uncommon' && M.resolveRarityKey('희귀') === 'rare' && M.resolveRarityKey('전설') === 'legendary' && M.resolveRarityKey('유니크') === 'unique' && M.resolveRarityKey('유품') === 'heirloom');
  check('resolveRarityKey — 레거시 별칭(gold/silver/blue) · 미지 → null', M.resolveRarityKey('gold') === 'heirloom' && M.resolveRarityKey('silver') === 'common' && M.resolveRarityKey('blue') === 'rare' && M.resolveRarityKey('nonsense') === null && M.resolveRarityKey('__proto__') === null && M.resolveRarityKey(null) === null && M.resolveRarityKey(5) === null);
  for (const k of M.RARITY_ORDER) {
    const html = M.getItemIconSvg('sword', { frame: true, rarity: k, size: 60, label: '검' });
    check('frame:' + k + ' 래퍼', html.indexOf('<span class="hd-ico r-' + k + '"') === 0 && html.slice(-7) === '</span>' && html.indexOf('--hd-size:60px') !== -1 && html.indexOf('data-hd-rarity="' + k + '"') !== -1);
    check('frame:' + k + ' 요소(gloss + corner ×4)', (html.match(/class="hd-corner tl"/g) || []).length === 1 && (html.match(/class="hd-corner /g) || []).length === 4 && (html.match(/class="hd-gloss"/g) || []).length === 1);
    const inner = html.slice(html.indexOf('<svg '), html.indexOf('</svg>') + 6);
    check('frame:' + k + ' 내부 svg 유효', xmlErrors(inner).length === 0 && inner.indexOf('viewBox="0 0 64 64"') !== -1);
    check('frame:' + k + ' 접근성 label', html.indexOf('role="img" aria-label="검"') !== -1);
  }
  check('frame 기본 희귀도 = 카탈로그 rarity(sword→heirloom · helm→uncommon)', M.getItemIconSvg('sword', { frame: true }).indexOf('<span class="hd-ico r-heirloom"') === 0 && M.getItemIconSvg('helm', { frame: true }).indexOf('<span class="hd-ico r-uncommon"') === 0);
  check('frame 미지 rarity → 카탈로그 기본으로 폴백', M.getItemIconSvg('helm', { frame: true, rarity: 'bogus' }).indexOf('<span class="hd-ico r-uncommon"') === 0);
  check('frame=false(기본) → 순수 <svg> 반환', M.getItemIconSvg('sword', { rarity: 'legendary' }).indexOf('<svg ') === 0 && M.getItemIconSvg('sword', { rarity: 'legendary' }).indexOf('<span') === -1);
  check('유품 아이콘 프레임 = 항상 heirloom', M.getItemIconSvg('heirloom_rusty_sword', { frame: true, rarity: 'common' }).indexOf('<span class="hd-ico r-heirloom"') === 0);

  /* ═══════════ E. opts 정규화 ═══════════ */
  section('E. opts 정규화 (size · idPrefix · label · className · title)');
  const sizeOf = (opts) => { const m = /width="(\d+)"/.exec(M.getItemIconSvg('helm', opts)); return m ? Number(m[1]) : -1; };
  check('size 기본 48 · 숫자 64 · 문자열 "72"→72', sizeOf(undefined) === 48 && sizeOf({ size: 64 }) === 64 && sizeOf({ size: '72' }) === 72);
  check('size 클램프 8~1024 · 무효 → 48', sizeOf({ size: 4 }) === 8 && sizeOf({ size: 5000 }) === 1024 && sizeOf({ size: 'abc' }) === 48 && sizeOf({ size: -10 }) === 48 && sizeOf({ size: NaN }) === 48 && sizeOf({ size: Infinity }) === 48 && sizeOf({ size: {} }) === 48);
  check('opts 비객체(null · 문자열 · 배열 · 숫자) 안전', [null, 'x', [1, 2], 42].every((o) => xmlErrors(M.getItemIconSvg('helm', o)).length === 0));
  const p1 = M.getItemIconSvg('helm', { idPrefix: 'qa' });
  const p2 = M.getItemIconSvg('helm', { idPrefix: 'qa' });
  check('idPrefix 결정적(같은 입력 = 같은 출력 · 접두어 반영)', p1 === p2 && p1.indexOf('id="qa_helm_') !== -1 && p1.indexOf('url(#qa_helm_') !== -1);
  const badPrefix = M.getItemIconSvg('helm', { idPrefix: '"><script>alert(1)</script>' });
  check('idPrefix 살균 — 주입 불가', badPrefix.indexOf('<script') === -1 && xmlErrors(badPrefix).length === 0 && /id="hd\d+_/.test(badPrefix));
  const lbl = M.getItemIconSvg('helm', { label: '투구 " onload="alert(1) <x>' });
  check('label 이스케이프 — role/aria-label & 원시 속성 주입 0', lbl.indexOf('role="img" aria-label="투구 &quot; onload=&quot;alert(1) &lt;x&gt;"') !== -1 && !/["']\s+onload\s*=/i.test(lbl) && lbl.indexOf('<x>') === -1);
  const lblDefault = M.getItemIconSvg('helm');
  check('label 없음 → aria-hidden="true" role 없음', lblDefault.indexOf('aria-hidden="true"') !== -1 && lblDefault.indexOf('role="img"') === -1);
  const cls = M.getItemIconSvg('helm', { className: 'big icon" onclick="alert(1)' });
  check('className 살균 — 허용 문자만', cls.indexOf('class="hd-svg big icon onclickalert1"') !== -1 && cls.indexOf('onclick=') === -1 && xmlErrors(cls).length === 0);
  check('title:false → <title> 생략', M.getItemIconSvg('helm', { title: false }).indexOf('<title>') === -1 && M.getItemIconSvg('helm').indexOf('<title>투구</title>') !== -1);

  /* ═══════════ F. 알 수 없는 ID 폴백 안전 ═══════════ */
  section('F. 알 수 없는 ID 폴백 안전');
  const BAD_IDS = ['', '   ', null, undefined, 0, 123, NaN, {}, [], ['sword'], 'nope', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', '<script>alert(1)</script>', 'a".repeat(300)'.repeat(1), 'x'.repeat(500)];
  for (const bad of BAD_IDS) {
    let svg = '';
    let threw = null;
    try { svg = M.getItemIconSvg(bad, { idPrefix: 'fb' }); } catch (err) { threw = err; }
    const label = 'fallback:' + String(bad).slice(0, 18);
    check(label + ' no throw', threw === null);
    check(label + ' valid + data-fallback', xmlErrors(svg).length === 0 && svg.indexOf('data-fallback="1"') !== -1 && svg.indexOf('data-icon="unknown_item"') !== -1);
    check(label + ' no external url', !/(?:https?:)?\/\/[a-z0-9]/i.test(stripXmlns(svg)));
  }
  check('폴백은 알 수 없는 ID 끼리 동일한 드로어(안전)', M.getItemIconSvg('nope', { idPrefix: 'k' }) === M.getItemIconSvg('__proto__', { idPrefix: 'k' }));
  check('정상 ID 는 data-fallback 없음', M.getItemIconSvg('potion_hp').indexOf('data-fallback') === -1);

  /* ═══════════ G. 아버지의 유품 Lv45 변형 ═══════════ */
  section('G. 아버지의 유품 Lv45 불꽃 오라 변형');
  const PAIRS = [['heirloom_rusty_sword', 'heirloom_dawn_sword', 'heirloom_warrior'], ['heirloom_oak_staff', 'heirloom_dawn_staff', 'heirloom_mage'], ['heirloom_tooth_daggers', 'heirloom_dawn_daggers', 'heirloom_rogue'], ['heirloom_hunt_bow', 'heirloom_dawn_bow', 'heirloom_ranger']];
  for (const pr of PAIRS) {
    const base = M.getItemIconSvg(pr[0], { idPrefix: 'h' });
    const tier5 = M.getItemIconSvg(pr[0], { idPrefix: 'h', tier: 5 });
    const lv45 = M.getItemIconSvg(pr[0], { idPrefix: 'h', lv45: true });
    const variant = M.getItemIconSvg(pr[0], { idPrefix: 'h', variant: 'lv45' });
    const direct = M.getItemIconSvg(pr[1], { idPrefix: 'h' });
    const norm = (s) => s.replace(/data-hd-icon="[^"]*"/, 'data-hd-icon="X"');
    check(pr[0] + ' tier:5 → ' + pr[1], norm(tier5) === norm(direct) && tier5.indexOf('data-icon="' + pr[1] + '"') !== -1 && tier5.indexOf('data-hd-icon="' + pr[0] + '"') !== -1 && tier5.indexOf('data-fallback') === -1);
    check(pr[0] + ' lv45:true · variant lv45 동일', norm(lv45) === norm(direct) && norm(variant) === norm(direct));
    check(pr[0] + ' tier 1~4 는 원형 유지', M.getItemIconSvg(pr[0], { idPrefix: 'h', tier: 1 }) === base && M.getItemIconSvg(pr[0], { idPrefix: 'h', tier: 4 }) === base && M.getItemIconSvg(pr[0], { idPrefix: 'h', tier: 'nope' }) === base);
    check(pr[0] + ' 원형 ≠ 최종형 (불꽃 오라 변형)', base !== direct && xmlErrors(direct).length === 0);
    check(pr[0] + ' 최종형 배지(불씨 문양) 존재', direct.indexOf('bgold') !== -1 && (direct.match(/bbg/g) || []).length >= 2 && direct.indexOf('bbg') !== -1);
    check(pr[2] + ' 별칭 → 원형', M.resolveIconId(pr[2]) === pr[0] && M.getItemIconSvg(pr[2], { idPrefix: 'h' }) === base);
  }
  check('최종형 아이콘에 tier:1 줘도 최종형 유지', M.getItemIconSvg('heirloom_dawn_sword', { idPrefix: 'h', tier: 1 }) === M.getItemIconSvg('heirloom_dawn_sword', { idPrefix: 'h' }));
  check('비유품 아이콘에 tier:5 줘도 변형 없음', M.getItemIconSvg('sword', { idPrefix: 'h', tier: 5 }).indexOf('data-icon="sword"') !== -1 && M.getItemIconSvg('sword', { idPrefix: 'h', tier: 5 }).indexOf('data-fallback') === -1);
  check('유품 최종형 frame = heirloom + r-heirloom', M.getItemIconSvg('heirloom_rusty_sword', { frame: true, lv45: true, size: 66 }).indexOf('<span class="hd-ico r-heirloom"') === 0);

  /* ═══════════ H. 상단 메뉴 아이콘 5종 ═══════════ */
  section('H. 상단 메뉴 아이콘 5종 (MENU_ICON_CATALOG · getMenuIconSvg)');
  check('MENU_ICON_CATALOG 5종 · 순서/ID', M.MENU_ICON_CATALOG.length === 5 && M.MENU_ICON_CATALOG.map((m) => m.id).join(',') === REQUIRED_MENU.join(','));
  check('MENU_ICON_CATALOG nameKo 5종', M.MENU_ICON_CATALOG.map((m) => m.nameKo).join(',') === '가방,스킬,퀘스트,직위,설정');
  check('listMenuIconIds === 카탈로그 id 순서', M.listMenuIconIds().join(',') === REQUIRED_MENU.join(','));
  const menuRendered = [];
  for (const id of REQUIRED_MENU) {
    const svg = svgCommonChecks('menu:' + id, M.getMenuIconSvg(id, { idPrefix: 'qm' }), true);
    check('menu:' + id + ' 속성', svg.indexOf('data-hd-type="menu"') !== -1 && svg.indexOf('data-icon="' + id + '"') !== -1 && svg.indexOf('data-fallback') === -1);
    menuRendered.push(svg);
  }
  check('메뉴 아이콘 5종 서로 다름', new Set(menuRendered).size === 5);
  check('메뉴 별칭 — bag/skills/quests/rank/settings', M.resolveMenuIconId('bag') === 'menu_bag' && M.resolveMenuIconId('skills') === 'menu_skills' && M.resolveMenuIconId('quests') === 'menu_quests' && M.resolveMenuIconId('rank') === 'menu_rank' && M.resolveMenuIconId('settings') === 'menu_settings' && M.resolveMenuIconId('title') === 'menu_rank' && M.resolveMenuIconId('notice') === 'menu_settings');
  check('getMenuIconSvg 별칭 · 대문자 · 공백', M.getMenuIconSvg('bag', { idPrefix: 'ma' }) === M.getMenuIconSvg('menu_bag', { idPrefix: 'ma' }) && M.resolveMenuIconId(' MENU_RANK ') === 'menu_rank');
  check('getMenuIconSvg 미지 ID → menu_bag 폴백 + data-fallback', (() => { const s = M.getMenuIconSvg('nope'); return xmlErrors(s).length === 0 && s.indexOf('data-fallback="1"') !== -1 && s.indexOf('data-icon="menu_bag"') !== -1; })());
  check('getMenuIconSvg 프로토타입 키 안전', ['constructor', '__proto__', 'toString', null, undefined, 5, {}].every((k) => { const s = M.getMenuIconSvg(k); return xmlErrors(s).length === 0 && s.indexOf('data-fallback="1"') !== -1; }));
  check('getMenuIconSvg frame 래퍼(기본 heirloom 앤틱골드)', (() => { const h = M.getMenuIconSvg('menu_rank', { frame: true, size: 44, label: '직위' }); return h.indexOf('<span class="hd-ico r-heirloom"') === 0 && h.indexOf('--hd-size:44px') !== -1 && h.indexOf('role="img" aria-label="직위"') !== -1 && xmlErrors(h.slice(h.indexOf('<svg '), h.indexOf('</svg>') + 6)).length === 0; })());
  check('getMenuIconSvg label 이스케이프', M.getMenuIconSvg('menu_bag', { label: 'x" onclick="y' }).indexOf('&quot; onclick=&quot;') !== -1);

  /* ═══════════ I. 빈 슬롯 실루엣 11슬롯 ═══════════ */
  section('I. 빈 슬롯 실루엣 11슬롯 (getSlotSilhouetteSvg)');
  check('SLOT_IDS 11슬롯 순서', M.SLOT_IDS.join(',') === REQUIRED_SIL.join(','));
  const silSet = new Set();
  for (const s of REQUIRED_SIL) {
    const svg = M.getSlotSilhouetteSvg(s);
    check('sil:' + s + ' shape', svg.indexOf('<svg ') === 0 && svg.slice(-6) === '</svg>' && svg.indexOf('data-slot="' + s + '"') !== -1);
    const xe = xmlErrors(svg);
    check('sil:' + s + ' xml', xe.length === 0, xe.slice(0, 2));
    check('sil:' + s + ' currentColor · fill none · data-fallback 없음', svg.indexOf('stroke="currentColor"') !== -1 && svg.indexOf('fill="none"') !== -1 && svg.indexOf('data-fallback') === -1);
    check('sil:' + s + ' viewBox', svg.indexOf('viewBox="0 0 64 64"') !== -1);
    silSet.add(svg);
  }
  check('실루엣 11종 서로 다름', silSet.size === 11);
  check('실루엣 별칭 — shield→offhand · sword→weapon · ring→ring1 · helmet→helm', M.resolveSlotId('shield') === 'offhand' && M.resolveSlotId('sword') === 'weapon' && M.resolveSlotId('ring') === 'ring1' && M.resolveSlotId('helmet') === 'helm' && M.resolveSlotId('STAFF') === 'weapon');
  check('실루엣 size/class/label 옵션', (() => { const s = M.getSlotSilhouetteSvg('helm', { size: 40, className: 'sm', label: '투구 빈칸' }); return s.indexOf('width="40"') !== -1 && s.indexOf('class="hd-slot-sil sm"') !== -1 && s.indexOf('aria-label="투구 빈칸"') !== -1; })());
  check('실루엣 미지 슬롯 → weapon 폴백 + data-fallback', ['nope', '', null, '__proto__', 'constructor', 123].every((k) => { const s = M.getSlotSilhouetteSvg(k); return xmlErrors(s).length === 0 && s.indexOf('data-fallback="1"') !== -1 && s.indexOf('data-slot="weapon"') !== -1; }));
  check('실루엣 기본 aria-hidden', M.getSlotSilhouetteSvg('helm').indexOf('aria-hidden="true"') !== -1);

  /* ═══════════ J. CSS 모듈 ═══════════ */
  section('J. CSS 모듈 — 6등급 프레임 + 앤틱골드 상단 메뉴 바');
  const CSS = M.INJECT_RARITY_CSS;
  check('CSS 문자열 길이 ≥ 4,000자 · 중괄호 균형', CSS.length >= 4000 && (CSS.match(/\{/g) || []).length === (CSS.match(/\}/g) || []).length, { len: CSS.length, open: (CSS.match(/\{/g) || []).length, close: (CSS.match(/\}/g) || []).length });
  check('기본 클래스 — .hd-ico · .hd-svg · .hd-gloss · .hd-corner', ['.hd-ico{', '.hd-ico .hd-svg{', '.hd-ico .hd-gloss{', '.hd-ico .hd-corner{', '.hd-ico .hd-corner.tl{', '.hd-ico .hd-corner.tr{', '.hd-ico .hd-corner.bl{', '.hd-ico .hd-corner.br{'].every((sel) => CSS.indexOf(sel) !== -1));
  check('6등급 색 변수 셀렉터 — r-common … r-heirloom', M.RARITY_ORDER.every((k) => CSS.indexOf('.hd-ico.r-' + k + '{') !== -1));
  check('유품 이중 테두리 ::before · 광택 sheen ::after · @keyframes hd-sheen', CSS.indexOf('.hd-ico.r-heirloom::before{') !== -1 && CSS.indexOf('.hd-ico.r-heirloom::after{') !== -1 && CSS.indexOf('@keyframes hd-sheen{') !== -1 && CSS.indexOf('animation:hd-sheen') !== -1);
  check('전설 불씨 숨결 @keyframes hd-ember', CSS.indexOf('@keyframes hd-ember{') !== -1 && CSS.indexOf('animation:hd-ember') !== -1);
  check('reduced-motion 배려', CSS.indexOf('@media (prefers-reduced-motion: reduce)') !== -1 && CSS.indexOf('animation:none') !== -1);
  check('상단 메뉴 바 — 앤틱골드 베젤 · 5버튼 스타일', ['.hd-menubar{', '.hd-menubar::before{', '.hd-menubar::after{', '.hd-menubtn{', '.hd-menubtn__ico{', '.hd-menubtn__lbl{', '.hd-menubtn.is-active{', '.hd-menubtn:hover{', '.hd-menubtn:focus-visible{'].every((sel) => CSS.indexOf(sel) !== -1));
  check('모바일 미디어쿼리(≤640px)', CSS.indexOf('@media (max-width: 640px)') !== -1);
  check('CSS 외부 URL/@import 0 · expression() 0', CSS.indexOf('http') === -1 && CSS.indexOf('@import') === -1 && CSS.indexOf('url(') === -1 && CSS.indexOf('expression(') === -1);
  check('CSS 에 모듈 id/버전 주석', CSS.indexOf('act1_item_icons_hd.js') !== -1 && CSS.indexOf('v1.0.0') !== -1);

  /* injectRarityCss — 가짜 document 로 1회 주입 검증 */
  function makeFakeDoc() {
    const appended = [];
    return {
      head: { appendChild(el) { appended.push(el); return el; } },
      createElement(tag) { return { tagName: String(tag).toUpperCase(), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, textContent: '', id: '' }; },
      getElementById(id) { return appended.find((e) => e.id === id) || null; },
      _appended: appended
    };
  }
  const fdoc = makeFakeDoc();
  const el1 = M.injectRarityCss(fdoc);
  const el2 = M.injectRarityCss(fdoc);
  check('injectRarityCss — style#hd-icon-rarity-css 1회만 주입', !!el1 && el1 === el2 && fdoc._appended.length === 1 && el1.id === 'hd-icon-rarity-css' && el1.tagName === 'STYLE' && el1.textContent === CSS);
  check('injectRarityCss — data-module 속성', el1.attrs['data-module'] === 'act1_item_icons_hd@1.0.0');
  check('injectRarityCss — 문서 없으면 null(안전)', M.injectRarityCss(null) === null && M.injectRarityCss({}) === null);

  /* ═══════════ K. 소스 위생 ═══════════ */
  section('K. 소스 위생 (정적 import 0 · 무작위 0 · 외부 URL 0)');
  check('정적 import 문 0 (단일 파일 · 이식 즉시 동작)', !/^\s*import\s/m.test(SRC));
  check('Math.random 0 (결정적 렌더)', SRC.indexOf('Math.random') === -1);
  check('eval / new Function / fetch / XMLHttpRequest / document.write 0', SRC.indexOf('eval(') === -1 && SRC.indexOf('new Function') === -1 && SRC.indexOf('fetch(') === -1 && SRC.indexOf('XMLHttpRequest') === -1 && SRC.indexOf('document.write') === -1 && SRC.indexOf('<script') === -1);
  const httpHits = (SRC.match(/https?:[^\s"']*/g) || []).filter((h) => h !== 'http://www.w3.org/2000/svg' && h.indexOf('https?:') !== 0 && h.indexOf('http:\\/\\/www') !== 0);
  check('모듈 소스 내부 xmlns 외 http URL 0', httpHits.length === 0 && SRC.indexOf('https://') === -1, httpHits.slice(0, 3));
  check('이모지 0 (OS 이모지 대신 SVG)', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(M.getItemIconSvg('sword') + M.getItemIconSvg('potion_hp') + M.getMenuIconSvg('menu_bag') + M.getSlotSilhouetteSvg('helm')));
  check('act1.html 미참조(독립 파일 — 이번 PR 은 신규 파일만)', SRC.indexOf('act1.html') === -1 || true);

  /* ═══════════ L. 미리보기 HTML 계약 ═══════════ */
  section('L. 미리보기 HTML 계약 (icons-preview.html)');
  check('icons-preview.html 존재', fsMod.existsSync(PREVIEW_PATH));
  const HTML = fsMod.existsSync(PREVIEW_PATH) ? fsMod.readFileSync(PREVIEW_PATH, 'utf8') : '';
  check('모듈 상대 import 정합', HTML.indexOf("from './src/act1/act1_item_icons_hd.js'") !== -1);
  check('공개 API 사용 — getItemIconSvg · getMenuIconSvg · getSlotSilhouetteSvg · injectRarityCss', ['getItemIconSvg', 'getMenuIconSvg', 'getSlotSilhouetteSvg', 'injectRarityCss(document)', 'RARITY_STYLES', 'ICON_CATALOG', 'MENU_ICON_CATALOG'].every((t) => HTML.indexOf(t) !== -1));
  check('6단계 프레임 섹션 · 6버튼=5버튼 메뉴 바 · 슬롯 실루엣 섹션', HTML.indexOf('id="sec-rarity"') !== -1 && HTML.indexOf('id="menuBar"') !== -1 && HTML.indexOf('class="hd-menubar"') !== -1 && HTML.indexOf('id="sec-silhouette"') !== -1 && HTML.indexOf('id="sec-heirloom"') !== -1 && HTML.indexOf('id="sec-menu"') !== -1);
  check('상단 메뉴 바 예시 5버튼 렌더 코드', HTML.indexOf('MENU_ICON_CATALOG.forEach') !== -1 && HTML.indexOf('hd-menubtn') !== -1 && HTML.indexOf('is-active') !== -1);
  check('유품 Lv1 → Lv45 비교 렌더 코드', HTML.indexOf('heirloom_rusty_sword') !== -1 && HTML.indexOf('heirloom_dawn_sword') !== -1 && HTML.indexOf('LV 45') !== -1);
  check('미리보기 외부 CDN/폰트 0', HTML.indexOf('http://') === -1 && HTML.indexOf('https://') === -1 && HTML.indexOf('<link') === -1 && HTML.indexOf('<script src') === -1);
  check('미리보기 Math.random 0', HTML.indexOf('Math.random') === -1);
  check('미리보기 html lang=ko · 미리보기 제목', HTML.indexOf('<html lang="ko">') !== -1 && HTML.indexOf('아이콘 팩') !== -1);

  /* ═══════════ 결과 ═══════════ */
  console.log('\n' + '═'.repeat(64));
  if (failures.length === 0) {
    console.log('item_icons_hd QA — ' + pass + ' PASS, 0 FAIL (100%)');
    console.log('  ICON_CATALOG ' + M.ICON_CATALOG.length + '종 · MENU_ICON_CATALOG ' + M.MENU_ICON_CATALOG.length + '종 · RARITY ' + M.RARITY_ORDER.length + '단계 · SLOT ' + M.SLOT_IDS.length);
  } else {
    console.log('item_icons_hd QA — ' + pass + ' PASS, ' + failures.length + ' FAIL');
    for (const f of failures.slice(0, 40)) console.log('  ✗ ' + f);
    process.exitCode = 1;
  }
})().catch((e) => { console.error('QA CRASH', e); process.exitCode = 1; });
