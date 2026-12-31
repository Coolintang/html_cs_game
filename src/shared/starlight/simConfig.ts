import {
  type AiDifficulty,
  type BatteryNet,
  type CargoCrateNet,
  type CombatShotNet,
  type CommandBroadcastNet,
  type DeployableRelayNet,
  type DynamicEventKind,
  type DynamicEventNet,
  type FactionUpgradeId,
  type MechaModuleId,
  type RemotePlayerNet,
  type ResourceStationNet,
  type StarlightEventLogEntry,
  type StarlightForm,
  type StarlightRoleId,
  type StarlightTeam,
  type StarlightUnitId,
  type TacticalMissionNet,
  type TacticalPingNet,
  type TransportShuttleNet,
  type Vec3Net,
} from '../starlightProtocol.ts';
import type { StarlightAiDirector } from '../starlightAi.ts';

export const BLUE_CARRIER_POS: Vec3Net = { x: 0, y: 18, z: 1080 };
export const RED_CARRIER_POS: Vec3Net = { x: 0, y: 18, z: -1080 };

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
    position: { x: -855, y: 62, z: -101.25 },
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
    position: { x: 855, y: -54, z: 101.25 },
    captureRadius: 42,
    maxHp: 1100,
    stockCap: 260,
    extractRate: 8.5,
  },
];

export const UNIT_ROLE_MAP: Record<StarlightUnitId, StarlightRoleId> = {
  'aegis-mk1': 'engineer',
  'exoskeleton-ex09': 'skirmisher',
  'zephyr-rx07': 'melee',
  'valkyrie-vx42': 'recon',
  'titan-tn99': 'heavy_guard',
  'solaris-omega': 'energy_assault',
};

export const UNIT_STATS_BASE: Record<
  StarlightUnitId,
  {
    energyCapacity: number;
    armor: number;
    maxHp: number;
    maxShield: number;
    baseSpeed: number;
    boostSpeed: number;
    transformDuration: number;
    transformCooldown: number;
    skillCooldown: number;
  }
> = {
  'aegis-mk1': {
    maxHp: 260,
    maxShield: 165,
    energyCapacity: 116,
    armor: 0.08,
    baseSpeed: 29,
    boostSpeed: 47,
    transformDuration: 0.45,
    transformCooldown: 2.2,
    skillCooldown: 14,
  },
  'zephyr-rx07': {
    maxHp: 245,
    maxShield: 135,
    energyCapacity: 158,
    armor: 0.06,
    baseSpeed: 37,
    boostSpeed: 62,
    transformDuration: 0.24,
    transformCooldown: 1.05,
    skillCooldown: 11,
  },
  'valkyrie-vx42': {
    maxHp: 185,
    maxShield: 125,
    energyCapacity: 138,
    armor: 0.04,
    baseSpeed: 34,
    boostSpeed: 54,
    transformDuration: 0.42,
    transformCooldown: 2.0,
    skillCooldown: 15,
  },
  'titan-tn99': {
    maxHp: 395,
    maxShield: 285,
    energyCapacity: 95,
    armor: 0.16,
    baseSpeed: 24,
    boostSpeed: 39,
    transformDuration: 0.58,
    transformCooldown: 2.8,
    skillCooldown: 18,
  },
  'solaris-omega': {
    maxHp: 300,
    maxShield: 210,
    energyCapacity: 104,
    armor: 0.11,
    baseSpeed: 36,
    boostSpeed: 59,
    transformDuration: 0.4,
    transformCooldown: 1.9,
    skillCooldown: 16,
  },
  'exoskeleton-ex09': {
    maxHp: 235,
    maxShield: 155,
    energyCapacity: 128,
    armor: 0.09,
    baseSpeed: 35,
    boostSpeed: 58,
    transformDuration: 0.3,
    transformCooldown: 1.4,
    skillCooldown: 13,
  },
};

export const EVENT_ROTATION: DynamicEventKind[] = [
  'meteor_fall',
  'emp_storm',
  'ancient_relic',
  'orbital_supply',
];

const scaleLane = (p: Vec3Net) => ({ x: p.x * 2.25, y: p.y, z: p.z * 2.25 });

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
    const mid1: Vec3Net = { x: -280, y: 48, z: team === 'blue' ? 140 : -210 };
    const mid2: Vec3Net = { x: -135, y: 30, z: team === 'blue' ? 320 : -340 };
    return [start, scaleLane(mid1), scaleLane(mid2), dock];
  }
  if (stationId === 'C') {
    const mid1: Vec3Net = { x: 280, y: -26, z: team === 'blue' ? 210 : -140 };
    const mid2: Vec3Net = { x: 135, y: 4, z: team === 'blue' ? 340 : -320 };
    return [start, scaleLane(mid1), scaleLane(mid2), dock];
  }
  const mid1: Vec3Net = { x: team === 'blue' ? -42 : 42, y: 26, z: team === 'blue' ? 165 : -165 };
  const mid2: Vec3Net = { x: team === 'blue' ? -18 : 18, y: 24, z: team === 'blue' ? 330 : -330 };
  return [start, scaleLane(mid1), scaleLane(mid2), dock];
}

export interface InternalPlayer extends RemotePlayerNet {
  openingUnit: StarlightUnitId;
  ownedUnits: StarlightUnitId[];
  spentCredits: number;
  energy: number;
  boostExhausted: boolean;
  sessionToken: string;
  lastPingAt: number;
  lastRepairAt: number;
  lastVentAt: number;
  nextFireAt?: number;
  lastFireAt: number;
  lastShotSeq: number;
  seenShotSeqs: Set<number>;
  upgradeCooldowns: Record<FactionUpgradeId, number>;
  transformTimer: number;
  transformTarget: StarlightForm;
  boosting: boolean;
  firing: boolean;
  lastDamageAt: number;
  lastInputAt: number;
}

export interface InternalShuttle extends TransportShuttleNet {
  distanceFlown: number;
  totalDistance: number;
  loadingTimer: number;
  dockingTimer: number;
  lastHitAt: number;
  announcedNearArrival: boolean;
  announcedAttackAt: number;
  escortPlayerIds: Set<string>;
}

export interface InternalFaction {
  team: StarlightTeam;
  bankedEnergy: number;
  totalHarvested: number;
  shuttlesDelivered: number;
  shuttlesLost: number;
  nearVictoryAnnounced: boolean;
  upgradeTeamCooldowns: Record<FactionUpgradeId, number>;
  orbitalScanUntil: number;
  shieldOverchargeUntil: number;
  forwardRepairUntil: number;
}

export interface CombatShotRecord extends CombatShotNet {
  expiresAt: number;
}

export interface PlayerInputIntent {
  seq: number;
  dt: number;
  moveX: number;
  moveY: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  boost: boolean;
  fire: boolean;
  vent?: boolean;
}

export interface FireShotIntent {
  shotSeq: number;
  weaponId: string;
  inputSeq: number;
  aimDir: Vec3Net;
  targetHintId?: string;
  targetHintKind?: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node';
}

export interface StarlightSimOptions {
  roomId?: string;
  seed?: number;
  targetEnergy?: number;
  matchDurationSec?: number;
  firstEventDelaySec?: number;
  eventIntervalSec?: number;
  stationLockSec?: number;
  aiDifficulty?: AiDifficulty;
  enableAi?: boolean;
}

/**
 * Shared state context passed to pure domain subsystems (combat, economy, events, serializers).
 */
export interface StarlightSimContext {
  readonly roomId: string;
  readonly targetEnergy: number;
  readonly matchDuration: number;
  readonly stationLockSec: number;
  readonly eventIntervalSec: number;
  readonly enableAi: boolean;
  readonly aiDifficulty: AiDifficulty;
  readonly round: number;
  tick: number;
  matchTime: number;
  winner: StarlightTeam | 'draw' | null;
  winReason: 'energy_target' | 'time_limit' | null;
  factions: Record<StarlightTeam, InternalFaction>;
  stations: ResourceStationNet[];
  stationAttackAnnouncedAt: Record<'A' | 'B' | 'C', number>;
  shuttles: InternalShuttle[];
  crates: CargoCrateNet[];
  batteries: BatteryNet[];
  relays: DeployableRelayNet[];
  pings: TacticalPingNet[];
  broadcasts: CommandBroadcastNet[];
  missions: Record<StarlightTeam, TacticalMissionNet | null>;
  players: Map<string, InternalPlayer>;
  aiDirector: StarlightAiDirector;
  activeEvent: DynamicEventNet | null;
  nextEventAt: number;
  eventIndex: number;
  lastEventSide: number;
  logs: StarlightEventLogEntry[];
  recentShots: CombatShotRecord[];
  nextSeq(): number;
  convoyRoute(station: ResourceStationNet['id'], team: StarlightTeam): Vec3Net[];
  rand(): number;
  pushLog(text: string, tone: StarlightEventLogEntry['tone'], scope?: StarlightTeam | 'all'): void;
  pushBroadcast(
    code: string,
    text: string,
    priority: CommandBroadcastNet['priority'],
    tone: CommandBroadcastNet['tone'],
    teamScope: StarlightTeam | 'all',
    directionPos?: Vec3Net,
  ): void;
  pushCombatShot(shot: Omit<CombatShotNet, 'id'>): void;
  hasNearbyShieldDome(team: StarlightTeam, pos: Vec3Net, radius: number): boolean;
  isInsideEmpStorm(pos: Vec3Net): boolean;
  settleShuttleDelivery(sh: InternalShuttle): void;
  settleCrateRecovery(crate: CargoCrateNet, claimingTeam: StarlightTeam, claimers: InternalPlayer[]): void;
  awardEventEnergy(eventId: string, team: StarlightTeam, amount: number, leadPlayer?: InternalPlayer): void;
}
