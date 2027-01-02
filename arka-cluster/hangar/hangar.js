/* 《아르카 성단》 격납고 v2 — 행성별 정본 건축 2종 (멀티 베이 · 같은 렌더러)
 *   ① 아우렐리온 · 원형 태양신전 — 1호기 〈황금의 그림자〉 v4.1 통합 마스터(21.0 m 단일 GLB: 몸체·HandKit v2.4-cowl·2인승 콕핏 v3·
 *        복부 단전 별에너지 코어 v2·대검 v4.1·2단계 천문 광배 GS_V4_Halo) + 오라 0.14 + 2톤 실크 날개천 + 거대 유압 정비 암 4대
 *   ② 셀레네 · 빙하 대리석 수면 도크 — 2호기 〈백은의 새벽〉 v4.3 해치 절단본(압축 8.25 MiB) + 절차 초승달 천문 광배
 *        + 2톤 은청 실크 베일(7페탈) + 새벽의 장창(절차 3D 대체본) + 벽면 레일형 유압 암 2대 + 슬레이트 거울 수면(저비용 평면 반사)
 *
 * 독립 모듈(arka-cluster/hangar/hangar.js) · THREE r147 로컬 사본(vendor/three.min.js · vendor/GLTFLoader.js)
 * app.js 가 렌더러·진입/복귀 전환을 맡고, 이 모듈은 격납고 씬·HUD·조립 상태만 다룬다.
 * 격리: 이 파일은 arka-cluster/ 밖의 어떤 화면·데이터도 참조하지 않는다.
 */
(function () {
  'use strict';
  var THREE = window.THREE;
  var DEG = Math.PI / 180;

  /* ══════════════════════════════════════════════════════════════════════════
   * 0. 에셋 경로 · 베이 정의 (행성별 정본 건축 2종)
   * ══════════════════════════════════════════════════════════════════════════ */
  var CFG = {
    aurelion: {
      id: 'aurelion',
      kicker: 'AURELION · CIRCULAR SUN TEMPLE',
      title: '1호기 <b>〈황금의 그림자〉</b>',
      sub: '원형 태양신전 · 16열주 · 5겹 광배 링 · 진홍 왕실 기치 — 드래그 회전 · 휠/핀치 확대 · 파츠 탭 선택',
      shortName: '1호기 〈황금의 그림자〉',
      dockAria: '1호기 파츠 조립 도크',
      models: {
        /* v4.1 통합 마스터 1파일 — body_shell · hatch_door_L/R · hydraulic_rails · HandKit/커프 · sword_socket ·
           GS21_Interior_v4(콕핏 v3) · GS21_AbdomenCoreV2(별에너지 코어) · GS_V4_Halo(2단계 광배) + Idle/Walk/TwilightDraw */
        master: 'models/golden_shadow_v4_1_master.glb'
      },
      backdropBase: 'art/aurelion/',
      backdrops: { hangar: null, palace: 'palace.webp', city: 'city.webp', landscape: 'landscape.webp' },
      seqLabels: ['① 몸체 착지', '② 흉부 해치 밀폐', '③ 천문 광배 점등', '④ 실크 베일 펼침', '⑤ 오른손 대검 장착', '도킹 완료'],
      loadDone: '1호기 〈황금의 그림자〉 v4.1 전개 완료'
    },
    selene: {
      id: 'selene',
      kicker: 'SELENE · CRESCENT CRYSTAL DOCK',
      title: '2호기 <b>〈백은의 새벽〉</b>',
      sub: '초승달 크리스털 사선형 도크 · 사선 결정 리브 28기 · 프로스트 거울 바닥 — 드래그 회전 · 휠/핀치 확대 · 파츠 탭 선택',
      shortName: '2호기 〈백은의 새벽〉',
      dockAria: '2호기 파츠 조립 도크',
      models: {
        body: 'models/unit2_silver_dawn_body_v4_3_hatch_sliced_compressed.glb',
        haloShapes: 'models/unit2_halo_shapes.json',
        haloTex: 'models/unit2_halo_tex.png',
        haloGlow: 'models/unit2_halo_glow.png'
      },
      backdropBase: null,
      backdrops: { dock: null },
      seqLabels: ['① 몸체 착지', '② 흉부 해치 밀폐', '③ 초승달 광배 점등', '④ 실크 베일 펼침', '⑤ 새벽의 장창 장착', '도킹 완료'],
      loadDone: '2호기 〈백은의 새벽〉 v4.3 전개 완료'
    }
  };

  /* 조립 파라미터 (미터 · 모델 좌표계: 1호기 v4.1 21.0 m / 2호기 18.5 m · minY 0 · 정면 +Z · 캐릭터 왼쪽 +X) */
  var PAR = {
    aurelion: {
      /* v4.1 통합 마스터(21.0 m) — 대검은 sword_socket 이 오른손 HandKit v2.4-cowl 에 재결합되어 런타임이 따로 배치하지 않는다. */
      sword: { flashY: 12.4 },
      halo: { centre: [0.0, 18.28775, -1.9669], R: 2.6741, auraOpacity: 0.14, auraSigma: 0.46 },
      hatch: { stroke: 1.06 },            /* 해치 본 로컬 x축 · ×1.105 = 월드 1.1713 m/매 */
      explode: { halo: [0.0, 3.6, -5.8], veil: [0.0, 1.6, -5.6] },
      veilBaseY: 17.79,                   /* 16.1 m × 1.105 — 21.0 m 어깨선에 맞춘 실크 날개천 부착 높이 */
      veilScale: 1.105,
      seqDur: 9.8
    },
    selene: {
      /* assembly.html v4.3 실측 — socket [-4.02, 1.62] · lanceYaw −14° · lancePx2m 18.5/1392 */
      sword: { socket: [-4.02, 1.62], yawDeg: -14.0, tiltDeg: 0.0, scale: 1.0, flashY: 10.4, px2m: 18.5 / 1392 },
      halo: { centre: [0.0, 11.30, -1.35], artCentrePx: [661.5, 166], artSize: [1296, 1632], px2m: 0.00710, depthPx: 16.0, bevelPx: 7.0, auraOpacity: 0.14, astroY: 15.90, astroHalf: 6.9, astroOpacity: 0.34 },
      hatch: { stroke: 1.06 },
      explode: { sword: [-5.8, 2.2, 2.8], halo: [0.0, 3.4, -5.4], veil: [0.0, 1.8, -5.2] },
      veilBaseY: 10.6,
      seqDur: 9.8
    }
  };

  /* 카메라 기본값 · 오비트 한계 (베이별) */
  var VIEWS = {
    aurelion: { theta: 0.30, pitch: -0.235, dist: 33.5, ty: 15.6, fov: 64, portraitFov: 60, portraitDist: 34.5, portraitTy: 13.6, portraitPitch: -0.16, thetaMin: -0.95, thetaMax: 0.95, pitchMin: -0.30, pitchMax: 0.55, distMin: 11, distMax: 38 },
    selene:   { theta: 0.42, pitch: -0.06, dist: 34, ty: 11.2, fov: 57, portraitFov: 55, portraitDist: 34, portraitTy: 10.2, portraitPitch: -0.02, thetaMin: -0.85, thetaMax: 0.85, pitchMin: -0.06, pitchMax: 0.50, distMin: 11, distMax: 37 }
  };

  var PART_LIST = ['shell', 'hatch', 'rails', 'cockpit', 'sword', 'halo', 'veil'];
  var PARTS_META = {
    aurelion: {
      shell: {
        label: '몸체', title: '몸체 · 외피 (정본 1호기 v4.1 · 21.0 m)', code: 'ARKA-BP-001 · 1호기 〈황금의 그림자〉 v4.1 통합 마스터',
        mat: '도자기 아이보리 + 샴페인 골드 세공 · 클리어코트 0.35 · HandKit v2.4-cowl 방패형 손등 갑주 · 전완 커프 v3',
        note: '전고 21.0 m(외장 20.995 m) · body_shell 138,945 tri(스킨드 20본) + 양손 HandKit 57,716 tri×2 + 커프 54,672 tri×2 · 발 y=0 대좌 접지 · 외장 돌출 0.0 mm.'
      },
      hatch: {
        label: '흉부 해치', title: '흉부 해치 — 좌우 2분할 슬라이드 (1안)', code: 'ARKA-BP-002 · chest_hatch_open',
        mat: '다크 티타늄 내피 0.20 m + 세라믹 외피 · 도금 림 0.24 m',
        note: 'slide_axis [±1, 0, 0] · 스트로크 1.06 m(흉부 본 로컬)×1.105 = 1.1713 m/매 · 간섭 0(0/25/50/75/100 % 최소 간격 15.5/35.6/43.7/73.1/334.5 mm). 해치를 열면 기체가 정비 자세(직립)로 돌아가 콕핏이 개구부와 정렬한다.'
      },
      rails: {
        label: '유압 레일', title: '유압 슬라이드 레일 — 2단', code: 'ARKA-BP-002 · hydraulic_rails',
        mat: '강재 빔 · 크롬 마모 스트립 · 청동 실린더 · 크롬 피스톤 로드',
        note: 'y 15.58 m(상단) / 14.34 m(하단) · z 0.64 m — 로컬 y 14.10 / 12.98 × 1.105. 레일은 해치 개구부 안쪽에만 자리한다.'
      },
      cockpit: {
        label: '콕핏', title: '2인승 콕핏 v3 — 별의 기사 1.78 m(y 14.2 m) + 별의 신부 1.65 m(y 15.9 m · X=0.000 m)', code: 'ARKA-BP-002 · GS21_Interior_v4 (21.0 m 실측 내부 세트)',
        mat: 'F1 반좌식 좌석(등받이 28°) · 6점 하네스 · 사이드 스틱 · 페달 접지 · 파티마 포드 · HUD 홀로 콘솔 · 동력 버스바',
        note: '해치 개방(open > 0.02) 또는 몸체 파츠를 끄면 표시 · 기사 반좌식 y 14.2 m(고관절 117.5° · 무릎 108° — v4.1 하체) · 신부 포드 y 15.9 m 정중앙(X=0.000 m) · 둘 다 +Z 정면 · 관통 정점 0. 복부 단전 별에너지 코어(Ø 1.92 m)는 몸체를 끄면 드러난다.'
      },
      sword: {
        label: '대검', title: '대검 v4.1 — 오른손 HandKit v2.4-cowl 파지(고정)', code: '1호기 v4.1 대검 9.50 m · sword_socket 재결합',
        mat: '은빛 강철 칼날 · 샴페인 골드 가드/그립 · 145,570 tri',
        note: 'wrist_socket_R 아래로 재결합(전완–손잡이 75° · 블레이드 롤 +10°) → Idle t=0에서 검↔손·커프·몸체 삼각형 교차 0, 손↔검 최근접 8.0 mm. 검은 오른손에 고정되어 분해 시에도 손에서 이탈하지 않는다.'
      },
      halo: {
        label: '광배', title: '천문 광배 v4.1 — 2단계(기본 1겹 ↔ 각성 6겹 + 십자 브릿지)', code: 'ARKA-BP-001 · GS_V4_Halo',
        mat: '샴페인 골드 PBR 메탈(metal 0.95 · rough 0.21 · emissive 0.95) · 오라 0.14',
        note: '중심 (0, 18.288, −1.967) · R 2.674 m · 배면보다 0.2 m 뒤(실루엣 가림 0) · idle = Halo_Ring_00(바깥 1겹) / 각성 = Halo_Ring_01~05 + Halo_Bridge_Cross(간격 0.08 s · 전개 0.85 s · 0.86→1.0). 「✧ 광배 각성」으로 전환.'
      },
      veil: {
        label: '실크 베일', title: '2톤 실크 날개천 — 5겹 오간자 페탈 (21.0 m 비례 ×1.105)', code: 'ARKA-BP-001 · veil',
        mat: '바깥 펄 아이보리 / 안쪽 허니골드 · 오간자 셰이더(transmission 0)',
        note: '어깨 부착 y 17.79 m(16.1 × 1.105) · Verlet 1회 정착 + 실시간 바람 셰이더 · 4항 프레넬 광택 · 직조 마이크로 위브 · 알파 상한 0.84.'
      }
    },
    selene: {
      shell: {
        label: '몸체', title: '몸체 · 외피 (정본 2호기 v4.3)', code: 'ARKA-BP-011 · 2호기 〈백은의 새벽〉',
        mat: '펄 화이트 도자기 + 플래티넘 실버 · 아이스 블루 세선 상감(3072²) · 클리어코트 0.35 · 얼굴 클린 진주 도자기',
        note: '전고 18.5 m · 145,000 tri(해치 절단본 165,880 tri · 16 primitives) · 흉부 개구부 x ±0.945 · y 12.02~14.78 m. v4.3 압축 8.25 MiB.'
      },
      hatch: {
        label: '흉부 해치', title: '흉부 해치 — 좌우 2분할 슬라이드 (1안)', code: 'ARKA-BP-012 · chest_hatch_open',
        mat: '다크 티타늄 내피 0.18 m + 세라믹 외피 · 도금 림 0.02 m',
        note: 'slide_axis [±1, 0, 0] · 스트로크 1.06 m/매 · 0 % 이음매 Δpos 0 · 닫힘 면적 Δ0.000000 m². 열면 유압 레일·2인승 콕핏·앰버 홀로그램 링이 드러난다.'
      },
      rails: {
        label: '유압 레일', title: '유압 슬라이드 레일 — 2단', code: 'ARKA-BP-012 · hydraulic_rails',
        mat: '강재 빔 · 크롬 마모 스트립 · 청동 실린더 · 크롬 피스톤 로드',
        note: 'y 13.84 m(상단) / 12.72 m(하단) · 해치 개구부 안쪽 2단 레일 · 압축본에서도 노드 extras 보존.'
      },
      cockpit: {
        label: '콕핏', title: '2인승 콕핏 — 별의 기사 1.78 m + 별의 신부 1.65 m', code: 'ARKA-BP-012 · cockpit_interior',
        mat: '타이타늄 챔버 · 건메탈 프레임 · 퀼팅 시트 · 앰버 홀로그램 링 r 0.40 m',
        note: '해치 개방(open > 0.02)에서 표시 · 해치 절단본에 내장된 2인승 콕핏(별도 v2 GLB 없음 · 툴 기본 절차 챔버 · 정직 기록).'
      },
      sword: {
        label: '장창', title: '새벽의 장창 — 오른손 소켓 · yaw −14°', code: '2호기 v4.3 · 04-lance.png 실측 절차 3D 대체본',
        mat: '브러시드 실버 블레이드 · 샴페인 칼라/가드 · 실버블루 샤프트 · 17.9 m',
        note: '소켓 (x −4.02, z 1.62) · yaw −14° · TRELLIS.2 미추출로 원화 실측 치수 절차 3D 대체본(정직 기록).'
      },
      halo: {
        label: '광배', title: '초승달 천문 광배 — 압출 초승달 + 천문 링 6겹 · 72눈금', code: 'ARKA-BP-011 · halo',
        mat: '실버 크레센트(clearcoat 0.35) · 문실버 천문 도식(가산 0.34) · 4각 별빛 피니얼 5 · 오라 0.14',
        note: '중심 (0, 11.30, −1.35) · 초승달+천문판+별 5 압출(47,986 tri) · 동심 링 6겹·72눈금·진주 48 · 별 피니얼 5.'
      },
      veil: {
        label: '실크 베일', title: '2톤 은청 실크 베일 — 7겹 오간자 페탈', code: 'ARKA-BP-011 · veil',
        mat: '바깥 펄 화이트→아이스 블루 / 안쪽 빛청 역광 · 오간자 셰이더(transmission 0) · 아이스 헴 자수',
        note: '씬 절차 7페탈(9,016 tris) · 베일은 GLB에 없음(1호기와 동일한 절차 씬 방식) · 바람 셰이더 + uReveal.'
      }
    }
  };

  /* ══════════════════════════════════════════════════════════════════════════
   * 1. 상태
   * ══════════════════════════════════════════════════════════════════════════ */
  var renderer = null, canvas = null, inited = false;
  var hScene = null, hCam = null, keyLight = null, ambLight = null;
  var ENV = { aurelion: null, selene: null };
  var backdropLoader = null, fileLoader = null;
  var GLOW_TEX = null;

  var S = {
    active: false, bay: null, time: 0, frames: 0,
    view: { theta: 0.44, pitch: 0.075, dist: 45, tx: 0, ty: 10.6, tz: 0 },
    goal: { theta: 0.44, pitch: 0.075, dist: 45, tx: 0, ty: 10.6, tz: 0 }
  };

  function newBay(id) {
    return {
      id: id, built: false, ready: false, loading: false, loadError: null, loadPct: 0,
      prewarmStep: 4, partsLoaded: false,
      explode: 0, explodeTarget: 0, hatch: 0, hatchTarget: 0, hatchManual: null,
      seq: { playing: false, t: 0, dur: PAR[id].seqDur, paused: false },
      parts: { shell: true, hatch: true, rails: true, cockpit: true, sword: true, halo: true, veil: true },
      selected: null, backdrop: id === 'aurelion' ? 'hangar' : 'dock',
      root: null, arch: null,
      /* 모델 */
      gBody: null, gSword: null, gHalo: null, gVeil: null, gVeilInner: null,
      gCockpitV2: null, ckFlanges: null, ckHolos: [], ckGyros: [], v1CockpitMeshes: [], v2MergedMeshes: 0, v2RawMeshes: 0,
      nodes: { shell: null, doorL: null, doorR: null, rails: null, cockpit: null, doorLBase: null, doorRBase: null },
      /* 1호기 v4.1 통합 마스터(21.0 m) — shellNodes = shell 부속(양손·커프) · 2단계 광배 · 코어 · 자세 */
      master: null, shellNodes: [], haloRings: [], haloStage: 'idle', haloT0: 0, poseW: 1, poseApplied: -1,
      mixer: null, idleAction: null, chestDelta: null, gyros: [],
      pickables: [], partMats: {},
      haloMats: [], veilMats: [], aura: null, auraBaseOpacity: 0.14, auraHi: 0,
      cockpitGlow: null, dockFlash: null,
      bodyGltf: null, swordGltf: null, cockpitGltf: null,
      /* 건축 */
      arms: [], mist: [], beamMats: [], dust: null, water: null, waterMat: null,
      snow: null, snowState: { snow: 0, stardust: 0, drift: 0.25, fall: 0.8 },
      backdropMesh: null, backdropMat: null, backdropTex: {}, backdropFit: null,
      reflection: null, reflHidden: [], reflCam: null, reflFrame: 0,
      envMap: null
    };
  }
  var B = { aurelion: newBay('aurelion'), selene: newBay('selene') };

  var el = {};
  function $(s) { return document.querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { t = clamp01(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOut(t) { t = clamp01(t); return 1 - Math.pow(1 - t, 3); }
  function sstep(a, b, x) { var t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function lin(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function V3(x, y, z) { return new THREE.Vector3(x, y, z); }
  function curBay() { return S.bay ? B[S.bay] : B.aurelion; }

  /* ══════════════════════════════════════════════════════════════════════════
   * 2. 텍스처 · 환경맵 (PMREM 스튜디오 2종 · 실광원 2 + 환경맵 1 = 성단과 같은 예산)
   * ══════════════════════════════════════════════════════════════════════════ */
  function canvasTex(w, h, draw, opts) {
    opts = opts || {};
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.anisotropy = opts.aniso || 4;
    if (opts.srgb) t.encoding = THREE.sRGBEncoding;
    if (opts.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
    return t;
  }

  function makeConcreteTexture(base, seam, seed, warm) {
    return canvasTex(1024, 1024, function (g, W, H) {
      var rnd = mulberry32(seed || 7);
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      /* 큰 얼룩·물때 */
      for (var i = 0; i < 90; i++) {
        var x = rnd() * W, y = rnd() * H, r = 30 + rnd() * 150;
        var rg = g.createRadialGradient(x, y, 0, x, y, r);
        var dark = rnd() < 0.55;
        rg.addColorStop(0, dark ? 'rgba(0,0,0,0.10)' : (warm ? 'rgba(255,232,196,0.05)' : 'rgba(210,230,255,0.06)'));
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      /* 세로 줄눈(거푸집 패널) */
      for (var px = 0; px <= W; px += 128) {
        g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(px - 2, 0, 4, H);
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(px + 2, 0, 2, H);
      }
      /* 가로 밴드 */
      for (var py = 0; py <= H; py += 256) {
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, py - 2, W, 4);
        g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, py + 2, W, 2);
      }
      /* 미세 노이즈·세로 흘림 */
      for (var k = 0; k < 5200; k++) {
        var nx = rnd() * W, ny = rnd() * H;
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(nx, ny, 1 + rnd() * 2, 1 + rnd() * 2);
      }
      for (var d = 0; d < 46; d++) {
        var dx = Math.floor(rnd() * 8) * 128 + 6 + rnd() * 20, dy = rnd() * H, dl = 60 + rnd() * 200;
        var lg = g.createLinearGradient(0, dy, 0, dy + dl);
        lg.addColorStop(0, 'rgba(0,0,0,0.16)'); lg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = lg; g.fillRect(dx, dy, 2 + rnd() * 5, dl);
      }
      /* seam 강조 */
      g.strokeStyle = seam || 'rgba(0,0,0,0.6)'; g.lineWidth = 2;
      g.strokeRect(1, 1, W - 2, H - 2);
    }, { srgb: true, repeat: [1, 1], aniso: 8 });
  }

  function makeMarbleTexture(seed) {
    return canvasTex(1024, 1024, function (g, W, H) {
      var rnd = mulberry32(seed || 91);
      var bg = g.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#cfdbe6'); bg.addColorStop(0.45, '#b9c8d7'); bg.addColorStop(1, '#9fb2c4');
      g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* 대리석 세맥(빙하 은맥) */
      for (var v = 0; v < 46; v++) {
        g.beginPath();
        var x = rnd() * W, y = rnd() * H;
        g.moveTo(x, y);
        var ang = rnd() * Math.PI * 2;
        for (var s = 0; s < 14; s++) {
          ang += (rnd() - 0.5) * 0.9;
          x += Math.cos(ang) * (24 + rnd() * 46); y += Math.sin(ang) * (18 + rnd() * 34);
          g.lineTo(x, y);
        }
        g.strokeStyle = rnd() < 0.6 ? 'rgba(255,255,255,0.20)' : 'rgba(86,110,138,0.16)';
        g.lineWidth = 0.8 + rnd() * 2.4; g.stroke();
      }
      /* 프로스트 그라디언트 얼룩 */
      for (var i = 0; i < 60; i++) {
        var cx = rnd() * W, cy = rnd() * H, r = 40 + rnd() * 160;
        var rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
        rg.addColorStop(0, rnd() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(70,96,124,0.08)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg; g.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
      /* 대형 판재 이음매 */
      for (var px = 0; px <= W; px += 256) {
        g.fillStyle = 'rgba(40,58,80,0.34)'; g.fillRect(px - 1.5, 0, 3, H);
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(px + 1.5, 0, 1.5, H);
      }
      for (var py = 0; py <= H; py += 512) {
        g.fillStyle = 'rgba(40,58,80,0.28)'; g.fillRect(0, py - 1.5, W, 3);
      }
      /* 미세 결정 노이즈 */
      for (var k = 0; k < 3600; k++) {
        g.fillStyle = 'rgba(' + (rnd() < 0.5 ? '255,255,255' : '40,60,90') + ',' + (rnd() * 0.05).toFixed(3) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 2, 1 + rnd() * 2);
      }
    }, { srgb: true, repeat: [1, 1], aniso: 8 });
  }

  function glowTexture() {
    if (GLOW_TEX) return GLOW_TEX;
    GLOW_TEX = canvasTex(256, 256, function (g) {
      var rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      rg.addColorStop(0.0, 'rgba(255,255,255,1)'); rg.addColorStop(0.12, 'rgba(255,255,255,.82)');
      rg.addColorStop(0.30, 'rgba(255,255,255,.32)'); rg.addColorStop(0.56, 'rgba(255,255,255,.10)');
      rg.addColorStop(0.82, 'rgba(255,255,255,.02)'); rg.addColorStop(1.0, 'rgba(255,255,255,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
    });
    return GLOW_TEX;
  }
  function makeGlowSprite(hex, scale, opacity) {
    var m = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(hex), transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    var s = new THREE.Sprite(m); s.scale.set(scale, scale, 1); return s;
  }
  function radialDustTexture(warm) {
    return canvasTex(64, 64, function (g) {
      var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0.0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.22, warm ? 'rgba(255,246,226,.82)' : 'rgba(226,240,255,.82)');
      rg.addColorStop(0.50, warm ? 'rgba(255,236,200,.26)' : 'rgba(206,228,255,.26)');
      rg.addColorStop(0.80, warm ? 'rgba(255,230,190,.05)' : 'rgba(200,224,255,.05)');
      rg.addColorStop(1.0, 'rgba(255,230,190,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    });
  }
  function softMistTexture() {
    return canvasTex(256, 256, function (g) {
      var rnd = mulberry32(5150);
      g.clearRect(0, 0, 256, 256);
      for (var i = 0; i < 40; i++) {
        var x = 40 + rnd() * 176, y = 40 + rnd() * 176, r = 24 + rnd() * 60;
        var rg = g.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, 'rgba(255,255,255,0.11)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      /* 원형 페이드 */
      var mask = g.createRadialGradient(128, 128, 30, 128, 128, 128);
      mask.addColorStop(0, 'rgba(0,0,0,0)'); mask.addColorStop(1, 'rgba(0,0,0,0.95)');
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = mask; g.fillRect(0, 0, 256, 256);
      g.globalCompositeOperation = 'source-over';
    });
  }

  function buildStudioEnv(kind) {
    var s = new THREE.Scene();
    var geo = new THREE.BoxGeometry(1, 1, 1);
    function add(hex, pos, scale, inten) {
      var col = new THREE.Color(hex).multiplyScalar(inten);
      var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(pos[0], pos[1], pos[2]); m.scale.set(scale[0], scale[1], scale[2]); s.add(m); return m;
    }
    var warm = kind === 'aurelion';
    var roomCol = warm ? new THREE.Color(0.030, 0.026, 0.020) : new THREE.Color(0.022, 0.030, 0.044);
    s.add(new THREE.Mesh(new THREE.BoxGeometry(60, 60, 60), new THREE.MeshBasicMaterial({ color: roomCol, side: THREE.BackSide })));
    if (warm) {
      add(0xfff0d6, [0, 16, 0], [30, 0.4, 30], 1.35);      // top warm skylight softbox
      add(0xffd39a, [-17, 5, 4], [0.4, 20, 20], 0.70);     // left warm
      add(0xffe2b6, [17, 5, 4], [0.4, 20, 20], 1.02);      // right warm
      add(0xffffff, [0, 8, 19], [30, 22, 0.4], 0.22);
      add(0xffe0b0, [0, 8, -19], [30, 22, 0.4], 1.15);     // back rim warm
      add(0x3a3128, [0, -9, 0], [34, 0.4, 34], 0.30);
    } else {
      add(0xe6f2ff, [0, 16, 0], [30, 0.4, 30], 0.72);      // top cold slit softbox
      add(0xbfd8ff, [-17, 5, 4], [0.4, 20, 20], 0.48);     // left ice
      add(0xd8e8ff, [17, 5, 4], [0.4, 20, 20], 0.46);      // right ice
      add(0xffffff, [0, 8, 19], [30, 22, 0.4], 0.14);
      add(0xa8c8f0, [0, 8, -19], [30, 22, 0.4], 0.56);     // back cool rim
      add(0x223244, [0, -9, 0], [34, 0.4, 34], 0.20);
    }
    var pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    var rt = pm.fromScene(s, 0.035);
    pm.dispose();
    return rt.texture;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 3. 셰이더 — 광선 · 수면 · 실크 · 오라 · 배경
   * ══════════════════════════════════════════════════════════════════════════ */
  /* 3.1 사일로 원형 천창 황금빛 사선 빔 (God-rays) */
  var GODSHAFT_VS = [
    'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
    'void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
  ].join('\n');
  var GODSHAFT_FS = [
    'uniform vec3 uColor; uniform float uOpacity, uTime;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float rim = pow(abs(dot(N, V)), 1.30);',
    '  float along = smoothstep(0.0, 0.16, vUv.y) * (0.42 + 0.58 * smoothstep(0.10, 1.0, vUv.y));',
    '  float s1 = 0.74 + 0.26 * sin(vUv.x * 46.0 + uTime * 0.30);',
    '  float s2 = 0.82 + 0.18 * sin(vUv.x * 17.0 - uTime * 0.18 + 1.7);',
    '  float a = uOpacity * rim * along * s1 * s2;',
    '  gl_FragColor = vec4(uColor * a, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 3.2 수면 도크 — 얇은 슬릿 천창 차가운 달빛 볼류메트릭 빔 */
  var SLIT_FS = [
    'uniform vec3 uColor; uniform float uOpacity, uTime;',
    'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
    'void main(){',
    '  vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);',
    '  float rim = pow(abs(dot(N, V)), 1.25);',
    '  float along = smoothstep(0.0, 0.12, vUv.y) * (0.30 + 0.70 * smoothstep(0.05, 1.0, vUv.y));',
    '  float streak = 0.70 + 0.30 * sin(vUv.x * 64.0 + uTime * 0.22) * sin(vUv.x * 23.0 - uTime * 0.14);',
    '  float a = uOpacity * rim * along * streak;',
    '  gl_FragColor = vec4(uColor * a, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 3.3 슬레이트 거울 수면 — 순수 Fresnel + 저비용 평면 반사 RT(384×216 · 3프레임 주기) */
  var WATER_VS = [
    'uniform mat4 uTexMatrix;',
    'varying vec4 vRefl; varying vec3 vW;',
    'void main(){',
    '  vec4 wp = modelMatrix * vec4(position, 1.0);',
    '  vW = wp.xyz;',
    '  vRefl = uTexMatrix * wp;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');
  /* 3.3b 동심원 파문 청크 — immersion/diurnal_weather.js RIPPLE_GLSL 과 동일 (uRippleIntensity 0 이면 기존 수면과 정확히 동일) */
  var RIPPLE_GLSL_LIVE = [
    'uniform float uRippleIntensity;',
    'uniform float uRippleTime;',
    'uniform vec3 uRippleColor;',
    'float arkaRippleLayer(vec2 p, float t, float cellScale, float seed) {',
    '  vec2 q = p * cellScale + vec2(seed * 3.7, seed * 1.9);',
    '  vec2 cell = floor(q);',
    '  vec2 f = fract(q) - 0.5;',
    '  float h = fract(sin(dot(cell, vec2(127.1, 311.7)) + seed * 17.0) * 43758.5453);',
    '  float h2 = fract(sin(dot(cell, vec2(269.5, 183.3)) + seed * 41.0) * 24634.6345);',
    '  float rate = 0.20 + 0.22 * h;',
    '  float phase = fract(t * rate + h);',
    '  vec2 c = (vec2(h2, fract(h * 7.13)) - 0.5) * 0.55;',
    '  float d = length(f - c);',
    '  float r = phase * 0.46;',
    '  float w = 0.034 + 0.022 * (1.0 - phase);',
    '  float x = (d - r) / w;',
    '  float ring = sin((d - r) * 95.0) * exp(-x * x);',
    '  float env = (1.0 - phase) * smoothstep(0.0, 0.06, phase);',
    '  return ring * env;',
    '}',
    'float arkaWaterHeight(vec2 p, float t, float intensity) {',
    '  float h = arkaRippleLayer(p, t, 0.17, 1.0) * 0.65',
    '          + arkaRippleLayer(p, t * 1.17 + 5.0, 0.27, 3.0) * 0.45;',
    '  return h * intensity;',
    '}',
    'vec3 arkaWaterNormal(vec2 p, float t, float intensity) {',
    '  float e = 0.045;',
    '  float hL = arkaWaterHeight(p - vec2(e, 0.0), t, intensity);',
    '  float hR = arkaWaterHeight(p + vec2(e, 0.0), t, intensity);',
    '  float hD = arkaWaterHeight(p - vec2(0.0, e), t, intensity);',
    '  float hU = arkaWaterHeight(p + vec2(0.0, e), t, intensity);',
    '  return normalize(vec3((hL - hR) * 9.0, 1.0, (hD - hU) * 9.0));',
    '}'
  ].join('\n');
  var WATER_FS = [
    'uniform sampler2D uRefl; uniform float uTime, uFresnel, uDistort;',
    'uniform vec3 uDeep, uTint, uSky;',
    'varying vec4 vRefl; varying vec3 vW;',
    RIPPLE_GLSL_LIVE,
    'float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);',
    '  return mix(mix(h21(i), h21(i+vec2(1.0,0.0)), f.x), mix(h21(i+vec2(0.0,1.0)), h21(i+vec2(1.0,1.0)), f.x), f.y); }',
    'void main(){',
    '  vec2 p = vW.xz; float t = uTime;',
    '  vec2 rip = vec2(0.0);',
    '  rip += vec2(sin(p.y * 0.85 + t * 0.70), cos(p.x * 0.72 + t * 0.55)) * 0.50;',
    '  rip += vec2(sin(p.y * 2.3 - t * 1.15 + p.x * 0.35), sin(p.x * 2.05 + t * 0.95 + p.y * 0.2)) * 0.26;',
    '  rip += (vec2(vnoise(p * 1.35 + vec2(t * 0.14, 0.0)), vnoise(p * 1.35 + vec2(7.3, t * 0.11))) - 0.5) * 0.85;',
    '  vec3 rn = vec3(0.0, 1.0, 0.0); float rgh = 0.0;',
    '  if (uRippleIntensity > 0.001) { rn = arkaWaterNormal(p, uRippleTime, uRippleIntensity); rgh = arkaWaterHeight(p, uRippleTime, uRippleIntensity); }',
    '  vec2 uv = vRefl.xy / max(vRefl.w, 1e-4);',
    '  uv += (rip + vec2(rn.x, rn.z) * 0.9) * vec2(0.008, 0.022) * uDistort;',
    '  uv = clamp(uv, vec2(0.002), vec2(0.998));',
    '  vec3 refl = texture2D(uRefl, uv).rgb;',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  vec3 N = normalize(vec3(rip.x * 0.055 + rn.x * 0.32, 1.0, rip.y * 0.055 + rn.z * 0.32));',
    '  float ndv = clamp(dot(N, V), 0.0, 1.0);',
    '  float fres = mix(0.16, 0.94, pow(1.0 - ndv, 3.1)) * uFresnel;',
    '  float glint = pow(max(0.0, sin(p.y * 2.7 + t * 1.35) * sin(p.x * 2.3 - t * 1.05)), 26.0) * 0.40;',
    '  vec3 col = mix(uDeep, refl * uTint + uSky * 0.06, clamp(fres, 0.0, 1.0));',
    '  col += uSky * glint;',
    '  col += uRippleColor * max(rgh, 0.0) * 0.16;',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 3.4 배경 원화 스크린 (사일로 후면 곡면 창) — 기존 4종 배경 기능 보존 */
  var BACKDROP_VS = [
    'varying vec2 vUv;',
    'void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var BACKDROP_FS = [
    'uniform sampler2D uMap; uniform vec3 uTint; uniform float uShift, uArt, uBlur, uArtAspect, uScreenAspect;',
    'varying vec2 vUv;',
    'void main(){',
    '  vec3 c;',
    '  if (uArt > 0.5) {',
    '    /* MUSE 원화 배경 — cover 크롭 + 소프트 DOF 블러 + 눌린 밝기 */',
    '    vec2 uv = vUv;',
    '    if (uScreenAspect > uArtAspect) { uv.y = 0.5 + (uv.y - 0.5) * (uArtAspect / uScreenAspect); }',
    '    else { uv.x = 0.5 + (uv.x - 0.5) * (uScreenAspect / uArtAspect); }',
    '    uv = clamp(vec2(uv.x + uShift, uv.y), 0.002, 0.998);',
    '    vec2 px = vec2(0.0014 + 0.0028 * uBlur, 0.0014 + 0.0028 * uBlur);',
    '    c  = texture2D(uMap, uv).rgb * 0.28;',
    '    c += texture2D(uMap, uv + vec2(px.x, 0.0)).rgb * 0.12;',
    '    c += texture2D(uMap, uv - vec2(px.x, 0.0)).rgb * 0.12;',
    '    c += texture2D(uMap, uv + vec2(0.0, px.y)).rgb * 0.12;',
    '    c += texture2D(uMap, uv - vec2(0.0, px.y)).rgb * 0.12;',
    '    c += texture2D(uMap, uv + px * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv - px * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv + vec2(px.x, -px.y) * 0.72).rgb * 0.06;',
    '    c += texture2D(uMap, uv + vec2(-px.x, px.y) * 0.72).rgb * 0.06;',
    '    c *= uTint;',
    '  } else {',
    '    /* 기본 — 어두운 사일로 역광 + 은은한 골드 림라이트 + 성진 */',
    '    vec2 p = vUv - vec2(0.5, 0.46);',
    '    float r = length(p * vec2(1.0, 1.25));',
    '    vec3 d0 = vec3(0.006, 0.009, 0.020);',
    '    vec3 d1 = vec3(0.048, 0.038, 0.024);',
    '    c = mix(d1, d0, smoothstep(0.04, 0.58, r));',
    '    float sp = 0.0;',
    '    {',
    '      vec2 gp = vUv * vec2(190.0, 110.0);',
    '      vec2 cell = floor(gp);',
    '      vec2 f = fract(gp) - 0.5;',
    '      float h1 = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);',
    '      float h2 = fract(sin(dot(cell, vec2(39.346, 11.135))) * 24634.6345);',
    '      float h3 = fract(sin(dot(cell, vec2(73.156, 52.235))) * 15423.1234);',
    '      vec2 off = (vec2(h2, h3) - 0.5) * 0.55;',
    '      float dd = length(f - off);',
    '      float tw = 0.55 + 0.45 * sin(h2 * 41.0);',
    '      sp = smoothstep(0.15, 0.02, dd) * step(0.88, h1) * tw;',
    '    }',
    '    c += vec3(0.92, 0.84, 0.62) * sp * 0.42 * smoothstep(0.05, 0.55, r);',
    '    float rim = exp(-pow((vUv.y - 0.34) / 0.05, 2.0)) * exp(-pow(p.x / 0.38, 2.0));',
    '    c += vec3(0.34, 0.24, 0.12) * rim * 0.32;',
    '    c *= 0.84;',
    '  }',
    '  float vg = smoothstep(0.74, 0.28, length(vUv - 0.5));',
    '  c *= mix(0.16, 1.0, vg);',
    '  float mx = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);',
    '  float my = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);',
    '  gl_FragColor = vec4(c, mx * my);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 3.5 2톤 실크 — 1호기(펄 아이보리/허니골드) · 2호기(펄 화이트→아이스 블루/빛청) 공용 버텍스 + 전용 프래그먼트 */
  var SILK_VS = [
    'uniform float uTime, uWindAmp, uPhase;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vUv;',
    'void main(){',
    '  vUv = uv;',
    '  vec3 p = position;',
    '  float freeW = smoothstep(0.015, 0.55, uv.y);',
    '  float ph = uv.y * 5.2 + uv.x * 3.1 + uPhase;',
    '  p.z += sin(uTime * 0.85 + ph) * 0.16 * freeW * uWindAmp;',
    '  p.x += sin(uTime * 0.58 + ph * 1.37) * 0.11 * freeW * uWindAmp;',
    '  p.y += cos(uTime * 0.72 + ph) * 0.06 * freeW * uWindAmp;',
    '  vN = normalize(mat3(modelMatrix) * normal);',
    '  vec4 wp = modelMatrix * vec4(p, 1.0);',
    '  vW = wp.xyz;',
    '  gl_Position = projectionMatrix * viewMatrix * wp;',
    '}'
  ].join('\n');

  var SILK_FS_AUR = [
    'uniform vec3 oBase, oEdge, oSheen, oBack, iBase, iEdge, iSheen, iBack;',
    'uniform float uOpacity, uOpacityFacing, uReveal, uHi;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vUv;',
    'void main(){',
    '  bool front = gl_FrontFacing;',
    '  vec3 N = normalize(vN); if (!front) N = -N;',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);',
    '  float fres = pow(1.0 - ndv, 1.8);',
    '  vec3 uBase = front ? oBase : iBase;',
    '  vec3 uEdge = front ? oEdge : iEdge;',
    '  vec3 uSheen = front ? oSheen : iSheen;',
    '  vec3 uBack = front ? oBack : iBack;',
    '  vec3 L1 = normalize(vec3(-0.44, 0.70, 0.56));',
    '  vec3 L2 = normalize(vec3( 0.52, 0.52, -0.68));',
    '  vec3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);',
    '  float s1 = pow(max(dot(N, H1), 0.0), 48.0);',
    '  float s2 = pow(max(dot(N, H2), 0.0), 22.0);',
    '  float back = pow(max(dot(-N, L1), 0.0), 1.4);',
    '  float wx = sin(vUv.x * 260.0 + vUv.y * 46.0);',
    '  float wy = sin(vUv.y * 520.0);',
    '  float weave = 0.5 + 0.5 * wx * wy;',
    '  float floaty = 0.5 + 0.5 * sin(vUv.y * 11.0 + vUv.x * 2.0);',
    '  vec3 L3 = normalize(vec3(-0.62, 0.72, 0.30));',
    '  vec3 c1 = uBase * (0.64 + 0.22 * ndv) * (0.46 + 0.66 * (0.5 + 0.5 * dot(N, L3))) * (0.93 + 0.07 * weave);',
    '  vec3 c2 = uEdge * fres * 0.95;',
    '  vec3 c3 = uSheen * (s1 * 0.80 + s2 * 0.36) * (0.72 + 0.50 * weave);',
    '  vec3 c4 = uBack * back * 0.48;',
    '  vec3 col = c1 + c2 + c3 + c4;',
    '  col += uSheen * uHi * (0.16 + 0.55 * fres);',
    '  float du = abs(vUv.x - 0.5);',
    '  float thread = smoothstep(0.470, 0.487, du) * (1.0 - smoothstep(0.491, 0.498, du));',
    '  col += uSheen * thread * (0.18 + 0.82 * fres) * 0.44;',
    '  float eu = smoothstep(0.0, 0.17, vUv.x) * smoothstep(1.0, 0.83, vUv.x);',
    '  float ev = smoothstep(0.0, 0.06, vUv.y) * pow(smoothstep(1.0, 0.40, vUv.y), 0.80);',
    '  float sheer = mix(uOpacityFacing, uOpacityFacing * 0.52, smoothstep(0.22, 0.92, vUv.y) * 0.72);',
    '  float rev = clamp(uReveal * 1.30 - vUv.y * 0.62, 0.0, 1.0);',
    '  float alpha = uOpacity * sheer * mix(1.0, 1.5, fres) * eu * ev * (0.90 + 0.10 * weave + 0.04 * floaty) * rev;',
    '  alpha = clamp(alpha, 0.0, 0.84);',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 2호기 v4.3 은청 2톤 오간자 + 아이스 헴 자수(UV 셰이더) — assembly.html SILK_FS 이식 */
  var SILK_FS_SEL = [
    'uniform vec3 uPearl, uIceA, uIceB, uThread;',
    'uniform float uOpacity, uReveal, uHi;',
    'varying vec3 vN; varying vec3 vW; varying vec2 vUv;',
    'void main(){',
    '  bool front = gl_FrontFacing;',
    '  vec3 N = normalize(vN); if (!front) N = -N;',
    '  vec3 V = normalize(cameraPosition - vW);',
    '  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);',
    '  float fres = pow(1.0 - ndv, 1.7);',
    '  vec3 L1 = normalize(vec3(-0.44, 0.70, 0.56));',
    '  vec3 L2 = normalize(vec3( 0.52, 0.52, -0.68));',
    '  vec3 L3 = normalize(vec3(-0.62, 0.72, 0.30));',
    '  vec3 H1 = normalize(L1 + V), H2 = normalize(L2 + V);',
    '  float s1 = pow(max(dot(N, H1), 0.0), 34.0);',
    '  float s2 = pow(max(dot(N, H2), 0.0), 15.0);',
    '  float back = pow(max(dot(-N, L2), 0.0), 1.3);',
    '  float wx = sin(vUv.x * 240.0 + vUv.y * 40.0);',
    '  float wy = sin(vUv.y * 520.0);',
    '  float weave = 0.5 + 0.5 * wx * wy;',
    '  float fold = 0.5 + 0.5 * sin(vUv.x * 15.0 + vUv.y * 4.5);',
    '  vec3 ice = mix(uIceA, uIceB, smoothstep(0.04, 0.92, vUv.y));',
    '  vec3 baseCol;',
    '  if (front) { baseCol = mix(uPearl, ice, 0.14 + 0.50 * smoothstep(0.34, 1.0, vUv.y)); }',
    '  else { baseCol = mix(uPearl * 0.28, ice, 0.95); }',
    '  float ndl = 0.5 + 0.5 * dot(N, L3);',
    '  vec3 c1 = baseCol * (0.82 + 18.0 * 0.01 * ndv) * (0.66 + 0.40 * ndl) * (0.88 + 0.12 * fold) * (0.95 + 0.05 * weave);',
    '  vec3 c2 = mix(uPearl, ice, 0.70) * fres * 0.50;',
    '  vec3 c3 = mix(vec3(0.95, 0.975, 1.0), uThread, 0.50) * (s1 * 0.32 + s2 * 0.13) * (0.70 + 0.45 * weave);',
    '  vec3 c4 = ice * back * 0.36;',
    '  vec3 col = c1 + c2 + c3 + c4;',
    '  float du2 = abs(vUv.x - 0.5);',
    '  float thread = smoothstep(0.470, 0.486, du2) * (1.0 - smoothstep(0.490, 0.498, du2));',
    '  col += uThread * thread * (0.22 + 0.78 * fres) * 0.42;',
    '  float eu = abs(vUv.x - 0.5) * 2.0;',
    '  float vfade = 1.0 - smoothstep(0.955, 0.99, vUv.y);',
    '  float lineIn = smoothstep(0.838, 0.856, eu) * (1.0 - smoothstep(0.876, 0.890, eu)) * vfade;',
    '  float lineOut = smoothstep(0.944, 0.960, eu) * (1.0 - smoothstep(0.972, 0.988, eu)) * vfade;',
    '  float ec = (eu - 0.917) / 0.030;',
    '  float cv = abs(fract(vUv.y * 30.0) - 0.5) * 2.0;',
    '  float loz = smoothstep(1.05, 0.78, abs(ec) + cv * 1.05);',
    '  float pearl = smoothstep(0.34, 0.20, length(vec2(ec * 0.95, (fract(vUv.y * 30.0 + 0.5) - 0.5) * 2.0)));',
    '  float l1 = smoothstep(0.786, 0.796, vUv.y) - smoothstep(0.812, 0.822, vUv.y);',
    '  float l2 = smoothstep(0.858, 0.868, vUv.y) - smoothstep(0.880, 0.890, vUv.y);',
    '  float hemB = (l1 + l2) * (1.0 - smoothstep(0.80, 0.88, eu));',
    '  float em = max(max(lineIn, lineOut), max(loz, pearl) * step(0.890, eu) * step(eu, 0.944) * vfade);',
    '  em = clamp(max(em, hemB * 0.95), 0.0, 1.0);',
    '  col = mix(col, uThread * (0.68 + 0.55 * fres + 0.22 * s1), em * 0.92);',
    '  col += uThread * uHi * (0.16 + 0.50 * fres);',
    '  float eu2 = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);',
    '  float ev = smoothstep(0.0, 0.055, vUv.y) * pow(smoothstep(1.0, 0.38, vUv.y), 0.72);',
    '  float sheer = mix(0.94, 0.70, smoothstep(0.16, 0.92, vUv.y) * 0.72);',
    '  float rev = clamp(uReveal * 1.30 - vUv.y * 0.62, 0.0, 1.0);',
    '  float alpha = uOpacity * sheer * mix(1.0, 1.20, fres) * eu2 * ev * (0.93 + 0.07 * weave) * rev;',
    '  alpha = clamp(max(alpha, em * 0.95 * rev), 0.0, 0.95);',
    '  gl_FragColor = vec4(col, alpha);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* 3.6 1호기 천문 광배 소프트 오라 */
  var HALO_AURA_VS = [
    'varying vec2 vP;',
    'void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  ].join('\n');
  var HALO_AURA_FS = [
    'uniform vec3 uColor; uniform float uOpacity, uR, uSigma, uHi;',
    'varying vec2 vP;',
    'void main(){',
    '  float r = length(vP);',
    '  float ring = exp(-pow((r - uR) / uSigma, 2.0));',
    '  float outer = exp(-pow((r - uR) / (uSigma * 3.2), 2.0)) * 0.42;',
    '  float inner = exp(-pow(r / (uR * 0.92), 3.0)) * 0.30;',
    '  float a = uOpacity * (0.86 * ring + 0.50 * outer + 0.30 * inner);',
    '  vec3 c = uColor * (a + uHi * 0.16 * ring);',
    '  gl_FragColor = vec4(c, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'
  ].join('\n');

  /* ══════════════════════════════════════════════════════════════════════════
   * 4. 건축 — ① 아우렐리온 지하 원형 왕실 사일로 · ② 셀레네 빙하 대리석 수면 도크
   * ══════════════════════════════════════════════════════════════════════════ */
  var _dummy = new THREE.Object3D();
  function matAt(x, y, z, ry, sx, sy, sz) {
    var m = new THREE.Matrix4();
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry || 0, 0));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    return m;
  }
  function matLook(x, y, z, tx, ty, tz, sx, sy, sz) {
    _dummy.position.set(x, y, z); _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    _dummy.lookAt(tx, ty, tz); _dummy.updateMatrix();
    return _dummy.matrix.clone();
  }
  function makeInstanced(parent, geo, mat, mats) {
    var im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (var i = 0; i < mats.length; i++) im.setMatrixAt(i, mats[i]);
    im.instanceMatrix.needsUpdate = true;
    parent.add(im); return im;
  }
  function beamBetween(parent, p1, p2, radius, mat, radial) {
    var dir = new THREE.Vector3().subVectors(p2, p1);
    var len = dir.length(); if (len < 1e-4) return null;
    var geo = new THREE.CylinderGeometry(radius, radius, len, radial || 6, 1, false);
    var m = new THREE.Mesh(geo, mat);
    m.position.copy(p1).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    parent.add(m); return m;
  }

  /* ── 4.1 아우렐리온 · 지하 원형 왕실 사일로 (R 46 m · H 44 m · 2단 캣워크 · 원형 천창) ── */
  function buildSilo(b) {
    var g = new THREE.Group(); g.name = 'silo_bay';
    b.arch = g; hScene.add(g);

    var R = 46, H = 29, FY = -0.9;
    var concreteTex = makeConcreteTexture('#57534c', 'rgba(0,0,0,0.6)', 20270102, true);
    concreteTex.repeat.set(8, 2);
    var floorTex = makeConcreteTexture('#2b2a27', 'rgba(0,0,0,0.7)', 771, true);
    floorTex.repeat.set(10, 10);

    var wallMat = new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xd9d2c4, metalness: 0.14, roughness: 0.82, envMapIntensity: 0.30, side: THREE.BackSide });
    var wallPanelMat = new THREE.MeshStandardMaterial({ color: lin('#1e1c19'), metalness: 0.35, roughness: 0.72, envMapIntensity: 0.30, side: THREE.DoubleSide });
    var ribMat = new THREE.MeshStandardMaterial({ color: lin('#39352f'), metalness: 0.72, roughness: 0.42, envMapIntensity: 0.62 });
    var steelMat = new THREE.MeshStandardMaterial({ color: lin('#2a2926'), metalness: 0.86, roughness: 0.40, envMapIntensity: 0.78 });
    var deckMat = new THREE.MeshStandardMaterial({ color: lin('#343331'), metalness: 0.82, roughness: 0.46, envMapIntensity: 0.72, side: THREE.DoubleSide });
    var brassMat = new THREE.MeshStandardMaterial({ color: lin('#c9a35c'), metalness: 0.96, roughness: 0.26, envMapIntensity: 1.30 });
    var platMat = new THREE.MeshStandardMaterial({ color: lin('#22252a'), metalness: 0.88, roughness: 0.32, envMapIntensity: 0.85 });
    var amberBasic = new THREE.MeshBasicMaterial({ color: 0xffd28c, toneMapped: false, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    var amberSoft = new THREE.MeshBasicMaterial({ color: 0xffc478, toneMapped: false, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false });
    var warmLamp = new THREE.MeshBasicMaterial({ color: 0xffcf8c, toneMapped: false });

    /* 바닥 콘크리트 + 중앙 유압 턴테이블 (상단 y=0) */
    var floor = new THREE.Mesh(new THREE.CircleGeometry(48, 96), new THREE.MeshStandardMaterial({ map: floorTex, color: 0xa9a49a, metalness: 0.30, roughness: 0.78, envMapIntensity: 0.35 }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = FY; g.add(floor);

    var plat = new THREE.Mesh(new THREE.CylinderGeometry(12.9, 13.9, 0.9, 72), platMat);
    plat.position.y = -0.45; g.add(plat);
    var platLip = new THREE.Mesh(new THREE.TorusGeometry(12.9, 0.12, 8, 80), brassMat);
    platLip.rotation.x = Math.PI / 2; platLip.position.y = 0.0; g.add(platLip);

    function flatRing(r0, r1, y, mat, seg) {
      var m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, seg || 96), mat);
      m.rotation.x = -Math.PI / 2; m.position.y = y; g.add(m); return m;
    }
    flatRing(10.55, 10.78, 0.016, amberBasic);
    flatRing(9.95, 10.06, 0.014, brassMat);
    flatRing(12.15, 12.28, 0.016, amberSoft);
    flatRing(8.40, 8.46, 0.014, amberSoft);
    flatRing(4.60, 4.66, 0.014, brassMat);
    flatRing(2.30, 2.34, 0.014, amberSoft);
    flatRing(13.35, 13.55, 0.016, amberSoft);

    /* 방사 눈금 36 + 턴테이블 볼트 24 */
    var tickM = [];
    for (var ti = 0; ti < 36; ti++) {
      var ta = ti / 36 * Math.PI * 2;
      tickM.push(matAt(Math.cos(ta) * 11.35, 0.02, Math.sin(ta) * 11.35, Math.PI / 2 - ta, 1, 1, 1));
    }
    makeInstanced(g, new THREE.BoxGeometry(0.09, 0.03, 0.66), amberSoft, tickM);
    var boltM = [];
    for (var bi = 0; bi < 24; bi++) {
      var ba = (bi + 0.5) / 24 * Math.PI * 2;
      boltM.push(matAt(Math.cos(ba) * 12.62, 0.0, Math.sin(ba) * 12.62, -ba, 1, 1, 1));
    }
    makeInstanced(g, new THREE.BoxGeometry(0.34, 0.05, 0.16), steelMat, boltM);

    /* 원통 벽체 (반경 46 · 높이 44) */
    var wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 96, 1, true), wallMat);
    wall.position.y = FY + H / 2; g.add(wall);

    /* 벽면 리브(필라스터) 48 + 황동 세로 트림 12 */
    var ribM = [], trimM = [], panelM = [], panelM2 = [];
    for (var i = 0; i < 48; i++) {
      var a = i / 48 * Math.PI * 2;
      var cx = Math.cos(a) * (R - 0.55), cz = Math.sin(a) * (R - 0.55);
      ribM.push(matLook(cx, FY + H / 2, cz, 0, FY + H / 2, 0, 1, 1, 1));
      var a2 = (i + 0.5) / 48 * Math.PI * 2;
      var px = Math.cos(a2) * (R - 0.32), pz = Math.sin(a2) * (R - 0.32);
      panelM.push(matLook(px, 4.3, pz, 0, 4.3, 0, 1, 1, 1));
      panelM2.push(matLook(px, 14.1, pz, 0, 14.1, 0, 1, 1, 1));
      panelM.push(matLook(px, 23.6, pz, 0, 23.6, 0, 1, 1, 1));
      if (i % 4 === 0) {
        trimM.push(matLook(Math.cos(a) * (R - 1.34), FY + H / 2 - 1.5, Math.sin(a) * (R - 1.34), 0, FY + H / 2 - 1.5, 0, 1, 1, 1));
      }
    }
    makeInstanced(g, new THREE.BoxGeometry(1.15, H - 1.6, 1.7), ribMat, ribM);
    makeInstanced(g, new THREE.BoxGeometry(0.16, 19, 0.14), brassMat, trimM);
    makeInstanced(g, new THREE.BoxGeometry(4.55, 8.2, 0.5), wallPanelMat, panelM);
    makeInstanced(g, new THREE.BoxGeometry(4.55, 7.4, 0.5), wallPanelMat, panelM2);

    /* 2단 원형 철제 정비 캣워크 (y 9.8 / 20.6) + 난간 + 작업등 */
    var LEVELS = [9.4, 18.8];
    var rIn = 36.8, rOut = R - 0.9, rRail = 37.05;
    var railTopGeo = new THREE.TorusGeometry(rRail, 0.055, 6, 112);
    var railMidGeo = new THREE.TorusGeometry(rRail, 0.035, 5, 112);
    var edgeGlowGeo = new THREE.TorusGeometry(rIn + 0.04, 0.024, 4, 112);
    var postM = [], lampM = [], bracketM = [];
    LEVELS.forEach(function (lv) {
      var deck = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 112, 1), deckMat);
      deck.rotation.x = -Math.PI / 2; deck.position.y = lv; g.add(deck);
      var fascia = new THREE.Mesh(new THREE.CylinderGeometry(rIn, rIn, 0.62, 112, 1, true), steelMat);
      fascia.position.y = lv - 0.28; g.add(fascia);
      var outerFascia = new THREE.Mesh(new THREE.CylinderGeometry(rOut, rOut, 0.5, 112, 1, true), steelMat);
      outerFascia.position.y = lv - 0.22; g.add(outerFascia);
      var rt = new THREE.Mesh(railTopGeo, brassMat); rt.rotation.x = Math.PI / 2; rt.position.y = lv + 1.08; g.add(rt);
      var rm = new THREE.Mesh(railMidGeo, steelMat); rm.rotation.x = Math.PI / 2; rm.position.y = lv + 0.58; g.add(rm);
      var eg = new THREE.Mesh(edgeGlowGeo, amberSoft); eg.rotation.x = Math.PI / 2; eg.position.y = lv + 0.012; g.add(eg);
      for (var pi = 0; pi < 84; pi++) {
        var pa = pi / 84 * Math.PI * 2;
        postM.push(matAt(Math.cos(pa) * rRail, lv + 0.55, Math.sin(pa) * rRail, 0, 1, 1, 1));
      }
      for (var li = 0; li < 48; li++) {
        var la = (li + 0.5) / 48 * Math.PI * 2;
        lampM.push(matLook(Math.cos(la) * (rIn + 0.9), lv - 0.62, Math.sin(la) * (rIn + 0.9), 0, lv - 0.62, 0, 1, 1, 1));
        if (li % 2 === 0) bracketM.push(matLook(Math.cos(la) * (rIn + 3.2), lv - 0.52, Math.sin(la) * (rIn + 3.2), 0, lv - 0.52, 0, 1, 1, 1));
      }
    });
    makeInstanced(g, new THREE.CylinderGeometry(0.035, 0.035, 1.10, 5), steelMat, postM);
    makeInstanced(g, new THREE.BoxGeometry(1.0, 0.14, 0.30), warmLamp, lampM);
    makeInstanced(g, new THREE.BoxGeometry(2.4, 0.9, 0.5), ribMat, bracketM);

    /* 원호 계단 4기 (1층→캣워크1 · 캣워크1→캣워크2) */
    var stepM = [], stepRailPts = [];
    function addArcStair(a0, a1, r, y0, y1) {
      var n = Math.max(3, Math.round((y1 - y0) / 0.30));
      var arcLen = Math.abs(a1 - a0) * r;
      var run = arcLen / n;
      for (var s = 0; s < n; s++) {
        var t = (s + 0.5) / n;
        var a = a0 + (a1 - a0) * t;
        var y = y0 + (y1 - y0) * (s + 0.5) / n;
        stepM.push(matAt(Math.cos(a) * r, y, Math.sin(a) * r, -a, 1, 1, run / 0.62));
      }
      var aa = a0 + (a1 - a0) * 0.5;
      stepRailPts.push([
        V3(Math.cos(a0) * (r + 1.35), y0 + 1.05, Math.sin(a0) * (r + 1.35)),
        V3(Math.cos(a1) * (r + 1.35), y1 + 1.05, Math.sin(a1) * (r + 1.35))
      ], [
        V3(Math.cos(a0) * (r - 1.35), y0 + 1.05, Math.sin(a0) * (r - 1.35)),
        V3(Math.cos(a1) * (r - 1.35), y1 + 1.05, Math.sin(a1) * (r - 1.35))
      ]);
    }
    addArcStair(-2.02, -2.58, 41.3, FY, 9.4);
    addArcStair(2.02, 2.58, 41.3, FY, 9.4);
    addArcStair(-1.30, -1.84, 41.3, 9.4, 18.8);
    addArcStair(1.30, 1.84, 41.3, 9.4, 18.8);
    makeInstanced(g, new THREE.BoxGeometry(2.7, 0.18, 0.62), steelMat, stepM);
    stepRailPts.forEach(function (pr) {
      beamBetween(g, pr[0], pr[1], 0.05, brassMat, 5);
    });

    /* 원형 천창 (R 13.2 · y 44) + 천창 우물 + 방사 보 12 + 하늘 디스크 */
    var ceil = new THREE.Mesh(new THREE.RingGeometry(13.2, R, 96, 1), new THREE.MeshStandardMaterial({ color: lin('#3a3732'), metalness: 0.3, roughness: 0.8, envMapIntensity: 0.25, side: THREE.DoubleSide }));
    ceil.rotation.x = Math.PI / 2; ceil.position.y = H; g.add(ceil);
    var oculusWell = new THREE.Mesh(new THREE.CylinderGeometry(13.2, 13.6, 3.0, 64, 1, true), new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xf0e6d2, metalness: 0.08, roughness: 0.8, side: THREE.DoubleSide }));
    oculusWell.position.y = H + 1.5; g.add(oculusWell);
    var oculusRim = new THREE.Mesh(new THREE.TorusGeometry(13.2, 0.62, 10, 96), new THREE.MeshStandardMaterial({ color: lin('#6b6459'), metalness: 0.55, roughness: 0.45, envMapIntensity: 0.6 }));
    oculusRim.rotation.x = Math.PI / 2; oculusRim.position.y = H + 0.1; g.add(oculusRim);
    var oculusBrass = new THREE.Mesh(new THREE.TorusGeometry(12.55, 0.12, 6, 96), brassMat);
    oculusBrass.rotation.x = Math.PI / 2; oculusBrass.position.y = H - 0.6; g.add(oculusBrass);

    var skyTex = canvasTex(256, 256, function (gg) {
      var rg = gg.createRadialGradient(128, 128, 4, 128, 128, 128);
      rg.addColorStop(0.0, '#ffffff'); rg.addColorStop(0.28, '#fff8e4'); rg.addColorStop(0.62, '#ffe7b8'); rg.addColorStop(0.90, '#f6c77c'); rg.addColorStop(1.0, '#d79c50');
      gg.fillStyle = rg; gg.fillRect(0, 0, 256, 256);
    }, { srgb: true });
    var sky = new THREE.Mesh(new THREE.CircleGeometry(13.2, 64), new THREE.MeshBasicMaterial({ map: skyTex, toneMapped: false, fog: false, side: THREE.DoubleSide }));
    sky.rotation.x = Math.PI / 2; sky.position.y = H + 3.3; g.add(sky);
    var skyGlow = makeGlowSprite('#ffe7bc', 34, 0.42); skyGlow.position.set(0, H + 1.4, -1.2); skyGlow.material.fog = false; g.add(skyGlow);

    var roofBeamM = [];
    for (var ri = 0; ri < 12; ri++) {
      var ra = ri / 12 * Math.PI * 2;
      roofBeamM.push(matLook(Math.cos(ra) * (13.2 + 16.4), H + 0.45, Math.sin(ra) * (13.2 + 16.4), 0, H + 0.45, 0, 1, 1, 1));
    }
    makeInstanced(g, new THREE.BoxGeometry(0.6, 0.8, 32.8), ribMat, roofBeamM);

    /* 천창에서 쏟아지는 황금빛 사선 빔(God-rays) — 원뿔 볼륨 셰이더 5기 */
    var godMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(1.0, 0.85, 0.60) }, uOpacity: { value: 0.062 }, uTime: { value: 0 } },
      vertexShader: GODSHAFT_VS, fragmentShader: GODSHAFT_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide
    });
    b.beamMats.push(godMat);
    var sunDir = V3(0.10, -1.0, 0.24).normalize();
    function godShaft(top, len, rTop, rBot) {
      var geo = new THREE.CylinderGeometry(rTop, rBot, len, 36, 8, true);
      geo.translate(0, -len / 2, 0);
      var m = new THREE.Mesh(geo, godMat);
      m.position.copy(top);
      m.quaternion.setFromUnitVectors(V3(0, -1, 0), sunDir);
      m.renderOrder = 6; m.frustumCulled = false; g.add(m); return m;
    }
    godShaft(V3(-0.4, H + 0.9, -2.8), 31, 8.8, 13.6);
    godShaft(V3(-6.6, H + 0.8, -4.0), 30, 2.3, 4.0);
    godShaft(V3(6.4, H + 0.8, -3.6), 30, 2.4, 4.2);

    /* 바닥 광풀 + 옅은 미스트 */
    var poolTex = canvasTex(128, 128, function (gg) {
      var rg = gg.createRadialGradient(64, 64, 2, 64, 64, 64);
      rg.addColorStop(0, 'rgba(255,236,198,0.95)'); rg.addColorStop(0.45, 'rgba(255,214,150,0.36)'); rg.addColorStop(1, 'rgba(255,200,130,0)');
      gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
    });
    var pool = new THREE.Mesh(new THREE.CircleGeometry(19, 48), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(1.2, 0.03, 2.4); pool.renderOrder = 2; g.add(pool);
    var poolOuter = new THREE.Mesh(new THREE.CircleGeometry(34, 48), new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0.075, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    poolOuter.rotation.x = -Math.PI / 2; poolOuter.position.set(1.6, FY + 0.04, 2.0); poolOuter.renderOrder = 2; g.add(poolOuter);

    var mistTex = softMistTexture();
    [[-13, 0.55, 7, 42, 0.17], [12, 0.75, 2, 36, 0.13], [0, 0.42, 14, 34, 0.12], [-8, 1.05, -10, 38, 0.12], [16, 0.9, -8, 30, 0.10]].forEach(function (mp, i) {
      var mm = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: mp[4], color: 0xffe6c4, depthWrite: false, blending: THREE.NormalBlending });
      var ms = new THREE.Mesh(new THREE.PlaneGeometry(mp[3], mp[3] * 0.8), mm);
      ms.rotation.x = -Math.PI / 2; ms.rotation.z = i * 0.7; ms.position.set(mp[0], mp[1], mp[2]); ms.renderOrder = 3;
      g.add(ms); b.mist.push({ mesh: ms, baseX: mp[0], baseZ: mp[2], ph: i * 1.7, spin: (i % 2 ? 0.012 : -0.009), baseOp: mp[4] });
    });

    /* 부유 성진 먼지 — 64×64 원형 라디얼 스프라이트(네모 픽셀 금지) */
    var dn = 420, dpos = new Float32Array(dn * 3), drnd = mulberry32(452002);
    for (var di = 0; di < dn; di++) {
      var da = drnd() * Math.PI * 2, dr = Math.sqrt(drnd()) * 43;
      dpos[di * 3] = Math.cos(da) * dr; dpos[di * 3 + 1] = 0.4 + drnd() * 38; dpos[di * 3 + 2] = Math.sin(da) * dr;
    }
    var dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    var dmat = new THREE.PointsMaterial({ color: 0xffe2b0, map: radialDustTexture(true), size: 0.11, sizeAttenuation: true, transparent: true, opacity: 0.60, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var dust = new THREE.Points(dgeo, dmat); dust.frustumCulled = false; dust.renderOrder = 4; g.add(dust); b.dust = dust;

    /* 후면 곡면 배경 스크린 (기존 배경 4종 보존 — 격납고/궁전/도시/풍경) */
    var ARC = 0.88, SCR_R = 36.2, SCR_H = 19.0, SCR_Y = 12.2;
    b.backdropMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: null }, uTint: { value: new THREE.Color(0.56, 0.51, 0.43) }, uShift: { value: 0 }, uArt: { value: 0 }, uBlur: { value: 1 },
        uArtAspect: { value: 0.8 }, uScreenAspect: { value: (SCR_R * ARC) / SCR_H }
      },
      vertexShader: BACKDROP_VS, fragmentShader: BACKDROP_FS,
      transparent: true, depthWrite: false, toneMapped: true, side: THREE.BackSide
    });
    var scr = new THREE.Mesh(new THREE.CylinderGeometry(SCR_R, SCR_R, SCR_H, 40, 1, true, Math.PI - ARC / 2, ARC), b.backdropMat);
    scr.position.y = SCR_Y; scr.renderOrder = 1; g.add(scr);
    b.backdropMesh = scr;
    /* 스크린 황동 프레임 (상·하 호 + 좌우 기둥) */
    var frameTop = new THREE.Mesh(new THREE.CylinderGeometry(SCR_R - 0.06, SCR_R - 0.06, 0.22, 40, 1, true, Math.PI - ARC / 2, ARC), brassMat);
    frameTop.position.y = SCR_Y + SCR_H / 2 + 0.07; frameTop.material.side = THREE.DoubleSide; g.add(frameTop);
    var frameBot = frameTop.clone(); frameBot.position.y = SCR_Y - SCR_H / 2 - 0.07; g.add(frameBot);
    [-1, 1].forEach(function (sgn) {
      var ea = Math.PI + sgn * ARC / 2;
      var post = new THREE.Mesh(new THREE.BoxGeometry(0.24, SCR_H + 0.3, 0.4), brassMat);
      post.position.set(Math.sin(ea) * (SCR_R - 0.05), SCR_Y, Math.cos(ea) * (SCR_R - 0.05)); post.rotation.y = ea; g.add(post);
    });

    /* 거대 유압 정비 암 4대 (좌·우 하단 + 좌·우 상단) */
    buildArmsAurelion(b);

    b.built = true;
  }

  /* ── 4.2 셀레네 · 빙하 대리석 수면 도크 (직사각 수조 · 백금 드라이독 · 아치 리브 · 슬릿 천창) ── */
  var SELENE_WATER_Y = -0.52;
  function buildDock(b) {
    var g = new THREE.Group(); g.name = 'water_dock_bay';
    b.arch = g; hScene.add(g);

    var WX = 31, CEIL = 33, WATER_Y = SELENE_WATER_Y, BACK_Z = -36, FRONT_Z = 48, WALK_TOP = 0.62;

    var marbleTex = makeMarbleTexture(4242); marbleTex.repeat.set(1, 1);
    function marbleMat(rx, ry) {
      var t = marbleTex.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
      return new THREE.MeshStandardMaterial({ map: t, color: 0x9bb0c5, metalness: 0.10, roughness: 0.50, envMapIntensity: 0.36 });
    }
    var marbleSide = marbleMat(4.2, 1.8);
    var marbleBack = marbleMat(3.4, 1.8);
    var platinum = new THREE.MeshStandardMaterial({ color: lin('#9fb0c2'), metalness: 0.90, roughness: 0.28, envMapIntensity: 1.00 });
    var platinumLight = new THREE.MeshStandardMaterial({ color: lin('#bccbd9'), metalness: 0.78, roughness: 0.32, envMapIntensity: 0.90 });
    var steelIce = new THREE.MeshStandardMaterial({ color: lin('#33404f'), metalness: 0.80, roughness: 0.42, envMapIntensity: 0.62 });
    var slateMat = new THREE.MeshStandardMaterial({ color: lin('#0e1722'), metalness: 0.42, roughness: 0.76, envMapIntensity: 0.30, side: THREE.DoubleSide });
    var iceGlow = new THREE.MeshBasicMaterial({ color: 0x9cc4ea, toneMapped: false });
    var iceStrip = new THREE.MeshBasicMaterial({ color: 0x6f9cc8, toneMapped: false });
    var iceSoft = new THREE.MeshBasicMaterial({ color: 0x8fbfe8, toneMapped: false, transparent: true, opacity: 0.50, blending: THREE.AdditiveBlending, depthWrite: false });

    /* ① 슬레이트 거울 수면 (평면 반사 RT + Fresnel) */
    var rt = new THREE.WebGLRenderTarget(320, 180, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, depthBuffer: true });
    rt.texture.generateMipmaps = false;
    b.reflection = rt;
    b.waterMat = new THREE.ShaderMaterial({
      uniforms: {
        uRefl: { value: rt.texture }, uTexMatrix: { value: new THREE.Matrix4() }, uTime: { value: 0 },
        uFresnel: { value: 0.92 }, uDistort: { value: 0.55 },
        uDeep: { value: new THREE.Color(0.005, 0.009, 0.016) }, uTint: { value: new THREE.Color(0.70, 0.80, 0.94) }, uSky: { value: new THREE.Color(0.24, 0.38, 0.58) },
        /* 행성 시간대·날씨(몰입 키트) — uRippleIntensity 0 = 기존 잔물결만 */
        uRippleIntensity: { value: 0 }, uRippleTime: { value: 0 }, uRippleColor: { value: new THREE.Color(0.80, 0.88, 1.0) }
      },
      vertexShader: WATER_VS, fragmentShader: WATER_FS
    });
    var water = new THREE.Mesh(new THREE.PlaneGeometry(52, 84), b.waterMat);
    water.rotation.x = -Math.PI / 2; water.position.set(0, WATER_Y, 6); water.renderOrder = 1; g.add(water);
    b.water = water;

    /* ② 중앙 백금 드라이독 플랫폼 (상단 y=0 · 뱃머리 챔퍼) */
    var shp = new THREE.Shape();
    var plan = [[-7.6, 12], [7.6, 12], [7.6, -7], [5.2, -9.2], [3.2, -12.2], [0, -13.0], [-3.2, -12.2], [-5.2, -9.2], [-7.6, -7]];
    plan.forEach(function (p, i) { if (i === 0) shp.moveTo(p[0], p[1]); else shp.lineTo(p[0], p[1]); });
    shp.closePath();
    var dockGeo = new THREE.ExtrudeGeometry(shp, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.08, bevelSegments: 1, steps: 1 });
    var dock = new THREE.Mesh(dockGeo, platinum);
    dock.rotation.x = -Math.PI / 2; dock.position.y = -0.55; g.add(dock);
    var shp2 = new THREE.Shape();
    plan.forEach(function (p, i) { var q = [p[0] * 0.93, p[1] * 0.93 - 0.2]; if (i === 0) shp2.moveTo(q[0], q[1]); else shp2.lineTo(q[0], q[1]); });
    shp2.closePath();
    var dockTop = new THREE.Mesh(new THREE.ExtrudeGeometry(shp2, { depth: 0.03, bevelEnabled: false }), platinumLight);
    dockTop.rotation.x = -Math.PI / 2; dockTop.position.y = -0.02; g.add(dockTop);

    /* 도크 가장자리 아이스 라인 + 도킹 클램프 6기 */
    [-1, 1].forEach(function (sgn) {
      var strip = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.05, 17.5), iceSoft);
      strip.position.set(sgn * 7.25, 0.02, -1.2); g.add(strip);
    });
    var clampM = [
      matAt(-2.9, 0.26, 2.7, 0.5), matAt(2.9, 0.26, 2.7, -0.5), matAt(-2.9, 0.26, -2.7, -0.5), matAt(2.9, 0.26, -2.7, 0.5),
      matAt(-5.6, 0.26, 0.2, 0.25), matAt(5.6, 0.26, 0.2, -0.25)
    ];
    makeInstanced(g, new THREE.BoxGeometry(0.85, 0.55, 1.55), steelIce, clampM);
    var clampLightM = [matAt(-2.9, 0.55, 2.7, 0.5), matAt(2.9, 0.55, 2.7, -0.5), matAt(-2.9, 0.55, -2.7, -0.5), matAt(2.9, 0.55, -2.7, 0.5)];
    makeInstanced(g, new THREE.BoxGeometry(0.55, 0.05, 0.12), iceSoft, clampLightM);

    /* ③ 좌우 수변 산책로 + 난간 + 벽면 수직 라이트 */
    [-1, 1].forEach(function (sgn) {
      var walk = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.95, 84), marbleSide);
      walk.position.set(sgn * 28.0, WALK_TOP - 0.475, 6); g.add(walk);
      var fascia = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.95, 84), platinum);
      fascia.position.set(sgn * 25.02, WALK_TOP - 0.475, 6); g.add(fascia);
      var edgeLight = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.04, 84), iceSoft);
      edgeLight.position.set(sgn * 25.11, WALK_TOP + 0.02, 6); g.add(edgeLight);
      var topRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 84), platinum);
      topRail.position.set(sgn * 25.16, WALK_TOP + 1.08, 6); g.add(topRail);
      var midRail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 84), steelIce);
      midRail.position.set(sgn * 25.16, WALK_TOP + 0.58, 6); g.add(midRail);
    });
    var postM = [];
    for (var pz = -36; pz <= 46; pz += 2.75) { postM.push(matAt(-25.16, WALK_TOP + 0.54, pz, 0)); postM.push(matAt(25.16, WALK_TOP + 0.54, pz, 0)); }
    makeInstanced(g, new THREE.CylinderGeometry(0.045, 0.045, 1.05, 6), platinum, postM);

    /* ④ 프로스트 빙하 대리석 벽면 + 하부 판넬 라인 · 수직 라이트 스트립 */
    var wallL = new THREE.Mesh(new THREE.PlaneGeometry(84, 34), marbleSide); wallL.rotation.y = Math.PI / 2; wallL.position.set(-WX, 16.0, 6); g.add(wallL);
    var wallR = new THREE.Mesh(new THREE.PlaneGeometry(84, 34), marbleSide); wallR.rotation.y = -Math.PI / 2; wallR.position.set(WX, 16.0, 6); g.add(wallR);
    var wallB = new THREE.Mesh(new THREE.PlaneGeometry(62, 34), marbleBack); wallB.position.set(0, 16.0, BACK_Z); g.add(wallB);
    var wallF = new THREE.Mesh(new THREE.PlaneGeometry(62, 34), marbleBack); wallF.rotation.y = Math.PI; wallF.position.set(0, 16.0, FRONT_Z); g.add(wallF);
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(62, 84), slateMat); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, 6); g.add(ceil);

    /* 벽면 수평 밴드 (백금 트림) */
    var bandM = [];
    [8.6, 16.4, 24.2].forEach(function (by) {
      bandM.push(matAt(-WX + 0.22, by, 6, 0, 1, 1, 84)); bandM.push(matAt(WX - 0.22, by, 6, 0, 1, 1, 84));
      bandM.push(matAt(0, by, BACK_Z + 0.22, 0, 62, 1, 1));
    });
    makeInstanced(g, new THREE.BoxGeometry(0.30, 0.42, 1), platinum, bandM);

    /* 벽면 수직 라이트 스트립 (산책로 위 벽면) */
    var vstripM = [];
    for (var vz = -33; vz <= 45; vz += 6.5) {
      vstripM.push(matAt(-WX + 0.26, 2.55, vz, 0)); vstripM.push(matAt(WX - 0.26, 2.55, vz, 0));
      vstripM.push(matAt(-WX + 0.26, 1.35, vz + 3.25, 0, 1, 0.55, 1)); vstripM.push(matAt(WX - 0.26, 1.35, vz + 3.25, 0, 1, 0.55, 1));
    }
    for (var vx = -27; vx <= 27; vx += 6.5) vstripM.push(matAt(vx, 2.55, BACK_Z + 0.26, Math.PI / 2));
    makeInstanced(g, new THREE.BoxGeometry(0.16, 2.7, 0.10), iceStrip, vstripM);

    /* 벽면 하부 대형 판넬 프레임(어두운 홈) — 수평·수직 그루브 */
    var grooveM = [];
    for (var gz = -33; gz <= 45; gz += 6.5) {
      grooveM.push(matAt(-WX + 0.18, 9.4, gz - 3.25, 0, 1, 1, 0.22)); grooveM.push(matAt(WX - 0.18, 9.4, gz - 3.25, 0, 1, 1, 0.22));
    }
    makeInstanced(g, new THREE.BoxGeometry(0.26, 14.0, 1), steelIce, grooveM);

    /* ⑤ 미니멀 곡선 은빛 아치 리브 10기 + 내부 트림 */
    var ARCH_Z = [-31, -24, -17, -10, -3, 4, 11, 18, 25, 32];
    var archM = [], archTrimM = [], archFootM = [];
    ARCH_Z.forEach(function (az) {
      archM.push(matAt(0, WALK_TOP - 0.05, az, 0));
      archTrimM.push(matAt(0, WALK_TOP - 0.05, az, 0));
      archFootM.push(matAt(-WX + 0.6, WALK_TOP + 0.4, az, 0)); archFootM.push(matAt(WX - 0.6, WALK_TOP + 0.4, az, 0));
    });
    makeInstanced(g, new THREE.TorusGeometry(WX, 0.52, 8, 64, Math.PI), platinum, archM);
    makeInstanced(g, new THREE.TorusGeometry(WX - 0.78, 0.11, 6, 64, Math.PI), iceStrip, archTrimM);
    makeInstanced(g, new THREE.BoxGeometry(1.5, 1.1, 1.5), steelIce, archFootM);

    /* ⑥ 천장 슬릿 천창 9기 + 은빛 달빛 볼류메트릭 빔 4기 */
    var SLIT_Z = [-27.5, -20.5, -13.5, -6.5, 0.5, 7.5, 14.5, 21.5, 28.5];
    var slitM = SLIT_Z.map(function (sz) { return matAt(0, CEIL - 0.32, sz, 0); });
    makeInstanced(g, new THREE.BoxGeometry(19.5, 0.20, 0.85), iceGlow, slitM);
    var slitFrameM = SLIT_Z.map(function (sz) { return matAt(0, CEIL - 0.42, sz, 0); });
    makeInstanced(g, new THREE.BoxGeometry(21.5, 0.30, 1.65), steelIce, slitFrameM);

    var slitMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0.58, 0.76, 1.0) }, uOpacity: { value: 0.017 }, uTime: { value: 0 } },
      vertexShader: GODSHAFT_VS, fragmentShader: SLIT_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
    });
    b.beamMats.push(slitMat);
    var beamGroup = new THREE.Group(); beamGroup.name = 'slit_beams'; g.add(beamGroup); b.beamGroup = beamGroup;
    function slitShaft(zTop, topY, botY, topW, topD, botW, botD, dz) {
      var yb = botY, shift = dz || 0;
      var pos = [], uv = [], idx = [];
      function quad(a, b, c, d) {
        var o = pos.length / 3;
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
      }
      var tL = [-topW, topY, zTop - topD], tR = [topW, topY, zTop + topD], bL = [-botW, yb, zTop + shift - botD], bR = [botW, yb, zTop + shift + botD];
      quad(bL, bR, tR, tL); /* front (+Z) */
      quad([botW, yb, zTop + shift - botD], [-botW, yb, zTop + shift - botD], [-topW, topY, zTop - topD], [topW, topY, zTop - topD]); /* back */
      quad([-botW, yb, zTop + shift + botD], [-botW, yb, zTop + shift - botD], [-topW, topY, zTop - topD], [-topW, topY, zTop - topD]); /* left */
      quad([botW, yb, zTop + shift - botD], [botW, yb, zTop + shift + botD], [topW, topY, zTop - topD], [topW, topY, zTop - topD]); /* right */
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      var m = new THREE.Mesh(geo, slitMat); m.renderOrder = 6; m.frustumCulled = false; beamGroup.add(m); return m;
    }
    [-13.5, -6.5, 0.5, 7.5].forEach(function (sz) { slitShaft(sz, CEIL - 0.45, 0.35, 8.8, 0.42, 7.6, 2.3, 2.4); });
    [-13.5, 0.5, 14.5, 28.5].forEach(function (sz) {
      var gl = makeGlowSprite('#9cc4ea', 8, 0.10); gl.position.set(0, CEIL - 1.0, sz); beamGroup.add(gl);
    });

    /* ⑦ 수면 위 안개 */
    var mistTex = softMistTexture();
    var mistGroup = new THREE.Group(); mistGroup.name = 'water_mist'; g.add(mistGroup); b.mistGroup = mistGroup;
    [[-9, -0.20, 16, 44, 0.075], [8, -0.12, 5, 40, 0.06], [-6, -0.22, -12, 42, 0.07], [10, -0.15, -22, 36, 0.055], [0, -0.18, 26, 38, 0.05]].forEach(function (mp, i) {
      var mm = new THREE.MeshBasicMaterial({ map: mistTex, transparent: true, opacity: mp[4], color: 0xa9c6e0, depthWrite: false, blending: THREE.NormalBlending });
      var ms = new THREE.Mesh(new THREE.PlaneGeometry(mp[3], mp[3] * 0.55), mm);
      ms.rotation.x = -Math.PI / 2; ms.rotation.z = i * 0.8; ms.position.set(mp[0], mp[1], mp[2]); ms.renderOrder = 3;
      mistGroup.add(ms); b.mist.push({ mesh: ms, baseX: mp[0], baseZ: mp[2], ph: i * 1.3, spin: (i % 2 ? 0.010 : -0.008), baseOp: mp[4] });
    });

    /* ⑧ 부유 성진 먼지 (차가운 은빛) */
    var dn = 320, dpos = new Float32Array(dn * 3), drnd = mulberry32(8812);
    for (var di = 0; di < dn; di++) {
      dpos[di * 3] = (drnd() - 0.5) * 58; dpos[di * 3 + 1] = 0.6 + drnd() * 28; dpos[di * 3 + 2] = -34 + drnd() * 76;
    }
    var dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    var dmat = new THREE.PointsMaterial({ color: 0xcfe6ff, map: radialDustTexture(false), size: 0.09, sizeAttenuation: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var dust = new THREE.Points(dgeo, dmat); dust.frustumCulled = false; dust.renderOrder = 4; g.add(dust); b.dust = dust;

    /* ⑧b 날씨 파티클 — 몰입 키트 강설/성진 강하 (은빛 radial dust 텍스처 재사용 · 추가 텍스처 0 · snow 0 이면 미표시) */
    var sn = 760, spos = new Float32Array(sn * 3), srnd = mulberry32(881202);
    for (var sni = 0; sni < sn; sni++) {
      spos[sni * 3] = (srnd() * 2 - 1) * 24;
      spos[sni * 3 + 1] = 0.4 + srnd() * 30.5;
      spos[sni * 3 + 2] = -32 + srnd() * 66;
    }
    var sgeo = new THREE.BufferGeometry(); sgeo.setAttribute('position', new THREE.BufferAttribute(spos, 3));
    var smat = new THREE.PointsMaterial({ color: 0xe8f2ff, map: radialDustTexture(false), size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var snowPts = new THREE.Points(sgeo, smat); snowPts.frustumCulled = false; snowPts.renderOrder = 5; snowPts.visible = false; g.add(snowPts);
    b.snow = snowPts;

    /* ⑨ 벽면 레일형 유압 암 2대 (좌·우 벽면 레일 + 수평 캐리지 이동) */
    buildArmsSelene(b);

    /* 반사 패스에서 숨길 것 */
    b.reflHidden = [water, mistGroup, beamGroup, dust, snowPts];
    if (b.mistGroup) b.mistGroup.visible = true;

    b.built = true;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 5. 유압 정비 암 — 2링크 IK (사일로 4대 · 수면 도크 레일 암 2대)
   * ══════════════════════════════════════════════════════════════════════════ */
  function makeArm(b, o) {
    var root = new THREE.Group(); root.name = 'arm_' + o.id;
    root.position.set(o.base[0], o.base[1], o.base[2]);
    b.arch.add(root);
    var yaw = new THREE.Group(); root.add(yaw);
    var sh = new THREE.Group(); sh.position.set(0, o.shoulderH, 0); yaw.add(sh);
    var L1 = o.L1, L2 = o.L2, r0 = o.r0, r1 = o.r1, r2 = o.r2, r3 = o.r3;
    var boomMat = o.boomMat, jointMat = o.jointMat, chromeMat = o.chromeMat, glowHex = o.glowHex || '#ffd9a0';

    /* 마운트 베이스(고정) + 터릿 */
    if (o.mount === 'pedestal') {
      var ped = new THREE.Mesh(new THREE.BoxGeometry(r0 * 3.0, 1.1, r0 * 3.0), jointMat);
      ped.position.set(0, 0.15, 0); root.add(ped);
      var tur = new THREE.Mesh(new THREE.CylinderGeometry(r0 * 1.45, r0 * 1.75, 1.35, 20), boomMat);
      tur.position.set(0, 1.15, 0); root.add(tur);
      var turRim = new THREE.Mesh(new THREE.TorusGeometry(r0 * 1.5, 0.12, 6, 24), jointMat);
      turRim.rotation.x = Math.PI / 2; turRim.position.set(0, 1.82, 0); root.add(turRim);
    } else if (o.mount === 'ceiling') {
      var cped = new THREE.Mesh(new THREE.BoxGeometry(r0 * 2.6, 1.0, r0 * 2.6), jointMat);
      cped.position.set(0, 0.35, 0); root.add(cped);
      var croot = new THREE.Mesh(new THREE.TorusGeometry(r0 * 1.5, 0.13, 6, 22), boomMat);
      croot.rotation.x = Math.PI / 2; croot.position.set(0, o.shoulderH + 0.5, 0); root.add(croot);
    } else if (o.mount === 'rail') {
      var car = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 3.4), jointMat);
      car.position.set(o.carriageInset || 0.0, 0, 0); root.add(car);
      var carFace = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.2, 2.4), boomMat);
      carFace.position.set((o.carriageInset || 0) + Math.sign(o.base[0]) * -1.25, 0, 0); root.add(carFace);
      var carLight = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.16, 1.5), new THREE.MeshBasicMaterial({ color: 0xcfe9ff, toneMapped: false }));
      carLight.position.set((o.carriageInset || 0) + Math.sign(o.base[0]) * -1.36, 0.55, 0); root.add(carLight);
    }

    function boom(len, ra, rb) {
      var geo = new THREE.CylinderGeometry(rb, ra, len, 16, 1, false);
      geo.translate(0, len / 2, 0);
      return geo;
    }
    function joint(rad) {
      var j = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, rad * 1.7, 18), jointMat);
      j.rotation.z = Math.PI / 2; return j;
    }
    /* 어깨 관절 + 1단 붐 */
    var sj = joint(r0 * 1.15); sh.add(sj);
    var b1 = new THREE.Mesh(boom(L1, r0, r1), boomMat); sh.add(b1);
    var b1ring = new THREE.Mesh(new THREE.TorusGeometry(r0 * 1.02, 0.10, 6, 22), jointMat);
    b1ring.rotation.x = Math.PI / 2; b1ring.position.y = L1 * 0.14; sh.add(b1ring);
    /* 유압 실린더 1 (어깨→1단) */
    var sl1 = new THREE.Mesh(boom(L1 * 0.52, r0 * 0.34, r0 * 0.30), jointMat); sl1.position.x = r0 * 0.98; sl1.position.y = L1 * 0.08; sh.add(sl1);
    var rd1 = new THREE.Mesh(boom(L1 * 0.36, r0 * 0.14, r0 * 0.14), chromeMat); rd1.position.x = r0 * 0.98; rd1.position.y = L1 * 0.60; sh.add(rd1);

    /* 팔꿈치 관절 + 2단 붐 */
    var el = new THREE.Group(); el.position.set(0, L1, 0); sh.add(el);
    el.add(joint(r1 * 1.18));
    var b2 = new THREE.Mesh(boom(L2, r1, r2), boomMat); el.add(b2);
    var b2ring = new THREE.Mesh(new THREE.TorusGeometry(r1 * 1.0, 0.09, 6, 20), jointMat);
    b2ring.rotation.x = Math.PI / 2; b2ring.position.y = L2 * 0.16; el.add(b2ring);
    var sl2 = new THREE.Mesh(boom(L2 * 0.50, r1 * 0.36, r1 * 0.30), jointMat); sl2.position.x = r1 * 0.98; sl2.position.y = L2 * 0.10; el.add(sl2);
    var rd2 = new THREE.Mesh(boom(L2 * 0.34, r1 * 0.14, r1 * 0.14), chromeMat); rd2.position.x = r1 * 0.98; rd2.position.y = L2 * 0.60; el.add(rd2);

    /* 손목 + 집게 발톱 2개 + 작업등 */
    var wr = new THREE.Group(); wr.position.set(0, L2, 0); el.add(wr);
    wr.add(joint(r2 * 1.25));
    var palm = new THREE.Mesh(new THREE.BoxGeometry(r3 * 2.4, r3 * 1.4, r3 * 2.4), jointMat); palm.position.y = r3 * 0.9; wr.add(palm);
    [-1, 1].forEach(function (sgn) {
      var claw = new THREE.Mesh(new THREE.BoxGeometry(r3 * 0.62, r3 * 4.2, r3 * 0.86), boomMat);
      claw.position.set(sgn * r3 * 1.15, r3 * 3.1, 0); claw.rotation.z = sgn * -0.34; wr.add(claw);
      var tip = new THREE.Mesh(new THREE.BoxGeometry(r3 * 0.5, r3 * 1.1, r3 * 0.7), chromeMat);
      tip.position.set(sgn * r3 * 0.55, r3 * 5.1, 0); tip.rotation.z = sgn * 0.42; wr.add(tip);
    });
    var lens = new THREE.Mesh(new THREE.SphereGeometry(r3 * 0.42, 10, 8), new THREE.MeshBasicMaterial({ color: glowHex, toneMapped: false }));
    lens.position.set(0, r3 * 1.75, r3 * 0.9); wr.add(lens);
    var glow = makeGlowSprite(glowHex, r3 * 7.5, 0.04); glow.position.set(0, r3 * 3.2, 0); wr.add(glow);

    var arm = {
      id: o.id, role: o.role, root: root, yaw: yaw, sh: sh, el: el, wr: wr,
      L1: L1, L2: L2, shoulderH: o.shoulderH, bend: o.bend || 1, glow: glow, lens: lens,
      base: V3(o.base[0], o.base[1], o.base[2]), rest: V3(o.rest[0], o.rest[1], o.rest[2]),
      target: V3(o.rest[0], o.rest[1], o.rest[2]), reach: 0,
      rail: o.mount === 'rail', restZ: o.base[2], zMin: o.zMin || -16, zMax: o.zMax || 15,
      tip: new THREE.Vector3(), work: new THREE.Vector3()
    };
    b.arms.push(arm);
    return arm;
  }

  var _armT = new THREE.Vector3();
  function poseArm(arm, targetWorld, reach) {
    var root = arm.root;
    var dx = targetWorld.x - root.position.x;
    var dz = targetWorld.z - root.position.z;
    var dy = targetWorld.y - (root.position.y + arm.shoulderH);
    var yawA = Math.atan2(dx, dz);
    var h = Math.sqrt(dx * dx + dz * dz), v = dy;
    var dist = Math.sqrt(h * h + v * v);
    var maxD = arm.L1 + arm.L2 - 0.35, minD = Math.abs(arm.L1 - arm.L2) + 0.7;
    var D = clamp(dist, minD, maxD);
    var cos2 = clamp((D * D - arm.L1 * arm.L1 - arm.L2 * arm.L2) / (2 * arm.L1 * arm.L2), -1, 1);
    var th2 = arm.bend * Math.acos(cos2);
    var phi = Math.atan2(h, v);
    var th1 = phi - Math.atan2(arm.L2 * Math.sin(th2), arm.L1 + arm.L2 * Math.cos(th2));
    arm.yaw.rotation.y = yawA;
    arm.sh.rotation.x = th1;
    arm.el.rotation.x = th2;
    arm.wr.rotation.x = -(th1 + th2) * 0.52;
    arm.reach = reach;
    if (arm.glow) arm.glow.material.opacity = 0.035 + 0.62 * reach;
    if (arm.lens) arm.lens.scale.setScalar(0.8 + 0.5 * reach);
  }
  function aimArm(arm, work, reach) {
    reach = clamp01(reach);
    if (arm.rail) {
      var wz = clamp(work.z, arm.zMin, arm.zMax);
      arm.root.position.z = lerp(arm.restZ, wz, reach);
    }
    arm.work.copy(work);
    arm.target.lerpVectors(arm.rest, work, reach);
    poseArm(arm, arm.target, reach);
  }

  function buildArmsAurelion(b) {
    var boomMat = new THREE.MeshStandardMaterial({ color: lin('#9b968b'), metalness: 0.84, roughness: 0.40, envMapIntensity: 0.98 });
    var jointMat = new THREE.MeshStandardMaterial({ color: lin('#3a3a3c'), metalness: 0.86, roughness: 0.42, envMapIntensity: 0.78 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: lin('#e2e5e8'), metalness: 0.98, roughness: 0.16, envMapIntensity: 1.35 });
    var spec = [
      { id: 'LL', role: 'hatch', mount: 'pedestal', base: [-14.8, 1.0, 2.4], shoulderH: 2.8, L1: 13.2, L2: 12.2, r0: 1.18, r1: 0.80, r2: 0.66, r3: 0.56, rest: [-20.6, 7.4, 0.8], bend: 1, glowHex: '#ffd49a' },
      { id: 'LR', role: 'sword', mount: 'pedestal', base: [14.8, 1.0, 2.4], shoulderH: 2.8, L1: 13.2, L2: 12.2, r0: 1.18, r1: 0.80, r2: 0.66, r3: 0.56, rest: [20.6, 7.4, 0.8], bend: -1, glowHex: '#ffd49a' },
      { id: 'UL', role: 'halo', mount: 'ceiling', base: [-21.0, 22.2, -8.0], shoulderH: -1.3, L1: 12.2, L2: 11.2, r0: 0.86, r1: 0.60, r2: 0.50, r3: 0.42, rest: [-23.0, 19.4, -8.6], bend: 1, glowHex: '#ffe0b0' },
      { id: 'UR', role: 'veil', mount: 'ceiling', base: [21.0, 22.2, -8.0], shoulderH: -1.3, L1: 12.2, L2: 11.2, r0: 0.86, r1: 0.60, r2: 0.50, r3: 0.42, rest: [23.0, 19.4, -8.6], bend: -1, glowHex: '#ffe0b0' }
    ];
    spec.forEach(function (o) {
      o.boomMat = boomMat; o.jointMat = jointMat; o.chromeMat = chromeMat;
      makeArm(b, o);
    });
    /* 정비 암 받침 플랫폼(하단 2기) · 천장 행거 빔(상단 2기) */
    [-14.8, 14.8].forEach(function (ax) {
      var pad = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.3, 0.5, 24), new THREE.MeshStandardMaterial({ color: lin('#2c2c2e'), metalness: 0.8, roughness: 0.45, envMapIntensity: 0.7 }));
      pad.position.set(ax, (b.v3 ? -0.78 : 0.55), 2.4); b.arch.add(pad);
      var ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.07, 6, 28), new THREE.MeshStandardMaterial({ color: lin('#c9a35c'), metalness: 0.96, roughness: 0.28, envMapIntensity: 1.2 }));
      ring.rotation.x = Math.PI / 2; ring.position.set(ax, (b.v3 ? -0.52 : 0.80), 2.4); b.arch.add(ring);
    });
    [-21.0, 21.0].forEach(function (ax) {
      var hang = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 11.0), new THREE.MeshStandardMaterial({ color: lin('#33322f'), metalness: 0.82, roughness: 0.44, envMapIntensity: 0.7 }));
      hang.position.set(ax, 22.6, -6.0); b.arch.add(hang);
      var strut = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.8, 0.5), new THREE.MeshStandardMaterial({ color: lin('#33322f'), metalness: 0.82, roughness: 0.44, envMapIntensity: 0.7 }));
      strut.position.set(ax, 25.7, -7.0); strut.rotation.x = 0.16; b.arch.add(strut);
    });
  }

  function buildArmsSelene(b) {
    var boomMat = new THREE.MeshStandardMaterial({ color: lin('#d7e2ee'), metalness: 0.90, roughness: 0.26, envMapIntensity: 1.25 });
    var jointMat = new THREE.MeshStandardMaterial({ color: lin('#5b6b7e'), metalness: 0.85, roughness: 0.36, envMapIntensity: 0.85 });
    var chromeMat = new THREE.MeshStandardMaterial({ color: lin('#eef4fa'), metalness: 0.98, roughness: 0.14, envMapIntensity: 1.4 });
    var RAIL_X = (b.v3 ? 28.5 : 30.55), RAIL_Y = 17.4;
    /* 벽면 수평 레일 빔 (z -18..16) — v3: 필라스터(안쪽 면 ≈ x 29.2) 앞으로 인입 */
    [-1, 1].forEach(function (sgn) {
      var railMat = new THREE.MeshStandardMaterial({ color: lin('#b9c8d9'), metalness: 0.9, roughness: 0.24, envMapIntensity: 1.1 });
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 36), railMat);
      rail.position.set(sgn * RAIL_X, RAIL_Y, -1.0); b.arch.add(rail);
      var railSlot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 35), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, toneMapped: false }));
      railSlot.position.set(sgn * (RAIL_X - 0.28), RAIL_Y - 0.2, -1.0); b.arch.add(railSlot);
      var brackM = [];
      var bzs = b.v3 ? [-11.75, -3.5, 4.75, 13.0] : [-17, -9, -1, 7, 15];
      for (var bi2 = 0; bi2 < bzs.length; bi2++) brackM.push(matAt(sgn * (b.v3 ? RAIL_X + 0.46 : 30.78), RAIL_Y, bzs[bi2], 0));
      makeInstanced(b.arch, new THREE.BoxGeometry(0.9, 1.1, 1.1), jointMat, brackM);
    });
    var spec = [
      { id: 'L', role: 'hatch', mount: 'rail', base: [(b.v3 ? -28.1 : -30.0), RAIL_Y, 8.0], shoulderH: 0, L1: 20.0, L2: 18.0, r0: 0.52, r1: 0.38, r2: 0.30, r3: 0.28, rest: [-26.2, 15.6, 9.0], bend: -1, glowHex: '#bfe2ff', carriageInset: 0.55, zMin: -16.5, zMax: 14.5 },
      { id: 'R', role: 'sword', mount: 'rail', base: [(b.v3 ? 28.1 : 30.0), RAIL_Y, 8.0], shoulderH: 0, L1: 20.0, L2: 18.0, r0: 0.52, r1: 0.38, r2: 0.30, r3: 0.28, rest: [26.2, 15.6, 9.0], bend: 1, glowHex: '#bfe2ff', carriageInset: -0.55, zMin: -16.5, zMax: 14.5 }
    ];
    spec.forEach(function (o) {
      o.boomMat = boomMat; o.jointMat = jointMat; o.chromeMat = chromeMat;
      makeArm(b, o);
    });
  }

  /* 5.1 정비 암 목표 추적 — 현재 파츠 위치(분해·해치·조립 시퀀스)와 연동 */
  var _W = new THREE.Vector3();
  var _AW = new THREE.Vector3();
  function updateArmsAurelion(b) {
    if (!b.arms.length || !b.gBody || !b.ready) return;
    var A = {}; b.arms.forEach(function (a) { A[a.role] = a; });
    var e = b.explode, playing = b.seq.playing, t = b.seq.t;
    var HC = PAR.aurelion.halo.centre;
    var bodyY = b.gBody.position.y;
    /* v4.1 마스터: 문짝·검·광배는 스키닝/본 자식이라 자세(Idle↔rest)에 따라 세계 좌표가 변한다 — 노드 행렬만 갱신해 목표를 읽는다 */
    b.gBody.updateMatrixWorld(true);
    var doorW = b.nodes.doorR ? b.nodes.doorR.getWorldPosition(_AW) : V3(0, 15.5, 0.85);
    var doorX = doorW.x, doorY = doorW.y, doorZ = doorW.z;

    /* 콕핏·해치 (좌하단) */
    var winH = playing ? sstep(0.0, 0.4, t) * (1 - sstep(4.0, 4.4, t)) : sstep(0.08, 0.72, e);
    if (playing && t < 2.6) _W.set(-1.25, 15.1 + bodyY, 1.9);
    else _W.set(doorX - 0.2, doorY + 0.25, doorZ + 1.0);
    aimArm(A.hatch, _W, winH);

    /* 대검 (우하단) — 오른손 HandKit 에 고정된 sword_socket 의 세계 좌표 */
    var winS = playing ? sstep(7.45, 7.85, t) * (1 - sstep(9.9, 10.15, t)) : sstep(0.22, 0.92, e);
    var swW = b.nodes.sword ? b.nodes.sword.getWorldPosition(_AW) : V3(0, 8, 0.6);
    _W.set(swW.x + 1.7, swW.y + 4.6, swW.z + 0.5);
    aimArm(A.sword, _W, winS);

    /* 천문 광배 (좌상단) — GS_V4_Halo 중심(고정) + 분해 오프셋 */
    var winHalo = playing ? sstep(4.35, 4.75, t) * (1 - sstep(5.9, 6.15, t)) : sstep(0.08, 0.62, e);
    _W.set(HC[0] - 2.6, HC[1] + 0.35 + (b.nodes.halo ? b.nodes.halo.position.y : 0), HC[2] + 0.5);
    aimArm(A.halo, _W, winHalo);

    /* 실크 베일 (우상단) */
    var winV = playing ? sstep(5.95, 6.35, t) * (1 - sstep(7.5, 7.75, t)) : sstep(0.2, 0.86, e);
    _W.set(b.gVeil.position.x + 3.2, b.gVeil.position.y + 0.4, b.gVeil.position.z + 1.0);
    aimArm(A.veil, _W, winV);
  }

  function updateArmsSelene(b) {
    if (!b.arms.length || !b.gBody || !b.ready) return;
    var A = {}; b.arms.forEach(function (a) { A[a.role] = a; });
    var e = b.explode, playing = b.seq.playing, t = b.seq.t;
    var ho = easeInOut(b.hatch), P = PAR.selene;
    var bodyY = b.gBody.position.y;
    var db = b.nodes.doorRBase || V3(-0.4725, 13.4, 1.92);
    var doorX = db.x - P.hatch.stroke * ho;

    /* 좌측 레일 암 — 해치/콕핏(0~4.4s) → 초승달 광배(4.4~6.1s) */
    var winL1 = playing ? sstep(0.0, 0.4, t) * (1 - sstep(4.0, 4.4, t)) : sstep(0.08, 0.75, e);
    var winL2 = playing ? sstep(4.35, 4.75, t) * (1 - sstep(5.9, 6.15, t)) : 0;
    if (winL2 > winL1) {
      _W.set(b.gHalo.position.x - 3.4, b.gHalo.position.y + 0.8, b.gHalo.position.z + 0.8);
      aimArm(A.hatch, _W, winL2);
    } else {
      if (playing && t < 2.6) _W.set(-1.15, 13.0 + bodyY + 0.2, 2.5);
      else _W.set(doorX - 0.05, db.y + bodyY + 0.25, db.z + 0.75);
      aimArm(A.hatch, _W, winL1);
    }

    /* 우측 레일 암 — 실크 베일(6.0~7.6s) → 새벽의 장창(7.6~9.9s) */
    var winR1 = playing ? sstep(7.45, 7.85, t) * (1 - sstep(9.9, 10.15, t)) : sstep(0.22, 0.92, e);
    var winR2 = playing ? sstep(5.95, 6.35, t) * (1 - sstep(7.45, 7.7, t)) : 0;
    if (winR2 > winR1) {
      _W.set(b.gVeil.position.x + 2.9, b.gVeil.position.y + 0.5, b.gVeil.position.z + 0.9);
      aimArm(A.sword, _W, winR2);
    } else {
      _W.set(b.gSword.position.x + 0.1, b.gSword.position.y + 10.2, b.gSword.position.z + 0.5);
      aimArm(A.sword, _W, winR1);
    }
  }
  function updateArms(b) {
    if (b.id === 'aurelion') updateArmsAurelion(b); else updateArmsSelene(b);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 6. 1호기 천문 광배 오라 · 2톤 실크 날개천
   *    — v4.1 통합 마스터의 2단계 광배(GS_V4_Halo: 6링 + 십자 브릿지)는 GLB 에 베이크되어 있다.
   *    — 런타임 레이어는 소프트 오라 글로우(0.14)만 얹는다(중심·반지름은 GLB 실측값과 동일).
   * ══════════════════════════════════════════════════════════════════════════ */
  function buildHaloAurelion(b) {
    var H = PAR.aurelion.halo;
    var half = H.R * 1.9;
    var auraMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0xFFD98F) }, uOpacity: { value: H.auraOpacity }, uR: { value: H.R }, uSigma: { value: H.auraSigma }, uHi: { value: 0 } },
      vertexShader: HALO_AURA_VS, fragmentShader: HALO_AURA_FS,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, side: THREE.DoubleSide
    });
    var aura = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2 * half), auraMat);
    aura.position.set(H.centre[0], H.centre[1], H.centre[2] - 0.05); aura.renderOrder = 2; aura.name = 'halo_aura'; b.root.add(aura);
    b.aura = aura; b.auraBaseOpacity = H.auraOpacity;
  }

  var VEIL_SPECS_AUR = [
    { name: 'veil_back', opacity: 1.0, nu: 14, nv: 50, phase: 0.4, twist: 0.60, bow: 0.10, wrinkle: 1.0,
      ctrl: [[0.10, 16.05, -1.10], [0.20, 13.0, -1.55], [0.55, 8.5, -1.85], [1.10, 3.9, -1.75], [0.95, 0.75, -1.35]],
      w: [[0, 0.42], [0.18, 1.25], [0.45, 1.90], [0.70, 1.60], [0.88, 0.85], [1.0, 0.0]] },
    { name: 'veil_right_long', opacity: 1.0, nu: 14, nv: 56, phase: 1.7, twist: 1.10, bow: 0.14, wrinkle: 1.15,
      ctrl: [[0.28, 16.02, -1.02], [1.50, 13.3, -1.35], [2.20, 10.0, -1.12], [4.10, 6.6, -0.55], [5.05, 4.1, -0.12], [6.30, 1.4, 0.20]],
      w: [[0, 0.44], [0.16, 1.30], [0.42, 2.15], [0.66, 1.85], [0.86, 1.0], [1.0, 0.0]] },
    { name: 'veil_right_mid', opacity: 1.0, nu: 14, nv: 52, phase: 2.6, twist: 0.90, bow: 0.12, wrinkle: 1.05,
      ctrl: [[0.22, 16.10, -0.98], [1.90, 14.2, -1.15], [3.30, 12.0, -0.82], [4.60, 9.6, -0.22], [5.55, 8.3, 0.20], [6.30, 7.1, 0.40]],
      w: [[0, 0.40], [0.16, 0.95], [0.42, 1.62], [0.68, 1.35], [0.88, 0.72], [1.0, 0.0]] },
    { name: 'veil_right_short', opacity: 1.0, nu: 12, nv: 38, phase: 3.4, twist: 0.70, bow: 0.08, wrinkle: 0.85,
      ctrl: [[0.18, 16.16, -0.92], [1.20, 15.2, -1.00], [2.70, 13.9, -0.60], [3.90, 12.6, -0.10], [4.45, 11.8, 0.20]],
      w: [[0, 0.34], [0.20, 0.72], [0.50, 1.05], [0.76, 0.80], [0.92, 0.40], [1.0, 0.0]] },
    { name: 'veil_left', opacity: 1.0, nu: 14, nv: 52, phase: 5.1, twist: 0.70, bow: 0.10, wrinkle: 1.0,
      ctrl: [[-0.32, 16.02, -1.05], [-1.90, 13.2, -1.45], [-3.20, 9.0, -1.60], [-3.35, 4.5, -1.45], [-2.90, 0.90, -1.10]],
      w: [[0, 0.40], [0.18, 1.05], [0.45, 1.60], [0.70, 1.35], [0.88, 0.75], [1.0, 0.0]] }
  ];
  function widthAt(table, s) {
    for (var i = 0; i < table.length - 1; i++) {
      if (s <= table[i + 1][0]) { var t = (s - table[i][0]) / (table[i + 1][0] - table[i][0]); return table[i][1] * (1 - t) + table[i + 1][1] * t; }
    }
    return 0;
  }
  function dist3(a, ia, ib) {
    var dx = a[ia * 3] - a[ib * 3], dy = a[ia * 3 + 1] - a[ib * 3 + 1], dz = a[ia * 3 + 2] - a[ib * 3 + 2];
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function buildVeilAurelion(b) {
    var baseY = PAR.aurelion.veilBaseY;
    var VS = PAR.aurelion.veilScale || 1;      /* 19.0 m v4.3 날개천 좌표 × 1.105 = 21.0 m 비례 */
    b.gVeil = new THREE.Group(); b.gVeil.name = 'veil'; b.gVeil.position.set(0, baseY, 0); b.root.add(b.gVeil);
    b.gVeilInner = new THREE.Group(); b.gVeilInner.position.set(0, -baseY, 0); b.gVeil.add(b.gVeilInner);
    b.veilMats = [];
    var Z = new THREE.Vector3(0, 0, 1);
    for (var si = 0; si < VEIL_SPECS_AUR.length; si++) {
      var sp = VEIL_SPECS_AUR[si];
      var NU = sp.nu, NV = sp.nv;
      var bow = sp.bow * VS;
      var curve = new THREE.CatmullRomCurve3(sp.ctrl.map(function (p) { return new THREE.Vector3(p[0] * VS, p[1] * VS, p[2] * VS); }), false, 'catmullrom', 0.5);
      var N = (NU + 1) * (NV + 1);
      var pos = new Float32Array(N * 3);
      function idx(i, j) { return j * (NU + 1) + i; }
      for (var j = 0; j <= NV; j++) {
        var s = j / NV; var c = curve.getPointAt(s); var tng = curve.getTangentAt(s).normalize();
        var side = new THREE.Vector3().crossVectors(tng, Z);
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0); else side.normalize();
        var w = widthAt(sp.w, s) * VS; var tw = sp.twist * Math.sin(Math.PI * s); side.applyAxisAngle(tng, tw);
        var nrm = new THREE.Vector3().crossVectors(tng, side).multiplyScalar(sp.twist >= 0 ? 1 : -1);
        if (nrm.lengthSq() < 1e-6) nrm.set(0, 0, 1); else nrm.normalize();
        var wave = bow * Math.sin(s * Math.PI * 2.2 + sp.phase);
        for (var i = 0; i <= NU; i++) {
          var u = i / NU - 0.5; var pt = c.clone().addScaledVector(side, u * w);
          var wr = sp.wrinkle * w;
          var fold = wr * (0.120 * Math.sin(s * Math.PI * 6.4 + sp.phase * 1.7 + 4.4 * (u + 0.5)) + 0.065 * Math.sin(s * Math.PI * 11.5 - sp.phase * 0.8 + 8.2 * u)) * sstep(0.04, 0.30, s);
          pt.addScaledVector(nrm, wave + 0.16 * bow * (1 - 4 * u * u) + fold);
          var kk = idx(i, j); pos[kk * 3] = pt.x; pos[kk * 3 + 1] = pt.y; pos[kk * 3 + 2] = pt.z;
        }
      }
      /* Verlet 1회 정착 (무게중심 고정 매듭 + 몸통 타원 콜라이더 + 바닥) */
      var cur = new Float32Array(pos), prev = new Float32Array(pos), pinned = new Uint8Array(N);
      for (var jj = 0; jj <= 1; jj++) for (var ii = 0; ii <= NU; ii++) pinned[idx(ii, jj)] = 1;
      var cons = [];
      for (var j3 = 0; j3 <= NV; j3++) for (var i3 = 0; i3 <= NU; i3++) {
        if (i3 < NU) cons.push([idx(i3, j3), idx(i3 + 1, j3), dist3(pos, idx(i3, j3), idx(i3 + 1, j3)), 1.0]);
        if (j3 < NV) cons.push([idx(i3, j3), idx(i3, j3 + 1), dist3(pos, idx(i3, j3), idx(i3, j3 + 1)), 1.0]);
        if (j3 < NV - 1) cons.push([idx(i3, j3), idx(i3, j3 + 2), dist3(pos, idx(i3, j3), idx(i3, j3 + 2)), 0.80]);
        if (i3 < NU - 1) cons.push([idx(i3, j3), idx(i3 + 2, j3), dist3(pos, idx(i3, j3), idx(i3 + 2, j3)), 0.50]);
      }
      var dts = 1 / 60, damp = 0.93, gg = -0.05, amp = 0.11, kRest = 0.35, steps = 84, acc = new Float32Array(N * 3);
      for (var st = 0; st < steps; st++) {
        for (var k = 0; k < N; k++) {
          if (pinned[k]) { prev[k * 3] = cur[k * 3]; prev[k * 3 + 1] = cur[k * 3 + 1]; prev[k * 3 + 2] = cur[k * 3 + 2]; continue; }
          var x = cur[k * 3], y = cur[k * 3 + 1], z = cur[k * 3 + 2];
          var w1 = 0.55 * y - 0.30 * x + sp.phase * 1.7;
          acc[k * 3] = amp * Math.sin(w1) + kRest * (pos[k * 3] - x);
          acc[k * 3 + 1] = gg + amp * 0.30 * Math.cos(w1) + kRest * (pos[k * 3 + 1] - y);
          acc[k * 3 + 2] = amp * 0.85 * Math.sin(0.85 * y + 0.42 * x + sp.phase * 2.3) + kRest * (pos[k * 3 + 2] - z);
          var vx = (x - prev[k * 3]) * damp, vy = (y - prev[k * 3 + 1]) * damp, vz = (z - prev[k * 3 + 2]) * damp;
          prev[k * 3] = x; prev[k * 3 + 1] = y; prev[k * 3 + 2] = z;
          cur[k * 3] = x + vx + acc[k * 3] * dts * dts * 60; cur[k * 3 + 1] = y + vy + acc[k * 3 + 1] * dts * dts * 60; cur[k * 3 + 2] = z + vz + acc[k * 3 + 2] * dts * dts * 60;
        }
        for (var it = 0; it < 3; it++) {
          for (var ci = 0; ci < cons.length; ci++) {
            var cc = cons[ci], aa = cc[0], bb = cc[1], rest = cc[2], kf = cc[3];
            var dx = cur[bb * 3] - cur[aa * 3], dy = cur[bb * 3 + 1] - cur[aa * 3 + 1], dz = cur[bb * 3 + 2] - cur[aa * 3 + 2];
            var dd = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; var diff = (dd - rest) / dd * 0.5 * kf; dx *= diff; dy *= diff; dz *= diff;
            if (!pinned[aa]) { cur[aa * 3] += dx; cur[aa * 3 + 1] += dy; cur[aa * 3 + 2] += dz; }
            if (!pinned[bb]) { cur[bb * 3] -= dx; cur[bb * 3 + 1] -= dy; cur[bb * 3 + 2] -= dz; }
          }
          for (var k4 = 0; k4 < N; k4++) {
            if (pinned[k4]) continue;
            var xx = cur[k4 * 3], yy = cur[k4 * 3 + 1], zz = cur[k4 * 3 + 2];
            var rx = 1.62 * VS, ry = 8.8 * VS, rz = 1.30 * VS, cy = 9.0 * VS, cz = -0.10 * VS;
            var ex = xx / rx, ey = (yy - cy) / ry, ez = (zz - cz) / rz;
            var ee = Math.sqrt(ex * ex + ey * ey + ez * ez);
            if (ee < 1.0 && ee > 1e-3) { cur[k4 * 3] = xx / ee; cur[k4 * 3 + 1] = cy + (yy - cy) / ee; cur[k4 * 3 + 2] = cz + (zz - cz) / ee; }
            if (cur[k4 * 3 + 1] < 0.16 * VS) cur[k4 * 3 + 1] = 0.16 * VS;
          }
        }
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(cur.slice(), 3));
      var uv = new Float32Array(N * 2), ind = [];
      for (var j5 = 0; j5 <= NV; j5++) for (var i5 = 0; i5 <= NU; i5++) { var kk5 = idx(i5, j5); uv[kk5 * 2] = i5 / NU; uv[kk5 * 2 + 1] = j5 / NV; }
      for (var j6 = 0; j6 < NV; j6++) for (var i6 = 0; i6 < NU; i6++) {
        var a6 = idx(i6, j6), b6 = idx(i6 + 1, j6), c6 = idx(i6, j6 + 1), d6 = idx(i6 + 1, j6 + 1);
        ind.push(a6, b6, d6, a6, d6, c6);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(ind); geo.computeVertexNormals();
      var mat = new THREE.ShaderMaterial({
        vertexShader: SILK_VS, fragmentShader: SILK_FS_AUR, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          oBase: { value: new THREE.Color(0.955, 0.935, 0.895) }, oEdge: { value: new THREE.Color(0.98, 0.965, 0.94) }, oSheen: { value: new THREE.Color(1.0, 0.982, 0.955) }, oBack: { value: new THREE.Color(0.96, 0.945, 0.97) },
          iBase: { value: new THREE.Color(0.92, 0.70, 0.34) }, iEdge: { value: new THREE.Color(1.0, 0.83, 0.50) }, iSheen: { value: new THREE.Color(1.0, 0.88, 0.58) }, iBack: { value: new THREE.Color(0.98, 0.76, 0.40) },
          uOpacity: { value: sp.opacity }, uOpacityFacing: { value: 0.70 }, uTime: { value: 0 }, uWindAmp: { value: 1 }, uPhase: { value: sp.phase }, uReveal: { value: 1 }, uHi: { value: 0 }
        }
      });
      b.veilMats.push(mat);
      var mesh = new THREE.Mesh(geo, mat); mesh.name = sp.name; mesh.renderOrder = 3; mesh.frustumCulled = false;
      mesh.userData.hgPart = 'veil'; b.pickables.push(mesh); b.gVeilInner.add(mesh);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 7. 2호기 〈백은의 새벽〉 절차 파츠 — 초승달 천문 광배 · 은청 실크 베일 7페탈 · 새벽의 장창
   * ══════════════════════════════════════════════════════════════════════════ */
  function drawAstronomySelene(cv, H) {
    var S = cv.width, g = cv.getContext('2d');
    var PH = H.astroHalf, m2px = (S / 2) / PH, cx = S / 2, cy = S / 2;
    g.clearRect(0, 0, S, S); g.lineCap = 'round';
    var T35 = 0.085;
    function ring(rM, wM, alpha, dash) {
      g.beginPath(); g.arc(cx, cy, rM * m2px, 0, Math.PI * 2);
      g.lineWidth = Math.max(1.4, wM * m2px); g.strokeStyle = 'rgba(214,232,255,' + alpha + ')'; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]);
    }
    var R0 = 4.86;
    ring(R0, T35 * 0.50, 0.95); ring(R0 + 0.030, T35 * 0.26, 0.55); ring(5.16, T35 * 0.34, 0.80);
    ring(5.56, T35 * 0.28, 0.60, [m2px * 0.055, m2px * 0.040]); ring(6.02, T35 * 0.22, 0.46); ring(6.46, T35 * 0.18, 0.30, [m2px * 0.030, m2px * 0.085]);
    function arc(rM, a0, a1, wM, alpha) {
      g.beginPath(); g.arc(cx, cy, rM * m2px, a0, a1);
      g.lineWidth = Math.max(1.4, wM * m2px); g.strokeStyle = 'rgba(214,232,255,' + alpha + ')'; g.stroke();
    }
    for (var rr = 0; rr < 3; rr++) {
      var rM = [R0, 5.56, 6.46][rr];
      for (var k = 0; k < 8; k++) { var mid = (k * 45 + 22.5) * Math.PI / 180 - Math.PI / 2; arc(rM, mid - 0.14, mid + 0.14, T35 * 0.42, 0.75); }
    }
    for (var t = 0; t < 72; t++) {
      var a = t * 5 * Math.PI / 180 - Math.PI / 2; var r0 = R0, r1 = R0 + 0.14, w = T35 * 0.14, al = 0.55;
      if (t % 3 === 0) { r1 = R0 + 0.20; w = T35 * 0.18; al = 0.75; }
      if (t % 9 === 0) { r1 = R0 + 0.30; w = T35 * 0.24; al = 0.95; }
      g.beginPath(); g.moveTo(cx + r0 * m2px * Math.sin(a), cy - r0 * m2px * Math.cos(a)); g.lineTo(cx + r1 * m2px * Math.sin(a), cy - r1 * m2px * Math.cos(a));
      g.lineWidth = Math.max(1.3, w * m2px); g.strokeStyle = 'rgba(214,232,255,' + al + ')'; g.stroke();
    }
    function ray(deg, r0, r1, wM, alpha) {
      var a = deg * Math.PI / 180 - Math.PI / 2;
      g.beginPath(); g.moveTo(cx + r0 * m2px * Math.sin(a), cy - r0 * m2px * Math.cos(a)); g.lineTo(cx + r1 * m2px * Math.sin(a), cy - r1 * m2px * Math.cos(a));
      g.lineWidth = Math.max(1.3, wM * m2px); g.strokeStyle = 'rgba(222,236,255,' + alpha + ')'; g.stroke();
    }
    var dr = [0, 90, 180, 270];
    for (var i = 0; i < 4; i++) { ray(dr[i], 5.72, 6.72, T35 * 0.20, 0.62); ray(dr[i], 5.16, 5.56, T35 * 0.24, 0.50); }
    var dg = [45, 135, 225, 315];
    for (var j = 0; j < 4; j++) ray(dg[j], 5.60, 6.30, T35 * 0.16, 0.44);
    var d22 = [22.5, 67.5, 112.5, 157.5, 202.5, 247.5, 292.5, 337.5];
    for (var q = 0; q < 8; q++) ray(d22[q], 6.12, 6.38, T35 * 0.13, 0.30);
    function spark(deg, rM, radM, alpha) {
      var a = deg * Math.PI / 180 - Math.PI / 2;
      var x = cx + rM * m2px * Math.sin(a), y = cy - rM * m2px * Math.cos(a), rr = radM * m2px;
      g.save(); g.translate(x, y); g.strokeStyle = 'rgba(230,242,255,' + alpha + ')'; g.fillStyle = 'rgba(230,242,255,' + (alpha * 0.85) + ')';
      for (var ax = 0; ax < 2; ax++) {
        g.save(); g.rotate(ax ? Math.PI / 2 : 0);
        g.beginPath(); g.moveTo(-rr, 0); g.lineTo(rr, 0); g.lineWidth = Math.max(1.3, T35 * 0.16 * m2px); g.stroke();
        g.beginPath(); g.ellipse(0, 0, rr, rr * 0.13, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
      for (var sg = -1; sg <= 1; sg += 2) { g.beginPath(); g.moveTo(sg * rr * 0.42, sg * rr * 0.42); g.lineTo(sg * rr * 0.72, sg * rr * 0.72); g.lineWidth = Math.max(1.1, T35 * 0.10 * m2px); g.stroke(); }
      g.restore();
    }
    var spk = [[62, R0, 0.075], [-65, R0, 0.060], [126, R0, 0.050], [-125, R0, 0.045], [45, 5.56, 0.042], [135, 5.56, 0.042], [-45, 5.56, 0.038], [-135, 5.56, 0.038]];
    for (var s = 0; s < spk.length; s++) spark(spk[s][0], spk[s][1], spk[s][2], 0.85);
    for (var p = 0; p < 48; p++) {
      var aa = (p * 7.5 + 3.75) * Math.PI / 180 - Math.PI / 2;
      var x2 = cx + 5.16 * m2px * Math.sin(aa), y2 = cy - 5.16 * m2px * Math.cos(aa);
      g.beginPath(); g.arc(x2, y2, Math.max(1.8, T35 * 0.10 * m2px), 0, Math.PI * 2); g.fillStyle = 'rgba(224,238,255,0.70)'; g.fill();
    }
    g.beginPath(); g.moveTo(cx - 6.46 * m2px, cy); g.lineTo(cx - 3.10 * m2px, cy); g.moveTo(cx + 3.10 * m2px, cy); g.lineTo(cx + 6.46 * m2px, cy);
    g.lineWidth = Math.max(1.2, T35 * 0.12 * m2px); g.strokeStyle = 'rgba(214,232,255,0.34)'; g.setLineDash([m2px * 0.03, m2px * 0.05]); g.stroke(); g.setLineDash([]);
  }
  function buildHaloSelene(b, shapes, haloTex, haloGlowTex) {
    var H = PAR.selene.halo, S = H.px2m;
    var g = new THREE.Group(); g.name = 'halo'; g.position.set(H.centre[0], H.centre[1], H.centre[2]); b.root.add(g); b.gHalo = g;
    var shape = new THREE.Shape(shapes.outer.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    for (var h = 0; h < shapes.holes.length; h++) {
      var hole = shapes.holes[h]; if (hole.length < 3) continue;
      shape.holes.push(new THREE.Path(hole.map(function (p) { return new THREE.Vector2(p[0], p[1]); })));
    }
    var geo = new THREE.ExtrudeGeometry(shape, { depth: H.depthPx, bevelEnabled: true, bevelThickness: H.bevelPx, bevelSize: H.bevelPx * 0.55, bevelSegments: 2, curveSegments: 1, steps: 1 });
    /* ExtrudeGeometry 월드 UV(형상 px) → 아트 좌표 0..1 정규화 (halo_tex 1296×1632) */
    var uvA = geo.attributes.uv, AW = H.artSize[0], AH = H.artSize[1];
    for (var ui = 0; ui < uvA.count; ui++) uvA.setXY(ui, uvA.getX(ui) / AW, uvA.getY(ui) / AH);
    uvA.needsUpdate = true;
    haloTex.encoding = THREE.sRGBEncoding; haloTex.anisotropy = 4; haloTex.wrapS = haloTex.wrapT = THREE.ClampToEdgeWrapping;
    var mat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xdde7f1), map: haloTex, metalness: 0.45, roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.24, envMapIntensity: 1.10, emissive: new THREE.Color(0x2c4258), emissiveIntensity: 0.12, side: THREE.DoubleSide });
    var mesh = new THREE.Mesh(geo, mat); mesh.name = 'halo_mesh';
    mesh.scale.setScalar(S); mesh.position.set(-H.artCentrePx[0] * S, -H.artCentrePx[1] * S, 0);
    mesh.userData.hgPart = 'halo'; b.pickables.push(mesh); g.add(mesh);
    b.haloMats.push({ m: mat, e: mat.emissive.clone(), ei: 0.12, base: 0.12 });

    /* 4각 별빛 피니얼 5개 (3D 압출 은) */
    function fourStar(rv, rh) {
      var s = new THREE.Shape(), pts = [];
      for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4 - Math.PI / 2; var r = (i % 2 === 0) ? rv : rh; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
      s.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k <= 8; k++) { var p = pts[k % 8]; s.lineTo(p[0], p[1]); }
      return s;
    }
    var starMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(0xe8f0fb), metalness: 0.92, roughness: 0.18, clearcoat: 0.4, emissive: new THREE.Color(0x9fc8ff), emissiveIntensity: 0.55, envMapIntensity: 1.5, side: THREE.DoubleSide });
    var SPOTS = [[958, 1400, 26, 86], [974, 1168, 19, 62], [316, 792, 25, 80], [386, 505, 16, 50], [648, 176, 17, 54]];
    SPOTS.forEach(function (sp, i) {
      var sg = new THREE.ExtrudeGeometry(fourStar(sp[3], sp[2]), { depth: 6, bevelEnabled: true, bevelThickness: 3, bevelSize: 1.6, bevelSegments: 1, curveSegments: 6, steps: 1 });
      var sm = new THREE.Mesh(sg, starMat); sm.scale.setScalar(S);
      sm.position.set((sp[0] - H.artCentrePx[0]) * S, (sp[1] - H.artCentrePx[1]) * S, 0.13);
      sm.name = 'star_finial_' + i; sm.userData.hgPart = 'halo'; b.pickables.push(sm); g.add(sm);
    });

    /* 천문 도식 평면 (2048² 절차 캔버스 · 가산 문실버 0.34) */
    var astroTex = canvasTex(2048, 2048, function (g2d, w2, h2) {
      drawAstronomySelene({ width: w2, getContext: function () { return g2d; } }, H);
    }, { srgb: true });
    astroTex.anisotropy = 4;
    var astroMat = new THREE.MeshBasicMaterial({ map: astroTex, transparent: true, opacity: H.astroOpacity, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xcfe2ff, side: THREE.DoubleSide });
    var astro = new THREE.Mesh(new THREE.PlaneGeometry(2 * H.astroHalf, 2 * H.astroHalf), astroMat);
    astro.position.set(0, H.astroY - H.centre[1], -0.045); astro.renderOrder = 1; astro.name = 'halo_astronomy'; g.add(astro);
    b.astroMat = astroMat;

    /* 은은한 문실버 오라 0.14 (halo_glow.png) */
    haloGlowTex.wrapS = haloGlowTex.wrapT = THREE.ClampToEdgeWrapping;
    var auraMat = new THREE.MeshBasicMaterial({ map: haloGlowTex, transparent: true, opacity: H.auraOpacity, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xc4d8ff, side: THREE.DoubleSide });
    var aura = new THREE.Mesh(new THREE.PlaneGeometry(AW * S, AH * S), auraMat);
    aura.position.set((AW / 2 - H.artCentrePx[0]) * S, (AH - H.artCentrePx[1] - AH / 2) * S, 0.5 * H.depthPx * S);
    aura.renderOrder = 2; aura.name = 'halo_aura'; g.add(aura); b.aura = aura; b.auraBaseOpacity = H.auraOpacity;
  }

  /* 2호기 v4.3 2톤 은청 실크 베일 7페탈 (assembly.html VEIL_SPECS 이식) */
  var VEIL_SPECS_SEL = [
    { name: 'veil_L_long', ph: 0.4, twist: 0.55, wr: 0.11, fol: 0.10,
      ctrl: [[0.72, 10.35, -0.72], [1.75, 9.35, -1.06], [2.95, 7.55, -1.18], [3.85, 5.45, -1.02], [4.30, 3.45, -0.78], [4.50, 2.30, -0.62]],
      w: [[0, 0.28], [0.16, 0.60], [0.42, 0.88], [0.68, 0.76], [0.88, 0.42], [1.0, 0.0]] },
    { name: 'veil_L_mid', ph: 1.7, twist: 0.42, wr: 0.10, fol: 0.09,
      ctrl: [[0.55, 10.20, -0.95], [1.40, 8.75, -1.28], [2.25, 6.85, -1.30], [2.72, 5.05, -1.12], [2.95, 3.55, -0.92]],
      w: [[0, 0.24], [0.20, 0.52], [0.50, 0.72], [0.78, 0.55], [1.0, 0.0]] },
    { name: 'veil_R_long', ph: 2.4, twist: -0.55, wr: 0.11, fol: 0.10,
      ctrl: [[-0.72, 10.35, -0.72], [-1.75, 9.35, -1.06], [-2.95, 7.55, -1.18], [-3.85, 5.45, -1.02], [-4.30, 3.45, -0.78], [-4.50, 2.30, -0.62]],
      w: [[0, 0.28], [0.16, 0.60], [0.42, 0.88], [0.68, 0.76], [0.88, 0.42], [1.0, 0.0]] },
    { name: 'veil_R_mid', ph: 3.3, twist: -0.42, wr: 0.10, fol: 0.09,
      ctrl: [[-0.55, 10.20, -0.95], [-1.40, 8.75, -1.28], [-2.25, 6.85, -1.30], [-2.72, 5.05, -1.12], [-2.95, 3.55, -0.92]],
      w: [[0, 0.24], [0.20, 0.52], [0.50, 0.72], [0.78, 0.55], [1.0, 0.0]] },
    { name: 'veil_back', ph: 4.6, twist: 0.30, wr: 0.12, fol: 0.12,
      ctrl: [[0.0, 10.60, -1.20], [0.14, 8.40, -1.50], [0.32, 5.90, -1.58], [0.46, 3.55, -1.40], [0.42, 1.35, -1.16]],
      w: [[0, 0.34], [0.20, 0.85], [0.50, 1.05], [0.80, 0.66], [1.0, 0.0]] },
    { name: 'veil_back_L', ph: 5.4, twist: 0.36, wr: 0.09, fol: 0.08,
      ctrl: [[0.50, 10.45, -1.10], [0.95, 8.10, -1.38], [1.25, 5.30, -1.34], [1.30, 2.90, -1.16], [1.16, 1.30, -1.00]],
      w: [[0, 0.22], [0.22, 0.45], [0.52, 0.56], [0.80, 0.40], [1.0, 0.0]] },
    { name: 'veil_back_R', ph: 6.1, twist: -0.36, wr: 0.09, fol: 0.08,
      ctrl: [[-0.50, 10.45, -1.10], [-0.95, 8.10, -1.38], [-1.25, 5.30, -1.34], [-1.30, 2.90, -1.16], [-1.16, 1.30, -1.00]],
      w: [[0, 0.22], [0.22, 0.45], [0.52, 0.56], [0.80, 0.40], [1.0, 0.0]] }
  ];
  function buildVeilSelene(b) {
    var baseY = PAR.selene.veilBaseY;
    b.gVeil = new THREE.Group(); b.gVeil.name = 'veil'; b.gVeil.position.set(0, baseY, 0); b.root.add(b.gVeil);
    b.gVeilInner = new THREE.Group(); b.gVeilInner.position.set(0, -baseY, 0); b.gVeil.add(b.gVeilInner);
    b.veilMats = [];
    for (var si = 0; si < VEIL_SPECS_SEL.length; si++) {
      var sp = VEIL_SPECS_SEL[si];
      var nu = 14, nv = 46;
      var curve = new THREE.CatmullRomCurve3(sp.ctrl.map(function (c) { return new THREE.Vector3(c[0], c[1], c[2]); }));
      curve.curveType = 'centripetal';
      var pos = [], uvs = [], idx = [];
      var F = new THREE.Vector3(0, 0, 1);
      for (var iv = 0; iv <= nv; iv++) {
        var s = iv / nv;
        var P = curve.getPointAt(clamp01(s));
        var Tg = curve.getTangentAt(clamp01(s)).normalize();
        var Sd = new THREE.Vector3().crossVectors(Tg, F);
        if (Sd.lengthSq() < 1e-6) Sd.set(1, 0, 0); Sd.normalize();
        var Nd = new THREE.Vector3().crossVectors(Sd, Tg).normalize();
        var tw = sp.twist * Math.PI * (0.25 + 0.95 * s);
        var ct = Math.cos(tw), st = Math.sin(tw);
        var S2 = Sd.clone().multiplyScalar(ct).addScaledVector(Nd, st);
        var N2 = Nd.clone().multiplyScalar(ct).addScaledVector(Sd, -st);
        var wdt = widthAt(sp.w, s);
        var wrS = Math.sin(s * Math.PI * 5.0 + sp.ph) * sp.wr * (0.35 + 0.65 * s);
        for (var iu = 0; iu <= nu; iu++) {
          var u = iu / nu, uc = (u - 0.5);
          var fold = Math.cos(u * Math.PI * 2.0 + sp.ph + s * 2.4) * sp.fol * (0.4 + 0.6 * wdt);
          var d = uc * wdt;
          pos.push(P.x + S2.x * d + N2.x * (wrS + fold), P.y + S2.y * d + N2.y * (wrS + fold), P.z + S2.z * d + N2.z * (wrS + fold));
          uvs.push(u, s);
        }
      }
      for (var jv = 0; jv < nv; jv++) for (var ju = 0; ju < nu; ju++) {
        var a0 = jv * (nu + 1) + ju, b0 = a0 + 1, c0 = a0 + nu + 1, d0 = c0 + 1;
        idx.push(a0, c0, b0, b0, c0, d0);
      }
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx); geo.computeVertexNormals();
      var mat = new THREE.ShaderMaterial({
        vertexShader: SILK_VS, fragmentShader: SILK_FS_SEL, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending,
        uniforms: {
          uPearl: { value: new THREE.Color(0xf4f7fc) }, uIceA: { value: new THREE.Color(0xbfd4f2) }, uIceB: { value: new THREE.Color(0x9cc3ee) }, uThread: { value: new THREE.Color(0xa8cdf5) },
          uOpacity: { value: 0.92 }, uTime: { value: 0 }, uWindAmp: { value: 0.55 }, uPhase: { value: sp.ph }, uReveal: { value: 1 }, uHi: { value: 0 }
        }
      });
      b.veilMats.push(mat);
      var mesh = new THREE.Mesh(geo, mat); mesh.name = sp.name; mesh.renderOrder = 3; mesh.frustumCulled = false;
      mesh.userData.hgPart = 'veil'; b.pickables.push(mesh); b.gVeilInner.add(mesh);
    }
  }

  /* 새벽의 장창 — 04-lance.png 실측 절차 3D 대체본 (assembly.html buildLance 이식) */
  function lanceRevolve(stations, zscale, seg, flat, rot45, PX) {
    var pos = [], idx = [], n = stations.length, j;
    for (var i = 0; i < n; i++) {
      var yi = stations[i][0], r = Math.max(0.0006, stations[i][1] * 0.5 * PX), y = (1495 - yi) * PX;
      for (j = 0; j < seg; j++) {
        var a = (j / seg) * Math.PI * 2 + (rot45 ? Math.PI / 4 : 0);
        pos.push(Math.cos(a) * r, y, Math.sin(a) * r * zscale);
      }
    }
    for (var k = 0; k < n - 1; k++) for (j = 0; j < seg; j++) {
      var a0 = k * seg + j, b0 = k * seg + (j + 1) % seg, c0 = (k + 1) * seg + j, d0 = (k + 1) * seg + (j + 1) % seg;
      idx.push(a0, d0, b0, a0, c0, d0);
    }
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    if (flat) { g = g.toNonIndexed(); g.computeVertexNormals(); } else { g.computeVertexNormals(); }
    return g;
  }
  function buildLanceSelene(b) {
    var PX = PAR.selene.sword.px2m;
    var grp = new THREE.Group(); grp.name = 'dawn_lance'; b.gSword = grp; b.root.add(grp);
    var silver = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xdde6ef), metalness: 0.96, roughness: 0.20, envMapIntensity: 1.35 });
    var silverBlue = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xc9d7e6), metalness: 0.94, roughness: 0.24, envMapIntensity: 1.35 });
    var champagne = new THREE.MeshStandardMaterial({ color: new THREE.Color(0xe6dcc6), metalness: 0.92, roughness: 0.24, envMapIntensity: 1.40 });
    var partList = [];
    function add(geo, mat, name) { var m = new THREE.Mesh(geo, mat); m.name = name; m.userData.hgPart = 'sword'; b.pickables.push(m); grp.add(m); return m; }
    var blade = [[150, 1.2], [156, 4], [172, 5.5], [200, 9], [228, 11], [260, 14], [300, 18], [340, 22], [380, 27], [410, 34], [428, 42], [436, 44], [444, 47], [450, 44], [456, 31]];
    add(lanceRevolve(blade, 0.42, 4, true, true, PX), silver, 'lance_blade');
    add(lanceRevolve([[456, 31], [461, 27], [468, 28], [475, 34], [478, 36]], 0.90, 14, false, false, PX), champagne, 'lance_collar');
    add(lanceRevolve([[478, 36], [482, 52], [486, 66], [490, 66], [494, 58], [498, 47], [503, 38], [508, 33], [514, 33]], 0.30, 4, true, true, PX), champagne, 'lance_guard');
    add(lanceRevolve([[514, 33], [521, 35], [529, 37], [537, 37], [545, 33], [553, 25], [561, 24], [569, 27], [577, 23], [585, 22]], 0.88, 16, false, false, PX), champagne, 'lance_knot');
    var shaft = []; for (var yi = 585; yi <= 1345; yi += 40) shaft.push([yi, 22 - 1.0 * (yi - 585) / 760]); shaft.push([1345, 20.9]);
    add(lanceRevolve(shaft, 1.0, 16, false, false, PX), silverBlue, 'lance_shaft');
    add(lanceRevolve([[1338, 21], [1350, 22], [1358, 25], [1364, 30], [1370, 25], [1380, 25], [1390, 25], [1397, 20]], 0.95, 16, false, false, PX), champagne, 'lance_pommel_collar');
    add(lanceRevolve([[1397, 20], [1404, 16], [1412, 15], [1420, 14], [1436, 13], [1452, 12], [1468, 11], [1478, 8.5], [1486, 6.5], [1491, 4.0], [1495, 0.8]], 0.42, 4, true, true, PX), silver, 'lance_pommel');
    [silver, silverBlue, champagne].forEach(function (m) {
      partList.push({ m: m, e: m.emissive.clone(), ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1 });
    });
    b.partMats['sword'] = partList;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 8. 모델 로드 · 파츠 등록 · 콕핏 v2 머티리얼별 병합
   * ══════════════════════════════════════════════════════════════════════════ */
  function cloneMatSet(o, envInt) {
    var mats = Array.isArray(o.material) ? o.material : [o.material];
    var cloned = mats.map(function (m) {
      var c = m.clone();
      if (c.isMeshStandardMaterial) { c.envMapIntensity = envInt; c.needsUpdate = true; }
      return c;
    });
    o.material = Array.isArray(o.material) ? cloned : cloned[0];
    return cloned;
  }
  function registerPart(b, partId, obj, envInt) {
    var list = b.partMats[partId] || (b.partMats[partId] = []);
    obj.traverse(function (o) {
      if (!o.isMesh) return;
      o.userData.hgPart = partId;
      b.pickables.push(o);
      var cloned = cloneMatSet(o, envInt);
      cloned.forEach(function (m) { list.push({ m: m, e: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1 }); });
    });
    return list;
  }
  function findNode(r, name) {
    var found = null; r.traverse(function (o) { if (!found && o.name === name) found = o; }); return found;
  }

  /* 콕핏 v2 367 정적 메시 → 머티리얼별 병합 (드로우 콜 367 → ~20) · 회전 자이로 2기와 holo_aura 는 개별 유지 */
  function mergeCockpitV2(b) {
    var root = b.gCockpitV2; if (!root) return;
    root.updateMatrixWorld(true);
    var inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    var keepNames = { holo_gyro_0: 1, holo_gyro_1: 1, holo_aura: 1 };
    var keepNodes = [];
    root.traverse(function (o) { if (o.name && keepNames[o.name]) keepNodes.push(o); });
    var groups = {}, order = [], raw = 0;
    root.traverse(function (o) {
      if (!o.isMesh) return;
      var p = o, skip = false;
      while (p && p !== root) { if (p.name && keepNames[p.name]) { skip = true; break; } p = p.parent; }
      if (skip) return;
      raw++;
      var m = Array.isArray(o.material) ? o.material[0] : o.material;
      var key = m.uuid + '|' + (o.geometry.attributes.uv ? 'uv' : 'nouv');
      var grp = groups[key];
      if (!grp) { grp = groups[key] = { mat: m, geos: [], count: 0 }; order.push(key); }
      var g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g0.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      grp.geos.push(g0); grp.count += g0.attributes.position.count;
    });
    var merged = [];
    order.forEach(function (key) {
      var grp = groups[key], total = grp.count;
      var pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), off = 0;
      grp.geos.forEach(function (g0) {
        var pc = g0.attributes.position.count;
        pos.set(g0.attributes.position.array, off * 3);
        if (g0.attributes.normal) nor.set(g0.attributes.normal.array, off * 3);
        if (g0.attributes.uv) uv.set(g0.attributes.uv.array, off * 2);
        off += pc;
        if (g0.dispose) g0.dispose();
      });
      var mg = new THREE.BufferGeometry();
      mg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      mg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      mg.computeBoundingSphere(); mg.computeBoundingBox();
      var mm = new THREE.Mesh(mg, grp.mat);
      mm.name = 'v2m_' + (grp.mat.name || 'mat'); mm.userData.hgPart = 'cockpit';
      if (grp.mat.name === 'cockpit_v2_holo_aura') mm.renderOrder = 5;
      merged.push(mm);
    });
    /* 기존 자식 제거 후 병합 메시 + 유지 노드(자이로·오라) 재부착 */
    while (root.children.length) root.remove(root.children[0]);
    merged.forEach(function (mm) { root.add(mm); b.pickables.push(mm); });
    keepNodes.forEach(function (n) {
      var relM = new THREE.Matrix4().multiplyMatrices(inv, n.matrixWorld);
      if (n.parent) n.parent.remove(n);
      relM.decompose(n.position, n.quaternion, n.scale);
      root.add(n);
    });
    /* partMats 등록 */
    var list = b.partMats['cockpit'] || (b.partMats['cockpit'] = []);
    var seen = {};
    merged.concat(keepNodes).forEach(function (mm) {
      var m = mm.material; if (!m || seen[m.uuid]) return; seen[m.uuid] = 1;
      list.push({ m: m, e: m.emissive ? m.emissive.clone() : null, ei: m.emissiveIntensity != null ? m.emissiveIntensity : 1 });
    });
    b.v2RawMeshes = raw;
    b.v2MergedMeshes = merged.length + keepNodes.length;
  }

  /* 1호기 v4.1 통합 마스터(21.0 m) — 단일 GLB 에 몸체·양손(HandKit v2.4-cowl)·2인승 콕핏 v3·복부 단전 별에너지 코어 v2·
     대검 v4.1(sword_socket)·2단계 천문 광배(GS_V4_Halo)가 들어 있다. */
  function setupModelAurelion(b, master) {
    var root = master.scene;
    b.master = master;
    b.gBody = root; b.gBody.name = 'unit1_master_v4_1'; b.root.add(root);
    root.updateMatrixWorld(true);

    b.nodes.shell = findNode(root, 'body_shell');
    b.nodes.doorL = findNode(root, 'hatch_door_L');
    b.nodes.doorR = findNode(root, 'hatch_door_R');
    b.nodes.rails = findNode(root, 'hydraulic_rails');
    b.nodes.sword = findNode(root, 'sword_socket');
    b.nodes.cockpit = findNode(root, 'GS21_Interior_v4');
    b.nodes.core = findNode(root, 'GS21_AbdomenCoreV2');
    b.nodes.halo = findNode(root, 'GS_V4_Halo');
    b.nodes.doorLBase = b.nodes.doorL ? b.nodes.doorL.position.clone() : null;
    b.nodes.doorRBase = b.nodes.doorR ? b.nodes.doorR.position.clone() : null;

    /* 파츠 등록(재질 클론 · 픽킹 대상) — 양손·커프는 몸체(shell) 부속 */
    b.shellNodes = [];
    ['body_shell', 'HandKit_R_grip_sword', 'ForearmCuff_R_v3', 'HandKit_L_open', 'ForearmCuff_L_v3'].forEach(function (nm) {
      var n = findNode(root, nm); if (!n) return;
      b.shellNodes.push(n); registerPart(b, 'shell', n, 1.15);
    });
    if (b.nodes.doorL) registerPart(b, 'hatch', b.nodes.doorL, 1.15);
    if (b.nodes.doorR) registerPart(b, 'hatch', b.nodes.doorR, 1.15);
    if (b.nodes.rails) registerPart(b, 'rails', b.nodes.rails, 1.20);
    if (b.nodes.cockpit) registerPart(b, 'cockpit', b.nodes.cockpit, 1.15);
    if (b.nodes.sword) registerPart(b, 'sword', b.nodes.sword, 1.45);
    if (b.nodes.halo) {
      registerPart(b, 'halo', b.nodes.halo, 1.45);
      b.haloMats = (b.partMats.halo || []).map(function (it) { return { m: it.m, e: it.e, ei: it.ei, base: it.ei }; });
    }

    /* GS_V4_Halo 2단계 — idle: Halo_Ring_00(바깥 1겹)만 · awakened: Halo_Ring_01~05 + Halo_Bridge_Cross(0.08 s 간격 · 0.85 s 전개) */
    b.haloRings = [];
    ['Halo_Ring_00', 'Halo_Ring_01', 'Halo_Ring_02', 'Halo_Ring_03', 'Halo_Ring_04', 'Halo_Ring_05', 'Halo_Bridge_Cross'].forEach(function (nm, i) {
      var n = findNode(root, nm); if (!n) return;
      b.haloRings.push({ node: n, idx: i, base: n.scale.clone(), delay: i === 6 ? 0.40 : Math.max(0, (i - 1) * 0.08) });
      n.visible = (i === 0);
    });
    b.haloStage = 'idle'; b.haloT0 = 0;
    b.gyros = [];
    ['GyroRing_A', 'GyroRing_B', 'GyroRing_C'].forEach(function (nm) { var n = findNode(root, nm); if (n) b.gyros.push(n); });

    /* 자세 — Idle t=0(정본 히어로 자세)이 기본. bind(rest) 자세는 v4.1 대검이 다리 앞을 가로질러 기본으로 쓰지 않는다.
       해치를 열면(정비 자세) 가중치 1→0 으로 rest 자세로 돌아가고, 고정 노드인 콕핏 v3 가 흉부 개구부와 정확히 정렬된다.
       같은 가중치로 콕핏에 Chest 본 델타(rest→Idle)를 섞어 중간 자세에서도 콕핏이 흉부를 따라간다. */
    var chest = findNode(root, 'Chest');
    var chestRest = chest ? chest.matrixWorld.clone() : null;
    b.mixer = new THREE.AnimationMixer(root);
    var idleClip = null;
    (master.animations || []).forEach(function (c) { if (c.name === 'Idle') idleClip = c; });
    if (idleClip) { b.idleAction = b.mixer.clipAction(idleClip); b.idleAction.play(); b.mixer.setTime(0); }
    root.updateMatrixWorld(true);
    if (chest && chestRest) {
      var dm = new THREE.Matrix4().multiplyMatrices(chest.matrixWorld, new THREE.Matrix4().copy(chestRest).invert());
      b.chestDelta = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), scl: new THREE.Vector3() };
      dm.decompose(b.chestDelta.pos, b.chestDelta.quat, b.chestDelta.scl);
    }
    b.poseW = 1; b.poseApplied = -1;

    /* 대검 플래시 스프라이트 — Idle t=0 검 소켓 세계 좌표 */
    var swW = new THREE.Vector3();
    if (b.nodes.sword) b.nodes.sword.getWorldPosition(swW);
    b.dockFlash = makeGlowSprite('#ffe2a8', 7.5, 0); b.dockFlash.position.set(swW.x, swW.y + 4.5, swW.z); b.root.add(b.dockFlash);

    applyTransforms(b, performance.now());
    b.prewarmStep = 0; b.partsLoaded = true;
    if (el.loadTxt) el.loadTxt.textContent = '1호기 GPU 전개 마무리 중…';
    if (el.loadPct) el.loadPct.textContent = '99%';
  }

  function setupModelSelene(b, body, shapes, haloTex, haloGlowTex) {
    b.gBody = body.scene; b.gBody.name = 'unit2_body'; b.root.add(b.gBody); body.scene.updateMatrixWorld(true);
    b.nodes.shell = findNode(b.gBody, 'body_shell');
    b.nodes.doorL = findNode(b.gBody, 'hatch_door_L');
    b.nodes.doorR = findNode(b.gBody, 'hatch_door_R');
    b.nodes.rails = findNode(b.gBody, 'hydraulic_rails');
    b.nodes.cockpit = findNode(b.gBody, 'cockpit_interior');
    b.nodes.doorLBase = b.nodes.doorL ? b.nodes.doorL.position.clone() : null;
    b.nodes.doorRBase = b.nodes.doorR ? b.nodes.doorR.position.clone() : null;
    if (b.nodes.doorL) b.nodes.doorL.userData.hgPart = 'hatch';
    if (b.nodes.doorR) b.nodes.doorR.userData.hgPart = 'hatch';
    if (b.nodes.shell) registerPart(b, 'shell', b.nodes.shell, 1.10);
    if (b.nodes.doorL) registerPart(b, 'hatch', b.nodes.doorL, 1.10);
    if (b.nodes.doorR) registerPart(b, 'hatch', b.nodes.doorR, 1.10);
    if (b.nodes.rails) registerPart(b, 'rails', b.nodes.rails, 1.18);
    if (b.nodes.cockpit) registerPart(b, 'cockpit', b.nodes.cockpit, 1.12);

    buildHaloSelene(b, shapes, haloTex, haloGlowTex);
    buildVeilSelene(b);
    buildLanceSelene(b);

    b.cockpitGlow = makeGlowSprite('#ffb866', 4.8, 0); b.cockpitGlow.position.set(0, 13.2, 1.6); b.root.add(b.cockpitGlow);
    b.dockFlash = makeGlowSprite('#d6ecff', 7.5, 0); b.dockFlash.position.set(PAR.selene.sword.socket[0], PAR.selene.sword.flashY, PAR.selene.sword.socket[1]); b.root.add(b.dockFlash);

    applyTransforms(b, performance.now());
    b.prewarmStep = 0; b.partsLoaded = true;
    if (el.loadTxt) el.loadTxt.textContent = '2호기 GPU 전개 마무리 중…';
    if (el.loadPct) el.loadPct.textContent = '99%';
  }

  function updateLoadUi(b) {
    if (!b) return;
    if (el.loadTxt) el.loadTxt.textContent = b.loadError ? el.loadTxt.textContent : (CFG[b.id].shortName + ' 전개 중…');
    if (el.loadPct) el.loadPct.textContent = b.loadError ? 'ERR' : (b.loadPct + '%');
  }

  function startLoad(b) {
    if (b.ready || b.loading) return;
    b.loading = true; b.loadError = null; b.loadPct = 0; updateLoadUi(b);
    var loader = new THREE.GLTFLoader();
    function fail(err) {
      b.loading = false; b.loadError = String(err && err.message ? err.message : err);
      if (el.loadTxt) el.loadTxt.textContent = CFG[b.id].shortName + ' 모델을 불러오지 못했습니다 — 다시 시도해 주세요';
      if (el.loadPct) el.loadPct.textContent = 'ERR';
    }
    if (b.id === 'aurelion') {
      /* v4.1 통합 마스터 1파일(23.61 MiB · 21.0 m) — 몸체·손·콕핏 v3·코어·대검·광배가 전부 이 안에 있다 */
      var failed = false;
      function failOnce(err) { if (failed) return; failed = true; fail(err); }
      loader.load(CFG.aurelion.models.master, function (g) {
        if (failed) return;
        try { setupModelAurelion(b, g); } catch (e) { failOnce(e); }
      }, function (e) { if (e && e.total) { b.loadPct = Math.round(clamp01(e.loaded / e.total) * 99); updateLoadUi(b); } }, failOnce);
    } else {
      var M = CFG.selene.models;
      var parts = { body: null, shapes: null, tex: null, glow: null }, got = 0, failed2 = false;
      function pct2() { b.loadPct = Math.round(clamp01(got / 4) * 100); updateLoadUi(b); }
      function fail2(err) { if (failed2) return; failed2 = true; fail(err); }
      function check() { if (got < 4 || failed2) return; try { setupModelSelene(b, parts.body, parts.shapes, parts.tex, parts.glow); } catch (e) { fail2(e); } }
      loader.load(M.body, function (g) { parts.body = g; got++; pct2(); check(); }, function (e) { if (e && e.total) { b.loadPct = Math.round(clamp01((e.loaded / e.total) * 0.8) * 85); updateLoadUi(b); } }, fail2);
      fileLoader.load(M.haloShapes, function (txt) { try { parts.shapes = JSON.parse(txt); } catch (e) { fail2(e); return; } got++; pct2(); check(); }, undefined, fail2);
      var tl = new THREE.TextureLoader();
      tl.load(M.haloTex, function (t) { parts.tex = t; got++; pct2(); check(); }, undefined, fail2);
      tl.load(M.haloGlow, function (t) { parts.glow = t; got++; pct2(); check(); }, undefined, fail2);
    }
  }

  /* 로딩 오버레이 뒤에서 무거운 리소스를 프레임별로 나눠 GPU 업로드·셰이더 컴파일 */
  function prewarmApply(b) {
    if (b.prewarmStep === 0) {
      if (b.gSword) b.gSword.visible = true;
      if (b.gHalo) b.gHalo.visible = true;
      if (b.gVeil) b.gVeil.visible = true;
      if (b.nodes.cockpit) b.nodes.cockpit.visible = true;
      if (b.nodes.core) b.nodes.core.visible = true;      /* v4.1: 콕핏 v3·별에너지 코어까지 한 번에 셰이더 컴파일(이후 applyTransforms 가 가시성 복원) */
      if (b.gCockpitV2) { b.gCockpitV2.visible = true; if (b.ckFlanges) b.ckFlanges.visible = true; }
      if (b.cockpitGlow) b.cockpitGlow.visible = true;
      if (b.dockFlash) b.dockFlash.visible = true;
      if (renderer && renderer.compile) { try { renderer.compile(hScene, hCam); } catch (e) { /* 무시 */ } }
      b.prewarmStep = 1;
    } else if (b.prewarmStep === 1) {
      b.prewarmStep = 2;
    } else if (b.prewarmStep === 2) {
      if (renderer && renderer.compile) { try { renderer.compile(hScene, hCam); } catch (e) { /* 무시 */ } }
      b.prewarmStep = 3;
    } else if (b.prewarmStep === 3) {
      b.prewarmStep = 4; b.ready = true; b.loading = false; b.loadPct = 100;
      if (el.loadTxt) el.loadTxt.textContent = CFG[b.id].loadDone;
      if (el.loadPct) el.loadPct.textContent = '100%';
      if (el.load) el.load.classList.add('done');
      applyTransforms(b, performance.now());
      syncHud(true);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 9. 조립 상태 · 변환 · 시퀀스
   * ══════════════════════════════════════════════════════════════════════════ */
  function hatchTargetNow(b) {
    if (b.hatchManual !== null) return b.hatchManual ? 1 : 0;
    return b.explodeTarget;
  }
  function setAura(b, opacity, hi) {
    if (!b.aura) return;
    var m = b.aura.material;
    if (m.uniforms && m.uniforms.uOpacity) { m.uniforms.uOpacity.value = opacity; m.uniforms.uHi.value = hi ? 1 : 0; }
    else m.opacity = opacity;
  }

  var HALO_QID = new THREE.Quaternion();

  /* v4.1 마스터 GS_V4_Halo 2단계 광배 — idle: Halo_Ring_00(바깥 1겹) / awakened: Halo_Ring_01~05 + 십자 브릿지(순차 전개 0.08 s · 0.85 s) */
  function applyAurelionHalo(b, o, hlE, bob) {
    var H = b.nodes.halo; if (!H) return;
    var P = PAR.aurelion;
    H.position.set(P.explode.halo[0] * hlE, P.explode.halo[1] * hlE + bob * 0.8 * hlE, P.explode.halo[2] * hlE);
    H.visible = b.parts.halo && (o.haloVis == null || o.haloVis > 0.001);
    var gs = o.haloScale != null ? o.haloScale : 1;
    var aw = b.haloStage === 'awakened';
    var tt = S.time - b.haloT0;
    for (var i = 0; i < b.haloRings.length; i++) {
      var rg = b.haloRings[i];
      var p = 1;
      if (rg.idx > 0) p = aw ? clamp01((tt - rg.delay) / 0.85) : 0;
      rg.node.visible = p > 0.001;
      var f = gs * (rg.idx === 0 ? 1 : (0.86 + 0.14 * easeOut(p)));
      rg.node.scale.copy(rg.base).multiplyScalar(f);
    }
  }

  function setHaloStage(stage, opts) {
    var b = curBay();
    if (b.id !== 'aurelion' || !b.nodes.halo) return false;
    var st = stage === 'awakened' ? 'awakened' : 'idle';
    if (b.haloStage === st) return true;
    b.haloStage = st; b.haloT0 = (opts && opts.immediate) ? S.time - 10 : S.time;
    applyTransforms(b, performance.now());
    syncHud(true);
    return true;
  }
  function toggleHaloStage() { var b = curBay(); return setHaloStage(b.haloStage === 'awakened' ? 'idle' : 'awakened'); }

  function applyTransforms(b, now, o) {
    if (!b.gBody) return;
    o = o || {};
    var P = PAR[b.id];
    var e = o.explode != null ? o.explode : b.explode;
    var ho = easeInOut(o.hatch != null ? o.hatch : b.hatch);
    var swE = o.swordE != null ? o.swordE : e;
    var hlE = o.haloE != null ? o.haloE : e;
    var vlE = o.veilE != null ? o.veilE : e;
    var t = now * 0.001;
    var bob = Math.sin(t * 0.9) * 0.10 * e;
    var bodyY = o.bodyY != null ? o.bodyY : 0;
    b.gBody.position.y = bodyY;

    if (b.gSword) {
      b.gSword.position.set(P.sword.socket[0] + P.explode.sword[0] * swE, P.explode.sword[1] * swE + bob * swE, P.sword.socket[1] + P.explode.sword[2] * swE);
      b.gSword.rotation.set(0, P.sword.yawDeg * DEG + swE * 0.26, P.sword.tiltDeg * DEG);
    }
    if (b.gHalo) b.gHalo.position.set(P.halo.centre[0] + P.explode.halo[0] * hlE, P.halo.centre[1] + P.explode.halo[1] * hlE + bob * 0.8 * hlE, P.halo.centre[2] + P.explode.halo[2] * hlE);
    if (b.gVeil) {
      b.gVeil.position.set(P.explode.veil[0] * vlE, P.veilBaseY + P.explode.veil[1] * vlE + bob * 0.5 * vlE, P.explode.veil[2] * vlE);
      b.gVeil.scale.y = o.veilScaleY != null ? o.veilScaleY : 1;
    }

    if (b.nodes.doorL) b.nodes.doorL.position.x = (b.nodes.doorLBase ? b.nodes.doorLBase.x : 0) + P.hatch.stroke * ho;
    if (b.nodes.doorR) b.nodes.doorR.position.x = (b.nodes.doorRBase ? b.nodes.doorRBase.x : 0) - P.hatch.stroke * ho;

    for (var sn = 0; sn < b.shellNodes.length; sn++) b.shellNodes[sn].visible = b.parts.shell;
    if (b.nodes.shell) b.nodes.shell.visible = b.parts.shell;
    if (b.nodes.doorL) b.nodes.doorL.visible = b.parts.hatch;
    if (b.nodes.doorR) b.nodes.doorR.visible = b.parts.hatch;
    if (b.nodes.rails) b.nodes.rails.visible = b.parts.rails;
    var showV2 = ho > 0.02;
    if (b.id === 'aurelion') {
      /* v4.1 마스터: 콕핏 v3(GS21_Interior_v4) — 해치 개방 또는 몸체 숨김에서만 보인다(닫힘 상태에선 몸체 외피가 덮는다).
         복부 단전 별에너지 코어(GS21_AbdomenCoreV2)는 몸체 파츠를 끌 때만 그리도록 아낀다. */
      if (b.nodes.cockpit) b.nodes.cockpit.visible = b.parts.cockpit && (showV2 || !b.parts.shell);
      if (b.nodes.core) b.nodes.core.visible = b.parts.cockpit && !b.parts.shell;
      if (b.nodes.sword) b.nodes.sword.visible = b.parts.sword && !(o.swordHidden);
      applyAurelionHalo(b, o, hlE, bob);
      if (b.aura) b.aura.visible = b.parts.halo && (o.haloVis == null || o.haloVis > 0.001);
      /* 자세 가중치 — 1 = Idle t=0 히어로(해치 닫힘) · 0 = rest 정비 자세(해치 열림 · 몸체 숨김) */
      if (b.idleAction) {
        var pw = clamp01(o.poseW != null ? o.poseW : (b.parts.shell ? 1 - ho : 0));
        b.poseW = pw;
        if (Math.abs(pw - b.poseApplied) > 0.0005) {
          b.poseApplied = pw;
          b.idleAction.setEffectiveWeight(pw);
          b.mixer.setTime(0);
        }
        if (b.nodes.cockpit && b.chestDelta) {
          b.nodes.cockpit.position.copy(b.chestDelta.pos).multiplyScalar(pw);
          b.nodes.cockpit.quaternion.copy(HALO_QID).slerp(b.chestDelta.quat, pw);
        }
      }
    } else {
      if (b.nodes.cockpit) b.nodes.cockpit.visible = b.parts.cockpit && showV2;
    }
    if (b.gSword) b.gSword.visible = b.parts.sword && !(o.swordHidden);
    if (b.gHalo) b.gHalo.visible = b.parts.halo && (o.haloVis == null || o.haloVis > 0.001);
    if (b.gVeil) b.gVeil.visible = b.parts.veil && (o.veilVis == null || o.veilVis > 0.001);

    var hf = o.haloAura != null ? o.haloAura : 1;
    var selHalo = b.selected === 'halo' && o.haloAura == null;
    for (var gi = 0; gi < b.haloMats.length; gi++) {
      var hm = b.haloMats[gi];
      if (hm.m.emissive) hm.m.emissiveIntensity = hm.base * hf + (selHalo ? 0.55 : 0);
    }
    if (b.astroMat) b.astroMat.opacity = PAR[b.id].halo.astroOpacity * hf * (b.selected === 'halo' ? 1.35 : 1);
    setAura(b, b.auraBaseOpacity * hf * (b.selected === 'halo' ? 1.35 : 1), selHalo);
    if (b.gHalo) b.gHalo.scale.setScalar(o.haloScale != null ? o.haloScale : 1);

    for (var vi = 0; vi < b.veilMats.length; vi++) {
      var vm = b.veilMats[vi];
      if (vm.uniforms.uTime) vm.uniforms.uTime.value = S.time;
      vm.uniforms.uReveal.value = o.veilReveal != null ? o.veilReveal : 1;
      vm.uniforms.uHi.value = b.selected === 'veil' ? 1 : 0;
    }
    if (b.cockpitGlow) {
      b.cockpitGlow.visible = ho > 0.01 && b.parts.cockpit && !b.gCockpitV2;
      b.cockpitGlow.material.opacity = 0.36 * ho;
    }
    if (b.dockFlash) {
      var fl = o.flash != null ? o.flash : 0;
      b.dockFlash.material.opacity = fl;
      b.dockFlash.visible = fl > 0.01;
      b.dockFlash.scale.set(6 + fl * 6, 6 + fl * 6, 1);
    }
  }

  function seqLabel(b, t) {
    var L = CFG[b.id].seqLabels;
    if (t < 2.6) return L[0];
    if (t < 4.4) return L[1];
    if (t < 6.0) return L[2];
    if (t < 7.6) return L[3];
    if (t < 9.5) return L[4];
    return L[5];
  }
  function applySequence(b, t) {
    var bodyP = easeOut(clamp01(t / 2.6));
    var hp = easeInOut(clamp01((t - 2.6) / 1.8));
    var hl = easeInOut(clamp01((t - 4.4) / 1.6));
    var vp = easeInOut(clamp01((t - 6.0) / 1.6));
    var sp = easeInOut(clamp01((t - 7.6) / 1.8));
    var flash = t > 9.25 && t < 9.85 ? Math.sin(Math.PI * (t - 9.25) / 0.6) : 0;
    b.explode = 1; b.hatch = 1 - hp;
    applyTransforms(b, performance.now(), {
      explode: 1, bodyY: (1 - bodyP) * 30, hatch: 1 - hp,
      swordE: 1 - sp, swordHidden: sp <= 0.001,
      haloE: 1 - hl, haloVis: hl, haloAura: hl, haloScale: 0.9 + 0.1 * hl,
      veilE: 0, veilVis: vp, veilScaleY: 0.06 + 0.94 * vp, veilReveal: vp,
      flash: flash
    });
  }
  function finishSequence(b) {
    b.seq.playing = false; b.seq.paused = false; b.seq.t = b.seq.dur;
    b.explode = 0; b.explodeTarget = 0; b.hatch = 0; b.hatchTarget = 0; b.hatchManual = false;
    if (el.slider) el.slider.disabled = false;
    applyTransforms(b, performance.now());
    if (el.seqBar) el.seqBar.classList.remove('on');
    syncHud(true);
  }
  function stopSequence() { var b = curBay(); if (b.seq.playing) finishSequence(b); return true; }
  /* QA·시연용 — 시퀀스 지정 시각으로 즉시 이동 (pause=true 면 해당 시각에 고정) */
  function seekSequence(t, pause) {
    var b = curBay();
    if (!b.ready) return false;
    b.selected = null; restoreHighlight(b); renderInfo();
    for (var i = 0; i < PART_LIST.length; i++) b.parts[PART_LIST[i]] = true;
    b.seq.playing = true; b.seq.paused = !!pause; b.seq.t = clamp(+t || 0, 0, b.seq.dur);
    if (el.slider) el.slider.disabled = true;
    if (el.seqBar) el.seqBar.classList.add('on');
    applySequence(b, b.seq.t); updateSeqHud(b); syncHud(true);
    return true;
  }
  function playSequence() {
    var b = curBay();
    if (!b.ready) return false;
    b.selected = null; restoreHighlight(b); renderInfo();
    for (var i = 0; i < PART_LIST.length; i++) b.parts[PART_LIST[i]] = true;
    b.seq.playing = true; b.seq.t = 0; b.seq.paused = false;
    if (el.slider) el.slider.disabled = true;
    if (el.seqBar) el.seqBar.classList.add('on');
    syncHud(true);
    return true;
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 10. 파츠 선택 · 하이라이트 · HUD
   * ══════════════════════════════════════════════════════════════════════════ */
  function restoreHighlight(b) {
    PART_LIST.forEach(function (pid) {
      var list = b.partMats[pid] || [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it.e && it.m.emissive) { it.m.emissive.copy(it.e); it.m.emissiveIntensity = it.ei; }
      }
    });
  }
  function selectPart(id) {
    var b = curBay();
    if (id && PART_LIST.indexOf(id) < 0) id = null;
    if (id && !b.parts[id]) { b.parts[id] = true; }
    b.selected = id;
    restoreHighlight(b);
    if (id) {
      var list = b.partMats[id] || [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it.e && it.m.emissive) { it.m.emissive.setHex(0x8a6420); it.m.emissiveIntensity = Math.max(it.ei, 0.55); }
      }
    }
    applyTransforms(b, performance.now());
    renderInfo();
    syncHud(true);
  }
  function renderInfo() {
    if (!el.info) return;
    var b = curBay();
    if (!b.selected) { el.info.classList.remove('on'); el.info.innerHTML = ''; return; }
    var m = PARTS_META[b.id][b.selected];
    if (!m) { el.info.classList.remove('on'); el.info.innerHTML = ''; return; }
    el.info.innerHTML = '<button type="button" class="x" data-hg-deselect aria-label="선택 해제">✕</button>' +
      '<div class="ki">' + m.code + '</div>' +
      '<div class="ti">' + m.title + '</div>' +
      '<div class="ma">' + m.mat + '</div>' +
      '<div class="no">' + m.note + '</div>';
    el.info.classList.add('on');
  }

  var hudCache = { pct: -1, hatch: '', seq: '', parts: '', halo: '' };
  function syncHud(force) {
    var b = curBay();
    if (!el.slider) return;
    var pct = b.seq.playing ? Math.round(clamp01(b.seq.t / b.seq.dur) * 100) : Math.round(b.explodeTarget * 100);
    if (force || pct !== hudCache.pct) {
      hudCache.pct = pct;
      if (el.pct) el.pct.textContent = pct + '%';
      if (!b.seq.playing) el.slider.value = String(pct);
    }
    var hk = b.seq.playing ? '' : (hatchTargetNow(b) > 0.5 ? 'close' : 'open');
    if (force || hk !== hudCache.hatch) {
      hudCache.hatch = hk;
      if (el.hatch) {
        el.hatch.textContent = hk === 'close' ? '◆ 흉부 해치 닫기' : '◇ 흉부 해치 열기';
        el.hatch.classList.toggle('on', hk === 'close');
        el.hatch.setAttribute('aria-pressed', hk === 'close' ? 'true' : 'false');
        el.hatch.disabled = b.seq.playing || !b.ready;
      }
    }
    var sk = b.seq.playing ? 'stop' : 'play';
    if (force || sk !== hudCache.seq) {
      hudCache.seq = sk;
      if (el.seq) { el.seq.textContent = sk === 'stop' ? '■ 조립 중지' : '▶ 순차 조립 재생'; el.seq.classList.toggle('on', sk === 'stop'); el.seq.disabled = !b.ready; }
    }
    /* v4.1 2단계 광배 — 「✧ 광배 각성」 버튼(1호기 전용) */
    var hl = (b.id === 'aurelion' && b.haloStage === 'awakened') ? 'awk' : 'idle';
    if (force || hl !== hudCache.halo) {
      hudCache.halo = hl;
      if (el.haloBtn) {
        el.haloBtn.textContent = hl === 'awk' ? '✧ 광배 6겹 (각성)' : '✧ 광배 각성';
        el.haloBtn.classList.toggle('on', hl === 'awk');
        el.haloBtn.setAttribute('aria-pressed', hl === 'awk' ? 'true' : 'false');
        el.haloBtn.disabled = b.id !== 'aurelion' || !b.ready;
        el.haloBtn.style.display = b.id === 'aurelion' ? '' : 'none';
      }
    }
    var pk = b.id + '|' + PART_LIST.map(function (p) { return b.parts[p] ? '1' : '0'; }).join('') + '|' + (b.selected || '');
    if (force || pk !== hudCache.parts) {
      hudCache.parts = pk;
      if (el.parts) {
        Array.prototype.forEach.call(el.parts.querySelectorAll('[data-hg-part]'), function (btn) {
          var id = btn.getAttribute('data-hg-part');
          btn.classList.toggle('on', !!b.parts[id]);
          btn.classList.toggle('off', !b.parts[id]);
          btn.setAttribute('aria-pressed', b.parts[id] ? 'true' : 'false');
        });
      }
      if (el.seg) {
        Array.prototype.forEach.call(el.seg.querySelectorAll('[data-bg]'), function (btn) {
          btn.classList.toggle('on', btn.getAttribute('data-bg') === b.backdrop);
        });
      }
    }
  }
  function updateSeqHud(b) {
    var p = clamp01(b.seq.t / b.seq.dur);
    if (el.seqFill) el.seqFill.style.width = (p * 100).toFixed(1) + '%';
    if (el.seqTxt) el.seqTxt.textContent = seqLabel(b, b.seq.t);
    hudCache.pct = -1;
    syncHud();
  }
  function rebuildPartsHud(b) {
    if (!el.parts) return;
    var ph = '<span class="lb">파츠</span>';
    for (var i = 0; i < PART_LIST.length; i++) {
      var p = PART_LIST[i];
      ph += '<button type="button" class="hg-chip on" data-hg-part="' + p + '" aria-pressed="true">' + PARTS_META[b.id][p].label + '</button>';
    }
    el.parts.innerHTML = ph;
    hudCache.parts = '';
  }
  function updateBayTexts(b) {
    var c = CFG[b.id];
    if (el.kicker) el.kicker.textContent = c.kicker;
    if (el.title) el.title.innerHTML = c.title;
    if (el.sub) el.sub.textContent = c.sub;
    if (el.seg) el.seg.style.display = (b.v3 ? 'none' : '');   /* v3 신전에는 후면 배경 스크린이 없다 — 배경 버튼 숨김 */
    if (el.dock) el.dock.setAttribute('aria-label', c.dockAria);
    if (el.loadTxt && !b.ready) el.loadTxt.textContent = c.shortName + ' 전개 중…';
  }

  function setExplode(v, opts) {
    opts = opts || {};
    var b = curBay();
    if (b.seq.playing) return false;
    b.explodeTarget = clamp01(+v || 0);
    b.hatchManual = null;
    if (opts.immediate) { b.explode = b.explodeTarget; b.hatch = hatchTargetNow(b); applyTransforms(b, performance.now()); }
    syncHud(true);
    return true;
  }
  function setHatch(v) {
    var b = curBay();
    if (b.seq.playing) return false;
    b.hatchManual = v == null ? null : !!v;
    syncHud(true);
    return true;
  }
  function toggleHatch() { var b = curBay(); return setHatch(!(hatchTargetNow(b) > 0.5)); }
  function setPart(id, on) {
    var b = curBay();
    if (PART_LIST.indexOf(id) < 0) return false;
    b.parts[id] = !!on;
    if (!on && b.selected === id) { b.selected = null; renderInfo(); }
    applyTransforms(b, performance.now());
    syncHud(true);
    return true;
  }
  function togglePart(id) { var b = curBay(); return setPart(id, !b.parts[id]); }
  function setBackdrop(id) {
    var b = curBay();
    if (!(id in CFG[b.id].backdrops)) return false;
    b.backdrop = id;
    if (id === 'hangar' || id === 'dock') applyBackdrop(b, id);
    else if (b.backdropTex[id]) applyBackdrop(b, id); else loadBackdrop(b, id);
    syncHud(true);
    return true;
  }
  function resetView(b) {
    var V = VIEWS[b.id];
    var w = (renderer && renderer.domElement.clientWidth) || window.innerWidth || 1440;
    var h = (renderer && renderer.domElement.clientHeight) || window.innerHeight || 900;
    var portrait = (w / h) < 0.9;
    var dist = portrait ? V.portraitDist : V.dist, ty = portrait ? V.portraitTy : V.ty;
    var pitch = (portrait && V.portraitPitch != null) ? V.portraitPitch : V.pitch;
    S.view = { theta: V.theta, pitch: pitch, dist: dist, tx: 0, ty: ty, tz: 0 };
    S.goal = { theta: V.theta, pitch: pitch, dist: dist, tx: 0, ty: ty, tz: 0 };
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 11. 배경 (1호기 곡면 스크린 · 기존 4종 보존) · 반사 패스 · 카메라 · 틱
   * ══════════════════════════════════════════════════════════════════════════ */
  function loadBackdrop(b, id, cb) {
    if (id === 'hangar' || !CFG.aurelion.backdrops[id]) { if (cb) cb(); return; }
    if (b.backdropTex[id] || !backdropLoader) { if (cb) cb(); return; }
    backdropLoader.load(CFG.aurelion.backdropBase + CFG.aurelion.backdrops[id], function (t) {
      t.encoding = THREE.sRGBEncoding; b.backdropTex[id] = t;
      if (cb) cb();
      if (b.backdrop === id) applyBackdrop(b, id);
    }, undefined, function () { /* 배경 실패는 치명적이지 않다 */ });
  }
  function applyBackdrop(b, id) {
    if (!b.backdropMat) return;
    if (id === 'hangar') {
      b.backdropMat.uniforms.uArt.value = 0;
      return;
    }
    var t = b.backdropTex[id]; if (!t) return;
    b.backdropMat.uniforms.uMap.value = t;
    b.backdropMat.uniforms.uArt.value = 1;
    b.backdropMat.uniforms.uArtAspect.value = (id === 'city') ? 1.333 : 0.8;
  }

  function updateReflection(b) {
    if (b.v3 && b.v3.reflection) {
      b.v3.reflection.update(renderer, hScene, hCam, { x: S.view.tx, y: S.view.ty, z: S.view.tz }, !!b.seq.playing);
      return;
    }
    if (!b.reflection || !b.waterMat || !b.water) return;
    var rt = b.reflection, cam = hCam, v = S.view, wy = SELENE_WATER_Y;
    if (!b.reflCam) b.reflCam = new THREE.PerspectiveCamera(42, 1, 0.1, 600);
    var rc = b.reflCam;
    rc.fov = cam.fov; rc.aspect = cam.aspect; rc.near = 0.1; rc.far = 600;
    rc.position.set(cam.position.x, 2 * wy - cam.position.y, cam.position.z);
    rc.up.set(0, 1, 0);
    rc.lookAt(v.tx, 2 * wy - v.ty, v.tz);
    rc.updateProjectionMatrix(); rc.updateMatrixWorld(true);
    var m = b.waterMat.uniforms.uTexMatrix.value;
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    m.multiply(rc.projectionMatrix); m.multiply(rc.matrixWorldInverse);
    var prevVis = [];
    b.reflHidden.forEach(function (o) { if (o) { prevVis.push(o.visible); o.visible = false; } });
    var prevRT = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    renderer.render(hScene, rc);
    renderer.setRenderTarget(prevRT);
    b.reflHidden.forEach(function (o, i) { if (o) o.visible = prevVis[i]; });
  }

  function applyHCamera() {
    var w = renderer.domElement.clientWidth || window.innerWidth;
    var h = renderer.domElement.clientHeight || window.innerHeight;
    var asp = w / Math.max(1, h);
    if (Math.abs(hCam.aspect - asp) > 1e-4) hCam.aspect = asp;
    var VV = VIEWS[S.bay || 'aurelion'];
    hCam.fov = asp < 0.9 ? (VV.portraitFov || 46) : (VV.fov || 42);
    hCam.updateProjectionMatrix();
    var v = S.view, cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
    hCam.position.set(v.tx + v.dist * cp * Math.sin(v.theta), v.ty + v.dist * sp, v.tz + v.dist * cp * Math.cos(v.theta));
    hCam.lookAt(v.tx, v.ty, v.tz);
    hCam.updateMatrixWorld();
  }

  function tick(dt, now) {
    if (!S.active || !hScene) return;
    var b = curBay();
    S.time += dt;
    var k = 1 - Math.exp(-dt * 8.5);
    S.view.theta += (S.goal.theta - S.view.theta) * k;
    S.view.pitch += (S.goal.pitch - S.view.pitch) * k;
    S.view.dist += (S.goal.dist - S.view.dist) * k;
    S.view.ty += (S.goal.ty - S.view.ty) * k;
    if (S.goal.tx != null) S.view.tx += (S.goal.tx - S.view.tx) * k;
    if (S.goal.tz != null) S.view.tz += (S.goal.tz - S.view.tz) * k;
    applyHCamera();

    if (b.ready) {
      if (b.seq.playing) {
        if (!b.seq.paused) {
          b.seq.t += dt;
          applySequence(b, b.seq.t);
          updateSeqHud(b);
          if (b.seq.t >= b.seq.dur + 0.22) finishSequence(b);
        }
      } else {
        b.hatchTarget = hatchTargetNow(b);
        var ke = 1 - Math.exp(-dt * 9.0), kh = 1 - Math.exp(-dt * 5.2);
        b.explode += (b.explodeTarget - b.explode) * ke; if (Math.abs(b.explodeTarget - b.explode) < 0.0008) b.explode = b.explodeTarget;
        b.hatch += (b.hatchTarget - b.hatch) * kh; if (Math.abs(b.hatchTarget - b.hatch) < 0.0008) b.hatch = b.hatchTarget;
        applyTransforms(b, now);
        var pctNow = Math.round(b.explodeTarget * 100);
        if (pctNow !== hudCache.pct && !(el.slider && el.slider.matches && el.slider.matches(':active'))) { hudCache.pct = pctNow; if (el.pct) el.pct.textContent = pctNow + '%'; }
      }
    } else if (b.gBody) {
      applyTransforms(b, now);
    }

    updateArms(b);
    if (b.v3) { adaptV3Mood(b); b.v3.update(S.time); }      // v3: 몰입 키트 보정 + 광배·기치·광선·수정 셰이더 갱신

    if (b.id === 'aurelion' && b.backdropMat) b.backdropMat.uniforms.uShift.value = (S.view.theta - 0.44) * 0.012;
    for (var bi = 0; bi < b.beamMats.length; bi++) b.beamMats[bi].uniforms.uTime.value = S.time;
    if (b.waterMat) b.waterMat.uniforms.uTime.value = S.time;
    for (var mi = 0; mi < b.mist.length; mi++) {
      var mm = b.mist[mi];
      mm.mesh.rotation.z += dt * mm.spin;
      mm.mesh.position.x = mm.baseX + Math.sin(S.time * 0.07 + mm.ph) * 1.8;
      mm.mesh.position.z = mm.baseZ + Math.cos(S.time * 0.05 + mm.ph) * 1.6;
    }
    if (b.dust) b.dust.rotation.y += dt * 0.008;

    /* 몰입 키트 날씨 — 강설/성진 파티클 낙하 (snow + stardust > 0 일 때만) */
    if (b.snow) {
      var ws = b.snowState;
      var wvis = (ws.snow + ws.stardust) > 0.01;
      if (b.snow.visible !== wvis) b.snow.visible = wvis;
      if (wvis) {
        b.snow.material.opacity = Math.min(1, 0.98 * ws.snow + 0.85 * ws.stardust);
        b.snow.material.size = 0.38 + 0.14 * Math.max(ws.snow, ws.stardust);
        var sarr = b.snow.geometry.attributes.position.array;
        var fallV = ws.fall, driftV = ws.drift;
        for (var sp = 0; sp < sarr.length; sp += 3) {
          var yv = sarr[sp + 1] - fallV * dt * (0.65 + 0.7 * (((sp / 3) | 0) % 6) / 6);
          if (yv < 0.15) yv += 30.5;
          sarr[sp + 1] = yv;
          sarr[sp] += Math.sin(S.time * 0.65 + sp * 0.37) * driftV * dt;
        }
        b.snow.geometry.attributes.position.needsUpdate = true;
      }
    }

    if (b.partsLoaded && b.prewarmStep < 4) prewarmApply(b);

    if (b.gCockpitV2 && b.gCockpitV2.visible) {
      if (b.ckGyros[0]) b.ckGyros[0].rotation.y += dt * 0.45;
      if (b.ckGyros[1]) b.ckGyros[1].rotation.z += dt * 0.30;
    }
    /* v4.1 별에너지 코어 — 자이로 링 3중 역회전(로컬 Z · 몸체 파츠를 끄면 드러난다) */
    if (b.gyros.length && b.nodes.core && b.nodes.core.visible) {
      var gsp = [0.22, -0.16, 0.11];
      for (var gk = 0; gk < b.gyros.length; gk++) b.gyros[gk].rotation.z += dt * gsp[gk % 3];
    }

    if (b.id === 'selene' && b.ready && b.waterMat) {
      b.reflFrame++;
      if (b.reflFrame % 3 === 1 || b.seq.playing) updateReflection(b);
    }

    renderer.render(hScene, hCam);
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 12. 포인터 (오비트 · 핀치 · 휠 · 파츠 탭 피킹)
   * ══════════════════════════════════════════════════════════════════════════ */
  function visibleChain(o) {
    var p = o;
    while (p) { if (p.visible === false) return false; p = p.parent; }
    return true;
  }
  var ray = null, ndc = null;
  function pickAt(px, py) {
    var b = curBay();
    if (!b.pickables.length) return;
    if (!ray) { ray = new THREE.Raycaster(); ndc = new THREE.Vector2(); }
    var rect = canvas.getBoundingClientRect();
    ndc.set(((px - rect.left) / rect.width) * 2 - 1, -((py - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, hCam);
    var hits = ray.intersectObjects(b.pickables, false);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      if (!visibleChain(o)) continue;
      var id = o.userData.hgPart;
      if (id && b.parts[id]) { selectPart(id); return; }
    }
    selectPart(null);
  }

  function bindCanvas() {
    var ptrs = new Map(), drag = null, pinch0 = null;
    function lim() { return VIEWS[S.bay || 'aurelion']; }
    canvas.addEventListener('pointerdown', function (e) {
      if (!S.active) return;
      canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false };
      else if (ptrs.size === 2) {
        var a = Array.from(ptrs.values());
        pinch0 = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), dist: S.goal.dist }; drag = null;
      }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!S.active) return;
      var p = ptrs.get(e.pointerId); if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      var V = lim();
      if (ptrs.size === 1 && drag) {
        if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 5) drag.moved = true;
        if (drag.moved) {
          S.goal.theta = clamp(S.goal.theta - dx * 0.0052, V.thetaMin, V.thetaMax);
          S.goal.pitch = clamp(S.goal.pitch + dy * 0.0042, V.pitchMin, V.pitchMax);
        }
      } else if (ptrs.size === 2 && pinch0) {
        var a = Array.from(ptrs.values());
        var d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (d > 0) S.goal.dist = clamp(pinch0.dist * (pinch0.d / d), V.distMin, V.distMax);
      }
    });
    function up(e) {
      if (!S.active) { ptrs.delete(e.pointerId); return; }
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch0 = null;
      if (ptrs.size === 0) {
        if (drag && !drag.moved && performance.now() - drag.t < 650) pickAt(e.clientX, e.clientY);
        drag = null;
      }
    }
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) {
      if (!S.active) return;
      e.preventDefault();
      var V = lim();
      S.goal.dist = clamp(S.goal.dist * Math.exp(e.deltaY * 0.0009), V.distMin, V.distMax);
    }, { passive: false });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 13. HUD 바인딩 · 초기화 · 베이 전환 · 공개 API
   * ══════════════════════════════════════════════════════════════════════════ */
  function bindHud() {
    el.hangar = document.getElementById('hangar');
    el.kicker = document.getElementById('hgKicker');
    el.title = document.getElementById('hgTitle');
    el.sub = document.getElementById('hgSub');
    el.dock = document.getElementById('hgDock');
    el.back = document.getElementById('hgBack');
    el.slider = document.getElementById('hgExplode');
    el.pct = document.getElementById('hgPct');
    el.hatch = document.getElementById('hgHatch');
    el.seq = document.getElementById('hgSeq');
    el.haloBtn = document.getElementById('hgHalo');
    el.parts = document.getElementById('hgParts');
    el.seg = document.getElementById('hgBg');
    el.seqBar = document.getElementById('hgSeqBar');
    el.seqFill = document.getElementById('hgSeqFill');
    el.seqTxt = document.getElementById('hgSeqTxt');
    el.info = document.getElementById('hgInfo');
    el.load = document.getElementById('hgLoad');
    el.loadTxt = document.getElementById('hgLoadTxt');
    el.loadPct = document.getElementById('hgLoadPct');
    if (!el.parts) return;

    el.parts.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-hg-part]') : null;
      if (btn) togglePart(btn.getAttribute('data-hg-part'));
    });
    if (el.seg) {
      el.seg.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-bg]') : null;
        if (btn) setBackdrop(btn.getAttribute('data-bg'));
      });
    }
    if (el.back) el.back.addEventListener('click', function () { if (window.__arka && window.__arka.exitHangar) window.__arka.exitHangar(); });
    if (el.slider) el.slider.addEventListener('input', function () { setExplode(+el.slider.value / 100); });
    if (el.hatch) el.hatch.addEventListener('click', function () { toggleHatch(); });
    if (el.seq) el.seq.addEventListener('click', function () { var b = curBay(); if (b.seq.playing) stopSequence(); else playSequence(); });
    if (el.haloBtn) el.haloBtn.addEventListener('click', function () { toggleHaloStage(); });
    if (el.info) el.info.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('[data-hg-deselect]') : null;
      if (btn) selectPart(null);
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
   * 격납고 v3 (① 원형 태양신전 · ② 초승달 크리스털 사선형) 마운트 어댑터
   *   — arka-cluster/hangar/v3/ 모듈(ArkaHangarV3)을 기존 베이/암/파츠/몰입 키트 계약에 연결한다.
   *   — 구 buildSilo / buildDock(v2)은 롤백용으로 그대로 보존(미호출).
   * ══════════════════════════════════════════════════════════════════════════ */
  function mountV3Bay(b, built) {
    b.v3 = built;
    b.arch = built.group;                 // enter() 의 arch.visible 토글 · 정비 암 부착 대상
    hScene.add(built.group);
    built.lights.forEach(function (l) {
      hScene.add(l); if (l.target) hScene.add(l.target);
      l.visible = false;                  // applyBayLook(id) 에서 해당 베이만 ON
    });
    b.beamMats = built.beamMats;          // tick() 의 uTime 루프 그대로 동작
    b.dust = built.dust;                  // tick() 의 dust.rotation.y + built.update() 이중 회전(무해)
    if (b.id === 'selene') {
      b.waterMat = built.floorMat;        // uTime · uRipple* 호환 유니폼 보유 → immersion-controller/stats() 호환
      b.water = built.floorMat;           // stats().water 불리언용 truthy
      built.reflection.ensure(renderer);
      b.reflection = built.reflection.rt; // 컨텍스트 복구 코드(bb.reflection.texture) 호환
    }
    attachV3WeatherSnow(b, built);
    installV3ImmersionShim(b, built);
    return built;
  }

  /* 몰입 키트 날씨(강설·성진) 파티클을 v3 그룹에 재부착 — 기존 buildDock 과 동일 규격 · 추가 텍스처 0(라디얼 먼지 텍스처 재사용) */
  function attachV3WeatherSnow(b, built) {
    var isAur = b.id === 'aurelion';
    var n = isAur ? 700 : 760, rnd = mulberry32(isAur ? 452001 : 881202);
    var pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      if (isAur) { var a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 42; pos[i * 3] = Math.cos(a) * r; pos[i * 3 + 1] = 0.4 + rnd() * 52; pos[i * 3 + 2] = Math.sin(a) * r; }
      else { pos[i * 3] = (rnd() * 2 - 1) * 24; pos[i * 3 + 1] = 0.4 + rnd() * 30.5; pos[i * 3 + 2] = -32 + rnd() * 66; }
    }
    var geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({ color: 0xe8f2ff, map: built.dust.material.map, size: 0.42, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, alphaTest: 0.004 });
    var pts = new THREE.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 5; pts.visible = false;
    built.group.add(pts); b.snow = pts;
  }

  /* ── 4대 몰입 키트(immersion-controller.js · 5b49c268) 호환 어댑터 ─────────────────────────
     immersion-controller 는 dbg() 의 keyLight/ambLight/renderer/scene.fog/scene.background 와
     b.beamMats[0].uniforms.uOpacity 를 구 v2 기준값(HANGAR_BASE)으로 매 프레임 덮어쓴다.
     v3 베이에서는 그 쓰기를 v3 기준값에 대한 비율로 환산해 v3 실광원 3(방향광·앰비언트·포인트)과
     v3 노출·안개·배경·광선에 적용하고, 구 공용 2광원은 0 으로 유지한다. (immersion-controller.js 무수정) */
  var V3_LEGACY = {
    aurelion: { keyHex: 0xffe8c6, ambHex: 0x4a4238, keyI: 1.04, ambI: 0.38, exp: 1.08, fogHex: 0x0c0a08, fogNear: 50, fogFar: 195, bgHex: 0x05070c, beamOp: 0.062 },
    selene:   { keyHex: 0xcfe3ff, ambHex: 0x354966, keyI: 1.08, ambI: 0.36, exp: 1.08, fogHex: 0x081320, fogNear: 44, fogFar: 185, bgHex: 0x050a12, beamOp: 0.017 }
  };
  function srgbLinChan(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function hexLinArr(hex) { return [srgbLinChan(((hex >> 16) & 255) / 255), srgbLinChan(((hex >> 8) & 255) / 255), srgbLinChan((hex & 255) / 255)]; }
  function near3(c, arr) { return Math.abs(c.r - arr[0]) < 1.5e-3 && Math.abs(c.g - arr[1]) < 1.5e-3 && Math.abs(c.b - arr[2]) < 1.5e-3; }
  function installV3ImmersionShim(b, built) {
    var L = V3_LEGACY[b.id];
    var base = {
      keyColor: built.lights[0].color.clone(), keyI: built.lights[0].intensity,
      ambColor: built.lights[1].color.clone(), ambI: built.lights[1].intensity,
      fogHex: [built.fog.color >>> 16 & 255, built.fog.color >>> 8 & 255, built.fog.color & 255].map(function (v) { return v / 255; }),
      bgHex: [built.bg >>> 16 & 255, built.bg >>> 8 & 255, built.bg & 255].map(function (v) { return v / 255; }),
      exp: built.exposure, fogNear: built.fog.near, fogFar: built.fog.far
    };
    var fogHexLinV3 = [srgbLinChan(base.fogHex[0]), srgbLinChan(base.fogHex[1]), srgbLinChan(base.fogHex[2])];
    var bgHexLinV3 = [srgbLinChan(base.bgHex[0]), srgbLinChan(base.bgHex[1]), srgbLinChan(base.bgHex[2])];
    function lightProxy(real, legacyHex, legacyI, baseColor, baseI) {
      var baseLin = hexLinArr(legacyHex);
      var proxyColor = new THREE.Color(); proxyColor.setRGB(baseLin[0], baseLin[1], baseLin[2]);
      var st = { i: legacyI };
      function sync() {
        real.color.setRGB(
          Math.min(2, baseColor.r * (proxyColor.r / Math.max(1e-5, baseLin[0]))),
          Math.min(2, baseColor.g * (proxyColor.g / Math.max(1e-5, baseLin[1]))),
          Math.min(2, baseColor.b * (proxyColor.b / Math.max(1e-5, baseLin[2])))
        );
        real.intensity = baseI * (st.i / legacyI);
      }
      var p = {};
      Object.defineProperty(p, 'color', { get: function () { return proxyColor; }, set: function (c) { proxyColor.copy(c); sync(); } });
      Object.defineProperty(p, 'intensity', { get: function () { return st.i; }, set: function (v) { st.i = v; sync(); } });
      p._reset = function () { st.i = legacyI; proxyColor.setRGB(baseLin[0], baseLin[1], baseLin[2]); };
      return p;
    }
    var im = built.imm = {
      legacy: L, base: base, lastFog: null, lastBg: null,
      keyLight: lightProxy(built.lights[0], L.keyHex, L.keyI, base.keyColor, base.keyI),
      ambLight: lightProxy(built.lights[1], L.ambHex, L.ambI, base.ambColor, base.ambI),
      fogHexLinV3: fogHexLinV3, bgHexLinV3: bgHexLinV3
    };
    im.reset = function () {
      built.lights[0].color.copy(base.keyColor); built.lights[0].intensity = base.keyI;
      built.lights[1].color.copy(base.ambColor); built.lights[1].intensity = base.ambI;
      im.keyLight._reset(); im.ambLight._reset();
      im.lastFog = null; im.lastBg = null;
      (built.beamMats || []).forEach(function (m) { if (m && m.uniforms && m.uniforms.uOpacity) m.uniforms.uOpacity.value = L.beamOp; });
    };
    /* 광선 uOpacity — immersion 이 구 기준값(0.062/0.017)으로 쓰므로 v3 기준값에 대한 비율로 환산 */
    (built.beamMats || []).forEach(function (m) {
      if (!m || !m.uniforms || !m.uniforms.uOpacity) return;
      var u = m.uniforms.uOpacity, v3Base = u.value, store = { v: v3Base };
      Object.defineProperty(u, 'value', {
        get: function () { return store.v; },
        set: function (v) { store.v = v3Base * (v / L.beamOp); }
      });
      u.value = L.beamOp;   /* setter 경유 → store.v = v3Base 로 초기화 */
    });
  }
  function adaptV3Mood(b) {
    var im = b.v3 && b.v3.imm; if (!im || !renderer) return;
    var L = im.legacy, base = im.base;
    var cur = renderer.toneMappingExposure;
    if (Math.abs(cur - base.exp) > 1e-4) renderer.toneMappingExposure = clamp(base.exp * (cur / L.exp), 0.25, 3.0);
    var fog = hScene.fog;
    if (fog) {
      if (Math.abs(fog.near - base.fogNear) > 1e-3) fog.near = base.fogNear * (fog.near / L.fogNear);
      if (Math.abs(fog.far - base.fogFar) > 1e-3) fog.far = base.fogFar * (fog.far / L.fogFar);
      var fc = fog.color;
      /* immersion 이 선형 기준값으로 덮어쓴 경우에만(빌더 기준 hex·직전 보정값과 다를 때) v3 안개색으로 비율 환산 */
      if (!near3(fc, base.fogHex) && !(im.lastFog && near3(fc, im.lastFog))) {
        var fl = hexLinArr(L.fogHex);
        fc.setRGB(
          Math.min(2, base.fogHex[0] * (fc.r / Math.max(1e-5, fl[0]))),
          Math.min(2, base.fogHex[1] * (fc.g / Math.max(1e-5, fl[1]))),
          Math.min(2, base.fogHex[2] * (fc.b / Math.max(1e-5, fl[2])))
        );
        im.lastFog = [fc.r, fc.g, fc.b];
      }
    }
    var bg = hScene.background;
    if (bg && bg.isColor && !near3(bg, base.bgHex) && !(im.lastBg && near3(bg, im.lastBg))) {
      var bl = hexLinArr(L.bgHex);
      bg.setRGB(
        Math.min(2, base.bgHex[0] * (bg.r / Math.max(1e-5, bl[0]))),
        Math.min(2, base.bgHex[1] * (bg.g / Math.max(1e-5, bl[1]))),
        Math.min(2, base.bgHex[2] * (bg.b / Math.max(1e-5, bl[2])))
      );
      im.lastBg = [bg.r, bg.g, bg.b];
    }
  }

  function ensureBayBuilt(b) {
    if (b.built) return;
    if (!b.root) { b.root = new THREE.Group(); b.root.name = 'unit_' + b.id; b.root.visible = false; hScene.add(b.root); }
    if (b.id === 'aurelion') {
      mountV3Bay(b, window.ArkaHangarV3.buildAurelionSunTemple(THREE, {}));
      buildArmsAurelion(b);          // v3 group 위에 부착
      buildHaloAurelion(b);
      buildVeilAurelion(b);
    } else {
      mountV3Bay(b, window.ArkaHangarV3.buildSeleneCrescentDock(THREE, {}));
      buildArmsSelene(b);            // 레일 빔 x ±28.5 · y 17.4 → v3 필라스터 안쪽 수용
    }
    b.built = true;
  }

  function applyBayLook(id) {
    var v3 = B[id] && B[id].v3;
    ['aurelion', 'selene'].forEach(function (k) {
      if (B[k].v3) B[k].v3.lights.forEach(function (l) { l.visible = (k === id); });
    });
    if (v3) {
      if (v3.imm) v3.imm.reset();
      hScene.background.setHex(v3.bg);
      hScene.fog.color.setHex(v3.fog.color); hScene.fog.near = v3.fog.near; hScene.fog.far = v3.fog.far;
      renderer.toneMappingExposure = v3.exposure;
      keyLight.intensity = 0; ambLight.intensity = 0;   /* 구 공용 2광원 OFF — v3 실광원 3(방향광+앰비언트+포인트)으로 대체 · 총 3 */
      return;
    }
    /* ↓ 기존 v2 분기(롤백용 그대로 유지) */
    if (id === 'aurelion') {
      hScene.background.setHex(0x05070c);
      hScene.fog.color.setHex(0x0c0a08); hScene.fog.near = 50; hScene.fog.far = 195;
      keyLight.color.setHex(0xffe8c6); keyLight.intensity = 1.04;
      keyLight.position.set(-7, 40, 14); keyLight.target.position.set(0, 10, 0); keyLight.target.updateMatrixWorld();
      ambLight.color.setHex(0x4a4238); ambLight.intensity = 0.38;
    } else {
      hScene.background.setHex(0x050a12);
      hScene.fog.color.setHex(0x081320); hScene.fog.near = 44; hScene.fog.far = 185;
      keyLight.color.setHex(0xcfe3ff); keyLight.intensity = 1.08;
      keyLight.position.set(-8, 42, 16); keyLight.target.position.set(0, 9.5, 0); keyLight.target.updateMatrixWorld();
      ambLight.color.setHex(0x354966); ambLight.intensity = 0.36;
    }
  }

  function init(r, c) {
    if (inited) return;
    renderer = r; canvas = c; inited = true;
    hScene = new THREE.Scene();
    hScene.background = new THREE.Color(0x05070c);
    hScene.fog = new THREE.Fog(0x0c0a08, 50, 195);
    hCam = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
    if (renderer) {
      ENV.aurelion = (window.ArkaHangarV3 ? ArkaHangarV3.buildStudioEnv(THREE, renderer, 'aurelion') : buildStudioEnv('aurelion'));
      ENV.selene = (window.ArkaHangarV3 ? ArkaHangarV3.buildStudioEnv(THREE, renderer, 'selene') : buildStudioEnv('selene'));
      hScene.environment = ENV.aurelion;
    }
    keyLight = new THREE.DirectionalLight(0xffe8c6, 1.04);
    keyLight.position.set(-7, 40, 14); keyLight.target.position.set(0, 10, 0);
    hScene.add(keyLight); hScene.add(keyLight.target);
    ambLight = new THREE.AmbientLight(0x4a4238, 0.44);
    hScene.add(ambLight);
    backdropLoader = new THREE.TextureLoader();
    fileLoader = new THREE.FileLoader();
    /* 컨텍스트 복구 시 PMREM 환경맵(렌더 타깃 텍스처) 재생성 — 복구 후 환경광 소실 방지 */
    if (canvas && canvas.addEventListener) {
      canvas.addEventListener('webglcontextrestored', function () {
        if (!inited || !renderer) return;
        /* ① r147은 복구 후 텍스처·버퍼를 자동 재업로드하지 않는다 — ENV 재생성보다 먼저 씬 전체 재업로드를 강제한다
              (v3 격납고: 셰이더 머티리얼·인스턴스·모든 맵 포함. 이 단계가 실패해도 아래로 계속) */
        try {
          var geos = {}, texs = {}, mats = {};
          var mapKeys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'displacementMap', 'specularMap'];
          hScene.traverse(function (o) {
            if (o.geometry && !geos[o.geometry.uuid]) { geos[o.geometry.uuid] = 1; try { o.geometry.dispose(); } catch (e) {} }
            if (o.isInstancedMesh && o.instanceMatrix) o.instanceMatrix.needsUpdate = true;
            var ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
            ms.forEach(function (m) {
              if (!m) return;
              mapKeys.forEach(function (k) { if (m[k] && m[k].isTexture && !texs[m[k].uuid]) { texs[m[k].uuid] = 1; m[k].needsUpdate = true; } });
              if (m.uniforms) { Object.keys(m.uniforms).forEach(function (uk) { var uv = m.uniforms[uk] && m.uniforms[uk].value; if (uv && uv.isTexture && !texs[uv.uuid]) { texs[uv.uuid] = 1; uv.needsUpdate = true; } }); }
              if (mats[m.uuid]) return; mats[m.uuid] = 1;
              m.needsUpdate = true;
            });
          });
        } catch (e) { /* 무시 */ }
        /* ② ENV 스튜디오 환경맵 재생성 (v3: ArkaHangarV3.buildStudioEnv) — 실패 시 구 빌더로 폴백 */
        try {
          ENV.aurelion = (window.ArkaHangarV3 ? ArkaHangarV3.buildStudioEnv(THREE, renderer, 'aurelion') : buildStudioEnv('aurelion'));
          ENV.selene = (window.ArkaHangarV3 ? ArkaHangarV3.buildStudioEnv(THREE, renderer, 'selene') : buildStudioEnv('selene'));
          if (S.bay) hScene.environment = ENV[S.bay];
        } catch (e) {
          try { ENV.aurelion = buildStudioEnv('aurelion'); ENV.selene = buildStudioEnv('selene'); if (S.bay) hScene.environment = ENV[S.bay]; } catch (e2) {}
        }
        /* ③ 현재 베이 어댑터(v2 반사 유니폼 · v3 반사 RT/셰이더/몰입 키트 프록시) 재연결 */
        try {
          var bb = curBay();
          if (bb && bb.waterMat && bb.reflection) bb.waterMat.uniforms.uRefl.value = bb.reflection.texture;
          if (bb && bb.v3) {
            if (bb.v3.floorMat) { bb.v3.floorMat.needsUpdate = true; }
            if (bb.v3.reflection && bb.v3.reflection.ensure) bb.v3.reflection.ensure(renderer);
            if (bb.v3.imm && bb.v3.imm.reset) bb.v3.imm.reset();
            applyBayLook(bb.id);
          }
        } catch (e) { /* 무시 */ }
      }, false);
    }
    bindHud();
    if (canvas) bindCanvas();
    resetView(B.aurelion);
  }

  function enter(bayId) {
    var id = (bayId === 'selene') ? 'selene' : 'aurelion';
    var b = B[id];
    S.bay = id; S.active = true; S.time = 0;
    if (B[id].haloRings && B[id].haloRings.length) B[id].haloT0 = -10;   /* 재입장 — 각성 상태면 전개 완료 상태로 */
    ensureBayBuilt(b);
    hScene.environment = ENV[id];
    applyBayLook(id);
    if (B.aurelion.arch) B.aurelion.arch.visible = (id === 'aurelion');
    if (B.selene.arch) B.selene.arch.visible = (id === 'selene');
    if (B.aurelion.root) B.aurelion.root.visible = (id === 'aurelion');
    if (B.selene.root) B.selene.root.visible = (id === 'selene');
    resetView(b);
    var hg = document.getElementById('hangar');
    if (hg) { hg.setAttribute('aria-hidden', 'false'); hg.classList.toggle('bay-selene', id === 'selene'); }
    updateBayTexts(b);
    rebuildPartsHud(b);
    b.selected = null; renderInfo();
    if (id === 'aurelion') {
      if (b.backdrop !== 'hangar') loadBackdrop(b, b.backdrop, function () { if (b.backdrop !== 'hangar') applyBackdrop(b, b.backdrop); });
      applyBackdrop(b, b.backdrop);
    }
    if (b.ready) {
      if (el.load) el.load.classList.add('done');
      applyTransforms(b, performance.now());
    } else {
      if (el.load) el.load.classList.remove('done');
      startLoad(b);
    }
    applyTransforms(b, performance.now());
    syncHud(true);
  }

  function leave() {
    var b = curBay();
    if (b.seq.playing) finishSequence(b);
    S.active = false;
    var hg = document.getElementById('hangar');
    if (hg) hg.setAttribute('aria-hidden', 'true');
  }

  function stats() {
    var b = curBay();
    var armsInfo = b.arms.map(function (a) { return { id: a.id, role: a.role, reach: +a.reach.toFixed(2), root: [+a.root.position.x.toFixed(2), +a.root.position.y.toFixed(2), +a.root.position.z.toFixed(2)], target: [+a.target.x.toFixed(2), +a.target.y.toFixed(2), +a.target.z.toFixed(2)] }; });
    return {
      bay: b.id, active: S.active, ready: b.ready, loading: b.loading, loadPct: b.loadPct, loadError: b.loadError, prewarmStep: b.prewarmStep, partsLoaded: !!b.partsLoaded,
      explode: +b.explode.toFixed(3), explodeTarget: b.explodeTarget,
      hatch: +b.hatch.toFixed(3), hatchTarget: b.hatchTarget, hatchManual: b.hatchManual, hatchOpen: b.hatch > 0.98,
      hatchDoorL: b.nodes.doorL ? +(b.nodes.doorL.position.x - (b.nodes.doorLBase ? b.nodes.doorLBase.x : 0)).toFixed(3) : null,
      hatchDoorR: b.nodes.doorR ? +(b.nodes.doorR.position.x - (b.nodes.doorRBase ? b.nodes.doorRBase.x : 0)).toFixed(3) : null,
      seq: { playing: b.seq.playing, t: +b.seq.t.toFixed(2), dur: b.seq.dur, phase: seqLabel(b, b.seq.t) },
      parts: { shell: b.parts.shell, hatch: b.parts.hatch, rails: b.parts.rails, cockpit: b.parts.cockpit, sword: b.parts.sword, halo: b.parts.halo, veil: b.parts.veil },
      selected: b.selected, backdrop: b.backdrop, backdropReady: b.backdrop === 'hangar' || b.backdrop === 'dock' || !!b.backdropTex[b.backdrop],
      camera: { theta: +S.view.theta.toFixed(3), pitch: +S.view.pitch.toFixed(3), dist: +S.view.dist.toFixed(1) },
      calls: renderer ? renderer.info.render.calls : 0, tris: renderer ? renderer.info.render.triangles : 0,
      points: renderer ? renderer.info.render.points : 0,
      geometries: renderer ? renderer.info.memory.geometries : 0, textures: renderer ? renderer.info.memory.textures : 0,
      programs: renderer && renderer.info.programs ? renderer.info.programs.length : 0,
      lights: (b.v3 ? b.v3.lights.length : 2), model: CFG[b.id].models.master || CFG[b.id].models.body,
      /* v4.1 마스터(1호기) — 2단계 광배 · 콕핏 v3 · 별에너지 코어 · 자세 가중치 */
      unit1Master: !!b.master, haloStage: b.id === 'aurelion' ? b.haloStage : null, poseW: +(b.poseW != null ? b.poseW : 1).toFixed(3),
      interiorV3: !!(b.nodes.cockpit && b.id === 'aurelion'), interiorVisible: !!(b.nodes.cockpit && b.nodes.cockpit.visible),
      coreVisible: !!(b.nodes.core && b.nodes.core.visible), swordNode: !!(b.nodes.sword && b.nodes.sword.visible),
      cockpitV2: !!b.gCockpitV2, cockpitV2Visible: !!(b.gCockpitV2 && b.gCockpitV2.visible), v1CockpitMeshes: b.v1CockpitMeshes.length,
      cockpitV2RawMeshes: b.v2RawMeshes, cockpitV2MergedMeshes: b.v2MergedMeshes,
      arms: armsInfo, armCount: b.arms.length,
      water: !!b.water, reflection: !!b.reflection, reflFrame: b.reflFrame,
      snow: !!b.snow, snowVisible: !!(b.snow && b.snow.visible), snowAmount: +(b.snow ? b.snowState.snow : 0), stardustAmount: +(b.snow ? b.snowState.stardust : 0),
      rippleIntensity: b.waterMat ? +b.waterMat.uniforms.uRippleIntensity.value : 0,
      partsMeta: PART_LIST
    };
  }

  function setView(v) {
    v = v || {};
    var V = VIEWS[S.bay || 'aurelion'];
    if (v.theta != null) { S.goal.theta = clamp(v.theta, V.thetaMin, V.thetaMax); }
    if (v.pitch != null) { S.goal.pitch = clamp(v.pitch, V.pitchMin, V.pitchMax); }
    if (v.dist != null) { S.goal.dist = clamp(v.dist, V.distMin, V.distMax); }
    if (v.ty != null) { S.goal.ty = v.ty; }
    if (v.immediate) { S.view.theta = S.goal.theta; S.view.pitch = S.goal.pitch; S.view.dist = S.goal.dist; S.view.ty = S.goal.ty; }
    return { theta: S.goal.theta, pitch: S.goal.pitch, dist: S.goal.dist, ty: S.goal.ty };
  }

  window.ARKA_HANGAR = {
    init: init, enter: enter, leave: leave, tick: tick, stats: stats,
    isActive: function () { return S.active; },
    isReady: function () { var b = curBay(); return !!b.ready; },
    bay: function () { return S.bay; },
    setExplode: setExplode, setHatch: setHatch, toggleHatch: toggleHatch,
    setPart: setPart, togglePart: togglePart,
    playSequence: playSequence, stopSequence: stopSequence, seekSequence: seekSequence,
    setHaloStage: setHaloStage, toggleHaloStage: toggleHaloStage,
    setBackdrop: setBackdrop, selectPart: selectPart, resetView: function () { resetView(curBay()); }, setView: setView,
    state: stats,
    debugNodes: function () {
      var b = curBay();
      function info(n) {
        if (!n) return null;
        var o = { name: n.name, type: n.type, visible: n.visible, pos: [n.position.x, n.position.y, n.position.z], scale: [n.scale.x, n.scale.y, n.scale.z], rot: [n.rotation.x, n.rotation.y, n.rotation.z], children: [] };
        if (n.isMesh && n.geometry) {
          n.geometry.computeBoundingBox();
          var bb = n.geometry.boundingBox;
          o.bbMin = [bb.min.x, bb.min.y, bb.min.z]; o.bbMax = [bb.max.x, bb.max.y, bb.max.z];
          var m = Array.isArray(n.material) ? n.material[0] : n.material;
          o.mat = m ? { name: m.name, type: m.type, map: !!(m.map), side: m.side, opacity: m.opacity, transparent: m.transparent, visible: m.visible } : null;
          o.drawRange = [n.geometry.drawRange.start, n.geometry.drawRange.count];
          o.attrs = Object.keys(n.geometry.attributes);
          o.indexed = !!n.geometry.index;
        }
        for (var i = 0; i < n.children.length; i++) o.children.push(info(n.children[i]));
        return o;
      }
      return { bay: b.id, doorL: info(b.nodes.doorL), doorR: info(b.nodes.doorR), shell: info(b.nodes.shell), cockpitV2: b.gCockpitV2 ? { meshes: b.v2MergedMeshes, raw: b.v2RawMeshes } : null };
    },
    CONFIG: CFG,
    dbg: function () { var _b = curBay(), _v = _b && _b.v3 && _b.v3.imm; return { scene: hScene, cam: hCam, B: B, S: S, renderer: renderer, keyLight: (_v ? _v.keyLight : keyLight), ambLight: (_v ? _v.ambLight : ambLight) }; }
  };
})();
