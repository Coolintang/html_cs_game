import { useCallback, useEffect, useRef, useState } from 'react';
import { AnnouncementModal } from './components/AnnouncementModal';
import { BuyMenu } from './components/BuyMenu';
import { GameHud } from './components/GameHud';
import { IosFullscreenModal } from './components/IosFullscreenModal';
import { KeybindModal } from './components/KeybindModal';
import { LobbyOverlay } from './components/LobbyOverlay';
import { MobileControls } from './components/MobileControls';
import { CSGameEngine } from './game/engine';
import { DEFAULT_KEYBINDINGS, loadKeyBindings, type KeyBindings } from './game/keybindings';
import {
  loadMobileLayout,
  resetMobileLayoutOrientation,
  saveMobileLayout,
  type MobileLayoutConfig,
  type MobileOrientation,
} from './game/mobileLayout';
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
} from './game/types';

function detectIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(
    nav.standalone === true ||
      window.matchMedia?.('(display-mode: standalone)').matches ||
      window.matchMedia?.('(display-mode: fullscreen)').matches,
  );
}

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  armor: 0,
  hasHelmet: false,
  score: 0,
  killStreak: 0,
  streakBanner: null,
  alive: true,
  respawnSeconds: 0,
  activeSlot: 2,
  primaryWeapon: null,
  secondaryWeapon: 'usps',
  activeWeaponKey: 'usps',
  activeGrenade: 'frag',
  grenades: { smoke: 0, flash: 0, molotov: 0, frag: 0 },
  grenadeCharging: 'none',
  ammo: 12,
  reserve: 48,
  reloading: false,
  reloadProgress: 0,
  scopeLevel: 0,
  flashBlind: 0,
  portalFlash: 0,
  burning: false,
  buyMenuOpen: false,
  buyMessage: null,
  fps: 60,
  resolutionLabel: '自动流畅 (≤1080p)',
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
  crosshairSpreadPx: 6,
  hitmarker: 'none',
  damagePopups: [],
  damageFlash: 0,
  botCount: 3,
  playerX: 0,
  playerZ: 36,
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
        botCount: 3,
        ctCount: 0,
        tCount: 0,
        count: 0,
        max: 16,
      },
    ],
  },
  serverError: null,
  webglError: null,
  isFirefox: false,
  crouchBinding: 'ctrl-hold',
  crouching: false,
  raidTimeLeft: 240,
  stormRadius: 56,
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
  keyBindings: typeof window !== 'undefined' ? loadKeyBindings() : { ...DEFAULT_KEYBINDINGS },
  sniperInstability: 0,
  scopeSwayX: 0,
  scopeSwayY: 0,
  globalBroadcast: null,
  nukeDropStatus: null,
  isTouchDevice: false,
  touchMode: 'auto',
  touchControlsActive: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CSGameEngine | null>(null);

  const [isIOS] = useState(detectIOS);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [playerName, setPlayerName] = useState(() => {
    const suffix = Math.floor(100 + Math.random() * 900);
    return `Player_${suffix}`;
  });
  const [roomId, setRoomId] = useState('dust2-public');
  const [mapId, setMapId] = useState<MapId>('dust2');
  const [gameMode, setGameMode] = useState<GameMode>('tdm');
  const [teamChoice, setTeamChoice] = useState<TeamChoice>('auto');
  const [squadChoice, setSquadChoice] = useState<SquadChoice>('auto');
  const [quality, setQuality] = useState<QualityPreset>('auto');
  const [sensitivity, setSensitivity] = useState(0.0022);
  const [muted, setMuted] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [mobileScoreboardOpen, setMobileScoreboardOpen] = useState(false);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [keybindOpen, setKeybindOpen] = useState(false);
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  const [mobileLayout, setMobileLayout] = useState<MobileLayoutConfig>(() => loadMobileLayout());
  const [editingMobileLayout, setEditingMobileLayout] = useState(false);
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [compactIosHud, setCompactIosHud] = useState(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage.getItem('skyport_compact_ios_hud');
      if (saved !== null) return saved === '1';
    } catch {
      // ignore
    }
    return detectIOS();
  });

  // Sync real visualViewport height (--app-h) for iOS Safari address bar & orientation changes
  useEffect(() => {
    const syncViewport = () => {
      const vv = window.visualViewport;
      const h = Math.round(vv?.height ?? window.innerHeight);
      const w = Math.round(vv?.width ?? window.innerWidth);
      document.documentElement.style.setProperty('--app-h', `${Math.max(300, h)}px`);
      document.documentElement.style.setProperty('--app-w', `${Math.max(300, w)}px`);
      setIsStandalone(detectStandalone());
    };

    const handleOrientation = () => {
      syncViewport();
      window.setTimeout(syncViewport, 150);
      window.setTimeout(syncViewport, 420);
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', handleOrientation);
    window.visualViewport?.addEventListener('resize', syncViewport);
    window.visualViewport?.addEventListener('scroll', syncViewport);
    return () => {
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', handleOrientation);
      window.visualViewport?.removeEventListener('resize', syncViewport);
      window.visualViewport?.removeEventListener('scroll', syncViewport);
    };
  }, []);

  // Prevent iOS Safari pinch-zoom gestures and scroll drift while playing or editing controls
  useEffect(() => {
    if (hud.playMode !== 'playing' && !editingMobileLayout) return;

    const blockGesture = (e: Event) => {
      e.preventDefault();
    };
    const lockScrollTop = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
    };

    window.scrollTo(0, 0);
    document.addEventListener('gesturestart', blockGesture, { passive: false });
    document.addEventListener('gesturechange', blockGesture, { passive: false });
    document.addEventListener('gestureend', blockGesture, { passive: false });
    window.addEventListener('scroll', lockScrollTop, { passive: true });
    return () => {
      document.removeEventListener('gesturestart', blockGesture);
      document.removeEventListener('gesturechange', blockGesture);
      document.removeEventListener('gestureend', blockGesture);
      window.removeEventListener('scroll', lockScrollTop);
    };
  }, [hud.playMode, editingMobileLayout]);

  // Mount Three.js engine once inside isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new CSGameEngine(mount, (snapshot) => {
      setHud(snapshot);
      setMapId(snapshot.mapId);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Hold-TAB scoreboard binding during active match
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && hud.playMode === 'playing' && !hud.buyMenuOpen) {
        e.preventDefault();
        setShowScoreboard(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        setShowScoreboard(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [hud.playMode, hud.buyMenuOpen]);

  const handleMapChange = (nextMap: MapId) => {
    setMapId(nextMap);
    engineRef.current?.setMap(nextMap);
  };

  const handleGameModeChange = (nextMode: GameMode) => {
    setGameMode(nextMode);
    engineRef.current?.setGameMode(nextMode);
  };

  const handleQualityChange = (preset: QualityPreset) => {
    setQuality(preset);
    engineRef.current?.applyQuality(preset);
  };

  const handleSensitivityChange = (val: number) => {
    setSensitivity(val);
    engineRef.current?.setSensitivity(val);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const handleDeploy = () => {
    setEditingMobileLayout(false);
    setAnnouncementOpen(false);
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

  const handleSelectSlot = (slot: WeaponSlot, grenade?: GrenadeType) => {
    engineRef.current?.switchSlot(slot, grenade);
  };

  const handleBuyItem = (itemId: BuyItemId) => {
    engineRef.current?.buyItem(itemId);
  };

  const handleOpenKeybinds = () => {
    setKeybindOpen(true);
    engineRef.current?.setKeybindModalOpen(true);
  };

  const handleCloseKeybinds = () => {
    setKeybindOpen(false);
    engineRef.current?.setKeybindModalOpen(false);
  };

  const handleChangeKeybinds = (next: KeyBindings) => {
    engineRef.current?.setKeyBindings(next);
  };

  const handleResetKeybinds = () => {
    engineRef.current?.resetKeyBindings();
  };

  const handleTouchModeChange = useCallback((mode: TouchControlMode) => {
    engineRef.current?.setTouchMode(mode);
  }, []);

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

  const handleToggleCrouch = useCallback(() => {
    engineRef.current?.toggleTouchCrouch();
  }, []);

  const handleTouchRoll = useCallback(() => {
    engineRef.current?.triggerTouchRoll();
  }, []);

  const handleTouchReload = useCallback(() => {
    engineRef.current?.triggerTouchReload();
  }, []);

  const handleReturnToLobby = useCallback(() => {
    setMobileScoreboardOpen(false);
    setFullMapOpen(false);
    setEditingMobileLayout(false);
    engineRef.current?.returnToLobby();
  }, []);

  const handleToggleBuyMenu = useCallback(() => {
    setMobileScoreboardOpen(false);
    setFullMapOpen(false);
    setEditingMobileLayout(false);
    engineRef.current?.toggleBuyMenu();
  }, []);

  const handleToggleFullMap = useCallback((next?: boolean) => {
    setFullMapOpen((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleToggleMobileScoreboard = useCallback(() => {
    setMobileScoreboardOpen((prev) => !prev);
  }, []);

  const handleChangeMobileLayout = useCallback((next: MobileLayoutConfig) => {
    setMobileLayout(next);
    saveMobileLayout(next);
  }, []);

  const handleResetMobileLayout = useCallback((orientation: MobileOrientation) => {
    setMobileLayout((prev) => {
      const next = resetMobileLayoutOrientation(prev, orientation);
      saveMobileLayout(next);
      return next;
    });
  }, []);

  const handleToggleEditLayout = useCallback((open?: boolean) => {
    setMobileScoreboardOpen(false);
    setFullMapOpen(false);
    setEditingMobileLayout((prev) => (typeof open === 'boolean' ? open : !prev));
  }, []);

  const handleToggleCompactIosHud = useCallback(() => {
    setCompactIosHud((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('skyport_compact_ios_hud', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const handleSmartFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };

    const isFs = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    if (isFs) {
      try {
        if (doc.exitFullscreen) void doc.exitFullscreen().catch(() => {});
        else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      } catch {
        // ignore
      }
      return;
    }

    // iPhone Safari does not expose standard Fullscreen API -> show targeted iOS guide modal
    const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (!req || (isIOS && !el.requestFullscreen && !el.webkitRequestFullscreen)) {
      setIosGuideOpen(true);
      return;
    }

    try {
      const maybePromise = req.call(el);
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        void (maybePromise as Promise<void>).catch(() => {
          if (isIOS) setIosGuideOpen(true);
        });
      }
    } catch {
      if (isIOS) setIosGuideOpen(true);
    }
  }, [isIOS]);

  return (
    <main
      className="relative w-full overflow-hidden bg-[#102d36]"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className={`h-full w-full ${hud.playMode === 'playing' ? 'touch-game-surface' : ''}`}
      />

      {hud.playMode === 'lobby' ? (
        <>
          {!editingMobileLayout && (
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
              isIOS={isIOS}
              isStandalone={isStandalone}
              onChangeName={setPlayerName}
              onChangeRoom={setRoomId}
              onChangeMap={handleMapChange}
              onChangeGameMode={handleGameModeChange}
              onChangeTeamChoice={setTeamChoice}
              onChangeSquadChoice={setSquadChoice}
              onChangeQuality={handleQualityChange}
              onChangeSensitivity={handleSensitivityChange}
              onChangeCrouchBinding={(mode: CrouchBinding) => engineRef.current?.setCrouchBinding(mode)}
              onChangeTouchMode={handleTouchModeChange}
              onToggleMute={handleToggleMute}
              onDeploy={handleDeploy}
              onAddBot={() => engineRef.current?.addBot()}
              onClearBots={() => engineRef.current?.clearBots()}
              onOpenKeybinds={handleOpenKeybinds}
              onOpenAnnouncement={() => setAnnouncementOpen(true)}
              onRequestFullscreen={handleSmartFullscreen}
              onOpenMobileLayoutEditor={() => handleToggleEditLayout(true)}
            />
          )}
          {editingMobileLayout && (
            <MobileControls
              hud={hud}
              layout={mobileLayout}
              editingLayout
              previewOnly
              scoreboardOpen={false}
              fullMapOpen={false}
              onChangeLayout={handleChangeMobileLayout}
              onResetLayout={handleResetMobileLayout}
              onToggleEditLayout={handleToggleEditLayout}
              onRequestFullscreen={handleSmartFullscreen}
              onTouchMove={handleTouchMove}
              onTouchLook={handleTouchLook}
              onTouchFire={handleTouchFire}
              onTouchSecondary={handleTouchSecondary}
              onTouchJump={handleTouchJump}
              onToggleCrouch={handleToggleCrouch}
              onTouchRoll={handleTouchRoll}
              onTouchReload={handleTouchReload}
              onToggleBuyMenu={handleToggleBuyMenu}
              onToggleScoreboard={handleToggleMobileScoreboard}
              onToggleFullMap={() => handleToggleFullMap()}
              onReturnToLobby={handleReturnToLobby}
            />
          )}
        </>
      ) : (
        <>
          <GameHud
            hud={hud}
            showScoreboard={showScoreboard || mobileScoreboardOpen}
            fullMapOpen={fullMapOpen}
            editingMobileLayout={editingMobileLayout}
            compactIosHud={compactIosHud}
            onToggleFullMap={handleToggleFullMap}
            onCloseScoreboard={() => setMobileScoreboardOpen(false)}
            onSelectSlot={handleSelectSlot}
            onToggleBuyMenu={handleToggleBuyMenu}
            onCycleScope={() => engineRef.current?.cycleScope()}
            onInteractLoot={() => engineRef.current?.interactLoot()}
            onRestartExtraction={() => engineRef.current?.restartExtractionRaid()}
            onRequestPointerLock={() => void engineRef.current?.requestPointerLockSafe()}
            onReturnToLobby={handleReturnToLobby}
            onOpenKeybinds={handleOpenKeybinds}
          />
          {hud.touchControlsActive && !hud.buyMenuOpen && !hud.extractionSummary && (
            <MobileControls
              hud={hud}
              layout={mobileLayout}
              editingLayout={editingMobileLayout}
              scoreboardOpen={mobileScoreboardOpen}
              fullMapOpen={fullMapOpen}
              onChangeLayout={handleChangeMobileLayout}
              onResetLayout={handleResetMobileLayout}
              onToggleEditLayout={handleToggleEditLayout}
              onRequestFullscreen={handleSmartFullscreen}
              onTouchMove={handleTouchMove}
              onTouchLook={handleTouchLook}
              onTouchFire={handleTouchFire}
              onTouchSecondary={handleTouchSecondary}
              onTouchJump={handleTouchJump}
              onToggleCrouch={handleToggleCrouch}
              onTouchRoll={handleTouchRoll}
              onTouchReload={handleTouchReload}
              onToggleBuyMenu={handleToggleBuyMenu}
              onToggleScoreboard={handleToggleMobileScoreboard}
              onToggleFullMap={() => handleToggleFullMap()}
              onReturnToLobby={handleReturnToLobby}
            />
          )}
          {hud.buyMenuOpen && (
            <BuyMenu
              hud={hud}
              onBuy={handleBuyItem}
              onClose={() => engineRef.current?.closeBuyMenu()}
            />
          )}
        </>
      )}

      {keybindOpen && (
        <KeybindModal
          bindings={hud.keyBindings}
          onChange={handleChangeKeybinds}
          onReset={handleResetKeybinds}
          onClose={handleCloseKeybinds}
        />
      )}

      {iosGuideOpen && (
        <IosFullscreenModal
          isStandalone={isStandalone}
          compactHud={compactIosHud}
          onToggleCompactHud={handleToggleCompactIosHud}
          onOpenLayoutEditor={() => handleToggleEditLayout(true)}
          onClose={() => setIosGuideOpen(false)}
        />
      )}

      {announcementOpen && (
        <AnnouncementModal onClose={() => setAnnouncementOpen(false)} />
      )}
    </main>
  );
}
