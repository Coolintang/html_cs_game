import { useState } from 'react';
import {
  BotIcon as Bot,
  MapIcon,
  PlayIcon as Play,
  SlidersHorizontalIcon as SlidersHorizontal,
  Trash2Icon as Trash2,
  UsersIcon as Users,
  Volume2Icon as Volume2,
  VolumeXIcon as VolumeX,
} from './Icons';
import {
  MAPS,
  type CrouchBinding,
  type GameMode,
  type HudSnapshot,
  type MapId,
  type QualityPreset,
  type TeamChoice,
} from '../game/types';

interface LobbyOverlayProps {
  hud: HudSnapshot;
  playerName: string;
  roomId: string;
  mapId: MapId;
  gameMode: GameMode;
  teamChoice: TeamChoice;
  quality: QualityPreset;
  sensitivity: number;
  muted: boolean;
  onChangeName: (v: string) => void;
  onChangeRoom: (v: string) => void;
  onChangeMap: (m: MapId) => void;
  onChangeGameMode: (mode: GameMode) => void;
  onChangeTeamChoice: (team: TeamChoice) => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeSensitivity: (s: number) => void;
  onChangeCrouchBinding: (mode: CrouchBinding) => void;
  onToggleMute: () => void;
  onDeploy: () => void;
  onAddBot: () => void;
  onClearBots: () => void;
}

const MAP_LIST: MapId[] = ['dust2', 'warehouse', 'mirage'];

export function LobbyOverlay({
  hud,
  playerName,
  roomId,
  mapId,
  gameMode,
  teamChoice,
  quality,
  sensitivity,
  muted,
  onChangeName,
  onChangeRoom,
  onChangeMap,
  onChangeGameMode,
  onChangeTeamChoice,
  onChangeQuality,
  onChangeSensitivity,
  onChangeCrouchBinding,
  onToggleMute,
  onDeploy,
  onAddBot,
  onClearBots,
}: LobbyOverlayProps) {
  const [showControls, setShowControls] = useState(false);
  const currentMap = MAPS[mapId];

  const teamLabel =
    gameMode === 'extraction'
      ? '搜打撤撤离战'
      : gameMode === 'ffa'
        ? '个人混战'
        : teamChoice === 'CT'
          ? '加入 CT 反恐'
          : teamChoice === 'T'
            ? '加入 T 突击'
            : '团队竞技 (自动分队)';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-between p-4 md:p-8 pointer-events-none overflow-y-auto">
      {/* Subtle directional scrim leaving the sunlit 3D arena visible on the right */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(16, 18, 22, 0.90) 0%, rgba(16, 18, 22, 0.62) 48%, rgba(16, 18, 22, 0.14) 100%)',
        }}
      />

      {/* Main Tactical Deployment Panel */}
      <div className="pointer-events-auto my-auto w-full max-w-[508px] bg-[#12161d]/95 border border-white/12 border-t-2 border-t-amber-500 p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-white leading-tight">
              CS:WEB <span className="text-amber-400">4K</span>
            </h1>
            <p className="mt-1 text-xs text-slate-300/85">
              宫崎骏手绘画风 · 11把差异弹道枪械 · 团队竞技 / 混战 / 搜打撤
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? '开启音效' : '静音'}
            className="flex h-9 w-9 items-center justify-center border border-white/10 bg-[#181f2b] text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Live server metadata */}
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-y border-white/8 py-2 text-xs text-slate-300">
          <span className={hud.connected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {hud.connected ? '联机服已连接' : '正在重连服务器'}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num">全服在线 {hud.lobbyStats.total} 人</span>
          {hud.connected && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-num">延迟 {hud.pingMs} ms</span>
            </>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num">当前 AI {hud.botCount} 个</span>
          {hud.stashTotal > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-num text-emerald-400 font-medium">
                仓库资产 {hud.stashTotal}
              </span>
            </>
          )}
        </div>

        {hud.serverError && (
          <div className="mt-3 border border-red-500/40 bg-red-950/50 px-3.5 py-2 text-xs text-red-200">
            {hud.serverError}
          </div>
        )}

        {hud.webglError && (
          <div className="mt-3 border border-amber-500/40 bg-amber-950/50 px-3.5 py-2 text-xs text-amber-200">
            {hud.webglError}
          </div>
        )}

        {hud.isFirefox && (
          <div className="mt-3 border border-sky-500/35 bg-sky-950/45 px-3.5 py-2 text-xs text-sky-200 leading-relaxed">
            检测到 Firefox：火狐强制保留 <span className="font-mono text-white">Ctrl+W</span> 关闭标签页，已自动启用 <span className="font-semibold text-amber-300">C 键下蹲</span> 避免误触。
          </div>
        )}

        <div className="mt-3.5 space-y-3">
          {/* Player Callsign & Room Side-by-Side */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="callsign-input" className="block text-xs font-medium text-slate-400 mb-1">
                玩家昵称
              </label>
              <input
                id="callsign-input"
                type="text"
                maxLength={16}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="输入代号"
                className="w-full border border-white/12 bg-[#0b0e14] px-3 py-1.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="room-input" className="block text-xs font-medium text-slate-400 mb-1">
                联机房间号
              </label>
              <input
                id="room-input"
                type="text"
                maxLength={24}
                value={roomId}
                onChange={(e) => onChangeRoom(e.target.value)}
                placeholder="dust2-public"
                className="w-full border border-white/12 bg-[#0b0e14] px-3 py-1.5 text-sm font-mono text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Active room quick-select buttons */}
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
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    selected
                      ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                      : 'border-white/10 bg-[#171d29] text-slate-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Users className="h-3 w-3" />
                  <span className="font-mono">{room.roomId}</span>
                  <span className="text-slate-400">
                    · {rMap.name} · {modeTag}
                  </span>
                  {room.gameMode === 'tdm' ? (
                    <span className="font-mono-num text-[11px]">
                      <span className="text-sky-400">{room.ctCount}</span>
                      <span className="text-slate-500">/</span>
                      <span className="text-amber-400">{room.tCount}</span>
                    </span>
                  ) : (
                    <span className="font-mono-num text-slate-400">
                      {room.count}/{room.max}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 3-Mode Selector & Faction / Extraction Rules */}
          <div className="space-y-2">
            <div>
              <span className="block text-xs font-medium text-slate-400 mb-1">对战模式</span>
              <div className="grid grid-cols-3 gap-1 bg-[#0b0e14] p-1 border border-white/10">
                {(
                  [
                    { id: 'tdm', label: '团队竞技', activeClass: 'bg-amber-500 text-slate-950' },
                    { id: 'ffa', label: '个人混战', activeClass: 'bg-amber-500 text-slate-950' },
                    { id: 'extraction', label: '搜打撤模式', activeClass: 'bg-emerald-500 text-slate-950' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeGameMode(m.id)}
                    className={`px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      gameMode === m.id
                        ? m.activeClass
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {gameMode === 'tdm' ? (
              <div className="grid grid-cols-3 gap-1 bg-[#0b0e14] p-1 border border-white/10">
                {(
                  [
                    { id: 'auto', label: '自动分队', activeClass: 'bg-amber-500 text-slate-950' },
                    { id: 'CT', label: 'CT 反恐阵营', activeClass: 'bg-sky-500 text-slate-950' },
                    { id: 'T', label: 'T 突击阵营', activeClass: 'bg-amber-500 text-slate-950' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeTeamChoice(opt.id)}
                    className={`px-1.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      teamChoice === opt.id
                        ? opt.activeClass
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : gameMode === 'extraction' ? (
              <div className="flex items-center justify-between gap-3 border border-emerald-500/30 bg-emerald-950/35 px-3 py-2 text-xs text-emerald-100">
                <span>按 E 搜物资箱与敌方掉落 · 躲避缩圈 · 绿色光柱守候 5 秒带出战利品</span>
                <span className="font-mono-num font-bold text-emerald-300 whitespace-nowrap shrink-0">
                  仓库 {hud.stashTotal}
                </span>
              </div>
            ) : (
              <div className="flex h-[32px] items-center justify-center border border-white/10 bg-[#0b0e14] px-2 text-xs text-slate-400">
                全场自由对抗 · 无友军保护 · 击杀赚积分 B 键购枪
              </div>
            )}
          </div>

          {/* 3-Map Selector (switches live 3D arena immediately) */}
          <div>
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
              <MapIcon className="h-3.5 w-3.5 text-amber-400" />
              战区地图选择（实时预览）
            </span>
            <div className="grid grid-cols-3 gap-1.5 bg-[#090c12] p-1 border border-white/10">
              {MAP_LIST.map((id) => {
                const m = MAPS[id];
                const active = mapId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeMap(id)}
                    className={`px-2 py-1.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight whitespace-nowrap">{m.name}</div>
                    <div
                      className={`mt-0.5 font-mono text-[10px] leading-tight whitespace-nowrap ${
                        active ? 'text-slate-900/80' : 'text-slate-500'
                      }`}
                    >
                      {id.toUpperCase()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Preset Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-slate-400 mb-1">渲染画质预设</span>
            <div className="grid grid-cols-3 gap-1.5 bg-[#090c12] p-1 border border-white/10">
              {(
                [
                  { id: '4k', label: '4K UHD', sub: '3840×2160' },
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
                    className={`px-2 py-1.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-semibold leading-tight whitespace-nowrap">{opt.label}</div>
                    <div
                      className={`mt-0.5 font-mono-num text-[11px] leading-tight whitespace-nowrap ${
                        active ? 'text-slate-900/80' : 'text-slate-500'
                      }`}
                    >
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Action */}
          <button
            type="button"
            onClick={onDeploy}
            className="flex w-full items-center justify-center gap-2 bg-amber-500 px-5 py-2.5 text-sm font-bold text-slate-950 hover:bg-amber-400 active:bg-amber-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            部署至「{currentMap.name}」· {teamLabel}
          </button>

          {/* Secondary Utility Actions */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onAddBot}
              className="flex items-center justify-center gap-1.5 border border-white/10 bg-[#151c28] px-3 py-2 text-xs font-medium text-slate-200 hover:border-white/25 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <Bot className="h-3.5 w-3.5 text-amber-400" />
              添加 AI
            </button>
            <button
              type="button"
              onClick={onClearBots}
              disabled={hud.botCount === 0}
              className="flex items-center justify-center gap-1.5 border border-white/10 bg-[#151c28] px-3 py-2 text-xs font-medium text-slate-300 hover:border-white/25 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空 AI
            </button>
            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className={`flex items-center justify-center gap-1.5 border px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                showControls
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-white/10 bg-[#151c28] text-slate-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              按键与灵敏度
            </button>
          </div>

          {showControls && (
            <div className="space-y-3 border-t border-white/10 pt-3 text-xs text-slate-300">
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="sens-slider" className="text-slate-400 whitespace-nowrap">
                  鼠标灵敏度
                </label>
                <input
                  id="sens-slider"
                  type="range"
                  min={0.0008}
                  max={0.005}
                  step={0.0002}
                  value={sensitivity}
                  onChange={(e) => onChangeSensitivity(Number(e.target.value))}
                  className="w-40 accent-amber-500 cursor-pointer"
                />
                <span className="font-mono-num w-10 text-right text-slate-200">
                  {(sensitivity * 1000).toFixed(1)}
                </span>
              </div>

              <div>
                <span className="block text-slate-400 mb-1.5">下蹲键位（防 Ctrl+W 误关标签页）</span>
                <div className="grid grid-cols-3 gap-1 bg-[#090c12] p-1 border border-white/10">
                  {(
                    [
                      { id: 'c-toggle', label: 'C 切换 (火狐推荐)' },
                      { id: 'c-hold', label: 'C 按住下蹲' },
                      { id: 'ctrl-hold', label: 'Ctrl / C 按住' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeCrouchBinding(opt.id)}
                      className={`px-1.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        hud.crouchBinding === opt.id
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-400">
                <div>B — 打开军备商店 (1-9/0 速购)</div>
                <div>E — 搜索物资箱与掉落包</div>
                <div>鼠标右键 — AWP 双倍开镜</div>
                <div>4 / 5 / 6 / 7 — 烟 / 闪 / 火</div>
                <div>下蹲 — 穿行地下通风管道</div>
                <div>
                  {hud.crouchBinding === 'c-toggle'
                    ? 'C 切换下蹲 · Shift 静步'
                    : hud.crouchBinding === 'c-hold'
                      ? 'C 按住下蹲 · Shift 静步'
                      : 'Ctrl / C 下蹲 · Shift 静步'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right-bottom quiet arena caption letting the 3D scene dominate */}
      <div className="hidden lg:flex flex-col items-end self-end text-right pointer-events-none">
        <div className="font-display text-xl font-bold tracking-wide text-white drop-shadow">
          {currentMap.englishName}
        </div>
        <div className="mt-1 text-xs text-slate-200/85 drop-shadow">
          {currentMap.tagline}
        </div>
      </div>
    </div>
  );
}
