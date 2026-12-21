// dark_muse_devsupport_v49.js — 다크뮤즈엔진 v1.1.0 개발지원·계약 감사 레이어
// 다크초코 3D 엔진 v4.9 오픈 PR 14개 소스(총 24,583줄)를 실제로 검토한 결과로 설계했다.
// 검토에서 확인한 사실(2026-12-21, main 375b019 기준):
//  1) 14개 모듈 전부 MODULE_ID/MODULE_VERSION 보유, BLOCK_META/deps 없음.
//  2) 파이프라인 코어(#378)의 V49_STAGES 는 1~6탄 19개 서브시스템만 등록한다.
//     v4.9.5~v4.9.11 모듈 7개(서브시스템 21개)는 registerV49Module 이 false 를
//     반환해 자동 바인딩되지 않고 registerSystem 수동 등록만 가능하다.
//  3) 1~6탄+파이프라인 7개 모듈이 전부 MODULE_VERSION '49.0.0' 이라
//     어느 탄이 갱신됐는지 버전으로 구분할 수 없다.
//  4) import 0 규약과 달리 #364 는 darkchoco_water_v47.js, #375 는
//     darkchoco_weather_v47.js 를 직접 import 한다(숨은 의존성, deps 미표기).
//  5) 오류 규약은 { ok:false, reason } 가 아니라 throw 기반이다(모듈당 throw 17~80개,
//     ok:false 는 파이프라인 코어 1곳뿐). 다크뮤즈 블록과 붙일 때 어댑터가 필요하다.
//  6) Math.random/DOM 전역은 주석 언급뿐, 실제 코드는 결정론·DOM 0 을 지킨다.
// 이 모듈은 위 약점을 기계적으로 잡아내는 순수 로직 도구다. DOM 없음, Math.random 없음,
// import 0, 입력 변형 없음, 실패는 { ok:false, reason } fail-closed.

export const MODULE_ID = 'dark_muse_devsupport_v49';
export const MODULE_VERSION = '1.1.0';
export const BLOCK_META = Object.freeze({
  id: MODULE_ID, version: MODULE_VERSION, kind: 'pure', deps: Object.freeze([]),
});

const freeze = (o) => Object.freeze(o);
const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// descriptor 로만 읽어 throwing getter 를 실행하지 않는다.
function snapshot(input, keys) {
  if (!isPlain(input)) return null;
  const out = {};
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(input, k);
    if (!d) continue;
    if (!('value' in d)) return null;
    out[k] = d.value;
  }
  return out;
}
const fail = (reason) => freeze({ ok: false, reason });

// ── 다크초코 v4.9 매니페스트 (검토 실측) ─────────────────────────────
// pipelineStage: 파이프라인 코어 V49_STAGES 등록 스테이지 id, 없으면 null.
const M = (pr, moduleId, version, file, factories, pipelineStage, imports) => freeze({
  pr, moduleId, version, file,
  factories: freeze(factories.slice()),
  pipelineStage,
  imports: freeze(imports.slice()),
});
export const DARKCHOCO_V49_MANIFEST = freeze([
  M(365, 'darkchoco_terrain_lights_cloth_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_terrain_lights_cloth_v49.js',
    ['createTerrainSplattingV49', 'createDynamicLightPoolV49', 'createClothChainV49'], 'terrain', []),
  M(364, 'darkchoco_waterfoam_decals_ik_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_waterfoam_decals_ik_v49.js',
    ['createShorelineFoam', 'createMagicCircleDecal', 'createFootIK'], 'water', ['./darkchoco_water_v47.js']),
  M(375, 'darkchoco_destruction_weather_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_destruction_weather_v49.js',
    ['createDestructibleProps', 'createRainRipplesLightning', 'createSweptProjectileSystem'], 'destruction', ['./darkchoco_weather_v47.js']),
  M(368, 'darkchoco_fogofwar_decals_rvo_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_fogofwar_decals_rvo_v49.js',
    ['createFogOfWar', 'createCombatGroundDecals', 'createCrowdRVO'], 'fogofwar', []),
  M(376, 'darkchoco_enchant_ao_cinematic_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_enchant_ao_cinematic_v49.js',
    ['createWeaponEnchant', 'createContactGroundAO', 'createCinematicDirector'], 'enchant', []),
  M(377, 'darkchoco_mobile_lite_v49', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_mobile_lite_v49.js',
    ['createMobileTextureBudget', 'createAdaptiveResolutionScaler', 'createMobileLODController', 'createMobileSafeRenderPass'], 'mobile', []),
  M(378, 'darkchoco_v49_pipeline_core', '49.0.0', 'medieval-guild/src/dungeon/darkchoco_v49_pipeline_core.js',
    ['createDarkChocoV49', 'createMobileUALLitePacker', 'createUALMaterialAdapter'], 'pipeline', []),
  M(392, 'darkchoco_triplanar_ssr_skills_v49', '49.5.0', 'medieval-guild/src/dungeon/darkchoco_triplanar_ssr_skills_v49.js',
    ['createTriplanarCliff', 'createWaterPlanarReflection', 'createSkillVFX'], null, []),
  M(403, 'darkchoco_atmosphere_wetness_boss_v49', '49.6.0', 'medieval-guild/src/dungeon/darkchoco_atmosphere_wetness_boss_v49.js',
    ['createCloudShadowScatter', 'createWeatherSurfaceModulator', 'createBossTelegraph3D'], null, []),
  M(417, 'darkchoco_trails_shield_plume_v49', '49.7.0', 'medieval-guild/src/dungeon/darkchoco_trails_shield_plume_v49.js',
    ['createGroundTrailDeform', 'createCombatShieldRim', 'createTorchPlume3D'], null, []),
  M(419, 'darkchoco_lava_aniso_shockwave_v49', '49.8.0', 'medieval-guild/src/dungeon/darkchoco_lava_aniso_shockwave_v49.js',
    ['createAnisoArmorMetal', 'createDungeonUnderGlow', 'createShockwaveDust'], null, []),
  M(422, 'darkchoco_painterly_bevel_fxaa_v49', '49.9.0', 'medieval-guild/src/dungeon/darkchoco_painterly_bevel_fxaa_v49.js',
    ['createEdgeBevelSoftener', 'createPainterlyToneColor', 'createMobileLiteFXAA'], null, []),
  M(423, 'darkchoco_surface_shadow_lod_v49', '49.10.0', 'medieval-guild/src/dungeon/darkchoco_surface_shadow_lod_v49.js',
    ['createSurfaceMicroDetail', 'createSoftShadowPenumbra', 'createDistanceFadeLOD'], null, []),
  M(460, 'darkchoco_locomotion_puddle_haze_v49', '49.11.0', 'medieval-guild/src/dungeon/darkchoco_locomotion_puddle_haze_v49.js',
    ['createLocomotionBlend', 'createStonePuddles', 'createHeatHaze'], null, []),
]);

// 파이프라인 모바일 티어 실측 상한 (#378 V49_TIERS.mobile)
export const MOBILE_TIER_CAPS = freeze({
  textureBudgetMB: 96, maxDrawCalls: 35, maxTriangles: 65000,
  pixelRatioLadder: freeze([1.5, 1.25, 1.0, 0.85]),
});

// ── 1. 소스 텍스트 계약 감사 ─────────────────────────────────────────
// 주석/문자열을 제거한 코드에서만 검사해 "Math.random 없음" 같은 주석을 오탐하지 않는다.
function stripCommentsAndStrings(src, keepStrings) {
  let out = '';
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i]; const d = src[i + 1] || '';
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; out += q; i++;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { if (keepStrings) out += src[i]; i++; }
        if (keepStrings && i < n) out += src[i];
        i++;
      }
      out += q; i++; continue;
    }
    out += c; i++;
  }
  return out;
}

export function auditModuleSource(input) {
  const s = snapshot(input, ['id', 'source']);
  if (!s || typeof s.id !== 'string' || !s.id) return fail('id-required');
  if (typeof s.source !== 'string') return fail('source-required');
  if (s.source.length > 2000000) return fail('source-too-large');
  const raw = s.source;
  const code = stripCommentsAndStrings(raw);
  const idMatch = raw.match(/export\s+const\s+MODULE_ID\s*=\s*'([^']+)'/);
  const verMatch = raw.match(/export\s+const\s+MODULE_VERSION\s*=\s*'([^']+)'/);
  const imports = [];
  const codeWithStrings = stripCommentsAndStrings(raw, true);
  const importRe = /^\s*import\s+(?:[^'"]*?\s+from\s+)?'([^']+)'/gm;
  let m;
  while ((m = importRe.exec(codeWithStrings)) !== null) imports.push(m[1]);
  const findings = [];
  const add = (severity, codeName, detail) => findings.push(freeze({ severity, code: codeName, detail }));
  if (!idMatch) add('error', 'module-id-missing', 'MODULE_ID export 없음');
  else if (idMatch[1] !== s.id) add('error', 'module-id-mismatch', idMatch[1] + ' !== ' + s.id);
  if (!verMatch) add('error', 'module-version-missing', 'MODULE_VERSION export 없음');
  if (!/BLOCK_META/.test(code)) add('warn', 'block-meta-missing', 'BLOCK_META/deps 미표기 — 숨은 의존성을 기계로 못 읽음');
  for (const imp of imports) add('warn', 'direct-import', imp + ' 직접 import (import 0 규약 위반, deps 주입 권장)');
  if (/Math\.random\s*\(/.test(code)) add('error', 'math-random', 'Math.random 실제 호출 — 결정론 위반');
  if (/\bdocument\s*\./.test(code) || /\bwindow\s*\./.test(code)) add('error', 'dom-global', 'DOM 전역 사용');
  const throwCount = (code.match(/\bthrow\b/g) || []).length;
  const okFalseCount = (code.match(/ok\s*:\s*false/g) || []).length;
  if (throwCount > 0 && okFalseCount === 0) {
    add('warn', 'throw-only-errors', 'throw ' + throwCount + '개, {ok:false} 0개 — 다크뮤즈 블록 연동 시 어댑터 필요');
  }
  // init/update/dispose 요구는 lifecycle 블록에만 적용한다.
  // kind:'pure' 계산 블록은 생명주기가 없으므로 dispose 부재가 오류가 아니다.
  const kindMatch = raw.match(/kind\s*:\s*'(pure|lifecycle)'/);
  const kind = kindMatch ? kindMatch[1] : null;
  if (kind !== 'pure' && !/\bdispose\b/.test(code)) add('error', 'dispose-missing', 'dispose 없음 — lifecycle 규약 위반');
  if (kind !== 'pure' && !/\bupdate\b/.test(code) && !/\bstep\b/.test(code)) add('warn', 'update-missing', 'update/step 없음');
  const factories = [];
  const facRe = /export\s+function\s+(create[A-Za-z0-9_$]*)/g;
  while ((m = facRe.exec(code)) !== null) factories.push(m[1]);
  return freeze({
    ok: true, id: s.id, kind,
    moduleId: idMatch ? idMatch[1] : null,
    version: verMatch ? verMatch[1] : null,
    imports: freeze(imports), factories: freeze(factories),
    throwCount, okFalseCount,
    findings: freeze(findings),
    pass: !findings.some((f) => f.severity === 'error'),
  });
}

// ── 2. 매니페스트 교차 감사 ──────────────────────────────────────────
export function auditManifest(input) {
  const s = snapshot(input === undefined ? {} : input, ['manifest']);
  if (!s) return fail('input-shape');
  const manifest = s.manifest === undefined ? DARKCHOCO_V49_MANIFEST : s.manifest;
  if (!Array.isArray(manifest) || manifest.length === 0 || manifest.length > 256) return fail('manifest-shape');
  const seen = new Set();
  const findings = [];
  const add = (severity, codeName, detail) => findings.push(freeze({ severity, code: codeName, detail }));
  const byVersion = new Map();
  let subsystems = 0; let registeredSubsystems = 0;
  const unregistered = [];
  for (const entry of manifest) {
    const e = snapshot(entry, ['pr', 'moduleId', 'version', 'file', 'factories', 'pipelineStage', 'imports']);
    if (!e || typeof e.moduleId !== 'string' || !Array.isArray(e.factories)) return fail('manifest-entry-shape');
    if (seen.has(e.moduleId)) add('error', 'duplicate-module-id', e.moduleId);
    seen.add(e.moduleId);
    if (!byVersion.has(e.version)) byVersion.set(e.version, []);
    byVersion.get(e.version).push(e.moduleId);
    const isPipeline = e.pipelineStage === 'pipeline';
    if (!isPipeline) {
      subsystems += e.factories.length;
      if (e.pipelineStage) registeredSubsystems += e.factories.length;
      else unregistered.push(e.moduleId);
    }
    if (Array.isArray(e.imports)) {
      for (const imp of e.imports) add('warn', 'hidden-import', e.moduleId + ' -> ' + String(imp));
    }
    for (const f of e.factories) {
      if (typeof f !== 'string' || !/^create[A-Z]/.test(f)) add('warn', 'factory-naming', e.moduleId + ':' + String(f));
    }
  }
  for (const [version, ids] of byVersion) {
    if (ids.length > 1) add('warn', 'version-collision', version + ' 를 ' + ids.length + '개 모듈이 공유: ' + ids.join(', '));
  }
  if (unregistered.length > 0) {
    add('error', 'pipeline-unregistered',
      unregistered.length + '개 모듈이 파이프라인 V49_STAGES 미등록(registerV49Module false): ' + unregistered.join(', '));
  }
  return freeze({
    ok: true,
    moduleCount: manifest.length,
    subsystemCount: subsystems,
    registeredSubsystemCount: registeredSubsystems,
    unregisteredModules: freeze(unregistered),
    coveragePct: subsystems === 0 ? 100 : Math.round((registeredSubsystems / subsystems) * 1000) / 10,
    findings: freeze(findings),
    pass: !findings.some((f) => f.severity === 'error'),
  });
}

// ── 3. 파이프라인 확장 계획 (미등록 모듈을 V49_STAGES 형태로) ───────
// 순서 근거: 재질/표면 → 대기/젖음 → 전투 FX → 이동/웅덩이 → 포스트(FXAA 마지막).
const EXTENSION_ORDER = freeze([
  'darkchoco_triplanar_ssr_skills_v49',
  'darkchoco_surface_shadow_lod_v49',
  'darkchoco_atmosphere_wetness_boss_v49',
  'darkchoco_trails_shield_plume_v49',
  'darkchoco_lava_aniso_shockwave_v49',
  'darkchoco_locomotion_puddle_haze_v49',
  'darkchoco_painterly_bevel_fxaa_v49',
]);
const STAGE_ID_BY_MODULE = freeze({
  darkchoco_triplanar_ssr_skills_v49: 'triplanar',
  darkchoco_surface_shadow_lod_v49: 'surface',
  darkchoco_atmosphere_wetness_boss_v49: 'atmosphere',
  darkchoco_trails_shield_plume_v49: 'trails',
  darkchoco_lava_aniso_shockwave_v49: 'lava',
  darkchoco_locomotion_puddle_haze_v49: 'locomotion',
  darkchoco_painterly_bevel_fxaa_v49: 'postfx',
});

export function planPipelineExtension(input) {
  const s = snapshot(input === undefined ? {} : input, ['manifest', 'startOrder']);
  if (!s) return fail('input-shape');
  const manifest = s.manifest === undefined ? DARKCHOCO_V49_MANIFEST : s.manifest;
  if (!Array.isArray(manifest)) return fail('manifest-shape');
  const startOrder = s.startOrder === undefined ? 7 : s.startOrder;
  if (!Number.isInteger(startOrder) || startOrder < 1 || startOrder > 64) return fail('start-order-range');
  const byId = new Map();
  for (const entry of manifest) {
    const e = snapshot(entry, ['moduleId', 'factories', 'pipelineStage']);
    if (e && typeof e.moduleId === 'string') byId.set(e.moduleId, e);
  }
  const stages = [];
  let order = startOrder;
  for (const moduleId of EXTENSION_ORDER) {
    const e = byId.get(moduleId);
    if (!e || e.pipelineStage) continue;
    stages.push(freeze({
      id: STAGE_ID_BY_MODULE[moduleId],
      order: order++,
      moduleId,
      tiers: freeze({ desktop: true, mobile: true }),
      subsystems: freeze(e.factories.map((factory) => freeze({
        id: factory.replace(/^create/, '').replace(/V49$/, '').replace(/^[A-Z]/, (c) => c.toLowerCase()),
        factory, threeFirst: true, update: freeze({ method: 'update', args: freeze(['dt']) }), kind: 'system',
      }))),
      note: 'V49_STAGES 에 추가하거나 registerSystem 수동 등록 중 하나로 통일 필요',
    }));
  }
  return freeze({ ok: true, stageCount: stages.length, stages: freeze(stages) });
}

// ── 4. 모바일 예산 배분 계획 (정수 합계 정확히 일치) ────────────────
export function planMobileBudget(input) {
  const s = snapshot(input, ['subsystems', 'caps']);
  if (!s || !Array.isArray(s.subsystems) || s.subsystems.length === 0 || s.subsystems.length > 128) {
    return fail('subsystems-shape');
  }
  const capsIn = s.caps === undefined ? {} : snapshot(s.caps, ['textureBudgetMB', 'maxDrawCalls', 'maxTriangles']);
  if (!capsIn) return fail('caps-shape');
  const caps = {
    textureBudgetMB: capsIn.textureBudgetMB === undefined ? MOBILE_TIER_CAPS.textureBudgetMB : capsIn.textureBudgetMB,
    maxDrawCalls: capsIn.maxDrawCalls === undefined ? MOBILE_TIER_CAPS.maxDrawCalls : capsIn.maxDrawCalls,
    maxTriangles: capsIn.maxTriangles === undefined ? MOBILE_TIER_CAPS.maxTriangles : capsIn.maxTriangles,
  };
  for (const k of Object.keys(caps)) {
    if (!Number.isInteger(caps[k]) || caps[k] <= 0) return fail('caps-range');
  }
  const items = [];
  const seen = new Set();
  let totalWeight = 0;
  for (const raw of s.subsystems) {
    const e = snapshot(raw, ['id', 'weight']);
    if (!e || typeof e.id !== 'string' || !e.id) return fail('subsystem-id');
    if (seen.has(e.id)) return fail('subsystem-duplicate');
    seen.add(e.id);
    const weight = e.weight === undefined ? 1 : e.weight;
    if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) return fail('subsystem-weight');
    items.push({ id: e.id, weight });
    totalWeight += weight;
  }
  // 최대잔여법으로 정수 배분 — 합계가 상한과 정확히 일치한다.
  const allocate = (cap) => {
    const shares = items.map((it, idx) => {
      const exact = (cap * it.weight) / totalWeight;
      return { idx, base: Math.floor(exact), frac: exact - Math.floor(exact) };
    });
    let remain = cap - shares.reduce((a, x) => a + x.base, 0);
    shares.sort((a, b) => (b.frac - a.frac) || (a.idx - b.idx));
    const out = new Array(items.length).fill(0);
    for (const sh of shares) out[sh.idx] = sh.base;
    for (const sh of shares) { if (remain <= 0) break; out[sh.idx] += 1; remain -= 1; }
    return out;
  };
  const mb = allocate(caps.textureBudgetMB);
  const dc = allocate(caps.maxDrawCalls);
  const tri = allocate(caps.maxTriangles);
  const allocations = items.map((it, i) => freeze({
    id: it.id, weight: it.weight,
    textureBudgetMB: mb[i], maxDrawCalls: dc[i], maxTriangles: tri[i],
  }));
  return freeze({
    ok: true, caps: freeze(caps), allocations: freeze(allocations),
    totals: freeze({
      textureBudgetMB: mb.reduce((a, b) => a + b, 0),
      maxDrawCalls: dc.reduce((a, b) => a + b, 0),
      maxTriangles: tri.reduce((a, b) => a + b, 0),
    }),
  });
}

// ── 5. 매니페스트 diff (v4.9.12 이후 추적용) ────────────────────────
export function diffManifest(input) {
  const s = snapshot(input, ['before', 'after']);
  if (!s || !Array.isArray(s.before) || !Array.isArray(s.after)) return fail('manifest-shape');
  const mapOf = (list) => {
    const map = new Map();
    for (const entry of list) {
      const e = snapshot(entry, ['moduleId', 'version']);
      if (!e || typeof e.moduleId !== 'string') return null;
      map.set(e.moduleId, e.version);
    }
    return map;
  };
  const before = mapOf(s.before); const after = mapOf(s.after);
  if (!before || !after) return fail('manifest-entry-shape');
  const added = []; const removed = []; const versionChanged = [];
  for (const [id, version] of after) {
    if (!before.has(id)) added.push(id);
    else if (before.get(id) !== version) versionChanged.push(freeze({ id, from: before.get(id), to: version }));
  }
  for (const id of before.keys()) if (!after.has(id)) removed.push(id);
  added.sort(); removed.sort();
  versionChanged.sort((a, b) => (a.id < b.id ? -1 : 1));
  return freeze({ ok: true, added: freeze(added), removed: freeze(removed), versionChanged: freeze(versionChanged) });
}

// ── 6. 통합 체크리스트 생성 (감사 결과 기반) ────────────────────────
export function integrationChecklist(input) {
  const audit = auditManifest(input);
  if (!audit.ok) return audit;
  const items = [];
  const add = (gate, title, detail) => items.push(freeze({ order: items.length + 1, gate, title, detail }));
  if (audit.unregisteredModules.length > 0) {
    add('pipeline', '미등록 모듈 ' + audit.unregisteredModules.length + '개 파이프라인 편입',
      'planPipelineExtension 스테이지 스펙으로 V49_STAGES 확장 또는 registerSystem 통일');
  }
  add('contract', 'MODULE_VERSION 충돌 해소', '49.0.0 공유 모듈에 탄별 버전(49.1.0~49.6.0) 부여');
  add('contract', '숨은 import deps 표기', '#364 water_v47, #375 weather_v47 의존성을 BLOCK_META.deps 로 명시');
  add('contract', 'throw→{ok:false} 어댑터', '다크뮤즈 블록 경계에서 throw 를 fail-closed 반환으로 변환');
  add('qa', 'dispose 멱등·누수 0 재검증', '전 서브시스템 dispose 2회 호출 + 참조 해제 확인');
  add('qa', '결정론 재검증', '동일 시드·입력 2회 실행 출력 동일, Math.random 0');
  add('budget', '모바일 예산 배분 적용', 'planMobileBudget 으로 96MB/35 draw/65k tri 서브시스템별 상한 확정');
  add('review', '닷 검수', '모듈 QA 통과와 머지 승인은 별개 — 명시 승인 전 머지 금지');
  add('device', '실기기 검증', 'iPhone Safari 첫 로드·프레임·발열은 모듈 QA 로 대체 불가');
  return freeze({ ok: true, coveragePct: audit.coveragePct, items: freeze(items) });
}
