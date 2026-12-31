import {
  VENT_COOLDOWN_SEC,
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  type FactionStateNet,
  type RemotePlayerNet,
  type StarlightSimSnapshot,
  type StarlightTeam,
  type TacticalMissionNet,
} from '../starlightProtocol.ts';
import type { InternalFaction, InternalPlayer, StarlightSimContext } from './simConfig.ts';

export function toPublicPlayer(p: InternalPlayer, now: number): RemotePlayerNet {
  return {
    id: p.id,
    name: p.name,
    team: p.team,
    unitId: p.unitId,
    cargo: p.cargo && { ...p.cargo },
    gate: p.gate && { ...p.gate, position: { ...p.gate.position } },
    recallUntil: p.recallUntil, deployUntil: p.deployUntil, jumpUntil: p.jumpUntil, warpSeq: p.warpSeq,
    role: p.role,
    moduleId: p.moduleId,
    form: p.form,
    firing: (p.firing && !p.weaponOverheated) || undefined,
    lastHitGuarded: p.lastHitGuarded || undefined,
    transformPhase: p.transformPhase,
    transformCooldown: Number(p.transformCooldown.toFixed(2)),
    position: {
      x: Math.round(p.position.x * 100) / 100,
      y: Math.round(p.position.y * 100) / 100,
      z: Math.round(p.position.z * 100) / 100,
    },
    velocity: {
      x: Math.round(p.velocity.x * 100) / 100,
      y: Math.round(p.velocity.y * 100) / 100,
      z: Math.round(p.velocity.z * 100) / 100,
    },
    yaw: Number(p.yaw.toFixed(3)),
    pitch: Number(p.pitch.toFixed(3)),
    lastProcessedSeq: p.lastProcessedSeq,
    lastShotSeq: p.lastShotSeq || undefined,
    hp: Math.round(p.hp),
    maxHp: p.maxHp,
    shield: Math.round(p.shield),
    maxShield: p.maxShield,
    ammo: p.ammo,
    maxAmmo: p.maxAmmo,
    reloadingUntil: p.reloadingUntil,
    ventReadyAt: p.lastVentAt + VENT_COOLDOWN_SEC > now ? p.lastVentAt + VENT_COOLDOWN_SEC : undefined,
    alive: p.alive,
    respawnTimer: Number(p.respawnTimer.toFixed(1)),
    weaponHeat: Math.round(p.weaponHeat),
    chassisHeat: Math.round(p.chassisHeat),
    weaponOverheated: p.weaponOverheated,
    chassisOverheated: p.chassisOverheated,
    markedUntil: Number(p.markedUntil.toFixed(1)),
    spottedByEnemyUntil: Number(p.spottedByEnemyUntil.toFixed(1)),
    shieldDomeUntil: Number(p.shieldDomeUntil.toFixed(1)),
    overdriveUntil: Number(p.overdriveUntil.toFixed(1)),
    credits: p.credits,
    earnedCredits: p.credits + p.spentCredits,
    ownedUnits: [...p.ownedUnits],
    energy: Math.round(p.energy),
    skillCharge: Math.round(p.skillCharge),
    skillCooldown: Number(p.skillCooldown.toFixed(1)),
    skillActiveUntil: Number(p.skillActiveUntil.toFixed(1)),
    connected: p.connected,
    stats: {
      ...p.stats,
      escortSec: Math.round(p.stats.escortSec),
      repairs: Math.round(p.stats.repairs),
      damageDealt: Math.round(p.stats.damageDealt),
    },
  };
}

export function toPublicFaction(
  f: InternalFaction,
  targetEnergy: number,
  matchTime: number,
): FactionStateNet {
  const upgrades = (['orbital_scan', 'shield_overcharge', 'forward_repair'] as const).map((id) => {
    const cfg = STARLIGHT_FACTION_UPGRADE_CONFIG[id];
    const activeUntil =
      id === 'orbital_scan'
        ? f.orbitalScanUntil
        : id === 'shield_overcharge'
          ? f.shieldOverchargeUntil
          : f.forwardRepairUntil;
    return {
      id,
      name: cfg.name,
      description: cfg.description,
      cost: cfg.cost,
      teamCooldown: Math.ceil(f.upgradeTeamCooldowns[id]),
      activeRemaining: Math.max(0, Math.ceil(activeUntil - matchTime)),
    };
  });
  return {
    team: f.team,
    bankedEnergy: Math.round(f.bankedEnergy),
    targetEnergy,
    totalHarvested: Math.round(f.totalHarvested),
    shuttlesDelivered: f.shuttlesDelivered,
    shuttlesLost: f.shuttlesLost,
    upgrades,
    orbitalScanUntil: Number(f.orbitalScanUntil.toFixed(1)),
    shieldOverchargeUntil: Number(f.shieldOverchargeUntil.toFixed(1)),
    forwardRepairUntil: Number(f.forwardRepairUntil.toFixed(1)),
  };
}

export function buildSimSnapshot(
  ctx: StarlightSimContext,
  viewerTeam?: StarlightTeam,
  recon = false,
): StarlightSimSnapshot {
  const missionsList: TacticalMissionNet[] = [];
  if ((!viewerTeam || viewerTeam === 'blue') && ctx.missions.blue) {
    missionsList.push({ ...ctx.missions.blue, targetPos: { ...ctx.missions.blue.targetPos } });
  }
  if ((!viewerTeam || viewerTeam === 'red') && ctx.missions.red) {
    missionsList.push({ ...ctx.missions.red, targetPos: { ...ctx.missions.red.targetPos } });
  }

  return {
    roomId: ctx.roomId,
    round: ctx.round,
    tick: ctx.tick,
    matchTime: ctx.matchTime,
    matchDuration: ctx.matchDuration,
    timeRemaining: Math.max(0, Math.ceil(ctx.matchDuration - ctx.matchTime)),
    targetEnergy: ctx.targetEnergy,
    aiDifficulty: ctx.aiDifficulty,
    winner: ctx.winner,
    winReason: ctx.winReason,
    factions: {
      blue: toPublicFaction(ctx.factions.blue, ctx.targetEnergy, ctx.matchTime),
      red: toPublicFaction(ctx.factions.red, ctx.targetEnergy, ctx.matchTime),
    },
    stations: ctx.stations.map((s) => ({
      ...s,
      position: { ...s.position },
      captureProgress: Math.round(s.captureProgress),
      lockTimer: Math.ceil(s.lockTimer),
      hp: Math.round(s.hp),
      stock: Math.round(s.stock),
      mineProgress: Number(s.mineProgress.toFixed(2)),
      loadProgress: Number(s.loadProgress.toFixed(2)),
      damagedPenalty: Number(s.damagedPenalty.toFixed(2)),
    })),
    shuttles: ctx.shuttles
      .filter((s) => s.status !== 'destroyed' && s.status !== 'delivered')
      .map((s) => ({
        id: s.id,
        team: s.team,
        originStationId: s.originStationId,
        status: s.status,
        position: {
          x: Number(s.position.x.toFixed(1)),
          y: Number(s.position.y.toFixed(1)),
          z: Number(s.position.z.toFixed(1)),
        },
        yaw: Number(s.yaw.toFixed(3)),
        hp: Math.round(s.hp),
        maxHp: s.maxHp,
        shield: Math.round(s.shield),
        maxShield: s.maxShield,
        cargoEnergy: s.cargoEnergy,
        progress: Number(s.progress.toFixed(3)),
        pitch: Number((s.pitch ?? 0).toFixed(3)),
        waypointIndex: !viewerTeam || (recon && viewerTeam !== s.team) ? s.waypointIndex : 0,
        route: !viewerTeam || (recon && viewerTeam !== s.team) ? s.route.map(p => ({...p})) : [],
        escortCount: s.escortCount,
        underAttack: s.underAttack,
        shieldedByUnit: s.shieldedByUnit,
        slowedUntil: Number(s.slowedUntil.toFixed(1)),
      })),
    crates: ctx.crates.map((c) => ({
      ...c,
      position: { ...c.position },
      ttl: Math.ceil(c.ttl),
      claimProgress: Number(c.claimProgress.toFixed(2)),
    })),
    batteries: ctx.batteries.map(b => ({ ...b, position: { ...b.position } })),
    relays: ctx.relays.map((r) => ({
      ...r,
      position: { ...r.position },
      hp: Math.round(r.hp),
      ttl: Math.ceil(r.ttl),
    })),
    aiUnits: ctx.enableAi ? ctx.aiDirector.toPublicUnits(ctx.matchTime, viewerTeam) : [],
    activeEvent: ctx.activeEvent
      ? {
          ...ctx.activeEvent,
          position: { ...ctx.activeEvent.position },
          timeRemaining: Math.ceil(ctx.activeEvent.timeRemaining),
          captureProgress: Math.round(ctx.activeEvent.captureProgress),
          hp: ctx.activeEvent.hp !== undefined ? Math.round(ctx.activeEvent.hp) : undefined,
        }
      : null,
    nextEventCountdown: ctx.activeEvent ? 0 : Math.max(0, Math.ceil(ctx.nextEventAt - ctx.matchTime)),
    pings: ctx.pings.filter((p) => !viewerTeam || p.team === viewerTeam).map((p) => ({
      ...p,
      position: { ...p.position },
      ttl: Number(p.ttl.toFixed(1)),
    })),
    broadcasts: ctx.broadcasts.filter((b) => !viewerTeam || b.teamScope === 'all' || b.teamScope === viewerTeam).map((b) => ({
      ...b,
      ttl: Number(b.ttl.toFixed(1)),
    })),
    missions: missionsList,
    players: Array.from(ctx.players.values()).map((p) => toPublicPlayer(p, ctx.matchTime)),
    recentLogs: (viewerTeam
      ? ctx.logs.filter((entry) => entry.scope === 'all' || entry.scope === viewerTeam)
      : ctx.logs
    ).slice(0, 12),
    recentShots: ctx.recentShots.map(({ expiresAt: _exp, ...shot }) => shot),
  };
}
