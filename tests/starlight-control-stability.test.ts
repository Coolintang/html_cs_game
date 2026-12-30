import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { packSnapshot, unpackSnapshot } from '../src/shared/starlight/snapshotWire.ts';
import { STARLIGHT_WEAPONS, VENT_COOLDOWN_SEC } from '../src/shared/starlightProtocol.ts';
import { advanceFlight, boostLocked, type FlightInput } from '../src/shared/starlight/flightMotion.ts';
import { UNIT_STATS_BASE } from '../src/shared/starlight/simConfig.ts';
import type { StarlightSimSnapshot, StarlightUnitId } from '../src/shared/starlightProtocol.ts';
import { EntityInterpolator, type InterpolatedPose } from '../src/games/starlight-guard/engine/EntityInterpolator.ts';

/**
 * Permanent Project Quality Gate: Control Anti-Flicker, Fluidity, Combat Log Isolation & Battlefield Density.
 * Any future gameplay, visual, or networking optimization MUST pass every assertion in this suite.
 */

test('PERMANENT GATE 1: Boost energy hysteresis eliminates Shift-hold 15-20Hz flicker', () => {
  for (const hz of [30, 60, 144]) {
    let energy = 100;
    let exhausted = false;
    let last = -Infinity;
    let transitions = 0;
    for (let frame = 0; frame < 12 * hz; frame++) {
      const next = boostLocked(energy, exhausted, false);
      if (exhausted !== next) {
        assert.ok((frame - last) / hz >= 0.75, 'Boost chattered while holding Shift');
        transitions++;
        last = frame;
      }
      exhausted = next;
      energy = Math.max(0, Math.min(100, energy + (exhausted ? 16 : -28) / hz));
    }
    assert.ok(transitions >= 2 && transitions <= 8);
  }
  assert.equal(boostLocked(1, false, false), true);
  assert.equal(boostLocked(23.99, true, false), true);
  assert.equal(boostLocked(24, true, false), false);
  assert.equal(boostLocked(0, true, true), false);
});

test('PERMANENT GATE 2: 30Hz authoritative sync has zero transform or flight rubber-band flicker', () => {
  const testedUnits: StarlightUnitId[] = ['aegis-mk1', 'exoskeleton-ex09', 'titan-tn99'];

  for (const unitId of testedUnits) {
    const sim = new StarlightWarSim({
      roomId: `stability-${unitId}`,
      seed: 404,
      enableAi: false,
      firstEventDelaySec: 9999,
    });
    const joined = sim.joinOrReconnect({
      sessionToken: `tok-${unitId}`,
      name: 'StabilityPilot',
      team: 'blue',
      unitId,
      moduleId: 'thermal_sink',
    }).player;

    const pos = { ...joined.position };
    const vel = { ...joined.velocity };
    let yaw = joined.yaw;
    let pitch = joined.pitch;
    let flightForm: 'mecha' | 'ship' = joined.form;
    let transformPhase: 'idle' | 'entering' | 'active' | 'exiting' = 'idle';
    let transformTimer = 0;
    let pendingTarget: 'mecha' | 'ship' | null = null;

    const history: Array<{ seq: number; dt: number; input: FlightInput }> = [];
    let seq = 0;
    let netAccum = 0;
    let pendingMotion: FlightInput | null = null;
    let maxReconcileError = 0;
    let maxFrameCorrection = 0;
    let formTransitions = 0;
    let prevForm: 'mecha' | 'ship' = joined.form;

    const dt = 1 / 60;
    const stats = UNIT_STATS_BASE[unitId];
    const returnFrame = 60 + Math.ceil((stats.transformCooldown + 0.15) * 60);
    const totalFrames = returnFrame + 70;

    // 4-5 seconds: cruise -> boost -> rapid turn -> transform to ship -> fly -> transform back
    for (let frame = 0; frame < totalFrames; frame++) {
      // Trigger transform to ship at frame 60, back to mecha after cooldown expires
      if (frame === 60) {
        const res = sim.requestTransform(joined.id, 'ship');
        assert.equal(res.ok, true, `${unitId} should start ship transform`);
        pendingTarget = 'ship';
        transformPhase = 'entering';
        transformTimer = stats.transformDuration;
      } else if (frame === returnFrame) {
        const res = sim.requestTransform(joined.id, 'mecha');
        assert.equal(res.ok, true, `${unitId} should start mecha transform`);
        pendingTarget = 'mecha';
        transformPhase = 'entering';
        transformTimer = stats.transformDuration;
      }

      // Mirror client entering -> active -> exiting flightForm timing
      if (transformPhase === 'entering') {
        transformTimer -= dt;
        if (transformTimer <= 0) {
          flightForm = pendingTarget ?? flightForm;
          transformPhase = 'active';
          transformTimer = 0.25;
        }
      } else if (transformPhase === 'active') {
        transformTimer -= dt;
        if (transformTimer <= 0) {
          transformPhase = 'exiting';
          transformTimer = 0.2;
        }
      } else if (transformPhase === 'exiting') {
        transformTimer -= dt;
        if (transformTimer <= 0) {
          transformPhase = 'idle';
        }
      }

      // Smooth yaw/pitch turns + boost bursts
      if (frame >= 30 && frame < 90) yaw += 0.018;
      if (frame >= 90 && frame < 140) pitch = Math.sin((frame - 90) * 0.06) * 0.25;
      const boost = frame >= 20 && frame < 55;

      const input: FlightInput = {
        moveX: frame >= 100 && frame < 140 ? 0.8 : 0,
        moveY: frame >= 120 && frame < 150 ? 0.5 : 0,
        moveZ: 1,
        yaw,
        pitch,
        boost,
        form: flightForm,
        unitId,
        moduleId: 'thermal_sink',
        overdrive: false,
      };

      const sendPacket = (pkt: FlightInput) => {
        const pktDt = Math.max(0.008, Math.min(0.12, netAccum));
        netAccum = 0;
        const s = ++seq;
        history.push({ seq: s, dt: pktDt, input: pkt });
        sim.applyPlayerInput(joined.id, {
          seq: s,
          dt: pktDt,
          moveX: pkt.moveX,
          moveY: pkt.moveY,
          moveZ: pkt.moveZ,
          yaw: pkt.yaw,
          pitch: pkt.pitch,
          boost: pkt.boost,
          fire: false,
        });
      };

      if (
        pendingMotion &&
        netAccum >= 0.008 &&
        (pendingMotion.boost !== input.boost ||
          pendingMotion.form !== input.form ||
          Math.abs(pendingMotion.moveX - input.moveX) +
            Math.abs(pendingMotion.moveY - input.moveY) +
            Math.abs(pendingMotion.moveZ - input.moveZ) >=
            0.5 ||
          Math.abs(pendingMotion.yaw - input.yaw) + Math.abs(pendingMotion.pitch - input.pitch) >= 0.09)
      ) {
        sendPacket(pendingMotion);
      }
      pendingMotion = input;
      netAccum += dt;
      if (netAccum >= 1 / 30 - 1e-6) sendPacket(input);

      // Client prediction step
      advanceFlight(pos, vel, dt, input, {}, joined.id);

      // 30Hz server tick & snapshot reconciliation (mirrors StarlightEngine.handleServerSnapshot)
      if (frame % 2 === 1) {
        sim.step(1 / 30);
        const snap = sim.getSnapshot();
        const me = snap.players.find((p) => p.id === joined.id)!;
        if (me.form !== prevForm) {
          formTransitions++;
          prevForm = me.form;
        }
        flightForm = me.form;
        while (history.length && history[0].seq <= me.lastProcessedSeq) history.shift();
        const rPos = { ...me.position };
        const rVel = { ...me.velocity };
        for (const cmd of history) {
          advanceFlight(rPos, rVel, cmd.dt, cmd.input, {}, me.id);
        }
        if (netAccum > 0 && pendingMotion) {
          advanceFlight(rPos, rVel, netAccum, pendingMotion, {}, me.id);
        }
        const err = Math.hypot(rPos.x - pos.x, rPos.y - pos.y, rPos.z - pos.z);
        maxReconcileError = Math.max(maxReconcileError, err);
        if (err > 0.16) {
          const blend = err > 1.2 ? 0.35 : 0.16;
          const dx = (rPos.x - pos.x) * blend;
          const dy = (rPos.y - pos.y) * blend;
          const dz = (rPos.z - pos.z) * blend;
          pos.x += dx;
          pos.y += dy;
          pos.z += dz;
          vel.x += (rVel.x - vel.x) * 0.25;
          vel.y += (rVel.y - vel.y) * 0.25;
          vel.z += (rVel.z - vel.z) * 0.25;
          maxFrameCorrection = Math.max(maxFrameCorrection, Math.hypot(dx, dy, dz));
        }
      }
    }

    assert.equal(formTransitions, 2, `${unitId} must perform exactly 2 clean form transitions (mecha->ship->mecha)`);
    assert.ok(
      maxReconcileError < 0.25,
      `${unitId} reconciliation drift peaked at ${maxReconcileError.toFixed(3)}m (must stay < 0.25m for zero flicker)`,
    );
    assert.ok(
      maxFrameCorrection < 0.06,
      `${unitId} single-frame correction peaked at ${maxFrameCorrection.toFixed(3)}m (must stay < 0.06m for zero jitter)`,
    );
  }
});

test('PERMANENT GATE 3: Combat logs strictly separate global broadcasts from Blue/Red faction channels', () => {
  const sim = new StarlightWarSim({
    roomId: 'log-isolation',
    seed: 909,
    enableAi: true,
    firstEventDelaySec: 9999,
  });
  const blueP = sim.joinOrReconnect({
    sessionToken: 'tok-log-blue',
    name: '蓝方指挥',
    team: 'blue',
    unitId: 'aegis-mk1',
  }).player;
  const redP = sim.joinOrReconnect({
    sessionToken: 'tok-log-red',
    name: '红方侦察',
    team: 'red',
    unitId: 'valkyrie-vx42',
  }).player;

  // Trigger a Blue-private skill log and a Red-private skill log
  sim.players.get(blueP.id)!.skillCharge = 100;
  sim.players.get(redP.id)!.skillCharge = 100;
  assert.equal(sim.activatePlayerSkill(blueP.id).ok, true);
  assert.equal(sim.activatePlayerSkill(redP.id).ok, true);

  for (const p of [blueP, redP]) {
    assert.ok(sim.sendPing(p.id, 'rally', p.position).ok);
    sim.broadcasts.push({
      id: 456, code: 'private', teamScope: p.team, text: 'orders', tone: p.team,
      priority: 'info', time: 0, ttl: 2,
    });
  }
  sim.step(1 / 30);
  for (const team of ['blue', 'red'] as const) {
    const frame = sim.getSnapshotForTeam(team);
    assert.deepEqual(frame.pings.map(p => p.team), [team]);
    assert.deepEqual(frame.missions.map(m => m.team), [team]);
    assert.deepEqual(frame.broadcasts.filter(b => b.code === 'private').map(b => b.teamScope), [team]);
  }
  // Trigger a global event log
  sim.triggerEventNow('meteor_fall');

  const fullSnap = sim.getSnapshot();
  const blueSnap = sim.getSnapshotForTeam('blue');
  const redSnap = sim.getSnapshotForTeam('red');

  assert.ok(fullSnap.recentLogs.some((l) => l.scope === 'all'), 'Global logs must be tagged scope="all"');
  assert.ok(fullSnap.recentLogs.some((l) => l.scope === 'blue'), 'Blue private logs must be tagged scope="blue"');
  assert.ok(fullSnap.recentLogs.some((l) => l.scope === 'red'), 'Red private logs must be tagged scope="red"');

  assert.equal(
    blueSnap.recentLogs.some((l) => l.scope === 'red'),
    false,
    'Blue faction snapshot must NEVER receive Red-scoped logs',
  );
  assert.equal(
    redSnap.recentLogs.some((l) => l.scope === 'blue'),
    false,
    'Red faction snapshot must NEVER receive Blue-scoped logs',
  );
  assert.ok(blueSnap.recentLogs.some((l) => l.scope === 'all'), 'Blue receives global broadcasts');
  assert.ok(blueSnap.recentLogs.some((l) => l.scope === 'blue'), 'Blue receives its own faction logs');
  assert.ok(redSnap.recentLogs.some((l) => l.scope === 'all'), 'Red receives global broadcasts');
  assert.ok(redSnap.recentLogs.some((l) => l.scope === 'red'), 'Red receives its own faction logs');
});

test('PERMANENT GATE 4: Expanded 44-unit battlefield (12 AI mechs + 32 fixed NPC troopers) meets fluidity & snapshot budget', () => {
  const sim = new StarlightWarSim({
    roomId: 'density-budget',
    seed: 515,
    aiDifficulty: 'ace',
    enableAi: true,
    firstEventDelaySec: 38,
  });

  // Join 10 players (5v5) to stress worst-case snapshot & tick budget
  const units: StarlightUnitId[] = ['aegis-mk1', 'zephyr-rx07', 'valkyrie-vx42', 'titan-tn99', 'solaris-omega'];
  for (let i = 0; i < 10; i++) {
    sim.joinOrReconnect({
      sessionToken: `tok-dense-${i}`,
      name: `Pilot${i + 1}`,
      team: i % 2 === 0 ? 'blue' : 'red',
      unitId: units[i % units.length],
    });
  }

  const initSnap = sim.getSnapshot();
  assert.equal(initSnap.aiUnits.length, 44, 'Battlefield must deploy 44 total units (22 per faction)');
  const aiMechs = initSnap.aiUnits.filter((u) => u.unitClass === 'ai_mech');
  const npcTroopers = initSnap.aiUnits.filter((u) => u.unitClass === 'npc_trooper');
  assert.equal(aiMechs.length, 12, '12 tactical AI mechs (6 per faction)');
  assert.equal(npcTroopers.length, 32, '32 fixed/garrison NPC troopers (16 per faction)');
  assert.equal(aiMechs.filter((u) => u.team === 'blue').length, 6);
  assert.equal(aiMechs.filter((u) => u.team === 'red').length, 6);
  assert.equal(npcTroopers.filter((u) => u.team === 'blue').length, 16);
  assert.equal(npcTroopers.filter((u) => u.team === 'red').length, 16);

  // Include the first event and peak volleys, not just the last tick.
  let totalStepMs = 0;
  let shotsObserved = 0;
  const ticks = 2700;
  let peakBytes = 0;
  let totalAiMs = 0;
  for (let i = 0; i < ticks; i++) {
    sim.step(1 / 30);
    totalStepMs += sim.lastStepDurationMs;
    totalAiMs += sim.lastAiDecisionMs;
    const s = sim.getSnapshotForTeam(i % 2 ? 'blue' : 'red');
    const json = JSON.stringify({ type: 'frame_v1', snapshot: packSnapshot(s) });
    peakBytes = Math.max(peakBytes, Buffer.byteLength(json));
    if (i % 60 === 0 || (!shotsObserved && s.recentShots?.length)) {
      const restored = unpackSnapshot(JSON.parse(json).snapshot);
      assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(s)));
    }
    if (s.recentShots && s.recentShots.length > 0) shotsObserved += s.recentShots.length;
  }

  const avgStepMs = totalStepMs / ticks;
  console.log({ peakBytes, avgStepMs, avgAiMs: totalAiMs / ticks });
  assert.ok(avgStepMs < 15, `Average 10P+44AI step time ${avgStepMs.toFixed(2)}ms exceeded 15ms fluidity gate`);
  assert.ok(totalAiMs / ticks < 3, `AI decision tick ${(totalAiMs / ticks).toFixed(2)}ms exceeded 3ms budget`);
  assert.ok(peakBytes < 28000, `10P+44AI snapshot payload ${peakBytes}B exceeded 28000B budget`);
  assert.ok(shotsObserved > 0, 'Frontline NPC troopers and AI mechs should actively exchange fire');
});

test('PERMANENT GATE 5: Client engine retains anti-flicker guards and instanced NPC trooper rendering', () => {
  const engineSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/games/starlight-guard/StarlightEngine.ts'),
    'utf8',
  );
  const convoySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/games/starlight-guard/starlightConvoy.ts'),
    'utf8',
  );

  assert.ok(engineSrc.includes('boostExhausted'), 'StarlightEngine must retain boostExhausted hysteresis latch');
  assert.ok(engineSrc.includes('flightForm'), 'StarlightEngine must retain authoritative flightForm transform parity');
  assert.ok(
    engineSrc.includes('physicsContactWorld'),
    'StarlightEngine must keep physicsContactWorld matched 1:1 with server solids',
  );
  assert.ok(
    engineSrc.includes('pointerLockGraceUntil'),
    'StarlightEngine must retain pointer-lock mouse-spike protection',
  );
  assert.ok(
    engineSrc.includes('this.convoy.ingestSnapshot(snap)'),
    'StarlightEngine must ingest every WS snapshot immediately into the entity interpolator',
  );
  assert.ok(
    convoySrc.includes('new THREE.InstancedMesh') && convoySrc.includes('getSpaceTrooperInstancedAssets'),
    'StarlightConvoyVisuals must render fixed NPC troopers via GPU InstancedMesh without degrading 3D detail',
  );
  assert.ok(
    convoySrc.includes('EntityInterpolator') && convoySrc.includes('mechCullOffSq'),
    'StarlightConvoyVisuals must interpolate AI/troopers with jitter buffer and hysteresis culling',
  );
});

test('PERMANENT GATE 6: AI mechs and NPC troopers glide smoothly at 60Hz under 140ms WS burst jitter without teleport flicker', () => {
  const sim = new StarlightWarSim({
    roomId: 'ai-jitter-gate',
    seed: 515,
    enableAi: true,
    firstEventDelaySec: 9999,
  });

  // Pre-warm 2 seconds so AI mechs and NPC troopers are actively moving/patrolling
  for (let i = 0; i < 60; i++) sim.step(1 / 30);

  const interp = new EntityInterpolator();
  const pendingQueue: Array<{ deliverAt: number; snap: StarlightSimSnapshot }> = [];
  const pose: InterpolatedPose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: false, valid: false };

  // Deterministic realistic Cloud Run WS jitter pattern: normal 33ms packets mixed with 135ms stalls & 4-packet bursts
  const jitterForTick = (tickIdx: number): number => {
    const cycle = tickIdx % 12;
    if (cycle >= 6 && cycle <= 9) {
      return (10 - cycle) * (1 / 30) + 0.015;
    }
    return 0.015 + (tickIdx % 3) * 0.008;
  };

  const dt60 = 1 / 60;
  let simAccum = 0;
  let tickIdx = 0;
  let wallTime = 0;

  const prevPos = new Map<string, { x: number; y: number; z: number; alive: boolean }>();
  let maxStepJumpM = 0;
  let maxStepUnit = '';
  let movedSampleCount = 0;
  let stallFrameCount = 0;

  for (let frame = 0; frame < 300; frame++) {
    wallTime += dt60;
    simAccum += dt60;
    while (simAccum >= 1 / 30 - 1e-6) {
      simAccum -= 1 / 30;
      sim.step(1 / 30);
      const snap = sim.getSnapshotForTeam('blue');
      pendingQueue.push({ deliverAt: wallTime + jitterForTick(tickIdx++), snap });
    }

    for (let i = pendingQueue.length - 1; i >= 0; i--) {
      if (pendingQueue[i].deliverAt <= wallTime) {
        const delivered = pendingQueue.splice(i, 1)[0];
        interp.ingestSnapshot(delivered.snap, wallTime);
      }
    }

    interp.advanceClock(dt60);

    if (frame < 30) continue;
    const latestSnap = sim.getSnapshotForTeam('blue');
    for (const ai of latestSnap.aiUnits) {
      if (!interp.sample(`ai:${ai.id}`, dt60, pose) || !pose.alive) {
        prevPos.delete(ai.id);
        continue;
      }
      const prev = prevPos.get(ai.id);
      if (prev && prev.alive) {
        const stepDist = Math.hypot(pose.x - prev.x, pose.y - prev.y, pose.z - prev.z);
        if (stepDist > maxStepJumpM) {
          maxStepJumpM = stepDist;
          maxStepUnit = ai.id;
        }
        if (stepDist > 0.02) movedSampleCount++;
        else if (ai.state === 'patrol' || ai.state === 'capture') stallFrameCount++;
      }
      prevPos.set(ai.id, { x: pose.x, y: pose.y, z: pose.z, alive: true });
    }
  }

  console.log({ maxStepJumpM, movedSampleCount, stallFrameCount });
  assert.ok(movedSampleCount > 500, 'Expected active 60Hz motion samples across 44 units');
  assert.ok(
    maxStepJumpM < 2.2,
    `AI/trooper ${maxStepUnit} jumped ${maxStepJumpM.toFixed(2)}m in one 60Hz frame under 140ms WS burst jitter (must stay < 2.2m)`,
  );
  const stallRatio = stallFrameCount / Math.max(1, movedSampleCount + stallFrameCount);
  assert.ok(
    stallRatio < 0.08,
    `AI/trooper stall ratio ${(stallRatio * 100).toFixed(1)}% under 140ms WS burst jitter exceeded 8% smoothness gate`,
  );
});

test('PERMANENT GATE 7: late packets cannot rewind NPCs, revive a corpse or replay movement across a warp', () => {
  const sim = new StarlightWarSim({ roomId: 'life', seed: 991, enableAi: true });
  sim.joinOrReconnect({ sessionToken: 'life-blue', name: 'Blue', team: 'blue', unitId: 'aegis-mk1' });
  const snap = sim.getSnapshot();
  const npc = snap.aiUnits.find(u => u.unitClass === 'npc_trooper')!;
  const pilot = snap.players[0];
  const interp = new EntityInterpolator();
  const pose = {} as InterpolatedPose;
  function ingest(tick: number) {
    snap.tick = tick;
    interp.ingestSnapshot(snap, tick / 30);
    interp.advanceClock(1 / 30);
  }
  for (let i = 1; i <= 10; i++) {
    npc.position.x = i;
    ingest(i);
  }
  const time = interp.getRenderTime();
  interp.ingestSnapshot({ ...snap, tick: 3 }, 0.45);
  assert.equal(interp.getRenderTime(), time);
  npc.alive = false;
  ingest(11);
  assert.ok(interp.sample('ai:' + npc.id, 1 / 60, pose));
  assert.equal(pose.alive, false);
  npc.position.x = 32;
  npc.alive = true;
  pilot.warpSeq = (pilot.warpSeq ?? 0) + 1;
  pilot.position.x += 20;
  ingest(12);
  for (const [key, expected] of [['ai:' + npc.id, npc.position.x], ['pl:' + pilot.id, pilot.position.x]] as const) {
    assert.ok(interp.sample(key, 1 / 60, pose));
    assert.ok(pose.alive);
    assert.equal(pose.x, expected);
  }
  interp.reset();
  assert.equal(interp.sample('ai:' + npc.id, 1 / 60, pose), false);
  ingest(0);
  assert.ok(interp.sample('ai:' + npc.id, 1 / 60, pose));
});

test('PERMANENT GATE 8: vent, reload, and restart use the authoritative match clock', () => {
  const sim = new StarlightWarSim({ roomId: 'cooling', enableAi: false });
  const { player } = sim.joinOrReconnect({ sessionToken: 'cool-blue', name: 'Blue', team: 'blue', unitId: 'aegis-mk1' });
  const p = sim.players.get(player.id)!;
  const vent = (seq: number) => sim.applyPlayerInput(p.id, {
    seq, dt: 1 / 30, moveX: 0, moveY: 0, moveZ: 0, yaw: 0, pitch: 0, boost: false, fire: false, vent: true,
  });
  p.weaponHeat = p.chassisHeat = 80;
  p.ammo -= 2;
  assert.ok(sim.requestReload(p.id).ok);
  assert.equal(sim.requestReload(p.id).reason, 'reloading');
  vent(1);
  assert.equal(p.weaponHeat, 38);
  assert.ok(p.chassisHeat < 45);
  assert.equal(sim.getSnapshotForTeam(p.team).players[0].ventReadyAt, VENT_COOLDOWN_SEC);
  for (let i = 0; i < 90; i++) sim.step(1 / 30);
  assert.equal(p.ammo, p.maxAmmo);
  p.weaponHeat = 70;
  vent(2);
  assert.equal(p.weaponHeat, 70);
  for (let i = 0; i < 110; i++) sim.step(1 / 30);
  p.weaponHeat = 70;
  vent(3);
  assert.equal(p.weaponHeat, 28);
  p.lastDamageAt = p.lastPingAt = sim.matchTime;
  p.firing = p.boosting = true;
  const round = sim.getSnapshot().round!;
  sim.resetMatch();
  assert.equal(sim.getSnapshot().round, round + 1);
  assert.ok(sim.sendPing(p.id, 'defend', p.position).ok);
  assert.equal(p.firing || p.boosting, false);
  assert.equal(sim.getSnapshotForTeam(p.team).players[0].ventReadyAt, undefined);
  p.position.z = 750;
  p.shield = 1;
  sim.step(1 / 30);
  assert.ok(p.shield > 1);
});

test('NPC kills stay on the allied channel, mech kills are public and the scoreboard separates both', () => {
  const sim = new StarlightWarSim({ roomId: 'score', enableAi: true, seed: 82 });
  const { player } = sim.joinOrReconnect({ sessionToken: 'blue-ace', name: 'Blue', team: 'blue', unitId: 'solaris-omega' });
  const p = sim.players.get(player.id)!;
  p.position = { x: 250, y: 170, z: 450 };
  for (const unitClass of ['npc_trooper', 'ai_mech']) {
    const target = sim.aiDirector.units.find(u => u.team === 'red' && u.unitClass === unitClass)!;
    target.position = { ...p.position, z: 410 };
    target.shield = 0;
    target.hp = 1;
    const result = sim.processFireShot(p.id, {
      shotSeq: p.lastShotSeq + 1, weaponId: STARLIGHT_WEAPONS[p.unitId].weaponId,
      inputSeq: 1, aimDir: { x: 0, y: 0, z: -1 },
    });
    assert.equal(result.targetId, target.id);
    assert.equal(result.destroyed, true);
    const logged = (team: 'blue' | 'red') => sim.getSnapshotForTeam(team).recentLogs.some(l => l.text.includes(target.name));
    assert.ok(logged('blue'));
    assert.equal(logged('red'), unitClass === 'ai_mech');
    for (let i = 0; i < 30; i++) sim.step(1 / 30);
  }
  const stats = sim.getSnapshotForTeam('blue').players[0].stats;
  assert.deepEqual([stats.kills, stats.npcKills, stats.aiMechKills], [2, 1, 1]);
});
