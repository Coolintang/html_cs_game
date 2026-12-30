import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { advanceFlight, type FlightInput } from '../src/shared/starlight/flightMotion.ts';
import {
  getArenaCollisionWorld, resolveArenaCollision, resolveCameraObstruction,
  resolveActorContacts, unitRadius,
} from '../src/shared/starlight/arenaCollision.ts';
import { STARLIGHT_MATCH_DEFAULTS } from '../src/shared/starlightProtocol.ts';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { buildFleetUnit } from '../src/games/starlight-guard/models/exoStriderModel.ts';
import { STARLIGHT_UNITS } from '../src/games/starlight-guard/starlightTypes.ts';

const pilot: FlightInput = {
  moveX: 0, moveY: 0, moveZ: 1, yaw: 0, pitch: 0, boost: false,
  form: 'mecha', unitId: 'aegis-mk1', moduleId: 'thermal_sink', overdrive: false,
};

test('braking, steering and cruise remain stable across render and input cadences', () => {
  const distances = [];
  for (const fps of [20, 30, 60, 90, 144]) {
    const pos = { x: 0, y: 180, z: 1032 };
    const vel = { x: 0, y: 0, z: 0 };
    const step = (input: FlightInput, count: number) => {
      for (let i = 0; i < count; i++) advanceFlight(pos, vel, 1 / fps, input, {}, null);
    };
    step(pilot, fps * 2);
    assert.ok(vel.z < -30);
    const beforeRelease = pos.z;
    step({ ...pilot, moveZ: 0 }, fps);
    assert.equal(vel.z, 0);
    assert.ok(beforeRelease - pos.z < 3.5);
    distances.push(pos.z);
    step(pilot, fps);
    step({ ...pilot, moveZ: 0, moveX: 1 }, Math.ceil(fps / 2));
    assert.ok(vel.x > 18 && Math.abs(vel.z) < 0.25);
  }
  assert.ok(Math.max(...distances) - Math.min(...distances) < 0.3);
});

test('boost and correction do not cross a thin deck, and pressing into it does not bounce', () => {
  const pos = { x: 0, y: 20, z: 1070 };
  const vel = { x: 0, y: -130, z: 0 };
  const input: FlightInput = { ...pilot, form: 'ship', unitId: 'zephyr-rx07', moveZ: 0, moveY: -1, boost: true };
  const deck = 18 - 5.2 + unitRadius(input);
  advanceFlight(pos, vel, 0.12, input, {}, null, { x: 0, y: -9, z: 0 });
  for (let i = 0; i < 60; i++) {
    assert.ok(Math.abs(pos.y - deck) < 0.001);
    assert.equal(vel.y, 0);
    advanceFlight(pos, vel, 1 / 30, input, {}, null);
  }
  const wall = STARLIGHT_MATCH_DEFAULTS.worldBoundXZ;
  pos.x = wall - 0.1;
  vel.x = 50;
  advanceFlight(pos, vel, 0.1, { ...pilot, moveX: 1, moveZ: 0 }, {}, null);
  assert.equal(pos.x, wall);
  assert.equal(vel.x, 0);
});

test('close chase camera respects walls inside preferred distance and moving freighters', () => {
  const out = { x: 0, y: 0, z: 0 };
  const anchor = { x: 0, y: 23.5, z: 1096.9 };
  assert.ok(resolveCameraObstruction(anchor, { ...anchor, z: 1110 }, out));
  assert.ok(out.z <= 1100.5 - 0.85 && out.z > anchor.z);
  const sh = { position: { x: 200, y: 180, z: 110 }, yaw: Math.PI / 2 };
  assert.ok(resolveCameraObstruction({ x: 200, y: 180, z: 95 }, sh.position, out, 0.85, 3.6, { shuttles: [sh] }));
  assert.ok(out.z < 103);
});

test('deep intersections clear even between overlapping hulls and split arch faces', () => {
  const world = getArenaCollisionWorld();
  for (const p of [
    { x: -9, y: 6, z: 1104 }, { x: -21, y: 12, z: -1095 },
    { x: -843, y: 56, z: -113.25 }, { x: -6, y: 30, z: -15 }, { x: 843, y: -63, z: 113.25 },
  ]) {
    assert.ok(resolveArenaCollision(p, null, 4.6));
    for (const b of world.boxes) {
      assert.ok(Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX),
        Math.max(b.minY - p.y, 0, p.y - b.maxY), Math.max(b.minZ - p.z, 0, p.z - b.maxZ)) >= 4.58);
    }
    for (const s of world.spheres) assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) >= s.r + 4.58);
  }
  const p = { x: 0, y: 22, z: 1096 };
  resolveActorContacts(p, null, 3.6, { players: [{ id: 'peer', position: { ...p, z: 494 } }] }, 'self');
  assert.ok(p.z <= 1096.9);
});

test('16 simultaneous launches leave live hulls clear and within repair range', () => {
  const sim = new StarlightWarSim({ roomId: 'launch', seed: 93, enableAi: true });
  for (let i = 0; i < 16; i++) {
    sim.joinOrReconnect({ sessionToken: 'pilot-' + i, name: 'Pilot', team: i % 2 ? 'blue' : 'red', unitId: 'valkyrie-vx42' });
  }
  const { players, aiUnits } = sim.getSnapshot();
  assert.equal(players.length, 16);
  for (const p of players) {
    const v = new THREE.Vector3().copy(p.position);
    assert.ok(v.distanceTo(new THREE.Vector3(0, 18, p.team === 'blue' ? 1080 : -1080)) <= 72);
    assert.ok(!resolveArenaCollision(v.clone(), null, unitRadius(p)));
    for (const other of [...players, ...aiUnits]) {
      if (other.id !== p.id) assert.ok(v.distanceTo(other.position) >= unitRadius(p) + unitRadius(other) - 0.1);
    }
  }
});

test('all six chassis fit their collision envelopes throughout transformation', () => {
  const point = new THREE.Vector3();
  for (const spec of STARLIGHT_UNITS) {
    const rig = buildFleetUnit(spec, 'blue', { exhaust: new THREE.CanvasTexture({} as HTMLCanvasElement) }, true);
    const radius = unitRadius({ unitId: spec.id });
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      rig.applyMorph(t, 1, 1, 1, 0, 0, false, false, 1, null, false);
      rig.root.updateMatrixWorld(true);
      let farthest = 0;
      rig.root.traverseVisible(node => {
        if (!(node instanceof THREE.Mesh) || node.material.transparent) return;
        const v = node.geometry.attributes.position;
        for (let i = 0; i < v.count; i++) {
          farthest = Math.max(farthest, point.fromBufferAttribute(v, i).applyMatrix4(node.matrixWorld).length());
        }
      });
      assert.ok(farthest > 0 && farthest <= radius, `${spec.id} at ${t} extends to ${farthest} m`);
    }
  }
});
