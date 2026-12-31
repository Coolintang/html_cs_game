import test from 'node:test';
import assert from 'node:assert/strict';
import { unpackSnapshot } from '../src/shared/starlight/snapshotWire.ts';
import http from 'node:http';
import express from 'express';
import { WebSocket } from 'ws';
import { attachStarlightServer, type StarlightServerHandle } from '../src/server/starlightServer.ts';
import {
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_WEAPONS,
  type HitConfirmNet,
  type StarlightServerMessage,
  type StarlightSimSnapshot,
  type StarlightTeam,
  type StarlightUnitId,
  type Vec3Net,
} from '../src/shared/starlightProtocol.ts';

interface TestClient {
  ws: WebSocket;
  playerId: string;
  sessionToken: string;
  roomId: string;
  isHost: boolean;
  latestSnapshot: StarlightSimSnapshot | null;
  actionResults: Array<{ ok: boolean; action: string; reason?: string }>;
  hitConfirms: HitConfirmNet[];
  inputSeq: number;
  shotSeq: number;
  sendRaw: (payload: string) => void;
  sendObj: (obj: Record<string, unknown>) => void;
  waitForSnapshot: (predicate?: (snap: StarlightSimSnapshot) => boolean, timeoutMs?: number) => Promise<StarlightSimSnapshot>;
  waitForActionResult: (action: string, timeoutMs?: number) => Promise<{ ok: boolean; action: string; reason?: string }>;
  waitForHitConfirm: (shotSeq: number, timeoutMs?: number) => Promise<HitConfirmNet>;
  close: () => Promise<void>;
}

async function startTestServer(): Promise<{
  port: number;
  server: http.Server;
  handle: StarlightServerHandle;
  close: () => Promise<void>;
}> {
  const app = express();
  const handle = attachStarlightServer(app);
  const server = http.createServer(app);
  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url ?? '').split('?')[0];
    if (pathname === '/ws-starlight') {
      handle.wss.handleUpgrade(req, socket, head, (ws) => {
        handle.wss.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    port,
    server,
    handle,
    close: async () => {
      handle.wss.clients.forEach((ws) => {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
      });
      handle.dispose();
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function connectRaw(port: number, perMessageDeflate = true): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws-starlight`, { perMessageDeflate });
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

async function joinClient(
  port: number,
  opts: {
    roomId: string;
    sessionToken: string;
    name: string;
    team: StarlightTeam;
    unitId?: StarlightUnitId;
    compactV1?: boolean;
    aiDifficulty?: 'normal' | 'elite' | 'ace';
  },
): Promise<TestClient> {
  const ws = await connectRaw(port, !!opts.compactV1);
  if (opts.compactV1) assert.match(ws.extensions, /permessage-deflate/);
  else assert.equal(ws.extensions, '');
  const actionResults: Array<{ ok: boolean; action: string; reason?: string }> = [];
  const hitConfirms: HitConfirmNet[] = [];
  let latestSnapshot: StarlightSimSnapshot | null = null;
  const listeners: Array<(msg: StarlightServerMessage) => void> = [];

  ws.on('message', (raw) => {
    try {
      let msg = JSON.parse(String(raw)) as StarlightServerMessage;
      if (msg.type === 'frame_v1' && opts.compactV1) {
        msg = { type: 'snapshot', snapshot: unpackSnapshot(msg.snapshot) };
      } else if (msg.type === 'snapshot' && opts.compactV1) {
        throw new Error('Expected a compact frame');
      }
      if (msg.type === 'snapshot') latestSnapshot = msg.snapshot;
      if (msg.type === 'welcome') latestSnapshot = msg.snapshot;
      if (msg.type === 'action_result') {
        actionResults.push({ ok: msg.ok, action: msg.action, reason: msg.reason });
      }
      if (msg.type === 'hit_confirm') {
        hitConfirms.push(msg.receipt);
      }
      for (const fn of [...listeners]) fn(msg);
    } catch {
      // ignore
    }
  });

  const welcomePromise = new Promise<Extract<StarlightServerMessage, { type: 'welcome' }>>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`welcome timeout for ${opts.name}`)), 4000);
    const onMsg = (msg: StarlightServerMessage) => {
      if (msg.type === 'welcome') {
        clearTimeout(timer);
        listeners.splice(listeners.indexOf(onMsg), 1);
        resolve(msg);
      } else if (msg.type === 'action_result' && msg.action === 'join' && !msg.ok) {
        clearTimeout(timer);
        listeners.splice(listeners.indexOf(onMsg), 1);
        ws.terminate();
        reject(new Error(`join_rejected:${msg.reason}`));
      }
    };
    listeners.push(onMsg);
  });

  ws.send(
    JSON.stringify({
      type: 'join',
      compactV1: opts.compactV1,
      roomId: opts.roomId,
      sessionToken: opts.sessionToken,
      name: opts.name,
      team: opts.team,
      unitId: opts.unitId ?? 'aegis-mk1',
      aiDifficulty: opts.aiDifficulty ?? 'elite',
    }),
  );

  const welcome = await welcomePromise;

  const client: TestClient = {
    ws,
    playerId: welcome.playerId,
    sessionToken: welcome.sessionToken,
    roomId: welcome.roomId,
    isHost: welcome.isHost,
    get latestSnapshot() {
      return latestSnapshot;
    },
    actionResults,
    hitConfirms,
    inputSeq: 0,
    shotSeq: 0,
    sendRaw: (payload) => ws.send(payload),
    sendObj: (obj) => ws.send(JSON.stringify(obj)),
    waitForSnapshot: (predicate, timeoutMs = 4000) =>
      new Promise((resolve, reject) => {
        if (latestSnapshot && (!predicate || predicate(latestSnapshot))) {
          resolve(latestSnapshot);
          return;
        }
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(onMsg), 1);
          reject(new Error('snapshot_timeout'));
        }, timeoutMs);
        const onMsg = (msg: StarlightServerMessage) => {
          if (msg.type === 'snapshot' && (!predicate || predicate(msg.snapshot))) {
            clearTimeout(timer);
            listeners.splice(listeners.indexOf(onMsg), 1);
            resolve(msg.snapshot);
          }
        };
        listeners.push(onMsg);
      }),
    waitForActionResult: (action, timeoutMs = 3000) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(onMsg), 1);
          reject(new Error(`action_result_timeout:${action}`));
        }, timeoutMs);
        const onMsg = (msg: StarlightServerMessage) => {
          if (msg.type === 'action_result' && msg.action === action) {
            clearTimeout(timer);
            listeners.splice(listeners.indexOf(onMsg), 1);
            resolve({ ok: msg.ok, action: msg.action, reason: msg.reason });
          }
        };
        listeners.push(onMsg);
      }),
    waitForHitConfirm: (shotSeq, timeoutMs = 3000) =>
      new Promise((resolve, reject) => {
        const existing = hitConfirms.find((h) => h.shotSeq === shotSeq);
        if (existing) {
          resolve(existing);
          return;
        }
        const timer = setTimeout(() => {
          listeners.splice(listeners.indexOf(onMsg), 1);
          reject(new Error(`hit_confirm_timeout:${shotSeq}`));
        }, timeoutMs);
        const onMsg = (msg: StarlightServerMessage) => {
          if (msg.type === 'hit_confirm' && msg.receipt.shotSeq === shotSeq) {
            clearTimeout(timer);
            listeners.splice(listeners.indexOf(onMsg), 1);
            resolve(msg.receipt);
          }
        };
        listeners.push(onMsg);
      }),
    close: () =>
      new Promise((resolve) => {
        if (ws.readyState === WebSocket.CLOSED) {
          resolve();
          return;
        }
        ws.once('close', () => resolve());
        ws.close();
      }),
  };

  return client;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function dirTo(a: Vec3Net, b: Vec3Net): Vec3Net {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.max(1e-5, Math.hypot(dx, dy, dz));
  return { x: dx / len, y: dy / len, z: dz / len };
}

test('WS Integration 1–9: 2-player combat, room isolation, anti-cheat rejections, hijack lock, reconnect & reset guard', async () => {
  const srv = await startTestServer();
  const clients: TestClient[] = [];
  try {
    // 1. Two players join Room A; third player joins Room B (isolation check)
    const blue = await joinClient(srv.port, {
      roomId: 'room-alpha',
      sessionToken: 'tok_alpha_blue_01',
      name: 'BlueHost',
      team: 'blue',
      unitId: 'solaris-omega',
    });
    const red = await joinClient(srv.port, {
      roomId: 'room-alpha',
      sessionToken: 'tok_alpha_red_02',
      name: 'RedGuest',
      compactV1: true,
      team: 'red',
      unitId: 'aegis-mk1',
    });
    const roomB = await joinClient(srv.port, {
      roomId: 'room-beta',
      sessionToken: 'tok_beta_blue_03',
      name: 'BetaSolo',
      team: 'blue',
      unitId: 'zephyr-rx07',
    });
    clients.push(blue, red, roomB);

    roomB.sendObj({type:'recall', position:{x:0,y:0,z:0}});
    assert.ok((await roomB.waitForActionResult('recall')).ok);
    await roomB.waitForSnapshot(s=>s.players.some(p=>p.id===roomB.playerId && p.warpSeq===1 && p.position.z>1000));
    roomB.sendObj({type:'gate'});
    assert.equal((await roomB.waitForActionResult('gate')).reason,'no_gate');

    assert.equal(blue.isHost, true);
    assert.equal(red.isHost, false);

    // Room isolation check
    const snapA = await blue.waitForSnapshot((s) => s.players.length === 2);
    const snapB = await roomB.waitForSnapshot();
    assert.equal(snapA.roomId, 'room-alpha');
    assert.equal(snapB.roomId, 'room-beta');
    assert.equal(snapB.players.length, 1);
    assert.ok(!snapB.players.some((p) => p.name === 'BlueHost'));

    // 2. Anti-cheat: reject legacy client-authority state / damage_entity / report_kill / bot_presence
    for (const legacyType of ['state', 'damage_entity', 'report_kill', 'bot_presence']) {
      const waitRes = red.waitForActionResult(legacyType);
      red.sendObj({ type: legacyType, hp: 99999, shield: 99999, amount: 99999, position: { x: 0, y: 0, z: 0 } });
      const res = await waitRes;
      assert.equal(res.ok, false);
      assert.equal(res.reason, 'rejected_untrusted_client_authority');
    }

    // 3. Anti-cheat: sessionToken hijack protection while Blue is connected
    await assert.rejects(
      () =>
        joinClient(srv.port, {
          roomId: 'room-alpha',
          sessionToken: 'tok_alpha_blue_01',
          name: 'Hijacker',
          team: 'blue',
        }),
      /join_rejected:session_in_use/,
    );

    // 4. Anti-cheat: speed hack input clamping
    const beforePos = { ...blue.latestSnapshot!.players.find((p) => p.id === blue.playerId)!.position };
    blue.sendObj({
      type: 'input',
      seq: ++blue.inputSeq,
      dt: 9.9,
      moveX: 0,
      moveY: 0,
      moveZ: 999,
      yaw: 0,
      pitch: 0,
      boost: true,
      fire: false,
    });
    const afterSpeedSnap = await blue.waitForSnapshot((s) => {
      const p = s.players.find((x) => x.id === blue.playerId);
      return Boolean(p && p.lastProcessedSeq >= blue.inputSeq);
    });
    const afterPos = afterSpeedSnap.players.find((p) => p.id === blue.playerId)!.position;
    const stepMoved = Math.hypot(afterPos.x - beforePos.x, afterPos.y - beforePos.y, afterPos.z - beforePos.z);
    assert.ok(stepMoved > 0 && stepMoved < 20, `Server must clamp speed/dt hack (moved ${stepMoved}m)`);

    // 5. Authoritative fire_shot + duplicate shotSeq + excessive fire rate rejection
    const wpn = STARLIGHT_WEAPONS['solaris-omega'];
    const targetAi = afterSpeedSnap.aiUnits.find((u) => u.team === 'red' && u.alive)!;
    const s1 = ++blue.shotSeq;
    const hitP1 = blue.waitForHitConfirm(s1);
    blue.sendObj({
      type: 'fire_shot',
      shotSeq: s1,
      weaponId: wpn.weaponId,
      inputSeq: blue.inputSeq,
      aimDir: dirTo(afterPos, targetAi.position),
    });
    const receipt1 = await hitP1;
    assert.equal(receipt1.shotSeq, s1);

    blue.sendObj({ type: 'reload' });
    const reload = await blue.waitForSnapshot(s => s.players.some(p => p.id === blue.playerId && p.reloadingUntil > s.matchTime));
    assert.equal(reload.players.find(p => p.id === blue.playerId)?.lastShotSeq, s1);

    const sender = reload.players.find(p => p.id === blue.playerId)!;
    blue.sendObj({ type: 'ping', kind: 'defend', position: sender.position });
    const marked = await blue.waitForSnapshot(s => s.pings.some(p => p.senderId === blue.playerId));
    const enemyView = await red.waitForSnapshot(s => s.tick >= marked.tick);
    assert.ok(!enemyView.pings.some(p => p.team === 'blue'));
    assert.ok(!enemyView.recentLogs.some(l => l.scope === 'blue'));

    // Duplicate shotSeq rejected
    blue.sendObj({
      type: 'fire_shot',
      shotSeq: s1,
      weaponId: wpn.weaponId,
      inputSeq: blue.inputSeq,
      aimDir: { x: 0, y: 0, z: -1 },
    });
    await sleep(80);
    assert.ok(
      blue.hitConfirms.some((h) => h.shotSeq === s1 && h.reason === 'duplicate_shot_seq'),
      'Duplicate shotSeq must be rejected by server',
    );

    // 6. Anti-cheat: uncharged skill & out-of-range repair rejected
    const skillWait = red.waitForActionResult('use_skill');
    red.sendObj({ type: 'use_skill', position: { x: 0, y: 0, z: 0 } });
    const skillRes = await skillWait;
    assert.equal(skillRes.ok, false);
    assert.equal(skillRes.reason, 'insufficient_charge');

    const repWait = red.waitForActionResult('repair_entity');
    red.sendObj({ type: 'repair_entity', targetKind: 'station', targetId: 'B', amount: 9999 });
    const repRes = await repWait;
    assert.equal(repRes.ok, false);

    // 7. Non-host mid-match reset guard
    const resetWait = red.waitForActionResult('request_reset');
    red.sendObj({ type: 'request_reset' });
    const resetRes = await resetWait;
    assert.equal(resetRes.ok, false);
    assert.equal(resetRes.reason, 'reset_forbidden_mid_match');

    // 8. Oversized payload (>4KB) closes or rejects without crashing server
    const rogueWs = await connectRaw(srv.port);
    const closedOrRejected = new Promise<boolean>((resolve) => {
      rogueWs.once('close', () => resolve(true));
      rogueWs.once('error', () => resolve(true));
      setTimeout(() => resolve(false), 600);
    });
    rogueWs.send('{"type":"input","junk":"' + 'A'.repeat(6000) + '"}');
    assert.equal(await closedOrRejected, true, 'Oversized WS frame > 4KB must be terminated by server');
    rogueWs.terminate();

    // 9. Clean disconnect & reconnect recovery preserving playerId & identity
    const oldRedId = red.playerId;
    await red.close();
    await sleep(120);
    const redReconn = await joinClient(srv.port, {
      roomId: 'room-alpha',
      sessionToken: 'tok_alpha_red_02',
      name: 'RedGuest',
      compactV1: true,
      team: 'red',
      unitId: 'aegis-mk1',
    });
    clients.push(redReconn);
    assert.equal(redReconn.playerId, oldRedId, 'Reconnecting with same sessionToken restores exact playerId');

    // Verify AI non-double-settlement: both clients observe the exact same authoritative 60 AI/NPC units
    const snapBlueNow = await blue.waitForSnapshot();
    const snapRedNow = await redReconn.waitForSnapshot();
    assert.equal(snapBlueNow.aiUnits.length, 60);
    assert.equal(snapRedNow.aiUnits.length, 60);
    assert.deepEqual(
      snapBlueNow.aiUnits.map((u) => u.id),
      snapRedNow.aiUnits.map((u) => u.id),
    );
    // Verify per-faction combat log isolation over WebSocket
    assert.equal(snapBlueNow.recentLogs.some((l) => l.scope === 'red'), false);
    assert.equal(snapRedNow.recentLogs.some((l) => l.scope === 'blue'), false);
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await srv.close();
  }
});

test('WS Integration 10–15: 5v5 full room cap, simulated latency/drop/reconnect & live 10-player stress benchmark', async () => {
  const srv = await startTestServer();
  const clients: TestClient[] = [];
  try {
    // Join 10 concurrent players into one room (5 Blue vs 5 Red)
    const units: StarlightUnitId[] = ['aegis-mk1', 'zephyr-rx07', 'valkyrie-vx42', 'titan-tn99', 'solaris-omega'];
    for (let i = 0; i < 10; i++) {
      const c = await joinClient(srv.port, {
        roomId: 'stress-10p',
        compactV1: true,
        sessionToken: `tok_stress_player_${String(i).padStart(2, '0')}`,
        name: `Pilot${i + 1}`,
        team: i % 2 === 0 ? 'blue' : 'red',
        unitId: units[i % units.length],
      });
      clients.push(c);
      if(i===8) {
        await assert.rejects(()=>joinClient(srv.port,{roomId:'stress-10p', sessionToken:'tok_extra_blue_06',
          name:'SixthPilot',team:'blue'}), /join_rejected:team_full/);
      }
    }

    // 11th player in same room must be rejected with room_full
    await assert.rejects(
      () =>
        joinClient(srv.port, {
          roomId: 'stress-10p',
          sessionToken: 'tok_stress_player_17',
          name: 'OverflowPilot',
          team: 'blue',
        }),
      /join_rejected:room_full/,
    );

    // Confirm all 10 players synced
    const fullSnap = await clients[0].waitForSnapshot((s) => s.players.length === 10);
    assert.equal(fullSnap.players.length, 10);

    // Run 2.5 seconds of active 10-player movement + firing + simulated 120ms latency & 10% packet loss on client[1]
    const stressStart = Date.now();
    let tickCount = 0;
    const driver = setInterval(() => {
      tickCount += 1;
      for (let i = 0; i < clients.length; i++) {
        const c = clients[i];
        if (c.ws.readyState !== WebSocket.OPEN) continue;

        // Simulate 10% packet drop + 120ms delay on client #1
        if (i === 1) {
          if (tickCount % 10 === 0) continue; // 10% drop
          const seq = ++c.inputSeq;
          setTimeout(() => {
            if (c.ws.readyState === WebSocket.OPEN) {
              c.sendObj({
                type: 'input',
                seq,
                dt: 0.05,
                moveX: Math.sin(tickCount * 0.2),
                moveY: 0,
                moveZ: 1,
                yaw: i * 0.4,
                pitch: 0,
                boost: tickCount % 4 === 0,
                fire: true,
              });
            }
          }, 120);
          continue;
        }

        c.sendObj({
          type: 'input',
          seq: ++c.inputSeq,
          dt: 0.05,
          moveX: Math.sin(tickCount * 0.15 + i),
          moveY: Math.cos(tickCount * 0.1 + i) * 0.3,
          moveZ: 1,
          yaw: (i * 0.39) % (Math.PI * 2),
          pitch: 0,
          boost: tickCount % 5 === 0,
          fire: tickCount % 3 === 0,
        });

        if (tickCount % 6 === 0) {
          const uId = units[i % units.length];
          c.sendObj({
            type: 'fire_shot',
            shotSeq: ++c.shotSeq,
            weaponId: STARLIGHT_WEAPONS[uId].weaponId,
            inputSeq: c.inputSeq,
            aimDir: { x: Math.sin(i), y: 0, z: i % 2 === 0 ? -1 : 1 },
          });
        }
      }
    }, 50);

    // Mid-stress disconnect & reconnect on client #2 to verify recovery under load
    await sleep(900);
    const oldP2Id = clients[2].playerId;
    await clients[2].close();
    await sleep(180);
    clients[2] = await joinClient(srv.port, {
      roomId: 'stress-10p',
      sessionToken: 'tok_stress_player_02',
      compactV1: true,
      name: 'Pilot3',
      team: 'blue',
      unitId: units[2 % units.length],
    });
    assert.equal(clients[2].playerId, oldP2Id, 'Mid-combat reconnect under 10-player load restores exact player');

    await sleep(1600);
    clearInterval(driver);
    const elapsedSec = (Date.now() - stressStart) / 1000;

    // Fetch live /api/starlight/metrics over HTTP (close connection to avoid keep-alive linger)
    const res = await fetch(`http://127.0.0.1:${srv.port}/api/starlight/metrics`, {
      headers: { connection: 'close' },
    });
    assert.equal(res.status, 200);
    const metrics = (await res.json()) as {
      rooms: number;
      players: number;
      msgsPerSec: number;
      rejectedMsgs: number;
      avgTickMs: number;
      avgAiDecisionMs: number;
      avgSnapshotBytes: number;
      rssMb: number;
      heapUsedMb: number;
      cpuPercent: number;
    };

    console.log(
      `[STRESS-10P ${elapsedSec.toFixed(1)}s] players=${metrics.players} msgs/s=${metrics.msgsPerSec} ` +
        `avgTick=${metrics.avgTickMs}ms avgAi=${metrics.avgAiDecisionMs}ms snap=${metrics.avgSnapshotBytes}B ` +
        `rss=${metrics.rssMb}MB heap=${metrics.heapUsedMb}MB cpu=${metrics.cpuPercent}%`,
    );

    assert.equal(metrics.players, 10);
    assert.ok(metrics.avgTickMs < 15, `10-player server tick must stay well under 15ms (got ${metrics.avgTickMs}ms)`);
    assert.ok(metrics.avgSnapshotBytes < 28000, `10-player snapshot must stay compact (got ${metrics.avgSnapshotBytes}B)`);
    assert.ok(metrics.rssMb < 400, `Server RSS must stay well within 2C2G budget (got ${metrics.rssMb}MB)`);

    // Verify lagged/packet-loss client #1 still converged to valid authoritative seq & bounded coordinates
    const laggedSnap = await clients[1].waitForSnapshot();
    const p1 = laggedSnap.players.find((p) => p.id === clients[1].playerId)!;
    assert.ok(p1.lastProcessedSeq > 5, 'Lagged/packet-loss client progressed authoritatively');
    assert.ok(Math.abs(p1.position.x) <= STARLIGHT_MATCH_DEFAULTS.worldBoundXZ && Math.abs(p1.position.z) <= STARLIGHT_MATCH_DEFAULTS.worldBoundXZ);
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await srv.close();
  }
});
