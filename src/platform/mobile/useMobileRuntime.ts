import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ControlPlacement,
  MobileControlProfile,
  MobileLayoutConfig,
  MobileOrientation,
  TouchControlMode,
} from './types';

export const GLOBAL_TOUCH_MODE_STORAGE_KEY = 'windpost_touch_mode';
export const TOUCH_MODE_CHANGE_EVENT = 'saltline:touch-mode-change';
const LAYOUT_STORAGE_PREFIX = 'saltline_mobile_layout_v2:';

export function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches === true
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

/**
 * Safely attempts element.setPointerCapture without throwing InvalidStateError
 * (e.g. when Pointer Lock is active, element is detaching, or synthetic touch pointers are used).
 */
export function safeSetPointerCapture(el: Element | null | undefined, pointerId: number): boolean {
  if (!el || typeof el.setPointerCapture !== 'function') return false;
  if (typeof document !== 'undefined' && document.pointerLockElement) {
    try {
      document.exitPointerLock?.();
    } catch {
      // ignore exitPointerLock errors
    }
    return false;
  }
  try {
    if (!el.isConnected) return false;
    el.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function getGlobalTouchMode(): TouchControlMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const saved = window.localStorage.getItem(GLOBAL_TOUCH_MODE_STORAGE_KEY);
    if (saved === 'auto' || saved === 'on' || saved === 'off') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

export function setGlobalTouchMode(mode: TouchControlMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(GLOBAL_TOUCH_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent<TouchControlMode>(TOUCH_MODE_CHANGE_EVENT, { detail: mode }));
}

export function clampPlacement(p: Partial<ControlPlacement> | undefined, fallback: ControlPlacement): ControlPlacement {
  const xPct = typeof p?.xPct === 'number' && Number.isFinite(p.xPct) ? p.xPct : fallback.xPct;
  const yPct = typeof p?.yPct === 'number' && Number.isFinite(p.yPct) ? p.yPct : fallback.yPct;
  const scale = typeof p?.scale === 'number' && Number.isFinite(p.scale) ? p.scale : fallback.scale;
  return {
    xPct: Math.max(5, Math.min(95, Math.round(xPct * 10) / 10)),
    yPct: Math.max(10, Math.min(92, Math.round(yPct * 10) / 10)),
    scale: Math.max(0.65, Math.min(1.55, Math.round(scale * 100) / 100)),
  };
}

export function buildDefaultLayoutFromProfile(
  joysticks: MobileControlProfile['joysticks'],
  actions: MobileControlProfile['actions'],
): MobileLayoutConfig {
  const landscape: Record<string, ControlPlacement> = {};
  const portrait: Record<string, ControlPlacement> = {};

  for (const joy of joysticks ?? []) {
    landscape[joy.id] = { ...joy.defaultLandscape };
    portrait[joy.id] = { ...joy.defaultPortrait };
  }
  for (const act of actions) {
    landscape[act.id] = { ...act.defaultLandscape };
    portrait[act.id] = { ...act.defaultPortrait };
  }

  return {
    opacity: 0.88,
    lookSensitivity: 1.0,
    landscape,
    portrait,
  };
}

function mergeWithDefaults(
  raw: Partial<MobileLayoutConfig> | null,
  defaults: MobileLayoutConfig,
): MobileLayoutConfig {
  const landscape: Record<string, ControlPlacement> = {};
  const portrait: Record<string, ControlPlacement> = {};

  for (const key of Object.keys(defaults.landscape)) {
    landscape[key] = clampPlacement(raw?.landscape?.[key], defaults.landscape[key]);
  }
  for (const key of Object.keys(defaults.portrait)) {
    portrait[key] = clampPlacement(raw?.portrait?.[key], defaults.portrait[key]);
  }

  return {
    opacity:
      typeof raw?.opacity === 'number' && Number.isFinite(raw.opacity)
        ? Math.max(0.45, Math.min(1, Math.round(raw.opacity * 100) / 100))
        : defaults.opacity,
    lookSensitivity:
      typeof raw?.lookSensitivity === 'number' && Number.isFinite(raw.lookSensitivity)
        ? Math.max(0.5, Math.min(2.0, Math.round(raw.lookSensitivity * 100) / 100))
        : defaults.lookSensitivity,
    landscape,
    portrait,
  };
}

export function loadGameMobileLayout(gameId: string, defaults: MobileLayoutConfig): MobileLayoutConfig {
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`${LAYOUT_STORAGE_PREFIX}${gameId}`);
    if (!raw) return defaults;
    return mergeWithDefaults(JSON.parse(raw) as Partial<MobileLayoutConfig>, defaults);
  } catch {
    return defaults;
  }
}

export function saveGameMobileLayout(gameId: string, layout: MobileLayoutConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${LAYOUT_STORAGE_PREFIX}${gameId}`, JSON.stringify(layout));
  } catch {
    // ignore storage errors
  }
}

export function useGlobalTouchMode() {
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());
  const [touchMode, setTouchModeState] = useState<TouchControlMode>(() => getGlobalTouchMode());

  useEffect(() => {
    const onTouchModeEvent = (e: Event) => {
      const custom = e as CustomEvent<TouchControlMode>;
      if (custom.detail === 'auto' || custom.detail === 'on' || custom.detail === 'off') {
        setTouchModeState(custom.detail);
      } else {
        setTouchModeState(getGlobalTouchMode());
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === GLOBAL_TOUCH_MODE_STORAGE_KEY) {
        setTouchModeState(getGlobalTouchMode());
      }
    };
    const onFirstTouch = () => {
      setIsTouchDevice(true);
    };
    window.addEventListener(TOUCH_MODE_CHANGE_EVENT, onTouchModeEvent);
    window.addEventListener('storage', onStorage);
    window.addEventListener('touchstart', onFirstTouch, { passive: true, once: true });
    return () => {
      window.removeEventListener(TOUCH_MODE_CHANGE_EVENT, onTouchModeEvent);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('touchstart', onFirstTouch);
    };
  }, []);

  const setTouchMode = useCallback((mode: TouchControlMode) => {
    setGlobalTouchMode(mode);
    setTouchModeState(mode);
  }, []);

  const touchControlsActive = touchMode === 'on' || (touchMode === 'auto' && isTouchDevice);

  return {
    isTouchDevice,
    touchMode,
    setTouchMode,
    touchControlsActive,
  };
}

export function useViewportOrientation(): { orientation: MobileOrientation; isPortrait: boolean } {
  const readPortrait = () => {
    if (typeof window === 'undefined') return false;
    return window.innerHeight > window.innerWidth * 1.05;
  };
  const [isPortrait, setIsPortrait] = useState<boolean>(readPortrait);

  useEffect(() => {
    const update = () => setIsPortrait(readPortrait());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  return {
    orientation: isPortrait ? 'portrait' : 'landscape',
    isPortrait,
  };
}

export function useFullscreenHelper() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );
  const [iosHintOpen, setIosHintOpen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      await document.exitFullscreen?.().catch(() => {});
      return;
    }
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        try {
          const orientation = screen.orientation as ScreenOrientation & {
            lock?: (mode: string) => Promise<void>;
          };
          await orientation?.lock?.('landscape');
        } catch {
          // orientation lock unsupported on some mobile browsers
        }
        return;
      } catch {
        // fall through to iOS hint
      }
    } else if (typeof root.webkitRequestFullscreen === 'function') {
      try {
        await root.webkitRequestFullscreen();
        return;
      } catch {
        // fall through
      }
    }
    if (isIosDevice()) {
      setIosHintOpen(true);
    }
  }, []);

  return {
    isFullscreen,
    iosHintOpen,
    setIosHintOpen,
    toggleFullscreen,
  };
}

export function useMobileLayoutPersistence(gameId: string, defaults: MobileLayoutConfig) {
  const defaultKeysSig = useMemo(
    () => Object.keys(defaults.landscape).sort().join(','),
    [defaults.landscape],
  );
  const [layout, setLayoutState] = useState<MobileLayoutConfig>(() =>
    loadGameMobileLayout(gameId, defaults),
  );

  useEffect(() => {
    setLayoutState(loadGameMobileLayout(gameId, defaults));
    // Re-sync only when gameId or control ID set changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, defaultKeysSig]);

  const setLayout = useCallback(
    (next: MobileLayoutConfig | ((prev: MobileLayoutConfig) => MobileLayoutConfig)) => {
      setLayoutState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        saveGameMobileLayout(gameId, resolved);
        return resolved;
      });
    },
    [gameId],
  );

  const resetOrientationLayout = useCallback(
    (orientation: MobileOrientation) => {
      setLayout((prev) => ({
        ...prev,
        [orientation]: { ...defaults[orientation] },
      }));
    },
    [defaults, setLayout],
  );

  return { layout, setLayout, resetOrientationLayout };
}
