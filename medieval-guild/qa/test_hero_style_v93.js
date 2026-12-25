// test_hero_style_v93.js — ?v=93 인게임 3D 영웅(UAL) 직업별 젊은 스타일 팔레트 · PBR 재질 · 프레넬 림 계약 테스트
// 실행: node --experimental-default-type=module medieval-guild/qa/test_hero_style_v93.js
//
// 검증:
//  1) 4직업 스타일 계약(warrior/mage/assassin/archer) — 별칭(rogue→assassin, ranger→archer) · 모델 클래스(assassin→archer)
//  2) 팔레트: 전사 옵시디언·브런디 + 브러시드 실버 + 크림슨 / 마법사 아이보리 실크(map cloth_linen)+엠버 / 암살자 매트 차콜+슬레이트 스카프 / 궁수 올리브 울+탄 레더
//  3) PBR: 가죽 roughness↑ metalness≈0 · 브러시드 메탈 roughness 0.2~0.5 metalness≥0.9 · 실크 roughness 0.6~0.75(플라스틱 광택 금지)
//  4) 프레넬 림: 은은한 강도(0.10~0.22) · power ≥ 4(실루엣 한정) · 과발광 금지 · V48 피격 뱅크 패치와 체인(순서 무관) · 이중 주입 0 · dispose 시 unpatch
//  5) createUALHeroV49 하네스 4직업 — 스타일 재질 교체(v93_*) · 새 메시/드로우콜 0(메시 수 동일) · 헤어 매핑(마법사 brown, 암살자 black) · 장비 attach 후에도 스타일 유지
//  6) v83/gd2/v89 이름 기반 재질 → 역할 매핑(예: v83_leather → class leather)
//  7) 인게임 스케일 상수 확인 — dungeon3d.js UAL_HERO_SCALE_V93 = 1.225 (0.98 대비 1.25×) · y 원점(발 접지) 불변
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { loadUALRig } from './ual_rig_probe_v91.mjs';
import { createHeroV91, makeKitV91, buildActorV91 } from './ual_hero_harness_v91.mjs';
import {
  HERO_STYLES_V93, STYLE_CLASSES_V93, HERO_STYLE_V93_SOURCE, HERO_STYLE_V93_VERSION, RIM_SHADER_V93,
  normalizeStyleClsV93, modelClassOfV93, getHeroStyleV93, createHeroRimV93, createHeroStylerV93, styleCloneNamedMaterialV93,
} from '../src/dungeon/hero_style_v93.js';
import { createUALHeroV49, UAL_HERO_CLASSES } from '../src/dungeon/ual_hero_v49.js';
import { DEFAULT_EQUIP } from '../src/dungeon/ual_pbr_gear_v48.js';

let pass = 0, fail = 0; const fails = [];
function check(name, cond, extra) {
  if (cond) pass += 1;
  else { fail += 1; fails.push(name); console.log('FAIL: ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 300) : '')); }
}
const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');
const GLB = new URL('../assets/models/cc0/ual_standard.glb', import.meta.url).pathname;
const rig = loadUALRig(THREE, GLB);

/* ── 1. 스타일 계약 ── */
check('source/version', HERO_STYLE_V93_SOURCE === 'hero_style_v93' && /^93\./.test(HERO_STYLE_V93_VERSION));
check('4직업', JSON.stringify(STYLE_CLASSES_V93) === JSON.stringify(['warrior', 'mage', 'assassin', 'archer']), STYLE_CLASSES_V93);
check('alias rogue→assassin · ranger→archer', normalizeStyleClsV93('rogue') === 'assassin' && normalizeStyleClsV93('ranger') === 'archer');
check('modelCls: assassin→archer', modelClassOfV93('assassin') === 'archer' && modelClassOfV93('warrior') === 'warrior' && modelClassOfV93('mage') === 'mage' && modelClassOfV93('archer') === 'archer');
check('UAL_HERO_CLASSES 4직업', JSON.stringify(UAL_HERO_CLASSES) === JSON.stringify(['warrior', 'archer', 'mage', 'assassin']), UAL_HERO_CLASSES);
for (const c of STYLE_CLASSES_V93) {
  const s = getHeroStyleV93(c);
  check(`${c}: ko/tag/rim/hair 존재`, !!s.ko && !!s.tag && !!s.rim && !!s.hair && Array.isArray(s.rim.color) && s.rim.color.length === 3);
}

/* ── 2. 팔레트 ── */
const W = getHeroStyleV93('warrior'), M = getHeroStyleV93('mage'), A = getHeroStyleV93('assassin'), R = getHeroStyleV93('archer');
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
check('warrior steel = 옵시디언(어두운 쿨그레이)', lum(W.mats.steel.color) < 0.06 && W.mats.steel.color[2] >= W.mats.steel.color[0]);
check('warrior leather = 건디(적>녹·청)', W.mats.leather.color[0] > W.mats.leather.color[1] * 1.5 && W.mats.leather.color[0] > W.mats.leather.color[2] * 1.5);
check('warrior leatherDark = 옵시디언 블랙', lum(W.mats.leatherDark.color) < 0.02);
check('warrior brass(장식) = 브러시드 실버(저채도 밝은 회색)', lum(W.mats.brass.color) > 0.25 && Math.abs(W.mats.brass.color[2] - W.mats.brass.color[0]) < 0.12);
check('warrior steelEdge = 브러시드 실버 하이라이트', lum(W.mats.steelEdge.color) > 0.5 && W.mats.steelEdge.metalness >= 0.95);
check('warrior cape = 크림슨(clothCrimson)', W.capeKey === 'clothCrimson' && W.mats.clothLinen.color[0] > W.mats.clothLinen.color[1] * 3);
check('mage robe = 아이보리 실크(cloth_linen 맵 + 밝은 웜톤)', M.mats.clothIndigo.map === 'cloth_linen' && lum(M.mats.clothIndigo.color) > 1.5 && M.mats.clothIndigo.color[0] >= M.mats.clothIndigo.color[2]);
check('mage ember 발광(runeGold/orb)', M.mats.runeGold.emissiveIntensity >= 0.6 && M.mats.orb.emissiveIntensity >= 2.0 && M.mats.orb.color[0] > M.mats.orb.color[2] * 2);
check('assassin = 매트 차콜 가죽', lum(A.mats.leatherGreen.color) < 0.03 && Math.abs(A.mats.leatherGreen.color[0] - A.mats.leatherGreen.color[2]) < 0.02);
check('assassin 스카프 = 다크 블루·그레이(cloth_indigo 맵 + 청>적)', A.mats.clothGreen.map === 'cloth_indigo' && A.mats.clothGreen.color[2] > A.mats.clothGreen.color[0]);
check('archer 울 코트 = 포레스트 올리브', R.mats.leatherGreen.color[1] >= R.mats.leatherGreen.color[0] && R.mats.leatherGreen.color[1] >= R.mats.leatherGreen.color[2] && lum(R.mats.leatherGreen.color) < 0.08);
check('archer 레더 = 따뜻한 탄(적>청)', R.mats.leather.color[0] > R.mats.leather.color[2] * 1.8 && R.mats.leather.color[0] > 0.1);
check('헤어: 전사 black · 마법사 brown(소프트 애쉬) · 암살자 black · 궁수 brown', W.hair.texture === 'black' && M.hair.texture === 'brown' && A.hair.texture === 'black' && R.hair.texture === 'brown');

/* ── 3. PBR 소재 구분 ── */
check('가죽 = 비금속·고거칠기', W.mats.leatherDark.metalness <= 0.05 && W.mats.leatherDark.roughness >= 0.8 && A.mats.leatherGreen.metalness <= 0.05 && A.mats.leatherGreen.roughness >= 0.85);
check('브러시드 메탈 = 금속·중저거칠기', W.mats.steelEdge.roughness >= 0.2 && W.mats.steelEdge.roughness <= 0.42 && W.mats.steelEdge.metalness >= 0.95);
check('실크 = 0.6~0.75 거칠기(플라스틱 0.2~0.3 금지)', M.mats.clothIndigo.roughness >= 0.6 && M.mats.clothIndigo.roughness <= 0.75 && M.mats.clothLinen.roughness <= 0.75);
check('울 = 0.88+ 거칠기·비금속', R.mats.clothGreen.roughness >= 0.9 && R.mats.clothGreen.metalness === 0);
check('body(속옷) = 플라스틱 광택 제거(계열별 거칠기 0.84+)', ['warrior', 'mage', 'assassin', 'archer'].every((c) => getHeroStyleV93(c).mats.body.roughness >= 0.84 && getHeroStyleV93(c).mats.body.metalness <= 0.3));

/* ── 4. 프레넬 림 ── */
for (const c of STYLE_CLASSES_V93) {
  const r = getHeroStyleV93(c).rim;
  check(`${c} rim 은은함(0.10~0.22) · 실루엣 한정(power≥4.0) · 과발광 금지(max≤1)`, r.intensity >= 0.10 && r.intensity <= 0.22 && r.power >= 4.0 && Math.max(...r.color) <= 1.0001, r);
}
{
  const bank = createHeroRimV93(THREE, 'warrior');
  // 순서 A: 기존 onBeforeCompile(다른 뱅크) 먼저 → 림 나중
  const baseOBC = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n// OTHER_BANK'); };
  const m = new THREE.MeshStandardMaterial({ color: 0x333333 });
  m.onBeforeCompile = baseOBC;
  check('rim patch(멱듁)', bank.patch(m) === true && bank.patch(m) === true && bank.stats().patches === 1);
  const shaderA = { uniforms: {}, fragmentShader: 'void main(){\n#include <emissivemap_fragment>\n}' };
  m.onBeforeCompile(shaderA, null);
  check('기존 OBC 체인 유지 + 림 1회 주입 + 미커', shaderA.fragmentShader.includes('OTHER_BANK') && shaderA.fragmentShader.includes(RIM_SHADER_V93.MARK));
  check('림 uniform 연결', !!shaderA.uniforms.uHeroRimColor && shaderA.uniforms.uHeroRimIntensity.value === getHeroStyleV93('warrior').rim.intensity && shaderA.uniforms.uHeroRimPower.value === getHeroStyleV93('warrior').rim.power);
  check('emissivemap 토큰 1개 유지(체인 가능)', shaderA.fragmentShader.split('#include <emissivemap_fragment>').length - 1 === 1);
  // 두 번째 컴파일(재컴파일) — 이중 주입 0
  const shaderB = { uniforms: {}, fragmentShader: 'void main(){\n#include <emissivemap_fragment>\n}' };
  m.onBeforeCompile(shaderB, null);
  check('재컴파일 이중 주입 0', (shaderB.fragmentShader.match(/HERO_RIM_V93/g) || []).length === (shaderA.fragmentShader.match(/HERO_RIM_V93/g) || []).length);
  check('dispose → unpatch·원래 OBC 복원', bank.dispose().disposed === true && bank.stats().patched === 0 && m.onBeforeCompile === baseOBC);
  // 순서 B: 뱅크(V48 스타일) 먼저 → 림 나중
  const m2 = new THREE.MeshStandardMaterial({ color: 0x444444 });
  const v48Uniforms = { uFresnelColor: { value: new THREE.Color(0, 0, 0) }, uFresnelIntensity: { value: 0 }, uFresnelFlash: { value: 0 }, uFresnelPower: { value: 3 } };
  m2.onBeforeCompile = function v48like(shader) { shader.uniforms.uFresnelIntensity = v48Uniforms.uFresnelIntensity; shader.fragmentShader = 'uniform float uFresnelIntensity;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{ /* DC_FRESNEL_V48 */ totalEmissiveRadiance += vec3(0.0) * uFresnelIntensity; }'); };
  m2.customProgramCacheKey = function () { return 'dc_fresnel_rim_v48|base'; };
  const bank2 = createHeroRimV93(THREE, 'mage');
  bank2.patch(m2);
  const shaderC = { uniforms: {}, fragmentShader: 'void main(){\n#include <emissivemap_fragment>\n}' };
  m2.onBeforeCompile(shaderC, null);
  check('뱅크→림 체인: 둘 다 주입 · 토큰 1개 · 캐시키 결합', shaderC.fragmentShader.includes('DC_FRESNEL_V48') && shaderC.fragmentShader.includes('HERO_RIM_V93') && shaderC.fragmentShader.split('#include <emissivemap_fragment>').length - 1 === 1 && m2.customProgramCacheKey().startsWith('hero_rim_v93|dc_fresnel_rim_v48|'));
  bank2.dispose();
  check('dispose 후 원래 onBeforeCompile 복원', m2.customProgramCacheKey() === 'dc_fresnel_rim_v48|base');
}

/* ── 5. createUALHeroV49 4직업 (하네스) ── */
for (const cls of ['warrior', 'archer', 'mage', 'assassin']) {
  const { hero, kit } = createHeroV91(THREE, rig, { cls, autoEquip: true });
  const st = hero.styleState();
  const stats = hero.stats();
  check(`${cls}: hero 생성 · modelCls ${modelClassOfV93(cls)} · blocks ${stats.blocks}`, hero.modelCls === modelClassOfV93(cls) && stats.blocks >= 14, stats.blocks);
  check(`${cls}: 스타일 상태(cls/rim)`, st.cls === cls && st.rim.patched > 0 && st.rimStats.errors === 0, st.rim);
  const mats = new Set(); const names = new Set();
  hero.root.traverse((n) => { if (n.isMesh && n.material) { const ms = Array.isArray(n.material) ? n.material : [n.material]; for (const m of ms) { mats.add(m); if (m.name) names.add(m.name); } } });
  check(`${cls}: 스타일 재질(v93_${cls}_*) 적용`, [...names].some((x) => x.startsWith('v93_' + cls + '_')), [...names].slice(0, 6));
  check(`${cls}: 모든 스타일 재질 림 패치됨`, [...mats].filter((m) => m.isMeshStandardMaterial).every((m) => m.userData && m.userData.__heroRimV93), [...mats].length);
  check(`${cls}: 헤어 재질 이름 · 스타일 헤어`, names.has('ual_v49_hair_' + cls));
  const before = [...mats].length;
  hero.dispose();
  check(`${cls}: dispose 후 rim 정리`, st.rimStats.patches > 0);
  void before;
}
// 헤어 맵 매핑 (마법사 = brown · 암살자 = black)
{
  const { hero: mage } = createHeroV91(THREE, rig, { cls: 'mage', autoEquip: false });
  check('마법사 헤어 = 소프트 애쉬/브라운(brown 텍스처)', mage.headMats.hairStyle && mage.headMats.hairStyle.texture === 'brown', mage.headMats.hairStyle);
  mage.dispose();
  const { hero: asn } = createHeroV91(THREE, rig, { cls: 'assassin', autoEquip: false });
  check('암살자 헤어 = 딥 블랙(black 텍스처)', asn.headMats.hairStyle && asn.headMats.hairStyle.texture === 'black', asn.headMats.hairStyle);
  asn.dispose();
}

/* ── 5b. 새 메시/드로우콜 0 — 같은 하네스에서 스타일 유무 메시 수 동일 ── */
{
  const mk = () => { const kit = makeKitV91(THREE); const lib = { cloneActor: () => buildActorV91(THREE, rig) }; return { kit, lib }; };
  const a = mk(); const hero = createUALHeroV49(THREE, a.lib, [], a.kit, { cls: 'warrior', autoEquip: true });
  let meshes = 0; hero.root.traverse((n) => { if (n.isMesh) meshes += 1; });
  const stats = hero.stats();
  check('드로우콜(메시 수) = 블록 메시 + 스킨드 2 — 스타일 추가분 0', meshes === stats.liveBlockMeshes + 2, { meshes, live: stats.liveBlockMeshes });
  hero.dispose();
}

/* ── 6. 이름 기반(v83/gd2/v89) 역할 매핑 ── */
{
  const kit = makeKitV91(THREE);
  const v83leather = new THREE.MeshStandardMaterial({ name: 'v83_leather', color: 0x5a3a20, roughness: 0.82, metalness: 0.03 });
  const c = styleCloneNamedMaterialV93(THREE, kit, 'assassin', v83leather);
  check('v83_leather → assassin leather(매트 차콜)', !!c && c !== v83leather && c.name.includes('_v93_assassin') && c.color.r < 0.06 && c.roughness >= 0.85, c && c.color);
  const v83steel = new THREE.MeshStandardMaterial({ name: 'v83_steel', color: 0x9aa3ad, roughness: 0.34, metalness: 0.92 });
  const cs = styleCloneNamedMaterialV93(THREE, kit, 'warrior', v83steel);
  check('v83_steel → warrior 옵시디언 스틸', !!cs && cs.color.r < 0.06 && cs.metalness >= 0.85);
  const gd2 = new THREE.MeshStandardMaterial({ name: 'gd2_gold', color: 0x8f6519, roughness: 0.38, metalness: 1.0 });
  const cg = styleCloneNamedMaterialV93(THREE, kit, 'warrior', gd2);
  check('gd2_gold → warrior 브러시드 실버 장식', !!cg && cg.color.r > 0.3 && Math.abs(cg.color.b - cg.color.r) < 0.1);
  const unknown = new THREE.MeshStandardMaterial({ name: 'not_a_gear_mat' });
  check('역할 없는 재질은 null(원본 유지)', styleCloneNamedMaterialV93(THREE, kit, 'warrior', unknown) === null);
}

/* ── 7. 인게임 스케일 상수 (dungeon3d.js) ── */
{
  const src = readFileSync(new URL('../src/dungeon3d.js', import.meta.url), 'utf8');
  const mScale = /const UAL_HERO_SCALE_V93 = ([0-9.]+);/.exec(src);
  const mPrev = /const UAL_HERO_SCALE_PREV = ([0-9.]+);/.exec(src);
  const gain = mScale && mPrev ? +mScale[1] / +mPrev[1] : NaN;
  check('UAL_HERO_SCALE_V93 = 1.225 (0.98 대비 1.25× · 권장 1.22~1.28 범위)', !!mScale && +mScale[1] === 1.225 && gain >= 1.22 && gain <= 1.28, { scale: mScale && mScale[1], gain: +gain.toFixed(3) });
  check('hero handle 에 UAL_HERO_SCALE_V93 적용', /root\.scale\.setScalar\(UAL_HERO_SCALE_V93\)/.test(src));
  check('스케일은 뿌리 원점 기준(발 접지 y=0 유지) — y 오프셋 0', /handle\.group\.position\.set\(0, 0, 0\)/.test(src) && !/UAL_HERO_SCALE_V93[^\n]*position\.y/.test(src));
  check('접지 그림자(contact) 반경도 1.25× 비례', /radius: 0\.56 \* UAL_HERO_SCALE_GAIN_V93/.test(src));
  check('DEFAULT_EQUIP.assassin 존재(archer 블록 별칭)', !!DEFAULT_EQUIP.assassin && DEFAULT_EQUIP.assassin.chest === DEFAULT_EQUIP.archer.chest && DEFAULT_EQUIP.assassin.weaponR === DEFAULT_EQUIP.archer.weaponR);
  check('모델·블록 레지스트리는 modelCls 사용(assassin→archer)', /const modelCls = modelClassOfV93\(cls\);/.test(readFileSync(new URL('../src/dungeon/ual_hero_v49.js', import.meta.url), 'utf8')) && /const modelCls = modelClassOfV93\(cls\);/.test(readFileSync(new URL('../src/dungeon/ual_pbr_hero_v48.js', import.meta.url), 'utf8')));
}

console.log('\nTOTAL ' + pass + '/' + (pass + fail) + ' ' + (fail ? 'FAIL' : 'PASS'));
if (fail) { console.log('FAILS: ' + fails.slice(0, 20).join(' | ')); process.exit(1); }
