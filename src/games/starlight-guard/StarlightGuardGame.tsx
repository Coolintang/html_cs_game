import { FlightHud, formatClock } from './FlightHud';
import React, { useEffect, useRef, useState } from 'react';
import { StarlightEngine } from './StarlightEngine';
import {
  STARLIGHT_UNITS,
  type StarlightHudSnapshot,
  type TeamId,
  type UnitChassisId,
} from './starlightTypes';
import type { QualityTier, StarlightRoomSummary } from '../../shared/starlightProtocol';

const PLAYER_NAME_STORAGE_KEY = 'saltline_starlight_guard_player_name_v1';
const ROOM_ID_STORAGE_KEY = 'saltline_starlight_guard_room_v1';

interface StarlightGuardGameProps {
  onExitToPlatform: () => void;
}

export const StarlightGuardGame: React.FC<StarlightGuardGameProps> = ({ onExitToPlatform }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StarlightEngine | null>(null);
  const [hud, setHud] = useState<StarlightHudSnapshot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [shopToast, setShopToast] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('blue');
  const [selectedQuality, setSelectedQuality] = useState<QualityTier>('medium');
  const [roomId, setRoomId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(ROOM_ID_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().slice(0, 24);
    } catch {
      // ignore storage errors
    }
    return 'starlight-alpha';
  });
  const [activeRooms, setActiveRooms] = useState<StarlightRoomSummary[]>([]);
  const [callsign, setCallsign] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PLAYER_NAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().slice(0, 16);
    } catch {
      // ignore storage errors
    }
    return '星穹指挥官';
  });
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

  // Poll available rooms when in setup overlay
  useEffect(() => {
    if (hud?.phase !== 'setup') return;
    let alive = true;
    const loadRooms = async () => {
      try {
        const res = await fetch('/api/starlight/rooms');
        if (!res.ok) return;
        const data = (await res.json()) as { rooms?: StarlightRoomSummary[] };
        if (alive && Array.isArray(data.rooms)) {
          setActiveRooms(data.rooms);
        }
      } catch {
        // Offline or local-only mode
      }
    };
    loadRooms();
    const timer = window.setInterval(loadRooms, 4000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [hud?.phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (hud?.phase === 'setup') return;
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
  }, [shopOpen, hud?.phase]);

  const handleDeploy = () => {
    const trimmed = callsign.trim().slice(0, 16) || '星穹指挥官';
    const cleanRoom = roomId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'starlight-alpha';
    setCallsign(trimmed);
    setRoomId(cleanRoom);
    try {
      localStorage.setItem(ROOM_ID_STORAGE_KEY, cleanRoom);
    } catch {
      // ignore storage errors
    }
    setShopOpen(false);
    engineRef.current?.setQualityTier(selectedQuality);
    engineRef.current?.startMatch(selectedTeam, trimmed, cleanRoom);
  };

  const handleBuyOrEquip = (id: UnitChassisId) => {
    const res = engineRef.current?.purchaseOrEquipUnit(id);
    if (!res) return;
    setShopToast(res.message);
    window.setTimeout(() => setShopToast(null), 2400);
  };

  const sortedContributions = hud
    ? [...hud.playersContribution].sort((a, b) => {
        const scoreA =
          a.stats.energyDelivered * 1.4 +
          a.stats.captures * 110 +
          a.stats.escortSec * 5 +
          a.stats.repairs * 0.8 +
          a.stats.interceptions * 140 +
          a.stats.cratesRecovered * 90 +
          a.stats.kills * 75;
        const scoreB =
          b.stats.energyDelivered * 1.4 +
          b.stats.captures * 110 +
          b.stats.escortSec * 5 +
          b.stats.repairs * 0.8 +
          b.stats.interceptions * 140 +
          b.stats.cratesRecovered * 90 +
          b.stats.kills * 75;
        return scoreB - scoreA;
      })
    : [];

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#030712] text-slate-100 select-none ${
        shopOpen || hud?.phase === 'setup' ? '' : 'touch-game-surface'
      }`}
      style={{ height: 'var(--app-h, 100vh)' }}
      onTouchStart={(e) => {
        if (shopOpen || hud?.phase !== 'playing' || (e.target as HTMLElement).closest('button, input')) return;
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
      onTouchCancel={() => {
        touchLookRef.current = null;
        engineRef.current?.resetInput();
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

      {hud && !shopOpen && hud.phase === 'playing' && hud.respawnTimer <= 0 && (
        <div className="sg-thermal">
          {hud.skillActiveTimer > 0 && (
            <div style={{ boxShadow: `inset 0 0 65px ${hud.skillAccentCss}35` }} />
          )}
          {hud.hullGlow > 0.5 && (
            <div className="sg-hot-frame" style={{ opacity: (hud.hullGlow - 0.5) * 2 }} />
          )}
          {hud.ventGlow > 0 && <div className="sg-vent-frame" style={{ opacity: hud.ventGlow }} />}
          {hud.morphProgress > 0.015 && hud.morphProgress < 0.985 && (
            <div
              className="sg-morph-sweep"
              style={{
                top: hud.morphProgress * 120 - 10 + '%',
                opacity: Math.sin(Math.PI * hud.morphProgress),
              }}
            />
          )}
        </div>
      )}

      {/* Directional Red Edge Hit Flashes */}
      {hud && hud.phase === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {hud.damageDir.front > 0.02 && (
            <div
              className="absolute inset-x-0 top-0 h-28"
              style={{
                opacity: Math.min(1, hud.damageDir.front * 0.95),
                background:
                  'linear-gradient(to bottom, rgba(239, 35, 60, 0.72) 0%, rgba(225, 29, 72, 0.28) 42%, rgba(225, 29, 72, 0) 100%)',
                boxShadow: 'inset 0 4px 16px rgba(255, 92, 114, 0.85)',
              }}
            />
          )}
          {hud.damageDir.back > 0.02 && (
            <div
              className="absolute inset-x-0 bottom-0 h-28"
              style={{
                opacity: Math.min(1, hud.damageDir.back * 0.95),
                background:
                  'linear-gradient(to top, rgba(239, 35, 60, 0.72) 0%, rgba(225, 29, 72, 0.28) 42%, rgba(225, 29, 72, 0) 100%)',
                boxShadow: 'inset 0 -4px 16px rgba(255, 92, 114, 0.85)',
              }}
            />
          )}
          {hud.damageDir.left > 0.02 && (
            <div
              className="absolute inset-y-0 left-0 w-28"
              style={{
                opacity: Math.min(1, hud.damageDir.left * 0.95),
                background:
                  'linear-gradient(to right, rgba(239, 35, 60, 0.72) 0%, rgba(225, 29, 72, 0.28) 42%, rgba(225, 29, 72, 0) 100%)',
                boxShadow: 'inset 4px 0 16px rgba(255, 92, 114, 0.85)',
              }}
            />
          )}
          {hud.damageDir.right > 0.02 && (
            <div
              className="absolute inset-y-0 right-0 w-28"
              style={{
                opacity: Math.min(1, hud.damageDir.right * 0.95),
                background:
                  'linear-gradient(to left, rgba(239, 35, 60, 0.72) 0%, rgba(225, 29, 72, 0.28) 42%, rgba(225, 29, 72, 0) 100%)',
                boxShadow: 'inset -4px 0 16px rgba(255, 92, 114, 0.85)',
              }}
            />
          )}
          {hud.damageFlash > 0.04 && (
            <div
              className="absolute inset-0"
              style={{
                boxShadow: `inset 0 0 60px rgba(244, 63, 94, ${hud.damageFlash * 0.34})`,
              }}
            />
          )}
        </div>
      )}

      {/* 3D Projected World Waypoints, Shuttles, Crates, Events, Pings & Remote Pilots */}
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
                  <div className={`w-5 h-5 rotate-45 border flex items-center justify-center ${colorClass}`}>
                    <span className="-rotate-45 text-xs font-bold tabular-nums">{m.label}</span>
                  </div>
                  <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-200 drop-shadow whitespace-nowrap">
                    {m.subLabel}
                    {m.lockTimer && m.lockTimer > 0
                      ? ` · 锁 ${m.lockTimer}s`
                      : m.contested
                        ? ' · 争夺'
                        : ''}
                  </span>
                </div>
              );
            }
            if (m.kind === 'shuttle') {
              const isBlue = m.owner === 'blue';
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div
                    className={`px-2 py-0.5 border text-[10px] font-semibold whitespace-nowrap ${
                      isBlue
                        ? 'border-sky-300 bg-[#061830]/90 text-sky-200'
                        : 'border-rose-400 bg-[#250914]/90 text-rose-200'
                    }`}
                  >
                    ▲ {m.label} · {m.subLabel} · {m.distance}m
                  </div>
                  {m.hpRatio !== undefined && (
                    <div className="mt-0.5 w-16 h-1 bg-slate-950 overflow-hidden">
                      <div
                        className={isBlue ? 'h-full bg-sky-400' : 'h-full bg-rose-500'}
                        style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            }
            if (m.kind === 'crate') {
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div className="px-2 py-0.5 border border-amber-400 bg-[#1e1303]/90 text-amber-200 text-[10px] font-bold whitespace-nowrap">
                    ■ {m.label} · {m.subLabel} · {m.distance}m
                  </div>
                </div>
              );
            }
            if (m.kind === 'event') {
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div className="px-2.5 py-0.5 border border-purple-400 bg-[#160829]/90 text-purple-200 text-[11px] font-bold whitespace-nowrap">
                    ◆ {m.label} · {m.subLabel} · {m.distance}m
                  </div>
                  {m.hpRatio !== undefined && (
                    <div className="mt-0.5 w-20 h-1 bg-slate-950 overflow-hidden">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            }
            if (m.kind === 'ping') {
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div className="px-2 py-0.5 border border-cyan-300 bg-[#041d2c]/90 text-cyan-200 text-[10px] font-bold whitespace-nowrap">
                    [{m.label}] {m.subLabel} · {m.distance}m
                  </div>
                </div>
              );
            }
            if (m.kind === 'remote_player') {
              const isAlly = m.owner === hud.playerTeam;
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap px-1 bg-[#051020cc] ${
                      isAlly ? 'text-sky-200 border-l-2 border-sky-400' : 'text-rose-200 border-l-2 border-rose-400'
                    }`}
                  >
                    {m.label} · {m.distance}m
                  </span>
                  {m.hpRatio !== undefined && (
                    <div className="mt-0.5 w-11 h-1 bg-slate-950 overflow-hidden">
                      <div
                        className={isAlly ? 'h-full bg-sky-400' : 'h-full bg-rose-500'}
                        style={{ width: `${Math.round(m.hpRatio * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            }
            if (m.kind === 'base') {
              const isRedBase = m.owner === 'red';
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <div
                    className={`px-2 py-0.5 border text-[11px] font-semibold whitespace-nowrap ${
                      isRedBase
                        ? 'border-rose-400/80 bg-[#220811]/85 text-rose-200'
                        : 'border-sky-400/80 bg-[#061326]/85 text-sky-200'
                    }`}
                  >
                    {m.label} · {m.subLabel}
                  </div>
                </div>
              );
            }
            if (m.kind === 'structure') {
              return (
                <div
                  key={m.id}
                  className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                  style={{ left, top }}
                >
                  <span
                    className="text-[10px] whitespace-nowrap px-1 bg-[#041020cc] text-white"
                    style={{ borderLeft: '2px solid ' + m.signal }}
                  >
                    {m.label} · {m.distance}m
                  </span>
                  {m.hpRatio !== undefined && (
                    <div className="mt-1 w-10 h-1 bg-slate-900/90 overflow-hidden">
                      <div
                        className="h-full"
                        style={{ backgroundColor: m.signal, width: `${Math.round(m.hpRatio * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            }
            const isAce = m.kind === 'enemy_ace';
            return (
              <div
                key={m.id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
                style={{ left, top }}
              >
                {(isAce || m.jammed) && (
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap mb-0.5 ${
                      m.jammed ? 'text-purple-300' : 'text-rose-300'
                    }`}
                  >
                    {m.jammed ? 'EMP干扰 ' : ''}
                    {isAce ? `${m.label} · ${m.distance}m` : ''}
                  </span>
                )}
                <div
                  className={`${isAce ? 'w-5 h-5 border' : 'w-2 h-2 border'} ${
                    m.jammed ? 'border-purple-400' : 'border-rose-400/90'
                  } rotate-45`}
                />
                {m.hpRatio !== undefined && (isAce || m.hpRatio < 1) && (
                  <div className="mt-1 w-9 h-1 bg-slate-900/90 overflow-hidden">
                    <div
                      className={`h-full ${m.jammed ? 'bg-purple-400' : 'bg-rose-500'}`}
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
          <div className="relative w-24 h-24 flex items-center justify-center drop-shadow-[0_1px_2px_#001223]">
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

            {(hud.barrelGlow > 0.05 || hud.propulsionSpool > 0) && (
              <svg className="absolute inset-0" viewBox="0 0 96 96" fill="none" strokeWidth="2">
                <path
                  d="M20 72 A37 37 0 0 1 20 24"
                  pathLength="100"
                  stroke="#7de8ff"
                  strokeDasharray={`${hud.propulsionSpool * 100} 100`}
                />
                <path
                  d="M76 72 A37 37 0 0 0 76 24"
                  pathLength="100"
                  stroke={hud.barrelGlow > 0.75 ? '#ff6053' : '#ffc378'}
                  strokeDasharray={`${hud.barrelGlow * 100} 100`}
                />
              </svg>
            )}
            {hud.damageAngleRad !== null && (
              <svg
                viewBox="0 0 140 140"
                className="absolute w-36 h-36"
                style={{
                  transform: `rotate(${(hud.damageAngleRad * 180) / Math.PI}deg)`,
                  opacity: Math.max(0.45, Math.min(1, hud.damageFlash + 0.35)),
                }}
              >
                <path
                  d="M44 19 A54 54 0 0 1 96 19"
                  fill="none"
                  stroke="#ff3b5c"
                  strokeWidth="4.2"
                  strokeLinecap="square"
                />
                <polygon points="70,6 63,17 77,17" fill="#ff5c77" />
              </svg>
            )}
            {hud.hitFlash > 0.05 && (
              <svg viewBox="0 0 64 64" className="absolute w-10 h-10" style={{ opacity: hud.hitFlash }}>
                <path
                  d="M18 18 L27 27 M46 18 L37 27 M18 46 L27 37 M46 46 L37 37"
                  stroke="#fbbf24"
                  strokeWidth="2.6"
                  strokeLinecap="square"
                />
              </svg>
            )}
          </div>
          {hud.damageHint && (
            <div className="absolute -mt-32 flex items-center gap-1.5 px-3 py-1 bg-[#240610]/90 border-l-2 border-r-2 border-rose-500 text-xs font-bold tracking-wider text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.45)]">
              <span className="inline-block w-1.5 h-1.5 bg-rose-400" />
              <span>{hud.damageHint}</span>
            </div>
          )}
          {(hud.overheated || hud.chassisOverheated) && (
            <div className="absolute mt-28 text-xs font-semibold tracking-wider text-rose-300 bg-[#1a0912]/90 px-3 py-1 border border-rose-500/70 tabular-nums">
              {hud.chassisOverheated
                ? '机体热过载 · 暂时锁定冲刺与变形 · 按 R 紧急散热'
                : hud.ventCooldown > 0
                  ? `武器过热冷却中 · R 散热冷却 ${hud.ventCooldown.toFixed(1)}s`
                  : '武器过热 · 按 R 紧急散热'}
            </div>
          )}
        </div>
      )}

      {hud && hud.phase === 'playing' && !shopOpen && (
        <FlightHud
          hud={hud}
          engine={engineRef.current}
          collapsed={dockCollapsed}
          toggle={() => setDockCollapsed((v) => !v)}
          hangar={() => setShopOpen(true)}
          exit={onExitToPlatform}
        />
      )}

      {/* Pre-Game Team, Room & Quality Setup Overlay */}
      {hud && hud.phase === 'setup' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/72 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#061022]/96 border border-slate-700/80 p-6 md:p-7 flex flex-col gap-5 shadow-[0_28px_80px_rgba(2,6,18,0.85)]">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-[11px] font-mono tracking-[0.22em] text-sky-300/90">
                  STARLIGHT GUARD · 轨道资源争夺战
                </div>
                <h1 className="mt-1 text-2xl font-bold tracking-wider text-white">星空守卫</h1>
                <p className="mt-1 text-xs text-slate-400">
                  围绕浮空精炼站、主矿港与开采坞展开多人机甲资源争夺：占领开采、护航运输艇入库或拦截敌方货箱决胜。
                </p>
              </div>
              <button
                type="button"
                onClick={onExitToPlatform}
                className="px-3 py-1.5 border border-slate-700 hover:border-slate-500 bg-slate-900/80 text-xs text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
              >
                返回平台
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sg-callsign-input" className="block text-xs font-semibold text-slate-300 mb-2">
                  驾驶员代号
                </label>
                <input
                  id="sg-callsign-input"
                  type="text"
                  maxLength={16}
                  value={callsign}
                  onChange={(e) => setCallsign(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleDeploy();
                  }}
                  placeholder="输入你的驾驶员代号..."
                  className="w-full px-3.5 py-2 bg-[#030a18] border border-slate-700 focus:border-sky-400 focus:outline-none text-sm text-white placeholder:text-slate-500 select-text"
                />
              </div>
              <div>
                <label htmlFor="sg-room-input" className="block text-xs font-semibold text-slate-300 mb-2">
                  联机战区房间号（同房间联机同步）
                </label>
                <input
                  id="sg-room-input"
                  type="text"
                  maxLength={24}
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  placeholder="starlight-alpha"
                  className="w-full px-3.5 py-2 bg-[#030a18] border border-slate-700 focus:border-sky-400 focus:outline-none text-sm font-mono text-sky-200 placeholder:text-slate-500 select-text"
                />
              </div>
            </div>

            {activeRooms.length > 0 && (
              <div>
                <div className="text-[11px] font-semibold text-slate-400 mb-1.5">在线战区房间（点击快速加入）</div>
                <div className="flex flex-wrap gap-2">
                  {activeRooms.map((r) => (
                    <button
                      key={r.roomId}
                      type="button"
                      onClick={() => setRoomId(r.roomId)}
                      className={`px-2.5 py-1 border text-xs font-mono cursor-pointer ${
                        roomId === r.roomId
                          ? 'border-sky-400 bg-sky-950/60 text-sky-200'
                          : 'border-slate-700 bg-[#040c1c] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {r.roomId} · {r.players}人 · 蓝{r.blueEnergy}/红{r.redEnergy}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Team Selection Cards */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">选择阵营</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedTeam('blue')}
                  className={`p-4 text-left border transition-colors cursor-pointer ${
                    selectedTeam === 'blue'
                      ? 'bg-[#0a213d] border-sky-400 text-white'
                      : 'bg-[#081326] border-slate-700/80 hover:border-slate-500 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-sky-300">蓝方 · 星穹守卫</span>
                    <span className="text-[11px] font-mono text-sky-200/80">
                      {selectedTeam === 'blue' ? '已选择' : '南翼母舰'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                    南侧母舰编队，护送己方运输艇入库或拦截猩红舰队航线，率先达成 1200 能源入库获胜。
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedTeam('red')}
                  className={`p-4 text-left border transition-colors cursor-pointer ${
                    selectedTeam === 'red'
                      ? 'bg-[#2a0c19] border-rose-400 text-white'
                      : 'bg-[#081326] border-slate-700/80 hover:border-slate-500 text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-base font-bold text-rose-300">红方 · 猩红舰队</span>
                    <span className="text-[11px] font-mono text-rose-200/80">
                      {selectedTeam === 'red' ? '已选择' : '北翼母舰'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                    北侧母舰突击编队，抢占浮空工业设施并夺取星域动态事件资源，掌控航道主动权。
                  </p>
                </button>
              </div>
            </div>

            {/* Quality Tier & Resource War Rules */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#040b18] border border-slate-800/90 px-4 py-3 text-[11px] text-slate-300">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1 flex-1">
                <div>· 占领 A/B/C 浮空设施 → 自动采矿、装船、派发运输艇</div>
                <div>· 运输艇抵达母舰入库结算，击毁掉落可回收货箱</div>
                <div>· 5 类机甲职能 + 双热控（炮热/机热）+ 动态星域事件</div>
                <div>· 先达 1200 阵营能源或 8 分钟倒计时领先方胜</div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-slate-400">画质</span>
                {(['low', 'medium', 'high'] as QualityTier[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setSelectedQuality(q)}
                    className={`px-2 py-1 border text-xs cursor-pointer ${
                      selectedQuality === q
                        ? 'border-sky-400 bg-sky-900/60 text-sky-100 font-bold'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {q === 'low' ? '低' : q === 'medium' ? '中' : '高'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={handleDeploy}
                className={`w-full sm:w-auto px-8 py-2.5 text-sm font-bold text-slate-950 cursor-pointer transition-colors whitespace-nowrap ${
                  selectedTeam === 'blue'
                    ? 'bg-sky-400 hover:bg-sky-300'
                    : 'bg-rose-400 hover:bg-rose-300'
                }`}
              >
                进入战区 · {selectedTeam === 'blue' ? '蓝方出击' : '红方出击'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Respawn Countdown Overlay */}
      {hud && hud.phase === 'playing' && hud.respawnTimer > 0 && !shopOpen && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-slate-950/60">
          <div className="bg-[#071124] border border-slate-700 px-8 py-6 text-center max-w-md">
            <div className="text-xs text-rose-400 font-semibold">机体受损 · 紧急弹射返航</div>
            <div className="mt-2 text-3xl font-bold font-mono tabular-nums text-white">
              {hud.respawnTimer.toFixed(1)}s
            </div>
            <p className="mt-2 text-xs text-slate-300">
              正在{hud.playerTeam === 'blue' ? '蓝方' : '红方'}母舰机库重新整备，等待期间可按 B 打开机库用积分购置其他职能机甲。
            </p>
            <button
              type="button"
              onClick={() => setShopOpen(true)}
              className="mt-4 px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              打开机库更换战甲/战舰 (积分 {hud.credits})
            </button>
          </div>
        </div>
      )}

      {/* Mobile Touch Controls */}
      {hud && hud.phase === 'playing' && !shopOpen && (
        <div className="sg-touch pointer-events-none fixed bottom-28 left-3 right-3 z-20 flex items-end justify-between">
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
              onTouchStart={() => engineRef.current?.activateSkill()}
              className={`px-3 h-10 border text-xs font-bold ${
                hud.skillReady
                  ? 'bg-emerald-500/35 border-emerald-300 text-emerald-100'
                  : 'bg-[#07142b]/85 border-slate-600 text-slate-300'
              }`}
            >
              技能 {hud.skillKills}/{hud.skillKillsRequired}
            </button>
            <button
              type="button"
              onTouchStart={() => engineRef.current?.toggleForm()}
              className="px-3 h-10 bg-cyan-500/20 border border-cyan-400 text-xs font-bold text-cyan-200"
            >
              {hud.form === 'mecha' ? '变战舰' : '变战甲'}
            </button>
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
              连射
            </button>
          </div>
        </div>
      )}

      {/* Spawn Base Hangar Armory Modal */}
      {shopOpen && hud && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#020612]/72 p-4">
          <div className="sg-hangar w-full max-w-5xl max-h-[88vh] overflow-y-auto border-t-2 border-sky-300 p-4 md:p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-[10px] text-cyan-300 font-mono tracking-[.26em]">FLIGHT DECK / 01</div>
                <h2 className="mt-1 text-xl font-bold text-white tracking-widest">母舰机库 · 5 类职能战甲</h2>
                <p className="text-xs text-slate-400 mt-1">
                  击杀太空兵 +50 · 击毁王牌 +180 · 占领/护航/拦截运输艇与回收货箱均获丰厚积分 · E 键抢修设施与运输艇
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
                  关闭机库 ×
                </button>
              </div>
            </div>

            {!hud.inFriendlyBase && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-950/40 border border-amber-500/50 px-4 py-3 text-xs text-amber-200">
                <span>
                  你当前位于轨道空域（距离{hud.playerTeam === 'blue' ? '蓝方' : '红方'}出生点机库 {hud.distToFriendlyBase}m），需返回出生点才能购置或更换机体。
                </span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.warpToFriendlyBase()}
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
                      <svg viewBox="-112 -33 224 66" className="w-full h-16 mb-3" aria-hidden="true">
                        <defs>
                          <pattern id={unit.id} width="12" height="12" patternUnits="userSpaceOnUse">
                            <path d="M12 0H0V12" fill="none" stroke="#77b9ee36" strokeWidth=".5" />
                          </pattern>
                        </defs>
                        <rect x="-112" y="-33" width="224" height="66" fill={`url(#${unit.id})`} />
                        {[1, -1].map((side) => (
                          <g
                            key={side}
                            transform={`scale(${side},1)`}
                            fill="#244863"
                            stroke="#9ed4fc"
                            strokeWidth=".85"
                          >
                            <path
                              d={
                                {
                                  balanced: 'M5 -4L48 10L48 16L18 12L8 17Z',
                                  swept: 'M4 -12L39 21L36 26L12 12L6 15Z',
                                  fortress: 'M5 -9L32 -3L33 14L25 20L9 16Z',
                                  solaris: 'M4 -6L48 -14L34 1L10 6L43 18L30 21L7 14Z',
                                  sniper: 'M6 -3L63 6L62 11L14 8L7 13Z',
                                }[unit.wingStyle]
                              }
                            />
                            <path d="M0 -28L8 -3L8 19L3 23L0 17" fill="#436480" />
                            <path d="M11 -12V19H15V-6Z" fill="#122c44" />
                            <path
                              d="M3 23H8L5 31Z"
                              fill={`#${unit.glowColor.toString(16).padStart(6, '0')}`}
                              stroke="none"
                            />
                          </g>
                        ))}
                      </svg>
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
                      <div className="mt-2 px-2.5 py-1.5 bg-[#061022] border-l-2 border-cyan-400 text-[11px] text-cyan-200">
                        武装：{unit.loadoutLabel}
                      </div>
                      <div
                        className="mt-1.5 px-2.5 py-1.5 bg-[#061022] border-l-2 text-[11px]"
                        style={{ borderColor: unit.skill.accentCss }}
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold">
                          <span style={{ color: unit.skill.accentCss }}>
                            [F] {unit.skill.name} · {unit.skill.tag}
                          </span>
                          <span className="text-slate-400 font-mono whitespace-nowrap">
                            需 {unit.skill.killsRequired} 击杀
                          </span>
                        </div>
                        <p className="text-slate-300 leading-relaxed mt-0.5">{unit.skill.description}</p>
                      </div>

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
                      disabled={equipped || !hud.inFriendlyBase || (!owned && !canAfford)}
                      onClick={() => handleBuyOrEquip(unit.id)}
                      className={`w-full py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                        equipped
                          ? 'bg-sky-500/20 border border-sky-400/60 text-sky-200 cursor-default'
                          : !hud.inFriendlyBase
                            ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            : owned
                              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 cursor-pointer'
                              : canAfford
                                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {equipped
                        ? '当前驾驶'
                        : !hud.inFriendlyBase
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

      {/* Match Victory / Defeat Modal with Multi-Metric Contribution Breakdown */}
      {hud && (hud.phase === 'victory' || hud.phase === 'defeat') && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020612]/88 p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-[#071124] border border-slate-700 p-6 md:p-7 flex flex-col gap-5">
            <div className="text-center">
              <div
                className={`text-xs font-semibold tracking-widest ${
                  hud.phase === 'victory' ? 'text-sky-300' : 'text-rose-400'
                }`}
              >
                {hud.winReason === 'energy_target'
                  ? `资源入库达成 ${hud.targetEnergy} 战略目标`
                  : '战局时间结束 · 按阵营入库总能源裁定'}
              </div>
              <h2 className="mt-1.5 text-3xl font-bold text-white">
                {hud.phase === 'victory' ? '星空防线告捷' : '轨道防线失利'}
              </h2>
              <div className="mt-1 text-xs text-slate-400">
                驾驶员：{hud.playerName} · {hud.playerTeam === 'blue' ? '蓝方 · 星穹守卫' : '红方 · 猩红舰队'} ·
                房间 {hud.roomId} · 用时 {formatClock(hud.elapsedSec)}
              </div>
            </div>

            {/* Faction Energy Summary */}
            <div className="grid grid-cols-2 gap-3 border-y border-slate-800 py-4 text-center font-mono tabular-nums">
              <div className="bg-[#071930] border border-sky-500/40 py-3 px-4">
                <div className="text-xs text-sky-300">蓝方入库能源</div>
                <div className="mt-1 text-2xl font-bold text-white">
                  {hud.blueEnergy} <span className="text-xs text-slate-400">/ {hud.targetEnergy}</span>
                </div>
                <div className="text-[11px] text-sky-200/80 mt-0.5">
                  运输艇送达 {hud.blueShuttlesDelivered} 班
                </div>
              </div>
              <div className="bg-[#230916] border border-rose-500/40 py-3 px-4">
                <div className="text-xs text-rose-300">红方入库能源</div>
                <div className="mt-1 text-2xl font-bold text-white">
                  {hud.redEnergy} <span className="text-xs text-slate-400">/ {hud.targetEnergy}</span>
                </div>
                <div className="text-[11px] text-rose-200/80 mt-0.5">
                  运输艇送达 {hud.redShuttlesDelivered} 班
                </div>
              </div>
            </div>

            {/* Multi-Metric Contribution Breakdown Table */}
            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">多维战场贡献榜</div>
              <div className="overflow-x-auto border border-slate-800 bg-[#040c1a]">
                <table className="w-full text-left text-xs font-mono tabular-nums">
                  <thead className="bg-[#081529] text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">驾驶员</th>
                      <th className="py-2 px-2">阵营</th>
                      <th className="py-2 px-2 text-right">运输能源</th>
                      <th className="py-2 px-2 text-right">占点</th>
                      <th className="py-2 px-2 text-right">护航(s)</th>
                      <th className="py-2 px-2 text-right">维修量</th>
                      <th className="py-2 px-2 text-right">拦截/货箱</th>
                      <th className="py-2 px-3 text-right">击毁</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedContributions.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-3 px-3 text-center text-slate-400">
                          本局积分 {hud.totalScore} · 太空兵 {hud.trooperKills} · 王牌 {hud.aceKills} · 占点{' '}
                          {hud.captures}
                        </td>
                      </tr>
                    ) : (
                      sortedContributions.map((p) => (
                        <tr
                          key={p.id}
                          className={`border-b border-slate-800/60 ${
                            p.id === hud.localPlayerId ? 'bg-sky-950/35 text-white' : 'text-slate-300'
                          }`}
                        >
                          <td className="py-2 px-3 font-sans font-semibold">
                            {p.name}
                            {p.id === hud.localPlayerId ? ' (你)' : ''}
                          </td>
                          <td className={`py-2 px-2 ${p.team === 'blue' ? 'text-sky-300' : 'text-rose-300'}`}>
                            {p.team === 'blue' ? '蓝方' : '红方'}
                          </td>
                          <td className="py-2 px-2 text-right text-amber-300">
                            {Math.round(p.stats.energyDelivered)}
                          </td>
                          <td className="py-2 px-2 text-right">{p.stats.captures}</td>
                          <td className="py-2 px-2 text-right">{Math.round(p.stats.escortSec)}</td>
                          <td className="py-2 px-2 text-right text-emerald-300">
                            {Math.round(p.stats.repairs)}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {p.stats.interceptions}/{p.stats.cratesRecovered}
                          </td>
                          <td className="py-2 px-3 text-right">{p.stats.kills}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 tabular-nums">
              <span>
                个人积分 {hud.totalScore}（历史最高 {hud.bestScore}） · 太空兵 {hud.trooperKills} · 王牌{' '}
                {hud.aceKills} · 阵亡 {hud.deaths}
              </span>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShopOpen(false);
                    engineRef.current?.resetMatch(false, false);
                  }}
                  className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  再战一局
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShopOpen(false);
                    engineRef.current?.enterSetup();
                  }}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                >
                  切换战区/阵营
                </button>
                <button
                  type="button"
                  onClick={onExitToPlatform}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
                >
                  返回平台
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
