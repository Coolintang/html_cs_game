import {
  STARLIGHT_FACTION_UPGRADE_CONFIG,
  STARLIGHT_MATCH_DEFAULTS,
  TACTICAL_PING_LABELS,
  type CargoCrateNet,
  type ContributionStats,
  type DeployableRelayNet,
  type DynamicEventKind,
  type DynamicEventNet,
  type FactionStateNet,
  type FactionUpgradeId,
  type RemotePlayerNet,
  type ResourceStationNet,
  type StarlightEventLogEntry,
  type StarlightForm,
  type StarlightRoleId,
  type StarlightSimSnapshot,
  type StarlightTeam,
  type StarlightUnitId,
  type StationOperationalState,
  type TacticalPingKind,
  type TacticalPingNet,
  type TransportShuttleNet,
  type Vec3Net,
} from './starlightProtocol.ts';

export const BLUE_CARRIER_POS: Vec3Net = { x: 0, y: 18, z: 480 };
export const RED_CARRIER_POS: Vec3Net = { x: 0, y: 18, z: -480 };

export const STATION_BLUEPRINTS: Array<{
  id: 'A' | 'B' | 'C';
  name: string;
  moduleKind: ResourceStationNet['moduleKind'];
  moduleLabel: string;
  position: Vec3Net;
  captureRadius: number;
  maxHp: number;
  stockCap: number;
  extractRate: number;
}> = [
  {
    id: 'A',
    name: 'A · 苍穹精炼中继站',
    moduleKind: 'refinery_relay',
    moduleLabel: '精炼模块 + 雷达中继',
    position: { x: -380, y: 62, z: -45 },
    captureRadius: 42,
    maxHp: 1100,
    stockCap: 240,
    extractRate: 7.5,
  },
  {
    id: 'B',
    name: 'B · 星核主矿港',
    moduleKind: 'core_port',
    moduleLabel: '核心开采 + 主运输港',
    position: { x: 0, y: 0, z: 0 },
    captureRadius: 46,
    maxHp: 1350,
    stockCap: 280,
    extractRate: 10.5,
  },
  {
    id: 'C',
    name: 'C · 陨石开采坞',
    moduleKind: 'extractor_dock',
    moduleLabel: '陨石采掘 + 侧翼货坞',
    position: { x: 380, y: -54, z: 45 },
    captureRadius: 42,
    maxHp: 1100,
    stockCap: 260,
    extractRate: 8.5,
  },
];

export const UNIT_ROLE_MAP: Record<StarlightUnitId, StarlightRoleId> = {
  'aegis-mk1': 'engineer',
  'zephyr-rx07': 'skirmisher',
  'valkyrie-vx42': 'recon',
  'titan-tn99': 'heavy_guard',
  'solaris-omega': 'energy_assault',
};

const UNIT_STATS_BASE: Record<
  StarlightUnitId,
  { maxHp: number; maxShield: number; transformDuration: number; transformCooldown: number }
> = {
  'aegis-mk1': { maxHp: 230, maxShield: 150, transformDuration: 0.45, transformCooldown: 2.2 },
  'zephyr-rx07': { maxHp: 195, maxShield: 130, transformDuration: 0.24, transformCooldown: 1.05 },
  'valkyrie-vx42': { maxHp: 220, maxShield: 175, transformDuration: 0.42, transformCooldown: 2.0 },
  'titan-tn99': { maxHp: 365, maxShield: 255, transformDuration: 0.58, transformCooldown: 2.8 },
  'solaris-omega': { maxHp: 325, maxShield: 240, transformDuration: 0.4, transformCooldown: 1.9 },
};

const EVENT_ROTATION: DynamicEventKind[] = [
  'meteor_fall',
  'emp_storm',
  'ancient_relic',
  'orbital_supply',
];

function emptyStats(): ContributionStats {
  return {
    energyDelivered: 0,
    captures: 0,
    escortSec: 0,
    repairs: 0,
    interceptions: 0,
    cratesRecovered: 0,
    kills: 0,
    deaths: 0,
    damageDealt: 0,
  };
}

function dist3(a: Vec3Net, b: Vec3Net): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function createMulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildConvoyRoute(stationId: 'A' | 'B' | 'C', team: StarlightTeam): Vec3Net[] {
  const station = STATION_BLUEPRINTS.find((s) => s.id === stationId) ?? STATION_BLUEPRINTS[1];
  const base = team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS;
  const dockZ = team === 'blue' ? base.z - 22 : base.z + 22;
  const dock: Vec3Net = { x: base.x, y: base.y + 4, z: dockZ };
  const start: Vec3Net = {
    x: station.position.x,
    y: station.position.y + 18,
    z: station.position.z,
  };

  if (stationId === 'A') {
    const mid1: Vec3Net = {
      x: -280,
      y: 48,
      z: team === 'blue' ? 140 : -210,
    };
    const mid2: Vec3Net = {
      x: -135,
      y: 30,
      z: team === 'blue' ? 320 : -340,
    };
    return [start, mid1, mid2, dock];
  }
  if (stationId === 'C') {
    const mid1: Vec3Net = {
      x: 280,
      y: -26,
      z: team === 'blue' ? 210 : -140,
    };
    const mid2: Vec3Net = {
      x: 135,
      y: 4,
      z: team === 'blue' ? 340 : -320,
    };
    return [start, mid1, mid2, dock];
  }
  // Station B central lane with slight altitude arc
  const mid1: Vec3Net = {
    x: team === 'blue' ? -42 : 42,
    y: 26,
    z: team === 'blue' ? 165 : -165,
  };
  const mid2: Vec3Net = {
    x: team === 'blue' ? -18 : 18,
    y: 24,
    z: team === 'blue' ? 330 : -330,
  };
  return [start, mid1, mid2, dock];
}

interface InternalPlayer extends RemotePlayerNet {
  sessionToken: string;
  lastPingAt: number;
  upgradeCooldowns: Record<FactionUpgradeId, number>;
  transformTimer: number;
  transformTarget: StarlightForm;
  boosting: boolean;
  firing: boolean;
  lastDamageAt: number;
}

interface InternalShuttle extends TransportShuttleNet {
  loadingTimer: number;
  dockingTimer: number;
  lastHitAt: number;
  escortPlayerIds: Set<string>;
}

interface InternalFaction {
  team: StarlightTeam;
  bankedEnergy: number;
  totalHarvested: number;
  shuttlesDelivered: number;
  shuttlesLost: number;
  upgradeTeamCooldowns: Record<FactionUpgradeId, number>;
  orbitalScanUntil: number;
  shieldOverchargeUntil: number;
  forwardRepairUntil: number;
}

export interface StarlightSimOptions {
  roomId?: string;
  seed?: number;
  targetEnergy?: number;
  matchDurationSec?: number;
  firstEventDelaySec?: number;
  eventIntervalSec?: number;
  stationLockSec?: number;
}

export class StarlightWarSim {
  readonly roomId: string;
  private seed: number;
  private rand: () => number;
  readonly targetEnergy: number;
  readonly matchDuration: number;
  private firstEventDelaySec: number;
  private eventIntervalSec: number;
  private stationLockSec: number;

  tick = 0;
  matchTime = 0;
  winner: StarlightTeam | 'draw' | null = null;
  winReason: 'energy_target' | 'time_limit' | null = null;

  private factions: Record<StarlightTeam, InternalFaction>;
  private stations: ResourceStationNet[] = [];
  private shuttles: InternalShuttle[] = [];
  private crates: CargoCrateNet[] = [];
  private relays: DeployableRelayNet[] = [];
  private pings: TacticalPingNet[] = [];
  private players = new Map<string, InternalPlayer>();
  private tokenToPlayerId = new Map<string, string>();
  private botStationPresence: Record<'A' | 'B' | 'C', { blue: number; red: number }> = {
    A: { blue: 0, red: 0 },
    B: { blue: 0, red: 0 },
    C: { blue: 0, red: 0 },
  };

  private activeEvent: DynamicEventNet | null = null;
  private nextEventAt = 42;
  private eventIndex = 0;
  private lastEventSide = 1;

  // Authoritative idempotency sets
  private settledShuttleIds = new Set<string>();
  private settledCrateIds = new Set<string>();
  private settledEventIds = new Set<string>();

  private seq = 1;
  private logSeq = 1;
  private logs: StarlightEventLogEntry[] = [];

  // Runtime perf tracking
  lastStepDurationMs = 0;

  constructor(opts: StarlightSimOptions = {}) {
    this.roomId = opts.roomId ?? 'starlight-alpha';
    this.seed = opts.seed ?? 20260409;
    this.rand = createMulberry32(this.seed);
    this.targetEnergy = opts.targetEnergy ?? STARLIGHT_MATCH_DEFAULTS.targetEnergy;
    this.matchDuration = opts.matchDurationSec ?? STARLIGHT_MATCH_DEFAULTS.matchDurationSec;
    this.firstEventDelaySec = opts.firstEventDelaySec ?? 42;
    this.eventIntervalSec = opts.eventIntervalSec ?? 76;
    this.stationLockSec = opts.stationLockSec ?? 35;

    this.factions = {
      blue: this.createFaction('blue'),
      red: this.createFaction('red'),
    };
    this.initMatchState();
  }

  private createFaction(team: StarlightTeam): InternalFaction {
    return {
      team,
      bankedEnergy: 0,
      totalHarvested: 0,
      shuttlesDelivered: 0,
      shuttlesLost: 0,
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

  private initMatchState(): void {
    this.tick = 0;
    this.matchTime = 0;
    this.winner = null;
    this.winReason = null;
    this.factions = {
      blue: this.createFaction('blue'),
      red: this.createFaction('red'),
    };
    this.stations = STATION_BLUEPRINTS.map((bp) => ({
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
    this.shuttles = [];
    this.crates = [];
    this.relays = [];
    this.pings = [];
    this.activeEvent = null;
    this.nextEventAt = this.firstEventDelaySec;
    this.eventIndex = 0;
    this.settledShuttleIds.clear();
    this.settledCrateIds.clear();
    this.settledEventIds.clear();
    this.logs = [];
    this.pushLog('星域争夺已开启：占领浮空资源站、护航运输艇入库或抢收残骸货箱！', 'gold');
  }

  resetMatch(newSeed?: number): void {
    if (typeof newSeed === 'number') {
      this.seed = newSeed;
      this.rand = createMulberry32(this.seed);
    }
    this.initMatchState();
    this.players.forEach((p) => {
      const base = UNIT_STATS_BASE[p.unitId];
      const spawn = this.getTeamSpawn(p.team);
      p.position = { ...spawn };
      p.hp = base.maxHp;
      p.maxHp = base.maxHp;
      p.shield = base.maxShield;
      p.maxShield = base.maxShield;
      p.alive = true;
      p.respawnTimer = 0;
      p.form = 'mecha';
      p.transformPhase = 'idle';
      p.transformCooldown = 0;
      p.transformTimer = 0;
      p.weaponHeat = 0;
      p.chassisHeat = 0;
      p.weaponOverheated = false;
      p.chassisOverheated = false;
      p.markedUntil = 0;
      p.shieldDomeUntil = 0;
      p.overdriveUntil = 0;
      p.credits = 0;
      p.skillCharge = 0;
      p.skillActiveUntil = 0;
      p.upgradeCooldowns = { orbital_scan: 0, shield_overcharge: 0, forward_repair: 0 };
      p.stats = emptyStats();
    });
  }

  private getTeamSpawn(team: StarlightTeam): Vec3Net {
    const base = team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS;
    const jitterX = (this.rand() - 0.5) * 18;
    const zOff = team === 'blue' ? -24 : 24;
    return { x: base.x + jitterX, y: base.y + 4, z: base.z + zOff };
  }

  private pushLog(text: string, tone: StarlightEventLogEntry['tone']): void {
    this.logs.unshift({
      id: this.logSeq++,
      text,
      tone,
      time: Number(this.matchTime.toFixed(1)),
    });
    if (this.logs.length > 8) this.logs.pop();
  }

  joinOrReconnect(params: {
    sessionToken: string;
    name: string;
    team: StarlightTeam;
    unitId?: StarlightUnitId;
  }): { player: RemotePlayerNet; reconnected: boolean } {
    const cleanToken = params.sessionToken.trim().slice(0, 64) || `tok-${this.seq++}`;
    const existingId = this.tokenToPlayerId.get(cleanToken);
    if (existingId && this.players.has(existingId)) {
      const p = this.players.get(existingId)!;
      p.connected = true;
      if (params.name.trim()) p.name = params.name.trim().slice(0, 18);
      return { player: this.toPublicPlayer(p), reconnected: true };
    }

    const id = `slp-${this.seq++}`;
    const unitId: StarlightUnitId =
      params.unitId && params.unitId in UNIT_ROLE_MAP ? params.unitId : 'aegis-mk1';
    const base = UNIT_STATS_BASE[unitId];
    const spawn = this.getTeamSpawn(params.team);
    const p: InternalPlayer = {
      id,
      sessionToken: cleanToken,
      name: params.name.trim().slice(0, 18) || `星际卫士_${this.seq}`,
      team: params.team,
      unitId,
      role: UNIT_ROLE_MAP[unitId],
      form: 'mecha',
      transformPhase: 'idle',
      transformCooldown: 0,
      transformTimer: 0,
      transformTarget: 'mecha',
      position: spawn,
      yaw: params.team === 'blue' ? 0 : Math.PI,
      pitch: 0,
      hp: base.maxHp,
      maxHp: base.maxHp,
      shield: base.maxShield,
      maxShield: base.maxShield,
      alive: true,
      respawnTimer: 0,
      weaponHeat: 0,
      chassisHeat: 0,
      weaponOverheated: false,
      chassisOverheated: false,
      markedUntil: 0,
      shieldDomeUntil: 0,
      overdriveUntil: 0,
      credits: 0,
      skillCharge: 0,
      skillActiveUntil: 0,
      connected: true,
      boosting: false,
      firing: false,
      lastPingAt: -10,
      lastDamageAt: -10,
      upgradeCooldowns: { orbital_scan: 0, shield_overcharge: 0, forward_repair: 0 },
      stats: emptyStats(),
    };
    this.players.set(id, p);
    this.tokenToPlayerId.set(cleanToken, id);
    this.pushLog(
      `${p.name} 加入${p.team === 'blue' ? '蓝方星联' : '红方赤星'}（${this.getRoleLabel(p.role)}）`,
      p.team,
    );
    return { player: this.toPublicPlayer(p), reconnected: false };
  }

  disconnectPlayer(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.connected = false;
  }

  getConnectedCount(): number {
    let count = 0;
    this.players.forEach((p) => {
      if (p.connected) count++;
    });
    return count;
  }

  private getRoleLabel(role: StarlightRoleId): string {
    switch (role) {
      case 'engineer':
        return '工程机甲';
      case 'skirmisher':
        return '高机动游击';
      case 'recon':
        return '侦察机甲';
      case 'heavy_guard':
        return '重装守卫';
      case 'energy_assault':
        return '能量突击';
    }
  }

  updatePlayerState(
    playerId: string,
    payload: {
      position: Vec3Net;
      yaw: number;
      pitch: number;
      form: StarlightForm;
      boosting: boolean;
      firing: boolean;
      weaponHeat: number;
      chassisHeat: number;
      weaponOverheated: boolean;
      chassisOverheated: boolean;
      hp: number;
      shield: number;
      alive: boolean;
    },
  ): void {
    const p = this.players.get(playerId);
    if (!p) return;
    p.position.x = clamp(payload.position.x, -860, 860);
    p.position.y = clamp(payload.position.y, -260, 290);
    p.position.z = clamp(payload.position.z, -860, 860);
    p.yaw = clamp(payload.yaw, -100, 100);
    p.pitch = clamp(payload.pitch, -1.6, 1.6);
    p.boosting = Boolean(payload.boosting);
    p.firing = Boolean(payload.firing);
    p.weaponHeat = clamp(payload.weaponHeat, 0, 100);
    p.chassisHeat = clamp(payload.chassisHeat, 0, 100);
    p.weaponOverheated = Boolean(payload.weaponOverheated);
    p.chassisOverheated = Boolean(payload.chassisOverheated);
    p.hp = clamp(payload.hp, 0, p.maxHp);
    p.shield = clamp(payload.shield, 0, p.maxShield * 2);
    p.alive = Boolean(payload.alive);
    if (p.transformPhase === 'idle' && (payload.form === 'mecha' || payload.form === 'ship')) {
      p.form = payload.form;
    }
  }

  selectUnit(playerId: string, unitId: StarlightUnitId): { ok: boolean; reason?: string } {
    const p = this.players.get(playerId);
    if (!p) return { ok: false, reason: 'player_not_found' };
    if (!(unitId in UNIT_ROLE_MAP)) return { ok: false, reason: 'invalid_unit' };
    const base = UNIT_STATS_BASE[unitId];
    p.unitId = unitId;
    p.role = UNIT_ROLE_MAP[unitId];
    p.maxHp = base.maxHp;
    p.maxShield = base.maxShield;
    p.hp = Math.min(p.hp > 0 ? base.maxHp : 0, base.maxHp);
    p.shield = base.maxShield;
    return { ok: true };
  }

  requestTransform(playerId: string, targetForm: StarlightForm): { ok: boolean; reason?: string } {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return { ok: false, reason: 'unavailable' };
    if (p.chassisOverheated) return { ok: false, reason: 'chassis_overheated' };
    if (p.transformCooldown > 0) return { ok: false, reason: 'transform_cooldown' };
    if (p.form === targetForm && p.transformPhase === 'idle') return { ok: false, reason: 'same_form' };
    const spec = UNIT_STATS_BASE[p.unitId];
    p.transformTarget = targetForm;
    p.transformPhase = 'entering';
    p.transformTimer = spec.transformDuration;
    p.transformCooldown = spec.transformCooldown;
    const heatAdd = p.role === 'skirmisher' ? 8 : 14;
    p.chassisHeat = clamp(p.chassisHeat + heatAdd, 0, 100);
    if (p.chassisHeat >= 100) p.chassisOverheated = true;
    return { ok: true };
  }

  reportBotStationPresence(presence: Record<'A' | 'B' | 'C', { blue: number; red: number }>): void {
    for (const id of ['A', 'B', 'C'] as const) {
      const entry = presence[id];
      if (!entry) continue;
      this.botStationPresence[id] = {
        blue: clamp(Math.round(entry.blue), 0, 16),
        red: clamp(Math.round(entry.red), 0, 16),
      };
    }
  }

  reportKill(
    playerId: string,
    victimKind: 'bot' | 'player',
    creditReward: number,
    damageDealt = 0,
  ): void {
    const p = this.players.get(playerId);
    if (!p || this.winner) return;
    p.stats.kills += 1;
    p.stats.damageDealt += clamp(damageDealt, 0, 4000);
    p.credits += clamp(Math.round(creditReward), 0, 400);
    p.skillCharge = clamp(p.skillCharge + (victimKind === 'player' ? 35 : 22), 0, 100);
  }

  applyDamage(
    attackerId: string,
    targetKind: 'station' | 'shuttle' | 'player' | 'relay' | 'event_node',
    targetId: string,
    rawAmount: number,
  ): { ok: boolean; applied: number; destroyed?: boolean; reason?: string } {
    if (this.winner) return { ok: false, applied: 0, reason: 'match_ended' };
    const attacker = this.players.get(attackerId);
    if (!attacker || !attacker.alive) return { ok: false, applied: 0, reason: 'attacker_unavailable' };
    const amount = clamp(rawAmount, 1, 240);

    if (targetKind === 'station') {
      const st = this.stations.find((s) => s.id === targetId);
      if (!st || !st.owner || st.owner === attacker.team) {
        return { ok: false, applied: 0, reason: 'invalid_station_target' };
      }
      // Heavy guard shield dome reduces station damage
      const protectedByGuard = this.hasNearbyShieldDome(st.owner, st.position, 72);
      const finalDmg = Math.round(amount * (protectedByGuard ? 0.45 : 1));
      st.hp = Math.max(Math.round(st.maxHp * 0.12), st.hp - finalDmg);
      attacker.stats.damageDealt += finalDmg;
      if (st.hp < st.maxHp * 0.45 && st.state !== 'damaged') {
        st.state = 'damaged';
        this.pushLog(`${st.name} 工业模块严重受损，产出大幅下降！`, 'warn');
      }
      return { ok: true, applied: finalDmg };
    }

    if (targetKind === 'shuttle') {
      const sh = this.shuttles.find((s) => s.id === targetId);
      if (!sh || sh.team === attacker.team || sh.status === 'destroyed' || sh.status === 'delivered') {
        return { ok: false, applied: 0, reason: 'invalid_shuttle_target' };
      }
      const markedMult = sh.slowedUntil > this.matchTime ? 1.2 : 1.0;
      const domeMult = sh.shieldedByUnit ? 0.48 : 1.0;
      let dmg = Math.round(amount * markedMult * domeMult);
      sh.lastHitAt = this.matchTime;
      sh.underAttack = true;
      if (sh.shield > 0) {
        const absorbed = Math.min(sh.shield, dmg);
        sh.shield -= absorbed;
        dmg -= absorbed;
      }
      if (dmg > 0) {
        sh.hp = Math.max(0, sh.hp - dmg);
      }
      attacker.stats.damageDealt += amount;
      if (sh.hp <= 0) {
        this.destroyShuttle(sh, attacker);
        return { ok: true, applied: amount, destroyed: true };
      }
      return { ok: true, applied: amount, destroyed: false };
    }

    if (targetKind === 'relay') {
      const idx = this.relays.findIndex((r) => r.id === targetId);
      if (idx < 0) return { ok: false, applied: 0, reason: 'relay_not_found' };
      const relay = this.relays[idx];
      if (relay.team === attacker.team) return { ok: false, applied: 0, reason: 'friendly_fire' };
      relay.hp = Math.max(0, relay.hp - amount);
      attacker.stats.damageDealt += amount;
      if (relay.hp <= 0) {
        this.relays.splice(idx, 1);
        this.pushLog(`${attacker.name} 摧毁了敌方工程维修中继信标！`, attacker.team);
        return { ok: true, applied: amount, destroyed: true };
      }
      return { ok: true, applied: amount, destroyed: false };
    }

    if (targetKind === 'event_node') {
      const ev = this.activeEvent;
      if (!ev || ev.id !== targetId || ev.phase !== 'active' || ev.kind !== 'meteor_fall' || !ev.hp) {
        return { ok: false, applied: 0, reason: 'invalid_event_node' };
      }
      ev.hp = Math.max(0, ev.hp - amount);
      attacker.stats.damageDealt += amount;
      if (ev.hp <= 0) {
        this.awardEventEnergy(ev.id, attacker.team, ev.rewardEnergy, attacker);
        ev.owner = attacker.team;
        ev.phase = 'cleanup';
        ev.timeRemaining = 4;
        this.pushLog(
          `${attacker.name} 击碎富矿陨星核心，为${attacker.team === 'blue' ? '蓝方' : '红方'}入库 +${ev.rewardEnergy} 阵营能源！`,
          'gold',
        );
        return { ok: true, applied: amount, destroyed: true };
      }
      return { ok: true, applied: amount, destroyed: false };
    }

    if (targetKind === 'player') {
      const victim = this.players.get(targetId);
      if (!victim || !victim.alive || victim.team === attacker.team) {
        return { ok: false, applied: 0, reason: 'invalid_player_target' };
      }
      const markMult = victim.markedUntil > this.matchTime ? 1.2 : 1.0;
      const shieldDomeMult = victim.shieldDomeUntil > this.matchTime ? 0.35 : 1.0;
      let dmg = Math.round(amount * markMult * shieldDomeMult);
      victim.lastDamageAt = this.matchTime;
      if (victim.shield > 0) {
        const ab = Math.min(victim.shield, dmg);
        victim.shield -= ab;
        dmg -= ab;
      }
      if (dmg > 0) victim.hp = Math.max(0, victim.hp - dmg);
      attacker.stats.damageDealt += amount;
      if (victim.hp <= 0) {
        victim.alive = false;
        victim.respawnTimer = 4.5;
        victim.stats.deaths += 1;
        attacker.stats.kills += 1;
        attacker.credits += 180;
        attacker.skillCharge = clamp(attacker.skillCharge + 35, 0, 100);
        this.pushLog(`${attacker.name} 击毁了 ${victim.name}！`, attacker.team);
        return { ok: true, applied: amount, destroyed: true };
      }
      return { ok: true, applied: amount, destroyed: false };
    }

    return { ok: false, applied: 0, reason: 'unknown_target' };
  }

  applyRepair(
    healerId: string,
    targetKind: 'station' | 'shuttle',
    targetId: string,
    rawAmount: number,
  ): { ok: boolean; repaired: number; reason?: string } {
    if (this.winner) return { ok: false, repaired: 0, reason: 'match_ended' };
    const healer = this.players.get(healerId);
    if (!healer || !healer.alive) return { ok: false, repaired: 0, reason: 'healer_unavailable' };
    const roleBonus = healer.role === 'engineer' ? 1.65 : 0.75;
    const amount = Math.round(clamp(rawAmount, 1, 180) * roleBonus);

    if (targetKind === 'station') {
      const st = this.stations.find((s) => s.id === targetId);
      if (!st || st.owner !== healer.team) {
        return { ok: false, repaired: 0, reason: 'invalid_station' };
      }
      if (dist3(healer.position, st.position) > st.captureRadius + 55) {
        return { ok: false, repaired: 0, reason: 'out_of_range' };
      }
      const before = st.hp;
      st.hp = Math.min(st.maxHp, st.hp + amount);
      const delta = st.hp - before;
      if (delta > 0) {
        healer.stats.repairs += delta;
        healer.credits += Math.round(delta * 0.25);
        st.state = st.hp < st.maxHp ? 'repairing' : 'mining';
      }
      return { ok: true, repaired: delta };
    }

    if (targetKind === 'shuttle') {
      const sh = this.shuttles.find((s) => s.id === targetId);
      if (!sh || sh.team !== healer.team || sh.status === 'destroyed' || sh.status === 'delivered') {
        return { ok: false, repaired: 0, reason: 'invalid_shuttle' };
      }
      if (dist3(healer.position, sh.position) > 90) {
        return { ok: false, repaired: 0, reason: 'out_of_range' };
      }
      const before = sh.hp;
      sh.hp = Math.min(sh.maxHp, sh.hp + amount);
      sh.shield = Math.min(sh.maxShield, sh.shield + Math.round(amount * 0.5));
      const delta = sh.hp - before;
      if (delta > 0) {
        healer.stats.repairs += delta;
        healer.credits += Math.round(delta * 0.3);
      }
      return { ok: true, repaired: delta };
    }

    return { ok: false, repaired: 0, reason: 'invalid_target' };
  }

  activatePlayerSkill(playerId: string, pos?: Vec3Net): { ok: boolean; reason?: string } {
    if (this.winner) return { ok: false, reason: 'match_ended' };
    const p = this.players.get(playerId);
    if (!p || !p.alive) return { ok: false, reason: 'unavailable' };
    const origin = pos ?? p.position;

    if (p.role === 'engineer') {
      // Deploy repair & relay beacon + immediate repair pulse on nearby stations/shuttles
      this.relays = this.relays.filter((r) => r.ownerId !== p.id);
      this.relays.push({
        id: `relay-${this.seq++}`,
        team: p.team,
        ownerId: p.id,
        position: { x: clamp(origin.x, -800, 800), y: clamp(origin.y, -220, 240), z: clamp(origin.z, -800, 800) },
        radius: 85,
        hp: 340,
        maxHp: 340,
        ttl: 24,
      });
      let repairedTotal = 0;
      for (const st of this.stations) {
        if (st.owner === p.team && dist3(origin, st.position) <= 115) {
          const before = st.hp;
          st.hp = Math.min(st.maxHp, st.hp + 260);
          repairedTotal += st.hp - before;
          if (st.hp >= st.maxHp * 0.45 && st.state === 'damaged') st.state = 'repairing';
        }
      }
      for (const sh of this.shuttles) {
        if (sh.team === p.team && sh.status !== 'destroyed' && sh.status !== 'delivered' && dist3(origin, sh.position) <= 115) {
          const before = sh.hp;
          sh.hp = Math.min(sh.maxHp, sh.hp + 180);
          sh.shield = Math.min(sh.maxShield, sh.shield + 120);
          repairedTotal += sh.hp - before;
        }
      }
      p.stats.repairs += repairedTotal;
      p.skillActiveUntil = this.matchTime + 6;
      this.pushLog(`${p.name} 部署了工程维修中继信标！`, p.team);
      return { ok: true };
    }

    if (p.role === 'heavy_guard') {
      p.shieldDomeUntil = this.matchTime + 8;
      p.shield = Math.min(p.maxShield * 1.8, p.shield + 180);
      p.skillActiveUntil = this.matchTime + 8;
      for (const sh of this.shuttles) {
        if (sh.team === p.team && dist3(origin, sh.position) <= 85) {
          sh.shield = Math.min(sh.maxShield, sh.shield + 140);
        }
      }
      this.pushLog(`${p.name} 展开重装壁垒穹盾，掩护周边据点与运输艇！`, p.team);
      return { ok: true };
    }

    if (p.role === 'recon') {
      p.skillActiveUntil = this.matchTime + 10;
      let markedCount = 0;
      this.players.forEach((other) => {
        if (other.team !== p.team && other.alive && dist3(origin, other.position) <= 165) {
          other.markedUntil = this.matchTime + 10;
          markedCount++;
        }
      });
      for (const sh of this.shuttles) {
        if (sh.team !== p.team && sh.status === 'en_route' && dist3(origin, sh.position) <= 185) {
          sh.slowedUntil = this.matchTime + 8;
          markedCount++;
        }
      }
      this.pushLog(`${p.name} 发动广域侦察干扰脉冲，标记 ${markedCount} 个敌方目标！`, p.team);
      return { ok: true };
    }

    if (p.role === 'skirmisher') {
      p.overdriveUntil = this.matchTime + 7;
      p.skillActiveUntil = this.matchTime + 7;
      p.transformCooldown = 0;
      p.chassisHeat = clamp(p.chassisHeat + 16, 0, 100);
      this.pushLog(`${p.name} 启动游击超频冲锋！`, p.team);
      return { ok: true };
    }

    // energy_assault
    p.overdriveUntil = this.matchTime + 4;
    p.skillActiveUntil = this.matchTime + 4;
    p.chassisHeat = clamp(p.chassisHeat + 24, 0, 100);
    this.pushLog(`${p.name} 释放天穹轨道聚能过载！`, p.team);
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
    if (faction.upgradeTeamCooldowns[upgradeId] > 0) {
      return { ok: false, reason: 'team_cooldown' };
    }
    if (p.upgradeCooldowns[upgradeId] > 0) {
      return { ok: false, reason: 'player_cooldown' };
    }
    if (faction.bankedEnergy < cfg.cost) {
      return { ok: false, reason: 'insufficient_energy' };
    }
    if (faction.bankedEnergy - cfg.cost < cfg.minVaultReserve) {
      return { ok: false, reason: 'reserve_guard' };
    }

    faction.bankedEnergy -= cfg.cost;
    faction.upgradeTeamCooldowns[upgradeId] = cfg.teamCooldown;
    p.upgradeCooldowns[upgradeId] = cfg.playerCooldown;

    if (upgradeId === 'orbital_scan') {
      faction.orbitalScanUntil = this.matchTime + cfg.duration;
      this.pushLog(`${p.name} 启动【${cfg.name}】，敌方全图动向暴露！`, p.team);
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
      this.pushLog(`${p.name} 启动【${cfg.name}】，己方护航舰队护盾满载！`, p.team);
    } else if (upgradeId === 'forward_repair') {
      faction.forwardRepairUntil = this.matchTime + cfg.duration;
      for (const st of this.stations) {
        if (st.owner === p.team) {
          st.hp = Math.min(st.maxHp, st.hp + Math.round(st.maxHp * 0.4));
          if (st.hp >= st.maxHp * 0.45 && st.state === 'damaged') st.state = 'repairing';
        }
      }
      this.pushLog(`${p.name} 启动【${cfg.name}】，己方前线站点加速修复与精炼！`, p.team);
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
    if (this.matchTime - p.lastPingAt < STARLIGHT_MATCH_DEFAULTS.pingRateLimitSec) {
      return { ok: false, reason: 'rate_limited' };
    }
    p.lastPingAt = this.matchTime;
    const ping: TacticalPingNet = {
      id: `ping-${this.seq++}`,
      team: p.team,
      kind,
      label: TACTICAL_PING_LABELS[kind],
      senderId: p.id,
      senderName: p.name,
      position: {
        x: clamp(position.x, -860, 860),
        y: clamp(position.y, -260, 290),
        z: clamp(position.z, -860, 860),
      },
      ttl: STARLIGHT_MATCH_DEFAULTS.pingTtlSec,
      maxTtl: STARLIGHT_MATCH_DEFAULTS.pingTtlSec,
    };
    // Keep max 4 active pings per team to prevent clutter
    const sameTeam = this.pings.filter((item) => item.team === p.team);
    if (sameTeam.length >= 4) {
      const oldestId = sameTeam[0].id;
      this.pings = this.pings.filter((item) => item.id !== oldestId);
    }
    this.pings.push(ping);
    return { ok: true, ping };
  }

  private hasNearbyShieldDome(team: StarlightTeam, pos: Vec3Net, radius: number): boolean {
    let shielded = false;
    this.players.forEach((p) => {
      if (
        p.connected &&
        p.alive &&
        p.team === team &&
        p.shieldDomeUntil > this.matchTime &&
        dist3(p.position, pos) <= radius
      ) {
        shielded = true;
      }
    });
    return shielded;
  }

  private destroyShuttle(sh: InternalShuttle, killer?: InternalPlayer): void {
    if (sh.status === 'destroyed' || sh.status === 'delivered') return;
    sh.status = 'destroyed';
    this.factions[sh.team].shuttlesLost += 1;

    const originSt = this.stations.find((s) => s.id === sh.originStationId);
    if (originSt && originSt.activeShuttleId === sh.id) {
      originSt.activeShuttleId = null;
      originSt.loadProgress = 0;
    }

    if (killer) {
      killer.stats.interceptions += 1;
      killer.credits += 140;
      killer.skillCharge = clamp(killer.skillCharge + 30, 0, 100);
    }

    // Spawn salvageable cargo crate if cargo exists
    const dropValue = Math.round(sh.cargoEnergy * 0.85);
    if (dropValue > 0 && !this.winner) {
      const crate: CargoCrateNet = {
        id: `crate-${this.seq++}`,
        sourceTeam: sh.team,
        energyValue: dropValue,
        position: { ...sh.position },
        ttl: STARLIGHT_MATCH_DEFAULTS.crateTtlSec,
        maxTtl: STARLIGHT_MATCH_DEFAULTS.crateTtlSec,
        claimingTeam: null,
        claimProgress: 0,
        recovered: false,
      };
      this.crates.push(crate);
      this.pushLog(
        `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇被拦截！掉落 ${dropValue} 能源货箱，双方均可回收！`,
        'warn',
      );
    }
  }

  private bankEnergy(team: StarlightTeam, amount: number): void {
    if (this.winner || amount <= 0) return;
    const faction = this.factions[team];
    faction.bankedEnergy = Math.min(this.targetEnergy, faction.bankedEnergy + amount);
    faction.totalHarvested += amount;
    if (faction.bankedEnergy >= this.targetEnergy) {
      this.winner = team;
      this.winReason = 'energy_target';
      this.pushLog(
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}率先达成 ${this.targetEnergy} 阵营能源目标，赢得星域控制权！`,
        'gold',
      );
    }
  }

  private settleShuttleDelivery(sh: InternalShuttle): boolean {
    if (this.winner) return false;
    if (this.settledShuttleIds.has(sh.id)) return false;
    this.settledShuttleIds.add(sh.id);
    sh.status = 'delivered';
    this.factions[sh.team].shuttlesDelivered += 1;

    const originSt = this.stations.find((s) => s.id === sh.originStationId);
    if (originSt && originSt.activeShuttleId === sh.id) {
      originSt.activeShuttleId = null;
      originSt.loadProgress = 0;
    }

    this.bankEnergy(sh.team, sh.cargoEnergy);
    // Attribute transported energy to escorting teammates
    if (sh.escortPlayerIds.size > 0) {
      const share = Math.round(sh.cargoEnergy / sh.escortPlayerIds.size);
      sh.escortPlayerIds.forEach((pid) => {
        const escort = this.players.get(pid);
        if (escort) {
          escort.stats.energyDelivered += share;
          escort.credits += 65;
        }
      });
    }
    this.pushLog(
      `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇安全入港！阵营能源 +${sh.cargoEnergy}`,
      sh.team,
    );
    return true;
  }

  private settleCrateRecovery(crate: CargoCrateNet, team: StarlightTeam, claimers: InternalPlayer[]): boolean {
    if (this.winner) return false;
    if (this.settledCrateIds.has(crate.id)) return false;
    this.settledCrateIds.add(crate.id);
    crate.recovered = true;
    this.bankEnergy(team, crate.energyValue);
    for (const c of claimers) {
      c.stats.cratesRecovered += 1;
      c.stats.energyDelivered += Math.round(crate.energyValue / Math.max(1, claimers.length));
      c.credits += 95;
    }
    this.pushLog(
      `${team === 'blue' ? '蓝方' : '红方'}成功回收星际货箱！阵营能源 +${crate.energyValue}`,
      team,
    );
    return true;
  }

  private awardEventEnergy(
    eventId: string,
    team: StarlightTeam,
    amount: number,
    scorer?: InternalPlayer,
  ): boolean {
    if (this.winner) return false;
    if (this.settledEventIds.has(eventId)) return false;
    this.settledEventIds.add(eventId);
    this.bankEnergy(team, amount);
    if (scorer) {
      scorer.stats.energyDelivered += amount;
      scorer.credits += 120;
    }
    return true;
  }

  step(rawDt: number): void {
    const startMs = performance.now();
    const dt = clamp(rawDt, 0.001, 0.25);
    this.tick += 1;

    if (this.winner) {
      this.lastStepDurationMs = performance.now() - startMs;
      return;
    }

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
      this.pushLog('战局时间结束，依据双方入库阵营能源结算胜负！', 'gold');
      this.lastStepDurationMs = performance.now() - startMs;
      return;
    }

    this.updateCooldownsAndPlayers(dt);
    this.updateRelays(dt);
    this.updateStations(dt);
    this.updateShuttles(dt);
    this.updateCrates(dt);
    this.updateDynamicEvents(dt);
    this.updatePings(dt);

    this.lastStepDurationMs = performance.now() - startMs;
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
      if (p.transformCooldown > 0) {
        p.transformCooldown = Math.max(0, p.transformCooldown - dt);
      }
      if (p.transformPhase === 'entering') {
        p.transformTimer -= dt;
        if (p.transformTimer <= 0) {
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

      if (!p.alive && p.respawnTimer > 0) {
        p.respawnTimer = Math.max(0, p.respawnTimer - dt);
        if (p.respawnTimer <= 0) {
          p.alive = true;
          p.hp = p.maxHp;
          p.shield = p.maxShield;
          p.position = this.getTeamSpawn(p.team);
          p.weaponHeat = 0;
          p.chassisHeat = 0;
          p.weaponOverheated = false;
          p.chassisOverheated = false;
        }
      }

      // Passive cooling check when player isn't sending client overrides (e.g. headless tests)
      const inEmp =
        this.activeEvent?.kind === 'emp_storm' &&
        this.activeEvent.phase === 'active' &&
        dist3(p.position, this.activeEvent.position) <= this.activeEvent.radius;
      const coolMult = inEmp ? 0.55 : 1.0;
      if (!p.boosting && p.chassisHeat > 0) {
        p.chassisHeat = Math.max(0, p.chassisHeat - 16 * coolMult * dt);
        if (p.chassisOverheated && p.chassisHeat <= 32) p.chassisOverheated = false;
      }
    });
  }

  private updateRelays(dt: number): void {
    for (let i = this.relays.length - 1; i >= 0; i--) {
      const r = this.relays[i];
      r.ttl -= dt;
      if (r.ttl <= 0) {
        this.relays.splice(i, 1);
        continue;
      }
      // Passively repair friendly stations & shuttles in range
      for (const st of this.stations) {
        if (st.owner === r.team && st.hp < st.maxHp && dist3(r.position, st.position) <= r.radius + st.captureRadius) {
          st.hp = Math.min(st.maxHp, st.hp + 34 * dt);
          if (st.hp >= st.maxHp * 0.45 && st.state === 'damaged') st.state = 'repairing';
        }
      }
      for (const sh of this.shuttles) {
        if (
          sh.team === r.team &&
          sh.status !== 'destroyed' &&
          sh.status !== 'delivered' &&
          dist3(r.position, sh.position) <= r.radius
        ) {
          sh.hp = Math.min(sh.maxHp, sh.hp + 26 * dt);
          sh.shield = Math.min(sh.maxShield, sh.shield + 20 * dt);
        }
      }
    }
  }

  private updateStations(dt: number): void {
    const blueRefineryBonus =
      this.stations[0].owner === 'blue' && this.stations[0].hp >= this.stations[0].maxHp * 0.45 ? 1.2 : 1.0;
    const redRefineryBonus =
      this.stations[0].owner === 'red' && this.stations[0].hp >= this.stations[0].maxHp * 0.45 ? 1.2 : 1.0;

    for (const st of this.stations) {
      if (st.lockTimer > 0) {
        st.lockTimer = Math.max(0, st.lockTimer - dt);
      }

      // Check player presence + weighted bot presence
      let blueWeight = this.botStationPresence[st.id].blue * 0.32;
      let redWeight = this.botStationPresence[st.id].red * 0.32;
      const bluePresent: InternalPlayer[] = [];
      const redPresent: InternalPlayer[] = [];

      this.players.forEach((p) => {
        if (!p.connected || !p.alive) return;
        if (dist3(p.position, st.position) <= st.captureRadius) {
          const roleCapBonus = p.role === 'skirmisher' ? 1.3 : 1.0;
          if (p.team === 'blue') {
            blueWeight += 1.45 * roleCapBonus;
            bluePresent.push(p);
          } else {
            redWeight += 1.45 * roleCapBonus;
            redPresent.push(p);
          }
        }
      });

      const hasBlue = blueWeight > 0.05;
      const hasRed = redWeight > 0.05;
      st.contested = hasBlue && hasRed && st.lockTimer <= 0;

      // Capture resolution: simultaneous opposing presence PAUSES capture (no instant flip!)
      if (st.lockTimer <= 0 && !st.contested) {
        const net = blueWeight - redWeight;
        if (Math.abs(net) > 0.05) {
          const capSpeed = clamp(Math.abs(net) * 11.5, 6, 22);
          const dir = net > 0 ? 1 : -1;
          const prevOwner = st.owner;
          st.captureProgress = clamp(st.captureProgress + dir * capSpeed * dt, -100, 100);

          if (st.captureProgress >= 100 && st.owner !== 'blue') {
            this.onStationCaptured(st, 'blue', prevOwner, bluePresent);
          } else if (st.captureProgress <= -100 && st.owner !== 'red') {
            this.onStationCaptured(st, 'red', prevOwner, redPresent);
          } else if (st.owner && ((st.owner === 'blue' && st.captureProgress < 10) || (st.owner === 'red' && st.captureProgress > -10))) {
            // Neutralized mid-flip -> interrupts loading shuttle!
            this.onStationLost(st);
          }
        }
      }

      // Passive forward_repair upgrade healing
      if (st.owner && this.factions[st.owner].forwardRepairUntil > this.matchTime && st.hp < st.maxHp) {
        st.hp = Math.min(st.maxHp, st.hp + 48 * dt);
      }

      // Compute damage penalty & relay status
      const hpRatio = st.hp / st.maxHp;
      st.damagedPenalty = hpRatio < 0.45 ? 0.35 : hpRatio < 0.75 ? 0.72 : 1.0;
      st.relayActive = st.owner !== null && st.moduleKind === 'refinery_relay' && hpRatio >= 0.45;

      // Operational state + Mining / Refining / Loading / Dispatching
      if (st.contested) {
        st.state = 'contested';
      } else if (!st.owner) {
        st.state = Math.abs(st.captureProgress) > 1 ? 'capturing' : 'neutral';
      } else if (hpRatio < 0.45) {
        st.state = 'damaged';
      } else {
        const owner = st.owner;
        const refineryBonus = owner === 'blue' ? blueRefineryBonus : redRefineryBonus;
        const forwardBonus = this.factions[owner].forwardRepairUntil > this.matchTime ? 1.35 : 1.0;
        const rate = st.extractRate * st.damagedPenalty * refineryBonus * forwardBonus;

        // Check active shuttle from this station
        const existingShuttle = st.activeShuttleId
          ? this.shuttles.find(
              (s) => s.id === st.activeShuttleId && s.status !== 'destroyed' && s.status !== 'delivered',
            )
          : undefined;
        if (!existingShuttle) st.activeShuttleId = null;

        if (st.stock < st.stockCap) {
          st.stock = Math.min(st.stockCap, st.stock + rate * dt);
        }
        st.mineProgress = clamp(st.stock / STARLIGHT_MATCH_DEFAULTS.shuttleDispatchThreshold, 0, 1);

        if (existingShuttle && existingShuttle.status === 'loading') {
          st.state = 'loading';
          st.loadProgress = clamp(1 - existingShuttle.loadingTimer / 3.2, 0, 1);
        } else if (
          !existingShuttle &&
          st.stock >= STARLIGHT_MATCH_DEFAULTS.shuttleDispatchThreshold
        ) {
          this.spawnShuttleFromStation(st, owner);
          st.state = 'dispatching';
        } else if (st.hp < st.maxHp * 0.98 && this.isStationBeingRepaired(st)) {
          st.state = 'repairing';
        } else if (st.moduleKind === 'refinery_relay') {
          st.state = 'refining';
        } else {
          st.state = 'mining';
        }
      }
    }
  }

  private isStationBeingRepaired(st: ResourceStationNet): boolean {
    if (!st.owner) return false;
    if (this.factions[st.owner].forwardRepairUntil > this.matchTime) return true;
    return this.relays.some(
      (r) => r.team === st.owner && dist3(r.position, st.position) <= r.radius + st.captureRadius,
    );
  }

  private onStationLost(st: ResourceStationNet): void {
    const prevOwner = st.owner;
    st.owner = null;
    st.stock = Math.round(st.stock * 0.35);
    st.mineProgress = 0;
    st.loadProgress = 0;
    // Interrupt any shuttle currently loading at this station
    if (st.activeShuttleId) {
      const loadingShuttle = this.shuttles.find(
        (s) => s.id === st.activeShuttleId && s.status === 'loading',
      );
      if (loadingShuttle) {
        loadingShuttle.status = 'destroyed';
        this.pushLog(`${st.name} 失守，正在装载的运输艇被迫中断！`, 'warn');
      }
      st.activeShuttleId = null;
    }
    if (prevOwner) {
      this.pushLog(`${st.name} 已被清空，进入中立争夺状态！`, 'neutral');
    }
  }

  private onStationCaptured(
    st: ResourceStationNet,
    newOwner: StarlightTeam,
    prevOwner: StarlightTeam | null,
    capturers: InternalPlayer[],
  ): void {
    if (prevOwner && prevOwner !== newOwner) {
      this.onStationLost(st);
    }
    st.owner = newOwner;
    st.captureProgress = newOwner === 'blue' ? 100 : -100;
    st.lockTimer = this.stationLockSec;
    st.hp = Math.max(st.hp, Math.round(st.maxHp * 0.65));
    st.state = 'captured';
    for (const p of capturers) {
      p.stats.captures += 1;
      p.credits += 150;
    }
    this.pushLog(
      `${newOwner === 'blue' ? '蓝方星联' : '红方赤星'}占领了 ${st.name}（${st.moduleLabel}）！`,
      newOwner,
    );
  }

  private spawnShuttleFromStation(st: ResourceStationNet, team: StarlightTeam): void {
    const cargo = Math.min(Math.round(st.stock), STARLIGHT_MATCH_DEFAULTS.shuttleCargoAmount);
    st.stock = Math.max(0, st.stock - cargo);
    st.loadProgress = 0;
    const route = buildConvoyRoute(st.id, team);
    const shuttleId = `shuttle-${st.id}-${this.seq++}`;
    const shieldBoost = this.factions[team].shieldOverchargeUntil > this.matchTime ? 260 : 180;
    const shuttle: InternalShuttle = {
      id: shuttleId,
      team,
      originStationId: st.id,
      status: 'loading',
      position: { ...route[0] },
      yaw: Math.atan2(route[1].x - route[0].x, route[1].z - route[0].z),
      hp: 460,
      maxHp: 460,
      shield: shieldBoost,
      maxShield: 260,
      cargoEnergy: cargo,
      progress: 0,
      waypointIndex: 1,
      route,
      escortCount: 0,
      underAttack: false,
      shieldedByUnit: false,
      slowedUntil: 0,
      loadingTimer: 3.2,
      dockingTimer: 1.6,
      lastHitAt: -10,
      escortPlayerIds: new Set<string>(),
    };
    this.shuttles.push(shuttle);
    st.activeShuttleId = shuttleId;
    this.pushLog(
      `${st.name} 开始装载 ${team === 'blue' ? '蓝方' : '红方'}自动运输艇（载荷 ${cargo} 能源）！`,
      team,
    );
  }

  private updateShuttles(dt: number): void {
    for (const sh of this.shuttles) {
      if (sh.status === 'destroyed' || sh.status === 'delivered') continue;

      sh.underAttack = this.matchTime - sh.lastHitAt < 2.8;
      sh.shieldedByUnit =
        this.hasNearbyShieldDome(sh.team, sh.position, 78) ||
        this.factions[sh.team].shieldOverchargeUntil > this.matchTime;

      // Shield regen out of combat
      if (!sh.underAttack && sh.shield < sh.maxShield) {
        sh.shield = Math.min(sh.maxShield, sh.shield + 14 * dt);
      }

      // Escort tracking
      let escorts = 0;
      this.players.forEach((p) => {
        if (p.connected && p.alive && p.team === sh.team && dist3(p.position, sh.position) <= 72) {
          escorts++;
          p.stats.escortSec += dt;
          sh.escortPlayerIds.add(p.id);
        }
      });
      sh.escortCount = escorts;

      if (sh.status === 'loading') {
        sh.loadingTimer -= dt;
        if (sh.loadingTimer <= 0) {
          sh.status = 'en_route';
          this.pushLog(
            `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇从 ${sh.originStationId} 站起航，前往母舰入库！`,
            sh.team,
          );
        }
        continue;
      }

      if (sh.status === 'en_route') {
        const targetWp = sh.route[sh.waypointIndex];
        if (!targetWp) {
          sh.status = 'docking';
          continue;
        }
        const slowMult = sh.slowedUntil > this.matchTime ? 0.6 : 1.0;
        const escortBoost = escorts > 0 ? 1.12 : 1.0;
        const speed = 30 * slowMult * escortBoost;
        const dx = targetWp.x - sh.position.x;
        const dy = targetWp.y - sh.position.y;
        const dz = targetWp.z - sh.position.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist <= speed * dt + 1.2) {
          sh.position = { ...targetWp };
          sh.waypointIndex += 1;
          if (sh.waypointIndex >= sh.route.length) {
            sh.status = 'docking';
            sh.progress = 0.96;
          }
        } else {
          sh.position.x += (dx / dist) * speed * dt;
          sh.position.y += (dy / dist) * speed * dt;
          sh.position.z += (dz / dist) * speed * dt;
          sh.yaw = Math.atan2(dx, dz);
        }
        // Approximate route progress
        const totalSegs = Math.max(1, sh.route.length - 1);
        const segIdx = Math.min(sh.waypointIndex - 1, totalSegs - 1);
        const segStart = sh.route[segIdx];
        const segEnd = sh.route[segIdx + 1] ?? segStart;
        const segLen = Math.max(1, dist3(segStart, segEnd));
        const segDone = clamp(1 - dist3(sh.position, segEnd) / segLen, 0, 1);
        sh.progress = clamp((segIdx + segDone) / totalSegs, 0, 0.98);
        continue;
      }

      if (sh.status === 'docking') {
        sh.dockingTimer -= dt;
        sh.progress = 1;
        if (sh.dockingTimer <= 0) {
          this.settleShuttleDelivery(sh);
        }
      }
    }

    // Prune completed/destroyed shuttles after keeping snapshot clean
    if (this.shuttles.length > 16) {
      this.shuttles = this.shuttles.filter(
        (s) => s.status !== 'delivered' && s.status !== 'destroyed',
      );
    }
  }

  private updateCrates(dt: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      if (c.recovered) {
        this.crates.splice(i, 1);
        continue;
      }
      c.ttl -= dt;
      if (c.ttl <= 0) {
        this.crates.splice(i, 1);
        continue;
      }

      const blueClaimers: InternalPlayer[] = [];
      const redClaimers: InternalPlayer[] = [];
      this.players.forEach((p) => {
        if (!p.connected || !p.alive) return;
        if (dist3(p.position, c.position) <= 32) {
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
          c.claimProgress + (dt / STARLIGHT_MATCH_DEFAULTS.crateClaimSec) * (1 + (blueClaimers.length - 1) * 0.35),
          0,
          1,
        );
        if (c.claimProgress >= 1) {
          this.settleCrateRecovery(c, 'blue', blueClaimers);
          this.crates.splice(i, 1);
        }
      } else if (redClaimers.length > 0 && blueClaimers.length === 0) {
        if (c.claimingTeam !== 'red') {
          c.claimingTeam = 'red';
          c.claimProgress = 0;
        }
        c.claimProgress = clamp(
          c.claimProgress + (dt / STARLIGHT_MATCH_DEFAULTS.crateClaimSec) * (1 + (redClaimers.length - 1) * 0.35),
          0,
          1,
        );
        if (c.claimProgress >= 1) {
          this.settleCrateRecovery(c, 'red', redClaimers);
          this.crates.splice(i, 1);
        }
      } else {
        // Contested or empty -> decay slowly
        c.claimProgress = Math.max(0, c.claimProgress - dt * 0.25);
        if (c.claimProgress <= 0) c.claimingTeam = null;
      }
    }
  }

  private pickFairEventPosition(kind: DynamicEventKind): Vec3Net {
    // Strictly stays in neutral mid-band (|z| <= 110, >= 360m from both spawn bases)
    this.lastEventSide *= -1;
    const xOffset = kind === 'emp_storm' ? 0 : this.lastEventSide * (165 + this.rand() * 80);
    const yOffset = (this.rand() - 0.5) * 44;
    const zOffset = (this.rand() - 0.5) * 140;
    return {
      x: Math.round(xOffset),
      y: Math.round(yOffset),
      z: Math.round(zOffset),
    };
  }

  triggerEventNow(kind?: DynamicEventKind): DynamicEventNet {
    const chosen = kind ?? EVENT_ROTATION[this.eventIndex % EVENT_ROTATION.length];
    this.eventIndex += 1;
    const pos = this.pickFairEventPosition(chosen);
    const meta: Record<
      DynamicEventKind,
      { title: string; subtitle: string; radius: number; rewardEnergy: number; hp?: number }
    > = {
      meteor_fall: {
        title: '陨星资源降落',
        subtitle: '富矿晶核坠入中立空域，击碎或占领可立即入库高额能源',
        radius: 56,
        rewardEnergy: 160,
        hp: 900,
      },
      emp_storm: {
        title: '电磁星暴来袭',
        subtitle: '中路空域雷达受扰且冷却减缓 45%，请利用侧翼安全航道迂回',
        radius: 165,
        rewardEnergy: 0,
      },
      ancient_relic: {
        title: '远古遗迹苏醒',
        subtitle: '中立遗迹星碑展开，占领后赋予全队轨道扫描、护盾增幅与能源奖励',
        radius: 54,
        rewardEnergy: 110,
      },
      orbital_supply: {
        title: '轨道补给窗口',
        subtitle: '巨型星际运输舰掠过高空并沿中立航线投放 3 枚高价值补给货箱',
        radius: 90,
        rewardEnergy: 75,
      },
    };
    const m = meta[chosen];
    const ev: DynamicEventNet = {
      id: `evt-${chosen}-${this.seq++}`,
      kind: chosen,
      title: m.title,
      subtitle: m.subtitle,
      phase: 'telegraph',
      position: pos,
      radius: m.radius,
      timeRemaining: 12,
      phaseDuration: 12,
      owner: null,
      captureProgress: 0,
      rewardEnergy: m.rewardEnergy,
      hp: m.hp,
      maxHp: m.hp,
      podsRemaining: chosen === 'orbital_supply' ? 3 : undefined,
    };
    this.activeEvent = ev;
    this.pushLog(`【空间事件预警】${ev.title} 将在 12 秒后抵达！`, 'gold');
    return ev;
  }

  private updateDynamicEvents(dt: number): void {
    if (!this.activeEvent) {
      if (this.matchTime >= this.nextEventAt) {
        this.triggerEventNow();
      }
      return;
    }

    const ev = this.activeEvent;
    ev.timeRemaining = Math.max(0, ev.timeRemaining - dt);

    if (ev.phase === 'telegraph') {
      if (ev.timeRemaining <= 0) {
        ev.phase = 'active';
        ev.phaseDuration = 40;
        ev.timeRemaining = 40;
        this.onDynamicEventActivated(ev);
      }
      return;
    }

    if (ev.phase === 'active') {
      if (ev.kind === 'meteor_fall' || ev.kind === 'ancient_relic') {
        let blueN = 0;
        let redN = 0;
        const bluePs: InternalPlayer[] = [];
        const redPs: InternalPlayer[] = [];
        this.players.forEach((p) => {
          if (!p.connected || !p.alive) return;
          if (dist3(p.position, ev.position) <= ev.radius) {
            if (p.team === 'blue') {
              blueN++;
              bluePs.push(p);
            } else {
              redN++;
              redPs.push(p);
            }
          }
        });
        if (blueN > 0 && redN === 0) {
          ev.captureProgress = clamp(ev.captureProgress + (18 + blueN * 5) * dt, -100, 100);
          if (ev.captureProgress >= 100) {
            this.completeCaptureEvent(ev, 'blue', bluePs[0]);
          }
        } else if (redN > 0 && blueN === 0) {
          ev.captureProgress = clamp(ev.captureProgress - (18 + redN * 5) * dt, -100, 100);
          if (ev.captureProgress <= -100) {
            this.completeCaptureEvent(ev, 'red', redPs[0]);
          }
        }
      }

      if (ev.timeRemaining <= 0) {
        ev.phase = 'cleanup';
        ev.phaseDuration = 4;
        ev.timeRemaining = 4;
        this.pushLog(`【空间事件结束】${ev.title} 正在消散。`, 'neutral');
      }
      return;
    }

    if (ev.phase === 'cleanup' && ev.timeRemaining <= 0) {
      this.activeEvent = null;
      this.nextEventAt = this.matchTime + this.eventIntervalSec;
    }
  }

  private onDynamicEventActivated(ev: DynamicEventNet): void {
    this.pushLog(`【空间事件生效】${ev.title} — ${ev.subtitle}`, 'gold');
    if (ev.kind === 'orbital_supply') {
      // Spawn 3 contested salvageable crates across the neutral corridor
      const offsets: Vec3Net[] = [
        { x: -120, y: 12, z: 0 },
        { x: 0, y: 20, z: 0 },
        { x: 120, y: -12, z: 0 },
      ];
      for (const off of offsets) {
        this.crates.push({
          id: `crate-supply-${this.seq++}`,
          sourceTeam: 'blue', // neutral supply crate claimable by either team
          energyValue: ev.rewardEnergy,
          position: {
            x: clamp(ev.position.x + off.x, -420, 420),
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

  private completeCaptureEvent(ev: DynamicEventNet, team: StarlightTeam, lead?: InternalPlayer): void {
    ev.owner = team;
    this.awardEventEnergy(ev.id, team, ev.rewardEnergy, lead);
    if (ev.kind === 'ancient_relic') {
      this.factions[team].orbitalScanUntil = Math.max(this.factions[team].orbitalScanUntil, this.matchTime + 18);
      this.factions[team].shieldOverchargeUntil = Math.max(
        this.factions[team].shieldOverchargeUntil,
        this.matchTime + 18,
      );
      this.pushLog(
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}激活远古遗迹！获得全图侦察、护盾过载与 +${ev.rewardEnergy} 能源！`,
        'gold',
      );
    } else {
      this.pushLog(
        `${team === 'blue' ? '蓝方星联' : '红方赤星'}成功控制富矿陨星，入库 +${ev.rewardEnergy} 阵营能源！`,
        'gold',
      );
    }
    ev.phase = 'cleanup';
    ev.phaseDuration = 4;
    ev.timeRemaining = 4;
  }

  private updatePings(dt: number): void {
    for (let i = this.pings.length - 1; i >= 0; i--) {
      this.pings[i].ttl -= dt;
      if (this.pings[i].ttl <= 0) this.pings.splice(i, 1);
    }
  }

  private toPublicPlayer(p: InternalPlayer): RemotePlayerNet {
    return {
      id: p.id,
      name: p.name,
      team: p.team,
      unitId: p.unitId,
      role: p.role,
      form: p.form,
      transformPhase: p.transformPhase,
      transformCooldown: Number(p.transformCooldown.toFixed(2)),
      position: {
        x: Number(p.position.x.toFixed(1)),
        y: Number(p.position.y.toFixed(1)),
        z: Number(p.position.z.toFixed(1)),
      },
      yaw: Number(p.yaw.toFixed(3)),
      pitch: Number(p.pitch.toFixed(3)),
      hp: Math.round(p.hp),
      maxHp: p.maxHp,
      shield: Math.round(p.shield),
      maxShield: p.maxShield,
      alive: p.alive,
      respawnTimer: Number(p.respawnTimer.toFixed(1)),
      weaponHeat: Math.round(p.weaponHeat),
      chassisHeat: Math.round(p.chassisHeat),
      weaponOverheated: p.weaponOverheated,
      chassisOverheated: p.chassisOverheated,
      markedUntil: Number(p.markedUntil.toFixed(1)),
      shieldDomeUntil: Number(p.shieldDomeUntil.toFixed(1)),
      overdriveUntil: Number(p.overdriveUntil.toFixed(1)),
      credits: p.credits,
      skillCharge: Math.round(p.skillCharge),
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

  private toPublicFaction(f: InternalFaction): FactionStateNet {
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
        activeRemaining: Math.max(0, Math.ceil(activeUntil - this.matchTime)),
      };
    });
    return {
      team: f.team,
      bankedEnergy: Math.round(f.bankedEnergy),
      targetEnergy: this.targetEnergy,
      totalHarvested: Math.round(f.totalHarvested),
      shuttlesDelivered: f.shuttlesDelivered,
      shuttlesLost: f.shuttlesLost,
      upgrades,
      orbitalScanUntil: Number(f.orbitalScanUntil.toFixed(1)),
      shieldOverchargeUntil: Number(f.shieldOverchargeUntil.toFixed(1)),
      forwardRepairUntil: Number(f.forwardRepairUntil.toFixed(1)),
    };
  }

  getSnapshot(): StarlightSimSnapshot {
    return {
      roomId: this.roomId,
      tick: this.tick,
      matchTime: Number(this.matchTime.toFixed(1)),
      matchDuration: this.matchDuration,
      timeRemaining: Math.max(0, Math.ceil(this.matchDuration - this.matchTime)),
      targetEnergy: this.targetEnergy,
      winner: this.winner,
      winReason: this.winReason,
      factions: {
        blue: this.toPublicFaction(this.factions.blue),
        red: this.toPublicFaction(this.factions.red),
      },
      stations: this.stations.map((s) => ({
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
      shuttles: this.shuttles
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
          waypointIndex: s.waypointIndex,
          route: s.route,
          escortCount: s.escortCount,
          underAttack: s.underAttack,
          shieldedByUnit: s.shieldedByUnit,
          slowedUntil: Number(s.slowedUntil.toFixed(1)),
        })),
      crates: this.crates.map((c) => ({
        ...c,
        position: { ...c.position },
        ttl: Math.ceil(c.ttl),
        claimProgress: Number(c.claimProgress.toFixed(2)),
      })),
      relays: this.relays.map((r) => ({
        ...r,
        position: { ...r.position },
        hp: Math.round(r.hp),
        ttl: Math.ceil(r.ttl),
      })),
      activeEvent: this.activeEvent
        ? {
            ...this.activeEvent,
            position: { ...this.activeEvent.position },
            timeRemaining: Math.ceil(this.activeEvent.timeRemaining),
            captureProgress: Math.round(this.activeEvent.captureProgress),
            hp: this.activeEvent.hp !== undefined ? Math.round(this.activeEvent.hp) : undefined,
          }
        : null,
      nextEventCountdown: this.activeEvent
        ? 0
        : Math.max(0, Math.ceil(this.nextEventAt - this.matchTime)),
      pings: this.pings.map((p) => ({
        ...p,
        position: { ...p.position },
        ttl: Number(p.ttl.toFixed(1)),
      })),
      players: Array.from(this.players.values()).map((p) => this.toPublicPlayer(p)),
      recentLogs: [...this.logs],
    };
  }
}

export type { StationOperationalState };
