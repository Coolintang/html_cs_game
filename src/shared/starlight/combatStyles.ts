import type { StarlightUnitId } from '../starlightProtocol.ts';

// Ordered attacks, never chosen by a client packet. Intervals include recovery.
export const CUTS = [
  { name: '掠风', damage: 1, interval: 0.34, tilt: 0.52 },
  { name: '回月', damage: 1.06, interval: 0.3, tilt: -0.55 },
  { name: '挑星', damage: 1.12, interval: 0.32, tilt: -1.23 },
  { name: '断岳', damage: 1.45, interval: 0.52, tilt: 1.18 },
] as const;
export const RAGE = { duration: 7, reach: 36, speed: 1.55, damage: 1.45, interval: 0.62, drain: 0.22 } as const;
export function nextCut(last: number | undefined, gap: number) {
  return last === undefined || gap < 0 || gap > 0.85 ? 0 : (last + 1) % CUTS.length;
}
export function cutDuration(index: number, rage: boolean) {
  return CUTS[index].interval * (rage ? RAGE.interval : 1);
}
export function driveSpeed(unit: StarlightUnitId, active: boolean) {
  return active ? (unit === 'zephyr-rx07' ? RAGE.speed : 1.38) : 1;
}
export function isRaging(unit: StarlightUnitId, until: number, now: number) {
  return unit === 'zephyr-rx07' && until > now;
}
