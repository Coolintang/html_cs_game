import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { StarlightWarSim } from '../src/shared/starlightSim.ts';
import { STARLIGHT_WEAPONS } from '../src/shared/starlightProtocol.ts';
import { COVER_ROCKS } from '../src/shared/starlight/arenaCollision.ts';
import { SENTRY_SITES } from '../src/shared/starlight/installations.ts';
import { contactScale } from '../src/games/starlight-guard/engine/contactScale.ts';
import {
  buildRadarBlips,
  type HudProjectionInput,
} from '../src/games/starlight-guard/engine/StarlightHudProjector.ts';
import { EntityInterpolator } from '../src/games/starlight-guard/engine/EntityInterpolator.ts';
import { StarlightNetClient } from '../src/games/starlight-guard/starlightNet.ts';

function scenario(enableAi = false) {
  const sim = new StarlightWarSim({ roomId: 'contacts', seed: 16, enableAi, firstEventDelaySec: 200 });
  function pilot(team: 'blue' | 'red') {
    const { player } = sim.joinOrReconnect({ team, sessionToken: team, name: team, unitId: 'solaris-omega' });
    return sim.players.get(player.id)!;
  }
  const blue = pilot('blue'),
    red = pilot('red');
  function ticks(n: number) {
    for (let i = 0; i < n; i++) sim.step(1 / 30);
  }
  return { sim, blue, red, ticks };
}

test('Radar preserves metres, height, heading and visible poses, and drops stale or hidden contacts', () => {
  const { sim, blue, red } = scenario(true);
  red.position = { x: -40, y: 0, z: 0 };
  const snap = sim.getSnapshotForPlayer(blue.id);
  const ai = snap.aiUnits.find((a) => a.team === 'red')!;
  ai.position = { x: -13, y: 0, z: 0 };
  snap.shuttles = [
    { id: 'lost', status: 'destroyed', hp: 0 },
    { id: 'done', status: 'delivered', hp: 100 },
  ] as typeof snap.shuttles;
  const input = {
    playerPos: new Vector3(10, 12, 8),
    playerYaw: Math.PI / 2,
    playerTeam: 'blue',
    localPlayerId: blue.id,
    moduleId: 'thermal_sink',
    inEmpStorm: false,
    points: [],
    arena: {
      blueBasePos: new Vector3(10, 12, 1228),
      redBasePos: new Vector3(-1010, 12, 8),
      destructibles: [],
    },
    simSnap: snap,
    getRemoteVisualPos: () => ({ x: -32, y: 89, z: 8 }),
    getAiVisualPos: () => ({ x: 10, y: -11, z: 43 }),
  } as unknown as HudProjectionInput;
  const blips = buildRadarBlips(input);
  const contact = blips.find((b) => b.id === red.id)!;
  assert.ok(Math.abs(contact.x) < 1e-6);
  assert.equal(contact.z, -42);
  assert.equal(contact.dy, 77);
  const bot = blips.find((b) => b.id === ai.id)!;
  assert.equal(bot.x, -35);
  assert.equal(bot.dy, -23);
  assert.equal(blips.find((b) => b.id === 'red-base')!.z, -1020);
  assert.equal(blips.filter((b) => b.kind === 'battery').length, 24);
  assert.ok(!blips.some((b) => b.kind.startsWith('shuttle')));
  input.inEmpStorm = true;
  assert.ok(!buildRadarBlips(input).some((b) => b.kind.startsWith('enemy')));
  input.inEmpStorm = false;
  snap.players.find((p) => p.id === red.id)!.connected = false;
  ai.alive = false;
  assert.ok(!buildRadarBlips(input).some((b) => b.id === red.id || b.id === ai.id));
  input.simSnap = null;
  assert.ok(!buildRadarBlips(input).some((b) => b.kind.includes('ace') || b.kind.includes('trooper')));
});

test('Stable 30Hz snapshots settle at 50ms delay; distance scaling is bounded and monotone', () => {
  const { sim } = scenario();
  const interpolation = new EntityInterpolator();
  const snap = sim.getSnapshot();
  for (let tick = 1; tick <= 90; tick++) interpolation.ingestSnapshot({ ...snap, tick }, tick / 30);
  assert.ok(Math.abs(interpolation.getInterpDelay() - 0.05) < 0.0001);
  assert.equal(contactScale(32 ** 2), 1);
  assert.ok(contactScale(175 ** 2) > 1.9);
  assert.equal(contactScale(800 ** 2), 2.55);
  for (let d = 1; d < 500; d++) assert.ok(contactScale(d * d) >= contactScale((d - 1) ** 2));
});

test('Light sentry locks at 12m, damages only enemies, can be destroyed and recovers after 45s', () => {
  const { sim, blue, red, ticks } = scenario();
  assert.equal(SENTRY_SITES.filter((b) => b.team === 'red').length, 7);
  assert.equal(SENTRY_SITES.filter((b) => b.team === 'blue').length, 7);
  const b = sim.batteries.find((b) => b.id === SENTRY_SITES[0].id)!;
  const { x, y, z } = b.position;
  blue.position = { x, y, z: z + 12 };
  red.position = { x: x + 13, y, z };
  const hp = blue.hp + blue.shield,
    friendly = red.hp + red.shield;
  ticks(12);
  assert.equal(b.lockId, blue.id);
  assert.equal(blue.hp + blue.shield, hp);
  ticks(6);
  assert.ok(blue.hp + blue.shield < hp);
  assert.equal(red.hp + red.shield, friendly);
  b.hp = 1;
  blue.yaw = 0;
  const shot = sim.processFireShot(blue.id, {
    inputSeq: 1,
    shotSeq: 1,
    weaponId: STARLIGHT_WEAPONS[blue.unitId].weaponId,
    aimDir: { x: 0, y: 0, z: -1 },
  });
  assert.equal(shot.targetId, b.id);
  assert.ok(shot.destroyed);
  assert.equal(b.lockId, undefined);
  ticks(1349);
  assert.equal(b.hp, 0);
  ticks(3);
  assert.equal(b.hp, b.maxHp);
});

test('Asteroid between a sentry and pilot breaks line of sight', () => {
  const { sim, blue, ticks } = scenario();
  const b = sim.batteries.find((b) => b.id === SENTRY_SITES[0].id)!;
  sim.batteries = [b];
  const { x, y, z, r } = COVER_ROCKS[0];
  b.position = { x, y, z: z + r + 24 };
  blue.position = { x, y, z: z - r - 24 };
  const hp = blue.hp + blue.shield;
  ticks(35);
  assert.equal(b.lockId, undefined);
  assert.equal(blue.hp + blue.shield, hp);
});

test('Failed reconnect after welcome retries the online room without launching another world', () => {
  const next: Array<() => void> = [];
  let socket: FakeSocket;
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    constructor() {
      socket = this;
    }
    send() {}
    close() {}
    onopen!: () => void;
    onmessage!: (ev: { data: string }) => void;
    onclose!: () => void;
  }
  const globals = globalThis as any;
  const saved = { window: globals.window, WebSocket: globals.WebSocket };
  globals.window = {
    location: { protocol: 'http:', host: 'test' },
    setInterval: () => 1,
    clearInterval() {},
    setTimeout(fn: () => void, ms: number) {
      if (ms === 2000) next.push(fn);
      return 1;
    },
    clearTimeout() {},
  };
  globals.WebSocket = FakeSocket;
  try {
    let snapshots = 0;
    const client = new StarlightNetClient({ onSnapshot: () => snapshots++ });
    client.connect({ roomId: 'stay', name: 'pilot', team: 'blue', unitId: 'aegis-mk1' });
    socket!.onopen();
    socket!.onmessage({
      data: JSON.stringify({ type: 'welcome', roomId: 'stay', playerId: 'p', snapshot: {} }),
    });
    const old = socket!;
    old.onclose();
    next.shift()!();
    socket!.onclose();
    old.onmessage({ data: JSON.stringify({ type: 'snapshot', snapshot: {} }) });
    assert.equal(snapshots, 1);
    assert.equal(client.getStatus(), 'reconnecting');
    assert.equal(next.length, 1);
    client.dispose();
  } finally {
    Object.assign(globals, saved);
  }
});

test('Rear sentries cover a 145m approach that lies outside the forward sentry envelope', () => {
  for (const rear of [true, false]) {
    const { sim, blue, ticks } = scenario();
    const b = sim.batteries.find(
      b => b.team === 'red' && b.id.startsWith('struct-') && (rear ? b.position.z === -655 : b.position.z === -225),
    )!;
    sim.batteries = [b];
    blue.position = { ...b.position, z: b.position.z + 145 };
    ticks(3);
    assert.equal(b.lockId, rear ? blue.id : undefined);
  }
});
