export type StarlightTeam = 'blue' | 'red';
export type StarlightForm = 'mecha' | 'ship';
export type StarlightUnitId =
  | 'aegis-mk1'
  | 'exoskeleton-ex09'
  | 'zephyr-rx07'
  | 'valkyrie-vx42'
  | 'titan-tn99'
  | 'solaris-omega';

export type StarlightRoleId =
  | 'engineer'
  | 'skirmisher'
  | 'melee'
  | 'recon'
  | 'heavy_guard'
  | 'energy_assault';

export type AiArchetypeId = 'patrol' | 'escort' | 'assault' | 'recon';
export type AiUnitClass = 'ai_mech' | 'npc_trooper';
export type AiDifficulty = 'normal' | 'elite' | 'ace';
export type AiFsmState =
  | 'idle'
  | 'patrol'
  | 'investigate'
  | 'escort'
  | 'attack'
  | 'capture'
  | 'defend'
  | 'retreat'
  | 'regroup'
  | 'destroyed';

export type MechaModuleId =
  | 'thermal_sink'
  | 'thruster_tune'
  | 'shield_matrix'
  | 'sensor_array'
  | 'field_nanites';

export type TransformPhase = 'idle' | 'entering' | 'active' | 'exiting';

export type StationModuleKind = 'refinery_relay' | 'core_port' | 'extractor_dock';

export type StationOperationalState =
  | 'neutral'
  | 'capturing'
  | 'contested'
  | 'captured'
  | 'mining'
  | 'refining'
  | 'loading'
  | 'dispatching'
  | 'damaged'
  | 'repairing';

export type ShuttleStatus =
  | 'loading'
  | 'en_route'
  | 'docking'
  | 'destroyed'
  | 'delivered';

export type DynamicEventKind =
  | 'meteor_fall'
  | 'emp_storm'
  | 'ancient_relic'
  | 'orbital_supply';

export type DynamicEventPhase = 'telegraph' | 'active' | 'cleanup';

export type FactionUpgradeId =
  | 'orbital_scan'
  | 'shield_overcharge'
  | 'forward_repair';

export type TacticalPingKind = 'attack' | 'defend' | 'escort' | 'repair' | 'rally';

export type QualityTier = 'low' | 'medium' | 'high';

export type TacticalMissionKind =
  | 'escort_shuttle'
  | 'intercept_shuttle'
  | 'repair_station'
  | 'recapture_station'
  | 'contest_meteor'
  | 'defend_relic';

export interface Vec3Net {
  x: number;
  y: number;
  z: number;
}

export interface ContributionStats {
  energyDelivered: number;
  captures: number;
  escortSec: number;
  repairs: number;
  interceptions: number;
  cratesRecovered: number;
  kills: number;
  npcKills?: number;
  aiMechKills?: number;
  deaths: number;
  damageDealt: number;
  missionsCompleted: number;
}

export interface WeaponSpecServer {
  label: string;
  weaponId: string;
  unitId: StarlightUnitId;
  damage: number;
  fireIntervalSec: number; // minimum time between shots
  heatPerShot: number;
  maxRange: number;
  projectileRadius: number;
  ammoCapacity: number;
  reloadSec: number;
  critMultiplier: number;
  shieldMultiplier: number;
}

export interface MechaModuleSpec {
  id: MechaModuleId;
  name: string;
  tag: string;
  benefit: string;
  tradeoff: string;
  coolingMult: number;
  speedMult: number;
  shieldMult: number;
  radarRangeMult: number;
  repairMult: number;
  heatGenMult: number;
}

export interface ResourceStationNet {
  id: 'A' | 'B' | 'C';
  name: string;
  moduleKind: StationModuleKind;
  moduleLabel: string;
  position: Vec3Net;
  captureRadius: number;
  owner: StarlightTeam | null;
  state: StationOperationalState;
  captureProgress: number; // -100 (red) .. +100 (blue)
  contested: boolean;
  lockTimer: number;
  hp: number;
  maxHp: number;
  stock: number;
  stockCap: number;
  mineProgress: number; // 0..1
  loadProgress: number; // 0..1
  extractRate: number; // energy units per second
  activeShuttleId: string | null;
  relayActive: boolean;
  damagedPenalty: number; // 0..1 output multiplier
}

export interface TransportShuttleNet {
  id: string;
  team: StarlightTeam;
  originStationId: 'A' | 'B' | 'C';
  status: ShuttleStatus;
  position: Vec3Net;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  cargoEnergy: number;
  progress: number; // 0..1 along route
  pitch?: number;
  waypointIndex: number;
  route: Vec3Net[];
  escortCount: number;
  underAttack: boolean;
  shieldedByUnit: boolean;
  slowedUntil: number;
}

export interface CargoCrateNet {
  id: string;
  sourceTeam: StarlightTeam;
  energyValue: number;
  position: Vec3Net;
  ttl: number;
  maxTtl: number;
  claimingTeam: StarlightTeam | null;
  claimProgress: number; // 0..1
  recovered: boolean;
}

export interface DeployableRelayNet {
  id: string;
  team: StarlightTeam;
  ownerId: string;
  position: Vec3Net;
  radius: number;
  hp: number;
  maxHp: number;
  ttl: number;
}

export interface DynamicEventNet {
  id: string;
  kind: DynamicEventKind;
  title: string;
  subtitle: string;
  phase: DynamicEventPhase;
  position: Vec3Net;
  radius: number;
  timeRemaining: number;
  phaseDuration: number;
  owner: StarlightTeam | null;
  captureProgress: number; // -100..+100 for meteor/relic/supply
  rewardEnergy: number;
  hp?: number;
  maxHp?: number;
  podsRemaining?: number;
}

export interface FactionUpgradeStatusNet {
  id: FactionUpgradeId;
  name: string;
  description: string;
  cost: number;
  teamCooldown: number;
  activeRemaining: number;
}

export interface FactionStateNet {
  team: StarlightTeam;
  bankedEnergy: number;
  targetEnergy: number;
  totalHarvested: number;
  shuttlesDelivered: number;
  shuttlesLost: number;
  upgrades: FactionUpgradeStatusNet[];
  orbitalScanUntil: number;
  shieldOverchargeUntil: number;
  forwardRepairUntil: number;
}

export interface TacticalPingNet {
  id: string;
  team: StarlightTeam;
  kind: TacticalPingKind;
  label: string;
  senderId: string;
  senderName: string;
  position: Vec3Net;
  ttl: number;
  maxTtl: number;
}

export interface CommandBroadcastNet {
  id: number;
  code: string;
  text: string;
  priority: 'info' | 'warning' | 'critical';
  tone: 'blue' | 'red' | 'gold' | 'cyan' | 'warn';
  teamScope: StarlightTeam | 'all';
  directionPos?: Vec3Net;
  time: number;
  ttl: number;
}

export interface TacticalMissionNet {
  id: string;
  team: StarlightTeam;
  kind: TacticalMissionKind;
  title: string;
  subtitle: string;
  targetId: string;
  targetPos: Vec3Net;
  rewardCredits: number;
  progress: number; // 0..1
  timeRemaining: number;
  completed: boolean;
}

export interface AiUnitNet {
  id: string;
  name: string;
  team: StarlightTeam;
  unitClass: AiUnitClass;
  archetype: AiArchetypeId;
  unitId: StarlightUnitId;
  difficulty?: AiDifficulty;
  state: AiFsmState;
  position: Vec3Net;
  yaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  markedUntil?: number;
  spottedByBlueUntil?: number;
  spottedByRedUntil?: number;
}

export interface BatteryNet {
  id: string;
  position: Vec3Net;
  team: StarlightTeam;
  hp: number;
  maxHp: number;
  lockId?: string;
  fireAt: number;
  restoreAt: number;
}

export interface RemotePlayerNet {
  cargo?: Pick<CargoCrateNet, 'id' | 'sourceTeam' | 'energyValue'> & { progress: number };
  recallUntil?: number;
  deployUntil?: number;
  jumpUntil?: number;
  warpSeq?: number;
  gate?: { position: Vec3Net; expires: number };
  id: string;
  name: string;
  team: StarlightTeam;
  unitId: StarlightUnitId;
  role: StarlightRoleId;
  moduleId: MechaModuleId;
  form: StarlightForm;
  firing?: boolean;
  lastHitGuarded?: boolean;
  transformPhase: TransformPhase;
  transformCooldown: number;
  position: Vec3Net;
  velocity: Vec3Net;
  yaw: number;
  pitch: number;
  lastProcessedSeq: number;
  lastShotSeq?: number;
  lastCut?: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  ammo: number;
  maxAmmo: number;
  reloadingUntil: number;
  ventReadyAt?: number;
  alive: boolean;
  respawnTimer: number;
  weaponHeat: number;
  chassisHeat: number;
  weaponOverheated: boolean;
  chassisOverheated: boolean;
  markedUntil: number;
  spottedByEnemyUntil: number;
  shieldDomeUntil: number;
  overdriveUntil: number;
  credits: number; // spendable this round
  ownedUnits?: StarlightUnitId[];
  earnedCredits?: number;
  energy?: number;
  skillCharge: number;
  skillCooldown: number;
  skillActiveUntil: number;
  connected: boolean;
  stats: ContributionStats;
}

export interface StarlightEventLogEntry {
  id: number;
  text: string;
  tone: 'blue' | 'red' | 'neutral' | 'gold' | 'warn';
  scope: StarlightTeam | 'all';
  time: number;
}

export interface CombatShotNet {
  id: number;
  team: StarlightTeam;
  blade?: boolean;
  cut?: number;
  rage?: boolean;
  shooterKind: 'ai' | 'player';
  shooterId: string;
  from: Vec3Net;
  to: Vec3Net;
  hit: boolean;
  targetKind?: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node';
  targetId?: string;
}

export interface StarlightSimSnapshot {
  round?: number;
  roomId: string;
  tick: number;
  matchTime: number;
  matchDuration: number;
  timeRemaining: number;
  targetEnergy: number;
  aiDifficulty: AiDifficulty;
  winner: StarlightTeam | 'draw' | null;
  winReason: 'energy_target' | 'time_limit' | null;
  factions: {
    blue: FactionStateNet;
    red: FactionStateNet;
  };
  stations: ResourceStationNet[];
  shuttles: TransportShuttleNet[];
  crates: CargoCrateNet[];
  batteries: BatteryNet[];
  relays: DeployableRelayNet[];
  aiUnits: AiUnitNet[];
  activeEvent: DynamicEventNet | null;
  nextEventCountdown: number;
  pings: TacticalPingNet[];
  broadcasts: CommandBroadcastNet[];
  missions: TacticalMissionNet[];
  players: RemotePlayerNet[];
  recentLogs: StarlightEventLogEntry[];
  recentShots?: CombatShotNet[];
}

export interface StarlightRoomSummary {
  roomId: string;
  players: number;
  maxPlayers: number;
  aiDifficulty: AiDifficulty;
  blueEnergy: number;
  redEnergy: number;
  timeRemaining: number;
  winner: StarlightTeam | 'draw' | null;
}

// Client -> Server Authoritative Intent Messages (Starlight Guard 2.0)
export type StarlightClientMessage =
  | {
      type: 'join';
      compactV1?: boolean;
      roomId: string;
      sessionToken: string;
      name: string;
      team: StarlightTeam;
      unitId: StarlightUnitId;
      moduleId?: MechaModuleId;
      aiDifficulty?: AiDifficulty;
    }
  | {
      type: 'input';
      seq: number;
      dt: number;
      moveX: number; // -1..1 strafe right/left
      moveY: number; // -1..1 ascend/descend
      moveZ: number; // -1..1 forward/back
      yaw: number;
      pitch: number;
      boost: boolean;
      fire: boolean;
      vent?: boolean;
    }
  | {
      type: 'fire_shot';
      shotSeq: number;
      weaponId: string;
      inputSeq: number;
      aimDir: Vec3Net;
      targetHintId?: string;
      targetHintKind?: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node';
    }
  | {
      type: 'select_unit';
      unitId: StarlightUnitId;
      moduleId?: MechaModuleId;
    }
  | {
      type: 'select_module';
      moduleId: MechaModuleId;
    }
  | {
      type: 'transform';
      targetForm: StarlightForm;
    }
  | { type: 'reload' }
  | {
      type: 'repair_entity';
      targetKind: 'station' | 'shuttle';
      targetId: string;
    }
  | { type: 'recall' }
  | { type: 'gate' }
  | {
      type: 'use_skill';
    }
  | {
      type: 'faction_upgrade';
      upgradeId: FactionUpgradeId;
    }
  | {
      type: 'ping';
      kind: TacticalPingKind;
      position: Vec3Net;
    }
  | {
      type: 'request_reset';
    }
  | {
      type: 'heartbeat';
      ts: number;
    };

export interface HitConfirmNet {
  cut?: number;
  restoredHp?: number;
  trait?: 'blade' | 'focus' | 'siege';
  guarded?: boolean;
  shotSeq: number;
  hit: boolean;
  targetKind?: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node';
  targetId?: string;
  damageApplied: number;
  shieldAbsorbed: number;
  critical: boolean;
  destroyed: boolean;
  creditsAwarded: number;
  reason?: string;
}

// Server -> Client WebSocket messages
export type StarlightServerMessage =
  | { type: 'frame_v1'; snapshot: ReturnType<typeof import('./starlight/snapshotWire.ts').packSnapshot> }
  | {
      type: 'welcome';
      playerId: string;
      sessionToken: string;
      roomId: string;
      reconnected: boolean;
      isHost: boolean;
      snapshot: StarlightSimSnapshot;
    }
  | {
      type: 'snapshot';
      snapshot: StarlightSimSnapshot;
    }
  | {
      type: 'hit_confirm';
      receipt: HitConfirmNet;
    }
  | {
      type: 'action_result';
      ok: boolean;
      action: string;
      reason?: string;
    }
  | {
      type: 'pong';
      ts: number;
      serverTime: number;
    };

export const STARLIGHT_WEAPONS: Record<StarlightUnitId, WeaponSpecServer> = {
  'aegis-mk1': {
    label: '回盾脉冲',
    weaponId: 'wpn_aegis_pulse',
    unitId: 'aegis-mk1',
    damage: 23,
    fireIntervalSec: 0.19,
    heatPerShot: 4.4,
    maxRange: 235,
    projectileRadius: 5.6,
    ammoCapacity: 30,
    reloadSec: 1.55,
    critMultiplier: 1.35,
    shieldMultiplier: 1.0,
  },
  'zephyr-rx07': {
    label: '双刃扇斩',
    weaponId: 'wpn_zephyr_twin',
    unitId: 'zephyr-rx07',
    damage: 66,
    fireIntervalSec: 0.34,
    heatPerShot: 8,
    maxRange: 24,
    projectileRadius: 0,
    ammoCapacity: 12,
    reloadSec: 1.1,
    critMultiplier: 1.3,
    shieldMultiplier: 1.05,
  },
  'valkyrie-vx42': {
    label: '标记狙击',
    weaponId: 'wpn_valkyrie_rail',
    unitId: 'valkyrie-vx42',
    damage: 84,
    fireIntervalSec: 0.85,
    heatPerShot: 19,
    maxRange: 620,
    projectileRadius: 2.3,
    ammoCapacity: 7,
    reloadSec: 2.05,
    critMultiplier: 1.5,
    shieldMultiplier: 1.15,
  },
  'titan-tn99': {
    label: '近防机炮',
    weaponId: 'wpn_titan_gatling',
    unitId: 'titan-tn99',
    damage: 13,
    fireIntervalSec: 0.08,
    heatPerShot: 2.35,
    maxRange: 195,
    projectileRadius: 5,
    ammoCapacity: 72,
    reloadSec: 2.4,
    critMultiplier: 1.25,
    shieldMultiplier: 0.95,
  },
  'solaris-omega': {
    label: '破盾重炮',
    weaponId: 'wpn_solaris_prism',
    unitId: 'solaris-omega',
    damage: 91,
    fireIntervalSec: 0.64,
    heatPerShot: 16,
    maxRange: 465,
    projectileRadius: 6.2,
    ammoCapacity: 9,
    reloadSec: 2.2,
    critMultiplier: 1.4,
    shieldMultiplier: 1.5,
  },
  'exoskeleton-ex09': {
    label: '三连发卡宾',
    weaponId: 'wpn_ex09_railcarbine',
    unitId: 'exoskeleton-ex09',
    damage: 25,
    fireIntervalSec: 0.1,
    heatPerShot: 3.7,
    maxRange: 355,
    projectileRadius: 4,
    ammoCapacity: 36,
    reloadSec: 1.4,
    critMultiplier: 1.42,
    shieldMultiplier: 1.12,
  },
};

export const STARLIGHT_MECHA_MODULES: Record<MechaModuleId, MechaModuleSpec> = {
  thermal_sink: {
    id: 'thermal_sink',
    name: '低温液氦散热舱',
    tag: '散热强化',
    benefit: '双热量冷却 +28%',
    tradeoff: '最大护盾 -6%',
    coolingMult: 1.28,
    speedMult: 1.0,
    shieldMult: 0.94,
    radarRangeMult: 1.0,
    repairMult: 1.0,
    heatGenMult: 0.9,
  },
  thruster_tune: {
    id: 'thruster_tune',
    name: '矢量离子推进组',
    tag: '推进强化',
    benefit: '巡航与加力移速 +12%',
    tradeoff: '推进产热 +12%',
    coolingMult: 1.0,
    speedMult: 1.12,
    shieldMult: 0.96,
    radarRangeMult: 1.0,
    repairMult: 1.0,
    heatGenMult: 1.12,
  },
  shield_matrix: {
    id: 'shield_matrix',
    name: '相位偏导护盾矩阵',
    tag: '护盾强化',
    benefit: '最大护盾 +16%',
    tradeoff: '巡航移速 -5%',
    coolingMult: 1.0,
    speedMult: 0.95,
    shieldMult: 1.16,
    radarRangeMult: 1.0,
    repairMult: 1.0,
    heatGenMult: 1.0,
  },
  sensor_array: {
    id: 'sensor_array',
    name: '量子深空相控雷达',
    tag: '雷达强化',
    benefit: '敌机探测半径 +35%',
    tradeoff: '护盾恢复略减',
    coolingMult: 1.02,
    speedMult: 1.0,
    shieldMult: 0.97,
    radarRangeMult: 1.35,
    repairMult: 1.0,
    heatGenMult: 1.0,
  },
  field_nanites: {
    id: 'field_nanites',
    name: '纳米战地维修阵列',
    tag: '维修强化',
    benefit: '抢修站点/运输艇效率 +30%',
    tradeoff: '巡航移速 -4%',
    coolingMult: 1.04,
    speedMult: 0.96,
    shieldMult: 1.0,
    radarRangeMult: 1.0,
    repairMult: 1.3,
    heatGenMult: 1.0,
  },
};

export const STARLIGHT_FACTION_UPGRADE_CONFIG: Record<
  FactionUpgradeId,
  {
    name: string;
    description: string;
    cost: number;
    teamCooldown: number;
    playerCooldown: number;
    duration: number;
    minVaultReserve: number;
  }
> = {
  orbital_scan: {
    name: '轨道侦察扫描',
    description: '全图暴露敌方运输艇、机甲与资源动向（22s）',
    cost: 120,
    teamCooldown: 48,
    playerCooldown: 30,
    duration: 22,
    minVaultReserve: 80,
  },
  shield_overcharge: {
    name: '舰队护盾过载',
    description: '己方所有运输艇与机甲立刻恢复并增幅护盾（18s）',
    cost: 160,
    teamCooldown: 56,
    playerCooldown: 36,
    duration: 18,
    minVaultReserve: 100,
  },
  forward_repair: {
    name: '前线维护支援',
    description: '迅速修复受损己方资源站并加快精炼速率（20s）',
    cost: 150,
    teamCooldown: 52,
    playerCooldown: 32,
    duration: 20,
    minVaultReserve: 100,
  },
};

export const TACTICAL_PING_LABELS: Record<TacticalPingKind, string> = {
  attack: '进攻目标',
  defend: '防守据点',
  escort: '护航运输艇',
  repair: '请求维修',
  rally: '紧急集合',
};

export const VENT_COOLDOWN_SEC = 6.5;

export const STARLIGHT_MATCH_DEFAULTS = {
  targetEnergy: 2400,
  matchDurationSec: 900, // 15 minutes
  tickHz: 30,
  pingRateLimitSec: 2.5,
  pingMaxRange: 1800,
  pingTtlSec: 14,
  shuttleDispatchThreshold: 120,
  shuttleCargoAmount: 120,
  crateTtlSec: 75,
  crateClaimSec: 2.4,
  baseRadarRange: 250,
  respawnSec: 5.0,
  repairCooldownSec: 1.8,
  worldBoundXZ: 1440,
  worldBoundYMin: -240,
  worldBoundYMax: 270,
};

// Free opening choice, permanent access to the two starter frames during a round.
export const FRAME_COST: Record<StarlightUnitId, number> = {
  'aegis-mk1': 0, 'exoskeleton-ex09': 0, 'zephyr-rx07': 320,
  'valkyrie-vx42': 550, 'titan-tn99': 800, 'solaris-omega': 1200,
};
export const FRAME_IDS = Object.keys(FRAME_COST) as StarlightUnitId[];
export function startingFrames(first: StarlightUnitId) {
  return FRAME_IDS.filter(id => FRAME_COST[id] === 0 || id === first);
}
export const REWARDS = {
  pilot: 180, trooper: 40, mech: 110, scout: 85, intercept: 160, relay: 75,
  capture: 120, escort: 110, delivery: 110, event: 150, stationRepair: 0.25, shuttleRepair: 0.3,
} as const;

// Forms share the magazine and reload, never the RX-07 ground attack.
const INTERCEPTOR = {
  ...STARLIGHT_WEAPONS['zephyr-rx07'], label: '截击机炮',
  damage: 16, maxRange: 270, fireIntervalSec: 0.11, heatPerShot: 3.3, projectileRadius: 4,
};
export function activeWeapon(id: StarlightUnitId, form: StarlightForm) {
  return id === 'zephyr-rx07' && form === 'ship' ? INTERCEPTOR : STARLIGHT_WEAPONS[id];
}

// Both prediction and simulation use the same phase of the magazine.
export function shotInterval(w: WeaponSpecServer, form: StarlightForm, overdrive: boolean, ammoBefore: number) {
  const burstEnd = form === 'mecha' && w.unitId === 'exoskeleton-ex09' &&
    (w.ammoCapacity - ammoBefore + 1) % 3 === 0;
  return (burstEnd ? (overdrive ? 0.16 : 0.32) : w.fireIntervalSec) * (form === 'ship' ? 0.78 : 1) * (overdrive ? 0.75 : 1);
}
