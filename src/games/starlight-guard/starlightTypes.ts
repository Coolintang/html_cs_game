export type TeamId = 'blue' | 'red';
export type UnitForm = 'mecha' | 'ship';
export type CameraMode = 'third' | 'first';
export type ControlPointId = 'A' | 'B' | 'C';
export type UnitChassisId =
  | 'aegis-mk1'
  | 'zephyr-rx07'
  | 'valkyrie-vx42'
  | 'titan-tn99'
  | 'solaris-omega';

export type MatchPhase = 'playing' | 'victory' | 'defeat';

export interface UnitSpecDef {
  id: UnitChassisId;
  code: string;
  name: string;
  role: string;
  cost: number;
  description: string;
  // Base stats (before Mecha/Ship form modifiers)
  maxHp: number;
  maxShield: number;
  defenseRating: number; // 0.0 - 0.55 base damage mitigation
  baseSpeed: number; // m/s cruise in mecha
  boostSpeed: number; // m/s boost in mecha
  baseDamage: number; // per bolt in ship form (mecha multiplies x1.5)
  baseFireRate: number; // shots/sec in mecha (ship multiplies x1.85)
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
  // Visual identity
  hullColor: number;
  accentColor: number;
  glowColor: number;
  wingStyle: 'balanced' | 'swept' | 'sniper' | 'fortress' | 'solaris';
  weaponStyle: 'plasma' | 'pulse' | 'rail' | 'heavy' | 'omega';
  scale: number;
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
    speedMult: 1.0,
    damageMult: 1.52,
    fireRateMult: 1.0,
    defenseBonus: 0.28,
    spreadMult: 0.82,
    shieldRegenMult: 1.35,
  },
  ship: {
    label: '战舰形态',
    shortLabel: '战舰',
    speedMult: 1.62,
    damageMult: 0.92,
    fireRateMult: 1.85,
    defenseBonus: 0.0,
    spreadMult: 1.08,
    shieldRegenMult: 0.9,
  },
};

export const STARLIGHT_UNITS: UnitSpecDef[] = [
  {
    id: 'aegis-mk1',
    code: 'MK-I',
    name: '苍穹卫士',
    role: '初始均衡型',
    cost: 0,
    description: '蓝方制式双形态泛用机。初始免费配备，战甲防御与战舰巡航均衡，适合开局抢点与中距离缠斗。',
    maxHp: 220,
    maxShield: 140,
    defenseRating: 0.14,
    baseSpeed: 28,
    boostSpeed: 46,
    baseDamage: 24,
    baseFireRate: 3.6,
    spreadRad: 0.017,
    projectileSpeed: 245,
    energyCapacity: 100,
    ratings: { speed: 68, attack: 66, accuracy: 72, defense: 68, fireRate: 70 },
    hullColor: 0xdbe6f4,
    accentColor: 0x2b7de9,
    glowColor: 0x45dcff,
    wingStyle: 'balanced',
    weaponStyle: 'plasma',
    scale: 1.0,
  },
  {
    id: 'zephyr-rx07',
    code: 'RX-07',
    name: '疾风游隼',
    role: '高速突袭型',
    cost: 320,
    description: '高推重比轻型截击机甲。战舰形态拥有极速推进与高频连发脉冲，擅长偷点、截杀与机动拉扯。',
    maxHp: 185,
    maxShield: 120,
    defenseRating: 0.08,
    baseSpeed: 36,
    boostSpeed: 60,
    baseDamage: 20,
    baseFireRate: 5.4,
    spreadRad: 0.022,
    projectileSpeed: 270,
    energyCapacity: 130,
    ratings: { speed: 96, attack: 62, accuracy: 66, defense: 50, fireRate: 96 },
    hullColor: 0xcbe4ef,
    accentColor: 0x0ea5e9,
    glowColor: 0x38f8d4,
    wingStyle: 'swept',
    weaponStyle: 'pulse',
    scale: 0.94,
  },
  {
    id: 'valkyrie-vx42',
    code: 'VX-42',
    name: '鹰眼天枢',
    role: '精准磁轨型',
    cost: 550,
    description: '搭载高精度磁轨加速炮与稳态姿态推力器。极低散布、超高弹速与强劲单发伤害，中远距离点杀敌方战甲利器。',
    maxHp: 215,
    maxShield: 165,
    defenseRating: 0.16,
    baseSpeed: 31,
    boostSpeed: 50,
    baseDamage: 46,
    baseFireRate: 2.35,
    spreadRad: 0.004,
    projectileSpeed: 360,
    energyCapacity: 115,
    ratings: { speed: 78, attack: 90, accuracy: 98, defense: 70, fireRate: 58 },
    hullColor: 0xd9dff0,
    accentColor: 0x6366f1,
    glowColor: 0x7dd3fc,
    wingStyle: 'sniper',
    weaponStyle: 'rail',
    scale: 1.02,
  },
  {
    id: 'titan-tn99',
    code: 'TN-99',
    name: '泰坦堡垒',
    role: '重装攻坚型',
    cost: 800,
    description: '厚重复合装甲与双层护盾发生器。战甲形态减伤与正面压制火力极强，是强攻与死守核心资源点的绝对堡垒。',
    maxHp: 350,
    maxShield: 240,
    defenseRating: 0.32,
    baseSpeed: 23,
    boostSpeed: 38,
    baseDamage: 42,
    baseFireRate: 3.1,
    spreadRad: 0.015,
    projectileSpeed: 235,
    energyCapacity: 110,
    ratings: { speed: 52, attack: 88, accuracy: 76, defense: 98, fireRate: 66 },
    hullColor: 0xc2ccd8,
    accentColor: 0xf59e0b,
    glowColor: 0xffb84d,
    wingStyle: 'fortress',
    weaponStyle: 'heavy',
    scale: 1.16,
  },
  {
    id: 'solaris-omega',
    code: 'OMEGA-X',
    name: '星穹裁决',
    role: '旗舰王牌原型机',
    cost: 1200,
    description: '盐线星际军工终极原型机。集高推力四翼推进器、精准重型双联星穹粒子炮与强化光幕护盾于一身。',
    maxHp: 310,
    maxShield: 230,
    defenseRating: 0.28,
    baseSpeed: 35,
    boostSpeed: 58,
    baseDamage: 44,
    baseFireRate: 4.5,
    spreadRad: 0.006,
    projectileSpeed: 335,
    energyCapacity: 145,
    ratings: { speed: 92, attack: 96, accuracy: 94, defense: 90, fireRate: 90 },
    hullColor: 0xeef2f7,
    accentColor: 0xd97706,
    glowColor: 0x67e8f9,
    wingStyle: 'solaris',
    weaponStyle: 'omega',
    scale: 1.1,
  },
];

export function getUnitSpec(id: UnitChassisId): UnitSpecDef {
  return STARLIGHT_UNITS.find((u) => u.id === id) ?? STARLIGHT_UNITS[0];
}

export interface ControlPointHudState {
  id: ControlPointId;
  name: string;
  owner: TeamId | 'neutral';
  progress: number; // -100 (Red) to +100 (Blue)
  contested: boolean;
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
  kind: 'point' | 'base' | 'enemy_ace' | 'enemy_trooper';
  owner?: TeamId | 'neutral';
  contested?: boolean;
  hpRatio?: number;
}

export interface RadarBlip {
  x: number; // -1..1 relative to player facing
  z: number; // -1..1 relative to player facing
  dy: number; // elevation delta vs player
  kind: 'point' | 'base_blue' | 'base_red' | 'ally_trooper' | 'ally_ace' | 'enemy_trooper' | 'enemy_ace';
  label?: string;
  owner?: TeamId | 'neutral';
}

export interface KillFeedItem {
  id: number;
  text: string;
  accent: 'blue' | 'red' | 'gold' | 'cyan';
}

export interface StarlightHudSnapshot {
  phase: MatchPhase;
  elapsedSec: number;
  chassisId: UnitChassisId;
  ownedUnits: UnitChassisId[];
  form: UnitForm;
  morphProgress: number; // 0 mecha .. 1 ship
  cameraMode: CameraMode;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  energy: number;
  maxEnergy: number;
  weaponHeat: number; // 0..100
  overheated: boolean;
  speed: number; // m/s
  altitude: number; // Y coordinate
  propulsionSpool: number; // 0..1 thruster ignition readiness
  propulsionState: 'drift' | 'spooling' | 'cruise' | 'afterburner';
  isAscending: boolean;
  isDescending: boolean;
  credits: number;
  totalScore: number;
  trooperKills: number;
  aceKills: number;
  captures: number;
  deaths: number;
  inBlueBase: boolean;
  distToBlueBase: number;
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
  killBanner: string | null;
  markers: ProjectedMarker[];
  radarBlips: RadarBlip[];
  killFeed: KillFeedItem[];
  muted: boolean;
  bestScore: number;
}
