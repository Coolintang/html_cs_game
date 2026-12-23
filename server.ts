import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

interface ServerPlayer {
  id: string;
  ws: WebSocket;
  roomId: string | null;
  name: string;
  team: 'CT' | 'T';
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  hp: number;
  armor: number;
  alive: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  weapon: number;
}

const SPAWN_POINTS: SpawnPoint[] = [
  { x: 0, y: 0, z: 36, yaw: 0 },
  { x: 0, y: 0, z: -36, yaw: Math.PI },
  { x: -33, y: 0, z: 30, yaw: -0.6 },
  { x: 33, y: 0, z: -30, yaw: Math.PI - 0.6 },
  { x: -33, y: 0, z: -30, yaw: Math.PI + 0.6 },
  { x: 33, y: 0, z: 30, yaw: 0.6 },
  { x: -20, y: 0, z: 35, yaw: -0.2 },
  { x: 20, y: 0, z: -35, yaw: Math.PI - 0.2 },
];

const rooms = new Map<string, Map<string, ServerPlayer>>();
let nextPlayerSeq = 1;

function getOrCreateRoom(roomId: string): Map<string, ServerPlayer> {
  let room = rooms.get(roomId);
  if (!room) {
    room = new Map<string, ServerPlayer>();
    rooms.set(roomId, room);
  }
  return room;
}

function pickSpawn(room?: Map<string, ServerPlayer>): SpawnPoint {
  if (!room || room.size === 0) {
    return SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
  }
  // Prefer spawn point farthest from living opponents
  let best = SPAWN_POINTS[0];
  let bestMinDist = -1;
  for (const sp of SPAWN_POINTS) {
    let minDist = Infinity;
    room.forEach((p) => {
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

function getLobbyStats() {
  let total = 0;
  const list: Array<{ roomId: string; count: number; max: number }> = [];
  rooms.forEach((map, roomId) => {
    if (map.size > 0) {
      total += map.size;
      list.push({ roomId, count: map.size, max: 16 });
    }
  });
  if (!list.some((r) => r.roomId === 'dust2-public')) {
    list.unshift({ roomId: 'dust2-public', count: 0, max: 16 });
  }
  return { total, list };
}

function broadcastRoom(roomId: string, msg: object, excludeId?: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  const raw = JSON.stringify(msg);
  room.forEach((p) => {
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
      roomId: null,
      name: `Operator_${id.split('-')[1]}`,
      team: nextPlayerSeq % 2 === 0 ? 'CT' : 'T',
      x: sp.x,
      y: sp.y,
      z: sp.z,
      yaw: sp.yaw,
      pitch: 0,
      crouching: false,
      hp: 100,
      armor: 100,
      alive: true,
      kills: 0,
      deaths: 0,
      headshots: 0,
      weapon: 1,
    };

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
      if (!player.roomId) return;
      const room = rooms.get(player.roomId);
      if (room) {
        room.delete(player.id);
        if (room.size === 0) {
          rooms.delete(player.roomId);
        }
      }
      player.roomId = null;
    };

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'pong',
              t: typeof msg.t === 'number' ? msg.t : Date.now(),
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (msg.type === 'join') {
        const targetRoom = sanitizeText(msg.roomId, 'dust2-public', 24).toLowerCase();
        const cleanName = sanitizeText(msg.name, player.name, 16);
        player.name = cleanName;

        const existingRoom = getOrCreateRoom(targetRoom);
        if (player.roomId !== targetRoom && existingRoom.size >= 16) {
          ws.send(
            JSON.stringify({
              type: 'error',
              message: 'Room is full (16/16). Try another room ID.',
            })
          );
          return;
        }

        if (player.roomId !== targetRoom) {
          leaveCurrentRoom();
          player.roomId = targetRoom;
          // Auto-balance team
          let ctCount = 0;
          let tCount = 0;
          existingRoom.forEach((p) => {
            if (p.team === 'CT') ctCount++;
            else tCount++;
          });
          player.team = ctCount <= tCount ? 'CT' : 'T';
          existingRoom.set(player.id, player);

          const respawnPt = pickSpawn(existingRoom);
          player.x = respawnPt.x;
          player.y = respawnPt.y;
          player.z = respawnPt.z;
          player.yaw = respawnPt.yaw;
          player.hp = 100;
          player.armor = 100;
          player.alive = true;

          ws.send(
            JSON.stringify({
              type: 'joined',
              roomId: targetRoom,
              team: player.team,
              spawn: respawnPt,
              stats: getLobbyStats(),
            })
          );
        } else {
          ws.send(
            JSON.stringify({
              type: 'joined',
              roomId: targetRoom,
              team: player.team,
              spawn: { x: player.x, y: player.y, z: player.z, yaw: player.yaw },
              stats: getLobbyStats(),
            })
          );
        }
        return;
      }

      if (!player.roomId) return;

      if (msg.type === 'state') {
        if (!player.alive) return;
        player.x = clampNum(msg.x, -46, 46, player.x);
        player.y = clampNum(msg.y, 0, 12, player.y);
        player.z = clampNum(msg.z, -46, 46, player.z);
        player.yaw = clampNum(msg.yaw, -100, 100, player.yaw);
        player.pitch = clampNum(msg.pitch, -1.6, 1.6, 0);
        player.crouching = Boolean(msg.crouching);
        player.weapon = clampNum(msg.weapon, 1, 3, 1);
      } else if (msg.type === 'shoot') {
        if (!player.alive) return;
        if (!Array.isArray(msg.from) || !Array.isArray(msg.to)) return;
        broadcastRoom(
          player.roomId,
          {
            type: 'shoot',
            shooterId: player.id,
            from: [
              clampNum(msg.from[0], -60, 60),
              clampNum(msg.from[1], -5, 25),
              clampNum(msg.from[2], -60, 60),
            ],
            to: [
              clampNum(msg.to[0], -180, 180),
              clampNum(msg.to[1], -20, 80),
              clampNum(msg.to[2], -180, 180),
            ],
            weaponType:
              msg.weaponType === 'pistol' || msg.weaponType === 'knife'
                ? msg.weaponType
                : 'rifle',
          },
          player.id
        );
      } else if (msg.type === 'hit') {
        const room = rooms.get(player.roomId);
        if (!room || !player.alive) return;
        const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
        const target = room.get(targetId);
        if (!target || !target.alive || target.id === player.id) return;

        const weaponId = clampNum(msg.weaponId, 1, 3, 1);
        const isHead = Boolean(msg.isHead);
        const maxAllowed =
          weaponId === 2 ? (isHead ? 125 : 58) : weaponId === 3 ? (isHead ? 105 : 60) : isHead ? 108 : 38;
        const rawDmg = clampNum(msg.dmg, 1, maxAllowed, 30);

        // Armor absorbs 20% of body damage
        let appliedHpDmg = rawDmg;
        if (!isHead && target.armor > 0) {
          const absorbed = Math.round(rawDmg * 0.22);
          target.armor = Math.max(0, target.armor - absorbed);
          appliedHpDmg = Math.max(1, rawDmg - Math.round(absorbed * 0.6));
        }

        target.hp = Math.max(0, target.hp - appliedHpDmg);

        if (target.ws.readyState === WebSocket.OPEN) {
          target.ws.send(
            JSON.stringify({
              type: 'damage',
              hp: target.hp,
              armor: target.armor,
              attackerName: player.name,
              fromX: player.x,
              fromZ: player.z,
              isHead,
            })
          );
        }

        if (target.hp <= 0) {
          target.alive = false;
          target.deaths += 1;
          player.kills += 1;
          if (isHead) player.headshots += 1;

          const weaponLabel =
            weaponId === 1 ? 'AK-47' : weaponId === 2 ? 'Desert Eagle' : 'M9 Bayonet';

          broadcastRoom(player.roomId, {
            type: 'kill',
            killerId: player.id,
            killerName: player.name,
            killerTeam: player.team,
            victimId: target.id,
            victimName: target.name,
            victimTeam: target.team,
            weapon: weaponLabel,
            isHead,
          });

          const currentRoomId = player.roomId;
          setTimeout(() => {
            const activeRoom = rooms.get(currentRoomId);
            if (!activeRoom || !activeRoom.has(target.id)) return;
            const pt = pickSpawn(activeRoom);
            target.x = pt.x;
            target.y = pt.y;
            target.z = pt.z;
            target.yaw = pt.yaw;
            target.hp = 100;
            target.armor = 100;
            target.alive = true;
            if (target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(
                JSON.stringify({
                  type: 'respawn',
                  spawn: pt,
                })
              );
            }
          }, 3000);
        }
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom();
    });
  });

  // 30Hz authoritative state broadcast per active room
  setInterval(() => {
    rooms.forEach((room) => {
      if (room.size === 0) return;
      const players: Array<Record<string, unknown>> = [];
      room.forEach((p) => {
        players.push({
          id: p.id,
          name: p.name,
          team: p.team,
          x: Math.round(p.x * 100) / 100,
          y: Math.round(p.y * 100) / 100,
          z: Math.round(p.z * 100) / 100,
          yaw: Math.round(p.yaw * 1000) / 1000,
          pitch: Math.round(p.pitch * 1000) / 1000,
          crouching: p.crouching,
          hp: p.hp,
          armor: p.armor,
          alive: p.alive,
          kills: p.kills,
          deaths: p.deaths,
          headshots: p.headshots,
          weapon: p.weapon,
        });
      });
      const payload = JSON.stringify({ type: 'snapshot', players });
      room.forEach((p) => {
        if (p.ws.readyState === WebSocket.OPEN) {
          p.ws.send(payload);
        }
      });
    });
  }, 33);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CS:WEB 4K server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CS:WEB 4K server:', err);
  process.exit(1);
});
