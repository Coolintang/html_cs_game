import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { LobbyOverlay } from './components/LobbyOverlay';
import { CSGameEngine } from './game/engine';
import type { HudSnapshot, QualityPreset, WeaponId } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  hp: 100,
  armor: 100,
  alive: true,
  respawnSeconds: 0,
  weaponId: 1,
  ammo: 30,
  reserve: 90,
  reloading: false,
  fps: 60,
  resolutionLabel: '4K UHD (3840×2160)',
  quality: '4k',
  pingMs: 0,
  roomId: 'dust2-public',
  roomPlayerCount: 1,
  connected: false,
  pointerLocked: false,
  playMode: 'lobby',
  dragLookFallback: false,
  crosshairSpreadPx: 6,
  hitmarker: 'none',
  damageFlash: 0,
  botCount: 2,
  scoreboard: [],
  killFeed: [],
  lobbyStats: {
    total: 0,
    list: [{ roomId: 'dust2-public', count: 0, max: 16 }],
  },
  serverError: null,
  webglError: null,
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
  const [quality, setQuality] = useState<QualityPreset>('4k');
  const [sensitivity, setSensitivity] = useState(0.0022);
  const [muted, setMuted] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);

  // Mount Three.js engine once inside isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const engine = new CSGameEngine(mount, (snapshot) => {
      setHud(snapshot);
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
      if (e.code === 'Tab' && hud.playMode === 'playing') {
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
  }, [hud.playMode]);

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
    void engineRef.current?.deploy(playerName, roomId, quality);
  };

  const handleSelectWeapon = (id: WeaponId) => {
    engineRef.current?.switchWeapon(id);
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0b0e14]">
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={canvasMountRef} className="h-full w-full" />

      {hud.playMode === 'lobby' ? (
        <LobbyOverlay
          hud={hud}
          playerName={playerName}
          roomId={roomId}
          quality={quality}
          sensitivity={sensitivity}
          muted={muted}
          onChangeName={setPlayerName}
          onChangeRoom={setRoomId}
          onChangeQuality={handleQualityChange}
          onChangeSensitivity={handleSensitivityChange}
          onToggleMute={handleToggleMute}
          onDeploy={handleDeploy}
          onAddBot={() => engineRef.current?.addBot()}
          onClearBots={() => engineRef.current?.clearBots()}
        />
      ) : (
        <GameHud
          hud={hud}
          showScoreboard={showScoreboard}
          onSelectWeapon={handleSelectWeapon}
          onRequestPointerLock={() => void engineRef.current?.requestPointerLockSafe()}
          onReturnToLobby={() => engineRef.current?.returnToLobby()}
        />
      )}
    </main>
  );
}
