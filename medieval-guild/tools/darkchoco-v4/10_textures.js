/* 다크초코 3D 엔진 v4 — procedural PBR texture lab (Canvas 2D → Albedo · Normal · ORM) */
'use strict';

const TexLib = {};

/* ─────────── forged worn steel (1024) ─────────── */
TexLib.steel = function () {
  const S = TQ(1024);
  const hDent = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 11 });
  const hHam = fbmField(S, { cells: 9, oct: 4, gain: 0.5, seed: 12 });
  const hFine = fbmField(S, { cells: 72, oct: 3, gain: 0.55, seed: 13 });
  const patch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 14 });
  const rnd = rng32(777);
  const scratch = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 300; i++) {
      const x = rnd() * S, y = rnd() * S, len = 16 + rnd() * rnd() * 240, ang = rnd() * TAU;
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.12 + rnd() * 0.42).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rnd() * 1.2;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.quadraticCurveTo((x + x2) / 2 + (rnd() - 0.5) * 8, (y + y2) / 2 + (rnd() - 0.5) * 8, x2, y2);
      ctx.stroke();
    }
    for (let i = 0; i < 70; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1 + rnd() * 2.4;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.42)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });

  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dent = hDent[k], ham = hHam[k], fine = hFine[k], pt = patch[k], sc = scratch[k];
      const rust = smooth(0.64, 0.84, pt * 0.84 + ham * 0.22 + 0.01);   // old rust patches
      const pit = fine < 0.26 ? 1 : 0;
      let v = 0.42 + 0.42 * ham + 0.22 * (dent - 0.5) + 0.12 * (fine - 0.5);
      v = clamp(v, 0, 1);
      let col = mix3([58, 60, 64], [156, 157, 156], v);
      // warm forge patina, subtle
      col = mix3(col, [134, 124, 108], pt * 0.30);
      // old rust: desaturated brown
      const rc = mix3([74, 52, 38], [132, 96, 68], clamp(fine * 1.1, 0, 1));
      col = mix3(col, rc, rust * 0.62);
      // scratches expose brighter metal
      col = mix3(col, [196, 200, 206], clamp(sc * 0.55, 0, 1));
      if (pit) col = [col[0] * 0.90, col[1] * 0.90, col[2] * 0.90];

      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;

      height[k] = dent * 0.62 + ham * 0.28 + fine * 0.05 - sc * 0.24 - rust * 0.03;
      ao[k] = 0.76 + 0.24 * smooth(0.22, 0.78, dent * 0.5 + ham * 0.5) - pit * 0.06;
      rough[k] = clamp(0.33 + 0.22 * pt + 0.36 * rust + 0.10 * (fine - 0.5) - 0.10 * Math.min(1, sc), 0.20, 0.94);
      metal[k] = clamp(0.96 - 0.60 * rust - pit * 0.10 + 0.02, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'steel', label: 'Steel', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── tattered crimson cloth (1024) ─────────── */
TexLib.clothRed = function () {
  const S = TQ(1024);
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 31 });
  const fine = fbmField(S, { cells: 96, oct: 2, gain: 0.5, seed: 32 });
  const wear = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 33 });
  const streak = fbmField(S, { cellsX: 22, cellsY: 2, oct: 3, gain: 0.5, seed: 34 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
      const fx = ((x % 4) + 0.5) / 4, fy = ((y % 4) + 0.5) / 4;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k], st = streak[k];
      const shade = (0.62 + 0.46 * wv) * (0.56 + 0.74 * f);
      let col = [Math.min(255, 96 * shade), Math.min(255, 23 * shade + 4), Math.min(255, 21 * shade + 3)];
      // dusty faded patches
      const fade = smooth(0.56, 0.88, wr * 0.72 + st * 0.30) * 0.55;
      col = mix3(col, [116 * (0.8 + 0.3 * wv), 60 * (0.8 + 0.3 * wv), 48 * (0.8 + 0.3 * wv)], fade);
      // deep grime and old blood
      const grime = smooth(0.58, 0.92, st * 0.62 + wr * 0.44) * 0.62;
      col = mix3(col, [24, 9, 8], grime);
      if (fn > 0.82) col = mix3(col, [150, 112, 94], 0.20);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.62 + wv * 0.22 + fn * 0.05 + wr * 0.05;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp(0.86 + 0.08 * (fn - 0.5) + 0.05 * wr, 0.7, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 21);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'clothRed', label: 'Crimson Cloth', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── weathered shield wood (1024) ─────────── */
TexLib.wood = function () {
  const S = TQ(1024);
  const grainF = fbmField(S, { cellsX: 56, cellsY: 4, oct: 3, gain: 0.55, seed: 41 });
  const fineF = fbmField(S, { cellsX: 180, cellsY: 8, oct: 2, gain: 0.5, seed: 42 });
  const patch = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 43 });
  const rnd = rng32(4242);
  const scars = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i++) {
      const x = rnd() * S, y = rnd() * S, len = 20 + rnd() * rnd() * 220, ang = Math.PI * 0.5 + (rnd() - 0.5) * 1.2 + (rnd() < 0.16 ? rnd() * 2 : 0);
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.16 + rnd() * 0.5).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
    }
    for (let i = 0; i < 60; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1.5 + rnd() * 3.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  });
  const tone = [0.0, 0.30, -0.18, 0.14];
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const plank = Math.floor(x / 256), lx = x % 256;
      const seam = 1 - smooth(0.5, 3.0, Math.min(lx, 256 - lx));
      const warp = 6 * Math.sin(y * 0.022 + plank * 1.9) + 3 * Math.sin(y * 0.065 + plank * 0.7);
      const gx = ((x + warp) % S + S) % S | 0;
      const grain = grainF[y * S + gx], fn = fineF[y * S + ((x + warp * 1.6) % S + S) % S | 0];
      const pt = patch[k], sc = scars[k];
      const tw = tone[plank];
      let v = clamp(0.34 + 0.48 * grain + 0.30 * tw + 0.10 * (fn - 0.5), 0, 1);
      let col = mix3([40, 31, 24], [96, 78, 60], v);
      // silver-grey weathering
      const wx = smooth(0.50, 0.86, pt * 0.8 + grain * 0.25) * 0.52;
      col = mix3(col, [96 * (0.75 + 0.4 * grain), 92 * (0.75 + 0.4 * grain), 86 * (0.75 + 0.4 * grain)], wx);
      // dark grime and water stains
      const dirt = smooth(0.60, 0.92, pt * 0.6 + grain * 0.4) * 0.55;
      col = mix3(col, [22, 16, 11], dirt);
      // seams
      col = mix3(col, [14, 10, 7], seam * 0.94);
      // scratches
      col = mix3(col, [156, 136, 108], clamp(sc * 0.50, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = grain * 0.36 + fn * 0.07 - sc * 0.24 + pt * 0.10 - seam * 0.50;
      ao[k] = clamp(1 - seam * 0.64 - dirt * 0.28 - sc * 0.08, 0, 1);
      rough[k] = clamp(0.72 + 0.18 * pt + 0.08 * (grain - 0.5) + 0.06 * dirt, 0.5, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'wood', label: 'Shield Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── worn leather (512) ─────────── */
TexLib.leather = function () {
  const S = 512;
  const grain = fbmField(S, { cells: 44, oct: 4, gain: 0.56, seed: 51 });
  const patch = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 52 });
  const rnd = rng32(5252);
  const crease = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      let x = rnd() * S, y = rnd() * S;
      const ang = rnd() * TAU, len = 20 + rnd() * 90;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      const seg = 6;
      for (let s = 1; s <= seg; s++) {
        x += Math.cos(ang + (rnd() - 0.5) * 1.1) * len / seg;
        y += Math.sin(ang + (rnd() - 0.5) * 1.1) * len / seg;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const g = grain[k], pt = patch[k], cr = crease[k];
      let v = clamp(0.26 + 0.58 * g + 0.30 * (pt - 0.5), 0, 1);
      let col = mix3([40, 26, 15], [106, 72, 42], v);
      const worn = smooth(0.62, 0.90, pt) * 0.45;
      col = mix3(col, [136, 102, 66], worn);
      col = mix3(col, [20, 12, 7], clamp(cr * 0.8, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.50 + pt * 0.14 - cr * 0.50;
      ao[k] = clamp(0.82 + 0.18 * g - cr * 0.3, 0, 1);
      rough[k] = clamp(0.62 + 0.22 * pt + 0.10 * (g - 0.5), 0.45, 0.95);
      metal[k] = 0.02;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'leather', label: 'Leather', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── aged brass trim (512) ─────────── */
TexLib.brass = function () {
  const S = 512;
  const mott = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 61 });
  const fine = fbmField(S, { cells: 40, oct: 3, gain: 0.55, seed: 62 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const m = mott[k], fn = fine[k];
      const tarn = smooth(0.56, 0.86, m * 0.72 + fn * 0.34);
      let col = mix3([98, 72, 34], [196, 156, 86], clamp(m * 0.8 + fn * 0.35, 0, 1));
      col = mix3(col, [60, 46, 26], tarn * 0.85);
      if (fn > 0.74 && m > 0.58) col = mix3(col, [72, 94, 78], 0.30);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = m * 0.45 + fn * 0.22;
      ao[k] = clamp(0.84 + 0.16 * m - tarn * 0.12, 0, 1);
      rough[k] = clamp(0.26 + 0.16 * m + 0.38 * tarn + 0.06 * (fn - 0.5), 0.15, 0.9);
      metal[k] = clamp(1.0 - 0.25 * tarn, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 8);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'brass', label: 'Brass', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── riveted chainmail (512) ─────────── */
TexLib.mail = function () {
  const S = 512;
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  const SP = 24, R = 9.2, W = 3.3;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      let best = 0, bestAng = 0;
      const rowBase = Math.floor(y / SP);
      for (let dr = -1; dr <= 1; dr++) {
        const row = rowBase + dr;
        const cyc = row * SP + SP / 2;
        const off = (((row % 2) + 2) % 2) ? SP / 2 : 0;
        const cxc = Math.round((x - off - SP / 2) / SP) * SP + off + SP / 2;
        const dx = x - cxc, dy = y - cyc;
        const d = Math.sqrt(dx * dx + dy * dy);
        const rr = d - R;
        if (Math.abs(rr) < W) {
          const hh = Math.sqrt(1 - (rr / W) * (rr / W));
          if (hh > best) { best = hh; bestAng = Math.atan2(dy, dx); }
        }
      }
      if (best > 0.01) {
        const hl = 0.5 + 0.5 * Math.cos(bestAng - (-2.25));
        const lum = 0.32 + 0.56 * best * (0.58 + 0.44 * hl);
        ad[i] = Math.min(255, 86 * lum + 14);
        ad[i + 1] = Math.min(255, 90 * lum + 16);
        ad[i + 2] = Math.min(255, 98 * lum + 18);
        ad[i + 3] = 255;
        ao[k] = 0.52 + 0.48 * best; rough[k] = 0.42 + 0.24 * (1 - best); metal[k] = 0.94;
      } else {
        ad[i] = 8; ad[i + 1] = 9; ad[i + 2] = 12; ad[i + 3] = 255;
        ao[k] = 0.26; rough[k] = 0.85; metal[k] = 0.30;
      }
      height[k] = best * 0.9;
      i += 4;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'mail', label: 'Chainmail', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── weathered skin (512) ─────────── */
TexLib.skin = function () {
  const S = 512;
  const mott = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 71 });
  const fine = fbmField(S, { cells: 64, oct: 3, gain: 0.55, seed: 72 });
  const wrinkle = fbmField(S, { cellsX: 5, cellsY: 20, oct: 3, gain: 0.5, seed: 73 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const m = mott[k], fn = fine[k], wr = wrinkle[k];
      let col = mix3([138, 94, 74], [184, 138, 110], clamp(m * 0.78 + fn * 0.28, 0, 1));
      col = mix3(col, [152, 92, 76], smooth(0.58, 0.86, m) * 0.40);
      col = mix3(col, [104, 70, 56], smooth(0.62, 0.9, wr) * 0.34);
      col = [col[0] * (0.94 + 0.12 * fn), col[1] * (0.94 + 0.12 * fn), col[2] * (0.94 + 0.12 * fn)];
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = m * 0.20 + fn * 0.12 + wr * 0.28;
      ao[k] = clamp(0.86 + 0.14 * m - smooth(0.7, 0.95, wr) * 0.14, 0, 1);
      rough[k] = clamp(0.56 + 0.20 * m + 0.10 * wr, 0.4, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 8);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'skin', label: 'Skin', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── grizzled hair / beard (512) ─────────── */
TexLib.hair = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 81 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 82 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 83 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([28, 22, 17], [88, 74, 60], smooth(0.26, 0.80, strand));
      const grey = smooth(0.70, 0.94, strand * 0.72 + b * 0.34);
      col = mix3(col, [136, 126, 112], grey * 0.55);
      if (strand < 0.28) col = mix3(col, [14, 11, 9], 0.6);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.62 + 0.38 * strand, 0, 1);
      rough[k] = clamp(0.56 + 0.18 * (1 - strand), 0.4, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hair', label: 'Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ─────────── dark navy cloth (512) ─────────── */
TexLib.clothNavy = function () {
  const S = 512;
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: 131 });
  const fine = fbmField(S, { cells: 88, oct: 2, gain: 0.5, seed: 132 });
  const wear = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 133 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / 4), cy = Math.floor(y / 4);
      const fx = ((x % 4) + 0.5) / 4, fy = ((y % 4) + 0.5) / 4;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k];
      const shade = (0.66 + 0.42 * wv) * (0.68 + 0.56 * f);
      let col = [Math.min(255, 40 * shade), Math.min(255, 52 * shade + 3), Math.min(255, 78 * shade + 5)];
      const fade = smooth(0.55, 0.86, wr) * 0.45;
      col = mix3(col, [82, 94, 118], fade);
      const grime = smooth(0.62, 0.94, wr * 0.6 + fn * 0.45) * 0.55;
      col = mix3(col, [10, 13, 20], grime);
      if (fn > 0.82) col = mix3(col, [120, 122, 134], 0.16);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.62 + wv * 0.22 + fn * 0.05 + wr * 0.05;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp(0.86 + 0.08 * (fn - 0.5) + 0.05 * wr, 0.7, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'clothNavy', label: 'Navy Cloth', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ═══════════ v4.1 — 4-class material library (clothGreen · clothArcane · clothBlack · linen · leatherDark · steelDark · yew · hairWhite · arcane) ═══════════ */

function mkClothTex(cfg) {
  const S = TQ(cfg.size || 512);
  const fold = fbmField(S, { cellsX: 5, cellsY: 2, oct: 4, gain: 0.55, seed: cfg.seed });
  const fine = fbmField(S, { cells: 88, oct: 2, gain: 0.5, seed: cfg.seed + 1 });
  const wear = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: cfg.seed + 2 });
  const streak = fbmField(S, { cellsX: 20, cellsY: 2, oct: 3, gain: 0.5, seed: cfg.seed + 3 });
  const weaveP = cfg.weave || 4;
  let thread = null;
  if (cfg.thread) {
    thread = drawLayer(S, function (ctx) {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S);
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = Math.max(1.5, S / 300);
      const step = S / 16;
      for (let j = 0; j < 32; j++) {
        for (let i = 0; i < 16; i++) {
          const off = (j % 2) * step * 0.5;
          const cx = i * step + off + step * 0.25, cy = j * step * 0.5 + step * 0.25;
          // small embroidered diamonds + dot
          ctx.beginPath();
          ctx.moveTo(cx, cy - step * 0.24); ctx.lineTo(cx + step * 0.24, cy); ctx.lineTo(cx, cy + step * 0.24); ctx.lineTo(cx - step * 0.24, cy); ctx.closePath();
          ctx.stroke();
        }
      }
    });
  }
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const cx = Math.floor(x / weaveP), cy = Math.floor(y / weaveP);
      const fx = ((x % weaveP) + 0.5) / weaveP, fy = ((y % weaveP) + 0.5) / weaveP;
      let wv = ((cx + cy) & 1) === 0 ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      wv = Math.pow(wv, 0.65);
      const f = fold[k], fn = fine[k], wr = wear[k], st = streak[k];
      const shade = (0.60 + 0.46 * wv) * (cfg.flat ? (0.82 + 0.34 * f) : (0.56 + 0.74 * f));
      let col = [Math.min(255, cfg.dark[0] * shade), Math.min(255, cfg.dark[1] * shade), Math.min(255, cfg.dark[2] * shade)];
      const fade = smooth(0.56, 0.88, wr * 0.72 + st * 0.30) * (cfg.fadeAmt === undefined ? 0.5 : cfg.fadeAmt);
      const fm = 0.8 + 0.3 * wv;
      col = mix3(col, [cfg.fade[0] * fm, cfg.fade[1] * fm, cfg.fade[2] * fm], fade);
      const grime = smooth(0.58, 0.92, st * 0.62 + wr * 0.44) * 0.58;
      col = mix3(col, cfg.grime, grime);
      let th = 0;
      if (thread) {
        th = smooth(0.18, 0.65, thread[k]);
        col = mix3(col, cfg.threadCol || [188, 158, 96], th * 0.86);
      }
      if (fn > 0.82) col = mix3(col, cfg.fuzz || [140, 132, 116], 0.18);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = f * 0.60 + wv * 0.20 + fn * 0.05 + wr * 0.05 + th * 0.30;
      ao[k] = clamp(0.70 + 0.30 * smooth(0.18, 0.82, f) - grime * 0.08, 0, 1);
      rough[k] = clamp((cfg.rough || 0.86) + 0.08 * (fn - 0.5) + 0.05 * wr - th * 0.28, 0.3, 0.98);
      metal[k] = th * (cfg.threadMetal === undefined ? 0.55 : cfg.threadMetal);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, cfg.ns || 16);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: cfg.key, label: cfg.label, size: S, albedo: albedo, normal: normal, orm: orm };
}

/* forest ranger cloth (1024) */
TexLib.clothGreen = function () {
  return mkClothTex({ key: 'clothGreen', label: 'Ranger Cloth', size: 1024, seed: 211, weave: 4,
    dark: [30, 46, 30], fade: [104, 112, 78], grime: [10, 16, 11], fuzz: [128, 130, 104], ns: 22, rough: 0.88 });
};
/* deep violet arcane robe with woven gold thread (1024) */
TexLib.clothArcane = function () {
  return mkClothTex({ key: 'clothArcane', label: 'Arcane Robe', size: 1024, seed: 231, weave: 4,
    dark: [40, 22, 74], fade: [100, 70, 150], grime: [13, 7, 24], fuzz: [130, 112, 170], ns: 20, rough: 0.84,
    thread: true, threadCol: [196, 162, 92], threadMetal: 0.72 });
};
/* charcoal assassin cloth (512) */
TexLib.clothBlack = function () {
  return mkClothTex({ key: 'clothBlack', label: 'Shadow Cloth', size: 512, seed: 251, weave: 4,
    dark: [28, 30, 38], fade: [78, 84, 100], grime: [8, 8, 12], fuzz: [104, 108, 124], ns: 16, rough: 0.88, fadeAmt: 0.48 });
};
/* coarse off-white linen tunic / fletching (512) */
TexLib.linen = function () {
  return mkClothTex({ key: 'linen', label: 'Linen', size: 512, seed: 271, weave: 3,
    dark: [138, 126, 102], fade: [192, 182, 156], grime: [78, 66, 48], fuzz: [214, 206, 186], ns: 13, rough: 0.90, fadeAmt: 0.30 });
};

/* dark oiled leather (512) */
TexLib.leatherDark = function () {
  const S = 512;
  const grain = fbmField(S, { cells: 44, oct: 4, gain: 0.56, seed: 311 });
  const patch = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 312 });
  const rnd = rng32(5252);
  const crease = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      let x = rnd() * S, y = rnd() * S;
      const ang = rnd() * TAU, len = 20 + rnd() * 90;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.25 + rnd() * 0.45).toFixed(3) + ')';
      ctx.lineWidth = 0.7 + rnd() * 1.4;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 1; s <= 6; s++) { x += Math.cos(ang + (rnd() - 0.5) * 1.1) * len / 6; y += Math.sin(ang + (rnd() - 0.5) * 1.1) * len / 6; ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const g = grain[k], pt = patch[k], cr = crease[k];
      const v = clamp(0.22 + 0.56 * g + 0.30 * (pt - 0.5), 0, 1);
      let col = mix3([18, 14, 12], [62, 48, 38], v);
      col = mix3(col, [92, 74, 56], smooth(0.62, 0.90, pt) * 0.36);
      col = mix3(col, [8, 6, 5], clamp(cr * 0.8, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.50 + pt * 0.14 - cr * 0.50;
      ao[k] = clamp(0.82 + 0.18 * g - cr * 0.3, 0, 1);
      rough[k] = clamp(0.46 + 0.24 * pt + 0.10 * (g - 0.5), 0.30, 0.9);
      metal[k] = 0.02;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'leatherDark', label: 'Dark Leather', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* blackened / blued steel (512) */
TexLib.steelDark = function () {
  const S = 512;
  const hDent = fbmField(S, { cells: 3, oct: 5, gain: 0.55, seed: 411 });
  const hHam = fbmField(S, { cells: 9, oct: 4, gain: 0.5, seed: 412 });
  const hFine = fbmField(S, { cells: 60, oct: 3, gain: 0.55, seed: 413 });
  const patch = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 414 });
  const rnd = rng32(4777);
  const scratch = drawLayer(S, function (ctx) {
    ctx.lineCap = 'round';
    for (let i = 0; i < 170; i++) {
      const x = rnd() * S, y = rnd() * S, len = 10 + rnd() * rnd() * 150, ang = rnd() * TAU;
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.12 + rnd() * 0.42).toFixed(3) + ')';
      ctx.lineWidth = 0.5 + rnd() * 1.1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); ctx.stroke();
    }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dent = hDent[k], ham = hHam[k], fine = hFine[k], pt = patch[k], sc = scratch[k];
      const blue = smooth(0.50, 0.84, pt * 0.7 + ham * 0.3);
      let v = clamp(0.38 + 0.40 * ham + 0.22 * (dent - 0.5) + 0.12 * (fine - 0.5), 0, 1);
      let col = mix3([22, 24, 30], [78, 84, 98], v);
      col = mix3(col, [34, 46, 78], blue * 0.55);
      col = mix3(col, [150, 160, 178], clamp(sc * 0.5, 0, 1));
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = dent * 0.62 + ham * 0.28 + fine * 0.05 - sc * 0.24;
      ao[k] = 0.76 + 0.24 * smooth(0.22, 0.78, dent * 0.5 + ham * 0.5);
      rough[k] = clamp(0.26 + 0.20 * pt + 0.10 * (fine - 0.5) - 0.10 * Math.min(1, sc), 0.16, 0.8);
      metal[k] = clamp(0.96 - 0.25 * blue, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 11);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'steelDark', label: 'Dark Steel', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* yew bow / staff wood — seamless grain, no plank seams (512) */
TexLib.yew = function () {
  const S = 512;
  const grain = fbmField(S, { cellsX: 44, cellsY: 3, oct: 3, gain: 0.55, seed: 511 });
  const fine = fbmField(S, { cellsX: 150, cellsY: 6, oct: 2, gain: 0.5, seed: 512 });
  const knot = fbmField(S, { cells: 4, oct: 4, gain: 0.55, seed: 513 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const warp = 5 * Math.sin(y * 0.018 + 0.4) + 2.5 * Math.sin(y * 0.052 + 1.7);
      const gx = ((x + warp) % S + S) % S | 0;
      const g = grain[y * S + gx], fn = fine[y * S + gx], kn = knot[k];
      let v = clamp(0.30 + 0.55 * g + 0.16 * (fn - 0.5), 0, 1);
      let col = mix3([34, 23, 13], [112, 80, 46], v);
      col = mix3(col, [146, 112, 68], smooth(0.60, 0.90, kn) * 0.40);
      col = mix3(col, [18, 12, 7], smooth(0.62, 0.92, 1 - g * 0.8 - fn * 0.2) * 0.5);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = g * 0.46 + fn * 0.10 + kn * 0.08;
      ao[k] = clamp(0.80 + 0.20 * g, 0, 1);
      rough[k] = clamp(0.44 + 0.22 * kn + 0.10 * (g - 0.5), 0.3, 0.85);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'yew', label: 'Yew Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* silver-white elder beard / hair (512) */
TexLib.hairWhite = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 611 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 612 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 613 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([104, 102, 98], [226, 222, 212], smooth(0.24, 0.80, strand));
      col = mix3(col, [244, 242, 236], smooth(0.72, 0.95, strand * 0.72 + b * 0.34) * 0.5);
      if (strand < 0.27) col = mix3(col, [58, 56, 54], 0.55);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
      rough[k] = clamp(0.52 + 0.18 * (1 - strand), 0.36, 0.88);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hairWhite', label: 'White Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* grizzled steel-grey beard hair (512) */
TexLib.hairGrey = function () {
  const S = 512;
  const s1 = fbmField(S, { cellsX: 44, cellsY: 2, oct: 3, gain: 0.55, seed: 811 });
  const s2 = fbmField(S, { cellsX: 110, cellsY: 3, oct: 2, gain: 0.5, seed: 812 });
  const s3 = fbmField(S, { cellsX: 6, cellsY: 2, oct: 3, gain: 0.5, seed: 813 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = s1[k], b = s2[k], c = s3[k];
      const strand = clamp(a * 0.58 + b * 0.32 + c * 0.16, 0, 1);
      let col = mix3([62, 55, 47], [152, 140, 122], smooth(0.24, 0.80, strand));
      col = mix3(col, [204, 196, 180], smooth(0.68, 0.94, strand * 0.72 + b * 0.34) * 0.6);
      if (strand < 0.27) col = mix3(col, [30, 25, 20], 0.55);
      ad[i] = col[0]; ad[i + 1] = col[1]; ad[i + 2] = col[2]; ad[i + 3] = 255;
      i += 4;
      height[k] = strand * 0.8;
      ao[k] = clamp(0.64 + 0.36 * strand, 0, 1);
      rough[k] = clamp(0.54 + 0.18 * (1 - strand), 0.38, 0.9);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'hairGrey', label: 'Grey Hair', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* arcane orb crystal energy (256) — swirl emissive texture */
TexLib.arcane = function () {
  const S = 256;
  const n1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 711 });
  const n2 = fbmField(S, { cells: 12, oct: 3, gain: 0.5, seed: 712 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  const cx = S / 2, cy = S / 2;
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const dx = (x - cx) / cx, dy = (y - cy) / cy;
      const rr = Math.sqrt(dx * dx + dy * dy);
      const ang = Math.atan2(dy, dx);
      const sw = Math.sin(ang * 3.0 + rr * 9.0 + n1[k] * 6.5);
      const sw2 = Math.sin(ang * 5.0 - rr * 13.0 + n2[k] * 5.0);
      const vein = Math.pow(clamp(sw * 0.55 + sw2 * 0.45, 0, 1), 2.6);
      const core = Math.pow(clamp(1 - rr, 0, 1), 1.6);
      let col = mix3([16, 34, 86], [70, 168, 255], clamp(vein * 0.9 + core * 0.7, 0, 1));
      col = mix3(col, [206, 244, 255], clamp(core * core * 1.1 + vein * 0.45, 0, 1));
      col = mix3(col, [168, 116, 255], clamp(1 - core - vein * 0.4, 0, 1) * 0.6);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = vein * 0.7 + core * 0.3 + n2[k] * 0.2;
      ao[k] = 1; rough[k] = clamp(0.10 + 0.18 * (1 - vein), 0.05, 0.4); metal[k] = 0.15;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'arcane', label: 'Arcane Orb', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ═══════════════ v4.3 — standard kit PBR textures (WET_COBBLE · ANCIENT_STONE · PINE_WOOD · RUNE_GLOW · MOSS) ═══════════════ */

/* wet cobblestone road — jittered stone cells, mortar grooves, puddle sheen */
TexLib.wetCobble = function () {
  const S = TQ(512);
  const n1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 431 });
  const n2 = fbmField(S, { cells: 30, oct: 3, gain: 0.5, seed: 432 });
  const n3 = fbmField(S, { cells: 3, oct: 4, gain: 0.5, seed: 433 });
  const G = 6;
  const rnd = rng32(439);
  const cx = new Float32Array(G * G), cy = new Float32Array(G * G), ch = new Float32Array(G * G), ct = new Float32Array(G * G);
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const k = gy * G + gx;
    cx[k] = gx + 0.18 + rnd() * 0.64; cy[k] = gy + 0.18 + rnd() * 0.64;
    ch[k] = 0.45 + rnd() * 0.55; ct[k] = rnd();
  }
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const fx = x / S * G, fy = y / S * G;
      const ix = Math.floor(fx), iy = Math.floor(fy);
      let d1 = 9, d2 = 9, id = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const gx = ((ix + ox) % G + G) % G, gy = ((iy + oy) % G + G) % G;
        const kk = gy * G + gx;
        const px = cx[kk] + (ix + ox - gx), py = cy[kk] + (iy + oy - gy);
        const d = Math.hypot(fx - px, fy - py);
        if (d < d1) { d2 = d1; d1 = d; id = kk; } else if (d < d2) d2 = d;
      }
      const edge = clamp((d2 - d1) * 7.5, 0, 1);
      const dome = Math.sqrt(clamp(1 - d1 * d1 * 0.85, 0, 1));
      const grain = n2[k] * 0.5 + n1[k] * 0.5;
      const wet = smooth(0.35, 0.70, n3[k]);
      const stH = ch[id] * (0.55 + 0.35 * dome) + grain * 0.22;
      const h = lerp(0.12 + grain * 0.08, stH, smooth(0.0, 0.35, edge));
      const tone = 0.34 + 0.34 * ct[id] + 0.16 * (grain - 0.5);
      let col = mix3([34, 40, 48], [118, 124, 132], clamp(tone * edge + 0.10 * grain, 0, 1));
      col = mix3(col, [18, 20, 24], (1 - edge) * 0.72);
      col = mix3(col, [58, 78, 88], wet * (0.30 + 0.20 * (1 - edge)));
      col = mix3(col, [170, 176, 184], smooth(0.72, 0.98, grain * edge) * 0.35);
      const mossy = smooth(0.58, 0.82, n1[k] * 0.7 + (1 - edge) * 0.55) * (1 - wet * 0.6);
      col = mix3(col, [52, 78, 44], mossy * 0.55);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = h;
      ao[k] = clamp(0.42 + 0.58 * edge * (0.75 + 0.25 * dome), 0, 1);
      rough[k] = clamp(lerp(0.34, 0.58 + 0.26 * grain, edge) * (1 - wet * 0.72), 0.06, 0.95);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 16);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'wetCobble', label: 'Wet Cobble', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* ancient ashlar stone — weathered blocks, hairline cracks, lichen */
TexLib.ancientStone = function () {
  const S = TQ(512);
  const n1 = fbmField(S, { cells: 4, oct: 5, gain: 0.55, seed: 441 });
  const n2 = fbmField(S, { cells: 14, oct: 4, gain: 0.5, seed: 442 });
  const n3 = fbmField(S, { cells: 40, oct: 3, gain: 0.5, seed: 443 });
  const rnd = rng32(447);
  const cracks = drawLayer(S, function (ctx) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      let x = rnd() * S, y = rnd() * S, a = rnd() * TAU;
      ctx.lineWidth = 0.7 + rnd() * 1.6;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 7; s++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * (10 + rnd() * 22); y += Math.sin(a) * (10 + rnd() * 22); ctx.lineTo(x, y); }
      ctx.stroke();
    }
  });
  const joints = drawLayer(S, function (ctx) {
    ctx.fillStyle = '#fff';
    [0.333, 0.667].forEach(function (f) { ctx.fillRect(0, f * S - 1.5, S, 3); });
    for (let k = 0; k < 3; k++) { const x = ((k % 2) * 0.5 + 0.25 + k * 0.11) * S; ctx.fillRect(x, k * S / 3, 3, S / 3); }
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = n1[k], b = n2[k], c = n3[k], cr = cracks[k], jn = joints[k];
      const chip = smooth(0.62, 0.84, b * 0.6 + a * 0.4);
      let v = 0.40 + 0.34 * a + 0.20 * (b - 0.5) + 0.10 * (c - 0.5) - cr * 0.30 - jn * 0.45;
      let col = mix3([66, 68, 72], [150, 148, 140], clamp(v, 0, 1));
      col = mix3(col, [126, 114, 94], a * 0.32);
      // ochre / grey-green lichen blooms
      const lich = smooth(0.62, 0.86, b * 0.55 + c * 0.35 + a * 0.2) * (1 - cr) * (1 - jn);
      col = mix3(col, [118, 124, 82], lich * 0.38);
      col = mix3(col, [34, 34, 36], clamp(cr * 0.55 + jn * 0.80, 0, 1));
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = a * 0.55 + b * 0.30 + c * 0.08 - cr * 0.42 - jn * 0.8 + chip * 0.06;
      ao[k] = clamp(0.55 + 0.45 * (1 - Math.max(cr * 0.5, jn * 0.85)) * (0.68 + 0.32 * a), 0, 1);
      rough[k] = clamp(0.66 + 0.22 * b + 0.12 * c - lich * 0.14, 0.42, 0.98);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 15);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'ancientStone', label: 'Ancient Stone', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* pine bark / weathered pine timber — vertical plates, resin streaks */
TexLib.pineWood = function () {
  const S = TQ(512);
  const f1 = fbmField(S, { cellsX: 24, cellsY: 3, oct: 4, gain: 0.55, seed: 451 });
  const f2 = fbmField(S, { cellsX: 64, cellsY: 5, oct: 3, gain: 0.5, seed: 452 });
  const blob = fbmField(S, { cells: 7, oct: 4, gain: 0.5, seed: 453 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = f1[k], b = f2[k], c = blob[k];
      const ridge = Math.pow(1 - Math.abs(a * 2 - 1), 2.0) * 0.62 + b * 0.34;
      const plate = smooth(0.30, 0.72, ridge);
      const resin = smooth(0.70, 0.92, c * 0.6 + b * 0.45);
      let v = clamp(0.18 + plate * 0.62 + (b - 0.5) * 0.16, 0, 1);
      let col = mix3([26, 19, 14], [124, 88, 60], v);
      col = mix3(col, [172, 134, 94], smooth(0.74, 0.96, v) * 0.55);
      col = mix3(col, [96, 94, 82], smooth(0.66, 0.9, c * 0.55 + a * 0.3) * 0.30);   // pine lichen grey
      col = mix3(col, [148, 86, 30], resin * 0.55);                                    // amber resin
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = plate * 0.75 + b * 0.18 + c * 0.10;
      ao[k] = clamp(0.48 + 0.52 * plate, 0, 1);
      rough[k] = clamp(0.72 + 0.18 * (1 - plate) - resin * 0.32, 0.34, 0.97);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 14);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'pineWood', label: 'Pine Wood', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* rune glow — engraved sigil on dark stone/iron (albedo doubles as emissive map) */
TexLib.runeGlow = function () {
  const S = 512;
  const n1 = fbmField(S, { cells: 6, oct: 4, gain: 0.55, seed: 461 });
  const n2 = fbmField(S, { cells: 26, oct: 3, gain: 0.5, seed: 462 });
  const rune = drawLayer(S, function (ctx) {
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.30, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.40, 0, TAU); ctx.stroke();
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * TAU, r0 = S * 0.33, r1 = S * 0.38;
      const x0 = S / 2 + Math.cos(a) * r0, y0 = S / 2 + Math.sin(a) * r0;
      const x1 = S / 2 + Math.cos(a) * r1, y1 = S / 2 + Math.sin(a) * r1;
      ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (k % 2 === 0) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(S / 2 + Math.cos(a + 0.12) * S * 0.35, S / 2 + Math.sin(a + 0.12) * S * 0.35); ctx.stroke(); }
    }
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(S / 2, S * 0.36); ctx.lineTo(S / 2, S * 0.64);
    ctx.moveTo(S / 2, S * 0.40); ctx.lineTo(S * 0.60, S * 0.46); ctx.moveTo(S / 2, S * 0.48); ctx.lineTo(S * 0.60, S * 0.54);
    ctx.moveTo(S / 2, S * 0.44); ctx.lineTo(S * 0.40, S * 0.50); ctx.moveTo(S / 2, S * 0.54); ctx.lineTo(S * 0.40, S * 0.60); ctx.stroke();
  });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = n1[k], b = n2[k], r = rune[k];
      const glow = Math.pow(clamp(r, 0, 1), 0.85);
      const halo = Math.pow(clamp(r, 0, 1), 0.35) * 0.30;
      const base = mix3([18, 20, 26], [58, 62, 72], 0.25 + 0.5 * a + 0.25 * b);
      let col = mix3(base, [40, 96, 150], halo);
      col = mix3(col, [168, 226, 255], glow);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = 0.5 + 0.2 * a + 0.08 * b - glow * 0.38;
      ao[k] = clamp(1 - glow * 0.35, 0, 1);
      rough[k] = clamp(0.42 + 0.30 * a - glow * 0.26, 0.14, 0.9);
      metal[k] = clamp(0.35 + glow * 0.35, 0, 1);
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 10);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'runeGlow', label: 'Rune Glow', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* forest moss / pine needles clumps */
TexLib.moss = function () {
  const S = 256;
  const m1 = fbmField(S, { cells: 5, oct: 4, gain: 0.55, seed: 471 });
  const m2 = fbmField(S, { cells: 22, oct: 3, gain: 0.55, seed: 472 });
  const m3 = fbmField(S, { cells: 70, oct: 2, gain: 0.5, seed: 473 });
  const albedo = mkCanvas(S, S); let normal, orm;
  const ac = albedo.getContext('2d'), ai = ac.createImageData(S, S), ad = ai.data;
  const height = new Float32Array(S * S), ao = new Float32Array(S * S), rough = new Float32Array(S * S), metal = new Float32Array(S * S);
  let i = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const a = m1[k], b = m2[k], c = m3[k];
      const clump = clamp(a * 0.55 + b * 0.32 + c * 0.22, 0, 1);
      const soil = smooth(0.58, 0.80, 1 - a * 0.7 - b * 0.35);
      let col = mix3([22, 34, 16], [72, 102, 44], smooth(0.25, 0.78, clump));
      col = mix3(col, [124, 146, 70], smooth(0.68, 0.94, b * 0.6 + c * 0.5) * 0.55);
      col = mix3(col, [42, 34, 24], soil * 0.60);
      ad[i] = clamp(col[0], 0, 255); ad[i + 1] = clamp(col[1], 0, 255); ad[i + 2] = clamp(col[2], 0, 255); ad[i + 3] = 255;
      i += 4;
      height[k] = clump * 0.85 + c * 0.15;
      ao[k] = clamp(0.55 + 0.45 * clump, 0, 1);
      rough[k] = clamp(0.86 + 0.10 * (1 - clump), 0.72, 0.99);
      metal[k] = 0;
    }
  }
  ac.putImageData(ai, 0, 0);
  normal = normalCanvas(height, S, 12);
  orm = ormCanvas(ao, rough, metal, S);
  return { key: 'moss', label: 'Moss', size: S, albedo: albedo, normal: normal, orm: orm };
};

/* registry order */
TexLib.order = ['steel', 'clothRed', 'wood', 'leather', 'brass', 'mail', 'skin', 'hair', 'clothNavy',
  'clothGreen', 'clothArcane', 'clothBlack', 'linen', 'leatherDark', 'steelDark', 'yew', 'hairWhite', 'hairGrey', 'arcane',
  'wetCobble', 'ancientStone', 'pineWood', 'runeGlow', 'moss'];

/* ═══════════════════════════════════════════════════════════════════════════
   v4.3 — STANDARD MATERIAL CODE REGISTRY (single source of truth)
   재질 코드 한 곳(STD.codes[CODE])을 바꾸면 → 이 코드에 바인딩된 캐릭터·장비·건축/자연물 키트
   머티리얼이 전부 일괄 갱신된다. STD.bind(key, mat, code, mult) 는 app / kit 빌더가 호출.
   ═══════════════════════════════════════════════════════════════════════════ */
const STD = window.__STD = window.__STD || { codes: {}, bindings: {}, version: 0, log: [] };
STD.codes = {
  STEEL_BLADE:  { ko: '강철 검날',   tex: 'steel',       color: 0xdce7f6, env: 1.18, ns: 1.40, roughMul: 0.84, metalMul: 1.0, aniso: 1.25, anisoPow: 46, rim: 0.75, tint: [0.80, 0.92, 1.00], emissive: 0x000000, emissiveIntensity: 0 },
  DARK_IRON:    { ko: '흑철 단조',   tex: 'steelDark',   color: 0xc2c8d6, env: 1.02, ns: 1.35, roughMul: 0.94, metalMul: 1.0, aniso: 0.78, anisoPow: 36, rim: 0.50, tint: [0.74, 0.82, 0.98], emissive: 0x000000, emissiveIntensity: 0 },
  GOLD_TRIM:    { ko: '황금 장식',   tex: 'brass',       color: 0xffd794, env: 1.55, ns: 1.00, roughMul: 0.78, metalMul: 1.0, aniso: 1.00, anisoPow: 42, rim: 0.60, tint: [1.00, 0.86, 0.52], emissive: 0x000000, emissiveIntensity: 0 },
  WET_COBBLE:   { ko: '젖은 자갈길', tex: 'wetCobble',   color: 0xb6c1cc, env: 0.72, ns: 1.35, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.06, tint: [0.72, 0.82, 0.95], emissive: 0x000000, emissiveIntensity: 0 },
  ANCIENT_STONE:{ ko: '고대 석재',   tex: 'ancientStone', color: 0x8f97a6, env: 0.46, ns: 1.28, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.05, tint: [0.85, 0.88, 0.95], emissive: 0x000000, emissiveIntensity: 0 },
  PINE_WOOD:    { ko: '소나무 목재', tex: 'pineWood',    color: 0xffffff, env: 0.18, ns: 1.18, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.03, tint: [1.00, 0.86, 0.68], emissive: 0x000000, emissiveIntensity: 0 },
  RUNE_GLOW:    { ko: '룬 발광',     tex: 'runeGlow',    color: 0xa8dcff, env: 0.85, ns: 0.80, roughMul: 0.80, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.30, tint: [0.55, 0.82, 1.00], emissive: 0x58b8ff, emissiveIntensity: 2.6 },
  MOSS:         { ko: '이끼',        tex: 'moss',        color: 0xffffff, env: 0.08, ns: 1.32, roughMul: 1.00, metalMul: 1.0, aniso: 0.00, anisoPow: 12, rim: 0.02, tint: [0.70, 0.86, 0.55], emissive: 0x000000, emissiveIntensity: 0 }
};
STD.CODE_ORDER = ['STEEL_BLADE', 'DARK_IRON', 'GOLD_TRIM', 'WET_COBBLE', 'ANCIENT_STONE', 'PINE_WOOD', 'RUNE_GLOW', 'MOSS'];
STD.bindings = {};   /* key → { mat, code, mult:[r,g,b] } */
/* v4.3 — per-profile shader uniform blocks (r147 shares a WebGLProgram by customProgramCacheKey;
   materials that share a program must also share the uniform objects, so every profile key gets ONE U object) */
STD.makeProfileU = function () {
  return {
    uAniso: { value: 0 }, uAnisoPow: { value: 18 }, uAnisoRim: { value: 0 }, uAnisoShift: { value: 0.18 },
    uAnisoTint: { value: new THREE.Color(0.8, 0.9, 1.0) },
    uMossY0: { value: 0 }, uMossY1: { value: 1 }, uMossAmt: { value: 0 }, uMossWet: { value: 0 },
    uMossColor: { value: new THREE.Color(0.065, 0.12, 0.032) }
  };
};
STD.profileU = {};
STD.cloneProfile = function (baseKey, newKey) {
  const src = STD.profileU[baseKey];
  const dst = STD.makeProfileU();
  if (src) {
    for (const k in src) {
      if (dst[k] && dst[k].value && dst[k].value.copy) dst[k].value.copy(src[k].value);
      else if (dst[k]) dst[k].value = src[k].value;
    }
  }
  STD.profileU[newKey] = dst;
  return dst;
};
STD.assignProfile = function (mat, key) {
  if (!STD.profileU[key]) STD.profileU[key] = STD.makeProfileU();
  mat.userData.U = STD.profileU[key];
  mat.userData._profileKey = key;
  mat.needsUpdate = true;
  return STD.profileU[key];
};
STD.bind = function (key, mat, code, mult) {
  if (!mat || !STD.codes[code]) return mat;
  const m = mult === undefined ? [1, 1, 1] : (typeof mult === 'number' ? [((mult >> 16) & 255) / 255, ((mult >> 8) & 255) / 255, (mult & 255) / 255] : mult);
  STD.bindings[key] = { mat: mat, code: code, mult: m };
  STD.assignProfile(mat, 'std:' + code);
  STD.apply(code, key);
  return mat;
};
STD.apply = function (code, onlyKey) {
  const cfg = STD.codes[code];
  if (!cfg) return 0;
  const anisoOn = !/[?&]aniso=0/.test(location.search);
  const col = new THREE.Color(cfg.color);
  const tint = cfg.tint || [1, 1, 1];
  let n = 0;
  for (const key in STD.bindings) {
    if (onlyKey && key !== onlyKey) continue;
    const b = STD.bindings[key];
    if (b.code !== code) continue;
    const mat = b.mat;
    if (mat.color) mat.color.setRGB(col.r * b.mult[0], col.g * b.mult[1], col.b * b.mult[2]);
    if (mat.envMapIntensity !== undefined) mat.envMapIntensity = cfg.env;
    if (mat.normalScale) mat.normalScale.set(cfg.ns, cfg.ns);
    if (mat.roughness !== undefined && !mat.userData.noRoughSync) mat.roughness = cfg.roughMul;
    if (mat.metalness !== undefined && !mat.userData.noMetalSync) mat.metalness = cfg.metalMul;
    if (mat.emissive) {
      if (cfg.emissive !== undefined && cfg.emissive !== null) {
        mat.emissive.setHex(cfg.emissive);
        mat.emissiveIntensity = cfg.emissiveIntensity || 0;
      }
    }
    const U = mat.userData && mat.userData.U;
    if (U) {
      if (U.uAniso) U.uAniso.value = anisoOn ? cfg.aniso : 0;
      if (U.uAnisoPow) U.uAnisoPow.value = cfg.anisoPow;
      if (U.uAnisoRim) U.uAnisoRim.value = anisoOn ? cfg.rim : 0;
      if (U.uAnisoTint) U.uAnisoTint.value.setRGB(tint[0], tint[1], tint[2]);
    }
    mat.needsUpdate = true;
    n++;
  }
  STD.version++;
  return n;
};
STD.set = function (code, patch) {
  const cfg = STD.codes[code];
  if (!cfg) return { ok: false, error: 'unknown code ' + code };
  for (const k in patch) {
    if (k === 'color' || k === 'emissive') cfg[k] = typeof patch[k] === 'string' ? parseInt(patch[k].replace('#', ''), 16) : patch[k];
    else cfg[k] = patch[k];
  }
  const n = STD.apply(code);
  STD.log.push({ code: code, patch: JSON.parse(JSON.stringify(patch)), updated: n, v: STD.version });
  return { ok: true, code: code, updated: n, version: STD.version, cfg: JSON.parse(JSON.stringify(cfg)) };
};
STD.ORIG = JSON.parse(JSON.stringify(STD.codes));
STD.restore = function (code) {
  if (!STD.ORIG[code]) return 0;
  STD.codes[code] = JSON.parse(JSON.stringify(STD.ORIG[code]));
  return STD.apply(code);
};
STD.info = function () {
  const out = {};
  for (let i = 0; i < STD.CODE_ORDER.length; i++) {
    const code = STD.CODE_ORDER[i];
    const keys = [];
    for (const k in STD.bindings) if (STD.bindings[k].code === code) keys.push(k);
    const cfg = STD.codes[code];
    out[code] = { ko: cfg.ko, tex: cfg.tex, color: '#' + ('000000' + cfg.color.toString(16)).slice(-6), env: cfg.env, roughMul: cfg.roughMul, aniso: cfg.aniso, anisoPow: cfg.anisoPow, rim: cfg.rim, emissive: cfg.emissive, emissiveIntensity: cfg.emissiveIntensity, bound: keys };
  }
  return out;
};
