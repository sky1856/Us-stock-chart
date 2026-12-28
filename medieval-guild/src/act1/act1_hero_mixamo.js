/* ============================================================================
 * 《꺼져가는 등불의 순례》 1막 — act1_hero_mixamo.js
 * 실제 3D 주인공(기사) 리그 — viewer-apose.html ?v=12 자산·코드 그대로 이식 (새로 짜지 않음)
 *   · assets/models/test/warrior-apose-rigged.glb  (SF3D 10.6k tris · 53관절 · A포즈)
 *   · assets/models/test/warrior-m-head-sf3d.glb   (2K 분리형 머리 · DEF-head 소켓)
 *   · assets/models/test/wpn-longsword-sf3d.glb · wpn-shield-sf3d.glb (세로 직립 방패 · 왼팔 가드)
 *   · assets/anim/mixamo/knight-mixamo-retarget.json (Mixamo 17종 리타게팅)
 *   · Lv 1 기본 천옷(린넨 튜닉·어깨 숄·가죽 벨트·숯색 울 바지·가죽 앵클부츠) · 무게감 있는 크림슨 망토
 *   · 코드 도형 강철 판금 갑옷/양동이 투구는 기본 OFF (OUTFIT.mode = 'cloth' · armorMeshes 0)
 *   · THREE r147 전역(act1.html 의 vendor/viewer-apose/three.min.js · GLTFLoader.r147.js) — viewer-apose 와 동일 레이어
 *
 * 사용법:
 *   var rig = window.Act1HeroMixamo.create({ maxAnisotropy: 4, onReady: function (rig) { ... } });
 *   player.group.add(rig.group);
 *   rig.setScene(WORLD.scene);           // 망토(월드좌표 갱신 메시)가 들어갈 r147 씬
 *   rig.setBase('Mx_Idle', 1);           // 매 프레임 기본 동작(대기/걷기)
 *   rig.playOnce('Mx_Slash_Down', 0.62); // 베기·회피·피격·사망 원샷(초 단위 길이로 timeScale 자동)
 *   rig.update(dt);                      // mixer + 팔 트위스트 클램프 + 방패 세로 정렬 + 망토 물리
 * ========================================================================== */
(function () {
  'use strict';
  var THREE = window.THREE;
  if (!THREE || !THREE.GLTFLoader) return;

  function createRig(opts) {
    opts = opts || {};
    var BASE = opts.basePath || './';

    var rig = {
      version: '12.3.0-act1', ready: false, error: null, diag: [],
      group: new THREE.Group(), clipNames: [], built: false
    };
    rig.group.name = 'Act1HeroMixamo';
    /* rest 뼈 행렬은 '히어로 로컬 공간'(rig.group 기준)으로 저장한다 — viewer-apose 는 모델이 씬 원점에 있어 월드=히어로 공간이었지만
     * act1 은 player.group(위치·yaw) 아래에 있으므로 월드 행렬을 그대로 쓰면 망토·천옷·머리 정렬이 깨진다. */
    function heroSpaceMatrix(o) { rig.group.updateMatrixWorld(true); var inv = new THREE.Matrix4().copy(rig.group.matrixWorld).invert(); return inv.multiply(o.matrixWorld); }
    function diag(line, isErr) {
      if (rig.diag.length < 160) rig.diag.push(String(line));
      if (isErr) rig.lastErr = String(line);
    }

    /* ── 리그 공유 상태 (viewer-apose 스코프 변수 그대로) ── */
    let mixer = null;
    const clips = new Map();
    let currentAction = null;
    let heroRoot = null;
    let heroMeshes = [];
    let currentClipName = 'Mx_Idle';
    let currentClipOnce = false;
    let restMode = false;
    let slowMode = false;
    let wireMode = false;
    let capeScene = null;
    let oneShotName = null;
    let baseWanted = 'Mx_Idle';
    let baseScale = 1;
    /* ── 2026-12-27: 걷기·달리기 발 미끄러짐 제거 — Mixamo 클립 실측 자연 속도 + 이동 속도 비례 timeScale ──
     *  실측(knight-mixamo-retarget.json DEF-foot/DEF-toe 접지면 후방 속도 · 30fps):
     *    Mx_Walk — 34프레임 / 1.100s · 접지 발 후방 속도 1.40 m/s (한 주기 이동 약 1.54m · 두 걸음)
     *    Mx_Run  — 22프레임 / 0.700s · 접지 발 후방 속도 3.75 m/s (한 주기 이동 약 2.63m)
     *  timeScale = 이동 속도(m/s) ÷ 자연 속도(m/s) → speed / (natSpeed × timeScale) 비율 1.00 (발 접지 = 지면 이동).
     *  저속·실내(기본 2.04 m/s → Mx_Walk ×1.457)는 Walk, 2.6 m/s 이상(야외 기본 3.4 m/s → Mx_Run ×0.907)은 Run.
     *  ※ 이전에는 항상 Mx_Walk ×1.3(발 속도 1.82 m/s)으로 4.2~5.67 m/s를 이동해 비율 2.3~3.1배 = "스케이트보드" 원인. */
    const GAIT = {
      idleClip: 'Mx_Idle',   /* 2026-12-28 — 타 직업 팩(act1_class_motion.js)이 setGaitPack() 으로 갈아끼운다. 전사 기본값은 그대로 Mx_* */
      walk: { clip: 'Mx_Walk', natSpeed: 1.40, minScale: 0.25, maxScale: 1.90 },
      run: { clip: 'Mx_Run', natSpeed: 3.75, minScale: 0.60, maxScale: 1.90 },
      runEnterSpeed: 2.6, runExitSpeed: 2.3, idleSpeed: 0.15
    };
    let gaitState = { clip: 'Mx_Idle', speed: 0, natSpeed: 0, timeScale: 1, rawScale: 0, ratio: 1, run: false, clamped: false, mounted: false };
    let maxAnisoSet = opts.maxAnisotropy || 4;
    /* act1 적응: 망토 기준 프레임을 '캐릭터가 바라보는 방향'(rig.group 월드 회전)으로 고정한다.
     * viewer-apose 는 화면 앞에서 보길 전제라 척추 뼈 비틀림(Mx_Idle 전투 자세)을 따라가지만,
     * act1 3인칭 카메라는 항상 등 뒤를 보므로 비틀린 척추를 따라가면 망토가 왼쪽으로 삐뚤어져 보인다.
     * opts.capeFrame === 'bone' 을 주면 viewer-apose 원본(뼈 기준) 그대로 동작. */
    const CAPE_FACING = opts.capeFrame !== 'bone';
    const _capeQ = new THREE.Quaternion();

    const MODEL_URL = BASE + 'assets/models/test/warrior-apose-rigged.glb?v=4';
    const HEAD_URL = BASE + 'assets/models/test/warrior-m-head-sf3d.glb?v=4';

    function addCapeMesh(m) {
      if (capeScene) capeScene.add(m);
      else rig._pendingCape.push(m);
    }
    rig._pendingCape = [];
    rig.setScene = function (sc) {
      if (!sc) return;
      if (capeScene === sc && !rig._pendingCape.length) return;
      capeScene = sc;
      var list = [capeOuterMesh, capeInnerMesh, capeRimMesh].filter(Boolean).concat(rig._pendingCape);
      rig._pendingCape.length = 0;
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m && m.parent !== sc) sc.add(m);
      }
    };
    rig.scene = function () { return capeScene; };

    /* ── 기사 망토/장비/천옷/방패/트위스트/Mixamo — viewer-apose v12 발췌 ── */

  const HEAD_ALIGN = { scale: 0.300, x: 0.0, y: 1.645, z: 0.017 };   // v8: 등신 비율 보정 — 머리 0.317→0.300 (1.80m 기준 ~7.0 → ~7.4등신, 참조 원화 비율) · 목 높이 1.645(v7 유지)
  let headGltf = null;
  let headRoot = null;
  let headMeshes = [];
  let headVisible = true;
  let headLoading = false;
  let restBoneWorld = null;   // DEF-head 본의 rest(A포즈) 월드 행렬 (마운트 직후 저장 — 애니메이션 중 포즈가 섞이지 않도록)
  // v8: 목 두께 완만 슬림 — 분리형 머리 GLB의 목(턱선 아래) 구간만 X/Z 방사형 0.85 테이퍼 (얼굴·머리카락 무수정)
  const NECK_TAPER = { yFull: 1.522, yZero: 1.548, k: 0.85, cz: -0.004 };
  function taperHeadNeck(root) {
    const s = HEAD_ALIGN.scale, yOff = HEAD_ALIGN.y, zOff = HEAD_ALIGN.z;
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (o.geometry.userData.neckTapered) return;
      o.geometry.userData.neckTapered = true;
      const pa = o.geometry.attributes.position;
      const na = o.geometry.attributes.normal;
      for (let i = 0; i < pa.count; i++) {
        const lx = pa.getX(i), ly = pa.getY(i), lz = pa.getZ(i);
        const wy = yOff + s * ly;
        if (wy >= NECK_TAPER.yZero) continue;
        let f = NECK_TAPER.k;
        if (wy > NECK_TAPER.yFull) {
          const t = (wy - NECK_TAPER.yFull) / (NECK_TAPER.yZero - NECK_TAPER.yFull);
          f = NECK_TAPER.k + (1 - NECK_TAPER.k) * (t * t * (3 - 2 * t));
        }
        const wz = zOff - s * lz;                       // 월드 기준 z축 방사형(목 축 cz 기준)
        const nwx = f * (-s * lx);
        const nwz = NECK_TAPER.cz + f * (wz - NECK_TAPER.cz);
        pa.setX(i, -nwx / s);
        pa.setZ(i, (zOff - nwz) / s);
        if (na) {                                       // 법선도 같은 방사형 압축률로 보정
          const nx = na.getX(i), nz = na.getZ(i);
          const mx = nx / f, mz = nz / f;
          const ml = Math.hypot(mx, na.getY(i), mz) || 1;
          na.setX(i, mx / ml); na.setY(i, na.getY(i) / ml); na.setZ(i, mz / ml);
        }
      }
      pa.needsUpdate = true;
      if (na) na.needsUpdate = true;
    });
  }
  // v8: 목-승모근 접합부 슬림 — 몸통 메시의 목 둘레(승모근 안쪽 |x|<0.175, y 1.49~1.585)만 X 방사형 0.80 테이퍼
  const BODY_NECK_TAPER = { y0: 1.485, yFull0: 1.535, yFull1: 1.560, y1: 1.590, k: 0.80, xLimit: 0.175 };
  function taperBodyNeck(root) {
    const T = BODY_NECK_TAPER;
    const sm = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    root.traverse((o) => {
      if (!o.isSkinnedMesh || !o.geometry || !o.geometry.attributes.position) return;
      if (o.geometry.userData.bodyNeckTapered) return;
      o.geometry.userData.bodyNeckTapered = true;
      const pa = o.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        const y = pa.getY(i), x = pa.getX(i);
        if (y <= T.y0 || y >= T.y1) continue;
        const ax = Math.abs(x);
        if (ax > T.xLimit) continue;
        let f = 1;
        if (y < T.yFull0) f = 1 - (1 - T.k) * sm((y - T.y0) / (T.yFull0 - T.y0));
        else if (y > T.yFull1) f = T.k + (1 - T.k) * sm((y - T.yFull1) / (T.y1 - T.yFull1));
        else f = T.k;
        // 가쪽 끝(|x|→xLimit)은 1.0 로 부드럽게 빠져나가 어깨 실루엣과 안 이어지게
        const edge = 1 - sm((ax - T.xLimit * 0.72) / (T.xLimit * 0.28));
        const ff = 1 - (1 - f) * edge;
        pa.setX(i, x * ff);
      }
      pa.needsUpdate = true;
    });
  }

  const SHOULDER_SOFT = { tMin: -0.075, tMax: 0.165, perp: 0.155, wIters: 8, wAlpha: 0.50, nIters: 8, nAlpha: 0.50, nRadius: 0.22 };
  function _bodyAdjacency(g) {
    if (g.userData.adj) return g.userData.adj;
    const n = g.attributes.position.count, idx = g.index ? g.index.array : null;
    if (!idx) return null;
    const cnt = new Uint16Array(n);
    for (let t = 0; t < idx.length; t += 3) { cnt[idx[t]] += 2; cnt[idx[t + 1]] += 2; cnt[idx[t + 2]] += 2; }
    const start = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) start[i + 1] = start[i] + cnt[i];
    const nbr = new Int32Array(start[n]);
    const fill = new Int32Array(n);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      nbr[start[a] + fill[a]++] = b; nbr[start[a] + fill[a]++] = c;
      nbr[start[b] + fill[b]++] = c; nbr[start[b] + fill[b]++] = a;
      nbr[start[c] + fill[c]++] = b; nbr[start[c] + fill[c]++] = a;
    }
    g.userData.adj = { start: start, nbr: nbr };
    return g.userData.adj;
  }
  // v11: 상완·어깨 법선 스무딩 — 저폴리 각진 음영 완화(피부는 무광 유지). 정점 위치·웨이트 불변.
  function softenArmNormals(root) {
    let mesh = null;
    root.traverse((o) => { if (!mesh && o.isSkinnedMesh && o.geometry && o.geometry.attributes.normal && o.geometry.index) mesh = o; });
    if (!mesh) return;
    const g = mesh.geometry;
    if (g.userData.normalsSoftened) return;
    g.userData.normalsSoftened = true;
    const adj = _bodyAdjacency(g); if (!adj) return;
    const na = g.attributes.normal, pa = g.attributes.position;
    const n = pa.count, start = adj.start, nbr = adj.nbr;
    root.updateMatrixWorld(true);
    const bp = {};
    mesh.skeleton.bones.forEach((b) => { const v = new THREE.Vector3(); b.getWorldPosition(v); bp[b.name.replace(/\./g, '')] = v; });
    // 팔·어깨 영역(상완·전완·어깨 관절 반경)만
    const sel = new Uint8Array(n);
    ['R', 'L'].forEach((S) => {
      const ua = bp['DEF-upper_arm' + S], fo = bp['DEF-hand' + S];
      if (!ua || !fo) return;
      const ax = new THREE.Vector3().subVectors(fo, ua).normalize();
      const t0 = new THREE.Vector3();
      for (let i = 0; i < n; i++) {
        t0.set(pa.getX(i) - ua.x, pa.getY(i) - ua.y, pa.getZ(i) - ua.z);
        const t = t0.dot(ax);
        if (t < -0.10 || t > 0.62) continue;
        const perp = Math.sqrt(Math.max(0, t0.lengthSq() - t * t));
        if (perp < SHOULDER_SOFT.nRadius) sel[i] = 1;
      }
    });
    let cur = new Float32Array(n * 3), nxt = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { cur[i * 3] = na.getX(i); cur[i * 3 + 1] = na.getY(i); cur[i * 3 + 2] = na.getZ(i); }
    const iters = SHOULDER_SOFT.nIters, alpha = SHOULDER_SOFT.nAlpha;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n; i++) {
        if (!sel[i]) { nxt[i * 3] = cur[i * 3]; nxt[i * 3 + 1] = cur[i * 3 + 1]; nxt[i * 3 + 2] = cur[i * 3 + 2]; continue; }
        const s = start[i], e = start[i + 1], d = e - s || 1;
        let sx = 0, sy = 0, sz = 0;
        for (let p = s; p < e; p++) { const q = nbr[p] * 3; sx += cur[q]; sy += cur[q + 1]; sz += cur[q + 2]; }
        let x = (1 - alpha) * cur[i * 3] + alpha * sx / d;
        let y = (1 - alpha) * cur[i * 3 + 1] + alpha * sy / d;
        let z = (1 - alpha) * cur[i * 3 + 2] + alpha * sz / d;
        const l = Math.hypot(x, y, z) || 1;
        nxt[i * 3] = x / l; nxt[i * 3 + 1] = y / l; nxt[i * 3 + 2] = z / l;
      }
      const swp = cur; cur = nxt; nxt = swp;
    }
    for (let i = 0; i < n; i++) { na.setXYZ(i, cur[i * 3], cur[i * 3 + 1], cur[i * 3 + 2]); }
    na.needsUpdate = true;
  }

  function styleHeroMesh(obj, list) {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
    list.push(obj);
    const g = obj.geometry;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!m) return;
      m.side = THREE.DoubleSide;
      m.wireframe = wireMode;
      ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((k) => {
        if (m[k]) { m[k].anisotropy = maxAnisoCache; m[k].needsUpdate = true; }
      });
      m.needsUpdate = true;
    });
  }
  let maxAnisoCache = 1;
  function detachHead() {
    if (headRoot && headRoot.parent) headRoot.parent.remove(headRoot);
  }

  // v11 (IMG_3612 · "턱밑에 살짝 살색으로 터치업"): warrior-m 머리 메시의 턱·목 이음새(머리 목 메시 가장자리)에서
  //   어두운 이음선 픽셀만 주변 피부 톤(웜 스킨)으로 부드럽게 덮는다. 밴드 밖(머리카락·눈·입)은 무변경.
  //   머리 정점 로컬 → 정지 월드: wy = 0.300*ly + 1.645, wz = 0.017 - 0.300*lz (HEAD_ALIGN·Ry180°).
  function applyHeadSeamTouchup(m) {
    if (!m || m.userData.seamTouch) return;
    m.userData.seamTouch = true;
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHeadLocal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeadLocal = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHeadLocal;')
        .replace('#include <map_fragment>', [
          '#include <map_fragment>',
          '{',
          '  float wy = 0.300 * vHeadLocal.y + 1.645;',
          '  float wz = 0.017 - 0.300 * vHeadLocal.z;',
          '  float zoneY = smoothstep(1.492, 1.512, wy) * (1.0 - smoothstep(1.566, 1.600, wy));',
          '  float zoneZ = smoothstep(-0.075, -0.030, wz);',
          '  float luma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));',
          '  float dark = smoothstep(0.30, 0.10, luma);',
          '  float k = zoneY * zoneZ * dark * 0.62;',
          '  vec3 warmSkin = vec3(0.70, 0.46, 0.29);',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, warmSkin, k);',
          '}'
        ].join('\n'));
    };
    m.needsUpdate = true;
  }

  function attachHead() {
    if (!headGltf || !heroRoot) return;
    let bone = null;
    heroRoot.traverse((o) => { if (!bone && o.isBone && o.name === 'DEF-head') bone = o; });
    if (!bone) { diag('머리 소켓: DEF-head 본을 찾지 못했습니다'); return; }
    detachHead();
    heroRoot.updateMatrixWorld(true);
    const boneRest = restBoneWorld || bone.matrixWorld;   // rest 기준 행렬을 써야 애니메이션 중에도 정렬이 틀어지지 않음
    headRoot = headGltf.scene;
    headMeshes = [];
    taperHeadNeck(headRoot);   // v8: 목 슬림 테이퍼(1회만)
    headRoot.traverse((o) => styleHeroMesh(o, headMeshes));
    // 머리카락·피부 매트 보정: SF3D 원본(roughness 0.32)의 젖은 플라스틱 광택 제거
    headRoot.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m) return;
        m.roughness = 0.94;   // v6: 얼굴·피부 매트(광택/하이라이트 번짐 제거)
        m.metalness = 0.0;
        m.envMapIntensity = 0.3;
        applyHeadSeamTouchup(m);   // v11: 턱밑 이음새 어두운 선 살색 터치업
        m.needsUpdate = true;
      });
    });
    const Mhead = new THREE.Matrix4()
      .makeTranslation(HEAD_ALIGN.x, HEAD_ALIGN.y, HEAD_ALIGN.z)
      .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
      .multiply(new THREE.Matrix4().makeScale(HEAD_ALIGN.scale, HEAD_ALIGN.scale, HEAD_ALIGN.scale));
    const Mlocal = new THREE.Matrix4().copy(boneRest).invert().multiply(Mhead);
    headRoot.matrixAutoUpdate = false;
    headRoot.matrix.copy(Mlocal);
    headRoot.visible = headVisible;
    bone.add(headRoot);
  }

  function loadHead() {
    if (headGltf || headLoading) return;
    headLoading = true;
    const hl = new THREE.GLTFLoader();
    hl.load(HEAD_URL,
      (gltf) => {
        headLoading = false;
        headGltf = gltf;
        diag('8) 분리형 머리 로드 완료 (' + (gltf.animations ? gltf.animations.length : 0) + ' 모션)');
        attachHead();
      },
      undefined,
      (err) => {
        headLoading = false;
        diag('머리 로드 실패: ' + (err && (err.message || err.type) ? (err.message || err.type) : String(err)), true);
      }
    );
  }
  const GEAR_URL = {
    sword: './assets/models/test/wpn-longsword-sf3d.glb?v=4',
    shield: './assets/models/test/wpn-shield-sf3d.glb?v=4',
  };
  const REST_BONE_NAMES = ['DEF-head', 'DEF-spine.003', 'DEF-spine.002', 'DEF-spine.001', 'DEF-hips', 'DEF-hand.R', 'DEF-forearm.L', 'DEF-hand.L'];
  let restBoneWorlds = {};
  const gearOn = { master: true, sword: true, shield: true, cape: true };
  /* 2026-12-28 act1_class_gear_visual.js — 타 직업(궁수·마법사·도적) 전용 무기 장착 모드.
   * classGearMode = true 면 전사 기본 장검(gearRoot.sword)은 숨기고 직업 무기는 그 모듈이 손 소켓에 단다.
   * 전사(classGearMode=false)는 기존 경로 100% 그대로다. */
  let classGearMode = false;
  let shieldGearHidden = false;   /* #88⑧ 타 직업(궁수·마법사·도적) — 방패 없음. 전사 대체 무기(classGearMode)는 방패 유지 */
  const CLASS_STYLE = { id: 'warrior' };   /* 직업 색 팔레트(천옷·망토) — 'warrior' = 기본값 그대로 */
  const STYLE_BASE = { ready: false };
  /* 2026-12-26 장비 슬롯(실제 장착 상태) — act1 은 rig.setEquipment() 로 S.equipped 를 그대로 넘긴다.
   * 망토·검·방패·투구·갑옷은 이 값이 true/장착일 때만 보인다. viewer-apose 단독 사용 호환을 위해 기본값은 모두 true,
   * act1 전투 모듈은 생성 직후 setEquipment() 를 호출해 '천 상의·천 바지·천 신발 3종만' 상태로 덮어쓴다. */
  const equipOn = { weapon: true, offhand: true, cape: true, helm: true, armor: 'cloth', pants: true, boots: true };
  let armed = true;   /* 레거시 호환: equipOn.weapon 의 별칭 */
  const gearAsset = { sword: null, shield: null };
  const gearLoading = { sword: false, shield: false };
  const gearRoot = { sword: null, shield: null };
  let bodySkinned = null;
  let envTex = null;
  const MAT = {};

  // ---- 절차적 직물 텍스처(가죽·린넨·크림슨 울) ----
  function makeWeaveTex(base, dark, light, weaveAlpha) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 4) {
      g.globalAlpha = weaveAlpha;
      g.fillStyle = (i % 8 === 0) ? dark : light;
      g.fillRect(0, i, 128, 2);
      g.fillRect(i, 0, 2, 128);
    }
    for (let k = 0; k < 900; k++) {
      g.globalAlpha = 0.03 + Math.random() * 0.05;
      g.fillStyle = Math.random() < 0.5 ? dark : light;
      g.fillRect((Math.random() * 128) | 0, (Math.random() * 128) | 0, 2, 1);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(8, maxAnisoCache || 1);
    return t;
  }

  function ensureGearMaterials() {
    if (MAT.capeOut) return;   // v6: 목 브리지/칼라 메쉬 없음 — 머리 목을 몸통 넥라인 안에 직접 겹침
    MAT.capeOut = new THREE.MeshStandardMaterial({
      map: makeWeaveTex('#5a161b', '#280609', '#8a2a2e', 0.14),
      color: 0xffffff, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide,
    });
    MAT.capeOut.map.repeat.set(4, 6);
    MAT.capeIn = new THREE.MeshStandardMaterial({
      map: makeWeaveTex('#241d19', '#110d0a', '#3c3029', 0.12),
      color: 0xffffff, roughness: 0.93, metalness: 0.0, side: THREE.DoubleSide,
    });
    MAT.capeIn.map.repeat.set(4, 6);
    MAT.capeRim = new THREE.MeshStandardMaterial({ color: 0x1d1512, roughness: 0.9, metalness: 0.02, side: THREE.DoubleSide });
  }

  function findHeroBone(name) {
    let b = null;
    const plain = name.replace(/\./g, '');   // GLTFLoader 는 노드명의 '.' 을 제거한다 (DEF-hand.R → DEF-handR)
    if (heroRoot) heroRoot.traverse((o) => { if (!b && o.isBone && (o.name === name || o.name === plain)) b = o; });
    return b;
  }

  // ---- 1) 장검 소켓 (DEF-hand.R) ----
  // weapon_metrics.json: longsword socketOffset_applyToMesh [0.0021, 0.3820, 0.0296] → 그립 중심이 원점
  // hand.R 로컬: 그립 중심 = 팜 중앙(0.010, 0.100, 0.012), +Y(칼끝) → hand +Z(엄지·검지 쪽), ±Z(평면 법선) → hand ∓X(손바닥 법선)
  const SWORD_MOUNT = {
    bone: 'DEF-hand.R', socket: [0.0021, 0.3820, 0.0296], scale: 1.06, pos: [0.010, 0.100, 0.012],
    cols: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]], twist: 0,
  };
  // ---- 2) 카이트 방패 소켓 (DEF-forearm.L) — v11: 전완 밀착(스트랩) + 전완 테이퍼 기울기 보정 ----
  // weapon_metrics.json: shield socketOffset_applyToMesh [0, 0, 0.0064] → 뒷면 중심이 원점, -Z = 등불 문장 정면
  // forearm.L 로컬: -X = 팔 바깥쪽(outer), +Y = 손 방향, +Z = 앞쪽
  //   방패 +Y(상단) → forearm -Y(팔꿈치 쪽) = 팔뚝을 따라 세로로 세워지고, 방패 -Z(문장 정면) → forearm -X(바깥), 방패 +X(폭) → forearm +Z(앞)
  // v11 (IMG_3612): v10 마운트는 방패 안쪽 면이 전완 축과 나란해 손목 쪽에서 2~5cm 뜸 →
  //   전완 근육 테이퍼(팔꿈치 8.7cm → 손목 5.0cm)를 따라 preRotZ -11.4° 기울이고 x를 +1.5cm 밀어
  //   안쪽 면이 전완 피부에 2~8mm 간극으로 나란히 밀착되게 조정(관통 0 기준으로 검증).
  const SHIELD_MOUNT = {
    bone: 'DEF-forearm.L', socket: [0, 0, 0.0064], scale: 0.76, pos: [-0.0750, 0.170, -0.012],
    cols: [[0, 0, 1], [0, -1, 0], [1, 0, 0]], twist: 0, preRotZ: -11.4 * Math.PI / 180,
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 2026-12-28 — 안전 구역 비전투 무기 수납 (박지훈 님 "방이랑 마을에서 칼은 왜 들고 다니는데" → "허리에차라" → "활은 등에")
   *  · 대상: 본편 주인공 리그(A1.player.heroRig)만. 캐릭터 창 · 가방 3D 미리보기 리그는 장비 확인용으로 항상 손 장착 그대로.
   *  · 판정 단일 기준 = A1.combatUiWant() (#70 HUD data-combat 과 같은 함수) + 안전 구역 안에서 전투 입력(combatT/swingT/heavyWindupT)이
   *    들어오면 그 순간만 발도.  안전(수납) = 오두막 · 촌장집 · 여관 · 고향 마을 · 우물 수로 · 사냥터/가도 안전선·모닥불 야영지·성문 경비초소.
   *    전투(발도) = 동쪽 사냥터(안전선 밖) · 던전 · 노을 가도(쉴터 밖) · 성문 언덕길(초소 밖).
   *  · 수납 위치(확정): 전사 한손검 = 왼 허리 사선 · 전사 양손 무기 = 등 사선 · 도적 쌍단검 = 좌·우 허리 대칭 ·
   *    궁수 활 = 등(화살통 옆 사선) · 마법사 지팡이 = 등 사선.  위치·회전은 rest(A포즈) 히어로 공간 실측값을
   *    수납 본(DEF-spine.001 허리 · DEF-spine.003 등)의 rest 행렬 역행렬로 본 로컬에 굽는다.
   *  · 발도 시에는 손 본 자식으로 되돌리고 원래 그립 행렬(PR #923: 손바닥 중심 [±0.010, 0.100, 0.012])을 그대로 복원한다(회귀 0).
   *  · 등 수납(cape:true)은 같은 본(DEF-spine.003)에 붙은 화살통과 상대 위치 고정이고, 망토를 입으면 망토 시뮬(thP·thS)을 따라
   *    함께 기울어 망토 바깥에 얹힌다(관통 0). 망토가 없으면 rest 등 평면(SHEATH_BACK) 기준.
   * ══════════════════════════════════════════════════════════════════════════ */
  const SHEATH_BACK = { thP: 0.10, thS: 0.0, cx: 0.0, cy: 1.474, cz: -0.149 };   // 망토 없음 = 망토 시뮬 초기(rest) 자세와 같은 등 평면
  const SHEATH = {
    overlay: null,     // QA 강제: true=수납 · false=발도 · null=게임 상태(A1.combatUiWant) 따름
    on: false, wantRaw: null, entries: [], switches: 0, attachs: 0, detaches: 0, lastSwitchAt: 0,
    frames: 0, errors: [], hist: [], dbg: null
  };
  const _shM1 = new THREE.Matrix4(), _shM2 = new THREE.Matrix4(), _shM3 = new THREE.Matrix4(), _shM4 = new THREE.Matrix4(), _shDelta = new THREE.Matrix4();
  const _shC0 = new THREE.Vector3(SHEATH_BACK.cx, SHEATH_BACK.cy, SHEATH_BACK.cz);
  const _shX = new THREE.Vector3(1, 0, 0), _shZ = new THREE.Vector3(0, 0, 1), _shV = new THREE.Vector3();
  const _shQ1 = new THREE.Quaternion(), _shQ2 = new THREE.Quaternion();
  const _shD0 = new THREE.Vector3(0, -1, 0).applyAxisAngle(_shX, SHEATH_BACK.thP);                   // rest 등 평면 아래 방향
  const _shN0 = new THREE.Vector3().crossVectors(_shX, _shD0).normalize();                         // rest 등 바깥 법선

  /** 모델의 칼끝 축(uModel)·평면 법선(nModel)을 각각 tipHero·nrmHero 로 보내는 회전 → 모델 X·Y·Z 축의 상(열 3개) */
  function sheathBasis(uModel, nModel, tipHero, nrmHero) {
    const U = new THREE.Vector3(uModel[0], uModel[1], uModel[2]).normalize();
    const Nm = new THREE.Vector3(nModel[0], nModel[1], nModel[2]);
    Nm.addScaledVector(U, -Nm.dot(U)).normalize();
    const Wm = new THREE.Vector3().crossVectors(U, Nm).normalize();
    const A = new THREE.Vector3(tipHero[0], tipHero[1], tipHero[2]).normalize();
    const Nb = new THREE.Vector3(nrmHero[0], nrmHero[1], nrmHero[2]);
    Nb.addScaledVector(A, -Nb.dot(A)).normalize();
    const Wb = new THREE.Vector3().crossVectors(A, Nb).normalize();
    const R = new THREE.Matrix4().makeBasis(A, Nb, Wb).multiply(new THREE.Matrix4().makeBasis(U, Nm, Wm).transpose());
    const e = R.elements;
    return [[e[0], e[1], e[2]], [e[4], e[5], e[6]], [e[8], e[9], e[10]]];
  }
  /** 등 프레임(rest) 위의 점 — u: 왼쪽(+X) · s: 아래 · w: 바깥(등 뒤) */
  function sheathBackPoint(u, s, w) {
    return [
      SHEATH_BACK.cx + u,
      SHEATH_BACK.cy + _shD0.y * s + _shN0.y * w,
      SHEATH_BACK.cz + _shD0.z * s + _shN0.z * w
    ];
  }
  function sheathSpec(def, scale, uModel, nModel) {
    return { bone: def.bone, p: def.p, scale: def.scale || scale, cape: !!def.cape,
      cols: sheathBasis(uModel || [0, 1, 0], nModel || [0, 0, 1], def.tip, def.nrm) };
  }
  function sheathHeroMatrix(spec, out) {
    const R = _shM4.makeBasis(
      new THREE.Vector3(spec.cols[0][0], spec.cols[0][1], spec.cols[0][2]),
      new THREE.Vector3(spec.cols[1][0], spec.cols[1][1], spec.cols[1][2]),
      new THREE.Vector3(spec.cols[2][0], spec.cols[2][1], spec.cols[2][2]));
    const S = spec.scale || 1;
    const m = out || new THREE.Matrix4();
    m.compose(new THREE.Vector3(spec.p[0], spec.p[1], spec.p[2]), new THREE.Quaternion().setFromRotationMatrix(R), new THREE.Vector3(S, S, S));
    return m;
  }

  /* 전사 장검(wpn-longsword · 스케일 1.06) 수납 규격 — rest hero 공간(+X 왼쪽 · +Y 위 · +Z 정면)
   *  waistL: 왼 허리 벨트 바깥 — 손잡이 앞위 · 칼끝 뒤아래 사선(바지 밑단 반경 0.265 밖으로 빠진다)
   *  back  : 양손 무기(two_hand) 장착 시 등 사선 — 손잡이 왼어깨 위 · 칼끝 오른허리 아래 */
  const SWORD_SHEATH = {
    waistL: { bone: 'DEF-spine.001', cape: false, p: [0.225, 1.055, 0.110], tip: [0.31, -0.80, -0.52], nrm: [1.0, 0.0, 0.10] },
    back:   { bone: 'DEF-spine.003', cape: true,  p: sheathBackPoint(0.070, 0.240, 0.085), tip: [-0.515, -0.8529, -0.0856], nrm: [0.0, 0.0998, -0.995] }
  };
  const SWORD_SHEATH_SPECS = { waistL: sheathSpec(SWORD_SHEATH.waistL, 1.06), back: sheathSpec(SWORD_SHEATH.back, 1.06) };
  /* 2026-12-29 #88⑦ — 방패 등 수납 규격: 안전 구역에서는 DEF-spine.003 등 중앙에 사선(상단 왼어깨 위 → 하단 오른허리 아래)으로
   *  얹고, 전투 구역으로 나가면 즉시 왼팔(DEF-forearm.L)로 복원한다. 방패 모델 = -Z 문장 정면 · +Y 상단 · 뒷면 중심이 원점. */
  const SHIELD_SHEATH = {
    bone: 'DEF-spine.003', cape: true,
    p: sheathBackPoint(0.010, 0.330, 0.030),
    tip: [0.360, 0.932, -0.030], nrm: [0.0, 0.0998, -0.995]
  };
  const SHIELD_SHEATH_SPEC = sheathSpec(SHIELD_SHEATH, SHIELD_MOUNT.scale, [0, 1, 0], [0, 0, -1]);
  function shieldSheathSpecNow() {
    if (shieldGearHidden) return null;   /* 타 직업(궁수 화살통 · 마법사 마법서 등) — 방패 없음 */
    return SHIELD_SHEATH_SPEC;
  }
  let _swordTwoCache = { sig: null, two: false };
  /** 전사 장착 무기가 양손(two_hand) 인가 — A1.weaponRules() 표(act1_combat)와 같은 분류 */
  function warriorTwoHandNow() {
    let w = null, A = window.A1;
    try { w = A && A.S && A.S.equipped && A.S.equipped.weapon; } catch (e) { w = null; }
    if (!w) return false;
    const sig = [w.id || '', w.kind || '', w.weaponClass || '', w.glb || ''].join('|');
    if (_swordTwoCache.sig === sig) return _swordTwoCache.two;
    let two = false, key = null;
    try {
      const R = (A && typeof A.weaponRules === 'function') ? A.weaponRules() : null;
      if (w.weaponClass) key = w.weaponClass;
      else if (w.kind === 'heirloom') key = (R && R.heirloomClass && R.heirloomClass.warrior) || 'one_hand_sword';
      else if (w.glb && R && R.classByGlb && R.classByGlb[w.glb]) key = R.classByGlb[w.glb];
      else if (w.id && R && R.rules && R.rules[w.id]) key = w.id;
      const rule = key && R && R.rules && R.rules[key];
      two = !!(key === 'two_hand' || (rule && (rule.twoHanded || rule.key === 'two_hand')));
    } catch (e) { two = false; }
    _swordTwoCache = { sig: sig, two: two };
    return two;
  }
  function swordSheathSpecNow() { return warriorTwoHandNow() ? SWORD_SHEATH_SPECS.back : SWORD_SHEATH_SPECS.waistL; }

  /** 무기 루트 1개를 수납 대상으로 등록 — 손 본 · 원래 그립 행렬(handMatrix)을 기억해 발도 시 그대로 복원한다 */
  function registerSheathRoot(root, opt) {
    if (!root) return null;
    opt = opt || {};
    const key = opt.key || root.name || ('root' + SHEATH.entries.length);
    for (let i = SHEATH.entries.length - 1; i >= 0; i--) if (SHEATH.entries[i].key === key) SHEATH.entries.splice(i, 1);
    const en = {
      key: key, root: root, handBone: root.parent, handMatrix: root.matrix.clone(),
      getSpec: opt.getSpec || null, on: false, spec: null, baseHero: null, _baseSpec: null, sheathBone: null,
      attachCount: 0, detachCount: 0
    };
    SHEATH.entries.push(en);
    return en;
  }
  function sheathWantNow() {
    if (SHEATH.overlay === true) return true;
    if (SHEATH.overlay === false) return false;
    const A = window.A1;
    if (!A) return false;
    if (!(A.player && A.player.heroRig === rig)) return false;      // 미리보기(캐릭터 창 · 가방)는 항상 손 장착
    let combat = true;
    try { combat = (typeof A.combatUiWant === 'function') ? !!A.combatUiWant() : true; } catch (e) { combat = true; }
    let why = combat ? 'combatZone' : 'safe';
    if (!combat) {
      const pl = A.player;
      if ((pl.combatT || 0) > 0 || (pl.swingT || 0) > 0 || (pl.heavyWindupT || 0) > 0) { combat = true; why = 'combatInput'; }   // 안전 구역 안 전투 입력 → 순간 발도
    }
    SHEATH.dbg = { combatUiWant: combat && why === 'combatZone', why: why, combatT: +(A.player.combatT || 0).toFixed(2), swingT: +(A.player.swingT || 0).toFixed(2), heavy: +(A.player.heavyWindupT || 0).toFixed(2), overlay: SHEATH.overlay };
    return !combat;
  }
  function restoreSheath(en) {
    const root = en.root;
    if (root.parent) root.parent.remove(root);
    en.handBone.add(root);
    root.matrix.copy(en.handMatrix);
    root.matrixWorldNeedsUpdate = true;
    en.on = false; en.detachCount++; SHEATH.detaches++;
  }
  function updateSheath(dt) {
    if (!heroRoot || !rig.ready) return;
    SHEATH.frames++;
    const wants = sheathWantNow();
    if (wants !== SHEATH.on) {
      SHEATH.on = wants; SHEATH.switches++;
      SHEATH.lastSwitchAt = (typeof performance !== 'undefined' && performance.now) ? Math.round(performance.now()) : Date.now();
      if (SHEATH.hist.length > 15) SHEATH.hist.shift();
      SHEATH.hist.push({ on: wants, t: SHEATH.lastSwitchAt, dbg: SHEATH.dbg });
    }
    if (!SHEATH.entries.length) return;
    rig.group.updateMatrixWorld(true);
    _shM1.copy(rig.group.matrixWorld).invert();                    // world → hero(group) 공간
    let capeAny = false;
    for (let i = 0; i < SHEATH.entries.length; i++) { const en = SHEATH.entries[i]; if (en.on && en.spec && en.spec.cape) capeAny = true; }
    if (capeAny) {
      const capeVis = !!(capeOuterMesh && capeOuterMesh.visible);
      const thP = capeVis ? capeSim.thP : SHEATH_BACK.thP;
      const thS = capeVis ? capeSim.thS : SHEATH_BACK.thS;
      _shQ1.setFromAxisAngle(_shX, thP - SHEATH_BACK.thP);
      _shQ2.setFromAxisAngle(_shZ, thS);
      _shQ2.multiply(_shQ1);
      _shDelta.makeRotationFromQuaternion(_shQ2);
      _shV.copy(_shC0).applyMatrix4(_shDelta);                    // R·C0
      _shDelta.setPosition(_shC0.x - _shV.x, _shC0.y - _shV.y, _shC0.z - _shV.z);   // T(C0)·ΔR·T(−C0)
    }
    for (let i = 0; i < SHEATH.entries.length; i++) {
      const en = SHEATH.entries[i];
      const root = en.root;
      if (!root || !en.handBone) continue;
      const on = !!wants && root.visible !== false && !!root.parent;
      if (on) {
        let spec = null;
        try { spec = en.getSpec ? en.getSpec() : null; } catch (e) { SHEATH.errors.push(String(e && e.message || e)); }
        if (!spec) { if (en.on) restoreSheath(en); continue; }
        if (!en.on || en.spec !== spec) {
          const sb = findHeroBone(spec.bone);
          if (!sb) { SHEATH.errors.push('sheath bone missing: ' + spec.bone); continue; }
          if (!en.on || en.sheathBone !== sb) {
            if (root.parent) root.parent.remove(root);
            sb.add(root);
          }
          en.spec = spec; en.sheathBone = sb;
          if (!en.on) { en.on = true; en.attachCount++; SHEATH.attachs++; }
        }
      } else if (en.on) {
        restoreSheath(en);
      }
      if (en.on) {
        const spec = en.spec;
        if (en._baseSpec !== spec) { en._baseSpec = spec; en.baseHero = sheathHeroMatrix(spec); }
        _shM2.copy(en.baseHero);
        if (spec.cape) _shM2.premultiply(_shDelta);
        _shM3.copy(_shM1).multiply(en.sheathBone.matrixWorld);     // 수납 본 hero-space 행렬
        _shM3.invert().multiply(_shM2);                             // 본 로컬 = inv(boneHero)·M_hero
        root.matrix.copy(_shM3);
        root.matrixWorldNeedsUpdate = true;
      }
    }
  }

  function makeStudioEnv() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 64);
    grd.addColorStop(0.0, '#4a5f86');
    grd.addColorStop(0.42, '#ffd9a8');
    grd.addColorStop(0.55, '#6e5137');
    grd.addColorStop(1.0, '#16110d');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 64);
    const rg = g.createRadialGradient(92, 20, 2, 92, 20, 26);
    rg.addColorStop(0, 'rgba(255,240,210,0.95)');
    rg.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 64);
    const t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  function buildWeaponRoot(mount, gltf) {
    const root = new THREE.Group();
    root.matrixAutoUpdate = false;
    const inner = gltf.scene;
    inner.position.set(mount.socket[0], mount.socket[1], mount.socket[2]);
    root.add(inner);
    const R = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(mount.cols[0][0], mount.cols[0][1], mount.cols[0][2]),
      new THREE.Vector3(mount.cols[1][0], mount.cols[1][1], mount.cols[1][2]),
      new THREE.Vector3(mount.cols[2][0], mount.cols[2][1], mount.cols[2][2]));
    if (mount.twist) R.premultiply(new THREE.Matrix4().makeRotationY(mount.twist));
    if (mount.preRotZ) R.premultiply(new THREE.Matrix4().makeRotationZ(mount.preRotZ));   // v11: 방패—전완 테이퍼 맞춤 기울기(전완 로컬 Z축)
    const S = mount.scale;
    root.matrix.compose(
      new THREE.Vector3(mount.pos[0], mount.pos[1], mount.pos[2]),
      new THREE.Quaternion().setFromRotationMatrix(R),
      new THREE.Vector3(S, S, S));
    if (!envTex) envTex = makeStudioEnv();
    inner.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      mats.forEach((m) => {
        if (!m) return;
        // SF3D 금속 재질 그대로면 환경맵 없는 씬에서 metalness≈1 → 검게 죽음: 하이라이트가 살아나게 보정
        m.roughness = Math.max(m.roughness === undefined ? 0.4 : m.roughness, 0.36);
        m.metalness = Math.min(m.metalness === undefined ? 0.5 : m.metalness, 0.72);
        if (m.map) { m.map.anisotropy = maxAnisoCache; m.map.needsUpdate = true; }
        if (m.normalMap) { m.normalMap.anisotropy = maxAnisoCache; m.normalMap.needsUpdate = true; }
        m.envMap = envTex; m.envMapIntensity = 0.8;
        m.needsUpdate = true;
      });
    });
    return root;
  }

  function attachWeapon(key, mount) {
    if (!heroRoot || !gearAsset[key]) return;
    const bone = findHeroBone(mount.bone);
    if (!bone) { diag('장비 소켓 본 없음: ' + mount.bone, true); return; }
    if (gearRoot[key] && gearRoot[key].parent) gearRoot[key].parent.remove(gearRoot[key]);
    gearRoot[key] = buildWeaponRoot(mount, gearAsset[key]);
    gearRoot[key].name = 'gear-' + key;
    bone.add(gearRoot[key]);
    if (key === 'sword') registerSheathRoot(gearRoot[key], { key: 'sword', getSpec: swordSheathSpecNow });
    if (key === 'shield') registerSheathRoot(gearRoot[key], { key: 'shield', getSpec: shieldSheathSpecNow });
    applyGearVisibility();
  }

  const gearGLTFLoader = new THREE.GLTFLoader();
  function loadGearAssets() {
    ['sword', 'shield'].forEach((key) => {
      if (gearAsset[key] || gearLoading[key]) return;
      gearLoading[key] = true;
      gearGLTFLoader.load(GEAR_URL[key],
        (gltf) => {
          gearLoading[key] = false;
          gearAsset[key] = gltf;
          diag('9) 기사 장비 로드 완료: ' + key);
          attachWeapon(key, key === 'sword' ? SWORD_MOUNT : SHIELD_MOUNT);
        },
        undefined,
        (err) => {
          gearLoading[key] = false;
          diag('장비 로드 실패(' + key + '): ' + (err && (err.message || err.type) ? (err.message || err.type) : String(err)), true);
        });
    });
  }

  function findBodySkinned() {
    bodySkinned = null;
    if (!heroRoot) return;
    heroRoot.traverse((o) => {
      if (!bodySkinned && o.isSkinnedMesh && o.name !== 'neck-sleeve') bodySkinned = o;
    });
  }
  // ---- 4) 무게감 있는 기사 망토 (척추 본을 따라 등을 감싸고 중력으로 낙하 — 관성 스웨이) ----
  // rest 기준 등 피부선(z)을 높이별로 샘플링 — 실행 중에는 각 높이의 척추 본으로 변환해 현재 등 표면을 따라간다.
  const CAPE = {
    cols: 15, rows: 17, len: 1.06, topHalf: 0.185, botHalf: 0.275, thick: 0.014,
    restL: new THREE.Vector3(-0.185, 1.470, -0.148),   // v12: 흉갑·견갑 칼라 뒤로 앵커 이동
    restR: new THREE.Vector3(0.185, 1.470, -0.148),
    restC: new THREE.Vector3(0.0, 1.478, -0.150),
    restTopY: 1.478,
  };
  const CAPE_CHAIN = [
    // [y(rest), zback(rest), bone]
    [1.478, -0.148, 'DEF-spine.003'],
    [1.438, -0.158, 'DEF-spine.003'],
    [1.385, -0.158, 'DEF-spine.003'],
    [1.315, -0.155, 'DEF-spine.003'],
    [1.175, -0.147, 'DEF-spine.002'],
    [1.050, -0.137, 'DEF-spine.001'],
    [0.920, -0.149, 'DEF-hips'],
  ];
  const _ccP = [], _ccB = [];
  for (let i = 0; i < CAPE_CHAIN.length; i++) { _ccP.push(new THREE.Vector3()); _ccB.push(new THREE.Vector3()); }
  const capeChainBones = [];
  for (let i = 0; i < CAPE_CHAIN.length; i++) {
    capeChainBones.push({ bone: null, inv: null });
  }
  const CAPE_RIM = (() => {
    const pts = [];
    const { cols, rows } = CAPE;
    for (let c = 0; c < cols; c++) pts.push([0, c]);
    for (let r = 1; r < rows; r++) pts.push([r, cols - 1]);
    for (let c = cols - 2; c >= 0; c--) pts.push([rows - 1, c]);
    for (let r = rows - 2; r >= 1; r--) pts.push([r, 0]);
    return pts;
  })();
  let capeOuterMesh = null, capeInnerMesh = null, capeRimMesh = null;
  let capeBone = null, capeInvRest = null;
  let capeThighL = null, capeThighR = null;   // v5: 골반 '뒤' 벡터 기준(망토 앞뒤집힘 방지)
  const CAPE_BACK_MAX = 45 * Math.PI / 180;
  const _cTL = new THREE.Vector3(), _cTR = new THREE.Vector3(), _cE = new THREE.Vector3(), _cPB = new THREE.Vector3();
  let capeProbes = null;          // 등 표면 실측용 몸통 정점 표본(CPU 스키닝)
  let _probePos = null, _probeNrm = null;
  let capeLowerProbes = null;     // v12: 골반·둔부·허벅지·정강이 프로브(전방위)
  let _lowerPos = null;
  let _capeDisp = null, _capeDispTmp = null;
  const CAPE_V12 = { lower: true, torso: true, smooth: 3 };   // QA 토글: 클리어런스 패스 분리 진단
  const _capeRows = [];
  const capeSim = { thP: 0, thPd: 0, thS: 0, thSd: 0, axS: 0, azS: 0, prevA: null, prevV: null, t: 0, primed: false, speed: 0.12, ripple: 0.006 };
  const _capeM = new THREE.Matrix4();
  const _capeTmp = new THREE.Matrix4();
  const _rp = new THREE.Vector3(), _rb = new THREE.Vector3();
  const _cL = new THREE.Vector3(), _cR = new THREE.Vector3(), _cC = new THREE.Vector3();
  const _ce = new THREE.Vector3(), _cb = new THREE.Vector3(), _cd = new THREE.Vector3();
  const _cup = new THREE.Vector3(0, 1, 0), _cx = new THREE.Vector3(1, 0, 0), _cz = new THREE.Vector3(0, 0, 1);

  function buildCapeGeoms() {
    const { cols, rows } = CAPE;
    const n = cols * rows;
    const mk = () => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const idx = [];
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
        idx.push(a, b, d, b, e, d);
      }
      g.setIndex(idx);
      return g;
    };
    capeOuterMesh = new THREE.Mesh(mk(), MAT.capeOut);
    capeInnerMesh = new THREE.Mesh(mk(), MAT.capeIn);
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(CAPE_RIM.length * 6 * 3), 3));
    capeRimMesh = new THREE.Mesh(rg, MAT.capeRim);
    [capeOuterMesh, capeInnerMesh, capeRimMesh].forEach((m) => {
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;   // 월드 좌표로 직접 갱신
      addCapeMesh(m);
    });
  }

  function buildCapeProbes(body) {
    const geo = body.geometry;
    const pa = geo.attributes.position, ja = geo.attributes.skinIndex, wa = geo.attributes.skinWeight;
    const bones = body.skeleton.bones;
    const torsoSet = {};
    ['DEF-hips', 'DEF-spine.001', 'DEF-spine.002', 'DEF-spine.003', 'DEF-shoulder.L', 'DEF-shoulder.R', 'DEF-neck'].forEach((n) => {
      const k = bones.findIndex((bb) => bb.name.replace(/\./g, '') === n.replace(/\./g, ''));
      if (k >= 0) torsoSet[k] = 1;
    });
    const na = geo.attributes.normal;
    const list = [];
    for (let i = 0; i < pa.count; i += 4) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      if (y < 0.40 || y > 1.52 || Math.abs(x) > 0.30 || z > 0.05) continue;   // v12: 옆구리(측면)까지 포함 — 망토 옆자락이 옆구리를 뚫지 않게
      let tw = 0;
      const j = [ja.getX(i), ja.getY(i), ja.getZ(i), ja.getW(i)];
      const w = [wa.getX(i), wa.getY(i), wa.getZ(i), wa.getW(i)];
      for (let k = 0; k < 4; k++) {
        if (torsoSet[j[k]]) tw += w[k];
      }
      if (tw < 0.6) continue;
      list.push({ x: x, y: y, z: z, j: j, w: w, nx: na ? na.getX(i) : 0, ny: na ? na.getY(i) : 0, nz: na ? na.getZ(i) : -1 });
    }
    capeProbes = list;
    _probePos = new Float32Array(list.length * 3);
    _probeNrm = new Float32Array(list.length * 3);
    for (let r = 0; r < CAPE.rows; r++) _capeRows.push({ P: new THREE.Vector3(), B: new THREE.Vector3(), e: null, halfW: 0, off: 0 });
    // v12: 골반·둔부·허벅지·정강이 프로브(전방위) — 망토가 다리·엉덩이를 뚫지 않도록 뒤 평면 클리어런스용
    const lowerSet = {};
    ['DEF-hips', 'DEF-thigh.L', 'DEF-thigh.R', 'DEF-shin.L', 'DEF-shin.R'].forEach((n) => {
      const k = bones.findIndex((bb) => bb.name.replace(/\./g, '') === n.replace(/\./g, ''));
      if (k >= 0) lowerSet[k] = 1;
    });
    const lower = [];
    for (let i = 0; i < pa.count; i += 3) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      if (y < 0.22 || y > 1.06 || Math.abs(x) > 0.42) continue;
      let lw = 0;
      const j = [ja.getX(i), ja.getY(i), ja.getZ(i), ja.getW(i)];
      const w = [wa.getX(i), wa.getY(i), wa.getZ(i), wa.getW(i)];
      for (let k = 0; k < 4; k++) { if (lowerSet[j[k]]) lw += w[k]; }
      if (lw < 0.6) continue;
      lower.push({ x: x, y: y, z: z, j: j, w: w });
    }
    capeLowerProbes = lower;
    _lowerPos = new Float32Array(lower.length * 3);
    diag('기사 맘토 등 프로브 ' + list.length + '개 · 다리 프로브 ' + lower.length + '개');
  }

  /* 2026-12-28 — 타 직업 Mixamo 팩(act1_class_motion.js) 클립도 전사 Mx_* 와 같은 망토 바람 분류로 반영 */
  const CAPE_KIND = {
    Ax_Walk: 'walk', Mg_Walk: 'walk', Rg_Walk: 'walk', Gs_Walk: 'walk', Ax_Aim_Walk: 'walk',
    Ax_Run: 'run', Mg_Run: 'run', Mg_Sprint: 'run', Rg_Run: 'run', Gs_Run: 'run',
    Ax_Aim_Recoil: 'light', Ax_Draw_Arrow: 'light', Mg_1H_Attack1: 'light', Mg_1H_Attack2: 'light', Rg_Dagger_Stab: 'light', Rg_Reverse_Stab: 'light',
    Gs_Slash_1: 'light', Gs_Slash_2: 'light', Gs_Slash_3: 'light',
    Mg_2H_Attack1: 'heavy', Mg_Area01: 'heavy', Mg_Area02: 'heavy', Gs_Spin_Attack: 'heavy', Gs_Jump_Attack: 'heavy',
    Ax_Impact: 'impact', Mg_Impact: 'impact', Gs_Impact: 'impact', Rg_Dodge_Back: 'impact',
    Ax_Death_Back: 'death', Mg_Death: 'death', Gs_Death: 'death'
  };
  function updateCape(dt) {
    if (!capeBone || !capeInvRest || !capeOuterMesh) return;
    dt = Math.max(1 / 240, Math.min(0.05, dt || 0.016));
    if (CAPE_FACING) { rig.group.updateMatrixWorld(true); _capeM.copy(rig.group.matrixWorld); } else _capeM.copy(capeBone.matrixWorld).multiply(capeInvRest);
    const L = _cL.copy(CAPE.restL).applyMatrix4(_capeM);
    const R = _cR.copy(CAPE.restR).applyMatrix4(_capeM);
    const C0 = _cC.copy(CAPE.restC).applyMatrix4(_capeM);

    if (capeSim.primed && capeSim.prevA) {
      const vx = (C0.x - capeSim.prevA.x) / dt, vy = (C0.y - capeSim.prevA.y) / dt, vz = (C0.z - capeSim.prevA.z) / dt;
      if (capeSim.prevV) {
        const ax = (vx - capeSim.prevV.x) / dt, ay = (vy - capeSim.prevV.y) / dt, az = (vz - capeSim.prevV.z) / dt;
        const k = Math.min(1, dt * 9);
        capeSim.axS += (Math.max(-30, Math.min(30, ax)) - capeSim.axS) * k;
        capeSim.azS += (Math.max(-30, Math.min(30, az)) - capeSim.azS) * k;
      }
      capeSim.prevV = { x: vx, y: vy, z: vz };
    }
    capeSim.prevA = { x: C0.x, y: C0.y, z: C0.z };
    capeSim.primed = true;
    capeSim.t += dt;

    // v7: 망토는 '이동 속도'에 따라 뒤로 날리는 각도가 결정된다 (사용자: "망토가 달릴때는 45도정도 날려줘야지")
    //   대기 5~10° 무게감 있는 처짐 · 걷기 18~25° · 질주 40~45° + 밑단 사인 물결 · 베기 20~30° (베기 리듬에 동기화)
    const clipObj = clips.get(currentClipName);
    const dur = clipObj ? Math.max(0.2, clipObj.duration) : 1.3;
    const nm = currentClipName;
    const nmk = CAPE_KIND[nm.split('@')[0]] || '';
    const at = (currentAction && currentAction.time) || 0;
    let speedTarget = 0.14, gaitP = 0, gaitS = 0, rippleTarget = 0.006;
    if (!restMode) {
      if (nm === 'Mx_Walk' || nm === 'Walk_Loop' || nm === 'Walk_Formal_Loop' || nmk === 'walk') { speedTarget = 0.54; gaitP = 0.030; gaitS = 0.035; rippleTarget = 0.020; }
      else if (nm === 'Mx_Run' || nm === 'Sprint_Loop' || nmk === 'run') { speedTarget = 1.00; gaitP = 0.022; gaitS = 0.028; rippleTarget = 0.055; }   // v10: Mixamo 질주 — 망토 ~42° 어깨 밀착
      else if (nm === 'Jog_Fwd_Loop') { speedTarget = 0.72; gaitP = 0.026; gaitS = 0.030; rippleTarget = 0.034; }
      else if (nm === 'Mx_Slash_Down' || nm === 'Mx_Slash_Cross' || nm === 'Sword_Attack' || nmk === 'light') { speedTarget = 0.34; rippleTarget = 0.022; }
      else if (nm === 'Mx_Slash_Power' || nm === 'Mx_Slash_Combo' || nm === 'Mx_Attack_High' || nm === 'Mx_Attack_Low' || nmk === 'heavy') { speedTarget = 0.44; rippleTarget = 0.030; }   // v11: 강공격·연속 베기 — 망토 ~18°
      else if (nm === 'Mx_Impact' || nm === 'Mx_Block_Idle' || nm === 'Mx_Impact_Blocked' || nm === 'Mx_Impact_Head' || nm === 'Mx_Cast_Spell' || nm === 'Mx_Block_Enter' || nm === 'Mx_Block_Exit' || nmk === 'impact') { speedTarget = 0.20; rippleTarget = 0.010; }
      else if (nm === 'Mx_Death_Back' || nmk === 'death') { speedTarget = 0.16; rippleTarget = 0.008; }   // v11: 뒤로 사망 — 망토 정지에 가깝게
    }
    capeSim.speed += (speedTarget - capeSim.speed) * Math.min(1, dt * 5.0);
    capeSim.ripple += (rippleTarget - capeSim.ripple) * Math.min(1, dt * 4.0);
    const spd = capeSim.speed;
    // v10: 망토 리프트는 이동 속도로만 결정 — 대기 ~8.5° · 걷기 ~24° · 질주 42°(어깨 밀착 유지) · 베기 ~15° · 방어/피격 ~12°
    const liftDeg = spd <= 0.2 ? (7.5 + 1.5 * (spd / 0.2)) : (9 + 33 * Math.pow((spd - 0.2) / 0.8, 0.95));
    const idleAmt = Math.max(0, 1 - spd * 2.6);
    const idleSway = (1.6 * Math.sin(capeSim.t * 1.15) + 0.7 * Math.sin(capeSim.t * 0.63 + 0.8)) * idleAmt;   // ±2.3° 천천히(대기)
    const gaitWave = gaitP * Math.sin(at * Math.PI * 4 / dur);   // 보폭 2회/사이클
    const breathP = 0.004 * Math.sin(capeSim.t * 1.45);
    const tgtP = THREE.MathUtils.clamp(liftDeg * (Math.PI / 180) + idleSway * (Math.PI / 180) + gaitWave + breathP + 0.030 * Math.min(1.5, Math.abs(capeSim.azS)), 0.02, 0.86);
    const tgtS = THREE.MathUtils.clamp(-0.030 * capeSim.axS + gaitS * Math.sin(at * Math.PI * 2 / dur + 0.4) + 0.004 * Math.sin(capeSim.t * 0.9 + 0.6), -0.16, 0.16);
    const KP = 52, KD = 8.8;
    capeSim.thPd += (-KP * (capeSim.thP - tgtP) - KD * capeSim.thPd) * dt;
    capeSim.thP += capeSim.thPd * dt;
    capeSim.thSd += (-KP * (capeSim.thS - tgtS) - KD * capeSim.thSd) * dt;
    capeSim.thS += capeSim.thSd * dt;
    capeSim.thP = THREE.MathUtils.clamp(capeSim.thP, 0.0, 0.86);
    capeSim.thS = THREE.MathUtils.clamp(capeSim.thS, -0.18, 0.18);

    const e = _ce.subVectors(R, L);
    const halfTop = e.length() / 2;
    e.normalize();
    const d = _cd.set(0, -1, 0).applyAxisAngle(_cx, capeSim.thP).applyAxisAngle(_cz, capeSim.thS);
    // 관성 스웨이: 매달린 방향 d 와 수직 낙하(0,-1,0) 의 차이를 아래로 갈수록 반영
    const swX = d.x, swY = d.y + 1, swZ = d.z;

    // 척추 본 체인을 따라 현재 "등 표면 점 + 등쪽 법선" 샘플 갱신 (몸통이 굽어도 망토가 등을 뚫지 않게)
    for (let i = 0; i < CAPE_CHAIN.length; i++) {
      const cb = capeChainBones[i];
      const pt = _ccP[i];
      if (cb.bone && cb.inv) {
        _capeTmp.copy(cb.bone.matrixWorld).multiply(cb.inv);
        pt.set(0, CAPE_CHAIN[i][0], CAPE_CHAIN[i][1]).applyMatrix4(_capeTmp);
        _ccB[i].set(0, 0, -1).transformDirection(_capeTmp);
        if (CAPE_FACING) { rig.group.getWorldQuaternion(_capeQ); _ccB[i].set(0, 0, -1).applyQuaternion(_capeQ); }
      } else {
        pt.set(0, CAPE_CHAIN[i][0], CAPE_CHAIN[i][1]);
        _ccB[i].set(0, 0, -1);
      }
    }

    // v5: 몸통을 크게 비틀거나 숙일 때 척추 본의 '등' 법선이 앞·위로 뒤집혀 망토가 앞으로 넘어가는 문제 방지 —
    // 양 다리뿌리(DEF-thigh.L/R)로 골반의 수평 '뒤' 벡터를 구해 체인 법선을 ±45° 이내로 클램프한다.
    if (capeThighL && capeThighR) {
      _cTL.setFromMatrixPosition(capeThighL.matrixWorld);
      _cTR.setFromMatrixPosition(capeThighR.matrixWorld);
      _cE.set(_cTL.x - _cTR.x, 0, _cTL.z - _cTR.z);
      if (CAPE_FACING) { rig.group.getWorldQuaternion(_capeQ); _cE.set(1, 0, 0).applyQuaternion(_capeQ); _cE.y = 0; }
      if (_cE.lengthSq() > 1e-8) {
        _cE.normalize();
        _cPB.set(0, 1, 0).cross(_cE);   // up × lateral = pelvis back
        if (CAPE_FACING) { _cPB.set(0, 0, -1).applyQuaternion(_capeQ); _cPB.y = 0; }
        if (_cPB.lengthSq() > 1e-8) {
          _cPB.normalize();
          const pcx = (_cTL.x + _cTR.x) / 2, pcz = (_cTL.z + _cTR.z) / 2;   // 골반 중심(수평)
          const TOP_BACK_MAX = 80 * Math.PI / 180;   // v8: 상단 앙커(체인 0~1)는 앞으로 숙인 자세에서도 척추 등 법선을 따라간다
          for (let i = 0; i < CAPE_CHAIN.length; i++) {
            const B = _ccB[i];
            const lim = i <= 1 ? TOP_BACK_MAX : CAPE_BACK_MAX;
            const ang = Math.acos(THREE.MathUtils.clamp(B.dot(_cPB), -1, 1));
            if (ang > lim) B.lerp(_cPB, 1 - lim / ang).normalize();
            if (i <= 1) continue;   // 상단 앙커는 골반 뒤 라인으로 밀지 않는다(숙이면 등이 앞으로 나오므로)
            // 클램프: 체인 기준점이 골반 앞쪽으로 넘어가면(큰 숙임·비틀림) 골반 '뒤' 선(수평) 바깥으로 최소 3cm 유지
            const P = _ccP[i];
            const f = (P.x - pcx) * _cPB.x + (P.z - pcz) * _cPB.z;
            if (f < 0.03) { P.x += _cPB.x * (0.03 - f); P.z += _cPB.z * (0.03 - f); }
          }
        }
      }
    }

    // 등 표면 프로브 스키닝 (몸통이 굽어도 망토가 몸을 뚫지 않게 행별 오프셋 보정)
    let probesOK = false;
    if (capeProbes && capeProbes.length && bodySkinned && bodySkinned.skeleton) {
      const skel = bodySkinned.skeleton;
      skel.update();
      const bm = skel.boneMatrices;
      const pp = _probePos;
      for (let pi = 0; pi < capeProbes.length; pi++) {
        const pr = capeProbes[pi];
        let sx = 0, sy = 0, sz = 0;
        for (let k = 0; k < 4; k++) {
          const w = pr.w[k];
          if (w <= 0) continue;
          const o = pr.j[k] * 16;
          sx += w * (bm[o] * pr.x + bm[o + 4] * pr.y + bm[o + 8] * pr.z + bm[o + 12]);
          sy += w * (bm[o + 1] * pr.x + bm[o + 5] * pr.y + bm[o + 9] * pr.z + bm[o + 13]);
          sz += w * (bm[o + 2] * pr.x + bm[o + 6] * pr.y + bm[o + 10] * pr.z + bm[o + 14]);
        }
        pp[pi * 3] = sx; pp[pi * 3 + 1] = sy; pp[pi * 3 + 2] = sz;
      }
      probesOK = true;
    }

    const out = capeOuterMesh.geometry.attributes.position.array;
    const inn = capeInnerMesh.geometry.attributes.position.array;
    const rim = capeRimMesh.geometry.attributes.position.array;
    const { cols, rows, len, topHalf, botHalf, thick } = CAPE;
    const pad = armorPad();   // v12: 갑옷 착용 시 망토 여유(강철 판금 두께)
    const wScale = halfTop / topHalf;
    const lastChain = CAPE_CHAIN.length - 1;

    // 1) v11: 중력 드레이프 행 기준점 — 상단 앵커(윗등)에서 아래로 내려가며 방향이 척추 접선 → 중력(시뮬 방향 d)으로 전환.
    //    몸을 크게 숙여도 망토가 등 위로 부풀어 뒤집히지 않고 아래로 처진다.
    //    몸 관통 방지: 등 법선 B 방향으로 척추 체인(골반 아래는 수직 연장)에서 최소 req 이상 떨어뜨린다 + 프로브 실측.
    const segLen = len / (rows - 1);
    const chainN = CAPE_CHAIN.length;
    const chainT = [];
    for (let i = 0; i < chainN; i++) {
      const tv = new THREE.Vector3();
      if (i < chainN - 1) tv.subVectors(_ccP[i + 1], _ccP[i]); else tv.set(0, -1, 0);
      if (tv.lengthSq() < 1e-8) tv.set(0, -1, 0);
      chainT.push(tv.normalize());
    }
    // 체인 + 골반 아래 수직 연장 가상점
    const chainExt = new THREE.Vector3(_ccP[chainN - 1].x, _ccP[chainN - 1].y - len, _ccP[chainN - 1].z);
    const chainTangentAt = (hRest) => {
      if (hRest >= CAPE_CHAIN[0][0]) return chainT[0].clone();
      for (let i = 0; i < chainN - 1; i++) {
        const y0 = CAPE_CHAIN[i][0], y1 = CAPE_CHAIN[i + 1][0];
        if (hRest <= y0 && hRest >= y1) {
          const t = (y0 - hRest) / (y0 - y1);
          const out = chainT[i].clone().lerp(chainT[i + 1], t);
          if (out.lengthSq() < 1e-8) out.set(0, -1, 0);
          return out.normalize();
        }
      }
      return new THREE.Vector3(0, -1, 0);
    };
    const chainBackAt = (hRest, out) => {
      if (hRest >= CAPE_CHAIN[0][0]) return out.copy(_ccB[0]);
      for (let i = 0; i < chainN - 1; i++) {
        const y0 = CAPE_CHAIN[i][0], y1 = CAPE_CHAIN[i + 1][0];
        if (hRest <= y0 && hRest >= y1) {
          const t = (y0 - hRest) / (y0 - y1);
          return out.copy(_ccB[i]).lerp(_ccB[i + 1], t).normalize();
        }
      }
      return out.copy(_ccB[chainN - 1]);
    };
    const _drQ = new THREE.Vector3(), _drSeg = new THREE.Vector3(), _drDir = new THREE.Vector3(), _drRad = new THREE.Vector3();
    const closestOnChain = (pt) => {
      let best = 1e9;
      for (let i = 0; i <= chainN - 1; i++) {
        const a = _ccP[Math.min(i, chainN - 1)], b = (i < chainN - 1) ? _ccP[i + 1] : chainExt;
        _drSeg.subVectors(b, a);
        const ll = _drSeg.lengthSq() || 1e-9;
        let t = ((pt.x - a.x) * _drSeg.x + (pt.y - a.y) * _drSeg.y + (pt.z - a.z) * _drSeg.z) / ll;
        t = Math.max(0, Math.min(1, t));
        const qx = a.x + _drSeg.x * t, qy = a.y + _drSeg.y * t, qz = a.z + _drSeg.z * t;
        const d2 = (pt.x - qx) * (pt.x - qx) + (pt.y - qy) * (pt.y - qy) + (pt.z - qz) * (pt.z - qz);
        if (d2 < best) { best = d2; _drQ.set(qx, qy, qz); }
      }
      return Math.sqrt(best);
    };
    const sm01 = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const _drPrev = new THREE.Vector3();
    const _drB0 = _ccB[0].clone();
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const hRest = CAPE.restTopY - v * len;
      const row = _capeRows[r];
      row.halfW = (topHalf + (botHalf - topHalf) * Math.pow(v, 1.25)) * wScale;
      const req = 0.018 + pad + thick * 0.5 + 0.048 * Math.pow(v, 1.30);     // 등 표면에서 서서히 떨어져 내리는 여유 (v12: +갑옷 pad)
      if (r === 0) {
        _drPrev.copy(_ccP[0]).addScaledVector(_drB0, req);
        row.P.copy(_drPrev); row.B.copy(_drB0); row.off = 0;
        continue;
      }
      chainBackAt(hRest, _drRad);   // B = 이 높이의 등 법선(골반 아래는 마지막 체인 법선)
      const w = sm01((v - 0.03) / 0.20);   // 상단 3~23% 구간에서 척추 접선 → 중력으로 전환
      _drDir.copy(chainTangentAt(hRest)).multiplyScalar(1 - w).addScaledVector(d, w);
      if (_drDir.lengthSq() < 1e-8) _drDir.copy(d);
      _drDir.normalize();
      row.P.copy(_drPrev).addScaledVector(_drDir, segLen);
      // 2) 등 법선 B 방향으로 최소 req 확보 (척추 체인 + 골반 아래 수직 연장 기준)
      closestOnChain(row.P);
      const sB = (row.P.x - _drQ.x) * _drRad.x + (row.P.y - _drQ.y) * _drRad.y + (row.P.z - _drQ.z) * _drRad.z;
      if (sB < req) row.P.addScaledVector(_drRad, req - sB);
      // 3) 실측 프로브(현재 포즈 몸통 표면) — 이 행 단면(월드) 주변만 보고 바깥으로 더 밀어낸다
      if (probesOK) {
        const pp = _probePos;
        let maxProj = -1e9;
        for (let pi = 0; pi < capeProbes.length; pi++) {
          const dxp = pp[pi * 3] - row.P.x, dyp = pp[pi * 3 + 1] - row.P.y, dzp = pp[pi * 3 + 2] - row.P.z;
          if (Math.abs(dxp * _drDir.x + dyp * _drDir.y + dzp * _drDir.z) > 0.065) continue;
          if (Math.abs(dxp * e.x + dyp * e.y + dzp * e.z) > row.halfW + 0.08) continue;
          const dd = dxp * _drRad.x + dyp * _drRad.y + dzp * _drRad.z;
          if (dd > maxProj) maxProj = dd;
        }
        if (maxProj > 0) {
          const margin = (r <= 2 ? 0.006 : 0.014) + pad;
          const cap = (r <= 2 ? 0.055 : 0.14) + pad;
          row.P.addScaledVector(_drRad, Math.min(cap, maxProj + margin));
        }
      }
      if (row.P.y < 0.02) row.P.y = 0.02;   // 바닥 클램프
      row.B.copy(_drRad); row.off = 0;
      _drPrev.copy(row.P);
    }

    // 2) 정점 생성
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const row = _capeRows[r];
      const rowP = row.P, rowB = row.B;
      const halfW = row.halfW;
      const zOff = row.off;
      const topLift = 0.018 * (1 - v) * (1 - v);
      for (let c = 0; c < cols; c++) {
        const u = (c / (cols - 1)) * 2 - 1;
        const foldRaw = (0.010 + 0.012 * v) * (0.55 * Math.sin(u * Math.PI * 2.1 + 0.7) + 0.30 * Math.sin(u * Math.PI * 3.7 + 2.1)) * (0.25 + 0.75 * v);
        const fold = foldRaw * (CAPE_FACING ? 2.3 : 1);
        const wrapF = CAPE_FACING ? (u * u) * 0.075 * v : 0;
        // 상단 가장자리는 등을 따라 타원형으로 감싼다: 가운데는 뒤로, 양어깨 끝은 앞으로 말림
        const topCurve = (0.012 * (1 - u * u) + 0.004 * u * u) * (1 - v) * (1 - v);   // v12: 어깨·견갑 뒤로만 감김(앞 말림 제거)
        const off = zOff + fold + topCurve - wrapF;
        // v7: 질주·걷기 밑단 사인 물결(billow) — 등을 향한 rowB(뒤) 방향으로만 부풀어 다리·등을 뚫지 않는다
        const rA = capeSim.ripple;
        const rPh = capeSim.t * (4.6 + 4.6 * capeSim.speed);
        const billow = rA * (0.55 + 0.45 * Math.sin(v * 5.4 - rPh + u * 0.9)) * Math.pow(v, 1.45);
        const sideW = rA * 0.35 * Math.sin(v * 4.2 - rPh * 0.8 + 1.7 + u * 1.6) * Math.pow(v, 1.6);
        let px = rowP.x + e.x * u * halfW + rowB.x * off + rowB.x * billow + e.x * sideW;
        let py = rowP.y + e.y * u * halfW + rowB.y * off + topLift * (1 - u * u) + rowB.y * billow + 0.30 * billow;
        let pz = rowP.z + e.z * u * halfW + rowB.z * off + rowB.z * billow + e.z * sideW;
        if (py < 0.014) py = 0.014;   // v11: 바닥 클램프 — 깊은 숙임에서 망토가 바닥을 뚫지 않게
        const i3 = (r * cols + c) * 3;
        out[i3] = px; out[i3 + 1] = py; out[i3 + 2] = pz;
      }
    }
    // v12: 정점별 클리어런스 ① 다리·엉덩이·골반 뒤 평면(수평 pelvis-back) — 깊은 숙임·런지에서도 허벅지·정강이가 망토를 뚫지 않는다
    if (!_capeDisp || _capeDisp.length !== rows * cols) { _capeDisp = new Float32Array(rows * cols); _capeDispTmp = new Float32Array(rows * cols); }
    const disp = _capeDisp; disp.fill(0);
    let lowerN = 0;
    if (capeLowerProbes && capeLowerProbes.length && bodySkinned && bodySkinned.skeleton) {
      const skel2 = bodySkinned.skeleton;
      skel2.update();
      const bm2 = skel2.boneMatrices;
      const lp = _lowerPos, ln = capeLowerProbes.length;
      for (let pi = 0; pi < ln; pi++) {
        const pr = capeLowerProbes[pi];
        let sx = 0, sy = 0, sz = 0;
        for (let kk = 0; kk < 4; kk++) {
          const w = pr.w[kk]; if (w <= 0) continue;
          const o = pr.j[kk] * 16;
          sx += w * (bm2[o] * pr.x + bm2[o + 4] * pr.y + bm2[o + 8] * pr.z + bm2[o + 12]);
          sy += w * (bm2[o + 1] * pr.x + bm2[o + 5] * pr.y + bm2[o + 9] * pr.z + bm2[o + 13]);
          sz += w * (bm2[o + 2] * pr.x + bm2[o + 6] * pr.y + bm2[o + 10] * pr.z + bm2[o + 14]);
        }
        lp[pi * 3] = sx; lp[pi * 3 + 1] = sy; lp[pi * 3 + 2] = sz;
      }
      lowerN = ln;
    }
    if (CAPE_V12.lower && lowerN && capeThighL && capeThighR) {
      _cTL.setFromMatrixPosition(capeThighL.matrixWorld);
      _cTR.setFromMatrixPosition(capeThighR.matrixWorld);
      _cE.set(_cTL.x - _cTR.x, 0, _cTL.z - _cTR.z);
      if (CAPE_FACING) { rig.group.getWorldQuaternion(_capeQ); _cE.set(1, 0, 0).applyQuaternion(_capeQ); _cE.y = 0; }
      if (_cE.lengthSq() > 1e-8) {
        _cE.normalize();
        _cPB.set(0, 1, 0).cross(_cE); _cPB.y = 0;
          if (CAPE_FACING) { _cPB.set(0, 0, -1).applyQuaternion(_capeQ); _cPB.y = 0; }
        if (_cPB.lengthSq() > 1e-8) {
          _cPB.normalize();
          const pcx = (_cTL.x + _cTR.x) / 2, pcz = (_cTL.z + _cTR.z) / 2;
          const bX = _cPB.x, bZ = _cPB.z, eX = _cE.x, eZ = _cE.z;
          const marginL = 0.024 + pad + thick;
          const lp = _lowerPos;
          for (let c = 0; c < cols; c++) {
            let carry = 0;
            for (let r = 1; r < rows; r++) {
              const i3 = (r * cols + c) * 3;
              const vx0 = out[i3], vy0 = out[i3 + 1], vz0 = out[i3 + 2];
              let need = 0;
              for (let pi = 0; pi < lowerN; pi++) {
                const py = lp[pi * 3 + 1];
                if (vy0 - py > 0.085 || py - vy0 > 0.20) continue;
                const px = lp[pi * 3], pz = lp[pi * 3 + 2];
                const dl = (vx0 - px) * eX + (vz0 - pz) * eZ;
                if (dl > 0.125 || dl < -0.125) continue;
                const sV = (vx0 - pcx) * bX + (vz0 - pcz) * bZ;
                const sP = (px - pcx) * bX + (pz - pcz) * bZ;
                const d = sP + marginL - sV;
                if (d > need) need = d;
              }
              let push = need > carry ? need : carry;
              if (push > 0.65) push = 0.65;
              disp[r * cols + c] = push;
              carry = push;
            }
          }
          // 가로 스무딩(3회) — 열마다 튀는 값을 부드러운 천 주름으로
          const dtmp = _capeDispTmp;
          for (let it = 0; it < CAPE_V12.smooth; it++) {
            dtmp.set(disp);
            for (let r = 1; r < rows; r++) {
              const o = r * cols;
              for (let c = 0; c < cols; c++) {
                const l = c > 0 ? dtmp[o + c - 1] : dtmp[o + c];
                const rr = c < cols - 1 ? dtmp[o + c + 1] : dtmp[o + c];
                disp[o + c] = 0.25 * l + 0.5 * dtmp[o + c] + 0.25 * rr;
              }
            }
          }
          for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
            const p = disp[r * cols + c];
            if (p > 0.0005) { const i3 = (r * cols + c) * 3; const pp2 = p + 0.006; out[i3] += bX * pp2; out[i3 + 2] += bZ * pp2; }
          }
        }
      }
    }
    // ② 몸통(등·옆구리·견갑) 프로브 — 정점별 '피부 법선 바깥 pad+1.2cm' 유지(측면 자락이 옆구리를 뚫지 않게)
    if (CAPE_V12.torso && probesOK) {
      const pp = _probePos, pn = capeProbes.length, pnr = _probeNrm;
      const skel3 = bodySkinned.skeleton;
      const bm3 = skel3.boneMatrices;
      for (let pi = 0; pi < pn; pi++) {
        const pr = capeProbes[pi];
        let nx = 0, ny = 0, nz = 0;
        for (let k = 0; k < 4; k++) {
          const w = pr.w[k]; if (w <= 0) continue;
          const o = pr.j[k] * 16;
          nx += w * (bm3[o] * pr.nx + bm3[o + 4] * pr.ny + bm3[o + 8] * pr.nz);
          ny += w * (bm3[o + 1] * pr.nx + bm3[o + 5] * pr.ny + bm3[o + 9] * pr.nz);
          nz += w * (bm3[o + 2] * pr.nx + bm3[o + 6] * pr.ny + bm3[o + 10] * pr.nz);
        }
        const nl = Math.hypot(nx, ny, nz) || 1;
        pnr[pi * 3] = nx / nl; pnr[pi * 3 + 1] = ny / nl; pnr[pi * 3 + 2] = nz / nl;
      }
      const need = pad + thick + 0.012, reach2 = 0.085 * 0.085;   // v12: 내피(외피-두께)까지 고려
      let _dbgN = 0, _dbgMax = 0;
      for (let it = 0; it < 2; it++) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const i3 = (r * cols + c) * 3;
            const vx = out[i3], vy = out[i3 + 1], vz = out[i3 + 2];
            let bestDef = 0, bx = 0, by = 0, bz = 0;
            for (let pi = 0; pi < pn; pi++) {
              const dx = vx - pp[pi * 3], dy = vy - pp[pi * 3 + 1], dz = vz - pp[pi * 3 + 2];
              if (dx * dx + dy * dy + dz * dz > reach2) continue;
              const nx = pnr[pi * 3], ny = pnr[pi * 3 + 1], nz = pnr[pi * 3 + 2];
              const sd = dx * nx + dy * ny + dz * nz;
              const def = need - sd;
              if (def > bestDef) { bestDef = def; bx = nx; by = ny; bz = nz; }
            }
            if (bestDef > 0) {
              const k2 = Math.min(bestDef, 0.05);
              out[i3] += bx * k2; out[i3 + 1] += by * k2; out[i3 + 2] += bz * k2;
              _dbgN++; if (k2 > _dbgMax) _dbgMax = k2;
            }
          }
        }
      }
      window.__capeDbg2 = { n: _dbgN, max: +_dbgMax.toFixed(4), pn: pn, need: +need.toFixed(3) };
    }
    // 내피 = 외피 - 두께 법선
    for (let r = 0; r < rows; r++) {
      const rowB = _capeRows[r].B;
      for (let c = 0; c < cols; c++) {
        const i3 = (r * cols + c) * 3;
        inn[i3] = out[i3] - rowB.x * thick; inn[i3 + 1] = out[i3 + 1] - rowB.y * thick; inn[i3 + 2] = out[i3 + 2] - rowB.z * thick;
      }
    }
    let k = 0;
    for (let i = 0; i < CAPE_RIM.length; i++) {
      const a = CAPE_RIM[i], bb = CAPE_RIM[(i + 1) % CAPE_RIM.length];
      const a3 = (a[0] * cols + a[1]) * 3, b3 = (bb[0] * cols + bb[1]) * 3;
      const quad = [
        out[a3], out[a3 + 1], out[a3 + 2], inn[a3], inn[a3 + 1], inn[a3 + 2], out[b3], out[b3 + 1], out[b3 + 2],
        out[b3], out[b3 + 1], out[b3 + 2], inn[a3], inn[a3 + 1], inn[a3 + 2], inn[b3], inn[b3 + 1], inn[b3 + 2],
      ];
      for (let q = 0; q < 18; q++) rim[k++] = quad[q];
    }
    capeOuterMesh.geometry.attributes.position.needsUpdate = true;
    capeInnerMesh.geometry.attributes.position.needsUpdate = true;
    capeRimMesh.geometry.attributes.position.needsUpdate = true;
    capeOuterMesh.geometry.computeVertexNormals();
    capeInnerMesh.geometry.computeVertexNormals();
    capeRimMesh.geometry.computeVertexNormals();
  }

  function applyGearVisibility() {
    const on = gearOn.master;
    /* 2026-12-26 장비 슬롯 기준 — 검=무기 슬롯 · 방패=보조 슬롯 · 망토=망토 슬롯 · 천옷/갑옷=갑옷 슬롯.
     * 빈 슬롯(null)이면 3D 메시도 보이지 않는다(가림용 꼼수가 아니라 실제 장착 상태를 그대로 반영). */
    if (gearRoot.sword) gearRoot.sword.visible = on && equipOn.weapon && gearOn.sword && !classGearMode;
    if (gearRoot.shield) gearRoot.shield.visible = on && equipOn.offhand && gearOn.shield && !shieldGearHidden;
    const capeVis = on && equipOn.cape && gearOn.cape;
    if (capeOuterMesh) capeOuterMesh.visible = capeVis;
    if (capeInnerMesh) capeInnerMesh.visible = capeVis;
    if (capeRimMesh) capeRimMesh.visible = capeVis;
    const bG = document.getElementById('btnGear'), bS = document.getElementById('btnSword');
    const bSh = document.getElementById('btnShield'), bC = document.getElementById('btnCape');
    if (bG) { bG.classList.toggle('active', on); bG.textContent = on ? '기사 장비 ON' : '기사 장비 OFF'; }
    if (bS) bS.classList.toggle('active', on && equipOn.weapon && gearOn.sword);
    if (bSh) bSh.classList.toggle('active', on && equipOn.offhand && gearOn.shield);
    if (bC) bC.classList.toggle('active', on && equipOn.cape && gearOn.cape);
  }

  function attachGear() {
    if (!heroRoot) return;
    ensureGearMaterials();
    if (!capeOuterMesh) buildCapeGeoms();
    if (gearAsset.sword) attachWeapon('sword', SWORD_MOUNT);
    if (gearAsset.shield) attachWeapon('shield', SHIELD_MOUNT);
    findBodySkinned();
    if (bodySkinned) buildCapeProbes(bodySkinned);
    setupArmTwist();
    _shieldArmPts = null; _shieldBackGrid = null;
    buildCloth();   // v12 기본 천옷(린넨 튜닉·숄·가죽 벨트·울 바지·부츠) — 강철 갑옷/투구는 기본 OFF(미생성)
    capeBone = findHeroBone('DEF-spine.003');
    capeThighL = findHeroBone('DEF-thigh.L');
    capeThighR = findHeroBone('DEF-thigh.R');
    capeInvRest = restBoneWorlds['DEF-spine.003'] ? restBoneWorlds['DEF-spine.003'].clone().invert() : null;
    for (let i = 0; i < CAPE_CHAIN.length; i++) {
      const bn = CAPE_CHAIN[i][2];
      capeChainBones[i].bone = findHeroBone(bn);
      capeChainBones[i].inv = restBoneWorlds[bn] ? restBoneWorlds[bn].clone().invert() : null;
    }
    capeSim.prevA = null; capeSim.prevV = null; capeSim.axS = 0; capeSim.azS = 0; capeSim.thPd = 0; capeSim.thSd = 0; capeSim.primed = false;
    capeSim.speed = 0.12; capeSim.ripple = 0.006; capeSim.thP = 0.10; capeSim.thS = 0;
    applyGearVisibility();
    if (equipOn.cape) updateCape(0.016);
    if (heroRoot) heroRoot.updateMatrixWorld(true);
    updateShieldUpright();
  }

  (function bindGearButtons() {
    const bG = document.getElementById('btnGear');
    if (!bG) return;
    bG.addEventListener('click', () => {
      gearOn.master = !gearOn.master;
      if (gearOn.master) { gearOn.sword = true; gearOn.shield = true; gearOn.cape = true; }
      applyGearVisibility();
    });
    [['btnSword', 'sword'], ['btnShield', 'shield'], ['btnCape', 'cape']].forEach((pair) => {
      const el = document.getElementById(pair[0]);
      if (!el) return;
      el.addEventListener('click', () => {
        const key = pair[1];
        gearOn[key] = !(gearOn.master && gearOn[key]);
        gearOn.master = true;
        applyGearVisibility();
      });
    });
  })();

  const OUTFIT = { mode: 'cloth', helm: false };   // 복장: 'base' 기본 몸 / 'cloth' Lv 1 천옷 / 'armor' 강철 갑옷
  const armorMeshes = [];
  const clothMeshes = [];
  const helmMeshes = [];
  const AM = {};
  let _bodyParts = null;
  let _restBoneAll = null;

  function _s01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function armorPad() {
    if (OUTFIT.mode === 'armor' && armorMeshes.length) return 0.022;
    if (OUTFIT.mode === 'cloth' && clothMeshes.length) return 0.010;
    return 0;
  }

  function makeSteelTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#b6bec8'; g.fillRect(0, 0, 128, 128);
    for (let k = 0; k < 260; k++) {
      g.globalAlpha = 0.05 + Math.random() * 0.07;
      g.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#5d6670';
      const y = Math.random() * 128 | 0, x = Math.random() * 128 | 0, w = 10 + Math.random() * 40 | 0;
      g.fillRect(x, y, w, 1);
    }
    for (let k = 0; k < 90; k++) {
      g.globalAlpha = 0.10 + Math.random() * 0.14;
      g.fillStyle = '#3e464f';
      g.fillRect(Math.random() * 128 | 0, Math.random() * 128 | 0, 1 + (Math.random() * 2 | 0), 1 + (Math.random() * 2 | 0));
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(8, maxAnisoCache || 1);
    return t;
  }
  function makeSteelRoughTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, 128, 128);   // roughnessMap(g) × roughness
    for (let k = 0; k < 460; k++) {
      g.globalAlpha = 0.10 + Math.random() * 0.16;
      g.fillStyle = Math.random() < 0.5 ? '#ffffff' : '#6c6c6c';
      g.fillRect(Math.random() * 128 | 0, Math.random() * 128 | 0, 4 + Math.random() * 16 | 0, 1);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = Math.min(8, maxAnisoCache || 1);
    return t;
  }

  function ensureArmorMaterials() {
    if (AM.steel) return;
    if (!envTex) envTex = makeStudioEnv();
    const st = makeSteelTex(), sr = makeSteelRoughTex();
    AM.steel = new THREE.MeshStandardMaterial({ color: 0xaab2bd, map: st, roughnessMap: sr, bumpMap: sr, bumpScale: 0.0016, metalness: 0.78, roughness: 0.34, envMap: envTex, envMapIntensity: 1.05, side: THREE.DoubleSide });
    AM.steelDark = new THREE.MeshStandardMaterial({ color: 0x6f7782, map: st, roughnessMap: sr, bumpMap: sr, bumpScale: 0.0012, metalness: 0.78, roughness: 0.42, envMap: envTex, envMapIntensity: 0.9, side: THREE.DoubleSide });
    AM.brass = new THREE.MeshStandardMaterial({ color: 0xc6943f, roughness: 0.30, metalness: 0.9, envMap: envTex, envMapIntensity: 1.15, side: THREE.DoubleSide });
    AM.leather = new THREE.MeshStandardMaterial({ map: makeWeaveTex('#4a2e1a', '#23140b', '#6b4526', 0.16), color: 0xffffff, roughness: 0.85, metalness: 0.02, side: THREE.DoubleSide });
    AM.leather.map.repeat.set(3, 1);
  }

  function restBonePos(name) {
    const m = _restBoneAll && _restBoneAll[name.replace(/\./g, '')];
    if (!m) return null;
    return new THREE.Vector3().setFromMatrixPosition(m);
  }

  // ---- 몸통 휴지 정점 분류(부위별 단면 피팅용) ----
  function analyzeBodyForArmor() {
    if (_bodyParts) return _bodyParts;
    const body = bodySkinned;
    const geo = body.geometry;
    const pa = geo.attributes.position, ja = geo.attributes.skinIndex, wa = geo.attributes.skinWeight;
    const bones = body.skeleton.bones.map((b) => b.name.replace(/\./g, ''));
    const parts = { torso: [], armU: { L: [], R: [] }, forearm: { L: [], R: [] }, hand: { L: [], R: [] }, thigh: { L: [], R: [] }, shin: { L: [], R: [] }, foot: { L: [], R: [] } };
    const pool = [];
    for (let i = 0; i < pa.count; i++) {
      const jj = [ja.getX(i), ja.getY(i), ja.getZ(i), ja.getW(i)];
      const ww = [wa.getX(i), wa.getY(i), wa.getZ(i), wa.getW(i)];
      let bw = -1, bj = 0;
      for (let k = 0; k < 4; k++) { if (ww[k] > bw) { bw = ww[k]; bj = jj[k]; } }
      const bn = bones[bj] || '';
      const side = /L$/.test(bn) ? 'L' : /R$/.test(bn) ? 'R' : '';
      let g = null;
      if (/upper_arm/.test(bn)) g = 'armU';
      else if (/forearm/.test(bn)) g = 'forearm';
      else if (/hand|thumb|f_index|f_middle|f_ring|f_pinky/.test(bn)) g = 'hand';
      else if (/thigh/.test(bn)) g = 'thigh';
      else if (/shin/.test(bn)) g = 'shin';
      else if (/foot|toe/.test(bn)) g = 'foot';
      else if (/spine|hips|neck|shoulder/.test(bn)) g = 'torso';
      if (!g) continue;
      const p = new THREE.Vector3(pa.getX(i), pa.getY(i), pa.getZ(i));
      if (g === 'torso') parts.torso.push(p);
      else if (parts[g] && parts[g][side]) parts[g][side].push(p);
      pool.push({ p: p, j: jj, w: ww, g: g, s: side });
    }
    _bodyParts = { parts: parts, pool: pool, bones: bones };
    return _bodyParts;
  }

  // ---- 부위 축 둘레 단면 실측 링 피터 ----
  function fitRings(verts, origin, axis, uDir, tList, opt) {
    const o = opt || {};
    const n = o.n || 16;
    const arc = o.arc !== undefined ? o.arc : Math.PI * 2;
    const full = arc >= Math.PI * 2 - 1e-6;
    const axisN = axis.clone().normalize();
    const u = uDir.clone().addScaledVector(axisN, -uDir.dot(axisN));
    if (u.lengthSq() < 1e-8) { u.set(1, 0, 0); u.addScaledVector(axisN, -axisN.x); }
    u.normalize();
    const w = new THREE.Vector3().crossVectors(axisN, u).normalize();
    let arcCenter = o.arcCenter;
    if (arcCenter && arcCenter.isVector3) {
      const d = arcCenter.clone().addScaledVector(axisN, -arcCenter.dot(axisN));
      arcCenter = d.lengthSq() > 1e-8 ? Math.atan2(d.dot(w), d.dot(u)) : 0;
    } else arcCenter = arcCenter || 0;
    const clr = typeof o.clearance === 'function' ? o.clearance : () => (o.clearance !== undefined ? o.clearance : 0.016);
    const step = tList.length > 1 ? Math.abs(tList[1] - tList[0]) : 0.05;
    const rows = [];
    const tmp = new THREE.Vector3();
    for (let k = 0; k < tList.length; k++) {
      const t = tList[k];
      const halfBand = o.band !== undefined ? o.band : Math.max(0.035, step * 0.62);
      const bins = new Float32Array(n).fill(-1);
      for (let i = 0; i < verts.length; i++) {
        const p = verts[i];
        tmp.subVectors(p, origin);
        const s = tmp.dot(axisN);
        if (Math.abs(s - t) > halfBand) continue;
        const dx = tmp.dot(u), dz = tmp.dot(w);
        const rr = Math.hypot(dx, dz);
        if (rr < 1e-5) continue;
        let ang = Math.atan2(dz, dx) - arcCenter;
        if (full) ang = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        else {
          ang = Math.atan2(Math.sin(ang), Math.cos(ang));
          if (Math.abs(ang) > arc / 2) continue;
          ang = ang + arc / 2;
        }
        const bi = Math.min(n - 1, Math.floor(ang / arc * n));
        if (rr > bins[bi]) bins[bi] = rr;
      }
      const valid = [];
      for (let i = 0; i < n; i++) if (bins[i] >= 0) valid.push(i);
      if (!valid.length) continue;
      const filled = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (bins[i] >= 0) { filled[i] = bins[i]; continue; }
        let best = -1, bd = 1e9;
        for (let q = 0; q < valid.length; q++) { const v = valid[q]; let d = Math.abs(i - v); if (full) d = Math.min(d, n - d); if (d < bd) { bd = d; best = v; } }
        filled[i] = bins[best];
      }
      const c = clr(t, k);
      const row = [];
      for (let i = 0; i < n; i++) {
        const a = full ? arcCenter + ((i + 0.5) / n) * arc : arcCenter - arc / 2 + ((i + 0.5) / n) * arc;
        const r = filled[i] + c;
        row.push(new THREE.Vector3().copy(origin).addScaledVector(axisN, t).addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r));
      }
      rows.push(row);
    }
    return { rows: rows, u: u, w: w, axis: axisN };
  }

  function loftGeometry(rows, closed, skip) {
    const R = rows.length, C = rows[0].length;
    const pos = [];
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) { const p = rows[r][c]; pos.push(p.x, p.y, p.z); }
    const idx = [];
    const cn = closed ? C : C - 1;
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < cn; c++) {
      if (skip && skip(r, c)) continue;
      const c2 = (c + 1) % C;
      const a = r * C + c, b = r * C + c2, d = (r + 1) * C + c, e = (r + 1) * C + c2;
      idx.push(a, b, d, b, e, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // 링(또는 호) 둘레 황동 테두리 파이프
  function tubeGeometry(points, radius, sides, closed) {
    const n = points.length, sd = sides || 6;
    const isClosed = closed !== false;
    const ctr = new THREE.Vector3();
    for (let i = 0; i < n; i++) ctr.add(points[i]);
    ctr.multiplyScalar(1 / n);
    const pos = [];
    const tan = new THREE.Vector3(), out = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const p = points[i], a = points[(i + n - 1) % n], b = points[(i + 1) % n];
      if (!isClosed && i === 0) tan.subVectors(points[1], p);
      else if (!isClosed && i === n - 1) tan.subVectors(p, points[n - 2]);
      else tan.subVectors(b, a);
      tan.normalize();
      out.subVectors(p, ctr);
      n1.copy(out).addScaledVector(tan, -out.dot(tan));
      if (n1.lengthSq() < 1e-10) n1.set(0, 1, 0);
      n1.normalize();
      n2.crossVectors(tan, n1).normalize();
      for (let s = 0; s < sd; s++) {
        const ang = s / sd * Math.PI * 2;
        pos.push(p.x + n1.x * Math.cos(ang) * radius + n2.x * Math.sin(ang) * radius,
                 p.y + n1.y * Math.cos(ang) * radius + n2.y * Math.sin(ang) * radius,
                 p.z + n1.z * Math.cos(ang) * radius + n2.z * Math.sin(ang) * radius);
      }
    }
    const idx = [];
    const segs = isClosed ? n : n - 1;
    for (let i = 0; i < segs; i++) for (let s = 0; s < sd; s++) {
      const a = i * sd + s, b = i * sd + (s + 1) % sd, c = ((i + 1) % n) * sd + s, d = ((i + 1) % n) * sd + (s + 1) % sd;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // ---- 스키니드 갑옷: 가장 가까운 몸통 정점의 스킨 웨이트를 복사해 몸과 같이 구부러지게 ----
  function bindSkinnedArmor(geo, mat, groupFilter, destList) {
    const body = bodySkinned;
    const bp = _bodyParts;
    const pool = [];
    const match = typeof groupFilter === 'function' ? groupFilter : (e) => (!groupFilter || e.g === groupFilter);
    for (let i = 0; i < bp.pool.length; i++) if (match(bp.pool[i])) pool.push(bp.pool[i]);
    const CELL = 0.06, grid = new Map();
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i].p, k = Math.floor(p.x / CELL) + ',' + Math.floor(p.y / CELL) + ',' + Math.floor(p.z / CELL);
      let arr = grid.get(k); if (!arr) { arr = []; grid.set(k, arr); }
      arr.push(i);
    }
    const pa = geo.attributes.position; const n = pa.count;
    const ja = new Uint16Array(n * 4), wa = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL);
      let best = -1, bd = 1e18;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
        const arr = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
        if (!arr) continue;
        for (let q = 0; q < arr.length; q++) {
          const e = pool[arr[q]].p;
          const dd = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) + (e.z - z) * (e.z - z);
          if (dd < bd) { bd = dd; best = arr[q]; }
        }
      }
      if (best < 0) {
        for (let q = 0; q < pool.length; q++) {
          const e = pool[q].p;
          const dd = (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) + (e.z - z) * (e.z - z);
          if (dd < bd) { bd = dd; best = q; }
        }
      }
      const src = pool[best];
      ja[i * 4] = src.j[0]; ja[i * 4 + 1] = src.j[1]; ja[i * 4 + 2] = src.j[2]; ja[i * 4 + 3] = src.j[3];
      wa[i * 4] = src.w[0]; wa[i * 4 + 1] = src.w[1]; wa[i * 4 + 2] = src.w[2]; wa[i * 4 + 3] = src.w[3];
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ja, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(wa, 4));
    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.bind(body.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
    (body.parent || heroRoot).add(mesh);
    (destList || armorMeshes).push(mesh);
    return mesh;
  }

  // ---- 강체 부위: 휴지 월드 → 본 로컬로 구워서 본에 직속 ----
  function attachRigid(boneName, geo, mat, list) {
    const bone = findHeroBone(boneName);
    if (!bone) return null;
    const rw = _restBoneAll && _restBoneAll[bone.name];
    let inv;
    if (rw) inv = new THREE.Matrix4().copy(rw).invert();
    else { heroRoot.updateMatrixWorld(true); inv = new THREE.Matrix4().copy(bone.matrixWorld).invert(); }
    geo.applyMatrix4(inv);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false;
    bone.add(m);
    if (list) list.push(m);
    return m;
  }
    function buildArmor() { /* v12 강철 판금 갑옷·양동이 투구는 기본 OFF (OUTFIT.mode = cloth) — 코드 도형 미생성 */ }

  // ============================================================================
  // v12: Lv 1 기본 천옷 (스타터 린넨 튜닉) — 절차 생성 의상 레이어
  //   거친 무명 린넨 튜닉(끈 V넥·걷어올린 소매)·어깨 숄·가죽 벨트+주머니·숯색 울 바지·가죽 앵클부츠
  // ============================================================================
  function makeLinenTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#cdc1a6'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 3) {
      g.globalAlpha = 0.16; g.fillStyle = (i % 6 === 0) ? '#a8997a' : '#e7dcc3';
      g.fillRect(0, i, 128, 1.5);
      g.globalAlpha = 0.12; g.fillStyle = (i % 6 === 0) ? '#e7dcc3' : '#a8997a';
      g.fillRect(i, 0, 1.5, 128);
    }
    for (let k = 0; k < 420; k++) {
      g.globalAlpha = 0.10 + Math.random() * 0.10;
      g.fillStyle = Math.random() < 0.5 ? '#8f8266' : '#f0e7d0';
      g.fillRect(Math.random() * 128 | 0, Math.random() * 128 | 0, 3 + (Math.random() * 8 | 0), 1 + (Math.random() * 2 | 0));
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(8, maxAnisoCache || 1);
    return t;
  }
  function makeLinenBumpTex() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#808080'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 3) {
      g.globalAlpha = 0.5; g.fillStyle = (i % 6 === 0) ? '#c4c4c4' : '#404040';
      g.fillRect(0, i, 128, 1.5);
      g.fillStyle = (i % 6 === 0) ? '#404040' : '#b4b4b4';
      g.fillRect(i, 0, 1.5, 128);
    }
    g.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function ensureClothMaterials() {
    if (AM.linen) return;
    ensureArmorMaterials();
    const lt = makeLinenTex(), lb = makeLinenBumpTex();
    AM.linen = new THREE.MeshStandardMaterial({ map: lt, bumpMap: lb, bumpScale: 0.0022, color: 0xffffff, roughness: 0.92, metalness: 0.0, side: THREE.DoubleSide });
    AM.linen.map.repeat.set(3, 3);
    AM.linenShawl = new THREE.MeshStandardMaterial({ map: lt, bumpMap: lb, bumpScale: 0.0022, color: 0xe2d8c4, roughness: 0.93, metalness: 0.0, side: THREE.DoubleSide });
    AM.wool = new THREE.MeshStandardMaterial({ map: makeWeaveTex('#3c3a37', '#232120', '#57534e', 0.20), color: 0xffffff, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
    AM.wool.map.repeat.set(5, 5);
    AM.bootLeather = new THREE.MeshStandardMaterial({ map: makeWeaveTex('#5b3b25', '#33200f', '#7a5233', 0.14), color: 0xffffff, roughness: 0.84, metalness: 0.02, side: THREE.DoubleSide });
    AM.bootLeather.map.repeat.set(3, 3);
    AM.laceCord = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9, metalness: 0.0, side: THREE.DoubleSide });
  }

  function footShellGeometry(S, clr, opts) {
    /* 2026-12-26 1탄(박지훈 님 "맨발이더라") — 앞뒤 끝 여유를 넓히고 끝 행을 거의 닫지 않는다.
     *  기존: z 끝 여유 1cm + 끝 행 0.55 축소 → 발끝·뒤꿈치 피부가 가죽 껍질 밖으로 뚫고 나와 맨발처럼 보였다. */
    const fv = _bodyParts.parts.foot[S];
    let zmin = 9, zmax = -9;
    for (let i = 0; i < fv.length; i++) { if (fv[i].z < zmin) zmin = fv[i].z; if (fv[i].z > zmax) zmax = fv[i].z; }
    const NR = (opts && opts.nr) || 12, NU = 14;
    const ext = 0.065;                  // 발끝·뒤꿈치 바깥 여유
    const rows = [];
    for (let k = 0; k <= NR; k++) {
      const zc = zmin - ext + (zmax - zmin + ext * 2) * k / NR;
      const zsel = Math.max(zmin, Math.min(zmax, zc));   // 끝 여유 구간은 끝 단면을 그대로 쓴다
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9, cnt = 0;
      for (let i = 0; i < fv.length; i++) {
        const p = fv[i]; if (Math.abs(p.z - zsel) > 0.055) continue;
        if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; cnt++;
      }
      if (!cnt) continue;
      const cx = (x0 + x1) / 2, rx = (x1 - x0) / 2 + clr * 1.8;
      const yb = Math.min(y0, 0.02) - 0.040, yt = y1 + clr + 0.016;   // 발바닥·뒤꿈치 밑까지 덮게 아래로 여유(바닥에 묻히는 부분은 보이지 않는다)
      const cy = (yb + yt) / 2, ry = Math.max(0.02, (yt - yb) / 2);
      const shrink = (k === 0 || k === NR) ? 0.90 : 1;
      const row = [];
      for (let u = 0; u < NU; u++) {
        const a = u / NU * Math.PI * 2;
        const px = cx + Math.cos(a) * rx * shrink;
        let py = cy + Math.sin(a) * ry * shrink;
        row.push(new THREE.Vector3(px, py, zc));
      }
      rows.push(row);
    }
    /* 2026-12-26 1탄 — 앞뒤 끝 구멍 닫기: 첫/끝 행을 바깥쪽 한 점으로 모으는 pinch cap 행을 덧붙인다.
     *  (loft 는 옆면만 그려서 같은 구멍으로 발끝·뒤꿈치 피부가 보였다) */
    if (rows.length >= 3) {
      const ctr = (row) => { let x = 0, y = 0, z = 0; for (const p of row) { x += p.x; y += p.y; z += p.z; } return new THREE.Vector3(x / row.length, y / row.length, z / row.length); };
      const r0 = rows[0], rN = rows[rows.length - 1];
      const c0 = ctr(r0), cN = ctr(rN);
      c0.z -= 0.018; cN.z += 0.018;
      rows.unshift(r0.map(() => c0.clone()));
      rows.push(rN.map(() => cN.clone()));
    }
    return rows.length >= 3 ? loftGeometry(rows, true) : null;
  }

  function buildCloth() {
    if (!heroRoot || !bodySkinned) return;
    clothMeshes.forEach((m) => { if (m.parent) m.parent.remove(m); });
    clothMeshes.length = 0;
    if (!_restBoneAll) {
      _restBoneAll = {};
      heroRoot.updateMatrixWorld(true);
      heroRoot.traverse((o) => { if (o.isBone) _restBoneAll[o.name] = heroSpaceMatrix(o); });
    }
    ensureClothMaterials();
    const bp = _bodyParts || analyzeBodyForArmor();
    const V = bp.parts;
    const L = clothMeshes;
    let n = 0;
    const torsoF = (y) => { let z = -9; for (let i = 0; i < V.torso.length; i++) { const p = V.torso[i]; if (Math.abs(p.y - y) < 0.055 && Math.abs(p.x) < 0.075 && p.z > z) z = p.z; } return z > -8 ? z : 0.10; };
    const torsoB = (y) => { let z = 9; for (let i = 0; i < V.torso.length; i++) { const p = V.torso[i]; if (Math.abs(p.y - y) < 0.055 && Math.abs(p.x) < 0.075 && p.z < z) z = p.z; } return z < 8 ? z : -0.09; };

    // ---- 1) 린넨 튜닉(상의) — 허벅지 위 밑단까지, 벨트 위로 살짝 부풀고, V넥 + 끈 ----
    let partMark = L.length;   // 2026-12-26 1탄: 천 상의 · 천 바지 · 천 신발 장비 슬롯별로 따로 숨김/표시
    {
      const ys = [0.84, 0.885, 0.935, 0.99, 1.05, 1.12, 1.19, 1.27, 1.35, 1.42, 1.468, 1.497];
      const tunicV = V.torso.concat(V.thigh.L, V.thigh.R);
      const fit = fitRings(tunicV, new THREE.Vector3(0, 0, -0.015), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), ys, {
        n: 28, band: 0.05,
        clearance: (t, k) => [0.070, 0.054, 0.040, 0.030, 0.021, 0.026, 0.026, 0.025, 0.024, 0.025, 0.030, 0.034][k],
      });
      const rows = fit.rows;
      const NU = rows[0].length;
      // v12: 목둘레 윗행만 목에 밀착 — 어깨 사면(승모근)은 판 형태로 덮고 깔때기 칼라는 방지
      // 2026-12-28: 윗행을 0.58 → 0.30 만 당긴다. 0.58 당기면 윗행(반경 0.174)이 어깨 봉우리(반경 ~0.19)보다
      //   작아져 천이 피부를 파고들었다 → 윗행이 어깨를 감싸고, 그 위로 요크가 목둘레까지 덮는다.
      for (let r = Math.max(0, rows.length - 2); r < rows.length; r++) {
        const wb = (r === rows.length - 1) ? 0.30 : 0.05;
        for (let c = 0; c < NU; c++) {
          const p = rows[r][c];
          const a = Math.atan2(p.z + 0.015, p.x);
          const nx = 0.090 * Math.cos(a), nz = -0.012 + 0.086 * Math.sin(a);
          p.x = p.x + (nx - p.x) * wb; p.z = p.z + (nz - p.z) * wb;
          if (r === rows.length - 1) p.y += 0.010;
        }
      }
      /* ── 2026-12-28 (박지훈 님 "어깨부분 왜 다저래") — 어깨 요크(승모근 덮개) ──
       * 종전 튜닉 윗행(y≈1.507)보다 승모근·어깨 윗면(휴지 y≈1.51~1.56)이 높아 천 밖으로
       * 피부가 뚫고 나왔다. 몸통(척추·쇄골·목) 정점의 실제 높이를 열(각도)별로 재서
       * 윗행 → 목둘레까지 '몸 표면 + 클리어런스' 곡면으로 덮는 요크 행을 얹는다. */
      const YOKE_ROWS = 4, YOKE_CLR = 0.015, CZ = -0.015;
      const tVerts = [];
      for (let i = 0; i < V.torso.length; i++) {
        const p = V.torso[i];
        if (p.y < 1.40) continue;
        const dx = p.x, dz = p.z - CZ, rv = Math.hypot(dx, dz);
        if (rv < 0.03) continue;
        let a = Math.atan2(-dz, dx); if (a < 0) a += Math.PI * 2;
        tVerts.push({ c: Math.min(NU - 1, Math.floor(a / (Math.PI * 2) * NU)), r: rv, y: p.y });
      }
      const surfTop = (c, r, rLo, rHi) => {
        let yy = -9;
        for (let k = 0; k < tVerts.length; k++) {
          const v = tVerts[k];
          if (v.r < r - rLo || v.r > r + rHi) continue;
          let dc = Math.abs(v.c - c); if (dc > NU / 2) dc = NU - dc;
          if (dc > 1) continue;
          if (v.y > yy) yy = v.y;
        }
        return yy;
      };
      // 목둘레 반지름(열별) — 목 높이(1.53~1.59)에 붙은 정점의 최대 반경 + 여유
      const collarR = [];
      for (let c = 0; c < NU; c++) {
        let rr = 0.078;
        for (let k = 0; k < tVerts.length; k++) {
          const v = tVerts[k];
          if (v.y < 1.525 || v.y > 1.59 || v.r < 0.055 || v.r > 0.105) continue;
          if (v.c !== c) continue;
          if (v.r > rr) rr = v.r;
        }
        collarR.push(Math.max(0.070, Math.min(0.100, rr + 0.012)));
      }
      const collarS = collarR.map((_, c) => (collarR[(c + NU - 1) % NU] + collarR[c] * 2 + collarR[(c + 1) % NU]) / 4);
      const topRow = rows[rows.length - 1];
      const topR = [], topY = [], collarY = [];
      for (let c = 0; c < NU; c++) {
        const p = topRow[c];
        const r0 = Math.hypot(p.x, p.z - CZ);
        topR.push(r0); topY.push(p.y);
        const sy = surfTop(c, collarS[c], 0.012, 0.030);
        collarY.push(Math.max(1.505, Math.min(1.585, (sy > -8 ? sy : 1.548) + YOKE_CLR)));
      }
      for (let k = 1; k <= YOKE_ROWS; k++) {
        const t = k / YOKE_ROWS;
        const row = [];
        for (let c = 0; c < NU; c++) {
          const a = ((c + 0.5) / NU) * Math.PI * 2;
          const r = topR[c] + (collarS[c] - topR[c]) * Math.pow(t, 0.85);
          const px = r * Math.cos(a), pz = CZ - r * Math.sin(a);
          const yLin = topY[c] + (collarY[c] - topY[c]) * t;
          const sy = surfTop(c, r, 0.030, 0.030);
          const ySurf = (sy > -8) ? sy + YOKE_CLR : -9;
          const y = Math.max(yLin, ySurf, topY[c] + 0.002 * k);
          row.push(new THREE.Vector3(px, y, pz));
        }
        rows.push(row);
      }
      const skip = (r, c) => {     // 앞면 V넥 개구부
        const a = (c + 0.5) / NU * Math.PI * 2;
        const dn = Math.abs(Math.atan2(Math.sin(a - Math.PI * 1.5), Math.cos(a - Math.PI * 1.5)));
        const dtop = (rows.length - 1) - r;
        let w = 0;
        if (dtop <= YOKE_ROWS - 1) w = 0.20 + dtop * 0.02;          // 요크(목둘레 쪽 0.20 → 0.26)
        else if (dtop === YOKE_ROWS) w = 0.28;                        // y 1.507
        else if (dtop === YOKE_ROWS + 1) w = 0.48;                    // y 1.468
        else if (dtop === YOKE_ROWS + 2) w = 0.28;                    // y 1.42
        if (w > 0 && dn < w) return true;
        return false;
      };
      bindSkinnedArmor(loftGeometry(rows, true, skip), AM.linen, 'torso', L); n++;
      // 앞면 V넥 끈(교차) — 밑단 V 끝 → 목둘레
      const zAt = (y) => { const ri = Math.max(0, Math.min(ys.length - 1, Math.round((y - ys[0]) / (ys[ys.length - 1] - ys[0]) * (ys.length - 1)))); let z = -9; for (const p of rows[ri]) if (Math.abs(p.x) < 0.045 && p.z > z) z = p.z; return z; };
      for (let k = 0; k < 3; k++) {
        const ya = 1.335 + k * 0.038, yb = ya + 0.045;
        const za = zAt(ya) + 0.006, zb = zAt(yb) + 0.006;
        const s = 0.024 + k * 0.006;
        const c1 = [new THREE.Vector3(s, ya, za), new THREE.Vector3(s * 0.5, (ya + yb) / 2, za + 0.008), new THREE.Vector3(-s, yb, zb)];
        const c2 = [new THREE.Vector3(-s, ya, za), new THREE.Vector3(-s * 0.5, (ya + yb) / 2, za + 0.008), new THREE.Vector3(s, yb, zb)];
        bindSkinnedArmor(tubeGeometry(c1, 0.0034, 5, false), AM.laceCord, 'torso', L); n++;
        bindSkinnedArmor(tubeGeometry(c2, 0.0034, 5, false), AM.laceCord, 'torso', L); n++;
      }
    }

    // ---- 2) 소매: 상완(긴 소매) + 전완(걷어올린 롤 소매) — 스키니드 ----
    ['L', 'R'].forEach((S) => {
      const ua = restBonePos('DEF-upper_arm.' + S), el = restBonePos('DEF-forearm.' + S), wr = restBonePos('DEF-hand.' + S);
      if (!ua || !el || !wr) return;
      const armVerts = V.armU[S].concat(V.forearm[S]);
      const axU = new THREE.Vector3().subVectors(el, ua); const Lu = axU.length(); axU.normalize();
      const fU = (e) => e.s === S && (e.g === 'armU' || e.g === 'forearm');
      {
        const ts = [-0.125 * Lu, -0.06 * Lu, 0.02 * Lu, 0.18 * Lu, 0.42 * Lu, 0.68 * Lu, 0.90 * Lu, 1.04 * Lu];
        const fit = fitRings(armVerts, ua, axU, new THREE.Vector3(0, 0, 1), ts, { n: 16, band: 0.05, clearance: (t, k) => [0.062, 0.050, 0.038, 0.028, 0.027, 0.029, 0.031, 0.033][k] });
        if (fit.rows.length >= 3) { bindSkinnedArmor(loftGeometry(fit.rows, true), AM.linen, fU, L); n++; }
      }
      const axF = new THREE.Vector3().subVectors(wr, el); const Lf = axF.length(); axF.normalize();
      {
        const ts = [0.02 * Lf, 0.16 * Lf, 0.34 * Lf, 0.44 * Lf, 0.485 * Lf, 0.52 * Lf];
        const fit = fitRings(V.forearm[S], el, axF, new THREE.Vector3(0, 0, 1), ts, { n: 16, band: 0.04, clearance: (t, k) => [0.032, 0.027, 0.027, 0.036, 0.038, 0.028][k] });
        if (fit.rows.length >= 3) { bindSkinnedArmor(loftGeometry(fit.rows, true), AM.linen, fU, L); n++; }
      }
    });

    // ---- 3) 어깨 숄(린넨 스카프) — 왼쪽 어깨에 걸쳐 앞가슴→등으로 늘어짐 ----
    {
      let yTop = 0;
      for (const p of V.torso) if (Math.abs(p.x - 0.10) < 0.045 && Math.abs(p.z + 0.005) < 0.06 && p.y > yTop) yTop = p.y;
      const pts = [];
      const frontYs = [1.06, 1.15, 1.25, 1.34, 1.415];
      for (const y of frontYs) pts.push(new THREE.Vector3(0.082 + (y - 1.06) * 0.02, y, torsoF(y) + 0.024));
      pts.push(new THREE.Vector3(0.10, Math.min(yTop, 1.478) + 0.018, -0.008));   // v12: 승모근 정점(1.57+)이 아니라 어깨 꼭대기 높이로 제한
      const backYs = [1.43, 1.35, 1.26, 1.17, 1.10];
      for (const y of backYs) pts.push(new THREE.Vector3(0.085 + (y - 1.10) * 0.02, y, torsoB(y) - 0.024));
      const rows = [];
      const NU = 5, halfW = 0.072;
      const T = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3();
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        T.subVectors(b, a).normalize();
        N.set(0, T.z, -T.y).normalize();
        D.set(0, 0, 0); D.subVectors(pts[i], new THREE.Vector3(0, pts[i].y, -0.015));
        if (N.dot(D) < 0) N.negate();
        const row = [];
        for (let u = 0; u < NU; u++) {
          const t = (u / (NU - 1)) * 2 - 1;
          const off = 0.012 + 0.014 * (1 - t * t);
          row.push(new THREE.Vector3(pts[i].x + t * halfW + N.x * off, pts[i].y + N.y * off, pts[i].z + N.z * off));
        }
        rows.push(row);
      }
      bindSkinnedArmor(loftGeometry(rows, false), AM.linenShawl, 'torso', L); n++;
    }

    // ---- 4) 가죽 벨트 + 늘어진 끝자락 + 천 주머니 ----
    {
      const bf = fitRings(V.torso, new THREE.Vector3(0, 0, -0.015), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), [1.050, 1.090], { n: 28, band: 0.045, clearance: () => 0.026 });
      let beltFrontZ = 0.10;
      if (bf.rows.length === 2) {
        bindSkinnedArmor(loftGeometry(bf.rows, true), AM.bootLeather, 'torso', L); n++;
        let zF = -9, xF = 0;
        for (const p of bf.rows[0]) if (p.z > zF) { zF = p.z; xF = p.x; }
        beltFrontZ = zF;
        const bg = new THREE.BoxGeometry(0.056, 0.050, 0.016);
        bg.translate(xF, 1.072, zF + 0.011);
        bindSkinnedArmor(bg, AM.brass, 'torso', L); n++;
        // 늘어진 벨트 끝자락
        const strap = new THREE.BoxGeometry(0.030, 0.150, 0.010);
        strap.translate(xF - 0.036, 1.000, zF + 0.008);
        bindSkinnedArmor(strap, AM.bootLeather, 'torso', L); n++;
        // 천 주머니(오른쪽 앞허리)
        let xMin = 9, zAtMin = 0;
        for (const p of bf.rows[0]) if (p.x < xMin) { xMin = p.x; zAtMin = p.z; }
        const pg = new THREE.SphereGeometry(1, 14, 10);
        pg.scale(0.052, 0.068, 0.036);
        pg.translate(xMin + 0.052, 0.995, zAtMin + 0.085);
        bindSkinnedArmor(pg, AM.linenShawl, 'torso', L); n++;
        bindSkinnedArmor(tubeGeometry(bf.rows[0].map((p) => p.clone()), 0.004, 5, true), AM.laceCord, 'torso', L); n++;
      }
    }

    L.slice(partMark).forEach((m) => { m.userData.clothPart = 'top'; });
    partMark = L.length;

    // ---- 5) 숯색 울 바지(좌석 + 좌·우 허벅지·정강이) — 스키니드 ----
    {
      const seatV = V.torso.filter((p) => p.y < 1.02 && p.y > 0.72).concat(V.thigh.L, V.thigh.R);
      /* 2026-12-28 (허벅지 안쪽/바지 솔기에 피부 점 1개 — PR #923 확대 검수): 좌석(seat) 하단을 y 0.70 → 0.64 까지 내리고
       *  하단 클리어런스 0.017 → 0.024 — 엉덩이·사타구니가 기울어질 때 좌석 밑단과 허벅지 파이프 사이로 피부가 비치지 않는다. */
      const sf = fitRings(seatV, new THREE.Vector3(0, 0, -0.015), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), [0.64, 0.70, 0.76, 0.82, 0.88, 0.94, 1.0], { n: 24, band: 0.05, clearance: (t) => (t < 0.72 ? 0.024 : 0.017) });
      if (sf.rows.length >= 2) { bindSkinnedArmor(loftGeometry(sf.rows, true), AM.wool, (e) => e.g === 'thigh' || e.g === 'torso', L); n++; }
      ['L', 'R'].forEach((S) => {
        const hp = restBonePos('DEF-thigh.' + S), kn = restBonePos('DEF-shin.' + S), an = restBonePos('DEF-foot.' + S);
        if (!hp || !kn || !an) return;
        const axT = new THREE.Vector3().subVectors(kn, hp); const Lt = axT.length(); axT.normalize();
        const legF = (e) => e.s === S && (e.g === 'thigh' || e.g === 'shin');
        {
          const ts = [-0.05 * Lt, 0.06 * Lt, 0.25 * Lt, 0.50 * Lt, 0.75 * Lt, 0.93 * Lt, 1.04 * Lt];
          /* 2026-12-28: 허벅지 파이프 윗단(hip·사타구니 쪽) 클리어런스 0.028 → 0.042 — 앉은 자세·기울인 자세에서 좌석 밑단과의 틈으로 피부가 비치지 않는다 */
          const fit = fitRings(V.thigh[S], hp, axT, new THREE.Vector3(0, 0, 1), ts, { n: 16, band: 0.045, clearance: (t, k) => [0.042, 0.032, 0.026, 0.023, 0.027, 0.035, 0.038][k] });
          if (fit.rows.length >= 3) { bindSkinnedArmor(loftGeometry(fit.rows, true), AM.wool, legF, L); n++; }
        }
        const axS = new THREE.Vector3().subVectors(an, kn); const Ls = axS.length(); axS.normalize();
        {
          const ts = [-0.06 * Ls, 0.0, 0.10 * Ls, 0.42 * Ls, 0.70 * Ls, 0.90 * Ls, 0.96 * Ls];
          const fit = fitRings(V.shin[S], kn, axS, new THREE.Vector3(0, 0, 1), ts, { n: 16, band: 0.04, clearance: (t, k) => [0.038, 0.036, 0.026, 0.023, 0.024, 0.027, 0.030][k] });
          if (fit.rows.length >= 3) { bindSkinnedArmor(loftGeometry(fit.rows, true), AM.wool, legF, L); n++; }
        }
      });
    }

    L.slice(partMark).forEach((m) => { m.userData.clothPart = 'pants'; });
    partMark = L.length;

    // ---- 6) 가죽 앵클부츠(발 + 발목 샤프트) ----
    ['L', 'R'].forEach((S) => {
      const kn = restBonePos('DEF-shin.' + S), an = restBonePos('DEF-foot.' + S);
      const fg = (S === 'L' || S === 'R') ? footShellGeometry(S, 0.022, { nr: 12 }) : null;
      if (fg) { attachRigid('DEF-foot.' + S, fg, AM.bootLeather, L); n++; }
      if (kn && an) {
        const axS = new THREE.Vector3().subVectors(an, kn); const Ls = axS.length(); axS.normalize();
        const sf = fitRings(V.shin[S], kn, axS, new THREE.Vector3(0, 0, 1), [0.80 * Ls, 0.90 * Ls, 0.98 * Ls, 1.02 * Ls], { n: 16, band: 0.04, clearance: (t, k) => [0.020, 0.021, 0.022, 0.027][k] });
        if (sf.rows.length >= 2) { attachRigid('DEF-shin.' + S, loftGeometry(sf.rows, true), AM.bootLeather, L); n++; }
      }
    });

    L.slice(partMark).forEach((m) => { m.userData.clothPart = 'boots'; });
    partMark = L.length;

    diag('11b) v12 Lv 1 기본 천옷 파츠 ' + n + '개 (린넨·숄·가죽·울)');
    applyOutfitVisibility();
  }
  function applyOutfitVisibility() {
    const isArmor = OUTFIT.mode === 'armor', isCloth = OUTFIT.mode === 'cloth';
    armorMeshes.forEach((m) => { m.visible = isArmor; });
    /* 2026-12-26 1탄 — 천옷 3종을 장비 슬롯대로 나눠 표시: 천 상의(armor='cloth') · 천 바지(equipOn.pants) · 천 신발(equipOn.boots) */
    clothMeshes.forEach((m) => {
      const part = m.userData.clothPart || 'top';
      m.visible = (part === 'pants') ? !!equipOn.pants : ((part === 'boots') ? !!equipOn.boots : isCloth);
    });
    helmMeshes.forEach((m) => { m.visible = isArmor && OUTFIT.helm; });
    [['btnOutfitBase', 'base'], ['btnOutfitCloth', 'cloth'], ['btnOutfitArmor', 'armor']].forEach((q) => {
      const b = document.getElementById(q[0]); if (b) b.classList.toggle('active', OUTFIT.mode === q[1]);
    });
    const bH = document.getElementById('btnHelm');
    if (bH) { bH.classList.toggle('active', isArmor && OUTFIT.helm); bH.textContent = (isArmor && OUTFIT.helm) ? '투구 ON' : '투구 OFF'; }
  }
  function setOutfit(mode) {
    if (mode !== 'base' && mode !== 'cloth' && mode !== 'armor') return;
    OUTFIT.mode = mode;
    if (mode !== 'armor') OUTFIT.helm = false;
    applyOutfitVisibility();
  }
  (function bindOutfitButtons() {
    [['btnOutfitBase', 'base'], ['btnOutfitCloth', 'cloth'], ['btnOutfitArmor', 'armor']].forEach((q) => {
      const b = document.getElementById(q[0]);
      if (b) b.addEventListener('click', () => setOutfit(q[1]));
    });
    const bH = document.getElementById('btnHelm');
    if (bH) bH.addEventListener('click', () => {
      if (OUTFIT.mode !== 'armor') { setOutfit('armor'); OUTFIT.helm = true; }
      else OUTFIT.helm = !OUTFIT.helm;
      applyOutfitVisibility();
    });
  })();

  // ============================================================================
  // v12: 방패 세로(수직) 정렬 + 망토 뒤틀림 방지 + 왼팔 가드 리프트
  // ============================================================================
  const SHIELD_UPRIGHT = { gap: 0.008, yawLeft: 22 * Math.PI / 180, lift: 0.03 };
  let _shieldArmPts = null;
  let _shieldBackGrid = null;    // { nx, ny, x0, x1, y0, y1, z: Float32Array, ok: Uint8Array }
  let _shieldUprightInfo = null;
  const _suA = new THREE.Vector3(), _suB = new THREE.Vector3(), _suF = new THREE.Vector3(), _suE = new THREE.Vector3();
  const _suUp = new THREE.Vector3(0, 1, 0), _suBack = new THREE.Vector3(), _suFront = new THREE.Vector3();
  const _suM = new THREE.Matrix4(), _suQ = new THREE.Quaternion(), _suBasis = new THREE.Matrix4(), _suTmp = new THREE.Matrix4();
  const _suXw = new THREE.Vector3(), _suYw = new THREE.Vector3(0, 1, 0), _suZw = new THREE.Vector3(), _suAnchor = new THREE.Vector3();

  function buildShieldArmSamples() {
    const bp = _bodyParts || analyzeBodyForArmor();
    const list = [];
    let cnt = 0;
    for (let i = 0; i < bp.pool.length; i++) {
      const e = bp.pool[i];
      if (e.s !== 'L' || !(e.g === 'forearm' || e.g === 'hand')) continue;
      cnt++;
      if ((cnt & 1) === 0) list.push(e);
    }
    _shieldArmPts = list;
  }
  function buildShieldBackGrid() {
    _shieldBackGrid = null;
    const root = gearRoot.shield;
    if (!root) return;
    root.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const x0 = -0.27, x1 = 0.27, y0 = -0.52, y1 = 0.52, nx = 27, ny = 52;
    const z = new Float32Array(nx * ny).fill(-9);
    const ok = new Uint8Array(nx * ny);
    const v = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      o.updateWorldMatrix(true, false);
      const pa = o.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        v.set(pa.getX(i), pa.getY(i), pa.getZ(i)).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
        const ix = Math.floor((v.x - x0) / (x1 - x0) * nx), iy = Math.floor((v.y - y0) / (y1 - y0) * ny);
        if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) continue;
        const k = iy * nx + ix;
        ok[k] = 1;
        if (v.z > z[k]) z[k] = v.z;
      }
    });
    _shieldBackGrid = { x0: x0, x1: x1, y0: y0, y1: y1, nx: nx, ny: ny, z: z, ok: ok };
  }
  function shieldBackZ(lx, ly) {
    const g = _shieldBackGrid;
    if (!g) return null;
    const ix = Math.floor((lx - g.x0) / (g.x1 - g.x0) * g.nx), iy = Math.floor((ly - g.y0) / (g.y1 - g.y0) * g.ny);
    if (ix < 0 || ix >= g.nx || iy < 0 || iy >= g.ny) return null;
    let best = -9, found = false;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const jx = ix + dx, jy = iy + dy;
      if (jx < 0 || jx >= g.nx || jy < 0 || jy >= g.ny) continue;
      const k = jy * g.nx + jx;
      if (!g.ok[k]) continue;
      found = true; if (g.z[k] > best) best = g.z[k];
    }
    return found ? best : null;
  }

  function shieldSheathOnNow() {
    for (let i = 0; i < SHEATH.entries.length; i++) { const e = SHEATH.entries[i]; if (e.key === 'shield' && e.on) return true; }
    return false;
  }
  // 방패를 항상 수직(끝이 아래)으로 세우고, 전완·손의 가장 앞쪽 표면에 2~10mm로 밀착시킨다.
  //  (#88⑦ 안전 구역 등 수납 중에는 updateSheath 가 DEF-spine.003 등 사선 자리를 담당 → 이 함수는 건너뛴다)
  function updateShieldUpright() {
    const root = gearRoot.shield;
    if (!root || !root.parent) return;
    if (shieldSheathOnNow()) return;
    const body = bodySkinned;
    if (!body || !body.skeleton || !_restBoneAll) return;
    if (!_shieldArmPts) buildShieldArmSamples();
    if (!_shieldBackGrid) buildShieldBackGrid();
    const skel = body.skeleton;
    skel.update();
    const bm = skel.boneMatrices;
    // 몸통 프레임: 좌우(어깨) e, 수평 뒤 back = up × e, 정면 front = -back
    const shL = findHeroBone('DEF-shoulder.L'), shR = findHeroBone('DEF-shoulder.R');
    if (shL && shR) { shL.getWorldPosition(_suA); shR.getWorldPosition(_suB); _suE.subVectors(_suA, _suB); } else _suE.set(1, 0, 0);
    _suE.y = 0; if (_suE.lengthSq() < 1e-6) _suE.set(1, 0, 0); _suE.normalize();
    _suBack.crossVectors(_suUp, _suE).normalize();
    _suFront.copy(_suBack).negate();
    const F = _suF.copy(_suFront).multiplyScalar(Math.cos(SHIELD_UPRIGHT.yawLeft)).addScaledVector(_suE, Math.sin(SHIELD_UPRIGHT.yawLeft));
    F.y = 0; F.normalize();
    _suXw.crossVectors(_suYw, F.clone().negate()).normalize();
    // 전완·손 스키닝 정점(월드) → 전완 중심 C0, 그리고 방패 뒷면 굴곡을 감안한 최소 평면 오프셋
    const pts = _shieldArmPts;
    let fcx = 0, fcy = 0, fcz = 0, fn = 0, cF = -1e9;
    const C0 = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      const pr = pts[i];
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < 4; k++) {
        const w = pr.w[k]; if (w <= 0) continue;
        const o = pr.j[k] * 16;
        sx += w * (bm[o] * pr.p.x + bm[o + 4] * pr.p.y + bm[o + 8] * pr.p.z + bm[o + 12]);
        sy += w * (bm[o + 1] * pr.p.x + bm[o + 5] * pr.p.y + bm[o + 9] * pr.p.z + bm[o + 13]);
        sz += w * (bm[o + 2] * pr.p.x + bm[o + 6] * pr.p.y + bm[o + 10] * pr.p.z + bm[o + 14]);
      }
      if (pr.g === 'forearm') { fcx += sx; fcy += sy; fcz += sz; fn++; }
    }
    if (!fn) return;
    C0.set(fcx / fn, fcy / fn, fcz / fn);   // 전완 중심
    // 방패 로컬 좌표의 수평 성분(로컬 x → Xw, 로컬 y → world up) — C0 기준
    let needC = -1e9;   // anchor·F = max over arm verts of (p·F + zBack(lx,ly))
    for (let i = 0; i < pts.length; i++) {
      const pr = pts[i];
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < 4; k++) {
        const w = pr.w[k]; if (w <= 0) continue;
        const o = pr.j[k] * 16;
        sx += w * (bm[o] * pr.p.x + bm[o + 4] * pr.p.y + bm[o + 8] * pr.p.z + bm[o + 12]);
        sy += w * (bm[o + 1] * pr.p.x + bm[o + 5] * pr.p.y + bm[o + 9] * pr.p.z + bm[o + 13]);
        sz += w * (bm[o + 2] * pr.p.x + bm[o + 6] * pr.p.y + bm[o + 10] * pr.p.z + bm[o + 14]);
      }
      const dx = sx - C0.x, dy = sy - C0.y, dz = sz - C0.z;
      const lx = dx * _suXw.x + dy * _suXw.y + dz * _suXw.z;
      const ly = dy - SHIELD_UPRIGHT.lift;   // 방패 중심은 전완 중심보다 살짝 위
      const zb = shieldBackZ(lx, ly);
      const pf = sx * F.x + sy * F.y + sz * F.z;
      if (pf > cF) cF = pf;
      if (zb !== null) { const nv = pf + zb; if (nv > needC) needC = nv; }
    }
    const c0 = C0.x * F.x + C0.y * F.y + C0.z * F.z;
    const cTarget = (needC > -1e8 ? needC : cF) + SHIELD_UPRIGHT.gap;
    _suAnchor.copy(C0).addScaledVector(F, cTarget - c0);
    _suAnchor.y += SHIELD_UPRIGHT.lift;
    // 수직 기저: Y=world up, Z=-F(뒷면이 팔 쪽), X=Y×Z
    _suZw.copy(F).negate();
    _suXw.crossVectors(_suYw, _suZw).normalize();
    _suBasis.makeBasis(_suXw, _suYw, _suZw);
    _suQ.setFromRotationMatrix(_suBasis);
    const S = SHIELD_MOUNT.scale;
    _suM.compose(_suAnchor, _suQ, _suA.set(S, S, S));
    const fore = root.parent;
    fore.updateWorldMatrix(true, false);
    _suTmp.copy(fore.matrixWorld).invert();
    root.matrix.multiplyMatrices(_suTmp, _suM);
    root.matrixWorldNeedsUpdate = true;
    _shieldUprightInfo = { anchor: _suAnchor.toArray(), F: [F.x, F.y, F.z], gap: SHIELD_UPRIGHT.gap, needC: needC, cF: cF, armMinBackGap: cTarget - cF };
  }
  // v12: 베기 중 왼팔(방패팔) 가드 리프트 — 어깨·팔꿈치를 앞위로 블렌드
  const SHIELD_GUARD = { clips: ['Mx_Slash_Down', 'Mx_Slash_Cross', 'Mx_Slash_Power'], up: 40, fore: 30, timeIn: 0.14, timeOut: 0.16 };
  const _sgQ = new THREE.Quaternion(), _sgQp = new THREE.Quaternion(), _sgLd = new THREE.Quaternion(), _sgE = new THREE.Vector3(), _sgL = new THREE.Vector3(), _sgR = new THREE.Vector3();
  function _rotBoneWorld(bone, axisWorld, angle) {
    if (!bone || !bone.parent) return;
    bone.parent.getWorldQuaternion(_sgQp);
    _sgQ.setFromAxisAngle(axisWorld, angle);
    _sgLd.copy(_sgQp).invert().multiply(_sgQ).multiply(_sgQp);
    bone.quaternion.premultiply(_sgLd);
  }
  function applyShieldGuard() {
    if (restMode || !heroRoot || !currentAction) return;
    if (SHIELD_GUARD.clips.indexOf(currentClipName) < 0) return;
    const clip = currentAction.getClip ? currentAction.getClip() : null;
    if (!clip) return;
    const dur = clip.duration, t = currentAction.time;
    const w = _s01(t / SHIELD_GUARD.timeIn) * _s01((dur - t) / SHIELD_GUARD.timeOut);
    if (w <= 0.002) return;
    const shL = findHeroBone('DEF-shoulder.L'), shR = findHeroBone('DEF-shoulder.R');
    if (shL && shR) { shL.getWorldPosition(_sgL); shR.getWorldPosition(_sgR); _sgE.subVectors(_sgL, _sgR); } else _sgE.set(1, 0, 0);
    _sgE.y = 0; if (_sgE.lengthSq() < 1e-6) _sgE.set(1, 0, 0); _sgE.normalize();
    const upA = findHeroBone('DEF-upper_arm.L'), foA = findHeroBone('DEF-forearm.L');
    _rotBoneWorld(foA, _sgE, -SHIELD_GUARD.fore * Math.PI / 180 * w);
    _rotBoneWorld(upA, _sgE, -SHIELD_GUARD.up * Math.PI / 180 * w);
  }

  // ---- 5) 팔 비틀림(트위스트) 클램프 (v5) ----
  // Sword_Attack 에서 DEF-forearm.R 의 로컬 Y(뼈 길이축) 롤이 +167°~+180°까지 꼬여
  // 팔꿈치(전완↔상완 블렌드 밴드)가 사탕포장지처럼 오그라드는 문제를 재생 루프에서 보정한다.
  // 전완의 축방향 롤(rest 대비)을 ±85° 로 제한하고, 남는 롤(Δ)은 손목(DEF-hand)으로 넘겨
  // 손·검의 월드 방향(휘두르는 궤적)은 그대로 유지한다. (전완 뼈 로컬 Y = 뼈 길이축 → 손 위치는 불변)
  const ARM_TWIST_MAX = 85 * Math.PI / 180;
  const armTwist = { R: null, L: null };
  const _twV = new THREE.Vector3(), _twSw = new THREE.Quaternion(), _twTmp = new THREE.Quaternion(), _twYAxis = new THREE.Vector3(0, 1, 0);

  function axialTwistY(q) {
    // q = S' · Tw_Y(τ) : a = q·Y, S' = Y→a 최소회전, Tw = S'⁻¹ q ⇒ τ (−π, π]
    _twV.set(0, 1, 0).applyQuaternion(q);
    const c = Math.max(-1, Math.min(1, _twV.y));
    const s = Math.hypot(_twV.x, _twV.z);
    if (s < 1e-8) {
      _twSw.identity();
    } else {
      const ang = Math.atan2(s, c);
      const h = Math.sin(ang / 2);
      _twSw.set((_twV.z / s) * h, 0, (-_twV.x / s) * h, Math.cos(ang / 2));
    }
    _twTmp.copy(_twSw).invert().multiply(q);
    let y = _twTmp.y, w = _twTmp.w;
    if (w < 0) { y = -y; w = -w; }
    return 2 * Math.atan2(y, w);
  }

  function setupArmTwist() {
    ['R', 'L'].forEach((side) => {
      const fore = findHeroBone('DEF-forearm.' + side) || findHeroBone('DEF-forearm' + side);
      const hand = findHeroBone('DEF-hand.' + side) || findHeroBone('DEF-hand' + side);
      if (!fore || !hand) { armTwist[side] = null; return; }
      armTwist[side] = { fore: fore, hand: hand, restTwist: axialTwistY(fore.quaternion), prevRel: 0, hasPrev: false, lastDelta: 0 };
    });
  }
  function resetArmTwistState() {
    ['R', 'L'].forEach((side) => { if (armTwist[side]) { armTwist[side].hasPrev = false; armTwist[side].prevRel = 0; armTwist[side].lastDelta = 0; } });
  }
  function applyArmTwistClamp() {
    ['R', 'L'].forEach((side) => {
      const st = armTwist[side];
      if (!st) return;
      let tau = axialTwistY(st.fore.quaternion) - st.restTwist;
      tau = Math.atan2(Math.sin(tau), Math.cos(tau));       // (−π, π]
      let rel = tau;
      if (st.hasPrev) {                                      // 시간 연속성(±180° 경계에서 부호가 튀지 않게 언랩)
        while (rel - st.prevRel > Math.PI) rel -= 2 * Math.PI;
        while (rel - st.prevRel < -Math.PI) rel += 2 * Math.PI;
      }
      st.prevRel = rel; st.hasPrev = true;
      st.lastDelta = 0;
      if (Math.abs(rel) > ARM_TWIST_MAX) {
        const tc = Math.sign(rel) * ARM_TWIST_MAX;
        const delta = tc - rel;                            // 전완에서 덜어낼 추가 롤
        _twTmp.setFromAxisAngle(_twYAxis, delta);
        st.fore.quaternion.multiply(_twTmp);               // q_fore' = q_fore · Tw_Y(Δ)
        _twTmp.setFromAxisAngle(_twYAxis, -delta);
        st.hand.quaternion.premultiply(_twTmp);            // q_hand' = Tw_Y(−Δ) · q_hand  (손·검 월드 자세 유지)
        st.lastDelta = delta;
      }
    });
  }

  /* ---- 7) 2026-12-26: 평화 구역 직립 대기(standing idle) ----
   *  Mx_Idle 은 Mixamo 'Sword And Shield Idle' 이라 검을 치켜들고 무릎을 굽힌 전투 웅크림 자세다.
   *  박지훈 님 지적("캐릭터 대기는 그냥 서있게")에 따라 오두막·마을 안전지대에서 멈춰 있으면
   *  rest(직립) 로컬 쿼터니언 + 팔을 몸 옆으로 내린 자세(STAND)로 믹서 포즈를 덮어쓴다.
   *  전투 입력·사냥터 진입 시 STAND.target=0 → 0.15초 안에 원래 전투 태세로 돌아간다. */
  const STAND = { ready: false, bones: [], restQ: new Map(), standQ: new Map(), pairs: [], sp2: null, sp3: null, hips: null, hipsRest: null, time: 0, blend: 0, target: 0 };
  const _stQ = new THREE.Quaternion(), _stX = new THREE.Vector3(1, 0, 0), _stY = new THREE.Vector3(0, 1, 0);
  function captureStandPose() {
    STAND.bones = []; STAND.restQ.clear(); STAND.standQ.clear(); STAND.ready = false;
    if (!heroRoot) return;
    const bones = [];
    heroRoot.traverse((o) => { if (o.isBone) bones.push(o); });
    rig.group.updateMatrixWorld(true);
    heroRoot.updateMatrixWorld(true);
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      STAND.restQ.set(b, b.quaternion.clone());
      STAND.standQ.set(b, b.quaternion.clone());
    }
    const hips = findHeroBone('DEF-hips');
    STAND.hips = hips; STAND.hipsRest = hips ? hips.position.clone() : null;
    /* 위팔을 몸 옆으로 내린다 — 월드 공간에서 목표 방향(아래 + 약간 바깥)까지 반복 보정(4회) */
    const gQ = new THREE.Quaternion(); rig.group.getWorldQuaternion(gQ);
    const gQi = gQ.clone().invert();
    const gP = new THREE.Vector3(); rig.group.getWorldPosition(gP);
    const a = new THREE.Vector3(), b2 = new THREE.Vector3();
    ['L', 'R'].forEach((side) => {
      const up = findHeroBone('DEF-upper_arm.' + side), fo = findHeroBone('DEF-forearm.' + side);
      if (!up || !fo) return;
      const wUp = new THREE.Quaternion(); up.getWorldQuaternion(wUp);
      const wFo = new THREE.Quaternion(); fo.getWorldQuaternion(wFo);
      const par = up.parent;
      const wPar = new THREE.Quaternion(); if (par) par.getWorldQuaternion(wPar);
      up.getWorldPosition(a);
      const heroX = a.clone().sub(gP).applyQuaternion(gQi).x;
      const sideSign = heroX >= 0 ? 1 : -1;
      const targetW = new THREE.Vector3(sideSign * 0.16, -1, 0.03).normalize().applyQuaternion(gQ);
      const D = new THREE.Quaternion();      // 누적 월드 회전
      const wParInv = wPar.clone().invert();
      for (let iter = 0; iter < 4; iter++) {
        up.quaternion.copy(wParInv).multiply(D).multiply(wUp);
        heroRoot.updateMatrixWorld(true);
        up.getWorldPosition(a); fo.getWorldPosition(b2);
        const dir = b2.sub(a);
        if (dir.lengthSq() < 1e-9) break;
        dir.normalize();
        const Dw = new THREE.Quaternion().setFromUnitVectors(dir, targetW);
        D.premultiply(Dw);
      }
      const wUpNew = D.clone().multiply(wUp);
      STAND.standQ.set(up, wParInv.clone().multiply(wUpNew));
      /* 전완은 살짝 앞으로 굽힌다 — 월드 좌우축(그룹 X) 회전 */
      const rightW = new THREE.Vector3(1, 0, 0).applyQuaternion(gQ);
      const bend = new THREE.Quaternion().setFromAxisAngle(rightW, -(side === 'L' ? 0.26 : 0.18));
      const wFoNew = bend.multiply(D.clone().multiply(wFo));
      STAND.standQ.set(fo, wUpNew.clone().invert().multiply(wFoNew));
    });
    /* 임시로 옮긴 뼈를 rest 로 되돌린다 */
    for (let i = 0; i < bones.length; i++) { const b = bones[i]; const rq = STAND.restQ.get(b); if (rq) b.quaternion.copy(rq); }
    heroRoot.updateMatrixWorld(true);
    STAND.bones = bones;
    /* 매 프레임 Map 조회 없이 쓰도록 [뼈, 목표 쿼터니언] 배열로 캐시 (findHeroBone traversal 제거) */
    STAND.pairs = [];
    for (let i = 0; i < bones.length; i++) { const b = bones[i]; const sq = STAND.standQ.get(b); if (sq) STAND.pairs.push({ b: b, q: sq }); }
    STAND.sp2 = findHeroBone('DEF-spine.002'); STAND.sp3 = findHeroBone('DEF-spine.003');
    STAND.ready = true;
  }
  function applyStandPose(blend, time) {
    if (!STAND.ready) return;
    const pairs = STAND.pairs, full = blend >= 0.999;
    for (let i = 0; i < pairs.length; i++) {
      const b = pairs[i].b, sq = pairs[i].q;
      if (full) b.quaternion.copy(sq);
      else b.quaternion.slerp(sq, blend);
    }
    /* 호흡 — 척추 미세한 상하 호흡 + 골반 높이 미세 흔들림 */
    const br = Math.sin(time * 1.6) * 0.014 * blend;
    const sp2 = STAND.sp2, sp3 = STAND.sp3;
    if (sp2) { _stQ.setFromAxisAngle(_stX, br); sp2.quaternion.multiply(_stQ); }
    if (sp3) { _stQ.setFromAxisAngle(_stX, br * 0.7); sp3.quaternion.multiply(_stQ); }
    if (STAND.hips && STAND.hipsRest) {
      STAND.hips.position.lerp(STAND.hipsRest, blend);
      STAND.hips.position.y += Math.sin(time * 1.6) * 0.004 * blend;
    }
  }

  // ---- 6) v11: Mixamo 'Sword And Shield' 모션캡처 리타게팅 클립 (30fps, 17종 풀팩) ----
  // work/mixamo-sword-shield/*.fbx (mixamorig:* 65본) → retarget.py (월드-델타 + 해부학적 휴지 프레임 정렬: A포즈↔T포즈 보정,
  //   Hips 이동은 다리 길이 비율로 스케일 · 지면 접지 보정 · 공격/방어 전환/사망은 수평 이동 잠금 In Place)
  //   → knight-mixamo-retarget.json (DEF-* 52본 로컬 쿼터니언 + DEF-hips 위치, 30fps · int16 base64 양자화). 생성 스크립트: assets/anim/mixamo/retarget.py · 원본 FBX: work/mixamo-sword-shield/.
  const MIXAMO_URL = './assets/anim/mixamo/knight-mixamo-retarget.json?v=11';
  let mixamoData = null;
  let mixamoClips = [];
  let lastAnimsCount = 46;
  // v11: JSON 양자화 — int16 리틀엔디언 → base64 (쿼터니언 ×qScale, hips 위치 ×posScale). v10 이전 배열 형식도 그대로 읽는다.
  function _decI16(b64, scale) {
    const bin = atob(b64); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const i16 = new Int16Array(u8.buffer); const out = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) out[i] = i16[i] / scale;
    return out;
  }
  function buildMixamoClips() {
    if (mixamoClips.length || !mixamoData || !heroRoot) return false;
    const out = [];
    const qScale = mixamoData.qScale || 32767, posScale = mixamoData.posScale || 20000;
    Object.keys(mixamoData.clips).forEach((key) => {
      const c = mixamoData.clips[key];
      const n = c.frames;
      const times = new Float32Array(n);
      for (let i = 0; i < n; i++) times[i] = c.duration * i / (n - 1);
      const tracks = [];
      c.bones.forEach((t) => {
        const bone = findHeroBone(t.bone);
        if (!bone) { diag('Mixamo 본 매핑 없음: ' + t.bone, true); return; }
        const qarr = (typeof t.q === 'string') ? _decI16(t.q, qScale) : new Float32Array(t.q);
        tracks.push(new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion', times, qarr));
      });
      const hips = findHeroBone('DEF-hips');
      if (hips && c.hips && c.hips.length) {
        const pv = (typeof c.hips === 'string') ? _decI16(c.hips, posScale) : (() => {
          const v = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) { v[i * 3] = c.hips[i][0]; v[i * 3 + 1] = c.hips[i][1]; v[i * 3 + 2] = c.hips[i][2]; }
          return v;
        })();
        tracks.push(new THREE.VectorKeyframeTrack(hips.name + '.position', times, pv));
      }
      const clip = new THREE.AnimationClip(c.name, c.duration, tracks);
      clip.userData = { mixamo: true, loop: !!c.loop, source: c.source };
      out.push(clip);
    });
    mixamoClips = out;
    return true;
  }

    /* ══════════════════════════════════════════════════════════════════════
     * 리그 구동 — 클립 전환 · 업데이트 · 마운트 (viewer-apose 재생 루프 이식)
     * ══════════════════════════════════════════════════════════════════════ */
    /* 타 직업 Mixamo 팩 사망 클립도 마지막 프레임 유지(2026-12-28 · act1_class_motion.js) */
    const HOLD_CLIPS = { 'Mx_Death_Back': 1, 'Death01': 1, 'Ax_Death_Back': 1, 'Mg_Death': 1, 'Gs_Death': 1 };
    function playClipBase(name, o) {
      o = o || {};
      if (!mixer || !clips.has(name)) return false;
      var once = !!o.once;
      var next = mixer.clipAction(clips.get(name));
      if (next === currentAction && !once && !o.restart) {
        next.timeScale = o.timeScale || 1;
        return true;
      }
      next.reset();
      next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      next.clampWhenFinished = once && !!o.clamp;
      var clip = clips.get(name);
      var ts = o.timeScale;
      if (o.seconds && clip && clip.duration > 0) ts = clip.duration / Math.max(0.08, o.seconds);
      next.timeScale = ts || 1;
      next.enabled = true;
      next.setEffectiveWeight(1);
      if (currentAction && currentAction !== next) {
        try { next.crossFadeFrom(currentAction, o.fade != null ? o.fade : (once ? 0.08 : 0.2), false); } catch (e) {}
      }
      resetArmTwistState();
      next.play();
      currentAction = next;
      currentClipName = name;
      currentClipOnce = once;
      return true;
    }
    function onActionFinished(ev) {
      var nm = ev && ev.action && ev.action.getClip ? ev.action.getClip().name : '';
      if (!nm || nm === 'Roll_RM') return;
      if (HOLD_CLIPS[nm]) { oneShotName = null; return; }
      if (ev.action !== currentAction) return;
      oneShotName = null;
      if (rig.onFinished) { try { rig.onFinished(nm); } catch (e) {} }
      playClipBase(baseWanted || 'Mx_Idle', { once: false, timeScale: baseScale, fade: 0.16 });
    }
    rig.playOnce = function (name, seconds, o) {
      o = o || {};
      var clipName = name;
      if (!clips.has(clipName)) {
        if (clipName === 'Roll') clipName = 'Mx_Run';
        else if (clipName === 'Mx_Cast_Spell') clipName = 'Mx_Slash_Down';
      }
      if (!clips.has(clipName)) return false;
      var ok = playClipBase(clipName, { once: !o.loop, seconds: seconds, clamp: !!o.clamp, fade: 0.08, timeScale: o.timeScale });
      if (ok && !o.loop) oneShotName = clipName;
      return ok;
    };
    rig.setBase = function (name, timeScale) {
      baseWanted = name;
      baseScale = timeScale || 1;
      if (oneShotName) return;
      if (currentClipName !== name || !currentAction) playClipBase(name, { once: false, timeScale: baseScale, fade: 0.18 });
      else if (currentAction && Math.abs(currentAction.timeScale - baseScale) > 0.01) currentAction.timeScale = baseScale;
    };
    /* 속도(m/s) → 걷기/달리기 클립 + timeScale 동기화. 반환값은 검증용 스냅샷(비율 = speed ÷ (natSpeed × timeScale)). */
    function gaitSnap(o) {
      const r3 = (v) => Math.round(v * 1000) / 1000;
      if (o.idle) return { clip: GAIT.idleClip || 'Mx_Idle', speed: r3(o.speed), natSpeed: 0, timeScale: 1, rawScale: 0, ratio: 1, run: false, clamped: false, mounted: !!o.mounted };
      const spec = o.spec;
      return {
        clip: spec.clip, speed: r3(o.speed), natSpeed: spec.natSpeed, timeScale: r3(o.ts), rawScale: r3(o.raw),
        ratio: r3(o.speed / (spec.natSpeed * o.ts)), run: !!o.run, clamped: Math.abs(o.ts - o.raw) > 1e-9, mounted: !!o.mounted
      };
    }
    rig.GAIT = GAIT;
    rig.setGait = function (speed, o) {
      o = o || {};
      const sp = Number.isFinite(speed) ? Math.max(0, speed) : 0;
      if (sp < GAIT.idleSpeed) {
        gaitState = gaitSnap({ idle: true, speed: sp, mounted: o.mounted });
        rig.setBase(GAIT.idleClip || 'Mx_Idle', 1);
        return gaitState;
      }
      const run = (o.run != null) ? !!o.run : (gaitState.run ? sp >= GAIT.runExitSpeed : sp >= GAIT.runEnterSpeed);
      const spec = run ? GAIT.run : GAIT.walk;
      const raw = sp / spec.natSpeed;
      const ts = Math.min(spec.maxScale, Math.max(spec.minScale, raw));
      gaitState = gaitSnap({ speed: sp, spec: spec, ts: ts, raw: raw, run: run, mounted: o.mounted });
      rig.setBase(spec.clip, ts);
      return gaitState;
    };
    /* 2026-12-28 — 직업별 걷기·달리기 클립/자연 속도 교체(act1_class_motion.js 전용). 인자 없이 부르면 전사 기본값 복원. */
    const GAIT_DEFAULT = { idleClip: 'Mx_Idle', walk: { clip: 'Mx_Walk', natSpeed: 1.40, minScale: 0.25, maxScale: 1.90 }, run: { clip: 'Mx_Run', natSpeed: 3.75, minScale: 0.60, maxScale: 1.90 }, runEnterSpeed: 2.6, runExitSpeed: 2.3, idleSpeed: 0.15 };
    rig.setGaitPack = function (g) {
      g = g || GAIT_DEFAULT;
      GAIT.idleClip = g.idleClip || 'Mx_Idle';
      ['walk', 'run'].forEach(function (k) {
        var s = g[k]; if (!s) return;
        if (s.clip) GAIT[k].clip = s.clip;
        if (Number.isFinite(s.natSpeed)) GAIT[k].natSpeed = s.natSpeed;
        if (Number.isFinite(s.minScale)) GAIT[k].minScale = s.minScale;
        if (Number.isFinite(s.maxScale)) GAIT[k].maxScale = s.maxScale;
      });
      if (Number.isFinite(g.runEnterSpeed)) GAIT.runEnterSpeed = g.runEnterSpeed;
      if (Number.isFinite(g.runExitSpeed)) GAIT.runExitSpeed = g.runExitSpeed;
      if (Number.isFinite(g.idleSpeed)) GAIT.idleSpeed = g.idleSpeed;
      return { idleClip: GAIT.idleClip, walk: { clip: GAIT.walk.clip, natSpeed: GAIT.walk.natSpeed, maxScale: GAIT.walk.maxScale }, run: { clip: GAIT.run.clip, natSpeed: GAIT.run.natSpeed, maxScale: GAIT.run.maxScale } };
    };
    rig.gaitInfo = function () { return gaitState; };
    rig.actionTimeScale = function () { return currentAction ? Math.round(currentAction.timeScale * 1000) / 1000 : null; };
    rig.releaseOneShot = function () {
      if (!oneShotName) return;
      oneShotName = null;
      playClipBase(baseWanted || 'Mx_Idle', { once: false, timeScale: baseScale, fade: 0.16 });
    };
    rig.isOneShot = function () { return !!oneShotName; };
    rig.clip = function () { return currentClipName; };
    /* 2026-12-28 — 타 직업 Mixamo 팩(궁수·마법사·도적·양손 대검 · act1_class_motion.js) 클립 주입 API.
     *  클립은 팩 고유 이름(Ax_/Mg_/Rg_/Gs_ · 구간 트림본은 '클립@t00-000')으로 같은 clips 맵에 등록한다.
     *  의미 이름(Mx_*) → 실제 클립 이름 번역·보행 동기화·팩 전환은 act1_class_motion.js 가 맡는다. */
    rig.injectClips = function (list) {
      if (!list || !list.length) return 0;
      var added = 0;
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c && c.name && !clips.has(c.name)) { clips.set(c.name, c); added++; }
      }
      rig.clipNames = Array.from(clips.keys());
      diag('clip-inject: +' + added + ' / ' + clips.size);
      return added;
    };

    /* ---- 8) 2026-12-27: 오두막 침대 기상 — 관절별 절차 포즈 오버레이 ----------------------------------
     *  박지훈 님 "침대에서 일어날때 자연스럽게 일어나야지" · "나무작대기처럼 일어나네"
     *  · root(강체) 회전으로 몸을 통째로 세우지 않는다. 골반(DEF-hips) 위치 + 관절별 회전 델타를
     *    캐릭터 공간(rig.group 로컬: +X=왼쪽, +Y=위, +Z=정면) 축으로 시간차를 두고 구동한다.
     *  · 기준 자세 = STAND(직립 대기) 로컬 쿼터니언. 델타 0 = 직립 대기와 완전히 같은 자세라
     *    종료 순간 Idle(직립 대기)로 이음새 없이 넘어간다.
     *  · pose = { hips:[x,y,z] (rig.group 원점 기준 캐릭터 공간 골반 위치 m), rot:{ 'DEF-spine.003':[rx,ry,rz], ... } } | null
     *    rot 은 부모 자세를 이어받은 뼈에 캐릭터 공간 축 회전(Rx: + = 정면으로 굽힘, Ry: + = 왼쪽으로 틀기, Rz: + = 오른쪽으로 기울기)을
     *    겹쳐 적용한다: q_local = Qp⁻¹ · R · Qp · q_base  (계층 순서대로 누적). */
    const WAKE = {
      on: false, ready: false, order: [], base: new Map(), parent: new Map(), charQ: new Map(),
      rootBone: null, hips: null, rootCharQ: new THREE.Quaternion(), rootCharP: new THREE.Vector3(),
      rootQ0: new THREE.Quaternion(), pose: null,
      _r: new THREE.Quaternion(), _qa: new THREE.Quaternion(), _qb: new THREE.Quaternion(), _qc: new THREE.Quaternion(),
      _e: new THREE.Euler(0, 0, 0, 'XYZ'), _v: new THREE.Vector3(), _qi: new THREE.Quaternion()
    };
    const _plain = (n) => String(n || '').replace(/\./g, '');
    function initWakePose() {
      WAKE.order.length = 0; WAKE.base.clear(); WAKE.parent.clear(); WAKE.charQ.clear(); WAKE.ready = false;
      if (!heroRoot) return;
      const bones = [];
      heroRoot.traverse((o) => { if (o.isBone) bones.push(o); });
      WAKE.order = bones;
      for (let i = 0; i < bones.length; i++) {
        const b = bones[i];
        const sq = STAND.standQ.get(b) || b.quaternion;
        WAKE.base.set(b, sq.clone());
        WAKE.parent.set(b, (b.parent && b.parent.isBone) ? b.parent : null);
      }
      WAKE.hips = findHeroBone('DEF-hips');
      WAKE.rootBone = (WAKE.hips && WAKE.hips.parent && WAKE.hips.parent.isBone) ? WAKE.hips.parent : null;   // 'root'
      if (WAKE.rootBone) {
        rig.group.updateMatrixWorld(true);
        WAKE.rootQ0.copy(WAKE.rootBone.quaternion);
        const gq = new THREE.Quaternion(); rig.group.getWorldQuaternion(gq);
        const rq = new THREE.Quaternion(); WAKE.rootBone.getWorldQuaternion(rq);
        WAKE.rootCharQ.copy(gq).invert().multiply(rq);        // 캐릭터 공간 기준 root 뼈 회전
        const gp = new THREE.Vector3(); rig.group.getWorldPosition(gp);
        const rp = new THREE.Vector3(); WAKE.rootBone.getWorldPosition(rp);
        WAKE.rootCharP.copy(rp).sub(gp).applyQuaternion(gq.clone().invert());
      }
      WAKE.ready = true;
    }
    function applyWakePose() {
      if (!WAKE.ready || !WAKE.pose) return;
      const rot = WAKE.pose.rot || {};
      const bones = WAKE.order, base = WAKE.base, par = WAKE.parent, cq = WAKE.charQ, rq = WAKE.rootCharQ;
      for (let i = 0; i < bones.length; i++) {
        const b = bones[i];
        if (b === WAKE.rootBone) { cq.set(b, rq.clone()); continue; }
        const pb = par.get(b);
        const qp = pb && cq.has(pb) ? cq.get(pb) : rq;
        const qb = base.get(b);
        const d = rot[b.name] || rot[_plain(b.name)];
        if (d && (d[0] || d[1] || d[2])) {
          WAKE._e.set(d[0], d[1], d[2], 'XYZ');
          WAKE._r.setFromEuler(WAKE._e);
          WAKE._qa.copy(qp).invert().multiply(WAKE._r).multiply(qp);
          WAKE._qb.copy(WAKE._qa).multiply(qb);
          b.quaternion.copy(WAKE._qb);
          WAKE._qc.copy(WAKE._r).multiply(qp).multiply(qb);
          cq.set(b, WAKE._qc.clone());
        } else {
          b.quaternion.copy(qb);
          WAKE._qc.copy(qp).multiply(qb);
          cq.set(b, WAKE._qc.clone());
        }
      }
      if (WAKE.hips && WAKE.pose.hips) {
        WAKE._v.set(WAKE.pose.hips[0], WAKE.pose.hips[1], WAKE.pose.hips[2]).sub(WAKE.rootCharP).applyQuaternion(WAKE._qi.copy(rq).invert());
        WAKE.hips.position.copy(WAKE._v);
      }
      /* 팔 IK(선택) — 손목(DEF-hand)을 월드 목표(매트리스 짚기·앉아 손 얹기)에 붙박는다. w 로 FK↔IK 블렌드 */
      if (WAKE.pose.armIK) {
        rig.group.updateWorldMatrix(true, false);
        heroRoot.updateMatrixWorld(true);
        ['L', 'R'].forEach((side) => {
          const k = WAKE.pose.armIK[side];
          if (!k || !k.t) return;
          const w = k.w == null ? 1 : Math.max(0, Math.min(1, k.w));
          if (w <= 0.001) return;
          const up = findHeroBone('DEF-upper_arm.' + side), fo = findHeroBone('DEF-forearm.' + side), hd = findHeroBone('DEF-hand.' + side);
          if (!up || !fo || !hd) return;
          const qUp0 = up.quaternion.clone(), qFo0 = fo.quaternion.clone();
          const S = new THREE.Vector3(); up.getWorldPosition(S);
          const E0 = new THREE.Vector3(); fo.getWorldPosition(E0);
          const H0 = new THREE.Vector3(); hd.getWorldPosition(H0);
          const L1 = S.distanceTo(E0), L2 = E0.distanceTo(H0);
          const T = new THREE.Vector3(k.t[0], k.t[1], k.t[2]);
          const dir = T.clone().sub(S); let D = dir.length();
          const Dm = Math.min(Math.max(D, 0.05), (L1 + L2) * 0.995); dir.normalize();
          const P = new THREE.Vector3(k.pole[0], k.pole[1], k.pole[2]).sub(S);
          const perp = P.clone().sub(dir.clone().multiplyScalar(P.dot(dir)));
          if (perp.lengthSq() < 1e-6) perp.set(0, 1, 0); perp.normalize();
          const a = (L1 * L1 - L2 * L2 + Dm * Dm) / (2 * Dm), h2 = Math.sqrt(Math.max(0, L1 * L1 - a * a));
          const E = S.clone().add(dir.clone().multiplyScalar(a)).add(perp.clone().multiplyScalar(h2));
          /* 상완 */
          const qp1 = new THREE.Quaternion(); if (up.parent) up.parent.getWorldQuaternion(qp1);
          const qw1 = new THREE.Quaternion(); up.getWorldQuaternion(qw1);
          const v1 = E0.clone().sub(S).normalize(), d1 = E.clone().sub(S).normalize();
          const qd1 = new THREE.Quaternion().setFromUnitVectors(v1, d1);
          const qUpIK = qp1.clone().invert().multiply(qd1.clone().multiply(qw1));
          up.quaternion.copy(qUpIK);
          up.updateMatrixWorld(true);
          /* 전완 */
          const E1 = new THREE.Vector3(); fo.getWorldPosition(E1);
          const H1 = new THREE.Vector3(); hd.getWorldPosition(H1);
          const qp2 = new THREE.Quaternion(); if (fo.parent) fo.parent.getWorldQuaternion(qp2);
          const qw2 = new THREE.Quaternion(); fo.getWorldQuaternion(qw2);
          const v2 = H1.clone().sub(E1).normalize(), d2 = T.clone().sub(E1).normalize();
          const qd2 = new THREE.Quaternion().setFromUnitVectors(v2, d2);
          const qFoIK = qp2.clone().invert().multiply(qd2.clone().multiply(qw2));
          if (w >= 0.999) { fo.quaternion.copy(qFoIK); }
          else {
            up.quaternion.copy(qUp0).slerp(qUpIK, w);
            fo.quaternion.copy(qFo0).slerp(qFoIK, w);
          }
          up.updateMatrixWorld(true);
        });
      }
    }
    /* 기상 절차 포즈 설정/해제 — act1_combat 의 기상 컷신이 매 프레임 호출 */
    rig.setWakePose = function (pose) {
      if (!pose) { WAKE.on = false; WAKE.pose = null; return true; }
      if (!WAKE.ready) initWakePose();
      if (!WAKE.ready) return false;
      const r = {}, src = pose.rot || {};
      for (const k in src) { if (src[k]) r[_plain(k)] = src[k]; }
      WAKE.pose = { hips: pose.hips || null, rot: r, armIK: pose.armIK || null };
      WAKE.on = true;
      return true;
    };
    rig.wakeInfo = function () { return { on: WAKE.on, ready: WAKE.ready, bones: WAKE.order.length, root: WAKE.rootBone ? WAKE.rootBone.name : null }; };

    rig.update = function (dt) {
      if (!rig.ready || !heroRoot || !mixer) return;
      dt = Math.min(0.05, Math.max(0.0001, dt || 0.016));
      STAND.time += dt;
      const sk = Math.min(1, dt * 7);
      STAND.blend += (STAND.target - STAND.blend) * sk;
      if (Math.abs(STAND.blend - STAND.target) < 0.002) STAND.blend = STAND.target;
      mixer.update(dt);
      if (WAKE.on && WAKE.pose) applyWakePose();
      else if (STAND.blend > 0.002 && !oneShotName && STAND.ready) applyStandPose(STAND.blend, STAND.time);
      applyArmTwistClamp();
      applyShieldGuard();
      heroRoot.updateMatrixWorld(true);
      updateSheath(dt);   /* 2026-12-28 — 안전 구역 수납 / 전투 구역 발도 (손 그립 행렬은 그대로 복원) · #88⑦ 방패 등 수납 포함 */
      updateShieldUpright();   /* #88⑦ 수납 중에는 내부에서 건너뜀 — 발도 복원 직후 같은 프레임에 왼팔 밀착 재계산 */
      if (gearOn.master && equipOn.cape && gearOn.cape) updateCape(dt);
    };
    rig.setOutfit = function (mode) { setOutfit(mode); };
    /* ── 2026-12-26: 장비 슬롯 반영 — act1_combat 의 S.equipped 하나만 보고 외형을 갱신한다.
     *    eq = { weapon, offhand, cape, helm, pants, boots: boolean, armor: 'cloth' | 'armor' | null } ── */
    /* ── 2026-12-28 타 직업 전용 외형 — 직업 색 팔레트(천 상의·숄·울 바지·망토) ──
     *  style = null/'warrior' → 기본값 복원 · style.linen/shawl/wool/boots/lace = 색 문자열 · capeOut/capeIn=[base,dark,light,alpha] 직물 텍스처.
     *  리그 인스턴스마다 재료가 따로 있어(클로저) 가방·캐릭터 창·본편이 서로 섞이지 않는다. */
    rig.setClassStyle = function (style) {
      const id = (style && style.id) || 'warrior';
      if (CLASS_STYLE.id === id) return id;
      CLASS_STYLE.id = id;
      ensureGearMaterials(); ensureClothMaterials();
      if (!STYLE_BASE.ready) {
        STYLE_BASE.ready = true;
        STYLE_BASE.capeOutMap = MAT.capeOut.map; STYLE_BASE.capeInMap = MAT.capeIn.map;
        STYLE_BASE.capeRim = MAT.capeRim.color.getHex();
        STYLE_BASE.linen = AM.linen.color.getHex(); STYLE_BASE.shawl = AM.linenShawl.color.getHex();
        STYLE_BASE.wool = AM.wool.color.getHex(); STYLE_BASE.boots = AM.bootLeather.color.getHex(); STYLE_BASE.lace = AM.laceCord.color.getHex();
      }
      if (!style || id === 'warrior') {
        MAT.capeOut.map = STYLE_BASE.capeOutMap; MAT.capeOut.color.set(0xffffff); MAT.capeOut.needsUpdate = true;
        MAT.capeIn.map = STYLE_BASE.capeInMap; MAT.capeIn.color.set(0xffffff); MAT.capeIn.needsUpdate = true;
        MAT.capeRim.color.setHex(STYLE_BASE.capeRim);
        AM.linen.color.setHex(STYLE_BASE.linen); AM.linenShawl.color.setHex(STYLE_BASE.shawl);
        AM.wool.color.setHex(STYLE_BASE.wool); AM.bootLeather.color.setHex(STYLE_BASE.boots); AM.laceCord.color.setHex(STYLE_BASE.lace);
      } else {
        if (style.capeOut) { MAT.capeOut.map = makeWeaveTex(style.capeOut[0], style.capeOut[1], style.capeOut[2], style.capeOut[3]); MAT.capeOut.map.repeat.set(4, 6); MAT.capeOut.map.needsUpdate = true; MAT.capeOut.color.set(0xffffff); MAT.capeOut.needsUpdate = true; }
        if (style.capeIn) { MAT.capeIn.map = makeWeaveTex(style.capeIn[0], style.capeIn[1], style.capeIn[2], style.capeIn[3]); MAT.capeIn.map.repeat.set(4, 6); MAT.capeIn.map.needsUpdate = true; MAT.capeIn.color.set(0xffffff); MAT.capeIn.needsUpdate = true; }
        if (style.capeRim) MAT.capeRim.color.set(style.capeRim);
        if (style.linen) AM.linen.color.set(style.linen);
        if (style.shawl) AM.linenShawl.color.set(style.shawl);
        if (style.wool) AM.wool.color.set(style.wool);
        if (style.boots) AM.bootLeather.color.set(style.boots);
        if (style.lace) AM.laceCord.color.set(style.lace);
      }
      return id;
    };
    rig.classStyleId = function () { return CLASS_STYLE.id; };
    /* 타 직업 무기 모드 — true 면 전사 기본 장검 숨김 · rig.weaponRoot() 는 null(직업 무기 루트는 모듈이 반환하도록 감쌈) */
    rig.setClassGearMode = function (on) {
      on = !!on;
      if (classGearMode === on) return classGearMode;
      classGearMode = on;
      applyGearVisibility();
      return classGearMode;
    };
    rig.classGearMode = function () { return classGearMode; };
    /* #88⑧ — 방패 숨김 플래그(타 직업 전용) · 전사 대체 무기는 classGearMode 만 켜고 방패는 그대로 보인다 */
    rig.setShieldHidden = function (v) { v = !!v; if (shieldGearHidden === v) return v; shieldGearHidden = v; applyGearVisibility(); return shieldGearHidden; };
    /* 직업 무기 .glb 재질이 쓰는 스튜디오 환경맵(전사 장검 buildWeaponRoot 와 같은 것) */
    rig.weaponEnvMap = function () { if (!envTex) envTex = makeStudioEnv(); return envTex; };
    rig.setEquipment = function (eq) {
      eq = eq || {};
      equipOn.weapon = !!eq.weapon; equipOn.offhand = !!eq.offhand; equipOn.cape = !!eq.cape; equipOn.helm = !!eq.helm;
      equipOn.armor = (eq.armor === 'cloth' || eq.armor === 'armor') ? eq.armor : null;
      equipOn.pants = eq.pants === undefined ? (equipOn.armor === 'cloth') : !!eq.pants;
      equipOn.boots = eq.boots === undefined ? (equipOn.armor === 'cloth') : !!eq.boots;
      armed = equipOn.weapon;
      OUTFIT.mode = equipOn.armor || 'base';
      OUTFIT.helm = equipOn.armor === 'armor' && equipOn.helm;
      applyOutfitVisibility();
      applyGearVisibility();
    };
    rig.equipmentState = function () { return { weapon: equipOn.weapon, offhand: equipOn.offhand, cape: equipOn.cape, helm: equipOn.helm, armor: equipOn.armor, pants: equipOn.pants, boots: equipOn.boots }; };
    /* 레거시 별칭 — 무기 슬롯만 토글 */
    rig.setArmed = function (on) { equipOn.weapon = !!on; armed = equipOn.weapon; applyGearVisibility(); };
    rig.isArmed = function () { return !!equipOn.weapon; };
    /* ── 2026-12-26: 평화 구역(오두막·마을) 직립 대기 — setStandIdle(true) 면 Mx_Idle 위에 직립 자세를 덮어쓴다 ── */
    rig.setStandIdle = function (on) { STAND.target = on ? 1 : 0; };
    rig.standInfo = function () {
      return { enabled: STAND.target >= 0.5, target: STAND.target, blend: Math.round(STAND.blend * 1000) / 1000, active: STAND.blend > 0.5, pose: STAND.blend >= 0.5 ? 'stand' : (STAND.blend <= 0.05 ? 'combat' : 'blend'), bones: STAND.bones.length, ready: STAND.ready };
    };
    rig.outfitState = function () {
      const partVis = (p) => clothMeshes.filter(function (m) { return (m.userData.clothPart || 'top') === p && m.visible; }).length;
      return {
        mode: OUTFIT.mode, helm: OUTFIT.helm,
        armorMeshes: armorMeshes.length, clothMeshes: clothMeshes.length,
        clothVisible: clothMeshes.filter(function (m) { return m.visible; }).length,
        clothPartVisible: { top: partVis('top'), pants: partVis('pants'), boots: partVis('boots') },
        helmMeshes: helmMeshes.length
      };
    };
    rig.shieldInfo = function () {
      var root = gearRoot.shield;
      if (!root) return null;
      root.updateWorldMatrix(true, false);
      var e = root.matrixWorld.elements;
      var yLen = Math.hypot(e[4], e[5], e[6]) || 1;
      var topTilt = Math.acos(Math.max(-1, Math.min(1, e[5] / yLen))) * 180 / Math.PI;
      return { topTiltDeg: Math.round(topTilt * 100) / 100, gap: SHIELD_UPRIGHT.gap };
    };
    rig.gripInfo = function () {
      return {
        sword: !!(gearRoot.sword && gearRoot.sword.parent), shield: !!(gearRoot.shield && gearRoot.shield.parent),
        cape: !!(capeOuterMesh && capeOuterMesh.parent), head: !!headRoot,
        headAttached: !!(headRoot && headRoot.parent), headVisible: !!(headRoot && headRoot.visible),
        swordBone: gearRoot.sword && gearRoot.sword.parent ? gearRoot.sword.parent.name : null,
        shieldBone: gearRoot.shield && gearRoot.shield.parent ? gearRoot.shield.parent.name : null
      };
    };
    /* 2026-12-27 (#24/#28) — 본편 무기 소켓(DEF-hand.R)에 장착된 실제 무기 루트. glb_toolkit v2.4 attachWeaponFX() 부착 대상
     *  수납 중에는 null — 수납된 무기에 발광 FX 가 따라붙지 않고, 발도하면 다시 붙는다. */
    rig.weaponRoot = function () { return (classGearMode || rig.isWeaponSheathed()) ? null : (gearRoot.sword || null); };
    /* 2026-12-28 — 안전 구역 무기 수납 API (act1_class_gear_visual.js 타 직업 무기 등록 · QA 프로브 공용) */
    rig.isWeaponSheathed = function () { for (var si = 0; si < SHEATH.entries.length; si++) if (SHEATH.entries[si].on) return true; return false; };
    rig.registerSheathRoot = registerSheathRoot;
    rig.sheathBasis = sheathBasis;
    rig.sheathBackPoint = sheathBackPoint;
    rig.sheathSpec = sheathSpec;
    rig.qaSheathSpec = function (slot, def) { SWORD_SHEATH_SPECS[slot || 'waistL'] = sheathSpec(def, 1.06); return SWORD_SHEATH_SPECS[slot || 'waistL']; };
    rig.sheathOverride = function (v) { SHEATH.overlay = (v === true || v === false) ? v : null; return SHEATH.overlay; };
    rig.sheathState = function () {
      return {
        on: SHEATH.on, overlay: SHEATH.overlay, switches: SHEATH.switches, attachs: SHEATH.attachs, detaches: SHEATH.detaches,
        frames: SHEATH.frames, errors: SHEATH.errors.slice(-6), dbg: SHEATH.dbg, hist: SHEATH.hist.slice(-8),
        entries: SHEATH.entries.map(function (en) {
          return {
            key: en.key, on: !!en.on, rootVisible: !!(en.root && en.root.visible), hasParent: !!(en.root && en.root.parent),
            parent: en.root && en.root.parent ? en.root.parent.name : null, handBone: en.handBone ? en.handBone.name : null,
            bone: en.spec ? en.spec.bone : null, cape: !!(en.spec && en.spec.cape), attachCount: en.attachCount || 0, detachCount: en.detachCount || 0,
            rootName: en.root ? en.root.name : null
          };
        })
      };
    };
    /** QA — 수납 중인 무기 루트(들)의 월드 바운딩 박스 · 부착 본 · 손 그립 대비 상태 */
    rig.sheathProbe = function () {
      var out = [];
      for (var i = 0; i < SHEATH.entries.length; i++) {
        var en = SHEATH.entries[i]; var r = en.root; if (!r || !r.parent) continue;
        r.updateWorldMatrix(true, true);
        var bb = new THREE.Box3(), v = new THREE.Vector3();
        r.traverse(function (o) { if (!o.isMesh || !o.geometry) return; var pa = o.geometry.attributes.position; for (var k = 0; k < pa.count; k++) { v.fromBufferAttribute(pa, k); o.localToWorld(v); bb.expandByPoint(v); } });
        var piv = new THREE.Vector3(); r.getWorldPosition(piv);
        out.push({ key: en.key, on: !!en.on, parent: r.parent.name, visible: !!r.visible, min: bb.min.toArray().map(function (x) { return Math.round(x * 1000) / 1000; }), max: bb.max.toArray().map(function (x) { return Math.round(x * 1000) / 1000; }), pivotWorld: piv.toArray().map(function (x) { return Math.round(x * 1000) / 1000; }), bone: en.spec ? en.spec.bone : null, cape: !!(en.spec && en.spec.cape) });
      }
      return out;
    };
    rig.weaponRootInfo = function () {
      var r = gearRoot.sword;
      return r ? { name: r.name || null, parent: r.parent ? r.parent.name || null : null, visible: !!r.visible, children: r.children ? r.children.length : 0 } : null;
    };
    rig.capeDebug = function () {
      if (!capeOuterMesh) return null;
      var r3 = function (v) { return Math.round(v * 1000) / 1000; };
      var pa = capeOuterMesh.geometry.attributes.position;
      var bb = new THREE.Box3(); var v = new THREE.Vector3();
      for (var i = 0; i < pa.count; i++) { v.set(pa.getX(i), pa.getY(i), pa.getZ(i)); bb.expandByPoint(v); }
      var hp = new THREE.Vector3(), hb = findHeroBone('DEF-hips'); if (hb) hb.getWorldPosition(hp);
      var sp = new THREE.Vector3(), sb = findHeroBone('DEF-spine.003'); if (sb) sb.getWorldPosition(sp);
      var gp = new THREE.Vector3(); rig.group.getWorldPosition(gp);
      var rows = []; for (var rr = 0; rr < _capeRows.length; rr += 4) rows.push({ r: rr, P: _capeRows[rr].P.toArray().map(r3), B: _capeRows[rr].B.toArray().map(r3), w: r3(_capeRows[rr].halfW) });
      return { min: bb.min.toArray().map(r3), max: bb.max.toArray().map(r3), hips: hp.toArray().map(r3), spine3: sp.toArray().map(r3), group: gp.toArray().map(r3), sim: { thP: r3(capeSim.thP), thS: r3(capeSim.thS), axS: r3(capeSim.axS), azS: r3(capeSim.azS) }, rows: rows, chain0: _ccP[0].toArray().map(r3), parent: capeOuterMesh.parent ? (capeOuterMesh.parent.type + ':' + (capeOuterMesh.parent.name || '')) : null };
    };
    /* 2026-12-28 (#74) — 분리형 머리(GLB 비동기 로드) 부착 상태. 첫 프리뷰 화면에서 머리 없는 순간이 보이지 않도록
     *  호출부(가방·캐릭터 창)가 head.attached·visible 을 확인한 뒤에만 로딩 문구를 걷는다. */
    rig.headInfo = function () {
      var vis = 0;
      for (var hi = 0; hi < headMeshes.length; hi++) if (headMeshes[hi] && headMeshes[hi].visible) vis++;
      return { loaded: !!headGltf, loading: !!headLoading, attached: !!(headRoot && headRoot.parent), visible: !!(headRoot && headRoot.visible), meshes: headMeshes.length, visibleMeshes: vis, diag: rig.diag ? rig.diag.filter(function (l) { return l.indexOf('머리') >= 0; }).slice(-3) : [] };
    };
    rig.state = function () {
      return {
        ready: !!rig.ready, error: rig.error, loading: !!LOAD.loading, loadAttempts: LOAD.attempts,
        clip: currentClipName, oneShot: oneShotName || null,
        clips: clips.size, mixamoClips: mixamoClips.length, cloth: rig.outfitState(),
        cape: !!capeOuterMesh, capeScene: !!(capeOuterMesh && capeOuterMesh.parent), capeVisible: !!(capeOuterMesh && capeOuterMesh.visible),
        grip: rig.gripInfo(), shield: rig.shieldInfo(),
        equipped: rig.equipmentState(),
        armed: !!equipOn.weapon, swordVisible: !!(gearRoot.sword && gearRoot.sword.visible), shieldVisible: !!(gearRoot.shield && gearRoot.shield.visible),
        stand: rig.standInfo(), gait: gaitState,
        sheath: rig.sheathState(),
        clipTimeScale: currentAction ? Math.round(currentAction.timeScale * 1000) / 1000 : null,
        bones: heroRoot ? (function () { var n = 0; heroRoot.traverse(function (o) { if (o.isBone) n++; }); return n; })() : 0
      };
    };

    /* ── 모델 마운트 ── */
    function mountModel(gltf) {
      try {
        if (heroRoot && heroRoot.parent) heroRoot.parent.remove(heroRoot);
        heroRoot = gltf.scene;
        heroMeshes = [];
        mixer = null; clips.clear(); currentAction = null; currentClipName = 'Mx_Idle';
        const anims = gltf.animations || [];
        maxAnisoCache = maxAnisoSet;
        heroRoot.traverse((obj) => {
          if (obj.isMesh) {
            styleHeroMesh(obj, heroMeshes);
            const sm = Array.isArray(obj.material) ? obj.material : [obj.material];
            sm.forEach((m) => { if (!m) return; m.roughness = Math.max(m.roughness === undefined ? 0.5 : m.roughness, 0.92); m.metalness = 0.0; m.envMapIntensity = 0.3; m.needsUpdate = true; });
          }
        });
        rig.group.add(heroRoot);
        /* rest(A포즈) 로 되돌린 뒤 소켓 기준 행렬 저장 — 애니메이션 중에도 머리·망토·천옷 정렬이 rest 기준 */
        heroRoot.traverse((o) => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.pose(); });
        heroRoot.updateMatrixWorld(true);
        restBoneWorld = null;
        restBoneWorlds = {};
        heroRoot.traverse((o) => {
          if (o.isBone) {
            const k = REST_BONE_NAMES.find((n) => n === o.name || n.replace(/\./g, '') === o.name);
            if (k) restBoneWorlds[k] = heroSpaceMatrix(o);
            if (!restBoneWorld && o.isBone && o.name === 'DEF-head') restBoneWorld = heroSpaceMatrix(o);
          }
        });
        captureStandPose();          // 2026-12-26: 평화 구역 직립 대기(standing idle) 기준 포즈 — rest 로컬 쿼터니언 + 팔 내린 자세
        initWakePose();               // 2026-12-27: 침대 기상 절차 포즈 기준(직립 대기 로컬 쿼터니언·뼈 계층·root 캐릭터 공간 행렬)
        taperBodyNeck(heroRoot);      // v8 목-승모근 접합부 슬림
        softenArmNormals(heroRoot);   // v11 상완·어깨 법선 스무딩
        lastAnimsCount = anims.length;
        if (mixamoData) buildMixamoClips();
        attachHead();                 // 머리가 이미 왔으면 즉시 부착
        loadHead();                   // 없으면 로드
        attachGear();                 // 검·방패·망토·천옷(v12 Lv1)·팔 트위스트·방패 세로
        mixer = new THREE.AnimationMixer(heroRoot);
        anims.forEach((c) => { if (!clips.has(c.name)) clips.set(c.name, c); });
        mixamoClips.forEach((c) => { clips.set(c.name, c); });
        mixer.addEventListener('finished', onActionFinished);
        rig.clipNames = Array.from(clips.keys());
        rig.built = true;
        rig.ready = true;
        rig.error = null;
        baseWanted = 'Mx_Idle';
        if (clips.has('Mx_Idle')) playClipBase('Mx_Idle', { once: false, fade: 0 });
        else if (clips.has('Idle_Loop')) playClipBase('Idle_Loop', { once: false, fade: 0 });
        diag('hero-mixamo mounted: clips=' + clips.size + ' mixamo=' + mixamoClips.length + ' cloth=' + clothMeshes.length);
        if (typeof opts.onReady === 'function') { try { opts.onReady(rig); } catch (e) {} }
      } catch (err) {
        rig.error = 'mount: ' + String((err && err.message) || err);
        diag(rig.error, true);
      }
    }
    function addMixamoToClips() {
      let added = 0;
      mixamoClips.forEach((c) => { if (!clips.has(c.name)) { clips.set(c.name, c); added++; } });
      rig.clipNames = Array.from(clips.keys());
      diag('mixamo-registered: ' + added + ' / ' + clips.size);
      if (mixer && !oneShotName && (!currentAction || !clips.has('Mx_Idle') ? false : currentClipName !== baseWanted)) {
        if (baseWanted === 'Mx_Idle' && (currentClipName === 'Idle_Loop' || !currentAction)) playClipBase('Mx_Idle', { once: false, fade: 0.2 });
        else if (baseWanted === 'Mx_Idle' && currentClipName !== 'Mx_Idle') playClipBase('Mx_Idle', { once: false, fade: 0.2 });
      }
    }
    function loadMixamoClips() {
      fetch(MIXAMO_URL).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((dat) => {
        mixamoData = dat;
        if (heroRoot) { buildMixamoClips(); addMixamoToClips(); }
      }).catch((e) => { diag('mixamo-load-failed: ' + (e && e.message ? e.message : e), true); });
    }
    /* 2026-12-26 1탄(박지훈 님 IMG_3625 "오두막에서 더미가 나오네") — 실기기에서 모델 로드가 느리거나 한 번 실패해도
     * 회색 절차 더미를 대신 보여 주지 않는다. 로드 실패 시 캐시 우회 쿼리로 최대 3회까지 다시 시도하고,
     * 성공한 순간에만 onReady 로 실제 Mixamo 주인공을 표시한다. */
    const LOAD = { attempts: 0, maxAttempts: 3, loading: false, startedAt: 0, lastError: null };
    function startLoads() {
      LOAD.attempts += 1; LOAD.loading = true; LOAD.startedAt = Date.now(); rig.error = null;
      const url = LOAD.attempts > 1 ? (MODEL_URL + '&retry=' + LOAD.attempts) : MODEL_URL;
      const loader = new THREE.GLTFLoader();
      loader.load(url, (gltf) => { LOAD.loading = false; mountModel(gltf); }, undefined, (err) => {
        LOAD.loading = false;
        LOAD.lastError = 'model-load-failed: ' + (err && (err.message || err.type) ? (err.message || err.type) : String(err));
        rig.error = LOAD.lastError;
        diag(LOAD.lastError + ' (attempt ' + LOAD.attempts + '/' + LOAD.maxAttempts + ')', true);
        if (LOAD.attempts < LOAD.maxAttempts) setTimeout(startLoads, 800 * LOAD.attempts);
      });
      if (LOAD.attempts === 1) { loadGearAssets(); loadMixamoClips(); }
    }
    rig.retryLoad = function () { if (!rig.ready && !LOAD.loading) startLoads(); return LOAD.attempts; };
    rig.loadInfo = function () { return { loading: !!LOAD.loading, attempts: LOAD.attempts, maxAttempts: LOAD.maxAttempts, lastError: LOAD.lastError }; };
    startLoads();
    return rig;
  }

  window.Act1HeroMixamo = { VERSION: '12.3.0-act1', create: createRig };
})();
