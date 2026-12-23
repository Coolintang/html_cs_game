export type QualityPreset = '4k' | '1080p' | 'native';

export type WeaponId = 1 | 2 | 3;

export type WeaponKind = 'rifle' | 'pistol' | 'knife';

export interface WeaponSpec {
  id: WeaponId;
  shortName: string;
  name: string;
  subtitle: string;
  kind: WeaponKind;
  damage: number;
  headshotDamage: number;
  fireRateMs: number;
  magSize: number;
  maxReserve: number;
  baseSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  auto: boolean;
  range: number;
  reloadMs: number;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  1: {
    id: 1,
    shortName: 'AK-47',
    name: 'AK-47',
    subtitle: '7.62mm Assault Rifle',
    kind: 'rifle',
    damage: 34,
    headshotDamage: 105,
    fireRateMs: 102,
    magSize: 30,
    maxReserve: 90,
    baseSpread: 0.006,
    recoilPitch: 0.028,
    recoilYaw: 0.008,
    auto: true,
    range: 165,
    reloadMs: 1450,
  },
  2: {
    id: 2,
    shortName: 'Desert Eagle',
    name: 'Desert Eagle',
    subtitle: '.50 AE Heavy Pistol',
    kind: 'pistol',
    damage: 54,
    headshotDamage: 122,
    fireRateMs: 260,
    magSize: 7,
    maxReserve: 35,
    baseSpread: 0.0035,
    recoilPitch: 0.058,
    recoilYaw: 0.012,
    auto: false,
    range: 140,
    reloadMs: 1250,
  },
  3: {
    id: 3,
    shortName: 'M9 Bayonet',
    name: 'M9 Bayonet',
    subtitle: 'Tactical Combat Blade',
    kind: 'knife',
    damage: 55,
    headshotDamage: 100,
    fireRateMs: 380,
    magSize: 0,
    maxReserve: 0,
    baseSpread: 0,
    recoilPitch: 0,
    recoilYaw: 0,
    auto: false,
    range: 3.1,
    reloadMs: 0,
  },
};

export interface RoomSummary {
  roomId: string;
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
  victimName: string;
  victimTeam: 'CT' | 'T' | 'BOT';
  weapon: string;
  isHead: boolean;
  timestamp: number;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team: 'CT' | 'T' | 'BOT';
  isSelf: boolean;
  isBot: boolean;
  alive: boolean;
  kills: number;
  deaths: number;
  headshots: number;
}

export interface HudSnapshot {
  hp: number;
  armor: number;
  alive: boolean;
  respawnSeconds: number;
  weaponId: WeaponId;
  ammo: number;
  reserve: number;
  reloading: boolean;
  fps: number;
  resolutionLabel: string;
  quality: QualityPreset;
  pingMs: number;
  roomId: string;
  roomPlayerCount: number;
  connected: boolean;
  pointerLocked: boolean;
  playMode: 'lobby' | 'playing';
  dragLookFallback: boolean;
  crosshairSpreadPx: number;
  hitmarker: 'none' | 'body' | 'head';
  damageFlash: number;
  botCount: number;
  scoreboard: ScoreboardRow[];
  killFeed: KillFeedEntry[];
  lobbyStats: LobbyStats;
  serverError: string | null;
  webglError: string | null;
}
