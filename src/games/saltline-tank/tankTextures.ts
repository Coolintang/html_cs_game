import * as THREE from 'three';

export interface TankTextureBundle {
  playerCamoMap: THREE.CanvasTexture;
  enemyCamoMap: THREE.CanvasTexture;
  bossCamoMap: THREE.CanvasTexture;
  armorBumpMap: THREE.CanvasTexture;
  trackMap: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  stoneWallMap: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededNoise(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates weathered digital-splinter MBT camouflage armor texture with weld seams,
 * panel bolts, anti-slip grit, subtle scratches, and tactical hull numbering.
 */
function createTankCamoTexture(
  palette: [string, string, string, string],
  markingText: string,
  seed: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Base military armor coat
  ctx.fillStyle = palette[0];
  ctx.fillRect(0, 0, size, size);

  // Layered splinter/digital camouflage patches (PLA Type 99A / NATO inspired)
  const block = 16;
  for (let pass = 1; pass <= 3; pass++) {
    ctx.fillStyle = palette[pass];
    for (let i = 0; i < 42; i++) {
      const gx = Math.floor(seededNoise(i, pass * 3, seed) * (size / block)) * block;
      const gy = Math.floor(seededNoise(pass * 7, i, seed + 11) * (size / block)) * block;
      const gw = (2 + Math.floor(seededNoise(i, 19, seed + pass) * 5)) * block;
      const gh = (1 + Math.floor(seededNoise(23, i, seed + pass) * 3)) * block;
      ctx.fillRect(gx, gy, gw, gh);
      // Digital step corner
      ctx.fillRect(gx + block, gy - block, gw * 0.65, block);
    }
  }

  // Welded RHA armor panel seams + rivets/bolts
  ctx.strokeStyle = 'rgba(12, 16, 14, 0.42)';
  ctx.lineWidth = 2;
  const gridSteps = [128, 256, 384];
  for (const p of gridSteps) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    // Subtle specular weld edge highlight
    ctx.strokeStyle = 'rgba(235, 228, 205, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, p + 2);
    ctx.lineTo(size, p + 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(12, 16, 14, 0.42)';
    ctx.lineWidth = 2;
  }

  // Recessed hex bolt clusters along panel edges
  ctx.fillStyle = 'rgba(18, 22, 20, 0.55)';
  for (let y = 16; y < size; y += 128) {
    for (let x = 24; x < size; x += 32) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fine anti-slip stipple grit + battlefield wear scratches
  for (let i = 0; i < 4200; i++) {
    const x = seededNoise(i, 1, seed + 5) * size;
    const y = seededNoise(i, 2, seed + 9) * size;
    const bright = seededNoise(i, 3, seed) > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,248,224,0.055)' : 'rgba(10,12,10,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Metallic edge scratches
  ctx.strokeStyle = 'rgba(198, 202, 196, 0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 36; i++) {
    const x = seededNoise(i, 41, seed) * size;
    const y = seededNoise(i, 43, seed) * size;
    const len = 8 + seededNoise(i, 47, seed) * 26;
    const ang = seededNoise(i, 53, seed) * Math.PI;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Dust grime gradient near bottom skirt edge
  const dustGrad = ctx.createLinearGradient(0, size * 0.72, 0, size);
  dustGrad.addColorStop(0, 'rgba(116, 98, 72, 0)');
  dustGrad.addColorStop(1, 'rgba(98, 82, 58, 0.34)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  // Subtle tactical stencil marking
  ctx.save();
  ctx.fillStyle = 'rgba(244, 236, 210, 0.52)';
  ctx.font = '700 22px monospace';
  ctx.fillText(markingText, 24, 52);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates linear micro-bump map simulating rolled homogeneous armor steel grain,
 * welded seam grooves, and cast-turret stippling.
 */
function createArmorBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 5500; i++) {
    const x = seededNoise(i, 2, 77) * size;
    const y = seededNoise(i, 3, 83) * size;
    const v = 112 + Math.floor(seededNoise(i, 5, 91) * 32);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Recessed weld grooves
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates repeating double-pin armored tank track texture with rubber road pads
 * and polished steel grouser links. Scrolls along V when driving!
 */
function createTrackTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1b1d1e';
  ctx.fillRect(0, 0, w, h);

  const linkH = 32;
  for (let y = 0; y < h; y += linkH) {
    // Steel track shoe plate
    ctx.fillStyle = '#34383b';
    ctx.fillRect(6, y + 3, w - 12, linkH - 7);

    // Metallic bright grouser edge
    ctx.fillStyle = '#5c6266';
    ctx.fillRect(8, y + 3, w - 16, 4);

    // Dual vulcanized black rubber pads (like Leopard 2 / Type 99A / Abrams T158)
    ctx.fillStyle = '#17191b';
    ctx.fillRect(16, y + 10, 42, linkH - 16);
    ctx.fillRect(70, y + 10, 42, linkH - 16);

    // Center guide-horn slot & connector pins
    ctx.fillStyle = '#484d50';
    ctx.fillRect(60, y + 8, 8, linkH - 14);
    ctx.fillStyle = '#202224';
    ctx.fillRect(0, y + linkH - 4, w, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 7);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates rich European/coastal steppe battlefield ground texture (subtle grass, loam, worn mud patches).
 */
function createTerrainTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5d6b47';
  ctx.fillRect(0, 0, size, size);

  const patches = ['#51603d', '#6d774e', '#74674a', '#4a5739', '#827354'];
  for (let i = 0; i < 380; i++) {
    const x = seededNoise(i, 1, 17) * size;
    const y = seededNoise(i, 2, 29) * size;
    const r = 10 + seededNoise(i, 3, 37) * 44;
    ctx.fillStyle = patches[i % patches.length];
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 6500; i++) {
    const x = seededNoise(i, 4, 41) * size;
    const y = seededNoise(i, 5, 53) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(30, 36, 22, 0.14)' : 'rgba(182, 176, 134, 0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 22);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates weathered European town stone/plaster brick wall texture for the West Urban Sector.
 */
function createStoneWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#8b8374';
  ctx.fillRect(0, 0, size, size);

  const rowH = 32;
  const colW = 64;
  for (let r = 0; r < size / rowH; r++) {
    const off = (r % 2) * (colW / 2);
    for (let c = -1; c <= size / colW; c++) {
      const shade = 124 + Math.floor(seededNoise(c + 5, r + 3, 101) * 32);
      ctx.fillStyle = `rgb(${shade}, ${shade - 8}, ${shade - 20})`;
      ctx.fillRect(c * colW + off + 2, r * rowH + 2, colW - 4, rowH - 4);
    }
  }

  // Soot and age stains
  const stain = ctx.createLinearGradient(0, 0, 0, size);
  stain.addColorStop(0, 'rgba(35, 32, 28, 0.25)');
  stain.addColorStop(0.5, 'rgba(35, 32, 28, 0)');
  stain.addColorStop(1, 'rgba(30, 28, 22, 0.42)');
  ctx.fillStyle = stain;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates cast military bunker concrete texture with formwork seams and rebar weather marks.
 */
function createConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#757978';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = seededNoise(i, 7, 131) * size;
    const y = seededNoise(i, 8, 137) * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(36, 40, 42, 0.14)' : 'rgba(205, 208, 204, 0.1)';
    ctx.fillRect(x, y, 3, 2);
  }

  ctx.strokeStyle = 'rgba(30, 34, 36, 0.35)';
  ctx.lineWidth = 2;
  for (let y = 64; y < size; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createTankTextureBundle(maxAnisotropy: number): TankTextureBundle {
  const playerCamoMap = createTankCamoTexture(
    ['#4a5943', '#394635', '#6c664a', '#282d27'],
    '99A-07',
    11,
    maxAnisotropy,
  );
  const enemyCamoMap = createTankCamoTexture(
    ['#7c6c52', '#64543e', '#4c463c', '#8f7d60'],
    'R-42',
    29,
    maxAnisotropy,
  );
  const bossCamoMap = createTankCamoTexture(
    ['#463d3a', '#66342c', '#2d2828', '#786858'],
    'CMD-01',
    53,
    maxAnisotropy,
  );
  const armorBumpMap = createArmorBumpTexture(maxAnisotropy);
  const trackMap = createTrackTexture(maxAnisotropy);
  const terrainMap = createTerrainTexture(maxAnisotropy);
  const stoneWallMap = createStoneWallTexture(maxAnisotropy);
  const concreteMap = createConcreteTexture(maxAnisotropy);

  return {
    playerCamoMap,
    enemyCamoMap,
    bossCamoMap,
    armorBumpMap,
    trackMap,
    terrainMap,
    stoneWallMap,
    concreteMap,
    dispose: () => {
      playerCamoMap.dispose();
      enemyCamoMap.dispose();
      bossCamoMap.dispose();
      armorBumpMap.dispose();
      trackMap.dispose();
      terrainMap.dispose();
      stoneWallMap.dispose();
      concreteMap.dispose();
    },
  };
}
