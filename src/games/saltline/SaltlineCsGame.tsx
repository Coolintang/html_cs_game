import { useCallback, useEffect, useRef, useState } from 'react';
import { AnnouncementModal } from '../../components/AnnouncementModal';
import { BuyMenu } from '../../components/BuyMenu';
import { DevDebugPanel } from '../../components/DevDebugPanel';
import { GameHud } from '../../components/GameHud';
import { GraphicsSettingsModal } from '../../components/GraphicsSettingsModal';
import { IosFullscreenModal } from '../../components/IosFullscreenModal';
import { KeybindModal } from '../../components/KeybindModal';
import { LobbyOverlay } from '../../components/LobbyOverlay';
import { MobileControls } from '../../components/MobileControls';
import { CSGameEngine } from '../../game/engine';
import { DEFAULT_KEYBINDINGS, type KeyBindings } from '../../game/keybindings';
import {
  DEFAULT_DEBUG_TOGGLES,
  type BenchmarkResult,
  type DebugRenderToggles,
  type GraphicsSettings,
  type PerformanceSnapshot,
  type QualityTier,
} from '../../game/rendering/types';
import {
  loadMobileLayout,
  resetMobileLayoutOrientation,
  saveMobileLayout,
  type MobileLayoutConfig,
  type MobileOrientation,
} from '../../game/mobileLayout';
import type {
  BuyItemId,
  CrouchBinding,
  GameMode,
  GrenadeType,
  HudSnapshot,
  MapId,
  QualityPreset,
  SquadChoice,
  TeamChoice,
  TouchControlMode,
  WeaponSlot,
} from '../../game/types';
import { setGlobalTouchMode, useGlobalTouchMode } from '../../platform/mobile';

function detectIsIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    Boolean(nav.standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  armor: 0,
  hasHelmet: false,
  score: 1200,
  killStreak: 0,
  streakBanner: null,
  alive: true,
  respawnSeconds: 0,
  activeSlot: 2,
  primaryWeapon: null,
  secondaryWeapon: 'usps',
  activeWeaponKey: 'usps',
  activeGrenade: 'smoke',
  grenades: { smoke: 0, flash: 0, molotov: 0, frag: 0 },
  grenadeCharging: 'none',
  ammo: 12,
  reserve: 36,
  reloading: false,
  reloadProgress: 0,
  scopeLevel: 0,
  flashBlind: 0,
  portalFlash: 0,
  burning: false,
  buyMenuOpen: false,
  buyMessage: null,
  fps: 60,
  resolutionLabel: '1920×1080',
  quality: 'auto',
  mapId: 'dust2',
  gameMode: 'tdm',
  playerTeam: 'CT',
  playerSquad: 1,
  ctScore: 0,
  tScore: 0,
  teamWinner: null,
  pingMs: 0,
  roomId: 'dust2-public',
  roomPlayerCount: 1,
  connected: false,
  pointerLocked: false,
  playMode: 'lobby',
  dragLookFallback: false,
  crosshairSpreadPx: 8,
  hitmarker: 'none',
  damagePopups: [],
  damageFlash: 0,
  botCount: 0,
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  radarBlips: [],
  radarWalls: [],
  scoreboard: [],
  killFeed: [],
  lobbyStats: {
    total: 0,
    list: [
      {
        roomId: 'dust2-public',
        mapId: 'dust2',
        gameMode: 'tdm',
        ctCount: 0,
        tCount: 0,
        botCount: 0,
        count: 0,
        max: 16,
      },
    ],
  },
  serverError: null,
  webglError: null,
  isFirefox: false,
  crouchBinding: 'c-toggle',
  crouching: false,
  keyBindings: { ...DEFAULT_KEYBINDINGS },
  sniperInstability: 0,
  scopeSwayX: 0,
  scopeSwayY: 0,
  breathHolding: false,
  breathRemaining: 3.0,
  breathMax: 3.0,
  breathExhausted: false,
  globalBroadcast: null,
  nukeDropStatus: null,
  raidTimeLeft: 240,
  stormRadius: 62,
  inStorm: false,
  backpackItems: [],
  backpackValue: 0,
  pendingScore: 0,
  stashTotal: 0,
  nearbyLootLabel: null,
  nearbyLootTier: null,
  extractProgress: 0,
  extractZoneName: null,
  extractionSummary: null,
  raidEndedCountdown: 0,
  raidFinalBoard: [],
  isTouchDevice: false,
  touchMode: 'auto',
  touchControlsActive: false,
};

interface SaltlineCsGameProps {
  initialMapId?: MapId;
  onExitToPlatform: () => void;
}

export function SaltlineCsGame({ initialMapId, onExitToPlatform }: SaltlineCsGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CSGameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [playerName, setPlayerName] = useState(() => `特战-${Math.floor(100 + Math.random() * 899)}`);
  const [roomId, setRoomId] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || 'dust2-public').slice(0, 24);
  });
  const [mapId, setMapId] = useState<MapId>(initialMapId ?? 'dust2');
  const [gameMode, setGameMode] = useState<GameMode>('tdm');
  const [teamChoice, setTeamChoice] = useState<TeamChoice>('auto');
  const [squadChoice, setSquadChoice] = useState<SquadChoice>('auto');
  const [quality, setQuality] = useState<QualityPreset>('auto');
  const [sensitivity, setSensitivity] = useState(0.0022);
  const [muted, setMuted] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [keybindModalOpen, setKeybindModalOpen] = useState(false);
  const [graphicsModalOpen, setGraphicsModalOpen] = useState(false);
  const [debugPanelOpen, setDebugPanelOpen] = useState(false);
  const [graphicsSettings, setGraphicsSettings] = useState<GraphicsSettings | null>(null);
  const [benchmarkResult, setBenchmarkResult] = useState<BenchmarkResult | null>(null);
  const [debugToggles, setDebugToggles] = useState<DebugRenderToggles>({ ...DEFAULT_DEBUG_TOGGLES });
  const [perfSnapshot, setPerfSnapshot] = useState<PerformanceSnapshot | null>(null);
  const [announcementOpen, setAnnouncementOpen] = useState(false);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [iosFullscreenOpen, setIosFullscreenOpen] = useState(false);
  const [editingMobileLayout, setEditingMobileLayout] = useState(false);
  const [compactHudPref, setCompactHudPref] = useState<boolean>(() => detectIsIOS());
  const [isIOS] = useState<boolean>(() => detectIsIOS());
  const [isStandalone] = useState<boolean>(() => detectIsStandalone());
  const [mobileLayout, setMobileLayout] = useState<MobileLayoutConfig>(() => loadMobileLayout());

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new CSGameEngine(el, (snapshot) => {
      setHud(snapshot);
      setMapId(snapshot.mapId);
      setGameMode(snapshot.gameMode);
      setQuality(snapshot.quality);
    });
    engineRef.current = engine;
    setGraphicsSettings(engine.getGraphicsSettings());
    setBenchmarkResult(engine.getBenchmarkResult());
    setDebugToggles(engine.getDebugToggles());
    if (initialMapId && initialMapId !== 'dust2') {
      engine.setMap(initialMapId);
    }
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialMapId]);

  // Keep Saltline CS touchMode synchronized with global platform touch preference
  const { touchMode: globalTouchMode } = useGlobalTouchMode();
  useEffect(() => {
    engineRef.current?.setTouchMode(globalTouchMode);
  }, [globalTouchMode]);

  // Poll developer performance telemetry only when F8 panel or Graphics Modal is open
  useEffect(() => {
    if (!debugPanelOpen && !graphicsModalOpen) return;
    const sync = () => {
      const eng = engineRef.current;
      if (!eng) return;
      setPerfSnapshot(eng.getPerformanceSnapshot());
    };
    sync();
    const id = window.setInterval(sync, 250);
    return () => window.clearInterval(id);
  }, [debugPanelOpen, graphicsModalOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(true);
      } else if (e.code === 'F8' && !e.repeat) {
        e.preventDefault();
        setDebugPanelOpen((prev) => !prev);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowScoreboard(false);
      }
    };
    const onBlur = () => setShowScoreboard(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleMapChange = (nextMap: MapId) => {
    setMapId(nextMap);
    engineRef.current?.setMap(nextMap);
  };

  const handleGameModeChange = (nextMode: GameMode) => {
    setGameMode(nextMode);
    engineRef.current?.setGameMode(nextMode);
  };

  const handleQualityChange = (q: QualityPreset) => {
    setQuality(q);
    engineRef.current?.applyQuality(q);
    setGraphicsSettings(engineRef.current?.getGraphicsSettings() ?? null);
  };

  const handleOpenGraphics = () => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setGraphicsSettings(engineRef.current?.getGraphicsSettings() ?? null);
    setBenchmarkResult(engineRef.current?.getBenchmarkResult() ?? null);
    setGraphicsModalOpen(true);
    engineRef.current?.setKeybindModalOpen(true);
  };

  const handleCloseGraphics = () => {
    setGraphicsModalOpen(false);
    engineRef.current?.setKeybindModalOpen(false);
  };

  const handleApplyGraphicsPreset = (tier: QualityTier) => {
    const next = engineRef.current?.applyGraphicsPreset(tier) ?? null;
    if (next) setGraphicsSettings(next);
  };

  const handleUpdateGraphicsSettings = (patch: Partial<GraphicsSettings>) => {
    const next = engineRef.current?.updateGraphicsSettings(patch, true) ?? null;
    if (next) setGraphicsSettings(next);
  };

  const handleResetGraphics = () => {
    const next = engineRef.current?.resetGraphicsSettings() ?? null;
    if (next) setGraphicsSettings(next);
  };

  const handleRunBenchmark = () => {
    const res = engineRef.current?.runGraphicsBenchmark(true) ?? null;
    if (res) setBenchmarkResult(res);
    setGraphicsSettings(engineRef.current?.getGraphicsSettings() ?? null);
  };

  const handleToggleDebug = (patch: Partial<DebugRenderToggles>) => {
    const next = engineRef.current?.setDebugToggles(patch);
    if (next) setDebugToggles(next);
  };

  const handleSensitivityChange = (s: number) => {
    setSensitivity(s);
    engineRef.current?.setSensitivity(s);
  };

  const handleToggleMute = () => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  };

  const handleChangeCrouchBinding = (mode: CrouchBinding) => {
    engineRef.current?.setCrouchBinding(mode);
  };

  const handleChangeTouchMode = (mode: TouchControlMode) => {
    setGlobalTouchMode(mode);
    engineRef.current?.setTouchMode(mode);
  };

  const handleDeploy = () => {
    void engineRef.current?.deploy(
      playerName,
      roomId,
      quality,
      mapId,
      gameMode,
      teamChoice,
      squadChoice
    );
  };

  const handleOpenKeybinds = () => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setKeybindModalOpen(true);
    engineRef.current?.setKeybindModalOpen(true);
  };

  const handleCloseKeybinds = () => {
    setKeybindModalOpen(false);
    engineRef.current?.setKeybindModalOpen(false);
  };

  const handleChangeKeybinds = (next: KeyBindings) => {
    engineRef.current?.setKeyBindings(next);
  };

  const handleResetKeybinds = () => {
    engineRef.current?.resetKeyBindings();
  };

  const handleTouchMove = useCallback((x: number, y: number, sprint: boolean) => {
    engineRef.current?.setTouchMove(x, y, sprint);
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.addTouchLook(dx, dy);
  }, []);

  const handleTouchFire = useCallback((down: boolean) => {
    engineRef.current?.setTouchFire(down);
  }, []);

  const handleTouchSecondary = useCallback((down: boolean) => {
    engineRef.current?.setTouchSecondary(down);
  }, []);

  const handleTouchJump = useCallback(() => {
    engineRef.current?.triggerTouchJump();
  }, []);

  const handleTouchToggleCrouch = useCallback(() => {
    engineRef.current?.toggleTouchCrouch();
  }, []);

  const handleTouchRoll = useCallback(() => {
    engineRef.current?.triggerTouchRoll();
  }, []);

  const handleTouchReload = useCallback(() => {
    engineRef.current?.triggerTouchReload();
  }, []);

  const handleToggleFullMap = useCallback((next?: boolean) => {
    setFullMapOpen((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleToggleScoreboard = useCallback(() => {
    setShowScoreboard((prev) => !prev);
  }, []);

  const handleRequestFullscreen = useCallback(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    const isFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    if (isIOS && !isStandalone) {
      setIosFullscreenOpen(true);
      return;
    }
    if (isFs) {
      void doc.exitFullscreen?.();
      return;
    }
    if (typeof root.requestFullscreen === 'function') {
      void root.requestFullscreen().catch(() => {
        if (isIOS) setIosFullscreenOpen(true);
      });
    } else if (typeof root.webkitRequestFullscreen === 'function') {
      try {
        void root.webkitRequestFullscreen();
      } catch {
        if (isIOS) setIosFullscreenOpen(true);
      }
    } else if (isIOS) {
      setIosFullscreenOpen(true);
    }
  }, [isIOS, isStandalone]);

  const handleChangeMobileLayout = useCallback((next: MobileLayoutConfig) => {
    saveMobileLayout(next);
    setMobileLayout(next);
  }, []);

  const handleResetMobileLayout = useCallback((orientation: MobileOrientation) => {
    setMobileLayout((prev) => {
      const next = resetMobileLayoutOrientation(prev, orientation);
      saveMobileLayout(next);
      return next;
    });
  }, []);

  const handleToggleEditMobileLayout = useCallback((open?: boolean) => {
    setEditingMobileLayout((prev) => (typeof open === 'boolean' ? open : !prev));
  }, []);

  const handleReturnToLobby = useCallback(() => {
    setFullMapOpen(false);
    setShowScoreboard(false);
    setEditingMobileLayout(false);
    engineRef.current?.returnToLobby();
  }, []);

  return (
    <main
      className="relative w-screen overflow-hidden bg-[#1e4a58] select-none"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* 3D WebGL viewport */}
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full" />

      {hud.playMode === 'lobby' ? (
        <LobbyOverlay
          hud={hud}
          playerName={playerName}
          roomId={roomId}
          mapId={mapId}
          gameMode={gameMode}
          teamChoice={teamChoice}
          squadChoice={squadChoice}
          quality={quality}
          sensitivity={sensitivity}
          muted={muted}
          onChangeName={setPlayerName}
          onChangeRoom={setRoomId}
          onChangeMap={handleMapChange}
          onChangeGameMode={handleGameModeChange}
          onChangeTeamChoice={setTeamChoice}
          onChangeSquadChoice={setSquadChoice}
          onChangeQuality={handleQualityChange}
          onChangeSensitivity={handleSensitivityChange}
          onChangeCrouchBinding={handleChangeCrouchBinding}
          onChangeTouchMode={handleChangeTouchMode}
          onToggleMute={handleToggleMute}
          onDeploy={handleDeploy}
          onAddBot={() => engineRef.current?.addBot()}
          onClearBots={() => engineRef.current?.clearBots()}
          onOpenKeybinds={handleOpenKeybinds}
          onOpenGraphics={handleOpenGraphics}
          onOpenAnnouncement={() => setAnnouncementOpen(true)}
          onExitToPlatform={onExitToPlatform}
          isIOS={isIOS}
          isStandalone={isStandalone}
          onRequestFullscreen={handleRequestFullscreen}
          onOpenMobileLayoutEditor={() => setEditingMobileLayout(true)}
        />
      ) : (
        <>
          <GameHud
            hud={hud}
            showScoreboard={showScoreboard}
            fullMapOpen={fullMapOpen}
            onToggleFullMap={handleToggleFullMap}
            onCloseScoreboard={() => setShowScoreboard(false)}
            onSelectSlot={(slot: WeaponSlot, grenade?: GrenadeType) =>
              engineRef.current?.switchSlot(slot, grenade)
            }
            onToggleBuyMenu={() => engineRef.current?.toggleBuyMenu()}
            onCycleScope={() => engineRef.current?.cycleScope()}
            onInteractLoot={() => engineRef.current?.interactLoot()}
            onRestartExtraction={() => engineRef.current?.restartExtractionRaid()}
            onRequestPointerLock={() => void engineRef.current?.requestPointerLockSafe()}
            onReturnToLobby={handleReturnToLobby}
            onOpenKeybinds={handleOpenKeybinds}
            onOpenGraphics={handleOpenGraphics}
            editingMobileLayout={editingMobileLayout}
            compactIosHud={compactHudPref}
          />
          {hud.touchControlsActive &&
            !hud.buyMenuOpen &&
            !hud.extractionSummary &&
            !keybindModalOpen && (
              <MobileControls
                hud={hud}
                layout={mobileLayout}
                editingLayout={editingMobileLayout}
                scoreboardOpen={showScoreboard}
                fullMapOpen={fullMapOpen}
                onChangeLayout={handleChangeMobileLayout}
                onResetLayout={handleResetMobileLayout}
                onToggleEditLayout={handleToggleEditMobileLayout}
                onRequestFullscreen={handleRequestFullscreen}
                onTouchMove={handleTouchMove}
                onTouchLook={handleTouchLook}
                onTouchFire={handleTouchFire}
                onTouchSecondary={handleTouchSecondary}
                onTouchJump={handleTouchJump}
                onToggleCrouch={handleTouchToggleCrouch}
                onTouchRoll={handleTouchRoll}
                onTouchReload={handleTouchReload}
                onToggleBuyMenu={() => engineRef.current?.toggleBuyMenu()}
                onToggleScoreboard={handleToggleScoreboard}
                onToggleFullMap={() => handleToggleFullMap()}
                onReturnToLobby={handleReturnToLobby}
              />
            )}
          {hud.buyMenuOpen && (
            <BuyMenu
              hud={hud}
              onBuy={(itemId: BuyItemId) => engineRef.current?.buyItem(itemId)}
              onClose={() => engineRef.current?.closeBuyMenu()}
            />
          )}
        </>
      )}

      {hud.playMode === 'lobby' && editingMobileLayout && (
        <MobileControls
          hud={hud}
          layout={mobileLayout}
          editingLayout={true}
          previewOnly={true}
          scoreboardOpen={false}
          fullMapOpen={false}
          onChangeLayout={handleChangeMobileLayout}
          onResetLayout={handleResetMobileLayout}
          onToggleEditLayout={handleToggleEditMobileLayout}
          onRequestFullscreen={handleRequestFullscreen}
          onTouchMove={handleTouchMove}
          onTouchLook={handleTouchLook}
          onTouchFire={handleTouchFire}
          onTouchSecondary={handleTouchSecondary}
          onTouchJump={handleTouchJump}
          onToggleCrouch={handleTouchToggleCrouch}
          onTouchRoll={handleTouchRoll}
          onTouchReload={handleTouchReload}
          onToggleBuyMenu={() => {}}
          onToggleScoreboard={() => {}}
          onToggleFullMap={() => {}}
          onReturnToLobby={handleReturnToLobby}
        />
      )}

      {iosFullscreenOpen && (
        <IosFullscreenModal
          isStandalone={isStandalone}
          compactHud={compactHudPref}
          onToggleCompactHud={() => setCompactHudPref((v) => !v)}
          onOpenLayoutEditor={() => {
            setIosFullscreenOpen(false);
            setEditingMobileLayout(true);
          }}
          onClose={() => setIosFullscreenOpen(false)}
        />
      )}

      {keybindModalOpen && (
        <KeybindModal
          bindings={hud.keyBindings}
          onChange={handleChangeKeybinds}
          onReset={handleResetKeybinds}
          onClose={handleCloseKeybinds}
        />
      )}

      {graphicsModalOpen && graphicsSettings && (
        <GraphicsSettingsModal
          settings={graphicsSettings}
          benchmark={benchmarkResult}
          liveFps={perfSnapshot?.fps ?? hud.fps}
          actualResolutionLabel={
            perfSnapshot
              ? `${perfSnapshot.actualWidth}×${perfSnapshot.actualHeight}`
              : hud.resolutionLabel
          }
          debugPanelOpen={debugPanelOpen}
          onApplyPreset={handleApplyGraphicsPreset}
          onUpdateSettings={handleUpdateGraphicsSettings}
          onReset={handleResetGraphics}
          onRunBenchmark={handleRunBenchmark}
          onToggleDebugPanel={() => setDebugPanelOpen((v) => !v)}
          onClose={handleCloseGraphics}
        />
      )}

      {debugPanelOpen && (
        <DevDebugPanel
          snapshot={perfSnapshot}
          toggles={debugToggles}
          onToggle={handleToggleDebug}
          onOpenGraphics={handleOpenGraphics}
          onClose={() => setDebugPanelOpen(false)}
        />
      )}

      {announcementOpen && (
        <AnnouncementModal onClose={() => setAnnouncementOpen(false)} />
      )}
    </main>
  );
}
