import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { STARLIGHT_WEAPONS, type StarlightUnitId } from '../src/shared/starlightProtocol.ts';
import { packSnapshot, unpackSnapshot } from '../src/shared/starlight/snapshotWire.ts';
import { cutDuration, RAGE } from '../src/shared/starlight/combatStyles.ts';
import { buildFleetUnit } from '../src/games/starlight-guard/models/exoStriderModel.ts';
import { getUnitSpec } from '../src/games/starlight-guard/starlightTypes.ts';
import { StarlightVfxPool } from '../src/games/starlight-guard/engine/StarlightVfxPool.ts';

function arena(id: StarlightUnitId = 'zephyr-rx07', range = 18) {
  const sim = new StarlightWarSim({ enableAi: false, seed: 124 });
  function add(team: 'blue' | 'red', unitId: StarlightUnitId) {
    return sim.players.get(
      sim.joinOrReconnect({ name: team, sessionToken: team + '-combat', team, unitId }).player.id,
    )!;
  }
  const p = add('blue', id),
    enemy = add('red', 'aegis-mk1');
  p.position = { x: 300, y: 150, z: 400 };
  enemy.position = { ...p.position, z: p.position.z - range };
  enemy.shield = 0;
  p.skillCharge = 100;
  const cast = () => assert.ok(sim.activatePlayerSkill(p.id).ok);
  const fire = (seq: number) =>
    sim.processFireShot(p.id, {
      shotSeq: seq,
      inputSeq: seq,
      weaponId: STARLIGHT_WEAPONS[id].weaponId,
      aimDir: { x: 0, y: 0, z: -1 },
    });
  return { sim, p, enemy, cast, fire };
}
test('Server advances cuts only for accepted attacks, carries the finisher on the wire and resets after pausing', () => {
  const { sim, p, enemy, fire } = arena();
  const damage: number[] = [];
  for (let i = 0; i < 4; i++) {
    enemy.hp = enemy.maxHp;
    const hit = fire(i + 1);
    assert.equal(hit.cut, i);
    assert.equal(fire(i + 1).reason, 'duplicate_shot_seq');
    assert.equal(fire(i + 2).reason, 'fire_rate_exceeded');
    assert.equal(p.lastCut, i);
    damage.push(hit.damageApplied);
    sim.matchTime += cutDuration(i, false);
  }
  assert.ok(damage.every((d, i) => i === 0 || d > damage[i - 1]));
  assert.equal(unpackSnapshot(JSON.parse(JSON.stringify(packSnapshot(sim.getSnapshot())))).recentShots!.at(-1)!.cut, 3);
  assert.equal(fire(5).cut, 0);
  sim.matchTime += 0.34;
  assert.equal(fire(6).cut, 1);
  sim.matchTime += 0.86;
  assert.equal(fire(7).cut, 0);
});
test('Rage clears reload, stays cool through boost, transform and two magazines, and expires', () => {
  const { sim, p, cast, fire } = arena('zephyr-rx07', 80);
  p.chassisHeat = p.weaponHeat = 100;
  p.chassisOverheated = p.weaponOverheated = true;
  p.ammo = 0;
  p.reloadingUntil = 1;
  cast();
  assert.equal(p.reloadingUntil, 0);
  for (let i = 0; i < 26; i++) {
    sim.applyPlayerInput(p.id, {
      seq: i + 1,
      dt: 0.1,
      moveX: 1,
      moveY: 0,
      moveZ: 0,
      yaw: 0,
      pitch: 0,
      boost: true,
      fire: true,
    });
    const res = fire(i + 1);
    assert.equal(res.reason, undefined);
    assert.equal(res.cut, i % 4);
    assert.equal(p.weaponHeat + p.chassisHeat, 0);
    assert.equal(p.ammo, p.maxAmmo);
    assert.equal(p.weaponOverheated || p.chassisOverheated, false);
    sim.matchTime += cutDuration(i % 4, true);
  }
  assert.ok(sim.requestTransform(p.id, 'ship').ok);
  assert.equal(p.chassisHeat, 0);
  sim.matchTime = RAGE.duration;
  assert.equal(fire(27).reason, undefined);
  assert.ok(p.weaponHeat > 0);
  assert.equal(p.ammo, p.maxAmmo - 1);
});
test('Rage changes reach, speed, damage and cadence, drains only hull damage and clamps to max HP', () => {
  const a = arena('zephyr-rx07', 36),
    normal = arena();
  a.p.hp = 80;
  a.cast();
  const hit = a.fire(1),
    plain = normal.fire(1);
  assert.ok(hit.damageApplied > plain.damageApplied);
  assert.equal(hit.restoredHp, Math.round(hit.damageApplied * 0.22));
  assert.equal(a.p.hp, 80 + hit.restoredHp!);
  assert.ok(a.p.nextFireAt! < normal.p.nextFireAt!);
  a.sim.matchTime = 0.25;
  a.enemy.shield = 250;
  assert.equal(a.fire(2).restoredHp, undefined);
  a.sim.matchTime = 0.5;
  a.p.hp = a.p.maxHp - 1;
  a.enemy.shield = 0;
  assert.equal(a.fire(3).restoredHp, 1);
  for (const v of [a, normal])
    v.sim.applyPlayerInput(v.p.id, {
      seq: 1,
      dt: 0.1,
      moveX: 1,
      moveY: 0,
      moveZ: 0,
      yaw: 0,
      pitch: 0,
      boost: true,
      fire: false,
    });
  assert.ok(a.p.velocity.x > normal.p.velocity.x * 1.45);
  const far = arena('zephyr-rx07', 36.1);
  far.cast();
  assert.ok(!far.fire(1).hit);
  const after = arena('zephyr-rx07', 30);
  after.cast();
  after.sim.matchTime = 7;
  assert.ok(!after.fire(1).hit);
});
test('Rage gets no HP from scenery, and transformation cannot turn the ship cannon into a drain', () => {
  const { sim, p, enemy, fire, cast } = arena();
  p.hp = 95;
  cast();
  enemy.position.z -= 80;
  sim.stations[1].owner = 'red';
  sim.stations[1].position = { ...p.position, z: p.position.z - 46 };
  assert.equal(fire(1).targetKind, 'station');
  assert.equal(p.hp, 95);
  sim.stations[1].owner = null;
  p.form = 'ship';
  sim.matchTime = 0.4;
  assert.ok(fire(2).hit);
  assert.equal(p.hp, 95);
});
test('EX-09 instantly reloads, compresses recovery and amplifies its third round, without immunity', () => {
  const { sim, p, fire, cast } = arena('exoskeleton-ex09', 130);
  p.ammo = 0;
  p.reloadingUntil = 2;
  cast();
  const a = fire(1);
  sim.matchTime = 0.08;
  fire(2);
  sim.matchTime = 0.16;
  const c = fire(3);
  assert.ok(c.damageApplied > a.damageApplied);
  assert.equal(p.ammo, 33);
  assert.ok(p.weaponHeat > 0);
  sim.matchTime = 0.28;
  assert.equal(fire(4).reason, undefined);
});
test('VX-42 precision extends the mark outside the initial scan. Omega cuts hostile fixed defenses', () => {
  const vx = arena('valkyrie-vx42', 430);
  vx.cast();
  assert.equal(vx.enemy.markedUntil, 0);
  assert.equal(vx.fire(1).trait, 'focus');
  assert.equal(vx.enemy.markedUntil, 5);
  const omega = arena('solaris-omega');
  const st = omega.sim.stations[1];
  st.owner = 'red';
  st.position = { ...omega.p.position, z: 250 };
  const hp = st.hp;
  omega.cast();
  assert.equal(st.hp, hp - 260);
});
test('Engineer triages a damaged ship, close guard protects it more than a distant screen', () => {
  const ally = arena('aegis-mk1');
  const sim = ally.sim;
  sim.stations[0].owner = 'blue';
  sim.stations[0].stock = 145;
  sim.step(0.03);
  const sh = sim.shuttles[0];
  sh.hp = 100;
  ally.p.position = { ...sh.position, x: sh.position.x + 20 };
  ally.cast();
  assert.equal(sh.hp, 280);
  assert.equal(ally.p.stats.repairs, 180);
  function hit(offset: number) {
    const { sim, p, enemy, cast } = arena('titan-tn99');
    sim.stations[0].owner = 'blue';
    sim.stations[0].stock = 145;
    sim.step(0.03);
    const ship = sim.shuttles[0];
    ship.position = { x: 300, y: 160, z: 300 };
    p.position = { ...ship.position, x: 300 + offset };
    enemy.position = { ...ship.position, z: 395 };
    cast();
    const r = sim.processFireShot(enemy.id, {
      shotSeq: 1,
      inputSeq: 1,
      weaponId: STARLIGHT_WEAPONS[enemy.unitId].weaponId,
      aimDir: { x: 0, y: 0, z: -1 },
    });
    assert.equal(r.targetKind, 'shuttle');
    return r.damageApplied;
  }
  assert.ok(hit(35) < hit(65));
});
test('Blade tips follow distinct strokes, recover fully and leave ship pose intact', () => {
  const spec = getUnitSpec('zephyr-rx07');
  const rig = buildFleetUnit(spec, 'blue', { exhaust: new T.CanvasTexture({} as HTMLCanvasElement) }, true);
  const pose = (time: number, morph = 0) => {
    rig.applyMorph(morph, time, 0, 0, 0, 0, false, false, 1, null, false);
    return [rig.muzzleLeft.position.clone(), rig.muzzleRight.position.clone()];
  };
  const rest = pose(0),
    ship = pose(0, 1);
  const attacks = [];
  for (let i = 0; i < 4; i++) {
    rig.strike!(i, i, false);
    const tips = pose(i + 0.4 * cutDuration(i, false));
    assert.ok(tips.some((p, j) => p.distanceTo(rest[j]) > 1));
    for (const prev of attacks) assert.ok(tips.some((p, j) => p.distanceTo(prev[j]) > 0.45));
    attacks.push(tips);
    assert.deepEqual(pose(i + 0.65), rest);
  }
  rig.strike!(3, 6, true);
  assert.deepEqual(pose(6.12, 1), ship);
  const scene = new T.Scene(),
    pool = new StarlightVfxPool(scene, new T.Texture());
  pool.slash(new T.Vector3(), new T.Vector3(0, 0, -1), 3, 0xffcc33, 36, true);
  assert.equal(scene.children.length, 2);
  pool.update(0.5);
  assert.equal(scene.children.length, 0);
  pool.dispose();
});
