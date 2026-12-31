import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createTerrainNoise } from './orbitalSky';
import { buildFleetUnit } from './models/exoStriderModel';
import type { TeamId } from './starlightTypes';

export interface StarlightTexturePack {
  hullPanelMap: THREE.CanvasTexture;
  hullBumpMap: THREE.CanvasTexture;
  stationDeckMap: THREE.CanvasTexture;
  noise: THREE.DataTexture;
  rock: THREE.DataTexture;
  flare: THREE.CanvasTexture;
  exhaust: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createExhaustTexture() {
  const [jet, jetCtx] = makeCanvas(8,128);
  const fade = jetCtx.createLinearGradient(0,0,0,128);
  fade.addColorStop(0,'#ffffff00');
  fade.addColorStop(.55,'#ffffff46');
  fade.addColorStop(1,'#ffffffff');
  jetCtx.fillStyle = fade;
  jetCtx.fillRect(0,0,8,128);
  const exhaust = new THREE.CanvasTexture(jet);
  return exhaust;
}

export function createStarlightTextures(maxAniso: number): StarlightTexturePack {
  // 1. Aerospace Hull Panel Albedo + Bump
  const [hullC, hCtx] = makeCanvas(512, 512);
  hCtx.fillStyle = '#c9d3df';
  hCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 1) {
    const shade = 188 + ((y * 13) % 28);
    hCtx.fillStyle = `rgba(${shade},${shade + 8},${shade + 16},0.35)`;
    hCtx.fillRect(0, y, 512, 1);
  }
  // Flowing armor seams — long diagonals and chevrons, not a square tile grid.
  hCtx.strokeStyle = 'rgba(36, 52, 74, 0.55)';
  hCtx.lineWidth = 3;
  const seams = [
    [40, 40, 470, 200],
    [30, 220, 490, 300],
    [80, 80, 250, 430],
    [430, 70, 200, 450],
    [60, 360, 460, 420],
  ];
  for (const [x0, y0, x1, y1] of seams) {
    hCtx.beginPath();
    hCtx.moveTo(x0, y0);
    hCtx.lineTo(x1, y1);
    hCtx.stroke();
  }
  hCtx.strokeStyle = 'rgba(255,255,255,0.28)';
  hCtx.lineWidth = 2;
  for (const [x0, y0, x1, y1] of seams) {
    hCtx.beginPath();
    hCtx.moveTo(x0, y0 + 5);
    hCtx.lineTo(x1, y1 + 5);
    hCtx.stroke();
  }
  const hex = (cx: number, cy: number, r: number) => {
    hCtx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 6 + (i * Math.PI) / 3;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) hCtx.moveTo(x, y);
      else hCtx.lineTo(x, y);
    }
    hCtx.closePath();
  };
  hCtx.lineWidth = 2;
  hCtx.strokeStyle = 'rgba(30, 48, 72, 0.4)';
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      hex(70 + col * 92 + (row % 2) * 46, 70 + row * 110, 28);
      hCtx.stroke();
    }
  }

  const hullPanelMap = new THREE.CanvasTexture(hullC);
  hullPanelMap.colorSpace = THREE.SRGBColorSpace;
  hullPanelMap.wrapS = hullPanelMap.wrapT = THREE.RepeatWrapping;
  hullPanelMap.anisotropy = maxAniso;

  // Bump map matching panel grooves
  const [bumpC, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#9a9a9a';
  bCtx.fillRect(0, 0, 512, 512);
  bCtx.strokeStyle = '#2a2a2a';
  bCtx.lineWidth = 5;
  for (const [x0, y0, x1, y1] of seams) {
    bCtx.beginPath();
    bCtx.moveTo(x0, y0);
    bCtx.lineTo(x1, y1);
    bCtx.stroke();
  }
  bCtx.strokeStyle = '#d8d8d8';
  bCtx.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const cx = 70 + col * 92 + (row % 2) * 46;
      const cy = 70 + row * 110;
      bCtx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + (i * Math.PI) / 3;
        const x = cx + Math.cos(a) * 28;
        const y = cy + Math.sin(a) * 28;
        if (i === 0) bCtx.moveTo(x, y);
        else bCtx.lineTo(x, y);
      }
      bCtx.closePath();
      bCtx.stroke();
    }
  }
  const hullBumpMap = new THREE.CanvasTexture(bumpC);
  hullBumpMap.wrapS = hullBumpMap.wrapT = THREE.RepeatWrapping;
  hullBumpMap.anisotropy = maxAniso;

  // 2. Orbital Station Deck Texture
  const [deckC, dCtx] = makeCanvas(512, 512);
  dCtx.fillStyle = '#1b2434';
  dCtx.fillRect(0, 0, 512, 512);
  dCtx.strokeStyle = '#2d3b52';
  dCtx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    dCtx.beginPath();
    dCtx.moveTo(i, 0);
    dCtx.lineTo(i, 512);
    dCtx.stroke();
    dCtx.beginPath();
    dCtx.moveTo(0, i);
    dCtx.lineTo(512, i);
    dCtx.stroke();
  }
  dCtx.fillStyle = '#243248';
  for (let x = 8; x < 512; x += 64) {
    for (let y = 8; y < 512; y += 64) {
      dCtx.fillRect(x, y, 48, 48);
    }
  }
  // Runway guide strip
  dCtx.fillStyle = '#38bdf8';
  dCtx.fillRect(248, 0, 16, 512);
  const stationDeckMap = new THREE.CanvasTexture(deckC);
  stationDeckMap.colorSpace = THREE.SRGBColorSpace;
  stationDeckMap.wrapS = stationDeckMap.wrapT = THREE.RepeatWrapping;
  stationDeckMap.repeat.set(3, 6);
  stationDeckMap.anisotropy = maxAniso;

  const noise = createTerrainNoise();
  const samples = new Uint8Array(noise.image.data!);
  for (let i=0; i<samples.length; i+=4) {
    const luma = Math.min(255,Math.abs(samples[i]-112)*2.2 + samples[i+2]*.23 + 57);
    samples[i] = samples[i+1] = samples[i+2] = luma;
  }
  const rock = new THREE.DataTexture(samples, 512, 512);
  rock.generateMipmaps = true;
  rock.wrapS = rock.wrapT = THREE.RepeatWrapping;
  rock.magFilter = THREE.LinearFilter;
  rock.minFilter = THREE.LinearMipmapLinearFilter;
  rock.needsUpdate = true;
  const [glow, ctx] = makeCanvas(128, 128);
  const light = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [r, a] of [[0,1],[.09,.92],[.22,.42],[.42,.13],[.75,.03],[1,0]]) {
    light.addColorStop(r, `rgba(255,255,255,${a})`);
  }
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 128, 128);
  const flare = new THREE.CanvasTexture(glow);
  const exhaust = createExhaustTexture();
  return {
    hullPanelMap, hullBumpMap, stationDeckMap, noise, rock, flare, exhaust,
    dispose: () => {
      for (const map of [hullPanelMap, hullBumpMap, stationDeckMap, noise, rock, flare, exhaust]) map.dispose();
    },
  };
}

const sharedGeo = new Map<string, THREE.BufferGeometry>();
function shared(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let cached = sharedGeo.get(key);
  if (!cached) {
    cached = build();
    sharedGeo.set(key, cached);
  }
  return cached;
}

function cyl(rt: number, rb: number, h: number, seg = 6): THREE.BufferGeometry {
  return shared(`c:${rt}:${rb}:${h}:${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}
function sph(r: number, w = 12, h = 8): THREE.BufferGeometry {
  return shared(`s:${r}:${w}:${h}`, () => new THREE.SphereGeometry(r, w, h));
}
function cone(r: number, h: number, seg = 12, open = false): THREE.BufferGeometry {
  return shared(`k:${r}:${h}:${seg}:${open ? 1 : 0}`, () => new THREE.ConeGeometry(r, h, seg, 1, open));
}
function lathe(key: string, pts: Array<[number, number]>, seg = 6): THREE.BufferGeometry {
  return shared(`${key}:${seg}`, () => {
    const geo = new THREE.LatheGeometry(
      pts.map(([x, y]) => new THREE.Vector2(x, y)),
      seg,
    );
    geo.rotateY(Math.PI / seg);
    return geo;
  });
}
function plate(key: string, draw: (s: THREE.Shape) => void, depth: number): THREE.BufferGeometry {
  return shared(key, () => {
    const shape = new THREE.Shape();
    draw(shape);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: Math.min(0.03, depth * 0.45),
      bevelSize: Math.min(0.028, depth * 0.4),
      bevelSegments: 1,
      curveSegments: 2,
    });
    geo.translate(0, 0, -depth / 2);
    return geo;
  });
}

function put(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  shadow = false,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  if (rx || ry || rz) mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  parent.add(mesh);
  return mesh;
}

export interface TransformableUnitRig {
  strike?: (cut: number, elapsed: number, rage: boolean) => void;
  updateTemperature: (barrel:number,hull:number,vent:number)=>void;
  setDetail: (near: boolean, morphT: number) => void;
  root: THREE.Group;
  muzzleLeft: THREE.Object3D;
  muzzleRight: THREE.Object3D;
  cockpitNode: THREE.Object3D;
  shieldShell: THREE.Mesh;
  applyMorph: (
    morphT: number,
    elapsed: number,
    thrust: number,
    boost: number,
    rollRad: number,
    recoil: number,
    ascend: boolean,
    descend: boolean,
    shieldRatio: number,
    skillAuraColor?: number | null,
    firing?: boolean,
  ) => void;
}

export const buildTransformableUnit = buildFleetUnit;

export interface SpaceTrooperRig {
  root: THREE.Group;
  plumeL: THREE.Mesh;
  plumeR: THREE.Mesh;
  muzzle: THREE.Object3D;
}

export function buildSpaceTrooperModel(team: TeamId, textures: StarlightTexturePack): SpaceTrooperRig {
  const root = new THREE.Group();
  const armorColor = team === 'blue' ? 0x8094ae : 0x4b404a;
  const trimColor = team === 'blue' ? 0x2563eb : 0xe11d48;
  const glowColor = team === 'blue' ? 0x38bdf8 : 0xff5733;
  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.03,
    metalness: 0.72,
    roughness: 0.26,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, metalness: 0.66, roughness: 0.3 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x10151c, metalness: 0.7, roughness: 0.42 });
  const glowMat = new THREE.MeshBasicMaterial({ color: glowColor });
  const plumeMat = new THREE.MeshBasicMaterial({
    map: textures.exhaust,
    color: glowColor,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const torso = put(
    root,
    lathe('tr-torso', [
      [0.16, -0.48],
      [0.28, -0.15],
      [0.36, 0.12],
      [0.24, 0.4],
    ]),
    armorMat,
    0,
    0.05,
    0,
    0,
    0,
    0,
    true,
  );
  torso.scale.z = 0.75;
  put(
    root,
    plate('tr-breast', (s) => {
      s.moveTo(0, 0.28);
      s.lineTo(0.22, 0.08);
      s.lineTo(0.12, -0.22);
      s.lineTo(0, -0.28);
      s.lineTo(-0.12, -0.22);
      s.lineTo(-0.22, 0.08);
    }, 0.08),
    trimMat,
    0,
    0.12,
    -0.26,
    0.4,
  );
  put(root, sph(0.06, 8, 6), glowMat, 0, 0.16, -0.32);

  const helm = put(root, sph(0.26, 14, 10), armorMat, 0, 0.62, 0, 0, 0, 0, true);
  helm.scale.set(1, 1.05, 0.9);
  put(
    root,
    plate('tr-visor', (s) => {
      s.moveTo(-0.14, 0.05);
      s.lineTo(0.14, 0.05);
      s.lineTo(0.1, -0.08);
      s.lineTo(-0.1, -0.08);
    }, 0.04),
    glowMat,
    0,
    0.62,
    -0.22,
  );

  put(root, sph(0.12, 8, 6), trimMat, -0.32, 0.28, 0);
  put(root, sph(0.12, 8, 6), trimMat, 0.32, 0.28, 0);
  put(root, cyl(0.06, 0.07, 0.36, 8), armorMat, -0.34, 0.02, -0.04);
  put(root, cyl(0.05, 0.06, 0.32, 8), darkMat, 0.36, -0.02, -0.2, 0.4);

  put(root, cyl(0.1, 0.14, 0.42, 10), trimMat, 0, 0.08, 0.28);
  put(root, cyl(0.07, 0.1, 0.18, 8), darkMat, -0.12, -0.12, 0.4, Math.PI / 2);
  put(root, cyl(0.07, 0.1, 0.18, 8), darkMat, 0.12, -0.12, 0.4, Math.PI / 2);
  const plumeGeo = cone(0.08, 0.7, 8, true);
  const plumeL = put(root, plumeGeo, plumeMat, -0.12, -0.55, 0.4, Math.PI);
  const plumeR = put(root, plumeGeo, plumeMat, 0.12, -0.55, 0.4, Math.PI);

  for (const sx of [-0.16, 0.16]) {
    put(root, cyl(0.07, 0.09, 0.46, 8), armorMat, sx, -0.62, 0.04);
    put(root, sph(0.08, 8, 6), trimMat, sx, -0.86, 0.02);
    put(root, cyl(0.06, 0.08, 0.32, 8), armorMat, sx, -1.05, 0.08);
    put(root, cone(0.09, 0.16, 6), darkMat, sx, -1.26, 0.12);
  }

  put(root, cyl(0.045, 0.055, 0.9, 8), trimMat, 0.42, 0.02, -0.55, Math.PI / 2);
  put(root, cyl(0.03, 0.03, 0.22, 6), darkMat, 0.42, 0.1, -0.42, Math.PI / 2);
  put(root, sph(0.04, 6, 5), glowMat, 0.42, 0.02, -0.98);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.56, 0.02, -1.16);
  root.add(muzzle);
  for (const side of [-1,1]) {
    put(root,cyl(.085,.15,.64),darkMat,.18*side,.08,.39);
    put(root,cyl(.115,.14,.09),glowMat,.18*side,-.21,.39);
    put(root,cyl(.1,.2,.36),armorMat,.33*side,.22,.035,0,0,side*.42);
    put(root,cyl(.05,.05,.44),glowMat,.18*side,.07,.51);
  }
  // Bake only fixed armour. Keep the exhaust and muzzle nodes animated.
  for (const mat of [armorMat, trimMat, darkMat, glowMat]) {
    const parts = root.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.material === mat);
    const geometry = shared('trooper-' + [armorMat, trimMat, darkMat, glowMat].indexOf(mat), () => {
      const pieces = parts.map(part => {
        part.updateMatrix();
        const geo = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
        return geo.applyMatrix4(part.matrix);
      });
      return mergeGeometries(pieces);
    });
    root.remove(...parts);
    root.add(new THREE.Mesh(geometry, mat));
  }
  return { root, plumeL, plumeR, muzzle };
}

export interface SpaceTrooperInstancedAssets {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  plumeGeometry: THREE.BufferGeometry;
  plumeMaterial: THREE.Material;
}

/**
 * Reuses the exact merged 3D SpaceTrooper geometries and PBR materials for high-density GPU instancing
 * of fixed/garrison NPC troopers (zero visual detail loss, 95% fewer draw calls).
 */
export function getSpaceTrooperInstancedAssets(
  team: TeamId,
  textures: StarlightTexturePack,
): SpaceTrooperInstancedAssets {
  const sample = buildSpaceTrooperModel(team, textures);
  const bakedMeshes = sample.root.children.filter(
    (o): o is THREE.Mesh =>
      o instanceof THREE.Mesh && o !== sample.plumeL && o !== sample.plumeR,
  );
  return {
    geometries: bakedMeshes.map((m) => m.geometry),
    materials: bakedMeshes.map((m) => m.material as THREE.Material),
    plumeGeometry: sample.plumeL.geometry,
    plumeMaterial: sample.plumeL.material as THREE.Material,
  };
}

