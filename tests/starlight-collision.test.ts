import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getArenaCollisionWorld,
  resolveArenaCollision,
  resolveCameraObstruction,
  resolveMechSeparation,
} from '../src/shared/starlight/arenaCollision.ts';
import { StarlightWarSim, buildConvoyRoute } from '../src/shared/starlightSim.ts';
import { BLUE_CARRIER_POS, RED_CARRIER_POS, STATION_BLUEPRINTS } from '../src/shared/starlight/simConfig.ts';

function pointInsideBox(
  p: { x: number; y: number; z: number },
  b: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number },
  margin = 0,
): boolean {
  const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
  const cy = Math.max(b.minY, Math.min(p.y, b.maxY));
  const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
  const dist = Math.hypot(p.x - cx, p.y - cy, p.z - cz);
  return dist < margin;
}

test('Arena collision blocks mechs from clipping into carriers, stations A/B/C, cover asteroids, shuttles, and peers', () => {
  const world = getArenaCollisionWorld();
  assert.ok(world.boxes.length >= 25, 'expected detailed static AABB solids for carriers and stations');
  assert.ok(world.spheres.length >= 16, 'expected static sphere solids for cores and bulkheads');
  assert.ok(world.asteroidSpheres.length > 50, 'expected cover asteroid sphere colliders');

  const unitR = 2.3;

  // Probe points deep inside Blue Carrier, Red Carrier, and Stations A / B / C
  const probes = [
    { name: 'Blue Carrier stern hull', x: BLUE_CARRIER_POS.x, y: BLUE_CARRIER_POS.y + 2, z: BLUE_CARRIER_POS.z + 24 },
    { name: 'Blue Carrier port bay wall', x: BLUE_CARRIER_POS.x - 24, y: BLUE_CARRIER_POS.y + 4, z: BLUE_CARRIER_POS.z - 5 },
    { name: 'Red Carrier stern hull', x: RED_CARRIER_POS.x, y: RED_CARRIER_POS.y + 2, z: RED_CARRIER_POS.z - 22 },
    { name: 'Station A refinery core', x: STATION_BLUEPRINTS[0].position.x, y: STATION_BLUEPRINTS[0].position.y, z: STATION_BLUEPRINTS[0].position.z },
    { name: 'Station B command spire', x: STATION_BLUEPRINTS[1].position.x, y: STATION_BLUEPRINTS[1].position.y, z: STATION_BLUEPRINTS[1].position.z },
    { name: 'Station B starboard tank', x: STATION_BLUEPRINTS[1].position.x + 28, y: STATION_BLUEPRINTS[1].position.y + 11, z: STATION_BLUEPRINTS[1].position.z },
    { name: 'Station C harvester hub', x: STATION_BLUEPRINTS[2].position.x + 2, y: STATION_BLUEPRINTS[2].position.y + 2, z: STATION_BLUEPRINTS[2].position.z },
    { name: 'Station C captured asteroid', x: STATION_BLUEPRINTS[2].position.x + 4, y: STATION_BLUEPRINTS[2].position.y - 16, z: STATION_BLUEPRINTS[2].position.z },
    {
      name: 'Cover Asteroid #0 core',
      x: world.asteroidSpheres[0].x,
      y: world.asteroidSpheres[0].y,
      z: world.asteroidSpheres[0].z,
    },
  ];

  for (const probe of probes) {
    const pos = { x: probe.x, y: probe.y, z: probe.z };
    const vel = { x: 0, y: 0, z: -20 };
    const hit = resolveArenaCollision(pos, vel, unitR);
    assert.equal(hit, true, `expected collision for ${probe.name}`);
    for (const box of world.boxes) {
      assert.equal(
        pointInsideBox(pos, box, unitR - 0.15),
        false,
        `${probe.name} remained inside AABB after resolution`,
      );
    }
    for (const sph of world.spheres) {
      const d = Math.hypot(pos.x - sph.x, pos.y - sph.y, pos.z - sph.z);
      assert.ok(d >= sph.r + unitR - 0.15, `${probe.name} remained inside sphere (${d.toFixed(2)})`);
    }
  }

  // Dynamic shuttle OBB collision
  const shuttlePos = { x: 100, y: 20, z: 0 };
  const mechInShuttle = { x: 101, y: 20.5, z: 1 };
  const mechVel = { x: 0, y: 0, z: 15 };
  const shuttleHit = resolveArenaCollision(mechInShuttle, mechVel, unitR, {
    shuttles: [{ position: shuttlePos, yaw: 0, status: 'en_route' }],
  });
  assert.equal(shuttleHit, true, 'expected collision against en_route shuttle');
  const clearedShuttle =
    Math.abs(mechInShuttle.x - shuttlePos.x) >= 6.8 + unitR - 0.1 ||
    Math.abs(mechInShuttle.y - shuttlePos.y) >= 3.2 + unitR - 0.1 ||
    Math.abs(mechInShuttle.z - shuttlePos.z) >= 8.6 + unitR - 0.1;
  assert.equal(clearedShuttle, true, 'mech should be pushed outside shuttle hull');

  // Mech-to-mech separation
  const pA = { x: 10, y: 10, z: 10 };
  const vA = { x: 5, y: 0, z: 0 };
  const separated = resolveMechSeparation(
    pA,
    vA,
    [{ id: 'p2', alive: true, position: { x: 11, y: 10, z: 10 } }],
    'p1',
    2.3,
    2.3,
  );
  assert.equal(separated, true, 'overlapping mechs should separate');
  assert.ok(Math.hypot(pA.x - 11, pA.y - 10, pA.z - 10) >= 4.55, 'mechs should maintain >= 4.6m separation');

  // Third-person camera anti-clipping
  const anchor = { x: BLUE_CARRIER_POS.x, y: BLUE_CARRIER_POS.y + 4, z: BLUE_CARRIER_POS.z - 42 };
  const desiredThroughWall = { x: BLUE_CARRIER_POS.x, y: BLUE_CARRIER_POS.y + 4, z: BLUE_CARRIER_POS.z + 25 };
  const camOut = { x: 0, y: 0, z: 0 };
  const obstructed = resolveCameraObstruction(anchor, desiredThroughWall, camOut, 0.85, 3.6);
  assert.equal(obstructed, true, 'camera ray through carrier wall should report obstruction');
  assert.ok(camOut.z < BLUE_CARRIER_POS.z + 20.0, 'resolved camera should pull forward ahead of carrier wall');
});

test('Spawns, AI movement, and shuttle berths remain collision-free during simulated match', () => {
  const sim = new StarlightWarSim({ roomId: 'test-collision', seed: 2026, enableAi: true });
  const blueP = sim.joinOrReconnect({ sessionToken: 't-blue', name: '蓝测', team: 'blue' }).player;
  const redP = sim.joinOrReconnect({ sessionToken: 't-red', name: '红测', team: 'red' }).player;

  // Player spawns must be inside 72m carrier heal radius yet completely clear of carrier hull solids
  const blueDistToCarrier = Math.hypot(
    blueP.position.x - BLUE_CARRIER_POS.x,
    blueP.position.y - BLUE_CARRIER_POS.y,
    blueP.position.z - BLUE_CARRIER_POS.z,
  );
  const redDistToCarrier = Math.hypot(
    redP.position.x - RED_CARRIER_POS.x,
    redP.position.y - RED_CARRIER_POS.y,
    redP.position.z - RED_CARRIER_POS.z,
  );
  assert.ok(blueDistToCarrier <= 72, `blue spawn (${blueDistToCarrier.toFixed(1)}m) must stay in 72m carrier heal zone`);
  assert.ok(redDistToCarrier <= 72, `red spawn (${redDistToCarrier.toFixed(1)}m) must stay in 72m carrier heal zone`);

  const world = getArenaCollisionWorld();
  const verifyOutsideStatic = (label: string, p: { x: number; y: number; z: number }, r = 2.0) => {
    for (const box of world.boxes) {
      assert.equal(pointInsideBox(p, box, r), false, `${label} clips into static AABB`);
    }
  };
  verifyOutsideStatic('blue player spawn', blueP.position);
  verifyOutsideStatic('red player spawn', redP.position);

  // Drive blue player straight backward (+Z) toward Blue Carrier stern wall and verify it cannot penetrate
  for (let i = 1; i <= 90; i++) {
    sim.applyPlayerInput(blueP.id, {
      seq: i,
      dt: 0.05,
      moveX: 0,
      moveY: 0,
      moveZ: -1, // backward toward +Z carrier
      yaw: 0,
      pitch: 0,
      boost: true,
      fire: false,
      vent: false,
    });
    sim.step(0.05);
  }
  const snap = sim.getSnapshot();
  const liveBlue = snap.players.find((p) => p.id === blueP.id)!;
  verifyOutsideStatic('blue player boosting into carrier', liveBlue.position, 2.0);
  for (const ai of snap.aiUnits) {
    if (!ai.alive) continue;
    verifyOutsideStatic(`AI ${ai.id}`, ai.position, 1.9);
  }

  // Verify shuttle berth endpoints on all 6 routes are open (zero static AABB blockage at station/carrier docks)
  for (const st of ['A', 'B', 'C'] as const) {
    for (const team of ['blue', 'red'] as const) {
      const route = buildConvoyRoute(st, team);
      for (const idx of [0, route.length - 1]) {
        const pt = route[idx];
        for (const box of world.boxes) {
          assert.equal(
            pointInsideBox(pt, box, 0.5),
            false,
            `shuttle route ${st}->${team} endpoint ${idx} overlaps static AABB`,
          );
        }
      }
    }
  }
});
