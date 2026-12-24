import { useEffect, useRef, useState } from 'react';
import { BuyMenu } from './components/BuyMenu';
import { GameHud } from './components/GameHud';
import { LobbyOverlay } from './components/LobbyOverlay';
import { CSGameEngine } from './game/engine';
import type {
  BuyItemId,
  CrouchBinding,
  GameMode,
  GrenadeType,
  HudSnapshot,
  MapId,
  QualityPreset,
  TeamChoice,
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
  activeGrenade: 'smoke',
  grenades: { smoke: 0, flash: 0, molotov: 0 },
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

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#102d36]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="h-full w-full" />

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
          onToggleMute={handleToggleMute}
          onDeploy={handleDeploy}
          onAddBot={() => engineRef.current?.addBot()}
          onClearBots={() => engineRef.current?.clearBots()}
        />
      ) : (
        <>
          <GameHud
            hud={hud}
            showScoreboard={showScoreboard}
            onSelectSlot={handleSelectSlot}
            onToggleBuyMenu={() => engineRef.current?.toggleBuyMenu()}
            onCycleScope={() => engineRef.current?.cycleScope()}
            onInteractLoot={() => engineRef.current?.interactLoot()}
            onRestartExtraction={() => engineRef.current?.restartExtractionRaid()}
            onRequestPointerLock={() => void engineRef.current?.requestPointerLockSafe()}
            onReturnToLobby={() => engineRef.current?.returnToLobby()}
          />
          {hud.buyMenuOpen && (
            <BuyMenu
              hud={hud}
              onBuy={handleBuyItem}
              onClose={() => engineRef.current?.closeBuyMenu()}
            />
          )}
        </>
      )}
    </main>
  );
}
