#!/usr/bin/env python3
"""Assemble dark-salt-3d-engine-v43.html : single self-contained file.

Checkout layout (medieval-guild/tools/darkchoco-v4/):
  vendor/three.min.js            three.js r147 global build (MIT)
  vendor/OrbitControls.r147.js   three.js examples r147 (MIT)
  vendor/GLTFExporter.r147.js    three.js examples r147 (MIT)
  template.html                  shell with /*__...__*/ tokens
  00_util.js ... 50_app.js       18 app sources (incl. 42_standard_kit.js, 43_slash_vfx.js),
                                 concatenated in APP_PARTS order

Usage:  python3 build.py [--out PATH]
Output: ./dark-salt-3d-engine-v43.html next to this script (or PATH; parent dirs created).
"""
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
VENDOR = os.path.join(HERE, 'vendor')
DEFAULT_OUT = os.path.join(HERE, 'dark-salt-3d-engine-v43.html')

APP_PARTS = ['00_util.js', '10_textures.js', '20_geom.js', '30_character.js', '36_face.js', '31_limbs.js', '32_warrior.js', '37_soft.js', '33_archer.js', '34_mage.js', '35_assassin.js', '38_female.js', '39_items.js', '40_anim.js', '41_glb_anim.js', '42_standard_kit.js', '43_slash_vfx.js', '50_app.js']
VENDOR_FILES = [('three', 'three.min.js'), ('orbit', 'OrbitControls.r147.js'), ('exporter', 'GLTFExporter.r147.js')]


def read(path):
    if not os.path.isfile(path):
        sys.exit('missing file: %s' % path)
    with open(path, encoding='utf-8') as f:
        return f.read()


def main():
    ap = argparse.ArgumentParser(description='Build the single-file DarkChoco 3D Engine v4.3 viewer.')
    ap.add_argument('--out', default=DEFAULT_OUT, help='output HTML path (default: %s)' % DEFAULT_OUT)
    args = ap.parse_args()

    tpl = read(os.path.join(HERE, 'template.html'))
    libs = {key: read(os.path.join(VENDOR, fn)) for key, fn in VENDOR_FILES}

    app = []
    for p in APP_PARTS:
        app.append('/* ══════════ %s ══════════ */\n' % p)
        app.append(read(os.path.join(HERE, p)))
    app = '\n'.join(app)

    for nm, txt in [('three', libs['three']), ('orbit', libs['orbit']), ('exporter', libs['exporter']), ('app', app)]:
        assert '</script' not in txt.lower(), nm + ' contains </script'

    out = tpl.replace('/*__THREE_MIN_JS__*/', libs['three'])
    out = out.replace('/*__ORBIT_CONTROLS_JS__*/', libs['orbit'])
    out = out.replace('/*__GLTF_EXPORTER_JS__*/', libs['exporter'])
    out = out.replace('/*__APP_JS__*/', app)
    for tok in ['__THREE_MIN_JS__', '__ORBIT_CONTROLS_JS__', '__GLTF_EXPORTER_JS__', '__APP_JS__']:
        assert tok not in out, tok

    dst = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    with open(dst, 'w', encoding='utf-8') as f:
        f.write(out)
    print('built %s  %.2f MB (%d chars)  app %.1f KB' % (
        dst, len(out.encode('utf-8')) / 1024 / 1024, len(out), len(app.encode('utf-8')) / 1024))


if __name__ == '__main__':
    main()
