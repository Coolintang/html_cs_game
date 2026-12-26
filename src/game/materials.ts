// SKYPORT08
import {field} from './SkyportMaps.mjs';
import * as THREE from 'three';
import type { MapId } from './types';
import { getPaint, type PaintId } from './paintedArt';
import { createBerth4WetGroundMaterial } from './berth4Atmosphere';
import { enhanceRealisticPbr } from './realisticPbr';
import { buildPbrMapsFromCanvas, createSteampunkCopperMaterial } from './rendering/MaterialLibrary';

export interface ArenaMaterials {
  toonGradient: THREE.DataTexture;
  inkOutlineMat: THREE.MeshBasicMaterial;
  edgeLineMat: THREE.LineBasicMaterial;
  sandGround: THREE.MeshStandardMaterial;
  desertOuter: THREE.MeshStandardMaterial;
  asphaltGround: THREE.MeshStandardMaterial;
  mirageGround: THREE.MeshStandardMaterial;
  berth4Ground: THREE.MeshStandardMaterial;
  sandstoneWall: THREE.MeshStandardMaterial;
  sandstoneTrim: THREE.MeshStandardMaterial;
  mirageWall: THREE.MeshStandardMaterial;
  warehouseWall: THREE.MeshStandardMaterial;
  berth4Wall: THREE.MeshStandardMaterial;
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

  if (mapId === 'berth4') {
    // Stormy dawn industrial harbor sky (inspired by Berth 04: slate-navy zenith + burning amber eastern horizon break)
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#0b121b');
    grad.addColorStop(0.24, '#152232');
    grad.addColorStop(0.42, '#28394a');
    grad.addColorStop(0.51, '#58626e');
    grad.addColorStop(0.58, '#46525e');
    grad.addColorStop(0.72, '#1f2b36');
    grad.addColorStop(1.0, '#0d1720');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Eastern low sunrise break cutting through storm clouds
    const sunX = w * 0.28;
    const sunY = h * 0.485;
    const dawnBreak = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, 340);
    dawnBreak.addColorStop(0, 'rgba(255, 224, 152, 0.96)');
    dawnBreak.addColorStop(0.18, 'rgba(246, 156, 78, 0.78)');
    dawnBreak.addColorStop(0.45, 'rgba(218, 108, 58, 0.34)');
    dawnBreak.addColorStop(1, 'rgba(42, 58, 76, 0)');
    ctx.fillStyle = dawnBreak;
    ctx.fillRect(0, 0, w, h);

    // Horizon warm golden reflection band
    const hGlow = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.62);
    hGlow.addColorStop(0, 'rgba(242, 140, 71, 0)');
    hGlow.addColorStop(0.48, 'rgba(242, 140, 71, 0.34)');
    hGlow.addColorStop(1, 'rgba(242, 140, 71, 0)');
    ctx.fillStyle = hGlow;
    ctx.fillRect(0, h * 0.44, w, h * 0.18);

    // Heavy low storm cloud deck with subtle amber undersides
    const bRand = seededRandom(4049);
    for (let i = 0; i < 26; i++) {
      const cx = (i / 26) * w + (bRand() - 0.5) * 44;
      const cy = h * (0.2 + bRand() * 0.25);
      const rx = 55 + bRand() * 95;
      const ry = 14 + bRand() * 24;
      const distSun = Math.min(Math.abs(cx - sunX), w - Math.abs(cx - sunX));
      const warmAmt = Math.max(0, 1 - distSun / 300);
      ctx.fillStyle = `rgba(${Math.round(24 + warmAmt * 95)}, ${Math.round(35 + warmAmt * 52)}, ${Math.round(48 + warmAmt * 18)}, 0.56)`;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant port industrial skyline silhouette
    ctx.fillStyle = 'rgba(14, 22, 30, 0.72)';
    ctx.fillRect(0, h * 0.535, w, h * 0.06);
    for (let x = 0; x < w; x += 28) {
      const bh = 6 + (bRand() * 18);
      ctx.fillRect(x, h * 0.535 - bh, 18 + bRand() * 8, bh + 4);
    }

    const berthSky = new THREE.CanvasTexture(c);
    berthSky.colorSpace = THREE.SRGBColorSpace;
    return berthSky;
  }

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
  const N = 1024;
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

  if (mapId === 'berth4') {
    // Authentic Jimao Berth 04 tarmac: dark worn charcoal asphalt + eastern weathered concrete quay apron + port stencils
    g.fillStyle = '#252a31';
    g.fillRect(-44, -44, 88, 88);

    // Subtle asphalt patch variation & tire-polished driving lanes
    for (let i = 0; i < 180; i++) {
      oval(
        (rand() - 0.5) * 84,
        (rand() - 0.5) * 84,
        2.5 + rand() * 5.5,
        2.0 + rand() * 4.5,
        i % 2 ? 'rgba(16, 20, 25, 0.24)' : 'rgba(66, 74, 84, 0.14)',
        rand() * Math.PI
      );
    }

    // East concrete quay apron (lighter slab concrete along waterfront crane rail corridor)
    g.fillStyle = '#363d46';
    g.fillRect(27, -44, 17, 88);
    // North maintenance shed concrete forecourt
    g.fillStyle = '#2d333b';
    g.fillRect(-38, -44, 65, 16);

    // Concrete slab expansion joints on quay & shed apron
    g.strokeStyle = 'rgba(12, 16, 20, 0.58)';
    g.lineWidth = 0.14;
    for (let x = 27; x <= 44; x += 3.4) {
      g.beginPath();
      g.moveTo(x, -44);
      g.lineTo(x, 44);
      g.stroke();
    }
    for (let z = -44; z <= 44; z += 4.4) {
      g.beginPath();
      g.moveTo(27, z);
      g.lineTo(44, z);
      g.stroke();
    }
    for (let v = -44; v <= 27; v += 5.5) {
      g.strokeStyle = 'rgba(10, 14, 18, 0.26)';
      g.beginPath();
      g.moveTo(v, -44);
      g.lineTo(v, 44);
      g.stroke();
    }

    // Container yard driving avenues with weathered ochre-yellow edge lines & container bay brackets
    for (const [x, z, w, d] of routes08) {
      g.fillStyle = 'rgba(18, 22, 27, 0.52)';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle = 'rgba(218, 164, 58, 0.54)';
      g.lineWidth = 0.22;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    }

    // Yellow/black harbor safety hazard strip right along eastern quay edge
    for (let z = -43; z <= 43; z += 2.6) {
      g.fillStyle = Math.floor((z + 44) / 2.6) % 2 === 0 ? '#d89b2c' : '#14191f';
      g.fillRect(42.3, z, 1.5, 1.5);
    }
    // Twin dark steel crane rail tracks embedded in east concrete quay
    g.fillStyle = '#151a20';
    g.fillRect(36.2, -44, 0.45, 88);
    g.fillRect(40.6, -44, 0.45, 88);
    g.fillStyle = 'rgba(165, 176, 188, 0.35)';
    g.fillRect(36.35, -44, 0.14, 88);
    g.fillRect(40.75, -44, 0.14, 88);

    // Weathered white pedestrian crosswalks
    g.fillStyle = 'rgba(214, 218, 222, 0.42)';
    for (let k = -4.2; k <= 4.2; k += 1.35) {
      g.fillRect(-29, k - 0.34, 3.6, 0.68);
      g.fillRect(k - 0.34, -24.5, 0.68, 3.4);
      g.fillRect(29.5, k - 0.34, 3.2, 0.68);
    }

    // Stenciled industrial terminal ground lettering (matching Jimao's port markings)
    g.save();
    g.fillStyle = 'rgba(222, 174, 68, 0.52)';
    g.font = 'bold 3.2px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center';
    g.fillText('泊位 04', 32.5, 2.0);
    g.fillStyle = 'rgba(220, 224, 226, 0.42)';
    g.font = 'bold 2.1px "PingFang SC", "Microsoft YaHei", sans-serif';
    g.fillText('四号登船点', 33.2, -14.0);
    g.fillText('一号通道', -16.0, -19.5);
    g.fillText('二号通道', 14.5, 19.5);
    g.restore();

    // Oil sheen & aggregate asphalt speckle
    for (let i = 0; i < 2600; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.09 + rand() * 0.16,
        0.07 + rand() * 0.12,
        i % 3 === 0 ? 'rgba(8, 12, 16, 0.28)' : 'rgba(138, 150, 164, 0.09)'
      );
    }
  } else if (mapId === 'warehouse') {
    // Photorealistic maritime cargo terminal: weathered slate concrete, salt-stained pier slabs & dark oil-tracked tarmac
    g.fillStyle = '#585f66';
    g.fillRect(-44, -44, 88, 88);
    // West Cold-Chain Maritime Dock (cool weathered port concrete)
    g.fillStyle = '#626c74';
    g.fillRect(-44, -20, 32, 40);
    // East Shipyard Drydock (oxidized weathered iron-concrete apron)
    g.fillStyle = '#685f58';
    g.fillRect(12, -20, 32, 40);
    // North Fuel Depot Concrete Pad (oil-darkened slate)
    g.fillStyle = '#4e565e';
    g.fillRect(-44, -44, 88, 24);
    // South Customs Timber Wharf (aged sea-weathered pier decking)
    g.fillStyle = '#736353';
    g.fillRect(-44, 20, 88, 24);
    // Timber plank seams & salt wear on South Wharf
    g.strokeStyle = 'rgba(28, 22, 16, 0.42)';
    g.lineWidth = 0.14;
    for (let z = 20; z <= 44; z += 1.4) {
      g.beginPath();
      g.moveTo(-44, z);
      g.lineTo(44, z);
      g.stroke();
    }
    // Concrete expansion joint grid & subtle surface weathering
    for (let x = -44; x < 44; x += 4) {
      for (let z = -44; z < 20; z += 4) {
        g.fillStyle = rand() > 0.5 ? 'rgba(220,224,228,0.05)' : 'rgba(18,24,30,0.09)';
        g.fillRect(x + 0.12, z + 0.12, 3.76, 3.76);
        g.strokeStyle = 'rgba(20,26,32,0.34)';
        g.lineWidth = 0.11;
        g.strokeRect(x, z, 4, 4);
      }
    }
    for (const [x, z, w, d] of routes08) {
      const isCenter = Math.abs(x) < 10 && Math.abs(z) < 16;
      g.fillStyle = isCenter ? '#454c54' : x < -14 ? '#6d757c' : x > 14 ? '#756b62' : '#6c685e';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle = isCenter ? 'rgba(208, 160, 56, 0.62)' : 'rgba(186, 190, 184, 0.36)';
      g.lineWidth = isCenter ? 0.32 : 0.22;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    }
    // Central Customs Inspection Bay markings
    g.strokeStyle = 'rgba(214, 166, 62, 0.68)';
    g.lineWidth = 0.34;
    g.strokeRect(-7, -7, 14, 14);
    // North Fuel Depot weathered hazard bars
    g.fillStyle = 'rgba(196, 142, 44, 0.42)';
    for (let x = -38; x <= 38; x += 6) {
      g.fillRect(x, -21.5, 3, 1.1);
    }
    // Tire marks & aggregate grit
    for (let i = 0; i < 2400; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.1 + rand() * 0.2,
        0.08 + rand() * 0.15,
        i % 3 === 0 ? 'rgba(16, 20, 24, 0.22)' : 'rgba(180, 188, 194, 0.08)'
      );
    }
  } else if (mapId === 'mirage') {
    // Photorealistic golden-hour stone citadel: weathered travertine, sandstone slabs, aged slate & bronze courtyard accents
    g.fillStyle = '#9c8972';
    g.fillRect(-44, -44, 88, 88);
    // West Olive-Stone Courtyard
    g.fillStyle = '#7e8373';
    g.fillRect(-44, -20, 34, 40);
    // East Ochre Sandstone Terrace
    g.fillStyle = '#9b7b63';
    g.fillRect(10, -20, 34, 40);
    // North Weathered Marble Terrace
    g.fillStyle = '#7b868a';
    g.fillRect(-44, -44, 88, 24);
    // South Sun-Warmed Limestone Plaza
    g.fillStyle = '#a38c6e';
    g.fillRect(-44, 20, 88, 24);
    // Natural stone discoloration & sun-baked dust drift
    for (let i = 0; i < 1400; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.7 + rand() * 2.2,
        0.5 + rand() * 1.5,
        i % 2 ? 'rgba(232,216,190,0.09)' : 'rgba(64,48,36,0.11)',
        rand() * 3
      );
    }
    // Carved limestone flagstone seams
    g.strokeStyle = 'rgba(54,42,32,0.30)';
    g.lineWidth = 0.11;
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
      g.fillStyle = z < -20 ? '#8e989b' : x < -12 ? '#919483' : x > 12 ? '#ad8d72' : '#b29b7c';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle = z < -20 ? 'rgba(68,94,104,0.42)' : x < -12 ? 'rgba(72,92,76,0.42)' : 'rgba(128,74,52,0.42)';
      g.lineWidth = 0.3;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
    }
    // Subtle aged burgundy-ochre stone inlay runner along bridge axis
    g.fillStyle = 'rgba(116, 46, 38, 0.36)';
    g.fillRect(-2.4, -34, 4.8, 68);
    g.strokeStyle = 'rgba(188, 148, 78, 0.52)';
    g.lineWidth = 0.22;
    g.strokeRect(-2.4, -34, 4.8, 68);
    // Dry scattered autumn leaves in East Courtyard
    for (let i = 0; i < 180; i++) {
      oval(12 + rand() * 30, -18 + rand() * 36, 0.18 + rand() * 0.2, 0.12 + rand() * 0.16, i % 2 ? 'rgba(138, 56, 36, 0.55)' : 'rgba(176, 128, 58, 0.52)', rand() * 3);
    }
    // Reflecting stone basins in North Terrace
    for (const lx of [-24, 0, 24]) {
      oval(lx, -33, 5.0, 2.5, 'rgba(42, 74, 88, 0.45)');
      oval(lx, -33, 3.0, 1.4, 'rgba(84, 124, 134, 0.26)');
    }
  } else {
    // Photorealistic dust2 coastal outpost: sun-baked limestone, dry Mediterranean gravel, slate & compacted sand
    g.fillStyle = '#8b836f';
    g.fillRect(-44, -44, 88, 88);
    // West Terracotta-Stone Bazaar Courtyard
    g.fillStyle = '#9c826e';
    g.fillRect(-44, -20, 32, 40);
    // East Coastal Limestone Alley
    g.fillStyle = '#8a9290';
    g.fillRect(12, -20, 32, 40);
    // North Cliff Basalt Slate Yard
    g.fillStyle = '#6f7470';
    g.fillRect(-44, -44, 88, 24);
    // South Compacted Sand Caravan Yard
    g.fillStyle = '#a69474';
    g.fillRect(-44, 20, 88, 24);

    // Organic stone & soil weathering blotches
    for (let i = 0; i < 1600; i++) {
      oval(
        (rand() - 0.5) * 88,
        (rand() - 0.5) * 88,
        0.5 + rand() * 2.2,
        0.4 + rand() * 1.6,
        i % 2 ? 'rgba(226,214,190,0.09)' : 'rgba(46,44,38,0.12)',
        rand() * Math.PI
      );
    }

    // Natural cobblestone & slab paving joints
    g.strokeStyle = 'rgba(48, 44, 36, 0.24)';
    g.lineWidth = 0.1;
    for (let x = -44; x <= 44; x += 3.6) {
      g.beginPath();
      g.moveTo(x, -44);
      g.lineTo(x, 44);
      g.stroke();
    }
    for (let z = -44; z <= 44; z += 3.6) {
      g.beginPath();
      g.moveTo(-44, z);
      g.lineTo(44, z);
      g.stroke();
    }

    // Distinct district paved avenues with weathered kerb borders
    const roads = routes08;
    for (const [x, z, w, d] of roads) {
      g.fillStyle =
        x < -14 ? '#ad937e' : x > 14 ? '#a1a8a6' : z < -20 ? '#848a84' : '#b4a182';
      g.fillRect(x - w / 2, z - d / 2, w, d);
      g.strokeStyle =
        x < -14 ? 'rgba(116,68,52,0.42)' : x > 14 ? 'rgba(66,88,90,0.42)' : z < -20 ? 'rgba(58,64,60,0.42)' : 'rgba(118,92,62,0.42)';
      g.lineWidth = 0.28;
      g.strokeRect(x - w / 2, z - d / 2, w, d);
      // Tire/cart wear ruts along avenues
      g.fillStyle = 'rgba(66,54,40,0.18)';
      if (d > w) {
        g.fillRect(x - 1.45, z - d / 2, 0.34, d);
        g.fillRect(x + 1.13, z - d / 2, 0.34, d);
      } else {
        g.fillRect(x - w / 2, z - 1.35, w, 0.34);
        g.fillRect(x - w / 2, z + 1.03, w, 0.34);
      }
    }

    // Center Courtyard stone compass medallion (weathered limestone inlay)
    g.beginPath();
    g.arc(0, 0, 7.6, 0, Math.PI * 2);
    g.fillStyle = '#b4a58a';
    g.fill();
    g.strokeStyle = '#7e6c52';
    g.lineWidth = 0.42;
    g.stroke();
    g.beginPath();
    g.arc(0, 0, 5.2, 0, Math.PI * 2);
    g.strokeStyle = '#586e70';
    g.lineWidth = 0.26;
    g.stroke();

    // Fine gravel & dry stone speckles
    for (let i = 0; i < 4800; i++) {
      oval(
        (rand() - 0.5) * 86,
        (rand() - 0.5) * 86,
        0.07 + rand() * 0.14,
        0.05 + rand() * 0.10,
        i % 2 ? 'rgba(56,48,38,0.16)' : 'rgba(224,216,196,0.14)'
      );
    }
  }

  g.restore();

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
  // Keep weapon walnut/metal fine art if available, but generate crisp 512px photorealistic PBR textures for world architecture
  const painted =
    paintId && (kind === 'gunMetal' || kind === 'gunWood') ? getPaint(paintId) : null;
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

  const size = 512;
  const outSize = kind === 'gunMetal' || kind === 'gunWood' ? 256 : 512;
  const rand = seededRandom(seed);

  const canvas = document.createElement('canvas');
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(outSize / size, outSize / size);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (kind === 'meadowOuter') {
    // Realistic dry Mediterranean coastal scrub, olive-grass tufts & gravel earth
    for (let i = 0; i < 320; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 14 + rand() * 34;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 98, 68, 0.22)' : 'rgba(64, 68, 48, 0.24)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.4, r * 0.72, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 1100; i++) {
      ctx.fillStyle = rand() > 0.45 ? 'rgba(148, 138, 114, 0.26)' : 'rgba(42, 46, 34, 0.24)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 3);
    }
  } else if (kind === 'brick') {
    // Realistic weathered limestone/stucco masonry with mineral patina, subtle ashlar courses, rain stains & stone plinth
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(240, 232, 214, 0.12)' : 'rgba(72, 62, 50, 0.10)';
      ctx.beginPath();
      ctx.ellipse(
        rand() * size,
        rand() * size,
        18 + rand() * 44,
        12 + rand() * 28,
        rand() * Math.PI,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
    // Weathered stone masonry blocks with mortar recessed lines
    const rows = 8;
    const rh = size / rows;
    const cols = 4;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * (cw * 0.5);
      for (let c = 0; c <= cols; c++) {
        const bx = (c * cw + offset) % size;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,238,0.05)' : 'rgba(40,34,28,0.06)';
        ctx.fillRect(bx + 2, y + 2, cw - 4, rh - 4);
      }
      ctx.fillStyle = 'rgba(54, 46, 38, 0.24)';
      ctx.fillRect(0, y, size, 2.2);
      ctx.fillStyle = 'rgba(255, 250, 240, 0.08)';
      ctx.fillRect(0, y + 2.2, size, 1.2);
      for (let c = 0; c <= cols; c++) {
        ctx.fillStyle = 'rgba(54, 46, 38, 0.22)';
        ctx.fillRect((c * cw + offset) % size, y, 2.2, rh);
      }
    }
    // Subtle vertical rainwater weathering streaks from top cornice
    for (let i = 0; i < 28; i++) {
      const sx = rand() * size;
      const slen = 48 + rand() * 140;
      const grad = ctx.createLinearGradient(0, 24, 0, 24 + slen);
      grad.addColorStop(0, 'rgba(36, 34, 30, 0.20)');
      grad.addColorStop(1, 'rgba(36, 34, 30, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(sx, 24, 2 + rand() * 5, slen);
    }
    // Stone foundation plinth at bottom
    ctx.fillStyle = 'rgba(64, 62, 54, 0.55)';
    ctx.fillRect(0, size - 52, size, 52);
    ctx.fillStyle = 'rgba(220, 214, 200, 0.18)';
    ctx.fillRect(0, size - 54, size, 3);
    // Structural coping band near top
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 10, size, 14);
    // Fine plaster aggregate grit
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(20,18,16,0.08)';
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
  } else if (kind === 'crate') {
    // Photorealistic military timber cargo crate: weathered pine slats, grain fibers, dark iron nailheads & stencil
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = (x / 64) % 2 === 0 ? 'rgba(218, 186, 142, 0.14)' : 'rgba(62, 42, 24, 0.16)';
      ctx.fillRect(x + 2, 24, 60, size - 48);
      // Wood fiber streaks
      for (let f = 0; f < 10; f++) {
        ctx.fillStyle = f % 2 === 0 ? 'rgba(42, 26, 12, 0.14)' : 'rgba(235, 208, 168, 0.08)';
        ctx.fillRect(x + 4 + rand() * 54, 24, 1.5, size - 48);
      }
      ctx.fillStyle = 'rgba(30, 20, 12, 0.52)';
      ctx.fillRect(x, 24, 3.5, size - 48);
    }
    // Perimeter & diagonal reinforcement timber framing
    ctx.fillStyle = 'rgba(136, 106, 70, 0.85)';
    ctx.fillRect(0, 0, size, 46);
    ctx.fillRect(0, size - 46, size, 46);
    ctx.fillRect(0, 0, 38, size);
    ctx.fillRect(size - 38, 0, 38, size);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(42, 52);
    ctx.lineTo(size - 42, size - 52);
    ctx.stroke();
    // Iron corner brackets & bolt heads
    ctx.fillStyle = '#282d32';
    ctx.fillRect(0, 0, 44, 44);
    ctx.fillRect(size - 44, 0, 44, 44);
    ctx.fillRect(0, size - 44, 44, 44);
    ctx.fillRect(size - 44, size - 44, 44, 44);
    ctx.strokeStyle = 'rgba(24, 18, 12, 0.58)';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, size - 6, size - 6);
  } else if (kind === 'corrugated') {
    // Realistic industrial corrugated steel panels with vertical bevel ribs, rust drips & grime
    const ribW = 24;
    for (let x = 0; x < size; x += ribW) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.fillRect(x + 2, 0, 6, size);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(x + ribW - 8, 0, 7, size);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
      ctx.fillRect(x + ribW - 1, 0, 1.5, size);
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, size, 20);
    ctx.fillRect(0, size - 22, size, 22);
    // Vertical rust & rain grime streaks
    for (let i = 0; i < 36; i++) {
      const rx = rand() * size;
      const len = 45 + rand() * 165;
      const grad = ctx.createLinearGradient(0, 18, 0, 18 + len);
      grad.addColorStop(0, rand() < 0.35 ? 'rgba(94, 46, 22, 0.36)' : 'rgba(12, 16, 20, 0.28)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(rx, 18, 2 + rand() * 4, len);
    }
    // Lower mud splash gradient
    const mud = ctx.createLinearGradient(0, size - 90, 0, size);
    mud.addColorStop(0, 'rgba(12, 14, 16, 0)');
    mud.addColorStop(1, 'rgba(12, 14, 16, 0.42)');
    ctx.fillStyle = mud;
    ctx.fillRect(0, size - 90, size, 90);
  } else if (kind === 'concrete') {
    // Formwork poured concrete panels with tie-rod holes, weathering seams & aggregate pores
    for (let x = 0; x < size; x += 128) {
      for (let y = 0; y < size; y += 128) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(235,235,230,0.06)' : 'rgba(28,32,34,0.08)';
        ctx.fillRect(x + 2, y + 2, 124, 124);
        ctx.strokeStyle = 'rgba(30, 34, 36, 0.32)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, 128, 128);
        // Formwork tie-rod divots
        ctx.fillStyle = 'rgba(28, 30, 32, 0.45)';
        ctx.beginPath();
        ctx.arc(x + 22, y + 22, 3.5, 0, Math.PI * 2);
        ctx.arc(x + 106, y + 22, 3.5, 0, Math.PI * 2);
        ctx.arc(x + 22, y + 106, 3.5, 0, Math.PI * 2);
        ctx.arc(x + 106, y + 106, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(240,240,235,0.07)' : 'rgba(24,26,28,0.10)';
      ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 2, 2 + rand() * 2);
    }
  } else if (kind === 'roofTile') {
    // Weathered aged clay barrel tiles with soot & lichen variance
    const rowH = 34;
    for (let y = 0; y < size; y += rowH) {
      for (let x = 0; x < size; x += 42) {
        const shift = ((y / rowH) % 2) * 21;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(218,162,126,0.10)' : 'rgba(54,24,16,0.18)';
        ctx.fillRect((x + shift) % size, y, 40, rowH - 3);
        ctx.fillStyle = 'rgba(36, 16, 10, 0.34)';
        ctx.fillRect((x + shift) % size, y, 2.5, rowH);
      }
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, y + rowH - 4, size, 4);
    }
  } else if (kind === 'gunMetal') {
    for (let y = 0; y < size; y += 2) {
      const a = 0.04 + rand() * 0.09;
      ctx.fillStyle = rand() > 0.5 ? `rgba(220,235,248,${a})` : `rgba(8,14,22,${a})`;
      ctx.fillRect(0, y, size, 2);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, size * 0.12, size, 12);
  } else if (kind === 'gunWood') {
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
  const berth4GroundTex = regTex(createWindpostGroundAtlas('berth4', maxAniso));
  const desertOuterTex = regTex(
    createSurfaceTexture('meadowOuter', '#6c725a', '#968b6c', 42, 42, maxAniso, 19)
  );
  const brickTex = regTex(
    createSurfaceTexture('brick', '#cbbda4', '#7a6854', 2.2, 1.0, maxAniso, 23)
  );
  const mirageWallTex = regTex(
    createSurfaceTexture('brick', '#bfa284', '#7e5a44', 2.2, 1.0, maxAniso, 107)
  );
  const warehouseWallTex = regTex(
    createSurfaceTexture('concrete', '#7c848a', '#4f575e', 2.4, 1.0, maxAniso, 113)
  );
  const berth4WallTex = regTex(
    createSurfaceTexture('corrugated', '#3b4652', '#232b34', 2.2, 1.0, maxAniso, 139)
  );
  const crateTex = regTex(
    createSurfaceTexture('crate', '#8f7250', '#5c4228', 1, 1, maxAniso, 37)
  );
  const containerBlueTex = regTex(
    createSurfaceTexture('corrugated', '#2a4d69', '#1c3448', 2, 1, maxAniso, 53)
  );
  const containerRustTex = regTex(
    createSurfaceTexture('corrugated', '#8c3b2b', '#5c261b', 2, 1, maxAniso, 61)
  );
  const containerOliveTex = regTex(
    createSurfaceTexture('corrugated', '#3a5a44', '#243a2b', 2, 1, maxAniso, 67)
  );
  const concreteTex = regTex(
    createSurfaceTexture('concrete', '#7d8386', '#565c60', 1.4, 1, maxAniso, 73)
  );
  const roofTileTex = regTex(
    createSurfaceTexture('roofTile', '#8c4430', '#5e2c1e', 3, 2, maxAniso, 131)
  );
  const gunMetalTex = regTex(
    createSurfaceTexture('gunMetal', '#334250', '#18222c', 2, 2, maxAniso, 211, 'metal')
  );
  const gunWoodTex = regTex(
    createSurfaceTexture('gunWood', '#9b572b', '#5e2e12', 2, 1, maxAniso, 223, 'walnut')
  );

  // Calibrated painterly-PBR materials enhanced with real Sobel normalMap + roughnessMap + world-space micro-relief
  const attachPbrRelief = (
    mat: THREE.MeshStandardMaterial,
    sourceTex: THREE.Texture | null | undefined,
    opts: { normalStrength?: number; normalScale?: number; baseRoughness?: number; roughnessContrast?: number } = {},
  ): THREE.MeshStandardMaterial => {
    if (sourceTex instanceof THREE.CanvasTexture && sourceTex.image) {
      const pbr = buildPbrMapsFromCanvas(sourceTex.image as HTMLCanvasElement, {
        normalStrength: opts.normalStrength ?? 2.3,
        baseRoughness: opts.baseRoughness ?? mat.roughness,
        roughnessContrast: opts.roughnessContrast ?? 0.26,
        repeatX: sourceTex.repeat.x,
        repeatY: sourceTex.repeat.y,
        maxAniso,
      });
      if (pbr) {
        regTex(pbr.normalMap);
        regTex(pbr.roughnessMap);
        mat.normalMap = pbr.normalMap;
        const ns = opts.normalScale ?? 0.72;
        mat.normalScale = new THREE.Vector2(ns, ns);
        mat.roughnessMap = pbr.roughnessMap;
      }
    }
    return mat;
  };

  const matte = (params: THREE.MeshStandardMaterialParameters) =>
    regMat(
      new THREE.MeshStandardMaterial({
        roughness: 0.84,
        metalness: 0.04,
        envMapIntensity: 1.15,
        ...params,
      })
    );

  const sandGround = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: sandTex, roughness: 0.86, metalness: 0.02 }), sandTex, {
      normalStrength: 1.8,
      normalScale: 0.55,
      baseRoughness: 0.85,
    }),
    'ground_desert'
  );
  const desertOuter = enhanceRealisticPbr(
    matte({ map: desertOuterTex, color: 0x90a870, roughness: 0.90, metalness: 0.0 }),
    'ground_desert'
  );
  const asphaltGround = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: asphaltTex, roughness: 0.72, metalness: 0.08, envMapIntensity: 1.28 }),
      asphaltTex,
      { normalStrength: 2.0, normalScale: 0.62, baseRoughness: 0.74 }
    ),
    'ground_harbor'
  );
  const mirageGround = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: mirageGroundTex, roughness: 0.80, metalness: 0.03 }), mirageGroundTex, {
      normalStrength: 1.9,
      normalScale: 0.58,
      baseRoughness: 0.80,
    }),
    'ground_courtyard'
  );
  const berth4Ground = regMat(createBerth4WetGroundMaterial(berth4GroundTex, field('berth4').halfX));
  const sandstoneWall = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: brickTex, color: 0xe6dac4, roughness: 0.82 }), brickTex, {
      normalStrength: 2.8,
      normalScale: 0.85,
      baseRoughness: 0.82,
    }),
    'plaster_stone'
  );
  const sandstoneTrim = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: roofTileTex, color: 0xd98a64, roughness: 0.72 }), roofTileTex, {
      normalStrength: 2.6,
      normalScale: 0.82,
      baseRoughness: 0.74,
    }),
    'terracotta_roof'
  );
  const mirageWall = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: mirageWallTex, color: 0xe2c7a8, roughness: 0.80 }), mirageWallTex, {
      normalStrength: 2.7,
      normalScale: 0.82,
      baseRoughness: 0.80,
    }),
    'plaster_stone'
  );
  const warehouseWall = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: warehouseWallTex, color: 0xb0bcc4, roughness: 0.72, metalness: 0.14 }),
      warehouseWallTex,
      { normalStrength: 2.6, normalScale: 0.78, baseRoughness: 0.74 }
    ),
    'concrete_weathered'
  );
  const berth4Wall = enhanceRealisticPbr(
    attachPbrRelief(
      matte({
        map: berth4WallTex,
        color: 0xbcc4cc,
        roughness: 0.44,
        metalness: 0.34,
        envMapIntensity: 1.35,
      }),
      berth4WallTex,
      { normalStrength: 3.0, normalScale: 0.88, baseRoughness: 0.46 }
    ),
    'corrugated_metal'
  );
  const concreteBarrier = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: concreteTex, color: 0xb8bec0, roughness: 0.78, metalness: 0.06 }),
      concreteTex,
      { normalStrength: 2.4, normalScale: 0.76, baseRoughness: 0.78 }
    ),
    'concrete_weathered'
  );
  const crateWood = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: crateTex, color: 0xd4b288, roughness: 0.74 }), crateTex, {
      normalStrength: 3.1,
      normalScale: 0.88,
      baseRoughness: 0.76,
    }),
    'wood_crate'
  );
  const crateTrim = matte({ color: 0x5c422c, roughness: 0.74 });
  const containerBlue = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: containerBlueTex, color: 0xc2d4de, roughness: 0.46, metalness: 0.38, envMapIntensity: 1.32 }),
      containerBlueTex,
      { normalStrength: 3.0, normalScale: 0.90, baseRoughness: 0.48 }
    ),
    'corrugated_metal'
  );
  const containerRust = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: containerRustTex, color: 0xd8b4a4, roughness: 0.50, metalness: 0.34, envMapIntensity: 1.28 }),
      containerRustTex,
      { normalStrength: 3.0, normalScale: 0.90, baseRoughness: 0.52 }
    ),
    'corrugated_metal'
  );
  const containerOlive = enhanceRealisticPbr(
    attachPbrRelief(
      matte({ map: containerOliveTex, color: 0xb8ccb4, roughness: 0.48, metalness: 0.36, envMapIntensity: 1.28 }),
      containerOliveTex,
      { normalStrength: 3.0, normalScale: 0.90, baseRoughness: 0.50 }
    ),
    'corrugated_metal'
  );
  const mesaRock = enhanceRealisticPbr(
    matte({
      map: regTex(createSurfaceTexture('concrete', '#788476', '#525c54', 2, 2, maxAniso, 73)),
      color: 0x7e9482,
      roughness: 0.92,
      metalness: 0,
    }),
    'concrete_weathered'
  );

  const leafMap = regTex(createSurfaceTexture('meadowOuter', '#5a7e44', '#38582c', 2.2, 2.2, maxAniso, 19));
  const barkMap = regTex(createSurfaceTexture('gunWood', '#6a4e38', '#3e2c1e', 1.4, 2.6, maxAniso, 223));
  const plasterMap = regTex(createSurfaceTexture('brick', '#e2d7c2', '#94826a', 1.5, 1.5, maxAniso, 23));
  const warmMap = regTex(createSurfaceTexture('brick', '#debda0', '#8c6950', 1.5, 1.5, maxAniso, 107));

  // Sunlit coastal anime-film olive/cypress foliage & warm Mediterranean architectural plaster
  const foliageLight = enhanceRealisticPbr(matte({ map: leafMap, color: 0x92b462, roughness: 0.80, metalness: 0 }), 'foliage_organic');
  const foliageMid = enhanceRealisticPbr(matte({ map: leafMap, color: 0x5c844a, roughness: 0.84, metalness: 0 }), 'foliage_organic');
  const foliageDark = enhanceRealisticPbr(matte({ map: leafMap, color: 0x385838, roughness: 0.88, metalness: 0 }), 'foliage_organic');
  const treeTrunk = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: barkMap, color: 0x9a8470, roughness: 0.88, metalness: 0 }), barkMap, {
      normalStrength: 2.8,
      normalScale: 0.85,
      baseRoughness: 0.88,
    }),
    'wood_crate'
  );
  const roofTile = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: roofTileTex, color: 0xd87b56, roughness: 0.72 }), roofTileTex, {
      normalStrength: 2.8,
      normalScale: 0.88,
      baseRoughness: 0.74,
    }),
    'terracotta_roof'
  );

  const plasterCream = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: plasterMap, color: 0xeee4d2, roughness: 0.82 }), plasterMap, {
      normalStrength: 2.2,
      normalScale: 0.72,
      baseRoughness: 0.82,
    }),
    'plaster_stone'
  );
  const plasterWarm = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: warmMap, color: 0xe6cdb2, roughness: 0.82 }), warmMap, {
      normalStrength: 2.2,
      normalScale: 0.72,
      baseRoughness: 0.82,
    }),
    'plaster_stone'
  );
  const shutterSage = matte({ color: 0x486e62, roughness: 0.68 });
  const windowGlass = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x264858,
      emissive: 0x183848,
      emissiveIntensity: 0.24,
      roughness: 0.09,
      metalness: 0.68,
      envMapIntensity: 1.65,
    })
  );
  const terracottaRoof = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: roofTileTex, color: 0xd8744e, roughness: 0.72 }), roofTileTex, {
      normalStrength: 2.8,
      normalScale: 0.88,
      baseRoughness: 0.72,
    }),
    'terracotta_roof'
  );
  const windmillSail = matte({ color: 0xf0e4cc, roughness: 0.84, side: THREE.DoubleSide });
  const fenceWood = enhanceRealisticPbr(
    attachPbrRelief(matte({ map: crateTex, color: 0xb8946e, roughness: 0.82 }), crateTex, {
      normalStrength: 2.4,
      normalScale: 0.75,
      baseRoughness: 0.82,
    }),
    'wood_crate'
  );
  const chimneyBrick = enhanceRealisticPbr(matte({ map: roofTileTex, color: 0xc28e78, roughness: 0.86 }), 'terracotta_roof');
  const lanternGlow = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff0be,
      emissive: 0xffb84d,
      emissiveIntensity: 2.2,
      roughness: 0.18,
    })
  );
  const flowerCoral = matte({ color: 0xd4624c, roughness: 0.80 });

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

  // Interactive architecture materials (riveted burnished steampunk copper pipes & weathered steel)
  const steelBridge = regMat(
    new THREE.MeshStandardMaterial({ color: 0x8e7c64, roughness: 0.64, metalness: 0.34, envMapIntensity: 1.25 })
  );
  const copperPack = createSteampunkCopperMaterial(maxAniso);
  copperPack.textures.forEach((t) => regTex(t));
  const pipeMetal = regMat(copperPack.material);
  const ventDark = regMat(
    new THREE.MeshStandardMaterial({ color: 0x4b5e5a, roughness: 0.58, metalness: 0.42, envMapIntensity: 1.2 })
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
    berth4Ground,
    sandstoneWall,
    sandstoneTrim,
    mirageWall,
    warehouseWall,
    berth4Wall,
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
