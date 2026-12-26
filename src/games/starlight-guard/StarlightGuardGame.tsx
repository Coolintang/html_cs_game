import React, { useEffect, useRef, useState } from 'react';
import { StarlightEngine } from './StarlightEngine';
import {
  FORM_MODIFIERS,
  STARLIGHT_UNITS,
  getUnitSpec,
  type StarlightHudSnapshot,
  type UnitChassisId,
} from './starlightTypes';

interface StarlightGuardGameProps {
  onExitToPlatform: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const PROPULSION_LABEL: Record<StarlightHudSnapshot['propulsionState'], string> = {
  drift: '太空惯性飘浮',
  spooling: '推进器预热准备',
  cruise: '推力就绪 · 巡航',
  afterburner: '加力推进冲刺',
};

export const StarlightGuardGame: React.FC<StarlightGuardGameProps> = ({ onExitToPlatform }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StarlightEngine | null>(null);
  const [hud, setHud] = useState<StarlightHudSnapshot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopToast, setShopToast] = useState<string | null>(null);
  const touchLookRef = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new StarlightEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setShopOpen(shopOpen);
  }, [shopOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyB') {
        setShopOpen((prev) => !prev);
      } else if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'Escape' && shopOpen) {
        setShopOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shopOpen]);

  const handleBuyOrEquip = (id: UnitChassisId) => {
    const res = engineRef.current?.purchaseOrEquipUnit(id);
    if (!res) return;
    setShopToast(res.message);
    window.setTimeout(() => setShopToast(null), 2400);
  };

  const currentSpec = hud ? getUnitSpec(hud.chassisId) : STARLIGHT_UNITS[0];
  const formMod = hud ? FORM_MODIFIERS[hud.form] : FORM_MODIFIERS.mecha;
  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100)) : 100;
  const shieldPct = hud
    ? Math.max(0, Math.min(100, (hud.shield / Math.max(1, hud.maxShield)) * 100))
    : 100;
  const energyPct = hud
    ? Math.max(0, Math.min(100, (hud.energy / Math.max(1, hud.maxEnergy)) * 100))
    : 100;

  return (
    <div
      className="relative w-full overflow-hidden bg-[#030712] text-slate-100 select-none"
      style={{ height: 'var(--app-h, 100vh)' }}
      onTouchStart={(e) => {
        if (shopOpen) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.clientX > window.innerWidth * 0.42 && !touchLookRef.current) {
            touchLookRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
          }
        }
      }}
      onTouchMove={(e) => {
        if (!touchLookRef.current) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === touchLookRef.current.id) {
            const dx = t.clientX - touchLookRef.current.x;
            const dy = t.clientY - touchLookRef.current.y;
            touchLookRef.current.x = t.clientX;
            touchLookRef.current.y = t.clientY;
            engineRef.current?.setTouchInput({ lookDeltaX: dx, lookDeltaY: dy });
          }
        }
      }}
      onTouchEnd={(e) => {
        const activeLook = touchLookRef.current;
        if (!activeLook) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          if (e.changedTouches[i].identifier === activeLook.id) {
            touchLookRef.current = null;
            break;
          }
        }
      }}
    >
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 z-0" />

      {/* Subtle Red Hit Vignette */}
      {hud && hud.damageFlash > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            boxShadow: `inset 0 0 95px rgba(244, 63, 94, ${hud.damageFlash * 0.65})`,
          }}
        />
      )}

      {/* 3D Projected World Waypoints & Enemy Brackets */}
      {hud && hud.phase === 'playing' && !shopOpen && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {hud.markers.map((m) => {
            const left = `${m.x * 100}%`;
            const top = `${m.y * 100}%`;
            if (m.kind === 'point') {
              const colorClass = m.contested
                ? 'border-amber-400 text-amber-300 bg-[#071022]/85'
                : m.owner === 'blue'
                  ? 'border-sky-400 text-sky-300 bg-[#071022]/85'
                  : m.owner === 'red'
                    ? 'border-rose-500 text-rose-300 bg-[#190912]/85'
                    : 'border-slate-400 text-slate-200 bg-[#071022]/80';
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div
                    className={`w-7 h-7 rotate-45 border-2 flex items-center justify-center ${colorClass}`}
                  >
                    <span className="-rotate-45 text-xs font-bold tabular-nums">{m.label}</span>
                  </div>
                  <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-200 drop-shadow">
                    {m.subLabel}
                    {m.contested ? ' 争夺' : ''}
                  </span>
                </div>
              );
            }
            if (m.kind === 'base') {
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div className="px-2 py-0.5 border border-sky-400/80 bg-[#061326]/85 text-[11px] font-semibold text-sky-200 whitespace-nowrap">
                    {m.label} · {m.subLabel}
                  </div>
                </div>
              );
            }
            // Enemy target bracket
            const isAce = m.kind === 'enemy_ace';
            return (
              <div
                key={m.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                style={{ left, top }}
              >
                {isAce && (
                  <span className="text-[10px] font-semibold text-rose-300 whitespace-nowrap mb-0.5">
                    {m.label} · {m.distance}m
                  </span>
                )}
                <div
                  className={`${
                    isAce ? 'w-7 h-7 border-2 border-rose-400' : 'w-4 h-4 border border-rose-400/85'
                  } rotate-45`}
                />
                {m.hpRatio !== undefined && (
                  <div className="mt-1 w-9 h-1 bg-slate-900/90 overflow-hidden">
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Center Dual-Form Crosshair & Hit Marker */}
      {hud && hud.phase === 'playing' && !shopOpen && hud.respawnTimer <= 0 && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="relative w-24 h-24 flex items-center justify-center">
            {hud.form === 'mecha' ? (
              <svg viewBox="0 0 96 96" className="w-20 h-20">
                <path
                  d="M28 32 L28 24 L36 24 M68 32 L68 24 L60 24 M28 64 L28 72 L36 72 M68 64 L68 72 L60 72"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.8"
                  opacity="0.88"
                />
                <line x1="48" y1="34" x2="48" y2="42" stroke="#e0f2fe" strokeWidth="1.6" />
                <line x1="48" y1="54" x2="48" y2="62" stroke="#e0f2fe" strokeWidth="1.6" />
                <line x1="34" y1="48" x2="42" y2="48" stroke="#e0f2fe" strokeWidth="1.6" />
                <line x1="54" y1="48" x2="62" y2="48" stroke="#e0f2fe" strokeWidth="1.6" />
                <circle cx="48" cy="48" r="2" fill="#38bdf8" />
              </svg>
            ) : (
              <svg viewBox="0 0 96 96" className="w-24 h-24">
                <circle
                  cx="48"
                  cy="48"
                  r="22"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="1.4"
                  strokeDasharray="10 8"
                  opacity="0.82"
                />
                <path
                  d="M16 48 L34 48 M62 48 L80 48 M48 22 L48 34 M48 62 L48 74"
                  stroke="#67e8f9"
                  strokeWidth="1.6"
                />
                <circle cx="48" cy="48" r="2.2" fill="#f8fafc" />
              </svg>
            )}

            {/* Hit Marker X */}
            {hud.hitFlash > 0.05 && (
              <svg
                viewBox="0 0 64 64"
                className="absolute w-10 h-10"
                style={{ opacity: hud.hitFlash }}
              >
                <path
                  d="M18 18 L27 27 M46 18 L37 27 M18 46 L27 37 M46 46 L37 37"
                  stroke="#fbbf24"
                  strokeWidth="2.6"
                  strokeLinecap="square"
                />
              </svg>
            )}
          </div>
          {hud.overheated && (
            <div className="absolute mt-24 text-xs font-semibold tracking-wider text-rose-300 bg-[#1a0912]/90 px-3 py-1 border border-rose-500/70">
              武器过热 · 按 R 紧急散热
            </div>
          )}
        </div>
      )}

      {/* Top Bar: Left Identity/Exit | Center 3 Resource Points | Right Orbital Radar */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-30 flex items-start justify-between gap-3">
        {/* Top-Left: Return + Score/Credits */}
        <div className="pointer-events-auto flex flex-col gap-2">
          <div className="flex items-center gap-3 bg-[#060d1c]/90 border border-slate-700/80 px-3.5 py-2">
            <button
              type="button"
              onClick={onExitToPlatform}
              className="text-xs font-semibold text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              ← 返回平台
            </button>
            <span className="text-slate-600" aria-hidden="true">
              |
            </span>
            <span className="text-sm font-bold tracking-wide text-sky-300 whitespace-nowrap shrink-0">
              星空守卫
            </span>
            <span className="text-slate-600" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-300 whitespace-nowrap shrink-0">
              {hud ? formatClock(hud.elapsedSec) : '00:00'}
            </span>
          </div>

          {hud && (
            <div className="bg-[#060d1c]/88 border border-slate-700/70 px-3.5 py-2 text-xs flex items-center gap-3">
              <div>
                <div className="text-[11px] text-slate-400">可用积分</div>
                <div className="text-base font-bold font-mono tabular-nums text-amber-300">
                  {hud.credits}
                </div>
              </div>
              <span className="text-slate-700" aria-hidden="true">
                /
              </span>
              <div className="text-[11px] text-slate-300 space-y-0.5 tabular-nums">
                <div>
                  太空兵击杀 <span className="font-mono font-semibold text-sky-300">{hud.trooperKills}</span>
                  <span className="text-slate-500"> (+50)</span>
                </div>
                <div>
                  王牌击毁 <span className="font-mono font-semibold text-amber-300">{hud.aceKills}</span>
                  <span className="text-slate-500"> (+180)</span>
                </div>
              </div>
            </div>
          )}

          {/* Live Kill / Conquest Feed */}
          {hud && hud.killFeed.length > 0 && (
            <div className="hidden md:flex flex-col gap-1 max-w-[300px]">
              {hud.killFeed.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className={`px-2.5 py-1 text-[11px] bg-[#060d1c]/85 border ${
                    item.accent === 'gold'
                      ? 'border-amber-400/50 text-amber-200'
                      : item.accent === 'red'
                        ? 'border-rose-500/50 text-rose-200'
                        : item.accent === 'blue'
                          ? 'border-sky-400/50 text-sky-200'
                          : 'border-cyan-400/40 text-slate-200'
                  }`}
                >
                  {item.text}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top-Center: 3 Strategic Resource Points Conquest Bar */}
        {hud && (
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 bg-[#060d1c]/90 border border-slate-700/80 px-4 py-2">
            <div className="flex items-center gap-4 text-xs">
              <span className="font-semibold text-sky-300 tabular-nums whitespace-nowrap">
                蓝方 {hud.bluePointsHeld}/3
                <span className="text-slate-400 font-normal ml-1.5">
                  兵力 {hud.blueAliveTroopers + hud.blueAliveAces + (hud.respawnTimer <= 0 ? 1 : 0)}
                </span>
              </span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">全占 3 点获胜</span>
              <span className="font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                红方 {hud.redPointsHeld}/3
                <span className="text-slate-400 font-normal ml-1.5">
                  兵力 {hud.redAliveTroopers + hud.redAliveAces}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-3">
              {hud.points.map((pt) => {
                const bluePct = pt.progress > 0 ? pt.progress : 0;
                const redPct = pt.progress < 0 ? -pt.progress : 0;
                const borderCol = pt.contested
                  ? 'border-amber-400'
                  : pt.owner === 'blue'
                    ? 'border-sky-400'
                    : pt.owner === 'red'
                      ? 'border-rose-500'
                      : 'border-slate-600';
                return (
                  <div key={pt.id} className="w-24 sm:w-28 flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={`font-bold ${
                          pt.owner === 'blue'
                            ? 'text-sky-300'
                            : pt.owner === 'red'
                              ? 'text-rose-400'
                              : 'text-slate-200'
                        }`}
                      >
                        {pt.id} 点
                      </span>
                      <span className="text-[10px] font-mono tabular-nums text-slate-400">
                        {pt.contested ? '争夺中' : `${pt.blueCount}:${pt.redCount}`}
                      </span>
                    </div>
                    <div className={`h-2 bg-slate-900 border ${borderCol} relative overflow-hidden`}>
                      {bluePct > 0 && (
                        <div
                          className="absolute left-0 top-0 bottom-0 bg-sky-400"
                          style={{ width: `${bluePct}%` }}
                        />
                      )}
                      {redPct > 0 && (
                        <div
                          className="absolute right-0 top-0 bottom-0 bg-rose-500"
                          style={{ width: `${redPct}%` }}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Top-Right: Orbital Radar Minimap */}
        {hud && (
          <div className="hidden sm:flex flex-col items-end gap-1.5">
            <div className="relative w-32 h-32 rounded-full bg-[#060d1c]/90 border border-slate-700/80 overflow-hidden">
              {/* Radar crosshairs & rings */}
              <div className="absolute inset-4 rounded-full border border-slate-700/50" />
              <div className="absolute inset-9 rounded-full border border-slate-700/40" />
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-700/45" />
              <div className="absolute top-1/2 left-0 right-0 h-px bg-slate-700/45" />

              {/* Blips */}
              {hud.radarBlips.map((b, idx) => {
                const cx = 50 + b.x * 44;
                const cy = 50 + b.z * 44;
                if (b.kind === 'point') {
                  const col =
                    b.owner === 'blue'
                      ? 'text-sky-300 border-sky-400'
                      : b.owner === 'red'
                        ? 'text-rose-400 border-rose-500'
                        : 'text-slate-200 border-slate-400';
                  return (
                    <div
                      key={`rp-${idx}`}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 border text-[9px] font-bold flex items-center justify-center bg-[#060d1c] ${col}`}
                      style={{ left: `${cx}%`, top: `${cy}%` }}
                    >
                      {b.label}
                    </div>
                  );
                }
                if (b.kind === 'base_blue' || b.kind === 'base_red') {
                  return (
                    <div
                      key={`rb-${idx}`}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 text-[8px] font-bold flex items-center justify-center ${
                        b.kind === 'base_blue' ? 'bg-sky-500 text-slate-950' : 'bg-rose-500 text-white'
                      }`}
                      style={{ left: `${cx}%`, top: `${cy}%` }}
                    >
                      {b.label}
                    </div>
                  );
                }
                const isAlly = b.kind === 'ally_ace' || b.kind === 'ally_trooper';
                const isAce = b.kind === 'ally_ace' || b.kind === 'enemy_ace';
                return (
                  <div
                    key={`ru-${idx}`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                      isAce ? 'w-2 h-2 rotate-45' : 'w-1.5 h-1.5 rounded-full'
                    } ${isAlly ? 'bg-sky-400' : 'bg-rose-500'}`}
                    style={{ left: `${cx}%`, top: `${cy}%` }}
                  />
                );
              })}

              {/* Player center triangle */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-0 h-0 border-l-[4px] border-r-[4px] border-b-[8px] border-l-transparent border-r-transparent border-b-white" />
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-300 bg-[#060d1c]/85 px-2 py-0.5 border border-slate-700/70">
              高度 {hud.altitude >= 0 ? `+${hud.altitude}` : hud.altitude}m · 速度 {hud.speed} m/s
            </div>
          </div>
        )}
      </div>

      {/* Kill / Capture Banner & Spawn Hangar Prompt */}
      <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2">
        {hud?.killBanner && (
          <div className="px-4 py-1.5 bg-[#0a162b]/92 border border-amber-400/80 text-sm font-semibold text-amber-200 whitespace-nowrap">
            {hud.killBanner}
          </div>
        )}

        {hud && hud.phase === 'playing' && hud.inBlueBase && !shopOpen && (
          <div className="pointer-events-auto flex items-center gap-3 px-4 py-1.5 bg-[#06182c]/92 border border-sky-400/80 text-xs text-sky-100">
            <span>已进入蓝方母舰机库（自动修复中）</span>
            <button
              type="button"
              onClick={() => setShopOpen(true)}
              className="px-3 py-1 bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              按 B 购置 / 更换战甲战舰
            </button>
          </div>
        )}

        {hud && hud.phase === 'playing' && !hud.pointerLocked && !shopOpen && hud.respawnTimer <= 0 && (
          <button
            type="button"
            onClick={() => engineRef.current?.requestPointerLock()}
            className="pointer-events-auto px-4 py-1.5 bg-[#081226]/90 hover:bg-[#0d1c3a] border border-sky-400/60 text-xs text-sky-200 transition-colors cursor-pointer"
          >
            点击画面锁定视角准星 · 左键射击 · F/右键切换战甲/战舰 · 空格升空 · C下沉 · Shift冲刺
          </button>
        )}
      </div>

      {/* Respawn Countdown Overlay */}
      {hud && hud.phase === 'playing' && hud.respawnTimer > 0 && !shopOpen && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/60">
          <div className="bg-[#071124] border border-slate-700 px-8 py-6 text-center max-w-md">
            <div className="text-xs text-rose-400 font-semibold">机体受损 · 紧急弹射返航</div>
            <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-white">
              {hud.respawnTimer.toFixed(1)}s
            </div>
            <p className="mt-2 text-xs text-slate-300">
              正在蓝方母舰机库重新整备，等待期间可按 B 打开机库用积分购置更强战甲/战舰。
            </p>
            <button
              type="button"
              onClick={() => setShopOpen(true)}
              className="mt-4 px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              打开机库购置战甲/战舰 (积分 {hud.credits})
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Mid-Viewport Clutter) */}
      {hud && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center w-[min(960px,95vw)]">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto px-3 py-1 bg-[#060d1c]/92 border border-b-0 border-slate-700/80 text-[11px] text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
          >
            {dockCollapsed ? '▴ 展开驾驶舱面板 (H)' : '▾ 收起面板 (H)'}
          </button>

          {!dockCollapsed && (
            <div className="pointer-events-auto w-full bg-[#060d1c]/92 border border-slate-700/80 px-4 py-3 flex flex-col gap-2.5">
              {/* Row 1: Unit Status, Dual-Form Readout, Vital Bars, Propulsion Spool */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Active Chassis & Form */}
                <div className="md:col-span-3 flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white whitespace-nowrap">
                      {currentSpec.code} {currentSpec.name}
                    </span>
                  </div>
                  <div className="text-[11px] text-sky-300 mt-0.5">
                    {formMod.label} ·{' '}
                    {hud.form === 'mecha' ? '防御+28% / 攻击×1.52' : '移速×1.62 / 攻速×1.85'}
                  </div>
                </div>

                {/* Shield + Hull + Thruster Energy Bars */}
                <div className="md:col-span-5 grid grid-cols-3 gap-2.5 text-[11px] font-mono tabular-nums">
                  <div>
                    <div className="flex justify-between text-sky-300 mb-0.5">
                      <span>护盾</span>
                      <span>
                        {hud.shield}/{hud.maxShield}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-900 border border-slate-700">
                      <div className="h-full bg-sky-400" style={{ width: `${shieldPct}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-emerald-300 mb-0.5">
                      <span>装甲</span>
                      <span>
                        {hud.hp}/{hud.maxHp}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-900 border border-slate-700">
                      <div className="h-full bg-emerald-400" style={{ width: `${hpPct}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-amber-300 mb-0.5">
                      <span>冲刺推力</span>
                      <span>{hud.energy}%</span>
                    </div>
                    <div className="h-2 bg-slate-900 border border-slate-700">
                      <div className="h-full bg-amber-400" style={{ width: `${energyPct}%` }} />
                    </div>
                  </div>
                </div>

                {/* Propulsion Readiness & Weapon Heat */}
                <div className="md:col-span-4 grid grid-cols-2 gap-2.5 text-[11px]">
                  <div>
                    <div className="flex justify-between text-cyan-200 mb-0.5">
                      <span className="truncate">{PROPULSION_LABEL[hud.propulsionState]}</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(hud.propulsionSpool * 100)}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-900 border border-slate-700">
                      <div
                        className={`h-full ${
                          hud.propulsionState === 'afterburner' ? 'bg-amber-400' : 'bg-cyan-400'
                        }`}
                        style={{ width: `${Math.round(hud.propulsionSpool * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-slate-300 mb-0.5">
                      <span>炮管热量</span>
                      <span className="font-mono tabular-nums">{hud.weaponHeat}%</span>
                    </div>
                    <div className="h-2 bg-slate-900 border border-slate-700">
                      <div
                        className={`h-full ${hud.overheated ? 'bg-rose-500' : 'bg-orange-400'}`}
                        style={{ width: `${hud.weaponHeat}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 2: Interactive Action Buttons + Key Hints */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleForm()}
                    className={`px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      hud.form === 'mecha'
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200 hover:bg-sky-500/30'
                        : 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500/30'
                    }`}
                  >
                    切换形态：{hud.form === 'mecha' ? '战甲 → 战舰' : '战舰 → 战甲'} (F)
                  </button>

                  <button
                    type="button"
                    onClick={() => setShopOpen(true)}
                    className={`px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      hud.inBlueBase
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 hover:bg-emerald-500/30'
                        : 'bg-slate-800/80 border-slate-600 text-slate-200 hover:border-slate-400'
                    }`}
                  >
                    出生点机库 / 购置战甲 (B)
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.warpToBlueBase()}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-800/80 border border-slate-600 text-slate-200 hover:border-sky-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    跃迁回出生点 (G)
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleCameraMode()}
                    className="px-3 py-1.5 text-xs font-medium bg-slate-800/80 border border-slate-600 text-slate-200 hover:border-sky-400 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    视角：{hud.cameraMode === 'third' ? '第三人称' : '第一人称'} (V)
                  </button>

                  <button
                    type="button"
                    onClick={() => engineRef.current?.toggleMute()}
                    className="px-2.5 py-1.5 text-xs font-medium bg-slate-800/80 border border-slate-600 text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                  >
                    {hud.muted ? '音效：关 (M)' : '音效：开 (M)'}
                  </button>
                </div>

                <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-400 whitespace-nowrap">
                  <span>WASD 推进</span>
                  <span>·</span>
                  <span>空格 升空</span>
                  <span>·</span>
                  <span>C 下沉</span>
                  <span>·</span>
                  <span>Shift 冲刺</span>
                  <span>·</span>
                  <span>R 散热</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mobile Touch Controls */}
      {hud && hud.phase === 'playing' && !shopOpen && (
        <div className="md:hidden pointer-events-none fixed bottom-28 left-3 right-3 z-20 flex items-end justify-between">
          <div className="pointer-events-auto grid grid-cols-3 gap-1.5 w-32">
            <div />
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ moveY: 1 })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ moveY: 0 })}
              className="h-10 bg-[#07142b]/85 border border-slate-600 text-xs font-bold text-sky-200"
            >
              W
            </button>
            <div />
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ moveX: -1 })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ moveX: 0 })}
              className="h-10 bg-[#07142b]/85 border border-slate-600 text-xs font-bold text-sky-200"
            >
              A
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ moveY: -1 })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ moveY: 0 })}
              className="h-10 bg-[#07142b]/85 border border-slate-600 text-xs font-bold text-sky-200"
            >
              S
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ moveX: 1 })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ moveX: 0 })}
              className="h-10 bg-[#07142b]/85 border border-slate-600 text-xs font-bold text-sky-200"
            >
              D
            </button>
          </div>

          <div className="pointer-events-auto grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ ascend: true })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ ascend: false })}
              className="px-3 h-10 bg-[#07142b]/85 border border-sky-500/70 text-xs font-bold text-sky-200"
            >
              升空
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ descend: true })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ descend: false })}
              className="px-3 h-10 bg-[#07142b]/85 border border-slate-500 text-xs font-bold text-slate-200"
            >
              下沉
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ boost: true })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ boost: false })}
              className="px-3 h-10 bg-amber-500/25 border border-amber-400 text-xs font-bold text-amber-200"
            >
              冲刺
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.setTouchInput({ fire: true })}
              onTouchEnd={() => engineRef.current?.setTouchInput({ fire: false })}
              className="px-3 h-10 bg-rose-500/30 border border-rose-400 text-xs font-bold text-rose-100"
            >
              开火
            </button>
          </div>
        </div>
      )}

      {/* Spawn Base Hangar Armory Modal */}
      {shopOpen && hud && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/84 p-4">
          <div className="w-full max-w-5xl max-h-[88vh] overflow-y-auto bg-[#071124] border border-slate-700 p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-white">蓝方母舰机库 · 双形态战甲/战舰整备</h2>
                <p className="text-xs text-slate-400 mt-1">
                  击杀敌方太空兵 +50 积分 · 击毁敌方王牌战甲 +180 积分 · 占领资源点 +120 积分 · 仅限在蓝方出生点机库购置与换装
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-[11px] text-slate-400">当前可用积分</div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-amber-300">
                    {hud.credits}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShopOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  关闭机库 (B / Esc)
                </button>
              </div>
            </div>

            {!hud.inBlueBase && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-950/40 border border-amber-500/50 px-4 py-3 text-xs text-amber-200">
                <span>
                  你当前位于轨道空域（距离蓝方出生点机库 {hud.distToBlueBase}m），需返回出生点才能购置或更换机体。
                </span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.warpToBlueBase()}
                  className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
                >
                  立即跃迁返回出生点机库
                </button>
              </div>
            )}

            {shopToast && (
              <div className="px-4 py-2 bg-sky-950/80 border border-sky-400/70 text-xs text-sky-200">
                {shopToast}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {STARLIGHT_UNITS.map((unit) => {
                const owned = hud.ownedUnits.includes(unit.id);
                const equipped = hud.chassisId === unit.id;
                const canAfford = hud.credits >= unit.cost;
                return (
                  <div
                    key={unit.id}
                    className={`p-4 border flex flex-col justify-between gap-4 ${
                      equipped
                        ? 'bg-[#0b1d38] border-sky-400'
                        : 'bg-[#091529] border-slate-700/80'
                    }`}
                  >
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="text-base font-bold text-white">
                          {unit.code} {unit.name}
                        </h3>
                        <span className="text-xs font-mono tabular-nums font-semibold text-amber-300 whitespace-nowrap">
                          {unit.cost === 0 ? '初始免费' : `${unit.cost} 积分`}
                        </span>
                      </div>
                      <div className="text-xs text-sky-300 mt-0.5">
                        {unit.role} · 装甲 {unit.maxHp} / 护盾 {unit.maxShield}
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed mt-2">
                        {unit.description}
                      </p>

                      {/* 5 Core Comparative Stat Bars */}
                      <div className="mt-3 space-y-1.5 text-[11px] font-mono tabular-nums">
                        {(
                          [
                            ['移速', unit.ratings.speed, 'bg-cyan-400'],
                            ['攻击力', unit.ratings.attack, 'bg-rose-400'],
                            ['准度', unit.ratings.accuracy, 'bg-sky-400'],
                            ['防御', unit.ratings.defense, 'bg-emerald-400'],
                            ['攻速', unit.ratings.fireRate, 'bg-amber-400'],
                          ] as const
                        ).map(([label, val, barColor]) => (
                          <div key={label} className="flex items-center gap-2">
                            <span className="w-11 text-slate-400 shrink-0">{label}</span>
                            <div className="flex-1 h-1.5 bg-slate-900 overflow-hidden">
                              <div className={`h-full ${barColor}`} style={{ width: `${val}%` }} />
                            </div>
                            <span className="w-7 text-right text-slate-200">{val}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={equipped || !hud.inBlueBase || (!owned && !canAfford)}
                      onClick={() => handleBuyOrEquip(unit.id)}
                      className={`w-full py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                        equipped
                          ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200 cursor-default'
                          : !hud.inBlueBase
                            ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            : owned
                              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                              : canAfford
                                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {equipped
                        ? '当前已出击装备'
                        : !hud.inBlueBase
                          ? '需返回出生点机库'
                          : owned
                            ? '切换驾驶此机体'
                            : canAfford
                              ? `消耗 ${unit.cost} 积分购置并换装`
                              : `积分不足 (差 ${unit.cost - hud.credits})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Match Victory / Defeat Modal */}
      {hud && (hud.phase === 'victory' || hud.phase === 'defeat') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4">
          <div className="w-full max-w-lg bg-[#071124] border border-slate-700 p-7 flex flex-col gap-5 text-center">
            <div>
              <div
                className={`text-xs font-semibold tracking-widest ${
                  hud.phase === 'victory' ? 'text-sky-300' : 'text-rose-400'
                }`}
              >
                {hud.phase === 'victory' ? '蓝方全占 3 个轨道资源点 · 战略胜利' : '红方占领全部资源点 · 防线失守'}
              </div>
              <h2 className="mt-2 text-3xl font-bold text-white">
                {hud.phase === 'victory' ? '星空防线告捷' : '轨道防线失利'}
              </h2>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-slate-800 py-4 text-xs font-mono tabular-nums">
              <div>
                <div className="text-slate-400">总积分</div>
                <div className="mt-1 text-xl font-bold text-amber-300">{hud.totalScore}</div>
              </div>
              <div>
                <div className="text-slate-400">太空兵击杀</div>
                <div className="mt-1 text-xl font-bold text-sky-300">{hud.trooperKills}</div>
              </div>
              <div>
                <div className="text-slate-400">王牌击毁</div>
                <div className="mt-1 text-xl font-bold text-emerald-300">{hud.aceKills}</div>
              </div>
              <div>
                <div className="text-slate-400">本地最高分</div>
                <div className="mt-1 text-xl font-bold text-white">{hud.bestScore}</div>
              </div>
            </div>

            <div className="text-xs text-slate-400">
              本局用时 {formatClock(hud.elapsedSec)} · 占点 {hud.captures} 次 · 阵亡 {hud.deaths} 次
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setShopOpen(false);
                  engineRef.current?.resetMatch(false);
                }}
                className="px-6 py-2.5 bg-sky-500 hover:bg-sky-400 text-slate-950 text-sm font-bold cursor-pointer whitespace-nowrap"
              >
                再战一局
              </button>
              <button
                type="button"
                onClick={onExitToPlatform}
                className="px-6 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                返回游戏平台
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
