import { useState } from 'react';
import { MegaphoneIcon, PlayIcon } from '../components/Icons';
import type { MapId } from '../game/types';
import { useGlobalTouchMode, type TouchControlMode } from './mobile';
import { PLATFORM_GAMES, type GameCategory, type GameModuleDef } from './registry';

interface PlatformHubProps {
  onLaunchGame: (gameId: string, options?: { mapId?: MapId }) => void;
  onOpenAnnouncement: () => void;
}

type FilterTab = 'all' | 'playable' | GameCategory;

function GameCardArtwork({ theme }: { theme: GameModuleDef['artTheme'] }) {
  if (theme === 'saltline') {
    return (
      <svg
        viewBox="0 0 640 280"
        className="h-full w-full object-cover block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sl-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0a131d" />
            <stop offset="56%" stopColor="#1e3142" />
            <stop offset="100%" stopColor="#a66838" />
          </linearGradient>
          <radialGradient id="sl-sun" cx="78%" cy="56%" r="38%">
            <stop offset="0%" stopColor="#ffd894" stopOpacity="0.92" />
            <stop offset="50%" stopColor="#df7e3a" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#1e3142" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="640" height="280" fill="url(#sl-sky)" />
        <rect width="640" height="280" fill="url(#sl-sun)" />
        <path
          d="M0 212 L88 188 L150 198 L212 162 L278 186 L342 152 L420 176 L510 144 L640 180 L640 280 L0 280 Z"
          fill="#0c151e"
          opacity="0.78"
        />
        <rect x="64" y="156" width="52" height="96" fill="#182633" />
        <rect x="74" y="138" width="32" height="18" fill="#8f4f28" />
        <rect x="136" y="182" width="84" height="64" fill="#1f384a" />
        <rect x="242" y="168" width="66" height="78" fill="#762a20" />
        <rect x="330" y="176" width="96" height="70" fill="#244252" />
        <g stroke="#c49428" strokeWidth="3.2" fill="none" opacity="0.88">
          <line x1="472" y1="246" x2="496" y2="86" />
          <line x1="544" y1="246" x2="520" y2="86" />
          <line x1="428" y1="96" x2="612" y2="96" strokeWidth="4.5" />
          <line x1="564" y1="96" x2="564" y2="152" strokeWidth="1.8" />
        </g>
        <rect x="548" y="152" width="34" height="18" fill="#8c3224" />
        <rect x="0" y="232" width="640" height="48" fill="#091118" />
        <line x1="0" y1="232" x2="640" y2="232" stroke="#f0a854" strokeOpacity="0.42" strokeWidth="1.5" />
        <g stroke="#ffcf6b" strokeOpacity="0.32" fill="none">
          <circle cx="320" cy="136" r="46" strokeWidth="1.2" />
          <line x1="258" y1="136" x2="304" y2="136" />
          <line x1="336" y1="136" x2="382" y2="136" />
          <line x1="320" y1="76" x2="320" y2="120" />
          <line x1="320" y1="152" x2="320" y2="196" />
        </g>
      </svg>
    );
  }

  if (theme === 'range') {
    return (
      <svg
        viewBox="0 0 640 280"
        className="h-full w-full object-cover block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="rg-bg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#122130" />
            <stop offset="62%" stopColor="#243a49" />
            <stop offset="100%" stopColor="#162028" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#rg-bg)" />
        {/* Firing bay perspective floor & yardage lines */}
        <polygon points="0,280 210,165 430,165 640,280" fill="#1b242c" />
        <g stroke="#7ae8bd" strokeOpacity="0.22" strokeWidth="1.2">
          <line x1="175" y1="190" x2="465" y2="190" />
          <line x1="120" y1="220" x2="520" y2="220" />
          <line x1="55" y1="254" x2="585" y2="254" />
        </g>
        {/* 3 Steel tactical targets */}
        {[
          { x: 196, y: 122, s: 0.82 },
          { x: 320, y: 108, s: 1.0 },
          { x: 446, y: 126, s: 0.78 },
        ].map((t, idx) => (
          <g key={idx} transform={`translate(${t.x}, ${t.y}) scale(${t.s})`}>
            <rect x="-24" y="0" width="48" height="68" rx="4" fill="#232c35" stroke="#9db2bf" strokeWidth="2" />
            <circle cx="0" cy="-16" r="11" fill="#d65b36" stroke="#ffcf6b" strokeWidth="1.8" />
            <circle cx="0" cy="30" r="16" fill="none" stroke="#dce6ec" strokeWidth="1.6" />
            <circle cx="0" cy="30" r="7" fill="#ffcf6b" />
          </g>
        ))}
        {/* Precision reticle */}
        <g stroke="#7ae8bd" strokeOpacity="0.45" fill="none">
          <circle cx="320" cy="92" r="24" strokeWidth="1.2" />
          <line x1="286" y1="92" x2="310" y2="92" />
          <line x1="330" y1="92" x2="354" y2="92" />
          <line x1="320" y1="60" x2="320" y2="82" />
          <line x1="320" y1="102" x2="320" y2="124" />
        </g>
      </svg>
    );
  }

  if (theme === 'tank') {
    return (
      <svg
        viewBox="0 0 640 280"
        className="h-full w-full object-cover block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="tk-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b1c20" />
            <stop offset="58%" stopColor="#463a30" />
            <stop offset="100%" stopColor="#1d1a16" />
          </linearGradient>
        </defs>
        <rect width="640" height="280" fill="url(#tk-sky)" />
        <path d="M0 218 L140 198 L310 210 L480 190 L640 214 L640 280 L0 280 Z" fill="#181714" />
        {/* Armored MBT silhouette */}
        <g transform="translate(215, 134)">
          <rect x="8" y="64" width="214" height="32" rx="14" fill="#232822" stroke="#62695c" strokeWidth="2.5" />
          {[32, 66, 100, 134, 168, 198].map((wx) => (
            <circle key={wx} cx={wx} cy="80" r="10" fill="#141815" stroke="#858c7e" strokeWidth="2" />
          ))}
          <polygon points="18,64 46,42 194,42 218,64" fill="#3b4338" stroke="#6d7666" strokeWidth="2" />
          <polygon points="62,42 82,16 156,16 172,42" fill="#495345" stroke="#8a9480" strokeWidth="2" />
          <line x1="158" y1="26" x2="292" y2="12" stroke="#5b6456" strokeWidth="9" strokeLinecap="round" />
          <circle cx="296" cy="11" r="14" fill="#f29b4b" opacity="0.35" />
          <circle cx="296" cy="11" r="5" fill="#ffe19e" />
        </g>
      </svg>
    );
  }

  if (theme === 'starlight') {
    return (
      <svg
        viewBox="0 0 640 280"
        className="h-full w-full object-cover block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="st-neb" cx="68%" cy="42%" r="54%">
            <stop offset="0%" stopColor="#28648f" stopOpacity="0.65" />
            <stop offset="55%" stopColor="#162845" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#070d17" stopOpacity="1" />
          </radialGradient>
        </defs>
        <rect width="640" height="280" fill="#070d17" />
        <rect width="640" height="280" fill="url(#st-neb)" />
        {/* Starfield */}
        {Array.from({ length: 34 }).map((_, i) => (
          <circle
            key={i}
            cx={(i * 97 + 23) % 620}
            cy={(i * 61 + 19) % 260}
            r={i % 5 === 0 ? 1.8 : 1.0}
            fill="#d8eeff"
            opacity={0.35 + (i % 4) * 0.16}
          />
        ))}
        {/* Orbital ring station */}
        <g stroke="#64c2ef" fill="none">
          <ellipse cx="320" cy="144" rx="138" ry="42" strokeOpacity="0.48" strokeWidth="2" />
          <ellipse cx="320" cy="144" rx="84" ry="26" strokeOpacity="0.72" strokeWidth="1.6" strokeDasharray="8 6" />
        </g>
        <polygon points="320,96 346,144 320,192 294,144" fill="#16344c" stroke="#8ad8ff" strokeWidth="2" />
        <circle cx="320" cy="144" r="10" fill="#64c2ef" />
        <line x1="320" y1="144" x2="495" y2="74" stroke="#8ad8ff" strokeWidth="2.2" strokeOpacity="0.75" />
        <line x1="320" y1="144" x2="152" y2="88" stroke="#ffcf6b" strokeWidth="1.8" strokeOpacity="0.65" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 640 280"
      className="h-full w-full object-cover block"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="gl-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1b1420" />
          <stop offset="55%" stopColor="#2e1f33" />
          <stop offset="100%" stopColor="#181822" />
        </linearGradient>
      </defs>
      <rect width="640" height="280" fill="url(#gl-bg)" />
      <g stroke="#f07ca8" strokeOpacity="0.24" fill="none">
        <circle cx="320" cy="140" r="96" strokeWidth="2" />
        <circle cx="320" cy="140" r="68" strokeWidth="1.5" strokeDasharray="10 6" />
      </g>
      {/* Clean kinetic rhythm pulse wave */}
      <path
        d="M90 156 L190 156 L224 114 L260 182 L304 92 L346 174 L384 128 L422 156 L550 156"
        fill="none"
        stroke="#f07ca8"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="304" cy="92" r="6" fill="#ffcf6b" />
    </svg>
  );
}

export function PlatformHub({ onLaunchGame, onOpenAnnouncement }: PlatformHubProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [previewRoadmapId, setPreviewRoadmapId] = useState<string | null>(null);
  const { touchMode, setTouchMode, isTouchDevice } = useGlobalTouchMode();

  const flagship = PLATFORM_GAMES[0];
  const visibleGames = PLATFORM_GAMES.filter((game) => {
    if (filter === 'all') return true;
    if (filter === 'playable') return game.status === 'playable';
    return game.category === filter;
  });

  const playableCount = PLATFORM_GAMES.filter((g) => g.status === 'playable').length;
  const touchModeOptions: Array<{ id: TouchControlMode; label: string }> = [
    { id: 'auto', label: '自动' },
    { id: 'on', label: '触屏开' },
    { id: 'off', label: '触屏关' },
  ];

  return (
    <div
      className="ios-scroll w-screen overflow-y-auto overflow-x-hidden bg-[#09131c] text-[#f2ebd8]"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[#f2ebd8]/10 bg-[#09131c]/95">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <svg width="24" height="18" viewBox="0 0 28 18" fill="none" aria-hidden="true">
              <path
                d="M14 2L17 7H26L19 11L22 16L14 13L6 16L9 11L2 7H11L14 2Z"
                fill="#ffcf6b"
                stroke="#fff7dd"
                strokeWidth="1"
              />
            </svg>
            <span className="font-serif-display text-base sm:text-lg font-black tracking-wider text-[#fff7dd] whitespace-nowrap">
              盐线游戏平台
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1" aria-label="游戏分类筛选">
            {(
              [
                { id: 'all', label: '全部游戏' },
                { id: 'playable', label: '可立即游玩' },
                { id: 'fps', label: '战术射击' },
                { id: 'training', label: '技巧训练' },
                { id: 'action', label: '装甲与星际' },
                { id: 'fitness', label: '居家健身' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-[7px] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab.id
                    ? 'bg-[#ffcf6b]/18 text-[#ffcf6b]'
                    : 'text-[#b5c7d3] hover:bg-white/6 hover:text-[#fff7dd]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className="hidden sm:inline-flex items-center rounded-[8px] border border-[#f2ebd8]/16 bg-[#0d1c29] p-0.5"
              role="group"
              aria-label="全局触屏虚拟操控开关"
              title={isTouchDevice ? '已检测到触屏设备，可随时切换全局虚拟手柄模式' : '切换全平台虚拟手柄开关（桌面端可强制开启调试）'}
            >
              {touchModeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTouchMode(opt.id)}
                  className={`rounded-[6px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    touchMode === opt.id
                      ? 'bg-[#7ae8bd]/22 text-[#83ebc1]'
                      : 'text-[#9cb1bf] hover:text-[#fff7dd]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenAnnouncement}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#f2ebd8]/18 px-3 text-xs font-semibold text-[#e6dec8] hover:border-[#ffcf6b]/60 hover:text-[#ffcf6b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <MegaphoneIcon className="h-3.5 w-3.5 text-[#ffcf6b]" />
              <span>更新公告</span>
            </button>
            <button
              type="button"
              onClick={() => onLaunchGame(flagship.id)}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border-b-[2px] border-[#b87d36] bg-[#ffcf6b] px-3.5 text-xs font-extrabold text-[#162830] hover:bg-[#ffe093] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <PlayIcon className="h-3.5 w-3.5 fill-current" />
              <span>启动盐线哨所</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-7 sm:py-10 space-y-10">
        {/* Hero Flagship Feature */}
        <section className="overflow-hidden rounded-[14px] border border-[#f2ebd8]/14 bg-[#0f1d2a]">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="flex flex-col justify-between p-6 sm:p-8 lg:col-span-6">
              <div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#ffcf6b]">
                  <span style={{ fontFamily: 'Georgia, serif' }}>{flagship.englishTitle}</span>
                  <span className="text-[#f2ebd8]/30" aria-hidden="true">·</span>
                  <span className="text-[#83ebc1]">写实 PBR 全图重制</span>
                </div>

                <h1 className="font-serif-display mt-3 text-3xl sm:text-4xl font-black tracking-wide text-[#fff7dd] leading-tight">
                  {flagship.title}
                </h1>

                <p className="mt-3 text-sm leading-relaxed text-[#c6d4de]">
                  {flagship.description}
                </p>

                <ul className="mt-5 space-y-2 text-xs text-[#dce6ec]">
                  {flagship.highlights.map((line, i) => (
                    <li key={line} className="flex items-start gap-2">
                      <span className="font-mono-num text-[#ffcf6b] shrink-0">0{i + 1}.</span>
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onLaunchGame(flagship.id)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[9px] border-b-[3px] border-[#b87d36] bg-[#ffcf6b] px-5 py-2.5 text-sm font-extrabold text-[#162830] hover:bg-[#ffe093] active:translate-y-[1px] transition-all cursor-pointer whitespace-nowrap"
                >
                  <PlayIcon className="h-4 w-4 fill-current" />
                  <span>立即启动游戏</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchGame('aim-range')}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[9px] border border-[#7ae8bd]/45 bg-[#112a30] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#9cf5d2] hover:border-[#7ae8bd] hover:bg-[#173940] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>进入 3D 盐线靶场</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchGame(flagship.id, { mapId: 'berth4' })}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[9px] border border-[#f28c47]/45 bg-[#1b2b39] px-4 py-2.5 text-xs sm:text-sm font-bold text-[#ffd2a6] hover:border-[#f28c47] hover:bg-[#233748] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>直达暗雨四号泊位</span>
                </button>
              </div>
            </div>

            <div className="relative min-h-[220px] lg:col-span-6 lg:min-h-[320px] border-t lg:border-t-0 lg:border-l border-[#f2ebd8]/10 bg-[#0b1620]">
              <GameCardArtwork theme="saltline" />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 p-4 sm:p-5"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(9, 19, 28, 0) 0%, rgba(9, 19, 28, 0.88) 100%)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#e8dfd0]">
                  <span className="font-semibold">全 4 张地图写实大气渲染 + 盐线靶场现已开放</span>
                  <span className="font-mono-num text-[#ffcf6b]">1024px PBR · GLSL</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Mobile Category Filter & Touch Control Mode Strip */}
        <div className="flex md:hidden flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#f2ebd8]/14 bg-[#0d1b28] px-3 py-2 text-xs">
            <span className="font-semibold text-[#dce6ec]">手机虚拟触控</span>
            <div className="inline-flex items-center gap-1">
              {touchModeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTouchMode(opt.id)}
                  className={`min-h-[34px] rounded-[6px] border px-2.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    touchMode === opt.id
                      ? 'border-[#7ae8bd] bg-[#7ae8bd]/20 text-[#9cf5d2]'
                      : 'border-[#f2ebd8]/15 bg-[#09131c] text-[#9cb1bf]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'playable', label: '可玩' },
                { id: 'fps', label: '射击' },
                { id: 'training', label: '靶场' },
                { id: 'action', label: '装甲/星际' },
                { id: 'fitness', label: '健身' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] rounded-[7px] border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  filter === tab.id
                    ? 'border-[#ffcf6b] bg-[#ffcf6b]/18 text-[#ffcf6b]'
                    : 'border-[#f2ebd8]/15 bg-[#0f1d2a] text-[#b5c7d3]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Game Library Grid */}
        <section aria-labelledby="library-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2
                id="library-heading"
                className="font-serif-display text-xl font-black tracking-wide text-[#fff7dd]"
              >
                游戏库与拓展规划
              </h2>
              <p className="mt-0.5 text-xs text-[#9cb1bf]">
                共收录 {PLATFORM_GAMES.length} 款原创模块 · 当前 {playableCount} 款可立即游玩 · 退出游戏自动释放渲染内存
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {visibleGames.map((game) => {
              const isPlayable = game.status === 'playable';
              const showingRoadmap = previewRoadmapId === game.id;
              return (
                <article
                  key={game.id}
                  className="flex flex-col overflow-hidden rounded-[12px] border border-[#f2ebd8]/14 bg-[#0f1d2a] transition-colors hover:border-[#f2ebd8]/28"
                >
                  <div className="relative aspect-[16/7] w-full overflow-hidden border-b border-[#f2ebd8]/10 bg-[#0b1620]">
                    <GameCardArtwork theme={game.artTheme} />
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between px-4 py-2.5 text-[11px]"
                      style={{
                        background:
                          'linear-gradient(180deg, rgba(9, 19, 28, 0) 0%, rgba(9, 19, 28, 0.9) 100%)',
                      }}
                    >
                      <span style={{ fontFamily: 'Georgia, serif', color: game.accentHex }}>
                        {game.englishTitle}
                      </span>
                      <span className={isPlayable ? 'font-bold text-[#83ebc1]' : 'font-semibold text-[#9cb1bf]'}>
                        {isPlayable ? '可游玩' : '规划中'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <h3 className="font-serif-display text-lg font-black text-[#fff7dd]">
                        {game.title}
                      </h3>

                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9cb1bf]">
                        <span>{game.categoryLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{game.playersLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#83ebc1]">
                          {game.mobileSupport === 'touch-native'
                            ? '手机触控原生适配'
                            : '全平台触屏手柄'}
                        </span>
                      </div>

                      <p className="mt-3 text-xs leading-relaxed text-[#c6d4de]">
                        {game.description}
                      </p>

                      {showingRoadmap && game.roadmapNote && (
                        <div className="mt-3 rounded-[8px] border border-[#7ae8bd]/28 bg-[#0c2630] px-3 py-2 text-xs leading-relaxed text-[#c8f6e4]">
                          {game.roadmapNote}
                        </div>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#f2ebd8]/10 pt-4">
                      <span className="truncate text-[11px] text-[#9cb1bf]">{game.subtitle}</span>
                      {isPlayable ? (
                        <button
                          type="button"
                          onClick={() => onLaunchGame(game.id)}
                          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-[8px] border-b-[2px] border-[#b87d36] bg-[#ffcf6b] px-4 py-1.5 text-xs font-extrabold text-[#162830] hover:bg-[#ffe093] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <PlayIcon className="h-3.5 w-3.5 fill-current" />
                          <span>{game.category === 'fitness' ? '开始训练' : '进入游戏'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPreviewRoadmapId(showingRoadmap ? null : game.id)}
                          className="inline-flex min-h-[38px] shrink-0 items-center rounded-[8px] border border-[#f2ebd8]/22 bg-[#162939] px-3.5 py-1.5 text-xs font-semibold text-[#dce6ec] hover:border-[#7ae8bd]/60 hover:text-[#83ebc1] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {showingRoadmap ? '收起规划' : '查看接入规划'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Platform Extensibility Architecture Overview */}
        <section className="border-t border-[#f2ebd8]/12 pt-7 pb-4">
          <div className="mb-4">
            <h2 className="font-serif-display text-base font-bold tracking-wide text-[#fff7dd]">
              平台多游戏扩展架构
            </h2>
            <p className="mt-0.5 text-xs text-[#9cb1bf]">
              后续接入新作品只需注册清单条目，平台自动接管路由、全屏沙箱与退出内存回收
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="rounded-[10px] border border-[#f2ebd8]/12 bg-[#0d1924] p-4">
              <div className="font-semibold text-[#ffcf6b]">01. 统一注册清单</div>
              <p className="mt-1.5 leading-relaxed text-[#b9cad6]">
                所有游戏在注册表中声明元数据、分类、启动模式与触屏预设，大厅自动渲染卡片并支持哈希直达链接。
              </p>
            </div>
            <div className="rounded-[10px] border border-[#f2ebd8]/12 bg-[#0d1924] p-4">
              <div className="font-semibold text-[#83ebc1]">02. 共享写实渲染核心</div>
              <p className="mt-1.5 leading-relaxed text-[#b9cad6]">
                原生 Three.js 作品共享写实大气天穹、程序化 PBR 微凹凸材质与 Web Audio 音效引擎，零冗余资源加载。
              </p>
            </div>
            <div className="rounded-[10px] border border-[#f2ebd8]/12 bg-[#0d1924] p-4">
              <div className="font-semibold text-[#64c2ef]">03. 按需卸载回收</div>
              <p className="mt-1.5 leading-relaxed text-[#b9cad6]">
                返回大厅时自动销毁 WebGL 渲染上下文、几何体与纹理缓存，确保手机与低配设备切换游戏保持轻量内存。
              </p>
            </div>
            <div className="rounded-[10px] border border-[#f2ebd8]/12 bg-[#0d1924] p-4">
              <div className="font-semibold text-[#f07ca8]">04. 统一触屏操控协议</div>
              <p className="mt-1.5 leading-relaxed text-[#b9cad6]">
                原生游戏通过声明式配置、iframe 游戏通过预设与 postMessage 协议接入，即刻获得摇杆、划屏瞄准与自定义键位。
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
