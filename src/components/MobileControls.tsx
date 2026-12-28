import { useEffect, useRef, useState } from 'react';
import { safeSetPointerCapture } from '../platform/mobile';
import {
  CrosshairIcon,
  MapIcon,
  MaximizeIcon,
  PauseIcon,
  ShoppingBagIcon,
  SlidersHorizontalIcon,
  UsersIcon,
} from './Icons';
import {
  clamp,
  clampPlacement,
  MOBILE_CONTROL_LABELS,
  type MobileControlId,
  type MobileLayoutConfig,
  type MobileOrientation,
} from '../game/mobileLayout';
import { WEAPONS, type HudSnapshot } from '../game/types';

interface MobileControlsProps {
  hud: HudSnapshot;
  layout: MobileLayoutConfig;
  editingLayout: boolean;
  previewOnly?: boolean;
  scoreboardOpen: boolean;
  fullMapOpen: boolean;
  onChangeLayout: (next: MobileLayoutConfig) => void;
  onResetLayout: (orientation: MobileOrientation) => void;
  onToggleEditLayout: (open?: boolean) => void;
  onRequestFullscreen: () => void;
  onTouchMove: (x: number, y: number, sprint: boolean) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchFire: (down: boolean) => void;
  onTouchSecondary: (down: boolean) => void;
  onTouchJump: () => void;
  onToggleCrouch: () => void;
  onTouchRoll: () => void;
  onTouchReload: () => void;
  onToggleBuyMenu: () => void;
  onToggleScoreboard: () => void;
  onToggleFullMap: () => void;
  onReturnToLobby: () => void;
}

const JOYSTICK_RADIUS = 50;

function readViewportSize(): { w: number; h: number } {
  if (typeof window === 'undefined') return { w: 844, h: 390 };
  const vv = window.visualViewport;
  return {
    w: Math.max(1, vv?.width ?? window.innerWidth),
    h: Math.max(1, vv?.height ?? window.innerHeight),
  };
}

export function MobileControls({
  hud,
  layout,
  editingLayout,
  previewOnly = false,
  scoreboardOpen,
  fullMapOpen,
  onChangeLayout,
  onResetLayout,
  onToggleEditLayout,
  onRequestFullscreen,
  onTouchMove,
  onTouchLook,
  onTouchFire,
  onTouchSecondary,
  onTouchJump,
  onToggleCrouch,
  onTouchRoll,
  onTouchReload,
  onToggleBuyMenu,
  onToggleScoreboard,
  onToggleFullMap,
  onReturnToLobby,
}: MobileControlsProps) {
  const joyBaseRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintLocked, setSprintLocked] = useState(false);

  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const rightFirePointerId = useRef<number | null>(null);
  const rightFireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [firingRight, setFiringRight] = useState(false);

  const leftFirePointerId = useRef<number | null>(null);
  const [firingLeft, setFiringLeft] = useState(false);

  const secondaryPointerId = useRef<number | null>(null);
  const [secondaryHeld, setSecondaryHeld] = useState(false);

  const [selectedControl, setSelectedControl] = useState<MobileControlId>('rightFire');
  const dragStateRef = useRef<{
    id: MobileControlId;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startXPct: number;
    startYPct: number;
  } | null>(null);

  const [isPortrait, setIsPortrait] = useState(() => {
    const vp = readViewportSize();
    return vp.h > vp.w;
  });
  const [dismissPortraitHint, setDismissPortraitHint] = useState(false);

  useEffect(() => {
    const checkOrient = () => {
      const vp = readViewportSize();
      setIsPortrait(vp.h > vp.w);
    };
    window.addEventListener('resize', checkOrient);
    window.addEventListener('orientationchange', checkOrient);
    window.visualViewport?.addEventListener('resize', checkOrient);
    return () => {
      window.removeEventListener('resize', checkOrient);
      window.removeEventListener('orientationchange', checkOrient);
      window.visualViewport?.removeEventListener('resize', checkOrient);
    };
  }, []);

  // Reset active touch inputs when entering layout edit mode or unmounting
  useEffect(() => {
    if (editingLayout) {
      joyPointerId.current = null;
      lookPointerId.current = null;
      rightFirePointerId.current = null;
      leftFirePointerId.current = null;
      secondaryPointerId.current = null;
      setKnobOffset({ x: 0, y: 0 });
      setSprintLocked(false);
      setFiringLeft(false);
      setFiringRight(false);
      setSecondaryHeld(false);
      onTouchMove(0, 0, false);
      onTouchFire(false);
      onTouchSecondary(false);
    }
  }, [editingLayout, onTouchFire, onTouchMove, onTouchSecondary]);

  useEffect(() => {
    return () => {
      onTouchMove(0, 0, false);
      onTouchFire(false);
      onTouchSecondary(false);
    };
  }, [onTouchFire, onTouchMove, onTouchSecondary]);

  const orientation: MobileOrientation = isPortrait ? 'portrait' : 'landscape';
  const placements = layout[orientation];
  const selectedPlacement = placements[selectedControl];

  const activeWeapon = hud.activeWeaponKey ? WEAPONS[hud.activeWeaponKey] : null;
  const isGrenade = hud.activeSlot === 4;
  const isKnife = hud.activeSlot === 3;
  const canScope = Boolean(!isGrenade && activeWeapon?.canScope);
  const isSuper = activeWeapon?.kind === 'super';
  const showReload =
    editingLayout ||
    Boolean(!isGrenade && activeWeapon && activeWeapon.kind !== 'knife' && activeWeapon.reloadMs > 0);
  const showSecondary = editingLayout || isGrenade || isKnife || canScope;

  const primaryLabel = isGrenade
    ? '高抛'
    : isKnife
      ? '轻斩'
      : isSuper
        ? '核击'
        : '开火';

  const secondaryLabel = editingLayout && !(isGrenade || isKnife || canScope)
    ? '开镜'
    : isGrenade
      ? '低抛'
      : isKnife
        ? '重刺'
        : hud.scopeLevel === 2
          ? '5.0×'
          : hud.scopeLevel === 1
            ? '2.5×'
            : '开镜';

  // ---- Layout Editor Drag & Scale Helpers ----
  const updateControlPlacement = (
    id: MobileControlId,
    patch: Partial<{ xPct: number; yPct: number; scale: number }>,
  ) => {
    const prev = layout[orientation][id];
    const nextPlacement = clampPlacement({
      xPct: patch.xPct ?? prev.xPct,
      yPct: patch.yPct ?? prev.yPct,
      scale: patch.scale ?? prev.scale,
    });
    onChangeLayout({
      ...layout,
      [orientation]: {
        ...layout[orientation],
        [id]: nextPlacement,
      },
    });
  };

  const handleEditPointerDown = (
    id: MobileControlId,
    e: React.PointerEvent<HTMLElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedControl(id);
    const cur = placements[id];
    dragStateRef.current = {
      id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startXPct: cur.xPct,
      startYPct: cur.yPct,
    };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
  };

  const handleEditPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragStateRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    e.preventDefault();
    const vp = readViewportSize();
    const dxPct = ((e.clientX - d.startClientX) / vp.w) * 100;
    const dyPct = ((e.clientY - d.startClientY) / vp.h) * 100;
    updateControlPlacement(d.id, {
      xPct: d.startXPct + dxPct,
      yPct: d.startYPct + dyPct,
    });
  };

  const handleEditPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      e.preventDefault();
      dragStateRef.current = null;
    }
  };

  // ---- Left Virtual Joystick (scale-aware) ----
  const updateJoystick = (clientX: number, clientY: number) => {
    const joyScale = Math.max(0.65, placements.joystick.scale);
    const effectiveRadius = JOYSTICK_RADIUS * joyScale;
    const dx = clientX - joyOrigin.current.x;
    const dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, effectiveRadius);
    const angle = Math.atan2(dy, dx);
    const oxScreen = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const oyScreen = dist > 0.001 ? Math.sin(angle) * clamped : 0;
    const normX = oxScreen / effectiveRadius;
    const normY = -oyScreen / effectiveRadius;
    const sprint = clamped / effectiveRadius > 0.86 && normY > 0.62;
    // Divide by scale so knob inside scaled parent tracks finger 1:1
    setKnobOffset({ x: oxScreen / joyScale, y: oyScreen / joyScale });
    setSprintLocked(sprint);
    onTouchMove(normX, normY, sprint);
  };

  const resetJoystick = () => {
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    setSprintLocked(false);
    onTouchMove(0, 0, false);
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout) {
      handleEditPointerDown('joystick', e);
      return;
    }
    if (joyPointerId.current !== null) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = joyBaseRef.current?.getBoundingClientRect();
    if (!rect) return;
    joyPointerId.current = e.pointerId;
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout) {
      handleEditPointerMove(e);
      return;
    }
    if (e.pointerId !== joyPointerId.current) return;
    e.preventDefault();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout) {
      handleEditPointerUp(e);
      return;
    }
    if (e.pointerId !== joyPointerId.current) return;
    e.preventDefault();
    resetJoystick();
  };

  // ---- Right-Half Touch Aim Surface ----
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout || previewOnly) return;
    if (lookPointerId.current !== null) return;
    e.preventDefault();
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editingLayout || previewOnly) return;
    if (e.pointerId !== lookPointerId.current) return;
    e.preventDefault();
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    onTouchLook(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    e.preventDefault();
    lookPointerId.current = null;
  };

  // ---- Primary Fire (Right Thumb, supports drag-to-aim while firing!) ----
  const handleRightFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerDown('rightFire', e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    rightFirePointerId.current = e.pointerId;
    rightFireLast.current = { x: e.clientX, y: e.clientY };
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    setFiringRight(true);
    onTouchFire(true);
  };

  const handleRightFireMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerMove(e);
      return;
    }
    if (e.pointerId !== rightFirePointerId.current) return;
    e.preventDefault();
    const dx = e.clientX - rightFireLast.current.x;
    const dy = e.clientY - rightFireLast.current.y;
    rightFireLast.current = { x: e.clientX, y: e.clientY };
    if (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25) {
      onTouchLook(dx, dy);
    }
  };

  const handleRightFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerUp(e);
      return;
    }
    if (e.pointerId !== rightFirePointerId.current) return;
    e.preventDefault();
    rightFirePointerId.current = null;
    setFiringRight(false);
    if (leftFirePointerId.current === null) {
      onTouchFire(false);
    }
  };

  // ---- Secondary Left-Side Fire ----
  const handleLeftFireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerDown('leftFire', e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    leftFirePointerId.current = e.pointerId;
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    setFiringLeft(true);
    onTouchFire(true);
  };

  const handleLeftFireUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerUp(e);
      return;
    }
    if (e.pointerId !== leftFirePointerId.current) return;
    e.preventDefault();
    leftFirePointerId.current = null;
    setFiringLeft(false);
    if (rightFirePointerId.current === null) {
      onTouchFire(false);
    }
  };

  // ---- Context Secondary Action ----
  const handleSecondaryDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerDown('secondary', e);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    secondaryPointerId.current = e.pointerId;
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    setSecondaryHeld(true);
    onTouchSecondary(true);
  };

  const handleSecondaryUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editingLayout) {
      handleEditPointerUp(e);
      return;
    }
    if (e.pointerId !== secondaryPointerId.current) return;
    e.preventDefault();
    secondaryPointerId.current = null;
    setSecondaryHeld(false);
    onTouchSecondary(false);
  };

  const makeSimpleActionHandlers = (id: MobileControlId, action: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editingLayout) {
        handleEditPointerDown(id, e);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      action();
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editingLayout) handleEditPointerMove(e);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editingLayout) handleEditPointerUp(e);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (editingLayout) handleEditPointerUp(e);
    },
  });

  const positionedStyle = (id: MobileControlId): React.CSSProperties => {
    const p = placements[id];
    return {
      left: `${p.xPct}%`,
      top: `${p.yPct}%`,
      transform: `translate(-50%, -50%) scale(${p.scale})`,
      opacity: editingLayout ? 1 : layout.opacity,
    };
  };

  const editHighlightClass = (id: MobileControlId): string => {
    if (!editingLayout) return '';
    return selectedControl === id
      ? 'ring-[3px] ring-[#ffcf6b] ring-offset-2 ring-offset-[#092534] z-35 cursor-grab active:cursor-grabbing'
      : 'ring-1 ring-dashed ring-[#fff7dd]/60 z-30 cursor-grab';
  };

  const showControlsLayer = editingLayout || (!previewOnly && hud.alive);

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`touch-game-surface fixed inset-0 ${
        editingLayout ? 'z-45 pointer-events-auto bg-[#071c27]/55' : 'z-24 pointer-events-none'
      }`}
    >
      {/* Subtle Alignment Grid during Layout Edit Mode (no backdrop-filter) */}
      {editingLayout && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255, 223, 169, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255, 223, 169, 0.16) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
      )}

      {/* Right-Half Invisible Multi-Touch Look Surface (active during normal gameplay) */}
      {!editingLayout && !previewOnly && (
        <div
          aria-label="触控瞄准区域"
          onPointerDown={handleLookDown}
          onPointerMove={handleLookMove}
          onPointerUp={handleLookUp}
          onPointerCancel={handleLookUp}
          onLostPointerCapture={() => {
            lookPointerId.current = null;
          }}
          className="touch-game-surface pointer-events-auto fixed inset-y-0 right-0 z-0 w-[58%]"
        />
      )}

      {/* Discreet Portrait Orientation Tip (non-blocking, dismissible) */}
      {!editingLayout && !previewOnly && isPortrait && !dismissPortraitHint && (
        <button
          type="button"
          onClick={() => setDismissPortraitHint(true)}
          className="pointer-events-auto fixed left-1/2 z-30 -translate-x-1/2 rounded-full border border-[#ffcf6b]/50 bg-[#092534]/92 px-3.5 py-1 text-[11px] font-medium text-[#ffe8a3] shadow-lg whitespace-nowrap"
          style={{
            top: 'calc(max(0.55rem, env(safe-area-inset-top)) + 3.6rem)',
          }}
        >
          建议横屏游玩，视野与操控更佳 · 轻点关闭
        </button>
      )}

      {/* Top-Right Compact Mobile Utility Strip (hidden while editing layout or in lobby preview) */}
      {!editingLayout && !previewOnly && (
        <div
          className="pointer-events-auto fixed z-30 flex items-center gap-1"
          style={{
            top: 'max(0.55rem, env(safe-area-inset-top))',
            right: 'max(0.55rem, env(safe-area-inset-right))',
          }}
        >
          <button
            type="button"
            onClick={onToggleBuyMenu}
            aria-label="打开军备商店"
            className={`flex h-11 min-w-[44px] items-center justify-center gap-1 rounded-[10px] border px-2 text-xs font-bold shadow-md active:scale-95 transition-transform ${
              hud.score > 0
                ? 'border-[#ffcf6b]/80 bg-[#3a2e12]/90 text-[#ffe093]'
                : 'border-[#fff6d7]/32 bg-[#092534]/86 text-[#cfe3dc]'
            }`}
          >
            <ShoppingBagIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">商店</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleEditLayout(true)}
            aria-label="自定义按键布局"
            title="自定义按键位置与大小"
            className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#83ebc1]/55 bg-[#092534]/88 text-[#83ebc1] shadow-md active:scale-95 transition-transform"
          >
            <SlidersHorizontalIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleFullMap}
            aria-label="切换全图雷达"
            className={`flex h-11 w-11 items-center justify-center rounded-[10px] border text-xs font-bold shadow-md active:scale-95 transition-transform ${
              fullMapOpen
                ? 'border-[#ffcf6b] bg-[#ffcf6b]/25 text-[#ffcf6b]'
                : 'border-[#fff6d7]/32 bg-[#092534]/86 text-[#fff7dd]'
            }`}
          >
            <MapIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleScoreboard}
            aria-label="切换战绩榜"
            className={`flex h-11 w-11 items-center justify-center rounded-[10px] border text-xs font-bold shadow-md active:scale-95 transition-transform ${
              scoreboardOpen
                ? 'border-[#ffcf6b] bg-[#ffcf6b]/25 text-[#ffcf6b]'
                : 'border-[#fff6d7]/32 bg-[#092534]/86 text-[#fff7dd]'
            }`}
          >
            <UsersIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onRequestFullscreen}
            aria-label="全屏与沉浸模式"
            className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#fff6d7]/32 bg-[#092534]/86 text-[#fff7dd] shadow-md active:scale-95 transition-transform"
          >
            <MaximizeIcon className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onReturnToLobby}
            aria-label="返回大厅菜单"
            className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#fff6d7]/35 bg-[#092534]/88 text-[#fff7dd] shadow-md active:scale-95 transition-transform"
          >
            <PauseIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Floating Layout Editor Toolbar (compact, top-center, leaves controls fully draggable) */}
      {editingLayout && (
        <div
          className="pointer-events-auto fixed left-1/2 z-50 w-[min(94vw,430px)] -translate-x-1/2 rounded-[12px] border border-[#ffcf6b]/70 bg-[#092534]/95 px-3.5 py-2.5 shadow-2xl"
          style={{
            top: 'max(0.55rem, env(safe-area-inset-top))',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#fff7dd]">
                <span className="truncate">按键自定义 · {MOBILE_CONTROL_LABELS[selectedControl]}</span>
                <span className="rounded bg-[#ffcf6b]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#ffcf6b] shrink-0">
                  {isPortrait ? '竖屏' : '横屏'}
                </span>
              </div>
              <div className="text-[10px] text-[#b9d4cb]">
                拖动任意按键移动位置 · 点选后可调大小（横竖屏独立保存）
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onResetLayout(orientation)}
                className="min-h-[34px] rounded-[7px] border border-[#ffdfa9]/40 bg-[#123342] px-2.5 text-[11px] font-bold text-[#e2efe7] active:scale-95"
              >
                重置
              </button>
              <button
                type="button"
                onClick={() => onToggleEditLayout(false)}
                className="min-h-[34px] rounded-[7px] bg-[#ffcf6b] px-3 text-xs font-extrabold text-[#173036] active:scale-95"
              >
                完成
              </button>
            </div>
          </div>

          {/* Size + Opacity Sliders */}
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-[#fff6d7]/16 pt-2 text-[11px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[#c5dcd4] shrink-0">大小</span>
              <button
                type="button"
                aria-label="缩小按钮"
                onClick={() =>
                  updateControlPlacement(selectedControl, {
                    scale: clamp(selectedPlacement.scale - 0.1, 0.65, 1.55),
                  })
                }
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#ffdfa9]/35 bg-[#123342] text-sm font-bold text-[#fff7dd] shrink-0"
              >
                −
              </button>
              <input
                type="range"
                aria-label="按键大小"
                min={0.65}
                max={1.55}
                step={0.05}
                value={selectedPlacement.scale}
                onChange={(e) =>
                  updateControlPlacement(selectedControl, { scale: Number(e.target.value) })
                }
                className="w-full accent-[#ffcf6b]"
              />
              <button
                type="button"
                aria-label="放大按钮"
                onClick={() =>
                  updateControlPlacement(selectedControl, {
                    scale: clamp(selectedPlacement.scale + 0.1, 0.65, 1.55),
                  })
                }
                className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#ffdfa9]/35 bg-[#123342] text-sm font-bold text-[#fff7dd] shrink-0"
              >
                +
              </button>
              <span className="font-mono-num w-9 text-right font-bold text-[#ffcf6b] shrink-0">
                {Math.round(selectedPlacement.scale * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[#c5dcd4] shrink-0">透明</span>
              <input
                type="range"
                aria-label="按键透明度"
                min={0.45}
                max={1}
                step={0.05}
                value={layout.opacity}
                onChange={(e) =>
                  onChangeLayout({
                    ...layout,
                    opacity: clamp(Number(e.target.value), 0.45, 1),
                  })
                }
                className="w-full accent-[#83ebc1]"
              />
              <span className="font-mono-num w-9 text-right font-bold text-[#83ebc1] shrink-0">
                {Math.round(layout.opacity * 100)}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Independently Positioned & Scaled Tactical Controls */}
      {showControlsLayer && (
        <>
          {/* 1. Virtual Analog Joystick */}
          <div
            ref={joyBaseRef}
            aria-label="移动摇杆"
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            onLostPointerCapture={() => {
              if (!editingLayout) resetJoystick();
            }}
            style={positionedStyle('joystick')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[132px] w-[132px] items-center justify-center rounded-full border-2 shadow-xl transition-colors ${
              sprintLocked
                ? 'border-[#ffcf6b] bg-[#0d3340]/75'
                : 'border-[#ffdfa9]/48 bg-[#092534]/66'
            } ${editHighlightClass('joystick')}`}
          >
            <span
              className={`pointer-events-none absolute top-1.5 text-[9px] font-bold tracking-wider ${
                sprintLocked ? 'text-[#ffcf6b]' : 'text-[#b9d4cb]/70'
              }`}
            >
              {sprintLocked ? '冲刺' : '▲'}
            </span>
            <span className="pointer-events-none absolute bottom-1.5 text-[9px] text-[#b9d4cb]/50">▼</span>
            <span className="pointer-events-none absolute left-2 text-[9px] text-[#b9d4cb]/50">◀</span>
            <span className="pointer-events-none absolute right-2 text-[9px] text-[#b9d4cb]/50">▶</span>

            <div className="pointer-events-none h-10 w-10 rounded-full border border-[#fff6d7]/18" />

            <div
              className="pointer-events-none absolute h-[52px] w-[52px] rounded-full border-2 border-[#fff7dd]/80 shadow-lg"
              style={{
                background: sprintLocked
                  ? 'radial-gradient(circle at 35% 30%, #fff0ba, #e89c31)'
                  : 'radial-gradient(circle at 35% 30%, #ffe6a8, #c48d42)',
                transform: `translate3d(${knobOffset.x.toFixed(1)}px, ${knobOffset.y.toFixed(1)}px, 0)`,
              }}
            />
            {editingLayout && selectedControl === 'joystick' && (
              <span className="pointer-events-none absolute -top-6 rounded bg-[#ffcf6b] px-1.5 py-0.5 text-[10px] font-bold text-[#173036] whitespace-nowrap">
                摇杆 {Math.round(placements.joystick.scale * 100)}%
              </span>
            )}
          </div>

          {/* 2. Auxiliary Left Fire Button */}
          <button
            type="button"
            aria-label="左侧开火"
            onPointerDown={handleLeftFireDown}
            onPointerMove={(e) => {
              if (editingLayout) handleEditPointerMove(e);
            }}
            onPointerUp={handleLeftFireUp}
            onPointerCancel={handleLeftFireUp}
            onLostPointerCapture={() => {
              if (!editingLayout) {
                leftFirePointerId.current = null;
                setFiringLeft(false);
                if (rightFirePointerId.current === null) onTouchFire(false);
              }
            }}
            style={positionedStyle('leftFire')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-2 text-[11px] font-extrabold shadow-lg ${
              firingLeft
                ? 'border-[#fff7dd] bg-[#ff5c40]/92 text-[#fff7dd]'
                : isSuper
                  ? 'border-[#ff4d79] bg-[#4a1026]/86 text-[#ffd8e2]'
                  : 'border-[#ffcf6b]/75 bg-[#092534]/82 text-[#ffe093]'
            } ${editHighlightClass('leftFire')}`}
          >
            <CrosshairIcon className="h-4 w-4" />
            <span className="leading-none mt-0.5">{primaryLabel}</span>
          </button>

          {/* 3. Hero Primary Fire Button (drag-to-aim while firing) */}
          <button
            type="button"
            aria-label={primaryLabel}
            onPointerDown={handleRightFireDown}
            onPointerMove={handleRightFireMove}
            onPointerUp={handleRightFireUp}
            onPointerCancel={handleRightFireUp}
            onLostPointerCapture={() => {
              if (!editingLayout) {
                rightFirePointerId.current = null;
                setFiringRight(false);
                if (leftFirePointerId.current === null) onTouchFire(false);
              }
            }}
            style={positionedStyle('rightFire')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full border-[2.5px] text-sm font-black shadow-2xl ${
              firingRight
                ? 'border-[#fff7dd] bg-[#ff4f38] text-[#fff7dd]'
                : isSuper
                  ? 'border-[#ffcf6b] bg-gradient-to-b from-[#ff4d79] to-[#a81845] text-[#fff7dd]'
                  : 'border-[#ffe4a0] bg-gradient-to-b from-[#f06743] to-[#b83622] text-[#fff7dd]'
            } ${editHighlightClass('rightFire')}`}
          >
            <CrosshairIcon className="h-5 w-5" />
            <span className="mt-0.5 leading-none">{primaryLabel}</span>
          </button>

          {/* 4. Context Secondary Action (Scope / Knife Heavy / Grenade Low Throw) */}
          {showSecondary && (
            <button
              type="button"
              aria-label={secondaryLabel}
              onPointerDown={handleSecondaryDown}
              onPointerMove={(e) => {
                if (editingLayout) handleEditPointerMove(e);
              }}
              onPointerUp={handleSecondaryUp}
              onPointerCancel={handleSecondaryUp}
              onLostPointerCapture={() => {
                if (!editingLayout) {
                  secondaryPointerId.current = null;
                  setSecondaryHeld(false);
                  onTouchSecondary(false);
                }
              }}
              style={positionedStyle('secondary')}
              className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[54px] w-[54px] flex-col items-center justify-center rounded-full border-2 text-xs font-extrabold shadow-lg ${
                secondaryHeld || hud.scopeLevel > 0
                  ? 'border-[#ffcf6b] bg-[#2a7399]/92 text-[#fff7dd]'
                  : 'border-[#78d2f2]/75 bg-[#092534]/85 text-[#d6f2fc]'
              } ${editHighlightClass('secondary')}`}
            >
              <span className="leading-none">{secondaryLabel}</span>
            </button>
          )}

          {/* 5. Reload Button */}
          {showReload && (
            <button
              type="button"
              aria-label="换弹"
              {...makeSimpleActionHandlers('reload', onTouchReload)}
              style={positionedStyle('reload')}
              className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[48px] w-[48px] flex-col items-center justify-center rounded-full border text-[11px] font-bold shadow-md ${
                hud.reloading
                  ? 'border-[#ffcf6b] bg-[#ffcf6b]/25 text-[#ffcf6b]'
                  : 'border-[#ffdfa9]/55 bg-[#092534]/84 text-[#fff7dd]'
              } ${editHighlightClass('reload')}`}
            >
              <span>{hud.reloading ? '装填' : '换弹'}</span>
            </button>
          )}

          {/* 6. Four-Way Tactical Roll */}
          <button
            type="button"
            aria-label="四向翻滚"
            {...makeSimpleActionHandlers('roll', onTouchRoll)}
            style={positionedStyle('roll')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[52px] w-[52px] flex-col items-center justify-center rounded-full border border-[#83ebc1]/65 bg-[#0a3039]/86 text-[11px] font-bold text-[#c9fae5] shadow-md ${editHighlightClass('roll')}`}
          >
            <span>翻滚</span>
          </button>

          {/* 7. Jump Button */}
          <button
            type="button"
            aria-label="跳跃"
            {...makeSimpleActionHandlers('jump', onTouchJump)}
            style={positionedStyle('jump')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[52px] w-[52px] items-center justify-center rounded-full border border-[#ffdfa9]/60 bg-[#092534]/86 text-xs font-bold text-[#fff7dd] shadow-md ${editHighlightClass('jump')}`}
          >
            跳跃
          </button>

          {/* 8. Crouch Toggle */}
          <button
            type="button"
            aria-label="切换下蹲"
            {...makeSimpleActionHandlers('crouch', onToggleCrouch)}
            style={positionedStyle('crouch')}
            className={`touch-game-surface pointer-events-auto fixed z-25 flex h-[48px] w-[48px] items-center justify-center rounded-full border text-[11px] font-bold shadow-md ${
              hud.crouching
                ? 'border-[#ffcf6b] bg-[#ffcf6b] text-[#173036]'
                : 'border-[#ffdfa9]/50 bg-[#092534]/84 text-[#e2efe7]'
            } ${editHighlightClass('crouch')}`}
          >
            下蹲
          </button>
        </>
      )}
    </div>
  );
}
