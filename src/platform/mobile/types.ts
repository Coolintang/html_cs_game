import type { ReactNode } from 'react';

export type TouchControlMode = 'auto' | 'on' | 'off';
export type MobileOrientation = 'landscape' | 'portrait';
export type MobilePresetKind = 'fps' | 'flight' | 'vehicle' | 'aim' | 'arcade' | 'none';

export interface ControlPlacement {
  /** Center X in viewport percentage (0..100) */
  xPct: number;
  /** Center Y in viewport percentage (0..100) */
  yPct: number;
  /** Scale multiplier (0.65..1.55) */
  scale: number;
}

export interface MobileLayoutConfig {
  opacity: number;
  lookSensitivity: number;
  landscape: Record<string, ControlPlacement>;
  portrait: Record<string, ControlPlacement>;
}

export interface MobileJoystickDef {
  id: string;
  label?: string;
  /** When pushed near top edge, triggers sprint / boost boolean */
  sprintUpThreshold?: boolean;
  sprintLabel?: string;
  defaultLandscape: ControlPlacement;
  defaultPortrait: ControlPlacement;
  /** x: -1..1 (right positive), y: -1..1 (forward/up positive), sprint: boolean */
  onChange: (x: number, y: number, sprint: boolean) => void;
}

export type MobileActionVariant = 'primary' | 'danger' | 'accent' | 'neutral' | 'amber';
export type MobileActionSize = 'sm' | 'md' | 'lg' | 'hero';

export interface MobileActionDef {
  id: string;
  label: string;
  subLabel?: string;
  kind: 'tap' | 'hold' | 'toggle';
  variant?: MobileActionVariant;
  size?: MobileActionSize;
  /** Allows dragging finger while holding button to simultaneously aim camera */
  dragToAim?: boolean;
  active?: boolean;
  disabled?: boolean;
  visible?: boolean;
  badge?: string;
  /** 0..1 optional fill bar / ready highlight */
  chargeRatio?: number;
  icon?: ReactNode;
  defaultLandscape: ControlPlacement;
  defaultPortrait: ControlPlacement;
  onPress?: () => void;
  onRelease?: () => void;
  onTap?: () => void;
}

export interface MobileUtilityAction {
  id: string;
  label: string;
  active?: boolean;
  onClick: () => void;
}

export interface MobileControlProfile {
  /** Unique game ID used for per-game layout persistence */
  gameId: string;
  /** Human-readable game name shown in layout editor */
  title: string;
  /** Suggest rotating device to landscape when in portrait */
  preferLandscape?: boolean;
  /** Enable touch drag-to-aim surface (defaults to right half of screen) */
  showLookSurface?: boolean;
  /** Left start % of look surface (default 42) */
  lookSurfaceStartPct?: number;
  /** Base multiplier applied on top of user lookSensitivity */
  lookSensitivityScale?: number;
  /** Callback receiving pixel deltas scaled by lookSensitivity */
  onLook?: (dx: number, dy: number) => void;
  /** Optional quick tap callback on look surface (e.g. tap-to-shoot or focus) */
  onLookTap?: () => void;
  /** Virtual analog joysticks */
  joysticks?: MobileJoystickDef[];
  /** Hold / tap / toggle tactical buttons */
  actions: MobileActionDef[];
  /** Compact safe-area utility buttons */
  utilities?: MobileUtilityAction[];
  /** Optional dock zone overrides for the utility strip & portrait hint to prevent HUD collisions */
  utilityDock?: {
    landscape?: 'top-right' | 'bottom-center';
    portrait?: 'top-right' | 'below-top-hud';
    portraitTopPx?: number;
  };
  /** Optional callback to reset game-side held inputs when layout editor opens or blur fires */
  onReleaseAll?: () => void;
}

export interface IframeMobileBridgeMessage {
  source: 'saltline-mobile-pad';
  version: 1;
  gameId: string;
  type: 'joystick' | 'look' | 'action' | 'release_all';
  id?: string;
  x?: number;
  y?: number;
  sprint?: boolean;
  dx?: number;
  dy?: number;
  pressed?: boolean;
}
