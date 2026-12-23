import {
  CloudIcon,
  CrosshairIcon as Crosshair,
  FlameIcon,
  HeartIcon as Heart,
  MousePointerClickIcon as MousePointerClick,
  PauseIcon as Pause,
  ShieldIcon as Shield,
  ShoppingBagIcon,
  ZapIcon,
} from './Icons';
import {
  ECONOMY,
  GRENADES,
  MAPS,
  WEAPONS,
  type GrenadeType,
  type HudSnapshot,
  type WeaponSlot,
} from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  showScoreboard: boolean;
  onSelectSlot: (slot: WeaponSlot, grenade?: GrenadeType) => void;
  onToggleBuyMenu: () => void;
  onCycleScope: () => void;
  onInteractLoot: () => void;
  onRestartExtraction: () => void;
  onRequestPointerLock: () => void;
  onReturnToLobby: () => void;
}

function TacticalRadar({ hud }: { hud: HudSnapshot }) {
  const size = 144;
  const half = size / 2;
  const scale = 1.65; // pixels per world meter

  // Transform world (wx, wz) into player-facing radar coordinates where forward is UP (-y)
  const cos = Math.cos(hud.playerYaw);
  const sin = Math.sin(hud.playerYaw);
  const toRadar = (wx: number, wz: number) => {
    const dx = wx - hud.playerX;
    const dz = wz - hud.playerZ;
    // Camera forward is (-sin(yaw), -cos(yaw)); right is (cos(yaw), -sin(yaw))
    const rx = dx * cos - dz * sin;
    const ry = dx * sin + dz * cos;
    return {
      x: half + rx * scale,
      y: half + ry * scale,
    };
  };

  const siteA = toRadar(-28, -24);
  const siteB = toRadar(28, 24);
  const mapCenter = toRadar(0, 0);

  return (
    <div className="pointer-events-none relative h-[144px] w-[144px] overflow-hidden border border-white/15 bg-[#0b1018]/88">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {/* Subtle range rings */}
        <circle cx={half} cy={half} r={32} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <circle cx={half} cy={half} r={60} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <line x1={half} y1={0} x2={half} y2={size} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
        <line x1={0} y1={half} x2={size} y2={half} stroke="rgba(255,255,255,0.06)" strokeWidth="1" />

        {/* View cone */}
        <polygon
          points={`${half},${half} ${half - 34},10 ${half + 34},10`}
          fill="rgba(245,158,11,0.09)"
        />

        {/* Rotated arena walls */}
        {hud.radarWalls.map((w, idx) => {
          const p1 = toRadar(w.minX, w.minZ);
          const p2 = toRadar(w.maxX, w.minZ);
          const p3 = toRadar(w.maxX, w.maxZ);
          const p4 = toRadar(w.minX, w.maxZ);
          return (
            <polygon
              key={idx}
              points={`${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)} ${p3.x.toFixed(1)},${p3.y.toFixed(1)} ${p4.x.toFixed(1)},${p4.y.toFixed(1)}`}
              fill="rgba(148,163,184,0.28)"
              stroke="rgba(203,213,225,0.35)"
              strokeWidth="0.6"
            />
          );
        })}

        {/* Site A / B callouts */}
        <text x={siteA.x} y={siteA.y} fill="#f59e0b" fontSize="10" fontWeight="700" textAnchor="middle">
          A
        </text>
        <text x={siteB.x} y={siteB.y} fill="#38bdf8" fontSize="10" fontWeight="700" textAnchor="middle">
          B
        </text>

        {/* Extraction shrinking storm safe-zone boundary */}
        {hud.gameMode === 'extraction' && (
          <circle
            cx={mapCenter.x}
            cy={mapCenter.y}
            r={Math.max(4, hud.stormRadius * scale)}
            fill="rgba(74, 222, 128, 0.04)"
            stroke="#818cf8"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />
        )}

        {/* Active smokes, fires, portals, jump pads, loot crates, extraction zones, allies, enemies */}
        {hud.radarBlips.map((b) => {
          const pt = toRadar(b.x, b.z);
          if (b.kind === 'smoke') {
            return (
              <circle
                key={b.id}
                cx={pt.x}
                cy={pt.y}
                r={7.5}
                fill="rgba(203,213,225,0.45)"
                stroke="rgba(52,211,153,0.75)"
                strokeWidth="1"
              />
            );
          }
          if (b.kind === 'fire') {
            return (
              <circle
                key={b.id}
                cx={pt.x}
                cy={pt.y}
                r={6.5}
                fill="rgba(249,115,22,0.55)"
                stroke="rgba(253,186,116,0.9)"
                strokeWidth="1"
              />
            );
          }
          if (b.kind === 'portal') {
            return (
              <circle
                key={b.id}
                cx={pt.x}
                cy={pt.y}
                r={3.6}
                fill="rgba(34,211,238,0.24)"
                stroke="#22d3ee"
                strokeWidth="1.4"
              />
            );
          }
          if (b.kind === 'jumppad') {
            return (
              <polygon
                key={b.id}
                points={`${pt.x},${pt.y - 3.6} ${pt.x + 3.6},${pt.y} ${pt.x},${pt.y + 3.6} ${pt.x - 3.6},${pt.y}`}
                fill="#f59e0b"
                stroke="#0b1018"
                strokeWidth="0.9"
              />
            );
          }
          if (b.kind === 'loot') {
            const fill = b.tier === 3 ? '#fbbf24' : b.tier === 2 ? '#38bdf8' : '#4ade80';
            return (
              <rect
                key={b.id}
                x={pt.x - 2.3}
                y={pt.y - 2.3}
                width={4.6}
                height={4.6}
                fill={fill}
                stroke="#0b1018"
                strokeWidth="0.8"
              />
            );
          }
          if (b.kind === 'extract') {
            const ex = Math.max(9, Math.min(size - 9, pt.x));
            const ey = Math.max(9, Math.min(size - 9, pt.y));
            return (
              <g key={b.id}>
                <circle
                  cx={ex}
                  cy={ey}
                  r={6.5}
                  fill="rgba(16, 185, 129, 0.25)"
                  stroke="#34d399"
                  strokeWidth="1.5"
                />
                <text
                  x={ex}
                  y={ey + 2.8}
                  fill="#a7f3d0"
                  fontSize="7"
                  fontWeight="700"
                  textAnchor="middle"
                >
                  EX
                </text>
              </g>
            );
          }
          const cx = Math.max(5, Math.min(size - 5, pt.x));
          const cy = Math.max(5, Math.min(size - 5, pt.y));
          return (
            <circle
              key={b.id}
              cx={cx}
              cy={cy}
              r={3.2}
              fill={b.kind === 'ally' ? '#38bdf8' : '#ef4444'}
              stroke="#0b1018"
              strokeWidth="1"
            />
          );
        })}

        {/* Local player directional triangle */}
        <polygon
          points={`${half},${half - 5.5} ${half - 4},${half + 4.5} ${half + 4},${half + 4.5}`}
          fill="#fbbf24"
          stroke="#0b1018"
          strokeWidth="1"
        />
      </svg>
      <div className="absolute bottom-1 left-1.5 text-[10px] font-semibold tracking-wide text-slate-300/90">
        {MAPS[hud.mapId].name}
      </div>
    </div>
  );
}

export function GameHud({
  hud,
  showScoreboard,
  onSelectSlot,
  onToggleBuyMenu,
  onCycleScope,
  onInteractLoot,
  onRestartExtraction,
  onRequestPointerLock,
  onReturnToLobby,
}: GameHudProps) {
  const activeWeapon = hud.activeWeaponKey ? WEAPONS[hud.activeWeaponKey] : null;
  const spread = Math.max(4, Math.min(34, hud.crosshairSpreadPx));
  const isLowHp = hud.hp <= 25;
  const isLowAmmo =
    activeWeapon !== null &&
    activeWeapon.kind !== 'knife' &&
    hud.ammo <= Math.ceil(activeWeapon.magSize * 0.25);
  const totalGrenades = hud.grenades.smoke + hud.grenades.flash + hud.grenades.molotov;
  const isScoped = hud.scopeLevel > 0 && hud.alive;
  const raidMins = Math.floor(Math.max(0, hud.raidTimeLeft) / 60);
  const raidSecs = Math.floor(Math.max(0, hud.raidTimeLeft) % 60);
  const raidClock = `${String(raidMins).padStart(2, '0')}:${String(raidSecs).padStart(2, '0')}`;

  return (
    <>
      {/* AWP Optical Dual-Zoom Sniper Scope Overlay */}
      {isScoped && (
        <div className="pointer-events-none fixed inset-0 z-15 flex items-center justify-center" aria-hidden="true">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 0%, transparent 38%, rgba(4, 6, 10, 0.98) 41%, rgba(4, 6, 10, 1) 100%)',
            }}
          />
          {/* Horizontal & vertical precision hairlines */}
          <div className="absolute left-0 right-0 top-1/2 h-px -translate-y-1/2 bg-black/90" />
          <div className="absolute bottom-0 top-0 left-1/2 w-px -translate-x-1/2 bg-black/90" />
          {/* Fine mil-dot ticks */}
          <div className="relative h-[74vmin] w-[74vmin] rounded-full border-2 border-black/95 shadow-[0_0_0_9999px_rgba(4,6,10,0.98)]">
            <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500" />
            {[-12, -8, -4, 4, 8, 12].map((off) => (
              <span
                key={`h-${off}`}
                className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-black/90"
                style={{ left: `calc(50% + ${off}vmin)` }}
              />
            ))}
            {[-12, -8, -4, 4, 8, 12].map((off) => (
              <span
                key={`v-${off}`}
                className="absolute left-1/2 h-px w-2 -translate-x-1/2 bg-black/90"
                style={{ top: `calc(50% + ${off}vmin)` }}
              />
            ))}
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 font-mono-num text-xs font-semibold text-amber-400/90">
              OPTIC {hud.scopeLevel === 2 ? '5.0×' : '2.5×'}
            </div>
          </div>
        </div>
      )}

      {/* Damage edge flash */}
      <div
        className="pointer-events-none fixed inset-0 z-10 transition-opacity duration-100"
        style={{
          opacity: hud.damageFlash * 0.72,
          background:
            'radial-gradient(circle at center, transparent 48%, rgba(220, 38, 38, 0.78) 100%)',
        }}
      />

      {/* Portal warp cyan energy flash */}
      {hud.portalFlash > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            opacity: Math.min(0.85, hud.portalFlash * 0.85),
            background:
              'radial-gradient(circle at center, rgba(34, 211, 238, 0.22) 0%, rgba(6, 182, 212, 0.62) 100%)',
          }}
        />
      )}

      {/* Molotov burning heat vignette */}
      {hud.burning && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background:
              'radial-gradient(circle at center, transparent 52%, rgba(249, 115, 22, 0.58) 100%)',
          }}
        />
      )}

      {/* Extraction Wind-Storm edge vignette */}
      {hud.gameMode === 'extraction' && hud.inStorm && hud.alive && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(79, 70, 229, 0.52) 100%)',
          }}
        />
      )}

      {/* Flashbang whiteout blind overlay */}
      {hud.flashBlind > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-35 bg-white"
          style={{ opacity: Math.min(1, hud.flashBlind * 1.18) }}
        />
      )}

      {/* Dynamic expanding tactical crosshair (hidden while scoped or in buy menu) */}
      {hud.alive && !isScoped && !hud.buyMenuOpen && (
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

      {/* Top-Center: TDM Live Team Scoreboard */}
      {hud.gameMode === 'tdm' && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-20 flex -translate-x-1/2 items-center border border-white/12 bg-[#0d1118]/88">
          <div
            className={`flex items-center gap-2.5 px-4 py-1.5 ${
              hud.playerTeam === 'CT' ? 'bg-sky-500/15 border-b-2 border-b-sky-400' : ''
            }`}
          >
            <div className="text-right">
              <div className="text-[11px] font-bold tracking-wider text-sky-400">CT 反恐</div>
              {hud.playerTeam === 'CT' && (
                <div className="text-[10px] text-sky-200/80">己方阵营</div>
              )}
            </div>
            <span className="font-mono-num text-2xl font-bold leading-none text-white">
              {hud.ctScore}
            </span>
          </div>

          <div className="border-x border-white/10 px-3 py-1.5 text-center">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">团队竞技</div>
            <div className="font-mono-num text-[11px] font-semibold text-amber-400">
              目标 {ECONOMY.TDM_WIN_TARGET}
            </div>
          </div>

          <div
            className={`flex items-center gap-2.5 px-4 py-1.5 ${
              hud.playerTeam === 'T' ? 'bg-amber-500/15 border-b-2 border-b-amber-400' : ''
            }`}
          >
            <span className="font-mono-num text-2xl font-bold leading-none text-white">
              {hud.tScore}
            </span>
            <div className="text-left">
              <div className="text-[11px] font-bold tracking-wider text-amber-400">T 突击</div>
              {hud.playerTeam === 'T' && (
                <div className="text-[10px] text-amber-200/80">己方阵营</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top-Center: Extraction ("搜/打/撤") Raid Status Bar */}
      {hud.gameMode === 'extraction' && (
        <div className="pointer-events-none fixed left-1/2 top-4 z-20 flex -translate-x-1/2 items-center border border-emerald-400/25 bg-[#0f141c]/90">
          <div className="px-3.5 py-1.5 text-center border-r border-white/10">
            <div className="text-[10px] font-semibold tracking-wider text-emerald-400">搜打撤倒计时</div>
            <div
              className={`font-mono-num text-lg font-bold leading-tight ${
                hud.raidTimeLeft <= 30 ? 'text-red-400' : 'text-white'
              }`}
            >
              {raidClock}
            </div>
          </div>

          <div className="px-3.5 py-1.5 text-center border-r border-white/10">
            <div className="text-[10px] font-semibold tracking-wider text-indigo-300">
              {hud.inStorm ? '风暴警告' : '安全区半径'}
            </div>
            <div
              className={`font-mono-num text-lg font-bold leading-tight ${
                hud.inStorm ? 'text-indigo-300' : 'text-slate-100'
              }`}
            >
              {Math.round(hud.stormRadius)}m
            </div>
          </div>

          <div className="px-3.5 py-1.5 text-center border-r border-white/10">
            <div className="text-[10px] font-semibold tracking-wider text-amber-400">
              背包 ({hud.backpackItems.length} 件)
            </div>
            <div className="font-mono-num text-lg font-bold leading-tight text-amber-300">
              {hud.backpackValue}
            </div>
          </div>

          <div className="px-3.5 py-1.5 text-center">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">仓库资产</div>
            <div className="font-mono-num text-lg font-bold leading-tight text-emerald-300">
              {hud.stashTotal}
            </div>
          </div>
        </div>
      )}

      {/* Extraction Storm Zone Alert */}
      {hud.gameMode === 'extraction' && hud.inStorm && hud.alive && !hud.extractionSummary && (
        <div className="pointer-events-none fixed left-1/2 top-20 z-25 -translate-x-1/2 border border-indigo-400/60 bg-[#151329]/92 px-4 py-1 text-xs font-semibold text-indigo-200">
          处于风暴毒圈外 · 生命持续流失 · 请向地图中心安全区移动
        </div>
      )}

      {/* TDM Round Victory Banner */}
      {hud.teamWinner && (
        <div
          className={`pointer-events-none fixed left-1/2 top-[24%] z-30 -translate-x-1/2 border bg-[#0d1118]/94 px-10 py-5 text-center ${
            hud.teamWinner === 'CT' ? 'border-sky-400/60' : 'border-amber-400/60'
          }`}
        >
          <div
            className={`font-display text-2xl font-bold tracking-wide ${
              hud.teamWinner === 'CT' ? 'text-sky-400' : 'text-amber-400'
            }`}
          >
            {hud.teamWinner === 'CT' ? 'CT 反恐精英获胜' : 'T 战术突击获胜'}
          </div>
          <div className="mt-1.5 font-mono-num text-lg font-bold text-white">
            CT {hud.ctScore} : {hud.tScore} T
          </div>
          <div className="mt-1 text-xs text-slate-400">5 秒后自动开启新回合</div>
        </div>
      )}

      {/* Killstreak / Headshot callout banner */}
      {hud.streakBanner && hud.alive && !hud.teamWinner && (
        <div
          className={`pointer-events-none fixed left-1/2 z-25 -translate-x-1/2 border border-amber-500/45 bg-[#0d1118]/90 px-5 py-2 text-center ${
            hud.gameMode === 'tdm' || hud.gameMode === 'extraction' ? 'top-24' : 'top-20'
          }`}
        >
          <div className="font-display text-sm font-bold tracking-wider text-amber-400">
            {hud.streakBanner}
          </div>
        </div>
      )}

      {/* Top-Left: Rotating Tactical Radar + Quiet Match Telemetry */}
      <div className="pointer-events-none fixed left-5 top-4 z-20 flex flex-col gap-2">
        <TacticalRadar hud={hud} />
        <div className="flex items-center gap-2 bg-[#0d1118]/82 px-3 py-1.5 text-xs text-slate-300 border border-white/10">
          <span className="font-mono-num text-amber-400 font-semibold">{hud.fps} FPS</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span
            className={
              hud.gameMode === 'extraction'
                ? 'font-semibold text-emerald-400'
                : hud.gameMode === 'ffa'
                  ? 'font-semibold text-slate-200'
                  : hud.playerTeam === 'CT'
                    ? 'font-semibold text-sky-400'
                    : 'font-semibold text-amber-400'
            }
          >
            {hud.gameMode === 'extraction' ? '搜打撤' : hud.gameMode === 'ffa' ? '混战' : hud.playerTeam}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num text-slate-300">
            {hud.connected ? `${hud.pingMs} ms` : '离线练习'}
          </span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="font-mono-num">{hud.roomPlayerCount} 玩家</span>
          {hud.botCount > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono-num">{hud.botCount} AI</span>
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

      {/* Extraction Hold Progress Bar */}
      {hud.gameMode === 'extraction' && hud.extractProgress > 0 && hud.alive && !hud.extractionSummary && (
        <div className="pointer-events-none fixed bottom-40 left-1/2 z-25 w-[300px] -translate-x-1/2 border border-emerald-400/60 bg-[#0d1714]/92 px-4 py-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
            <span>正在撤离 · {hud.extractZoneName ?? '撤离点'}</span>
            <span className="font-mono-num">
              {Math.max(0.1, (1 - hud.extractProgress) * 5).toFixed(1)}s
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full bg-emerald-950 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-[width] duration-75"
              style={{ width: `${Math.min(100, Math.round(hud.extractProgress * 100))}%` }}
            />
          </div>
        </div>
      )}

      {/* Nearby Loot Chest Interaction Prompt */}
      {hud.gameMode === 'extraction' &&
        hud.nearbyLootLabel &&
        hud.alive &&
        !hud.buyMenuOpen &&
        !hud.extractionSummary && (
          <button
            type="button"
            onClick={onInteractLoot}
            className={`pointer-events-auto fixed bottom-32 left-1/2 z-25 -translate-x-1/2 border px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap bg-[#10151e]/92 transition-colors ${
              hud.nearbyLootTier === 3
                ? 'border-amber-400 text-amber-300 hover:bg-amber-500/20'
                : hud.nearbyLootTier === 2
                  ? 'border-sky-400 text-sky-200 hover:bg-sky-500/20'
                  : 'border-emerald-400 text-emerald-200 hover:bg-emerald-500/20'
            }`}
          >
            [E] 搜索 {hud.nearbyLootLabel}
          </button>
        )}

      {/* Center-Bottom: Grenade throw hint or buy toast */}
      {!hud.buyMenuOpen && !hud.extractionSummary && (hud.buyMessage || hud.activeSlot === 4) && hud.alive && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-20 -translate-x-1/2 border border-white/12 bg-[#0d1118]/90 px-4 py-1.5 text-xs text-slate-200 whitespace-nowrap">
          {hud.buyMessage
            ? hud.buyMessage
            : hud.grenadeCharging === 'high'
              ? `松开左键高抛 ${GRENADES[hud.activeGrenade].name}（抛物线已锁定）`
              : hud.grenadeCharging === 'low'
                ? `松开右键低抛 ${GRENADES[hud.activeGrenade].name}（近距抛物线）`
                : `按住左键高抛 / 按住右键低抛 · ${GRENADES[hud.activeGrenade].name}`}
        </div>
      )}

      {/* Bottom-Left: Health, Armor & Economy Score */}
      <div className="pointer-events-none fixed bottom-6 left-6 z-20 flex items-end gap-5 bg-[#0d1118]/85 px-5 py-3 border border-white/10">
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
          <span className="text-xs text-slate-400">
            {hud.hasHelmet ? '护甲+盔' : '护甲'}
          </span>
        </div>

        <div className="h-7 w-px bg-white/10" aria-hidden="true" />

        <div className="flex items-baseline gap-1.5">
          <span
            className={`font-mono-num text-2xl font-bold leading-none ${
              hud.score <= 0 ? 'text-red-400' : 'text-amber-400'
            }`}
          >
            {hud.score}
          </span>
          <span className="text-xs text-slate-400">积分</span>
        </div>

        {hud.crouching && (
          <>
            <div className="h-7 w-px bg-white/10" aria-hidden="true" />
            <span className="self-center text-xs font-semibold text-amber-300">下蹲中</span>
          </>
        )}
      </div>

      {/* Bottom-Right: Loadout Bar, Grenade Belt, Buy Shortcut & Ammo */}
      <div className="fixed bottom-6 right-6 z-20 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          {/* Quick B-key Buy Menu Trigger */}
          <button
            type="button"
            onClick={onToggleBuyMenu}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.score > 0
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                : 'border-white/10 bg-[#0d1118]/82 text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShoppingBagIcon className="h-3.5 w-3.5" />
            [B] 商店
          </button>

          {/* 4-Slot Weapon Bar */}
          <div className="flex items-center gap-1 bg-[#0d1118]/82 p-1 border border-white/10">
            <button
              type="button"
              onClick={() => onSelectSlot(1)}
              disabled={!hud.primaryWeapon}
              className={`px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                hud.activeSlot === 1
                  ? 'bg-amber-500 text-slate-950 font-semibold cursor-pointer'
                  : hud.primaryWeapon
                    ? 'text-slate-300 hover:text-white cursor-pointer'
                    : 'text-slate-600 cursor-not-allowed'
              }`}
            >
              1. {hud.primaryWeapon ? WEAPONS[hud.primaryWeapon].shortName : '无主枪'}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(2)}
              className={`px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 2
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              2. {WEAPONS[hud.secondaryWeapon].shortName}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(3)}
              className={`px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 3
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              3. 刺刀
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(4)}
              disabled={totalGrenades === 0}
              className={`px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                hud.activeSlot === 4
                  ? 'bg-amber-500 text-slate-950 font-semibold cursor-pointer'
                  : totalGrenades > 0
                    ? 'text-slate-300 hover:text-white cursor-pointer'
                    : 'text-slate-600 cursor-not-allowed'
              }`}
            >
              4. 投掷 ({totalGrenades})
            </button>
          </div>
        </div>

        {/* Grenade Belt mini readout */}
        {totalGrenades > 0 && (
          <div className="pointer-events-auto flex items-center gap-2 bg-[#0d1118]/80 px-3 py-1 text-xs border border-white/10">
            {(
              [
                { type: 'smoke', key: '5', label: '烟', color: 'text-emerald-400', Icon: CloudIcon },
                { type: 'flash', key: '6', label: '闪', color: 'text-sky-300', Icon: ZapIcon },
                { type: 'molotov', key: '7', label: '火', color: 'text-orange-400', Icon: FlameIcon },
              ] as const
            ).map(({ type, key, label, color, Icon }) => {
              const count = hud.grenades[type];
              const selected = hud.activeSlot === 4 && hud.activeGrenade === type;
              return (
                <button
                  key={type}
                  type="button"
                  disabled={count === 0}
                  onClick={() => onSelectSlot(4, type)}
                  className={`inline-flex items-center gap-1 font-mono-num transition-colors ${
                    selected
                      ? 'text-amber-300 font-bold cursor-pointer'
                      : count > 0
                        ? 'text-slate-300 hover:text-white cursor-pointer'
                        : 'text-slate-600 cursor-not-allowed'
                  }`}
                >
                  <Icon className={`h-3 w-3 ${count > 0 ? color : 'text-slate-600'}`} />
                  [{key}]{label}×{count}
                </button>
              );
            })}
          </div>
        )}

        {/* Active Weapon / Grenade Readout */}
        <div className="pointer-events-none flex items-baseline gap-4 bg-[#0d1118]/85 px-5 py-3 border border-white/10">
          {hud.activeSlot === 4 ? (
            <>
              <div className="text-right">
                <div className="font-display text-sm font-semibold text-amber-400">
                  {GRENADES[hud.activeGrenade].name}
                </div>
                <div className="text-xs text-slate-400">左键高抛 · 右键低抛</div>
              </div>
              <div className="h-7 w-px bg-white/10" aria-hidden="true" />
              <span className="font-mono-num text-4xl font-bold leading-none text-white">
                {hud.grenades[hud.activeGrenade]}
              </span>
            </>
          ) : activeWeapon ? (
            <>
              <div className="text-right">
                <div className="font-display text-sm font-semibold text-amber-400">
                  {hud.reloading ? '正在换弹...' : activeWeapon.name}
                </div>
                <div className="text-xs text-slate-400">
                  {activeWeapon.canScope ? '右键双倍开镜 · F 检视' : activeWeapon.subtitle}
                </div>
              </div>
              <div className="h-7 w-px bg-white/10" aria-hidden="true" />
              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-mono-num text-4xl font-bold leading-none ${
                    isLowAmmo ? 'text-red-400' : 'text-white'
                  }`}
                >
                  {activeWeapon.kind === 'knife' ? '∞' : hud.ammo}
                </span>
                {activeWeapon.kind !== 'knife' && (
                  <span className="font-mono-num text-lg text-slate-400">/ {hud.reserve}</span>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>

      {/* Discreet bottom-center helper when running in drag-look fallback */}
      {hud.dragLookFallback && !hud.buyMenuOpen && (
        <div className="pointer-events-auto fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 bg-[#0d1118]/90 px-4 py-2 text-xs text-slate-300 border border-white/12">
          <span className="whitespace-nowrap">左键射击 · 拖拽或 Q/E 转向 · B 商店</span>
          {activeWeapon?.canScope && (
            <button
              type="button"
              onClick={onCycleScope}
              className="bg-sky-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              开镜 (V)
            </button>
          )}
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
      {!hud.alive && !hud.extractionSummary && (
        <div className="pointer-events-none fixed left-1/2 top-[38%] z-30 -translate-x-1/2 -translate-y-1/2 bg-[#0d1118]/92 px-10 py-6 text-center border border-red-500/40">
          <h2 className="font-display text-2xl font-bold tracking-wide text-red-400">你已被击倒</h2>
          <p className="mt-1.5 text-xs text-slate-400">
            {hud.gameMode === 'extraction'
              ? `未撤离背包战利品已遗失 · 仓库资产 (${hud.stashTotal}) 保留`
              : `扣除 ${ECONOMY.DEATH_PENALTY} 积分 · 复活后将重置为初始手枪 USP-S`}
          </p>
          <p className="mt-2 font-mono-num text-sm text-slate-200">
            将在 {hud.respawnSeconds} 秒后重新部署...
          </p>
        </div>
      )}

      {/* Extraction Success Summary Modal */}
      {hud.extractionSummary && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#090d12]/78 p-4">
          <div className="w-full max-w-[460px] border border-emerald-400/50 border-t-2 border-t-emerald-400 bg-[#10161e] p-6 shadow-2xl">
            <div className="text-xs font-semibold tracking-wider text-emerald-400">
              EXTRACTION COMPLETE · {MAPS[hud.mapId].name}
            </div>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              成功撤离 · 战利品已入库
            </h2>

            <div className="mt-4 grid grid-cols-3 gap-2 border-y border-white/10 py-3 text-center">
              <div>
                <div className="text-[11px] text-slate-400">带出物资</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-amber-300">
                  +{hud.extractionSummary.lootValue}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">战斗赏金</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-sky-300">
                  +{hud.extractionSummary.killBonus}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">累计仓库</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-emerald-400">
                  {hud.extractionSummary.stashTotal}
                </div>
              </div>
            </div>

            {hud.extractionSummary.items.length > 0 ? (
              <div className="mt-3 max-h-40 overflow-y-auto space-y-1 pr-1">
                {hud.extractionSummary.items.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between border border-white/8 bg-[#0a0f16] px-3 py-1.5 text-xs"
                  >
                    <span
                      className={
                        item.tier === 3
                          ? 'font-semibold text-amber-300'
                          : item.tier === 2
                            ? 'font-medium text-sky-300'
                            : 'text-slate-200'
                      }
                    >
                      {item.name}
                    </span>
                    <span className="font-mono-num text-emerald-300">+{item.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 border border-white/8 bg-[#0a0f16] px-3 py-3 text-center text-xs text-slate-400">
                空手安全撤离 · 下局可优先搜索金色飞行石秘宝盒
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestartExtraction}
                className="bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                再次部署搜打撤
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="border border-white/15 bg-[#18202c] px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-[#222c3d] transition-colors cursor-pointer"
              >
                返回大厅
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hold-TAB Scoreboard */}
      {showScoreboard && !hud.buyMenuOpen && !hud.extractionSummary && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-30 w-[min(680px,92vw)] -translate-x-1/2 -translate-y-1/2 bg-[#0d1118]/94 p-6 border border-white/15">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-white/10 pb-3">
            <h3 className="font-display text-lg font-bold text-white">
              {hud.gameMode === 'extraction'
                ? '搜打撤行动榜'
                : hud.gameMode === 'tdm'
                  ? '团队竞技排行'
                  : '个人混战排行'}{' '}
              · {hud.roomId} · {MAPS[hud.mapId].name}
            </h3>
            <div className="flex items-center gap-3 text-xs font-mono-num">
              {hud.gameMode === 'tdm' && (
                <span className="font-bold">
                  <span className="text-sky-400">CT {hud.ctScore}</span>
                  <span className="mx-1.5 text-slate-500">:</span>
                  <span className="text-amber-400">{hud.tScore} T</span>
                </span>
              )}
              <span className="text-slate-400">{hud.scoreboard.length} 名参战单位</span>
            </div>
          </div>

          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/10 text-xs text-slate-400">
                <th className="py-2 font-medium">玩家名称</th>
                <th className="py-2 font-medium">阵营</th>
                <th className="py-2 font-medium">状态</th>
                <th className="py-2 text-right font-medium">积分</th>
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
                          ? 'text-sky-400 font-semibold'
                          : row.team === 'T'
                            ? 'text-amber-400 font-semibold'
                            : 'text-rose-400'
                      }
                    >
                      {row.isBot ? `AI · ${row.team}` : row.team}
                    </span>
                  </td>
                  <td className="py-2.5 text-xs text-slate-400">
                    {row.alive ? '作战中' : '阵亡'}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono-num font-bold ${
                      row.score <= 0 ? 'text-red-400' : 'text-amber-400'
                    }`}
                  >
                    {row.score}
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
