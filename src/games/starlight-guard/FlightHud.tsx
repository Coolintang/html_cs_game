import type { StarlightHudSnapshot } from './starlightTypes';
import { getUnitSpec, FORM_MODIFIERS } from './starlightTypes';
import type { StarlightEngine } from './StarlightEngine';
import {
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  TACTICAL_PING_LABELS,
  type QualityTier,
  type StationOperationalState,
  type TacticalPingKind,
} from '../../shared/starlightProtocol';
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

const STATION_STATE_LABELS: Record<StationOperationalState, string> = {
  neutral: '中立',
  capturing: '占领中',
  contested: '争夺',
  captured: '就绪',
  mining: '采矿',
  refining: '精炼',
  loading: '装船',
  dispatching: '启航',
  damaged: '受损',
  repairing: '抢修',
};

const PING_BTNS: Array<{ key: string; kind: TacticalPingKind }> = [
  { key: '1', kind: 'attack' },
  { key: '2', kind: 'defend' },
  { key: '3', kind: 'escort' },
  { key: '4', kind: 'repair' },
  { key: '5', kind: 'rally' },
];

const QUALITY_LABELS: Array<{ tier: QualityTier; label: string }> = [
  { tier: 'low', label: '低' },
  { tier: 'medium', label: '中' },
  { tier: 'high', label: '高' },
];

const CONN_LABELS: Record<StarlightHudSnapshot['connectionStatus'], string> = {
  online: '联机同步',
  connecting: '连接中',
  reconnecting: '重连中',
  local_fallback: '单机模拟',
};

function Gauge({
  label,
  value,
  max,
  color,
  suffix,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  suffix?: string;
}) {
  return (
    <div className="sg-gauge" style={{ color }}>
      <span>{label}</span>
      <i>
        <b style={{ width: Math.min(100, (100 * value) / Math.max(1, max)) + '%' }} />
      </i>
      <strong>
        {value}
        {suffix ?? ''}
      </strong>
    </div>
  );
}

function Radar({ hud }: { hud: StarlightHudSnapshot }) {
  return (
    <div className="sg-radar-wrap">
      <svg className="sg-radar" viewBox="-65 -65 130 130" aria-label="战术雷达">
        <circle r="59" fill="#03101ed6" stroke={hud.inEmpStorm ? '#c084fc' : '#accfee75'} />
        <g fill="none" stroke={hud.inEmpStorm ? '#a855f755' : '#9cddff45'} strokeWidth=".7">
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
            b.kind === 'base_blue' || b.kind === 'shuttle_blue'
              ? colors.blue
              : b.kind === 'base_red' || b.kind === 'shuttle_red'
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
              ) : b.kind === 'shuttle_blue' || b.kind === 'shuttle_red' ? (
                <polygon points="0,-3.6 3.2,2.8 -3.2,2.8" fill={blipColor} stroke="#020617" strokeWidth="0.7" />
              ) : b.kind === 'crate' ? (
                <rect x="-2.4" y="-2.4" width="4.8" height="4.8" fill="#fbbf24" stroke="#020617" strokeWidth="0.6" />
              ) : b.kind === 'event' ? (
                <circle r="4.2" fill="none" stroke="#c084fc" strokeWidth="1.4" />
              ) : b.kind === 'ping' ? (
                <circle r="3.4" fill="none" stroke="#38bdf8" strokeWidth="1.3" />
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
      <div className="sg-radar-meta">
        <span>{hud.inEmpStorm ? 'EMP 干扰区' : `${hud.fps} FPS`}</span>
        <div className="sg-quality-row" role="group" aria-label="画质档位">
          {QUALITY_LABELS.map((q) => (
            <button
              key={q.tier}
              type="button"
              className={hud.qualityTier === q.tier ? 'sg-q-active' : ''}
              onClick={() => undefined}
              style={{ display: 'none' }}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function formatClock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return [Math.floor(safe / 60), safe % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

export function FlightHud({ hud: h, engine, collapsed, toggle, hangar, exit }: Controls) {
  const unit = getUnitSpec(h.chassisId);
  const remainClock = formatClock(h.timeRemainingSec);
  const mod = FORM_MODIFIERS[h.form];
  const bluePct = Math.min(100, Math.round((h.blueEnergy / Math.max(1, h.targetEnergy)) * 100));
  const redPct = Math.min(100, Math.round((h.redEnergy / Math.max(1, h.targetEnergy)) * 100));
  const myFactionEnergy = h.playerTeam === 'blue' ? h.blueEnergy : h.redEnergy;
  const activeShuttleCount = h.shuttles.filter((s) => s.status === 'en_route' || s.status === 'loading').length;

  return (
    <div
      className={'sg-flight' + (collapsed ? ' sg-compact' : '') + (h.cameraMode === 'first' ? ' sg-visor' : '')}
    >
      {/* Top-Left Identity, Room & Remaining Match Clock */}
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
            {h.playerName} · {h.playerTeam === 'blue' ? '蓝方' : '红方'} · {h.roleLabel}
          </small>
          <small className="sg-net-line">
            房间 {h.roomId} · {CONN_LABELS[h.connectionStatus]} · {h.onlinePlayers} 人
            {h.connectionStatus === 'online' ? ` · ${h.latencyMs}ms` : ''}
          </small>
        </div>
        <div className="sg-clock-box">
          <time className={h.timeRemainingSec <= 60 ? 'sg-clock-urgent' : ''}>{remainClock}</time>
          <small>目标 {h.targetEnergy}</small>
        </div>
      </div>

      {/* Top-Center Resource War Scoreboard & 3 Floating Industrial Stations */}
      <div className="sg-score-wrap">
        <div className="sg-energy-row">
          <div className="sg-faction-meter sg-faction-blue">
            <div className="sg-faction-head">
              <strong>{h.blueEnergy}</strong>
              <small>
                蓝方入库 · 运输 {h.blueShuttlesDelivered} 班
              </small>
            </div>
            <div className="sg-energy-track">
              <div className="sg-energy-fill" style={{ width: `${bluePct}%`, background: colors.blue }} />
            </div>
          </div>

          <div className="sg-score">
            {h.points.map((p) => {
              const stockPct = Math.round((p.stock / Math.max(1, p.stockCap)) * 100);
              const hpPct = Math.round((p.hp / Math.max(1, p.maxHp)) * 100);
              const stateText =
                p.lockTimer > 0
                  ? `锁 ${p.lockTimer}s`
                  : p.state === 'damaged'
                    ? `受损 ${hpPct}%`
                    : p.state === 'loading'
                      ? `装船 ${Math.round(p.loadProgress * 100)}%`
                      : p.contested
                        ? '争夺暂停'
                        : `${STATION_STATE_LABELS[p.state]} ${stockPct}%`;
              return (
                <div
                  className={
                    'sg-objective' +
                    (p.lockTimer > 0 ? ' sg-locked' : '') +
                    (p.state === 'damaged' ? ' sg-damaged' : '')
                  }
                  key={p.id}
                  style={{ color: colors[p.contested ? 'gold' : p.owner] }}
                  title={`${p.name} (${p.moduleLabel}) · 库存 ${Math.round(p.stock)}/${p.stockCap} · 结构 ${Math.round(p.hp)}/${p.maxHp}`}
                >
                  <div className="sg-obj-top">
                    <span>{p.id}</span>
                    {p.activeShuttleId && <em className="sg-shuttle-tag">运</em>}
                  </div>
                  <i
                    style={{
                      width: Math.abs(p.progress) + '%',
                      background: p.progress < 0 ? colors.red : colors.blue,
                    }}
                  />
                  <b className="sg-obj-stock" style={{ width: `${stockPct}%` }} />
                  <small>{stateText}</small>
                </div>
              );
            })}
          </div>

          <div className="sg-faction-meter sg-faction-red">
            <div className="sg-faction-head">
              <small>
                运输 {h.redShuttlesDelivered} 班 · 红方入库
              </small>
              <strong>{h.redEnergy}</strong>
            </div>
            <div className="sg-energy-track sg-energy-track-red">
              <div className="sg-energy-fill" style={{ width: `${redPct}%`, background: colors.red }} />
            </div>
          </div>
        </div>

        {/* Dynamic Space Event or Tactical Status Strip */}
        {h.activeEvent ? (
          <div className={'sg-event-banner ' + (h.activeEvent.phase === 'telegraph' ? 'sg-event-warn' : 'sg-event-live')}>
            <span className="sg-event-phase">
              {h.activeEvent.phase === 'telegraph' ? '事件预警' : '星域事件生效'}
            </span>
            <b>{h.activeEvent.title}</b>
            <span>{h.activeEvent.subtitle}</span>
            <strong>{Math.ceil(h.activeEvent.timeRemaining)}s</strong>
          </div>
        ) : (
          <div className="sg-mission">
            {h.killBanner ||
              (h.inEmpStorm
                ? '警告：处于 EMP 离子风暴内 · 雷达受扰且散热速率下降 45%'
                : activeShuttleCount > 0
                  ? `当前 ${activeShuttleCount} 艘运输艇执行航运 · 护航友方或拦截敌方掉落货箱`
                  : h.inFriendlyBase
                    ? `${h.playerTeam === 'blue' ? '蓝方' : '红方'}母舰修复区 · 占领资源站开采并护送运输艇入库`
                    : `下一星域动态事件倒计时 ${Math.ceil(h.nextEventCountdown)}s · 优先占领并护航运输艇`)}
          </div>
        )}
      </div>

      {/* Top-Right Tactical Radar + Quality Selector */}
      <div className="sg-top-right">
        <Radar hud={h} />
        <div className="sg-quality-bar">
          <span className="sg-fps-readout">{h.fps} FPS</span>
          {QUALITY_LABELS.map((q) => (
            <button
              key={q.tier}
              type="button"
              className={h.qualityTier === q.tier ? 'sg-q-active' : ''}
              onClick={() => engine?.setQualityTier(q.tier)}
              title={`切换至${q.label}画质`}
            >
              {q.label}
            </button>
          ))}
        </div>
      </div>

      {/* Left Comms, Faction Support Upgrades & Tactical Pings */}
      <div className="sg-comms">
        <div>
          积分 <b>{h.credits}</b>　太空兵 <b>{h.trooperKills}</b>　王牌 <b>{h.aceKills}</b>　货箱/航运{' '}
          <b>{h.shuttles.length}/{h.crates.length}</b>
        </div>

        {/* In-Match Faction Support Upgrades */}
        <div className="sg-support-strip">
          {h.factionUpgrades.map((u) => {
            const cfg = STARLIGHT_FACTION_UPGRADE_CONFIG[u.id];
            const cooling = u.teamCooldown;
            const active = u.activeRemaining > 0;
            const canAfford = myFactionEnergy >= cfg.cost + cfg.minVaultReserve;
            return (
              <button
                key={u.id}
                type="button"
                className={
                  'sg-support-btn' +
                  (active ? ' sg-support-active' : '') +
                  (!active && (cooling > 0 || !canAfford) ? ' sg-support-dim' : '')
                }
                disabled={active || cooling > 0 || !canAfford}
                onClick={() => engine?.activateFactionUpgrade(u.id)}
                title={`${u.name}（消耗阵营库 ${cfg.cost}，需保留 ${cfg.minVaultReserve} 战略底库）：${u.description}`}
              >
                <b>{u.name}</b>
                <small>
                  {active
                    ? `${Math.ceil(u.activeRemaining)}s`
                    : cooling > 0
                      ? `CD ${Math.ceil(cooling)}s`
                      : `-${cfg.cost}`}
                </small>
              </button>
            );
          })}
        </div>

        {/* Teammate Tactical Ping Strip */}
        <div className="sg-ping-strip">
          {PING_BTNS.map((p) => (
            <button
              key={p.kind}
              type="button"
              onClick={() => engine?.sendTacticalPing(p.kind)}
              title={`按 ${p.key} 发送战术标记：${TACTICAL_PING_LABELS[p.kind]}`}
            >
              <kbd>{p.key}</kbd>
              {TACTICAL_PING_LABELS[p.kind]}
            </button>
          ))}
        </div>

        {h.killFeed.slice(0, 3).map((m) => (
          <p key={m.id} style={{ color: colors[m.accent] }}>
            {m.text}
          </p>
        ))}
      </div>

      {/* Bottom-Left Chassis Vitality & Role Skill */}
      <div className="sg-port">
        <div className="sg-unit">
          <svg width="35" viewBox="0 0 44 34" fill="currentColor">
            <path d="M0 4L16 11L20 19L6 13ZM44 4L28 11L24 19L38 13ZM8 17L19 22L22 31L25 22L36 17L22 34Z" />
            <path fill="white" d="M22 0L26 10L22 17L18 10Z" />
          </svg>
          <div>
            <small>
              {unit.code} / {mod.label}
              {h.transformPhase === 'entering' || h.transformPhase === 'exiting'
                ? ' · 变形中'
                : h.transformCooldown > 0
                  ? ` · 冷却 ${h.transformCooldown.toFixed(1)}s`
                  : ''}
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
          title="按 F 释放战甲专属职能技能"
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

      {/* Bottom-Right Flight Telemetry & Dual Heat (Weapon + Chassis) */}
      <div className="sg-starboard">
        {(h.chassisOverheated ||
          (!h.overheated && (h.weaponHeat > 68 || h.chassisHeat > 70 || h.ventGlow > 0.15))) && (
          <span className={h.ventGlow > 0.15 ? 'sg-temperature sg-cooling' : 'sg-temperature'}>
            {h.ventGlow > 0.15
              ? '紧急散热喷流'
              : h.chassisOverheated
                ? '机体过热 · 锁推进/变形'
                : h.weaponHeat > 82
                  ? '炮管即将过热'
                  : '热负荷偏高'}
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
        <Gauge
          label="炮热"
          value={h.weaponHeat}
          max={100}
          color={h.overheated || h.weaponHeat > 72 ? colors.red : colors.gold}
          suffix="%"
        />
        <Gauge
          label="机热"
          value={h.chassisHeat}
          max={100}
          color={h.chassisOverheated || h.chassisHeat > 74 ? colors.red : '#a78bfa'}
          suffix="%"
        />
      </div>

      {/* Bottom-Center Collapsible Command Dock */}
      <div className="sg-nav">
        {!collapsed && (
          <>
            {!h.pointerLocked && (
              <button className="sg-hint" onClick={() => engine?.requestPointerLock()}>
                点击画面锁定视角　·　按住左键射击　·　按 E 抢修资源站/运输艇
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
              <button onClick={() => engine?.triggerEngineerRepair()} title="抢修附近受损资源站或友方运输艇">
                <kbd>E</kbd>抢修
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
            <small className="sg-keys">
              WASD 移动 · 空格/C 升降 · Shift 加力 · Q 变形 · F 技能 · E 抢修 · R 散热 · 1-5/T 战术标记
            </small>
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
