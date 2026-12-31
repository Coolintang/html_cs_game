import { sentryRange, newSentries } from './starlight/installations.ts';
import { isRaging } from './starlight/combatStyles.ts';
import { routePicker } from './starlight/convoyRoutes.ts';
import { FRONTIER, SITES, deliveryZone, homeOf, dropCargo } from './starlight/frontier.ts';
import {
  FRAME_COST, REWARDS, startingFrames,
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_MECHA_MODULES,
  STARLIGHT_WEAPONS,
  TACTICAL_PING_LABELS,
  type AiDifficulty,
  type CargoCrateNet,
  type CombatShotNet,
  type CommandBroadcastNet,
  type DeployableRelayNet,
  type DynamicEventKind,
  type DynamicEventNet,
  type FactionUpgradeId,
  type HitConfirmNet,
  type MechaModuleId,
  type RemotePlayerNet,
  type ResourceStationNet,
  type StarlightEventLogEntry,
  type StarlightForm,
  type StarlightSimSnapshot,
  type StarlightTeam,
  type StarlightUnitId,
  type StationOperationalState,
  type TacticalMissionNet,
  type TacticalPingKind,
  type TacticalPingNet,
  type Vec3Net,
} from './starlightProtocol.ts';
import { StarlightAiDirector, type AiCombatTarget, type InternalAiUnit } from './starlightAi.ts';
import {
  BLUE_CARRIER_POS,
  RED_CARRIER_POS,
  STATION_BLUEPRINTS,
  UNIT_ROLE_MAP,
  UNIT_STATS_BASE,
  buildConvoyRoute,
  type CombatShotRecord,
  type FireShotIntent,
  type InternalFaction,
  type InternalPlayer,
  type InternalShuttle,
  type PlayerInputIntent,
  type StarlightSimContext,
  type StarlightSimOptions,
} from './starlight/simConfig.ts';
import { clamp, createMulberry32, dist3, emptyStats, getRoleLabel } from './starlight/simMath.ts';
import { buildSimSnapshot, toPublicPlayer } from './starlight/simSerializers.ts';
import {
  activatePlayerSkillAction,
  applyAuthoritativeDamageAction,
  applyPlayerInputAction,
  applyRepairAction,
  processFireShotAction,
} from './starlight/simCombat.ts';
import {
  updateCratesSystem,
  updateRelaysSystem,
  updateSensorsAndVisibilitySystem,
  updateShuttlesSystem,
  updateStationsSystem,
} from './starlight/simEconomy.ts';
import { MAX_UNIT_RADIUS, resolveActorContacts, resolveCameraObstruction, unitRadius } from './starlight/arenaCollision.ts';
import {
  checkMissionProgressOnEventComplete,
  checkMissionProgressOnShuttleDelivered,
  triggerDynamicEventAction,
  updateDynamicEventsSystem,
  updateTacticalMissionsSystem,
} from './starlight/simEvents.ts';

export {
  BLUE_CARRIER_POS,
  RED_CARRIER_POS,
  STATION_BLUEPRINTS,
  UNIT_ROLE_MAP,
  UNIT_STATS_BASE,
  buildConvoyRoute,
  type FireShotIntent,
  type PlayerInputIntent,
  type StarlightSimOptions,
  type StationOperationalState,
};

export class StarlightWarSim {
  readonly roomId: string;
  private seed: number;
  private pickRoute: ReturnType<typeof routePicker>;
  private randFn: () => number;
  readonly targetEnergy: number;
  readonly matchDuration: number;
  private firstEventDelaySec: number;
  readonly eventIntervalSec: number;
  readonly stationLockSec: number;
  aiDifficulty: AiDifficulty;
  readonly enableAi: boolean;

  private round = 0;
  tick = 0;
  matchTime = 0;
  winner: StarlightTeam | 'draw' | null = null;
  winReason: 'energy_target' | 'time_limit' | null = null;

  factions: Record<StarlightTeam, InternalFaction>;
  stations: ResourceStationNet[] = [];
  stationAttackAnnouncedAt: Record<'A' | 'B' | 'C', number> = { A: -30, B: -30, C: -30 };
  shuttles: InternalShuttle[] = [];
  crates: CargoCrateNet[] = [];
  batteries: StarlightSimSnapshot['batteries'] = [];
  relays: DeployableRelayNet[] = [];
  pings: TacticalPingNet[] = [];
  broadcasts: CommandBroadcastNet[] = [];
  missions: Record<StarlightTeam, TacticalMissionNet | null> = { blue: null, red: null };
  players = new Map<string, InternalPlayer>();
  private tokenToPlayerId = new Map<string, string>();
  aiDirector: StarlightAiDirector;

  activeEvent: DynamicEventNet | null = null;
  nextEventAt = 42;
  eventIndex = 0;
  lastEventSide = 1;
  private aceSpottedAt = -30;

  // Authoritative idempotency sets
  private settledShuttleIds = new Set<string>();
  private settledCrateIds = new Set<string>();
  private settledEventIds = new Set<string>();

  private seq = 1;
  private logSeq = 1;
  private broadcastSeq = 1;
  private shotEventSeq = 1;
  logs: StarlightEventLogEntry[] = [];
  recentShots: CombatShotRecord[] = [];

  // Runtime perf telemetry
  lastStepDurationMs = 0;
  lastAiDecisionMs = 0;

  private readonly ctx: StarlightSimContext;

  constructor(opts: StarlightSimOptions = {}) {
    this.roomId = opts.roomId ?? 'starlight-alpha';
    this.seed = opts.seed ?? Math.floor(Math.random() * 4294967296);
    this.pickRoute = routePicker(createMulberry32(this.seed ^ 0x73686970));
    this.randFn = createMulberry32(this.seed);
    this.targetEnergy = opts.targetEnergy ?? STARLIGHT_MATCH_DEFAULTS.targetEnergy;
    this.matchDuration = opts.matchDurationSec ?? STARLIGHT_MATCH_DEFAULTS.matchDurationSec;
    this.firstEventDelaySec = opts.firstEventDelaySec ?? 38;
    this.eventIntervalSec = opts.eventIntervalSec ?? 68;
    this.stationLockSec = opts.stationLockSec ?? 60;
    this.aiDifficulty = opts.aiDifficulty ?? 'elite';
    this.enableAi = opts.enableAi ?? true;

    this.factions = {
      blue: this.createFaction('blue'),
      red: this.createFaction('red'),
    };
    this.aiDirector = new StarlightAiDirector(this.aiDifficulty, this.randFn, BLUE_CARRIER_POS, RED_CARRIER_POS);

    const self = this;
    this.ctx = {
      get roomId() { return self.roomId; },
      get targetEnergy() { return self.targetEnergy; },
      get matchDuration() { return self.matchDuration; },
      get stationLockSec() { return self.stationLockSec; },
      get eventIntervalSec() { return self.eventIntervalSec; },
      get enableAi() { return self.enableAi; },
      get aiDifficulty() { return self.aiDifficulty; },
      get round() { return self.round; },
      get tick() { return self.tick; },
      set tick(v) { self.tick = v; },
      get matchTime() { return self.matchTime; },
      set matchTime(v) { self.matchTime = v; },
      get winner() { return self.winner; },
      set winner(v) { self.winner = v; },
      get winReason() { return self.winReason; },
      set winReason(v) { self.winReason = v; },
      get factions() { return self.factions; },
      set factions(v) { self.factions = v; },
      get stations() { return self.stations; },
      set stations(v) { self.stations = v; },
      get stationAttackAnnouncedAt() { return self.stationAttackAnnouncedAt; },
      set stationAttackAnnouncedAt(v) { self.stationAttackAnnouncedAt = v; },
      get shuttles() { return self.shuttles; },
      set shuttles(v) { self.shuttles = v; },
      get crates() { return self.crates; },
      set crates(v) { self.crates = v; },
      get batteries() { return self.batteries; },
      get relays() { return self.relays; },
      set relays(v) { self.relays = v; },
      get pings() { return self.pings; },
      set pings(v) { self.pings = v; },
      get broadcasts() { return self.broadcasts; },
      set broadcasts(v) { self.broadcasts = v; },
      get missions() { return self.missions; },
      set missions(v) { self.missions = v; },
      get players() { return self.players; },
      get aiDirector() { return self.aiDirector; },
      get activeEvent() { return self.activeEvent; },
      set activeEvent(v) { self.activeEvent = v; },
      get nextEventAt() { return self.nextEventAt; },
      set nextEventAt(v) { self.nextEventAt = v; },
      get eventIndex() { return self.eventIndex; },
      set eventIndex(v) { self.eventIndex = v; },
      get lastEventSide() { return self.lastEventSide; },
      set lastEventSide(v) { self.lastEventSide = v; },
      get logs() { return self.logs; },
      get recentShots() { return self.recentShots; },
      nextSeq: () => self.seq++,
      convoyRoute: (id, team) => self.pickRoute(id, team),
      rand: () => self.randFn(),
      pushLog: (text, tone, scope) => self.pushLog(text, tone, scope),
      pushBroadcast: (code, text, priority, tone, teamScope, directionPos) =>
        self.pushBroadcast(code, text, priority, tone, teamScope, directionPos),
      pushCombatShot: (shot) => self.pushCombatShot(shot),
      hasNearbyShieldDome: (team, pos, radius) => self.hasNearbyShieldDome(team, pos, radius),
      isInsideEmpStorm: (pos) => self.isInsideEmpStorm(pos),
      settleShuttleDelivery: (sh) => self.settleShuttleDelivery(sh),
      settleCrateRecovery: (crate, team, claimers) => self.settleCrateRecovery(crate, team, claimers),
      awardEventEnergy: (eventId, team, amount, lead) => self.awardEventEnergy(eventId, team, amount, lead),
    };

    this.resetMatch(this.seed);
  }

  private createFaction(team: StarlightTeam): InternalFaction {
    return {
      team,
      bankedEnergy: 0,
      totalHarvested: 0,
      shuttlesDelivered: 0,
      shuttlesLost: 0,
      nearVictoryAnnounced: false,
      upgradeTeamCooldowns: {
        orbital_scan: 0,
        shield_overcharge: 0,
        forward_repair: 0,
      },
      orbitalScanUntil: 0,
      shieldOverchargeUntil: 0,
      forwardRepairUntil: 0,
    };
  }

  private buildInitialStations(): ResourceStationNet[] {
    return STATION_BLUEPRINTS.map((bp) => ({
      id: bp.id,
      name: bp.name,
      moduleKind: bp.moduleKind,
      moduleLabel: bp.moduleLabel,
      position: { ...bp.position },
      captureRadius: bp.captureRadius,
      owner: null,
      state: 'neutral',
      captureProgress: 0,
      contested: false,
      lockTimer: 0,
      hp: bp.maxHp,
      maxHp: bp.maxHp,
      stock: 0,
      stockCap: bp.stockCap,
      mineProgress: 0,
      loadProgress: 0,
      extractRate: bp.extractRate,
      activeShuttleId: null,
      relayActive: false,
      damagedPenalty: 1,
    }));
  }

  resetMatch(newSeed?: number, aiDifficulty?: AiDifficulty): void {
    if (typeof newSeed === 'number') {
      this.seed = newSeed;
      this.pickRoute = routePicker(createMulberry32(this.seed ^ 0x73686970));
    }
    if (aiDifficulty) this.aiDifficulty = aiDifficulty;
    this.randFn = createMulberry32(this.seed);
    this.round++;
    this.tick = 0;
    this.matchTime = 0;
    this.winner = null;
    this.winReason = null;
    this.factions = {
      blue: this.createFaction('blue'),
      red: this.createFaction('red'),
    };
    this.stations = this.buildInitialStations();
    this.stationAttackAnnouncedAt = { A: -30, B: -30, C: -30 };
    this.shuttles = [];
    this.crates = [];
    this.batteries = [...SITES.map(b => ({ ...b, hp: 650, maxHp: 650, fireAt: 0, restoreAt: 0 })), ...newSentries()];
    this.relays = [];
    this.pings = [];
    this.broadcasts = [];
    this.missions = { blue: null, red: null };
    this.activeEvent = null;
    this.nextEventAt = this.firstEventDelaySec;
    this.eventIndex = 0;
    this.aceSpottedAt = -30;
    this.settledShuttleIds.clear();
    this.settledCrateIds.clear();
    this.settledEventIds.clear();
    this.logs = [];
    this.recentShots = [];
    this.aiDirector.reset(this.aiDifficulty, BLUE_CARRIER_POS, RED_CARRIER_POS);

    this.players.forEach((p) => {
      p.unitId = p.openingUnit;
      p.role = UNIT_ROLE_MAP[p.unitId];
      p.spentCredits = 0;
      p.ownedUnits = startingFrames(p.unitId);
      const base = UNIT_STATS_BASE[p.unitId];
      p.energy = base.energyCapacity;
      p.boostExhausted = false;
      const mod = STARLIGHT_MECHA_MODULES[p.moduleId];
      const wpn = STARLIGHT_WEAPONS[p.unitId];
      p.form = 'mecha';
      p.transformPhase = 'idle';
      p.transformCooldown = 0;
      p.transformTimer = 0;
      p.position = this.getTeamSpawn(p.team, p.id);
      p.velocity = { x: 0, y: 0, z: 0 };
      p.yaw = p.team === 'blue' ? 0 : Math.PI;
      p.pitch = 0;
      p.maxHp = base.maxHp;
      p.maxShield = Math.round(base.maxShield * mod.shieldMult);
      p.hp = p.maxHp;
      p.shield = p.maxShield;
      p.ammo = wpn.ammoCapacity;
      p.maxAmmo = wpn.ammoCapacity;
      p.reloadingUntil = 0;
      p.alive = true;
      p.cargo = p.gate = undefined;
      p.recallUntil = p.deployUntil = p.jumpUntil = undefined;
      p.warpSeq = (p.warpSeq ?? 0) + 1;
      p.respawnTimer = 0;
      p.weaponHeat = 0;
      p.chassisHeat = 0;
      p.weaponOverheated = false;
      p.chassisOverheated = false;
      p.markedUntil = 0;
      p.spottedByEnemyUntil = 0;
      p.shieldDomeUntil = 0;
      p.overdriveUntil = 0;
      p.credits = 0;
      p.skillCharge = 0;
      p.skillCooldown = 0;
      p.skillActiveUntil = 0;
      p.lastDamageAt = p.lastPingAt = p.lastInputAt = -10;
      p.firing = p.boosting = false;
      p.lastHitGuarded = false;
      p.lastCut = undefined;
      p.nextFireAt = 0;
      p.lastFireAt = -10;
      p.lastRepairAt = -10;
      p.lastVentAt = -10;
      p.lastShotSeq = 0;
      p.seenShotSeqs.clear();
      p.upgradeCooldowns = { orbital_scan: 0, shield_overcharge: 0, forward_repair: 0 };
      p.stats = emptyStats();
    });

    this.pushBroadcast(
      'WAR_START',
      '深空资源争夺战启动：占领 A/B/C 浮空工业设施并护送运输艇入库！',
      'info',
      'cyan',
      'all',
    );
  }

  private getTeamSpawn(team: StarlightTeam, selfId: string | null = null): Vec3Net {
    const base = team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS;
    const world = {
      shuttles: this.shuttles, relays: this.relays, activeEvent: this.activeEvent,
      players: Array.from(this.players.values()), aiUnits: this.enableAi ? this.aiDirector.units : undefined,
    };
    // Reserve space for the widest chassis, even when an entire team joins in one tick.
    const pos = { x: 0, y: base.y + 5.5, z: base.z + (team === 'blue' ? -48 : 48) };
    const offset = (this.randFn() - 0.5) * 4;
    for (const row of [0, 12, -12, 24, -24]) {
      for (const column of [0, -11, 11, -22, 22, -33, 33]) {
        const x = base.x + offset + column, y = base.y + 5.5 + row;
        const z = base.z + (team === 'blue' ? -48 : 48);
        pos.x = x; pos.y = y; pos.z = z;
        resolveActorContacts(pos, null, MAX_UNIT_RADIUS, world, selfId);
        if (pos.x === x && pos.y === y && pos.z === z) return pos;
      }
    }
    return pos;
  }

  private pushLog(
    text: string,
    tone: StarlightEventLogEntry['tone'],
    scope: StarlightTeam | 'all' = 'all',
  ): void {
    this.logs.unshift({
      id: this.logSeq++,
      text,
      tone,
      scope,
      time: Number(this.matchTime.toFixed(1)),
    });
    if (this.logs.length > 24) this.logs.pop();
  }

  private pushBroadcast(
    code: string,
    text: string,
    priority: CommandBroadcastNet['priority'],
    tone: CommandBroadcastNet['tone'],
    teamScope: StarlightTeam | 'all',
    directionPos?: Vec3Net,
  ): void {
    this.broadcasts.unshift({
      id: this.broadcastSeq++,
      code,
      text,
      priority,
      tone,
      teamScope,
      directionPos: directionPos ? { ...directionPos } : undefined,
      time: Number(this.matchTime.toFixed(1)),
      ttl: priority === 'critical' ? 7.5 : 5.5,
    });
    if (this.broadcasts.length > 5) this.broadcasts.pop();
  }

  private pushCombatShot(shot: Omit<CombatShotNet, 'id'>): void {
    this.recentShots.push({
      id: this.shotEventSeq++,
      ...shot,
      from: {
        x: Math.round(shot.from.x * 10) / 10,
        y: Math.round(shot.from.y * 10) / 10,
        z: Math.round(shot.from.z * 10) / 10,
      },
      to: {
        x: Math.round(shot.to.x * 10) / 10,
        y: Math.round(shot.to.y * 10) / 10,
        z: Math.round(shot.to.z * 10) / 10,
      },
      expiresAt: this.matchTime + 0.16,
    });
    if (this.recentShots.length > 26) {
      this.recentShots.shift();
    }
  }

  joinOrReconnect(params: {
    sessionToken: string;
    name: string;
    team: StarlightTeam;
    unitId?: StarlightUnitId;
    moduleId?: MechaModuleId;
  }): { player: RemotePlayerNet; reconnected: boolean } {
    const cleanToken = params.sessionToken.trim().slice(0, 64) || `tok-${this.seq++}`;
    const existingId = this.tokenToPlayerId.get(cleanToken);
    if (existingId && this.players.has(existingId)) {
      const p = this.players.get(existingId)!;
      p.connected = true;
      if (params.name.trim()) p.name = params.name.trim().slice(0, 18);
      return { player: toPublicPlayer(p, this.matchTime), reconnected: true };
    }

    const id = `slp-${this.seq++}`;
    const unitId: StarlightUnitId =
      params.unitId && Object.hasOwn(UNIT_ROLE_MAP, params.unitId) ? params.unitId : 'aegis-mk1';
    const moduleId: MechaModuleId =
      params.moduleId && Object.hasOwn(STARLIGHT_MECHA_MODULES, params.moduleId) ? params.moduleId : 'thermal_sink';
    const base = UNIT_STATS_BASE[unitId];
    const mod = STARLIGHT_MECHA_MODULES[moduleId];
    const wpn = STARLIGHT_WEAPONS[unitId];
    const maxShield = Math.round(base.maxShield * mod.shieldMult);
    const spawn = this.getTeamSpawn(params.team);

    const p: InternalPlayer = {
      id,
      sessionToken: cleanToken,
      openingUnit: unitId, ownedUnits: startingFrames(unitId), spentCredits: 0,
      energy: base.energyCapacity, boostExhausted: false,
      name: params.name.trim().slice(0, 18) || `星际卫士_${this.seq}`,
      team: params.team,
      unitId,
      role: UNIT_ROLE_MAP[unitId],
      moduleId,
      form: 'mecha',
      transformPhase: 'idle',
      transformCooldown: 0,
      transformTimer: 0,
      transformTarget: 'mecha',
      position: spawn,
      velocity: { x: 0, y: 0, z: 0 },
      yaw: params.team === 'blue' ? 0 : Math.PI,
      pitch: 0,
      lastProcessedSeq: 0,
      hp: base.maxHp,
      maxHp: base.maxHp,
      shield: maxShield,
      maxShield,
      ammo: wpn.ammoCapacity,
      maxAmmo: wpn.ammoCapacity,
      reloadingUntil: 0,
      alive: true,
      respawnTimer: 0,
      weaponHeat: 0,
      chassisHeat: 0,
      weaponOverheated: false,
      chassisOverheated: false,
      markedUntil: 0,
      spottedByEnemyUntil: 0,
      shieldDomeUntil: 0,
      overdriveUntil: 0,
      credits: 0,
      skillCharge: 0,
      skillCooldown: 0,
      skillActiveUntil: 0,
      connected: true,
      boosting: false,
      firing: false,
      lastPingAt: -10,
      lastRepairAt: -10,
      lastVentAt: -10,
      lastFireAt: -10,
      lastShotSeq: 0,
      seenShotSeqs: new Set<number>(),
      lastDamageAt: -10,
      lastInputAt: -10,
      upgradeCooldowns: { orbital_scan: 0, shield_overcharge: 0, forward_repair: 0 },
      stats: emptyStats(),
    };
    this.players.set(id, p);
    this.tokenToPlayerId.set(cleanToken, id);
    this.pushLog(
      `${p.name} 加入${p.team === 'blue' ? '蓝方星联' : '红方赤星'}（${getRoleLabel(p.role)}）`,
      p.team,
      'all',
    );
    return { player: toPublicPlayer(p, this.matchTime), reconnected: false };
  }

  disconnectPlayer(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    dropCargo(this.ctx, p);
    p.gate = undefined;
    p.connected = false;
    p.boosting = false;
    p.firing = false;
    p.velocity = { x: 0, y: 0, z: 0 };
  }

  getConnectedCount(): number {
    let count = 0;
    this.players.forEach((p) => {
      if (p.connected) count++;
    });
    return count;
  }

  isTokenConnected(sessionToken: string): boolean {
    const existingId = this.tokenToPlayerId.get(sessionToken);
    if (!existingId) return false;
    return Boolean(this.players.get(existingId)?.connected);
  }

  applyPlayerInput(playerId: string, intent: PlayerInputIntent): { ok: boolean; seq: number } {
    return applyPlayerInputAction(this.ctx, playerId, intent);
  }

  processFireShot(attackerId: string, intent: FireShotIntent): HitConfirmNet {
    return processFireShotAction(this.ctx, attackerId, intent);
  }

  applyRepair(
    healerId: string,
    targetKind: 'station' | 'shuttle',
    targetId: string,
  ): { ok: boolean; repaired: number; reason?: string } {
    return applyRepairAction(this.ctx, healerId, targetKind, targetId);
  }

  activatePlayerSkill(playerId: string): { ok: boolean; reason?: string } {
    return activatePlayerSkillAction(this.ctx, playerId);
  }

  triggerEventNow(kind?: DynamicEventKind): DynamicEventNet {
    return triggerDynamicEventAction(this.ctx, kind);
  }

  selectUnit(
    playerId: string,
    unitId: StarlightUnitId,
    moduleId?: MechaModuleId,
  ): { ok: boolean; reason?: string } {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'player_not_found' };
    if (p.alive && (p.cargo || dist3(p.position, homeOf(p.team)) > FRONTIER.berth))
      return { ok: false, reason: 'not_in_base' };
    if (!p.connected || this.winner) return { ok: false, reason: 'not_ready' };
    if (!Object.hasOwn(FRAME_COST, unitId)) return { ok: false, reason: 'invalid_unit' };
    if (moduleId && !Object.hasOwn(STARLIGHT_MECHA_MODULES, moduleId))
      return { ok: false, reason: 'invalid_module' };
    if (unitId === p.unitId) return moduleId ? this.selectModule(playerId, moduleId) : { ok: true };
    if (!p.ownedUnits.includes(unitId)) {
      const price = FRAME_COST[unitId];
      if (p.credits < price) return { ok: false, reason: 'insufficient_credits' };
      p.credits -= price;
      p.spentCredits += price;
      p.ownedUnits.push(unitId);
    }
    p.lastCut = undefined;
    // An active chassis effect cannot be carried over to another role.
    p.gate = undefined;
    p.overdriveUntil = p.shieldDomeUntil = p.skillActiveUntil = 0;
    p.transformPhase = 'idle';
    p.transformTimer = 0;
    p.transformTarget = p.form;
    const base = UNIT_STATS_BASE[unitId];
    if (moduleId && moduleId in STARLIGHT_MECHA_MODULES) {
      p.moduleId = moduleId;
    }
    const mod = STARLIGHT_MECHA_MODULES[p.moduleId];
    const wpn = STARLIGHT_WEAPONS[unitId];
    p.unitId = unitId;
    p.role = UNIT_ROLE_MAP[unitId];
    p.maxHp = base.maxHp;
    p.maxShield = Math.round(base.maxShield * mod.shieldMult);
    p.energy = base.energyCapacity;
    p.boostExhausted = false;
    p.hp = p.alive ? p.maxHp : 0;
    p.shield = p.maxShield;
    p.maxAmmo = wpn.ammoCapacity;
    p.ammo = wpn.ammoCapacity;
    p.reloadingUntil = 0;
    return { ok: true };
  }

  selectModule(playerId: string, moduleId: MechaModuleId): { ok: boolean; reason?: string } {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'player_not_found' };
    if (!p.connected || this.winner) return { ok: false, reason: 'not_ready' };
    if (p.alive && (p.cargo || dist3(p.position, homeOf(p.team)) > FRONTIER.berth))
      return { ok: false, reason: 'not_in_base' };
    if (!Object.hasOwn(STARLIGHT_MECHA_MODULES, moduleId)) return { ok: false, reason: 'invalid_module' };
    p.moduleId = moduleId;
    const base = UNIT_STATS_BASE[p.unitId];
    const mod = STARLIGHT_MECHA_MODULES[moduleId];
    p.maxShield = Math.round(base.maxShield * mod.shieldMult);
    p.shield = Math.min(p.shield, p.maxShield);
    return { ok: true };
  }

  requestTransform(playerId: string, targetForm: StarlightForm): { ok: boolean; reason?: string } {
    const p = this.players.get(playerId);
    if (!p || !p.alive || !p.connected) return { ok: false, reason: 'unavailable' };
    if (p.chassisOverheated) return { ok: false, reason: 'chassis_overheated' };
    if (p.transformCooldown > 0 || p.transformPhase !== 'idle') {
      return { ok: false, reason: 'transform_cooldown' };
    }
    if (p.form === targetForm) return { ok: false, reason: 'same_form' };
    const spec = UNIT_STATS_BASE[p.unitId];
    p.transformTarget = targetForm;
    p.transformPhase = 'entering';
    p.transformTimer = spec.transformDuration;
    p.transformCooldown = spec.transformCooldown;
    const heatAdd = p.role === 'skirmisher' || p.role === 'melee' ? 8 : 14;
    p.lastCut = undefined;
    if (!isRaging(p.unitId, p.overdriveUntil, this.matchTime))
      p.chassisHeat = clamp(p.chassisHeat + heatAdd * STARLIGHT_MECHA_MODULES[p.moduleId].heatGenMult, 0, 100);
    if (p.chassisHeat >= 100) p.chassisOverheated = true;
    return { ok: true };
  }

  requestReload(playerId: string): { ok: boolean; reason?: string } {
    if (this.winner) return { ok: false, reason: 'match_ended' };
    const p = this.players.get(playerId);
    if (!p || !p.alive || !p.connected) return { ok: false, reason: 'unavailable' };
    if (p.form === 'mecha' && isRaging(p.unitId, p.overdriveUntil, this.matchTime)) return { ok: false, reason: 'ammo_full' };
    if (p.reloadingUntil > this.matchTime) return { ok: false, reason: 'reloading' };
    if (p.ammo >= p.maxAmmo) return { ok: false, reason: 'ammo_full' };
    const wpn = STARLIGHT_WEAPONS[p.unitId];
    p.reloadingUntil = this.matchTime + wpn.reloadSec;
    return { ok: true };
  }

  activateFactionUpgrade(
    playerId: string,
    upgradeId: FactionUpgradeId,
  ): { ok: boolean; reason?: string } {
    if (this.winner) return { ok: false, reason: 'match_ended' };
    const p = this.players.get(playerId);
    if (!p || !p.connected) return { ok: false, reason: 'player_unavailable' };
    const cfg = STARLIGHT_FACTION_UPGRADE_CONFIG[upgradeId];
    if (!cfg) return { ok: false, reason: 'invalid_upgrade' };

    const faction = this.factions[p.team];
    if (faction.upgradeTeamCooldowns[upgradeId] > 0) return { ok: false, reason: 'team_cooldown' };
    if (p.upgradeCooldowns[upgradeId] > 0) return { ok: false, reason: 'player_cooldown' };
    if (faction.bankedEnergy < cfg.cost) return { ok: false, reason: 'insufficient_energy' };
    if (faction.bankedEnergy - cfg.cost < cfg.minVaultReserve) return { ok: false, reason: 'reserve_guard' };

    faction.bankedEnergy -= cfg.cost;
    faction.upgradeTeamCooldowns[upgradeId] = cfg.teamCooldown;
    p.upgradeCooldowns[upgradeId] = cfg.playerCooldown;

    if (upgradeId === 'orbital_scan') {
      faction.orbitalScanUntil = this.matchTime + cfg.duration;
      this.pushBroadcast('ORBITAL_SCAN', `${p.name} 启动轨道侦察扫描，敌方全图动向暴露！`, 'info', p.team, p.team);
      this.pushLog(`${p.name} 启动【${cfg.name}】，敌方全图动向暴露！`, p.team, p.team);
    } else if (upgradeId === 'shield_overcharge') {
      faction.shieldOverchargeUntil = this.matchTime + cfg.duration;
      for (const sh of this.shuttles) {
        if (sh.team === p.team && sh.status !== 'destroyed' && sh.status !== 'delivered') {
          sh.shield = sh.maxShield;
        }
      }
      this.players.forEach((mate) => {
        if (mate.team === p.team && mate.alive) {
          mate.shield = Math.min(mate.maxShield * 1.35, mate.shield + 110);
        }
      });
      this.pushBroadcast('SHIELD_OVERCHARGE', `${p.name} 启动舰队护盾过载，全军护盾强化！`, 'info', p.team, p.team);
      this.pushLog(`${p.name} 启动【${cfg.name}】，己方护航舰队护盾满载！`, p.team, p.team);
    } else if (upgradeId === 'forward_repair') {
      faction.forwardRepairUntil = this.matchTime + cfg.duration;
      for (const st of this.stations) {
        if (st.owner === p.team) {
          st.hp = Math.min(st.maxHp, st.hp + Math.round(st.maxHp * 0.4));
          if (st.hp >= st.maxHp * 0.45 && st.state === 'damaged') st.state = 'repairing';
        }
      }
      this.pushBroadcast('FORWARD_REPAIR', `${p.name} 启动前线维护支援，工业站点加速抢修！`, 'info', p.team, p.team);
      this.pushLog(`${p.name} 启动【${cfg.name}】，己方前线站点加速修复与精炼！`, p.team, p.team);
    }
    return { ok: true };
  }

  sendPing(
    playerId: string,
    kind: TacticalPingKind,
    position: Vec3Net,
  ): { ok: boolean; reason?: string; ping?: TacticalPingNet } {
    const p = this.players.get(playerId);
    if (!p || !p.connected) return { ok: false, reason: 'player_unavailable' };
    if (!(kind in TACTICAL_PING_LABELS)) return { ok: false, reason: 'invalid_ping' };
    if (
      !Number.isFinite(position.x) ||
      !Number.isFinite(position.y) ||
      !Number.isFinite(position.z)
    ) {
      return { ok: false, reason: 'invalid_position' };
    }
    if (this.matchTime - p.lastPingAt < STARLIGHT_MATCH_DEFAULTS.pingRateLimitSec) {
      return { ok: false, reason: 'rate_limited' };
    }
    const clampedPos: Vec3Net = {
      x: clamp(position.x, -STARLIGHT_MATCH_DEFAULTS.worldBoundXZ, STARLIGHT_MATCH_DEFAULTS.worldBoundXZ),
      y: clamp(position.y, STARLIGHT_MATCH_DEFAULTS.worldBoundYMin, STARLIGHT_MATCH_DEFAULTS.worldBoundYMax),
      z: clamp(position.z, -STARLIGHT_MATCH_DEFAULTS.worldBoundXZ, STARLIGHT_MATCH_DEFAULTS.worldBoundXZ),
    };
    if (dist3(p.position, clampedPos) > STARLIGHT_MATCH_DEFAULTS.pingMaxRange) {
      return { ok: false, reason: 'ping_out_of_range' };
    }

    p.lastPingAt = this.matchTime;
    const ping: TacticalPingNet = {
      id: `ping-${this.seq++}`,
      team: p.team,
      kind,
      label: TACTICAL_PING_LABELS[kind],
      senderId: p.id,
      senderName: p.name,
      position: clampedPos,
      ttl: STARLIGHT_MATCH_DEFAULTS.pingTtlSec,
      maxTtl: STARLIGHT_MATCH_DEFAULTS.pingTtlSec,
    };
    const teamPings = this.pings.filter((x) => x.team === p.team);
    if (teamPings.length >= 4) {
      const oldestIdx = this.pings.findIndex((x) => x.id === teamPings[0].id);
      if (oldestIdx >= 0) this.pings.splice(oldestIdx, 1);
    }
    this.pings.push(ping);
    return { ok: true, ping };
  }

  private hasNearbyShieldDome(team: StarlightTeam, pos: Vec3Net, radius: number): boolean {
    let shielded = false;
    this.players.forEach((p) => {
      if (
        p.team === team &&
        p.connected &&
        p.alive &&
        p.shieldDomeUntil > this.matchTime &&
        dist3(p.position, pos) <= radius
      ) {
        shielded = true;
      }
    });
    return shielded;
  }

  private isInsideEmpStorm(pos: Vec3Net): boolean {
    return Boolean(
      this.activeEvent &&
        this.activeEvent.kind === 'emp_storm' &&
        this.activeEvent.phase === 'active' &&
        dist3(pos, this.activeEvent.position) <= this.activeEvent.radius,
    );
  }

  private creditFactionEnergy(team: StarlightTeam, amount: number): void {
    if (this.winner || amount <= 0) return;
    const f = this.factions[team];
    f.bankedEnergy += amount;
    f.totalHarvested += amount;

    if (!f.nearVictoryAnnounced && f.bankedEnergy >= this.targetEnergy * 0.8) {
      f.nearVictoryAnnounced = true;
      this.pushBroadcast(
        'NEAR_VICTORY',
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}阵营能源已达 ${Math.round(f.bankedEnergy)}/${this.targetEnergy}，即将赢得决战！`,
        'critical',
        'gold',
        'all',
      );
    }

    if (f.bankedEnergy >= this.targetEnergy) {
      f.bankedEnergy = Math.min(f.bankedEnergy, this.targetEnergy + 200);
      this.winner = team;
      this.winReason = 'energy_target';
      this.pushBroadcast(
        'VICTORY',
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}率先达成 ${this.targetEnergy} 能源目标，夺取星域制空权！`,
        'critical',
        'gold',
        'all',
      );
      this.pushLog(
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}率先达成 ${this.targetEnergy} 能源目标，夺取胜利！`,
        'gold',
        'all',
      );
    }
  }

  private settleShuttleDelivery(sh: InternalShuttle): void {
    if (this.winner || this.settledShuttleIds.has(sh.id)) return;
    this.settledShuttleIds.add(sh.id);
    sh.status = 'delivered';

    const f = this.factions[sh.team];
    f.shuttlesDelivered += 1;
    this.creditFactionEnergy(sh.team, sh.cargoEnergy);

    const escorts = Array.from(sh.escortPlayerIds)
      .map((id) => this.players.get(id))
      .filter((p): p is InternalPlayer => Boolean(p && p.team === sh.team));
    if (escorts.length > 0) {
      const share = Math.round(sh.cargoEnergy / escorts.length);
      for (const ep of escorts) {
        ep.stats.energyDelivered += share;
        ep.credits += REWARDS.escort;
        ep.skillCharge = clamp(ep.skillCharge + 22, 0, 100);
      }
    }

    checkMissionProgressOnShuttleDelivered(this.ctx, sh);

    this.pushLog(
      `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇成功入库 +${sh.cargoEnergy} 阵营能源！（累计 ${Math.round(f.bankedEnergy)}/${this.targetEnergy}）`,
      sh.team,
      'all',
    );
  }

  private settleCrateRecovery(crate: CargoCrateNet, claimingTeam: StarlightTeam, claimers: InternalPlayer[]): void {
    if (this.winner || this.settledCrateIds.has(crate.id)) return;
    const p = claimers
      .filter((a) => !a.cargo)
      .sort((a, b) => dist3(a.position, crate.position) - dist3(b.position, crate.position))[0];
    if (!p) return;
    crate.recovered = true;
    p.cargo = { id: crate.id, sourceTeam: crate.sourceTeam, energyValue: crate.energyValue, progress: 0 };
    this.pushBroadcast(
      'CARGO_TAKEN',
      (claimingTeam === 'blue' ? '蓝方 ' : '红方 ') + p.name + ' 携带 ' + crate.energyValue + ' 能源，坐标已公开！',
      'critical',
      'gold',
      'all',
      p.position,
    );
  }

  canJoinTeam(team: StarlightTeam, token: string) {
    const prior = this.players.get(this.tokenToPlayerId.get(token.trim().slice(0, 64)) ?? '');
    const actual = prior?.team ?? team;
    return (
      prior?.connected ||
      [...this.players.values()].filter((p) => p.connected && p.team === actual).length < FRONTIER.squad
    );
  }

  travel(id: string, action: 'gate' | 'recall'): { ok: boolean; reason?: string } {
    const p = this.players.get(id);
    const now = this.matchTime;
    if (!p?.connected || !p.alive || this.winner) return { ok: false, reason: 'not_ready' };
    if (p.cargo) return { ok: false, reason: 'carrying' };
    if (this.isInsideEmpStorm(p.position)) return { ok: false, reason: 'emp' };
    if (action === 'recall') {
      if ((p.recallUntil ?? 0) > now) return { ok: false, reason: 'recall_cooldown' };
      p.position = this.getTeamSpawn(p.team, p.id);
      p.recallUntil = now + FRONTIER.recall;
      p.yaw = p.team === 'blue' ? 0 : Math.PI;
      p.pitch = 0;
    } else {
      const players = [...this.players.values()];
      const gate = players.find((a) => a.team === p.team && a.gate && a.gate.expires > now)?.gate;
      const origin = deliveryZone(p, this.stations);
      if (gate && origin.inside) {
        if ((p.jumpUntil ?? 0) > now) return { ok: false, reason: 'jump_cooldown' };
        if (this.isInsideEmpStorm(gate.position)) return { ok: false, reason: 'emp' };
        const world = {
          players,
          aiUnits: this.enableAi ? this.aiDirector.units : [],
          shuttles: this.shuttles,
          relays: this.relays,
          activeEvent: this.activeEvent,
        };
        let landing: Vec3Net | undefined;
        for (let i = 0; i < 16; i++) {
          const angle = (i * Math.PI) / 4;
          const r = i < 8 ? 12 : 23;
          const pos = {
            x: gate.position.x + r * Math.cos(angle),
            y: gate.position.y,
            z: gate.position.z + r * Math.sin(angle),
          };
          if (
            Math.max(Math.abs(pos.x), Math.abs(pos.z)) > STARLIGHT_MATCH_DEFAULTS.worldBoundXZ ||
            dist3(pos, homeOf(p.team === 'blue' ? 'red' : 'blue')) < FRONTIER.exclusion ||
            this.isInsideEmpStorm(pos)
          )
            continue;
          const test = { ...pos };
          resolveActorContacts(test, null, MAX_UNIT_RADIUS, world, id);
          if (dist3(test, pos) < 0.001) {
            landing = test;
            break;
          }
        }
        if (!landing) return { ok: false, reason: 'blocked_gate' };
        p.position = landing;
        p.jumpUntil = now + FRONTIER.transit;
      } else {
        if (p.role !== 'recon') return { ok: false, reason: gate ? 'gate_origin' : 'no_gate' };
        if ((p.deployUntil ?? 0) > now || gate) return { ok: false, reason: 'gate_cooldown' };
        if (
          dist3(p.position, homeOf(p.team)) <= FRONTIER.berth ||
          dist3(p.position, homeOf(p.team === 'blue' ? 'red' : 'blue')) < FRONTIER.exclusion
        )
          return { ok: false, reason: 'gate_exclusion' };
        p.gate = { position: { ...p.position }, expires: now + FRONTIER.gateLife };
        p.deployUntil = now + FRONTIER.deploy;
        this.pushBroadcast(
          'JUMP_READY',
          p.name + ' 已开虫洞，母港或己方站按 J 增援！',
          'critical',
          p.team,
          p.team,
          p.position,
        );
        this.pushLog(`${p.name} 已部署前线虫洞信标，母港或己方站按 J 增援！`, p.team, p.team);
        return { ok: true };
      }
    }
    p.velocity = { x: 0, y: 0, z: 0 };
    p.firing = p.boosting = false;
    p.warpSeq = (p.warpSeq ?? 0) + 1;
    return { ok: true };
  }

  private updateFrontier(dt: number) {
    const pilots = [...this.players.values()].filter((p) => p.connected && p.alive);
    for (const p of this.players.values()) {
      if (p.gate && p.gate.expires <= this.matchTime) p.gate = undefined;
      if (!p.connected || !p.alive) {
        dropCargo(this.ctx, p);
        continue;
      }
      if (
        p.hp < p.maxHp &&
        this.matchTime - p.lastDamageAt > 4.2 &&
        pilots.some((a) => a !== p && a.team === p.team && a.role === 'engineer' && dist3(p.position, a.position) <= 65)
      )
        p.hp = Math.min(p.maxHp, p.hp + dt * 9);
      const c = p.cargo;
      if (!c || this.winner) continue;
      p.spottedByEnemyUntil = Math.max(p.spottedByEnemyUntil, this.matchTime + 1);
      c.progress = deliveryZone(p, this.stations).inside ? Math.min(1, c.progress + dt / FRONTIER.handoff) : 0;
      if (c.progress < 1) continue;
      p.cargo = undefined;
      if (this.settledCrateIds.has(c.id)) continue;
      this.settledCrateIds.add(c.id);
      p.stats.cratesRecovered++;
      p.stats.energyDelivered += c.energyValue;
      p.credits += REWARDS.delivery;
      p.skillCharge = clamp(p.skillCharge + 20, 0, 100);
      this.creditFactionEnergy(p.team, c.energyValue);
      this.pushBroadcast(
        'CARGO_DELIVERED',
        p.name + ' 完成交付，能源 +' + c.energyValue,
        'critical',
        'gold',
        'all',
        p.position,
      );
    }
    if (this.winner) return;
    const units = this.enableAi ? [...pilots, ...this.aiDirector.units] : pilots;
    for (const b of this.batteries) {
      if (!b.hp) {
        if (this.matchTime < b.restoreAt) continue;
        b.hp = b.maxHp;
      }
      const lightRange = sentryRange(b.id);
      const light = lightRange !== undefined;
      const range = lightRange ?? FRONTIER.range;
      let best = Infinity;
      let target: (typeof units)[number] | undefined;
      for (const u of units) {
        if (!u.alive || u.team === b.team) continue;
        const d = dist3(u.position, b.position);
        if (d > range || d < 0.01) continue;
        // Keep a lock across crossing tracks. A close raider can draw fire
        // away from a distant patrol, but not continually reset the salvo.
        const score = d - (u.id === b.lockId ? 48 : 0) - ('connected' in u ? 45 : 0);
        if (score >= best) continue;
        // Rays originating inside their own emplacement skip that sphere.
        // A fixed 15 m start offset used to reverse the ray at close range.
        if (resolveCameraObstruction(b.position, u.position, { ...b.position }, 0.15, 0)) continue;
        target = u;
        best = score;
      }
      if (!target) {
        b.lockId = undefined;
        continue;
      }
      if (target.id !== b.lockId) {
        b.lockId = target.id;
        b.fireAt = this.matchTime + (light ? 0.48 : 1.25);
      }
      if (this.matchTime < b.fireAt) continue;
      b.fireAt = this.matchTime + (light ? 0.56 : 0.9);
      const kind = 'connected' in target ? 'player' : 'ai';
      const result = applyAuthoritativeDamageAction(this.ctx, null, kind, target.id, light ? 24 : 36, 1, b.team, b.position);
      this.pushCombatShot({
        team: b.team,
        shooterKind: 'ai',
        shooterId: b.id,
        from: b.position,
        to: target.position,
        hit: result.applied > 0,
        targetKind: kind,
        targetId: target.id,
      });
    }
  }

  private awardEventEnergy(
    eventId: string,
    team: StarlightTeam,
    amount: number,
    leadPlayer?: InternalPlayer,
  ): void {
    if (this.winner || this.settledEventIds.has(eventId)) return;
    this.settledEventIds.add(eventId);
    this.creditFactionEnergy(team, amount);
    if (leadPlayer) {
      leadPlayer.stats.energyDelivered += amount;
      leadPlayer.credits += REWARDS.event;
      leadPlayer.skillCharge = clamp(leadPlayer.skillCharge + 30, 0, 100);
    }
    checkMissionProgressOnEventComplete(this.ctx, team);
  }

  // ===== Main Authoritative Tick (30Hz) =====
  step(rawDt: number): void {
    const startMs = performance.now();
    const dt = clamp(rawDt, 0.001, 0.25);
    if (this.winner) {
      this.lastStepDurationMs = performance.now() - startMs;
      return;
    }

    this.tick += 1;
    this.matchTime += dt;

    if (this.matchTime >= this.matchDuration) {
      this.matchTime = this.matchDuration;
      if (this.factions.blue.bankedEnergy > this.factions.red.bankedEnergy) {
        this.winner = 'blue';
      } else if (this.factions.red.bankedEnergy > this.factions.blue.bankedEnergy) {
        this.winner = 'red';
      } else {
        this.winner = 'draw';
      }
      this.winReason = 'time_limit';
      this.pushBroadcast('TIME_UP', '战局时间结束，依据双方入库能源结算最终胜负！', 'critical', 'gold', 'all');
      this.pushLog('战局时间结束，依据双方入库阵营能源结算胜负！', 'gold', 'all');
      this.lastStepDurationMs = performance.now() - startMs;
      return;
    }

    this.updateCooldownsAndPlayers(dt);
    updateRelaysSystem(this.ctx, dt);
    if (this.enableAi) {
      this.stepAiDirector(dt);
    }
    updateStationsSystem(this.ctx, dt);
    updateShuttlesSystem(this.ctx, dt);
    updateCratesSystem(this.ctx, dt);
    this.updateFrontier(dt);
    updateDynamicEventsSystem(this.ctx, dt);
    // Moving objects can make contact even when no new input arrives.
    const players = Array.from(this.players.values());
    const world = {
      shuttles: this.shuttles, relays: this.relays, activeEvent: this.activeEvent,
      players, aiUnits: this.enableAi ? this.aiDirector.units : undefined,
    };
    for (const p of players) {
      if (p.connected && p.alive) resolveActorContacts(p.position, p.velocity, unitRadius(p), world, p.id);
    }
    for (const ai of world.aiUnits ?? []) {
      if (ai.alive) resolveActorContacts(ai.position, null, unitRadius(ai), world, ai.id);
    }
    updateSensorsAndVisibilitySystem(this.ctx);
    updateTacticalMissionsSystem(this.ctx, dt);
    this.updatePingsAndBroadcasts(dt);
    if (this.recentShots.length > 0) {
      this.recentShots = this.recentShots.filter((s) => s.expiresAt > this.matchTime);
    }

    this.lastStepDurationMs = performance.now() - startMs;
  }

  private stepAiDirector(dt: number): void {
    const targets: AiCombatTarget[] = [];
    this.players.forEach((p) => {
      if (!p.connected || !p.alive) return;
      targets.push({
        id: p.id,
        kind: 'player',
        carrying: !!p.cargo,
        unitId: p.unitId,
        team: p.team,
        position: p.position,
        hp: p.hp,
        maxHp: p.maxHp,
        isHeavy: p.role === 'heavy_guard' || p.role === 'energy_assault',
      });
    });
    for (const ai of this.aiDirector.units) {
      if (!ai.alive) continue;
      targets.push({
        id: ai.id,
        kind: 'ai',
        team: ai.team,
        position: ai.position,
        hp: ai.hp,
        maxHp: ai.maxHp,
        isHeavy: ai.archetype === 'escort' || ai.archetype === 'assault',
      });
    }
    for (const sh of this.shuttles) {
      if (sh.status === 'destroyed' || sh.status === 'delivered') continue;
      targets.push({
        id: sh.id,
        kind: 'shuttle',
        team: sh.team,
        position: sh.position,
        hp: sh.hp,
        maxHp: sh.maxHp,
        isHeavy: true,
      });
    }
    for (const st of this.stations) {
      if (!st.owner) continue;
      targets.push({
        id: st.id,
        kind: 'station',
        team: st.owner,
        position: st.position,
        hp: st.hp,
        maxHp: st.maxHp,
        isHeavy: true,
      });
    }

    this.aiDirector.step(dt, {
      matchTime: this.matchTime,
      stations: this.stations,
      shuttles: this.shuttles,
      relays: this.relays,
      crates: this.crates,
      activeEvent: this.activeEvent,
      blueEnergy: this.factions.blue.bankedEnergy,
      redEnergy: this.factions.red.bankedEnergy,
      blueBase: BLUE_CARRIER_POS,
      redBase: RED_CARRIER_POS,
      targets,
      onAiDamage: (attacker: InternalAiUnit, targetKind, targetId, damage) => {
        applyAuthoritativeDamageAction(this.ctx, null, targetKind, targetId, damage, 1.0, attacker.team, attacker.position);
      },
      onAiFire: (attacker: InternalAiUnit, targetPos, targetKind, targetId, hit) => {
        if (attacker.team === 'red') {
          attacker.spottedByBlueUntil = Math.max(attacker.spottedByBlueUntil, this.matchTime + 4.5);
        } else {
          attacker.spottedByRedUntil = Math.max(attacker.spottedByRedUntil, this.matchTime + 4.5);
        }
        this.pushCombatShot({
          team: attacker.team,
          shooterKind: 'ai',
          blade: attacker.unitId === 'zephyr-rx07' || undefined,
          cut: attacker.lastCut,
          shooterId: attacker.id,
          from: attacker.position,
          to: targetPos,
          hit,
          targetKind,
          targetId,
        });
      },
      onAiAlert: (team, text, pos) => {
        this.pushBroadcast('AI_PATROL_ALERT', text, 'warning', team, team, pos);
      },
      onAiSpotEnemy: (team, targetKind, targetId, durationSec) => {
        if (targetKind === 'player') {
          const p = this.players.get(targetId);
          if (p && p.team !== team) {
            p.spottedByEnemyUntil = Math.max(p.spottedByEnemyUntil, this.matchTime + durationSec);
            if (
              (p.unitId === 'solaris-omega' || p.unitId === 'titan-tn99') &&
              this.matchTime - this.aceSpottedAt >= 20
            ) {
              this.aceSpottedAt = this.matchTime;
              this.pushBroadcast('ACE_SPOTTED', `侦察警报：发现敌方主力王牌 ${p.name}！`, 'warning', 'warn', team, p.position);
            }
          }
        } else {
          const ai = this.aiDirector.getUnitById(targetId);
          if (ai && ai.team !== team) {
            if (team === 'blue') ai.spottedByBlueUntil = Math.max(ai.spottedByBlueUntil, this.matchTime + durationSec);
            else ai.spottedByRedUntil = Math.max(ai.spottedByRedUntil, this.matchTime + durationSec);
          }
        }
      },
    });
    this.lastAiDecisionMs = this.aiDirector.lastDecisionDurationMs;
  }

  private updateCooldownsAndPlayers(dt: number): void {
    for (const team of ['blue', 'red'] as const) {
      const f = this.factions[team];
      for (const uid of ['orbital_scan', 'shield_overcharge', 'forward_repair'] as const) {
        if (f.upgradeTeamCooldowns[uid] > 0) {
          f.upgradeTeamCooldowns[uid] = Math.max(0, f.upgradeTeamCooldowns[uid] - dt);
        }
      }
    }

    this.players.forEach((p) => {
      for (const uid of ['orbital_scan', 'shield_overcharge', 'forward_repair'] as const) {
        if (p.upgradeCooldowns[uid] > 0) {
          p.upgradeCooldowns[uid] = Math.max(0, p.upgradeCooldowns[uid] - dt);
        }
      }
      if (p.transformCooldown > 0) p.transformCooldown = Math.max(0, p.transformCooldown - dt);
      if (p.skillCooldown > 0) p.skillCooldown = Math.max(0, p.skillCooldown - dt);

      if (!p.alive) {
        p.respawnTimer = Math.max(0, p.respawnTimer - dt);
        if (p.respawnTimer <= 0 && p.connected) {
          p.alive = true;
          p.lastCut = undefined;
          p.overdriveUntil = p.skillActiveUntil = p.shieldDomeUntil = 0;
          p.position = this.getTeamSpawn(p.team, p.id);
          p.velocity = { x: 0, y: 0, z: 0 };
          p.energy = UNIT_STATS_BASE[p.unitId].energyCapacity;
          p.boostExhausted = false;
          p.hp = p.maxHp;
          p.shield = p.maxShield;
          p.ammo = p.maxAmmo;
          p.reloadingUntil = 0;
          p.weaponHeat = 0;
          p.chassisHeat = 0;
          p.weaponOverheated = false;
          p.chassisOverheated = false;
          p.form = 'mecha';
          p.transformPhase = 'idle';
        }
        return;
      }

      if (p.reloadingUntil > 0 && this.matchTime >= p.reloadingUntil) {
        p.reloadingUntil = 0;
        p.ammo = p.maxAmmo;
      }

      if (p.transformPhase === 'entering') {
        p.transformTimer -= dt;
        if (p.transformTimer <= 0) {
          p.lastCut = undefined;
          p.form = p.transformTarget;
          p.transformPhase = 'active';
          p.transformTimer = 0.25;
        }
      } else if (p.transformPhase === 'active') {
        p.transformTimer -= dt;
        if (p.transformTimer <= 0) {
          p.transformPhase = 'exiting';
          p.transformTimer = 0.2;
        }
      } else if (p.transformPhase === 'exiting') {
        p.transformTimer -= dt;
        if (p.transformTimer <= 0) {
          p.transformPhase = 'idle';
          p.transformTimer = 0;
        }
      }

      const inEmp = this.isInsideEmpStorm(p.position);
      const empCoolMult = inEmp ? 0.55 : 1.0;
      const modCoolMult = STARLIGHT_MECHA_MODULES[p.moduleId].coolingMult;

      if (!p.firing || p.weaponOverheated) {
        const wCool = (p.weaponOverheated ? 20 : 15) * empCoolMult * modCoolMult;
        p.weaponHeat = Math.max(0, p.weaponHeat - wCool * dt);
        if (p.weaponOverheated && p.weaponHeat <= 36) p.weaponOverheated = false;
      }
      if (!p.boosting) {
        const cCool = (p.chassisOverheated ? 19 : 13) * empCoolMult * modCoolMult;
        p.chassisHeat = Math.max(0, p.chassisHeat - cCool * dt);
        if (p.chassisOverheated && p.chassisHeat <= 36) p.chassisOverheated = false;
      }

      const basePos = p.team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS;
      const inCarrier = dist3(p.position, basePos) <= 72;
      if (inCarrier) {
        p.hp = Math.min(p.maxHp, p.hp + 28 * dt);
        p.shield = Math.min(p.maxShield, p.shield + 42 * dt);
      } else if (this.matchTime - p.lastDamageAt >= 4.2) {
        const shieldRegen = p.moduleId === 'sensor_array' ? 11 : 15;
        p.shield = Math.min(p.maxShield, p.shield + shieldRegen * dt);
      }

      p.skillCharge = clamp(p.skillCharge + 1.4 * dt, 0, 100);

      if (this.matchTime - p.lastInputAt > 0.25) {
        p.boosting = p.firing = false;
        const idleDrag = Math.exp(-(p.form === 'ship' ? 6 : 11) * dt);
        p.velocity.x *= idleDrag;
        p.velocity.y *= idleDrag;
        p.velocity.z *= idleDrag;
      }
    });
  }

  private updatePingsAndBroadcasts(dt: number): void {
    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].ttl -= dt;
      if (this.pings[i].ttl <= 0) this.pings.splice(i, 1);
    }
    for (let i = this.broadcasts.length - 1; i >= 0; i--) {
      this.broadcasts[i].ttl -= dt;
      if (this.broadcasts[i].ttl <= 0) this.broadcasts.splice(i, 1);
    }
  }

  getSnapshot(): StarlightSimSnapshot {
    return buildSimSnapshot(this.ctx);
  }

  canReadRoutes(id: string) {
    const p = this.players.get(id);
    return !!(p?.connected && p.alive && p.unitId === 'valkyrie-vx42');
  }

  getSnapshotForPlayer(id: string): StarlightSimSnapshot {
    const p = this.players.get(id);
    if (!p) throw new Error('Unknown snapshot recipient');
    return buildSimSnapshot(this.ctx, p.team, this.canReadRoutes(id));
  }

  getSnapshotForTeam(team: StarlightTeam): StarlightSimSnapshot {
    return buildSimSnapshot(this.ctx, team);
  }
}
