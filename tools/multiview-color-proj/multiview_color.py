#!/usr/bin/env python3
"""Multi-View Color harmonization for 3D machine basecolor textures.

Pure stdlib. Inputs are UV-space projected front/side/back views (same size
as base for texel mode) or any-size views (global class-median mode), a UV
basecolor PNG, and an optional normal/position bake or angle-bucket PNG.
Output: harmonized basecolor PNG + before/after CIEDE2000 report (JSON).

Two classes (porcelain body / metal trim) are separated by deterministic
k-means in CIELAB. Angle weights come from the bake when supplied.
This module does color harmonization only; it does not rasterize/project.
"""
import argparse, json, math, struct, sys, zlib

MAX_PIXELS = 16_777_216
VIEW_DIRS = {"front": (0.0, 0.0, 1.0), "side": (1.0, 0.0, 0.0), "back": (0.0, 0.0, -1.0)}

# ---------- PNG (8-bit, non-interlaced) ----------
def read_png(path):
    with open(path, "rb") as f:
        data = f.read()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("not a PNG")
    pos, idat, plte, trns = 8, b"", None, None
    w = h = depth = ctype = interlace = None
    while pos < len(data):
        if pos + 12 > len(data):
            raise ValueError("truncated PNG")
        length = struct.unpack(">I", data[pos:pos+4])[0]
        typ = data[pos+4:pos+8]
        chunk = data[pos+8:pos+8+length]
        if len(chunk) != length:
            raise ValueError("truncated PNG chunk")
        pos += 12 + length
        if typ == b"IHDR":
            w, h, depth, ctype, _c, _f, interlace = struct.unpack(">IIBBBBB", chunk)
        elif typ == b"PLTE":
            plte = chunk
        elif typ == b"tRNS":
            trns = chunk
        elif typ == b"IDAT":
            idat += chunk
        elif typ == b"IEND":
            break
    if w is None or depth != 8 or interlace != 0:
        raise ValueError("only 8-bit non-interlaced PNG supported")
    if w <= 0 or h <= 0 or w * h > MAX_PIXELS:
        raise ValueError("image size out of bounds")
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(ctype)
    if channels is None:
        raise ValueError(f"unsupported PNG color type {ctype}")
    raw = zlib.decompress(idat)
    stride = w * channels
    if len(raw) < h * (stride + 1):
        raise ValueError("truncated PNG data")
    out = bytearray(h * stride)
    prev = bytearray(stride)
    p = 0
    for y in range(h):
        filt = raw[p]; p += 1
        line = bytearray(raw[p:p+stride]); p += stride
        for i in range(stride):
            a = line[i-channels] if i >= channels else 0
            b = prev[i]
            c = prev[i-channels] if i >= channels else 0
            if filt == 0:
                pass
            elif filt == 1:
                line[i] = (line[i] + a) & 255
            elif filt == 2:
                line[i] = (line[i] + b) & 255
            elif filt == 3:
                line[i] = (line[i] + ((a + b) >> 1)) & 255
            elif filt == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[i] = (line[i] + pr) & 255
            else:
                raise ValueError(f"bad PNG filter {filt}")
        out[y*stride:(y+1)*stride] = line
        prev = line
    # normalize to RGBA
    rgba = bytearray(w * h * 4)
    for i in range(w * h):
        s, d = i * channels, i * 4
        if ctype == 6:
            rgba[d:d+4] = out[s:s+4]
        elif ctype == 2:
            rgba[d:d+3] = out[s:s+3]; rgba[d+3] = 255
        elif ctype == 0:
            rgba[d] = rgba[d+1] = rgba[d+2] = out[s]; rgba[d+3] = 255
        elif ctype == 4:
            rgba[d] = rgba[d+1] = rgba[d+2] = out[s]; rgba[d+3] = out[s+1]
        elif ctype == 3:
            idx = out[s] * 3
            if plte is None or idx + 2 >= len(plte):
                raise ValueError("bad palette PNG")
            rgba[d:d+3] = plte[idx:idx+3]
            rgba[d+3] = trns[out[s]] if trns and out[s] < len(trns) else 255
    return w, h, bytes(rgba)

def write_png(path, w, h, rgba):
    if len(rgba) != w * h * 4:
        raise ValueError("RGBA size mismatch")
    raw = b"".join(b"\x00" + bytes(rgba[y*w*4:(y+1)*w*4]) for y in range(h))
    def chunk(typ, payload):
        return struct.pack(">I", len(payload)) + typ + payload + struct.pack(">I", zlib.crc32(typ + payload) & 0xffffffff)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    with open(path, "wb") as f:
        f.write(png)

# ---------- Color science ----------
def _srgb_to_linear(c):
    c /= 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def _linear_to_srgb(c):
    c = min(1.0, max(0.0, c))
    v = 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055
    return int(round(min(1.0, max(0.0, v)) * 255))

def rgb_to_lab(r, g, b):
    R, G, B = _srgb_to_linear(r), _srgb_to_linear(g), _srgb_to_linear(b)
    X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047
    Y = R * 0.2126 + G * 0.7152 + B * 0.0722
    Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883
    def f(t):
        return t ** (1/3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(X), f(Y), f(Z)
    return (116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz))

def lab_to_rgb(L, a, b):
    fy = (L + 16) / 116; fx = fy + a / 500; fz = fy - b / 200
    def inv(t):
        return t ** 3 if t ** 3 > 0.008856 else (t - 16 / 116) / 7.787
    X, Y, Z = inv(fx) * 0.95047, inv(fy), inv(fz) * 1.08883
    R = X * 3.2406 + Y * -1.5372 + Z * -0.4986
    G = X * -0.9689 + Y * 1.8758 + Z * 0.0415
    B = X * 0.0557 + Y * -0.2040 + Z * 1.0570
    return (_linear_to_srgb(R), _linear_to_srgb(G), _linear_to_srgb(B))

def delta_e_2000(l1, l2):
    L1, a1, b1 = l1; L2, a2, b2 = l2
    C1, C2 = math.hypot(a1, b1), math.hypot(a2, b2)
    Cb = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7))) if Cb else 0.0
    ap1, ap2 = a1 * (1 + G), a2 * (1 + G)
    Cp1, Cp2 = math.hypot(ap1, b1), math.hypot(ap2, b2)
    def hp(ap, b):
        if ap == 0 and b == 0:
            return 0.0
        h = math.degrees(math.atan2(b, ap))
        return h + 360 if h < 0 else h
    hp1, hp2 = hp(ap1, b1), hp(ap2, b2)
    dLp, dCp = L2 - L1, Cp2 - Cp1
    if Cp1 * Cp2 == 0:
        dhp = 0.0
    elif abs(hp2 - hp1) <= 180:
        dhp = hp2 - hp1
    elif hp2 - hp1 > 180:
        dhp = hp2 - hp1 - 360
    else:
        dhp = hp2 - hp1 + 360
    dHp = 2 * math.sqrt(Cp1 * Cp2) * math.sin(math.radians(dhp) / 2)
    Lbp, Cbp = (L1 + L2) / 2, (Cp1 + Cp2) / 2
    if Cp1 * Cp2 == 0:
        hbp = hp1 + hp2
    elif abs(hp1 - hp2) <= 180:
        hbp = (hp1 + hp2) / 2
    elif hp1 + hp2 < 360:
        hbp = (hp1 + hp2 + 360) / 2
    else:
        hbp = (hp1 + hp2 - 360) / 2
    T = (1 - 0.17 * math.cos(math.radians(hbp - 30))
         + 0.24 * math.cos(math.radians(2 * hbp))
         + 0.32 * math.cos(math.radians(3 * hbp + 6))
         - 0.20 * math.cos(math.radians(4 * hbp - 63)))
    dt = 30 * math.exp(-(((hbp - 275) / 25) ** 2))
    Rc = 2 * math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) if Cbp else 0.0
    Sl = 1 + 0.015 * (Lbp - 50) ** 2 / math.sqrt(20 + (Lbp - 50) ** 2)
    Sc, Sh = 1 + 0.045 * Cbp, 1 + 0.015 * Cbp * T
    Rt = -math.sin(math.radians(2 * dt)) * Rc
    return math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2
                     + Rt * (dCp / Sc) * (dHp / Sh))

# ---------- Classification / harmonization ----------
def _median(vals):
    s = sorted(vals); n = len(s)
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2

def _lab_median(labs):
    return tuple(_median([x[i] for x in labs]) for i in range(3))

def _sample_labs(w, h, rgba, cap=20000):
    n = w * h
    step = max(1, n // cap)
    labs = []
    for i in range(0, n, step):
        if rgba[i*4+3] < 8:
            continue
        labs.append(rgb_to_lab(rgba[i*4], rgba[i*4+1], rgba[i*4+2]))
    return labs

def two_class_centers(labs):
    """Deterministic k-means (k=2) in Lab; returns (porcelain, metal)."""
    if not labs:
        raise ValueError("no opaque pixels")
    # init: highest-L low-chroma vs highest chroma
    porcelain = max(labs, key=lambda x: x[0] - 2 * math.hypot(x[1], x[2]))
    metal = max(labs, key=lambda x: math.hypot(x[1], x[2]) - 0.3 * x[0])
    centers = [porcelain, metal]
    for _ in range(30):
        groups = [[], []]
        for lab in labs:
            d0 = sum((lab[i] - centers[0][i]) ** 2 for i in range(3))
            d1 = sum((lab[i] - centers[1][i]) ** 2 for i in range(3))
            groups[0 if d0 <= d1 else 1].append(lab)
        new = []
        for gi, group in enumerate(groups):
            if group:
                new.append(tuple(sum(x[i] for x in group) / len(group) for i in range(3)))
            else:
                new.append(centers[gi])
        if new == centers:
            break
        centers = new
    # porcelain = higher L / lower chroma score
    score = lambda c: c[0] - 2 * math.hypot(c[1], c[2])
    if score(centers[0]) < score(centers[1]):
        centers.reverse()
    return centers[0], centers[1]

def _class_of(lab, centers):
    d0 = sum((lab[i] - centers[0][i]) ** 2 for i in range(3))
    d1 = sum((lab[i] - centers[1][i]) ** 2 for i in range(3))
    return 0 if d0 <= d1 else 1

def angle_weights(bake, w, h, kind):
    """Per-texel (front, side, back) weights, or None without a bake."""
    if bake is None:
        return None
    bw, bh, rgba = bake
    if (bw, bh) != (w, h):
        raise ValueError("bake must match basecolor size")
    weights = []
    for i in range(w * h):
        r, g, b = rgba[i*4], rgba[i*4+1], rgba[i*4+2]
        if kind == "bucket":
            v = r
            idx = 0 if v < 64 else (1 if v < 192 else 2)
            weights.append(tuple(1.0 if j == idx else 0.05 for j in range(3)))
            continue
        if kind == "normal":
            vec = (r / 127.5 - 1, g / 127.5 - 1, b / 127.5 - 1)
        elif kind == "position":
            vec = (r / 127.5 - 1, g / 127.5 - 1, b / 127.5 - 1)
        else:
            raise ValueError(f"unknown bake kind {kind}")
        norm = math.sqrt(sum(x * x for x in vec)) or 1.0
        vec = tuple(x / norm for x in vec)
        ws = []
        for name in ("front", "side", "back"):
            d = VIEW_DIRS[name]
            dot = sum(vec[j] * d[j] for j in range(3))
            ws.append(max(0.0, dot) ** 2 + 0.02)
        weights.append(tuple(ws))
    return weights

def harmonize(base, views, bake=None, bake_kind="normal", strength=0.85, base_weight=0.25):
    if not (0.0 <= strength <= 1.0) or not (0.0 <= base_weight <= 1.0):
        raise ValueError("strength/base_weight must be in [0,1]")
    names = [n for n in ("front", "side", "back") if n in views]
    if not names:
        raise ValueError("at least one view required")
    w, h, rgba = base
    all_labs = _sample_labs(w, h, rgba)
    view_labs = {}
    for name in names:
        vw, vh, vrgba = views[name]
        view_labs[name] = _sample_labs(vw, vh, vrgba)
        all_labs += view_labs[name]
    centers = two_class_centers(all_labs)
    # per-view per-class medians and angle-equal target (global mode)
    view_medians, target = {}, []
    for ci in range(2):
        meds = []
        for name in names:
            group = [x for x in view_labs[name] if _class_of(x, centers) == ci]
            med = _lab_median(group) if group else centers[ci]
            view_medians.setdefault(name, []).append(med)
            meds.append(med)
        target.append(tuple(sum(m[i] for m in meds) / len(meds) for i in range(3)))
    texel_mode = all((views[n][0], views[n][1]) == (w, h) for n in names)
    weights = angle_weights(bake, w, h, bake_kind) if texel_mode else None
    out = bytearray(rgba)
    before, after = [[], []], [[], []]
    for i in range(w * h):
        if rgba[i*4+3] < 8:
            continue
        lab = rgb_to_lab(rgba[i*4], rgba[i*4+1], rgba[i*4+2])
        ci = _class_of(lab, centers)
        keep_base = False
        if texel_mode:
            ws = weights[i] if weights else tuple(1.0 for _ in names)
            # map full front/side/back weights onto present views
            full = {"front": ws[0], "side": ws[1], "back": ws[2]} if weights else {}
            tw = [full.get(n, 1.0) for n in names]
            tgt = [0.0, 0.0, 0.0]
            # Only observed (alpha >= 8) views enter the weight sum.
            # A transparent view contributes neither color nor denominator
            # weight; counting it would darken the texel toward black.
            valid_weight = 0.0
            for wi, name in zip(tw, names):
                vrgb = views[name][2]
                if vrgb[i*4+3] < 8:
                    continue
                valid_weight += wi
                vlab = rgb_to_lab(vrgb[i*4], vrgb[i*4+1], vrgb[i*4+2])
                for j in range(3):
                    tgt[j] += wi * vlab[j]
            if valid_weight > 0:
                tot = valid_weight + base_weight * valid_weight
                for j in range(3):
                    tgt[j] = (tgt[j] + base_weight * valid_weight * lab[j]) / tot
                new_lab = tuple(lab[j] + strength * (tgt[j] - lab[j]) for j in range(3))
            else:
                # No view observes this texel: keep the base texel as-is.
                keep_base = True
                new_lab = lab
        else:
            shift = tuple(target[ci][j] - centers[ci][j] for j in range(3))
            new_lab = tuple(lab[j] + strength * shift[j] for j in range(3))
        if keep_base:
            r, g, b = rgba[i*4], rgba[i*4+1], rgba[i*4+2]
        else:
            r, g, b = lab_to_rgb(*new_lab)
        out[i*4], out[i*4+1], out[i*4+2] = r, g, b
        if i % max(1, (w * h) // 2000) == 0:
            before[ci].append(delta_e_2000(lab, target[ci]))
            after[ci].append(delta_e_2000(rgb_to_lab(r, g, b), target[ci]))
    def stats(vals):
        return {"mean": round(sum(vals) / len(vals), 4) if vals else None,
                "max": round(max(vals), 4) if vals else None, "samples": len(vals)}
    pairwise = {}
    for a in range(len(names)):
        for b in range(a + 1, len(names)):
            pairwise[f"{names[a]}-{names[b]}"] = [
                round(delta_e_2000(view_medians[names[a]][ci], view_medians[names[b]][ci]), 4)
                for ci in range(2)]
    report = {
        "version": "1.0.1", "mode": "texel" if texel_mode else "global",
        "classes": ["porcelain", "metal"],
        "centers_lab": [[round(x, 3) for x in c] for c in centers],
        "target_lab": [[round(x, 3) for x in t] for t in target],
        "view_medians_lab": {n: [[round(x, 3) for x in m] for m in view_medians[n]] for n in names},
        "view_pairwise_delta_e00": pairwise,
        "base_vs_target_before": [stats(before[ci]) for ci in range(2)],
        "base_vs_target_after": [stats(after[ci]) for ci in range(2)],
        "strength": strength, "base_weight": base_weight,
        "verified": False, "applied": False,
    }
    return (w, h, bytes(out)), report

def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--base", required=True)
    ap.add_argument("--front"); ap.add_argument("--side"); ap.add_argument("--back")
    ap.add_argument("--bake"); ap.add_argument("--bake-kind", default="normal",
                    choices=["normal", "position", "bucket"])
    ap.add_argument("--out", required=True)
    ap.add_argument("--report", required=True)
    ap.add_argument("--strength", type=float, default=0.85)
    ap.add_argument("--base-weight", type=float, default=0.25)
    args = ap.parse_args(argv)
    views = {}
    for name in ("front", "side", "back"):
        path = getattr(args, name)
        if path:
            views[name] = read_png(path)
    bake = read_png(args.bake) if args.bake else None
    result, report = harmonize(read_png(args.base), views, bake, args.bake_kind,
                               args.strength, args.base_weight)
    write_png(args.out, *result)
    with open(args.report, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps({"mode": report["mode"],
                      "before": report["base_vs_target_before"],
                      "after": report["base_vs_target_after"]}, ensure_ascii=False))
    return 0

if __name__ == "__main__":
    sys.exit(main())
