import test from 'node:test';
import assert from 'node:assert/strict';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import {
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_MECHA_MODULES,
  STARLIGHT_WEAPONS,
  type Vec3Net,
} from '../src/shared/starlightProtocol.ts';
import {
  createDefaultProfile,
  levelFromXp,
  recordMatchIntoProfile,
  xpForLevel,
} from '../src/shared/starlightProgression.ts';

const playerSeqMap = new WeakMap<StarlightWarSim, Map<string, number>>();
const shotSeqMap = new WeakMap<StarlightWarSim, Map<string, number>>();

function nextInputSeq(sim: StarlightWarSim, playerId: string): number {
  let m = playerSeqMap.get(sim);
  if (!m) {
    m = new Map();
    playerSeqMap.set(sim, m);
  }
  const n = (m.get(playerId) ?? 0) + 1;
  m.set(playerId, n);
  return n;
}

function nextShotSeq(sim: StarlightWarSim, playerId: string): number {
  let m = shotSeqMap.get(sim);
  if (!m) {
    m = new Map();
    shotSeqMap.set(sim, m);
  }
  const n = (m.get(playerId) ?? 0) + 1;
  m.set(playerId, n);
  return n;
}

function advanceSim(sim: StarlightWarSim, seconds: number, stepDt = 0.05): void {
  const steps = Math.ceil(seconds / stepDt);
  for (let i = 0; i < steps; i++) {
    sim.step(stepDt);
  }
}

function getPlayer(sim: StarlightWarSim, playerId: string) {
  return sim.getSnapshot().players.find((p) => p.id === playerId)!;
}

/**
 * Authoritatively flies a player to `target` using only real `applyPlayerInput` intents.
 */
function flyPlayerTo(
  sim: StarlightWarSim,
  playerId: string,
  target: Vec3Net,
  tolerance = 14,
  maxSeconds = 35,
): void {
  const dt = 0.05;
  const maxSteps = Math.ceil(maxSeconds / dt);
  for (let i = 0; i < maxSteps; i++) {
    const p = getPlayer(sim, playerId);
    if (!p || !p.alive) {
      sim.step(dt);
      continue;
    }
    const dx = target.x - p.position.x;
    const dy = target.y - p.position.y;
    const dz = target.z - p.position.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist <= tolerance) {
      sim.applyPlayerInput(playerId, {
        seq: nextInputSeq(sim, playerId),
        dt,
        moveX: 0,
        moveY: 0,
        moveZ: 0,
        yaw: p.yaw,
        pitch: 0,
        boost: false,
        fire: false,
      });
      return;
    }
    const yaw = Math.atan2(-dx, -dz);
    const moveY = Math.abs(dy) > 2 ? Math.sign(dy) : 0;
    const useBoost = dist > 55 && p.chassisHeat < 75 && !p.chassisOverheated;
    sim.applyPlayerInput(playerId, {
      seq: nextInputSeq(sim, playerId),
      dt,
      moveX: 0,
      moveY,
      moveZ: 1,
      yaw,
      pitch: 0,
      boost: useBoost,
      fire: false,
    });
    sim.step(dt);
  }
}

function aimDirFromTo(from: Vec3Net, to: Vec3Net): Vec3Net {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.max(1e-5, Math.hypot(dx, dy, dz));
  return { x: dx / len, y: dy / len, z: dz / len };
}

test('P0-1: Authoritative movement clamps speed, bounds, dt, and sequence monotonicity', () => {
  const sim = new StarlightWarSim({ roomId: 'test-move', seed: 101, enableAi: false });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-move-blue',
    name: 'SpeedTest',
    team: 'blue',
    unitId: 'zephyr-rx07',
    moduleId: 'thruster_tune',
  });

  const startPos = { ...getPlayer(sim, blue.player.id).position };
  // Forged huge dt=10 and moveZ=999 must be clamped to max dt=0.12 and moveZ=1
  const res1 = sim.applyPlayerInput(blue.player.id, {
    seq: 1,
    dt: 10,
    moveX: 0,
    moveY: 0,
    moveZ: 999,
    yaw: 0,
    pitch: 0,
    boost: true,
    fire: false,
  });
  assert.equal(res1.ok, true);
  const after1 = getPlayer(sim, blue.player.id);
  const movedDist = Math.hypot(
    after1.position.x - startPos.x,
    after1.position.y - startPos.y,
    after1.position.z - startPos.z,
  );
  assert.ok(movedDist > 0.5 && movedDist < 15, `Clamped single step must move realistically (got ${movedDist}m)`);

  // Replayed / out-of-order seq must be rejected
  const replay = sim.applyPlayerInput(blue.player.id, {
    seq: 1,
    dt: 0.05,
    moveX: 0,
    moveY: 0,
    moveZ: 1,
    yaw: 0,
    pitch: 0,
    boost: false,
    fire: false,
  });
  assert.equal(replay.ok, false);

  // Boost builds chassis heat -> overheat locks boost -> vent drops heat
  for (let i = 2; i < 140; i++) {
    sim.applyPlayerInput(blue.player.id, {
      seq: i,
      dt: 0.05,
      moveX: 0,
      moveY: 0,
      moveZ: 1,
      yaw: 0,
      pitch: 0,
      boost: true,
      fire: false,
    });
    sim.step(0.05);
    if (getPlayer(sim, blue.player.id).chassisOverheated) break;
  }
  const heated = getPlayer(sim, blue.player.id);
  assert.equal(heated.chassisOverheated, true, 'Sustained boost must overheat chassis authoritatively');
  const heatBeforeVent = heated.chassisHeat;
  sim.applyPlayerInput(blue.player.id, {
    seq: 500,
    dt: 0.05,
    moveX: 0,
    moveY: 0,
    moveZ: 0,
    yaw: 0,
    pitch: 0,
    boost: false,
    fire: false,
    vent: true,
  });
  assert.ok(getPlayer(sim, blue.player.id).chassisHeat < heatBeforeVent - 20, 'Emergency vent cools chassis');
});

test('P0-2: Authoritative 3D fire_shot validates weapon, rate, ammo/reload, dedup, damage & kill respawn', () => {
  const sim = new StarlightWarSim({ roomId: 'test-combat', seed: 102, enableAi: false });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-cbt-blue',
    name: 'BlueDuelist',
    team: 'blue',
    unitId: 'solaris-omega',
  });
  const red = sim.joinOrReconnect({
    sessionToken: 'tok-cbt-red',
    name: 'RedTarget',
    team: 'red',
    unitId: 'zephyr-rx07',
  });

  // Bring both duelists into visual line of sight near center
  flyPlayerTo(sim, blue.player.id, { x: -30, y: 12, z: 0 }, 12);
  flyPlayerTo(sim, red.player.id, { x: 30, y: 12, z: 0 }, 12);

  const pBlue = getPlayer(sim, blue.player.id);
  const pRed = getPlayer(sim, red.player.id);
  const dir = aimDirFromTo(pBlue.position, pRed.position);
  const wpn = STARLIGHT_WEAPONS[pBlue.unitId];

  // Weapon mismatch rejected
  const badWeapon = sim.processFireShot(blue.player.id, {
    shotSeq: 1,
    weaponId: 'forged-railgun',
    inputSeq: 1,
    aimDir: dir,
  });
  assert.equal(badWeapon.hit, false);
  assert.equal(badWeapon.reason, 'weapon_mismatch');

  // Valid shot hits Red and reduces shield/HP
  const s1 = nextShotSeq(sim, blue.player.id);
  const hit1 = sim.processFireShot(blue.player.id, {
    shotSeq: s1,
    weaponId: wpn.weaponId,
    inputSeq: 1,
    aimDir: dir,
  });
  assert.equal(hit1.hit, true);
  assert.equal(hit1.targetKind, 'player');
  assert.equal(hit1.targetId, red.player.id);
  assert.ok(hit1.damageApplied > 0);
  assert.ok(hit1.shieldAbsorbed > 0);

  // Duplicate shotSeq rejected immediately
  const dup = sim.processFireShot(blue.player.id, {
    shotSeq: s1,
    weaponId: wpn.weaponId,
    inputSeq: 1,
    aimDir: dir,
  });
  assert.equal(dup.hit, false);
  assert.equal(dup.reason, 'duplicate_shot_seq');

  // Excessive fire rate rejected before min interval elapses
  const tooFast = sim.processFireShot(blue.player.id, {
    shotSeq: nextShotSeq(sim, blue.player.id),
    weaponId: wpn.weaponId,
    inputSeq: 1,
    aimDir: dir,
  });
  assert.equal(tooFast.hit, false);
  assert.equal(tooFast.reason, 'fire_rate_exceeded');

  // Keep firing cleanly until Red is destroyed -> Blue earns credits, kill, skillCharge; Red enters respawn
  let killed = false;
  for (let i = 0; i < 40; i++) {
    advanceSim(sim, wpn.fireIntervalSec + 0.05);
    const curBlue = getPlayer(sim, blue.player.id);
    const curRed = getPlayer(sim, red.player.id);
    if (!curRed.alive) {
      killed = true;
      break;
    }
    if (curBlue.weaponOverheated || curBlue.reloadingUntil > sim.matchTime) {
      advanceSim(sim, 2.5);
      continue;
    }
    const r = sim.processFireShot(blue.player.id, {
      shotSeq: nextShotSeq(sim, blue.player.id),
      weaponId: wpn.weaponId,
      inputSeq: i + 2,
      aimDir: aimDirFromTo(curBlue.position, curRed.position),
    });
    if (r.destroyed) {
      killed = true;
      break;
    }
  }
  assert.equal(killed, true, 'Sustained authoritative shots must destroy enemy mecha');
  const blueAfter = getPlayer(sim, blue.player.id);
  const redAfter = getPlayer(sim, red.player.id);
  assert.equal(blueAfter.stats.kills, 1);
  assert.ok(blueAfter.credits >= 180);
  assert.ok(blueAfter.skillCharge >= 35);
  assert.equal(redAfter.alive, false);
  assert.ok(redAfter.respawnTimer > 0);

  // Authoritative respawn after respawnSec
  advanceSim(sim, STARLIGHT_MATCH_DEFAULTS.respawnSec + 0.5);
  const redRespawned = getPlayer(sim, red.player.id);
  assert.equal(redRespawned.alive, true);
  assert.equal(redRespawned.hp, redRespawned.maxHp);

  // Authoritative manual reload (R key): rejects full mag, triggers reload on partial mag, refills after reloadSec
  assert.equal(sim.requestReload(red.player.id).reason, 'ammo_full');
  const blueCur = getPlayer(sim, blue.player.id);
  if (blueCur.ammo < blueCur.maxAmmo && blueCur.reloadingUntil <= sim.matchTime) {
    assert.equal(sim.requestReload(blue.player.id).ok, true, 'Manual reload should start on partial magazine');
    assert.equal(sim.requestReload(blue.player.id).reason, 'reloading');
    const whileReload = sim.processFireShot(blue.player.id, {
      shotSeq: nextShotSeq(sim, blue.player.id),
      weaponId: wpn.weaponId,
      inputSeq: 99,
      aimDir: dir,
    });
    assert.equal(whileReload.reason, 'reloading');
    advanceSim(sim, wpn.reloadSec + 0.2);
    const blueReloaded = getPlayer(sim, blue.player.id);
    assert.equal(blueReloaded.ammo, blueReloaded.maxAmmo, 'Manual reload must refill full magazine');
    assert.equal(blueReloaded.reloadingUntil, 0);
  }
});

test('P0-3: Station contestation pauses capture, full pipeline docks idempotently, interception drops crate & post-match locks', () => {
  const sim = new StarlightWarSim({
    roomId: 'test-pipeline',
    seed: 202,
    targetEnergy: 600,
    enableAi: false,
  });
  const blue = sim.joinOrReconnect({
    sessionToken: 'tok-pipe-b',
    name: 'ConvoyLead',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  const red = sim.joinOrReconnect({
    sessionToken: 'tok-pipe-r',
    name: 'RedRaider',
    team: 'red',
    unitId: 'solaris-omega',
  });

  // Fly Red to just outside Station B first (z = -62), then fly Blue into Station B
  flyPlayerTo(sim, red.player.id, { x: 0, y: 0, z: -64 }, 10);
  flyPlayerTo(sim, blue.player.id, { x: 0, y: 0, z: 0 }, 16);
  advanceSim(sim, 3);
  const progBefore = sim.getSnapshot().stations.find((s) => s.id === 'B')!.captureProgress;
  assert.ok(progBefore > 5, 'Blue should make capture progress alone');

  // Red dashes 50m into Station B -> contested and paused before Blue finishes capture
  flyPlayerTo(sim, red.player.id, { x: 10, y: 0, z: 0 }, 16);
  const contestedSnapBefore = sim.getSnapshot().stations.find((s) => s.id === 'B')!;
  advanceSim(sim, 3);
  const contestedSnapAfter = sim.getSnapshot().stations.find((s) => s.id === 'B')!;
  assert.equal(contestedSnapAfter.contested, true);
  assert.equal(contestedSnapAfter.state, 'contested');
  assert.equal(contestedSnapAfter.captureProgress, contestedSnapBefore.captureProgress);

  // Red withdraws -> Blue completes capture of B
  flyPlayerTo(sim, red.player.id, { x: 240, y: 20, z: -200 }, 24);
  advanceSim(sim, 9);
  let snap = sim.getSnapshot();
  assert.equal(snap.stations.find((s) => s.id === 'B')!.owner, 'blue');

  // Wait for shuttle launch and docking at Blue Carrier
  let sawLoading = snap.shuttles.some(sh => sh.status === 'loading');
  let sawEnRoute = false;
  for (let sec = 0; sec < 85; sec++) {
    advanceSim(sim, 1);
    snap = sim.getSnapshot();
    if (snap.shuttles.some((sh) => sh.status === 'loading')) sawLoading = true;
    if (snap.shuttles.some((sh) => sh.status === 'en_route')) sawEnRoute = true;
    if (snap.factions.blue.shuttlesDelivered >= 1) break;
  }
  assert.ok(sawLoading && sawEnRoute);
  assert.equal(snap.factions.blue.shuttlesDelivered, 1);
  const bankedAfterDock = snap.factions.blue.bankedEnergy;
  assert.ok(bankedAfterDock >= 110);

  // Same shuttle cannot double-settle
  sim.step(0.05);
  assert.equal(sim.getSnapshot().factions.blue.bankedEnergy, bankedAfterDock);

  // Wait for second shuttle and have Red intercept it with authoritative shots
  let shuttleId: string | null = null;
  for (let sec = 0; sec < 65; sec++) {
    advanceSim(sim, 1);
    const sh = sim.getSnapshot().shuttles.find((s) => s.team === 'blue' && s.status === 'en_route');
    if (sh) {
      shuttleId = sh.id;
      break;
    }
  }
  assert.ok(shuttleId, 'Second Blue shuttle should launch');
  const targetSh = sim.getSnapshot().shuttles.find((s) => s.id === shuttleId)!;
  flyPlayerTo(sim, red.player.id, { x: targetSh.position.x + 35, y: targetSh.position.y, z: targetSh.position.z }, 32);

  const redWpn = STARLIGHT_WEAPONS['solaris-omega'];
  let destroyedShuttle = false;
  for (let i = 0; i < 70; i++) {
    advanceSim(sim, redWpn.fireIntervalSec + 0.05);
    const curRed = getPlayer(sim, red.player.id);
    const curSh = sim.getSnapshot().shuttles.find((s) => s.id === shuttleId);
    if (!curSh) break;
    if (curRed.weaponOverheated || curRed.reloadingUntil > sim.matchTime) {
      advanceSim(sim, 2.2);
      continue;
    }
    const r = sim.processFireShot(red.player.id, {
      shotSeq: nextShotSeq(sim, red.player.id),
      weaponId: redWpn.weaponId,
      inputSeq: i + 1,
      aimDir: aimDirFromTo(curRed.position, curSh.position),
    });
    if (r.destroyed) {
      destroyedShuttle = true;
      break;
    }
  }
  assert.equal(destroyedShuttle, true, 'Red authoritative fire must intercept shuttle');
  snap = sim.getSnapshot();
  assert.equal(snap.factions.blue.shuttlesLost, 1);
  assert.ok(snap.crates.length >= 1, 'Destroyed shuttle drops salvageable cargo crate');

  // Red recovers dropped crate
  const crate = snap.crates[0];
  flyPlayerTo(sim, red.player.id, crate.position, 14);
  advanceSim(sim, STARLIGHT_MATCH_DEFAULTS.crateClaimSec + 1);
  snap = sim.getSnapshot();
  assert.equal(snap.factions.red.bankedEnergy, 0);
  assert.equal(getPlayer(sim, red.player.id).cargo?.id, crate.id);
  assert.equal(sim.travel(red.player.id, 'recall').ok, false);
  flyPlayerTo(sim, red.player.id, { x: 0, y: 24, z: -1032 }, 10, 70);
  advanceSim(sim, 2.2);
  snap = sim.getSnapshot();
  assert.equal(snap.factions.red.bankedEnergy, crate.energyValue, 'Red banks once after returning to base');

  // Fast-forward to match end & verify post-match lock
  advanceSim(sim, Math.ceil(snap.timeRemaining) + 2, 0.25);
  snap = sim.getSnapshot();
  assert.ok(snap.winner !== null);
  const postShot = sim.processFireShot(red.player.id, {
    shotSeq: nextShotSeq(sim, red.player.id),
    weaponId: redWpn.weaponId,
    inputSeq: 999,
    aimDir: { x: 0, y: 0, z: 1 },
  });
  assert.equal(postShot.reason, 'match_ended');
});

test('P0-4: Authoritative repair, skill charge/cooldown, transform lifecycle, reconnect & faction upgrades', () => {
  const sim = new StarlightWarSim({ roomId: 'test-roles', seed: 505, enableAi: false });
  const eng = sim.joinOrReconnect({
    sessionToken: 'tok-eng-2026',
    name: 'Eng',
    team: 'blue',
    unitId: 'aegis-mk1',
    moduleId: 'field_nanites',
  });
  const raider = sim.joinOrReconnect({
    sessionToken: 'tok-raid-2026',
    name: 'Raider',
    team: 'red',
    unitId: 'solaris-omega',
  });

  // Uncharged skill must be rejected
  assert.equal(sim.activatePlayerSkill(eng.player.id).reason, 'insufficient_charge');

  // Transform lifecycle: idle -> entering -> active -> exiting -> idle
  assert.equal(sim.requestTransform(eng.player.id, 'ship').ok, true);
  assert.equal(getPlayer(sim, eng.player.id).transformPhase, 'entering');
  assert.equal(sim.requestTransform(eng.player.id, 'mecha').ok, false);
  advanceSim(sim, 2.5);
  assert.equal(getPlayer(sim, eng.player.id).form, 'ship');
  assert.equal(getPlayer(sim, eng.player.id).transformPhase, 'idle');

  // Capture B with Eng, damage B with Raider, verify out-of-range repair rejection and in-range authoritative repair
  // Approach B through its open berth. The reactor centre is solid.
  flyPlayerTo(sim, eng.player.id, { x: 0, y: 18, z: 0 }, 15);
  advanceSim(sim, 14);
  assert.equal(sim.getSnapshot().stations.find((s) => s.id === 'B')!.owner, 'blue');

  flyPlayerTo(sim, raider.player.id, { x: 85, y: 10, z: 0 }, 16);
  const rWpn = STARLIGHT_WEAPONS['solaris-omega'];
  for (let i = 0; i < 6; i++) {
    advanceSim(sim, rWpn.fireIntervalSec + 0.05);
    const curR = getPlayer(sim, raider.player.id);
    sim.processFireShot(raider.player.id, {
      shotSeq: nextShotSeq(sim, raider.player.id),
      weaponId: rWpn.weaponId,
      inputSeq: i + 1,
      aimDir: aimDirFromTo(curR.position, { x: 0, y: 0, z: 0 }),
    });
  }
  const damagedHp = sim.getSnapshot().stations.find((s) => s.id === 'B')!.hp;
  assert.ok(damagedHp < sim.getSnapshot().stations.find((s) => s.id === 'B')!.maxHp);

  // Move Eng away -> out_of_range repair rejected
  flyPlayerTo(sim, eng.player.id, { x: -240, y: 20, z: 200 }, 24);
  const farRepair = sim.applyRepair(eng.player.id, 'station', 'B');
  assert.equal(farRepair.ok, false);
  assert.equal(farRepair.reason, 'out_of_range');

  // Move Eng back to B -> authoritative repair succeeds with Engineer + Field Nanites bonus
  flyPlayerTo(sim, eng.player.id, { x: 0, y: 18, z: 55 }, 12);
  flyPlayerTo(sim, eng.player.id, { x: 0, y: 18, z: 0 }, 18);
  const okRepair = sim.applyRepair(eng.player.id, 'station', 'B');
  assert.equal(okRepair.ok, true);
  assert.ok(okRepair.repaired > 140, `Engineer + field_nanites repair should exceed 140 (got ${okRepair.repaired})`);

  // Cooldown rejects immediate second repair
  assert.equal(sim.applyRepair(eng.player.id, 'station', 'B').reason, 'repair_cooldown');

  // A heavy battery can now disable dispatch. Repair until the port is operational.
  const port = sim.stations.find(s => s.id === 'B')!;
  for (let i = 0; i < 4 && port.hp < port.maxHp * 0.45; i++) {
    advanceSim(sim, 2);
    assert.equal(sim.applyRepair(eng.player.id, 'station', 'B').ok, true);
  }
  assert.ok(port.hp >= port.maxHp * 0.45);

  // Reconnect restores session identity, credits, and stats cleanly
  const creditsBefore = getPlayer(sim, eng.player.id).credits;
  sim.disconnectPlayer(eng.player.id);
  assert.equal(sim.isTokenConnected('tok-eng-2026'), false);
  const restored = sim.joinOrReconnect({
    sessionToken: 'tok-eng-2026',
    name: 'Eng',
    team: 'blue',
    unitId: 'aegis-mk1',
  });
  assert.equal(restored.reconnected, true);
  assert.equal(restored.player.id, eng.player.id);
  assert.equal(restored.player.credits, creditsBefore);

  // Faction upgrade reserve guard
  assert.equal(sim.activateFactionUpgrade(eng.player.id, 'orbital_scan').ok, false);
  const cfg = STARLIGHT_FACTION_UPGRADE_CONFIG.orbital_scan;
  for (let s = 0; s < 160; s++) {
    advanceSim(sim, 1);
    if (sim.getSnapshot().factions.blue.bankedEnergy >= cfg.cost + cfg.minVaultReserve) break;
  }
  assert.equal(sim.activateFactionUpgrade(eng.player.id, 'orbital_scan').ok, true);
  assert.equal(sim.activateFactionUpgrade(eng.player.id, 'orbital_scan').reason, 'team_cooldown');
});

test('P1: Server-authoritative Tactical AI spawns 4 archetypes per faction, obeys FSM & fair 3 difficulties', () => {
  const simNormal = new StarlightWarSim({ roomId: 'ai-norm', seed: 801, aiDifficulty: 'normal', enableAi: true });
  const simAce = new StarlightWarSim({ roomId: 'ai-ace', seed: 801, aiDifficulty: 'ace', enableAi: true });

  const snapN = simNormal.getSnapshot();
  assert.equal(snapN.aiUnits.length, 44, '22 authoritative battlefield units per faction (6 AI mechs + 16 NPC troopers)');
  assert.equal(snapN.aiUnits.filter((u) => u.unitClass === 'ai_mech').length, 12, '6 AI mechs per faction');
  assert.equal(snapN.aiUnits.filter((u) => u.unitClass === 'npc_trooper').length, 32, '16 fixed NPC troopers per faction');
  const blueTypes = new Set(snapN.aiUnits.filter((u) => u.team === 'blue').map((u) => u.archetype));
  assert.deepEqual(blueTypes, new Set(['patrol', 'escort', 'assault', 'recon']));

  // Advance simulation and verify AI navigates into battlefield, transitions states, and stays fast
  advanceSim(simNormal, 25);
  advanceSim(simAce, 25);
  const afterAce = simAce.getSnapshot();
  const movedUnits = afterAce.aiUnits.filter((u) => Math.abs(u.position.z) < 1020);
  assert.ok(movedUnits.length >= 6, 'AI units should actively deploy from bases into the battlefield');
  assert.ok(simAce.lastAiDecisionMs < 3, `AI decision tick must stay lightweight (got ${simAce.lastAiDecisionMs}ms)`);

  // Verify no hidden cheating stat inflation between Normal and Ace
  const normAssault = simNormal.getSnapshot().aiUnits.find((u) => u.archetype === 'assault' && u.team === 'blue')!;
  const aceAssault = afterAce.aiUnits.find((u) => u.archetype === 'assault' && u.team === 'blue')!;
  assert.equal(normAssault.maxHp, aceAssault.maxHp, 'Fair AI: Ace must not inflate maxHp');
  assert.equal(normAssault.maxShield, aceAssault.maxShield, 'Fair AI: Ace must not inflate maxShield');
});

test('P2 & P3: Command broadcasts, credit-only tactical missions, 4 space events, and long-term progression', () => {
  const sim = new StarlightWarSim({
    roomId: 'test-p2-p3',
    seed: 707,
    enableAi: false,
    firstEventDelaySec: 9999,
  });
  const p = sim.joinOrReconnect({
    sessionToken: 'tok-p23',
    name: 'TacticalLead',
    team: 'blue',
    unitId: 'aegis-mk1',
  });

  // Initial WAR_START broadcast present
  advanceSim(sim, 0.5);
  let snap = sim.getSnapshot();
  assert.ok(snap.broadcasts.length >= 1, 'Command broadcasts must emit automatically');
  const mission = snap.missions.find((m) => m.team === 'blue');
  assert.ok(mission && mission.kind === 'recapture_station', 'Contextual recapture mission generated');

  // Complete the mission by capturing its target station -> awards credits only, NOT free faction energy
  const targetStation = snap.stations.find((s) => s.id === mission.targetId)!;
  const energyBeforeCapture = snap.factions.blue.bankedEnergy;
  flyPlayerTo(sim, p.player.id, { ...targetStation.position, y: targetStation.position.y + 19, z: targetStation.position.z + 21 }, 8, 60);
  advanceSim(sim, 14);
  snap = sim.getSnapshot();
  const pAfter = getPlayer(sim, p.player.id);
  assert.ok(pAfter.stats.missionsCompleted >= 1, 'Completing objective marks tactical mission done');
  assert.ok(pAfter.credits >= mission.rewardCredits + 120, 'Mission awards in-match credits');
  assert.equal(snap.factions.blue.bankedEnergy, energyBeforeCapture, 'Mission must NEVER grant free faction energy');

  // All 4 dynamic events run cleanly away from bases
  for (const kind of ['meteor_fall', 'emp_storm', 'ancient_relic', 'orbital_supply'] as const) {
    const ev = sim.triggerEventNow(kind);
    assert.equal(ev.phase, 'telegraph');
    advanceSim(sim, ev.phaseDuration + 0.5);
    assert.equal(sim.getSnapshot().activeEvent?.phase, 'active');
    advanceSim(sim, (sim.getSnapshot().activeEvent?.phaseDuration ?? 30) + 6);
    assert.equal(sim.getSnapshot().activeEvent, null);
  }

  // P3 progression & trade-off modules verification
  assert.equal(Object.keys(STARLIGHT_MECHA_MODULES).length, 5);
  for (const mod of Object.values(STARLIGHT_MECHA_MODULES)) {
    assert.ok(mod.benefit.length > 0 && mod.tradeoff.length > 0, `${mod.id} must have explicit trade-off`);
  }

  const baseProf = createDefaultProfile('AcePilot');
  assert.equal(baseProf.level, 1);
  const { profile: updated, reward } = recordMatchIntoProfile(baseProf, {
    won: true,
    unitId: 'aegis-mk1',
    matchScore: 980,
    stats: {
      energyDelivered: 240,
      captures: 3,
      escortSec: 45,
      repairs: 320,
      interceptions: 2,
      cratesRecovered: 1,
      kills: 4,
      deaths: 1,
      damageDealt: 1800,
      missionsCompleted: 2,
    },
  });
  assert.ok(reward.xpEarned > 300);
  assert.equal(updated.wins, 1);
  assert.equal(updated.level, levelFromXp(updated.xp));
  assert.ok(updated.level >= 2, 'Strong match levels up pilot and unlocks level-2 cosmetics/units');
  assert.ok(xpForLevel(updated.level) <= updated.xp);
  assert.ok(reward.newlyUnlocked.length >= 1);
});
