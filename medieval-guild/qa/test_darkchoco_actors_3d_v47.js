// test_darkchoco_actors_3d_v47.js — 《다크 솔트》 전 액터 3D 관절 교체(v4.7.1) Node 단위 테스트
// 실행: /workspace/work/stock/nodebin/bin/node --experimental-default-type=module medieval-guild/qa/test_darkchoco_actors_3d_v47.js
//
//  · 실제 tools/darkchoco-v4/vendor/three.min.js (r147) 로 전 종류(kind) 액터 생성·스킨드 메시·22본 스켈레톤 검증
//  · 6.5~7등신 비례(자연 키 1.88 · 머리 높이 0.25 → 7.5등신 이내) · 인간형 그룹 1.1배 체격
//  · 관절 애니메이션(걷기→다리 각도 변화 · 공격 홀드→스윙 · 피격 emissive · 사망 무너짐) · 결정론(같은 시드 같은 트라이앵글)
//  · resolveActorKind: 초코 여신('choko')=null(아틀라스 유지) · 역할별 NPC · 몬스터 kind
//  · dispose(재질 해제·그룹 분리) · 알 수 없는 kind/THREE fail-closed(null)
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as A from '../src/dungeon/darkchoco_actors_3d_v47.js';

const require = createRequire(import.meta.url);
const THREE = require('../tools/darkchoco-v4/vendor/three.min.js');

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) pass += 1; else { fail += 1; console.log('FAIL: ' + name); }
}

const ALL = [
  'ally_lia', 'ally_korban', 'ally_valen', 'ally_mage_f', 'ally_mage_m', 'ally_ranger_m', 'ally_warrior_m',
  'npc_warrior_m', 'npc_warrior_f', 'npc_guard_m', 'npc_villager_m', 'npc_villager_f', 'npc_smith_m',
  'npc_alchemist_f', 'npc_merchant_m', 'npc_guildmaster_m', 'npc_mage_m', 'npc_mage_f',
  'npc_rogue_m', 'npc_rogue_f', 'npc_ranger_m', 'npc_ranger_f', 'npc_paladin_m', 'npc_assassin_m',
  'skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath',
];

check('MODULE_ID', A.MODULE_ID === 'darkchoco_actors_3d_v47');
check('BONES_22 22개', A.BONES_22.length === 22);

// ── kind 해석 ──
check('choko → null (36방향 아틀라스 유지)', A.resolveActorKind({ sprite: 'choko' }, 'choko') === null);
check('skel → skeleton_warrior', A.resolveActorKind({ sprite: 'skel' }, 'skel') === 'skeleton_warrior');
check('boss(3.0) → corrupted_demon', A.resolveActorKind({ sprite: 'boss', height: 3.0 }, 'boss') === 'corrupted_demon');
check('boss(5.4) → azgorath', A.resolveActorKind({ sprite: 'boss', height: 5.4 }, 'boss') === 'azgorath');
check('연금술사 role → npc_alchemist_f', A.resolveActorKind({ sprite: 'mage-f', role: '연금술사' }, 'mage-f') === 'npc_alchemist_f');
check('상인 role → npc_merchant_m', A.resolveActorKind({ sprite: 'rogue', role: '상인' }, 'rogue') === 'npc_merchant_m');
check('길드장 role → npc_guildmaster_m', A.resolveActorKind({ sprite: 'warrior', role: '길드장' }, 'warrior') === 'npc_guildmaster_m');
check('대장장이 role → npc_smith_m', A.resolveActorKind({ sprite: 'warrior', role: '대장장이' }, 'warrior') === 'npc_smith_m');
check('성기사 role → npc_paladin_m', A.resolveActorKind({ sprite: 'warrior', role: '성기사' }, 'warrior') === 'npc_paladin_m');
check('궁수-f role → npc_ranger_f', A.resolveActorKind({ sprite: 'ranger-f', role: '궁수' }, 'ranger-f') === 'npc_ranger_f');
check('알 수 없는 kind → null', A.createActor3D(THREE, 'no_such_kind', {}) === null);
check('THREE 없음 → null', A.createActor3D(null, 'ally_lia', {}) === null);

// ── 전 종류 생성 ──
const created = {};
for (const k of ALL) {
  const m = A.createActor3D(THREE, k, { spriteKey: k, seed: 42 });
  created[k] = m;
  check(k + ' 생성', !!m);
  if (!m) continue;
  check(k + ' isActor3D·빌보드 아님', m.isActor3D === true && m.billboard === false && m.spriteMesh === null);
  check(k + ' 22본', m.stats && m.stats.bones === 22 && m.bones && Object.keys(m.bones).length === 22);
  // SkinnedMesh 존재 + 스킨 속성
  let skinned = 0, badAttr = false, meshes = 0;
  m.group.traverse((o) => {
    if (o.isMesh) meshes += 1;
    if (o.isSkinnedMesh) {
      skinned += 1;
      const g = o.geometry;
      if (!g.attributes.skinIndex || !g.attributes.skinWeight || !g.attributes.position) badAttr = true;
    }
  });
  check(k + ' SkinnedMesh 스킨드 렌더', skinned >= 5 && !badAttr);
  check(k + ' 드로우콜 절감(메시 ≤ 40)', meshes <= 40);
  // 높이(인간형 1.7~2.2 · 몬스터 1.8~5.0)
  const human = !['skeleton_warrior', 'skeleton_archer', 'skeleton_champion', 'corrupted_demon', 'azgorath'].includes(k);
  if (human) check(k + ' 인간형 체격 1.7~2.2', m.height >= 1.7 && m.height <= 2.2);
  else check(k + ' 몬스터 키', m.height >= 1.8 && m.height <= 5.0);
}

// ── 관절 애니메이션: 걷기(그룹 이동) → 다리 각도 변화 ──
const w = created['npc_warrior_m'];
if (w) {
  w.group.position.set(0, 0, 0);
  w.update(1 / 60, 0, {});
  const restThigh = w.bones.thighL.rotation.x;
  for (let i = 1; i <= 30; i += 1) { w.group.position.set(0, 0, i * 0.06); w.update(1 / 60, i / 60, {}); }
  const walkThigh = w.bones.thighL.rotation.x;
  check('걷기 — 다리 관절 스윙', Math.abs(walkThigh - restThigh) > 0.08);
  check('걷기 — 팔 반동', Math.abs(w.bones.upperArmL.rotation.x - w.bones.upperArmL.userData.actor3DRest[0]) > 0.03);
  // 공격: 팔 치켜들기(외부 armR -2.0, 본편 windup lerp 와 동일하게 매 프레임 갱신) → 홀드 만료 → 스윙
  for (let i = 0; i < 5; i += 1) { w.armR.rotation.x = -2.0; w.update(1 / 60, 0.9 + i / 60, {}); }
  const windupArm = w.bones.upperArmR.rotation.x;
  check('공격 홀드 — 무기팔 치켜듦', windupArm < -1.2);
  // 홀드 만료 → 스윙 진행(공격 동작 중에는 팔이 내려오며 몸통 회전)
  let sawSwing = false, chestMin = 0;
  for (let i = 6; i <= 24; i += 1) {
    w.update(1 / 60, 0.9 + i / 60, {});
    if (w.debug().swingT > 0) sawSwing = true;
    chestMin = Math.min(chestMin, w.bones.chest.rotation.y);
  }
  check('공격 스윙 진행', sawSwing && chestMin < -0.05);
  // 피격 — emissive 상승
  const mat = w.mats.metal;
  w.update(1 / 60, 1.6, { flash: 0.18 });
  check('피격 — 백열 emissive', mat.emissiveIntensity > 0.5);
  w.update(1 / 60, 1.7, { flash: 0 });
  check('피격 해제 — emissive 원복', mat.emissiveIntensity < 0.1);
  // 사망 — 무너짐(그룹 회전)
  w.group.rotation.x = -Math.PI * 0.45;
  for (let i = 0; i < 20; i += 1) w.update(1 / 60, 1.8 + i / 60, { dead: true });
  check('사망 — 관절 무너짐', w.debug().deadK > 0.6);
}

// ── 활/주문 스타일 ──
const ar = created['skeleton_archer'];
if (ar) {
  ar.armL.rotation.z = -0.9; // 본편 궁수 조준 코드와 동일
  for (let i = 0; i < 8; i += 1) ar.update(1 / 60, i / 60, {});
  check('궁수 조준 — 왼팔 들기', ar.bones.upperArmL.rotation.x < -0.8);
}
const mg = created['ally_mage_f'];
if (mg) check('마법사 — cast 스타일·스태프 오브', mg.debug().style === 'cast' && !!mg.bones.handR.getObjectByName('Staff_Orb'));

// ── 결정론(같은 시드 → 같은 트라이앵글·메시 수) ──
const d1 = A.createActor3D(THREE, 'npc_villager_m', { seed: 99 });
const d2 = A.createActor3D(THREE, 'npc_villager_m', { seed: 99 });
check('결정론 — 같은 시드 동일 통계', d1 && d2 && d1.stats.tris === d2.stats.tris && d1.stats.meshes === d2.stats.meshes);

// ── dispose ──
const dis = created['npc_merchant_m'];
if (dis) {
  const parent = new THREE.Group(); parent.add(dis.group);
  let disposed = 0;
  for (const m of Object.values(dis.mats)) m.addEventListener('dispose', () => { disposed += 1; });
  dis.dispose();
  check('dispose — 재질 해제·그룹 분리', disposed >= 5 && dis.group.parent === null);
}

// ── 소스 규율 · VFX 오라(보스) ──
const src = readFileSync(new URL('../src/dungeon/darkchoco_actors_3d_v47.js', import.meta.url), 'utf8');
check('Math.random 금지', !src.includes('Math.random('));
check('초코 여신 아틀라스 미개입', !src.includes('atlas36') && !src.includes('createChocoGoddess'));
check('VFX v4.6 오라 사용', src.includes('createAuraEffect'));
const az = created['azgorath'];
if (az) check('아즈고라스 — 붉은 오라(vfxAura)', !!az.vfxAura);
const ch = created['npc_villager_f'];
if (ch) check('일반 액터 — 오라 없음(비용 절감)', !ch.vfxAura);

// 정리
for (const k of ALL) { if (created[k]) try { created[k].dispose(); } catch (e) { /* noop */ } }
try { d1 && d1.dispose(); d2 && d2.dispose(); } catch (e) { /* noop */ }

console.log('TOTAL ' + pass + '/' + (pass + fail) + ' PASS');
process.exit(fail ? 1 : 0);
