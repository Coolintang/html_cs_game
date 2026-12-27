import { useEffect, useMemo, useRef, useState } from 'react';
import {
  UnifiedMobileControls,
  useGlobalTouchMode,
  type MobileControlProfile,
} from '../../platform/mobile';
import { MAP_HALF_SIZE } from './tankMap';
import { SaltlineTankEngine, type TankHudSnapshot } from './TankEngine';

interface SaltlineTankGameProps {
  onExitToPlatform: () => void;
}

const BEST_SCORE_KEY = 'saltline_tank_best_score_v1';

function loadBestScore(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(BEST_SCORE_KEY);
    return raw ? Math.max(0, parseInt(raw, 10) || 0) : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

export function SaltlineTankGame({ onExitToPlatform }: SaltlineTankGameProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SaltlineTankEngine | null>(null);
  const [hud, setHud] = useState<TankHudSnapshot | null>(null);
  const { touchControlsActive } = useGlobalTouchMode();
  const [dockOpen, setDockOpen] = useState(() => !touchControlsActive);
  const [bestScore, setBestScore] = useState<number>(() => loadBestScore());

  useEffect(() => {
    if (touchControlsActive) {
      setDockOpen(false);
    }
  }, [touchControlsActive]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new SaltlineTankEngine(el, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Track best score in localStorage
  useEffect(() => {
    if (hud && hud.score > bestScore) {
      setBestScore(hud.score);
      saveBestScore(hud.score);
    }
  }, [hud?.score, bestScore]);

  // H key collapses/expands bottom control dock for unobstructed cinema view
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH' && !e.repeat) {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hpPct = hud ? Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100)) : 100;
  const isFirstPerson = hud?.cameraMode === 'first';

  // Helper to map world [-MAP_HALF_SIZE, +MAP_HALF_SIZE] to minimap [0..136]
  const mapToRadar = (val: number) => ((val + MAP_HALF_SIZE) / (MAP_HALF_SIZE * 2)) * 136;

  const mobileProfile = useMemo<MobileControlProfile>(
    () => ({
      gameId: 'saltline-tank',
      title: '盐线坦克战',
      preferLandscape: true,
      showLookSurface: true,
      lookSurfaceStartPct: 40,
      onLook: (dx, dy) => engineRef.current?.addTouchLook(dx, dy),
      onReleaseAll: () => engineRef.current?.resetTouchInputs(),
      joysticks: [
        {
          id: 'drive',
          label: '驾驶',
          defaultLandscape: { xPct: 14, yPct: 72, scale: 1 },
          defaultPortrait: { xPct: 21, yPct: 82, scale: 0.95 },
          onChange: (x, y) => engineRef.current?.setTouchDrive(x, y),
        },
      ],
      actions: [
        {
          id: 'fire',
          label: '开炮',
          subLabel: hud?.chamberReady
            ? '就绪'
            : hud
              ? `${Math.round(hud.reloadProgress * 100)}%`
              : undefined,
          kind: 'hold',
          variant: 'danger',
          size: 'hero',
          dragToAim: true,
          chargeRatio: hud?.reloadProgress ?? 1,
          defaultLandscape: { xPct: 88, yPct: 70, scale: 1 },
          defaultPortrait: { xPct: 82, yPct: 81, scale: 0.96 },
          onPress: () => engineRef.current?.triggerFire(),
        },
        {
          id: 'camera',
          label: isFirstPerson ? '车长视' : '炮手镜',
          kind: 'tap',
          variant: 'primary',
          size: 'lg',
          active: isFirstPerson,
          defaultLandscape: { xPct: 76, yPct: 76, scale: 0.95 },
          defaultPortrait: { xPct: 63, yPct: 84, scale: 0.9 },
          onTap: () => engineRef.current?.toggleCameraMode(),
        },
        {
          id: 'zoom',
          label: `${hud?.firstPersonZoom ?? 2}×倍率`,
          kind: 'tap',
          variant: 'primary',
          size: 'sm',
          visible: isFirstPerson,
          defaultLandscape: { xPct: 76, yPct: 58, scale: 0.95 },
          defaultPortrait: { xPct: 84, yPct: 65, scale: 0.9 },
          onTap: () => engineRef.current?.toggleFirstPersonZoom(),
        },
        {
          id: 'ammo',
          label: hud?.ammoType === 'APFSDS' ? '穿甲弹' : '高爆弹',
          subLabel: '切换',
          kind: 'tap',
          variant: 'amber',
          size: 'md',
          defaultLandscape: { xPct: 89, yPct: 48, scale: 0.94 },
          defaultPortrait: { xPct: 64, yPct: 70, scale: 0.9 },
          onTap: () =>
            engineRef.current?.selectAmmo(hud?.ammoType === 'APFSDS' ? 'HE' : 'APFSDS'),
        },
        {
          id: 'smoke',
          label: '烟幕',
          subLabel: hud && hud.smokeCooldownSec > 0 ? `${hud.smokeCooldownSec}s` : undefined,
          kind: 'tap',
          variant: 'accent',
          size: 'md',
          disabled: Boolean(hud && hud.smokeCooldownSec > 0),
          defaultLandscape: { xPct: 65, yPct: 78, scale: 0.92 },
          defaultPortrait: { xPct: 44, yPct: 84, scale: 0.88 },
          onTap: () => engineRef.current?.triggerSmokeScreen(),
        },
        {
          id: 'reload',
          label: '装弹',
          kind: 'tap',
          variant: 'neutral',
          size: 'sm',
          defaultLandscape: { xPct: 26, yPct: 82, scale: 0.92 },
          defaultPortrait: { xPct: 44, yPct: 72, scale: 0.86 },
          onTap: () => engineRef.current?.triggerReload(true),
        },
      ],
      utilities: [
        {
          id: 'dock',
          label: dockOpen ? '藏仪表' : '仪表',
          active: dockOpen,
          onClick: () => setDockOpen((v) => !v),
        },
        {
          id: 'mute',
          label: hud?.muted ? '静音' : '音效',
          onClick: () => engineRef.current?.toggleMute(),
        },
      ],
    }),
    [hud, isFirstPerson, dockOpen],
  );

  return (
    <div
      className="touch-game-surface relative w-screen overflow-hidden bg-[#09131c] text-[#f2ebd8] select-none"
      style={{ height: 'var(--app-h, 100dvh)' }}
    >
      {/* Isolated WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* FIRST-PERSON GUNNER OPTICAL SIGHT OVERLAY */}
      {hud && isFirstPerson && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          {/* Dark optical ocular vignette */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, rgba(12,26,20,0) 34%, rgba(6,12,10,0.45) 54%, rgba(4,8,7,0.92) 72%, rgba(2,5,5,0.98) 100%)',
            }}
          />

          {/* Military Ballistic Mil-Dot Reticle SVG */}
          <svg
            viewBox="0 0 420 420"
            className="relative h-[min(78vh,78vw)] w-[min(78vh,78vw)] max-h-[620px] max-w-[620px]"
            aria-hidden="true"
          >
            {/* Outer optical bezel ring */}
            <circle
              cx="210"
              cy="210"
              r="198"
              fill="none"
              stroke="rgba(130, 232, 168, 0.42)"
              strokeWidth="1.5"
            />
            {/* Horizontal stadiametric crosshair */}
            <line x1="28" y1="210" x2="188" y2="210" stroke="rgba(144, 240, 178, 0.78)" strokeWidth="1.2" />
            <line x1="232" y1="210" x2="392" y2="210" stroke="rgba(144, 240, 178, 0.78)" strokeWidth="1.2" />
            {/* Vertical ballistic drop scale */}
            <line x1="210" y1="48" x2="210" y2="190" stroke="rgba(144, 240, 178, 0.52)" strokeWidth="1.1" />
            <line x1="210" y1="226" x2="210" y2="352" stroke="rgba(144, 240, 178, 0.78)" strokeWidth="1.2" />

            {/* Windage mil ticks */}
            {[-90, -60, -30, 30, 60, 90].map((dx) => (
              <line
                key={dx}
                x1={210 + dx}
                y1="205"
                x2={210 + dx}
                y2="215"
                stroke="rgba(144, 240, 178, 0.72)"
                strokeWidth="1.1"
              />
            ))}

            {/* Ballistic range drop chevrons (400m / 800m / 1200m style) */}
            {[242, 268, 298, 330].map((y, idx) => (
              <g key={y} stroke="rgba(144, 240, 178, 0.78)" strokeWidth="1.2" fill="none">
                <line x1={210 - (14 - idx * 2)} y1={y} x2={210 + (14 - idx * 2)} y2={y} />
              </g>
            ))}

            {/* Center illuminated ballistic chevron */}
            <path
              d="M201 217 L210 208 L219 217"
              fill="none"
              stroke={
                hud.aimingAtEnemy
                  ? hud.aimArmorZone === 'front'
                    ? '#ffcf6b'
                    : '#ff6454'
                  : '#8df5b5'
              }
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx="210"
              cy="210"
              r="2.2"
              fill={hud.aimingAtEnemy ? '#ff6454' : '#8df5b5'}
            />

            {/* Stadiametric tank rangefinder arc (bottom-left quadrant) */}
            <path
              d="M92 288 Q128 286 164 258"
              fill="none"
              stroke="rgba(144, 240, 178, 0.45)"
              strokeWidth="1.2"
            />
            <line x1="92" y1="292" x2="164" y2="292" stroke="rgba(144, 240, 178, 0.45)" strokeWidth="1.2" />
          </svg>

          {/* Optical Telemetry Readouts */}
          <div className="absolute top-[16%] left-1/2 -translate-x-1/2 flex items-center gap-4 text-xs font-mono-num text-[#9bf5bc]">
            <span>GUNNER OPTIC · {hud.firstPersonZoom}×</span>
            <span>·</span>
            <span>{hud.ammoType}</span>
            <span>·</span>
            <span>俯仰 {hud.gunPitchDeg >= 0 ? `+${hud.gunPitchDeg}` : hud.gunPitchDeg}°</span>
          </div>

          <div className="absolute bottom-[22%] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 font-mono-num">
            <div className="text-sm font-bold text-[#9bf5bc]">
              LRF {hud.rangeMeters !== null ? `${hud.rangeMeters} m` : '--- m'}
            </div>
            {hud.aimingAtEnemy && (
              <div
                className={`text-xs font-bold ${
                  hud.aimArmorZone === 'front' ? 'text-[#ffcf6b]' : 'text-[#ff7664]'
                }`}
              >
                {hud.aimArmorZone === 'front'
                  ? '锁定目标 · 正面厚甲（注意跳弹）'
                  : hud.aimArmorZone === 'rear'
                    ? '锁定目标 · 尾部薄甲（高额暴击）'
                    : '锁定目标 · 侧翼弱点（高概率击穿）'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* THIRD-PERSON MINIMAL FLOATING BALLISTIC RETICLE */}
      {hud && !isFirstPerson && hud.status === 'playing' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div className="relative flex flex-col items-center -translate-y-4">
            <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r="22"
                fill="none"
                stroke={hud.chamberReady ? 'rgba(131, 235, 193, 0.72)' : 'rgba(255, 207, 107, 0.45)'}
                strokeWidth="1.6"
                strokeDasharray={138.2}
                strokeDashoffset={138.2 * (1 - hud.reloadProgress)}
                transform="rotate(-90 28 28)"
              />
              <line x1="8" y1="28" x2="21" y2="28" stroke="#fff7dd" strokeWidth="1.5" strokeOpacity="0.85" />
              <line x1="35" y1="28" x2="48" y2="28" stroke="#fff7dd" strokeWidth="1.5" strokeOpacity="0.85" />
              <line x1="28" y1="8" x2="28" y2="21" stroke="#fff7dd" strokeWidth="1.5" strokeOpacity="0.85" />
              <circle
                cx="28"
                cy="28"
                r="2.5"
                fill={
                  hud.aimingAtEnemy
                    ? hud.aimArmorZone === 'front'
                      ? '#ffcf6b'
                      : '#ff6454'
                    : '#83ebc1'
                }
              />
            </svg>
            <div className="mt-1 flex items-center gap-2 font-mono-num text-[11px] font-bold text-[#fff7dd] drop-shadow">
              <span>{hud.rangeMeters !== null ? `${hud.rangeMeters}m` : '---'}</span>
              {hud.aimingAtEnemy && (
                <span className={hud.aimArmorZone === 'front' ? 'text-[#ffcf6b]' : 'text-[#ff7664]'}>
                  {hud.aimArmorZone === 'front'
                    ? '正面'
                    : hud.aimArmorZone === 'rear'
                      ? '尾部暴击'
                      : '侧翼击穿'}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOP-LEFT MINIMAL MATCH HEADER (Zero Side-Panel Occlusion) */}
      <div className="pointer-events-auto absolute top-3 left-3 sm:top-4 sm:left-4 z-20 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onExitToPlatform}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[8px] border border-[#f2ebd8]/22 bg-[#09131c]/88 px-3 text-xs font-semibold text-[#e6dec8] hover:border-[#ffcf6b] hover:text-[#ffcf6b] transition-colors cursor-pointer whitespace-nowrap"
        >
          <span aria-hidden="true">←</span>
          <span>返回大厅</span>
        </button>

        {hud && (
          <div className="flex items-center gap-2.5 rounded-[8px] border border-[#f2ebd8]/16 bg-[#09131c]/85 px-3.5 py-2 text-xs">
            <span className="font-serif-display font-black text-[#ffcf6b]">盐线坦克大战</span>
            <span className="text-[#f2ebd8]/25" aria-hidden="true">·</span>
            <span className="font-mono-num text-[#fff7dd]">
              波次 {hud.wave}/{hud.totalWaves}
            </span>
            <span className="text-[#f2ebd8]/25" aria-hidden="true">·</span>
            <span className="font-mono-num text-[#ff9369]">
              敌军 {hud.enemiesRemaining}
            </span>
            <span className="hidden sm:inline text-[#f2ebd8]/25" aria-hidden="true">·</span>
            <span className="hidden sm:inline font-mono-num text-[#83ebc1]">
              击毁 {hud.kills} · 得分 {hud.score}
            </span>
          </div>
        )}
      </div>

      {/* TOP-RIGHT COMPACT TACTICAL 3-LANE MINIMAP */}
      {hud && (
        <div className="pointer-events-none absolute top-3 right-3 sm:top-4 sm:right-4 z-20 flex flex-col items-end gap-2">
          <div className="rounded-[10px] border border-[#f2ebd8]/20 bg-[#09131c]/88 p-2">
            <div className="mb-1 flex items-center justify-between text-[10px] text-[#9cb1bf] px-0.5">
              <span>西镇 · 中脊 · 东谷</span>
              <span className="font-mono-num text-[#ffcf6b]">N↑</span>
            </div>
            <svg width="136" height="136" viewBox="0 0 136 136" className="block rounded-[6px] bg-[#13221b]">
              {/* Terrain map features */}
              {hud.minimapRects.map((r, i) => {
                const rx = mapToRadar(r.x - r.w / 2);
                const rz = mapToRadar(r.z - r.d / 2);
                const rw = Math.max(2, (r.w / (MAP_HALF_SIZE * 2)) * 136);
                const rd = Math.max(2, (r.d / (MAP_HALF_SIZE * 2)) * 136);
                const fill =
                  r.kind === 'water'
                    ? 'rgba(66, 138, 168, 0.45)'
                    : r.kind === 'ridge'
                      ? 'rgba(176, 164, 118, 0.25)'
                      : r.kind === 'building'
                        ? '#7c766c'
                        : r.kind === 'bunker'
                          ? '#9aa2a4'
                          : '#585c54';
                return <rect key={i} x={rx} y={rz} width={rw} height={rd} fill={fill} rx={1} />;
              })}

              {/* Enemy tank markers */}
              {hud.enemies.map((e) => (
                <circle
                  key={e.id}
                  cx={mapToRadar(e.x)}
                  cy={mapToRadar(e.z)}
                  r={e.isBoss ? 4.4 : 3.1}
                  fill={e.isBoss ? '#ffcf6b' : '#ff5a46'}
                  stroke="#09131c"
                  strokeWidth="1"
                />
              ))}

              {/* Player tank position + turret sight sector */}
              {(() => {
                const px = mapToRadar(hud.playerX);
                const pz = mapToRadar(hud.playerZ);
                const angleRad = hud.turretWorldYaw;
                const fx = -Math.sin(angleRad);
                const fz = -Math.cos(angleRad);
                const spread = 0.32;
                const lx = -Math.sin(angleRad + spread) * 26;
                const lz = -Math.cos(angleRad + spread) * 26;
                const rx = -Math.sin(angleRad - spread) * 26;
                const rz = -Math.cos(angleRad - spread) * 26;
                return (
                  <g>
                    <polygon
                      points={`${px},${pz} ${px + lx},${pz + lz} ${px + rx},${pz + rz}`}
                      fill="rgba(131, 235, 193, 0.24)"
                    />
                    <line
                      x1={px}
                      y1={pz}
                      x2={px + fx * 12}
                      y2={pz + fz * 12}
                      stroke="#83ebc1"
                      strokeWidth="1.5"
                    />
                    <circle cx={px} cy={pz} r="3.8" fill="#83ebc1" stroke="#09131c" strokeWidth="1.2" />
                  </g>
                );
              })()}
            </svg>
          </div>
        </div>
      )}

      {/* COMBAT CALLOUT TOASTS (Top-Center below header, non-blocking) */}
      {hud && hud.callouts.length > 0 && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 w-[min(92vw,480px)]">
          {hud.callouts.map((c) => (
            <div
              key={c.id}
              className={`rounded-[7px] border px-3 py-1.5 text-xs font-semibold text-center ${
                c.tone === 'kill'
                  ? 'border-[#ffcf6b]/60 bg-[#241c0d]/92 text-[#ffe394]'
                  : c.tone === 'crit'
                    ? 'border-[#ff7654]/60 bg-[#26120e]/92 text-[#ffb39e]'
                    : c.tone === 'ricochet'
                      ? 'border-[#64c2ef]/60 bg-[#0d202b]/92 text-[#bce8ff]'
                      : c.tone === 'warn'
                        ? 'border-[#e85444]/65 bg-[#291010]/92 text-[#ffb5ad]'
                        : 'border-[#f2ebd8]/18 bg-[#09131c]/88 text-[#e6dec8]'
              }`}
            >
              {c.text}
            </div>
          ))}
        </div>
      )}

      {/* UNIFIED PLATFORM MOBILE TOUCH CONTROLS */}
      <UnifiedMobileControls
        profile={mobileProfile}
        enabled={Boolean(hud && hud.status === 'playing')}
      />

      {/* COLLAPSIBLE UNIFIED BOTTOM CONTROL DOCK (Zero Viewport Occlusion) */}
      {hud && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center w-[min(940px,95vw)]">
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="mb-1 rounded-t-[7px] border border-b-0 border-[#f2ebd8]/18 bg-[#09131c]/90 px-3 py-0.5 text-[11px] font-semibold text-[#b5c7d3] hover:text-[#ffcf6b] cursor-pointer whitespace-nowrap"
          >
            {dockOpen ? '▾ 收起仪表 (H)' : '▴ 展开仪表 (H)'}
          </button>

          {dockOpen && (
            <div className="w-full rounded-[12px] border border-[#f2ebd8]/18 bg-[#09131c]/90 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
              {/* Hull & Turret Schematic + Armor HP + Speed */}
              <div className="flex items-center gap-3">
                {/* Live Hull vs Turret Orientation SVG (World of Tanks style!) */}
                <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0">
                  <circle cx="22" cy="22" r="20" fill="#0f1d2a" stroke="rgba(242,235,216,0.18)" strokeWidth="1" />
                  {/* Hull silhouette */}
                  <g transform={`rotate(${hud.hullYawDeg} 22 22)`}>
                    <rect x="15" y="10" width="14" height="24" rx="2" fill="#4a5943" stroke="#9db591" strokeWidth="1.2" />
                    <line x1="17" y1="11" x2="27" y2="11" stroke="#ffcf6b" strokeWidth="2" />
                  </g>
                  {/* Independent Turret & Gun Barrel */}
                  <g transform={`rotate(${hud.hullYawDeg + hud.turretRelDeg} 22 22)`}>
                    <line x1="22" y1="22" x2="22" y2="4" stroke="#83ebc1" strokeWidth="2.2" strokeLinecap="round" />
                    <polygon points="22,14 27,21 25,27 19,27 17,21" fill="#83ebc1" fillOpacity="0.85" />
                  </g>
                </svg>

                <div className="min-w-[138px]">
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className="font-bold text-[#fff7dd]">
                      HP {hud.hp}/{hud.maxHp}
                    </span>
                    <span className="text-[#83ebc1]">{hud.speedKmh} km/h</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#162736]">
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${hpPct}%`,
                        backgroundColor: hpPct > 45 ? '#7ae8bd' : hpPct > 22 ? '#ffcf6b' : '#ef5a48',
                      }}
                    />
                  </div>
                  <div className="mt-1 text-[10px] font-mono-num text-[#9cb1bf]">
                    炮塔 {hud.turretRelDeg >= 0 ? `+${hud.turretRelDeg}` : hud.turretRelDeg}° · 俯仰{' '}
                    {hud.gunPitchDeg >= 0 ? `+${hud.gunPitchDeg}` : hud.gunPitchDeg}°
                  </div>
                </div>
              </div>

              {/* Ammo, Reload & Camera Action Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Reload Status & Manual R Button */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerReload(true)}
                  className="min-h-[38px] min-w-[106px] rounded-[8px] border border-[#f2ebd8]/20 bg-[#0f1d2a] px-2.5 py-1 text-left cursor-pointer hover:border-[#ffcf6b]/60"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono-num">
                    <span className={hud.chamberReady ? 'font-bold text-[#83ebc1]' : 'font-bold text-[#ffcf6b]'}>
                      {hud.chamberReady ? '主炮就绪' : `装弹 ${Math.round(hud.reloadProgress * 100)}%`}
                    </span>
                    <span className="text-[#9cb1bf]">R</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#1a2c3b]">
                    <div
                      className="h-full"
                      style={{
                        width: `${Math.round(hud.reloadProgress * 100)}%`,
                        backgroundColor: hud.chamberReady ? '#83ebc1' : '#ffcf6b',
                      }}
                    />
                  </div>
                </button>

                {/* Ammo Type Switcher (1 APFSDS / 2 HE) */}
                <div className="flex items-center rounded-[8px] border border-[#f2ebd8]/18 bg-[#0f1d2a] p-0.5">
                  <button
                    type="button"
                    onClick={() => engineRef.current?.selectAmmo('APFSDS')}
                    className={`min-h-[34px] rounded-[6px] px-2.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      hud.ammoType === 'APFSDS'
                        ? 'bg-[#ffcf6b] text-[#162830]'
                        : 'text-[#b5c7d3] hover:text-[#fff7dd]'
                    }`}
                  >
                    1 穿甲弹
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.selectAmmo('HE')}
                    className={`min-h-[34px] rounded-[6px] px-2.5 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      hud.ammoType === 'HE'
                        ? 'bg-[#e88446] text-[#16100b]'
                        : 'text-[#b5c7d3] hover:text-[#fff7dd]'
                    }`}
                  >
                    2 高爆弹
                  </button>
                </div>

                {/* Camera 1st / 3rd Person Switch */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleCameraMode()}
                  className={`min-h-[38px] rounded-[8px] border px-3 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isFirstPerson
                      ? 'border-[#83ebc1] bg-[#102c2c] text-[#9cf5d2]'
                      : 'border-[#f2ebd8]/22 bg-[#132433] text-[#fff7dd] hover:border-[#ffcf6b]'
                  }`}
                >
                  {isFirstPerson ? '第一视角 (V)' : '第三视角 (V)'}
                </button>

                {/* Smoke Screen Button */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.triggerSmokeScreen()}
                  disabled={hud.smokeCooldownSec > 0}
                  className="min-h-[38px] rounded-[8px] border border-[#f2ebd8]/18 bg-[#0f1d2a] px-2.5 text-xs font-semibold text-[#dce6ec] hover:border-[#64c2ef] disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  {hud.smokeCooldownSec > 0 ? `烟幕 ${hud.smokeCooldownSec}s` : '烟幕 (X)'}
                </button>

                {/* Audio Mute */}
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  className="min-h-[38px] rounded-[8px] border border-[#f2ebd8]/18 bg-[#0f1d2a] px-2.5 text-xs font-semibold text-[#b5c7d3] hover:text-[#fff7dd] cursor-pointer whitespace-nowrap"
                >
                  {hud.muted ? '静音' : '音效开'}
                </button>
              </div>

              {/* Clean Single-Line Keybind Legend (Desktop) */}
              <div className="hidden xl:flex items-center gap-2 text-[11px] text-[#9cb1bf] whitespace-nowrap">
                <span>WASD 驾驶</span>
                <span>·</span>
                <span>QE 转炮塔</span>
                <span>·</span>
                <span>↑↓ 俯仰</span>
                <span>·</span>
                <span>Space/左键 开炮</span>
                <span>·</span>
                <span>R 装弹</span>
                <span>·</span>
                <span>V/右键 切视角</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VICTORY / DEFEAT BATTLE REPORT OVERLAY */}
      {hud && hud.status !== 'playing' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#060d14]/78 p-4">
          <div className="w-full max-w-md rounded-[14px] border border-[#f2ebd8]/20 bg-[#0f1d2a] p-6 text-center">
            <div className="text-xs font-semibold tracking-wider text-[#ffcf6b]">
              SALTLINE TANK BATTLE · 战果结算
            </div>
            <h2 className="font-serif-display mt-2 text-3xl font-black text-[#fff7dd]">
              {hud.status === 'victory' ? '装甲防线大捷' : '我方战车被击毁'}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#b5c7d3]">
              {hud.status === 'victory'
                ? '你已成功击退全部 3 波敌方主战坦克集群，守住了盐线三线高地！'
                : '敌方穿甲火力击穿了主装甲。利用中路山脊卖头、侧翼包抄或烟幕弹可以扭转战局。'}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#f2ebd8]/12 py-4 font-mono-num">
              <div>
                <div className="text-[11px] text-[#9cb1bf]">击毁敌坦</div>
                <div className="mt-1 text-xl font-bold text-[#ffcf6b]">{hud.kills}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9cb1bf]">装甲跳弹</div>
                <div className="mt-1 text-xl font-bold text-[#64c2ef]">{hud.ricochets}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#9cb1bf]">本局得分</div>
                <div className="mt-1 text-xl font-bold text-[#83ebc1]">{hud.score}</div>
              </div>
            </div>

            <div className="mt-2.5 text-xs font-mono-num text-[#9cb1bf]">
              历史最高分：{bestScore}
            </div>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.restartMatch()}
                className="min-h-[44px] rounded-[9px] border-b-2 border-[#b87d36] bg-[#ffcf6b] px-5 text-sm font-extrabold text-[#162830] hover:bg-[#ffe093] cursor-pointer whitespace-nowrap"
              >
                重新部署
              </button>
              <button
                type="button"
                onClick={onExitToPlatform}
                className="min-h-[44px] rounded-[9px] border border-[#f2ebd8]/22 bg-[#162939] px-5 text-sm font-semibold text-[#dce6ec] hover:border-[#f2ebd8]/45 cursor-pointer whitespace-nowrap"
              >
                返回平台大厅
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
