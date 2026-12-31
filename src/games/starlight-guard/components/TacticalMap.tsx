import { useState } from 'react';
import type { RadarBlip, StarlightHudSnapshot } from '../starlightTypes';
import './tacticalMap.css';

const ranges = [200, 580, 1200, 3600];
const colors = { blue: '#5ad9ff', red: '#ff776c', neutral: '#e8f3ff' };
const horizontal = (b: RadarBlip) => Math.hypot(b.x, b.z);
const slant = (b: RadarBlip) => Math.hypot(b.x, b.z, b.dy);
const bearing = (b: RadarBlip) => (Math.atan2(b.x, -b.z) * 180) / Math.PI;
function height(b: RadarBlip) {
  return Math.abs(b.dy) < 1 ? '同高度' : (b.dy > 0 ? '上方 ' : '下方 ') + Math.round(Math.abs(b.dy)) + ' m';
}

type PlotProps = {
  hud: StarlightHudSnapshot;
  range: number;
  selected?: string;
  inspect?: (id: string) => void;
};

export function RadarPlot({ hud, range, selected, inspect }: PlotProps) {
  const k = inspect ? 0.61 : 1;
  const clipId = inspect ? 'sg-map-disc' : 'sg-mini-disc';
  return (
    <svg className="sg-radar" viewBox="-65 -65 130 130" aria-label="战术雷达">
      <defs>
        <clipPath id={clipId}>
          <circle r="59" />
        </clipPath>
      </defs>
      <circle r="59" fill="#041323eb" stroke={hud.inEmpStorm ? '#c084fc' : '#accfee88'} strokeWidth=".45" />
      <g stroke="#9cddff44" strokeWidth=".32" fill="none">
        <circle r="39.33" />
        <circle r="19.67" />
        <path d="M-59 0H59M0-59V59" />
        <path d="M-43 -40L0 0L43 -40" fill="#569dd822" />
        <circle r="57" strokeDasharray=".5 2.49" strokeWidth="1.5" />
      </g>
      {hud.radarBlips.map((b) => {
        const d = horizontal(b);
        const edge = d > range;
        const point = b.kind === 'point';
        const base = b.kind.startsWith('base');
        const color = b.owner ? colors[b.owner] : '#ffd586';
        const x = (b.x * 59) / range,
          y = (b.z * 59) / range;
        if (b.kind === 'emp_zone')
          return (
            <g key={b.id} clipPath={`url(#${clipId})`}>
              <circle
                cx={x}
                cy={y}
                r={((b.radius ?? 0) * 59) / range}
                stroke="#b997fe"
                strokeWidth=".4"
                fill="#a855f733"
              />
            </g>
          );
        if (edge) {
          if (!point && !base && b.kind !== 'ping' && b.id !== selected) return null;
          return (
            <g
              key={b.id}
              transform={`rotate(${bearing(b)}) translate(0 -61) scale(${k})`}
              fill="none"
              stroke={b.id === selected ? 'white' : color}
              strokeWidth="1.2"
            >
              <path d="M-3 2L0 -1L3 2" />
            </g>
          );
        }
        const unit = b.kind.endsWith('ace') || b.kind.endsWith('trooper');
        const active = b.id === selected || (unit && d < range * 0.07 && b.kind.startsWith('enemy'));
        return (
          <g
            key={b.id}
            transform={`translate(${x} ${y}) scale(${k})`}
            fill={color}
            stroke="#021020"
            strokeWidth=".55"
            onClick={inspect ? () => inspect(b.id) : undefined}
            style={{ cursor: inspect ? 'pointer' : undefined }}
          >
            {inspect && <circle r="4.1" fill="transparent" stroke="none" />}
            {point ? (
              <text
                textAnchor="middle"
                fontWeight="bold"
                fontSize="9"
                y="3"
                strokeWidth="2"
                paintOrder="stroke"
              >
                {b.label}
              </text>
            ) : base ? (
              <rect x="-3" y="-3" width="6" height="6" stroke={color} strokeWidth="1" fill="#071727" />
            ) : b.kind.startsWith('shuttle') ? (
              <path d="M0 -4L3.8 3H-3.8Z" />
            ) : b.kind === 'battery' ? (
              <path d="M-2.8 -1H-1V-3H1V-1H2.8V2.3H-2.8Z" />
            ) : b.kind === 'crate' || b.kind === 'structure' ? (
              <path
                d="M0 -2.5L2.5 0L0 2.5L-2.5 0Z"
                fill={b.kind === 'crate' ? color : 'none'}
                stroke="#ffd586"
              />
            ) : unit ? (
              <circle r={b.kind.endsWith('ace') ? 2.7 : 1.65} />
            ) : (
              <circle r="3.3" stroke={b.kind === 'event' ? '#cc9fff' : color} strokeWidth="1.3" fill="none" />
            )}
            {unit && Math.abs(b.dy) > 15 && (
              <path
                d="M-2.2 -4L0 -6L2.2 -4"
                transform={b.dy < 0 ? 'rotate(180)' : undefined}
                stroke={color}
                fill="none"
                strokeWidth="1.1"
              />
            )}
            {active && (
              <circle
                r="6.4"
                fill="none"
                stroke={b.id === selected ? 'white' : color}
                strokeDasharray="7 3"
                strokeWidth=".8"
                pointerEvents="none"
              />
            )}
          </g>
        );
      })}
      <path
        d="M0 -5L3.5 4L0 2L-3.5 4Z"
        transform={`scale(${k})`}
        pointerEvents="none"
        fill="white"
        stroke="#144571"
      />
    </svg>
  );
}

export function TacticalMap({ hud, close }: { hud: StarlightHudSnapshot; close: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [id, select] = useState('');
  const contacts = hud.radarBlips
    .filter((b) => b.kind.startsWith('enemy'))
    .sort((a, b) => slant(a) - slant(b));
  const current = id ? hud.radarBlips.find((b) => b.id === id) : contacts[0];
  const change = (step: number) => setZoom((z) => Math.min(ranges.length - 1, Math.max(0, z + step)));
  const online = hud.connectionStatus === 'online';
  const stale = online && hud.snapshotAgeMs > 500;
  return (
    <section className="sg-chart" role="dialog" aria-label="战术地图" aria-modal="true">
      <header>
        <strong>战术地图</strong>
        <span className={stale ? 'is-late' : ''}>
          {online
            ? `RTT ${hud.latencyMs || '—'} ms · ${stale ? '同步延迟' : `快照 ${hud.snapshotHz || '—'} Hz`} · ${hud.snapshotAgeMs} ms 前`
            : hud.connectionStatus === 'local_fallback'
              ? '本地模拟'
              : '连接中…'}
        </span>
        <button onClick={close} aria-label="关闭战术地图">
          关闭 ×
        </button>
      </header>
      <div className="sg-chart-grid">
        <div className="sg-chart-plot" onWheel={(e) => change(Math.sign(e.deltaY))}>
          <small>机首方向 ↑</small>
          <RadarPlot hud={hud} range={ranges[zoom]} selected={current?.id} inspect={select} />
          <nav>
            <button aria-label="缩小" disabled={zoom === ranges.length - 1} onClick={() => change(1)}>
              −
            </button>
            <button onClick={() => setZoom(zoom === ranges.length - 1 ? 1 : ranges.length - 1)}>
              半径 {ranges[zoom]} m · {zoom === ranges.length - 1 ? '近域' : '全域'}
            </button>
            <button aria-label="放大" disabled={zoom === 0} onClick={() => change(-1)}>
              ＋
            </button>
          </nav>
        </div>
        <aside>
          <small>
            {hud.inEmpStorm ? 'EMP 干扰中' : id ? '选中目标' : '最近敌机'} ·{' '}
            {hud.playerTeam === 'blue' ? '蓝方' : '红方'}视角
          </small>
          {current ? (
            <>
              <h3 style={{ color: colors[current.owner ?? 'neutral'] }}>
                {current.label} · {Math.round(slant(current))} m
              </h3>
              <p>
                水平 {Math.round(horizontal(current))} m　{height(current)}
              </p>
              <p>
                {horizontal(current) < 1
                  ? '垂直方向'
                  : `向${bearing(current) < 0 ? '左' : '右'}转 ${Math.round(Math.abs(bearing(current)))}°`}
                {horizontal(current) > ranges[zoom] ? ' · 范围外' : ''}
              </p>
            </>
          ) : (
            <h3>{id ? '目标已丢失' : '暂无敌机信号'}</h3>
          )}
          <div className="sg-contacts">
            {id && <button onClick={() => select('')}>追踪最近敌机</button>}
            {contacts.slice(0, 5).map((b) => (
              <button key={b.id} aria-pressed={b.id === current?.id} onClick={() => select(b.id)}>
                <span>
                  {b.kind === 'enemy_ace' ? '机甲' : '小兵'} · {b.label}
                </span>{' '}
                {Math.round(slant(b))} m
              </button>
            ))}
          </div>
          <footer>
            大圆为机甲，小圆为小兵，尖角指示高低。边缘箭头只指方向。
            <br />□ 母港　▲ 运输艇　◆ 能源箱　凸 炮台
            <br />
            点击标记查看距离 · 对局继续进行
          </footer>
        </aside>
      </div>
    </section>
  );
}
