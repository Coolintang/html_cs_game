import * as T from 'three';

// One linear tile shared by the hangar, fleet and shipyards. Recesses,
// fasteners, abrasion and access markings filter down with the mip chain.
function millPlates() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 815;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = (seed >>> 24) / 255;
      const row = y < 146 ? 0 : 1;
      const u = (x + row * 74) % size,
        v = y - row * 146;
      const width = 158 - Math.max(0, 19 - v);
      const gap = Math.min(Math.abs(u - width), u, v, (row ? 110 : 146) - v);
      let level = (u < width ? 207 : 179) + (grain - 0.5) * 31 + 6 * Math.sin(y * 3);
      if (gap < 4) level = [35, 70, 247, 228][gap];
      const bolt = Math.hypot(Math.abs(u - width) - 11, v - 30);
      if (bolt < 4) level = bolt < 2.8 ? 40 : 248;
      if (u > 171 && u < 219 && v > 15 && v < 29) level = v % 4 === 0 ? 202 : 75;
      if (u > 12 && u < 47 && v > 81 && v < 91 && (u + v) % 10 < 5) level = 62;
      const offset = (y * size + x) * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = level;
      data[offset + 3] = 255;
    }
  }
  const texture = new T.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
export const plateMap = millPlates();

// Project in each rigid part's own frame, before animation. A skewed
// projection wraps around rounded armour without introducing UV splits.
export function plateUV(geometry: T.BufferGeometry, pitch: number) {
  const p = geometry.attributes.position;
  const uv = new T.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, 0.37 + (p.getX(i) + 0.73 * p.getZ(i)) / pitch, 0.41 + (p.getY(i) - 0.46 * p.getZ(i)) / pitch);
  }
  geometry.setAttribute('uv', uv);
}
