// SKYPORT08
import {field} from './SkyportMaps.mjs';
import * as THREE from 'three';
import type { MapId } from './types';
import { getPaint, type PaintId } from './paintedArt';

export interface ArenaMaterials {
  toonGradient: THREE.DataTexture;
  inkOutlineMat: THREE.MeshBasicMaterial;
  edgeLineMat: THREE.LineBasicMaterial;
  sandGround: THREE.MeshStandardMaterial;
  desertOuter: THREE.MeshStandardMaterial;
  asphaltGround: THREE.MeshStandardMaterial;
  mirageGround: THREE.MeshStandardMaterial;
  sandstoneWall: THREE.MeshStandardMaterial;
  sandstoneTrim: THREE.MeshStandardMaterial;
  mirageWall: THREE.MeshStandardMaterial;
  warehouseWall: THREE.MeshStandardMaterial;
  concreteBarrier: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  crateTrim: THREE.MeshStandardMaterial;
  containerBlue: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  mesaRock: THREE.MeshStandardMaterial;
  foliageLight: THREE.MeshStandardMaterial;
  foliageMid: THREE.MeshStandardMaterial;
  foliageDark: THREE.MeshStandardMaterial;
  treeTrunk: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  // Windpost pastoral architecture materials
  plasterCream: THREE.MeshStandardMaterial;
  plasterWarm: THREE.MeshStandardMaterial;
  shutterSage: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  terracottaRoof: THREE.MeshStandardMaterial;
  windmillSail: THREE.MeshStandardMaterial;
  fenceWood: THREE.MeshStandardMaterial;
  chimneyBrick: THREE.MeshStandardMaterial;
  lanternGlow: THREE.MeshStandardMaterial;
  flowerCoral: THREE.MeshStandardMaterial;
  siteADecal: THREE.MeshBasicMaterial;
  siteBDecal: THREE.MeshBasicMaterial;
  // Calibrated PBR first-person weapon & aviator hand materials
  gunMetal: THREE.MeshStandardMaterial;
  gunDarkSteel: THREE.MeshStandardMaterial;
  gunChrome: THREE.MeshStandardMaterial;
  gunWood: THREE.MeshStandardMaterial;
  gunGold: THREE.MeshStandardMaterial;
  gunGrip: THREE.MeshStandardMaterial;
  gunOlive: THREE.MeshStandardMaterial;
  gunHolo: THREE.MeshStandardMaterial;
  scopeLens: THREE.MeshStandardMaterial;
  gloveFabric: THREE.MeshStandardMaterial;
  gloveCuff: THREE.MeshStandardMaterial;
  sleeveFabric: THREE.MeshStandardMaterial;
  skinTone: THREE.MeshStandardMaterial;
  steelBridge: THREE.MeshStandardMaterial;
  pipeMetal: THREE.MeshStandardMaterial;
  ventDark: THREE.MeshStandardMaterial;
  jumpPadGlow: THREE.MeshStandardMaterial;
  portalCyan: THREE.MeshStandardMaterial;
  portalAmber: THREE.MeshStandardMaterial;
  lootCommon: THREE.MeshStandardMaterial;
  lootRare: THREE.MeshStandardMaterial;
  lootEpic: THREE.MeshStandardMaterial;
  extractGlow: THREE.MeshBasicMaterial;
  smokeCanMat: THREE.MeshStandardMaterial;
  flashCanMat: THREE.MeshStandardMaterial;
  molotovGlassMat: THREE.MeshStandardMaterial;
  molotovClothMat: THREE.MeshStandardMaterial;
  fragCanMat: THREE.MeshStandardMaterial;
  laserCoreMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function seededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function createAnimeGradientMap(): THREE.DataTexture {
  const levels = new Uint8Array([136, 178, 212, 238, 255]);
  const tex = new THREE.DataTexture(levels, levels.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Saltline sky dome. Painted studies are original; the canvas gradient is only a fallback. */
export function createAnimeSkyTexture(mapId: MapId): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.scale(0.5, 0.5);

  const skyId: PaintId = mapId === 'warehouse' ? 'skyHarbor' : mapId === 'mirage' ? 'skyDusk' : 'skySalt';
  const skyImg = getPaint(skyId);
  if (skyImg) {
    ctx.drawImage(skyImg, 0, 0, w, h);
    const painted = new THREE.CanvasTexture(c);
    painted.colorSpace = THREE.SRGBColorSpace;
    return painted;
  }

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (mapId === 'warehouse') {
    grad.addColorStop(0.0, '#0754b2');
    grad.addColorStop(0.28, '#3b9be4');
    grad.addColorStop(0.5, '#9ed7eb');
    grad.addColorStop(0.62, '#eef4e4');
    grad.addColorStop(1.0, '#629882');
  } else if (mapId === 'mirage') {
    grad.addColorStop(0.0, '#2a4d8c');
    grad.addColorStop(0.24, '#6d70ad');
    grad.addColorStop(0.45, '#ea8d6d');
    grad.addColorStop(0.56, '#ffd285');
    grad.addColorStop(0.65, '#ffefc8');
    grad.addColorStop(1.0, '#b58d64');
  } else {
    // Windpost signature sunlit summer sky (#065cc6 -> #4ca8ec -> #b3dbe8 -> #f8f2dc)
    grad.addColorStop(0.0, '#065cc6');
    grad.addColorStop(0.28, '#4ca8ec');
    grad.addColorStop(0.5, '#b3dbe8');
    grad.addColorStop(0.62, '#f9f3dc');
    grad.addColorStop(1.0, '#72ab58');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft warm sun glow
  const sunX = mapId === 'mirage' ? w * 0.72 : w * 0.25;
  const sunY = mapId === 'mirage' ? h * 0.44 : h * 0.3;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 200);
  halo.addColorStop(0, 'rgba(255, 253, 236, 0.96)');
  halo.addColorStop(0.26, 'rgba(255, 241, 196, 0.52)');
  halo.addColorStop(0.6, 'rgba(255, 236, 184, 0.16)');
  halo.addColorStop(1, 'rgba(255, 230, 180, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 200, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffef2';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 22, 0, Math.PI * 2);
  ctx.fill();

  // Towering Windpost-style cumulus clouds (3 painted gouache layers)
  const rand = seededRandom(mapId === 'dust2' ? 104 : mapId === 'mirage' ? 209 : 317);
  const deepShadow =
    mapId === 'mirage'
      ? 'rgba(164, 102, 130, 0.52)'
      : mapId === 'warehouse'
        ? 'rgba(104, 156, 196, 0.48)'
        : 'rgba(116, 172, 218, 0.52)';
  const midTint =
    mapId === 'mirage'
      ? 'rgba(248, 200, 176, 0.82)'
      : 'rgba(236, 247, 252, 0.90)';
  const creamHighlight =
    mapId === 'mirage' ? 'rgba(255, 246, 220, 0.98)' : 'rgba(255, 254, 246, 0.98)';

  for (let i = 0; i < 14; i++) {
    const cx = (i / 14) * w + (rand() - 0.5) * 48;
    const baseY = h * (0.47 + rand() * 0.08);
    const s = 0.88 + rand() * 0.96;

    ctx.fillStyle = deepShadow;
    for (let p = -3; p <= 3; p++) {
      ctx.beginPath();
      ctx.arc(
        cx + p * 22 * s,
        baseY + 8 * s - Math.max(0, 2 - Math.abs(p)) * 10 * s,
        (22 + (3 - Math.abs(p)) * 7) * s,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    ctx.fillStyle = midTint;
    for (let p = -2; p <= 2; p++) {
      const tower = Math.abs(p) === 0 ? 36 : Math.abs(p) === 1 ? 22 : 7;
      ctx.beginPath();
      ctx.arc(cx + p * 23 * s, baseY - tower * s, (22 + (2 - Math.abs(p)) * 10) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = creamHighlight;
    for (let p = -2; p <= 2; p++) {
      const tower = Math.abs(p) === 0 ? 44 : Math.abs(p) === 1 ? 28 : 11;
      ctx.beginPath();
      ctx.arc(
        cx + p * 21 * s - 4 * s,
        baseY - tower * s,
        (18 + (2 - Math.abs(p)) * 9) * s,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  // Layered distant emerald mountains
  const ridgeColors =
    mapId === 'mirage'
      ? ['rgba(176, 120, 128, 0.36)', 'rgba(136, 94, 102, 0.52)']
      : mapId === 'warehouse'
        ? ['rgba(94, 158, 168, 0.36)', 'rgba(66, 124, 126, 0.52)']
        : ['rgba(96, 166, 132, 0.38)', 'rgba(72, 134, 96, 0.56)'];

  ridgeColors.forEach((col, layer) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.7);
    for (let x = 0; x <= w; x += 24) {
      const ridge =
        Math.sin(x * (0.014 + layer * 0.005) + layer * 1.8) * (20 - layer * 5) +
        Math.cos(x * (0.032 + layer * 0.009)) * 9;
      ctx.lineTo(x, h * (0.55 + layer * 0.03) - ridge);
    }
    ctx.lineTo(w, h * 0.72);
    ctx.closePath();
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Windpost-style single-surface painted ground atlas (1024x1024 covering the 88x88 playable arena):
 * Bakes dappled meadow grass, sunlit ochre village avenues, feathered sandy kerbs, wagon tracks,
 * site plazas, and warm flagstone detail directly into the floor for rich visual depth!
 */
export function createWindpostGroundAtlas(mapId: MapId, maxAniso: number): THREE.CanvasTexture {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const g = c.getContext('2d')!;
  const rand = seededRandom(mapId === 'dust2' ? 79121 : mapId === 'mirage' ? 44201 : 88317);

  // Canvas 使用标准化坐标，按真实地图反算路线。
  const layout08=field(mapId);
  const routes08: number[][] = layout08.roads.concat(layout08.sites.map(([x,z]:number[])=>[x,z,10,10])).map(([x,z,w,d]:number[])=>[x*44/layout08.halfX,z*44/layout08.halfZ,w*44/layout08.halfX,d*44/layout08.halfZ]);
  g.save();
  g.scale(N / 88, N / 88);
  g.translate(44, 44);

  const oval = (x: number, z: number, rx: number, rz: number, col: string, rot = 0) => {
    g.beginPath();
    g.ellipse(x, z, rx, rz, rot, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
  };

  if (mapId === 'warehouse') {
    // 5-district harbor quay paving: Cold-Chain Navy-Frost (W), Shipyard Rust (E), Fuel Depot Slate (N), Timber Wharf (S), Customs Tarmac (Center)
    g.fillStyle = '#7b929b';
    g.fillRect(-44, -44, 88, 88);
    // West Cold-Chain Maritime Dock (cool frost concrete)
    g.fillStyle = '#8faec0';
    g.fillRect(-44, -20, 32, 40);
    // East Shipyard Drydock (warm weathered ochre-rust grating)
    g.fillStyle = '#9c8372';
    g.fillRect(12, -20, 32, 40);
    // North Fuel Depot Concrete Pad (steel-slate)
    g.fillStyle = '#6c7e8c';
    g.fillRect(-44, -44, 88, 24);
    // South Customs Timber Wharf (warm planked wood)
    g.fillStyle = '#b49268';
    g.fillRect(-44, 20, 88, 24);
    // Timber plank seams on South Wharf
    g.strokeStyle = 'rgba(72,46,24,0.28)';
    g.lineWidth = 0.14;
    for (let z = 20; z <= 44; z += 1.6) {
      g.beginPath();
      g.moveTo(-44, z);
      g.lineTo(44, z);
      g.stroke();
    }
    // Subtle sunlit stone tiles across upper & side docks
    for (let x = -44; x < 44; x += 4) {
      for (let z = -44; z < 20; z += 4) {
        g.fillStyle = rand() > 0.5 ? 'rgba(255,248,224,0.08)' : 'rgba(32,54,66,0.08)';
        g.fillRect(x + 0.14, z + 0.14, 3.72, 3.72);
        g.strokeStyle = 'rgba(46,66,76,0.20)';
        g.lineWidth = 0.12;
        g.strokeRect(x, z, 4, 4);
      }
    }
    for (const [x, z, w, d] of routes08) {
      const isCenter = Math.abs(x) < 10 && Math.abs(z) < 16;
      g.fillStyle = isCenter ? '#62717d' : x < -14 ? '#c7dbe2' : x > 14 ? '#d4b596' : '#d9c89f';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle = isCenter ? '#f4c451aa' : '#9aa89e';
      g.lineWidth = isCenter ? 0.45 : 0.32;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    }
    // Central Customs Inspection Crosshair Pad
    g.strokeStyle = '#f4c451';
    g.lineWidth = 0.45;
    g.strokeRect(-7, -7, 14, 14);
    // North Fuel Depot hazard warning stripe
    g.fillStyle = 'rgba(224, 162, 54, 0.34)';
    for (let x = -38; x <= 38; x += 6) {
      g.fillRect(x, -21.5, 3, 1.2);
    }
  } else if (mapId === 'mirage') {
    // 5-district twilight garden paving: Bamboo Jade (W), Maple Cedar (E), Lotus Cerulean Marble (N), Bell Gold Plaza (S), Royal Promenade (Center)
    g.fillStyle = '#dfb882';
    g.fillRect(-44, -44, 88, 88);
    // West Jade Bamboo Garden
    g.fillStyle = '#99b886';
    g.fillRect(-44, -20, 34, 40);
    // East Crimson Maple Courtyard
    g.fillStyle = '#d89f76';
    g.fillRect(10, -20, 34, 40);
    // North Cerulean Lotus Marble Terrace
    g.fillStyle = '#a3c1ca';
    g.fillRect(-44, -44, 88, 24);
    // South Golden Bell Temple Plaza
    g.fillStyle = '#e7bd7c';
    g.fillRect(-44, 20, 88, 24);
    // Warm painterly stone dabs
    for (let i = 0; i < 1000; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.8 + rand() * 2.1,
        0.6 + rand() * 1.4,
        i % 2 ? 'rgba(255,248,224,0.14)' : 'rgba(130,90,60,0.09)',
        rand() * 3
      );
    }
    // Courtyard geometric flagstone grid
    g.strokeStyle = 'rgba(98,74,56,0.20)';
    g.lineWidth = 0.12;
    for (let x = -44; x <= 44; x += 3.5) {
      g.beginPath();
      g.moveTo(x, -44);
      g.lineTo(x, 44);
      g.stroke();
    }
    for (let z = -44; z <= 44; z += 3.5) {
      g.beginPath();
      g.moveTo(-44, z);
      g.lineTo(44, z);
      g.stroke();
    }
    for (const [x, z, w, d] of routes08) {
      g.fillStyle = z < -20 ? '#d8e9ee' : x < -12 ? '#d7e3c5' : x > 12 ? '#f0cba6' : '#f5dbb0';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle = z < -20 ? '#4d8fb288' : x < -12 ? '#4c8e6388' : '#c4634288';
      g.lineWidth = 0.45;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    }
    // Central Vermilion-Gold Royal Carpet Runner along Bridge Axis
    g.fillStyle = 'rgba(184, 53, 42, 0.45)';
    g.fillRect(-2.4, -34, 4.8, 68);
    g.strokeStyle = 'rgba(244, 196, 81, 0.72)';
    g.lineWidth = 0.28;
    g.strokeRect(-2.4, -34, 4.8, 68);
    // Fallen autumn crimson/gold maple leaves in East Courtyard
    for (let i = 0; i < 240; i++) {
      oval(12 + rand() * 30, -18 + rand() * 36, 0.22 + rand() * 0.25, 0.16 + rand() * 0.2, i % 2 ? '#d44734aa' : '#f4c451aa', rand() * 3);
    }
    // Lotus pond ripples in North Terrace
    for (const lx of [-24, 0, 24]) {
      oval(lx, -33, 5.2, 2.6, 'rgba(62, 146, 178, 0.34)');
      oval(lx, -33, 3.1, 1.5, 'rgba(131, 235, 193, 0.28)');
    }
  } else {
    // Windpost dust2: 5 unmistakable interior district grounds!
    // Base meadow
    g.fillStyle = '#97be51';
    g.fillRect(-44, -44, 88, 88);
    // West Crimson Bazaar District (warm terracotta courtyard base)
    g.fillStyle = '#d39b78';
    g.fillRect(-44, -20, 32, 40);
    // East Aegean Blue Wind-Alley District (cool limestone & sea-mist tiles)
    g.fillStyle = '#b4cfd0';
    g.fillRect(12, -20, 32, 40);
    // North Cliff Fortress District (cool rugged mountain slate)
    g.fillStyle = '#899488';
    g.fillRect(-44, -44, 88, 24);
    // South Caravan Depot District (golden sunlit sand yard)
    g.fillStyle = '#dec082';
    g.fillRect(-44, 20, 88, 24);

    // Subtle painterly texture strokes across districts
    for (let i = 0; i < 1400; i++) {
      oval(
        (rand() - 0.5) * 88,
        (rand() - 0.5) * 88,
        0.5 + rand() * 2.0,
        0.4 + rand() * 1.5,
        i % 2 ? 'rgba(255,248,220,0.14)' : 'rgba(56,78,64,0.10)',
        rand() * Math.PI
      );
    }

    // Distinct district roads
    const roads = routes08;
    for (const [x, z, w, d] of roads) {
      g.fillStyle =
        x < -14 ? '#ebbfa0' : x > 14 ? '#dceced' : z < -20 ? '#b7bfb5' : '#eed29c';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle =
        x < -14 ? '#b84a3677' : x > 14 ? '#287d8377' : z < -20 ? '#5b665c77' : '#c68a4466';
      g.lineWidth = 0.42;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
      // Subtle wagon ruts / tile runners along avenues
      g.fillStyle = 'rgba(150,104,60,0.16)';
      if (d > w) {
        g.fillRect(x - 1.45, z - d / 2, 0.32, d);
        g.fillRect(x + 1.13, z - d / 2, 0.32, d);
      } else {
        g.fillRect(x - w / 2, z - 1.35, w, 0.32);
        g.fillRect(x - w / 2, z + 1.03, w, 0.32);
      }
    }

    // Center Clockwork Plaza ornate golden compass circle
    g.beginPath();
    g.arc(0, 0, 7.6, 0, Math.PI * 2);
    g.fillStyle = '#f3ddb0';
    g.fill();
    g.strokeStyle = '#c88c38';
    g.lineWidth = 0.55;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 5.2, 0, Math.PI * 2);
    g.strokeStyle = '#287d83';
    g.lineWidth = 0.35;
    g.stroke();

    // West Bazaar patterned terracotta mosaic strips
    g.fillStyle = 'rgba(184, 53, 42, 0.24)';
    g.fillRect(-35, -16, 4.5, 32);
    // East Wind-Alley turquoise canal mosaic strip
    g.fillStyle = 'rgba(30, 118, 148, 0.26)';
    g.fillRect(29, -16, 4.5, 32);

    // Fine pebble & grass speckles
    for (let i = 0; i < 4200; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.08 + rand() * 0.16,
        0.05 + rand() * 0.11,
        i % 2 ? 'rgba(104,68,40,0.11)' : 'rgba(255,253,196,0.22)'
      );
    }
  }

  g.restore();

  const groundId: PaintId = mapId === 'warehouse' ? 'stone' : mapId === 'mirage' ? 'plasterWarm' : 'meadow';
  const groundImg = getPaint(groundId);
  if (groundImg) {
    g.save();
    g.globalAlpha = 0.42;
    g.globalCompositeOperation = 'overlay';
    g.drawImage(groundImg, 0, 0, N, N);
    g.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSurfaceTexture(
  kind:
    | 'meadowOuter'
    | 'brick'
    | 'crate'
    | 'corrugated'
    | 'concrete'
    | 'roofTile'
    | 'gunMetal'
    | 'gunWood',
  baseHex: string,
  accentHex: string,
  rx: number,
  ry: number,
  maxAniso: number,
  seed: number,
  paintId?: PaintId,
): THREE.Texture {
  const painted = paintId ? getPaint(paintId) : null;
  if (painted) {
    const tex = new THREE.Texture(painted);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = maxAniso;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const size = kind === 'gunMetal' || kind === 'gunWood' ? 256 : 512;
  const outSize = kind === 'gunMetal' || kind === 'gunWood' ? 128 : 256;
  const rand = seededRandom(seed);

  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(outSize / size, outSize / size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (kind === 'meadowOuter') {
    for (let i = 0; i < 200; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 18 + rand() * 36;
      ctx.fillStyle = rand() > 0.52 ? 'rgba(220, 233, 94, 0.25)' : 'rgba(67, 135, 80, 0.26)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.45, r * 0.68, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 120; i++) {
      const fx = rand() * size;
      const fy = rand() * size;
      const pick = rand();
      ctx.fillStyle =
        pick > 0.72
          ? 'rgba(255, 251, 212, 0.85)'
          : pick > 0.45
            ? 'rgba(255, 207, 107, 0.8)'
            : pick > 0.28
              ? 'rgba(255, 102, 70, 0.72)'
              : accentHex;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2 + rand() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'brick') {
    // Windpost warm cream-stucco cottage walls with subtle gouache brush variation, timber lintel & stone base plinth
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(255, 253, 240, 0.22)' : 'rgba(182, 144, 96, 0.10)';
      ctx.beginPath();
      ctx.ellipse(
        rand() * size,
        rand() * size,
        24 + rand() * 44,
        14 + rand() * 26,
        rand() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    // Subtle plaster ashlar joints (soft, not harsh black grid)
    const rows = 6;
    const rh = size / rows;
    const cols = 4;
    const cw = size / cols;
    ctx.fillStyle = 'rgba(138, 106, 74, 0.16)';
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * (cw * 0.5);
      ctx.fillRect(0, y, size, 2.5);
      for (let c = 0; c <= cols; c++) {
        ctx.fillRect((c * cw + offset) % size, y, 2.5, rh);
      }
    }
    // Stone foundation plinth at bottom
    ctx.fillStyle = '#9d9a78';
    ctx.fillRect(0, size - 48, size, 48);
    ctx.fillStyle = 'rgba(255, 248, 224, 0.35)';
    ctx.fillRect(0, size - 52, size, 5);
    // Warm timber cornice beam near top
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 14, size, 16);
    // Soft trailing ivy leaves near base
    for (let i = 0; i < 22; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(84, 158, 68, 0.36)' : 'rgba(145, 189, 67, 0.34)';
      ctx.beginPath();
      ctx.ellipse(
        rand() * size,
        size - 38 - rand() * 34,
        9 + rand() * 14,
        5 + rand() * 8,
        rand() * 0.6,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  } else if (kind === 'crate') {
    // Windpost honey-oak wooden cargo crate (#b69764 body, vertical slats, #d2b57d straps)
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(255, 245, 212, 0.18)' : 'rgba(128, 84, 42, 0.12)';
      ctx.fillRect(x + 2, 24, 60, size - 48);
      ctx.fillStyle = 'rgba(92, 64, 38, 0.38)';
      ctx.fillRect(x, 24, 4, size - 48);
    }
    // Horizontal top & bottom oak straps
    ctx.fillStyle = '#d2b57d';
    ctx.fillRect(0, 14, size, 38);
    ctx.fillRect(0, size - 52, size, 38);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(40, 56);
    ctx.lineTo(size - 40, size - 56);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(72, 48, 28, 0.45)';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  } else if (kind === 'corrugated') {
    const ribW = 32;
    for (let x = 0; x < size; x += ribW) {
      ctx.fillStyle = 'rgba(255, 250, 232, 0.18)';
      ctx.fillRect(x + 3, 0, 10, size);
      ctx.fillStyle = 'rgba(28, 36, 42, 0.22)';
      ctx.fillRect(x + ribW - 7, 0, 7, size);
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, size, 24);
    ctx.fillRect(0, size - 24, size, 24);
    ctx.fillStyle = 'rgba(255, 246, 218, 0.85)';
    ctx.fillRect(0, size * 0.46, size, 18);
  } else if (kind === 'concrete') {
    // Windpost sage-stone wall (#99a49c) with cream limestone coping (#f1e2bd) and vertical stone ribs
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(248,244,230,0.14)' : 'rgba(66,78,72,0.10)';
      ctx.fillRect(x + 2, 46, 60, size - 48);
      ctx.fillStyle = 'rgba(92, 104, 96, 0.34)';
      ctx.fillRect(x, 46, 4, size - 48);
    }
    ctx.fillStyle = '#f1e2bd';
    ctx.fillRect(0, 0, size, 44);
    ctx.fillStyle = 'rgba(104, 90, 68, 0.28)';
    ctx.fillRect(0, 44, size, 5);
  } else if (kind === 'roofTile') {
    // Windpost overlapping terracotta scalloped tiles
    const rowH = 36;
    for (let y = 0; y < size; y += rowH) {
      ctx.fillStyle = (y / rowH) % 2 === 0 ? 'rgba(255,220,175,0.14)' : 'rgba(110,32,18,0.16)';
      ctx.fillRect(0, y, size, rowH);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, y + rowH - 4, size, 4);
      for (let x = 0; x < size; x += 48) {
        ctx.fillStyle = 'rgba(95, 28, 16, 0.22)';
        ctx.fillRect(x + ((y / rowH) % 2) * 24, y, 3, rowH);
      }
    }
  } else if (kind === 'gunMetal') {
    // Fine horizontal brushed gunmetal grain for first-person PBR receivers & barrels
    for (let y = 0; y < size; y += 2) {
      const a = 0.04 + rand() * 0.09;
      ctx.fillStyle = rand() > 0.5 ? `rgba(220,235,248,${a})` : `rgba(8,14,22,${a})`;
      ctx.fillRect(0, y, size, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, size * 0.12, size, 12);
  } else if (kind === 'gunWood') {
    // Warm oiled walnut/mahogany wood grain for first-person rifle stocks & handguards
    for (let y = 0; y < size; y += 4) {
      const wave = Math.sin(y * 0.09) * 8;
      ctx.strokeStyle = rand() > 0.45 ? 'rgba(68,32,12,0.28)' : 'rgba(226,154,84,0.22)';
      ctx.lineWidth = 2 + rand() * 2.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.33, y + wave, size * 0.66, y - wave, size, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSiteDecalMaterial(letter: 'A' | 'B', maxAniso: number): THREE.MeshBasicMaterial {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.scale(0.5, 0.5);
  ctx.clearRect(0, 0, size, size);

  const strokeCol = letter === 'A' ? '#dd4e2e' : '#2680a8';
  ctx.fillStyle = 'rgba(255, 248, 224, 0.70)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.font = 'bold 132px Georgia, serif';
  ctx.fillStyle = strokeCol;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;

  return new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

export function createArenaMaterials(maxAniso: number): ArenaMaterials {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const toonGradient = createAnimeGradientMap();
  textures.push(toonGradient);

  const regTex = (t: THREE.Texture) => {
    textures.push(t);
    return t;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const inkOutlineMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x26292d,
      side: THREE.BackSide,
    })
  );
  const edgeLineMat = regMat(
    new THREE.LineBasicMaterial({
      color: 0x4b4036,
      transparent: true,
      opacity: 0.16,
    })
  );

  // Windpost painted single-surface ground atlases per map!
  const sandTex = regTex(createWindpostGroundAtlas('dust2', maxAniso));
  const mirageGroundTex = regTex(createWindpostGroundAtlas('mirage', maxAniso));
  const asphaltTex = regTex(createWindpostGroundAtlas('warehouse', maxAniso));
  const desertOuterTex = regTex(
    createSurfaceTexture('meadowOuter', '#8cb94c', '#dce95e', 38, 38, maxAniso, 19, 'meadow')
  );
  const brickTex = regTex(
    createSurfaceTexture('brick', '#ffedc6', '#9a6842', 2.2, 1.0, maxAniso, 23, 'plaster')
  );
  const mirageWallTex = regTex(
    createSurfaceTexture('brick', '#f7cea4', '#a85e3e', 2.2, 1.0, maxAniso, 107, 'plasterWarm')
  );
  const warehouseWallTex = regTex(
    createSurfaceTexture('brick', '#e4e0cc', '#6d8490', 2.4, 1.0, maxAniso, 113, 'stone')
  );
  const crateTex = regTex(
    createSurfaceTexture('crate', '#b8945e', '#7c502b', 1, 1, maxAniso, 37, 'crate')
  );
  const containerBlueTex = regTex(
    createSurfaceTexture('corrugated', '#327da6', '#1e506e', 2, 1, maxAniso, 53, 'metal')
  );
  const containerRustTex = regTex(
    createSurfaceTexture('corrugated', '#d6563b', '#8c3322', 2, 1, maxAniso, 61, 'metal')
  );
  const containerOliveTex = regTex(
    createSurfaceTexture('corrugated', '#45966a', '#265c42', 2, 1, maxAniso, 67, 'metal')
  );
  const concreteTex = regTex(
    createSurfaceTexture('concrete', '#9aa69e', '#76847b', 1.4, 1, maxAniso, 73, 'stone')
  );
  const roofTileTex = regTex(
    createSurfaceTexture('roofTile', '#c9492e', '#8e2d1a', 3, 2, maxAniso, 131, 'roof')
  );
  const gunMetalTex = regTex(
    createSurfaceTexture('gunMetal', '#334250', '#18222c', 2, 2, maxAniso, 211, 'metal')
  );
  const gunWoodTex = regTex(
    createSurfaceTexture('gunWood', '#9b572b', '#5e2e12', 2, 1, maxAniso, 223, 'walnut')
  );

  // Clean sunlit Windpost matte painterly world materials (no flat toon banding, crisp shadow contrast!)
  const matte = (params: THREE.MeshStandardMaterialParameters) =>
    regMat(
      new THREE.MeshStandardMaterial({
        roughness: 0.88,
        metalness: 0.02,
        ...params,
      })
    );

  const sandGround = matte({ map: sandTex, roughness: 0.94, metalness: 0 });
  const desertOuter = matte({ map: desertOuterTex, roughness: 0.95, metalness: 0 });
  const asphaltGround = matte({ map: asphaltTex, roughness: 0.9, metalness: 0.03 });
  const mirageGround = matte({ map: mirageGroundTex, roughness: 0.92, metalness: 0 });
  const sandstoneWall = matte({ map: brickTex, roughness: 0.86 });
  const sandstoneTrim = matte({ map: roofTileTex, roughness: 0.78 });
  const mirageWall = matte({ map: mirageWallTex, roughness: 0.86 });
  const warehouseWall = matte({ map: warehouseWallTex, roughness: 0.85 });
  const concreteBarrier = matte({ map: concreteTex, roughness: 0.88 });
  const crateWood = matte({ map: crateTex, roughness: 0.82 });
  const crateTrim = matte({ color: 0x6b4a30, roughness: 0.78 });
  const containerBlue = matte({ map: containerBlueTex, color: 0x8ec8de, roughness: 0.55, metalness: 0.42 });
  const containerRust = matte({ map: containerRustTex, color: 0xe09068, roughness: 0.58, metalness: 0.38 });
  const containerOlive = matte({ map: containerOliveTex, color: 0x7eae7a, roughness: 0.58, metalness: 0.38 });
  const mesaRock = matte({
    map: regTex(createSurfaceTexture('concrete', '#9aa69e', '#76847b', 2, 2, maxAniso, 73, 'stone')),
    color: 0xa9c4a4,
    roughness: 0.94,
    metalness: 0,
  });

  const leafMap = regTex(createSurfaceTexture('meadowOuter', '#91bd43', '#549e44', 2.2, 2.2, maxAniso, 19, 'leaf'));
  const barkMap = regTex(createSurfaceTexture('gunWood', '#845739', '#5e2e12', 1.4, 2.6, maxAniso, 223, 'bark'));
  const plasterMap = regTex(createSurfaceTexture('brick', '#ffedc6', '#9a6842', 1.5, 1.5, maxAniso, 23, 'plaster'));
  const warmMap = regTex(createSurfaceTexture('brick', '#ffe2a6', '#a85e3e', 1.5, 1.5, maxAniso, 107, 'plasterWarm'));

  // Foliage, timber, and cottage surfaces use the Saltline paint set
  const foliageLight = matte({ map: leafMap, color: 0xdff0a4, roughness: 0.86, metalness: 0 });
  const foliageMid = matte({ map: leafMap, color: 0x8fbf6a, roughness: 0.88, metalness: 0 });
  const foliageDark = matte({ map: leafMap, color: 0x3f7a58, roughness: 0.9, metalness: 0 });
  const treeTrunk = matte({ map: barkMap, color: 0xffffff, roughness: 0.92, metalness: 0 });
  const roofTile = matte({ map: roofTileTex, roughness: 0.76 });

  const plasterCream = matte({ map: plasterMap, color: 0xffffff, roughness: 0.88 });
  const plasterWarm = matte({ map: warmMap, color: 0xfff0d4, roughness: 0.88 });
  const shutterSage = matte({ color: 0x637d69, roughness: 0.8 });
  const windowGlass = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b6366,
      emissive: 0x26484b,
      emissiveIntensity: 0.25,
      roughness: 0.22,
      metalness: 0.35,
    })
  );
  const terracottaRoof = matte({ map: roofTileTex, roughness: 0.76 });
  const windmillSail = matte({ color: 0xffefc2, roughness: 0.9, side: THREE.DoubleSide });
  const fenceWood = matte({ map: crateTex, color: 0xd7a06a, roughness: 0.86 });
  const chimneyBrick = matte({ map: roofTileTex, color: 0xffffff, roughness: 0.88 });
  const lanternGlow = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff5c0,
      emissive: 0xffc857,
      emissiveIntensity: 1.45,
      roughness: 0.2,
    })
  );
  const flowerCoral = matte({ color: 0xf6724c, roughness: 0.82 });

  const siteADecal = regMat(createSiteDecalMaterial('A', maxAniso));
  if (siteADecal.map) textures.push(siteADecal.map);
  const siteBDecal = regMat(createSiteDecalMaterial('B', maxAniso));
  if (siteBDecal.map) textures.push(siteBDecal.map);

  // Calibrated PBR first-person weapon & aviator hand materials (gleaming metal, oiled walnut, leather)
  const gunMetal = regMat(
    new THREE.MeshStandardMaterial({
      map: gunMetalTex,
      color: 0x74899c,
      roughness: 0.34,
      metalness: 0.82,
    })
  );
  const gunDarkSteel = regMat(
    new THREE.MeshStandardMaterial({
      map: gunMetalTex,
      color: 0x3a4754,
      roughness: 0.42,
      metalness: 0.76,
    })
  );
  const gunChrome = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6eaee,
      roughness: 0.2,
      metalness: 0.92,
    })
  );
  const gunWood = regMat(
    new THREE.MeshStandardMaterial({
      map: gunWoodTex,
      color: 0xd48e58,
      roughness: 0.52,
      metalness: 0.04,
    })
  );
  const gunGold = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4c45c,
      emissive: 0x4a2f06,
      emissiveIntensity: 0.14,
      roughness: 0.26,
      metalness: 0.88,
    })
  );
  const gunGrip = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x20262d,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const gunOlive = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b6e52,
      roughness: 0.52,
      metalness: 0.22,
    })
  );
  const gunHolo = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x6ff5cf,
      emissive: 0x24d8b4,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.1,
    })
  );
  const scopeLens = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x205d72,
      emissive: 0x164a5c,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.75,
    })
  );
  const gloveFabric = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x4d3326,
      roughness: 0.68,
      metalness: 0.04,
    })
  );
  const gloveCuff = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe9d8b4,
      roughness: 0.76,
      metalness: 0.05,
    })
  );
  const sleeveFabric = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x225a7a,
      roughness: 0.78,
      metalness: 0.04,
    })
  );
  const skinTone = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe4b58f,
      roughness: 0.72,
      metalness: 0.0,
    })
  );

  // Interactive architecture materials
  const steelBridge = regMat(
    new THREE.MeshStandardMaterial({ color: 0x948066, roughness: 0.68, metalness: 0.26 })
  );
  const pipeMetal = regMat(
    new THREE.MeshStandardMaterial({ color: 0xc27a46, roughness: 0.46, metalness: 0.58 })
  );
  const ventDark = regMat(
    new THREE.MeshStandardMaterial({ color: 0x566862, roughness: 0.65, metalness: 0.35 })
  );
  const jumpPadGlow = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x83ebc1,
      emissive: 0x2ec4a6,
      emissiveIntensity: 1.1,
      roughness: 0.28,
      metalness: 0.25,
    })
  );
  const portalCyan = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x83ebc1,
      emissive: 0x2ab7a9,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      roughness: 0.2,
    })
  );
  const portalAmber = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffcf6b,
      emissive: 0xe89c2e,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      roughness: 0.2,
    })
  );

  // Extraction mode loot chest & beacon materials
  const lootCommon = regMat(
    new THREE.MeshStandardMaterial({ color: 0x6ea862, roughness: 0.65, metalness: 0.15 })
  );
  const lootRare = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b96c8,
      emissive: 0x1e5c94,
      emissiveIntensity: 0.28,
      roughness: 0.48,
      metalness: 0.35,
    })
  );
  const lootEpic = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffcf6b,
      emissive: 0xa66e14,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.72,
    })
  );
  const extractGlow = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x83ebc1,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  // Grenade materials
  const smokeCanMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0x5c7c66, roughness: 0.54, metalness: 0.32 })
  );
  const flashCanMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0xe4e0d2, roughness: 0.38, metalness: 0.52 })
  );
  const molotovGlassMat = regMat(
    new THREE.MeshStandardMaterial({ color: 0xd96c2c, roughness: 0.18, metalness: 0.15 })
  );
  const molotovClothMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xff9438,
      emissive: 0xf97316,
      emissiveIntensity: 1.05,
      roughness: 0.6,
    })
  );
  const fragCanMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4d36,
      roughness: 0.56,
      metalness: 0.42,
    })
  );
  const laserCoreMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xff3b7a,
      emissive: 0xff1e56,
      emissiveIntensity: 1.65,
      roughness: 0.2,
      metalness: 0.25,
    })
  );

  return {
    toonGradient,
    inkOutlineMat,
    edgeLineMat,
    sandGround,
    desertOuter,
    asphaltGround,
    mirageGround,
    sandstoneWall,
    sandstoneTrim,
    mirageWall,
    warehouseWall,
    concreteBarrier,
    crateWood,
    crateTrim,
    containerBlue,
    containerRust,
    containerOlive,
    mesaRock,
    foliageLight,
    foliageMid,
    foliageDark,
    treeTrunk,
    roofTile,
    plasterCream,
    plasterWarm,
    shutterSage,
    windowGlass,
    terracottaRoof,
    windmillSail,
    fenceWood,
    chimneyBrick,
    lanternGlow,
    flowerCoral,
    siteADecal,
    siteBDecal,
    gunMetal,
    gunDarkSteel,
    gunChrome,
    gunWood,
    gunGold,
    gunGrip,
    gunOlive,
    gunHolo,
    scopeLens,
    gloveFabric,
    gloveCuff,
    sleeveFabric,
    skinTone,
    steelBridge,
    pipeMetal,
    ventDark,
    jumpPadGlow,
    portalCyan,
    portalAmber,
    lootCommon,
    lootRare,
    lootEpic,
    extractGlow,
    smokeCanMat,
    flashCanMat,
    molotovGlassMat,
    molotovClothMat,
    fragCanMat,
    laserCoreMat,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
