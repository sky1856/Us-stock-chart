#!/usr/bin/env python3
"""Assemble downloads/dark-salt-3d-engine-v4.html : single self-contained file.
Three r147 (global build) + OrbitControls + GLTFExporter + v4 app js (concatenated)."""
import os, glob

HERE = os.path.dirname(os.path.abspath(__file__))
WS = os.path.abspath(os.path.join(HERE, '..', '..'))
DOWNLOADS = os.path.join(WS, 'downloads')
DSFORGE = os.path.join(WS, 'tmp', 'ds-forge')

APP_PARTS = ['00_util.js', '10_textures.js', '20_geom.js', '30_character.js', '36_face.js', '31_limbs.js', '32_warrior.js', '37_soft.js', '33_archer.js', '34_mage.js', '35_assassin.js', '38_female.js', '39_items.js', '40_anim.js', '41_glb_anim.js', '50_app.js']


def main():
    tpl = open(os.path.join(HERE, 'template.html'), encoding='utf-8').read()
    three = open(os.path.join(DSFORGE, 'three.min.js'), encoding='utf-8').read()
    orbit = open(os.path.join(DSFORGE, 'OrbitControls.r147.js'), encoding='utf-8').read()
    exporter = open(os.path.join(DSFORGE, 'GLTFExporter.r147.js'), encoding='utf-8').read()

    app = []
    for p in APP_PARTS:
        fp = os.path.join(HERE, p)
        app.append('/* ══════════ %s ══════════ */\n' % p)
        app.append(open(fp, encoding='utf-8').read())
    app = '\n'.join(app)

    for nm, txt in [('three', three), ('orbit', orbit), ('exporter', exporter), ('app', app)]:
        assert '</script' not in txt.lower(), nm + ' contains </script'

    out = tpl.replace('/*__THREE_MIN_JS__*/', three)
    out = out.replace('/*__ORBIT_CONTROLS_JS__*/', orbit)
    out = out.replace('/*__GLTF_EXPORTER_JS__*/', exporter)
    out = out.replace('/*__APP_JS__*/', app)
    for tok in ['__THREE_MIN_JS__', '__ORBIT_CONTROLS_JS__', '__GLTF_EXPORTER_JS__', '__APP_JS__']:
        assert tok not in out, tok

    dst = os.path.join(DOWNLOADS, 'dark-salt-3d-engine-v4.html')
    with open(dst, 'w', encoding='utf-8') as f:
        f.write(out)
    print('built %s  %.2f MB (%d chars)  app %.1f KB' % (
        dst, len(out.encode('utf-8')) / 1024 / 1024, len(out), len(app.encode('utf-8')) / 1024))


if __name__ == '__main__':
    main()
