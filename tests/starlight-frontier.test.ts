import test from 'node:test';
import { createDefaultProfile, recordMatchIntoProfile } from '../src/shared/starlightProgression.ts';
import assert from 'node:assert/strict';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { STARLIGHT_WEAPONS, type StarlightUnitId } from '../src/shared/starlightProtocol.ts';
import { BLUE_CARRIER_POS, buildConvoyRoute } from '../src/shared/starlight/simConfig.ts';
import { BEACONS, DOCKS, SITES, FRONTIER } from '../src/shared/starlight/frontier.ts';
import { resolveArenaCollision } from '../src/shared/starlight/arenaCollision.ts';
import { dist3 } from '../src/shared/starlight/simMath.ts';
import { flightGuide } from '../src/games/starlight-guard/navigation.ts';

function setup(enableAi = false) {
  const sim = new StarlightWarSim({ roomId: 'frontier', seed: 91, firstEventDelaySec: 200, enableAi });
  function pilot(unitId: StarlightUnitId, team: 'blue' | 'red' = 'blue') {
    const name = 'p' + sim.players.size;
    const { player } = sim.joinOrReconnect({ team, name, sessionToken: name, unitId });
    return sim.players.get(player.id)!;
  }
  function advance(n: number) {
    for (let i = 0; i < Math.round(n * 20); i++) sim.step(0.05);
  }
  return { sim, pilot, advance };
}

test('G returns to the right faction, J is a scoped one-way trip from a friendly zone', () => {
  const { sim, pilot, advance } = setup();
  const scout = pilot('valkyrie-vx42'),
    ally = pilot('titan-tn99'),
    enemy = pilot('aegis-mk1', 'red');
  assert.equal(sim.travel(scout.id, 'gate').reason, 'gate_exclusion');
  scout.position = { x: 0, y: 125, z: -900 };
  assert.equal(sim.travel(scout.id, 'gate').reason, 'gate_exclusion');
  scout.position = { x: 200, y: 125, z: 370 };
  assert.ok(sim.travel(scout.id, 'gate').ok);
  assert.equal(sim.travel(enemy.id, 'gate').reason, 'no_gate');
  assert.ok(sim.travel(ally.id, 'gate').ok);
  assert.ok(dist3(ally.position, scout.position) > 9 && dist3(ally.position, scout.position) < 25);
  const guide = flightGuide(sim.getSnapshot(), ally.id, ally.position, 0);
  assert.match(guide!.home, /°/);
  ally.velocity.z = 60;
  assert.ok(sim.travel(ally.id, 'recall').ok);
  assert.ok(dist3(ally.position, BLUE_CARRIER_POS) < FRONTIER.berth);
  assert.equal(ally.velocity.z, 0);
  assert.equal(ally.warpSeq, 2);
  assert.equal(sim.travel(ally.id, 'recall').reason, 'recall_cooldown');
  assert.equal(sim.travel(ally.id, 'gate').reason, 'jump_cooldown');
  advance(30.1);
  assert.equal(scout.gate, undefined);
  assert.equal(sim.travel(scout.id, 'gate').reason, 'gate_cooldown');
  assert.ok(sim.travel(enemy.id, 'recall').ok);
  assert.ok(enemy.position.z < -1000);
});

test('Cargo is public, one per pilot, drops on disconnect, and requires an uninterrupted friendly handoff', () => {
  const { sim, pilot, advance } = setup();
  const p = pilot('zephyr-rx07'),
    foe = pilot('aegis-mk1', 'red');
  p.position = { x: 0, y: 145, z: 0 };
  for (const id of ['alpha', 'beta'])
    sim.crates.push({
      id,
      sourceTeam: 'red',
      position: { ...p.position },
      energyValue: 88,
      ttl: 75,
      maxTtl: 75,
      claimingTeam: null,
      claimProgress: 0,
      recovered: false,
    });
  advance(1.75);
  const id = p.cargo!.id;
  assert.equal(sim.crates.length, 1);
  assert.equal(sim.factions.blue.bankedEnergy, 0);
  assert.equal(sim.travel(p.id, 'gate').reason, 'carrying');
  assert.equal(sim.travel(p.id, 'recall').reason, 'carrying');
  assert.match(flightGuide(sim.getSnapshot(), foe.id, foe.position, Math.PI)!.warning, /围剿/);
  sim.disconnectPlayer(p.id);
  assert.equal(sim.crates.filter((c) => c.id === id).length, 1);
  assert.equal(p.cargo, undefined);
  foe.position = { ...p.position };
  advance(2.6);
  assert.equal(foe.cargo?.id, id);
  const st = sim.stations[1];
  st.owner = 'red';
  st.captureProgress = -100;
  foe.position = { x: 0, y: 22, z: -27 };
  advance(1.2);
  assert.ok(foe.cargo!.progress > 0);
  const enemy = pilot('aegis-mk1');
  enemy.position = { x: 0, y: 22, z: 27 };
  advance(1);
  assert.equal(foe.cargo!.progress, 0);
  assert.equal(sim.factions.red.bankedEnergy, 0);
  sim.disconnectPlayer(enemy.id);
  advance(3);
  assert.equal(foe.cargo, undefined);
  assert.equal(foe.stats.cratesRecovered, 1);
  assert.equal(sim.factions.red.bankedEnergy, 88);
});

test('Battery telegraphs, shoots, drops cargo on kill and goes offline when destroyed', () => {
  const { sim, pilot, advance } = setup();
  const p = pilot('solaris-omega', 'red');
  const tower = sim.batteries[0];
  p.position = { ...tower.position, z: tower.position.z - 70 };
  p.yaw = Math.PI;
  p.hp = 1;
  p.shield = 0;
  p.cargo = { id: 'loot', sourceTeam: 'blue', energyValue: 86, progress: 0 };
  advance(1);
  assert.equal(tower.lockId, p.id);
  assert.equal(p.hp, 1);
  advance(0.5);
  assert.equal(p.alive, false);
  assert.equal(sim.crates[0].id, 'loot');
  tower.hp = 1;
  const gunner = pilot('solaris-omega', 'red');
  gunner.position = { ...p.position };
  gunner.yaw = Math.PI;
  const shot = sim.processFireShot(gunner.id, {
    inputSeq: 1,
    shotSeq: 1,
    weaponId: STARLIGHT_WEAPONS[gunner.unitId].weaponId,
    aimDir: { x: 0, y: 0, z: 1 },
  });
  assert.equal(shot.targetId, tower.id);
  assert.equal(shot.destroyed, true);
  advance(44);
  assert.equal(tower.hp, 0);
  advance(1.1);
  assert.equal(tower.hp, tower.maxHp);
});

test('A retreating AI repairs at home and rejoins combat, pilots receive nearby engineer repair', () => {
  const { sim, pilot, advance } = setup(true);
  const a = sim.aiDirector.units[0];
  a.hp = 1;
  a.shield = 0;
  a.state = 'retreat';
  a.waypoint = { ...a.position };
  const p = pilot('aegis-mk1'),
    ally = pilot('titan-tn99');
  p.position = { x: 70, y: 142, z: 300 };
  ally.position = { x: 93, y: 142, z: 300 };
  ally.hp -= 75;
  const initial = ally.hp;
  advance(12);
  assert.ok(a.hp > 1);
  assert.notEqual(a.state, 'retreat');
  assert.ok(ally.hp > initial);
});

test('New port, battery and buoy solids are shared with flight and all routes have long approaches', () => {
  for (const p of [...BEACONS, ...SITES.map((b) => b.position), ...DOCKS.map((d) => d.position)]) {
    assert.ok(resolveArenaCollision({ ...p }, null, 4));
  }
  for (const team of ['blue', 'red'] as const)
    for (const id of ['A', 'B', 'C'] as const) {
      const route = buildConvoyRoute(id, team);
      for (let section = 1; section < route.length; section++) {
        const a = route[section - 1],
          b = route[section];
        for (let i = 0; i <= 100; i++) {
          const t = i / 100;
          const sample = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
          for (const site of SITES) assert.ok(dist3(site.position, sample) > 14 + 15);
          for (const buoy of BEACONS) assert.ok(dist3(buoy, sample) > 9 + 15);
        }
      }
      assert.ok(route.slice(1).reduce((sum, p, i) => sum + dist3(p, route[i]), 0) > 1000);
    }
});

test('A timed draw with unbanked cargo awards neither a defeat nor a delivery', () => {
  const { sim, pilot, advance } = setup();
  const p = pilot('exoskeleton-ex09');
  p.cargo = { id: 'last', sourceTeam: 'red', energyValue: 86, progress: 0 };
  sim.matchTime = sim.matchDuration - 0.5;
  advance(3);
  assert.equal(sim.winner, 'draw');
  assert.equal(sim.factions.blue.bankedEnergy, 0);
  const { profile } = recordMatchIntoProfile(createDefaultProfile(p.name), {
    won: false, draw: true, unitId: p.unitId, stats: p.stats, matchScore: 0,
  });
  assert.equal(profile.matchesPlayed, 1);
  assert.equal(profile.wins + profile.losses, 0);
  sim.resetMatch();
  assert.equal(p.cargo, undefined);
});
