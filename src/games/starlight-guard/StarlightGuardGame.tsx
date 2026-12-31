import { TacticalMap } from './components/TacticalMap';
import { FlightHud } from './FlightHud';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StarlightEngine } from './StarlightEngine';
import type { StarlightHudSnapshot, TeamId, UnitChassisId } from './starlightTypes';
import {
  STARLIGHT_MECHA_MODULES,
  type AiDifficulty,
  type MechaModuleId,
  type QualityTier,
  type StarlightRoomSummary,
} from '../../shared/starlightProtocol';
import {
  LocalStarlightProfileStore,
  recordMatchIntoProfile,
  type MatchRewardSummary,
  type StarlightPlayerProfile,
} from '../../shared/starlightProgression';
import {
  UnifiedMobileControls,
  useGlobalTouchMode,
  type MobileControlProfile,
} from '../../platform/mobile';
import { SetupLobbyOverlay } from './components/SetupLobbyOverlay';
import { HangarShopModal } from './components/HangarShopModal';
import { PostMatchOverlay } from './components/PostMatchOverlay';

import { STARLIGHT_MOBILE_DEFAULT_PLACEMENTS } from './mobileLayoutPreset';

const PLAYER_NAME_STORAGE_KEY = 'saltline_starlight_guard_player_name_v1';
const ROOM_ID_STORAGE_KEY = 'saltline_starlight_guard_room_v1';
const profileStore = new LocalStarlightProfileStore();

interface StarlightGuardGameProps {
  onExitToPlatform: () => void;
}

export const StarlightGuardGame: React.FC<StarlightGuardGameProps> = ({ onExitToPlatform }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StarlightEngine | null>(null);
  const recordedMatchRef = useRef<boolean>(false);
  const [hud, setHud] = useState<StarlightHudSnapshot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [markersVisible, setMarkersVisible] = useState(true);
  const [mapOpen, setMapOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [shopToast, setShopToast] = useState<string | null>(null);
  const [callsign, setCallsign] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(PLAYER_NAME_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim().slice(0, 16);
    } catch {
      // ignore storage errors
    }
    return '星穹指挥官';
  });
  const [profile, setProfile] = useState<StarlightPlayerProfile>(() => profileStore.load(callsign));
  const [lastReward, setLastReward] = useState<MatchRewardSummary | null>(null);
  const [initialUnit, setInitialUnit] = useState<UnitChassisId>('aegis-mk1');
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('blue');
  const [selectedQuality, setSelectedQuality] = useState<QualityTier>('medium');
  const [selectedAiDifficulty, setSelectedAiDifficulty] = useState<AiDifficulty>('elite');
  const [selectedModule, setSelectedModule] = useState<MechaModuleId>(
    () => profileStore.load(callsign).equippedModule,
  );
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
  const { touchControlsActive } = useGlobalTouchMode();
  const boostStateRef = useRef({ stick: false, btn: false });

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
    engineRef.current?.setShopOpen(shopOpen || mapOpen);
  }, [shopOpen, mapOpen]);

  useEffect(() => {
    if (hud?.phase !== 'playing') setMapOpen(false);
  }, [hud?.phase]);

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
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (hud?.phase === 'setup') return;
      if (e.code === 'Tab' && hud?.phase === 'playing' && !shopOpen) {
        e.preventDefault();
        if (!e.repeat) setMapOpen((open) => !open);
        return;
      }
      if (e.repeat) return;
      if (mapOpen) {
        if (e.code === 'Escape') setMapOpen(false);
        return;
      }
      if (e.code === 'KeyB') {
        setShopOpen((prev) => !prev);
      } else if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'KeyN') {
        setMarkersVisible((prev) => !prev);
      } else if (e.code === 'Escape' && shopOpen) {
        setShopOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shopOpen, mapOpen, hud?.phase]);

  // Record progression XP, level-up unlocks, and career stats once per finished match
  useEffect(() => {
    if (!hud) return;
    if (hud.phase === 'playing') {
      recordedMatchRef.current = false;
      setLastReward(null);
      return;
    }
    if ((hud.phase === 'victory' || hud.phase === 'defeat' || hud.phase === 'draw') && !recordedMatchRef.current) {
      recordedMatchRef.current = true;
      const me = hud.playersContribution.find((p) => p.id === hud.localPlayerId);
      const { profile: updated, reward } = recordMatchIntoProfile(profile, {
        won: hud.phase === 'victory',
        draw: hud.phase === 'draw',
        unitId: hud.chassisId,
        matchScore: hud.totalScore,
        stats: me?.stats ?? {
          kills: hud.totalKills,
          deaths: hud.deaths,
          captures: hud.captures,
          energyDelivered: 0,
          escortSec: 0,
          repairs: 0,
          interceptions: 0,
          cratesRecovered: 0,
          damageDealt: 0,
          missionsCompleted: 0,
        },
      });
      profileStore.save(updated);
      setProfile(updated);
      setLastReward(reward);
    }
  }, [hud, profile]);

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
    const nextProfile: StarlightPlayerProfile = {
      ...profile,
      callsign: trimmed,
      equippedModule: selectedModule,
    };
    profileStore.save(nextProfile);
    setProfile(nextProfile);
    setShopOpen(false);
    setProfileOpen(false);
    engineRef.current?.setQualityTier(selectedQuality);
    engineRef.current?.startMatch(
      selectedTeam,
      trimmed,
      cleanRoom,
      selectedAiDifficulty,
      selectedModule,
      initialUnit,
    );
  };

  const handleSelectModule = (modId: MechaModuleId) => {
    setSelectedModule(modId);
    const nextProfile: StarlightPlayerProfile = { ...profile, equippedModule: modId };
    profileStore.save(nextProfile);
    setProfile(nextProfile);
    engineRef.current?.selectModule(modId);
    setShopToast(`已装备战术模组：${STARLIGHT_MECHA_MODULES[modId].name}`);
    window.setTimeout(() => setShopToast(null), 2200);
  };

  const handleBuyOrEquip = (id: UnitChassisId) => {
    const res = engineRef.current?.purchaseOrEquipUnit(id);
    if (!res) return;
    if (res.ok) {
      setShopOpen(false);
      engineRef.current?.setShopOpen(false);
      setShopToast(null);
      return;
    }
    setShopToast(res.message);
    window.setTimeout(() => setShopToast(null), 2400);
  };

  const handleEquipCosmetic = (updated: StarlightPlayerProfile) => {
    profileStore.save(updated);
    setProfile(updated);
  };

  const mobileProfile = useMemo<MobileControlProfile>(
    () => ({
      gameId: 'starlight-guard',
      title: '星空守卫',
      preferLandscape: true,
      showLookSurface: true,
      lookSurfaceStartPct: 40,
      onLook: (dx, dy) => {
        engineRef.current?.setTouchInput({ lookDeltaX: dx, lookDeltaY: dy });
      },
      onReleaseAll: () => {
        boostStateRef.current.stick = false;
        boostStateRef.current.btn = false;
        engineRef.current?.resetInput();
      },
      joysticks: [
        {
          id: 'move',
          label: '推进',
          sprintUpThreshold: true,
          sprintLabel: '加力',
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.move.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.move.portrait,
          onChange: (x, y, sprint) => {
            boostStateRef.current.stick = sprint;
            engineRef.current?.setTouchInput({
              moveX: x,
              moveY: y,
              boost: boostStateRef.current.stick || boostStateRef.current.btn,
            });
          },
        },
      ],
      actions: [
        {
          id: 'fire',
          label: '连射',
          subLabel: hud?.reloading ? '装填' : hud ? `${hud.ammo}` : undefined,
          kind: 'hold',
          variant: 'danger',
          size: 'hero',
          dragToAim: true,
          disabled: Boolean(hud?.overheated),
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.fire.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.fire.portrait,
          onPress: () => engineRef.current?.setTouchInput({ fire: true }),
          onRelease: () => engineRef.current?.setTouchInput({ fire: false }),
        },
        {
          id: 'skill',
          label: hud?.skillTag ?? '技能',
          subLabel:
            hud && hud.skillActiveTimer > 0
              ? `${hud.skillActiveTimer.toFixed(1)}s`
              : hud && hud.skillCooldown > 0
                ? `${Math.ceil(hud.skillCooldown)}s`
                : hud?.skillReady
                  ? '就绪'
                  : hud
                    ? `${hud.skillCharge}%`
                    : undefined,
          kind: 'tap',
          variant: 'accent',
          size: 'lg',
          active: Boolean(hud?.skillReady || (hud && hud.skillActiveTimer > 0)),
          chargeRatio: hud ? Math.min(1, hud.skillCharge / 100) : 0,
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.skill.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.skill.portrait,
          onTap: () => engineRef.current?.activateSkill(),
        },
        {
          id: 'transform',
          label: hud?.form === 'mecha' ? '变战舰' : '变战甲',
          subLabel:
            hud && hud.transformCooldown > 0 ? `${hud.transformCooldown.toFixed(1)}s` : undefined,
          kind: 'tap',
          variant: 'primary',
          size: 'md',
          active: hud?.form === 'ship',
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.transform.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.transform.portrait,
          onTap: () => engineRef.current?.toggleForm(),
        },
        {
          id: 'ascend',
          label: '升空',
          kind: 'hold',
          variant: 'primary',
          size: 'md',
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.ascend.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.ascend.portrait,
          onPress: () => engineRef.current?.setTouchInput({ ascend: true }),
          onRelease: () => engineRef.current?.setTouchInput({ ascend: false }),
        },
        {
          id: 'descend',
          label: '下沉',
          kind: 'hold',
          variant: 'neutral',
          size: 'sm',
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.descend.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.descend.portrait,
          onPress: () => engineRef.current?.setTouchInput({ descend: true }),
          onRelease: () => engineRef.current?.setTouchInput({ descend: false }),
        },
        {
          id: 'boost',
          label: '冲刺',
          kind: 'hold',
          variant: 'amber',
          size: 'md',
          disabled: Boolean(hud?.chassisOverheated),
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.boost.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.boost.portrait,
          onPress: () => {
            boostStateRef.current.btn = true;
            engineRef.current?.setTouchInput({ boost: true });
          },
          onRelease: () => {
            boostStateRef.current.btn = false;
            engineRef.current?.setTouchInput({ boost: boostStateRef.current.stick });
          },
        },
        {
          id: 'vent',
          label: '散热',
          subLabel: hud && hud.ventCooldown > 0 ? `${Math.ceil(hud.ventCooldown)}s` : undefined,
          kind: 'tap',
          variant: hud?.overheated || hud?.chassisOverheated ? 'danger' : 'amber',
          size: 'sm',
          visible: Boolean(
            hud && (hud.overheated || hud.chassisOverheated || hud.weaponHeat > 35 || hud.chassisHeat > 35),
          ),
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.vent.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.vent.portrait,
          onTap: () => engineRef.current?.triggerEmergencyVent(),
        },
        {
          id: 'repair',
          label: '抢修',
          kind: 'tap',
          variant: 'accent',
          size: 'sm',
          defaultLandscape: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.repair.landscape,
          defaultPortrait: STARLIGHT_MOBILE_DEFAULT_PLACEMENTS.repair.portrait,
          onTap: () => engineRef.current?.triggerEngineerRepair(),
        },
      ],
      utilities: [
        {
          id: 'hangar',
          label: `机库 ${hud?.credits ?? 0}`,
          onClick: () => setShopOpen(true),
        },
        {
          id: 'camera',
          label: hud?.cameraMode === 'first' ? '追尾' : '座舱',
          onClick: () => engineRef.current?.toggleCameraMode(),
        },
        {
          id: 'markers',
          label: markersVisible ? '藏标点' : '显标点',
          onClick: () => setMarkersVisible((v) => !v),
        },
        {
          id: 'ping',
          label: '标记',
          onClick: () => engineRef.current?.sendTacticalPing('attack'),
        },
      ],
      utilityDock: {
        landscape: 'bottom-center',
        portrait: 'below-top-hud',
        portraitTopPx: 90,
      },
    }),
    [
      hud?.reloading,
      hud?.ammo,
      hud?.overheated,
      hud?.skillTag,
      hud ? Math.ceil(hud.skillActiveTimer * 2) : 0,
      hud ? Math.ceil(hud.skillCooldown) : 0,
      hud?.skillReady,
      hud ? Math.round(hud.skillCharge) : 0,
      hud?.form,
      hud ? Math.ceil(hud.transformCooldown * 5) : 0,
      hud?.chassisOverheated,
      hud ? Math.ceil(hud.ventCooldown) : 0,
      Boolean(hud && (hud.overheated || hud.chassisOverheated || hud.weaponHeat > 35 || hud.chassisHeat > 35)),
      hud?.credits,
      hud?.cameraMode,
      markersVisible,
    ],
  );

  return (
    <div
      className={`relative w-full overflow-hidden bg-[#030712] text-slate-100 select-none ${
        shopOpen || mapOpen || hud?.phase === 'setup' ? '' : 'touch-game-surface'
      }`}
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 z-0 h-full w-full overflow-hidden" />

      {hud && !shopOpen && !mapOpen && hud.phase === 'playing' && hud.respawnTimer <= 0 && (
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
      {hud && hud.phase === 'playing' && !shopOpen && !mapOpen && markersVisible && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {hud.markers.map((m) => {
            const left = `${m.x * 100}%`;
            const top = `${m.y * 100}%`;
            const fadeCls = m.nearCenter ? 'opacity-35' : 'opacity-100';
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
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div className={`w-5 h-5 rotate-45 border flex items-center justify-center ${colorClass}`}>
                    <span className="-rotate-45 text-xs font-bold tabular-nums">{m.label}</span>
                  </div>
                  {!m.compact && (
                    <span className="mt-1 text-[11px] font-mono tabular-nums text-slate-200 drop-shadow whitespace-nowrap">
                      {m.displaySubText ??
                        `${m.offscreen ? (m.x <= 0.05 ? '◂ ' : m.x >= 0.95 ? '▸ ' : '') : ''}${m.subLabel ?? `${m.distance}m`}${
                          m.lockTimer && m.lockTimer > 0
                            ? ` · 锁 ${m.lockTimer}s`
                            : m.contested
                              ? ' · 争夺'
                              : ''
                        }`}
                    </span>
                  )}
                </div>
              );
            }
            if (m.kind === 'shuttle') {
              const isBlue = m.owner === 'blue';
              return (
                <div
                  key={m.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div
                    className={`px-2 py-0.5 border text-[10px] font-semibold whitespace-nowrap ${
                      isBlue
                        ? 'border-sky-300 bg-[#061830]/90 text-sky-200'
                        : 'border-rose-400 bg-[#250914]/90 text-rose-200'
                    }`}
                  >
                    {m.displayText ??
                      `▲ ${m.compact ? `${m.owner === 'blue' ? '蓝' : '红'}运 ${m.distance}m` : m.label}`}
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
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div className="px-2 py-0.5 border border-amber-400 bg-[#1e1303]/90 text-amber-200 text-[10px] font-bold whitespace-nowrap">
                    {m.displayText ?? `■ ${m.label}`}
                  </div>
                </div>
              );
            }
            if (m.kind === 'event') {
              return (
                <div
                  key={m.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div className="px-2.5 py-0.5 border border-purple-400 bg-[#160829]/90 text-purple-200 text-[11px] font-bold whitespace-nowrap">
                    {m.displayText ?? `◆ ${m.label}`}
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
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div className="px-2 py-0.5 border border-cyan-300 bg-[#041d2c]/90 text-cyan-200 text-[10px] font-bold whitespace-nowrap"
                    style={m.owner && m.owner !== hud.playerTeam ? {color:'#ffb89c',borderColor:'#fa735f',background:'#351621ea'} : undefined}>
                    {m.displayText ?? `[${m.label}]`}
                  </div>
                </div>
              );
            }
            if (m.kind === 'remote_player' || m.kind === 'ai_unit') {
              const isAlly = m.owner === hud.playerTeam;
              return (
                <div
                  key={m.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap px-1 bg-[#051020cc] ${
                      isAlly ? 'text-sky-200 border-l-2 border-sky-400' : 'text-rose-200 border-l-2 border-rose-400'
                    }`}
                  >
                    {m.displayText ?? (m.compact ? m.label : `${m.label} · ${m.distance}m`)}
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
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <div
                    className={`px-2 py-0.5 border text-[11px] font-semibold whitespace-nowrap ${
                      isRedBase
                        ? 'border-rose-400/80 bg-[#220811]/85 text-rose-200'
                        : 'border-sky-400/80 bg-[#061326]/85 text-sky-200'
                    }`}
                  >
                    {m.displayText ?? (m.compact ? m.label : `${m.label} · ${m.subLabel ?? `${m.distance}m`}`)}
                  </div>
                </div>
              );
            }
            if (m.kind === 'structure') {
              return (
                <div
                  key={m.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                  style={{ left, top }}
                >
                  <span
                    className="text-[10px] whitespace-nowrap px-1 bg-[#041020cc] text-white"
                    style={{ borderLeft: '2px solid ' + m.signal }}
                  >
                    {m.displayText ?? (m.compact ? `${m.distance}m` : `${m.label} · ${m.distance}m`)}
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
                className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center transition-opacity ${fadeCls}`}
                style={{ left, top }}
              >
                {(isAce || m.jammed) && (
                  <span
                    className={`text-[10px] font-semibold whitespace-nowrap mb-0.5 ${
                      m.jammed ? 'text-purple-300' : 'text-rose-300'
                    }`}
                  >
                    {m.displayText ??
                      `${m.jammed ? 'EMP干扰 ' : ''}${isAce ? `${m.label} · ${m.distance}m` : ''}`}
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
      {hud && hud.phase === 'playing' && !shopOpen && !mapOpen && hud.respawnTimer <= 0 && (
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
              hud.hitKind === 'guarded' ? (
                <svg viewBox="0 0 64 64" className="absolute w-11 h-11" style={{ opacity: hud.hitFlash }}>
                  <path
                    d="M22 18 L15 32 L22 46 M42 18 L49 32 L42 46"
                    fill="none"
                    stroke="#7dd3fc"
                    strokeWidth="2.4"
                    strokeLinecap="square"
                  />
                </svg>
              ) : (
                <svg viewBox="0 0 64 64" className="absolute w-10 h-10" style={{ opacity: hud.hitFlash }}>
                  <path
                    d="M18 18 L27 27 M46 18 L37 27 M18 46 L27 37 M46 46 L37 37"
                    stroke={
                      hud.hitKind === 'critical'
                        ? '#fbbf24'
                        : hud.hitKind === 'trait'
                          ? '#22d3ee'
                          : '#f8fafc'
                    }
                    strokeWidth={hud.hitKind === 'critical' ? '3.1' : hud.hitKind === 'trait' ? '2.6' : '2.3'}
                    strokeLinecap="square"
                  />
                  {hud.hitKind === 'critical' && (
                    <path
                      d="M13 13 L18 18 M51 13 L46 18 M13 51 L18 46 M51 51 L46 46"
                      stroke="#f59e0b"
                      strokeWidth="2"
                      strokeLinecap="square"
                    />
                  )}
                  {hud.hitKind === 'trait' && (
                    <circle cx="32" cy="32" r="2.2" fill="#67e8f9" />
                  )}
                </svg>
              )
            )}
          </div>
          {hud.traitMessage && (
            <div className="absolute mt-40 text-xs font-bold tabular-nums bg-slate-950/85 text-cyan-200 px-3 py-1 pointer-events-none">
              {hud.traitMessage}
            </div>
          )}
          {hud.damageHint && (
            <div className="absolute -mt-32 flex items-center gap-1.5 px-3 py-1 bg-[#240610]/90 border-l-2 border-r-2 border-rose-500 text-xs font-bold tracking-wider text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.45)]">
              <span className="inline-block w-1.5 h-1.5 bg-rose-400" />
              <span>{hud.damageHint}</span>
            </div>
          )}
          {(hud.overheated || hud.chassisOverheated) && (
            <div className="absolute mt-28 text-xs font-semibold tracking-wider text-rose-300 bg-[#1a0912]/90 px-3 py-1 border border-rose-500/70 tabular-nums">
              {hud.chassisOverheated
                ? '机体热过载 · 暂时锁定冲刺与变形 · 按 Q 紧急散热'
                : hud.ventCooldown > 0
                  ? `武器过热冷却中 · Q 散热冷却 ${hud.ventCooldown.toFixed(1)}s`
                  : '武器过热 · 按 Q 紧急散热'}
            </div>
          )}
        </div>
      )}

      {hud && hud.phase === 'playing' && !shopOpen && !mapOpen && (
        <FlightHud
          hud={hud}
          engine={engineRef.current}
          collapsed={dockCollapsed}
          touchControlsActive={touchControlsActive}
          markersVisible={markersVisible}
          onToggleMarkers={() => setMarkersVisible((v) => !v)}
          toggle={() => setDockCollapsed((v) => !v)}
          openMap={() => setMapOpen(true)}
          hangar={() => setShopOpen(true)}
          exit={onExitToPlatform}
        />
      )}

      {/* Pre-Game Team, Room, AI Difficulty, Tactical Module & Pilot Profile Overlay */}
      {hud && hud.phase === 'setup' && (
        <SetupLobbyOverlay
          joinError={hud.joinError}
          initialUnit={initialUnit}
          onUnit={setInitialUnit}
          profile={profile}
          profileOpen={profileOpen}
          onToggleProfile={() => setProfileOpen((v) => !v)}
          onEquipCosmetic={handleEquipCosmetic}
          callsign={callsign}
          onCallsignChange={setCallsign}
          roomId={roomId}
          onRoomIdChange={setRoomId}
          activeRooms={activeRooms}
          selectedTeam={selectedTeam}
          onSelectTeam={setSelectedTeam}
          selectedAiDifficulty={selectedAiDifficulty}
          onSelectAiDifficulty={setSelectedAiDifficulty}
          selectedModule={selectedModule}
          onSelectModule={setSelectedModule}
          selectedQuality={selectedQuality}
          onSelectQuality={setSelectedQuality}
          onDeploy={handleDeploy}
          onExitToPlatform={onExitToPlatform}
        />
      )}

      {/* Respawn Countdown Overlay */}
      {hud && hud.phase === 'playing' && hud.respawnTimer > 0 && !shopOpen && !mapOpen && (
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

      {/* Unified Platform Mobile Touch Controls */}
      <UnifiedMobileControls
        profile={mobileProfile}
        enabled={Boolean(hud && hud.phase === 'playing' && !shopOpen && !mapOpen && hud.respawnTimer <= 0)}
      />

      {mapOpen && hud?.phase === 'playing' && (
        <TacticalMap hud={hud} close={() => setMapOpen(false)} />
      )}

      {/* Spawn Base Hangar Armory Modal */}
      {shopOpen && hud && (
        <HangarShopModal
          hud={hud}
          shopToast={shopToast}
          onClose={() => setShopOpen(false)}
          onWarpToBase={() => {
            engineRef.current?.warpToFriendlyBase();
            setShopOpen(false);
          }}
          onSelectModule={handleSelectModule}
          onBuyOrEquip={handleBuyOrEquip}
        />
      )}

      {/* Match Victory / Defeat Modal with Multi-Metric Contribution Breakdown */}
      {hud && (hud.phase === 'victory' || hud.phase === 'defeat' || hud.phase === 'draw') && (
        <PostMatchOverlay
          hud={hud}
          lastReward={lastReward}
          onRematch={() => {
            setShopOpen(false);
            engineRef.current?.resetMatch(false, false);
          }}
          onReturnToSetup={() => {
            setShopOpen(false);
            engineRef.current?.enterSetup();
          }}
          onExitToPlatform={onExitToPlatform}
        />
      )}
    </div>
  );
};
