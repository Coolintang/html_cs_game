export type MobileControlId =
  | 'joystick'
  | 'leftFire'
  | 'rightFire'
  | 'secondary'
  | 'reload'
  | 'roll'
  | 'jump'
  | 'crouch';

export type MobileOrientation = 'landscape' | 'portrait';

export interface MobileControlPlacement {
  /** Center X position as percentage of viewport width (6..94) */
  xPct: number;
  /** Center Y position as percentage of viewport height (8..92) */
  yPct: number;
  /** Uniform scale multiplier (0.65..1.55) */
  scale: number;
}

export interface MobileLayoutConfig {
  /** Overall opacity of mobile touch buttons (0.45..1.0) */
  opacity: number;
  landscape: Record<MobileControlId, MobileControlPlacement>;
  portrait: Record<MobileControlId, MobileControlPlacement>;
}

export const MOBILE_CONTROL_IDS: MobileControlId[] = [
  'joystick',
  'leftFire',
  'rightFire',
  'secondary',
  'reload',
  'roll',
  'jump',
  'crouch',
];

export const MOBILE_CONTROL_LABELS: Record<MobileControlId, string> = {
  joystick: '移动摇杆',
  leftFire: '左侧开火',
  rightFire: '右侧主开火',
  secondary: '开镜 / 重刺 / 低抛',
  reload: '换弹',
  roll: '四向翻滚',
  jump: '跳跃',
  crouch: '下蹲',
};

const STORAGE_KEY = 'skyport_mobile_layout_v1';

export const DEFAULT_LANDSCAPE_LAYOUT: Record<MobileControlId, MobileControlPlacement> = {
  joystick: { xPct: 14, yPct: 75, scale: 1.0 },
  leftFire: { xPct: 14, yPct: 45, scale: 1.0 },
  rightFire: { xPct: 86, yPct: 73, scale: 1.0 },
  secondary: { xPct: 88, yPct: 48, scale: 1.0 },
  reload: { xPct: 75, yPct: 50, scale: 1.0 },
  roll: { xPct: 73, yPct: 68, scale: 1.0 },
  jump: { xPct: 74, yPct: 86, scale: 1.0 },
  crouch: { xPct: 87, yPct: 90, scale: 0.95 },
};

export const DEFAULT_PORTRAIT_LAYOUT: Record<MobileControlId, MobileControlPlacement> = {
  joystick: { xPct: 21, yPct: 82, scale: 0.96 },
  leftFire: { xPct: 18, yPct: 64, scale: 0.92 },
  rightFire: { xPct: 82, yPct: 81, scale: 0.98 },
  secondary: { xPct: 84, yPct: 65, scale: 0.94 },
  reload: { xPct: 66, yPct: 66, scale: 0.92 },
  roll: { xPct: 62, yPct: 77, scale: 0.92 },
  jump: { xPct: 64, yPct: 89, scale: 0.92 },
  crouch: { xPct: 82, yPct: 93, scale: 0.88 },
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function clampPlacement(p: MobileControlPlacement): MobileControlPlacement {
  return {
    xPct: Math.round(clamp(Number.isFinite(p.xPct) ? p.xPct : 50, 6, 94) * 10) / 10,
    yPct: Math.round(clamp(Number.isFinite(p.yPct) ? p.yPct : 50, 8, 94) * 10) / 10,
    scale: Math.round(clamp(Number.isFinite(p.scale) ? p.scale : 1, 0.65, 1.55) * 100) / 100,
  };
}

function cloneRecord(
  src: Record<MobileControlId, MobileControlPlacement>,
): Record<MobileControlId, MobileControlPlacement> {
  const out = {} as Record<MobileControlId, MobileControlPlacement>;
  for (const id of MOBILE_CONTROL_IDS) {
    out[id] = { ...src[id] };
  }
  return out;
}

export function getDefaultMobileLayout(): MobileLayoutConfig {
  return {
    opacity: 0.92,
    landscape: cloneRecord(DEFAULT_LANDSCAPE_LAYOUT),
    portrait: cloneRecord(DEFAULT_PORTRAIT_LAYOUT),
  };
}

function mergeOrientation(
  raw: unknown,
  fallback: Record<MobileControlId, MobileControlPlacement>,
): Record<MobileControlId, MobileControlPlacement> {
  const result = cloneRecord(fallback);
  if (!raw || typeof raw !== 'object') return result;
  const obj = raw as Record<string, unknown>;
  for (const id of MOBILE_CONTROL_IDS) {
    const entry = obj[id];
    if (entry && typeof entry === 'object') {
      const e = entry as Partial<MobileControlPlacement>;
      result[id] = clampPlacement({
        xPct: typeof e.xPct === 'number' ? e.xPct : fallback[id].xPct,
        yPct: typeof e.yPct === 'number' ? e.yPct : fallback[id].yPct,
        scale: typeof e.scale === 'number' ? e.scale : fallback[id].scale,
      });
    }
  }
  return result;
}

export function loadMobileLayout(): MobileLayoutConfig {
  const defaults = getDefaultMobileLayout();
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<MobileLayoutConfig>;
    return {
      opacity: clamp(typeof parsed.opacity === 'number' ? parsed.opacity : defaults.opacity, 0.45, 1),
      landscape: mergeOrientation(parsed.landscape, DEFAULT_LANDSCAPE_LAYOUT),
      portrait: mergeOrientation(parsed.portrait, DEFAULT_PORTRAIT_LAYOUT),
    };
  } catch {
    return defaults;
  }
}

export function saveMobileLayout(cfg: MobileLayoutConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota / private mode failures
  }
}

export function resetMobileLayoutOrientation(
  current: MobileLayoutConfig,
  orientation?: MobileOrientation,
): MobileLayoutConfig {
  if (!orientation) {
    return getDefaultMobileLayout();
  }
  return {
    ...current,
    [orientation]: cloneRecord(
      orientation === 'portrait' ? DEFAULT_PORTRAIT_LAYOUT : DEFAULT_LANDSCAPE_LAYOUT,
    ),
  };
}
