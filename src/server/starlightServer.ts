import type { Express } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  FactionUpgradeId,
  StarlightClientMessage,
  StarlightForm,
  StarlightRoomSummary,
  StarlightServerMessage,
  StarlightTeam,
  StarlightUnitId,
  TacticalPingKind,
} from '../shared/starlightProtocol.ts';
import { StarlightWarSim } from '../shared/starlightSim.ts';

interface StarlightSocketMeta {
  ws: WebSocket;
  roomId: string | null;
  playerId: string | null;
  sessionToken: string | null;
  lastSeenAt: number;
}

interface StarlightRoomRecord {
  sim: StarlightWarSim;
  sockets: Map<string, StarlightSocketMeta>;
  emptySince: number | null;
  broadcastCounter: number;
}

const VALID_UNITS = new Set<StarlightUnitId>([
  'aegis-mk1',
  'zephyr-rx07',
  'valkyrie-vx42',
  'titan-tn99',
  'solaris-omega',
]);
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

const MAX_WS_BUFFERED = 65536;
const MAX_ROOM_PLAYERS = 16;
const EMPTY_ROOM_TTL_MS = 180_000;

function cleanText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function num(raw: unknown, fallback = 0): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

export interface StarlightServerHandle {
  wss: WebSocketServer;
  getRoomsSummary: () => StarlightRoomSummary[];
  dispose: () => void;
}

export function attachStarlightServer(app: Express): StarlightServerHandle {
  const rooms = new Map<string, StarlightRoomRecord>();
  const wss = new WebSocketServer({ noServer: true });

  function getOrCreateRoom(roomId: string): StarlightRoomRecord {
    let rec = rooms.get(roomId);
    if (!rec) {
      rec = {
        sim: new StarlightWarSim({ roomId }),
        sockets: new Map(),
        emptySince: null,
        broadcastCounter: 0,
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
        blueEnergy: 0,
        redEnergy: 0,
        timeRemaining: 480,
        winner: null,
      });
    }
    return list;
  }

  app.get('/api/starlight/rooms', (_req, res) => {
    res.json({
      rooms: getRoomsSummary(),
      serverRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 10) / 10,
    });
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
      }
      if (rec.sockets.size === 0) {
        rec.emptySince = Date.now();
      }
    }
    meta.roomId = null;
    meta.playerId = null;
  }

  wss.on('connection', (ws) => {
    const meta: StarlightSocketMeta = {
      ws,
      roomId: null,
      playerId: null,
      sessionToken: null,
      lastSeenAt: Date.now(),
    };

    ws.on('message', (raw) => {
      meta.lastSeenAt = Date.now();
      let msg: StarlightClientMessage;
      try {
        msg = JSON.parse(String(raw)) as StarlightClientMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'heartbeat') {
        sendJson(ws, { type: 'pong', ts: num(msg.ts, Date.now()), serverTime: Date.now() });
        return;
      }

      if (msg.type === 'join') {
        const roomId = cleanText(msg.roomId, 'starlight-alpha', 28).toLowerCase();
        const name = cleanText(msg.name, '星际卫士', 16);
        const sessionToken = cleanText(msg.sessionToken, `sl-${Date.now()}-${Math.random()}`, 64);
        const team: StarlightTeam = msg.team === 'red' ? 'red' : 'blue';
        const unitId: StarlightUnitId = VALID_UNITS.has(msg.unitId) ? msg.unitId : 'aegis-mk1';

        if (meta.roomId && meta.roomId !== roomId) {
          detachMeta(meta);
        }

        const rec = getOrCreateRoom(roomId);
        if (rec.sockets.size >= MAX_ROOM_PLAYERS && !meta.playerId) {
          sendJson(ws, { type: 'action_result', ok: false, action: 'join', reason: 'room_full' });
          return;
        }

        const { player, reconnected } = rec.sim.joinOrReconnect({
          sessionToken,
          name,
          team,
          unitId,
        });
        meta.roomId = roomId;
        meta.playerId = player.id;
        meta.sessionToken = sessionToken;
        rec.sockets.set(player.id, meta);

        sendJson(ws, {
          type: 'welcome',
          playerId: player.id,
          sessionToken,
          roomId,
          reconnected,
          snapshot: rec.sim.getSnapshot(),
        });
        return;
      }

      if (!meta.roomId || !meta.playerId) return;
      const rec = rooms.get(meta.roomId);
      if (!rec) return;

      switch (msg.type) {
        case 'state': {
          if (!msg.position || typeof msg.position !== 'object') return;
          const form: StarlightForm = msg.form === 'ship' ? 'ship' : 'mecha';
          rec.sim.updatePlayerState(meta.playerId, {
            position: {
              x: num(msg.position.x),
              y: num(msg.position.y),
              z: num(msg.position.z),
            },
            yaw: num(msg.yaw),
            pitch: num(msg.pitch),
            form,
            boosting: Boolean(msg.boosting),
            firing: Boolean(msg.firing),
            weaponHeat: num(msg.weaponHeat),
            chassisHeat: num(msg.chassisHeat),
            weaponOverheated: Boolean(msg.weaponOverheated),
            chassisOverheated: Boolean(msg.chassisOverheated),
            hp: num(msg.hp, 100),
            shield: num(msg.shield, 0),
            alive: Boolean(msg.alive),
          });
          break;
        }
        case 'select_unit': {
          if (!VALID_UNITS.has(msg.unitId)) return;
          const res = rec.sim.selectUnit(meta.playerId, msg.unitId);
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'select_unit', reason: res.reason });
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
        case 'damage_entity': {
          const allowed =
            msg.targetKind === 'station' ||
            msg.targetKind === 'shuttle' ||
            msg.targetKind === 'player' ||
            msg.targetKind === 'relay' ||
            msg.targetKind === 'event_node';
          if (!allowed || typeof msg.targetId !== 'string') return;
          rec.sim.applyDamage(meta.playerId, msg.targetKind, msg.targetId.slice(0, 48), num(msg.amount));
          break;
        }
        case 'repair_entity': {
          if ((msg.targetKind !== 'station' && msg.targetKind !== 'shuttle') || typeof msg.targetId !== 'string') {
            return;
          }
          rec.sim.applyRepair(meta.playerId, msg.targetKind, msg.targetId.slice(0, 48), num(msg.amount));
          break;
        }
        case 'use_skill': {
          const pos =
            msg.position && typeof msg.position === 'object'
              ? { x: num(msg.position.x), y: num(msg.position.y), z: num(msg.position.z) }
              : undefined;
          const res = rec.sim.activatePlayerSkill(meta.playerId, pos);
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
          if (!VALID_PINGS.has(msg.kind) || !msg.position) return;
          const res = rec.sim.sendPing(meta.playerId, msg.kind, {
            x: num(msg.position.x),
            y: num(msg.position.y),
            z: num(msg.position.z),
          });
          sendJson(ws, { type: 'action_result', ok: res.ok, action: 'ping', reason: res.reason });
          break;
        }
        case 'bot_presence': {
          if (!msg.stations || typeof msg.stations !== 'object') return;
          rec.sim.reportBotStationPresence({
            A: { blue: num(msg.stations.A?.blue), red: num(msg.stations.A?.red) },
            B: { blue: num(msg.stations.B?.blue), red: num(msg.stations.B?.red) },
            C: { blue: num(msg.stations.C?.blue), red: num(msg.stations.C?.red) },
          });
          break;
        }
        case 'report_kill': {
          const kind = msg.victimKind === 'player' ? 'player' : 'bot';
          rec.sim.reportKill(meta.playerId, kind, num(msg.creditReward), num(msg.damageDealt));
          break;
        }
        case 'request_reset': {
          // Allow reset if match already ended or sole occupant
          if (rec.sim.winner !== null || rec.sockets.size <= 1) {
            rec.sim.resetMatch();
            const payload = JSON.stringify({
              type: 'snapshot',
              snapshot: rec.sim.getSnapshot(),
            } satisfies StarlightServerMessage);
            rec.sockets.forEach((s) => {
              if (s.ws.readyState === WebSocket.OPEN) s.ws.send(payload);
            });
          }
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

  // Authoritative 20Hz tick, 10Hz snapshot broadcast (ultra-lightweight for 2C2G)
  const tickInterval = setInterval(() => {
    const now = Date.now();
    rooms.forEach((rec, roomId) => {
      if (rec.sockets.size === 0) {
        if (rec.emptySince && now - rec.emptySince > EMPTY_ROOM_TTL_MS) {
          rooms.delete(roomId);
        }
        return;
      }

      // Drop dead sockets
      rec.sockets.forEach((meta, pid) => {
        if (meta.ws.readyState !== WebSocket.OPEN || now - meta.lastSeenAt > 35_000) {
          rec.sockets.delete(pid);
          rec.sim.disconnectPlayer(pid);
        }
      });
      if (rec.sockets.size === 0) {
        rec.emptySince = now;
        return;
      }

      rec.sim.step(0.05);
      rec.broadcastCounter += 1;
      if (rec.broadcastCounter % 2 === 0) {
        const payload = JSON.stringify({
          type: 'snapshot',
          snapshot: rec.sim.getSnapshot(),
        } satisfies StarlightServerMessage);
        rec.sockets.forEach((meta) => {
          if (meta.ws.readyState === WebSocket.OPEN && meta.ws.bufferedAmount < MAX_WS_BUFFERED) {
            meta.ws.send(payload);
          }
        });
      }
    });
  }, 50);

  return {
    wss,
    getRoomsSummary,
    dispose: () => {
      clearInterval(tickInterval);
      wss.close();
    },
  };
}
