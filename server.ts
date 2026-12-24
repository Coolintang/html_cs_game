// SKYPORT08
import {field} from './src/game/SkyportMaps.mjs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { COMBAT_PROTOCOL_VERSION, resolveArmorDamage } from './src/shared/combat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
const MAX_WS_BUFFERED_BYTES = 65536;

type MapId = 'dust2' | 'warehouse' | 'mirage';
type GameMode = 'tdm' | 'ffa' | 'extraction';
type TeamId = 'CT' | 'T';

interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  team?: TeamId;
}

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
  lastSeenAt: number;
  lastDeathAt: number;
  roomId: string | null;
  name: string;
  team: TeamId;
  lifeId: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  tactical?: number;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  score: number;
  alive: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  weaponKey: string;
}

interface NukeDropState {
  dropId: string;
  x: number;
  y: number;
  z: number;
  zoneName: string;
  claimedBy: string | null;
  claimedByName: string | null;
}

interface DynamicCrateState {
  id: string;
  x: number;
  y: number;
  z: number;
  tier: 1 | 2 | 3;
  label: string;
}

interface RoomState {
  mapId: MapId;
  gameMode: GameMode;
  botCount: number;
  roomEpoch: number;
  tick: number;
  ctScore: number;
  tScore: number;
  teamWinner: TeamId | null;
  tdmResetTimer?: ReturnType<typeof setTimeout>;
  openedCrates: Set<string>;
  dynamicCrates: DynamicCrateState[];
  nextCrateRespawnAt: number;
  destroyedObstacles: Set<string>;
  activeNukeDrop: NukeDropState | null;
  nextNukeDropAt: number;
  processedShots: Map<string, number>;
  raidStartedAt: number;
  players: Map<string, ServerPlayer>;
}

const VALID_MAPS = new Set<MapId>(['dust2', 'warehouse', 'mirage']);
const TDM_WIN_TARGET = 30;
const EXTRACTION_RAID_SEC = 240;
const EXTRACTION_STORM_DELAY_SEC = 45;
const EXTRACTION_STORM_MIN_RADIUS = 15;

const ITEM_COSTS: Record<string, number> = {
  glock: 200,
  deagle: 300,
  mp9: 400,
  nova: 450,
  p90: 550,
  m4a1s: 600,
  ak47: 700,
  negev: 850,
  awp: 1000,
  armor: 250,
  smoke: 150,
  flash: 150,
  molotov: 200,
  frag: 200,
};

const WEAPON_MAX_DMG: Record<string, { body: number; head: number; label: string }> = {
  usps: { body: 32, head: 95, label: 'USP-S' },
  glock: { body: 28, head: 86, label: 'Glock-18' },
  deagle: { body: 60, head: 132, label: 'Desert Eagle' },
  mp9: { body: 28, head: 82, label: 'MP9' },
  nova: { body: 165, head: 240, label: 'Nova' },
  p90: { body: 30, head: 84, label: 'P90' },
  m4a1s: { body: 36, head: 104, label: 'M4A1-S' },
  ak47: { body: 40, head: 120, label: 'AK-47' },
  negev: { body: 34, head: 92, label: 'Negev' },
  awp: { body: 125, head: 280, label: 'AWP' },
  laser_cannon: { body: 360, head: 500, label: '核能激光炮' },
  knife: { body: 155, head: 185, label: 'M9 Bayonet' },
  molotov: { body: 22, head: 22, label: '燃烧弹' },
  frag: { body: 112, head: 112, label: '破片手雷' },
};

let nukeDropSeq = 1;
let dynamicCrateSeq = 1;
const NUKE_ZONE_NAMES = ['中央交火区', 'A区补给枢纽', 'B区高地要塞', '西翼风道口', '东翼广场', '核心抢夺点'];

function getRoomStormRadius(room: RoomState, now = Date.now()): number {
  const maxR = Number(field(room.mapId).storm) || 56;
  const elapsed = Math.max(0, (now - room.raidStartedAt) / 1000);
  if (elapsed <= EXTRACTION_STORM_DELAY_SEC) return maxR;
  const span = Math.max(1, EXTRACTION_RAID_SEC - EXTRACTION_STORM_DELAY_SEC);
  const frac = Math.max(0, Math.min(1, (elapsed - EXTRACTION_STORM_DELAY_SEC) / span));
  return maxR + (EXTRACTION_STORM_MIN_RADIUS - maxR) * frac;
}

function createReplenishCrates(room: RoomState, safeRadius: number, count: number): DynamicCrateState[] {
  const m = field(room.mapId);
  const bpCrates: Array<{ id: string; x: number; y: number; z: number; tier: 1 | 2 | 3; label: string }> =
    m.extraction?.crates ?? [];
  const occupied: Array<{ x: number; z: number }> = [];
  for (const c of bpCrates) {
    if (!room.openedCrates.has(c.id)) occupied.push({ x: c.x, z: c.z });
  }
  for (const c of room.dynamicCrates) {
    occupied.push({ x: c.x, z: c.z });
  }

  const isFree = (x: number, z: number) =>
    occupied.every((o) => Math.hypot(o.x - x, o.z - z) >= 4.2);

  const candidates: Array<{ x: number; y: number; z: number; tier?: 1 | 2 | 3; label?: string }> = [];
  // Prefer previously opened blueprint spots that remain inside the safe zone
  for (const c of bpCrates) {
    if (room.openedCrates.has(c.id) && Math.hypot(c.x, c.z) <= safeRadius) {
      candidates.push({ x: c.x, y: c.y, z: c.z, tier: c.tier, label: c.label });
    }
  }
  // Also add interior goals/sites/radial spots inside the safe zone
  for (const [gx, gz] of [...(m.sites ?? []), ...(m.goals ?? [])]) {
    if (Math.hypot(gx, gz) <= safeRadius) {
      candidates.push({ x: gx, y: 0, z: gz });
    }
  }
  for (let i = 0; i < 10; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.min(safeRadius * 0.82, 3.5 + Math.random() * Math.max(2, safeRadius * 0.75));
    candidates.push({
      x: Math.round(Math.cos(ang) * rad * 10) / 10,
      y: 0,
      z: Math.round(Math.sin(ang) * rad * 10) / 10,
    });
  }

  // Shuffle candidates
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const out: DynamicCrateState[] = [];
  for (const cand of candidates) {
    if (out.length >= count) break;
    if (!isFree(cand.x, cand.z)) continue;
    const roll = Math.random();
    const tier: 1 | 2 | 3 = cand.tier ?? (roll < 0.22 ? 3 : roll < 0.6 ? 2 : 1);
    const label =
      cand.label ??
      (tier === 3 ? '空投黄金军备箱' : tier === 2 ? '安全区战术补给箱' : '空降战地物资箱');
    const created: DynamicCrateState = {
      id: `refill-${Date.now()}-${dynamicCrateSeq++}`,
      x: clampNum(cand.x, -m.limitX + 2, m.limitX - 2, 0),
      y: Math.max(0, cand.y),
      z: clampNum(cand.z, -m.limitZ + 2, m.limitZ - 2, 0),
      tier,
      label,
    };
    out.push(created);
    occupied.push({ x: created.x, z: created.z });
  }
  return out;
}

function createRandomNukeDrop(mapId: MapId): NukeDropState {
  const m = field(mapId);
  const candidates: Array<[number, number]> = [...(m.sites ?? []), ...(m.goals ?? [])];
  const idx = Math.floor(Math.random() * Math.max(1, candidates.length));
  const [x, z] = candidates[idx] ?? [0, 0];
  const zoneName = NUKE_ZONE_NAMES[idx % NUKE_ZONE_NAMES.length];
  return {
    dropId: `nuke-${Date.now()}-${nukeDropSeq++}`,
    x,
    y: 0,
    z,
    zoneName,
    claimedBy: null,
    claimedByName: null,
  };
}

const rooms = new Map<string, RoomState>();
const connectedPlayers = new Map<string, ServerPlayer>();
let nextPlayerSeq = 1;

function cleanupEmptyRoom(roomId: string): boolean {
  const room = rooms.get(roomId);
  if (!room) return false;
  room.players.forEach((p, pid) => {
    if (p.ws.readyState !== WebSocket.OPEN) {
      room.players.delete(pid);
      if (p.roomId === roomId) p.roomId = null;
    }
  });
  if (room.players.size > 0) return false;
  if (room.tdmResetTimer) {
    clearTimeout(room.tdmResetTimer);
    room.tdmResetTimer = undefined;
  }
  room.openedCrates.clear();
  room.dynamicCrates = [];
  room.destroyedObstacles.clear();
  room.processedShots.clear();
  room.activeNukeDrop = null;
  rooms.delete(roomId);
  return true;
}

function broadcastLobbyStats() {
  const payload = JSON.stringify({
    type: 'lobbyStats',
    stats: getLobbyStats(),
  });
  connectedPlayers.forEach((p) => {
    if (p.roomId === null && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  });
}

function normalizeMapId(raw: unknown): MapId {
  if (typeof raw === 'string' && VALID_MAPS.has(raw as MapId)) {
    return raw as MapId;
  }
  return 'dust2';
}

function normalizeGameMode(raw: unknown): GameMode {
  if (raw === 'extraction') return 'extraction';
  if (raw === 'ffa') return 'ffa';
  return 'tdm';
}

function getOrCreateRoom(
  roomId: string,
  preferredMap: MapId,
  preferredMode: GameMode,
  preferredBotCount?: number
): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    const defaultBots = preferredMode === 'extraction' ? 4 : 3;
    const initialBots =
      typeof preferredBotCount === 'number' && Number.isFinite(preferredBotCount)
        ? Math.max(0, Math.min(12, Math.round(preferredBotCount)))
        : defaultBots;
    room = {
      mapId: preferredMap,
      gameMode: preferredMode,
      botCount: initialBots,
      roomEpoch: 1,
      tick: 0,
      ctScore: 0,
      tScore: 0,
      teamWinner: null,
      openedCrates: new Set<string>(),
      dynamicCrates: [],
      nextCrateRespawnAt: Date.now() + 15000,
      destroyedObstacles: new Set<string>(),
      activeNukeDrop: null,
      nextNukeDropAt: Date.now() + 18000 + Math.floor(Math.random() * 14000),
      processedShots: new Map<string, number>(),
      raidStartedAt: Date.now(),
      players: new Map<string, ServerPlayer>(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

function pickSpawn(room?: RoomState, team?: TeamId): SpawnPoint {
  const m = field(room?.mapId ?? 'dust2');
  const SPAWN_POINTS: SpawnPoint[] = m.spawns;
  let pool: SpawnPoint[] =
    room && room.gameMode === 'tdm' && team
      ? SPAWN_POINTS.filter((sp) => sp.team === team)
      : SPAWN_POINTS;

  // In Extraction mode, strictly spawn inside the current safe storm circle!
  if (room && room.gameMode === 'extraction') {
    const safeR = Math.max(5.5, getRoomStormRadius(room) - 4.5);
    const insideSpawns = pool.filter((sp) => Math.hypot(sp.x, sp.z) <= safeR);
    if (insideSpawns.length > 0) {
      pool = insideSpawns;
    } else {
      const safePts: SpawnPoint[] = [];
      for (const [gx, gz] of [...(m.sites ?? []), ...(m.goals ?? [])]) {
        if (Math.hypot(gx, gz) <= safeR) {
          safePts.push({ x: gx, y: 0, z: gz, yaw: Math.atan2(-gx, -gz), team: team ?? 'CT' });
        }
      }
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
        const r = safeR * (0.25 + (i % 3) * 0.22);
        const sx = Math.cos(ang) * r;
        const sz = Math.sin(ang) * r;
        safePts.push({ x: sx, y: 0, z: sz, yaw: Math.atan2(-sx, -sz), team: team ?? 'CT' });
      }
      pool = safePts;
    }
  }

  if (!room || room.players.size === 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  let best = pool[0];
  let bestMinDist = -1;
  for (const sp of pool) {
    let minDist = Infinity;
    room.players.forEach((p) => {
      if (!p.alive) return;
      const dx = p.x - sp.x;
      const dz = p.z - sp.z;
      const d = dx * dx + dz * dz;
      if (d < minDist) minDist = d;
    });
    const jitter = Math.random() * 40;
    if (minDist + jitter > bestMinDist) {
      bestMinDist = minDist + jitter;
      best = sp;
    }
  }
  return best;
}

function countRoomTeams(room: RoomState, excludeId?: string): { ctCount: number; tCount: number } {
  let ctCount = 0;
  let tCount = 0;
  room.players.forEach((p) => {
    if (p.id === excludeId) return;
    if (p.team === 'CT') ctCount++;
    else tCount++;
  });
  return { ctCount, tCount };
}

function getLobbyStats() {
  let total = 0;
  const list: Array<{
    roomId: string;
    mapId: MapId;
    gameMode: GameMode;
    botCount: number;
    ctCount: number;
    tCount: number;
    count: number;
    max: number;
  }> = [];
  rooms.forEach((room, roomId) => {
    if (room.players.size > 0) {
      total += room.players.size;
      const { ctCount, tCount } = countRoomTeams(room);
      list.push({
        roomId,
        mapId: room.mapId,
        gameMode: room.gameMode,
        botCount: room.botCount,
        ctCount,
        tCount,
        count: room.players.size,
        max: 16,
      });
    }
  });
  if (!list.some((r) => r.roomId === 'dust2-public')) {
    list.unshift({
      roomId: 'dust2-public',
      mapId: 'dust2',
      gameMode: 'tdm',
      botCount: 3,
      ctCount: 0,
      tCount: 0,
      count: 0,
      max: 16,
    });
  }
  return { total, list };
}

function broadcastRoom(roomId: string, msg: object, excludeId?: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  const raw = JSON.stringify(msg);
  room.players.forEach((p) => {
    if (p.id !== excludeId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(raw);
    }
  });
}

function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function checkTdmRoundWin(roomId: string, room: RoomState) {
  if (room.gameMode !== 'tdm' || room.teamWinner) return;
  if (room.ctScore >= TDM_WIN_TARGET) {
    room.teamWinner = 'CT';
  } else if (room.tScore >= TDM_WIN_TARGET) {
    room.teamWinner = 'T';
  }
  if (room.teamWinner) {
    broadcastRoom(roomId, {
      type: 'teamWin',
      winner: room.teamWinner,
      ctScore: room.ctScore,
      tScore: room.tScore,
    });
    if (room.tdmResetTimer) {
      clearTimeout(room.tdmResetTimer);
    }
    room.tdmResetTimer = setTimeout(() => {
      const r = rooms.get(roomId);
      if (!r) return;
      r.tdmResetTimer = undefined;
      r.ctScore = 0;
      r.tScore = 0;
      r.teamWinner = null;
    }, 5000);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/rooms', (_req, res) => {
    res.json(getLobbyStats());
  });

  const server = http.createServer(app);

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (IS_PROD) {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const id = `p-${nextPlayerSeq++}`;
    const sp = pickSpawn();

    const player: ServerPlayer = {
      id,
      ws,
      isAlive: true,
      lastSeenAt: Date.now(),
      lastDeathAt: 0,
      roomId: null,
      name: `Operator_${id.split('-')[1]}`,
      team: nextPlayerSeq % 2 === 0 ? 'CT' : 'T',
      lifeId: 1,
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      crouching: false,
      hp: 100,
      armor: 0,
      hasHelmet: false,
      score: 0,
      alive: true,
      kills: 0,
      deaths: 0,
      headshots: 0,
      weaponKey: 'usps',
    };
    connectedPlayers.set(id, player);

    ws.on('pong', () => {
      player.isAlive = true;
      player.lastSeenAt = Date.now();
    });

    ws.send(
      JSON.stringify({
        type: 'welcome',
        id,
        team: player.team,
        spawn: sp,
        stats: getLobbyStats(),
      })
    );

    const leaveCurrentRoom = () => {
      const prevRoomId = player.roomId;
      if (!prevRoomId) return;
      player.roomId = null;
      const room = rooms.get(prevRoomId);
      if (room) {
        room.players.delete(player.id);
        cleanupEmptyRoom(prevRoomId);
      }
      broadcastLobbyStats();
    };

    ws.on('message', (raw) => {
      player.isAlive = true;
      player.lastSeenAt = Date.now();
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'leave') {
        leaveCurrentRoom();
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'left',
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'pong',
              t: typeof msg.t === 'number' ? msg.t : Date.now(),
              serverTime: Date.now(),
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (msg.type === 'join') {
        const targetRoom = sanitizeText(msg.roomId, 'dust2-public', 24).toLowerCase();
        const cleanName = sanitizeText(msg.name, player.name, 16);
        const requestedMap = normalizeMapId(msg.mapId);
        const requestedMode = normalizeGameMode(msg.gameMode);
        const preferredTeam = msg.team === 'CT' || msg.team === 'T' ? (msg.team as TeamId) : 'auto';
        const hasRequestedBotCount = typeof msg.botCount === 'number' && Number.isFinite(msg.botCount);
        const requestedBotCount = hasRequestedBotCount
          ? Math.max(0, Math.min(12, Math.round(msg.botCount as number)))
          : undefined;
        player.name = cleanName;

        const room = getOrCreateRoom(targetRoom, requestedMap, requestedMode, requestedBotCount);
        if (player.roomId !== targetRoom && room.players.size >= 16) {
          ws.send(
            JSON.stringify({
              type: 'error',
              message: '房间已满 (16/16)，请更换房间号。',
            })
          );
          return;
        }

        const changedMap08 = room.mapId !== requestedMap && room.players.size===1 && room.players.has(player.id);
        // Only room creator (empty room or sole occupant) configures map, game mode, and AI bot count.
        // Subsequent joiners inherit the room's authoritative settings (so clearing AI persists for all joiners!).
        if (room.players.size === 0 || (room.players.size === 1 && room.players.has(player.id))) {
          if (room.mapId !== requestedMap || room.gameMode !== requestedMode) {
            room.openedCrates.clear();
            room.dynamicCrates = [];
            room.destroyedObstacles.clear();
            room.activeNukeDrop = null;
            room.nextCrateRespawnAt = Date.now() + 15000;
            room.raidStartedAt = Date.now();
            room.roomEpoch += 1;
          }
          room.mapId = requestedMap;
          room.gameMode = requestedMode;
          if (requestedBotCount !== undefined) {
            room.botCount = requestedBotCount;
          }
        }

        const { ctCount, tCount } = countRoomTeams(room, player.id);
        let chosenTeam: TeamId;
        if (preferredTeam === 'CT' || preferredTeam === 'T') {
          chosenTeam = preferredTeam;
        } else {
          chosenTeam = ctCount <= tCount ? 'CT' : 'T';
        }

        const switchingRoom = player.roomId !== targetRoom;
        const switchingTeam = player.team !== chosenTeam;

        if (switchingRoom) {
          leaveCurrentRoom();
          player.roomId = targetRoom;
          room.players.set(player.id, player);
        }

        player.team = chosenTeam;

        if (switchingRoom || switchingTeam || changedMap08) {
          const respawnPt = pickSpawn(room, player.team);
          player.x = respawnPt.x;
          player.y = respawnPt.y;
          player.z = respawnPt.z;
          player.yaw = respawnPt.yaw;
          player.tactical=0; player.hp = 100;
          player.alive = true;
          player.lifeId += 1;
        }

        const raidElapsed = Math.floor((Date.now() - room.raidStartedAt) / 1000);
        const raidTimeLeft = Math.max(0, EXTRACTION_RAID_SEC - raidElapsed);

        ws.send(
          JSON.stringify({
            type: 'joined',
            protocolVersion: COMBAT_PROTOCOL_VERSION,
            roomEpoch: room.roomEpoch,
            lifeId: player.lifeId,
            roomId: targetRoom,
            mapId: room.mapId,
            gameMode: room.gameMode,
            botCount: room.botCount,
            team: player.team,
            score: player.score,
            ctScore: room.ctScore,
            tScore: room.tScore,
            teamWinner: room.teamWinner,
            openedCrates: Array.from(room.openedCrates),
            dynamicCrates: room.dynamicCrates,
            destroyedObstacles: Array.from(room.destroyedObstacles),
            activeNukeDrop: room.activeNukeDrop,
            raidTimeLeft,
            spawn: { x: player.x, y: player.y, z: player.z, yaw: player.yaw },
            stats: getLobbyStats(),
          })
        );
        broadcastLobbyStats();
        return;
      }

      if (!player.roomId) return;

      const bounds08 = field(rooms.get(player.roomId)?.mapId ?? 'dust2');
      if (msg.type === 'state') {
        if (!player.alive) return;
        player.x = clampNum(msg.x, -bounds08.limitX, bounds08.limitX, player.x);
        player.y = clampNum(msg.y, 0, 18, player.y);
        player.z = clampNum(msg.z, -bounds08.limitZ, bounds08.limitZ, player.z);
        player.yaw = clampNum(msg.yaw, -100, 100, player.yaw);
        player.pitch = clampNum(msg.pitch, -1.6, 1.6, 0);
        player.crouching = Boolean(msg.crouching);
        player.tactical = Math.round(clampNum(msg.m, 0, 600, 0));
        if (typeof msg.weaponKey === 'string' && msg.weaponKey in WEAPON_MAX_DMG) {
          player.weaponKey = msg.weaponKey;
        }
      } else if (msg.type === 'buy') {
        const itemId = typeof msg.itemId === 'string' ? msg.itemId : '';
        const cost = ITEM_COSTS[itemId];
        if (!cost || !player.alive) return;
        if (player.score <= 0 || player.score < cost) {
          ws.send(
            JSON.stringify({
              type: 'buyResult',
              ok: false,
              itemId,
              score: player.score,
              reason: player.score <= 0 ? '无得分或负得分，无法购买装备' : '积分不足',
            })
          );
          return;
        }
        player.score -= cost;
        if (itemId === 'armor') {
          player.armor = 100;
          player.hasHelmet = true;
        }
        ws.send(
          JSON.stringify({
            type: 'buyResult',
            ok: true,
            itemId,
            score: player.score,
            armor: player.armor,
            hasHelmet: player.hasHelmet,
          })
        );
      } else if (msg.type === 'setBots') {
        const room = rooms.get(player.roomId);
        if (!room) return;
        const nextCount = Math.max(0, Math.min(12, Math.round(clampNum(msg.count, 0, 12, room.botCount))));
        room.botCount = nextCount;
        broadcastRoom(player.roomId, {
          type: 'roomBots',
          botCount: room.botCount,
        });
      } else if (msg.type === 'botScore') {
        const room = rooms.get(player.roomId);
        // Reject stray local bot score if room AI has been cleared to 0
        if (room && room.botCount <= 0) return;
        const delta = clampNum(msg.delta, -200, 400, 0);
        player.score = clampNum(player.score + delta, -5000, 99999, player.score);
        if (delta > 0) {
          player.kills += 1;
          if (msg.isHead) player.headshots += 1;
          if (room && room.gameMode === 'tdm' && !room.teamWinner) {
            if (player.team === 'CT') room.ctScore += 1;
            else room.tScore += 1;
            checkTdmRoundWin(player.roomId, room);
          }
        } else if (delta < 0) {
          player.deaths += 1;
          player.armor = 0;
          player.hasHelmet = false;
          if (room && room.gameMode === 'tdm' && !room.teamWinner) {
            if (player.team === 'CT') room.tScore += 1;
            else room.ctScore += 1;
            checkTdmRoundWin(player.roomId, room);
          }
        }
      } else if (msg.type === 'lootCrate') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive) return;
        const crateId = sanitizeText(msg.crateId, '', 48);
        if (!crateId || room.openedCrates.has(crateId)) return;
        room.openedCrates.add(crateId);
        room.dynamicCrates = room.dynamicCrates.filter((c) => c.id !== crateId);
        const bonusScore = clampNum(msg.scoreBonus, 0, 1500, 0);
        if (bonusScore > 0) {
          player.score = clampNum(player.score + Math.round(bonusScore), -5000, 999999, player.score);
        }
        broadcastRoom(player.roomId, {
          type: 'crateOpened',
          crateId,
          openerId: player.id,
          openerName: player.name,
        });
      } else if (msg.type === 'claimNuke') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive) return;
        const dropId = sanitizeText(msg.dropId, '', 48);
        if (!room.activeNukeDrop || room.activeNukeDrop.claimedBy || room.activeNukeDrop.dropId !== dropId) {
          return;
        }
        room.activeNukeDrop.claimedBy = player.id;
        room.activeNukeDrop.claimedByName = player.name;
        room.nextNukeDropAt = Date.now() + 75000 + Math.floor(Math.random() * 25000);
        broadcastRoom(player.roomId, {
          type: 'nukeClaimed',
          dropId,
          claimerId: player.id,
          claimerName: player.name,
          zoneName: room.activeNukeDrop.zoneName,
        });
      } else if (msg.type === 'laserBeam') {
        const room = rooms.get(player.roomId);
        // Allow same-tick trade-kill shots within 500ms so obstacle destruction stays synced across all players
        if (!room || (!player.alive && Date.now() - player.lastDeathAt > 500)) return;
        if (!Array.isArray(msg.from) || !Array.isArray(msg.to)) return;
        const rawIds: unknown[] = Array.isArray(msg.destroyedIds) ? msg.destroyedIds : [];
        const destroyedIds: string[] = [];
        for (const item of rawIds) {
          if (typeof item === 'string' && /^obs-\d{1,4}$/.test(item) && destroyedIds.length < 64) {
            room.destroyedObstacles.add(item);
            destroyedIds.push(item);
          }
        }
        broadcastRoom(
          player.roomId,
          {
            type: 'laserBeam',
            shooterId: player.id,
            from: [
              clampNum(msg.from[0], -bounds08.limitX - 2, bounds08.limitX + 2),
              clampNum(msg.from[1], -5, 28),
              clampNum(msg.from[2], -bounds08.limitZ - 2, bounds08.limitZ + 2),
            ],
            to: [
              clampNum(msg.to[0], -280, 280),
              clampNum(msg.to[1], -20, 90),
              clampNum(msg.to[2], -280, 280),
            ],
            destroyedIds,
            allDestroyedObstacles: Array.from(room.destroyedObstacles),
          },
          player.id
        );
      } else if (msg.type === 'extractSuccess') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction' || !player.alive) return;
        const payout = clampNum(msg.payout, 0, 12000, 0);
        player.score = clampNum(player.score + payout, -5000, 999999, player.score);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'extracted',
              score: player.score,
              payout,
            })
          );
        }
      } else if (msg.type === 'resetRaid') {
        const room = rooms.get(player.roomId);
        if (!room || room.gameMode !== 'extraction') return;
        // Allow fresh crate replenishment when raid timer has expired or room has 1 player
        const elapsed = Math.floor((Date.now() - room.raidStartedAt) / 1000);
        if (room.players.size <= 1 || elapsed >= EXTRACTION_RAID_SEC - 5) {
          room.openedCrates.clear();
          room.dynamicCrates = [];
          room.nextCrateRespawnAt = Date.now() + 15000;
          room.destroyedObstacles.clear();
          room.activeNukeDrop = null;
          room.raidStartedAt = Date.now();
          room.nextNukeDropAt = Date.now() + 18000 + Math.floor(Math.random() * 14000);
          broadcastRoom(player.roomId, {
            type: 'raidReset',
            raidTimeLeft: EXTRACTION_RAID_SEC,
          });
        }
      } else if (msg.type === 'shoot') {
        if (!player.alive) return;
        if (!Array.isArray(msg.from) || !Array.isArray(msg.to)) return;
        broadcastRoom(
          player.roomId,
          {
            type: 'shoot',
            shooterId: player.id,
            shotId: typeof msg.shotId === 'string' ? msg.shotId.slice(0, 32) : undefined,
            seed: typeof msg.seed === 'number' ? msg.seed >>> 0 : undefined,
            from: [
              clampNum(msg.from[0], -bounds08.limitX-2, bounds08.limitX+2),
              clampNum(msg.from[1], -5, 28),
              clampNum(msg.from[2], -bounds08.limitZ-2, bounds08.limitZ+2),
            ],
            to: [
              clampNum(msg.to[0], -220, 220),
              clampNum(msg.to[1], -20, 90),
              clampNum(msg.to[2], -220, 220),
            ],
            weaponKey: typeof msg.weaponKey === 'string' ? msg.weaponKey : 'usps',
          },
          player.id
        );
      } else if (msg.type === 'grenade') {
        if (!player.alive) return;
        const gType =
          msg.grenadeType === 'smoke' ||
          msg.grenadeType === 'flash' ||
          msg.grenadeType === 'molotov' ||
          msg.grenadeType === 'frag'
            ? msg.grenadeType
            : 'smoke';
        if (!Array.isArray(msg.origin) || !Array.isArray(msg.vel)) return;
        broadcastRoom(
          player.roomId,
          {
            type: 'grenade',
            throwerId: player.id,
            throwerName: player.name,
            grenadeType: gType,
            origin: [
              clampNum(msg.origin[0], -bounds08.limitX-2, bounds08.limitX+2),
              clampNum(msg.origin[1], 0, 20),
              clampNum(msg.origin[2], -bounds08.limitZ-2, bounds08.limitZ+2),
            ],
            vel: [
              clampNum(msg.vel[0], -45, 45),
              clampNum(msg.vel[1], -30, 35),
              clampNum(msg.vel[2], -45, 45),
            ],
          },
          player.id
        );
      } else if (msg.type === 'hit') {
        const room = rooms.get(player.roomId);
        if (!room || !player.alive) return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const shotId = typeof msg.shotId === 'string' ? msg.shotId.slice(0, 40) : '';
        const target = room.players.get(targetId);

        const rejectReceipt = (reason: string) => {
          if (shotId && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'fireResult',
                shotId,
                accepted: false,
                reason,
                targetId,
              })
            );
          }
        };

        if (!target || !target.alive) {
          rejectReceipt('target_dead');
          return;
        }
        if (target.id === player.id && msg.weaponKey !== 'molotov' && msg.weaponKey !== 'frag') {
          rejectReceipt('self_hit');
          return;
        }
        // Reject stale hit packets intended for a previous life before respawn
        if (typeof msg.targetLifeId === 'number' && msg.targetLifeId !== target.lifeId) {
          rejectReceipt('stale_life');
          return;
        }
        // Disable friendly fire in Team Deathmatch mode
        if (room.gameMode === 'tdm' && target.id !== player.id && target.team === player.team) {
          rejectReceipt('friendly_fire');
          return;
        }

        // Deduplicate by (shooterId, shotId, targetId) so duplicate packets never double-damage
        if (shotId) {
          const dedupKey = `${player.id}:${shotId}:${target.id}`;
          const nowMs = Date.now();
          if (room.processedShots.has(dedupKey)) {
            rejectReceipt('duplicate');
            return;
          }
          room.processedShots.set(dedupKey, nowMs);
          if (room.processedShots.size > 400) {
            for (const [k, ts] of room.processedShots) {
              if (nowMs - ts > 10000) room.processedShots.delete(k);
            }
          }
        }

        const wKey =
          typeof msg.weaponKey === 'string' && msg.weaponKey in WEAPON_MAX_DMG
            ? msg.weaponKey
            : 'usps';
        const spec = WEAPON_MAX_DMG[wKey];

        // Support split bodyDmg / headDmg (fixes Nova mixed-pellet inflation!) with legacy dmg fallback
        let bodyDmg = 0;
        let headDmg = 0;
        const noHead = wKey === 'molotov' || wKey === 'frag';
        if (typeof msg.bodyDmg === 'number' || typeof msg.headDmg === 'number') {
          bodyDmg = clampNum(msg.bodyDmg ?? 0, 0, spec.body, 0);
          headDmg = noHead ? 0 : clampNum(msg.headDmg ?? 0, 0, spec.head, 0);
          // Clamp total combined damage for multi-pellet weapons (Nova max 8 pellets)
          if (bodyDmg + headDmg > spec.head) {
            const scale = spec.head / Math.max(1, bodyDmg + headDmg);
            bodyDmg = Math.round(bodyDmg * scale);
            headDmg = Math.round(headDmg * scale);
          }
        } else {
          const isHeadLegacy = Boolean(msg.isHead) && !noHead;
          const rawLegacy = clampNum(msg.dmg, 1, isHeadLegacy ? spec.head : spec.body, 25);
          if (isHeadLegacy) headDmg = rawLegacy;
          else bodyDmg = rawLegacy;
        }

        if (bodyDmg + headDmg <= 0) {
          rejectReceipt('zero_dmg');
          return;
        }

        const isHead = headDmg > 0;
        const settled = resolveArmorDamage({
          weaponKey: wKey,
          bodyDmg,
          headDmg,
          armor: target.armor,
          hasHelmet: target.hasHelmet,
        });

        target.armor = settled.armorAfter;
        target.hasHelmet = settled.hasHelmetAfter;
        const hpBefore = target.hp;
        target.hp = Math.max(0, target.hp - settled.appliedHp);
        const killed = target.hp <= 0;

        // Send authoritative damage update to victim
        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'damage',
              shotId: shotId || undefined,
              hp: target.hp,
              armor: target.armor,
              appliedHp: settled.appliedHp,
              armorAbsorbed: settled.armorAbsorbed,
              attackerId: player.id,
              attackerName: player.name,
              isHead,
              burning: wKey === 'molotov',
            })
          );
        }

        // Send authoritative fireResult receipt to shooter so HUD damage numbers match server 100%!
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'fireResult',
              shotId: shotId || undefined,
              accepted: true,
              targetId: target.id,
              targetLifeId: target.lifeId,
              appliedHp: settled.appliedHp,
              actualHpLost: hpBefore - target.hp,
              armorAbsorbed: settled.armorAbsorbed,
              isHead,
              killed,
              remainingHp: target.hp,
              serverTick: room.tick,
            })
          );
        }

        if (killed) {
          target.alive = false;
          target.lastDeathAt = Date.now();
          target.deaths += 1;
          target.armor = 0;
          target.hasHelmet = false;
          target.score = clampNum(target.score - 200, -5000, 99999, target.score);

          if (target.id !== player.id) {
            player.kills += 1;
            if (isHead) player.headshots += 1;
            const reward = 300 + (isHead ? 100 : 0);
            player.score = clampNum(player.score + reward, -5000, 99999, player.score);

            if (room.gameMode === 'tdm' && !room.teamWinner) {
              if (player.team === 'CT') room.ctScore += 1;
              else room.tScore += 1;
              checkTdmRoundWin(player.roomId, room);
            }
          }

          broadcastRoom(player.roomId, {
            type: 'kill',
            shotId: shotId || undefined,
            killerId: player.id,
            killerName: player.name,
            killerTeam: player.team,
            killerScore: player.score,
            victimId: target.id,
            victimName: target.name,
            victimTeam: target.team,
            victimScore: target.score,
            weapon: spec.label,
            isHead,
          });

          const currentRoomId = player.roomId;
          setTimeout(() => {
            const activeRoom = rooms.get(currentRoomId);
            if (!activeRoom || !activeRoom.players.has(target.id)) return;
            const pt = pickSpawn(activeRoom, target.team);
            target.x = pt.x;
            target.y = pt.y;
            target.z = pt.z;
            target.yaw = pt.yaw;
            target.tactical=0; target.hp = 100;
            target.armor = 0;
            target.hasHelmet = false;
            target.alive = true;
            target.lifeId += 1;
            if (target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'respawn',
                  lifeId: target.lifeId,
                  spawn: pt,
                  score: target.score,
                })
              );
            }
          }, 3000);
        }
      }
    });

    ws.on('error', () => {
      connectedPlayers.delete(player.id);
      leaveCurrentRoom();
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });

    ws.on('close', () => {
      connectedPlayers.delete(player.id);
      leaveCurrentRoom();
    });
  });

  // 10s WebSocket heartbeat & stale-socket sweeper so dropped/backgrounded clients never keep empty rooms alive
  setInterval(() => {
    const now = Date.now();
    let changed = false;
    connectedPlayers.forEach((p, pid) => {
      if (p.ws.readyState !== WebSocket.OPEN || !p.isAlive || now - p.lastSeenAt > 25000) {
        connectedPlayers.delete(pid);
        const rid = p.roomId;
        p.roomId = null;
        if (rid) {
          const room = rooms.get(rid);
          if (room) {
            room.players.delete(pid);
            cleanupEmptyRoom(rid);
            changed = true;
          }
        }
        try {
          p.ws.terminate();
        } catch {
          // ignore
        }
        return;
      }
      p.isAlive = false;
      try {
        p.ws.ping();
      } catch {
        // ignore
      }
    });
    rooms.forEach((_room, rid) => {
      if (cleanupEmptyRoom(rid)) changed = true;
    });
    if (changed) broadcastLobbyStats();
  }, 10000);

  // 25Hz lightweight authoritative room snapshot with WS backpressure guard (keeps CPU & RSS low on 2c2g ECS)
  setInterval(() => {
    const serverTime = Date.now();
    let lobbyDirty = false;
    rooms.forEach((room, roomId) => {
      if (cleanupEmptyRoom(roomId)) {
        lobbyDirty = true;
        return;
      }
      room.tick += 1;
      const players: Array<Record<string, unknown>> = [];
      room.players.forEach((p) => {
        players.push({
          id: p.id,
          name: p.name,
          team: p.team,
          lifeId: p.lifeId,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          z: Math.round(p.z * 100) / 100,
          yaw: Math.round(p.yaw * 1000) / 1000,
          pitch: Math.round(p.pitch * 1000) / 1000,
          crouching: p.crouching,
          ...(p.alive && p.tactical ? {m:p.tactical} : {}),
          hp: p.hp,
          armor: p.armor,
          hasHelmet: p.hasHelmet,
          score: p.score,
          alive: p.alive,
          kills: p.kills,
          deaths: p.deaths,
          headshots: p.headshots,
          weaponKey: p.weaponKey,
        });
      });
      if (room.gameMode === 'extraction') {
        const elapsed = Math.floor((serverTime - room.raidStartedAt) / 1000);
        if (elapsed >= EXTRACTION_RAID_SEC) {
          room.openedCrates.clear();
          room.dynamicCrates = [];
          room.nextCrateRespawnAt = serverTime + 15000;
          room.destroyedObstacles.clear();
          room.activeNukeDrop = null;
          room.raidStartedAt = serverTime;
          room.nextNukeDropAt = serverTime + 18000 + Math.floor(Math.random() * 14000);
          const resetPayload = JSON.stringify({
            type: 'raidReset',
            raidTimeLeft: EXTRACTION_RAID_SEC,
          });
          room.players.forEach((p) => {
            if (p.ws.readyState === WebSocket.OPEN) p.ws.send(resetPayload);
          });
        } else {
          if (
            serverTime >= room.nextNukeDropAt &&
            (!room.activeNukeDrop || room.activeNukeDrop.claimedBy) &&
            EXTRACTION_RAID_SEC - elapsed > 20
          ) {
            room.activeNukeDrop = createRandomNukeDrop(room.mapId);
            room.nextNukeDropAt = serverTime + 95000;
            const dropPayload = JSON.stringify({
              type: 'nukeDrop',
              drop: room.activeNukeDrop,
            });
            room.players.forEach((p) => {
              if (p.ws.readyState === WebSocket.OPEN) p.ws.send(dropPayload);
            });
          }

          // Periodic supply crate replenishment inside the current safe storm circle
          if (serverTime >= room.nextCrateRespawnAt && EXTRACTION_RAID_SEC - elapsed > 12) {
            room.nextCrateRespawnAt = serverTime + 15000;
            const safeR = Math.max(8, getRoomStormRadius(room, serverTime) - 4.5);
            const bpCrates: Array<{ id: string; x: number; z: number }> =
              field(room.mapId).extraction?.crates ?? [];
            let safeUnopened = 0;
            for (const c of bpCrates) {
              if (!room.openedCrates.has(c.id) && Math.hypot(c.x, c.z) <= safeR) safeUnopened++;
            }
            for (const c of room.dynamicCrates) {
              if (Math.hypot(c.x, c.z) <= safeR) safeUnopened++;
            }
            if (safeUnopened < 6 && room.dynamicCrates.length < 14) {
              const need = Math.min(2, 6 - safeUnopened);
              const fresh = createReplenishCrates(room, safeR, need);
              if (fresh.length > 0) {
                room.dynamicCrates.push(...fresh);
                const cratePayload = JSON.stringify({
                  type: 'cratesSpawned',
                  crates: fresh,
                });
                room.players.forEach((p) => {
                  if (p.ws.readyState === WebSocket.OPEN) p.ws.send(cratePayload);
                });
              }
            }
          }
        }
      }
      const raidTimeLeft =
        room.gameMode === 'extraction'
          ? Math.max(0, EXTRACTION_RAID_SEC - Math.floor((serverTime - room.raidStartedAt) / 1000))
          : 0;
      const payload = JSON.stringify({
        type: 'snapshot',
        tick: room.tick,
        serverTime,
        mapId: room.mapId,
        gameMode: room.gameMode,
        botCount: room.botCount,
        ctScore: room.ctScore,
        tScore: room.tScore,
        teamWinner: room.teamWinner,
        raidTimeLeft,
        openedCrates: room.gameMode === 'extraction' ? Array.from(room.openedCrates) : undefined,
        destroyedObstacles:
          room.gameMode === 'extraction' || room.destroyedObstacles.size > 0
            ? Array.from(room.destroyedObstacles)
            : undefined,
        activeNukeDrop: room.gameMode === 'extraction' ? room.activeNukeDrop : undefined,
        players,
      });
      room.players.forEach((p) => {
        // Skip non-critical snapshot if socket send buffer is backed up (>64KB)
        if (p.ws.readyState === WebSocket.OPEN && p.ws.bufferedAmount < MAX_WS_BUFFERED_BYTES) {
          p.ws.send(payload);
        }
      });
    });
    if (lobbyDirty) broadcastLobbyStats();
  }, 40);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CS:WEB 4K server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CS:WEB 4K server:', err);
  process.exit(1);
});
