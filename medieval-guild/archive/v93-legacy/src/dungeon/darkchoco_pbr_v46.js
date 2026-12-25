// darkchoco_pbr_v46.js — 《다크 솔트》 다크초코 3D 엔진 v4.6 「CC0 실사 PBR 12종 + 그래픽 표준 헬퍼」 독립 모듈
// ════════════════════════════════════════════════════════════════════════════
// 외부 라이브러리·import 없음 · THREE 는 인자로 주입 · Math.random 없음 · 결정론.
//   · CC0 실사 PBR 12종(tex-v46/ · 512px WebP · 39맵 · 2.13MB) 메타데이터·URL 규격·로더
//       loadPBRPack(THREE, opts) → { sets: { id: { id, meta, textures:{ diff, nor, rough, metal?, disp?, orm }, urls } }, loaded, failed }
//       applyPBRToMaterial(material, set, opts) · createPBRMaterial(THREE, set, opts)
//       packORMFromPixels(THREE, size, roughPixels, metalPixels) — 엔진 STD 셰이더(ORM: R=AO G=rough B=metal) 호환 팩
//       setPBRRepeat(set, repeat)
//   · 캐릭터 림라이트(프레넬, work/graphics-reference-v45.md §1-1 #2)
//       applyRimLight(material, { power: 2.6~4.0, strength: 0.5~0.9, color })
//   · 발밑 접지 그림자(블롭, §1-1 #3 — 128px 방사형 그라디언트 · 1드로우콜 · 높이에 따른 확대/감쇠)
//       createBlobShadow(THREE, opts) · updateBlobShadow(mesh, height) · makeBlobGradient(size)
//   · 안티타일링 UV 3연산(§2-1 — 회전 3샘플 ±0.2rad + 큰 스케일 노이즈 가중, 모바일은 2샘플)
//       applyAntiTile(material, { mode: 'rot3' | 'rot2' | 'off', strength, angle })
//   · 좌표/색공간 규약: _diff 만 sRGB, nor(OpenGL +Y)·rough·metal·disp 는 linear.
//     법선맵은 OpenGL(+Y) 규약 — three r147 기본(normalMap)과 동일. 뒤집힘 시 normalScale.y 음수.
//
// 검증: qa/test_darkchoco_pbr_v46.js (Node 단위 · tex-v46 실제 파일 바이트/해시 대조)
// ════════════════════════════════════════════════════════════════════════════
'use strict';

export const MODULE_ID = 'darkchoco_pbr_v46';
export const MODULE_VERSION = '46.0.0';
export const PBR_PACK_DIR = 'tex-v46';
export const PBR_TEXTURE_SIZE = 512;
export const PBR_MAP_KINDS = Object.freeze(['diff', 'nor', 'rough', 'metal', 'disp']);
export const PBR_COLOR_SPACE = Object.freeze({ diff: 'srgb', nor: 'linear', rough: 'linear', metal: 'linear', disp: 'linear' });

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d = 0) => (isNum(v) ? v : d);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/* ════════════════════════════════════════════════════════════════════════
   공개 규격 — CC0 실사 PBR 12종 (manifest.json 요약 · 출처·라이선스 보존)
   ════════════════════════════════════════════════════════════════════════ */
export const PBR_MATERIALS = Object.freeze({
  stone_slab_wet: Object.freeze({
    id: 'stone_slab_wet', ko: '젖은 고대 석판·코블', slot: '석판·돌바닥',
    use: '던전 입구·고대 유적 바닥, 성문 통로. 어두운 장방형 석판이 젖은 듯한 톤.',
    source: 'Poly Haven', sourceId: 'stone_pathway_02', sourceUrl: 'https://polyhaven.com/a/stone_pathway_02',
    author: 'Amal Kumar', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 144902, tileMeters: 3.2,
  }),
  rock_wall_broken: Object.freeze({
    id: 'rock_wall_broken', ko: '깨진 화강암 돌벽', slot: '석판·돌바닥',
    use: '던전·지하실·성벽의 거친 돌벽. 크랙과 쐐기진 암괴가 강한 굴곡.',
    source: 'Poly Haven', sourceId: 'rock_wall_10', sourceUrl: 'https://polyhaven.com/a/rock_wall_10',
    author: 'Amal Kumar', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 168294, tileMeters: 2.4,
  }),
  cobble_moss_ruin: Object.freeze({
    id: 'cobble_moss_ruin', ko: '이끼 낀 석조 유적 바닥', slot: '석판·돌바닥',
    use: '폐허·숲속 유적 바닥. 줄눈마다 선명한 이끼.',
    source: 'Poly Haven', sourceId: 'mossy_cobblestone', sourceUrl: 'https://polyhaven.com/a/mossy_cobblestone',
    author: 'Sơn Nguyễn', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 150308, tileMeters: 2.8,
  }),
  ground_mud_gravel: Object.freeze({
    id: 'ground_mud_gravel', ko: '진흙·자갈 흙길', slot: '땅·흙·숲',
    use: '마을 밖 야외 필드 흙길, 습한 자갈·진흙.',
    source: 'Poly Haven', sourceId: 'brown_mud_rocks_01', sourceUrl: 'https://polyhaven.com/a/brown_mud_rocks_01',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 380176, tileMeters: 2.4,
  }),
  forest_floor_leaves: Object.freeze({
    id: 'forest_floor_leaves', ko: '낙엽·이끼 숲바닥', slot: '땅·흙·숲',
    use: '숲 바닥. 이끼·낙엽·가랑이가 섞인 따뜻한 흙빛.',
    source: 'Poly Haven', sourceId: 'forest_leaves_02', sourceUrl: 'https://polyhaven.com/a/forest_leaves_02',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 283108, tileMeters: 3.4,
  }),
  dark_rock_volcanic: Object.freeze({
    id: 'dark_rock_volcanic', ko: '어두운 화산·황무지 암반', slot: '땅·흙·숲',
    use: '황무지·화산 지대 암반, 균열 많은 숯빛 바위. (알베도가 매우 어두움: 엔진에서 밝기·틴트 보정 권장)',
    source: 'Poly Haven', sourceId: 'dark_rock', sourceUrl: 'https://polyhaven.com/a/dark_rock',
    author: 'Amal Kumar', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 111868, tileMeters: 2.6,
  }),
  planks_old_oak: Object.freeze({
    id: 'planks_old_oak', ko: '낡은 오크 나무판자', slot: '나무·지붕·목재',
    use: '중세 집 벽·문·덧문·마차·다리. 세로 널 6장, 긁힘·못자국.',
    source: 'Poly Haven', sourceId: 'old_planks_02', sourceUrl: 'https://polyhaven.com/a/old_planks_02',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 55290, tileMeters: 1.8,
  }),
  bark_oak_rough: Object.freeze({
    id: 'bark_oak_rough', ko: '거친 고목 나무껍질', slot: '나무·지붕·목재',
    use: '고목 줄기·거대 나무·말뚝. 이끼 낀 깊은 세로 골과 옹이. 정사각 1024 원본.',
    source: 'Poly Haven', sourceId: 'bark_brown_02', sourceUrl: 'https://polyhaven.com/a/bark_brown_02',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 229616, tileMeters: 1.6,
  }),
  roof_slate_medieval: Object.freeze({
    id: 'roof_slate_medieval', ko: '중세 겹슬레이트 지붕', slot: '나무·지붕·목재',
    use: '마을·성채 지붕. 겹쳐 깐 회색 슬레이트 타일.',
    source: 'Poly Haven', sourceId: 'grey_roof_tiles_02', sourceUrl: 'https://polyhaven.com/a/grey_roof_tiles_02',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 113378, tileMeters: 2.0,
  }),
  metal_iron_rusty: Object.freeze({
    id: 'metal_iron_rusty', ko: '녹슨 단조 철', slot: '금속·기타',
    use: '문·철창·가마솥·무기 거치대. 페인트가 벗겨지고 녹슨 강판. metal 맵 포함.',
    source: 'Poly Haven', sourceId: 'rusty_metal_04', sourceUrl: 'https://polyhaven.com/a/rusty_metal_04',
    author: 'Amal Kumar', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough', 'metal']), bytes: 253086, tileMeters: 1.2,
  }),
  metal_gold_hammered: Object.freeze({
    id: 'metal_gold_hammered', ko: '두드린 청동·황금', slot: '금속·기타',
    use: '보물상자 테두리·제단·동전·장식. 녹청이 낀 오래된 금빛 금속. metal·disp 맵 포함. (노멀맵이 평평해 normalScale 1.5~2 권장)',
    source: 'ambientCG', sourceId: 'Metal042B', sourceUrl: 'https://ambientcg.com/a/Metal042B',
    author: 'ambientCG (Struffel Productions)', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough', 'metal', 'disp']), bytes: 139864, tileMeters: 1.2, normalBoost: 1.7,
  }),
  leather_brown: Object.freeze({
    id: 'leather_brown', ko: '가죽(천 대체)', slot: '금속·기타',
    use: '갑옷·가방·천막·의자. 짙은 갈색 무광 가죽. (반투명 잎 클러스터는 Poly Haven/ambientCG에 없어 천·가죽으로 대체)',
    source: 'Poly Haven', sourceId: 'brown_leather', sourceUrl: 'https://polyhaven.com/a/brown_leather',
    author: 'Rob Tuytel', license: 'CC0 1.0 Universal (Public Domain)',
    maps: Object.freeze(['diff', 'nor', 'rough']), bytes: 205666, tileMeters: 1.4,
  }),
});
export const PBR_MATERIAL_IDS = Object.freeze(Object.keys(PBR_MATERIALS));
export const PBR_PACK_TOTALS = Object.freeze({
  materials: PBR_MATERIAL_IDS.length,
  files: PBR_MATERIAL_IDS.reduce((a, id) => a + PBR_MATERIALS[id].maps.length, 0),
  bytes: PBR_MATERIAL_IDS.reduce((a, id) => a + PBR_MATERIALS[id].bytes, 0),
});
export const PBR_DEFAULTS = Object.freeze({
  anisotropy: 8, envMapIntensity: 0.55, normalScale: 1.0, aoMapIntensity: 1.0,
  roughness: 1.0, metalness: 1.0, tileMeters: 2.4, buildORM: true,
});

/* ════════════════════════════════════════════════════════════════════════
   경로 규격 · 옵션 정규화
   ════════════════════════════════════════════════════════════════════════ */
/** 팩 폴더 URL(끝 슬래시 유무 무관) 정규화. */
export function normalizeBaseUrl(baseUrl) {
  if (typeof baseUrl !== 'string' || !baseUrl) return './' + PBR_PACK_DIR + '/';
  return /\/$/.test(baseUrl) ? baseUrl : baseUrl + '/';
}

function isRegisteredMaterial(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PBR_MATERIALS, id);
}

/** 재질 1종의 맵별 URL 맵을 만든다. 파일명 = <id>/<id>_<kind>.webp */
export function materialUrls(baseUrl, id) {
  const meta = isRegisteredMaterial(id) ? PBR_MATERIALS[id] : null;
  if (!meta) return null;
  const base = normalizeBaseUrl(baseUrl);
  const out = {};
  for (let i = 0; i < meta.maps.length; i += 1) {
    const k = meta.maps[i];
    out[k] = base + id + '/' + id + '_' + k + '.webp';
  }
  return out;
}

/** 12종 전체 URL 맵. */
export function packUrls(baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  const out = {};
  for (let i = 0; i < PBR_MATERIAL_IDS.length; i += 1) {
    const id = PBR_MATERIAL_IDS[i];
    out[id] = materialUrls(base, id);
  }
  return out;
}

export function normalizePBROptions(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const meta = isRegisteredMaterial(o.id) ? PBR_MATERIALS[o.id] : null;
  const tileMeters = clamp(num(o.tileMeters, meta ? meta.tileMeters : PBR_DEFAULTS.tileMeters), 0.2, 64);
  const sizeMeters = clamp(num(o.sizeMeters, tileMeters), 0.2, 64);
  return {
    anisotropy: clamp(num(o.anisotropy, PBR_DEFAULTS.anisotropy), 1, 16),
    envMapIntensity: clamp(num(o.envMapIntensity, PBR_DEFAULTS.envMapIntensity), 0, 4),
    normalScale: clamp(num(o.normalScale, PBR_DEFAULTS.normalScale) * (meta && meta.normalBoost && o.normalScale === undefined ? meta.normalBoost : 1), 0, 4),
    aoMapIntensity: clamp(num(o.aoMapIntensity, PBR_DEFAULTS.aoMapIntensity), 0, 2),
    tileMeters, sizeMeters,
    repeat: clamp(num(o.repeat, sizeMeters / tileMeters), 0.01, 256),
    buildORM: o.buildORM !== false,
    color: o.color === undefined ? null : o.color,
  };
}

/* ════════════════════════════════════════════════════════════════════════
   텍스처 로더 · ORM 팩
   ════════════════════════════════════════════════════════════════════════ */
function setEncoding(THREE, tex, srgb) {
  if (!tex || typeof tex !== 'object') return;
  if (THREE && THREE.sRGBEncoding !== undefined && 'encoding' in tex) {
    tex.encoding = srgb ? THREE.sRGBEncoding : (THREE.LinearEncoding !== undefined ? THREE.LinearEncoding : tex.encoding);
  } else if (THREE && THREE.SRGBColorSpace !== undefined) {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : (THREE.LinearSRGBColorSpace !== undefined ? THREE.LinearSRGBColorSpace : '');
  }
}

function configureTexture(THREE, tex, kind, anisotropy) {
  if (!tex || typeof tex !== 'object') return tex;
  setEncoding(THREE, tex, PBR_COLOR_SPACE[kind] === 'srgb');
  if (THREE && THREE.RepeatWrapping !== undefined) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = anisotropy;
  if (tex.generateMipmaps !== undefined) tex.generateMipmaps = true;
  if (THREE && THREE.LinearFilter !== undefined) {
    tex.magFilter = THREE.LinearFilter;
    if (THREE.LinearMipmapLinearFilter !== undefined) tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  if (typeof tex.needsUpdate !== 'undefined') tex.needsUpdate = true;
  if (tex.userData && typeof tex.userData === 'object') tex.userData.dcPbrKind = kind;
  return tex;
}

function loadOne(loader, url) {
  return new Promise((resolve, reject) => {
    if (!loader || typeof loader.load !== 'function') { reject(new Error('TextureLoader 없음')); return; }
    let done = false;
    const ok = (t) => { if (!done) { done = true; resolve(t); } };
    const bad = (e) => { if (!done) { done = true; reject(e || new Error('texture load fail')); } };
    try { loader.load(url, ok, undefined, bad); } catch (e) { bad(e); }
  });
}

/** 순수 픽셀 팩: rough(RGB 그레이스케일)·metal(없으면 0) → ORM(R=AO 255, G=rough, B=metal, A=255).
 * flipY=true 는 캔버스(위→아래 행) 원본을 DataTexture(v=0 이 아래 행)에 맞춰 행을 뒤집는다. */
export function ormFromPixels(size, roughPixels, metalPixels, flipY) {
  const s = Math.floor(num(size, PBR_TEXTURE_SIZE));
  const n = s * s;
  const out = new Uint8Array(n * 4);
  for (let y = 0; y < s; y += 1) {
    const sy = flipY ? (s - 1 - y) : y;
    for (let x = 0; x < s; x += 1) {
      const src = (sy * s + x) * 4;
      const r = roughPixels ? roughPixels[src] : 255;
      const m = metalPixels ? metalPixels[src] : 0;
      const o = (y * s + x) * 4;
      out[o] = 255; out[o + 1] = r; out[o + 2] = m; out[o + 3] = 255;
    }
  }
  return out;
}

/** THREE.DataTexture 로 ORM 텍스처를 만든다. DataTexture 가 없으면 null. */
export function packORMFromPixels(THREE, size, roughPixels, metalPixels, opts) {
  if (!THREE || typeof THREE.DataTexture !== 'function') return null;
  const s = Math.floor(num(size, PBR_TEXTURE_SIZE));
  if (s < 1) return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const pixels = ormFromPixels(s, roughPixels, metalPixels, !!o.flipY);
  const tex = new THREE.DataTexture(pixels, s, s, THREE.RGBAFormat || 1023);
  tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  if (THREE.LinearFilter !== undefined) {
    tex.magFilter = THREE.LinearFilter;
    if (THREE.LinearMipmapLinearFilter !== undefined) tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  setEncoding(THREE, tex, false);
  if (o.anisotropy !== undefined) tex.anisotropy = o.anisotropy;
  tex.needsUpdate = true;
  tex.name = (o.name || 'pbr_orm') + '_ORM';
  if (tex.userData && typeof tex.userData === 'object') tex.userData.dcPbrKind = 'orm';
  return tex;
}

function imageToPixels(tex) {
  if (typeof document === 'undefined' || !tex || !tex.image) return null;
  try {
    const img = tex.image;
    const w = img.width || img.videoWidth || PBR_TEXTURE_SIZE;
    const h = img.height || img.videoHeight || PBR_TEXTURE_SIZE;
    if (!w || !h) return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    return { pixels: ctx.getImageData(0, 0, w, h).data, size: w };
  } catch (e) { return null; }
}

function buildORMTexture(THREE, roughTex, metalTex, anisotropy) {
  if (!roughTex) return null;
  const rp = imageToPixels(roughTex);
  if (!rp) return null;
  const mp = metalTex ? imageToPixels(metalTex) : null;
  const size = Math.min(rp.size, mp ? mp.size : rp.size);
  if (!size) return null;
  return packORMFromPixels(THREE, size, rp.pixels, mp ? mp.pixels : null, { anisotropy, name: 'pbr46', flipY: true });
}

/**
 * CC0 PBR 팩을 THREE 텍스처 세트로 로드한다.
 * opts: { baseUrl?, urls? (packUrls 형식), loader?, anisotropy?, maxAnisotropy?, buildORM=true, only?: id[], id? }
 * 반환: { sets: { id: { id, meta, urls, textures } }, loaded, failed: [{id, kind, error}] }
 */
export async function loadPBRPack(THREE, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const loader = o.loader || (THREE && typeof THREE.TextureLoader === 'function' ? new THREE.TextureLoader() : null);
  const urls = o.urls || packUrls(o.baseUrl || './' + PBR_PACK_DIR + '/');
  const only = Array.isArray(o.only) ? [...new Set(o.only.filter(isRegisteredMaterial))]
    : (isRegisteredMaterial(o.id) ? [o.id] : PBR_MATERIAL_IDS.slice());
  const maxAniso = o.maxAnisotropy !== undefined ? clamp(num(o.maxAnisotropy, 8), 1, 16) : undefined;
  const anisotropy = clamp(num(o.anisotropy, PBR_DEFAULTS.anisotropy), 1, 16);
  const doORM = o.buildORM !== false;
  const ormIds = Array.isArray(o.ormIds) ? o.ormIds : null;   // 지정 시 해당 재질만 ORM 팩 생성(메모리 절약)
  const sets = {}; const failed = []; let loaded = 0;

  for (let i = 0; i < only.length; i += 1) {
    const id = only[i];
    const meta = PBR_MATERIALS[id];
    const idUrls = (urls && urls[id]) || materialUrls(o.baseUrl, id);
    const textures = {};
    const jobs = [];
    for (let k = 0; k < meta.maps.length; k += 1) {
      const kind = meta.maps[k];
      const url = idUrls && idUrls[kind];
      if (!url) continue;
      jobs.push(loadOne(loader, url).then((tex) => {
        configureTexture(THREE, tex, kind, maxAniso !== undefined ? Math.min(anisotropy, maxAniso) : anisotropy);
        if (tex && typeof tex === 'object') tex.name = id + '_' + kind;
        textures[kind] = tex; loaded += 1;
      }).catch((e) => { failed.push({ id, kind, error: String((e && e.message) || e) }); }));
    }
    await Promise.all(jobs); // eslint-disable-line no-await-in-loop
    if (doORM && textures.rough && (!ormIds || ormIds.indexOf(id) >= 0)) {
      const orm = buildORMTexture(THREE, textures.rough, textures.metal || null, anisotropy);
      if (orm) textures.orm = orm;
    }
    sets[id] = { id, meta, urls: idUrls, textures };
  }
  return { sets, loaded, failed, total: PBR_PACK_TOTALS };
}

/** 세트의 모든 텍스처 repeat 를 같은 값으로 맞춘다. 반환: repeat */
export function setPBRRepeat(set, repeat) {
  const r = clamp(num(repeat, 1), 0.01, 256);
  const t = set && set.textures ? set.textures : set;
  if (!t || typeof t !== 'object') return r;
  for (const k in t) {
    const tex = t[k];
    if (tex && typeof tex === 'object') {
      if (tex.repeat && typeof tex.repeat === 'object') { tex.repeat.x = r; tex.repeat.y = r; }
      else tex.repeat = { x: r, y: r };
    }
  }
  return r;
}

/** 기존 MeshStandardMaterial(STD 패치 포함)에 실사 PBR 텍스처를 적용한다. 반환: material */
export function applyPBRToMaterial(material, set, opts) {
  if (!material || !set || !set.textures) return material;
  const o = opts && typeof opts === 'object' ? opts : {};
  const n = normalizePBROptions(Object.assign({ id: set.id }, o));
  const tx = set.textures;
  if (tx.diff) material.map = tx.diff;
  if (tx.nor) {
    material.normalMap = tx.nor;
    if (material.normalScale && typeof material.normalScale === 'object') { material.normalScale.x = n.normalScale; material.normalScale.y = n.normalScale; }
    else material.normalScale = { x: n.normalScale, y: n.normalScale };
  }
  // ORM 팩이 있으면 STD 셰이더(R=AO G=rough B=metal) 호환 — 없으면 개별 rough/metal 맵으로 폴백
  if (tx.orm) {
    material.aoMap = tx.orm; material.roughnessMap = tx.orm; material.metalnessMap = tx.orm;
  } else {
    if (tx.rough) material.roughnessMap = tx.rough;
    if (tx.metal) material.metalnessMap = tx.metal;
  }
  material.roughness = o.roughness === undefined ? PBR_DEFAULTS.roughness : clamp(num(o.roughness, 1), 0, 1);
  // metal 맵·ORM 이 없는 비금속 재질은 metalness 0 (three 기본 metalness=1 이면 금속처럼 보임)
  const hasMetalSrc = !!(tx.metal || tx.orm);
  material.metalness = o.metalness === undefined ? (hasMetalSrc ? 1 : 0) : clamp(num(o.metalness, 0), 0, 1);
  if (material.aoMapIntensity !== undefined) {
    // ORM 없이 roughnessMap 만 있는 경우 STD 패치가 ormT.r 을 AO 로 읽으므로 중립(0)으로 둔다
    material.aoMapIntensity = tx.orm ? (o.aoMapIntensity === undefined ? PBR_DEFAULTS.aoMapIntensity : n.aoMapIntensity) : 0;
  }
  if (material.envMapIntensity !== undefined) material.envMapIntensity = o.envMapIntensity === undefined ? material.envMapIntensity : n.envMapIntensity;
  if (o.color !== undefined && material.color && typeof material.color === 'object' && typeof material.color.set === 'function') material.color.set(o.color);
  if (o.setName !== false && o.name !== undefined) material.name = o.name;
  if (o.repeat !== undefined) setPBRRepeat(set, n.repeat);
  material.userData = material.userData || {};
  material.userData.dcPbr = { id: set.id, applied: true };
  material.needsUpdate = true;
  return material;
}

/** 새 MeshStandardMaterial 을 만들어 PBR 세트를 입힌다. */
export function createPBRMaterial(THREE, set, opts) {
  if (!THREE || typeof THREE.MeshStandardMaterial !== 'function') return null;
  const o = opts && typeof opts === 'object' ? opts : {};
  const n = normalizePBROptions(Object.assign({ id: set && set.id }, o));
  const mat = new THREE.MeshStandardMaterial({
    name: o.name || ('pbr46_' + (set ? set.id : 'mat')),
    color: o.color === undefined ? 0xffffff : o.color,
    roughness: 1.0, metalness: 1.0,
    envMapIntensity: o.envMapIntensity === undefined ? PBR_DEFAULTS.envMapIntensity : n.envMapIntensity,
    side: o.side === undefined && THREE.DoubleSide !== undefined ? THREE.DoubleSide : o.side,
  });
  if (o.repeat !== undefined || o.sizeMeters !== undefined || o.tileMeters !== undefined) setPBRRepeat(set, n.repeat);
  return applyPBRToMaterial(mat, set, opts);
}

/* ════════════════════════════════════════════════════════════════════════
   캐릭터 림라이트(프레넬) — graphics-reference-v45 §1-1 #2
   ════════════════════════════════════════════════════════════════════════ */
export const RIM_DEFAULTS = Object.freeze({
  power: 3.2, strength: 0.65, color: 0x9ab4e8,   // 밤 필드 월광 청록(한 화면 1색 원칙)
  powerRange: Object.freeze([1.0, 8.0]), strengthRange: Object.freeze([0, 2.0]),
});
export const RIM_GLSL = 'totalEmissiveRadiance += uDcRimColor * ( pow( 1.0 - clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 ), uDcRimPow ) * uDcRimStrength );';

function toColor(THREE, color) {
  if (THREE && typeof THREE.Color === 'function') {
    try { return new THREE.Color(color); } catch (e) { /* fallthrough */ }
  }
  if (Array.isArray(color)) return { r: color[0], g: color[1], b: color[2] };
  if (isNum(color)) return { r: ((color >> 16) & 255) / 255, g: ((color >> 8) & 255) / 255, b: (color & 255) / 255 };
  return { r: 0.6, g: 0.7, b: 0.9 };
}

export function normalizeRimOptions(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  return {
    power: clamp(num(o.power, RIM_DEFAULTS.power), RIM_DEFAULTS.powerRange[0], RIM_DEFAULTS.powerRange[1]),
    strength: clamp(num(o.strength, RIM_DEFAULTS.strength), RIM_DEFAULTS.strengthRange[0], RIM_DEFAULTS.strengthRange[1]),
    color: o.color === undefined ? RIM_DEFAULTS.color : o.color,
  };
}

/**
 * MeshStandardMaterial 에 프레넬 림라이트를 주입한다(캐릭터·몬스터·히어로 소품 전용).
 * 기존 onBeforeCompile / customProgramCacheKey 체인은 보존한다.
 * 반환: { uniforms, set(opts), update({strength,power,color}), key, glsl }
 */
export function applyRimLight(THREE, material, opts) {
  if (!material || typeof material !== 'object') return null;
  if (material.userData && material.userData.dcRim) {
    const prev = material.userData.dcRim; prev.set(opts); return prev;
  }
  const n = normalizeRimOptions(opts);
  const prevOBC = typeof material.onBeforeCompile === 'function' ? material.onBeforeCompile : null;
  const prevKey = typeof material.customProgramCacheKey === 'function' ? material.customProgramCacheKey : null;
  const uniforms = {
    uDcRimColor: { value: toColor(THREE, n.color) },
    uDcRimPow: { value: n.power },
    uDcRimStrength: { value: n.strength },
  };
  const state = { power: n.power, strength: n.strength, color: n.color };
  material.onBeforeCompile = function (shader, renderer) {
    if (prevOBC) prevOBC.call(this, shader, renderer);
    shader.uniforms.uDcRimColor = uniforms.uDcRimColor;
    shader.uniforms.uDcRimPow = uniforms.uDcRimPow;
    shader.uniforms.uDcRimStrength = uniforms.uDcRimStrength;
    const fs = shader.fragmentShader || '';
    if (fs.indexOf('uDcRimPow') < 0) {
      const head = 'uniform vec3 uDcRimColor; uniform float uDcRimPow; uniform float uDcRimStrength;\n';
      if (fs.indexOf('#include <emissivemap_fragment>') >= 0) {
        shader.fragmentShader = head + fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + RIM_GLSL);
      } else {
        shader.fragmentShader = head + fs.replace('void main() {', 'void main() {\n' + RIM_GLSL);
      }
    }
  };
  const keyOf = () => 'dcrim-' + state.power.toFixed(2) + '-' + state.strength.toFixed(2) + '-' + String(state.color);
  material.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|' + keyOf(); };
  material.userData = material.userData || {};
  material.userData.dcRim = {
    uniforms, state, glsl: RIM_GLSL,
    key: keyOf,
    set(o) {
      const m = normalizeRimOptions(Object.assign({ power: state.power, strength: state.strength, color: state.color }, o || {}));
      state.power = m.power; state.strength = m.strength; state.color = m.color;
      uniforms.uDcRimPow.value = m.power; uniforms.uDcRimStrength.value = m.strength;
      uniforms.uDcRimColor.value = toColor(THREE, m.color);
      material.needsUpdate = true;
      return m;
    },
  };
  material.needsUpdate = true;
  return material.userData.dcRim;
}

/* ════════════════════════════════════════════════════════════════════════
   발밑 접지 그림자(블롭) — graphics-reference-v45 §1-1 #3
   ════════════════════════════════════════════════════════════════════════ */
export const BLOB_DEFAULTS = Object.freeze({
  size: 1.25, opacity: 0.6, y: 0.012, textureSize: 128,
  liftScale: 0.4, liftFade: 0.5, minOpacity: 0.15,
});

/** 방사형 그라디언트 RGBA 픽셀(중심 rgba(0,0,0,opacity) → 가장자리 0). 순수·결정론. */
export function makeBlobGradient(size, opacity) {
  const s = Math.floor(num(size, BLOB_DEFAULTS.textureSize));
  const a0 = clamp(num(opacity, BLOB_DEFAULTS.opacity), 0, 1);
  const out = new Uint8Array(s * s * 4);
  const c = (s - 1) * 0.5;
  for (let y = 0; y < s; y += 1) {
    for (let x = 0; x < s; x += 1) {
      const d = Math.min(1, Math.hypot(x - c, y - c) / c);
      const a = a0 * (1 - d) * (1 - d) * (3 - 2 * (1 - d)); // smooth radial falloff
      const i = (y * s + x) * 4;
      out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = Math.round(clamp(a, 0, 1) * 255);
    }
  }
  return out;
}

export function makeBlobShadowTexture(THREE, opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const size = Math.floor(clamp(num(o.textureSize, BLOB_DEFAULTS.textureSize), 16, 512));
  const pixels = makeBlobGradient(size, o.opacity === undefined ? BLOB_DEFAULTS.opacity : o.opacity);
  if (THREE && typeof THREE.DataTexture === 'function') {
    const tex = new THREE.DataTexture(pixels, size, size, THREE.RGBAFormat || 1023);
    if (THREE.LinearFilter !== undefined) { tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; }
    tex.needsUpdate = true;
    tex.name = 'dc_blob_shadow';
    return tex;
  }
  return null;
}

/**
 * 발밑 블롭 그림자 메시 1장(PlaneGeometry, rotation.x = -π/2, y = 지면+0.012, depthWrite false). 1 드로우콜.
 * 반환: mesh (userData.dcBlob = { baseOpacity, baseSize, liftScale, liftFade, minOpacity })
 */
export function createBlobShadow(THREE, opts) {
  if (!THREE || typeof THREE.PlaneGeometry !== 'function' || typeof THREE.Mesh !== 'function') return null;
  const o = Object.assign({}, BLOB_DEFAULTS, opts && typeof opts === 'object' ? opts : {});
  const size = clamp(num(o.size, BLOB_DEFAULTS.size), 0.2, 12);
  const geo = new THREE.PlaneGeometry(size, size);
  const tex = o.texture || makeBlobShadowTexture(THREE, { textureSize: o.textureSize, opacity: o.opacity });
  const matParams = {
    name: 'dcBlobShadow', color: 0x000000, transparent: true, opacity: 1.0, depthWrite: false,
    toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  };
  if (tex) matParams.map = tex;
  if (THREE.DoubleSide !== undefined) matParams.side = THREE.DoubleSide;
  const mat = typeof THREE.MeshBasicMaterial === 'function' ? new THREE.MeshBasicMaterial(matParams) : matParams;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = o.name || 'dc_blob_shadow';
  if (mesh.rotation && typeof mesh.rotation.set === 'function') mesh.rotation.set(-Math.PI / 2, 0, 0);
  else mesh.rotation = { x: -Math.PI / 2, y: 0, z: 0 };
  if (mesh.position && typeof mesh.position.set === 'function') mesh.position.set(num(o.x, 0), num(o.y, BLOB_DEFAULTS.y), num(o.z, 0));
  if (mesh.renderOrder !== undefined) mesh.renderOrder = 2;
  mesh.userData = Object.assign({}, mesh.userData || {}, {
    dcBlob: {
      baseSize: size, baseOpacity: clamp(num(o.opacity, BLOB_DEFAULTS.opacity), 0, 1),
      liftScale: clamp(num(o.liftScale, BLOB_DEFAULTS.liftScale), 0, 4),
      liftFade: clamp(num(o.liftFade, BLOB_DEFAULTS.liftFade), 0, 4),
      minOpacity: clamp(num(o.minOpacity, BLOB_DEFAULTS.minOpacity), 0, 1),
    },
  });
  updateBlobShadow(mesh, 0);
  return mesh;
}

/** 캐릭터가 뜬 높이 h(m)에 따라 블롭을 확대·감쇠한다. 반환: { scale, opacity } */
export function updateBlobShadow(mesh, height) {
  if (!mesh || !mesh.userData || !mesh.userData.dcBlob) return null;
  const b = mesh.userData.dcBlob;
  const h = Math.max(0, num(height, 0));
  const scale = 1 + h * b.liftScale;
  const op = Math.max(b.minOpacity, b.baseOpacity * (1 - h * b.liftFade));
  if (mesh.scale && typeof mesh.scale.set === 'function') mesh.scale.set(scale, scale, 1);
  else mesh.scale = { x: scale, y: scale, z: 1 };
  if (mesh.material && typeof mesh.material === 'object') mesh.material.opacity = op;
  return { scale, opacity: op };
}

/* ════════════════════════════════════════════════════════════════════════
   안티타일링 UV 3연산 — graphics-reference-v45 §2-1 (회전 3샘플 + 노이즈 가중)
   ════════════════════════════════════════════════════════════════════════ */
export const ANTITILE_MODES = Object.freeze(['off', 'rot2', 'rot3']);
export const ANTITILE_DEFAULTS = Object.freeze({ mode: 'rot3', strength: 0.85, angle: 0.2 });

export function normalizeAntiTileOptions(opts) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const mode = ANTITILE_MODES.indexOf(o.mode) >= 0 ? o.mode : ANTITILE_DEFAULTS.mode;
  return {
    mode,
    strength: clamp(num(o.strength, ANTITILE_DEFAULTS.strength), 0, 1),
    angle: clamp(num(o.angle, ANTITILE_DEFAULTS.angle), 0, 0.8),
  };
}

const ANTITILE_HEAD = [
  '#ifdef USE_MAP',
  '  vec2 dcUv0 = vUv;',
  '  float dcCa = cos( uDcAntiTile.x ); float dcSa = sin( uDcAntiTile.x );',
  '  vec2 dcC = dcUv0 - 0.5;',
  '  vec2 dcUv1 = vec2( dcC.x * dcCa - dcC.y * dcSa, dcC.x * dcSa + dcC.y * dcCa ) + 0.5 + vec2( 0.371, 0.193 );',
  '  vec2 dcUv2 = vec2( dcC.x * dcCa + dcC.y * dcSa, - dcC.x * dcSa + dcC.y * dcCa ) + 0.5 + vec2( 0.713, 0.527 );',
  '  vec4 dcS0 = texture2D( map, dcUv0 );',
  '  vec4 dcS1 = texture2D( map, dcUv1 );',
  '  float dcN = fract( sin( dot( floor( dcUv0 * 37.0 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );',
  '  float dcW0 = 0.42 + 0.34 * dcN; float dcW1 = 0.30 + 0.24 * ( 1.0 - dcN );',
].join('\n');

export const ANTITILE_GLSL = Object.freeze({
  rot2: ANTITILE_HEAD + [
    '',
    '  vec4 dcMix = ( dcS0 * dcW0 + dcS1 * dcW1 ) / ( dcW0 + dcW1 );',
    '  vec4 sampledDiffuseColor = mix( dcS0, dcMix, uDcAntiTile.y );',
    '  diffuseColor *= sampledDiffuseColor;',
    '#endif',
  ].join('\n'),
  rot3: ANTITILE_HEAD + [
    '  vec4 dcS2 = texture2D( map, dcUv2 );',
    '  float dcW2 = 0.28;',
    '  vec4 dcMix = ( dcS0 * dcW0 + dcS1 * dcW1 + dcS2 * dcW2 ) / ( dcW0 + dcW1 + dcW2 );',
    '  vec4 sampledDiffuseColor = mix( dcS0, dcMix, uDcAntiTile.y );',
    '  diffuseColor *= sampledDiffuseColor;',
    '#endif',
  ].join('\n'),
});

/** three 리비전별 UV 변수명(r147 vUv · r151+ vMapUv)에 맞춘 안티타일 GLSL 조각. */
export function antiTileGLSL(mode, uvVar) {
  const v = typeof uvVar === 'string' && /^v[A-Za-z0-9_]+$/.test(uvVar) ? uvVar : 'vUv';
  const src = mode === 'rot2' ? ANTITILE_GLSL.rot2 : ANTITILE_GLSL.rot3;
  return v === 'vUv' ? src : src.replace(/\bvUv\b/g, v);
}

/** three 리비전별 UV 변수명(r147 vUv · r151+ vMapUv) 판별 — ShaderChunk.map_fragment 기준. */
export function detectMapUvVar(THREE) {
  try {
    const c = THREE && THREE.ShaderChunk && THREE.ShaderChunk.map_fragment ? THREE.ShaderChunk.map_fragment : '';
    return c.indexOf('vMapUv') >= 0 ? 'vMapUv' : 'vUv';
  } catch (e) { return 'vUv'; }
}

/**
 * MeshStandardMaterial 의 map_fragment 를 회전 다중 샘플로 교체한다(바닥·바위 등 큰 면 전용, 방향성 판자·벽돌은 끄기).
 * 기존 onBeforeCompile / customProgramCacheKey 체인은 보존한다.
 * THREE(선택)를 넘기면 ShaderChunk 로 vUv/r151+ vMapUv 를 자동 판별한다.
 * 반환: { uniforms, options, set(opts) }
 */
export function applyAntiTile(material, opts, THREE) {
  if (!material || typeof material !== 'object') return null;
  if (material.userData && material.userData.dcAntiTile) {
    const prev = material.userData.dcAntiTile; prev.set(opts); return prev;
  }
  const n = normalizeAntiTileOptions(opts);
  const prevOBC = typeof material.onBeforeCompile === 'function' ? material.onBeforeCompile : null;
  const prevKey = typeof material.customProgramCacheKey === 'function' ? material.customProgramCacheKey : null;
  const uniforms = { uDcAntiTile: { value: [n.angle, n.strength, 0, 0] } };
  const state = { mode: n.mode, angle: n.angle, strength: n.strength, uvVar: THREE ? detectMapUvVar(THREE) : null };
  const glslFor = (mode, uvVar) => antiTileGLSL(mode, uvVar);
  material.onBeforeCompile = function (shader, renderer) {
    if (prevOBC) prevOBC.call(this, shader, renderer);
    shader.uniforms.uDcAntiTile = uniforms.uDcAntiTile;
    const fs = shader.fragmentShader || '';
    if (fs.indexOf('uDcAntiTile') >= 0) return;
    const uvVar = state.uvVar || (fs.indexOf('vMapUv') >= 0 ? 'vMapUv' : 'vUv');
    const chunk = glslFor(state.mode, uvVar);
    if (fs.indexOf('#include <map_fragment>') >= 0) {
      shader.fragmentShader = 'uniform vec4 uDcAntiTile;\n' + fs.replace('#include <map_fragment>', chunk);
    } else if (fs.indexOf('void main() {') >= 0) {
      shader.fragmentShader = 'uniform vec4 uDcAntiTile;\n' + fs.replace('void main() {', 'void main() {\n' + chunk);
    }
  };
  material.customProgramCacheKey = function () {
    return (prevKey ? prevKey.call(this) : '') + '|dcanti-' + state.mode + '-' + state.strength.toFixed(2) + '-' + state.angle.toFixed(2);
  };
  const stateObj = {
    uniforms, glsl: () => glslFor(state.mode),
    get options() { return { mode: state.mode, strength: state.strength, angle: state.angle }; },
    set(o) {
      const m = normalizeAntiTileOptions(Object.assign({ mode: state.mode, strength: state.strength, angle: state.angle }, o || {}));
      state.mode = m.mode; state.strength = m.strength; state.angle = m.angle;
      uniforms.uDcAntiTile.value[0] = m.angle; uniforms.uDcAntiTile.value[1] = m.strength;
      material.needsUpdate = true;
      return m;
    },
  };
  material.userData = material.userData || {};
  material.userData.dcAntiTile = stateObj;
  material.needsUpdate = true;
  return stateObj;
}

export default {
  MODULE_ID, MODULE_VERSION, PBR_PACK_DIR, PBR_TEXTURE_SIZE, PBR_MAP_KINDS, PBR_COLOR_SPACE,
  PBR_MATERIALS, PBR_MATERIAL_IDS, PBR_PACK_TOTALS, PBR_DEFAULTS,
  normalizeBaseUrl, materialUrls, packUrls, normalizePBROptions,
  ormFromPixels, packORMFromPixels, loadPBRPack, setPBRRepeat, applyPBRToMaterial, createPBRMaterial,
  RIM_DEFAULTS, RIM_GLSL, normalizeRimOptions, applyRimLight,
  BLOB_DEFAULTS, makeBlobGradient, makeBlobShadowTexture, createBlobShadow, updateBlobShadow,
  ANTITILE_MODES, ANTITILE_DEFAULTS, ANTITILE_GLSL, antiTileGLSL, detectMapUvVar, normalizeAntiTileOptions, applyAntiTile,
};
