import type { HitConfirmNet, StarlightUnitId, Vec3Net } from '../starlightProtocol.ts';

// Center-to-center distances in world metres. These rules apply to player
// suits only, independent of cosmetic model scale and projectile radius.
export const traits = {
  bladeReach: 24,
  bladeBonus: 45,
  bladeCos: Math.cos(Math.PI / 4),
  focusRange: 180,
  focusBonus: 24,
  siegeBonus: 22,
  guardReduction: 22,
  guardCos: Math.cos(Math.PI / 3),
  relayReach: 65,
  relayShield: 55,
} as const;

export const traitLabels = {
  blade: '近身斩击',
  focus: '远距聚焦',
  siege: '棱镜攻坚',
  guard: '塔盾格挡',
} as const;

export function bearing(origin: Vec3Net, target: Vec3Net, dir: Vec3Net) {
  const dx = target.x - origin.x,
    dy = target.y - origin.y,
    dz = target.z - origin.z;
  return (dir.x * dx + dir.y * dy + dir.z * dz) / Math.max(0.001, Math.hypot(dx, dy, dz));
}

export function shotTrait(
  id: StarlightUnitId,
  kind: HitConfirmNet['targetKind'],
  distance: number,
  cosine: number,
  boosting: boolean,
  critical: boolean,
  reach: number = traits.bladeReach,
) {
  if (
    id === 'zephyr-rx07' &&
    (kind === 'player' || kind === 'ai') &&
    distance <= reach &&
    cosine >= traits.bladeCos
  )
    return 'blade';
  if (id === 'valkyrie-vx42' && distance >= traits.focusRange && !boosting && critical) return 'focus';
  if (id === 'solaris-omega' && (kind === 'station' || kind === 'relay' || kind === 'shuttle')) return 'siege';
  return undefined;
}

export function facingSource(target: { position: Vec3Net; yaw: number; pitch: number }, source: Vec3Net) {
  const cp = Math.cos(target.pitch);
  return (
    bearing(target.position, source, {
      x: -Math.sin(target.yaw) * cp,
      y: Math.sin(target.pitch),
      z: -Math.cos(target.yaw) * cp,
    }) >= traits.guardCos
  );
}
