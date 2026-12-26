import test from 'node:test';
import assert from 'node:assert/strict';
import { StarlightWarSim } from '../src/shared/starlightSim';
import {
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  STARLIGHT_MATCH_DEFAULTS,
  type Vec3Net,
} from '../src/shared/starlightProtocol';

function advanceSim(sim: StarlightWarSim, seconds: number, stepDt = 0.05): void {
  const steps = Math.ceil(seconds / stepDt);
  for (let i = 0; i < steps; i++) {
    sim.step(stepDt);
  }
}

function movePlayer(sim: StarlightWarSim, playerId: string, position: Vec3Net): void {
  sim.updatePlayerState(playerId, {
    position,
    yaw: 0,
    pitch: 0,
    form: 'mecha',
    boosting: false,
    firing: false,
    weaponHeat: 0,
    chassisHeat: 0,
    weaponOverheated: false,
    chassisOverheated: false,
    hp: 200,
    shield: 120,
    alive: true,
  });
}

test('P0-1: Simultaneous opposing presence pauses station capture (no instant flip)', () => {
  const sim = new StarlightWarSim({ roomId: 'test-contest', seed: 101 });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-blue-1',
    name: 'BlueAce',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  const red = sim.joinOrReconnect({
    sessionToken: 'tok-red-1',
    name: 'RedAce',
    team: 'red',
    unitId: 'zephyr-rx07',
  });

  // Move Blue into Station B (0, 0, 0) alone -> progresses positively
  movePlayer(sim, blue.player.id, { x: 0, y: 0, z: 0 });
  advanceSim(sim, 3);
  let snap = sim.getSnapshot();
  const bAfterBlue = snap.stations.find((s) => s.id === 'B')!;
  assert.ok(bAfterBlue.captureProgress > 5, 'Blue should make capture progress alone');
  assert.equal(bAfterBlue.owner, null, 'Should not instantly flip in 3s');

  // Red enters Station B simultaneously -> contested & paused
  movePlayer(sim, red.player.id, { x: 5, y: 0, z: 0 });
  const progBefore = bAfterBlue.captureProgress;
  advanceSim(sim, 4);
  snap = sim.getSnapshot();
  const bContested = snap.stations.find((s) => s.id === 'B')!;
  assert.equal(bContested.contested, true);
  assert.equal(bContested.state, 'contested');
  assert.equal(
    Math.round(bContested.captureProgress),
    Math.round(progBefore),
    'Capture progress must pause while both factions contest the zone',
  );
});

test('P0-2: Full pipeline Capture -> Mine -> Load -> Shuttle -> Carrier Docking -> Idempotent Settlement', () => {
  const sim = new StarlightWarSim({
    roomId: 'test-pipeline',
    seed: 202,
    targetEnergy: 1200,
  });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-pipe-b',
    name: 'ConvoyLead',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  movePlayer(sim, blue.player.id, { x: 0, y: 0, z: 0 });

  // Capture Station B
  advanceSim(sim, 18);
  let snap = sim.getSnapshot();
  const stB = snap.stations.find((s) => s.id === 'B')!;
  assert.equal(stB.owner, 'blue', 'Station B should be captured by Blue');
  assert.ok(stB.lockTimer > 0, 'Post-capture lock timer should be active');

  // Wait for mining -> stock fill -> loading -> shuttle launch -> docking at Blue Carrier (0,18,480)
  let sawLoading = false;
  let sawEnRoute = false;
  for (let sec = 0; sec < 85; sec++) {
    advanceSim(sim, 1);
    snap = sim.getSnapshot();
    const curB = snap.stations.find((s) => s.id === 'B')!;
    if (curB.state === 'loading' || snap.shuttles.some((sh) => sh.status === 'loading')) {
      sawLoading = true;
    }
    if (snap.shuttles.some((sh) => sh.status === 'en_route')) {
      sawEnRoute = true;
    }
    if (snap.factions.blue.shuttlesDelivered >= 1) break;
  }

  assert.ok(sawLoading, 'Station should transition through loading state');
  assert.ok(sawEnRoute, 'Shuttle should launch and enter en_route state');
  assert.equal(snap.factions.blue.shuttlesDelivered, 1, 'Shuttle should arrive and dock at carrier');
  assert.ok(snap.factions.blue.bankedEnergy >= 110, 'Banked energy must be credited upon docking');

  const energyRightAfter = snap.factions.blue.bankedEnergy;
  // Step one tick further; same shuttle must never double-settle
  sim.step(0.05);
  assert.equal(sim.getSnapshot().factions.blue.bankedEnergy, energyRightAfter);
});

test('P0-3: Shuttle interception drops salvageable crate; crate recovery credits energy; zero post-match payouts', () => {
  const sim = new StarlightWarSim({
    roomId: 'test-intercept',
    seed: 303,
    targetEnergy: 600,
  });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-int-b',
    name: 'BlueMiner',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  const red = sim.joinOrReconnect({
    sessionToken: 'tok-int-r',
    name: 'RedRaider',
    team: 'red',
    unitId: 'zephyr-rx07',
  });

  // Blue captures B and waits until a shuttle spawns
  movePlayer(sim, blue.player.id, { x: 0, y: 0, z: 0 });
  let shuttleId: string | null = null;
  for (let i = 0; i < 65; i++) {
    advanceSim(sim, 1);
    const sh = sim.getSnapshot().shuttles.find((s) => s.team === 'blue' && s.status === 'en_route');
    if (sh) {
      shuttleId = sh.id;
      break;
    }
  }
  assert.ok(shuttleId, 'A Blue transport shuttle should have launched');

  // Red intercepts and destroys the shuttle
  for (let i = 0; i < 20; i++) {
    const res = sim.applyDamage(red.player.id, 'shuttle', shuttleId!, 200);
    if (res.destroyed) break;
  }
  let snap = sim.getSnapshot();
  assert.equal(snap.factions.blue.shuttlesLost, 1, 'Blue shuttle loss counter increments');
  assert.equal(snap.crates.length, 1, 'Destroyed shuttle must drop a salvageable cargo crate');

  // Move Blue back to carrier so Red can cleanly recover the dropped crate uncontested
  const crate = snap.crates[0];
  movePlayer(sim, blue.player.id, { x: 0, y: 18, z: 480 });
  movePlayer(sim, red.player.id, { ...crate.position });
  advanceSim(sim, STARLIGHT_MATCH_DEFAULTS.crateClaimSec + 1);
  snap = sim.getSnapshot();
  assert.equal(snap.crates.length, 0, 'Crate should be claimed and removed');
  assert.ok(snap.factions.red.bankedEnergy >= crate.energyValue, 'Red must receive crate energy');

  // Fast-forward match duration to trigger match end
  const remaining = Math.ceil(snap.timeRemaining) + 2;
  advanceSim(sim, remaining, 0.25);
  snap = sim.getSnapshot();
  assert.ok(snap.winner !== null, 'Match must conclude on time limit or energy target');

  const finalRedEnergy = snap.factions.red.bankedEnergy;
  const finalBlueEnergy = snap.factions.blue.bankedEnergy;
  // Post-match payouts and damage must be locked
  const postDmg = sim.applyDamage(red.player.id, 'station', 'B', 100);
  assert.equal(postDmg.ok, false);
  advanceSim(sim, 5);
  const afterPost = sim.getSnapshot();
  assert.equal(afterPost.factions.red.bankedEnergy, finalRedEnergy, 'No red payout after match end');
  assert.equal(afterPost.factions.blue.bankedEnergy, finalBlueEnergy, 'No blue payout after match end');
});

test('P0-4: Reconnect via sessionToken restores player identity, credits, and stats cleanly', () => {
  const sim = new StarlightWarSim({ roomId: 'test-reconn', seed: 404 });
  const first = sim.joinOrReconnect({
    sessionToken: 'stable-session-token-xyz',
    name: 'PilotOne',
    team: 'blue',
    unitId: 'titan-tn99',
  });
  sim.reportKill(first.player.id, 'bot', 150, 420);
  sim.disconnectPlayer(first.player.id);
  assert.equal(sim.getConnectedCount(), 0);

  const restored = sim.joinOrReconnect({
    sessionToken: 'stable-session-token-xyz',
    name: 'PilotOne',
    team: 'blue',
    unitId: 'titan-tn99',
  });
  assert.equal(restored.reconnected, true);
  assert.equal(restored.player.id, first.player.id);
  assert.equal(restored.player.credits, first.player.credits + 150);
  assert.equal(restored.player.stats.kills, 1);
  assert.equal(sim.getConnectedCount(), 1);
});

test('P1-1: Transform lifecycle (idle->entering->active->exiting->idle), guard dome & engineer repair', () => {
  const sim = new StarlightWarSim({ roomId: 'test-roles', seed: 505 });
  const eng = sim.joinOrReconnect({
    sessionToken: 'tok-eng',
    name: 'Eng',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  const guard = sim.joinOrReconnect({
    sessionToken: 'tok-grd',
    name: 'Guard',
    team: 'blue',
    unitId: 'titan-tn99',
  });
  const raider = sim.joinOrReconnect({
    sessionToken: 'tok-raid',
    name: 'Raider',
    team: 'red',
    unitId: 'zephyr-rx07',
  });

  // Transform lifecycle: idle -> entering -> active -> exiting -> idle + cooldown enforcement
  const t1 = sim.requestTransform(eng.player.id, 'ship');
  assert.equal(t1.ok, true);
  let pEng = sim.getSnapshot().players.find((p) => p.id === eng.player.id)!;
  assert.equal(pEng.transformPhase, 'entering');
  const tImmediate = sim.requestTransform(eng.player.id, 'mecha');
  assert.equal(tImmediate.ok, false, 'Transform during active transition/cooldown must be rejected');

  const phasesSeen = new Set<string>([pEng.transformPhase]);
  for (let i = 0; i < 40; i++) {
    sim.step(0.05);
    const cur = sim.getSnapshot().players.find((p) => p.id === eng.player.id)!;
    phasesSeen.add(cur.transformPhase);
  }
  pEng = sim.getSnapshot().players.find((p) => p.id === eng.player.id)!;
  assert.equal(pEng.form, 'ship');
  assert.ok(phasesSeen.has('entering') && phasesSeen.has('active') && phasesSeen.has('exiting') && phasesSeen.has('idle'));

  // Capture Station B, damage it, then verify Guard Shield Dome reduces damage and Engineer repairs it
  movePlayer(sim, eng.player.id, { x: 0, y: 0, z: 0 });
  movePlayer(sim, guard.player.id, { x: 8, y: 0, z: 0 });
  advanceSim(sim, 14);
  const dmgNoDome = sim.applyDamage(raider.player.id, 'station', 'B', 100);
  assert.equal(dmgNoDome.applied, 100);

  // Charge & activate Guard shield dome near Station B
  sim.reportKill(guard.player.id, 'player', 100);
  sim.reportKill(guard.player.id, 'player', 100);
  sim.reportKill(guard.player.id, 'player', 100);
  const sk = sim.activatePlayerSkill(guard.player.id, { x: 8, y: 0, z: 0 });
  assert.equal(sk.ok, true);
  const dmgWithDome = sim.applyDamage(raider.player.id, 'station', 'B', 100);
  assert.ok(dmgWithDome.applied < dmgNoDome.applied, 'Heavy Guard dome must mitigate station damage');

  // Engineer repairs Station B
  const rep = sim.applyRepair(eng.player.id, 'station', 'B', 80);
  assert.equal(rep.ok, true);
  assert.ok(rep.repaired > 80, 'Engineer role gets repair bonus');
});

test('P1-2: All 4 dynamic space events run telegraph -> active -> cleanup and avoid spawn-camping', () => {
  const sim = new StarlightWarSim({ roomId: 'test-events', seed: 606 });
  const kinds = ['meteor_fall', 'emp_storm', 'ancient_relic', 'orbital_supply'] as const;
  const blueBase = { x: 0, y: 18, z: 480 };
  const redBase = { x: 0, y: 18, z: -480 };

  for (const kind of kinds) {
    const ev = sim.triggerEventNow(kind);
    assert.equal(ev.kind, kind);
    assert.equal(ev.phase, 'telegraph');

    const distBlue = Math.hypot(ev.position.x - blueBase.x, ev.position.z - blueBase.z);
    const distRed = Math.hypot(ev.position.x - redBase.x, ev.position.z - redBase.z);
    assert.ok(distBlue >= 260, `${kind} must spawn safely away from Blue base (${distBlue}m)`);
    assert.ok(distRed >= 260, `${kind} must spawn safely away from Red base (${distRed}m)`);

    // Advance past telegraph into active
    advanceSim(sim, ev.phaseDuration + 0.5);
    const activeEv = sim.getSnapshot().activeEvent;
    assert.ok(activeEv && activeEv.phase === 'active', `${kind} should transition to active`);

    // Advance past active + cleanup
    advanceSim(sim, activeEv.phaseDuration + 8);
    assert.equal(sim.getSnapshot().activeEvent, null, `${kind} should clean up cleanly`);
  }
});

test('P2: Faction upgrades enforce vault reserve guard & cooldowns; tactical pings enforce rate limit', () => {
  const sim = new StarlightWarSim({ roomId: 'test-p2', seed: 707 });
  const p = sim.joinOrReconnect({
    sessionToken: 'tok-p2',
    name: 'Commander',
    team: 'blue',
    unitId: 'aegis-mk1',
  });

  // Initially 0 energy -> rejected
  const failEmpty = sim.activateFactionUpgrade(p.player.id, 'orbital_scan');
  assert.equal(failEmpty.ok, false);

  // Capture B and deliver shuttles until energy exceeds cost + minVaultReserve
  movePlayer(sim, p.player.id, { x: 0, y: 0, z: 0 });
  const cfg = STARLIGHT_FACTION_UPGRADE_CONFIG.orbital_scan;
  let testedReserveGuard = false;
  for (let sec = 0; sec < 200; sec++) {
    advanceSim(sim, 1);
    const energy = sim.getSnapshot().factions.blue.bankedEnergy;
    if (!testedReserveGuard && energy >= cfg.cost && energy < cfg.cost + cfg.minVaultReserve) {
      const resGuard = sim.activateFactionUpgrade(p.player.id, 'orbital_scan');
      assert.equal(resGuard.ok, false);
      assert.equal(resGuard.reason, 'reserve_guard');
      testedReserveGuard = true;
    }
    if (energy >= cfg.cost + cfg.minVaultReserve) break;
  }

  const snap = sim.getSnapshot();
  assert.ok(snap.factions.blue.bankedEnergy >= cfg.cost + cfg.minVaultReserve);
  const okUp = sim.activateFactionUpgrade(p.player.id, 'orbital_scan');
  assert.equal(okUp.ok, true);

  // Immediate re-trigger blocked by team cooldown
  const cdBlock = sim.activateFactionUpgrade(p.player.id, 'orbital_scan');
  assert.equal(cdBlock.ok, false);
  assert.equal(cdBlock.reason, 'team_cooldown');

  // Tactical ping succeeds then rate-limits immediate repeat
  const ping1 = sim.sendPing(p.player.id, 'escort', { x: 10, y: 0, z: 20 });
  assert.equal(ping1.ok, true);
  const ping2 = sim.sendPing(p.player.id, 'attack', { x: 10, y: 0, z: 20 });
  assert.equal(ping2.ok, false);
  assert.equal(ping2.reason, 'rate_limited');
});

test('Performance benchmark: 20Hz simulation tick latency and snapshot payload size for 12 players', () => {
  const sim = new StarlightWarSim({ roomId: 'bench-room', seed: 909 });
  for (let i = 0; i < 12; i++) {
    const team = i % 2 === 0 ? 'blue' : 'red';
    const joined = sim.joinOrReconnect({
      sessionToken: `bench-${i}`,
      name: `Pilot-${i}`,
      team,
      unitId: 'aegis-mk1',
    });
    movePlayer(sim, joined.player.id, { x: (i - 6) * 40, y: 10, z: team === 'blue' ? 20 : -20 });
  }
  sim.triggerEventNow('emp_storm');

  const durations: number[] = [];
  for (let t = 0; t < 400; t++) {
    const t0 = performance.now();
    sim.step(0.05);
    durations.push(performance.now() - t0);
  }
  durations.sort((a, b) => a - b);
  const avgMs = durations.reduce((s, v) => s + v, 0) / durations.length;
  const p99Ms = durations[Math.floor(durations.length * 0.99)];
  const snapBytes = Buffer.byteLength(JSON.stringify(sim.getSnapshot()), 'utf8');

  console.log(
    `[BENCH] 12-player StarlightWarSim.step(50ms): avg=${avgMs.toFixed(3)}ms p99=${p99Ms.toFixed(3)}ms snapshot=${snapBytes} bytes`,
  );
  assert.ok(avgMs < 5, `Average tick duration must stay well under 5ms (got ${avgMs}ms)`);
  assert.ok(snapBytes < 16384, `Snapshot payload should stay compact under 16KB (got ${snapBytes}B)`);
});
