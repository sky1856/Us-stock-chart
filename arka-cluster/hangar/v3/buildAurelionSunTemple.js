/* 《아르카 성단》 격납고 v3 — ① 아우렐리온 〈황금의 그림자〉 · 원형 태양신전 · 광배 링형
 *   정본 시안: arka-cluster/art/hangars/unit-1-hangar-2types.webp RIGHT side (2027-01-02 사용자 선택)
 *
 *   구성
 *    · 원형 아이보리 대리석 열주(16주) · 2단 첨두 아치(아케이드 + 금장 아치볼트 + 상层 갤러리 창 32)
 *    · 돔 내벽 대리석 + 금선 늑골 24 + 천창(R 8, y 62.5) + 천정의 거대 동심 황금 광배 링 5겹(눈금 324) + 기울어진 아르밀러 링 2 + 태양 메달리온
 *    · 진홍 왕실 문장 기치 13면(금 태양 문양 · 금 술 · 직조 CanvasTexture)
 *    · 후면 거대 태양문(Solar Gate: 첨두 아치 + 금 광선 태양 로제트)
 *    · 천창 샴페인 광선(God-rays) 3기 + 바닥 광풀 + 미스트 + 원형 라디얼 먼지 420
 *
 *   예산: 실광원 3(방향광 키 + 앰비언트 + 포인트) · transmission 0 · 외부 텍스처 0 · 정적 지오메트리 인스턴싱
 *   반환: { group, lights[3], update(t,dt), views, env, bg, fog, exposure, ... }
 */
(function () {
  'use strict';
  var A = window.ArkaHangarV3;

  A.buildAurelionSunTemple = function (THREE, opts) {
    opts = opts || {};
    var L = A.lin.bind(null, THREE);
    var DEG = Math.PI / 180;
    var group = new THREE.Group(); group.name = 'aurelion_sun_temple_v3';
    var beamMats = [], mist = [], flameSprites = [], armillary = [], bannerData = [], glowPulse = [];

    /* ── 치수 ─────────────────────────────────────────────────────────────── */
    var FY = -1.05;                    // 바닥면 (대좌 상판 y=0 · 1호기 발 y=0)
    var R_COL = 37.5, N_COL = 16;     // 열주 링
    var R_WALL = 46.5;                 // 외벽 드럼
    var ARCH_SPRING = 24.21;           // 아치 스프링 라인
    var ARCH_APEX = 10.6, ARCH_T = 1.25;
    var ENT_Y0 = 34.8, ENT_Y1 = 37.4;  // 엔타블러처
    var ENT_R = R_COL + 1.15;
    var GAL_Y0 = 37.4, GAL_Y1 = 45.4;  // 상층 갤러리
    var DOME_Y = 46.9, DOME_APEX = 62.5, OCULUS_R = 8.0;
    var DAIS_R = 11.2;

    /* ── 절차 텍스처 · 매트리얼 ────────────────────────────────────────────── */
    var T = {
      marble: A.texMarbleIvory(THREE, 3101),
      gold: A.texBrushedGold(THREE, 7301),
      dome: A.texDomeMarble(THREE, 6105),
      win: A.texWarmWindow(THREE),
      banner: A.texBannerAurelion(THREE),
      wallArcade: A.texTempleWallArcade(THREE, 8241),
      glow: A.glowTexture(THREE),
      dust: A.radialDustTexture(THREE, true),
      mist: A.softMistTexture(THREE)
    };
    T.marbleFloor = A.cloneTex(THREE, T.marble, 5, 5);
    T.marbleCol = A.cloneTex(THREE, T.marble, 2, 4);
    T.wallArcade = A.cloneTex(THREE, T.wallArcade, 8, 1);   /* 8타일 × 4베이 = 32 아케이드 베이(갤러리 필라스터 32와 정렬) */
    T.marbleEnt = A.cloneTex(THREE, T.marble, 14, 1);
    T.goldRing = A.cloneTex(THREE, T.gold, 6, 1);

    var M = {
      floor: new THREE.MeshStandardMaterial({ name: 'temple_floor_marble', map: T.marbleFloor, color: L(0xc0ae8c), roughness: 0.48, metalness: 0.07, envMapIntensity: 0.42 }),
      marble: new THREE.MeshStandardMaterial({ name: 'temple_ivory_marble', map: T.marbleCol, color: L(0xdccdb1), roughness: 0.52, metalness: 0.05, envMapIntensity: 0.40 }),
      marbleFlat: new THREE.MeshStandardMaterial({ name: 'temple_ivory_fluted', map: T.marbleCol, color: L(0xdccdb1), roughness: 0.5, metalness: 0.06, envMapIntensity: 0.42, flatShading: true }),
      trim: new THREE.MeshStandardMaterial({ name: 'temple_carved_trim', map: T.marbleCol, color: L(0xc2ae8c), roughness: 0.6, metalness: 0.06, envMapIntensity: 0.34 }),
      wall: new THREE.MeshStandardMaterial({ name: 'temple_drum_wall_arcade', map: T.wallArcade, color: L(0xd9c8aa), roughness: 0.74, metalness: 0.05, envMapIntensity: 0.16, side: THREE.BackSide }),
      ent: new THREE.MeshStandardMaterial({ name: 'temple_entablature', map: T.marbleEnt, color: L(0xb5a07c), roughness: 0.56, metalness: 0.06, envMapIntensity: 0.34, side: THREE.DoubleSide }),
      gold: new THREE.MeshStandardMaterial({ name: 'temple_brushed_gold', map: T.goldRing, color: L(0xe6bd6c), roughness: 0.24, metalness: 0.97, envMapIntensity: 1.25 }),
      goldBright: new THREE.MeshBasicMaterial({ name: 'temple_gold_tick', color: 0xffc76a, toneMapped: false, fog: false }),
      goldGlow: new THREE.MeshBasicMaterial({ name: 'temple_gold_halo_line', color: 0xffc060, toneMapped: false, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false }),
      amberGlow: new THREE.MeshBasicMaterial({ name: 'temple_amber_inlay', color: 0xffc170, toneMapped: false, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }),
      dome: new THREE.MeshStandardMaterial({ name: 'temple_dome_marble', map: T.dome, color: L(0xffeac2), roughness: 0.58, metalness: 0.10, envMapIntensity: 0.24, side: THREE.BackSide }),
      window: new THREE.MeshBasicMaterial({ name: 'temple_gallery_window', map: T.win, color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }),
      banner: new THREE.MeshStandardMaterial({ name: 'temple_banner_crimson', map: T.banner, color: L(0xffffff), roughness: 0.86, metalness: 0.06, envMapIntensity: 0.34, side: THREE.DoubleSide }),
      skyDisc: (function () {
        var t = A.canvasTex(THREE, 256, 256, function (g) {
          var rg = g.createRadialGradient(128, 128, 4, 128, 128, 128);
          rg.addColorStop(0.0, '#ffffff'); rg.addColorStop(0.30, '#fff8e4'); rg.addColorStop(0.62, '#ffe7b4'); rg.addColorStop(0.90, '#f6c67a'); rg.addColorStop(1.0, '#d79b4e');
          g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
        }, { srgb: true, name: 'sunOculus' });
        return new THREE.MeshBasicMaterial({ name: 'temple_oculus_sky', map: t, toneMapped: false, fog: false, side: THREE.DoubleSide });
      })(),
      gateGlow: (function () {
        var t = A.canvasTex(THREE, 256, 512, function (g) {
          var rg = g.createRadialGradient(128, 380, 10, 128, 330, 300);
          rg.addColorStop(0, '#ffe7b0'); rg.addColorStop(0.28, '#ffc470'); rg.addColorStop(0.62, '#b3702c'); rg.addColorStop(0.88, '#4a2a10'); rg.addColorStop(1, '#1c0e05');
          g.fillStyle = rg; g.fillRect(0, 0, 256, 512);
        }, { srgb: true, name: 'sunGate' });
        return new THREE.MeshBasicMaterial({ name: 'temple_gate_glow', map: t, toneMapped: false, fog: false, side: THREE.DoubleSide });
      })(),
      sunDisc: (function () {
        var t = A.canvasTex(THREE, 128, 128, function (g) {
          var rg = g.createRadialGradient(64, 64, 2, 64, 64, 64);
          rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.4, '#fff0c4'); rg.addColorStop(0.8, '#ffc768'); rg.addColorStop(1, '#e79b3c');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        }, { srgb: true, name: 'sunMedallion' });
        return new THREE.MeshBasicMaterial({ name: 'temple_sun_medallion_disc', map: t, toneMapped: false, fog: false, side: THREE.DoubleSide });
      })(),
      pool: (function () {
        var t = A.canvasTex(THREE, 128, 128, function (g) {
          var rg = g.createRadialGradient(64, 64, 2, 64, 64, 64);
          rg.addColorStop(0, 'rgba(255,240,206,0.95)'); rg.addColorStop(0.42, 'rgba(255,216,152,0.36)'); rg.addColorStop(1, 'rgba(255,200,130,0)');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        }, { name: 'sunPool' });
        return new THREE.MeshBasicMaterial({ name: 'temple_light_pool', map: t, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      })(),
      contact: (function () {
        var t = A.canvasTex(THREE, 128, 128, function (g) {
          var rg = g.createRadialGradient(64, 64, 4, 64, 64, 64);
          rg.addColorStop(0, 'rgba(0,0,0,0.78)'); rg.addColorStop(0.55, 'rgba(0,0,0,0.42)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
        }, { name: 'contactShadow' });
        return new THREE.MeshBasicMaterial({ name: 'temple_contact_shadow', map: t, transparent: true, opacity: 0.55, depthWrite: false, color: 0x000000 });
      })()
    };

    /* ── 유틸 ─────────────────────────────────────────────────────────────── */
    function inst(parent, geo, mat, mats, name) { return A.makeInstanced(THREE, parent, geo, mat, mats, name); }
    function flatQuat() { return new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); }
    var FLAT_Q = flatQuat();
    function matFlat(x, y, z, s, ry) {
      var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, ry || 0, 0));
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s));
    }
    function circlePt(theta, r, y) { return new THREE.Vector3(Math.sin(theta) * r, y, Math.cos(theta) * r); }

    /* ══════════════════════════════════════════════════════════════════════
     * 1. 바닥 — 아이보리 대리석 원반 + 황금 상감(동심 링 4 · 방사 광선 32)
     * ══════════════════════════════════════════════════════════════════════ */
    var floor = new THREE.Mesh(new THREE.CircleGeometry(R_WALL - 0.2, 112), M.floor);
    floor.rotation.x = -Math.PI / 2; floor.position.y = FY; floor.name = 'floor_marble'; group.add(floor);

    (function floorInlay() {
      var ringGeo = new THREE.RingGeometry(0.982, 1.0, 128);
      var rings = [15.6, 21.2, 28.8, 36.4, 44.8].map(function (r) { return matFlat(0, FY + 0.012, 0, r); });
      inst(group, ringGeo, M.gold, rings, 'floor_gold_rings');
      var glowRing = [15.15, 21.7].map(function (r) { return matFlat(0, FY + 0.016, 0, r); });
      inst(group, new THREE.RingGeometry(0.992, 1.0, 128), M.amberGlow, glowRing, 'floor_amber_rings');
      /* 방사 상감 광선 32 (긴 것 16 + 짧은 것 16) — 로컬 X 가 방사 방향 */
      var raysLong = [], raysShort = [];
      for (var i = 0; i < 16; i++) {
        var a1 = i / 16 * Math.PI * 2, a2 = (i + 0.5) / 16 * Math.PI * 2;
        raysLong.push(A.matAt(THREE, Math.sin(a1) * 29.4, FY + 0.014, Math.cos(a1) * 29.4, a1, 1, 1, 1));
        raysShort.push(A.matAt(THREE, Math.sin(a2) * 25.6, FY + 0.014, Math.cos(a2) * 25.6, a2, 1, 1, 1));
      }
      inst(group, new THREE.BoxGeometry(0.16, 0.02, 27.4), M.gold, raysLong, 'floor_rays_long');
      inst(group, new THREE.BoxGeometry(0.13, 0.02, 18.0), M.gold, raysShort, 'floor_rays_short');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 2. 중앙 대좌(3단 원형 계단) + 태양 상감 + 황금 립
     * ══════════════════════════════════════════════════════════════════════ */
    (function dais() {
      var steps = [
        { r: 13.9, top: FY + 0.36, h: 0.40 },
        { r: 12.55, top: FY + 0.70, h: 0.38 },
        { r: DAIS_R, top: 0.0, h: 0.38 }
      ];
      steps.forEach(function (s, i) {
        var cy = s.top - s.h / 2;
        var m = new THREE.Mesh(new THREE.CylinderGeometry(s.r, s.r + 0.12, s.h, 96), M.marble);
        m.position.y = cy; m.name = 'dais_step_' + i; group.add(m);
      });
      /* 상판: 태양 원반 상감 (동심 금링 · 앰버 링 · 방사 24) */
      var ringGeo = new THREE.RingGeometry(0.978, 1.0, 96);
      inst(group, ringGeo, M.gold, [matFlat(0, 0.012, 0, 10.75), matFlat(0, 0.012, 0, 7.4), matFlat(0, 0.012, 0, 4.5)], 'dais_gold_rings');
      inst(group, new THREE.RingGeometry(0.99, 1.0, 96), M.amberGlow, [matFlat(0, 0.016, 0, 10.15), matFlat(0, 0.016, 0, 4.05)], 'dais_amber_rings');
      var raysLong2 = [], raysShort2 = [];
      for (var i = 0; i < 12; i++) {
        var a = i / 12 * Math.PI * 2, a2 = (i + 0.5) / 12 * Math.PI * 2;
        raysLong2.push(A.matAt(THREE, Math.sin(a) * 7.55, 0.014, Math.cos(a) * 7.55, a, 1, 1, 1));
        raysShort2.push(A.matAt(THREE, Math.sin(a2) * 8.15, 0.014, Math.cos(a2) * 8.15, a2, 1, 1, 1));
      }
      inst(group, new THREE.BoxGeometry(0.15, 0.02, 5.6), M.gold, raysLong2, 'dais_rays_long');
      inst(group, new THREE.BoxGeometry(0.13, 0.02, 4.0), M.gold, raysShort2, 'dais_rays_short');
      /* 황금 립(각 단 상단 모서리) */
      var lipGeo = new THREE.TorusGeometry(1, 0.0068, 8, 128);
      inst(group, lipGeo, M.gold, [
        matFlat(0, -0.005, 0, DAIS_R), matFlat(0, -0.35, 0, 12.55), matFlat(0, -0.70, 0, 13.9)
      ], 'dais_gold_lips');
      /* 대좌 그림자(1호기 접지) */
      var cs = new THREE.Mesh(new THREE.CircleGeometry(7.2, 48), M.contact);
      cs.rotation.x = -Math.PI / 2; cs.position.y = 0.03; cs.renderOrder = 1; cs.name = 'contact_shadow'; group.add(cs);
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 3. 열주 16주 (플루팅 샤프트 · 토스카나 주두 · 황금 넥링)
     * ══════════════════════════════════════════════════════════════════════ */
    (function colonnade() {
      var plinths = [], bases = [], shafts = [], capitals = [], abaci = [], necks = [], caps = [];
      for (var i = 0; i < N_COL; i++) {
        var th = (i + 0.5) / N_COL * Math.PI * 2;
        var px = Math.sin(th) * R_COL, pz = Math.cos(th) * R_COL;
        plinths.push(A.matAt(THREE, px, FY + 0.5, pz, th, 1, 1, 1));
        bases.push(A.matAt(THREE, px, 0.16, pz, th, 1, 1, 1));
        shafts.push(A.matAt(THREE, px, 11.28, pz, th + 0.2, 1, 1, 1));
        capitals.push(A.matAt(THREE, px, 23.02, pz, th, 1, 1, 1));
        abaci.push(A.matAt(THREE, px, 24.0, pz, th, 1, 1, 1));
        necks.push(A.matAt(THREE, px, 1.35, pz, th, 1, 1, 1));
        necks.push(A.matAt(THREE, px, 21.55, pz, th, 1, 1, 1));
        caps.push(A.matAt(THREE, px, 22.35, pz, th, 1, 1, 1));
      }
      inst(group, new THREE.BoxGeometry(3.05, 1.0, 3.05), M.trim, plinths, 'col_plinth');
      inst(group, new THREE.TorusGeometry(1.32, 0.27, 10, 30).rotateX(Math.PI / 2), M.marble, bases, 'col_base_torus');
      inst(group, new THREE.CylinderGeometry(0.84, 1.04, 21.35, 24, 1), M.marbleFlat, shafts, 'col_shaft');
      inst(group, new THREE.TorusGeometry(0.93, 0.085, 8, 26).rotateX(Math.PI / 2), M.gold, necks, 'col_gold_neck');
      inst(group, new THREE.CylinderGeometry(1.66, 0.90, 1.62, 20, 1), M.trim, capitals, 'col_capital');
      inst(group, new THREE.TorusGeometry(1.50, 0.095, 8, 30).rotateX(Math.PI / 2), M.gold, caps, 'col_gold_cap');
      inst(group, new THREE.BoxGeometry(2.78, 0.40, 2.78), M.trim, abaci, 'col_abacus');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 4. 2단 아치 — 아케이드 첨두 아치 16 + 금장 아치볼트 + 키스톤 메달리온
     * ══════════════════════════════════════════════════════════════════════ */
    (function arcade() {
      var half = R_COL * Math.sin(Math.PI / N_COL);
      var archShape = A.pointedArchShape(THREE, half, ARCH_APEX, ARCH_T);
      var archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 1.15, bevelEnabled: true, bevelThickness: 0.10, bevelSize: 0.09, bevelSegments: 1, curveSegments: 16, steps: 1 });
      archGeo.translate(0, 0, -0.575);
      var trimShape = A.pointedArchShape(THREE, half - ARCH_T + 0.86, ARCH_APEX * 0.955, 0.86);
      var trimGeo = new THREE.ExtrudeGeometry(trimShape, { depth: 1.42, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 1, curveSegments: 16, steps: 1 });
      trimGeo.translate(0, 0, -0.71);
      var keyGeo = new THREE.CylinderGeometry(0.56, 0.56, 1.5, 20).rotateX(Math.PI / 2);
      var mArch = [], mTrimFix = [], mKey = [];
      for (var i = 0; i < N_COL; i++) {
        var th = i / N_COL * Math.PI * 2;
        var p = circlePt(th, R_COL, ARCH_SPRING);
        mArch.push(A.matAt(THREE, p.x, p.y, p.z, th, 1, 1, 1));
        mTrimFix.push(A.matAt(THREE, p.x, p.y, p.z, th, 1, 1, 1));
        /* 키스톤은 아치 정점에 */
        var ax = Math.sin(th) * R_COL, az = Math.cos(th) * R_COL;
        mKey.push(A.matAt(THREE, ax, ARCH_SPRING + ARCH_APEX + 0.22, az, th, 1, 1, 1));
      }
      inst(group, archGeo, M.trim, mArch, 'arcade_arches');
      inst(group, trimGeo, M.gold, mTrimFix, 'arcade_gold_archivolt');
      inst(group, keyGeo, M.gold, mKey, 'arcade_keystone');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 5. 엔타블러처 · 상层 갤러리(창 32 + 기둥 32 + 난간) · 드럼 벽
     * ══════════════════════════════════════════════════════════════════════ */
    (function drum() {
      /* 드럼 외벽 (내부에서 봄) */
      var wallH = DOME_Y + 0.6 - FY;
      var wall = new THREE.Mesh(new THREE.CylinderGeometry(R_WALL, R_WALL, wallH, 112, 1, true), M.wall);
      wall.position.y = FY + wallH / 2; wall.name = 'drum_wall'; group.add(wall);

      /* 엔타블러처 링 (아케이드 위 · 열주 링 바로 바깥) */
      var ent = new THREE.Mesh(new THREE.CylinderGeometry(ENT_R, ENT_R, ENT_Y1 - ENT_Y0, 112, 1, true), M.ent);
      ent.position.y = (ENT_Y0 + ENT_Y1) / 2; ent.name = 'entablature'; group.add(ent);
      var corniceA = new THREE.Mesh(new THREE.TorusGeometry(ENT_R + 0.04, 0.24, 8, 128), M.gold);
      corniceA.rotation.x = Math.PI / 2; corniceA.position.y = ENT_Y0 + 0.04; group.add(corniceA);
      var corniceB = new THREE.Mesh(new THREE.TorusGeometry(ENT_R + 0.06, 0.32, 10, 128), M.gold);
      corniceB.rotation.x = Math.PI / 2; corniceB.position.y = ENT_Y1 - 0.03; group.add(corniceB);
      /* 덴틸 눈금 96 */
      var dentM = [];
      for (var d = 0; d < 96; d++) {
        var da = d / 96 * Math.PI * 2;
        dentM.push(A.matAt(THREE, Math.sin(da) * (ENT_R - 0.12), ENT_Y1 - 0.5, Math.cos(da) * (ENT_R - 0.12), da, 1, 1, 1));
      }
      inst(group, new THREE.BoxGeometry(0.26, 0.32, 0.5), M.goldBright, dentM, 'entablature_dentils');

      /* 상층 갤러리 바닥 링 + 난간 */
      var deck = new THREE.Mesh(new THREE.RingGeometry(R_WALL - 4.3, R_WALL - 0.1, 112, 1), M.trim);
      deck.rotation.x = -Math.PI / 2; deck.position.y = GAL_Y0 + 0.42; group.add(deck);
      var rail = new THREE.Mesh(new THREE.TorusGeometry(R_WALL - 4.45, 0.07, 6, 128), M.gold);
      rail.rotation.x = Math.PI / 2; rail.position.y = GAL_Y0 + 1.55; group.add(rail);
      var railMid = new THREE.Mesh(new THREE.TorusGeometry(R_WALL - 4.45, 0.035, 5, 128), M.gold);
      railMid.rotation.x = Math.PI / 2; railMid.position.y = GAL_Y0 + 1.0; group.add(railMid);

      /* 창 32 + 창틀 32 + 필라스터 32 + 코벨 32 — 엔타블러처에 가리지 않도록 상단(y 40.9~43.3)에 배치 */
      var N_G = 32;
      var WIN_BASE = 40.95;
      var winShape = A.filledArchShape(THREE, 1.35, 2.25);
      var winGeo = new THREE.ShapeGeometry(winShape, 14); A.normalizeShapeUV(winGeo);
      var frameShape = A.pointedArchShape(THREE, 1.95, 2.92, 0.40);
      var frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.6, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1, curveSegments: 8, steps: 1 });
      frameGeo.translate(0, 0, -0.3);
      var mWin = [], mFrame = [], mPil = [], mCorbel = [];
      var rWin = R_WALL - 0.42, rFrame = R_WALL - 0.54, rPil = R_WALL - 0.42;
      for (var i = 0; i < N_G; i++) {
        var thw = (i + 0.5) / N_G * Math.PI * 2;
        var thp = i / N_G * Math.PI * 2;
        mWin.push(A.matAt(THREE, Math.sin(thw) * rWin, WIN_BASE, Math.cos(thw) * rWin, thw, 1, 1, 1));
        mFrame.push(A.matAt(THREE, Math.sin(thw) * rFrame, WIN_BASE - 0.16, Math.cos(thw) * rFrame, thw, 1, 1, 1));
        mPil.push(A.matAt(THREE, Math.sin(thp) * rPil, GAL_Y0 + 4.35, Math.cos(thp) * rPil, thp, 1, 1, 1));
        mCorbel.push(A.matAt(THREE, Math.sin(thp) * (R_WALL - 2.7), GAL_Y0 + 0.14, Math.cos(thp) * (R_WALL - 2.7), thp, 1, 1, 1));
      }
      /* ── 2차 다듬기: 드럼 벽(R 46.5) 깊이 보강 — 아케이드 필라스터 32 · 주춧돌/주두 32 · 촛불 스콘 32 ──
         기존 gallery_pilasters / gallery_corbels 인스턴스에 행렬을 덧붙여 메시 수 증가 0(예산 80 불변) */
      var rDrumP = R_WALL - 0.40;
      for (var di = 0; di < N_G; di++) {
        var thd = di / N_G * Math.PI * 2;                    /* 아케이드 베이 경계 = 창/필라스터와 동일 각 */
        var dx = Math.sin(thd) * rDrumP, dz = Math.cos(thd) * rDrumP;
        mPil.push(A.matAt(THREE, dx, FY + 18.2, dz, thd, 0.76, 4.60, 0.72));          /* 1.18 × 34.0 × 0.61 */
        mCorbel.push(A.matAt(THREE, Math.sin(thd) * (R_WALL - 0.34), FY + 1.55, Math.cos(thd) * (R_WALL - 0.34), thd, 2.1, 2.4, 0.45));   /* 주춧돌 */
        mCorbel.push(A.matAt(THREE, Math.sin(thd) * (R_WALL - 0.34), 34.9, Math.cos(thd) * (R_WALL - 0.34), thd, 2.2, 1.2, 0.55));       /* 주두 */
      }
      inst(group, winGeo, M.window, mWin, 'gallery_windows');
      inst(group, frameGeo, M.gold, mFrame, 'gallery_window_frames');
      inst(group, new THREE.BoxGeometry(1.55, 7.4, 0.85), M.trim, mPil, 'gallery_pilasters');
      inst(group, new THREE.BoxGeometry(0.75, 0.95, 1.5), M.trim, mCorbel, 'gallery_corbels');

      /* 드럼 벽 수평 코스(은은한 석재 띠) — 토러스 1메시 */
      var course = new THREE.Mesh(new THREE.TorusGeometry(R_WALL - 0.30, 0.22, 8, 128), M.trim);
      course.rotation.x = Math.PI / 2; course.position.y = 35.7; course.name = 'drum_string_course'; group.add(course);

      /* 촛불 스콘 32 — 아케이드 베이 중앙 벽면의 따뜻한 반사(가산 글로우 쿼드 1 인스턴스 · sunPool 텍스처 재사용) */
      var sconceMat = new THREE.MeshBasicMaterial({ name: 'temple_sconce_glow', map: M.pool.map, color: 0xffc478, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
      var sconceM = [];
      for (var si = 0; si < N_G; si++) {
        var ths = (si + 0.5) / N_G * Math.PI * 2;
        sconceM.push(A.matAt(THREE, Math.sin(ths) * (R_WALL - 0.62), 6.4, Math.cos(ths) * (R_WALL - 0.62), ths, 2.4, 3.6, 1));
      }
      inst(group, new THREE.PlaneGeometry(1, 1), sconceMat, sconceM, 'drum_sconce_glow');

      /* 상부 코니스 (돔 스프링링) */
      var crow = new THREE.Mesh(new THREE.TorusGeometry(R_WALL - 0.35, 0.42, 10, 128), M.gold);
      crow.rotation.x = Math.PI / 2; crow.position.y = DOME_Y - 0.15; group.add(crow);
      var band = new THREE.Mesh(new THREE.CylinderGeometry(R_WALL - 0.15, R_WALL - 0.15, 1.2, 112, 1, true), M.ent);
      band.position.y = DOME_Y - 0.65; group.add(band);
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 6. 돔 내벽 + 금선 늑골 24 + 천창 oculus
     * ══════════════════════════════════════════════════════════════════════ */
    var domeProfile = [];
    (function dome() {
      var pts = [];
      for (var i = 0; i <= 22; i++) {
        var t = i / 22;
        var r = OCULUS_R + (R_WALL - 0.5 - OCULUS_R) * Math.cos(t * Math.PI / 2);
        var y = DOME_Y + (DOME_APEX - DOME_Y) * Math.sin(t * Math.PI / 2);
        pts.push(new THREE.Vector2(r, y));
        domeProfile.push(new THREE.Vector3(r, y, 0));
      }
      var dome = new THREE.Mesh(new THREE.LatheGeometry(pts, 112), M.dome);
      dome.name = 'dome_interior'; group.add(dome);

      /* 금선 늑골 24 */
      var curvePts = [];
      for (var k = 1; k <= 20; k++) {
        var tt = k / 21;
        var rr = OCULUS_R + 0.35 + (R_WALL - 0.5 - OCULUS_R - 0.35) * Math.cos(tt * Math.PI / 2);
        var yy = DOME_Y + 0.25 + (DOME_APEX - DOME_Y - 0.55) * Math.sin(tt * Math.PI / 2);
        curvePts.push(new THREE.Vector3(rr, yy, 0));
      }
      var curve = new THREE.CatmullRomCurve3(curvePts);
      var ribGeo = new THREE.TubeGeometry(curve, 30, 0.165, 5, false);
      var ribM = [];
      for (var ri = 0; ri < 24; ri++) ribM.push(A.matAt(THREE, 0, 0, 0, ri / 24 * Math.PI * 2, 1, 1, 1));
      inst(group, ribGeo, M.gold, ribM, 'dome_gold_ribs');

      /* 천창 하늘 디스크 + 금 테두리 + 글로우 */
      var sky = new THREE.Mesh(new THREE.CircleGeometry(OCULUS_R, 64), M.skyDisc);
      sky.rotation.x = Math.PI / 2; sky.position.y = DOME_APEX - 0.25; sky.name = 'oculus_sky'; group.add(sky);
      var rim = new THREE.Mesh(new THREE.TorusGeometry(OCULUS_R, 0.42, 10, 84), M.gold);
      rim.rotation.x = Math.PI / 2; rim.position.y = DOME_APEX - 0.35; group.add(rim);
      var rim2 = new THREE.Mesh(new THREE.TorusGeometry(OCULUS_R + 1.25, 0.12, 6, 84), M.goldBright);
      rim2.rotation.x = Math.PI / 2; rim2.position.y = DOME_APEX - 0.5; group.add(rim2);
      var ocGlow = A.makeGlowSprite(THREE, T.glow, '#ffe6b6', 34, 0.40);
      ocGlow.position.set(0, DOME_APEX - 1.6, 0); ocGlow.material.fog = false; group.add(ocGlow);
      glowPulse.push({ m: ocGlow.material, base: 0.40, amp: 0.05, sp: 0.55, ph: 0.0 });
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 7. 천정의 거대 동심 황금 광배 링 5겹 + 눈금 324 + 아르밀러 링 2 + 천정 태양 메달리온
     * ══════════════════════════════════════════════════════════════════════ */
    var haloGroup = new THREE.Group(); haloGroup.name = 'sun_halo_rings'; group.add(haloGroup);
    (function haloRings() {
      var spec = [
        { R: 33.6, y: 47.9, tube: 0.36, seg: 150, ticks: 96 },
        { R: 27.2, y: 49.3, tube: 0.31, seg: 132, ticks: 80 },
        { R: 21.3, y: 50.7, tube: 0.27, seg: 112, ticks: 64 },
        { R: 15.7, y: 52.1, tube: 0.23, seg: 96, ticks: 48 },
        { R: 10.8, y: 53.5, tube: 0.20, seg: 76, ticks: 36 }
      ];
      var tickMinor = [], tickMajor = [], glowM = [];
      spec.forEach(function (s, si) {
        var ring = new THREE.Mesh(new THREE.TorusGeometry(s.R, s.tube, 10, s.seg), M.gold);
        ring.rotation.x = Math.PI / 2; ring.position.y = s.y; ring.name = 'halo_ring_' + si; haloGroup.add(ring);
        /* 아래쪽 가는 발광선 */
        glowM.push(matFlat(0, s.y - s.tube * 0.6, 0, s.R));
        /* 눈금 */
        for (var i = 0; i < s.ticks; i++) {
          var a = i / s.ticks * Math.PI * 2;
          var major = (i % 8 === 0);
          var x = Math.cos(a) * s.R, z = Math.sin(a) * s.R;
          /* 로컬 X → 방사 방향: rotY = -a + π/2 ?  localX(1,0,0) under Ry(ry) → (cos ry, 0, -sin ry). 원하는 방사 (cos a, 0, sin a) → ry = -a */
          var mtx = A.matAt(THREE, x, s.y + s.tube * 0.75, z, -a, 1, 1, 1);
          if (major) tickMajor.push(mtx); else tickMinor.push(mtx);
        }
      });
      inst(haloGroup, new THREE.BoxGeometry(0.92, 0.075, 0.12), M.goldBright, tickMinor, 'halo_ticks_minor');
      inst(haloGroup, new THREE.BoxGeometry(1.55, 0.085, 0.17), M.goldBright, tickMajor, 'halo_ticks_major');
      inst(haloGroup, new THREE.TorusGeometry(1, 0.0040, 6, 128), M.goldGlow, glowM, 'halo_glow_lines');

      /* 기울어진 아르밀러 링 2 (천구 궤도) */
      var armA = new THREE.Mesh(new THREE.TorusGeometry(25.5, 0.24, 10, 140), M.gold);
      armA.position.y = 49.6; armA.rotation.x = Math.PI / 2 + 0.27; armA.rotation.z = 0.12; armA.name = 'armillary_a'; group.add(armA);
      var armB = new THREE.Mesh(new THREE.TorusGeometry(19.5, 0.20, 10, 120), M.gold);
      armB.position.y = 51.4; armB.rotation.x = Math.PI / 2 - 0.33; armB.rotation.z = -0.30; armB.name = 'armillary_b'; group.add(armB);
      armillary.push({ m: armA, baseZ: 0.12, sp: 0.020, ph: 0.0 }, { m: armB, baseZ: -0.30, sp: -0.026, ph: 1.3 });

      /* 천정 태양 메달리온 (천창 아래 — 아래를 향해 매달림) */
      var sunShape = new THREE.Shape();
      var raysN = 32;
      for (var r = 0; r < raysN; r++) {
        var ang = r / raysN * Math.PI * 2;
        var longR = (r % 2 === 0);
        var rOut = longR ? 5.4 : 4.1, rIn = 1.9, hw = longR ? 0.062 : 0.085;
        var x0 = Math.cos(ang - hw) * rIn, y0 = Math.sin(ang - hw) * rIn;
        var x1 = Math.cos(ang - hw * 0.36) * rIn, y1 = Math.sin(ang - hw * 0.36) * rIn;
        var x2 = Math.cos(ang) * rOut, y2 = Math.sin(ang) * rOut;
        var x3 = Math.cos(ang + hw * 0.36) * rIn, y3 = Math.sin(ang + hw * 0.36) * rIn;
        var x4 = Math.cos(ang + hw) * rIn, y4 = Math.sin(ang + hw) * rIn;
        if (r === 0) sunShape.moveTo(x0, y0); else sunShape.lineTo(x0, y0);
        sunShape.lineTo(x1, y1); sunShape.lineTo(x2, y2); sunShape.lineTo(x3, y3); sunShape.lineTo(x4, y4);
      }
      sunShape.closePath();
      var sunGeo = new THREE.ExtrudeGeometry(sunShape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, steps: 1 });
      var sunMesh = new THREE.Mesh(sunGeo, M.gold);
      sunMesh.position.set(0, 58.9, 0); sunMesh.rotation.x = Math.PI / 2; sunMesh.name = 'zenith_sun_rays'; group.add(sunMesh);
      var sunDiscM = new THREE.Mesh(new THREE.CircleGeometry(2.05, 40), M.sunDisc);
      sunDiscM.position.set(0, 58.55, 0); sunDiscM.rotation.x = Math.PI / 2; sunDiscM.name = 'zenith_sun_disc'; group.add(sunDiscM);
      var sunSprite = A.makeGlowSprite(THREE, T.glow, '#ffe2ac', 17, 0.42);
      sunSprite.position.set(0, 57.6, 0); sunSprite.material.fog = false; group.add(sunSprite);
      glowPulse.push({ m: sunSprite.material, base: 0.42, amp: 0.06, sp: 0.7, ph: 1.1 });
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 8. 후면 태양문 (Solar Gate) — 첨두 아치 포탈 + 금 광선 태양 로제트
     * ══════════════════════════════════════════════════════════════════════ */
    (function solarGate() {
      var gate = new THREE.Group(); gate.name = 'solar_gate'; gate.position.set(0, 0, -45.45); group.add(gate);
      var springY = 7.0, half = 8.2, apex = 13.5, th = 1.65;
      var archShape = A.pointedArchShape(THREE, half, apex, th);
      var archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 1.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.10, bevelSegments: 2, curveSegments: 30, steps: 1 });
      var archMesh = new THREE.Mesh(archGeo, M.trim); archMesh.position.y = springY; archMesh.name = 'gate_arch'; gate.add(archMesh);
      /* 금장 내곽 트림 */
      var trimShape = A.pointedArchShape(THREE, half - th + 1.0, apex * 0.955, 1.0);
      var trimGeo = new THREE.ExtrudeGeometry(trimShape, { depth: 1.58, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 2, curveSegments: 30, steps: 1 });
      var trimMesh = new THREE.Mesh(trimGeo, M.gold); trimMesh.position.y = springY + 0.10; trimMesh.name = 'gate_gold_trim'; gate.add(trimMesh);
      /* 포탈 내부 발광판 (filled arch) */
      var c = (apex * apex - half * half) / (2 * half), R = half + c, R2 = R - th;
      var hIn = Math.sqrt(Math.max(0.1, R2 * R2 - c * c));
      var glowShape = A.filledArchShape(THREE, half - th, hIn);
      var glowGeo = new THREE.ShapeGeometry(glowShape, 26); A.normalizeShapeUV(glowGeo);
      var glowMesh = new THREE.Mesh(glowGeo, M.gateGlow); glowMesh.position.set(0, springY + 0.02, -0.25); glowMesh.name = 'gate_glow'; gate.add(glowMesh);
      /* 문 안쪽 수직 금창살 3 */
      var bars = [];
      [-2.4, 0, 2.4].forEach(function (bx) { bars.push(A.matAt(THREE, bx, springY + 5.6, 1.05, 0, 1, 1, 1)); });
      inst(gate, new THREE.BoxGeometry(0.14, 11.0, 0.14), M.gold, bars, 'gate_bars');

      /* 태양 로제트 (아치 정점 위) */
      var cy = springY + apex + 5.4;
      var ringA = new THREE.Mesh(new THREE.TorusGeometry(6.55, 0.36, 10, 72), M.gold);
      ringA.position.set(0, cy, 0.1); ringA.name = 'gate_rosette_ring'; gate.add(ringA);
      var ringB = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.15, 8, 64), M.gold);
      ringB.position.set(0, cy, 0.05); gate.add(ringB);
      /* 32광선 태양 (압출) */
      var rs = new THREE.Shape(), n = 32;
      for (var r = 0; r < n; r++) {
        var ang = r / n * Math.PI * 2;
        var longR = (r % 2 === 0);
        var rOut = longR ? 5.9 : 4.5, rIn = 1.8, hw = longR ? 0.075 : 0.10;
        var pts = [
          [Math.cos(ang - hw) * rIn, Math.sin(ang - hw) * rIn],
          [Math.cos(ang - hw * 0.32) * rIn, Math.sin(ang - hw * 0.32) * rIn],
          [Math.cos(ang) * rOut, Math.sin(ang) * rOut],
          [Math.cos(ang + hw * 0.32) * rIn, Math.sin(ang + hw * 0.32) * rIn],
          [Math.cos(ang + hw) * rIn, Math.sin(ang + hw) * rIn]
        ];
        pts.forEach(function (p, pi) { if (r === 0 && pi === 0) rs.moveTo(p[0], p[1]); else rs.lineTo(p[0], p[1]); });
      }
      rs.closePath();
      var rGeo = new THREE.ExtrudeGeometry(rs, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, steps: 1 });
      var rosette = new THREE.Mesh(rGeo, M.gold); rosette.position.set(0, cy, 0.12); rosette.name = 'gate_rosette_rays'; gate.add(rosette);
      var disc = new THREE.Mesh(new THREE.CircleGeometry(2.0, 40), M.sunDisc); disc.position.set(0, cy, 0.66); disc.name = 'gate_rosette_disc'; gate.add(disc);
      var sp = A.makeGlowSprite(THREE, T.glow, '#ffd79a', 15, 0.36); sp.position.set(0, cy, 1.2); sp.material.fog = false; gate.add(sp);
      glowPulse.push({ m: sp.material, base: 0.36, amp: 0.05, sp: 0.62, ph: 2.2 });
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 9. 진홍 왕실 문장 기치 13면 (Instanced · 상단 피벗 스웨이) + 금봉
     * ══════════════════════════════════════════════════════════════════════ */
    var bannerMesh = null;
    var _bq = new THREE.Quaternion(), _be = new THREE.Euler(), _bv = new THREE.Vector3(), _bs = new THREE.Vector3(1, 1, 1), _bm = new THREE.Matrix4();
    (function banners() {
      var BAYS = [45, 67.5, 90, 112.5, 135, 157.5, 202.5, 225, 247.5, 270, 292.5, 315, 337.5];
      var geo = new THREE.PlaneGeometry(4.35, 16.6, 6, 16);
      var pos = geo.attributes.position;
      for (var i = 0; i < pos.count; i++) {
        var x = pos.getX(i), y = pos.getY(i);
        var v = (y + 8.3) / 16.6;               /* 0(아래)..1(위) */
        var free = 1 - v * 0.75;
        pos.setZ(i, (Math.sin(v * Math.PI) * 0.34 + Math.sin(x * 1.15 + v * 2.2) * 0.10) * free);
      }
      geo.translate(0, -8.3, 0);                /* 상단(y=0) 피벗 */
      geo.computeVertexNormals();
      bannerMesh = new THREE.InstancedMesh(geo, M.banner, BAYS.length);
      bannerMesh.name = 'banners_crimson'; bannerMesh.frustumCulled = false; group.add(bannerMesh);
      BAYS.forEach(function (deg, i) {
        var th = deg * DEG, r = 36.3;
        bannerData.push({ theta: th, x: Math.sin(th) * r, y: 33.7, z: Math.cos(th) * r, ph: i * 1.31, ry: th + Math.PI });
      });
      /* 금봉 13 + 끝 구슬 */
      var rods = [], finials = [];
      BAYS.forEach(function (deg) {
        var th = deg * DEG, r = 36.3;
        var x = Math.sin(th) * r, z = Math.cos(th) * r;
        var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, th, Math.PI / 2, 'YXZ'));
        rods.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 34.42, z), q, new THREE.Vector3(1, 1, 1)));
        var tx = Math.cos(th), tz = -Math.sin(th);
        finials.push(A.matAt(THREE, x + tx * 2.72, 34.42, z + tz * 2.72, 0, 1, 1, 1));
        finials.push(A.matAt(THREE, x - tx * 2.72, 34.42, z - tz * 2.72, 0, 1, 1, 1));
      });
      inst(group, new THREE.CylinderGeometry(0.09, 0.09, 5.5, 8), M.gold, rods, 'banner_rods');
      inst(group, new THREE.SphereGeometry(0.19, 10, 8), M.gold, finials, 'banner_rod_finials');
      updateBanners(0);
    })();
    function updateBanners(t) {
      for (var i = 0; i < bannerData.length; i++) {
        var b = bannerData[i];
        var sway = 0.020 * Math.sin(t * 0.85 + b.ph) + 0.008 * Math.sin(t * 1.9 + b.ph * 0.63);
        var slant = 0.010 * Math.sin(t * 0.62 + b.ph * 1.7);
        _be.set(sway, b.ry, slant, 'YXZ'); _bq.setFromEuler(_be);
        _bv.set(b.x, b.y, b.z);
        _bm.compose(_bv, _bq, _bs);
        bannerMesh.setMatrixAt(i, _bm);
      }
      bannerMesh.instanceMatrix.needsUpdate = true;
    }

    /* ══════════════════════════════════════════════════════════════════════
     * 10. 대좌 금촛대 4 + 불꽃 스프라이트
     * ══════════════════════════════════════════════════════════════════════ */
    (function lamps() {
      var poles = [], bowls = [];
      var angs = [36, -36, 144, -144];
      angs.forEach(function (deg) {
        var th = deg * DEG, r = 13.25;
        var x = Math.sin(th) * r, z = Math.cos(th) * r;
        poles.push(A.matAt(THREE, x, FY + 0.36 + 1.65, z, 0, 1, 1, 1));
        bowls.push(A.matAt(THREE, x, FY + 0.36 + 3.42, z, 0, 1, 1, 1));
        var sp = A.makeGlowSprite(THREE, T.glow, '#ffd28c', 2.1, 0.85);
        sp.position.set(x, FY + 0.36 + 3.85, z); group.add(sp);
        flameSprites.push(sp);
      });
      inst(group, new THREE.CylinderGeometry(0.07, 0.11, 3.3, 8), M.gold, poles, 'lamp_poles');
      inst(group, new THREE.CylinderGeometry(0.46, 0.22, 0.36, 12), M.gold, bowls, 'lamp_bowls');
    })();

    /* ══════════════════════════════════════════════════════════════════════
     * 11. 천창 샴페인 광선 3기 + 바닥 광풀 + 미스트 + 라디얼 먼지
     * ══════════════════════════════════════════════════════════════════════ */
    var godMat = A.godrayMaterial(THREE, [1.0, 0.84, 0.58], 0.40, 'shaft');
    beamMats.push(godMat);
    var sunDir = new THREE.Vector3(0.055, -1.0, 0.17).normalize();
    A.godShaft(THREE, group, godMat, new THREE.Vector3(-0.2, DOME_APEX - 1.0, -1.0), sunDir, 57, 7.4, 12.6, 36);
    A.godShaft(THREE, group, godMat, new THREE.Vector3(-5.8, DOME_APEX - 1.2, 0.6), sunDir, 56, 1.7, 3.9, 24);
    A.godShaft(THREE, group, godMat, new THREE.Vector3(5.4, DOME_APEX - 1.2, -1.8), sunDir, 56, 1.6, 3.7, 24);

    var pool = new THREE.Mesh(new THREE.CircleGeometry(16.0, 48), M.pool);
    pool.rotation.x = -Math.PI / 2; pool.position.set(0.4, 0.045, 3.4); pool.renderOrder = 2; pool.name = 'light_pool'; group.add(pool);
    var poolMat2 = M.pool.clone(); poolMat2.opacity = 0.085;
    var pool2 = new THREE.Mesh(new THREE.CircleGeometry(32, 48), poolMat2);
    pool2.rotation.x = -Math.PI / 2; pool2.position.set(0.6, FY + 0.06, 2.4); pool2.renderOrder = 2; group.add(pool2);

    [[-15, FY + 0.55, 7, 38, 0.15, 0xffe6c4], [14, FY + 0.75, 2, 34, 0.12, 0xffe2b8], [0, FY + 0.45, 15, 32, 0.13, 0xffe9cc], [-7, FY + 1.0, -11, 40, 0.11, 0xffe2bc]].forEach(function (mp, i) {
      var mm = new THREE.MeshBasicMaterial({ map: T.mist, transparent: true, opacity: mp[4], color: mp[5], depthWrite: false, blending: THREE.NormalBlending });
      var ms = new THREE.Mesh(new THREE.PlaneGeometry(mp[3], mp[3] * 0.8), mm);
      ms.rotation.x = -Math.PI / 2; ms.rotation.z = i * 0.7; ms.position.set(mp[0], mp[1], mp[2]); ms.renderOrder = 3;
      group.add(ms); mist.push({ mesh: ms, baseX: mp[0], baseZ: mp[2], ph: i * 1.7, spin: (i % 2 ? 0.012 : -0.009), baseOp: mp[4] });
    });

    var dustGeo = new THREE.BufferGeometry();
    (function dust() {
      var dn = 420, pos = new Float32Array(dn * 3), rnd = A.mulberry32(452002);
      for (var i = 0; i < dn; i++) {
        var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 42;
        pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = 0.4 + rnd() * 52; pos[i * 3 + 2] = Math.sin(a) * r;
      }
      dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    })();
    var dustMat = new THREE.PointsMaterial({ color: 0xffe2b0, map: T.dust, size: 0.13, sizeAttenuation: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; dust.renderOrder = 4; dust.name = 'dust_radial'; group.add(dust);

    /* ══════════════════════════════════════════════════════════════════════
     * 12. 실광원 3 (방향광 키 + 앰비언트 + 포인트) — 예산 ≤ 3
     * ══════════════════════════════════════════════════════════════════════ */
    var keyLight = new THREE.DirectionalLight(0xffe0b0, 0.80);
    keyLight.position.set(-9, 44, 19); keyLight.target.position.set(0, 10, 0);
    var ambLight = new THREE.AmbientLight(0x2e2418, 0.32);
    var ptLight = new THREE.PointLight(0xffb260, 0.45, 56, 1.5);
    ptLight.position.set(0, 22, 7);
    var lights = [keyLight, ambLight, ptLight];

    /* ── 프레임 갱신 (t 의 함수 = 결정적) ─────────────────────────────────── */
    function update(t) {
      t = t || 0;
      godMat.uniforms.uTime.value = t;
      haloGroup.rotation.y = t * 0.012;
      for (var i = 0; i < armillary.length; i++) {
        var a = armillary[i];
        a.m.rotation.z = a.baseZ + Math.sin(t * a.sp * 6.0 + a.ph) * 0.20 + t * a.sp;
      }
      updateBanners(t);
      for (var g = 0; g < glowPulse.length; g++) {
        var gp = glowPulse[g];
        gp.m.opacity = gp.base + gp.amp * Math.sin(t * gp.sp + gp.ph);
      }
      for (var f = 0; f < flameSprites.length; f++) {
        var fs = flameSprites[f];
        var fl = 0.80 + 0.13 * Math.sin(t * 7.3 + f * 2.1) + 0.06 * Math.sin(t * 13.1 + f * 0.7);
        fs.material.opacity = fl;
        var sc = 2.1 * (0.94 + 0.08 * Math.sin(t * 9.1 + f * 1.9));
        fs.scale.set(sc, sc, 1);
      }
      for (var m = 0; m < mist.length; m++) {
        var mm = mist[m];
        mm.mesh.rotation.z = mm.ph + t * mm.spin;
        mm.mesh.position.x = mm.baseX + Math.sin(t * 0.07 + mm.ph) * 1.8;
        mm.mesh.position.z = mm.baseZ + Math.cos(t * 0.05 + mm.ph) * 1.6;
      }
      dust.rotation.y = t * 0.008;
      pool.material.opacity = 0.26 + 0.02 * Math.sin(t * 0.6);
    }

    /* ── 카메라 프리셋 (라이브 오비트와 동일 규약: theta·pitch·dist·ty·fov) ── */
    var views = {
      hero: { theta: 0.30, pitch: -0.235, dist: 33.5, ty: 15.6, fov: 64 },   /* 2027-01-02: 1호기 v4.1 21.0 m 프레이밍 */
      side: { theta: 0.90, pitch: -0.02, dist: 30, ty: 12.4, fov: 55 }
    };

    update(0);

    return {
      id: 'aurelion', v3: true,
      title: '① 아우렐리온 〈황금의 그림자〉 — 원형 태양신전 · 광배 링형',
      group: group, lights: lights, beamMats: beamMats, dust: dust,
      env: 'aurelion',
      bg: 0x050403, fog: { color: 0x130c06, near: 46, far: 175 }, exposure: 0.87,
      views: views,
      floorY: FY, daisTopY: 0, mechHeight: 21.0,
      anchors: { R_COL: R_COL, R_WALL: R_WALL, ARCH_SPRING: ARCH_SPRING, DOME_APEX: DOME_APEX, OCULUS_R: OCULUS_R, DAIS_R: DAIS_R, haloRings: 5, armillary: 2, banners: bannerData.length },
      update: update,
      stats: function () { return A.collectStats(THREE, group); },
      budget: function () { return A.verifyBudget(THREE, { group: group, lights: lights }); },
      dispose: function () { A.disposeGroup(THREE, group); Object.keys(T).forEach(function (k) { if (T[k] && T[k].isTexture) T[k].dispose(); }); Object.keys(M).forEach(function (k) { if (M[k] && M[k].dispose) M[k].dispose(); }); }
    };
  };
})();
