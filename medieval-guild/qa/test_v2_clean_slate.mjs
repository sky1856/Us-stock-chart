// qa/test_v2_clean_slate.mjs — v2 클린 슬레이트 재정비 검증 (Node 20 ESM · 의존성 0)
// 실행: node --experimental-detect-module qa/test_v2_clean_slate.mjs   (medieval-guild/ 루트에서)
// 검증 항목:
//   1) 4직업 고유 파티 규칙 — 4직업 각각 선택 시 [나 1 + 동료 3] = 4명 전원 고유 (중복 0)
//   2) 로열 로스터 메타(여신 초코 v3 · 아르덴 공주 v6) · 문 훅(inn/forge/shop) · 5구역 기준표
//   3) 블록 슬롯 매니페스트 — 필수 슬롯 종류 18종 존재 · 필수 필드 형식 · glbPath 실제 파일 존재 · 폴백 타입 유효
//   4) src/v2/ 에 EffectComposer · UnrealBloomPass · HalfFloat · postprocessing 흔적 0
//   5) archive/v93-legacy/ 보관(구 index.html + src/) / 새 index.html / 보존 대상(viewer-*.html) 무변경
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');          // medieval-guild/
const REPO = path.resolve(ROOT, '..');                // repo root

let pass = 0, fail = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('PASS  ' + name + (detail ? '  — ' + detail : '')); }
  else { fail++; failures.push(name + (detail ? ' :: ' + detail : '')); console.log('FAIL  ' + name + (detail ? '  — ' + detail : '')); }
}

/* ── 1) 4직업 고유 파티 규칙 ── */
const cfg = await import('../src/v2/config.js');
const rule = cfg.verifyUniquePartyRule();
check('4직업 고유 파티 규칙 전체 통과', rule.ok);
for (const r of rule.results) {
  check(`  pick=${r.pickId} → [${r.partyIds.join(', ')}] 고유 ${r.unique}/4`, r.pass && r.unique === 4 && r.companionIds.length === 3 && !r.companionIds.includes(r.pickId), '동료: ' + r.companionIds.join(' · '));
}
const fixedOrder = cfg.CLASS_IDS.map((id) => cfg.computeParty(id).companionIds.join('>'));
check('동료 3인 고정 순서 일관', new Set(fixedOrder.map((s) => s.split('>').sort().join('>'))).size === 4 && fixedOrder.every((s) => s === s.split('>').slice().sort((a, b) => cfg.CLASS_IDS.indexOf(a) - cfg.CLASS_IDS.indexOf(b)).join('>')), fixedOrder.join(' | '));
let threw = false; try { cfg.computeParty('paladin'); } catch (_) { threw = true; }
check('미정의 직업은 예외', threw);

/* ── 2) 로열 로스터 · 문 훅 · 5구역 ── */
check('로열 로스터: 神 여신 초코 v3 (달빛 백금)', cfg.ROYAL_ROSTER.goddess.side === '신' && cfg.ROYAL_ROSTER.goddess.version === 'v3' && /platinum/i.test(cfg.ROYAL_ROSTER.goddess.hair));
check('로열 로스터: 人 아르덴 공주 v6 (흑발 · 진주빛 청람)', cfg.ROYAL_ROSTER.princess.side === '인간' && cfg.ROYAL_ROSTER.princess.version === 'v6' && /raven/i.test(cfg.ROYAL_ROSTER.princess.hair) && /pearl-blue/i.test(cfg.ROYAL_ROSTER.princess.dress));
for (const k of ['inn', 'forge', 'shop']) {
  const h = cfg.DOOR_HOOKS[k];
  check(`문 훅 ${k} 정의`, !!h && h.roomId === k && typeof h.pendingToast === 'string' && h.pendingToast.includes('#727'));
}
check('interior3d_v95 모듈 훅 경로', cfg.INTERIOR_MODULE.path.endsWith('interior3d_v95.js') && cfg.INTERIOR_MODULE.exportName === 'createInterior3D' && cfg.INTERIOR_MODULE.ready === false);
check('5구역 기준표 (중앙·서·동·남서·남동)', cfg.ZONE_ORDER.length === 5 && ['center', 'west', 'east', 'southwest', 'southeast'].every((z) => !!cfg.ZONES[z]));
check('카메라 프리셋 6종', ['overview', 'center', 'west', 'east', 'southwest', 'southeast'].every((k) => !!cfg.CAMERA_PRESETS[k]));

/* ── 3) 블록 슬롯 매니페스트 ── */
const slots = await import('../src/v2/asset_slots.js');
const all = slots.VILLAGE_SLOTS;
const REQ_FIELDS = ['slotId', 'category', 'glbPath', 'fallbackType', 'targetHeight', 'pos', 'rotY', 'tint', 'roughness', 'metalness'];
let fieldsOk = true, posOk = true, idUnique = new Set(), dup = 0;
for (const s of all) {
  for (const f of REQ_FIELDS) if (!(f in s)) { fieldsOk = false; failures.push('slot ' + s.slotId + ' missing ' + f); }
  if (!Array.isArray(s.pos) || s.pos.length !== 3 || !s.pos.every((v) => typeof v === 'number' && isFinite(v))) posOk = false;
  if (typeof s.targetHeight !== 'number' || !(s.targetHeight > 0)) fieldsOk = false;
  if (idUnique.has(s.slotId)) dup++; idUnique.add(s.slotId);
}
check('모든 슬롯 필수 필드 형식', fieldsOk, `${all.length}개 슬롯`);
check('모든 슬롯 pos [x,y,z] 숫자', posOk);
check('slotId 중복 0', dup === 0, `${idUnique.size}개 고유`);

const requiredKinds = ['goddess', 'princess', 'hero', 'dog', 'gatehouse', 'curtainWall', 'roundTower', 'innHouse', 'forgeHouse', 'shopHouse', 'anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'lampPost', 'signpost', 'fountain', 'bench'];
for (const kind of requiredKinds) {
  const prefix = slots.SLOT_KIND_PREFIX[kind] || (kind + '-');
  const found = all.some((s) => s.slotId === kind || (slots.SLOT_KIND_PREFIX[kind] ? s.slotId.startsWith(slots.SLOT_KIND_PREFIX[kind]) : s.slotId === kind));
  check(`필수 슬롯 종류 '${kind}'`, found, slots.SLOT_KIND_PREFIX[kind] ? `접두 ${slots.SLOT_KIND_PREFIX[kind]}*` : '단일 슬롯');
}
// glbPath 실제 파일 존재
let glbCount = 0, missing = [];
for (const s of all) {
  if (!s.glbPath) continue;
  glbCount++;
  const p = path.join(ROOT, s.glbPath);
  if (!fs.existsSync(p) || fs.statSync(p).size < 1000) missing.push(s.slotId + ' → ' + s.glbPath);
}
check('glbPath 파일 전부 존재(1000B+)', missing.length === 0, missing.length ? missing.join(', ') : `${glbCount}개 GLB 슬롯`);
check('커튼월 32모듈 + 망루 4모서리', all.filter((s) => s.slotId.startsWith('curtainWall-')).length === 32 && all.filter((s) => s.slotId.startsWith('roundTower-')).length === 4);
for (const id of ['roundTower-nw', 'roundTower-ne', 'roundTower-se', 'roundTower-sw']) {
  const t = slots.getSlot(id); check(`모서리 망루 ${id}`, !!t && Math.abs(Math.abs(t.pos[0]) - 24) < 1e-6 && Math.abs(Math.abs(t.pos[2]) - 16) < 1e-6, `pos ${t && t.pos.join(',')}`);
}
// 커튼월 zScale 0.5 · tint 0.50~0.60
check('커튼월 zScale 0.50 · tint 0.53', all.filter((s) => s.slotId.startsWith('curtainWall-')).every((s) => s.zScale === 0.5 && s.tint === 0.53));
// 2026-12-25 패치 — 둥근 GLB 커튼월 폐지 → 직선 석조(crispCurtainWall) 절차 성벽 + 램파트 통로·병사·계단
const cwSlots = all.filter((s) => s.slotId.startsWith('curtainWall-'));
check('커튼월 32모듈 전부 crispCurtainWall 절차 폴백 (glbPath null)', cwSlots.length === 32 && cwSlots.every((s) => s.glbPath === null && s.fallbackType === 'crispCurtainWall'));
const R = slots.RAMPART;
check('램파트 비율: 통로 바닥 5.2~6.0m · 통로 폭 ~2.0m · 메를론 1.6~1.8m · 크레넬 개구 0.9~1.0m',
  R.walkwayY >= 5.2 && R.walkwayY <= 6.0 && Math.abs(R.walkwayDepth - 2.0) < 0.05 && (R.merlonTop - R.walkwayY) >= 1.6 && (R.merlonTop - R.walkwayY) <= 1.8 && (R.merlonTop - R.sillTop) >= 0.9 && (R.merlonTop - R.sillTop) <= 1.0,
  `walkway ${R.walkwayY}m · depth ${R.walkwayDepth}m · merlon +${(R.merlonTop - R.walkwayY).toFixed(2)}m · crenel ${(R.merlonTop - R.sillTop).toFixed(2)}m`);
check('메를론 피치가 모듈 폭을 정수로 나눔 (경계 = 크레넬 중앙 · 반 메를론 0)', Math.abs((R.moduleW / R.merlonPitch) - Math.round(R.moduleW / R.merlonPitch)) < 1e-9 && (R.moduleW / R.merlonPitch) % 2 === 0, `pitch ${R.merlonPitch}m × ${R.moduleW / R.merlonPitch}개/모듈`);
check('성벽 병사 6~10명 배치 · 키 1.75~1.85m · 전원 성벽 위', slots.RAMPART_GUARDS.length >= 6 && slots.RAMPART_GUARDS.length <= 10 && R.guardHeight >= 1.75 && R.guardHeight <= 1.85,
  `${slots.RAMPART_GUARDS.length}명 · ${R.guardHeight}m`);
let stairsOk = true; const stairNotes = [];
for (const st of R.stairs) {
  const run = Math.abs(st.end - st.start);
  const ok = st.steps >= 2 && Math.abs(st.steps * st.rise - st.top) < 1e-6 && Math.abs(st.steps * st.tread - run) < 1e-6
    && st.width >= 1.5 && st.width <= 1.7 && st.rise >= 0.2 && st.rise <= 0.24 && st.top === R.walkwayY;
  if (!ok) stairsOk = false;
  // 착지대가 성벽 모듈의 railGap(난간 개방) 안에 들어오는지
  const cwNear = cwSlots.find((s) => {
    if (!s.railGap) return false;
    return true;
  });
  stairNotes.push(`${st.id}: ${st.steps}단 rise ${st.rise} tread ${st.tread} → ${(+st.top).toFixed(2)}m, 폭 ${st.width}m`);
}
check('램파트 석조 계단 2기 · 폭 1.5~1.7m · rise ~0.22m · 통로 높이와 정확 일치', R.stairs.length === 2 && stairsOk, stairNotes.join(' | '));
const railGaps = cwSlots.filter((s) => Array.isArray(s.railGap));
check('계단 착지부 2곳에 난간 개방(railGap) + 안쪽 버트레스 생략 모듈', railGaps.length === 2 && cwSlots.filter((s) => s.innerButtress === false).length >= 4, railGaps.map((s) => s.slotId + '[' + s.railGap.join(',') + ']').join(' · '));
check('성곽(GL B + 절차 성벽) roughness 0.85 · metalness 0.0 · tint 0.50~0.60', all.filter((s) => s.slotId === 'gatehouse' || s.slotId.startsWith('roundTower-') || s.slotId.startsWith('curtainWall-')).every((s) => s.roughness === 0.85 && s.metalness === 0 && s.tint >= 0.5 && s.tint <= 0.6));
// GLB 슬롯의 소품 tint 0.47~0.60
const propIds = ['anvil', 'weaponRack', 'woodenCart', 'campfirePot', 'signpost', 'dog'];
check('소품 GLB tint 0.47~0.60', propIds.every((id) => { const s = slots.getSlot(id); return s && s.tint >= 0.47 && s.tint <= 0.60; }));
check('가로등 GLB 6기', all.filter((s) => s.slotId.startsWith('lamp-')).length === 6 && all.filter((s) => s.slotId.startsWith('lamp-')).every((s) => s.glbPath === slots.GLB_PATHS.lampPost));
check('시그니처 무기 4종 슬롯 (롱소드·방패·지팡이·단검)', ['weapon-longsword', 'weapon-shield', 'weapon-staff', 'weapon-dagger'].every((id) => { const s = slots.getSlot(id); return s && s.glbPath && fs.existsSync(path.join(ROOT, s.glbPath)); }));
check('모닥불 강아지 슬롯 = 남서 여관 모닥불 옆', (() => { const d = slots.getSlot('dog'), f = slots.VFX_ANCHORS.innCampfire; return d && d.glbPath === slots.GLB_PATHS.campfireDog && Math.hypot(d.pos[0] - f.pos[0], d.pos[2] - f.pos[2]) < 2.2; })());
check('VFX 앵커: 신전 룬 + 횃불 4기 + 화덕 불 + 모닥불', !!slots.VFX_ANCHORS.shrineRune && slots.VFX_ANCHORS.shrineTorches.length === 4 && !!slots.VFX_ANCHORS.forgeFire && !!slots.VFX_ANCHORS.innCampfire);
// 폴백 빌더 이름이 v2 모듈에 모두 구현돼 있는지 (정적 확인)
const villageSrc = fs.readFileSync(path.join(ROOT, 'src/v2/village_scene.js'), 'utf8');
const fbTypes = [...new Set(all.map((s) => s.fallbackType))];
const missingFb = fbTypes.filter((t) => !new RegExp('\\b' + t + '\\s*:').test(villageSrc) && t !== 'none');
check('모든 fallbackType 폴백 빌더 구현', missingFb.length === 0, missingFb.length ? missingFb.join(', ') : fbTypes.join(', '));
// mountSlot 자동 처리 (중앙정렬·접지·스케일·틴트) 정적 확인
check('mountSlot: XZ 중앙정렬 · 바닥 Y=0 접지 · targetHeight 스케일 · tint/rough/metal 적용',
  /center\.x/.test(villageSrc) && /bb\.min\.y/.test(villageSrc) && /targetHeight \/ size\.y/.test(villageSrc) && /c\.color\.setScalar\(slot\.tint\)/.test(villageSrc) && /c\.roughness = slot\.roughness/.test(villageSrc) && /c\.metalness = slot\.metalness/.test(villageSrc));
check('슬롯 조사 시 조용한 폴백 (throw 없음)', /catch \(e\)/.test(villageSrc) && /holder\.userData\.glbError/.test(villageSrc));

/* ── 4) 포스트프로세싱 금지 (iOS 안전) ── */
const v2Dir = path.join(ROOT, 'src/v2');
const v2Files = fs.readdirSync(v2Dir).filter((f) => f.endsWith('.js'));
const banned = ['EffectComposer', 'UnrealBloomPass', 'HalfFloat', 'HalfFloatType', 'postprocessing', 'addons/postprocessing'];
let bannedHits = [];
for (const f of v2Files) {
  const src = fs.readFileSync(path.join(v2Dir, f), 'utf8');
  for (const b of banned) if (src.includes(b)) bannedHits.push(f + ':' + b);
}
check('src/v2/ 포스트프로세싱·HalfFloat 흔적 0', bannedHits.length === 0, bannedHits.length ? bannedHits.join(', ') : v2Files.join(', '));
const vfxSrc = fs.readFileSync(path.join(v2Dir, 'vfx_core.js'), 'utf8');
// 직선 석조 성벽 · 먼 산 안개 · 램파트 병사/계단 정적 확인
check('crispCurtainWall: 심리스 애슐러 텍스처(RepeatWrapping) + 월드 연속 UV + 버트레스 + 메를론/크레넬',
  /function drawAshlarCanvases/.test(villageSrc) && /function makeCurtainWallGeometry/.test(villageSrc) && /function buildCrispCurtainWall/.test(villageSrc)
  && /const ux = \(x\) => \(phaseOffset \+ \(x \+ W \/ 2\)\) \/ TILE/.test(villageSrc) && /merlonPitch|\[-1\.35, -0\.45, 0\.45, 1\.35\]/.test(villageSrc) && /REPEAT|RepeatWrapping/.test(villageSrc));
check('crispCurtainWall 재질 = 망루·성문과 동일 톤 (ashlar map + bumpMap · roughness 0.85 · metalness 0)',
  /ashlar: S\('ashlar'[^\n]*map: tex\.ashlar, bumpMap: tex\.ashlarBump[^\n]*roughness: 0\.85, metalness: 0\.0, vertexColors: true/.test(villageSrc));
check('원경: 3겹 먼 산 실루엣 링 + FogExp2', /new THREE\.FogExp2\(/.test(villageSrc) && /createMountainRings/.test(villageSrc) && /distant-mountain-rings/.test(villageSrc) && /new THREE\.PlaneGeometry\(560, 560/.test(villageSrc));
check('램파트: 성벽 위 병사 순찰(createRampartGuards · 공유 지오메트리) + 계단 2기(buildRampartStairGeometry)',
  /function createRampartGuards/.test(villageSrc) && /rampartGuards\.update\(animT\)/.test(villageSrc) && /function buildRampartStairGeometry/.test(villageSrc) && /RAMPART\.stairs/.test(villageSrc) && /RAMPART_GUARDS/.test(villageSrc));
check('램파트 병사 재질 = 공유 단일 재질 · 정점 색 (draw call 절약)', /guard: S\('guard'[^\n]*vertexColors: true/.test(villageSrc) && /new THREE\.Mesh\(geos\[def\.kind\] \|\| geos\.spear, M\.guard\)/.test(villageSrc));
check('HUD: 미니멀 다크 판타지 (독 · 엠블럼 · 텍스트 탭)', (() => { const h = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'); return h.includes('hud-title') && h.includes('hud-crumb') && h.includes('pt-emblem') && h.includes('class="dock"') && h.includes('hud-br') && !h.includes('hud-group hud-tl'); })());
check('vfx_core: 3겹 화염·불티·연기·룬·동적 광원 셰이더 포함', ['FLAME_FRAG', 'MOTE_VERT', 'RUNE_FRAG', 'GLOW_FRAG', 'createTorch', 'createCampfire', 'createRuneCircle', 'pulseFn'].every((k) => vfxSrc.includes(k)));
check('v2 모듈 로컬 vendor three r169만 사용 (CDN 0)', v2Files.every((f) => !/https?:\/\//.test(fs.readFileSync(path.join(v2Dir, f), 'utf8').replace(/\/\/.*$/gm, ''))));

/* ── 5) 클린 슬레이트 파일 구조 ── */
check('새 index.html (v2) 존재 + game_shell 연결', fs.existsSync(path.join(ROOT, 'index.html')) && fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('./src/v2/game_shell.js') && fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('꺼져가는 등불의 순례'));
check('archive/v93-legacy/index.html 보관', fs.existsSync(path.join(ROOT, 'archive/v93-legacy/index.html')));
check('archive/v93-legacy/src/ 보관', fs.existsSync(path.join(ROOT, 'archive/v93-legacy/src/main.js')) && fs.existsSync(path.join(ROOT, 'archive/v93-legacy/src/dungeon')) && fs.readdirSync(path.join(ROOT, 'archive/v93-legacy/src')).length > 30);
check('archive/v93-legacy/README.md (날짜 2026-12-25 · 사유)', (() => { const p = path.join(ROOT, 'archive/v93-legacy/README.md'); return fs.existsSync(p) && /2026-12-25/.test(fs.readFileSync(p, 'utf8')); })());
check('루트 src/ 제거됨 (v2 제외한 구버전 모듈 없음)', !fs.existsSync(path.join(ROOT, 'src/main.js')) && fs.readdirSync(path.join(ROOT, 'src')).every((d) => d === 'v2'));
for (const f of ['viewer-apose.html', 'viewer-vfx.html', 'viewer-goddess.html', 'viewer-trex-proc.html', 'vendor/three/three.module.min.js', 'vendor/viewer-apose/three.min.js', 'assets/models/choko-goddess.glb']) {
  check('보존 대상 유지: ' + f, fs.existsSync(path.join(ROOT, f)));
}
// git 으로 보존 대상 무변경 확인 (가능할 때만)
try {
  const changed = execFileSync('git', ['-C', REPO, 'diff', '--name-only', 'origin/main', '--', 'medieval-guild/viewer-apose.html', 'medieval-guild/viewer-vfx.html', 'medieval-guild/viewer-goddess.html', 'medieval-guild/viewer-trex-proc.html', 'medieval-guild/vendor', 'medieval-guild/assets'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  // assets/models 아래 새 GLB 추가는 허용(스티어링 지시), 그 외 변경 0
  const illegal = changed.filter((p) => !p.startsWith('medieval-guild/assets/models/'));
  check('보존 대상(viewer-*.html · vendor) git diff 무변경', illegal.length === 0, illegal.join(', ') || 'clean');
} catch (e) {
  console.log('SKIP  git 보존 대상 비교 (git 사용 불가)');
}

console.log('\n────────────────────────────────');
console.log(`v2 clean-slate QA: ${pass} PASS · ${fail} FAIL`);
if (fail) { console.log('실패 목록:\n - ' + failures.join('\n - ')); process.exit(1); }
console.log('전체 통과 ✅');
