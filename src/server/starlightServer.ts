import type { Express } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  AiDifficulty,
  FactionUpgradeId,
  MechaModuleId,
  StarlightClientMessage,
  StarlightForm,
  StarlightRoomSummary,
  StarlightServerMessage,
  StarlightTeam,
  StarlightUnitId,
  TacticalPingKind,
} from '../shared/starlightProtocol.ts';
import { FRONTIER } from '../shared/starlight/frontier.ts';
import { StarlightWarSim } from '../shared/starlightSim.ts';

interface RateBucket {
  windowStart: number;
  count: number;
}

interface StarlightSocketMeta {
  ws: WebSocket;
  roomId: string | null;
  playerId: string | null;
  sessionToken: string | null;
  lastSeenAt: number;
  malformedStrikes: number;
  droppedSnapshots: number;
  globalBucket: RateBucket;
  typeBuckets: Map<string, RateBucket>;
}

interface StarlightRoomRecord {
  sim: StarlightWarSim;
  sockets: Map<string, StarlightSocketMeta>;
  hostPlayerId: string | null;
  emptySince: number | null;
  broadcastCounter: number;
  lastSnapshotBytes: number;
}

const VALID_UNITS = new Set<StarlightUnitId>([
  'aegis-mk1',
  'exoskeleton-ex09',
  'zephyr-rx07',
  'valkyrie-vx42',
  'titan-tn99',
  'solaris-omega',
]);
const VALID_MODULES = new Set<MechaModuleId>([
  'thermal_sink',
  'thruster_tune',
  'shield_matrix',
  'sensor_array',
  'field_nanites',
]);
const VALID_DIFFICULTIES = new Set<AiDifficulty>(['normal', 'elite', 'ace']);
const VALID_UPGRADES = new Set<FactionUpgradeId>([
  'orbital_scan',
  'shield_overcharge',
  'forward_repair',
]);
const VALID_PINGS = new Set<TacticalPingKind>([
  'attack',
  'defend',
  'escort',
  'repair',
  'rally',
]);

// Security & 2C2G stability limits
const MAX_WS_PAYLOAD_BYTES = 4096;
const MAX_WS_BUFFERED = 262144;
const MAX_ROOM_PLAYERS = FRONTIER.squad * 2;
const MAX_ROOMS = 48;
const EMPTY_ROOM_TTL_MS = 180_000;
const GLOBAL_MSG_PER_SEC = 160;
const TYPE_RATE_LIMITS: Record<string, number> = {
  input: 80,
  fire_shot: 32,
  ping: 3,
  transform: 4,
  reload: 4,
  select_unit: 4,
  select_module: 4,
  repair_entity: 4,
  use_skill: 4,
  recall: 3,
  gate: 3,
  faction_upgrade: 3,
  request_reset: 2,
  heartbeat: 4,
  join: 4,
};

function cleanText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function cleanRoomId(raw: unknown): string {
  if (typeof raw !== 'string') return 'starlight-alpha';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').trim().slice(0, 28).toLowerCase();
  return cleaned || 'starlight-alpha';
}

function cleanSessionToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').trim().slice(0, 64);
  if (cleaned.length < 8) return null;
  return cleaned;
}

function finiteNum(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function consumeRateLimit(bucket: RateBucket, now: number, maxPerSec: number): boolean {
  if (now - bucket.windowStart >= 1000) {
    bucket.windowStart = now;
    bucket.count = 0;
  }
  bucket.count += 1;
  return bucket.count <= maxPerSec;
}

export interface StarlightServerMetrics {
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
}

export interface StarlightServerHandle {
  wss: WebSocketServer;
  getRoomsSummary: () => StarlightRoomSummary[];
  getMetrics: () => StarlightServerMetrics;
  dispose: () => void;
}

export function attachStarlightServer(app: Express): StarlightServerHandle {
  const rooms = new Map<string, StarlightRoomRecord>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  // Live telemetry counters
  let msgWindowStart = Date.now();
  let msgWindowCount = 0;
  let lastMsgsPerSec = 0;
  let rejectedMsgs = 0;
  let avgTickMs = 0;
  let avgAiDecisionMs = 0;
  let avgSnapshotBytes = 0;
  let lastCpuUsage = process.cpuUsage();
  let lastCpuWallMs = Date.now();
  let lastCpuPercent = 0;

  function getOrCreateRoom(roomId: string, aiDifficulty: AiDifficulty = 'elite'): StarlightRoomRecord | null {
    let rec = rooms.get(roomId);
    if (!rec) {
      if (rooms.size >= MAX_ROOMS) return null;
      rec = {
        sim: new StarlightWarSim({ roomId, aiDifficulty }),
        sockets: new Map(),
        hostPlayerId: null,
        emptySince: null,
        broadcastCounter: 0,
        lastSnapshotBytes: 0,
      };
      rooms.set(roomId, rec);
    }
    rec.emptySince = null;
    return rec;
  }

  function getRoomsSummary(): StarlightRoomSummary[] {
    const list: StarlightRoomSummary[] = [];
    rooms.forEach((rec, roomId) => {
      const snap = rec.sim.getSnapshot();
      list.push({
        roomId,
        players: rec.sockets.size,
        maxPlayers: MAX_ROOM_PLAYERS,
        aiDifficulty: snap.aiDifficulty,
        blueEnergy: snap.factions.blue.bankedEnergy,
        redEnergy: snap.factions.red.bankedEnergy,
        timeRemaining: snap.timeRemaining,
        winner: snap.winner,
      });
    });
    if (!list.some((r) => r.roomId === 'starlight-alpha')) {
      list.unshift({
        roomId: 'starlight-alpha',
        players: 0,
        maxPlayers: MAX_ROOM_PLAYERS,
        aiDifficulty: 'elite',
        blueEnergy: 0,
        redEnergy: 0,
        timeRemaining: 480,
        winner: null,
      });
    }
    return list;
  }

  function getMetrics(): StarlightServerMetrics {
    let players = 0;
    rooms.forEach((r) => {
      players += r.sockets.size;
    });
    const mem = process.memoryUsage();
    return {
      rooms: rooms.size,
      players,
      msgsPerSec: lastMsgsPerSec,
      rejectedMsgs,
      avgTickMs: Number(avgTickMs.toFixed(3)),
      avgAiDecisionMs: Number(avgAiDecisionMs.toFixed(3)),
      avgSnapshotBytes: Math.round(avgSnapshotBytes),
      rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      cpuPercent: Number(lastCpuPercent.toFixed(1)),
    };
  }

  app.get('/api/starlight/rooms', (_req, res) => {
    res.json({
      rooms: getRoomsSummary(),
      serverRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    });
  });

  app.get('/api/starlight/metrics', (_req, res) => {
    res.json(getMetrics());
  });

  function sendJson(ws: WebSocket, msg: StarlightServerMessage): void {
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_WS_BUFFERED) {
      ws.send(JSON.stringify(msg));
    }
  }

  function detachMeta(meta: StarlightSocketMeta): void {
    if (!meta.roomId || !meta.playerId) return;
    const rec = rooms.get(meta.roomId);
    if (rec) {
      const existing = rec.sockets.get(meta.playerId);
      if (existing && existing.ws === meta.ws) {
        rec.sockets.delete(meta.playerId);
        rec.sim.disconnectPlayer(meta.playerId);
        if (rec.hostPlayerId === meta.playerId) {
          const nextHost = rec.sockets.keys().next().value ?? null;
          rec.hostPlayerId = nextHost;
        }
      }
      if (rec.sockets.size === 0) {
        rec.emptySince = Date.now();
      }
    }
    meta.roomId = null;
    meta.playerId = null;
  }

  function checkRateLimits(meta: StarlightSocketMeta, msgType: string, now: number): boolean {
    if (!consumeRateLimit(meta.globalBucket, now, GLOBAL_MSG_PER_SEC)) {
      rejectedMsgs += 1;
      return false;
    }
    const perTypeLimit = TYPE_RATE_LIMITS[msgType] ?? 6;
    let bucket = meta.typeBuckets.get(msgType);
    if (!bucket) {
      bucket = { windowStart: now, count: 0 };
      meta.typeBuckets.set(msgType, bucket);
    }
    if (!consumeRateLimit(bucket, now, perTypeLimit)) {
      rejectedMsgs += 1;
      return false;
    }
    return true;
  }

  wss.on('connection', (ws) => {
    const nowInit = Date.now();
    const meta: StarlightSocketMeta = {
      ws,
      roomId: null,
      playerId: null,
      sessionToken: null,
      lastSeenAt: nowInit,
      malformedStrikes: 0,
      droppedSnapshots: 0,
      globalBucket: { windowStart: nowInit, count: 0 },
      typeBuckets: new Map(),
    };

    ws.on('message', (raw) => {
      const now = Date.now();
      meta.lastSeenAt = now;

      if (now - msgWindowStart >= 1000) {
        lastMsgsPerSec = msgWindowCount;
        msgWindowCount = 0;
        msgWindowStart = now;
      }
      msgWindowCount += 1;

      const byteLen = Buffer.isBuffer(raw)
        ? raw.length
        : Array.isArray(raw)
          ? raw.reduce((s, b) => s + b.length, 0)
          : Buffer.byteLength(String(raw), 'utf8');
      if (byteLen > MAX_WS_PAYLOAD_BYTES) {
        rejectedMsgs += 1;
        meta.malformedStrikes += 3;
        if (meta.malformedStrikes >= 15) ws.close(1009, 'payload_too_large');
        return;
      }

      let rawObj: Record<string, unknown>;
      try {
        const parsed = JSON.parse(String(raw));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('invalid_json');
        }
        rawObj = parsed as Record<string, unknown>;
      } catch {
        rejectedMsgs += 1;
        meta.malformedStrikes += 1;
        if (meta.malformedStrikes >= 15) ws.close(1003, 'malformed_messages');
        return;
      }

      if (typeof rawObj.type !== 'string') {
        rejectedMsgs += 1;
        return;
      }
      if (!checkRateLimits(meta, rawObj.type, now)) {
        sendJson(ws, { type: 'action_result', ok: false, action: rawObj.type, reason: 'rate_limited' });
        return;
      }

      // Explicitly reject legacy untrusted client-authority messages (anti-cheat P0)
      if (
        rawObj.type === 'state' ||
        rawObj.type === 'damage_entity' ||
        rawObj.type === 'report_kill' ||
        rawObj.type === 'bot_presence'
      ) {
        rejectedMsgs += 1;
        sendJson(ws, {
          type: 'action_result',
          ok: false,
          action: rawObj.type,
          reason: 'rejected_untrusted_client_authority',
        });
        return;
      }

      const msg = rawObj as unknown as StarlightClientMessage;

      if (msg.type === 'heartbeat') {
        sendJson(ws, { type: 'pong', ts: finiteNum(msg.ts, now), serverTime: now });
        return;
      }

      if (msg.type === 'join') {
        const roomId = cleanRoomId(msg.roomId);
        const name = cleanText(msg.name, '星际卫士', 16);
        const sessionToken = cleanSessionToken(msg.sessionToken);
        if (!sessionToken) {
          rejectedMsgs += 1;
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'invalid_session_token' });
          return;
        }
        const team: StarlightTeam = msg.team === 'red' ? 'red' : 'blue';
        const unitId: StarlightUnitId = VALID_UNITS.has(msg.unitId) ? msg.unitId : 'aegis-mk1';
        const moduleId: MechaModuleId =
          msg.moduleId && VALID_MODULES.has(msg.moduleId) ? msg.moduleId : 'thermal_sink';
        const aiDifficulty: AiDifficulty =
          msg.aiDifficulty && VALID_DIFFICULTIES.has(msg.aiDifficulty) ? msg.aiDifficulty : 'elite';

        if (meta.roomId && meta.roomId !== roomId) {
          detachMeta(meta);
        }

        const rec = getOrCreateRoom(roomId, aiDifficulty);
        if (!rec) {
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'server_rooms_full' });
          return;
        }

        // Prevent hijacking an actively connected sessionToken from another open socket
        if (rec.sim.isTokenConnected(sessionToken) && meta.sessionToken !== sessionToken) {
          rejectedMsgs += 1;
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'session_in_use' });
          return;
        }

        const isExisting = rec.sockets.has(meta.playerId ?? '');
        if (rec.sockets.size >= MAX_ROOM_PLAYERS && !isExisting) {
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'room_full' });
          return;
        }

        if ((isExisting && meta.sessionToken !== sessionToken) || !rec.sim.canJoinTeam(team, sessionToken)) {
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'team_full' });
          return;
        }
        const { player, reconnected } = rec.sim.joinOrReconnect({
          sessionToken,
          name,
          team,
          unitId,
          moduleId,
        });
        meta.roomId = roomId;
        meta.playerId = player.id;
        meta.sessionToken = sessionToken;
        rec.sockets.set(player.id, meta);
        if (!rec.hostPlayerId) rec.hostPlayerId = player.id;

        sendJson(ws, {
          type: 'welcome',
          playerId: player.id,
          sessionToken,
          roomId,
          reconnected,
          isHost: rec.hostPlayerId === player.id,
          snapshot: rec.sim.getSnapshotForTeam(player.team),
        });
        return;
      }

      if (!meta.roomId || !meta.playerId) return;
      const rec = rooms.get(meta.roomId);
      if (!rec) return;

      switch (msg.type) {
        case 'input': {
          rec.sim.applyPlayerInput(meta.playerId, {
            seq: finiteNum(msg.seq, 0),
            dt: finiteNum(msg.dt, 0.05),
            moveX: finiteNum(msg.moveX, 0),
            moveY: finiteNum(msg.moveY, 0),
            moveZ: finiteNum(msg.moveZ, 0),
            yaw: finiteNum(msg.yaw, 0),
            pitch: finiteNum(msg.pitch, 0),
            boost: Boolean(msg.boost),
            fire: Boolean(msg.fire),
            vent: Boolean(msg.vent),
          });
          break;
        }
        case 'fire_shot': {
          if (!msg.aimDir || typeof msg.aimDir !== 'object' || typeof msg.weaponId !== 'string') {
            rejectedMsgs += 1;
            return;
          }
          const receipt = rec.sim.processFireShot(meta.playerId, {
            shotSeq: finiteNum(msg.shotSeq, 0),
            weaponId: msg.weaponId.slice(0, 32),
            inputSeq: finiteNum(msg.inputSeq, 0),
            aimDir: {
              x: finiteNum(msg.aimDir.x, 0),
              y: finiteNum(msg.aimDir.y, 0),
              z: finiteNum(msg.aimDir.z, -1),
            },
            targetHintId: typeof msg.targetHintId === 'string' ? msg.targetHintId.slice(0, 48) : undefined,
            targetHintKind: msg.targetHintKind,
          });
          if (receipt.reason) rejectedMsgs += 1;
          sendJson(ws, { type: 'hit_confirm', receipt });
          break;
        }
        case 'select_unit': {
          if (!VALID_UNITS.has(msg.unitId)) return;
          const modId = msg.moduleId && VALID_MODULES.has(msg.moduleId) ? msg.moduleId : undefined;
          const res = rec.sim.selectUnit(meta.playerId, msg.unitId, modId);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'select_unit', reason: res.reason });
          break;
        }
        case 'select_module': {
          if (!VALID_MODULES.has(msg.moduleId)) return;
          const res = rec.sim.selectModule(meta.playerId, msg.moduleId);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'select_module', reason: res.reason });
          break;
        }
        case 'transform': {
          const targetForm: StarlightForm = msg.targetForm === 'ship' ? 'ship' : 'mecha';
          const res = rec.sim.requestTransform(meta.playerId, targetForm);
          if (!res.ok) {
            sendJson(ws, { type: 'action_result', ok: false, action: 'transform', reason: res.reason });
          }
          break;
        }
        case 'reload': {
          const res = rec.sim.requestReload(meta.playerId);
          if (!res.ok && res.reason !== 'ammo_full' && res.reason !== 'reloading') {
            sendJson(ws, { type: 'action_result', ok: false, action: 'reload', reason: res.reason });
          }
          break;
        }
        case 'repair_entity': {
          if ((msg.targetKind !== 'station' && msg.targetKind !== 'shuttle') || typeof msg.targetId !== 'string') {
            rejectedMsgs += 1;
            return;
          }
          // Server ignores any client-supplied amount and computes repair authoritatively
          const res = rec.sim.applyRepair(meta.playerId, msg.targetKind, msg.targetId.slice(0, 48));
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'repair_entity', reason: res.reason });
          break;
        }
        case 'gate':
        case 'recall': {
          const res = rec.sim.travel(meta.playerId, msg.type);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: msg.type, reason: res.reason });
          break;
        }
        case 'use_skill': {
          // Server ignores any client-supplied position and uses authoritative player.position
          const res = rec.sim.activatePlayerSkill(meta.playerId);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'use_skill', reason: res.reason });
          break;
        }
        case 'faction_upgrade': {
          if (!VALID_UPGRADES.has(msg.upgradeId)) return;
          const res = rec.sim.activateFactionUpgrade(meta.playerId, msg.upgradeId);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'faction_upgrade', reason: res.reason });
          break;
        }
        case 'ping': {
          if (!VALID_PINGS.has(msg.kind) || !msg.position || typeof msg.position !== 'object') {
            rejectedMsgs += 1;
            return;
          }
          const res = rec.sim.sendPing(meta.playerId, msg.kind, {
            x: finiteNum(msg.position.x, NaN),
            y: finiteNum(msg.position.y, NaN),
            z: finiteNum(msg.position.z, NaN),
          });
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'ping', reason: res.reason });
          break;
        }
        case 'request_reset': {
          // Protect multiplayer matches from mid-match grief resets:
          // Allowed only when match ended, sole player in room, or room host within first 15s
          const canReset =
            rec.sim.winner !== null ||
            rec.sockets.size <= 1 ||
            (rec.hostPlayerId === meta.playerId && rec.sim.matchTime <= 15);
          if (!canReset) {
            rejectedMsgs += 1;
            sendJson(ws, { type: 'action_result', ok: false, action: 'request_reset', reason: 'reset_forbidden_mid_match' });
            return;
          }
          rec.sim.resetMatch();
          const resetBase = rec.sim.getSnapshot();
          const resetTeamPayloads: Partial<Record<StarlightTeam, string>> = {};
          rec.sockets.forEach((s, pid) => {
            if (s.ws.readyState !== WebSocket.OPEN || s.ws.bufferedAmount >= MAX_WS_BUFFERED) return;
            const team: StarlightTeam = resetBase.players.find((pl) => pl.id === pid)?.team ?? 'blue';
            let teamPayload = resetTeamPayloads[team];
            if (!teamPayload) {
              teamPayload = JSON.stringify({
                type: 'snapshot',
                snapshot: {
                  ...resetBase,
                  recentLogs: resetBase.recentLogs
                    .filter((entry) => entry.scope === 'all' || entry.scope === team)
                    .slice(0, 12),
                },
              } satisfies StarlightServerMessage);
              resetTeamPayloads[team] = teamPayload;
            }
            s.ws.send(teamPayload);
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      detachMeta(meta);
    });

    ws.on('error', () => {
      detachMeta(meta);
    });
  });

  // Authoritative 30Hz simulation tick & 30Hz snapshot broadcast for ultra-smooth combat sync
  const SERVER_TICK_MS = 33;
  const SERVER_STEP_DT = 1 / 30;
  const tickInterval = setInterval(() => {
    const now = Date.now();
    if (now - lastCpuWallMs >= 1000) {
      const diff = process.cpuUsage(lastCpuUsage);
      const elapsedMicros = (now - lastCpuWallMs) * 1000;
      lastCpuPercent = elapsedMicros > 0 ? ((diff.user + diff.system) / elapsedMicros) * 100 : 0;
      lastCpuUsage = process.cpuUsage();
      lastCpuWallMs = now;
    }

    let tickSum = 0;
    let aiSum = 0;
    let activeRooms = 0;
    let snapBytesSum = 0;
    let snapCount = 0;

    rooms.forEach((rec, roomId) => {
      if (rec.sockets.size === 0) {
        if (rec.emptySince && now - rec.emptySince > EMPTY_ROOM_TTL_MS) {
          rooms.delete(roomId);
        }
        return;
      }

      // Drop dead / silent sockets
      rec.sockets.forEach((meta, pid) => {
        if (meta.ws.readyState !== WebSocket.OPEN || now - meta.lastSeenAt > 35_000) {
          rec.sockets.delete(pid);
          rec.sim.disconnectPlayer(pid);
          if (rec.hostPlayerId === pid) {
            rec.hostPlayerId = rec.sockets.keys().next().value ?? null;
          }
        }
      });
      if (rec.sockets.size === 0) {
        rec.emptySince = now;
        return;
      }

      activeRooms += 1;
      rec.sim.step(SERVER_STEP_DT);
      tickSum += rec.sim.lastStepDurationMs;
      aiSum += rec.sim.lastAiDecisionMs;

      rec.broadcastCounter += 1;
      const playerTeams = new Map<string, StarlightTeam>();
      rec.sim.players.forEach((pl, pid) => {
        playerTeams.set(pid, pl.team);
      });
      const teamPayloads: Partial<Record<StarlightTeam, string>> = {};
      let roomBytes = 0;
      let roomPayloadCount = 0;

      rec.sockets.forEach((meta, pid) => {
        if (meta.ws.readyState !== WebSocket.OPEN) return;
        if (meta.ws.bufferedAmount >= MAX_WS_BUFFERED) {
          meta.droppedSnapshots += 1;
          return;
        }
        const team: StarlightTeam = playerTeams.get(pid) ?? 'blue';
        let teamPayload = teamPayloads[team];
        if (!teamPayload) {
          teamPayload = JSON.stringify({
            type: 'snapshot',
            snapshot: rec.sim.getSnapshotForTeam(team),
          } satisfies StarlightServerMessage);
          teamPayloads[team] = teamPayload;
          roomBytes += Buffer.byteLength(teamPayload, 'utf8');
          roomPayloadCount += 1;
        }
        meta.ws.send(teamPayload);
      });
      if (roomPayloadCount > 0) {
        const avgRoomBytes = roomBytes / roomPayloadCount;
        rec.lastSnapshotBytes = Math.round(avgRoomBytes);
        snapBytesSum += avgRoomBytes;
        snapCount += 1;
      }
    });

    if (activeRooms > 0) {
      avgTickMs = avgTickMs * 0.8 + (tickSum / activeRooms) * 0.2;
      avgAiDecisionMs = avgAiDecisionMs * 0.8 + (aiSum / activeRooms) * 0.2;
    }
    if (snapCount > 0) {
      avgSnapshotBytes = avgSnapshotBytes * 0.75 + (snapBytesSum / snapCount) * 0.25;
    }
  }, SERVER_TICK_MS);

  return {
    wss,
    getRoomsSummary,
    getMetrics,
    dispose: () => {
      clearInterval(tickInterval);
      wss.close();
    },
  };
}
