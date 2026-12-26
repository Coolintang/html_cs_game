import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { field } from '../src/game/SkyportMaps.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const outPath = path.resolve(__dirname, '../rust-server/src/maps_data.json');

const mapIds = ['dust2', 'warehouse', 'mirage', 'berth4'];
const exported = {};

for (const id of mapIds) {
  const m = field(id);
  exported[id] = {
    halfX: m.halfX,
    halfZ: m.halfZ,
    limitX: m.limitX,
    limitZ: m.limitZ,
    storm: m.storm,
    zones: m.zones,
    sites: m.sites,
    goals: m.goals,
    exits: m.exits,
    blocks: m.blocks.map(([x, z, w, d, h]) => [x, z, w, d, h]),
    spawns: m.spawns,
    crates: m.extraction.crates,
  };
}

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(exported, null, 2) + '\n', 'utf8');
console.log(`Exported ${mapIds.length} maps -> ${outPath}`);
