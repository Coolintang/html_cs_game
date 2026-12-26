// SKYPORT08
import {field,callout} from '../game/SkyportMaps.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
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
  SQUAD_META,
  WEAPONS,
  type GrenadeType,
  type HudSnapshot,
  type WeaponSlot,
} from '../game/types';
import { formatKeyCode } from '../game/keybindings';

interface GameHudProps {
  hud: HudSnapshot;
  showScoreboard: boolean;
  fullMapOpen: boolean;
  onToggleFullMap: (next?: boolean) => void;
  onCloseScoreboard: () => void;
  onSelectSlot: (slot: WeaponSlot, grenade?: GrenadeType) => void;
  onToggleBuyMenu: () => void;
  onCycleScope: () => void;
  onInteractLoot: () => void;
  onRestartExtraction: () => void;
  onRequestPointerLock: () => void;
  onReturnToLobby: () => void;
  onOpenKeybinds: () => void;
  onOpenGraphics?: () => void;
  editingMobileLayout?: boolean;
  compactIosHud?: boolean;
}

function TacticalRadar({
  hud,
  externalOpen,
  onToggleExternal,
  compactHud = false,
}: {
  hud: HudSnapshot;
  externalOpen: boolean;
  onToggleExternal: (next?: boolean) => void;
  compactHud?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const displaySize = 156;
  const dpr = 2;
  const pxSize = displaySize * dpr; // 312x312 crisp HiDPI backing buffer
  const half = pxSize / 2;
  const worldToPx = 3.2; // pixels per world meter on the 312px canvas
  const layout08=field(hud.mapId);
  const chartSize = 560; // static pre-baked world chart (covers [-56..56]m)
  const chartHalf = chartSize / 2;

  // Pre-bake Windpost-style painted terrain, village avenues, color-coded architecture, and perimeter trees
  const bakedChart = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = chartSize;
    c.height = chartSize;
    const g = c.getContext('2d');
    if (!g) return null;

    // 1. Rich Windpost emerald-teal meadow base (or dark rainy port tarmac for berth4)
    g.fillStyle =
      hud.mapId === 'berth4'
        ? '#141c24'
        : hud.mapId === 'mirage'
          ? '#31373d'
          : hud.mapId === 'warehouse'
            ? '#1c3743'
            : '#1b4445';
    g.fillRect(0, 0, chartSize, chartSize);

    // Outer lush meadow ring outside playable walls
    const rx08=layout08.halfX*worldToPx,rz08=layout08.halfZ*worldToPx;
    g.fillStyle =
      hud.mapId === 'berth4' ? '#1f2933' : hud.mapId === 'mirage' ? '#3d4042' : '#244f4c';
    g.fillRect(chartHalf-rx08,chartHalf-rz08,2*rx08,2*rz08);

    // 2. Painted village roads, cross-streets & site courtyards
    const roadCol =
      hud.mapId === 'berth4'
        ? '#313d48'
        : hud.mapId === 'mirage'
          ? '#5e5548'
          : hud.mapId === 'warehouse'
            ? '#365661'
            : '#39675d';
    const roadEdgeCol =
      hud.mapId === 'berth4' ? '#d49a24' : hud.mapId === 'mirage' ? '#7a6c56' : '#4b7e70';
    const drawRoad = (wx: number, wz: number, w: number, d: number) => {
      const rx = chartHalf + (wx - w / 2) * worldToPx;
      const ry = chartHalf + (wz - d / 2) * worldToPx;
      g.fillStyle = roadCol;
      g.fillRect(rx, ry, w * worldToPx, d * worldToPx);
      g.strokeStyle = roadEdgeCol;
      g.lineWidth = 1.4;
      g.strokeRect(rx, ry, w * worldToPx, d * worldToPx);
    };

    for (const [x,z,w,d] of layout08.roads) drawRoad(x,z,w,d);
    // 3. Subtle tactical coordinate grid
    g.strokeStyle = 'rgba(222, 240, 188, 0.09)';
    g.lineWidth = 1;
    const step = 10 * worldToPx;
    for (let v = chartHalf % step; v < chartSize; v += step) {
      g.beginPath();
      g.moveTo(v, 0);
      g.lineTo(v, chartSize);
      g.stroke();
      g.beginPath();
      g.moveTo(0, v);
      g.lineTo(chartSize, v);
      g.stroke();
    }

    // 4. Perimeter compound boundary wall
    g.strokeStyle = 'rgba(255, 242, 200, 0.42)';
    g.lineWidth = 3;
    g.strokeRect(chartHalf-rx08,chartHalf-rz08,2*rx08,2*rz08);

    // 6. Color-coded buildings, walls & crates with crisp cast drop-shadows (Windpost palette!)
    for (const w of hud.radarWalls) {
      const rx = chartHalf + w.minX * worldToPx;
      const ry = chartHalf + w.minZ * worldToPx;
      const rw = Math.max(4, (w.maxX - w.minX) * worldToPx);
      const rh = Math.max(4, (w.maxZ - w.minZ) * worldToPx);

      // Soft cast shadow
      g.fillStyle = 'rgba(6, 22, 30, 0.42)';
      g.fillRect(rx + 2.6, ry + 2.6, rw, rh);

      if (w.isTall) {
        // Tall village walls / containers: warm cream-sage with subtle terracotta roofline edge
        g.fillStyle = '#88a597';
        g.fillRect(rx, ry, rw, rh);
        g.strokeStyle = '#d96b47';
        g.lineWidth = 1.6;
        g.strokeRect(rx + 0.8, ry + 0.8, Math.max(1, rw - 1.6), Math.max(1, rh - 1.6));
      } else {
        // Low wooden crates & stone barriers: Windpost honey-ochre
        g.fillStyle = '#c4a46a';
        g.fillRect(rx, ry, rw, rh);
        g.strokeStyle = 'rgba(255, 246, 215, 0.52)';
        g.lineWidth = 1.1;
        g.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));
      }
    }

    // 7. Site A & Site B painted plaza emblems
    const drawSite = (wx: number, wz: number, label: string, col: string) => {
      const sx = chartHalf + wx * worldToPx;
      const sy = chartHalf + wz * worldToPx;
      g.fillStyle = 'rgba(9, 37, 52, 0.62)';
      g.beginPath();
      g.arc(sx, sy, 12, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = col;
      g.font = 'bold 14px Georgia, serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, sx, sy + 1);
    };
    layout08.sites.forEach(([x,z]:number[],i:number)=>drawSite(x,z,i?'B':'A',i?'#78d2f2':'#ffcf6b'))
    for (const [x,,z,w,d] of layout08.bridges){
      g.strokeStyle='#9af7e3';g.lineWidth=2;g.setLineDash([5,4])
      g.strokeRect(chartHalf+(x-w/2)*worldToPx,chartHalf+(z-d/2-13)*worldToPx,w*worldToPx,(d+26)*worldToPx)
      g.setLineDash([])
    }
    for(const [x,,z] of layout08.pads) drawSite(x,z,'↑','#88fcde')
    for(const [x,z] of layout08.vents) drawSite(x,z,'V','#f4bd78')
    return c;
  }, [hud.mapId, hud.radarWalls]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, pxSize, pxSize);
    ctx.save();
    // Clip to crisp inner circle
    ctx.beginPath();
    ctx.arc(half, half, half - 4, 0, Math.PI * 2);
    ctx.clip();

    // Base fill
    ctx.fillStyle = '#123138';
    ctx.fillRect(0, 0, pxSize, pxSize);

    // Draw pre-baked painted terrain rotated around player heading (forward = UP!)
    if (bakedChart) {
      ctx.save();
      ctx.translate(half, half);
      ctx.rotate(hud.playerYaw);
      ctx.drawImage(
        bakedChart,
        -chartHalf - hud.playerX * worldToPx,
        -chartHalf - hud.playerZ * worldToPx
      );
      ctx.restore();
    }

    // Subtle concentric distance rings
    ctx.strokeStyle = 'rgba(255, 246, 215, 0.14)';
    ctx.lineWidth = 1.4;
    for (const r of [52, 102]) {
      ctx.beginPath();
      ctx.arc(half, half, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Windpost glowing sunlit FOV cone pointing straight up
    const coneGrad = ctx.createRadialGradient(half, half, 4, half, half, 134);
    coneGrad.addColorStop(0, 'rgba(255, 252, 178, 0.34)');
    coneGrad.addColorStop(0.65, 'rgba(255, 245, 152, 0.14)');
    coneGrad.addColorStop(1, 'rgba(255, 245, 152, 0.0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, 134, -Math.PI / 2 - 0.62, -Math.PI / 2 + 0.62);
    ctx.closePath();
    ctx.fill();

    const cos = Math.cos(hud.playerYaw);
    const sin = Math.sin(hud.playerYaw);
    const toRadar = (wx: number, wz: number) => {
      const dx = wx - hud.playerX;
      const dz = wz - hud.playerZ;
      return {
        x: half + (dx * cos - dz * sin) * worldToPx,
        y: half + (dx * sin + dz * cos) * worldToPx,
      };
    };
    const clampInCircle = (px: number, py: number, pad = 20) => {
      const vx = px - half;
      const vy = py - half;
      const maxR = half - pad;
      const d = Math.hypot(vx, vy);
      if (d <= maxR || d < 0.001) return { x: px, y: py };
      return { x: half + (vx / d) * maxR, y: half + (vy / d) * maxR };
    };

    // Extraction safe-zone storm circle
    if (hud.gameMode === 'extraction') {
      const center = toRadar(0, 0);
      ctx.save();
      ctx.strokeStyle = '#a5b4fc';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(center.x, center.y, Math.max(8, hud.stormRadius * worldToPx), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Active tactical blips (smoke, fire, portals, jump pads, loot, extract, allies, enemies)
    for (const b of hud.radarBlips) {
      const pt = toRadar(b.x, b.z);
      if (b.kind === 'smoke') {
        ctx.fillStyle = 'rgba(226, 242, 236, 0.45)';
        ctx.strokeStyle = 'rgba(131, 235, 193, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'fire') {
        ctx.fillStyle = 'rgba(255, 104, 70, 0.56)';
        ctx.strokeStyle = 'rgba(255, 207, 107, 0.92)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'portal') {
        ctx.fillStyle = 'rgba(131, 235, 193, 0.32)';
        ctx.strokeStyle = '#83ebc1';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'jumppad') {
        ctx.fillStyle = '#ffcf6b';
        ctx.strokeStyle = '#092534';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - 7);
        ctx.lineTo(pt.x + 7, pt.y);
        ctx.lineTo(pt.x, pt.y + 7);
        ctx.lineTo(pt.x - 7, pt.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (b.kind === 'loot') {
        ctx.fillStyle = b.tier === 3 ? '#ffcf6b' : b.tier === 2 ? '#5bc0eb' : '#83ebc1';
        ctx.strokeStyle = '#092534';
        ctx.lineWidth = 1.6;
        ctx.fillRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
        ctx.strokeRect(pt.x - 4.5, pt.y - 4.5, 9, 9);
      } else if (b.kind === 'extract') {
        const cl = clampInCircle(pt.x, pt.y, 24);
        ctx.fillStyle = 'rgba(131, 235, 193, 0.34)';
        ctx.strokeStyle = '#83ebc1';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cl.x, cl.y, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff7dd';
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('EX', cl.x, cl.y + 1);
      } else if (b.kind === 'nuke') {
        const cl = clampInCircle(pt.x, pt.y, 24);
        ctx.fillStyle = 'rgba(255, 42, 109, 0.42)';
        ctx.strokeStyle = '#ffcf6b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cl.x, cl.y, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fff7dd';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('☢', cl.x, cl.y + 1);
      } else {
        const cl = clampInCircle(pt.x, pt.y, 16);
        ctx.fillStyle = b.kind === 'ally' ? '#5bc0eb' : '#ff5f42';
        ctx.strokeStyle = b.kind === 'ally' ? '#092534' : '#7a190d';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cl.x, cl.y, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Rotating Windpost brass compass ticks & N/E/S/W ring
    const dirs: Array<[string, number, boolean]> = [
      ['N', 0, true],
      ['E', Math.PI / 2, false],
      ['S', Math.PI, false],
      ['W', -Math.PI / 2, false],
    ];
    for (let t = 0; t < 24; t++) {
      const a = (t / 24) * Math.PI * 2 + hud.playerYaw - Math.PI / 2;
      const major = t % 6 === 0;
      const rOuter = half - 5;
      const rInner = major ? half - 13 : half - 9;
      ctx.strokeStyle = major ? 'rgba(255, 212, 118, 0.72)' : 'rgba(255, 246, 215, 0.28)';
      ctx.lineWidth = major ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(half + Math.cos(a) * rInner, half + Math.sin(a) * rInner);
      ctx.lineTo(half + Math.cos(a) * rOuter, half + Math.sin(a) * rOuter);
      ctx.stroke();
    }
    for (const [lbl, ang, isNorth] of dirs) {
      const a = ang + hud.playerYaw - Math.PI / 2;
      const rx = half + Math.cos(a) * (half - 23);
      const ry = half + Math.sin(a) * (half - 23);
      ctx.fillStyle = isNorth ? '#ffcf6b' : 'rgba(255, 246, 215, 0.72)';
      ctx.font = isNorth ? 'bold 17px sans-serif' : 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, rx, ry);
    }

    // Local player crisp Windpost golden chevron
    ctx.fillStyle = '#fffab2';
    ctx.strokeStyle = '#092534';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(half, half - 13);
    ctx.lineTo(half + 9, half + 9);
    ctx.lineTo(half, half + 4.5);
    ctx.lineTo(half - 9, half + 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner lens vignette rim
    const rimGrad = ctx.createRadialGradient(half, half, half - 22, half, half, half - 3);
    rimGrad.addColorStop(0, 'rgba(6, 24, 34, 0)');
    rimGrad.addColorStop(1, 'rgba(6, 24, 34, 0.45)');
    ctx.fillStyle = rimGrad;
    ctx.fillRect(0, 0, pxSize, pxSize);

    ctx.restore();
  }, [
    bakedChart,
    hud.gameMode,
    hud.playerX,
    hud.playerYaw,
    hud.playerZ,
    hud.radarBlips,
    hud.stormRadius,
    half,
    pxSize,
  ]);


  const [keyOpen08, setKey08] = useState(false);
  const open08 = keyOpen08 || externalOpen;
  const full08 = useRef<HTMLCanvasElement | null>(null);
  const fullMapKey = hud.keyBindings.fullMap;
  useEffect(() => {
    const close = () => setKey08(false);
    const press = (e: KeyboardEvent) => {
      if (e.code !== fullMapKey || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.type === 'keyup') close();
      else if (!e.repeat && !/input|textarea|select/i.test((e.target as HTMLElement)?.tagName || ''))
        setKey08(true);
    };
    window.addEventListener('keydown', press);
    window.addEventListener('keyup', press);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('keydown', press);
      window.removeEventListener('keyup', press);
      window.removeEventListener('blur', close);
    };
  }, [fullMapKey]);
  useEffect(() => {
    const g = full08.current?.getContext('2d');
    if (!g || !bakedChart || !open08) return;
    g.drawImage(bakedChart, 0, 0);
    g.save();
    g.translate(chartHalf, chartHalf);
    for (const b of hud.radarBlips) {
      if (b.kind === 'nuke') {
        g.fillStyle = 'rgba(255, 42, 109, 0.48)';
        g.strokeStyle = '#ffcf6b';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(b.x * worldToPx, b.z * worldToPx, 15, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#fff7dd';
        g.font = 'bold 16px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('☢', b.x * worldToPx, b.z * worldToPx + 1);
        continue;
      }
      if (b.kind !== 'ally' && b.kind !== 'extract' && b.kind !== 'enemy') continue;
      g.fillStyle =
        b.kind === 'ally' ? '#97efff' : b.kind === 'enemy' ? '#ff6846' : '#68efaf';
      g.beginPath();
      g.arc(
        b.x * worldToPx,
        b.z * worldToPx,
        b.kind === 'extract' ? 10 : 4.5,
        0,
        Math.PI * 2
      );
      g.fill();
    }
    if (hud.gameMode === 'extraction') {
      g.strokeStyle = '#a497fa';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, hud.stormRadius * worldToPx, 0, Math.PI * 2);
      g.stroke();
    }
    g.translate(hud.playerX * worldToPx, hud.playerZ * worldToPx);
    g.rotate(-hud.playerYaw);
    g.fillStyle = '#fff4a0';
    g.strokeStyle = '#123136';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -12);
    g.lineTo(8, 8);
    g.lineTo(0, 5);
    g.lineTo(-8, 8);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }, [bakedChart, open08, hud.playerX, hud.playerZ, hud.playerYaw, hud.radarBlips, hud.stormRadius, hud.gameMode]);
  const zoneName = callout(hud.mapId, hud.playerX, hud.playerZ);

  const isTouch = hud.touchControlsActive;

  return (
    <div className="pointer-events-none flex flex-col items-center">
      <div
        onClick={() => {
          if (isTouch) onToggleExternal();
        }}
        className={`relative rounded-full border-[2.5px] border-[#ffcf6b]/75 bg-[#092534] p-[2px] shadow-[0_10px_28px_rgba(6,24,34,0.55)] ${
          isTouch
            ? compactHud
              ? 'pointer-events-auto h-[74px] w-[74px] sm:h-[86px] sm:w-[86px] cursor-pointer active:scale-95 transition-transform'
              : 'pointer-events-auto h-[90px] w-[90px] sm:h-[108px] sm:w-[108px] cursor-pointer active:scale-95 transition-transform'
            : 'h-[156px] w-[156px]'
        }`}
      >
        <div className="h-full w-full overflow-hidden rounded-full border border-[#fff6d7]/45">
          <canvas
            ref={canvasRef}
            width={pxSize}
            height={pxSize}
            className="h-full w-full block"
          />
        </div>
      </div>

      {/* Windpost dynamic area callout centered cleanly beneath the brass radar bezel */}
      <div
        className={`mt-1 rounded-[8px] border border-[#ffcf6b]/45 bg-[#092534]/88 font-semibold tracking-wide text-[#fff7dd] shadow ${
          isTouch ? 'px-2 py-0.5 text-[10px]' : 'mt-1.5 px-3 py-0.5 text-[11px]'
        }`}
      >
        {isTouch ? zoneName : `${MAPS[hud.mapId].name} · ${zoneName} · ${formatKeyCode(fullMapKey)}`}
        {open08 && (
          <div
            className="pointer-events-auto"
            style={{
              position: 'fixed',
              top: '48%',
              left: '50%',
              transform: 'translate(-50%,-50%)',
              background: '#112e34f7',
              padding: 14,
              border: '1px solid #ffdb87',
              borderRadius: 12,
              zIndex: 65,
              fontSize: 13,
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 6, gap: 12 }}>
              <b>{MAPS[hud.mapId].name}</b>
              <div className="flex items-center gap-2">
                <span>北 ↑</span>
                {externalOpen && (
                  <button
                    type="button"
                    onClick={() => onToggleExternal(false)}
                    className="rounded-[6px] border border-[#ffcf6b]/60 bg-[#ffcf6b]/20 px-2 py-0.5 text-xs font-bold text-[#ffe093] cursor-pointer"
                  >
                    关闭
                  </button>
                )}
              </div>
            </div>
            <canvas ref={full08} width={chartSize} height={chartSize} style={{ width: 'min(60vh,82vw)', display: 'block' }} />
            <div style={{ marginTop: 6 }}>{layout08.tag}</div>
            <div style={{ fontWeight: 400, marginTop: 3 }}>
              黄箭头 · 自己　蓝点 · 队友　☢ · 核能激光炮空投　{layout08.vents.length ? 'V · 风道' : '虚线 · 高架　↑ · 跳板'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function GameHud({
  hud,
  showScoreboard,
  fullMapOpen,
  onToggleFullMap,
  onCloseScoreboard,
  onSelectSlot,
  onToggleBuyMenu,
  onCycleScope,
  onInteractLoot,
  onRestartExtraction,
  onRequestPointerLock,
  onReturnToLobby,
  onOpenKeybinds,
  onOpenGraphics,
  editingMobileLayout = false,
  compactIosHud = false,
}: GameHudProps) {
  const isTouch = hud.touchControlsActive;
  const activeWeapon = hud.activeWeaponKey ? WEAPONS[hud.activeWeaponKey] : null;
  const kb = hud.keyBindings;
  const isSniper = activeWeapon?.kind === 'sniper';
  const isSuper = activeWeapon?.kind === 'super';
  const spread = Math.max(4, Math.min(34, hud.crosshairSpreadPx));
  const isLowHp = hud.hp <= 30;
  const isLowAmmo =
    activeWeapon !== null &&
    activeWeapon.kind !== 'knife' &&
    hud.ammo <= Math.ceil(activeWeapon.magSize * 0.25);
  const totalGrenades =
    hud.grenades.smoke + hud.grenades.flash + hud.grenades.molotov + hud.grenades.frag;
  const isScoped = hud.scopeLevel > 0 && hud.alive;
  const raidMins = Math.floor(Math.max(0, hud.raidTimeLeft) / 60);
  const raidSecs = Math.floor(Math.max(0, hud.raidTimeLeft) % 60);
  const raidClock = `${String(raidMins).padStart(2, '0')}:${String(raidSecs).padStart(2, '0')}`;

  const instab = Math.max(0, Math.min(1.25, hud.sniperInstability));
  const scopeStable = instab < 0.08;
  const scopeUnsteady = instab >= 0.35;
  const scopeSwayPxX = Math.max(-24, Math.min(24, hud.scopeSwayX * 1500));
  const scopeSwayPxY = Math.max(-24, Math.min(24, -hud.scopeSwayY * 1500));
  const reticleSpreadPx = Math.round(instab * 22);
  const stabilityPct = Math.round(Math.max(0, Math.min(100, (1 - instab / 1.1) * 100)));

  const hpPct = Math.max(0, Math.min(100, hud.hp));
  const ammoPct =
    hud.activeSlot === 4
      ? Math.min(100, (hud.grenades[hud.activeGrenade] / Math.max(1, GRENADES[hud.activeGrenade].maxCarry)) * 100)
      : activeWeapon && activeWeapon.kind !== 'knife'
        ? hud.reloading
          ? Math.round(hud.reloadProgress * 100)
          : Math.round((hud.ammo / Math.max(1, activeWeapon.magSize)) * 100)
        : 100;

  // Circular crosshair reload arc SVG math
  const arcR = 19;
  const arcC = 2 * Math.PI * arcR;
  const arcOffset = arcC * (1 - Math.max(0, Math.min(1, hud.reloadProgress)));

  return (
    <>
      {/* Windpost Brass-Rimmed Optical Dual-Zoom Sniper Scope with Sway & Stability Readout */}
      {isScoped && (
        <div className="pointer-events-none fixed inset-0 z-15 flex items-center justify-center" aria-hidden="true">
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 0%, transparent 37.5%, rgba(6, 22, 30, 0.96) 40.5%, rgba(6, 22, 30, 0.99) 100%)',
            }}
          />
          {/* Swaying reticle layer */}
          <div
            className="absolute inset-0"
            style={{
              transform: `translate(${scopeSwayPxX.toFixed(1)}px, ${scopeSwayPxY.toFixed(1)}px)`,
              opacity: scopeUnsteady ? 0.65 : 0.96,
            }}
          >
            <div
              className="absolute left-0 right-0 top-1/2 -translate-y-1/2 bg-[#06161e]/90"
              style={{ height: `${scopeUnsteady ? 2.5 : 1}px` }}
            />
            <div
              className="absolute bottom-0 top-0 left-1/2 -translate-x-1/2 bg-[#06161e]/90"
              style={{ width: `${scopeUnsteady ? 2.5 : 1}px` }}
            />
          </div>
          <div className="relative h-[74vmin] w-[74vmin] rounded-full border-[3px] border-[#b78a4c] shadow-[0_0_0_9999px_rgba(6,22,30,0.96)]">
            {/* Dynamic dispersion ring inside optic when moving/unsettled */}
            {reticleSpreadPx > 2 && (
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border"
                style={{
                  width: `${10 + reticleSpreadPx * 2}px`,
                  height: `${10 + reticleSpreadPx * 2}px`,
                  borderColor: scopeUnsteady ? 'rgba(255, 104, 70, 0.72)' : 'rgba(255, 207, 107, 0.58)',
                  transform: `translate(calc(-50% + ${scopeSwayPxX.toFixed(1)}px), calc(-50% + ${scopeSwayPxY.toFixed(1)}px))`,
                }}
              />
            )}
            <div
              className="absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: scopeStable ? '#83ebc1' : scopeUnsteady ? '#ff5238' : '#ffcf6b',
                transform: `translate(calc(-50% + ${scopeSwayPxX.toFixed(1)}px), calc(-50% + ${scopeSwayPxY.toFixed(1)}px))`,
              }}
            />
            {[-12, -8, -4, 4, 8, 12].map((off) => (
              <span
                key={`h-${off}`}
                className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-[#06161e]/90"
                style={{ left: `calc(50% + ${off}vmin)` }}
              />
            ))}
            {[-12, -8, -4, 4, 8, 12].map((off) => (
              <span
                key={`v-${off}`}
                className="absolute left-1/2 h-px w-2 -translate-x-1/2 bg-[#06161e]/90"
                style={{ top: `calc(50% + ${off}vmin)` }}
              />
            ))}
            <div className="absolute bottom-7 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
              <div className="flex items-center gap-2 font-mono-num text-xs font-semibold">
                <span className="text-[#ffcf6b]">OPTIC {hud.scopeLevel === 2 ? '5.0×' : '2.5×'}</span>
                <span
                  className={
                    hud.breathHolding
                      ? 'text-[#7ef7c8]'
                      : scopeStable
                        ? 'text-[#83ebc1]'
                        : scopeUnsteady
                          ? 'text-[#ff6846]'
                          : 'text-[#ffcf6b]'
                  }
                >
                  {hud.breathHolding
                    ? '屏息锁定 · 极稳'
                    : scopeStable
                      ? '稳定 · 精准'
                      : scopeUnsteady
                        ? '移动失准 · 请急停'
                        : '收镜稳准中'}
                </span>
              </div>
              <div className="h-1 w-28 overflow-hidden rounded-full bg-[#06161e]/80">
                <div
                  className="h-full rounded-full transition-[width] duration-75"
                  style={{
                    width: `${hud.breathHolding ? Math.max(stabilityPct, 96) : stabilityPct}%`,
                    backgroundColor: hud.breathHolding
                      ? '#7ef7c8'
                      : scopeStable
                        ? '#83ebc1'
                        : scopeUnsteady
                          ? '#ff6846'
                          : '#ffcf6b',
                  }}
                />
              </div>
              {/* Hold-Breath (Shift, max 3s) Gauge */}
              <div className="mt-1 flex flex-col items-center gap-0.5">
                <div className="flex items-center gap-1.5 font-mono-num text-[11px] font-semibold">
                  <span
                    className={
                      hud.breathHolding
                        ? 'text-[#7ef7c8]'
                        : hud.breathExhausted
                          ? 'text-[#ff7d61]'
                          : 'text-[#e8f0e8]/90'
                    }
                  >
                    {hud.breathHolding
                      ? `屏息中 · ${hud.breathRemaining.toFixed(1)}s`
                      : hud.breathExhausted
                        ? `换气恢复中 · ${hud.breathRemaining.toFixed(1)}s`
                        : '按住 SHIFT 屏息稳准 (3s)'}
                  </span>
                </div>
                <div className="h-1.5 w-36 overflow-hidden rounded-full border border-[#fff6d7]/25 bg-[#06161e]/85">
                  <div
                    className="h-full rounded-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(
                        Math.max(0, Math.min(100, (hud.breathRemaining / Math.max(0.1, hud.breathMax)) * 100))
                      )}%`,
                      backgroundColor: hud.breathHolding
                        ? '#7ef7c8'
                        : hud.breathExhausted
                          ? '#ff6846'
                          : '#ffcf6b',
                    }}
                  />
                </div>
              </div>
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
            'radial-gradient(circle at center, transparent 48%, rgba(221, 56, 34, 0.76) 100%)',
        }}
      />

      {/* Portal warp emerald-cyan flash */}
      {hud.portalFlash > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            opacity: Math.min(0.85, hud.portalFlash * 0.85),
            background:
              'radial-gradient(circle at center, rgba(131, 235, 193, 0.22) 0%, rgba(42, 183, 169, 0.58) 100%)',
          }}
        />
      )}

      {/* Molotov burning heat vignette */}
      {hud.burning && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background:
              'radial-gradient(circle at center, transparent 52%, rgba(255, 104, 70, 0.58) 100%)',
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
          className="pointer-events-none fixed inset-0 z-35 bg-[#fffdf2]"
          style={{ opacity: Math.min(1, hud.flashBlind * 1.18) }}
        />
      )}

      {/* Windpost Crisp Outlined Crosshair + Circular Gold Reload Progress Ring (hidden unscoped on sniper rifles!) */}
      {hud.alive && !isScoped && !hud.buyMenuOpen && (!isSniper || hud.reloading) && (
        <div
          className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          {hud.reloading && (
            <svg
              width="48"
              height="48"
              viewBox="0 0 48 48"
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-90"
            >
              <circle
                cx="24"
                cy="24"
                r={arcR}
                fill="none"
                stroke="rgba(9, 37, 52, 0.55)"
                strokeWidth="3"
              />
              <circle
                cx="24"
                cy="24"
                r={arcR}
                fill="none"
                stroke="#ffcf6b"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={arcC}
                strokeDashoffset={arcOffset}
              />
            </svg>
          )}
          {!isSniper && (
            <>
              <div
                className={`h-[3px] w-[3px] rounded-full shadow-[0_0_0_1px_rgba(17,35,44,0.72)] ${
                  isSuper ? 'bg-[#ff4d79]' : 'bg-[#fffdf2]'
                }`}
              />
              <div
                className={`absolute left-1/2 h-[10px] w-[2px] -translate-x-1/2 shadow-[0_0_0_1px_rgba(17,35,44,0.72)] ${
                  isSuper ? 'bg-[#ff4d79]' : 'bg-[#fffdf2]'
                }`}
                style={{ bottom: `${spread}px` }}
              />
              <div
                className={`absolute left-1/2 h-[10px] w-[2px] -translate-x-1/2 shadow-[0_0_0_1px_rgba(17,35,44,0.72)] ${
                  isSuper ? 'bg-[#ff4d79]' : 'bg-[#fffdf2]'
                }`}
                style={{ top: `${spread}px` }}
              />
              <div
                className={`absolute top-1/2 h-[2px] w-[10px] -translate-y-1/2 shadow-[0_0_0_1px_rgba(17,35,44,0.72)] ${
                  isSuper ? 'bg-[#ff4d79]' : 'bg-[#fffdf2]'
                }`}
                style={{ right: `${spread}px` }}
              />
              <div
                className={`absolute top-1/2 h-[2px] w-[10px] -translate-y-1/2 shadow-[0_0_0_1px_rgba(17,35,44,0.72)] ${
                  isSuper ? 'bg-[#ff4d79]' : 'bg-[#fffdf2]'
                }`}
                style={{ left: `${spread}px` }}
              />
            </>
          )}
        </div>
      )}

      {/* Windpost Crisp Angled X-Hitmarker (white body / gold headshot / crimson kill) */}
      {hud.hitmarker !== 'none' && (
        <svg
          width="48"
          height="48"
          viewBox="0 0 48 48"
          className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2"
          aria-hidden="true"
        >
          {[
            [15, 15, 7, 7],
            [33, 15, 41, 7],
            [15, 33, 7, 41],
            [33, 33, 41, 41],
          ].map(([x1, y1, x2, y2], idx) => (
            <g key={idx}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="rgba(18, 30, 38, 0.72)"
                strokeWidth="5"
                strokeLinecap="round"
              />
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={
                  hud.hitmarker === 'kill'
                    ? '#ff4f38'
                    : hud.hitmarker === 'head'
                      ? '#ffda44'
                      : '#ffffff'
                }
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            </g>
          ))}
        </svg>
      )}

      {/* Windpost Floating Projected Damage Numbers */}
      {hud.damagePopups.length > 0 && (
        <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden" aria-hidden="true">
          {hud.damagePopups.map((dp) => (
            <div
              key={dp.id}
              className={`absolute -translate-x-1/2 -translate-y-1/2 font-mono-num font-black tracking-tight select-none ${
                dp.isKill
                  ? 'text-[22px] text-[#ff5c40]'
                  : dp.isHead
                    ? 'text-[21px] text-[#ffdd57]'
                    : 'text-[17px] text-[#fffef4]'
              }`}
              style={{
                left: `${dp.x.toFixed(2)}%`,
                top: `${dp.y.toFixed(2)}%`,
                opacity: dp.alpha,
                textShadow:
                  '0 2px 0 #3a201b, 1px 0 0 #3a201b, -1px 0 0 #3a201b, 0 -1px 0 #3a201b, 0 3px 10px rgba(0,0,0,0.45)',
              }}
            >
              <span>{dp.isHead ? `爆头 -${dp.amount}` : `-${dp.amount}`}</span>
              {dp.armorAbsorbed && dp.armorAbsorbed > 0 ? (
                <span className="ml-1 text-[12px] font-bold text-[#78d2f2]">
                  甲-{dp.armorAbsorbed}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {/* Top-Center: TDM Live Team Scoreboard */}
      {hud.gameMode === 'tdm' && (
        <div
          className={`pointer-events-none fixed left-1/2 z-20 flex -translate-x-1/2 items-center overflow-hidden rounded-[10px] border border-[#fff6d7]/40 bg-[#092534]/85 shadow-lg ${
            isTouch ? 'top-2.5 scale-[0.84] sm:scale-95 origin-top' : 'sl-score top-4'
          }`}
          style={isTouch ? { top: 'max(0.55rem, env(safe-area-inset-top))' } : undefined}
        >
          <div
            className={`flex items-center gap-2 px-3 py-1 sm:gap-2.5 sm:px-4 sm:py-1.5 ${
              hud.playerTeam === 'CT' ? 'bg-[#5bc0eb]/18 border-b-2 border-b-[#5bc0eb]' : ''
            }`}
          >
            <div className="text-right">
              <div className="text-[11px] font-bold tracking-wider text-[#78d2f2]">CT 蓝翼</div>
              {hud.playerTeam === 'CT' && !isTouch && (
                <div className="text-[10px] text-[#d6f2fc]">己方阵营</div>
              )}
            </div>
            <span className="font-mono-num text-xl sm:text-2xl font-bold leading-none text-[#fff7dd]">
              {hud.ctScore}
            </span>
          </div>

          <div className="border-x border-[#fff6d7]/18 px-2.5 py-1 sm:px-3 sm:py-1.5 text-center">
            <div className="text-[10px] font-semibold tracking-wider text-[#b9d4cb]">团队</div>
            <div className="font-mono-num text-[11px] font-semibold text-[#ffcf6b]">
              {ECONOMY.TDM_WIN_TARGET}
            </div>
          </div>

          <div
            className={`flex items-center gap-2 px-3 py-1 sm:gap-2.5 sm:px-4 sm:py-1.5 ${
              hud.playerTeam === 'T' ? 'bg-[#ffcf6b]/18 border-b-2 border-b-[#ffcf6b]' : ''
            }`}
          >
            <span className="font-mono-num text-xl sm:text-2xl font-bold leading-none text-[#fff7dd]">
              {hud.tScore}
            </span>
            <div className="text-left">
              <div className="text-[11px] font-bold tracking-wider text-[#ffcf6b]">T 赤铜</div>
              {hud.playerTeam === 'T' && !isTouch && (
                <div className="text-[10px] text-[#ffefc8]">己方阵营</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Top-Center: Extraction ("搜/打/撤") Raid Status Bar */}
      {hud.gameMode === 'extraction' && (
        <div
          className={`pointer-events-none fixed left-1/2 z-20 flex -translate-x-1/2 items-center overflow-hidden rounded-[10px] border border-[#83ebc1]/45 bg-[#092534]/88 shadow-lg ${
            isTouch ? 'top-2.5 scale-[0.8] sm:scale-95 origin-top' : 'top-4'
          }`}
          style={isTouch ? { top: 'max(0.55rem, env(safe-area-inset-top))' } : undefined}
        >
          <div className="px-2.5 sm:px-3 py-1.5 text-center border-r border-[#fff6d7]/18">
            <div className="text-[10px] font-semibold tracking-wider text-[#b9d4cb]">小队</div>
            <div
              className="font-mono-num text-sm sm:text-base font-black leading-tight whitespace-nowrap"
              style={{ color: SQUAD_META[hud.playerSquad]?.color ?? '#83ebc1' }}
            >
              {SQUAD_META[hud.playerSquad]?.shortName ?? '1队'}
            </div>
          </div>

          <div className="px-2.5 sm:px-3.5 py-1.5 text-center border-r border-[#fff6d7]/18">
            <div className="text-[10px] font-semibold tracking-wider text-[#83ebc1]">倒计时</div>
            <div
              className={`font-mono-num text-base sm:text-lg font-bold leading-tight ${
                hud.raidTimeLeft <= 30 ? 'text-[#ff6846]' : 'text-[#fff7dd]'
              }`}
            >
              {raidClock}
            </div>
          </div>

          <div className="px-2.5 sm:px-3.5 py-1.5 text-center border-r border-[#fff6d7]/18">
            <div className="text-[10px] font-semibold tracking-wider text-[#c5d0ff]">
              {hud.inStorm ? '风暴' : '安全区'}
            </div>
            <div
              className={`font-mono-num text-base sm:text-lg font-bold leading-tight ${
                hud.inStorm ? 'text-[#ff8566]' : 'text-[#fff7dd]'
              }`}
            >
              {Math.round(hud.stormRadius)}m
            </div>
          </div>

          <div className="px-2.5 sm:px-3.5 py-1.5 text-center border-r border-[#fff6d7]/18">
            <div className="text-[10px] font-semibold tracking-wider text-[#ffcf6b]">
              暂存积分
            </div>
            <div className="font-mono-num text-base sm:text-lg font-bold leading-tight text-[#ffe093]">
              +{hud.pendingScore}
            </div>
          </div>

          <div className="px-2.5 sm:px-3.5 py-1.5 text-center border-r border-[#fff6d7]/18">
            <div className="text-[10px] font-semibold tracking-wider text-[#b9d4cb]">可用积分</div>
            <div className="font-mono-num text-base sm:text-lg font-bold leading-tight text-[#83ebc1]">
              {hud.score}
            </div>
          </div>

          <div className="px-2.5 sm:px-3.5 py-1.5 text-center">
            <div className="text-[10px] font-semibold tracking-wider text-[#b9d4cb]">仓库</div>
            <div className="font-mono-num text-base sm:text-lg font-bold leading-tight text-[#78d2f2]">
              {hud.stashTotal}
            </div>
          </div>
        </div>
      )}

      {/* Global Nuclear Airdrop & Extraction Alert Broadcast Banner */}
      {hud.globalBroadcast && !hud.extractionSummary && (
        <div
          className={`pointer-events-none fixed left-1/2 top-20 z-30 -translate-x-1/2 rounded-[10px] border-2 px-5 py-2 text-center shadow-2xl ${
            hud.globalBroadcast.tone === 'nuke'
              ? 'border-[#ffcf6b] bg-[#4a0e24]/95 text-[#fff4d2]'
              : hud.globalBroadcast.tone === 'extract'
                ? 'border-[#83ebc1] bg-[#0b3831]/95 text-[#e6fff4]'
                : 'border-[#ff6846] bg-[#3d141b]/95 text-[#ffe1d6]'
          }`}
        >
          <div className="font-serif-display text-sm font-black tracking-wide whitespace-nowrap">
            {hud.globalBroadcast.text}
          </div>
        </div>
      )}

      {/* Persistent Active Airdrop Contest Status Strip (Extraction) */}
      {hud.gameMode === 'extraction' &&
        hud.nukeDropStatus &&
        !hud.nukeDropStatus.claimedBy &&
        !hud.globalBroadcast &&
        !hud.extractionSummary && (
          <div className="pointer-events-none fixed left-1/2 top-20 z-25 -translate-x-1/2 rounded-[8px] border border-[#ff4d79]/80 bg-[#3a0d1f]/90 px-4 py-1 text-xs font-bold text-[#ffe5b4] shadow-lg whitespace-nowrap">
            ☢ 核能激光炮空投争夺点：【{hud.nukeDropStatus.zoneName}】· 查看雷达 ☢ 标记前往抢夺
          </div>
        )}

      {/* Extraction Storm Zone Alert */}
      {hud.gameMode === 'extraction' && hud.inStorm && hud.alive && !hud.extractionSummary && (
        <div className="pointer-events-none fixed left-1/2 top-32 z-25 -translate-x-1/2 rounded-[8px] border border-[#a5b4fc]/60 bg-[#1a2244]/90 px-4 py-1 text-xs font-semibold text-[#e0e7ff]">
          处于风暴毒圈外 · 生命持续流失 · 请向地图中心安全区移动
        </div>
      )}

      {/* TDM Round Victory Banner */}
      {hud.teamWinner && (
        <div
          className={`pointer-events-none fixed left-1/2 top-[24%] z-30 -translate-x-1/2 rounded-[12px] border bg-[#092534]/94 px-10 py-5 text-center shadow-2xl ${
            hud.teamWinner === 'CT' ? 'border-[#5bc0eb]/65' : 'border-[#ffcf6b]/65'
          }`}
        >
          <div
            className={`font-serif-display text-2xl font-black tracking-wide ${
              hud.teamWinner === 'CT' ? 'text-[#78d2f2]' : 'text-[#ffcf6b]'
            }`}
          >
            {hud.teamWinner === 'CT' ? 'CT 蓝翼卫队获胜' : 'T 赤铜突击获胜'}
          </div>
          <div className="mt-1.5 font-mono-num text-lg font-bold text-[#fff7dd]">
            CT {hud.ctScore} : {hud.tScore} T
          </div>
          <div className="mt-1 text-xs text-[#b9d4cb]">5 秒后自动开启新回合</div>
        </div>
      )}

      {/* Killstreak / Headshot callout banner */}
      {hud.streakBanner && hud.alive && !hud.teamWinner && (
        <div
          className={`pointer-events-none fixed left-1/2 z-25 -translate-x-1/2 rounded-[10px] border border-[#ffcf6b]/55 bg-[#092534]/90 px-5 py-2 text-center shadow-lg ${
            hud.gameMode === 'tdm' || hud.gameMode === 'extraction' ? 'top-24' : 'top-20'
          }`}
        >
          <div className="font-serif-display text-sm font-bold tracking-wider text-[#ffcf6b]">
            {hud.streakBanner}
          </div>
        </div>
      )}

      {/* Top-Left: Circular Windpost Radar + Quiet Match Metadata */}
      <div
        className={`pointer-events-none fixed z-20 flex flex-col items-start ${
          isTouch ? 'left-3 top-2.5 gap-1' : 'left-5 top-4 gap-2'
        }`}
        style={
          isTouch
            ? {
                top: 'max(0.55rem, env(safe-area-inset-top))',
                left: 'max(0.6rem, env(safe-area-inset-left))',
              }
            : undefined
        }
      >
        <TacticalRadar
          hud={hud}
          externalOpen={fullMapOpen}
          onToggleExternal={onToggleFullMap}
          compactHud={compactIosHud}
        />
        <div
          className={`flex items-center rounded-[8px] border border-[#fff6d7]/30 bg-[#092534]/80 text-[#d8e6dc] ${
            isTouch ? 'gap-1.5 px-2 py-0.5 text-[10px]' : 'gap-2 px-3 py-1 text-[11px]'
          }`}
        >
          <span className="font-mono-num text-[#ffcf6b] font-semibold">{hud.fps} FPS</span>
          <span className="text-[#fff6d7]/35" aria-hidden="true">·</span>
          <span
            className={
              hud.gameMode === 'extraction'
                ? 'font-semibold text-[#83ebc1]'
                : hud.gameMode === 'ffa'
                  ? 'font-semibold text-[#fff7dd]'
                  : hud.playerTeam === 'CT'
                    ? 'font-semibold text-[#78d2f2]'
                    : 'font-semibold text-[#ffcf6b]'
            }
          >
            {hud.gameMode === 'extraction'
              ? `搜打撤 · ${SQUAD_META[hud.playerSquad]?.shortName ?? '1队'}`
              : hud.gameMode === 'ffa'
                ? '混战'
                : hud.playerTeam}
          </span>
          {!isTouch && (
            <>
              <span className="text-[#fff6d7]/35" aria-hidden="true">·</span>
              <span className="font-mono-num">
                {hud.connected ? `${hud.pingMs} ms` : '离线练习'}
              </span>
              <span className="text-[#fff6d7]/35" aria-hidden="true">·</span>
              <span className="font-mono-num">{hud.roomPlayerCount} 玩家</span>
              {hud.botCount > 0 && (
                <>
                  <span className="text-[#fff6d7]/35" aria-hidden="true">·</span>
                  <span className="font-mono-num">{hud.botCount} 守卫</span>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Top-Right: Kill Feed (shifted cleanly below mobile utility buttons when touchControlsActive) */}
      <div
        className={`pointer-events-none fixed z-20 flex flex-col items-end gap-1 ${
          isTouch ? 'right-3 top-16' : 'right-5 top-4 gap-1.5'
        }`}
        style={
          isTouch
            ? {
                top: 'calc(max(0.6rem, env(safe-area-inset-top)) + 3.15rem)',
                right: 'max(0.6rem, env(safe-area-inset-right))',
              }
            : undefined
        }
      >
        {hud.killFeed.slice(isTouch ? -3 : 0).map((entry) => (
          <div
            key={entry.id}
            className={`flex items-center gap-1.5 rounded-[8px] border border-[#fff6d7]/32 bg-[#092534]/85 shadow ${
              isTouch ? 'px-2 py-1 text-[10px]' : 'gap-2 px-3 py-1.5 text-xs'
            }`}
          >
            <span
              className={
                entry.killerTeam === 'CT'
                  ? 'font-semibold text-[#78d2f2]'
                  : entry.killerTeam === 'T'
                    ? 'font-semibold text-[#ffcf6b]'
                    : 'font-semibold text-[#ff8566]'
              }
            >
              {entry.killerName}
            </span>
            <span className="text-[#b9d4cb] font-mono-num">[{entry.weapon}]</span>
            {entry.isHead && (
              <span className="inline-flex items-center gap-0.5 font-semibold text-[#ff6846]">
                <Crosshair className="h-3 w-3" />
                爆头
              </span>
            )}
            <span
              className={
                entry.victimTeam === 'CT'
                  ? 'font-semibold text-[#78d2f2]'
                  : entry.victimTeam === 'T'
                    ? 'font-semibold text-[#ffcf6b]'
                    : 'font-semibold text-[#ff8566]'
              }
            >
              {entry.victimName}
            </span>
          </div>
        ))}
      </div>

      {/* Extraction Hold Progress Bar (or zero-pending hint when standing inside beacon) */}
      {hud.gameMode === 'extraction' &&
        hud.extractProgress > 0 &&
        hud.alive &&
        !hud.extractionSummary &&
        hud.raidEndedCountdown === 0 && (
          <div className="pointer-events-none fixed bottom-40 left-1/2 z-25 w-[300px] -translate-x-1/2 rounded-[10px] border border-[#83ebc1]/60 bg-[#092534]/92 px-4 py-2.5 shadow-lg">
            <div className="flex items-center justify-between text-xs font-semibold text-[#83ebc1]">
              <span>正在撤离入账 · {hud.extractZoneName ?? '撤离点'}</span>
              <span className="font-mono-num">
                {Math.max(0.1, (1 - hud.extractProgress) * 5).toFixed(1)}s
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full rounded-full bg-[#061822] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#83ebc1] transition-[width] duration-75"
                style={{ width: `${Math.min(100, Math.round(hud.extractProgress * 100))}%` }}
              />
            </div>
          </div>
        )}
      {hud.gameMode === 'extraction' &&
        hud.extractProgress === 0 &&
        hud.extractZoneName &&
        hud.pendingScore <= 0 &&
        hud.alive &&
        hud.raidEndedCountdown === 0 && (
          <div className="pointer-events-none fixed bottom-40 left-1/2 z-25 -translate-x-1/2 rounded-[10px] border border-[#83ebc1]/45 bg-[#092534]/90 px-4 py-2 text-xs font-semibold text-[#c9fae5] shadow-lg whitespace-nowrap">
            已抵达【{hud.extractZoneName}】· 当前暂无待入账的暂存积分（击杀或开箱后再撤离入账）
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
            className={`pointer-events-auto fixed left-1/2 z-30 -translate-x-1/2 rounded-[10px] border font-semibold cursor-pointer whitespace-nowrap bg-[#092534]/94 transition-colors shadow-lg ${
              isTouch
                ? 'bottom-[322px] sm:bottom-[106px] min-h-[44px] px-5 py-2 text-sm'
                : 'bottom-32 px-4 py-1.5 text-xs'
            } ${
              hud.nearbyLootTier === 3
                ? 'border-[#ffcf6b] text-[#ffe093] hover:bg-[#173d50]'
                : hud.nearbyLootTier === 2
                  ? 'border-[#5bc0eb] text-[#b8ecff] hover:bg-[#173d50]'
                  : 'border-[#83ebc1] text-[#c9fae5] hover:bg-[#173d50]'
            }`}
          >
            {isTouch ? '' : `[${formatKeyCode(kb.interact)}] `}
            {hud.nearbyLootLabel.startsWith('☢') ? '点击夺取' : '点击搜索'} {hud.nearbyLootLabel}
          </button>
        )}

      {/* Center-Bottom: Grenade throw hint or buy toast */}
      {!hud.buyMenuOpen && !hud.extractionSummary && (hud.buyMessage || hud.activeSlot === 4) && hud.alive && (
        <div
          className={`pointer-events-none fixed left-1/2 z-20 -translate-x-1/2 rounded-[8px] border border-[#fff6d7]/35 bg-[#092534]/88 px-3.5 py-1 text-xs text-[#fff7dd] whitespace-nowrap shadow ${
            isTouch ? 'bottom-[316px] sm:bottom-[104px]' : 'bottom-24'
          }`}
        >
          {hud.buyMessage
            ? hud.buyMessage
            : isTouch
              ? hud.grenadeCharging === 'high'
                ? `松开高抛 ${GRENADES[hud.activeGrenade].name}`
                : hud.grenadeCharging === 'low'
                  ? `松开低抛 ${GRENADES[hud.activeGrenade].name}`
                  : `按住右侧高抛 / 低抛 · ${GRENADES[hud.activeGrenade].name}`
              : hud.grenadeCharging === 'high'
                ? `松开左键高抛 ${GRENADES[hud.activeGrenade].name}（抛物线已锁定）`
                : hud.grenadeCharging === 'low'
                  ? `松开右键低抛 ${GRENADES[hud.activeGrenade].name}（近距抛物线）`
                  : `按住左键高抛 / 按住右键低抛 · ${GRENADES[hud.activeGrenade].name}`}
        </div>
      )}

      {/* Mobile Touch Mode: Compact Non-Overlapping Center Vitals + Weapon Switcher Dock */}
      {isTouch ? (
        !editingMobileLayout ? (
        <div
          className="pointer-events-none fixed bottom-[224px] sm:bottom-2.5 left-1/2 z-26 flex w-[min(92vw,356px)] sm:w-auto -translate-x-1/2 flex-col items-center gap-1.5"
          style={{
            paddingBottom: 'env(safe-area-inset-bottom)',
          }}
        >
          {/* Compact Grenade Belt when player holds grenades */}
          {totalGrenades > 0 && hud.activeSlot === 4 && (
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-[9px] border border-[#fff6d7]/30 bg-[#092534]/88 px-2 py-1 text-[11px] shadow">
              {(
                [
                  { type: 'smoke', label: '烟', color: 'text-[#83ebc1]' },
                  { type: 'flash', label: '闪', color: 'text-[#78d2f2]' },
                  { type: 'molotov', label: '火', color: 'text-[#ff8566]' },
                  { type: 'frag', label: '雷', color: 'text-[#ff4f38]' },
                ] as const
              ).map(({ type, label, color }) => {
                const count = hud.grenades[type];
                const selected = hud.activeGrenade === type;
                return (
                  <button
                    key={type}
                    type="button"
                    disabled={count === 0}
                    onClick={() => onSelectSlot(4, type)}
                    className={`min-h-[34px] rounded-[7px] px-2.5 font-mono-num text-xs font-bold transition-colors ${
                      selected
                        ? 'bg-[#ffcf6b] text-[#173036]'
                        : count > 0
                          ? `${color} bg-[#113140]/80`
                          : 'text-[#5b787d] opacity-50'
                    }`}
                  >
                    {label}×{count}
                  </button>
                );
              })}
            </div>
          )}

          {/* Vitals + Active Ammo Compact Row */}
          <div className="pointer-events-none flex w-full sm:w-auto items-center justify-between gap-3 rounded-[10px] border border-[#fff6d7]/36 bg-[#092534]/86 px-3 py-1.5 shadow-lg">
            <div className="flex items-center gap-2.5">
              <div className="flex items-center gap-1">
                <Heart className={`h-3.5 w-3.5 ${isLowHp ? 'text-[#ff6846]' : 'text-[#83ebc1]'}`} />
                <span className={`font-mono-num text-base font-bold ${isLowHp ? 'text-[#ff6846]' : 'text-[#fff7dd]'}`}>
                  {hud.hp}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-[#78d2f2]" />
                <span className="font-mono-num text-sm font-semibold text-[#e4f4fa]">{hud.armor}</span>
              </div>
              <span className={`font-mono-num text-xs font-bold ${hud.score <= 0 ? 'text-[#ff6846]' : 'text-[#ffcf6b]'}`}>
                {hud.score}分
              </span>
            </div>

            <div className="h-4 w-px bg-[#fff6d7]/20" />

            <div className="flex items-baseline gap-1.5">
              <span className={`text-xs font-bold truncate max-w-[92px] ${isSuper ? 'text-[#ff789a]' : 'text-[#ffcf6b]'}`}>
                {hud.activeSlot === 4
                  ? GRENADES[hud.activeGrenade].shortName
                  : hud.reloading
                    ? '换弹中'
                    : (activeWeapon?.shortName ?? '')}
              </span>
              <span
                className={`font-mono-num text-base font-bold leading-none ${
                  isSuper ? 'text-[#ffcf6b]' : isLowAmmo ? 'text-[#ff6846]' : 'text-[#fff7dd]'
                }`}
              >
                {hud.activeSlot === 4
                  ? hud.grenades[hud.activeGrenade]
                  : activeWeapon?.kind === 'knife'
                    ? '∞'
                    : hud.ammo}
              </span>
              {hud.activeSlot !== 4 && activeWeapon && activeWeapon.kind !== 'knife' && (
                <span className="font-mono-num text-[11px] text-[#b9d4cb]">/{hud.reserve}</span>
              )}
            </div>
          </div>

          {/* 4-Slot Touch Weapon Bar (>= 40px height tap targets) */}
          <div className="pointer-events-auto grid w-full sm:w-auto grid-cols-4 gap-1 rounded-[10px] border border-[#fff6d7]/32 bg-[#092534]/88 p-1 shadow-lg">
            <button
              type="button"
              onClick={() => onSelectSlot(1)}
              disabled={!hud.primaryWeapon}
              className={`min-h-[38px] rounded-[7px] px-2 text-[11px] font-bold transition-colors truncate ${
                hud.activeSlot === 1
                  ? hud.primaryWeapon === 'laser_cannon'
                    ? 'bg-[#ff3b6b] text-[#fff7dd]'
                    : 'bg-[#ffcf6b] text-[#173036]'
                  : hud.primaryWeapon
                    ? 'text-[#dcebe2] bg-[#113140]/70'
                    : 'text-[#628085] opacity-55'
              }`}
            >
              {hud.primaryWeapon ? WEAPONS[hud.primaryWeapon].shortName : '无主枪'}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(2)}
              className={`min-h-[38px] rounded-[7px] px-2 text-[11px] font-bold transition-colors truncate ${
                hud.activeSlot === 2
                  ? 'bg-[#ffcf6b] text-[#173036]'
                  : 'text-[#dcebe2] bg-[#113140]/70'
              }`}
            >
              {WEAPONS[hud.secondaryWeapon].shortName}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(3)}
              className={`min-h-[38px] rounded-[7px] px-2 text-[11px] font-bold transition-colors ${
                hud.activeSlot === 3
                  ? 'bg-[#ffcf6b] text-[#173036]'
                  : 'text-[#dcebe2] bg-[#113140]/70'
              }`}
            >
              刺刀
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(4)}
              disabled={totalGrenades === 0}
              className={`min-h-[38px] rounded-[7px] px-2 text-[11px] font-bold transition-colors ${
                hud.activeSlot === 4
                  ? 'bg-[#ffcf6b] text-[#173036]'
                  : totalGrenades > 0
                    ? 'text-[#dcebe2] bg-[#113140]/70'
                    : 'text-[#628085] opacity-55'
              }`}
            >
              投掷({totalGrenades})
            </button>
          </div>
        </div>
        ) : null
      ) : (
      <>
      {/* Bottom-Left: Windpost Compact Rounded Vitals Card with Mint-Jade HP Bar */}
      <div className="pointer-events-none sl-vitals fixed bottom-6 left-6 z-20 min-w-[244px] rounded-[10px] border border-[#fff6d7]/40 bg-[#092534]/85 px-4 py-3 shadow-lg">
        <div className="flex items-end justify-between gap-4">
          <div className="flex items-baseline gap-2">
            <Heart className={`h-4 w-4 self-center ${isLowHp ? 'text-[#ff6846]' : 'text-[#83ebc1]'}`} />
            <span
              className={`font-mono-num text-3xl font-bold leading-none ${
                isLowHp ? 'text-[#ff6846]' : 'text-[#fff7dd]'
              }`}
            >
              {hud.hp}
            </span>
            <span className="text-[11px] text-[#b9d4cb]">生命</span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <Shield className="h-3.5 w-3.5 self-center text-[#78d2f2]" />
            <span className="font-mono-num text-xl font-semibold leading-none text-[#e4f4fa]">
              {hud.armor}
            </span>
            <span className="text-[11px] text-[#b9d4cb]">
              {hud.hasHelmet ? '甲+盔' : '护甲'}
            </span>
          </div>

          <div className="flex items-baseline gap-1">
            <span
              className={`font-mono-num text-xl font-bold leading-none ${
                hud.score <= 0 ? 'text-[#ff6846]' : 'text-[#ffcf6b]'
              }`}
            >
              {hud.score}
            </span>
            <span className="text-[11px] text-[#b9d4cb]">积分</span>
          </div>
        </div>

        {/* Windpost Mint-Jade HP Progress Bar */}
        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#061822]">
          <div
            className="h-full rounded-full transition-[width] duration-150"
            style={{
              width: `${hpPct}%`,
              backgroundColor: isLowHp ? '#ff6846' : '#83ebc1',
            }}
          />
        </div>

        {hud.crouching && (
          <div className="mt-1.5 text-[11px] font-semibold text-[#ffcf6b]">下蹲潜行中</div>
        )}
      </div>

      {/* Bottom-Right: Loadout Bar, Grenade Belt, Buy Shortcut & Windpost Gold-Bar Ammo Card */}
      <div className="sl-gear fixed bottom-6 right-6 z-20 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onToggleBuyMenu}
            className={`inline-flex items-center gap-1.5 rounded-[8px] border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hud.score > 0
                ? 'border-[#ffcf6b]/70 bg-[#ffcf6b]/20 text-[#ffe093] hover:bg-[#ffcf6b]/30'
                : 'border-[#fff6d7]/28 bg-[#092534]/84 text-[#b9d4cb] hover:text-[#fff7dd]'
            }`}
          >
            <ShoppingBagIcon className="h-3.5 w-3.5" />
            [{formatKeyCode(kb.buyMenu)}] 商店
          </button>

          {/* 4-Slot Weapon Bar */}
          <div className="flex items-center gap-1 rounded-[8px] border border-[#fff6d7]/32 bg-[#092534]/85 p-1">
            <button
              type="button"
              onClick={() => onSelectSlot(1)}
              disabled={!hud.primaryWeapon}
              className={`rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                hud.activeSlot === 1
                  ? hud.primaryWeapon === 'laser_cannon'
                    ? 'bg-[#ff3b6b] text-[#fff7dd] cursor-pointer'
                    : 'bg-[#ffcf6b] text-[#173036] cursor-pointer'
                  : hud.primaryWeapon
                    ? 'text-[#dcebe2] hover:text-[#fff7dd] cursor-pointer'
                    : 'text-[#628085] cursor-not-allowed'
              }`}
            >
              {formatKeyCode(kb.slotPrimary)}.{' '}
              {hud.primaryWeapon ? WEAPONS[hud.primaryWeapon].shortName : '无主枪'}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(2)}
              className={`rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 2
                  ? 'bg-[#ffcf6b] text-[#173036]'
                  : 'text-[#dcebe2] hover:text-[#fff7dd]'
              }`}
            >
              {formatKeyCode(kb.slotSecondary)}. {WEAPONS[hud.secondaryWeapon].shortName}
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(3)}
              className={`rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                hud.activeSlot === 3
                  ? 'bg-[#ffcf6b] text-[#173036]'
                  : 'text-[#dcebe2] hover:text-[#fff7dd]'
              }`}
            >
              {formatKeyCode(kb.slotKnife)}. 刺刀
            </button>
            <button
              type="button"
              onClick={() => onSelectSlot(4)}
              disabled={totalGrenades === 0}
              className={`rounded-[6px] px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                hud.activeSlot === 4
                  ? 'bg-[#ffcf6b] text-[#173036] cursor-pointer'
                  : totalGrenades > 0
                    ? 'text-[#dcebe2] hover:text-[#fff7dd] cursor-pointer'
                    : 'text-[#628085] cursor-not-allowed'
              }`}
            >
              {formatKeyCode(kb.slotGrenade)}. 投掷 ({totalGrenades})
            </button>
          </div>
        </div>

        {/* Grenade Belt mini readout (4 types including Frag) */}
        {totalGrenades > 0 && (
          <div className="pointer-events-auto flex items-center gap-2.5 rounded-[8px] border border-[#fff6d7]/30 bg-[#092534]/82 px-3 py-1 text-xs">
            {(
              [
                {
                  type: 'smoke',
                  key: formatKeyCode(kb.grenadeSmoke),
                  label: '烟',
                  color: 'text-[#83ebc1]',
                  Icon: CloudIcon,
                },
                {
                  type: 'flash',
                  key: formatKeyCode(kb.grenadeFlash),
                  label: '闪',
                  color: 'text-[#78d2f2]',
                  Icon: ZapIcon,
                },
                {
                  type: 'molotov',
                  key: formatKeyCode(kb.grenadeMolotov),
                  label: '火',
                  color: 'text-[#ff8566]',
                  Icon: FlameIcon,
                },
                {
                  type: 'frag',
                  key: formatKeyCode(kb.grenadeFrag),
                  label: '雷',
                  color: 'text-[#ff4f38]',
                  Icon: FlameIcon,
                },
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
                      ? 'text-[#ffcf6b] font-bold cursor-pointer'
                      : count > 0
                        ? 'text-[#dcebe2] hover:text-[#fff7dd] cursor-pointer'
                        : 'text-[#5b787d] cursor-not-allowed'
                  }`}
                >
                  <Icon className={`h-3 w-3 ${count > 0 ? color : 'text-[#5b787d]'}`} />
                  [{key}]{label}×{count}
                </button>
              );
            })}
          </div>
        )}

        {/* Active Weapon / Grenade Readout Card with Gold (or Crimson Laser) Ammo Progress Bar */}
        <div
          className={`pointer-events-none min-w-[248px] rounded-[10px] border px-4 py-3 shadow-lg ${
            isSuper
              ? 'border-[#ff4d79]/85 bg-[#360d1f]/90'
              : 'sl-ammo border-[#fff6d7]/40 bg-[#092534]/85'
          }`}
        >
          <div className="flex items-baseline justify-between gap-4">
            {hud.activeSlot === 4 ? (
              <>
                <div className="text-left">
                  <div className="font-serif-display text-sm font-bold text-[#ffcf6b]">
                    {GRENADES[hud.activeGrenade].name}
                  </div>
                  <div className="text-[11px] text-[#b9d4cb]">左键高抛 · 右键低抛</div>
                </div>
                <span className="font-mono-num text-3xl font-bold leading-none text-[#fff7dd]">
                  {hud.grenades[hud.activeGrenade]}
                </span>
              </>
            ) : activeWeapon ? (
              <>
                <div className="text-left">
                  <div
                    className={`font-serif-display text-sm font-bold ${
                      isSuper ? 'text-[#ff789a]' : 'text-[#ffcf6b]'
                    }`}
                  >
                    {hud.reloading ? '换弹装填中...' : activeWeapon.name}
                  </div>
                  <div className="text-[11px] text-[#b9d4cb]">
                    {activeWeapon.kind === 'knife'
                      ? `左键轻斩 · 右键重刺(背刺秒杀) · ${formatKeyCode(kb.inspect)} 旋刀`
                      : activeWeapon.kind === 'super'
                        ? '核武器 · 1发贯穿击杀并摧毁沿途障碍物'
                        : activeWeapon.canScope
                          ? `右键双倍开镜(无盲射准星·需急停) · ${formatKeyCode(kb.inspect)} 检视`
                          : activeWeapon.subtitle}
                  </div>
                </div>
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={`font-mono-num text-3xl font-bold leading-none ${
                      isSuper
                        ? 'text-[#ffcf6b]'
                        : isLowAmmo
                          ? 'text-[#ff6846]'
                          : 'text-[#fff7dd]'
                    }`}
                  >
                    {activeWeapon.kind === 'knife' ? '∞' : hud.ammo}
                  </span>
                  {activeWeapon.kind !== 'knife' && (
                    <span className="font-mono-num text-base text-[#b9d4cb]">/ {hud.reserve}</span>
                  )}
                </div>
              </>
            ) : null}
          </div>

          {/* Windpost Warm Gold Ammo / Reload Bar */}
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#061822]">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${ammoPct}%`,
                backgroundColor: isSuper
                  ? '#ff4d79'
                  : isLowAmmo && !hud.reloading
                    ? '#ff6846'
                    : '#ffcf6b',
              }}
            />
          </div>
        </div>
      </div>
      </>
      )}

      {/* Discreet bottom-center helper when running in drag-look fallback (desktop only) */}
      {hud.dragLookFallback && !isTouch && !hud.buyMenuOpen && (
        <div className="pointer-events-auto fixed bottom-6 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-[10px] border border-[#fff6d7]/38 bg-[#092534]/90 px-4 py-2 text-xs text-[#e2efe7] shadow-lg">
          <span className="whitespace-nowrap">
            左键射击 · 拖拽转向 · {formatKeyCode(kb.buyMenu)} 商店
          </span>
          {activeWeapon?.canScope && (
            <button
              type="button"
              onClick={onCycleScope}
              className="rounded-[6px] bg-[#2b7da8] px-2.5 py-1.5 text-xs font-semibold text-[#fff7dd] hover:bg-[#3894c4] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              开镜 ({formatKeyCode(kb.scopeToggle)})
            </button>
          )}
          <button
            type="button"
            onClick={onOpenKeybinds}
            className="rounded-[6px] border border-[#ffcf6b]/45 bg-[#143747] px-2.5 py-1.5 text-xs font-semibold text-[#ffe093] hover:bg-[#1c485c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            改键
          </button>
          {onOpenGraphics && (
            <button
              type="button"
              onClick={onOpenGraphics}
              className="rounded-[6px] border border-[#83ebc1]/45 bg-[#0f3640] px-2.5 py-1.5 text-xs font-semibold text-[#c7fae5] hover:bg-[#164a56] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              画质
            </button>
          )}
          <button
            type="button"
            onClick={onRequestPointerLock}
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#ffcf6b] px-3 py-1.5 text-xs font-bold text-[#173036] hover:bg-[#ffe093] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MousePointerClick className="h-3.5 w-3.5" />
            锁定鼠标
          </button>
          <button
            type="button"
            onClick={onReturnToLobby}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#fff6d7]/30 bg-[#143747] px-3 py-1.5 text-xs font-medium text-[#fff7dd] hover:bg-[#1c485c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
            菜单
          </button>
        </div>
      )}

      {/* Respawn countdown banner */}
      {!hud.alive && !hud.extractionSummary && (
        <div className="pointer-events-none fixed left-1/2 top-[38%] z-30 -translate-x-1/2 -translate-y-1/2 rounded-[12px] border border-[#ff6846]/55 bg-[#092534]/94 px-10 py-6 text-center shadow-2xl">
          <h2 className="font-serif-display text-2xl font-black tracking-wide text-[#ff7b5c]">你已被击倒</h2>
          <p className="mt-1.5 text-xs text-[#c5dcd4]">
            {hud.gameMode === 'extraction'
              ? `未撤离暂存积分与战利品已遗失 · 已入库可用积分 (${hud.score}) 与仓库 (${hud.stashTotal}) 保留`
              : `扣除 ${ECONOMY.DEATH_PENALTY} 积分 · 复活后将重置为初始手枪 USP-S`}
          </p>
          <p className="mt-2 font-mono-num text-sm text-[#fff7dd]">
            将在 {hud.respawnSeconds} 秒后重新部署...
          </p>
        </div>
      )}

      {/* Extraction Success Summary Modal */}
      {hud.extractionSummary && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#061822]/78 p-4">
          <div className="w-full max-w-[460px] rounded-[14px] border border-[#83ebc1]/55 bg-gradient-to-b from-[#163844] to-[#0d2430] p-6 shadow-2xl">
            <div className="text-xs font-semibold tracking-wider text-[#83ebc1]">
              EXTRACTION COMPLETE · {MAPS[hud.mapId].name}
            </div>
            <h2 className="mt-1 font-serif-display text-2xl font-black text-[#fff7dd]">
              成功撤离 · 暂存积分已转入可用
            </h2>

            <div className="mt-4 grid grid-cols-3 gap-2 border-y border-[#fff6d7]/18 py-3 text-center">
              <div>
                <div className="text-[11px] text-[#b9d4cb]">搜获物资</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-[#ffcf6b]">
                  +{hud.extractionSummary.lootValue}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#b9d4cb]">击杀暂存</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-[#78d2f2]">
                  +{hud.extractionSummary.killBonus}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#b9d4cb]">累计仓库</div>
                <div className="mt-0.5 font-mono-num text-lg font-bold text-[#83ebc1]">
                  {hud.extractionSummary.stashTotal}
                </div>
              </div>
            </div>

            {hud.extractionSummary.items.length > 0 ? (
              <div className="mt-3 max-h-40 overflow-y-auto space-y-1 pr-1">
                {hud.extractionSummary.items.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-[7px] border border-[#fff6d7]/16 bg-[#09202b] px-3 py-1.5 text-xs"
                  >
                    <span
                      className={
                        item.tier === 3
                          ? 'font-semibold text-[#ffcf6b]'
                          : item.tier === 2
                            ? 'font-medium text-[#78d2f2]'
                            : 'text-[#fff7dd]'
                      }
                    >
                      {item.name}
                    </span>
                    <span className="font-mono-num text-[#83ebc1]">+{item.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-3 rounded-[7px] border border-[#fff6d7]/16 bg-[#09202b] px-3 py-3 text-center text-xs text-[#b9d4cb]">
                空手安全撤离 · 下局可优先搜索金色飞行石秘宝盒
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onRestartExtraction}
                className="rounded-[9px] border-b-[3px] border-[#3d9979] bg-[#83ebc1] px-4 py-2.5 text-sm font-bold text-[#0e2d34] hover:bg-[#9ff2d0] transition-colors cursor-pointer"
              >
                再次部署搜打撤
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="rounded-[9px] border border-[#ffdfa9]/40 bg-[#143747] px-4 py-2.5 text-sm font-semibold text-[#fff7dd] hover:bg-[#1c485c] transition-colors cursor-pointer"
              >
                返回大厅
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Extraction End-of-Match 3-Second Leaderboard Overlay (Auto-Starts Next Match) */}
      {hud.gameMode === 'extraction' && hud.raidEndedCountdown > 0 && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-[#061822]/74 p-4">
          <div className="w-[min(680px,94vw)] max-h-[84dvh] overflow-y-auto rounded-[14px] border-2 border-[#ffcf6b]/70 bg-[#092534]/96 p-5 sm:p-6 shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#fff6d7]/18 pb-3">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-[#83ebc1]">
                  本局时间到 · {MAPS[hud.mapId].name}
                </div>
                <h3 className="mt-0.5 font-serif-display text-lg sm:text-xl font-black text-[#fff7dd]">
                  搜打撤本局实际积分排行榜
                </h3>
              </div>
              <div className="rounded-[8px] border border-[#ffcf6b]/70 bg-[#ffcf6b]/18 px-3.5 py-1.5 font-mono-num text-sm font-black text-[#ffe093]">
                {hud.raidEndedCountdown}s 后自动开始下一把...
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[#fff6d7]/16 text-xs text-[#b9d4cb]">
                    <th className="py-2 font-medium">排名</th>
                    <th className="py-2 font-medium">玩家名称</th>
                    <th className="py-2 text-right font-medium">实际积分</th>
                    <th className="py-2 text-right font-medium">未撤暂存</th>
                    <th className="py-2 text-right font-medium">击杀</th>
                    <th className="py-2 text-right font-medium">爆头</th>
                    <th className="py-2 text-right font-medium">死亡</th>
                  </tr>
                </thead>
                <tbody>
                  {(hud.raidFinalBoard.length > 0 ? hud.raidFinalBoard : hud.scoreboard).map(
                    (row, idx) => (
                      <tr
                        key={row.id}
                        className={`border-b border-[#fff6d7]/10 ${
                          row.isSelf ? 'bg-[#ffcf6b]/18 text-[#fff7dd]' : 'text-[#dcebe2]'
                        }`}
                      >
                        <td className="py-2.5 font-mono-num font-black">
                          <span
                            className={
                              idx === 0
                                ? 'text-[#ffcf6b]'
                                : idx === 1
                                  ? 'text-[#e2e8f0]'
                                  : idx === 2
                                    ? 'text-[#f4a261]'
                                    : 'text-[#8ba6a3]'
                            }
                          >
                            #{idx + 1}
                          </span>
                        </td>
                        <td className="py-2.5 font-medium">
                          {row.squadId && (
                            <span
                              className="mr-1.5 font-mono-num text-xs font-bold"
                              style={{ color: SQUAD_META[row.squadId]?.color ?? '#83ebc1' }}
                            >
                              [{SQUAD_META[row.squadId]?.shortName}]
                            </span>
                          )}
                          {row.name}
                          {row.isSelf && <span className="ml-2 text-xs text-[#ffcf6b]">(你)</span>}
                          {row.isBot && <span className="ml-2 text-[11px] text-[#8ba6a3]">AI</span>}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-base font-black text-[#83ebc1]">
                          {row.score}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-xs text-[#b9d4cb]">
                          {row.pendingScore && row.pendingScore > 0 ? `+${row.pendingScore}` : '—'}
                        </td>
                        <td className="py-2.5 text-right font-mono-num font-semibold text-[#fff7dd]">
                          {row.kills}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-[#dcebe2]">
                          {row.headshots}
                        </td>
                        <td className="py-2.5 text-right font-mono-num text-[#b9d4cb]">
                          {row.deaths}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Hold-TAB / Mobile Tap Scoreboard */}
      {showScoreboard && !hud.buyMenuOpen && !hud.extractionSummary && hud.raidEndedCountdown === 0 && (
        <div
          className={`fixed left-1/2 top-1/2 z-40 w-[min(680px,94vw)] max-h-[82dvh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-[14px] border border-[#ffdfa9]/45 bg-[#092534]/96 p-4 sm:p-6 shadow-2xl ${
            isTouch ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#fff6d7]/18 pb-3">
            <div>
              <h3 className="font-serif-display text-base sm:text-lg font-black text-[#fff7dd]">
                {hud.gameMode === 'extraction'
                  ? '搜打撤实际积分排行'
                  : hud.gameMode === 'tdm'
                    ? '团队竞技排行'
                    : '个人混战排行'}{' '}
                · {hud.roomId} · {MAPS[hud.mapId].name}
              </h3>
              {hud.gameMode === 'extraction' && (
                <div className="mt-0.5 text-[11px] text-[#83ebc1]">
                  按已撤离入账的实际积分由高到低排名 · 本局剩余 {raidClock}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs font-mono-num">
              {hud.gameMode === 'tdm' && (
                <span className="font-bold">
                  <span className="text-[#78d2f2]">CT {hud.ctScore}</span>
                  <span className="mx-1.5 text-[#88a8a8]">:</span>
                  <span className="text-[#ffcf6b]">{hud.tScore} T</span>
                </span>
              )}
              <span className="text-[#b9d4cb]">{hud.scoreboard.length} 名参战单位</span>
              {isTouch && (
                <button
                  type="button"
                  onClick={onCloseScoreboard}
                  className="rounded-[7px] border border-[#ffcf6b]/60 bg-[#ffcf6b]/20 px-2.5 py-1 text-xs font-bold text-[#ffe093] cursor-pointer"
                >
                  关闭
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] border-collapse text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[#fff6d7]/16 text-xs text-[#b9d4cb]">
                <th className="py-2 font-medium">排名</th>
                <th className="py-2 font-medium">玩家名称</th>
                <th className="py-2 font-medium">
                  {hud.gameMode === 'extraction' ? '小队' : '阵营'}
                </th>
                <th className="py-2 font-medium">状态</th>
                <th className="py-2 text-right font-medium">
                  {hud.gameMode === 'extraction' ? '实际积分' : '积分'}
                </th>
                {hud.gameMode === 'extraction' && (
                  <th className="py-2 text-right font-medium">暂存</th>
                )}
                <th className="py-2 text-right font-medium">击杀</th>
                <th className="py-2 text-right font-medium">爆头</th>
                <th className="py-2 text-right font-medium">死亡</th>
              </tr>
            </thead>
            <tbody>
              {hud.scoreboard.map((row, idx) => (
                <tr
                  key={row.id}
                  className={`border-b border-[#fff6d7]/10 ${
                    row.isSelf ? 'bg-[#ffcf6b]/14 text-[#fff7dd]' : 'text-[#dcebe2]'
                  }`}
                >
                  <td className="py-2.5 font-mono-num font-bold">
                    <span
                      className={
                        idx === 0
                          ? 'text-[#ffcf6b]'
                          : idx === 1
                            ? 'text-[#e2e8f0]'
                            : idx === 2
                              ? 'text-[#f4a261]'
                              : 'text-[#8ba6a3]'
                      }
                    >
                      #{idx + 1}
                    </span>
                  </td>
                  <td className="py-2.5 font-medium">
                    {row.name}
                    {row.isSelf && <span className="ml-2 text-xs text-[#ffcf6b]">(你)</span>}
                  </td>
                  <td className="py-2.5 text-xs">
                    {hud.gameMode === 'extraction' && row.squadId ? (
                      <span
                        className="font-semibold"
                        style={{ color: SQUAD_META[row.squadId]?.color ?? '#83ebc1' }}
                      >
                        {row.isBot
                          ? `守卫 · ${SQUAD_META[row.squadId]?.shortName}`
                          : SQUAD_META[row.squadId]?.name}
                      </span>
                    ) : (
                      <span
                        className={
                          row.team === 'CT'
                            ? 'text-[#78d2f2] font-semibold'
                            : row.team === 'T'
                              ? 'text-[#ffcf6b] font-semibold'
                              : 'text-[#ff8566]'
                        }
                      >
                        {row.isBot ? `守卫 · ${row.team}` : row.team}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 text-xs text-[#b9d4cb]">
                    {row.alive ? '作战中' : '阵亡'}
                  </td>
                  <td
                    className={`py-2.5 text-right font-mono-num font-bold ${
                      row.score <= 0
                        ? hud.gameMode === 'extraction'
                          ? 'text-[#9cb6b4]'
                          : 'text-[#ff6846]'
                        : hud.gameMode === 'extraction'
                          ? 'text-[#83ebc1]'
                          : 'text-[#ffcf6b]'
                    }`}
                  >
                    {row.score}
                  </td>
                  {hud.gameMode === 'extraction' && (
                    <td className="py-2.5 text-right font-mono-num text-xs text-[#ffe093]">
                      {row.pendingScore && row.pendingScore > 0 ? `+${row.pendingScore}` : '—'}
                    </td>
                  )}
                  <td className="py-2.5 text-right font-mono-num font-semibold text-[#fff7dd]">
                    {row.kills}
                  </td>
                  <td className="py-2.5 text-right font-mono-num text-[#dcebe2]">
                    {row.headshots}
                  </td>
                  <td className="py-2.5 text-right font-mono-num text-[#b9d4cb]">{row.deaths}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </>
  );
}
