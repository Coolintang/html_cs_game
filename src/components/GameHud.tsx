import {
  CrosshairIcon as Crosshair,
  ShieldIcon as Shield,
  HeartIcon as Heart,
  PauseIcon as Pause,
  MousePointerClickIcon as MousePointerClick,
} from './Icons';
import { WEAPONS, type HudSnapshot, type WeaponId } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  showScoreboard: boolean;
  onSelectWeapon: (id: WeaponId) => void;
  onRequestPointerLock: () => void;
  onReturnToLobby: () => void;
}

export function GameHud({
  hud,
  showScoreboard,
  onSelectWeapon,
  onRequestPointerLock,
  onReturnToLobby,
}: GameHudProps) {
  const weapon = WEAPONS[hud.weaponId];
  const spread = Math.max(4, Math.min(34, hud.crosshairSpreadPx));
  const isLowHp = hud.hp <= 25;
  const isLowAmmo = weapon.kind !== 'knife' && hud.ammo <= Math.ceil(weapon.magSize * 0.25);

  return (
    <>
      {/* Damage edge flash */}
      <div
        className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-100"
        style={{
          opacity: hud.damageFlash * 0.72,
          background:
            'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.78) 100%)',
        }}
      />

      {/* Dynamic expanding tactical crosshair */}
      {hud.alive && (
        <div
          className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          <div className="h-[2px] w-[2px] rounded-full bg-emerald-400 shadow-[0_0_2px_rgba(0,0,0,0.95)]" />
          <div
            className="absolute left-1/2 h-[10px] w-[2px] -translate-x-1/2 bg-emerald-400 shadow-[0_0_2px_rgba(0,0,0,0.95)]"
            style={{ bottom: `${spread}px` }}
          />
          <div
            className="absolute left-1/2 h-[10px] w-[2px] -translate-x-1/2 bg-emerald-400 shadow-[0_0_2px_rgba(0,0,0,0.95)]"
            style={{ top: `${spread}px` }}
          />
          <div
            className="absolute top-1/2 h-[2px] w-[10px] -translate-y-1/2 bg-emerald-400 shadow-[0_0_2px_rgba(0,0,0,0.95)]"
            style={{ right: `${spread}px` }}
          />
          <div
            className="absolute top-1/2 h-[2px] w-[10px] -translate-y-1/2 bg-emerald-400 shadow-[0_0_2px_rgba(0,0,0,0.95)]"
            style={{ left: `${spread}px` }}
          />
        </div>
      )}

      {/* Hitmarker feedback */}
      <div
        className={`pointer-events-none fixed left-1/2 top-1/2 z-20 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rotate-45 transition-opacity duration-75 ${
          hud.hitmarker === 'none' ? 'opacity-0' : 'opacity-100'
        }`}
        aria-hidden="true"
      >
        <span
          className={`absolute left-[11px] top-0 h-6 w-[2px] ${
            hud.hitmarker === 'head' ? 'bg-red-500' : 'bg-amber-400'
          }`}
        />
        <span
          className={`absolute left-0 top-[11px] h-[2px] w-6 ${
            hud.hitmarker === 'head' ? 'bg-red-500' : 'bg-amber-400'
          }`}
        />
      </div>

      {/* Top-Left: Quiet single-line match telemetry */}
      <div className="pointer-events-none fixed left-5 top-4 z-20 flex flex-col gap-1">
        <div className="flex items-center gap-2.5 bg-[#0d1118]/80 px-3.5 py-2 text-xs text-slate-300 border border-white/10">
          <span className="font-mono-num text-amber-400 font-semibold">{hud.fps} FPS</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-200">{hud.resolutionLabel}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num text-slate-300">
            {hud.connected ? `${hud.pingMs} ms` : '离线练习'}
          </span>
        </div>
        <div className="flex items-center gap-2 px-1 text-xs text-slate-300/90 drop-shadow">
          <span>房间 {hud.roomId}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-num">{hud.roomPlayerCount} 名玩家</span>
          {hud.botCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">{hud.botCount} 个 AI</span>
            </>
          )}
        </div>
      </div>

      {/* Top-Right: Kill Feed */}
      <div className="pointer-events-none fixed right-5 top-4 z-20 flex flex-col items-end gap-1.5">
        {hud.killFeed.map((entry) => (
          <div
            key={entry.id}
            className="flex items-center gap-2 bg-[#0d1118]/85 px-3 py-1.5 text-xs border border-white/10"
          >
            <span
              className={
                entry.killerTeam === 'CT'
                  ? 'font-semibold text-sky-400'
                  : entry.killerTeam === 'T'
                    ? 'font-semibold text-amber-400'
                    : 'font-semibold text-rose-400'
              }
            >
              {entry.killerName}
            </span>
            <span className="text-slate-400 font-mono-num">[{entry.weapon}]</span>
            {entry.isHead && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-red-400">
                <Crosshair className="h-3 w-3" />
                爆头
              </span>
            )}
            <span
              className={
                entry.victimTeam === 'CT'
                  ? 'font-semibold text-sky-400'
                  : entry.victimTeam === 'T'
                    ? 'font-semibold text-amber-400'
                    : 'font-semibold text-rose-400'
              }
            >
              {entry.victimName}
            </span>
          </div>
        ))}
      </div>

      {/* Bottom-Left: Health & Armor */}
      <div className="pointer-events-none fixed bottom-6 left-6 z-20 flex items-end gap-5 bg-[#0d1118]/82 px-5 py-3 border border-white/10">
        <div className="flex items-baseline gap-2">
          <Heart className={`h-4 w-4 self-center ${isLowHp ? 'text-red-500' : 'text-amber-400'}`} />
          <span
            className={`font-mono-num text-4xl font-bold leading-none ${
              isLowHp ? 'text-red-400' : 'text-white'
            }`}
          >
            {hud.hp}
          </span>
          <span className="text-xs text-slate-400">生命</span>
        </div>

        <div className="h-7 w-px bg-white/10" aria-hidden="true" />

        <div className="flex items-baseline gap-2">
          <Shield className="h-4 w-4 self-center text-sky-400" />
          <span className="font-mono-num text-2xl font-semibold leading-none text-slate-200">
            {hud.armor}
          </span>
          <span className="text-xs text-slate-400">护甲</span>
        </div>
      </div>

      {/* Bottom-Right: Ammo & Weapon Switcher */}
      <div className="fixed bottom-6 right-6 z-20 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-1 bg-[#0d1118]/80 p-1 border border-white/10">
          {([1, 2, 3] as WeaponId[]).map((id) => {
            const w = WEAPONS[id];
            const active = hud.weaponId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectWeapon(id)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {id}. {w.shortName}
              </button>
            );
          })}
        </div>

        <div className="pointer-events-none flex items-baseline gap-4 bg-[#0d1118]/82 px-5 py-3 border border-white/10">
          <div className="text-right">
            <div className="font-display text-sm font-semibold text-amber-400">
              {hud.reloading ? '正在换弹...' : weapon.name}
            </div>
            <div className="text-xs text-slate-400">{weapon.subtitle}</div>
          </div>
          <div className="h-7 w-px bg-white/10" aria-hidden="true" />
          <div className="flex items-baseline gap-1.5">
            <span
              className={`font-mono-num text-4xl font-bold leading-none ${
                isLowAmmo ? 'text-red-400' : 'text-white'
              }`}
            >
              {weapon.kind === 'knife' ? '∞' : hud.ammo}
            </span>
            {weapon.kind !== 'knife' && (
              <span className="font-mono-num text-lg text-slate-400">/ {hud.reserve}</span>
            )}
          </div>
        </div>
      </div>

      {/* Discreet bottom-center helper when running in drag-look fallback (e.g. iframe preview) */}
      {hud.dragLookFallback && (
        <div className="pointer-events-auto fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 bg-[#0d1118]/88 px-4 py-2 text-xs text-slate-300 border border-white/12">
          <span className="whitespace-nowrap">左键射击 · 拖拽或 Q/E 转向 · WASD 移动</span>
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="inline-flex items-center gap-1.5 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            锁定鼠标
          </button>
          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex items-center gap-1.5 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
            菜单
          </button>
        </div>
      )}

      {/* Respawn countdown banner */}
      {!hud.alive && (
        <div className="pointer-events-none fixed left-1/2 top-[34%] z-30 -translate-x-1/2 -translate-y-1/2 bg-[#0d1118]/92 px-10 py-6 text-center border border-red-500/40">
          <h2 className="font-display text-2xl font-bold tracking-wide text-red-400">你已被击倒</h2>
          <p className="mt-2 font-mono-num text-sm text-slate-300">
            将在 {hud.respawnSeconds} 秒后重新部署...
          </p>
        </div>
      )}

      {/* Hold-TAB Scoreboard */}
      {showScoreboard && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-30 w-[min(640px,92vw)] -translate-x-1/2 -translate-y-1/2 bg-[#0d1118]/94 p-6 border border-white/15">
          <div className="mb-4 flex items-baseline justify-between border-b border-white/10 pb-3">
            <h3 className="font-display text-lg font-bold text-white">
              战局排行 · {hud.roomId}
            </h3>
            <span className="text-xs text-slate-400 font-mono-num">
              {hud.scoreboard.length} 名参战单位
            </span>
          </div>

          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-2 font-medium">玩家名称</th>
                <th className="py-2 font-medium">阵营</th>
                <th className="py-2 font-medium">状态</th>
                <th className="py-2 text-right font-medium">击杀</th>
                <th className="py-2 text-right font-medium">爆头</th>
                <th className="py-2 text-right font-medium">死亡</th>
              </tr>
            </thead>
            <tbody>
              {hud.scoreboard.map((row) => (
                <tr
                  key={row.id}
                  className={`border-b border-white/5 ${
                    row.isSelf ? 'bg-amber-500/10 text-white' : 'text-slate-300'
                  }`}
                >
                  <td className="py-2.5 font-medium">
                    {row.name}
                    {row.isSelf && <span className="ml-2 text-xs text-amber-400">(你)</span>}
                  </td>
                  <td className="py-2.5 text-xs">
                    <span
                      className={
                        row.team === 'CT'
                          ? 'text-sky-400'
                          : row.team === 'T'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                      }
                    >
                      {row.isBot ? 'AI 对手' : row.team}
                    </span>
                  </td>
                  <td className="py-2.5 text-xs text-slate-400">
                    {row.alive ? '作战中' : '阵亡'}
                  </td>
                  <td className="py-2.5 text-right font-mono-num font-semibold text-white">
                    {row.kills}
                  </td>
                  <td className="py-2.5 text-right font-mono-num text-slate-300">
                    {row.headshots}
                  </td>
                  <td className="py-2.5 text-right font-mono-num text-slate-400">{row.deaths}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
