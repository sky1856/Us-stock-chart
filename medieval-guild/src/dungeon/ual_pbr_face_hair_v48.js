// ual_pbr_face_hair_v48.js — 《다크 솔트》 UAL 7등신 PBR 영웅 시안: 에셋 키트 + 3D 가면(얼굴) + 다층 3D 헤어
// 'use strict';
// · 실사 얼굴 UV 텍스처(images 생성 → 크롭·인페인트·노멀·러프니스)를 두상 곡면에 정면 투영 매핑
// · 정점 변위(턱선·광대·안와·콧대·콧방울·입술·미간) + 3D 안구·홍채(roughness 0.15)·눈꺼풀·속눈썹·눈썹 스트랜드
// · 다층 3D 헤어(스칼프 셸 + 리본 가닥 + 튜블러 락 + 날리는 잔머리) — hair_*.png 결·광택·알파 끝처리

export const FACE_LAYOUT = Object.freeze({ faceW: 0.164, faceH: 0.249 });

/* ════════════════════════ 에셋 키트 (텍스처·재질 공유) ════════════════════════ */
export async function createUALAssetKit(THREE, texBase) {
  const TL = new THREE.TextureLoader();
  const loadTex = (file, opt) => new Promise((res, rej) => {
    TL.load(texBase + file, (t) => {
      const o = opt || {};
      if (o.srgb) t.encoding = THREE.sRGBEncoding;
      if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
      if (o.clamp) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
      t.anisotropy = 4;
      res(t);
    }, undefined, () => rej(new Error('UAL asset texture load failed: ' + file)));
  });
  const loadJson = async (file) => {
    const r = await fetch(texBase + file);
    if (!r.ok) throw new Error('UAL asset json failed: ' + file);
    return r.json();
  };

  const files = {};
  const req = (key, file, opt) => { files[key] = loadTex(file, opt).then((t) => { T[key] = t; return t; }); };
  const T = {};
  // PBR 팩(pbr-pack-v45) — 단조 철·청동·가죽
  req('iron_diff', 'pbr/metal_iron_rusty_diff.webp', { srgb: true, repeat: true });
  req('iron_nor', 'pbr/metal_iron_rusty_nor.webp', { repeat: true });
  req('iron_rough', 'pbr/metal_iron_rusty_rough.webp', { repeat: true });
  req('iron_metal', 'pbr/metal_iron_rusty_metal.webp', { repeat: true });
  req('gold_diff', 'pbr/metal_gold_hammered_diff.webp', { srgb: true, repeat: true });
  req('gold_nor', 'pbr/metal_gold_hammered_nor.webp', { repeat: true });
  req('gold_rough', 'pbr/metal_gold_hammered_rough.webp', { repeat: true });
  req('gold_metal', 'pbr/metal_gold_hammered_metal.webp', { repeat: true });
  req('leather_diff', 'pbr/leather_brown_diff.webp', { srgb: true, repeat: true });
  req('leather_nor', 'pbr/leather_brown_nor.webp', { repeat: true });
  req('leather_rough', 'pbr/leather_brown_rough.webp', { repeat: true });
  req('cloth_crimson', 'pbr/cloth_crimson.png', { srgb: true, repeat: true });
  req('cloth_green', 'pbr/cloth_green.png', { srgb: true, repeat: true });
  req('cloth_indigo', 'pbr/cloth_indigo.png', { srgb: true, repeat: true });
  req('cloth_linen', 'pbr/cloth_linen.png', { srgb: true, repeat: true });
  req('cloth_dark', 'pbr/cloth_dark.png', { srgb: true, repeat: true });
  req('chainmail', 'pbr/chainmail.png', { srgb: true, repeat: true });
  req('hair_dark', 'tex/hair_dark.png', { srgb: true, clamp: true });
  req('hair_black', 'tex/hair_black.png', { srgb: true, clamp: true });
  req('hair_brown', 'tex/hair_brown.png', { srgb: true, clamp: true });
  req('hair_white', 'tex/hair_white.png', { srgb: true, clamp: true });
  req('hair_grey', 'tex/hair_grey.png', { srgb: true, clamp: true });

  const metals = { warrior: 'brown', archer: 'darkbrown', mage: 'bluegrey' };
  const classes = ['warrior', 'archer', 'mage'];
  const metas = {};
  for (const c of classes) {
    req(c + '_face', 'tex/' + c + '_face.png', { srgb: true, clamp: true });
    req(c + '_face_nor', 'tex/' + c + '_face_nor.png', { clamp: true });
    req(c + '_face_rough', 'tex/' + c + '_face_rough.png', { clamp: true });
    req('iris_' + c, 'tex/iris_' + c + '.png', { srgb: true, clamp: true });
    files[c + '_meta'] = loadJson('tex/' + c + '_face.json').then((j) => { metas[c] = j; return j; });
  }
  await Promise.all(Object.values(files));
  // 헤어 텍스처: 가로(U)는 반복 허용 — 스칼프 셸이 폭 방향으로 여러 타일(결)을 쓴다. 세로(V)는 끝단 페이드 유지를 위해 클램프 유지
  for (const hn of ['dark', 'black', 'brown', 'white', 'grey']) {
    T['hair_' + hn].wrapS = THREE.RepeatWrapping;
    T['hair_' + hn].needsUpdate = true;
  }

  const kit = { THREE, texBase, T, metas, mats: {} };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);

  // 공용 금속·가죽·천 재질
  kit.mats.steel = std({
    map: T.iron_diff, normalMap: T.iron_nor, roughnessMap: T.iron_rough, metalnessMap: T.iron_metal,
    color: 0x77818e, metalness: 1.0, roughness: 0.86, normalScale: new THREE.Vector2(1.5, 1.5), envMapIntensity: 1.25,
  });
  kit.mats.steelPlain = std({ // PBR 팩을 모티프로 절차 강철 (다크 단조 톤)
    normalMap: T.iron_nor, roughnessMap: T.iron_rough, metalnessMap: T.iron_metal,
    color: 0x646e7b, metalness: 1.0, roughness: 0.8, normalScale: new THREE.Vector2(1.1, 1.1), envMapIntensity: 1.3,
  });
  kit.mats.steelEdge = std({
    normalMap: T.iron_nor, normalScale: new THREE.Vector2(0.6, 0.6),
    color: 0xb4bfcd, metalness: 1.0, roughness: 0.38, envMapIntensity: 1.6,
  });
  kit.mats.blade = std({ color: 0xc8d2de, metalness: 1.0, roughness: 0.28, envMapIntensity: 1.8 });
  kit.mats.brass = std({
    map: T.gold_diff, normalMap: T.gold_nor, roughnessMap: T.gold_rough, metalnessMap: T.gold_metal,
    color: 0xc09a52, metalness: 1.0, roughness: 0.68, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 1.5,
  });
  kit.mats.silver = std({ color: 0xc9d2dc, metalness: 1.0, roughness: 0.3, envMapIntensity: 1.7, normalMap: T.gold_nor, normalScale: new THREE.Vector2(0.35, 0.35) });
  kit.mats.leather = std({ map: T.leather_diff, normalMap: T.leather_nor, roughnessMap: T.leather_rough, color: 0x8a6748, roughness: 1.0, metalness: 0.0, normalScale: new THREE.Vector2(1.3, 1.3), envMapIntensity: 0.6 });
  kit.mats.leatherDark = std({ map: T.leather_diff, normalMap: T.leather_nor, roughnessMap: T.leather_rough, color: 0x4d3828, roughness: 1.0, metalness: 0.0, normalScale: new THREE.Vector2(1.3, 1.3), envMapIntensity: 0.5 });
  kit.mats.leatherGreen = std({ map: T.leather_diff, normalMap: T.leather_nor, roughnessMap: T.leather_rough, color: 0x56603f, roughness: 1.0, metalness: 0.0, normalScale: new THREE.Vector2(1.3, 1.3), envMapIntensity: 0.5 });
  kit.mats.wood = std({ color: 0x3d2a1a, roughness: 0.82, metalness: 0.0, normalMap: T.leather_nor, normalScale: new THREE.Vector2(0.8, 0.8) });
  kit.mats.woodDark = std({ color: 0x261a10, roughness: 0.78, metalness: 0.0, normalMap: T.leather_nor, normalScale: new THREE.Vector2(0.8, 0.8) });
  kit.mats.clothCrimson = std({ map: T.cloth_crimson, color: 0xb8b8b8, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  kit.mats.clothGreen = std({ map: T.cloth_green, color: 0xa8a8a8, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  kit.mats.clothIndigo = std({ map: T.cloth_indigo, color: 0xb4b4b4, roughness: 0.93, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.35 });
  kit.mats.clothLinen = std({ map: T.cloth_linen, color: 0xb8b0a0, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  kit.mats.clothDark = std({ map: T.cloth_dark, color: 0x9a9a9a, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide, envMapIntensity: 0.3 });
  kit.mats.chain = std({ map: T.chainmail, color: 0x8e95a0, roughness: 0.58, metalness: 0.85, envMapIntensity: 1.0 });
  kit.mats.body = std({ map: T.chainmail, color: 0x4a4e56, roughness: 0.72, metalness: 0.55, envMapIntensity: 0.7 });
  kit.mats.runeGold = std({ color: 0x8a6a2e, metalness: 0.9, roughness: 0.45, emissive: 0x2a1c06, emissiveIntensity: 0.6, envMapIntensity: 1.2 });
  kit.mats.orb = std({ color: 0x7fd4ff, emissive: 0x3fb4ff, emissiveIntensity: 2.6, roughness: 0.15, metalness: 0.0, transparent: true, opacity: 0.94 });
  kit.mats.gem = std({ color: 0x4a86d8, emissive: 0x1d55b0, emissiveIntensity: 1.4, roughness: 0.15, metalness: 0.1 });

  // 범용 헤어 재질 (텍스처별, 알파 컷아웃 + 솔리드 튜브용)
  kit.hairMats = {};
  for (const hn of ['dark', 'black', 'brown', 'white', 'grey']) {
    kit.hairMats[hn + '_cut'] = std({ map: T['hair_' + hn], alphaTest: 0.16, side: THREE.DoubleSide, roughness: 0.42, metalness: 0.05, color: 0xffffff, envMapIntensity: 0.7 });
    kit.hairMats[hn + '_solid'] = std({ map: T['hair_' + hn], side: THREE.DoubleSide, roughness: 0.38, metalness: 0.08, color: 0xffffff, envMapIntensity: 0.85 });
    kit.hairMats[hn + '_wisp'] = std({ map: T['hair_' + hn], alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.42, metalness: 0.05, color: 0xffffff, envMapIntensity: 0.7 });
  }

  // 직업별 얼굴 재질
  for (const c of classes) {
    const skinC = new THREE.Color().setRGB(metas[c].skin[0] / 255, metas[c].skin[1] / 255, metas[c].skin[2] / 255);
    // sRGB → linear 보정 (r147: setRGB 는 linear 로 간주)
    skinC.convertSRGBToLinear();
    kit.mats[c + '_face'] = std({
      map: T[c + '_face'], normalMap: T[c + '_face_nor'], roughnessMap: T[c + '_face_rough'],
      color: c === 'archer' ? 0xcfc0b2 : (c === 'warrior' ? 0xf0e4d6 : 0xe4dbd0),
      roughness: 1.0, metalness: 0.0, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 0.5,
    });
    kit.mats[c + '_skin'] = std({ color: skinC.clone().multiplyScalar(1.0), roughness: 0.58, metalness: 0.0, envMapIntensity: 0.45, side: THREE.DoubleSide });
    kit.mats[c + '_skinDark'] = std({ color: skinC.clone().multiplyScalar(0.78), roughness: 0.55, metalness: 0.0, envMapIntensity: 0.45, side: THREE.DoubleSide });
    kit.mats[c + '_brow'] = std({ color: new THREE.Color(metas[c].hairColor).convertSRGBToLinear().multiplyScalar(0.75), roughness: 0.75, metalness: 0.0 });
    kit.mats[c + '_stubble'] = std({ color: skinC.clone().multiplyScalar(0.22), roughness: 0.85, metalness: 0.0 });
    kit.mats[c + '_lid'] = std({ color: skinC.clone().multiplyScalar(0.96), emissive: skinC.clone().multiplyScalar(0.10), roughness: 0.55, metalness: 0.0, envMapIntensity: 0.45, side: THREE.DoubleSide });
    kit.mats[c + '_lash'] = std({ color: 0x17120f, roughness: 0.62, metalness: 0.0 });
    kit.mats[c + '_sclera'] = phys({ color: 0xa79d8f, roughness: 0.30, metalness: 0.0, clearcoat: 0.50, clearcoatRoughness: 0.10, envMapIntensity: 0.55 });
    kit.mats[c + '_iris'] = phys({ map: T['iris_' + c], color: c === 'mage' ? 0xa7b4c0 : 0xffffff, roughness: 0.15, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 1.3, side: THREE.DoubleSide });
    kit.mats[c + '_glint'] = std({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.1 });
  }
  // 셸(두께 있는 곡면) 메시의 감기 방향이 국소적으로 뒤집혀도 컬링 구멍이 생기지 않도록 장비 재질은 양면 렌더
  for (const k of ['steel', 'steelPlain', 'steelEdge', 'blade', 'brass', 'silver', 'leather', 'leatherDark', 'leatherGreen', 'wood', 'woodDark', 'clothCrimson', 'clothGreen', 'clothIndigo', 'clothLinen', 'clothDark', 'chain', 'body', 'runeGold', 'gem', 'orb']) {
    if (kit.mats[k]) { kit.mats[k].side = THREE.DoubleSide; kit.mats[k].shadowSide = THREE.DoubleSide; }
  }
  kit.dispose = () => { for (const k in T) if (T[k] && T[k].dispose) T[k].dispose(); };
  return kit;
}

/* ════════════════════════ 3D 가면(얼굴) 블록 빌더 ════════════════════════ */
// ctx: { THREE, G, kit, mats, meta, anchors, cls, rnd }
export function buildFaceBlock(ctx) {
  const { THREE, G, mats, meta, anchors, cls } = ctx;
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });
  const H = anchors.head;                    // { c:[x,y,z], hx, hy, hz, minY }
  const FW = FACE_LAYOUT.faceW, FH = FACE_LAYOUT.faceH;
  const Y_CHIN = H.minY + 0.002;
  const C = [0, H.minY + H.hy, (H.minZ + H.maxZ) * 0.5];
  const DEG = Math.PI / 180;

  // 가면 로프트 프로파일: 높이 y → 반폭 rx · 전면 깊이 rz · 중심 cz (앵커 실측 두상에 맞춤)
  const RX_P = [[1.548, 0.014], [1.556, 0.038], [1.575, 0.059], [1.61, 0.073], [1.65, 0.0805], [1.70, 0.0855], [1.75, 0.087], [1.79, 0.083], [1.815, 0.068], [1.834, 0.026]];
  const RZ_P = [[1.548, 0.060], [1.57, 0.090], [1.61, 0.106], [1.66, 0.114], [1.70, 0.119], [1.75, 0.115], [1.79, 0.103], [1.815, 0.084], [1.834, 0.050]];
  const CZ_P = [[1.548, 0.010], [1.60, 0.006], [1.70, 0.004], [1.79, 0.000], [1.834, -0.010]];
  const rxAt = (y) => G.curve1(RX_P, y), rzAt = (y) => G.curve1(RZ_P, y), czAt = (y) => G.curve1(CZ_P, y);

  const CLASS_TUNE = {
    warrior: { jaw: 1.25, brow: 1.15, cheek: 1.0, orbit: 1.05, nose: 1.0, lip: 0.95, chin: 1.1 },
    archer: { jaw: 0.72, brow: 0.85, cheek: 1.1, orbit: 0.92, nose: 0.9, lip: 1.15, chin: 0.85 },
    mage: { jaw: 0.95, brow: 1.25, cheek: 0.9, orbit: 1.1, nose: 1.1, lip: 0.9, chin: 0.95 },
  }[cls];
  const gs = (u, v, cu, cv, su, sv, amp) => {
    const du = (u - cu) / su, dv = (v - cv) / sv;
    return amp * Math.exp(-0.5 * (du * du + dv * dv));
  };
  const uL = meta.eyeL[0], uR = meta.eyeR[0], vEye = (meta.eyeL[1] + meta.eyeR[1]) * 0.5;
  const vBrow = meta.browY, vTip = meta.noseTipY, vAlar = meta.alarY, vNoseB = meta.noseBaseY;
  const vMouth = meta.mouthY, vChin = meta.chinY, vHair = meta.hairlineY;

  /** 가면 정점 변위(m) — 턱선·광대·안와(눈 들어감)·콧대·콧방울·입술 돌출·미간 */
  function sculpt(u, v) {
    const T = CLASS_TUNE;
    let d = 0;
    d += gs(u, v, 0.5, vHair - 0.14, 0.24, 0.11, 0.0032);                              // 이마
    d += gs(u, v, 0.5, vBrow - 0.006, 0.05, 0.032, 0.0032 * T.brow);                    // 미간
    for (const s of [-1, 1]) {
      d += gs(u, v, 0.5 + s * 0.132, vBrow + 0.008, 0.115, 0.026, 0.0034 * T.brow);     // 눈썹 활
      const eU = s < 0 ? uL : uR;
      d += gs(u, v, eU, vEye, 0.082, 0.058, -0.0072 * T.orbit);                         // 안와 함몰
      d += gs(u, v, eU, vEye + 0.042, 0.075, 0.020, 0.0021 * T.brow);                   // 윗 눈꺼풀 위
      d += gs(u, v, eU, vEye - 0.066, 0.08, 0.022, -0.0016);                            // 눈 밑 홈
      d += gs(u, v, 0.5 + s * 0.30, vEye - 0.095, 0.085, 0.050, 0.0048 * T.cheek);      // 광대뼈
      d += gs(u, v, 0.5 + s * 0.22, vMouth + 0.085, 0.085, 0.055, 0.0030 * T.cheek);     // 볼 애플
      d += gs(u, v, 0.5 + s * 0.345, vMouth + 0.01, 0.060, 0.070, -0.0022);             // 볼 꺼짐
      d += gs(u, v, 0.5 + s * 0.44, vBrow + 0.06, 0.05, 0.08, -0.0018);                 // 관자놀이
      d += gs(u, v, 0.5 + s * 0.30, vChin + 0.105, 0.070, 0.052, 0.0028 * T.jaw);       // 턱각
      d += gs(u, v, 0.5 + s * 0.19, vChin + 0.055, 0.09, 0.030, 0.0022 * T.jaw);        // 턱선
      d += gs(u, v, 0.5 + s * 0.072, vAlar - 0.006, 0.032, 0.024, 0.0056 * T.nose);     // 콧방울
      d += gs(u, v, 0.5 + s * 0.105, vAlar - 0.014, 0.018, 0.028, -0.0022);             // 콧방울 주름
      d += gs(u, v, 0.5 + s * 0.036, vNoseB + 0.007, 0.020, 0.011, -0.0036);            // 콧구멍
      d += gs(u, v, 0.5 + s * 0.135, vMouth + 0.062, 0.028, 0.055, -0.0018);            // 팔자 주름
      d += gs(u, v, 0.5 + s * 0.112, vMouth, 0.026, 0.015, -0.0026);                    // 입꼬리
    }
    d += gs(u, v, 0.5, (vBrow + vTip) * 0.5, 0.030, 0.075, 0.0044 * T.nose);            // 콧대
    d += gs(u, v, 0.5, vTip + 0.055, 0.032, 0.045, 0.0048 * T.nose);                    // 콧등
    d += gs(u, v, 0.5, vTip, 0.040, 0.028, 0.0086 * T.nose);                            // 콧끝
    d += gs(u, v, 0.5, vNoseB - 0.022, 0.05, 0.018, -0.0022);                           // 코밑
    d += gs(u, v, 0.5, (vMouth + vNoseB) * 0.5, 0.018, 0.03, -0.0012);                  // 인중
    d += gs(u, v, 0.5, vMouth + 0.022, 0.105, 0.013, 0.0056 * T.lip);                   // 윗입술
    d += gs(u, v, 0.5, vMouth - 0.022, 0.095, 0.016, 0.0066 * T.lip);                   // 아랫입술
    d += gs(u, v, 0.5, vMouth, 0.10, 0.0044, -0.0030);                                  // 입술 사이
    d += gs(u, v, 0.5, vMouth - 0.056, 0.075, 0.018, -0.0020);                          // 턱 밑 홈
    d += gs(u, v, 0.5, vChin + 0.045, 0.085, 0.036, 0.0062 * T.chin);                   // 턱 끝
    const fade = G.smoothstep(0.0, 0.045, u) * (1 - G.smoothstep(0.955, 1.0, u)) * G.smoothstep(0.0, 0.04, v) * (1 - G.smoothstep(0.97, 1.0, v));
    return d * fade;
  }

  /** (lon°, y) → 가면 표면점 (변위 포함) */
  function pointAt(lonDeg, y) {
    const lam = lonDeg * DEG;
    const rx = rxAt(y), rz = rzAt(y), cz = czAt(y);
    const x = rx * Math.sin(lam), z = cz + rz * Math.cos(lam);
    const u = x / FW + 0.5, v = (y - Y_CHIN) / FH;
    const d = sculpt(u, v);
    const nx = Math.sin(lam) / Math.max(0.02, rx), nz = Math.cos(lam) / Math.max(0.02, rz);
    const nl = Math.hypot(nx, nz) || 1;
    return [x + (nx / nl) * d, y, z + (nz / nl) * d];
  }
  /** 면 UV → 가면 표면 Z */
  function zAt(u, v) {
    const y = Y_CHIN + v * FH, x = (u - 0.5) * FW;
    const rx = rxAt(y), rz = rzAt(y), cz = czAt(y);
    const sl = Math.max(-0.985, Math.min(0.985, x / rx));
    return cz + rz * Math.sqrt(1 - sl * sl) + sculpt(u, v);
  }
  function facePointUV(u, v) {
    return new THREE.Vector3((u - 0.5) * FW, Y_CHIN + v * FH, zAt(u, v));
  }

  /** 면 UV 지점의 가면 바깥 법선 (zAt 유한차분) */
  function faceNormal(u, v) {
    const e = 0.004;
    const zx = (zAt(Math.min(0.995, u + e), v) - zAt(Math.max(0.005, u - e), v)) / (2 * e * FW);
    const zy = (zAt(u, Math.min(0.995, v + e)) - zAt(u, Math.max(0.005, v - e))) / (2 * e * FH);
    return new THREE.Vector3(-zx, -zy, 1).normalize();
  }

  /** 스트랜드 리본 지오메트리: 3D 곡선(samples) + 바깥 법선(norms) → 결 텍스처가 흐르는 폭 있는 띠(뿌리 v=0 → 끝 v=1 페이드) */
  function strandGeo(samples, norms, widthFn, opts) {
    const o = opts || {};
    const curve = new THREE.CatmullRomCurve3(samples);
    const ns = samples.length, nv = o.nv || 12, nu = 2;
    const tile = o.vTile === undefined ? 1.0 : o.vTile;
    const curl = o.curl === undefined ? 0.0020 : o.curl;
    const fn = (a, b) => {
      const P = curve.getPoint(b), Tn = curve.getTangent(b).normalize();
      const fi = b * (ns - 1), i0 = Math.max(0, Math.min(ns - 2, Math.floor(fi))), tf = fi - i0;
      const N = norms[i0].clone().lerp(norms[Math.min(ns - 1, i0 + 1)], tf).normalize();
      const side = new THREE.Vector3().crossVectors(N, Tn);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0); else side.normalize();
      const cu = a - 0.5, w = widthFn(b);
      const bulge = curl * (1 - 4 * cu * cu) * (0.35 + 0.65 * b);
      return P.clone().addScaledVector(side, cu * w).addScaledVector(N, bulge);
    };
    return G.gridGeo(nu, nv, fn, (a, b) => [a, (1 - b) * tile], { flip: false });
  }

  // ── 1. 가면(마스크) 메쉬: 두상 앞면 곡률을 감싸는 셸 (정면 투영 UV = 실사 얼굴 텍스처)
  {
    const NU = 104, NV = 90, LON = 114, Y0 = 1.548, Y1 = 1.834;
    const fn = (a, b) => pointAt(-LON + a * 2 * LON, Y0 + (Y1 - Y0) * b);
    const uvFn = (a, b) => {
      const lon = (-LON + a * 2 * LON) * DEG, y = Y0 + (Y1 - Y0) * b;
      const rx = rxAt(y);
      const u = (rx * Math.sin(lon)) / FW + 0.5, v = (y - Y_CHIN) / FH;
      return [Math.max(0.006, Math.min(0.994, u)), Math.max(0.006, Math.min(0.994, v))];
    };
    add(G.gridGeo(NU, NV, fn, uvFn, { flip: false }), mats[cls + '_face']);
  }

  // ── 2. 뒤통수·측두 두상 캡(피부 톤) + 목
  {
    const NU = 30, NV = 22;
    const LON0 = 94 * DEG, LON1 = 266 * DEG, LAT0 = -79 * DEG, LAT1 = 79 * DEG;
    const fn = (a, b) => {
      const lam = LON0 + (LON1 - LON0) * a, phi = LAT0 + (LAT1 - LAT0) * b;
      const cp = Math.cos(phi);
      return [(H.hx + 0.0040) * cp * Math.sin(lam), C[1] + (H.hy + 0.0040) * Math.sin(phi), C[2] + (H.hz + 0.0044) * cp * Math.cos(lam)];
    };
    add(G.gridGeo(NU, NV, fn, null, { flip: false }), mats[cls + '_skin']);
    const neckY0 = H.minY - 0.085, neckY1 = H.minY + 0.032;
    const rings = [
      { y: neckY0, rx: 0.054, rz: 0.050, cz: 0.0 },
      { y: neckY0 + (neckY1 - neckY0) * 0.55, rx: 0.049, rz: 0.046, cz: 0.002 },
      { y: neckY1, rx: 0.047, rz: 0.044, cz: 0.004 },
    ];
    add(G.loftY(rings, 22), mats[cls + '_skin']);
  }

  // ── 3. 귀
  {
    for (const s of [-1, 1]) {
      const ear = G.sphere(1, 14, 10);
      G.trs(ear, [s * (H.hx - 0.0045), C[1] - 0.006, C[2] - 0.012], [0.05, s * -0.28, s * 0.10], [0.0092, 0.026, 0.0175]);
      add(ear, mats[cls + '_skin']);
      const lobe = G.sphere(1, 10, 8);
      G.trs(lobe, [s * (H.hx - 0.002), C[1] - 0.030, C[2] - 0.006], [0, 0, 0], [0.0068, 0.011, 0.010]);
      add(lobe, mats[cls + '_skin']);
    }
  }

  // ── 4. 3D 안구·홍채(글라스 roughness 0.15)·눈꺼풀(안구 곡률 밀착 얇은 껍질)·속눈썹
  const EYE_R = 0.0140;                          // 이 얼굴 비례(얼굴폭 0.164m)에 맞춘 안구 반지름
  const H_OPEN = 46 * DEG;                       // 눈매 가로 반각(안각까지)
  const EL_TOP = 23 * DEG, EL_BOT = 25 * DEG;    // 위·아래 눈꺼풀 경계 고도각(눈 중심 기준)
  {
    const lidMat = mats[cls + '_lid'];
    const lashMat = mats[cls + '_lash'];
    for (const s of [-1, 1]) {
      const eu = s < 0 ? uL : uR, ev = vEye;
      const surf = facePointUV(eu, ev);        // 안와 함몰면
      const c = new THREE.Vector3(surf.x, surf.y, surf.z - 0.0068);   // 안구 중심(안와 속에 앉힘 — 앞면이 안와 깊이와 비슷)
      // 안구 (sclera)
      add(G.trs(G.sphere(EYE_R, 28, 22), [c.x, c.y, c.z]), mats[cls + '_sclera']);
      // 홍채 캡 (정면 +Z, 살짝 모아보기)
      const IRIS_R = EYE_R * 1.006, IRIS_ANG = 0.443;     // 홍채 지름 ≈ 12mm
      const gazeX = -s * 0.085;
      const capFn = (a, b) => {
        const ang = a * IRIS_ANG, az = b * Math.PI * 2;
        const dx = Math.sin(ang) * Math.sin(az), dy = Math.sin(ang) * Math.cos(az), dz = Math.cos(ang);
        const v = new THREE.Vector3(dx + gazeX * a, dy + 0.03, dz).normalize();
        return [c.x + v.x * IRIS_R, c.y + v.y * IRIS_R, c.z + v.z * IRIS_R];
      };
      const capUv = (a, b) => {
        const ang = a * IRIS_ANG, az = b * Math.PI * 2;
        const sx = Math.sin(ang) * Math.sin(az) / Math.sin(IRIS_ANG), sy = Math.sin(ang) * Math.cos(az) / Math.sin(IRIS_ANG);
        return [0.5 + sx * 0.5, 0.5 + sy * 0.5];
      };
      add(G.gridGeo(8, 24, capFn, capUv, { flip: true }), mats[cls + '_iris']);
      // 각막 반사광 (좌상단 글린트 — 안구 표면에 밀착)
      const gx = -0.0034 * 1.2, gy = 0.0038 * 1.25;
      const gz = Math.sqrt(Math.max(0, EYE_R * EYE_R - gx * gx - gy * gy)) * 1.005;
      add(G.trs(G.sphere(0.00105, 8, 6), [c.x + gx * 1.2, c.y + gy * 1.25, c.z + gz], null, [1, 1, 0.55]), mats[cls + '_glint']);

      // 눈꺼풀: 안구 곡률에 바짝 밀착한 얇은 피부 껍질(두께 0.5~1.6mm). 눈매 = 아몬드 개구부(안각 ±H_OPEN)
      //  위 껍질: 위 경계 → 두정(86°), 아래 껍질: 저부(-86°) → 아래 경계. |h|>H_OPEN 구간은 경계가 적도(el=0)로 닫혀 구멍이 없다.
      const tilt = (h) => s * h / H_OPEN;                   // +1 = 바깥쪽 눈꼬리
      const elTopAt = (h) => EL_TOP * (1 - Math.pow(Math.min(1, Math.abs(h) / H_OPEN), 2.3)) * (1 + 0.12 * tilt(h));
      const elBotAt = (h) => -EL_BOT * (1 - Math.pow(Math.min(1, Math.abs(h) / H_OPEN), 2.0)) * (1 + 0.10 * tilt(h));
      const HMAX = 84 * DEG;
      const sph = (h, el, rr) => { const ce = Math.cos(el); return [c.x + rr * ce * Math.sin(h), c.y + rr * Math.sin(el), c.z + rr * ce * Math.cos(h)]; };
      const upperFn = (a, b) => {
        const h = (-1 + 2 * a) * HMAX, ah = Math.abs(h);
        const m = ah <= H_OPEN ? elTopAt(h) : 0;
        const el = m + (86 * DEG - m) * b;
        const dE = el - m;
        const rr = EYE_R + 0.00045 + 0.00090 * Math.exp(-Math.pow(dE / (8.5 * DEG), 2)) - 0.00026 * Math.exp(-Math.pow((dE - 14 * DEG) / (3.6 * DEG), 2));
        return sph(h, el, rr);
      };
      add(G.gridGeo(44, 14, upperFn, null, { flip: false }), lidMat);
      const lowerFn = (a, b) => {
        const h = (-1 + 2 * a) * HMAX, ah = Math.abs(h);
        const m = ah <= H_OPEN ? elBotAt(h) : 0;
        const el = -86 * DEG + (m + 86 * DEG) * b;
        const dE = m - el;
        const rr = EYE_R + 0.00042 + 0.00055 * Math.exp(-Math.pow(dE / (8 * DEG), 2));
        return sph(h, el, rr);
      };
      add(G.gridGeo(44, 12, lowerFn, null, { flip: true }), lidMat);

      // 윗 속눈썹 라인 (얇은 다크 튜브 — 눈꺼풀 경계에 밀착)
      const rimPts = [];
      for (let i = 0; i <= 22; i++) {
        const t = i / 22, h = (-0.94 + 1.88 * t) * H_OPEN;
        rimPts.push(new THREE.Vector3(...sph(h, elTopAt(h), EYE_R + 0.00125)));
      }
      add(G.tube(rimPts, (t) => 0.00010 + 0.00040 * (0.5 + 0.5 * Math.sin(t * Math.PI)), 34, 5), lashMat);
      // 아래 속눈썹 라인 (가늘고 안쪽만)
      const rimLow = [];
      for (let i = 0; i <= 18; i++) {
        const t = i / 18, h = (-0.80 + 1.60 * t) * H_OPEN;
        rimLow.push(new THREE.Vector3(...sph(h, elBotAt(h), EYE_R + 0.00095)));
      }
      add(G.tube(rimLow, (t) => 0.00006 + 0.00024 * (0.4 + 0.6 * Math.sin(t * Math.PI)), 24, 4), lashMat);
      // 위 속눈썹 가닥 (짧고 촘촘하게 위·앞으로 말림)
      for (let i = 0; i < 15; i++) {
        const t = i / 14, h = (-0.88 + 1.76 * t) * H_OPEN;
        const el = elTopAt(h);
        const rr0 = EYE_R + 0.00130, ce = Math.cos(el);
        const p0 = new THREE.Vector3(...sph(h, el, rr0));
        const radial = new THREE.Vector3(ce * Math.sin(h), Math.sin(el), ce * Math.cos(h));
        const len = (0.0034 + 0.0018 * Math.sin(t * Math.PI)) * ctx.rnd.jitter(0.8, 1.15);
        const dir = radial.clone().multiplyScalar(0.8).add(new THREE.Vector3(Math.sin(h) * 0.16, 0.62, 0.10)).normalize();
        const p1 = p0.clone().addScaledVector(dir, len * 0.55);
        const p2 = p0.clone().addScaledVector(dir, len).add(new THREE.Vector3(0, 0.0005, 0.0003));
        add(G.tube([p0, p1, p2], (tt) => 0.00024 * (1 - tt * 0.82), 5, 4), lashMat);
      }
    }
  }

  // ── 5. 3D 눈썹 스트랜드
  {
    const browMat = mats[cls + '_brow'];
    const N = cls === 'mage' ? 64 : 52;
    for (const s of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const row = i % 2 ? 1 : -1;
        const t = (Math.floor(i / 2) + 0.5) / (N / 2);   // 0 안쪽 → 1 바깥
        const u = 0.5 + s * (0.050 + t * 0.205);
        const arch = Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.012 - t * 0.016;
        const v = vBrow + arch + row * 0.0045 + ctx.rnd.jitter(-0.0025, 0.0025);
        const p0 = facePointUV(u, v); p0.z += 0.0007;
        const rise = (row > 0 ? 0.008 : -0.001) * (0.5 + 0.5 * (1 - t));
        const p1 = facePointUV(u + s * 0.018, v + rise * 0.6 + 0.003); p1.z += 0.0015;
        const p2 = facePointUV(u + s * 0.036, v + rise); p2.z += 0.0011;
        const len = ctx.rnd.jitter(0.7, 1.1);
        const q1 = p0.clone().lerp(p1, len), q2 = p0.clone().lerp(p2, len);
        add(G.tube([p0, q1, q2], (tt) => (cls === 'mage' ? 0.00062 : 0.00055) * (1 - tt * 0.7), 4, 4), browMat);
      }
    }
  }

  // ── 6. 수염 스트랜드 (전사 짧은 수염 / 마법사 장백수염)
  if (meta.beard === 'stubble') {
    for (let i = 0; i < 34; i++) {
      const s = i % 2 ? 1 : -1;
      const t = ctx.rnd.next();
      let u, v, len;
      if (i < 16) { u = 0.5 + (t - 0.5) * 0.19; v = vMouth + 0.045 + ctx.rnd.jitter(-0.006, 0.006); len = 0.011; }
      else if (i < 30) { u = 0.5 + s * (0.06 + t * 0.26); v = vMouth - 0.030 - t * 0.02; len = 0.013; }
      else { u = 0.5 + (t - 0.5) * 0.22; v = vChin + 0.05 + ctx.rnd.jitter(-0.012, 0.012); len = 0.014; }
      const p0 = facePointUV(u, v); p0.z += 0.0006;
      const p1 = p0.clone().add(new THREE.Vector3((u - 0.5) * 0.02, -len, 0.0012));
      const p2 = p0.clone().add(new THREE.Vector3((u - 0.5) * 0.05, -len * 1.9, 0.0005));
      add(G.tube([p0, p1, p2], (tt) => 0.00042 * (1 - tt * 0.8), 4, 3), mats[cls + '_stubble']);
    }
  } else if (meta.beard === 'long') {
    // 마법사 장백수염:
    //  ① 콧수염 — 코 아래 인중 양옆(v≈0.31~0.345)에서 시작해 윗입술 선(입술 경계 위 ~2mm)을 따라 옆으로 흐르고,
    //     입꼬리(±0.132) 바깥을 돌아 턱선 옆으로 처지는 리본 겹층(입술을 가리지 않음)
    //  ② 턱수염 — 아랫입술 아래 턱(chin) 앞면~턱선 밑(상단 v ≤ 0.126 < 아랫입술 경계 0.147)에서만 시작해
    //     가슴 앞으로 흘러내리며 한 점으로 모이는 겹겹 리본 + 코어 락
    const hm = ctx.kit.hairMats.white_cut, hmS = ctx.kit.hairMats.white_solid, hw = ctx.kit.hairMats.white_wisp;
    const hg = ctx.kit.hairMats.grey_cut, hgS = ctx.kit.hairMats.grey_solid, hgw = ctx.kit.hairMats.grey_wisp;
    const r = ctx.rnd;
    const nF = new THREE.Vector3(0, 0, 1);
    const lipTop = (ad) => 0.217 - 0.030 * Math.pow(Math.min(1, ad / 0.132), 1.8);   // 윗입술 경계 v(가로 위치별)
    const taperF = (b, a0, a1, cut) => (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, b * 1.25 + 0.06))) * (1 - cut * G.smoothstep(a0, a1, b));

    // ① 콧수염 (좌우 대칭, 4겹 + 짧은 콧등 밑 속턱)
    for (const s of [-1, 1]) {
      const layers = [
        { n: 9, w0: 0.0090, w1: 0.0115, lift: 0.0008, curl: 0.0014, mat: (i) => (i % 3 === 2 ? hg : hm), cut: 0.72 },
        { n: 10, w0: 0.0066, w1: 0.0088, lift: 0.0020, curl: 0.0018, mat: () => hm, cut: 0.72 },
        { n: 9, w0: 0.0048, w1: 0.0066, lift: 0.0030, curl: 0.0020, mat: (i) => (i % 4 === 3 ? hgw : hw), cut: 0.78 },
        { n: 6, w0: 0.0034, w1: 0.0048, lift: 0.0038, curl: 0.0020, mat: () => hw, cut: 0.80 },
      ];
      for (const L of layers) {
        for (let i = 0; i < L.n; i++) {
          const a1 = Math.max(0, Math.min(1, (i + 0.5) / L.n + r.jitter(-0.07, 0.07)));   // 0 인중 → 1 바깥
          const a2 = r.next(), a3 = r.next(), a4 = r.next(), a5 = r.next();
          const v0 = 0.342 - 0.032 * a2;                                                    // 코 밑 ~ 인중 위
          const hangLen = (0.050 + 0.080 * a5) * (0.75 + 0.38 * a1);
          const US = [0.009 + 0.028 * a1, 0.040 + 0.034 * a1 + r.jitter(-0.005, 0.005), 0.074 + 0.032 * a1 + r.jitter(-0.005, 0.005),
            0.106 + 0.030 * a1 + r.jitter(-0.005, 0.005), 0.134 + 0.034 * a1 + r.jitter(-0.007, 0.007), 0.150 + 0.036 * a1 + 0.026 * a5];
          const VS = [v0, G.lerp(v0, lipTop(0.05) + 0.015, 0.80) + r.jitter(-0.005, 0.004), lipTop(0.085) + 0.015 + r.jitter(-0.004, 0.005),
            lipTop(0.115) + 0.011 + r.jitter(-0.004, 0.005), lipTop(0.132) - 0.002 - 0.020 * a4, lipTop(0.132) - 0.014 - hangLen];
          const lifts = [L.lift, L.lift + 0.0005, L.lift + 0.0008, L.lift + 0.0011, L.lift + 0.0016, L.lift + 0.0030];
          const samples = [], norms = [];
          for (let k = 0; k < US.length; k++) {
            const uu = 0.5 + s * US[k], vv = Math.max(0.03, VS[k]);
            const n = faceNormal(uu, vv);
            samples.push(facePointUV(uu, vv).addScaledVector(n, lifts[k]));
            norms.push(n);
          }
          const w0 = G.lerp(L.w0, L.w1, a2);
          add(strandGeo(samples, norms, (b) => w0 * taperF(b, 0.62, 1.0, L.cut), { nv: 16, vTile: 0.95, curl: L.curl }), L.mat(i));
        }
      }
    }

    // ② 턱수염 스트랜드: 턱(chin)에서 시작해 아래로 흘러내리며 앞·안쪽으로 모인다
    function addChinStrand(du0, v0, len, w0, mat, conv, cut) {
      const u0 = 0.5 + du0;
      const p0 = facePointUV(u0, v0);
      const n0 = faceNormal(u0, v0);
      const start = p0.clone().addScaledVector(n0, 0.0014);
      const xT = du0 * 0.42 * FW + r.jitter(-0.006, 0.006);
      const zT = start.z + 0.026 + r.next() * 0.016;
      const ph = r.next() * 6.283, amp = r.jitter(0.002, 0.007);
      const F = [0, 0.18, 0.40, 0.66, 0.85, 1.0];
      const samples = [], norms = [];
      for (let k = 0; k < F.length; k++) {
        const f = F[k];
        if (k === 0) { samples.push(start.clone()); norms.push(n0.clone()); continue; }
        const x = G.lerp(start.x, xT, Math.pow(f, 1.15)) + Math.sin(f * 4.2 + ph) * amp * f;
        const y = start.y - len * Math.pow(f, 0.94);
        const z = G.lerp(start.z, zT, Math.pow(f, 0.75)) + 0.010 * Math.sin(Math.PI * f) * (0.4 + 0.5 * conv);
        samples.push(new THREE.Vector3(x, y, z));
        norms.push(n0.clone().lerp(nF, Math.min(1, f * 2.0)).normalize());
      }
      add(strandGeo(samples, norms, (b) => w0 * (0.46 + 0.54 * G.smoothstep(0.0, 0.18, b)) * (0.72 + 0.34 * Math.sin(Math.PI * Math.min(1, b * 1.2 + 0.06))) * (1 - cut * G.smoothstep(0.60, 1.0, b)), { nv: 16, vTile: 0.95, curl: 0.0018 }), mat);
    }
    // (A) 턱 앞면 — 아랫입술 바로 아래~턱 끝 (v0 ≤ 0.126 로 입술 아래 분리, 시작 높이를 엇갈리게)
    for (let i = 0; i < 18; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 8;
      const du0 = s * (0.006 + t * 0.104 + r.jitter(-0.008, 0.008));
      const vTop = 0.104 + 0.022 * t;                 // 뿌리 상단을 아치형으로 엇갈리게(입술 아래 분리 유지: 최대 0.126)
      const v0 = vTop - r.next() * 0.072;
      const len = 0.150 + r.next() * 0.085 - t * 0.03;
      addChinStrand(du0, v0, len, 0.0105 + r.next() * 0.0050, i % 4 === 3 ? hg : hm, 1.0, 0.70);
    }
    // (A″) 아랫입술 바로 아래 짧은 턱 밑머리(소울 패치) — 턱수염 상단 경계를 부드럽게 연결
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 3;
      const du0 = s * (0.004 + t * 0.056 + r.jitter(-0.006, 0.006));
      const v0 = 0.104 + r.next() * 0.020;
      const len = 0.042 + r.next() * 0.040;
      addChinStrand(du0, v0, len, 0.0060 + r.next() * 0.0030, i % 3 === 2 ? hg : hm, 0.9, 0.74);
    }
    // (A′) 턱 앞면 바깥 와이즈퍼 레이어 (짧고 가는 잔가닥으로 뿌리 경계를 자연스럽게)
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 7;
      const du0 = s * (0.010 + t * 0.135 + r.jitter(-0.01, 0.01));
      const v0 = 0.120 - r.next() * 0.060;
      const len = 0.070 + r.next() * 0.080;
      addChinStrand(du0, v0, len, 0.0048 + r.next() * 0.0030, i % 3 === 2 ? hgw : hw, 0.95, 0.78);
    }
    // (B) 턱 끝·턱선 밑 — 가장 긴 장백발(가슴 앞까지)
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 7;
      const du0 = s * (0.004 + t * 0.15 + r.jitter(-0.01, 0.01));
      const v0 = 0.030 + r.next() * 0.034;
      const len = 0.185 + r.next() * 0.095 - t * 0.055;
      addChinStrand(du0, v0, len, 0.011 + r.next() * 0.0055, i % 5 === 4 ? hg : hm, 1.0, 0.70);
    }
    // (C) 턱선 옆면
    for (let i = 0; i < 14; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 6;
      const du0 = s * (0.11 + t * 0.13 + r.jitter(-0.008, 0.008));
      const v0 = 0.055 + r.next() * 0.062;
      const len = 0.085 + r.next() * 0.075 - t * 0.02;
      addChinStrand(du0, v0, len, 0.0095 + r.next() * 0.0045, i % 4 === 3 ? hg : hm, 0.8, 0.72);
    }
    // (D) 구레나룻·옆구리 연결 잔가닥
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1;
      const t = (i >> 1) / 5;
      const du0 = s * (0.235 + t * 0.10 + r.jitter(-0.01, 0.01));
      const v0 = 0.10 + r.next() * 0.095;
      const len = 0.045 + r.next() * 0.05;
      addChinStrand(du0, v0, len, 0.0065 + r.next() * 0.0035, i % 3 === 2 ? hgw : hw, 0.7, 0.78);
    }
    // (E) 코어 락 — 턱 밑에서 가슴 앞으로 떨어지는 굵은 락(속 비침 방지)
    for (let i = 0; i < 4; i++) {
      const s = i % 2 ? 1 : -1;
      const du0 = s * (0.02 + (i >> 1) * 0.05);
      const u0 = 0.5 + du0, v0 = 0.045;
      const p0 = facePointUV(u0, v0); const n0 = faceNormal(u0, v0);
      const st = p0.clone().addScaledVector(n0, 0.001);
      const len = 0.19 + (i >> 1) * 0.03;
      const pts = [st,
        new THREE.Vector3(st.x * 0.9, st.y - len * 0.25, st.z + 0.016),
        new THREE.Vector3(st.x * 0.65, st.y - len * 0.58, st.z + 0.030),
        new THREE.Vector3(st.x * 0.45, st.y - len * 0.86, st.z + 0.034),
        new THREE.Vector3(st.x * 0.35, st.y - len, st.z + 0.030)];
      add(G.tube(pts, (t) => 0.0075 * (1.0 - 0.62 * t), 18, 6, { tileV: 2.6, tileU: 1 }), i % 2 ? hgS : hmS);
    }
  }

  // ── 7. 마법사 서클릿 (얇은 은띠 + 이마 보석)
  if (cls === 'mage') {
    const bandPts = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20, u = 0.5 + (t - 0.5) * 0.72;
      const v = vHair - 0.085 - 0.018 * Math.sin(Math.PI * t);
      const p = facePointUV(u, v); p.z += 0.004; p.y += 0.001;
      bandPts.push(p);
    }
    add(G.tube(bandPts, 0.0036, 40, 6), mats.silver);
    const g0 = facePointUV(0.5, vHair - 0.088); g0.z += 0.009;
    add(G.trs(G.sphere(0.0062, 12, 10), [g0.x, g0.y, g0.z], null, [1, 1.25, 0.5]), mats.gem);
    add(G.trs(G.torus(0.0075, 0.0016, 6, 16), [g0.x, g0.y, g0.z], null, [1, 1.25, 1]), mats.silver);
  }

  const group = packItems(ctx, items);
  return [{ bone: 'DEF-head', group }];
}

/* ════════════════════════ 다층 3D 헤어 블록 빌더 ════════════════════════ */
// 초코 여신 방식: 스칼프 셸(헤어라인 형태) + 겹겹의 리본 가닥(결·광택 텍스처 + 알파 끝처리) + 튜블러 락 + 날리는 잔머리.
// 모든 가닥은 헤어라인(hairLatMin) 밖 얼굴 영역을 침범하지 않도록 경로를 제한한다.
export function buildHairBlock(ctx, variant) {
  const { THREE, G, mats, anchors, cls, kit } = ctx;
  const items = [];
  const add = (geo, mat) => items.push({ geo, mat });
  const H = anchors.head;
  const C = new THREE.Vector3(0, H.minY + H.hy + 0.005, (H.minZ + H.maxZ) * 0.5 - 0.002);
  const DEG = Math.PI / 180;
  const r = ctx.rnd;

  // 두피 곡률(타원체 반지름) — 직업별. 전사는 머리카락층을 낮춰 정수리가 솟지 않게 한다
  const CFG = {
    warrior: { tex: 'black', under: 'dark', rx: H.hx + 0.0085, ry: H.hy + 0.0095, rz: H.hz + 0.0105 },
    archer: { tex: 'brown', under: 'brown', rx: H.hx + 0.0105, ry: H.hy + 0.0155, rz: H.hz + 0.0125 },
    mage: { tex: 'white', under: 'grey', rx: H.hx + 0.0105, ry: H.hy + 0.0155, rz: H.hz + 0.0125 },
  }[cls];
  const RX = CFG.rx, RY = CFG.ry, RZ = CFG.rz;
  const hairCut = kit.hairMats[CFG.tex + '_cut'];
  const hairSolid = kit.hairMats[CFG.tex + '_solid'];
  const hairUnder = kit.hairMats[CFG.under + '_cut'];
  const hairUnderSolid = kit.hairMats[CFG.under + '_solid'];

  // 헤어라인(도(°)) — 정면 이마 46° · 관자놀이 42° · 귀 위 4° · 옆 -16° · 뒤통수/목덜미 -52°
  const HAIRLINE = [[0, 46], [26, 49], [44, 46], [56, 34], [64, 18], [72, 2], [84, -14], [100, -24], [125, -34], [150, -46], [180, -52]];
  const hairLatMin = (lonDeg) => G.curve1(HAIRLINE, Math.abs(((lonDeg + 540) % 360) - 180));

  const dirOf = (lonDeg, latDeg) => {
    const la = lonDeg * DEG, ph = latDeg * DEG, cp = Math.cos(ph);
    return new THREE.Vector3(cp * Math.sin(la), Math.sin(ph), cp * Math.cos(la));
  };
  const ellFromDir = (d, off) => new THREE.Vector3(d.x * (RX + off), C.y + d.y * (RY + off), C.z + d.z * (RZ + off));
  const ell = (lonDeg, latDeg, off) => ellFromDir(dirOf(lonDeg, latDeg), off);
  const slerpDir = (a, b, t) => {
    const dot = Math.max(-1, Math.min(1, a.dot(b)));
    const ang = Math.acos(dot);
    if (ang < 1e-4) return a.clone();
    const s = Math.sin(ang);
    return a.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).add(b.clone().multiplyScalar(Math.sin(t * ang) / s)).normalize();
  };
  const ellNormal = (P) => new THREE.Vector3((P.x - 0) / (RX * RX), (P.y - C.y) / (RY * RY), (P.z - C.z) / (RZ * RZ)).normalize();

  /** 스칼프 셸 — 헤어라인 형태의 베이스 캡 (반구 아님) */
  {
    const NU = 72, NV = 22;
    const fn = (a, b) => {
      const lon = -180 + a * 360;
      const lmin = hairLatMin(lon) * DEG;
      const lat = lmin + (86 * DEG - lmin) * b;
      const cp = Math.cos(lat);
      return [RX * cp * Math.sin(lon * DEG), C.y + RY * Math.sin(lat), C.z + RZ * cp * Math.cos(lon * DEG)];
    };
    add(G.gridGeo(NU, NV, fn, (a, b) => [a * 3.0, 0.16 + 0.82 * b], { flip: false, wrapU: true }), hairUnderSolid);
  }

  /** 리본 가닥: 경로(samples)를 따라 폭 있는 띠. 가운데가 살짝 바깥으로 볼록해 스칼프에 안 붙는다 */
  function addRibbon(samples, widthFn, mat, opts) {
    const o = opts || {};
    const curve = new THREE.CatmullRomCurve3(samples);
    const nv = o.nv || Math.max(8, samples.length * 2), nu = 2;
    const tile = o.vTile || 1.0;
    const fn = (a, b) => {
      const P = curve.getPoint(b), Tn = curve.getTangent(b).normalize();
      const nrm = ellNormal(P);
      let side = new THREE.Vector3().crossVectors(Tn, nrm);
      if (side.lengthSq() < 1e-8) side.set(1, 0, 0); else side.normalize();
      const cu = a - 0.5, w = widthFn(b);
      const curl = (o.curl === undefined ? 0.004 : o.curl) * (0.25 - cu * cu) * 4 * (0.45 + 0.55 * b);
      return P.clone().addScaledVector(side, cu * w).addScaledVector(nrm, curl);
    };
    add(G.gridGeo(nu, nv, fn, (a, b) => [a, b * tile], { flip: false }), mat);
  }
  function addTubeLock(samples, r0, r1, mat, seg) {
    add(G.tube(samples, (t) => r0 + (r1 - r0) * Math.pow(t, 0.8), seg || 18, 6, { tileV: 2.4, tileU: 1 }), mat || hairSolid);
  }
  const taper = (w, start, end) => (b) => w * (0.85 + 0.22 * Math.sin(Math.min(1, b * 1.25) * Math.PI)) * (1 - 0.82 * G.smoothstep(start, end, b));

  // ══════════ WARRIOR: 맨얼굴 + 두피에 밀착해 뒤로 쓸어 넘긴 3D 흑발 + 낮게 흐르는 잔머리 ══════════
  if (cls === 'warrior') {
    // (a) 이마·정수리 → 뒤통수로 쓸어 넘긴 리본층 (3겹 — 두피 곡률에 밀착, 끝단 각도 낮춤)
    for (const L of [
      { n: 34, off0: 0.0015, off1: 0.0060, w: 0.023, mat: hairCut, tl: 0.35 },
      { n: 26, off0: 0.0045, off1: 0.0100, w: 0.019, mat: hairUnder, tl: 0.44 },
      { n: 18, off0: 0.0080, off1: 0.0125, w: 0.015, mat: hairCut, tl: 0.50 },
    ]) {
      for (let i = 0; i < L.n; i++) {
        const lon0 = -76 + (i + 0.5) / L.n * 152 + r.jitter(-4, 4);
        const lat0 = 44 + r.next() * 24;
        const d0 = dirOf(lon0, lat0);
        const d1 = dirOf(180 + r.jitter(-40, 40), 12 + r.next() * 30);
        const samples = [];
        const NS = 9;
        for (let k = 0; k <= NS; k++) {
          const s = k / NS;
          const d = slerpDir(d0, d1, s);
          const off = G.lerp(L.off0, L.off1, s) + 0.0030 * Math.sin(s * Math.PI);
          samples.push(ellFromDir(d, off));
        }
        addRibbon(samples, taper(L.w, L.tl, 1.0), L.mat, { curl: 0.0035 });
      }
    }
    // (b) 정수리·옆·뒤 → 헤어라인으로 흐르는 짧은 리본층 (밀도 보강)
    for (let i = 0; i < 34; i++) {
      const lon0 = -180 + (i + 0.5) / 34 * 360 + r.jitter(-7, 7);
      const lmin = hairLatMin(lon0);
      const lat0 = 58 + r.next() * 24;
      if (lat0 <= lmin + 8) continue;
      const samples = [];
      for (let k = 0; k <= 6; k++) {
        const s = k / 6;
        const lat = G.lerp(lat0, Math.max(lmin + 1, lat0 - 66), s);
        const lon = lon0 + 7 * s * Math.sin(i);
        samples.push(ell(lon, lat, 0.0035 + 0.0050 * s + 0.0025 * Math.sin(s * Math.PI)));
      }
      addRibbon(samples, taper(0.022, 0.5, 1.0), i % 4 === 0 ? hairUnder : hairCut, { curl: 0.003 });
    }
    // (c) 정수리→뒤로 흐르는 튜블러 락 6개 (두피에 낮게 붙어 뒤로 넘어감)
    for (let i = 0; i < 6; i++) {
      const lon0 = -52 + i * 20.8 + r.jitter(-4, 4), lat0 = 52 + r.next() * 14;
      const d0 = dirOf(lon0, lat0), d1 = dirOf(180 + r.jitter(-26, 26), 16 + r.next() * 20);
      const samples = [];
      for (let k = 0; k <= 7; k++) { const s = k / 7; samples.push(ellFromDir(slerpDir(d0, d1, s), 0.0060 + 0.0045 * Math.sin(s * Math.PI))); }
      addTubeLock(samples, 0.0048, 0.0010, i % 3 === 0 ? hairSolid : hairUnderSolid);
    }
    // (d) 앞·옆에서 뒤로 낮게 흐르는 잔머리 9가닥 (끝단이 두피 곡률을 따라 뒤로 넘어감)
    for (let i = 0; i < 9; i++) {
      const sideSign = i % 4 === 3 ? -1 : 1;
      const lon0 = sideSign * (16 + r.next() * 46), lat0 = 46 + r.next() * 18;
      const d0 = dirOf(lon0, lat0);
      const d1 = dirOf(sideSign * (110 + r.next() * 36), 16 + r.next() * 18);
      const samples = [];
      const NS = 6;
      for (let k = 0; k <= NS; k++) {
        const s = k / NS;
        const d = slerpDir(d0, d1, s);
        samples.push(ellFromDir(d, 0.0055 + 0.0060 * s + 0.0020 * Math.sin(s * Math.PI)));
      }
      addRibbon(samples, taper(0.012, 0.2, 1.0), hairCut, { curl: 0.0025, nv: 10 });
      if (i % 3 === 0) addTubeLock(samples, 0.0024, 0.0005, hairSolid, 12);
    }
    // (e) 이마 위 짧은 앞머리 숱 (정수리 가르마에서 옆·뒤로 쓸어 넘김)
    for (let i = 0; i < 10; i++) {
      const s = i % 2 ? 1 : -1;
      const lon0 = s * (8 + (i >> 1) * 12 + r.jitter(-3, 3)), lat0 = 52 + r.next() * 6;
      const d0 = dirOf(lon0, lat0);
      const d1 = dirOf(s * (40 + (i >> 1) * 8 + r.next() * 8), 47 + r.next() * 5);
      const samples = [];
      for (let k = 0; k <= 5; k++) { const t = k / 5; samples.push(ellFromDir(slerpDir(d0, d1, t), 0.0045 + 0.0040 * t + 0.0015 * Math.sin(t * Math.PI))); }
      addRibbon(samples, taper(0.013, 0.1, 1.0), hairCut, { curl: 0.002, nv: 8 });
    }
  }

  // ══════════ ARCHER: 앞머리→뒤통수 묶은 갈색 머리 + 땋은 꼬리 + 옆머리 가닥 ══════════
  if (cls === 'archer') {
    const GD = dirOf(180, 22);
    const GATHER = ellFromDir(GD, 0.006);
    // (a) 앞머리·정수리 → 묶음점 (2겹)
    for (const L of [{ n: 26, off: 0.002, w: 0.026, mat: hairUnder }, { n: 22, off: 0.009, w: 0.022, mat: hairCut }]) {
      for (let i = 0; i < L.n; i++) {
        const lon0 = -80 + (i + 0.5) / L.n * 160 + r.jitter(-4, 4);
        const lmin = hairLatMin(lon0);
        const lat0 = Math.max(lmin + 3, 47 + r.next() * 16);
        const d0 = dirOf(lon0, lat0);
        const d1 = dirOf(180 + r.jitter(-8, 8), 22 + r.jitter(-5, 5));
        const samples = [];
        for (let k = 0; k <= 7; k++) {
          const s = k / 7;
          const d = slerpDir(d0, d1, s);
          // 위로 옹기종기 솟은 호 → 묶음점
          const lift = 0.020 * Math.sin(Math.PI * Math.min(1, s * 1.05)) * (0.5 + 0.5 * Math.abs(lon0) / 80);
          samples.push(ellFromDir(d, L.off + 0.006 * Math.sin(s * Math.PI) + lift * 0.5));
        }
        addRibbon(samples, (b) => L.w * (1 - 0.74 * G.smoothstep(0.72, 1, b)), L.mat, { curl: 0.003 });
      }
    }
    // (b) 옆·뒤통수 → 묶음점
    for (let i = 0; i < 20; i++) {
      const sSign = i % 2 ? 1 : -1;
      const lon0 = sSign * (82 + (i >> 1) / 10 * 98);
      const lat0 = 52 + r.next() * 28;
      const d0 = dirOf(lon0, lat0), d1 = dirOf(180 + r.jitter(-8, 8), 22 + r.jitter(-4, 4));
      const samples = [];
      for (let k = 0; k <= 7; k++) { const s = k / 7; samples.push(ellFromDir(slerpDir(d0, d1, s), 0.006 + 0.007 * Math.sin(s * Math.PI))); }
      addRibbon(samples, (b) => 0.024 * (1 - 0.72 * G.smoothstep(0.72, 1, b)), i % 3 === 0 ? hairUnder : hairCut, { curl: 0.003 });
    }
    // (c) 묶음 띠 (청동)
    {
      const tiePts = [];
      for (let i = 0; i <= 16; i++) {
        const a = i / 16 * Math.PI * 2;
        tiePts.push(new THREE.Vector3(GATHER.x + 0.022 * Math.cos(a), GATHER.y + 0.018 * Math.sin(a), GATHER.z - 0.006));
      }
      add(G.tube(tiePts, 0.0055, 24, 6, { closed: true }), mats.brass);
    }
    // (d) 뒤로 흐르는 굵은 땋은 머리 (2줄 인터리브 + 끝 잔가닥)
    {
      const spine = [
        GATHER.clone().add(new THREE.Vector3(0, 0.0, -0.014)),
        new THREE.Vector3(0.0, C.y - 0.085, C.z - 0.142),
        new THREE.Vector3(0.0, C.y - 0.215, C.z - 0.158),
        new THREE.Vector3(0.008, C.y - 0.335, C.z - 0.146),
        new THREE.Vector3(0.006, C.y - 0.425, C.z - 0.132),
      ];
      const baseCurve = new THREE.CatmullRomCurve3(spine);
      for (let strand = 0; strand < 2; strand++) {
        const pts = [];
        for (let k = 0; k <= 24; k++) {
          const t = k / 24, P = baseCurve.getPoint(t);
          const wave = Math.sin(t * Math.PI * 2 * 4.4 + strand * Math.PI) * 0.023 * Math.min(1, t * 2.2);
          pts.push(new THREE.Vector3(P.x + wave, P.y, P.z - 0.007 * Math.cos(t * Math.PI * 2 * 4.4 + strand * Math.PI)));
        }
        add(G.tube(pts, (t) => 0.024 * (0.50 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.08))) * (1 - 0.72 * G.smoothstep(0.72, 1, t)), 46, 8, { tileV: 4.5, tileU: 1.5 }), hairSolid);
      }
      for (let i = 0; i < 7; i++) {
        const end = baseCurve.getPoint(1);
        const dir = new THREE.Vector3(r.jitter(-0.35, 0.35), -1, r.jitter(-0.25, 0.1)).normalize();
        const s0 = end.clone().add(new THREE.Vector3(r.jitter(-0.02, 0.02), 0.02, 0));
        addRibbon([s0, s0.clone().addScaledVector(dir, 0.045), s0.clone().addScaledVector(dir, 0.095 + r.next() * 0.035)], taper(0.016, 0.1, 1.0), hairCut, { curl: 0.002, nv: 6 });
      }
    }
    // (e) 얼굴 옆·관자놀이로 흐르는 3D 가닥 (후드 OFF 실루엣)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const p0 = ell(s * (71 + i * 7), 27 + i * 5, 0.012);
        const p1 = new THREE.Vector3(s * (0.085 + i * 0.010), C.y - 0.075, 0.030 - i * 0.012);
        const p2 = new THREE.Vector3(s * (0.090 + i * 0.008), C.y - 0.16, 0.040 - i * 0.008);
        const p3 = new THREE.Vector3(s * (0.080 + i * 0.012), C.y - 0.245 - i * 0.02, 0.040);
        add(G.tube([p0, p1, p2, p3], (t) => 0.0086 * (1 - 0.82 * t), 18, 6, { tileV: 2.6 }), hairSolid);
        addRibbon([p0, p1, p2, p3], taper(0.021, 0.55, 1.0), hairCut, { curl: 0.004 });
      }
      for (let i = 0; i < 3; i++) {
        const p0 = ell(s * (64 + i * 6), 40 + i * 4, 0.010);
        const p1 = new THREE.Vector3(s * (0.077 + i * 0.004), C.y - 0.032, 0.072 - i * 0.006);
        const p2 = new THREE.Vector3(s * (0.083 + i * 0.003), C.y - 0.095, 0.068 - i * 0.006);
        addRibbon([p0, p1, p2], taper(0.014, 0.2, 1.0), hairCut, { curl: 0.003, nv: 6 });
      }
    }
    // (f) 정수리 → 묶음점 튜블러 락 4개
    for (let i = 0; i < 4; i++) {
      const sSign = i % 2 ? 1 : -1, lon0 = sSign * (24 + (i >> 1) * 36), lat0 = 66 + r.next() * 10;
      const d0 = dirOf(lon0, lat0), d1 = dirOf(180, 22);
      const samples = [];
      for (let k = 0; k <= 7; k++) { const s = k / 7; samples.push(ellFromDir(slerpDir(d0, d1, s), 0.013 + 0.008 * Math.sin(s * Math.PI))); }
      addTubeLock(samples, 0.0072, 0.0016, hairSolid);
    }
  }

  // ══════════ MAGE: 정수리 가르마 → 양옆·뒤로 흐르는 장백발 + 가슴 앞 흰 가닥 ══════════
  if (cls === 'mage') {
    // (a) 정수리 가르마에서 양옆·뒤로 흐른 뒤 어깨로 낙하하는 긴 리본 (회색 언더 + 흰 겉)
    for (const L of [{ n: 20, off: 0.002, w: 0.034, mat: hairUnder, len: 0.30, wave: 0.012 }, { n: 26, off: 0.009, w: 0.030, mat: hairCut, len: 0.34, wave: 0.020 }, { n: 14, off: 0.016, w: 0.024, mat: hairCut, len: 0.38, wave: 0.026 }]) {
      for (let i = 0; i < L.n; i++) {
        const sSign = i % 2 ? 1 : -1;
        const lon0 = sSign * (4 + r.next() * 26), lat0 = 66 + r.next() * 16;
        const anchor = dirOf(sSign * (74 + r.next() * 30), 10 + r.next() * 16);
        const d0 = dirOf(lon0, lat0);
        const samples = [];
        // Phase A: 정수리 → 옆 관자/뒤 (구면 보간)
        for (let k = 0; k <= 5; k++) {
          const s = k / 5;
          samples.push(ellFromDir(slerpDir(d0, anchor, s * 0.92 + 0.08), L.off + 0.007 * Math.sin(s * Math.PI)));
        }
        // Phase B: 낙하 + 물결
        const base = samples[samples.length - 1].clone();
        const radial = new THREE.Vector3(anchor.x, 0, anchor.z).normalize();
        const len = L.len * (0.85 + r.next() * 0.3), wave = L.wave * (0.6 + r.next() * 0.7);
        for (let k = 1; k <= 6; k++) {
          const d = k / 6;
          const p = base.clone();
          p.addScaledVector(radial, 0.030 * d);
          p.y -= len * Math.pow(d, 1.15);
          p.x += Math.sin(d * 6.5 + i * 1.7) * wave * d;
          p.z += Math.cos(d * 5.5 + i * 1.1) * wave * 0.7 * d - 0.012 * d;
          samples.push(p);
        }
        addRibbon(samples, taper(L.w, 0.62, 1.0), L.mat, { curl: 0.005, vTile: 1.3 });
      }
    }
    // (b) 옆·뒤통수에서 곧게 흘러내리는 긴 리본
    for (let i = 0; i < 34; i++) {
      const lon0 = -180 + (i + 0.5) / 34 * 360 + r.jitter(-6, 6);
      const a = Math.abs(((lon0 + 540) % 360) - 180);
      if (a < 62) continue;
      const lmin = hairLatMin(lon0);
      const lat0 = 55 + r.next() * 26;
      const samples = [];
      for (let k = 0; k <= 5; k++) { const s = k / 5; samples.push(ell(lon0 + r.jitter(-4, 4) * 0.2, G.lerp(lat0, lmin, s), 0.006 + 0.010 * s + 0.005 * Math.sin(s * Math.PI))); }
      const base = samples[samples.length - 1].clone();
      const radial = new THREE.Vector3(Math.sin(lon0 * DEG), 0, Math.cos(lon0 * DEG));
      const len = 0.16 + r.next() * 0.18, wave = 0.012 + r.next() * 0.014;
      for (let k = 1; k <= 6; k++) {
        const d = k / 6, p = base.clone();
        p.addScaledVector(radial, 0.028 * d);
        p.y -= len * Math.pow(d, 1.1);
        p.x += Math.sin(d * 6 + i) * wave * d;
        p.z += Math.cos(d * 5 + i * 1.3) * wave * 0.7 * d;
        samples.push(p);
      }
      addRibbon(samples, taper(0.032, 0.6, 1.0), i % 4 === 0 ? hairUnder : hairCut, { curl: 0.005, vTile: 1.3 });
    }
    // (c) 가슴 앞으로 흘러내린 흰 앞머리·옆머리 3가닥씩 (리본 + 튜블러 락)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const p0 = ell(s * (68 + i * 7 + r.jitter(-2, 2)), 30 + i * 5, 0.013);
        const spread = 0.013 * i;
        const wv = 0.006 * (i + 1);
        const p1 = new THREE.Vector3(s * (0.086 + spread), C.y - 0.02, 0.066 - spread * 0.4);
        const p2 = new THREE.Vector3(s * (0.100 + spread + wv), C.y - 0.15, 0.092 - spread * 0.3);
        const p3 = new THREE.Vector3(s * (0.094 + spread * 1.2 - wv), C.y - 0.285 - i * 0.02, 0.104 - spread * 0.2);
        const p4 = new THREE.Vector3(s * (0.086 + spread * 1.4 + wv), C.y - 0.385 - i * 0.03, 0.094);
        addRibbon([p0, p1, p2, p3, p4], taper(0.030, 0.6, 1.0), hairCut, { curl: 0.005, vTile: 1.35 });
        if (i !== 1) add(G.tube([p0, p1, p2, p3, p4], (t) => 0.0088 * (1 - 0.80 * t), 22, 6, { tileV: 3.4, tileU: 1.4 }), hairSolid);
      }
      for (let i = 0; i < 3; i++) {
        const p0 = ell(s * (62 + i * 6), 42 + i * 4, 0.008);
        const p1 = new THREE.Vector3(s * (0.077 + i * 0.004), C.y - 0.040, 0.074 - i * 0.005);
        const p2 = new THREE.Vector3(s * (0.084 + i * 0.004), C.y - 0.125, 0.078 - i * 0.007);
        addRibbon([p0, p1, p2], taper(0.015, 0.2, 1.0), hairCut, { curl: 0.003, nv: 6, vTile: 1.1 });
      }
    }
    // (d) 튜블러 락 (옆·뒤 실루엣) + 날리는 잔머리
    for (let i = 0; i < 12; i++) {
      const lon0 = -170 + i * 30.5 + r.jitter(-7, 7);
      const a = Math.abs(((lon0 + 540) % 360) - 180);
      if (a < 70) continue;
      const lmin = hairLatMin(lon0), lat0 = 56 + r.next() * 22;
      const samples = [];
      for (let k = 0; k <= 5; k++) { const s = k / 5; samples.push(ell(lon0, G.lerp(lat0, lmin, s), 0.016 + 0.007 * Math.sin(s * Math.PI))); }
      const base = samples[samples.length - 1].clone();
      const radial = new THREE.Vector3(Math.sin(lon0 * DEG), 0, Math.cos(lon0 * DEG));
      for (let k = 1; k <= 5; k++) {
        const d = k / 5, p = base.clone();
        p.addScaledVector(radial, 0.030 * d); p.y -= 0.22 * Math.pow(d, 1.05);
        p.x += Math.sin(d * 6 + i) * 0.012 * d; p.z += Math.cos(d * 5 + i) * 0.010 * d;
        samples.push(p);
      }
      addTubeLock(samples, 0.0088, 0.0016, i % 3 === 0 ? hairUnderSolid : hairSolid, 20);
    }
    for (let i = 0; i < 10; i++) {
      const lon0 = -160 + i * 32 + r.jitter(-8, 8);
      const a = Math.abs(((lon0 + 540) % 360) - 180);
      if (a < 88) continue;
      const base = ell(lon0, 58 + r.next() * 12, 0.022);
      const dir = new THREE.Vector3(Math.sin(lon0 * DEG) * 0.65 + r.jitter(-0.25, 0.25), -0.85, Math.cos(lon0 * DEG) * 0.6).normalize();
      const len = 0.10 + r.next() * 0.07;
      const samples = [base, base.clone().addScaledVector(dir, len * 0.4).add(new THREE.Vector3(0.010, 0, 0.006)),
        base.clone().addScaledVector(dir, len * 0.75).add(new THREE.Vector3(-0.012, 0.008, 0.012)),
        base.clone().addScaledVector(dir, len).add(new THREE.Vector3(0.014, 0.012, 0.004))];
      addRibbon(samples, taper(0.012, 0.1, 1.0), hairCut, { curl: 0.003, nv: 7 });
    }
  }

  const group = packItems(ctx, items);
  return [{ bone: 'DEF-head', group }];
}

/* ════════════════════════ 공용 패커 ════════════════════════ */
export function packItems(ctx, items) {
  const { THREE, G } = ctx;
  const byMat = new Map();
  for (const it of items) {
    if (!it || !it.geo) continue;
    if (!byMat.has(it.mat)) byMat.set(it.mat, []);
    byMat.get(it.mat).push(it.geo);
  }
  const group = new THREE.Group();
  for (const [mat, geos] of byMat) {
    let merged;
    if (geos.length === 1) { merged = geos[0]; if (geos[0].index) merged = geos[0].toNonIndexed(); }
    else merged = G.merge(geos);
    for (const gg of geos) if (gg !== merged && gg.dispose) gg.dispose();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
