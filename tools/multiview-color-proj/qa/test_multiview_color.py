import json, math, os, sys, tempfile, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import multiview_color as mc

def img(w, h, fn):
    data = bytearray()
    for y in range(h):
        for x in range(w):
            data += bytes(fn(x, y))
    return (w, h, bytes(data))

# porcelain ivory left half, gold metal right half, with per-view tone shifts
def make(shift):
    return img(16, 16, lambda x, y: (240+shift, 235+shift, 220, 255) if x < 8 else (200+shift, 160, 60, 255))

def px(rgba):
    return (1, 1, bytes(rgba))

class TestColor(unittest.TestCase):
    def test_lab_roundtrip(self):
        for rgb in [(255,255,255),(0,0,0),(200,160,60),(240,235,220),(80,120,200)]:
            back = mc.lab_to_rgb(*mc.rgb_to_lab(*rgb))
            for a, b in zip(rgb, back):
                self.assertLessEqual(abs(a-b), 2, (rgb, back))
    def test_delta_e_known(self):
        # Sharma reference pair 1
        d = mc.delta_e_2000((50.0000,2.6772,-79.7751),(50.0000,0.0000,-82.7485))
        self.assertAlmostEqual(d, 2.0425, places=3)
        self.assertEqual(mc.delta_e_2000((50,0,0),(50,0,0)), 0.0)
    def test_png_roundtrip(self):
        src = make(0)
        with tempfile.TemporaryDirectory() as td:
            p = os.path.join(td, "x.png")
            mc.write_png(p, *src)
            self.assertEqual(mc.read_png(p), src)
    def test_harmonize_texel_improves(self):
        base = make(-25)
        views = {"front": make(0), "side": make(-10), "back": make(5)}
        out, report = mc.harmonize(base, views)
        self.assertEqual(report["mode"], "texel")
        for ci in range(2):
            self.assertLess(report["base_vs_target_after"][ci]["mean"],
                            report["base_vs_target_before"][ci]["mean"])
        self.assertFalse(report["verified"]); self.assertFalse(report["applied"])
    def test_transparent_view_not_in_denominator(self):
        # DOT HOLD repro: transparent side must not darken front/base 210 -> 99
        base = px((210, 210, 210, 255))
        for side in [(0, 0, 0, 0), (255, 255, 255, 0), (0, 0, 0, 7)]:
            out, _ = mc.harmonize(base, {"front": px((210, 210, 210, 255)),
                                         "side": px(side)},
                                  strength=1, base_weight=0)
            self.assertEqual(list(out[2]), [210, 210, 210, 255], side)
    def test_all_unobserved_keeps_base(self):
        base = px((80, 120, 200, 255))
        views = {"front": px((255, 0, 0, 0)), "side": px((0, 255, 0, 7)),
                 "back": px((0, 0, 255, 0))}
        for bw in (0, 0.85):
            out, _ = mc.harmonize(base, views, strength=1, base_weight=bw)
            self.assertEqual(out[2], base[2], bw)  # byte-identical base
    def test_transparent_boundary_alpha8(self):
        base = px((210, 210, 210, 255))
        # alpha 7 = unobserved -> keep base; alpha 8 = observed -> view wins
        out7, _ = mc.harmonize(base, {"front": px((0, 0, 0, 7))},
                               strength=1, base_weight=0)
        self.assertEqual(list(out7[2]), [210, 210, 210, 255])
        out8, _ = mc.harmonize(base, {"front": px((0, 0, 0, 8))},
                               strength=1, base_weight=0)
        self.assertEqual(list(out8[2]), [0, 0, 0, 255])
    def test_transparent_mask_per_texel(self):
        # texel 0 observed by front only, texel 1 observed by nobody:
        # both keep base exactly, transparent junk RGB never leaks in
        base = (2, 1, bytes([210, 210, 210, 255, 80, 120, 200, 255]))
        front = (2, 1, bytes([210, 210, 210, 255, 255, 0, 0, 0]))
        side = (2, 1, bytes([0, 0, 0, 0, 0, 255, 0, 7]))
        out, _ = mc.harmonize(base, {"front": front, "side": side},
                              strength=1, base_weight=0)
        self.assertEqual(out[2], base[2])
        # bake pointing at side (+X): transparent side's large angle weight
        # must not enter the denominator either
        bake = px((255, 128, 128, 255))
        out2, _ = mc.harmonize(px((210, 210, 210, 255)),
                               {"front": px((210, 210, 210, 255)),
                                "side": px((0, 0, 0, 0))},
                               bake, "normal", strength=1, base_weight=0)
        self.assertEqual(list(out2[2]), [210, 210, 210, 255])
        # base_weight scales with the valid weight sum only:
        # base black + front 210 at base_weight=1 -> Lab midpoint
        out3, _ = mc.harmonize(px((0, 0, 0, 255)),
                               {"front": px((210, 210, 210, 255)),
                                "side": px((0, 0, 0, 0))},
                               strength=1, base_weight=1)
        mid = tuple((a + b) / 2 for a, b in
                    zip(mc.rgb_to_lab(0, 0, 0), mc.rgb_to_lab(210, 210, 210)))
        self.assertEqual(tuple(out3[2][:3]), mc.lab_to_rgb(*mid))
    def test_harmonize_global_and_bake(self):
        base = make(-25)
        views = {"front": img(8,8,lambda x,y:(240,235,220,255) if x<4 else (200,160,60,255))}
        out, report = mc.harmonize(base, views)
        self.assertEqual(report["mode"], "global")
        normal = img(16,16,lambda x,y:(128,128,255,255))
        out2, report2 = mc.harmonize(base, {"front": make(0), "back": make(0)}, normal, "normal")
        self.assertEqual(report2["mode"], "texel")
        bucket = img(16,16,lambda x,y:(0,0,0,255))
        mc.harmonize(base, {"front": make(0)}, bucket, "bucket")
    def test_two_classes(self):
        labs = mc._sample_labs(*make(0))
        porcelain, metal = mc.two_class_centers(labs)
        self.assertGreater(porcelain[0], metal[0])
    def test_rejects(self):
        with self.assertRaises(ValueError):
            mc.harmonize(make(0), {})
        with self.assertRaises(ValueError):
            mc.harmonize(make(0), {"front": make(0)}, strength=2)
        with self.assertRaises(ValueError):
            mc.angle_weights(img(4,4,lambda x,y:(0,0,0,255)), 16, 16, "normal")
        with self.assertRaises(ValueError):
            mc.harmonize(make(0), {"front": make(0)}, make(0), "bogus")
    def test_cli(self):
        with tempfile.TemporaryDirectory() as td:
            paths = {}
            for name, im in [("base", make(-20)), ("front", make(0)), ("side", make(-5)), ("back", make(5))]:
                paths[name] = os.path.join(td, name + ".png")
                mc.write_png(paths[name], *im)
            out = os.path.join(td, "out.png"); rep = os.path.join(td, "r.json")
            rc = mc.main(["--base", paths["base"], "--front", paths["front"],
                          "--side", paths["side"], "--back", paths["back"],
                          "--out", out, "--report", rep])
            self.assertEqual(rc, 0)
            self.assertEqual(mc.read_png(out)[:2], (16, 16))
            report = json.load(open(rep))
            self.assertIn("view_pairwise_delta_e00", report)

if __name__ == "__main__":
    unittest.main()
