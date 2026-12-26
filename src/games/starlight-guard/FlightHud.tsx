import type { StarlightHudSnapshot } from './starlightTypes';
import { getUnitSpec, FORM_MODIFIERS } from './starlightTypes';
import type { StarlightEngine } from './StarlightEngine';
import './flight.css';

type Controls = {
  hud: StarlightHudSnapshot;
  engine: StarlightEngine | null;
  collapsed: boolean;
  toggle: () => void;
  hangar: () => void;
  exit: () => void;
};

const colors = { blue: '#68e0ff', red: '#ff776c', neutral: '#e4edff', gold: '#ffca78', cyan: '#8effde' };
const propulsion = { drift: '滑行', spooling: '预热', cruise: '巡航', afterburner: '加力' };

function Gauge({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="sg-gauge" style={{ color }}>
      <span>{label}</span>
      <i>
        <b style={{ width: Math.min(100, (100 * value) / max) + '%' }} />
      </i>
      <strong>{value}</strong>
    </div>
  );
}

function Radar({ hud }: { hud: StarlightHudSnapshot }) {
  return (
    <svg className="sg-radar" viewBox="-65 -65 130 130" aria-label="战术雷达">
      <circle r="59" fill="#03101ed6" stroke="#accfee75" />
      <g fill="none" stroke="#9cddff45" strokeWidth=".7">
        <circle r="39" />
        <circle r="19" />
        <path d="M-59 0H59M0-59V59" />
        <path d="M-44 -39L0 0L44 -39" fill="#569dd82a" />
        <circle r="55" strokeDasharray="1 6.2" strokeWidth="3" />
      </g>
      {hud.radarBlips.map((b, i) => {
        const allyColor = colors[hud.playerTeam];
        const enemyColor = colors[hud.playerTeam === 'blue' ? 'red' : 'blue'];
        const blipColor =
          b.kind === 'base_blue'
            ? colors.blue
            : b.kind === 'base_red'
              ? colors.red
              : b.kind.startsWith('enemy')
                ? enemyColor
                : allyColor;
        return (
          <g key={i} transform={`translate(${b.x * 57},${b.z * 57})`}>
            {b.kind === 'point' ? (
              <text
                fill={colors[b.owner ?? 'neutral']}
                fontWeight="bold"
                fontSize="10"
                textAnchor="middle"
                y="3"
                stroke="#03101e"
                strokeWidth="2.5"
                paintOrder="stroke"
              >
                {b.label}
              </text>
            ) : b.kind.startsWith('base') ? (
              <rect x="-3" y="-3" width="6" height="6" stroke={blipColor} fill="none" />
            ) : b.kind === 'structure' ? (
              <polygon points="0,-2.3 2.3,0 0,2.3 -2.3,0" fill="#fbbf24" />
            ) : (
              <circle r={b.kind.endsWith('ace') ? 2.3 : 1.35} fill={blipColor} />
            )}
          </g>
        );
      })}
      <path d="M0 -6L4 5L0 3L-4 5Z" fill="white" stroke="#144571" />
    </svg>
  );
}

export function formatClock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)].map((v) => String(v).padStart(2, '0')).join(':');
}

export function FlightHud({ hud: h, engine, collapsed, toggle, hangar, exit }: Controls) {
  const unit = getUnitSpec(h.chassisId);
  const clock = formatClock(h.elapsedSec);
  const mod = FORM_MODIFIERS[h.form];
  return (
    <div
      className={'sg-flight' + (collapsed ? ' sg-compact' : '') + (h.cameraMode === 'first' ? ' sg-visor' : '')}
    >
      <div className="sg-id">
        <button onClick={exit} title="返回平台" aria-label="返回平台">
          <svg viewBox="0 0 36 36" width="34" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M30 3H11L2 12V33H25L34 24V3Z" opacity=".45" />
            <path d="M19 11L12 18L19 25M12 18H26" />
          </svg>
        </button>
        <div>
          <b>星空守卫</b>
          <small style={{ color: colors[h.playerTeam] }}>
            {h.playerName} · {h.playerTeam === 'blue' ? '蓝方' : '红方'}
          </small>
        </div>
        <time>{clock}</time>
      </div>
      <div className="sg-score">
        <strong style={{ color: colors.blue }}>
          {h.bluePointsHeld}
          <small>
            兵力 {h.blueAliveTroopers + h.blueAliveAces + (h.playerTeam === 'blue' && h.respawnTimer <= 0 ? 1 : 0)}
          </small>
        </strong>
        {h.points.map((p) => (
          <div
            className={'sg-objective' + (p.lockTimer > 0 ? ' sg-locked' : '')}
            key={p.id}
            style={{ color: colors[p.contested ? 'gold' : p.owner] }}
          >
            <span>{p.id}</span>
            <i
              style={{ width: Math.abs(p.progress) + '%', background: p.progress < 0 ? colors.red : colors.blue }}
            />
            <small>
              {p.lockTimer > 0
                ? `锁 ${p.lockTimer}s`
                : p.contested
                  ? '争夺'
                  : p.blueCount + ' / ' + p.redCount}
            </small>
          </div>
        ))}
        <strong style={{ color: colors.red }}>
          {h.redPointsHeld}
          <small>
            兵力 {h.redAliveTroopers + h.redAliveAces + (h.playerTeam === 'red' && h.respawnTimer <= 0 ? 1 : 0)}
          </small>
        </strong>
      </div>
      <div className="sg-mission">
        {h.killBanner ||
          (h.inFriendlyBase
            ? `${h.playerTeam === 'blue' ? '蓝方' : '红方'}母舰修复区　·　占领全部三座据点`
            : '占领全部三座据点 · 机甲主力占点')}
      </div>
      <Radar hud={h} />
      <div className="sg-comms">
        <div>
          积分 <b>{h.credits}</b>　太空兵 <b>{h.trooperKills}</b>　王牌 <b>{h.aceKills}</b>　设施{' '}
          <b>
            {h.structuresDestroyed}/{h.structuresTotal}
          </b>
        </div>
        {h.killFeed.slice(0, 3).map((m) => (
          <p key={m.id} style={{ color: colors[m.accent] }}>
            {m.text}
          </p>
        ))}
      </div>
      <div className="sg-port">
        <div className="sg-unit">
          <svg width="35" viewBox="0 0 44 34" fill="currentColor">
            <path d="M0 4L16 11L20 19L6 13ZM44 4L28 11L24 19L38 13ZM8 17L19 22L22 31L25 22L36 17L22 34Z" />
            <path fill="white" d="M22 0L26 10L22 17L18 10Z" />
          </svg>
          <div>
            <small>
              {unit.code}　/　{mod.label}
            </small>
            <b>{unit.name}</b>
          </div>
        </div>
        <Gauge label="护盾" value={h.shield} max={h.maxShield} color={colors.blue} />
        <Gauge label="装甲" value={h.hp} max={h.maxHp} color={h.hp < h.maxHp * 0.3 ? colors.red : '#f0f7ff'} />
        <button
          type="button"
          className={
            'sg-skill-bar' +
            (h.skillReady ? ' sg-skill-ready' : '') +
            (h.skillActiveTimer > 0 ? ' sg-skill-active' : '')
          }
          style={{ color: h.skillAccentCss }}
          onClick={() => engine?.activateSkill()}
          title="按 F 释放战甲专属技能"
        >
          <span className="sg-skill-head">
            <kbd>F</kbd>
            <b>{h.skillName}</b>
            <small>{h.skillTag}</small>
            <strong>
              {h.skillActiveTimer > 0
                ? `${h.skillActiveTimer.toFixed(1)}s`
                : h.skillReady
                  ? '就绪'
                  : `${h.skillKills}/${h.skillKillsRequired}`}
            </strong>
          </span>
          <i>
            <b
              style={{
                width:
                  (h.skillActiveTimer > 0
                    ? Math.min(100, (100 * h.skillActiveTimer) / Math.max(0.1, h.skillDuration))
                    : Math.min(100, (100 * h.skillKills) / Math.max(1, h.skillKillsRequired))) + '%',
              }}
            />
          </i>
        </button>
      </div>
      <div className="sg-starboard">
        {!h.overheated && (h.weaponHeat > 68 || h.barrelGlow > 0.8 || h.hullGlow > 0.8 || h.ventGlow > 0.15) && (
          <span className={h.ventGlow > 0.15 ? 'sg-temperature sg-cooling' : 'sg-temperature'}>
            {h.ventGlow > 0.15 ? '冷却喷流' : h.weaponHeat > 82 ? '即将过热' : h.hullGlow > 0.8 ? '机体高温' : '炮管升温'}
            {h.ventGlow <= 0.15 && (
              <kbd>{h.ventCooldown > 0 ? `R ${h.ventCooldown.toFixed(1)}s` : 'R 散热'}</kbd>
            )}
          </span>
        )}
        <div className="sg-speed">
          <small>
            {propulsion[h.propulsionState]}　高度 {h.altitude} m
          </small>
          <b>{String(h.speed).padStart(3, '0')}</b> m/s
        </div>
        <Gauge label="能量" value={h.energy} max={h.maxEnergy} color={colors.cyan} />
        <Gauge label="炮热" value={h.weaponHeat} max={100} color={h.weaponHeat > 72 ? colors.red : colors.gold} />
      </div>
      <div className="sg-nav">
        {!collapsed && (
          <>
            {!h.pointerLocked && (
              <button className="sg-hint" onClick={() => engine?.requestPointerLock()}>
                点击画面锁定视角　·　按住左键阶段连射
              </button>
            )}
            <div className="sg-actions">
              <button onClick={() => engine?.toggleForm()}>
                <kbd>Q</kbd>
                {h.form === 'mecha' ? '变战舰' : '变战甲'}
              </button>
              <button
                className={h.skillReady ? 'sg-skill-btn-ready' : ''}
                style={h.skillReady || h.skillActiveTimer > 0 ? { color: h.skillAccentCss } : undefined}
                onClick={() => engine?.activateSkill()}
              >
                <kbd>F</kbd>
                {h.skillActiveTimer > 0
                  ? `${h.skillTag} ${h.skillActiveTimer.toFixed(1)}s`
                  : h.skillReady
                    ? `释放 ${h.skillTag}`
                    : `${h.skillTag} ${h.skillKills}/${h.skillKillsRequired}`}
              </button>
              <button onClick={hangar}>
                <kbd>B</kbd>机库
              </button>
              <button onClick={() => engine?.warpToFriendlyBase()}>
                <kbd>G</kbd>返航
              </button>
              <button onClick={() => engine?.toggleCameraMode()}>
                <kbd>V</kbd>
                {h.cameraMode === 'first' ? '追尾' : '座舱'}
              </button>
              <button onClick={() => engine?.toggleMute()}>
                <kbd>M</kbd>
                {h.muted ? '开声音' : '静音'}
              </button>
            </div>
            <small className="sg-keys">WASD 移动　空格 上升　C 下沉　Shift 加力　Q/右键 变形　F 技能　R 散热</small>
          </>
        )}
        <button className="sg-fold" onClick={toggle} aria-label={collapsed ? '展开面板' : '收起面板'}>
          {collapsed ? '＋' : '−'} H
        </button>
      </div>
      {h.cameraMode === 'first' && (
        <svg className="sg-glass" viewBox="0 0 1000 500" preserveAspectRatio="none" fill="none">
          <path d="M-10 80L87 305L245 500H-10ZM1010 80L913 305L755 500H1010Z" fill="#04111d88" />
          <path d="M0 110L87 305L245 500M1000 110L913 305L755 500" stroke="#0e1928" strokeWidth="16" />
          <path d="M0 90L94 302L258 500M1000 90L906 302L742 500" stroke="#b0e6ff88" strokeWidth="1.5" />
          <path d="M338 203V297M662 203V297" stroke="#e4faffad" strokeWidth="5" strokeDasharray="1 8" />
        </svg>
      )}
    </div>
  );
}
