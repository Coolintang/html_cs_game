import {
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_MECHA_MODULES,
  type ResourceStationNet,
  type StarlightTeam,
} from '../starlightProtocol.ts';
import {
  buildConvoyRoute,
  type InternalPlayer,
  type InternalShuttle,
  type StarlightSimContext,
} from './simConfig.ts';
import { clamp, dist3 } from './simMath.ts';
import {
  checkMissionProgressOnCapture,
  checkMissionProgressOnIntercept,
} from './simEvents.ts';

export function destroyShuttleAndDropCrateAction(
  ctx: StarlightSimContext,
  sh: InternalShuttle,
  killer?: InternalPlayer,
): void {
  sh.status = 'destroyed';
  const st = ctx.stations.find((s) => s.id === sh.originStationId);
  if (st && st.activeShuttleId === sh.id) {
    st.activeShuttleId = null;
    st.loadProgress = 0;
  }
  ctx.factions[sh.team].shuttlesLost += 1;
  if (killer) {
    killer.stats.interceptions += 1;
    checkMissionProgressOnIntercept(ctx, killer, sh);
  }
  const crateVal = Math.max(40, Math.round(sh.cargoEnergy * 0.72));
  ctx.crates.push({
    id: `crate-${ctx.nextSeq()}`,
    sourceTeam: sh.team,
    energyValue: crateVal,
    position: { ...sh.position },
    ttl: STARLIGHT_MATCH_DEFAULTS.crateTtlSec,
    maxTtl: STARLIGHT_MATCH_DEFAULTS.crateTtlSec,
    claimingTeam: null,
    claimProgress: 0,
    recovered: false,
  });
  ctx.pushBroadcast(
    'SHUTTLE_DESTROYED',
    `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇被击毁，掉落 ${crateVal} 能源货箱！`,
    'critical',
    'gold',
    'all',
    sh.position,
  );
  ctx.pushLog(
    `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇遭拦截击毁！掉落 ${crateVal} 能源货箱待回收！`,
    'gold',
    'all',
  );
}

export function updateRelaysSystem(ctx: StarlightSimContext, dt: number): void {
  for (let i = ctx.relays.length - 1; i >= 0; i--) {
    const rl = ctx.relays[i];
    rl.ttl -= dt;
    if (rl.ttl <= 0 || rl.hp <= 0) {
      ctx.relays.splice(i, 1);
      continue;
    }
    for (const st of ctx.stations) {
      if (st.owner === rl.team && dist3(rl.position, st.position) <= rl.radius + st.captureRadius) {
        st.hp = Math.min(st.maxHp, st.hp + 9 * dt);
      }
    }
  }
}

function completeStationCapture(
  ctx: StarlightSimContext,
  st: ResourceStationNet,
  newOwner: StarlightTeam,
  capturers: InternalPlayer[],
): void {
  const prevOwner = st.owner;
  if (prevOwner && prevOwner !== newOwner) {
    if (st.activeShuttleId) {
      const loadingSh = ctx.shuttles.find(
        (s) => s.id === st.activeShuttleId && s.status === 'loading',
      );
      if (loadingSh) loadingSh.status = 'destroyed';
      st.activeShuttleId = null;
      st.loadProgress = 0;
    }
    st.stock = Math.round(st.stock * 0.25);
    ctx.pushBroadcast(
      'STATION_LOST',
      `警报：${st.id} 点（${st.name}）已经失守！`,
      'critical',
      'warn',
      prevOwner,
      st.position,
    );
  }

  st.owner = newOwner;
  st.captureProgress = newOwner === 'blue' ? 100 : -100;
  st.lockTimer = ctx.stationLockSec;
  st.state = 'captured';
  st.hp = Math.max(st.hp, Math.round(st.maxHp * 0.65));

  for (const p of capturers) {
    p.stats.captures += 1;
    p.credits += 120;
    p.skillCharge = clamp(p.skillCharge + 25, 0, 100);
  }
  checkMissionProgressOnCapture(ctx, newOwner, st, capturers);

  ctx.pushLog(
    `${newOwner === 'blue' ? '蓝方星联' : '红方赤星'}占领 ${st.name}！锁定 ${ctx.stationLockSec}s 并开始开采！`,
    newOwner,
    'all',
  );
}

function spawnLoadingShuttle(ctx: StarlightSimContext, st: ResourceStationNet): void {
  if (!st.owner) return;
  const cargo = Math.min(Math.round(st.stock), STARLIGHT_MATCH_DEFAULTS.shuttleCargoAmount);
  st.stock = Math.max(0, st.stock - cargo);
  st.loadProgress = 0;
  st.state = 'loading';

  const route = buildConvoyRoute(st.id, st.owner);
  const id = `shuttle-${st.id}-${ctx.nextSeq()}`;
  const sh: InternalShuttle = {
    id,
    team: st.owner,
    originStationId: st.id,
    status: 'loading',
    position: { ...route[0] },
    yaw: Math.atan2(route[0].x - route[1].x, route[0].z - route[1].z),
    hp: 460,
    maxHp: 460,
    shield: 200,
    maxShield: 200,
    cargoEnergy: cargo,
    progress: 0,
    waypointIndex: 0,
    route,
    escortCount: 0,
    underAttack: false,
    shieldedByUnit: false,
    slowedUntil: 0,
    loadingTimer: 4.5,
    dockingTimer: 2.0,
    lastHitAt: -10,
    announcedNearArrival: false,
    announcedAttackAt: -30,
    escortPlayerIds: new Set<string>(),
  };
  st.activeShuttleId = id;
  ctx.shuttles.push(sh);
  ctx.pushLog(
    `${st.name} 正在装船（${cargo} 能源），${st.owner === 'blue' ? '蓝方' : '红方'}运输艇即将启航！`,
    st.owner,
    'all',
  );
}

export function updateStationsSystem(ctx: StarlightSimContext, dt: number): void {
  for (const st of ctx.stations) {
    if (st.lockTimer > 0) {
      st.lockTimer = Math.max(0, st.lockTimer - dt);
    }

    let blueWeight = 0;
    let redWeight = 0;
    const blueCapturers: InternalPlayer[] = [];
    const redCapturers: InternalPlayer[] = [];

    ctx.players.forEach((p) => {
      if (!p.connected || !p.alive) return;
      if (dist3(p.position, st.position) <= st.captureRadius) {
        const w = p.unitId === 'zephyr-rx07' ? 1.65 : p.role === 'heavy_guard' ? 1.35 : p.role === 'engineer' ? 1.2 : 1.0;
        if (p.team === 'blue') {
          blueWeight += w;
          blueCapturers.push(p);
        } else {
          redWeight += w;
          redCapturers.push(p);
        }
      }
    });

    if (ctx.enableAi) {
      for (const ai of ctx.aiDirector.units) {
        if (!ai.alive) continue;
        if (dist3(ai.position, st.position) <= st.captureRadius) {
          const w = 0.55;
          if (ai.team === 'blue') blueWeight += w;
          else redWeight += w;
        }
      }
    }

    const bothPresent = blueWeight > 0 && redWeight > 0;
    st.contested = bothPresent && st.lockTimer <= 0;

    if (st.lockTimer <= 0 && !bothPresent) {
      if (blueWeight > 0 && st.owner !== 'blue') {
        const rate = 11.5 * Math.min(2.6, blueWeight);
        st.captureProgress = clamp(st.captureProgress + rate * dt, -100, 100);
        st.state = 'capturing';
        if (st.captureProgress >= 100) {
          completeStationCapture(ctx, st, 'blue', blueCapturers);
        }
      } else if (redWeight > 0 && st.owner !== 'red') {
        const rate = 11.5 * Math.min(2.6, redWeight);
        st.captureProgress = clamp(st.captureProgress - rate * dt, -100, 100);
        st.state = 'capturing';
        if (st.captureProgress <= -100) {
          completeStationCapture(ctx, st, 'red', redCapturers);
        }
      }
    }

    if (st.contested) {
      st.state = 'contested';
    }

    st.relayActive =
      Boolean(st.owner) &&
      (st.moduleKind === 'refinery_relay' ||
        ctx.relays.some(
          (r) => r.team === st.owner && dist3(r.position, st.position) <= r.radius + st.captureRadius,
        ));

    if (!st.owner) {
      if (!st.contested && st.captureProgress === 0) st.state = 'neutral';
      continue;
    }

    const hpRatio = st.hp / st.maxHp;
    st.damagedPenalty = hpRatio < 0.45 ? 0.35 : hpRatio < 0.75 ? 0.72 : 1.0;

    if (ctx.factions[st.owner].forwardRepairUntil > ctx.matchTime) {
      st.hp = Math.min(st.maxHp, st.hp + 24 * dt);
    } else if (hpRatio < 1 && !st.contested && st.state !== 'damaged') {
      st.hp = Math.min(st.maxHp, st.hp + 4 * dt);
    }

    const activeShuttle = st.activeShuttleId
      ? ctx.shuttles.find((s) => s.id === st.activeShuttleId && s.status !== 'destroyed' && s.status !== 'delivered')
      : null;
    if (!activeShuttle) st.activeShuttleId = null;

    if (activeShuttle && activeShuttle.status === 'loading') {
      if (!st.contested) st.state = 'loading';
      continue;
    }

    if (st.contested) continue;
    if (st.lockTimer <= 0 && (st.owner === 'blue' ? redWeight : blueWeight) > 0) {
      st.state = 'capturing';
      continue;
    }

    const forwardBoost = ctx.factions[st.owner].forwardRepairUntil > ctx.matchTime ? 1.3 : 1.0;
    const effRate = st.extractRate * st.damagedPenalty * forwardBoost;
    if (st.stock < st.stockCap) {
      st.stock = Math.min(st.stockCap, st.stock + effRate * dt);
      st.mineProgress = clamp(st.stock / STARLIGHT_MATCH_DEFAULTS.shuttleDispatchThreshold, 0, 1);
    }

    if (hpRatio < 0.45) {
      st.state = 'damaged';
    } else if (st.stock >= STARLIGHT_MATCH_DEFAULTS.shuttleDispatchThreshold && !st.activeShuttleId) {
      spawnLoadingShuttle(ctx, st);
    } else if (st.moduleKind === 'refinery_relay' && st.stock > 35) {
      st.state = 'refining';
    } else if (hpRatio < 0.92 && ctx.factions[st.owner].forwardRepairUntil > ctx.matchTime) {
      st.state = 'repairing';
    } else {
      st.state = 'mining';
    }
  }
}

export function updateShuttlesSystem(ctx: StarlightSimContext, dt: number): void {
  for (const sh of ctx.shuttles) {
    if (sh.status === 'destroyed' || sh.status === 'delivered') continue;

    sh.underAttack = ctx.matchTime - sh.lastHitAt < 4.5;
    sh.shieldedByUnit = ctx.hasNearbyShieldDome(sh.team, sh.position, 86);

    if (ctx.factions[sh.team].shieldOverchargeUntil > ctx.matchTime) {
      sh.shield = Math.min(sh.maxShield, sh.shield + 28 * dt);
    } else if (!sh.underAttack && sh.shield < sh.maxShield) {
      sh.shield = Math.min(sh.maxShield, sh.shield + 6 * dt);
    }

    if (sh.status === 'loading') {
      const st = ctx.stations.find((s) => s.id === sh.originStationId);
      if (!st || st.owner !== sh.team) {
        sh.status = 'destroyed';
        continue;
      }
      sh.loadingTimer -= dt;
      st.loadProgress = clamp(1 - sh.loadingTimer / 4.5, 0, 1);
      if (sh.loadingTimer <= 0) {
        sh.status = 'en_route';
        st.state = 'dispatching';
        st.loadProgress = 0;
        ctx.pushLog(
          `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇自 ${sh.originStationId} 号站启航，运载 ${sh.cargoEnergy} 能源！`,
          sh.team,
          'all',
        );
      }
      continue;
    }

    let escorts = 0;
    ctx.players.forEach((p) => {
      if (p.connected && p.alive && p.team === sh.team && dist3(p.position, sh.position) <= 84) {
        escorts += 1;
        p.stats.escortSec += dt;
        sh.escortPlayerIds.add(p.id);
      }
    });
    if (ctx.enableAi) {
      for (const ai of ctx.aiDirector.units) {
        if (ai.alive && ai.team === sh.team && dist3(ai.position, sh.position) <= 84) {
          escorts += 1;
        }
      }
    }
    sh.escortCount = escorts;

    if (sh.status === 'docking') {
      sh.dockingTimer -= dt;
      if (sh.dockingTimer <= 0) {
        const st = ctx.stations.find((s) => s.id === sh.originStationId);
        if (st && st.activeShuttleId === sh.id) st.activeShuttleId = null;
        ctx.settleShuttleDelivery(sh);
      }
      continue;
    }

    const nextIdx = Math.min(sh.waypointIndex + 1, sh.route.length - 1);
    const target = sh.route[nextIdx];
    const dx = target.x - sh.position.x;
    const dy = target.y - sh.position.y;
    const dz = target.z - sh.position.z;
    const d = Math.hypot(dx, dy, dz);

    const slowMult = sh.slowedUntil > ctx.matchTime ? 0.56 : 1.0;
    const escortSpeedBonus = 1 + Math.min(2, escorts) * 0.08;
    const speed = 26 * slowMult * escortSpeedBonus;
    const stepDist = speed * dt;

    if (d <= stepDist || d < 2) {
      sh.position = { ...target };
      sh.waypointIndex = nextIdx;
      if (sh.waypointIndex >= sh.route.length - 1) {
        sh.status = 'docking';
        sh.yaw = sh.team === 'blue' ? Math.PI : 0;
        sh.progress = 1;
      }
    } else {
      sh.position.x += (dx / d) * stepDist;
      sh.position.y += (dy / d) * stepDist;
      sh.position.z += (dz / d) * stepDist;
      sh.yaw = Math.atan2(-dx, -dz);
    }

    const segment = dist3(sh.route[sh.waypointIndex], target);
    const fraction = segment ? 1 - dist3(sh.position, target) / segment : 0;
    sh.progress = clamp((sh.waypointIndex + fraction) / (sh.route.length - 1), 0, 1);

    if (!sh.announcedNearArrival && sh.progress >= 0.78) {
      sh.announcedNearArrival = true;
      ctx.pushBroadcast(
        'SHUTTLE_ARRIVING',
        `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇即将抵达母舰入库（+${sh.cargoEnergy} 能源）！`,
        'info',
        sh.team,
        'all',
        sh.position,
      );
    }
  }

  if (ctx.shuttles.length > 16) {
    ctx.shuttles = ctx.shuttles.filter((s) => s.status !== 'delivered' && s.status !== 'destroyed');
  }
}

export function updateCratesSystem(ctx: StarlightSimContext, dt: number): void {
  for (let i = ctx.crates.length - 1; i >= 0; i--) {
    const c = ctx.crates[i];
    if (c.recovered) {
      ctx.crates.splice(i, 1);
      continue;
    }
    c.ttl -= dt;
    if (c.ttl <= 0) {
      ctx.crates.splice(i, 1);
      continue;
    }

    const blueClaimers: InternalPlayer[] = [];
    const redClaimers: InternalPlayer[] = [];
    ctx.players.forEach((p) => {
      if (!p.connected || !p.alive) return;
      if (!p.cargo && dist3(p.position, c.position) <= 32) {
        if (p.team === 'blue') blueClaimers.push(p);
        else redClaimers.push(p);
      }
    });

    if (blueClaimers.length > 0 && redClaimers.length === 0) {
      if (c.claimingTeam !== 'blue') {
        c.claimingTeam = 'blue';
        c.claimProgress = 0;
      }
      c.claimProgress = clamp(
        c.claimProgress + (dt / STARLIGHT_MATCH_DEFAULTS.crateClaimSec) * (1 + (blueClaimers.length - 1) * 0.35 + (blueClaimers.some(p => p.unitId === 'zephyr-rx07') ? 0.5 : 0)),
        0,
        1,
      );
      if (c.claimProgress >= 1) {
        ctx.settleCrateRecovery(c, 'blue', blueClaimers);
        ctx.crates.splice(i, 1);
      }
    } else if (redClaimers.length > 0 && blueClaimers.length === 0) {
      if (c.claimingTeam !== 'red') {
        c.claimingTeam = 'red';
        c.claimProgress = 0;
      }
      c.claimProgress = clamp(
        c.claimProgress + (dt / STARLIGHT_MATCH_DEFAULTS.crateClaimSec) * (1 + (redClaimers.length - 1) * 0.35 + (redClaimers.some(p => p.unitId === 'zephyr-rx07') ? 0.5 : 0)),
        0,
        1,
      );
      if (c.claimProgress >= 1) {
        ctx.settleCrateRecovery(c, 'red', redClaimers);
        ctx.crates.splice(i, 1);
      }
    } else {
      c.claimProgress = Math.max(0, c.claimProgress - dt * 0.25);
      if (c.claimProgress <= 0) c.claimingTeam = null;
    }
  }
}

/**
 * Server-computed sensor visibility for radar rules (range + module + relay + orbital scan + EMP suppression).
 */
export function updateSensorsAndVisibilitySystem(ctx: StarlightSimContext): void {
  const blueScan = ctx.factions.blue.orbitalScanUntil > ctx.matchTime;
  const redScan = ctx.factions.red.orbitalScanUntil > ctx.matchTime;

  ctx.players.forEach((p) => {
    if (!p.alive || !p.connected) return;
    const enemyTeam: StarlightTeam = p.team === 'blue' ? 'red' : 'blue';
    const enemyScan = enemyTeam === 'blue' ? blueScan : redScan;
    if (enemyScan && !ctx.isInsideEmpStorm(p.position)) {
      p.spottedByEnemyUntil = Math.max(p.spottedByEnemyUntil, ctx.matchTime + 1.0);
      return;
    }
    if (ctx.isInsideEmpStorm(p.position)) return;

    ctx.players.forEach((obs) => {
      if (obs.team !== enemyTeam || !obs.alive || !obs.connected) return;
      const range =
        STARLIGHT_MATCH_DEFAULTS.baseRadarRange *
        STARLIGHT_MECHA_MODULES[obs.moduleId].radarRangeMult *
        (obs.role === 'recon' ? 1.25 : 1.0);
      if (dist3(obs.position, p.position) <= range) {
        p.spottedByEnemyUntil = Math.max(p.spottedByEnemyUntil, ctx.matchTime + 1.2);
      }
    });
    for (const st of ctx.stations) {
      if (st.owner === enemyTeam && st.relayActive && dist3(st.position, p.position) <= 290) {
        p.spottedByEnemyUntil = Math.max(p.spottedByEnemyUntil, ctx.matchTime + 1.2);
      }
    }
  });

  for (const ai of ctx.aiDirector.units) {
    if (!ai.alive || ctx.isInsideEmpStorm(ai.position)) continue;
    const enemyTeam: StarlightTeam = ai.team === 'blue' ? 'red' : 'blue';
    if ((enemyTeam === 'blue' && blueScan) || (enemyTeam === 'red' && redScan)) {
      if (enemyTeam === 'blue') ai.spottedByBlueUntil = Math.max(ai.spottedByBlueUntil, ctx.matchTime + 1.0);
      else ai.spottedByRedUntil = Math.max(ai.spottedByRedUntil, ctx.matchTime + 1.0);
      continue;
    }
    ctx.players.forEach((obs) => {
      if (obs.team !== enemyTeam || !obs.alive || !obs.connected) return;
      const range =
        STARLIGHT_MATCH_DEFAULTS.baseRadarRange *
        STARLIGHT_MECHA_MODULES[obs.moduleId].radarRangeMult *
        (obs.role === 'recon' ? 1.25 : 1.0);
      if (dist3(obs.position, ai.position) <= range) {
        if (enemyTeam === 'blue') ai.spottedByBlueUntil = Math.max(ai.spottedByBlueUntil, ctx.matchTime + 1.2);
        else ai.spottedByRedUntil = Math.max(ai.spottedByRedUntil, ctx.matchTime + 1.2);
      }
    });
  }
}
