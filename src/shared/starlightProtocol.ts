export type StarlightTeam = 'blue' | 'red';
export type StarlightForm = 'mecha' | 'ship';
export type StarlightUnitId =
  | 'aegis-mk1'
  | 'zephyr-rx07'
  | 'valkyrie-vx42'
  | 'titan-tn99'
  | 'solaris-omega';

export type StarlightRoleId =
  | 'engineer'
  | 'skirmisher'
  | 'recon'
  | 'heavy_guard'
  | 'energy_assault';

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
  deaths: number;
  damageDealt: number;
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

export interface RemotePlayerNet {
  id: string;
  name: string;
  team: StarlightTeam;
  unitId: StarlightUnitId;
  role: StarlightRoleId;
  form: StarlightForm;
  transformPhase: TransformPhase;
  transformCooldown: number;
  position: Vec3Net;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  alive: boolean;
  respawnTimer: number;
  weaponHeat: number;
  chassisHeat: number;
  weaponOverheated: boolean;
  chassisOverheated: boolean;
  markedUntil: number;
  shieldDomeUntil: number;
  overdriveUntil: number;
  credits: number;
  skillCharge: number;
  skillActiveUntil: number;
  connected: boolean;
  stats: ContributionStats;
}

export interface StarlightEventLogEntry {
  id: number;
  text: string;
  tone: 'blue' | 'red' | 'neutral' | 'gold' | 'warn';
  time: number;
}

export interface StarlightSimSnapshot {
  roomId: string;
  tick: number;
  matchTime: number;
  matchDuration: number;
  timeRemaining: number;
  targetEnergy: number;
  winner: StarlightTeam | 'draw' | null;
  winReason: 'energy_target' | 'time_limit' | null;
  factions: {
    blue: FactionStateNet;
    red: FactionStateNet;
  };
  stations: ResourceStationNet[];
  shuttles: TransportShuttleNet[];
  crates: CargoCrateNet[];
  relays: DeployableRelayNet[];
  activeEvent: DynamicEventNet | null;
  nextEventCountdown: number;
  pings: TacticalPingNet[];
  players: RemotePlayerNet[];
  recentLogs: StarlightEventLogEntry[];
}

export interface StarlightRoomSummary {
  roomId: string;
  players: number;
  blueEnergy: number;
  redEnergy: number;
  timeRemaining: number;
  winner: StarlightTeam | 'draw' | null;
}

// Client -> Server WebSocket messages
export type StarlightClientMessage =
  | {
      type: 'join';
      roomId: string;
      sessionToken: string;
      name: string;
      team: StarlightTeam;
      unitId: StarlightUnitId;
    }
  | {
      type: 'state';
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
    }
  | {
      type: 'select_unit';
      unitId: StarlightUnitId;
    }
  | {
      type: 'transform';
      targetForm: StarlightForm;
    }
  | {
      type: 'damage_entity';
      targetKind: 'station' | 'shuttle' | 'player' | 'relay' | 'event_node';
      targetId: string;
      amount: number;
    }
  | {
      type: 'repair_entity';
      targetKind: 'station' | 'shuttle';
      targetId: string;
      amount: number;
    }
  | {
      type: 'use_skill';
      position: Vec3Net;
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
      type: 'bot_presence';
      stations: Record<'A' | 'B' | 'C', { blue: number; red: number }>;
    }
  | {
      type: 'report_kill';
      victimKind: 'bot' | 'player';
      creditReward: number;
      damageDealt?: number;
    }
  | {
      type: 'request_reset';
    }
  | {
      type: 'heartbeat';
      ts: number;
    };

// Server -> Client WebSocket messages
export type StarlightServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      sessionToken: string;
      roomId: string;
      reconnected: boolean;
      snapshot: StarlightSimSnapshot;
    }
  | {
      type: 'snapshot';
      snapshot: StarlightSimSnapshot;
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

export const STARLIGHT_MATCH_DEFAULTS = {
  targetEnergy: 1200,
  matchDurationSec: 480, // 8 minutes
  tickHz: 20,
  pingRateLimitSec: 2.5,
  pingTtlSec: 14,
  shuttleDispatchThreshold: 120,
  shuttleCargoAmount: 120,
  crateTtlSec: 45,
  crateClaimSec: 2.4,
};
