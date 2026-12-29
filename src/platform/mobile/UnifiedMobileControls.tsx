import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ControlPlacement,
  MobileActionDef,
  MobileActionSize,
  MobileActionVariant,
  MobileControlProfile,
  MobileJoystickDef,
} from './types';
import {
  buildDefaultLayoutFromProfile,
  clampPlacement,
  safeSetPointerCapture,
  useFullscreenHelper,
  useGlobalTouchMode,
  useMobileLayoutPersistence,
  useViewportOrientation,
} from './useMobileRuntime';

interface UnifiedMobileControlsProps {
  profile: MobileControlProfile;
  /** Optional override to hide controls during modals, lobby, or victory screens */
  enabled?: boolean;
  /** Optional external z-index class (default z-30) */
  zIndexClass?: string;
}

const SIZE_PX: Record<MobileActionSize, number> = {
  sm: 48,
  md: 56,
  lg: 68,
  hero: 80,
};

function variantClasses(variant: MobileActionVariant, active?: boolean, disabled?: boolean): string {
  if (disabled) {
    return 'border-slate-600/40 bg-[#08121c]/60 text-slate-500';
  }
  switch (variant) {
    case 'danger':
      return active
        ? 'border-[#ff9b7b] bg-[#dc4830]/80 text-white shadow-[0_0_20px_rgba(220,72,48,0.45)]'
        : 'border-[#ff9b7b]/75 bg-[#c93e28]/55 text-[#fff7ec]';
    case 'primary':
      return active
        ? 'border-[#7ee7ff] bg-[#0ea5e9]/70 text-white shadow-[0_0_18px_rgba(56,189,248,0.45)]'
        : 'border-[#7ee7ff]/65 bg-[#0b2740]/78 text-[#e0f6ff]';
    case 'accent':
      return active
        ? 'border-[#7ae8bd] bg-[#10b981]/65 text-white shadow-[0_0_18px_rgba(16,185,129,0.42)]'
        : 'border-[#7ae8bd]/60 bg-[#0c2d2e]/78 text-[#ccfaea]';
    case 'amber':
      return active
        ? 'border-[#ffda85] bg-[#d98a1c]/75 text-[#140e04] shadow-[0_0_18px_rgba(255,207,107,0.45)]'
        : 'border-[#ffcf6b]/65 bg-[#33240d]/78 text-[#ffe6a6]';
    default:
      return active
        ? 'border-[#ffcf6b] bg-[#ffcf6b]/35 text-[#fff7dd]'
        : 'border-[#e8f0f6]/30 bg-[#091826]/78 text-[#e4eef5]';
  }
}

export const UnifiedMobileControls: React.FC<UnifiedMobileControlsProps> = ({
  profile,
  enabled = true,
  zIndexClass = 'z-30',
}) => {
  const { touchControlsActive, touchMode, setTouchMode } = useGlobalTouchMode();
  const { orientation, isPortrait } = useViewportOrientation();
  const { isFullscreen, iosHintOpen, setIosHintOpen, toggleFullscreen } = useFullscreenHelper();

  const defaults = useMemo(
    () => buildDefaultLayoutFromProfile(profile.joysticks, profile.actions),
    [profile.joysticks, profile.actions],
  );
  const { layout, setLayout, resetOrientationLayout } = useMobileLayoutPersistence(
    profile.gameId,
    defaults,
  );

  const [editingLayout, setEditingLayout] = useState(false);
  const [selectedControlId, setSelectedControlId] = useState<string | null>(null);
  const [portraitBannerDismissed, setPortraitBannerDismissed] = useState(false);

  // Per-joystick visual state & active pointer tracking
  const [joyVisuals, setJoyVisuals] = useState<
    Record<string, { dx: number; dy: number; active: boolean; sprint: boolean }>
  >({});
  const joyPointersRef = useRef<
    Record<string, { pointerId: number; originX: number; originY: number; radius: number }>
  >({});

  // Multi-touch look surface tracking
  const lookPointerRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Multi-touch action button tracking (supports hold + dragToAim simultaneously)
  const [pressedMap, setPressedMap] = useState<Record<string, boolean>>({});
  const actionPointersRef = useRef<
    Record<string, { pointerId: number; lastX: number; lastY: number }>
  >({});

  // Layout editor drag state
  const editDragRef = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const activeShouldRender = enabled && touchControlsActive;

  // Release all held virtual inputs cleanly whenever disabled, editor opens, blur, or unmount
  const releaseAllInputs = useCallback(() => {
    const p = profileRef.current;
    for (const joy of p.joysticks ?? []) {
      joy.onChange(0, 0, false);
    }
    for (const act of p.actions) {
      if (actionPointersRef.current[act.id]) {
        act.onRelease?.();
      }
    }
    joyPointersRef.current = {};
    actionPointersRef.current = {};
    lookPointerRef.current = null;
    setJoyVisuals({});
    setPressedMap({});
    p.onReleaseAll?.();
  }, []);

  useEffect(() => {
    if (!activeShouldRender || editingLayout) {
      releaseAllInputs();
    }
  }, [activeShouldRender, editingLayout, releaseAllInputs]);

  // Always release held touch inputs across orientation swaps so rotation never leaves stuck controls
  useEffect(() => {
    releaseAllInputs();
  }, [orientation, releaseAllInputs]);

  useEffect(() => {
    const onBlur = () => releaseAllInputs();
    const onVis = () => {
      if (document.hidden) releaseAllInputs();
    };
    const onWindowPointerEnd = (e: PointerEvent) => {
      if (editDragRef.current?.pointerId === e.pointerId) {
        editDragRef.current = null;
      }
      if (lookPointerRef.current?.pointerId === e.pointerId) {
        const wasTap = !lookPointerRef.current.moved;
        lookPointerRef.current = null;
        if (wasTap) {
          profileRef.current.onLookTap?.();
        }
      }
      for (const joy of profileRef.current.joysticks ?? []) {
        const ptr = joyPointersRef.current[joy.id];
        if (ptr && ptr.pointerId === e.pointerId) {
          delete joyPointersRef.current[joy.id];
          setJoyVisuals((prev) => ({
            ...prev,
            [joy.id]: { dx: 0, dy: 0, active: false, sprint: false },
          }));
          joy.onChange(0, 0, false);
        }
      }
      for (const act of profileRef.current.actions) {
        const ptr = actionPointersRef.current[act.id];
        if (ptr && ptr.pointerId === e.pointerId) {
          delete actionPointersRef.current[act.id];
          setPressedMap((prev) => ({ ...prev, [act.id]: false }));
          act.onRelease?.();
        }
      }
    };
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pointerup', onWindowPointerEnd);
    window.addEventListener('pointercancel', onWindowPointerEnd);
    return () => {
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      releaseAllInputs();
    };
  }, [releaseAllInputs]);

  const placements = layout[orientation];
  const getPlacement = (id: string, fallback: ControlPlacement): ControlPlacement =>
    placements[id] ?? fallback;

  const updatePlacement = (id: string, patch: Partial<ControlPlacement>) => {
    setLayout((prev) => {
      const cur = prev[orientation][id] ?? defaults[orientation][id] ?? { xPct: 50, yPct: 50, scale: 1 };
      return {
        ...prev,
        [orientation]: {
          ...prev[orientation],
          [id]: clampPlacement({ ...cur, ...patch }, cur),
        },
      };
    });
  };

  // Layout editor drag handlers
  const handleEditPointerDown = (
    id: string,
    placement: ControlPlacement,
    e: React.PointerEvent<HTMLElement>,
  ) => {
    if (!editingLayout) return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedControlId(id);
    editDragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: placement.xPct,
      origY: placement.yPct,
    };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
  };

  const handleEditPointerMove = (id: string, e: React.PointerEvent<HTMLElement>) => {
    const drag = editDragRef.current;
    if (!editingLayout || !drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const dxPct = ((e.clientX - drag.startX) / vw) * 100;
    const dyPct = ((e.clientY - drag.startY) / vh) * 100;
    updatePlacement(id, { xPct: drag.origX + dxPct, yPct: drag.origY + dyPct });
  };

  const handleEditPointerUp = (id: string, e: React.PointerEvent<HTMLElement>) => {
    const drag = editDragRef.current;
    if (!drag || drag.id !== id || drag.pointerId !== e.pointerId) return;
    editDragRef.current = null;
  };

  // Look surface handlers
  const lookSensitivityFinal = layout.lookSensitivity * (profile.lookSensitivityScale ?? 1);

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout || !profile.onLook) return;
    if (lookPointerRef.current) return;
    e.preventDefault();
    lookPointerRef.current = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = lookPointerRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    if (!state.moved && Math.hypot(e.clientX - state.startX, e.clientY - state.startY) > 7) {
      state.moved = true;
    }
    profile.onLook?.(dx * lookSensitivityFinal, dy * lookSensitivityFinal);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = lookPointerRef.current;
    if (!state || state.pointerId !== e.pointerId) return;
    const wasTap = !state.moved;
    lookPointerRef.current = null;
    if (wasTap) {
      profile.onLookTap?.();
    }
  };

  // Joystick handlers
  const handleJoyDown = (
    joy: MobileJoystickDef,
    placement: ControlPlacement,
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (editingLayout) {
      handleEditPointerDown(joy.id, placement, e);
      return;
    }
    if (joyPointersRef.current[joy.id]) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    const radius = Math.max(36, rect.width * 0.42);
    joyPointersRef.current[joy.id] = {
      pointerId: e.pointerId,
      originX,
      originY,
      radius,
    };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    updateJoystickVector(joy, e.clientX, e.clientY);
  };

  const updateJoystickVector = (joy: MobileJoystickDef, clientX: number, clientY: number) => {
    const ptr = joyPointersRef.current[joy.id];
    if (!ptr) return;
    const rawDx = clientX - ptr.originX;
    const rawDy = clientY - ptr.originY;
    const dist = Math.hypot(rawDx, rawDy);
    const maxR = ptr.radius;
    const clampedDist = Math.min(dist, maxR);
    const angle = Math.atan2(rawDy, rawDx);
    const dx = Math.cos(angle) * clampedDist;
    const dy = Math.sin(angle) * clampedDist;

    const normX = Math.abs(dx / maxR) < 0.08 ? 0 : dx / maxR;
    // Screen Y down is negative forward; invert so up = +1
    const normY = Math.abs(-dy / maxR) < 0.08 ? 0 : -dy / maxR;
    const sprint = Boolean(joy.sprintUpThreshold && normY > 0.84 && Math.abs(normX) < 0.52);

    setJoyVisuals((prev) => ({
      ...prev,
      [joy.id]: { dx, dy, active: true, sprint },
    }));
    joy.onChange(normX, normY, sprint);
  };

  const handleJoyMove = (joy: MobileJoystickDef, e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout) {
      handleEditPointerMove(joy.id, e);
      return;
    }
    const ptr = joyPointersRef.current[joy.id];
    if (!ptr || ptr.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickVector(joy, e.clientX, e.clientY);
  };

  const handleJoyEnd = (joy: MobileJoystickDef, e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout) {
      handleEditPointerUp(joy.id, e);
      return;
    }
    const ptr = joyPointersRef.current[joy.id];
    if (!ptr || ptr.pointerId !== e.pointerId) return;
    delete joyPointersRef.current[joy.id];
    setJoyVisuals((prev) => ({
      ...prev,
      [joy.id]: { dx: 0, dy: 0, active: false, sprint: false },
    }));
    joy.onChange(0, 0, false);
  };

  // Action button handlers
  const handleActionDown = (
    act: MobileActionDef,
    placement: ControlPlacement,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (editingLayout) {
      handleEditPointerDown(act.id, placement, e);
      return;
    }
    if (act.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    if (act.kind === 'hold') {
      safeSetPointerCapture(e.currentTarget, e.pointerId);
    }

    if (act.kind === 'tap' || act.kind === 'toggle') {
      setPressedMap((prev) => ({ ...prev, [act.id]: true }));
      act.onTap?.();
      window.setTimeout(() => {
        setPressedMap((prev) => ({ ...prev, [act.id]: false }));
      }, 120);
      return;
    }

    actionPointersRef.current[act.id] = {
      pointerId: e.pointerId,
      lastX: e.clientX,
      lastY: e.clientY,
    };
    setPressedMap((prev) => ({ ...prev, [act.id]: true }));
    act.onPress?.();
  };

  const handleActionMove = (act: MobileActionDef, e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerMove(act.id, e);
      return;
    }
    if (!act.dragToAim || !profile.onLook) return;
    const ptr = actionPointersRef.current[act.id];
    if (!ptr || ptr.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - ptr.lastX;
    const dy = e.clientY - ptr.lastY;
    ptr.lastX = e.clientX;
    ptr.lastY = e.clientY;
    profile.onLook(dx * lookSensitivityFinal, dy * lookSensitivityFinal);
  };

  const handleActionEnd = (act: MobileActionDef, e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerUp(act.id, e);
      return;
    }
    const ptr = actionPointersRef.current[act.id];
    if (!ptr || ptr.pointerId !== e.pointerId) return;
    delete actionPointersRef.current[act.id];
    setPressedMap((prev) => ({ ...prev, [act.id]: false }));
    act.onRelease?.();
  };

  if (!activeShouldRender) return null;

  const selectedLabel =
    profile.joysticks?.find((j) => j.id === selectedControlId)?.label ??
    profile.actions.find((a) => a.id === selectedControlId)?.label ??
    selectedControlId;
  const selectedPlacement = selectedControlId ? placements[selectedControlId] : null;
  const lookStartPct = profile.lookSurfaceStartPct ?? 42;

  return (
    <div
      className={`touch-game-surface pointer-events-none fixed inset-0 ${zIndexClass} select-none overflow-hidden`}
    >
      {/* Dedicated Multi-Touch Look / Aim Surface */}
      {profile.showLookSurface && profile.onLook && !editingLayout && (
        <div
          aria-label="触屏瞄准区"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          onLostPointerCapture={handleLookUp}
          className="pointer-events-auto absolute inset-y-0 right-0"
          style={{ left: `${lookStartPct}%`, touchAction: 'none' }}
        />
      )}

      {/* Non-Blocking Portrait Orientation Hint */}
      {profile.preferLandscape && isPortrait && !portraitBannerDismissed && !editingLayout && (
        <div
          className="pointer-events-auto fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-[8px] border border-[#ffcf6b]/45 bg-[#091724]/92 px-2.5 py-1 text-[11px] text-[#ffe9b5] shadow-lg"
          style={{
            top:
              profile.utilityDock?.portrait === 'below-top-hud'
                ? `${(profile.utilityDock.portraitTopPx ?? 90) + 42}px`
                : 'max(0.6rem, env(safe-area-inset-top))',
          }}
        >
          <span className="whitespace-nowrap">建议横屏游玩，操控视野更佳</span>
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="min-h-[28px] rounded-[5px] bg-[#ffcf6b] px-2 text-[11px] font-bold text-[#14222c] whitespace-nowrap cursor-pointer"
          >
            全屏
          </button>
          <button
            type="button"
            onClick={() => setPortraitBannerDismissed(true)}
            className="min-h-[28px] px-1.5 text-slate-300 hover:text-white cursor-pointer"
            aria-label="关闭横屏提示"
          >
            ✕
          </button>
        </div>
      )}

      {/* Compact Safe-Area Utility Strip (adapts dock zone to avoid HUD overlaps) */}
      {!editingLayout && (() => {
        const dockMode = isPortrait
          ? (profile.utilityDock?.portrait ?? 'top-right')
          : (profile.utilityDock?.landscape ?? 'top-right');
        const isBottomCenter = dockMode === 'bottom-center';
        const isBelowTopHud = dockMode === 'below-top-hud';
        const compactBtn = isBottomCenter || isBelowTopHud;
        const containerClass = isBottomCenter
          ? 'pointer-events-auto fixed left-1/2 z-40 flex -translate-x-1/2 flex-nowrap items-center justify-center gap-1'
          : isBelowTopHud
            ? 'pointer-events-auto fixed inset-x-2 z-40 flex flex-wrap items-center justify-center gap-1'
            : 'pointer-events-auto fixed z-40 flex flex-wrap items-center justify-end gap-1.5';
        const containerStyle: React.CSSProperties = isBottomCenter
          ? { bottom: 'max(0.35rem, env(safe-area-inset-bottom))' }
          : isBelowTopHud
            ? { top: `${profile.utilityDock?.portraitTopPx ?? 90}px` }
            : {
                top: 'max(0.55rem, env(safe-area-inset-top))',
                right: 'max(0.55rem, env(safe-area-inset-right))',
              };
        const btnBase = compactBtn
          ? 'min-h-[28px] rounded-[6px] border px-2 text-[10px] font-bold backdrop-blur-xs transition-colors whitespace-nowrap cursor-pointer'
          : 'min-h-[36px] rounded-[7px] border px-2.5 text-[11px] font-bold backdrop-blur-xs transition-colors whitespace-nowrap cursor-pointer';

        return (
          <div className={containerClass} style={containerStyle} data-mobile-utility-dock={dockMode}>
            {profile.utilities?.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={u.onClick}
                className={`${btnBase} ${
                  u.active
                    ? 'border-[#ffcf6b] bg-[#ffcf6b]/25 text-[#ffdf94]'
                    : 'border-[#e8f0f6]/25 bg-[#071422]/82 text-[#e4eef5] active:bg-[#142c44]'
                }`}
              >
                {u.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSelectedControlId(null);
                setEditingLayout(true);
              }}
              className={`${btnBase} border-[#7ee7ff]/40 bg-[#071828]/84 text-[#a9e8ff] active:bg-[#10304d]`}
            >
              调键位
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className={`${btnBase} border-[#e8f0f6]/25 bg-[#071422]/82 text-[#e4eef5] active:bg-[#142c44]`}
            >
              {isFullscreen ? '退全屏' : '全屏'}
            </button>
            {touchMode === 'on' && (
              <button
                type="button"
                onClick={() => setTouchMode('auto')}
                className={`${btnBase} border-rose-400/45 bg-[#240b14]/82 text-rose-200`}
                title="恢复自动识别触屏"
              >
                关虚拟键
              </button>
            )}
          </div>
        );
      })()}

      {/* Virtual Analog Joysticks */}
      {(profile.joysticks ?? []).map((joy) => {
        const placement = getPlacement(joy.id, orientation === 'portrait' ? joy.defaultPortrait : joy.defaultLandscape);
        const vis = joyVisuals[joy.id] ?? { dx: 0, dy: 0, active: false, sprint: false };
        const basePx = Math.round(124 * placement.scale);
        const knobPx = Math.round(50 * placement.scale);
        const isSelected = editingLayout && selectedControlId === joy.id;

        return (
          <div
            key={joy.id}
            onPointerDown={(e) => handleJoyDown(joy, placement, e)}
            onPointerMove={(e) => handleJoyMove(joy, e)}
            onPointerUp={(e) => handleJoyEnd(joy, e)}
            onPointerCancel={(e) => handleJoyEnd(joy, e)}
            onLostPointerCapture={(e) => handleJoyEnd(joy, e)}
            className={`pointer-events-auto absolute flex items-center justify-center rounded-full border-2 transition-shadow ${
              isSelected
                ? 'border-[#ffcf6b] bg-[#ffcf6b]/20 ring-2 ring-[#ffcf6b]/70'
                : vis.sprint
                  ? 'border-[#ffcf6b]/90 bg-[#1a2210]/55 shadow-[0_0_24px_rgba(255,207,107,0.35)]'
                  : vis.active
                    ? 'border-[#7ee7ff]/80 bg-[#071a2b]/58'
                    : 'border-[#e8f0f6]/30 bg-[#071524]/45'
            }`}
            style={{
              left: `${placement.xPct}%`,
              top: `${placement.yPct}%`,
              width: `${basePx}px`,
              height: `${basePx}px`,
              transform: 'translate(-50%, -50%)',
              opacity: editingLayout ? 1 : layout.opacity,
              touchAction: 'none',
            }}
          >
            {/* Cardinal alignment ticks */}
            <div className="pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-white/15" />
            {joy.sprintUpThreshold && (
              <span
                className={`pointer-events-none absolute top-1.5 text-[10px] font-bold tracking-wider ${
                  vis.sprint ? 'text-[#ffcf6b]' : 'text-white/45'
                }`}
              >
                {joy.sprintLabel ?? '加力'}
              </span>
            )}
            {joy.label && !vis.active && (
              <span className="pointer-events-none absolute bottom-2 text-[10px] font-semibold text-white/55">
                {joy.label}
              </span>
            )}

            {/* Analog Thumb Knob */}
            <div
              className={`pointer-events-none rounded-full border-2 shadow-lg ${
                vis.sprint
                  ? 'border-[#ffe59e] bg-[#ffcf6b]/85'
                  : vis.active
                    ? 'border-[#b2f0ff] bg-[#38bdf8]/75'
                    : 'border-white/50 bg-[#1a334a]/85'
              }`}
              style={{
                width: `${knobPx}px`,
                height: `${knobPx}px`,
                transform: `translate3d(${vis.dx.toFixed(1)}px, ${vis.dy.toFixed(1)}px, 0)`,
              }}
            />
          </div>
        );
      })}

      {/* Action Buttons */}
      {profile.actions.map((act) => {
        if (act.visible === false && !editingLayout) return null;
        const fallback = orientation === 'portrait' ? act.defaultPortrait : act.defaultLandscape;
        const placement = getPlacement(act.id, fallback);
        const px = Math.max(44, Math.round(SIZE_PX[act.size ?? 'md'] * placement.scale));
        const isPressed = Boolean(pressedMap[act.id] || act.active);
        const isSelected = editingLayout && selectedControlId === act.id;

        return (
          <button
            key={act.id}
            type="button"
            aria-label={act.label}
            onPointerDown={(e) => handleActionDown(act, placement, e)}
            onPointerMove={(e) => handleActionMove(act, e)}
            onPointerUp={(e) => handleActionEnd(act, e)}
            onPointerCancel={(e) => handleActionEnd(act, e)}
            onLostPointerCapture={(e) => handleActionEnd(act, e)}
            className={`pointer-events-auto absolute flex flex-col items-center justify-center rounded-full border-2 font-bold leading-tight transition-transform active:scale-95 ${
              isSelected
                ? 'border-[#ffcf6b] bg-[#ffcf6b]/30 text-white ring-2 ring-[#ffcf6b]/80'
                : variantClasses(act.variant ?? 'neutral', isPressed, act.disabled)
            }`}
            style={{
              left: `${placement.xPct}%`,
              top: `${placement.yPct}%`,
              width: `${px}px`,
              height: `${px}px`,
              transform: 'translate(-50%, -50%)',
              opacity: editingLayout ? 1 : act.disabled ? layout.opacity * 0.6 : layout.opacity,
              touchAction: 'none',
            }}
          >
            {act.badge && (
              <span className="pointer-events-none absolute -top-1.5 -right-1 rounded-[4px] bg-[#081523] border border-white/25 px-1 py-[1px] font-mono-num text-[9px] font-bold text-[#ffcf6b]">
                {act.badge}
              </span>
            )}
            {act.icon && <span className="pointer-events-none mb-0.5">{act.icon}</span>}
            <span className="pointer-events-none text-[11px] sm:text-xs font-extrabold whitespace-nowrap px-1">
              {act.label}
            </span>
            {act.subLabel && (
              <span className="pointer-events-none text-[9px] font-mono-num opacity-85 whitespace-nowrap">
                {act.subLabel}
              </span>
            )}
            {typeof act.chargeRatio === 'number' && act.chargeRatio > 0 && act.chargeRatio < 1 && (
              <span
                className="pointer-events-none absolute bottom-1.5 h-[3px] w-7 overflow-hidden rounded-full bg-black/50"
                aria-hidden="true"
              >
                <span
                  className="block h-full bg-[#7ae8bd]"
                  style={{ width: `${Math.round(act.chargeRatio * 100)}%` }}
                />
              </span>
            )}
          </button>
        );
      })}

      {/* Interactive Layout Customizer Overlay */}
      {editingLayout && (
        <div
          className="pointer-events-auto fixed inset-x-3 z-50 mx-auto max-w-xl rounded-[12px] border border-[#ffcf6b]/55 bg-[#071421]/95 p-3.5 text-xs text-[#e8f0f6] shadow-2xl"
          style={{ top: 'max(0.75rem, env(safe-area-inset-top))' }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-2.5">
            <div>
              <div className="font-bold text-[#ffcf6b]">
                自定义触屏键位 · {profile.title} ({orientation === 'portrait' ? '竖屏' : '横屏'})
              </div>
              <div className="text-[11px] text-[#9cb1bf]">
                直接拖动摇杆或按钮调整位置，点击选中可单独缩放大小
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => resetOrientationLayout(orientation)}
                className="min-h-[34px] rounded-[6px] border border-white/20 bg-[#102436] px-2.5 font-semibold text-[#dce6ec] cursor-pointer"
              >
                重置默认
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingLayout(false);
                  setSelectedControlId(null);
                }}
                className="min-h-[34px] rounded-[6px] bg-[#ffcf6b] px-3.5 font-extrabold text-[#162830] cursor-pointer"
              >
                完成保存
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="flex justify-between text-[11px] text-[#b8cad6]">
                <span>键位透明度</span>
                <span className="font-mono-num text-[#ffcf6b]">{Math.round(layout.opacity * 100)}%</span>
              </span>
              <input
                type="range"
                min={0.45}
                max={1}
                step={0.05}
                value={layout.opacity}
                onChange={(e) => setLayout((prev) => ({ ...prev, opacity: parseFloat(e.target.value) }))}
                className="w-full accent-[#ffcf6b]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between text-[11px] text-[#b8cad6]">
                <span>划屏转向灵敏度</span>
                <span className="font-mono-num text-[#7ee7ff]">
                  {Math.round(layout.lookSensitivity * 100)}%
                </span>
              </span>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={layout.lookSensitivity}
                onChange={(e) =>
                  setLayout((prev) => ({ ...prev, lookSensitivity: parseFloat(e.target.value) }))
                }
                className="w-full accent-[#7ee7ff]"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex justify-between text-[11px] text-[#b8cad6]">
                <span>{selectedPlacement ? `缩放：${selectedLabel}` : '点击任意按键可缩放'}</span>
                <span className="font-mono-num text-[#7ae8bd]">
                  {selectedPlacement ? `${Math.round(selectedPlacement.scale * 100)}%` : '--'}
                </span>
              </span>
              <input
                type="range"
                min={0.65}
                max={1.55}
                step={0.05}
                disabled={!selectedControlId || !selectedPlacement}
                value={selectedPlacement?.scale ?? 1}
                onChange={(e) => {
                  if (!selectedControlId) return;
                  updatePlacement(selectedControlId, { scale: parseFloat(e.target.value) });
                }}
                className="w-full accent-[#7ae8bd] disabled:opacity-40"
              />
            </label>
          </div>
        </div>
      )}

      {/* iOS Safari Fullscreen Guide Modal */}
      {iosHintOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-[12px] border border-[#ffcf6b]/45 bg-[#0a1826] p-5 text-sm text-[#e8f0f6]">
            <div className="font-bold text-[#ffcf6b]">iOS Safari 全屏提示</div>
            <p className="mt-2 text-xs leading-relaxed text-[#c6d4de]">
              iOS Safari 不支持网页直接锁定全屏。点击浏览器底部的「分享」按钮，选择「添加到主屏幕」，再从桌面图标打开即可获得无地址栏的真全屏触控体验。
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setIosHintOpen(false)}
                className="min-h-[40px] rounded-[8px] bg-[#ffcf6b] px-4 text-xs font-extrabold text-[#162830] cursor-pointer"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
