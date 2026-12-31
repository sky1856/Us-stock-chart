#!/usr/bin/env python3
"""1막 야외 물·흙길·다리 경계선 스무스화 검증 (2026-12-31 · notes/darkengine-boundary-smoothing-study.md 영구 기준점).

  python3 qa/test_act1_boundary_smooth.py

박지훈 님 지시("1막도 적용")로 적용한 1막 야외 3모듈의 경계선 스무스화를 헤드리스 Chromium(SwiftShader)으로 검증한다.

  ① 고향 마을 (act1_hometown_darkengine.js)
     · 흙길 리본: onBeforeCompile 월드 fbm 알파 페더 + 가장자리 잔자갈 띠 + 옅은 마차 바퀴자국 2줄
     · 지형 terrainBlend: 물가 젖은 호안(명도·roughness↓) + 흙↔잔디 자갈 전환 띠
     · 시냇물(ShaderMaterial): 월드 fbm 노이즈 알파 페더 · 깊이 기반 얕은 청록→깊은 청남 · 물가/다리/물레방아 접선 물거품
     · 물 지오메트리를 물리 폭+1.8m 로 넓히고 uv.x 를 마이너스까지 확장(페더가 항상 지오메트리 안에서 0)
     · 다리 기둥 하단 '젖은 목재'(M.brookWetWood · uWetY 아래 0.42m 어둡게 + roughness↓)
  ② 동쪽 들판 (act1_east_field_darkengine.js)
     · 흙길 리본 페더/바퀴자국 · terrainBlend 젖은 호안(aTrWet) + 자갈 띠
     · 개울 수면(StandardMaterial onBeforeCompile): 노이즈 알파 페더 · 깊이 색 램프 · 물가/나무다리 접선 레이스 거품
     · 개울 지오메트리 1.5배 확장(uv.x −0.25..1.25) · 나무다리 기둥 하단 '젖은 목재'(M.logWet)
  ③ 아덴성 가는 길 (act1_arden_road_darkengine.js) — 노을 가도 · 성문 언덕길
     · terrainBlend: 해석적 pathZ + 월드 fbm 흙길 스플래트 · 잔자갈 띠 · 마차 바퀴자국 · 개울 폴리라인 거리 기반 모래 둑/젖은 호안
     · 도로 리본 전용 클론(공용 M.dirt/M.cobble 무수정) 알파 페더 · 개울 젖은 둑 · 흙길만 바퀴자국
     · 강줄기 셰이더: 노이즈 알파 페더 · 깊이 색 램프 · 도개교 접선 거품 · 리본 1.6배 확장(uv.y −0.3..1.3)

  검증: ① 정적(소스) 기법 토큰 ② 4개 구역 런타임 컴파일(콘솔 에러 0) · 머티리얼/유니폼/지오메트리 마진
        ③ BEFORE 기준선 대비 성능(드로우콜 +0~+1 · 삼각형 +0 · 텍스처 +0)
  산출: /workspace/work/act1_boundary_smooth_qa.json · /workspace/work/act1_boundary_smooth_qa/*.png

★ 한계: 실기기 iPhone FPS·발열·VRAM 실측은 헤드리스(SwiftShader)로 측정하지 않는다.
         텍스처/지오메트리 카운트(renderer.info.memory)와 프로그램 수로만 간접 검증한다.
"""
import functools, http.server, json, os, socketserver, threading, time

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp-boundary')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog',
        '--js-flags=--max-old-space-size=1024', '--mute-audio']
HERE = os.path.dirname(os.path.abspath(__file__))
MG = os.path.dirname(HERE)
OUT_JSON = '/workspace/work/act1_boundary_smooth_qa.json'
SHOTS = '/workspace/work/act1_boundary_smooth_qa'
STATE = {'checks': [], 'shots': []}


class Quiet(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    timeout = 5.0
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class Srv(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def add(name, cond, detail=''):
    ok = bool(cond)
    STATE['checks'].append({'name': name, 'ok': ok, 'detail': str(detail)[:600]})
    print('[qa]', 'PASS' if ok else 'FAIL', name, '::', str(detail)[:240], flush=True)
    return ok


def static_checks():
    """① 소스 정적 검사 — 5가지 기법(영구 기준점) 토큰이 실제로 심겼는지."""
    def src(rel):
        return open(os.path.join(MG, 'src', 'act1', rel), encoding='utf-8').read()
    ht = src('act1_hometown_darkengine.js')
    ef = src('act1_east_field_darkengine.js')
    rd = src('act1_arden_road_darkengine.js')
    add('static.hometown.ribbon_feather+rut', all(k in ht for k in ["hometownPathDirtBlendV1", 'hpEdge', 'hpRut', 'hpGravel', 'hpAlpha']))
    add('static.hometown.terrain.shore+gravel+roughness', all(k in ht for k in ['hShore', 'hGravel', 'roughnessFactor *= mix(1.0, 0.46, hShore)', 'hometownTerrainBlendV2']))
    add('static.hometown.brook.noise_alpha+depth+contact_foam', all(k in ht for k in ['uBridge', 'uBridgeDim', 'uWheel', 'foamEdge', 'contact', 'mix(uShallow, uDeep, dep)', 'float dep = smoothstep', 'smoothstep(-0.03, 0.32, ew)']))
    add('static.hometown.brook.riverbed_feather', 'hometownBrookBedBlendV1' in ht)
    add('static.hometown.wet_wood', all(k in ht for k in ['brookWetWood', 'uWetY', 'bwWet', 'hometownBrookWetWoodV1']))
    add('static.hometown.water_geo_margin', ('WATER_PAD = 1.8' in ht) and ('0.5 - 0.5 * uvScale' in ht) and ('POND_GEO = 1.3' in ht))
    add('static.eastfield.ribbon_feather+rut', all(k in ef for k in ['eastfieldPathDirtBlendV1', 'epEdge', 'epRut', 'epGravel', 'epAlpha']))
    add('static.eastfield.terrain.shore+gravel', all(k in ef for k in ['aTrWet', 'vTrWet', 'trShore', 'trGravel', 'eastfieldTerrainBlend2']))
    add('static.eastfield.stream.onBeforeCompile', all(k in ef for k in ['eastFieldStreamBlendV1', 'esEw', 'esDep', 'esLace', 'esContact', 'uEfBridge']))
    add('static.eastfield.wet_wood', all(k in ef for k in ['logWet', 'lwWet', 'eastfieldLogWetV1']))
    add('static.eastfield.stream_geo_margin', ('* 1.5;' in ef) and ('uvs[ku] = -0.25' in ef))
    add('static.ardenroad.terrain_blend', all(k in rd for k in ['RD_TERRAIN_BLEND_BLOCK', 'uRdRiver', 'rdDirtK', 'rdRut', 'rdGravel', 'rdSandy', 'rdShore', 'ardenRoadTerrainBlend2']))
    add('static.ardenroad.ribbon_clone_feather', all(k in rd for k in ['applyRoadRibbonBlend', 'ribMat = ctx.track(mat.clone())', 'rpAlpha', 'rpRut', 'ardenRoadRibbonBlendV1']))
    add('static.ardenroad.river_shader', all(k in rd for k in ['uDbg', 'wN1', 'lace', 'contact', 'float alpha = smoothstep(-0.04, 0.34, ew)']))
    add('static.ardenroad.river_geo_margin', ('* 1.6;' in rd) and ('-0.3 : 1.3' in rd))
    # 금지 사항 — 4K 마스크 PNG 추가 0 · 화면 공간 굴절 0 · 도로 리본 적층 0
    add('static.no_forbidden_4k_or_refraction', not any(k in (ht + ef + rd) for k in ['Framebuffer', 'renderTarget2D', 'Refract', '4K']))
    add('static.ribbon_count_unchanged', rd.count('function buildPathRibbon(') == 1 and rd.count('buildPathRibbon(ctx, field, group, isGate') == 1)


def runtime_zone(pw, base, cfg):
    out = {'zone': cfg['zone'], 'console': [], 'pageerrors': []}
    br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
    try:
        ctx = br.new_context(viewport={'width': 1280, 'height': 720})
        pg = ctx.new_page()
        pg.on('console', lambda m: out['console'].append(m.text[:500]) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: out['pageerrors'].append(str(e)[:600]))
        url = (f"{base}/qa/act1_boundary_smooth_bench.html?zone={cfg['zone']}&quality=high&rs=1.0"
               f"&glb={cfg.get('glb', 0)}&trees={cfg.get('trees', 0)}&{cfg.get('query', '')}")
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function("() => window.__BS && (window.__BS.ready === true || window.__BS.error)", timeout=170000)
        out['bootError'] = pg.evaluate("() => window.__BS.error")
        if cfg.get('js'):
            pg.evaluate(cfg['js'])
        pg.evaluate("() => { for (let i = 0; i < 4; i++) window.__BS.frame(0.05); }")
        pg.wait_for_timeout(200)
        out['info'] = pg.evaluate("() => window.__BS.info()")
        out['probe'] = pg.evaluate(cfg['probe'])
        os.makedirs(SHOTS, exist_ok=True)
        shot = os.path.join(SHOTS, cfg['zone'] + '.png')
        pg.screenshot(path=shot, timeout=120000)
        out['shot'] = shot
        STATE['shots'].append(shot)
    finally:
        br.close()
    return out


# ── 각 구역 런타임 프로브 (페이지 안에서 실행) ──────────────────────────────────
PROBE_VILLAGE = """() => {
  const ctl = window.__BS.ctl, ctx = ctl.context, scene = ctl.getScene();
  const byName = (n) => scene.getObjectByName(n);
  const uvRangeX = (n) => { const o = byName(n); if (!o || !o.geometry) return null; const uv = o.geometry.attributes.uv; let mn = 9, mx = -9; for (let i = 0; i < uv.count; i++) { const v = uv.getX(i); if (v < mn) mn = v; if (v > mx) mx = v; } return [mn, mx]; };
  const tm = ctx.terrainMat;
  const bw = ctx.M.brookWetWood;
  return {
    terrainKey: tm.customProgramCacheKey ? tm.customProgramCacheKey() : null,
    terrainHasHook: typeof tm.onBeforeCompile === 'function' && !!tm.userData,
    pathKey: ctx.pathMats && ctx.pathMats[0] ? ctx.pathMats[0].customProgramCacheKey() : null,
    pathTransparent: ctx.pathMats ? ctx.pathMats[0].transparent : null,
    brookWaterType: ctx.brookWaterMat && ctx.brookWaterMat.isShaderMaterial ? 'ShaderMaterial' : null,
    brookUniforms: ctx.brookWaterMat && ctx.brookWaterMat.uniforms ? Object.keys(ctx.brookWaterMat.uniforms) : [],
    brookWaterUvX: uvRangeX('BrookWater'),
    brookPondUvX: uvRangeX('BrookPond'),
    bridgeWetMesh: !!byName('bridge:brookWetWood'),
    bridgeTimberMesh: !!byName('bridge:timberDark'),
    wetUniform: bw && bw.userData && bw.userData.wetUniform ? bw.userData.wetUniform.value : null,
    wetKey: bw ? bw.customProgramCacheKey() : null,
    paths: ctx.pathGroup ? ctx.pathGroup.children.length : null,
  };
}"""

PROBE_EAST = """() => {
  const ctl = window.__BS.ctl, ctx = ctl.context, scene = ctl.getScene();
  const byName = (n) => scene.getObjectByName(n);
  const uvRangeX = (n) => { const o = byName(n); if (!o || !o.geometry) return null; const uv = o.geometry.attributes.uv; let mn = 9, mx = -9; for (let i = 0; i < uv.count; i++) { const v = uv.getX(i); if (v < mn) mn = v; if (v > mx) mx = v; } return [mn, mx]; };
  const swamp = [];
  scene.traverse((o) => { if (o.isMesh && o.name.startsWith('Terrain')) { const k = o.material.customProgramCacheKey ? o.material.customProgramCacheKey() : null; if (k) swamp.push(k); } });
  const lw = ctx.M.logWet;
  return {
    terrainKey: swamp[0] || null,
    pathKey: ctx.pathMats && ctx.pathMats[0] ? ctx.pathMats[0].customProgramCacheKey() : null,
    waterKey: ctx.waterMat && ctx.waterMat.customProgramCacheKey ? ctx.waterMat.customProgramCacheKey() : null,
    streamUvX: uvRangeX('stream:water'),
    bridgeWetMesh: !!byName('Bridge:logWet'),
    wetUniform: lw && lw.userData && lw.userData.wetUniform ? lw.userData.wetUniform.value : null,
    wetKey: lw ? lw.customProgramCacheKey() : null,
    terrainHasWetAttr: (() => { let ok = false; scene.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes && o.geometry.attributes.aTrWet) ok = true; }); return ok; })(),
  };
}"""

PROBE_ROAD = """() => {
  const ctl = window.__BS.ctl, ctx = ctl.context, scene = ctl.getScene();
  const field = ctx.activeField;
  const terr = scene.getObjectByName('RoadTerrain:' + field);
  const rib = scene.getObjectByName('RoadPath:' + field);
  const river = scene.getObjectByName('River:' + field);
  let uvY = null, uvWet = false;
  if (river && river.geometry) { const uv = river.geometry.attributes.uv; let mn = 9, mx = -9; for (let i = 0; i < uv.count; i++) { const v = uv.getY(i); if (v < mn) mn = v; if (v > mx) mx = v; } uvY = [mn, mx]; }
  if (terr && terr.geometry) uvWet = !!terr.geometry.attributes.aRdWet;
  const wm = ctx.waterMats[0];
  return {
    field,
    terrainKey: terr && terr.material.customProgramCacheKey ? terr.material.customProgramCacheKey() : null,
    terrainWetAttr: uvWet,
    ribbonKey: rib && rib.material.customProgramCacheKey ? rib.material.customProgramCacheKey() : null,
    ribbonTransparent: rib ? rib.material.transparent : null,
    ribbonDepthWrite: rib ? rib.material.depthWrite : null,
    sharedDirtUntouched: !ctx.M.dirt.transparent && !ctx.M.cobble.transparent,
    riverUvY: uvY,
    riverUniforms: wm && wm.uniforms ? Object.keys(wm.uniforms) : [],
    dbg: wm && wm.uniforms && wm.uniforms.uDbg ? wm.uniforms.uDbg.value.toArray() : null,
  };
}"""

# BEFORE 기준선(origin/main·동일 뷰·1280×720 rs=1.0 실측) — 드로우콜 +0~+1 · 삼각형 +0 · 텍스처 +0 이내인지만 본다
ZONES = [
    dict(zone='village', query='ext=1', glb=1, trees=1,
         js="() => window.__BS.look(9.5, 6.0, 25.0, 0.0, 0.3, 23.5, 48)",
         probe=PROBE_VILLAGE,
         base=dict(calls=214, triangles=483504, textures=66, geometries=364),
         expect=dict(terrainKey='hometownTerrainBlendV2', pathKey='hometownPathDirtBlendV1', wetKey='hometownBrookWetWoodV1')),
    dict(zone='east_field', glb=1, trees=1,
         js="() => window.__BS.view({target:[25.6,0.6,4.5],theta:-2.05,phi:0.55,dist:11,fov:44})",
         probe=PROBE_EAST,
         base=dict(calls=124, triangles=505372, textures=73, geometries=540),
         expect=dict(terrainKey='eastfieldTerrainBlend2', pathKey='eastfieldPathDirtBlendV1', waterKey='eastFieldStreamBlendV1', wetKey='eastfieldLogWetV1')),
    dict(zone='sunset_road',
         js="() => window.__BS.view({target:[58,0.6,2.0],theta:-1.72,phi:0.42,dist:9,fov:44})",
         probe=PROBE_ROAD,
         base=dict(calls=113, triangles=187724, textures=22, geometries=142),
         expect=dict(terrainKey='ardenRoadTerrainBlend2:sunset_road', ribbonKey='ardenRoadRibbonBlendV1:sunset_road')),
    dict(zone='gate_hill_road',
         js="() => window.__BS.view({target:[140,3.5,9.0],theta:-1.9,phi:0.35,dist:14,fov:42})",
         probe=PROBE_ROAD,
         base=dict(calls=199, triangles=267624, textures=26, geometries=405),
         expect=dict(terrainKey='ardenRoadTerrainBlend2:gate_hill_road', ribbonKey='ardenRoadRibbonBlendV1:gate_hill_road')),
]


def main():
    t0 = time.time()
    static_checks()
    srv = Srv(('127.0.0.1', 0), functools.partial(Quiet, directory=MG))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{port}'
    STATE['base'] = base
    with sync_playwright() as pw:
        for cfg in ZONES:
            z = cfg['zone']
            r = runtime_zone(pw, base, cfg)
            STATE.setdefault('zones', {})[z] = r
            add(f'{z}.no_console_errors', len(r['console']) == 0 and len(r['pageerrors']) == 0, r['console'][:2] + r['pageerrors'][:2])
            add(f'{z}.boot_ok', not r.get('bootError'), r.get('bootError'))
            p, e, inf, bs = r.get('probe') or {}, cfg['expect'], r.get('info') or {}, cfg['base']
            for k, v in e.items():
                add(f'{z}.{k}', p.get(k) == v, f"got={p.get(k)!r} expect={v!r}")
            if z == 'village':
                add('village.brook_is_shader_material', p.get('brookWaterType') == 'ShaderMaterial')
                add('village.brook_water_uniforms', all(u in (p.get('brookUniforms') or []) for u in ['uBridge', 'uBridgeDim', 'uWheel', 'uFoam', 'uDeep', 'uShallow']), p.get('brookUniforms'))
                ux = p.get('brookWaterUvX') or [0, 1]
                add('village.brook_water_geo_margin', ux[0] <= -0.2 and ux[1] >= 1.2, ux)
                px = p.get('brookPondUvX') or [0, 1]
                add('village.brook_pond_geo_margin', px[0] >= 0.49 and px[1] >= 1.1, px)
                add('village.path_ribbon_transparent', p.get('pathTransparent') is True)
                add('village.bridge_wet_mesh_split', p.get('bridgeWetMesh') is True and p.get('bridgeTimberMesh') is True)
                add('village.wet_uniform_set', isinstance(p.get('wetUniform'), (int, float)) and p['wetUniform'] > -50, p.get('wetUniform'))
                add('village.path_layers_unchanged', p.get('paths') == 7, p.get('paths'))
            elif z == 'east_field':
                ux = p.get('streamUvX') or [0, 1]
                add('east_field.stream_geo_margin', ux[0] <= -0.24 and ux[1] >= 1.24, ux)
                add('east_field.terrain_wet_attr', p.get('terrainHasWetAttr') is True)
                add('east_field.bridge_wet_mesh_split', p.get('bridgeWetMesh') is True)
                add('east_field.wet_uniform_set', isinstance(p.get('wetUniform'), (int, float)) and p['wetUniform'] > -50, p.get('wetUniform'))
            else:
                uy = p.get('riverUvY') or [0, 1]
                add(f'{z}.river_geo_margin', uy[0] <= -0.29 and uy[1] >= 1.29, uy)
                add(f'{z}.terrain_wet_attr', p.get('terrainWetAttr') is True)
                add(f'{z}.ribbon_transparent_no_depthwrite', p.get('ribbonTransparent') is True and p.get('ribbonDepthWrite') is False)
                add(f'{z}.shared_materials_untouched', p.get('sharedDirtUntouched') is True)
                add(f'{z}.river_uniforms', all(u in (p.get('riverUniforms') or []) for u in ['uTime', 'uShallow', 'uDeep', 'uGlint', 'uDbg']), p.get('riverUniforms'))
                dbg = p.get('dbg') or []
                if z == 'gate_hill_road':
                    add('gate_hill_road.drawbridge_contact_active', len(dbg) == 4 and abs(dbg[0] - 165.6) < 0.01, dbg)
                else:
                    add('sunset_road.drawbridge_contact_disabled_far', len(dbg) == 4 and dbg[0] > 5000, dbg)
            # 성능 기준선 — 드로우콜 +2 · 삼각형 +120 · 텍스처 +0 · 지오메트리 +2 이내
            add(f'{z}.perf.drawcalls_within_+2', inf.get('calls', 9999) <= bs['calls'] + 2, f"{bs['calls']} → {inf.get('calls')}")
            add(f'{z}.perf.triangles_within_+120', inf.get('triangles', 9e9) <= bs['triangles'] + 120, f"{bs['triangles']} → {inf.get('triangles')}")
            add(f'{z}.perf.textures_+0', inf.get('textures', 9999) <= bs['textures'], f"{bs['textures']} → {inf.get('textures')}")
            add(f'{z}.perf.geometries_within_+2', inf.get('geometries', 9999) <= bs['geometries'] + 2, f"{bs['geometries']} → {inf.get('geometries')}")
            print('[qa] shot', r.get('shot'), flush=True)
    srv.shutdown()
    passed = sum(1 for c in STATE['checks'] if c['ok'])
    total = len(STATE['checks'])
    STATE['passed'] = passed
    STATE['total'] = total
    STATE['seconds'] = round(time.time() - t0, 1)
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    json.dump(STATE, open(OUT_JSON, 'w'), ensure_ascii=False, indent=1)
    print(f"\n=== ACT1 BOUNDARY SMOOTH {passed}/{total} PASS ({STATE['seconds']}s) ===", flush=True)
    if passed != total:
        for c in STATE['checks']:
            if not c['ok']:
                print('[qa] FAILED:', c['name'], '::', c['detail'][:200])
        raise SystemExit(1)


if __name__ == '__main__':
    main()
