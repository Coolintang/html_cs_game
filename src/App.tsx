import { useCallback, useEffect, useState } from 'react';
import { AnnouncementModal } from './components/AnnouncementModal';
import type { MapId } from './game/types';
import { SaltlineCsGame } from './games/saltline/SaltlineCsGame';
import { SaltlineAimRange } from './games/aim-range/SaltlineAimRange';
import { GluteTrainerGame } from './games/glute-trainer/GluteTrainerGame';
import { SaltlineTankGame } from './games/saltline-tank/SaltlineTankGame';
import { StarlightGuardGame } from './games/starlight-guard/StarlightGuardGame';
import { IframeGameHost } from './platform/IframeGameHost';
import { PlatformHub } from './platform/PlatformHub';
import { getGameById } from './platform/registry';

function resolveInitialGameId(): string | null {
  if (typeof window === 'undefined') return null;
  // Preserve direct multiplayer invite links (?room=...) by launching Saltline CS directly
  const params = new URLSearchParams(window.location.search);
  if (params.get('room')) {
    return 'saltline-cs';
  }
  const match = window.location.hash.match(/^#\/game\/([a-z0-9_-]+)/i);
  if (match) {
    const found = getGameById(match[1]);
    if (found && found.status === 'playable') {
      return found.id;
    }
  }
  return null;
}

export function App() {
  const [activeGameId, setActiveGameId] = useState<string | null>(() => resolveInitialGameId());
  const [saltlineInitialMap, setSaltlineInitialMap] = useState<MapId | undefined>(undefined);
  const [announcementOpen, setAnnouncementOpen] = useState(false);

  // Sync visualViewport height CSS variable at platform root
  useEffect(() => {
    let rafId: number | null = null;
    const applyViewportHeight = () => {
      const vv = window.visualViewport;
      const rawH = vv && vv.height > 0 ? vv.height : window.innerHeight;
      if (rawH > 0) {
        const h = Math.round(rawH);
        document.documentElement.style.setProperty('--app-h', `${h}px`);
      }
    };
    const syncViewport = () => {
      applyViewportHeight();
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        applyViewportHeight();
      });
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);
    };
  }, []);

  // Keep browser hash navigation (#/game/<id>) synchronized with platform state
  useEffect(() => {
    const onHashChange = () => {
      const match = window.location.hash.match(/^#\/game\/([a-z0-9_-]+)/i);
      if (match) {
        const found = getGameById(match[1]);
        if (found && found.status === 'playable') {
          setActiveGameId(found.id);
          return;
        }
      }
      setActiveGameId(null);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const handleLaunchGame = useCallback((gameId: string, options?: { mapId?: MapId }) => {
    const mod = getGameById(gameId);
    if (!mod || mod.status !== 'playable') return;
    setSaltlineInitialMap(options?.mapId);
    setActiveGameId(mod.id);
    if (typeof window !== 'undefined') {
      const targetHash = `#/game/${mod.id}`;
      if (window.location.hash !== targetHash) {
        window.history.pushState(null, '', targetHash);
      }
    }
  }, []);

  const handleExitToPlatform = useCallback(() => {
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    setActiveGameId(null);
    setSaltlineInitialMap(undefined);
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.pushState(null, '', window.location.pathname + window.location.search);
    }
  }, []);

  const activeGame = getGameById(activeGameId);

  if (activeGame?.id === 'saltline-cs') {
    return (
      <SaltlineCsGame
        initialMapId={saltlineInitialMap}
        onExitToPlatform={handleExitToPlatform}
      />
    );
  }

  if (activeGame?.id === 'aim-range') {
    return <SaltlineAimRange onExitToPlatform={handleExitToPlatform} />;
  }

  if (activeGame?.id === 'glute-trainer') {
    return <GluteTrainerGame onExitToPlatform={handleExitToPlatform} />;
  }

  if (activeGame?.id === 'saltline-tank') {
    return <SaltlineTankGame onExitToPlatform={handleExitToPlatform} />;
  }

  if (activeGame?.id === 'starlight-guard') {
    return <StarlightGuardGame onExitToPlatform={handleExitToPlatform} />;
  }

  if (activeGame && activeGame.launchMode === 'iframe' && activeGame.iframeSrc) {
    return <IframeGameHost game={activeGame} onExit={handleExitToPlatform} />;
  }

  return (
    <>
      <PlatformHub
        onLaunchGame={handleLaunchGame}
        onOpenAnnouncement={() => setAnnouncementOpen(true)}
      />
      {announcementOpen && (
        <AnnouncementModal onClose={() => setAnnouncementOpen(false)} />
      )}
    </>
  );
}

export default App;
