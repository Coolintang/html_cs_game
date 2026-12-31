import { SENTRY_SITES, SENTRY_RADIUS } from './installations.ts';
import type { StarlightUnitId, Vec3Net } from '../starlightProtocol.ts';
import { SITES, DOCKS, BEACONS } from './frontier.ts';
import { BLUE_CARRIER_POS, RED_CARRIER_POS, STATION_BLUEPRINTS, buildConvoyRoute } from './simConfig.ts';

export interface SphereSolid {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface AabbSolid {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface OrientedBoxSolid {
  cx: number;
  cy: number;
  cz: number;
  hx: number;
  hy: number;
  hz: number;
  yaw: number;
}

export interface ArenaCollisionWorld {
  boxes: AabbSolid[];
  spheres: SphereSolid[];
  asteroidSpheres: SphereSolid[];
}

export interface DynamicSolidInput {
  shuttles?: ReadonlyArray<{ position: Vec3Net; yaw: number; status?: string }>;
  relays?: ReadonlyArray<{ position: Vec3Net }>;
  activeEvent?: { kind: string; phase: string; position: Vec3Net } | null;
  extraSpheres?: ReadonlyArray<SphereSolid>;
}

// The seed is the original arena stream after star generation. Keep cover independent
// of particle counts and consume transforms before rejecting a rock near a route.
function buildCover() {
  let seed = 901468163;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const routes = STATION_BLUEPRINTS.flatMap(({ id }) => [
    buildConvoyRoute(id, 'blue'), buildConvoyRoute(id, 'red'),
  ]);
  const rocks = [];
  let index = 0;
  for (let i = 0; i < 240; i++) {
    const x = (rand() * 2 - 1) * 1190;
    const y = (rand() * 2 - 1) * 115;
    const z = (rand() * 2 - 1) * 990;
    const scale = 5.4 + rand() * 12.5;
    const pad = scale + 14;
    if (SENTRY_SITES.some(b => Math.hypot(x-b.position.x,y-b.position.y,z-b.position.z) < pad + SENTRY_RADIUS) ||
        SITES.some(b => Math.hypot(x-b.position.x, y-b.position.y, z-b.position.z) < pad + 15) ||
        BEACONS.some(p => Math.hypot(x-p.x, y-p.y, z-p.z) < pad + 10)) continue;
    if ([BLUE_CARRIER_POS, RED_CARRIER_POS].some(p => Math.hypot(x-p.x, y-p.y, z-p.z) < 54 + pad) ||
        STATION_BLUEPRINTS.some(({ position: p, captureRadius }) =>
          Math.hypot(x-p.x, y-p.y, z-p.z) < captureRadius + pad)) continue;
    const stretch = 0.78 + (index++ % 5) * 0.08;
    const r = scale * Math.max(1, stretch) * 1.15; // maximum procedural ridge displacement
    const rock = { x, y, z, r, scale, stretch, rx: rand() * Math.PI, ry: rand() * Math.PI,
      rz: rand() * Math.PI, tint: 0.72 + rand() * 0.38 };
    const blocksLane = routes.some(route => route.some((p, j) => {
      if (!j) return false;
      const a = route[j - 1];
      const dx = p.x - a.x, dy = p.y - a.y, dz = p.z - a.z;
      const t = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy + (z-a.z)*dz) /
        (dx*dx + dy*dy + dz*dz)));
      return Math.hypot(x-a.x-t*dx, y-a.y-t*dy, z-a.z-t*dz) < r + 12;
    }));
    if (!blocksLane) rocks.push(rock);
  }
  return rocks;
}

export const COVER_ROCKS = buildCover();

export function shieldDrumOffset(radius: number, i: number): Vec3Net {
  const angle = i * Math.PI / 2 + Math.PI / 4;
  const distance = radius * 0.62;
  return { x: Math.cos(angle) * distance, y: i % 2 === 0 ? 4.5 : -4.5, z: Math.sin(angle) * distance };
}

function addLocalBox(
  target: AabbSolid[],
  origin: Vec3Net,
  rotY: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
): void {
  const flip = Math.abs(rotY) > 1.5; // Blue = 0, Red = PI (axis-aligned mirror)
  const wx0 = origin.x + (flip ? -x1 : x0);
  const wx1 = origin.x + (flip ? -x0 : x1);
  const wz0 = origin.z + (flip ? -z1 : z0);
  const wz1 = origin.z + (flip ? -z0 : z1);
  target.push({
    minX: Math.min(wx0, wx1),
    maxX: Math.max(wx0, wx1),
    minY: origin.y + Math.min(y0, y1),
    maxY: origin.y + Math.max(y0, y1),
    minZ: Math.min(wz0, wz1),
    maxZ: Math.max(wz0, wz1),
  });
}

function buildStaticArenaWorld(): ArenaCollisionWorld {
  const boxes: AabbSolid[] = [];
  const spheres: SphereSolid[] = [];

  // ===========================================================================
  // 1. BLUE CARRIER CITADEL (0, 18, +1080), rotY = 0
  // Central docking throat (|x| < 16.5, y > -5.2, z < +20) stays 100% open
  // for shuttle docking at local (0, +4, -22) and player sortie launch!
  // ===========================================================================
  const blue = BLUE_CARRIER_POS;
  // Main flight deck floor & ventral keel/reactor
  addLocalBox(boxes, blue, 0, -18.5, 18.5, -9.2, -5.2, -28.7, 32);
  addLocalBox(boxes, blue, 0, -14.5, 14.5, -24.4, -8.5, -22, 30);
  // Starboard pontoon (+X), cathedral citadel island & upper comms spire
  addLocalBox(boxes, blue, 0, 17.0, 30.5, -8.8, 4.8, -28, 37.7);
  addLocalBox(boxes, blue, 0, 18.2, 32.6, 3.8, 29.8, -6, 25);
  addLocalBox(boxes, blue, 0, 21.5, 28.5, 29.2, 40.5, 3, 19);
  // Port pontoon (-X), aft launch tower & sweeping outboard solar wing
  addLocalBox(boxes, blue, 0, -30.5, -17.0, -8.8, 5.2, -28, 37.7);
  addLocalBox(boxes, blue, 0, -29.2, -17.5, 4.2, 15.0, 6, 30);
  addLocalBox(boxes, blue, 0, -47, -28.0, -4.5, 4.5, -6, 28);
  // Forward drydock guide arms (flanking docking throat at |x| >= 18.5)
  addLocalBox(boxes, blue, 0, -27.5, -18.5, -6.5, 7.6, -30, -21);
  addLocalBox(boxes, blue, 0, 18.5, 27.5, -6.5, 7.6, -30, -21);
  // Aft stern hangar bulkhead
  addLocalBox(boxes, blue, 0, -19.0, 19.0, -6.5, 13.5, 20.5, 35.5);

  // ===========================================================================
  // 2. RED CARRIER CITADEL (0, 18, -1080), rotY = Math.PI
  // Twin catamaran prows + swept delta wings + aft fortress citadel & V-fins.
  // Central docking throat (|x| < 15, y > -4.5, z < +13 local) stays 100% open!
  // ===========================================================================
  const red = RED_CARRIER_POS;
  // Twin outer catamaran hull spines
  addLocalBox(boxes, red, Math.PI, -34.0, -18.5, -9.4, 7.8, -30, 39.4);
  addLocalBox(boxes, red, Math.PI, 18.5, 34.0, -9.4, 7.8, -30, 39.4);
  // Swept-delta outboard assault wings
  addLocalBox(boxes, red, Math.PI, -46.0, -31.0, -5.0, 5.6, -6, 38.2);
  addLocalBox(boxes, red, Math.PI, 31.0, 46.0, -5.0, 5.6, -6, 38.2);
  // Central shuttle capture pier below dock pad (0, +4, -22)
  addLocalBox(boxes, red, Math.PI, -10.5, 10.5, -9.2, -4.5, -28.7, 14);
  // Aft cross-bridge, fortress citadel & dorsal command prow/blade fins
  addLocalBox(boxes, red, Math.PI, -23.0, 23.0, -8.8, 16.5, 13.5, 35.5);
  addLocalBox(boxes, red, Math.PI, -16.5, 16.5, 14.0, 24.5, 13.0, 33.5);
  addLocalBox(boxes, red, Math.PI, -18.5, -9.5, 16.0, 34.5, 18.0, 32.5);
  addLocalBox(boxes, red, Math.PI, 9.5, 18.5, 16.0, 34.5, 18.0, 32.5);

  // Swept outer fins sit well outside the central command tower.
  for (const side of [-1, 1]) {
    addLocalBox(boxes, red, Math.PI, side * 15.6, side * 25, 9, 25, 10.5, 33);
    addLocalBox(boxes, red, Math.PI, side * 15.6, side * 36, -6, 8, -24, 14);
    addLocalBox(boxes, red, Math.PI, side * 18, side * 30.4, 23, 34.6, 24, 33);
  }

  // ===========================================================================
  // 3. RESOURCE STATIONS A, B, C
  // Strictly preserves:
  //   - Shuttle loading berths at (st.x, st.y + 18, st.z) and all 6 routes
  //   - Station B central through-corridor at berth height
  // ===========================================================================
  const stA = STATION_BLUEPRINTS.find((s) => s.id === 'A')!.position;
  const stB = STATION_BLUEPRINTS.find((s) => s.id === 'B')!.position;
  const stC = STATION_BLUEPRINTS.find((s) => s.id === 'C')!.position;

  // Station A: Vertical Cryogenic Refinery Spire (-380, 62, -45)
  // Unified lower refinery chassis below y=10 (no narrow internal seam between core & spire; leaves y=18 berth open)
  addLocalBox(boxes, stA, 0, -20.8, 8.2, -14.0, 10.0, -7.6, 7.6);
  addLocalBox(boxes, stA, 0, -8.2, 8.2, -23.5, -13.5, -8.2, 8.2);
  spheres.push({ x: stA.x, y: stA.y - 21, z: stA.z, r: 6.5 });
  // Offset -X upper vertical spire, dishes, solar wing, loading neck & overhead crane arm
  addLocalBox(boxes, stA, 0, -20.8, -11.4, 10.0, 50.0, -5.6, 5.6);
  addLocalBox(boxes, stA, 0, -21.5, -11.0, 32.0, 46.0, -8.2, 8.2);
  addLocalBox(boxes, stA, 0, -27.2, -19.5, -0.5, 26.5, -3.5, 3.5);
  addLocalBox(boxes, stA, 0, -14.8, -9.8, 13.0, 21.5, -4.9, 4.9);
  addLocalBox(boxes, stA, 0, -16.5, 6.5, 25.5, 29.8, -3.5, 3.5);

  // Antenna arrays on opposite sides of the mast.
  addLocalBox(boxes, stA, 0, -31.5, -20, 28, 38.5, -8.3, 2);
  addLocalBox(boxes, stA, 0, -12, -0.6, 32, 43.5, -3.5, 9.4);

  // Station B: Horizontal Dual-Arch Mega-Port (0, 0, 0)
  // Central reactor pedestal and tiered substructure below the flight deck
  addLocalBox(boxes, stB, 0, -11.8, 11.8, -21.5, 10.6, -11.8, 11.8);
  // Flight deck forward & aft aprons beneath the Z-axis through-port
  addLocalBox(boxes, stB, 0, -13.0, 13.0, 7.6, 10.6, -19.5, -11.6);
  addLocalBox(boxes, stB, 0, -13.0, 13.0, 7.6, 10.6, 11.6, 19.5);
  for (const side of [-1, 1]) {
    addLocalBox(boxes, stB, 0, side * 7, side * 12, 9, 11.8, -17, 17);
  }
  // Twin C-rib portal arches at z = ±14.5
  for (const sz of [-1, 1]) {
    const zMin = sz < 0 ? -18.0 : 11.0;
    const zMax = sz < 0 ? -11.0 : 18.0;
    addLocalBox(boxes, stB, 0, -21.8, -12.4, 6.0, 29.5, zMin, zMax);
    addLocalBox(boxes, stB, 0, 12.4, 21.8, 6.0, 29.5, zMin, zMax);
    addLocalBox(boxes, stB, 0, -16.5, -3.8, 26.8, 36.3, zMin, zMax);
    addLocalBox(boxes, stB, 0, 3.8, 16.5, 26.8, 36.3, zMin, zMax);
  }
  // Outboard cylindrical storage tanks & wingtip pods (x = ±22..±42)
  addLocalBox(boxes, stB, 0, -42.5, -22.0, 6.2, 16.2, -8.8, 8.8);
  addLocalBox(boxes, stB, 0, 22.0, 42.5, 6.2, 16.2, -8.8, 8.8);

  for (const side of [-1, 1]) {
    addLocalBox(boxes, stB, 0, side * 11, side * 18.5, -5, 7, -3.2, 3.2);
    addLocalBox(boxes, stB, 0, side * 14, side * 23, 5, 15.6, -11, 11);
    addLocalBox(boxes, stB, 0, side * 39, side * 42.5, 4, 18.2, -2, 2);
    for (const end of [-1, 1]) {
      addLocalBox(boxes, stB, 0, side * 9, side * 15, 8, 13.5, end * 17, end * 23.3);
    }
  }
  spheres.push({ ...stB, y: stB.y - 6.2, r: 13.9 });

  // Station C: Captured Asteroid Mining Dock (380, -54, 45)
  spheres.push({ x: stC.x, y: stC.y - 17.5, z: stC.z, r: 15.1 });
  spheres.push({ x: stC.x - 6.5, y: stC.y - 20.5, z: stC.z + 4.2, r: 7.2 });
  addLocalBox(boxes, stC, 0, -7.9, 7.9, -4.9, 10.9, -7.9, 7.9);
  addLocalBox(boxes, stC, 0, 2, 7, -5, 8, -9.5, 9.5);
  // 3 articulated hydraulic mining claws (azimuths matching orbitalArchitecture.ts)
  for (const [az, radius, height, lower] of [
    [0.21, 28.5, 16.2, 22], [3.11, 24.5, 8.5, 20.5], [-1.08, 22.8, 11.4, 18.8],
  ]) {
    const at = (d: number, y: number, r: number) =>
      spheres.push({ x: stC.x + Math.cos(az) * d, y: stC.y + y, z: stC.z + Math.sin(az) * d, r });
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      at(6 + t * (radius - 6), 4 + t * (height - 4), 3.9);
      at(lower + t * (radius - lower), -8 + t * (height + 8), 3.8);
    }
    at(radius, height, 4.6);
    at((lower + 12) / 2, -13, 5.2);
  }
  addLocalBox(boxes, stC, 0, 26, 36.7, 13.5, 21, 2.5, 10.4);
  // Primary anchor boom crane mast (+12°) & overhead loading gantry (y >= 25.8 clear above shuttle)
  addLocalBox(boxes, stC, 0, 14.0, 24.5, 4.0, 29.0, -3.5, 9.0);
  addLocalBox(boxes, stC, 0, -7.0, 19.0, 25.8, 30.2, -3.5, 4.5);

  // 4 tactical cover bulkhead drums around every station (exact starlightArena.ts placement)
  for (const st of STATION_BLUEPRINTS) {
    for (let i = 0; i < 4; i++) {
      const d = shieldDrumOffset(st.captureRadius, i);
      spheres.push({ x: st.position.x + d.x, y: st.position.y + d.y, z: st.position.z + d.z, r: 6.5 });
    }
  }

  const asteroidSpheres = COVER_ROCKS;
  for (const b of SENTRY_SITES) spheres.push({ ...b.position, r: SENTRY_RADIUS });
  for (const b of SITES) spheres.push({ ...b.position, r: 14 });
  for (const p of BEACONS) spheres.push({ ...p, r: 9 });
  for (const { position, width:w, height:h, depth:d } of DOCKS)
    addLocalBox(boxes, position, 0, -w/2,w/2,-h/2,h/2,-d/2,d/2);
  return { boxes, spheres, asteroidSpheres };
}

let cachedWorld: ArenaCollisionWorld | null = null;

export function getArenaCollisionWorld(): ArenaCollisionWorld {
  if (!cachedWorld) {
    cachedWorld = buildStaticArenaWorld();
  }
  return cachedWorld;
}

function pushOutOfSphere(
  pos: Vec3Net,
  vel: Vec3Net | null,
  cx: number,
  cy: number,
  cz: number,
  cr: number,
  unitRadius: number,
  bounce = 1,
): boolean {
  const dx = pos.x - cx;
  const dy = pos.y - cy;
  const dz = pos.z - cz;
  const minD = cr + unitRadius;
  const distSq = dx * dx + dy * dy + dz * dz;
  if (distSq >= minD * minD) return false;

  let nx = 0;
  let ny = 1;
  let nz = 0;
  let push = minD;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    nz = dz / dist;
    push = minD - dist;
  }
  push += 0.0001; // contact skin prevents repeated floating-point re-entry
  pos.x += nx * push;
  pos.y += ny * push;
  pos.z += nz * push;
  if (vel) {
    const vn = vel.x * nx + vel.y * ny + vel.z * nz;
    if (vn < 0) {
      vel.x -= nx * vn * bounce;
      vel.y -= ny * vn * bounce;
      vel.z -= nz * vn * bounce;
    }
  }
  return true;
}

function pushOutOfAabb(
  pos: Vec3Net,
  vel: Vec3Net | null,
  box: AabbSolid,
  unitRadius: number,
  bounce = 1,
): boolean {
  // Quick reject
  if (
    pos.x + unitRadius <= box.minX ||
    pos.x - unitRadius >= box.maxX ||
    pos.y + unitRadius <= box.minY ||
    pos.y - unitRadius >= box.maxY ||
    pos.z + unitRadius <= box.minZ ||
    pos.z - unitRadius >= box.maxZ
  ) {
    return false;
  }

  // Closest point on AABB to sphere center
  const cx = pos.x < box.minX ? box.minX : pos.x > box.maxX ? box.maxX : pos.x;
  const cy = pos.y < box.minY ? box.minY : pos.y > box.maxY ? box.maxY : pos.y;
  const cz = pos.z < box.minZ ? box.minZ : pos.z > box.maxZ ? box.maxZ : pos.z;

  const dx = pos.x - cx;
  const dy = pos.y - cy;
  const dz = pos.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let push = 0;

  if (distSq > 1e-8) {
    if (distSq >= unitRadius * unitRadius) return false;
    const dist = Math.sqrt(distSq);
    nx = dx / dist;
    ny = dy / dist;
    nz = dz / dist;
    push = unitRadius - dist;
  } else {
    // Center is strictly inside AABB -> push out along minimum penetration face
    const penMinX = pos.x - box.minX;
    const penMaxX = box.maxX - pos.x;
    const penMinY = pos.y - box.minY;
    const penMaxY = box.maxY - pos.y;
    const penMinZ = pos.z - box.minZ;
    const penMaxZ = box.maxZ - pos.z;

    let minPen = penMinX;
    nx = -1;
    ny = 0;
    nz = 0;
    if (penMaxX < minPen) {
      minPen = penMaxX;
      nx = 1;
      ny = 0;
      nz = 0;
    }
    if (penMinY < minPen) {
      minPen = penMinY;
      nx = 0;
      ny = -1;
      nz = 0;
    }
    if (penMaxY < minPen) {
      minPen = penMaxY;
      nx = 0;
      ny = 1;
      nz = 0;
    }
    if (penMinZ < minPen) {
      minPen = penMinZ;
      nx = 0;
      ny = 0;
      nz = -1;
    }
    if (penMaxZ < minPen) {
      minPen = penMaxZ;
      nx = 0;
      ny = 0;
      nz = 1;
    }
    push = minPen + unitRadius;
  }

  push += 0.0001; // contact skin prevents repeated floating-point re-entry
  pos.x += nx * push;
  pos.y += ny * push;
  pos.z += nz * push;
  if (vel) {
    const vn = vel.x * nx + vel.y * ny + vel.z * nz;
    if (vn < 0) {
      vel.x -= nx * vn * bounce;
      vel.y -= ny * vn * bounce;
      vel.z -= nz * vn * bounce;
    }
  }
  return true;
}

const SHUTTLE_HALF = { hx: 7.2, hy: 4.1, hz: 9.5 };

function pushOutOfOrientedBox(
  pos: Vec3Net,
  vel: Vec3Net | null,
  ob: OrientedBoxSolid,
  unitRadius: number,
  bounce = 1,
): boolean {
  const rx = pos.x - ob.cx;
  const ry = pos.y - ob.cy;
  const rz = pos.z - ob.cz;
  const maxReach = Math.max(ob.hx, ob.hy, ob.hz) * 1.5 + unitRadius;
  if (rx * rx + ry * ry + rz * rz > maxReach * maxReach) return false;

  // Rotate into box local space (inverse Y rotation by -yaw)
  const cosY = Math.cos(ob.yaw);
  const sinY = Math.sin(ob.yaw);
  const lx = rx * cosY - rz * sinY;
  const ly = ry;
  const lz = rx * sinY + rz * cosY;

  const localPos: Vec3Net = { x: lx, y: ly, z: lz };
  const localBox: AabbSolid = {
    minX: -ob.hx,
    maxX: ob.hx,
    minY: -ob.hy,
    maxY: ob.hy,
    minZ: -ob.hz,
    maxZ: ob.hz,
  };
  if (!pushOutOfAabb(localPos, null, localBox, unitRadius, bounce)) {
    return false;
  }

  const dlx = localPos.x - lx;
  const dly = localPos.y - ly;
  const dlz = localPos.z - lz;
  // Rotate push delta back to world space (+yaw)
  const wx = dlx * cosY + dlz * sinY;
  const wy = dly;
  const wz = -dlx * sinY + dlz * cosY;

  pos.x += wx;
  pos.y += wy;
  pos.z += wz;

  if (vel) {
    const len = Math.hypot(wx, wy, wz);
    if (len > 1e-6) {
      const nx = wx / len;
      const ny = wy / len;
      const nz = wz / len;
      const vn = vel.x * nx + vel.y * ny + vel.z * nz;
      if (vn < 0) {
        vel.x -= nx * vn * bounce;
        vel.y -= ny * vn * bounce;
        vel.z -= nz * vn * bounce;
      }
    }
  }
  return true;
}

/**
 * Resolves a sphere-bounded actor (mech/fighter) against all static arena geometry
 * (Carriers, Stations A/B/C, Cover Asteroids) and optional dynamic world solids
 * (Transport Shuttles, Relays, Meteor/Relic Event Cores, Destructibles).
 * Iterates contacts to smoothly handle concave corners without jitter.
 */
export function resolveArenaCollision(
  pos: Vec3Net,
  vel: Vec3Net | null,
  unitRadius: number,
  dynamic?: DynamicSolidInput,
): boolean {
  for (let pass = 0; pass < 6; pass++) {
    if (!resolvePass(pos, vel, unitRadius, dynamic)) return pass > 0;
  }

  // Opposing faces can trap a respawn or a pilot squeezed by a moving freighter.
  // Search only if a meaningful overlap remains, never for ordinary sliding contact.
  const probe = { x: pos.x, y: pos.y, z: pos.z };
  if (!resolvePass(probe, null, unitRadius - 0.01, dynamic)) return true;
  for (let d = 0.125; d <= 64; d += Math.min(1, d)) {
    for (const axis of ['y', 'x', 'z'] as const) {
      for (const sign of [1, -1]) {
        probe.x = pos.x;
        probe.y = pos.y;
        probe.z = pos.z;
        probe[axis] += sign * d;
        if (resolvePass(probe, null, unitRadius, dynamic)) continue;
        pos[axis] = probe[axis];
        if (vel) vel[axis] = 0;
        return true;
      }
    }
  }
  return true;
}

function resolvePass(pos: Vec3Net, vel: Vec3Net | null, unitRadius: number, dynamic?: DynamicSolidInput) {
  const world = getArenaCollisionWorld();
  let passHit = false;

  for (let i = 0; i < world.boxes.length; i++) {
    if (pushOutOfAabb(pos, vel, world.boxes[i], unitRadius)) {
      passHit = true;
    }
  }
  for (let i = 0; i < world.spheres.length; i++) {
    const s = world.spheres[i];
    if (pushOutOfSphere(pos, vel, s.x, s.y, s.z, s.r, unitRadius)) {
      passHit = true;
    }
  }
  for (let i = 0; i < world.asteroidSpheres.length; i++) {
    const s = world.asteroidSpheres[i];
    if (pushOutOfSphere(pos, vel, s.x, s.y, s.z, s.r, unitRadius)) {
      passHit = true;
    }
  }

  if (dynamic) {
    if (dynamic.extraSpheres) {
      for (let i = 0; i < dynamic.extraSpheres.length; i++) {
        const s = dynamic.extraSpheres[i];
        if (pushOutOfSphere(pos, vel, s.x, s.y, s.z, s.r, unitRadius)) {
          passHit = true;
        }
      }
    }
    if (dynamic.relays) {
      for (let i = 0; i < dynamic.relays.length; i++) {
        const rl = dynamic.relays[i].position;
        if (pushOutOfSphere(pos, vel, rl.x, rl.y, rl.z, 3.2, unitRadius)) {
          passHit = true;
        }
      }
    }
    if (dynamic.activeEvent && dynamic.activeEvent.phase === 'active') {
      const ep = dynamic.activeEvent.position;
      if (dynamic.activeEvent.kind === 'meteor_fall') {
        if (pushOutOfSphere(pos, vel, ep.x, ep.y, ep.z, 14.2, unitRadius)) {
          passHit = true;
        }
      } else if (dynamic.activeEvent.kind === 'ancient_relic') {
        if (pushOutOfSphere(pos, vel, ep.x, ep.y, ep.z, 9.5, unitRadius)) {
          passHit = true;
        }
      }
    }
    if (dynamic.shuttles) {
      for (let i = 0; i < dynamic.shuttles.length; i++) {
        const sh = dynamic.shuttles[i];
        if (sh.status === 'destroyed' || sh.status === 'delivered') continue;
        if (
          pushOutOfOrientedBox(
            pos,
            vel,
            {
              cx: sh.position.x,
              cy: sh.position.y,
              cz: sh.position.z,
              ...SHUTTLE_HALF,
              yaw: sh.yaw,
            },
            unitRadius,
          )
        ) {
          passHit = true;
        }
      }
    }
  }
  return passHit;
}

// Maximum opaque mesh reach over both forms, plus animation/rounding clearance.
// Keeping one envelope per chassis prevents a morph from expanding through a wall.
const RADII: Record<StarlightUnitId, number> = {
  'aegis-mk1': 3.6, 'exoskeleton-ex09': 3.8, 'zephyr-rx07': 3.9,
  'valkyrie-vx42': 4.6, 'titan-tn99': 4.1, 'solaris-omega': 4.1,
};

export const MAX_UNIT_RADIUS = Math.max(...Object.values(RADII));

interface Chassis {
  unitId?: StarlightUnitId;
  archetype?: string;
}

export function unitRadius(actor: Chassis): number {
  return actor.archetype === 'patrol' || !actor.unitId ? 2.3 : RADII[actor.unitId];
}

interface Peer extends Chassis {
  id?: string;
  position: Vec3Net;
  alive?: boolean;
  connected?: boolean;
}

export interface ContactWorld extends DynamicSolidInput {
  players?: readonly Peer[];
  aiUnits?: readonly Peer[];
}

export function resolveActorContacts(
  pos: Vec3Net, vel: Vec3Net | null, radius: number, world: ContactWorld, selfId: string | null,
): void {
  // A peer may push us back into a wall. Give the wall final priority.
  for (let pass = 0; pass < 3; pass++) {
    const player = world.players && resolveMechSeparation(pos, vel, world.players, selfId, radius);
    const ai = world.aiUnits && resolveMechSeparation(pos, vel, world.aiUnits, selfId, radius);
    const wall = resolveArenaCollision(pos, vel, radius, world);
    if (!wall && !player && !ai) break;
    if (wall && !player && !ai && !world.players?.length && !world.aiUnits?.length) break;
  }
}

/**
 * Separates a moving unit from peer mechs so mechs never interpenetrate each other.
 */
export function resolveMechSeparation(
  pos: Vec3Net,
  vel: Vec3Net | null,
  peers: readonly Peer[],
  selfId: string | null,
  selfRadius = 2.3,
  peerRadius?: number,
): boolean {
  let hit = false;
  for (let i = 0; i < peers.length; i++) {
    const peer = peers[i];
    if (peer.alive === false || peer.connected === false) continue;
    if (selfId !== null && peer.id === selfId) continue;
    if (pushOutOfSphere(pos, vel, peer.position.x, peer.position.y, peer.position.z, peerRadius ?? unitRadius(peer), selfRadius)) {
      hit = true;
    }
  }
  return hit;
}

/**
 * Clips third-person chase camera segment (from anchor -> desired) against static arena solids
 * so the camera glides inward instead of clipping inside stations, carriers, or asteroids.
 */
export function resolveCameraObstruction(
  anchor: Vec3Net,
  desired: Vec3Net,
  out: Vec3Net,
  camRadius = 0.85,
  preferredDistance = 3.6,
  dynamic?: DynamicSolidInput,
): boolean {
  const dx = desired.x - anchor.x;
  const dy = desired.y - anchor.y;
  const dz = desired.z - anchor.z;
  const fullDist = Math.hypot(dx, dy, dz);
  if (fullDist < 0.1) {
    out.x = desired.x;
    out.y = desired.y;
    out.z = desired.z;
    return false;
  }

  const world = getArenaCollisionWorld();
  const invD = 1 / fullDist;
  const dirX = dx * invD;
  const dirY = dy * invD;
  const dirZ = dz * invD;

  let bestT = fullDist;

  // Ray vs expanded AABBs (slab test)
  for (let i = 0; i < world.boxes.length; i++) {
    const b = world.boxes[i];
    const minX = b.minX - camRadius;
    const maxX = b.maxX + camRadius;
    const minY = b.minY - camRadius;
    const maxY = b.maxY + camRadius;
    const minZ = b.minZ - camRadius;
    const maxZ = b.maxZ + camRadius;

    let tmin = 0;
    let tmax = bestT;

    if (Math.abs(dirX) < 1e-8) {
      if (anchor.x < minX || anchor.x > maxX) continue;
    } else {
      const ood = 1 / dirX;
      let t1 = (minX - anchor.x) * ood;
      let t2 = (maxX - anchor.x) * ood;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dirY) < 1e-8) {
      if (anchor.y < minY || anchor.y > maxY) continue;
    } else {
      const ood = 1 / dirY;
      let t1 = (minY - anchor.y) * ood;
      let t2 = (maxY - anchor.y) * ood;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (Math.abs(dirZ) < 1e-8) {
      if (anchor.z < minZ || anchor.z > maxZ) continue;
    } else {
      const ood = 1 / dirZ;
      let t1 = (minZ - anchor.z) * ood;
      let t2 = (maxZ - anchor.z) * ood;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    if (tmin >= 0 && tmin < bestT) {
      bestT = tmin;
    }
  }

  // Ray vs expanded spheres
  const testSphere = (s: Vec3Net, radius: number) => {
    const ox = anchor.x - s.x, oy = anchor.y - s.y, oz = anchor.z - s.z;
    const r = radius + camRadius;
    const b = ox * dirX + oy * dirY + oz * dirZ;
    const c = ox * ox + oy * oy + oz * oz - r * r;
    const disc = b * b - c;
    if (c <= 0 || disc < 0) return;
    const t = -b - Math.sqrt(disc);
    if (t >= 0 && t < bestT) bestT = t;
  };
  for (const s of world.spheres) testSphere(s, s.r);
  for (const s of world.asteroidSpheres) testSphere(s, s.r);
  for (const s of dynamic?.extraSpheres ?? []) testSphere(s, s.r);
  for (const relay of dynamic?.relays ?? []) testSphere(relay.position, 3.2);
  const event = dynamic?.activeEvent;
  if (event?.phase === 'active') {
    if (event.kind === 'meteor_fall') testSphere(event.position, 14.2);
    if (event.kind === 'ancient_relic') testSphere(event.position, 9.5);
  }
  // Dynamic hulls use the same oriented boxes as actor contacts.
  if (dynamic) {
    const probe = { x: 0, y: 0, z: 0 };
    for (const sh of dynamic.shuttles ?? []) {
      if (sh.status === 'destroyed' || sh.status === 'delivered') continue;
      const { x: cx, y: cy, z: cz } = sh.position;
      if (Math.hypot(cx-anchor.x, cy-anchor.y, cz-anchor.z) > bestT + 14) continue;
      const ob = { cx, cy, cz, ...SHUTTLE_HALF, yaw: sh.yaw };
      for (let t = 0; t < bestT; t += 0.25) {
        probe.x = anchor.x + dirX*t;
        probe.y = anchor.y + dirY*t;
        probe.z = anchor.z + dirZ*t;
        if (pushOutOfOrientedBox(probe, null, ob, camRadius)) {
          bestT = Math.max(0, t - 0.25);
          break;
        }
      }
    }
  }
  const obstructed = bestT < fullDist;
  const clampedT = obstructed ? Math.max(0, bestT - Math.min(0.25, Math.max(0, bestT - preferredDistance))) : fullDist;
  out.x = anchor.x + dirX * clampedT;
  out.y = anchor.y + dirY * clampedT;
  out.z = anchor.z + dirZ * clampedT;
  return obstructed;
}
