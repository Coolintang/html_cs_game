import {
  STARLIGHT_MATCH_DEFAULTS as bounds, STARLIGHT_MECHA_MODULES,
  type MechaModuleId, type StarlightForm, type StarlightUnitId, type Vec3Net,
} from '../starlightProtocol.ts';
import { driveSpeed } from './combatStyles.ts';
import { UNIT_STATS_BASE } from './simConfig.ts';
import { resolveActorContacts, unitRadius, type ContactWorld } from './arenaCollision.ts';

/** Keep the camera, thrusters, HUD and transmitted intent on one hysteresis latch. */
export function boostLocked(energy: number, exhausted: boolean, overdrive: boolean): boolean {
  return !overdrive && (energy <= 1 || (exhausted && energy < 24));
}

export interface FlightInput {
  moveX: number;
  moveY: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  boost: boolean;
  form: StarlightForm;
  unitId: StarlightUnitId;
  moduleId: MechaModuleId;
  overdrive: boolean;
}

function limitAxis(pos: Vec3Net, vel: Vec3Net, key: keyof Vec3Net, lo: number, hi: number) {
  if (pos[key] < lo) {
    pos[key] = lo;
    vel[key] = Math.max(0, vel[key]);
  } else if (pos[key] > hi) {
    pos[key] = hi;
    vel[key] = Math.min(0, vel[key]);
  }
}

// Same integration for per-frame prediction and batched authoritative inputs.
// Resolve during the move, including network corrections, rather than just at the endpoint.
export function advanceFlight(
  pos: Vec3Net, vel: Vec3Net, dt: number, input: FlightInput,
  world: ContactWorld, selfId: string | null, correction?: Vec3Net,
): void {
  const { yaw, pitch, moveX, moveY, moveZ, boost, unitId, form } = input;
  const sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch);
  let x = -sy * cp * moveZ + cy * moveX;
  let y = Math.sin(pitch) * moveZ + 0.92 * moveY;
  let z = -cy * cp * moveZ - sy * moveX;
  let length = Math.hypot(x, y, z);
  if (boost && length < 0.05) {
    x = -sy * cp;
    y = Math.sin(pitch);
    z = -cy * cp;
    length = 1;
  }
  const thrust = length >= 0.05;
  const ship = form === 'ship';
  const spec = UNIT_STATS_BASE[unitId];
  const power = driveSpeed(unitId, input.overdrive);
  const limit = (boost ? spec.boostSpeed : spec.baseSpeed) * (ship ? 2.05 : 1.08)
    * STARLIGHT_MECHA_MODULES[input.moduleId].speedMult * power;
  const accel = (boost ? 118 : 66) * (ship ? 1.32 : 1) * power;
  const radius = unitRadius(input);
  const adjustment = correction ? Math.hypot(correction.x, correction.y, correction.z) : 0;
  const travel = Math.hypot(vel.x, vel.y, vel.z) * dt + accel * dt * dt + adjustment;
  const steps = Math.max(1, Math.ceil(dt * 60), Math.ceil(travel / (radius * 0.6)));
  const h = dt / steps;
  const drag = thrust ? 1.45 : ship ? 6 : 11;
  const damping = Math.exp(-drag * h);
  const steer = Math.exp(-h * (ship ? 4 : 9));
  const impulse = thrust ? accel * (1 - damping) / (drag * length) : 0;

  for (let i = 0; i < steps; i++) {
    const vx = vel.x, vy = vel.y, vz = vel.z;
    if (thrust) {
      // Brake residual sideways or reverse motion without slowing forward cruise.
      const along = Math.max(0, (x * vx + y * vy + z * vz) / (length * length));
      vel.x = (vx * steer + x * along * (1 - steer)) * damping + x * impulse;
      vel.y = (vy * steer + y * along * (1 - steer)) * damping + y * impulse;
      vel.z = (vz * steer + z * along * (1 - steer)) * damping + z * impulse;
    } else {
      vel.x *= damping;
      vel.y *= damping;
      vel.z *= damping;
    }
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (speed > limit) {
      const scale = Math.min(limit * 1.15, limit + (speed - limit) * Math.exp(-5.5 * h)) / speed;
      vel.x *= scale;
      vel.y *= scale;
      vel.z *= scale;
    } else if (!thrust && speed < 0.08) {
      vel.x = vel.y = vel.z = 0;
    }
    pos.x += (vx + vel.x) * h * 0.5 + (correction?.x ?? 0) / steps;
    pos.y += (vy + vel.y) * h * 0.5 + (correction?.y ?? 0) / steps;
    pos.z += (vz + vel.z) * h * 0.5 + (correction?.z ?? 0) / steps;
    resolveActorContacts(pos, vel, radius, world, selfId);
    limitAxis(pos, vel, 'x', -bounds.worldBoundXZ, bounds.worldBoundXZ);
    limitAxis(pos, vel, 'y', bounds.worldBoundYMin, bounds.worldBoundYMax);
    limitAxis(pos, vel, 'z', -bounds.worldBoundXZ, bounds.worldBoundXZ);
  }
}

export function flightEnergy(
  current: number,
  id: StarlightUnitId,
  form: StarlightForm,
  boost: boolean,
  moving: boolean,
  overdrive: boolean,
  dt: number,
) {
  const max = UNIT_STATS_BASE[id].energyCapacity;
  if (overdrive) return max;
  const rate = boost ? (form === 'ship' ? -18 : -28) : moving ? 16 : 26;
  return Math.max(0, Math.min(max, current + dt * rate));
}
