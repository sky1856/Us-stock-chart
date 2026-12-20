#!/usr/bin/env python3
"""다크초코 3D 엔진 v4.3 → 《다크 솔트》 본편 히어로 ES 모듈 빌더.

  python3 build_hero_module.py [--out PATH] [--check]

원본: medieval-guild/tools/darkchoco-v4/
  00_util.js · 10_textures.js · 20_geom.js · 30_character.js · 36_face.js · 31_limbs.js
  32_warrior.js · 37_soft.js · 33_archer.js · 34_mage.js · 35_assassin.js · 38_female.js
  39_items.js · 40_anim.js · 43_slash_vfx.js · 60_hero_runtime.js
출력: medieval-guild/src/dungeon/hero3d_v43.js  (three r169 ES 모듈, `import * as THREE from 'three'`)

뷰어 전용인 41_glb_anim.js(GLTFExporter)·42_standard_kit.js(마을 키트)·50_app.js(뷰어 UI/boot)는
포함하지 않는다. 60_hero_runtime.js가 50_app의 재질·리그 조립·장비 소켓·검기 VFX 구동부를
본편(three r169)용으로 이식한다.
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))          # medieval-guild/
DEFAULT_OUT = os.path.join(ROOT, 'src', 'dungeon', 'hero3d_v43.js')

PARTS = ['00_util.js', '10_textures.js', '20_geom.js', '30_character.js', '36_face.js', '31_limbs.js',
         '32_warrior.js', '37_soft.js', '33_archer.js', '34_mage.js', '35_assassin.js', '38_female.js',
         '39_items.js', '40_anim.js', '43_slash_vfx.js', '60_hero_runtime.js']

SRGB_OLD = 'tex.encoding = THREE.sRGBEncoding;'
SRGB_NEW = 'if (THREE.SRGBColorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;'
SRGB_OLD2 = 'tx.encoding = THREE.sRGBEncoding;'
SRGB_NEW2 = 'if (THREE.SRGBColorSpace !== undefined) tx.colorSpace = THREE.SRGBColorSpace; else tx.encoding = THREE.sRGBEncoding;'


def patch(name, src):
    """엔진 파츠의 브라우저 전역/뷰어 전용 의존을 ES 모듈·three r169에 맞춘다(앵커 불일치 시 실패)."""
    if name == '00_util.js':
        old = ("const IS_IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);\n"
               "const IS_MOBILE = IS_IOS || /Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && matchMedia('(pointer:coarse)').matches);\n"
               "const QS = location.search;\n"
               "const FORCE_MOBILE = /[?&]tier=mobile/.test(QS), FORCE_DESKTOP = /[?&]tier=desktop/.test(QS);\n"
               "const MOBILE_TIER = FORCE_DESKTOP ? false : (IS_MOBILE || FORCE_MOBILE);")
        new = ("/* 본편 이식: Device Tier는 createDungeon의 DEVICE_TIER(mobile)를 setHeroTier로 받는다 */\n"
               "let MOBILE_TIER = false;\n"
               "function setHeroTier(mobile) { MOBILE_TIER = !!mobile; }")
        assert old in src, '00_util tier anchor missing'
        src = src.replace(old, new)
        old_v4 = "const V4 = (window.__v4 = { ready: false, error: null, progress: 0, version: '4.3', tier: MOBILE_TIER ? 'mobile' : 'desktop' });"
        assert old_v4 in src, '00_util V4 anchor missing'
        src = src.replace(old_v4, "const V4 = { ready: true, error: null, progress: 100, version: '4.3', tier: MOBILE_TIER ? 'mobile' : 'desktop' };")
    elif name == '10_textures.js':
        old = "const STD = window.__STD = window.__STD || { codes: {}, bindings: {}, version: 0, log: [] };"
        assert old in src, '10_textures STD anchor missing'
        src = src.replace(old, "const STD = { codes: {}, bindings: {}, version: 0, log: [] };")
    elif name == '20_geom.js':
        old = "const GEO_Q = window.__GEOQ = { lod: false, single: false, skipRivets: false, seg: 1, patch: 1, rad: 1 };"
        assert old in src, '20_geom GEO_Q anchor missing'
        src = src.replace(old, "const GEO_Q = { lod: false, single: false, skipRivets: false, seg: 1, patch: 1, rad: 1 };")
        old2 = "const SMOOTH = window.__SMOOTH = window.__SMOOTH || {"
        assert old2 in src, '20_geom SMOOTH anchor missing'
        src = src.replace(old2, "const SMOOTH = {")
    elif name == '30_character.js':
        old = "CHAR.SKIN_BAKE = !/[?&]rigid=1/.test(location.search);"
        assert old in src, '30_character SKIN_BAKE anchor missing'
        src = src.replace(old, "CHAR.SKIN_BAKE = true;")
    elif name == '39_items.js':
        old = "const ITEMS = window.__ITEMS = { list: [], byId: {}, order: [], SOCKETS: ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket'] };"
        assert old in src, '39_items ITEMS anchor missing'
        src = src.replace(old, "const ITEMS = { list: [], byId: {}, order: [], SOCKETS: ['HelmetSocket', 'L_PauldronSocket', 'R_PauldronSocket', 'R_SwordSocket', 'L_ShieldSocket'] };")
    elif name == '40_anim.js':
        assert src.count(SRGB_OLD) == 1, '40_anim sRGB anchor #1'
        assert src.count(SRGB_OLD2) == 1, '40_anim sRGB anchor #2'
        src = src.replace(SRGB_OLD, SRGB_NEW).replace(SRGB_OLD2, SRGB_NEW2)
    elif name == '43_slash_vfx.js':
        old = "const VFX = window.__VFX = { CLASS_CFG: {}, viewportH: null };"
        assert old in src, '43_slash VFX anchor missing'
        src = src.replace(old, "const VFX = { CLASS_CFG: {}, viewportH: null };")
        old2 = "const vh = VFX.viewportH || (document.getElementById('view') && document.getElementById('view').height) || 900;"
        assert old2 in src, '43_slash viewport anchor missing'
        src = src.replace(old2, "const vh = VFX.viewportH || 900;")
    # 공통: 뷰어 전용 전역 노출(window.__*)이 남아 있으면 실패
    for bad in ('window.__', 'getElementById(\'view\')'):
        if bad in src:
            raise SystemExit('unexpected viewer global in %s: %s' % (name, bad))
    return src


def build_source():
    out = []
    out.append('/* 다크초코 3D 엔진 v4.3 히어로 런타임 — 자동 생성 파일 (직접 수정 금지)\n'
               '   원본: medieval-guild/tools/darkchoco-v4/{00_util..43_slash_vfx,60_hero_runtime}.js\n'
               '   생성: python3 medieval-guild/tools/darkchoco-v4/build_hero_module.py\n'
               '   본편(src/dungeon3d.js · three r169)용: `import * as THREE from \'three\'` · LOD 리그 · 5소켓 · 3D 검기 VFX */\n')
    out.append("import * as THREE from 'three';\n")
    for p in PARTS:
        with open(os.path.join(HERE, p), encoding='utf-8') as f:
            src = f.read()
        src = patch(p, src)
        out.append('\n/* ══════════ %s ══════════ */\n' % p)
        out.append(src)
    out.append('\n/* ══════════ module exports ══════════ */\n')
    out.append('export { createHero3D, disposeHeroAssets, heroDebugAssets };\n')
    return ''.join(out)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=DEFAULT_OUT)
    ap.add_argument('--check', action='store_true', help='출력 파일이 원본과 일치하는지 확인만 한다')
    args = ap.parse_args()
    src = build_source()
    assert '</script' not in src.lower()
    out = os.path.abspath(args.out)
    if args.check:
        cur = open(out, encoding='utf-8').read() if os.path.isfile(out) else ''
        if cur != src:
            print('OUT OF SYNC: %s (run build_hero_module.py)' % out)
            return 1
        print('hero3d_v43.js in sync (%.1f KB)' % (len(src.encode('utf-8')) / 1024))
        return 0
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, 'w', encoding='utf-8') as f:
        f.write(src)
    print('built %s  %.1f KB (%d chars)' % (out, len(src.encode('utf-8')) / 1024, len(src)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
