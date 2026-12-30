import { traits } from '../../shared/starlight/roleTraits';

export type TeamId = 'blue' | 'red';
export type UnitForm = 'mecha' | 'ship';
export type CameraMode = 'third' | 'first';
export type ControlPointId = 'A' | 'B' | 'C';
export type UnitChassisId =
  | 'aegis-mk1'
  | 'exoskeleton-ex09'
  | 'zephyr-rx07'
  | 'valkyrie-vx42'
  | 'titan-tn99'
  | 'solaris-omega';

export type MatchPhase = 'setup' | 'playing' | 'victory' | 'defeat' | 'draw';

export type UnitSkillKind = 'heal' | 'berserk' | 'jam' | 'fortress' | 'orbital';
export type WeaponArchetype =
  | 'autocannon'
  | 'rail_carbine'
  | 'blade_smg'
  | 'laser_emp'
  | 'gatling_shield'
  | 'prism_array';

export interface UnitSkillDef {
  kind: UnitSkillKind;
  name: string;
  tag: string; // e.g. 群体恢复 / 暴走 / 干扰 / 防御 / 爆发伤害
  killsRequired: number;
  durationSec: number;
  colorHex: number;
  accentCss: string;
  description: string;
}

export interface UnitSpecDef {
  id: UnitChassisId;
  code: string;
  name: string;
  role: string;
  cost: number;
  loadoutLabel: string;
  description: string;
  // Base stats (before Mecha/Ship form modifiers)
  maxHp: number;
  maxShield: number;
  defenseRating: number; // 0.0 - 0.55 base damage mitigation
  baseSpeed: number; // m/s cruise in mecha
  boostSpeed: number; // m/s boost in mecha
  baseDamage: number; // per shot in mecha/ship before form multipliers
  baseFireRate: number; // shots/sec in mecha (ship multiplies x1.65)
  heatPerShot: number;
  spreadRad: number; // lower = higher accuracy
  projectileSpeed: number;
  energyCapacity: number;
  // UI 1-100 ratings for shop comparison bars
  ratings: {
    speed: number;
    attack: number;
    accuracy: number;
    defense: number;
    fireRate: number;
  };
  // Visual identity & sci-fi arsenal
  hullColor: number;
  accentColor: number;
  glowColor: number;
  wingStyle: 'balanced' | 'exo_delta' | 'swept' | 'sniper' | 'fortress' | 'solaris';
  weaponStyle: WeaponArchetype;
  skill: UnitSkillDef;
  scale: number;
  blueprint: {
    mechaImg: string;
    shipImg: string;
    designTags: string[];
    summary: string;
  };
}

export const FORM_MODIFIERS: Record<
  UnitForm,
  {
    label: string;
    shortLabel: string;
    speedMult: number;
    damageMult: number;
    fireRateMult: number;
    defenseBonus: number; // additive mitigation
    spreadMult: number;
    shieldRegenMult: number;
  }
> = {
  mecha: {
    label: '战甲形态',
    shortLabel: '战甲',
    speedMult: 1.08,
    damageMult: 1.48,
    fireRateMult: 1.0,
    defenseBonus: 0.28,
    spreadMult: 0.82,
    shieldRegenMult: 1.35,
  },
  ship: {
    label: '战舰形态',
    shortLabel: '战舰',
    speedMult: 2.05,
    damageMult: 0.88,
    fireRateMult: 1.65,
    defenseBonus: 0.0,
    spreadMult: 1.06,
    shieldRegenMult: 0.9,
  },
};

export const STARLIGHT_UNITS: UnitSpecDef[] = [
  {
    id: 'aegis-mk1',
    code: 'MK-I',
    name: '苍穹卫士',
    role: '救援工程 · 随队抢修',
    cost: 0,
    loadoutLabel: '连发脉冲子弹炮 + 纳米力场圆盾',
    description: `跟随运输队，用 E 抢修设施和运输艇。为 65 米内脱战友军每秒修复 9 点机体，部署中继塔为全队补盾。`,
    maxHp: 230,
    maxShield: 150,
    defenseRating: 0.16,
    baseSpeed: 29,
    boostSpeed: 47,
    baseDamage: 15,
    baseFireRate: 9.0,
    heatPerShot: 2.6,
    spreadRad: 0.015,
    projectileSpeed: 285,
    energyCapacity: 105,
    ratings: { speed: 70, attack: 68, accuracy: 74, defense: 74, fireRate: 82 },
    hullColor: 0xdbe6f4,
    accentColor: 0x2b7de9,
    glowColor: 0x45dcff,
    wingStyle: 'balanced',
    weaponStyle: 'autocannon',
    skill: {
      kind: 'heal',
      name: '中继修复脉冲',
      tag: '群体补盾',
      killsRequired: 3,
      durationSec: 6,
      colorHex: 0x34d399,
      accentCss: '#34d399',
      description: `部署 45 秒中继塔，立即为 ${traits.relayReach} 米内己方玩家恢复最多 ${traits.relayShield} 点护盾，并为 130 米内友方据点修复最多 260 点耐久。`,
    },
    scale: 1.0,
    blueprint: {
      mechaImg: '/assets/blueprints/aegis-mk1-mecha.webp',
      shipImg: '/assets/blueprints/aegis-mk1-ship.webp',
      designTags: ['救援圆盾', '陶瓷圆肩', '双联尾舱', '脉冲炮'],
      summary: '救援圆盾与双肩的十字标识便于队友识别。舰形把蓝白装甲收成短翼，保留两侧救援标识。',
    },
  },
  {
    id: 'exoskeleton-ex09',
    code: 'EX-09',
    name: '苍骸猎手',
    role: '远程游击 · 中距追猎',
    cost: 0,
    loadoutLabel: '双联磁轨破甲卡宾 + 腕部矢量动能翼刃',
    description: `利用快速变形在矿点之间转场。切回战甲，以磁轨卡宾追击侧翼，保留超频解除过热。`,
    maxHp: 265,
    maxShield: 185,
    defenseRating: 0.22,
    baseSpeed: 35,
    boostSpeed: 58,
    baseDamage: 19,
    baseFireRate: 10.6,
    heatPerShot: 2.35,
    spreadRad: 0.008,
    projectileSpeed: 360,
    energyCapacity: 132,
    ratings: { speed: 92, attack: 86, accuracy: 91, defense: 82, fireRate: 89 },
    hullColor: 0xe6edf5,
    accentColor: 0x2563eb,
    glowColor: 0x22d3ee,
    wingStyle: 'exo_delta',
    weaponStyle: 'rail_carbine',
    skill: {
      kind: 'berserk',
      name: '苍骸液压超频',
      tag: '机动追击',
      killsRequired: 3,
      durationSec: 6.5,
      colorHex: 0x22d3ee,
      accentCss: '#22d3ee',
      description: `立即解除过热，武器与机体热量各减 38。接下来 6.5 秒内速度上限提高 38%，主武器伤害提高 25%，射击间隔缩短。`,
    },
    scale: 1.04,
    blueprint: {
      mechaImg: '/assets/blueprints/ex09-mecha.webp',
      shipImg: '/assets/blueprints/ex09-ship.webp',
      designTags: ['裸露暗钛液压内构', '分层陶瓷白斜切甲', '低伏黑曜石面罩', '踝部陀螺推进轮', '碳陶折翼双形态'],
      summary: '融合重型仿生外骨骼与星空守卫双形态变体结构：人型以暗色液压骨架与陶瓷外甲形成强烈机械层次，战舰形态将磁轨臂与踝轮尾喷收束为超音速星轨截击机。',
    },
  },
  {
    id: 'zephyr-rx07',
    code: 'RX-07',
    name: '疾风游隼',
    role: '近战突击 · 夺站抢运',
    cost: 320,
    loadoutLabel: '双持高频等离子光刀 + 极速脉冲机炮',
    description: `战甲开火时，双刃能扫中前方 90°、${traits.bladeReach} 米内的单个敌机，近斩伤害提高 ${traits.bladeBonus}%。占领权重 1.65，货箱拾取速率增加 50%。`,
    maxHp: 195,
    maxShield: 130,
    defenseRating: 0.1,
    baseSpeed: 37,
    boostSpeed: 62,
    baseDamage: 12.5,
    baseFireRate: 13.5,
    heatPerShot: 1.85,
    spreadRad: 0.02,
    projectileSpeed: 310,
    energyCapacity: 135,
    ratings: { speed: 97, attack: 78, accuracy: 70, defense: 54, fireRate: 98 },
    hullColor: 0xcbe4ef,
    accentColor: 0x0ea5e9,
    glowColor: 0x38f8d4,
    wingStyle: 'swept',
    weaponStyle: 'blade_smg',
    skill: {
      kind: 'berserk',
      name: '超频光刃暴走',
      tag: '突袭',
      killsRequired: 4,
      durationSec: 6.5,
      colorHex: 0xf59e0b,
      accentCss: '#fbbf24',
      description: `立即解除过热，武器与机体热量各减 38。接下来 6.5 秒内速度上限提高 38%，主武器伤害提高 25%，射击间隔缩短。`,
    },
    scale: 0.94,
    blueprint: {
      mechaImg: '/assets/blueprints/zephyr-rx07-mecha.webp',
      shipImg: '/assets/blueprints/zephyr-rx07-ship.webp',
      designTags: ['双腕光刃', '钩形翼尖', '轻量胫甲', '高速腕炮'],
      summary: '肩翼上挑，腕炮外侧装有双刃。轻型腿甲让出关节空间，舰形保留向前折回的钩形翼尖。',
    },
  },
  {
    id: 'valkyrie-vx42',
    code: 'VX-42',
    name: '鹰眼天枢',
    role: '侦察狙击 · 虫洞增援',
    cost: 550,
    loadoutLabel: '高能聚焦激光炮 + 量子干扰波发生器',
    description: `战甲停止加力后，主炮在 ${traits.focusRange} 米及以外命中目标中心，伤害额外提高 ${traits.focusBonus}%。在前线按 J 打开虫洞，队友可从母港或安全站增援。`,
    maxHp: 220,
    maxShield: 175,
    defenseRating: 0.17,
    baseSpeed: 34,
    boostSpeed: 54,
    baseDamage: 22,
    baseFireRate: 7.8,
    heatPerShot: 3.1,
    spreadRad: 0.003,
    projectileSpeed: 420,
    energyCapacity: 120,
    ratings: { speed: 80, attack: 88, accuracy: 99, defense: 72, fireRate: 78 },
    hullColor: 0xd9dff0,
    accentColor: 0x6366f1,
    glowColor: 0x818cf8,
    wingStyle: 'sniper',
    weaponStyle: 'laser_emp',
    skill: {
      kind: 'jam',
      name: '量子侦察脉冲',
      tag: '标记干扰',
      killsRequired: 4,
      durationSec: 7.5,
      colorHex: 0xa855f7,
      accentCss: '#c084fc',
      description: `标记 340 米内敌机 9 秒，使其受到的伤害提高 20%，并让 320 米内敌方运输艇减速 7.5 秒。`,
    },
    scale: 1.02,
    blueprint: {
      mechaImg: '/assets/blueprints/valkyrie-vx42-mecha.webp',
      shipImg: '/assets/blueprints/valkyrie-vx42-ship.webp',
      designTags: ['聚焦长炮', '背部雷达', '光学单眼', '远距长翼'],
      summary: '右臂长炮与左侧雷达形成不对称轮廓。切换战舰后，雷达收至机背，长翼沿两侧展开。',
    },
  },
  {
    id: 'titan-tn99',
    code: 'TN-99',
    name: '泰坦堡垒',
    role: '正面防御 · 据点掩护',
    cost: 800,
    loadoutLabel: '六管重型加特林子弹炮 + 粒子光幕塔盾',
    description: `战甲停止加力时，正面 120° 来袭伤害降低 ${traits.guardReduction}%。把塔盾朝向主要火力，防止敌人绕后。`,
    maxHp: 365,
    maxShield: 255,
    defenseRating: 0.34,
    baseSpeed: 24,
    boostSpeed: 39,
    baseDamage: 18,
    baseFireRate: 10.5,
    heatPerShot: 2.1,
    spreadRad: 0.017,
    projectileSpeed: 280,
    energyCapacity: 115,
    ratings: { speed: 54, attack: 90, accuracy: 76, defense: 99, fireRate: 90 },
    hullColor: 0xc2ccd8,
    accentColor: 0xf59e0b,
    glowColor: 0xffb84d,
    wingStyle: 'fortress',
    weaponStyle: 'gatling_shield',
    skill: {
      kind: 'fortress',
      name: '重装壁垒穹盾',
      tag: '防御护航',
      killsRequired: 4,
      durationSec: 8,
      colorHex: 0x38bdf8,
      accentCss: '#38bdf8',
      description: `穹盾持续 8 秒，自身减伤 55%，72 米内友军驾驶员减伤 30%。启动时为自己和 90 米内友方运输艇各补充最多 140 点护盾，自身可超载。`,
    },
    scale: 1.16,
    blueprint: {
      mechaImg: '/assets/blueprints/titan-tn99-mecha.webp',
      shipImg: '/assets/blueprints/titan-tn99-ship.webp',
      designTags: ['粒子塔盾', '旋转炮组', '重型肩舱', '厚底足甲'],
      summary: '厚重肩舱、宽脚甲和大面积塔盾构成正面防线。舰形使用宽翼根与装甲引擎舱，保留琥珀色识别线。',
    },
  },
  {
    id: 'solaris-omega',
    code: 'OMEGA-X',
    name: '星穹裁决',
    role: '火力攻坚 · 截断补给',
    cost: 1200,
    loadoutLabel: '双联天穹棱镜激光炮 + 浮游光刃翼盾',
    description: `战甲主炮对敌方据点、中继塔和运输艇伤害提高 ${traits.siegeBonus}%。切断补给后，沿航线纵向释放穿透光束。`,
    maxHp: 325,
    maxShield: 240,
    defenseRating: 0.28,
    baseSpeed: 36,
    boostSpeed: 59,
    baseDamage: 20,
    baseFireRate: 11.8,
    heatPerShot: 2.0,
    spreadRad: 0.005,
    projectileSpeed: 390,
    energyCapacity: 150,
    ratings: { speed: 94, attack: 98, accuracy: 96, defense: 92, fireRate: 96 },
    hullColor: 0xeef2f7,
    accentColor: 0xd97706,
    glowColor: 0x67e8f9,
    wingStyle: 'solaris',
    weaponStyle: 'prism_array',
    skill: {
      kind: 'orbital',
      name: '天穹轨道聚能炮',
      tag: '直线穿透',
      killsRequired: 5,
      durationSec: 3,
      colorHex: 0xf43f5e,
      accentCss: '#fb7185',
      description: `向前方 240 米发射一次贯穿光束，打击沿线的敌方玩家、AI 和运输艇。瞄准多目标重叠的航线再开火。`,
    },
    scale: 1.1,
    blueprint: {
      mechaImg: '/assets/blueprints/solaris-omega-mecha.webp',
      shipImg: '/assets/blueprints/solaris-omega-ship.webp',
      designTags: ['浮游棱镜', '双臂光炮', '环形冠冕', '放射翼阵'],
      summary: '金色环冠与放射式棱镜背翼围绕双臂炮展开。舰形将棱镜分列在机翼两侧，保留中心能量环。',
    },
  },
];

export function getUnitSpec(id: UnitChassisId): UnitSpecDef {
  return STARLIGHT_UNITS.find((u) => u.id === id) ?? STARLIGHT_UNITS[0];
}

export interface ControlPointHudState {
  id: ControlPointId;
  name: string;
  moduleLabel: string;
  owner: TeamId | 'neutral';
  state: import('../../shared/starlightProtocol').StationOperationalState;
  progress: number; // -100 (Red) to +100 (Blue)
  contested: boolean;
  lockTimer: number; // seconds remaining of post-capture lock
  hp: number;
  maxHp: number;
  stock: number;
  stockCap: number;
  mineProgress: number;
  loadProgress: number;
  activeShuttleId: string | null;
  blueCount: number;
  redCount: number;
}

export interface ProjectedMarker {
  id: string;
  label: string;
  subLabel?: string;
  x: number; // 0..1 normalized screen X
  y: number; // 0..1 normalized screen Y
  distance: number;
  kind:
    | 'point'
    | 'base'
    | 'enemy_ace'
    | 'enemy_trooper'
    | 'ai_unit'
    | 'structure'
    | 'shuttle'
    | 'crate'
    | 'event'
    | 'ping'
    | 'remote_player';
  owner?: TeamId | 'neutral';
  archetype?: import('../../shared/starlightProtocol').AiArchetypeId;
  contested?: boolean;
  lockTimer?: number;
  hpRatio?: number;
  signal?: string;
  jammed?: boolean;
  ttl?: number;
  offscreen?: boolean;
  nearCenter?: boolean;
  compact?: boolean;
  displayText?: string;
  displaySubText?: string;
}

export interface RadarBlip {
  x: number; // -1..1 relative to player facing
  z: number; // -1..1 relative to player facing
  dy: number; // elevation delta vs player
  kind:
    | 'point'
    | 'base_blue'
    | 'base_red'
    | 'ally_trooper'
    | 'ally_ace'
    | 'enemy_trooper'
    | 'enemy_ace'
    | 'structure'
    | 'shuttle_blue'
    | 'shuttle_red'
    | 'crate'
    | 'event'
    | 'emp_zone'
    | 'ping';
  label?: string;
  owner?: TeamId | 'neutral';
  radius?: number;
}

export interface KillFeedItem {
  id: number;
  text: string;
  accent: 'blue' | 'red' | 'gold' | 'cyan';
  scope: 'all' | 'team';
}

export interface StarlightHudSnapshot {
  joinError?: string;
  guide?: ReturnType<typeof import('./navigation').flightGuide>;
  phase: MatchPhase;
  playerTeam: TeamId;
  playerName: string;
  roomId: string;
  isHost: boolean;
  connectionStatus: 'connecting' | 'online' | 'reconnecting' | 'local_fallback';
  onlinePlayers: number;
  latencyMs: number;
  qualityTier: import('../../shared/starlightProtocol').QualityTier;
  aiDifficulty: import('../../shared/starlightProtocol').AiDifficulty;
  moduleId: import('../../shared/starlightProtocol').MechaModuleId;
  fps: number;
  elapsedSec: number;
  timeRemainingSec: number;
  targetEnergy: number;
  blueEnergy: number;
  redEnergy: number;
  blueShuttlesDelivered: number;
  redShuttlesDelivered: number;
  winReason: 'energy_target' | 'time_limit' | null;
  chassisId: UnitChassisId;
  roleLabel: string;
  ownedUnits: UnitChassisId[];
  form: UnitForm;
  transformPhase: import('../../shared/starlightProtocol').TransformPhase;
  transformCooldown: number;
  morphProgress: number; // 0 mecha .. 1 ship
  cameraMode: CameraMode;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  ammo: number;
  maxAmmo: number;
  reloading: boolean;
  reloadRemaining: number;
  energy: number;
  maxEnergy: number;
  // Thermal visuals normalised 0..1 driven by authoritative dual heat
  barrelGlow: number;
  hullGlow: number;
  ventGlow: number;
  weaponHeat: number; // 0..100
  overheated: boolean;
  chassisHeat: number; // 0..100
  chassisOverheated: boolean;
  inEmpStorm: boolean;
  ventCooldown: number;
  speed: number; // m/s
  altitude: number; // Y coordinate
  propulsionSpool: number; // 0..1 thruster ignition readiness
  propulsionState: 'drift' | 'spooling' | 'cruise' | 'afterburner';
  isAscending: boolean;
  isDescending: boolean;
  // Skill system (F key)
  skillName: string;
  skillTag: string;
  skillKind: UnitSkillKind;
  skillAccentCss: string;
  skillKills: number;
  skillKillsRequired: number;
  skillCharge: number; // 0..100 authoritative
  skillCooldown: number;
  skillReady: boolean;
  skillActiveTimer: number;
  skillDuration: number;
  // Resource war, command comms, missions & multiplayer systems
  shuttles: import('../../shared/starlightProtocol').TransportShuttleNet[];
  crates: import('../../shared/starlightProtocol').CargoCrateNet[];
  activeEvent: import('../../shared/starlightProtocol').DynamicEventNet | null;
  nextEventCountdown: number;
  factionUpgrades: import('../../shared/starlightProtocol').FactionUpgradeStatusNet[];
  pings: import('../../shared/starlightProtocol').TacticalPingNet[];
  broadcasts: import('../../shared/starlightProtocol').CommandBroadcastNet[];
  activeMission: import('../../shared/starlightProtocol').TacticalMissionNet | null;
  spottedEnemyCount: number;
  playersContribution: import('../../shared/starlightProtocol').RemotePlayerNet[];
  localPlayerId: string;
  // Scoring & stats
  credits: number;
  totalScore: number;
  totalKills: number;
  trooperKills: number;
  aceKills: number;
  structuresDestroyed: number;
  structuresTotal: number;
  captures: number;
  deaths: number;
  inFriendlyBase: boolean;
  distToFriendlyBase: number;
  respawnTimer: number;
  points: ControlPointHudState[];
  bluePointsHeld: number;
  redPointsHeld: number;
  blueAliveTroopers: number;
  redAliveTroopers: number;
  blueAliveAces: number;
  redAliveAces: number;
  pointerLocked: boolean;
  traitMessage: string;
  hitFlash: number; // 0..1 player hit marker
  hitKind: 'normal' | 'trait' | 'critical' | 'guarded' | null;
  damageFlash: number; // 0..1 player took damage
  damageDir: { front: number; back: number; left: number; right: number };
  damageAngleRad: number | null; // 0 front(top), +PI/2 right, PI back(bottom), -PI/2 left
  damageHint: string | null;
  killBanner: string | null;
  markers: ProjectedMarker[];
  radarBlips: RadarBlip[];
  killFeed: KillFeedItem[];
  muted: boolean;
  bestScore: number;
}
