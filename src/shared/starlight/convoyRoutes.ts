import type { StarlightTeam, Vec3Net } from '../starlightProtocol.ts';
import { buildConvoyRoute } from './simConfig.ts';
import { getArenaCollisionWorld } from './arenaCollision.ts';
import { INSTALLATIONS } from './installations.ts';
import { dist3 } from './simMath.ts';

type Station = 'A' | 'B' | 'C';
const cache = new Map<string, Vec3Net[][]>();
function mix(a: Vec3Net, b: Vec3Net, t: number): Vec3Net {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

// Test the entire segment, not just waypoints. The two port approaches are
// unchanged and audited against their actual meshes in audit-starlight.
function clear(a: Vec3Net, b: Vec3Net) {
  const world = getArenaCollisionWorld();
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  const outside = (p: Vec3Net, r: number) => {
    const u = ((p.x - a.x) * dx + (p.y - a.y) * dy + (p.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz);
    return dist3(p, mix(a, b, Math.max(0, Math.min(1, u)))) > r + 15;
  };
  return (
    world.asteroidSpheres.every((p) => outside(p, p.r)) &&
    world.spheres.every((p) => outside(p, p.r)) &&
    INSTALLATIONS.every((p) => outside(p, 10))
  );
}

export function convoyChoices(id: Station, team: StarlightTeam) {
  const key = id + team;
  const saved = cache.get(key);
  if (saved) return saved;
  const [start, a, b, dock] = buildConvoyRoute(id, team);
  const exit = mix(start, a, 0.41),
    approach = mix(dock, b, 0.5);
  const midpoint = mix(a, b, 0.5);
  const choices: Vec3Net[][] = [];
  const normalLength = dist3(exit, a) + dist3(a, b) + dist3(b, approach);
  for (const lateral of [-126, -90, -50, 0, 50, 90, 126]) {
    for (const vertical of [-75, -36, 0, 36, 75]) {
      if (!lateral && !vertical) continue;
      const bend = { x: midpoint.x + lateral, y: midpoint.y + vertical, z: midpoint.z };
      if (dist3(exit, bend) + dist3(bend, approach) > normalLength * 1.09) continue;
      if (clear(exit, bend) && clear(bend, approach)) choices.push([start, exit, bend, approach, dock]);
    }
  }
  if (choices.length < 2) throw new Error('Insufficient clear convoy lanes for ' + key);
  cache.set(key, choices);
  return choices;
}

export function routePicker(random: () => number) {
  const last = new Map<string, number>();
  return (id: Station, team: StarlightTeam) => {
    const pool = convoyChoices(id, team);
    const prev = last.get(id + team);
    let index = Math.floor(random() * (pool.length - (prev === undefined ? 0 : 1)));
    if (prev !== undefined && index >= prev) index++;
    last.set(id + team, index);
    return pool[index].map((p) => ({ ...p }));
  };
}
