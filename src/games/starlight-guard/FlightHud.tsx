import { RAGE } from '../../shared/starlight/combatStyles';
import { useState } from 'react';
import type { StarlightHudSnapshot } from './starlightTypes';
import { getUnitSpec, FORM_MODIFIERS } from './starlightTypes';
import type { StarlightEngine } from './StarlightEngine';
import {
  activeWeapon, STARLIGHT_FACTION_UPGRADE_CONFIG,
  STARLIGHT_MECHA_MODULES,
  TACTICAL_PING_LABELS,
  type AiDifficulty,
  type QualityTier,
  type StationOperationalState,
  type TacticalPingKind,
} from '../../shared/starlightProtocol';
import './flight.css';

type Controls = {
  hud: StarlightHudSnapshot;
  engine: StarlightEngine | null;
  collapsed: boolean;
  touchControlsActive?: boolean;
  markersVisible?: boolean;
  onToggleMarkers?: () => void;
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

const AI_DIFF_LABELS: Record<AiDifficulty, string> = {
  normal: '普通AI',
  elite: '精英AI',
  ace: '王牌AI',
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
  online: '权威同步',
  connecting: '连接中',
  reconnecting: '重连中',
  local_fallback: '单机权威',
};

function Gauge({
  label,
  value,
  max,
  color,
  suffix,
  displayText,
}: {
  label: string;
  value: number;
  max: number;
  color: string;
  suffix?: string;
  displayText?: string;
}) {
  return (
    <div className="sg-gauge" style={{ color }}>
      <span>{label}</span>
      <i>
        <b style={{ width: Math.min(100, (100 * value) / Math.max(1, max)) + '%' }} />
      </i>
      <strong>{displayText ?? `${value}${suffix ?? ''}`}</strong>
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
              {b.kind === 'emp_zone' ? (
                <circle
                  r={Math.max(8, Math.min(28, (b.radius ?? 0.25) * 57))}
                  fill="#a855f724"
                  stroke="#c084fc88"
                  strokeDasharray="3 2"
                  strokeWidth="1"
                />
              ) : b.kind === 'point' ? (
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
    </div>
  );
}

export function formatClock(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return [Math.floor(safe / 60), safe % 60].map((v) => String(v).padStart(2, '0')).join(':');
}

export function FlightHud({
  hud: h,
  engine,
  collapsed,
  touchControlsActive = false,
  markersVisible = true,
  onToggleMarkers,
  toggle,
  hangar,
  exit,
}: Controls) {
  const [logChannel, setLogChannel] = useState<'all' | 'global' | 'team'>('all');
  const [confirm, setConfirm] = useState<{id:string;until:number} | null>(null);
  const unit = getUnitSpec(h.chassisId);
  const gun = activeWeapon(h.chassisId, h.form);
  const blade = h.form === 'mecha' && h.chassisId === 'zephyr-rx07';
  const rage = h.chassisId === 'zephyr-rx07' && h.skillActiveTimer > 0;
  const remainClock = formatClock(h.timeRemainingSec);
  const mod = FORM_MODIFIERS[h.form];
  const activeModSpec = STARLIGHT_MECHA_MODULES[h.moduleId];
  const bluePct = Math.min(100, Math.round((h.blueEnergy / Math.max(1, h.targetEnergy)) * 100));
  const redPct = Math.min(100, Math.round((h.redEnergy / Math.max(1, h.targetEnergy)) * 100));
  const myFactionEnergy = h.playerTeam === 'blue' ? h.blueEnergy : h.redEnergy;
  const activeShuttleCount = h.shuttles.filter((s) => s.status === 'en_route' || s.status === 'loading').length;
  const topBroadcast = h.broadcasts[0] ?? null;

  return (
    <div
      className={
        'sg-flight' +
        (collapsed ? ' sg-compact' : '') +
        (h.cameraMode === 'first' ? ' sg-visor' : '') +
        (touchControlsActive ? ' sg-touch-active' : '')
      }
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
          <b>星空守卫 · 远航战线</b>
          <small style={{ color: colors[h.playerTeam] }}>
            {h.playerName} · {h.playerTeam === 'blue' ? '蓝方' : '红方'} · {h.roleLabel}
          </small>
          <small className="sg-net-line">
            房间 {h.roomId} · {CONN_LABELS[h.connectionStatus]} · {h.onlinePlayers}人 · {AI_DIFF_LABELS[h.aiDifficulty]}
            {h.connectionStatus === 'online' ? ` · ${h.latencyMs}ms` : ''}
          </small>
        </div>
        <div className="sg-clock-box">
          <time className={h.timeRemainingSec <= 60 ? 'sg-clock-urgent' : ''}>{remainClock}</time>
          <small>目标 {h.targetEnergy}</small>
        </div>
      </div>

      {/* Top-Center Resource War Scoreboard, Stations, Events & Command Broadcast */}
      <div className="sg-score-wrap">
        <div className="sg-energy-row">
          <div className="sg-faction-meter sg-faction-blue">
            <div className="sg-faction-head">
              <strong>{h.blueEnergy}</strong>
              <small>蓝方入库 · 运输 {h.blueShuttlesDelivered} 班</small>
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
              <small>运输 {h.redShuttlesDelivered} 班 · 红方入库</small>
              <strong>{h.redEnergy}</strong>
            </div>
            <div className="sg-energy-track sg-energy-track-red">
              <div className="sg-energy-fill" style={{ width: `${redPct}%`, background: colors.red }} />
            </div>
          </div>
        </div>

        {h.guide && <div className="sg-route">
          <button onClick={() => engine?.warpToFriendlyBase()}><b>G</b> {h.guide.home}</button>
          <button onClick={() => engine?.useGate()}><b>J</b> {h.guide.gate}</button>
          {h.guide.warning && <strong className={h.guide.danger ? 'sg-danger' : ''}>{h.guide.warning}</strong>}
        </div>}
        {/* Dynamic Space Event or Authoritative Command Broadcast */}
        {h.activeEvent ? (
          <div className={'sg-event-banner ' + (h.activeEvent.phase === 'telegraph' ? 'sg-event-warn' : 'sg-event-live')}>
            <span className="sg-event-phase">
              {h.activeEvent.phase === 'telegraph' ? '事件预警' : '星域事件生效'}
            </span>
            <b>{h.activeEvent.title}</b>
            <span>{h.activeEvent.subtitle}</span>
            <strong>{Math.ceil(h.activeEvent.timeRemaining)}s</strong>
          </div>
        ) : topBroadcast ? (
          <div className={`sg-broadcast sg-broadcast-${topBroadcast.priority}`}>
            <span className="sg-broadcast-tag">指挥频道</span>
            <b>{topBroadcast.text}</b>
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

      {/* Top-Right Tactical Radar, Sensor Readout & Quality Selector */}
      <div className="sg-top-right">
        <Radar hud={h} />
        <div className="sg-quality-bar">
          <span className="sg-fps-readout">
            {h.inEmpStorm ? 'EMP干扰' : `侦测 ${h.spottedEnemyCount}`} · {h.fps}FPS
          </span>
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

      {/* Left Comms, Active Tactical Mission, Faction Support Upgrades & Pings */}
      <div className="sg-comms">
        <div>
          可用积分 <b>{h.credits}</b>　击毁 <b>{h.totalKills}</b>　占点 <b>{h.captures}</b>　航运/货箱{' '}
          <b>
            {h.shuttles.length}/{h.crates.length}
          </b>
        </div>

        {/* Dynamic Tactical Mission Card (Awards In-Match Credits Only) */}
        {h.activeMission && (
          <div className="sg-tac-mission">
            <div className="sg-tac-head">
              <span>战术任务 · {h.activeMission.title}</span>
              <strong>+{h.activeMission.rewardCredits} 积分</strong>
            </div>
            <small>{h.activeMission.subtitle}</small>
            <div className="sg-tac-bar">
              <div
                style={{
                  width: `${Math.min(100, Math.round(h.activeMission.progress * 100))}%`,
                }}
              />
            </div>
          </div>
        )}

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
                onClick={() => {
                  if (myFactionEnergy >= h.targetEnergy * 0.8 &&
                      !(confirm?.id === u.id && confirm.until > performance.now())) {
                    setConfirm({id:u.id,until:performance.now()+3500});
                    return;
                  }
                  setConfirm(null);
                  engine?.activateFactionUpgrade(u.id);
                }}
                title={`${u.name}（消耗阵营库 ${cfg.cost}，需保留 ${cfg.minVaultReserve} 战略底库，使用后剩余 ${myFactionEnergy - cfg.cost}）：${u.description}`}
              >
                <b>{confirm?.id === u.id && confirm.until > performance.now()
                  ? `确认？余${myFactionEnergy - cfg.cost}` : u.name}</b>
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

        {/* Categorized Combat Log: Global Broadcasts vs Faction-Private Comms */}
        <div className="sg-log-box">
          <div className="sg-log-tabs" role="tablist" aria-label="战斗日志频道">
            <button
              type="button"
              role="tab"
              aria-selected={logChannel === 'all'}
              className={logChannel === 'all' ? 'sg-log-tab-active' : ''}
              onClick={() => setLogChannel('all')}
            >
              全部
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={logChannel === 'global'}
              className={logChannel === 'global' ? 'sg-log-tab-active' : ''}
              onClick={() => setLogChannel('global')}
            >
              全局播报
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={logChannel === 'team'}
              className={
                'sg-log-tab-team-' +
                h.playerTeam +
                (logChannel === 'team' ? ' sg-log-tab-active' : '')
              }
              onClick={() => setLogChannel('team')}
            >
              {h.playerTeam === 'blue' ? '蓝方频道' : '红方频道'}
            </button>
          </div>
          <div className="sg-log-list">
            {h.killFeed
              .filter((m) =>
                logChannel === 'all'
                  ? true
                  : logChannel === 'global'
                    ? m.scope === 'all'
                    : m.scope === 'team',
              )
              .slice(0, 4)
              .map((m) => (
                <p key={m.id} className="sg-log-item" style={{ color: colors[m.accent] }}>
                  <span
                    className={
                      'sg-log-tag ' +
                      (m.scope === 'all' ? 'sg-log-tag-global' : `sg-log-tag-${h.playerTeam}`)
                    }
                  >
                    {m.scope === 'all' ? '全局' : h.playerTeam === 'blue' ? '蓝方' : '红方'}
                  </span>
                  <span>{m.text}</span>
                </p>
              ))}
          </div>
        </div>
      </div>

      {/* Bottom-Left Chassis Vitality, Module & Authoritative Skill */}
      <div className="sg-port">
        <div className="sg-unit">
          <svg width="35" viewBox="0 0 44 34" fill="currentColor">
            <path d="M0 4L16 11L20 19L6 13ZM44 4L28 11L24 19L38 13ZM8 17L19 22L22 31L25 22L36 17L22 34Z" />
            <path fill="white" d="M22 0L26 10L22 17L18 10Z" />
          </svg>
          <div>
            <small>
              {unit.code} / {mod.label} · {activeModSpec.name}
              {h.transformPhase === 'entering' || h.transformPhase === 'exiting'
                ? ' · 变形中'
                : h.transformCooldown > 0
                  ? ` · CD ${h.transformCooldown.toFixed(1)}s`
                  : ''}
            </small>
            <b>{unit.name} <span style={{fontSize:'0.68em',color:'#99e9ff'}}>{gun.label} · {rage && blade ? RAGE.reach : gun.maxRange}m</span></b>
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
          title="按 F 释放战甲专属权威职能技能"
        >
          <span className="sg-skill-head">
            <kbd>F</kbd>
            <b>{h.skillName}</b>
            <small>{h.skillTag}</small>
            <strong>
              {h.skillActiveTimer > 0
                ? `${h.skillActiveTimer.toFixed(1)}s`
                : h.skillCooldown > 0
                  ? `CD ${h.skillCooldown.toFixed(0)}s`
                  : h.skillReady
                    ? '就绪'
                    : `${h.skillCharge}%`}
            </strong>
          </span>
          <i>
            <b
              style={{
                width:
                  (h.skillActiveTimer > 0
                    ? Math.min(100, (100 * h.skillActiveTimer) / Math.max(0.1, h.skillDuration))
                    : Math.min(100, h.skillCharge)) + '%',
              }}
            />
          </i>
        </button>
      </div>

      {/* Bottom-Right Flight Telemetry, Authoritative Ammo & Dual Heat */}
      <div className="sg-starboard">
        {(h.chassisOverheated ||
          h.reloading ||
          (!h.overheated && (h.weaponHeat > 68 || h.chassisHeat > 70 || h.ventGlow > 0.15))) && (
          <span className={h.ventGlow > 0.15 ? 'sg-temperature sg-cooling' : 'sg-temperature'}>
            {h.ventGlow > 0.15
              ? '紧急散热喷流'
              : h.reloading
                ? `${blade ? '刃能恢复' : '弹舱装填中'} ${h.reloadRemaining.toFixed(1)}s`
                : h.chassisOverheated
                  ? '机体过热 · 锁推进/变形'
                  : h.weaponHeat > 82
                    ? (blade ? '双刃即将过热' : '炮管即将过热')
                    : '热负荷偏高'}
            {h.ventGlow <= 0.15 && !h.reloading && (
              <kbd>{h.ventCooldown > 0 ? `Q ${h.ventCooldown.toFixed(1)}s` : 'Q 散热'}</kbd>
            )}
          </span>
        )}
        <div className="sg-speed">
          <small>
            {propulsion[h.propulsionState]}　动力 {h.energy}/{h.maxEnergy}　高度 {h.altitude} m
          </small>
          <b>{String(h.speed).padStart(3, '0')}</b> m/s
        </div>
        <Gauge
          label={blade ? '刃能' : '弹药'}
          value={h.ammo}
          max={h.maxAmmo}
          color={h.reloading || h.ammo <= Math.ceil(h.maxAmmo * 0.2) ? colors.red : '#7de8ff'}
          displayText={rage && blade ? '∞' : h.reloading ? `${h.reloadRemaining.toFixed(1)}s` : `${h.ammo}/${h.maxAmmo}`}
        />
        <Gauge
          label={blade ? '刃热' : '炮热'}
          displayText={rage ? '免热' : undefined}
          value={h.weaponHeat}
          max={100}
          color={h.overheated || h.weaponHeat > 72 ? colors.red : colors.gold}
          suffix="%"
        />
        <Gauge
          label="机热"
          displayText={rage ? '免热' : undefined}
          value={h.chassisHeat}
          max={100}
          color={h.chassisOverheated || h.chassisHeat > 74 ? colors.red : '#a78bfa'}
          suffix="%"
        />
      </div>

      {/* Bottom-Center Collapsible Command Dock (hidden when unified mobile touch controls are active) */}
      {!touchControlsActive && (
      <div className="sg-nav">
        {!collapsed && (
          <>
            {!h.pointerLocked && (
              <button className="sg-hint" onClick={() => engine?.requestPointerLock()}>
                点击画面锁定视角　·　按住左键射击　·　按 E 抢修资源站/运输艇
              </button>
            )}
            <div className="sg-actions">
              <button onClick={() => engine?.triggerEmergencyVent()} title="按 Q 紧急散热，快速降低武器与机体热量">
                <kbd>Q</kbd>
                {h.ventCooldown > 0 ? `散热 ${h.ventCooldown.toFixed(1)}s` : '散热'}
              </button>
              <button onClick={() => engine?.triggerReload()} title="按 R 手动装填弹药">
                <kbd>R</kbd>
                {h.reloading ? `装填 ${h.reloadRemaining.toFixed(1)}s` : '换弹'}
              </button>
              <button onClick={() => engine?.toggleForm()} title="按 X 或鼠标右键切换战甲/战舰形态">
                <kbd>X</kbd>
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
                  : h.skillCooldown > 0
                    ? `CD ${h.skillCooldown.toFixed(0)}s`
                    : h.skillReady
                      ? `释放 ${h.skillTag}`
                      : `${h.skillTag} ${h.skillCharge}%`}
              </button>
              <button onClick={() => engine?.triggerEngineerRepair()} title="抢修附近受损资源站或友方运输艇">
                <kbd>E</kbd>抢修
              </button>
              <button onClick={hangar}>
                <kbd>B</kbd>机库
              </button>
              <button onClick={() => engine?.toggleCameraMode()}>
                <kbd>V</kbd>
                {h.cameraMode === 'first' ? '追尾' : '座舱'}
              </button>
              {onToggleMarkers && (
                <button
                  onClick={onToggleMarkers}
                  title="开关三维世界标点（按 N 隐藏标点，仅凭建筑天际线与港口灯标导航）"
                >
                  <kbd>N</kbd>
                  {markersVisible ? '藏标点' : '显标点'}
                </button>
              )}
              <button onClick={() => engine?.toggleMute()}>
                <kbd>M</kbd>
                {h.muted ? '开声音' : '静音'}
              </button>
            </div>
            <small className="sg-keys">
              WASD 移动 · 空格/C 升降 · Shift 加力 · Q 散热 · R 换弹 · X/右键 变形 · F 技能 · E 抢修 · N 标点开关 · 1-5/T 战术标记
            </small>
          </>
        )}
        <button className="sg-fold" onClick={toggle} aria-label={collapsed ? '展开面板' : '收起面板'}>
          {collapsed ? '＋' : '−'} H
        </button>
      </div>
      )}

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
