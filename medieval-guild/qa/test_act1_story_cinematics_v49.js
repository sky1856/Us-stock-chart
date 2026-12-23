// test_act1_story_cinematics_v49.js — 1막 스토리 시네마틱 6컷 모듈 Node QA (THREE·DOM 없음)
//   실행: node --experimental-default-type=module qa/test_act1_story_cinematics_v49.js
import assert from 'node:assert/strict';
import * as SC from '../src/dungeon/act1_story_cinematics_v49.js';
import * as StoryCh from '../src/rpg/act1_story_chapters_v48.js';
import * as Cut48 from '../src/dungeon/darkchoco_cutscene_v48.js';

let n = 0; const fails = [];
const t = (name, fn) => { try { fn(); n += 1; } catch (e) { fails.push([name, e && e.message || String(e)]); } };

/* ── 가짜 THREE 카메라·배우 ─────────────────────────────────────────── */
function vec3(x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
  };
}
function rot3() {
  return {
    x: 0, y: 0, z: 0,
    set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; },
  };
}
function makeCamera() {
  const cam = {
    position: vec3(0, 15, 12), quaternion: { x: 0, y: 0, z: 0, w: 1, set(a, b, c, d) { this.x = a; this.y = b; this.z = c; this.w = d; } },
    fov: 40, zoom: 1, projections: 0, lookAtCalls: 0,
    lookAt(x, y, z) { this.look = [x, y, z]; this.lookAtCalls += 1; },
    rotateZ(r) { this.roll = (this.roll || 0) + r; },
    updateProjectionMatrix() { this.projections += 1; },
  };
  cam.quaternion.set(0.1, 0.2, 0.3, 0.9);
  return cam;
}
function makeActor(kind) {
  const g = { position: vec3(2, 0, -3), rotation: rot3() };
  if (kind === 'hero') g.rotation.y = 0.6;
  const body = { position: vec3(0, 0.02, 0), rotation: rot3(), scale: vec3(1, 1, 1) };
  const actor = { group: g, body, model: null, handle: null, role: null };
  if (kind === 'hero') {
    actor.handle = {
      attacks: [], updates: 0,
      triggerAttack(d) { this.attacks.push(d); },
      update(dt) { this.updates += 1; },
    };
  } else {
    actor.model = {
      armR: { rotation: rot3() }, armL: { rotation: rot3() }, updates: 0,
      update(dt, time) { this.updates += 1; this.lastT = time; },
    };
  }
  if (kind === 'npc') actor.role = 'guard';
  return actor;
}
const actors = {
  hero: makeActor('hero'), boss: makeActor('boss'),
  enemies: [makeActor('wraith')], npcs: [makeActor('npc')],
};

/* ── 1. 카탈로그 데이터 ─────────────────────────────────────────────── */
t('카탈로그 6컷 검증', () => {
  const v = SC.validateCatalog();
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.equal(v.count, 6);
  assert.ok(v.totalSec > 95 && v.totalSec <= 115, 'totalSec ' + v.totalSec);
});
t('6컷 순서 = 아르덴 출발 → 황무지 조우 → 카타콤 진입 → 보스 등장 → 격파 → 에필로그', () => {
  assert.deepEqual([...SC.CINEMATIC_IDS], ['arden_departure', 'wasteland_encounter', 'catacomb_entry', 'boss_appearance', 'boss_defeat', 'epilogue']);
});
t('챕터 연결: ch02·ch03·ch06·ch09·ch10 실재 + 격파는 이벤트 트리거', () => {
  const by = Object.fromEntries(SC.STORY_CINEMATICS.map((c) => [c.id, c]));
  assert.equal(by.arden_departure.chapterId, 'ch02_gate');
  assert.equal(by.wasteland_encounter.chapterId, 'ch03_wasteland');
  assert.equal(by.catacomb_entry.chapterId, 'ch06_catacombs');
  assert.equal(by.boss_appearance.chapterId, 'ch09_battle');
  assert.equal(by.boss_defeat.chapterId, null);
  assert.equal(by.epilogue.chapterId, 'ch10_dawn');
  for (const c of SC.STORY_CINEMATICS) if (c.chapterId) assert.ok(StoryCh.getChapter(c.chapterId), 'chapter ' + c.chapterId);
});
t('기존 4컷(뮤즈 BBB1)과 1:1 유지되는 legacyMuseId 3건', () => {
  const by = Object.fromEntries(SC.STORY_CINEMATICS.map((c) => [c.id, c]));
  assert.equal(by.arden_departure.legacyMuseId, 'ashen_gate_departure');
  assert.equal(by.catacomb_entry.legacyMuseId, 'catacomb_seal_release');
  assert.equal(by.boss_appearance.legacyMuseId, 'azgoras_arrival');
  assert.equal(by.wasteland_encounter.legacyMuseId, null);
  assert.equal(by.boss_defeat.legacyMuseId, null);
  assert.equal(by.epilogue.legacyMuseId, null);
});
t('모션 커버리지: 6컷 모두 영웅 모션 1개 이상 + 등장·손짓·무기 뽑기 존재', () => {
  const all = SC.STORY_CINEMATICS.flatMap((c) => c.actions.map((a) => ({ id: c.id, ...a })));
  for (const c of SC.STORY_CINEMATICS) assert.ok(c.actions.some((a) => a.actor === 'hero'), 'hero motion in ' + c.id);
  assert.ok(all.some((a) => a.motion === 'draw_weapon'), 'draw_weapon');
  assert.ok(all.some((a) => a.motion === 'raise_weapon'), 'raise_weapon');
  assert.ok(all.some((a) => a.motion === 'wave'), 'npc wave');
  assert.ok(all.some((a) => a.actor === 'boss' && a.motion === 'emerge'), 'boss emerge');
  assert.ok(all.some((a) => a.actor === 'boss' && a.motion === 'collapse'), 'boss collapse');
  assert.ok(all.some((a) => a.actor === 'wraith' && a.motion === 'emerge'), 'wraith emerge');
});
t('모바일 844×390 자막 길이 가드(≤46자) · 컷당 자막 2~4개 · 겹침 없음', () => {
  for (const c of SC.STORY_CINEMATICS) {
    assert.ok(c.subtitles.length >= 2 && c.subtitles.length <= 4, c.id + ' subs');
    for (const s of c.subtitles) {
      assert.ok(s.text.length <= 46, c.id + ' len ' + s.text.length + ' :: ' + s.text);
      assert.ok(/[가-힣]/.test(s.text), 'hangul');
    }
  }
});
t('검증기: 잘못된 정의를 거부(기간 불일치·자막 겹침·미지 모션·overrun)', () => {
  const base = SC.getCinematic('boss_defeat');
  const bad1 = { ...base, duration: 9.9 };
  assert.ok(SC.validateCinematic(bad1).length > 0);
  const bad2 = { ...base, subtitles: [{ at: 0, dur: 3, speaker: 'x', speakerId: 'x', text: '가나' }, { at: 2, dur: 3, speaker: 'x', speakerId: 'x', text: '다라' }] };
  assert.ok(SC.validateCinematic(bad2).some((e) => e.includes('겹침')));
  const bad3 = { ...base, actions: [{ at: 0, dur: 1, actor: 'hero', motion: 'emerge' }] };
  assert.ok(SC.validateCinematic(bad3).length > 0);
  assert.ok(SC.validateCinematic({ ...base, actions: [{ at: base.duration - 1, dur: 3, actor: 'hero', motion: 'gesture' }] }).length > 0);
  assert.equal(SC.validateCinematic(base).length, 0);
  assert.equal(SC.getCinematic('nope'), null);
  assert.equal(SC.getCinematic(null), null);
});

/* ── 2. 재생기 ──────────────────────────────────────────────────────── */
t('재생기: 6컷 전부 끝까지 재생 — 자막 콜백·완료·카메라/배우 원상복구', () => {
  for (const def of SC.STORY_CINEMATICS) {
    const cam = makeCamera(); const cam0 = { ...cam.position, fov: cam.fov };
    const subs = []; let completed = 0; let compId = null;
    const player = SC.createStoryCinematicPlayer({}, {
      camera: cam, getActors: () => actors,
      onSubtitle: (p) => subs.push(p ? p.text : null),
      onComplete: (r) => { completed += 1; compId = r.id; },
    });
    const res = player.play(def.id, { origin: [10, 2.6, -6] });
    assert.equal(res.ok, true, def.id);
    assert.equal(res.duration, def.duration);
    assert.equal(player.isPlaying(), true);
    // 0.05초 스텝으로 완주
    let steps = 0;
    while (player.isPlaying() && steps < Math.ceil(def.duration / 0.05) + 20) { player.update(0.05); steps += 1; }
    assert.equal(player.isPlaying(), false, def.id + ' finished');
    assert.equal(completed, 1, def.id + ' onComplete');
    assert.equal(compId, def.id);
    // 자막: 컷 자막 수만큼 본문 + 종료 null
    const texts = subs.filter((x) => x !== null);
    assert.equal(texts.length, def.subtitles.length, def.id + ' subtitles fired');
    assert.equal(subs[subs.length - 1], null, 'subtitle cleared');
    // 카메라 복원
    assert.ok(Math.abs(cam.position.x - cam0.x) < 1e-6 && Math.abs(cam.position.z - cam0.z) < 1e-6, def.id + ' camera restored');
    assert.equal(cam.fov, cam0.fov);
    // 배우 복원(그룹 위치·회전·스케일)
    for (const kind of ['hero', 'boss', 'npc']) {
      const a = kind === 'hero' ? actors.hero : (kind === 'boss' ? actors.boss : actors.npcs[0]);
      assert.ok(Math.abs(a.group.position.x - 2) < 1e-6, kind + ' gx restored');
      assert.ok(Math.abs(a.group.position.y - 0) < 1e-6, kind + ' gy restored');
      assert.ok(Math.abs(a.group.rotation.x - 0) < 1e-6, kind + ' rx restored');
      assert.ok(Math.abs(a.body.position.y - 0.02) < 1e-6, kind + ' body restored');
      assert.ok(Math.abs(a.body.scale.x - 1) < 1e-6, kind + ' scale restored');
    }
  }
});
t('재생기: boss_appearance 중 보스 등장(y 상승)·포효(팔 들기)·영웅 무기 클립 트리거', () => {
  const cam = makeCamera();
  const player = SC.createStoryCinematicPlayer({}, { camera: cam, getActors: () => actors });
  const hero = actors.hero; const boss = actors.boss;
  hero.handle.attacks.length = 0; const bossUpdates0 = boss.model.updates;
  const res = player.play('boss_appearance', { origin: [0, 2.6, -6] });
  assert.equal(res.ok, true);
  // 1.5초: 등장 중 — 보스가 기준 위치 아래에서 올라오는 중
  for (let i = 0; i < 15; i += 1) player.update(0.1);
  assert.ok(boss.group.position.y < -0.2 && boss.group.position.y > -2.2, 'boss rising y=' + boss.group.position.y);
  // 5초: 포효 + 영웅 무기 트리거(7.4s 이전이라 아직 없음)
  for (let i = 0; i < 35; i += 1) player.update(0.1);
  assert.ok(boss.model.armR.rotation.x < -0.2, 'boss roar arm raised');
  assert.ok(boss.model.updates > bossUpdates0, 'boss model.update driven');
  // 8.2초: 영웅 draw_weapon 트리거 완료
  for (let i = 0; i < 32; i += 1) player.update(0.1);
  assert.ok(hero.handle.attacks.length >= 1, 'hero triggerAttack called');
  // 카메라가 원점 기준으로 이동했는지(원점 0,2.6,-6 + pos)
  assert.ok(Math.abs(cam.position.y - (2.6 + 3.0)) < 2.0, 'camera y follows keyframes: ' + cam.position.y);
  player.skip();
  assert.equal(player.isPlaying(), false);
  assert.ok(Math.abs(boss.group.position.y) < 1e-6, 'boss restored after skip');
  assert.equal(boss.model.armR.rotation.x, 0, 'proxy reset');
});
t('재생기: skip 은 즉시 복원 + onComplete 미호출 + 멱등', () => {
  const cam = makeCamera();
  let completed = 0;
  const player = SC.createStoryCinematicPlayer({}, { camera: cam, getActors: () => actors, onComplete: () => { completed += 1; } });
  player.play('wasteland_encounter', { origin: [0, 3.0, 0] });
  for (let i = 0; i < 45; i += 1) player.update(0.1);
  assert.equal(player.isPlaying(), true);
  const r1 = player.skip();
  assert.equal(r1.ok, true); assert.equal(r1.skipped, true); assert.equal(r1.restored, true);
  assert.equal(completed, 0);
  assert.ok(Math.abs(cam.position.y - 15) < 1e-6, 'camera restored to saved');
  const r2 = player.skip();
  assert.equal(r2.ok, false);
  const st = player.update(0.1);
  assert.equal(st.playing, false);
});
t('재생기: 결정론 — 같은 시각의 카메라 자세는 스텝 분할과 무관', () => {
  const camA = makeCamera(); const camB = makeCamera();
  const pA = SC.createStoryCinematicPlayer({}, { camera: camA, getActors: () => actors });
  const pB = SC.createStoryCinematicPlayer({}, { camera: camB, getActors: () => actors });
  pA.play('catacomb_entry', { origin: [1, 2.6, -3] }); pB.play('catacomb_entry', { origin: [1, 2.6, -3] });
  for (let i = 0; i < 50; i += 1) pA.update(0.1);
  for (let i = 0; i < 25; i += 1) pB.update(0.2);
  const a = pA.getLastPose(); const b = pB.getLastPose();
  assert.ok(Math.abs(a.position[0] - b.position[0]) < 1e-6 && Math.abs(a.position[1] - b.position[1]) < 1e-6);
  assert.ok(Math.abs(a.fov - b.fov) < 1e-6);
  pA.skip(); pB.skip();
});
t('재생기: reducedMotion 이면 셰이크 0', () => {
  const cam = makeCamera();
  const p = SC.createStoryCinematicPlayer({}, { camera: cam, getActors: () => actors, reducedMotion: true });
  p.play('boss_defeat', { origin: [0, 2.6, 0] });
  for (let i = 0; i < 10; i += 1) p.update(0.1);
  assert.equal(p.getLastPose().shake, 0);
  p.skip();
});
t('재생기: 잘못된 입력 fail-closed + dispose 후 재생 불가', () => {
  const cam = makeCamera();
  const p = SC.createStoryCinematicPlayer({}, { camera: cam, getActors: () => actors });
  assert.equal(p.play('unknown_cut').ok, false);
  assert.equal(p.play('epilogue', { origin: [0, 0] }).ok, false);
  assert.equal(p.play('epilogue', { bogus: 1 }).ok, false);
  assert.equal(p.isPlaying(), false);
  const ok = p.play('epilogue', { origin: [0, 3, 0] });
  assert.equal(ok.ok, true);
  p.dispose();
  assert.equal(p.play('epilogue').ok, false);
  assert.throws(() => SC.createStoryCinematicPlayer({}, { camera: null }), TypeError);
});
t('재생기: 배우가 없어도(카메라만으로) 6컷 재생 성공', () => {
  for (const def of SC.STORY_CINEMATICS) {
    const cam = makeCamera();
    let done = 0;
    const p = SC.createStoryCinematicPlayer({}, { camera: cam, getActors: () => null, onComplete: () => { done += 1; } });
    assert.equal(p.play(def.id, { origin: [0, 2.6, 0] }).ok, true);
    for (let i = 0; i < Math.ceil(def.duration / 0.25) + 4; i += 1) p.update(0.25);
    assert.equal(done, 1, def.id);
  }
});
t('기존 v48 카메라 감독 규격 호환 — 6컷 모두 evaluateCutscene 동작', () => {
  for (const def of SC.STORY_CINEMATICS) {
    const ev = Cut48.evaluateCutscene(def, def.duration / 2);
    assert.ok(ev && ev.position.length === 3 && ev.look.length === 3, def.id);
    assert.ok(ev.fov >= 20 && ev.fov <= 100);
  }
});

if (fails.length) {
  console.error('FAIL ' + fails.length + ' / ' + (n + fails.length));
  for (const [name, msg] of fails) console.error('  ✗ ' + name + ' :: ' + msg);
  process.exit(1);
}
console.log('PASS ' + n + ' / ' + n + ' — act1_story_cinematics_v49');
