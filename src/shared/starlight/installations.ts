// Stable indices are shared by the simulation, the rendered mounts and route clearance.
import type { BatteryNet } from '../starlightProtocol.ts';
export const INSTALLATIONS = [
  // Neutral Supply Pods (respawn every 40s after destruction!)
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -185, y: 26, z: 128 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 185, y: -22, z: -128 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -195, y: 32, z: -135 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 195, y: -28, z: 135 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: 38, z: 210 },
  { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: -36, z: -210 },
  // Red Forward Sentry Turrets
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -96, y: 28, z: -225 },
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: 108, y: -18, z: -220 },
  { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -305, y: 68, z: -162 },
  // Blue Forward Sentry Turrets
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 96, y: 26, z: 225 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: -108, y: -18, z: 220 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 305, y: -58, z: 162 },
  // Neutral Orbital Relay Pods on outer A/C flanks
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -275, y: 46, z: 92 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 275, y: -40, z: -92 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -455, y: 42, z: -85 },
  { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 455, y: -36, z: 85 },
  // Inner approach, far-side defence and the two gaps between base and flank guns.
  { kind: 'sentry_turret', team: 'blue', name: '蓝方左翼哨台', x: -168, y: 58, z: 655 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方右翼哨台', x: 168, y: -48, z: 655 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方上层哨台', x: 0, y: 128, z: 885 },
  { kind: 'sentry_turret', team: 'blue', name: '蓝方后卫哨台', x: -66, y: 76, z: 1200 },
  { kind: 'sentry_turret', team: 'red', name: '红方左翼哨台', x: 168, y: 58, z: -655 },
  { kind: 'sentry_turret', team: 'red', name: '红方右翼哨台', x: -168, y: -48, z: -655 },
  { kind: 'sentry_turret', team: 'red', name: '红方上层哨台', x: 0, y: 128, z: -885 },
  { kind: 'sentry_turret', team: 'red', name: '红方后卫哨台', x: 66, y: 76, z: -1200 },
] as const;

export const SENTRY_RADIUS = 4.8;
export const SENTRY_HP = 320;
export const installationId = (index: number) => 'struct-' + index;
export const SENTRY_SITES = INSTALLATIONS.flatMap((s, i) =>
  s.kind === 'sentry_turret'
    ? [{ id: installationId(i), team: s.team, position: { x: s.x, y: s.y, z: s.z } }]
    : [],
);
// Shorter forward coverage leaves a viable salvage route out of B.
const sentryRanges = new Map(SENTRY_SITES.map(({ id, position }) => [id, Math.abs(position.z) < 300 ? 125 : 170]));
export const sentryRange = (id: string) => sentryRanges.get(id);
export const isSentry = (id: string) => sentryRanges.has(id);
export const batteryRadius = (id: string) => (isSentry(id) ? SENTRY_RADIUS : 14);
export function newSentries(): BatteryNet[] {
  return SENTRY_SITES.map((s) => ({
    ...s,
    position: { ...s.position },
    hp: SENTRY_HP,
    maxHp: SENTRY_HP,
    fireAt: 0,
    restoreAt: 0,
  }));
}
