import type { WebSocket } from 'ws';
import { field, callout } from '../game/SkyportMaps.mjs';

export type MapId = 'dust2' | 'warehouse' | 'mirage' | 'berth4';
export type GameMode = 'tdm' | 'ffa' | 'extraction';
export type TeamId = 'CT' | 'T';
export type SquadId = 1 | 2 | 3 | 4;

export const EXTRACTION_SQUAD_SIZE = 4;
export const VALID_MAPS = new Set<MapId>(['dust2', 'warehouse', 'mirage', 'berth4']);
export const TDM_WIN_TARGET = 30;
export const EXTRACTION_RAID_SEC = 240;
export const EXTRACTION_STORM_DELAY_SEC = 45;
export const EXTRACTION_STORM_MIN_RADIUS = 15;
export const MAX_WS_BUFFERED_BYTES = 65536;

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
  team?: TeamId;
}

export interface ServerPlayer {
  id: string;
  ws: WebSocket;
  isAlive: boolean;
  lastSeenAt: number;
  lastDeathAt: number;
  roomId: string | null;
  name: string;
  team: TeamId;
  squadId: SquadId;
  lifeId: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  airborne: boolean;
  tactical?: number;
  hp: number;
  armor: number;
  hasHelmet: boolean;
  score: number;
  pendingScore: number;
  lastExtractAlertAt: number;
  alive: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  weaponKey: string;
}

export interface NukeDropState {
  dropId: string;
  x: number;
  y: number;
  z: number;
  zoneName: string;
  claimedBy: string | null;
  claimedByName: string | null;
}

export interface DynamicCrateState {
  id: string;
  x: number;
  y: number;
  z: number;
  tier: 1 | 2 | 3;
  label: string;
}

export interface ExtractionZoneState {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface RoomState {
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
  extractionZones: ExtractionZoneState[];
  nextExtractRefreshAt: number;
  destroyedObstacles: Set<string>;
  activeNukeDrop: NukeDropState | null;
  nextNukeDropAt: number;
  processedShots: Map<string, number>;
  raidStartedAt: number;
  raidEndedUntil: number;
  players: Map<string, ServerPlayer>;
}

export const ITEM_COSTS: Record<string, number> = {
  glock: 200,
  fiveseven: 250,
  deagle: 300,
  revolver: 350,
  mac10: 350,
  mp9: 400,
  nova: 450,
  xm1014: 520,
  p90: 550,
  famas: 500,
  m4a1s: 600,
  ak47: 700,
  aug: 780,
  ssg08: 650,
  negev: 850,
  awp: 1000,
  scar20: 1150,
  armor: 250,
  smoke: 150,
  flash: 150,
  molotov: 200,
  frag: 200,
};

export const WEAPON_MAX_DMG: Record<string, { body: number; head: number; label: string }> = {
  usps: { body: 32, head: 95, label: 'USP-S' },
  glock: { body: 28, head: 86, label: 'Glock-18' },
  fiveseven: { body: 34, head: 100, label: 'Five-SeveN' },
  deagle: { body: 60, head: 132, label: 'Desert Eagle' },
  revolver: { body: 74, head: 150, label: 'R8 Revolver' },
  mac10: { body: 26, head: 74, label: 'MAC-10' },
  mp9: { body: 28, head: 82, label: 'MP9' },
  nova: { body: 165, head: 240, label: 'Nova' },
  xm1014: { body: 118, head: 198, label: 'XM1014' },
  p90: { body: 30, head: 84, label: 'P90' },
  famas: { body: 33, head: 98, label: 'FAMAS' },
  m4a1s: { body: 36, head: 104, label: 'M4A1-S' },
  ak47: { body: 40, head: 120, label: 'AK-47' },
  aug: { body: 37, head: 110, label: 'AUG A3' },
  negev: { body: 34, head: 92, label: 'Negev' },
  ssg08: { body: 85, head: 210, label: 'SSG 08' },
  awp: { body: 125, head: 280, label: 'AWP' },
  scar20: { body: 68, head: 162, label: 'SCAR-20' },
  laser_cannon: { body: 360, head: 500, label: '核能激光炮' },
  knife: { body: 155, head: 185, label: 'M9 Bayonet' },
  molotov: { body: 22, head: 22, label: '燃烧弹' },
  frag: { body: 112, head: 112, label: '破片手雷' },
};

export const VALID_HELD_ITEMS = new Set<string>([
  ...Object.keys(WEAPON_MAX_DMG),
  'grenade_smoke',
  'grenade_flash',
  'grenade_molotov',
  'grenade_frag',
]);

let nukeDropSeq = 1;
let dynamicCrateSeq = 1;
let extractZoneSeq = 1;
const NUKE_ZONE_NAMES = ['中央交火区', 'A区补给枢纽', 'B区高地要塞', '西翼风道口', '东翼广场', '核心抢夺点'];

export function sanitizeText(raw: unknown, fallback: string, maxLen: number): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[<>&"'`]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

export function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeMapId(raw: unknown): MapId {
  if (typeof raw === 'string' && VALID_MAPS.has(raw as MapId)) {
    return raw as MapId;
  }
  return 'dust2';
}

export function normalizeGameMode(raw: unknown): GameMode {
  if (raw === 'extraction') return 'extraction';
  if (raw === 'ffa') return 'ffa';
  return 'tdm';
}

export function normalizeSquadChoice(raw: unknown): SquadId | 'auto' {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return 'auto';
}

export function getRoomStormRadius(room: RoomState, now = Date.now()): number {
  const maxR = Number(field(room.mapId).storm) || 56;
  const elapsed = Math.max(0, (now - room.raidStartedAt) / 1000);
  if (elapsed <= EXTRACTION_STORM_DELAY_SEC) return maxR;
  const span = Math.max(1, EXTRACTION_RAID_SEC - EXTRACTION_STORM_DELAY_SEC);
  const frac = Math.max(0, Math.min(1, (elapsed - EXTRACTION_STORM_DELAY_SEC) / span));
  return maxR + (EXTRACTION_STORM_MIN_RADIUS - maxR) * frac;
}

export function createReplenishCrates(
  room: RoomState,
  safeRadius: number,
  count: number
): DynamicCrateState[] {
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
  for (const c of bpCrates) {
    if (room.openedCrates.has(c.id) && Math.hypot(c.x, c.z) <= safeRadius) {
      candidates.push({ x: c.x, y: c.y, z: c.z, tier: c.tier, label: c.label });
    }
  }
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

export function createSafeExtractionZones(
  mapId: MapId,
  safeRadius: number,
  count = 2
): ExtractionZoneState[] {
  const m = field(mapId);
  const maxR = Math.max(6, safeRadius - 4.2);
  const blocks: Array<[number, number, number, number, number]> = m.blocks ?? [];
  const isClear = (x: number, z: number) => {
    if (Math.abs(x) > m.limitX - 3.2 || Math.abs(z) > m.limitZ - 3.2) return false;
    for (const [bx, bz, bw, bd] of blocks) {
      if (Math.abs(x - bx) < bw * 0.5 + 2.1 && Math.abs(z - bz) < bd * 0.5 + 2.1) {
        return false;
      }
    }
    return true;
  };

  const candidates: Array<[number, number]> = [];
  for (const [gx, gz] of [...(m.sites ?? []), ...(m.goals ?? []), ...(m.exits ?? [])]) {
    if (Math.hypot(gx, gz) <= maxR && isClear(gx, gz)) {
      candidates.push([gx, gz]);
    }
  }
  for (let i = 0; i < 36; i++) {
    const ang = Math.random() * Math.PI * 2;
    const minRad = Math.min(maxR * 0.35, 5);
    const rad = minRad + Math.random() * Math.max(1.5, maxR - minRad);
    const rx = Math.round(Math.cos(ang) * rad * 10) / 10;
    const rz = Math.round(Math.sin(ang) * rad * 10) / 10;
    if (isClear(rx, rz)) {
      candidates.push([rx, rz]);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const chosen: Array<[number, number]> = [];
  const targetCount = Math.max(1, count);
  const minSep = maxR >= 22 ? 14 : 7.5;
  for (const [cx, cz] of candidates) {
    if (chosen.length >= targetCount) break;
    if (chosen.every(([px, pz]) => Math.hypot(px - cx, pz - cz) >= minSep)) {
      chosen.push([cx, cz]);
    }
  }
  if (chosen.length === 0) {
    let fx = 0;
    let fz = 0;
    for (let r = 0; r <= Math.min(12, maxR); r += 2) {
      let found = false;
      for (let a = 0; a < 8; a++) {
        const tx = Math.round(Math.cos((a / 8) * Math.PI * 2) * r * 10) / 10;
        const tz = Math.round(Math.sin((a / 8) * Math.PI * 2) * r * 10) / 10;
        if (isClear(tx, tz)) {
          fx = tx;
          fz = tz;
          found = true;
          break;
        }
      }
      if (found) break;
    }
    chosen.push([fx, fz]);
  }

  const nameCounts = new Map<string, number>();
  return chosen.map(([x, z]) => {
    const base = `${callout(mapId, x, z)}撤离点`;
    const seen = (nameCounts.get(base) ?? 0) + 1;
    nameCounts.set(base, seen);
    const name = seen > 1 ? `${base}#${seen}` : base;
    return {
      id: `ex-${mapId}-${Date.now()}-${extractZoneSeq++}`,
      name,
      x,
      y: 0,
      z,
      radius: 3.4,
    };
  });
}

export function createRandomNukeDrop(mapId: MapId): NukeDropState {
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

export function pickSpawn(room?: RoomState, team?: TeamId, squadId?: SquadId): SpawnPoint {
  const m = field(room?.mapId ?? 'dust2');
  const SPAWN_POINTS: SpawnPoint[] = m.spawns;
  let pool: SpawnPoint[] =
    room && room.gameMode === 'tdm' && team
      ? SPAWN_POINTS.filter((sp) => sp.team === team)
      : SPAWN_POINTS;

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

    if (squadId) {
      const quadPool = pool.filter((sp) => {
        if (squadId === 1) return sp.x <= 4 && sp.z <= 4;
        if (squadId === 2) return sp.x >= -4 && sp.z <= 4;
        if (squadId === 3) return sp.x <= 4 && sp.z >= -4;
        return sp.x >= -4 && sp.z >= -4;
      });
      if (quadPool.length > 0) {
        pool = quadPool;
      }
    }
  }

  if (!room || room.players.size === 0) {
    return pool[Math.floor(Math.random() * pool.length)];
  }
  let best = pool[0];
  let bestScore = -Infinity;
  for (const sp of pool) {
    let minEnemyDist = Infinity;
    room.players.forEach((p) => {
      if (!p.alive) return;
      if (room.gameMode === 'extraction' && squadId && p.squadId === squadId) return;
      const dx = p.x - sp.x;
      const dz = p.z - sp.z;
      const d = dx * dx + dz * dz;
      if (d < minEnemyDist) minEnemyDist = d;
    });
    const baseDist = Number.isFinite(minEnemyDist) ? minEnemyDist : 400;
    const jitter = Math.random() * 40;
    if (baseDist + jitter > bestScore) {
      bestScore = baseDist + jitter;
      best = sp;
    }
  }
  return best;
}

export function countRoomTeams(room: RoomState, excludeId?: string): { ctCount: number; tCount: number } {
  let ctCount = 0;
  let tCount = 0;
  room.players.forEach((p) => {
    if (p.id === excludeId) return;
    if (p.team === 'CT') ctCount++;
    else tCount++;
  });
  return { ctCount, tCount };
}

export function countRoomSquads(room: RoomState, excludeId?: string): [number, number, number, number] {
  const counts: [number, number, number, number] = [0, 0, 0, 0];
  room.players.forEach((p) => {
    if (p.id === excludeId) return;
    const idx = Math.max(0, Math.min(3, (p.squadId || 1) - 1));
    counts[idx] += 1;
  });
  return counts;
}

export function assignExtractionSquad(
  room: RoomState,
  preferred: SquadId | 'auto',
  excludeId?: string
): SquadId {
  const counts = countRoomSquads(room, excludeId);
  if (preferred !== 'auto' && counts[preferred - 1] < EXTRACTION_SQUAD_SIZE) {
    return preferred;
  }
  let bestSquad: SquadId = 1;
  let bestCount = Infinity;
  for (const s of [1, 2, 3, 4] as const) {
    const c = counts[s - 1];
    if (c < EXTRACTION_SQUAD_SIZE && c < bestCount) {
      bestCount = c;
      bestSquad = s;
    }
  }
  return bestSquad;
}
