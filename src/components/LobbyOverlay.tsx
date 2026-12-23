import { useState } from 'react';
import {
  PlayIcon as Play,
  BotIcon as Bot,
  Trash2Icon as Trash2,
  Volume2Icon as Volume2,
  VolumeXIcon as VolumeX,
  UsersIcon as Users,
  SlidersHorizontalIcon as SlidersHorizontal,
} from './Icons';
import type { HudSnapshot, QualityPreset } from '../game/types';

interface LobbyOverlayProps {
  hud: HudSnapshot;
  playerName: string;
  roomId: string;
  quality: QualityPreset;
  sensitivity: number;
  muted: boolean;
  onChangeName: (v: string) => void;
  onChangeRoom: (v: string) => void;
  onChangeQuality: (q: QualityPreset) => void;
  onChangeSensitivity: (s: number) => void;
  onToggleMute: () => void;
  onDeploy: () => void;
  onAddBot: () => void;
  onClearBots: () => void;
}

export function LobbyOverlay({
  hud,
  playerName,
  roomId,
  quality,
  sensitivity,
  muted,
  onChangeName,
  onChangeRoom,
  onChangeQuality,
  onChangeSensitivity,
  onToggleMute,
  onDeploy,
  onAddBot,
  onClearBots,
}: LobbyOverlayProps) {
  const [showControls, setShowControls] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-between p-6 md:p-12 pointer-events-none">
      {/* Subtle directional scrim leaving the sunlit 3D arena visible on the right */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(105deg, rgba(9, 12, 18, 0.92) 0%, rgba(9, 12, 18, 0.68) 46%, rgba(9, 12, 18, 0.16) 100%)',
        }}
      />

      {/* Main Tactical Deployment Panel */}
      <div className="pointer-events-auto w-full max-w-[460px] bg-[#0e131c]/95 border border-white/12 border-t-2 border-t-amber-500 p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold tracking-wide text-white leading-tight">
              CS:WEB <span className="text-amber-400">4K</span>
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              WebGL PBR 4K 渲染 · WebSocket 实时多人联机战局
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? '开启音效' : '静音'}
            className="flex h-10 w-10 items-center justify-center border border-white/10 bg-[#151c28] text-slate-300 hover:text-white hover:border-white/25 transition-colors cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Live server metadata — clean unboxed typography */}
        <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-y border-white/8 py-2.5 text-xs text-slate-300">
          <span className={hud.connected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
            {hud.connected ? '联机服已连接' : '正在重连服务器'}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num">
            全服在线 {hud.lobbyStats.total} 人
          </span>
          {hud.connected && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-num">延迟 {hud.pingMs} ms</span>
            </>
          )}
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num">当前 AI {hud.botCount} 个</span>
        </div>

        {hud.serverError && (
          <div className="mt-4 border border-red-500/40 bg-red-950/50 px-3.5 py-2.5 text-xs text-red-200">
            {hud.serverError}
          </div>
        )}

        {hud.webglError && (
          <div className="mt-4 border border-amber-500/40 bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-200">
            {hud.webglError}
          </div>
        )}

        <div className="mt-5 space-y-4">
          {/* Player Callsign */}
          <div>
            <label htmlFor="callsign-input" className="block text-xs font-medium text-slate-400 mb-1.5">
              玩家昵称
            </label>
            <input
              id="callsign-input"
              type="text"
              maxLength={16}
              value={playerName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="输入你的代号"
              className="w-full border border-white/12 bg-[#090c12] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          {/* Room Selector */}
          <div>
            <label htmlFor="room-input" className="block text-xs font-medium text-slate-400 mb-1.5">
              联机房间号（默认加入公共大厅，或输入自定义私房号）
            </label>
            <input
              id="room-input"
              type="text"
              maxLength={24}
              value={roomId}
              onChange={(e) => onChangeRoom(e.target.value)}
              placeholder="dust2-public"
              className="w-full border border-white/12 bg-[#090c12] px-3.5 py-2.5 text-sm font-mono text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />

            {/* Active room quick-select buttons */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {hud.lobbyStats.list.map((room) => {
                const selected = roomId.trim().toLowerCase() === room.roomId.toLowerCase();
                return (
                  <button
                    key={room.roomId}
                    type="button"
                    onClick={() => onChangeRoom(room.roomId)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                      selected
                        ? 'border-amber-500/70 bg-amber-500/15 text-amber-300'
                        : 'border-white/10 bg-[#141a26] text-slate-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <Users className="h-3 w-3" />
                    <span className="font-mono">{room.roomId}</span>
                    <span className="font-mono-num text-slate-400">
                      {room.count}/{room.max}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quality Preset Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-slate-400 mb-1.5">渲染画质预设</span>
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
                    className={`px-2 py-2 text-center transition-colors cursor-pointer ${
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
            className="flex w-full items-center justify-center gap-2 bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 active:bg-amber-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="h-4 w-4 fill-current" />
            加入房间并进入战场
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
              灵敏度与按键
            </button>
          </div>

          {showControls && (
            <div className="space-y-3 border-t border-white/10 pt-3.5 text-xs text-slate-300">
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
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-slate-400">
                <div>WASD — 战术移动</div>
                <div>鼠标左键 — 开火射击</div>
                <div>Space — 跳跃 / 跳箱子</div>
                <div>Shift / C / Ctrl — 静步 / 下蹲（已防快捷键误触）</div>
                <div>1 / 2 / 3 — 步枪 / 沙鹰 / 刺刀</div>
                <div>R / Tab / Esc — 换弹 / 战绩 / 菜单</div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right-bottom quiet arena caption letting the 3D scene dominate */}
      <div className="hidden lg:flex flex-col items-end self-end text-right pointer-events-none">
        <div className="font-display text-xl font-bold tracking-wide text-white drop-shadow">
          DE_DUST ARENA
        </div>
        <div className="mt-1 text-xs text-slate-200/85 drop-shadow">
          PBR 沙岩与金属材质 · ACES 电影色调 · 30Hz 服务端同步
        </div>
      </div>
    </div>
  );
}
