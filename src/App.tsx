import { useCallback, useEffect, useRef, useState } from 'react';
import { BuyMenu } from './components/BuyMenu';
import { GameHud } from './components/GameHud';
import { KeybindModal } from './components/KeybindModal';
import { LobbyOverlay } from './components/LobbyOverlay';
import { MobileControls } from './components/MobileControls';
import { CSGameEngine } from './game/engine';
import { DEFAULT_KEYBINDINGS, loadKeyBindings, type KeyBindings } from './game/keybindings';
import type {
  BuyItemId,
  CrouchBinding,
  GameMode,
  GrenadeType,
  HudSnapshot,
  MapId,
  QualityPreset,
  TeamChoice,
  TouchControlMode,
  WeaponSlot,
} from './game/types';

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
  stashTotal: 0,
  nearbyLootLabel: null,
  nearbyLootTier: null,
  extractProgress: 0,
  extractZoneName: null,
  extractionSummary: null,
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

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [playerName, setPlayerName] = useState(() => {
    const suffix = Math.floor(100 + Math.random() * 900);
    return `Player_${suffix}`;
  });
  const [roomId, setRoomId] = useState('dust2-public');
  const [mapId, setMapId] = useState<MapId>('dust2');
  const [gameMode, setGameMode] = useState<GameMode>('tdm');
  const [teamChoice, setTeamChoice] = useState<TeamChoice>('auto');
  const [quality, setQuality] = useState<QualityPreset>('auto');
  const [sensitivity, setSensitivity] = useState(0.0022);
  const [muted, setMuted] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [mobileScoreboardOpen, setMobileScoreboardOpen] = useState(false);
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [keybindOpen, setKeybindOpen] = useState(false);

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
    void engineRef.current?.deploy(playerName, roomId, quality, mapId, gameMode, teamChoice);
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
    engineRef.current?.returnToLobby();
  }, []);

  const handleToggleBuyMenu = useCallback(() => {
    setMobileScoreboardOpen(false);
    setFullMapOpen(false);
    engineRef.current?.toggleBuyMenu();
  }, []);

  const handleToggleFullMap = useCallback((next?: boolean) => {
    setFullMapOpen((prev) => (typeof next === 'boolean' ? next : !prev));
  }, []);

  const handleToggleMobileScoreboard = useCallback(() => {
    setMobileScoreboardOpen((prev) => !prev);
  }, []);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#102d36]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={canvasMountRef}
        className={`h-full w-full ${hud.playMode === 'playing' ? 'touch-game-surface' : ''}`}
      />

      {hud.playMode === 'lobby' ? (
        <LobbyOverlay
          hud={hud}
          playerName={playerName}
          roomId={roomId}
          mapId={mapId}
          gameMode={gameMode}
          teamChoice={teamChoice}
          quality={quality}
          sensitivity={sensitivity}
          muted={muted}
          onChangeName={setPlayerName}
          onChangeRoom={setRoomId}
          onChangeMap={handleMapChange}
          onChangeGameMode={handleGameModeChange}
          onChangeTeamChoice={setTeamChoice}
          onChangeQuality={handleQualityChange}
          onChangeSensitivity={handleSensitivityChange}
          onChangeCrouchBinding={(mode: CrouchBinding) => engineRef.current?.setCrouchBinding(mode)}
          onChangeTouchMode={handleTouchModeChange}
          onToggleMute={handleToggleMute}
          onDeploy={handleDeploy}
          onAddBot={() => engineRef.current?.addBot()}
          onClearBots={() => engineRef.current?.clearBots()}
          onOpenKeybinds={handleOpenKeybinds}
        />
      ) : (
        <>
          <GameHud
            hud={hud}
            showScoreboard={showScoreboard || mobileScoreboardOpen}
            fullMapOpen={fullMapOpen}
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
              scoreboardOpen={mobileScoreboardOpen}
              fullMapOpen={fullMapOpen}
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
    </main>
  );
}
