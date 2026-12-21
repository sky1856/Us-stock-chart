// darkchoco_v49_pipeline_core.js — 《다크 솔트》 다크초코 3D 엔진 v4.9 6탄
//   「모바일 UAL 7등신 경량 아틀라스 패커 · v4.9 6종 엔진 통합 파이프라인 코어」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 본편(dungeon3d.js · index.html · town_v45.js)과 v4.9 1~5탄 · 모바일 경량엔진 파일 무수정 ·
// THREE 를 인자로 주입받는(import 없음) 독립 모듈.
// Three.js r147 WebGL2 호환 · 외부 텍스처 0(입력 소스는 호출자가 주입 · 없으면 절차 생성) ·
// Math.random 없음 · DOM 전역 없음 · 결정론.
//
//  ■ ① MobileUALLitePackerV49 — createMobileUALLitePacker(THREE, opts) — 모바일 UAL 7등신 경량 텍스처 패커
//    · 데스크톱 UAL 7등신 PBR 영웅의 고해상도 텍스처 36장(핵심: 얼굴 6종×3=18장 1024² · PBR 소재 12장 512² ·
//      헤어 6장 256×512) + 천 5장 256² 을, 모바일에서도 튕기지 않는
//      **슬롯 아틀라스 3장(Albedo · Normal · Roughness-Metallic, 512² 또는 256²·4×4 16타일) +
//      공유 피부(클래스별 256²×3맵) + 공유 갑옷(256²×3맵)** 으로 압축·패킹한다.
//    · 하드캡: 전체 VRAM ≤ maxVramMB(기본 12MB, 4~12) — 밉맵 포함 바이트를 1바이트 단위로 계산하고,
//      예산을 넘으면 skinSize 256→128 → atlasSize 512→256 → armorSize 256→128 순으로 자동 축소한다(resolveLayout).
//    · 슬롯 16종(타일 순서 고정 · UAL_SLOT_IDS):
//        armor(철) · brass(금) · leather · chain · clothCrimson/Green/Indigo/Linen/Dark ·
//        hairDark/Black/Brown/White/Grey/Silver · blade
//      · 아틀라스 채널 규약(UAL_ATLAS_SEMANTICS):
//        albedo(sRGB RGBA8) · normal(Linear RGBA8 접선공간 · 플랫=128,128,255) ·
//        roughnessMetal(Linear RGBA8 · R=AO 255 · G=러프니스 · B=메탈니스 · A=255)
//        → three r147 의 roughnessMap 은 G 채널 · metalnessMap 은 B 채널을 읽으므로 그대로 호환된다.
//    · 소스는 { width, height, data: Uint8Array|Uint8ClampedArray, channels? } 또는 THREE.DataTexture/Texture.
//      · 커버 크롭(256×512 헤어는 스트레치) 후 면적 가중 박스 필터로 타일 다운샘플 · 3채널 소스는 알파 255 보충 ·
//        노멀 소스가 없는 슬롯(사슬·천·헤어·블레이드)은 알베도 휘도 소벨 기울기로 노멀을 파생(deriveNormalFromLuminance).
//      · 소스가 없는 슬롯은 결정론 절차 타일(해시 값노이즈 · 블레이드 브러시드 스틸 · 사슬 고리 · 천 직조)로 폴백.
//    · 런타임: setSource · setSources · removeSource · clearSources · resolveLayout · pack() · getResult · getSlotRect ·
//              getAtlas · stats · getState · dispose(멱등) · isDisposed.
//    · 순수 함수: computeTextureBytes · downsampleRGBA · downsampleCover · deriveNormalFromLuminance · buildRMTile ·
//                proceduralTile · ualTileRect · atlasBytesForLayout.
//
//  ■ ② MobileUALMaterialAdapterV49 — createUALMaterialAdapter(THREE, pack, opts) — 재질 어댑터 (onBeforeCompile vUv 타일 리맵)
//    · UAL 에셋 키트(kit.mats · kit.hairMats)의 MeshStandard/Physical 재질을 패킹 결과로 갈아끼운다.
//      map → albedo 아틀라스 · normalMap → normal 아틀라스 · roughnessMap/metalnessMap → roughnessMetal 아틀라스 ·
//      얼굴 재질(_face)은 공유 피부 텍스처(타일 리맵 없음).
//    · 아틀라스 타일 샘플링은 재질마다 onBeforeCompile 로 정점 셰이더 uv_vertex 뒤에
//        vUv = vUv * uV49Tile.zw + uV49Tile.xy;
//      를 주입하고 uniform vec4 uV49Tile 을 공유한다(추가 드로우콜 0 · 추가 텍스처 0 · 재질별 1 uniform).
//    · 런타임: adaptMaterial(material, slotId) · adaptKit(kit, { faceKey? }) · restoreMaterial · getBinding ·
//              getSlotUV · restoreAll()/dispose()(원래 onBeforeCompile·customProgramCacheKey·맵·normalScale 복원 · 멱등).
//    · 순수 함수: injectUalLiteVertex · materialSlotFor.
//
//  ■ ③ DarkChocoV49Pipeline — createDarkChocoV49(THREE, { tier: 'desktop'|'mobile', modules?, ... }) — 통합 오케스트레이터
//    · v4.9 6종 모듈(1탄 지형 스플래팅/라이트 풀/천 · 2탄 물거품/마법진/발IK · 3탄 파괴/리플·번개/투사체 스윕 ·
//      4탄 포그오브워/전투 데칼/ORCA 군집 · 5탄 무기 인챈트/접지AO/시네마틱 · 모바일 경량엔진)을
//      한 번의 호출로 초기화하고, update(dt, ctx) 로 전 시스템을 순서대로 돌리고, dispose() 로 일괄 해제한다.
//    · 모듈 주입: opts.modules (스테이지 id · part1~5/mobile 별칭 · MODULE_ID 로 찾거나 배열에서 MODULE_ID 매칭) 또는
//      registerV49Module(namespace) 사전 등록. 바인딩이 없으면 그 스테이지는 pendingModules 로 보고하고 건너뛴다.
//    · 티어(V49_TIERS):
//        desktop — 1~5탄 스테이지 활성 · 모바일 스테이지 비활성 · UAL 원본(전체)
//        mobile  — 6개 스테이지 전부 활성 + 스테이지별 모바일 경량 옵션(MOBILE_STAGE_OVERRIDES: 라이트 풀 4 ·
//                  파괴 파편 96/소품 16 · 포그 64² · 데칼 48/48² · 군집 32/이웃 4 · 접지AO 48 · 리플 18m · 스윕 48/8 ·
//                  텍스처 예산 96MB · LOD 35콜/65k) + UAL 은 MobileUALLitePackerV49 경량 아틀라스(≤12MB).
//    · 19개 기본 팩토리 중 17개는 기본 옵션으로 생성되고, createClothChainV49(anchor 필요)·createFootIK(bones 필요)은
//      stageOptions 로 옵션을 주면 활성화된다(없으면 options_required 로 건너뜀).
//    · 프레임: update(dt≤0.25) → 시네마틱 디렉터가 활성화면 게임 dt 에 timeScale(0.25~1.0) 적용(cinematic 자체는 실시간 dt),
//      서브시스템별 (메서드 · 인자 목록) 스펙으로 호출하며, 한 서브시스템이 실패해도 나머지는 계속 실행하고 errors 로 보고.
//    · 1회 호출로 6개를 다 붙이기: registerV49Module(P1..P5, PM) 후 createDarkChocoV49(THREE, { tier:'mobile' })
//      또는 createDarkChocoV49(THREE, { tier:'desktop', modules:{ part1, ... } }) · 나중에 bindModule(stageId, ns).
//    · 런타임: update · getSystem · listSystems · getStageInfo · setStageEnabled · bindModule · registerSystem ·
//              packUAL(sources, packOpts) · getUALAdapter · getStats · getState · dispose(멱등 · 역순).
//
//  · 생성 옵션은 전부 fail-closed(알 수 없는 키 · 타입 · 범위 밖 → 예외), 런타임 입력은 무시/클램프(예외 없음).
//  · 검증: qa/test_darkchoco_v49_part6.js (Node · 실제 r147 three.min.js) · qa/lint_modules.py
//          qa/v49_part6_preview.html + qa/smoke_darkchoco_v49_part6.py (Playwright WebGL2 1920×1080 실렌더 시트)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_v49_pipeline_core';
export const MODULE_VERSION = '49.0.0';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const round3 = (v) => Math.round(v * 1000) / 1000;

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o)) deepFreeze(o[k]);
  }
  return o;
}

/* ════════════════════════════════════════════════════════════════════════
   공용 검증 · 유틸
   ════════════════════════════════════════════════════════════════════════ */
function assertOptionKeys(input, allowed, label) {
  if (input === undefined) return {};
  if (!isPlainObject(input)) throw new TypeError(label + ': 옵션은 객체여야 합니다');
  for (const k of Object.keys(input)) {
    if (allowed.indexOf(k) < 0) throw new TypeError(label + ': 알 수 없는 옵션 ' + k);
  }
  return input;
}
function assertThree(THREE, ctors, consts, label) {
  if (!THREE || typeof THREE !== 'object') throw new TypeError(label + ': THREE (Three.js r147) 를 주입해야 합니다');
  for (const k of ctors) if (typeof THREE[k] !== 'function') throw new TypeError(label + ': THREE.' + k + ' 생성자가 필요합니다');
  for (const k of consts) if (THREE[k] === undefined) throw new TypeError(label + ': THREE.' + k + ' 상수가 필요합니다');
}
function readNumRange(v, range, name, label) {
  if (!isFiniteNum(v)) throw new TypeError(label + ': ' + name + ' 는 유한한 수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readIntRange(v, range, name, label) {
  if (!isInt(v)) throw new TypeError(label + ': ' + name + ' 는 정수여야 합니다');
  if (v < range[0] || v > range[1]) throw new RangeError(label + ': ' + name + ' 범위 ' + range[0] + '~' + range[1]);
  return v;
}
function readBool(v, name, label) {
  if (typeof v !== 'boolean') throw new TypeError(label + ': ' + name + ' 는 boolean 이어야 합니다');
  return v;
}
/** 결정론 해시 [0,1) — 정수 좌표 + 시드. */
function hash2i(x, y, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/* ════════════════════════════════════════════════════════════════════════
   ① UAL 데스크톱 소스 매니페스트 · 경량 슬롯 규격
   ════════════════════════════════════════════════════════════════════════ */
export const UAL_FACE_KEYS = Object.freeze(['warrior', 'archer', 'mage', 'warrior_veteran', 'archer_veteran', 'mage_elder']);
export const UAL_CLASS_FACE_KEYS = Object.freeze(['warrior', 'archer', 'mage']);
export const UAL_HAIR_KEYS = Object.freeze(['dark', 'black', 'brown', 'white', 'grey', 'silver']);

const FACE_MAPS = Object.freeze([
  Object.freeze({ suffix: '_face', map: 'albedo' }),
  Object.freeze({ suffix: '_face_nor', map: 'normal' }),
  Object.freeze({ suffix: '_face_rough', map: 'roughness' }),
]);
const PBR_FILES = Object.freeze([
  Object.freeze({ key: 'iron_diff', map: 'albedo', slot: 'armor', w: 512, h: 512 }),
  Object.freeze({ key: 'iron_nor', map: 'normal', slot: 'armor', w: 512, h: 512 }),
  Object.freeze({ key: 'iron_rough', map: 'roughness', slot: 'armor', w: 512, h: 512 }),
  Object.freeze({ key: 'iron_metal', map: 'metalness', slot: 'armor', w: 512, h: 512 }),
  Object.freeze({ key: 'gold_diff', map: 'albedo', slot: 'brass', w: 512, h: 512 }),
  Object.freeze({ key: 'gold_nor', map: 'normal', slot: 'brass', w: 512, h: 512 }),
  Object.freeze({ key: 'gold_rough', map: 'roughness', slot: 'brass', w: 512, h: 512 }),
  Object.freeze({ key: 'gold_metal', map: 'metalness', slot: 'brass', w: 512, h: 512 }),
  Object.freeze({ key: 'leather_diff', map: 'albedo', slot: 'leather', w: 512, h: 512 }),
  Object.freeze({ key: 'leather_nor', map: 'normal', slot: 'leather', w: 512, h: 512 }),
  Object.freeze({ key: 'leather_rough', map: 'roughness', slot: 'leather', w: 512, h: 512 }),
  Object.freeze({ key: 'chainmail', map: 'albedo', slot: 'chain', w: 256, h: 256 }),
]);
const CLOTH_FILES = Object.freeze([
  Object.freeze({ key: 'cloth_crimson', slot: 'clothCrimson', w: 256, h: 256 }),
  Object.freeze({ key: 'cloth_green', slot: 'clothGreen', w: 256, h: 256 }),
  Object.freeze({ key: 'cloth_indigo', slot: 'clothIndigo', w: 256, h: 256 }),
  Object.freeze({ key: 'cloth_linen', slot: 'clothLinen', w: 256, h: 256 }),
  Object.freeze({ key: 'cloth_dark', slot: 'clothDark', w: 256, h: 256 }),
]);

function buildDesktopManifest() {
  const core = [];
  for (const fk of UAL_FACE_KEYS) {
    for (const fm of FACE_MAPS) {
      core.push(Object.freeze({ key: fk + fm.suffix, kind: 'face', faceKey: fk, map: fm.map, width: 1024, height: 1024 }));
    }
  }
  for (const hn of UAL_HAIR_KEYS) {
    core.push(Object.freeze({ key: 'hair_' + hn, kind: 'hair', slot: 'hair' + hn.charAt(0).toUpperCase() + hn.slice(1), map: 'albedo', width: 256, height: 512 }));
  }
  for (const pf of PBR_FILES) {
    core.push(Object.freeze({ key: pf.key, kind: 'material', slot: pf.slot, map: pf.map, width: pf.w, height: pf.h }));
  }
  const extra = [];
  for (const cf of CLOTH_FILES) {
    extra.push(Object.freeze({ key: cf.key, kind: 'cloth', slot: cf.slot, map: 'albedo', width: cf.w, height: cf.h }));
  }
  return { core: Object.freeze(core), extra: Object.freeze(extra) };
}
const _manifest = buildDesktopManifest();
/** 핵심 36장: 얼굴 18(1024²) + 헤어 6(256×512) + PBR 소재 12(512²×11 · 256²×1). */
export const UAL_DESKTOP_CORE_MANIFEST = _manifest.core;
/** 천 5장(256²) — 합치면 실제 UAL 팩 41장. */
export const UAL_DESKTOP_EXTRA_MANIFEST = _manifest.extra;
export const UAL_DESKTOP_MANIFEST = Object.freeze(UAL_DESKTOP_CORE_MANIFEST.concat(UAL_DESKTOP_EXTRA_MANIFEST));
export const UAL_DESKTOP_CORE_COUNT = UAL_DESKTOP_CORE_MANIFEST.length;
export const UAL_DESKTOP_ALL_COUNT = UAL_DESKTOP_MANIFEST.length;

/** 경량 아틀라스 슬롯 16종(4×4 타일 · 이 순서가 고정 인덱스). */
export const UAL_SLOT_IDS = Object.freeze([
  'armor', 'brass', 'leather', 'chain',
  'clothCrimson', 'clothGreen', 'clothIndigo', 'clothLinen',
  'clothDark', 'hairDark', 'hairBlack', 'hairBrown',
  'hairWhite', 'hairGrey', 'hairSilver', 'blade',
]);
export const UAL_ATLAS_NAMES = Object.freeze(['albedo', 'normal', 'roughnessMetal']);
export const UAL_ATLAS_SEMANTICS = Object.freeze({
  albedo: 'sRGB RGBA8 — 타일별 알베도(+헤어 알파)',
  normal: 'Linear RGBA8 — 접선공간 노멀 (플랫 = 128,128,255)',
  roughnessMetal: 'Linear RGBA8 — R=AO(255) · G=러프니스 · B=메탈니스 · A=255 (three roughnessMap=G · metalnessMap=B)',
});

/** 슬롯별 소스 키 · 폴백 값. fit: 'cover'(정사각 크롭) | 'stretch'(종횡비 무시 — 256×512 헤어 전체 보존). */
export const UAL_SLOT_SOURCES = Object.freeze({
  armor: Object.freeze({ labelKo: '강철 갑옷', albedo: 'iron_diff', normal: 'iron_nor', roughness: 'iron_rough', metal: 'iron_metal', fit: 'cover', roughFallback: 0.86, metalFallback: 1.0 }),
  brass: Object.freeze({ labelKo: '황금 장식', albedo: 'gold_diff', normal: 'gold_nor', roughness: 'gold_rough', metal: 'gold_metal', fit: 'cover', roughFallback: 0.68, metalFallback: 1.0 }),
  leather: Object.freeze({ labelKo: '가죽', albedo: 'leather_diff', normal: 'leather_nor', roughness: 'leather_rough', metal: null, fit: 'cover', roughFallback: 1.0, metalFallback: 0.0 }),
  chain: Object.freeze({ labelKo: '사슬 갑옷', albedo: 'chainmail', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.58, metalFallback: 0.85 }),
  clothCrimson: Object.freeze({ labelKo: '진홍 천', albedo: 'cloth_crimson', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.95, metalFallback: 0.0 }),
  clothGreen: Object.freeze({ labelKo: '초록 천', albedo: 'cloth_green', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.95, metalFallback: 0.0 }),
  clothIndigo: Object.freeze({ labelKo: '남색 천', albedo: 'cloth_indigo', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.93, metalFallback: 0.0 }),
  clothLinen: Object.freeze({ labelKo: '린넨 천', albedo: 'cloth_linen', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.95, metalFallback: 0.0 }),
  clothDark: Object.freeze({ labelKo: '검은 천', albedo: 'cloth_dark', normal: null, roughness: null, metal: null, fit: 'cover', roughFallback: 0.95, metalFallback: 0.0 }),
  hairDark: Object.freeze({ labelKo: '짙은 갈색 머리', albedo: 'hair_dark', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  hairBlack: Object.freeze({ labelKo: '흑발', albedo: 'hair_black', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  hairBrown: Object.freeze({ labelKo: '밤색 머리', albedo: 'hair_brown', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  hairWhite: Object.freeze({ labelKo: '백발', albedo: 'hair_white', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  hairGrey: Object.freeze({ labelKo: '회발', albedo: 'hair_grey', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  hairSilver: Object.freeze({ labelKo: '은발', albedo: 'hair_silver', normal: null, roughness: null, metal: null, fit: 'stretch', alpha: true, roughFallback: 0.42, metalFallback: 0.05 }),
  blade: Object.freeze({ labelKo: '강철 칼날(절차)', albedo: null, normal: null, roughness: null, metal: null, fit: 'cover', procedural: true, roughFallback: 0.28, metalFallback: 1.0 }),
});
export const UAL_SLOT_GRID = 4;
export const UAL_SLOT_COUNT = UAL_SLOT_IDS.length;

/** 슬롯 → 재질 키 매핑(UAL 에셋 키트 kit.mats · kit.hairMats). */
export const UAL_MATERIAL_SLOT_MAP = Object.freeze({
  steel: 'armor', steelPlain: 'armor', steelEdge: 'armor', blade: 'blade',
  silver: 'brass', brass: 'brass', runeGold: 'brass',
  leather: 'leather', leatherDark: 'leather', leatherGreen: 'leather', wood: 'leather', woodDark: 'leather',
  clothCrimson: 'clothCrimson', clothGreen: 'clothGreen', clothIndigo: 'clothIndigo', clothLinen: 'clothLinen', clothDark: 'clothDark',
  chain: 'chain', body: 'chain',
});

const CAP = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** 재질 키 → 슬롯 id (또는 'skin:<faceKey>' · 모르면 null). 순수. */
export function materialSlotFor(materialKey) {
  if (typeof materialKey !== 'string' || !materialKey) return null;
  if (materialKey.slice(-5) === '_face') {
    const cls = materialKey.slice(0, -5);
    if (UAL_FACE_KEYS.indexOf(cls) >= 0) return 'skin:' + cls;
    return null;
  }
  if (hasOwn(UAL_MATERIAL_SLOT_MAP, materialKey)) return UAL_MATERIAL_SLOT_MAP[materialKey];
  for (const suf of ['_cut', '_solid', '_wisp']) {
    if (materialKey.length > suf.length && materialKey.slice(-suf.length) === suf) {
      const hn = materialKey.slice(0, -suf.length);
      if (UAL_HAIR_KEYS.indexOf(hn) >= 0) return 'hair' + CAP(hn);
    }
  }
  return null;
}

/* ════════════════════════════════════════════════════════════════════════
   텍스처 바이트 · 다운샘플 · 노멀 파생 · 절차 타일 (순수 함수 · THREE 비의존)
   ════════════════════════════════════════════════════════════════════════ */
/** 밉맵 포함 텍스처 바이트(정확한 1바이트 단위). */
export function computeTextureBytes(width, height, channels = 4, bytesPerChannel = 1, mipmapped = false) {
  if (!isInt(width) || width <= 0 || width > 16384) throw new RangeError('computeTextureBytes: width 1~16384 정수');
  if (!isInt(height) || height <= 0 || height > 16384) throw new RangeError('computeTextureBytes: height 1~16384 정수');
  if (!isInt(channels) || channels < 1 || channels > 4) throw new RangeError('computeTextureBytes: channels 1~4 정수');
  if (!isFiniteNum(bytesPerChannel) || bytesPerChannel <= 0) throw new TypeError('computeTextureBytes: bytesPerChannel 양수');
  if (typeof mipmapped !== 'boolean') throw new TypeError('computeTextureBytes: mipmapped boolean');
  const bpp = channels * bytesPerChannel;
  if (!mipmapped) return Math.round(width * height * bpp);
  let total = 0;
  let w = width;
  let h = height;
  for (;;) {
    total += w * h * bpp;
    if (w === 1 && h === 1) break;
    w = Math.max(1, w >> 1);
    h = Math.max(1, h >> 1);
  }
  return Math.round(total);
}

function validateRaster(src, sw, sh, channels, name) {
  if (!src || (src.data === undefined && src.length === undefined)) throw new TypeError(name + ': 픽셀 데이터가 필요합니다');
  if (!isInt(sw) || sw <= 0 || !isInt(sh) || sh <= 0) throw new RangeError(name + ': width/height 양의 정수');
  const ch = channels === undefined ? 4 : channels;
  if (!isInt(ch) || ch < 1 || ch > 4) throw new RangeError(name + ': channels 1~4');
  const data = src.data !== undefined ? src.data : src;
  if (!(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray)) throw new TypeError(name + ': data 는 Uint8Array/Uint8ClampedArray');
  if (data.length < sw * sh * ch) throw new RangeError(name + ': data 길이 부족 (' + data.length + ' < ' + (sw * sh * ch) + ')');
  return { data, ch };
}

/**
 * 면적 가중 박스 필터 다운샘플 — 임의의 정수/비정수 배율 · 출력은 항상 RGBA8.
 * out 이 주어지면 그 버퍼에 기록(길이 dw*dh*4 이상).
 */
export function downsampleRGBA(src, sw, sh, dw, dh, channels = 4, out = null) {
  const v = validateRaster(src, sw, sh, channels, 'downsampleRGBA');
  if (!isInt(dw) || dw <= 0 || !isInt(dh) || dh <= 0) throw new RangeError('downsampleRGBA: dw/dh 양의 정수');
  const dst = out || new Uint8Array(dw * dh * 4);
  if (dst.length < dw * dh * 4) throw new RangeError('downsampleRGBA: out 버퍼 길이 부족');
  const s = v.data;
  const ch = v.ch;
  const scaleX = sw / dw;
  const scaleY = sh / dh;
  for (let dy = 0; dy < dh; dy += 1) {
    const y0 = dy * scaleY;
    const y1 = y0 + scaleY;
    const iy0 = Math.floor(y0);
    const iy1 = Math.min(sh, Math.ceil(y1));
    for (let dx = 0; dx < dw; dx += 1) {
      const x0 = dx * scaleX;
      const x1 = x0 + scaleX;
      const ix0 = Math.floor(x0);
      const ix1 = Math.min(sw, Math.ceil(x1));
      let r = 0; let g = 0; let b = 0; let a = 0; let wsum = 0;
      for (let sy = iy0; sy < iy1; sy += 1) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        if (wy <= 0) continue;
        for (let sx = ix0; sx < ix1; sx += 1) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
          if (wx <= 0) continue;
          const wgt = wx * wy;
          const i = (sy * sw + sx) * ch;
          r += s[i] * wgt; g += s[i + 1] * wgt; b += s[i + 2] * wgt;
          if (ch > 3) a += s[i + 3] * wgt;
          wsum += wgt;
        }
      }
      const o = (dy * dw + dx) * 4;
      if (wsum > 0) {
        dst[o] = Math.round(r / wsum);
        dst[o + 1] = Math.round(g / wsum);
        dst[o + 2] = Math.round(b / wsum);
        dst[o + 3] = ch > 3 ? Math.round(a / wsum) : 255;
      } else {
        dst[o] = 0; dst[o + 1] = 0; dst[o + 2] = 0; dst[o + 3] = 255;
      }
    }
  }
  return dst;
}

/**
 * cover = 중앙 정사각 크롭 후 다운샘플 · stretch = 전체 이미지를 정사각 타일로 다운샘플.
 * 출력은 RGBA8 (size×size×4).
 */
export function downsampleCover(src, sw, sh, size, fit = 'cover', channels = 4) {
  if (!isInt(size) || size <= 0) throw new RangeError('downsampleCover: size 양의 정수');
  if (fit !== 'cover' && fit !== 'stretch') throw new RangeError('downsampleCover: fit 은 cover|stretch');
  const v = validateRaster(src, sw, sh, channels, 'downsampleCover');
  const s = v.data;
  const ch = v.ch;
  const dst = new Uint8Array(size * size * 4);
  const side = Math.min(sw, sh);
  const ox = fit === 'cover' ? Math.floor((sw - side) / 2) : 0;
  const oy = fit === 'cover' ? Math.floor((sh - side) / 2) : 0;
  const regW = fit === 'cover' ? side : sw;
  const regH = fit === 'cover' ? side : sh;
  const scaleX = regW / size;
  const scaleY = regH / size;
  for (let dy = 0; dy < size; dy += 1) {
    const y0 = oy + dy * scaleY;
    const y1 = y0 + scaleY;
    const iy0 = Math.floor(y0);
    const iy1 = Math.min(sh, Math.ceil(y1));
    for (let dx = 0; dx < size; dx += 1) {
      const x0 = ox + dx * scaleX;
      const x1 = x0 + scaleX;
      const ix0 = Math.floor(x0);
      const ix1 = Math.min(sw, Math.ceil(x1));
      let r = 0; let g = 0; let b = 0; let a = 0; let wsum = 0;
      for (let sy = iy0; sy < iy1; sy += 1) {
        const wy = Math.min(sy + 1, y1) - Math.max(sy, y0);
        if (wy <= 0) continue;
        for (let sx = ix0; sx < ix1; sx += 1) {
          const wx = Math.min(sx + 1, x1) - Math.max(sx, x0);
          if (wx <= 0) continue;
          const wgt = wx * wy;
          const i = (sy * sw + sx) * ch;
          r += s[i] * wgt; g += s[i + 1] * wgt; b += s[i + 2] * wgt;
          if (ch > 3) a += s[i + 3] * wgt;
          wsum += wgt;
        }
      }
      const o = (dy * size + dx) * 4;
      if (wsum > 0) {
        dst[o] = Math.round(r / wsum);
        dst[o + 1] = Math.round(g / wsum);
        dst[o + 2] = Math.round(b / wsum);
        dst[o + 3] = ch > 3 ? Math.round(a / wsum) : 255;
      } else {
        dst[o + 3] = 255;
      }
    }
  }
  return dst;
}

/** 흑백 소스(러프니스 · 메탈니스 맵)를 타일 크기 grayscale(RGBA · 모든 채널 동일)로 다운샘플. */
function downsampleGrayTile(src, sw, sh, size, fit, channels) {
  const rgba = downsampleCover(src, sw, sh, size, fit, channels);
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const o = i * 4;
    const g = rgba[o];
    out[o] = g; out[o + 1] = g; out[o + 2] = g; out[o + 3] = 255;
  }
  return out;
}

/** 알베도 타일의 휘도 소벨 기울기로 접선공간 노멀 타일을 파생한다(결정론 · 외부 노멀 없는 슬롯용). */
export function deriveNormalFromLuminance(rgba, w, h, strength = 1) {
  if (!rgba || rgba.length < w * h * 4) throw new RangeError('deriveNormalFromLuminance: rgba 길이 부족');
  if (!isFiniteNum(strength) || strength < 0) throw new RangeError('deriveNormalFromLuminance: strength ≥ 0');
  const out = new Uint8Array(w * h * 4);
  const lum = (x, y) => {
    const xx = x < 0 ? 0 : (x >= w ? w - 1 : x);
    const yy = y < 0 ? 0 : (y >= h ? h - 1 : y);
    const i = (yy * w + xx) * 4;
    return (0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]) / 255;
  };
  const k = strength * 2.4;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = (lum(x + 1, y - 1) + 2 * lum(x + 1, y) + lum(x + 1, y + 1)) - (lum(x - 1, y - 1) + 2 * lum(x - 1, y) + lum(x - 1, y + 1));
      const dy = (lum(x - 1, y + 1) + 2 * lum(x, y + 1) + lum(x + 1, y + 1)) - (lum(x - 1, y - 1) + 2 * lum(x, y - 1) + lum(x + 1, y - 1));
      let nx = -dx * k;
      let ny = -dy * k;
      let nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv; ny *= inv; nz *= inv;
      const o = (y * w + x) * 4;
      out[o] = Math.round(clamp(nx * 0.5 + 0.5, 0, 1) * 255);
      out[o + 1] = Math.round(clamp(ny * 0.5 + 0.5, 0, 1) * 255);
      out[o + 2] = Math.round(clamp(nz * 0.5 + 0.5, 0, 1) * 255);
      out[o + 3] = 255;
    }
  }
  return out;
}

/** 상수 roughness / metalness 로 Roughness-Metallic 타일 생성 (R=AO 255 · G=rough · B=metal · A=255). */
export function buildRMTile(size, rough, metal, roughTile = null, metalTile = null) {
  if (!isInt(size) || size <= 0) throw new RangeError('buildRMTile: size 양의 정수');
  const r = clamp(isFiniteNum(rough) ? rough : 0.8, 0, 1);
  const m = clamp(isFiniteNum(metal) ? metal : 0, 0, 1);
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const o = i * 4;
    const g = roughTile ? clamp(roughTile[o] / 255, 0, 1) : r;
    const b = metalTile ? clamp(metalTile[o] / 255, 0, 1) : m;
    out[o] = 255;
    out[o + 1] = Math.round(g * 255);
    out[o + 2] = Math.round(b * 255);
    out[o + 3] = 255;
  }
  return out;
}

const PROC_BASE = Object.freeze({
  armor: [118, 126, 138], brass: [190, 148, 70], leather: [122, 86, 56], chain: [130, 136, 146],
  clothCrimson: [128, 32, 38], clothGreen: [62, 92, 54], clothIndigo: [46, 54, 104], clothLinen: [178, 166, 138], clothDark: [42, 44, 50],
  hairDark: [48, 34, 26], hairBlack: [22, 20, 20], hairBrown: [80, 54, 34], hairWhite: [218, 214, 206],
  hairGrey: [130, 130, 132], hairSilver: [192, 198, 206], blade: [202, 210, 222],
});

/** 소스가 없을 때의 결정론 절차 알베도 타일(해시 값노이즈 · 블레이드 브러시드 스틸 · 사슬 고리 · 천 직조). */
export function proceduralTile(slotId, size, seed = 17) {
  if (UAL_SLOT_IDS.indexOf(slotId) < 0) throw new RangeError('proceduralTile: 알 수 없는 슬롯 ' + slotId);
  if (!isInt(size) || size <= 0) throw new RangeError('proceduralTile: size 양의 정수');
  if (!isInt(seed)) throw new TypeError('proceduralTile: seed 정수');
  const base = PROC_BASE[slotId];
  const out = new Uint8Array(size * size * 4);
  const kind = slotId.indexOf('cloth') === 0 ? 'cloth'
    : slotId.indexOf('hair') === 0 ? 'hair'
      : (slotId === 'blade' || slotId === 'armor' || slotId === 'brass') ? 'metal'
        : (slotId === 'chain') ? 'chain' : 'grain';
  const s1 = seed + slotId.length * 31;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const n1 = hash2i(x, y, s1) - 0.5;
      let k = 1;
      let a = 255;
      if (kind === 'metal') {
        const brush = hash2i(x >> 2, y, s1 + 7) - 0.5;
        const band = Math.sin((y / size) * Math.PI * 6 + hash2i(0, y >> 3, s1 + 3) * 2.2) * 0.035;
        k = 1 + n1 * 0.07 + brush * 0.12 + band;
        if (slotId === 'blade') {
          const edge = Math.abs((x / size) - 0.5) * 2;
          k = 1.06 - edge * 0.22 + brush * 0.16 + band * 0.7;
        }
      } else if (kind === 'chain') {
        const cx = (x % 8) - 3.5;
        const cy = (y % 8) - 3.5;
        const ring = Math.sqrt(cx * cx + cy * cy);
        const shift = ((y >> 3) & 1) * 4;
        const cx2 = ((x + shift) % 8) - 3.5;
        const ring2 = Math.sqrt(cx2 * cx2 + cy * cy);
        const r = Math.min(Math.abs(ring - 2.6), Math.abs(ring2 - 2.6));
        k = r < 0.8 ? 1.22 : (r < 1.5 ? 1.05 : 0.72);
        k += n1 * 0.1;
      } else if (kind === 'cloth') {
        const weave = ((x >> 1) + (y >> 1)) % 2 === 0 ? 1.05 : 0.95;
        k = weave + n1 * 0.08 + (hash2i(x >> 3, y >> 3, s1 + 11) - 0.5) * 0.06;
      } else if (kind === 'hair') {
        const strand = hash2i(x >> 1, y >> 4, s1 + 5);
        k = 0.72 + strand * 0.55 + n1 * 0.06;
        a = 255;
      } else {
        k = 1 + n1 * 0.16 + (hash2i(x >> 2, y >> 2, s1 + 13) - 0.5) * 0.1;
      }
      const o = (y * size + x) * 4;
      out[o] = Math.round(clamp(base[0] * k, 0, 255));
      out[o + 1] = Math.round(clamp(base[1] * k, 0, 255));
      out[o + 2] = Math.round(clamp(base[2] * k, 0, 255));
      out[o + 3] = a;
    }
  }
  return out;
}

/** 슬롯 인덱스 → 아틀라스 타일 사각형(픽셀 x,y,tile · UV u0,v0,u1,v1). DataTexture 행 0 = v 0(하단). */
export function ualTileRect(index, atlasSize, grid = UAL_SLOT_GRID) {
  if (!isInt(index) || index < 0 || index >= grid * grid) throw new RangeError('ualTileRect: index 0~' + (grid * grid - 1));
  if (!isInt(atlasSize) || atlasSize <= 0 || atlasSize % grid !== 0) throw new RangeError('ualTileRect: atlasSize 는 grid 로 나누어져야 합니다');
  const tile = atlasSize / grid;
  const col = index % grid;
  const row = Math.floor(index / grid);
  return Object.freeze({
    index, col, row, tile,
    x: col * tile, y: row * tile,
    u0: col / grid, v0: row / grid, u1: (col + 1) / grid, v1: (row + 1) / grid,
  });
}

/** 패킹 레이아웃의 총 바이트(아틀라스 3장 + 공유 피부 faceCount×3 + 공유 갑옷 3). 순수. */
export function ualLiteBytes(atlasSize, skinSize, armorSize, faceCount, mipmapped = true) {
  const atlas = 3 * computeTextureBytes(atlasSize, atlasSize, 4, 1, mipmapped);
  const skin = faceCount * 3 * computeTextureBytes(skinSize, skinSize, 4, 1, mipmapped);
  const armor = 3 * computeTextureBytes(armorSize, armorSize, 4, 1, mipmapped);
  return { atlas, skin, armor, total: atlas + skin + armor };
}

export function formatBytes(n) {
  if (!isFiniteNum(n)) return '—';
  if (n >= 1048576) return (n / 1048576).toFixed(2) + ' MB';
  if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
  return Math.round(n) + ' B';
}

/* ════════════════════════════════════════════════════════════════════════
   옵션 · 상수
   ════════════════════════════════════════════════════════════════════════ */
export const UAL_PACK_DEFAULTS = Object.freeze({
  atlasSize: 512, skinSize: 256, armorSize: 256, maxVramMB: 12,
  mipmapped: true, normalStrength: 1, faceKeys: UAL_CLASS_FACE_KEYS, allowProcedural: true,
});
export const UAL_PACK_RANGES = Object.freeze({
  atlasSize: Object.freeze([256, 512]),
  skinSize: Object.freeze([128, 256]),
  armorSize: Object.freeze([128, 256]),
  maxVramMB: Object.freeze([4, 12]),
  normalStrength: Object.freeze([0, 2]),
});
const UAL_PACK_OPT_KEYS = Object.freeze([
  'atlasSize', 'skinSize', 'armorSize', 'maxVramMB', 'mipmapped', 'normalStrength', 'faceKeys', 'allowProcedural',
]);

function isPOT(v) { return isInt(v) && v > 0 && (v & (v - 1)) === 0; }

export function normalizeUalPackOptions(opts) {
  const label = 'createMobileUALLitePacker';
  const input = assertOptionKeys(opts, UAL_PACK_OPT_KEYS, label);
  const out = Object.assign({}, UAL_PACK_DEFAULTS);
  if (hasOwn(input, 'atlasSize')) {
    const v = readIntRange(input.atlasSize, UAL_PACK_RANGES.atlasSize, 'atlasSize', label);
    if (!isPOT(v)) throw new RangeError(label + ': atlasSize 는 256 또는 512(2의 거듭제곱)');
    out.atlasSize = v;
  }
  if (hasOwn(input, 'skinSize')) {
    const v = readIntRange(input.skinSize, UAL_PACK_RANGES.skinSize, 'skinSize', label);
    if (!isPOT(v)) throw new RangeError(label + ': skinSize 는 128 또는 256');
    out.skinSize = v;
  }
  if (hasOwn(input, 'armorSize')) {
    const v = readIntRange(input.armorSize, UAL_PACK_RANGES.armorSize, 'armorSize', label);
    if (!isPOT(v)) throw new RangeError(label + ': armorSize 는 128 또는 256');
    out.armorSize = v;
  }
  if (hasOwn(input, 'maxVramMB')) out.maxVramMB = readNumRange(input.maxVramMB, UAL_PACK_RANGES.maxVramMB, 'maxVramMB', label);
  if (hasOwn(input, 'mipmapped')) out.mipmapped = readBool(input.mipmapped, 'mipmapped', label);
  if (hasOwn(input, 'normalStrength')) out.normalStrength = readNumRange(input.normalStrength, UAL_PACK_RANGES.normalStrength, 'normalStrength', label);
  if (hasOwn(input, 'allowProcedural')) out.allowProcedural = readBool(input.allowProcedural, 'allowProcedural', label);
  if (hasOwn(input, 'faceKeys')) {
    if (!Array.isArray(input.faceKeys) || !input.faceKeys.length) throw new TypeError(label + ': faceKeys 는 비어 있지 않은 배열');
    const seen = [];
    for (const fk of input.faceKeys) {
      if (typeof fk !== 'string' || UAL_FACE_KEYS.indexOf(fk) < 0) throw new RangeError(label + ': 알 수 없는 faceKey ' + String(fk));
      if (seen.indexOf(fk) < 0) seen.push(fk);
    }
    out.faceKeys = Object.freeze(seen);
  }
  return Object.freeze(out);
}

export const ADAPTER_DEFAULTS = Object.freeze({ normalScale: 1, hairAlphaTest: 0.16 });
export const ADAPTER_RANGES = Object.freeze({ normalScale: Object.freeze([0, 3]), hairAlphaTest: Object.freeze([0, 0.95]) });
const ADAPTER_OPT_KEYS = Object.freeze(['normalScale', 'hairAlphaTest']);

export function normalizeAdapterOptions(opts) {
  const label = 'createUALMaterialAdapter';
  const input = assertOptionKeys(opts, ADAPTER_OPT_KEYS, label);
  const out = Object.assign({}, ADAPTER_DEFAULTS);
  if (hasOwn(input, 'normalScale')) out.normalScale = readNumRange(input.normalScale, ADAPTER_RANGES.normalScale, 'normalScale', label);
  if (hasOwn(input, 'hairAlphaTest')) out.hairAlphaTest = readNumRange(input.hairAlphaTest, ADAPTER_RANGES.hairAlphaTest, 'hairAlphaTest', label);
  return Object.freeze(out);
}

/* ════════════════════════════════════════════════════════════════════════
   ① MobileUALLitePackerV49 — 텍스처 패커
   ════════════════════════════════════════════════════════════════════════ */
function normalizeSource(src, key) {
  let s = src;
  if (s && s.isTexture) s = s.image;
  if (!s || typeof s !== 'object') throw new TypeError('setSource(' + key + '): { width, height, data } 또는 THREE.Texture 가 필요합니다');
  const width = s.width;
  const height = s.height;
  if (!isInt(width) || width <= 0 || !isInt(height) || height <= 0) throw new RangeError('setSource(' + key + '): width/height 양의 정수');
  const data = s.data;
  if (!(data instanceof Uint8Array) && !(data instanceof Uint8ClampedArray)) throw new TypeError('setSource(' + key + '): data 는 Uint8Array/Uint8ClampedArray');
  let channels = s.channels;
  if (channels === undefined) {
    if (data.length === width * height * 4) channels = 4;
    else if (data.length === width * height * 3) channels = 3;
    else if (data.length === width * height) channels = 1;
    else throw new RangeError('setSource(' + key + '): data 길이가 width×height×{1,3,4} 와 맞지 않습니다');
  }
  if (!isInt(channels) || channels < 1 || channels > 4) throw new RangeError('setSource(' + key + '): channels 1~4');
  if (data.length < width * height * channels) throw new RangeError('setSource(' + key + '): data 길이 부족');
  return { width, height, data, channels };
}

function makeDataTexture(THREE, data, w, h, srgb, mipmapped, name) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.name = name;
  tex.flipY = false;
  tex.generateMipmaps = !!mipmapped;
  tex.minFilter = mipmapped ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (srgb) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
    else tex.encoding = THREE.sRGBEncoding;
  }
  tex.needsUpdate = true;
  return tex;
}

function blitTile(atlas, atlasSize, tileX, tileY, tileSize, tile) {
  for (let y = 0; y < tileSize; y += 1) {
    const srcOff = y * tileSize * 4;
    const dstOff = ((tileY + y) * atlasSize + tileX) * 4;
    atlas.set(tile.subarray(srcOff, srcOff + tileSize * 4), dstOff);
  }
}

function downsampleToSize(v, dw, dh) {
  return downsampleRGBA(v.data, v.width, v.height, dw, dh, v.channels);
}

function downsampleTileFromSource(v, tile, fit) {
  if (v.width === tile && v.height === tile) {
    // 그대로 복사하되 RGBA 로 정규화
    const out = new Uint8Array(tile * tile * 4);
    const ch = v.channels;
    for (let i = 0; i < tile * tile; i += 1) {
      const o = i * 4;
      const j = i * ch;
      out[o] = v.data[j]; out[o + 1] = v.data[j + 1]; out[o + 2] = v.data[j + 2]; out[o + 3] = ch > 3 ? v.data[j + 3] : 255;
    }
    return out;
  }
  return downsampleCover(v.data, v.width, v.height, tile, fit, v.channels);
}

const PACKER_CONFIG_META = Object.freeze({ kind: 'ual_lite_packer' });

/** 모바일 UAL 7등신 경량 텍스처 패커. */
export function createMobileUALLitePacker(THREE, opts) {
  const label = 'createMobileUALLitePacker';
  assertThree(THREE, ['DataTexture', 'Texture'], ['RGBAFormat', 'UnsignedByteType', 'LinearFilter', 'LinearMipmapLinearFilter', 'ClampToEdgeWrapping'], label);
  const o = normalizeUalPackOptions(opts);
  const maxBytes = Math.round(o.maxVramMB * 1048576);
  const sources = new Map();
  let result = null;
  let disposed = false;
  let disposedReport = null;
  let packCount = 0;

  function resolveLayout() {
    let atlasSize = o.atlasSize;
    let skinSize = o.skinSize;
    let armorSize = o.armorSize;
    const faceCount = o.faceKeys.length;
    let autoScaled = false;
    let b = ualLiteBytes(atlasSize, skinSize, armorSize, faceCount, o.mipmapped);
    while (b.total > maxBytes) {
      if (skinSize > 128) { skinSize = 128; autoScaled = true; }
      else if (atlasSize > 256) { atlasSize = 256; autoScaled = true; }
      else if (armorSize > 128) { armorSize = 128; autoScaled = true; }
      else break;
      b = ualLiteBytes(atlasSize, skinSize, armorSize, faceCount, o.mipmapped);
    }
    return Object.freeze({
      atlasSize, skinSize, armorSize, grid: UAL_SLOT_GRID, tileSize: atlasSize / UAL_SLOT_GRID,
      faceKeys: o.faceKeys, faceCount, mipmapped: o.mipmapped,
      bytes: Object.freeze({
        atlas: b.atlas, skin: b.skin, armor: b.armor, total: b.total,
        budgetBytes: maxBytes, withinBudget: b.total <= maxBytes,
        maxVramMB: o.maxVramMB,
      }),
      autoScaled,
    });
  }

  function desktopBytes(mipmapped) {
    let core = 0;
    for (const e of UAL_DESKTOP_CORE_MANIFEST) core += computeTextureBytes(e.width, e.height, 4, 1, mipmapped);
    let all = core;
    for (const e of UAL_DESKTOP_EXTRA_MANIFEST) all += computeTextureBytes(e.width, e.height, 4, 1, mipmapped);
    return { core, all };
  }

  function setSource(key, src) {
    if (disposed) throw new Error('MobileUALLitePackerV49: 이미 dispose 되었습니다');
    if (typeof key !== 'string' || !key) throw new TypeError('setSource: key 는 비어 있지 않은 문자열');
    sources.set(key, normalizeSource(src, key));
    return sources.size;
  }
  function setSources(map) {
    if (!isPlainObject(map)) throw new TypeError('setSources: { key: source } 객체');
    for (const k of Object.keys(map)) setSource(k, map[k]);
    return sources.size;
  }
  function removeSource(key) { return sources.delete(key); }
  function clearSources() { sources.clear(); return true; }

  function disposeResult() {
    if (!result) return false;
    for (const t of result._textures) { try { t.dispose(); } catch (e) { /* noop */ } }
    result = null;
    return true;
  }

  function pack() {
    if (disposed) throw new Error('MobileUALLitePackerV49: 이미 dispose 되었습니다');
    disposeResult();
    const layout = resolveLayout();
    const S = layout.atlasSize;
    const T = layout.tileSize;
    const atlasAlbedo = new Uint8Array(S * S * 4);
    const atlasNormal = new Uint8Array(S * S * 4);
    const atlasRM = new Uint8Array(S * S * 4);

    const slotMap = {};
    let proceduralSlots = 0;
    let derivedNormals = 0;
    let usedSources = 0;
    const missingSources = [];

    for (let i = 0; i < UAL_SLOT_IDS.length; i += 1) {
      const slotId = UAL_SLOT_IDS[i];
      const spec = UAL_SLOT_SOURCES[slotId];
      const rect = ualTileRect(i, S, UAL_SLOT_GRID);
      const albSrc = spec.albedo ? sources.get(spec.albedo) : null;
      const norSrc = spec.normal ? sources.get(spec.normal) : null;
      const roughSrc = spec.roughness ? sources.get(spec.roughness) : null;
      const metalSrc = spec.metal ? sources.get(spec.metal) : null;

      let albedo;
      let procedural = false;
      if (albSrc) {
        albedo = downsampleTileFromSource(albSrc, T, spec.fit);
        usedSources += 1;
      } else if (o.allowProcedural) {
        albedo = proceduralTile(slotId, T, 4900 + i * 13);
        procedural = true;
        proceduralSlots += 1;
        if (spec.albedo) missingSources.push(spec.albedo);
      } else {
        throw new Error('MobileUALLitePackerV49.pack: 필수 소스 누락 ' + spec.albedo + ' (allowProcedural:false)');
      }

      let normal;
      let normalDerived = false;
      if (norSrc) {
        normal = downsampleTileFromSource(norSrc, T, spec.fit);
        usedSources += 1;
      } else {
        normal = deriveNormalFromLuminance(albedo, T, T, o.normalStrength * 0.9);
        normalDerived = true;
        derivedNormals += 1;
      }

      let roughTile = null;
      let metalTile = null;
      if (roughSrc) { roughTile = downsampleGrayTile(roughSrc.data, roughSrc.width, roughSrc.height, T, spec.fit, roughSrc.channels); usedSources += 1; }
      if (metalSrc) { metalTile = downsampleGrayTile(metalSrc.data, metalSrc.width, metalSrc.height, T, spec.fit, metalSrc.channels); usedSources += 1; }
      const rm = buildRMTile(T, spec.roughFallback, spec.metalFallback, roughTile, metalTile);

      blitTile(atlasAlbedo, S, rect.x, rect.y, T, albedo);
      blitTile(atlasNormal, S, rect.x, rect.y, T, normal);
      blitTile(atlasRM, S, rect.x, rect.y, T, rm);

      slotMap[slotId] = Object.freeze({
        index: i, col: rect.col, row: rect.row, tile: T,
        x: rect.x, y: rect.y, u0: rect.u0, v0: rect.v0, u1: rect.u1, v1: rect.v1,
        procedural, normalDerived,
        proceduralSources: procedural ? spec.albedo : null,
        sources: Object.freeze({
          albedo: !!albSrc, normal: !!norSrc, roughness: !!roughSrc, metal: !!metalSrc,
        }),
      });
    }

    const textures = [];
    const albedoAtlas = makeDataTexture(THREE, atlasAlbedo, S, S, true, o.mipmapped, 'v49_ual_lite_albedo');
    const normalAtlas = makeDataTexture(THREE, atlasNormal, S, S, false, o.mipmapped, 'v49_ual_lite_normal');
    const rmAtlas = makeDataTexture(THREE, atlasRM, S, S, false, o.mipmapped, 'v49_ual_lite_roughnessMetal');
    textures.push(albedoAtlas, normalAtlas, rmAtlas);

    // ── 공유 피부(클래스별 얼굴 3맵) ──
    const skinSize = layout.skinSize;
    const skin = {};
    for (let fi = 0; fi < o.faceKeys.length; fi += 1) {
      const fk = o.faceKeys[fi];
      const aSrc = sources.get(fk + '_face');
      const nSrc = sources.get(fk + '_face_nor');
      const rSrc = sources.get(fk + '_face_rough');
      let skinAlbedo;
      let skinNormal;
      let skinRough;
      if (aSrc) { skinAlbedo = downsampleToSize(aSrc, skinSize, skinSize); usedSources += 1; }
      else if (o.allowProcedural) { skinAlbedo = proceduralSkinAlbedo(fk, skinSize); if (!missingSources.includes(fk + '_face')) missingSources.push(fk + '_face'); }
      else throw new Error('MobileUALLitePackerV49.pack: 필수 소스 누락 ' + fk + '_face');
      if (nSrc) { skinNormal = downsampleToSize(nSrc, skinSize, skinSize); usedSources += 1; }
      else skinNormal = flatNormal(skinSize);
      if (rSrc) {
        const g = downsampleToSize(rSrc, skinSize, skinSize);
        skinRough = new Uint8Array(skinSize * skinSize * 4);
        for (let i = 0; i < skinSize * skinSize; i += 1) { const v = g[i * 4]; skinRough[i * 4] = v; skinRough[i * 4 + 1] = v; skinRough[i * 4 + 2] = v; skinRough[i * 4 + 3] = 255; }
        usedSources += 1;
      } else {
        skinRough = new Uint8Array(skinSize * skinSize * 4);
        for (let i = 0; i < skinSize * skinSize; i += 1) { skinRough[i * 4] = 150; skinRough[i * 4 + 1] = 150; skinRough[i * 4 + 2] = 150; skinRough[i * 4 + 3] = 255; }
      }
      const tA = makeDataTexture(THREE, skinAlbedo, skinSize, skinSize, true, o.mipmapped, 'v49_ual_lite_skin_' + fk + '_albedo');
      const tN = makeDataTexture(THREE, skinNormal, skinSize, skinSize, false, o.mipmapped, 'v49_ual_lite_skin_' + fk + '_normal');
      const tR = makeDataTexture(THREE, skinRough, skinSize, skinSize, false, o.mipmapped, 'v49_ual_lite_skin_' + fk + '_roughness');
      textures.push(tA, tN, tR);
      skin[fk] = Object.freeze({
        albedo: tA, normal: tN, roughness: tR,
        procedural: !aSrc, sources: Object.freeze({ albedo: !!aSrc, normal: !!nSrc, roughness: !!rSrc }),
        bytes: 3 * computeTextureBytes(skinSize, skinSize, 4, 1, o.mipmapped),
      });
    }

    // ── 공유 갑옷(언더수트 — chainmail 기반 · rough 0.72 · metal 0.55) ──
    const armorSize = layout.armorSize;
    const chainSrc = sources.get('chainmail');
    let armorAlbedo;
    let armorProcedural = false;
    if (chainSrc) { armorAlbedo = downsampleCover(chainSrc.data, chainSrc.width, chainSrc.height, armorSize, 'cover', chainSrc.channels); usedSources += 1; }
    else { armorAlbedo = proceduralTile('chain', armorSize, 7711); armorProcedural = true; }
    const armorNormal = deriveNormalFromLuminance(armorAlbedo, armorSize, armorSize, o.normalStrength * 0.9);
    const armorRM = buildRMTile(armorSize, 0.72, 0.55, null, null);
    const tAA = makeDataTexture(THREE, armorAlbedo, armorSize, armorSize, true, o.mipmapped, 'v49_ual_lite_armor_albedo');
    const tAN = makeDataTexture(THREE, armorNormal, armorSize, armorSize, false, o.mipmapped, 'v49_ual_lite_armor_normal');
    const tAR = makeDataTexture(THREE, armorRM, armorSize, armorSize, false, o.mipmapped, 'v49_ual_lite_armor_roughnessMetal');
    textures.push(tAA, tAN, tAR);
    const armor = Object.freeze({
      albedo: tAA, normal: tAN, roughnessMetal: tAR,
      procedural: armorProcedural, bytes: 3 * computeTextureBytes(armorSize, armorSize, 4, 1, o.mipmapped),
    });

    const dk = desktopBytes(o.mipmapped);
    const atlasBytes = 3 * computeTextureBytes(S, S, 4, 1, o.mipmapped);
    const actualSkinBytes = o.faceKeys.length * 3 * computeTextureBytes(skinSize, skinSize, 4, 1, o.mipmapped);
    const actualArmorBytes = 3 * computeTextureBytes(armorSize, armorSize, 4, 1, o.mipmapped);
    const totalBytes = atlasBytes + actualSkinBytes + actualArmorBytes;
    const bytes = Object.freeze({
      albedo: computeTextureBytes(S, S, 4, 1, o.mipmapped),
      normal: computeTextureBytes(S, S, 4, 1, o.mipmapped),
      roughnessMetal: computeTextureBytes(S, S, 4, 1, o.mipmapped),
      atlases: atlasBytes, skin: actualSkinBytes, armor: actualArmorBytes, total: totalBytes,
      budgetBytes: maxBytes, maxVramMB: o.maxVramMB, withinBudget: totalBytes <= maxBytes,
      desktopCore: dk.core, desktopAll: dk.all,
      saved: Math.max(0, dk.core - totalBytes), savedRatio: dk.core > 0 ? round3(Math.max(0, dk.core - totalBytes) / dk.core) : 0,
      compressionRatio: totalBytes > 0 ? round3(dk.core / totalBytes) : 0,
    });

    const statsObj = Object.freeze({
      kind: 'ual_lite_pack', atlasSize: S, tileSize: T, grid: UAL_SLOT_GRID,
      skinSize, armorSize, faceKeys: o.faceKeys.length, textures: textures.length,
      usedSources, missingSources: Object.freeze(missingSources.slice()), proceduralSlots, derivedNormals,
      totalBytes, withinBudget: bytes.withinBudget, autoScaled: layout.autoScaled,
      savedRatio: bytes.savedRatio, packCount: packCount + 1,
    });

    packCount += 1;
    result = {
      kind: 'ual_lite_pack', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
      layout, config: o, bytes, stats: statsObj,
      atlases: Object.freeze({ albedo: albedoAtlas, normal: normalAtlas, roughnessMetal: rmAtlas }),
      shared: Object.freeze({ skin: Object.freeze(skin), armor }),
      slotMap: Object.freeze(slotMap),
      _textures: textures,
    };
    return result;
  }

  function proceduralSkinAlbedo(faceKey, size) {
    const tones = {
      warrior: [224, 186, 160], archer: [208, 172, 148], mage: [226, 196, 176],
      warrior_veteran: [198, 160, 132], archer_veteran: [186, 150, 124], mage_elder: [204, 178, 158],
    };
    const base = tones[faceKey] || [214, 180, 156];
    const out = new Uint8Array(size * size * 4);
    const seed = 6100 + faceKey.length * 17;
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const nx = (x / size - 0.5) * 2;
        const ny = (y / size - 0.5) * 2;
        const face = Math.max(0, 1 - nx * nx * 1.6 - ny * ny * 0.8);
        const n = (hash2i(x >> 1, y >> 1, seed) - 0.5) * 0.1;
        const k = 0.82 + face * 0.24 + n;
        const o = (y * size + x) * 4;
        out[o] = Math.round(clamp(base[0] * k, 0, 255));
        out[o + 1] = Math.round(clamp(base[1] * k, 0, 255));
        out[o + 2] = Math.round(clamp(base[2] * k, 0, 255));
        out[o + 3] = 255;
      }
    }
    return out;
  }

  function flatNormal(size) {
    const out = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i += 1) {
      out[i * 4] = 128; out[i * 4 + 1] = 128; out[i * 4 + 2] = 255; out[i * 4 + 3] = 255;
    }
    return out;
  }

  function getSlotRect(slotId) {
    if (typeof slotId === 'string' && slotId.indexOf('skin:') === 0) {
      const fk = slotId.slice(5);
      return layoutSkinRect(fk);
    }
    const rect = ualTileRect(UAL_SLOT_IDS.indexOf(slotId), 1, UAL_SLOT_GRID);
    return rect;
  }
  function layoutSkinRect(fk) {
    if (UAL_FACE_KEYS.indexOf(fk) < 0) return null;
    return Object.freeze({ index: -1, col: 0, row: 0, tile: 1, x: 0, y: 0, u0: 0, v0: 0, u1: 1, v1: 1, skin: true, faceKey: fk });
  }

  function stats() {
    const base = result && result.stats ? result.stats : null;
    return Object.freeze(Object.assign({
      kind: 'ual_lite_packer', packed: !!result,
      sourceCount: sources.size, packCount, config: o,
      layout: result ? result.layout.bytes : resolveLayout().bytes,
    }, base || {}));
  }
  function getState() {
    return Object.freeze({
      disposed, packed: !!result, sourceCount: sources.size, packCount,
      config: o, layout: resolveLayout(), result: result ? result.bytes : null,
    });
  }
  function dispose() {
    if (disposedReport) return disposedReport;
    disposed = true;
    const hadResult = disposeResult();
    sources.clear();
    disposedReport = Object.freeze({
      kind: 'ual_lite_packer', moduleId: MODULE_ID, disposed: true, hadPack: hadResult, packCount,
      secondIdentical: true, isDisposed: true,
    });
    return disposedReport;
  }

  return {
    kind: 'ual_lite_packer', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: o, slotIds: UAL_SLOT_IDS, atlasNames: UAL_ATLAS_NAMES,
    setSource, setSources, removeSource, clearSources, resolveLayout, pack,
    getResult() { return result; },
    getSlotRect(slotId) {
      if (!result) return layoutSkinRect(String(slotId).replace(/^skin:/, ''));
      if (typeof slotId === 'string' && slotId.indexOf('skin:') === 0) {
        const fk = slotId.slice(5);
        return result.shared.skin[fk] ? Object.freeze({ skin: true, faceKey: fk, u0: 0, v0: 0, u1: 1, v1: 1 }) : null;
      }
      return result.slotMap[slotId] || null;
    },
    getAtlas(name) { return result ? (result.atlases[name] || null) : null; },
    stats, getState, dispose, isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ② MobileUALMaterialAdapterV49 — onBeforeCompile vUv 타일 리맵 어댑터
   ════════════════════════════════════════════════════════════════════════ */
/** 정점 셰이더에 uV49Tile uniform 과 vUv 타일 리맵을 주입한다(멱등 · 앵커 없으면 예외). */
export function injectUalLiteVertex(src) {
  if (typeof src !== 'string' || !src) throw new TypeError('injectUalLiteVertex: 정점 셰이더 문자열이 필요합니다');
  if (src.indexOf('uniform vec4 uV49Tile;') >= 0 && src.indexOf('vUv * uV49Tile.zw + uV49Tile.xy') >= 0) return src;
  if (src.indexOf('#include <common>') < 0) throw new Error('injectUalLiteVertex: #include <common> 앵커가 없습니다');
  if (src.indexOf('#include <uv_vertex>') < 0) throw new Error('injectUalLiteVertex: #include <uv_vertex> 앵커가 없습니다');
  let out = src.replace('#include <common>', '#include <common>\nuniform vec4 uV49Tile;');
  out = out.replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvUv = vUv * uV49Tile.zw + uV49Tile.xy;');
  return out;
}

export function createUALMaterialAdapter(THREE, pack, opts) {
  const label = 'createUALMaterialAdapter';
  assertThree(THREE, ['Vector2', 'Vector4'], ['DoubleSide'], label);
  if (!pack || typeof pack !== 'object' || !pack.atlases || !pack.shared || !pack.slotMap) {
    throw new TypeError(label + ': MobileUALLitePackerV49.pack() 결과가 필요합니다');
  }
  const o = normalizeAdapterOptions(opts);
  const adapted = new Map(); // material → record
  const bySlot = {};
  let disposedReport = null;

  function bindingFor(slotId) {
    if (typeof slotId !== 'string') return null;
    if (slotId.indexOf('skin:') === 0) {
      const fk = slotId.slice(5);
      const s = pack.shared.skin[fk];
      if (!s) return null;
      return { atlas: false, albedo: s.albedo, normal: s.normal, roughness: s.roughness, metalness: null, rect: null, slot: slotId };
    }
    const m = pack.slotMap[slotId];
    if (!m) return null;
    return {
      atlas: true,
      albedo: pack.atlases.albedo, normal: pack.atlases.normal,
      roughness: pack.atlases.roughnessMetal, metalness: pack.atlases.roughnessMetal,
      rect: m, slot: slotId,
    };
  }

  function adaptMaterial(material, slotId) {
    if (!material || typeof material !== 'object' || !material.isMaterial) throw new TypeError(label + '.adaptMaterial: THREE.Material 이 필요합니다');
    const bind = bindingFor(slotId);
    if (!bind) throw new RangeError(label + '.adaptMaterial: 알 수 없는 슬롯 ' + String(slotId));
    if (adapted.has(material)) return true;

    const record = {
      material, slot: slotId, atlas: bind.atlas,
      orig: {
        map: material.map, normalMap: material.normalMap, roughnessMap: material.roughnessMap, metalnessMap: material.metalnessMap,
        onBeforeCompile: material.onBeforeCompile, customProgramCacheKey: material.customProgramCacheKey,
        normalScale: material.normalScale && material.normalScale.clone ? material.normalScale.clone() : material.normalScale,
        alphaTest: material.alphaTest, hasCacheKey: hasOwn(material, 'customProgramCacheKey'),
      },
      uniform: null,
    };

    material.map = bind.albedo;
    material.normalMap = bind.normal;
    if (bind.metalness === null) {
      material.roughnessMap = bind.roughness;
      material.metalnessMap = null;
    } else {
      material.roughnessMap = bind.roughness;
      material.metalnessMap = bind.metalness;
    }
    if (material.normalScale && material.normalScale.set) material.normalScale.set(o.normalScale, o.normalScale);
    if (slotId.indexOf('hair') === 0) { material.alphaTest = o.hairAlphaTest; material.needsUpdate = true; }

    if (bind.atlas) {
      const r = bind.rect;
      const u = new THREE.Vector4(r.u0, r.v0, r.u1 - r.u0, r.v1 - r.v0);
      record.uniform = u;
      const prevOB = record.orig.onBeforeCompile;
      const prevKey = record.orig.customProgramCacheKey;
      material.onBeforeCompile = function onBeforeCompilePatched(shader, renderer) {
        if (typeof prevOB === 'function') prevOB.call(this, shader, renderer);
        shader.uniforms.uV49Tile = { value: u };
        shader.vertexShader = injectUalLiteVertex(shader.vertexShader);
      };
      material.customProgramCacheKey = function customProgramCacheKeyPatched() {
        const base = typeof prevKey === 'function' ? String(prevKey.call(this)) : '';
        return base + '|v49_ual_lite_v1|' + slotId;
      };
    }
    material.needsUpdate = true;
    adapted.set(material, record);
    bySlot[slotId] = (bySlot[slotId] || 0) + 1;
    return true;
  }

  function restoreMaterial(material) {
    const rec = adapted.get(material);
    if (!rec) return false;
    const m = rec.material;
    m.map = rec.orig.map; m.normalMap = rec.orig.normalMap; m.roughnessMap = rec.orig.roughnessMap; m.metalnessMap = rec.orig.metalnessMap;
    m.onBeforeCompile = rec.orig.onBeforeCompile;
    if (rec.orig.hasCacheKey) m.customProgramCacheKey = rec.orig.customProgramCacheKey;
    else delete m.customProgramCacheKey;
    if (rec.orig.normalScale && m.normalScale && m.normalScale.copy) m.normalScale.copy(rec.orig.normalScale);
    m.alphaTest = rec.orig.alphaTest;
    m.needsUpdate = true;
    bySlot[rec.slot] = Math.max(0, (bySlot[rec.slot] || 1) - 1);
    adapted.delete(material);
    return true;
  }

  function adaptKit(kit, kitOpts) {
    if (!kit || typeof kit !== 'object') throw new TypeError(label + '.adaptKit: UAL 에셋 키트(kit.mats)가 필요합니다');
    const ko = kitOpts === undefined ? {} : kitOpts;
    if (!isPlainObject(ko)) throw new TypeError(label + '.adaptKit: 옵션은 객체');
    for (const k of Object.keys(ko)) if (k !== 'faceKey') throw new TypeError(label + '.adaptKit: 알 수 없는 옵션 ' + k);
    const report = { adapted: 0, skipped: 0, bySlot: {}, skippedKeys: [] };
    const groups = [kit.mats, kit.hairMats];
    for (const g of groups) {
      if (!g || typeof g !== 'object') continue;
      for (const key of Object.keys(g)) {
        const mat = g[key];
        let slotId = materialSlotFor(key);
        if (slotId && slotId.indexOf('skin:') === 0) {
          const want = typeof ko.faceKey === 'string' ? ko.faceKey : null;
          if (want) slotId = 'skin:' + want;
          else if (!pack.shared.skin[slotId.slice(5)]) { report.skipped += 1; report.skippedKeys.push(key); continue; }
        }
        if (!slotId || !mat || !mat.isMaterial) { report.skipped += 1; report.skippedKeys.push(key); continue; }
        adaptMaterial(mat, slotId);
        report.adapted += 1;
        report.bySlot[slotId] = (report.bySlot[slotId] || 0) + 1;
      }
    }
    return Object.freeze(report);
  }

  function restoreAll() {
    for (const mat of Array.from(adapted.keys())) restoreMaterial(mat);
    return true;
  }

  function dispose() {
    if (disposedReport) return disposedReport;
    const count = adapted.size;
    restoreAll();
    disposedReport = Object.freeze({ kind: 'ual_material_adapter', moduleId: MODULE_ID, disposed: true, restored: count, secondIdentical: true, isDisposed: true });
    return disposedReport;
  }

  return {
    kind: 'ual_material_adapter', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    config: o, pack,
    adaptMaterial, adaptKit, restoreMaterial, restoreAll, dispose,
    getBinding(slotId) { return bindingFor(slotId); },
    getSlotUV(slotId) {
      const b = bindingFor(slotId);
      if (!b) return null;
      if (!b.atlas) return Object.freeze({ u0: 0, v0: 0, u1: 1, v1: 1 });
      const r = b.rect;
      return Object.freeze({ u0: r.u0, v0: r.v0, u1: r.u1, v1: r.v1 });
    },
    stats() {
      return Object.freeze({ kind: 'ual_material_adapter', adapted: adapted.size, bySlot: Object.freeze(Object.assign({}, bySlot)), config: o });
    },
    getState() { return Object.freeze({ disposed: disposedReport !== null, adapted: adapted.size, bySlot: Object.freeze(Object.assign({}, bySlot)), config: o }); },
    isDisposed() { return disposedReport !== null; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   ③ DarkChocoV49Pipeline — v4.9 6종 엔진 통합 파이프라인 코어
   ════════════════════════════════════════════════════════════════════════ */
export const V49_STAGE_IDS = Object.freeze(['terrain', 'water', 'destruction', 'fogofwar', 'enchant', 'mobile']);

const U = (method, args) => Object.freeze({ method, args: Object.freeze(args) });

export const V49_STAGES = Object.freeze([
  Object.freeze({
    id: 'terrain', order: 1, part: 1, moduleId: 'darkchoco_terrain_lights_cloth_v49',
    labelKo: '1탄 지형 스플래팅 · 동적 포인트 라이트 풀 · 스킨드 천 물리',
    aliases: Object.freeze(['part1', 'terrainLightsCloth']),
    tiers: Object.freeze({ desktop: true, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'terrainSplat', factory: 'createTerrainSplattingV49', threeFirst: true, update: null, kind: 'material' }),
      Object.freeze({ id: 'lightPool', factory: 'createDynamicLightPoolV49', threeFirst: true, update: U('update', ['dt', 'focus']), kind: 'system' }),
      Object.freeze({ id: 'clothChain', factory: 'createClothChainV49', threeFirst: true, update: U('update', ['dt', 'motion']), requiresOptions: true, kind: 'system' }),
    ]),
  }),
  Object.freeze({
    id: 'water', order: 2, part: 2, moduleId: 'darkchoco_waterfoam_decals_ik_v49',
    labelKo: '2탄 해안 물거품 · 마법진 장판 · 2본 발 접지 IK',
    aliases: Object.freeze(['part2', 'waterfoam']),
    tiers: Object.freeze({ desktop: true, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'shorelineFoam', factory: 'createShorelineFoam', threeFirst: true, update: U('update', ['time']), kind: 'system' }),
      Object.freeze({ id: 'magicCircle', factory: 'createMagicCircleDecal', threeFirst: true, update: U('update', ['time']), kind: 'system' }),
      Object.freeze({ id: 'footIK', factory: 'createFootIK', threeFirst: true, update: U('update', ['dt']), requiresOptions: true, kind: 'system' }),
    ]),
  }),
  Object.freeze({
    id: 'destruction', order: 3, part: 3, moduleId: 'darkchoco_destruction_weather_v49',
    labelKo: '3탄 파괴형 오브젝트·파편 물리 · 빗물 리플/폭풍 번개 · 투사체 스윕',
    aliases: Object.freeze(['part3', 'destructionWeather']),
    tiers: Object.freeze({ desktop: true, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'destructibleProps', factory: 'createDestructibleProps', threeFirst: true, update: U('update', ['dt']), kind: 'system' }),
      Object.freeze({ id: 'rainRipplesLightning', factory: 'createRainRipplesLightning', threeFirst: true, update: U('update', ['dt']), kind: 'system' }),
      Object.freeze({ id: 'sweptProjectile', factory: 'createSweptProjectileSystem', threeFirst: true, update: U('update', ['dt', 'onHit']), kind: 'system' }),
    ]),
  }),
  Object.freeze({
    id: 'fogofwar', order: 4, part: 4, moduleId: 'darkchoco_fogofwar_decals_rvo_v49',
    labelKo: '4탄 던전 포그-오브-워 · 전투 지면 데칼 풀 · ORCA 군집 회피',
    aliases: Object.freeze(['part4', 'fogofwarDecalsRVO']),
    tiers: Object.freeze({ desktop: true, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'fogOfWar', factory: 'createFogOfWar', threeFirst: true, update: U('update', ['dt', 'playerX', 'playerZ']), kind: 'system' }),
      Object.freeze({ id: 'combatGroundDecals', factory: 'createCombatGroundDecals', threeFirst: true, update: U('update', ['dt']), kind: 'system' }),
      Object.freeze({ id: 'crowdRVO', factory: 'createCrowdRVO', threeFirst: false, update: U('step', ['dt']), kind: 'system' }),
    ]),
  }),
  Object.freeze({
    id: 'enchant', order: 5, part: 5, moduleId: 'darkchoco_enchant_ao_cinematic_v49',
    labelKo: '5탄 무기 속성 인챈트 · 동적 소프트 컨택트 AO · 보스전 시네마틱 디렉터',
    aliases: Object.freeze(['part5', 'enchantAOCinematic']),
    tiers: Object.freeze({ desktop: true, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'weaponEnchant', factory: 'createWeaponEnchant', threeFirst: true, update: U('update', ['dt']), kind: 'system' }),
      Object.freeze({ id: 'contactGroundAO', factory: 'createContactGroundAO', threeFirst: true, update: null, kind: 'system' }),
      Object.freeze({ id: 'cinematicDirector', factory: 'createCinematicDirector', threeFirst: true, update: U('update', ['realDt']), kind: 'system', cinematic: true }),
    ]),
  }),
  Object.freeze({
    id: 'mobile', order: 6, part: 6, moduleId: 'darkchoco_mobile_lite_v49',
    labelKo: '모바일 경량엔진 — VRAM 예산 · DPR 스케일러 · 거리 LOD · iOS 안전 렌더패스',
    aliases: Object.freeze(['mobileLite', 'part6mobile']),
    tiers: Object.freeze({ desktop: false, mobile: true }),
    subsystems: Object.freeze([
      Object.freeze({ id: 'textureBudget', factory: 'createMobileTextureBudget', threeFirst: true, update: U('beginFrame', ['frame']), kind: 'system' }),
      Object.freeze({ id: 'resolutionScaler', factory: 'createAdaptiveResolutionScaler', threeFirst: false, update: U('record', ['frameMs', 'frame']), kind: 'system' }),
      Object.freeze({ id: 'mobileLOD', factory: 'createMobileLODController', threeFirst: false, update: U('update', ['cameraPos', 'frameMs', 'frame']), kind: 'system' }),
      Object.freeze({ id: 'safeRenderPass', factory: 'createMobileSafeRenderPass', threeFirst: true, update: null, kind: 'system' }),
    ]),
  }),
]);

export const V49_TIERS = Object.freeze({
  desktop: Object.freeze({
    name: 'desktop', labelKo: '데스크톱', mobileLite: false, ual: 'full',
    stageEnabled: Object.freeze({ terrain: true, water: true, destruction: true, fogofwar: true, enchant: true, mobile: false }),
    textureBudgetMB: 0, maxDrawCalls: 0, maxTriangles: 0, pixelRatioLadder: Object.freeze([1.5]), shadows: 'pcf',
  }),
  mobile: Object.freeze({
    name: 'mobile', labelKo: '모바일', mobileLite: true, ual: 'lite',
    stageEnabled: Object.freeze({ terrain: true, water: true, destruction: true, fogofwar: true, enchant: true, mobile: true }),
    textureBudgetMB: 96, maxDrawCalls: 35, maxTriangles: 65000, pixelRatioLadder: Object.freeze([1.5, 1.25, 1.0, 0.85]), shadows: 'contact',
  }),
});

/** 모바일 티어에서 서브시스템별로 덮어쓰는 경량 옵션(모든 키는 해당 모듈의 허용 옵션). */
export const MOBILE_STAGE_OVERRIDES = Object.freeze({
  terrainSplat: Object.freeze({ splatSize: 32, anisotropy: 1 }),
  lightPool: Object.freeze({ capacity: 4 }),
  shorelineFoam: Object.freeze({ segmentsX: 24, segmentsZ: 24 }),
  destructibleProps: Object.freeze({ capacity: 96, propCapacity: 16 }),
  rainRipplesLightning: Object.freeze({ width: 18, depth: 18, sky: false }),
  sweptProjectile: Object.freeze({ capacity: 48, targetCapacity: 32, trailCapacity: 48, trailSegments: 8 }),
  fogOfWar: Object.freeze({ resolution: 64, minimapSize: 32 }),
  combatGroundDecals: Object.freeze({ capacity: 48, textureSize: 48 }),
  crowdRVO: Object.freeze({ capacity: 32, maxNeighbors: 4 }),
  contactGroundAO: Object.freeze({ capacity: 48 }),
  textureBudget: Object.freeze({ budgetMB: 96 }),
  mobileLOD: Object.freeze({ maxDrawCalls: 35, maxTriangles: 65000 }),
});

export const PIPELINE_DEFAULTS = Object.freeze({
  tier: 'desktop', modules: null, stageOptions: null, disabledStages: null,
  ualSources: null, packOptions: null,
});
export const PIPELINE_RANGES = Object.freeze({ dt: Object.freeze([0, 0.25]) });
const PIPELINE_OPT_KEYS = Object.freeze(['tier', 'modules', 'stageOptions', 'disabledStages', 'ualSources', 'packOptions']);

const MODULE_REGISTRY = new Map();
/** 6종 모듈 네임스페이스(MODULE_ID 보유)를 사전 등록 — createDarkChocoV49 가 자동 바인딩한다. */
export function registerV49Module(ns) {
  if (!ns || typeof ns !== 'object' || typeof ns.MODULE_ID !== 'string') throw new TypeError('registerV49Module: MODULE_ID 를 가진 모듈 네임스페이스가 필요합니다');
  if (!V49_STAGES.some((s) => s.moduleId === ns.MODULE_ID)) return false;
  MODULE_REGISTRY.set(ns.MODULE_ID, ns);
  return true;
}
export function clearV49ModuleRegistry() { MODULE_REGISTRY.clear(); return true; }
export function listRegisteredModules() { return Object.freeze(Array.from(MODULE_REGISTRY.keys())); }

function normalizePipelineOptions(opts) {
  const label = 'createDarkChocoV49';
  const input = assertOptionKeys(opts, PIPELINE_OPT_KEYS, label);
  const out = Object.assign({}, PIPELINE_DEFAULTS);
  if (hasOwn(input, 'tier')) {
    if (input.tier !== 'desktop' && input.tier !== 'mobile') throw new RangeError(label + ': tier 는 desktop|mobile (받음: ' + String(input.tier) + ')');
    out.tier = input.tier;
  }
  if (hasOwn(input, 'modules') && input.modules !== null) {
    if (!Array.isArray(input.modules) && !isPlainObject(input.modules)) throw new TypeError(label + ': modules 는 배열 또는 { 스테이지/별칭: 네임스페이스 }');
    out.modules = input.modules;
  }
  if (hasOwn(input, 'stageOptions') && input.stageOptions !== null) {
    if (!isPlainObject(input.stageOptions)) throw new TypeError(label + ': stageOptions 는 { 스테이지: { 서브시스템: 옵션 } }');
    for (const sid of Object.keys(input.stageOptions)) {
      if (V49_STAGE_IDS.indexOf(sid) < 0) throw new RangeError(label + ': stageOptions 의 알 수 없는 스테이지 ' + sid);
      const subMap = input.stageOptions[sid];
      if (!isPlainObject(subMap)) throw new TypeError(label + ': stageOptions.' + sid + ' 는 객체');
      const spec = V49_STAGES.find((s) => s.id === sid);
      for (const subId of Object.keys(subMap)) {
        if (!spec.subsystems.some((x) => x.id === subId)) throw new RangeError(label + ': stageOptions.' + sid + ' 의 알 수 없는 서브시스템 ' + subId);
        if (!isPlainObject(subMap[subId])) throw new TypeError(label + ': stageOptions.' + sid + '.' + subId + ' 는 객체');
      }
    }
    out.stageOptions = input.stageOptions;
  }
  if (hasOwn(input, 'disabledStages') && input.disabledStages !== null) {
    if (!Array.isArray(input.disabledStages)) throw new TypeError(label + ': disabledStages 는 배열');
    for (const sid of input.disabledStages) if (V49_STAGE_IDS.indexOf(sid) < 0) throw new RangeError(label + ': disabledStages 의 알 수 없는 스테이지 ' + String(sid));
    out.disabledStages = Object.freeze(input.disabledStages.slice());
  }
  if (hasOwn(input, 'ualSources') && input.ualSources !== null) {
    if (!isPlainObject(input.ualSources)) throw new TypeError(label + ': ualSources 는 { 키: { width, height, data } } 객체');
    out.ualSources = input.ualSources;
  }
  if (hasOwn(input, 'packOptions') && input.packOptions !== null) {
    if (!isPlainObject(input.packOptions)) throw new TypeError(label + ': packOptions 는 객체');
    out.packOptions = input.packOptions;
  }
  return Object.freeze(out);
}

function resolveModuleForStage(stageSpec, modules) {
  const unwrap = (m) => (m && typeof m === 'object' && !m.MODULE_ID && m.default && typeof m.default === 'object' ? m.default : m);
  if (modules) {
    if (Array.isArray(modules)) {
      for (const raw of modules) {
        const m = unwrap(raw);
        if (m && m.MODULE_ID === stageSpec.moduleId) return m;
      }
    } else {
      const keys = [stageSpec.id, 'part' + stageSpec.part, stageSpec.moduleId].concat(stageSpec.aliases.slice());
      for (const k of keys) {
        if (hasOwn(modules, k)) {
          const m = unwrap(modules[k]);
          if (m && m.MODULE_ID === stageSpec.moduleId) return m;
        }
      }
      for (const k of Object.keys(modules)) {
        const m = unwrap(modules[k]);
        if (m && m.MODULE_ID === stageSpec.moduleId) return m;
      }
    }
  }
  const reg = MODULE_REGISTRY.get(stageSpec.moduleId);
  return reg || null;
}

function readSystemStats(handle) {
  try {
    if (typeof handle.stats === 'function') return handle.stats();
    if (handle.stats && typeof handle.stats === 'object') return handle.stats;
    if (typeof handle.getStats === 'function') return handle.getStats();
  } catch (e) { return { error: String(e && e.message || e) }; }
  return null;
}

const DEFAULT_CAMERA_POS = Object.freeze({ x: 0, y: 1.7, z: 6 });

/** v4.9 6종 엔진 통합 파이프라인 — createDarkChocoV49(THREE, { tier:'desktop'|'mobile', modules?, ... }). */
export function createDarkChocoV49(THREE, opts) {
  const label = 'createDarkChocoV49';
  assertThree(THREE, ['DataTexture', 'Vector4', 'Vector2'], ['RGBAFormat', 'UnsignedByteType', 'LinearFilter', 'LinearMipmapLinearFilter', 'ClampToEdgeWrapping', 'DoubleSide'], label);
  const o = normalizePipelineOptions(opts);
  const profile = V49_TIERS[o.tier];
  const disabledSet = new Set(o.disabledStages || []);
  const stages = [];
  const systemIndex = new Map(); // 'stage.sub' & 'sub' → record
  const extraSystems = [];
  const initErrors = [];
  let frame = 0;
  let time = 0;
  let disposed = false;
  let disposedReport = null;
  let ualPacker = null;
  let ualPack = null;
  let ualAdapter = null;

  function mergeSubsystemOptions(stageId, sub) {
    const user = o.stageOptions && o.stageOptions[stageId] && o.stageOptions[stageId][sub.id] ? o.stageOptions[stageId][sub.id] : null;
    const tierOv = o.tier === 'mobile' && MOBILE_STAGE_OVERRIDES[sub.id] ? MOBILE_STAGE_OVERRIDES[sub.id] : null;
    if (!tierOv && !user) return null;
    return Object.assign({}, tierOv || {}, user || {});
  }

  function initStageSystems(stageState, ns) {
    const stageSpec = stageState.spec;
    for (const sub of stageSpec.subsystems) {
      const rec = {
        id: sub.id, key: stageState.id + '.' + sub.id, stageId: stageState.id, spec: sub,
        ok: false, handle: null, skipped: null, error: null,
      };
      const fn = ns[sub.factory] || (ns.default && ns.default[sub.factory]);
      if (typeof fn !== 'function') {
        rec.skipped = 'factory_missing';
        stageState.systems.push(rec);
        continue;
      }
      const merged = mergeSubsystemOptions(stageState.id, sub);
      if (sub.requiresOptions && !merged) {
        rec.skipped = 'options_required';
        stageState.systems.push(rec);
        continue;
      }
      try {
        const callOpts = merged || {};
        const handle = sub.threeFirst ? fn(THREE, callOpts) : fn(callOpts);
        if (!handle || typeof handle !== 'object') throw new Error('factory returned non-object');
        rec.handle = handle;
        rec.ok = true;
        stageState.okCount += 1;
      } catch (e) {
        rec.error = String(e && e.message || e);
        initErrors.push(Object.freeze({ key: rec.key, error: rec.error }));
      }
      stageState.systems.push(rec);
      if (rec.ok) systemIndex.set(rec.key, rec);
      if (!sub.requiresOptions || merged) systemIndex.set(stageState.id + '.' + sub.id + ':any', rec);
    }
  }

  function bindStage(stageState, ns) {
    if (stageState.bound) return false;
    stageState.bound = true;
    stageState.ns = ns;
    initStageSystems(stageState, ns);
    return true;
  }

  for (const spec of V49_STAGES) {
    const tierAllowed = !!profile.stageEnabled[spec.id];
    const userDisabled = disabledSet.has(spec.id);
    const stageState = {
      id: spec.id, spec, enabled: tierAllowed && !userDisabled, bound: false, ns: null,
      reason: !tierAllowed ? 'tier_disabled' : (userDisabled ? 'user_disabled' : null),
      systems: [], okCount: 0,
    };
    if (stageState.enabled) {
      const ns = resolveModuleForStage(spec, o.modules);
      if (ns) bindStage(stageState, ns);
      else stageState.reason = 'module_not_bound';
    }
    stages.push(stageState);
  }

  function allSystemRecords() {
    const out = [];
    for (const st of stages) for (const rec of st.systems) out.push(rec);
    return out;
  }

  function getSystem(id) {
    if (typeof id !== 'string') return null;
    const rec = systemIndex.get(id) || systemIndex.get(id + ':any');
    if (rec) return rec.handle;
    const ex = extraSystems.find((e) => e.id === id);
    return ex ? ex.system : null;
  }

  function listSystems() {
    return Object.freeze(allSystemRecords().map((r) => Object.freeze({
      key: r.key, id: r.id, stageId: r.stageId, factory: r.spec.factory,
      ok: r.ok, skipped: r.skipped, error: r.error, update: r.spec.update ? r.spec.update.method : null,
    })));
  }

  function getStageInfo() {
    return Object.freeze(stages.map((st) => Object.freeze({
      id: st.id, moduleId: st.spec.moduleId, labelKo: st.spec.labelKo, enabled: st.enabled, bound: st.bound,
      reason: st.reason, systems: st.systems.length, ok: st.okCount,
      entries: Object.freeze(st.systems.map((r) => Object.freeze({
        id: r.id, key: r.key, factory: r.spec.factory, ok: r.ok, skipped: r.skipped, error: r.error,
      }))),
    })));
  }

  function bindModule(stageId, ns) {
    if (disposed) return false;
    const st = stages.find((s) => s.id === stageId);
    if (!st) return false;
    if (st.bound) return false;
    if (!ns || typeof ns !== 'object') return false;
    const m = ns.MODULE_ID ? ns : (ns.default && ns.default.MODULE_ID ? ns.default : null);
    if (!m || m.MODULE_ID !== st.spec.moduleId) return false;
    st.reason = null;
    return bindStage(st, m);
  }

  function setStageEnabled(stageId, enabled) {
    if (disposed) return false;
    const st = stages.find((s) => s.id === stageId);
    if (!st) return false;
    if (enabled && !profile.stageEnabled[stageId]) return false;
    st.enabled = !!enabled;
    st.reason = st.enabled ? null : 'user_disabled';
    return true;
  }

  function registerSystem(id, system, regOpts) {
    if (disposed) return false;
    if (typeof id !== 'string' || !id) throw new TypeError(label + '.registerSystem: id 는 비어 있지 않은 문자열');
    if (!system || typeof system !== 'object') throw new TypeError(label + '.registerSystem: { update?, dispose? } 객체가 필요합니다');
    const ro = regOpts === undefined ? {} : regOpts;
    if (!isPlainObject(ro)) throw new TypeError(label + '.registerSystem: 옵션은 객체');
    for (const k of Object.keys(ro)) if (['tiers', 'afterStage'].indexOf(k) < 0) throw new TypeError(label + '.registerSystem: 알 수 없는 옵션 ' + k);
    if (ro.tiers && Array.isArray(ro.tiers) && ro.tiers.indexOf(o.tier) < 0) return false;
    if (systemIndex.has(id) || extraSystems.some((e) => e.id === id)) throw new RangeError(label + '.registerSystem: 중복 id ' + id);
    if (ro.afterStage !== undefined && V49_STAGE_IDS.indexOf(ro.afterStage) < 0) throw new RangeError(label + '.registerSystem: 알 수 없는 afterStage');
    const item = { id, system, afterStage: ro.afterStage === undefined ? null : ro.afterStage, frames: 0, errors: 0, lastError: null };
    extraSystems.push(item);
    systemIndex.set(id, { id, key: id, stageId: 'custom', spec: { update: { method: 'update', args: ['dt'] }, factory: 'custom' }, ok: true, handle: system, skipped: null, error: null, custom: item });
    return true;
  }

  function packUAL(sources, packOpts) {
    if (disposed) throw new Error(label + '.packUAL: 이미 dispose 되었습니다');
    if (ualPacker) {
      ualAdapter.dispose();
      ualPacker.dispose();
      ualPacker = null; ualPack = null; ualAdapter = null;
    }
    ualPacker = createMobileUALLitePacker(THREE, packOpts || o.packOptions || undefined);
    if (sources) ualPacker.setSources(sources);
    ualPack = ualPacker.pack();
    ualAdapter = createUALMaterialAdapter(THREE, ualPack);
    return ualPack;
  }

  if (o.ualSources) {
    try { packUAL(o.ualSources, o.packOptions); } catch (e) { initErrors.push(Object.freeze({ key: 'ual', error: String(e && e.message || e) })); }
  }

  function buildArgs(args, ctx) {
    const out = [];
    for (const a of args) {
      if (a === 'dt') out.push(ctx.argDt);
      else if (a === 'realDt') out.push(ctx.dt);
      else if (a === 'time') out.push(ctx.time);
      else if (a === 'frame') out.push(ctx.frame);
      else if (a === 'focus') out.push(ctx.focus);
      else if (a === 'motion') out.push(ctx.motion);
      else if (a === 'onHit') out.push(ctx.onHit);
      else if (a === 'playerX') out.push(ctx.player ? ctx.player.x : undefined);
      else if (a === 'playerZ') out.push(ctx.player ? ctx.player.z : undefined);
      else if (a === 'frameMs') out.push(ctx.frameMs);
      else if (a === 'cameraPos') out.push(ctx.cameraPos || DEFAULT_CAMERA_POS);
      else out.push(undefined);
    }
    return out;
  }

  function update(dt, ctxInput) {
    if (disposed) throw new Error(label + '.update: 이미 dispose 되었습니다');
    if (!isFiniteNum(dt) || dt < 0) throw new TypeError(label + '.update: dt 는 0 이상 유한수여야 합니다');
    const dtClamped = clamp(dt, 0, 0.25);
    const c = isPlainObject(ctxInput) ? ctxInput : {};
    frame += 1;

    // 시네마틱 디렉터가 활성화면 게임 시간에 timeScale 적용 (cinematic 자체는 실시간 dt)
    const cinRec = systemIndex.get('enchant.cinematicDirector');
    let timeScale = 1;
    if (cinRec && cinRec.ok && cinRec.handle && typeof cinRec.handle.isActive === 'function' && typeof cinRec.handle.getTimeScale === 'function') {
      try { if (cinRec.handle.isActive()) timeScale = clamp(cinRec.handle.getTimeScale(), 0.25, 1); } catch (e) { timeScale = 1; }
    }
    const gameDt = dtClamped * timeScale;
    time += gameDt;
    const frameMs = isFiniteNum(c.frameMs) && c.frameMs >= 0 ? c.frameMs : dtClamped * 1000;
    const ctx = {
      dt: dtClamped, argDt: gameDt, time, frame, frameMs,
      focus: c.focus, motion: c.motion, onHit: c.onHit,
      player: c.player || null, cameraPos: c.cameraPos || null,
    };

    let updated = 0; let skipped = 0; let errors = 0;
    const stageCounts = {};
    const errorList = [];
    for (const st of stages) {
      const counts = { updated: 0, skipped: 0, errors: 0 };
      if (st.enabled) {
        for (const rec of st.systems) {
          if (!rec.ok || !rec.spec.update) { counts.skipped += 1; continue; }
          const h = rec.handle;
          const method = rec.spec.update.method;
          if (typeof h[method] !== 'function') { counts.skipped += 1; continue; }
          try {
            h[method].apply(h, buildArgs(rec.spec.update.args, ctx));
            counts.updated += 1;
          } catch (e) {
            counts.errors += 1;
            if (errorList.length < 8) errorList.push(rec.key + ': ' + String(e && e.message || e));
          }
        }
      } else {
        counts.skipped += st.systems.length;
      }
      stageCounts[st.id] = Object.freeze(counts);
      updated += counts.updated; skipped += counts.skipped; errors += counts.errors;
    }
    // 사용자 등록 시스템
    for (const ex of extraSystems) {
      if (typeof ex.system.update !== 'function') continue;
      const stageIdx = ex.afterStage === null ? -1 : V49_STAGE_IDS.indexOf(ex.afterStage);
      if (stageIdx >= 0 && !stages[stageIdx].enabled) { skipped += 1; continue; }
      try { ex.system.update(gameDt, ctx); updated += 1; ex.frames += 1; } catch (e) { errors += 1; ex.errors += 1; ex.lastError = String(e && e.message || e); if (errorList.length < 8) errorList.push(ex.id + ': ' + ex.lastError); }
    }

    return Object.freeze({
      frame, dt: dtClamped, gameDt, timeScale, time, frameMs,
      updated, skipped, errors, stageCounts,
      errorsList: Object.freeze(errorList),
    });
  }

  function getStats() {
    const subsystemStats = {};
    for (const rec of allSystemRecords()) {
      if (!rec.ok) continue;
      subsystemStats[rec.key] = readSystemStats(rec.handle);
    }
    const custom = extraSystems.map((e) => Object.freeze({ id: e.id, frames: e.frames, errors: e.errors }));
    return Object.freeze({
      kind: 'v49_pipeline', tier: o.tier, profile, frame, time, disposed,
      stages: getStageInfo(), systems: listSystems(),
      counts: Object.freeze({
        stages: stages.length, enabledStages: stages.filter((s) => s.enabled).length,
        bound: stages.filter((s) => s.bound).length,
        systems: allSystemRecords().length, ok: allSystemRecords().filter((r) => r.ok).length,
        skipped: allSystemRecords().filter((r) => !r.ok).length,
        extra: extraSystems.length,
      }),
      pendingModules: Object.freeze(stages.filter((s) => s.enabled && !s.bound).map((s) => s.spec.moduleId)),
      initErrors: Object.freeze(initErrors.slice()),
      subsystemStats: Object.freeze(subsystemStats),
      custom: Object.freeze(custom),
      ual: ualPack ? Object.freeze({ bytes: ualPack.bytes, stats: ualPack.stats, adapter: ualAdapter.stats() }) : null,
    });
  }

  function getState() {
    return Object.freeze({
      tier: o.tier, profile, frame, time, disposed,
      stages: getStageInfo(), pendingModules: Object.freeze(stages.filter((s) => s.enabled && !s.bound).map((s) => s.spec.moduleId)),
      ualPacked: !!ualPack, initErrors: Object.freeze(initErrors.slice()),
    });
  }

  function dispose() {
    if (disposedReport) {
      return Object.freeze(Object.assign({}, disposedReport, { alreadyDisposed: true, secondIdentical: true }));
    }
    disposed = true;
    const details = [];
    let disposedSystems = 0; let errors = 0;
    // 역순(6→1 · 각 스테이지 서브시스템 역순)
    for (let si = stages.length - 1; si >= 0; si -= 1) {
      const st = stages[si];
      for (let k = st.systems.length - 1; k >= 0; k -= 1) {
        const rec = st.systems[k];
        if (!rec.ok || !rec.handle) continue;
        let ok = true; let err = null;
        try { if (typeof rec.handle.dispose === 'function') rec.handle.dispose(); } catch (e) { ok = false; err = String(e && e.message || e); errors += 1; }
        if (ok) disposedSystems += 1;
        details.push(Object.freeze({ key: rec.key, ok, error: err }));
      }
    }
    for (let k = extraSystems.length - 1; k >= 0; k -= 1) {
      const ex = extraSystems[k];
      let ok = true; let err = null;
      try { if (typeof ex.system.dispose === 'function') ex.system.dispose(); } catch (e) { ok = false; err = String(e && e.message || e); errors += 1; }
      if (ok) disposedSystems += 1;
      details.push(Object.freeze({ key: 'custom.' + ex.id, ok, error: err }));
    }
    let ualDisposed = false;
    if (ualAdapter) { try { ualAdapter.dispose(); ualDisposed = true; } catch (e) { errors += 1; } }
    if (ualPacker) { try { ualPacker.dispose(); ualDisposed = true; } catch (e) { errors += 1; } }

    disposedReport = Object.freeze({
      kind: 'v49_pipeline', moduleId: MODULE_ID, tier: o.tier, disposed: true,
      systems: disposedSystems, errors, ualDisposed,
      details: Object.freeze(details),
      secondIdentical: true, isDisposed: true,
    });
    return disposedReport;
  }

  return {
    kind: 'v49_pipeline', moduleId: MODULE_ID, moduleVersion: MODULE_VERSION,
    tier: o.tier, profile, config: o,
    stages: Object.freeze(stages.map((s) => s.spec)),
    update, bindModule, setStageEnabled, registerSystem, packUAL,
    getSystem, listSystems, getStageInfo, getStats, getState, dispose,
    getUALPack() { return ualPack; },
    getUALAdapter() { return ualAdapter; },
    getUALPacker() { return ualPacker; },
    getUALPackState() { return ualPack ? Object.freeze({ bytes: ualPack.bytes, stats: ualPack.stats }) : null; },
    isDisposed() { return disposed; },
  };
}

/* ════════════════════════════════════════════════════════════════════════
   브리프 이름표(설명용 동결 핸들) · 기본 내보내기
   ════════════════════════════════════════════════════════════════════════ */
export const MobileUALLitePackerV49 = Object.freeze({
  id: 'MobileUALLitePackerV49',
  create: createMobileUALLitePacker,
  createAdapter: createUALMaterialAdapter,
  defaults: UAL_PACK_DEFAULTS,
  ranges: UAL_PACK_RANGES,
  slotIds: UAL_SLOT_IDS,
  slotSources: UAL_SLOT_SOURCES,
  atlasNames: UAL_ATLAS_NAMES,
  atlasSemantics: UAL_ATLAS_SEMANTICS,
  desktopCoreManifest: UAL_DESKTOP_CORE_MANIFEST,
  desktopManifest: UAL_DESKTOP_MANIFEST,
});

export const MobileUALMaterialAdapterV49 = Object.freeze({
  id: 'MobileUALMaterialAdapterV49',
  create: createUALMaterialAdapter,
  defaults: ADAPTER_DEFAULTS,
  ranges: ADAPTER_RANGES,
  materialSlotFor,
  injectUalLiteVertex,
  materialSlotMap: UAL_MATERIAL_SLOT_MAP,
});

export const DarkChocoV49Pipeline = Object.freeze({
  id: 'DarkChocoV49Pipeline',
  create: createDarkChocoV49,
  defaults: PIPELINE_DEFAULTS,
  tiers: V49_TIERS,
  stageIds: V49_STAGE_IDS,
  stages: V49_STAGES,
  mobileOverrides: MOBILE_STAGE_OVERRIDES,
  registerModule: registerV49Module,
  clearModuleRegistry: clearV49ModuleRegistry,
  listRegisteredModules,
});

export default Object.freeze({
  MODULE_ID, MODULE_VERSION,
  UAL_FACE_KEYS, UAL_CLASS_FACE_KEYS, UAL_HAIR_KEYS, UAL_DESKTOP_CORE_MANIFEST, UAL_DESKTOP_EXTRA_MANIFEST, UAL_DESKTOP_MANIFEST,
  UAL_SLOT_IDS, UAL_SLOT_SOURCES, UAL_SLOT_GRID, UAL_SLOT_COUNT, UAL_ATLAS_NAMES, UAL_ATLAS_SEMANTICS, UAL_MATERIAL_SLOT_MAP,
  UAL_PACK_DEFAULTS, UAL_PACK_RANGES, normalizeUalPackOptions,
  computeTextureBytes, downsampleRGBA, downsampleCover, deriveNormalFromLuminance, buildRMTile, proceduralTile, ualTileRect,
  ualLiteBytes, formatBytes, materialSlotFor, injectUalLiteVertex,
  createMobileUALLitePacker, MobileUALLitePackerV49,
  ADAPTER_DEFAULTS, ADAPTER_RANGES, normalizeAdapterOptions, createUALMaterialAdapter, MobileUALMaterialAdapterV49,
  V49_STAGE_IDS, V49_STAGES, V49_TIERS, MOBILE_STAGE_OVERRIDES, PIPELINE_DEFAULTS, PIPELINE_RANGES,
  registerV49Module, clearV49ModuleRegistry, listRegisteredModules, createDarkChocoV49, DarkChocoV49Pipeline,
});
