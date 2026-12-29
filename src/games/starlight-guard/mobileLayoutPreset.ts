import type { ControlPlacement } from '../../platform/mobile/types';

export interface DualOrientationPlacement {
  landscape: ControlPlacement;
  portrait: ControlPlacement;
}

/**
 * Default touch control placements for Starlight Guard, coordinated jointly with
 * FlightHud (.sg-touch-active) and UnifiedMobileControls (utilityDock) to guarantee
 * zero overlap across 390x844 portrait, 844x390 landscape, and 1366x768 tablet/desktop.
 */
export const STARLIGHT_MOBILE_DEFAULT_PLACEMENTS = {
  move: {
    landscape: { xPct: 11, yPct: 68, scale: 0.9 },
    portrait: { xPct: 20, yPct: 79, scale: 0.88 },
  },
  fire: {
    landscape: { xPct: 90, yPct: 66, scale: 0.94 },
    portrait: { xPct: 85, yPct: 78, scale: 0.9 },
  },
  skill: {
    landscape: { xPct: 79, yPct: 74, scale: 0.9 },
    portrait: { xPct: 64, yPct: 81, scale: 0.82 },
  },
  transform: {
    landscape: { xPct: 80, yPct: 49, scale: 0.88 },
    portrait: { xPct: 65, yPct: 69, scale: 0.82 },
  },
  ascend: {
    landscape: { xPct: 91, yPct: 42, scale: 0.86 },
    portrait: { xPct: 87, yPct: 65, scale: 0.8 },
  },
  descend: {
    landscape: { xPct: 91, yPct: 87, scale: 0.88 },
    portrait: { xPct: 87, yPct: 55, scale: 0.82 },
  },
  boost: {
    landscape: { xPct: 24, yPct: 77, scale: 0.88 },
    portrait: { xPct: 43, yPct: 83, scale: 0.82 },
  },
  vent: {
    landscape: { xPct: 70, yPct: 72, scale: 0.86 },
    portrait: { xPct: 45, yPct: 73, scale: 0.8 },
  },
  repair: {
    landscape: { xPct: 70, yPct: 54, scale: 0.86 },
    portrait: { xPct: 45, yPct: 65, scale: 0.8 },
  },
} as const satisfies Record<string, DualOrientationPlacement>;
