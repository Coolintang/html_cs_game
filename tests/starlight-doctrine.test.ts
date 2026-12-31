import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import {
  FRAME_COST,
  FRAME_IDS,
  STARLIGHT_WEAPONS,
  activeWeapon,
  type StarlightUnitId,
} from '../src/shared/starlightProtocol.ts';
import { UNIT_STATS_BASE } from '../src/shared/starlight/simConfig.ts';
import { convoyChoices, routePicker } from '../src/shared/starlight/convoyRoutes.ts';
import { packSnapshot, unpackSnapshot } from '../src/shared/starlight/snapshotWire.ts';
import { flightEnergy } from '../src/shared/starlight/flightMotion.ts';

const scout = 'valkyrie-vx42',
  blade = 'zephyr-rx07',
  rifle = 'exoskeleton-ex09';
function add(sim: StarlightWarSim, unitId: StarlightUnitId, name: string, team: 'blue' | 'red' = 'blue') {
  const result = sim.joinOrReconnect({ name, unitId, team, sessionToken: name + '-test-token' });
  return sim.players.get(result.player.id)!;
}
function duel(id: StarlightUnitId, distance: number) {
  const sim = new StarlightWarSim({ seed: 192, enableAi: false });
  const pilot = add(sim, id, 'pilot'),
    enemy = add(sim, rifle, 'enemy', 'red');
  pilot.position = { x: 100, y: 150, z: 300 };
  enemy.position = { ...pilot.position, z: 300 - distance };
  let seq = 0;
  const fire = () =>
    sim.processFireShot(pilot.id, {
      shotSeq: ++seq,
      inputSeq: seq,
      weaponId: activeWeapon(id, pilot.form).weaponId,
      aimDir: { x: 0, y: 0, z: -1 },
      targetHintId: enemy.id,
      targetHintKind: 'player',
    });
  return { sim, pilot, enemy, fire };
}
test('Each frame has distinct survivability, energy, weapon reach, damage and cadence', () => {
  for (const key of ['maxHp', 'maxShield', 'energyCapacity', 'armor'] as const)
    assert.equal(new Set(FRAME_IDS.map((id) => UNIT_STATS_BASE[id][key])).size, 6, key);
  for (const key of ['damage', 'maxRange', 'fireIntervalSec'] as const)
    assert.equal(new Set(FRAME_IDS.map((id) => STARLIGHT_WEAPONS[id][key])).size, 6, key);
  for (const id of FRAME_IDS) {
    const max = UNIT_STATS_BASE[id].energyCapacity;
    assert.equal(flightEnergy(max, id, 'mecha', true, true, false, 1), max - 28);
    assert.equal(flightEnergy(max - 1, id, 'mecha', false, false, false, 1), max);
  }
});
test('Blade cannot shoot or accept a distant / sideways hint, ship can intercept', () => {
  const far = duel(blade, 24.1);
  assert.equal(far.fire().hit, false);
  const side = duel(blade, 1);
  side.enemy.position.x += 10;
  assert.equal(side.fire().hit, false);
  const edge = duel(blade, 24);
  assert.equal(edge.fire().hit, true);
  const ship = duel(blade, 150);
  ship.pilot.form = 'ship';
  assert.equal(ship.fire().hit, true);
  assert.equal(duel(blade, 150).fire().hit, false);
});
test('Burst pauses after three shots, not after every shot', () => {
  const { fire, sim } = duel(rifle, 90);
  for (const t of [0, 0.1, 0.2]) {
    sim.matchTime = t;
    assert.ok(fire().hit);
  }
  sim.matchTime = 0.3;
  assert.equal(fire().reason, 'fire_rate_exceeded');
  sim.matchTime = 0.52;
  assert.ok(fire().hit);
});
test('Support shields a nearby ally, scout marks on focus, gatling falls off and siege breaks shields', () => {
  const mk = duel('aegis-mk1', 100);
  const other = add(mk.sim, blade, 'wing');
  other.position = { ...mk.pilot.position, x: 102 };
  other.shield = 12;
  assert.ok(mk.fire().hit);
  assert.equal(other.shield, 18);
  const vx = duel(scout, 610);
  assert.ok(vx.fire().hit);
  assert.equal(vx.enemy.spottedByEnemyUntil, 5);
  assert.ok(!duel(scout, 621).fire().hit);
  assert.ok(duel('titan-tn99', 60).fire().damageApplied > duel('titan-tn99', 190).fire().damageApplied);
  const heavy = duel('solaris-omega', 350);
  assert.equal(heavy.fire().shieldAbsorbed, heavy.enemy.maxShield);
});
test('Hangar debits once, preserves gross earnings on reconnect, resets to opening frame', () => {
  const sim = new StarlightWarSim({ seed: 3, enableAi: false });
  const p = add(sim, scout, 'buyer');
  assert.ok(p.ownedUnits.includes(scout));
  const price = FRAME_COST[blade];
  p.credits = price - 1;
  assert.equal(sim.selectUnit(p.id, blade).reason, 'insufficient_credits');
  assert.equal(p.credits, price - 1);
  p.credits += 6;
  assert.ok(sim.selectUnit(p.id, blade).ok);
  assert.ok(sim.selectUnit(p.id, rifle).ok);
  assert.ok(sim.selectUnit(p.id, blade).ok);
  assert.equal(p.credits, 5);
  assert.equal(sim.factions.blue.bankedEnergy, 0);
  assert.equal(add(sim, scout, 'buyer').unitId, blade);
  const snap = sim.getSnapshotForPlayer(p.id);
  assert.equal(snap.players[0].earnedCredits, price + 5);
  p.position = { x: 0, y: 0, z: 0 };
  assert.equal(sim.selectUnit(p.id, scout).reason, 'not_in_base');
  sim.resetMatch();
  assert.equal(p.unitId, scout);
  assert.equal(p.credits + p.spentCredits, 0);
  assert.ok(!p.ownedUnits.includes(blade));
});
test('All six route pools vary midcourse without changing the port approaches or repeating a run', () => {
  const pick = routePicker(() => 0.2);
  for (const team of ['blue', 'red'] as const)
    for (const station of ['A', 'B', 'C'] as const) {
      const pool = convoyChoices(station, team);
      assert.ok(pool.length > 1);
      const first = pick(station, team),
        second = pick(station, team);
      assert.notDeepEqual(first[2], second[2]);
      for (const path of pool) {
        for (const i of [0, 1, 3, 4]) assert.deepEqual(first[i], path[i]);
        for (const pos of path) assert.ok(Object.values(pos).every(Number.isFinite));
      }
    }
});
test('Only living enemy recon receives routes in either wire format. Switching or dying revokes access', () => {
  const sim = new StarlightWarSim({ seed: 10, enableAi: false });
  const vx = add(sim, scout, 'spotter'),
    gun = add(sim, rifle, 'squad'),
    red = add(sim, scout, 'opposing', 'red');
  for (const [i, st] of sim.stations.entries()) {
    st.owner = i === 0 ? 'blue' : 'red';
    st.stock = 150;
  }
  sim.step(1 / 30);
  assert.equal(sim.shuttles.length, 3);
  for (const pilot of [vx, gun, red]) {
    const s = sim.getSnapshotForPlayer(pilot.id);
    for (const snap of [s, unpackSnapshot(JSON.parse(JSON.stringify(packSnapshot(s))))]) {
      for (const sh of snap.shuttles) {
        assert.equal(sh.route.length, pilot.unitId === scout && sh.team !== pilot.team ? 5 : 0);
      }
    }
  }
  assert.ok(sim.getSnapshotForTeam('blue').shuttles.every((s) => !s.route.length));
  vx.alive = false;
  assert.ok(sim.getSnapshotForPlayer(vx.id).shuttles.every((s) => !s.route.length));
  vx.alive = true;
  assert.ok(sim.selectUnit(vx.id, rifle).ok);
  assert.ok(sim.getSnapshotForPlayer(vx.id).shuttles.every((s) => !s.route.length));
});
