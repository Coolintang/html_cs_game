import { useRef } from 'react';
import { MaximizeIcon } from '../components/Icons';
import type { GameModuleDef } from './registry';

interface IframeGameHostProps {
  game: GameModuleDef;
  onExit: () => void;
}

export function IframeGameHost({ game, onExit }: IframeGameHostProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const handleFullscreen = () => {
    const el = containerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-screen overflow-hidden bg-[#0a121a]"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Floating compact return bar pinned top-left */}
      <div
        className="pointer-events-auto fixed left-3 top-3 z-50 flex items-center gap-2 opacity-85 hover:opacity-100 transition-opacity"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          left: 'max(0.75rem, env(safe-area-inset-left))',
        }}
      >
        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#83ebc1]/55 bg-[#091822]/90 px-3 text-xs font-bold text-[#d2fce9] hover:border-[#83ebc1] hover:bg-[#112c3c] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
        >
          <span aria-hidden="true">←</span>
          <span>返回平台</span>
        </button>
        <span className="hidden sm:inline-flex h-9 items-center rounded-[8px] border border-[#fff6d7]/20 bg-[#091822]/85 px-3 text-xs font-semibold text-[#f2e8cf]">
          {game.title}
        </span>
        <button
          type="button"
          onClick={handleFullscreen}
          aria-label="切换全屏"
          title="切换全屏"
          className="flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#fff6d7]/25 bg-[#091822]/88 text-[#f2e8cf] hover:border-[#ffcf6b] hover:text-[#ffcf6b] transition-colors cursor-pointer"
        >
          <MaximizeIcon className="h-4 w-4" />
        </button>
      </div>

      <iframe
        src={game.iframeSrc}
        title={game.title}
        className="h-full w-full border-0 block"
        allow="fullscreen; pointer-lock; autoplay"
      />
    </div>
  );
}
