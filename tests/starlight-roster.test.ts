import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as THREE from 'three';
import { buildTransformableUnit } from '../src/games/starlight-guard/starlightModels.ts';
import { STARLIGHT_UNITS } from '../src/games/starlight-guard/starlightTypes.ts';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { STARLIGHT_WEAPONS, type StarlightUnitId } from '../src/shared/starlightProtocol.ts';
import { shotTrait } from '../src/shared/starlight/roleTraits.ts';

function arena(id: StarlightUnitId, range = 80, x = 0, enemy: StarlightUnitId = 'aegis-mk1') {
  const sim = new StarlightWarSim({ roomId: 'roles', seed: 420, enableAi: false });
  sim.matchTime = 20;
  function add(unitId: StarlightUnitId, team: 'blue' | 'red', dx: number, dz: number) {
    const name = 'pilot-' + sim.players.size;
    const { player } = sim.joinOrReconnect({ sessionToken: name, name, team, unitId });
    const p = sim.players.get(player.id)!;
    p.position = { x: dx, y: 65, z: 100 - dz };
    p.yaw = team === 'blue' ? 0 : Math.PI;
    p.pitch = 0;
    return p;
  }
  const pilot = add(id, 'blue', 0, 0),
    target = add(enemy, 'red', x, range);
  const fire = (hint = false) =>
    sim.processFireShot(pilot.id, {
      shotSeq: 1,
      inputSeq: 1,
      weaponId: STARLIGHT_WEAPONS[id].weaponId,
      aimDir: { x: 0, y: 0, z: -1 },
      ...(hint ? { targetHintKind: 'player' as const, targetHintId: target.id } : {}),
    });
  return { sim, pilot, target, fire, add };
}

test('RX-07 catches a crossing target in a single 24 m sweep and respects the shot sequence', () => {
  const { add, fire, pilot, target } = arena('zephyr-rx07', 16, 14);
  const other = add('aegis-mk1', 'red', 17, -15);
  const before = other.shield,
    ammo = pilot.ammo;
  const r = fire();
  assert.equal(r.targetId, target.id);
  assert.equal(r.trait, 'blade');
  assert.equal(r.hit, true);
  assert.equal(other.shield, before);
  assert.equal(fire().reason, 'duplicate_shot_seq');
  assert.equal(pilot.ammo, ammo - 1);
  assert.equal(arena('zephyr-rx07', 14, 16).fire().hit, false);
  assert.equal(arena('zephyr-rx07', 19, 16).fire().hit, false);
  assert.equal(arena('zephyr-rx07', 24).fire().trait, 'blade');
  assert.equal(arena('zephyr-rx07', 24.1).fire().trait, undefined);
  const ship = arena('zephyr-rx07', 16, 14);
  ship.pilot.form = 'ship';
  assert.equal(ship.fire().hit, false);
  assert.equal(arena('exoskeleton-ex09', 16, 14).fire().hit, false);
});

test('VX-42 rewards an unboosted centre hit from 180 m, never an assisted near miss', () => {
  const far = arena('valkyrie-vx42', 180).fire();
  assert.equal(far.trait, 'focus');
  const near = arena('valkyrie-vx42', 179).fire();
  assert.equal(near.trait, undefined);
  assert.ok(near.damageApplied < far.damageApplied);
  for (const key of ['boost', 'ship']) {
    const a = arena('valkyrie-vx42', 181);
    if (key === 'boost') a.pilot.boosting = true;
    else a.pilot.form = 'ship';
    assert.equal(a.fire().trait, undefined);
  }
  assert.equal(arena('valkyrie-vx42', 180, 6).fire().trait, undefined);
  assert.equal(arena('valkyrie-vx42', 220, 15).fire(true).trait, undefined);
});

test('TN-99 blocks incoming frontal fire while stationary or cruising, not when flanked, boosting or flying', () => {
  const duel = () => arena('aegis-mk1', 100, 0, 'titan-tn99');
  const guarded = duel();
  const front = guarded.fire();
  assert.equal(guarded.sim.getSnapshot().players.find((p) => p.id === guarded.target.id)?.lastHitGuarded, true);
  for (const angle of [59.9, 60.1]) {
    const edge = duel();
    edge.target.yaw += (angle * Math.PI) / 180;
    assert.equal(edge.fire().guarded, angle < 60);
  }
  assert.equal(front.guarded, true);
  for (const state of ['rear', 'boost', 'ship', 'side']) {
    const a = duel();
    if (state === 'rear') a.target.yaw = 0;
    if (state === 'side') a.target.yaw = Math.PI / 2;
    if (state === 'boost') a.target.boosting = true;
    if (state === 'ship') a.target.form = 'ship';
    const shot = a.fire();
    assert.ok(!shot.guarded);
    assert.ok(shot.damageApplied > front.damageApplied);
  }
});

test('OMEGA-X siege trait affects hostile logistics, not pilots or events', () => {
  const { sim, fire, target } = arena('solaris-omega', 140);
  sim.relays.push({
    id: 'r',
    team: 'red',
    ownerId: target.id,
    position: { x: 0, y: 65, z: 20 },
    radius: 90,
    hp: 260,
    maxHp: 260,
    ttl: 45,
  });
  const r = fire();
  assert.equal(r.targetKind, 'relay');
  assert.equal(r.trait, 'siege');
  assert.ok(r.damageApplied > 0);
  assert.equal(arena('solaris-omega', 140).fire().trait, undefined);
  for (const kind of ['station', 'shuttle', 'event_node'] as const)
    assert.equal(shotTrait('solaris-omega', kind, 100, 1, false, false), kind === 'event_node' ? undefined : 'siege');
});

test('MK-I relay restores friendly shields within 65 m without clipping overshield', () => {
  const { pilot, sim, target, add } = arena('aegis-mk1', 10);
  const near = add('titan-tn99', 'blue', 65, 0),
    far = add('zephyr-rx07', 'blue', 65.1, 0),
    guard = add('titan-tn99', 'blue', 38, 0);
  pilot.shield = near.shield = far.shield = target.shield = 0;
  guard.shield = guard.maxShield + 20;
  pilot.skillCharge = 100;
  assert.ok(sim.activatePlayerSkill(pilot.id).ok);
  assert.equal(sim.relays.length, 1);
  assert.equal(pilot.shield, 55);
  assert.equal(near.shield, 55);
  assert.equal(far.shield, 0);
  assert.equal(guard.shield, guard.maxShield + 20);
  assert.equal(target.shield, 0);
  assert.equal(sim.activatePlayerSkill(pilot.id).ok, false);
});

test('all six hangar rigs have both images, bounded batches, stable mounts and separate team/form LODs', () => {
  const exhaust = new THREE.CanvasTexture({} as HTMLCanvasElement);
  const lods = new Set<THREE.BufferGeometry>();
  for (const spec of STARLIGHT_UNITS) {
    for (const img of [spec.blueprint.mechaImg, spec.blueprint.shipImg])
      assert.ok(existsSync(new URL('../public' + img, import.meta.url)), img);
    for (const team of ['red', 'blue'] as const) {
      const rig = buildTransformableUnit(spec, team, { exhaust }, false);
      for (const t of [0, 0.5, 1]) {
        rig.applyMorph(t, t + 1, 0.5, 0, 0.1, 0.6, false, false, 1, null, true);
        rig.setDetail(true, t);
        rig.root.updateMatrixWorld(true);
        for (const p of [rig.muzzleLeft, rig.muzzleRight])
          assert.ok(p.getWorldPosition(new THREE.Vector3()).length() < 6, spec.id);
        const meshes = () => {
          const out: THREE.Mesh[] = [];
          rig.root.traverseVisible((node) => {
            if (node instanceof THREE.Mesh && !node.material.transparent) out.push(node);
          });
          return out;
        };
        const n = meshes().length;
        assert.ok(n > 2 && n < 92, spec.id + ' ' + n);
        rig.setDetail(false, t);
        if (t === 0.5) {
          assert.equal(meshes().length, n);
          continue;
        }
        const far = meshes();
        assert.equal(far.length, 1);
        lods.add(far[0].geometry);
      }
    }
  }
  assert.equal(lods.size, STARLIGHT_UNITS.length * 4);
});
