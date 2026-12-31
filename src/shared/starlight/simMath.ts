import type { ContributionStats, StarlightRoleId, Vec3Net } from '../starlightProtocol.ts';

export function emptyStats(): ContributionStats {
  return {
    energyDelivered: 0,
    captures: 0,
    escortSec: 0,
    repairs: 0,
    interceptions: 0,
    cratesRecovered: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
    missionsCompleted: 0,
  };
}

export function dist3(a: Vec3Net, b: Vec3Net): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function normalizeVec3(v: Vec3Net): Vec3Net | null {
  const len = Math.hypot(v.x, v.y, v.z);
  if (!Number.isFinite(len) || len < 1e-5) return null;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Ray-sphere intersection from origin along unit dir within [0, maxRange].
 * Returns { dist, centerRatio } or null if no intersection.
 */
export function intersectRaySphere(
  origin: Vec3Net,
  dir: Vec3Net,
  center: Vec3Net,
  radius: number,
  maxRange: number,
): { dist: number; centerRatio: number } | null {
  const ocX = center.x - origin.x;
  const ocY = center.y - origin.y;
  const ocZ = center.z - origin.z;
  const proj = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
  if (proj < -radius || proj > maxRange + radius) return null;
  const closestDist = clamp(proj, 0, maxRange);
  const perpX = origin.x + dir.x * closestDist - center.x;
  const perpY = origin.y + dir.y * closestDist - center.y;
  const perpZ = origin.z + dir.z * closestDist - center.z;
  const perpDist = Math.hypot(perpX, perpY, perpZ);
  if (perpDist > radius) return null;
  return { dist: closestDist, centerRatio: perpDist / Math.max(0.01, radius) };
}

export function createMulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getRoleLabel(role: StarlightRoleId): string {
  switch (role) {
    case 'engineer':
      return '工程机甲';
    case 'melee':
      return '近战突击';
    case 'skirmisher':
      return '高机动游击';
    case 'recon':
      return '侦察机甲';
    case 'heavy_guard':
      return '重装守卫';
    case 'energy_assault':
      return '能量突击';
  }
}
