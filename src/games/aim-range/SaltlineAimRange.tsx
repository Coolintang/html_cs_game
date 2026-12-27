import { useEffect, useMemo, useRef, useState } from 'react';
import {
  UnifiedMobileControls,
  useGlobalTouchMode,
  type MobileControlProfile,
} from '../../platform/mobile';
import { WEAPONS, type WeaponKey } from '../../game/types';
import {
  AimRangeEngine,
  RANGE_WEAPONS,
  type RangeHudSnapshot,
  type RangeModeId,
} from './AimRangeEngine';

interface SaltlineAimRangeProps {
  onExitToPlatform: () => void;
}

const MODE_META: Array<{ id: RangeModeId; label: string; desc: string }> = [
  { id: 'grid', label: '定位速射', desc: '60 秒五靶快速定位与爆头连击' },
  { id: 'strafe', label: '移动跟枪', desc: '60 秒滑轨横移目标跟枪与提前量' },
  { id: 'sniper', label: '屏息狙击', desc: '远距高精度狙击 · Shift 3 秒屏息' },
  { id: 'free', label: '自由压枪', desc: '无限时切换枪械与 18M 弹道墙压枪' },
];

const INITIAL_HUD: RangeHudSnapshot = {
  mode: 'grid',
  weaponKey: 'ak47',
  weaponName: WEAPONS.ak47.name,
  ammo: WEAPONS.ak47.magSize,
  magSize: WEAPONS.ak47.magSize,
  reloading: false,
  running: false,
  finished: false,
  pointerLocked: false,
  timeLeft: 60,
  score: 0,
  bestScore: 0,
  hits: 0,
  shots: 0,
  kills: 0,
  headshots: 0,
  streak: 0,
  maxStreak: 0,
  scopeLevel: 0,
  breathActive: false,
  breathRatio: 1,
  breathCooldown: false,
  hitMarkerKind: 'none',
  hitMarkerAlpha: 0,
  lastCallout: '点击画面锁定视角 · 左键射击 · 右键开镜 · Shift 屏息',
  sensitivity: 0.0021,
};

export function SaltlineAimRange({ onExitToPlatform }: SaltlineAimRangeProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AimRangeEngine | null>(null);
  const [hud, setHud] = useState<RangeHudSnapshot>(INITIAL_HUD);
  const { touchControlsActive } = useGlobalTouchMode();
  const [dockCollapsed, setDockCollapsed] = useState(() => touchControlsActive);

  useEffect(() => {
    if (touchControlsActive) {
      setDockCollapsed(true);
    }
  }, [touchControlsActive]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new AimRangeEngine(el, (snap) => setHud(snap));
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const accuracy = hud.shots > 0 ? Math.round((hud.hits / hud.shots) * 100) : 0;
  const hsRate = hud.kills > 0 ? Math.round((hud.headshots / hud.kills) * 100) : 0;
  const isSniperScoped = Boolean(WEAPONS[hud.weaponKey].canScope) && hud.scopeLevel > 0;

  const mobileProfile = useMemo<MobileControlProfile>(
    () => ({
      gameId: 'aim-range',
      title: '盐线靶场',
      preferLandscape: true,
      showLookSurface: true,
      lookSurfaceStartPct: 26,
      onLook: (dx, dy) => engineRef.current?.addTouchLook(dx, dy),
      onReleaseAll: () => engineRef.current?.resetTouchInputs(),
      joysticks: [
        {
          id: 'strafe',
          label: '横移',
          defaultLandscape: { xPct: 12, yPct: 76, scale: 0.92 },
          defaultPortrait: { xPct: 18, yPct: 84, scale: 0.88 },
          onChange: (x) => engineRef.current?.setTouchMoveX(x),
        },
      ],
      actions: [
        {
          id: 'fire',
          label: '开火',
          subLabel: hud.reloading ? '换弹' : `${hud.ammo}/${hud.magSize}`,
          kind: 'hold',
          variant: 'danger',
          size: 'hero',
          dragToAim: true,
          defaultLandscape: { xPct: 88, yPct: 68, scale: 1 },
          defaultPortrait: { xPct: 82, yPct: 80, scale: 0.96 },
          onPress: () => engineRef.current?.setTouchFire(true),
          onRelease: () => engineRef.current?.setTouchFire(false),
        },
        {
          id: 'fire_left',
          label: '射击',
          kind: 'hold',
          variant: 'danger',
          size: 'lg',
          defaultLandscape: { xPct: 14, yPct: 50, scale: 0.95 },
          defaultPortrait: { xPct: 18, yPct: 66, scale: 0.92 },
          onPress: () => engineRef.current?.setTouchFire(true),
          onRelease: () => engineRef.current?.setTouchFire(false),
        },
        {
          id: 'scope',
          label: hud.scopeLevel === 0 ? '开镜' : hud.scopeLevel === 1 ? '倍镜' : '关镜',
          kind: 'tap',
          variant: 'primary',
          size: 'lg',
          active: hud.scopeLevel > 0,
          defaultLandscape: { xPct: 76, yPct: 76, scale: 0.94 },
          defaultPortrait: { xPct: 62, yPct: 83, scale: 0.9 },
          onTap: () => engineRef.current?.toggleTouchScope(),
        },
        {
          id: 'breath',
          label: '屏息',
          subLabel: `${Math.round(hud.breathRatio * 100)}%`,
          kind: 'hold',
          variant: 'accent',
          size: 'md',
          visible: hud.scopeLevel > 0,
          active: hud.breathActive,
          disabled: hud.breathCooldown,
          defaultLandscape: { xPct: 76, yPct: 56, scale: 0.94 },
          defaultPortrait: { xPct: 62, yPct: 69, scale: 0.9 },
          onPress: () => engineRef.current?.setTouchBreathHold(true),
          onRelease: () => engineRef.current?.setTouchBreathHold(false),
        },
        {
          id: 'reload',
          label: '换弹',
          kind: 'tap',
          variant: 'amber',
          size: 'md',
          defaultLandscape: { xPct: 89, yPct: 46, scale: 0.92 },
          defaultPortrait: { xPct: 85, yPct: 64, scale: 0.9 },
          onTap: () => engineRef.current?.triggerTouchReload(),
        },
        {
          id: 'next_weapon',
          label: '切枪',
          subLabel: WEAPONS[hud.weaponKey].name.split(' ')[0],
          kind: 'tap',
          variant: 'neutral',
          size: 'sm',
          defaultLandscape: { xPct: 65, yPct: 78, scale: 0.92 },
          defaultPortrait: { xPct: 42, yPct: 84, scale: 0.88 },
          onTap: () => {
            const idx = RANGE_WEAPONS.indexOf(hud.weaponKey);
            const next = RANGE_WEAPONS[(idx + 1) % RANGE_WEAPONS.length];
            engineRef.current?.setWeapon(next);
          },
        },
        {
          id: 'clear_holes',
          label: '清弹孔',
          kind: 'tap',
          variant: 'neutral',
          size: 'sm',
          visible: hud.mode === 'free',
          defaultLandscape: { xPct: 26, yPct: 82, scale: 0.9 },
          defaultPortrait: { xPct: 42, yPct: 72, scale: 0.86 },
          onTap: () => engineRef.current?.clearBulletHoles(),
        },
      ],
      utilities: [
        {
          id: 'dock',
          label: dockCollapsed ? '模式/枪械' : '藏控制台',
          active: !dockCollapsed,
          onClick: () => setDockCollapsed((v) => !v),
        },
        {
          id: 'restart',
          label: '重开',
          onClick: () => engineRef.current?.resetRound(true),
        },
      ],
    }),
    [hud, dockCollapsed],
  );

  return (
    <div
      className="touch-game-surface relative w-screen overflow-hidden bg-[#0a141d] text-[#f2ebd8] select-none"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="h-full w-full cursor-crosshair" />

      {/* Sniper Scope Optical Overlay */}
      {isSniperScoped && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, rgba(0,0,0,0) 31%, rgba(6,10,14,0.94) 36%, rgba(4,7,10,0.99) 100%)',
            }}
          />
          <div className="relative h-[68vmin] w-[68vmin] rounded-full border border-[#d7e6ee]/45">
            <div className="absolute inset-x-0 top-1/2 h-[1px] bg-[#101820]/90" />
            <div className="absolute inset-y-0 left-1/2 w-[1px] bg-[#101820]/90" />
            <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ff5436]" />
          </div>
          {/* Shift Breath-Hold Gauge */}
          <div className="absolute bottom-[18%] flex flex-col items-center gap-1.5">
            <div className="text-xs font-semibold tracking-wider text-[#e8f0f6]">
              {hud.breathActive
                ? '屏息稳准中'
                : hud.breathCooldown
                  ? '换气恢复中'
                  : '按住 Shift 屏息（最多 3 秒）'}
            </div>
            <div className="h-1.5 w-40 overflow-hidden rounded-full bg-[#0d1720]/85 border border-white/15">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(hud.breathRatio * 100)}%`,
                  backgroundColor: hud.breathCooldown
                    ? '#e06348'
                    : hud.breathActive
                      ? '#7ae8bd'
                      : '#ffcf6b',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Standard Dynamic Crosshair & Hitmarker */}
      {!isSniperScoped && !hud.finished && (
        <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
          <div className="relative h-7 w-7">
            <span className="absolute left-1/2 top-0 h-2 w-[2px] -translate-x-1/2 bg-[#7ae8bd]" />
            <span className="absolute bottom-0 left-1/2 h-2 w-[2px] -translate-x-1/2 bg-[#7ae8bd]" />
            <span className="absolute left-0 top-1/2 h-[2px] w-2 -translate-y-1/2 bg-[#7ae8bd]" />
            <span className="absolute right-0 top-1/2 h-[2px] w-2 -translate-y-1/2 bg-[#7ae8bd]" />
            <span className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#fff7dd]" />
            {hud.hitMarkerAlpha > 0.02 && (
              <svg
                viewBox="0 0 28 28"
                className="absolute inset-0 h-full w-full"
                style={{ opacity: hud.hitMarkerAlpha }}
                aria-hidden="true"
              >
                <g
                  stroke={hud.hitMarkerKind === 'head' ? '#ff4f3a' : '#fff8e2'}
                  strokeWidth={hud.hitMarkerKind === 'head' ? 2.6 : 1.8}
                  strokeLinecap="round"
                >
                  <line x1="5" y1="5" x2="10" y2="10" />
                  <line x1="23" y1="5" x2="18" y2="10" />
                  <line x1="5" y1="23" x2="10" y2="18" />
                  <line x1="23" y1="23" x2="18" y2="18" />
                </g>
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Compact Top Telemetry Strip (No backdrop-blur over WebGL) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto flex items-center gap-3 rounded-[10px] border border-[#f2ebd8]/16 bg-[#0b151f]/90 px-3.5 py-2">
          <button
            type="button"
            onClick={onExitToPlatform}
            className="rounded-[6px] border border-[#f2ebd8]/20 bg-[#152432] px-2.5 py-1 text-xs font-semibold text-[#e6dec8] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] transition-colors cursor-pointer whitespace-nowrap"
          >
            返回大厅
          </button>
          <div className="h-4 w-[1px] bg-[#f2ebd8]/15" aria-hidden="true" />
          <div className="flex items-baseline gap-2">
            <span className="font-serif-display text-sm font-black tracking-wide text-[#fff7dd] whitespace-nowrap">
              盐线靶场
            </span>
            <span className="hidden sm:inline text-xs text-[#9cb1bf] whitespace-nowrap">
              {MODE_META.find((m) => m.id === hud.mode)?.label}
            </span>
          </div>
        </div>

        {/* Center Live Score / Timer Readout */}
        <div className="flex items-center gap-4 sm:gap-6 rounded-[10px] border border-[#f2ebd8]/16 bg-[#0b151f]/90 px-4 py-2 text-xs">
          <div className="text-center">
            <div className="text-[11px] text-[#9cb1bf]">得分</div>
            <div className="font-mono-num tabular-nums text-base font-extrabold text-[#ffcf6b]">
              {hud.score}
            </div>
          </div>
          <div className="h-6 w-[1px] bg-[#f2ebd8]/12" aria-hidden="true" />
          <div className="text-center">
            <div className="text-[11px] text-[#9cb1bf]">{hud.mode === 'free' ? '击破' : '倒计时'}</div>
            <div className="font-mono-num tabular-nums text-base font-extrabold text-[#fff7dd]">
              {hud.mode === 'free' ? hud.kills : `${Math.ceil(hud.timeLeft)}s`}
            </div>
          </div>
          <div className="h-6 w-[1px] bg-[#f2ebd8]/12" aria-hidden="true" />
          <div className="hidden sm:block text-center">
            <div className="text-[11px] text-[#9cb1bf]">命中 / 爆头</div>
            <div className="font-mono-num tabular-nums text-sm font-bold text-[#83ebc1]">
              {accuracy}% / {hsRate}%
            </div>
          </div>
          <div className="hidden md:block text-center">
            <div className="text-[11px] text-[#9cb1bf]">历史最高</div>
            <div className="font-mono-num tabular-nums text-sm font-bold text-[#c6d4de]">
              {hud.bestScore}
            </div>
          </div>
        </div>

        {/* Right Weapon Ammo Readout */}
        <div className="rounded-[10px] border border-[#f2ebd8]/16 bg-[#0b151f]/90 px-3.5 py-2 text-right">
          <div className="text-[11px] text-[#9cb1bf] whitespace-nowrap">{hud.weaponName}</div>
          <div className="font-mono-num tabular-nums text-base font-extrabold text-[#fff7dd]">
            {hud.reloading ? '换弹中...' : `${hud.ammo} / ${hud.magSize}`}
          </div>
        </div>
      </header>

      {/* Subtle Feedback Line */}
      <div className="pointer-events-none fixed left-1/2 top-[76px] z-20 -translate-x-1/2">
        <div className="rounded-[7px] bg-[#0b151f]/78 px-3 py-1 text-xs text-[#dce6ec] whitespace-nowrap">
          {hud.lastCallout}
        </div>
      </div>

      {/* Round Finished Summary Modal */}
      {hud.finished && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f17]/78 p-4">
          <div className="w-full max-w-md rounded-[14px] border border-[#ffcf6b]/40 bg-[#0d1a26] p-6 shadow-2xl">
            <div className="text-xs font-semibold text-[#83ebc1]">
              {MODE_META.find((m) => m.id === hud.mode)?.label} · 训练结算
            </div>
            <h2 className="font-serif-display mt-1 text-2xl font-black text-[#fff7dd]">
              本轮得分 {hud.score}
            </h2>
            <p className="mt-1 text-xs text-[#9cb1bf]">
              当前模式最高纪录：<span className="font-mono-num tabular-nums text-[#ffcf6b]">{hud.bestScore}</span>
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-[8px] border border-[#f2ebd8]/12 bg-[#112231] p-3">
                <div className="text-[#9cb1bf]">击破靶数</div>
                <div className="mt-1 font-mono-num tabular-nums text-lg font-bold text-[#fff7dd]">{hud.kills}</div>
              </div>
              <div className="rounded-[8px] border border-[#f2ebd8]/12 bg-[#112231] p-3">
                <div className="text-[#9cb1bf]">命中率</div>
                <div className="mt-1 font-mono-num tabular-nums text-lg font-bold text-[#83ebc1]">{accuracy}%</div>
              </div>
              <div className="rounded-[8px] border border-[#f2ebd8]/12 bg-[#112231] p-3">
                <div className="text-[#9cb1bf]">爆头率</div>
                <div className="mt-1 font-mono-num tabular-nums text-lg font-bold text-[#ffcf6b]">{hsRate}%</div>
              </div>
              <div className="rounded-[8px] border border-[#f2ebd8]/12 bg-[#112231] p-3">
                <div className="text-[#9cb1bf]">最高连击</div>
                <div className="mt-1 font-mono-num tabular-nums text-lg font-bold text-[#fff7dd]">{hud.maxStreak}</div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onExitToPlatform}
                className="rounded-[8px] border border-[#f2ebd8]/20 bg-[#152432] px-4 py-2 text-xs font-semibold text-[#dce6ec] hover:border-[#f2ebd8]/45 cursor-pointer"
              >
                返回游戏平台
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startRound()}
                className="rounded-[8px] border-b-[2px] border-[#b87d36] bg-[#ffcf6b] px-5 py-2 text-xs font-extrabold text-[#162830] hover:bg-[#ffe093] cursor-pointer"
              >
                再来一局
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Platform Mobile Touch Controls */}
      <UnifiedMobileControls profile={mobileProfile} enabled={!hud.finished} />

      {/* Collapsible Unified Bottom Control Dock (Zero Viewport Occlusion) */}
      <div className="fixed bottom-4 left-1/2 z-40 flex w-[min(920px,95vw)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1.5 rounded-t-[7px] border border-[#f2ebd8]/16 bg-[#0b151f]/90 px-3 py-1 text-[11px] font-semibold text-[#c6d4de] hover:text-[#ffcf6b] cursor-pointer whitespace-nowrap"
        >
          {dockCollapsed ? '展开靶场控制台' : '收起控制台'}
        </button>

        {!dockCollapsed && (
          <div className="w-full rounded-[12px] border border-[#f2ebd8]/16 bg-[#0b151f]/92 px-3.5 py-2.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Mode Selector */}
              <div className="flex flex-wrap items-center gap-1">
                {MODE_META.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => engineRef.current?.setMode(m.id)}
                    className={`rounded-[6px] px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      hud.mode === m.id
                        ? 'bg-[#ffcf6b] text-[#162830]'
                        : 'bg-[#13212f] text-[#c6d4de] hover:bg-[#1c2f42] hover:text-[#fff7dd]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Weapon Quick Switcher (1-6) */}
              <div className="flex flex-wrap items-center gap-1">
                {RANGE_WEAPONS.map((wk: WeaponKey, idx) => (
                  <button
                    key={wk}
                    type="button"
                    onClick={() => engineRef.current?.setWeapon(wk)}
                    className={`rounded-[6px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      hud.weaponKey === wk
                        ? 'border border-[#83ebc1] bg-[#123338] text-[#83ebc1]'
                        : 'border border-[#f2ebd8]/12 bg-[#101c28] text-[#b5c7d3] hover:text-[#fff7dd]'
                    }`}
                  >
                    {idx + 1}. {WEAPONS[wk].name.split(' ')[0]}
                  </button>
                ))}
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-2">
                {hud.mode === 'free' && (
                  <button
                    type="button"
                    onClick={() => engineRef.current?.clearBulletHoles()}
                    className="rounded-[6px] border border-[#f2ebd8]/18 bg-[#152432] px-2.5 py-1.5 text-xs font-semibold text-[#dce6ec] hover:border-[#83ebc1]/60 cursor-pointer whitespace-nowrap"
                  >
                    清空弹孔 (C)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => engineRef.current?.resetRound(false)}
                  className="rounded-[6px] border border-[#f2ebd8]/18 bg-[#152432] px-2.5 py-1.5 text-xs font-semibold text-[#dce6ec] hover:border-[#ffcf6b]/60 cursor-pointer whitespace-nowrap"
                >
                  重置
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.startRound()}
                  className="rounded-[6px] border-b-[2px] border-[#b87d36] bg-[#ffcf6b] px-3 py-1.5 text-xs font-extrabold text-[#162830] hover:bg-[#ffe093] cursor-pointer whitespace-nowrap"
                >
                  {hud.pointerLocked ? '重新开始' : '锁定视角开练'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
