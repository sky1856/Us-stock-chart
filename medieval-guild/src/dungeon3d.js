// dungeon3d.js — 《다크 솔트》 심연 던전 3D 핵앤슬래시 엔진(Three.js + UnrealBloomPass).
// 쿼터뷰 실시간 전투: 아셀(기사) 이동·기본 공격·화염 휠윈드·지옥불 강타·돌진 방패·피의 함성·물약,
// 스켈레톤 전사/궁수/챔피언·타락한 악마·거대 뿔 악마 보스 아즈고라스, 3층 던전(지하묘지·피의 회랑·불타는 심연 제단),
// 바닥 등급별 빛기둥 전리품·보스 예고 장판·광폭화. 상태 반영은 전부 opts.onIntent(순수 fsm)로 넘긴다.
// Math.random 금지 — 연출 난수도 시드 PRNG(visualRand)만 쓴다.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
// v4.8.3 (?v=79) — 아트 폴리시: 이끼·GPU풀·모서리 림·FXAA+감성 그레이드 · iOS LDR FXAA 파이프라인
import * as TownArtV48 from './dungeon/town_art_polish_v48.js';
import * as Rules from './dungeon/rules.js';
// ?v=89 — 입장 안전 반경·유예·어글 반경(순수 모듈) · 오버레이 일시정지 frozen 판정(순수 모듈)
import * as EntrySafety from './dungeon/entry_safety_v49.js';
// ?v=89 (DOT RECHECK #7993559286) — marker rect 무효화 감시자(리스너·MutationObserver) attach/detach 수명주기(순수 모듈)
import * as MarkerLifecycle from './dungeon/marker_lifecycle_v49.js';
import { resolveEngineFrozen, combatClockDt, presentationClockDt } from './dungeon/ui_pause_gate_v49.js';
import * as Physics from './dungeon/physics3d.js';
import * as ShaderFx from './dungeon/shader_fx.js';
import { createForge } from './dungeon/asset_forge.js';
import { createTavern } from './dungeon/asset_tavern.js';
import { createStash } from './dungeon/asset_stash.js';
import { createGateWaypoint } from './dungeon/asset_gate_waypoint.js';
import { buildFieldBiome } from './dungeon/field_biomes.js';
import { createProjectilePool3D } from './dungeon/projectile_pool3d.js';
// v4.4 — 묵직한 타격감(충격파 링·먼지·스파크·섬광·히트스탑 등급) 본편 이식
import { createImpactVfx, impactTierFor } from './dungeon/vfx_impact_v44.js';
// v4.4 — 히트스탑과 전투 시계 분리(애니메이션·VFX 연출만 동결)
import { stepHitstop } from './dungeon/hitstop_clock.js';
// v4.4 — 타격 중 이동 감속 타이머(전투 시계 dt 전용 · 히트스탑 중 연장 금지)
import { createMoveSlow, resetMoveSlow, moveSlowMultiplier, stepMoveSlow } from './dungeon/move_slow.js';
// Batch 7 (v4.1) — 아르덴 성 마을 3D v4.1 풀 리모델링 모듈(광장·소품·NPC 3D). work/town-v4-upgrade 원본을 그대로 편입.
import { createPlaza, createGoddessShrine, createOuterScenery } from './dungeon/town_plaza_v4.js';
// v4.5 — 아르덴 성 큰 실사 마을(확정 시안 기반): S자 흙길·고대 석판 광장·중세 건물 8채·돌 우물·가로등·포탈/성문
import { createLargeTown, TOWN_V45_LAYOUT } from './dungeon/town_v45.js';
// v95 — 5구역 마을 리모델링: 실내 3곳(여관·대장간·보급소) 진입 프롬프트 문구 기준표
import * as VillageInteriors95 from './dungeon/village_interiors_v95.js';
import { createForgeProps, createTavernProps, createGateProps } from './dungeon/town_props_v4.js';
import { createChocoGoddess, createBran, createKorvan, createRia } from './dungeon/town_npcs_v4.js';
import { setMaxAnisotropy as setTownAnisotropy, resetQuality as resetTownQuality } from './dungeon/town_core_v4.js';
// v4.3 — 주인공 3D 히어로(다크초코 3D 엔진 v4.3 경량 LOD · 23관절 · 5소켓 · 3D 검기 VFX)
import { createHero3D, disposeHeroAssets } from './dungeon/hero3d_v43.js';
// v4.7.1 — 전 액터 3D 관절 교체(동료·마을 NPC·AI 모험가·해골/악마/보스) · 22본 스켈레톤 · 6.5~7등신 비례
import * as Actors3DV47 from './dungeon/darkchoco_actors_3d_v47.js';
// ?v=86 — 몬스터·동료 3D 디테일 고도화(다층 파츠·재질 대비·PC/모바일 LOD·fitScale) — 본편 배선 어댑터(대상 12종만 부착 · 그 외 fail-closed)
import { wireMonsterAllyDetailV86, bindActorFresnelCleanup } from './dungeon/monster_ally_detail_v86_wiring.js';
// v4.6/v4.7 DARK ENGINE 본편 통합 — 지형 스플래팅·IBL·블롭그림자·실사 물·풀/바위 레이어·날씨/환경음·빛내림/비네팅/FPS방어기·전투 FX·코어 클록·AI 길찾기
import * as SplatIBL from './dungeon/darkchoco_splat_ibl_v46.js';
import * as WaterV47 from './dungeon/darkchoco_water_v47.js';
import * as WorldLodV47 from './dungeon/darkchoco_world_lod_v47.js';
// v91 — 아르덴 성 거점(마을) '따뜻한 휴식 공간' 초지·입체 풀·따뜻한 톤 기준표(순수 모듈 · 마을 전용 · 던전 테마 무변경)
import * as VillageMeadow91 from './dungeon/village_meadow_v91.js';
import * as WeatherV47 from './dungeon/darkchoco_weather_v47.js';
import * as PostFxV47 from './dungeon/darkchoco_postfx_gov_v47.js';
import * as CombatFxV47 from './dungeon/darkchoco_combat_fx_v47.js';
import * as CoreV46 from './dungeon/darkchoco_core_v46.js';
import * as NavBridgeV47 from './dungeon/darkchoco_nav_bridge_v47.js';
// v4.8 — 다크초코 3D 엔진 통합: 렌더·PCF 그림자·대기·GPU 잎 바람 / 전투 타격감·프레넬·머터리얼 캐시 /
//   1드로우콜 데미지 아틀라스·3D 거리 마커·미니맵 레이더 / GPU 파티클·잔상·발자국 /
//   3D 공간 오디오·동적 BGM·iOS 첫 터치 언락 / 프레임 오케스트레이터(p95 티어)·프리로드 / 카메라 오클루전·클램프·터치 피킹 /
//   타겟 붉은 외곽선·실사 나무 3종 / CC0 GLB 로더·UAL 7등신 PBR 영웅
import * as RenderV48 from './dungeon/darkchoco_render_v48.js';
import * as CombatFeelV48 from './dungeon/darkchoco_combat_feel_v48.js';
import * as SpatialUiV48 from './dungeon/darkchoco_spatial_ui_v48.js';
import * as GpuVfxV48 from './dungeon/darkchoco_gpu_particles_v48.js';
import * as AudioV48 from './dungeon/darkchoco_audio_v48.js';
import * as CoordinatorV48 from './dungeon/darkchoco_coordinator_v48.js';
import * as CamPickV48 from './dungeon/darkchoco_camera_picking_v48.js';
import * as VisualsV48 from './dungeon/darkchoco_v48_visuals.js';
import * as GlbV48 from './dungeon/darkchoco_glb_loader_v48.js';
import * as UalHeroV48 from './dungeon/ual_pbr_hero_v48.js';
import { GLTFLoader as GLTFLoaderESM } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtilsESM from 'three/addons/utils/SkeletonUtils.js';
// v4.8.2 — 1막 완전 통합 브리지(스토리 10챕터·의뢰 15종·주민 12명·성소 축복·3D 컷신 4종·아즈고라스 3페이즈·에필로그)
import * as Act1BridgeV48 from './dungeon/act1_full_bridge_v48.js';
// ?v=93 — ASTRA 모바일 최적화 4종(Post-FX 예산·GPU 부하 예측·인스턴스 업로드·셰이더 변형 중복 제거) 본편 실배선 어댑터(실패 시 기존 경로 유지)
import { createAstraMobileOptV93 } from './dungeon/darkchoco_astra_mobile_opt_v93.mjs';
// ?v=93 — 타격감 혁명(Hit-feel: 히트스톱 구간표·방향 셰이크·피격 플래시·크리티컬 슬로우/링) + 원테이크 시네마틱 진입·보스 레터박스(실패 시 기존 V48.feel 경로 유지)
import { createHitFeelV93, createEntryCinematicV93, createEntryVignetteOverlay, createBossIntroV93, attachSkipInput, shouldYieldBossIntroToExisting, getActiveSkipInputCount } from './dungeon/darkchoco_hitfeel_v93.mjs';
// ?v=89 — 1막 게임성 보완(M9 디버그 처치 대미지 표기 가드)
import * as Act1FixV89 from './dungeon/act1_gameplay_fix_v89.js';
// v4.9 (?v=84) — 다크초코 3D 엔진 v4.9(13~24탄) 12모듈 + ASTRA 어댑터 5종 안전 통합 브리지(기능별 try/catch · 실패 시 v83 경로 유지)
import { createV49Bridge } from './dungeon/darkchoco_v49_bridge.js';
// ?v=92 — ASTRA GPU 화질 패스 4종(AO·SSR·볼류메트릭·주기 머티리얼) 본편 실배선 어댑터(던전 테마 한정 · 실패 시 기존 경로 유지)
import { createAstraGpuPasses } from './dungeon/darkchoco_astra_gpu_passes_v92.mjs';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;
// 핫픽스 — 카메라를 뒤로 빼고(21~22.5m) 하늘을 넣으면서 사람이 건물·분수 대비 거인처럼 보이지 않게 1.45 → 1.12 로 되돌림
const VILLAGE_ACTOR_SCALE = 1.12;
const ACTOR_SCALE_ALL = 1.12;
// 핫픽스 — 지면 레이어(스플랫 바닥 0 기준) Y 간격 ≥ 0.025m: 블롭 그림자 → 물 → 데칼 → 빛내림 순으로 층을 분리해 z-fighting·밝기 스파이크를 막는다.
const V47_LAYER_Y = Object.freeze({ blob: 0.055, waterVillage: 0.080, waterField: 0.085, waterDungeon: 0.080, decal: 0.120, godray: 0.060 });
// v4.8.1 — 하늘 팔레트(ACES 노출 1.55 통과 후 목표 톤). 마을·야외 필드는 맑고 탁 트인 푸른 하늘:
//   천정 깊은 코발트/세룰리안(#1a5bc4) → 중간 하늘(#4b96e0) → 지평선 밝은 스카이 블루·따뜻한 안개(#b4dced).
//   field2(지옥 성채·아즈고라스 보스 아레나)는 어둡고 붉은 하늘 그대로 유지.
//   cloud = 구름 레이어 차단 임계값(작을수록 구름 많음, 0 = 끔) · cloudLit/cloudShade = 구름 밝은/그늘 색(블룸 임계 0.72 미만 휘도)
// v4.8.3 (?v=79) — 감성·서정 회화 톤: 채도 한 톤 눌린 푸른 하늘(코발트 원색 → 차분한 세룰리안·스카이) + 샴페인 햇살·구름
const V47_SKY_PALETTES = Object.freeze({
  // v91 — 마을(휴식 공간)은 따뜻한 노을·황혼 하늘(아트 디렉션: 던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌). 야외 field 팔레트는 그대로.
  village: Object.freeze(Object.assign({}, VillageMeadow91.VILLAGE_WARM_THEME.sky)),
  field0: Object.freeze({ zenith: 0x2a4278, mid: 0x2f68bc, horizon: 0x66a0d4, ground: 0x627b92, sun: 0xffe4c4, sunDir: [-0.35, 0.52, 0.78], glow: 0.32, cloud: 0.47, cloudOpacity: 0.91, cloudLit: 0xc4d7ea, cloudShade: 0x8899b2 }),
  field1: Object.freeze({ zenith: 0x2a4278, mid: 0x2f68bc, horizon: 0x66a0d4, ground: 0x627b92, sun: 0xffe4c4, sunDir: [-0.35, 0.52, 0.78], glow: 0.32, cloud: 0.49, cloudOpacity: 0.88, cloudLit: 0xc4d7ea, cloudShade: 0x8899b2 }),
  field2: Object.freeze({ zenith: 0x22100f, mid: 0x62281d, horizon: 0xb0693e, ground: 0x2a100b, sun: 0xffa25e, sunDir: [-0.40, 0.22, -0.89], glow: 0.55, cloud: 0, cloudOpacity: 0, cloudLit: 0x000000, cloudShade: 0x000000 }),
});
// v4.8 — 실사 나무 3종(참나무·소나무·자작나무) 마을 외곽 고리 배치(기존 arden 숲 17그루와 겹치지 않는 바깥 좌표)
const V48_TREE_LAYOUT = Object.freeze([
  Object.freeze({ x: -30.4, z: -1.2, species: 'oak', scale: 1.05, seed: 4801 }),
  Object.freeze({ x: 29.8, z: 12.4, species: 'oak', scale: 1.0, seed: 4802 }),
  Object.freeze({ x: 29.6, z: -11.8, species: 'pine', scale: 1.05, seed: 4803 }),
  Object.freeze({ x: -29.4, z: 16.6, species: 'pine', scale: 0.95, seed: 4804 }),
  Object.freeze({ x: 1.8, z: 25.4, species: 'birch', scale: 0.95, seed: 4805 }),
]);
// v4.7 — 스플랫 마스크용 결정론적 정수 해시 노이즈(Math.random 금지)
function v47Fract(x) { return x - Math.floor(x); }
function v47Hash2(x, y) { const px = v47Fract(x * 127.1); const py = v47Fract(y * 311.7); const d = px * (px + 45.32) + py * (py + 45.32); return v47Fract((px + d) * (py + d)); }
function v47Noise(x, y) { const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); const a = v47Hash2(ix, iy), b = v47Hash2(ix + 1, iy), c = v47Hash2(ix, iy + 1), d = v47Hash2(ix + 1, iy + 1); const t = a + (b - a) * fx, u = c + (d - c) * fx; return t + (u - t) * fy; }
function v47Fbm(x, y) { let v = 0, a = 0.55; for (let k = 0; k < 3; k++) { v += a * v47Noise(x, y); x = x * 2.07 + 13.1; y = y * 2.07 + 7.7; a *= 0.5; } return v; }
function v47Rng32(a) { let s = (a >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function v47SegDist(px, pz, ax, az, bx, bz) { const pax = px - ax, paz = pz - az, bax = bx - ax, baz = bz - az; const h = clamp((pax * bax + paz * baz) / Math.max(1e-6, bax * bax + baz * baz), 0, 1); return Math.hypot(pax - bax * h, paz - baz * h); }
function v47Sstep(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

/* 연출 전용 시드 PRNG (게임 상태와 무관) */
let _vseed = 0x2f6e2b1;
function vr() {
  _vseed = (_vseed * 1664525 + 1013904223) >>> 0;
  return _vseed / 4294967296;
}
const vrange = (a, b) => a + vr() * (b - a);

/* ── 캔버스 절차 텍스처 ─────────────────────────────────── */
function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeGlowTex(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,160,60,0.55)') {
  return canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, mid);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeFlameTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.68, 4, w / 2, h * 0.62, w * 0.48);
    g.addColorStop(0, 'rgba(255,250,220,1)');
    g.addColorStop(0.25, 'rgba(255,196,90,0.95)');
    g.addColorStop(0.55, 'rgba(255,110,24,0.7)');
    g.addColorStop(1, 'rgba(120,20,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(w / 2, 6);
    ctx.bezierCurveTo(w * 0.78, h * 0.4, w * 0.86, h * 0.78, w / 2, h * 0.96);
    ctx.bezierCurveTo(w * 0.14, h * 0.78, w * 0.22, h * 0.4, w / 2, 6);
    ctx.fill();
  });
}

function makeSwirlTex() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.translate(w / 2, h / 2);
    for (let i = 0; i < 5; i++) {
      ctx.rotate((Math.PI * 2) / 5);
      ctx.strokeStyle = 'rgba(255,150,50,' + (0.35 + i * 0.1) + ')';
      ctx.lineWidth = 10 + i * 3;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.34, 0.15, 1.85);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, w * 0.5);
    g.addColorStop(0, 'rgba(255,220,140,0.55)');
    g.addColorStop(0.5, 'rgba(255,120,30,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * 0.5, 0, Math.PI * 2); ctx.fill();
  });
}

function makeFloorTex(theme) {
  return canvasTex(1024, 1024, (ctx, w, h) => {
    const base = theme === 'abyss' ? '#5c483c' : theme === 'corridor' ? '#564e4a' : theme === 'village' ? '#5e6270' : '#66615a';
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const cell = 128;
    for (let gy = 0; gy < h / cell; gy++) {
      for (let gx = 0; gx < w / cell; gx++) {
        const n = 0.9 + vr() * 0.3;
        const r = (theme === 'corridor' ? 144 : theme === 'village' ? 130 : 138) * n, g = (theme === 'corridor' ? 126 : theme === 'village' ? 134 : 128) * n, b = (theme === 'corridor' ? 120 : theme === 'village' ? 152 : 116) * n;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        const off = (gy % 2) * (cell / 2);
        ctx.fillRect(((gx * cell + off) % w) + 4, gy * cell + 4, cell - 8, cell - 8);
        const gr = ctx.createLinearGradient(gx * cell + off, gy * cell, gx * cell + off + cell, gy * cell + cell);
        gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.24)');
        ctx.fillStyle = gr; ctx.fillRect(((gx * cell + off) % w) + 4, gy * cell + 4, cell - 8, cell - 8);
        for (let k = 0; k < 18; k++) {
          ctx.fillStyle = `rgba(${vr() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + vr() * 0.05})`;
          ctx.fillRect(((gx * cell + off) % w) + 6 + vr() * (cell - 16), gy * cell + 6 + vr() * (cell - 16), 2 + vr() * 10, 1 + vr() * 3);
        }
        // 균열
        if (vr() < 0.42) {
          ctx.strokeStyle = 'rgba(8,6,4,0.68)'; ctx.lineWidth = 1.5;
          ctx.beginPath();
          let px = gx * cell + vr() * cell, py = gy * cell + vr() * cell;
          ctx.moveTo(px, py);
          for (let k = 0; k < 4; k++) { px += vrange(-22, 22); py += vrange(-22, 22); ctx.lineTo(px, py); }
          ctx.stroke();
        }
        if (theme === 'corridor' && vr() < 0.16) {
          ctx.fillStyle = 'rgba(92,12,12,0.5)';
          ctx.beginPath(); ctx.ellipse(gx * cell + 64, gy * cell + 64, 26 + vr() * 22, 18 + vr() * 14, vr() * 3, 0, Math.PI * 2); ctx.fill();
        }
        if (theme === 'village' && vr() < 0.2) {
          ctx.fillStyle = 'rgba(30,60,34,0.16)';
          ctx.beginPath(); ctx.arc(gx * cell + vr() * cell, gy * cell + vr() * cell, 10 + vr() * 20, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    // 이끼·때
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = `rgba(${theme === 'abyss' ? '255,120,40' : '20,26,20'},${0.04 + vr() * 0.06})`;
      const rr = 3 + vr() * 20;
      ctx.beginPath(); ctx.arc(vr() * w, vr() * h, rr, 0, Math.PI * 2); ctx.fill();
    }
  }, 8, 6);
}

function makeWallTex(theme) {
  return canvasTex(1024, 512, (ctx, w, h) => {
    const base = theme === 'abyss' ? '#5a4036' : theme === 'village' ? '#585b69' : '#5a554c';
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const bh = 64, bw = 160;
    for (let row = 0; row < h / bh; row++) {
      const off = (row % 2) * (bw / 2);
      for (let col = -1; col < w / bw + 1; col++) {
        const n = 0.86 + vr() * 0.32;
        const r = (theme === 'abyss' ? 136 : theme === 'village' ? 120 : 124) * n, g = (theme === 'abyss' ? 102 : theme === 'village' ? 120 : 116) * n, b = (theme === 'abyss' ? 90 : theme === 'village' ? 136 : 108) * n;
        ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
        ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
        const gr = ctx.createLinearGradient(0, row * bh, 0, row * bh + bh);
        gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.22)');
        ctx.fillStyle = gr; ctx.fillRect(col * bw + off + 3, row * bh + 3, bw - 6, bh - 6);
      }
    }
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = 'rgba(8,6,4,0.5)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); let px = vr() * w, py = vr() * h; ctx.moveTo(px, py);
      for (let k = 0; k < 4; k++) { px += vrange(-18, 18); py += vrange(-12, 12); ctx.lineTo(px, py); }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(0, 0, w, 48);
  }, 4, 1);
}

function makeRuneTex() {
  // 광장 중앙 고딕 룬 문양 — 이중 원·별·룬 문자
  return canvasTex(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    ctx.strokeStyle = 'rgba(255,206,120,0.95)'; ctx.fillStyle = 'rgba(255,206,120,0.95)';
    for (const [r, lw] of [[240, 7], [214, 3], [150, 4], [86, 3]]) { ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.lineWidth = 4;
    for (let sdx = 0; sdx < 2; sdx++) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI * 2 + sdx * Math.PI / 4 - Math.PI / 2; const x = cx + Math.cos(a) * 208, y = cy + Math.sin(a) * 208; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
    ctx.font = 'bold 26px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const runes = 'ᚦᚠᚢᛚᛞᚩᚱᛉᛊᛏᛒᛖᛗᛜᛟᚲᚷᚹᚺᚾᛁ';
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; ctx.save(); ctx.translate(cx + Math.cos(a) * 182, cy + Math.sin(a) * 182); ctx.rotate(a + Math.PI / 2); ctx.fillText(runes[i % runes.length], 0, 0); ctx.restore(); }
    ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx, cy - 66); ctx.lineTo(cx + 44, cy); ctx.lineTo(cx, cy + 66); ctx.lineTo(cx - 44, cy); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,40,0.85)'; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fill();
  });
}

function makeSmokeTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(200,200,210,0.55)'); g.addColorStop(0.5, 'rgba(150,150,165,0.25)'); g.addColorStop(1, 'rgba(80,80,90,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

function makeLavaTex() {
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#180602'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const x = vr() * w, y = vr() * h, r = 8 + vr() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(255,220,120,0.95)');
      g.addColorStop(0.35, 'rgba(255,120,25,0.8)');
      g.addColorStop(1, 'rgba(60,10,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // 굳은 암각
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(14,6,4,0.85)';
      ctx.beginPath();
      ctx.ellipse(vr() * w, vr() * h, 6 + vr() * 16, 4 + vr() * 10, vr() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }, 6, 6);
}

function ringTex() {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.5);
    g.addColorStop(0, 'rgba(255,90,20,0)');
    g.addColorStop(0.72, 'rgba(255,90,20,0.85)');
    g.addColorStop(0.86, 'rgba(255,190,90,0.95)');
    g.addColorStop(1, 'rgba(255,60,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); ctx.fill();
  });
}

function makeCrackTex() {
  // 적중 지면 균열 — 방사형으로 뻗는 검은 금과 가장자리 불똥
  return canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.48);
    g.addColorStop(0, 'rgba(255,220,150,0.9)');
    g.addColorStop(0.25, 'rgba(255,140,50,0.55)');
    g.addColorStop(1, 'rgba(255,80,10,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, w * 0.48, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(8,4,2,0.9)'; ctx.lineCap = 'round';
    for (let i = 0; i < 11; i += 1) {
      const a = (i / 11) * Math.PI * 2 + vr() * 0.4;
      const len = w * (0.24 + vr() * 0.26);
      ctx.lineWidth = 2 + vr() * 3;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6);
      let px = cx, py = cy, ang = a;
      for (let k = 0; k < 4; k += 1) { ang += (vr() - 0.5) * 0.7; px += Math.cos(ang) * (len / 4); py += Math.sin(ang) * (len / 4); ctx.lineTo(px, py); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,170,80,0.55)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6); ctx.lineTo(cx + Math.cos(a) * len * 0.8, cy + Math.sin(a) * len * 0.8); ctx.stroke();
      ctx.strokeStyle = 'rgba(8,4,2,0.9)';
    }
  });
}

function beamTex() {
  return canvasTex(64, 256, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const s = ctx.createLinearGradient(0, 0, w, 0);
    s.addColorStop(0, 'rgba(0,0,0,1)'); s.addColorStop(0.5, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = s; ctx.fillRect(0, 0, w, h);
  });
}

/* ── Three.js 기본 ───────────────────────────────────────── */
const ENEMY_DEF = { skeleton_warrior: 2, skeleton_archer: 1, skeleton_champion: 5, corrupted_demon: 4, azgorath: 10 };
const BOSS_PATTERN = { sweepRange: 5.0, sweepArc: 1.25, sweepWindup: 0.62, sweepDmg: 27, eruptionDmg: 30, eruptionRadius: 2.25, eruptionWindup: 1.45, eruptionCd: 6.2, chargeDmg: 30 };

export function createDungeon(canvas, opts = {}) {
  const reduced = !!opts.reducedMotion;
  // Batch 7 (v4.1) — 마을 v4.1 에셋 모바일 Device Tier: 터치 기기 + (작은 화면 또는 저사양)이면 경량 설정(라이트/안개/비등방성 축소)
  const DEVICE_TIER = (function () {
    try {
      if (opts.deviceTier === 'mobile' || opts.deviceTier === 'desktop') return opts.deviceTier;
      if (typeof window === 'undefined') return 'desktop';
      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const small = Math.min(window.innerWidth || 1280, window.innerHeight || 800) <= 520;
      const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8;
      const mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8;
      if (coarse && (small || cores <= 4 || mem <= 4)) return 'mobile';
    } catch (e) { /* noop */ }
    return 'desktop';
  })();
  const MOBILE_TIER = DEVICE_TIER === 'mobile';
  // 핫픽스 — iOS Safari(아이폰·아이패드, iPadOS 데스크톱 UA 의 Mac+터치 포함) 판별.
  //   iOS WebGL 은 EffectComposer(HalfFloat RT)+UnrealBloomPass 합성 경로에서 전체 화면이 번쩍거린다.
  //   UA 로 확실히 iOS 인 기기는 rtProbe 결과와 무관하게 합성 경로를 만들지 않고 직결 렌더한다.
  const IS_IOS = (function () {
    try {
      if (typeof navigator === 'undefined') return false;
      const ua = String(navigator.userAgent || '');
      if (/iPad|iPhone|iPod/.test(ua)) return true;
      const touch = Math.max(navigator.maxTouchPoints || 0, navigator.msMaxTouchPoints || 0);
      if (/Macintosh/.test(ua) && (touch > 1 || (typeof document !== 'undefined' && 'ontouchend' in document && touch > 0))) return true;
    } catch (e) { /* noop */ }
    return false;
  })();
  const VILLAGE_V4_NIGHT = 0.62; // 거점 마을 밤 톤(0=낮, 1=밤) — v4.1 에셋 setNight 값
  // v4.8.3 (?v=79) — 픽셀비 상한: 핸드폰 발열 억제를 위해 1.5 상한 유지(1.35~1.5 사이),
  //   대신 FXAA + 풀 텍스처(LinearFilter·밉맵)로 계단·픽셀레이션을 잡는다.
  const PIXEL_RATIO_CAP = 1.5;
  // Batch 2(비율 조화) — 세계(건물·문·바닥 타일·시설·캐릭터·몬스터·이펙트)를 하나로 묶어 1.5배.
  // 상대 비율은 그대로라 어색하지 않고, 카메라를 0.62~0.69배로 당겨 캐릭터가 화면 중앙에서 크게 보인다.
  const WORLD_SCALE = 1.5;
  const fxEl = opts.fxEl || null;
  const onIntent = opts.onIntent || (() => {});
  const onHud = opts.onHud || (() => {});
  const onSfx = opts.onSfx || (() => {});
  const onDenied = opts.onDenied || (() => {});
  const onToggleInventory = opts.onToggleInventory || (() => {});
  const onHurt = opts.onHurt || (() => {});

  let renderer;
  try {
    // v4.3 — iOS/모바일 Safari 검은 화면 깜박임 차단: 모바일은 MSAA(antialias)·보존 버퍼(preserveDrawingBuffer)를 꺼
    //        프레임버퍼 메모리·복사 비용을 줄인다(데스크톱은 기존 유지).
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: !MOBILE_TIER, alpha: false, powerPreference: 'high-performance',
      preserveDrawingBuffer: !MOBILE_TIER, stencil: false, depth: true
    });
  } catch (e) {
    return null;
  }
  // v4.3 — 모바일은 렌더 해상도 상한을 낮춰 프레임버퍼·블룸 비용을 덜어낸다.
  // v4.8.3 — 아이폰 '네모칸' 제보: 1.25 → 1.5 상한(발열 억제 선)으로 올려 선명도 확보(모바일 1.35~1.5 · 데스크톱 1.5).
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_CAP));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.55;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06070b);
  scene.fog = new THREE.FogExp2(0x080a10, 0.012);
  // 핫픽스 — near 를 0.1 → 1.0 으로 올려 21~22m 원거리 아이소메트릭 뷰의 깊이 버퍼 정밀도를 확보한다(z-fighting·번쩍임 차단).
  // v91 — 쿼터뷰 줌 아웃: 초기 FOV 를 실내 기본값 44° 로 맞춘다(런타임 wantFov 와 일치).
  const camera = new THREE.PerspectiveCamera(44, 1, 1.0, 220);
  camera.position.set(0, 15.5, 12.5);

  /* ?v=92 — ASTRA GPU 화질 패스 4종 실배선(던전 테마 · PC WebGL2 · composer 활성 시에만 동작, 그 외 즉시 기존 경로 폴백).
     어댑터는 지연 초기화라 여기서는 훅만 묶는다 — 실패해도 게임·기존 렌더 경로는 그대로. */
  const V92 = { passes: null, lastErr: null, composerAttached: 0 };
  try {
    V92.passes = createAstraGpuPasses(THREE, renderer, {
      getTheme: () => (cfg ? cfg.theme : null),
      isMobile: () => IS_IOS || MOBILE_TIER,
      isLowEnd: () => !!(V48.deviceProfile && V48.deviceProfile.lowEnd),
      canUseComposer: () => !!(composer && bloom && !basicFallback),
      getFloorMaterial: () => (floorMeshRef && floorMeshRef.material ? floorMeshRef.material : null),
      getWorldScale: () => (typeof WORLD_SCALE === 'number' ? WORLD_SCALE : 1),
      getVolumeLight: () => ({ x: playerObj.x * WORLD_SCALE, y: 1.35 * WORLD_SCALE, z: playerObj.z * WORLD_SCALE }),
    });
  } catch (e) { V92.passes = null; V92.lastErr = 'init:' + String(e && e.message || e); }

  let composer = null, bloom = null, basicFallback = false, composerRT = null;
  // v4.8.3 (?v=79) — 안티앨리어싱·감성 그레이드 · iOS LDR FXAA
  let fxaaPass = null;                 // 컴포저 끝 FXAA+그레이드 ShaderPass(데스크톱·모바일 안드로이드)
  let composerSamples = 0;             // 데스크톱 WebGL2 MSAA samples(4) — 미지원/불가 시 0
  let msaaAvailable = 0;               // 이론 지원 상한(gl.MAX_SAMPLES·WebGL2)
  let postGrade = 1.0;                 // 테마별 감성 그레이드 강도(마을 1.0 · 필드 0.85 · 던전 0.4)
  let iosFxaa = null;                  // iOS 전용 RGBA8 LDR FXAA+ACES 파이프라인(HalfFloat·Bloom 미사용)
  /* ?v=93 — ASTRA 모바일 최적화 4종 실배선(Post-FX 예산 · GPU 부하 예측 · 인스턴스 업로드 · 셰이더 변형 중복 제거).
     실제 합성 패스·업로드·프리워밍에 연결하되, 실패·미지원 시 기존 경로를 그대로 둔다(모든 훅 try/catch). */
  let astraOptBloomScale = 1;                        // bloom 품질 단계 배율(high 1 · low 0.55)
  const astraPostFxSel = { bloom: 'high', fxaa: true, grade: true }; // 현재 적용된 Post-FX 예산 구성(초기값 = 기존 화질)
  // v4.7 — 적응형 FPS 품질 방어기(createAdaptiveQualityGovernor)의 블룸 배율 반영용(초기 buildComposer 호출 전에 선언 — TDZ 방지)
  let qualityBloomMult = 1;
  let bloomBaseStrength = MOBILE_TIER ? 0.38 : 0.46;
  /** ?v=93 옵트인 활성 여부 — 기본 OFF(검증된 기존 경로 유지), ?astra_opt=1 일 때만 참. */
  function astraOptEnabled() {
    try { return !!(V93.opt && V93.opt.flags && V93.opt.flags.enabled); } catch (e) { return false; }
  }
  /** ?v=93 Post-FX 예산 구성을 실제 합성 패스에 반영한다(성공 여부 반환 — 실패를 성공으로 기록하지 않는다). */
  function applyAstraPostFxState() {
    let ok = true;
    try {
      if (!IS_IOS && bloom) {
        astraOptBloomScale = astraPostFxSel.bloom === 'low' ? 0.55 : 1;
        bloom.enabled = astraPostFxSel.bloom !== 'off';
        applyBloomStrength();
        if (bloom.enabled !== (astraPostFxSel.bloom !== 'off')) ok = false;
      }
    } catch (e) { ok = false; }
    try {
      if (fxaaPass && fxaaPass.uniforms) {
        fxaaPass.enabled = !!(astraPostFxSel.fxaa || astraPostFxSel.grade);
        if (fxaaPass.uniforms.uFxaa) fxaaPass.uniforms.uFxaa.value = astraPostFxSel.fxaa ? 1 : 0;
        if (fxaaPass.uniforms.uGrade) fxaaPass.uniforms.uGrade.value = astraPostFxSel.grade ? postGrade : 0;
        if (fxaaPass.enabled !== !!(astraPostFxSel.fxaa || astraPostFxSel.grade)) ok = false;
      }
    } catch (e) { ok = false; }
    try {
      if (IS_IOS && iosFxaa && iosFxaa.active) { iosFxaa.setFxaa(!!astraPostFxSel.fxaa); iosFxaa.setGrade(astraPostFxSel.grade ? postGrade : 0); }
    } catch (e) { ok = false; }
    return ok;
  }
  const V93 = { opt: null, lastErr: null, hitfeel: null, hitfeelErr: null, entry: null };
  try {
    V93.opt = createAstraMobileOptV93(THREE, renderer, {
      isMobile: () => IS_IOS || MOBILE_TIER,
      isLowEnd: () => !!(V48.deviceProfile && V48.deviceProfile.lowEnd),
      getHostFrameStats: () => ({
        frameMs: (V48.lastRawDt || 0) * 1000,
        p95Ms: (V48.frame && Number.isFinite(V48.frame.p95Ms)) ? V48.frame.p95Ms : null,
        tier: V48.frame ? V48.frame.tierName : null,
      }),
      getPostFxInfo: () => ({
        ios: IS_IOS,
        bloomSupported: !IS_IOS && !basicFallback && !!composer && !!bloom,
        fxaaSupported: IS_IOS ? !!(iosFxaa && iosFxaa.active) : !!fxaaPass,
        gradeSupported: IS_IOS ? !!(iosFxaa && iosFxaa.active) : !!fxaaPass,
      }),
      applyPostFx: (selection) => {
        try {
          if (!Array.isArray(selection)) return { applied: false, reason: 'bad-selection' };
          const hasBloom = !IS_IOS && !!bloom;
          const hasFx = !!fxaaPass || (IS_IOS && !!iosFxaa && !!iosFxaa.active);
          if (!hasBloom && !hasFx) return { applied: false, reason: 'no-postfx' };
          const prev = { bloom: astraPostFxSel.bloom, fxaa: astraPostFxSel.fxaa, grade: astraPostFxSel.grade };
          for (const s of selection) {
            if (!s || typeof s !== 'object') return { applied: false, reason: 'bad-selection' };
            if (s.id === 'bloom' && hasBloom) {
              if (s.level !== 'off' && s.level !== 'low' && s.level !== 'high') return { applied: false, reason: 'bad-selection' };
              astraPostFxSel.bloom = s.level;
            } else if (s.id === 'fxaa') astraPostFxSel.fxaa = s.level !== 'off';
            else if (s.id === 'grade') astraPostFxSel.grade = s.level !== 'off';
          }
          const ok = applyAstraPostFxState();
          if (!ok) {
            astraPostFxSel.bloom = prev.bloom; astraPostFxSel.fxaa = prev.fxaa; astraPostFxSel.grade = prev.grade;
            try { applyAstraPostFxState(); } catch (e2) { /* noop */ }
            return { applied: false, reason: 'verify-failed' };
          }
          return { applied: true };
        } catch (e) { return { applied: false, reason: 'host-throw' }; }
      },
      getCap: () => {
        try {
          if (V49.bridge && typeof V49.bridge.capState === 'function') return V49.bridge.capState().effectiveCap;
          return 100;
        } catch (e) { return 100; }
      },
      getScene: () => scene,
      getFloorMaterial: () => (floorMeshRef && floorMeshRef.material ? floorMeshRef.material : null),
      enqueuePrewarm: (id, material, opts) => {
        try {
          if (V49.bridge && typeof V49.bridge.prewarmEnqueue === 'function') return V49.bridge.prewarmEnqueue(id, material, opts);
        } catch (e) { /* noop */ }
        return null;
      },
    });
  } catch (e) { V93.opt = null; V93.lastErr = 'init:' + String(e && e.message || e); }
  /** ?v=93 — 실제 렌더 호출을 GPU 타이머 표본·인스턴스 부분 업로드 flush 로 감싼다(어댑터 없으면 그대로 renderFrame). */
  function renderFrameWithOpt() {
    // ?v=93 기본 OFF(옵트인 전) — 어댑터 훅을 아예 호출하지 않고 기존 renderFrame 경로만 탄다.
    if (!astraOptEnabled()) { renderFrame(); return; }
    try { V93.opt.beforeRender(); } catch (e) { V93.lastErr = 'pre:' + String(e && e.message || e); }
    let gq = null;
    try { gq = V93.opt.beginGpuSample(); } catch (e) { gq = null; }
    let renderOk = false;
    try { renderFrame(); renderOk = true; } finally {
      // 렌더 예외 프레임은 GPU 유효 표본으로 기록하지 않는다(ok=false → 무효 표본).
      if (gq) { try { V93.opt.endGpuSample(gq, renderOk); } catch (e) { V93.lastErr = 'gpuEnd:' + String(e && e.message || e); } }
    }
  }
  // v4.3c — 합성 타깃 검증 상태(실패 원인·마지막 FBO 완결성 코드) — rtHalfFloat 플래그만으로 안전을 판정하지 않는다.
  let rtProbe = 'unchecked';     // unchecked | complete | incomplete | error | no-composer
  let rtProbeStatus = 0;         // gl.checkFramebufferStatus 반환값
  let rtWasIncomplete = false;   // RT 미완결로 블룸을 내렸는지(webglcontextrestored 시 재시도 대상)
  function disposeComposer() {
    const c = composer; composer = null; bloom = null; fxaaPass = null;
    try { if (c && c.dispose) c.dispose(); } catch (e) { /* */ }
  }
  function disableBloom(reason) {
    // 불완전/예외 시 예외를 기다리지 않고 즉시 블룸 없는 기본 renderer.render(scene, camera) 경로로 내린다.
    basicFallback = true;
    rtProbe = reason || 'incomplete';
    if (rtProbe === 'incomplete') rtWasIncomplete = true;
    disposeComposer();
  }
  function buildComposer(samples) {
    // 핫픽스 — IS_IOS 에서는 EffectComposer·UnrealBloomPass·OutputPass 를 아예 생성하지 않는다.
    if (IS_IOS) {
      composer = null; bloom = null; composerRT = null; fxaaPass = null; composerSamples = 0;
      basicFallback = true; rtProbe = 'ios-bypass'; rtProbeStatus = 0;
      return false;
    }
    try {
      // v4.3 — iOS Safari 검은 프레임 깜박임 차단:
      //  ① 합성 렌더타겟을 명시적 HalfFloat(RGBA · 선형 필터 · 깊이 유지 · 스텐실 없음)로 고정(NaN/대역 깨짐 방지)
      //  ② 모바일은 블룸 시작 강도를 낮추고, resize()에서 블룸 해상도를 1/2 로 경량화한다.
      // v4.8.3 — 데스크톱 WebGL2 는 samples:4 MSAA 적용(계단 제거) · 모바일은 MSAA 없이 FXAA 패스로만(발열 억제)
      const useSamples = (samples > 0) ? Math.min(samples, msaaAvailable) : 0;
      const rtOpt = {
        type: THREE.HalfFloatType, format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false
      };
      if (useSamples > 0) rtOpt.samples = useSamples;
      composerRT = new THREE.WebGLRenderTarget(1, 1, rtOpt);
      composerRT.texture.name = 'dg_composer_rt1';
      composer = new EffectComposer(renderer, composerRT);
      composerSamples = useSamples;
      composer.addPass(new RenderPass(scene, camera));
      // ?v=92 — ASTRA GPU 화질 패스 합성 패스(RenderPass 바로 뒤 · 블룸·톤매핑 앞). prepare() 가 비활성이면 enabled=false 로 스킵된다.
      try {
        const astraComposite = (V92.passes && V92.passes.createComposerPass) ? V92.passes.createComposerPass() : null;
        if (astraComposite) { composer.addPass(astraComposite); V92.composerAttached = (V92.composerAttached || 0) + 1; }
      } catch (e) { V92.lastErr = 'composer:' + String(e && e.message || e); }
      bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), MOBILE_TIER ? 0.38 : 0.46, 0.44, 0.80);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      // 초경량 FXAA + 감성 그레이드 1패스(컴포저 끝) — OutputPass(톤맵+sRGB) 뒤에 붙여 계단 현상 제거
      // (?fxaa=0 QA 스위치로 끌 수 있음)
      let _fxaaOn = true; try { _fxaaOn = new URLSearchParams(location.search).get('fxaa') !== '0'; } catch (e) { /* noop */ }
      if (_fxaaOn) {
        fxaaPass = new ShaderPass(TownArtV48.FXAA_GRADE_SHADER);
        fxaaPass.uniforms.uGrade.value = postGrade;
        fxaaPass.uniforms.uFxaa.value = 1.0;
        composer.addPass(fxaaPass);
      } else fxaaPass = null;
      basicFallback = false;
      rtProbe = 'unchecked'; rtProbeStatus = 0;
      // ?v=93 옵트인일 때만 — 새 컴포저 패스에 현재 Post-FX 예산 구성(저 bloom 강도 배율·블룸 강도 포함)을 재적용. OFF 면 기존 경로 그대로.
      if (astraOptEnabled()) applyAstraPostFxState();
      return true;
    } catch (e) {
      composer = null; bloom = null; fxaaPass = null; composerSamples = 0; basicFallback = true;
      rtProbe = 'error'; rtProbeStatus = -1;
      return false;
    }
  }
  /* v4.3c — iOS/iPadOS Safari 는 HalfFloat 타깃 '생성'은 성공해도 실제 WebGL 프레임버퍼가
     FRAMEBUFFER_INCOMPLETE 이면 JS 예외 없이 검은 화면만 그린다.
     그래서 합성 타깃을 실제로 바인딩한 뒤 checkFramebufferStatus 로 사용 가능 여부를 확인하고,
     미지원·불완전이면 예외를 기다리지 않고 즉시 블룸 없는 기본 렌더 경로로 전환한다. */
  function probeComposerRT(soft) {
    if (!composer) { rtProbe = 'no-composer'; return false; }
    let gl = null;
    try { gl = renderer.getContext(); } catch (e) { gl = null; }
    if (!gl || typeof gl.checkFramebufferStatus !== 'function') { rtProbeStatus = -1; if (!soft) disableBloom('error'); return false; }
    const targets = [];
    const addTarget = (rt) => { if (rt && targets.indexOf(rt) < 0) targets.push(rt); };
    try {
      const t1 = composer.renderTarget1 || composerRT;
      const t2 = composer.renderTarget2;
      addTarget(t1);
      addTarget(t2);
    } catch (e) { /* */ }
    /* v4.3c — UnrealBloomPass 내부 HalfFloat RT(밝은 영역 추출 renderTargetBright + 가로/세로 블러 MIP 체인)도
       합성 RT 1·2 와 함께 검증한다. 합성 RT 만 완결이어도 블룸 내부 RT 가 불완전하면 iOS 에서 검은 화면/깨짐이 난다. */
    try {
      if (bloom) {
        addTarget(bloom.renderTargetBright);
        if (Array.isArray(bloom.renderTargetsHorizontal)) for (let i = 0; i < bloom.renderTargetsHorizontal.length; i++) addTarget(bloom.renderTargetsHorizontal[i]);
        if (Array.isArray(bloom.renderTargetsVertical)) for (let i = 0; i < bloom.renderTargetsVertical.length; i++) addTarget(bloom.renderTargetsVertical[i]);
      }
    } catch (e) { /* */ }
    if (!targets.length && composerRT) targets.push(composerRT);
    let prev = null;
    try { prev = renderer.getRenderTarget ? renderer.getRenderTarget() : null; } catch (e) { /* */ }
    let ok = targets.length > 0, status = 0;
    try {
      for (let i = 0; i < targets.length && ok; i++) {
        renderer.setRenderTarget(targets[i]);
        status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE) ok = false;
      }
    } catch (e) { ok = false; status = -1; }
    try { renderer.setRenderTarget(prev || null); } catch (e) { /* */ }
    rtProbeStatus = status;
    if (!ok) { if (!soft) disableBloom(status === -1 ? 'error' : 'incomplete'); else rtProbe = (status === -1 ? 'error' : 'incomplete'); return false; }
    rtProbe = 'complete';
    return true;
  }
  // MSAA 지원 여부 확인 — WebGL2 + gl.MAX_SAMPLES >= 4 (데스크톱만 사용 · 모바일은 발열 억제를 위해 FXAA 만)
  try {
    if (!MOBILE_TIER && renderer.capabilities && renderer.capabilities.isWebGL2) {
      const gl0 = renderer.getContext();
      const maxS = gl0 && typeof gl0.MAX_SAMPLES !== 'undefined' ? (gl0.getParameter(gl0.MAX_SAMPLES) || 0) : 0;
      msaaAvailable = maxS >= 4 ? 4 : 0;
      try { const qp = new URLSearchParams(location.search); if (qp.get('msaa') === '0') msaaAvailable = 0; } catch (e) { /* noop */ }
    }
  } catch (e) { msaaAvailable = 0; }
  if (IS_IOS) {
    // 핫픽스 — iOS 는 블룸 합성 없이 renderer.render(scene, camera) 직결 경로(기본 톤매핑·sRGB 출력 유지)
    composer = null; bloom = null; composerRT = null; fxaaPass = null; basicFallback = true; rtProbe = 'ios-bypass'; rtProbeStatus = 0;
    // v4.8.3 — iOS 는 대신 RGBA8 LDR RT 1장 + ACES/sRGB/FXAA/그레이드 1패스(HalfFloat·Bloom 미사용 → 발열·깜박임 안전)
    try { iosFxaa = TownArtV48.createLdrFxaaPipeline(renderer, { scene: scene, camera: camera, clearColor: 0x06070b }); } catch (e) { iosFxaa = null; }
  } else if (buildComposer(msaaAvailable)) {
    // MSAA samples:4 로 합성 RT 완결성 확인 → 불완결이면 samples 0 으로 재시도(FXAA 는 항상 켜짐) → 그것도 안 되면 기본 렌더 폴백
    if (!probeComposerRT(true)) {
      const failedSamples = composerSamples;
      if (failedSamples > 0) {
        disposeComposer(); msaaAvailable = 0;
        if (buildComposer(0) && probeComposerRT(true)) { /* samples 0 + FXAA 로 계속 */ }
        else { probeComposerRT(); }
      } else { probeComposerRT(); }
    }
  }
  function applyBloomStrength() { if (!IS_IOS && bloom) bloom.strength = (MOBILE_TIER ? bloomBaseStrength * 0.86 : bloomBaseStrength) * qualityBloomMult * astraOptBloomScale; }
  const bloomCtl = { set strength(v) { bloomBaseStrength = v; if (IS_IOS) return; applyBloomStrength(); }, set radius(v) { if (bloom) bloom.radius = v; }, set threshold(v) { if (bloom) bloom.threshold = v; } };
  // 매 프레임 배경 클리어 색을 명시적으로 보장(테마가 scene.background 를 바꿔도 깜박임 없이 같은 톤 유지)
  const baseClear = new THREE.Color(0x06070b);
  function drawFrame() {
    // ?v=92 — ASTRA GPU 패스 사전 렌더(G-buffer + AO/Volume/SSR)와 합성 패스 활성 토글. 실패해도 예외를 던지지 않는다.
    if (V92.passes) { try { V92.passes.prepare(scene, camera, cfg ? cfg.theme : null); } catch (e) { V92.lastErr = 'prep:' + String(e && e.message || e); } }
    if (!IS_IOS && composer && bloom && !basicFallback) {
      try {
        renderer.setRenderTarget(null);
        renderer.setClearColor(baseClear, 1);
        composer.render();
        return;
      } catch (e) { disableBloom('error'); }
    }
    // v4.8.3 — iOS: RGBA8 LDR + ACES/sRGB/FXAA/그레이드 1패스(실패 시 아래 직접 렌더로 폴백)
    if (IS_IOS && iosFxaa && iosFxaa.active) {
      try { if (iosFxaa.render(renderer.toneMappingExposure)) return; } catch (e) { /* 폴백 */ }
    }
    try { renderer.setRenderTarget(null); renderer.setClearColor(baseClear, 1); renderer.clear(); } catch (e) { /* */ }
    renderer.render(scene, camera);
  }
  // ?devqa=1 옵트인 훅이 설치된 경우에만 실제 render begin/end를 통지한다(기본 OFF · 실패해도 게임 무영향).
  // beginRender는 측정 개시만, endRender(ticket,{success:ok})는 draw 성공 후에만 success:true(throw 시 false로 invalid 기록·query는 finally에서 정리).
  function renderFrame() {
    const dq = typeof globalThis !== 'undefined' ? globalThis.__DARKSALT_DEVQA__ : null;
    if (!dq || typeof dq.beginRender !== 'function') { drawFrame(); return; }
    let ticket = null;
    let ok = false;
    try { ticket = dq.beginRender({ canvas, gl: renderer.getContext ? renderer.getContext() : null, scenario: 'darksalt-dungeon' }); } catch (e) { ticket = null; }
    try { drawFrame(); ok = true; } finally { try { dq.endRender(ticket, { success: ok }); } catch (e) { /* QA 훅 실패는 게임 무영향 */ } }
  }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); cancelAnimationFrame(raf); raf = 0; try { if (V93.opt) V93.opt.notifyContextLost(); } catch (e2) { /* noop */ } if (V92.passes) { try { V92.passes.onContextLost(); } catch (e3) { /* noop */ } } }, false);
  canvas.addEventListener('webglcontextrestored', () => {
    // ?v=93 — RAF 가 손실 동안 멈춰 update() 폴링이 못 도는 구간을 이벤트로 직접 통지(가짜 epoch 유지 방지).
    try { if (V93.opt) V93.opt.notifyContextRestored(); } catch (e2) { /* noop */ }
    // ?v=92 — ASTRA GPU 패스(v92) 컨텍스트 복구 통지.
    if (V92.passes) { try { V92.passes.onContextRestored(); } catch (e3) { /* noop */ } }
    // v4.3c — 컨텍스트 복구 후에는 합성 타깃을 새로 만들고 FBO 완결성을 다시 확인한다.
    //   이전에 RT 불완전으로 블룸을 내렸다면 여기서 재시도해 가능하면 블룸을 되살린다. (IS_IOS 는 항상 직결 경로 유지)
    try {
      if (IS_IOS) { composer = null; bloom = null; fxaaPass = null; basicFallback = true; rtProbe = 'ios-bypass'; }
      else if (composer && composer.reset) composer.reset();
      else if (basicFallback && rtWasIncomplete) { rtWasIncomplete = false; buildComposer(msaaAvailable); }
    } catch (e) { /* */ }
    try { resize(); } catch (e) { /* */ }
    if (active && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  }, false);

  // 공통 텍스처·재질
  const TEX = {
    glowWarm: makeGlowTex('rgba(255,235,200,1)', 'rgba(255,150,60,0.55)'),
    glowRed: makeGlowTex('rgba(255,180,160,1)', 'rgba(255,40,20,0.55)'),
    glowBlue: makeGlowTex('rgba(210,235,255,1)', 'rgba(60,130,255,0.55)'),
    glowGold: makeGlowTex('rgba(255,245,210,1)', 'rgba(255,190,90,0.6)'),
    flame: makeFlameTex(),
    swirl: makeSwirlTex(),
    crack: makeCrackTex(),
    ring: ringTex(),
    beam: beamTex(),
    glowCool: makeGlowTex('rgba(214,232,255,0.92)', 'rgba(120,170,250,0.42)'),
    glowHeroPool: makeGlowTex('rgba(255,238,200,0.95)', 'rgba(255,172,86,0.50)'),
    floorCrypt: makeFloorTex('crypt'), floorCorridor: makeFloorTex('corridor'), floorAbyss: makeFloorTex('abyss'), floorVillage: makeFloorTex('village'),
    wallCrypt: makeWallTex('crypt'), wallCorridor: makeWallTex('corridor'), wallAbyss: makeWallTex('abyss'), wallVillage: makeWallTex('village'),
    rune: makeRuneTex(), smoke: makeSmokeTex(),
    lava: makeLavaTex(),
  };
  const MAT = {
    steel: new THREE.MeshStandardMaterial({ color: 0x8a97ab, metalness: 0.85, roughness: 0.36, emissive: 0x141a22, emissiveIntensity: 0.5 }),
    steelDark: new THREE.MeshStandardMaterial({ color: 0x3d4656, metalness: 0.8, roughness: 0.45, emissive: 0x0a0e14, emissiveIntensity: 0.5 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.9, roughness: 0.3, emissive: 0x3a2608, emissiveIntensity: 0.55 }),
    cape: new THREE.MeshStandardMaterial({ color: 0x6d1515, roughness: 0.92, side: THREE.DoubleSide }),
    bone: new THREE.MeshStandardMaterial({ color: 0xf0e8d2, roughness: 0.8, metalness: 0.02, emissive: 0x262018, emissiveIntensity: 0.6 }),
    boneDark: new THREE.MeshStandardMaterial({ color: 0xbab29c, roughness: 0.86 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x6c5846, metalness: 0.55, roughness: 0.72 }),
    boneIron: new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: 0.75, roughness: 0.5 }),
    demonSkin: new THREE.MeshStandardMaterial({ color: 0x5b211a, roughness: 0.72, metalness: 0.08 }),
    demonDark: new THREE.MeshStandardMaterial({ color: 0x2a0f0c, roughness: 0.8, metalness: 0.1 }),
    lava: new THREE.MeshStandardMaterial({ color: 0x220a04, emissive: 0xff6a1a, emissiveIntensity: 1.5, roughness: 0.6 }),
    lavaHot: new THREE.MeshStandardMaterial({ color: 0x331006, emissive: 0xffa53a, emissiveIntensity: 2.0, roughness: 0.55 }),
    eyeOrange: new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: 0xff8028, emissiveIntensity: 2.6 }),
    eyeBlue: new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x7fc4ff, emissiveIntensity: 3.2 }),
    eyeRed: new THREE.MeshStandardMaterial({ color: 0x220404, emissive: 0xff3820, emissiveIntensity: 2.6 }),
    blob: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }),
  };
  const BLOB_GEO = new THREE.CircleGeometry(1, 20);
  BLOB_GEO.userData.keepGeo = true; // 전 액터가 공유 — floorGroup 공통 순회에서 절대 해제하지 않는다
  const BLOB_GEO_ROT = BLOB_GEO.clone().rotateX(-Math.PI / 2);
  BLOB_GEO_ROT.userData.keepGeo = true;

  /* ── 전역 씬 루트 ────────────────────────────────────── */
  const worldRoot = new THREE.Group();
  worldRoot.scale.setScalar(WORLD_SCALE);
  scene.add(worldRoot);
  const floorRoot = new THREE.Group();
  worldRoot.add(floorRoot);
  const actorRoot = new THREE.Group();
  worldRoot.add(actorRoot);
  const fxRoot = new THREE.Group();
  worldRoot.add(fxRoot);
  const dropRoot = new THREE.Group();
  worldRoot.add(dropRoot);
  const teleRoot = new THREE.Group();
  worldRoot.add(teleRoot);
  /* ── Batch 4: 차세대 2.5D GLSL 셰이더 — 공용 uniform · 다층 안개 · GPU 불씨 · 검기 리본 · 히트 버스트 ── */
  const shaderFx = {
    enabled: true,
    shared: {
      uTime: { value: 0 },
      uTorchWorld: { value: new THREE.Vector3(0, 2.2 * WORLD_SCALE, 2) },
      uTorchColor: { value: new THREE.Vector3(1.0, 0.55, 0.22) },
      uTorchIntensity: { value: 1.0 },
      uAmbient: { value: new THREE.Vector3(0.42, 0.52, 0.72) },
      uRimColor: { value: new THREE.Vector3(0.30, 0.52, 0.90) },
      uRimDir: { value: new THREE.Vector2(0.64, 0.52) },
      uMoonDir: { value: new THREE.Vector3(-0.38, 0.72, 0.58) },
      uExposure: { value: 1.0 },
      uBg: { value: new THREE.Vector3(0.006, 0.009, 0.016) },
    },
    fogGroup: null, fogLayers: [], emberMat: null, embers: null,
    arc: null, arcMat: null, arcT: 0, arcTtl: 0.32, arcOn: false,
    burst: null, burstMat: null,
  };
  try {
    const sh = shaderFx.shared;
    // 다층 볼류메트릭 안개 평면 2장 (저층·고층)
    const fogGroup = new THREE.Group();
    fxRoot.add(fogGroup);
    const cold = new THREE.Vector3(0.095, 0.16, 0.30);
    for (const [layer, y, opacity] of [[0, 0.34, 0.5], [1, 1.18, 0.28]]) {
      const geo = new THREE.PlaneGeometry(60, 40);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: sh.uTime, uLayer: { value: layer }, uOpacity: { value: opacity }, uTorchWorld: sh.uTorchWorld, uTorchColor: sh.uTorchColor, uTorchIntensity: sh.uTorchIntensity, uColdColor: { value: cold } },
        vertexShader: ShaderFx.FOG_VS, fragmentShader: ShaderFx.FOG_FS,
        transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, y, -2.5);
      mesh.renderOrder = 6 + layer;
      fogGroup.add(mesh);
      shaderFx.fogLayers.push({ mesh, mat, layer, baseOpacity: opacity });
    }
    shaderFx.fogGroup = fogGroup;
    // GPU 불씨 파티클 ×150 (위치·수명 전부 vertex shader)
    const EMBER_N = 150;
    const emberGeo = new THREE.BufferGeometry();
    const rnd = ShaderFx.mulberry32(20261218);
    const pos = new Float32Array(EMBER_N * 3), seed = new Float32Array(EMBER_N * 3), param = new Float32Array(EMBER_N * 3);
    for (let i = 0; i < EMBER_N; i += 1) {
      seed[i * 3] = rnd(); seed[i * 3 + 1] = rnd(); seed[i * 3 + 2] = rnd();
      param[i * 3] = 0.042 + rnd() * 0.082; param[i * 3 + 1] = 0.55 + rnd() * 1.25; param[i * 3 + 2] = rnd();
    }
    emberGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    emberGeo.setAttribute('aParam', new THREE.BufferAttribute(param, 3));
    const emberMat = new THREE.ShaderMaterial({
      uniforms: { uTime: sh.uTime, uPixelRatio: { value: renderer.getPixelRatio() } },
      vertexShader: ShaderFx.EMBER_VS, fragmentShader: ShaderFx.EMBER_FS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    });
    const embers = new THREE.Points(emberGeo, emberMat);
    embers.frustumCulled = false; embers.renderOrder = 9;
    fxRoot.add(embers);
    shaderFx.embers = embers; shaderFx.emberMat = emberMat;
    // 검기 리본(부채꼴 아크) — spawnSlash 가 위치·색·진행도를 제어
    const arcMat = new THREE.ShaderMaterial({
      uniforms: { uProgress: { value: 0 }, uOpacity: { value: 0 }, uTime: sh.uTime, uColorA: { value: new THREE.Vector3(0.82, 0.14, 0.03) }, uColorB: { value: new THREE.Vector3(1.0, 0.55, 0.14) } },
      vertexShader: ShaderFx.ARC_VS, fragmentShader: ShaderFx.ARC_FS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
    });
    const arc = new THREE.Mesh(ShaderFx.makeArcGeometry(THREE, {}), arcMat);
    arc.visible = false; arc.renderOrder = 8;
    fxRoot.add(arc);
    shaderFx.arc = arc; shaderFx.arcMat = arcMat;
    // 히트 파티클 버스트(풀 64개, GPU Points)
    const BURST_N = 64;
    const bgeo = new THREE.BufferGeometry();
    const bpos = new Float32Array(BURST_N * 3), balpha = new Float32Array(BURST_N), bsize = new Float32Array(BURST_N), bcolor = new Float32Array(BURST_N * 3);
    bgeo.setAttribute('position', new THREE.BufferAttribute(bpos, 3));
    bgeo.setAttribute('aAlpha', new THREE.BufferAttribute(balpha, 1));
    bgeo.setAttribute('aSize', new THREE.BufferAttribute(bsize, 1));
    bgeo.setAttribute('aColor', new THREE.BufferAttribute(bcolor, 3));
    bgeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 80);
    const burstMat = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: renderer.getPixelRatio() } },
      vertexShader: ShaderFx.BURST_VS, fragmentShader: ShaderFx.BURST_FS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    });
    const bpoints = new THREE.Points(bgeo, burstMat);
    bpoints.frustumCulled = false; bpoints.renderOrder = 10;
    fxRoot.add(bpoints);
    shaderFx.burst = { points: bpoints, geo: bgeo, mat: burstMat, n: BURST_N, pos: bpos, alpha: balpha, size: bsize, color: bcolor, px: new Float32Array(BURST_N * 3), py: new Float32Array(BURST_N * 3), pz: new Float32Array(BURST_N * 3), vx: new Float32Array(BURST_N * 3), vy: new Float32Array(BURST_N * 3), vz: new Float32Array(BURST_N * 3), life: new Float32Array(BURST_N * 3), ttl: new Float32Array(BURST_N * 3), base: new Float32Array(BURST_N * 3), next: 0 };
  } catch (e) {
    shaderFx.enabled = false;
  }
  /** GPU 히트 버스트 — 결정론(시각 RNG vr 사용) */
  function gpuHitBurst(x, y, z, n = 10, tint = 0xffd27a) {
    if (!shaderFx.enabled || !shaderFx.burst || reduced) return;
    const B = shaderFx.burst;
    const c = new THREE.Color(tint);
    const cols = [[1.0, 0.93, 0.72], [1.0, 0.72, 0.28], [c.r * 1.2, c.g * 1.0, c.b * 0.8], [1.0, 0.24, 0.06]];
    for (let k = 0; k < n; k += 1) {
      const i = B.next; B.next = (B.next + 1) % B.n;
      B.px[i] = x; B.py[i] = y; B.pz[i] = z;
      const a = vr() * Math.PI * 2, sp = 1.2 + vr() * 3.4;
      B.vx[i] = Math.cos(a) * sp; B.vy[i] = 0.8 + vr() * 2.8; B.vz[i] = Math.sin(a) * sp;
      B.ttl[i] = 0.26 + vr() * 0.34; B.life[i] = B.ttl[i];
      B.base[i] = 0.55 + vr() * 0.8;
      const col = cols[Math.floor(vr() * cols.length) % cols.length];
      B.color[i * 3] = col[0]; B.color[i * 3 + 1] = col[1]; B.color[i * 3 + 2] = col[2];
    }
  }
  function updateShaderFx(dt) {
    if (!shaderFx.enabled) return;
    const sh = shaderFx.shared;
    sh.uTime.value = animTime;
    // 이동형 횪불 — 플레이어 가까이서 살짝 궤도하며 깜박인다(히트스탑 중 동결)
    const tx = (playerObj.x + Math.sin(animTime * 0.55) * 1.3) * WORLD_SCALE;
    const tz = (playerObj.z + 0.8 + Math.cos(animTime * 0.55) * 1.0) * WORLD_SCALE;
    const ty = (2.2 + Math.sin(animTime * 1.4 + 1.0) * 0.3) * WORLD_SCALE;
    const k = Math.min(1, dt * 5);
    sh.uTorchWorld.value.x += (tx - sh.uTorchWorld.value.x) * k;
    sh.uTorchWorld.value.y += (ty - sh.uTorchWorld.value.y) * k;
    sh.uTorchWorld.value.z += (tz - sh.uTorchWorld.value.z) * k;
    const flicker = 1.0 + 0.11 * Math.sin(animTime * 21.3) + 0.07 * Math.sin(animTime * 33.7 + 1.3) + 0.05 * Math.sin(animTime * 47.1 + 0.4);
    sh.uTorchIntensity.value = 1.45 * flicker;
    // 검기 리본
    if (shaderFx.arc && shaderFx.arcOn) {
      shaderFx.arcT += dt;
      const local = clamp(shaderFx.arcT / Math.max(0.05, shaderFx.arcTtl), 0, 1);
      const sm = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      shaderFx.arcMat.uniforms.uProgress.value = local * 1.3;
      shaderFx.arcMat.uniforms.uOpacity.value = sm(local / 0.1) * (1 - sm((local - 0.72) / 0.28));
      if (local >= 1) { shaderFx.arcOn = false; shaderFx.arc.visible = false; }
    }
    // 히트 버스트 적분
    const B = shaderFx.burst;
    if (B) {
      let dirty = false;
      for (let i = 0; i < B.n; i += 1) {
        if (B.life[i] <= 0) { if (B.alpha[i] !== 0) { B.alpha[i] = 0; dirty = true; } continue; }
        dirty = true;
        B.life[i] -= dt;
        const t = 1 - Math.max(0, B.life[i]) / Math.max(0.001, B.ttl[i]);
        B.vy[i] -= 6.2 * dt;
        B.px[i] += B.vx[i] * dt; B.py[i] += B.vy[i] * dt; B.pz[i] += B.vz[i] * dt;
        B.pos[i * 3] = B.px[i]; B.pos[i * 3 + 1] = Math.max(0.05, B.py[i]); B.pos[i * 3 + 2] = B.pz[i];
        B.size[i] = B.base[i] * (1 - t * 0.55);
        B.alpha[i] = Math.max(0, 1 - t) * (B.life[i] <= 0 ? 0 : 1);
      }
      if (dirty) {
        B.geo.attributes.position.needsUpdate = true;
        B.geo.attributes.aAlpha.needsUpdate = true;
        B.geo.attributes.aSize.needsUpdate = true;
        B.geo.attributes.aColor.needsUpdate = true;
      }
    }
  }

  // 조명 — Batch 2: 바닥 석조 질감이 어둠에 뭉개지지 않도록 보조광 강화(캐릭·바닥 분리)
  const ambient = new THREE.AmbientLight(0x44587a, 1.35);
  scene.add(ambient);
  const hemi = new THREE.HemisphereLight(0x5a7090, 0x241a12, 0.95);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xabc4e6, 1.35);
  moon.name = 'dc_moonLight';
  moon.position.set(-10, 22, 8);
  scene.add(moon);
  // 바닥 대비용 호박색 보조광(위에서 내려옴)
  const floorFill = new THREE.DirectionalLight(0xffd2a0, 0.50);
  floorFill.name = 'dc_floorFill';
  floorFill.position.set(8, 16, -6);
  scene.add(floorFill);
  const playerLight = new THREE.PointLight(0xffa45a, 1.35, 13, 1.8);
  playerLight.position.set(0, 3.3, 0);
  scene.add(playerLight);
  // 스킬 폭발등 (재사용)
  const flashLights = [0, 1].map(() => {
    const l = new THREE.PointLight(0xff8a2a, 0, 16, 1.8);
    l.position.set(0, 2, 0);
    scene.add(l);
    return { light: l, t: 0, ttl: 1 };
  });
  let flashIdx = 0;
  function flashLight(x, y, z, intensity = 6, dist = 16, color = 0xff8a2a) {
    const f = flashLights[flashIdx++ % flashLights.length];
    f.light.position.set(x * WORLD_SCALE, y * WORLD_SCALE, z * WORLD_SCALE); f.light.intensity = intensity * 1.25; f.light.distance = dist * 1.5; f.light.color.setHex(color);
    f.t = 0; f.ttl = 0.45;
  }

  /* ══════════════════════════════════════════════════════════════════════
     DARK ENGINE v4.6 / v4.7 본편 통합 — 지형 스플랫·PMREM IBL·블롭 그림자·
     실사 물·바람 풀/바위·날씨/환경음·은은한 빛내림·위기 비네팅·FPS 방어기·
     전투 궤적/스파크/데칼/카메라 쉐이크·코어 클록·AI 길찾기.
     전부 try/catch 로 감싸 실패하면 null → 기존 경로 그대로(iOS Safari 안전 폴백).
     ══════════════════════════════════════════════════════════════════════ */
  const V47 = {
    ibl: null, iblPreset: null, blob: null, weather: null, soundscape: null,
    godray: null, vignette: null, governor: null, sky: null, skyPreset: null, skyPalette: null,
    trail: null, sparks: null, decals: null, camRig: null, clock: null,
    splatTextures: { ready: false, ah: null, nr: null },
    splatMats: [], floorHandles: [], foliage: null, water: [], villageMeadow: null,
    splat: null, splatKind: null, ai: null, wet: { wetness: 0.15 },
    godrayIntensity: (IS_IOS || MOBILE_TIER) ? 0.07 : 0.09, // v4.8 — 지훈님 피드백("빛이 좀 어색한데"): 굵고 진한 기둥 → 은은한 0.06~0.11 수준으로 대폭 완화
    trailUntil: 0, trailSpan: 0.28, trailArc: 1.8, trailReach: 1.5, trailKind: 'attack',
    hitSeq: 0, tier: 'HIGH', forcedTier: null, particleScale: 1,
  };
  try { V47.ibl = SplatIBL.setupSceneIBL(THREE, renderer, scene, { preset: 'field', sigma: 0.04, name: 'main_v47_ibl' }); V47.iblPreset = 'field'; } catch (e) { V47.ibl = null; }
  try { V47.blob = SplatIBL.createBlobShadowPool(THREE, { max: MOBILE_TIER ? 32 : 64, parent: worldRoot, opacity: 0.5, widthFactor: 1.15, yOffset: V47_LAYER_Y.blob, renderOrder: 2 }); } catch (e) { V47.blob = null; }
  try {
    V47.weather = WeatherV47.createWeatherSystem(THREE, scene, {
      preset: 'clear', seed: 4707, area: WORLD_SCALE * 17, ceiling: WORLD_SCALE * 14, fogSize: WORLD_SCALE * 44,
      fogLayers: MOBILE_TIER ? 4 : 6, rainCount: MOBILE_TIER ? 700 : 1400, rippleCount: MOBILE_TIER ? 140 : 260, snowCount: 0,
      groundY: 0, onWetGround: (p) => { if (p) V47.wet = p; },
    });
  } catch (e) { V47.weather = null; }
  try {
    V47.soundscape = WeatherV47.createAmbientSoundscape({ preset: 'clear', masterVolume: 0.42, fireLevel: 0.22, waterLevel: 0.22, fadeSec: 1.6, autoUnlock: true });
  } catch (e) { V47.soundscape = null; }
  try {
    // v4.8 — 빛내림 완화: 기둥 5→3개 · 폭 절반 이하(반경 0.38~0.44m) · 성소 양옆/뒤로 비켜 세워 여신·건물 앞을 가리지 않게.
    //   강도는 uIntensity 0.09 × 기둥별 0.70~0.85 ≈ 0.06~0.08 (Additive) + 상·하 그라데이션 페이드로 은은하게.
    const SOFT_SHAFTS = [
      { top: [-4.4, 9.4, -9.8], bottom: [-3.1, 0.1, -8.5], topRadius: 0.12, bottomRadius: 0.44, intensity: 0.85, phase: 0.11 },
      { top: [4.8, 9.4, -8.6], bottom: [3.7, 0.1, -7.3], topRadius: 0.11, bottomRadius: 0.40, intensity: 0.78, phase: 0.42 },
      { top: [0.5, 9.8, -13.2], bottom: [0.9, 0.1, -11.9], topRadius: 0.10, bottomRadius: 0.38, intensity: 0.70, phase: 0.73 },
    ];
    V47.godray = PostFxV47.createGodRayShafts(THREE, {
      preset: 'temple', shafts: SOFT_SHAFTS, intensity: V47.godrayIntensity, sparkle: 0.32, dustCount: MOBILE_TIER ? 18 : 36,
      dustScale: 1.1, streak: 0.3, flow: 0.3, seed: 4711, heightFade: [0.0, 0.42, 0.78, 1.0],
    });
    V47.godray.group.position.set(0, V47_LAYER_Y.godray, 4.5);
    fxRoot.add(V47.godray.group);
  } catch (e) { V47.godray = null; }
  /* 핫픽스 — 마을·야외 필드 하늘: 위가 시커먼 공허가 아니라 중세 판타지의 어스름한 하늘과 지평선 안개가 이어지게 하는 경량 스카이돔.
     카메라를 따라다니며 depthTest:false·renderOrder -1000 으로 가장 먼저 그려져 모든 지형·건물 뒤에 깔린다. 던전 실내에서는 숨긴다. */
  try {
    const skyMat = new THREE.ShaderMaterial({
      name: 'v47_sky_dome_mat',
      uniforms: {
        uSkyZenith: { value: new THREE.Color(0x234691) }, uSkyMid: { value: new THREE.Color(0x026af1) },
        uSkyHorizon: { value: new THREE.Color(0x0295ff) }, uSkyGround: { value: new THREE.Color(0x627d9b) },
        uSkySunColor: { value: new THREE.Color(0xffe6c0) }, uSkySunDir: { value: new THREE.Vector3(-0.35, 0.52, 0.78).normalize() }, uSkySunGlow: { value: 0.35 },
        // v4.8.1 — 스카이돔 내장 1드로우콜 FBM 절차적 구름 레이어(추가 드로우콜 0 · 바람 드리프트 · 블룸 0)
        uCloudTime: { value: 0 }, uCloudAmt: { value: 0 }, uCloudOpacity: { value: 0.95 },
        uCloudLit: { value: new THREE.Color(0xbcd7f4) }, uCloudShade: { value: new THREE.Color(0x8199b5) },
        uCloudWind: { value: new THREE.Vector2(0.016, 0.006) }, uCloudScale: { value: 1.55 },
      },
      vertexShader: [
        'varying vec3 vSkyDir;',
        'void main() {',
        '  vSkyDir = normalize(position);',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vSkyDir;',
        'uniform vec3 uSkyZenith; uniform vec3 uSkyMid; uniform vec3 uSkyHorizon; uniform vec3 uSkyGround; uniform vec3 uSkySunColor; uniform vec3 uSkySunDir; uniform float uSkySunGlow;',
        'uniform float uCloudTime; uniform float uCloudAmt; uniform float uCloudOpacity; uniform float uCloudScale; uniform vec3 uCloudLit; uniform vec3 uCloudShade; uniform vec2 uCloudWind;',
        'float skyHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
        'float skyNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = skyHash(i), b = skyHash(i + vec2(1.0, 0.0)), c = skyHash(i + vec2(0.0, 1.0)), d = skyHash(i + vec2(1.0, 1.0)); return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
        'float skyFbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { v += a * skyNoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; } return v; }',
        'void main() {',
        '  vec3 d = normalize(vSkyDir);',
        '  float up = clamp(d.y, 0.0, 1.0);',
        '  vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.17, up));',
        '  col = mix(col, uSkyZenith, smoothstep(0.18, 0.80, up));',
        '  float sd = max(dot(d, normalize(uSkySunDir)), 0.0);',
        '  col += uSkySunColor * (pow(sd, 28.0) * uSkySunGlow + pow(sd, 5.0) * uSkySunGlow * 0.22);',
        '  col += uSkySunColor * (0.035 * exp(-up * 20.0));',
        // 구름은 지평선 위 얇은 하늘 띠(d.y 0.01~0.16 ≈ 화면 상단 — 야외 카메라 상단 시선 +6°)에서만 계산해 모바일도 가볍다.
        '  if (uCloudAmt > 0.001 && d.y > 0.010 && d.y < 0.16) {',
        '    float y = d.y + 0.10;',
        '    vec2 cuv = d.xz / y * uCloudScale;',
        '    cuv += uCloudWind * uCloudTime;',
        '    float n1 = skyFbm(cuv);',
        '    float n2 = skyNoise(cuv * 2.35 + vec2(4.2, 1.7) - uCloudWind * uCloudTime * 0.55);',
        '    float dens = n1 * 0.80 + n2 * 0.20;',
        '    float cov = smoothstep(uCloudAmt, uCloudAmt + 0.15, dens);',
        '    float lit = smoothstep(uCloudAmt, uCloudAmt + 0.32, dens);',
        '    vec3 ccol = mix(uCloudShade, uCloudLit, lit * 0.80 + 0.20);',
        '    float hfade = smoothstep(0.012, 0.07, d.y);',
        '    col = mix(col, ccol, cov * hfade * uCloudOpacity);',
        '  }',
        '  col = mix(col, uSkyGround, smoothstep(-0.01, -0.20, d.y));',
        '  gl_FragColor = vec4(col, 1.0);',
        '  #include <tonemapping_fragment>',
        '  #include <colorspace_fragment>',
        '}',
      ].join('\n'),
      side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), skyMat);
    skyMesh.name = 'v47_sky_dome'; skyMesh.renderOrder = -1000; skyMesh.frustumCulled = false; skyMesh.visible = false;
    scene.add(skyMesh);
    V47.sky = { mesh: skyMesh, material: skyMat, clouds: true, cloudMeshName: 'v47_sky_dome_fbm_clouds' };
  } catch (e) { V47.sky = null; }
  try {
    V47.vignette = PostFxV47.createVignetteOverlay(THREE, { mode: 'calm', intensity: 0.5, alphaMax: 0.72, flashDecay: 0.5, lowHpThreshold: 0.35 });
  } catch (e) { V47.vignette = null; }
  try {
    V47.governor = PostFxV47.createAdaptiveQualityGovernor({
      initialTier: 'HIGH', downgradeFps: 45, upgradeFps: 58, downgradeSustainMs: 1800, upgradeSustainMs: 4500, cooldownMs: 6000,
      onChange: (budget) => { if (V47.forcedTier) return; applyQualityTier(budget && budget.tier ? budget.tier : 'HIGH'); },
    });
  } catch (e) { V47.governor = null; }
  try {
    V47.trail = CombatFxV47.createWeaponTrail(THREE, { preset: 'steel', capacity: 24, segments: 20, windowSec: 0.13, taperPow: 1.7, alphaPow: 3.0, intensity: 0.3, seed: 4701 });
    fxRoot.add(V47.trail.group);
  } catch (e) { V47.trail = null; }
  try {
    V47.sparks = CombatFxV47.createImpactSparkPool(THREE, { palette: 'gold', maxBursts: MOBILE_TIER ? 4 : 8, sparkCount: MOBILE_TIER ? 12 : 14, life: 0.42, coreSize: 0.55, ringRadius: 1.05, sparkSpeed: 5.4, intensity: 1.0, seed: 4702 });
    fxRoot.add(V47.sparks.group);
  } catch (e) { V47.sparks = null; }
  try {
    V47.decals = CombatFxV47.createGroundDecalPool(THREE, { capacity: MOBILE_TIER ? 12 : 24, groundY: V47_LAYER_Y.decal, radius: 0.7, life: 9.0, strength: 0.58, fadeStart: 0.55, seed: 4703 });
    fxRoot.add(V47.decals.group);
  } catch (e) { V47.decals = null; }
  try { V47.camRig = CombatFxV47.createCameraRigFX({ traumaDecay: 1.7, intensity: 1.0 }); } catch (e) { V47.camRig = null; }
  try { V47.clock = CoreV46.createEngineClock({ fixedStep: 1 / 60, maxFrame: 0.05, maxSteps: 3, hitstopStopsBattle: false, battleMaxFrame: 0.05 }); } catch (e) { V47.clock = null; }
  try { V47.webglSafety = CoreV46.probeWebGLSafety(renderer.getContext()); } catch (e) { V47.webglSafety = null; }

  /* ══════════════════════════════════════════════════════════════════════
     DARK ENGINE v4.8 본편 통합 — PCF 그림자·접지 그림자·대기·GPU 잎 바람, 전투 타격감 코어·프레넬 림·머터리얼 캐시,
     1드로우콜 데미지 아틀라스·3D 거리 마커·레이더, GPU 파티클·잔상·발자국, 3D 공간 오디오·iOS 첫 터치 언락,
     프레임 오케스트레이터(p95 티어)·프리로드 매니저, 카메라 오클루전·벽 클램프·터치 피킹, 타겟 붉은 외곽선·실사 나무 3종,
     CC0 GLB 로더·UAL 7등신 PBR 영웅. 전부 try/catch — 실패하면 null 로 두고 기존 v4.7 경로 그대로(안전 폴백).
     ══════════════════════════════════════════════════════════════════════ */
  const V48 = {
    deviceProfile: null, guard: null, sunShadow: null, contact: null, atmo: null, rim: null,
    feel: null, fresnel: null, matCache: null,
    damage: null, bridge: null, radar: null, radarEl: null, radarCtx: null, markerLayer: null, markerEls: [],
    particles: null, afterimage: null, footprints: null,
    audio: null, preload: null, loop: null,
    occl: null, camClamp: null, picker: null,
    outline: null, trees: null, townLeafWind: [], townLeafAdopted: false,
    ual: { status: 'idle', err: null, kit: null, lib: null, clips: null, assetsPromise: null, kick: false },
    zone: null, aoZone: null, theme: null, lastErr: null, frame: null, lastRawDt: 0.016,
    footT: 0, trailSampleT: 0, subErrors: 0, tierDowns: 0,
  };
  // v4.8 — UAL PBR 영웅 팩은 텍스처 36장(≈150MB VRAM)이라 iOS·모바일은 v4.3/v2 3D 관절 영웅(6.5~7등신)을 유지하고
  //   데스크톱에서만 UAL 영웅으로 교체한다(아이폰 Safari 메모리 한도 보호).
  const V48_UAL_ENABLED = !IS_IOS && !MOBILE_TIER;
  /* ① 렌더 가드·기기 프로필·PCF 태양 그림자·접지 그림자 */
  try {
    const nav = (typeof navigator !== 'undefined') ? navigator : {};
    V48.deviceProfile = RenderV48.detectDeviceProfile({
      userAgent: nav.userAgent || '', platform: nav.platform || '', maxTouchPoints: nav.maxTouchPoints || 0,
      hardwareConcurrency: nav.hardwareConcurrency || 0, deviceMemory: nav.deviceMemory || 0,
      devicePixelRatio: (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
      webgl2: !!(renderer.capabilities && renderer.capabilities.isWebGL2),
    });
  } catch (e) { V48.deviceProfile = null; V48.lastErr = 'profile:' + String(e && e.message || e); }
  try { V48.guard = RenderV48.createRenderSafetyGuard(THREE, renderer, { env: { userAgent: (typeof navigator !== 'undefined' && navigator.userAgent) || '' } }); } catch (e) { V48.guard = null; V48.lastErr = 'guard:' + String(e && e.message || e); }
  // v4.8 — 그림자 예산: iOS(CONTACT_ONLY) 제외 데스크톱·모바일 모두 PCFSoft 1024(MEDIUM), 저사양 모바일은 512(LOW).
  //   (2048 HIGH 는 UAL 영웅·마을 텍스처와 함께 GPU 메모리 부담이 커서 1024 로 고정)
  const V48_SHADOW_TIER = IS_IOS ? 'CONTACT_ONLY' : ((V48.deviceProfile && V48.deviceProfile.lowEnd) ? 'LOW' : 'MEDIUM');
  try {
    V48.sunShadow = RenderV48.createSunShadowSystem(THREE, {
      scene, renderer, tier: V48_SHADOW_TIER, extent: 15, distance: 42, mapSize: 1024,
      intensity: 1.0, color: 0xffe9c8, bias: -0.0008, normalBias: 0.04,
    });
  } catch (e) { V48.sunShadow = null; V48.lastErr = 'sunShadow:' + String(e && e.message || e); }
  try { if (V48.guard && V48_SHADOW_TIER !== 'CONTACT_ONLY') V48.guard.configureShadowRenderer(); } catch (e) { /* noop */ }
  try {
    V48.contact = RenderV48.createContactShadowSystem(THREE, { capacity: MOBILE_TIER ? 32 : 64, strength: 0.5, yOffset: 0.024, sunStretch: 0.22 });
    worldRoot.add(V48.contact.mesh);
    V48.contact.setFallbackMode(V48.sunShadow ? V48.sunShadow.isContactFallback() : true);
    if (V48.sunShadow) { const d = V48.sunShadow.getDirection(); V48.contact.setSunDirection({ x: d[0], y: d[1], z: d[2] }); }
  } catch (e) { V48.contact = null; V48.lastErr = 'contact:' + String(e && e.message || e); }
  // ?v=93 — 접지 그림자 InstancedMesh: 매 프레임 앞 n개만 쓰므로 n개 구간만 부분 업로드(부분 업로드 API 없으면 전체 업로드 폴백).
  if (V93.opt && V48.contact) { try { V93.opt.trackInstancePool(V48.contact, { name: 'contactShadows', write: 'update', mode: 'prefix', capacity: V48.contact.capacity }); } catch (e) { /* noop */ } }
  /* ② 대기 산란 프리셋(존 상태·림 유니폼) */
  try {
    V48.rim = RenderV48.createRimUniforms(THREE, {});
    V48.atmo = RenderV48.createAtmosphereController(THREE, { rimUniforms: V48.rim, initialZone: 'arden_noon' });
    V48.aoZone = 'arden_noon';
  } catch (e) { V48.atmo = null; V48.lastErr = 'atmo:' + String(e && e.message || e); }
  /* ③ 전투 타격감 코어·프레넬 림 뱅크·머터리얼 캐시 */
  try { V48.feel = CombatFeelV48.createCombatFeelCore({ hitstop: { minMs: 30, maxMs: 70 }, shake: { maxOffset: 0.055 } }); } catch (e) { V48.feel = null; V48.lastErr = 'feel:' + String(e && e.message || e); }
  try { V48.fresnel = CombatFeelV48.createFresnelRimBank(THREE, { power: 3.0 }); } catch (e) { V48.fresnel = null; V48.lastErr = 'fresnel:' + String(e && e.message || e); }
  try { V48.matCache = CombatFeelV48.createMaterialCache(THREE, { maxMaterials: 128, maxGeometries: 64 }); } catch (e) { V48.matCache = null; V48.lastErr = 'matCache:' + String(e && e.message || e); }
  /* ?v=93 ③-b — 타격감 혁명(Hit-feel) + 원테이크 시네마틱 진입·보스 레터박스. 실패하면 V48.feel 경로 그대로(안전 폴백). */
  try {
    V93.hitfeel = createHitFeelV93(THREE, { reducedMotion: reduced, ringCapacity: MOBILE_TIER ? 3 : 5 });
    if (V93.hitfeel && V93.hitfeel.group) fxRoot.add(V93.hitfeel.group);
    try { if (typeof window !== 'undefined') window.DARKSALT_HITFEEL = V93.hitfeel; } catch (e) { /* noop */ }
  } catch (e) { V93.hitfeel = null; V93.hitfeelErr = String(e && e.message || e); }
  try {
    V93.entry = {
      cine: createEntryCinematicV93({ reducedMotion: reduced, durationMs: 1100 }), overlay: null, unbind: null,
      boss: null, bossUnbind: null, bossPending: null, bossSeen: {}, startReason: null, lastEnd: null,
      stats: { plays: 0, skips: 0, reduced: 0, bossPlays: 0, bossYielded: 0, bossSkipped: 0 },
    };
    if (typeof document !== 'undefined' && fxEl) {
      V93.entry.overlay = createEntryVignetteOverlay(document, fxEl);
      V93.entry.boss = createBossIntroV93({ doc: document, parent: fxEl, reducedMotion: reduced });
    }
  } catch (e) { V93.entry = null; V93.lastErr = 'entry:' + String(e && e.message || e); }
  /* ④ 1드로우콜 GPU 데미지 텍스트(한글 아틀라스) · 3D 거리 마커 브리지 · 미니맵 레이더 */
  try {
    V48.damage = SpatialUiV48.createDamageTextSystem(THREE, { capacity: SpatialUiV48.MAX_DAMAGE_SLOTS, lineHeight: 0.62, renderOrder: 9990, time: 0 });
    V48.damage.mesh.name = 'dc48_damageText'; V48.damage.mesh.frustumCulled = false; V48.damage.mesh.renderOrder = 9990;
    scene.add(V48.damage.mesh);
  } catch (e) { V48.damage = null; V48.lastErr = 'damageText:' + String(e && e.message || e); }
  try {
    V48.bridge = SpatialUiV48.createSpatialMarkerBridge(THREE, {
      preset: 'auto', maxRangeMeters: 90, labelMaxMeters: 75,
      safeArea: MOBILE_TIER ? { top: 124, right: 8, bottom: 118, left: 8 } : { top: 64, right: 24, bottom: 190, left: 24 },
    });
  } catch (e) { V48.bridge = null; V48.lastErr = 'bridge:' + String(e && e.message || e); }
  try {
    V48.radar = SpatialUiV48.createMinimapRadar({ capacity: 128, rangeMeters: 40, updateHz: 10, radiusPx: MOBILE_TIER ? 46 : 56 });
    if (typeof document !== 'undefined' && fxEl) {
      const mk = document.createElement('div'); mk.className = 'dg-v48-markers'; mk.setAttribute('aria-hidden', 'true');
      mk.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:6;';
      fxEl.appendChild(mk); V48.markerLayer = mk;
      const rc = document.createElement('canvas'); rc.className = 'dg-v48-radar'; rc.width = 240; rc.height = 240; rc.setAttribute('aria-hidden', 'true');
      rc.style.cssText = 'position:absolute;right:' + (MOBILE_TIER ? 8 : 12) + 'px;top:' + (MOBILE_TIER ? 128 : 168) + 'px;width:112px;height:112px;pointer-events:none;z-index:7;border-radius:50%;background:rgba(8,10,16,.58);border:1px solid rgba(150,128,82,.55);opacity:.94;';
      fxEl.appendChild(rc); V48.radarEl = rc; V48.radarCtx = rc.getContext ? rc.getContext('2d') : null;
    }
  } catch (e) { V48.radar = null; V48.lastErr = 'radar:' + String(e && e.message || e); }
  /* ⑤ GPU 파티클 풀 · 대시 잔상 · 발자국/바닥 스크래치 */
  try {
    V48.particles = GpuVfxV48.createGpuParticlePool(THREE, { capacity: MOBILE_TIER ? 512 : 1024, autoThrottle: true, p95HighMs: MOBILE_TIER ? 24 : 20, p95LowMs: MOBILE_TIER ? 15 : 12, windowSize: 90, sustainFrames: 30 });
    V48.particles.mesh.name = 'dc48_gpuParticles'; V48.particles.mesh.frustumCulled = false; V48.particles.mesh.renderOrder = 9;
    fxRoot.add(V48.particles.mesh);
  } catch (e) { V48.particles = null; V48.lastErr = 'particles:' + String(e && e.message || e); }
  try { V48.afterimage = GpuVfxV48.createAfterimageTrail(THREE, { capacity: 16 }); V48.afterimage.mesh.name = 'dc48_afterimage'; V48.afterimage.mesh.frustumCulled = false; V48.afterimage.mesh.renderOrder = 8; fxRoot.add(V48.afterimage.mesh); } catch (e) { V48.afterimage = null; V48.lastErr = 'afterimage:' + String(e && e.message || e); }
  try { V48.footprints = GpuVfxV48.createFootprintPool(THREE, { capacity: 64 }); V48.footprints.mesh.name = 'dc48_footprints'; V48.footprints.mesh.frustumCulled = false; V48.footprints.mesh.renderOrder = 3; fxRoot.add(V48.footprints.mesh); } catch (e) { V48.footprints = null; V48.lastErr = 'footprints:' + String(e && e.message || e); }
  // ?v=93 — 잔상·발자국 풀의 실제 쓰기(push/stamp)를 감싸 «바뀐 슬롯만» 부분 업로드 범위로 계획한다(#674 needsUpdate 수정 위에 범위 최적화).
  if (V93.opt && V48.afterimage) { try { V93.opt.trackInstancePool(V48.afterimage, { name: 'afterimage', write: 'push', mode: 'slot', capacity: V48.afterimage.capacity }); } catch (e) { /* noop */ } }
  if (V93.opt && V48.footprints) { try { V93.opt.trackInstancePool(V48.footprints, { name: 'footprints', write: 'stamp', mode: 'slot', capacity: V48.footprints.capacity }); } catch (e) { /* noop */ } }
  /* ⑥ 3D 공간 오디오·동적 BGM·iOS 첫 터치 언락 */
  try {
    V48.audio = AudioV48.createAudioEngineV48({ maxVoices: 16, masterVolume: 0.55, bgmVolume: 0.24, sfxVolume: 0.8, cooldownMs: 40 });
    // 기존 mp3 BGM(dungeon_ui)을 주 BGM 으로 유지하고 v48 엔진은 공간 SFX·존 동기·iOS 언락을 담당한다(이중 음악 방지).
    try { V48.audio.setBgmMuted(true); } catch (e) { /* noop */ }
    // iOS 첫 터치 언락 — 캔버스뿐 아니라 메뉴·버튼 클릭(창 전체)에서도 첫 제스처로 잠금 해제
    try { AudioV48.bindIosUnlock(V48.audio, (typeof window !== 'undefined' ? window : canvas), { onUnlock: () => { try { V48.audio.setZone(v48ZoneOfTheme(V48.theme), { fadeSeconds: 1.2 }); } catch (e) { /* noop */ } } }); } catch (e) { /* noop */ }
    try { AudioV48.bindVisibilityPause(V48.audio, document, {}); } catch (e) { /* noop */ }
    try { V48.audio.setZone('arden_town'); } catch (e) { /* noop */ }
  } catch (e) { V48.audio = null; V48.lastErr = 'audio:' + String(e && e.message || e); }
  /* ⑦ 프리로드/메모리 예산 매니저 + 통합 프레임 오케스트레이터(p95 티어) */
  try {
    V48.preload = CoordinatorV48.createAssetPreloadManager({
      byteBudget: MOBILE_TIER ? 96 * 1024 * 1024 : 384 * 1024 * 1024, maxConcurrent: 3, maxRetries: 1, retryBaseMs: 250, retryFactor: 2, retryMaxMs: 1000,
      onError: () => { /* 선택 자산 실패는 폴백으로 처리 */ },
    });
    if (V48_UAL_ENABLED) V48.preload.register({ key: 'ual_hero_pack', kind: 'glb', zone: 'core', bytes: 42 * 1024 * 1024, priority: 100, pinned: true, label: 'UAL 7등신 PBR 영웅 팩', loader: () => ensureUalAssets(), unload: () => { try { if (V48.ual.lib) V48.ual.lib.dispose(); } catch (e) { /* noop */ } } });
    V48.preload.register({ key: 'splat_pack_v47', kind: 'texture', zone: 'village', bytes: 8 * 1024 * 1024, priority: 90, label: 'v4.7 스플랫 지형 텍스처', loader: () => new Promise((res) => { let n = 0; const chk = () => { if (V47.splatTextures.ready || n++ > 800) res({ ready: !!V47.splatTextures.ready }); else setTimeout(chk, 50); }; chk(); }) });
  } catch (e) { V48.preload = null; V48.lastErr = 'preload:' + String(e && e.message || e); }
  try {
    V48.loop = CoordinatorV48.createEngineFrameLoop({
      device: IS_IOS ? 'ios' : (MOBILE_TIER ? 'mobile' : 'desktop'), initialZone: 'village', preload: V48.preload || null, maxTier: 3, initialTier: 0, autoTierDown: true,
      onTierDown: (tierName, info) => {
        V48.tierDowns += 1;
        const map = { high: 'HIGH', medium: 'MEDIUM', low: 'LOW', minimal: 'LOW' };
        try { applyQualityTier(map[tierName] || 'LOW'); } catch (e) { /* noop */ }
        try { if (V48.particles) V48.particles.setBudgetScale(tierName === 'minimal' ? 0.25 : (tierName === 'low' ? 0.5 : 1)); } catch (e) { /* noop */ }
      },
      onSubsystemError: (err, name) => { V48.subErrors += 1; V48.lastErr = 'sub:' + name + ':' + String(err && err.message || err); },
    });
    V48.loop.registerSubsystem('combatFeel', { step: v48SubCombatFeel });
    V48.loop.registerSubsystem('actors', { step: v48SubActors });
    V48.loop.registerSubsystem('particles', { step: v48SubParticles });
    V48.loop.registerSubsystem('spatialUI', { step: v48SubSpatialUI });
    V48.loop.registerSubsystem('audio', { step: v48SubAudio });
    V48.loop.registerSubsystem('render', { step: v48SubRender });
  } catch (e) { V48.loop = null; V48.lastErr = 'loop:' + String(e && e.message || e); }
  /* ⑧ 카메라 오클루전(지붕·벽 투명 페이드스루) · 벽 클램프 · 390px 터치 피킹 */
  try { V48.occl = CamPickV48.createOcclusionFader(THREE, { fadeSpeed: 9, capsuleRadius: 0.65, maxObstacles: 96, maxMaterialsPerObstacle: 16 }); } catch (e) { V48.occl = null; V48.lastErr = 'occl:' + String(e && e.message || e); }
  try { V48.camClamp = CamPickV48.createCameraClamp({ margin: 0.45, floorY: 0.9 }); } catch (e) { V48.camClamp = null; V48.lastErr = 'camClamp:' + String(e && e.message || e); }
  try {
    V48.picker = CamPickV48.createTouchPicker(THREE, { pixelRadius: 28, maxCandidates: 96, groundY: 0, lockDuration: 3.0, autoLockOnPick: true });
    V48.picker.setViewport(canvas.clientWidth || 390, canvas.clientHeight || 844);
  } catch (e) { V48.picker = null; V48.lastErr = 'picker:' + String(e && e.message || e); }
  /* ⑨ 타겟 붉은 외곽선 하이라이터 + 실사 나무 3종 빌더 */
  try { V48.outline = VisualsV48.createTargetOutlineHighlighter(THREE, { thickness: 0.05, color: 0xff2116, hitColor: 0xff4526, maxMeshes: 64 }); } catch (e) { V48.outline = null; V48.lastErr = 'outline:' + String(e && e.message || e); }
  try {
    V48.trees = VisualsV48.createRealisticTreeBuilder(THREE, { seed: 4801, windStrength: 0.24, windHz: 0.32, windDir: [1, 0.35], leafTextureSize: 128, alphaTest: 0.45, maxTrees: 16, anisotropy: MOBILE_TIER ? 2 : 4 });
    V48.trees.addTrees(V48_TREE_LAYOUT); V48.trees.build();
    V48.trees.group.name = 'dc48_realisticTreesVillage'; V48.trees.group.visible = false;
    floorRoot.add(V48.trees.group);
  } catch (e) { V48.trees = null; V48.lastErr = 'trees:' + String(e && e.message || e); }

  /* ══════════════════════════════════════════════════════════════════════
     DARK ENGINE v4.9 (?v=84) 본편 통합 — 다크초코 v4.9 13~24탄 12모듈 + ASTRA 공통 코어 어댑터 5종.
     브리지가 기능별 try/catch 로 격리한다 — 하나가 실패해도 그 기능만 꺼지고 v4.8(?v=83) 경로가 그대로 유지된다.
     ══════════════════════════════════════════════════════════════════════ */
  const V49 = { bridge: null, lastErr: null };
  try {
    V49.bridge = createV49Bridge(THREE, renderer, {
      now: () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()),
      isMobile: IS_IOS || MOBILE_TIER,
      getTheme: () => (cfg ? cfg.theme : null),
      getFloorMaterial: () => (floorMeshRef && floorMeshRef.material ? floorMeshRef.material : null),
      getHeroRoot: () => (player && player.hero && player.hero.group) ? player.hero.group : null,
      getVillageLights: () => (villageAssets && villageAssets.town && Array.isArray(villageAssets.town.lights)) ? villageAssets.town.lights : [],
      getPlayer: () => ({ x: playerObj.x, z: playerObj.z }),
      getActiveEnemyRoots: () => enemies.filter((e) => e && e.alive && e.model && e.model.group).map((e) => e.model.group),
      getHpRatio: () => (rt && rt.maxHp > 0 ? rt.hp / rt.maxHp : 1),
      getBossActive: () => !!(boss && boss.alive && cfg && cfg.isBoss),
      // v85 실배선 훅 — 씬·카메라·태양 라이트·적 목록·아레나 경계 등(브리지가 기능별 try/catch 로만 사용)
      getScene: () => scene,
      getCamera: () => camera,
      getWorldScale: () => WORLD_SCALE,
      getSunLight: () => (V48.sunShadow && V48.sunShadow.getLight ? V48.sunShadow.getLight() : null),
      getSunDirection: () => (V48.sunShadow && V48.sunShadow.getDirection ? V48.sunShadow.getDirection() : null),
      getArenaBounds: () => (cfg && cfg.bounds ? { x: cfg.bounds.x, z: cfg.bounds.z } : null),
      isBossFloor: () => !!(cfg && cfg.isBoss),
      getBossPhase: () => {
        if (!boss || !boss.alive || !cfg || !cfg.isBoss) return null;
        if (boss.enraged || (boss.raidPhase || 1) >= 4) return 'enrage';
        if ((boss.raidPhase || 1) >= 2) return 'phase2';
        return 'phase1';
      },
      getEnemies: () => enemies.filter((e) => e && e.alive && e.model && e.model.group).map((e) => ({
        id: e.id, root: e.model.group, x: e.x, z: e.z,
        radius: e.radius || 0.5, height: e.height || 1.8, boss: !!(e.def && e.def.boss),
      })),
      getPlayerState: () => ({ x: playerObj.x, z: playerObj.z, facing: { x: playerObj.faceX, z: playerObj.faceZ } }),
      getSceneLights: () => ({ ambient, hemi, sun: moon, fill: floorFill }),
      isLowEnd: () => !!(V48.deviceProfile && V48.deviceProfile.lowEnd),
      getUalLoader: () => (V48_UAL_ENABLED ? () => ensureUalAssets() : null),
      // v85 DOT 보완② — 호스트 프레임 통계(실제 rAF 프레임 간격 ms · 오케스트레이터 p95 · 티어). 브리지가 hostFrame 계측에만 사용.
      getHostFrameStats: () => ({
        frameMs: (V48.lastRawDt || 0) * 1000,
        p95Ms: (V48.frame && Number.isFinite(V48.frame.p95Ms)) ? V48.frame.p95Ms : null,
        tier: V48.frame ? V48.frame.tierName : null,
      }),
      // v87 — ASTRA #561~#564 CPU 계획 입력(지형 LOD 미리보기의 뷰포트·fov 추정용)
      getViewport: () => ({ width: canvas.clientWidth || 1, height: canvas.clientHeight || 1, fovY: camera && camera.fov ? camera.fov * Math.PI / 180 : Math.PI / 3 }),
    });
  } catch (e) { V49.bridge = null; V49.lastErr = 'init:' + String(e && e.message || e); }

  /* ── 4레이어 지형 스플랫 — 텍스처 팩(hd/albedo+height · nr/normal+rough+ao) 비동기 로드 ── */
  try {
    const loader = new THREE.TextureLoader();
    const baseUrl = new URL('../assets/splat-v46/', import.meta.url).href.replace(/\/$/, '');
    const urls = SplatIBL.splatPackUrls(baseUrl);
    let left = 8;
    const done = () => { left -= 1; if (left === 0) { V47.splatTextures.ready = true; try { refreshSplatGround(); } catch (e) { /* noop */ } } };
    const fail = () => { V47.splatTextures.ready = false; };
    V47.splatTextures.ah = urls.ah.map((u) => loader.load(u, done, undefined, fail));
    V47.splatTextures.nr = urls.nr.map((u) => loader.load(u, done, undefined, fail));
  } catch (e) { V47.splatTextures.ready = false; }

  /** RGBA 스플랫 마스크(512/256): R=흙길 · G=잔디 · B=고대 판석 · A=웅덩이 — 마을 배치/던전 레이아웃에서 결정론적으로 베이크 */
  function buildSplatMask(kind, info) {
    const S = MOBILE_TIER ? 256 : 384;
    const data = new Uint8Array(S * S * 4);
    const L = info.L;
    for (let j = 0; j < S; j++) {
      const lz = ((j + 0.5) / S - 0.5) * L;
      for (let i = 0; i < S; i++) {
        const lx = ((i + 0.5) / S - 0.5) * L;
        let road = 0, grass = 0, slab = 0, pud = 0;
        const n1 = v47Fbm(lx * 0.09 + 1.3, lz * 0.09 + 4.1);
        if (kind === 'village') {
          // v91 — 마을 스플랫 마스크(village_meadow_v91): TownV48_Ground 위에 깔리는 따뜻한 잔디/맨흙.
          //   실제 판석(TownV48_PlazaSlab)·흙(TownV49_Mud)·흙길 리본이 바닥을 나눠 덮으므로,
          //   여기서는 villageLawnCoverage 로 잔디(G)와 맨흙(R) 비율만 정한다(성소 고리·판석·길·모닥불·건물 밑 등은 0).
          const cov = VillageMeadow91.villageLawnCoverage(lx, lz, TOWN_V45_LAYOUT);
          grass = cov;
          road = clamp((1 - cov) * 0.85, 0, 1);
          slab = 0; pud = 0;
        } else {
          const bx = info.bx, bz = info.bz;
          if (kind === 'corridor') {
            slab = 1 - v47Sstep(bz * 0.58, bz * 0.82, Math.abs(lz) + (n1 - 0.5) * 1.6);
            road = 1 - slab;
          } else {
            const d = Math.hypot(lx / (bx * 0.86), lz / (bz * 0.86));
            slab = 1 - v47Sstep(0.70, 1.0, d + (n1 - 0.5) * 0.16);
            road = 1 - slab;
          }
          const pn = v47Fbm(lx * 0.17 + 7.7, lz * 0.2 + 2.9);
          pud = v47Sstep(0.56, 0.66, pn) * (0.35 + 0.65 * slab);
          grass = 0.03;
        }
        const o = (j * S + i) * 4;
        data[o] = Math.round(255 * clamp(road, 0, 1));
        data[o + 1] = Math.round(255 * clamp(grass, 0, 1));
        data[o + 2] = Math.round(255 * clamp(slab, 0, 1));
        data[o + 3] = Math.round(255 * clamp(pud, 0, 1));
      }
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  /** 현재 테마 바닥(마을 기본 대지 · 지하묘지/피의 회랑 바닥)을 4레이어 스플랫 재질로 교체 */
  function applySplatToFloor(theme, cfg2) {
    if (!V47.splatTextures.ready || !floorGroup) return false;
    let target = null, info = null;
    if (theme === 'village') {
      // v91 — v4.8/v4.9 에서 대지 메시가 TownV48_Ground 로 개명되면서 예전 TownV45_Ground 조회가 실패해
      //   스플랫이 마을에 한 번도 적용되지 않았다(원인). 새 이름 → 옛 이름 순서로 찾는다(폴백).
      target = floorGroup.getObjectByName('TownV48_Ground') || floorGroup.getObjectByName('TownV45_Ground');
      if (!target) return false;
      info = { kind: 'village', L: 100 };
    } else if (theme === 'crypt' || theme === 'corridor') {
      target = floorMeshRef;
      if (!target || !target.material) return false;
      info = { kind: theme, L: 2 * (Math.max(cfg2.bounds.x, cfg2.bounds.z) + 0.8), bx: cfg2.bounds.x, bz: cfg2.bounds.z };
    } else return false;
    if (target.userData && target.userData.v47Splat) return true;
    try {
      const mask = buildSplatMask(info.kind, info);
      const mat = SplatIBL.createTerrainSplatMaterial(THREE, {
        ah: V47.splatTextures.ah, nr: V47.splatTextures.nr, splatMap: mask,
        heightSharp: 10, heightContrast: 1.25, antiTile: 'auto', rotSlab: false, rotPuddle: true,
        maskScale: 1 / (WORLD_SCALE * info.L), maskOffset: [0.5, 0.5],
        splatTint: info.kind === 'village' ? VillageMeadow91.VILLAGE_SPLAT_TINT : [0.17, 0.18, 0.24],
        grassTint: info.kind === 'village' ? VillageMeadow91.VILLAGE_SPLAT_GRASS_TINT : undefined,
        envTier: 'wet_ground', envMapIntensity: 0.55, anisotropy: MOBILE_TIER ? 1 : 4, time: animTime, name: 'v47_terrain_splat_' + info.kind,
      });
      // v4.8.3 (?v=79) — 마을 스플랫 바닥에 절차 이끼 마스크 주입(분수 주변·담장/건물 밑·석판 틈 · 추가 드로우콜 0)
      try {
        if (info.kind === 'village') {
          const mm = TownArtV48.getActiveTownMoss ? TownArtV48.getActiveTownMoss() : null;
          if (mm && mm.texture) TownArtV48.patchSplatMoss(mat, mm);
        }
      } catch (e) { /* noop */ }
      const prev = target.material;
      target.material = mat;
      target.userData = target.userData && typeof target.userData === 'object' ? target.userData : {};
      target.userData.v47Splat = true;
      V47.splatMats.push({ mat, mask });
      if (prev && prev !== mat && theme === 'village') {
        try { if (prev.map && prev.map.userData && prev.map.userData.ownTexture && prev.map.dispose) prev.map.dispose(); } catch (e) { /* noop */ }
        try { if (prev.dispose) prev.dispose(); } catch (e) { /* noop */ }
      }
      V47.splat = mat; V47.splatKind = info.kind;
      return true;
    } catch (e) { return false; }
  }

  /** 텍스처 팩 로드 완료 시 — 이미 지어진 현재 바닥에 스플랫 적용 */
  function refreshSplatGround() {
    if (!V47.splatTextures.ready) return;
    try {
      if (cfg && cfg.theme === 'village') applySplatToFloor('village', cfg);
      else if (cfg && (cfg.theme === 'crypt' || cfg.theme === 'corridor')) applySplatToFloor(cfg.theme, cfg);
    } catch (e) { /* noop */ }
  }

  /** 층 전환 시 v4.7 바닥 핸들(물·풀/바위·스플랫 재질) 정리 */
  function disposeV47Floor() {
    for (const h of V47.floorHandles) { try { if (h && typeof h.dispose === 'function') h.dispose(); } catch (e) { /* noop */ } }
    V47.floorHandles = []; V47.foliage = null; V47.water = []; V47.villageMeadow = null;
    for (const m of V47.splatMats) { try { if (m.mat && m.mat.dispose) m.mat.dispose(); } catch (e) { /* noop */ } try { if (m.mask && m.mask.dispose) m.mask.dispose(); } catch (e) { /* noop */ } }
    V47.splatMats = []; V47.splat = null; V47.splatKind = null;
    if (V47.trail) { try { V47.trail.clear(); } catch (e) { /* noop */ } }
    if (V47.sparks) { try { V47.sparks.clear(); } catch (e) { /* noop */ } }
    if (V47.decals) { try { V47.decals.clear(); } catch (e) { /* noop */ } }
    V47.trailUntil = 0;
  }

  /** 마을 바닥층 — 4레이어 스플랫 대지 + 실사 물웅덩이(puddle) + 바람 풀포기·이끼 바위·먼지 */
  function buildVillageV47() {
    applySplatToFloor('village', cfg);
    const puddles = [[-4.8, 6.4, 3.4, 2.2, 0.4], [5.6, 5.2, 3.0, 2.0, 1.2], [-8.4, 1.4, 2.6, 1.8, 0.3], [7.6, -1.2, 3.0, 2.0, 1.6], [4.2, -10.8, 2.8, 1.8, 0.2]];
    try {
      for (let i = 0; i < puddles.length; i++) {
        const pz = puddles[i];
        const w = WaterV47.createRealisticWater(THREE, { preset: 'puddle', width: pz[2] * 1.86, length: pz[3] * 1.86, position: [pz[0], V47_LAYER_Y.waterVillage, pz[1]], rotationY: pz[4], segmentsX: MOBILE_TIER ? 20 : 32, segmentsZ: MOBILE_TIER ? 14 : 24, seed: 4701 + i, opacity: 0.94 });
        w.group.renderOrder = 4;
        floorGroup.add(w.group);
        V47.floorHandles.push(w); V47.water.push(w);
      }
    } catch (e) { /* noop */ }
    try {
      // v91 — 마을 입체 풀·잔디 배선(village_meadow_v91): 따뜻한 올리브·골든·마른 풀잎 팔레트 + 인스턴스 색조 변주.
      //   아트 디렉션: 던전=다크판타지 / 마을=따뜻한 휴식 공간(Safe Haven). 마을 전용이며 드로우콜은 기존과 동일(풀 1 InstancedMesh).
      //   비울 곳: 여신 성소 플랫폼·판석 주 이동로·모닥불 주변·NPC 발밑·플레이어 링·시설 상호작용 반경 → buildVillageGrassScatter 가 정확히 제외.
      //   깔 곳: 건물 벽면/기단·우물(분수) 주변·성문 양옆·나무 밑·길가 가장자리·웅덩이 테두리·광장 밖 초지.
      const plan = VillageMeadow91.buildVillageGrassScatter({
        layout: TOWN_V45_LAYOUT, obstacles: Rules.VILLAGE.obstacles, facilities: Rules.VILLAGE_FACILITIES,
        npcStarts: villageNpcs.map((n) => ({ x: n.x, z: n.z })), mobile: MOBILE_TIER, seed: 0x91a7,
      });
      const fol = WorldLodV47.createFoliageAndRockLayer(THREE, {
        seed: 4711,
        area: { minX: -27, maxX: 27, minZ: -21, maxZ: 21 },
        grass: { instances: plan.grass, height: 0.66, width: 0.86, windSpeed: 1.5, windAmp: 0.13, alphaTest: 0.42, color: 0xffffff,
          bladePalette: VillageMeadow91.VILLAGE_GRASS_BLADE_PALETTE, colorVariance: 0.08 },
        rock: { instances: plan.rocks, roughnessVar: 0.22 },
        dust: { count: MOBILE_TIER ? 55 : 110, area: { minX: -26, maxX: 26, minZ: -20, maxZ: 20 }, seed: 4712, size: 0.34, opacity: 0.36, color: 0xffd9a8, minY: 0.4, maxY: 6.0, windX: 0.5, windZ: 0.25 },
      });
      if (fol) { fol.group.position.y = 0.012; floorGroup.add(fol.group); V47.floorHandles.push(fol); V47.foliage = fol; V47.villageMeadow = plan.stats; }
    } catch (e) { /* noop */ }
  }

  /** 야외 필드 바닥층 — 흐르는 개울(stream) + 바람 풀포기·이끼 바위·먼지 */
  function buildFieldV47(cfg2) {
    const bi = Number.isFinite(cfg2.fieldBiome) ? cfg2.fieldBiome : 0;
    if (bi !== 2) {
      try {
        const w = WaterV47.createRealisticWater(THREE, { preset: 'stream', width: 3.4, length: 21, position: [6.4, V47_LAYER_Y.waterField, 0.4], rotationY: -0.42, segmentsX: MOBILE_TIER ? 24 : 36, segmentsZ: MOBILE_TIER ? 60 : 96, seed: 4702 + bi });
        w.group.renderOrder = 4;
        floorGroup.add(w.group);
        V47.floorHandles.push(w); V47.water.push(w);
      } catch (e) { /* noop */ }
    }
    try {
      const fol = WorldLodV47.createFoliageAndRockLayer(THREE, {
        seed: 4713 + bi,
        area: { minX: -15, maxX: 15, minZ: -11.5, maxZ: 11.5 },
        grass: { count: MOBILE_TIER ? 130 : 260, area: { minX: -14.6, maxX: 14.6, minZ: -11.2, maxZ: 11.2 }, seed: 4720 + bi, height: 0.72, width: 0.82, windSpeed: 1.7, windAmp: 0.14, alphaTest: 0.42, color: bi === 2 ? 0x9a8a6a : 0xc4d6a8 },
        rock: { count: MOBILE_TIER ? 28 : 56, area: { minX: -14.8, maxX: 14.8, minZ: -11.3, maxZ: 11.3 }, seed: 4730 + bi, scaleMin: 0.35, scaleMax: 1.05 },
        dust: { count: MOBILE_TIER ? 70 : 140, area: { minX: -15, maxX: 15, minZ: -11.5, maxZ: 11.5 }, seed: 4740 + bi, size: 0.36, opacity: 0.4, color: bi === 2 ? 0xffa060 : 0xffe0b0, minY: 0.4, maxY: 6.0, windX: 0.7, windZ: 0.35 },
      });
      if (fol) { fol.group.position.y = 0.014; floorGroup.add(fol.group); V47.floorHandles.push(fol); V47.foliage = fol; }
    } catch (e) { /* noop */ }
  }

  /** 던전 바닥층 — 4레이어 스플랫(지하묘지·피의 회랑) + 고인 물웅덩이 */
  function buildDungeonV47(theme, cfg2) {
    if (theme === 'crypt' || theme === 'corridor') applySplatToFloor(theme, cfg2);
    if (theme === 'crypt') {
      try {
        const spots = [[-6.2, 3.4, 3.4, 2.3, 0.35, 4711], [6.8, -5.2, 3.0, 2.1, 1.1, 4712]];
        for (let i = 0; i < spots.length; i++) {
          const sp = spots[i];
          const w = WaterV47.createRealisticWater(THREE, { preset: 'puddle', width: sp[2], length: sp[3], position: [sp[0], V47_LAYER_Y.waterDungeon, sp[1]], rotationY: sp[4], segmentsX: MOBILE_TIER ? 18 : 28, segmentsZ: MOBILE_TIER ? 14 : 20, seed: sp[5], opacity: 0.92 });
          w.group.renderOrder = 4; floorGroup.add(w.group); V47.floorHandles.push(w); V47.water.push(w);
        }
      } catch (e) { /* noop */ }
    }
  }

  /** 테마별 IBL · 날씨/환경음 · 은은한 빛내림 설정 */
  function applyThemeEnvV47(theme, cfg2) {
    // v4.8.3 — 테마별 감성 그레이드 강도(FXAA 패스의 스플릿 톤·채도)·iOS LDR 파이프라인에도 동일 적용
    try {
      postGrade = theme === 'village' ? 1.0 : theme === 'field' ? 0.85 : (theme === 'abyss' ? 0.35 : 0.42);
      // ?v=93 옵트인일 때만 Post-FX 예산 구성을 존중해 반영 — OFF 면 기존 경로(그레이드 값만 갱신) 그대로.
      if (astraOptEnabled()) applyAstraPostFxState();
      else { if (fxaaPass) fxaaPass.uniforms.uGrade.value = postGrade; if (iosFxaa) iosFxaa.setGrade(postGrade); }
    } catch (e) { /* noop */ }
    try {
      if (theme === 'village') {
        V47.iblPreset = null; // 마을은 v4.1 스튜디오 환경맵(townEnvRT) 유지
      } else if (V47.ibl) {
        const preset = theme === 'field' ? 'field' : 'dungeon';
        if (V47.iblPreset !== preset) { V47.ibl.rebake(preset); V47.iblPreset = preset; }
        scene.environment = V47.ibl.texture;
        scene.environmentIntensity = MOBILE_TIER ? 0.7 : 0.95;
      }
    } catch (e) { /* noop */ }
    let weather = 'clear', fade = 1.2, fog = null;
    // v4.8.1 — 마을·야외 지면 mist 색은 기존 톤 유지(밝은 색으로 바꾸면 지면이 하얗게 쏠림). 푸른 하늘은 스카이돔·안개색으로만 표현.
    // v91 — 마을(휴식 공간) 높이안개만 차가운 회청색(#9fb2c4) → 따뜻한 황혼 안개(village_meadow_v91). 야외 필드는 그대로.
    if (theme === 'village') { weather = 'mist'; const vf = VillageMeadow91.VILLAGE_WARM_THEME.weatherFog; fog = { fogDensity: vf.fogDensity, fogHeight: vf.fogHeight, fogColor: vf.fogColor }; }
    else if (theme === 'field') {
      const bi = (cfg2 && Number.isFinite(cfg2.fieldBiome)) ? cfg2.fieldBiome : 0;
      weather = bi === 0 ? 'rain' : 'mist';
      fade = 1.4;
      if (bi === 0) fog = { fogDensity: 0.30, fogHeight: 1.9 };
      else fog = { fogDensity: 0.2, fogHeight: 1.8, fogColor: '#9fb2c4' };
    } else if (theme === 'crypt' || theme === 'corridor') { weather = 'clear'; fade = 0.8; fog = { fogDensity: 0.06, fogHeight: 1.0 }; }
    if (V47.weather) {
      try { V47.weather.setFog({ fogColor: null, fogHeight: null, fogDensity: null }); } catch (e) { /* noop */ }
      try { V47.weather.setWeather(weather, fade); } catch (e) { /* noop */ }
      if (fog) { try { V47.weather.setFog(fog); } catch (e) { /* noop */ } }
      try { V47.weather.setCenter(playerObj.x * WORLD_SCALE, playerObj.z * WORLD_SCALE); } catch (e) { /* noop */ }
    }
    if (V47.soundscape) { try { V47.soundscape.setWeather(weather, 1.5); } catch (e) { /* noop */ } }
    if (V47.godray) {
      try {
        const gi = clampGodrayV47(theme === 'village' ? 0.09 : theme === 'field' ? 0.085 : theme === 'abyss' ? 0.075 : 0.08);
        V47.godrayIntensity = gi;
        V47.godray.setIntensity(gi);
        V47.godray.setVisible(true);
        if (theme === 'village' || theme === 'crypt' || theme === 'corridor') { V47.godray.group.position.set(0, V47_LAYER_Y.godray, 4.5); V47.godray.group.rotation.y = 0; }
        else if (theme === 'field') { V47.godray.group.position.set(1.5, V47_LAYER_Y.godray, 1.0); V47.godray.group.rotation.y = 0.6; }
        else { V47.godray.group.position.set(0, V47_LAYER_Y.godray, 3.0); V47.godray.group.rotation.y = 0.25; }
      } catch (e) { /* noop */ }
    }
    // v4.8.1 — 하늘: 마을·야외 필드만 표시(던전 실내는 어두운 지하 톤 유지). 마을·야외는 맑은 푸른 하늘 + FBM 구름 레이어.
    try {
      if (V47.sky) {
        const showSky = theme === 'village' || theme === 'field';
        V47.sky.mesh.visible = showSky;
        // 야외 필드는 바이옴 자체 캔버스 스카이돔(skyDome) 대신 이 푸른 하늘 + 구름 스카이돔을 보여 준다(이중 스카이돔 제거).
        if (fieldBiome && fieldBiome.group) { const bioSky = fieldBiome.group.getObjectByName('skyDome'); if (bioSky) bioSky.visible = !showSky; }
        if (showSky) {
          const bi = (cfg2 && Number.isFinite(cfg2.fieldBiome)) ? clamp(Math.round(cfg2.fieldBiome), 0, 2) : 0;
          const key = theme === 'village' ? 'village' : ('field' + bi);
          const pal = V47_SKY_PALETTES[key] || V47_SKY_PALETTES.village;
          V47.skyPreset = key;
          const u = V47.sky.material.uniforms;
          u.uSkyZenith.value.setHex(pal.zenith); u.uSkyMid.value.setHex(pal.mid);
          u.uSkyHorizon.value.setHex(pal.horizon); u.uSkyGround.value.setHex(pal.ground);
          u.uSkySunColor.value.setHex(pal.sun);
          u.uSkySunDir.value.set(pal.sunDir[0], pal.sunDir[1], pal.sunDir[2]).normalize();
          u.uSkySunGlow.value = pal.glow;
          u.uCloudAmt.value = pal.cloud || 0;
          u.uCloudOpacity.value = pal.cloudOpacity || 0;
          if (pal.cloudLit) u.uCloudLit.value.setHex(pal.cloudLit);
          if (pal.cloudShade) u.uCloudShade.value.setHex(pal.cloudShade);
          V47.sky.mesh.position.copy(camera.position);
        } else V47.skyPreset = null;
      }
    } catch (e) { /* noop */ }
  }

  /** 핫픽스 — iOS/모바일 빛내림 강도 상한 0.22 (밝기 스파이크·가산 블렌딩 번쩍임 차단) */
  function clampGodrayV47(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    // v4.8 — 빛내림은 0.12 상한(실효 0.06~0.11). 그 이상은 단단한 막대기처럼 보여 금지.
    return clamp(n, 0, 0.12);
  }

  /** 적응형 FPS 품질 방어기 — 3단(HIGH/MEDIUM/LOW) 예산 반영 */
  function applyQualityTier(tier) {
    V47.tier = tier;
    const baseCap = PIXEL_RATIO_CAP; // v4.8.3 — 데스크톱·모바일 공통 1.5 상한(발열 억제)
    const budgets = PostFxV47.QUALITY_BUDGETS;
    const b = budgets[tier] || budgets.HIGH;
    try {
      // v4.8.3 — 모바일은 품질 강등 시에도 픽셀비를 1.35 밑으로 내리지 않는다(네모칸·도트 계단 방지, 1.35~1.5 유지)
      const dev = Math.min(window.devicePixelRatio || 1, baseCap);
      let pr = dev * clamp(b.pixelRatio, 0.66, 1);
      if (MOBILE_TIER) pr = Math.max(Math.min(1.35, dev), pr);
      pr = Math.max(0.5, Math.min(baseCap, pr));
      renderer.setPixelRatio(pr); resize();
    } catch (e) { /* noop */ }
    qualityBloomMult = tier === 'LOW' ? 0.5 : tier === 'MEDIUM' ? 0.8 : 1;
    applyBloomStrength();
    V47.particleScale = clamp(b.particleDensity, 0.32, 1);
  }

  /** 공격 시작 시 무기 궤적 리본 활성화 */
  function v47TrailBegin(kind, dur) {
    if (!V47.trail) return;
    V47.trailKind = kind || 'attack';
    V47.trailSpan = Math.max(0.12, dur || 0.28);
    V47.trailUntil = animTime + V47.trailSpan;
    V47.trailArc = kind === 'whirl' ? 3.4 : kind === 'smash' ? 1.7 : 1.8;
    V47.trailReach = kind === 'smash' ? 1.5 : kind === 'whirl' ? 1.7 : 1.25;
    try {
      V47.trail.setIntensity(kind === 'whirl' ? 0.42 : 0.3);
      if (kind === 'whirl') V47.trail.setPreset('flame');
      else if (curHeroClass === 'mage') V47.trail.setPreset('arcane');
      else if (curHeroClass === 'rogue') V47.trail.setPreset('emerald');
      else if (curHeroClass === 'ranger') V47.trail.setPreset('holy');
      else V47.trail.setPreset('steel');
    } catch (e) { /* noop */ }
  }

  /** 무기 궤적 리본 — 공격 중에만 궤적을 밀어 넣고 아니면 페이드 */
  function updateWeaponTrail() {
    if (!V47.trail) return;
    try {
      if (animTime < V47.trailUntil) {
        const k = clamp(1 - (V47.trailUntil - animTime) / V47.trailSpan, 0, 1);
        const baseAng = Math.atan2(playerObj.faceX, playerObj.faceZ);
        const a = baseAng + lerp(-V47.trailArc * 0.5, V47.trailArc * 0.5, k);
        const tip = { x: playerObj.x + Math.sin(a) * V47.trailReach, y: 1.16 + Math.sin(k * Math.PI) * 0.14, z: playerObj.z + Math.cos(a) * V47.trailReach };
        const base = { x: playerObj.x + Math.sin(a) * 0.22, y: 0.94, z: playerObj.z + Math.cos(a) * 0.22 };
        V47.trail.update(animTime, tip, base);
      } else V47.trail.update(animTime);
    } catch (e) { /* noop */ }
  }

  function collectBlobActors() {
    const arr = [];
    arr.push({ x: playerObj.x, z: playerObj.z, width: 1.02, height: 0, opacity: 0.42 });
    for (const a of allies) if (a.alive) arr.push({ x: a.x, z: a.z, width: 0.86, height: 0, opacity: 0.36 });
    for (const en of enemies) if (en.alive) arr.push({ x: en.x, z: en.z, width: en.def.boss ? 3.4 : (en.radius || 0.55) * 1.9 + 0.12, height: 0, opacity: en.def.boss ? 0.5 : 0.4 });
    for (const u of aiUsers) if (u.alive !== false) arr.push({ x: u.x, z: u.z, width: 0.82, height: 0, opacity: 0.32 });
    for (const n of villageNpcs) arr.push({ x: n.x, z: n.z, width: 0.82, height: 0, opacity: 0.32 });
    return arr;
  }

  /** v4.7 매 프레임 갱신 — 날씨·환경음·빛내림·비네팅·카메라쉐이크·풀/물·전투FX·블롭그림자 */
  function updateV47(dt) {
    const wx = playerObj.x * WORLD_SCALE, wz = playerObj.z * WORLD_SCALE;
    // v4.8.1 — 구름 레이어 바람 드리프트(스카이돔 셰이더 uCloudTime = 애니메이션 시계)
    if (V47.sky && V47.sky.mesh.visible) { try { V47.sky.material.uniforms.uCloudTime.value = animTime; } catch (e) { /* noop */ } }
    if (V47.weather) { try { V47.weather.update(dt, [wx, wz]); } catch (e) { /* noop */ } }
    if (V47.soundscape) { try { V47.soundscape.update(dt); } catch (e) { /* noop */ } }
    if (V47.godray) { try { V47.godray.update(animTime); } catch (e) { /* noop */ } }
    if (V47.vignette) { try { V47.vignette.update(dt); if (rt && rt.maxHp > 0) V47.vignette.setHealth(clamp(rt.hp / rt.maxHp, 0, 1)); } catch (e) { /* noop */ } }
    if (V47.camRig) { try { V47.camRig.update(vfxStep); } catch (e) { /* noop */ } }
    if (V47.foliage) { try { V47.foliage.update(animTime); } catch (e) { /* noop */ } }
    for (const w of V47.water) { try { w.update(animTime); } catch (e) { /* noop */ } }
    if (V47.splat) {
      try {
        const dc = V47.splat.userData && V47.splat.userData.dcSplat;
        if (dc && dc.uniforms) {
          dc.uniforms.uSplatTime.value = animTime;
          const wetN = clamp((V47.wet && V47.wet.wetness != null ? V47.wet.wetness : 0.15), 0, 1);
          if (dc.uniforms.uWetStrength) dc.uniforms.uWetStrength.value = clamp(0.55 + wetN * 1.05, 0, 2);
        }
      } catch (e) { /* noop */ }
    }
    updateWeaponTrail();
    if (V47.sparks) { try { V47.sparks.update(time); } catch (e) { V47.lastErr = 'sparksUpd:' + String(e && e.message || e); } }
    if (V47.decals) { try { V47.decals.update(time); } catch (e) { V47.lastErr = 'decalsUpd:' + String(e && e.message || e); } }
    if (V47.blob) { try { V47.blob.update(collectBlobActors()); } catch (e) { /* noop */ } }
  }

  /** 적 타격 순간 — 격돌 스파크·바닥 데칼·미세 카메라 쉐이크 */
  function v47HitFx(en, payload) {
    try {
      const crit = !!(payload && payload.crit);
      const source = (payload && payload.source) || 'attack';
      const heavy = source === 'smash' || source === 'meteor' || source === 'whirlwind';
      if (V47.sparks) {
        V47.sparks.setPalette(crit ? 'gold' : source === 'whirlwind' ? 'flame' : 'gold');
        const power = clamp((crit ? 1.3 : 0.72) + (heavy ? 0.55 : 0), 0.5, 2.2);
        V47.sparks.fire({ x: en.x, y: (en.height || 1) * 0.62, z: en.z }, { power, normal: { x: en.x - playerObj.x, y: 0.28, z: en.z - playerObj.z }, time });
      }
      V47.hitSeq += 1;
      if (V47.decals && (crit || heavy || V47.hitSeq % 3 === 0)) {
        V47.decals.spawn(crit || heavy ? 'crack' : 'scorch', { x: en.x, z: en.z }, { radius: crit ? 0.95 : 0.72, rotation: (V47.hitSeq * 1.37) % 6.283, life: crit ? 11 : 8, time });
      }
      if (V47.camRig) V47.camRig.addTrauma(crit ? 0.38 : heavy ? 0.34 : 0.2);
    } catch (e) { V47.lastErr = 'hitFx:' + String(e && e.message || e); }
  }

  /** 플레이어 피격 — 비네팅 플래시 + 카메라 트라우마 */
  function v47HurtFx(dmg) {
    try {
      const frac = rt && rt.maxHp ? clamp((dmg || 0) / (rt.maxHp * 0.25), 0.35, 1) : 0.6;
      if (V47.camRig) V47.camRig.addTrauma(0.3 + frac * 0.4);
      if (V47.vignette) V47.vignette.flash(clamp(0.4 + frac * 0.5, 0.4, 0.95));
    } catch (e) { /* noop */ }
  }

  /* ── v4.8 본편 연동 헬퍼 ─────────────────────────────── */
  function v48ZoneOfTheme(theme) {
    if (theme === 'village') return 'village';
    if (theme === 'field') return 'field';
    if (theme === 'abyss') return 'boss';
    return 'catacomb';
  }
  function v48AudioZone(theme, isBoss) {
    if (theme === 'village') return 'arden_town';
    if (theme === 'field') return 'field_combat';
    if (isBoss || theme === 'abyss') return 'boss_azgorath';
    return 'catacomb';
  }
  /** v4.8 공간 SFX — 월드 좌표(x,z) 거리 감쇠·스테레오 패닝. iOS 첫 터치 언락 전에는 조용히 무시된다. */
  function v48Sfx(name, x, z, vol) {
    if (!V48.audio) return;
    try { V48.audio.play(name, { x: (x == null ? playerObj.x : x) * WORLD_SCALE, z: (z == null ? playerObj.z : z) * WORLD_SCALE, volume: vol == null ? 0.8 : vol }); } catch (e) { /* noop */ }
  }
  /** v4.8 — 테마 진입 시 렌더·오디오·존(오케스트레이터)·카메라 클램프 경계 동기화 */
  function applyThemeEnvV48(theme, cfg2) {
    V48.theme = theme;
    const isBoss = !!(cfg2 && cfg2.isBoss);
    const zone = v48ZoneOfTheme(theme);
    const ao = (theme === 'village') ? 'arden_dusk' : theme === 'field' ? ((cfg2 && cfg2.fieldBiome === 2) ? 'azgorath_arena' : (cfg2 && cfg2.fieldBiome === 1 ? 'arden_noon' : 'arden_dusk')) : (theme === 'abyss' ? 'azgorath_arena' : 'catacomb');
    if (V48.atmo) { try { if (V48.aoZone !== ao) { V48.aoZone = ao; V48.atmo.transitionTo(ao, 0.9); } } catch (e) { /* noop */ } }
    if (V48.audio) { try { V48.audio.setZone(v48AudioZone(theme, isBoss), { fadeSeconds: 1.4 }); } catch (e) { /* noop */ } }
    if (V48.loop) { try { if (typeof V48.loop.getZone === 'function' ? V48.loop.getZone() !== zone : V48.zone !== zone) V48.loop.enterZone(zone); } catch (e) { /* noop */ } }
    V48.zone = zone;
    // 태양 PCF 그림자: 마을·필드·던전 공통 — iOS(CONTACT_ONLY)만 접지 그림자 폴백
    try {
      if (V48.sunShadow) {
        const l = V48.sunShadow.getLight();
        const on = V48_SHADOW_TIER !== 'CONTACT_ONLY';
        if (l) { l.visible = on; l.intensity = theme === 'village' ? 0.95 : theme === 'field' ? 1.1 : theme === 'abyss' ? 0.35 : 0.28; }
        if (on && renderer.shadowMap) { renderer.shadowMap.enabled = true; try { renderer.shadowMap.type = THREE.PCFSoftShadowMap; } catch (e) { /* noop */ } }
        if (V48.contact) V48.contact.setFallbackMode(V48.sunShadow.isContactFallback());
      }
    } catch (e) { /* noop */ }
    // 카메라 벽 클램프 경계(월드 좌표 = 로컬 × WORLD_SCALE + 여유)
    try {
      if (V48.camClamp && cfg2 && cfg2.bounds) {
        // ?v=89 — 보스방은 거대 보스 프레이밍(거리 28.5m)을 위해 카메라 여유를 6m→12m 로 넓힌다(클램프가 피치를 망가뜨리지 않게).
        const camMargin = cfg2.isBoss ? 12 : 6;
        const bxw = cfg2.bounds.x * WORLD_SCALE + camMargin, bzw = cfg2.bounds.z * WORLD_SCALE + camMargin;
        V48.camClamp.setBounds({ minX: -bxw, maxX: bxw, minZ: -bzw, maxZ: bzw, minY: 0.9, maxY: 60 });
      }
    } catch (e) { /* noop */ }
  }
  /** v4.8 — 카메라 오클루전 장애물 해제 */
  function v48ClearOccluders() {
    if (V48.occl && V48.occlHandles) { for (const h of V48.occlHandles) { try { V48.occl.unregisterObstacle(h); } catch (e) { /* noop */ } } }
    V48.occlHandles = [];
  }
  /** v4.8 — 건물 그룹(TownV48_Bld_*·성문·웨이포인트) 자식 메시에서 바운드·재질을 자동 수집해 오클루전 장애물로 등록 */
  function v48RegisterOccluders() {
    if (!V48.occl) return 0;
    v48ClearOccluders();
    if (!V48.occlHandles) V48.occlHandles = [];
    let count = 0;
    try {
      const roots = [];
      if (villageAssets) {
        if (villageAssets.town && villageAssets.town.group) roots.push(villageAssets.town.group);
        if (villageAssets.gateV4 && villageAssets.gateV4.group) roots.push(villageAssets.gateV4.group);
      }
      const groups = [];
      for (const root of roots) {
        root.updateMatrixWorld(true);
        root.traverse((o2) => {
          if (!o2 || o2.isMesh || !o2.children || !o2.children.length) return;
          const nm = String(o2.name || '');
          if (/^TownV48_Bld_|^TownV48_Gate$|^TownV48_Waypoint$/.test(nm)) groups.push(o2);
        });
      }
      const tmp = new THREE.Box3();
      const toBox = (b) => ({ minX: b.min.x, minY: b.min.y, minZ: b.min.z, maxX: b.max.x, maxY: b.max.y, maxZ: b.max.z });
      for (const g of groups) {
        if (count >= 80) break;
        const roofMats = [], wallMats = [];
        const roofBox = new THREE.Box3(), wallBox = new THREE.Box3();
        g.traverse((m) => {
          if (!m || !m.isMesh || m.isInstancedMesh || !m.material) return;
          if (m.isSprite || (m.material && m.material.isSpriteMaterial)) return;
          const nm = String(m.name || '');
          if (/Smoke|Glow|Haze|Flame|Spark/i.test(nm)) return;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          if (!mats.some((mm) => mm && typeof mm.opacity === 'number')) return;
          const isRoof = /roof|slate/i.test(nm);
          tmp.setFromObject(m);
          if (tmp.isEmpty()) return;
          if (isRoof) { roofBox.union(tmp); for (const mm of mats) if (mm && typeof mm.opacity === 'number' && roofMats.indexOf(mm) < 0) roofMats.push(mm); }
          else { wallBox.union(tmp); for (const mm of mats) if (mm && typeof mm.opacity === 'number' && wallMats.indexOf(mm) < 0) wallMats.push(mm); }
        });
        // 같은 재질이 지붕·벽 양쪽에 걸치면 이중 스왑을 막기 위해 벽 등록에서 제외한다.
        const roofOnly = roofMats.filter((m) => wallMats.indexOf(m) < 0);
        if (roofOnly.length && !roofBox.isEmpty()) {
          try { const h = V48.occl.registerObstacle(g, { kind: 'roof', materials: roofOnly, box: toBox(roofBox), capsuleRadius: 0.55 }); if (h) { V48.occlHandles.push(h); count += 1; } } catch (e) { V48.lastErr = 'occlReg:' + String(e && e.message || e); }
        }
        if (wallMats.length && !wallBox.isEmpty()) {
          try { const h = V48.occl.registerObstacle(g, { kind: 'wall', materials: wallMats, box: toBox(wallBox), capsuleRadius: 0.55 }); if (h) { V48.occlHandles.push(h); count += 1; } } catch (e) { V48.lastErr = 'occlReg:' + String(e && e.message || e); }
        }
      }
    } catch (e) { V48.lastErr = 'occlScan:' + String(e && e.message || e); }
    return count;
  }
  /** v4.8 — 3D 거리 마커 시설 등록(마을·보스방·포탈) */
  function v48RegisterMarkers(theme) {
    if (!V48.bridge) return;
    try {
      V48.bridge.registerFacilities([]);
      const W = WORLD_SCALE;
      if (theme === 'village' && cfg && cfg.isVillage) {
        const map = { forge: 'blacksmith', choko: 'goddess_shrine', gate: 'town_gate', portal: 'portal', alchemist: 'npc', campfire: 'npc', merchant: 'npc' };
        const list = [];
        for (const f of villageFacilities) {
          const type = map[f.id]; if (!type) continue;
          if (list.length >= 7) break;
          const item = { id: 'v48_' + f.id, type, position: { x: f.x * W, y: (f.y || 2.9) * W, z: f.z * W } };
          if (type === 'npc') { const lb = String(f.name || '').replace(/[^가-힣]/g, '').slice(0, 6); if (lb) item.label = lb; }
          list.push(item);
        }
        V48.bridge.registerFacilities(list);
      } else if (cfg && cfg.portal) {
        const list = [{ id: 'v48_portal', type: 'portal', position: { x: cfg.portal.x * W, y: 3.4 * W, z: cfg.portal.z * W } }];
        if (cfg.isBoss) list.push({ id: 'v48_boss', type: 'boss', position: { x: 0, y: 7.5 * W, z: (cfg.bounds.z - 4) * W } });
        V48.bridge.registerFacilities(list);
      }
    } catch (e) { V48.lastErr = 'markers:' + String(e && e.message || e); }
  }
  /* v87 — 거리 마커 겹침 회피: HUD 패널(제1장 카드·퀘스트·미니맵·상호작용 버튼 등)과 표시 중인 시설 라벨(.dg-vlabel,
     대화 배지 포함)에 겹치는 마커 텍스트는 위로 비켜 세우고, 자리가 없으면 그 프레임 숨긴다.
     모바일 가로(844×390)에서 '모닥불여관 · 4m'가 [💬 대화] 배지에, '여신 성소 · 20m'가 제1장 카드에 겹치던 문제. */
  const V87_MARKER_BLOCKERS = '#a1v48Chip, #dgQuest, .dg-minimap, .dg-mhud, .dg-party, .dg-tut, .dg-vact, .dg-interact, .dg-belt, .dg-topbar';
  /* v88 — 매 프레임 querySelectorAll+getBoundingClientRect 로 레이아웃 스래싱하던 것을 주기 캐시(120ms)로 완화.
     ?v=89 (DOT RECHECK #7993559286) — 이 캐시는 정적 HUD 블로커만 담는다. 움직이는 .dg-vlabel 사각형은
     v87CollectDynamicLabelBlockers() 로 매 프레임 실시간 수집해 120ms stale 회귀를 막는다.
     반환 배열은 캐시 원본이므로 호출측은 slice() 복사본에 마커 사각형을 누적한다. */
  const V87_BLOCKER_CACHE_MS = 120;
  function v87PushVisibleRect(out, n) {
    if (!n || n.hidden) return;
    const cs = getComputedStyle(n);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return;
    const r = n.getBoundingClientRect();
    if (r.width > 2 && r.height > 2) out.push(r);
  }
  function v87CollectMarkerBlockers() {
    const cache = V48._v87BlockersCache || (V48._v87BlockersCache = { at: -1e9, list: [] });
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    if (cache.at >= 0 && (now - cache.at) < V87_BLOCKER_CACHE_MS) return cache.list;
    cache.at = now;
    const out = cache.list;
    out.length = 0;
    try {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return out;
      for (const n of document.querySelectorAll(V87_MARKER_BLOCKERS)) v87PushVisibleRect(out, n);
    } catch (e) { /* noop */ }
    return out;
  }
  /* ?v=89 (DOT RECHECK #7993559286) — 동적 시설 라벨(.dg-vlabel)은 캐시하지 않고 매 프레임 현재 rect 를 수집한다.
     라벨은 마커처럼 매 프레임 transform 이 움직이므로 120ms 블로커 캐시에 넣으면 낡은 자리로 판정하게 된다. */
  function v87CollectDynamicLabelBlockers() {
    const out = [];
    try {
      if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return out;
      for (const n of document.querySelectorAll('.dg-vlabel')) {
        if (n && n.style && n.style.pointerEvents === 'none') continue; // 숨김 처리된 라벨은 제외
        v87PushVisibleRect(out, n);
      }
    } catch (e) { /* noop */ }
    return out;
  }
  /* ?v=89 (DOT HOLD #3) — 마커 라벨 실측 캐시(400ms)·블로커 사각형 캐시(120ms) 즉시 무효화.
     text 변경 외에 near/class 변경, HUD 요소 생성, 리사이즈, safe-area(회전·visualViewport) 변화가 있으면
     다음 프레임에 바로 다시 잰다. → v88 120ms 블로커 캐시가 HUD 상태 변화(퀘스트 접힘·시트 열림·근접 라벨 강조)에
     최대 120ms 낡던 문제도 함께 해소. */
  function invalidateMarkerRects(reason) {
    const c = V48._v87BlockersCache;
    if (c) { c.at = -1e9; if (c.list) c.list.length = 0; }
    const els = V48.markerEls || [];
    for (let i = 0; i < els.length; i += 1) { els[i]._mW = 0; els[i]._mH = 0; els[i]._mAt = 0; }
    V48._markerRectEpoch = (V48._markerRectEpoch || 0) + 1;
    V48.lastMarkerRectInvalidation = reason || 'manual';
    return V48._markerRectEpoch;
  }
  /* ?v=89 (DOT RECHECK #7993559286) — 감시자 수명주기: marker_lifecycle_v49 그룹으로 attach/detach.
     · attach() 싱글톤(이미 붙어 있으면 중복 등록 0) · observer 범위는 document.body 가 아니라 #dungeon 루트 subtree 로 축소.
     · leave()/dispose() 에서 disposeMarkerRectWatchers() → 등록 리스너 전부 removeEventListener + observer.disconnect().
     · 재입장 시 첫 마커 프레임(v48UpdateMarkers)에서 다시 attach 된다. */
  function ensureMarkerRectInvalidationWatchers() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    const watchSel = V87_MARKER_BLOCKERS + ', .dg-vlabel';
    if (!V48._markerRectWatchers) {
      V48._markerRectWatchers = MarkerLifecycle.createMarkerWatcherGroup({
        win: window, doc: document,
        MutationObserverCtor: typeof MutationObserver === 'function' ? MutationObserver : null,
        invalidate: (why) => invalidateMarkerRects(why),
        watchSel,
        rootId: 'dungeon',
      });
    }
    V48._markerRectWatchers.attach();
    return V48._markerRectWatchers;
  }
  function disposeMarkerRectWatchers() {
    if (V48._markerRectWatchers) { try { V48._markerRectWatchers.detach(); } catch (e) { /* noop */ } }
  }
  /** v4.8 — 거리 마커 DOM 라벨 투영(화면 안 라벨+거리, 밖은 숨김) — v87 겹침 회피 포함 */
  function v48UpdateMarkers(w, h) {
    if (!V48.bridge || !V48.markerLayer) return;
    try {
      ensureMarkerRectInvalidationWatchers();
      V48.bridge.setPlayer({ x: playerObj.x * WORLD_SCALE, y: 1.2 * WORLD_SCALE, z: playerObj.z * WORLD_SCALE });
      const view = V48.bridge.project(camera, { width: w, height: h });
      const ms = view.markers;
      while (V48.markerEls.length < ms.length) {
        const el = document.createElement('div');
        el.style.cssText = 'position:absolute;transform:translate(-50%,-50%);display:none;padding:1px 6px;border-radius:9px;background:rgba(6,8,14,.5);border:1px solid rgba(255,214,138,.4);color:#ffe9c4;font:600 11px/1.35 "Noto Sans KR",sans-serif;white-space:nowrap;text-shadow:0 1px 2px #000;';
        V48.markerLayer.appendChild(el); V48.markerEls.push(el);
      }
      const blockers = v87CollectMarkerBlockers().slice();
      // ?v=89 (DOT RECHECK #7993559286) — 움직이는 라벨 rect 는 캐시하지 않고 이번 프레임 실측값을 바로 합친다.
      const dynLabels = v87CollectDynamicLabelBlockers();
      for (let di = 0; di < dynLabels.length; di += 1) blockers.push(dynLabels[di]);
      const _nowM = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      for (let i = 0; i < V48.markerEls.length; i += 1) {
        const el = V48.markerEls[i]; const m = ms[i];
        if (!m || !m.visible || !(m.showLabel || m.showDistance)) { if (el.style.display !== 'none') el.style.display = 'none'; continue; }
        el.style.display = 'block';
        el.style.opacity = String(Math.max(0.25, m.opacity == null ? 1 : m.opacity));
        const txt = m.label + (m.showDistance && m.distanceText ? ' · ' + m.distanceText : '');
        if (el.textContent !== txt) { el.textContent = txt; el._mW = 0; el._mH = 0; el._mAt = 0; }
        // ?v=89 — 렌더 루프 성능: 마커 텍스트가 바뀔 때만 실측, 400ms 주기로 재측정(매 프레임 offsetWidth 레이아웃 읽기 제거)
        //   (DOT HOLD #3 — text·near·class·리사이즈·safe-area 변화는 invalidateMarkerRects 로 즉시 무효화)
        if (!el._mW || !el._mAt || _nowM - el._mAt > 400) { el._mW = el.offsetWidth || 1; el._mH = el.offsetHeight || 1; el._mAt = _nowM; }
        const sx = m.screenX;
        let sy = m.screenY;
        const mw = el._mW || 0, mh = el._mH || 0;
        const hitAt = (x, y) => {
          const l = x - mw / 2, r = x + mw / 2, t = y - mh / 2, b = y + mh / 2;
          for (let bi = 0; bi < blockers.length; bi += 1) {
            const R = blockers[bi];
            if (r > R.left - 3 && l < R.right + 3 && b > R.top - 3 && t < R.bottom + 3) return R;
          }
          return null;
        };
        let hitR = mw > 0 ? hitAt(sx, sy) : null;
        let okay = true;
        for (let k = 0; hitR && k < 2; k += 1) {
          const ny = hitR.top - 4 - mh / 2; // 겹친 블로커 바로 위로 비켜 세운다
          if (ny - mh / 2 < 2) { okay = false; break; }
          sy = ny; hitR = hitAt(sx, sy);
        }
        if (!okay || hitR) { el.style.display = 'none'; continue; }
        el.style.left = sx.toFixed(1) + 'px'; el.style.top = sy.toFixed(1) + 'px';
        // 뒤에 그릴 마커가 이 마커와 겹치지 않게 점유 사각형을 블로커 목록에 추가
        blockers.push({ left: sx - mw / 2, right: sx + mw / 2, top: sy - mh / 2, bottom: sy + mh / 2 });
      }
    } catch (e) { V48.lastErr = 'markerUpd:' + String(e && e.message || e); }
  }
  /** v4.8 — 미니맵 레이더(10Hz 스로틀·2D 캔버스 페인트)
   *  v4.8.3 (?v=79) — 마을에서는 숨김: 모바일 우측 ACT I 칩·미니맵·마을 창고 라벨과 겹쳐 시인성 저해(미니맵이 시설을 대신 표시)
   *  ?v=89 후속 — 모바일/터치에서는 숨김: 우상단 .dg-minimap(#dgMinimap · dungeon_ui.js drawMinimap)이 이미 적·플레이어·포탈·드롭을
   *    표시하므로 중복 UI. 112×112 원형 레이더가 우측 중앙(ACT I 칩 아래)을 차지해 전투 시야·스킬 버튼 여유를 잡아먹는다. */
  function v89IsMobileRadarHidden() {
    try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 960px), (max-height: 560px), (pointer: coarse)').matches); } catch (e) { return false; }
  }
  function v48UpdateRadar(nowMs) {
    if (!V48.radar) return;
    try {
      const wantHide = !!(cfg && cfg.isVillage) || v89IsMobileRadarHidden();
      if (V48.radarEl) {
        const disp = wantHide ? 'none' : 'block';
        if (V48.radarEl.style.display !== disp) V48.radarEl.style.display = disp;
      }
      if (wantHide) return;
      V48.radar.setPlayer({ x: playerObj.x * WORLD_SCALE, z: playerObj.z * WORLD_SCALE, yaw: 0 });
      const ents = V48.radarTmp || (V48.radarTmp = []);
      ents.length = 0;
      for (const e of enemies) if (e.alive) ents.push({ type: e.def.boss ? 'boss' : (e.def.elite ? 'elite' : 'enemy'), x: e.x * WORLD_SCALE, z: e.z * WORLD_SCALE });
      for (const a of allies) if (a.alive) ents.push({ type: 'ally', x: a.x * WORLD_SCALE, z: a.z * WORLD_SCALE });
      if (cfg && cfg.isVillage) for (const f of villageFacilities) ents.push({ type: 'facility', x: f.x * WORLD_SCALE, z: f.z * WORLD_SCALE });
      V48.radar.setEntities(ents);
      const changed = V48.radar.update(nowMs);
      if (changed && V48.radarCtx && V48.radarEl) {
        const ctx = V48.radarCtx, W = V48.radarEl.width, H = V48.radarEl.height;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
        ctx.setTransform(1.9, 0, 0, 1.9, W / 2, H / 2);
        SpatialUiV48.drawRadar2D(ctx, V48.radar, { cx: 0, cy: 0, radiusPx: V48.radar.options.radiusPx, showSweep: true });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    } catch (e) { V48.lastErr = 'radarUpd:' + String(e && e.message || e); }
  }
  /** v4.8 — 층 전환 시 v4.8 핸들 상태 초기화 */
  function v48ResetFloor() {
    v48ClearOccluders();
    try { if (V48.bridge) V48.bridge.registerFacilities([]); } catch (e) { /* noop */ }
    for (const el of V48.markerEls) { try { if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) { /* noop */ } }
    V48.markerEls.length = 0;
    V48.lastPx = null; V48.lastPz = null; V48.footT = 0;
    V48.outlineTarget = null;
    try { if (V48.outline) V48.outline.clearTarget(); } catch (e) { /* noop */ }
    try { if (V48.particles && V48.particles.reset) V48.particles.reset(); } catch (e) { /* noop */ }
    try { if (V48.afterimage && V48.afterimage.clear) V48.afterimage.clear(); } catch (e) { /* noop */ }
    try { if (V48.footprints && V48.footprints.clear) V48.footprints.clear(); } catch (e) { /* noop */ }
    try { if (V48.damage && V48.damage.clear) V48.damage.clear(); } catch (e) { /* noop */ }
    try { if (V48.radar && V48.radar.reset) V48.radar.reset(); } catch (e) { /* noop */ }
    V48.mossSplatDone = false; V48.mossFloorDone = false;
    try { if (V48.picker) { V48.picker.clearCandidates(); V48.picker.releaseLock(); } } catch (e) { /* noop */ }
  }
  /** v4.8 — 바닥 구축 완료 직후: 실사 나무·마을 잎 GPU 바람 채택·오클루전 등록·거리 마커 */
  function v48OnFloorBuilt(theme) {
    try { if (V48.trees) V48.trees.group.visible = theme === 'village'; } catch (e) { /* noop */ }
    if (theme === 'village') {
      try {
        if (!V48.townLeafAdopted && villageAssets && villageAssets.town && villageAssets.town.group) {
          const adopts = [];
          villageAssets.town.group.traverse((o2) => { if (o2 && o2.isInstancedMesh && o2.userData && Array.isArray(o2.userData.ardenInstances)) adopts.push(o2); });
          for (const im of adopts) {
            try { const h = RenderV48.adoptLeafInstancedMesh(THREE, im, { wind: { strength: 0.17, hz: 0.34, dir: [0.94, 0.34] } }); V48.townLeafWind.push(h); } catch (e) { V48.lastErr = 'leafAdopt:' + String(e && e.message || e); }
          }
          if (V48.townLeafWind.length) { V48.townLeafAdopted = true; try { if (villageAssets.town.disableLeafCpuUpdate) villageAssets.town.disableLeafCpuUpdate(); } catch (e) { /* noop */ } }
        }
      } catch (e) { /* noop */ }
      // v4.8.3 — 층 구축 직후 현재 스플랫 바닥 재질에 이끼 마스크 주입(생성 순서와 무관하게 보장)
      try {
        const mm = TownArtV48.getActiveTownMoss ? TownArtV48.getActiveTownMoss() : null;
        if (mm && mm.texture && V47.splat) TownArtV48.patchSplatMoss(V47.splat, mm);
      } catch (e) { /* noop */ }
    }
    v48RegisterOccluders();
    v48RegisterMarkers(theme);
    try { if (V48.sunShadow) V48.sunShadow.follow({ x: playerObj.x * WORLD_SCALE, y: 1.5, z: playerObj.z * WORLD_SCALE }); } catch (e) { /* noop */ }
    // v4.9 (?v=84) — 바닥 재질 패치(마을 물웅덩이) · 마을 등불 플리커 · ASTRA 프레임 예산 경유 셰이더 프리워밍
    if (V49.bridge) { try { V49.bridge.onFloorBuilt(theme); } catch (e) { V49.lastErr = 'floorBuilt:' + String(e && e.message || e); } }
    // ?v=93 — ASTRA 셰이더 변형 중복 제거: 씬 재질을 변형별로 묶어 대표 1개만 브리지 프리워밍 큐에 넣는다(실패 무해).
    if (V93.opt) { try { V93.opt.onFloorBuilt(theme); } catch (e) { V93.lastErr = 'opt.floor:' + String(e && e.message || e); } }
  }
  /** v4.7/v4.8 매 프레임 갱신(v4.8 보강분) */
  function updateV48(dt) {
    // v4.8.3 — 마을 스플랫 바닥 이끼 패치 보장(재질이 언제 생기든 1회 적용 후 중단)
    if (!V48.mossSplatDone && cfg && cfg.theme === 'village' && V47.splat && V47.splat.isMaterial) {
      try {
        if (!V47.splat.userData.tapSplatMoss) {
          const mm = TownArtV48.getActiveTownMoss ? TownArtV48.getActiveTownMoss() : null;
          if (mm && mm.texture) TownArtV48.patchSplatMoss(V47.splat, mm);
        }
        V48.mossSplatDone = !!(V47.splat.userData && V47.splat.userData.tapSplatMoss);
      } catch (e) { /* noop */ }
    }
    // v4.8.3 — v4.7 스플랫이 비활성인 마을(현재 기본 경로)에서는 기본 바닥이 보이므로 그 재질에도 같은 이끼를 1회 주입
    if (!V48.mossFloorDone && cfg && cfg.theme === 'village' && floorMeshRef && floorMeshRef.material && floorMeshRef.material.isMeshStandardMaterial) {
      try {
        const mm = TownArtV48.getActiveTownMoss ? TownArtV48.getActiveTownMoss() : null;
        if (mm && mm.texture) {
          if (!floorMeshRef.material.userData.tapMoss) TownArtV48.patchMossBlend(floorMeshRef.material, { texture: mm.texture, bounds: mm.bounds, rootInv: mm.rootInv, strength: mm.strength, tint: mm.tint, mossColor: mm.mossColor });
          V48.mossFloorDone = !!(floorMeshRef.material.userData && floorMeshRef.material.userData.tapMoss);
        }
      } catch (e) { /* noop */ }
    }
    if (V48.trees && V48.trees.group && V48.trees.group.visible) { try { V48.trees.update(animTime); } catch (e) { /* noop */ } }
    for (const h of V48.townLeafWind) { try { h.update(animTime); } catch (e) { /* noop */ } }
    if (V48.atmo) { try { V48.atmo.update(dt); } catch (e) { /* noop */ } }
    // 타겟 적 붉은 외곽선 — 클릭 타겟/최근 피격 대상 추적
    if (V48.outline) {
      try {
        const tg = (clickTarget && clickTarget.alive) ? clickTarget : ((lastHitTarget && lastHitTarget.alive && time - lastHitT < 4) ? lastHitTarget : null);
        if (tg && tg.model && tg.model.group) {
          if (V48.outlineTarget !== tg) { V48.outlineTarget = tg; V48.outline.setTarget(tg.model.group); }
        } else if (V48.outlineTarget) { V48.outlineTarget = null; V48.outline.clearTarget(); }
        V48.outline.update(time);
      } catch (e) { V48.lastErr = 'outlineUpd:' + String(e && e.message || e); }
    }
    // 대시 잔상 — 회피 구르기 중 짧게 실루엣 잔상
    if (V48.afterimage && roll && roll.t < 0.24) {
      V48.trailSampleT -= dt;
      if (V48.trailSampleT <= 0) {
        V48.trailSampleT = 0.035;
        try {
          const yaw = Math.atan2(playerObj.faceX, playerObj.faceZ);
          V48.afterimage.push({ x: playerObj.x - playerObj.faceX * (0.35 + roll.t * 1.4), y: 0, z: playerObj.z - playerObj.faceZ * (0.35 + roll.t * 1.4), yaw: yaw, scale: 0.98, tint: 'dash', life: 0.3, opacity: 0.6 });
        } catch (e) { /* noop */ }
      }
    }
    // 발자국/바닥 스크래치 — 걷기 중 일정 간격(프레임 간 실제 이동 속도로 판정)
    if (V48.footprints && !frozen && !died && player.group.visible) {
      const pdt = Math.max(0.001, dt || 0.016);
      const px0 = V48.lastPx == null ? playerObj.x : V48.lastPx, pz0 = V48.lastPz == null ? playerObj.z : V48.lastPz;
      const sp = Math.hypot(playerObj.x - px0, playerObj.z - pz0) / pdt;
      V48.lastPx = playerObj.x; V48.lastPz = playerObj.z;
      if (sp > 0.6) {
        V48.footT -= dt;
        if (V48.footT <= 0) {
          V48.footT = 0.24;
          try { V48.footprints.stamp((cfg.theme === 'village' || cfg.theme === 'field') ? 'mud' : 'scratch', playerObj.x, 0, playerObj.z, { yaw: Math.atan2(playerObj.faceX, playerObj.faceZ), size: cfg.theme === 'village' || cfg.theme === 'field' ? 0.42 : 0.75, strength: 0.6, life: 4.5 }); } catch (e) { /* noop */ }
          // v85 — 발걸음 이벤트 → 던전·필드 발밑 물결 링(#504 WaterStepRippleV49)
          if (V49.bridge) { try { V49.bridge.onFootstep(playerObj.x, playerObj.z); } catch (e) { /* noop */ } }
        }
      } else V48.footT = 0;
    }
    // v4.9 (?v=84) — 플리커·글린트·림 플래시·비네트·물웅덩이·날씨/이동 상태·프레임 예산 프리워밍 갱신(브리지가 try/catch 격리)
    if (V49.bridge) { try { V49.bridge.update(dt); } catch (e) { V49.lastErr = 'upd:' + String(e && e.message || e); } }
  }
  /* ── ?v=93 원테이크 진입 카메라 워킹 · 보스 레터박스 헬퍼 ─────────────── */
  function v93EndEntryOverlay(reason) {
    const E = V93.entry; if (!E) return;
    if (E.unbind) { try { E.unbind(); } catch (e) { /* noop */ } E.unbind = null; }
    if (E.overlay) { try { E.overlay.hide(); } catch (e) { /* noop */ } }
    E.lastEnd = reason || 'done';
  }
  /** 퇴장·층 이동·재입장·dispose 시 진입 연출 전체를 즉시 해제 — 카메라 워킹·입력 리스너·오버레이·보스 레터박스 잔류 0. */
  function v93ResetEntry(reason) {
    const E = V93.entry; if (!E) return;
    if (E.unbind) { try { E.unbind(); } catch (e) { /* noop */ } E.unbind = null; }
    if (E.overlay) { try { E.overlay.hide(); } catch (e) { /* noop */ } }
    try { if (E.cine) E.cine.reset(); } catch (e) { /* noop */ }
    try { if (E.boss && E.boss.isActive()) E.boss.skip(reason || 'reset'); } catch (e) { /* noop */ }
    try { if (E.bossUnbind) { E.bossUnbind(); E.bossUnbind = null; } } catch (e) { /* noop */ }
    E.bossPending = null;
    E.lastEnd = reason || 'reset';
  }
  function v93StartEntryCinematic(reason) {
    const E = V93.entry; if (!E || !E.cine) return false;
    if (!cfg || !cfg.isVillage) return false; // 첫 화면이 마을/성소일 때만 — 던전 전투 중 카메라 워킹 금지
    try {
      try { v93ResetEntry('enter'); } catch (e) { /* noop */ } // 재입장 시 이전 워킹·리스너·보스 레터박스 잔류 제거
      const began = E.cine.begin();
      if (!began) { E.stats.reduced += 1; v93EndEntryOverlay('reduced-motion'); return false; }
      E.stats.plays += 1;
      E.lastEnd = null;
      const s = E.cine.sample();
      if (E.overlay) { try { E.overlay.show(); E.overlay.setAlpha(s.vignette); } catch (e) { /* noop */ } }
      if (E.unbind) { try { E.unbind(); } catch (e) { /* noop */ } E.unbind = null; }
      if (typeof document !== 'undefined') {
        E.unbind = attachSkipInput(document, () => { try { if (E.cine.isActive()) { E.cine.skip('input'); E.stats.skips += 1; } v93EndEntryOverlay('input'); } catch (e) { /* noop */ } });
      }
      E.startReason = reason || 'enter';
      return true;
    } catch (e) { V93.lastErr = 'entryStart:' + String(e && e.message || e); return false; }
  }
  function v93StepEntry(dt) {
    const E = V93.entry; if (!E || !E.cine) return null;
    try {
      if (E.cine.isActive()) {
        const out = E.cine.step((dt || 0) * 1000);
        if (E.overlay) E.overlay.setAlpha(out.vignette);
        if (!out.active) v93EndEntryOverlay('done');
        return out;
      }
    } catch (e) { V93.lastErr = 'entryStep:' + String(e && e.message || e); }
    return null;
  }
  function v93UpdateBossIntro(dt) {
    const E = V93.entry; if (!E || !E.boss) return;
    try {
      if (E.boss.isActive()) {
        E.boss.step((dt || 0) * 1000);
        if (!E.boss.isActive() && E.bossUnbind) { try { E.bossUnbind(); } catch (e) { /* noop */ } E.bossUnbind = null; }
        return;
      }
      const isBossNow = !!(cfg && cfg.isBoss && boss && boss.alive);
      if (!isBossNow) { E.bossPending = null; return; }
      if (!E.bossPending) {
        const key = (currentRunId || 'run') + ':' + (currentFloor || 0);
        if (E.bossSeen[key]) return;
        E.bossPending = { key, atMs: 1300 }; // 1.3s 유예 — 기존 1막 보스 컷신/모달이 먼저 뜰 시간을 준다
        return;
      }
      E.bossPending.atMs -= (dt || 0) * 1000;
      if (E.bossPending.atMs > 0) return;
      const pend = E.bossPending; const key = pend.key; E.bossPending = null;
      if (E.bossSeen[key]) return;
      // 유예 중 엔진이 동결(기존 1막 컷신/모달이 열렸다 닫힘)됐다면 이미 기존 연출이 담당한 것 → 양보.
      if (pend.covered) { E.bossSeen[key] = true; E.stats.bossYielded += 1; return; }
      if (shouldYieldBossIntroToExisting(typeof document !== 'undefined' ? document : null, { frozen, uiPaused })) {
        E.bossSeen[key] = true; E.stats.bossYielded += 1; return; // 기존 1막 컷신/모달 레터박스가 담당(중복 금지)
      }
      E.bossSeen[key] = true;
      const def = boss.def || {};
      const full = String(def.ko || '아즈고라스');
      const title = full.includes('아즈고라스') ? '아즈고라스' : full;
      const sub = full.includes('아즈고라스') ? (full.replace('아즈고라스', '').trim() || '불타는 심연의 군주') : '심연의 군주';
      const played = E.boss.play({ title, sub, durationMs: 2000 });
      if (played) {
        E.stats.bossPlays += 1;
        if (E.bossUnbind) { try { E.bossUnbind(); } catch (e) { /* noop */ } }
        if (typeof document !== 'undefined') {
          E.bossUnbind = attachSkipInput(document, () => { try { if (E.boss.isActive()) { E.boss.skip('input'); E.stats.bossSkipped += 1; } if (E.bossUnbind) { E.bossUnbind(); E.bossUnbind = null; } } catch (e) { /* noop */ } });
        }
      } else E.stats.reduced += 1;
    } catch (e) { V93.lastErr = 'bossIntro:' + String(e && e.message || e); }
  }
  /* ── v4.8 프레임 오케스트레이터 서브시스템 6종 ─────────────── */
  function v48SubCombatFeel(rawDt) {
    // ?v=93 — v93 히트필이 있으면 그것이 히트스톱·셰이크·슬로우 채널의 단일 진실 원천(이중 동결 0).
    if (V93.hitfeel) {
      try {
        const r = V93.hitfeel.step(rawDt);
        V48.shakeX = r.shakeX || 0; V48.shakeY = r.shakeY || 0;
        return r;
      } catch (e) { V93.lastErr = 'hitfeelStep:' + String(e && e.message || e); }
    }
    if (!V48.feel) return null;
    try {
      const r = V48.feel.step(rawDt);
      V48.shakeX = r.shakeX || 0; V48.shakeY = r.shakeY || 0;
      return r;
    } catch (e) { V48.lastErr = 'feelStep:' + String(e && e.message || e); return null; }
  }
  function v48SubActors(animDt, ctx) {
    const raw = ctx && ctx.rawDt != null ? ctx.rawDt : V48.lastRawDt;
    if (!frozen) {
      const hs = stepHitstop(hitstopT, V48.lastRawDt);
      hitstopT = hs.hitstopT;
      const s = hs.scale;
      update(raw, { animDt: (ctx && ctx.animDt != null ? ctx.animDt : animDt) * s, vfxDt: (ctx && ctx.particleDt != null ? ctx.particleDt : animDt) * s });
    } else {
      // ?v=89 (DOT HOLD #2) — 일시정지(frozen) 중에는 전투 시계(time)를 진행시키지 않는다(combatClockDt = 0).
      //   dodgeReadyAt·무적(playerObj.invuln)·스킬 쿨다운/데드라인은 모두 time 기준이라 모달·시트·컷신 중 풀리지 않는다.
      //   VFX 연출만 별도 presentationTime 시계로 조금씩(×0.4) 흐른다 — legacyFrameStep 경로와 완전히 동일.
      time += combatClockDt(raw, true);
      presentationTime += presentationClockDt(raw, true);
      updateParticles(raw * 0.5);
      if (impactFx) impactFx.update(raw * 0.5);
      updateArcFx(raw * 0.5);
      updateShaderFx(raw * 0.5);
    }
    if (rt) { hudTimer += raw; if (hudTimer >= 0.066) { hudTimer = 0; onHud(makeHudSnapshot()); } }
  }
  function v48SubParticles(dtP) {
    const d = dtP != null ? dtP : V48.lastRawDt;
    // ?v=93 — 피격 플래시·임팩트 링은 액터 갱신 뒤(파티클 채널 dt)에 갱신 — 액터 applyFlash 덮어쓰기 방지.
    if (V93.hitfeel) { try { V93.hitfeel.updateFx(d); } catch (e) { V93.lastErr = 'hitfeelFx:' + String(e && e.message || e); } }
    if (V48.contact) {
      try {
        const cl = V48.contactList || (V48.contactList = []);
        cl.length = 0;
        if (player.group.visible) cl.push({ x: playerObj.x, z: playerObj.z, radius: 0.56, opacity: 0.62 });
        for (const a of allies) if (a.alive) cl.push({ x: a.x, z: a.z, radius: 0.46, opacity: 0.5 });
        for (const en of enemies) if (en.alive) cl.push({ x: en.x, z: en.z, radius: en.def.boss ? 1.6 : (en.radius || 0.5) * 1.15, opacity: en.def.boss ? 0.66 : 0.55 });
        for (const n of villageNpcs) cl.push({ x: n.x, z: n.z, radius: 0.44, opacity: 0.46 });
        for (const u of aiUsers) if (u.alive !== false) cl.push({ x: u.x, z: u.z, radius: 0.44, opacity: 0.46 });
        V48.contact.update(cl);
      } catch (e) { V48.lastErr = 'contactUpd:' + String(e && e.message || e); }
    }
    if (V48.particles) { try { V48.particles.update(d); } catch (e) { V48.lastErr = 'particlesUpd:' + String(e && e.message || e); } }
    if (V48.afterimage) { try { V48.afterimage.update(d); } catch (e) { /* noop */ } }
    if (V48.footprints) { try { V48.footprints.update(d); } catch (e) { /* noop */ } }
    if (V48.fresnel) { try { V48.fresnel.update(d); } catch (e) { /* noop */ } }
  }
  function v48SubSpatialUI() {
    if (V48.damage) { try { V48.damage.step(time); } catch (e) { V48.lastErr = 'dmgStep:' + String(e && e.message || e); } }
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    v48UpdateMarkers(w, h);
    v48UpdateRadar((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now());
  }
  function v48SubAudio(dtC) {
    if (V48.audio) {
      try {
        V48.audio.setListener({ x: playerObj.x * WORLD_SCALE, z: playerObj.z * WORLD_SCALE, yaw: Math.atan2(playerObj.faceX, playerObj.faceZ) });
        V48.audio.advance(dtC != null ? dtC : V48.lastRawDt);
      } catch (e) { V48.lastErr = 'audioStep:' + String(e && e.message || e); }
    }
    if (V48.preload) { try { V48.preload.tick((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()); } catch (e) { /* noop */ } }
  }
  function v48OcclusionTargets() {
    const arr = V48.occTargets || (V48.occTargets = []);
    arr.length = 0;
    arr.push({ x: playerObj.x * WORLD_SCALE, y: 1.25 * WORLD_SCALE, z: playerObj.z * WORLD_SCALE, active: true });
    for (const a of allies) if (a.alive) arr.push({ x: a.x * WORLD_SCALE, y: 1.15 * WORLD_SCALE, z: a.z * WORLD_SCALE, active: true });
    return arr;
  }
  function v48SubRender(dtC) {
    const d = dtC != null ? dtC : V48.lastRawDt;
    if (rt) {
      if (V48.occl) { try { V48.occl.update(d, camera, v48OcclusionTargets(), { enabled: true }); } catch (e) { V48.lastErr = 'occlUpd:' + String(e && e.message || e); } }
      if (V48.camClamp) {
        try {
          const look = V48.camLook || { x: camera.position.x, y: 0, z: camera.position.z };
          const desired = V48.camDesired || { x: camera.position.x, y: camera.position.y, z: camera.position.z };
          const res = V48.camClamp.update(d, look, desired);
          if (res && res.ok) { camera.position.x = res.x; camera.position.y = res.y; camera.position.z = res.z; }
        } catch (e) { V48.lastErr = 'camClampUpd:' + String(e && e.message || e); }
      }
      if (V48.shakeX || V48.shakeY) { camera.position.x += V48.shakeX * 2.4; camera.position.y += V48.shakeY * 2.4; }
    }
    renderFrameWithOpt();
    renders += 1;
    if (V49.bridge) { try { V49.bridge.render(renderer); } catch (e) { V49.lastErr = 'render:' + String(e && e.message || e); } }
    if (V47.vignette) {
      try { V47.vignette.render(renderer); } catch (e) { try { V47.vignette.dispose(); } catch (e2) { /* noop */ } V47.vignette = null; }
    }
  }
  /* ── v4.8 UAL 7등신 PBR 영웅 — GLB 로더·에셋 키트 비동기 로드(프리로드 매니저 경유) ── */
  function kickUalPreload() {
    if (!V48_UAL_ENABLED || V48.ual.kick || !V48.preload) return;
    V48.ual.kick = true;
    try {
      const h = V48.preload.request({ key: 'ual_hero_pack' });
      try { V48.preload.tick((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()); } catch (e) { /* noop */ }
      if (h && h.promise) h.promise.then(() => { if (V48.ual.status === 'ready') onUalAssetsReady(); }).catch(() => { /* v4.3 hero3d 폴백 유지 */ });
    } catch (e) { V48.ual.err = String(e && e.message || e); }
  }
  function ensureUalAssets() {
    if (V48.ual.assetsPromise) return V48.ual.assetsPromise;
    V48.ual.status = 'loading';
    const p = (async () => {
      if (typeof GLTFLoaderESM !== 'function') throw new Error('GLTFLoader ESM 없음');
      if (!SkeletonUtilsESM || typeof SkeletonUtilsESM.clone !== 'function') throw new Error('SkeletonUtils ESM 없음');
      const ualBase = new URL('../assets/models/ual-pbr/', import.meta.url).href;
      const cc0Base = new URL('../assets/models/cc0/', import.meta.url).href;
      const kit = await UalHeroV48.createUALAssetKit(THREE, ualBase);
      const lib = GlbV48.createGLBAssetLibrary(THREE, GLTFLoaderESM, SkeletonUtilsESM, { baseUrl: cc0Base });
      await lib.preload(['ual_standard']);
      const gltf = await new Promise((res, rej) => new GLTFLoaderESM().load(cc0Base + 'ual_standard.glb', res, undefined, rej));
      V48.ual.kit = kit; V48.ual.lib = lib; V48.ual.clips = gltf.animations || [];
      V48.ual.status = 'ready';
      return { kit, lib, clips: V48.ual.clips };
    })();
    V48.ual.assetsPromise = p;
    p.catch((e) => { V48.ual.status = 'error'; V48.ual.err = String(e && e.message || e); });
    return p;
  }
  function createUalHeroHandle(engineCls, gender) {
    const ual = UalHeroV48.createUALHero(THREE, V48.ual.lib, V48.ual.clips, V48.ual.kit, { cls: engineCls, showHelm: false });
    const eq = UalHeroV48.DEFAULT_EQUIP[engineCls];
    for (const slot of UalHeroV48.UAL_SLOTS) { try { if (eq && eq[slot]) ual.attachBlock(slot, eq[slot]); } catch (e) { /* noop */ } }
    try { ual.setShowHelm(false); } catch (e) { /* noop */ }
    const root = new THREE.Group(); root.name = 'UALHero_v48_' + engineCls; root.add(ual.root);
    root.scale.setScalar(0.98);
    let tris = 0, meshes = 0;
    ual.root.traverse((o2) => {
      if (!o2 || !o2.isMesh) return;
      meshes += 1; o2.castShadow = true; o2.receiveShadow = false;
      try { const g2 = o2.geometry; if (g2 && g2.index) tris += g2.index.count / 3; else if (g2 && g2.attributes && g2.attributes.position) tris += g2.attributes.position.count / 3; } catch (e) { /* noop */ }
      if (V48.fresnel && o2.material && o2.material.isMeshStandardMaterial && !V48.fresnel.has(o2.material)) { try { V48.fresnel.patch(o2.material); } catch (e) { /* noop */ } }
    });
    const names = (typeof ual.clipNames === 'function' ? ual.clipNames() : []);
    const pick = (cands, contains) => { for (const c of cands) if (names.indexOf(c) >= 0) return c; for (const n2 of names) if (String(n2).toLowerCase().indexOf(contains) >= 0) return n2; return null; };
    const clipIdle = pick(['Idle_Loop', 'Idle', 'Idle_Combat', 'Sword_Idle', 'Unarmed_Idle'], 'idle');
    const clipWalk = pick(['Walk_Loop', 'Jog_Fwd_Loop', 'Walking_A', 'Run_Loop'], 'walk');
    const clipAtk = pick(engineCls === 'mage' ? ['Spell_Simple_Shoot', 'Sword_Attack'] : (engineCls === 'archer' ? ['Sword_Attack', 'Jog_Fwd_Loop'] : ['Sword_Attack', '1H_Melee_Attack_Chop']), 'attack');
    let curClip = null, anim = 'idle', attackOn = false, attackT = 0, attackDur = 0.58;
    function playClip(name, loop) {
      if (!name) return;
      if (loop && curClip === name) return;
      try { ual.setPose(name, 0); curClip = name; } catch (e) { /* noop */ }
    }
    playClip(clipIdle, true);
    const handle = {
      __ualHero: { cls: engineCls, gender: gender },
      group: root, ual,
      update(dt, o) {
        o = o || {};
        const moving = !!o.moving;
        dt = Math.max(0, Math.min(0.1, +dt || 0));
        if (attackOn) {
          attackT += dt / attackDur;
          if (attackT >= 1) { attackOn = false; attackT = 0; anim = moving ? 'walk' : 'idle'; curClip = null; playClip(moving ? clipWalk : clipIdle, true); }
        } else {
          const want = moving ? 'walk' : 'idle';
          if (want !== anim || !curClip) { anim = want; playClip(want === 'walk' ? clipWalk : clipIdle, true); }
        }
        try { ual.update(dt * (anim === 'walk' && !attackOn ? 1.5 : 1)); } catch (e) { /* noop */ }
      },
      triggerAttack(dur) {
        attackDur = Math.max(0.18, Math.min(1.2, +dur || 0.58));
        attackOn = true; attackT = 0; anim = 'attack'; curClip = null;
        playClip(clipAtk || clipIdle, true);
      },
      setHeroClass() { /* 클래스 교체는 attachHero3D → ensureUalHero 가 재구축한다 */ },
      setEquip(spec) {
        try { const helm = spec && spec.helmKind; const showHelm = helm === 'horn'; if (showHelm !== !!ual.showHelm) ual.setShowHelm(showHelm); } catch (e) { /* noop */ }
      },
      debug() { return { type: 'ual_v48', cls: engineCls, gender: gender, anim, attackOn, attackT: +attackT.toFixed(3), clip: curClip, meshes, tris: Math.round(tris), blocks: (typeof ual.stats === 'function' ? ual.stats().blocks : 0), status: V48.ual.status }; },
      dispose() { try { ual.dispose(); } catch (e) { /* noop */ } try { if (root.parent) root.parent.remove(root); } catch (e) { /* noop */ } },
    };
    return handle;
  }
  function ensureUalHero(engineCls, gender) {
    if (V48.ual.status !== 'ready' || !V48.ual.lib || !V48.ual.kit) return null;
    const g = (gender === 'F') ? 'F' : 'M';
    const cur = player.hero;
    if (cur && cur.__ualHero && cur.__ualHero.cls === engineCls) return cur;
    let handle = null;
    try { handle = createUalHeroHandle(engineCls, g); } catch (e) { V48.ual.err = 'hero:' + String(e && e.message || e); return (cur && cur.__ualHero) ? cur : null; }
    if (!handle) return null;
    if (cur && cur !== handle) {
      try { if (cur.dispose) cur.dispose(); } catch (e) { /* noop */ }
      try { if (cur.group && cur.group.parent) cur.group.parent.remove(cur.group); } catch (e) { /* noop */ }
    }
    handle.group.position.set(0, 0, 0);
    player.body.add(handle.group);
    player.hero = handle;
    player.heroFailed = false;
    return handle;
  }
  function onUalAssetsReady() {
    if (V48.ual.status !== 'ready') return;
    try {
      if (!player.group || !player.body) return;
      const u = ensureUalHero(heroEngineClassOf(curHeroClass), curHeroGender);
      if (u) {
        if (!player.hero3d) { player.hero3d = true; if (player.spriteMesh) player.spriteMesh.visible = false; player.billboard = false; }
        try { heroApplyEquip3D(curHeroClass); } catch (e) { /* noop */ }
      }
    } catch (e) { V48.ual.err = 'attach:' + String(e && e.message || e); }
  }
  /* ── 바닥·벽·소품 빌더 ─────────────────────────────── */
  let floorGroup = null;
  let floorDispose = [];
  let torchLights = [];
  let torchGlows = [];
  let flameSprites = [];
  let lavaMesh = null, lavaTex = null;
  let portalGroup = null, portalRing = null, portalBeam = null, portalActive = false;
  let obstacles = [];
  let cfg = Rules.floorConfig(1);
  let villageFacilities = [];
  let villageNpcs = [];
  let chokoGoddess = null;   // Batch 6 — ✨ 초코 여신 NPC (마을 전용)
  let fieldGate = null;      // Batch 6 — 야외 필드 성문·성벽 귀환 포탈
  let navTarget = null;      // Batch 6 — 자동 길찾기 목표(디아블로 이모탈식 상단 칩 클릭 → 자동 이동)
  let navGroup = null;       // 바닥 금빛 안내 링/화살표
  let villagePortal = null;
  let villageNear = null;
  // 핫픽스 — 마을 성문 문턱을 밟고 걸어 나가면 상호작용 없이 바로 야외 필드로 직행(장전·쿨다운으로 귀환 직후 재진입 방지)
  let gateAutoArmed = false;
  let gateAutoCd = 0;
  // Batch 5 — 거점 마을 리모델링 3D 에셋(대장간·선술집·개인창고·성문+웨이포인트) · 야외 필드 3D 바이옴 · 투사체 풀(40)
  let villageAssets = null;
  let villageV4Lights = null;   // Batch 7 — 마을 v4.1 포인트라이트 예산 요약(디버그)
  let villageV4BuildMs = 0;     // Batch 7 — 마을 v4.1 생성 소요(ms)
  let chokoBlessUntil = 0;      // Batch 7 — 초코 여신 3D 'bless' 모션 종료 시각(상호작용 시 5.4초간)
  let townEnvRT = null;         // Batch 7 — v4.1 금속 반사용 PMREM 환경맵(1회 생성·재사용)
  function ensureTownEnv() {
    if (townEnvRT) return townEnvRT.texture;
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      pm.compileEquirectangularShader();
      const es = new THREE.Scene(); es.background = new THREE.Color(0x0a0d14);
      const panel = (color, intensity, w, h, pos, look) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
        m.position.set(pos[0], pos[1], pos[2]); m.lookAt(look ? look[0] : 0, look ? look[1] : 0, look ? look[2] : 0); es.add(m);
      };
      panel(0xfff1e0, 2.6, 5.0, 5.0, [-5.0, 9.0, 6.0]);
      panel(0xbdd0f0, 1.5, 4.0, 6.0, [8.0, 4.0, 4.0]);
      panel(0xff9a5a, 1.2, 2.4, 3.4, [-6.0, 3.0, -7.0]);
      panel(0x9fb8e8, 1.3, 2.6, 4.0, [6.0, 5.0, -7.0]);
      panel(0xffffff, 1.1, 6.0, 1.4, [0, 12.0, 0.5]);
      panel(0x2a2620, 0.55, 12.0, 12.0, [0, -2.0, 0], [0, 0, 0]);
      townEnvRT = pm.fromScene(es, 0.04);
      pm.dispose();
      es.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      return townEnvRT.texture;
    } catch (e) { townEnvRT = null; return null; }
  }
  /* Batch 7 — 구 마을 에셋(asset_gate_waypoint·asset_stash·폴백 asset_forge/tavern) 정리.
     · 자체 정리(self-contained) 에셋(stash·gw)은 handle.dispose()가 소유 지오메트리·재질·텍스처를 정확히 1회 해제한다.
       외부 스윕을 겹쳐 돌리지 않고 타이머 재스윕도 없다 — 종료 후 늦게 도착한 비동기 텍스처는 각 에셋 로더 콜백의
       disposed 가드가 그룹에 붙이지 않고 그 자리에서 1회만 해제한다.
     · 구 폴백(asset_forge/tavern)처럼 dispose()가 일부 맵만 놓는 핸들에만 외부 스윕을 보조로 1회 수행하며,
       핸들당 1회 호출로 제한한다(중복 dispose 방지).
     공유 엔진 TEX·SPRITES/PBR/fx 캐시는 이 경로에서 건드리지 않는다. */
  function disposeLegacyVillageAsset(handle) {
    if (!handle || handle.__legacyVillageDisposed) return;
    handle.__legacyVillageDisposed = true;
    try { if (handle.dispose) handle.dispose(); } catch (e) { /* noop */ }
    if (handle.__selfContainedDispose) return;
    const texs = new Set();
    try {
      if (handle.group && handle.group.traverse) {
        handle.group.traverse((o) => {
          const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : []);
          for (const m of ms) {
            if (!m) continue;
            for (const k of ['map', 'alphaMap', 'aoMap', 'bumpMap', 'emissiveMap', 'envMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap']) { const t = m[k]; if (t && t.isTexture) texs.add(t); }
          }
        });
      }
    } catch (e) { /* noop */ }
    for (const t of texs) { try { if (t && t.dispose) t.dispose(); } catch (e) { /* noop */ } }
  }
  /* Batch 7 — 마을 에셋 핸들 일괄 정리.
     각 핸들의 dispose()가 소유 지오메트리·재질·텍스처를 정확히 1회 해제한다.
     정리가 끝난 핸들의 그룹은 floorGroup에서 먼저 분리해, 이어지는 공통 floorGroup 지오메트리 순회가
     같은 geometry·material·texture를 다시 dispose하지 않게 한다(이중 해제 방지). */
  function disposeVillageAssets() {
    if (!villageAssets) return;
    const assets = villageAssets;
    villageAssets = null;
    for (const k of Object.keys(assets)) {
      const a = assets[k];
      if (!a) continue;
      try {
        if (a.__legacyVillageAsset || k === 'stash' || k === 'gw') disposeLegacyVillageAsset(a);
        else if (a.dispose) a.dispose();
      } catch (e) { /* noop */ }
      try {
        const g = a.group || (a.parts && a.parts.root);
        if (g && g.parent === floorGroup) floorGroup.remove(g);
      } catch (e) { /* noop */ }
    }
  }
  /* floorGroup 공통 지오메트리 순회 — dungeon3d가 직접 만든 인라인 메시의 소유 지오메트리만 1회 해제한다.
     · Sprite는 three.js 내부 공유 정적 지오메트리를 쓰므로 건드리지 않는다.
     · userData.keepGeo(오브젝트 또는 지오메트리)는 빌보드·블롭 등 공유 지오메트리라 해제하지 않는다.
     · stash·gw·v4 파츠·fieldBiome·legacy 폴백은 각 핸들의 dispose가 1회 해제하고 floorGroup에서 이미 분리됐다. */
  function disposeFloorInlineGeos(group) {
    if (!group) return;
    const seenGeo = new Set(); // 같은 지오메트리를 여러 메시가 공유(벽 wallGeo 등)해도 정확히 1회만 해제
    group.traverse((o) => {
      if (!o || o.isSprite || !o.geometry) return;
      const geo = o.geometry;
      if (seenGeo.has(geo)) return;
      seenGeo.add(geo);
      if (o.userData && o.userData.keepGeo) return;
      if (geo.userData && geo.userData.keepGeo) return;
      try { if (geo.dispose) geo.dispose(); } catch (e) { /* noop */ }
    });
  }
  let fieldBiome = null;
  let projPool = null;
  let impactFx = null; // v4.4 — 풀링 충격파·스파크·먼지 임팩트(6슬롯)
  let hitstopT = 0;     // v4.4 — 히트스탑 잔여(ms). 캐릭터 애니메이션·연출만 잠깐 동결(전투 판정은 계속)
  let animTime = 0;     // v4.4 — 캐릭터 애니메이션 시계(히트스탑 중 동결 · 전투 시계 time과 분리)
  let animStep = 0;     // v4.4 — 이번 프레임 캐릭터 애니메이션 dt(히트스탑 중 0)
  let vfxStep = 0;      // v4.4 — 이번 프레임 VFX·파티클·카메라 쉐이크 dt(히트스탑 중 0)
  const BASE_EXPOSURE = 1.55;
  const BASE_FOG = { color: 0x080a10, density: 0.019 };
  const BASE_BG = 0x06070b;
  let physWorld = null;
  let floorMeshRef = null; // Batch 3 — 경량 3D 물리 월드(원형 장애물·아벽·아레나 경계)
  const aiUsers = []; // Batch 3 — 살아있는 AI 모험가(거점 6~8명 · 던전 층별 1~2명)
  const aiBubbles = []; // AI 모험가 말풍선 DOM { el, x, z, y, t, ttl }

  /* ── Batch 5: 직업별 3D 투사체 비주얼 풀(40슬롯) ── 화살·파이어볼·메테오·회전 독단검·검기 파동 ── */
  try {
    projPool = createProjectilePool3D(THREE, fxRoot, {
      rng: vr,
      onExplode: (kind, x, y, z) => {
        if (kind === 'fireball') {
          burst(x, y, z, 16, 0xff8a2a, { size: 0.3, speed: 4.2, ttl: 0.4, tex: TEX.glowWarm });
          spawnRing(x, z, 1.1, 0xff7a1a, 0.32);
          flashLight(x, 1.5, z, 4.5, 12, 0xff7a1a);
        } else if (kind === 'meteor') {
          fireBurst(x, z, 2.2);
          spawnGroundCrack(x, z, 0xff8a3a, 2.2);
          burst(x, 1.2, z, 22, 0xffb050, { size: 0.34, speed: 6, ttl: 0.5, tex: TEX.glowWarm });
        }
      },
    });
  } catch (e) { projPool = null; }
  /* ── v4.4: 묵직한 타격감 임팩트 풀(충격파 링 2겹+2차 파문 · 섬광 · 스파크 · 먼지) ── */
  try {
    impactFx = createImpactVfx(THREE, fxRoot, { mobile: MOBILE_TIER, pool: MOBILE_TIER ? 4 : 6 });
  } catch (e) { impactFx = null; }
  function track(obj) { floorDispose.push(obj); return obj; }
  function rm(m){ floorDispose.push(m); return m; }

  function addBox(w, h, d, m, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    floorGroup.add(mesh);
    return mesh;
  }
  function addCyl(rt, rb, h, m, x, y, z, seg = 8) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
    mesh.position.set(x, y, z);
    floorGroup.add(mesh);
    return mesh;
  }

  function makeFlameSprite(x, y, z, scale = 1, color = 0xffa040) {
    const mat = new THREE.SpriteMaterial({ map: TEX.flame, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95 });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, y, z);
    sp.scale.setScalar(scale);
    sp.userData.baseY = y; sp.userData.seed = vr() * 10; sp.userData.scale = scale;
    floorGroup.add(sp);
    flameSprites.push(sp);
    return sp;
  }

  function addTorch(x, y, z, intensity = 2.1, dist = 14, color = 0xff9a45) {
    const l = new THREE.PointLight(color, intensity, dist * 1.5, 1.85);
    l.position.set(x, y, z);
    floorGroup.add(l);
    torchLights.push({ light: l, base: intensity, seed: vr() * 10, x, y, z });
    // 횃불 주변 회토 구리 글로우 스프라이트
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowWarm, color, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.set(x, y + 0.05, z); glow.scale.setScalar(2.6);
    floorGroup.add(glow);
    torchGlows.push({ sp: glow, seed: vr() * 10 });
    return l;
  }

  function gothicArch(parent, x, y, z, rotY, w, h, depthMat) {
    const g = new THREE.Group();
    const dark = new THREE.MeshBasicMaterial({ color: 0x04050a });
    const frame = new THREE.MeshStandardMaterial({ color: 0x4c463d, roughness: 0.95 });
    // 어두운 아치 구멍
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dark);
    hole.position.set(0, h / 2, 0);
    g.add(hole);
    // 반원 아치 + 첨두 — v92 아트 디렉션: 반원 곡선은 36각 스무스(기둥·창살 사각 칼각은 그대로 유지)
    const arc = new THREE.Mesh(new THREE.TorusGeometry(w / 2, 0.16, 8, 36, Math.PI), frame);
    arc.position.set(0, h, 0.02);
    g.add(arc);
    // 기둥
    for (const sx of [-w / 2, w / 2]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, h, 0.34), frame);
      col.position.set(sx, h / 2, 0.03);
      g.add(col);
    }
    // 창살
    for (let i = -2; i <= 2; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, h * 0.92, 0.05), frame);
      bar.position.set(i * (w / 5.4), h * 0.46, 0.06);
      g.add(bar);
    }
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    parent.add(g);
    return g;
  }

  function buildFloor(nextCfg) {
    // 정리
    // Batch 5 — 씬 전환 시 에셋/바이옴 핸들 dispose(지오메트리·재질·텍스처 메모리 누수 방지)
    disposeVillageAssets();
    disposeV47Floor(); // v4.7 — 이전 층의 물·풀/바위·스플랫 재질·전투FX 풀 정리
    v48ResetFloor(); // v4.8 — 오클루전 장애물·거리 마커·파티클/잔상/발자국/데미지/레이더 상태 초기화
    villageV4Lights = null; villageV4BuildMs = 0; chokoBlessUntil = 0;
    if (fieldBiome) { try { fieldBiome.dispose(); } catch (e) { /* noop */ } fieldBiome = null; }
    if (projPool) { try { projPool.clear(); } catch (e) { /* noop */ } }
    renderer.toneMappingExposure = BASE_EXPOSURE;
    // Batch 7 — 마을 v4.1 전용 PMREM 환경맵은 거점 마을에서만 사용한다(다른 테마는 기존과 동일하게 환경맵 없음)
    scene.environment = null; scene.environmentIntensity = 1;
    if (floorGroup) {
      floorRoot.remove(floorGroup);
      disposeFloorInlineGeos(floorGroup);
      floorDispose.forEach((m) => { if (m && m.dispose) m.dispose(); });
      floorDispose = [];
    }
    torchLights = []; torchGlows = []; flameSprites = []; lavaMesh = null; portalGroup = null; portalRing = null; portalBeam = null; portalActive = false;
    villagePortal = null; villageNpcs = []; villageNear = null; chokoGoddess = null; fieldGate = null;
    floorGroup = new THREE.Group();
    floorRoot.add(floorGroup);
    cfg = nextCfg;
    // v4.7 — 영웅·동료 스케일 1.45배 상향(모든 테마 공통) — 카메라 16~17m 와 함께 인물이 큼직하고 또렷하게
    try {
      player.group.scale.setScalar(ACTOR_SCALE_ALL);
      if (heroGlow) heroGlow.group.scale.setScalar(ACTOR_SCALE_ALL);
      for (const a of allies) { if (a.model && a.model.group) a.model.group.scale.setScalar(ACTOR_SCALE_ALL); }
    } catch (e) { /* noop */ }
    // Batch 6 — 야외 필드 뒤편(북쪽) 마을 성문·성벽 귀환 포탈: "마을 바로 앞에서 시작해 사냥 나가는" 공간 연결
    if (cfg.isField) {
      const gx = cfg.playerStart.x, gz = Math.min(cfg.bounds.z - 1.0, cfg.playerStart.z + 2.4);
      const gateGrp = new THREE.Group(); gateGrp.position.set(gx, 0, gz);
      const wallMat = new THREE.MeshLambertMaterial({ color: 0x6a6458 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.4), wallMat); pL.position.set(-2.3, 2.6, 0); gateGrp.add(pL);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(1.1, 5.2, 1.4), wallMat); pR.position.set(2.3, 2.6, 0); gateGrp.add(pR);
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.0, 1.5), wallMat); lintel.position.set(0, 5.4, 0); gateGrp.add(lintel);
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.8, 0.9), wallMat); wallL.position.set(-5.8, 1.4, 0); gateGrp.add(wallL);
      const wallR = new THREE.Mesh(new THREE.BoxGeometry(6.0, 2.8, 0.9), wallMat); wallR.position.set(5.8, 1.4, 0); gateGrp.add(wallR);
      const portalMat = new THREE.MeshBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const portalMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.6), portalMat); portalMesh.position.set(0, 2.4, 0); gateGrp.add(portalMesh);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const ring = new THREE.Mesh(new THREE.RingGeometry(2.0, 2.3, 28), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.07; gateGrp.add(ring);
      floorGroup.add(gateGrp);
      fieldGate = { x: gx, z: gz, r: 2.6, near: false, group: gateGrp, portalMesh, ring };
    }
    obstacles = cfg.obstacles || [];
    physWorld = Physics.buildWorld({ bounds: { x: cfg.bounds.x - 0.3, z: cfg.bounds.z - 0.3 }, obstacles, aabbs: cfg.aabbs || [], obbs: cfg.obbs || [] });
    // v4.7 — AI v4.6 길찾기 격자(장애물·회전벽 포함)를 층마다 굼는다
    // PR #263 DOT REVIEW — 물리 obbs(ry)를 AI aabbs(rot)로 어댑트(회전 규약 동일) + 경로 예산/통계 포함
    try {
      V47.ai = NavBridgeV47.createNavState({ bounds: { x: cfg.bounds.x - 0.3, z: cfg.bounds.z - 0.3 }, obstacles, aabbs: cfg.aabbs || [], obbs: cfg.obbs || [] }, { cellSize: 1.5, agentRadius: 0.5 });
    } catch (e) { V47.ai = null; }
    for (const bub of aiBubbles) clearNode(bub.el);
    aiBubbles.length = 0;
    for (const u of aiUsers) { if (u.model && u.model.dispose) u.model.dispose(); else if (u.model && u.model.group) actorRoot.remove(u.model.group); }
    aiUsers.length = 0;
    const theme = cfg.theme;
    // v4.3 — 테마 공통 기준값 리셋: 마을 전용으로 바꿔 둔 달빛·따뜻한 보조광·플레이어 라이트·그림자 패스가 다른 테마로 새지 않게
    moon.position.set(-10, 22, 8); moon.color.setHex(0xabc4e6);
    floorFill.position.set(8, 16, -6); floorFill.color.setHex(0xffd2a0); floorFill.intensity = 0.50;
    playerLight.color.setHex(0xffa45a); playerLight.distance = 13; playerLight.intensity = 1.35;
    renderer.shadowMap.enabled = false;
    if (shaderFx.fogGroup) shaderFx.fogGroup.visible = true;
    const bx = cfg.bounds.x, bz = cfg.bounds.z;

    // ── Batch 5: 야외 사냥 필드 3종 — field_biomes.js 3D 바이옴(피의 황야·저주받은 숲·지옥 성채 황무지)을 실제 렌더 ──
    if (theme === 'field') {
      try {
        fieldBiome = buildFieldBiome(THREE, cfg.fieldBiome || 0);
        fieldBiome.applyTo(scene, renderer); // group·FogExp2·배경·ACES 톤매핑·그림자 설정
        // applyTo는 scene에 바로 붙이므로 월드 스케일(WORLD_SCALE)을 상속하는 floorGroup으로 옮긴다.
        floorGroup.add(fieldBiome.group);
        const fieldSize = 48;
        const fscale = (bx * 2 + 10) / fieldSize;
        fieldBiome.group.scale.setScalar(fscale);
        fieldBiome.group.position.set(0, 0, 0);
        floorMeshRef = fieldBiome.ground || null;
      } catch (e) {
        fieldBiome = null;
      }
      if (!fieldBiome) {
        // 폴백 — 바이옴 생성 실패 시에도 바닥은 보이게
        const fallbackMat = rm(new THREE.MeshStandardMaterial({ color: 0x3a4034, roughness: 0.95 }));
        const fgeo = new THREE.PlaneGeometry((bx + 2) * 2, (bz + 2) * 2); fgeo.rotateX(-Math.PI / 2);
        const fm = new THREE.Mesh(fgeo, fallbackMat); floorGroup.add(fm); floorMeshRef = fm;
      }
      // 필드 조명 — 바이옴 자체 조명 위에 플레이어 주변만 약하게 보강
      ambient.color.setHex(0x8090a8); ambient.intensity = 0.55;
      hemi.color.setHex(0x9ab0c8); hemi.groundColor.setHex(0x2a241c); hemi.intensity = 0.5;
      moon.color.setHex(0xc8d8f0); moon.intensity = 0.8;
      bloomCtl.strength = 0.42; bloomCtl.radius = 0.45; bloomCtl.threshold = 0.78;
      // 필드 포탈(마을 귀환) — 정화 후 열린다
      if (cfg.portal) {
        portalGroup = new THREE.Group();
        portalGroup.position.set(cfg.portal.x, 0.03, cfg.portal.z);
        portalGroup.visible = false;
        const ringMat = new THREE.MeshBasicMaterial({ color: 0x59c8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
        const r1 = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.25, 36), ringMat); r1.rotation.x = -Math.PI / 2; portalGroup.add(r1);
        portalRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), ringMat); portalRing.rotation.x = -Math.PI / 2; portalRing.position.y = 0.03; portalGroup.add(portalRing);
        const beamMat = new THREE.MeshBasicMaterial({ map: TEX.beam, color: 0x7fd4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        portalBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 7, 24, 1, true), beamMat); portalBeam.position.y = 3.5; portalGroup.add(portalBeam);
        const pl = new THREE.PointLight(0x59c8ff, 0, 10, 1.8); pl.position.y = 1.8; portalGroup.add(pl); portalGroup.userData.light = pl;
        floorGroup.add(portalGroup);
      }
      // v4.7 — 야외 필드: 흐르는 개울(stream)·바람 풀포기/바위·IBL·비/안개·은은한 빛내림
      try { buildFieldV47(cfg); } catch (e) { /* noop */ }
      try { applyThemeEnvV47('field', cfg); } catch (e) { /* noop */ }
      return;
    }
    // 필드가 아닌 씬 전환 — 바이옴이 바꾼 톤매핑 노출을 기본값으로 되돌린다
    renderer.toneMappingExposure = BASE_EXPOSURE;

    // Batch 3(검수) — 탭이 백그라운드로 내려가거나 메모리 압박으로 브라우저가 2D 캔버스 백킹을 비워도
    // 바닥·벽 텍스처가 검게 죽지 않도록, 비어 있으면 다시 그린다(canvas discard 복구).
    const texBlank = (t) => { try { const c = t && t.image; if (!c || !c.getContext) return false; const g = c.getContext('2d'); return g.getImageData(4, 4, 1, 1).data[3] === 0; } catch (e) { return false; } };
    if (texBlank(TEX.floorCrypt)) TEX.floorCrypt = makeFloorTex('crypt');
    if (texBlank(TEX.floorCorridor)) TEX.floorCorridor = makeFloorTex('corridor');
    if (texBlank(TEX.floorAbyss)) TEX.floorAbyss = makeFloorTex('abyss');
    if (texBlank(TEX.floorVillage)) TEX.floorVillage = makeFloorTex('village');
    if (texBlank(TEX.wallCrypt)) TEX.wallCrypt = makeWallTex('crypt');
    if (texBlank(TEX.wallCorridor)) TEX.wallCorridor = makeWallTex('corridor');
    if (texBlank(TEX.wallAbyss)) TEX.wallAbyss = makeWallTex('abyss');
    if (texBlank(TEX.wallVillage)) TEX.wallVillage = makeWallTex('village');
    // 바닥 — 1024px 절차 석조 텍스처 + bumpMap·roughnessMap으로 플라스틱 느낌 제거
    const floorMap = theme === 'abyss' ? TEX.floorAbyss : theme === 'corridor' ? TEX.floorCorridor : theme === 'village' ? TEX.floorVillage : TEX.floorCrypt;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap, bumpMap: floorMap, bumpScale: 0.2, roughnessMap: floorMap,
      color: 0xffffff, roughness: 0.8, metalness: 0.05, emissive: 0x10121a, emissiveIntensity: 0.35,
    });
    rm(floorMat);
    const fg = new THREE.PlaneGeometry((bx + 1.6) * 2, (bz + 1.6) * 2);
    fg.rotateX(-Math.PI / 2);
    const floorMesh = new THREE.Mesh(fg, floorMat);
    floorMesh.position.y = 0;
    floorGroup.add(floorMesh);
    floorMeshRef = floorMesh;
    // 바닥 테두리 돌출 단
    const rimMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x2a201c : 0x3c3831, roughness: 0.95 }));
    addBox((bx + 1.9) * 2, 0.5, 0.5, rimMat, 0, -0.22, bz + 1.05);
    addBox((bx + 1.9) * 2, 0.5, 0.5, rimMat, 0, -0.22, -bz - 1.05);
    addBox(0.5, 0.5, (bz + 1.9) * 2, rimMat, bx + 1.05, -0.22, 0);
    addBox(0.5, 0.5, (bz + 1.9) * 2, rimMat, -bx - 1.05, -0.22, 0);

    // 벽 — 석조 텍스처 + bumpMap
    const wallMap = theme === 'abyss' ? TEX.wallAbyss : theme === 'corridor' ? TEX.wallCorridor : theme === 'village' ? TEX.wallVillage : TEX.wallCrypt;
    const wallMat = rm(new THREE.MeshStandardMaterial({ map: wallMap, bumpMap: wallMap, bumpScale: 0.18, roughnessMap: wallMap, color: 0xffffff, roughness: 0.92 }));
    const wallH = 5.4, wallT = 1.0, wy = wallH / 2;
    const wallGeo = new THREE.BoxGeometry(1, 1, 1);
    const mkWall = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(wallGeo, wallMat);
      m.scale.set(w, h, d); m.position.set(x, y, z);
      floorGroup.add(m);
      return m;
    };
    mkWall((bx + 1.9) * 2, wallH, wallT, 0, wy, -bz - 0.5);
    // Batch 5 — 카메라 쪽(남쪽 +Z) 외벽은 높이 0.6 이하 낮은 석조 난간으로 낮춰 캐릭터·바닥을 가리지 않는다.
    const southRailH = 0.6;
    mkWall((bx + 1.9) * 2, southRailH, wallT, 0, southRailH / 2, bz + 0.5);
    mkWall(wallT, wallH, (bz + 1.1) * 2, -bx - 0.5, wy, 0);
    mkWall(wallT, wallH, (bz + 1.1) * 2, bx + 0.5, wy, 0);

    // 벽 기둥(부벽)과 고딕 아치·횃불
    const pilMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x3a2a22 : 0x4a453d, roughness: 0.9, metalness: 0.05 }));
    const nPilN = Math.max(3, Math.round((bx * 2) / 5.6));
    for (let i = 0; i <= nPilN; i++) {
      const x = -bx + (i / nPilN) * bx * 2;
      // 북쪽(-Z)만 높은 기둥 — 남쪽(+Z, 카메라 쪽)은 낮은 난간 기둥(0.6)만 세운다
      {
        const pil = addBox(1.05, wallH + 0.9, 0.75, pilMat, x, (wallH + 0.9) / 2, -bz - 0.02);
        pil.rotation.y = 0;
        addBox(1.35, 0.35, 0.95, pilMat, x, wallH + 0.55, -bz - 0.02); // 수도
        addBox(1.25, 0.3, 0.9, pilMat, x, 0.15, -bz - 0.02);
        addBox(1.05, 0.58, 0.75, pilMat, x, 0.29, bz + 0.02);
      }
    }
    const nPilS = Math.max(2, Math.round((bz * 2) / 5.4));
    for (let i = 0; i <= nPilS; i++) {
      const z = -bz + (i / nPilS) * bz * 2;
      for (const x of [-bx - 0.02, bx + 0.02]) addBox(0.75, wallH + 0.9, 1.05, pilMat, x, (wallH + 0.9) / 2, z);
    }

    // 벽 아치(어두운 창살) + 벽 횃불
    const archRoot = new THREE.Group();
    floorGroup.add(archRoot);
    for (let i = 0; i < nPilN; i++) {
      const cx = -bx + ((i + 0.5) / nPilN) * bx * 2;
      gothicArch(archRoot, cx, 0.9, -bz + 0.06, 0, 2.1, 2.4);
      if (i % 2 === 0) {
        // 벽 횃불
        addBox(0.12, 0.5, 0.3, MAT.boneIron, cx - 1.2, 2.7, -bz + 0.35);
        makeFlameSprite(cx - 1.2, 3.15, -bz + 0.45, 0.85);
        if (torchLights.length < 5) addTorch(cx - 1.2, 3.2, -bz + 1.1, 1.5, 10.5);
      }
    }
    for (let i = 0; i < nPilS; i++) {
      const cz = -bz + ((i + 0.5) / nPilS) * bz * 2;
      gothicArch(archRoot, -bx + 0.06, 0.9, cz, Math.PI / 2, 2.0, 2.3);
      gothicArch(archRoot, bx - 0.06, 0.9, cz, -Math.PI / 2, 2.0, 2.3);
    }

    // 화로·기둥 장애물
    const pillarMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x2b221f : 0x555049, roughness: 0.88, metalness: 0.06 }));
    // Batch 3 — 거점 마을은 리모델링된 자체 건물·시설을 쓰므로 일반 기둥 자리표시자를 세우지 않는다.
    // v92 아트 디렉션(박지훈 님 2026-12-24) — 「필요한 각만 살리고 라운드 필요한 부분은 부드럽게」
    //   · 부드럽게: 원통 기둥 몸통·화롯대는 24~28각 CylinderGeometry(스무스 노멀 기본)로 실루엣만 올린다.
    //   · 각 유지: 사각 받침·기둥머리(BoxGeometry)와 석조 모서리는 손대지 않는다.
    //   · 성능: 새 메시 없이 기존 지오메트리의 분할 수만 바꾸므로 드로우콜 증가 0.
    const SMOOTH_CYL_SEG = 28;   // 원통 기둥 몸통(기존 8각)
    const SMOOTH_BOWL_SEG = 24;  // 화롯대·무쇠 화로(기존 8~10각)
    if (theme !== 'village') for (const ob of obstacles) {
      if (theme === 'abyss') {
        // 큰 화롯대
        addCyl(ob.r * 0.62, ob.r * 0.4, 1.3, pillarMat, ob.x, 0.65, ob.z, SMOOTH_BOWL_SEG);
        addCyl(ob.r * 1.06, ob.r * 0.62, 0.42, MAT.boneIron, ob.x, 1.5, ob.z, SMOOTH_BOWL_SEG);
        const coals = new THREE.Mesh(new THREE.SphereGeometry(ob.r * 0.82, 14, 8), MAT.lavaHot);
        coals.scale.y = 0.42; coals.position.set(ob.x, 1.7, ob.z);
        floorGroup.add(coals);
        makeFlameSprite(ob.x, 2.55, ob.z, 1.7);
        addTorch(ob.x, 2.8, ob.z, 2.2, 12);
      } else {
        // 기둥 몸통만 28각 스무스 실루엣 — 받침·기둥머리 사각 블록은 칼각 그대로
        const pil = addCyl(ob.r * 0.86, ob.r, 5.0, pillarMat, ob.x, 2.5, ob.z, SMOOTH_CYL_SEG);
        pil.rotation.y = 0.4;
        addBox(ob.r * 2.5, 0.42, ob.r * 2.5, pillarMat, ob.x, 0.21, ob.z);
        addBox(ob.r * 2.5, 0.42, ob.r * 2.5, pillarMat, ob.x, 5.05, ob.z);
      }
    }

    // 테마별 소품
    const propMat = rm(new THREE.MeshStandardMaterial({ color: theme === 'abyss' ? 0x33261f : 0x5a554c, roughness: 0.95 }));
    const propDark = rm(new THREE.MeshStandardMaterial({ color: 0x2c2823, roughness: 1 }));
    if (theme === 'crypt') {
      // 석관(북벽 앞) + 뼈 무더기
      const sarc = [[-6.5, -bz + 1.6], [6.5, -bz + 1.6], [-bx + 1.4, 3.5], [bx - 1.4, 3.5]];
      for (const [sx, sz] of sarc) {
        addBox(2.1, 0.72, 0.95, propMat, sx, 0.36, sz);
        addBox(2.25, 0.16, 1.08, propDark, sx, 0.78, sz);
        addBox(0.16, 0.3, 1.1, propMat, sx, 0.82, sz);
        addBox(0.95, 0.16, 0.12, propDark, sx, 0.82, sz);
      }
      for (let i = 0; i < 16; i++) {
        const px = vrange(-bx + 1, bx - 1), pz = vrange(-bz + 1, bz - 1);
        if (Math.hypot(px, pz - cfg.playerStart.z) < 4 || Math.hypot(px, pz) < 6) continue;
        const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, vrange(0.4, 0.8), 5), MAT.bone);
        bone.position.set(px, 0.07, pz); bone.rotation.set(Math.PI / 2, vr() * 3, vr() * 3);
        floorGroup.add(bone);
        if (i % 3 === 0) {
          const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), MAT.bone);
          skull.position.set(px + 0.25, 0.13, pz + 0.2); skull.scale.set(1, 1.1, 0.9);
          floorGroup.add(skull);
        }
      }
      // 큰 화로 2개 (남쪽 입구 옆) — 원통 화로는 20각 스무스(숯·불꽃은 그대로)
      for (const [fx2, fz2] of [[-4.2, bz - 1.6], [4.2, bz - 1.6]]) {
        addCyl(0.42, 0.3, 0.95, MAT.boneIron, fx2, 0.48, fz2, 20);
        const coals = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 5), MAT.lavaHot);
        coals.scale.y = 0.4; coals.position.set(fx2, 0.98, fz2);
        floorGroup.add(coals);
        makeFlameSprite(fx2, 1.45, fz2, 1.05);
        addTorch(fx2, 1.7, fz2, 1.6, 10);
      }
    } else if (theme === 'corridor') {
      // 붉은 배너 + 사슬 + 피 웅덩이
      const bannerMat = rm(new THREE.MeshStandardMaterial({ color: 0x6a1212, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a0404, emissiveIntensity: 0.4 }));
      for (let i = 0; i < nPilN; i++) {
        const cx = -bx + ((i + 0.35) / nPilN) * bx * 2;
        const b = addBox(1.3, 2.6, 0.06, bannerMat, cx, 3.6, -bz + 0.62);
        b.rotation.x = 0.05;
        const sigil = addBox(0.5, 0.5, 0.08, rm(new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.4, emissive: 0x4a3208, emissiveIntensity: 0.5 })), cx, 3.9, -bz + 0.66);
        sigil.rotation.z = Math.PI / 4;
      }
      for (const [cxx, czz] of [[-8.5, -bz + 0.8], [-2.5, -bz + 0.6], [8.5, -bz + 0.8], [2.5, bz - 0.7]]) {
        const chain = addCyl(0.05, 0.05, 3.4, MAT.boneIron, cxx, 3.6, czz, 5);
        chain.rotation.z = 0.12;
      }
      const bloodMat = rm(new THREE.MeshBasicMaterial({ color: 0x4a0808, transparent: true, opacity: 0.55, depthWrite: false }));
      for (let i = 0; i < 9; i++) {
        const d = new THREE.Mesh(new THREE.CircleGeometry(vrange(0.5, 1.3), 14), bloodMat);
        d.rotation.x = -Math.PI / 2; d.position.set(vrange(-bx + 2, bx - 2), 0.015, vrange(-bz + 2, bz - 2));
        d.scale.set(1, vrange(0.6, 1), 1);
        floorGroup.add(d);
      }
      // 중앙 제단 화로 — 원통 화로는 24각 스무스
      for (const [fx2, fz2] of [[0, 0]]) {
        addCyl(0.55, 0.4, 0.9, MAT.boneIron, fx2, 0.45, fz2, 24);
        makeFlameSprite(fx2, 1.45, fz2, 1.2);
        addTorch(fx2, 1.7, fz2, 1.8, 11);
      }
      for (const [fx2, fz2] of [[-bx + 2.2, -bz + 2], [bx - 2.2, -bz + 2]]) {
        addCyl(0.42, 0.3, 0.95, MAT.boneIron, fx2, 0.48, fz2, 20);
        makeFlameSprite(fx2, 1.5, fz2, 1.05);
      }
    } else if (theme === 'abyss') {
      // ── 불타는 심연 제단 — 용암 바다 위 제단 ──
      lavaTex = rm(TEX.lava);
      const lavaMat = rm(new THREE.MeshBasicMaterial({ map: lavaTex, color: 0xffffff }));
      const lg = new THREE.PlaneGeometry(140, 140);
      lg.rotateX(-Math.PI / 2);
      lavaMesh = new THREE.Mesh(lg, lavaMat);
      lavaMesh.position.y = -1.45;
      floorGroup.add(lavaMesh);
      // 제단 낭떠러지 암벽
      const cliff = rm(new THREE.MeshStandardMaterial({ color: 0x1a1210, roughness: 1 }));
      addBox((bx + 1.6) * 2 + 1.6, 2.2, 1.2, cliff, 0, -1.1, bz + 1.7);
      addBox((bx + 1.6) * 2 + 1.6, 2.2, 1.2, cliff, 0, -1.1, -bz - 1.7);
      addBox(1.2, 2.2, (bz + 1.6) * 2 + 1.6, cliff, bx + 1.7, -1.1, 0);
      addBox(1.2, 2.2, (bz + 1.6) * 2 + 1.6, cliff, -bx - 1.7, -1.1, 0);
      // 용암 균열 — 제단 바닥 가장자리 글로우
      for (let i = 0; i < 10; i++) {
        const side = i % 2 ? 1 : -1;
        const crack = addBox(vrange(2.2, 4.2), 0.03, 0.22, MAT.lavaHot, vrange(-bx + 3, bx - 3), 0.02, side * (bz - vrange(0.8, 3.2)));
        crack.rotation.y = vrange(-0.6, 0.6);
      }
      // 뒤편 거대한 옥좌/제단 + 뿔 장식 아치
      addBox(5.2, 1.2, 1.9, propMat, 0, 0.6, -bz + 1.4);
      addBox(6.4, 0.4, 2.5, propDark, 0, 1.3, -bz + 1.4);
      for (const sx of [-2.4, 2.4]) {
        // 옥좌 기둥 원통 28각 · 뿔은 12각 곡면으로 — 제단 사각 블록의 각은 유지
        addCyl(0.55, 0.7, 5.2, pillarMat, sx, 2.6, -bz + 1.2, SMOOTH_CYL_SEG);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 12), MAT.demonDark);
        horn.position.set(sx * 1.25, 5.2, -bz + 1.2); horn.rotation.z = sx > 0 ? -0.55 : 0.55;
        floorGroup.add(horn);
      }
      const backGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.2), rm(new THREE.MeshBasicMaterial({ color: 0xff5a12, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })));
      backGlow.position.set(0, 2.8, -bz + 0.9);
      floorGroup.add(backGlow);
      const rune = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 24), MAT.lavaHot);
      rune.rotation.x = -Math.PI / 2; rune.position.set(0, 0.03, 0);
      floorGroup.add(rune);
      // 원경 고딕 뼈 아치(장식)
      for (const [ax, az, ry] of [[-bx + 3, -bz - 3, 0.4], [bx - 3, -bz - 3, -0.4], [0, -bz - 5.5, 0]]) {
        const g = gothicArch(floorGroup, ax, 0.4, az, ry, 4.2, 6.0);
        g.scale.setScalar(1.9);
      }
      // 사슬
      for (const [cxx, czz] of [[-7, -bz + 2.6], [7, -bz + 2.6], [-3.5, -bz + 2.2], [3.5, -bz + 2.2]]) {
        addCyl(0.06, 0.06, 4.2, MAT.boneIron, cxx, 4.0, czz, 5);
      }
    }

    // ── Batch 3: 거점 마을 3안 리모델링 — 중앙 고딕 성채·석조 룬 광장·대장간/연금술/여관/선술집 천막·상자·배럴·횃불/화로·성벽과 감시탑 ──
    villageFacilities = [];
    villageNpcs = [];
    if (theme === 'village') {
      // 공용 재질(한 번 만들고 rm으로 정리)
      const wood = rm(new THREE.MeshStandardMaterial({ color: 0x5e3f28, roughness: 0.92 }));
      const woodDark = rm(new THREE.MeshStandardMaterial({ color: 0x33231a, roughness: 0.98 }));
      const woodLight = rm(new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9 }));
      const stoneM = rm(new THREE.MeshStandardMaterial({ color: 0xb9b3a6, map: TEX.wallVillage, bumpMap: TEX.wallVillage, bumpScale: 0.14, roughness: 0.92 }));
      const stoneDark = rm(new THREE.MeshStandardMaterial({ color: 0x7e7a70, map: TEX.wallVillage, bumpMap: TEX.wallVillage, bumpScale: 0.12, roughness: 0.95 }));
      const stoneCool = rm(new THREE.MeshStandardMaterial({ color: 0x8e95a8, map: TEX.wallVillage, bumpMap: TEX.wallVillage, bumpScale: 0.12, roughness: 0.9 }));
      const roofM = rm(new THREE.MeshStandardMaterial({ color: 0x5a2418, roughness: 0.84 }));
      const roofM2 = rm(new THREE.MeshStandardMaterial({ color: 0x2f3a4a, roughness: 0.82 }));
      const roofSlate = rm(new THREE.MeshStandardMaterial({ color: 0x232a36, roughness: 0.78, metalness: 0.08 }));
      // v4.8 — 오른쪽 앞 노점 천막: 청록·빨강 톤 → 차분한 중세 세이지·적갈색(채도↓)으로 정리
      const clothM = rm(new THREE.MeshStandardMaterial({ color: 0x63352d, roughness: 0.92, side: THREE.DoubleSide }));
      const clothCream = rm(new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.94, side: THREE.DoubleSide }));
      const clothTeal = rm(new THREE.MeshStandardMaterial({ color: 0x44544c, roughness: 0.92, side: THREE.DoubleSide }));
      const winMat = rm(new THREE.MeshStandardMaterial({ color: 0x4a2a10, emissive: 0xff9a3a, emissiveIntensity: 2.1, roughness: 0.4 }));
      const winMatCool = rm(new THREE.MeshStandardMaterial({ color: 0x1a2a3a, emissive: 0xffb45a, emissiveIntensity: 1.5, roughness: 0.4 }));
      const ironM = rm(new THREE.MeshStandardMaterial({ color: 0x2f3640, metalness: 0.7, roughness: 0.45 }));
      const goldM = rm(new THREE.MeshStandardMaterial({ color: 0xc89a4a, metalness: 0.85, roughness: 0.32, emissive: 0x3a2608, emissiveIntensity: 0.5 }));
      const mossM = rm(new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 1 }));
      const leafM = rm(new THREE.MeshStandardMaterial({ color: 0x24361f, roughness: 1 }));
      const smokeSprites = [];
      const g = floorGroup;
      const v4t0 = performance.now();
      resetTownQuality(); // town_npcs_v4의 브란·코르반·리아는 setQuality(0.46) 후 resetQuality를 부르지 않으므로(원본 유지) 광장·소품 생성 전 항상 1.0으로 복원한다.
      // v4.1 PBR 텍스처 환경 — PMREM 스튜디오 환경맵(금속 반사용) + 비등방성 필터(모바일 티어는 최소화)
      scene.environment = ensureTownEnv();
      scene.environmentIntensity = MOBILE_TIER ? 0.6 : 0.85;
      setTownAnisotropy(MOBILE_TIER ? 1 : 4);

      const mkBox = (w, h, d, m, x, y, z, ry = 0, rx = 0, rz = 0) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh; };
      const mkCyl = (rt, rb, h, m, x, y, z, seg = 10, rx = 0, ry = 0, rz = 0) => { const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh; };
      const mkCone = (r, h, m, x, y, z, seg = 8, ry = 0, rx = 0, rz = 0) => { const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); g.add(mesh); return mesh; };
      const mkSphere = (r, m, x, y, z, seg = 10) => { const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.7))), m); mesh.position.set(x, y, z); g.add(mesh); return mesh; };
      const glowSprite = (x, y, z, color = 0xffb060, op = 0.45, sc = 1.6) => {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.glowWarm, color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false }));
        sp.position.set(x, y, z); sp.scale.setScalar(sc); g.add(sp); torchGlows.push({ sp, seed: vr() * 10 }); return sp;
      };
      const lampPost = (x, z, h = 2.9, withLight = false) => {
        mkCyl(0.06, 0.09, h, ironM, x, h / 2, z, 6);
        mkCyl(0.16, 0.2, 0.14, ironM, x, 0.07, z, 8);
        mkBox(0.34, 0.06, 0.34, ironM, x, h + 0.02, z, Math.PI / 4);
        const lantern = mkCyl(0.11, 0.13, 0.3, winMat, x, h + 0.22, z, 6);
        mkCone(0.17, 0.16, ironM, x, h + 0.45, z, 6);
        glowSprite(x, h + 0.24, z, 0xffb45a, 0.5, 1.7);
        if (withLight && torchLights.length < 7) addTorch(x, h + 0.22, z, 1.6, 10);
        return lantern;
      };
      const barrel = (x, z, s = 1) => {
        mkCyl(0.3 * s, 0.26 * s, 0.78 * s, wood, x, 0.39 * s, z, 10);
        mkCyl(0.32 * s, 0.32 * s, 0.07 * s, ironM, x, 0.2 * s, z, 10);
        mkCyl(0.32 * s, 0.32 * s, 0.07 * s, ironM, x, 0.6 * s, z, 10);
      };
      const crate = (x, z, s = 0.8, ry = 0) => {
        mkBox(s, s, s, wood, x, s / 2, z, ry);
        mkBox(s * 1.04, s * 0.1, s * 1.04, woodDark, x, s * 0.82, z, ry);
        mkBox(s * 1.04, s * 0.1, s * 1.04, woodDark, x, s * 0.16, z, ry);
      };
      const sack = (x, z, s = 1) => { const b = mkSphere(0.26 * s, clothCream, x, 0.22 * s, z, 8); b.scale.set(1, 0.82, 1.1); };
      const merlonRow = (x0, z0, x1, z1, y, n, mat = stoneDark) => { for (let i = 0; i < n; i += 1) { const k = n === 1 ? 0.5 : i / (n - 1); mkBox(0.78, 0.62, 0.78, mat, x0 + (x1 - x0) * k, y, z0 + (z1 - z0) * k); } };
      const watchTower = (tx, tz, h = 7.2, r = 1.35, roof = roofSlate) => {
        mkCyl(r, r * 1.18, h, stoneM, tx, h / 2, tz, 12);
        mkCyl(r * 1.24, r * 1.24, 0.34, stoneDark, tx, h * 0.62, tz, 12);
        mkCyl(r * 1.3, r * 1.3, 0.42, stoneDark, tx, h + 0.18, tz, 12);
        for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; mkBox(0.5, 0.55, 0.5, stoneDark, tx + Math.cos(a) * r * 1.05, h + 0.58, tz + Math.sin(a) * r * 1.05, -a); }
        mkCone(r * 1.28, r * 2.2, roof, tx, h + 1.5, tz, 12);
        mkCyl(0.02, 0.02, 1.2, goldM, tx, h + 3.2, tz, 4);
        const flag = mkBox(0.7, 0.42, 0.04, clothM, tx + 0.36, h + 3.45, tz);
        flag.rotation.y = 0.2;
        for (const wy of [h * 0.3, h * 0.72]) { mkBox(0.24, 0.62, 0.1, winMat, tx, wy, tz + r * 1.0); }
        glowSprite(tx, h + 0.85, tz + r * 0.9, 0xffa850, 0.42, 1.7);
      };

      // ── 1) v4.5 — 아르덴 성 '큰 실사 마을'(town_v45.createLargeTown) ──
      //   지훈님 확정 시안 기반: S자 젖은 흙길 4갈래 · 이끼 낀 고대 석판 광장(타원 페더) · 자연스럽게 스며든 어두운 물웅덩이(파란 젤리 원반 제거)
      //   · 반목조·석조 3D 건물 8채(2층 주점/여관 · 대장간 화덕집 · 민가 6채 — 창문 불빛·굴뚝 연기·겹슬레이트 지붕)
      //   · 중세 돌 우물 · 철제 가로등 6(포인트 라이트) · 수레 3 · 통/상자 · 천막+모닥불 · 서쪽 잿빛 성문/웨이포인트 · 동쪽 심연 규열 포탈(석조 아치)
      //   · 북쪽 아르덴 성벽+감시탑, 서/남/동은 비대칭 숲·바위·무너진 낡은 석벽·곡선 울타리(직사각 상자벽 제거)
      let townV45 = null;
      try {
        townV45 = createLargeTown();
        townV45.group.position.set(0, 0.0, 0);
        floorGroup.add(townV45.group);
        townV45.setNight(VILLAGE_V4_NIGHT);
      } catch (e) { townV45 = null; console.warn('[town-v4.5] large town 생성 실패', e); }
      if (!townV45) {
        // 폴백 — 큰 마을 생성 실패 시에도 중앙 바닥은 보이게
        const fbPlazaMat = rm(new THREE.MeshStandardMaterial({ color: 0x8a8c96, map: TEX.floorVillage, bumpMap: TEX.floorVillage, bumpScale: 0.16, roughness: 0.86 }));
        mkCyl(6.6, 6.6, 0.12, fbPlazaMat, 0, 0.06, 0.5, 40);
      }

      // ── 1b) Batch 7 (v4.1) — 북쪽 아르덴 성채·성문·보랏빛 균열 포탈: town_props_v4.createGateProps ──
      let gateV4 = null;
      try {
        gateV4 = createGateProps();
        gateV4.group.position.set(0, 0.02, -19.2); // v4.5 북벽(z=-22.8) 앞 아르덴 성문/성채
        floorGroup.add(gateV4.group);
        gateV4.setNight(VILLAGE_V4_NIGHT);
      } catch (e) { gateV4 = null; console.warn('[town-v4.1] gate props 생성 실패', e); }

      // ── 4) Batch 7 (v4.1) — 고딕 대장간: town_props_v4.createForgeProps ──
      //   불꽃 화덕(고딕 아치·화염·연기)·모루·대형 망치·무기 거치대·담금통·석탄 더미·노변 모닥불
      let forgeV4 = null;
      try {
        forgeV4 = createForgeProps();
        forgeV4.group.position.set(-9.26, 0.03, -6.97); // v4.5 — 대장간 건물(-12.5,-8.2) 정문 화덕 앞
        forgeV4.group.rotation.y = 1.041;
        forgeV4.group.scale.setScalar(1.05);
        floorGroup.add(forgeV4.group);
        forgeV4.setNight(VILLAGE_V4_NIGHT);
      } catch (e) {
        forgeV4 = null; console.warn('[town-v4.1] forge props 생성 실패 — 구 대장간 에셋으로 폴백', e);
        try {
          const fb = createForge(); fb.group.position.set(-10.2, 0, -6.4); fb.group.rotation.y = 0.9; fb.group.scale.setScalar(0.86); floorGroup.add(fb.group);
          try { (fb.parts.pointLights || []).forEach((pl, i) => { if (pl && pl.light) pl.light.visible = (!MOBILE_TIER) && i === 0; }); } catch (e2) { /* noop */ }
          fb.__legacyVillageAsset = true;
          forgeV4 = fb;
        } catch (e2) { /* noop */ }
      }

      // ── 5) 연금술사 노점 (9.0, 4.2) — 줄무늬 천막·가마솥·약병 선반·증류기·랜턴 ──
      const ALX = 9.0, ALZ = 4.2;
      for (const [dx2, dz2] of [[-1.82, -1.3], [1.82, -1.3], [-1.82, 1.04], [1.82, 1.04]]) mkCyl(0.07, 0.09, 2.5, woodDark, ALX + dx2, 1.25, ALZ + dz2, 6);
      const canopyA = mkBox(3.6, 0.14, 2.5, clothTeal, ALX, 2.62, ALZ - 0.13, 0, -0.14); canopyA.rotation.y = 0.04;
      mkBox(3.6, 0.14, 1.25, clothCream, ALX, 2.54, ALZ + 0.75, 0, -0.24);
      mkBox(3.1, 0.14, 0.9, woodLight, ALX, 1.08, ALZ - 0.13);
      for (const [dx2, dz2] of [[-1.56, -0.65], [-1.56, 0.39]]) mkCyl(0.06, 0.07, 1.05, woodDark, ALX + dx2, 0.52, ALZ + dz2, 5);
      // 가마솥(초록 빛 거품)
      mkCyl(0.5, 0.36, 0.62, ironM, ALX, 0.58, ALZ, 12);
      mkCyl(0.52, 0.42, 0.12, rm(new THREE.MeshStandardMaterial({ color: 0x1a3a1a, emissive: 0x5cff8a, emissiveIntensity: 1.6, roughness: 0.3 })), ALX, 0.92, ALZ, 12);
      makeFlameSprite(ALX, 1.05, ALZ, 0.55);
      glowSprite(ALX, 1.05, ALZ, 0x7cff9a, 0.4, 1.4);
      // 약병 6개 + 선반
      mkBox(2.4, 0.08, 0.34, wood, ALX, 1.85, ALZ - 1.17);
      const potionCols = [0x5cff8a, 0x5aa8ff, 0xff7ad8, 0xffd24a, 0xb07aff, 0xff6a4a];
      for (let i = 0; i < 6; i += 1) {
        const pm = rm(new THREE.MeshStandardMaterial({ color: potionCols[i], emissive: potionCols[i], emissiveIntensity: 2.2, roughness: 0.3 }));
        mkSphere(0.11, pm, ALX - 1.24 + i * 0.47, 2.02, ALZ - 1.12, 8);
        mkCyl(0.035, 0.045, 0.16, woodDark, ALX - 1.24 + i * 0.47, 2.19, ALZ - 1.12, 5);
      }
      // 증류기(구리 플라스크) + 상자
      mkSphere(0.28, goldM, ALX + 1.82, 1.3, ALZ - 0.52, 10); mkCyl(0.05, 0.05, 0.7, goldM, ALX + 2.15, 1.62, ALZ - 0.52, 6, 0, 0, -0.6);
      crate(ALX - 1.95, ALZ - 1.82, 0.66, 0.1); crate(ALX + 2.08, ALZ + 1.11, 0.56, -0.2); barrel(ALX + 1.95, ALZ + 2.02, 0.85);
      glowSprite(ALX, 2.75, ALZ - 0.26, 0xffc07a, 0.45, 1.9);
      if (torchLights.length < 7) addTorch(ALX, 2.4, ALZ + 0.65, 1.4, 9, 0xffc07a);

      // ── 6) 길드 의뢰 게시판 (-13.2, 11.2) — 지붕·종이·랜턴·벤치 ──
      mkBox(2.5, 1.5, 0.16, wood, -13.2, 1.62, 11.2);
      for (const sx of [-15.15, -11.25]) mkBox(0.18, 2.5, 0.18, woodDark, sx, 1.25, 11.2);
      mkBox(3.1, 0.18, 0.7, roofM, -13.2, 2.62, 11.2, 0, 0.12);
      const paperM = rm(new THREE.MeshStandardMaterial({ color: 0xd9c9a0, roughness: 0.9 }));
      for (let i = 0; i < 6; i += 1) { const pp = mkBox(0.36, 0.46, 0.03, paperM, -14.3 + (i % 3) * 0.72, 1.92 - Math.floor(i / 3) * 0.52, 11.08); pp.rotation.z = (i % 2 ? 1 : -1) * 0.06; }
      mkBox(0.1, 0.12, 0.1, goldM, -13.2, 2.4, 11.2);
      lampPost(-15.9, 10.6, 2.6, false);
      mkCyl(0.24, 0.24, 1.5, wood, -11.5, 0.24, 12.4, 8, 0, 0, Math.PI / 2);

      // ── 7) 길드 보급소 (11.2, 9.0) — 천막 노점·마차·화물·저울 간판·랜턴 ──
      const MGX = 11.4, MGZ = 9.15; // 노점 중심(앵커 11.2, 9.0)
      for (const [lx, lz] of [[MGX - 2.08, MGZ - 1.63], [MGX + 2.08, MGZ - 1.63], [MGX - 2.08, MGZ + 1.62], [MGX + 2.08, MGZ + 1.62]]) mkCyl(0.07, 0.09, 2.7, woodDark, lx, 1.35, lz, 6);
      mkBox(4.0, 0.16, 3.0, clothM, MGX, 2.85, MGZ - 0.0, 0, -0.1);
      mkBox(2.0, 0.12, 3.05, clothCream, MGX, 2.77, MGZ - 0.0, 0, -0.2).scale.z = 1.02;
      mkBox(2.6, 0.9, 1.1, wood, MGX, 0.75, MGZ - 0.07);
      // 마차(바퀴 2개)
      mkBox(2.2, 0.9, 1.3, wood, MGX + 0.26, 1.05, MGZ + 1.62);
      for (const sx of [MGX - 1.3, MGX + 1.82]) { const wh = mkCyl(0.52, 0.52, 0.12, woodDark, sx, 0.52, MGZ + 2.465, 12); wh.rotation.x = Math.PI / 2; }
      mkBox(2.4, 0.16, 1.5, clothCream, MGX + 0.26, 1.58, MGZ + 1.62, 0, 0.05);
      // 화물 더미 — 상자·배럴·자루
      crate(MGX - 2.34, MGZ - 0.72, 0.78, 0.1); crate(MGX - 1.62, MGZ - 0.13, 0.6, -0.25); crate(MGX + 1.95, MGZ - 0.98, 0.72, 0.3); crate(MGX + 1.82, MGZ - 0.07, 0.56, 0.05);
      barrel(MGX + 2.86, MGZ + 0.97, 0.95); barrel(MGX - 2.08, MGZ + 1.10, 0.9); barrel(MGX + 2.73, MGZ + 2.01, 0.85);
      sack(MGX - 0.78, MGZ - 0.59, 1.0); sack(MGX - 0.26, MGZ - 0.72, 0.86); sack(MGX - 1.17, MGZ - 0.07, 0.8);
      // 저울 간판 + 랜턴
      mkBox(0.1, 0.9, 0.1, woodDark, MGX, 3.05, MGZ - 1.63);
      mkBox(0.9, 0.42, 0.08, goldM, MGX, 3.25, MGZ - 1.60);
      lampPost(MGX + 3.38, MGZ - 1.5, 2.7, false); lampPost(MGX - 2.73, MGZ + 2.27, 2.7, false);
      if (torchLights.length < 7) addTorch(MGX - 0.26, 2.6, MGZ - 0.85, 1.5, 10, 0xffb060);
      glowSprite(MGX, 2.95, MGZ - 0.2, 0xffb060, 0.42, 2.0);

      // ── 8) 모닥불 & 여관 (-9.8, 4.6) — v4.5 큰 마을 내장 천막+모닥불 쉼터(town_v45) ──

      // ── 9) Batch 7 (v4.1) — 선술집: town_props_v4.createTavernProps (주점/여관 앞 테라스) ──
      //   오크통 3종·나무 식탁/맥주잔·흔들리는 간판·매달린 랜턴·장작 더미·지붕 굴뚝+연기
      let tavernV4 = null;
      try {
        tavernV4 = createTavernProps();
        tavernV4.group.position.set(6.2, 0.03, -3.3);
        tavernV4.group.rotation.y = 0.35;
        floorGroup.add(tavernV4.group);
        tavernV4.setNight(VILLAGE_V4_NIGHT);
      } catch (e) {
        tavernV4 = null; console.warn('[town-v4.1] tavern props 생성 실패 — 구 선술집 에셋으로 폴백', e);
        try {
          const fb = createTavern(); fb.group.position.set(6.6, 0, -3.6); fb.group.rotation.y = 0.3; fb.group.scale.setScalar(0.84); floorGroup.add(fb.group);
          try { (fb.parts.pointLights || []).forEach((pl, i) => { if (pl && pl.light) pl.light.visible = (!MOBILE_TIER) && i === 0; }); } catch (e2) { /* noop */ }
          fb.__legacyVillageAsset = true;
          tavernV4 = fb;
        } catch (e2) { /* noop */ }
      }

      // ── 10) (구) 울타리·가로등·나무·바위·짐수레·성문 웨이포인트 — v4.5 큰 실사 마을(town_v45)가 내장(비대칭 숲·곡선 울타리·낡은 석벽·가로등·수레·통·서쪽 성문/웨이포인트) ──
      const gw = null;

      // ── 12) 심연의 규열 포탈 — v4.5 동쪽 석조 아치(town_v45 내장). 기존 계약(userData.vr1/vr2/core/beam) 유지
      villagePortal = (townV45 && townV45.parts && townV45.parts.portal) ? townV45.parts.portal : null;

      // 굴뚝 연기·가로등·창문 불빛은 v4.5 큰 마을(town_v45.update)이 구동 — floorGroup.userData.smoke 는 빈 목록
      floorGroup.userData.smoke = [];
      // 경비병 2 · 주민 5 — 살아 있는 거대 마을(2.5D 스프라이트) · v4.5 큰 마을 순환로
      const npcDefs = [
        { x: 9.0, z: 7.6, kind: 'guard', wp: [[9.0, 7.6], [7.4, 0.4], [0.8, -8.4], [-6.8, -7.2], [-8.6, -1.4], [-8.0, 6.6], [-2.2, 10.4], [4.6, 9.8]] },
        { x: 14.5, z: 12.6, kind: 'guard', wp: [[14.5, 12.6], [20.4, 11.0], [21.2, 3.0], [15.2, -3.6], [7.0, -11.4], [-3.4, -12.6], [-12.0, -13.0], [-19.4, -5.0], [-20.4, 5.0], [-14.4, 12.8], [-4.0, 13.6], [5.0, 13.4]] },
        { x: 8.4, z: 2.6, kind: 'villager', wp: [[8.4, 2.6], [5.6, 6.4], [0.6, 8.6], [-3.4, 6.4], [-3.8, 0.4], [1.6, -2.2], [6.0, -1.8]] },
        { x: -14.6, z: -3.4, kind: 'villager', wp: [[-14.6, -3.4], [-15.4, 4.0], [-11.0, 9.0], [-14.0, 12.8], [-19.2, 8.6], [-20.0, -2.4]] },
        { x: -3.6, z: -10.6, kind: 'villager', wp: [[-3.6, -10.6], [-6.6, -13.2], [0.8, -14.4], [6.6, -12.0], [-1.0, -8.4]] },
        { x: -1.4, z: 8.8, kind: 'villager', wp: [[-1.4, 8.8], [3.6, 9.4], [7.6, 8.2], [12.4, 11.8], [8.0, 13.0], [1.8, 10.2]] },
        { x: 12.8, z: 5.6, kind: 'villager', wp: [[12.8, 5.6], [15.4, 7.6], [15.8, 12.8], [11.6, 12.2], [9.6, 8.2]] },
      ];
      for (const nd of npcDefs) {
        const npc = buildVillagerNpc(nd.kind);
        // v4.3 — 마을 주민·경번 2.5D 셰이더의 심연 블루 림을 올려 어두운 돌바닥·건물 잡영 속에서도 서회가 또렷하게 보이게
        if (npc.uniforms && npc.uniforms.uRimIntensity) npc.uniforms.uRimIntensity.value = 0.82;
        npc.group.position.set(nd.x, 0, nd.z);
        npc.group.scale.setScalar(VILLAGE_ACTOR_SCALE); // v4.5 — 주민·경비 1.28배
        floorGroup.add(npc.group);
        villageNpcs.push({ ...npc, kind: nd.kind, x: nd.x, z: nd.z, wp: nd.wp, wpi: 1 % nd.wp.length, speed: nd.kind === 'guard' ? 0.8 : 0.62, walk: vr() * 6, pause: 0 });
      }
      // 시설 앵커 — 상호작용 판정과 라벨 위치 (+ Batch 4 거점 신규 시설 4곳: 투기장·마을 창고·호라드릭 큐브·유물 감정소)
      // 마을 창고 상자(전설 보관함) 시각 프롭 — 철제 개인창고 3D 에셋(asset_stash.js). 자체 포인트라이트는 끈다(글로우 스프라이트·황금 룬으로 표현)
      let stash = null;
      {
        stash = createStash();
        stash.__legacyVillageAsset = true;
        stash.group.position.set(16.0, 0, -16.8); // v4.5 — 북동쪽 성벽 앞
        stash.group.rotation.y = -0.55;
        stash.group.scale.setScalar(0.95);
        floorGroup.add(stash.group);
        try { if (stash.parts && stash.parts.light) stash.parts.light.visible = false; } catch (e) { /* noop */ }
      }
      // 투기장 — 붉은 기둥 2개와 사슬 울타리
      mkCyl(0.28, 0.34, 3.2, stoneDark, 6.33, 1.6, -16.5, 10);
      mkCyl(0.28, 0.34, 3.2, stoneDark, 8.67, 1.6, -16.5, 10);
      mkBox(2.2, 0.32, 0.42, clothM, 7.5, 3.25, -16.5, 0);
      mkCyl(0.08, 0.08, 2.4, ironM, 6.33, 3.2, -16.5, 6);
      // 호라드릭 큐브 — 룬 빛 큐브 제단
      mkBox(1.3, 0.95, 1.3, stoneM, 19.0, 0.48, 10.2, 0.5);
      mkBox(0.9, 0.9, 0.9, goldM, 19.0, 1.45, 10.2, 0.5);
      mkCyl(0.75, 0.85, 0.25, goldM, 19.0, 0.12, 10.2, 10);
      // 유물 감정소 — 천막과 받침대
      mkBox(1.8, 0.9, 1.4, stoneM, -17.2, 0.45, 13.0, -0.2);
      mkCone(1.6, 1.3, clothTeal, -17.2, 2.4, 13.0, 8);
      mkCyl(0.22, 0.28, 1.2, stoneDark, -17.2, 1.4, 13.0, 8);

      // ── 13) Batch 7 (v4.1) — 마을 NPC 4인 3D화: town_npcs_v4 (2.5D 빌보드 대체) ──
      //   초코 여신(여신 드레스·금빛 아우라·지팡이, 대기/축복) · 대장장이 브란(망치질) · 용병단장 코르반 · 도적 리아
      // v4.3c — 지훈님 지시: 게시판 뒤 구석(−16.9, 2.99) → 분수대 왼쪽 앞 광장의 탁 트인 중심 축(−7.2, 1.0)에 전용 여신 성소(신전)를 세우고 그 단상 위에 모신다(1.35배 확대)
      const CHOKO_POS = { x: 0, z: 0 }; // v4.5 — 광장 중심 여신 성소(신전)
      let shrineV4 = null;
      try {
        shrineV4 = createGoddessShrine();
        shrineV4.group.position.set(CHOKO_POS.x, 0.03, CHOKO_POS.z);
        floorGroup.add(shrineV4.group);
        shrineV4.setNight(VILLAGE_V4_NIGHT);
      } catch (e) { shrineV4 = null; console.warn('[town-v4.3] 여신 성소 생성 실패', e); }
      const CHOKO_Y = shrineV4 ? 0.43 : 0.02;   // 성소 단상 위(상판 0.40 + 0.03) — 성소 생성 실패 시 바닥
      let chokoV4 = null, branV4 = null, korvanV4 = null, riaV4 = null;
      try {
        chokoV4 = createChocoGoddess();
        chokoV4.group.position.set(CHOKO_POS.x, CHOKO_Y, CHOKO_POS.z);
        chokoV4.group.rotation.y = 0.42;
        floorGroup.add(chokoV4.group);
        chokoGoddess = { x: CHOKO_POS.x, z: CHOKO_POS.z, model: chokoV4, v4: true, sprite: 'choko' };
      } catch (e) { chokoV4 = null; chokoGoddess = null; console.warn('[town-v4.1] 초코 여신 생성 실패', e); }
      if (!chokoV4) {
        // 폴백 — v4 생성 실패 시 기존 2.5D 실사 스프라이트
        const gm = makeSpriteActor({ sprite: 'choko', height: 4.05, tint: 0xffffff, shadowR: 1.2 });
        gm.group.position.set(CHOKO_POS.x, shrineV4 ? 0.40 : 0, CHOKO_POS.z);
        gm.group.rotation.y = -0.55;
        floorGroup.add(gm.group);
        chokoGoddess = { model: gm, x: CHOKO_POS.x, z: CHOKO_POS.z, v4: false, sprite: 'choko' };
      }
      try {
        branV4 = createBran();
        branV4.group.position.set(-9.9, 0.03, -4.9);
        branV4.group.rotation.y = 0.45;
        branV4.group.scale.setScalar(1.2); // v4.5 — 커진 주인공(1.28)에 맞춰 마을 NPC 도 소폭 확대
        floorGroup.add(branV4.group);
      } catch (e) { branV4 = null; console.warn('[town-v4.1] 브란 생성 실패', e); }
      try {
        korvanV4 = createKorvan();
        korvanV4.group.position.set(8.9, 0.03, -5.8);
        korvanV4.group.rotation.y = -0.55;
        korvanV4.group.scale.setScalar(1.2);
        floorGroup.add(korvanV4.group);
      } catch (e) { korvanV4 = null; console.warn('[town-v4.1] 코르반 생성 실패', e); }
      try {
        riaV4 = createRia();
        riaV4.group.position.set(7.0, 0.03, 3.2);
        riaV4.group.rotation.y = -0.30;
        riaV4.group.scale.setScalar(1.2);
        floorGroup.add(riaV4.group);
      } catch (e) { riaV4 = null; console.warn('[town-v4.1] 리아 생성 실패', e); }
      // ── v4.3 — NPC 발밑 은은한 하이라이트(포인트라이트 없이 additive 바닥 글로우) — 어두운 코블 위에서 NPC 4인이 또렷하게 ──
      try {
        const mkFootGlow = (x, z, rad, color, op) => {
          const m = rm(new THREE.MeshBasicMaterial({ map: TEX.glowGold, color: color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
          const geo = new THREE.PlaneGeometry(rad * 2, rad * 2); geo.rotateX(-Math.PI / 2);
          const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, 0.04, z); mesh.renderOrder = 2; mesh.name = 'TownNpc_FootGlow';
          floorGroup.add(mesh); return mesh;
        };
        mkFootGlow(-9.9, -4.9, 0.95, 0xffc684, 0.30); // 대장장이 브란
        mkFootGlow(8.9, -5.8, 0.95, 0xffc684, 0.30);  // 용병단장 코르반
        mkFootGlow(7.0, 3.2, 0.95, 0xffc684, 0.28);    // 도적 리아
      } catch (e) { /* noop */ }
      resetTownQuality(); // NPC 4인 생성 후 전역 품질(TQ) 1.0 복원 — 재진입 시 광장·소품이 0.46 품질로 지어지는 것을 막는다

      // ── 14) Batch 7 (v4.1) — 외곽 경관: town_plaza_v4.createOuterScenery (소나무 36·원경 산맥 5겹) ──
      //   v4.2 — 확장 성벽(±21×±16.8, 대각 26.9m) 밖에서 시작하도록 반경 옵션으로 배치(원목 크기는 그대로 1.0배)
      let outerV4 = null;
      try {
        outerV4 = createOuterScenery({ innerRadius: 33.0, spread: 8.0, farInner: 45, farSpread: 12, count: 40, farCount: 16 });
        outerV4.group.position.set(0, 0, 0);
        outerV4.group.scale.setScalar(1.0);
        floorGroup.add(outerV4.group);
      } catch (e) { outerV4 = null; console.warn('[town-v4.1] 외곽 경관 생성 실패', e); }

      villageFacilities = Rules.VILLAGE_FACILITIES.map((f) => ({ ...f, y: f.id === 'portal' ? 3.4 : (f.id === 'gate' ? 3.6 : 2.9), near: false }));
      villageFacilities.push({ id: 'choko', name: '✨ 초코 여신', sub: '온보딩 퀘스트 · 일일 축복', icon: '✨', x: 0, z: 0, r: 3.1, hint: '초코 여신 — 안내 퀘스트 · 여신의 축복 · 일일 릴레이', y: 4.4, near: false });
      // ── v95 — 5구역 마을 리모델링: 실내 3곳 진입점([E]/터치: 여관·대장간·보급소 들어가기) ──
      //   기존 시설 id(forge/campfire/merchant…)는 그대로 두고 문 앞에 별도 상호작용점만 추가한다(Rules.VILLAGE_FACILITIES 12종 계약 무변경).
      //   좌표는 town_v45 v95 리모델링의 문·푯말 위치와 맞춘다(문턱 반경 r+1.35 · 여러 시설이 겹치면 가장 가까운 곳을 고른다).
      villageFacilities.push(
        { id: 'inn_door', interior: 'inn', name: '여관 들어가기', sub: '실내 · 벽난로 · 시간대 휴식', icon: '🏠', x: 8.6, z: -8.1, r: 1.45, y: 3.1, near: false, hint: VillageInteriors95.INTERIORS_V95.inn.hint },
        { id: 'smithy_door', interior: 'smithy', name: '대장간 들어가기', sub: '실내 · 화덕 · 모루', icon: '🔨', x: -8.9, z: -8.9, r: 1.45, y: 3.1, near: false, hint: VillageInteriors95.INTERIORS_V95.smithy.hint },
        { id: 'supply_door', interior: 'supply', name: '보급소 들어가기', sub: '실내 · 잡화점 · 만물상', icon: '🎒', x: 14.2, z: 9.1, r: 1.45, y: 3.1, near: false, hint: VillageInteriors95.INTERIORS_V95.supply.hint }
      );

      // ── 15) 포인트라이트 예산(마을) ──
      //   엔진 횃불등(torchLights)은 데스크톱 2개·모바일 1개만 유지하고, v4 에셋 자체 라이트도 핵심만 켠다(WebGL 유니폼·모바일 부하 안전).
      const torchBudget = MOBILE_TIER ? 0 : 1; // v4.5 — 마을 가로등 3(데스크톱)·모닥불(모바일)이 빛을 맡고 횃불 등은 최소화
      for (let ti = torchBudget; ti < torchLights.length; ti += 1) { const tl = torchLights[ti]; if (tl && tl.light) tl.light.visible = false; tl.disabled = true; }
      torchLights = torchLights.filter((tl) => !tl.disabled);
      const pickLights = (h, pred) => { let n = 0; try { if (h && h.lights) h.lights.forEach((l) => { if (l && l.light) { const on = pred(l.kind); l.light.visible = on; if (on) n += 1; } }); } catch (e) { /* noop */ } return n; };
      let v4LightsOn = 0, v4LightsTotal = 0;
      if (townV45) { v4LightsOn += pickLights(townV45, (k) => (MOBILE_TIER ? k === 'campfire' : (k === 'lampCore' || k === 'campfire'))); v4LightsTotal += townV45.lights.length; }
      if (forgeV4) { v4LightsOn += pickLights(forgeV4, (k) => (!MOBILE_TIER) && k === 'fire'); v4LightsTotal += (forgeV4.lights || []).length; }
      if (tavernV4) { v4LightsOn += pickLights(tavernV4, (k) => (!MOBILE_TIER) && k === 'lantern'); v4LightsTotal += (tavernV4.lights || []).length; }
      if (gateV4) { v4LightsOn += pickLights(gateV4, (k) => k === 'rift'); v4LightsTotal += gateV4.lights.length; }

      villageAssets = { town: townV45, shrine: shrineV4, forge: forgeV4, tavern: tavernV4, gateV4, outer: outerV4, stash, gw, choko: chokoV4, bran: branV4, korvan: korvanV4, ria: riaV4 };
      villageV4Lights = { visible: v4LightsOn + torchLights.length + 1, v4Visible: v4LightsOn, v4Total: v4LightsTotal, torchBudget: torchLights.length };
      villageV4BuildMs = Math.round(performance.now() - v4t0);
      resetTownQuality();
      spawnAiUsersForFloor(); // Batch 3 — 거점 마을 AI 모험가 8명
      // v4.7 — 마을: 4레이어 스플랫 대지·실사 물웅덩이(puddle)·바람 풀/바위·약한 높이안개(mist)·은은한 빛내림
      try { buildVillageV47(); } catch (e) { /* noop */ }
      try { applyThemeEnvV47('village', cfg); } catch (e) { /* noop */ }
    }

    // 포탈 (1·2층 — 클리어하면 열린다)
    if (cfg.portal) {
      portalGroup = new THREE.Group();
      portalGroup.position.set(cfg.portal.x, 0.03, cfg.portal.z);
      portalGroup.visible = false;
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x59c8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
      const r1 = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.25, 36), ringMat);
      r1.rotation.x = -Math.PI / 2; portalGroup.add(r1);
      portalRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 24), ringMat);
      portalRing.rotation.x = -Math.PI / 2; portalRing.position.y = 0.03; portalGroup.add(portalRing);
      const beamMat = new THREE.MeshBasicMaterial({ map: TEX.beam, color: 0x7fd4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      portalBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.05, 7, 24, 1, true), beamMat);
      portalBeam.position.y = 3.5; portalGroup.add(portalBeam);
      const pl = new THREE.PointLight(0x59c8ff, 0, 10, 1.8); pl.position.y = 1.8; portalGroup.add(pl);
      portalGroup.userData.light = pl;
      floorGroup.add(portalGroup);
    }

    // 테마별 분위기
    if (theme === 'abyss') {
      // 흑요석 전장 — 번지지 않는 낮은 블룸(threshold 높음) + 어두운 앰비언트로 아즈고라스 실루엣과 용암 대비 선명하게
      ambient.color.setHex(0x8a5a3c); ambient.intensity = 1.00;
      hemi.color.setHex(0x9a5e38); hemi.groundColor.setHex(0x3a1c10); hemi.intensity = 0.52;
      moon.color.setHex(0xffb27a); moon.intensity = 1.28;
      scene.fog.color.setHex(0x1a0804); scene.fog.density = 0.007;
      scene.background.setHex(0x0c0302);
      bloomCtl.strength = 0.28; bloomCtl.radius = 0.4; bloomCtl.threshold = 0.94;
      for (const tl of torchLights) tl.base *= 0.22;
      flashLights.forEach((f) => { f.light.intensity = 0; });
    } else if (theme === 'corridor') {
      ambient.color.setHex(0x7a6880); ambient.intensity = 2.15;
      hemi.color.setHex(0x8a7288); hemi.groundColor.setHex(0x382426); hemi.intensity = 1.30;
      moon.color.setHex(0xc8b0d0); moon.intensity = 1.60;
      scene.fog.color.setHex(0x1b121b); scene.fog.density = 0.008;
      scene.background.setHex(0x0f0b14);
      bloomCtl.strength = 0.6; bloomCtl.radius = 0.5; bloomCtl.threshold = 0.7;
    } else if (theme === 'village') {
      // v4.3 — 캐릭터/NPC 시인성 + 원화풍 빛 대비:
      //   달빛(쿨 블루)은 뒤쪽 원경 성벽·인물 윤곽의 림라이트, 따뜻한 보조광은 카메라 쪽(남동)에서 얼굴·전신을 비추는 키라이트.
      // v4.8.3 — 감성적 화법: 그림자는 쿨 블루-바이올렛으로 한 톤 깊게, 키라이트·햇살은 샴페인 웜으로 부드럽게(채도·과포화 절제)
      // v91 — 박지훈 님 아트 디렉션: 「던전은 다크판타지, 마을은 휴식공간 따뜻한 느낌」
      //   마을 테마 한정으로 차가운 회청색 달빛·안개를 따뜻한 노을·황혼/모닥불 호박빛 쪽으로 가볍게 기운다(기준표: village_meadow_v91.js).
      //   던전 테마(abyss/corridor/crypt) 조명·안개 값은 이 블록 밖에서 그대로 유지된다.
      const vw = VillageMeadow91.VILLAGE_WARM_THEME;
      ambient.color.setHex(vw.ambient.color); ambient.intensity = vw.ambient.intensity;
      hemi.color.setHex(vw.hemi.sky); hemi.groundColor.setHex(vw.hemi.ground); hemi.intensity = vw.hemi.intensity;
      moon.color.setHex(vw.moon.color); moon.intensity = vw.moon.intensity; moon.position.set(-9, 21, -13);
      floorFill.color.setHex(vw.floorFill.color); floorFill.intensity = vw.floorFill.intensity; floorFill.position.set(7, 15, 15);
      playerLight.color.setHex(0xffdcb8); playerLight.distance = 16; playerLight.intensity = 2.25;
      scene.fog.color.setHex(vw.sceneFog.color); scene.fog.density = vw.sceneFog.density;
      scene.background.setHex(vw.sceneBackground);
      // v4.8.3 — 등불·화로·창문 빛이 뭉치지 않게: 임계 0.88 · 강도/반경 축소 유지(샴페인·호박 코어만)
      bloomCtl.strength = 0.36; bloomCtl.radius = 0.30; bloomCtl.threshold = 0.88;
      // 화면 전체를 덮던 Batch 4 볼류메트릭 안개 2장은 마을에서 끈다 — 원경 성벽 안개는 plaza 모듈이 얇게 담당
      if (shaderFx.fogGroup) shaderFx.fogGroup.visible = false;
      // 마을은 그림자 캐스터가 없어 shadowMap 패스를 끈다(필드에서 켜 둔 상태가 넘어오는 것도 정리)
      try { renderer.shadowMap.enabled = false; } catch (e) { /* noop */ }
    } else {
      // Batch 3(검수) — 고딕 지하묘지: 바닥 석조 타일 질감이 묻히지 않도록 앰비언트/문라이트를 살짝 올리고
      // 중앙·좌우에 은은한 횃불빛 포인트 라이트를 더한다(검정으로 죽지 않게).
      ambient.color.setHex(0x7d92b4); ambient.intensity = 2.7;
      hemi.color.setHex(0x8aa0c4); hemi.groundColor.setHex(0x3a342c); hemi.intensity = 1.45;
      moon.color.setHex(0xb4ccee); moon.intensity = 2.0;
      scene.fog.color.setHex(0x121a26); scene.fog.density = 0.007;
      scene.background.setHex(0x0a0e18);
      bloomCtl.strength = 0.58; bloomCtl.radius = 0.48; bloomCtl.threshold = 0.72;
      addTorch(-bx * 0.5, 3.2, 0, 1.7, 20, 0xd8c8b0);
      addTorch(bx * 0.5, 3.2, 0, 1.7, 20, 0xd8c8b0);
    }
    // v4.7 — 던전(지하묘지·피의 회랑): 4레이어 스플랫 바닥 + 고인 물웅덩이 + IBL(dungeon 프리셋)·은은한 빛내림
    if (theme !== 'village') {
      try { buildDungeonV47(theme, cfg); } catch (e) { /* noop */ }
      try { applyThemeEnvV47(theme, cfg); } catch (e) { /* noop */ }
    }
    // v4.5 — 마을 한정 캐릭터 스케일 1.28배(...) → v4.7: 스케일은 buildFloor 진입 시 모든 테마 공통 1.45배로 적용됨
    {
      const asc = ACTOR_SCALE_ALL;
      player.group.scale.setScalar(asc);
      if (heroGlow) heroGlow.group.scale.setScalar(asc);
      for (const a of allies) { if (a.model && a.model.group) a.model.group.scale.setScalar(asc); }
    }
    if (!theme || theme !== 'village') spawnAiUsersForFloor(); // Batch 3 — 던전 1~3층 AI 모험가 1~2명
    // v4.8 — 테마 환경 동기화(대기·오디오 존·프레임 루프 존·태양 그림자·카메라 클램프) + 바닥 구축 후처리(실사 나무·GPU 잎 바람·오클루전·거리 마커)
    try { applyThemeEnvV48(theme, cfg); } catch (e) { V48.lastErr = 'themeEnv:' + String(e && e.message || e); }
    try { v48OnFloorBuilt(theme); } catch (e) { V48.lastErr = 'floorBuilt:' + String(e && e.message || e); }
  }

  /* ── Batch 3: 2.5D 실사 스프라이트 빌보드 액터 ─────────────────────
   * 11종 실사 스프라이트(남/여 4직업+궁수·리아·해골·보스)를 3D 배경 위 빌보드로 세운다.
   * 카메라를 향하는 알파 투명(alphaTest 0.26 + 부드러운 엣지) + 발밑 3D 그림자 + 좌우 반전(이동 방향) +
   * 걷기 통통 바운스·숨쉬기 + 공격 돌진(러쉬) + 피격 흰색 번쩍임은 updateActorSprites 가 매 프레임 처리한다. */
  const SPRITE_BASE = new URL('../assets/sprites/', import.meta.url).href;
  const SPRITE_FILES = {
    warrior: 'sprite-warrior.png', 'warrior-f': 'sprite-warrior-f.png',
    mage: 'sprite-mage.png', 'mage-f': 'sprite-mage-f.png',
    rogue: 'sprite-rogue.png', 'rogue-f': 'sprite-rogue-f.png',
    ranger: 'sprite-ranger.png', 'ranger-f': 'sprite-ranger-f.png',
    lia: 'sprite-lia.png', skel: 'sprite-skel.png', boss: 'sprite-boss.png',
    choko: 'sprite-choko-goddess.png', // Batch 6 — ✨ 초코 여신 (마을 광장 NPC)
  };
  const SPRITES = {};
  const SPRITE_ASPECT = {};
  const SPRITE_MODELS = {}; // key -> Set(model) : 텍스처 로드 후 비율 재적용
  const spriteLoader = new THREE.TextureLoader();
  for (const [k, file] of Object.entries(SPRITE_FILES)) {
    SPRITE_MODELS[k] = new Set();
    const tex = spriteLoader.load(SPRITE_BASE + file, (t) => {
      SPRITE_ASPECT[k] = t.image && t.image.height ? t.image.width / t.image.height : 0.68;
      for (const m of SPRITE_MODELS[k]) { if (m.spriteMesh) { m.spriteMesh.userData.aspect = SPRITE_ASPECT[k]; applySpriteSize(m); } }
    }, undefined, () => { /* 로드 실패 시 기본 비율 유지 */ });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    SPRITES[k] = tex;
  }
  const BILLBOARD_GEO = new THREE.PlaneGeometry(1, 1);
  BILLBOARD_GEO.translate(0, 0.5, 0); // 발이 원점(y=0)
  BILLBOARD_GEO.userData.keepGeo = true; // 전 액터 공유 빌보드 지오메트리 — floorGroup 순회에서 해제 금지
  const ACTOR_WHITE = new THREE.Color(0xffffff);
  function num3(v, d) { return typeof v === 'number' && Number.isFinite(v) ? v : d; }

  function applySpriteSize(model) {
    const mesh = model && model.spriteMesh;
    if (!mesh) return;
    const asp = mesh.userData.aspect || 0.68;
    const h = model.height || 2.2;
    const sign = mesh.scale.x < 0 ? -1 : 1;
    mesh.scale.set(sign * h * asp, h, 1);
  }

  /* ── ?v=86 — 몬스터·동료 3D 디테일(v86) 본편 부착 ──────────────────────────
   * createActor3D 직후 1회 부착한다. 대상은 몬스터 5종 + 동료 7종(DETAIL_V86_KINDS)이며,
   * 그 외 kind(주민·경비·AI 모험가 등)는 모듈이 fail-closed(ok:false)로 거부한다 → 기존 모델 그대로 유지.
   *  · LOD: 본편 DEVICE_TIER(MOBILE_TIER) 기준 'desktop' / 'mobile'
   *  · 피격 발광(hit flash): v86 소유 대비 재질(trim/shade)을 v47 applyFlash 재질 목록(model.matsList)에 합류
   *  · V48 프레넬 피격 림 뱅크 패치 · dispose 훅까지 배선 어댑터(monster_ally_detail_v86_wiring.js)가 처리한다. */
  function attachMonsterAllyDetailV86Wired(model) {
    return wireMonsterAllyDetailV86(THREE, model, {
      lod: MOBILE_TIER ? 'mobile' : 'desktop',
      fresnel: V48.fresnel,
    });
  }

  function makeSpriteActor(opts = {}) {
    const key = SPRITES[opts.sprite] ? opts.sprite : 'warrior';
    const height = num3(opts.height, 2.3);
    // v4.7.1 — 2D 빌보드 대신 3D 관절 모델(✔ 전 액터 3D 교체). 'choko'(여신 36방향 아틀라스)·플레이어 2D 폴백은 제외.
    if (!opts.force2d && key !== 'choko') {
      try {
        const aKind = Actors3DV47.resolveActorKind(opts, key);
        if (aKind) {
          const m3 = Actors3DV47.createActor3D(THREE, aKind, {
            spriteKey: key, height, tint: opts.tint, role: opts.role, name: opts.name,
            seed: opts.seed, mobile: MOBILE_TIER, enemy: !!opts.enemy, ai: !!opts.ai, kind: opts.kind,
          });
          if (m3) {
            // ?v=86 — 몬스터·동료 3D 디테일 부착(대상 12종만 · 실패 시 기존 v47 모델 안전 유지)
            try { attachMonsterAllyDetailV86Wired(m3); } catch (e) { /* noop */ }
            // v4.8 — 3D 관절 액터의 MeshStandardMaterial 에 프레넬 피격 림 뱅크 패치(재질 공유 · 복제 0 — v86 대비 재질 포함)
            try { if (V48.fresnel && m3.group) m3.group.traverse((n) => { if (n && n.isMesh && n.material && n.material.isMeshStandardMaterial && !V48.fresnel.has(n.material)) V48.fresnel.patch(n.material); }); } catch (e) { /* noop */ }
            // ?v=86 픽스(DOT REVIEW #7975851667) — dispose 시 모델 소유 재질(matsList)을 fresnel 뱅크에서 unpatch(강참조 Map 누수 0 · 공유 재질 premature unpatch 0)
            try { if (V48.fresnel) bindActorFresnelCleanup(m3, V48.fresnel); } catch (e) { /* noop */ }
            return m3;
          }
        }
      } catch (e) { console.warn('[actors3d-v47] 3D 액터 생성 실패 — 2D 폴백', e); }
    }
    const group = new THREE.Group();
    const body = new THREE.Group(); group.add(body);
    const tint = opts.tint == null ? 0xffffff : opts.tint;
    // Batch 4 — 2.5D GLSL 셰이더 액터(하이트맵 5-tap 노멀 + 이동 횃불 + 심연 블루 림). 실패 시 기존 Basic 폴백.
    let mat;
    try {
      mat = shaderFx.enabled ? ShaderFx.makeActorMaterial(THREE, shaderFx.shared, SPRITES[key], { tint, alphaTest: 0.26 }) : null;
    } catch (e) { mat = null; }
    if (!mat) mat = new THREE.MeshBasicMaterial({ map: SPRITES[key], color: tint, transparent: true, alphaTest: 0.26, depthWrite: true, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(BILLBOARD_GEO, mat);
    mesh.rotation.order = 'YXZ';
    mesh.userData = { spriteKey: key, aspect: SPRITE_ASPECT[key] || 0.68 };
    body.add(mesh);
    // 발밑 3D 그림자(부드러운 원형)
    const blob = new THREE.Mesh(BLOB_GEO_ROT, MAT.blob);
    blob.position.y = 0.025; blob.scale.setScalar(num3(opts.shadowR, Math.max(0.42, height * 0.27)));
    group.add(blob);
    const dummy = () => new THREE.Object3D();
    const model = {
      group, body, mesh, spriteMesh: mesh, material: mat, uniforms: mat.uniforms || null, spriteKey: key, height,
      baseScale: 1, blob, armL: dummy(), armR: dummy(), legL: dummy(), legR: dummy(),
      phase: vr() * 6.28, tintBase: new THREE.Color(tint), billboard: true, opacity: 1, rig: null,
    };
    model.setSprite = (nextKey, nextTint) => {
      const k = SPRITES[nextKey] ? nextKey : 'warrior';
      if (model.spriteKey && SPRITE_MODELS[model.spriteKey]) SPRITE_MODELS[model.spriteKey].delete(model);
      model.spriteKey = k; SPRITE_MODELS[k].add(model);
      mesh.userData.spriteKey = k; mesh.userData.aspect = SPRITE_ASPECT[k] || 0.68;
      if (mat.uniforms) {
        if (mat.uniforms.uMapA) mat.uniforms.uMapA.value = SPRITES[k];
        if (mat.uniforms.uMapB) mat.uniforms.uMapB.value = SPRITES[k];
        if (mat.uniforms.uMix) mat.uniforms.uMix.value = 0;
        if (nextTint != null) { model.tintBase.setHex(nextTint); const cc = model.tintBase; if (mat.uniforms.uTint) mat.uniforms.uTint.value.set(cc.r, cc.g, cc.b); }
      } else {
        mat.map = SPRITES[k];
        if (nextTint != null) { model.tintBase.setHex(nextTint); mat.color.copy(model.tintBase); }
      }
      mat.needsUpdate = true;
      applySpriteSize(model);
    };
    SPRITE_MODELS[key].add(model);
    applySpriteSize(model);
    return model;
  }
  function heroSpriteKeyOf(cls, gender) {
    const map = { warrior: ['warrior', 'warrior-f'], mage: ['mage', 'mage-f'], rogue: ['rogue', 'rogue-f'], ranger: ['ranger', 'ranger-f'] };
    const pair = map[cls] || map.warrior;
    return gender === 'F' ? pair[1] : pair[0];
  }
  const ALLY_SPRITE = { lia: ['lia', 0xdfe8ff], korban: ['warrior', 0xf0d2a0], kaela: ['mage-f', 0xffb090], kael: ['mage', 0xffb090], sera: ['mage-f', 0xfff0c0], elise: ['mage-f', 0xfff0c0], valen: ['warrior', 0xc8d8f0], garrick: ['warrior', 0xc8d8f0], raven: ['ranger', 0xb8e8b0] };

  /* ── 주인공(2.5D 빌보드 폴백 + v4.3 3D 히어로) ──────────────────────────
   * v4.3 — 본편 주인공은 buildKnight()의 3D 히어로(hero3d_v43.js)가 구동한다.
   * 히어로 생성이 실패하면 기존 2.5D 실사 스프라이트 빌보드로 폴백한다. */
  function buildKnight() {
    const m = makeSpriteActor({ sprite: heroSpriteKeyOf('warrior', 'M'), height: 2.75, shadowR: 0.86, force2d: true });
    const aura = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.0, 28), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.05; m.group.add(aura);
    const gearAura = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.14, 32), new THREE.MeshBasicMaterial({ color: 0xffa53a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    gearAura.rotation.x = -Math.PI / 2; gearAura.position.y = 0.06; m.group.add(gearAura);
    // Batch 3(검수) — 보호막: 불투명 구체 대신 얇고 반투명한 그라데이션 룬 링 2겹(AdditiveBlending, opacity ≤ 0.32)
    const shieldMat = new THREE.MeshBasicMaterial({ map: TEX.ring, color: 0x8fd8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const shieldBubble = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), shieldMat);
    shieldBubble.rotation.x = -Math.PI / 2; shieldBubble.position.y = 0.07; m.group.add(shieldBubble);
    const shieldRuneMat = new THREE.MeshBasicMaterial({ map: TEX.rune, color: 0x8fd8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const shieldRune = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), shieldRuneMat);
    shieldRune.rotation.x = -Math.PI / 2; shieldRune.position.y = 0.08; m.group.add(shieldRune);
    m.aura = aura; m.gearAura = gearAura; m.shieldBubble = shieldBubble; m.shieldRune = shieldRune;
    m.root = m.body;
    m.hero3d = false;      // v4.3 3D 히어로 활성 여부(빌보드 폴백 = false)
    m.hero = null;         // createHero3D 핸들
    m.heroFailed = false;  // 3D 생성 실패 시 폴백 고정
    m.setHeroVisual = (cls, gender, tint) => {
      m.setSprite(heroSpriteKeyOf(cls, gender), 0xffffff);
      if (tint != null) { m.tintBase.setHex(tint); if (m.material.uniforms && m.material.uniforms.uTint) { const cc = m.tintBase; m.material.uniforms.uTint.value.set(cc.r, cc.g, cc.b); } else { m.material.color.copy(m.tintBase); } }
    };
    return m;
  }

  const player = buildKnight();
  actorRoot.add(player.group);
  player.group.visible = false;

  /* ── v4.3 — 마을 인물 시인성: 주인공 전용 히어로 글로우(발밑 금빛 풀·링 + 카메라 반대쪽 쿨 림 후광) ──
     포인트라이트 예산을 늘리지 않고 additive 스프라이트·링만으로 아두운 돌바닥에서 주인공이 또렷하게 떠 보이게 한다. */
  let heroGlow = null;
  function ensureHeroGlow() {
    if (heroGlow) return heroGlow;
    const g = new THREE.Group(); g.name = 'Hero_VisibilityGlow'; g.visible = false; actorRoot.add(g);
    const poolMat = new THREE.MeshBasicMaterial({ map: TEX.glowHeroPool, color: 0xffd08a, transparent: true, opacity: 0.46, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7), poolMat); pool.rotation.x = -Math.PI / 2; pool.position.y = 0.045; pool.renderOrder = 2; pool.name = 'Hero_FootPool'; g.add(pool);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.56, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.74, 36), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.055; ring.renderOrder = 3; ring.name = 'Hero_FootRing'; g.add(ring);
    const haloMat = new THREE.SpriteMaterial({ map: TEX.glowCool, color: 0xbcd8ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const halo = new THREE.Sprite(haloMat); halo.scale.set(2.05, 2.75, 1); halo.position.set(0, 1.30, 0); halo.renderOrder = 1; halo.name = 'Hero_RimHalo'; g.add(halo);
    heroGlow = { group: g, pool, poolMat, ring, ringMat, halo, haloMat };
    return heroGlow;
  }

  /* ── v4.3 3D 히어로 — 게임 직업(ranger→archer · rogue→assassin) 변환과 지연 생성 ── */
  function heroEngineClassOf(cls) {
    if (cls === 'ranger') return 'archer';
    if (cls === 'rogue') return 'assassin';
    if (cls === 'mage') return 'mage';
    return 'warrior';
  }
  function ensureHero3D() {
    if (player.hero || player.heroFailed) return player.hero;
    try {
      const h = createHero3D({ renderer, scene, tier: DEVICE_TIER });
      h.__hero3d = true;
      h.group.position.set(0, 0, 0);
      player.body.add(h.group);
      player.hero = h;
    } catch (e) {
      player.heroFailed = true; player.hero = null;
      console.warn('[hero3d-v43] 3D 히어로 생성 실패 — 2.5D 빌보드 폴백', e);
    }
    // v4.8 — UAL 7등신 PBR 영웅 팩을 프리로드 매니저로 비동기 로드(완료되면 player.hero 교체, 실패 시 v4.3 유지)
    try { kickUalPreload(); } catch (e) { /* noop */ }
    return player.hero;
  }
  function attachHero3D(cls, gender) {
    // v4.8 — UAL 7등신 20대 훈남·미녀 PBR 영웅(준비 완료 시 우선). 로딩/실패 중에는 v4.3 영웅으로 폴백.
    if (V48_UAL_ENABLED && V48.ual.status === 'ready') {
      const ual = ensureUalHero(heroEngineClassOf(cls), gender);
      if (ual) {
        if (!player.hero3d) {
          player.hero3d = true;
          if (player.spriteMesh) player.spriteMesh.visible = false;
          player.billboard = false;
        }
        try { heroApplyEquip3D(cls); } catch (e) { /* noop */ }
        return true;
      }
    }
    const h = ensureHero3D();
    if (!h) return false;
    try {
      h.setHeroClass(heroEngineClassOf(cls), gender);
      if (!player.hero3d) {
        player.hero3d = true;
        if (player.spriteMesh) { player.spriteMesh.visible = false; } // 2.5D 빌보드 제거(겹침 방지)
        player.billboard = false;
      }
      heroApplyEquip3D(cls);
      return true;
    } catch (e) {
      console.warn('[hero3d-v43] 3D 히어로 클래스 적용 실패', e);
      return false;
    }
  }
  function heroApplyEquip3D(cls) {
    if (!player.hero3d || !player.hero) return;
    try {
      player.hero.setEquip({ weaponKind: gearVis.weaponKind, armorGrade: gearVis.armorGrade, helmKind: gearVis.helmKind, legendary: gearVis.legendary });
    } catch (e) { /* noop */ }
  }
  function heroAttack(kind, dur) {
    if (!player.hero3d || !player.hero) return;
    try { player.hero.triggerAttack(dur || 0.58, kind); } catch (e) { /* noop */ }
  }

  /** 주인공 클래스·성별 외형 — 2.5D 실사 스프라이트(남/여 전사·마법사·도적·궁수). 장비 등급은 틴트·오라로 반영. */
  let curHeroClass = 'warrior';
  let curHeroGender = 'M';
  let classDefs = {};
  let classList = [];
  function applyHeroClass(cls, gender) {
    curHeroClass = cls;
    if (gender === 'M' || gender === 'F') curHeroGender = gender;
    classList = Rules.classSkills(cls);
    classDefs = Object.fromEntries(classList.map((s) => [s.id, s]));
    player.setHeroVisual(cls, curHeroGender, 0xffffff);
    attachHero3D(cls, curHeroGender);
    gearVis.sig = '';
  }

  /* ── Batch 2~3 — 장비 시각 상태(무기 종류·등급·전설 오라) ──────────
   * 2.5D 스프라이트에서도 무기 종류(검/대검/도끼/지팡이/쌍단검/활 bow)·등급·전설 오라는
   * 같은 계약(equipVisual debug·gearAura·틴트)으로 유지하고, 화면에는 등급 틴트와 발밑 오라로 표현한다. */
  const gearVis = { sig: '', weaponKind: 'sword', armorGrade: 'common', helmKind: 'leather', legendary: false, glowColor: 0xffb35a };
  function weaponKindOf(cls, weapon) {
    if (cls === 'ranger') return 'bow'; // Batch 3 — 궁수 무기 타입 bow
    if (cls === 'mage') return 'staff';
    if (cls === 'rogue') return 'daggers';
    if (!weapon) return 'sword';
    const key = String((weapon.id || '') + ' ' + (weapon.name || '') + ' ' + (weapon.en || '')).toLowerCase();
    if (/axe|도끼/.test(key)) return 'axe';
    if (/greatsword|breaker|colossus|titan|doom|edge|대검|파괴자|절단자/.test(key)) return 'greatsword';
    return 'sword';
  }
  function highestGrade(grades) {
    if (grades.includes('legendary')) return 'legendary';
    if (grades.includes('rare')) return 'rare';
    return 'common';
  }
  function equipSigOf(dungeon, cls, gender = 'M') {
    if (!dungeon) return cls + '|' + gender + '|none';
    const inv = Array.isArray(dungeon.inventory) ? dungeon.inventory : [];
    const byUid = new Map(inv.map((it) => [it.uid, it]));
    const parts = [];
    for (const slot of Rules.DUNGEON_SLOTS) {
      const uid = dungeon.equipped ? dungeon.equipped[slot] : null;
      const inst = uid ? byUid.get(uid) : null;
      const gear = inst ? Rules.gearOfInstance(inst) : null;
      parts.push(slot + ':' + (gear ? (gear.id || gear.name) + ':' + gear.grade : '-'));
    }
    return cls + '|' + gender + '|' + parts.join('|');
  }
  function applyEquipmentVisual(state) {
    if (!player || !state || !state.rpg) return;
    const dg = state.rpg.dungeon;
    if (!dg) return;
    const cls = Rules.heroClassOf(state);
    const gender = Rules.heroGenderOf(state);
    const sig = equipSigOf(dg, cls, gender);
    if (sig === gearVis.sig) return;
    gearVis.sig = sig;
    const inv = Array.isArray(dg.inventory) ? dg.inventory : [];
    const byUid = new Map(inv.map((it) => [it.uid, it]));
    const eq = {};
    for (const slot of Rules.DUNGEON_SLOTS) {
      const inst = dg.equipped && dg.equipped[slot] ? byUid.get(dg.equipped[slot]) : null;
      eq[slot] = inst ? Rules.gearOfInstance(inst) : null;
    }
    const weapon = eq.weapon;
    const kind = weaponKindOf(cls, weapon);
    gearVis.weaponKind = kind;
    const wGrade = weapon ? weapon.grade : 'common';
    const armorGrade = highestGrade(['helmet', 'armor', 'gloves', 'boots'].map((s) => (eq[s] ? eq[s].grade : 'common')));
    gearVis.armorGrade = armorGrade;
    const helm = eq.helmet;
    const helmKind = cls !== 'warrior' ? 'hood' : (helm ? (helm.grade === 'legendary' ? 'horn' : (helm.grade === 'rare' || helm.id === 'dg_c_helm' ? 'iron' : 'leather')) : 'leather');
    gearVis.helmKind = helmKind;
    const legendary = armorGrade === 'legendary' || wGrade === 'legendary' || !!(eq.ring && eq.ring.grade === 'legendary');
    gearVis.legendary = !!legendary;
    gearVis.glowColor = wGrade === 'legendary' ? 0xff8a2a : armorGrade === 'legendary' ? 0xffb04a : (gender === 'F' ? 0xff9ac8 : 0x6a9cff);
    // 2.5D 스프라이트 — 클래스·성별 텍스처 + 등급 틴트(전설=황금빛, 희귀=푸른빛)
    const tint = legendary ? 0xffe0b0 : armorGrade === 'rare' ? 0xe6f2ff : 0xffffff;
    player.setHeroVisual(cls, gender, tint);
    player.gearAura.material.color.setHex(gearVis.glowColor);
    // v4.3 3D 히어로 — 등급·무기 종류 → 5소켓 장비 프리셋(전설 화염 대검·왕관 투구·용비늘 폴드론 등)
    heroApplyEquip3D(cls);
  }

  /* ── 적 모델(2.5D 실사 스프라이트 빌보드) ─────────────────── */
  function buildSkeleton(kind) {
    const champion = kind === 'skeleton_champion';
    const archer = kind === 'skeleton_archer';
    return makeSpriteActor({
      sprite: 'skel', actorKind: kind, enemy: true, seed: kind === 'skeleton_champion' ? 4701 : (archer ? 4702 : 4703),
      height: champion ? 2.55 : archer ? 2.05 : 2.2,
      tint: champion ? 0xffe2b6 : archer ? 0xc8ecd2 : 0xe4ecf4,
      shadowR: champion ? 0.85 : 0.58,
    });
  }

  function buildDemon() {
    return makeSpriteActor({ sprite: 'boss', actorKind: 'corrupted_demon', enemy: true, height: 3.0, tint: 0xffb6a4, shadowR: 0.95 });
  }

  function buildAzgorath() {
    const m = makeSpriteActor({ sprite: 'boss', actorKind: 'azgorath', enemy: true, height: 5.4, tint: 0xffffff, shadowR: 1.65 });
    // 광폭화 오라 링 — updateBoss 가 opacity/회전을 제어한다
    const aura = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.5, 36), new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    aura.rotation.x = -Math.PI / 2; aura.position.y = 0.08; m.group.add(aura); m.aura = aura;
    return m;
  }

  /** 용병·스토리 동료 spec → 3D actorKind(궁수/마법사/창병/전사). */
  function allyActorKindOf(spec, fallback) {
    if (!spec) return fallback;
    const id = spec.id || '';
    const kind = spec.kind || '';
    if (id === 'korban') return 'ally_korban';
    if (id === 'valen' || id === 'garrick' || kind === 'spear') return 'ally_valen';
    if (id === 'kael') return 'ally_mage_m';
    if (id === 'kaela' || id === 'sera' || id === 'elise') return 'ally_mage_f';
    if (id === 'raven' || kind === 'arrow') return 'ally_ranger_m';
    if (id === 'lia') return 'ally_lia';
    if (kind === 'fire' || kind === 'holy') return 'ally_mage_f';
    return fallback;
  }
  function buildLia(spec) {
    return makeSpriteActor({ sprite: 'lia', actorKind: allyActorKindOf(spec, 'ally_lia'), height: 2.5, tint: 0xd8e4ff, shadowR: 0.78 });
  }

  function buildKorban(spec) {
    return makeSpriteActor({ sprite: 'warrior', actorKind: (spec && spec.kind === 'spear') ? 'ally_valen' : 'ally_korban', height: 2.7, tint: 0xf0d2a0, shadowR: 0.85 });
  }

  /* ── 거점 마을 주민·경비병 NPC — v4.7.1: 3D 관절 모델(대장장이·연금술사·상인·길드장·주민·경비) ─────────── */
  const VILLAGER_ROLES = [
    { role: '대장장이', actorKind: 'npc_smith_m', sprite: 'warrior' },
    { role: '연금술사', actorKind: 'npc_alchemist_f', sprite: 'mage-f' },
    { role: '상인', actorKind: 'npc_merchant_m', sprite: 'rogue' },
    { role: '길드장', actorKind: 'npc_guildmaster_m', sprite: 'warrior' },
    { role: '주민', actorKind: 'npc_villager_f', sprite: 'ranger-f' },
  ];
  let villagerRoleSeq = 0;
  function buildVillagerNpc(kind) {
    const isGuard = kind === 'guard';
    if (isGuard) {
      const key = vr() < 0.5 ? 'warrior' : 'warrior-f';
      return makeSpriteActor({ sprite: key, actorKind: 'npc_guard_m', role: '경비', height: 2.45, tint: 0xdfe8ff, shadowR: 0.6 });
    }
    const vr2 = VILLAGER_ROLES[(villagerRoleSeq++) % VILLAGER_ROLES.length];
    return makeSpriteActor({ sprite: vr2.sprite, actorKind: vr2.actorKind, role: vr2.role, height: 2.25, tint: 0xf4ead8, shadowR: 0.6 });
  }

  /* ── Batch 3: 살아있는 AI 모험가(거점 8명 · 던전 층별 1~2명) ────────────
   * 각자 돌아다니며 시설 방문·인사 말풍선을 띄우고, 던전에서는 플레이어와 함께 싸운다.
   * 대사는 로컬 폴백이 먼저 즉시 뜨고, Gemini BYOK 키가 있으면 opts.onAiBanter(비동기)가 대사를 교체한다. */
  const AI_TOWN_DEFS = [
    { name: '브란', role: '전사', sprite: 'warrior', tint: 0xe6eeff, persona: '거점 마을의 베테랑 전사 브란. 퉁명스럽지만 동료를 챙긴다.' },
    { name: '릴리아', role: '마법사', sprite: 'mage-f', tint: 0xffd8e8, persona: '호기심 많은 마법사 릴리아. 룬과 마법서 이야기를 좋아한다.' },
    { name: '카이', role: '도적', sprite: 'rogue', tint: 0xd8e8d8, persona: '수다스러운 도적 카이. 소문과 거래에 밝다.' },
    { name: '엘렌', role: '궁수', sprite: 'ranger-f', tint: 0xd8ffd8, persona: '차분한 궁수 엘렌. 바람과 활 이야기를 한다.' },
    { name: '토른', role: '성기사', sprite: 'warrior', tint: 0xfff0c8, persona: '오래된 성기사 토른. 굳은 신념과 은근한 유머가 있다.' },
    { name: '미아', role: '연금술사', sprite: 'mage-f', tint: 0xe8f0ff, persona: '명랑한 연금술사 미아. 물약 냄새를 좋아한다.' },
    { name: '다크', role: '암살자', sprite: 'rogue', tint: 0xe8dcff, persona: '과묵한 암살자 다크. 짧게 말한다.' },
    { name: '하루', role: '순찰 궁수', sprite: 'ranger', tint: 0xf0e8d0, persona: '성벽 순찰을 서는 궁수 하루. 경계를 게을리하지 않는다.' },
  ];
  const AI_DUNGEON_DEFS = [
    { name: '모험가 루크', role: '전사', sprite: 'warrior', tint: 0xe8f0ff, persona: '던전에 먼저 들어온 용감한 모험가 루크.' },
    { name: '모험가 세린', role: '궁수', sprite: 'ranger-f', tint: 0xe0ffe0, persona: '활을 든 모험가 세린. 뒤에서 엄호를 맡는다.' },
    { name: '모험가 테오', role: '마법사', sprite: 'mage', tint: 0xfff0d8, persona: '불꽃 마법을 다루는 모험가 테오.' },
    { name: '모험가 니아', role: '도적', sprite: 'rogue-f', tint: 0xf0e0ff, persona: '빠른 발놀림의 모험가 니아.' },
  ];
  const AI_TOWN_LINES = [
    '오늘 광장 룬빛이 유난히 밝네요.', '대장간 불이 밤새 꺼지질 않아요.', '선술집에 새 의뢰가 붙었대요.',
    '심연 2층에서 정예를 봤다는 소문이 있어요.', '연금술사 솥에서 좋은 냄새가 나네요.', '모닥불 옆이 제일 따뜻해요.',
    '성벽 감시탑에 불빛이 늘었어요.', '오늘 물약값이 좀 쌌으면 좋겠는데요.', '새 룬워드 조합을 해봤는데 기분이 좋아요.',
  ];
  const AI_DUNGEON_LINES = {
    greet: ['같은 길을 가는군요! 함께 가시죠.', '조심하세요. 예고 장판은 꼭 피해야 해요.', '제가 뒤를 막을게요. 먼저 가세요!'],
    combat: ['오른쪽이다! 같이 때려요!', '지금이에요 — 집중!', '버텨요, 내가 엄호할게요!', '남은 놈은 저 쪽!'],
    leave: ['수고했어요! 이 층은 정리됐어요.', '살아 돌아가길 빌어요!', '다음에 선술집에서 봐요!'],
  };
  function spawnAiUsersForFloor() {
    if (cfg.isVillage) {
      // v4.5 — 큰 실사 마을: 중심 여신 성소(0,0 · 반지름 3.3)와 우물·건물·도로를 피해 AI 모험가 배치·순회 지점 조정
      const spots = [[-6.0, 7.2], [-3.0, 9.4], [6.4, 7.2], [-12.6, 2.2], [-4.8, -3.8], [5.2, -2.4], [14.2, 6.2], [-9.0, 11.6]];
      AI_TOWN_DEFS.forEach((d, i) => {
        const model = makeSpriteActor({ sprite: d.sprite, height: 2.3 + (i % 3) * 0.08, tint: d.tint, shadowR: 0.62, role: d.role, name: d.name, ai: true, seed: 5000 + i });
        model.group.scale.setScalar(VILLAGE_ACTOR_SCALE); // v4.5 — 마을 캐릭터 1.28배
        if (model.uniforms && model.uniforms.uRimIntensity) model.uniforms.uRimIntensity.value = 0.74;
        // Batch 4 — 다방향 전환 리그(정면/측션/후면 텍스처 훅 + flip·tilt·걷기 바운스·크로스페이드)
        if (model.uniforms) { try { model.rig = ShaderFx.createDirectionalRig({ actor: model, textures: { front: SPRITES[model.spriteKey], side: SPRITES[model.spriteKey], back: SPRITES[model.spriteKey] }, blendTime: 0.12, turnTime: 0.16, leanPerSpeed: 0.2, maxLean: 0.12 }); } catch (e) { model.rig = null; } }
        const startSpot = spots[i % (spots.length - 2)];
        const u = {
          id: 'ai-town-' + i, kind: 'town', name: d.name, role: d.role, persona: d.persona, model,
          x: startSpot[0], z: startSpot[1], wp: [], wpi: 0, speed: 0.95 + (i % 4) * 0.12, walk: vr() * 6,
          pause: vr() * 1.5, bubbleCd: 1.5 + i * 0.9, greetCd: 4 + i, flash: 0, alive: true, facSeq: i,
        };
        pickAiNextWaypoint(u);
        model.group.position.set(u.x, 0, u.z);
        actorRoot.add(model.group);
        aiUsers.push(u);
      });
    } else {
      const floor = cfg.floor || 1;
      const count = floor === 3 ? 1 : 2;
      const base = floor === 3 ? [0, 3.2] : floor === 2 ? [0, 4.0] : [0, 4.6];
      for (let i = 0; i < count; i += 1) {
        const d = AI_DUNGEON_DEFS[(floor * 2 + i) % AI_DUNGEON_DEFS.length];
        const model = makeSpriteActor({ sprite: d.sprite, height: 2.35, tint: d.tint, shadowR: 0.64, role: d.role, name: d.name, ai: true, seed: 5200 + floor * 10 + i });
        if (model && model.isActor3D) model.group.scale.setScalar(ACTOR_SCALE_ALL); // 던전 AI 모험가도 영웅과 같은 1.1배 체격
        const u = {
          id: 'ai-d' + floor + '-' + i, kind: 'dungeon', floor, name: d.name, role: d.role, persona: d.persona, model,
          x: clamp(base[0] + (i === 0 ? -2.4 : 2.4), -cfg.bounds.x + 1.2, cfg.bounds.x - 1.2), z: base[1] + (i === 0 ? 0.4 : -0.6),
          wp: [], wpi: 0, speed: 5.2, walk: vr() * 6, pause: vr(), bubbleCd: 2 + i, greetCd: 0, flash: 0, alive: true,
          greeted: false, atkCd: 0.6 + i * 0.4, combatCd: 4 + i * 2, atk: 11 + floor * 2, range: d.sprite.startsWith('ranger') ? 7.5 : d.sprite.startsWith('mage') ? 7.0 : 2.4, byeDone: false,
        };
        model.group.position.set(u.x, 0, u.z);
        actorRoot.add(model.group);
        aiUsers.push(u);
      }
    }
  }
  function pickAiNextWaypoint(u) {
    if (u.kind === 'town') {
      // 시설 앞 — 대장간·연금술사·상인·게시판·모닥불·용병 길드·포탈·광장 주변을 골고루 방문
      const stops = [[-8.6, -2.8], [9.6, 6.6], [-11.6, 8.8], [-2.6, 7.4], [-16.6, -4.6], [-3.4, -8.6], [4.4, 2.2], [-8.6, 0.8], [12.8, 11.0], [-15.6, 10.6]];
      u.facSeq = (u.facSeq + 2 + Math.floor(vr() * 3)) % stops.length;
      const p = stops[u.facSeq];
      u.wp = [{ x: p[0], z: p[1] }];
      u.wpi = 0;
    } else {
      const pts = cfg.isBoss ? [[-4, 1.5], [4, 1.5], [-2, 5.5], [2, 5.5]] : [[-3.5, -1.5], [3.5, -1.5], [-4.5, 2.5], [4.5, 2.5], [0, -3]];
      u.wp = [{ x: pts[Math.floor(vr() * pts.length)][0], z: pts[Math.floor(vr() * pts.length)][1] }];
      u.wpi = 0;
    }
  }
  function showAiBubble(u, text, ttl = 3.4) {
    if (!fxEl || !text) return;
    // v4.8.3 (?v=79) — 마을 말풍선 겹침 정리: 한 번에 1개만 · 플레이어 근처(7.5m) NPC만(시설 라벨 가림 방지)
    if (cfg && cfg.isVillage) {
      if (aiBubbles.length >= 1 && !aiBubbles.some((b) => b.uid === u.id)) return;
      if (Math.hypot((u.x || 0) - playerObj.x, (u.z || 0) - playerObj.z) > 7.5) return;
    }
    let bub = aiBubbles.find((b) => b.uid === u.id);
    if (bub) { bub.el.textContent = text; bub.t = 0; bub.ttl = ttl; return; }
    const el = document.createElement('div');
    el.className = 'dg-ai-bubble';
    el.style.opacity = '0'; // Batch 5 — 첫 프레임 투영 전 깜빡임/HUD 침범 방지(다음 updateAiUsers 가 안전 영역 판정 후 표시)
    el.textContent = text;
    fxEl.appendChild(el);
    aiBubbles.push({ el, uid: u.id, x: u.x, z: u.z, y: 2.9, t: 0, ttl });
  }
  function aiLine(pool) { return pool[Math.floor(vr() * pool.length) % pool.length]; }
  function aiBanter(u, event, fallbackLine) {
    showAiBubble(u, u.name + ': ' + fallbackLine);
    if (opts.onAiBanter) { try { opts.onAiBanter(event, { who: u.name, persona: u.persona, fallbackLine: u.name + ': ' + fallbackLine, seed: u.id, userId: u.id }); } catch (e) { /* */ } }
  }
  function updateAiUsers(dt) {
    if (!aiUsers.length) return;
    for (const u of aiUsers) {
      if (u.alive === false) continue;
      if (u.flash > 0) u.flash -= animStep;
      if (u.bubbleCd > 0) u.bubbleCd -= dt;
      if (u.greetCd > 0) u.greetCd -= dt;
      if (u.combatCd > 0) u.combatCd -= dt;
      const model = u.model;
      if (u.kind === 'town') {
        if (u.pause > 0) { u.pause -= dt; }
        else {
          const wp = u.wp[u.wpi];
          if (wp) {
            const dx = wp.x - u.x, dz = wp.z - u.z, d = Math.hypot(dx, dz);
            if (d < 0.28) { u.pause = 1.2 + vr() * 2.4; pickAiNextWaypoint(u); }
            else {
              u.x += (dx / d) * u.speed * dt; u.z += (dz / d) * u.speed * dt;
              u.walk += animStep * 7.2;
              clampToArena(u, 0.45);
              model.group.position.set(u.x, 0, u.z);
              model.group.rotation.y = Math.atan2(dx, dz);
            }
          }
          const moving = u.pause <= 0 && !!(u.wp[u.wpi]) && Math.hypot(u.wp[u.wpi].x - u.x, u.wp[u.wpi].z - u.z) >= 0.28;
          if (model.rig) {
            const wp2 = u.wp[u.wpi];
            let vx = 0, vz = 0;
            if (moving && wp2) { const dx2 = wp2.x - u.x, dz2 = wp2.z - u.z, d2 = Math.hypot(dx2, dz2) || 1; vx = (dx2 / d2) * u.speed; vz = (dz2 / d2) * u.speed; }
            model.time = animTime;
            model.rig.feed(vx, vz, animStep, animTime);
          } else {
            model.body.position.y = moving ? Math.abs(Math.sin(u.walk)) * 0.15 : 0.012 + Math.abs(Math.sin(animTime * 1.9 + u.model.phase)) * 0.035;
            model.body.scale.set(1, moving ? 1 + Math.sin(u.walk * 2) * 0.055 : 1 + Math.sin(animTime * 2.1 + u.model.phase) * 0.028, 1);
            model.poseRoll = moving ? Math.sin(u.walk) * 0.08 : Math.sin(animTime * 1.4 + u.model.phase) * 0.016;
            model.poseLean = moving ? -0.05 : 0;
          }
        }
        const nearP = Math.hypot(u.x - playerObj.x, u.z - playerObj.z);
        if (nearP < 3.2 && u.greetCd <= 0) {
          u.greetCd = 15;
          aiBanter(u, 'ai_user_greet', aiLine(AI_TOWN_LINES));
        } else if (u.bubbleCd <= 0) {
          u.bubbleCd = 6 + vr() * 5;
          aiBanter(u, 'ai_user_town', aiLine(AI_TOWN_LINES));
        }
        continue;
      }
      // 던전 AI 모험가 — 인사 후 함께 싸운다
      if (!u.greeted && Math.hypot(u.x - playerObj.x, u.z - playerObj.z) < 5.0) {
        u.greeted = true;
        aiBanter(u, 'ai_user_greet', aiLine(AI_DUNGEON_LINES.greet));
      }
      let target = null, td = Infinity;
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - u.x, en.z - u.z);
        if (d < td) { td = d; target = en; }
      }
      if (target) {
        const dx = target.x - u.x, dz = target.z - u.z, d = td || 0.001;
        model.group.rotation.y = Math.atan2(dx, dz);
        if (d > u.range) {
          const sp = u.speed * (d > 3.5 ? 1 : 0.55);
          u.x += (dx / d) * sp * dt; u.z += (dz / d) * sp * dt;
          u.walk += animStep * 8.2;
          clampToArena(u, 0.45);
          model.body.position.y = Math.abs(Math.sin(u.walk)) * 0.15;
          model.body.scale.set(1, 1 + Math.sin(u.walk * 2) * 0.055, 1);
          model.poseRoll = Math.sin(u.walk) * 0.08; model.poseLean = -0.05;
        } else {
          model.body.position.y = 0.012 + Math.abs(Math.sin(animTime * 2.0 + model.phase)) * 0.035;
          model.body.scale.set(1, 1 + Math.sin(animTime * 2.1 + model.phase) * 0.028, 1);
          model.poseRoll = Math.sin(animTime * 1.4 + model.phase) * 0.016; model.poseLean = 0;
          u.atkCd -= dt;
          if (u.atkCd <= 0) {
            u.atkCd = 1.35 + vr() * 0.35;
            // 원거리/근접 연출 + 피해(플레이어 처치 경로와 동일한 damageEnemy → 전리품·경험치 그대로)
            if (u.range > 3) {
              const ang = Math.atan2(dx, dz);
              const m = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.7, 5), new THREE.MeshBasicMaterial({ color: 0xa8f07a }));
              m.rotation.x = Math.PI / 2; m.position.set(u.x + Math.sin(ang) * 0.5, 1.4, u.z + Math.cos(ang) * 0.5); m.rotation.y = ang; fxRoot.add(m);
              const shot = { mesh: m, p: { x: u.x, y: 1.4, z: u.z, vx: Math.sin(ang) * 20, vy: 0, vz: Math.cos(ang) * 20, bounces: 0 }, t: 0, ttl: 0.5 };
              arrows.push(shot);
              tickQueue.push({ at: time + 0.14, fn: () => { if (target.alive) damageEnemy(target, 0.55, { source: 'ai_user', atkOverride: u.atk }); } });
            } else {
              tickQueue.push({ at: time + 0.12, fn: () => { if (target.alive) { Physics.applyKnockback(target, dx / d, dz / d, 1.6); damageEnemy(target, 0.6, { source: 'ai_user', atkOverride: u.atk }); burst(target.x, 1.2, target.z, 4, 0xffd27a, { size: 0.16, speed: 2.4, ttl: 0.25 }); } } });
            }
          }
        }
        if (u.combatCd <= 0) { u.combatCd = 5 + vr() * 4; aiBanter(u, 'ai_user_combat', aiLine(AI_DUNGEON_LINES.combat)); }
      } else {
        // 적이 없으면 플레이어 주변을 서성인다
        const ox = u.id.endsWith('0') ? -2.6 : 2.6;
        const gx = playerObj.x + ox, gz = playerObj.z + 1.6;
        const dx = gx - u.x, dz = gz - u.z, d = Math.hypot(dx, dz);
        if (d > 1.4) { u.x += (dx / d) * u.speed * 0.35 * dt; u.z += (dz / d) * u.speed * 0.35 * dt; u.walk += dt * 6; model.group.rotation.y = Math.atan2(dx, dz); clampToArena(u, 0.45); }
        model.body.position.y = Math.abs(Math.sin(u.walk)) * 0.1;
        if (u.floorClearedBye !== (lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun && lastState.rpg.dungeon.activeRun.floorCleared)) {
          const fl = !!(lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun && lastState.rpg.dungeon.activeRun.floorCleared);
          u.floorClearedBye = fl;
          if (fl && !u.byeDone) { u.byeDone = true; aiBanter(u, 'ai_user_leave', aiLine(AI_DUNGEON_LINES.leave)); }
        }
      }
      model.group.position.set(u.x, 0, u.z);
    }
    // 말풍선 투영·수명
    for (let i = aiBubbles.length - 1; i >= 0; i -= 1) {
      const b = aiBubbles[i]; b.t += dt;
      const u = aiUsers.find((x) => x.id === b.uid);
      if (u) { b.x = u.x; b.z = u.z; }
      if (b.t >= b.ttl) { clearNode(b.el); aiBubbles.splice(i, 1); continue; }
      const sc = projectToScreen(b.x, b.y, b.z);
      b.el.style.transform = `translate(-50%,-100%) translate(${sc.x.toFixed(1)}px, ${sc.y.toFixed(1)}px)`;
      // Batch 5 — 좌상단 영웅 HUD(초상화·HP/MP) · 우상단 미니맵 · 상단 바 · 좌하단 조이스틱 safe-zone 안이면 말풍선을 숨긴다.
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
      const compact = vw <= 960 || vh <= 560;
      const bubbleH = 40, bubbleW = compact ? 140 : 190;
      const bx0 = sc.x - bubbleW * 0.5, bx1 = sc.x + bubbleW * 0.5, by0 = sc.y - bubbleH, by1 = sc.y;
      const hitsLeftHud = compact ? (bx0 < 224 && by0 < 128) : (bx0 < 190 && by0 < 150);
      const hitsMinimap = compact ? (bx1 > vw - 76 && by0 < 100) : (bx1 > vw - 136 && by0 < 170);
      const hitsTopBar = by0 < (compact ? 30 : 38);
      const hitsQuestChip = compact && bx1 > vw * 0.5 - 120 && bx0 < vw * 0.5 + 120 && by0 < 62;
      const hitsJoy = compact && bx0 < 140 && by1 > vh - 136;
      // v4.8.3 (?v=79) — 튜토리얼 카드·ACT I 칩·시설 라벨과 겹치는 말풍선은 숨김(라벨 가림 방지)
      let hitsPanel = false;
      try {
        const pids = ['dgTut', 'a1v48Chip', 'dgVillageAct'];
        for (let pi = 0; pi < pids.length && !hitsPanel; pi++) {
          const pe = document.getElementById(pids[pi]);
          if (!pe || pe.hidden) continue;
          const pr = pe.getBoundingClientRect();
          if (pr.width > 2 && pr.height > 2 && bx1 > pr.left - 4 && bx0 < pr.right + 4 && by1 > pr.top - 4 && by0 < pr.bottom + 4) hitsPanel = true;
        }
        if (!hitsPanel) {
          const vls = document.querySelectorAll('.dg-vlabel');
          for (let vi = 0; vi < vls.length; vi++) {
            const vr2 = vls[vi].getBoundingClientRect();
            if (vr2.width > 2 && bx1 > vr2.left - 4 && bx0 < vr2.right + 4 && by1 > vr2.top - 4 && by0 < vr2.bottom + 4) { hitsPanel = true; break; }
          }
        }
      } catch (e) { /* noop */ }
      const hiddenByHud = hitsLeftHud || hitsMinimap || hitsTopBar || hitsQuestChip || hitsJoy || hitsPanel;
      b.el.style.opacity = (sc.visible && !hiddenByHud) ? String(b.t < 0.2 ? b.t / 0.2 : (b.t > b.ttl - 0.5 ? Math.max(0, (b.ttl - b.t) / 0.5) : 1)) : '0';
    }
  }

  /* ── 런타임 상태 ─────────────────────────────────────── */
  let active = false, raf = 0, lastT = 0, time = 0, presentationTime = 0, frames = 0, renders = 0;
  let lastState = null;
  let currentRunId = null, currentFloor = 0, frozen = true, died = false;
  // ?v=89 — 오버레이 일시정지(uiPaused) · 컷신/브리지 강제 정지(forcedFrozen) · 입장 유예 게이트(entryGate)
  let uiPaused = false, forcedFrozen = false, lastPlayerAttackT = -99, entryGate = null;
  function applyFrozenFromFlags() {
    const run = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null;
    frozen = resolveEngineFrozen({ uiPaused, forced: forcedFrozen, died, victory: !!(run && run.victory), defeated: !!(run && run.defeated) });
    // ?v=93 — 보스방 유예 중 엔진이 동결(기존 1막 컷신/모달)됐으면 v93 레터박스는 양보한다(중복 금지).
    if (frozen && V93.entry && V93.entry.bossPending) V93.entry.bossPending.covered = true;
    return frozen;
  }
  let rt = null, stats = null, statsKey = '';
  let playerObj = { x: 0, z: 8, vx: 0, vz: 0, faceX: 0, faceZ: -1, walk: 0, invuln: 0, anim: { atk: 0, whirl: 0, smash: 0, dash: 0, roar: 0, hurt: 0 }, moveSlow: createMoveSlow() };
  let dash = null;
  // POE2식 긴급 구르기 회피 — 무적 프레임 + 쿨다운
  let roll = null;
  let dodgeReadyAt = 0;
  const DODGE_CD = 1.5, DODGE_DIST = 5.2, DODGE_DUR = 0.3;
  function dodge() {
    if (!rt || frozen || died) return false;
    if (time < dodgeReadyAt) return false;
    const inp = inputVec();
    let dx, dz;
    if (inp.mag > 0.15) { dx = inp.x / inp.mag; dz = inp.z / inp.mag; }
    else { const f = faceDir(); dx = f.x; dz = f.z; }
    roll = { t: 0, dx, dz };
    playerObj.invuln = Math.max(playerObj.invuln || 0, time + 0.44);
    dodgeReadyAt = time + DODGE_CD;
    setFacing(dx, dz);
    clickTarget = null; moveTarget = null; navTarget = null;
    spawnRing(playerObj.x, playerObj.z, 1.0, 0xd8d0c0, 0.28);
    burst(playerObj.x, 0.4, playerObj.z, 8, 0xb8b0a0, { size: 0.22, speed: 3, ttl: 0.35, grav: 0.4 });
    if (V48.afterimage) { try { const yaw = Math.atan2(dx, dz); for (let k = 0; k < 4; k += 1) V48.afterimage.push({ x: playerObj.x - dx * (0.35 + k * 0.32), y: 0, z: playerObj.z - dz * (0.35 + k * 0.32), yaw: yaw, scale: 0.98, tint: k === 3 ? 'dodge' : 'dash', life: 0.3, opacity: 0.6 }); } catch (e) { /* noop */ } }
    v48Sfx('footstep', playerObj.x, playerObj.z, 0.55);
    onSfx('charge');
    return true;
  }
  const tickQueue = []; // [{ at, fn }]
  const enemies = [];
  let enemySeq = 0;
  const allies = []; // 레이드 파티 AI — 리아 · 코르반
  const allyShots = []; // 리아의 은신 단검 투척체
  const projectiles = [];
  const telegraphs = [];
  const particles = []; // { mesh, vx,vy,vz, t, ttl, spin }
  const floats = []; // DOM floating numbers { el, pos, t, ttl, init }
  const dropObjs = new Map(); // dropId -> { group, beam, labelEl, x, z, t, grade, itemId }
  const pendingKillPos = new Map(); // killId -> { x, z }
  let boss = null; // enemy ref
  let lastHitTarget = null, lastHitT = -99;
  let camTarget = new THREE.Vector3(0, 0, 8);
  let camPos = new THREE.Vector3(0, 15.5, 20);
  let shake = 0;
  let hudTimer = 0;
  let victoryFxDone = false;
  // Batch 3 — 시련 경과 시간 계측(전투 직접 기록) · 합동 콤보 이벤트 시퀀스
  // Batch 4 — 시련 180초 타임어택 계측: 프레임 상한(0.05s)·시간 배율과 무관한 실경과 타이머.
  // 프리즈(승리/패배·일시정지)·탭 백그라운드·로딩(층 전환)을 제외한 실제 경과 초를 누적한다.
  const telemetry = { baseTime: 0, runId: null, realAccum: 0, active: false };
  let comboSeq = 0;

  /* ── v4.8.3 (?v=79) 카메라 시점 상태 — 빈 화면 드래그 회전(360°) · 피치 클램프 · 핀치/휠 줌 ── */
  const CAM_YAW0 = Math.atan2(0.68, 1);   // 기본 쿼터뷰 카메라 방위(≈34.2°)
  // v91 — 쿼터뷰 줌 아웃으로 표준 거리가 멀어져(던전 23m) 3단계 광각·모바일 여유까지 수용하도록 상한을 30 → 36m 로 넓힌다.
  const CAM_ZOOM_MIN = 9.0, CAM_ZOOM_MAX = 36.0;
  const camView = { yaw: 0, pitch: 0, distM: 1.0, yawVel: 0, pitchVel: 0, smYaw: 0, smPitch: 0, dragging: false, outdoor: true };
  // ?v=89 — 보스방(아즈고라스) 프레이밍: 보스 생존 중에만 카메라를 뒤로 물리고 피치를 낮춘다(전신이 상단 HUD 아래로 들어오게).
  //  화면 상단 잘림 보정 수치: 기본 피치 30°→24° · 거리 22.5→28.5m · 시선 고도 2.5→4.2m · 시선을 보스 방향으로 26% 당김.
  const BOSS_FOCUS_V89 = Object.freeze({ basePitchDeg: 24, dist: 28.5, lookY: 4.2, bias: 0.26 });
  let bossCamFocus = false;
  function resetCameraView(instant) {
    camView.yaw = 0; camView.pitch = 0; camView.distM = 1.0; camView.yawVel = 0; camView.pitchVel = 0;
    if (instant !== false) { camView.smYaw = 0; camView.smPitch = 0; }
  }
  /* ── 입력 ───────────────────────────────────────────── */
  const keys = new Set();
  let joy = { x: 0, z: 0 };
  let moveTarget = null; // {x,z}
  let clickTarget = null; // enemy ref
  let attackHeld = false;
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  function inputVec() {
    let rx = 0, rz = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) rz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) rz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) rx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) rx += 1;
    rx += joy.x; rz += joy.z;
    const n = Math.hypot(rx, rz);
    if (n > 1) { rx /= n; rz /= n; }
    // v4.8.3 — 조이스틱·키보드 이동을 현재 카메라 방위 기준(화면 앞·뒤·좌·우)으로 회전
    const yaw = CAM_YAW0 + camView.smYaw;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const x = c * rx + s * rz;
    const z = -s * rx + c * rz;
    return { x, z, mag: Math.min(1, n) };
  }

  function onKeyDown(e) {
    if (!active) return;
    const code = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyF', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'KeyQ', 'KeyE', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyT'].includes(code)) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(code);
    if (frozen) return;
    // POE2식 — Space: 긴급 구르기 회피(무적 프레임) · F/좌클릭: 기본 공격
    if (code === 'Space') { dodge(); }
    else if (code === 'Digit1') cast(classList[0] ? classList[0].id : 'whirlwind');
    else if (code === 'Digit2') cast(classList[1] ? classList[1].id : 'smash');
    else if (code === 'Digit3') cast(classList[2] ? classList[2].id : 'charge');
    else if (code === 'Digit4') cast(classList[3] ? classList[3].id : 'roar');
    else if (code === 'KeyQ') cast('potion_hp');
    else if (code === 'KeyE') { if (cfg.isVillage) api.interactNearest(); else cast('potion_mp'); }
    else if (code === 'KeyF') { if (cfg.isVillage) api.interactNearest(); else if (!e.repeat) { api.setAttackHeld(true); cast('attack'); } }
    // Batch 4 — 벨트 4슬롯 물약(Z/X/C/V) · 타운 포탈(T)
    else if (code === 'KeyZ') onIntent({ type: 'GUILD_BELT_USE', hotkey: '1' });
    else if (code === 'KeyX') onIntent({ type: 'GUILD_BELT_USE', hotkey: '2' });
    else if (code === 'KeyC') onIntent({ type: 'GUILD_BELT_USE', hotkey: '3' });
    else if (code === 'KeyV') onIntent({ type: 'GUILD_BELT_USE', hotkey: '4' });
    else if (code === 'KeyT') { if (!cfg.isVillage) { const tpx = playerObj.x, tpz = playerObj.z; if (!startTownPortalFx(() => onIntent({ type: 'GUILD_TOWN_PORTAL', x: tpx, z: tpz }))) onIntent({ type: 'GUILD_TOWN_PORTAL', x: playerObj.x, z: playerObj.z }); } }
    else if (code === 'KeyB' || code === 'KeyI') onToggleInventory();
  }
  function onKeyUp(e) {
    keys.delete(e.code);
    if (e.code === 'KeyF') attackHeld = false;
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  function syncCameraAspect() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function resize() {
    const w = Math.max(1, canvas.clientWidth || 1), h = Math.max(1, canvas.clientHeight || 1);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (composer) {
      try {
        composer.setSize(w, h);
        const _dpr = renderer.getPixelRatio();
        if (fxaaPass) fxaaPass.uniforms.uResolution.value.set(1 / Math.max(1, Math.round(w * _dpr)), 1 / Math.max(1, Math.round(h * _dpr)));
        // v4.3 — 모바일은 블룸 패스 해상도를 1/2 로 낮춰 프레임버퍼 부담·iOS 깜박임을 줄인다
        if (MOBILE_TIER && bloom) { const dpr = renderer.getPixelRatio(); bloom.setSize(Math.max(1, Math.round(w * dpr * 0.5)), Math.max(1, Math.round(h * dpr * 0.5))); }
      } catch (e) { disableBloom('error'); renderer.setSize(w, h, false); }
      // v4.3c — 실제 해상도로 재생성된 합성 타깃의 FBO 완결성을 다시 확인한다(불완전하면 즉시 기본 렌더로 전환).
      try { if (composer && !basicFallback) probeComposerRT(); } catch (e) { /* */ }
    }
    // v4.8.3 — iOS LDR FXAA 파이프라인 해상도 동기화(픽셀비 1.5 기준 실제 픽셀)
    if (IS_IOS && iosFxaa && iosFxaa.active) { try { const _idpr = renderer.getPixelRatio(); iosFxaa.setSize(Math.max(1, Math.round(w * _idpr)), Math.max(1, Math.round(h * _idpr))); } catch (e) { /* noop */ } }
    syncCameraAspect();
    if (impactFx) impactFx.setViewScale(canvas.height || h || 900, camera.fov);
    if (V47.sparks) { try { const dpr = renderer.getPixelRatio(); V47.sparks.setViewport(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))); } catch (e) { /* noop */ } }
  }

  // 캔버스 탭 — 땅이면 이동, 적이면 추적·공격 (v4.8.3: 드래그·핀치와 분리해 탭이 확정된 때만 호출)
  function handleCanvasTap(e) {
    if (!active || frozen) return;
    const rect = canvas.getBoundingClientRect();
    // v4.8 — 390px 모바일 28px 확대 히트버스 터치 피킹(보스>정예>적>NPC>드롭 우선순위 + 락온·지면 추적)
    if (V48.picker) {
      try {
        const px = e.clientX - rect.left, py = e.clientY - rect.top;
        const pw = rect.width || canvas.clientWidth || 1, ph = rect.height || canvas.clientHeight || 1;
        V48.picker.setViewport(pw, ph);
        V48.picker.beginFrame(camera);
        for (const en of enemies) {
          if (!en.alive) continue;
          V48.picker.addCandidate({ id: en.id, kind: en.def.boss ? 'boss' : (en.def.elite ? 'elite' : 'enemy'), ref: en, x: en.x * WORLD_SCALE, y: (en.height || 1) * 0.5 * WORLD_SCALE, z: en.z * WORLD_SCALE, radius: (en.radius || 0.55) * WORLD_SCALE });
        }
        if (cfg && cfg.isVillage) {
          for (const n of villageNpcs) { if (n && n.group) V48.picker.addCandidate({ id: 'npc_' + (n.role || 'v'), kind: 'npc', ref: n, x: n.x * WORLD_SCALE, y: 1.0 * WORLD_SCALE, z: n.z * WORLD_SCALE, radius: 0.5 * WORLD_SCALE }); }
        }
        let dropIdx = 0;
        for (const d of dropObjs.values()) { V48.picker.addCandidate({ id: 'drop_' + (d.id || (dropIdx++)), kind: 'drop', ref: d, x: d.x * WORLD_SCALE, y: 0.5 * WORLD_SCALE, z: d.z * WORLD_SCALE, radius: 0.45 * WORLD_SCALE }); }
        const pr = V48.picker.pick(px, py);
        if (pr && pr.hit) {
          if ((pr.kind === 'boss' || pr.kind === 'elite' || pr.kind === 'enemy') && pr.ref && pr.ref.alive) { clickTarget = pr.ref; moveTarget = null; navTarget = null; return; }
          if (pr.kind === 'drop' && pr.ref && pr.ref.id) { onIntent({ type: 'DUNGEON_PICKUP', dropId: pr.ref.id }); return; }
        }
        if (pr && pr.hasGround && pr.ground) {
          clickTarget = null; navTarget = null;
          moveTarget = { x: clamp(pr.ground.x / WORLD_SCALE, -cfg.bounds.x + 0.6, cfg.bounds.x - 0.6), z: clamp(pr.ground.z / WORLD_SCALE, -cfg.bounds.z + 0.6, cfg.bounds.z - 0.6) };
          return;
        }
        return;
      } catch (err) { V48.lastErr = 'pick:' + String(err && err.message || err); }
    }
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // 적 판정
    let picked = null, best = Infinity;
    for (const en of enemies) {
      if (!en.alive) continue;
      const p = new THREE.Vector3(en.x * WORLD_SCALE, en.height * 0.5 * WORLD_SCALE, en.z * WORLD_SCALE).project(camera);
      const sx = (p.x * 0.5 + 0.5) * rect.width + rect.left, sy = (-p.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(sx - e.clientX, sy - e.clientY);
      const grab = Math.max(34, 720 / Math.max(1, camera.position.distanceTo(new THREE.Vector3(en.x * WORLD_SCALE, 1.5, en.z * WORLD_SCALE)))) * (en.def.boss ? 1.8 : en.def.elite ? 1.3 : 1);
      if (d < grab && d < best) { best = d; picked = en; }
    }
    if (picked) { clickTarget = picked; moveTarget = null; navTarget = null; return; }
    const hit = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(groundPlane, hit)) {
      clickTarget = null; navTarget = null;
      moveTarget = { x: clamp(hit.x / WORLD_SCALE, -cfg.bounds.x + 0.6, cfg.bounds.x - 0.6), z: clamp(hit.z / WORLD_SCALE, -cfg.bounds.z + 0.6, cfg.bounds.z - 0.6) };
    }
  }

  /* ── v4.8.3 (?v=79) 카메라 조작 — 빈 화면 드래그 회전 · 두 손가락 핀치/휠 줌 · 더블탭 리셋 ──
     · 왼손 조이스틱(#dgJoy)·버튼·HUD 는 각자 DOM 이벤트를 잡으므로 캔버스에는 빈 영역 터치만 들어온다.
     · 터치는 touch.identifier 로 개별 추적: 캐버스 위 첫 손가락 = 회전 / 둘 다 캔버스에서 시작한 두 손가락 쌍 = 핀치 줌.
     · 작은 떨림 데드존(터치 12px·마우스 5px) · 관성 감쇠 · 컷신(frozen) 중 잠금 · UI 영역 터치 차단. */
  const CAM_ROT_TOUCH = 0.0072, CAM_PITCH_TOUCH = 0.0046, CAM_ROT_MOUSE = 0.0056, CAM_PITCH_MOUSE = 0.0036;
  const CAM_TOUCH_DEAD = 12, CAM_MOUSE_DEAD = 5;
  const CAM_BLOCK_SEL = '.dg-topbar, .dg-tut, .dg-bossbar, .dg-targetbar, .dg-mhud, .dg-party, .dg-quest, .dg-minimap, .dg-orb, .dg-skillbar, .dg-joy, .dg-attack, .dg-dodge, .dg-vact, .dg-vlabel, .dg-rotate, .dg-belt, .dg-interact, .dg-sheet, .dg-drawer, .dg-modal, .a1v48-chip, .a1v48-banner, .a1v48-modal';
  // 피치 한계(라디안·기본 피치 기준 상대값): 야외 10~56° · 실내 22~58° · 보스방(보스 생존 중) 기본 25°
  function camPitchLimits(outdoor) { const baseDeg = outdoor ? 18 : (bossCamFocus ? BOSS_FOCUS_V89.basePitchDeg : 30); const D = Math.PI / 180; return { baseDeg: baseDeg, min: ((outdoor ? 10 : 22) - baseDeg) * D, max: ((outdoor ? 56 : 58) - baseDeg) * D }; }
  function isPointerOnUi(x, y) {
    try {
      if (typeof document === 'undefined') return false;
      const el = document.elementFromPoint(x, y);
      if (el && el !== canvas && !(el.closest && el.closest('#dungeonCanvas'))) return true;
      const nodes = document.querySelectorAll(CAM_BLOCK_SEL);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        if (!n || n.hidden) continue;
        const r = n.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
      }
    } catch (e) { /* noop */ }
    return false;
  }
  function camApplyOrbit(dYaw, dPitch, dtMove) {
    const lim = camPitchLimits(camView.outdoor !== false);
    camView.yaw += dYaw;
    camView.pitch = clamp(camView.pitch + dPitch, lim.min, lim.max);
    const inv = 1 / Math.max(0.008, dtMove);
    camView.yawVel = clamp(camView.yawVel * 0.55 + (dYaw * inv) * 0.45, -6, 6);
    camView.pitchVel = clamp(camView.pitchVel * 0.55 + (dPitch * inv) * 0.45, -4, 4);
  }
  function camApplyZoom(factor) {
    if (!(factor > 0) || !isFinite(factor)) return;
    camView.distM = clamp(camView.distM * factor, 0.24, 2.2);
  }
  function camReset(userInitiated) {
    resetCameraView(false);
    if (userInitiated && typeof onSfx === 'function') { try { onSfx('ui'); } catch (e) { /* noop */ } }
  }

  /* ── 마우스(포인터) 드래그 회전 · 휠 줌 · 더블클릭 리셋 ── */
  const mDrag = { id: null, x: 0, y: 0, sx: 0, sy: 0, moved: false, t: 0, onUi: false };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return; // 터치는 touch.identifier 기반 핸들러가 전담
    if (e.button !== undefined && e.button !== 0) return;
    const onUi = isPointerOnUi(e.clientX, e.clientY);
    mDrag.id = e.pointerId; mDrag.x = mDrag.sx = e.clientX; mDrag.y = mDrag.sy = e.clientY; mDrag.moved = false;
    mDrag.t = (typeof performance !== 'undefined' ? performance.now() : Date.now()); mDrag.onUi = onUi || frozen;
    if (mDrag.onUi) return;
    try { canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || mDrag.id !== e.pointerId || mDrag.onUi) return;
    if (!active || frozen) return;
    if (!mDrag.moved) {
      if (Math.hypot(e.clientX - mDrag.sx, e.clientY - mDrag.sy) < CAM_MOUSE_DEAD) return;
      mDrag.moved = true; camView.dragging = true;
      mDrag.x = mDrag.sx; mDrag.y = mDrag.sy;
      return;
    }
    const dx = e.clientX - mDrag.x, dy = e.clientY - mDrag.y;
    if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return;
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const dtMove = Math.max(0.008, (now - mDrag.t) / 1000);
    mDrag.t = now; mDrag.x = e.clientX; mDrag.y = e.clientY;
    camApplyOrbit(-dx * CAM_ROT_MOUSE, dy * CAM_PITCH_MOUSE, dtMove);
    e.preventDefault();
  });
  const mDragEnd = (e) => {
    if (e.pointerType === 'touch' || mDrag.id !== e.pointerId) return;
    const wasDrag = mDrag.moved, onUi = mDrag.onUi;
    mDrag.id = null; mDrag.moved = false; camView.dragging = false;
    try { canvas.releasePointerCapture && canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    if (!wasDrag && !onUi && e.type === 'pointerup') handleCanvasTap(e);
  };
  canvas.addEventListener('pointerup', mDragEnd);
  canvas.addEventListener('pointercancel', mDragEnd);
  canvas.addEventListener('wheel', (e) => {
    if (!active || frozen) return;
    if (isPointerOnUi(e.clientX, e.clientY)) return;
    e.preventDefault();
    const k = Math.exp(clamp(e.deltaY, -240, 240) * 0.0016);
    camApplyZoom(k); // 휠 업(deltaY<0) → 확대(가깝게)
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => { if (!active || frozen) return; if (isPointerOnUi(e.clientX, e.clientY)) return; camReset(true); });

  /* ── 터치(멀티터치 identifier 분리) — 한 손가락 회전 · 두 손가락 핀치 줌 · 더블탭 리셋 ── */
  const camTouches = new Map(); // identifier → { x, y, sx, sy, moved, t }
  const camPinch = { active: false, dist: 0, idA: null, idB: null };
  const camTap = { lastT: 0, lastX: 0, lastY: 0 };
  canvas.addEventListener('gesturestart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  function touchTime() { return (typeof performance !== 'undefined' ? performance.now() : Date.now()); }
  canvas.addEventListener('touchstart', (e) => {
    if (e.cancelable) e.preventDefault(); // iOS 페이지 핀치 확대·스크롤 차단
    if (!active || frozen) return;
    const ch = e.changedTouches || [];
    for (let i = 0; i < ch.length; i++) {
      const t = ch[i];
      if (isPointerOnUi(t.clientX, t.clientY)) continue; // 버튼·패널·미니맵 위 터치는 회전 시작 안 함
      camTouches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, moved: false, t: touchTime() });
    }
    if (camTouches.size >= 2) {
      const ids = Array.from(camTouches.keys());
      camPinch.idA = ids[0]; camPinch.idB = ids[1];
      const a = camTouches.get(ids[0]), b = camTouches.get(ids[1]);
      camPinch.dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      camPinch.active = true; camView.dragging = false; camView.yawVel = 0; camView.pitchVel = 0;
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    if (e.cancelable) e.preventDefault();
    if (!active || frozen) { camTouches.clear(); camPinch.active = false; camView.dragging = false; return; }
    const ch = e.changedTouches || [];
    for (let i = 0; i < ch.length; i++) {
      const t = ch[i];
      const cur = camTouches.get(t.identifier);
      if (!cur) continue;
      const now = touchTime();
      if (camPinch.active) {
        cur.x = t.clientX; cur.y = t.clientY;
        const a = camTouches.get(camPinch.idA), b = camTouches.get(camPinch.idB);
        if (a && b && (t.identifier === camPinch.idA || t.identifier === camPinch.idB)) {
          const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
          const ratio = camPinch.dist / d;
          camPinch.dist = d;
          if (ratio > 0.5 && ratio < 2) camApplyZoom(clamp(ratio, 0.86, 1.16)); // 손가락 벌리면 확대(가까이)
          cur.moved = true;
        }
        continue;
      }
      const dx = t.clientX - cur.x, dy = t.clientY - cur.y;
      const tot = Math.hypot(t.clientX - cur.sx, t.clientY - cur.sy);
      if (!cur.moved) {
        if (tot < CAM_TOUCH_DEAD) continue; // 작은 손가락 떨림 무시(데드존)
        cur.moved = true; camView.dragging = true;
        cur.x = cur.sx; cur.y = cur.sy; cur.t = now;
        continue;
      }
      if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) continue;
      const dtMove = Math.max(0.008, (now - (cur.t || now)) / 1000);
      cur.t = now; cur.x = t.clientX; cur.y = t.clientY;
      camApplyOrbit(-dx * CAM_ROT_TOUCH, dy * CAM_PITCH_TOUCH, dtMove);
    }
  }, { passive: false });
  function camTouchEnd(e) {
    if (e.cancelable) e.preventDefault();
    const ch = e.changedTouches || [];
    let tapTouch = null, hadPinch = camPinch.active;
    for (let i = 0; i < ch.length; i++) {
      const t = ch[i];
      const cur = camTouches.get(t.identifier);
      if (!cur) continue;
      if (!cur.moved && !hadPinch) tapTouch = { x: t.clientX, y: t.clientY };
      camTouches.delete(t.identifier);
    }
    if (camTouches.size < 2) camPinch.active = false;
    if (camTouches.size === 1) {
      // 핀치에서 한 손가락이 떨어지면 남은 손가락으로 바로 회전 이어가기
      const rem = camTouches.values().next().value;
      rem.sx = rem.x; rem.sy = rem.y; rem.moved = false; rem.t = touchTime();
    }
    if (camTouches.size === 0) camView.dragging = false;
    if (e.type === 'touchend' && tapTouch && active && !frozen) {
      const now = touchTime();
      // 더블탭 → 기본 쿼터뷰 리셋 (두 번째 탭은 이동/공격으로 소비하지 않는다)
      if (now - camTap.lastT < 320 && Math.hypot(tapTouch.x - camTap.lastX, tapTouch.y - camTap.lastY) < 36) {
        camTap.lastT = 0; camReset(true); return;
      }
      camTap.lastT = now; camTap.lastX = tapTouch.x; camTap.lastY = tapTouch.y;
      handleCanvasTap({ clientX: tapTouch.x, clientY: tapTouch.y, pointerType: 'touch' });
    } else if (e.type === 'touchcancel' && camTouches.size === 0) {
      camView.dragging = false; camPinch.active = false;
    }
  }
  canvas.addEventListener('touchend', camTouchEnd, { passive: false });
  canvas.addEventListener('touchcancel', camTouchEnd, { passive: false });

  window.addEventListener('resize', () => { if (active) resize(); });
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
    else if (!raf) {
      lastT = performance.now();
      if (V47.clock) { try { V47.clock.resetOnVisibility(); } catch (e) { /* noop */ } }
      raf = requestAnimationFrame(frame);
    }
  });

  /* ── 유틸: 충돌·투영·파티클·숫자 ─────────────────────── */
  function clampToArena(pos, radius) {
    // Batch 3 — 경량 3D 물리(physics3d.js): 아레나 AABB 경계 + 원형 기둥/시설 장애물 밀어내기
    if (physWorld) {
      const res = Physics.resolveActorWorld({ x: pos.x, z: pos.z, radius }, physWorld, radius);
      pos.x = res.x; pos.z = res.z;
      return;
    }
    pos.x = clamp(pos.x, -cfg.bounds.x + radius + 0.3, cfg.bounds.x - radius - 0.3);
    pos.z = clamp(pos.z, -cfg.bounds.z + radius + 0.3, cfg.bounds.z - radius - 0.3);
    for (const ob of obstacles) {
      const dx = pos.x - ob.x, dz = pos.z - ob.z;
      const d = Math.hypot(dx, dz), min = ob.r + radius;
      if (d < min && d > 0.0001) { pos.x = ob.x + (dx / d) * min; pos.z = ob.z + (dz / d) * min; }
    }
  }
  function projectToScreen(x, y, z) {
    const v = new THREE.Vector3(x * WORLD_SCALE, y * WORLD_SCALE, z * WORLD_SCALE).project(camera);
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z > -1 && v.z < 1 };
  }
  function clearNode(el) { if (el && el.parentNode) el.parentNode.removeChild(el); }

  function floatText(x, y, z, text, cls = '') {
    if (!fxEl) return;
    const el = document.createElement('div');
    el.className = 'dg-float ' + cls;
    el.textContent = text;
    fxEl.appendChild(el);
    floats.push({ el, pos: new THREE.Vector3(x + vrange(-0.35, 0.35), y, z + vrange(-0.2, 0.2)), t: 0, ttl: cls.includes('crit') ? 1.15 : 0.85 });
    if (floats.length > 60) { const f = floats.shift(); clearNode(f.el); }
  }

  const particlePool = [];
  function spawnParticle(x, y, z, color, size = 0.2, speed = 4, ttl = 0.5, opts2 = {}) {
    let p = null;
    if (particlePool.length) p = particlePool.pop();
    if (!p) {
      const mat = new THREE.SpriteMaterial({ map: opts2.tex || TEX.glowWarm, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      p = new THREE.Sprite(mat);
      fxRoot.add(p);
    }
    p.visible = true;
    p.material.map = opts2.tex || TEX.glowWarm;
    p.material.color.setHex(color);
    p.material.opacity = 1;
    p.position.set(x, y, z);
    p.scale.setScalar(size);
    const a = opts2.angle != null ? opts2.angle : vr() * Math.PI * 2;
    const el = opts2.elev != null ? opts2.elev : vrange(0.2, 1);
    const sp = speed * vrange(0.4, 1.1);
    particles.push({ mesh: p, vx: Math.cos(a) * sp, vy: el * sp * (opts2.up != null ? opts2.up : 0.8), vz: Math.sin(a) * sp, t: 0, ttl, size, grav: opts2.grav != null ? opts2.grav : 6 });
  }
  function burst(x, y, z, n, color, { size = 0.26, speed = 5, ttl = 0.45, tex, grav = 6 } = {}) {
    const count = reduced ? Math.ceil(n * 0.5) : n;
    for (let i = 0; i < count; i++) spawnParticle(x, y, z, color, size * vrange(0.7, 1.3), speed, ttl * vrange(0.7, 1.2), { tex, grav });
    // Batch 4 — GPU 히트 버스트 셰이더 파티클(같은 위치·수 색상)
    gpuHitBurst(x, y, z, Math.min(14, Math.max(4, Math.round(n * 0.8))), color);
  }
  function fireBurst(x, z, scale = 1) {
    burst(x, 0.7, z, 16, 0xff8a2a, { size: 0.36 * scale, speed: 4.2 * scale, ttl: 0.65, tex: TEX.flame, grav: 2 });
    burst(x, 0.4, z, 9, 0xffd27a, { size: 0.17 * scale, speed: 5.4 * scale, ttl: 0.42, tex: TEX.glowWarm, grav: 4 });
    spawnRing(x, z, 1.6 * scale, 0xff7a2a, 0.4);
  }

  // 바닥 링 이펙트
  const ringPool = [];
  function spawnRing(x, z, radius, color, ttl = 0.4, y = 0.06, thickness = 1) {
    let r = ringPool.pop();
    if (!r) {
      const mat = new THREE.MeshBasicMaterial({ map: TEX.ring, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      r = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      r.rotation.x = -Math.PI / 2;
      fxRoot.add(r);
    }
    // v4.7 — 풀에서 꺼낸 링은 회전·위치·스케일·불투명도를 항상 초기화해 잔상 없이 새로 시작
    r.visible = true;
    r.rotation.set(-Math.PI / 2, 0, 0);
    r.material.color.setHex(color);
    r.material.opacity = 0.72;
    r.position.set(x, y, z);
    r.scale.setScalar(radius);
    particles.push({ ring: true, mesh: r, t: 0, ttl, from: radius * 0.45, to: radius * 1.25, thick: thickness });
  }

  /* ── 파티클/링 업데이트 ─────────────────────────────── */
  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt;
      const k = p.t / p.ttl;
      if (k >= 1) {
        // v4.7 — 바닥 링 잔상 제거: 풀 반환 시 확실히 숨김·불투명도 0·화면 밖으로 치우침
        p.mesh.visible = false;
        if (p.mesh.material) p.mesh.material.opacity = 0;
        if (p.ring) { p.mesh.position.set(0, -50, 0); p.mesh.scale.setScalar(0.001); ringPool.push(p.mesh); } else particlePool.push(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      if (p.ring) {
        const s = lerp(p.from, p.to, k);
        p.mesh.scale.setScalar(s);
        p.mesh.material.opacity = (1 - k) * 0.9;
      } else {
        p.vy -= p.grav * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        if (p.mesh.position.y < 0.05) { p.mesh.position.y = 0.05; p.vy *= -0.3; }
        p.mesh.material.opacity = Math.max(0, 1 - k * 1.15);
        p.mesh.scale.setScalar(p.size * (0.7 + 0.5 * (1 - k)));
      }
    }
  }

  /* ── 레이드 파티 AI — 리아(원거리·지원) · 코르반(전위 탱커) ─────── */
  let allyRosterSig = '';
  function allyRosterSigOf(state) {
    if (!state) return '';
    return Rules.activeExtraAllies(state).map((e) => e.id).join(',');
  }
  /** 동료 명부가 바뀌면(합류/용병 편성) 기존 모델을 지우고 다시 소환한다. */
  function refreshAllies(state) {
    const sig = allyRosterSigOf(state);
    if (sig === allyRosterSig) return;
    allyRosterSig = sig;
    for (const a of allies) { if (a.model && a.model.dispose) a.model.dispose(); else if (a.model && a.model.group && a.model.group.parent) a.model.group.parent.remove(a.model.group); }
    allies.length = 0;
    spawnAllies(state);
  }
  function spawnAllies(state) {
    const mk = (id, builder, st, extraSpec) => {
      const model = builder(extraSpec);
      const def = Rules.ALLY_DEFS[id] || null;
      const spec = extraSpec || { id, kind: id === 'lia' ? 'bolt' : 'hammer', color: def ? def.color : 0xffffff };
      if (extraSpec) tintAllyModel(model, id, spec.color);
      const a = {
        id, def: def || { id, name: spec.name, keepDist: spec.keepDist, range: spec.range, atkCd: spec.atkCd, mult: spec.mult, moveSpeed: spec.moveSpeed },
        name: extraSpec ? spec.name : def.name, spec, model, height: model.height, stats: st, hp: st.maxHp, maxHp: st.maxHp,
        x: playerObj.x + (id === 'lia' ? -1.9 : id === 'korban' ? 1.9 : (vr() < 0.5 ? -1.4 : 1.4)), z: playerObj.z + 0.7, alive: true, downT: 0,
        cd: 0.7 + vr() * 0.5, walk: vr() * 5, flash: 0, block: 0, healCd: 2 + vr() * 2, callCd: 6, ai: 'follow',
      };
      model.group.position.set(a.x, 0, a.z);
      model.group.scale.setScalar(ACTOR_SCALE_ALL); // v4.7.1 — 마을·던전 공통 자연 체격(1.1배)
      actorRoot.add(model.group);
      allies.push(a);
    };
    // 2026-12-20 밸런스 개편 — 아셀 솔로 출발: 편성한 스토리 동료·용병(최대 2명)만 소환하고,
    // 기본 동료(리아·코르반)는 3층 보스 레이드에서 빈 자리에 한해 Rules.activeExtraAllies 가 함께 넣어 준다.
    if (state) {
      for (const ex of Rules.activeExtraAllies(state)) {
        const st = { maxHp: ex.maxHp, atk: ex.atk, def: ex.def };
        const b = (ex.id === 'korban' || ex.kind === 'spear') ? buildKorban : buildLia;
        mk(ex.id, b, st, ex);
      }
    }
  }

  /** 용병·스토리 동료 모델 구분 — 2D 스프라이트 텍스처(직업·성별)와 틴트로 개성을 준다. 3D 모델은 생성 시 직업별로 이미 구분됨. */
  function tintAllyModel(model, id) {
    if (!model || model.isActor3D) return;
    const pair = ALLY_SPRITE[id];
    if (pair && model.setSprite) model.setSprite(pair[0], pair[1]);
  }

  const allyById = (id) => allies.find((a) => a.id === id) || null;

  function damageAlly(ally, raw) {
    if (!ally || !ally.alive || frozen) return;
    let dmg = Math.max(1, raw - ally.stats.def * 0.45);
    if (ally.block > 0) dmg = Math.max(1, Math.round(dmg * 0.4)); // 코르반 방패 막기 — 피해 60% 경감
    dmg = Math.round(dmg);
    ally.hp = Math.max(0, ally.hp - dmg);
    ally.flash = 0.15;
    floatText(ally.x, ally.height * 0.95, ally.z, (ally.block > 0 ? '막음 -' : '-') + dmg, 'ally-hurt');
    if (ally.hp <= 0) {
      ally.alive = false; ally.downT = 8; ally.ai = 'down';
      floatText(ally.x, ally.height + 0.3, ally.z, ally.name + ' 쓰러짐', 'warn');
      burst(ally.x, 1.0, ally.z, 12, 0xff6a4a, { size: 0.24, speed: 3, ttl: 0.5 });
    }
  }

  /** 가장 위협적인 적 — 보스 > 정예 > 남은 체력이 많은 적. */
  function pickThreat(x, z) {
    let best = null, score = -Infinity;
    for (const en of enemies) {
      // ?v=89 — 아군(리아·코르반)은 이미 깨어난(en.aggro) 적만 교전한다. 아직 잠든 적에게 먼저 달려가 깨우지 않는다.
      if (!en.alive || !en.aggro) continue;
      const d = Math.hypot(en.x - x, en.z - z);
      const s = (en.def.boss ? 100 : en.def.elite ? 30 : 0) + en.hp * 0.1 - d * 0.6;
      if (s > score) { score = s; best = en; }
    }
    return best;
  }

  /** 알림 대사 — 화면에 잠깐 띄우는 파티 콜아웃(순수 연출). */
  function callout(who, text, cls = '') {
    if (!fxEl) return;
    const el = document.createElement('div');
    el.className = 'dg-callout ' + cls;
    el.textContent = (who ? who + ': ' : '') + text;
    fxEl.appendChild(el);
    floats.push({ el, pos: new THREE.Vector3(playerObj.x, 2.9, playerObj.z), t: 0, ttl: 1.7, callout: true });
  }

  /** Batch 3 #89 합동 콤보 — 아군 스킬 시전 시 플레이어 최근 스킬 태그와 교차 판정(같은 eventId 1회, fsm이 멱등·쿨다운 관리). */
  function attemptPartyCombo(ally, spec) {
    if (!lastState || frozen || !rt) return;
    const skA = playerObj.lastSkill || (classList[1] ? { id: classList[1].id, tags: classList[1].tags || [] } : { id: 'attack', tags: ['attack'] });
    const kindTags = { fire: ['fire'], holy: ['holy'], spear: ['pierce'], arrow: ['pierce'], bolt: ['shadow'], hammer: ['stun'], ai: ['attack'] }[spec.kind] || ['attack'];
    const baseDamage = Math.max(6, Math.round((rt.stats ? rt.stats.atk : 14) * 0.8));
    comboSeq += 1;
    onIntent({ type: 'GUILD_TACTICS_COMBO', eventId: 'combo-' + (currentRunId || 'run') + '-' + comboSeq + '-' + Math.floor(time * 10), skillA: { id: skA.id, tags: skA.tags }, skillB: { id: 'ally_' + (spec.id || spec.kind || 'x'), tags: kindTags }, baseDamage, turn: Math.floor(time) });
  }
  /** fsm GUILD_COMBO_RESULT 이펙트 → 실제 추가 피해·연출(엔진 측 적용). */
  function applyComboBonus(e) {
    const dmg = Math.max(1, Math.round(Number(e && e.bonusDamage) || 0));
    let en = lastHitTarget && lastHitTarget.alive ? lastHitTarget : null;
    if (!en) {
      let best = 6.5;
      for (const cand of enemies) {
        if (!cand.alive) continue;
        const d = Math.hypot(cand.x - playerObj.x, cand.z - playerObj.z);
        if (d < best) { best = d; en = cand; }
      }
    }
    if (!en) return false;
    en.hp = Math.max(0, en.hp - dmg);
    en.flash = 0.18;
    floatText(en.x, en.height * 0.95 + 0.5, en.z, (e.comboName || '합동 콤보') + ' +' + dmg, 'crit');
    burst(en.x, 1.2, en.z, 16, 0xffd27a, { size: 0.3, speed: 5.5, ttl: 0.45, tex: TEX.flame });
    spawnRing(en.x, en.z, 2.0, 0xffb04a, 0.35);
    spawnGroundCrack(en.x, en.z, 0xffb04a, 1.15);
    flashLight(en.x, 1.6, en.z, 5, 14, 0xffa040);
    onSfx('crit');
    if (en.hp <= 0) killEnemy(en);
    return true;
  }

  function updateAllies(dt) {
    for (const a of allies) {
      const model = a.model;
      if (!a.alive) {
        a.downT -= dt;
        model.group.rotation.x = lerp(model.group.rotation.x, -Math.PI * 0.45, Math.min(1, dt * 6));
        if (a.downT <= 0 && !frozen) {
          a.alive = true; a.hp = Math.round(a.maxHp * 0.5); a.ai = 'follow';
          a.x = clamp(playerObj.x + vrange(-1.5, 1.5), -cfg.bounds.x + 1, cfg.bounds.x - 1);
          a.z = clamp(playerObj.z + 1.2, -cfg.bounds.z + 1, cfg.bounds.z - 1);
          model.group.rotation.x = 0;
          spawnRing(a.x, a.z, 1.2, 0x9fd8ff, 0.4);
          floatText(a.x, a.height + 0.2, a.z, a.name + ' 복귀', 'buff');
        }
        continue;
      }
      if (a.flash > 0) a.flash -= animStep;
      if (a.block > 0) a.block -= dt;
      if (a.healCd > 0) a.healCd -= dt;
      if (a.callCd > 0) a.callCd -= dt;
      const def = a.def;
      let mx = 0, mz = 0, moving = false, target = null;

      /* ── 코르반: 전위 탱커 — 위협적인 적에게 전진·도발, 예고 장판 회피/방패 막기 ── */
      if (a.id === 'korban') {
        // 예고 장판 안에 있으면 탈출 기동, 시간이 촉박하면 방패 막기
        let insideTg = null;
        for (const tg of telegraphs) {
          if (tg.kind === 'circle' && tg.t < tg.dur) {
            const d = Math.hypot(a.x - tg.x, a.z - tg.z);
            if (d < tg.radius + 0.55) { insideTg = tg; break; }
          }
        }
        if (insideTg) {
          const remain = insideTg.dur - insideTg.t;
          const dx = a.x - insideTg.x, dz = a.z - insideTg.z, d = Math.hypot(dx, dz) || 0.01;
          if (remain > 0.38) {
            a.ai = 'dodge';
            mx = dx / d; mz = dz / d; moving = true; // 장판 밖으로 회피 스텝
          } else {
            a.ai = 'block';
            if (a.block < 0.2) a.block = 0.5;
            model.armL.rotation.x = lerp(model.armL.rotation.x, -1.25, Math.min(1, dt * 16));
          }
        } else if (a.ai === 'dodge' || a.ai === 'block') a.ai = 'chase';
        if (!moving) {
          target = pickThreat(a.x, a.z);
          if (target) {
            const dx = target.x - a.x, dz = target.z - a.z;
            const dist = Math.hypot(dx, dz) || 0.001;
            model.group.rotation.y = Math.atan2(dx, dz);
            const reach = def.keepDist + target.radius;
            if (dist > reach) { mx = dx / dist; mz = dz / dist; moving = true; if (a.ai !== 'block') a.ai = 'chase'; }
            a.cd -= dt;
            if (dist <= def.range + target.radius + 0.5 && a.cd <= 0) {
              a.cd = def.atkCd;
              model.armR.rotation.x = -1.8;
              tickQueue.push({ at: time + 0.18, fn: () => { model.armR.rotation.x = -0.2; } });
              spawnRing(target.x, target.z, 1.15, 0xffd24a, 0.3);
              burst(target.x, 1.2, target.z, 8, 0xffd24a, { size: 0.22, speed: 3, ttl: 0.35 });
              damageEnemy(target, def.mult, { source: 'korban', atkOverride: a.stats.atk });
              // 도발 — 주변 적의 어그로를 코르반으로
              for (const en of enemies) {
                if (en.alive && !en.def.boss && Math.hypot(en.x - a.x, en.z - a.z) < 6 && vr() < 0.55) en.targetId = 'korban';
              }
              if (target.def.boss && a.callCd <= 0) { a.callCd = 10; callout('코르반', '내가 붙잡는다 — 때려!', 'tank'); }
            }
          } else {
            const ox = 1.9, oz = 0.9;
            const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
            if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          }
        }
      } else if (a.id === 'lia') {
        /* ── 리아: 원거리 딜러·지원 — 안전 거리 유지, 긴급 치유, 약점 간파 ── */
        target = pickThreat(a.x, a.z);
        // 아셀 HP 35% 이하 → 긴급 치유/보호막 지원
        const hpFrac = rt ? rt.hp / Math.max(1, rt.maxHp) : 1;
        if (rt && hpFrac <= 0.35 && a.healCd <= 0) {
          a.healCd = 14;
          const heal = Math.round(rt.maxHp * 0.22);
          rt.hp = Math.min(rt.maxHp, rt.hp + heal);
          rt.shield = Math.max(rt.shield || 0, 35); rt.shieldUntil = Math.max(rt.shieldUntil || 0, time + 4);
          a.ai = 'support';
          spawnRing(playerObj.x, playerObj.z, 1.6, 0x7fd8ff, 0.45);
          burst(playerObj.x, 1.3, playerObj.z, 14, 0x7fd8ff, { size: 0.24, speed: 2.5, ttl: 0.6, grav: -2 });
          floatText(playerObj.x, 2.6, playerObj.z, '+' + heal + ' 치유', 'heal');
          callout('리아', '버텨요! 치유와 보호막!', 'heal');
          onSfx('potion');
        }
        if (target) {
          const dx = target.x - a.x, dz = target.z - a.z;
          const dist = Math.hypot(dx, dz) || 0.001;
          model.group.rotation.y = Math.atan2(dx, dz);
          const ideal = def.keepDist + (target.def.boss ? 2.4 : 0);
          if (dist < ideal - 1.2) { mx = -dx / dist; mz = -dz / dist; moving = true; a.ai = 'backstep'; }
          else if (dist > ideal + 1.8) { mx = dx / dist; mz = dz / dist; moving = true; if (a.ai !== 'support') a.ai = 'kite'; }
          if (!moving && a.ai !== 'support' && a.ai !== 'heal') a.ai = 'fire';
          a.cd -= dt;
          if (a.cd <= 0 && dist <= def.range + 2) {
            a.cd = def.atkCd;
            model.armR.rotation.x = -1.7;
            tickQueue.push({ at: time + 0.16, fn: () => { model.armR.rotation.x = -0.5; } });
            const mat = new THREE.MeshBasicMaterial({ color: 0x8fc4ff });
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.62, 5), mat);
            m.rotation.x = Math.PI / 2;
            fxRoot.add(m);
            allyShots.push({ mesh: m, x: a.x, z: a.z, target, dmgMult: def.mult, speed: 17, ttl: 1.8, owner: 'lia' });
            attemptPartyCombo(a, { id: 'lia_bolt', kind: 'bolt', name: '리아' });
            burst(a.x + (dx / dist) * 0.6, 1.35, a.z + (dz / dist) * 0.6, 3, 0x8fc4ff, { size: 0.16, speed: 1.5, ttl: 0.25 });
            if (a.callCd <= 0) { a.callCd = 9; callout('리아', '약점 간파 — 저기를 노려!', 'insight'); }
          }
        } else {
          const ox = -1.9, oz = 0.9;
          const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
          if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          a.ai = 'follow';
        }
      } else {
        /* ── 용병·스토리 동료 — 역할별 AI: 광역 화염 · 치유/보호막 · 관통창 · 명사수 ── */
        const spec = a.spec || { kind: 'bolt' };
        target = pickThreat(a.x, a.z);
        // 치유형(세라·엘리스) — 가장 위험한 파티원(플레이어 포함) 회복 + 보호막
        if (spec.healCd && a.healCd <= 0) {
          const members = [{ id: 'player', hp: rt ? rt.hp : 0, maxHp: rt ? rt.maxHp : 1, isPlayer: true }];
          for (const al of allies) if (al.alive) members.push({ id: al.id, hp: al.hp, maxHp: al.maxHp, ally: al });
          let low = null, frac = 0.72;
          for (const mm of members) { const f = mm.hp / Math.max(1, mm.maxHp); if (f < frac) { frac = f; low = mm; } }
          if (low && low.isPlayer && rt) {
            a.healCd = spec.healCd;
            const heal = Math.round(low.maxHp * 0.25);
            rt.hp = Math.min(rt.maxHp, rt.hp + heal); rt.shield = Math.max(rt.shield || 0, 28); rt.shieldUntil = Math.max(rt.shieldUntil || 0, time + 3.5);
            burst(playerObj.x, 1.3, playerObj.z, 12, 0xfff0a0, { size: 0.26, speed: 2.4, ttl: 0.6, grav: -2 });
            floatText(playerObj.x, 2.6, playerObj.z, '+' + heal + ' 치유', 'heal');
            spawnRing(playerObj.x, playerObj.z, 1.5, 0xfff0a0, 0.42);
            callout(a.name, '재의 축복 — 버텨요!', 'heal');
            a.ai = 'support';
          } else if (low && low.ally) {
            a.healCd = spec.healCd;
            const heal = Math.round(low.maxHp * 0.25);
            low.ally.hp = Math.min(low.ally.maxHp, low.ally.hp + heal); low.ally.block = 0.5;
            floatText(low.ally.x, low.ally.height + 0.2, low.ally.z, '+' + heal, 'heal');
            spawnRing(low.ally.x, low.ally.z, 1.3, 0xfff0a0, 0.42);
            a.ai = 'support';
          }
        }
        if (target) {
          const dx = target.x - a.x, dz = target.z - a.z, dist = Math.hypot(dx, dz) || 0.001;
          model.group.rotation.y = Math.atan2(dx, dz);
          const ideal = (spec.keepDist || a.def.keepDist || 5) + (target.def.boss ? 1.8 : 0);
          if (dist < ideal - 1.2) { mx = -dx / dist; mz = -dz / dist; moving = true; a.ai = 'backstep'; }
          else if (dist > ideal + 1.6) { mx = dx / dist; mz = dz / dist; moving = true; a.ai = 'kite'; }
          a.cd -= dt;
          if (a.cd <= 0 && dist <= (spec.range || 6) + 1.5) {
            a.cd = spec.atkCd || 1.6;
            attemptPartyCombo(a, spec);
            model.armR.rotation.x = -1.6;
            tickQueue.push({ at: time + 0.16, fn: () => { model.armR.rotation.x = -0.5; } });
            const col = spec.color || 0x8fc4ff;
            if (spec.kind === 'spear') {
              // 발렌·개릭 — 전방 관통 창술
              let hits = 0;
              for (const en of enemies) {
                if (!en.alive) continue;
                const ex = en.x - a.x, ez = en.z - a.z, ed = Math.hypot(ex, ez) || 0.001;
                const dot = (ex * dx + ez * dz) / (ed * dist);
                if (ed <= (spec.pierce || 3.6) + en.radius && dot > 0.76) {
                  hits += 1;
                  damageEnemy(en, spec.mult || 0.85, { source: spec.id, atkOverride: a.stats.atk });
                  spawnRing(en.x, en.z, 0.85, col, 0.25);
                }
              }
              const sx = a.x + (dx / dist) * 1.7, sz = a.z + (dz / dist) * 1.7;
              for (let i = 0; i < 5; i++) spawnParticle(sx, 1.2, sz, col, 0.2, 3, 0.3, { angle: Math.atan2(dz, dx), elev: 0.1, grav: 0 });
              if (hits > 1) floatText(a.x, 2.5, a.z, '관통 ×' + hits, 'skill');
            } else {
              const mat = new THREE.MeshBasicMaterial({ color: col });
              const geo = spec.kind === 'arrow' ? new THREE.CylinderGeometry(0.03, 0.03, 0.95, 5) : new THREE.SphereGeometry(spec.kind === 'fire' ? 0.2 : 0.11, 8, 6);
              const m = new THREE.Mesh(geo, mat);
              if (spec.kind === 'arrow') m.rotation.z = Math.PI / 2;
              fxRoot.add(m);
              allyShots.push({ mesh: m, x: a.x, z: a.z, target, dmgMult: spec.mult || 0.8, speed: spec.kind === 'arrow' ? 22 : 16, ttl: 2.0, owner: spec.id, kind: spec.kind, splash: spec.splash || 0, crit: spec.crit || 0 });
            }
            if (a.callCd <= 0 && spec.story) {
              a.callCd = 12;
              callout(a.name, (spec.lines && spec.lines[Math.floor(vr() * spec.lines.length)]) || '간다!', 'companion');
            }
          }
        } else {
          const ox = a.id.length % 2 ? -2.6 : 2.6, oz = 1.3;
          const dx = (playerObj.x + ox) - a.x, dz = (playerObj.z + oz) - a.z, dist = Math.hypot(dx, dz);
          if (dist > 1.6) { mx = dx / dist; mz = dz / dist; moving = true; model.group.rotation.y = Math.atan2(dx, dz); }
          a.ai = 'follow';
        }
      }
      if (a.block > 0 && (a.id === 'korban' || a.spec && a.spec.kind === 'spear')) { mx = 0; mz = 0; moving = false; }
      if (mx || mz) {
        const sp = def.moveSpeed * (a.ai === 'dodge' ? 1.35 : 1) * (a.ai === 'backstep' ? 1.15 : 1);
        const pos = { x: a.x + mx * sp * dt, z: a.z + mz * sp * dt };
        clampToArena(pos, 0.45);
        a.x = pos.x; a.z = pos.z;
        a.walk += animStep * 8.5;
      }
      model.group.position.set(a.x, 0, a.z);
      model.group.rotation.x = 0;
      const sw = moving ? Math.sin(a.walk) * 0.5 : Math.sin(animTime * 1.7 + a.stats.atk) * 0.04;
      const aph = model.phase || 0;
      model.legL.rotation.x = sw; model.legR.rotation.x = -sw;
      model.body.position.y = moving ? Math.abs(Math.sin(a.walk)) * 0.15 : 0.012 + Math.abs(Math.sin(animTime * 2.2 + aph)) * 0.03;
      model.body.scale.set(1, moving ? 1 + Math.sin(a.walk * 2) * 0.055 : 1 + Math.sin(animTime * 2.3 + aph) * 0.028, 1);
      model.poseRoll = moving ? Math.sin(a.walk) * 0.08 : Math.sin(animTime * 1.35 + aph) * 0.016;
      model.poseLean = moving ? -0.05 : 0;
      if (a.id === 'korban') {
        if (a.block <= 0) model.armL.rotation.x = lerp(model.armL.rotation.x, 0, Math.min(1, dt * 8));
        else model.armL.rotation.x = lerp(model.armL.rotation.x, -1.25, Math.min(1, dt * 18));
        if (a.ai !== 'attack-windup') model.armR.rotation.x = lerp(model.armR.rotation.x, -0.2, Math.min(1, dt * 8));
      } else if (a.cd < def.atkCd - 0.2) model.armR.rotation.x = lerp(model.armR.rotation.x, -0.5, Math.min(1, dt * 8));
    }
  }

  function updateAllyShots(dt) {
    for (let i = allyShots.length - 1; i >= 0; i--) {
      const s = allyShots[i];
      s.ttl -= dt;
      const t = s.target && s.target.alive ? s.target : null;
      if (t) {
        const dx = t.x - s.x, dz = t.z - s.z, d = Math.hypot(dx, dz) || 0.001;
        const step = s.speed * dt;
        if (d <= step + t.radius * 0.6) {
          t.marked = 3.0; // 소문 약점 간파 — 받는 피해 +15%
          const owner = allyById(s.owner) || allyById('lia');
          const atkO = owner ? owner.stats.atk : null;
          if (s.kind === 'fire' && s.splash > 0) {
            // 광역 화염구 — 대상 주변 적까지 함께 태운다
            burst(t.x, 1.0, t.z, 18, 0xff7a2a, { size: 0.42, speed: 4, ttl: 0.55, tex: TEX.flame });
            spawnRing(t.x, t.z, s.splash, 0xff7a2a, 0.36);
            flashLight(t.x, 1.4, t.z, 5, 12, 0xff7a2a);
            for (const en of enemies) {
              if (!en.alive) continue;
              if (Math.hypot(en.x - t.x, en.z - t.z) <= s.splash + en.radius) {
                damageEnemy(en, en === t ? s.dmgMult : s.dmgMult * 0.6, { source: s.owner, atkOverride: atkO, markedBonus: 0.15 });
              }
            }
          } else {
            damageEnemy(t, s.dmgMult, { source: s.owner || 'lia', atkOverride: atkO, fixedCrit: !!(s.crit && vr() < s.crit), markedBonus: 0.15 });
          }
          spawnRing(t.x, t.z, 0.95, s.kind === 'fire' ? 0xff8a2a : s.kind === 'arrow' ? 0x6ac86a : 0x6f9cff, 0.28);
          fxRoot.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
          allyShots.splice(i, 1);
          continue;
        }
        s.x += (dx / d) * step; s.z += (dz / d) * step;
        s.mesh.position.set(s.x, 1.35, s.z);
        s.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (s.ttl <= 0) {
        fxRoot.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose();
        allyShots.splice(i, 1);
      }
    }
  }

  /* ── 층 시작/리셋 ──────────────────────────────────── */
  function clearActors() {
    for (const en of enemies) { if (V49.bridge) { try { V49.bridge.onEnemyRemoved(en.model && en.model.group); } catch (e) { /* noop */ } } if (en.model && en.model.dispose) en.model.dispose(); else actorRoot.remove(en.model.group); }
    enemies.length = 0; boss = null; enemySeq = 0;
    for (const a of allies) { if (a.model && a.model.dispose) a.model.dispose(); else actorRoot.remove(a.model.group); }
    allies.length = 0;
    for (const s of allyShots) fxRoot.remove(s.mesh);
    allyShots.length = 0;
    for (const pr of projectiles) fxRoot.remove(pr.mesh);
    projectiles.length = 0;
    for (const tg of telegraphs) { clearNode(tg.el); fxRoot.remove(tg.ringMesh); fxRoot.remove(tg.innerRing); if (tg.lineMesh) fxRoot.remove(tg.lineMesh); }
    telegraphs.length = 0;
    tickQueue.length = 0;
    for (const f of floats) clearNode(f.el);
    floats.length = 0;
    for (const [id, d] of dropObjs) { clearNode(d.labelEl); dropRoot.remove(d.group); }
    dropObjs.clear();
    pendingKillPos.clear();
    clickTarget = null; moveTarget = null; dash = null;
    hitstopT = 0; animStep = 0; vfxStep = 0;
    resetMoveSlow(playerObj.moveSlow); // 이전 층 타격 감속 타이머가 다음 맵으로 이어지지 않게
    if (impactFx) impactFx.reset(); // 이전 맵 충격파·스파크·먼지 슬롯이 다음 맵·재입장으로 이어지지 않게
    if (V93.hitfeel) { try { V93.hitfeel.resetFx(); } catch (e) { /* noop */ } } // ?v=93 — 플래시 복원·링 회수
    try { if (V93.entry) v93ResetEntry('floor'); } catch (e) { /* noop */ } // ?v=93 — 층 이동 시 진입 워킹·입력 리스너·보스 레터박스 잔류 0
    lastHitTarget = null; lastHitT = -99;
  }

  function clearFloorFx() {
    // 텔레그래프 DOM/링은 clearActors에서 정리된다
  }

  function buildFloorFor(floor, { fullReset }) {
    // Batch 5 — 야외 사냥 필드(activeRun.field)면 fieldConfig, 아니면 floorConfig
    const _run = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null;
    const nextCfg = _run && _run.field != null && _run.floor === floor ? Rules.fieldConfig(_run.field) : Rules.floorConfig(floor);
    buildFloor(nextCfg);
    clearActors();
    // 적 스폰
    for (const sp of nextCfg.spawns) {
      const baseDef = Rules.ENEMIES[sp.type];
      if (!baseDef) continue;
      // Batch 4 난이도 — 선택한 난이도(보통/악몽/지옥)로 적 HP·ATK 를 스케일한다(원본 def 는 불변).
      let def = baseDef;
      if (lastState) {
        try {
          const sc = Rules.scaledEnemyStats(lastState, sp.type);
          if (sc && (sc.hp !== baseDef.hp || sc.dmg !== baseDef.dmg)) def = Object.freeze({ ...baseDef, hp: sc.hp, dmg: sc.dmg, difficulty: sc.difficulty });
        } catch (e) { def = baseDef; }
      }
      const model = sp.type === 'azgorath' ? buildAzgorath() : sp.type === 'corrupted_demon' ? buildDemon() : buildSkeleton(sp.type);
      const en = {
        id: 'e' + (enemySeq++), type: sp.type, def, model, height: model.height,
        x: sp.x, z: sp.z, homeX: sp.x, homeZ: sp.z, hp: def.hp, maxHp: def.hp, alive: true,
        radius: def.radius || 0.55, cd: vrange(0.4, 1.3), windup: 0, windupKind: null, walk: vr() * 6, flash: 0, deathT: 0,
        stagger: 0, enraged: false, summoned: false, actionCd: 2.2, targetX: sp.x, targetZ: sp.z, strafe: vr() < 0.5 ? 1 : -1,
        aiState: 'spawn', targetId: 'player', marked: 0, charge: null, chargeCd: 4.5 + vr() * 2, aggroT: 0, recovery: 0,
        aggro: false, elapsedT: 0, raidPhase: 1, raidTurn: 0, raidPattern: null, raidDmg: null,
      };
      // 어그로 — 일부 적은 파티 아군을 노린다.
      if (!def.boss && vr() < 0.4) en.targetId = vr() < 0.55 ? 'korban' : 'lia';
      model.group.position.set(sp.x, 0, sp.z);
      actorRoot.add(model.group);
      enemies.push(en);
      if (sp.type === 'azgorath') boss = en;
    }
    // Batch 6 — 초반 육성: 야외 필드 Act I(act0) + 온보딩 진행 중이면 성문 앞 길목에 약한 초보 몹 2마리(한두 방에 처치)
    if (nextCfg.isField && _run && _run.field === 0) {
      const tut0 = lastState && lastState.rpg && lastState.rpg.guild && lastState.rpg.guild.b6 && lastState.rpg.guild.b6.tutorial;
      if (tut0 && !tut0.completed && !tut0.skipped) {
        for (const [sx, sz] of [[-3.0, 4.6], [2.8, 3.4]]) {
          const baseDef = Rules.ENEMIES.skeleton_warrior;
          const weakDef = Object.freeze({ ...baseDef, hp: 16, dmg: 3, xp: 10, name: '길 잃은 들개' });
          const model = buildSkeleton('skeleton_warrior'); model.group.scale.setScalar(0.82);
          const en = { id: 'e' + (enemySeq++), type: 'skeleton_warrior', def: weakDef, model, height: model.height, x: sx, z: sz, homeX: sx, homeZ: sz, hp: 16, maxHp: 16, alive: true, radius: 0.5, cd: 1.4, windup: 0, windupKind: null, walk: vr() * 6, flash: 0, deathT: 0, stagger: 0, enraged: false, summoned: false, actionCd: 1.6, targetX: sx, targetZ: sz, strafe: 1, aiState: 'spawn', targetId: 'player', marked: 0, charge: null, chargeCd: 6, aggroT: 1.2, recovery: 0, elapsedT: 0, raidPhase: 1, raidTurn: 0, raidPattern: null, raidDmg: null, training: true };
          model.group.position.set(sx, 0, sz); actorRoot.add(model.group); enemies.push(en);
        }
      }
    }
    // 레이드 파티 AI 아군 — 리아 · 코르반
    spawnAllies(lastState);
    allyRosterSig = allyRosterSigOf(lastState);
    // 플레이어 위치
    playerObj.x = nextCfg.playerStart.x; playerObj.z = nextCfg.playerStart.z;
    entryGate = EntrySafety.createEntryGate(nextCfg, playerObj.x, playerObj.z);
    lastPlayerAttackT = -99;
    // Batch 6 — 온보딩 첫 시작은 마을 성문 바로 안쪽(여신 앞 외곽 출발점)
    if (nextCfg.isVillage && lastState && lastState.rpg && lastState.rpg.guild && lastState.rpg.guild.b6 && lastState.rpg.guild.b6.tutorial) {
      const tut0 = lastState.rpg.guild.b6.tutorial;
      if (tut0.step === 1 && !tut0.skipped && !tut0.completed) { playerObj.x = -12.4; playerObj.z = 4.2; }
    }
    playerObj.vx = 0; playerObj.vz = 0; playerObj.faceX = 0; playerObj.faceZ = -1;
    playerObj.anim = { atk: 0, whirl: 0, smash: 0, dash: 0, roar: 0, hurt: 0 };
    playerObj.moveSlow = resetMoveSlow(playerObj.moveSlow);
    playerObj.invuln = 1.0;
    player.group.position.set(playerObj.x, 0, playerObj.z);
    player.group.visible = true;
    player.group.rotation.y = Math.PI;
    for (const a of allies) {
      a.x = playerObj.x + (a.id === 'lia' ? -1.9 : 1.9); a.z = playerObj.z + 0.7;
      a.model.group.position.set(a.x, 0, a.z);
    }
    camTarget.set(playerObj.x * 0.55, 0, playerObj.z * 0.42 - 0.8);
    camPos.set(playerObj.x, 21.5, playerObj.z + 18.0);
    resetCameraView(true); camView.outdoor = !!(nextCfg && (nextCfg.isVillage || nextCfg.isField));
    died = false; forcedFrozen = false; victoryFxDone = false; applyFrozenFromFlags();
    teleRoot.visible = true;
  }

  /* ── 드롭(빛기둥) ──────────────────────────────────── */
  const GRADE_STYLE = {
    common: { beam: 0xd8e2f0, h: 3.2, r: 0.42, opacity: 0.55 },
    rare: { beam: 0xffd24a, h: 5.6, r: 0.55, opacity: 0.9 },
    legendary: { beam: 0xff7a1a, h: 9.5, r: 0.78, opacity: 1.0 },
  };

  function dropGearView(drop) {
    if (drop.legend) return Rules.gearOfInstance(Rules.legendInstanceOf(drop.legend));
    if (drop.itemId) return Rules.getDungeonGear(drop.itemId);
    return null;
  }

  const V47_SLOT_KO = { weapon: '무기', helmet: '투구', armor: '갑옷', gloves: '장갑', ring: '반지', boots: '신발', amulet: '장신구' };
  function dropLabelText(drop) {
    // v4.7 — 콤팩트 한글 전용 드롭 라벨(영문 부제 제거 · 짧은 한글만)
    if (drop.legend) {
      const g = dropGearView(drop);
      const rarity = (Rules.MUSE.Legendary.getRarity(drop.legend.rarity) || {}).name || '전설';
      return { main: drop.legend.name, sub: rarity + ' · ' + (V47_SLOT_KO[(g && g.slot) || 'weapon'] || '장비'), grade: g ? g.grade : 'legendary' };
    }
    if (drop.itemId) {
      const g = Rules.getDungeonGear(drop.itemId);
      if (g) return { main: g.name, sub: (Rules.GRADE_LABEL[g.grade] || '일반') + ' · ' + (V47_SLOT_KO[g.slot] || '장비'), grade: g.grade };
    }
    if (drop.stones > 0) return { main: '은화 ×' + drop.silver + ' · 강화석 ×' + drop.stones, sub: '', grade: 'gold' };
    return { main: '은화 ×' + drop.silver, sub: '', grade: 'gold' };
  }

  function makeDropObject(drop, x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const style = drop.grade ? GRADE_STYLE[drop.grade] : { beam: 0xffe08a, h: 2.4, r: 0.32, opacity: 0.55 };
    // 빛기둥
    const beamMat = new THREE.MeshBasicMaterial({ map: TEX.beam, color: style.beam, transparent: true, opacity: style.opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(style.r * 0.7, style.r, style.h, 12, 1, true), beamMat);
    beam.position.y = style.h / 2;
    group.add(beam);
    // 바닥 링
    const ringMat = new THREE.MeshBasicMaterial({ map: TEX.ring, color: style.beam, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.scale.setScalar(drop.grade === 'legendary' ? 1.6 : drop.grade === 'rare' ? 1.15 : 0.8);
    group.add(ring);
    // 아이템 또는 금화 더미
    let itemMesh = null;
    const dropGear = dropGearView(drop);
    if (drop.legend || drop.itemId) {
      const gear = dropGear;
      const col = Rules.GRADE_COLOR[gear ? gear.grade : 'common'];
      const glowMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(col), emissiveIntensity: drop.grade === 'legendary' ? 3.4 : 2.2, metalness: 0.7, roughness: 0.3 });
      itemMesh = buildLootItemMesh(gear, glowMat);
      itemMesh.position.y = 0.55;
      itemMesh.userData.spin = true;
      group.add(itemMesh);
    } else {
      const coinMat = new THREE.MeshStandardMaterial({ color: 0xd9a73a, metalness: 0.9, roughness: 0.3, emissive: 0x6b4508, emissiveIntensity: 0.8 });
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.04, 9), coinMat);
        c.position.set(vrange(-0.22, 0.22), 0.04 + i * 0.045, vrange(-0.2, 0.2));
        c.rotation.y = vr() * 3;
        group.add(c);
      }
    }
    // 라벨 (DOM)
    let labelEl = null;
    const lootIcoOf = (slot, gear) => {
      let f = 'ring.png';
      if (slot === 'weapon') { const nm = String((gear && gear.name || '') + ' ' + (gear && gear.en || '')).toLowerCase(); f = /활|장궁|평궁|단궁|bow/.test(nm) ? 'bow.png' : /지팡이|마법|화염|staff|wand|orb/.test(nm) ? 'staff.png' : /단검|dagger|암살/.test(nm) ? 'dagger.png' : 'sword.png'; }
      else if (slot === 'helmet') f = 'helm.png'; else if (slot === 'armor') f = 'armor.png'; else if (slot === 'gloves') f = 'gloves.png'; else if (slot === 'ring') f = 'ring.png'; else if (slot === 'boots') f = 'boots.png'; else if (slot) f = 'amulet.png';
      return `<img class="dg-loot-ico" src="./assets/icons/${f}" alt="">`;
    };
    if (fxEl) {
      const t = dropLabelText(drop);
      labelEl = document.createElement('button');
      labelEl.type = 'button';
      labelEl.className = 'dg-loot-label grade-' + (drop.grade || 'gold');
      labelEl.innerHTML = `<b>${lootIcoOf(dropGear && dropGear.slot, dropGear)}${t.main}</b>` + (t.sub ? `<i>${t.sub}</i>` : '');
      labelEl.dataset.drop = drop.id;
      labelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!frozen) onIntent({ type: 'DUNGEON_PICKUP', dropId: drop.id });
      });
      fxEl.appendChild(labelEl);
    }
    dropRoot.add(group);
    dropObjs.set(drop.id, { id: drop.id, group, beam, ring, itemMesh, labelEl, x, z, t: 0, grade: drop.grade || 'gold', itemId: drop.itemId || null, legend: !!drop.legend, hudH: style.h, spawned: false });
  }

  function buildLootItemMesh(gear, glowMat) {
    const g = new THREE.Group();
    const slot = gear ? gear.slot : 'weapon';
    if (slot === 'weapon') {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.05, 0.035), glowMat); bl.position.y = 0.2; g.add(bl);
      const gd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.08), MAT.trim); gd.position.y = -0.34; g.add(gd);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 4), glowMat); tip.position.y = 0.82; g.add(tip);
    } else if (slot === 'helmet') {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.32, 10), glowMat); h.position.y = 0; g.add(h);
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.3), MAT.trim); cr.position.y = 0.2; g.add(cr);
    } else if (slot === 'armor') {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, 0.2), glowMat); b.position.y = 0; g.add(b);
      for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), glowMat); p.position.set(sx * 0.3, 0.22, 0); g.add(p); }
    } else if (slot === 'gloves') {
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.36, 0.16), glowMat); a.position.y = 0; g.add(a);
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.2), glowMat); b.position.y = -0.2; g.add(b);
    } else if (slot === 'ring') {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 18), glowMat); g.add(r);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), MAT.lavaHot); gem.position.y = 0.22; g.add(gem);
    } else {
      for (const sx of [-1, 0.1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.26), glowMat); b.position.set(sx * 0.16, 0, 0); g.add(b); }
    }
    return g;
  }

  function syncDrops(run) {
    const drops = run.pendingDrops || [];
    const ids = new Set(drops.map((d) => d.id));
    // 사라진 드롭 제거 (획득)
    for (const [id, d] of [...dropObjs]) {
      if (!ids.has(id)) {
        burst(d.x, 0.9, d.z, 10, d.grade === 'legendary' ? 0xffa53a : d.grade === 'rare' ? 0xffd24a : 0xffe08a, { size: 0.25, speed: 4, ttl: 0.5 });
        // v4.7 — 바닥 링 잔상 제거: 드롭 전용 링·빔을 즉시 숨김·해제한 뒤에 획득 링을 새로 띄운다
        try {
          if (d.ring) { d.ring.visible = false; if (d.ring.material) d.ring.material.opacity = 0; if (d.ring.geometry && d.ring.geometry.dispose) d.ring.geometry.dispose(); if (d.ring.material && d.ring.material.dispose) d.ring.material.dispose(); }
          if (d.beam) { d.beam.visible = false; if (d.beam.material) d.beam.material.opacity = 0; if (d.beam.geometry && d.beam.geometry.dispose) d.beam.geometry.dispose(); if (d.beam.material && d.beam.material.dispose) d.beam.material.dispose(); }
        } catch (e) { /* noop */ }
        spawnRing(d.x, d.z, 1.1, d.grade === 'legendary' ? 0xff8a2a : 0xffd24a, 0.32);
        clearNode(d.labelEl);
        dropRoot.remove(d.group);
        dropObjs.delete(id);
      }
    }
    // 새 드롭 설치
    for (const drop of drops) {
      if (dropObjs.has(drop.id)) continue;
      const kp = pendingKillPos.get(drop.killId);
      let x = kp ? kp.x : playerObj.x + vrange(-2, 2);
      let z = kp ? kp.z : playerObj.z + vrange(-2, 2);
      // 여러 드롭이 겹치지 않게 흩뿌린다
      for (let tries = 0; tries < 6; tries++) {
        let ok = true;
        for (const d of dropObjs.values()) if (Math.hypot(d.x - x, d.z - z) < 0.95) { ok = false; break; }
        if (ok) break;
        x += vrange(-0.9, 0.9); z += vrange(-0.7, 0.7);
      }
      clampToArena({ get x() { return x; }, set x(v) { x = v; }, get z() { return z; }, set z(v) { z = v; } }, 0.4);
      makeDropObject(drop, x, z);
      const d = dropObjs.get(drop.id);
      // Batch 3 물리 — 전리품 스폰 바운스 초기화
      // Batch 5 — 보스 처치 직후 1.6초 안에 쏟아지는 전리품은 '분수'처럼 높이 튀어 오른다
      const fountain = time - bossSlainAt < 1.6;
      const fvy = fountain ? vrange(7.5, 10.5) : 3.2;
      d.phys = Physics.spawnLootBounce({ x, z, y: fountain ? 0.5 : 1.3, vy: fvy, vx: fountain ? vrange(-3.4, 3.4) : vrange(-1.2, 1.2), vz: fountain ? vrange(-2.6, 2.6) : vrange(-1.0, 1.0) }, { y: fountain ? 0.5 : 1.3, vy: fvy });
      if (fountain) burst(x, 0.6, z, 10, drop.grade === 'legendary' ? 0xffa53a : 0xffe08a, { size: 0.28, speed: 5, ttl: 0.6 });
      d.group.position.set(x, 1.3, z);
      if (drop.grade === 'legendary') {
        burst(x, 1.2, z, 26, 0xff9a3a, { size: 0.36, speed: 5, ttl: 0.9, tex: TEX.flame, grav: 1.5 });
        flashLight(x, 2.4, z, 7, 16, 0xff8a2a);
        shake = Math.max(shake, 0.35);
      } else if (drop.grade === 'rare') {
        burst(x, 1.0, z, 14, 0xffd24a, { size: 0.24, speed: 4, ttl: 0.7 });
      }
    }
  }

  /* ── 스킬·공격 ─────────────────────────────────────── */
  function faceDir() { return { x: playerObj.faceX, z: playerObj.faceZ }; }

  function setFacing(dx, dz) {
    const n = Math.hypot(dx, dz);
    if (n > 0.001) { playerObj.faceX = dx / n; playerObj.faceZ = dz / n; }
  }

  /** Batch 5 — 자동 조준: 가장 가까운 생존 적 방향(없으면 현재 조준 방향). 수동 공격·스킬에도 적용. */
  function aimDir(sk) {
    const f = faceDir();
    const maxR = Math.max(10, (sk && (sk.range || 0)) + 3);
    let best = null, bd = maxR;
    for (const en of enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - playerObj.x, en.z - playerObj.z) - (en.radius || 0);
      if (d < bd) { bd = d; best = en; }
    }
    if (!best) return f;
    const dx = best.x - playerObj.x, dz = best.z - playerObj.z, n = Math.hypot(dx, dz) || 1;
    setFacing(dx / n, dz / n);
    return { x: dx / n, z: dz / n };
  }
  // v4.4 — 타격 포즈(연출 시계 animStep)와 이동 감속 타이머(전투 시계 dt)를 같은 길이로 함께 세운다.
  // 감속 판정은 moveSlow만 보고, anim.*는 포즈 연출 전용으로 남긴다.
  function setStrikePose(kind, dur) {
    playerObj.anim[kind] = dur;
    playerObj.moveSlow[kind] = dur;
  }
  function cast(skillId) {
    if (!rt || frozen) return { ok: false, reason: 'frozen' };
    const res = Rules.castSkill(rt, skillId, time);
    if (res && res.ok) { v48Sfx(curHeroClass === 'mage' ? 'cast' : (curHeroClass === 'ranger' ? 'bowShot' : 'slash'), playerObj.x, playerObj.z, 0.62); }
    if (!res.ok) {
      const msg = res.reason === 'mana' ? '마나 부족' : res.reason === 'cooldown' ? '' : res.reason === 'empty' ? '물약 없음' : res.reason === 'full' ? '이미 가득' : '';
      if (msg) { onDenied(skillId, msg, res.reason); floatText(playerObj.x, 2.4, playerObj.z, msg, 'warn'); }
      return res;
    }
    rt = res.runtime;
    lastPlayerAttackT = time; // ?v=89 — 플레이어가 먼저 공격하면 입장 유예 즉시 해제
    const sk = res.skill;
    const cs = classDefs[skillId] || null;
    const fx = cs ? cs.fx : skillId;
    const now = time;
    const buffed = Rules.attackBuff(rt, now);
    const st = rt.stats;
    // Batch 2 (#78 poe) — 스킬 젬 링크 'more' 배율을 전투 피해에 반영
    const gemMore = lastState ? Rules.skillGemPower(lastState, skillId) : 1;
    const slashCol = curHeroClass === 'rogue' ? 0xa070ff : curHeroClass === 'ranger' ? 0x9ff07a : 0xffe2b0;
    playerObj.lastSkill = { id: skillId, tags: sk.tags || [] };
    if (skillId === 'attack') {
      setStrikePose('atk', 0.28);
      onSfx('tap');
      const f = aimDir(sk);
      v47TrailBegin(curHeroClass === 'ranger' ? 'shot' : 'attack', 0.28);
      if (curHeroClass === 'ranger') {
        heroAttack('shot', 0.58);
        // 궁수 기본 공격 — 장궁 화살 발사(원거리 부채꼴) + 화살 투사체 3D 이펙트
        fireArrowVisual(f.x, f.z, 0xa8f07a, 26);
        const hitList = enemies.filter((en) => en.alive && inCone(en, f, 9.2, 0.5));
        for (const en of hitList) damageEnemy(en, sk.mult * buffed * gemMore, { source: 'attack' });
        burst(playerObj.x + f.x * 0.7, 1.45, playerObj.z + f.z * 0.7, 4, 0xa8f07a, { size: 0.14, speed: 2.4, ttl: 0.22 });
      } else {
        // 전방 부채꼴 피해
        heroAttack('attack', curHeroClass === 'rogue' ? 0.46 : 0.58);
        const hitList = enemies.filter((en) => en.alive && inCone(en, f, sk.range, sk.cone));
        for (const en of hitList) damageEnemy(en, sk.mult * buffed * gemMore, { source: 'attack' });
        // Batch 5 — 직업별 3D 투사체 비주얼(전사 검기 파동 · 화염 마법사 파이어볼 · 암살자 회전 독단검)
        if (projPool) {
          if (curHeroClass === 'mage') {
            projPool.fire({ kind: 'fireball', x: playerObj.x + f.x * 0.7, z: playerObj.z + f.z * 0.7, dx: f.x, dz: f.z, speed: 23, ttl: 0.46, color: 0xff7a1a, size: 0.95, impactRadius: 1.4, y: 1.4 });
          } else if (curHeroClass === 'rogue') {
            projPool.fire({ kind: 'dagger', x: playerObj.x + f.x * 0.6, z: playerObj.z + f.z * 0.6, angle: Math.atan2(f.x, f.z) + 0.1, speed: 25, ttl: 0.42, color: 0xa070ff, y: 1.35 });
            projPool.fire({ kind: 'dagger', x: playerObj.x + f.x * 0.6, z: playerObj.z + f.z * 0.6, angle: Math.atan2(f.x, f.z) - 0.1, speed: 25, ttl: 0.42, color: 0x8f5cff, y: 1.45, size: 0.9 });
          } else {
            projPool.fire({ kind: 'wave', x: playerObj.x + f.x * 0.9, z: playerObj.z + f.z * 0.9, angle: Math.atan2(f.x, f.z), speed: 17, ttl: 0.3, color: 0xffe2b0, size: 1.1, y: 1.15 });
          }
        }
        // 검 궤적
        spawnSlash(f, slashCol);
        if (!hitList.length) burst(playerObj.x + f.x * 1.5, 1.2, playerObj.z + f.z * 1.5, 4, 0xffcf8a, { size: 0.16, speed: 2, ttl: 0.25 });
      }
    } else if (fx === 'shot') {
      // Batch 3 궁수 — 관통 화살(fx: shot): 직선 관통 + 화살 투사체 발사
      setStrikePose('atk', 0.32);
      heroAttack('shot', 0.62);
      onSfx('whirl');
      v47TrailBegin('attack', 0.3);
      const f = aimDir(sk);
      const col = cs && cs.color ? cs.color : 0xa8f07a;
      fireArrowVisual(f.x, f.z, col, 34, 0, 1.35);
      spawnSlash(f, col, 1.1);
      flashLight(playerObj.x + f.x * 1.5, 1.5, playerObj.z + f.z * 1.5, 4.5, 14, col);
      for (const en of enemies) {
        if (!en.alive) continue;
        const ex = en.x - playerObj.x, ez = en.z - playerObj.z, d = Math.hypot(ex, ez) || 0.001;
        if (d > (sk.range || 11) + en.radius) continue;
        const dot = (ex * f.x + ez * f.z) / d;
        if (dot < Math.cos(0.2) && d > 1.2) continue;
        damageEnemy(en, (sk.mult || 2.3) * buffed * gemMore, { source: 'pierce_shot' });
        Physics.applyKnockback(en, f.x, f.z, 3.2);
      }
      shake = Math.max(shake, 0.16);
    } else if (fx === 'spin') {
      setStrikePose('whirl', 0.62);
      heroAttack('whirl', 0.68);
      onSfx('whirl');
      v47TrailBegin('whirl', 0.62);
      const fxCol = cs && cs.color ? cs.color : 0xff7a1a;
      spawnWhirlFx(fxCol);
      flashLight(playerObj.x, 1.8, playerObj.z, 5.5, 14, fxCol);
      shake = Math.max(shake, 0.18);
      for (let i = 0; i < (sk.hits || 3); i++) {
        tickQueue.push({ at: now + 0.04 + i * 0.19, fn: () => {
          if (!rt || frozen) return;
          const buffNow = Rules.attackBuff(rt, time);
          for (const en of enemies) {
            if (!en.alive) continue;
            const d = Math.hypot(en.x - playerObj.x, en.z - playerObj.z);
            if (d <= sk.radius + en.radius) damageEnemy(en, sk.mult * buffNow * gemMore, { source: skillId });
          }
          // v4.4 — 회전 베기 바닥 충격파(코어 링+먼지 링+스파크)
          if (impactFx) impactFx.spawn({ x: playerObj.x, z: playerObj.z, power: 1.45, radius: Math.max(1.5, (sk.radius || 3) * 0.7), element: impactTierFor(skillId, { cls: curHeroClass }).element, strength: 0.85 });
          else spawnRing(playerObj.x, playerObj.z, sk.radius, fxCol, 0.3);
        } });
      }
    } else if (fx === 'cone') {
      const isBow = curHeroClass === 'ranger' && (!cs || cs.fx === 'cone');
      const f = aimDir(sk);
      if (isBow) {
        // 궁수 화살 부채 — 화살 5발이 부채꼴로 날아가 전방의 적을 맞힌다(3D 화살 투사체)
        setStrikePose('atk', 0.34);
        heroAttack('shot', 0.62);
        onSfx('tap');
        const col = cs && cs.color ? cs.color : 0x8fe06a;
        for (let i = 0; i < 5; i += 1) fireArrowVisual(f.x, f.z, col, 26 + i * 1.5, (i - 2) * 0.14);
        spawnSlash(f, col, 1.05);
        tickQueue.push({ at: now + 0.1, fn: () => {
          if (!rt || frozen) return;
          const buffNow = Rules.attackBuff(rt, time);
          for (const en of enemies.filter((e) => e.alive && inCone(e, f, sk.range || 7.6, sk.cone || 0.62))) {
            damageEnemy(en, (sk.mult || 1.35) * buffNow * gemMore, { source: 'multishot' });
          }
          flashLight(playerObj.x + f.x * 3, 1.4, playerObj.z + f.z * 3, 3.2, 12, col);
        } });
      } else {
        setStrikePose('smash', 0.42);
        heroAttack('smash', 0.66);
        onSfx('smash');
        v47TrailBegin('smash', 0.42);
        const tx = playerObj.x + f.x * 2.9, tz = playerObj.z + f.z * 2.9;
        spawnSlash(f, slashCol, 1.3);
        tickQueue.push({ at: now + 0.24, fn: () => {
          if (!rt || frozen) return;
          const buffNow = Rules.attackBuff(rt, time);
          spawnSlash(f, 0xffa050, 1.12);
          for (const en of enemies.filter((e) => e.alive && inCone(e, f, sk.range, sk.cone))) {
            damageEnemy(en, sk.mult * buffNow * gemMore, { source: 'smash' });
            const kx = en.x - playerObj.x, kz = en.z - playerObj.z, kn = Math.hypot(kx, kz) || 1;
            Physics.applyKnockback(en, kx / kn, kz / kn, 3.0);
            en.x += (kx / kn) * 0.9; en.z += (kz / kn) * 0.9; clampToArena(en, en.radius);
          }
          spawnGroundCrack(tx, tz, 0xff8a3a, 1.35);
          fireBurst(tx, tz, 1.0);
          // v4.4 — 강타 지면 충격파 링(2겹)+섬광+스파크·먼지 + 히트스탑
          if (impactFx) impactFx.spawn({ x: tx, z: tz, power: 2.7, radius: Math.max(2.5, (sk.radius || 3) * 0.82), element: impactTierFor(skillId, { cls: curHeroClass }).element, strength: 1 });
          if (V93.hitfeel) { try { V93.hitfeel.requestHitstop('heavy'); } catch (e) { /* noop */ } } else hitstopT = Math.max(hitstopT, 46);
          flashLight(tx, 1.4, tz, 5, 16, 0xff7a1a);
          shake = Math.max(shake, 0.4);
        } });
      }
    } else if (fx === 'dash') {
      const f = aimDir(sk);
      const dist = sk.dist || 6.4;
      dash = { t: 0, dur: 0.28, dx: f.x, dz: f.z, total: dist, hit: new Set(), mult: sk.mult || 1.3, source: skillId };
      playerObj.anim.dash = 0.28;
      heroAttack('dash', 0.56);
      onSfx('charge');
      v47TrailBegin('attack', 0.28);
      spawnSlash(f, cs && cs.color ? cs.color : 0x7fd0ff, 1.15);
      spawnRing(playerObj.x, playerObj.z, 1.0, cs && cs.color ? cs.color : 0x7fd0ff, 0.3);
      if (curHeroClass === 'ranger') fireArrowVisual(f.x, f.z, 0x9fe8c8, 28);
      shieldFxT = time;
    } else if (fx === 'buff') {
      playerObj.anim.roar = 0.6;
      onSfx('roar');
      const col = cs && cs.color ? cs.color : 0xff2a1a;
      spawnRing(playerObj.x, playerObj.z, 3.4, col, 0.55);
      burst(playerObj.x, 1.2, playerObj.z, 22, col, { size: 0.3, speed: 4.5, ttl: 0.6, grav: 1 });
      if (impactFx) impactFx.spawn({ x: playerObj.x, z: playerObj.z, power: 1.35, radius: 2.4, element: impactTierFor(skillId, { cls: curHeroClass }).element, strength: 0.85 });
      flashLight(playerObj.x, 1.8, playerObj.z, 6, 14, col);
      shake = Math.max(shake, 0.28);
      floatText(playerObj.x, 2.7, playerObj.z, '공격력 +' + Math.round((sk.buff || 0.35) * 100) + '%' + (sk.shield ? ' · 보호막 ' + sk.shield : ''), 'buff');
      if (cs && cs.mark) {
        for (const en of enemies) if (en.alive && Math.hypot(en.x - playerObj.x, en.z - playerObj.z) < 7) en.marked = Math.max(en.marked || 0, 8);
        spawnRing(playerObj.x, playerObj.z, 6.5, 0xff5a5a, 0.5);
      }
    } else if (fx === 'meteor') {
      // 메테오 폭격 — 전방 지점에 거대 운석 낙하
      setStrikePose('smash', 0.5);
      heroAttack('smash', 0.7);
      onSfx('smash');
      v47TrailBegin('smash', 0.5);
      const f = aimDir(sk);
      const tx = clamp(playerObj.x + f.x * Math.min(sk.range || 7, 6.5), -cfg.bounds.x + 1, cfg.bounds.x - 1);
      const tz = clamp(playerObj.z + f.z * Math.min(sk.range || 7, 6.5), -cfg.bounds.z + 1, cfg.bounds.z - 1);
      const tele = new THREE.Mesh(new THREE.RingGeometry(sk.radius * 0.82, sk.radius, 40), new THREE.MeshBasicMaterial({ color: 0xff3a12, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      tele.rotation.x = -Math.PI / 2; tele.position.set(tx, 0.08, tz); fxRoot.add(tele);
      arcFx.push({ mesh: tele, t: 0, ttl: 0.42, spin: 1.4, fade: true });
      if (projPool) projPool.fire({ kind: 'meteor', tx, tz, ttl: 0.42, color: 0xff6a1a, size: 1.15, impactRadius: sk.radius || 2.2 });
      tickQueue.push({ at: now + 0.42, fn: () => {
        if (!rt || frozen) return;
        const buffNow = Rules.attackBuff(rt, time);
        for (const en of enemies) {
          if (!en.alive) continue;
          if (Math.hypot(en.x - tx, en.z - tz) <= sk.radius + en.radius) damageEnemy(en, (sk.mult || 2.4) * buffNow * gemMore, { source: 'meteor' });
        }
        spawnGroundCrack(tx, tz, 0xff8a3a, Math.max(2.2, sk.radius * 0.78));
        fireBurst(tx, tz, 2.4);
        // v4.4 — 운석 폭발: 대형 충격파(3겹 링·2차 파문)+섬광+스파크·먼지 + 히트스탑 52ms
        if (impactFx) impactFx.spawn({ x: tx, z: tz, power: 3, radius: Math.max(3.2, (sk.radius || 3.6) * 0.9), element: impactTierFor(skillId, { cls: curHeroClass }).element, strength: 1 });
        if (V93.hitfeel) { try { V93.hitfeel.requestHitstop('heavy', 48); } catch (e) { /* noop */ } } else hitstopT = Math.max(hitstopT, 52);
        flashLight(tx, 1.8, tz, 11, 22, 0xff6a1a);
        shake = Math.max(shake, 0.55);
      } });
    } else if (skillId === 'potion_hp') {
      // Batch 2 (#86 거점 연금술) — 물약 효능 +X%를 실제 회복량에 반영한다.
      const pot = Math.max(1, st.potionPotency || 1);
      const baseHeal = Math.round(rt.maxHp * sk.heal);
      const heal = Math.round(rt.maxHp * sk.heal * pot);
      rt.hp = Math.min(rt.maxHp, rt.hp + Math.max(0, heal - baseHeal));
      onSfx('potion');
      onIntent({ type: 'DUNGEON_POTION_USED' }); // Batch 3 시즌 시련 — 물약 사용 직접 기록
      burst(playerObj.x, 1.3, playerObj.z, 12, 0x5cff8a, { size: 0.22, speed: 2.5, ttl: 0.6, grav: -2 });
      floatText(playerObj.x, 2.5, playerObj.z, '+' + heal, 'heal');
    } else if (skillId === 'potion_mp') {
      onSfx('potion');
      onIntent({ type: 'DUNGEON_POTION_USED' }); // Batch 3 시즌 시련 — 물약 사용 직접 기록
      burst(playerObj.x, 1.3, playerObj.z, 12, 0x5aa8ff, { size: 0.22, speed: 2.5, ttl: 0.6, grav: -2 });
      floatText(playerObj.x, 2.5, playerObj.z, '+' + Math.round(rt.maxMp * sk.restore), 'mana');
    }
    // v85 — 근접 시전 이벤트 → 이동 캡슐 휘두르기 CCD 검증(#530 AstraMeleeSweepAdapter)
    if (V49.bridge) { try { V49.bridge.onMeleeSwing({ skillId, reach: sk.range || 2.4, cone: sk.cone || 0.6, facing: { x: playerObj.faceX, z: playerObj.faceZ } }); } catch (e) { /* noop */ } }
    return res;
  }
  let shieldFxT = -99;

  function inCone(en, f, range, halfAngle) {
    const dx = en.x - playerObj.x, dz = en.z - playerObj.z;
    const d = Math.hypot(dx, dz);
    if (d > range + en.radius) return false;
    if (d < 0.9) return true;
    const dot = (dx * f.x + dz * f.z) / d;
    return dot >= Math.cos(halfAngle);
  }

  /* ── Batch 3: 3D 화살 투사체(궁수) — physics3d.stepProjectile 로 낙하·바운스 ── */
  const arrows = [];
  function fireArrowVisual(dx, dz, color = 0xa8f07a, speed = 26, offsetAngle = 0, height = 1.45) {
    const ang = Math.atan2(dx, dz) + offsetAngle;
    const dirX = Math.sin(ang), dirZ = Math.cos(ang);
    // Batch 5 — 3D 화살 투사체 풀(40슬롯) 경유(멀티샷 부채꼴 포함). 풀이 없으면 기존 경로 폴백.
    if (projPool) {
      projPool.fire({ kind: 'arrow', x: playerObj.x + dirX * 0.6, z: playerObj.z + dirZ * 0.6, angle: ang, speed, ttl: 0.72, color, y: height, vy: 1.1 });
      return;
    }
    const g = new THREE.Group();
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xe2c48a });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.9, 5), shaftMat);
    shaft.rotation.x = Math.PI / 2; g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 5), new THREE.MeshBasicMaterial({ color }));
    tip.rotation.x = Math.PI / 2; tip.position.z = 0.52; g.add(tip);
    for (const sx of [-0.05, 0.05]) {
      const fletch = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.22), new THREE.MeshBasicMaterial({ color: 0xd8e8c0, side: THREE.DoubleSide }));
      fletch.position.set(sx, 0, -0.38); g.add(fletch);
    }
    const ox = playerObj.x + dirX * 0.6, oz = playerObj.z + dirZ * 0.6;
    g.position.set(ox, height, oz);
    g.rotation.y = ang;
    fxRoot.add(g);
    arrows.push({ mesh: g, p: { x: ox, y: height, z: oz, vx: dirX * speed, vy: 1.1, vz: dirZ * speed, bounces: 0 }, t: 0, ttl: 0.72 });
  }
  function updateArrows(dt) {
    for (let i = arrows.length - 1; i >= 0; i -= 1) {
      const a = arrows[i];
      a.t += dt;
      const step = Physics.stepProjectile(a.p, dt, { gravity: 5.5, ground: 0.08, restitution: 0.45, bounds: { x: cfg.bounds.x + 1, z: cfg.bounds.z + 1 }, radius: 0.1, maxBounces: 2 });
      a.mesh.position.set(a.p.x, a.p.y, a.p.z);
      a.mesh.rotation.z = Math.atan2(a.p.vy, Math.hypot(a.p.vx, a.p.vz)) * 0.4;
      if (step.bouncedGround) spawnParticle(a.p.x, 0.1, a.p.z, 0xc8ffa0, 0.14, 1.6, 0.25, { grav: 5 });
      if (step.landed || a.p.landed || a.t >= a.ttl) {
        if (step.landed && a.t < a.ttl) spawnParticle(a.p.x, 0.12, a.p.z, 0xa8f07a, 0.16, 1.2, 0.3, { grav: 4 });
        fxRoot.remove(a.mesh);
        arrows.splice(i, 1);
      }
    }
  }

  function spawnSlash(f, color = 0xffe2b0, scale = 1) {
    // 부채꼴 베기 궤적 — 2겹 스워드 트레일 아크(밝은 심 + 바깥 잔상) + 날 끝 스파크
    const yaw = -Math.atan2(f.x, f.z) + Math.PI / 2;
    // Batch 4 — GLSL 검기 리본(ARC 셰이더)을 같은 궤적에 겹쳐 그린다
    if (shaderFx.enabled && shaderFx.arc) {
      const c = new THREE.Color(color);
      shaderFx.arcMat.uniforms.uColorA.value.set(c.r * 0.7 + 0.12, c.g * 0.35 + 0.03, c.b * 0.25 + 0.02);
      shaderFx.arcMat.uniforms.uColorB.value.set(Math.min(1, c.r + 0.15), Math.min(1, c.g * 0.85 + 0.1), Math.min(1, c.b * 0.7 + 0.05));
      shaderFx.arc.position.set(playerObj.x + f.x * 0.35, 1.5, playerObj.z + f.z * 0.35);
      shaderFx.arc.rotation.set(-Math.PI / 2 + 0.1, 0, -(Math.atan2(f.z, f.x)) + Math.PI / 2 - Math.PI / 2);
      shaderFx.arc.rotation.z = -Math.atan2(f.z, f.x) - 0.58 * Math.PI;
      shaderFx.arc.scale.setScalar(0.62 * scale);
      shaderFx.arc.visible = true;
      shaderFx.arcMat.uniforms.uProgress.value = 0;
      shaderFx.arcMat.uniforms.uOpacity.value = 1;
      shaderFx.arcT = 0; shaderFx.arcTtl = 0.3; shaderFx.arcOn = true;
    }
    const cBright = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55).getHex();
    for (let i = 0; i < 2; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? color : cBright, transparent: true, opacity: i === 0 ? 0.44 : 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const arc = new THREE.Mesh(new THREE.RingGeometry((i === 0 ? 1.05 : 1.22) * scale, (i === 0 ? 2.2 : 1.52) * scale, 24, 1, -1.02, 2.05), mat);
      arc.rotation.x = -Math.PI / 2;
      arc.position.set(playerObj.x, 0.9 + i * 0.1, playerObj.z);
      arc.rotation.z = yaw + i * 0.14;
      fxRoot.add(arc);
      arcFx.push({ mesh: arc, t: 0, ttl: i === 0 ? 0.26 : 0.36, spinDir: i === 0 ? -9 : -5 });
    }
    const tipx = playerObj.x + f.x * 2.05 * scale, tipz = playerObj.z + f.z * 2.05 * scale;
    for (let i = 0; i < 5; i += 1) {
      const a = Math.atan2(f.x, f.z) + vrange(-0.8, 0.8);
      spawnParticle(tipx, 1.0 + vr() * 0.5, tipz, color, 0.18, 3.2, 0.28, { tex: TEX.glowWarm, angle: a, elev: 0.45, grav: 3 });
    }
  }

  /** 적중 지면 균열 — 바닥에 방사형 균열 데칼을 잔상처럼 남긴다 */
  function spawnGroundCrack(x, z, color = 0xff9a4a, scale = 1) {
    const mat = new THREE.MeshBasicMaterial({ map: TEX.crack, color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4 * scale, 2.4 * scale), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = vr() * Math.PI * 2;
    mesh.position.set(x, 0.07, z);
    fxRoot.add(mesh);
    arcFx.push({ mesh, t: 0, ttl: 0.55, spinDir: 0.5, crack: true });
  }
  const arcFx = [];
  const whirlFx = [];

  function spawnWhirlFx(tint = 0xff7a1a) {
    // 시안 1의 원형 화염 회전 베기 — 회전하는 불꽃 아크 3겹 + 소용돌이 판 + 파티클
    const cMain = new THREE.Color(tint);
    const cBright = cMain.clone().lerp(new THREE.Color(0xffffff), 0.35);
    const root = new THREE.Group();
    root.position.set(playerObj.x, 0.15, playerObj.z);
    const arcs = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: i === 1 ? cBright : cMain, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const a = new THREE.Mesh(new THREE.TorusGeometry(2.35 + i * 0.18, 0.085 - i * 0.012, 6, 40, Math.PI * 1.25), m);
      a.rotation.x = Math.PI / 2; a.rotation.z = i * 2.1;
      a.position.y = 0.55 + i * 0.22;
      root.add(a); arcs.push(a);
    }
    const swirlMat = new THREE.MeshBasicMaterial({ map: TEX.swirl, color: cBright, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const swirl = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 6.8), swirlMat);
    swirl.rotation.x = -Math.PI / 2; swirl.position.y = 0.12;
    root.add(swirl);
    fxRoot.add(root);
    whirlFx.push({ root, arcs, swirl, t: 0, ttl: 0.68 });
    for (let i = 0; i < 26; i++) {
      const a = vr() * Math.PI * 2, r = 1.6 + vr() * 1.4;
      spawnParticle(playerObj.x + Math.cos(a) * r, 0.6 + vr() * 0.6, playerObj.z + Math.sin(a) * r, i % 2 ? tint : cBright.getHex(), 0.3, 2.4, 0.5, { tex: TEX.flame, angle: a + Math.PI / 2, grav: 0.5, elev: 0.4 });
    }
  }

  function updateArcFx(dt) {
    for (let i = arcFx.length - 1; i >= 0; i--) {
      const a = arcFx[i]; a.t += dt;
      const k = a.t / a.ttl;
      if (k >= 1) { fxRoot.remove(a.mesh); a.mesh.geometry.dispose(); a.mesh.material.dispose(); arcFx.splice(i, 1); continue; }
      a.mesh.material.opacity = (1 - k) * (a.crack ? 1.0 : 0.85);
      a.mesh.rotation.z += dt * (typeof a.spinDir === 'number' ? a.spinDir : 6);
      if (a.crack) { const sc = 1 + k * 0.35; a.mesh.scale.set(Math.max(0.01, a.baseScale ? a.baseScale * sc : sc), Math.max(0.01, a.baseScale ? a.baseScale * sc : sc), 1); }
    }
    for (let i = whirlFx.length - 1; i >= 0; i--) {
      const w = whirlFx[i]; w.t += dt;
      const k = w.t / w.ttl;
      if (k >= 1) { fxRoot.remove(w.root); whirlFx.splice(i, 1); continue; }
      w.root.position.set(playerObj.x, 0.15, playerObj.z);
      const fade = k > 0.7 ? (1 - k) / 0.3 : 1;
      w.arcs.forEach((a, idx) => { a.rotation.z += dt * (10 + idx * 1.6) * w.arcsDir; a.material.opacity = 0.95 * fade; a.rotation.x = Math.PI / 2 + Math.sin(w.t * 14 + idx) * 0.12; });
      w.swirl.rotation.z -= dt * 7;
      w.swirl.material.opacity = 0.9 * fade;
      w.swirl.scale.setScalar(0.75 + 0.4 * Math.min(1, k * 2.2));
    }
    // 파이어 볼트(화염 원뿔) 같은 단발 fx 없음
  }

  /* ── 적 피해·처치·플레이어 피해 ─────────────────────── */
  function damageEnemy(en, mult, { source = 'attack', fixedCrit = false, atkOverride = null, markedBonus = 0.15 } = {}) {
    if (!en.alive || !rt) return;
    // ?v=89 — 먼저 때리면 입장 유예 즉시 해제 + 해당 몹 어글 확정
    en.aggro = true;
    if (entryGate) entryGate.unlocked = true;
    lastPlayerAttackT = time;
    const buff = Rules.attackBuff(rt, time);
    const atk = (atkOverride != null ? atkOverride : rt.stats.atk) * buff * (lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun && lastState.rpg.dungeon.activeRun.elixirUsed ? 1.15 : 1);
    // 상태와 무관한 연출용 결정론 rng(시간 기반 시드)
    const visRng = createVisRng();
    const critChance = atkOverride != null ? 0.12 : rt.stats.crit;
    const roll = Rules.rollDamage(visRng, atk, ENEMY_DEF[en.type] || 2, { crit: critChance, critMult: rt.stats.critMult, mult, variance: 0.09 });
    let dmg = roll.dmg;
    if (en.marked > 0) dmg = Math.round(dmg * (1 + markedBonus)); // 약점 간파 표식 — 받는 피해 +15%
    if (fixedCrit) { dmg = Math.round(dmg * 1.5); roll.crit = true; }
    en.hp = Math.max(0, en.hp - dmg);
    // ?v=93 — 치명타 피격 반동을 조금 더 묵직하게(기존 액터 플래시·스케일 팝 경로 그대로 활용).
    en.flash = Math.max(en.flash || 0, roll.crit ? 0.22 : 0.16);
    en.stagger = Math.min(0.18, en.stagger + 0.05);
    // v4.8 — 전투 타격감 코어(히트스톱·방향 마이크로 쉐이크) · 프레넬 피격 · 외곽선 피석 섬광 · GPU 파티클 · 공간 SFX
    if (atkOverride == null && source !== 'debug') {
      const v48kind = roll.crit ? 'crit' : (en.def.boss ? 'boss' : ((source === 'smash' || source === 'meteor' || source === 'whirlwind' || source === 'pierce_shot') ? 'heavy' : 'light'));
      const hitDir = { x: en.x - playerObj.x, y: 0, z: en.z - playerObj.z };
      let v93hit = null;
      if (V93.hitfeel) {
        try {
          v93hit = V93.hitfeel.onHit({
            kind: v48kind, crit: !!roll.crit, dir: hitDir,
            power: roll.crit ? 1.25 : (v48kind === 'light' ? 0.55 : 0.9),
            root: en.model && en.model.group ? en.model.group : null,
            materials: en.model && Array.isArray(en.model.matsList) ? en.model.matsList : null,
            hitPoint: { x: en.x, y: (en.height || 1) * 0.62, z: en.z },
            strength: v48kind === 'light' ? 0.7 : (v48kind === 'crit' ? 1.1 : 0.9),
          });
          V48.hitSeq = (V48.hitSeq || 0) + 1;
        } catch (e) { V93.lastErr = 'hit:' + String(e && e.message || e); }
      }
      if (!v93hit && V48.feel) { try { V48.feel.onHit({ kind: v48kind, dir: hitDir, power: roll.crit ? 1.25 : (v48kind === 'light' ? 0.55 : 0.9) }); V48.hitSeq = (V48.hitSeq || 0) + 1; } catch (e) { V48.lastErr = 'onHit:' + String(e && e.message || e); } }
      // ?v=93 — 치명타: 기존 검기 트레일을 잠시 더 밝게(사운드는 아래 단일 호출만 — 중복 실행 0).
      if (roll.crit && v93hit && V47.trail && typeof V47.trail.setIntensity === 'function') {
        try { const ti = typeof V47.trail.getIntensity === 'function' ? V47.trail.getIntensity() : 0.3; V47.trail.setIntensity(Math.min(0.9, Math.max(0.52, ti * 1.3))); } catch (e) { /* noop */ }
      }
      if (V48.fresnel) { try { V48.fresnel.triggerHit(); } catch (e) { /* noop */ } }
      if (V49.bridge) { try { V49.bridge.onCombatHit({ dir: { x: en.x - playerObj.x, z: en.z - playerObj.z }, power: roll.crit ? 1 : (v48kind === 'light' ? 0.45 : 0.85), heavy: v48kind === 'heavy' || v48kind === 'crit' || v48kind === 'boss', targetRoot: en.model && en.model.group ? en.model.group : null, targetId: 'en' + (en.id != null ? en.id : (en.slot != null ? en.slot : 0)), dmg: Math.max(0, Math.round(dmg)), crit: !!roll.crit, source: String(source || 'hit') }); } catch (e) { V49.lastErr = 'hit:' + String(e && e.message || e); } }
      if (V48.outline && en.model && en.model.group) { try { V48.outline.flash(en.model.group, time, 1); } catch (e) { /* noop */ } }
      if (V48.particles) {
        try {
          const dxh = en.x - playerObj.x, dzh = en.z - playerObj.z;
          V48.particles.emit((en.type === 'corrupted_demon' || en.type === 'azgorath') ? 'flameEmbers' : 'swordSparks', en.x, (en.height || 1) * 0.62, en.z, { dir: { x: dxh, y: 0.35, z: dzh }, power: roll.crit ? 1.3 : 0.85, count: roll.crit ? 18 : 10, radius: 0.08 });
          if (roll.crit) V48.particles.emit('hitBlood', en.x, (en.height || 1) * 0.66, en.z, { dir: { x: dxh, y: 0.25, z: dzh }, power: 1.15, count: 12, radius: 0.08 });
        } catch (e) { /* noop */ }
      }
      v48Sfx(roll.crit ? 'crit' : (source === 'attack' ? 'metalHit' : 'slash'), en.x, en.z, roll.crit ? 0.95 : 0.68);
    }
    // Batch 3 물리 — 공격 넉백(속도 임펄스): 강타·메테오·치명타일수록 크게 밀려난다(보스는 약하게).
    {
      const kx = en.x - playerObj.x, kz = en.z - playerObj.z;
      const knock = (source === 'smash' || source === 'meteor' || source === 'pierce_shot' ? 4.6 : source === 'attack' ? 1.4 : 2.2) * (roll.crit ? 1.35 : 1) * (en.def.boss ? 0.18 : en.def.elite ? 0.6 : 1);
      if (Math.hypot(kx, kz) > 0.05) Physics.applyKnockback(en, kx, kz, knock);
    }
    // v4.4 — 묵직한 타격감: 바닥 충격파 링 + 먼지·스파크 파티클 + 히트스탑(35~55ms) + 미세 카메라 쉐이크
    if (atkOverride == null && source !== 'debug') {
      const tier = impactTierFor(source, { crit: roll.crit, cls: curHeroClass });
      const since = time - (en._impT == null ? -99 : en._impT);
      if (tier.power > 0 && since > 0.085) {
        en._impT = time;
        const str = since < 0.24 ? 0.62 : 1; // 휠윈드 3연타 같은 연속 타격은 강도를 낮춰 과밀 방지
        if (impactFx) impactFx.spawn({ x: en.x, z: en.z, power: tier.power, radius: Math.max(tier.radius, (en.radius || 0.5) + 0.75), element: tier.element, strength: str });
        // ?v=93 — 히트스톱은 v93 히트필이 단일화(구간표·중첩 쿨다운). v93 가 없을 때만 레거시 타이머로 폴백.
        if (!V93.hitfeel) hitstopT = Math.max(hitstopT, Math.round(tier.hitstopMs * (str < 1 ? 0.72 : 1)));
        shake = Math.max(shake, tier.shake * str);
      }
    }
    lastHitTarget = en; lastHitT = time;
    const hy = en.def.boss ? 4.6 : en.height * 0.95;
    // v4.8 — 1드로우콜 GPU 데미지 아틀라스(한글 치명타·콤마 포맷). 실패 시 기존 DOM 플로팅 숫자로 폴백.
    // ?v=89 (M9) — source==='debug' 처치는 실전 피해가 아니므로 대미지 숫자를 띄우지 않는다.
    //   종전 killAll() 이 damageEnemy(en, 999, {source:'debug'}) 로 ×999 가짜 피해를 흘려보내
    //   보스 격파 순간 41,891·80,437 같은 비정상 숫자가 화면을 덮었다(타격 연출만 가드되고 숫자 표기는 빠져 있었다).
    const showDmgNumber = Act1FixV89.shouldShowDamageNumber(source);
    let v48DmgShown = false;
    if (showDmgNumber && V48.damage) {
      try {
        const slot = V48.damage.spawn({ kind: roll.crit ? 'critical' : 'normal', value: Math.max(0, Math.round(dmg)), position: { x: en.x * WORLD_SCALE, y: hy * WORLD_SCALE, z: en.z * WORLD_SCALE }, at: time, seed: (((V48.hitSeq || 0) % 7) - 3) / 10 });
        v48DmgShown = slot >= 0;
      } catch (e) { V48.lastErr = 'dmgSpawn:' + String(e && e.message || e); }
    }
    if (showDmgNumber && !v48DmgShown) floatText(en.x, hy, en.z, roll.crit ? '치명타 ' + dmg : String(dmg), roll.crit ? 'crit' : source === 'smash' || source === 'whirlwind' ? 'skill' : 'hit');
    if (atkOverride == null && source !== 'debug') v47HitFx(en, { crit: roll.crit, source });
    burst(en.x, en.height * 0.6, en.z, roll.crit ? 10 : 5, roll.crit ? 0xffe08a : 0xff9a4a, { size: roll.crit ? 0.3 : 0.2, speed: 4.5, ttl: 0.35 });
    // 타격감 — 적중 시 지면 균열 + 튀는 스파크(치명타·스킬은 항상, 일반 타격은 확률적)
    burst(en.x, 0.22, en.z, roll.crit ? 8 : 3, roll.crit ? 0xffe08a : 0xffb060, { size: 0.15, speed: 5.5, ttl: 0.28, tex: TEX.glowWarm, grav: 9 });
    if (roll.crit || source !== 'attack') spawnGroundCrack(en.x, en.z, roll.crit ? 0xffe08a : 0xff9a4a, roll.crit ? 1.35 : (source === 'smash' || source === 'meteor' ? 1.15 : 0.9));
    else if (vr() < 0.42) spawnGroundCrack(en.x, en.z, 0xff9a4a, 0.68);
    onSfx(roll.crit ? 'crit' : 'hit');
    if (en.hp <= 0) killEnemy(en);
  }

  let _visSeq = 1;
  function createVisRng() {
    _visSeq = (_visSeq * 1103515245 + 12345 + ((time * 1000) | 0)) >>> 0;
    let s = _visSeq || 1;
    return { next() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; } };
  }

  function killEnemy(en) {
    if (!en.alive) return;
    en.alive = false;
    en.deathT = 0;
    // ?v=93 — 처치된 적의 피격 플래시를 즉시 원래 재질 값으로 복원(발광 잔상 0).
    if (V93.hitfeel) { try { V93.hitfeel.clearForRoot(en.model && en.model.group ? en.model.group : null); } catch (e) { /* noop */ } }
    // v4.9 (?v=84) — 적 퇴장 알림: 붙여 둔 hitFeel 재질 패치를 해제한다(DOT 반례① 자원 수명).
    // v85 — 전투 액터·가시성·근접 표적 정리 + 리플레이 처치 입력을 위해 적 id 도 넘긴다.
    if (V49.bridge) { try { V49.bridge.onEnemyRemoved(en.model && en.model.group, en.id); } catch (e) { /* noop */ } }
    // v4.8 — 처지: 타겟 외곽선 해제 · 사망 파티클 · 공간 SFX
    if (V48.outline) { try { V48.outline.clearTarget(); V48.outlineTarget = null; } catch (e) { /* noop */ } }
    if (V48.particles) { try { V48.particles.emit('flameEmbers', en.x, (en.height || 1) * 0.55, en.z, { count: en.def.boss ? 28 : 10, radius: 0.25 }); } catch (e) { /* noop */ } }
    v48Sfx(en.def.boss ? 'bossRoar' : 'death', en.x, en.z, en.def.boss ? 1.0 : 0.6);
    const killId = (lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun ? lastState.rpg.dungeon.activeRun.id : 'run') + ':' + (currentFloor || 1) + ':' + en.id;
    pendingKillPos.set(killId, { x: en.x, z: en.z });
    // 피 웅덩이
    const bloodMat = new THREE.MeshBasicMaterial({ color: 0x3a0606, transparent: true, opacity: 0.6, depthWrite: false });
    const blood = new THREE.Mesh(new THREE.CircleGeometry(en.def.boss ? 2.6 : 0.7 + en.radius * 0.5, 14), bloodMat);
    blood.rotation.x = -Math.PI / 2; blood.position.set(en.x, 0.02, en.z); blood.scale.set(1, vrange(0.6, 0.9), 1);
    fxRoot.add(blood);
    arcFx.push({ mesh: blood, t: 0, ttl: 99999, spin: 0, blood: true });
    if (en.def.boss) {
      // Batch 5 — 보스 처치 연출: 화면 플래시 + 대형 폭발 3연 + 충격파 링 + 전리품 분수(bossSlainAt)
      bossSlainAt = time;
      burst(en.x, 2.4, en.z, 120, 0xff8a2a, { size: 0.8, speed: 13, ttl: 1.5, tex: TEX.flame, grav: 2 });
      burst(en.x, 1.0, en.z, 60, 0xffe0a0, { size: 0.5, speed: 8, ttl: 1.1, tex: TEX.glowWarm, grav: 3 });
      spawnRing(en.x, en.z, 7.5, 0xffb050, 1.1); spawnRing(en.x, en.z, 5.0, 0xffe6b0, 0.75); spawnRing(en.x, en.z, 9.5, 0xff6a1a, 0.55);
      flashLight(en.x, 3, en.z, 16, 34, 0xff8a2a); flashLight(en.x + 2, 2, en.z - 1, 12, 28, 0xffd27a);
      spawnGroundCrack(en.x, en.z, 0xffb050, 4.2);
      shake = 1.35;
      if (opts.onBossSlain) { try { opts.onBossSlain({ x: en.x, z: en.z, name: en.def.ko || en.def.en }); } catch (e) { /* */ } }
    } else {
      burst(en.x, en.height * 0.6, en.z, en.def.elite ? 18 : 9, 0xffc27a, { size: 0.24, speed: 4, ttl: 0.55 });
      if (en.def.elite) shake = Math.max(shake, 0.25);
    }
    if (clickTarget === en) clickTarget = null;
    // POE식 플라스크 자동 충전 — 적 처치마다 물약 사용 횟수 회복(보스는 전량 충전)
    if (rt) {
      rt.potions.hp = Math.min(Rules.POTION_CHARGES, rt.potions.hp + 1);
      rt.flaskKills = (rt.flaskKills || 0) + 1;
      if (en.def.boss) { rt.potions.hp = Rules.POTION_CHARGES; rt.potions.mp = Rules.POTION_CHARGES; }
      else if (rt.flaskKills % 2 === 0) rt.potions.mp = Math.min(Rules.POTION_CHARGES, rt.potions.mp + 1);
    }
    // fsm에 처치 보고 — 전리품 굴림·경험치·의뢰 진행도는 상태 전이가 한다
    onIntent({ type: 'DUNGEON_KILL', enemyType: en.type, killId });
  }

  function hurtPlayer(raw, fromX, fromZ) {
    if (!rt || frozen || died) return;
    if (time < playerObj.invuln) return;
    const dmg = Rules.incomingDamage(raw, rt, rt.stats.def);
    if (dmg <= 0) { floatText(playerObj.x, 2.3, playerObj.z, '막음', 'shield'); playerObj.invuln = time + 0.25; return; }
    rt.hp = Math.max(0, rt.hp - dmg);
    playerObj.invuln = time + 0.42;
    playerObj.anim.hurt = 0.25;
    floatText(playerObj.x, 2.35, playerObj.z, '-' + dmg, 'hurt');
    onSfx('hurt');
    onHurt(dmg);
    shake = Math.max(shake, 0.3);
    v47HurtFx(dmg);
    if (V48.fresnel) { try { V48.fresnel.triggerHit(); } catch (e) { /* noop */ } }
    if (V93.hitfeel) { try { V93.hitfeel.onHit({ kind: 'light', dir: { x: -(playerObj.x - (fromX != null ? fromX : playerObj.x)), y: 0, z: -(playerObj.z - (fromZ != null ? fromZ : playerObj.z)) }, power: 0.45 }); } catch (e) { /* noop */ } }
    else if (V48.feel) { try { V48.feel.onHit({ kind: 'light', dir: { x: -(playerObj.x - (fromX != null ? fromX : playerObj.x)), z: -(playerObj.z - (fromZ != null ? fromZ : playerObj.z)) }, power: 0.45 }); } catch (e) { /* noop */ } }
    if (V49.bridge) { try { V49.bridge.pulseVignette(clamp(0.55 + dmg / Math.max(1, rt.maxHp || 1) * 3, 0.55, 1.1), 0.42); } catch (e) { /* noop */ } }
    v48Sfx('hit', playerObj.x, playerObj.z, 0.8);
    onIntent({ type: 'DUNGEON_HIT' }); // Batch 3 시즌 시련 — 피격 직접 기록(보호막 흡수 0 피해는 위에서 반환)
    if (fromX != null) {
      const dx = playerObj.x - fromX, dz = playerObj.z - fromZ, n = Math.hypot(dx, dz) || 1;
      Physics.applyKnockback(playerObj, dx / n, dz / n, 3.5); // Batch 3 물리 넉백
    }
    if (rt.hp <= 0) {
      died = true; frozen = true;
      burst(playerObj.x, 1.2, playerObj.z, 24, 0xff3a2a, { size: 0.3, speed: 4, ttl: 0.8 });
      onIntent({ type: 'DUNGEON_DEFEAT' });
    }
  }

  /* 파티 대상 판정 — 어그로 대상(플레이어·리아·코르반)의 현재 좌표 */
  function targetPoint(id) {
    if (id === 'lia' || id === 'korban') {
      const a = allyById(id);
      if (a && a.alive) return { x: a.x, z: a.z, ally: a };
    }
    return { x: playerObj.x, z: playerObj.z, ally: null };
  }
  function strikeTarget(id, dmg, fx, fz) {
    if (id === 'lia' || id === 'korban') {
      const a = allyById(id);
      if (a && a.alive) damageAlly(a, dmg);
    } else hurtPlayer(dmg, fx, fz);
  }

  /* ── 적 AI ─────────────────────────────────────────── */
  function spawnProjectile(en, tx, tz) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffc07a });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5), mat);
    m.rotation.x = Math.PI / 2;
    const dx = tx - en.x, dz = tz - en.z, n = Math.hypot(dx, dz) || 1;
    m.position.set(en.x, 1.35, en.z);
    m.rotation.y = Math.atan2(dx, dz);
    fxRoot.add(m);
    projectiles.push({ mesh: m, x: en.x, z: en.z, vx: (dx / n) * 13, vz: (dz / n) * 13, dmg: en.def.dmg, ttl: 2.2, targetId: en.targetId || 'player' });
    onSfx('tap');
  }

  function addTelegraph(x, z, radius, dur, dmg, kind = 'circle') {
    const ringMat = new THREE.MeshBasicMaterial({ map: TEX.ring, color: 0xff2a12, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ringMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), ringMat);
    ringMesh.rotation.x = -Math.PI / 2; ringMesh.position.set(x, 0.07, z); ringMesh.scale.setScalar(radius);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xff3a1a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
    const innerRing = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.95, 28), innerMat);
    innerRing.rotation.x = -Math.PI / 2; innerRing.position.set(x, 0.06, z);
    fxRoot.add(ringMesh); fxRoot.add(innerRing);
    telegraphs.push({ x, z, radius, dmg, t: 0, dur, ringMesh, innerRing, kind, exploded: false });
  }

  function explodeTelegraph(tg) {
    tg.exploded = true;
    if (tg.kind === 'line') {
      // 돌진 경로 판정 — 선분 근접 거리
      for (const m of partyMembers()) {
        const d = distPointSegment(m.x, m.z, tg.x0, tg.z0, tg.x1, tg.z1);
        if (d <= tg.width * 0.5 + 0.55) {
          if (m.id === 'player') hurtPlayer(tg.dmg, (tg.x0 + tg.x1) / 2, (tg.z0 + tg.z1) / 2);
          else damageAlly(m.ally, tg.dmg);
        }
      }
      // 돌진 경로 불길
      const segLen = Math.hypot(tg.x1 - tg.x0, tg.z1 - tg.z0);
      const n = Math.max(3, Math.round(segLen / 1.8));
      for (let i = 0; i <= n; i++) {
        const k = i / n, bx = lerp(tg.x0, tg.x1, k), bz = lerp(tg.z0, tg.z1, k);
        burst(bx, 0.6, bz, 6, 0xff8a2a, { size: 0.42, speed: 3.2, ttl: 0.6, tex: TEX.flame, grav: 1.5 });
        spawnRing(bx, bz, tg.width * 0.6, 0xff5a1a, 0.32);
      }
      flashLight((tg.x0 + tg.x1) / 2, 1.6, (tg.z0 + tg.z1) / 2, 8, 18, 0xff6a1a);
      shake = Math.max(shake, 0.5);
      return;
    }
    const px = playerObj.x - tg.x, pz = playerObj.z - tg.z;
    if (Math.hypot(px, pz) <= tg.radius + 0.35) hurtPlayer(tg.dmg, tg.x, tg.z);
    for (const a of allies) {
      if (a.alive && Math.hypot(a.x - tg.x, a.z - tg.z) <= tg.radius + 0.35) damageAlly(a, tg.dmg);
    }
    // 불기둥 연출
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(tg.radius * 0.42, tg.radius * 0.68, 5.5, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    pillar.position.set(tg.x, 2.75, tg.z);
    fxRoot.add(pillar);
    burst(tg.x, 0.8, tg.z, 20, 0xff8a2a, { size: 0.5, speed: 5, ttl: 0.7, tex: TEX.flame, grav: 2 });
    spawnRing(tg.x, tg.z, tg.radius * 1.1, 0xff5a1a, 0.45);
    flashLight(tg.x, 1.6, tg.z, 7, 14, 0xff6a1a);
    shake = Math.max(shake, 0.35);
    arcFx.push({ mesh: pillar, t: 0, ttl: 0.5, spin: 0, scaleY: true });
  }

  function partyMembers() {
    const list = [{ id: 'player', x: playerObj.x, z: playerObj.z }];
    for (const a of allies) if (a.alive) list.push({ id: a.id, x: a.x, z: a.z, ally: a });
    return list;
  }
  function distPointSegment(px, pz, x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const len2 = dx * dx + dz * dz || 1;
    const t = clamp(((px - x0) * dx + (pz - z0) * dz) / len2, 0, 1);
    return Math.hypot(px - (x0 + dx * t), pz - (z0 + dz * t));
  }

  /** 돌진 경로 예고 장판(붉은 직사각형) */
  function addLineTelegraph(x0, z0, x1, z1, width, dur, dmg) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(x1 - x0, z1 - z0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2412, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, len), mat);
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = -ang;
    mesh.position.set((x0 + x1) / 2, 0.065, (z0 + z1) / 2);
    fxRoot.add(mesh);
    const edgeMat = new THREE.MeshBasicMaterial({ color: 0xff6a3a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const edge = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.14, len), edgeMat);
    edge.rotation.x = -Math.PI / 2; edge.rotation.z = -ang;
    edge.position.set((x0 + x1) / 2, 0.068, (z0 + z1) / 2);
    fxRoot.add(edge);
    telegraphs.push({ kind: 'line', x: (x0 + x1) / 2, z: (z0 + z1) / 2, x0, z0, x1, z1, width, dmg, t: 0, dur, ringMesh: edge, innerRing: new THREE.Object3D(), lineMesh: mesh, exploded: false });
  }

  function summonAdds() {
    if (!boss) return;
    const spots = [[-6, -3.5], [6, -3.5]];
    for (const [sx, sz] of spots) {
      const def = Rules.ENEMIES.skeleton_warrior;
      const model = buildSkeleton('skeleton_warrior');
      const en = {
        id: 'e' + (enemySeq++), type: 'skeleton_warrior', def, model, height: model.height,
        x: boss.x + sx * 0.5, z: boss.z + 3 + Math.abs(sx) * 0.2, homeX: sx, homeZ: sz, hp: def.hp, maxHp: def.hp, alive: true,
        radius: def.radius, cd: 0.8, windup: 0, windupKind: null, walk: 0, flash: 0, deathT: 0, stagger: 0, enraged: false, summoned: true, actionCd: 0, targetX: 0, targetZ: 0, strafe: 1,
      };
      model.group.position.set(en.x, 0, en.z);
      actorRoot.add(model.group);
      enemies.push(en);
      spawnRing(en.x, en.z, 1.1, 0xff5a1a, 0.4);
      burst(en.x, 0.8, en.z, 10, 0xff7a2a, { size: 0.24, speed: 3, ttl: 0.5 });
    }
  }

  function updateEnemies(dt) {
    // v4.7 — 한 프레임(틱)당 공유 A* 탐색 예산 리셋(기본 2회)
    if (V47.ai) { try { NavBridgeV47.resetPathBudget(V47.ai); } catch (e) { /* noop */ } }
    for (const en of enemies) {
      if (!en.alive) {
        en.deathT += dt;
        const k = Math.min(1, en.deathT / (en.def.boss ? 1.6 : 0.55));
        en.model.group.rotation.x = -k * Math.PI * 0.48;
        en.model.group.position.y = -k * (en.def.boss ? 0.8 : 0.25);
        if (en.def.boss && en.deathT > 2.2) en.model.group.visible = false;
        else if (k > 0.85) en.model.group.visible = false;
        continue;
      }
      if (en.marked > 0) en.marked -= dt;
      // Batch 3 물리 — 공격 넉백 속도 적분(감쇠 + 경계/기둥 충돌)
      if (Math.abs(en.vx || 0) > 0.01 || Math.abs(en.vz || 0) > 0.01) {
        Physics.integrateBody(en, dt, 7);
        clampToArena(en, en.radius);
        en.model.group.position.set(en.x, 0, en.z);
      }
      // ── 적 AI 상태 머신: spawn → chase(추적)/kite(궁수 거리 유지) → windup(예비 동작) → recover → 사망 ──
      // 어그로: 일정 주기로 대상 재선택(플레이어 중심, 일부는 파티 아군을 노린다)
      en.aggroT -= dt;
      if (en.aggroT <= 0 && !en.def.boss && en.windup <= 0) {
        en.aggroT = 2.4 + vr() * 1.6;
        const cand = [];
        const kor = allyById('korban'), li = allyById('lia');
        if (kor && kor.alive) cand.push('korban', 'korban');
        if (li && li.alive) cand.push('lia');
        cand.push('player', 'player', 'player');
        const pick = cand[Math.floor(vr() * cand.length)];
        if (pick !== en.targetId && (pick === 'player' || (pick === 'korban' && kor && kor.alive) || (pick === 'lia' && li && li.alive))) en.targetId = pick;
        else en.targetId = 'player';
      }
      const tp = targetPoint(en.targetId);
      const px = tp.x, pz = tp.z;
      const dx = px - en.x, dz = pz - en.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const def = en.def;
      en.walk += animStep * (1.6 + def.speed * 0.9);
      // 피격 플래시 (연출 — 히트스탑 중에는 번쩍인 상태로 유지)
      if (en.flash > 0) { en.flash -= animStep; en.model.body.scale.setScalar((en.model.baseScale || 1) * (1 + Math.max(0, en.flash) * 0.5)); }
      else if (en.model.baseScale && Math.abs(en.model.body.scale.x - en.model.baseScale) > 0.02) en.model.body.scale.setScalar(lerp(en.model.body.scale.x, en.model.baseScale, Math.min(1, animStep * 14)));
      if (en.stagger > 0) { en.stagger -= dt; }
      // ?v=89 — 어글(감지) 반경: 깨어나지 않은 몹은 제자리 대기하며 추격·공격하지 않는다.
      //   입장 유예(2초) 갱신은 update(dt)에서 tick당 1회(플레이어 이동 직후)만 한다 — DOT HOLD #1(적 수만큼 중복 호출 금지).
      if (EntrySafety.shouldAggro(en, dist, entryGate, EntrySafety.aggroRadiusFor(def, en.type))) en.aggro = true;
      if (!en.aggro) {
        en.aiState = 'spawn';
        en.model.group.position.set(en.x, 0, en.z);
        if (en.aggroT > 0) en.aggroT -= dt;
        continue;
      }
      // 보스 특수 패턴
      if (def.boss) { updateBoss(en, dt, dx, dz, dist); continue; }
      // 이동/공격
      if (en.windup > 0) {
        en.aiState = 'windup';
        en.windup -= dt;
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -2.3, Math.min(1, dt * 12));
        if (en.windup <= 0) {
          // 타격 판정 — 어그로 대상이 사거리 안에 있으면
          en.aiState = 'recover';
          en.model.armR.rotation.x = -0.3;
          if (def.ranged) {
            spawnProjectile(en, px + (tp.ally ? 0 : playerObj.vx * 0.35), pz + (tp.ally ? 0 : playerObj.vz * 0.35));
          } else if (dist <= def.range + 0.7) {
            strikeTarget(en.targetId, def.dmg, en.x, en.z);
          }
          en.cd = def.atkCd * vrange(0.9, 1.15);
        }
        faceModel(en, dx, dz);
        continue;
      }
      if (def.ranged) {
        // 궁수 — 거리 유지·측면 이동·사격
        if (dist < (def.keepDist || 6) - 1.2) {
          en.aiState = 'kite';
          const nx = en.x - (dx / dist) * def.speed * 0.7 * dt, nz = en.z - (dz / dist) * def.speed * 0.7 * dt;
          en.x = nx; en.z = nz;
        } else if (dist > (def.keepDist || 6) + 1.5) {
          en.aiState = 'chase';
          en.x += (dx / dist) * def.speed * 0.8 * dt; en.z += (dz / dist) * def.speed * 0.8 * dt;
        } else {
          en.aiState = 'strafe';
          en.x += (-dz / dist) * def.speed * 0.45 * dt * en.strafe; en.z += (dx / dist) * def.speed * 0.45 * dt * en.strafe;
          if (vr() < 0.004) en.strafe *= -1;
        }
        en.cd -= dt;
        if (en.cd <= 0 && dist < def.range + 2) { en.windup = 0.38; en.cd = 0.01; en.model.armL.rotation.z = -0.9; }
      } else {
        const reach = def.range * 0.86;
        if (dist > reach) {
          en.aiState = 'chase';
          const sp = def.speed * (en.stagger > 0 ? 0.4 : 1);
          let mvx = dx / dist, mvz = dz / dist;
          // v4.7 — AI v4.6: 직선 시야가 장애물(기등·회전벽)에 막히면 격자 A* 우회 웨이포인트를 따라간다
          // PR #263 DOT REVIEW — 웨이포인트 0번부터 추종 · 실패도 0.7초 스로틀 · 프레임 공유 탐색 예산(2회)
          if (V47.ai) {
            try {
              const dir = NavBridgeV47.stepChasePath(en, V47.ai, time, px, pz);
              if (dir) { mvx = dir.x; mvz = dir.z; }
            } catch (e) { /* noop */ }
          }
          en.x += mvx * sp * dt; en.z += mvz * sp * dt;
        } else { en.aiState = 'engage'; en.v47Path = null; }
        en.cd -= dt;
        if (dist <= def.range + 0.55 && en.cd <= 0) {
          en.windup = def.elite ? 0.52 : en.type === 'corrupted_demon' ? 0.3 : 0.34;
          en.cd = 0.01;
        }
      }
      clampToArena(en, en.radius);
      faceModel(en, dx, dz);
      // Batch 6 — 걷기/대기 절차적 모션: 발걸음 바운스 0.14 · 좌우 리듬 기울임 · 호흡 ±3% · 예비 동작 기울임
      const sw = Math.sin(en.walk) * 0.45;
      const emoving = en.aiState === 'chase' || en.aiState === 'kite' || en.aiState === 'strafe' || en.aiState === 'engage';
      const eph = en.model.phase || 0;
      const estep = emoving ? Math.abs(Math.sin(en.walk)) : 0;
      en.model.legL.rotation.x = sw; en.model.legR.rotation.x = -sw;
      en.model.body.position.y = emoving ? estep * 0.14 : 0.015 + Math.abs(Math.sin(animTime * 2.1 + eph)) * 0.035;
      en.model.body.scale.set(1, (emoving ? 1 + Math.sin(en.walk * 2) * 0.055 : 1 + Math.sin(animTime * 2.2 + eph) * 0.03), 1);
      en.model.poseRoll = emoving ? Math.sin(en.walk) * 0.075 : Math.sin(animTime * 1.4 + eph) * 0.018;
      en.model.poseLean = en.windup > 0 ? -0.24 : (emoving ? -0.06 : 0);
      if (en.type !== 'skeleton_archer' && en.windup <= 0) en.model.armR.rotation.x = -0.3 + sw * 0.25;
      en.model.group.position.set(en.x, 0, en.z);
    }
    // Batch 3 물리 — 적·아군·AI 모험가 원형 충돌 분리 + 아벵/기둥 장애물 밀어내기(resolveBodies)
    if (physWorld) {
      const bodies = [];
      for (const en of enemies) if (en.alive) bodies.push({ ref: en, x: en.x, z: en.z, radius: en.radius || 0.55 });
      for (const a of allies) if (a.alive) bodies.push({ ref: a, x: a.x, z: a.z, radius: 0.5 });
      for (const u of aiUsers) if (u.alive !== false) bodies.push({ ref: u, x: u.x, z: u.z, radius: 0.5 });
      if (bodies.length > 1) {
        Physics.resolveBodies(bodies, physWorld, { iterations: 1 });
        for (const b of bodies) { b.ref.x = b.x; b.ref.z = b.z; if (b.ref.model) b.ref.model.group.position.set(b.x, 0, b.z); else b.ref.group?.position.set(b.x, 0, b.z); }
      }
    }
  }

  function faceModel(en, dx, dz) {
    if (Math.abs(dx) + Math.abs(dz) > 0.001) en.model.group.rotation.y = Math.atan2(dx, dz);
  }

  /* ── 아즈고라스 보스 AI 상태 머신 ───────────────────────
     spawn → chase → [sweep-windup → recover] | [eruption-cast → recover] | [charge-windup → charging → recover]
     HP 50% 이하에서 enrage(광폭화): 공격 속도↑ · 지옥불 분출 수↑ · 추가 소환 · 붉은 오라 ── */
  function updateBoss(en, dt, dx, dz, dist) {
    const def = en.def;
    const hpPct = en.hp / en.maxHp;
    en.elapsedT = (en.elapsedT || 0) + dt;
    // 뮤즈 boss_raids — 페이즈(1~4): 70%·40%·15% 또는 enrageSec 경과
    const raidPhase = Rules.bossRaidPhase(en.type, hpPct, en.elapsedT) || 1;
    if (raidPhase !== en.raidPhase) {
      const prevPhase = en.raidPhase || 1;
      en.raidPhase = raidPhase;
      if (raidPhase > prevPhase && raidPhase < 4) {
        floatText(en.x, 5.6, en.z, raidPhase + '페이즈', 'rage');
        spawnRing(en.x, en.z, 4.6, raidPhase === 2 ? 0xff8a2a : 0xff3a1a, 0.6);
        shake = Math.max(shake, 0.3);
      }
    }
    if (!en.enraged && hpPct <= Rules.BOSS_ENRAGE_PCT) {
      en.enraged = true;
      en.aiState = 'enrage';
      en.windup = 0; en.windupKind = null; en.charge = null;
      en.recovery = 0.9;
      onSfx('boss_roar');
      floatText(en.x, 5.2, en.z, '광폭화!', 'rage');
      spawnRing(en.x, en.z, 6, 0xff2a08, 0.8);
      flashLight(en.x, 3, en.z, 10, 26, 0xff3a10);
      shake = Math.max(shake, 0.6);
      if (!en.summoned) { en.summoned = true; summonAdds(); }
      en.model.aura.material.opacity = 0.75;
      opts.onBossHazard?.('enrage', { hpPct });
    }
    const enr = en.enraged ? 1 : 0;
    { const bph = en.model.phase || 0; const br = Math.sin(animTime * 2.2 + bph) * 0.03; const bs = 2.05 * (1 + br); en.model.body.scale.set(2.05 * (1 - br * 0.3), bs, 1); en.model.body.position.y = (en.aiState === 'chase' ? Math.abs(Math.sin(animTime * 3.4)) * 0.10 : 0.02 + Math.abs(Math.sin(animTime * 1.8 + bph)) * 0.06); en.model.poseRoll = Math.sin(animTime * 1.5 + bph) * 0.03 + (en.windup > 0 ? 0.06 : 0); en.model.poseLean = en.windup > 0 ? -0.12 : (en.aiState === 'chase' ? -0.04 : 0); }
    if (en.enraged) en.model.aura.rotation.z += dt * 1.8;
    faceModel(en, dx, dz);

    // 돌진 실행 중
    if (en.charge) {
      const c = en.charge; c.t += dt;
      const step = c.speed * dt;
      en.x = clamp(en.x + c.dx * step, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
      en.z = clamp(en.z + c.dz * step, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
      en.model.group.position.set(en.x, 0, en.z);
      en.model.armR.rotation.x = -1.15;
      for (const m of partyMembers()) {
        if (c.hit.has(m.id)) continue;
        if (Math.hypot(m.x - en.x, m.z - en.z) < en.radius + 1.05) {
          c.hit.add(m.id);
          const dmg = en.raidDmg != null ? en.raidDmg : BOSS_PATTERN.chargeDmg + enr * 5;
          if (m.id === 'player') hurtPlayer(dmg, en.x, en.z); else damageAlly(m.ally, dmg);
        }
      }
      if (vr() < dt * 50) burst(en.x + vrange(-1, 1), 0.5, en.z + vrange(-1, 1), 2, 0xff7a2a, { size: 0.5, speed: 2, ttl: 0.45, tex: TEX.flame, grav: 1 });
      shake = Math.max(shake, 0.14);
      if (c.t >= c.dur) {
        en.charge = null; en.raidDmg = null; en.recovery = 0.85; en.aiState = 'recover';
        en.actionCd = en.enraged ? 1.4 : 2.2; en.chargeCd = en.enraged ? 6 : 8.5;
        spawnRing(en.x, en.z, 2.4, 0xff5a1a, 0.4);
        shake = Math.max(shake, 0.45);
      }
      return;
    }
    // 후딜(회복)
    if (en.recovery > 0) {
      en.recovery -= dt;
      en.aiState = en.recovery > 0 ? 'recover' : 'chase';
      en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -0.25, Math.min(1, dt * 6));
      return;
    }
    // 예비 동작(예고 장판 → 발동)
    if (en.windup > 0) {
      en.windup -= dt;
      if (en.windupKind === 'sweep') {
        const up = clamp(1 - en.windup / BOSS_PATTERN.sweepWindup, 0, 1);
        en.model.armR.rotation.x = lerp(-0.25, -2.6, up);
        if (en.windup <= 0) {
          en.model.armR.rotation.x = 0.3;
          const f = { x: dx / dist, z: dz / dist };
          // 부채꼴 — 플레이어와 파티 아군 모두 피해
          for (const m of partyMembers()) {
            const ox = m.x - en.x, oz = m.z - en.z, pd = Math.hypot(ox, oz);
            if (pd <= BOSS_PATTERN.sweepRange + 1.2) {
              const dot = (ox * f.x + oz * f.z) / (pd || 1);
              if (dot >= Math.cos(BOSS_PATTERN.sweepArc)) {
                if (m.id === 'player') hurtPlayer(BOSS_PATTERN.sweepDmg + enr * 6, en.x, en.z); else damageAlly(m.ally, BOSS_PATTERN.sweepDmg + enr * 6);
              }
            }
          }
          spawnRing(en.x + f.x * 2.6, en.z + f.z * 2.6, 3.2, 0xff5a1a, 0.36);
          burst(en.x + f.x * 2.8, 0.6, en.z + f.z * 2.8, 18, 0xff8a2a, { size: 0.4, speed: 6, ttl: 0.5, tex: TEX.flame });
          flashLight(en.x + f.x * 2.5, 1.4, en.z + f.z * 2.5, 7, 16, 0xff6a1a);
          shake = Math.max(shake, 0.45);
          en.recovery = 0.35; en.aiState = 'recover';
          en.actionCd = en.enraged ? 1.2 : 1.9;
        }
      } else if (en.windupKind === 'charge') {
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -1.5, Math.min(1, dt * 8));
        if (en.windup <= 0) {
          const cd = en.chargeDir || { dx: dx / dist, dz: dz / dist, dist: 8 };
          en.charge = { t: 0, dur: Math.max(0.32, cd.dist / 17), dx: cd.dx, dz: cd.dz, speed: 17, hit: new Set() };
          en.aiState = 'charging';
        }
      } else {
        en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -2.4, Math.min(1, dt * 6));
        if (en.windup <= 0) { en.recovery = 0.4; en.aiState = 'recover'; en.model.armR.rotation.x = 0.2; }
      }
      return;
    }
    // 추격
    en.actionCd -= dt; en.chargeCd -= dt; en.cd -= dt;
    if (dist > 3.8) {
      en.aiState = 'chase';
      const sp = def.speed * (en.enraged ? 1.35 : 1) * (en.stagger > 0 ? 0.4 : 1);
      en.x += (dx / dist) * sp * dt; en.z += (dz / dist) * sp * dt;
      clampToArena(en, en.radius);
      en.model.group.position.set(en.x, 0, en.z);
      const sw = Math.sin(animTime * 4) * 0.25;
      en.model.legL.rotation.x = sw; en.model.legR.rotation.x = -sw;
    }
    en.model.armR.rotation.x = lerp(en.model.armR.rotation.x, -0.25, Math.min(1, dt * 6));
    if (en.actionCd <= 0) {
      const canCharge = en.chargeCd <= 0 && dist > 4.5 && dist < 14;
      if (canCharge && vr() < 0.42) {
        // 돌진 경로 예고 — 보스에서 목표 방향으로 붉은 경로 장판
        en.windup = en.enraged ? 0.9 : 1.15; en.windupKind = 'charge'; en.aiState = 'charge-windup';
        const f = { x: dx / dist, z: dz / dist };
        const len = Math.min(11, Math.max(6, dist + 2.5));
        const tx1 = clamp(en.x + f.x * len, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
        const tz1 = clamp(en.z + f.z * len, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
        const realLen = Math.hypot(tx1 - en.x, tz1 - en.z);
        en.chargeDir = { dx: (tx1 - en.x) / (realLen || 1), dz: (tz1 - en.z) / (realLen || 1), dist: realLen };
        addLineTelegraph(en.x, en.z, tx1, tz1, 2.8, en.windup, BOSS_PATTERN.chargeDmg);
        onSfx('boss_roar');
        floatText(en.x, 5.2, en.z, '돌진 경로 경고!', 'rage-small');
        opts.onBossHazard?.('charge', { x: tx1, z: tz1 });
      } else if (dist <= BOSS_PATTERN.sweepRange + 0.8 && vr() < 0.62) {
        en.windup = BOSS_PATTERN.sweepWindup * (en.enraged ? 0.75 : 1); en.windupKind = 'sweep'; en.aiState = 'sweep-windup';
        addTelegraph(playerObj.x, playerObj.z, 1.4, en.windup, 0, 'sweep');
        floatText(en.x, 5.2, en.z, '도끼 휘둘러 베기!', 'rage-small');
      } else {
        // 뮤즈 boss_raids 패턴 — 페이즈별 풀에서 결정론(turn 순환)으로 고른다. 광폭화면 4페이즈(전체 풀·계수 1.5배).
        en.raidTurn = (en.raidTurn || 0) + 1;
        const effPhase = en.enraged ? 4 : Math.max(1, raidPhase);
        const pat = Rules.bossRaidPattern(en.type, effPhase, en.raidTurn);
        en.raidPattern = pat ? pat.id : null;
        const pdmg = pat ? Rules.bossRaidDamage(en.type, pat.id, effPhase) : (BOSS_PATTERN.eruptionDmg + enr * 5);
        if (pat && pat.shape === 'line') {
          // 군주의 심판 — 직선 경로 예고 후 돌진
          const f = { x: dx / dist, z: dz / dist };
          const len = Math.min(12, Math.max(6, (pat.radius || 4) + dist));
          const tx1 = clamp(en.x + f.x * len, -cfg.bounds.x + en.radius, cfg.bounds.x - en.radius);
          const tz1 = clamp(en.z + f.z * len, -cfg.bounds.z + en.radius, cfg.bounds.z - en.radius);
          const realLen = Math.hypot(tx1 - en.x, tz1 - en.z);
          en.windup = Math.max(0.6, pat.telegraphSec * 0.5); en.windupKind = 'charge'; en.aiState = 'charge-windup';
          en.chargeDir = { dx: (tx1 - en.x) / (realLen || 1), dz: (tz1 - en.z) / (realLen || 1), dist: realLen };
          en.raidDmg = pdmg;
          addLineTelegraph(en.x, en.z, tx1, tz1, 2.8, en.windup, pdmg);
          onSfx('boss_roar');
          floatText(en.x, 5.2, en.z, pat.name + '!', 'rage-small');
          opts.onBossHazard?.('charge', { x: tx1, z: tz1, pattern: pat.id });
        } else {
          // 원형 예고 장판(심연 균열 · 검은 소소 폭풍 · 지옥불 분출)
          const n = pat ? Math.max(2, Math.min(7, Math.round((pat.radius || 5) / 1.5))) : (en.enraged ? 6 : (hpPct < 0.65 ? 5 : 4));
          const rad = pat ? Math.max(1.9, Math.min(4.4, (pat.radius || 5) * 0.62)) : BOSS_PATTERN.eruptionRadius;
          const tele = pat ? Math.max(0.95, pat.telegraphSec * 0.5) * (en.enraged ? 0.82 : 1) : BOSS_PATTERN.eruptionWindup * (en.enraged ? 0.82 : 1);
          for (let i = 0; i < n; i++) {
            let tx, tz;
            if (i === 0) { tx = playerObj.x; tz = playerObj.z; }
            else if (i === 1) { tx = playerObj.x + playerObj.vx * 0.6; tz = playerObj.z + playerObj.vz * 0.6; }
            else {
              const a = (i / n) * Math.PI * 2 + vr() * 0.8, r = 2.6 + vr() * 3.6;
              tx = clamp(playerObj.x + Math.cos(a) * r, -cfg.bounds.x + 1.5, cfg.bounds.x - 1.5);
              tz = clamp(playerObj.z + Math.sin(a) * r, -cfg.bounds.z + 1.5, cfg.bounds.z - 1.5);
            }
            addTelegraph(tx, tz, rad, tele, pdmg);
          }
          en.windup = 0.55; en.windupKind = 'cast'; en.aiState = 'eruption-cast';
          en.actionCd = BOSS_PATTERN.eruptionCd - enr * 1.6;
          onSfx('boss_roar');
          floatText(en.x, 5.2, en.z, pat ? pat.name : '지옥불 분출', 'rage-small');
          opts.onBossHazard?.('eruption', { n, pattern: pat ? pat.id : null });
        }
      }
    }
  }

  function updateProjectiles(dt) {
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.ttl -= dt;
      // Batch 3 물리 — 투사체 아레나 벽 바운스(physics3d.stepProjectile)
      p.y = 1.35;
      const v49x0 = p.x, v49z0 = p.z; // v85 — 프레임 간 이동 선분(CCD 스윕 검증용)
      const res = Physics.stepProjectile(p, dt, { gravity: 0, bounds: cfg.bounds, restitution: 0.6, radius: 0.12 });
      p.x = res.x; p.z = res.z;
      p.vx = p.vx; p.vz = p.vz;
      if (V49.bridge) { try { V49.bridge.onProjectileStep({ x0: v49x0, z0: v49z0, x1: p.x, z1: p.z, radius: 0.12, targetId: p.targetId }); } catch (e) { /* noop */ } }
      if (res.bouncedWall) spawnParticle(p.x, 1.35, p.z, 0xffc07a, 0.14, 2, 0.2, { grav: 3 });
      p.mesh.position.set(p.x, 1.35, p.z);
      const tp = targetPoint(p.targetId);
      const hit = Math.hypot(p.x - tp.x, p.z - tp.z) < 0.62;
      if (hit) strikeTarget(p.targetId, p.dmg, p.x - p.vx * 0.1, p.z - p.vz * 0.1);
      if (hit || p.ttl <= 0) {
        fxRoot.remove(p.mesh); p.mesh.geometry.dispose(); p.mesh.material.dispose();
        projectiles.splice(i, 1);
      }
    }
  }

  function removeTelegraphMeshes(tg) {
    fxRoot.remove(tg.ringMesh); fxRoot.remove(tg.innerRing); if (tg.lineMesh) fxRoot.remove(tg.lineMesh);
    if (tg.kind !== 'line') { tg.ringMesh.geometry.dispose(); tg.ringMesh.material.dispose(); tg.innerRing.geometry.dispose(); tg.innerRing.material.dispose(); }
  }

  function updateTelegraphs(dt) {
    for (let i = telegraphs.length - 1; i >= 0; i--) {
      const tg = telegraphs[i];
      tg.t += dt;
      const k = clamp(tg.t / tg.dur, 0, 1);
      if (tg.kind === 'circle') {
        tg.ringMesh.rotation.z += dt * 1.4;
        tg.ringMesh.material.opacity = 0.55 + 0.45 * Math.sin(tg.t * 14);
        tg.innerRing.material.opacity = 0.16 + 0.3 * k;
        tg.ringMesh.scale.setScalar(tg.radius * (1.08 - 0.08 * k));
      } else if (tg.kind === 'line') {
        tg.ringMesh.material.opacity = 0.55 + 0.35 * Math.sin(tg.t * 16);
        if (tg.lineMesh) tg.lineMesh.material.opacity = 0.24 + 0.22 * k + Math.sin(tg.t * 12) * 0.08;
      }
      if (!tg.exploded && tg.t >= tg.dur) {
        if (tg.kind === 'circle' || tg.kind === 'line') explodeTelegraph(tg);
        else removeTelegraphMeshes(tg);
      }
      const ttl = tg.kind === 'line' ? tg.dur + 0.12 : tg.dur + 0.08;
      if (tg.t >= ttl) {
        if (tg.kind !== 'sweep') removeTelegraphMeshes(tg);
        telegraphs.splice(i, 1);
      }
    }
  }

  /* ── 플레이어 업데이트 ─────────────────────────────── */

  /** 핫픽스 — 보스 격파 직후 전리품 회수 단계(승리 정산 전)인지. 이 동안은 자동 사냥이 움직이지 않는다. */
  function isBossLootPhase() {
    const r = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null;
    return !!(r && r.bossDefeated && !r.victory && !r.defeated);
  }

  /* ── Batch 5 — 🤖 자동 사냥 스텝: 적 추적·스킬/투사체 자동 발사·장판 회피·HP 35% 이하 물약·드롭 우선 회수 ── */
  function beltHealSlot() {
    const g = lastState && lastState.rpg && lastState.rpg.guild;
    const belt = g && g.portalBelt && Array.isArray(g.portalBelt.belt) ? g.portalBelt.belt : [];
    for (let i = 0; i < belt.length; i += 1) {
      const b = belt[i];
      if (b && b.count > 0 && (b.potionId === 'minor_healing' || b.potionId === 'healing' || b.potionId === 'greater_healing' || b.potionId === 'rejuvenation')) return i;
    }
    return -1;
  }
  function autoHuntStep(dt) {
    if (!rt) return null;
    autoPotT = Math.max(0, autoPotT - dt);
    // 1) 위험 장판(예고 원·직선) 안이면 굴러서 빠져나간다
    for (const tg of telegraphs) {
      if (tg.exploded) continue;
      let inside = false, cx = tg.x, cz = tg.z;
      if (tg.kind === 'line') {
        inside = distPointSegment(playerObj.x, playerObj.z, tg.x0, tg.z0, tg.x1, tg.z1) < (tg.width || 1) * 0.5 + 0.55;
        if (inside) { cx = (tg.x0 + tg.x1) / 2; cz = (tg.z0 + tg.z1) / 2; }
      } else inside = Math.hypot(playerObj.x - tg.x, playerObj.z - tg.z) < (tg.radius || 1) + 0.65;
      if (inside) {
        let ax = playerObj.x - cx, az = playerObj.z - cz; const n = Math.hypot(ax, az);
        if (n < 0.05) { ax = vrange(-1, 1); az = vrange(-1, 1); }
        const nn = Math.hypot(ax, az) || 1; const dx = ax / nn, dz = az / nn;
        if (time >= dodgeReadyAt && !roll) {
          const sj = joy; joy = { x: dx, z: dz }; dodge(); joy = sj;
        }
        return { x: dx, z: dz };
      }
    }
    // 2) HP 35% 이하 → 체력 물약(자체 플라스크 우선, 없으면 벨트 물약)
    if (rt.maxHp > 0 && rt.hp / rt.maxHp <= 0.35 && autoPotT <= 0) {
      if (rt.potions.hp > 0 && Rules.canCast(rt, 'potion_hp', time).ok) { cast('potion_hp'); autoPotT = 1.2; return null; }
      const bs = beltHealSlot();
      if (bs >= 0) { onIntent({ type: 'GUILD_BELT_USE', slot: bs }); autoPotT = 1.6; return null; }
    }
    // 3) 미획득 드롭 우선 회수(자석 4.5m 밖이면 다가간다)
    let nearDrop = null, ndd = 12;
    for (const d of dropObjs.values()) {
      const dd = Math.hypot(d.x - playerObj.x, d.z - playerObj.z);
      if (dd < ndd && dd > 2.6) { ndd = dd; nearDrop = d; }
    }
    if (nearDrop) {
      const dx = nearDrop.x - playerObj.x, dz = nearDrop.z - playerObj.z;
      return { x: dx / Math.max(0.001, ndd), z: dz / Math.max(0.001, ndd) };
    }
    // 4) 가장 가까운 생존 적 추적 + 자동 공격/스킬
    let target = null, best = 40;
    for (const en of enemies) {
      if (!en.alive) continue;
      const dd = Math.hypot(en.x - playerObj.x, en.z - playerObj.z) - (en.radius || 0);
      if (dd < best) { best = dd; target = en; }
    }
    if (!target) return null;
    const dx = target.x - playerObj.x, dz = target.z - playerObj.z;
    const dist = Math.hypot(dx, dz) || 1;
    setFacing(dx, dz);
    const cls = rt.stats && rt.stats.heroClass ? rt.stats.heroClass : 'warrior';
    const ranged = AUTO_RANGED[cls] || 0;
    // 기본 공격·스킬은 사거리 안이면 자동 발사(쿨타임·마나 규칙은 cast 가 판정)
    const atkOk = Rules.canCast(rt, 'attack', time).ok;
    if (dist <= (ranged ? 10.5 : 3.4) && atkOk) cast('attack');
    for (const sk of classList) {
      if (!sk || !sk.id) continue;
      if (!Rules.canCast(rt, sk.id, time).ok) continue;
      if ((sk.mp || 0) > rt.mp * 0.8) continue;
      const r = sk.range || (sk.radius ? sk.radius + 0.5 : 3.6);
      if (dist <= Math.max(3.6, r + 1.2)) cast(sk.id);
    }
    if (ranged) {
      if (dist > ranged + 0.6) return { x: dx / dist, z: dz / dist };
      if (dist < ranged - 2.2) return { x: -dx / dist, z: -dz / dist };
      return null;
    }
    const melee = 1.55 + (target.radius || 0.5);
    if (dist > melee) return { x: dx / dist, z: dz / dist };
    return null;
  }

  function updatePlayer(dt) {
    if (!rt) return;
    // 마나 재생
    rt.mp = Math.min(rt.maxMp, rt.mp + dt * 3.2);
    const st = rt.stats;
    const inp = inputVec();
    let mx = 0, mz = 0;
    // 긴급 구르기 회피 중 — 이동 조작을 잠시 잠그고 굴러간다
    if (roll) {
      roll.t += dt;
      const k = clamp(roll.t / DODGE_DUR, 0, 1);
      const step = (DODGE_DIST / DODGE_DUR) * dt * (1 - k * 0.35);
      { const pos = { x: playerObj.x + roll.dx * step, z: playerObj.z + roll.dz * step }; clampToArena(pos, 0.55); playerObj.x = pos.x; playerObj.z = pos.z; }
      if (player.root) player.root.rotation.x = -k * Math.PI * 1.8;
      if (k >= 1) { roll = null; if (player.root) player.root.rotation.x = 0; }
      player.group.position.set(playerObj.x, 0, playerObj.z);
      player.group.rotation.y = Math.atan2(playerObj.faceX, playerObj.faceZ);
      return;
    }
    // 대시 중
    if (dash) {
      dash.t += dt;
      const k = clamp(dash.t / dash.dur, 0, 1);
      const step = (dash.total / dash.dur) * dt;
      { const pos = { x: playerObj.x + dash.dx * step, z: playerObj.z + dash.dz * step }; clampToArena(pos, 0.55); playerObj.x = pos.x; playerObj.z = pos.z; }
      // 돌진 경로 피해
      for (const en of enemies) {
        if (!en.alive || dash.hit.has(en.id)) continue;
        if (Math.hypot(en.x - playerObj.x, en.z - playerObj.z) < en.radius + 1.0) {
          dash.hit.add(en.id);
      burst(playerObj.x + (dash.dx) * 0.9, 0.8, playerObj.z + (dash.dz) * 0.9, 4, curHeroClass === 'rogue' ? 0x9a6bff : 0xffd27a, { size: 0.2, speed: 2, ttl: 0.3 });
          damageEnemy(en, (dash.mult || 1.3) * Rules.attackBuff(rt, time), { source: dash.source || 'charge' });
        }
      }
      burst(playerObj.x, 0.5, playerObj.z, 3, 0xffd27a, { size: 0.2, speed: 2, ttl: 0.3 });
      if (k >= 1) dash = null;
    } else if (inp.mag > 0.08) {
      // 키·조이스틱 이동
      clickTarget = null; moveTarget = null; navTarget = null;
      mx = inp.x; mz = inp.z;
      setFacing(mx, mz);
    } else if (clickTarget && clickTarget.alive) {
      // 클릭 추적
      const dx = clickTarget.x - playerObj.x, dz = clickTarget.z - playerObj.z;
      const d = Math.hypot(dx, dz);
      setFacing(dx, dz);
      const reach = (curHeroClass === 'ranger' ? 7.2 : 1.75) + clickTarget.radius;
      if (d > reach) { mx = dx / d; mz = dz / d; }
      else if (Rules.canCast(rt, 'attack', time).ok) cast('attack');
    } else if (moveTarget) {
      const dx = moveTarget.x - playerObj.x, dz = moveTarget.z - playerObj.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.25) { mx = dx / d; mz = dz / d; setFacing(dx, dz); } else moveTarget = null;
    } else if (navTarget) {
      // Batch 6 — 자동 길찾기(디아블로 이모탈식): 목표 지점까지 자동으로 걸어가 가까워지면 멈춘다
      const dx = navTarget.x - playerObj.x, dz = navTarget.z - playerObj.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.9) { mx = dx / d; mz = dz / d; setFacing(dx, dz); }
      else { navTarget = null; opts.onNavArrive && opts.onNavArrive(); }
    } else if (attackHeld) {
      // 스페이스/공격 버튼 — 가장 가까운 적을 향해 베기
      let near = null, nd = curHeroClass === 'ranger' ? 8.0 : 3.0;
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(en.x - playerObj.x, en.z - playerObj.z) - en.radius;
        if (d < nd) { nd = d; near = en; }
      }
      if (near) {
        setFacing(near.x - playerObj.x, near.z - playerObj.z);
        if (Rules.canCast(rt, 'attack', time).ok) cast('attack');
      }
    } else if (autoHunt && !frozen && !died && !isBossLootPhase()) {
      // Batch 5 — 🤖 자동 사냥: 수동 입력(이동·공격)이 없을 때만 동작하고, 수동 입력이 오면 즉시 물러난다.
      const am = autoHuntStep(dt);
      if (am) { mx = am.x; mz = am.z; }
    }
    if (mx || mz) {
      const speed = st.moveSpeed * moveSlowMultiplier(playerObj.moveSlow);
      const pos = { x: playerObj.x + mx * speed * dt, z: playerObj.z + mz * speed * dt };
      clampToArena(pos, 0.55);
      playerObj.x = pos.x; playerObj.z = pos.z;
      playerObj.walk += animStep * 9.5;
      // Batch 6 — 이동 중 발밑 먼지 퍼프(스트레스 없이 0.14초 간격)
      playerObj.dustT = (playerObj.dustT || 0) - dt;
      if (playerObj.dustT <= 0) {
        playerObj.dustT = 0.14;
        spawnParticle(playerObj.x + vrange(-0.2, 0.2), 0.12, playerObj.z + vrange(-0.2, 0.2), 0xc9b58a, 0.16, 0.7, 0.45, { elev: 0.5, grav: 1.6, tex: TEX.glowWarm });
      }
    }
    // 속도 관성(피격 넉백) — 물리 모듈로 적분·감쇠 + 장애물/경계 충돌
    if (Math.abs(playerObj.vx) > 0.01 || Math.abs(playerObj.vz) > 0.01) {
      Physics.integrateBody(playerObj, dt, 6.5);
      const pos = { x: playerObj.x, z: playerObj.z };
      clampToArena(pos, 0.55);
      playerObj.x = pos.x; playerObj.z = pos.z;
    }
    // 애니메이션 타이머 (히트스탑 중에는 타격 포즈가 그대로 멈춘다 — 판정·쿨다운은 time/dt로 계속)
    for (const k of ['atk', 'whirl', 'smash', 'dash', 'roar', 'hurt']) {
      if (playerObj.anim[k] > 0) playerObj.anim[k] = Math.max(0, playerObj.anim[k] - animStep);
    }
    // v4.4 — 이동 감속 타이머는 전투 시계 dt로만 감소(히트스탑 animStep과 분리 → 감속 시간 연장 없음)
    stepMoveSlow(playerObj.moveSlow, dt);
    applyPlayerPose(animStep, mx || mz);
    // 공격 러시(돌진) — 빌보드가 상대를 향해 앞으로 파고들었다가 돌아온다
    let lunge = 0;
    if (playerObj.anim.atk > 0) lunge = Math.sin((1 - playerObj.anim.atk / 0.28) * Math.PI) * (curHeroClass === 'ranger' ? 0.18 : 0.46);
    else if (playerObj.anim.smash > 0) lunge = Math.sin((1 - playerObj.anim.smash / 0.42) * Math.PI) * 0.48;
    else if (playerObj.anim.dash > 0) lunge = 0.28;
    player.group.position.set(playerObj.x + playerObj.faceX * lunge, 0, playerObj.z + playerObj.faceZ * lunge);
    player.group.rotation.y = Math.atan2(playerObj.faceX, playerObj.faceZ);
    playerLight.position.set(playerObj.x * WORLD_SCALE, (cfg.isVillage ? 2.6 : 2.4) * WORLD_SCALE, playerObj.z * WORLD_SCALE + (cfg.isVillage ? 0.85 : 0));
    // v4.3 — 마을: 주인공 글로우를 따라 이동시키고, 카메라 반대쪽(캐릭터 뒤)에 쿨 림 후광을 둔다 (actorRoot 로컬 = world / 1.5)
    if (cfg.isVillage && !died) {
      const hg = ensureHeroGlow();
      hg.group.visible = true;
      hg.group.position.set(playerObj.x, 0, playerObj.z);
      const hdx = playerObj.x * WORLD_SCALE - camera.position.x, hdz = playerObj.z * WORLD_SCALE - camera.position.z;
      const hdn = Math.hypot(hdx, hdz) || 1;
      hg.halo.position.set((hdx / hdn) * 0.42, 1.30, (hdz / hdn) * 0.42);
      const hp1 = 0.86 + 0.14 * Math.sin(time * 2.2);
      hg.ring.scale.setScalar(1 + 0.05 * Math.sin(time * 2.4));
      hg.pool.scale.setScalar(1 + 0.04 * Math.sin(time * 1.8));
      hg.ringMat.opacity = (0.46 + 0.16 * Math.sin(time * 2.4)) * (frozen ? 0.72 : 1);
      hg.poolMat.opacity = 0.40 + 0.08 * Math.sin(time * 1.8);
      hg.haloMat.opacity = 0.27 * hp1;
    } else if (heroGlow) heroGlow.group.visible = false;
    // 버프/보호막 표시
    const buffed = rt.buffUntil > time;
    player.aura.material.opacity = buffed ? 0.30 + Math.sin(animTime * 8) * 0.07 : 0;
    player.opacity = playerObj.invuln > time + 0.05 ? 0.78 : 1;
    const shielded = rt.shield > 0 && rt.shieldUntil > time;
    player.shieldBubble.material.opacity = shielded ? 0.30 + Math.sin(animTime * 5) * 0.05 : 0;
    if (player.shieldRune) { player.shieldRune.material.opacity = shielded ? 0.20 + Math.sin(animTime * 4 + 1) * 0.04 : 0; player.shieldRune.rotation.z += animStep * 0.5; }
    if (!shielded) rt.shield = 0;
    // 포탈 진입 (층 클리어 후)
    if (portalGroup && portalActive) {
      const pd = Math.hypot(playerObj.x - cfg.portal.x, playerObj.z - cfg.portal.z);
      if (pd < 1.15 && !portalConsumed) {
        portalConsumed = true;
        onIntent({ type: 'DUNGEON_DESCEND' });
      }
    }
  }
  // 핫픽스 — 3단계 카메라 줌(1x 근접 · 2x 표준 · 3x 광각): 시야 배율.
  //   기본 2x(표준) = 기존보다 30% 더 뒤로 → 마을 건물·NPC·필드 적이 한눈에 넓게 보인다.
  let camZoomLevel = 2;
  // v91 — 쿼터뷰 줌 아웃: 표준 1.0 기준 근접 0.78 · 광각 1.32
  const CAM_ZOOM_MULT = { 1: 0.78, 2: 1.0, 3: 1.32 };
  let portalConsumed = false;
  // Batch 5 — 🤖 자동 사냥(AUTO) · 자동 조준 · 자석 자동 루팅(4.5m)
  let autoHunt = false;
  let autoPotT = 0;
  let bossSlainAt = -99;
  // 핫픽스 — 보스 격파 후 전리품 자석 흡입(약 3.4초) 동안 바닥 전리품 100% 자동 회수
  let bossSuctionT = -1;
  const BOSS_SUCTION_SEC = 3.4;
  const MAGNET_RADIUS = 4.5;
  const AUTO_RANGED = { ranger: 7.6, mage: 6.2 };

  function applyPlayerPose(dt, moving) {
    const a = playerObj.anim;
    // v4.3 — 3D 히어로: 빌보드 스쿼시·바운스 대신 ANIM(Idle/Run/Attack)이 포즈를 구동하고 3D 검기 VFX가 함께 돈다.
    if (player.hero3d && player.hero) {
      player.poseLean = 0; player.poseRoll = 0; player.poseSpin = 0;
      player.body.position.x = 0; player.body.position.y = 0;
      player.body.scale.set(1, 1, 1);
      try { player.hero.update(dt, { moving: !!moving, camera }); } catch (e) { /* noop */ }
      return;
    }
    // Batch 6 — 절차적 모션(Procedural Motion) 2단 강화: 정지 중에도 항상 호흡·부유, 이동 시 발걸음 바운스·리듬 기울임·스쿼시&스트레치.
    const ph = player.phase || 0;
    const breathe = Math.sin(animTime * 2.4 + ph) * 0.028;                 // 대기 호흡 ±2.8%
    const idleFloat = Math.sin(animTime * 1.9 + ph) * 0.035;              // 미세 부유
    const step = moving ? Math.abs(Math.sin(playerObj.walk)) : 0;
    const bob = moving ? step * 0.16 : idleFloat;
    let sy = 1 + breathe + (moving ? Math.sin(playerObj.walk * 2) * 0.06 : 0);
    // 걷기: 한 발 내딛을 때 살짝 낮아지고(스트레치) 모이는 순간 솟는 스쿼시&스트레치 + 좌우 리듬 기울임 ±0.085rad
    let roll = moving ? Math.sin(playerObj.walk) * 0.085 : Math.sin(animTime * 1.3 + ph) * 0.012;
    let tilt = moving ? -0.05 : 0;
    if (a.atk > 0) {
      const k = 1 - a.atk / 0.28; const sw2 = Math.sin(k * Math.PI);
      tilt = -sw2 * (curHeroClass === 'ranger' ? 0.12 : 0.24); sy += sw2 * 0.10; roll += sw2 * (curHeroClass === 'ranger' ? -0.05 : 0.10);
    }
    if (a.smash > 0) { const k = 1 - a.smash / 0.42; const up = k < 0.55 ? k / 0.55 : 1 - (k - 0.55) / 0.45; tilt = -up * 0.30; sy += up * 0.13; roll -= up * 0.08; }
    if (a.dash > 0) { tilt = -0.34; sy += 0.07; roll += 0.06; }
    if (a.whirl > 0) { sy += 0.05; roll += Math.sin(animTime * 18) * 0.05; }
    if (a.roar > 0) { const k = 1 - a.roar / 0.6; sy += Math.sin(Math.min(1, k * 1.6) * Math.PI) * 0.14; }
    if (a.hurt > 0) {
      const hk = Math.sin((1 - a.hurt / 0.25) * Math.PI);
      tilt += hk * 0.20; roll += hk * 0.20 * Math.sin(a.hurt * 90);
      player.body.position.x = hk * 0.14 * Math.sin(a.hurt * 70);
    } else player.body.position.x = 0;
    player.body.position.y = bob;
    player.body.scale.set(1 - Math.max(0, sy - 1) * 0.35, sy, 1);
    player.poseLean = tilt;
    player.poseRoll = roll;
    player.poseSpin = a.whirl > 0 ? (1 - a.whirl / 0.62) * Math.PI * 4 : 0; // 화염 휠윈드 — 빌보드가 한 바퀴 반 회전
  }

  /* ── 2.5D 빌보드 갱신 — 카메라 향함·좌우 반전·피격 번쩍임 ─── */
  function actorYawCam(grp) {
    const wx = grp.position.x * WORLD_SCALE, wz = grp.position.z * WORLD_SCALE;
    return Math.atan2(camera.position.x - wx, camera.position.z - wz);
  }
  function updateActorSprite(model, opts = {}) {
    const mesh = model && model.spriteMesh;
    if (!mesh) return;
    const grp = model.group;
    const yawCam = actorYawCam(grp);
    const rel = grp.rotation.y - yawCam;
    const asp = mesh.userData.aspect || 0.68;
    const h = model.height || 2.2;
    const flipSign = opts.rig ? 1 : (Math.sin(rel) < -0.12 ? -1 : 1); // 이동 방향이 화면 왼쪽이면 좌우 반전
    const scaleY = opts.scaleY || 1;
    mesh.scale.set(flipSign * h * asp, h * scaleY, 1);
    mesh.rotation.y = yawCam - grp.rotation.y + (opts.spin || 0);
    mesh.rotation.x = opts.lean || 0;
    mesh.rotation.z = opts.roll || 0;
    const flash = Math.max(0, opts.flash || 0);
    const uni = model.uniforms;
    if (uni) {
      // Batch 4 — ShaderMaterial: 틴트·피격 백열(uHitFlash)·불투명도를 uniform 으로 전달
      if (uni.uTint) uni.uTint.value.set(model.tintBase.r, model.tintBase.g, model.tintBase.b);
      if (uni.uHitFlash) uni.uHitFlash.value = Math.min(1, flash * 6);
      if (uni.uOpacity) uni.uOpacity.value = model.opacity != null ? model.opacity : 1;
    } else {
      model.material.color.copy(model.tintBase);
      if (flash > 0) model.material.color.lerp(ACTOR_WHITE, Math.min(0.88, flash * 6));
      model.material.opacity = model.opacity != null ? model.opacity : 1;
    }
  }
  /** v4.7.1 — 3D 관절 액터 갱신(걷기·공격·피격·사망 절차 애니메이션). */
  function updateActor3D(model, opts) {
    if (!model || !model.isActor3D || typeof model.update !== 'function') return;
    try { model.update(animStep || 0, animTime, opts); } catch (e) { /* noop */ }
  }
  function updateActorSprites() {
    if (player.group.visible && !player.hero3d) updateActorSprite(player, { flash: playerObj.anim.hurt > 0 ? playerObj.anim.hurt : 0, lean: player.poseLean || 0, roll: player.poseRoll || 0, spin: player.poseSpin || 0 });
    for (const a of allies) {
      if (a.model && a.model.isActor3D) updateActor3D(a.model, { flash: a.alive && a.flash > 0 ? a.flash : 0, dead: !a.alive });
      else updateActorSprite(a.model, { flash: a.flash > 0 ? a.flash : 0, lean: a.model.poseLean || 0, roll: a.model.poseRoll || 0 });
    }
    for (const en of enemies) {
      if (en.model && en.model.isActor3D) updateActor3D(en.model, { flash: en.alive && en.flash > 0 ? en.flash : 0, dead: !en.alive });
      else updateActorSprite(en.model, { flash: en.flash > 0 ? en.flash : 0, lean: en.model.poseLean || 0, roll: en.model.poseRoll || 0 });
    }
    for (const n of villageNpcs) { if (n && n.isActor3D) updateActor3D(n, { flash: n.flash > 0 ? n.flash : 0 }); else updateActorSprite(n, { flash: 0, lean: n.poseLean || 0, roll: n.poseRoll || 0 }); }
    if (chokoGoddess && !chokoGoddess.v4) updateActorSprite(chokoGoddess.model, { flash: 0, lean: chokoGoddess.model.poseLean || 0, roll: chokoGoddess.model.poseRoll || 0 });
    for (const u of aiUsers) if (u.alive !== false) {
      if (u.model && u.model.isActor3D) updateActor3D(u.model, { flash: u.flash > 0 ? u.flash : 0 });
      else updateActorSprite(u.model, { flash: u.flash > 0 ? u.flash : 0, lean: u.model.poseLean || 0, roll: u.model.poseRoll || 0, rig: !!u.model.rig });
    }
  }

  /* ── Batch 6 — 자동 길찾기 바닥 금빛 안내 링/화살표 ─────────────────── */
  function ensureNavRing() {
    if (navGroup) return navGroup;
    navGroup = new THREE.Group();
    const mkRing = (r0, r1, col, op) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 36), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; navGroup.add(m); return m; };
    const ring = mkRing(0.8, 1.02, 0xffd27a, 0.85);
    const ring2 = mkRing(1.25, 1.34, 0xffb24a, 0.5);
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.85, 4), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    arrow.position.y = 2.1; arrow.rotation.x = Math.PI; navGroup.add(arrow);
    navGroup.userData = { ring, ring2, arrow };
    navGroup.visible = false;
    actorRoot.add(navGroup);
    return navGroup;
  }
  function updateNav(dt) {
    if (!navGroup) return;
    if (!navTarget) { navGroup.visible = false; return; }
    navGroup.visible = true;
    navGroup.position.set(navTarget.x, 0, navTarget.z);
    const ud = navGroup.userData;
    ud.ring.rotation.z += dt * 1.2; ud.ring2.rotation.z -= dt * 0.8;
    const pulse = 1 + Math.sin(time * 5.2) * 0.12;
    ud.ring.scale.setScalar(pulse); ud.ring2.scale.setScalar(2.05 - pulse);
    ud.ring.material.opacity = 0.62 + Math.sin(time * 6) * 0.28;
    ud.ring2.material.opacity = 0.42 + Math.sin(time * 6 + 1.5) * 0.24;
    ud.arrow.position.y = 2.1 + Math.sin(time * 3.4) * 0.24;
    ud.arrow.rotation.y += dt * 1.9;
    if (!reduced && vr() < dt * 8) spawnParticle(navTarget.x + vrange(-0.5, 0.5), 0.15, navTarget.z + vrange(-0.5, 0.5), 0xffd27a, 0.14, 0.8, 0.6, { elev: 1.2, grav: -0.8, tex: TEX.glowWarm });
    // Batch 6 — 플레이어 → 목표 지점까지 이어지는 금빛 점선 빛줄기(Breadcrumb) — 목표가 바뀌면 즉시 따라 이동한다.
    const bdx = navTarget.x - playerObj.x, bdz = navTarget.z - playerObj.z; const bd = Math.hypot(bdx, bdz);
    if (!reduced && bd > 1.4) {
      navTrailT -= dt;
      if (navTrailT <= 0) {
        navTrailT = 0.05;
        for (let i = 1; i <= 3; i += 1) {
          const k = ((time * 0.55 + i / 3) % 1);
          const px = playerObj.x + bdx * k, pz = playerObj.z + bdz * k;
          spawnParticle(px + Math.sin(k * 12 + time) * 0.18, 0.15, pz + Math.cos(k * 10 + time) * 0.18, i % 2 ? 0xffd27a : 0xffe9a8, 0.16, 0.2, 0.7, { elev: 0.9, grav: -0.5, tex: TEX.glowWarm });
        }
      }
    }
  }
  let navTrailT = 0;

  /* ── tickQueue / 페이드 이펙트 ─────────────────────── */
  function updateTickQueue() {
    for (let i = tickQueue.length - 1; i >= 0; i--) {
      if (time >= tickQueue[i].at) {
        const fn = tickQueue[i].fn;
        tickQueue.splice(i, 1);
        fn();
      }
    }
  }

  /* ── 루프 ──────────────────────────────────────────── */
  function update(dt, o = {}) {
    // v4.4 — 히트스탑 분리: 전투 시계·판정(time, dt)은 항상 진행하고,
    // 캐릭터 애니메이션(animStep/animTime)과 VFX·카메라 연출(vfxStep)만 프레임 배율만큼 동결한다.
    animStep = o.animDt != null ? o.animDt : dt;
    vfxStep = o.vfxDt != null ? o.vfxDt : dt;
    animTime += animStep;
    time += dt;
    updatePlayer(dt);
    // ?v=89 (DOT HOLD #1) — 입장 유예 게이트는 tick당 정확히 1회만 갱신한다(플레이어 이동 직후 · 적 어글 루프 진입 전).
    //   이전에는 updateEnemies()의 for(en of enemies) 안에서 호출돼 적 수만큼 소모됐다(24마리×60fps = 0.1초 만에 2초 유예 종료).
    if (entryGate) EntrySafety.updateEntryGate(entryGate, dt, playerObj.x, playerObj.z, attackHeld || (time - lastPlayerAttackT) < 0.25);
    updateAllies(dt);
    updateAllyShots(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateTelegraphs(dt);
    updateTickQueue();
    updateParticles(vfxStep);
    if (impactFx) impactFx.update(vfxStep);
    updateArcFx(vfxStep);
    updateShaderFx(vfxStep);
    updateV47(dt); // v4.7 — 날씨·환경음·빛내림·비네팅·카메라쉐이크·풀/물·전투FX·블롭그림자
    updateV48(dt); // v4.8 — 실사 나무/GPU 잎바람·대기·타겟 외곽선·대시 잔상·발자국
    updateArrows(dt);
    updateAiUsers(dt);
    updateNav(dt);
    if (chokoGoddess && !chokoGoddess.v4) {
      const gm = chokoGoddess.model; const ph = gm.phase || 0;
      gm.body.position.y = 0.02 + Math.abs(Math.sin(time * 1.8 + ph)) * 0.05;
      gm.body.scale.set(1, 1 + Math.sin(time * 2.3 + ph) * 0.03, 1);
      gm.poseRoll = Math.sin(time * 1.3 + ph) * 0.015;
      const ud = gm.group.userData;
      if (ud) {
        ud.pink.rotation.z += dt * 0.7; ud.gold.rotation.z -= dt * 0.45;
        ud.pink.scale.setScalar(1 + Math.sin(time * 2.8) * 0.08);
        ud.gold.scale.setScalar(1 + Math.sin(time * 2.8 + 1.2) * 0.08);
        ud.pink.material.opacity = 0.55 + Math.sin(time * 3.4) * 0.2;
        ud.gold.material.opacity = 0.42 + Math.sin(time * 3.4 + 0.9) * 0.18;
      }
    }
    updateActorSprites();
    // 불꽃·횃불 깜빡임
    for (const fl of flameSprites) {
      const s = fl.userData.scale * (0.9 + Math.sin(time * 9 + fl.userData.seed) * 0.09 + Math.sin(time * 23 + fl.userData.seed * 2) * 0.05);
      fl.scale.set(s * 0.95, s * 1.25, 1);
      fl.position.y = fl.userData.baseY + Math.sin(time * 7 + fl.userData.seed) * 0.04;
    }
    for (const tl of torchLights) tl.light.intensity = tl.base * (0.86 + Math.sin(time * 8.5 + tl.seed) * 0.1 + Math.sin(time * 19 + tl.seed) * 0.05);
    // 횃불 주변 글로우 스프라이트 깜빡임 + 불씨 파티클
    for (const tg of torchGlows) {
      const sc = 2.5 + Math.sin(time * 8 + tg.seed) * 0.3 + Math.sin(time * 21 + tg.seed * 1.7) * 0.14;
      tg.sp.scale.setScalar(sc);
      tg.sp.material.opacity = 0.44 + Math.sin(time * 9 + tg.seed) * 0.12;
    }
    if (!reduced && torchLights.length) {
      for (const tl of torchLights) {
        if (vr() < dt * 5.5) spawnParticle(tl.x + vrange(-0.35, 0.35), tl.y - 0.1 + vrange(-0.08, 0.2), tl.z + vrange(-0.35, 0.35), vr() < 0.5 ? 0xffb050 : 0xff7a2a, 0.12 + vr() * 0.08, 0.7, 0.9 + vr() * 0.5, { elev: 1.8, grav: -1.4, tex: TEX.flame, angle: vr() * 6.28 });
      }
    }
    // 아즈고라스의 거대한 날개 펄럭임
    if (boss && boss.alive && boss.model && boss.model.wings) {
      for (const w of boss.model.wings) {
        w.rotation.y = w.userData.baseY + Math.sin(time * 2.1 + (w.userData.side || 0) * 0.7) * 0.24;
        w.rotation.z = w.userData.baseZ + Math.sin(time * 2.1 + 0.6) * 0.08;
      }
    }
    // 전설 장비 오라 링 펄스 + 불꽃 파티클
    if (player.gearAura) {
      const auraTarget = gearVis.legendary ? (0.32 + Math.sin(time * 3.4) * 0.13) : 0;
      player.gearAura.material.opacity = lerp(player.gearAura.material.opacity, Math.max(0, auraTarget), Math.min(1, dt * 5));
      player.gearAura.rotation.z += dt * 0.6;
      if (gearVis.legendary && !reduced && vr() < dt * 14) {
        const ang = vr() * Math.PI * 2, rr = 0.55 + vr() * 0.5;
        spawnParticle(playerObj.x + Math.cos(ang) * rr, 0.3 + vr() * 0.6, playerObj.z + Math.sin(ang) * rr, vr() < 0.5 ? 0xff8a2a : 0xffd27a, 0.16, 0.9, 0.7, { elev: 1.4, grav: -1.2, tex: TEX.flame });
      }
    }
    if (lavaTex && lavaMesh) { lavaTex.offset.x = (time * 0.012) % 1; lavaTex.offset.y = (time * 0.008) % 1; }
    for (const f of flashLights) { if (f.light.intensity > 0) { f.t += vfxStep; const k = f.t / f.ttl; if (k >= 1) f.light.intensity = 0; else f.light.intensity *= Math.pow(0.03, vfxStep); } }
    // 루프 — 거점 마을 연출 (가옥 굴뚝연기 · v4.1 광장/대장간/선술집/성채/NPC 4인)
    if (floorGroup && floorGroup.userData.smoke) {
      for (const sp of floorGroup.userData.smoke) {
        const u = sp.userData; u.t += dt * u.speed;
        const k = (u.t % 1 + 1) % 1;
        sp.position.set(u.x + Math.sin(time * 0.8 + u.t * 4) * 0.25 * k, u.baseY + k * 3.2, u.z + Math.cos(time * 0.6 + u.t * 3) * 0.2 * k);
        const sc = 0.55 + k * 1.9; sp.scale.set(sc, sc, 1);
        sp.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.42;
      }
    }
    // Batch 5+7 — 거점 마을 에셋 매 프레임 연출(v4.1 광장·대장간·선술집·성채·NPC 4인 + 구 성문·창고). 가까이 가면 브란 망치질·초코 여신 축복 모션
    if (villageAssets) {
      if (villageAssets.bran && villageAssets.bran.state) { const want = villageNear === 'forge' ? 'work' : 'idle'; if (villageAssets.bran.state.anim !== want) villageAssets.bran.setAnim(want, time); }
      if (villageAssets.choko && villageAssets.choko.state && villageAssets.choko.state.anim === 'bless' && time > chokoBlessUntil) villageAssets.choko.setAnim('idle', time);
      for (const k of Object.keys(villageAssets)) { const a = villageAssets[k]; if (a && a.update) a.update(time, dt, camera); }
    }
    // Batch 5 — 야외 사냥 필드 3D 바이옴 연출(불씨·영혼불·용암 맥동·입자·안개)
    if (fieldBiome) fieldBiome.animate(time);
    if (projPool) projPool.update(dt);
    if (villagePortal) {
      // v4.5 — 동쪽 석조 아치 규열 포탈: 소용돌이 원반·링 2개 회전 + 빛기둥 밀동
      const ud = villagePortal.userData;
      if (ud.vr1) ud.vr1.rotation.z += dt * 1.4; if (ud.vr2) ud.vr2.rotation.z -= dt * 2.2;
      if (ud.core) ud.core.rotation.z -= dt * 1.1;
      if (ud.swirlMat) ud.swirlMat.opacity = 0.78 + 0.14 * Math.sin(time * 3.2);
      if (ud.beam) ud.beam.material.opacity = 0.34 + Math.sin(time * 4) * 0.10;
      if (vr() < dt * 12) {
        const ppx = villagePortal.position.x + vrange(-1.3, 1.3), ppz = villagePortal.position.z + vrange(-1.3, 1.3);
        spawnParticle(ppx, 0.35, ppz, vr() < 0.5 ? 0x7fc8ff : 0x6a9bff, 0.24, 0.5, 1.1, { elev: 1.9, grav: -0.4 });
      }
    }
    if (villageNpcs.length) {
      for (const n of villageNpcs) {
        if (n.pause > 0) { n.pause -= dt; continue; }
        const [tx, tz] = n.wp[n.wpi];
        const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
        if (d < 0.15) { n.wpi = (n.wpi + 1) % n.wp.length; n.pause = 0.8 + vr() * 1.6; continue; }
        n.x += (dx / d) * n.speed * dt; n.z += (dz / d) * n.speed * dt;
        n.walk += dt * 6.5;
        n.group.position.set(n.x, 0, n.z);
        n.group.rotation.y = Math.atan2(dx, dz);
        const sw = Math.sin(n.walk) * 0.5;
        n.legL.rotation.x = sw; n.legR.rotation.x = -sw;
        n.body.position.y = Math.abs(Math.sin(n.walk)) * 0.03;
      }
    }
    if (cfg.isVillage && !frozen) {
      let near = null, nearD = Infinity;
      let gateD = Infinity;
      for (const f of villageFacilities) {
        const d = Math.hypot(playerObj.x - f.x, playerObj.z - f.z);
        f.near = d <= f.r + 1.35;
        // v95 — 상호작용점이 겹칠 때(대장간 문·용병 길드·여관 문 등) 가장 가까운 시설을 고른다.
        if (f.near && d <= nearD) { nearD = d; near = f.id; }
        if (f.id === 'gate') gateD = d;
      }
      villageNear = near;
      // 문턱 반경(≈r+0.95m): 밟으면 상호작용 없이 바로 야외 사냥 필드로 출정한다.
      if (gateAutoCd > 0) gateAutoCd = Math.max(0, gateAutoCd - dt);
      const gateFac = villageFacilities.find((f) => f.id === 'gate');
      if (gateFac) {
        const trigR = gateFac.r + 0.95;
        // 문턱 밖에 있으면 곧바로 장전 — 문 한가운데서 마을에 막 도착한 직후의 오발동은 쿨다운(gateAutoCd)이 막는다.
        if (!gateAutoArmed && gateD > trigR + 0.12) gateAutoArmed = true;
        if (gateAutoArmed && gateAutoCd <= 0 && gateD <= trigR && !died) {
          // 콜백이 false 를 돌려주면 소비하지 않는다(온보딩 1단계처럼 잠시 양보해야 하는 경우).
          let handled = true;
          try { handled = opts.onVillageGateWalk ? opts.onVillageGateWalk({ x: gateFac.x, z: gateFac.z, dist: +gateD.toFixed(2) }) : false; } catch (e) { handled = true; }
          if (handled !== false) { gateAutoArmed = false; gateAutoCd = 2.2; }
        }
      }
    } else if (cfg.isField && fieldGate) {
      fieldGate.near = Math.hypot(playerObj.x - fieldGate.x, playerObj.z - fieldGate.z) <= fieldGate.r + 1.2;
      villageNear = fieldGate.near ? 'field_gate' : null;
      if (fieldGate.portalMesh) fieldGate.portalMesh.material.opacity = 0.28 + Math.sin(time * 3.2) * 0.1;
      if (fieldGate.ring) fieldGate.ring.rotation.z += dt * 0.6;
    } else villageNear = null;
    // 포탈 회전·활성
    if (portalGroup) {
      if (portalActive) {
        portalGroup.visible = true;
        portalRing.rotation.z += dt * 2.2;
        portalBeam.material.opacity = 0.65 + Math.sin(time * 4) * 0.2;
        portalGroup.userData.light.intensity = 3.5;
        playerLight.intensity = 1.35;
      } else portalGroup.visible = false;
    }
    // 드롭 오브젝트 보빙·라벨 투영
    // 핫픽스 — 보스 격파 후 전리품 자석 흡입: 3.4초 동안 거리와 무관하게 모든 바닥 전리품을 플레이어로 끌어당겨 100% 회수한다.
    const bossLootPhase = isBossLootPhase();
    if (bossLootPhase && bossSuctionT >= 0) bossSuctionT = Math.max(0, bossSuctionT - dt);
    for (const d of dropObjs.values()) {
      d.t += dt;
      // Batch 3 물리 — 전리품 스폰 바운스(physics3d.stepLootBounce): 포물선으로 튀어 오른 뒤 2~3회 바운스 후 정착
      if (d.phys && !d.phys.rest) {
        const lr = Physics.stepLootBounce(d.phys, dt, { gravity: 20, ground: 0, restitution: 0.44, maxBounces: 3 });
        d.group.position.set(d.phys.x, d.phys.y, d.phys.z);
        d.x = d.phys.x; d.z = d.phys.z;
        if (lr.bounced) spawnParticle(d.x, 0.12, d.z, 0xffe08a, 0.16, 1.8, 0.25, { grav: 5 });
        if (lr.rest) { d.group.position.y = 0; }
      }
      // 핫픽스 — 보스 전리품 자석 흡입(바운스 중에도 적용). 흡입 시간이 끝나면 남은 드롭도 즉시 회수한다.
      if (bossLootPhase && !frozen && !died && rt) {
        const bdx = playerObj.x - d.x, bdz = playerObj.z - d.z;
        const bd = Math.hypot(bdx, bdz);
        if (bd <= 1.2 || bossSuctionT <= 0) {
          if (!d.bossPickT || time - d.bossPickT > 0.15) { d.bossPickT = time; onIntent({ type: 'DUNGEON_PICKUP', dropId: d.id || null }); }
        } else {
          const step = Math.min(1, (bd - 0.6) * dt * 9.0);
          d.x += bdx * step; d.z += bdz * step;
          if (d.phys) { d.phys.x = d.x; d.phys.z = d.z; }
          d.group.position.x = d.x; d.group.position.z = d.z;
          if (vr() < dt * 26) spawnParticle(d.x + vrange(-0.2, 0.2), 0.5 + vr() * 0.4, d.z + vrange(-0.2, 0.2), d.grade === 'legendary' ? 0xffa53a : 0xffe08a, 0.16, 1.4, 0.3, { grav: -1 });
        }
      } else if (!frozen && !died && rt && (!d.phys || d.phys.rest)) {
        // Batch 5 — 자석 자동 루팅: 반경 4.5m 안 드롭은 플레이어 쪽으로 부드럽게 끌려와 0.95m 이내에서 자동 획득
        const mdx = playerObj.x - d.x, mdz = playerObj.z - d.z;
        const md = Math.hypot(mdx, mdz);
        if (md <= MAGNET_RADIUS && md > 0.001) {
          if (md <= 0.95) {
            if (!d.pickT || time - d.pickT > 0.35) { d.pickT = time; onIntent({ type: 'DUNGEON_PICKUP', dropId: d.id || null }); }
          } else {
            const pull = (5.5 + (MAGNET_RADIUS - md) * 3.2) * dt;
            const step = Math.min(1, pull / md);
            d.x += mdx * step; d.z += mdz * step;
            d.group.position.x = d.x; d.group.position.z = d.z;
            if (d.phys) { d.phys.x = d.x; d.phys.z = d.z; }
            if (vr() < dt * 18) spawnParticle(d.x + vrange(-0.2, 0.2), 0.5 + vr() * 0.4, d.z + vrange(-0.2, 0.2), d.grade === 'legendary' ? 0xffa53a : 0xffe08a, 0.16, 1.2, 0.3, { grav: -1 });
          }
        }
      }
      if (d.itemMesh) { d.itemMesh.rotation.y += dt * 1.8; d.itemMesh.position.y = 0.62 + Math.sin(d.t * 2.4) * 0.12; }
      d.beam.material.opacity = (d.grade === 'legendary' ? 0.85 : 0.55) + Math.sin(d.t * 5) * 0.12;
      if (d.grade === 'legendary' && vr() < dt * 22) spawnParticle(d.x + vrange(-0.35, 0.35), 0.2, d.z + vrange(-0.35, 0.35), 0xff8a2a, 0.24, 0.6, 0.7, { tex: TEX.flame, elev: 1.8, grav: -0.2 });
      if (d.labelEl) {
        const sc = projectToScreen(d.x, (d.grade === 'legendary' ? 2.9 : 2.2) + Math.sin(d.t * 2) * 0.07, d.z);
        if (sc.visible) {
          d.labelEl.style.transform = `translate(-50%,-100%) translate(${sc.x.toFixed(1)}px, ${sc.y.toFixed(1)}px)`;
          d.labelEl.style.opacity = '1';
        } else d.labelEl.style.opacity = '0';
      }
    }
    // 플로팅 숫자 투영
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      const k = f.t / f.ttl;
      if (k >= 1) { clearNode(f.el); floats.splice(i, 1); continue; }
      f.pos.y += dt * (0.9 - k * 0.4);
      const sc = projectToScreen(f.pos.x, f.pos.y, f.pos.z);
      f.el.style.transform = `translate(-50%,-50%) translate(${sc.x.toFixed(1)}px, ${sc.y.toFixed(1)}px) scale(${(0.8 + Math.min(1, k * 5) * 0.25).toFixed(2)})`;
      f.el.style.opacity = String(k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.4) : 1);
    }
    // 핫픽스 — 《템빨》 마을처럼 수직 탑뷰로 바닥만 보지 않고 건물 지붕 너머 하늘·원경이 살짝 걸리는 쿼터뷰:
    //  피치 40° → 25° 로 낮추고 거리를 마을 21.5m·던전/필드 23.0m(v91) · 보스 생존 28.5m·사망 후 23.0m(+ 모바일 세로 +2.25m)로 넓혔다.
    //  빌보드(actorYawCam)는 카메라 요를 그대로 바라본다.
    const leadX = playerObj.faceX * 1.0, leadZ = playerObj.faceZ * 1.0 - 0.35;
    // ?v=89 — 보스방 프레이밍: 보스가 살아 있는 동안 시선을 보스 쪽으로 약간 당겨 거대 보스의 머리·뿔까지 화면에 넣는다.
    const BOSS_FOCUS = !!(cfg && cfg.isBoss && boss && boss.alive);
    bossCamFocus = BOSS_FOCUS;
    const bossBiasX = BOSS_FOCUS ? (boss.x - playerObj.x) * BOSS_FOCUS_V89.bias : 0;
    const bossBiasZ = BOSS_FOCUS ? (boss.z - playerObj.z) * BOSS_FOCUS_V89.bias : 0;
    const tx = cfg.isVillage ? playerObj.x * 0.82 : playerObj.x + leadX + bossBiasX;
    const tz = cfg.isVillage ? playerObj.z * 0.8 - 0.5 : playerObj.z + leadZ + 0.45 + bossBiasZ;
    camTarget.x = lerp(camTarget.x, tx, Math.min(1, dt * 3.2));
    camTarget.z = lerp(camTarget.z, tz, Math.min(1, dt * 3.2));
    // ?v=93 — 원테이크 진입 카메라 워킹(1.1s ease-out 하강·줌인) + 보스방 최초 조우 슬림 레터박스 갱신
    const INTRO_V93 = v93StepEntry(dt);
    const introOn = !!(INTRO_V93 && INTRO_V93.active);
    v93UpdateBossIntro(dt);
    // 핫픽스 — 마을·야외 필드: 수직 FOV 48° + 피치 18° + 시선 고도 2→6m 로 넓혀 건물 지붕 너머 하늘·원경이 살짝 걸린다.
    //  실내 던전·보스방은 완만한 30°를 유지해 벽·제단 너머가 보이지 않게 하고, v91 에서 수직 FOV 40°→44° 로 넓혀 쿼터뷰 답답함을 줄인다.
    const OUTDOOR_VIEW = !!(cfg && (cfg.isVillage || cfg.isField));
    const wantFov = (OUTDOOR_VIEW ? 48 : 44) + (introOn ? INTRO_V93.fovDelta : 0);
    if (Math.abs(camera.fov - wantFov) > 0.01) { camera.fov = wantFov; camera.updateProjectionMatrix(); }
    const PORTRAIT_VIEW = camera.aspect < 0.8;
    // v4.8.3 (?v=79) — 사용자 회전(요 360° · 피치 클램프) + 관성 감쇠 + 핀치/휠 줌
    camView.outdoor = OUTDOOR_VIEW;
    const _lim = camPitchLimits(OUTDOOR_VIEW);
    if (!camView.dragging) {
      if (Math.abs(camView.yawVel) > 0.0006 || Math.abs(camView.pitchVel) > 0.0006) {
        camView.yaw += camView.yawVel * dt; camView.pitch = clamp(camView.pitch + camView.pitchVel * dt, _lim.min, _lim.max);
        const damp = Math.exp(-dt * 5.2);
        camView.yawVel *= damp; camView.pitchVel *= damp;
      }
    } else { camView.pitch = clamp(camView.pitch, _lim.min, _lim.max); }
    const kView = 1 - Math.exp(-dt * (camView.dragging ? 18 : 9));
    camView.smYaw += (camView.yaw - camView.smYaw) * kView;
    camView.smPitch += (camView.pitch - camView.smPitch) * kView;
    const CAM_PITCH_DEG = clamp(_lim.baseDeg + camView.smPitch * 180 / Math.PI, _lim.baseDeg + _lim.min * 180 / Math.PI, _lim.baseDeg + _lim.max * 180 / Math.PI);
    const CAM_PITCH = CAM_PITCH_DEG * Math.PI / 180;
    const CAM_YAW_RATIO = 0.68; // 기본 쿼터뷰 비율(참고값 — 실제 카메라 방위는 CAM_YAW0 + camView.smYaw)
    const camZoomMult = CAM_ZOOM_MULT[camZoomLevel] || 1.0;
    // 핫픽스 — 캐릭터가 답답하게 꽉 차지 않게 거리 확대 + 모바일 세로 화면은 +2.25m 여유
    const NARROW_VIEW = MOBILE_TIER || camera.aspect < 0.8;
    const CAM_DIST_EXTRA = NARROW_VIEW ? 2.25 : 0;
    // v91 — 쿼터뷰 줌 아웃(디아블로·POE류 기준): 던전/필드 20.5→23.0m · 마을 21.5m 유지 · 보스 생존 28.5m 유지(v89 프레이밍) · 보스 사망 후 22.5→23.0m
    //  모바일 가로(짧은 변 ≤ 520px · 가로비 ≥ 1.6)는 세로 시야가 좁아 답답하므로 거리 +9% 여유를 더한다.
    const _cw = canvas.clientWidth || (typeof window !== 'undefined' && window.innerWidth) || 0;
    const _ch = canvas.clientHeight || (typeof window !== 'undefined' && window.innerHeight) || 0;
    const MOBILE_LANDSCAPE = !!MOBILE_TIER && camera.aspect >= 1.6 && Math.min(_cw || 1e9, _ch || 1e9) <= 520;
    const CAM_DIST_LANDSCAPE = MOBILE_LANDSCAPE ? 1.09 : 1.0;
    const CAM_DIST_BASE = (cfg.isBoss ? (BOSS_FOCUS ? BOSS_FOCUS_V89.dist : 23.0) : cfg.isVillage ? 21.5 : 23.0) + CAM_DIST_EXTRA;
    const CAM_DIST = clamp(CAM_DIST_BASE * camZoomMult * camView.distM * CAM_DIST_LANDSCAPE, CAM_ZOOM_MIN, CAM_ZOOM_MAX);
    // 가까이 줌인하면 시선 고도를 낮춰 영웅을 화면 중앙에 둔다(기본 거리 21.5 → 6.0 유지)
    const CAM_LOOK_Y = OUTDOOR_VIEW ? clamp(2.4 + (CAM_DIST - CAM_ZOOM_MIN) * 0.28, 2.4, 6.0) : (BOSS_FOCUS ? BOSS_FOCUS_V89.lookY : 2.5);
    const lookX = camTarget.x * WORLD_SCALE, lookY = CAM_LOOK_Y + (introOn ? INTRO_V93.lookLift : 0), lookZ = camTarget.z * WORLD_SCALE - 0.8;
    const camHoriz = CAM_DIST * Math.cos(CAM_PITCH), camVert = CAM_DIST * Math.sin(CAM_PITCH);
    const _yaw = CAM_YAW0 + camView.smYaw, _yux = Math.sin(_yaw), _yuz = Math.cos(_yaw);
    const _followK = Math.min(1, dt * (camView.dragging ? 9.0 : 3.2));
    camPos.x = lerp(camPos.x, lookX + camHoriz * _yux, _followK);
    camPos.z = lerp(camPos.z, lookZ + camHoriz * _yuz, _followK);
    camPos.y = lerp(camPos.y, Math.max(1.2, lookY + camVert), Math.min(1, dt * 2.5));
    if (shake > 0) {
      shake = Math.max(0, shake - vfxStep * 1.8);
      const s = reduced ? 0 : shake * 0.35;
      camera.position.set(camPos.x + Math.sin(time * 61) * s, camPos.y + Math.cos(time * 53) * s, camPos.z + Math.sin(time * 47) * s);
    } else {
      camera.position.copy(camPos);
    }
    // ?v=93 — 진입 워킹: 높은 하늘 + 먼 뒤쪽에서 마을/성소로 스르륵 내려앉는 오프셋(첫 화면 컷 최소화)
    if (introOn) {
      camera.position.x += _yux * INTRO_V93.back;
      camera.position.z += _yuz * INTRO_V93.back;
      camera.position.y += INTRO_V93.lift;
    }
    camera.lookAt(lookX, lookY, lookZ);
    // v4.7 — 전투 FX 카메라 리그(미세 흔들림·롤)를 기본 카메라 위에 합성
    if (V47.camRig) {
      try {
        const sh = V47.camRig.getShake();
        if (sh.x || sh.y || sh.roll) { camera.position.x += sh.x; camera.position.y += sh.y; camera.rotateZ(sh.roll); }
      } catch (e) { /* noop */ }
    }
    // 핫픽스 — 스카이돔을 카메라 위치에 고정(원근·근접 클리핑 없이 배경으로만 깔림)
    if (V47.sky && V47.sky.mesh.visible) { try { V47.sky.mesh.position.copy(camera.position); } catch (e) { /* noop */ } }
    // v4.8 — 카메라 벽 클램프용 시선·희망 위치 스냅샷(월드 좌표)
    V48.camLook = { x: lookX, y: lookY, z: lookZ };
    V48.camDesired = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    camInfo.dist = CAM_DIST; camInfo.pitchDeg = CAM_PITCH_DEG; camInfo.yawRatio = CAM_YAW_RATIO; camInfo.zoom = camZoomLevel; camInfo.distBase = CAM_DIST_BASE; camInfo.zoomMult = camZoomMult;
    camInfo.distExtra = CAM_DIST_EXTRA; camInfo.landscapeMult = CAM_DIST_LANDSCAPE; camInfo.mobileLandscape = MOBILE_LANDSCAPE; camInfo.narrowView = NARROW_VIEW; camInfo.portraitView = PORTRAIT_VIEW; camInfo.outdoorView = OUTDOOR_VIEW; camInfo.fov = camera.fov;
    camInfo.yawDeg = +((_yaw * 180 / Math.PI + 360) % 360).toFixed(1); camInfo.userYawDeg = +(camView.yaw * 180 / Math.PI).toFixed(1); camInfo.userPitchDeg = +(camView.pitch * 180 / Math.PI).toFixed(2); camInfo.distM = +camView.distM.toFixed(3); camInfo.pitchMin = +(_lim.baseDeg + _lim.min * 180 / Math.PI).toFixed(1); camInfo.pitchMax = +(_lim.baseDeg + _lim.max * 180 / Math.PI).toFixed(1); camInfo.rotating = !!camView.dragging;
  }
  const camInfo = { dist: 23.0, pitchDeg: 18, yawRatio: 0.68, zoom: 2, distBase: 23.0, zoomMult: 1.0, distExtra: 0, landscapeMult: 1.0, mobileLandscape: false, narrowView: false, portraitView: false, outdoorView: false, fov: 44, yawDeg: 34.2, userYawDeg: 0, userPitchDeg: 0, distM: 1, pitchMin: 10, pitchMax: 56, rotating: false };

  function telemetryRealSec() {
    return Math.max(0, telemetry.realAccum || 0);
  }

  function makeHudSnapshot() {
    const bossAlive = boss && boss.alive;
    const cds = {};
    for (const sk of [...classList, Rules.DUNGEON_SKILLS[0], Rules.DUNGEON_SKILLS[5], Rules.MANA_POTION]) {
      const until = rt && rt.cds ? rt.cds[sk.id] || 0 : 0;
      cds[sk.id] = sk.cd > 0 ? clamp((until - time) / sk.cd, 0, 1) : 0;
    }
    const target = (lastHitTarget && time - lastHitT < 4 && lastHitTarget.alive) ? lastHitTarget : null;
    const run = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null;
    const party = [{ id: 'asel', name: '아셀', role: '길드장 · 전사', hp: rt ? Math.max(0, Math.round(rt.hp)) : 0, maxHp: rt ? rt.maxHp : 1, alive: !died, color: '#c8322a' }];
    for (const a of allies) {
      party.push({ id: a.id, name: a.name, role: (a.spec && a.spec.role) || (a.id === 'lia' ? '원거리 · 약점 간파' : '전위 탱커'), hp: Math.max(0, Math.round(a.hp)), maxHp: a.maxHp, alive: a.alive, ai: a.ai, story: !!(a.spec && a.spec.story), icon: a.spec ? a.spec.icon : null, color: a.id === 'lia' ? '#4a7fd8' : a.id === 'korban' ? '#c9a44a' : '#b07ad8' });
    }
    return {
      hp: rt ? Math.round(rt.hp) : 0, maxHp: rt ? rt.maxHp : 1,
      mp: rt ? Math.round(rt.mp) : 0, maxMp: rt ? rt.maxMp : 1,
      cds, potions: rt ? { ...rt.potions } : { hp: 0, mp: 0 },
      dodgeCd: +clamp((dodgeReadyAt - time) / DODGE_CD, 0, 1).toFixed(3),
      buff: rt && rt.buffUntil > time ? Math.ceil(rt.buffUntil - time) : 0,
      shield: rt && rt.shield > 0 && rt.shieldUntil > time ? Math.round(rt.shield) : 0,
      party,
      floor: cfg.floor, floorId: cfg.id, floorName: cfg.name, floorEn: cfg.en, theme: cfg.theme, isBoss: cfg.isBoss,
      kills: run ? run.killed : 0, clearTarget: run && run.field != null ? Rules.clearTargetForRun(run) : Rules.floorClearTarget(cfg.floor),
      floorCleared: !!(run && run.floorCleared), portalActive,
      bossDefeated: !!(run && run.bossDefeated), victory: !!(run && run.victory), defeated: !!(run && run.defeated),
      boss: bossAlive ? { hpPct: boss.hp / boss.maxHp, hp: Math.round(boss.hp), maxHp: boss.maxHp, enraged: boss.enraged } : null,
      target: target ? { en: target.def.en, ko: target.def.ko, lvl: target.def.lvl, hpPct: target.hp / target.maxHp, elite: !!target.def.elite, boss: !!target.def.boss } : null,
      minimap: {
        bounds: cfg.bounds, floor: cfg.floor,
        player: { x: playerObj.x, z: playerObj.z, fx: playerObj.faceX, fz: playerObj.faceZ },
        enemies: enemies.filter((e) => e.alive).map((e) => ({ x: e.x, z: e.z, type: e.type, boss: !!e.def.boss, elite: !!e.def.elite })),
        drops: [...dropObjs.values()].map((d) => ({ x: d.x, z: d.z, grade: d.grade })),
        portal: cfg.portal ? { x: cfg.portal.x, z: cfg.portal.z, active: portalActive } : null,
      },
      isVillage: !!cfg.isVillage,
      villageNear,
      village: cfg.isVillage ? villageFacilities.map((f) => ({ id: f.id, name: f.name, sub: f.sub, icon: f.icon, hint: f.hint, x: f.x, z: f.z, y: f.y, near: f.near })) : null,
      enemiesAlive: enemies.filter((e) => e.alive).length,
      dropsOnGround: dropObjs.size,
      frozen, uiPaused, died, time, presentationTime, entryGate: entryGate ? { graceT: +entryGate.graceT.toFixed(2), unlocked: !!entryGate.unlocked } : null,
    };
  }

  /** v4.8 루프가 없을 때(또는 실패 시)의 기존 프레임 경로 — v4.4~v4.7 그대로 */
  function legacyFrameStep(dt) {
    if (rt) {
      if (!frozen) {
        const hs = stepHitstop(hitstopT, V48.lastRawDt);
        hitstopT = hs.hitstopT;
        let v93h = null;
        if (V93.hitfeel) { try { v93h = V93.hitfeel.step(V48.lastRawDt); } catch (e) { v93h = null; } }
        if (v93h) {
          V48.shakeX = v93h.shakeX || 0; V48.shakeY = v93h.shakeY || 0;
          update(dt, { animDt: v93h.animDt, vfxDt: v93h.particleDt });
          try { V93.hitfeel.updateFx(v93h.particleDt); } catch (e) { /* noop */ }
        } else update(dt, { animDt: dt * hs.scale, vfxDt: dt * hs.scale });
      } else {
        // ?v=89 (DOT HOLD #2) — v48SubActors 와 같은 규칙: 정지 중 전투 시계 0 · 연출 시계만 ×0.4.
        time += combatClockDt(dt, true);
        presentationTime += presentationClockDt(dt, true);
        updateParticles(dt * 0.5);
        if (impactFx) impactFx.update(dt * 0.5);
        updateArcFx(dt * 0.5);
        updateShaderFx(dt * 0.5);
        try { if (V93.hitfeel) V93.hitfeel.updateFx(dt * 0.5); } catch (e) { /* noop */ }
      }
      hudTimer += dt;
      if (hudTimer >= 0.066) { hudTimer = 0; onHud(makeHudSnapshot()); }
    }
    renderFrameWithOpt();
    renders += 1;
    if (V49.bridge) { try { V49.bridge.render(renderer); } catch (e) { V49.lastErr = 'render:' + String(e && e.message || e); } }
    if (V47.vignette) {
      try { V47.vignette.render(renderer); } catch (e) { try { V47.vignette.dispose(); } catch (e2) { /* noop */ } V47.vignette = null; }
    }
    if (V47.governor && !V47.forcedTier) {
      try { const tier = V47.governor.update(V48.lastRawDt * 1000); if (tier && tier !== V47.tier) applyQualityTier(tier); } catch (e) { /* noop */ }
    }
  }
  function frame(now) {
    if (!active) return;
    raf = requestAnimationFrame(frame);
    const rawDt = Math.max(0, (now - lastT) / 1000 || 0);
    const dt = Math.min(0.05, Math.max(0.001, rawDt || 0.016));
    lastT = now;
    frames += 1;
    V48.lastRawDt = rawDt || 0.016;
    try { if (townPortalFx) stepTownPortalFx(dt); } catch (e) { /* noop */ }
    // Batch 4 — 실경과 타이머(물리 프레임 dt 상한과 분리 · 프리즈/숨김 탭/층 로딩 제외)
    if (rt && telemetry.active && !frozen && !died && typeof document !== 'undefined' && document.visibilityState !== 'hidden' && rawDt > 0) {
      telemetry.realAccum += rawDt;
    }
    if (rt) {
      // v4.7 — CORE v4.6 엔진 클록: 히트스탑·일시정지·탭 복귀 기준선을 3종 시계로 분리 기록
      if (V47.clock) { try { V47.clock.setPaused(frozen); if (!frozen && hitstopT > 0) V47.clock.hitstop(hitstopT); V47.clock.step(now); } catch (e) { /* noop */ } }
    }
    // v4.8 — 통합 프레임 오케스트레이터: combatFeel(10)→actors(20)→particles(30)→spatialUI(40)→audio(50)→render(60).
    //   히트스톱 dt 분배·서브시스템 프로파일·p95 프레임 예산 초과 시 자동 티어 다운스케일. 실패 시 기존 경로 폴백.
    if (V48.loop && rt) {
      let ok = false;
      try { V48.frame = V48.loop.step(dt); ok = !!V48.frame; } catch (e) { V48.lastErr = 'loopStep:' + String(e && e.message || e); ok = false; }
      if (!ok) legacyFrameStep(dt);
    } else {
      legacyFrameStep(dt);
    }
    // ?v=93 — ASTRA 모바일 최적화: GPU 표본 수집·부하 압력 갱신·Post-FX 예산 재계획(30프레임 주기 · 실패 무해).
    if (V93.opt) { try { V93.opt.update(dt); } catch (e) { V93.lastErr = 'upd:' + String(e && e.message || e); } }
  }

  /* ── 상태 동기화(스토어 → 엔진) ─────────────────────── */
  function syncState(state) {
    lastState = state;
    const dg = state && state.rpg && state.rpg.dungeon;
    const run = dg ? dg.activeRun : null;
    if (!run || state.phase !== 'DUNGEON') return;
    const ps = Rules.playerStats(state);
    const clsNow = ps.heroClass || 'warrior';
    const genderNow = Rules.heroGenderOf(state);
    if (clsNow !== curHeroClass || genderNow !== curHeroGender || !classList.length) applyHeroClass(clsNow, genderNow);
    // Batch 2 — 장비 착용/교체 → 3D 외형(무기 종류·등급 색·오라·투구·견갑)을 실시간 갱신, 동료 합류는 즉시 소환
    applyEquipmentVisual(state);
    const key = [ps.maxHp, ps.maxMp, ps.atk, ps.def, Math.round(ps.crit * 1000), Math.round(ps.moveSpeed * 100), clsNow].join('|');
    if (!rt || key !== statsKey) {
      statsKey = key;
      if (!rt || !currentRunId) rt = Rules.createRuntime(ps); else Rules.refreshRuntimeStats(rt, ps);
      stats = ps;
    }
    if (currentRunId !== run.id) {
      currentRunId = run.id;
      autoHunt = false;
      currentFloor = run.floor;
      gateAutoArmed = false; gateAutoCd = 1.2;
      buildFloorFor(run.floor, { fullReset: true });
      rt = Rules.createRuntime(ps);
      portalConsumed = false;
      portalActive = false;
      telemetry.runId = run.id; telemetry.baseTime = run.floor >= 1 ? time : 0;
      telemetry.realAccum = 0; telemetry.active = run.floor >= 1 && !run.victory && !run.defeated;
    } else if (currentFloor !== run.floor) {
      // Batch 5 — Dot #139 보완: 포탈 왕복(같은 원정 ID · 층 0↔N)에서 시련 계측 시간을 초기화하지 않는다.
      // 마을(floor 0)에서는 계측만 멈추고, 같은 원정으로 복귀하면 누적 시간(realAccum)을 이어간다.
      // 새 원정(새 run.id)일 때만 위 분기에서 0으로 리셋된다.
      if (currentFloor === 0 && run.floor >= 1) {
        telemetry.baseTime = time;
        telemetry.active = !run.victory && !run.defeated;
      }
      if (run.floor === 0) { telemetry.active = false; }
      currentFloor = run.floor;
      if (run.floor === 0) autoHunt = false;
      gateAutoArmed = false; gateAutoCd = 1.2;
      if (rt) {
        rt.hp = Math.min(rt.maxHp, Math.round(rt.hp + rt.maxHp * 0.3));
        rt.mp = Math.min(rt.maxMp, Math.round(rt.mp + rt.maxMp * 0.5));
        rt.potions = { hp: Rules.POTION_CHARGES, mp: Rules.POTION_CHARGES };
        rt.cds = {}; rt.buffUntil = 0; rt.shield = 0; rt.shieldUntil = 0;
      }
      buildFloorFor(run.floor, { keepRuntime: true });
      portalConsumed = false;
      portalActive = false;
    }
    // 핫픽스 — 보스 격파 후 전리품 자석 흡입 타이머: 보스가 쓰러지면 3.4초 카운트다운 시작(승리/패배로 끝나면 정지)
    const bossLootPhase = !!(run.bossDefeated && !run.victory && !run.defeated);
    if (bossLootPhase) {
      if (bossSuctionT < 0) bossSuctionT = BOSS_SUCTION_SEC;
    } else {
      bossSuctionT = -1;
    }
    // 층 클리어 → 포탈 열림
    const shouldPortal = !!(run.floorCleared && cfg.portal && !run.victory && !run.defeated);
    if (shouldPortal && !portalActive) {
      portalActive = true;
      if (portalGroup && cfg.portal) {
        portalGroup.visible = true;
        spawnRing(cfg.portal.x, cfg.portal.z, 2.0, 0x59c8ff, 0.6);
        burst(cfg.portal.x, 1.2, cfg.portal.z, 16, 0x7fd4ff, { size: 0.3, speed: 3, ttl: 0.7, grav: -1 });
      }
      onSfx('portal');
      floatText(cfg.portal.x, 2.6, cfg.portal.z, '심연의 포탈이 열렸다', 'portal');
    }
    // 드롭 동기화
    syncDrops(run);
    // 동료 순차 합류(리아·코르반) — 명부가 바뀌었으면 즉시 리스폰
    refreshAllies(state);
    // 승리/패배 시 정지
    if (run.victory || run.defeated) { frozen = true; telemetry.active = false; }
    else if (!died) frozen = resolveEngineFrozen({ uiPaused, forced: forcedFrozen, died });
  }

  function enter(state) {
    active = true;
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    resize();
    syncState(state);
    // ?v=93 — 첫 화면(마을/성소)은 즉시 컷 대신 원테이크 진입 카메라 워킹(스킵·입력 즉시 해제·reduced-motion 즉시 완료).
    try { v93StartEntryCinematic('enter'); } catch (e) { V93.lastErr = 'entryEnter:' + String(e && e.message || e); }
  }
  function leave() {
    active = false;
    cancelAnimationFrame(raf); raf = 0;
    hitstopT = 0; animStep = 0; vfxStep = 0;
    resetMoveSlow(playerObj.moveSlow); // 퇴장 시 타격 이동 감속 타이머 초기화
    if (impactFx) impactFx.reset(); // 활성 임팩트 슬롯만 초기화(풀은 재사용)
    try { v93ResetEntry('leave'); } catch (e) { /* noop */ }
    try { if (V93.hitfeel) V93.hitfeel.resetFx(); } catch (e) { /* noop */ }
    for (const f of floats) clearNode(f.el); floats.length = 0;
    for (const d of dropObjs.values()) clearNode(d.labelEl);
    // ?v=89 (DOT RECHECK #7993559286) — 퇴장 시 marker 감시자·리스너 명시 해제(재입장 시 첫 프레임에 재부착). 캐시도 비운다.
    try { disposeMarkerRectWatchers(); } catch (e) { /* noop */ }
    try { invalidateMarkerRects('leave'); } catch (e) { /* noop */ }
  }

  /* ── 디버그·QA ─────────────────────────────────────── */
  function debug() {
    // v4.9/v87 브리지 debug 는 무거우므로 한 번만 계산해 v49 · v87 이 공유한다.
    let v49Dbg = null;
    try { v49Dbg = V49.bridge ? V49.bridge.debug() : { error: V49.lastErr || 'not-created' }; } catch (e) { v49Dbg = { error: String(e && e.message || e) }; }
    return {
      active, frozen, died, floor: cfg.floor, floorId: cfg.id, theme: cfg.theme, mem: { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries },
      townV43: { heroGlow: !!(heroGlow && heroGlow.group && heroGlow.group.visible), heroHalo: !!(heroGlow && heroGlow.halo && heroGlow.halo.visible), shadowMap: !!renderer.shadowMap.enabled, dpr: renderer.getPixelRatio(), pixelRatioCap: PIXEL_RATIO_CAP, glAntialias: !!(renderer.getContext().getContextAttributes() || {}).antialias, glPreserve: !!(renderer.getContext().getContextAttributes() || {}).preserveDrawingBuffer, rtHalfFloat: !!(composerRT && composerRT.texture && composerRT.texture.type === THREE.HalfFloatType), rtSamples: composerSamples, rtProbe, rtComplete: rtProbe === 'complete', rtProbeStatus, bloomActive: !!(composer && bloom && !basicFallback), bloomRes: bloom && bloom.renderTargetBright ? [bloom.renderTargetBright.width, bloom.renderTargetBright.height] : null, shaderFogVis: !!(shaderFx.fogGroup && shaderFx.fogGroup.visible), mistVisible: !!(villageAssets && villageAssets.plaza && villageAssets.plaza.parts && villageAssets.plaza.parts.fog && villageAssets.plaza.parts.fog.visible), townVisible: !!(villageAssets && villageAssets.town && villageAssets.town.group && villageAssets.town.group.visible) }, heroClass: curHeroClass, heroGender: curHeroGender, classSkills: classList.map((s) => s.id), fallbackBasic: basicFallback, townPortal: townPortalFx ? { active: true, t: +townPortalFx.t.toFixed(2), dur: townPortalFx.dur, x: +townPortalFx.x.toFixed(2), z: +townPortalFx.z.toFixed(2) } : { active: false }, invuln: +(Math.max(0, (playerObj.invuln || 0) - time)).toFixed(2), rolling: !!roll, dodgeReady: +(Math.max(0, dodgeReadyAt - time)).toFixed(2),
      // Batch 3 — 2.5D 스프라이트 빌보드 · 경량 3D 물리 · AI 모험가 · 시련 계측
      sprites: { player: player.spriteKey, playerBillboard: !!player.billboard && !player.hero3d, hero3d: player.hero ? player.hero.debug() : null, allies: allies.map((a) => a.model.spriteKey), enemies: [...new Set(enemies.map((e) => e.model.spriteKey))], npcs: villageNpcs.length, aiUsers: [...new Set(aiUsers.map((u) => u.model.spriteKey))] },
      // v4.7.1 — 전 액터 3D 교체 검증: 2D 빌보드가 한 명도 남지 않았는지(spriteMesh 없는 isActor3D) + 종류별 통계
      actors3D: {
        enabled: true,
        allies: allies.map((a) => ({ kind: a.model.actorKind, billboard: !!a.model.billboard, height: +(a.model.height || 0).toFixed(2), stats: a.model.stats || null })),
        enemies: [...new Set(enemies.map((e) => e.model.actorKind))],
        npcs: villageNpcs.map((n) => ({ kind: n.actorKind, role: n.role || null, billboard: !!n.billboard, height: +(n.height || 0).toFixed(2), stats: n.stats || null, x: +(n.x || 0).toFixed(2), z: +(n.z || 0).toFixed(2) })),
        aiUsers: aiUsers.map((u) => ({ kind: u.model.actorKind, billboard: !!u.model.billboard, height: +(u.model.height || 0).toFixed(2), x: +u.x.toFixed(2), z: +u.z.toFixed(2) })),
        billboardsLeft: (allies.filter((a) => a.model.billboard).length + enemies.filter((e) => e.model.billboard).length + villageNpcs.filter((n) => n.billboard).length + aiUsers.filter((u) => u.model && u.model.billboard).length),
        actorScale: ACTOR_SCALE_ALL,
      },
      physics: { world: !!physWorld, obstacles: physWorld ? physWorld.obstacles.length : 0, engine: Physics.PHYSICS_VERSION },
      aiUsers: aiUsers.map((u) => ({ id: u.id, kind: u.kind, name: u.name, role: u.role, sprite: u.model.spriteKey, x: +u.x.toFixed(2), z: +u.z.toFixed(2), alive: u.alive !== false, greeted: !!u.greeted })),
      aiBubbles: aiBubbles.length,
      telemetry: { hitsTaken: lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun ? lastState.rpg.dungeon.activeRun.hitsTaken || 0 : 0, potionsUsed: lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun ? lastState.rpg.dungeon.activeRun.potionsUsed || 0 : 0, elapsedSec: telemetryRealSec(), elapsedSecRounded: +telemetryRealSec().toFixed(1), elapsedSimSec: +Math.max(0, time - (telemetry.baseTime || 0)).toFixed(1) },
      shaderFx: { enabled: shaderFx.enabled, actorShader: !!(player.uniforms && player.uniforms.uMapA), torch: [shaderFx.shared.uTorchWorld.value.x, shaderFx.shared.uTorchWorld.value.y, shaderFx.shared.uTorchWorld.value.z].map((v) => +v.toFixed(2)), torchIntensity: +shaderFx.shared.uTorchIntensity.value.toFixed(3), fogLayers: shaderFx.fogLayers.length, fogVis: shaderFx.fogGroup ? shaderFx.fogGroup.visible : null, embers: shaderFx.embers ? 150 : 0, arcOn: !!shaderFx.arcOn, rigs: aiUsers.filter((u) => u.model && u.model.rig).length,
        uniforms: player.uniforms ? { amb: shaderFx.shared.uAmbient.value.toArray().map((v) => +v.toFixed(2)), exp: +shaderFx.shared.uExposure.value.toFixed(2), rimCol: shaderFx.shared.uRimColor.value.toArray().map((v) => +v.toFixed(2)), rimInt: +(player.uniforms.uRimIntensity ? player.uniforms.uRimIntensity.value : -1).toFixed(2), rimPow: +(player.uniforms.uRimPower ? player.uniforms.uRimPower.value : -1).toFixed(2), hitFlash: +(player.uniforms.uHitFlash ? player.uniforms.uHitFlash.value : -1).toFixed(2), texReady: !!(player.uniforms.uMapA && player.uniforms.uMapA.value && player.uniforms.uMapA.value.image) } : null } ,
      arrows: arrows.length,
      impact: { pool: impactFx ? impactFx.poolSize() : 0, active: impactFx ? impactFx.activeCount() : 0, hitstopMs: +hitstopT.toFixed(1), animStepMs: +(animStep * 1000).toFixed(1), vfxStepMs: +(vfxStep * 1000).toFixed(1), animTime: +animTime.toFixed(2), moveSlow: { atk: +playerObj.moveSlow.atk.toFixed(3), whirl: +playerObj.moveSlow.whirl.toFixed(3), smash: +playerObj.moveSlow.smash.toFixed(3) }, moveSlowMul: +moveSlowMultiplier(playerObj.moveSlow).toFixed(3) },
      auto: { on: autoHunt, potT: +autoPotT.toFixed(2), magnetRadius: MAGNET_RADIUS },
      gateAuto: { armed: gateAutoArmed, cd: +gateAutoCd.toFixed(2), trigR: 2.95 },
      bossLoot: { phase: !!(lastState && lastState.rpg && lastState.rpg.dungeon && lastState.rpg.dungeon.activeRun && lastState.rpg.dungeon.activeRun.bossDefeated && !lastState.rpg.dungeon.activeRun.victory), suctionLeft: +Math.max(0, bossSuctionT).toFixed(2), drops: dropObjs.size },
      batch5: { field: cfg.isField ? cfg.fieldBiome : null, biome: fieldBiome ? fieldBiome.key : null, fieldLayer: !!(fieldBiome && fieldBiome.ground && fieldBiome.ground.material && fieldBiome.ground.material.userData && fieldBiome.ground.material.userData.fieldState), villageAssets: villageAssets ? Object.keys(villageAssets) : [], projectilePool: projPool ? projPool.stats() : null, telemetry: { active: telemetry.active, runId: telemetry.runId, elapsedSec: +telemetryRealSec().toFixed(2) } },
      // v4.8.3 (?v=79) — 안티앨리어싱·감성 그레이드·아트 폴리시 상태
      postFx: { msaaAvailable, msaaActive: composerSamples, fxaaPass: !!(fxaaPass && composer && !basicFallback), fxaaLastPass: !!(composer && fxaaPass && composer.passes && composer.passes[composer.passes.length - 1] === fxaaPass), iosLdrFxaa: !!(iosFxaa && iosFxaa.active), iosFxaa: iosFxaa ? iosFxaa.getStats() : null, grade: postGrade, pixelRatio: +renderer.getPixelRatio().toFixed(3), pixelRatioCap: PIXEL_RATIO_CAP, mobileDprFloor: 1.35, mossSplat: !!(V47.splat && V47.splat.userData && V47.splat.userData.tapSplatMoss), splatDbg: { kind: V47.splatKind, active: !!V47.splat, ready: !!(V47.splatTextures && V47.splatTextures.ready), matName: V47.splat ? V47.splat.name : null, townMoss: !!(TownArtV48.getActiveTownMoss && TownArtV48.getActiveTownMoss()), splatMats: (V47.splatMats || []).length } },
      artPolish: (villageAssets && villageAssets.town && villageAssets.town.artPolish) ? villageAssets.town.artPolish : null,
      lights: { amb: ambient.intensity, hemi: hemi.intensity, moon: moon.intensity, fog: scene.fog.density, exp: renderer.toneMappingExposure, torches: torchLights.length },
      camera: { x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2), fov: camera.fov, near: camera.near, far: camera.far, dist: camInfo.dist, pitchDeg: camInfo.pitchDeg, yawRatio: camInfo.yawRatio, zoom: camZoomLevel, zoomMult: camInfo.zoomMult || 1.0, distBase: camInfo.distBase || camInfo.dist, distExtra: camInfo.distExtra || 0, landscapeMult: camInfo.landscapeMult || 1.0, mobileLandscape: !!camInfo.mobileLandscape, narrowView: !!camInfo.narrowView, yawDeg: camInfo.yawDeg, userYawDeg: camInfo.userYawDeg, userPitchDeg: camInfo.userPitchDeg, distM: camInfo.distM, pitchMin: camInfo.pitchMin, pitchMax: camInfo.pitchMax, rotating: !!camInfo.rotating, distMin: CAM_ZOOM_MIN, distMax: CAM_ZOOM_MAX,
        aspect: +camera.aspect.toFixed(3), viewOffset: camera.view ? { enabled: !!camera.view.enabled, x: camera.view.offsetX, y: camera.view.offsetY, w: camera.view.width, h: camera.view.height } : null,
        viewport: (() => { try { const v = new THREE.Vector4(); renderer.getViewport(v); return v.toArray().map((n) => +n.toFixed(1)); } catch (e) { return null; } })(), scissorTest: !!(renderer.getScissorTest && renderer.getScissorTest()), scissor: (() => { try { const v = new THREE.Vector4(); renderer.getScissor(v); return v.toArray().map((n) => +n.toFixed(1)); } catch (e) { return null; } })(), canvas: [canvas.width, canvas.height], dpr: renderer.getPixelRatio() },
      nav: navTarget ? { active: true, x: +navTarget.x.toFixed(2), z: +navTarget.z.toFixed(2), dist: +Math.hypot(playerObj.x - navTarget.x, playerObj.z - navTarget.z).toFixed(2), ringVisible: !!(navGroup && navGroup.visible) } : { active: false },
      chokoGoddess: chokoGoddess ? { x: chokoGoddess.x, z: chokoGoddess.z, sprite: chokoGoddess.sprite || (chokoGoddess.model && chokoGoddess.model.spriteKey) || null, v4: !!chokoGoddess.v4, visible: !!(chokoGoddess.model && chokoGoddess.model.group && chokoGoddess.model.group.visible), tris: chokoGoddess.model && chokoGoddess.model.stats ? chokoGoddess.model.stats.tris : 0, anim: chokoGoddess.model && chokoGoddess.model.state ? chokoGoddess.model.state.anim : null, glb: chokoGoddess.model && chokoGoddess.model.glb ? { loaded: !!chokoGoddess.model.glb.loaded, failed: !!chokoGoddess.model.glb.failed, tris: Math.round(chokoGoddess.model.glb.tris || 0), url: chokoGoddess.model.glb.url || null } : null, atlas: chokoGoddess.model && chokoGoddess.model.atlas ? { loaded: !!chokoGoddess.model.atlas.loaded, failed: !!chokoGoddess.model.atlas.failed, k: chokoGoddess.model.atlas.k, deg: +(chokoGoddess.model.atlas.deg || 0).toFixed(2), targetDeg: +((chokoGoddess.model.atlas.targetDeg === undefined ? (chokoGoddess.model.atlas.deg || 0) : chokoGoddess.model.atlas.targetDeg)).toFixed(2), cells: chokoGoddess.model.atlas.cells, grid: chokoGoddess.model.atlas.grid, arcDeg: chokoGoddess.model.atlas.arcDeg, height: chokoGoddess.model.atlas.height, texSize: chokoGoddess.model.atlas.texSize || 0, tris: chokoGoddess.model.atlas.tris, url: chokoGoddess.model.atlas.url || null } : null } : null,
      villageFacilities: cfg.isVillage ? villageFacilities.map((f) => ({ id: f.id, name: f.name, x: f.x, z: f.z, r: f.r, y: f.y, near: f.near })) : null,
      rendererMem: { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, programs: renderer.info.programs ? renderer.info.programs.length : 0 },
      renderSetup: { exposure: +renderer.toneMappingExposure.toFixed(3), envInt: +(scene.environmentIntensity || 0).toFixed(3), env: !!scene.environment, fogDensity: scene.fog && scene.fog.density ? scene.fog.density : 0, fogColor: scene.fog && scene.fog.color ? scene.fog.color.getHex() : 0, lights: (() => { const out = []; scene.traverse((o) => { if (o.isLight && o.visible) { const d = o.isPointLight || o.isSpotLight ? o.distance : 0; let p = o.parent, chain = 0, vis = true; while (p && chain < 40) { if (!p.visible) { vis = false; break; } p = p.parent; chain++; } if (vis) out.push({ t: o.type, i: +(o.intensity || 0).toFixed(2), c: o.color ? o.color.getHex() : 0, d: +d.toFixed(0) }); } }); return out; })() },
      // Batch 7 — 마을 v4.1 통합 상태(디바이스 티어·파트별 삼각형·포인트라이트 예산·생성 시간)
      villageV4: (villageAssets && (villageAssets.town || villageAssets.forge || villageAssets.choko)) ? (() => {
        const parts = {}; let tris = 0;
        for (const k of Object.keys(villageAssets)) { const a = villageAssets[k]; if (a && a.stats && a.stats.tris) { parts[k] = Math.round(a.stats.tris); tris += a.stats.tris; } }
        const tw = villageAssets.town;
        return { tier: DEVICE_TIER, mobile: MOBILE_TIER, buildMs: villageV4BuildMs, tris: Math.round(tris), parts, farRange: tw ? tw.farRange : null, keys: Object.keys(villageAssets).filter((k) => !!villageAssets[k]), lights: villageV4Lights, night: VILLAGE_V4_NIGHT, fogVisible: false, townId: tw && tw.spec ? tw.spec.id : null, townSpec: tw && tw.spec ? tw.spec.title : null, townCounts: tw && tw.counts ? tw.counts : null, townStats: tw && tw.stats ? tw.stats : null, townLights: tw && tw.lights ? tw.lights.map((l) => ({ kind: l.kind, on: !!(l.light && l.light.visible), base: l.base })) : null, plazaCounts: tw && tw.counts ? tw.counts : null, plazaSpec: tw && tw.spec ? tw.spec.title : null, shrine: villageAssets.shrine && villageAssets.shrine.spec ? { id: villageAssets.shrine.spec.id, stats: villageAssets.shrine.stats, counts: villageAssets.shrine.counts, pos: [villageAssets.shrine.group.position.x, villageAssets.shrine.group.position.z], visible: villageAssets.shrine.group.visible, children: villageAssets.shrine.group.children.map(function (c) { return c.name + '|' + c.type + '|' + (c.visible ? 1 : 0) + '|' + (c.geometry ? c.geometry.attributes.position.count : 0); }) } : null, env: !!scene.environment, mem: { textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, programs: renderer.info.programs ? renderer.info.programs.length : 0 } };
      })() : null,
      fieldGate: fieldGate ? { x: fieldGate.x, z: fieldGate.z, r: fieldGate.r, near: !!fieldGate.near } : null,
      // v4.7 — DARK ENGINE v4.6/v4.7 통합 상태
      v47: (() => {
        try {
          return {
            ibl: V47.ibl ? { preset: V47.iblPreset, attached: !!(V47.ibl.texture && scene.environment === V47.ibl.texture) } : null,
            blob: V47.blob ? V47.blob.stats() : null,
            weather: V47.weather ? { preset: V47.weather.getWeather(), wet: V47.weather.getWetGround() } : null,
            soundscape: V47.soundscape ? (() => { const s = V47.soundscape.getState(); return { supported: s.supported, unlocked: s.unlocked, preset: s.preset, rain: s.mix.rain, wind: s.mix.wind }; })() : null,
            godray: V47.godray ? { preset: V47.godray.preset, intensity: V47.godray.getIntensity(), maxIntensity: (IS_IOS || MOBILE_TIER) ? 0.22 : 3, y: V47.godray.group.position.y, visible: V47.godray.group.visible, drawCalls: V47.godray.stats.drawCalls } : null,
            sky: V47.sky ? { preset: V47.skyPreset, visible: !!V47.sky.mesh.visible, y: +V47.sky.mesh.position.y.toFixed(2), meshName: V47.sky.mesh.name, zenith: V47.sky.material.uniforms.uSkyZenith.value.getHexString(), mid: V47.sky.material.uniforms.uSkyMid.value.getHexString(), horizon: V47.sky.material.uniforms.uSkyHorizon.value.getHexString(), cloudAmt: +V47.sky.material.uniforms.uCloudAmt.value.toFixed(2), cloudOpacity: +V47.sky.material.uniforms.uCloudOpacity.value.toFixed(2), cloudTime: +V47.sky.material.uniforms.uCloudTime.value.toFixed(2), cloudScale: +V47.sky.material.uniforms.uCloudScale.value.toFixed(2), cloudMesh: V47.sky.cloudMeshName, cloudsInDome: !!V47.sky.clouds } : null,
            layersY: V47_LAYER_Y, blobYOffset: V47.blob && V47.blob.options ? V47.blob.options.yOffset : null, decalGroundY: V47_LAYER_Y.decal,
            waterY: V47.water.map((w) => +w.group.position.y.toFixed(3)),
            vignette: V47.vignette ? V47.vignette.getState() : null,
            governor: V47.governor ? V47.governor.getStats() : null,
            trail: V47.trail ? { preset: V47.trail.getPreset(), samples: V47.trail.getSampleCount(), active: animTime < V47.trailUntil } : null,
            sparks: V47.sparks ? { active: V47.sparks.getActiveCount(), palette: V47.sparks.getPalette() } : null,
            decals: V47.decals ? { active: V47.decals.getActiveCount(time) } : null,
            camRig: V47.camRig ? { trauma: +V47.camRig.getTrauma().toFixed(3) } : null,
            clock: V47.clock ? { simTime: +V47.clock.simTime.toFixed(2), battleTime: +V47.clock.battleTime.toFixed(2), hitstopMs: +V47.clock.hitstopMs.toFixed(1), stats: V47.clock.stats } : null,
            splat: V47.splat ? { kind: V47.splatKind, patched: !!(V47.splat.userData && V47.splat.userData.dcSplat && V47.splat.userData.dcSplat.state && V47.splat.userData.dcSplat.state.patched), missing: V47.splat.userData && V47.splat.userData.dcSplat ? V47.splat.userData.dcSplat.state.lastMissing : null } : null,
            water: V47.water.length, waterPresets: V47.water.map((w) => w.preset),
            foliage: V47.foliage ? V47.foliage.getStats() : null,
            meadow: V47.villageMeadow || null,
            ai: V47.ai && V47.ai.grid ? {
              cols: V47.ai.grid.cols, rows: V47.ai.grid.rows, walkable: V47.ai.grid.walkableCount, blocked: V47.ai.grid.blockedCount,
              circles: V47.ai.grid.circles.length, boxes: V47.ai.grid.boxes.length,
              adaptedAabbs: V47.ai.adaptedAabbs, adaptedObbs: V47.ai.adaptedObbs,
              pathBudget: V47.ai.pathBudgetPerFrame, pathFrameCalls: V47.ai.pathFrameCalls, pathMaxFrameCalls: V47.ai.pathMaxFrameCalls,
              pathTotalCalls: V47.ai.pathTotalCalls, pathFailCalls: V47.ai.pathFailCalls, pathBudgetSkips: V47.ai.pathBudgetSkips,
            } : null,
            webglSafety: V47.webglSafety ? { webgl2: V47.webglSafety.webgl2, halfFloatFboComplete: V47.webglSafety.halfFloatFboComplete, reason: V47.webglSafety.reason } : null,
            tier: V47.tier, forcedTier: V47.forcedTier || null, autoTier: !V47.forcedTier,
            qualityBloomMult: +qualityBloomMult.toFixed(2), bloomStrength: bloom ? +bloom.strength.toFixed(3) : null, bloomActive: !!(composer && bloom && !basicFallback),
            fallbackBasic: basicFallback, iosBypass: IS_IOS, rtProbe, cameraNear: camera.near, cameraFar: camera.far, pitchDeg: camInfo.pitchDeg, distBase: camInfo.distBase, distExtra: camInfo.distExtra || 0, landscapeMult: camInfo.landscapeMult || 1.0, mobileLandscape: !!camInfo.mobileLandscape, narrowView: !!camInfo.narrowView,
            particleScale: +V47.particleScale.toFixed(2),
            lastErr: V47.lastErr || null, hitSeq: V47.hitSeq,
            actorScale: +(player.group.scale.x || 1).toFixed(2), camDistBase: camInfo.distBase,
          };
        } catch (e) { return { error: String(e && e.message || e) }; }
      })(),
      // v4.8 — 다크초코 3D 엔진 통합 상태
      v48: (() => {
        try {
          return {
            theme: V48.theme, zone: V48.zone,
            shadow: { tier: V48_SHADOW_TIER, contactFallback: V48.sunShadow ? V48.sunShadow.isContactFallback() : null, light: !!V48.sunShadow, mapEnabled: !!(renderer.shadowMap && renderer.shadowMap.enabled), mapType: renderer.shadowMap ? renderer.shadowMap.type : null },
            contact: V48.contact ? V48.contact.getStats() : null,
            atmo: V48.atmo ? { zone: V48.atmo.getZone(), transitioning: V48.atmo.isTransitioning() } : null,
            feel: V48.feel ? V48.feel.getState() : null,
            fresnel: V48.fresnel ? V48.fresnel.getState() : null,
            matCache: V48.matCache ? V48.matCache.stats() : null,
            damage: V48.damage ? V48.damage.stats() : null,
            markerCount: V48.markerEls.length,
            radar: V48.radar ? V48.radar.stats() : null,
            particles: V48.particles ? V48.particles.stats() : null,
            afterimage: V48.afterimage ? { alive: V48.afterimage.getAliveCount(), stats: V48.afterimage.stats() } : null,
            footprints: V48.footprints ? { alive: V48.footprints.getAliveCount(), stats: V48.footprints.stats() } : null,
            audio: V48.audio ? { state: V48.audio.getState(), bgm: V48.audio.getBgmState() } : null,
            preload: V48.preload ? V48.preload.snapshot() : null,
            loop: V48.loop ? { zone: V48.loop.getZone(), tierName: V48.loop.tierName, pct: V48.frame ? { p95Ms: V48.frame.p95Ms, tier: V48.frame.tierName, totalMs: V48.frame.totalMs, combatFeelSource: V48.frame.combatFeelSource } : null, subs: V48.loop.getSubsystems(), profile: V48.loop.getProfile ? V48.loop.getProfile() : null } : null,
            occl: V48.occl ? V48.occl.getStats() : null, occlHandles: V48.occlHandles ? V48.occlHandles.length : 0,
            camClamp: V48.camClamp ? V48.camClamp.getState() : null,
            picker: V48.picker ? V48.picker.getStats() : null,
            outline: V48.outline ? V48.outline.getStats() : null,
            trees: V48.trees ? V48.trees.getStats() : null,
            leafWind: V48.townLeafWind.map((h) => h.getStats ? h.getStats() : null), leafWindAdopted: !!V48.townLeafAdopted,
            ual: { status: V48.ual.status, err: V48.ual.err, hero: (player.hero && player.hero.__ualHero) ? player.hero.debug() : null, hero3d: !!player.hero3d, heroType: (player.hero && player.hero.__ualHero) ? 'ual_v48' : (player.hero ? 'hero3d_v43' : 'sprite') },
            subErrors: V48.subErrors, tierDowns: V48.tierDowns, lastErr: V48.lastErr || null,
          };
        } catch (e) { return { error: String(e && e.message || e) }; }
      })(),
      // v4.9 (?v=84) — 다크초코 3D 엔진 v4.9 13~24탄 + ASTRA 어댑터 연결 상태
      v49: v49Dbg,
      // ?v=86 — 몬스터·동료 3D 디테일(v86) 부착 상태 요약(부착 액터 · LOD · 파츠/삼각형 · 예산 · 피격 발광 목록 합류)
      v86: (() => {
        try {
          const seen = new Set();
          const actors = [];
          const push = (m) => { if (m && m.isActor3D && !seen.has(m)) { seen.add(m); actors.push(m); } };
          if (boss && boss.model) push(boss.model);
          for (const e of enemies) push(e && e.model);
          for (const a of allies) push(a && a.model);
          for (const n of villageNpcs) push(n);
          for (const u of aiUsers) push(u && u.model);
          const items = [];
          for (const m of actors) {
            const h = m.detailV86;
            if (!h || !h.ok) continue;
            const list = m.matsList;
            items.push({
              kind: m.actorKind, lod: h.lod, parts: h.parts, skipped: Array.isArray(h.skipped) ? h.skipped.length : 0,
              tris: h.triangles, meshes: h.meshes ? h.meshes.length : 0,
              fitScale: +(h.fitScale || 0).toFixed(3), budgetOk: !!(h.budget && h.budget.ok),
              flashMats: !!(Array.isArray(list) && h.materials && list.indexOf(h.materials.trim) >= 0 && list.indexOf(h.materials.shade) >= 0),
            });
          }
          return {
            module: 'monster_ally_detail_v86', lod: MOBILE_TIER ? 'mobile' : 'desktop',
            actors: actors.length, attached: items.length, kinds: Array.from(new Set(items.map((it) => it.kind))), items: items.slice(0, 12),
          };
        } catch (e) { return { error: String(e && e.message || e) }; }
      })(),
      // ?v=87 — ASTRA #561~#564 CPU 계획/참조 상태(권고·미리보기 전용 · GPU 패스 강제 활성화 없음)
      v87: v49Dbg && v49Dbg.v87 ? v49Dbg.v87 : null,
      // ?v=93 — ASTRA 모바일 최적화 4종 실배선 상태(Post-FX 예산 적용·GPU 표본/압력·부분 업로드·프리워밍 중복 제거)
      v93: V93.opt ? (() => { try { return V93.opt.debug(); } catch (e) { return { error: String(e && e.message || e) }; } })() : { error: V93.lastErr || 'not-created' },
      // ?v=93 — 타격감 혁명(히트스톱·셰이크·플래시 복원·링) + 원테이크 진입/보스 레터박스 계측
      hitfeel: V93.hitfeel ? (() => { try { return V93.hitfeel.debug(); } catch (e) { return { error: String(e && e.message || e) }; } })() : { error: V93.hitfeelErr || 'not-created' },
      entry: V93.entry ? (() => { try { return { cine: V93.entry.cine.stats(), overlay: V93.entry.overlay ? V93.entry.overlay.isShown() : false, boss: V93.entry.boss ? V93.entry.boss.stats() : null, stats: { ...V93.entry.stats }, lastEnd: V93.entry.lastEnd, startReason: V93.entry.startReason, skipInputActive: getActiveSkipInputCount(), unbindAttached: !!V93.entry.unbind, bossUnbindAttached: !!V93.entry.bossUnbind }; } catch (e) { return { error: String(e && e.message || e) }; } })() : null,
      runId: currentRunId, time: +time.toFixed(2), frames, renders,
      player: { x: +playerObj.x.toFixed(2), z: +playerObj.z.toFixed(2), hp: rt ? rt.hp : 0, mp: rt ? Math.round(rt.mp) : 0, maxHp: rt ? rt.maxHp : 0, maxMp: rt ? rt.maxMp : 0, faceX: +playerObj.faceX.toFixed(2), faceZ: +playerObj.faceZ.toFixed(2) },
      // Batch 6 — 절차적 모션 검수용: 대기/이동/공격 포즈 값(호흡·바운스·기울임·좌우 반전)을 그대로 노출한다.
      anim: (() => {
        const a0 = enemies.find((e) => e.alive) || null; const al0 = allies.find((x) => x.alive) || null;
        const mp = (m) => ({ bodyY: +(m.body.position.y || 0).toFixed(3), scaleY: +m.body.scale.y.toFixed(3), roll: +(m.poseRoll || 0).toFixed(3), lean: +(m.poseLean || 0).toFixed(3), flip: m.spriteMesh && m.spriteMesh.scale.x < 0 ? -1 : 1, rotZ: +(m.spriteMesh ? m.spriteMesh.rotation.z : 0).toFixed(3) });
        return { player: mp(player), enemy: a0 ? mp(a0.model) : null, ally: al0 ? mp(al0.model) : null, playerBodyX: +(player.body.position.x || 0).toFixed(3) };
      })(),
      enemies: enemies.map((e) => ({ id: e.id, type: e.type, x: +e.x.toFixed(2), z: +e.z.toFixed(2), hp: e.hp, maxHp: e.maxHp, alive: e.alive, enraged: e.enraged, aiState: e.aiState, targetId: e.targetId, marked: +(e.marked || 0).toFixed(1), v47PathI: e.v47PathI == null ? null : e.v47PathI, v47PathT: e.v47PathT == null ? null : +e.v47PathT.toFixed(2), v47PathOk: e.v47Path ? !!e.v47Path.ok : null, v47PathLen: e.v47Path && Array.isArray(e.v47Path.path) ? e.v47Path.path.length : 0, v47PathReason: e.v47Path ? e.v47Path.reason : null })),
      allies: allies.map((a) => ({ id: a.id, hp: Math.round(a.hp), maxHp: a.maxHp, alive: a.alive, ai: a.ai, block: +Math.max(0, a.block).toFixed(2), x: +a.x.toFixed(2), z: +a.z.toFixed(2), healCd: +Math.max(0, a.healCd).toFixed(1) })),
      alive: enemies.filter((e) => e.alive).length, total: enemies.length,
      drops: [...dropObjs.values()].map((d) => ({ x: +d.x.toFixed(2), z: +d.z.toFixed(2), grade: d.grade, itemId: d.itemId })),
      portal: cfg.portal ? { ...cfg.portal, active: portalActive } : null,
      boss: boss ? { hp: boss.hp, maxHp: boss.maxHp, alive: boss.alive, enraged: boss.enraged, aiState: boss.aiState, windup: +(boss.windup || 0).toFixed(2), windupKind: boss.windupKind, actionCd: +(boss.actionCd || 0).toFixed(2), chargeCd: +(boss.chargeCd || 0).toFixed(2), recovery: +(boss.recovery || 0).toFixed(2), x: +boss.x.toFixed(2), z: +boss.z.toFixed(2), raidPhase: boss.raidPhase || 1, raidPattern: boss.raidPattern || null, elapsedT: +(boss.elapsedT || 0).toFixed(1) } : null,
      telegraphs: telegraphs.length,
      equipVisual: { sig: gearVis.sig, weaponKind: gearVis.weaponKind, armorGrade: gearVis.armorGrade, helmKind: gearVis.helmKind, legendary: gearVis.legendary, glowColor: '#' + (gearVis.glowColor >>> 0).toString(16).padStart(6, '0') },
      roster: lastState && lastState.rpg ? Rules.guildOf(lastState).roster : null,
      stats: stats ? { ...stats, gear: undefined } : null,
      rt: rt ? { cds: { ...rt.cds }, potions: { ...rt.potions }, buffLeft: Math.max(0, +(rt.buffUntil - time).toFixed(1)), shield: rt.shield, hp: rt.hp, mp: Math.round(rt.mp), flaskKills: rt.flaskKills || 0 } : null,
      cds: makeHudSnapshot().cds,
    };
  }

  /* ── v4.9 — 타운 포탈 귀환: 발밑 푸른 마법진 이펙트 (즉시 순간이동 대신) ─────────────
     tp-quick(상단 [마을]) · tp-open(타운 포탈 열기) · KeyT 가 api.startTownPortal(onDone)을 거쳐
     발밑에 푸른 마법진(원형 룬·이중 링·빛기둥·포인트 라이트)을 1.35초 열고 닫힘 섬광과 함께 onDone(=GUILD_TOWN_PORTAL)을 부른다. */
  let townPortalFx = null;
  function disposeTownPortalFx() {
    const f = townPortalFx; townPortalFx = null;
    if (!f) return;
    try {
      fxRoot.remove(f.group);
      for (const m of f.mats) m.dispose();
      for (const c of f.group.children) { if (c && c.geometry && c.geometry.dispose) c.geometry.dispose(); }
    } catch (e) { /* noop */ }
  }
  function stepTownPortalFx(dt) {
    const f = townPortalFx; if (!f) return;
    f.t += dt;
    const u = Math.min(1, Math.max(0, f.t / f.dur));
    const open = Math.min(1, u / 0.32);
    const close = Math.min(1, Math.max(0, (u - 0.82) / 0.18));
    const smooth = open * open * (3 - 2 * open);
    const pulse = 0.86 + 0.14 * Math.sin(f.t * 18);
    f.group.scale.setScalar(0.25 + 0.75 * smooth + 0.28 * close);
    f.ring1.rotation.z += dt * 2.4; f.ring2.rotation.z -= dt * 3.4; f.ring3.rotation.z += dt * 1.5; f.rune.rotation.z -= dt * 0.9;
    const baseOp = Math.min(1, open) * (1 - close);
    f.mats[0].opacity = baseOp * 0.95 * pulse;
    f.mats[1].opacity = baseOp * 0.9 * pulse;
    f.mats[2].opacity = baseOp * 0.8 * pulse;
    f.mats[3].opacity = baseOp * (0.32 + 0.28 * Math.pow(Math.sin(f.t * 9), 2)) * (1 + close * 0.9);
    f.beam.scale.y = 0.4 + 0.6 * open + close * 1.3;
    if (f.light) f.light.intensity = baseOp * 4.6 * (1 + close * 1.6);
    if (!f.fired && u >= 0.97) {
      f.fired = true;
      const cb = f.onDone; f.onDone = null;
      if (cb) { try { cb(); } catch (e) { /* noop */ } }
    }
    if (u >= 1) disposeTownPortalFx();
  }
  function startTownPortalFx(onDone) {
    if (cfg.isVillage) return false;   // 마을에서는 타운 포탈 불필요 — 호출부가 즉시 귀환 처리
    if (townPortalFx) return true;     // 이미 시전 중 — 중복 시전 무시
    try {
      const x = playerObj.x, z = playerObj.z;
      const g = new THREE.Group(); g.name = 'TownPortalFx_v49';
      g.position.set(x, 0.06, z);
      const addMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const ringMat1 = addMat(0x59c8ff, 0); const ringMat2 = addMat(0xa8e8ff, 0);
      const runeMat = addMat(0x6fd4ff, 0); const beamMat = addMat(0x59c8ff, 0);
      if (TEX && TEX.rune) { runeMat.map = TEX.rune; runeMat.needsUpdate = true; }
      const ring1 = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.16, 48), ringMat1); ring1.rotation.x = -Math.PI / 2; ring1.position.y = 0.02; g.add(ring1);
      const ring3 = new THREE.Mesh(new THREE.RingGeometry(1.22, 1.31, 64), ringMat1); ring3.rotation.x = -Math.PI / 2; ring3.position.y = 0.025; g.add(ring3);
      const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 36), ringMat2); ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.03; g.add(ring2);
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), runeMat); rune.rotation.x = -Math.PI / 2; rune.position.y = 0.04; g.add(rune);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.95, 4.6, 20, 1, true), beamMat); beam.position.y = 2.3; g.add(beam);
      let light = null;
      if (typeof THREE.PointLight === 'function') { light = new THREE.PointLight(0x59c8ff, 0, 12, 1.8); light.position.y = 1.7; g.add(light); }
      fxRoot.add(g);
      townPortalFx = { group: g, ring1, ring2, ring3, rune, beam, light, mats: [ringMat1, ringMat2, runeMat, beamMat], t: 0, dur: 1.35, x, z, fired: false, onDone: typeof onDone === 'function' ? onDone : null };
      return true;
    } catch (e) { townPortalFx = null; return false; }
  }

  const api = {
    get active() { return active; },
    get ready() { return true; },
    enter, leave, syncState, resize, cast, dodge,
    /** v4.9 — 타운 포탈 시전(발밑 푸른 마법진 1.35초) 후 onDone 호출. 마을/실패 시 false(호출부 즉시 폴백). */
    startTownPortal(onDone) { return startTownPortalFx(onDone); },
    townPortalState() { return townPortalFx ? { active: true, t: +townPortalFx.t.toFixed(2), dur: townPortalFx.dur, x: +townPortalFx.x.toFixed(2), z: +townPortalFx.z.toFixed(2) } : { active: false }; },
    debug,
    // Batch 5 — 조이스틱 미세 조작 곡선(pow(mag,1.4)): 기울인 거리에 따라 부드럽게 가속
    setMove(x, z) { let jx = clamp(+x || 0, -1, 1), jz = clamp(+z || 0, -1, 1); const m = Math.hypot(jx, jz); if (m > 1e-4) { const c = Math.pow(Math.min(1, m), 1.4) / m; jx *= c; jz *= c; } joy = { x: jx, z: jz }; },
    /** Batch 6 — 자동 길찾기: 목표 지점까지 자동으로 걸어가 멈춘다 + 바닥 금빛 안내 링/화살표. */
    setNavTarget(x, z) { const bx = (cfg && cfg.bounds ? cfg.bounds.x : 16) - 1, bz = (cfg && cfg.bounds ? cfg.bounds.z : 12.5) - 1; navTarget = { x: clamp(+x || 0, -bx, bx), z: clamp(+z || 0, -bz, bz) }; ensureNavRing(); return true; },
    clearNavTarget() { navTarget = null; if (navGroup) navGroup.visible = false; return true; },
    navState() { return navTarget ? { active: true, x: +navTarget.x.toFixed(2), z: +navTarget.z.toFixed(2), dist: +Math.hypot(playerObj.x - navTarget.x, playerObj.z - navTarget.z).toFixed(2) } : { active: false }; },
    setAttackHeld(v) { attackHeld = !!v; if (attackHeld) navTarget = null; },
    setPlayerPos(x, z) { playerObj.x = x; playerObj.z = z; playerObj.vx = 0; playerObj.vz = 0; },
    /** Batch 3~4 — 시련 180초 타임어택 계측: 프레임 상한과 분리된 실경과 초(반올림 전 값). */
    runTelemetry() { const sec = telemetryRealSec(); return { elapsedSec: sec, elapsedSecRounded: +sec.toFixed(1), elapsedSimSec: +Math.max(0, time - (telemetry.baseTime || 0)).toFixed(1), active: telemetry.active }; },
    /** Batch 5 — QA/연출: 직업별 3D 투사체를 풀에서 직접 발사. */
    fireProjectileVisual(kind, o = {}) { if (!projPool) return -1; return projPool.fire({ kind, x: playerObj.x, z: playerObj.z, dx: faceDir().x, dz: faceDir().z, ...o }); },
    /** Batch 4 — 현재 플레이어 좌표(타운 포탈 생성 지점). */
    playerPos() { return { x: +playerObj.x.toFixed(2), z: +playerObj.z.toFixed(2) }; },
    /** Batch 4 — 벨트 물약 효과 적용(fsm GUILD_BELT_EFFECT → 엔진 런타임 HP/MP). */
    applyBeltEffect(hp = 0, mp = 0, name = '물약') {
      if (!rt) return false;
      if (hp > 0) rt.hp = Math.min(rt.maxHp, Math.round(rt.hp + hp * (stats && stats.potionPotency ? stats.potionPotency : 1)));
      if (mp > 0) rt.mp = Math.min(rt.maxMp, Math.round(rt.mp + mp * (stats && stats.potionPotency ? stats.potionPotency : 1)));
      floatText(playerObj.x, 2.2, playerObj.z, name + (hp ? ' +' + hp : '') + (mp ? ' +' + mp + ' MP' : ''), 'heal');
      spawnRing(playerObj.x, playerObj.z, 1.2, hp ? 0x5cff8a : 0x5aa8ff, 0.35);
      return true;
    },
    /** Batch 3 — 합동 콤보 결과 적용(fsm GUILD_COMBO_RESULT → 엔진). */
    applyComboBonus(e) { return applyComboBonus(e); },
    /** Batch 3 — AI 모험가 말풍선 교체(Gemini BYOK 응답 도착 시). */
    aiUserSay(id, text) { const u = aiUsers.find((x) => x.id === id); if (u && text) { showAiBubble(u, String(text).slice(0, 160)); return true; } return false; },
    /** 핫픽스 — 3단계 카메라 줌(1 근접 · 2 표준 · 3 광각). 부드러운 lerp 로 전환된다. */
    setCameraZoom(level) { const lv = Number(level); camZoomLevel = (lv === 1 || lv === 2 || lv === 3) ? lv : 2; camView.distM = 1.0; return camZoomLevel; },
    getCameraZoom() { return camZoomLevel; },
    /** v4.8.3 — 카메라 회전·줌 상태 조회/리셋/배율(핀치·휠·QA용) */
    getCameraView() { return { yawDeg: camInfo.yawDeg, userYawDeg: +(camView.yaw * 180 / Math.PI).toFixed(2), userPitchDeg: +(camView.pitch * 180 / Math.PI).toFixed(2), pitchDeg: camInfo.pitchDeg, dist: +camInfo.dist.toFixed(2), distM: +camView.distM.toFixed(3), rotating: !!camView.dragging, yawVel: +camView.yawVel.toFixed(3) }; },
    resetCameraView() { camReset(false); return true; },
    zoomCamera(factor) { camApplyZoom(+factor || 1); return camView.distM; },
    setFrozen(v) { forcedFrozen = !!v; applyFrozenFromFlags(); },
    // ?v=89 — 오버레이(모달·컷신·드로어·설정 시트) 열림 동안 엔진 update(dt) 동결. 닫히면 즉시 재개.
    setUiPaused(v) { uiPaused = !!v; applyFrozenFromFlags(); return uiPaused; },
    getUiPaused() { return uiPaused; },
    // ?v=89 (DOT HOLD #3) — near/class/리사이즈/safe-area 변화 시 라벨·블로커 캐시를 즉시 무효화하는 외부 훅.
    invalidateMarkerRects(reason) { return invalidateMarkerRects(reason || 'manual'); },
    /** ?v=89 — QA/검수: marker rect 감시자(리스너·observer) 수명주기 상태. */
    markerWatchers() { const w = V48._markerRectWatchers; return w ? { attached: w.attached, listeners: w.listenerCount, observer: w.observerActive, live: w.liveCount, attachCount: w.attachCount, detachCount: w.detachCount, observedRoot: w.observedTarget ? (w.observedTarget.id || w.observedTarget.tagName || '') : '' } : null; },
    /** Batch 5 — 🤖 자동 사냥 토글. 마을에서는 무시된다. */
    setAutoHunt(v) { autoHunt = !!v && !(cfg && cfg.isVillage); return autoHunt; },
    isAutoHunt() { return autoHunt; },
    /** Batch 5 — QA/튜닝: 안개 레이어·블룸·노출을 즉시 조정(실화면 검수용). */
    tuneFx(o = {}) { if (o.fogVisible != null && shaderFx.fogGroup) shaderFx.fogGroup.visible = !!o.fogVisible; if (o.bloom != null) bloomCtl.strength = +o.bloom; if (o.bloomThreshold != null) bloomCtl.threshold = +o.bloomThreshold; if (o.exposure != null) renderer.toneMappingExposure = +o.exposure; if (o.shaderExposure != null) shaderFx.shared.uExposure.value = +o.shaderExposure; if (o.rimIntensity != null && player.uniforms && player.uniforms.uRimIntensity) player.uniforms.uRimIntensity.value = +o.rimIntensity; return true; },
    /** QA/검수 — v4.7 DARK ENGINE 통합 상태 요약·튜닝 */
    v47() { return debug().v47; },
    /** QA/검수 — v4.8 다크초코 3D 엔진 통합 상태 요약(그림자·타격감·데미지 텍스트·마커·레이더·파티클·오디오·루프·오클루전·피킹·외곽선·나무·UAL) */
    v48() { return debug().v48; },
    /** QA/검수 — v4.9 (?v=85) 브리지 실배선 상태 요약(어댑터·시각 모듈 호출 카운트) */
    v49() { return debug().v49; },
    /** QA/검수 — ?v=92 ASTRA GPU 화질 패스 4종 실배선 상태(AO·SSR·Volume·주기 머티리얼 호출/폴백 카운트) */
    v92() { try { return V92.passes ? V92.passes.debug() : { error: V92.lastErr || 'not-created' }; } catch (e) { return { error: String(e && e.message || e) }; } },
    /** QA/검수 — ?v=86 몬스터·동료 3D 디테일(v86) 부착 상태 요약(LOD·파츠·삼각형·예산·피격 발광 목록 합류) */
    v86() { return debug().v86; },
    /** QA/검수 — ?v=87 ASTRA #561~#564 CPU 계획/참조 상태 요약(권고·미리보기 전용 · applied:false) */
    v87() { return debug().v87; },
    /** QA/검수 — ?v=93 ASTRA 모바일 최적화 4종(Post-FX 예산 · GPU 부하 예측 · 인스턴스 업로드 · 셰이더 변형 중복 제거) 실배선 상태 */
    v93() { try { return V93.opt ? V93.opt.debug() : { error: V93.lastErr || 'not-created' }; } catch (e) { return { error: String(e && e.message || e) }; } },
    /** QA/검수 — ?v=93 타격감 혁명(히트스톱 구간표·방향 셰이크·피격 플래시·크리티컬 슬로우/링) 상태 */
    hitfeel() { try { return V93.hitfeel ? V93.hitfeel.debug() : { error: V93.hitfeelErr || 'not-created' }; } catch (e) { return { error: String(e && e.message || e) }; } },
    /** QA/검수 — ?v=93 원테이크 진입 카메라 워킹·보스 레터박스 상태 */
    entryV93() { try { return debug().entry; } catch (e) { return { error: String(e && e.message || e) }; } },
    v47Tune(o = {}) {
      if (o.godrayIntensity != null && V47.godray) { const v = +o.godrayIntensity; if (Number.isFinite(v) && v >= 0) { const g = clampGodrayV47(v); V47.godrayIntensity = g; V47.godray.setIntensity(g); } }
      if (o.godrayVisible != null && V47.godray) V47.godray.setVisible(!!o.godrayVisible);
      if (o.weather && V47.weather) V47.weather.setWeather(String(o.weather), o.fadeSec == null ? 0 : +o.fadeSec);
      if (o.soundscapeVol != null && V47.soundscape) V47.soundscape.setMasterVolume(+o.soundscapeVol);
      // PR #263 DOT REVIEW — 강제 품질(forcedTier)과 자동 governor 모드 분리
      if (o.tier === 'auto' || o.autoTier === true) {
        V47.forcedTier = null;
        try { if (V47.governor) V47.governor.reset(); } catch (e) { /* noop */ }
        applyQualityTier(V47.governor ? V47.governor.getTier() : 'HIGH');
      } else if (o.tier && PostFxV47.QUALITY_BUDGETS[o.tier]) {
        V47.forcedTier = o.tier;
        try { if (V47.governor) V47.governor.reset(); } catch (e) { /* noop */ }
        applyQualityTier(o.tier);
      } else if (o.autoTier === false) {
        V47.forcedTier = V47.tier;
      }
      if (o.vignetteFlash != null && V47.vignette) V47.vignette.flash(+o.vignetteFlash);
      if (o.vignetteMode && V47.vignette) V47.vignette.setMode(String(o.vignetteMode));
      if (o.wet != null && V47.weather) V47.wet = { wetness: +o.wet };
      return debug().v47;
    },
    /** QA: 렌더 없이 게임 시간을 진행(헤드리스 SwiftShader 저프레임 대응) */
    simulate(sec) { const n = Math.min(600, Math.round((+sec || 0) * 60)); for (let i = 0; i < n; i++) update(1 / 60); onHud(makeHudSnapshot()); return +time.toFixed(2); },
    // QA 전용 — v4.3 3D 히어로 핸들(테스트·검증 스크립트에서 내부 상태 확인용)
    _qaHero() { return player.hero; },
    // QA: 모든 살아 있는 적 처치(실제 처치 경로 → fsm DUNGEON_KILL)
    // ?v=89 (M9) — 종전 damageEnemy(en, 999) 은 실전 피해 산식에 ×999 를 넣어 가짜 대미지 숫자(41,891·80,437…)를 만들었다.
    //   이제 실전 피해 산식을 거치지 않고 hp=0 → killEnemy 로 바로 처치한다(전리품·경험치·층 클리어는 같은 정규 경로).
    killAll() {
      let n = 0;
      for (const en of [...enemies]) { if (en.alive) { en.hp = 0; killEnemy(en); n += 1; } }
      return n;
    },
    hurtBossTo(pct) { if (boss && boss.alive) { boss.hp = Math.max(1, Math.round(boss.maxHp * pct)); if (pct <= Rules.BOSS_ENRAGE_PCT) { /* 광폭화 트리거는 update에서 */ } return boss.hp; } return 0; },
    damagePlayer(raw) { hurtPlayer(raw); },
    pickupDrop(dropId) { onIntent({ type: 'DUNGEON_PICKUP', dropId }); },
    onHudUpdate: null,
    project(x, y, z) { return projectToScreen(x, y, z); },
    /** Batch 7 — QA/튜닝: 마을 v4.1 파트 가시성·환경맵·라이트를 즉시 조정(실화면·성능 검수용). */
    villageV4Tune(o = {}) {
      if (!villageAssets) return null;
      if (o.parts && typeof o.parts === 'object') { for (const k of Object.keys(o.parts)) { const a = villageAssets[k]; if (a && a.group) a.group.visible = !!o.parts[k]; } }
      if (o.env != null) scene.environmentIntensity = +o.env;
      if (o.envNull) { scene.environment = null; }
      if (o.lightsOff) {
        for (const k of Object.keys(villageAssets)) { const a = villageAssets[k]; if (a && a.lights) a.lights.forEach((l) => { if (l && l.light) l.light.visible = false; }); }
        for (const tl of torchLights) { if (tl && tl.light) tl.light.visible = false; }
        if (villagePortal) villagePortal.traverse((x) => { if (x.isPointLight) x.visible = false; });
        for (const f of flashLights) { if (f.light) f.light.visible = false; }
        if (playerLight) playerLight.visible = false;
      }
      if (o.fog != null && villageAssets.plaza && villageAssets.plaza.parts && villageAssets.plaza.parts.fog) villageAssets.plaza.parts.fog.visible = !!o.fog;
      if (o.embers != null && villageAssets.plaza && villageAssets.plaza.parts && villageAssets.plaza.parts.embers) villageAssets.plaza.parts.embers.visible = !!o.embers;
      return true;
    },
    interactNearest() { if (villageNear) { if (villageNear === 'choko' && villageAssets && villageAssets.choko && villageAssets.choko.state) { villageAssets.choko.setAnim('bless', time); chokoBlessUntil = time + 5.4; } opts.onVillageInteract?.(villageNear); return villageNear; } return null; },
    villageNear() { return villageNear; },
    restAll() { if (rt) { rt.hp = rt.maxHp; rt.mp = rt.maxMp; rt.potions = { hp: Rules.POTION_CHARGES, mp: Rules.POTION_CHARGES }; rt.cds = {}; rt.shield = 0; rt.buffUntil = 0; for (const a of allies) { if (!a.alive) { a.alive = true; a.model.group.rotation.x = 0; } a.hp = a.maxHp; } spawnRing(playerObj.x, playerObj.z, 2.2, 0xffd27a, 0.6); burst(playerObj.x, 1.2, playerObj.z, 18, 0xffe0a0, { size: 0.26, speed: 2.6, ttl: 0.8, grav: -1.5 }); return true; } return false; },
    refillPotions(kind) { if (!rt) return false; if (kind === 'hp') rt.potions.hp = Rules.POTION_CHARGES; else if (kind === 'mp') rt.potions.mp = Rules.POTION_CHARGES; else return false; burst(playerObj.x, 1.3, playerObj.z, 10, kind === 'hp' ? 0x5cff8a : 0x5aa8ff, { size: 0.22, speed: 2.2, ttl: 0.5, grav: -2 }); return true; },
    dispose() {
      leave();
      try { disposeMarkerRectWatchers(); } catch (e) { /* noop */ }
      try { if (player.hero) { player.hero.dispose(); player.hero = null; } } catch (e) { /* noop */ }
      try { disposeHeroAssets(); } catch (e) { /* noop */ }
      try { disposeVillageAssets(); } catch (e) { /* noop */ }
      try { if (townEnvRT) { townEnvRT.dispose(); townEnvRT = null; scene.environment = null; } } catch (e) { /* noop */ }
      try { if (fieldBiome) fieldBiome.dispose(); } catch (e) { /* noop */ }
      try { if (projPool) projPool.dispose(); } catch (e) { /* noop */ }
      // v4.7 — DARK ENGINE v4.6/v4.7 핸들 정리
      try { disposeV47Floor(); } catch (e) { /* noop */ }
      try { if (V47.ibl) V47.ibl.dispose(); } catch (e) { /* noop */ }
      try { if (V47.blob) V47.blob.dispose(); } catch (e) { /* noop */ }
      try { if (V47.weather) V47.weather.dispose(); } catch (e) { /* noop */ }
      try { if (V47.soundscape) V47.soundscape.dispose(); } catch (e) { /* noop */ }
      try { if (V47.godray) V47.godray.dispose(); } catch (e) { /* noop */ }
      try { if (V47.vignette) V47.vignette.dispose(); } catch (e) { /* noop */ }
      try { if (V47.governor) V47.governor.dispose(); } catch (e) { /* noop */ }
      try { if (V47.trail) V47.trail.dispose(); } catch (e) { /* noop */ }
      try { if (V47.sparks) V47.sparks.dispose(); } catch (e) { /* noop */ }
      try { if (V47.decals) V47.decals.dispose(); } catch (e) { /* noop */ }
      try {
        if (V47.sky) {
          if (V47.sky.mesh && V47.sky.mesh.parent) V47.sky.mesh.parent.remove(V47.sky.mesh);
          if (V47.sky.mesh && V47.sky.mesh.geometry) V47.sky.mesh.geometry.dispose();
          if (V47.sky.material) V47.sky.material.dispose();
          V47.sky = null;
        }
      } catch (e) { /* noop */ }
      try { if (V47.camRig) V47.camRig.dispose(); } catch (e) { /* noop */ }
      try { if (V47.clock && V47.clock.dispose) V47.clock.dispose(); } catch (e) { /* noop */ }
      // v4.8 — 다크초코 3D 엔진 통합 핸들 정리
      try { if (player.hero && player.hero.__ualHero) { player.hero.dispose(); player.hero = null; } } catch (e) { /* noop */ }
      try { v48ClearOccluders(); } catch (e) { /* noop */ }
      try { if (V48.occl) V48.occl.dispose(); } catch (e) { /* noop */ }
      try { if (V48.camClamp) V48.camClamp.dispose(); } catch (e) { /* noop */ }
      try { if (V48.picker) V48.picker.dispose(); } catch (e) { /* noop */ }
      try { if (V48.outline) V48.outline.dispose(); } catch (e) { /* noop */ }
      try { if (V48.trees) V48.trees.dispose(); } catch (e) { /* noop */ }
      try { for (const h of V48.townLeafWind) { if (h && h.dispose) h.dispose(); } } catch (e) { /* noop */ }
      try { if (V48.damage) V48.damage.dispose(); } catch (e) { /* noop */ }
      try { if (V48.bridge) V48.bridge.dispose(); } catch (e) { /* noop */ }
      try { if (V48.radar) V48.radar.dispose(); } catch (e) { /* noop */ }
      try { if (V48.radarEl && V48.radarEl.parentNode) V48.radarEl.parentNode.removeChild(V48.radarEl); } catch (e) { /* noop */ }
      try { if (V48.markerLayer && V48.markerLayer.parentNode) V48.markerLayer.parentNode.removeChild(V48.markerLayer); } catch (e) { /* noop */ }
      try { if (V48.particles) V48.particles.dispose(); } catch (e) { /* noop */ }
      try { if (V48.afterimage) V48.afterimage.dispose(); } catch (e) { /* noop */ }
      try { if (V48.footprints) V48.footprints.dispose(); } catch (e) { /* noop */ }
      try { if (V48.fresnel) V48.fresnel.dispose(); } catch (e) { /* noop */ }
      try { if (V48.matCache) V48.matCache.dispose(); } catch (e) { /* noop */ }
      try { if (V48.contact) V48.contact.dispose(); } catch (e) { /* noop */ }
      try { if (V48.sunShadow) V48.sunShadow.dispose(); } catch (e) { /* noop */ }
      try { if (V48.atmo) V48.atmo.dispose(); } catch (e) { /* noop */ }
      try { if (V48.audio) V48.audio.dispose(); } catch (e) { /* noop */ }
      try { if (V48.preload) V48.preload.dispose(); } catch (e) { /* noop */ }
      try { if (V48.loop) V48.loop.dispose(); } catch (e) { /* noop */ }
      try { if (V93.opt) V93.opt.dispose(); } catch (e) { /* noop */ }
      try { v93ResetEntry('dispose'); } catch (e) { /* noop */ }
      try { if (V93.entry && V93.entry.overlay) V93.entry.overlay.dispose(); if (V93.entry && V93.entry.boss) V93.entry.boss.dispose(); } catch (e) { /* noop */ }
      try { if (V93.hitfeel) V93.hitfeel.dispose(); } catch (e) { /* noop */ }
      try { if (typeof window !== 'undefined' && window.DARKSALT_HITFEEL === V93.hitfeel) window.DARKSALT_HITFEEL = null; } catch (e) { /* noop */ }
      try { if (V48.feel) V48.feel.dispose(); } catch (e) { /* noop */ }
      try { if (V48.guard) V48.guard.dispose(); } catch (e) { /* noop */ }
      try { if (V48.ual.lib) V48.ual.lib.dispose(); } catch (e) { /* noop */ }
      try { if (V49.bridge) V49.bridge.dispose(); } catch (e) { /* noop */ }
      try { if (V92.passes) V92.passes.dispose(); } catch (e) { /* noop */ }
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      composer?.dispose?.();
      renderer.dispose();
    },
  };
  // v4.8.2 — 1막 완전 통합 브리지(뮤즈 BBB~GGG 56모듈 연결: 스토리 10챕터·의뢰 15종·주민 12명·성소 축복·3D 컷신 4종·아즈고라스 3페이즈·에필로그). 실패 시 조용히 폴백.
  // v4.9 — 스토리 시네마틱 배우 접근(getActors): 영웅(그룹·핸들) · 보스(3D 액터) · 적 · 마을 NPC(역할=kind).
  const getActorsV49 = () => ({
    hero: (player && player.group) ? { group: player.group, body: player.body || null, handle: player.hero || null } : null,
    boss: (boss && boss.model && boss.model.group) ? { group: boss.model.group, body: boss.model.body || null, model: boss.model, x: boss.x, z: boss.z, visible: !!boss.model.group.visible } : null,
    enemies: enemies.filter((e) => e && e.alive && e.model && e.model.group).slice(0, 3).map((e) => ({ group: e.model.group, body: e.model.body || null, model: e.model, x: e.x, z: e.z })),
    npcs: (villageNpcs || []).filter((n) => n && n.group && n.isActor3D).map((n) => ({ role: n.kind || n.role || null, kind: n.kind || null, group: n.group, body: n.body || null, model: n, x: n.x, z: n.z })),
  });
  try { Act1BridgeV48.initAct1FullBridge({ THREE, api, camera, scene, camClamp: V48.camClamp, getActors: getActorsV49, getHud: () => makeHudSnapshot(), getSnap: () => { const run = lastState && lastState.rpg && lastState.rpg.dungeon ? lastState.rpg.dungeon.activeRun : null; return { floor: cfg.floor, field: run && run.field != null ? run.field : null, isVillage: !!cfg.isVillage, isBoss: !!cfg.isBoss, playerX: playerObj.x, playerZ: playerObj.z, boss: boss ? { x: boss.x, z: boss.z, alive: !!boss.alive, hp: boss.hp, maxHp: boss.maxHp, hpPct: boss.maxHp ? boss.hp / boss.maxHp : 0, enraged: !!boss.enraged } : null, enemiesAlive: enemies.filter((e) => e.alive).length, frozen, runId: currentRunId }; }, setFrozen: (v) => { forcedFrozen = !!v; applyFrozenFromFlags(); } }); } catch (e) { console.warn('[act1-bridge] init 실패', e); }
  return api;
}
