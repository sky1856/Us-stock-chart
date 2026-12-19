// test_monster_3d_archetypes.js — EE3 monster_3d_archetypes 단위 테스트 (MUSE).
// 실행: node medieval-guild/qa/test_monster_3d_archetypes.js
// 실제 3D 렌더링은 검증하지 않는다. 데이터 무결성/순수성/불변성만 검사한다.
import { readFileSync } from 'node:fs';
import {
  MATERIAL_CODE_REFS, WEAPON_KINDS, ARCHETYPE_LIMITS,
  listMonsterArchetypeIds, hasMonsterArchetype, getMonsterArchetype,
  listMonsterArchetypes, getWeaponSocket, getAttackMotion,
  buildMonster3dSpec, validateMonsterArchetype, validateMonster3dArchetypes,
} from '../src/monster_3d_archetypes.js';

let pass = 0; let fail = 0;
function check(name, cond) {
  if (cond) { pass += 1; } else { fail += 1; console.log(`FAIL: ${name}`); }
}
const near = (a, b) => Math.abs(a - b) < 1e-9;
const clone = (v) => JSON.parse(JSON.stringify(v));

// 레지스트리 무결성
const ids = listMonsterArchetypeIds();
check('registry valid', validateMonster3dArchetypes().length === 0);
check('at least 5 archetypes', ids.length >= 5);
check('ids unique', new Set(ids).size === ids.length);
const all = listMonsterArchetypes();
for (const name of ['해골 전사', '타락 궁수', '잿빛 구울', '지옥 사냥개']) {
  check(`has ${name}`, all.some((a) => a.nameKo === name));
}
check('has act boss', all.some((a) => a.tier === 'boss' && a.nameKo.includes('액트 보스')));
check('material refs are the standard four',
  JSON.stringify([...MATERIAL_CODE_REFS].sort())
    === JSON.stringify(['DARK_IRON', 'LEATHER_WORN', 'RUNE_GLOW', 'STEEL_BLADE']));
check('every palette code is a standard ref',
  all.every((a) => a.palette.every((p) => MATERIAL_CODE_REFS.includes(p.materialCode))));
check('every socket accepts known weapons',
  all.every((a) => a.sockets.every((s) => s.accepts.length > 0
    && s.accepts.every((w) => WEAPON_KINDS.includes(w)))));

// 아키타입별 비율/타이밍 범위 (검증기와 독립적으로 재확인)
for (const a of all) {
  const seg = a.proportions.segmentRatios;
  check(`${a.id} segment ratios sum to 1`, near(seg.head + seg.torso + seg.legs, 1));
  check(`${a.id} height in range`,
    a.heightM >= ARCHETYPE_LIMITS.heightM[0] && a.heightM <= ARCHETYPE_LIMITS.heightM[1]);
  check(`${a.id} has weapon socket`, a.sockets.length >= 1);
  check(`${a.id} motion count`, a.motions.length >= (a.tier === 'boss' ? 3 : 2));
  for (const m of a.motions) {
    check(`${a.id}/${m.id} total = windup+strike+recover`,
      m.totalMs === m.windupMs + m.strikeMs + m.recoverMs);
    check(`${a.id}/${m.id} hit inside strike window`,
      m.hitAtMs >= m.windupMs && m.hitAtMs <= m.windupMs + m.strikeMs);
    check(`${a.id}/${m.id} telegraph covers windup`, m.telegraphMs === m.windupMs);
    check(`${a.id}/${m.id} socket exists`, a.sockets.some((s) => s.id === m.socketId));
  }
  for (const p of a.palette) {
    check(`${a.id}/${p.slot} hex`, /^#[0-9A-Fa-f]{6}$/.test(p.colorHex));
    check(`${a.id}/${p.slot} roughness/metalness in [0,1]`,
      p.roughness >= 0 && p.roughness <= 1 && p.metalness >= 0 && p.metalness <= 1);
    if (p.materialCode === 'RUNE_GLOW') {
      check(`${a.id}/${p.slot} glow emits`, p.emissiveIntensity >= 0.5);
    }
  }
}
const boss = all.find((a) => a.tier === 'boss');
check('boss taller than normals',
  all.filter((a) => a.tier === 'normal').every((a) => boss.heightM > a.heightM));
check('hound is quadruped', getMonsterArchetype('hell_hound').posture === 'quadruped');
check('archer has bow socket',
  getMonsterArchetype('fallen_archer').sockets.some((s) => s.accepts.includes('bow')));

// 순수성: 전역 난수/DOM 토큰이 소스에 없어야 한다
const src = readFileSync(new URL('../src/monster_3d_archetypes.js', import.meta.url), 'utf8');
check('no global rng token', !src.includes('Math' + '.random'));
check('no DOM tokens', !/\b(document|window|localStorage)\b/.test(src));
check('no imports (no cross-file dependency)', !/^\s*import\s/m.test(src));

// 조회/결정론
check('has known', hasMonsterArchetype('skeleton_warrior') === true);
check('get deterministic',
  JSON.stringify(getMonsterArchetype('ashen_ghoul'))
    === JSON.stringify(getMonsterArchetype('ashen_ghoul')));
check('get returns distinct objects',
  getMonsterArchetype('ashen_ghoul') !== getMonsterArchetype('ashen_ghoul'));
check('socket lookup', getWeaponSocket('skeleton_warrior', 'right_hand').accepts.includes('sword'));
check('motion lookup', getAttackMotion('act_boss_ashen_lord', 'rune_nova').arcDeg === 360);

// 알 수 없는/오염 입력 fail-closed
for (const badId of ['nope', '', 'SKELETON_WARRIOR', ' skeleton_warrior', null, undefined, 42, {}, [], ['skeleton_warrior']]) {
  check(`get unknown ${JSON.stringify(badId)} null`, getMonsterArchetype(badId) === null);
  check(`has unknown ${JSON.stringify(badId)} false`, hasMonsterArchetype(badId) === false);
}
check('socket unknown archetype null', getWeaponSocket('nope', 'right_hand') === null);
check('socket unknown socket null', getWeaponSocket('skeleton_warrior', 'tail') === null);
check('socket non-string null', getWeaponSocket('skeleton_warrior', 3) === null);
check('motion unknown null', getAttackMotion('skeleton_warrior', 'fireball') === null);
check('motion non-string null', getAttackMotion(null, 'slash') === null);

// 불변성: 반환 객체 변조 시도가 레지스트리를 오염시키지 않는다
const victim = getMonsterArchetype('skeleton_warrior');
check('returned frozen', Object.isFrozen(victim) && Object.isFrozen(victim.motions)
  && Object.isFrozen(victim.motions[0]) && Object.isFrozen(victim.palette[0]));
try { victim.heightM = 99; } catch { /* strict mode */ }
try { victim.motions[0].windupMs = 1; } catch { /* strict mode */ }
try { victim.sockets.push({ id: 'evil' }); } catch { /* strict mode */ }
const after = getMonsterArchetype('skeleton_warrior');
check('registry height unpolluted', after.heightM === 1.78);
check('registry motion unpolluted', after.motions[0].windupMs === 420);
check('registry sockets unpolluted', after.sockets.length === 3);
check('ids list frozen', Object.isFrozen(ids));
check('material refs frozen', Object.isFrozen(MATERIAL_CODE_REFS));

// buildMonster3dSpec: 스케일링과 fail-closed
const base = buildMonster3dSpec('hell_hound');
check('spec default scale 1', base.scaleMultiplier === 1 && near(base.heightM, 1.05));
const big = buildMonster3dSpec('hell_hound', { scaleMultiplier: 2 });
check('spec scaled height/hitbox', near(big.heightM, 2.1) && near(big.hitbox.heightM, 2.0));
check('spec scaled socket offset',
  near(big.sockets[0].offsetM.z, base.sockets[0].offsetM.z * 2));
check('spec scaled range, timing unchanged',
  near(big.motions[0].rangeM, base.motions[0].rangeM * 2)
  && big.motions[0].windupMs === base.motions[0].windupMs
  && big.motions[0].totalMs === base.motions[0].totalMs);
check('spec deterministic',
  JSON.stringify(buildMonster3dSpec('hell_hound', { scaleMultiplier: 1.5 }))
    === JSON.stringify(buildMonster3dSpec('hell_hound', { scaleMultiplier: 1.5 })));
check('spec frozen', Object.isFrozen(big) && Object.isFrozen(big.sockets[0].offsetM));
for (const badOpts of [
  { scaleMultiplier: 0 }, { scaleMultiplier: 0.49 }, { scaleMultiplier: 3.01 },
  { scaleMultiplier: NaN }, { scaleMultiplier: Infinity }, { scaleMultiplier: '2' },
  { scaleMultiplier: null }, { unknownKey: 1 }, { constructor: 1 },
  JSON.parse('{"__proto__":{"polluted":true}}'),
  null, 2, 'x', [], () => {},
]) {
  check(`spec bad options ${String(JSON.stringify(badOpts))} null`,
    buildMonster3dSpec('hell_hound', badOpts) === null);
}
check('spec unknown archetype null', buildMonster3dSpec('nope') === null);
check('prototype unpolluted', ({}).polluted === undefined);
check('spec scale bounds inclusive',
  buildMonster3dSpec('hell_hound', { scaleMultiplier: 0.5 }) !== null
  && buildMonster3dSpec('hell_hound', { scaleMultiplier: 3 }) !== null);

// 검증기가 변조된 후보를 잡아낸다
const good = clone(getMonsterArchetype('skeleton_warrior'));
check('validator accepts good clone', validateMonsterArchetype(good).length === 0);
const tamperCases = [
  ['ratio sum', (a) => { a.proportions.segmentRatios.head = 0.9; }],
  ['height range', (a) => { a.heightM = 99; }],
  ['unknown material', (a) => { a.palette[0].materialCode = 'PLASTIC'; }],
  ['bad hex', (a) => { a.palette[0].colorHex = 'red'; }],
  ['glow without emission', (a) => {
    a.palette.find((p) => p.materialCode === 'RUNE_GLOW').emissiveIntensity = 0;
  }],
  ['hit outside strike', (a) => { a.motions[0].hitAtMs = a.motions[0].windupMs - 1; }],
  ['total mismatch', (a) => { a.motions[0].totalMs += 1; }],
  ['telegraph shorter than windup', (a) => { a.motions[0].telegraphMs -= 1; }],
  ['unknown socket ref', (a) => { a.motions[0].socketId = 'tail'; }],
  ['duplicate socket', (a) => { a.sockets.push(clone(a.sockets[0])); }],
  ['unknown weapon kind', (a) => { a.sockets[0].accepts = ['laser']; }],
  ['NaN timing', (a) => { a.motions[0].windupMs = NaN; }],
  ['Infinity range', (a) => { a.motions[0].rangeM = Infinity; }],
  ['hitbox too tall', (a) => { a.hitbox.heightM = a.heightM * 2; }],
  ['missing motions', (a) => { a.motions = a.motions.slice(0, 1); }],
];
for (const [name, mutate] of tamperCases) {
  const candidate = clone(good);
  mutate(candidate);
  check(`validator catches ${name}`, validateMonsterArchetype(candidate).length > 0);
}
for (const badCandidate of [null, undefined, 42, 'x', [], () => {}]) {
  check(`validator rejects ${String(badCandidate)}`,
    validateMonsterArchetype(badCandidate).length > 0);
}
const evilGetter = {};
Object.defineProperty(evilGetter, 'id', { get() { throw new Error('boom'); } });
check('validator survives throwing getter', validateMonsterArchetype(evilGetter).length > 0);
check('registry validator rejects non-array', validateMonster3dArchetypes({}).length > 0);
check('registry validator rejects too few',
  validateMonster3dArchetypes([clone(good)]).length > 0);
const dupRegistry = clone(all);
dupRegistry.push(clone(all[0]));
check('registry validator catches duplicate id',
  validateMonster3dArchetypes(dupRegistry).some((e) => e.includes('duplicate')));
const noBoss = clone(all).filter((a) => a.tier !== 'boss');
check('registry validator catches missing boss',
  validateMonster3dArchetypes(noBoss).length > 0);
check('validator errors frozen', Object.isFrozen(validateMonsterArchetype(null)));

console.log(`monster_3d_archetypes: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
