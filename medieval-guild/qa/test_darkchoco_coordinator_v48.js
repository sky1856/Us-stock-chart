// test_darkchoco_coordinator_v48.js — 《다크 솔트》 다크초코 3D 엔진 v4.8 「통합 프레임 오케스트레이터 · 프리로드 매니저」 Node 단위·계약 QA
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_coordinator_v48.js
//
//  · 프리로드 매니저: 진행률(0→100 단조·콜백) · 우선순위 큐(주인공/마을 → 던전/보스 백그라운드) · 중복 요청 1회 병합(dedup, 동일 Promise)
//    · 지수 백오프 재시도(250→500→…) · 폴백/실패 · 바이트 예산 LRU 언로드(활성 존·pinned 보호 · touch/setActiveZone) · 백그라운드 자가 회수
//    · 활성 존 초과 기록 · unloadZone · dispose 멱등 · 옵션 fail-closed
//  · 프레임 오케스트레이터: 고정 우선순위 순서(등록 순서 무관) · 히트스톱 animDt/cameraDt 정확 분배(전체/부분 동결 · combatFeel 반환 채택)
//    · 서브시스템별 ms 프로파일러(p95 선형 보간) · 디바이스 프로파일/예산 · p95 초과 자동 티어 다운스케일 훅 · 수동 setTier
//    · 씬 전환 disposeZone 일회성 핸들 정리(누수 0 · throw 격리 · 멱등) · 서브시스템 훅 · preload 활성 존 동기화 · dispose 멱등
import { readFileSync } from 'node:fs';
import M, {
  MODULE_ID, MODULE_VERSION,
  ZONE_IDS, ZONE_LABELS, SUBSYSTEM_NAMES, SUBSYSTEM_ORDER, SUBSYSTEM_SPECS, HITSTOP_MAX_MS,
  percentileOf, resolveHitstopFrame, mergeHitstopMs,
  ASSET_KINDS, ASSET_ZONES, ASSET_STATES, ZONE_DEFAULT_PRIORITY, PRELOAD_DEFAULTS,
  computeRetryBackoffMs, createAssetPreloadManager,
  QUALITY_TIERS, TIER_SETTINGS, DEVICE_BUDGETS, detectDeviceProfile, createEngineFrameLoop,
} from '../src/dungeon/darkchoco_coordinator_v48.js';

const SOURCE = readFileSync(new URL('../src/dungeon/darkchoco_coordinator_v48.js', import.meta.url), 'utf8');

let pass = 0;
let fail = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) pass += 1;
  else { fail += 1; failures.push(name); console.log('FAIL: ' + name + (detail !== undefined ? ' — ' + detail : '')); }
}
const near = (a, b, eps = 1e-9) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= eps;
function throws(fn, ctor, name) {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  check(name, err !== null && (!ctor || err instanceof ctor), err ? String(err) : 'no throw');
}
const flush = async (n = 12) => { for (let i = 0; i < n; i += 1) await Promise.resolve(); };
const MB = 1024 * 1024;

/* ════════════════════════════════════════════════════════════════════════════
   1. 모듈 계약 · 정적 상수 · 소스 규율
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 1. 모듈 계약');
check('MODULE_ID', MODULE_ID === 'darkchoco_coordinator_v48');
check('MODULE_VERSION', MODULE_VERSION === '48.0.0');
check('default export — createAssetPreloadManager', M && typeof M.createAssetPreloadManager === 'function');
check('default export — createEngineFrameLoop', M && typeof M.createEngineFrameLoop === 'function');
check('ZONE_IDS 4종', ZONE_IDS.length === 4 && ZONE_IDS.join(',') === 'village,field,catacomb,boss');
check('ZONE_LABELS 4종', ZONE_IDS.every((z) => typeof ZONE_LABELS[z] === 'string' && ZONE_LABELS[z].length > 0));
check('SUBSYSTEM_NAMES 6종(중복 0)', SUBSYSTEM_NAMES.length === 6 && new Set(SUBSYSTEM_NAMES).size === 6);
check('SUBSYSTEM_NAMES = render·combatFeel·spatialUI·particles·audio·actors',
  ['render', 'combatFeel', 'spatialUI', 'particles', 'audio', 'actors'].every((n) => SUBSYSTEM_NAMES.includes(n)));
check('SUBSYSTEM_ORDER 6종 전부', SUBSYSTEM_ORDER.length === 6 && SUBSYSTEM_NAMES.every((n) => SUBSYSTEM_ORDER.includes(n)));
check('SUBSYSTEM_ORDER = combatFeel → actors → particles → spatialUI → audio → render',
  SUBSYSTEM_ORDER.join(',') === 'combatFeel,actors,particles,spatialUI,audio,render');
let prioStrict = true;
for (let i = 1; i < SUBSYSTEM_ORDER.length; i += 1) {
  if (!(SUBSYSTEM_SPECS[SUBSYSTEM_ORDER[i - 1]].priority < SUBSYSTEM_SPECS[SUBSYSTEM_ORDER[i]].priority)) prioStrict = false;
}
check('고정 우선순위 엄격 오름차순', prioStrict);
check('dt 채널 매핑 — actors:animDt particles:particleDt spatialUI:hudDt audio:cameraDt render:cameraDt combatFeel:rawDt',
  SUBSYSTEM_SPECS.actors.dtChannel === 'animDt' && SUBSYSTEM_SPECS.particles.dtChannel === 'particleDt' &&
  SUBSYSTEM_SPECS.spatialUI.dtChannel === 'hudDt' && SUBSYSTEM_SPECS.audio.dtChannel === 'cameraDt' &&
  SUBSYSTEM_SPECS.render.dtChannel === 'cameraDt' && SUBSYSTEM_SPECS.combatFeel.dtChannel === 'rawDt');
check('HITSTOP_MAX_MS 1000', HITSTOP_MAX_MS === 1000);
check('ASSET_KINDS 3종', ASSET_KINDS.join(',') === 'pbr,glb,texture');
check('ASSET_ZONES 5종(core 포함)', ASSET_ZONES.join(',') === 'core,village,field,catacomb,boss');
check('우선순위 기본 core>village>field>catacomb>boss',
  ZONE_DEFAULT_PRIORITY.core > ZONE_DEFAULT_PRIORITY.village && ZONE_DEFAULT_PRIORITY.village > ZONE_DEFAULT_PRIORITY.field &&
  ZONE_DEFAULT_PRIORITY.field > ZONE_DEFAULT_PRIORITY.catacomb && ZONE_DEFAULT_PRIORITY.catacomb > ZONE_DEFAULT_PRIORITY.boss);
check('QUALITY_TIERS 4단', QUALITY_TIERS.join(',') === 'high,medium,low,minimal');
check('TIER_SETTINGS 4단 전부', QUALITY_TIERS.every((t) => TIER_SETTINGS[t] && TIER_SETTINGS[t].tier === QUALITY_TIERS.indexOf(t)));
check('TIER_SETTINGS — 단계 내려갈수록 dprScale·particleScale 단조 감소',
  TIER_SETTINGS.high.dprScale > TIER_SETTINGS.medium.dprScale && TIER_SETTINGS.medium.dprScale > TIER_SETTINGS.low.dprScale &&
  TIER_SETTINGS.low.dprScale > TIER_SETTINGS.minimal.dprScale &&
  TIER_SETTINGS.high.particleScale > TIER_SETTINGS.medium.particleScale &&
  TIER_SETTINGS.medium.particleScale > TIER_SETTINGS.low.particleScale &&
  TIER_SETTINGS.low.particleScale > TIER_SETTINGS.minimal.particleScale);
check('DEVICE_BUDGETS desktop 16.7 · mobile/ios 22.0',
  DEVICE_BUDGETS.desktop.p95BudgetMs === 16.7 && DEVICE_BUDGETS.mobile.p95BudgetMs === 22.0 && DEVICE_BUDGETS.ios.p95BudgetMs === 22.0);
check('소스 — import 없음', !/^\s*import\s/m.test(SOURCE));
check('소스 — Math.random( 없음', SOURCE.indexOf('Math.random(') === -1);
check('소스 — document./window. 없음', !/\bdocument\./.test(SOURCE) && !/\bwindow\./.test(SOURCE));
check('소스 — THREE 의존 없음', !/\bTHREE\b/.test(SOURCE.replace(/^\/\/.*$/gm, '')));

/* ════════════════════════════════════════════════════════════════════════════
   2. 순수 함수 — 히트스톱 분해 · 병합 · 백분위
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 2. 순수 함수');
{
  const a = resolveHitstopFrame(0, 1 / 60);
  check('resolveHitstopFrame — 잔여 0 → animScale 1', near(a.animScale, 1) && near(a.animDt, 1 / 60) && near(a.cameraDt, 1 / 60));
  check('resolveHitstopFrame — particleDt=animDt · hudDt=cameraDt=rawDt', near(a.particleDt, a.animDt) && near(a.hudDt, a.cameraDt) && near(a.cameraDt, 1 / 60));
  check('resolveHitstopFrame — 잔여 0 active false', a.active === false && a.remainingMs === 0 && a.frozenMs === 0);

  const b = resolveHitstopFrame(100, 0.04); // 40ms 프레임 → 40ms 동결, 60 남음
  check('resolveHitstopFrame — 전체 동결(40ms<100ms)', b.animScale === 0 && b.animDt === 0 && b.particleDt === 0);
  check('resolveHitstopFrame — cameraDt·hudDt 는 실경과 유지', near(b.cameraDt, 0.04) && near(b.hudDt, 0.04));
  check('resolveHitstopFrame — frozenMs 40 · remaining 60 · active', near(b.frozenMs, 40) && near(b.remainingMs, 60) && b.active === true);

  const c = resolveHitstopFrame(20, 0.04); // 프레임 도중 종료 → 부분 진행
  check('resolveHitstopFrame — 부분 동결 animScale 0.5', near(c.animScale, 0.5) && near(c.animDt, 0.02) && near(c.particleDt, 0.02));
  check('resolveHitstopFrame — 부분 동결 cameraDt 0.04 유지', near(c.cameraDt, 0.04) && near(c.hudDt, 0.04));
  check('resolveHitstopFrame — 부분 동결 remaining 0 · frozen 20', c.remainingMs === 0 && near(c.frozenMs, 20) && c.active === false);

  // 프레임률 무관 — 56ms 히트스톱 총 동결량 동일
  for (const hz of [30, 60, 120, 144]) {
    let rem = 56;
    let frozen = 0;
    let anim = 0;
    const dt = 1 / hz;
    for (let i = 0; i < hz; i += 1) {
      const o = resolveHitstopFrame(rem, dt);
      rem = o.remainingMs;
      frozen += o.frozenMs;
      anim += o.animDt;
    }
    check('프레임률 ' + hz + 'Hz — 총 동결 56ms · animDt 합 = 경과-동결',
      near(frozen, 56, 1e-6) && near(anim, 1 - 0.056, 1e-6) && rem === 0, 'frozen=' + frozen + ' anim=' + anim);
  }

  const bad = resolveHitstopFrame(NaN, -1);
  check('resolveHitstopFrame — 오염 입력 fail-closed', bad.animDt === 0 && bad.cameraDt === 0 && bad.animScale === 1 && bad.remainingMs === 0);
  const target = { x: 1 };
  const r = resolveHitstopFrame(10, 0.01, target);
  check('resolveHitstopFrame — target 버퍼 재사용(할당 0)', r === target && near(target.animScale, 0));

  check('mergeHitstopMs — max 병합', mergeHitstopMs(40, 20) === 40 && mergeHitstopMs(20, 40) === 40);
  check('mergeHitstopMs — 1000ms 상한', mergeHitstopMs(900, 5000) === 1000 && mergeHitstopMs(0, 2000) === 1000);
  check('mergeHitstopMs — 오염 입력 무시', mergeHitstopMs(NaN, 30) === 30 && mergeHitstopMs(40, NaN) === 40 && mergeHitstopMs(40, -5) === 40);

  const sorted = Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  check('percentileOf — p50 5.5', near(percentileOf(sorted, 10, 0.5), 5.5));
  check('percentileOf — p95 9.55', near(percentileOf(sorted, 10, 0.95), 9.55));
  check('percentileOf — n=0 → 0', percentileOf(sorted, 0, 0.95) === 0);

  check('computeRetryBackoffMs — 250·500·1000·2000·8000(상한)',
    computeRetryBackoffMs(1) === 250 && computeRetryBackoffMs(2) === 500 && computeRetryBackoffMs(3) === 1000 &&
    computeRetryBackoffMs(4) === 2000 && computeRetryBackoffMs(5) === 4000 && computeRetryBackoffMs(6) === 8000 && computeRetryBackoffMs(9) === 8000);
  check('computeRetryBackoffMs — 커스텀 인자', computeRetryBackoffMs(3, { retryBaseMs: 100, retryFactor: 3, retryMaxMs: 500 }) === 500);
}

/* ════════════════════════════════════════════════════════════════════════════
   3. 프리로드 & 메모리 예산 매니저
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 3. 프리로드 매니저');
const heroDesc = (bytes = 200) => ({ key: 'hero.pbr', kind: 'pbr', zone: 'core', bytes, label: '주인공 PBR' });
const villageDesc = (key, bytes = 300) => ({ key, kind: 'pbr', zone: 'village', bytes, label: key });
const fieldDesc = (key, bytes = 250) => ({ key, kind: 'texture', zone: 'field', bytes, label: key });

/* 3.1 옵션·디스크립터 fail-closed */
{
  throws(() => createAssetPreloadManager({ bogus: 1 }), TypeError, '매니저 옵션 — 알 수 없는 키 예외');
  throws(() => createAssetPreloadManager({ byteBudget: 0 }), RangeError, '매니저 옵션 — byteBudget 하한 미만 예외');
  throws(() => createAssetPreloadManager({ maxConcurrent: 0 }), RangeError, '매니저 옵션 — maxConcurrent 0 예외');
  throws(() => createAssetPreloadManager({ retryBaseMs: 500, retryMaxMs: 100 }), RangeError, '매니저 옵션 — retryMaxMs<retryBaseMs 예외');
  throws(() => createAssetPreloadManager({ loader: 'nope' }), TypeError, '매니저 옵션 — loader 비함수 예외');
  const m = createAssetPreloadManager();
  check('옵션 없이 생성 가능', m && m.config.byteBudget === PRELOAD_DEFAULTS.byteBudget && m.config.maxConcurrent === 4);
  throws(() => m.register(null), TypeError, 'register null 예외');
  throws(() => m.register({ key: '', kind: 'pbr', zone: 'village' }), TypeError, 'register 빈 key 예외');
  throws(() => m.register({ key: 'x', kind: 'obj', zone: 'village' }), TypeError, 'register 알 수 없는 kind 예외');
  throws(() => m.register({ key: 'x', kind: 'pbr', zone: 'moon' }), TypeError, 'register 알 수 없는 zone 예외');
  throws(() => m.register({ key: 'x', kind: 'pbr', zone: 'village', bytes: -1 }), RangeError, 'register 음수 bytes 예외');
  throws(() => m.register({ key: 'x', kind: 'pbr', zone: 'village', hack: true }), TypeError, 'register 알 수 없는 키 예외');
  throws(() => m.requestAll('nope'), TypeError, 'requestAll 비배열 예외');
  const e = m.register({ key: 'x', kind: 'pbr', zone: 'village' });
  check('기본 priority=zone 기본값 · pinned/required 기본', e.priority === 90 && e.pinned === false && e.required === true);
  const e2 = m.register({ key: 'boss.glb', kind: 'glb', zone: 'boss' });
  check('boss 기본 priority 20 · required false', e2.priority === 20 && e2.required === false);
  const eH = m.register(heroDesc());
  check('core 기본 pinned true · priority 100', eH.pinned === true && eH.priority === 100);
}

/* 3.2 우선순위 큐 · 동시성 · 진행률 0→100 */
{
  const loads = [];
  const resolvers = {};
  const progressEvents = [];
  const mgr = createAssetPreloadManager({
    maxConcurrent: 2,
    byteBudget: 100 * MB,
    loader: (asset, meta) => new Promise((resolve) => {
      loads.push(asset.key + '#' + meta.attempt);
      resolvers[asset.key] = resolve;
    }),
    onProgress: (p, snap) => progressEvents.push({ p, loaded: snap.loaded }),
  });
  // 등록은 일부러 낮은 우선순위(보스) → 높은 우선순위(주인공) 역순으로
  mgr.register({ key: 'boss.azgorath.glb', kind: 'glb', zone: 'boss', bytes: 1000 });
  mgr.register({ key: 'catacomb.wall.pbr', kind: 'pbr', zone: 'catacomb', bytes: 1000 });
  mgr.register(fieldDesc('field.rock.pbr', 1000));
  mgr.register(fieldDesc('field.grass.tex', 1000));
  mgr.register(villageDesc('village.house.pbr', 1000));
  mgr.register(heroDesc(1000));
  check('등록 직후 progress 0 콜백', progressEvents.length === 1 && progressEvents[0].p === 0);

  mgr.tick(0);
  check('tick(0) — maxConcurrent 2 · 주인공·마을 먼저', loads.join(',') === 'hero.pbr#1,village.house.pbr#1', loads.join(','));
  check('보스·카타콤은 아직 대기(백그라운드 프리패치)', mgr.getEntry('boss.azgorath.glb').state === 'queued' && mgr.getEntry('catacomb.wall.pbr').state === 'queued');

  resolvers['hero.pbr']({ bytes: 1000 });
  await flush();
  mgr.tick(10);
  check('주인공 완료 → 다음 우선순위 field.rock(먼저 등록된 field 자산) 시작', loads[2] === 'field.rock.pbr#1', loads.join(','));
  resolvers['village.house.pbr']({ bytes: 1000 });
  await flush();
  mgr.tick(20);
  check('마을 완료 → 동일 우선순위 FIFO 로 field.grass 시작', loads[3] === 'field.grass.tex#1', loads.join(','));
  resolvers['field.rock.pbr']({ bytes: 1000 });
  await flush();
  mgr.tick(30);
  check('field 완료 → catacomb 시작(보스보다 우선)', loads[4] === 'catacomb.wall.pbr#1', loads.join(','));
  resolvers['field.grass.tex']({ bytes: 1000 });
  await flush();
  mgr.tick(40);
  check('마지막에 보스 프리패치 시작', loads[5] === 'boss.azgorath.glb#1', loads.join(','));
  resolvers['catacomb.wall.pbr']({ bytes: 1000 });
  await flush();
  check('6개 중 5개 완료 시점 progress 83(내림)', mgr.progress === 83, String(mgr.progress));
  resolvers['boss.azgorath.glb']({ bytes: 1000 });
  await flush();

  const snap = mgr.snapshot();
  check('전체 완료 — progress 100 · loaded 6 · queued 0', snap.progress === 100 && snap.loaded === 6 && snap.queued === 0 && snap.loaderCalls === 6);
  check('진행률 콜백 단조 비감소', progressEvents.every((ev, i) => i === 0 || ev.p >= progressEvents[i - 1].p));
  check('진행률 콜백 첫 0 · 마지막 100', progressEvents[0].p === 0 && progressEvents[progressEvents.length - 1].p === 100);
  check('진행률 콜백 중복 없음(연속 동일값 0)', progressEvents.every((ev, i) => i === 0 || ev.p !== progressEvents[i - 1].p));
}

/* 3.3 중복 요청 병합(dedup) — 1회만 로드 · 같은 Promise */
{
  let calls = 0;
  const attempts = [];
  const mgr = createAssetPreloadManager({
    loader: (asset, meta) => { calls += 1; attempts.push(asset.key + '#' + meta.attempt); return Promise.resolve({ bytes: 777, marker: asset.key }); },
  });
  const a = { key: 'hero.pbr', kind: 'pbr', zone: 'core', bytes: 500 };
  const aDup = { key: 'hero.pbr', kind: 'pbr', zone: 'core', bytes: 999, label: '다른 설명' };
  const h1 = mgr.request(a);
  const h2 = mgr.request(aDup);
  const h3 = mgr.request(a);
  check('dedup — 같은 key 세 요청이 같은 Promise 객체', h1.promise === h2.promise && h2.promise === h3.promise);
  check('dedup — 등록은 1건 · dedupHits 2', mgr.snapshot().total === 1 && mgr.snapshot().dedupHits === 2);
  mgr.tick(0);
  await flush();
  check('dedup — loader 정확히 1회', calls === 1 && attempts.join(',') === 'hero.pbr#1');
  const h4 = mgr.request(a);
  check('적재 후 재요청도 dedup(loader 추가 0 · 상태 loaded)', calls === 1 && mgr.snapshot().dedupHits === 3 && h4.state === 'loaded' && h1.promise === h4.promise);
  const res = await h1.promise;
  check('Promise 결과 — key/status/value(실제 bytes 반영 777)', res.key === 'hero.pbr' && res.status === 'loaded' && res.value.marker === 'hero.pbr' && res.degraded === false);
  check('실제 bytes — loader 보고값 777 우선', mgr.getEntry('hero.pbr').bytes === 777 && mgr.loadedBytes === 777);

  let c2 = 0;
  const mgr2 = createAssetPreloadManager({ loader: () => { c2 += 1; return Promise.resolve({ bytes: 1 }); } });
  mgr2.requestAll([heroDesc(1), villageDesc('v', 1), heroDesc(1), fieldDesc('f', 1), villageDesc('v', 1)]);
  mgr2.tick(0);
  await flush();
  check('requestAll 중복 포함 → 고유 3개만 1회씩', c2 === 3 && mgr2.snapshot().dedupHits === 2);
}

/* 3.4 실패 → 지수 백오프 재시도 → 성공 */
{
  let calls = 0;
  const seenAttempts = [];
  const errors = [];
  const mgr = createAssetPreloadManager({
    maxConcurrent: 1, maxRetries: 3, retryBaseMs: 250, retryFactor: 2, retryMaxMs: 8000,
    loader: (asset, meta) => {
      calls += 1;
      seenAttempts.push(meta.attempt);
      if (calls <= 2) return Promise.reject(new Error('net-' + calls));
      return Promise.resolve({ bytes: 500, ok: true });
    },
    onError: (err, info) => errors.push(info.attempt + ':' + info.willRetry + ':' + info.state),
  });
  const h = mgr.request(heroDesc(500));
  mgr.tick(1000);
  await flush();
  let e = mgr.getEntry('hero.pbr');
  check('1차 실패 → retry-wait · backoff 250 · nextAttemptAt 1250', e.state === 'retry-wait' && e.backoffMs === 250 && e.nextAttemptAt === 1250 && e.attempts === 1);
  check('실패 직후 재시도 전(시계 1200)', (mgr.tick(1200), await flush(), calls === 1));
  mgr.tick(1250);
  await flush();
  e = mgr.getEntry('hero.pbr');
  check('2차 시도(failureNo=2) → backoff 500 · next 1750', calls === 2 && e.state === 'retry-wait' && e.backoffMs === 500 && e.nextAttemptAt === 1750);
  mgr.tick(1749);
  await flush();
  check('1749ms — 아직 재시도 안 함', calls === 2);
  mgr.tick(1750);
  await flush();
  e = mgr.getEntry('hero.pbr');
  check('3차 시도 성공 — loaded · attempts 3', calls === 3 && e.state === 'loaded' && e.attempts === 3 && mgr.snapshot().retryScheduled === 2 && mgr.snapshot().retryAttempts === 2);
  check('loader 호출 순번 attempt 1,2,3', seenAttempts.join(',') === '1,2,3');
  check('onError — 재시도 2건(willRetry true)', errors.length === 2 && errors[0] === '1:true:retry-wait' && errors[1] === '2:true:retry-wait');
  check('재시도 성공 후 progress 100', mgr.progress === 100);
  const res = await h.promise;
  check('재시도 후 Promise loaded', res.status === 'loaded' && res.value.ok === true);
}

/* 3.5 재시도 소진 → 폴백 / 실패 */
{
  let calls = 0;
  let fbCalls = 0;
  const mgr = createAssetPreloadManager({
    maxConcurrent: 1, maxRetries: 2, retryBaseMs: 10, retryFactor: 2, retryMaxMs: 100,
    loader: () => { calls += 1; return Promise.reject(new Error('404:' + calls)); },
    fallback: (asset) => { fbCalls += 1; return { bytes: 0, placeholderFor: asset.key, procedural: true }; },
  });
  const h = mgr.request({ key: 'boss.azgorath.glb', kind: 'glb', zone: 'boss', bytes: 1000 });
  mgr.tick(0); await flush();       // 1차 실패 → wait 10 (next 10)
  mgr.tick(10); await flush();      // 2차 실패 → wait 20 (next 30)
  check('2회 실패 후 아직 폴백 전(재시도 남음)', fbCalls === 0 && mgr.getEntry('boss.azgorath.glb').state === 'retry-wait');
  mgr.tick(30); await flush();      // 3차 실패 → 재시도 소진(maxRetries 2) → 폴백
  const e = mgr.getEntry('boss.azgorath.glb');
  check('loader 총 3회(1+maxRetries) · 폴백 1회', calls === 3 && fbCalls === 1);
  check('폴백 상태 — state fallback · degraded · value 절차적 플레이스홀더', e.state === 'fallback' && e.degraded === true && e.value.placeholderFor === 'boss.azgorath.glb' && e.value.procedural === true);
  check('폴백 카운터 · 진행률 100', mgr.snapshot().fallbacks === 1 && mgr.snapshot().failures === 0 && mgr.progress === 100);
  const res = await h.promise;
  check('폴백 Promise — status fallback · degraded true', res.status === 'fallback' && res.degraded === true && res.value.procedural === true);

  // 폴백 없음 → failed
  let callsB = 0;
  const mgrB = createAssetPreloadManager({ maxConcurrent: 1, maxRetries: 1, retryBaseMs: 5, loader: () => { callsB += 1; return Promise.reject(new Error('dead')); } });
  const hB = mgrB.request(fieldDesc('field.rock.pbr', 100));
  mgrB.tick(0); await flush();
  mgrB.tick(5); await flush();
  const eB = mgrB.getEntry('field.rock.pbr');
  check('폴백 없음 — 재시도 1회 후 failed · failures 1', callsB === 2 && eB.state === 'failed' && eB.degraded === true && mgrB.snapshot().failures === 1);
  check('실패도 진행률 100 으로 종료', mgrB.progress === 100);
  const resB = await hB.promise;
  check('failed Promise — rejects 아님 · status failed · error 문자열', resB.status === 'failed' && resB.degraded === true && /dead/.test(resB.error || ''));

  // 폴백이 undefined → failed · 폴백이 throw → failed
  let callsC = 0;
  const mgrC = createAssetPreloadManager({ maxConcurrent: 1, maxRetries: 0, loader: () => { callsC += 1; return Promise.reject(new Error('x')); }, fallback: () => undefined });
  const hC = mgrC.request(fieldDesc('f2', 10));
  mgrC.tick(0); await flush();
  check('maxRetries 0 → 즉시 폴백 → undefined → failed', callsC === 1 && mgrC.getEntry('f2').state === 'failed');
  await hC.promise;
  const mgrD = createAssetPreloadManager({ maxConcurrent: 1, maxRetries: 0, loader: () => Promise.reject(new Error('x')), fallback: () => { throw new Error('fb-boom'); } });
  mgrD.request(fieldDesc('f3', 10));
  mgrD.tick(0); await flush();
  check('폴백 throw → failed(예외 전파 없음)', mgrD.getEntry('f3').state === 'failed' && mgrD.snapshot().failures === 1);
}

/* 3.6 바이트 예산 · LRU 언로드 */
{
  const disposed = [];
  const evicted = [];
  const loader = (asset) => Promise.resolve({
    bytes: asset.bytes,
    id: asset.key,
    dispose() { disposed.push(asset.key); },
  });
  // 6.2 기본 LRU: 예산 1000 · 활성 village · 해제 순서 = 오래 안 쓴 순
  const mgr = createAssetPreloadManager({ byteBudget: 1000, maxConcurrent: 8, loader, onEvict: (ev) => evicted.push(ev.key + ':' + ev.reason + ':' + ev.bytes) });
  mgr.setActiveZone('village');
  mgr.request(heroDesc(200));
  mgr.request(villageDesc('village.house.pbr', 300));
  mgr.request(fieldDesc('field.rock.pbr', 250));
  mgr.request(fieldDesc('field.grass.tex', 250));
  mgr.request({ key: 'catacomb.wall.pbr', kind: 'pbr', zone: 'catacomb', bytes: 200 });
  mgr.request({ key: 'boss.azgorath.glb', kind: 'glb', zone: 'boss', bytes: 150 });
  mgr.tick(0);
  await flush();
  check('LRU — 총 1350 > 1000 → 2건 회수 후 850 유지', mgr.loadedBytes === 850 && mgr.snapshot().evictions === 2, 'loadedBytes=' + mgr.loadedBytes);
  check('LRU — 가장 오래된 field.rock → field.grass 순 회수', disposed.join(',') === 'field.rock.pbr,field.grass.tex', disposed.join(','));
  check('LRU — 활성 존(village)·pinned(core) 보호', mgr.getEntry('village.house.pbr').state === 'loaded' && mgr.getEntry('hero.pbr').state === 'loaded' && mgr.getEntry('hero.pbr').value.id === 'hero.pbr');
  check('LRU — 회수된 항목 state evicted · value 참조 해제', mgr.getEntry('field.rock.pbr').state === 'evicted' && mgr.getEntry('field.rock.pbr').value === undefined && mgr.getEntry('field.grass.tex').state === 'evicted');
  check('LRU — evictReason lru', mgr.getEntry('field.rock.pbr').evictReason === 'lru' && mgr.getEntry('field.grass.tex').evictReason === 'lru');
  check('LRU — onEvict 통지(2건 · lru)', evicted.length === 2 && evicted[0].startsWith('field.rock.pbr:lru:250'));
  check('LRU — unload 정확히 1회씩(중복 dispose 0)', disposed.filter((x) => x === 'field.rock.pbr').length === 1 && disposed.filter((x) => x === 'field.grass.tex').length === 1);

  // 6.3 touch() LRU 갱신
  const disposed2 = [];
  const mgr2 = createAssetPreloadManager({
    byteBudget: 500, maxConcurrent: 8,
    loader: (asset) => Promise.resolve({ bytes: asset.bytes, id: asset.key, dispose() { disposed2.push(asset.key); } }),
  });
  mgr2.setActiveZone('village');
  mgr2.request(heroDesc(100));
  mgr2.request(villageDesc('village.a', 100));
  mgr2.request({ key: 'catacomb.a', kind: 'pbr', zone: 'catacomb', bytes: 100 });
  mgr2.request({ key: 'catacomb.b', kind: 'pbr', zone: 'catacomb', bytes: 100 });
  mgr2.tick(0);
  await flush();
  check('touch 전 — 400 적재', mgr2.loadedBytes === 400);
  check('touch(catacomb.a) 성공', mgr2.touch('catacomb.a') === true);
  check('touch — 미등록/대기 key false', mgr2.touch('nope') === false);
  mgr2.request({ key: 'boss.a', kind: 'glb', zone: 'boss', bytes: 150 });
  mgr2.tick(10);
  await flush();
  check('touch 갱신 — LRU 는 catacomb.b 회수(catacomb.a 유지)', mgr2.getEntry('catacomb.b').state === 'evicted' && mgr2.getEntry('catacomb.a').state === 'loaded' && disposed2.join(',') === 'catacomb.b', disposed2.join(','));
  check('touch 갱신 — 450 ≤ 500', mgr2.loadedBytes === 450);

  // 6.4 setActiveZone() — 활성 존의 자산은 최근 사용으로 갱신 · 보호
  // budget 550: hero 100 + village.a 100 + catacomb.a 150 + catacomb.b 150 = 500; 활성 catacomb → catacomb 자산 touch → 새 boss 100 적재 시 회수 대상은 village.a
  const disposed3 = [];
  const mgr3 = createAssetPreloadManager({
    byteBudget: 550, maxConcurrent: 8,
    loader: (asset) => Promise.resolve({ bytes: asset.bytes, id: asset.key, dispose() { disposed3.push(asset.key); } }),
  });
  mgr3.setActiveZone('village');
  mgr3.request(heroDesc(100));
  mgr3.request(villageDesc('village.a', 100));
  mgr3.request({ key: 'catacomb.a', kind: 'pbr', zone: 'catacomb', bytes: 150 });
  mgr3.request({ key: 'catacomb.b', kind: 'pbr', zone: 'catacomb', bytes: 150 });
  mgr3.tick(0);
  await flush();
  check('setActiveZone 전 — 500 적재', mgr3.loadedBytes === 500 && disposed3.length === 0);
  const touched = mgr3.setActiveZone('catacomb');
  check('setActiveZone(catacomb) — 해당 존 적재 2건 touch', touched === 2 && mgr3.activeZone === 'catacomb');
  mgr3.request({ key: 'boss.a', kind: 'glb', zone: 'boss', bytes: 100 });
  mgr3.tick(10);
  await flush();
  check('setActiveZone(catacomb) — 비활성 village.a 회수 · catacomb·core 보호', mgr3.getEntry('village.a').state === 'evicted' && mgr3.getEntry('catacomb.a').state === 'loaded' && mgr3.getEntry('catacomb.b').state === 'loaded' && disposed3.join(',') === 'village.a');
  check('setActiveZone — 500 ≤ 550 (회수 후)', mgr3.loadedBytes === 500);

  // 6.5 백그라운드 프리패치 자가 회수(상한 초과 · 비활성 존)
  const disposed4 = [];
  const mgr4 = createAssetPreloadManager({
    byteBudget: 400, maxConcurrent: 8,
    loader: (asset) => Promise.resolve({ bytes: asset.bytes, id: asset.key, dispose() { disposed4.push(asset.key); } }),
  });
  mgr4.setActiveZone('village');
  mgr4.request(heroDesc(100));                 // pinned 100
  mgr4.request(villageDesc('village.a', 300)); // 활성 300 → 400 (딱 예산)
  mgr4.request({ key: 'boss.prefetch', kind: 'glb', zone: 'boss', bytes: 150 });
  mgr4.tick(0);
  await flush();
  check('자가 회수 — 예산 초과 없는 백그라운드 프리패치는 스스로 내려감', mgr4.getEntry('boss.prefetch').state === 'evicted' && mgr4.getEntry('boss.prefetch').evictReason === 'self' && mgr4.snapshot().selfEvictions === 1, 'state=' + mgr4.getEntry('boss.prefetch').state);
  check('자가 회수 — loadedBytes 400 유지 · dispose 1회', mgr4.loadedBytes === 400 && disposed4.join(',') === 'boss.prefetch');
  const resPrefetch = mgr4.getEntry('boss.prefetch').promise ? await mgr4.getEntry('boss.prefetch').promise : null;
  check('자가 회수 — Promise 는 status evicted · degraded', resPrefetch && resPrefetch.status === 'evicted' && resPrefetch.degraded === true);

  // 6.6 활성 존만으로 상한 초과 — 쫓아낼 수 없음 → budgetOverflows 기록 · 유지
  const mgr5 = createAssetPreloadManager({ byteBudget: 400, maxConcurrent: 8, loader });
  mgr5.setActiveZone('village');
  mgr5.request(villageDesc('village.a', 300));
  mgr5.request(villageDesc('village.b', 200));
  mgr5.tick(0);
  await flush();
  check('활성 존 초과 — 예산 400<500 · 둘 다 loaded · budgetOverflows 1', mgr5.getEntry('village.a').state === 'loaded' && mgr5.getEntry('village.b').state === 'loaded' && mgr5.snapshot().budgetOverflows === 1 && mgr5.snapshot().evictions === 0);
  check('활성 존 초과 — loadedBytes 500', mgr5.loadedBytes === 500);
}

/* 3.7 자산 unload 체인 — asset.unload > value.dispose > onUnload · throw 격리 */
{
  const log = [];
  const mgr = createAssetPreloadManager({
    byteBudget: 300, maxConcurrent: 8,
    loader: (asset) => Promise.resolve(asset.key === 'u1' ? { bytes: 20 } : { bytes: 250 }),
  });
  mgr.setActiveZone('village');
  mgr.request({ key: 'u1', kind: 'pbr', zone: 'field', bytes: 250, unload: (v, a) => log.push('assetUnload:' + a.key) });
  mgr.request({ key: 'v2', kind: 'texture', zone: 'field', bytes: 250, unload: (v) => { log.push('v2'); throw new Error('unload-boom'); } });
  mgr.request(villageDesc('village.a', 250));
  mgr.tick(0);
  await flush();
  // village.a 250 + u1 250 → 500 > 300: 후보 u1(먼저) → 회수. v2 → 500 > 300: 후보 v2 회수(throw)
  check('unload 체인 — asset.unload 호출(키 전달)', log.includes('assetUnload:u1'));
  check('unload throw 격리 — unloadErrors 1 · 이후에도 정상', mgr.snapshot().unloadErrors === 1 && mgr.getEntry('v2').state === 'evicted');
  check('unload 후에도 loadedBytes ≤ 예산', mgr.loadedBytes <= 300);

  // value.dispose 경로 + 전역 onUnload 경로
  const log2 = [];
  const mgr2 = createAssetPreloadManager({
    byteBudget: 100, maxConcurrent: 8,
    loader: (asset) => Promise.resolve(asset.key === 'withDispose' ? { bytes: 80, dispose() { log2.push('valueDispose'); } } : { bytes: 80 }),
    onUnload: (v, a) => log2.push('onUnload:' + a.key),
  });
  mgr2.setActiveZone('village');
  mgr2.request(villageDesc('village.a', 80));
  mgr2.request({ key: 'withDispose', kind: 'pbr', zone: 'field', bytes: 80 });
  mgr2.request({ key: 'plain', kind: 'pbr', zone: 'field', bytes: 80 });
  mgr2.tick(0);
  await flush();
  check('value.dispose 경로 우선', log2.includes('valueDispose'));
  check('전역 onUnload 경로(dispose 없음)', log2.includes('onUnload:plain'), log2.join(','));
}

/* 3.8 unloadZone · dispose 멱등 · 대기 Promise 종료 */
{
  const disposed = [];
  const resolver = {};
  const mgr = createAssetPreloadManager({
    byteBudget: 10000, maxConcurrent: 1,
    loader: (asset) => new Promise((resolve) => { resolver[asset.key] = resolve; }),
  });
  mgr.setActiveZone('village');
  const hv = mgr.request(villageDesc('village.a', 100));
  mgr.tick(0);
  await flush();
  resolver['village.a']({ bytes: 100, dispose() { disposed.push('village.a'); } });
  await flush();
  check('unloadZone 전 loaded', mgr.getEntry('village.a').state === 'loaded');
  const n = mgr.unloadZone('village');
  check('unloadZone — 1건 회수 · dispose 1회 · zoneUnloads 1', n === 1 && disposed.join(',') === 'village.a' && mgr.snapshot().zoneUnloads === 1 && mgr.getEntry('village.a').state === 'evicted');
  check('unloadZone 재호출 0건(멱등)', mgr.unloadZone('village') === 0 && disposed.length === 1);
  throws(() => mgr.unloadZone('moon'), TypeError, 'unloadZone 알 수 없는 zone 예외');
  throws(() => mgr.setActiveZone('moon'), TypeError, 'setActiveZone 알 수 없는 zone 예외');

  // dispose — 적재 자산 정리 + 대기 중 Promise 종료 + 멱등
  const disposed2 = [];
  const resolver2 = {};
  const mgr2 = createAssetPreloadManager({
    byteBudget: 10000, maxConcurrent: 1,
    loader: (asset) => new Promise((resolve) => { resolver2[asset.key] = resolve; }),
  });
  const h1 = mgr2.request(villageDesc('village.a', 100));
  const h2 = mgr2.request(villageDesc('village.b', 100));
  mgr2.tick(0);
  await flush();
  resolver2['village.a']({ bytes: 100, dispose() { disposed2.push('village.a'); } });
  await flush();
  const d1 = mgr2.dispose();
  check('dispose — 적재 1건 정리 · unloaded 1', d1.disposed === true && d1.alreadyDisposed === false && d1.unloaded === 1 && disposed2.join(',') === 'village.a');
  const r2 = await h2.promise;
  check('dispose — 대기 중 Promise status disposed · 적재 항목은 회수 상태', r2.status === 'disposed' && mgr2.getEntry('village.a').state === 'evicted');
  const d2 = mgr2.dispose();
  check('dispose 멱등 — 두 번째 alreadyDisposed · 중복 dispose 0', d2.alreadyDisposed === true && disposed2.length === 1);
  throws(() => mgr2.register(villageDesc('village.c', 10)), Error, 'dispose 후 register 예외');
  throws(() => mgr2.request(villageDesc('village.c', 10)), Error, 'dispose 후 request 예외');
}

/* 3.9 회귀(Dot #352) — 회수 뒤 재요청 새 로드 세대 · 로딩 중 dispose 뒤늦은 성공 정리 */
{
  // ① 자산 로드 → unloadZone('field') → 같은 키 재요청: 새 Promise·새 로드 세대(폐기된 원래 객체 재사용 0)
  let calls = 0;
  const disposed = [];
  const resolver = {};
  const mgr = createAssetPreloadManager({
    byteBudget: 10000, maxConcurrent: 4,
    loader: (asset) => { calls += 1; return new Promise((resolve) => { resolver[asset.key] = resolve; }); },
  });
  mgr.setActiveZone('village');
  const desc = fieldDesc('field.rock.pbr', 250);
  const h1 = mgr.request(desc);
  mgr.tick(0);
  await flush();
  const v1 = { bytes: 250, id: 'field.rock.v1', dispose() { disposed.push('field.rock.v1'); } };
  resolver['field.rock.pbr'](v1);
  await flush();
  const r1 = await h1.promise;
  check('회수 전 — loaded · v1 반환 · dispose 0', r1.status === 'loaded' && r1.value === v1 && mgr.getEntry('field.rock.pbr').state === 'loaded' && disposed.length === 0);
  const unloaded = mgr.unloadZone('field');
  check('unloadZone(field) — 1건 회수 · v1 dispose 1회 · evicted', unloaded === 1 && disposed.join(',') === 'field.rock.v1' && mgr.getEntry('field.rock.pbr').state === 'evicted' && mgr.loadedBytes === 0);
  check('회수 후 — 매니저가 기존 Promise/값 참조 해제(누수 0)', mgr.getEntry('field.rock.pbr').value === undefined && mgr.getEntry('field.rock.pbr').promise === null);
  const h2 = mgr.request(desc);
  check('회수 뒤 재요청 — 새 핸들 · 새 Promise(기존 Promise 재사용 0) · state queued · dedup 아님',
    h2 !== h1 && h1.promise !== h2.promise && h2.state === 'queued' && mgr.getEntry('field.rock.pbr').state === 'queued' && mgr.snapshot().dedupHits === 0);
  mgr.tick(10);
  await flush();
  check('회수 뒤 재요청 — loader 다시 호출(2회) · loading', calls === 2 && mgr.getEntry('field.rock.pbr').state === 'loading');
  const h2dup = mgr.request(desc);
  check('로딩 중 같은 키 dedup 유지 — 같은 Promise · dedupHits 1', h2dup.promise === h2.promise && mgr.snapshot().dedupHits === 1 && calls === 2);
  const v2 = { bytes: 250, id: 'field.rock.v2', dispose() { disposed.push('field.rock.v2'); } };
  resolver['field.rock.pbr'](v2);
  await flush();
  const r2 = await h2.promise;
  check('재요청 결과 — status loaded · 새 객체 v2(폐기된 v1 아님) · v1 dispose 는 1회만',
    r2.status === 'loaded' && r2.value === v2 && r2.value !== v1 && mgr.getEntry('field.rock.pbr').value === v2 && disposed.join(',') === 'field.rock.v1');
  check('재요청 후 — 적재 1건 · evicted 0 · loadedBytes 250 · progress 100',
    mgr.snapshot().loaded === 1 && mgr.snapshot().evicted === 0 && mgr.loadedBytes === 250 && mgr.progress === 100);
  check('이전 세대 핸들 — 새 세대 상태/값을 물려받지 않는다(evicted · value undefined)', h1.state === 'evicted' && h1.value === undefined);

  // ② LRU 회수 뒤에도 같은 규칙
  let lruCalls = 0;
  const lruDisposed = [];
  const lruResolvers = {};
  const mgrLru = createAssetPreloadManager({
    byteBudget: 400, maxConcurrent: 4,
    loader: (asset) => { lruCalls += 1; return new Promise((resolve) => { lruResolvers[asset.key] = resolve; }); },
  });
  mgrLru.setActiveZone('village');
  mgrLru.request(heroDesc(100));
  mgrLru.request(villageDesc('village.a', 100));
  mgrLru.request(fieldDesc('field.rock.pbr', 150));
  mgrLru.tick(0);
  await flush();
  lruResolvers['hero.pbr']({ bytes: 100 });
  lruResolvers['village.a']({ bytes: 100 });
  lruResolvers['field.rock.pbr']({ bytes: 150, id: 'rock-old', dispose() { lruDisposed.push('rock-old'); } });
  await flush();
  check('LRU 전 — 350 적재', mgrLru.loadedBytes === 350 && mgrLru.getEntry('field.rock.pbr').state === 'loaded');
  mgrLru.request(fieldDesc('field.grass.tex', 150));
  mgrLru.tick(10);
  await flush();
  lruResolvers['field.grass.tex']({ bytes: 150 });
  await flush();
  check('LRU 회수 — field.rock evicted · dispose 1회 · 매니저 promise/value 참조 null',
    mgrLru.getEntry('field.rock.pbr').state === 'evicted' && lruDisposed.join(',') === 'rock-old' &&
    mgrLru.getEntry('field.rock.pbr').value === undefined && mgrLru.getEntry('field.rock.pbr').promise === null && mgrLru.snapshot().evictions === 1);
  const hl = mgrLru.request(fieldDesc('field.rock.pbr', 150));
  check('LRU 회수 뒤 재요청 — 새 Promise · queued(dedup 아님)', hl.promise !== null && hl.state === 'queued' && mgrLru.getEntry('field.rock.pbr').state === 'queued');
  mgrLru.tick(20);
  await flush();
  lruResolvers['field.rock.pbr']({ bytes: 150, id: 'rock-new' });
  await flush();
  const rl = await hl.promise;
  check('LRU 회수 뒤 재요청 — loader 5회 · 새 객체 rock-new 로드', lruCalls === 5 && rl.status === 'loaded' && rl.value.id === 'rock-new' && mgrLru.getEntry('field.rock.pbr').value.id === 'rock-new');

  // ③ 실패(failed) 뒤 재요청도 새 세대(dedup 은 대기/로딩/유효 자산에만)
  let failCalls = 0;
  const mgrF = createAssetPreloadManager({
    maxConcurrent: 1, maxRetries: 0,
    loader: () => { failCalls += 1; return failCalls === 1 ? Promise.reject(new Error('net')) : Promise.resolve({ bytes: 50, id: 'retry-ok' }); },
  });
  const hf1 = mgrF.request(fieldDesc('field.fail.tex', 50));
  mgrF.tick(0);
  await flush();
  const rf1 = await hf1.promise;
  check('실패 자산 — failed · Promise status failed', rf1.status === 'failed' && mgrF.getEntry('field.fail.tex').state === 'failed');
  const hf2 = mgrF.request(fieldDesc('field.fail.tex', 50));
  check('실패 뒤 재요청 — 새 Promise · queued(dedup 아님) · dedupHits 0', hf2.promise !== hf1.promise && hf2.state === 'queued' && mgrF.snapshot().dedupHits === 0);
  mgrF.tick(10);
  await flush();
  const rf2 = await hf2.promise;
  check('실패 뒤 재요청 — 새 세대로 재시도 성공(loader 2회)', failCalls === 2 && rf2.status === 'loaded' && rf2.value.id === 'retry-ok' && mgrF.getEntry('field.fail.tex').state === 'loaded');

  // ④ 비동기 로딩 중 dispose() → loader 가 뒤늦게 성공: 호출자 Promise 는 disposed, 자산은 정리 경로로 1회
  const lateLog = [];
  const lateResolvers = {};
  const mgrLate = createAssetPreloadManager({
    byteBudget: 10000, maxConcurrent: 4,
    loader: (asset) => new Promise((resolve) => { lateResolvers[asset.key] = resolve; }),
    onUnload: (v, a) => lateLog.push('onUnload:' + a.key),
  });
  const hA = mgrLate.request(fieldDesc('field.late.tex', 100));
  const hB = mgrLate.request({ key: 'field.late.hook', kind: 'pbr', zone: 'field', bytes: 100, unload: (v, a) => lateLog.push('assetUnload:' + a.key) });
  const hC = mgrLate.request(fieldDesc('field.late.plain', 100));
  mgrLate.tick(0);
  await flush();
  check('로딩 중 — 3건 loading', mgrLate.snapshot().loading === 3 && Object.keys(lateResolvers).length === 3);
  const dl = mgrLate.dispose();
  check('로딩 중 dispose() — 적재 0건 · disposed', dl.disposed === true && dl.alreadyDisposed === false && dl.unloaded === 0);
  const [ra, rb, rc] = await Promise.all([hA.promise, hB.promise, hC.promise]);
  check('dispose 직후 호출자 Promise — status disposed · value null', [ra, rb, rc].every((r) => r.status === 'disposed' && r.value === null && r.degraded === true));
  check('뒤늦은 성공 전 — 정리 호출 0', lateLog.length === 0);
  lateResolvers['field.late.tex']({ bytes: 100, id: 'late-a', dispose() { lateLog.push('dispose:late-a'); } });
  lateResolvers['field.late.hook']({ bytes: 100, id: 'late-b', dispose() { lateLog.push('WRONG:late-b'); } });
  lateResolvers['field.late.plain']({ bytes: 100, id: 'late-c' });
  await flush(20);
  check('dispose 뒤 늦은 성공 — 정리 경로로 각 1회(value.dispose · asset.unload · onUnload)',
    lateLog.join(',') === 'dispose:late-a,assetUnload:field.late.hook,onUnload:field.late.plain', lateLog.join(','));
  check('늦은 성공 후 — evicted 유지 · loadedBytes 0 · loaded 0 (누수 0)',
    mgrLate.getEntry('field.late.tex').state === 'evicted' && mgrLate.getEntry('field.late.hook').state === 'evicted' &&
    mgrLate.loadedBytes === 0 && mgrLate.snapshot().loaded === 0);
}

/* ════════════════════════════════════════════════════════════════════════════
   4. 프레임 오케스트레이터
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 4. 프레임 오케스트레이터');

/* 4.1 고정 우선순위 순서(등록 역순) + 내장 히트스톱 dt 분배 */
{
  const order = [];
  const got = {};
  const loop = createEngineFrameLoop({ now: () => 0, initialZone: 'village' });
  for (const name of [...SUBSYSTEM_NAMES].reverse()) {
    loop.registerSubsystem(name, { step(dt) { order.push(name); got[name] = dt; } });
  }
  check('registerSubsystem — 6종 등록', loop.getSubsystems().length === 6);
  check('getSubsystems — 고정 실행 순서 반환', loop.getSubsystems().map((s) => s.name).join(',') === SUBSYSTEM_ORDER.join(','));

  loop.requestHitstop(100);
  let f = loop.step(0.04); // 40ms 프레임 → 40ms 동결, 60 남음
  check('step — 실행 순서 고정(등록 역순 무관)', order.join(',') === SUBSYSTEM_ORDER.join(','), order.join(','));
  check('히트스톱 전체 동결 — actors·particles dt 0', got.actors === 0 && got.particles === 0);
  check('히트스톱 전체 동결 — spatialUI·audio·render 는 실경과 0.04', near(got.spatialUI, 0.04) && near(got.audio, 0.04) && near(got.render, 0.04));
  check('히트스톱 — combatFeel 은 rawDt 0.04', near(got.combatFeel, 0.04));
  check('히트스톱 반환 — animScale 0 · animDt 0 · cameraDt 0.04 · remaining 60 · active', f.animScale === 0 && f.animDt === 0 && near(f.cameraDt, 0.04) && near(f.hitstopMs, 60) && f.hitstopActive === true);

  order.length = 0;
  f = loop.step(0.04); // 40 → 20 남음
  check('2프레임 — remaining 20 · 여전히 전체 동결', near(f.hitstopMs, 20) && f.animScale === 0 && got.actors === 0 && near(got.render, 0.04));

  f = loop.step(0.04); // 20ms 만 동결 → 부분 프레임 scale 0.5 · animDt 0.02
  check('부분 동결 프레임 — animScale 0.5 · animDt 0.02 · particleDt 0.02', near(f.animScale, 0.5) && near(f.animDt, 0.02) && near(f.particleDt, 0.02));
  check('부분 동결 — actors 0.02 · particles 0.02 · spatialUI/audio/render 0.04', near(got.actors, 0.02) && near(got.particles, 0.02) && near(got.spatialUI, 0.04) && near(got.audio, 0.04) && near(got.render, 0.04));
  check('부분 동결 — remaining 0 · active false', f.hitstopMs === 0 && f.hitstopActive === false);

  f = loop.step(0.04);
  check('해제 후 — animScale 1 · 모든 채널 0.04', f.animScale === 1 && near(got.actors, 0.04) && near(got.particles, 0.04) && near(got.spatialUI, 0.04));

  loop.requestHitstop(60);
  check('requestHitstop — max 병합(60 vs 20 → 60)', loop.requestHitstop(20) === 60);
  check('requestHitstop — 상한 1000', loop.requestHitstop(5000) === 1000);
  loop.clearHitstop();
  check('clearHitstop — 0', loop.hitstopMs === 0);
}

/* 4.2 combatFeel 반환 채널 채택 — "히트스톱이 반환한 animDt/cameraDt 를 정확히 분배" */
{
  const got = {};
  let ctxSeen = null;
  let cfReturn = { animDt: 0.005, particleDt: 0.002, cameraDt: 0.02, hudDt: 0.02, animScale: 0.25, remainingMs: 55 };
  const loop = createEngineFrameLoop({ now: () => 0 });
  loop.registerSubsystem('combatFeel', { step(dt, ctx) { got.combatFeel = dt; ctxSeen = ctx; return cfReturn; } });
  for (const n of ['actors', 'particles', 'spatialUI', 'audio', 'render']) {
    loop.registerSubsystem(n, { step(dt) { got[n] = dt; } });
  }
  let f = loop.step(0.02);
  check('combatFeel 반환 채택 — actors=animDt 0.005', near(got.actors, 0.005));
  check('combatFeel 반환 채택 — particles=particleDt 0.002', near(got.particles, 0.002));
  check('combatFeel 반환 채택 — spatialUI=hudDt 0.02 · audio/render=cameraDt 0.02', near(got.spatialUI, 0.02) && near(got.audio, 0.02) && near(got.render, 0.02));
  check('combatFeel 반환 채택 — frameOut.animScale 0.25 · hitstopMs 55 · combatFeelSource true', f.animScale === 0.25 && near(f.hitstopMs, 55) && f.combatFeelSource === true && loop.hitstopMs === 55);
  check('ctx — 모든 채널·메타 전달(rawDt/animDt/particleDt/cameraDt/hudDt/zone/tier/device)', ctxSeen && near(ctxSeen.rawDt, 0.02) && near(ctxSeen.animDt, 0.005) && near(ctxSeen.particleDt, 0.002) && near(ctxSeen.cameraDt, 0.02) && near(ctxSeen.hudDt, 0.02) && ctxSeen.zone === 'village' && ctxSeen.tier === 0 && ctxSeen.device === 'desktop' && ctxSeen.tierName === 'high');

  // partial-frame 처럼 animDt 만 반환 + cameraDt — particleDt/hudDt 는 각각 animDt/cameraDt 로 따라간다 · remainingMs 없으면 내장 잔여 0 동기화
  cfReturn = { animDt: 0, cameraDt: 0.02 };
  f = loop.step(0.02);
  check('animDt/cameraDt 두 값만 반환 — actors 0 · particles 0 (animDt 로 동기)', got.actors === 0 && got.particles === 0);
  check('animDt/cameraDt 두 값만 반환 — spatialUI 0.02(cameraDt 로 동기) · audio/render 0.02', near(got.spatialUI, 0.02) && near(got.audio, 0.02) && near(got.render, 0.02));
  check('remainingMs 미반환 — 내장 잔여 시계 대체(0)', loop.hitstopMs === 0 && f.combatFeelSource === true);

  // 오염 반환(NaN) → 무시하고 내장 해석 값 사용
  loop.requestHitstop(50);
  cfReturn = { animDt: NaN, cameraDt: 'x', animScale: NaN, remainingMs: NaN };
  f = loop.step(0.01); // 내장: frozen 10 → rem 40 → animDt 0 · cameraDt 0.01
  check('combatFeel 오염 반환 무시 — 내장 히트스톱 분배 유지', f.combatFeelSource === false && f.animDt === 0 && near(f.cameraDt, 0.01) && near(f.hitstopMs, 40));
  check('오염 반환 무시 — actors 0 · render 0.01', got.actors === 0 && near(got.render, 0.01));
}

/* 4.3 프로파일러 — 서브시스템별 ms · p95 선형 보간 · 프레임당 할당 0 */
{
  let fakeNow = 0;
  const works = { combatFeel: 0.4, actors: 1.2, particles: 1.0, spatialUI: 0.6, audio: 0.3, render: 4.0 };
  const loop = createEngineFrameLoop({ now: () => fakeNow, profileWindow: 20, minSamples: 5, degradeHoldFrames: 1000 });
  for (const n of SUBSYSTEM_ORDER) loop.registerSubsystem(n, { step() { fakeNow += works[n]; } });
  const r1 = loop.step(1 / 60);
  const r2 = loop.step(1 / 60);
  check('step 반환 객체 재사용(프레임당 할당 0)', r1 === r2);
  for (let i = 0; i < 18; i += 1) loop.step(1 / 60);
  const prof = loop.getProfile();
  const totalWork = Object.values(works).reduce((a, b) => a + b, 0); // 7.5
  check('프로파일 — 20표본 · 총 p95 7.5ms', prof.samples === 20 && near(prof.p95Ms, totalWork, 1e-3) && near(prof.avgMs, totalWork, 1e-3));
  check('프로파일 — 서브시스템별 p95 = 작업 ms', SUBSYSTEM_ORDER.every((n) => near(prof.subsystems[n].p95Ms, works[n], 1e-3)), JSON.stringify(Object.fromEntries(SUBSYSTEM_ORDER.map((n) => [n, prof.subsystems[n].p95Ms]))));
  check('프로파일 — 마지막 ms · maxMs', near(prof.subsystems.render.lastMs, 4.0) && near(prof.subsystems.render.maxMs, 4.0) && near(prof.subsystems.actors.avgMs, 1.2));
  check('프로파일 — sharePct 합 ≈ 100', near(Object.values(prof.subsystems).reduce((s, v) => s + v.sharePct, 0), 100, 0.05) && near(prof.subsystems.render.sharePct, 53.3333, 0.01));
  check('프로파일 — order = SUBSYSTEM_ORDER · underBudget', prof.order.join(',') === SUBSYSTEM_ORDER.join(',') && prof.overBudget === false && prof.p95Ms < prof.frameBudgetMs);

  // 선형 보간 p95 정확성 — 가변 작업량으로 수동 계산과 대조
  let clk = 0;
  const loop2 = createEngineFrameLoop({ now: () => clk, profileWindow: 10, minSamples: 10, degradeHoldFrames: 1000 });
  const totals = [];
  let w = 0;
  loop2.registerSubsystem('render', { step() { w += 1; clk += w; totals.push(w); } });
  for (let i = 0; i < 10; i += 1) loop2.step(1 / 60); // 총합 = 1+2+…+10 = 55
  const expectSorted = Float64Array.from(totals).sort();
  const expectP95 = percentileOf(expectSorted, 10, 0.95);
  const p2 = loop2.getProfile();
  check('프로파일 p95 — 수동 선형 보간값과 일치', near(p2.p95Ms, expectP95, 1e-3), 'got=' + p2.p95Ms + ' want=' + expectP95);
  check('프로파일 — render p95 == 총 p95(단일 서브시스템)', near(p2.subsystems.render.p95Ms, expectP95, 1e-3) && near(p2.subsystems.render.maxMs, 10));
}

/* 4.4 서브시스템 예외 격리 */
{
  const hookCalls = [];
  const loop = createEngineFrameLoop({ now: () => 0, onSubsystemError: (err, name) => hookCalls.push(name) });
  loop.registerSubsystem('actors', { step() { throw new Error('actors-boom'); } });
  let renderHit = 0;
  loop.registerSubsystem('render', { step() { renderHit += 1; } });
  const f = loop.step(1 / 60);
  check('서브시스템 throw — 격리 후 뒤 서브시스템 계속 실행', renderHit === 1 && f !== null);
  check('서브시스템 throw — onSubsystemError(name) · errors 카운트', hookCalls.join(',') === 'actors' && loop.getProfile().subsystems.actors.errors === 1 && loop.stats().subsystemErrors === 1);
  throws(() => loop.registerSubsystem('unknown', { step() {} }), TypeError, '알 수 없는 서브시스템 이름 예외');
  throws(() => loop.registerSubsystem('actors', { step() {} }), Error, '중복 등록 예외');
  throws(() => loop.registerSubsystem('audio', {}), TypeError, 'step 없는 서브시스템 예외');
  let disposed = 0;
  loop.unregisterSubsystem('actors');
  check('unregisterSubsystem — 제거 + dispose 1회', !loop.getSubsystems().some((s) => s.name === 'actors'));
  loop.registerSubsystem('audio', { step() {}, dispose() { disposed += 1; } });
  loop.unregisterSubsystem('audio');
  check('unregisterSubsystem — module.dispose 1회 호출', disposed === 1);
  check('unregisterSubsystem — 없는 이름 false', loop.unregisterSubsystem('audio') === false);
  loop.registerSubsystem('audio', { step() {} });
  check('unregister 후 재등록 가능', loop.getSubsystems().some((s) => s.name === 'audio'));
}

/* 4.5 디바이스 프로파일 · 프레임 예산 */
{
  const iphone = detectDeviceProfile({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', viewportWidth: 390, viewportHeight: 844 });
  check('detectDeviceProfile — iPhone UA → ios · 예산 22ms', iphone.device === 'ios' && iphone.p95BudgetMs === 22.0 && iphone.degradeHoldFrames === 20 && iphone.profileWindow === 90 && iphone.minSamples === 24);
  const android = detectDeviceProfile({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 Mobile Safari/537.36', viewportWidth: 412, viewportHeight: 915 });
  check('detectDeviceProfile — Android UA → mobile · 22ms', android.device === 'mobile' && android.p95BudgetMs === 22.0);
  const desk = detectDeviceProfile({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126', viewportWidth: 1920, viewportHeight: 1080 });
  check('detectDeviceProfile — 데스크톱 UA 1920×1080 → desktop · 16.7ms', desk.device === 'desktop' && desk.p95BudgetMs === 16.7 && desk.degradeHoldFrames === 30);
  const small = detectDeviceProfile({ userAgent: '', viewportWidth: 390, viewportHeight: 844 });
  check('detectDeviceProfile — 짧은 변 < 520 → mobile', small.device === 'mobile');
  const ipad = detectDeviceProfile({ userAgent: '', platform: 'MacIntel', maxTouchPoints: 5, viewportWidth: 1024, viewportHeight: 768 });
  check('detectDeviceProfile — MacIntel + 터치 → ios(iPadOS)', ipad.device === 'ios');
  const noInfo = detectDeviceProfile(undefined);
  check('detectDeviceProfile — 입력 없음 → desktop 기본', noInfo.device === 'desktop');

  const loopIos = createEngineFrameLoop({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)', viewportWidth: 390, viewportHeight: 844 });
  check('loop auto — iPhone UA → config.device ios · frameBudgetMs 22 · window 90', loopIos.config.device === 'ios' && loopIos.config.frameBudgetMs === 22 && loopIos.config.profileWindow === 90);
  throws(() => createEngineFrameLoop({ device: 'toaster' }), TypeError, 'loop 알 수 없는 device 예외');
  throws(() => createEngineFrameLoop({ initialZone: 'moon' }), TypeError, 'loop 알 수 없는 initialZone 예외');
  throws(() => createEngineFrameLoop({ bogus: 1 }), TypeError, 'loop 알 수 없는 옵션 예외');
  throws(() => createEngineFrameLoop({ preload: {} }), TypeError, 'loop preload 형식 예외');
}

/* 4.6 p95 프레임 예산 초과 → 자동 티어 다운스케일 훅 */
{
  let fakeNow = 0;
  let work = 12;
  const tierCalls = [];
  const subTierCalls = [];
  const loop = createEngineFrameLoop({
    device: 'ios', // 예산 22ms · window 90 · minSamples 24 · degradeHoldFrames 20
    now: () => fakeNow,
    onTierDown: (tier, info) => tierCalls.push({ tier, info }),
  });
  loop.registerSubsystem('render', {
    step() { fakeNow += work; },
    onTierChange(tier, info) { subTierCalls.push({ tier, cause: info.cause }); },
  });
  for (let i = 0; i < 30; i += 1) loop.step(1 / 60);
  check('예산 내(12ms<22ms) — 티어 유지 · 훅 0', loop.tier === 0 && loop.tierName === 'high' && tierCalls.length === 0 && loop.getProfile().p95Ms === 12);

  work = 30; // 3번째 초과 프레임(33프레임)부터 p95 30 → 20연속(52프레임)에서 정확히 1단계 강등
  for (let i = 0; i < 22; i += 1) loop.step(1 / 60);
  check('p95 초과 지속 → 1단계 자동 강등(high→medium)', loop.tier === 1 && loop.tierName === 'medium' && loop.stats().tierDowns === 1, 'tier=' + loop.tier);
  check('onTierDown 훅 — (1, info) 1회', tierCalls.length === 1 && tierCalls[0].tier === 1);
  const info = tierCalls[0].info;
  check('훅 info — cause·previousTier·newTier·p95·budgetMs·device·tierSettings·zone',
    info.cause === 'p95_over_budget' && info.previousTier === 0 && info.newTier === 1 && info.tierName === 'medium' &&
    near(info.p95Ms, 30) && info.budgetMs === 22 && info.device === 'ios' && info.tierSettings === TIER_SETTINGS.medium && info.zone === 'village');
  check('서브시스템 onTierChange — (1, info) 1회', subTierCalls.length === 1 && subTierCalls[0].tier === 1 && subTierCalls[0].cause === 'p95_over_budget');

  work = 5; // 회복(복구 훅 없음 — 강등만)
  for (let i = 0; i < 200; i += 1) loop.step(1 / 60);
  check('회복 후 — 티어 유지(자동 복구 없음) · 추가 강등 0', loop.tier === 1 && loop.stats().tierDowns === 1);
  const pLow = loop.getProfile();
  check('회복 후 — p95 5ms · overBudget false', near(pLow.p95Ms, 5) && pLow.overBudget === false);

  work = 40; // 지속 초과 → maxTier(3)까지
  for (let i = 0; i < 300; i += 1) loop.step(1 / 60);
  check('지속 초과 → maxTier 3(minimal) 상한 · tierDowns 3', loop.tier === 3 && loop.tierName === 'minimal' && loop.stats().tierDowns === 3, 'tier=' + loop.tier + ' downs=' + loop.stats().tierDowns);
  check('onTierDown 총 3회(1·2·3) · 상한 초과 호출 없음', tierCalls.length === 3 && tierCalls.map((c) => c.tier).join(',') === '1,2,3');
  check('tierLog 3건 — high→medium→low→minimal', loop.getProfile().tierLog.map((t) => t.newTier).join(',') === '1,2,3' && loop.getProfile().tierLog[0].previousTier === 0);
  check('서브시스템 onTierChange 총 3회', subTierCalls.length === 3);

  // setTier 수동 — 훅 통지 · tierDowns 증가 없음 · 범위 밖 예외
  loop.setTier(0);
  check('setTier(0) 수동 — 훅 호출(cause manual) · tierDowns 유지 3', loop.tier === 0 && tierCalls.length === 4 && tierCalls[3].info.cause === 'manual' && loop.stats().tierDowns === 3);
  throws(() => loop.setTier(9), RangeError, 'setTier 범위 밖 예외');

  // autoTierDown:false → 강등 없음 · setTier 만 가능한 서브시스템(setTier 훅) 확인
  let fakeNow2 = 0;
  let work2 = 50;
  let setTierCalls = 0;
  const loop2 = createEngineFrameLoop({ device: 'desktop', now: () => fakeNow2, autoTierDown: false, maxTier: 1, degradeHoldFrames: 5, profileWindow: 20, minSamples: 10 });
  loop2.registerSubsystem('particles', { step() { fakeNow2 += work2; }, setTier(t) { if (t >= 0) setTierCalls += 1; } });
  for (let i = 0; i < 120; i += 1) loop2.step(1 / 60);
  check('autoTierDown false — 자동 강등 0', loop2.tier === 0 && loop2.stats().tierDowns === 0);
  loop2.setTier(1);
  check('setTier 훅(setTier 메서드) 호출', loop2.tier === 1 && setTierCalls === 1);
  throws(() => loop2.setTier(2), RangeError, 'maxTier 1 초과 수동 설정 예외');

  // maxTier 1 제한 + 강제 저성능
  let fakeNow3 = 0;
  const loop3 = createEngineFrameLoop({ device: 'desktop', now: () => fakeNow3, maxTier: 1, degradeHoldFrames: 10, profileWindow: 20, minSamples: 10 });
  loop3.registerSubsystem('render', { step() { fakeNow3 += 30; } });
  for (let i = 0; i < 120; i += 1) loop3.step(1 / 60);
  check('maxTier 1 — 1까지만 강등 · 최대 3단에서 더 안 내려감', loop3.tier === 1 && loop3.stats().tierDowns === 1);

  // 등록 시점 티어 동기화 — 강등 후 등록한 서브시스템에 onTierChange(initial_sync)
  let syncTier = -1;
  const loop4 = createEngineFrameLoop({ device: 'desktop', initialTier: 2 });
  loop4.registerSubsystem('audio', { step() {}, onTierChange(t, info) { syncTier = t; check('initial_sync info.cause', info.cause === 'initial_sync'); } });
  check('이미 강등된 루프에 등록 → onTierChange 동기화(2)', syncTier === 2);
}

/* 4.7 frame(nowMs) rAF 스타일 · rawDt 클램프 · 오염 dt */
{
  let fakeNow = 0;
  const loop = createEngineFrameLoop({ now: () => fakeNow, maxRawDt: 0.1 });
  let got = -1;
  loop.registerSubsystem('actors', { step(dt) { got = dt; } });
  let f = loop.frame(1000);
  check('frame 첫 호출 — 기준선 dt 0', f.rawDt === 0 && got === 0);
  f = loop.frame(1016.7);
  check('frame(1016.7) — rawDt 0.0167', near(f.rawDt, 0.0167, 1e-9));
  f = loop.frame(1016.7);
  check('frame 시간 역행/동일 — dt 0', f.rawDt === 0);
  f = loop.frame(9000);
  check('frame 스파이크 — maxRawDt 0.1 클램프 · clampedDts 1', near(f.rawDt, 0.1) && loop.stats().clampedDts === 1);
  loop.resetClock();
  f = loop.frame(20000);
  check('resetClock 후 첫 frame — 기준선 dt 0', f.rawDt === 0);
  f = loop.frame(NaN);
  check('frame(NaN) — dt 0 · 기준선 재설정', f.rawDt === 0);
  f = loop.step(-0.5);
  check('step 음수 — dt 0', f.rawDt === 0);
  f = loop.step(NaN);
  check('step NaN — dt 0', f.rawDt === 0);
  f = loop.step(0.5);
  check('step 0.5 — maxRawDt 0.1 클램프', near(f.rawDt, 0.1));
}

/* ════════════════════════════════════════════════════════════════════════════
   5. 씬 전환 · disposeZone 일회성 핸들 정리 · 누수 0
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 5. 씬 전환 · disposeZone');
{
  const orderLog = [];
  const disposed = [];
  const loop = createEngineFrameLoop({
    initialZone: 'village',
    onZoneChange: (prev, next, info) => orderLog.push('change:' + prev + '>' + next + ':' + info.disposedHandles),
  });
  loop.registerSubsystem('render', {
    step() {},
    onZoneExit(prev, next) { orderLog.push('exit:' + prev + '>' + next); },
    onZoneEnter(next, prev) { orderLog.push('enter:' + next + '<' + prev); },
  });
  loop.registerZoneHandle('village', () => { disposed.push('fn1'); orderLog.push('dispose:fn1'); });
  loop.registerZoneHandle('village', { dispose: () => { disposed.push('obj2'); orderLog.push('dispose:obj2'); } });
  loop.registerZoneHandle('village', () => { disposed.push('throw3'); throw new Error('dispose-boom'); });
  loop.registerZoneHandle('village', () => disposed.push('fn4'));
  loop.registerZoneHandle(() => disposed.push('current5')); // 단일 인자 → 현재 존(village)
  throws(() => loop.registerZoneHandle('moon', () => {}), TypeError, 'registerZoneHandle 알 수 없는 zone 예외');
  throws(() => loop.registerZoneHandle('village', 123), TypeError, 'registerZoneHandle 잘못된 핸들 예외');
  check('전환 전 zone 통계 — village 핸들 5 · live 5', loop.getZoneStats().handlesByZone.village === 5 && loop.getZoneStats().liveHandles === 5 && loop.getZoneStats().handlesRegistered === 5);

  const r = loop.enterZone('field');
  check('enterZone 반환 — previousZone village · zone field · changed true · disposedHandles 5', r.previousZone === 'village' && r.zone === 'field' && r.changed === true && r.disposedHandles === 5);
  check('이전 존 핸들 5개 전부 정확히 1회 dispose', disposed.length === 5 && new Set(disposed).size === 5, disposed.join(','));
  check('훅 순서 — exit → dispose → enter → change', orderLog[0] === 'exit:village>field' && orderLog[1] === 'dispose:fn1' && orderLog[2] === 'dispose:obj2' && orderLog[3] === 'enter:field<village' && orderLog[4] === 'change:village>field:5', orderLog.join(' | '));
  check('throw 핸들 격리 — 나머지 핸들 정리됨 · disposeErrors 1', disposed.includes('throw3') && disposed.includes('fn4') && disposed.includes('current5') && loop.getZoneStats().disposeErrors === 1);
  const zs = loop.getZoneStats();
  check('전환 후 누수 0 — village 핸들 0 · live 0 · disposed 5', zs.handlesByZone.village === 0 && zs.liveHandles === 0 && zs.handlesDisposed === 5 && zs.transitions === 1);

  // disposeZone 멱등(이미 비운 존 반복 호출 → 추가 dispose 0)
  const extra = loop.disposeZone('village');
  check('disposeZone(village) 재호출 — 0 · dispose 추가 0', extra === 0 && disposed.length === 5);
  throws(() => loop.disposeZone('moon'), TypeError, 'disposeZone 알 수 없는 zone 예외');

  // 같은 존 재진입 — changed false · 훅/정리 없음
  const same = loop.enterZone('field');
  check('같은 존 enterZone — changed false · no-op', same.changed === false && same.disposedHandles === 0 && loop.getZoneStats().transitions === 1);

  // field → catacomb → boss → village → field 순환(각 구간에서 현재 존에 핸들 등록 → 다음 존으로 전환)
  for (const z of ['catacomb', 'boss', 'village', 'field']) {
    const from = loop.getZone();
    loop.registerZoneHandle(from, () => disposed.push('h:' + from));
    const res = loop.enterZone(z);
    check('전환 ' + res.previousZone + '→' + res.zone + ' — 핸들 1 정리 · live 0',
      res.changed === true && res.disposedHandles === 1 && loop.getZoneStats().liveHandles === 0 && loop.getZoneStats().handlesDisposed === loop.getZoneStats().handlesRegistered);
  }

  // 히트스톱 잔여는 존 전환 시 해제
  loop.requestHitstop(120);
  loop.enterZone('boss');
  check('존 전환 — 히트스톱 잔여 해제 · zoneHitstopClears 1', loop.hitstopMs === 0 && loop.getZoneStats().zoneHitstopClears >= 1);
}

/* 5.2 서브시스템 존 훅 throw 격리 + preload 활성 존 동기화 */
{
  const events = [];
  const preload = createAssetPreloadManager({ loader: () => Promise.resolve({ bytes: 10 }) });
  const loop = createEngineFrameLoop({
    initialZone: 'village', preload,
    onSubsystemError: (err, name) => events.push('err:' + name),
  });
  check('preload 초기 활성 존 = initialZone(village)', preload.activeZone === 'village');
  loop.registerSubsystem('audio', { step() {}, onZoneExit() { throw new Error('audio-exit-boom'); }, onZoneEnter(next) { events.push('audio-enter:' + next); } });
  loop.registerSubsystem('actors', { step() {}, onZoneExit() { events.push('actors-exit'); }, onZoneEnter(next) { events.push('actors-enter:' + next); } });
  loop.enterZone('catacomb');
  check('존 훅 throw 격리 — audio throw 뒤 actors 훅 계속', events.includes('err:audio:onZoneExit') && events.includes('actors-exit') && events.includes('audio-enter:catacomb') && events.includes('actors-enter:catacomb'));
  check('preload.setActiveZone 동기화(catacomb)', preload.activeZone === 'catacomb');
  loop.enterZone('boss');
  check('preload.setActiveZone 동기화(boss)', preload.activeZone === 'boss');
}

/* 5.3 씬 전환 누수 스트레스 — 16회 순환 · 640 핸들 정확히 1회씩 */
{
  let fnCalls = 0;
  let objCalls = 0;
  const loop = createEngineFrameLoop({ initialZone: 'village' });
  const cycleZones = ['village', 'field', 'catacomb', 'boss'];
  let liveOk = true;
  for (let c = 0; c < 16; c += 1) {
    const from = loop.getZone();
    for (let i = 0; i < 40; i += 1) {
      if (i % 2 === 0) loop.registerZoneHandle(from, () => { fnCalls += 1; });
      else loop.registerZoneHandle(from, { dispose: () => { objCalls += 1; } });
    }
    if (loop.getZoneStats().liveHandles !== 40) liveOk = false;
    const next = cycleZones[(cycleZones.indexOf(from) + 1) % cycleZones.length];
    const r = loop.enterZone(next);
    if (r.disposedHandles !== 40 || loop.getZoneStats().liveHandles !== 0 || loop.getZoneStats().handlesByZone[from] !== 0) liveOk = false;
  }
  const zs = loop.getZoneStats();
  check('누수 스트레스 — 16전환 · 640핸들 정확히 1회씩 정리', fnCalls === 320 && objCalls === 320 && zs.handlesRegistered === 640 && zs.handlesDisposed === 640);
  check('누수 스트레스 — 매 전환 후 이전 존 잔여 0', liveOk && zs.liveHandles === 0 && zs.transitions === 16 && zs.disposeErrors === 0);
}

/* ════════════════════════════════════════════════════════════════════════════
   6. dispose 멱등
   ════════════════════════════════════════════════════════════════════════════ */
console.log('── 6. dispose 멱등');
{
  let subDisposed = 0;
  let handleCalls = 0;
  const loop = createEngineFrameLoop({ initialZone: 'village' });
  loop.registerSubsystem('actors', { step() {}, dispose() { subDisposed += 1; } });
  loop.registerSubsystem('render', { step() {} });
  loop.registerZoneHandle('village', () => { handleCalls += 1; });
  loop.registerZoneHandle('boss', { dispose: () => { handleCalls += 1; } });
  loop.frame(100);
  const d1 = loop.dispose();
  check('dispose — 남은 핸들 2 · 서브시스템 dispose 1', d1.disposed === true && d1.alreadyDisposed === false && d1.disposedHandles === 2 && d1.disposedSubsystems === 1 && handleCalls === 2 && subDisposed === 1);
  const d2 = loop.dispose();
  check('dispose 멱등 — 2회째 alreadyDisposed · dispose 추가 0', d2.alreadyDisposed === true && handleCalls === 2 && subDisposed === 1);
  check('dispose 후 — disposed true · step/frame null', loop.disposed === true && loop.step(1 / 60) === null && loop.frame(500) === null);
  throws(() => loop.registerSubsystem('audio', { step() {} }), Error, 'dispose 후 registerSubsystem 예외');
  throws(() => loop.enterZone('field'), Error, 'dispose 후 enterZone 예외');
  throws(() => loop.registerZoneHandle('field', () => {}), Error, 'dispose 후 registerZoneHandle 예외');
  check('dispose 후 — unregisterSubsystem false · setTier false', loop.unregisterSubsystem('render') === false && loop.setTier(1) === false);
}

/* ════════════════════════════════════════════════════════════════════════════ */
console.log('\n══════════════════════════════════════════');
console.log('darkchoco_coordinator_v48 QA — ' + pass + ' PASS / ' + fail + ' FAIL');
if (fail > 0) {
  console.log('실패 목록:');
  for (const f of failures) console.log('  - ' + f);
  process.exit(1);
} else {
  console.log('ALL PASS ✅');
}
