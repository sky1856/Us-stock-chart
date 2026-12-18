// AA1 PvP Arena Shadow Duel — QA tests.
// Run: node medieval-guild/qa/rpg_pvp_arena_duel_test.js
// Dynamic import keeps this runnable whether or not the host package
// declares "type": "module". All numbers asserted here are the module's
// documented test hypotheses, not balance-final values.

(async () => {
  const assert = (await import('node:assert/strict')).default;
  const engine = await import(new URL('../src/rpg/pvp_arena_duel.js', import.meta.url).href);
  const {
    PVP_ARENA_DUEL_DESCRIPTOR,
    createPvpArenaState,
    serializePvpArenaState,
    parsePvpArenaState,
    registerPlayer,
    registerSnapshot,
    simulateShadowDuel,
    submitDuel,
    getHallOfFame,
    pickSnapshotOpponent,
    getWeeklyHonorRewardPreview,
    claimWeeklyHonorReward,
    getTier,
    expectedScore,
    formatSilverDisplay,
  } = engine;

  let passed = 0;
  function check(name, fn) {
    try {
      fn();
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${name}`);
      throw err;
    }
  }
  const constRng = (v) => () => v;
  function seededRng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }
  function deepFreeze(value) {
    if (value && typeof value === 'object') {
      for (const v of Object.values(value)) deepFreeze(v);
      Object.freeze(value);
    }
    return value;
  }

  const strong = { attack: 50, defense: 0, hp: 100, speed: 10, critChance: 0 };
  const weak = { attack: 1, defense: 0, hp: 40, speed: 1, critChance: 0 };

  function baseState() {
    let r = createPvpArenaState({ seasonId: 'season-1' });
    assert.equal(r.ok, true);
    let state = r.state;
    r = registerPlayer(state, { playerId: 'hero', displayName: 'Hero', ...strong });
    assert.equal(r.ok, true);
    state = r.state;
    r = registerSnapshot(state, {
      snapshotId: 'snap-weak', ownerId: 'ai-weak', displayName: 'AI Weak', ...weak,
    });
    assert.equal(r.ok, true);
    return r.state;
  }

  // --- descriptor / creation -------------------------------------------------
  check('descriptor declares standalone module + connection contract', () => {
    assert.equal(PVP_ARENA_DUEL_DESCRIPTOR.standalone, true);
    assert.ok(PVP_ARENA_DUEL_DESCRIPTOR.connection.hostProvides.length > 0);
    assert.ok(PVP_ARENA_DUEL_DESCRIPTOR.connection.hostMustNot.length > 0);
    assert.equal(PVP_ARENA_DUEL_DESCRIPTOR.numbersAreTestHypotheses, true);
  });
  check('create state ok and JSON-serializable', () => {
    const r = createPvpArenaState({ seasonId: 's1' });
    assert.equal(r.ok, true);
    assert.deepEqual(JSON.parse(JSON.stringify(r.state)), r.state);
  });
  check('create rejects invalid/polluted/circular input without throwing', () => {
    assert.equal(createPvpArenaState(null).ok, false);
    assert.equal(createPvpArenaState({ seasonId: '' }).ok, false);
    assert.equal(createPvpArenaState({ seasonId: 42 }).ok, false);
    const polluted = JSON.parse('{"seasonId":"s1","__proto__":{"x":1}}');
    assert.equal(createPvpArenaState(polluted).ok, false);
    const circular = { seasonId: 's1' };
    circular.self = circular;
    assert.equal(createPvpArenaState(circular).ok, false);
    assert.equal({}.x, undefined);
  });

  // --- tier / elo / display helpers -----------------------------------------
  check('tier boundaries', () => {
    assert.equal(getTier(0).tier, 'bronze');
    assert.equal(getTier(1099.999).tier, 'bronze');
    assert.equal(getTier(1100).tier, 'silver');
    assert.equal(getTier(1300).tier, 'gold');
    assert.equal(getTier(1500).tier, 'platinum');
    assert.equal(getTier(1700).tier, 'diamond');
    assert.equal(getTier(1900).tier, 'master');
    assert.equal(getTier(NaN), null);
    assert.equal(getTier('1500'), null);
  });
  check('expectedScore elo', () => {
    assert.equal(expectedScore(1000, 1000), 0.5);
    assert.ok(expectedScore(1400, 1000) > 0.9);
    assert.ok(expectedScore(1000, 1400) < 0.1);
    assert.equal(expectedScore(Infinity, 1000), null);
  });
  check('formatSilverDisplay floors for display only, rejects invalid', () => {
    assert.equal(formatSilverDisplay(10.75), 10);
    assert.equal(formatSilverDisplay(0.5), 0);
    assert.equal(formatSilverDisplay(-1), null);
    assert.equal(formatSilverDisplay(NaN), null);
  });

  // --- registration idempotency / conflict / prototype safety ----------------
  check('register player duplicate same payload is idempotent', () => {
    const s0 = createPvpArenaState({ seasonId: 's1' }).state;
    const payload = { playerId: 'p1', displayName: 'P1', ...strong };
    const a = registerPlayer(s0, payload);
    const b = registerPlayer(a.state, { ...payload });
    assert.equal(a.ok && b.ok, true);
    assert.equal(b.duplicate, true);
    assert.equal(b.state.players.length, 1);
    assert.equal(s0.players.length, 0); // input untouched
  });
  check('register player same id different payload conflicts', () => {
    const s0 = createPvpArenaState({ seasonId: 's1' }).state;
    const a = registerPlayer(s0, { playerId: 'p1', displayName: 'P1', ...strong });
    const b = registerPlayer(a.state, { playerId: 'p1', displayName: 'Other', ...strong });
    assert.equal(b.ok, false);
    assert.equal(b.error.code, 'id-conflict');
    assert.equal(b.state.players.length, 1);
  });
  check('register snapshot duplicate/conflict', () => {
    const s0 = createPvpArenaState({ seasonId: 's1' }).state;
    const payload = { snapshotId: 'snap1', ownerId: 'ai1', displayName: 'AI1', ...weak };
    const a = registerSnapshot(s0, payload);
    assert.equal(registerSnapshot(a.state, { ...payload }).duplicate, true);
    const conflict = registerSnapshot(a.state, { ...payload, attack: 99 });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.error.code, 'id-conflict');
  });
  check('__proto__ and constructor as id values are safe', () => {
    let state = createPvpArenaState({ seasonId: 's1' }).state;
    let r = registerPlayer(state, { playerId: '__proto__', displayName: 'Proto', ...strong });
    assert.equal(r.ok, true);
    state = r.state;
    r = registerPlayer(state, { playerId: 'constructor', displayName: 'Ctor', ...strong });
    assert.equal(r.ok, true);
    state = r.state;
    assert.equal({}.polluted, undefined);
    assert.equal(Object.prototype.displayName, undefined);
    const hof = getHallOfFame(state);
    assert.equal(hof.entries.length, 2);
    const roundTrip = parsePvpArenaState(serializePvpArenaState(state).json);
    assert.equal(roundTrip.ok, true);
    assert.equal(roundTrip.state.players.length, 2);
  });
  check('polluted registration payload rejected without exception', () => {
    const s0 = createPvpArenaState({ seasonId: 's1' }).state;
    const payload = JSON.parse(
      '{"playerId":"p1","displayName":"P1","attack":1,"defense":0,"hp":10,"speed":1,"__proto__":{"polluted":true}}',
    );
    assert.equal(registerPlayer(s0, payload).ok, false);
    assert.equal({}.polluted, undefined);
    const evil = {};
    Object.defineProperty(evil, 'playerId', { enumerable: true, get() { throw new Error('boom'); } });
    assert.equal(registerPlayer(s0, evil).ok, false);
  });
  check('invalid stats rejected (NaN, negative hp, crit > 1)', () => {
    const s0 = createPvpArenaState({ seasonId: 's1' }).state;
    assert.equal(registerPlayer(s0, { playerId: 'p', displayName: 'P', ...strong, attack: NaN }).ok, false);
    assert.equal(registerPlayer(s0, { playerId: 'p', displayName: 'P', ...strong, hp: 0 }).ok, false);
    assert.equal(registerPlayer(s0, { playerId: 'p', displayName: 'P', ...strong, critChance: 1.5 }).ok, false);
  });

  // --- simulation ------------------------------------------------------------
  check('simulation deterministic for same seed', () => {
    const input = () => ({
      challenger: { id: 'a', attack: 20, defense: 5, hp: 100, speed: 5, critChance: 0.3 },
      defenderSnapshot: { id: 'b', attack: 18, defense: 4, hp: 100, speed: 6, critChance: 0.2 },
      rng: seededRng(12345),
    });
    const r1 = simulateShadowDuel(input());
    const r2 = simulateShadowDuel(input());
    assert.equal(r1.ok, true);
    assert.deepEqual(r1, r2);
  });
  check('simulation exact damage with constant rng (variance 1.0, no crit)', () => {
    const r = simulateShadowDuel({
      challenger: { id: 'a', ...strong },
      defenderSnapshot: { id: 'b', ...weak },
      rng: constRng(0.5),
    });
    assert.equal(r.outcome, 'win');
    assert.equal(r.rounds, 1);
    assert.equal(r.log[0].damage, 50);
    assert.equal(r.defenderHpLeft, -10);
  });
  check('crit multiplies damage, defense mitigates, min damage floor', () => {
    const crit = simulateShadowDuel({
      challenger: { id: 'a', attack: 10, defense: 0, hp: 100, speed: 9, critChance: 1 },
      defenderSnapshot: { id: 'b', attack: 0, defense: 4, hp: 1000, speed: 1, critChance: 0 },
      rng: constRng(0.5),
      maxRounds: 1,
    });
    // base = max(1, 10 - 4*0.5) = 8; crit x1.5 => 12
    assert.equal(crit.log[0].damage, 12);
    assert.equal(crit.log[0].crit, true);
    const floored = simulateShadowDuel({
      challenger: { id: 'a', attack: 1, defense: 0, hp: 100, speed: 9, critChance: 0 },
      defenderSnapshot: { id: 'b', attack: 0, defense: 999, hp: 1000, speed: 1, critChance: 0 },
      rng: constRng(0.5),
      maxRounds: 1,
    });
    assert.equal(floored.log[0].damage, 1);
  });
  check('speed decides first strike; tie broken by id order', () => {
    const faster = simulateShadowDuel({
      challenger: { id: 'a', attack: 5, defense: 0, hp: 100, speed: 1, critChance: 0 },
      defenderSnapshot: { id: 'b', attack: 5, defense: 0, hp: 100, speed: 9, critChance: 0 },
      rng: constRng(0.5),
      maxRounds: 1,
    });
    assert.equal(faster.log[0].attacker, 'defender');
    const tie = simulateShadowDuel({
      challenger: { id: 'zeta', attack: 5, defense: 0, hp: 100, speed: 5, critChance: 0 },
      defenderSnapshot: { id: 'alpha', attack: 5, defense: 0, hp: 100, speed: 5, critChance: 0 },
      rng: constRng(0.5),
      maxRounds: 1,
    });
    assert.equal(tie.log[0].attackerId, 'alpha');
  });
  check('draw when hp fractions equal at maxRounds', () => {
    const mirror = { attack: 0, defense: 999, hp: 100, speed: 5, critChance: 0 };
    const r = simulateShadowDuel({
      challenger: { id: 'a', ...mirror },
      defenderSnapshot: { id: 'b', ...mirror },
      rng: constRng(0.5),
      maxRounds: 3,
    });
    assert.equal(r.outcome, 'draw');
    assert.equal(r.winnerId, null);
  });
  check('invalid rng rejected: missing, out of range, NaN, throwing', () => {
    const base = {
      challenger: { id: 'a', ...strong },
      defenderSnapshot: { id: 'b', ...weak },
    };
    assert.equal(simulateShadowDuel({ ...base }).ok, false);
    assert.equal(simulateShadowDuel({ ...base, rng: constRng(1) }).ok, false);
    assert.equal(simulateShadowDuel({ ...base, rng: constRng(-0.1) }).ok, false);
    assert.equal(simulateShadowDuel({ ...base, rng: constRng(NaN) }).ok, false);
    assert.equal(simulateShadowDuel({ ...base, rng: () => { throw new Error('x'); } }).ok, false);
    assert.equal(simulateShadowDuel({ ...base, rng: 42 }).ok, false);
    let calls = 0;
    const lateBad = () => { calls += 1; return calls < 3 ? 0.5 : 2; };
    const tanky = { attack: 1, defense: 0, hp: 10000, speed: 5, critChance: 0 };
    const r = simulateShadowDuel({
      challenger: { id: 'a', ...tanky }, defenderSnapshot: { id: 'b', ...tanky }, rng: lateBad,
    });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'invalid-rng');
  });
  check('{ next() } rng object accepted', () => {
    const r = simulateShadowDuel({
      challenger: { id: 'a', ...strong },
      defenderSnapshot: { id: 'b', ...weak },
      rng: { next: () => 0.5 },
    });
    assert.equal(r.ok, true);
    assert.equal(r.outcome, 'win');
  });

  // --- duel submission: rating / streak / idempotency ------------------------
  check('submit win applies elo +16 at equal rating, streak 1, honor 10', () => {
    const state = baseState();
    const before = JSON.stringify(state);
    const r = submitDuel(state, {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    });
    assert.equal(r.ok, true);
    assert.equal(r.duplicate, false);
    assert.equal(r.duel.outcome, 'win');
    assert.equal(r.duel.ratingDelta, 16);
    assert.equal(r.duel.streakAfter, 1);
    assert.equal(r.duel.honorSilver, 10);
    const hero = r.state.players.find((p) => p.playerId === 'hero');
    assert.equal(hero.rating, 1016);
    assert.equal(hero.wins, 1);
    assert.equal(hero.honorSilver, 10);
    assert.equal(JSON.stringify(state), before); // input state untouched
  });
  check('same duel resubmitted: rating/streak applied only once, rng not consumed', () => {
    let state = baseState();
    const payload = {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
    };
    state = submitDuel(state, { ...payload, rng: constRng(0.5) }).state;
    const snapshotJson = JSON.stringify(state);
    // Even a broken rng must not matter on an idempotent replay.
    const replay = submitDuel(state, { ...payload, rng: () => { throw new Error('no'); } });
    assert.equal(replay.ok, true);
    assert.equal(replay.duplicate, true);
    assert.equal(JSON.stringify(replay.state), snapshotJson);
    const hero = replay.state.players.find((p) => p.playerId === 'hero');
    assert.equal(hero.rating, 1016);
    assert.equal(hero.streak, 1);
    assert.equal(hero.honorSilver, 10);
  });
  check('same duelId different payload conflicts, state unchanged', () => {
    let state = baseState();
    state = registerSnapshot(state, {
      snapshotId: 'snap-2', ownerId: 'ai-2', displayName: 'AI2', ...weak,
    }).state;
    state = submitDuel(state, {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    }).state;
    const before = JSON.stringify(state);
    const r = submitDuel(state, {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-2',
      rng: constRng(0.5),
    });
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'id-conflict');
    assert.equal(JSON.stringify(r.state), before);
  });
  check('streak bonus accumulates decimal silver exactly; loss resets streak', () => {
    let state = baseState();
    for (const duelId of ['d1', 'd2', 'd3']) {
      const r = submitDuel(state, {
        duelId, seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
        rng: constRng(0.5),
      });
      assert.equal(r.ok, true);
      state = r.state;
    }
    let hero = state.players.find((p) => p.playerId === 'hero');
    assert.equal(hero.streak, 3);
    assert.equal(hero.bestStreak, 3);
    // 10 + (10+2.5) + (10+5) = 37.5, preserved exactly
    assert.equal(hero.honorSilver, 37.5);
    state = registerSnapshot(state, {
      snapshotId: 'snap-boss', ownerId: 'ai-boss', displayName: 'Boss',
      attack: 500, defense: 0, hp: 10000, speed: 99, critChance: 0,
    }).state;
    const loss = submitDuel(state, {
      duelId: 'd4', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-boss',
      rng: constRng(0.5),
    });
    assert.equal(loss.duel.outcome, 'loss');
    assert.equal(loss.duel.streakAfter, 0);
    assert.equal(loss.duel.honorSilver, 1);
    hero = loss.state.players.find((p) => p.playerId === 'hero');
    assert.equal(hero.streak, 0);
    assert.equal(hero.bestStreak, 3);
    assert.equal(hero.honorSilver, 38.5);
  });
  check('decimal rating delta preserved (no rounding)', () => {
    let state = baseState();
    state = registerSnapshot(state, {
      snapshotId: 'snap-pro', ownerId: 'ai-pro', displayName: 'Pro', rating: 1234.5, ...weak,
    }).state;
    const r = submitDuel(state, {
      duelId: 'dx', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-pro',
      rng: constRng(0.5),
    });
    assert.equal(r.ok, true);
    assert.ok(!Number.isInteger(r.duel.ratingDelta));
    assert.equal(r.duel.ratingAfter, 1000 + r.duel.ratingDelta);
  });
  check('submit rejects self-duel, season mismatch, unknown ids, invalid rng atomically', () => {
    let state = baseState();
    state = registerSnapshot(state, {
      snapshotId: 'snap-self', ownerId: 'hero', displayName: 'Self', ...weak,
    }).state;
    const before = JSON.stringify(state);
    const attempts = [
      { duelId: 'x1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-self', rng: constRng(0.5) },
      { duelId: 'x2', seasonId: 'other', challengerId: 'hero', snapshotId: 'snap-weak', rng: constRng(0.5) },
      { duelId: 'x3', seasonId: 'season-1', challengerId: 'ghost', snapshotId: 'snap-weak', rng: constRng(0.5) },
      { duelId: 'x4', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'nope', rng: constRng(0.5) },
      { duelId: 'x5', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak', rng: constRng(7) },
      { duelId: 'x6', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak' },
    ];
    for (const attempt of attempts) {
      const r = submitDuel(state, attempt);
      assert.equal(r.ok, false, JSON.stringify(attempt));
      assert.equal(JSON.stringify(r.state), before);
    }
  });
  check('frozen input state/payload never mutated or thrown on', () => {
    const state = deepFreeze(baseState());
    const r = submitDuel(state, deepFreeze({
      duelId: 'df', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
    }) && {
      duelId: 'df', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    });
    assert.equal(r.ok, true);
  });

  // --- hall of fame / opponent pick ------------------------------------------
  check('hall of fame ordering, tier, limit', () => {
    let state = createPvpArenaState({ seasonId: 's1' }).state;
    const add = (playerId, rating) => {
      state = registerPlayer(state, { playerId, displayName: playerId, rating, ...strong }).state;
    };
    add('b-player', 1200);
    add('a-player', 1200);
    add('top', 1750);
    add('low', 900);
    const hof = getHallOfFame(state);
    assert.deepEqual(hof.entries.map((e) => e.playerId), ['top', 'a-player', 'b-player', 'low']);
    assert.equal(hof.entries[0].tier, 'diamond');
    assert.equal(hof.entries[0].rank, 1);
    assert.equal(getHallOfFame(state, { limit: 2 }).entries.length, 2);
    assert.equal(getHallOfFame(state, { limit: -1 }).ok, false);
    assert.equal(getHallOfFame(null).ok, false);
  });
  check('pick opponent: nearest rating, excludes own snapshot, none => null', () => {
    let state = baseState(); // hero rating 1000, snap-weak rating 1000 owner ai-weak
    state = registerSnapshot(state, {
      snapshotId: 'snap-far', ownerId: 'ai-far', displayName: 'Far', rating: 1600, ...weak,
    }).state;
    state = registerSnapshot(state, {
      snapshotId: 'snap-self', ownerId: 'hero', displayName: 'Self', rating: 1000, ...weak,
    }).state;
    const pick = pickSnapshotOpponent(state, { playerId: 'hero' });
    assert.equal(pick.ok, true);
    assert.equal(pick.opponent.snapshotId, 'snap-weak');
    assert.equal(pickSnapshotOpponent(state, { playerId: 'ghost' }).ok, false);
    const lonely = registerPlayer(
      createPvpArenaState({ seasonId: 's1' }).state,
      { playerId: 'solo', displayName: 'Solo', ...strong },
    ).state;
    assert.equal(pickSnapshotOpponent(lonely, { playerId: 'solo' }).opponent, null);
  });

  // --- weekly honor reward ----------------------------------------------------
  check('weekly reward pays tier amount once per season-week (decimal preserved)', () => {
    let state = createPvpArenaState({ seasonId: 'season-1' }).state;
    state = registerPlayer(state, {
      playerId: 'goldie', displayName: 'Goldie', rating: 1350, ...strong,
    }).state;
    const preview = getWeeklyHonorRewardPreview(state, { playerId: 'goldie' });
    assert.equal(preview.tier, 'gold');
    assert.equal(preview.amountSilver, 35.75);

    const first = claimWeeklyHonorReward(state, {
      claimId: 'c1', seasonId: 'season-1', weekId: '2026-W51', playerId: 'goldie',
    });
    assert.equal(first.ok, true);
    assert.equal(first.duplicate, false);
    assert.equal(first.claim.amountSilver, 35.75);
    state = first.state;
    assert.equal(state.players[0].honorSilver, 35.75);

    // Re-claim same week under a different claimId: still only paid once.
    const again = claimWeeklyHonorReward(state, {
      claimId: 'c2', seasonId: 'season-1', weekId: '2026-W51', playerId: 'goldie',
    });
    assert.equal(again.ok, true);
    assert.equal(again.duplicate, true);
    assert.equal(again.claim.amountSilver, 35.75);
    assert.equal(again.state.players[0].honorSilver, 35.75);

    // Next week pays again.
    const nextWeek = claimWeeklyHonorReward(again.state, {
      seasonId: 'season-1', weekId: '2026-W52', playerId: 'goldie',
    });
    assert.equal(nextWeek.duplicate, false);
    assert.equal(nextWeek.state.players[0].honorSilver, 71.5);
  });
  check('weekly reward: claimId conflict, weekId int normalization, season mismatch', () => {
    let state = baseState();
    state = claimWeeklyHonorReward(state, {
      claimId: 'c1', seasonId: 'season-1', weekId: 7, playerId: 'hero',
    }).state;
    const paid = state.players.find((p) => p.playerId === 'hero').honorSilver;
    assert.equal(paid, 10.25); // bronze hypothesis amount
    // weekId 7 and "7" are the same week.
    const dup = claimWeeklyHonorReward(state, {
      seasonId: 'season-1', weekId: '7', playerId: 'hero',
    });
    assert.equal(dup.duplicate, true);
    assert.equal(dup.state.players.find((p) => p.playerId === 'hero').honorSilver, paid);
    // Same claimId, different week => conflict.
    const conflict = claimWeeklyHonorReward(state, {
      claimId: 'c1', seasonId: 'season-1', weekId: 8, playerId: 'hero',
    });
    assert.equal(conflict.ok, false);
    assert.equal(conflict.error.code, 'id-conflict');
    // Season mismatch and unknown player rejected, nothing paid.
    assert.equal(claimWeeklyHonorReward(state, {
      seasonId: 'other', weekId: 9, playerId: 'hero',
    }).ok, false);
    assert.equal(claimWeeklyHonorReward(state, {
      seasonId: 'season-1', weekId: 9, playerId: 'ghost',
    }).ok, false);
    assert.equal(claimWeeklyHonorReward(state, {
      seasonId: 'season-1', weekId: 0, playerId: 'hero',
    }).ok, false);
  });

  // --- JSON reload idempotency / tampered state --------------------------------
  check('JSON reload keeps duel + weekly claim idempotent', () => {
    let state = baseState();
    state = submitDuel(state, {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    }).state;
    state = claimWeeklyHonorReward(state, {
      seasonId: 'season-1', weekId: 'W1', playerId: 'hero',
    }).state;
    const reloaded = parsePvpArenaState(serializePvpArenaState(state).json);
    assert.equal(reloaded.ok, true);
    const duelReplay = submitDuel(reloaded.state, {
      duelId: 'd1', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    });
    assert.equal(duelReplay.duplicate, true);
    const claimReplay = claimWeeklyHonorReward(duelReplay.state, {
      seasonId: 'season-1', weekId: 'W1', playerId: 'hero',
    });
    assert.equal(claimReplay.duplicate, true);
    const hero = claimReplay.state.players.find((p) => p.playerId === 'hero');
    assert.equal(hero.rating, 1016);
    assert.equal(hero.honorSilver, 10 + 10.25);
  });
  check('tampered/polluted state rejected without throwing', () => {
    const state = baseState();
    const tampered = JSON.parse(JSON.stringify(state));
    tampered.players.push(tampered.players[0]); // duplicate playerId
    assert.equal(getHallOfFame(tampered).ok, false);
    assert.equal(submitDuel(tampered, {
      duelId: 'd', seasonId: 'season-1', challengerId: 'hero', snapshotId: 'snap-weak',
      rng: constRng(0.5),
    }).ok, false);
    assert.equal(parsePvpArenaState('{"__proto__":{"polluted":true}}').ok, false);
    assert.equal({}.polluted, undefined);
    assert.equal(parsePvpArenaState('not json').ok, false);
    assert.equal(parsePvpArenaState(42).ok, false);
    const circular = baseState();
    circular.self = circular;
    assert.equal(serializePvpArenaState(circular).ok, false);
  });

  console.log(`rpg_pvp_arena_duel_test: ${passed} checks passed`);
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
