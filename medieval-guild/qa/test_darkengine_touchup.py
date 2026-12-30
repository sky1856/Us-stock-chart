#!/usr/bin/env python3
"""DarkEngine Touch-Up Engine v1.1 단위 테스트 (헤드리스 Chromium + 실제 three.js + WebGLRenderer).

  python3 qa/test_darkengine_touchup.py
  python3 qa/test_darkengine_touchup.py --json /workspace/work/touchup_engine_test.json

검증 항목
  · 재질 분류(classifyMaterial) — 벨벳·금장·단철·대리석·회반죽·생 오크 …
  · PBR 교정 — metalness 0/1 이분법 · 단철 죽은 검정 구제(#111 → #6c7075 급) · roughness 범위 클램프(맵 없을 때만)
  · roughnessMap 이 있으면 스칼라 roughness 를 건드리지 않는다(맵이 0..1 거칠기를 담고 스칼라는 배수)
  · 한 텍스처를 map + bumpMap 에 같이 쓸 때 sRGB 가 NoColorSpace 로 덮이지 않는다(회귀 테스트)
  · MeshStandard → MeshPhysical 업그레이드(벨벳 sheen·오일 오크 clearcoat) + restore 롤백
  · 벨벳 이미 튜닝된 sheen(0.72)은 낮추지 않는다(never lower)
  · PMREM 공유 환경맵 — 생성/재사용/덮어쓰기 + scene.environmentIntensity
  · 톤 매핑(ACESFilmic 기본 · AgX 오버라이드) + 노출 · FogExp2 · Warm Key vs Cool Fill
  · PointLight.castShadow 가드 경고 + 해제 · transmission 유리 경고
  · MeshBasic FX(불꽃·글로우)와 userData.touchupSkip GLB 소품은 건드리지 않는다
  · restore() — 재질·라이트·안개·톤매핑·노출·환경맵·업그레이드 전부 원복
"""
import argparse, functools, http.server, json, os, socketserver, sys, threading

os.environ.setdefault('LD_LIBRARY_PATH', '/workspace/.libs/chromium')
os.environ.setdefault('LP_NUM_THREADS', '2')
os.environ.setdefault('TMPDIR', '/workspace/tmp/chrome-tmp')
os.makedirs(os.environ['TMPDIR'], exist_ok=True)
from playwright.sync_api import sync_playwright

CHROME = os.path.expanduser('~/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell')
ARGS = ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--disable-gpu-watchdog']
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # medieval-guild


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, max-age=0')
        super().end_headers()


class Srv(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


HARNESS = """<!doctype html><html><head><meta charset="utf-8">
<script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js","three/addons/":"/vendor/three/addons/"}}</script>
<script src="/src/shared/darkengine_touchup_v1.js"></script>
</head><body><script type="module">
import * as THREE from 'three';
window.__run = function () {
  const T = window.DARKENGINE_TOUCHUP;
  const out = { checks: [], passed: 0, failed: 0 };
  const check = (name, ok, detail) => { out.checks.push({ name, ok: !!ok, detail: String(detail === undefined ? '' : detail).slice(0, 300) }); out[ok ? 'passed' : 'failed'] += 1; };

  /* ── 0. 분류기 ── */
  const cls = (n) => T.classifyMaterial({ name: n, userData: {} }, '');
  check('분류 · 벨벳 커튼/망토', cls('princess_mantle_velvet_cloth') === 'velvet' && cls('hero_cloak_velvet') === 'velvet');
  check('분류 · 금장/티아라/트레이서리', cls('throne_gold') === 'gold' && cls('crown_tiara') === 'gold' && cls('throne_champagne_gold_tracery') === 'gold');
  check('분류 · 단철/강철', cls('throne_iron') === 'iron' && cls('hero_brushed_steel') === 'iron');
  check('분류 · 대리석/백회암/회반죽', cls('throne_floor_marble_polished') === 'marble' && cls('cathedral_white_ashlar') === 'stone_ashlar' && cls('plaster_wall') === 'plaster');
  check('분류 · 오일 오크(긴 의자·다크 오크) / 생 오크', cls('cathedral_dark_oak') === 'oak_oiled' && cls('pew_nave') === 'oak_oiled' && cls('door_wood') === 'oak_raw');
  check('분류 · userData.pbrKind 우선', T.classifyMaterial({ name: 'whatever', userData: { pbrKind: 'brass' } }, '') === 'brass');
  check('프리셋 6종 · throne_royal / cathedral_stained 포함', Object.keys(T.PRESETS).length === 6 && !!T.PRESETS.throne_royal && !!T.PRESETS.cathedral_stained && T.VERSION === '1.1.0', T.VERSION);

  /* ── 장면 구성 ── */
  const renderer = new THREE.WebGLRenderer({ antialias: false });
  renderer.setSize(64, 64); renderer.toneMapping = THREE.LinearToneMapping; renderer.toneMappingExposure = 0.80;
  const scene = new THREE.Scene();
  const mkDataTex = (srgb, val) => { const d = new Uint8Array(4); d[0] = d[1] = d[2] = val === undefined ? 200 : val; d[3] = 255; const t = new THREE.DataTexture(d, 1, 1); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t; };

  const velvetMat = new THREE.MeshStandardMaterial({ name: 'test_velvet_curtain', color: 0x1f3f86, roughness: 0.92, metalness: 0.02 });
  const velvetTuned = new THREE.MeshPhysicalMaterial({ name: 'test_velvet_tuned', color: 0x122a5e, roughness: 0.93, metalness: 0.02, sheen: 0.72, sheenRoughness: 0.55, sheenColor: new THREE.Color(0x5a86e8) });
  const goldMat = new THREE.MeshStandardMaterial({ name: 'test_gold_trim', color: 0xd9ab54, metalness: 0.60, roughness: 0.50, envMapIntensity: 0.80 });
  const ironMat = new THREE.MeshStandardMaterial({ name: 'test_wrought_iron', color: 0x111111, metalness: 0.62, roughness: 0.45, envMapIntensity: 0.40 });
  const floorTexR = mkDataTex(false, 60);
  const floorMat = new THREE.MeshPhysicalMaterial({ name: 'test_marble_floor', roughness: 1.0, roughnessMap: floorTexR, metalness: 0.02, clearcoat: 0.20, clearcoatRoughness: 0.30, envMapIntensity: 0.60 });
  const wallMat = new THREE.MeshStandardMaterial({ name: 'test_ashlar_wall', map: mkDataTex(true, 230), roughnessMap: mkDataTex(false, 200), roughness: 1.0, metalness: 0.0, envMapIntensity: 0.2 });
  const sharedTex = mkDataTex(true, 40);
  const sharedMat = new THREE.MeshPhysicalMaterial({ name: 'test_velvet_shared_map', map: sharedTex, bumpMap: sharedTex, roughness: 0.93, metalness: 0.02, sheen: 0.72 });
  const glassMat = new THREE.MeshPhysicalMaterial({ name: 'test_stained_glass', transmission: 1.0, roughness: 0.22, metalness: 0.02, thickness: 0.1 });
  const basicMat = new THREE.MeshBasicMaterial({ name: 'test_flame_glow', color: 0xffffff });
  const skipMat = new THREE.MeshStandardMaterial({ name: 'glb_prop_mat', color: 0x808080, metalness: 0.5, roughness: 0.5 });
  skipMat.userData.touchupSkip = true;
  const leatherMat = new THREE.MeshStandardMaterial({ name: 'test_leather_belt', color: 0x6b4a2f, roughness: 0.9, metalness: 0.3 });

  const mats = { velvetMat, velvetTuned, goldMat, ironMat, floorMat, wallMat, sharedMat, glassMat, basicMat, skipMat, leatherMat };
  const meshes = {};
  Object.keys(mats).forEach((k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats[k]); m.name = k; meshes[k] = m; scene.add(m); });

  const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 0.9); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 1.0); key.castShadow = true; scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.0); fill.castShadow = false; scene.add(fill);
  const pl1 = new THREE.PointLight(0xffaa55, 10, 10); pl1.castShadow = true; pl1.name = 'candle_trap'; scene.add(pl1);
  const pl2 = new THREE.PointLight(0xffaa55, 10, 10); scene.add(pl2);

  const before = {
    gold: { metalness: goldMat.metalness, roughness: goldMat.roughness, env: goldMat.envMapIntensity },
    iron: { color: ironMat.color.getHex(), metalness: ironMat.metalness },
    floor: { clearcoat: floorMat.clearcoat, metalness: floorMat.metalness, roughness: floorMat.roughness },
    hemi: { i: hemi.intensity, c: hemi.color.getHex() },
    key: { i: key.intensity, c: key.color.getHex() }, fill: { i: fill.intensity, c: fill.color.getHex() },
    tm: renderer.toneMapping, exp: renderer.toneMappingExposure,
    velvetType: meshes.velvetMat.material.type, velvetSheen: velvetMat.sheen,
    sharedCS: sharedTex.colorSpace, sharedCS2: sharedTex.colorSpace,
  };

  /* ── 1. apply (throne_royal · 환경맵 생성 · FogExp2) ── */
  const res = T.apply({ THREE, scene, renderer, preset: 'throne_royal', applyEnvironment: true, enableFog: true });
  const st = res.stats;

  check('metalness 이분법 — 금장 0.60 → 1', goldMat.metalness === 1, goldMat.metalness);
  check('금장 roughness 0.50 → 0.28 · envMapIntensity 0.80 → 1.25', Math.abs(goldMat.roughness - 0.28) < 1e-6 && goldMat.envMapIntensity === 1.25, goldMat.roughness + '/' + goldMat.envMapIntensity);
  check('단철 #111 죽은 검정 구제 — metalness 1 · 색 밝아짐(#111 → #6c7075대) · env ≥ 0.95',
    ironMat.metalness === 1 && ironMat.color.getHex() > 0x505055 && ironMat.envMapIntensity >= 0.95, '#' + ironMat.color.getHexString() + ' env ' + ironMat.envMapIntensity + ' rescued ' + st.ironRescued);
  check('대리석 바닥 — roughnessMap 있으면 스칼라 roughness(1.0) 유지 · metalness 0.02 → 0 · clearcoat 0.20 → 0.50',
    floorMat.roughness === 1.0 && floorMat.metalness === 0 && Math.abs(floorMat.clearcoat - 0.5) < 1e-6, floorMat.roughness + '/' + floorMat.metalness + '/' + floorMat.clearcoat);
  check('벨벳 MeshStandard → MeshPhysical 업그레이드 + sheen ≥ 0.70 + metalness 0',
    meshes.velvetMat.material !== velvetMat && meshes.velvetMat.material.type === 'MeshPhysicalMaterial' && meshes.velvetMat.material.sheen >= 0.699 && meshes.velvetMat.material.metalness === 0 && st.materialsUpgraded >= 1,
    meshes.velvetMat.material.type + ' sheen ' + meshes.velvetMat.material.sheen + ' metal ' + meshes.velvetMat.material.metalness);
  check('이미 튜닝된 벨벳 sheen 0.72 는 낮추지 않는다(never lower) · sheenColor 유지',
    velvetTuned.sheen === 0.72 && velvetTuned.sheenColor.getHex() === 0x5a86e8 && velvetTuned.metalness === 0, velvetTuned.sheen + ' / ' + velvetTuned.sheenColor.getHexString());
  check('업그레이드·터치 통계 기록(materialsUpgraded ≥ 1 · materialsTouched ≥ 6)', st.materialsUpgraded >= 1 && st.materialsTouched >= 6, 'touched ' + st.materialsTouched + ' upgraded ' + st.materialsUpgraded);
  check('한 텍스처 map+bumpMap 공유 — sRGB 가 NoColorSpace 로 덮이지 않는다(회귀)',
    sharedTex.colorSpace === THREE.SRGBColorSpace && sharedMat.map === sharedTex, sharedTex.colorSpace);
  check('glass transmission 경고 · roughness 0.22 → 0.12 · metalness 0',
    (st.warnings || []).some((w) => w.indexOf('transmission_glass') === 0) && Math.abs(glassMat.roughness - 0.12) < 1e-6 && glassMat.metalness === 0, st.warnings.join(',') + ' r ' + glassMat.roughness);
  check('MeshBasic FX(불꽃) 불변 · userData.touchupSkip GLB 소품 불변',
    basicMat.color.getHex() === 0xffffff && skipMat.metalness === 0.5 && skipMat.roughness === 0.5 && basicMat.userData.touchupSkip !== true,
    'basic #' + basicMat.color.getHexString() + ' skip ' + skipMat.metalness + '/' + skipMat.roughness + ' skipped ' + st.materialsSkipped);
  check('가죽(clearcoatMin 0.08) 업그레이드 · metalness 0.3 → 0',
    meshes.leatherMat.material.type === 'MeshPhysicalMaterial' && meshes.leatherMat.material.clearcoat >= 0.079 && meshes.leatherMat.material.metalness === 0,
    meshes.leatherMat.material.type + ' cc ' + meshes.leatherMat.material.clearcoat);
  check('텍스처 색 공간 — 데이터 맵(roughnessMap) NoColorSpace 유지 · 알베도 맵 sRGB 유지',
    wallMat.roughnessMap.colorSpace === THREE.NoColorSpace && wallMat.map.colorSpace === THREE.SRGBColorSpace, wallMat.roughnessMap.colorSpace + '/' + wallMat.map.colorSpace);

  /* 조명 · 안개 · 톤매핑 · 노출 */
  const P = T.PRESETS.throne_royal;
  check('Hemisphere 광 — 프리셋 cool sky / dark ground / intensity',
    hemi.color.getHex() === P.hemiSky && hemi.groundColor.getHex() === P.hemiGround && Math.abs(hemi.intensity - P.hemiIntensity) < 1e-6, hemi.color.getHexString() + ' ' + hemi.intensity);
  check('Warm Key vs Cool Fill — 그림자 주광=warm key · 보조광=cool fill',
    key.color.getHex() === P.keyColor && Math.abs(key.intensity - P.keyIntensity) < 1e-6 && fill.color.getHex() === P.fillColor && Math.abs(fill.intensity - P.fillIntensity) < 1e-6,
    'key ' + key.color.getHexString() + ' ' + key.intensity + ' · fill ' + fill.color.getHexString() + ' ' + fill.intensity);
  check('PointLight.castShadow 가드 — 해제 + 경고 + 카운트 1',
    pl1.castShadow === false && pl2.castShadow === false && st.pointShadowGuards === 1 && (st.warnings || []).some((w) => w.indexOf('point_shadow_guard') === 0), st.pointShadowGuards + ' ' + st.warnings.join(','));
  check('shadowDirectionalLights = 1 (주광 그림자 딱 1개)', st.shadowDirectionalLights === 1, st.shadowDirectionalLights);
  check('FogExp2 공기 원근법 — 프리셋 밀도/색',
    scene.fog && scene.fog.isFogExp2 && scene.fog.color.getHex() === P.fogColor && Math.abs(scene.fog.density - P.fogDensity) < 1e-9, scene.fog ? scene.fog.color.getHexString() + ' ' + scene.fog.density : 'none');
  check('톤 매핑 ACESFilmic + 노출 프리셋(0.80 → 0.96)',
    renderer.toneMapping === THREE.ACESFilmicToneMapping && renderer.toneMapping === 4 && Math.abs(renderer.toneMappingExposure - P.exposure) < 1e-6 && st.toneMapping === 'ACESFilmic',
    'tm ' + renderer.toneMapping + ' exp ' + renderer.toneMappingExposure);

  /* 환경맵 (PMREM 공유) */
  check('PMREM 환경맵 생성 — scene.environment 존재(CubeUV) · environmentIntensity 프리셋 · generator disposed · mode=created',
    !!scene.environment && st.environment.applied === true && st.environment.mode === 'created' && st.environment.generatorDisposed === true &&
    Math.abs(scene.environmentIntensity - P.environmentIntensity) < 1e-6 && scene.environment.mapping === THREE.CubeUVReflectionMapping,
    JSON.stringify(st.environment) + ' int ' + scene.environmentIntensity);
  const env1 = scene.environment;

  /* ── 2. 재적용: 기본은 재사용(reuse), overwrite 시 교체 ── */
  const res2 = T.apply({ THREE, scene, renderer, preset: 'throne_royal', applyEnvironment: true });
  check('applyEnvironment 두 번째 호출 — 기존 환경맵 재사용(VRAM 추가 0) · mode=reused',
    res2.stats.environment.mode === 'reused' && res2.stats.environment.applied === false && scene.environment === env1, JSON.stringify(res2.stats.environment));
  res2.restore();
  const res3 = T.apply({ THREE, scene, renderer, preset: 'cathedral_stained', applyEnvironment: true, overwriteEnvironment: true, toneMapping: 'AgX', overrides: { exposure: 0.90 } });
  check('overwriteEnvironment — 새 PMREM 으로 교체 · mode=replaced · AgX 오버라이드 · exposure 오버라이드',
    res3.stats.environment.mode === 'replaced' && scene.environment !== env1 && renderer.toneMapping === THREE.AgXToneMapping && Math.abs(renderer.toneMappingExposure - 0.90) < 1e-9 && res3.stats.toneMapping === 'AgX',
    JSON.stringify(res3.stats.environment) + ' tm ' + renderer.toneMapping + ' exp ' + renderer.toneMappingExposure);
  res3.restore();
  check('res3.restore() — 이전 환경맵(env1) 복원 · 톤매핑/노출 원복',
    scene.environment === env1 && renderer.toneMapping === THREE.ACESFilmicToneMapping && Math.abs(renderer.toneMappingExposure - P.exposure) < 1e-9,
    'envSame ' + (scene.environment === env1) + ' tm ' + renderer.toneMapping + ' exp ' + renderer.toneMappingExposure);

  /* ── 3. 최초 apply 전체 restore ── */
  res.restore();
  check('restore — 금장 metalness/roughness/env 원복',
    Math.abs(goldMat.metalness - before.gold.metalness) < 1e-6 && Math.abs(goldMat.roughness - before.gold.roughness) < 1e-6 && Math.abs(goldMat.envMapIntensity - before.gold.env) < 1e-6, goldMat.metalness + '/' + goldMat.roughness + '/' + goldMat.envMapIntensity);
  check('restore — 단철 색/metalness 원복', ironMat.color.getHex() === before.iron.color && Math.abs(ironMat.metalness - before.iron.metalness) < 1e-6, '#' + ironMat.color.getHexString());
  check('restore — 바닥 clearcoat/metalness 원복', Math.abs(floorMat.clearcoat - before.floor.clearcoat) < 1e-6 && Math.abs(floorMat.metalness - before.floor.metalness) < 1e-6, floorMat.clearcoat + '/' + floorMat.metalness);
  check('restore — 업그레이드 재질 되돌림(MeshStandard) · sheen 없음 · 옛 재질 참조 복구',
    meshes.velvetMat.material === velvetMat && meshes.velvetMat.material.type === 'MeshStandardMaterial' && meshes.leatherMat.material === leatherMat && velvetMat.sheen === undefined, meshes.velvetMat.material.type);
  check('restore — 라이트·안개·톤매핑·노출·환경맵 원복',
    Math.abs(hemi.intensity - before.hemi.i) < 1e-6 && hemi.color.getHex() === before.hemi.c && Math.abs(key.intensity - before.key.i) < 1e-6 && key.color.getHex() === before.key.c &&
    Math.abs(fill.intensity - before.fill.i) < 1e-6 && fill.color.getHex() === before.fill.c && scene.fog === null &&
    renderer.toneMapping === before.tm && Math.abs(renderer.toneMappingExposure - before.exp) < 1e-9 && scene.environment === null,
    'hemi ' + hemi.intensity + ' fog ' + scene.fog + ' tm ' + renderer.toneMapping + ' exp ' + renderer.toneMappingExposure + ' env ' + scene.environment);
  check('restore — PointLight castShadow 원복 · 두 번 호출 안전', pl1.castShadow === true && (res.restore(), true), pl1.castShadow);

  /* ── 4. applyEnvironment 없이(enabled=false) 호출 — 환경맵 손대지 않음 ── */
  scene.environment = null;
  const res4 = T.apply({ THREE, scene, renderer, preset: 'cathedral_stained', enableFog: false });
  check('applyEnvironment 미지정 — 환경맵 미생성 · fog 미설정 · 기본 톤매핑 프리셋 적용(ACES)',
    scene.environment === null && scene.fog === null && res4.stats.environment.mode === 'none' && renderer.toneMapping === THREE.ACESFilmicToneMapping, JSON.stringify(res4.stats.environment) + ' fog ' + scene.fog + ' tm ' + renderer.toneMapping);
  res4.restore();

  /* ── 5. 환경맵 텍스처 단독 생성(256×128) ── */
  const envTex = T.makeEnvironmentTexture(THREE, 'cathedral_stained', document);
  check('makeEnvironmentTexture — 256×128 equirect · sRGB · 프리셋 이름',
    envTex && envTex.image.width === 256 && envTex.image.height === 128 && envTex.mapping === THREE.EquirectangularReflectionMapping && envTex.colorSpace === THREE.SRGBColorSpace && envTex.name === 'touchup_env_cathedral_stained',
    envTex ? envTex.image.width + 'x' + envTex.image.height + ' ' + envTex.name : 'null');

  window.__out = out;
  return out;
};
window.__ready = true;
</script></body></html>"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--json', default='')
    args = ap.parse_args()

    srv = Srv(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    port = srv.server_address[1]
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{port}/__touchup_test_harness__.html'

    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=CHROME, args=ARGS)
        ctx = br.new_context(viewport={'width': 200, 'height': 200})
        pg = ctx.new_page()
        errors = []
        pg.on('console', lambda m: errors.append('console:' + m.text[:400]) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errors.append('pageerror:' + str(e)[:400]))
        pg.route('**/__touchup_test_harness__.html', lambda route: route.fulfill(status=200, content_type='text/html; charset=utf-8', body=HARNESS))
        pg.goto(url, wait_until='domcontentloaded', timeout=60000)
        pg.wait_for_function('() => window.__ready === true', timeout=60000)
        out = pg.evaluate('() => window.__run()')
        br.close()
    srv.shutdown()

    for c in out['checks']:
        print(('PASS' if c['ok'] else 'FAIL'), c['name'], '·', c['detail'])
    print(f"TOUCHUP ENGINE TEST {out['passed']}/{out['passed'] + out['failed']} PASS · console/page errors {len(errors)}")
    if errors:
        print('ERRORS', errors[:8])
    ok = out['failed'] == 0 and len(errors) == 0
    if args.json:
        with open(args.json, 'w', encoding='utf-8') as f:
            json.dump({'passed': out['passed'], 'failed': out['failed'], 'checks': out['checks'], 'errors': errors}, f, ensure_ascii=False, indent=1)
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
