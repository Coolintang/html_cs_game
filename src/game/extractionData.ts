// SKYPORT08
import {field} from './SkyportMaps.mjs';
import type { ExtractionZoneDef, LootCrateState, LootItem, LootTier, MapId } from './types';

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

/** Roll stylized Miyazaki-themed loot items + tactical gear based on crate tier */
export function rollLootReward(tier: LootTier): LootItem[] {
  const mkId = () => `lt-${Date.now()}-${lootItemSeq++}`;
  const items: LootItem[] = [];

  if (tier === 3) {
    const relics = [
      { name: '拉普达飞行石碎片', value: 1200 },
      { name: '天空之城怀表', value: 980 },
      { name: '风之谷琥珀核心', value: 900 },
      { name: '翡翠古风罗盘', value: 850 },
    ];
    const r = relics[Math.floor(Math.random() * relics.length)];
    items.push({ id: mkId(), name: r.name, value: r.value, tier: 3, kind: 'relic' });

    const topGuns = ['awp', 'ak47', 'negev', 'm4a1s'] as const;
    const gun = topGuns[Math.floor(Math.random() * topGuns.length)];
    items.push({
      id: mkId(),
      name: gun === 'awp' ? 'AWP 狙击步枪' : gun === 'ak47' ? 'AK-47 步枪' : gun === 'negev' ? 'Negev 机枪' : 'M4A1-S 步枪',
      value: 300,
      tier: 3,
      kind: 'weapon',
      weaponKey: gun,
    });
    items.push({ id: mkId(), name: '满级工坊护甲', value: 150, tier: 2, kind: 'armor' });
  } else if (tier === 2) {
    const relics = [
      { name: '红铜航海六分仪', value: 520 },
      { name: '银制风车徽章', value: 460 },
      { name: '秘银怀旧望远镜', value: 420 },
    ];
    const r = relics[Math.floor(Math.random() * relics.length)];
    items.push({ id: mkId(), name: r.name, value: r.value, tier: 2, kind: 'relic' });

    const midGuns = ['m4a1s', 'ak47', 'p90', 'deagle'] as const;
    const gun = midGuns[Math.floor(Math.random() * midGuns.length)];
    items.push({
      id: mkId(),
      name: gun === 'p90' ? 'P90 冲锋枪' : gun === 'deagle' ? '沙鹰手枪' : gun === 'ak47' ? 'AK-47 步枪' : 'M4A1-S 步枪',
      value: 200,
      tier: 2,
      kind: 'weapon',
      weaponKey: gun,
    });
    if (Math.random() > 0.35) {
      items.push({ id: mkId(), name: '战术急救草药包', value: 100, tier: 1, kind: 'medkit' });
    } else {
      items.push({ id: mkId(), name: '便携护甲片', value: 120, tier: 1, kind: 'armor' });
    }
  } else {
    const relics = [
      { name: '旧工坊黄铜齿轮', value: 240 },
      { name: '风车村金币袋', value: 220 },
      { name: '手绘航空地图', value: 190 },
      { name: '琥珀玻璃瓶', value: 170 },
    ];
    const r = relics[Math.floor(Math.random() * relics.length)];
    items.push({ id: mkId(), name: r.name, value: r.value, tier: 1, kind: 'relic' });

    const roll = Math.random();
    if (roll < 0.42) {
      const lightGuns = ['mp9', 'nova', 'glock'] as const;
      const gun = lightGuns[Math.floor(Math.random() * lightGuns.length)];
      items.push({
        id: mkId(),
        name: gun === 'mp9' ? 'MP9 冲锋枪' : gun === 'nova' ? 'Nova 霰弹枪' : 'Glock-18 手枪',
        value: 120,
        tier: 1,
        kind: 'weapon',
        weaponKey: gun,
      });
    } else if (roll < 0.72) {
      items.push({ id: mkId(), name: '战术急救草药包', value: 90, tier: 1, kind: 'medkit' });
    } else {
      items.push({ id: mkId(), name: '烟雾/闪光补给', value: 100, tier: 1, kind: 'grenade' });
    }
  }

  return items;
}
