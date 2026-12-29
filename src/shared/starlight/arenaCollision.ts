import type { Vec3Net } from '../starlightProtocol.ts';
import { BLUE_CARRIER_POS, RED_CARRIER_POS, STATION_BLUEPRINTS } from './simConfig.ts';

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

/**
 * Deterministic LCG identical to starlightArena.ts so server & client share the exact
 * cover-asteroid collider field without drift or reconciliation tug-of-war.
 */
function buildCoverAsteroidSpheres(): SphereSolid[] {
  let seed = 13379;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const baseZ = BLUE_CARRIER_POS.z;
  const baseY = BLUE_CARRIER_POS.y;
  const isClearOfKeyZones = (x: number, y: number, z: number, pad: number): boolean => {
    if (Math.hypot(x, y - baseY, z - baseZ) < 110 + pad) return false;
    if (Math.hypot(x, y - baseY, z + baseZ) < 110 + pad) return false;
    for (const pt of STATION_BLUEPRINTS) {
      if (Math.hypot(x - pt.position.x, y - pt.position.y, z - pt.position.z) < pt.captureRadius + pad) {
        return false;
      }
    }
    return true;
  };

  const out: SphereSolid[] = [];
  for (let i = 0; i < 128; i++) {
    const x = (rand() * 2 - 1) * 520;
    const y = (rand() * 2 - 1) * 115;
    const z = (rand() * 2 - 1) * 420;
    const scale = 5.4 + rand() * 12.5;
    if (!isClearOfKeyZones(x, y, z, scale + 14)) continue;
    // Consume the exact same 4 random calls as starlightArena.ts (rotX, rotY, rotZ, tint)
    rand();
    rand();
    rand();
    rand();
    out.push({ x, y, z, r: scale * 0.94 });
  }
  return out;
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
  // 1. BLUE CARRIER CITADEL (0, 18, +480), rotY = 0
  // Central docking throat (|x| < 16.5, y > -5.2, z < +20) stays 100% open
  // for shuttle docking at local (0, +4, -22) and player sortie launch!
  // ===========================================================================
  const blue = BLUE_CARRIER_POS;
  // Main flight deck floor & ventral keel/reactor
  addLocalBox(boxes, blue, 0, -18.5, 18.5, -9.2, -5.2, -28, 32);
  addLocalBox(boxes, blue, 0, -14.5, 14.5, -20.5, -8.5, -22, 30);
  // Starboard pontoon (+X), cathedral citadel island & upper comms spire
  addLocalBox(boxes, blue, 0, 17.0, 30.5, -8.8, 4.8, -28, 34);
  addLocalBox(boxes, blue, 0, 18.2, 31.2, 3.8, 29.8, -6, 25);
  addLocalBox(boxes, blue, 0, 21.5, 28.5, 29.2, 40.5, 3, 15);
  // Port pontoon (-X), aft launch tower & sweeping outboard solar wing
  addLocalBox(boxes, blue, 0, -30.5, -17.0, -8.8, 5.2, -28, 34);
  addLocalBox(boxes, blue, 0, -29.2, -17.5, 4.2, 15.0, 6, 30);
  addLocalBox(boxes, blue, 0, -46.5, -28.0, -4.5, 4.5, -6, 28);
  // Forward drydock guide arms (flanking docking throat at |x| >= 18.5)
  addLocalBox(boxes, blue, 0, -27.5, -18.5, -6.5, 7.6, -36, -24);
  addLocalBox(boxes, blue, 0, 18.5, 27.5, -6.5, 7.6, -36, -24);
  // Aft stern hangar bulkhead
  addLocalBox(boxes, blue, 0, -19.0, 19.0, -6.5, 13.5, 20.5, 35.5);

  // ===========================================================================
  // 2. RED CARRIER CITADEL (0, 18, -480), rotY = Math.PI
  // Twin catamaran prows + swept delta wings + aft fortress citadel & V-fins.
  // Central docking throat (|x| < 18, y > -4.5, z < +13 local) stays 100% open!
  // ===========================================================================
  const red = RED_CARRIER_POS;
  // Twin outer catamaran hull spines
  addLocalBox(boxes, red, Math.PI, -34.0, -18.5, -8.8, 7.8, -33, 35);
  addLocalBox(boxes, red, Math.PI, 18.5, 34.0, -8.8, 7.8, -33, 35);
  // Swept-delta outboard assault wings
  addLocalBox(boxes, red, Math.PI, -46.0, -31.0, -5.0, 5.6, -6, 33);
  addLocalBox(boxes, red, Math.PI, 31.0, 46.0, -5.0, 5.6, -6, 33);
  // Central shuttle capture pier below dock pad (0, +4, -22)
  addLocalBox(boxes, red, Math.PI, -10.5, 10.5, -9.2, -4.5, -27, 14);
  // Aft cross-bridge, fortress citadel & dorsal command prow/blade fins
  addLocalBox(boxes, red, Math.PI, -23.0, 23.0, -8.8, 16.5, 13.5, 35.5);
  addLocalBox(boxes, red, Math.PI, -16.5, 16.5, 14.0, 24.5, 13.0, 33.5);
  addLocalBox(boxes, red, Math.PI, -18.5, -9.5, 16.0, 34.5, 18.0, 32.5);
  addLocalBox(boxes, red, Math.PI, 9.5, 18.5, 16.0, 34.5, 18.0, 32.5);

  // ===========================================================================
  // 3. RESOURCE STATIONS A, B, C
  // Strictly preserves:
  //   - Shuttle loading berths at (st.x, st.y + 18, st.z) and all 6 routes
  //   - Station B central Z-axis through-corridor (|x| < 12, y in [11, 28])
  //   - Central core radius <= 8.5m at y=0 so capture approach within 15m succeeds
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
  addLocalBox(boxes, stA, 0, -20.8, -11.4, 10.0, 48.0, -5.6, 5.6);
  addLocalBox(boxes, stA, 0, -21.5, -11.0, 32.0, 46.0, -8.2, 8.2);
  addLocalBox(boxes, stA, 0, -27.2, -19.5, 4.0, 26.5, -3.5, 3.5);
  addLocalBox(boxes, stA, 0, -14.8, -9.8, 13.0, 21.5, -3.5, 3.5);
  addLocalBox(boxes, stA, 0, -16.5, 6.5, 25.5, 29.8, -3.5, 3.5);

  // Station B: Horizontal Dual-Arch Mega-Port (0, 0, 0)
  // Unified central reactor pedestal & tiered substructure below flight deck (zero trapped cavity; <= 14.1m reach from origin)
  addLocalBox(boxes, stB, 0, -11.8, 11.8, -19.0, 10.6, -11.8, 11.8);
  // Flight deck forward & aft aprons beneath the Z-axis through-port
  addLocalBox(boxes, stB, 0, -13.0, 13.0, 7.6, 10.6, -19.5, -11.6);
  addLocalBox(boxes, stB, 0, -13.0, 13.0, 7.6, 10.6, 11.6, 19.5);
  // Twin C-rib portal arches at z = ±14.5 (leaving |x| < 12.2, y in [10.6, 28.5] open!)
  for (const sz of [-1, 1]) {
    const zMin = sz < 0 ? -18.0 : 11.0;
    const zMax = sz < 0 ? -11.0 : 18.0;
    addLocalBox(boxes, stB, 0, -21.8, -12.4, 6.0, 29.5, zMin, zMax);
    addLocalBox(boxes, stB, 0, 12.4, 21.8, 6.0, 29.5, zMin, zMax);
    addLocalBox(boxes, stB, 0, -16.5, -3.8, 28.5, 35.8, zMin, zMax);
    addLocalBox(boxes, stB, 0, 3.8, 16.5, 28.5, 35.8, zMin, zMax);
  }
  // Outboard cylindrical storage tanks & wingtip pods (x = ±22..±42)
  addLocalBox(boxes, stB, 0, -42.5, -22.0, 7.0, 15.4, -6.5, 6.5);
  addLocalBox(boxes, stB, 0, 22.0, 42.5, 7.0, 15.4, -6.5, 6.5);

  // Station C: Captured Asteroid Mining Dock (380, -54, 45)
  spheres.push({ x: stC.x, y: stC.y - 17.5, z: stC.z, r: 13.5 });
  spheres.push({ x: stC.x - 6.5, y: stC.y - 20.5, z: stC.z + 4.2, r: 7.2 });
  addLocalBox(boxes, stC, 0, -7.2, 7.2, -4.2, 10.2, -7.2, 7.2);
  // 3 articulated hydraulic mining claws (azimuths matching orbitalArchitecture.ts)
  for (const az of [0.21, 3.11, -1.08]) {
    const c = Math.cos(az);
    const s = Math.sin(az);
    spheres.push({ x: stC.x + c * 18.5, y: stC.y - 2.0, z: stC.z + s * 18.5, r: 4.5 });
    spheres.push({ x: stC.x + c * 23.5, y: stC.y + 4.5, z: stC.z + s * 23.5, r: 4.7 });
    spheres.push({ x: stC.x + c * 17.5, y: stC.y - 14.5, z: stC.z + s * 17.5, r: 4.8 });
  }
  // Primary anchor boom crane mast (+12°) & overhead loading gantry (y >= 25.8 clear above shuttle)
  addLocalBox(boxes, stC, 0, 14.0, 24.5, 4.0, 29.0, -3.5, 9.0);
  addLocalBox(boxes, stC, 0, -7.0, 19.0, 25.8, 30.2, -3.5, 4.5);

  // 4 tactical cover bulkhead drums around every station (exact starlightArena.ts placement)
  for (const st of STATION_BLUEPRINTS) {
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      spheres.push({
        x: st.position.x + Math.cos(ang) * 24,
        y: st.position.y,
        z: st.position.z + Math.sin(ang) * 24,
        r: 5.8,
      });
    }
  }

  const asteroidSpheres = buildCoverAsteroidSpheres();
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
  bounce = 1.15,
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
  bounce = 1.1,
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

function pushOutOfOrientedBox(
  pos: Vec3Net,
  vel: Vec3Net | null,
  ob: OrientedBoxSolid,
  unitRadius: number,
  bounce = 1.15,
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
 * Runs 2 passes to smoothly handle concave corners without jitter.
 */
export function resolveArenaCollision(
  pos: Vec3Net,
  vel: Vec3Net | null,
  unitRadius: number,
  dynamic?: DynamicSolidInput,
): boolean {
  const world = getArenaCollisionWorld();
  let hitAny = false;

  for (let pass = 0; pass < 3; pass++) {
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
                hx: 6.8,
                hy: 3.2,
                hz: 8.6,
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

    if (passHit) {
      hitAny = true;
    } else {
      break;
    }
  }

  return hitAny;
}

/**
 * Separates a moving unit from peer mechs so mechs never interpenetrate each other.
 */
export function resolveMechSeparation(
  pos: Vec3Net,
  vel: Vec3Net | null,
  peers: ReadonlyArray<{ id?: string; position: Vec3Net; alive?: boolean }>,
  selfId: string | null,
  selfRadius = 2.3,
  peerRadius = 2.3,
): boolean {
  let hit = false;
  for (let i = 0; i < peers.length; i++) {
    const peer = peers[i];
    if (peer.alive === false) continue;
    if (selfId !== null && peer.id === selfId) continue;
    if (pushOutOfSphere(pos, vel, peer.position.x, peer.position.y, peer.position.z, peerRadius, selfRadius, 1.05)) {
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
  minDist = 3.6,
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

    if (tmin > 0.2 && tmin < bestT) {
      bestT = tmin;
    }
  }

  // Ray vs expanded spheres (stations + asteroids)
  const testSphereRay = (list: ReadonlyArray<SphereSolid>) => {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const ox = anchor.x - s.x;
      const oy = anchor.y - s.y;
      const oz = anchor.z - s.z;
      const r = s.r + camRadius;
      const b = ox * dirX + oy * dirY + oz * dirZ;
      const c = ox * ox + oy * oy + oz * oz - r * r;
      if (c <= 0) continue; // anchor inside sphere: let actor collision handle it
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0.2 && t < bestT) {
        bestT = t;
      }
    }
  };
  testSphereRay(world.spheres);
  testSphereRay(world.asteroidSpheres);

  const obstructed = bestT < fullDist;
  const clampedT = obstructed ? Math.max(minDist, bestT - 0.25) : fullDist;
  out.x = anchor.x + dirX * clampedT;
  out.y = anchor.y + dirY * clampedT;
  out.z = anchor.z + dirZ * clampedT;
  return obstructed;
}
