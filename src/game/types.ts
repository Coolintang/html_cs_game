// SKYPORT08
import {field} from './SkyportMaps.mjs';
import type { KeyBindings } from './keybindings';
export type QualityPreset = 'auto' | '4k' | '1080p' | 'native';

export type CrouchBinding = 'c-toggle' | 'c-hold' | 'ctrl-hold';

export type TouchControlMode = 'auto' | 'on' | 'off';

export type MapId = 'dust2' | 'warehouse' | 'mirage' | 'berth4';

export type GameMode = 'tdm' | 'ffa' | 'extraction';

export type TeamChoice = 'auto' | 'CT' | 'T';

export type TeamId = 'CT' | 'T';

export type SquadId = 1 | 2 | 3 | 4;

export type SquadChoice = 'auto' | SquadId;

export const SQUAD_META: Record<
  SquadId,
  { id: SquadId; name: string; shortName: string; color: string; bgHex: string }
> = {
  1: { id: 1, name: '1队 · 蓝翼小队', shortName: '1队', color: '#5bc0eb', bgHex: 'rgba(13, 46, 68, 0.88)' },
  2: { id: 2, name: '2队 · 赤焰小队', shortName: '2队', color: '#ff7d4d', bgHex: 'rgba(84, 24, 20, 0.88)' },
  3: { id: 3, name: '3队 · 翠风小队', shortName: '3队', color: '#6ee7b7', bgHex: 'rgba(12, 58, 46, 0.88)' },
  4: { id: 4, name: '4队 · 金隼小队', shortName: '4队', color: '#ffd166', bgHex: 'rgba(78, 52, 16, 0.88)' },
};

export type LootTier = 1 | 2 | 3;

export interface LootItem {
  id: string;
  name: string;
  value: number;
  tier: LootTier;
  kind: 'score' | 'weapon' | 'armor' | 'grenade' | 'superweapon';
  weaponKey?: WeaponKey;
  grenadeType?: GrenadeType;
  armorAmount?: number;
  grantsHelmet?: boolean;
}

export interface LootCrateState {
  id: string;
  x: number;
  y: number;
  z: number;
  tier: LootTier;
  opened: boolean;
  label: string;
  isDropBag?: boolean;
}

export interface ExtractionZoneDef {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ExtractionSummary {
  status: 'extracted' | 'kia';
  lootCount: number;
  lootValue: number;
  killBonus: number;
  totalEarned: number;
  stashTotal: number;
  items: LootItem[];
}

export interface MapMeta {
  id: MapId;
  name: string;
  englishName: string;
  tagline: string;
  accentHex: string;
}

export const MAPS: Record<MapId, MapMeta> = {
  dust2: {
    id: 'dust2',
    name: '盐线沙垒',
    englishName: 'SALT CITADEL',
    tagline: field('dust2').tag,
    accentHex: '#e09f3e',
  },
  warehouse: {
    id: 'warehouse',
    name: '铜坞港栈',
    englishName: 'COPPER QUAY',
    tagline: field('warehouse').tag,
    accentHex: '#4ea8de',
  },
  mirage: {
    id: 'mirage',
    name: '烬色庭院',
    englishName: 'EMBER COURT',
    tagline: field('mirage').tag,
    accentHex: '#e76f51',
  },
  berth4: {
    id: 'berth4',
    name: '暗雨四号泊位',
    englishName: 'BERTH 04 · RAINPORT',
    tagline: field('berth4').tag,
    accentHex: '#ffb347',
  },
};

export type WeaponKey =
  | 'usps'
  | 'glock'
  | 'fiveseven'
  | 'deagle'
  | 'revolver'
  | 'mac10'
  | 'mp9'
  | 'nova'
  | 'xm1014'
  | 'p90'
  | 'famas'
  | 'm4a1s'
  | 'ak47'
  | 'aug'
  | 'negev'
  | 'ssg08'
  | 'awp'
  | 'scar20'
  | 'laser_cannon'
  | 'knife';

export type WeaponSlot = 1 | 2 | 3 | 4;

export type WeaponKind = 'rifle' | 'smg' | 'shotgun' | 'lmg' | 'pistol' | 'sniper' | 'super' | 'knife';

export type GrenadeType = 'smoke' | 'flash' | 'molotov' | 'frag';

export interface WeaponSpec {
  key: WeaponKey;
  slot: 1 | 2 | 3;
  name: string;
  shortName: string;
  subtitle: string;
  kind: WeaponKind;
  cost: number;
  damage: number;
  headshotDamage: number;
  pellets?: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  baseSpread: number;
  scopedSpread?: number;
  recoilPitch: number;
  recoilYaw: number;
  recoilResetRate: number;
  moveInaccuracyScale: number;
  falloffStart?: number;
  tracerColor?: number;
  /** Deterministic CS-style [upwardNdc, horizontalNdc] spray offsets per consecutive shot */
  sprayPattern?: Array<[number, number]>;
  auto: boolean;
  silenced?: boolean;
  canScope?: boolean;
  range: number;
  reloadMs: number;
}

export const WEAPONS: Record<WeaponKey, WeaponSpec> = {
  usps: {
    key: 'usps',
    slot: 2,
    name: 'USP-S',
    shortName: 'USP-S',
    subtitle: '初始消音手枪 · 点射极准',
    kind: 'pistol',
    cost: 0,
    damage: 28,
    headshotDamage: 88,
    fireRateMs: 185,
    magSize: 12,
    maxReserve: 48,
    baseSpread: 0.0036,
    recoilPitch: 0.02,
    recoilYaw: 0.005,
    recoilResetRate: 13,
    moveInaccuracyScale: 0.65,
    tracerColor: 0xcbd5e1,
    auto: false,
    silenced: true,
    range: 120,
    reloadMs: 1150,
  },
  glock: {
    key: 'glock',
    slot: 2,
    name: 'Glock-18',
    shortName: '格洛克',
    subtitle: '20发高容跑打手枪',
    kind: 'pistol',
    cost: 200,
    damage: 24,
    headshotDamage: 78,
    fireRateMs: 125,
    magSize: 20,
    maxReserve: 80,
    baseSpread: 0.0058,
    recoilPitch: 0.015,
    recoilYaw: 0.006,
    recoilResetRate: 14.5,
    moveInaccuracyScale: 0.45,
    tracerColor: 0xffe49c,
    auto: false,
    range: 115,
    reloadMs: 1100,
  },
  fiveseven: {
    key: 'fiveseven',
    slot: 2,
    name: 'Five-SeveN',
    shortName: 'FN57',
    subtitle: '20发高穿甲手枪 · 近中距爆头利器',
    kind: 'pistol',
    cost: 250,
    damage: 30,
    headshotDamage: 92,
    fireRateMs: 145,
    magSize: 20,
    maxReserve: 80,
    baseSpread: 0.0042,
    recoilPitch: 0.022,
    recoilYaw: 0.0055,
    recoilResetRate: 13.5,
    moveInaccuracyScale: 0.55,
    tracerColor: 0xbae6fd,
    auto: false,
    range: 130,
    reloadMs: 1180,
  },
  deagle: {
    key: 'deagle',
    slot: 2,
    name: 'Desert Eagle',
    shortName: '沙鹰',
    subtitle: '.50 AE 重后坐力爆头手枪',
    kind: 'pistol',
    cost: 300,
    damage: 54,
    headshotDamage: 125,
    fireRateMs: 265,
    magSize: 7,
    maxReserve: 35,
    baseSpread: 0.0032,
    recoilPitch: 0.068,
    recoilYaw: 0.014,
    recoilResetRate: 4.8,
    moveInaccuracyScale: 1.35,
    tracerColor: 0xfbbf24,
    auto: false,
    range: 145,
    reloadMs: 1280,
  },
  revolver: {
    key: 'revolver',
    slot: 2,
    name: 'R8 Revolver',
    shortName: 'R8 左轮',
    subtitle: '重型左轮手炮 · 超高单发破甲伤害',
    kind: 'pistol',
    cost: 350,
    damage: 68,
    headshotDamage: 142,
    fireRateMs: 420,
    magSize: 8,
    maxReserve: 32,
    baseSpread: 0.0026,
    recoilPitch: 0.082,
    recoilYaw: 0.012,
    recoilResetRate: 4.6,
    moveInaccuracyScale: 1.05,
    tracerColor: 0xf59e0b,
    auto: false,
    range: 165,
    reloadMs: 1550,
  },
  mac10: {
    key: 'mac10',
    slot: 1,
    name: 'MAC-10',
    shortName: 'MAC-10',
    subtitle: '超高射速轻型冲锋枪 · 极速突脸',
    kind: 'smg',
    cost: 350,
    damage: 22,
    headshotDamage: 68,
    fireRateMs: 62,
    magSize: 30,
    maxReserve: 120,
    baseSpread: 0.0092,
    recoilPitch: 0.018,
    recoilYaw: 0.011,
    recoilResetRate: 12.5,
    moveInaccuracyScale: 0.34,
    falloffStart: 24,
    tracerColor: 0xfde047,
    sprayPattern: [
      [0.0, 0.0],
      [0.014, 0.005],
      [0.03, -0.006],
      [0.044, 0.012],
      [0.056, 0.02],
      [0.064, 0.006],
      [0.068, -0.016],
      [0.07, -0.024],
      [0.072, -0.008],
      [0.072, 0.018],
    ],
    auto: true,
    range: 98,
    reloadMs: 1200,
  },
  mp9: {
    key: 'mp9',
    slot: 1,
    name: 'MP9',
    shortName: 'MP9',
    subtitle: '高射速移动精准冲锋枪',
    kind: 'smg',
    cost: 400,
    damage: 24,
    headshotDamage: 74,
    fireRateMs: 72,
    magSize: 30,
    maxReserve: 120,
    baseSpread: 0.0078,
    recoilPitch: 0.017,
    recoilYaw: 0.009,
    recoilResetRate: 12,
    moveInaccuracyScale: 0.38,
    falloffStart: 28,
    tracerColor: 0xfde68a,
    sprayPattern: [
      [0.0, 0.0],
      [0.012, 0.003],
      [0.026, -0.004],
      [0.04, 0.008],
      [0.052, 0.015],
      [0.058, 0.005],
      [0.062, -0.012],
      [0.064, -0.02],
      [0.066, -0.008],
      [0.068, 0.014],
    ],
    auto: true,
    range: 110,
    reloadMs: 1250,
  },
  nova: {
    key: 'nova',
    slot: 1,
    name: 'Nova 霰弹枪',
    shortName: 'Nova 喷子',
    subtitle: '8发弹丸锥形散射 · 近距瞬杀',
    kind: 'shotgun',
    cost: 450,
    damage: 19,
    headshotDamage: 36,
    pellets: 8,
    fireRateMs: 760,
    magSize: 8,
    maxReserve: 32,
    baseSpread: 0.058,
    recoilPitch: 0.075,
    recoilYaw: 0.018,
    recoilResetRate: 6.5,
    moveInaccuracyScale: 0.6,
    falloffStart: 13,
    tracerColor: 0xfb923c,
    auto: false,
    range: 42,
    reloadMs: 1650,
  },
  xm1014: {
    key: 'xm1014',
    slot: 1,
    name: 'XM1014 连喷',
    shortName: 'XM1014',
    subtitle: '全自动 6 发弹丸连喷 · 巷战清点神器',
    kind: 'shotgun',
    cost: 520,
    damage: 16,
    headshotDamage: 30,
    pellets: 6,
    fireRateMs: 310,
    magSize: 7,
    maxReserve: 35,
    baseSpread: 0.064,
    recoilPitch: 0.056,
    recoilYaw: 0.015,
    recoilResetRate: 7.8,
    moveInaccuracyScale: 0.52,
    falloffStart: 12,
    tracerColor: 0xfb923c,
    auto: true,
    range: 38,
    reloadMs: 1750,
  },
  p90: {
    key: 'p90',
    slot: 1,
    name: 'P90',
    shortName: 'P90',
    subtitle: '50发低扩散跑打冲锋枪',
    kind: 'smg',
    cost: 550,
    damage: 25,
    headshotDamage: 76,
    fireRateMs: 68,
    magSize: 50,
    maxReserve: 150,
    baseSpread: 0.0088,
    recoilPitch: 0.015,
    recoilYaw: 0.01,
    recoilResetRate: 11.5,
    moveInaccuracyScale: 0.34,
    falloffStart: 30,
    tracerColor: 0xfef08a,
    sprayPattern: [
      [0.0, 0.0],
      [0.01, -0.002],
      [0.022, 0.005],
      [0.034, 0.012],
      [0.044, 0.018],
      [0.052, 0.01],
      [0.056, -0.008],
      [0.058, -0.022],
      [0.06, -0.012],
      [0.062, 0.008],
      [0.062, 0.02],
      [0.06, 0.0],
    ],
    auto: true,
    range: 118,
    reloadMs: 1600,
  },
  famas: {
    key: 'famas',
    slot: 1,
    name: 'FAMAS F1',
    shortName: 'FAMAS',
    subtitle: '高射速经济步枪 · 稳定短点射',
    kind: 'rifle',
    cost: 500,
    damage: 29,
    headshotDamage: 90,
    fireRateMs: 88,
    magSize: 25,
    maxReserve: 75,
    baseSpread: 0.0044,
    recoilPitch: 0.022,
    recoilYaw: 0.007,
    recoilResetRate: 12.2,
    moveInaccuracyScale: 0.92,
    tracerColor: 0xe2e8f0,
    sprayPattern: [
      [0.0, 0.0],
      [0.012, -0.002],
      [0.026, 0.003],
      [0.04, 0.008],
      [0.052, -0.005],
      [0.06, -0.014],
      [0.064, -0.008],
      [0.066, 0.009],
      [0.068, 0.016],
      [0.068, 0.004],
    ],
    auto: true,
    range: 155,
    reloadMs: 1380,
  },
  m4a1s: {
    key: 'm4a1s',
    slot: 1,
    name: 'M4A1-S',
    shortName: 'M4A1-S',
    subtitle: '低后坐力稳控消音步枪',
    kind: 'rifle',
    cost: 600,
    damage: 32,
    headshotDamage: 96,
    fireRateMs: 96,
    magSize: 25,
    maxReserve: 75,
    baseSpread: 0.0038,
    recoilPitch: 0.02,
    recoilYaw: 0.0055,
    recoilResetRate: 13.5,
    moveInaccuracyScale: 0.95,
    tracerColor: 0xdbeafe,
    sprayPattern: [
      [0.0, 0.0],
      [0.011, 0.001],
      [0.024, -0.002],
      [0.037, 0.004],
      [0.048, 0.01],
      [0.055, 0.014],
      [0.058, 0.006],
      [0.06, -0.006],
      [0.061, -0.014],
      [0.062, -0.008],
      [0.062, 0.005],
    ],
    auto: true,
    silenced: true,
    range: 165,
    reloadMs: 1350,
  },
  ak47: {
    key: 'ak47',
    slot: 1,
    name: 'AK-47',
    shortName: 'AK-47',
    subtitle: '经典 7 字弹道 · 一枪爆头',
    kind: 'rifle',
    cost: 700,
    damage: 36,
    headshotDamage: 112,
    fireRateMs: 102,
    magSize: 30,
    maxReserve: 90,
    baseSpread: 0.0046,
    recoilPitch: 0.033,
    recoilYaw: 0.01,
    recoilResetRate: 8.5,
    moveInaccuracyScale: 1.2,
    tracerColor: 0xffe066,
    // Iconic CS AK-47 "7 / T-shape" spray pattern (sharp climb -> right -> long sweep left -> back right)
    sprayPattern: [
      [0.0, 0.0],
      [0.016, 0.002],
      [0.036, -0.003],
      [0.058, 0.005],
      [0.076, 0.018],
      [0.088, 0.032],
      [0.094, 0.022],
      [0.096, 0.004],
      [0.097, -0.018],
      [0.098, -0.036],
      [0.098, -0.042],
      [0.096, -0.024],
      [0.095, 0.002],
      [0.094, 0.026],
      [0.094, 0.034],
    ],
    auto: true,
    range: 170,
    reloadMs: 1450,
  },
  aug: {
    key: 'aug',
    slot: 1,
    name: 'AUG A3',
    shortName: 'AUG 光学步枪',
    subtitle: '配战术瞄镜 · 中远距稳健连射',
    kind: 'rifle',
    cost: 780,
    damage: 33,
    headshotDamage: 102,
    fireRateMs: 98,
    magSize: 30,
    maxReserve: 90,
    baseSpread: 0.0042,
    scopedSpread: 0.0014,
    recoilPitch: 0.023,
    recoilYaw: 0.0065,
    recoilResetRate: 11.8,
    moveInaccuracyScale: 1.0,
    tracerColor: 0x86efac,
    sprayPattern: [
      [0.0, 0.0],
      [0.011, 0.001],
      [0.024, 0.003],
      [0.038, -0.002],
      [0.05, -0.009],
      [0.058, -0.014],
      [0.062, -0.006],
      [0.064, 0.008],
      [0.065, 0.015],
      [0.065, 0.006],
      [0.064, -0.005],
    ],
    auto: true,
    canScope: true,
    range: 185,
    reloadMs: 1520,
  },
  negev: {
    key: 'negev',
    slot: 1,
    name: 'Negev 轻机枪',
    shortName: 'Negev 机枪',
    subtitle: '前10发狂散 · 连射后激光压制',
    kind: 'lmg',
    cost: 850,
    damage: 29,
    headshotDamage: 84,
    fireRateMs: 66,
    magSize: 100,
    maxReserve: 200,
    baseSpread: 0.024,
    recoilPitch: 0.022,
    recoilYaw: 0.014,
    recoilResetRate: 7.5,
    moveInaccuracyScale: 1.5,
    tracerColor: 0xffa94d,
    sprayPattern: [
      [0.0, 0.0],
      [0.022, 0.016],
      [0.045, -0.02],
      [0.064, 0.024],
      [0.076, -0.022],
      [0.082, 0.018],
      [0.08, -0.012],
      [0.075, 0.008],
      [0.07, -0.005],
      [0.066, 0.002],
      // Shot 10+: tight Negev suppression laser beam
      [0.064, 0.0],
    ],
    auto: true,
    range: 155,
    reloadMs: 2250,
  },
  ssg08: {
    key: 'ssg08',
    slot: 1,
    name: 'SSG 08 鸟狙',
    shortName: 'SSG 08',
    subtitle: '轻便高机动狙击 · 爆头必杀',
    kind: 'sniper',
    cost: 650,
    damage: 78,
    headshotDamage: 195,
    fireRateMs: 980,
    magSize: 10,
    maxReserve: 40,
    baseSpread: 0.064,
    scopedSpread: 0.0005,
    recoilPitch: 0.065,
    recoilYaw: 0.01,
    recoilResetRate: 7.2,
    moveInaccuracyScale: 1.65,
    tracerColor: 0xe0f2fe,
    auto: false,
    canScope: true,
    range: 220,
    reloadMs: 1650,
  },
  awp: {
    key: 'awp',
    slot: 1,
    name: 'AWP',
    shortName: 'AWP 狙击',
    subtitle: '无盲射准星 · 急停开镜稳射',
    kind: 'sniper',
    cost: 1000,
    damage: 115,
    headshotDamage: 260,
    fireRateMs: 1350,
    magSize: 5,
    maxReserve: 25,
    baseSpread: 0.088,
    scopedSpread: 0.0004,
    recoilPitch: 0.095,
    recoilYaw: 0.016,
    recoilResetRate: 5.5,
    moveInaccuracyScale: 2.35,
    tracerColor: 0xfff8dc,
    auto: false,
    canScope: true,
    range: 240,
    reloadMs: 1950,
  },
  scar20: {
    key: 'scar20',
    slot: 1,
    name: 'SCAR-20 连狙',
    shortName: 'SCAR-20',
    subtitle: '20发半自动狙击步枪 · 火力封锁线',
    kind: 'sniper',
    cost: 1150,
    damage: 62,
    headshotDamage: 150,
    fireRateMs: 265,
    magSize: 20,
    maxReserve: 60,
    baseSpread: 0.072,
    scopedSpread: 0.0009,
    recoilPitch: 0.052,
    recoilYaw: 0.011,
    recoilResetRate: 7.6,
    moveInaccuracyScale: 2.05,
    tracerColor: 0xfef08a,
    auto: true,
    canScope: true,
    range: 230,
    reloadMs: 1900,
  },
  laser_cannon: {
    key: 'laser_cannon',
    slot: 1,
    name: '核能轨道激光炮',
    shortName: '核能激光炮',
    subtitle: '空投核武 · 仅1发贯穿摧毁沿途掩体',
    kind: 'super',
    cost: 0,
    damage: 360,
    headshotDamage: 500,
    fireRateMs: 1500,
    magSize: 1,
    maxReserve: 0,
    baseSpread: 0.0004,
    scopedSpread: 0.0004,
    recoilPitch: 0.145,
    recoilYaw: 0.014,
    recoilResetRate: 4.5,
    moveInaccuracyScale: 0.18,
    tracerColor: 0xff2a6d,
    auto: false,
    canScope: false,
    range: 260,
    reloadMs: 0,
  },
  knife: {
    key: 'knife',
    slot: 3,
    name: 'M9 Bayonet',
    shortName: 'M9 刺刀',
    subtitle: '左键轻斩 · 右键重刺 · 背刺瞬杀',
    kind: 'knife',
    cost: 0,
    damage: 55,
    headshotDamage: 95,
    fireRateMs: 340,
    magSize: 0,
    maxReserve: 0,
    baseSpread: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    recoilResetRate: 20,
    moveInaccuracyScale: 0,
    auto: false,
    range: 3.35,
    reloadMs: 0,
  },
};

export const KNIFE_HEAVY = {
  damage: 95,
  headshotDamage: 165,
  backstabDamage: 155,
  cooldownMs: 740,
  range: 2.95,
} as const;

export interface GrenadeSpec {
  type: GrenadeType;
  name: string;
  shortName: string;
  subtitle: string;
  cost: number;
  maxCarry: number;
  fuseSec: number;
}

export const GRENADES: Record<GrenadeType, GrenadeSpec> = {
  smoke: {
    type: 'smoke',
    name: '烟雾弹',
    shortName: '烟雾弹',
    subtitle: '释放浓烟封锁视野（11秒）',
    cost: 150,
    maxCarry: 2,
    fuseSec: 1.5,
  },
  flash: {
    type: 'flash',
    name: '闪光弹',
    shortName: '闪光弹',
    subtitle: '强光致盲敌方与 AI（3.5秒）',
    cost: 150,
    maxCarry: 2,
    fuseSec: 1.35,
  },
  molotov: {
    type: 'molotov',
    name: '燃烧弹',
    shortName: '燃烧弹',
    subtitle: '形成持续灼烧火海（6.5秒）',
    cost: 200,
    maxCarry: 2,
    fuseSec: 2.2,
  },
  frag: {
    type: 'frag',
    name: '破片手雷',
    shortName: '破片手雷',
    subtitle: '高爆范围破片杀伤（1.75秒引信）',
    cost: 200,
    maxCarry: 2,
    fuseSec: 1.75,
  },
};

export type BuyItemId =
  | 'glock'
  | 'fiveseven'
  | 'deagle'
  | 'revolver'
  | 'mac10'
  | 'mp9'
  | 'nova'
  | 'xm1014'
  | 'p90'
  | 'famas'
  | 'm4a1s'
  | 'ak47'
  | 'aug'
  | 'negev'
  | 'ssg08'
  | 'awp'
  | 'scar20'
  | 'armor'
  | 'smoke'
  | 'flash'
  | 'molotov'
  | 'frag';

export interface BuyCatalogItem {
  id: BuyItemId;
  category: 'pistols' | 'smg_shotgun' | 'rifles' | 'heavy_sniper' | 'gear' | 'grenades';
  name: string;
  subtitle: string;
  cost: number;
  hotkey?: string;
}

export const BUY_CATALOG: BuyCatalogItem[] = [
  { id: 'glock', category: 'pistols', name: 'Glock-18 手枪', subtitle: '20发高弹容 · 快速点射', cost: 200, hotkey: '1' },
  { id: 'fiveseven', category: 'pistols', name: 'Five-SeveN 穿甲手枪', subtitle: '20发高穿甲 · 近中距爆头利器', cost: 250 },
  { id: 'deagle', category: 'pistols', name: 'Desert Eagle 沙鹰', subtitle: '.50 AE 重型手枪 · 高爆头伤害', cost: 300, hotkey: '2' },
  { id: 'revolver', category: 'pistols', name: 'R8 Revolver 左轮', subtitle: '8发重型左轮手炮 · 超高单发伤害', cost: 350 },
  { id: 'mac10', category: 'smg_shotgun', name: 'MAC-10 冲锋枪', subtitle: '极速射速 · 贴脸突击利器', cost: 350 },
  { id: 'mp9', category: 'smg_shotgun', name: 'MP9 冲锋枪', subtitle: '高射速 · 移动射击稳定', cost: 400, hotkey: '3' },
  { id: 'nova', category: 'smg_shotgun', name: 'Nova 霰弹枪', subtitle: '8发弹丸散射 · 近战一喷秒杀', cost: 450, hotkey: '4' },
  { id: 'xm1014', category: 'smg_shotgun', name: 'XM1014 连喷', subtitle: '全自动 6 发弹丸 · 巷战清点', cost: 520 },
  { id: 'p90', category: 'smg_shotgun', name: 'P90 冲锋枪', subtitle: '50发大弹匣 · 跑打压制神器', cost: 550, hotkey: '5' },
  { id: 'famas', category: 'rifles', name: 'FAMAS F1 步枪', subtitle: '高射速经济步枪 · 稳定短点射', cost: 500 },
  { id: 'm4a1s', category: 'rifles', name: 'M4A1-S 消音步枪', subtitle: '极低后坐力 · 精准消音连射', cost: 600, hotkey: '6' },
  { id: 'ak47', category: 'rifles', name: 'AK-47 突击步枪', subtitle: '经典 7 字弹道 · 一枪爆头', cost: 700, hotkey: '7' },
  { id: 'aug', category: 'rifles', name: 'AUG A3 光学步枪', subtitle: '带战术倍镜 · 精准中远距压制', cost: 780 },
  { id: 'ssg08', category: 'heavy_sniper', name: 'SSG 08 鸟狙', subtitle: '10发高机动狙击 · 轻便爆头秒杀', cost: 650 },
  { id: 'negev', category: 'heavy_sniper', name: 'Negev 轻机枪', subtitle: '100发重火力弹链持续扫射', cost: 850, hotkey: '8' },
  { id: 'awp', category: 'heavy_sniper', name: 'AWP 狙击步枪', subtitle: '无盲射准星 · 急停开镜瞬杀', cost: 1000, hotkey: '9' },
  { id: 'scar20', category: 'heavy_sniper', name: 'SCAR-20 连狙', subtitle: '20发半自动连发狙击 · 封锁通道', cost: 1150 },
  { id: 'armor', category: 'gear', name: '全套防弹衣 + 头盔', subtitle: '补满 100 护甲并装备头盔减伤', cost: 250, hotkey: '0' },
  { id: 'smoke', category: 'grenades', name: '烟雾弹 Smoke', subtitle: '浓烟封锁视野与 AI 索敌', cost: 150 },
  { id: 'flash', category: 'grenades', name: '闪光弹 Flashbang', subtitle: '爆闪致盲视野内敌人与 AI', cost: 150 },
  { id: 'molotov', category: 'grenades', name: '燃烧弹 Molotov', subtitle: '落地爆燃形成持续伤害火海', cost: 200 },
  { id: 'frag', category: 'grenades', name: '破片手雷 Frag', subtitle: '高爆范围破片杀伤，清点破防', cost: 200 },
];

export const ECONOMY = {
  KILL_REWARD: 300,
  HEADSHOT_BONUS: 100,
  DEATH_PENALTY: 200,
  ARMOR_COST: 250,
  TDM_WIN_TARGET: 30,
} as const;

export interface RoomSummary {
  roomId: string;
  mapId: MapId;
  gameMode: GameMode;
  botCount: number;
  ctCount: number;
  tCount: number;
  squadCounts?: [number, number, number, number];
  count: number;
  max: number;
}

export interface LobbyStats {
  total: number;
  list: RoomSummary[];
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerTeam: 'CT' | 'T' | 'BOT';
  killerSquad?: SquadId;
  victimName: string;
  victimTeam: 'CT' | 'T' | 'BOT';
  victimSquad?: SquadId;
  weapon: string;
  isHead: boolean;
  timestamp: number;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team: 'CT' | 'T' | 'BOT';
  squadId?: SquadId;
  isSelf: boolean;
  isBot: boolean;
  alive: boolean;
  score: number;
  pendingScore?: number;
  kills: number;
  deaths: number;
  headshots: number;
}

export interface RadarBlip {
  id: string;
  x: number;
  z: number;
  kind: 'enemy' | 'ally' | 'smoke' | 'fire' | 'portal' | 'jumppad' | 'loot' | 'extract' | 'nuke';
  tier?: LootTier;
}

export interface RadarBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isTall?: boolean;
  destructibleId?: string;
}

export interface DamagePopup {
  id: number;
  x: number; // viewport % (0..100)
  y: number; // viewport % (0..100)
  amount: number;
  armorAbsorbed?: number;
  isHead: boolean;
  isKill: boolean;
  alpha: number; // 0..1
}

export interface HudSnapshot {
  hp: number;
  armor: number;
  hasHelmet: boolean;
  score: number;
  killStreak: number;
  streakBanner: string | null;
  alive: boolean;
  respawnSeconds: number;
  activeSlot: WeaponSlot;
  primaryWeapon: WeaponKey | null;
  secondaryWeapon: WeaponKey;
  activeWeaponKey: WeaponKey | null;
  activeGrenade: GrenadeType;
  grenades: Record<GrenadeType, number>;
  grenadeCharging: 'none' | 'high' | 'low';
  ammo: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  scopeLevel: 0 | 1 | 2;
  flashBlind: number;
  portalFlash: number;
  burning: boolean;
  buyMenuOpen: boolean;
  buyMessage: string | null;
  fps: number;
  resolutionLabel: string;
  quality: QualityPreset;
  mapId: MapId;
  gameMode: GameMode;
  playerTeam: TeamId;
  playerSquad: SquadId;
  ctScore: number;
  tScore: number;
  teamWinner: TeamId | null;
  pingMs: number;
  roomId: string;
  roomPlayerCount: number;
  connected: boolean;
  pointerLocked: boolean;
  playMode: 'lobby' | 'playing';
  dragLookFallback: boolean;
  crosshairSpreadPx: number;
  hitmarker: 'none' | 'body' | 'head' | 'kill';
  damagePopups: DamagePopup[];
  damageFlash: number;
  botCount: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  radarBlips: RadarBlip[];
  radarWalls: RadarBox[];
  scoreboard: ScoreboardRow[];
  killFeed: KillFeedEntry[];
  lobbyStats: LobbyStats;
  serverError: string | null;
  webglError: string | null;
  isFirefox: boolean;
  crouchBinding: CrouchBinding;
  crouching: boolean;
  keyBindings: KeyBindings;
  sniperInstability: number;
  scopeSwayX: number;
  scopeSwayY: number;
  breathHolding: boolean;
  breathRemaining: number;
  breathMax: number;
  breathExhausted: boolean;
  globalBroadcast: { text: string; tone: 'nuke' | 'claimed' | 'extract' } | null;
  nukeDropStatus: { zoneName: string; claimedBy: string | null } | null;
  // Extraction ("搜/打/撤") state
  raidTimeLeft: number;
  stormRadius: number;
  inStorm: boolean;
  backpackItems: LootItem[];
  backpackValue: number;
  pendingScore: number;
  stashTotal: number;
  nearbyLootLabel: string | null;
  nearbyLootTier: LootTier | null;
  extractProgress: number; // 0..1
  extractZoneName: string | null;
  extractionSummary: ExtractionSummary | null;
  raidEndedCountdown: number; // 3..1 during end-of-raid leaderboard display, else 0
  raidFinalBoard: ScoreboardRow[];
  isTouchDevice: boolean;
  touchMode: TouchControlMode;
  touchControlsActive: boolean;
}
