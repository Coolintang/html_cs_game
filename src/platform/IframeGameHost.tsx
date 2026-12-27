import { useMemo, useRef } from 'react';
import { MaximizeIcon } from '../components/Icons';
import {
  UnifiedMobileControls,
  createIframePresetProfile,
  useFullscreenHelper,
} from './mobile';
import type { GameModuleDef } from './registry';

interface IframeGameHostProps {
  game: GameModuleDef;
  onExit: () => void;
}

/**
 * 独立 HTML5 / WebGL 沙箱宿主：
 * 任何未来注册的 iframe 游戏只需在 registry.ts 中指定 `mobilePreset`
 * （如 'arcade' | 'fps' | 'flight' | 'vehicle' | 'aim'），
 * 即可自动获得平台统一虚拟手柄，并通过 postMessage({ source: 'saltline-mobile-pad' }) 接收操控信号。
 */
export function IframeGameHost({ game, onExit }: IframeGameHostProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const { isFullscreen, iosHintOpen, setIosHintOpen, toggleFullscreen } = useFullscreenHelper();

  const mobileProfile = useMemo(() => {
    if (!game.mobilePreset || game.mobilePreset === 'none') return null;
    return createIframePresetProfile(game.id, game.title, game.mobilePreset, iframeRef);
  }, [game.id, game.title, game.mobilePreset]);

  return (
    <div
      className="touch-game-surface relative w-screen overflow-hidden bg-[#0a121a]"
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
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] border border-[#83ebc1]/55 bg-[#091822]/90 px-3 text-xs font-bold text-[#d2fce9] hover:border-[#83ebc1] hover:bg-[#112c3c] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
        >
          <span aria-hidden="true">←</span>
          <span>返回平台</span>
        </button>
        <span className="hidden sm:inline-flex min-h-[40px] items-center rounded-[8px] border border-[#fff6d7]/20 bg-[#091822]/85 px-3 text-xs font-semibold text-[#f2e8cf]">
          {game.title}
        </span>
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? '退出全屏' : '切换全屏'}
          title={isFullscreen ? '退出全屏' : '切换全屏'}
          className="flex h-10 w-10 items-center justify-center rounded-[8px] border border-[#fff6d7]/25 bg-[#091822]/88 text-[#f2e8cf] hover:border-[#ffcf6b] hover:text-[#ffcf6b] transition-colors cursor-pointer"
        >
          <MaximizeIcon className="h-4 w-4" />
        </button>
      </div>

      <iframe
        ref={iframeRef}
        src={game.iframeSrc}
        title={game.title}
        className="h-full w-full border-0 block"
        allow="fullscreen; pointer-lock; autoplay"
      />

      {mobileProfile && <UnifiedMobileControls profile={mobileProfile} zIndexClass="z-40" />}

      {iosHintOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-[12px] border border-[#ffcf6b]/45 bg-[#0a1826] p-5 text-sm text-[#e8f0f6]">
            <div className="font-bold text-[#ffcf6b]">iOS Safari 全屏提示</div>
            <p className="mt-2 text-xs leading-relaxed text-[#c6d4de]">
              点击浏览器底部「分享」→「添加到主屏幕」，再从桌面图标启动即可获得真全屏触屏体验。
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setIosHintOpen(false)}
                className="min-h-[40px] rounded-[8px] bg-[#ffcf6b] px-4 text-xs font-extrabold text-[#162830] cursor-pointer"
              >
                知道了
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
