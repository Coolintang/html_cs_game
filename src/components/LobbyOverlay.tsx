// SKYPORT08

import { useState } from 'react';
import {
  BotIcon as Bot,
  MapIcon,
  MaximizeIcon,
  MegaphoneIcon,
  PlayIcon as Play,
  SlidersHorizontalIcon as SlidersHorizontal,
  Trash2Icon as Trash2,
  UsersIcon as Users,
  Volume2Icon as Volume2,
  VolumeXIcon as VolumeX,
} from './Icons';
import {
  MAPS,
  SQUAD_META,
  type CrouchBinding,
  type GameMode,
  type HudSnapshot,
  type MapId,
  type QualityPreset,
  type SquadChoice,
  type TeamChoice,
  type TouchControlMode,
} from '../game/types';
import { formatKeyCode } from '../game/keybindings';

interface LobbyOverlayProps {
  hud: HudSnapshot;
  playerName: string;
  roomId: string;
  mapId: MapId;
  gameMode: GameMode;
  teamChoice: TeamChoice;
  squadChoice: SquadChoice;
  quality: QualityPreset;
  sensitivity: number;
  muted: boolean;
  onChangeName: (v: string) => void;
  onChangeRoom: (v: string) => void;
  onChangeMap: (m: MapId) => void;
  onChangeGameMode: (mode: GameMode) => void;
  onChangeTeamChoice: (team: TeamChoice) => void;
  onChangeSquadChoice: (squad: SquadChoice) => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeSensitivity: (s: number) => void;
  onChangeCrouchBinding: (mode: CrouchBinding) => void;
  onChangeTouchMode: (mode: TouchControlMode) => void;
  onToggleMute: () => void;
  onDeploy: () => void;
  onAddBot: () => void;
  onClearBots: () => void;
  onOpenKeybinds: () => void;
  onOpenGraphics?: () => void;
  onOpenAnnouncement: () => void;
  onExitToPlatform?: () => void;
  isIOS: boolean;
  isStandalone: boolean;
  onRequestFullscreen: () => void;
  onOpenMobileLayoutEditor: () => void;
}

const MAP_LIST: MapId[] = ['dust2', 'warehouse', 'mirage', 'berth4'];

const MAP_WEATHER: Record<MapId, string> = {
  dust2: '晴朗 · 谷地微风',
  warehouse: '碧空 · 港湾海风',
  mirage: '晚霞 · 庭院暖风',
  berth4: '暴雨 · 晨光港口',
};

const LOBBY_MOTES = [
  { left: '14%', top: '78%', size: 5, dur: '11s', delay: '0s' },
  { left: '34%', top: '86%', size: 4, dur: '14s', delay: '-3s' },
  { left: '52%', top: '72%', size: 6, dur: '12s', delay: '-6s' },
  { left: '68%', top: '84%', size: 4, dur: '15s', delay: '-2s' },
  { left: '82%', top: '76%', size: 5, dur: '13s', delay: '-8s' },
  { left: '44%', top: '60%', size: 3, dur: '10s', delay: '-5s' },
  { left: '74%', top: '52%', size: 4, dur: '16s', delay: '-9s' },
];

export function LobbyOverlay({
  hud,
  playerName,
  roomId,
  mapId,
  gameMode,
  teamChoice,
  squadChoice,
  quality,
  sensitivity,
  muted,
  onChangeName,
  onChangeRoom,
  onChangeMap,
  onChangeGameMode,
  onChangeTeamChoice,
  onChangeSquadChoice,
  onChangeQuality,
  onChangeSensitivity,
  onChangeCrouchBinding,
  onChangeTouchMode,
  onToggleMute,
  onDeploy,
  onAddBot,
  onClearBots,
  onOpenKeybinds,
  onOpenGraphics,
  onOpenAnnouncement,
  onExitToPlatform,
  isIOS,
  isStandalone,
  onRequestFullscreen,
  onOpenMobileLayoutEditor,
}: LobbyOverlayProps) {
  const [showControls, setShowControls] = useState(false);
  const [dismissIosTip, setDismissIosTip] = useState(false);
  const currentMap = MAPS[mapId];
  const kb = hud.keyBindings;

  const teamLabel =
    gameMode === 'extraction'
      ? squadChoice === 'auto'
        ? '搜打撤 · 4人小队(自动)'
        : `搜打撤 · ${SQUAD_META[squadChoice].shortName}`
      : gameMode === 'ffa'
        ? '个人混战'
        : teamChoice === 'CT'
          ? '加入 CT 反恐'
          : teamChoice === 'T'
            ? '加入 T 突击'
            : '团队竞技 (自动分队)';

  return (
    <>
      {/* Windpost directional coastal-teal scrim keeping sunlit windmill & valley bright on the right */}
      <div
        className="pointer-events-none fixed inset-0 z-20"
        style={{
          background:
            'linear-gradient(90deg, rgba(3, 27, 41, 0.86) 0%, rgba(7, 36, 54, 0.60) 36%, rgba(18, 57, 72, 0.14) 64%, transparent 82%)',
        }}
      />

      {/* Subtle drifting sunlit golden pollen motes (compositor-only CSS animation) */}
      <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden" aria-hidden="true">
        {LOBBY_MOTES.map((m, i) => (
          <span
            key={i}
            className="windpost-mote absolute rounded-full bg-[#ffe8a3]"
            style={
              {
                left: m.left,
                top: m.top,
                width: `${m.size}px`,
                height: `${m.size}px`,
                boxShadow: '0 0 8px rgba(255, 224, 147, 0.7)',
                '--mote-dur': m.dur,
                '--mote-delay': m.delay,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Top-Right Windpost Circular Utility Controls */}
      <div
        className="pointer-events-auto fixed right-3 top-3 sm:right-5 sm:top-5 z-40 flex items-center gap-2 sm:gap-2.5"
        style={{
          top: 'max(0.75rem, env(safe-area-inset-top))',
          right: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        {onExitToPlatform && (
          <button
            type="button"
            onClick={onExitToPlatform}
            aria-label="返回游戏平台"
            title="返回游戏平台"
            className="inline-flex h-11 sm:h-10 items-center gap-1.5 rounded-full border border-[#83ebc1]/60 bg-[#0d333d]/92 px-3.5 text-xs font-bold text-[#c6fae4] hover:border-[#83ebc1] hover:bg-[#144754] transition-colors cursor-pointer whitespace-nowrap"
          >
            <span aria-hidden="true">←</span>
            <span>返回平台</span>
          </button>
        )}
        <button
          type="button"
          onClick={onOpenAnnouncement}
          aria-label="查看游戏公告"
          title="查看游戏公告"
          className="inline-flex h-11 sm:h-10 items-center gap-1.5 rounded-full border border-[#ffcf6b]/65 bg-[#112e3d]/90 px-3.5 text-xs font-bold text-[#ffe59c] hover:border-[#ffcf6b] hover:bg-[#194357] transition-colors cursor-pointer whitespace-nowrap"
        >
          <MegaphoneIcon className="h-4 w-4 text-[#ffcf6b] shrink-0" />
          <span>游戏公告</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? '开启音效' : '静音'}
          title={muted ? '开启音效' : '静音'}
          className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#ffdfa9]/45 bg-[#112e3d]/86 text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#173d50] transition-colors cursor-pointer"
        >
          {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setShowControls((v) => !v)}
          aria-label="按键与灵敏度设置"
          title="按键与灵敏度设置"
          className={`flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-full border transition-colors cursor-pointer ${
            showControls
              ? 'border-[#ffcf6b] bg-[#ffcf6b]/20 text-[#ffcf6b]'
              : 'border-[#ffdfa9]/45 bg-[#112e3d]/86 text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#173d50]'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onRequestFullscreen}
          aria-label={isIOS ? 'iOS 全屏与沉浸指引' : '切换全屏'}
          title={isIOS ? 'iOS 全屏与沉浸指引' : '切换全屏'}
          className="flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-full border border-[#ffdfa9]/45 bg-[#112e3d]/86 text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#173d50] transition-colors cursor-pointer"
        >
          <MaximizeIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Dedicated iOS-friendly full-screen scroll container (pointer-events-auto + explicit visualViewport height) */}
      <div
        className="ios-scroll pointer-events-auto fixed top-0 left-0 right-0 z-30 overflow-y-auto overflow-x-hidden overscroll-contain"
        style={{ height: 'var(--app-h, 100dvh)' }}
      >
        <div className="min-h-full w-full flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 p-3 sm:p-4 md:p-8 safe-top safe-bottom safe-inset-x">
          {/* Left-Anchored Windpost Editorial Deployment Column */}
          <div className="w-full max-w-[504px] shrink-0 pt-12 pb-16 sm:pt-4 sm:pb-6 lg:py-2">
        {/* Windpost Winged Crest + Brand Lockup */}
        <div className="mb-3.5">
          <div className="flex items-center gap-2 text-xs tracking-[0.22em] text-[#ffcf6b]">
            <svg
              width="20"
              height="14"
              viewBox="0 0 28 18"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <path
                d="M14 2L17 7H26L19 11L22 16L14 13L6 16L9 11L2 7H11L14 2Z"
                fill="#ffcf6b"
                stroke="#fff7dd"
                strokeWidth="1"
              />
            </svg>
            <span style={{ fontFamily: 'Georgia, serif' }}>SALTLINE · FIELD 4K</span>
          </div>

          <h1
            className="font-serif-display mt-1 text-3xl sm:text-4xl font-black tracking-wider text-[#fff7dd] leading-tight"
            style={{ textShadow: '0 3px 20px rgba(12, 42, 56, 0.72)' }}
          >
            盐线哨所 <span className="text-[#ffcf6b]">4K</span>
          </h1>

          {/* Windpost diamond-centered hairline gold divider */}
          <div className="mt-2.5 flex items-center gap-2.5">
            <div className="h-px flex-1 bg-gradient-to-r from-[#ffcf6b]/80 via-[#ffdfa9]/45 to-transparent" />
            <span className="text-[10px] text-[#ffcf6b]" aria-hidden="true">
              ◆
            </span>
            <div className="h-px w-24 bg-gradient-to-l from-transparent to-[#ffdfa9]/45" />
          </div>

          {/* Unboxed clean metadata strip */}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#e8eedc]">
            <span className={hud.connected ? 'text-[#83ebc1] font-semibold' : 'text-[#ffcf6b] font-semibold'}>
              {hud.connected ? '联机服已连接' : '本地演练'}
            </span>
            <span className="text-[#ffdfa9]/40" aria-hidden="true">·</span>
            <span className="font-mono-num">在线 {hud.lobbyStats.total} 人</span>
            {hud.connected && (
              <>
                <span className="text-[#ffdfa9]/40" aria-hidden="true">·</span>
                <span className="font-mono-num">{hud.pingMs} ms</span>
              </>
            )}
            <span className="text-[#ffdfa9]/40" aria-hidden="true">·</span>
            <span className="font-mono-num">AI 守卫 {hud.botCount}</span>
            {hud.stashTotal > 0 && (
              <>
                <span className="text-[#ffdfa9]/40" aria-hidden="true">·</span>
                <span className="font-mono-num font-semibold text-[#83ebc1]">
                  仓库资产 {hud.stashTotal}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Translucent Coastal-Teal Configuration Card */}
        <div className="rounded-[12px] border border-[#ffdfa9]/45 bg-[#092534]/85 p-4 shadow-2xl space-y-3">
          {hud.serverError && (
            <div className="rounded-[8px] border border-[#ff6846]/55 bg-[#4a1c1a]/75 px-3 py-2 text-xs text-[#ffdfd6]">
              {hud.serverError}
            </div>
          )}

          {hud.webglError && (
            <div className="rounded-[8px] border border-[#ffcf6b]/55 bg-[#423214]/75 px-3 py-2 text-xs text-[#fff1c2]">
              {hud.webglError}
            </div>
          )}

          {hud.isFirefox && (
            <div className="rounded-[8px] border border-[#83ebc1]/40 bg-[#0d3a46]/80 px-3 py-2 text-xs text-[#daf7ec] leading-relaxed">
              检测到 Firefox：已自动启用 <span className="font-semibold text-[#ffcf6b]">C 键下蹲</span>，防止 Ctrl+W 误关标签页。
            </div>
          )}

          {isIOS && !isStandalone && !dismissIosTip && (
            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ffcf6b]/45 bg-[#143747]/90 px-3 py-2 text-[11px] text-[#ffeec4]">
              <span className="leading-snug">
                iOS Safari：点击底部分享 →「添加到主屏幕」可全屏无边框游玩
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onRequestFullscreen}
                  className="rounded-[6px] bg-[#ffcf6b] px-2 py-1 text-[11px] font-bold text-[#173036]"
                >
                  指引
                </button>
                <button
                  type="button"
                  onClick={() => setDismissIosTip(true)}
                  className="rounded-[6px] border border-[#ffdfa9]/35 px-1.5 py-1 text-[11px] text-[#c5dcd4]"
                >
                  ×
                </button>
              </div>
            </div>
          )}

          {/* Callsign & Room (16px font on mobile prevents iOS Safari input auto-zoom) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="callsign-input" className="block text-xs font-medium text-[#d8e6dc] mb-1">
                玩家代号
              </label>
              <input
                id="callsign-input"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="输入代号"
                className="w-full min-h-[42px] sm:min-h-0 rounded-[8px] border border-[#ffdfa9]/35 bg-[#0e2d3b]/90 px-3 py-1.5 text-base sm:text-sm text-[#fff7dd] placeholder-[#89a9b0] focus:border-[#ffcf6b] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="room-input" className="block text-xs font-medium text-[#d8e6dc] mb-1">
                联机房间
              </label>
              <input
                id="room-input"
                type="text"
                maxLength={24}
                value={roomId}
                onChange={(e) => onChangeRoom(e.target.value)}
                placeholder="dust2-public"
                className="w-full min-h-[42px] sm:min-h-0 rounded-[8px] border border-[#ffdfa9]/35 bg-[#0e2d3b]/90 px-3 py-1.5 text-base sm:text-sm font-mono text-[#fff7dd] placeholder-[#89a9b0] focus:border-[#ffcf6b] focus:outline-none"
              />
            </div>
          </div>

          {/* Active room quick-select */}
          <div className="flex flex-wrap items-center gap-1.5">
            {hud.lobbyStats.list.map((room) => {
              const selected = roomId.trim().toLowerCase() === room.roomId.toLowerCase();
              const rMap = MAPS[room.mapId] ?? MAPS.dust2;
              const modeTag =
                room.gameMode === 'extraction'
                  ? '搜打撤'
                  : room.gameMode === 'tdm'
                    ? '团队'
                    : '混战';
              return (
                <button
                  key={room.roomId}
                  type="button"
                  onClick={() => {
                    onChangeRoom(room.roomId);
                    onChangeMap(room.mapId);
                    onChangeGameMode(room.gameMode);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-[7px] px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    selected
                      ? 'border-[#ffcf6b] bg-[#ffcf6b]/20 text-[#ffe8a3]'
                      : 'border-[#ffdfa9]/28 bg-[#112e3d]/80 text-[#dfeadf] hover:border-[#ffdfa9]/65 hover:text-[#fff7dd]'
                  }`}
                >
                  <Users className="h-3 w-3 text-[#ffcf6b]" />
                  <span className="font-mono">{room.roomId}</span>
                  <span className="text-[#b5cfc7]">
                    · {rMap.name} · {modeTag}
                  </span>
                  {room.gameMode === 'tdm' ? (
                    <span className="font-mono-num text-[11px]">
                      <span className="text-[#78d2f2]">{room.ctCount}</span>
                      <span className="text-[#88a8a8]">/</span>
                      <span className="text-[#ffcf6b]">{room.tCount}</span>
                    </span>
                  ) : (
                    <span className="font-mono-num text-[#b5cfc7]">
                      {room.count}/{room.max}
                    </span>
                  )}
                  <span className="font-mono-num text-[11px] text-[#83ebc1]">
                    · {room.botCount > 0 ? `AI ${room.botCount}` : '无AI'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 3-Mode Selector & Faction / Extraction Strip */}
          <div className="space-y-2">
            <div>
              <span className="block text-xs font-medium text-[#d8e6dc] mb-1">对战模式</span>
              <div className="grid grid-cols-3 gap-1 rounded-[8px] border border-[#ffdfa9]/30 bg-[#071e2a]/85 p-1">
                {(
                  [
                    { id: 'tdm', label: '团队竞技', activeClass: 'bg-[#ffcf6b] text-[#173036]' },
                    { id: 'ffa', label: '个人混战', activeClass: 'bg-[#ffcf6b] text-[#173036]' },
                    { id: 'extraction', label: '搜打撤模式', activeClass: 'bg-[#83ebc1] text-[#102d36]' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeGameMode(m.id)}
                    className={`rounded-[6px] px-2 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      gameMode === m.id
                        ? m.activeClass
                        : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {gameMode === 'tdm' ? (
              <div className="grid grid-cols-3 gap-1 rounded-[8px] border border-[#ffdfa9]/30 bg-[#071e2a]/85 p-1">
                {(
                  [
                    { id: 'auto', label: '自动分队', activeClass: 'bg-[#ffcf6b] text-[#173036]' },
                    { id: 'CT', label: 'CT 蓝翼卫队', activeClass: 'bg-[#5bc0eb] text-[#0c2633]' },
                    { id: 'T', label: 'T 赤铜突击', activeClass: 'bg-[#ff8a5b] text-[#1f1812]' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTeamChoice(opt.id)}
                    className={`rounded-[6px] px-1.5 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      teamChoice === opt.id
                        ? opt.activeClass
                        : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : gameMode === 'extraction' ? (
              <div className="space-y-1.5">
                <div className="grid grid-cols-5 gap-1 rounded-[8px] border border-[#83ebc1]/35 bg-[#071e2a]/85 p-1">
                  {(
                    [
                      { id: 'auto', label: '自动分队', activeClass: 'bg-[#83ebc1] text-[#0f2c33]' },
                      { id: 1, label: '1队 蓝翼', activeClass: 'bg-[#5bc0eb] text-[#0c2633]' },
                      { id: 2, label: '2队 赤焰', activeClass: 'bg-[#ff7d4d] text-[#1f1611]' },
                      { id: 3, label: '3队 翠风', activeClass: 'bg-[#6ee7b7] text-[#0d2b22]' },
                      { id: 4, label: '4队 金隼', activeClass: 'bg-[#ffd166] text-[#211a0a]' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={String(opt.id)}
                      type="button"
                      onClick={() => onChangeSquadChoice(opt.id)}
                      className={`rounded-[6px] px-1 py-1.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        squadChoice === opt.id
                          ? opt.activeClass
                          : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 rounded-[8px] border border-[#83ebc1]/35 bg-[#0c353a]/80 px-3 py-1.5 text-xs text-[#dcf7eb]">
                  <span>4人一小队 · 16人满房 (4支小队) · 队内无友伤 · 击杀暂存撤离入账</span>
                  <span className="font-mono-num font-bold text-[#83ebc1] whitespace-nowrap shrink-0">
                    仓库 {hud.stashTotal}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex h-[32px] items-center justify-center rounded-[8px] border border-[#ffdfa9]/22 bg-[#071e2a]/75 px-2 text-xs text-[#c5dcd4]">
                全场自由对抗 · 击杀赚积分 B 键购枪与投掷物
              </div>
            )}
          </div>

          {/* 4-Map Selector (switches live 3D arena immediately) */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#d8e6dc] mb-1">
              <MapIcon className="h-3.5 w-3.5 text-[#ffcf6b]" />
              哨站地图（实时 3D 预览）
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-[8px] border border-[#ffdfa9]/30 bg-[#071e2a]/85 p-1">
              {MAP_LIST.map((id) => {
                const m = MAPS[id];
                const active = mapId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeMap(id)}
                    className={`rounded-[6px] px-2 py-1.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ffcf6b] text-[#173036] font-bold'
                        : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight whitespace-nowrap">{m.name}</div>
                    <div
                      className={`mt-0.5 font-mono text-[10px] leading-tight whitespace-nowrap ${
                        active ? 'text-[#173036]/75' : 'text-[#8db0ad]'
                      }`}
                    >
                      {id.toUpperCase()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Preset */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#d8e6dc]">
                画面清晰度
                <span className="ml-1.5 font-mono text-[10px] text-[#8db0ad]">
                  ({hud.resolutionLabel})
                </span>
              </span>
              {onOpenGraphics && (
                <button
                  type="button"
                  onClick={onOpenGraphics}
                  className="rounded-[5px] border border-[#ffcf6b]/45 bg-[#123344] px-2 py-0.5 text-[11px] font-bold text-[#ffe093] hover:border-[#ffcf6b] hover:bg-[#19465c] transition-colors cursor-pointer whitespace-nowrap"
                >
                  高级画质设置 · F8
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-[8px] border border-[#ffdfa9]/30 bg-[#071e2a]/85 p-1">
              {(
                [
                  { id: 'auto', label: '自动推荐', sub: 'GPU 基准分级' },
                  { id: '4k', label: '真 4K 超清', sub: '3840×2160' },
                  { id: '1080p', label: '1080p', sub: '1920×1080' },
                  { id: 'native', label: '原生流畅', sub: '自适应 DPR' },
                ] as const
              ).map((opt) => {
                const active = quality === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeQuality(opt.id)}
                    className={`min-h-[42px] sm:min-h-0 rounded-[6px] px-2 py-1.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#ffcf6b] text-[#173036] font-bold'
                        : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight whitespace-nowrap">{opt.label}</div>
                    <div
                      className={`mt-0.5 font-mono-num text-[10px] leading-tight whitespace-nowrap ${
                        active ? 'text-[#173036]/75' : 'text-[#8db0ad]'
                      }`}
                    >
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Windpost Golden 3D-Lip Primary Deploy CTA */}
          <button
            type="button"
            onClick={onDeploy}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border-b-[3px] border-[#b87d36] px-4 py-2.5 text-sm font-extrabold text-[#1b3438] shadow-lg transition-transform active:translate-y-[1px] cursor-pointer"
            style={{
              background: 'linear-gradient(180deg, #ffe093 0%, #ffc255 100%)',
            }}
          >
            <Play className="h-4 w-4 fill-current shrink-0" />
            <span className="truncate">出发部署「{currentMap.name}」· {teamLabel}</span>
          </button>

          {/* Secondary Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onAddBot}
              className="flex items-center justify-center gap-1.5 rounded-[8px] border border-[#ffdfa9]/35 bg-[#112e3d]/85 px-3 py-2 text-xs font-medium text-[#fff7dd] hover:border-[#ffcf6b] hover:bg-[#173d50] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bot className="h-3.5 w-3.5 text-[#ffcf6b]" />
              添加守卫
            </button>
            <button
              type="button"
              onClick={onClearBots}
              disabled={hud.botCount === 0}
              className="flex items-center justify-center gap-1.5 rounded-[8px] border border-[#ffdfa9]/35 bg-[#112e3d]/85 px-3 py-2 text-xs font-medium text-[#d8e6dc] hover:border-[#ffcf6b] hover:text-[#fff7dd] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空守卫
            </button>
            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className={`flex items-center justify-center gap-1.5 rounded-[8px] border px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                showControls
                  ? 'border-[#ffcf6b] bg-[#ffcf6b]/20 text-[#ffe8a3]'
                  : 'border-[#ffdfa9]/35 bg-[#112e3d]/85 text-[#d8e6dc] hover:border-[#ffcf6b] hover:text-[#fff7dd]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              按键灵敏度
            </button>
          </div>

          {hud.touchControlsActive && (
            <button
              type="button"
              onClick={onOpenMobileLayoutEditor}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[8px] border border-[#83ebc1]/55 bg-[#0c353a]/86 px-3 py-2 text-xs font-bold text-[#c9fae5] hover:border-[#83ebc1] active:scale-[0.99] transition-all cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#83ebc1]" />
              自定义手机按键位置与大小（横竖屏独立保存）
            </button>
          )}

          {showControls && (
            <div className="space-y-3 border-t border-[#ffdfa9]/25 pt-3 text-xs text-[#dcebe2]">
              {/* Control Mode Switcher (Auto / Mobile Touch / Desktop KB+Mouse) */}
              <div>
                <span className="block text-[#c5dcd4] mb-1.5">
                  操控模式（当前：{hud.touchControlsActive ? '手机触控' : '电脑键鼠'}）
                </span>
                <div className="grid grid-cols-3 gap-1 rounded-[8px] border border-[#ffdfa9]/28 bg-[#071e2a]/85 p-1">
                  {(
                    [
                      { id: 'auto', label: '自动识别' },
                      { id: 'on', label: '手机触控' },
                      { id: 'off', label: '电脑键鼠' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeTouchMode(opt.id)}
                      className={`min-h-[36px] rounded-[6px] px-1.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                        hud.touchMode === opt.id
                          ? 'bg-[#83ebc1] text-[#102d36]'
                          : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <label htmlFor="sens-slider" className="text-[#c5dcd4] whitespace-nowrap">
                  {hud.touchControlsActive ? '触控转向灵敏度' : '鼠标灵敏度'}
                </label>
                <input
                  id="sens-slider"
                  type="range"
                  min={0.0008}
                  max={0.005}
                  step={0.0002}
                  value={sensitivity}
                  onChange={(e) => onChangeSensitivity(Number(e.target.value))}
                  className="w-36 sm:w-40 accent-[#ffcf6b] cursor-pointer"
                />
                <span className="font-mono-num w-10 text-right text-[#fff7dd]">
                  {(sensitivity * 1000).toFixed(1)}
                </span>
              </div>

              {hud.touchControlsActive ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ffcf6b]/45 bg-[#123342]/88 px-3 py-2">
                    <span className="text-[#e2f0e8]">自由拖拽调整每个触控按键位置、大小与透明度</span>
                    <button
                      type="button"
                      onClick={onOpenMobileLayoutEditor}
                      className="min-h-[36px] rounded-[7px] bg-[#ffcf6b] px-3 py-1 text-xs font-extrabold text-[#173036] active:scale-95 whitespace-nowrap shrink-0"
                    >
                      自定义按键布局
                    </button>
                  </div>
                  <div className="rounded-[8px] border border-[#83ebc1]/35 bg-[#0c353a]/80 px-3 py-2 text-[11px] leading-relaxed text-[#dcf7eb]">
                    左摇杆移动（推至顶端自动冲刺）· 右半屏滑动瞄准 · 按住开火键可边开枪边拖屏压枪 · 支持四向翻滚、开镜、投掷高低抛与点击雷达展开全图。
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <span className="block text-[#c5dcd4] mb-1.5">下蹲键位（防止 Ctrl+W 误关页签）</span>
                    <div className="grid grid-cols-3 gap-1 rounded-[8px] border border-[#ffdfa9]/28 bg-[#071e2a]/85 p-1">
                      {(
                        [
                          { id: 'c-toggle', label: 'C 切换 (推荐)' },
                          { id: 'c-hold', label: 'C 按住下蹲' },
                          { id: 'ctrl-hold', label: 'Ctrl / C 按住' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeCrouchBinding(opt.id)}
                          className={`rounded-[6px] px-1.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            hud.crouchBinding === opt.id
                              ? 'bg-[#ffcf6b] text-[#173036]'
                              : 'text-[#d9e7df] hover:bg-white/8 hover:text-[#fff7dd]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[#ffcf6b]/35 bg-[#123342]/80 px-3 py-2">
                    <span className="text-[#e2f0e8]">自定义移动 / 四向翻滚 / 手雷 / 交互等全部键位</span>
                    <button
                      type="button"
                      onClick={onOpenKeybinds}
                      className="rounded-[7px] border border-[#ffcf6b]/70 bg-[#ffcf6b]/20 px-3 py-1 text-xs font-bold text-[#ffe093] hover:bg-[#ffcf6b]/35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      打开按键设置
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-[#b9d4cb]">
                    <div>{formatKeyCode(kb.buyMenu)} — 军备商店 (1-9/0 速购)</div>
                    <div>{formatKeyCode(kb.interact)} — 开箱 / 抢核能激光炮</div>
                    <div>右键 — 开镜 · 按住 Shift 屏息稳准 (3s)</div>
                    <div>
                      {formatKeyCode(kb.grenadeSmoke)}/{formatKeyCode(kb.grenadeFlash)}/
                      {formatKeyCode(kb.grenadeMolotov)}/{formatKeyCode(kb.grenadeFrag)} — 烟/闪/火/雷
                    </div>
                    <div>
                      方向键 + {formatKeyCode(kb.roll)} 四向翻滚 · {formatKeyCode(kb.sprint)} 冲刺
                    </div>
                    <div>
                      {hud.crouchBinding === 'c-toggle'
                        ? `${formatKeyCode(kb.crouch)} 切换下蹲 · ${formatKeyCode(kb.walk)} 静步`
                        : hud.crouchBinding === 'c-hold'
                          ? `${formatKeyCode(kb.crouch)} 按住下蹲 · ${formatKeyCode(kb.walk)} 静步`
                          : `Ctrl / ${formatKeyCode(kb.crouch)} 下蹲 · ${formatKeyCode(kb.walk)} 静步`}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Windpost Bottom-Right Valley Atmosphere Caption */}
      <div className="hidden lg:flex flex-col items-end self-end text-right pointer-events-none pb-1 shrink-0">
        <div
          className="font-serif-display text-2xl font-black tracking-widest text-[#fff7dd]"
          style={{ textShadow: '0 2px 14px rgba(8, 30, 42, 0.85)' }}
        >
          {currentMap.name}
        </div>
        <div
          className="mt-1 flex items-center gap-2 text-xs text-[#ffefc8]"
          style={{ textShadow: '0 1px 10px rgba(8, 30, 42, 0.85)' }}
        >
          <span style={{ fontFamily: 'Georgia, serif' }}>{currentMap.englishName}</span>
          <span aria-hidden="true">·</span>
          <span>{MAP_WEATHER[mapId]}</span>
        </div>
        <div className="mt-2 text-xs text-[#fff4c8]">{currentMap.tagline}</div>
      </div>
        </div>
      </div>
    </>
  );
}
