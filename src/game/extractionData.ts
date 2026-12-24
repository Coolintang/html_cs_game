// SKYPORT08
import {field} from './SkyportMaps.mjs';
import type { ExtractionZoneDef, GrenadeType, LootCrateState, LootItem, LootTier, MapId } from './types';

export interface MapExtractionBlueprint {
  crates: Array<{ id: string; x: number; y: number; z: number; tier: LootTier; label: string }>;
  extractionZones: ExtractionZoneDef[];
}

export const EXTRACTION_CONFIG = {
  RAID_DURATION_SEC: 240,
  STORM_START_DELAY_SEC: 45,
  STORM_MAX_RADIUS: 62,
  STORM_MIN_RADIUS: 15,
  STORM_DPS: 6,
  EXTRACT_HOLD_SEC: 5.0,
  INTERACT_RADIUS: 3.1,
  STASH_STORAGE_KEY: 'csweb_extraction_stash_v1',
} as const;

export const MAP_EXTRACTION_BLUEPRINTS: Record<MapId, MapExtractionBlueprint> = {
  dust2:field('dust2').extraction, warehouse:field('warehouse').extraction, mirage:field('mirage').extraction
};

export function createInitialLootStates(mapId: MapId): LootCrateState[] {
  const bp = MAP_EXTRACTION_BLUEPRINTS[mapId] ?? MAP_EXTRACTION_BLUEPRINTS.dust2;
  return bp.crates.map((c) => ({
    ...c,
    opened: false,
  }));
}

let lootItemSeq = 1;

const GRENADE_LABELS: Record<GrenadeType, string> = {
  frag: '破片手雷',
  smoke: '烟雾弹',
  flash: '闪光弹',
  molotov: '燃烧弹',
};

/**
 * Roll practical tactical loot items based on crate tier:
 * ONLY Score points (积分), Weapons (枪支), Throwables (投掷物), and Armor (护甲).
 */
export function rollLootReward(tier: LootTier): LootItem[] {
  const mkId = () => `lt-${Date.now()}-${lootItemSeq++}`;
  const items: LootItem[] = [];

  if (tier === 3) {
    // High-value tactical score cache
    const scoreVal = 850 + Math.floor(Math.random() * 8) * 50;
    items.push({
      id: mkId(),
      name: `高额战备积分 +${scoreVal}`,
      value: scoreVal,
      tier: 3,
      kind: 'score',
    });

    // Top-tier weapon
    const topGuns = ['awp', 'ak47', 'negev', 'm4a1s'] as const;
    const gun = topGuns[Math.floor(Math.random() * topGuns.length)];
    items.push({
      id: mkId(),
      name:
        gun === 'awp'
          ? 'AWP 狙击步枪'
          : gun === 'ak47'
            ? 'AK-47 突击步枪'
            : gun === 'negev'
              ? 'Negev 轻机枪'
              : 'M4A1-S 消音步枪',
      value: 350,
      tier: 3,
      kind: 'weapon',
      weaponKey: gun,
    });

    // Full armor + helmet
    items.push({
      id: mkId(),
      name: '满级重甲 + 防弹头盔',
      value: 220,
      tier: 3,
      kind: 'armor',
      armorAmount: 100,
      grantsHelmet: true,
    });

    // Bonus offensive grenade
    const gType: GrenadeType = Math.random() < 0.65 ? 'frag' : 'molotov';
    items.push({
      id: mkId(),
      name: `${GRENADE_LABELS[gType]} ×1`,
      value: 160,
      tier: 2,
      kind: 'grenade',
      grenadeType: gType,
    });
  } else if (tier === 2) {
    // Medium tactical score cache
    const scoreVal = 400 + Math.floor(Math.random() * 6) * 35;
    items.push({
      id: mkId(),
      name: `战区悬赏积分 +${scoreVal}`,
      value: scoreVal,
      tier: 2,
      kind: 'score',
    });

    // Mid-tier weapon
    const midGuns = ['m4a1s', 'ak47', 'p90', 'deagle'] as const;
    const gun = midGuns[Math.floor(Math.random() * midGuns.length)];
    items.push({
      id: mkId(),
      name:
        gun === 'p90'
          ? 'P90 冲锋枪'
          : gun === 'deagle'
            ? 'Desert Eagle 沙鹰'
            : gun === 'ak47'
              ? 'AK-47 突击步枪'
              : 'M4A1-S 消音步枪',
      value: 240,
      tier: 2,
      kind: 'weapon',
      weaponKey: gun,
    });

    // Either armor or grenade
    if (Math.random() < 0.55) {
      items.push({
        id: mkId(),
        name: '战术防弹衣 (+75甲)',
        value: 160,
        tier: 2,
        kind: 'armor',
        armorAmount: 75,
        grantsHelmet: true,
      });
    } else {
      const pool: GrenadeType[] = ['frag', 'molotov', 'flash', 'smoke'];
      const gType = pool[Math.floor(Math.random() * pool.length)];
      items.push({
        id: mkId(),
        name: `${GRENADE_LABELS[gType]} ×1`,
        value: 140,
        tier: 2,
        kind: 'grenade',
        grenadeType: gType,
      });
    }
  } else {
    // Tier 1 score pouch
    const scoreVal = 160 + Math.floor(Math.random() * 5) * 25;
    items.push({
      id: mkId(),
      name: `补给积分卡 +${scoreVal}`,
      value: scoreVal,
      tier: 1,
      kind: 'score',
    });

    const roll = Math.random();
    if (roll < 0.42) {
      const lightGuns = ['mp9', 'nova', 'glock'] as const;
      const gun = lightGuns[Math.floor(Math.random() * lightGuns.length)];
      items.push({
        id: mkId(),
        name: gun === 'mp9' ? 'MP9 冲锋枪' : gun === 'nova' ? 'Nova 霰弹枪' : 'Glock-18 手枪',
        value: 140,
        tier: 1,
        kind: 'weapon',
        weaponKey: gun,
      });
    } else if (roll < 0.72) {
      items.push({
        id: mkId(),
        name: '轻型防弹插板 (+45甲)',
        value: 110,
        tier: 1,
        kind: 'armor',
        armorAmount: 45,
        grantsHelmet: false,
      });
    } else {
      const pool: GrenadeType[] = ['frag', 'smoke', 'flash', 'molotov'];
      const gType = pool[Math.floor(Math.random() * pool.length)];
      items.push({
        id: mkId(),
        name: `${GRENADE_LABELS[gType]} ×1`,
        value: 110,
        tier: 1,
        kind: 'grenade',
        grenadeType: gType,
      });
    }
  }

  return items;
}
