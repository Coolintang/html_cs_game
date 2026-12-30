import {
  STARLIGHT_MATCH_DEFAULTS,
  type BatteryNet,
  type RemotePlayerNet,
  type ResourceStationNet,
  type StarlightTeam,
  type Vec3Net,
} from '../starlightProtocol.ts';
import {
  BLUE_CARRIER_POS,
  RED_CARRIER_POS,
  buildConvoyRoute,
  type InternalPlayer,
  type StarlightSimContext,
} from './simConfig.ts';
import { dist3 } from './simMath.ts';

export const homeOf = (team: StarlightTeam) => (team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS);
export const FRONTIER = {
  squad: 5,
  berth: 72,
  handoff: 2,
  recall: 45,
  deploy: 75,
  gateLife: 30,
  transit: 15,
  exclusion: 330,
  range: 185,
};

export function deliveryZone(p: Pick<RemotePlayerNet, 'team' | 'position'>, stations: ResourceStationNet[]) {
  const home = homeOf(p.team);
  let best = { label: '母港', position: home, distance: dist3(p.position, home), radius: FRONTIER.berth };
  for (const s of stations) {
    if (s.owner !== p.team || s.contested || s.state === 'capturing' || s.hp < s.maxHp * 0.45) continue;
    const distance = dist3(p.position, s.position);
    if (distance < best.distance)
      best = { label: s.id + ' 站', position: s.position, distance, radius: s.captureRadius };
  }
  return { ...best, inside: best.distance <= best.radius };
}

export function dropCargo(ctx: StarlightSimContext, p: InternalPlayer) {
  if (!p.cargo) return;
  const { id, sourceTeam, energyValue } = p.cargo;
  p.cargo = undefined;
  const ttl = STARLIGHT_MATCH_DEFAULTS.crateTtlSec;
  ctx.crates.push({
    id,
    sourceTeam,
    energyValue,
    position: { ...p.position },
    ttl,
    maxTtl: ttl,
    claimingTeam: null,
    claimProgress: 0,
    recovered: false,
  });
  ctx.pushBroadcast('CARGO_LOST', p.name + ' 遗落货箱，立即回收！', 'warning', 'gold', 'all', p.position);
}

// Meshes and collision volumes share the same world-space plans.
export const SITES: Omit<BatteryNet, 'hp' | 'maxHp' | 'fireAt' | 'restoreAt'>[] = [];
export const DOCKS: { team: StarlightTeam; position: Vec3Net; width: number; height: number; depth: number }[] = [];
export const BEACONS: Vec3Net[] = [];
for (const team of ['blue', 'red'] as const) {
  const sign = team === 'blue' ? 1 : -1;
  const pos = (x: number, y: number, z: number) => ({ x, y: y + homeOf(team).y, z: homeOf(team).z + z * sign });
  for (const side of [-1, 1]) {
    SITES.push({ id: team + '-wing-' + side, team, position: pos(side * 175, 24, -125) });
    for (const [x, y, z, width, height, depth] of [
      [99, -31, 26, 112, 13, 118],
      [104, -44, 42, 80, 14, 76],
      [133, 1, 59, 23, 54, 32],
      [133, 42, 60, 13, 28, 16],
      [75, -14, 49, 26, 21, 55],
      [166, -27, 47, 22, 9, 76],
      [111, 17, 128, 32, 110, 22],
      [91, 85, 128, 36, 29, 21],
      [55, 106, 128, 36, 23, 20],
    ])
      DOCKS.push({ team, position: pos(side * x, y, z), width, height, depth });
  }
  DOCKS.push(
    { team, position: pos(0, -35, 66), width: 102, height: 15, depth: 56 },
    { team, position: pos(0, 117, 128), width: 74, height: 18, depth: 23 },
  );
  SITES.push({ id: team + '-keel', team, position: pos(0, -88, -190) });
  for (const station of ['A', 'B', 'C'] as const) {
    const route = buildConvoyRoute(station, team);
    if (station !== 'B') {
      const a = route[1],
        b = route[2];
      SITES.push({
        id: team + '-patrol-' + station,
        team,
        position: {
          x: (a.x + b.x) / 2 + Math.sign(a.x) * 96,
          y: (a.y + b.y) / 2 + 45,
          z: (a.z + b.z) / 2,
        },
      });
    }
    for (const wp of route.slice(1, 3)) {
      BEACONS.push({ x: wp.x + Math.sign(wp.x) * 64, y: wp.y - 33, z: wp.z });
    }
  }
}
