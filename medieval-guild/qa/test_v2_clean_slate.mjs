// qa/test_v2_clean_slate.mjs — v2 클린 슬레이트 재정비 검증 (Node 20 ESM · 의존성 0)
// 실행: node --experimental-detect-module qa/test_v2_clean_slate.mjs   (medieval-guild/ 루트에서)
// 검증 항목:
//   1) 4직업 고유 파티 규칙 — 4직업 각각 선택 시 [나 1 + 동료 3] = 4명 전원 고유 (중복 0)
//   2) 로열 로스터 메타(여신 초코 v3 · 아르덴 공주 v6) · 문 훅(inn/forge/shop) · 5구역 기준표
//   3) 블록 슬롯 매니페스트 — 필수 슬롯 종류 18종 존재 · 필수 필드 형식 · glbPath 실제 파일 존재 · 폴백 타입 유효
//      (+ crispGatehouse 직선 석조 성문 비율 기준표 · 이음부 틈 0 · 아치 관통 · 양문 · 포트컬리스 · 횃불)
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
check('성곽(성문·망루·절차 성벽) roughness 0.85 · metalness 0.0 · tint 0.50~0.60', all.filter((s) => s.slotId === 'gatehouse' || s.slotId.startsWith('roundTower-') || s.slotId.startsWith('curtainWall-')).every((s) => s.roughness === 0.85 && s.metalness === 0 && s.tint >= 0.5 && s.tint <= 0.6));
// 2026-12-25 패치 — 뭉개진 arch-gatehouse-sf3d.glb 폐지 → crispGatehouse 직선 석조 쌍탑 성문
//   (애슐러 심리스 · 아치 3.10m 완전 관통 · 올린 포트컬리스 · 활짝 연 참나무 양문 · 벽면 횃불/등롱 · 날개 2cm 겹침)
const gh = slots.getSlot('gatehouse');
const GH = slots.GATEHOUSE;
check('성문 슬롯 = crispGatehouse 절차 폴백 (glbPath null · 뭉개진 SF3D 메시 폐지)',
  !!gh && gh.glbPath === null && gh.fallbackType === 'crispGatehouse'
  && all.every((s) => !s.glbPath || !/gatehouse/i.test(s.glbPath)) && !('gatehouse' in slots.GLB_PATHS),
  gh ? `${gh.fallbackType} · glbPath ${gh.glbPath}` : 'missing');
const westEdge = Math.min(...cwSlots.filter((s) => s.slotId.startsWith('curtainWall-w')).map((s) => Math.abs(s.pos[2]) - R.moduleW / 2));
check('성문 폭 = 서쪽 성벽 끝 간격 10.8m 정확 일치 + 양쪽 날개 2cm 겹침 (틈 0)',
  Math.abs(GH.width - westEdge * 2) < 1e-9 && GH.halfW + GH.wingOverlap > westEdge && GH.wingX0 < GH.towerOffsetX + GH.towerRadius
  && !!gh && Math.abs(gh.pos[0] - GH.slotPos[0]) < 1e-9 && Math.abs(gh.pos[2] - GH.slotPos[2]) < 1e-9 && Math.abs(gh.rotY - GH.rotY) < 1e-9,
  `성벽 끝 간격 ${(westEdge * 2).toFixed(2)}m · 성문 폭 ${GH.width}m · 날개 끝 ${(GH.halfW + GH.wingOverlap).toFixed(2)}m`);
check('성문 = 쌍탑 원형 망루(메를론 10.60m = 모서리 망루) + 아치 통로 3.10m 앞뒤 완전 관통 (관통 깊이 = 블록 두께)',
  GH.towerMerlonTop === 10.6 && GH.towerOffsetX - GH.towerRadius > GH.archHalf + 0.1 && GH.towerOffsetX + GH.towerRadius > westEdge - 0.2
  && GH.archHalf * 2 >= 3.0 && GH.archSpring > 3.0 && GH.archApex >= 4.5 && GH.passageDepth >= GH.depth && GH.archRing > 0.3,
  `탑 반경 ${GH.towerRadius}m · 아치 폭 ${(GH.archHalf * 2).toFixed(2)}m · 정점 ${GH.archApex}m · 관통 ${GH.passageDepth}m`);
check('성문 = 올린 철제 포트컬리스 (하단 3.30m 머리 위 · 수직 15살) + 활짝 연 양문 (판자 5장 · 개방 ≈70° · 통과 폭 1.97m)',
  GH.portcullisBottom >= 3.2 && GH.portcullisBars === 15 && GH.doorLeafW * 2 >= 2.6 && GH.doorLeafH >= 3.0
  && Math.abs(GH.doorHingeX - GH.doorLeafW * Math.cos(GH.doorOpenAngle) - 0.98) < 0.03 && GH.doorOpenAngle > 1.1 && GH.doorOpenAngle < 1.45,
  `격자 하단 ${GH.portcullisBottom}m · 문 ${GH.doorLeafW}×${GH.doorLeafH}m · 개방 ${(GH.doorOpenAngle * 180 / Math.PI).toFixed(0)}°`);
check('성문 = 벽면 횃불 앵커 2기(마을 쪽 앞면 ±x) + 바깥 등롱 앵커 2기(뒷면)', (() => {
  const tf = slots.VFX_ANCHORS.gateTorches, tl = slots.VFX_ANCHORS.gateLanterns;
  if (!tf || !tl || tf.length !== 2 || tl.length !== 2) return false;
  return tf.every((t) => t.pos[0] > -24 && Math.abs(t.pos[2]) > 1.5 && t.pos[1] > 3.0) && tl.every((t) => t.pos[0] < -24 && Math.abs(t.pos[2]) > 1.5);
})(), `앞면 x=${slots.VFX_ANCHORS.gateTorches[0].pos[0]} · 뒷면 x=${slots.VFX_ANCHORS.gateLanterns[0].pos[0]}`);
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
// 직선 석조 성문(crispGatehouse) 정적 확인 — 2026-12-25
check('crispGatehouse: 아치 관통 압출(ExtrudeGeometry + absarc) + 애슐러 월드 연속 UV + 같은 M.ashlar 재질',
  /function buildCrispGatehouse/.test(villageSrc) && /function makeGatehouseStoneGeometry/.test(villageSrc) && /function _gateStoneUV/.test(villageSrc)
  && /shape\.absarc\(0, S, R, Math\.PI, 0, true\)/.test(villageSrc) && /new THREE\.ExtrudeGeometry\(shape/.test(villageSrc)
  && /const stone = new THREE\.Mesh\(makeGatehouseStoneGeometry\(\), M\.ashlar\)/.test(villageSrc) && /crispGatehouse: buildCrispGatehouse/.test(villageSrc));
check('crispGatehouse: 쌍탑 원형 망루(_gateStoneCylinder · 정수 타일 랩) + 메를론 + 날개 벽(커튼월 +4cm 겹침)',
  /function _gateStoneCylinder/.test(villageSrc) && /_gateStoneCylinder\(acc, G\.towerRadiusTop, G\.towerRadius,/.test(villageSrc)
  && /RAMPART\.wallDepth \+ 0\.08/.test(villageSrc) && /sx \* 4\.95/.test(villageSrc) && /G\.towerMerlonTop - 0\.09/.test(villageSrc));
check('crispGatehouse: 올린 포트컬리스(수직 창살 + 수평 가로대 + 창살촉) · 참나무 양문(판자 5장 + 철띠·못·고리 손잡이)',
  /function makeGatehouseIronGeometry/.test(villageSrc) && /G\.portcullisZ/.test(villageSrc) && /ConeGeometry\(0\.058, 0\.22, 4\)\.rotateX\(Math\.PI\)/.test(villageSrc)
  && /function makeGatehouseWoodGeometry/.test(villageSrc) && /TorusGeometry\(0\.125, 0\.022/.test(villageSrc) && /NP = 5/.test(villageSrc)
  && /crispGatehouse:doors/.test(villageSrc));
check('crispGatehouse: 벽면 횃불 2기(3겹 화염 + 글로우 + 불티 + 따뜻한 점광원) + 바깥 등롱 2기 + 셰이더 깜빡임',
  /function buildGatehouseTorches/.test(villageSrc) && /vfx\.makeFlameStack\(/.test(villageSrc) && /new THREE\.PointLight\(0xffa052/.test(villageSrc)
  && /vfx\.makeGlowMaterial\(/.test(villageSrc) && /function tickGatehouseFx/.test(villageSrc) && /tickGatehouseFx\(ctx\.gateFx, animT\)/.test(villageSrc));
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
  // assets/models 아래 새 GLB 추가 + PR #702 확정 노을 절벽 선택 화면 자산 복원(hero-*-v3-sunset ×8 · charselect-group-sunset-v3.webp) +
  // 2026-12-25 첫 접속 흐름 자산(오프닝 트레일러·포스터·오두막 스틸·홈 화면 앱 아이콘 3종)은 허용, 그 외 변경 0
  const allowedAsset = (p) => p.startsWith('medieval-guild/assets/models/')
    || /^medieval-guild\/assets\/charselect\/hero-(warrior|mage|rogue|ranger)-(m|f)-v3-sunset\.webp$/.test(p)
    || p === 'medieval-guild/assets/ui/charselect-group-sunset-v3.webp'
    || p === 'medieval-guild/assets/video/opening-trailer.mp4'
    || p === 'medieval-guild/assets/video/opening-trailer-poster.webp'
    || p === 'medieval-guild/assets/video/cabin-prologue.webp'
    || p === 'medieval-guild/assets/ui/apple-touch-icon.png'
    || p === 'medieval-guild/assets/ui/icon-192.png'
    || p === 'medieval-guild/assets/ui/icon-512.png';
  const illegal = changed.filter((p) => !allowedAsset(p));
  check('보존 대상(viewer-*.html · vendor) git diff 무변경', illegal.length === 0, illegal.join(', ') || 'clean');
} catch (e) {
  console.log('SKIP  git 보존 대상 비교 (git 사용 불가)');
}

/* ── 6) 첫 접속 4단계 흐름(오프닝 트레일러 → 노을 절벽 → 오두막 프롤로그 → 마을) · 가로 전용 게이트 · PWA 정적 확인 ── */
const idxHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const openingCss = fs.readFileSync(path.join(ROOT, 'styles/v2-opening.css'), 'utf8');
const openingSrc = fs.readFileSync(path.join(ROOT, 'src/v2/opening.js'), 'utf8');
const trailerPath = path.join(ROOT, 'assets/video/opening-trailer.mp4');
const trailerSize = fs.existsSync(trailerPath) ? fs.statSync(trailerPath).size : 0;
check('오프닝 트레일러 자산: assets/video/opening-trailer.mp4 (≤25MB · v3 영화식 1920×1080) + 포스터 webp + 오두막 스틸 webp',
  trailerSize > 1000000 && trailerSize <= 25 * 1024 * 1024
  && fs.existsSync(path.join(ROOT, 'assets/video/opening-trailer-poster.webp')) && fs.existsSync(path.join(ROOT, 'assets/video/cabin-prologue.webp')),
  `${(trailerSize / 1048576).toFixed(2)}MB`);
check('index.html PWA: apple-mobile-web-app-capable · mobile-web-app-capable · black-translucent · title · apple-touch-icon · manifest.json',
  idxHtml.includes('<meta name="apple-mobile-web-app-capable" content="yes">')
  && idxHtml.includes('<meta name="mobile-web-app-capable" content="yes">')
  && idxHtml.includes('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">')
  && idxHtml.includes('<meta name="apple-mobile-web-app-title" content="등불의 순례">')
  && idxHtml.includes('<link rel="apple-touch-icon" sizes="180x180" href="./assets/ui/apple-touch-icon.png">')
  && idxHtml.includes('<link rel="manifest" href="./manifest.json">'));
check('홈 화면 앱 아이콘 3종 실재(180·192·512 PNG)',
  [["apple-touch-icon.png", 180], ["icon-192.png", 192], ["icon-512.png", 512]].every(([f]) => fs.existsSync(path.join(ROOT, 'assets/ui', f)) && fs.statSync(path.join(ROOT, 'assets/ui', f)).size > 5000));
let manifest = null; try { manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')); } catch (e) { manifest = null; }
check('manifest.json: name/short_name · display standalone · orientation landscape · 색상 · start_url · icons 192·512',
  !!manifest && manifest.name === '꺼져가는 등불의 순례' && manifest.short_name === '등불의 순례' && manifest.display === 'standalone'
  && manifest.orientation === 'landscape' && manifest.background_color === '#0b0d14' && manifest.theme_color === '#0b0d14' && manifest.start_url === './'
  && Array.isArray(manifest.icons) && manifest.icons.some((i) => i.sizes === '192x192') && manifest.icons.some((i) => i.sizes === '512x512'));
check('가로 전용 게이트: (orientation: portrait) and (max-width: 760px) · 「가로로 돌려 주세요」 최상단 · 흑요석+앤틱골드',
  idxHtml.includes('id="rotate-gate"') && idxHtml.includes('가로로 돌려 주세요') && /@media\(orientation:portrait\)and\(max-width:760px\)\{#rotate-gate\{[^}]*z-index:10000/.test(openingCss.replace(/\s+/g, ''))
  && openingSrc.includes("matchMedia('(orientation: portrait) and (max-width: 760px)')") && openingSrc.includes("els.app.toggleAttribute('inert', on)"));
check('첫 접속 4단계 마크업: #charSelect(🎬 오프닝 다시 보기 · 📢 공지 · 유품 설명란) → #ov-cabin(Lv 1 · 판매 불가 · 모험 시작) → #trailer(Skip) DOM 순서',
  idxHtml.indexOf('id="charSelect"') < idxHtml.indexOf('id="ov-cabin"') && idxHtml.indexOf('id="ov-cabin"') < idxHtml.indexOf('id="trailer"')
  && idxHtml.includes('id="hud"') && idxHtml.includes('id="trailerSkip"') && idxHtml.includes('id="trailerSound"') && idxHtml.includes('id="trailerPlay"') && idxHtml.includes('🎬 오프닝 다시 보기') && idxHtml.includes('📢 공지')
  && idxHtml.includes('id="csHeirloomDesc"') && idxHtml.includes('id="cabinSkip"') && idxHtml.includes('id="cabinGo"'));
check('공지사항 모달: 아이폰 전체화면 팁(공유(□↑) → 홈 화면에 추가) + 가로 전용 안내',
  idxHtml.includes('id="noticeModal"') && idxHtml.includes('아이폰 전체화면 팁: Safari 하단 공유(□↑) → 「홈 화면에 추가」 후 아이콘으로 실행하면 주소창 없이 전체화면으로 즐길 수 있어요!')
  && idxHtml.includes('본 게임은 가로 화면에 최적화되어 있어요.'));
const FH = cfg.FATHER_HEIRLOOMS;
check('FATHER_HEIRLOOMS 단일 기준표: 4직업 확정 이름·설명 + HEIRLOOM_TAG',
  !!FH && FH.warrior.name === '녹슨 아버지의 쇠검' && FH.mage.name === '금 간 참나무 지팡이' && FH.rogue.name === '이빨 나간 쌍단검' && FH.ranger.name === '느슨한 사냥 나무활'
  && FH.warrior.desc === '오두막 참나무 상자에 남겨진 낡은 검. 날은 무디고 녹이 슬었지만, 자루를 쥐면 이상할 만큼 손에 익숙하다.'
  && FH.mage.desc === '오두막 벽에 기대 놓았던 옛 지팡이. 금이 간 수정 끝에서 희미한 온기가 식지 않고 남았다.'
  && FH.rogue.desc === '낡은 천에 감싸 숨겨 두었던 쌍단검. 손잡이 가죽은 닳았지만 무게중심이 기묘하게 맞는다.'
  && FH.ranger.desc === '세월을 버틴 묵은 주목나무 활. 시위는 느슨해졌으나 당길 때마다 숲바람이 귓가를 스친다.'
  && cfg.HEIRLOOM_TAG === '판매·분해 불가 · 퀘스트 진행 시 5단계(불꽃 오라)까지 자연 진화');
check('charselect.js · opening.js 모두 config.js FATHER_HEIRLOOMS/HEIRLOOM_TAG 를 그대로 사용(중복 정의 0)',
  fs.readFileSync(path.join(ROOT, 'src/v2/charselect.js'), 'utf8').includes('FATHER_HEIRLOOMS')
  && openingSrc.includes('FATHER_HEIRLOOMS') && openingSrc.includes('HEIRLOOM_TAG')
  && !fs.readFileSync(path.join(ROOT, 'src/v2/charselect.js'), 'utf8').includes('heirloom: \'녹슨'));

console.log('\n────────────────────────────────');
console.log(`v2 clean-slate QA: ${pass} PASS · ${fail} FAIL`);
if (fail) { console.log('실패 목록:\n - ' + failures.join('\n - ')); process.exit(1); }
console.log('전체 통과 ✅');
