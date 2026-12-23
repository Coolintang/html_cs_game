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

/** Curated collider-free loot crates & extraction zones verified across all 3 maps */
export const MAP_EXTRACTION_BLUEPRINTS: Record<MapId, MapExtractionBlueprint> = {
  dust2: {
    crates: [
      { id: 'd2-sky-epic', x: 0, y: 4.2, z: 0, tier: 3, label: '天空遗物金箱 · 中桥' },
      { id: 'd2-pipe-epic', x: -28, y: 3.24, z: -18, tier: 3, label: '天空遗物金箱 · 管道端' },
      { id: 'd2-a-rare', x: -28, y: 0, z: -24, tier: 2, label: '军备铁箱 · A区遗迹' },
      { id: 'd2-b-rare', x: 28, y: 0, z: 24, tier: 2, label: '军备铁箱 · B区广场' },
      { id: 'd2-vent-w', x: -36, y: 0, z: 0, tier: 2, label: '秘道补给箱 · 西风道' },
      { id: 'd2-vent-e', x: 36, y: 0, z: 0, tier: 2, label: '秘道补给箱 · 东风道' },
      { id: 'd2-nw-c', x: -18, y: 0, z: -26, tier: 1, label: '旅人补给木箱' },
      { id: 'd2-se-c', x: 18, y: 0, z: 26, tier: 1, label: '旅人补给木箱' },
      { id: 'd2-ne-c', x: 24, y: 0, z: -22, tier: 1, label: '旅人补给木箱' },
      { id: 'd2-sw-c', x: -24, y: 0, z: 22, tier: 1, label: '旅人补给木箱' },
      { id: 'd2-mid-n', x: 0, y: 0, z: -10, tier: 1, label: '中庭补给木箱' },
      { id: 'd2-mid-s', x: 0, y: 0, z: 10, tier: 1, label: '中庭补给木箱' },
    ],
    extractionZones: [
      { id: 'ex-d2-north', name: '北谷飞艇撤离点', x: 24, y: 0, z: -36, radius: 3.4 },
      { id: 'ex-d2-south', name: '南门风车撤离点', x: -24, y: 0, z: 36, radius: 3.4 },
    ],
  },
  warehouse: {
    crates: [
      { id: 'wh-sky-epic', x: 0, y: 4.2, z: 0, tier: 3, label: '天空遗物金箱 · 中央天桥' },
      { id: 'wh-pipe-w-epic', x: -18.5, y: 3.24, z: -10, tier: 3, label: '天空遗物金箱 · 西铜管' },
      { id: 'wh-pipe-e-rare', x: 18.5, y: 3.24, z: 10, tier: 2, label: '军备铁箱 · 东铜管' },
      { id: 'wh-vent-rare', x: 0, y: 0, z: 0, tier: 2, label: '秘道补给箱 · 桥底风道' },
      { id: 'wh-a-rare', x: -28, y: 0, z: -24, tier: 2, label: '军备铁箱 · 西北码头' },
      { id: 'wh-b-rare', x: 28, y: 0, z: 24, tier: 2, label: '军备铁箱 · 东南码头' },
      { id: 'wh-sw-c', x: -26, y: 0, z: 24, tier: 1, label: '港湾补给木箱' },
      { id: 'wh-ne-c', x: 26, y: 0, z: -24, tier: 1, label: '港湾补给木箱' },
      { id: 'wh-w-c', x: -34, y: 0, z: 8, tier: 1, label: '港湾补给木箱' },
      { id: 'wh-e-c', x: 34, y: 0, z: -8, tier: 1, label: '港湾补给木箱' },
      { id: 'wh-n-c', x: -8, y: 0, z: -32, tier: 1, label: '港湾补给木箱' },
      { id: 'wh-s-c', x: 8, y: 0, z: 32, tier: 1, label: '港湾补给木箱' },
    ],
    extractionZones: [
      { id: 'ex-wh-nw', name: '北港飞艇泊位撤离点', x: -18, y: 0, z: -36, radius: 3.4 },
      { id: 'ex-wh-se', name: '南港灯塔撤离点', x: 18, y: 0, z: 36, radius: 3.4 },
    ],
  },
  mirage: {
    crates: [
      { id: 'mr-sky-epic', x: 0, y: 4.0, z: 0, tier: 3, label: '天空遗物金箱 · 空中亭台' },
      { id: 'mr-pipe-n-epic', x: 0, y: 4.02, z: -20, tier: 3, label: '天空遗物金箱 · 北水渠' },
      { id: 'mr-pipe-s-rare', x: 0, y: 4.02, z: 20, tier: 2, label: '军备铁箱 · 南水渠' },
      { id: 'mr-vent-w', x: -24, y: 0, z: 0, tier: 2, label: '秘道补给箱 · 西回廊' },
      { id: 'mr-vent-e', x: 24, y: 0, z: 0, tier: 2, label: '秘道补给箱 · 东回廊' },
      { id: 'mr-a-rare', x: -28, y: 0, z: -24, tier: 2, label: '军备铁箱 · A区庭院' },
      { id: 'mr-b-rare', x: 28, y: 0, z: 24, tier: 2, label: '军备铁箱 · B区花坛' },
      { id: 'mr-sw-c', x: -28, y: 0, z: 18, tier: 1, label: '庭院补给木箱' },
      { id: 'mr-ne-c', x: 28, y: 0, z: -18, tier: 1, label: '庭院补给木箱' },
      { id: 'mr-n-c', x: 10, y: 0, z: -22, tier: 1, label: '庭院补给木箱' },
      { id: 'mr-s-c', x: -10, y: 0, z: 22, tier: 1, label: '庭院补给木箱' },
    ],
    extractionZones: [
      { id: 'ex-mr-north', name: '北廊热气球撤离点', x: 22, y: 0, z: -36, radius: 3.4 },
      { id: 'ex-mr-south', name: '南庭飞船撤离点', x: -22, y: 0, z: 36, radius: 3.4 },
    ],
  },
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
