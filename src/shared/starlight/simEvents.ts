import type {
  DynamicEventKind,
  DynamicEventNet,
  ResourceStationNet,
  StarlightTeam,
  TacticalMissionNet,
} from '../starlightProtocol.ts';
import {
  EVENT_ROTATION,
  type InternalPlayer,
  type InternalShuttle,
  type StarlightSimContext,
} from './simConfig.ts';
import { clamp, dist3 } from './simMath.ts';

export function triggerDynamicEventAction(
  ctx: StarlightSimContext,
  kind?: DynamicEventKind,
): DynamicEventNet {
  const chosen = kind ?? EVENT_ROTATION[ctx.eventIndex % EVENT_ROTATION.length];
  ctx.eventIndex += 1;
  ctx.lastEventSide *= -1;
  const xPos = ctx.lastEventSide * (245 + Math.round(ctx.rand() * 340));
  const yPos = Math.round((ctx.rand() - 0.5) * 60);
  const zPos = Math.round((ctx.rand() - 0.5) * 140);

  const meta: Record<
    DynamicEventKind,
    { title: string; subtitle: string; radius: number; reward: number; hp?: number }
  > = {
    meteor_fall: {
      title: '富矿陨星坠落',
      subtitle: '击碎晶核或占领坠落区夺取 +180 能源',
      radius: 64,
      reward: 180,
      hp: 460,
    },
    emp_storm: {
      title: 'EMP 离子风暴',
      subtitle: '风暴内雷达受扰且机甲散热速率 -45%',
      radius: 175,
      reward: 0,
    },
    ancient_relic: {
      title: '古代遗迹节点激活',
      subtitle: '控制节点获全图侦察、护盾过载与 +160 能源',
      radius: 58,
      reward: 160,
    },
    orbital_supply: {
      title: '高轨补给货舰过境',
      subtitle: '空投 3 个高价值能源补给货箱',
      radius: 75,
      reward: 90,
    },
  };
  const cfg = meta[chosen];
  const ev: DynamicEventNet = {
    id: `evt-${chosen}-${ctx.nextSeq()}`,
    kind: chosen,
    title: cfg.title,
    subtitle: cfg.subtitle,
    phase: 'telegraph',
    position: { x: xPos, y: yPos, z: zPos },
    radius: cfg.radius,
    timeRemaining: 8,
    phaseDuration: 8,
    owner: null,
    captureProgress: 0,
    rewardEnergy: cfg.reward,
    hp: cfg.hp,
    maxHp: cfg.hp,
    podsRemaining: chosen === 'orbital_supply' ? 3 : undefined,
  };
  ctx.activeEvent = ev;
  ctx.pushBroadcast(
    `EVENT_${chosen.toUpperCase()}`,
    `星域预警：${cfg.title} 即将降临中立空域！`,
    'warning',
    'gold',
    'all',
    ev.position,
  );
  ctx.pushLog(`星域预警：${cfg.title} 即将降临中立航道！`, 'gold', 'all');
  return ev;
}

function onEventActivated(ctx: StarlightSimContext, ev: DynamicEventNet): void {
  ctx.pushBroadcast(
    `EVENT_LIVE_${ev.kind.toUpperCase()}`,
    `星域事件生效：${ev.title} — ${ev.subtitle}`,
    'critical',
    'gold',
    'all',
    ev.position,
  );
  if (ev.kind === 'orbital_supply') {
    const offsets = [
      { x: -38, y: 8, z: -24 },
      { x: 0, y: 12, z: 0 },
      { x: 38, y: -6, z: 24 },
    ];
    for (const off of offsets) {
      ctx.crates.push({
        id: `crate-orb-${ctx.nextSeq()}`,
        sourceTeam: ctx.rand() > 0.5 ? 'blue' : 'red',
        energyValue: ev.rewardEnergy,
        position: {
          x: clamp(ev.position.x + off.x, -660, 660),
          y: clamp(ev.position.y + off.y, -90, 110),
          z: clamp(ev.position.z + off.z, -160, 160),
        },
        ttl: 38,
        maxTtl: 38,
        claimingTeam: null,
        claimProgress: 0,
        recovered: false,
      });
    }
  }
}

function completeCaptureEvent(
  ctx: StarlightSimContext,
  ev: DynamicEventNet,
  team: StarlightTeam,
  lead?: InternalPlayer,
): void {
  ev.owner = team;
  ctx.awardEventEnergy(ev.id, team, ev.rewardEnergy, lead);
  if (ev.kind === 'ancient_relic') {
    ctx.factions[team].orbitalScanUntil = Math.max(ctx.factions[team].orbitalScanUntil, ctx.matchTime + 18);
    ctx.factions[team].shieldOverchargeUntil = Math.max(
      ctx.factions[team].shieldOverchargeUntil,
      ctx.matchTime + 18,
    );
    ctx.pushLog(
      `${team === 'blue' ? '蓝方星联' : '红方赤星'}激活远古遗迹！获得全图侦察、护盾过载与 +${ev.rewardEnergy} 能源！`,
      'gold',
      'all',
    );
  } else {
    ctx.pushLog(
      `${team === 'blue' ? '蓝方星联' : '红方赤星'}成功控制富矿陨星，入库 +${ev.rewardEnergy} 阵营能源！`,
      'gold',
      'all',
    );
  }
  ev.phase = 'cleanup';
  ev.phaseDuration = 4;
  ev.timeRemaining = 4;
}

export function updateDynamicEventsSystem(ctx: StarlightSimContext, dt: number): void {
  if (!ctx.activeEvent) {
    if (ctx.matchTime >= ctx.nextEventAt) {
      triggerDynamicEventAction(ctx);
      ctx.nextEventAt = ctx.matchTime + ctx.eventIntervalSec;
    }
    return;
  }

  const ev = ctx.activeEvent;
  ev.timeRemaining = Math.max(0, ev.timeRemaining - dt);

  if (ev.phase === 'telegraph') {
    if (ev.timeRemaining <= 0) {
      ev.phase = 'active';
      ev.phaseDuration = ev.kind === 'emp_storm' ? 28 : 34;
      ev.timeRemaining = ev.phaseDuration;
      onEventActivated(ctx, ev);
    }
    return;
  }

  if (ev.phase === 'cleanup') {
    if (ev.timeRemaining <= 0) ctx.activeEvent = null;
    return;
  }

  if (ev.kind === 'meteor_fall' || ev.kind === 'ancient_relic') {
    let blueCount = 0;
    let redCount = 0;
    let blueLead: InternalPlayer | undefined;
    let redLead: InternalPlayer | undefined;
    ctx.players.forEach((p) => {
      if (!p.connected || !p.alive) return;
      if (dist3(p.position, ev.position) <= ev.radius) {
        if (p.team === 'blue') {
          blueCount++;
          blueLead = p;
        } else {
          redCount++;
          redLead = p;
        }
      }
    });
    if (blueCount > 0 && redCount === 0) {
      ev.captureProgress = clamp(ev.captureProgress + 16 * dt * Math.min(2.2, blueCount), -100, 100);
      if (ev.captureProgress >= 100) completeCaptureEvent(ctx, ev, 'blue', blueLead);
    } else if (redCount > 0 && blueCount === 0) {
      ev.captureProgress = clamp(ev.captureProgress - 16 * dt * Math.min(2.2, redCount), -100, 100);
      if (ev.captureProgress <= -100) completeCaptureEvent(ctx, ev, 'red', redLead);
    }
  }

  if (ev.timeRemaining <= 0 && ev.phase === 'active') {
    ev.phase = 'cleanup';
    ev.phaseDuration = 4;
    ev.timeRemaining = 4;
  }
}

/**
 * Server-generated dynamic tactical missions (awards in-match credits, never free faction energy).
 */
export function updateTacticalMissionsSystem(ctx: StarlightSimContext, dt: number): void {
  for (const team of ['blue', 'red'] as StarlightTeam[]) {
    const m = ctx.missions[team];
    if (m) {
      m.timeRemaining = Math.max(0, m.timeRemaining - dt);
      if (m.completed || m.timeRemaining <= 0) {
        ctx.missions[team] = null;
      } else if (m.kind === 'escort_shuttle') {
        const sh = ctx.shuttles.find((s) => s.id === m.targetId && s.status !== 'destroyed' && s.status !== 'delivered');
        if (!sh) {
          ctx.missions[team] = null;
        } else {
          m.targetPos = { ...sh.position };
          m.progress = sh.progress;
        }
      } else if (m.kind === 'intercept_shuttle') {
        const sh = ctx.shuttles.find((s) => s.id === m.targetId && s.status !== 'destroyed' && s.status !== 'delivered');
        if (!sh) {
          ctx.missions[team] = null;
        } else {
          m.targetPos = { ...sh.position };
          m.progress = clamp(1 - sh.hp / Math.max(1, sh.maxHp), 0, 1);
        }
      }
      continue;
    }

    const damagedOwn = ctx.stations.find((s) => s.owner === team && s.state === 'damaged');
    const ownShuttle = ctx.shuttles.find((s) => s.team === team && s.status === 'en_route');
    const enemyShuttle = ctx.shuttles.find((s) => s.team !== team && s.status === 'en_route');
    const lostStation = ctx.stations.find((s) => s.owner !== team && s.lockTimer <= 0);

    if (ctx.activeEvent && ctx.activeEvent.phase === 'active' && ctx.activeEvent.kind === 'meteor_fall') {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'contest_meteor',
        title: '争夺富矿陨星',
        subtitle: '击碎或占领中立空域富矿陨星',
        targetId: ctx.activeEvent.id,
        targetPos: { ...ctx.activeEvent.position },
        rewardCredits: 150,
        progress: Math.abs(ctx.activeEvent.captureProgress) / 100,
        timeRemaining: Math.max(15, ctx.activeEvent.timeRemaining),
        completed: false,
      };
    } else if (ctx.activeEvent && ctx.activeEvent.phase === 'active' && ctx.activeEvent.kind === 'ancient_relic') {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'defend_relic',
        title: '夺取古代遗迹节点',
        subtitle: '控制遗迹节点以激活阵营增益',
        targetId: ctx.activeEvent.id,
        targetPos: { ...ctx.activeEvent.position },
        rewardCredits: 150,
        progress: Math.abs(ctx.activeEvent.captureProgress) / 100,
        timeRemaining: Math.max(15, ctx.activeEvent.timeRemaining),
        completed: false,
      };
    } else if (damagedOwn) {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'repair_station',
        title: `抢修 ${damagedOwn.id} 号资源站`,
        subtitle: '靠近站点按 E 恢复工业模块运行',
        targetId: damagedOwn.id,
        targetPos: { ...damagedOwn.position },
        rewardCredits: 130,
        progress: damagedOwn.hp / damagedOwn.maxHp,
        timeRemaining: 45,
        completed: false,
      };
    } else if (ownShuttle) {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'escort_shuttle',
        title: `护送 ${ownShuttle.originStationId} 号运输艇`,
        subtitle: '伴随己方运输艇安全抵达母舰入库',
        targetId: ownShuttle.id,
        targetPos: { ...ownShuttle.position },
        rewardCredits: 140,
        progress: ownShuttle.progress,
        timeRemaining: 50,
        completed: false,
      };
    } else if (enemyShuttle) {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'intercept_shuttle',
        title: `拦截敌方 ${enemyShuttle.originStationId} 号运输艇`,
        subtitle: '在抵达敌舰前击毁运输艇夺取货箱',
        targetId: enemyShuttle.id,
        targetPos: { ...enemyShuttle.position },
        rewardCredits: 160,
        progress: 0,
        timeRemaining: 45,
        completed: false,
      };
    } else if (lostStation) {
      ctx.missions[team] = {
        id: `msn-${ctx.nextSeq()}`,
        team,
        kind: 'recapture_station',
        title: `夺取 ${lostStation.id} 号工业站`,
        subtitle: `进入 ${lostStation.name} 占领区建立开采线`,
        targetId: lostStation.id,
        targetPos: { ...lostStation.position },
        rewardCredits: 120,
        progress: 0,
        timeRemaining: 90,
        completed: false,
      };
    }
  }
}

export function awardMissionCreditsAction(
  ctx: StarlightSimContext,
  team: StarlightTeam,
  participants: InternalPlayer[],
  mission: TacticalMissionNet,
): void {
  if (mission.completed) return;
  mission.completed = true;
  mission.progress = 1;
  const targets =
    participants.length > 0
      ? participants
      : Array.from(ctx.players.values()).filter((p) => p.team === team && p.connected);
  for (const p of targets) {
    p.credits += mission.rewardCredits;
    p.stats.missionsCompleted += 1;
  }
  ctx.pushLog(`战术任务【${mission.title}】完成！参战成员获得 +${mission.rewardCredits} 贡献积分`, team, team);
}

export function checkMissionProgressOnRepair(
  ctx: StarlightSimContext,
  healer: InternalPlayer,
  st: ResourceStationNet,
): void {
  const m = ctx.missions[healer.team];
  if (m && !m.completed && m.kind === 'repair_station' && m.targetId === st.id && st.hp >= st.maxHp * 0.75) {
    awardMissionCreditsAction(ctx, healer.team, [healer], m);
  }
}

export function checkMissionProgressOnShuttleDelivered(
  ctx: StarlightSimContext,
  sh: InternalShuttle,
): void {
  const m = ctx.missions[sh.team];
  if (m && !m.completed && m.kind === 'escort_shuttle' && m.targetId === sh.id) {
    const escorts = Array.from(sh.escortPlayerIds)
      .map((id) => ctx.players.get(id))
      .filter((p): p is InternalPlayer => Boolean(p && p.team === sh.team));
    awardMissionCreditsAction(ctx, sh.team, escorts, m);
  }
}

export function checkMissionProgressOnIntercept(
  ctx: StarlightSimContext,
  killer: InternalPlayer,
  sh: InternalShuttle,
): void {
  const m = ctx.missions[killer.team];
  if (m && !m.completed && m.kind === 'intercept_shuttle' && m.targetId === sh.id) {
    awardMissionCreditsAction(ctx, killer.team, [killer], m);
  }
}

export function checkMissionProgressOnCapture(
  ctx: StarlightSimContext,
  team: StarlightTeam,
  st: ResourceStationNet,
  capturers: InternalPlayer[],
): void {
  const m = ctx.missions[team];
  if (m && !m.completed && m.kind === 'recapture_station' && m.targetId === st.id) {
    awardMissionCreditsAction(ctx, team, capturers, m);
  }
}

export function checkMissionProgressOnEventComplete(
  ctx: StarlightSimContext,
  team: StarlightTeam,
): void {
  const m = ctx.missions[team];
  if (m && !m.completed && (m.kind === 'contest_meteor' || m.kind === 'defend_relic')) {
    awardMissionCreditsAction(ctx, team, [], m);
  }
}
