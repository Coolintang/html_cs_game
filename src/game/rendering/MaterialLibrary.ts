import * as THREE from 'three';

export interface PbrMapSet {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  dispose: () => void;
}

/**
 * Generates paired linear-space tangent NormalMap + Roughness/AO Map directly from
 * any procedural 2D canvas albedo texture using a fast Sobel gradient kernel.
 * Works cleanly in browsers and degrades gracefully in headless Node verification.
 */
export function buildPbrMapsFromCanvas(
  sourceCanvas: HTMLCanvasElement,
  opts: {
    normalStrength?: number;
    baseRoughness?: number;
    roughnessContrast?: number;
    aoDepth?: number;
    repeatX?: number;
    repeatY?: number;
    maxAniso?: number;
  } = {},
): PbrMapSet | null {
  if (typeof document === 'undefined') return null;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const srcW = sourceCanvas.width;
  const srcH = sourceCanvas.height;
  // Cap normal/roughness synthesis at 512px for crisp relief with instant startup time
  const w = Math.min(512, srcW);
  const h = Math.min(512, srcH);

  let pixels: Uint8ClampedArray;
  if (w === srcW && h === srcH) {
    pixels = ctx.getImageData(0, 0, w, h).data;
  } else {
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return null;
    tctx.drawImage(sourceCanvas, 0, 0, w, h);
    pixels = tctx.getImageData(0, 0, w, h).data;
  }

  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    lum[i] = (pixels[o] * 0.299 + pixels[o + 1] * 0.587 + pixels[o + 2] * 0.114) / 255;
  }

  const strength = opts.normalStrength ?? 2.4;
  const baseRough = opts.baseRoughness ?? 0.78;
  const roughContrast = opts.roughnessContrast ?? 0.28;
  const aoDepth = opts.aoDepth ?? 0.18;

  const normalData = new Uint8Array(w * h * 4);
  const roughData = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    const rowM = ym * w;
    const row0 = y * w;
    const rowP = yp * w;

    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;

      const tl = lum[rowM + xm];
      const tc = lum[rowM + x];
      const tr = lum[rowM + xp];
      const ml = lum[row0 + xm];
      const mc = lum[row0 + x];
      const mr = lum[row0 + xp];
      const bl = lum[rowP + xm];
      const bc = lum[rowP + x];
      const br = lum[rowP + xp];

      // 3x3 Sobel derivatives for smooth beveled brick/wood/panel normals
      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (row0 + x) * 4;
      normalData[idx] = Math.max(0, Math.min(255, Math.round((-dx * invLen * 0.5 + 0.5) * 255)));
      normalData[idx + 1] = Math.max(0, Math.min(255, Math.round((-dy * invLen * 0.5 + 0.5) * 255)));
      normalData[idx + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      normalData[idx + 3] = 255;

      // Darker mortar/crevices = rougher & higher occlusion; raised highlights = smoother specular catch
      const localAvg = (tl + tc + tr + ml + mr + bl + bc + br) * 0.125;
      const crevice = Math.max(0, localAvg - mc);
      const rVal = Math.max(
        0.12,
        Math.min(0.98, baseRough + (0.5 - mc) * roughContrast + crevice * aoDepth * 2.5),
      );
      const rByte = Math.round(rVal * 255);
      roughData[idx] = rByte;
      roughData[idx + 1] = rByte;
      roughData[idx + 2] = rByte;
      roughData[idx + 3] = 255;
    }
  }

  const rx = opts.repeatX ?? 1;
  const ry = opts.repeatY ?? 1;
  const aniso = opts.maxAniso ?? 4;

  const configure = (tex: THREE.DataTexture) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = aniso;
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = configure(new THREE.DataTexture(normalData, w, h, THREE.RGBAFormat));
  const roughnessMap = configure(new THREE.DataTexture(roughData, w, h, THREE.RGBAFormat));

  return {
    normalMap,
    roughnessMap,
    dispose: () => {
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/**
 * Generates an original procedural copper / oxidized brass steampunk material texture
 * with hammered patina, riveted seams, and verdigris weathering in recesses.
 */
export function createSteampunkCopperMaterial(maxAniso: number): {
  material: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
} {
  const textures: THREE.Texture[] = [];
  if (typeof document === 'undefined') {
    return {
      material: new THREE.MeshStandardMaterial({
        color: 0xc27a46,
        roughness: 0.36,
        metalness: 0.78,
      }),
      textures,
    };
  }

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Warm burnished copper base
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#c87d48');
  grad.addColorStop(0.5, '#b66938');
  grad.addColorStop(1, '#d18952');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed metal lathe lines
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255, 224, 185, 0.09)' : 'rgba(42, 22, 10, 0.08)';
    ctx.fillRect(0, y, size, 1);
  }

  // Riveted plate seams & subtle verdigris patina along edges
  ctx.strokeStyle = 'rgba(48, 28, 16, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.strokeStyle = 'rgba(72, 152, 134, 0.34)';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, size - 16, size - 16);

  // Corner brass rivets
  for (let rx = 20; rx < size; rx += 36) {
    for (const ry of [18, size - 18]) {
      ctx.fillStyle = '#4e2b16';
      ctx.beginPath();
      ctx.arc(rx + 1, ry + 1, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ebb676';
      ctx.beginPath();
      ctx.arc(rx, ry, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;
  map.colorSpace = THREE.SRGBColorSpace;
  textures.push(map);

  const pbr = buildPbrMapsFromCanvas(c, {
    normalStrength: 2.2,
    baseRoughness: 0.36,
    roughnessContrast: 0.3,
    maxAniso,
  });
  if (pbr) {
    textures.push(pbr.normalMap, pbr.roughnessMap);
  }

  const material = new THREE.MeshStandardMaterial({
    map,
    normalMap: pbr?.normalMap ?? null,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: pbr?.roughnessMap ?? null,
    roughness: 0.42,
    metalness: 0.76,
    envMapIntensity: 1.35,
  });

  return { material, textures };
}
