/*!
 * hair_darkengine.js — 다크엔진 절차적 헤어 모듈 (0원 · 외부 의존 0 · CanvasTexture 알파 스트랜드)
 * ---------------------------------------------------------------------------------------------
 *  · 두상 .glb 뒤통수가 잘려 있어도(가면형) ① 피부/머리색 후두부 속캡으로 빈틈을 100% 메우고
 *    ② 그 바깥에 다층 반투명 알파 가닥 리본(CanvasTexture 머리카락 결 + 알파 컷아웃)을 둘러 덮는다.
 *  · 캡·가닥은 실제 두상 메쉬 표면 반지름을 샘플링한 테이블을 따라가(정수리 앞쪽이 솟은 두상도
 *    머리카락이 피부를 뚫거나 뜨지 않음), 두상이 없는 뒤쪽은 타원체 스컬로 둥글게 채운다.
 *  · v1.2.0 보강(IMG_3618·3619): 관자놀이~귀 앞/위 옆머리 스트랜드 레이어 + 정수리 크라운 오버랩 커버,
 *    헤어라인을 관자놀이까지 내림, 속캡을 두상 밀착(fitGrid)·헤어 ON 시 모발 톤 블렌딩,
 *    두피 캡 winding 바깥면 수정 + FrontSide 로 정수리 검은 반원 띠 제거
 *  · v1.3.0 색 통일(IMG_3620 "머리색을 똑같이"): 두피 캡·속캡·크라운/관자놀이 보강 스트립·메인 가닥이
 *    모두 같은 재질 파라미터(색·거칠기·자체발광·스페큘러·환경광)와 같은 밝기의 텍스처를 쓰도록 통일.
 *    (이전엔 캡 텍스처가 가닥보다 27% 어둡고 정수리에서 42% 더 어두워, 캡이 보이는 정수리~옆머리 겹침
 *     경계가 갈색 V자로 튀었다. 캡 색도 프리셋 cap 색으로 따로 어둡게 칠해졌다.)
 *  · 헤어 스타일: long(긴 웨이브) / half(반묶음) / off(헤어 OFF — 민머리 비교, 속캡만)
 *  · 색상 프리셋: platinum(달빛 백금) / sapphire(흑발 사파이어) / chestnut(밤색)
 *  · 실시간 바람 흔들림(버텍스 sway) + 투구 ON/OFF(투구 ON 시 헤어 자동 숨김)
 *  · three r147 전역 THREE 사용. 포스트프로세싱·HDR 렌더타깃·외부 CDN 0건 (기본 파이프라인만).
 *
 *  좌표 규약: 두상 피벗(rotation.y = π) 로컬 = 두상 .glb 원본 좌표계. 정면 = -Z, 위 = +Y (단위 = 두상 모델 단위).
 *  frame: { cx, cy, cz, rx, ry, rz, napeZ, collarZ, backZ, tipZ, shoulderZ, chestZ }
 */
(function (global) {
  'use strict';

  var T = null;

  var COLOR_PRESETS = {
    //  v1.3.0: cap·capRough 는 hair·strandRough 와 같은 값으로 통일(두피 캡·속캡·가닥이 한 색·한 광택)
    platinum: { id: 'platinum', label: '달빛 백금', hair: 0xDCD3BF, cap: 0xDCD3BF, strandRough: 0.60, capRough: 0.60 },
    sapphire: { id: 'sapphire', label: '흑발 사파이어', hair: 0x1E2740, cap: 0x1E2740, strandRough: 0.58, capRough: 0.58 },
    espresso: { id: 'espresso', label: '다크 에스프레소', hair: 0x2A1C15, cap: 0x2A1C15, strandRough: 0.62, capRough: 0.62 },
    chestnut: { id: 'chestnut', label: '밤색', hair: 0x6B4127, cap: 0x6B4127, strandRough: 0.62, capRough: 0.62 }
  };
  var STYLES = ['long', 'half', 'off'];
  var STYLE_LABELS = { long: '긴 웨이브', half: '반묶음', off: '헤어 OFF' };
  var HAIR_SHELL = 0.024;   // 두상 표면 위 모발 볼륨 두께 (두상 모델 단위 ≈ 1.1cm)

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var DEG = Math.PI / 180;
  // three r147 은 hex 색을 sRGB→linear 변환하지 않으므로 직접 변환해 어두운 흑발이 제대로 나오게 한다
  function srgbColor(hex) { return new T.Color(hex).convertSRGBToLinear(); }

  // ============================================================================================
  //  텍스처 1) 스트랜드 카드용 — 세밀한 머리카락 결 + 알파 컷아웃 (RGB 흰 계열 → 재질 color 로 염색)
  //    가닥을 '다발(clump)' 단위로 묶어 그려 자연스러운 결을 만들고, 알파는 가운데 0.9 이상으로 촘촘히 채운다.
  // ============================================================================================
  function makeStrandTexture(seed, maxAniso) {
    var W = 256, H = 1024;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    g.clearRect(0, 0, W, H);

    // 1) 바탕: 가운데는 꽉 찬 결, 가장자리만 부드럽게 비움
    var wash = g.createLinearGradient(0, 0, W, 0);
    wash.addColorStop(0.00, 'rgba(150,150,150,0.00)');
    wash.addColorStop(0.14, 'rgba(164,164,164,0.66)');
    wash.addColorStop(0.30, 'rgba(176,176,176,0.95)');
    wash.addColorStop(0.50, 'rgba(186,186,186,0.98)');
    wash.addColorStop(0.70, 'rgba(176,176,176,0.95)');
    wash.addColorStop(0.86, 'rgba(164,164,164,0.66)');
    wash.addColorStop(1.00, 'rgba(150,150,150,0.00)');
    g.fillStyle = wash; g.fillRect(0, 0, W, H);

    // 2) 가닥 다발(clump): 한 다발 안에 가는 가닥 6~12올, 다발 사이는 살짝 비침
    var clumps = 13;
    for (var ci = 0; ci < clumps; ci++) {
      var cx = (ci + 0.5) / clumps * W + (rnd() - 0.5) * 10;
      var cw = (W / clumps) * (0.55 + rnd() * 0.55);       // 다발 폭
      var cAmp = 2.0 + rnd() * 5.0;                        // 다발 전체의 큰 물결
      var cFreq = 0.0022 + rnd() * 0.0032;
      var cPh = rnd() * 6.283;
      var cTip = H * (0.86 + rnd() * 0.14);
      var nStrands = 7 + ((rnd() * 6) | 0);
      for (var si = 0; si < nStrands; si++) {
        var off = (si / (nStrands - 1) - 0.5) * cw + (rnd() - 0.5) * 2.4;
        var alpha = 0.55 + rnd() * 0.42;
        var lum = 122 + ((rnd() * 112) | 0);
        var lw = 0.7 + rnd() * 1.7;
        var amp = cAmp * 0.55 + rnd() * 2.0;
        var ph = cPh + (rnd() - 0.5) * 1.1;
        var yEnd = H * (0.70 + rnd() * 0.30);
        g.strokeStyle = 'rgba(' + lum + ',' + lum + ',' + lum + ',' + alpha.toFixed(3) + ')';
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(cx + off + Math.sin(ph) * amp, -14);
        for (var y = 0; y <= yEnd; y += 10) {
          var wx = cx + off + Math.sin(y * cFreq + ph) * amp + Math.sin(y * cFreq * 3.1 + ph * 1.7) * amp * 0.30;
          g.lineTo(wx, y);
        }
        g.stroke();
      }
    }
    // 2b) 은은한 윤기 가닥 (밝지만 흰색은 아님)
    for (var h = 0; h < 22; h++) {
      var xh = rnd() * W;
      var ah = 0.16 + rnd() * 0.22;
      var aph = rnd() * 6.283, amph = 2 + rnd() * 4, fph = 0.0026 + rnd() * 0.004;
      g.strokeStyle = 'rgba(244,240,232,' + ah.toFixed(3) + ')';
      g.lineWidth = 0.9 + rnd() * 1.6;
      g.beginPath(); g.moveTo(xh, 0);
      for (var yh = 0; yh <= H * (0.5 + rnd() * 0.4); yh += 12) g.lineTo(xh + Math.sin(yh * fph + aph) * amph, yh);
      g.stroke();
    }

    // 3) 좌/우 가장자리 알파 페이드 (u)
    var edge = g.createLinearGradient(0, 0, W, 0);
    edge.addColorStop(0.00, 'rgba(0,0,0,0.00)');
    edge.addColorStop(0.07, 'rgba(0,0,0,0.32)');
    edge.addColorStop(0.20, 'rgba(0,0,0,1.00)');
    edge.addColorStop(0.80, 'rgba(0,0,0,1.00)');
    edge.addColorStop(0.93, 'rgba(0,0,0,0.32)');
    edge.addColorStop(1.00, 'rgba(0,0,0,0.00)');
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = edge; g.fillRect(0, 0, W, H);

    // 4) 끝단(v=0, 캔버스 아래) 뾰족한 페이드 + 뿌리(v=1, 캔버스 위)도 0 으로 페이드(가르마에 딱딱한 끝선 방지)
    var tip = g.createLinearGradient(0, H * 0.74, 0, H);
    tip.addColorStop(0.0, 'rgba(0,0,0,1)');
    tip.addColorStop(0.50, 'rgba(0,0,0,0.78)');
    tip.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = tip; g.fillRect(0, 0, W, H);
    var root = g.createLinearGradient(0, 0, 0, H * 0.10);
    root.addColorStop(0.0, 'rgba(0,0,0,0.00)');
    root.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    root.addColorStop(1.0, 'rgba(0,0,0,1)');
    g.fillStyle = root; g.fillRect(0, 0, W, H);

    // 5) 투과 컷아웃: 가는 세로 틈 몇 줄 (뒤 레이어가 살짝 비침)
    g.globalCompositeOperation = 'destination-out';
    var gaps = 4 + ((rnd() * 4) | 0);
    for (var k = 0; k < gaps; k++) {
      var gx = 30 + rnd() * (W - 60);
      var gw = 1.4 + rnd() * 3.6;
      var gp = rnd() * 6.283;
      var gs = 0.45 + rnd() * 0.45;
      g.lineWidth = gw;
      g.strokeStyle = 'rgba(0,0,0,' + gs.toFixed(2) + ')';
      g.beginPath();
      g.moveTo(gx, H * 0.10);
      for (var y2 = H * 0.10; y2 <= H * 0.94; y2 += 16) g.lineTo(gx + Math.sin(y2 * 0.0062 + gp) * 4.5, y2);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';

    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.wrapS = T.ClampToEdgeWrapping; tex.wrapT = T.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, maxAniso || 1);
    tex.needsUpdate = true;
    return tex;
  }

  // ============================================================================================
  //  텍스처 2) 두피 캡용 — 정수리에서 hairline 으로 흐르는 촘촘한 경선 가닥, 아래 가장자리만 알파 페이드
  //    UV: v = 1 정수리(캔버스 위) → v = 0 헤어라인 끝(캔버스 아래)
  // ============================================================================================
  function makeCapTexture(seed, maxAniso) {
    var W = 512, H = 512;
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d');
    var rnd = mulberry32(seed);
    g.clearRect(0, 0, W, H);
    //  v1.3.0: 바탕 밝기를 스트랜드 텍스처(wash 평균 176)와 같게 — 캡만 어둡게 보이던 원인 제거
    g.fillStyle = 'rgba(176,176,176,1)';
    g.fillRect(0, 0, W, H);

    // 가닥 다발 (정수리 → 헤어라인)
    var clumps = 26;
    for (var ci = 0; ci < clumps; ci++) {
      var cx = (ci + 0.5) / clumps * W + (rnd() - 0.5) * 8;
      var cw = (W / clumps) * (0.6 + rnd() * 0.55);
      var cAmp = 1.5 + rnd() * 4.0, cFreq = 0.004 + rnd() * 0.005, cPh = rnd() * 6.283;
      var nS = 6 + ((rnd() * 6) | 0);
      for (var si = 0; si < nS; si++) {
        var off = (si / (nS - 1) - 0.5) * cw + (rnd() - 0.5) * 2;
        var alpha = 0.35 + rnd() * 0.50;
        var lum = 122 + ((rnd() * 112) | 0);   // 스트랜드 텍스처와 같은 명도 범위(122~233)
        var lw = 0.6 + rnd() * 1.5;
        var amp = cAmp * 0.6 + rnd() * 1.6;
        var ph = cPh + (rnd() - 0.5) * 0.9;
        g.strokeStyle = 'rgba(' + lum + ',' + lum + ',' + lum + ',' + alpha.toFixed(3) + ')';
        g.lineWidth = lw;
        g.beginPath();
        g.moveTo(cx + off, 0);
        for (var y = 0; y <= H; y += 12) g.lineTo(cx + off + Math.sin(y * cFreq + ph) * amp, y);
        g.stroke();
      }
    }
    // 은은한 윤기 줄기
    for (var j = 0; j < 18; j++) {
      var xb = rnd() * W;
      g.strokeStyle = 'rgba(244,240,232,' + (0.10 + rnd() * 0.14).toFixed(3) + ')';
      g.lineWidth = 1.4 + rnd() * 2.6;
      g.beginPath(); g.moveTo(xb, 0);
      for (var yb = 0; yb <= H; yb += 14) g.lineTo(xb + Math.sin(yb * 0.008 + j) * 4, yb);
      g.stroke();
    }
    // 헤어라인(캔버스 아래) 알파 페이드 — 머리카락이 피부로 자연스럽게 녹아들게
    g.globalCompositeOperation = 'destination-in';
    var fade = g.createLinearGradient(0, H * 0.62, 0, H);
    fade.addColorStop(0.0, 'rgba(0,0,0,1)');
    fade.addColorStop(0.50, 'rgba(0,0,0,0.80)');
    fade.addColorStop(0.82, 'rgba(0,0,0,0.30)');
    fade.addColorStop(1.0, 'rgba(0,0,0,0)');
    g.fillStyle = fade; g.fillRect(0, 0, W, H);
    // 정수리(캔버스 위)는 살짝 어둡게 (가르마 그림자 느낌) — 알파는 그대로 두고 RGB만 어둡게(source-atop)
    //   ※ destination-in 으로 알파를 깎으면 정수리 캡이 반투명해져 속캡(살색)이 비치므로 금지
    g.globalCompositeOperation = 'source-atop';
    //  v1.3.0: 정수리 어둠(0.42)이 V자 갈색 띠의 주원인이었다 → 아주 약한 음영(0.05)만 남겨 톤 통일
    var topShade = g.createLinearGradient(0, 0, 0, H * 0.18);
    topShade.addColorStop(0.0, 'rgba(0,0,0,0.05)');
    topShade.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    g.fillStyle = topShade; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    var tex = new T.CanvasTexture(c);
    tex.encoding = T.sRGBEncoding;
    tex.wrapS = T.RepeatWrapping; tex.wrapT = T.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, maxAniso || 1);
    tex.needsUpdate = true;
    return tex;
  }

  // ============================================================================================
  //  헤어라인(머리카락이 덮는 경계) — 정면(a=0)에서 뒤통수(a=180)까지 극각 θmax(도)
  //  (정수리 앞쪽이 솟은 SF3D 두상 형상에 맞춘 각도 — 실제 반지름은 메쉬 샘플 테이블로 보정)
  // ============================================================================================
  //  · IMG_3618 보강: 관자놀이(a≈42~78) 구간은 헤어라인을 내려(θ 64→86) 관자놀이 살색 틈을 없앴다.
  //    귀(a≈84~104, θ≈75~115)는 두드러진 귀 형상이 있어 헤어라인을 귀 위(θ≈68~73)에서 멈추고,
  //    귀 뒤(a≈104~118)에서 다시 내려 목덜미로 이어진다.
  var HAIRLINE = [
    [0, 46], [12, 48], [24, 51], [34, 55], [42, 60], [48, 66],
    [54, 73], [60, 79], [66, 84], [72, 86], [78, 80], [84, 73],
    [90, 69], [98, 68], [106, 73], [112, 84], [120, 96], [130, 108],
    [144, 121], [160, 129], [180, 133]
  ];
  function hairlineTheta(aAbs) {
    aAbs = Math.min(180, Math.max(0, aAbs));
    for (var i = 0; i < HAIRLINE.length - 1; i++) {
      var a = HAIRLINE[i], b = HAIRLINE[i + 1];
      if (aAbs <= b[0]) {
        var f = (aAbs - a[0]) / (b[0] - a[0]);
        f = f * f * (3 - 2 * f);
        return a[1] + (b[1] - a[1]) * f;
      }
    }
    return HAIRLINE[HAIRLINE.length - 1][1];
  }

  // ============================================================================================
  //  생성자
  // ============================================================================================
  function create(opts) {
    T = opts.THREE || global.THREE;
    if (!T) throw new Error('hair_darkengine: THREE not found');
    var F = opts.frame;
    var maxAniso = opts.maxAniso || 1;
    var C = [F.cx, F.cy, F.cz];

    var group = new T.Group(); group.name = 'hair-darkengine';
    var hairRoot = new T.Group(); hairRoot.name = 'hair-strands';
    group.add(hairRoot);

    // --------------------------------------------------------------------------------------------
    //  실제 두상 메쉬 표면 반지름 테이블 (방위 a × 극각 θ). 뒤통수처럼 메쉬가 없는 방향은 스컬 타원체로 대체.
    // --------------------------------------------------------------------------------------------
    var NA = 72, NT = 36;
    var headGrid = new Float32Array(NA * NT);
    var occGrid = new Float32Array(NA * NT);
    var fitGrid = new Float32Array(NA * NT);
    var solidGrid = new Float32Array(NA * NT);   // 1 = 두상 메쉬 실제 표면 있음 (속캡을 그 안으로 숨김)
    var haveTable = false;
    (function buildHeadTable() {
      var headScene = opts.headScene;
      if (!headScene) return;
      var parent = headScene.parent;
      if (parent) parent.remove(headScene);      // 피벗 변환 영향 제거
      headScene.updateMatrixWorld(true);
      var v = new T.Vector3();
      var minY = (F.cy - 0.26);
      headScene.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) return;
        var pos = o.geometry.attributes.position;
        var step = pos.count > 14000 ? 2 : 1;
        for (var i = 0; i < pos.count; i += step) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          if (v.y < minY) continue;               // 목·흉상(어깨) 영역은 제외
          var dx = v.x - C[0], dy = v.y - C[1], dz = v.z - C[2];
          var r = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (r < 1e-5) continue;
          var a = Math.atan2(dx, -dz) / DEG;      // 0 = 정면(-Z), +90 = +X
          var th = Math.acos(Math.max(-1, Math.min(1, dy / r))) / DEG;
          var ai = Math.floor((a + 180) / 360 * NA); if (ai < 0) ai = 0; if (ai >= NA) ai = NA - 1;
          var ti = Math.floor(th / 180 * NT); if (ti < 0) ti = 0; if (ti >= NT) ti = NT - 1;
          var idx = ai * NT + ti;
          if (r > headGrid[idx]) headGrid[idx] = r;
          occGrid[idx] = 1;
        }
      });
      if (parent) parent.add(headScene);
      headScene.updateMatrixWorld(true);
      //  모발 베이스 반지름 표(fitGrid): 두상 메쉬가 있는 곳은 메쉬 표면을 따라가고(관자놀이·귀까지 밀착),
      //   메쉬가 없거나 마스크 내부점(반지름 < 0.72 × 스컬)인 곳은 스컬 타원체로 채운다.
      //   ※ 이전엔 max(rh, rs) 라 관자놀이에서 캡이 3~6cm 떠서 속캡이 튀었고, skinR 은 rh 가 작은 내부점을
      //     그대로 써서 속캡에 구멍·가시 모양 크레이터가 생겼다.
      for (var fa = 0; fa < NA; fa++) {
        var azC = -180 + (fa + 0.5) * 360 / NA;
        for (var ft = 0; ft < NT; ft++) {
          var thC = (ft + 0.5) * 180 / NT;
          var dd = dirOf(azC, thC);
          var rsC = skullR(dd[0], dd[1], dd[2]);
          var rhC = headGrid[fa * NT + ft];
          var isSolid = (occGrid[fa * NT + ft] > 0 && rhC >= rsC * 0.72) ? 1 : 0;
          fitGrid[fa * NT + ft] = isSolid ? Math.min(rhC, rsC * 1.15) : rsC;
          solidGrid[fa * NT + ft] = isSolid;
        }
      }
      //  solidGrid 스무딩(전이 완만하게)
      for (var sm3 = 0; sm3 < 2; sm3++) {
        var s3 = solidGrid.slice();
        for (var ai5 = 0; ai5 < NA; ai5++) {
          for (var ti5 = 0; ti5 < NT; ti5++) {
            var sum3 = 0;
            for (var da5 = -1; da5 <= 1; da5++) for (var dt5 = -1; dt5 <= 1; dt5++) {
              var aa5 = (ai5 + da5 + NA) % NA, tt5 = Math.min(NT - 1, Math.max(0, ti5 + dt5));
              sum3 += s3[aa5 * NT + tt5];
            }
            solidGrid[ai5 * NT + ti5] = sum3 / 9;
          }
        }
      }
      // 귀·코 같은 돌출부가 캡을 뚫고 나와 지그재그로 보이지 않게 3x3 최대 필터로 살짝 부풀린 뒤 블러
      {
        var fMax = fitGrid.slice();
        for (var aiM = 0; aiM < NA; aiM++) {
          for (var tiM = 0; tiM < NT; tiM++) {
            var mxM = 0;
            for (var daM = -1; daM <= 1; daM++) for (var dtM = -1; dtM <= 1; dtM++) {
              var aaM = (aiM + daM + NA) % NA, ttM = Math.min(NT - 1, Math.max(0, tiM + dtM));
              var vM = fitGrid[aaM * NT + ttM];
              if (vM > mxM) mxM = vM;
            }
            fMax[aiM * NT + tiM] = mxM;
          }
        }
        fitGrid = fMax;
      }
      // 전체 셀 스무딩(메쉬 경계·스컬 경계 단차를 완만하게)
      for (var sm2 = 0; sm2 < 4; sm2++) {
        var f2 = fitGrid.slice();
        for (var ai4 = 0; ai4 < NA; ai4++) {
          for (var ti4 = 0; ti4 < NT; ti4++) {
            var sum2 = 0, cnt2 = 0;
            for (var da4 = -1; da4 <= 1; da4++) for (var dt4 = -1; dt4 <= 1; dt4++) {
              var aa4 = (ai4 + da4 + NA) % NA, tt4 = Math.min(NT - 1, Math.max(0, ti4 + dt4));
              sum2 += f2[aa4 * NT + tt4]; cnt2++;
            }
            fitGrid[ai4 * NT + ti4] = sum2 / cnt2;
          }
        }
      }
      haveTable = true;
      // 점유 마스크 팽창(1칸) + 스무딩 → 반지름 표 부드럽게
      for (var p = 0; p < 2; p++) {
        var c1 = occGrid.slice();
        for (var ai2 = 0; ai2 < NA; ai2++) {
          for (var ti2 = 0; ti2 < NT; ti2++) {
            var ix = ai2 * NT + ti2;
            if (c1[ix] > 0.5) continue;
            var s = 0;
            for (var da = -1; da <= 1; da++) for (var dt = -1; dt <= 1; dt++) {
              var aa = (ai2 + da + NA) % NA, tt = Math.min(NT - 1, Math.max(0, ti2 + dt));
              if (c1[aa * NT + tt] > 0) s++;
            }
            if (s >= 2) occGrid[ix] = 0.55;
          }
        }
      }
      for (var sm = 0; sm < 3; sm++) {
        var g2 = headGrid.slice(), o2 = occGrid.slice();
        for (var ai3 = 0; ai3 < NA; ai3++) {
          for (var ti3 = 0; ti3 < NT; ti3++) {
            if (o2[ai3 * NT + ti3] <= 0) continue;
            var sum = 0, cnt = 0;
            for (var da2 = -1; da2 <= 1; da2++) for (var dt2 = -1; dt2 <= 1; dt2++) {
              var aaa = (ai3 + da2 + NA) % NA, ttt = Math.min(NT - 1, Math.max(0, ti3 + dt2));
              if (o2[aaa * NT + ttt] > 0) { sum += g2[aaa * NT + ttt]; cnt++; }
            }
            if (cnt) headGrid[ai3 * NT + ti3] = sum / cnt;
          }
        }
      }
    })();

    function sampleGrid(grid, aDeg, thDeg) {
      var fa = (aDeg + 180) / 360 * NA - 0.5;
      var ft = thDeg / 180 * NT - 0.5;
      var a0 = Math.floor(fa), t0 = Math.floor(ft);
      var wa = fa - a0, wt = ft - t0;
      function get(ai, ti) {
        ai = ((ai % NA) + NA) % NA;
        ti = Math.max(0, Math.min(NT - 1, ti));
        return grid[ai * NT + ti];
      }
      var v00 = get(a0, t0), v10 = get(a0 + 1, t0), v01 = get(a0, t0 + 1), v11 = get(a0 + 1, t0 + 1);
      return (v00 * (1 - wa) + v10 * wa) * (1 - wt) + (v01 * (1 - wa) + v11 * wa) * wt;
    }

    function dirOf(aDeg, thDeg) {
      var a = aDeg * DEG, th = thDeg * DEG;
      return [Math.sin(a) * Math.sin(th), Math.cos(th), -Math.cos(a) * Math.sin(th)];
    }
    function skullR(dx, dy, dz) {
      var q = (dx / F.rx) * (dx / F.rx) + (dy / F.ry) * (dy / F.ry) + (dz / F.rz) * (dz / F.rz);
      return 1 / Math.sqrt(Math.max(1e-9, q));
    }
    //  두피(머리) 반지름: 방향별 로우 메쉬를 따라가는 fitGrid(관자놀이·귀는 밀착, 뒤통수는 스컬 타원체).
    function hairBaseR(aDeg, thDeg) {
      if (!haveTable) {
        var d0 = dirOf(aDeg, thDeg);
        return skullR(d0[0], d0[1], d0[2]);
      }
      return sampleGrid(fitGrid, aDeg, thDeg);
    }
    //  속캡은 모발 베이스보다 살짝 안쪽(두상 메쉬가 있는 곳은 4.8cm 더 안쪽으로 숨겨)
    //   → 턱·볼·귀 옆에서 속캡이 삐져나와 하얗게 보이던 문제(IMG_3618 주변 블롭) 제거
    //   + 목덜미(θ>100°)는 스컬 타원체가 아니라 목 쪽으로 부드럽게 좁혀 턱 옆으로 튀어나오지 않게.
    function skinR(aDeg, thDeg) {
      var base = hairBaseR(aDeg, thDeg) - 0.006;
      if (!haveTable) return base;
      var sol = Math.max(0, Math.min(1, sampleGrid(solidGrid, aDeg, thDeg)));
      var r = base - 0.048 * sol;
      var f = Math.max(0, Math.min(1, (thDeg - 100) / 38));
      f = f * f * (3 - 2 * f);
      return r * (1 - 0.50 * f);
    }
    //  모발 볼륨(두피 캡 외곽) — 헤어라인 근처는 얇게, 정수리·뒤통수로 갈수록 두껍게
    function hairShell(aDeg, thDeg) {
      var aAbs = Math.abs(((aDeg + 540) % 360) - 180);
      var hl = hairlineTheta(aAbs);
      var f = Math.max(0, Math.min(1, (hl - thDeg) / 52));
      return 0.010 + 0.040 * Math.pow(f, 0.85);
    }
    //  모발 표면 점 (extra: 캡 위 추가 여유, 모델 단위)
    function ell(aDeg, thDeg, extra) {
      var d = dirOf(aDeg, thDeg);
      var r = hairBaseR(aDeg, thDeg) + hairShell(aDeg, thDeg) + (extra || 0);
      return [C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r];
    }
    function ellSkin(aDeg, thDeg) {
      var d = dirOf(aDeg, thDeg);
      var r = skinR(aDeg, thDeg);
      return [C[0] + d[0] * r, C[1] + d[1] * r, C[2] + d[2] * r];
    }

    // ---- 표면 패치 지오메트리 (캡·투구 공용) ----
    function patchGeo(radiusFn, a0, a1, thetaMin, thetaMaxFn, cols, rows) {
      var pos = [], uv = [], idx = [];
      for (var i = 0; i <= cols; i++) {
        var a = a0 + (a1 - a0) * (i / cols);
        var thMax = (typeof thetaMaxFn === 'function') ? thetaMaxFn(a) : thetaMaxFn;
        for (var j = 0; j <= rows; j++) {
          var v = j / rows;
          var th = thetaMin + (thMax - thetaMin) * v;
          var p = radiusFn(a, th);
          pos.push(p[0], p[1], p[2]);
          uv.push(i / cols, 1 - v);
        }
      }
      var W = rows + 1;
      //  θ=0(정수리 꼭대기)은 방위와 상관없이 한 점으로 모아 구멍·겹침(검은 틈)을 없앤다
      if (thetaMin === 0) {
        var px = 0, py = 0, pz = 0;
        for (i = 0; i <= cols; i++) { px += pos[i * W * 3]; py += pos[i * W * 3 + 1]; pz += pos[i * W * 3 + 2]; }
        px /= (cols + 1); py /= (cols + 1); pz /= (cols + 1);
        for (i = 0; i <= cols; i++) { pos[i * W * 3] = px; pos[i * W * 3 + 1] = py; pos[i * W * 3 + 2] = pz; }
      }
      for (i = 0; i < cols; i++) {
        for (j = 0; j < rows; j++) {
          var A = i * W + j, B = (i + 1) * W + j, Cc = i * W + j + 1, D = (i + 1) * W + j + 1;
          idx.push(A, B, Cc, B, D, Cc);
        }
      }
      var g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }

    // ============================================================================
    //  ① 속캡 (스컬) — 뒤통수 빈틈 100% 메움 + 헤어 ON 이면 헤어라인 위를 모발 톤으로 블렌딩
    //     · 헤어 OFF: 원래 피부톤 그대로(민머리 비교)
    //     · 헤어 ON : 헤어라인 위쪽은 모발 베이스톤으로 물들여, 미세한 틈·경계에서도 살색이 튀지 않도록
    // ============================================================================
    var skinBaseHex = (opts.skinColor !== undefined ? opts.skinColor : 0xE3C0A6);
    var skinMat = new T.MeshStandardMaterial({
      color: 0xffffff, vertexColors: true,
      roughness: 0.86, metalness: 0.0, envMapIntensity: 0.18, side: T.DoubleSide
    });
    var skinGeo = patchGeo(ellSkin, 52, 308, 0, 138, 46, 20);
    //  속캡 모발 톤 경계: 관자놀이·옆머리는 헤어라인을 따르고, 귀 뒤~목덜미(a≈64~130)는
    //  머리카락이 덮는 영역(θ→138)까지 모발 톤으로 블렌딩해 귀 뒤에서 살색·흰 블롭이 튀지 않게 한다.
    var TINT_LINE = [
      [0, 46], [12, 48], [24, 51], [34, 55], [42, 60], [48, 66], [54, 73],
      [60, 80], [62, 88], [64, 96], [68, 108], [72, 118], [76, 126],
      [82, 132], [88, 137], [94, 140], [114, 140], [132, 140], [144, 140],
      [160, 140], [180, 140]
    ];
    function tintLineTheta(aAbs) {
      aAbs = Math.min(180, Math.max(0, aAbs));
      for (var ti = 0; ti < TINT_LINE.length - 1; ti++) {
        var ta = TINT_LINE[ti], tb = TINT_LINE[ti + 1];
        if (aAbs <= tb[0]) {
          var tf = (aAbs - ta[0]) / (tb[0] - ta[0]);
          tf = tf * tf * (3 - 2 * tf);
          return ta[1] + (tb[1] - ta[1]) * tf;
        }
      }
      return TINT_LINE[TINT_LINE.length - 1][1];
    }
    //  정점별 모발 블렌드 마스크(TINT_LINE 위 = 1 → +9° 부터 0)
    var skinHairMask = new Float32Array(skinGeo.attributes.position.count);
    (function () {
      var sp = skinGeo.attributes.position;
      for (var si = 0; si < sp.count; si++) {
        var dx = sp.getX(si) - C[0], dy = sp.getY(si) - C[1], dz = sp.getZ(si) - C[2];
        var rr = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
        var aAbs = Math.abs(Math.atan2(dx, -dz) / DEG);
        var th = Math.acos(Math.max(-1, Math.min(1, dy / rr))) / DEG;
        var hl = tintLineTheta(Math.abs(Math.atan2(dx, -dz) / DEG));
        var mm = Math.max(0, Math.min(1, (hl + 5 - th) / 14));
        mm = mm * mm * (3 - 2 * mm);
        skinHairMask[si] = mm;
      }
      skinGeo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(sp.count * 3), 3));
    })();
    function paintSkinCap() {
      var hairOn = state.style !== 'off';
      var skinC = srgbColor(skinBaseHex);
      var preset = COLOR_PRESETS[state.color] || COLOR_PRESETS.sapphire;
      var hairC = srgbColor(preset.hair);
      //  v1.3.0: 모발 색 × 캡 텍스처 평균 밝기(176/255 sRGB → 선형 ≈0.44)에 맞춘 속캡 톤 → 가닥·캡과 같은 색
      var hr = hairC.r * 0.44, hg = hairC.g * 0.44, hb = hairC.b * 0.44;
      var ca = skinGeo.attributes.color, arr = ca.array;
      for (var i = 0; i < skinHairMask.length; i++) {
        var m = hairOn ? skinHairMask[i] : 0;
        arr[i * 3 + 0] = skinC.r + (hr - skinC.r) * m;
        arr[i * 3 + 1] = skinC.g + (hg - skinC.g) * m;
        arr[i * 3 + 2] = skinC.b + (hb - skinC.b) * m;
      }
      ca.needsUpdate = true;
    }
    var skinCap = new T.Mesh(skinGeo, skinMat);
    skinCap.name = 'occiput-skin-cap';
    skinCap.frustumCulled = false;
    skinCap.receiveShadow = true;
    group.add(skinCap);

    // ============================================================================
    //  ② 머리카락 두피 캡 (헤어라인 알파 페이드 · 실제 두상 표면을 따라감)
    //   · IMG_3619 보강: transparent+DoubleSide+depthWrite:false 조합이면 캡 안쪽 면이 겹쳐
    //     정수리에 검은 반원 띠가 생겼다 → winding을 바깥면으로 바로잡고 FrontSide 로(안쪽 면 컬링).
    //   · depthWrite 는 false 유지: true 면 캡에 물린 스트랜드 가장자리가 잘려 톱니 모양으로 보임.
    // ============================================================================
    var capTex = makeCapTexture(4242, maxAniso);
    //  v1.3.0: 두피 캡 재질을 가닥(strandMats)과 완전히 같은 파라미터로 통일(색·거칠기·발광·스페큘러·환경광)
    var capMat = new T.MeshPhysicalMaterial({
      map: capTex, color: srgbColor(COLOR_PRESETS.sapphire.hair),
      roughness: 0.66, metalness: 0.0, specularIntensity: 0.34, transparent: true, depthWrite: false,
      side: T.FrontSide, envMapIntensity: 0.06,
      emissive: srgbColor(COLOR_PRESETS.sapphire.hair).multiplyScalar(0.16)
    });
    var hairCap = new T.Mesh(
      patchGeo(function (a, th) { return ell(a, th, 0); }, -180, 180, 0,
        function (a) { return hairlineTheta(Math.abs(((a + 540) % 360) - 180)); }, 64, 22),
      capMat
    );
    hairCap.name = 'hair-scalp-cap';
    hairCap.renderOrder = 1;
    hairCap.frustumCulled = false;
    hairRoot.add(hairCap);

    // ============================================================================
    //  ③ 알파 스트랜드 리본들
    // ============================================================================
    var strandTex = [];
    for (var ti = 0; ti < 4; ti++) strandTex.push(makeStrandTexture(9101 + ti * 131, maxAniso));
    var strandMats = strandTex.map(function (t) {
      return new T.MeshPhysicalMaterial({
        map: t, color: srgbColor(COLOR_PRESETS.sapphire.hair), roughness: 0.66, metalness: 0.0,
        specularIntensity: 0.34, transparent: true, depthWrite: false, side: T.FrontSide, envMapIntensity: 0.06
      });
    });
    var mats = strandMats;

    var rnd = mulberry32(20261226);
    var ribbons = [];       // { mesh, geo, pos, base, weights, segs, phase, amp }
    var styleGroups = { long: [], half: [], shared: [] };
    var hairMeshes = [];
    var tieMesh = null;

    function makeRibbon(ctrl, widthFn, matIdx, opt) {
      opt = opt || {};
      var segs = opt.segs || 18;
      var pts = ctrl.map(function (p) { return new T.Vector3(p[0], p[1], p[2]); });
      var curve = new T.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      var sampled = curve.getPoints(segs);
      var pos = new Float32Array((segs + 1) * 2 * 3);
      var uv = new Float32Array((segs + 1) * 2 * 2);
      var weights = new Float32Array((segs + 1) * 2);
      var idx = [];
      var nMode = opt.normal || 'back';
      for (var i = 0; i <= segs; i++) {
        var v = i / segs;
        var p = sampled[i];
        var pNext = sampled[Math.min(segs, i + 1)], pPrev = sampled[Math.max(0, i - 1)];
        var tan = new T.Vector3().subVectors(pNext, pPrev);
        if (tan.lengthSq() < 1e-12) tan.set(0, -1, 0);
        tan.normalize();
        var n;
        if (nMode === 'back') n = new T.Vector3(0, 0, 1);
        else if (nMode === 'side+') n = new T.Vector3(1, 0, 0);
        else if (nMode === 'side-') n = new T.Vector3(-1, 0, 0);
        else if (nMode === 'radialxz') {
          n = new T.Vector3(p.x - C[0], 0, p.z - C[2]);
          if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
          n.normalize();
        } else {
          n = new T.Vector3(p.x - C[0], p.y - C[1], p.z - C[2]);
          if (n.lengthSq() < 1e-8) n.set(0, 0, 1);
          n.normalize();
        }
        var side = new T.Vector3().crossVectors(n, tan);
        if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
        side.normalize();
        var w = (typeof widthFn === 'function' ? widthFn(v) : widthFn) * 0.5;
        pos[i * 6 + 0] = p.x - side.x * w; pos[i * 6 + 1] = p.y - side.y * w; pos[i * 6 + 2] = p.z - side.z * w;
        pos[i * 6 + 3] = p.x + side.x * w; pos[i * 6 + 4] = p.y + side.y * w; pos[i * 6 + 5] = p.z + side.z * w;
        uv[i * 4 + 0] = 0; uv[i * 4 + 1] = 1 - v;
        uv[i * 4 + 2] = 1; uv[i * 4 + 3] = 1 - v;
        var sw = Math.pow(v, 1.6);
        weights[i * 2] = sw; weights[i * 2 + 1] = sw;
      }
      for (i = 0; i < segs; i++) {
        var a = i * 2, b = i * 2 + 1, c2 = (i + 1) * 2, d = (i + 1) * 2 + 1;
        //  v1.3.0: winding 을 바깥면(+n)으로 뒤집고 FrontSide 컬링 → 반대편(뒤통수 너머) 스트립의 안쪽 면이
        //  반투명 캡·근접 스트립 위로 비쳐 어두운 V자 패치를 만들던 문제(IMG_3620) 제거.
        idx.push(a, c2, b, b, c2, d);
      }
      var geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      var mesh = new T.Mesh(geo, mats[matIdx % mats.length]);
      mesh.frustumCulled = false;
      mesh.renderOrder = opt.renderOrder || 3;
      mesh.castShadow = false; mesh.receiveShadow = false;
      var rib = {
        mesh: mesh, geo: geo, pos: pos, base: pos.slice(), weights: weights, segs: segs,
        phase: rnd() * 6.283, amp: (opt.amp !== undefined ? opt.amp : 0.05), kf: 0.8 + rnd() * 0.55
      };
      ribbons.push(rib);
      hairMeshes.push(mesh);
      return rib;
    }

    // ---- 폭 함수 (두상 모델 단위) ----
    function wBack(v) { return (0.150 + 0.060 * Math.sin(Math.min(1, v * 1.15) * Math.PI)) * (1 - 0.46 * Math.pow(v, 3.0)); }
    function wSide(v) { return (0.115 + 0.050 * Math.sin(Math.min(1, v * 1.12) * Math.PI)) * (1 - 0.52 * Math.pow(v, 2.6)); }
    function wInner(v) { return (0.090 + 0.040 * Math.sin(Math.min(1, v * 1.1) * Math.PI)) * (1 - 0.55 * Math.pow(v, 2.4)); }
    function wThin(v) { return (0.030 + 0.026 * Math.sin(Math.min(1, v * 1.05) * Math.PI)) * (1 - 0.62 * Math.pow(v, 2.2)); }
    function wCrown(v) { return 0.086 + 0.026 * Math.sin(v * Math.PI); }
    function wStrip(v) { return 1.0 - 0.34 * Math.pow(v, 3.4); }

    // ---- 뒤 커튼 (긴 웨이브 / 반묶음 공용) ----
    function buildBackCurtain(list, cfg) {
      var n = cfg.count;
      for (var k = 0; k < n; k++) {
        var s = n === 1 ? 0 : (k / (n - 1) * 2 - 1);
        var aDeg = 180 - s * cfg.spread;
        var th0 = 45 - Math.abs(s) * 7;
        var root = ell(aDeg, th0, -0.030);
        var mid = ell(aDeg, 78 + Math.abs(s) * 4, 0.002);
        var xsp = F.rx * cfg.xScale * s;                       // 어깨~등을 덮는 넓이
        var wv = (k % 2 === 0 ? 1 : -1) * 0.020;               // 웨이브
        var lenY = cfg.lenY + ((k * 5) % 3) * 0.030 + Math.abs(s) * 0.035;
        var ctrl = [
          root,
          mid,
          [xsp * 0.62, F.cy - F.ry * 0.60, F.napeZ + 0.004],
          [xsp * 0.90 + wv * 0.3, -0.20, F.collarZ],
          [xsp * 1.04 + wv, -0.39, F.backZ],
          [xsp * 0.98 - wv, -0.54, F.backZ + 0.008],
          [xsp * 0.90 + wv * 1.3, lenY, F.tipZ]
        ];
        list.push(makeRibbon(ctrl, cfg.widthFn, k % mats.length, { normal: 'radialxz', renderOrder: cfg.renderOrder, amp: cfg.amp, segs: 18 }));
      }
    }

    // ============================================================================
    //  긴 웨이브 (long)
    // ============================================================================
    (function buildLong() {
      var L = styleGroups.long;
      // 뒤 커튼 9장 (어깨~등 중간, 물결 + 페이드 팁)
      buildBackCurtain(L, { count: 9, spread: 68, lenY: -0.72, widthFn: wBack, renderOrder: 2, amp: 0.060, xScale: 1.62 });
      // 바깥 플라이어웨이 4장 (더 바깥·물결 크게)
      for (var k = 0; k < 4; k++) {
        var s = (k / 3) * 2 - 1;
        var aDeg = 180 - s * 66;
        var root2 = ell(aDeg, 56, -0.006);
        var ctrl = [
          root2,
          ell(aDeg, 88 + Math.abs(s) * 4, 0.030),
          [F.rx * 1.25 * s, -0.16, F.collarZ + 0.030],
          [F.rx * 1.72 * s + 0.024 * (k % 2 ? 1 : -1), -0.37, F.backZ + 0.028],
          [F.rx * 1.60 * s - 0.020 * (k % 2 ? 1 : -1), -0.56, F.backZ + 0.012]
        ];
        L.push(makeRibbon(ctrl, function (v) { return 0.105 * (1 - 0.58 * Math.pow(v, 2.4)); }, (k + 4) % mats.length, { normal: 'radialxz', renderOrder: 3, amp: 0.082, segs: 14 }));
      }

      // 좌우 사이드락 (얼굴 옆 → 쇄골 → 가슴 앞)
      [-1, 1].forEach(function (sd) {
        var nMode = sd > 0 ? 'side+' : 'side-';
        var rA = ell(sd * 62, 56, -0.016); rA[0] -= sd * 0.016;
        var lockA = [
          rA,
          [sd * 0.224, 0.120, -0.150],
          [sd * 0.222, 0.000, -0.180],
          [sd * 0.214, -0.165, F.shoulderZ - 0.006],
          [sd * 0.204 + sd * 0.012, -0.345, F.chestZ - 0.004],
          [sd * 0.184 - sd * 0.010, -0.520, F.chestZ - 0.018],
          [sd * 0.168 + sd * 0.008, -0.650, F.chestZ - 0.028]
        ];
        L.push(makeRibbon(lockA, wSide, sd > 0 ? 0 : 1, { normal: nMode, renderOrder: 5, amp: 0.030, segs: 18 }));

        var rB = ell(sd * 44, 52, -0.014);
        var lockB = [
          rB,
          [sd * 0.200, 0.150, -0.218],
          [sd * 0.196, 0.045, -0.228],
          [sd * 0.198, -0.075, -0.210],
          [sd * 0.206, -0.200, F.shoulderZ + 0.004],
          [sd * 0.196, -0.360, F.chestZ - 0.002],
          [sd * 0.176, -0.530, F.chestZ - 0.016]
        ];
        L.push(makeRibbon(lockB, wInner, sd > 0 ? 1 : 2, { normal: nMode, renderOrder: 5, amp: 0.026, segs: 16 }));

        // 얼굴 옆 잔머리
        var r3 = ell(sd * 34, 52, -0.012);
        var wisp = [
          r3,
          [sd * 0.178, 0.170, -0.244],
          [sd * 0.172, 0.070, -0.264],
          [sd * 0.170, -0.040, -0.244],
          [sd * 0.162, -0.155, -0.210]
        ];
        L.push(makeRibbon(wisp, wThin, (sd > 0 ? 2 : 3), { normal: nMode, renderOrder: 6, amp: 0.020, segs: 12 }));
      });
    })();

    // ============================================================================
    //  반묶음 (half) — 정수리 뒤쪽 묶음 + 하프테일 + 목덜미까지의 짧은 뒷머리 + 짧아진 사이드락
    // ============================================================================
    (function buildHalf() {
      var L = styleGroups.half;
      // 목덜미까지의 짧은 뒷머리 6장
      buildBackCurtain(L, {
        count: 6, spread: 64, lenY: -0.230, widthFn: function (v) { return (0.14 + 0.05 * Math.sin(Math.min(1, v * 1.2) * Math.PI)) * (1 - 0.4 * Math.pow(v, 3)); },
        renderOrder: 2, amp: 0.032, xScale: 1.05
      });

      // 묶은 지점 (뒤 정수리)
      var tieP = ell(180, 46, 0.010);
      var tieX = tieP[0], tieY = tieP[1], tieZ = tieP[2];
      for (var k = 0; k < 5; k++) {
        var s = (k / 4) * 2 - 1;
        var root = [s * 0.030, tieY + 0.045, tieZ - 0.060];
        var ctrl = [
          root,
          [s * 0.040, tieY + 0.004, tieZ + 0.016],
          [s * 0.058, tieY - 0.090, tieZ + 0.052],
          [s * 0.080 + (k % 2 ? 0.014 : -0.014), -0.150, F.collarZ + 0.034],
          [s * 0.095 - (k % 2 ? 0.012 : -0.012), -0.300, F.backZ + 0.022],
          [s * 0.074, -0.445 - (k % 2) * 0.03, F.backZ + 0.006]
        ];
        L.push(makeRibbon(ctrl, function (v) { return (0.105 + 0.045 * Math.sin(Math.min(1, v * 1.15) * Math.PI)) * (1 - 0.48 * Math.pow(v, 2.6)); }, k % mats.length, { normal: 'radialxz', renderOrder: 4, amp: 0.050, segs: 16 }));
      }
      // 머리끈 (골드 실크 밴드)
      var tieMat = new T.MeshStandardMaterial({ color: 0xd9b05e, metalness: 0.85, roughness: 0.34, envMapIntensity: 1.1, side: T.DoubleSide });
      tieMesh = new T.Mesh(new T.TorusGeometry(0.058, 0.013, 10, 28), tieMat);
      tieMesh.position.set(tieX, tieY - 0.004, tieZ + 0.012);
      tieMesh.rotation.x = Math.PI / 2 - 0.62;
      tieMesh.scale.set(1.0, 1.0, 0.72);
      tieMesh.name = 'hair-tie';
      tieMesh.renderOrder = 5;
      hairMeshes.push(tieMesh);

      // 좌우 사이드락 (어깨~쇄골 길이)
      [-1, 1].forEach(function (sd) {
        var nMode = sd > 0 ? 'side+' : 'side-';
        var rA = ell(sd * 62, 56, -0.016); rA[0] -= sd * 0.016;
        var lockA = [
          rA,
          [sd * 0.224, 0.120, -0.150],
          [sd * 0.222, 0.000, -0.180],
          [sd * 0.214, -0.165, F.shoulderZ - 0.006],
          [sd * 0.204, -0.335, F.shoulderZ - 0.050],
          [sd * 0.182, -0.465, F.shoulderZ - 0.085]
        ];
        L.push(makeRibbon(lockA, wSide, sd > 0 ? 0 : 1, { normal: nMode, renderOrder: 5, amp: 0.028, segs: 16 }));
        var r3 = ell(sd * 34, 52, -0.012);
        var wisp = [
          r3,
          [sd * 0.178, 0.170, -0.244],
          [sd * 0.172, 0.070, -0.264],
          [sd * 0.170, -0.040, -0.244],
          [sd * 0.162, -0.155, -0.210]
        ];
        L.push(makeRibbon(wisp, wThin, (sd > 0 ? 2 : 3), { normal: nMode, renderOrder: 6, amp: 0.020, segs: 12 }));
      });
    })();

    // ============================================================================
    //  정수리 파팅 스트립 + 뒷 정수리 오버레이 (long·half 공용)
    //   가르마(정면 a=0)에서 시작해 양옆·뒤로 흘러내리는 다발 → 두피 캡 위에 결층을 입힌다.
    // ============================================================================
    (function buildCrown() {
      var S = styleGroups.shared;
      var SPEC = [
        // [가르마 위상 θ0, 도달 방위 aEnd, 도달 극각 θEnd, 폭]
        [8,  60, 58, 0.100],
        [13, 76, 74, 0.106],
        [18, 92, 92, 0.112],
        [23, 108, 104, 0.116],
        [28, 124, 116, 0.116],
        [34, 142, 126, 0.112],
        [40, 160, 130, 0.106]
      ];
      [-1, 1].forEach(function (sd) {
        SPEC.forEach(function (sp, i) {
          var startTh = sp[0], endA = sp[1], endTh = sp[2], w = sp[3];
          var pts = [];
          var N = 5;
          for (var k = 0; k <= N; k++) {
            var t = k / N;
            var a = sd * endA * Math.pow(t, 0.85);
            var th = startTh + (endTh - startTh) * Math.pow(t, 1.06);
            var lift = 0.005 + 0.018 * Math.sin(Math.min(1, t * 1.18) * Math.PI) * (1 - 0.28 * t);
            pts.push(ell(a, th, lift));
          }
          S.push(makeRibbon(pts, function (v) { return w * wStrip(v); }, i % mats.length, { normal: 'radial', renderOrder: 3, amp: 0.006, segs: 16 }));
        });
      });
      // 뒷 정수리 오버레이 2장
      [-40, 40].forEach(function (sd, i) {
        var ctrl = [
          ell(180 - sd, 24, 0.006),
          ell(180 - sd * 1.5, 45, 0.014),
          ell(180 - sd * 1.9, 67, 0.014),
          ell(180 - sd * 2.1, 86, 0.006)
        ];
        ctrl[0][2] += 0.004;
        S.push(makeRibbon(ctrl, wCrown, i + 1, { normal: 'radial', renderOrder: 3, amp: 0.008, segs: 12 }));
      });
      // 크라운 오버랩 커버 (IMG_3619) — 가르마 상단~정수리 틈이 보이지 않도록 겹침 스트립 3장
      //   ※ lift 를 낮게(0.004~0.010) 유지해야 낮은 시점에서 머리 위로 떠 리본(검은 띄)을 만들지 않는다.
      [-1, 1].forEach(function (sd) {
        var OV = [
          [7,  54,  56, 0.118],
          [8,  92,  84, 0.120],
          [10, 132, 112, 0.118]
        ];
        OV.forEach(function (sp, i) {
          var pts = [];
          var N = 5;
          for (var k = 0; k <= N; k++) {
            var t = k / N;
            var a = sd * sp[1] * Math.pow(t, 0.85);
            var th = sp[0] + (sp[2] - sp[0]) * Math.pow(t, 1.06);
            var lift = 0.004 + 0.006 * Math.sin(Math.min(1, t * 1.18) * Math.PI);
            pts.push(ell(a, th, lift));
          }
          S.push(makeRibbon(pts, function (v) { return sp[3] * wStrip(v); }, (i + 2) % mats.length, { normal: 'radial', renderOrder: 4, amp: 0.004, segs: 16 }));
        });
      });
    })();

    // ============================================================================
    //  관자놀이 ~ 귀 앞/위 옆머리 커버 (IMG_3618 · 긴 웨이브·반묶음 공용)
    //   헤어라인(관자놀이 → 귀 위)을 따라 빗어 넘긴 알파 스트랜드 레이어.
    //   ※ 정면 얼굴(|a| < 42°)은 절대 덮지 않게 방위 42°~90° 구간에만 둔다.
    // ============================================================================
    (function buildTemple() {
      var S = styleGroups.shared;
      function sweep(sd, spec, widthBase, matIdx, rc) {
        var pts = spec.map(function (q) { return ell(sd * q[0], q[1], q[2]); });
        S.push(makeRibbon(pts, function (v) {
          return (widthBase + widthBase * 0.30 * Math.sin(Math.min(1, v * 1.1) * Math.PI)) * (1 - 0.30 * Math.pow(v, 2.6));
        }, matIdx, { normal: 'radial', renderOrder: rc, amp: 0.010, segs: 16 }));
      }
      [-1, 1].forEach(function (sd) {
        var mi = sd > 0 ? 0 : 1;
        // ① 큰 관자놀이 스윕: 정수리 가르마 옆 → 관자놀이 → 귀 앞/위
        sweep(sd, [
          [12, 26, 0.006], [28, 42, 0.008], [44, 58, 0.008],
          [58, 72, 0.007], [68, 82, 0.006], [72, 90, 0.004]
        ], 0.100, mi, 4);
        // ② 뒤쪽 커버 스윕: 살짝 뒤(귀 위)까지 겹쳐 틈을 막는다
        sweep(sd, [
          [20, 32, 0.008], [36, 48, 0.010], [52, 64, 0.010],
          [66, 78, 0.009], [78, 87, 0.008], [84, 91, 0.005]
        ], 0.086, mi + 2, 4);
        // ③ 이마 옆 → 관자놀이 앞가닥 (얇은 잔머리)
        sweep(sd, [
          [34, 50, 0.005], [44, 62, 0.007], [54, 74, 0.007],
          [62, 84, 0.006], [66, 90, 0.004]
        ], 0.052, (mi + 1) % mats.length, 5);
      });
    })();

    var validRibbons = ribbons;
    ribbons.forEach(function (r) { hairRoot.add(r.mesh); });
    if (tieMesh) hairRoot.add(tieMesh);

    // ============================================================================
    //  ④ 투구 (절차적 — ON 시 헤어 자동 숨김)
    // ============================================================================
    var helmet = new T.Group(); helmet.name = 'helmet-off'; helmet.visible = false;
    (function buildHelmet() {
      var steel = new T.MeshStandardMaterial({ color: 0x6b727d, metalness: 0.88, roughness: 0.42, envMapIntensity: 0.75, side: T.DoubleSide });
      var steelDark = new T.MeshStandardMaterial({ color: 0x474d57, metalness: 0.86, roughness: 0.48, envMapIntensity: 0.65, side: T.DoubleSide });
      var gold = new T.MeshStandardMaterial({ color: 0xd2a453, metalness: 0.92, roughness: 0.32, envMapIntensity: 1.1, side: T.DoubleSide });
      var helmR = function (a, th) { return ell(a, th, 0.008); };
      function addPatch(mat, a0, a1, th0, th1, cols, rows, name) {
        var m = new T.Mesh(patchGeo(helmR, a0, a1, th0, th1, cols, rows), mat);
        m.name = name; m.frustumCulled = false; m.castShadow = false;
        helmet.add(m);
        return m;
      }
      addPatch(steel, -180, 180, 0, 52, 40, 12, 'helm-dome');         // 돔 (정수리 → 눈썹 위)
      addPatch(steelDark, -76, 76, 74, 122, 22, 10, 'helm-faceplate'); // 얼굴판 (눈 슬릿 아래 ~ 턱)
      addPatch(steel, 72, 288, 52, 122, 40, 10, 'helm-neckguard');    // 볼·목 가드
      addPatch(gold, -7, 7, 50, 114, 4, 10, 'helm-noseguard');        // 코 가드
      addPatch(gold, -180, 180, 50, 56, 44, 2, 'helm-browband');      // 눈썹 금띠
      addPatch(gold, -8, 8, 4, 47, 4, 8, 'helm-crest-front');         // 크레스트
      addPatch(gold, 172, 188, 4, 47, 4, 8, 'helm-crest-back');
    })();
    group.add(helmet);

    // ============================================================================
    //  상태 & API
    // ============================================================================
    var state = { style: 'long', color: 'sapphire', wind: true, helmet: false };

    function applyVisibility() {
      var hairVisible = !state.helmet && state.style !== 'off';
      hairRoot.visible = hairVisible;
      validRibbons.forEach(function (r) {
        var on = false;
        if (state.style === 'long') on = styleGroups.long.indexOf(r) >= 0 || styleGroups.shared.indexOf(r) >= 0;
        else if (state.style === 'half') on = styleGroups.half.indexOf(r) >= 0 || styleGroups.shared.indexOf(r) >= 0;
        r.mesh.visible = on;
      });
      hairCap.visible = state.style !== 'off';
      //  속캡 색: 헤어 ON 이면 헤어라인 위를 모발 톤으로 블렌딩(정점 컬러), 헤어 OFF 면 원래 피부톤 그대로
      paintSkinCap();
      if (tieMesh) tieMesh.visible = state.style === 'half';
      helmet.visible = !!state.helmet;
    }

    function applyColor() {
      var c = COLOR_PRESETS[state.color] || COLOR_PRESETS.sapphire;
      capMat.color.copy(srgbColor(c.hair));
      capMat.roughness = c.strandRough;
      capMat.emissive.copy(srgbColor(c.hair)).multiplyScalar(0.16);
      capMat.needsUpdate = true;
      strandMats.forEach(function (m) { m.color.copy(srgbColor(c.hair)); m.roughness = c.strandRough; });
      //  역광·그늘진 리본이 새까맑게 떨어지지 않도록 약한 자체발광(모발 색의 16%) — 특히 달빛 백금 정수리 그림자 완화
      strandMats.forEach(function (m) { m.emissive.copy(srgbColor(c.hair)).multiplyScalar(0.16); });
      strandMats.forEach(function (m) { m.needsUpdate = true; });
      paintSkinCap();
    }

    function resetRibbons() {
      validRibbons.forEach(function (r) { r.pos.set(r.base); r.geo.attributes.position.needsUpdate = true; });
    }

    function update(t) {
      if (!state.wind || !hairRoot.visible) return;
      for (var ri = 0; ri < validRibbons.length; ri++) {
        var r = validRibbons[ri];
        if (!r.mesh.visible) continue;
        var pos = r.pos, base = r.base, segs = r.segs;
        var gust = 0.55 + 0.45 * Math.sin(t * 0.85 + r.phase * 0.31);
        for (var i = 0; i <= segs; i++) {
          var sw = r.weights[i * 2] * r.amp * gust;
          var vv = i / segs;
          var ox = (Math.sin(t * 1.55 * r.kf + r.phase + vv * 2.35) * 0.72 + Math.sin(t * 2.75 * r.kf + r.phase * 1.9 + vv * 4.3) * 0.28) * sw;
          var oz = Math.cos(t * 1.20 * r.kf + r.phase * 1.3 + vv * 1.9) * sw * 0.52;
          var oy = Math.sin(t * 1.85 * r.kf + r.phase * 0.7 + vv * 2.8) * sw * 0.10;
          var o = i * 6;
          pos[o + 0] = base[o + 0] + ox; pos[o + 1] = base[o + 1] + oy; pos[o + 2] = base[o + 2] + oz;
          pos[o + 3] = base[o + 3] + ox; pos[o + 4] = base[o + 4] + oy; pos[o + 5] = base[o + 5] + oz;
        }
        r.geo.attributes.position.needsUpdate = true;
      }
    }

    var api = {
      group: group,
      skinCap: skinCap,
      hairCap: hairCap,
      helmet: helmet,
      frame: F,
      setStyle: function (s) { if (STYLES.indexOf(s) < 0) return; state.style = s; applyVisibility(); },
      setColor: function (c) { if (!COLOR_PRESETS[c]) return; state.color = c; applyColor(); },
      setWind: function (on) { state.wind = !!on; if (!state.wind) resetRibbons(); },
      setHelmet: function (on) { state.helmet = !!on; applyVisibility(); },
      update: update,
      getState: function () {
        return { style: state.style, styleLabel: STYLE_LABELS[state.style], color: state.color, colorLabel: COLOR_PRESETS[state.color].label, wind: state.wind, helmet: state.helmet, hairVisible: hairRoot.visible, ribbonCount: validRibbons.length, hasHeadTable: haveTable };
      },
      _debug: function () { return { ribbons: validRibbons.length, meshes: hairMeshes.length }; }
    };

    applyColor();
    applyVisibility();
    return api;
  }

  global.HairDarkEngine = {
    version: '1.3.0',
    create: create,
    STYLES: STYLES,
    STYLE_LABELS: STYLE_LABELS,
    COLOR_PRESETS: COLOR_PRESETS
  };
})(typeof window !== 'undefined' ? window : this);
