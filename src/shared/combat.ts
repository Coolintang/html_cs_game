/**
 * Shared combat math, deterministic spread, armor settlement, and protocol constants.
 * Pure TypeScript with zero browser/DOM/Three.js dependencies so both client and server
 * execute identical ballistics and damage math.
 */

export const COMBAT_PROTOCOL_VERSION = 2;
export const WEAPON_STEP_HZ = 120;
export const WEAPON_STEP_MS = 1000 / WEAPON_STEP_HZ;
export const MAX_WEAPON_STEPS_PER_FRAME = 8;

/** Reference viewport used to convert legacy NDC spray/spread values into aspect-independent radians */
export const REF_VFOV_DEG = 75;
export const REF_ASPECT = 16 / 9;

const REF_TAN_HALF_V = Math.tan(((REF_VFOV_DEG * Math.PI) / 180) * 0.5);
const REF_TAN_HALF_H = REF_TAN_HALF_V * REF_ASPECT;

export type SurfaceMaterial = 'stone' | 'wood' | 'metal' | 'grass' | 'glass';

export interface PelletHitSummary {
  bodyHits: number;
  headHits: number;
  bodyDmg: number;
  headDmg: number;
}

export interface DamageResolution {
  appliedHp: number;
  armorAbsorbed: number;
  armorAfter: number;
  hasHelmetAfter: boolean;
  rawTotal: number;
}

/** Deterministic 32-bit Mulberry32 PRNG for reproducible spread & multiplayer shotgun sync */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Convert a legacy NDC offset pair [upNdc, sideNdc] into [pitchRad, yawRad] at reference 16:9 / 75° FOV */
export function ndcOffsetToRadians(upNdc: number, sideNdc: number): [number, number] {
  const pitchRad = Math.atan(upNdc * REF_TAN_HALF_V);
  const yawRad = -Math.atan(sideNdc * REF_TAN_HALF_H);
  return [pitchRad, yawRad];
}

/**
 * Convert legacy NDC spread scalar into isotropic angular half-cone radius in radians.
 * Uses reference vertical half-tangent so horizontal & vertical spread stay identical
 * regardless of whether the viewport is 4:3, 16:9, or 21:9.
 */
export function legacySpreadToRadians(legacySpread: number): number {
  if (legacySpread <= 0) return 0;
  // Calibrated to ~0.29° (0.00506 rad) at AK baseSpread = 0.0046
  return Math.atan(legacySpread * REF_TAN_HALF_V * 1.43);
}

/**
 * Uniform disk angular spread sampling:
 * radius = sqrt(u1) * maxRadiusRad, angle = 2π * u2.
 * Eliminates rectangular box spread bias and is 100% independent of aspect ratio & FOV.
 */
export function sampleAngularDiskSpread(
  maxRadiusRad: number,
  rng: () => number
): { pitchRad: number; yawRad: number } {
  if (maxRadiusRad <= 0) return { pitchRad: 0, yawRad: 0 };
  const r = Math.sqrt(Math.max(0, Math.min(1, rng()))) * maxRadiusRad;
  const theta = rng() * Math.PI * 2;
  return {
    pitchRad: Math.sin(theta) * r,
    yawRad: Math.cos(theta) * r,
  };
}

/**
 * Compute continuous horizontal speed movement inaccuracy factor in [0..1.25]
 * instead of a harsh step threshold at 1.2 m/s.
 */
export function computeMoveInaccuracyFactor(horizSpeed: number, crouching: boolean): number {
  if (horizSpeed <= 0.18) return 0;
  const norm = Math.min(1.25, Math.max(0, (horizSpeed - 0.18) / 7.2));
  return crouching ? norm * 0.28 : norm;
}

/**
 * Authoritative armor & HP damage settlement shared between client and server.
 * - Preserves exact legacy AK balance example: 36 raw body dmg vs full armor -> 9 armor absorbed, 30 HP dmg.
 * - Guarantees armorAbsorbed NEVER exceeds target's remaining armor.
 * - Supports mixed head + body pellet breakdown (e.g. Nova 8-pellet shotgun) without inflating body pellets!
 */
export function resolveArmorDamage(params: {
  weaponKey: string;
  bodyDmg: number;
  headDmg: number;
  armor: number;
  hasHelmet: boolean;
}): DamageResolution {
  const { weaponKey, hasHelmet } = params;
  const bodyRaw = Math.max(0, Math.round(params.bodyDmg));
  const headRaw = Math.max(0, Math.round(params.headDmg));
  const rawTotal = bodyRaw + headRaw;

  let curArmor = Math.max(0, Math.round(params.armor));
  let totalArmorAbsorbed = 0;
  let appliedHp = 0;

  if (weaponKey === 'laser_cannon') {
    const applied = Math.max(1, rawTotal);
    const brokenArmor = Math.min(curArmor, 100);
    return {
      appliedHp: applied,
      armorAbsorbed: brokenArmor,
      armorAfter: Math.max(0, curArmor - brokenArmor),
      hasHelmetAfter: false,
      rawTotal,
    };
  }

  // 1. Headshot portion
  if (headRaw > 0) {
    const helmetBlocks =
      weaponKey !== 'molotov' &&
      weaponKey !== 'frag' &&
      weaponKey !== 'awp' &&
      weaponKey !== 'ssg08' &&
      weaponKey !== 'scar20' &&
      weaponKey !== 'ak47' &&
      weaponKey !== 'deagle' &&
      weaponKey !== 'revolver' &&
      hasHelmet &&
      curArmor > 0;
    if (helmetBlocks) {
      const wantedAbsorb = Math.round(headRaw * 0.25);
      const absorbed = Math.min(curArmor, wantedAbsorb);
      curArmor -= absorbed;
      totalArmorAbsorbed += absorbed;
      appliedHp += Math.max(1, headRaw - Math.round(absorbed * 0.7));
    } else {
      appliedHp += headRaw;
    }
  }

  // 2. Body portion
  if (bodyRaw > 0) {
    if (weaponKey !== 'molotov' && curArmor > 0) {
      const ratio = weaponKey === 'frag' ? 0.18 : 0.24;
      const wantedAbsorb = Math.round(bodyRaw * ratio);
      const absorbed = Math.min(curArmor, wantedAbsorb);
      curArmor -= absorbed;
      totalArmorAbsorbed += absorbed;
      appliedHp += Math.max(1, bodyRaw - Math.round(absorbed * 0.65));
    } else {
      appliedHp += bodyRaw;
    }
  }

  return {
    appliedHp,
    armorAbsorbed: totalArmorAbsorbed,
    armorAfter: curArmor,
    hasHelmetAfter: curArmor > 0 ? hasHelmet : false,
    rawTotal,
  };
}

/**
 * Project an angular spread half-cone (radians) into screen-space crosshair gap pixels
 * based on current camera vertical FOV and viewport height.
 */
export function spreadRadToScreenPx(
  spreadRad: number,
  cameraFovDeg: number,
  viewportHeightPx: number
): number {
  const halfFovRad = ((Math.max(10, Math.min(120, cameraFovDeg)) * Math.PI) / 180) * 0.5;
  const tanHalf = Math.tan(halfFovRad);
  if (tanHalf <= 0.0001) return 4;
  const px = (Math.tan(Math.max(0, spreadRad)) / tanHalf) * (viewportHeightPx * 0.5);
  return Math.max(3, Math.min(96, Math.round(px)));
}
