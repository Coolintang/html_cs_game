import type {
  ContributionStats,
  MechaModuleId,
  StarlightUnitId,
} from './starlightProtocol';

export interface CosmeticItem {
  id: string;
  category: 'chassis_skin' | 'thruster_fx' | 'weapon_fx' | 'transform_fx' | 'title';
  name: string;
  unlockLevel: number;
  accentHex: string;
}

export interface StarlightPlayerProfile {
  callsign: string;
  xp: number;
  level: number;
  matchesPlayed: number;
  wins: number;
  losses: number;
  unitUsage: Record<StarlightUnitId, number>;
  totalEscorts: number;
  totalInterceptions: number;
  totalCaptures: number;
  totalRepairs: number;
  totalEnergyDelivered: number;
  totalMissionsCompleted: number;
  bestMatchScore: number;
  unlockedUnits: StarlightUnitId[];
  unlockedCosmetics: string[];
  equippedModule: MechaModuleId;
  equippedTitle: string;
  equippedSkin: string;
  equippedThruster: string;
  equippedWeaponFx: string;
}

export interface MatchRewardSummary {
  xpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  newlyUnlocked: string[];
}

export interface StarlightProfileStore {
  load(callsign: string): StarlightPlayerProfile;
  save(profile: StarlightPlayerProfile): void;
}

export const STARLIGHT_COSMETICS: CosmeticItem[] = [
  { id: 'skin_standard', category: 'chassis_skin', name: '星联标准灰蓝涂装', unlockLevel: 1, accentHex: '#38bdf8' },
  { id: 'skin_orbital_gold', category: 'chassis_skin', name: '轨道金翼纪念涂装', unlockLevel: 3, accentHex: '#f59e0b' },
  { id: 'skin_nebula_obsidian', category: 'chassis_skin', name: '深空黑曜星云涂装', unlockLevel: 6, accentHex: '#a855f7' },
  { id: 'thruster_ion', category: 'thruster_fx', name: '电离青焰推进尾流', unlockLevel: 1, accentHex: '#22d3ee' },
  { id: 'thruster_plasma', category: 'thruster_fx', name: '超新星紫炎尾流', unlockLevel: 4, accentHex: '#c084fc' },
  { id: 'weapon_standard', category: 'weapon_fx', name: '标准光子束流', unlockLevel: 1, accentHex: '#67e8f9' },
  { id: 'weapon_crimson_arc', category: 'weapon_fx', name: '赤星电弧光束', unlockLevel: 5, accentHex: '#fb7185' },
  { id: 'transform_snap', category: 'transform_fx', name: '量子折叠变形特效', unlockLevel: 2, accentHex: '#34d399' },
  { id: 'title_cadet', category: 'title', name: '轨道新锐', unlockLevel: 1, accentHex: '#94a3b8' },
  { id: 'title_convoy_shield', category: 'title', name: '星航护卫长', unlockLevel: 2, accentHex: '#38bdf8' },
  { id: 'title_raider', category: 'title', name: '深空猎袭者', unlockLevel: 4, accentHex: '#fb7185' },
  { id: 'title_admiral', category: 'title', name: '星穹指挥官', unlockLevel: 7, accentHex: '#fbbf24' },
];

export const UNIT_UNLOCK_LEVELS: Record<StarlightUnitId, number> = {
  'aegis-mk1': 1,
  'exoskeleton-ex09': 1,
  'zephyr-rx07': 1,
  'valkyrie-vx42': 2,
  'titan-tn99': 3,
  'solaris-omega': 5,
};

export function xpForLevel(level: number): number {
  const lv = Math.max(1, Math.floor(level));
  return Math.round(250 * (lv - 1) + 90 * (lv - 1) * (lv - 1));
}

export function levelFromXp(xp: number): number {
  let lv = 1;
  while (lv < 30 && xp >= xpForLevel(lv + 1)) {
    lv += 1;
  }
  return lv;
}

export function createDefaultProfile(callsign: string): StarlightPlayerProfile {
  return {
    callsign: callsign.trim().slice(0, 16) || '星穹指挥官',
    xp: 0,
    level: 1,
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    unitUsage: {
      'aegis-mk1': 0,
      'exoskeleton-ex09': 0,
      'zephyr-rx07': 0,
      'valkyrie-vx42': 0,
      'titan-tn99': 0,
      'solaris-omega': 0,
    },
    totalEscorts: 0,
    totalInterceptions: 0,
    totalCaptures: 0,
    totalRepairs: 0,
    totalEnergyDelivered: 0,
    totalMissionsCompleted: 0,
    bestMatchScore: 0,
    unlockedUnits: ['aegis-mk1', 'exoskeleton-ex09', 'zephyr-rx07'],
    unlockedCosmetics: ['skin_standard', 'thruster_ion', 'weapon_standard', 'title_cadet'],
    equippedModule: 'thermal_sink',
    equippedTitle: 'title_cadet',
    equippedSkin: 'skin_standard',
    equippedThruster: 'thruster_ion',
    equippedWeaponFx: 'weapon_standard',
  };
}

export function recordMatchIntoProfile(
  profile: StarlightPlayerProfile,
  params: {
    won: boolean;
    draw?: boolean;
    unitId: StarlightUnitId;
    matchScore: number;
    stats: ContributionStats;
  },
): { profile: StarlightPlayerProfile; reward: MatchRewardSummary } {
  const prevLevel = profile.level;
  const xpEarned = Math.round(
    (params.won ? 180 : 100) +
      params.stats.captures * 35 +
      params.stats.escortSec * 1.6 +
      params.stats.interceptions * 55 +
      params.stats.cratesRecovered * 40 +
      params.stats.repairs * 0.15 +
      params.stats.kills * 20 +
      params.stats.missionsCompleted * 45,
  );
  const nextXp = profile.xp + xpEarned;
  const nextLevel = levelFromXp(nextXp);

  const newlyUnlocked: string[] = [];
  const unlockedUnits = new Set<StarlightUnitId>(profile.unlockedUnits);
  (Object.keys(UNIT_UNLOCK_LEVELS) as StarlightUnitId[]).forEach((uid) => {
    if (nextLevel >= UNIT_UNLOCK_LEVELS[uid] && !unlockedUnits.has(uid)) {
      unlockedUnits.add(uid);
      newlyUnlocked.push(`机甲 ${uid}`);
    }
  });

  const unlockedCosmetics = new Set<string>(profile.unlockedCosmetics);
  for (const item of STARLIGHT_COSMETICS) {
    if (nextLevel >= item.unlockLevel && !unlockedCosmetics.has(item.id)) {
      unlockedCosmetics.add(item.id);
      newlyUnlocked.push(item.name);
    }
  }

  const nextProfile: StarlightPlayerProfile = {
    ...profile,
    xp: nextXp,
    level: nextLevel,
    matchesPlayed: profile.matchesPlayed + 1,
    wins: profile.wins + (params.won ? 1 : 0),
    losses: profile.losses + (params.won || params.draw ? 0 : 1),
    unitUsage: {
      ...profile.unitUsage,
      [params.unitId]: (profile.unitUsage[params.unitId] ?? 0) + 1,
    },
    totalEscorts: profile.totalEscorts + (params.stats.escortSec >= 8 ? 1 : 0),
    totalInterceptions: profile.totalInterceptions + params.stats.interceptions,
    totalCaptures: profile.totalCaptures + params.stats.captures,
    totalRepairs: profile.totalRepairs + Math.round(params.stats.repairs),
    totalEnergyDelivered: profile.totalEnergyDelivered + Math.round(params.stats.energyDelivered),
    totalMissionsCompleted: profile.totalMissionsCompleted + params.stats.missionsCompleted,
    bestMatchScore: Math.max(profile.bestMatchScore, Math.round(params.matchScore)),
    unlockedUnits: Array.from(unlockedUnits),
    unlockedCosmetics: Array.from(unlockedCosmetics),
  };

  return {
    profile: nextProfile,
    reward: {
      xpEarned,
      leveledUp: nextLevel > prevLevel,
      newLevel: nextLevel,
      newlyUnlocked,
    },
  };
}

const STORAGE_KEY = 'saltline_starlight_profile_v2';

export class LocalStarlightProfileStore implements StarlightProfileStore {
  load(callsign: string): StarlightPlayerProfile {
    const fallback = createDefaultProfile(callsign);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<StarlightPlayerProfile>;
      return {
        ...fallback,
        ...parsed,
        callsign: callsign.trim().slice(0, 16) || parsed.callsign || fallback.callsign,
        unitUsage: { ...fallback.unitUsage, ...(parsed.unitUsage ?? {}) },
      };
    } catch {
      return fallback;
    }
  }

  save(profile: StarlightPlayerProfile): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore storage quota errors
    }
  }
}
