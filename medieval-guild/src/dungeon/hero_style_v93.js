// hero_style_v93.js — 《다크 솔트》 ?v=93 인게임 3D 영웅(UAL) 직업별 '젊은 스타일' 팔레트 · PBR 재질 · 시네마틱 프레넬 림
// 'use strict';
//
//  새 첫 화면(🌅 노을 절벽 UE5 · charselect-group-v4-ue5-sunset)의 경갑·코트·가죽·실크 톤을 인게임 3D 영웅에 1:1 로 맞춘다.
//    · 전사   — 다크 챠콜/흑발 · 옵시디언·건디 가죽 코트 + 절제된 브러시드 실버 + 크림슨 반망토
//    · 마법사 — 소프트 애쉬/브라운 · 아이보리·골드 자수 실크 로브 + 따뜻한 엠버 발광 악센트
//    · 암살자 — 딥 블랙 · 매트 차콜 가죽 + 슬림 스카프(다크 블루·그레이 포인트)
//    · 궁수   — 내추럴 브라운 · 포레스트 올리브 울 코트 + 따뜻한 탄(tan) 레더 스트랩·화살통
//
//  계약(구조 불변):
//    · ual_standard.glb 리깅/애니메이션/장비 피팅/방패 클리어런스(#654) 계약 100% 유지 — 지오메트리·본·슬롯을 건드리지 않는다.
//    · 새 메시·새 드로우콜 0: 기존 재질을 '스타일 클론'으로 교체하고, 프레넬 림은 onBeforeCompile 주입만 한다.
//    · 결정론(Math.random 없음) · DOM 없음 · THREE 는 인자로 주입.
//
//  · 프레넬 림은 V48 피격 플래시 뱅크(darkchoco_combat_feel_v48.js 의 __dcFresnelV48)와 체인 가능:
//      다른 onBeforeCompile/customProgramCacheKey 를 감싸고, `DC_FRESNEL_V48` 마커를 건드리지 않으며
//      `#include <emissivemap_fragment>` 토큰을 정확히 1개 유지한다(뱅크 패치 앞/뒤 어느 순서든 적용 가능).
//  · 'assassin' 은 새 메시 세트 없이 archer 모델/장비를 빌리고 팔레트·헤어·림으로 구분한다(UAL_HERO_CLASSES 3종 유지).

export const HERO_STYLE_V93_SOURCE = 'hero_style_v93';
export const HERO_STYLE_V93_VERSION = '93.1.0';
export const STYLE_CLASSES_V93 = Object.freeze(['warrior', 'mage', 'assassin', 'archer']);
export const RIM_MARK_KEY = '__heroRimV93';

/* ── sRGB(#rrggbb) → linear [r,g,b] (r147/r169 공통: setRGB 는 linear 로 해석) ── */
function srgbToLinear(c) { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
function lin(hex) { return [srgbToLinear((hex >> 16) & 255), srgbToLinear((hex >> 8) & 255), srgbToLinear(hex & 255)]; }
/** 선형 배율(밝기·채도) — 텍스처 평균색 위에 곱한다 */
function mul(r, g, b) { return [r, g, b]; }

const CLS_ALIAS = Object.freeze({ rogue: 'assassin', thief: 'assassin', ranger: 'archer', hunter: 'archer', knight: 'warrior', wizard: 'mage', sorcerer: 'mage' });

/** 어떤 별칭이 와도 4직업 스타일 키로 정규화 */
export function normalizeStyleClsV93(cls) {
  const s = String(cls || '').trim().toLowerCase();
  if (STYLE_CLASSES_V93.includes(s)) return s;
  if (CLS_ALIAS[s]) return CLS_ALIAS[s];
  return 'warrior';
}
/** UAL 모델/장비 레지스트리(warrior/archer/mage) 클래스 — assassin 은 archer 모델을 빌린다 */
export function modelClassOfV93(cls) {
  const c = normalizeStyleClsV93(cls);
  return c === 'assassin' ? 'archer' : c;
}

/* ════════════════════════ 직업별 스타일 계약 ════════════════════════ */
/*
 *  mats: kit.mats(ual_pbr_face_hair_v48.createUALAssetKit) 키별 덮어쓰기
 *        color     : linear [r,g,b] (키트 색을 대체)
 *        colorMul  : linear 배율 [r,g,b] (기존 키트 색에 곱)
 *        map       : 키트 텍스처 키(kit.T)로 교체 — 예) 마법사 로브 = cloth_linen(아이보리) 실크
 *        roughness / metalness / envMapIntensity / emissive(linear) / emissiveIntensity / normalScale
 *  roles: v83/gd2/v89 장비 재질 이름 → kit.mats 키 역할(같은 팔레트를 입힌다)
 *  hair : { source, texture, tint(linear), roughness, metalness, env }
 */
export const HERO_STYLES_V93 = Object.freeze({
  warrior: Object.freeze({
    ko: '전사', tag: '옵시디언·건디 코트 · 브러시드 실버 · 크림슨 반망토',
    modelCls: 'warrior',
    capeKey: 'clothCrimson',
    hair: Object.freeze({ source: 'black', texture: 'black', tint: Object.freeze([0.70, 0.68, 0.68]), roughness: 0.5, metalness: 0.04, env: 0.62 }),
    rim: Object.freeze({ color: Object.freeze([1.00, 0.60, 0.26]), intensity: 0.13, power: 5.5 }),
    mats: Object.freeze({
      steel: { color: lin(0x33383f), metalness: 0.9, roughness: 0.5, envMapIntensity: 0.86, normalScale: [1.35, 1.35] },
      steelPlain: { color: lin(0x3d424a), metalness: 0.9, roughness: 0.46, envMapIntensity: 0.86 },
      steelEdge: { color: lin(0xd2d8df), metalness: 1.0, roughness: 0.3, envMapIntensity: 1.18 },
      blade: { color: lin(0xdfe6ee), metalness: 1.0, roughness: 0.24, envMapIntensity: 1.32 },
      brass: { color: lin(0xa9afb6), metalness: 0.97, roughness: 0.36, envMapIntensity: 1.08, normalScale: [0.6, 0.6] },
      silver: { color: lin(0xd6dce4), metalness: 1.0, roughness: 0.26, envMapIntensity: 1.2, normalScale: [0.4, 0.4] },
      leather: { color: lin(0x5c2a27), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.42 },
      leatherDark: { color: lin(0x1d1c1f), roughness: 0.84, metalness: 0.03, envMapIntensity: 0.34 },
      leatherGreen: { color: lin(0x33343a), roughness: 0.9, metalness: 0.02, envMapIntensity: 0.3 },
      wood: { color: lin(0x3a2a1c), roughness: 0.78 }, woodDark: { color: lin(0x241a12), roughness: 0.76 },
      clothCrimson: { colorMul: [1.75, 1.4, 1.4], roughness: 0.84, metalness: 0.0, envMapIntensity: 0.34 },
      clothGreen: { colorMul: [1.0, 1.0, 1.0], roughness: 0.9, envMapIntensity: 0.28 },
      clothIndigo: { colorMul: [1.0, 1.0, 1.05], roughness: 0.88, envMapIntensity: 0.32 },
      clothLinen: { color: [0.46, 0.085, 0.085], roughness: 0.82, metalness: 0.0, envMapIntensity: 0.32 },
      clothDark: { color: [0.24, 0.24, 0.26], roughness: 0.9, envMapIntensity: 0.28 },
      chain: { color: lin(0x565c66), roughness: 0.52, metalness: 0.86, envMapIntensity: 0.9 },
      body: { color: lin(0x23262b), roughness: 0.86, metalness: 0.26, envMapIntensity: 0.26, map: null },
      runeGold: { color: lin(0xb4bac2), metalness: 0.95, roughness: 0.34, envMapIntensity: 1.05, emissive: lin(0x1a1206), emissiveIntensity: 0.35 },
      gem: { color: lin(0xb23a2c), emissive: lin(0x6a150e), emissiveIntensity: 1.15, roughness: 0.16, metalness: 0.1 },
      orb: { color: lin(0xffb066), emissive: lin(0xff7a22), emissiveIntensity: 2.0, roughness: 0.2, metalness: 0.0 },
    }),
    roles: Object.freeze({
      steel: 'steel', steel_dark: 'steelPlain', iron: 'steelPlain', silver: 'silver', steel_highlight: 'steelEdge',
      brass: 'brass', gold: 'brass', gold_dark: 'brass', gold_bright: 'brass', bronze: 'brass',
      leather: 'leather', leather_dark: 'leatherDark',
      wool: 'clothLinen', cloth: 'clothLinen', crimson_enamel: 'clothCrimson',
      oak_wood: 'wood', pine_wood: 'wood', gem_ruby: 'gem', gem: 'gem',
    }),
  }),
  mage: Object.freeze({
    ko: '마법사', tag: '아이보리·골드 실크 로브 · 따뜻한 엠버 발광',
    modelCls: 'mage',
    capeKey: 'clothIndigo',
    hair: Object.freeze({ source: 'silver', texture: 'brown', tint: Object.freeze([1.28, 1.16, 1.02]), roughness: 0.54, metalness: 0.04, env: 0.58 }),
    rim: Object.freeze({ color: Object.freeze([1.00, 0.66, 0.3]), intensity: 0.14, power: 5.2 }),
    mats: Object.freeze({
      clothIndigo: { map: 'cloth_linen', color: [2.15, 2.05, 1.86], roughness: 0.68, metalness: 0.0, envMapIntensity: 0.58 },
      clothLinen: { map: 'cloth_linen', color: [2.35, 2.2, 1.86], roughness: 0.62, metalness: 0.0, envMapIntensity: 0.62 },
      clothCrimson: { map: 'cloth_linen', color: [1.35, 0.92, 0.56], roughness: 0.7, envMapIntensity: 0.5 },
      clothGreen: { map: 'cloth_linen', color: [1.2, 1.1, 0.86], roughness: 0.74, envMapIntensity: 0.46 },
      clothDark: { map: 'cloth_linen', color: [0.72, 0.62, 0.48], roughness: 0.8, envMapIntensity: 0.36 },
      runeGold: { color: lin(0xe4b45c), metalness: 0.72, roughness: 0.34, envMapIntensity: 1.1, emissive: lin(0xff7a1e), emissiveIntensity: 0.9 },
      brass: { color: lin(0xd0ac64), metalness: 1.0, roughness: 0.34, envMapIntensity: 1.16, normalScale: [0.8, 0.8] },
      silver: { color: lin(0xe4d2a2), metalness: 1.0, roughness: 0.3, envMapIntensity: 1.16, normalScale: [0.4, 0.4] },
      steel: { color: lin(0xc8b688), metalness: 0.92, roughness: 0.42, envMapIntensity: 1.0 },
      steelPlain: { color: lin(0xbcaa80), metalness: 0.92, roughness: 0.44, envMapIntensity: 1.0 },
      steelEdge: { color: lin(0xe6d4a4), metalness: 1.0, roughness: 0.32, envMapIntensity: 1.1 },
      leather: { color: lin(0x8c6c46), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.4 },
      leatherDark: { color: lin(0x4a3826), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.36 },
      leatherGreen: { color: lin(0x7a6440), roughness: 0.9, metalness: 0.02, envMapIntensity: 0.34 },
      wood: { color: lin(0x6a4a2a), roughness: 0.78 }, woodDark: { color: lin(0x3c2a18), roughness: 0.76 },
      chain: { color: lin(0xb0a892), roughness: 0.56, metalness: 0.8, envMapIntensity: 0.9 },
      body: { color: lin(0x3a3228), roughness: 0.9, metalness: 0.04, envMapIntensity: 0.24, map: null },
      orb: { color: lin(0xffb65e), emissive: lin(0xff7a1e), emissiveIntensity: 2.35, roughness: 0.22, metalness: 0.0 },
      gem: { color: lin(0xffb347), emissive: lin(0xd86a10), emissiveIntensity: 1.5, roughness: 0.15, metalness: 0.1 },
    }),
    roles: Object.freeze({
      cloth: 'clothIndigo', wool: 'clothLinen', steel: 'steel', steel_dark: 'steelPlain', iron: 'steelPlain',
      silver: 'silver', steel_highlight: 'steelEdge', brass: 'brass', gold: 'brass', gold_dark: 'brass', gold_bright: 'brass', bronze: 'brass',
      leather: 'leather', leather_dark: 'leatherDark', crimson_enamel: 'clothCrimson',
      oak_wood: 'wood', pine_wood: 'wood', gem_ruby: 'gem', gem: 'gem', rune: 'runeGold',
    }),
  }),
  assassin: Object.freeze({
    ko: '암살자', tag: '매트 차콜 가죽 · 슬림 스카프(다크 블루·그레이)',
    modelCls: 'assassin',
    capeKey: 'clothGreen',
    hair: Object.freeze({ source: 'brown', texture: 'black', tint: Object.freeze([0.66, 0.67, 0.72]), roughness: 0.48, metalness: 0.05, env: 0.62 }),
    rim: Object.freeze({ color: Object.freeze([0.62, 0.74, 0.98]), intensity: 0.12, power: 5.8 }),
    mats: Object.freeze({
      leatherGreen: { color: lin(0x2a2b2d), roughness: 0.9, metalness: 0.03, envMapIntensity: 0.3 },
      leather: { color: lin(0x3a322f), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.32 },
      leatherDark: { color: lin(0x151618), roughness: 0.86, metalness: 0.03, envMapIntensity: 0.28 },
      clothGreen: { map: 'cloth_indigo', color: [1.15, 1.22, 1.5], roughness: 0.84, metalness: 0.0, envMapIntensity: 0.44 },
      clothIndigo: { map: 'cloth_indigo', color: [1.1, 1.16, 1.4], roughness: 0.84, envMapIntensity: 0.42 },
      clothDark: { color: [0.2, 0.21, 0.24], roughness: 0.88, envMapIntensity: 0.3 },
      clothLinen: { color: [0.2, 0.22, 0.26], roughness: 0.86, envMapIntensity: 0.32 },
      clothCrimson: { colorMul: [1.0, 1.0, 1.05], roughness: 0.86, envMapIntensity: 0.32 },
      steel: { color: lin(0x34373c), metalness: 0.9, roughness: 0.44, envMapIntensity: 0.82 },
      steelPlain: { color: lin(0x2e3136), metalness: 0.9, roughness: 0.44, envMapIntensity: 0.8 },
      steelEdge: { color: lin(0x8c949d), metalness: 1.0, roughness: 0.38, envMapIntensity: 1.02 },
      blade: { color: lin(0xb9c2cc), metalness: 1.0, roughness: 0.26, envMapIntensity: 1.2 },
      brass: { color: lin(0x70767d), metalness: 0.9, roughness: 0.46, envMapIntensity: 0.86 },
      silver: { color: lin(0x8e98a4), metalness: 0.95, roughness: 0.36, envMapIntensity: 0.96 },
      wood: { color: lin(0x2c241e), roughness: 0.8 }, woodDark: { color: lin(0x1c1614), roughness: 0.78 },
      chain: { color: lin(0x3c4046), roughness: 0.55, metalness: 0.82, envMapIntensity: 0.8 },
      body: { color: lin(0x17181b), roughness: 0.9, metalness: 0.08, envMapIntensity: 0.22, map: null },
      runeGold: { color: lin(0x7c848d), metalness: 0.9, roughness: 0.4, envMapIntensity: 0.9, emissive: lin(0x06080c), emissiveIntensity: 0.3 },
      gem: { color: lin(0x4a6a9c), emissive: lin(0x1d3a66), emissiveIntensity: 1.05, roughness: 0.16, metalness: 0.1 },
      orb: { color: lin(0x7fc4d8), emissive: lin(0x2f86a8), emissiveIntensity: 1.8, roughness: 0.18, metalness: 0.0 },
    }),
    roles: Object.freeze({
      steel: 'steel', steel_dark: 'steelPlain', iron: 'steelPlain', silver: 'silver', steel_highlight: 'steelEdge',
      brass: 'brass', gold: 'brass', gold_dark: 'brass', gold_bright: 'brass', bronze: 'brass',
      leather: 'leather', leather_dark: 'leatherDark', cloth: 'clothDark', wool: 'clothDark', crimson_enamel: 'clothDark',
      oak_wood: 'wood', pine_wood: 'wood', gem_ruby: 'gem', gem: 'gem',
    }),
  }),
  archer: Object.freeze({
    ko: '궁수', tag: '포레스트 올리브 울 코트 · 따뜻한 탄 레더 스트랩·화살통',
    modelCls: 'archer',
    capeKey: 'clothGreen',
    hair: Object.freeze({ source: 'brown', texture: 'brown', tint: Object.freeze([0.98, 0.92, 0.86]), roughness: 0.52, metalness: 0.04, env: 0.6 }),
    rim: Object.freeze({ color: Object.freeze([0.96, 0.76, 0.42]), intensity: 0.13, power: 5.5 }),
    mats: Object.freeze({
      leatherGreen: { color: lin(0x3c4233), roughness: 0.94, metalness: 0.0, envMapIntensity: 0.26 },
      leather: { color: lin(0x7d5a35), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.4 },
      leatherDark: { color: lin(0x3a2a1e), roughness: 0.88, metalness: 0.02, envMapIntensity: 0.34 },
      clothGreen: { colorMul: [0.86, 0.92, 0.78], roughness: 0.96, metalness: 0.0, envMapIntensity: 0.22 },
      clothLinen: { color: [0.62, 0.5, 0.32], roughness: 0.92, envMapIntensity: 0.26 },
      clothDark: { color: [0.22, 0.24, 0.19], roughness: 0.94, envMapIntensity: 0.24 },
      clothIndigo: { colorMul: [0.9, 0.95, 0.85], roughness: 0.94, envMapIntensity: 0.26 },
      clothCrimson: { colorMul: [1.3, 1.1, 1.05], roughness: 0.88, envMapIntensity: 0.32 },
      steel: { color: lin(0x8f958c), metalness: 0.92, roughness: 0.44, envMapIntensity: 0.9 },
      steelPlain: { color: lin(0x7c8478), metalness: 0.92, roughness: 0.46, envMapIntensity: 0.88 },
      steelEdge: { color: lin(0xc2c4b4), metalness: 1.0, roughness: 0.36, envMapIntensity: 1.05 },
      blade: { color: lin(0xd3d8cf), metalness: 1.0, roughness: 0.28, envMapIntensity: 1.2 },
      brass: { color: lin(0xa88545), metalness: 0.95, roughness: 0.42, envMapIntensity: 1.0, normalScale: [0.8, 0.8] },
      silver: { color: lin(0xbcb6a2), metalness: 1.0, roughness: 0.36, envMapIntensity: 1.0, normalScale: [0.4, 0.4] },
      wood: { color: lin(0x7a5230), roughness: 0.72 }, woodDark: { color: lin(0x33241a), roughness: 0.76 },
      chain: { color: lin(0x7a7c6c), roughness: 0.58, metalness: 0.82, envMapIntensity: 0.86 },
      body: { color: lin(0x27241f), roughness: 0.9, metalness: 0.06, envMapIntensity: 0.24, map: null },
      runeGold: { color: lin(0xb4904c), metalness: 0.85, roughness: 0.4, envMapIntensity: 1.0, emissive: lin(0x1e1404), emissiveIntensity: 0.35 },
      gem: { color: lin(0x6aa060), emissive: lin(0x2c5a26), emissiveIntensity: 1.0, roughness: 0.16, metalness: 0.1 },
      orb: { color: lin(0xa8d67a), emissive: lin(0x5a9a30), emissiveIntensity: 1.8, roughness: 0.18, metalness: 0.0 },
    }),
    roles: Object.freeze({
      steel: 'steel', steel_dark: 'steelPlain', iron: 'steelPlain', silver: 'silver', steel_highlight: 'steelEdge',
      brass: 'brass', gold: 'brass', gold_dark: 'brass', gold_bright: 'brass', bronze: 'brass',
      leather: 'leather', leather_dark: 'leatherDark', cloth: 'clothGreen', wool: 'clothGreen', crimson_enamel: 'clothCrimson',
      oak_wood: 'wood', pine_wood: 'wood', gem_ruby: 'gem', gem: 'gem',
    }),
  }),
});

export function getHeroStyleV93(cls) {
  const c = normalizeStyleClsV93(cls);
  return HERO_STYLES_V93[c];
}

/* ════════════════════════ 프레넬 림 (영구 · 은은한 시네마틱 림) ════════════════════════ */
export const RIM_SHADER_V93 = Object.freeze({
  CACHE_KEY: 'hero_rim_v93',
  MARK: 'HERO_RIM_V93',
  INCLUDE: '#include <emissivemap_fragment>',
  PARS: [
    'uniform vec3 uHeroRimColor;',
    'uniform float uHeroRimIntensity;',
    'uniform float uHeroRimPower;',
    '',
  ].join('\n'),
  PATCH: [
    '#include <emissivemap_fragment>',
    '{',
    '// HERO_RIM_V93 — 실루엣 전용 프레넬 림(스무스 보간 노멀 vNormal 기준: 노멀맵 범프가 만든 가짜 가장자리 발광 방지)',
    '#ifdef FLAT_SHADED',
    '\tvec3 hrN = normalize( normal ) * ( gl_FrontFacing ? 1.0 : -1.0 );',
    '#else',
    '\tvec3 hrN = normalize( vNormal ) * ( gl_FrontFacing ? 1.0 : -1.0 );',
    '#endif',
    '\tvec3 hrViewV = normalize( vViewPosition );',
    '\tfloat hrRim = pow( 1.0 - clamp( dot( hrN, hrViewV ), 0.0, 1.0 ), uHeroRimPower );',
    '\tfloat hrUp = smoothstep( -0.45, 0.80, hrN.y );',
    '\ttotalEmissiveRadiance += uHeroRimColor * ( uHeroRimIntensity * hrRim * ( 0.55 + 0.45 * hrUp ) ); // HERO_RIM_V93',
    '}',
    '',
  ].join('\n'),
});

/**
 * createHeroRimV93(THREE, cls) — 영구 프레넬 림 뱅크.
 *  patch(material) · setStyle(cls) · getState() · stats() · dispose()
 *  · 공유 uniform 1세트(스타일별 색/강도/파워) — 재질을 복제하지 않는다.
 *  · 기존 onBeforeCompile / customProgramCacheKey 는 그대로 체인한다.
 */
export function createHeroRimV93(THREE, clsOrOpts) {
  const opts = (clsOrOpts && typeof clsOrOpts === 'object') ? clsOrOpts : { cls: clsOrOpts };
  let style = getHeroStyleV93(opts.cls || 'warrior');
  const uniforms = {
    uHeroRimColor: { value: new THREE.Color().setRGB(style.rim.color[0], style.rim.color[1], style.rim.color[2]) },
    uHeroRimIntensity: { value: opts.intensity !== undefined ? +opts.intensity : style.rim.intensity },
    uHeroRimPower: { value: opts.power !== undefined ? +opts.power : style.rim.power },
  };
  const patched = new Map(); // material → record
  const st = { patches: 0, unpatches: 0, shaderApplies: 0, skipped: 0, errors: 0 };
  let disposedReport = null;

  function inject(shader) {
    if (!shader || !shader.uniforms || typeof shader.fragmentShader !== 'string') { st.errors += 1; return false; }
    if (shader.fragmentShader.includes(RIM_SHADER_V93.MARK)) {
      // 이미 주입됨 — uniform 참조는 우리 것으로 보장
      shader.uniforms.uHeroRimColor = uniforms.uHeroRimColor;
      shader.uniforms.uHeroRimIntensity = uniforms.uHeroRimIntensity;
      shader.uniforms.uHeroRimPower = uniforms.uHeroRimPower;
      return false;
    }
    const count = shader.fragmentShader.split(RIM_SHADER_V93.INCLUDE).length - 1;
    if (count !== 1) { st.errors += 1; return false; }
    shader.uniforms.uHeroRimColor = uniforms.uHeroRimColor;
    shader.uniforms.uHeroRimIntensity = uniforms.uHeroRimIntensity;
    shader.uniforms.uHeroRimPower = uniforms.uHeroRimPower;
    shader.fragmentShader = RIM_SHADER_V93.PARS + shader.fragmentShader.replace(RIM_SHADER_V93.INCLUDE, RIM_SHADER_V93.PATCH);
    st.shaderApplies += 1;
    return true;
  }

  function patch(material) {
    if (!material || material.isMaterial !== true) { st.skipped += 1; return false; }
    if (material.isMeshStandardMaterial !== true && material.isMeshPhysicalMaterial !== true) { st.skipped += 1; return false; }
    if (patched.has(material)) return true;
    if (material.userData && material.userData[RIM_MARK_KEY]) { st.skipped += 1; return false; }   // 다른 뱅크가 이미 패치
    const prevOBC = material.onBeforeCompile;
    const prevKey = material.customProgramCacheKey;
    const rec = { material, prevOBC, prevKey };
    material.onBeforeCompile = function heroRimOBC(shader, renderer) {
      const r = (typeof prevOBC === 'function') ? prevOBC.call(this, shader, renderer) : undefined;
      inject(shader);
      return r;
    };
    material.customProgramCacheKey = function heroRimCacheKey() {
      const base = (typeof prevKey === 'function') ? prevKey.call(material) : '';
      return RIM_SHADER_V93.CACHE_KEY + '|' + base;
    };
    if (!material.userData) material.userData = {};
    // 주의: userData 는 Material.clone() 에서 JSON.stringify 된다 — circular 참조(rec.material)를 넣지 않고 표식만 남긴다.
    material.userData[RIM_MARK_KEY] = { key: RIM_SHADER_V93.CACHE_KEY };
    material.needsUpdate = true;
    patched.set(material, rec);
    st.patches += 1;
    return true;
  }

  function unpatch(material) {
    const rec = patched.get(material);
    if (!rec) return false;
    material.onBeforeCompile = rec.prevOBC;
    material.customProgramCacheKey = rec.prevKey;
    if (material.userData) delete material.userData[RIM_MARK_KEY];
    material.needsUpdate = true;
    patched.delete(material);
    st.unpatches += 1;
    return true;
  }

  function setStyle(cls, override) {
    style = getHeroStyleV93(cls);
    applyStyleToUniforms(override);
    return state();
  }
  function applyStyleToUniforms(override) {
    const o = override || {};
    const c = style.rim.color;
    uniforms.uHeroRimColor.value.setRGB(c[0], c[1], c[2]);
    uniforms.uHeroRimIntensity.value = (o.intensity !== undefined) ? +o.intensity : style.rim.intensity;
    uniforms.uHeroRimPower.value = (o.power !== undefined) ? +o.power : style.rim.power;
  }
  function state() {
    return {
      cls: style === null ? null : Object.keys(HERO_STYLES_V93).find((k) => HERO_STYLES_V93[k] === style) || null,
      color: [uniforms.uHeroRimColor.value.r, uniforms.uHeroRimColor.value.g, uniforms.uHeroRimColor.value.b].map((v) => +v.toFixed(4)),
      intensity: +uniforms.uHeroRimIntensity.value.toFixed(4), power: +uniforms.uHeroRimPower.value.toFixed(3),
      patched: patched.size, disposed: !!disposedReport,
    };
  }
  function stats() { return Object.assign({ source: HERO_STYLE_V93_SOURCE, version: HERO_STYLE_V93_VERSION }, st, { patched: patched.size }); }
  function dispose() {
    if (disposedReport) return disposedReport;
    for (const m of Array.from(patched.keys())) unpatch(m);
    disposedReport = { disposed: true, unpatched: st.unpatches };
    return disposedReport;
  }

  applyStyleToUniforms(opts.tone);
  return { kind: 'hero_rim_v93', uniforms, patch, unpatch, setStyle, getState: state, stats, dispose, isPatched: (m) => patched.has(m) };
}

/* ════════════════════════ 스타일 재질 클론 ════════════════════════ */
const KIT_MAT_KEYS = Object.freeze([
  'steel', 'steelPlain', 'steelEdge', 'blade', 'brass', 'silver', 'leather', 'leatherDark', 'leatherGreen',
  'wood', 'woodDark', 'clothCrimson', 'clothGreen', 'clothIndigo', 'clothLinen', 'clothDark',
  'chain', 'body', 'runeGold', 'gem', 'orb',
]);

function ensureKitIndexV93(kit) {
  if (kit.__v93Index) return kit.__v93Index;
  const idx = { keyByMat: new Map(), kitKeys: [] };
  const mats = kit && kit.mats;
  if (mats) {
    for (const k of KIT_MAT_KEYS) {
      let m; try { m = mats[k]; } catch (e) { m = undefined; }
      if (m && m.isMaterial) { idx.keyByMat.set(m, k); idx.kitKeys.push(k); }
    }
  }
  kit.__v93Index = idx;
  return idx;
}

function ensureStyleCacheV93(kit) { if (!kit.__v93StyleCache) kit.__v93StyleCache = {}; return kit.__v93StyleCache; }

function toColor3(THREE, spec, fallbackMat) {
  const c = new THREE.Color();
  if (Array.isArray(spec)) c.setRGB(spec[0], spec[1], spec[2]);
  else if (typeof spec === 'number') c.setHex(spec);
  else if (fallbackMat && fallbackMat.color) c.copy(fallbackMat.color);
  return c;
}

/** 원본 재질(키트 재질)에 스타일 덮어쓰기를 적용한 클론을 만든다(키트·스타일별 1회 캐시). */
export function styleCloneKitMaterialV93(THREE, kit, styleKey, baseKey) {
  const style = getHeroStyleV93(styleKey);
  const spec = style.mats[baseKey];
  if (!spec) return null;
  const cache = ensureStyleCacheV93(kit);
  cache[styleKey] = cache[styleKey] || { byBase: new Map(), byRole: new Map() };
  const byBase = cache[styleKey].byBase;
  if (byBase.has(baseKey)) return byBase.get(baseKey);
  const src = kit.mats[baseKey];
  if (!src) return null;
  const m = src.clone();
  applyMatSpecV93(THREE, m, spec, kit);
  m.name = 'v93_' + styleKey + '_' + baseKey;
  m.userData = Object.assign({}, m.userData || {}, { v93Style: styleKey, v93Base: baseKey, v93Kind: 'kit' });
  byBase.set(baseKey, m);
  return m;
}

function applyMatSpecV93(THREE, m, spec, kit) {
  if (!spec) return m;
  if (spec.map !== undefined) {
    if (spec.map === null) { m.map = null; }
    else if (kit.T && kit.T[spec.map]) { m.map = kit.T[spec.map]; }
  }
  if (spec.color !== undefined) { m.color.setRGB(spec.color[0], spec.color[1], spec.color[2]); }
  else if (spec.colorMul !== undefined && m.color) { m.color.setRGB(m.color.r * spec.colorMul[0], m.color.g * spec.colorMul[1], m.color.b * spec.colorMul[2]); }
  if (spec.roughness !== undefined) m.roughness = spec.roughness;
  if (spec.metalness !== undefined) m.metalness = spec.metalness;
  if (spec.envMapIntensity !== undefined) m.envMapIntensity = spec.envMapIntensity;
  if (spec.emissive !== undefined) { if (m.emissive) m.emissive.setRGB(spec.emissive[0], spec.emissive[1], spec.emissive[2]); }
  if (spec.emissiveIntensity !== undefined) m.emissiveIntensity = spec.emissiveIntensity;
  if (spec.normalScale !== undefined) { if (m.normalScale && m.normalScale.set) m.normalScale.set(spec.normalScale[0], spec.normalScale[1]); }
  m.needsUpdate = true;
  return m;
}

/** v83_ / gd2_ / v89_ 이름의 장비 재질을 스타일 역할(kit.mats 키)로 매핑한다 */
export function roleOfNamedMaterialV93(name) {
  const n = String(name || '');
  let key = null;
  if (n.startsWith('v83_')) key = n.slice(4);
  else if (n.startsWith('gd2_')) key = n.slice(4);
  else if (n.startsWith('v89_novice_')) key = n.slice(12);
  else if (n.startsWith('v89_')) key = n.slice(4);
  else return null;
  return key;
}

/** 이름 기반(v83/gd2/v89) 재질 → 스타일 클론. 역할 매핑이 없으면 null(원본 유지). */
export function styleCloneNamedMaterialV93(THREE, kit, styleKey, material) {
  const style = getHeroStyleV93(styleKey);
  const key = roleOfNamedMaterialV93(material.name);
  if (!key) return null;
  const role = style.roles[key];
  if (!role) return null;
  const spec = style.mats[role];
  if (!spec) return null;
  const cache = ensureStyleCacheV93(kit);
  cache[styleKey] = cache[styleKey] || { byBase: new Map(), byRole: new Map() };
  const byRole = cache[styleKey].byRole;
  const ck = key + '|' + role;
  if (byRole.has(ck)) {
    // 원본 재질별로 서로 다른 클론이 필요할 수 있으므로(다른 텍스처 등) material 별 캐시를 쓴다
  }
  const perMatKey = '__v93StyleByRole';
  if (!material[perMatKey]) { try { Object.defineProperty(material, perMatKey, { value: {}, enumerable: false, configurable: true }); } catch (e) { return null; } }
  if (material[perMatKey][styleKey]) return material[perMatKey][styleKey];
  const m = material.clone();
  // 이름 기반 재질은 자기 자신의 맵/노멀을 유지하고 색·광택만 스타일 값으로 덮는다.
  const sub = Object.assign({}, spec);
  delete sub.map;
  applyMatSpecV93(THREE, m, sub, kit);
  m.name = material.name + '_v93_' + styleKey;
  m.userData = Object.assign({}, m.userData || {}, { v93Style: styleKey, v93Role: role, v93Kind: 'named' });
  material[perMatKey][styleKey] = m;
  byRole.set(ck, m);
  return m;
}

/* ════════════════════════ 직업별 헤어 재질 ════════════════════════ */
/**
 * getStyleHairV93(cls) — 헤어 스타일 계약(의상 스타일 키).
 *   v49(가방) · v48(인게임) 이 같은 값을 쓴다: 어떤 키트 헤어 재질을 쓰고(source), 어떤 텍스처를 입히고(texture), 어떤 톤으로 물들이는지(tint).
 */
export function getStyleHairV93(cls) {
  const style = getHeroStyleV93(cls);
  const h = style.hair;
  return { source: h.source, texture: h.texture, tint: h.tint, roughness: h.roughness, metalness: h.metalness, env: h.env };
}

/**
 * v48(인게임 · buildHairBlock)용 헤어 재질 세트 — `kit.hairMats` 와 같은 키 체계로,
 * 스타일이 바꾸는 키(예: 마법사 silver→brown 애쉬 · 암살자 brown→black)만 스타일 클론으로 돌려준다.
 */
export function getStyleHairMatsV93(THREE, kit, cls) {
  const styleKey = normalizeStyleClsV93(cls);
  if (!kit) return (kit && kit.hairMats) || {};
  if (!kit.__v93HairMats) kit.__v93HairMats = {};
  if (kit.__v93HairMats[styleKey]) return kit.__v93HairMats[styleKey];
  const km = kit.hairMats || {};
  const h = getStyleHairV93(styleKey);
  const out = {};
  const mapsByKey = { black: 'hair_black', brown: 'hair_brown', dark: 'hair_dark', grey: 'hair_grey', silver: 'hair_silver', white: 'hair_white' };
  // 스타일은 모델 클래스의 CFG 키(source)를 쓰는 헤어 재질만 교체한다.
  //  v48 buildHairBlock CFG: warrior = black/dark, archer = brown/brown, mage = silver/grey
  const keyPairs = { warrior: ['black', 'dark'], archer: ['brown'], mage: ['silver', 'grey'] }[modelClassOfV93(styleKey)] || ['brown'];
  for (const k in km) out[k] = km[k];
  for (const baseKey of keyPairs) {
    for (const suf of ['_cut', '_solid', '_wisp']) {
      const srcK = baseKey + suf;
      const src = km[srcK];
      if (!src) continue;
      const c = src.clone();
      if (h.texture !== baseKey && kit.T && kit.T[mapsByKey[h.texture]]) { c.map = kit.T[mapsByKey[h.texture]]; }
      if (c.color) c.color.setRGB(h.tint[0], h.tint[1], h.tint[2]);
      const r = h.roughness + (suf === '_cut' ? 0.04 : 0);
      c.roughness = r; c.metalness = h.metalness; c.envMapIntensity = h.env;
      c.name = 'v93_hair_' + styleKey + '_' + srcK;
      out[srcK] = c;
    }
  }
  kit.__v93HairMats[styleKey] = out;
  return out;
}

/* ════════════════════════ 히어로 스타일러 ════════════════════════ */
/**
 * createHeroStylerV93(THREE, kit, cls) — 한 명의 영웅에게 팔레트 재질 · 헤어 · 프레넬 림을 입힌다.
 *   · mats       : 블록 빌더 ctx.mats 로 넘기는 재질 사전(스타일 키트 클론 + 원본 폴백)
 *   · hairMats   : v48 buildHairBlock 용 헤어 재질 세트
 *   · rim        : createHeroRimV93 뱅크
 *   · applyToGroup(root) : 지금 붙은 모든 메시의 재질을 스타일 클론으로 교체하고 림을 패치한다(새 메시 0)
 *   · dispose()  : 림 패치 해제
 */
export function createHeroStylerV93(THREE, kit, cls, opts) {
  const o = opts || {};
  const styleKey = normalizeStyleClsV93(cls);
  const style = getHeroStyleV93(styleKey);
  ensureKitIndexV93(kit);
  const cache = ensureStyleCacheV93(kit);
  cache[styleKey] = cache[styleKey] || { byBase: new Map(), byRole: new Map() };

  // ctx.mats: 스타일이 덮어쓰는 키만 클론, 나머지는 원본 kit.mats 그대로(같은 오브젝트).
  const mats = {};
  const srcMats = kit.mats || {};
  for (const k of KIT_MAT_KEYS) {
    if (style.mats[k]) mats[k] = styleCloneKitMaterialV93(THREE, kit, styleKey, k);
    else if (srcMats[k] !== undefined) mats[k] = srcMats[k];
  }
  // 키트가 가진 그 밖의 재질(직업별 face/skin 등)은 그대로 통과
  const proxy = new Proxy(mats, {
    get(t, p) {
      if (p in t) return t[p];
      try { return srcMats[p]; } catch (e) { return undefined; }
    },
    has(t, p) { return (p in t) || (p in srcMats); },
  });

  const hairMats = getStyleHairMatsV93(THREE, kit, styleKey);
  const rim = createHeroRimV93(THREE, { cls: styleKey, tone: o.tone });
  const idx = kit.__v93Index;
  const styledSet = new Set(Object.values(cache[styleKey].byBase));
  const touched = new Set();

  function restyleMaterial(mat) {
    if (!mat || mat.isMaterial !== true) return mat;
    if (mat.isMeshStandardMaterial !== true && mat.isMeshPhysicalMaterial !== true) return mat;
    if (styledSet.has(mat)) return mat;
    const baseKey = idx.keyByMat.get(mat);
    if (baseKey && style.mats[baseKey]) {
      const c = styleCloneKitMaterialV93(THREE, kit, styleKey, baseKey);
      if (c) { styledSet.add(c); return c; }
    }
    // v83/gd2/v89 이름 기반 (복제 클론의 이름은 끝에 _v93_<cls> 가 붙으므로 원본 재질에서만 매핑된다)
    if (mat.userData && mat.userData.v93Style === styleKey) return mat;
    const c2 = styleCloneNamedMaterialV93(THREE, kit, styleKey, mat);
    if (c2) { styledSet.add(c2); return c2; }
    return mat;
  }

  function applyToGroup(root) {
    if (!root || typeof root.traverse !== 'function') return 0;
    let n = 0;
    root.traverse((node) => {
      if (!node || !node.isMesh || !node.material) return;
      if (Array.isArray(node.material)) {
        for (let i = 0; i < node.material.length; i += 1) {
          const m = restyleMaterial(node.material[i]);
          if (m !== node.material[i]) { node.material[i] = m; n += 1; }
          if (rim.patch(m)) touched.add(m);
        }
      } else {
        const m = restyleMaterial(node.material);
        if (m !== node.material) { node.material = m; n += 1; }
        if (rim.patch(m)) touched.add(m);
      }
    });
    return n;
  }

  function state() {
    return {
      source: HERO_STYLE_V93_SOURCE, version: HERO_STYLE_V93_VERSION,
      cls: styleKey, ko: style.ko, tag: style.tag, modelCls: modelClassOfV93(styleKey),
      hair: { source: style.hair.source, texture: style.hair.texture, tint: style.hair.tint.slice(), roughness: style.hair.roughness },
      rim: rim.getState(), rimStats: rim.stats(),
    };
  }

  function dispose() {
    rim.dispose();
    touched.clear();
  }

  return { style: styleKey, styleDef: style, modelCls: modelClassOfV93(styleKey), mats: proxy, hairMats, rim, applyToGroup, restyleMaterial, state, dispose };
}

export default Object.freeze({
  HERO_STYLE_V93_SOURCE, HERO_STYLE_V93_VERSION, STYLE_CLASSES_V93, RIM_MARK_KEY, RIM_SHADER_V93,
  HERO_STYLES_V93, normalizeStyleClsV93, modelClassOfV93, getHeroStyleV93, getStyleHairV93, getStyleHairMatsV93,
  createHeroRimV93, createHeroStylerV93, styleCloneKitMaterialV93, styleCloneNamedMaterialV93, roleOfNamedMaterialV93,
});
