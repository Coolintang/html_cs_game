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

export type MatchPhase = 'setup' | 'playing' | 'victory' | 'defeat';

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
  blueprint?: {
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
    role: '初始均衡 · 团队支援',
    cost: 0,
    loadoutLabel: '连发脉冲子弹炮 + 纳米力场圆盾',
    description:
      '蓝方制式双形态战甲。右臂高速连发脉冲子弹炮、左臂搭载能量圆盾，均衡耐打，专属技能可展开大范围纳米修复场为全队回复护盾与装甲。',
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
      name: '星穹修复脉冲',
      tag: '群体恢复',
      killsRequired: 3,
      durationSec: 6,
      colorHex: 0x34d399,
      accentCss: '#34d399',
      description: '释放 65m 绿色纳米修复穹场，立即回复自身及周边所有友军太空兵与王牌的护盾和装甲，并持续再生 6 秒。',
    },
    scale: 1.0,
  },
  {
    id: 'exoskeleton-ex09',
    code: 'EX-09',
    name: '苍骸猎手',
    role: '原创原型 · 骨架游骑',
    cost: 0,
    loadoutLabel: '双联磁轨破甲卡宾 + 腕部矢量动能翼刃',
    description:
      '星空守卫原创原型机：采用裸露暗钛液压内骨骼与分层陶瓷白斜切外甲，低伏掠食面罩嵌合高领颈甲，踝部搭载双联磁浮陀螺轮与矢量尾喷；变形战舰时双腿后折锁定为双联加力尾舱。',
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
      tag: '骨架暴走',
      killsRequired: 3,
      durationSec: 7,
      colorHex: 0x22d3ee,
      accentCss: '#22d3ee',
      description: '全机身液压内构与踝部陀螺推进器同步超频 7 秒：零过热、无限加力、射速 +55%、伤害 +45%、移速 +38%，磁轨齐射附带穿透电弧光束！',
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
    role: '高速突袭 · 光刃狂袭',
    cost: 320,
    loadoutLabel: '双持高频等离子光刀 + 极速脉冲机炮',
    description:
      '轻型高速截击机甲。双臂装配炽热等离子光刃与高射速腕炮，连射间歇斩出穿透月牙刀波；开启暴走技能后攻速移速全面突破上限。',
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
      tag: '暴走',
      killsRequired: 4,
      durationSec: 7,
      colorHex: 0xf59e0b,
      accentCss: '#fbbf24',
      description: '进入 7 秒超频暴走：武器零过热、无限冲刺、射速 +55%、伤害 +45%、移速 +38%，每发攻击附带穿透月牙光刃斩波！',
    },
    scale: 0.94,
  },
  {
    id: 'valkyrie-vx42',
    code: 'VX-42',
    name: '鹰眼天枢',
    role: '相控激光 · 电子干扰',
    cost: 550,
    loadoutLabel: '高能聚焦激光炮 + 量子干扰波发生器',
    description:
      '搭载瞬发高能相控激光炮与左臂干扰波雷达，激光束几乎零散布、指哪打哪；技能可释放广域电磁干扰波瘫痪敌方火力与护盾。',
    maxHp: 220,
    maxShield: 175,
    defenseRating: 0.17,
    baseSpeed: 32,
    boostSpeed: 52,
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
      name: '量子电磁干扰波',
      tag: '干扰',
      killsRequired: 4,
      durationSec: 6,
      colorHex: 0xa855f7,
      accentCss: '#c084fc',
      description: '向 95m 空域爆发量子干扰冲击波，瞬间震碎范围内敌军 75% 护盾并使其武器瘫痪、航速骤降 65%，持续 6 秒。',
    },
    scale: 1.02,
  },
  {
    id: 'titan-tn99',
    code: 'TN-99',
    name: '泰坦堡垒',
    role: '重装塔盾 · 火力压制',
    cost: 800,
    loadoutLabel: '六管重型加特林子弹炮 + 粒子光幕塔盾',
    description:
      '攻坚堡垒级重甲。右臂六管重型加特林倾斜炽烈弹雨，左臂重装光幕塔盾提供超高防御；开启技能激活绝对壁垒并反弹周边冲击伤害。',
    maxHp: 365,
    maxShield: 255,
    defenseRating: 0.34,
    baseSpeed: 24,
    boostSpeed: 40,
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
      name: '绝对壁垒穹盾',
      tag: '绝对防御',
      killsRequired: 4,
      durationSec: 8,
      colorHex: 0x38bdf8,
      accentCss: '#38bdf8',
      description: '展开重型壁垒光穹 8 秒：立即获得 +200 超载护盾、全伤害减免提升至 85%，并周期性震退灼伤贴近的敌方单位。',
    },
    scale: 1.16,
  },
  {
    id: 'solaris-omega',
    code: 'OMEGA-X',
    name: '星穹裁决',
    role: '旗舰王牌 · 毁灭光束',
    cost: 1200,
    loadoutLabel: '双联天穹棱镜激光炮 + 浮游光刃翼盾',
    description:
      '终极旗舰原型机。双联棱镜激光齐射配合背翼浮游光刃阵列，兼顾极速、精准与恐怖倾泻火力；技能召唤毁灭级天穹轨道聚能炮清场。',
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
      tag: '毁灭伤害',
      killsRequired: 5,
      durationSec: 2.4,
      colorHex: 0xf43f5e,
      accentCss: '#fb7185',
      description: '向前方 240m 直线轰出超宽毁灭级天穹聚能光束，持续 2.4 秒贯穿沿途全部敌军与浮空建筑并引发终末星核爆破！',
    },
    scale: 1.1,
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
}

export interface StarlightHudSnapshot {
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
  hitFlash: number; // 0..1 player hit marker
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
