import * as THREE from 'three';
import type { TeamId, UnitSpecDef } from './starlightTypes';

export interface StarlightTexturePack {
  hullPanelMap: THREE.CanvasTexture;
  hullBumpMap: THREE.CanvasTexture;
  stationDeckMap: THREE.CanvasTexture;
  nebulaSkyMap: THREE.CanvasTexture;
  gasGiantMap: THREE.CanvasTexture;
  asteroidMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createStarlightTextures(maxAniso: number): StarlightTexturePack {
  // 1. Aerospace Hull Panel Albedo + Bump
  const [hullC, hCtx] = makeCanvas(512, 512);
  hCtx.fillStyle = '#d6dfe9';
  hCtx.fillRect(0, 0, 512, 512);

  // Subtle brushed metal grain
  for (let y = 0; y < 512; y += 2) {
    const shade = 208 + ((y * 17) % 16);
    hCtx.fillStyle = `rgb(${shade},${shade + 6},${shade + 13})`;
    hCtx.fillRect(0, y, 512, 2);
  }
  // Panel plates with subtle value contrast
  const plates = [
    [16, 16, 224, 140],
    [256, 16, 240, 140],
    [16, 172, 150, 160],
    [182, 172, 314, 160],
    [16, 348, 280, 148],
    [312, 348, 184, 148],
  ];
  plates.forEach(([x, y, w, h], idx) => {
    hCtx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(20,36,58,0.1)';
    hCtx.fillRect(x, y, w, h);
    hCtx.strokeStyle = 'rgba(24,38,56,0.52)';
    hCtx.lineWidth = 3;
    hCtx.strokeRect(x, y, w, h);
    // Corner rivets
    hCtx.fillStyle = 'rgba(32,48,68,0.55)';
    for (const rx of [x + 10, x + w - 10]) {
      for (const ry of [y + 10, y + h - 10]) {
        hCtx.beginPath();
        hCtx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        hCtx.fill();
      }
    }
  });
  // Hazard micro-stripes along bottom seam
  hCtx.fillStyle = 'rgba(30,45,66,0.35)';
  hCtx.fillRect(28, 304, 120, 14);
  hCtx.fillStyle = 'rgba(250,204,21,0.45)';
  for (let i = 0; i < 6; i++) {
    hCtx.fillRect(32 + i * 20, 306, 10, 10);
  }

  const hullPanelMap = new THREE.CanvasTexture(hullC);
  hullPanelMap.colorSpace = THREE.SRGBColorSpace;
  hullPanelMap.wrapS = hullPanelMap.wrapT = THREE.RepeatWrapping;
  hullPanelMap.anisotropy = maxAniso;

  // Bump map matching panel grooves
  const [bumpC, bCtx] = makeCanvas(512, 512);
  bCtx.fillStyle = '#b4b4b4';
  bCtx.fillRect(0, 0, 512, 512);
  plates.forEach(([x, y, w, h]) => {
    bCtx.fillStyle = '#d4d4d4';
    bCtx.fillRect(x + 2, y + 2, w - 4, h - 4);
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 4;
    bCtx.strokeRect(x, y, w, h);
  });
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

  // 3. Deep Space Nebula Sky Dome Texture
  const [skyC, sCtx] = makeCanvas(1024, 512);
  const bgGrad = sCtx.createLinearGradient(0, 0, 0, 512);
  bgGrad.addColorStop(0.0, '#030612');
  bgGrad.addColorStop(0.35, '#071127');
  bgGrad.addColorStop(0.55, '#0b1833');
  bgGrad.addColorStop(0.75, '#091024');
  bgGrad.addColorStop(1.0, '#02040a');
  sCtx.fillStyle = bgGrad;
  sCtx.fillRect(0, 0, 1024, 512);

  // Cosmic nebula clouds (diagonal galactic band)
  const nebulae: Array<[number, number, number, string]> = [
    [220, 235, 220, 'rgba(32, 114, 210, 0.24)'],
    [430, 200, 260, 'rgba(82, 68, 198, 0.20)'],
    [680, 260, 240, 'rgba(18, 152, 194, 0.22)'],
    [850, 220, 190, 'rgba(194, 88, 62, 0.14)'],
    [130, 290, 180, 'rgba(46, 178, 222, 0.16)'],
    [540, 290, 210, 'rgba(14, 165, 233, 0.14)'],
  ];
  nebulae.forEach(([x, y, r, color]) => {
    const g = sCtx.createRadialGradient(x, y, 8, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(0.6, color.replace(/0\.\d+\)/, '0.06)'));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = g;
    sCtx.beginPath();
    sCtx.arc(x, y, r, 0, Math.PI * 2);
    sCtx.fill();
  });

  // Crisp stars in sky texture
  let seed = 918273;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const starColors = ['#ffffff', '#dbeafe', '#bfdbfe', '#fde68a', '#bae6fd'];
  for (let i = 0; i < 1600; i++) {
    const sx = rand() * 1024;
    const sy = rand() * 512;
    const sr = rand() < 0.08 ? 1.8 : rand() < 0.3 ? 1.15 : 0.7;
    sCtx.fillStyle = starColors[Math.floor(rand() * starColors.length)];
    sCtx.globalAlpha = 0.45 + rand() * 0.55;
    sCtx.beginPath();
    sCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    sCtx.fill();
  }
  sCtx.globalAlpha = 1;
  const nebulaSkyMap = new THREE.CanvasTexture(skyC);
  nebulaSkyMap.colorSpace = THREE.SRGBColorSpace;
  nebulaSkyMap.anisotropy = maxAniso;

  // 4. Distant Gas Giant Planet Texture
  const [planetC, pCtx] = makeCanvas(512, 256);
  const pGrad = pCtx.createLinearGradient(0, 0, 0, 256);
  pGrad.addColorStop(0.0, '#16284c');
  pGrad.addColorStop(0.18, '#284d7e');
  pGrad.addColorStop(0.32, '#4f86b8');
  pGrad.addColorStop(0.45, '#89b8d8');
  pGrad.addColorStop(0.56, '#39689a');
  pGrad.addColorStop(0.72, '#6294bc');
  pGrad.addColorStop(0.86, '#26446f');
  pGrad.addColorStop(1.0, '#101d38');
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 40; i++) {
    const y = rand() * 256;
    const h = 2 + rand() * 7;
    pCtx.fillStyle = i % 2 === 0 ? 'rgba(219,234,254,0.12)' : 'rgba(15,23,42,0.16)';
    pCtx.fillRect(0, y, 512, h);
  }
  const gasGiantMap = new THREE.CanvasTexture(planetC);
  gasGiantMap.colorSpace = THREE.SRGBColorSpace;
  gasGiantMap.anisotropy = maxAniso;

  // 5. Asteroid Rock Texture
  const [astC, aCtx] = makeCanvas(256, 256);
  aCtx.fillStyle = '#474f5c';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 2 + rand() * 14;
    const lum = 50 + Math.floor(rand() * 58);
    aCtx.fillStyle = `rgb(${lum},${lum + 4},${lum + 10})`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }
  const asteroidMap = new THREE.CanvasTexture(astC);
  asteroidMap.colorSpace = THREE.SRGBColorSpace;
  asteroidMap.wrapS = asteroidMap.wrapT = THREE.RepeatWrapping;
  asteroidMap.anisotropy = maxAniso;

  return {
    hullPanelMap,
    hullBumpMap,
    stationDeckMap,
    nebulaSkyMap,
    gasGiantMap,
    asteroidMap,
    dispose: () => {
      hullPanelMap.dispose();
      hullBumpMap.dispose();
      stationDeckMap.dispose();
      nebulaSkyMap.dispose();
      gasGiantMap.dispose();
      asteroidMap.dispose();
    },
  };
}

function createSweptWingGeometry(style: UnitSpecDef['wingStyle']): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (style === 'swept') {
    // Forward-swept interceptor wing
    shape.moveTo(0, 0.35);
    shape.lineTo(3.4, 0.95);
    shape.lineTo(3.6, 0.25);
    shape.lineTo(0.3, -1.05);
    shape.lineTo(0, -0.8);
  } else if (style === 'sniper') {
    // Long high-aspect stabilizer wing
    shape.moveTo(0, 0.45);
    shape.lineTo(4.0, -0.35);
    shape.lineTo(3.85, -0.92);
    shape.lineTo(0.25, -0.65);
    shape.lineTo(0, -0.45);
  } else if (style === 'fortress') {
    // Broad armored fortress wing/shield plate
    shape.moveTo(0, 0.75);
    shape.lineTo(2.7, 0.45);
    shape.lineTo(2.9, -0.85);
    shape.lineTo(0.3, -1.15);
    shape.lineTo(0, -0.95);
  } else if (style === 'solaris') {
    // Multi-step angelic ace wing
    shape.moveTo(0, 0.55);
    shape.lineTo(1.8, 0.25);
    shape.lineTo(4.1, -0.65);
    shape.lineTo(3.6, -1.25);
    shape.lineTo(1.5, -0.65);
    shape.lineTo(0.2, -1.0);
  } else {
    // Balanced swept orbital wing
    shape.moveTo(0, 0.5);
    shape.lineTo(3.15, -0.35);
    shape.lineTo(2.95, -1.05);
    shape.lineTo(0.25, -0.85);
    shape.lineTo(0, -0.65);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.07, 0);
  return geo;
}

/** Shared buffers — many AI units, one geometry per primitive. */
const sharedGeo = new Map<string, THREE.BufferGeometry>();
function shared(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let cached = sharedGeo.get(key);
  if (!cached) {
    cached = build();
    sharedGeo.set(key, cached);
  }
  return cached;
}

function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `b:${w}:${h}:${d}`;
  return shared(key, () => new THREE.BoxGeometry(w, h, d));
}
function cyl(rt: number, rb: number, h: number, seg: number): THREE.BufferGeometry {
  const key = `c:${rt}:${rb}:${h}:${seg}`;
  return shared(key, () => new THREE.CylinderGeometry(rt, rb, h, seg));
}
function sph(r: number, w: number, h: number): THREE.BufferGeometry {
  const key = `s:${r}:${w}:${h}`;
  return shared(key, () => new THREE.SphereGeometry(r, w, h));
}
function tor(r: number, t: number, rs: number, ts: number): THREE.BufferGeometry {
  const key = `t:${r}:${t}:${rs}:${ts}`;
  return shared(key, () => new THREE.TorusGeometry(r, t, rs, ts));
}
function cone(r: number, h: number, seg: number, open = false): THREE.BufferGeometry {
  const key = `k:${r}:${h}:${seg}:${open ? 1 : 0}`;
  return shared(key, () => new THREE.ConeGeometry(r, h, seg, 1, open));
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
  root: THREE.Group;
  muzzleLeft: THREE.Object3D;
  muzzleRight: THREE.Object3D;
  cockpitNode: THREE.Object3D;
  shieldShell: THREE.Mesh;
  applyMorph: (
    morphT: number, // 0 = mecha, 1 = starfighter
    elapsed: number,
    thrust: number,
    boost: number,
    rollRad: number,
    recoil: number,
    ascend: boolean,
    descend: boolean,
    shieldRatio: number,
  ) => void;
}

export function buildTransformableUnit(
  spec: UnitSpecDef,
  team: TeamId,
  textures: StarlightTexturePack,
): TransformableUnitRig {
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  // Team-harmonized colors (enemy red syndicate gets crimson-graphite accents)
  const hullTint = team === 'blue' ? spec.hullColor : 0x383f4d;
  const accentTint = team === 'blue' ? spec.accentColor : 0xe11d48;
  const glowTint = team === 'blue' ? spec.glowColor : 0xff5a36;

  const hullMat = new THREE.MeshStandardMaterial({
    color: hullTint,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.07,
    metalness: 0.72,
    roughness: 0.28,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentTint,
    map: textures.hullPanelMap,
    metalness: 0.62,
    roughness: 0.32,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1a2230,
    metalness: 0.82,
    roughness: 0.42,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x0c121c,
    metalness: 0.7,
    roughness: 0.46,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: team === 'blue' ? 0x0f3b5c : 0x4c121f,
    emissive: glowTint,
    emissiveIntensity: 0.55,
    metalness: 0.15,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.92,
  });

  const glowMat = new THREE.MeshBasicMaterial({
    color: glowTint,
  });

  const plumeMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const vernierMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Main articulated body pivot (tilts horizontal when morphing into Starfighter!)
  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);

  // 1. Armored chest / fuselage — layered plates, not a single box
  const chestCore = put(chassisPivot, box(1.35, 1.42, 1.02), hullMat, 0, 0.06, 0.02, 0, 0, 0, true);

  put(chassisPivot, box(1.52, 0.22, 1.08), frameMat, 0, 0.72, 0.0);
  put(chassisPivot, box(1.58, 0.78, 0.22), accentMat, 0, 0.22, -0.58, 0.22, 0, 0, true);
  put(chassisPivot, box(0.72, 0.72, 0.08), darkMat, 0, 0.2, -0.7);
  const coreCrystal = put(chassisPivot, shared('oct:0.22', () => new THREE.OctahedronGeometry(0.22, 0)), glowMat, 0, 0.22, -0.78);
  coreCrystal.scale.set(1.2, 0.82, 0.42);
  put(chassisPivot, tor(0.34, 0.045, 8, 18), accentMat, 0, 0.22, -0.74, Math.PI / 2, 0, 0);

  // Lamellar abdomen
  put(chassisPivot, box(1.22, 0.16, 0.72), hullMat, 0, -0.42, -0.22);
  put(chassisPivot, box(1.08, 0.14, 0.66), accentMat, 0, -0.58, -0.2);
  put(chassisPivot, box(0.92, 0.12, 0.58), frameMat, 0, -0.72, -0.16);

  // Side intake scoops
  for (const sx of [-1, 1]) {
    put(chassisPivot, box(0.22, 0.55, 0.72), frameMat, sx * 0.78, 0.08, 0.08, 0, 0, sx * -0.18);
    put(chassisPivot, box(0.06, 0.28, 0.42), glowMat, sx * 0.9, 0.08, -0.02);
  }

  if (spec.wingStyle === 'swept') {
    for (const sx of [-1, 1]) {
      const canard = put(chassisPivot, box(0.85, 0.06, 0.32), accentMat, sx * 0.95, 0.35, -0.55);
      canard.rotation.z = sx * -0.35;
      canard.rotation.y = sx * 0.4;
    }
  }
  if (spec.wingStyle === 'fortress') {
    put(chassisPivot, box(1.85, 0.28, 1.15), accentMat, 0, -0.28, 0.05, 0, 0, 0, true);
    put(chassisPivot, box(0.42, 0.9, 0.28), frameMat, -0.95, 0.15, -0.35);
    put(chassisPivot, box(0.42, 0.9, 0.28), frameMat, 0.95, 0.15, -0.35);
  }

  // 2. Head + visor (mecha) and nose / canopy (ship)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.12, -0.05);
  chassisPivot.add(headGroup);

  put(headGroup, box(0.62, 0.5, 0.68), hullMat, 0, 0, 0.02, 0, 0, 0, true);
  put(headGroup, box(0.7, 0.12, 0.42), accentMat, 0, 0.18, -0.22);
  put(headGroup, box(0.36, 0.14, 0.32), frameMat, 0, -0.24, -0.16);
  put(headGroup, box(0.5, 0.16, 0.12), darkMat, 0, 0.02, -0.36);
  const visor = put(headGroup, box(0.46, 0.14, 0.08), canopyMat, 0, 0.02, -0.4);
  put(headGroup, box(0.16, 0.28, 0.22), hullMat, -0.36, -0.02, 0);
  put(headGroup, box(0.16, 0.28, 0.22), hullMat, 0.36, -0.02, 0);

  const crestL = put(headGroup, box(0.42, 0.07, 0.07), accentMat, -0.2, 0.32, -0.22);
  crestL.rotation.z = 0.42;
  const crestR = put(headGroup, box(0.42, 0.07, 0.07), accentMat, 0.2, 0.32, -0.22);
  crestR.rotation.z = -0.42;

  if (spec.wingStyle === 'sniper') {
    put(headGroup, cyl(0.035, 0.02, 0.85, 6), frameMat, 0, 0.62, 0.05);
    put(headGroup, sph(0.07, 8, 6), glowMat, 0, 1.02, 0.05);
  } else if (spec.wingStyle === 'solaris') {
    put(headGroup, tor(0.42, 0.035, 8, 20), glowMat, 0, 0.48, 0, Math.PI / 2, 0, 0);
  } else if (spec.wingStyle === 'swept') {
    const aL = put(headGroup, cyl(0.025, 0.015, 0.48, 5), accentMat, -0.18, 0.42, 0.12);
    aL.rotation.z = 0.7;
    const aR = put(headGroup, cyl(0.025, 0.015, 0.48, 5), accentMat, 0.18, 0.42, 0.12);
    aR.rotation.z = -0.7;
  } else if (spec.wingStyle !== 'fortress') {
    put(headGroup, cyl(0.03, 0.02, 0.36, 6), frameMat, 0, 0.42, -0.05);
  } else {
    put(headGroup, box(0.86, 0.16, 0.5), accentMat, 0, 0.08, 0.02);
  }

  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.55, 0.45);
  chassisPivot.add(noseGroup);

  const noseCone = put(noseGroup, shared('nose', () => new THREE.ConeGeometry(0.52, 2.15, 8)), hullMat, 0, 1.05, 0, 0, 0, 0, true);
  noseCone.scale.set(1.08, 1, 0.7);
  put(noseGroup, tor(0.4, 0.05, 6, 14), accentMat, 0, 0.15, 0, Math.PI / 2, 0, 0);
  put(noseGroup, box(0.16, 0.55, 0.08), darkMat, -0.22, 0.42, -0.28);
  put(noseGroup, box(0.16, 0.55, 0.08), darkMat, 0.22, 0.42, -0.28);

  const fighterCanopy = put(
    noseGroup,
    shared('canopy', () => new THREE.CapsuleGeometry(0.28, 0.78, 6, 10)),
    canopyMat,
    0,
    0.38,
    -0.32,
  );
  fighterCanopy.scale.set(1, 1, 0.62);

  const cockpitNode = new THREE.Object3D();
  cockpitNode.position.set(0, 0.8, -0.95);
  root.add(cockpitNode);

  // 3. Arms + weapon-specific cannons. Muzzle anchors stay on the original formula.
  const leftArm = new THREE.Group();
  leftArm.position.set(-1.12, 0.42, 0);
  chassisPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(1.12, 0.42, 0);
  chassisPivot.add(rightArm);

  const pauldronW = spec.wingStyle === 'fortress' ? 0.98 : spec.wingStyle === 'swept' ? 0.62 : 0.78;
  const barrelLen = spec.weaponStyle === 'rail' ? 2.55 : spec.weaponStyle === 'heavy' ? 1.95 : 1.7;

  const buildArm = (armGroup: THREE.Group, side: -1 | 1): THREE.Object3D => {
    put(armGroup, sph(0.28, 10, 8), frameMat, 0, 0.05, 0);
    const pauldron = put(armGroup, box(pauldronW, 0.42, 0.78), accentMat, side * 0.16, 0.22, 0, 0, 0, side * -0.12, true);
    put(armGroup, box(pauldronW * 0.72, 0.08, 0.5), glowMat, side * 0.16, 0.4, -0.08);

    put(armGroup, box(0.36, 0.62, 0.4), frameMat, side * 0.1, -0.32, 0);
    put(armGroup, sph(0.2, 8, 6), darkMat, side * 0.12, -0.62, -0.08);
    put(armGroup, box(0.46, 0.36, 0.92), hullMat, side * 0.14, -0.78, -0.38, 0, 0, 0, true);
    put(armGroup, box(0.12, 0.16, 0.7), accentMat, side * 0.36, -0.78, -0.4);

    const bx = side * 0.14;
    const by = -0.76;
    put(armGroup, box(0.58, 0.4, 0.48), frameMat, bx, by, -0.72);

    const style = spec.weaponStyle;
    if (style === 'heavy') {
      put(armGroup, cyl(0.16, 0.2, barrelLen, 10), darkMat, bx, by, -0.9 - barrelLen * 0.32, Math.PI / 2, 0, 0, true);
      put(armGroup, box(0.46, 0.36, 0.28), accentMat, bx, by, -0.95 - barrelLen * 0.78);
      put(armGroup, cyl(0.18, 0.18, 0.22, 10), frameMat, bx, by + 0.02, -0.55, 0, 0, Math.PI / 2);
    } else if (style === 'rail') {
      put(armGroup, cyl(0.06, 0.07, barrelLen, 8), darkMat, bx, by, -0.9 - barrelLen * 0.32, Math.PI / 2);
      put(armGroup, box(0.08, 0.08, barrelLen * 0.86), accentMat, bx, by + 0.16, -0.9 - barrelLen * 0.32);
      put(armGroup, box(0.08, 0.08, barrelLen * 0.86), accentMat, bx, by - 0.16, -0.9 - barrelLen * 0.32);
      put(armGroup, box(0.28, 0.22, 0.36), glowMat, bx, by + 0.18, -0.85);
    } else if (style === 'pulse') {
      put(armGroup, cyl(0.055, 0.06, barrelLen * 0.92, 8), darkMat, bx, by + 0.12, -0.88 - barrelLen * 0.28, Math.PI / 2);
      put(armGroup, cyl(0.055, 0.06, barrelLen * 0.92, 8), darkMat, bx, by - 0.12, -0.88 - barrelLen * 0.28, Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        put(armGroup, box(0.34, 0.04, 0.1), accentMat, bx, by, -0.95 - i * 0.28);
      }
    } else if (style === 'omega') {
      put(armGroup, cyl(0.08, 0.09, barrelLen, 8), darkMat, bx, by + 0.1, -0.9 - barrelLen * 0.3, Math.PI / 2);
      put(armGroup, cyl(0.08, 0.09, barrelLen, 8), darkMat, bx, by - 0.1, -0.9 - barrelLen * 0.3, Math.PI / 2);
      put(armGroup, tor(0.28, 0.04, 6, 14), glowMat, bx, by, -0.95 - barrelLen * 0.62, 0, Math.PI / 2, 0);
    } else {
      put(armGroup, cyl(0.09, 0.11, barrelLen, 8), darkMat, bx, by, -0.9 - barrelLen * 0.32, Math.PI / 2);
      for (let i = 0; i < 3; i++) {
        put(armGroup, tor(0.16, 0.028, 6, 12), glowMat, bx, by, -1.05 - i * 0.32, 0, Math.PI / 2, 0);
      }
    }

    put(armGroup, box(0.06, 0.06, barrelLen * 0.62), glowMat, bx, by + (style === 'heavy' ? 0.22 : 0.14), -0.85 - barrelLen * 0.28);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(bx, by, -0.95 - barrelLen * 0.85);
    armGroup.add(muzzle);
    return muzzle;
  };

  const muzzleLeft = buildArm(leftArm, -1);
  const muzzleRight = buildArm(rightArm, 1);

  // 4. Pelvis and legs — hips, shin guards, feet, belled nozzles
  put(chassisPivot, box(1.05, 0.36, 0.78), frameMat, 0, -0.92, 0.02);
  put(chassisPivot, box(1.28, 0.16, 0.9), accentMat, 0, -0.78, -0.02);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.48, -1.12, 0);
  chassisPivot.add(leftLeg);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.48, -1.12, 0);
  chassisPivot.add(rightLeg);

  const mainPlumes: THREE.Mesh[] = [];
  const buildLeg = (legGroup: THREE.Group, side: -1 | 1) => {
    put(legGroup, sph(0.26, 10, 8), frameMat, 0, 0.02, 0);
    put(legGroup, box(0.46, 0.82, 0.52), hullMat, 0, -0.42, 0.02, 0, 0, 0, true);
    put(legGroup, box(0.12, 0.62, 0.56), accentMat, side * 0.26, -0.42, 0.02);
    put(legGroup, box(0.5, 0.28, 0.58), accentMat, 0, -0.92, -0.16);
    put(legGroup, box(0.18, 0.16, 0.16), glowMat, 0, -0.92, -0.42);
    put(legGroup, box(0.5, 0.95, 0.62), hullMat, 0, -1.46, 0.08, 0, 0, 0, true);
    put(legGroup, box(0.42, 0.7, 0.1), accentMat, 0, -1.42, -0.26);
    put(legGroup, box(0.62, 0.14, 0.95), frameMat, 0, -2.02, 0.18);

    put(legGroup, cyl(0.2, 0.28, 0.36, 10), darkMat, 0, -2.12, 0.05);
    put(legGroup, tor(0.24, 0.035, 6, 12), glowMat, 0, -2.28, 0.05, Math.PI / 2, 0, 0);

    const plume = put(legGroup, cone(0.22, 1.7, 10, true), plumeMat, 0, -3.05, 0.05, Math.PI, 0, 0);
    mainPlumes.push(plume);

    put(legGroup, box(0.18, 0.55, 0.36), accentMat, side * 0.34, -1.35, 0.16);
    put(legGroup, box(0.06, 0.08, 0.22), glowMat, side * 0.44, -1.15, 0.16);
  };
  buildLeg(leftLeg, -1);
  buildLeg(rightLeg, 1);

  // 5. Flight pack, wings, dorsal burners
  const backpack = new THREE.Group();
  backpack.position.set(0, 0.22, 0.72);
  chassisPivot.add(backpack);

  put(backpack, box(1.05, 1.05, 0.52), frameMat, 0, 0.05, 0.02, 0, 0, 0, true);
  put(backpack, box(0.7, 0.85, 0.12), darkMat, 0, 0.05, 0.3);
  put(backpack, box(0.08, 0.55, 0.06), glowMat, -0.18, 0.08, 0.36);
  put(backpack, box(0.08, 0.55, 0.06), glowMat, 0.18, 0.08, 0.36);
  if (spec.wingStyle === 'sniper') {
    put(backpack, box(0.12, 0.55, 0.7), accentMat, 0, 0.72, 0.05);
  } else if (spec.wingStyle === 'solaris') {
    put(backpack, box(0.55, 0.12, 0.4), glowMat, 0, 0.68, 0.05);
  } else {
    put(backpack, box(0.28, 0.22, 0.28), accentMat, 0, 0.62, 0);
  }

  const wingGeo = createSweptWingGeometry(spec.wingStyle);
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.52, 0.15, 0.1);
  backpack.add(leftWingPivot);
  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.52, 0.15, 0.1);
  backpack.add(rightWingPivot);

  const rightWingMesh = new THREE.Mesh(wingGeo, hullMat);
  rightWingMesh.castShadow = true;
  rightWingPivot.add(rightWingMesh);
  const rightWingStrip = put(rightWingPivot, box(2.4, 0.06, 0.12), glowMat, 1.45, 0.08, -0.28);
  rightWingStrip.rotation.y = 0.22;
  put(rightWingPivot, box(0.08, 0.1, 0.7), frameMat, 0.9, 0.06, -0.15);
  put(rightWingPivot, box(0.08, 0.1, 0.55), frameMat, 1.7, 0.06, -0.35);
  put(rightWingPivot, cyl(0.06, 0.1, 0.55, 8), frameMat, 0.15, 0, 0.05, 0, 0, Math.PI / 2);

  const leftWingMesh = new THREE.Mesh(wingGeo, hullMat);
  leftWingMesh.scale.x = -1;
  leftWingMesh.castShadow = true;
  leftWingPivot.add(leftWingMesh);
  const leftWingStrip = put(leftWingPivot, box(2.4, 0.06, 0.12), glowMat, -1.45, 0.08, -0.28);
  leftWingStrip.rotation.y = -0.22;
  put(leftWingPivot, box(0.08, 0.1, 0.7), frameMat, -0.9, 0.06, -0.15);
  put(leftWingPivot, box(0.08, 0.1, 0.55), frameMat, -1.7, 0.06, -0.35);
  put(leftWingPivot, cyl(0.06, 0.1, 0.55, 8), frameMat, -0.15, 0, 0.05, 0, 0, Math.PI / 2);

  if (spec.wingStyle === 'solaris') {
    const subL = put(leftWingPivot, box(2.2, 0.08, 0.36), accentMat, -1.3, 0.52, 0.18);
    subL.rotation.z = -0.35;
    const subR = put(rightWingPivot, box(2.2, 0.08, 0.36), accentMat, 1.3, 0.52, 0.18);
    subR.rotation.z = 0.35;
    put(leftWingPivot, box(1.5, 0.05, 0.1), glowMat, -1.15, 0.64, 0.18);
    put(rightWingPivot, box(1.5, 0.05, 0.1), glowMat, 1.15, 0.64, 0.18);
  }

  const packPlumes: THREE.Mesh[] = [];
  for (const sx of [-0.36, 0.36]) {
    put(backpack, cyl(0.16, 0.22, 0.42, 10), darkMat, sx, -0.12, 0.38, Math.PI / 2);
    put(backpack, tor(0.2, 0.03, 6, 12), accentMat, sx, -0.12, 0.58, 0, Math.PI / 2, 0);
    const pCone = put(backpack, cone(0.18, 1.45, 10, true), plumeMat, sx, -0.12, 1.28, Math.PI / 2);
    packPlumes.push(pCone);
  }

  // 6. Vernier jets
  const ascentJet = put(root, cone(0.26, 1.15, 8, true), vernierMat, 0, -2.05, 0.4, Math.PI);
  const descentJet = put(root, cone(0.22, 1.0, 8, true), vernierMat, 0, 1.85, 0.2);

  // 7. Shield lattice
  const shieldShellMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0.0,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldShell = new THREE.Mesh(shared('shield', () => new THREE.IcosahedronGeometry(2.45, 1)), shieldShellMat);
  root.add(shieldShell);

  const applyMorph = (
    morphT: number,
    elapsed: number,
    thrust: number,
    boost: number,
    rollRad: number,
    recoil: number,
    ascend: boolean,
    descend: boolean,
    shieldRatio: number,
  ) => {
    const t = THREE.MathUtils.clamp(morphT, 0, 1);
    const invT = 1 - t;

    const floatBob = Math.sin(elapsed * 2.15) * (0.14 * invT + 0.05 * t);
    chassisPivot.position.y = floatBob;

    chassisPivot.rotation.x = -t * (Math.PI * 0.5) - thrust * 0.16 * invT;
    chassisPivot.rotation.z = rollRad;

    headGroup.scale.setScalar(1 - t * 0.65);
    headGroup.position.y = 1.12 - t * 0.42;

    noseGroup.scale.set(0.35 + t * 0.65, 0.35 + t * 0.65, 0.35 + t * 0.65);
    noseGroup.position.set(0, 0.22 + t * 0.92, 0.62 - t * 0.64);

    leftArm.position.set(-1.12 + t * 0.18, 0.42 - t * 0.28, recoil * 0.25);
    rightArm.position.set(1.12 - t * 0.18, 0.42 - t * 0.28, recoil * 0.25);
    leftArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.12;
    rightArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.12;

    leftLeg.position.x = -0.48 - t * 0.18;
    rightLeg.position.x = 0.48 + t * 0.18;
    leftLeg.rotation.x = invT * (0.12 + thrust * 0.22);
    rightLeg.rotation.x = invT * (0.12 + thrust * 0.22);

    const wingAngleZ = invT * 0.58;
    const wingSweepY = invT * 0.32;
    leftWingPivot.rotation.set(t * (Math.PI * 0.5), wingSweepY, -wingAngleZ);
    rightWingPivot.rotation.set(t * (Math.PI * 0.5), -wingSweepY, wingAngleZ);

    const flicker = 0.88 + Math.sin(elapsed * 42) * 0.12;
    const shipPlumeScale = (0.35 + thrust * 0.95 + boost * 1.35) * (0.35 + t * 0.95) * flicker;
    for (const p of mainPlumes) {
      p.visible = shipPlumeScale > 0.12;
      p.scale.set(0.85 + boost * 0.35, shipPlumeScale, 0.85 + boost * 0.35);
    }

    const packPlumeScale = (0.28 + thrust * 0.85 + boost * 1.15) * (1.0 - t * 0.4) * flicker;
    for (const p of packPlumes) {
      p.visible = packPlumeScale > 0.12;
      p.scale.set(0.8 + boost * 0.3, packPlumeScale, 0.8 + boost * 0.3);
    }

    ascentJet.visible = ascend;
    if (ascend) ascentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    descentJet.visible = descend;
    if (descend) descentJet.scale.set(1, 0.8 + flicker * 0.55, 1);

    shieldShell.rotation.y = elapsed * 0.65;
    shieldShellMat.opacity = invT * shieldRatio * 0.085;
  };

  // chestCore / visor kept so the main volumes stay referenced for readability
  void chestCore;
  void visor;

  return {
    root,
    muzzleLeft,
    muzzleRight,
    cockpitNode,
    shieldShell,
    applyMorph,
  };
}

export interface SpaceTrooperRig {
  root: THREE.Group;
  plumeL: THREE.Mesh;
  plumeR: THREE.Mesh;
  muzzle: THREE.Object3D;
}

export function buildSpaceTrooperModel(
  team: TeamId,
  textures: StarlightTexturePack,
): SpaceTrooperRig {
  const root = new THREE.Group();
  const armorColor = team === 'blue' ? 0xcad8eb : 0x3b353e;
  const trimColor = team === 'blue' ? 0x2563eb : 0xe11d48;
  const glowColor = team === 'blue' ? 0x38bdf8 : 0xff5733;

  const armorMat = new THREE.MeshStandardMaterial({
    color: armorColor,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.05,
    metalness: 0.6,
    roughness: 0.34,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    metalness: 0.55,
    roughness: 0.36,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x121820,
    metalness: 0.7,
    roughness: 0.45,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: glowColor });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  put(root, box(0.78, 0.92, 0.48), armorMat, 0, 0.02, 0, 0, 0, 0, true);
  put(root, box(0.84, 0.36, 0.16), trimMat, 0, 0.18, -0.28);
  put(root, box(0.28, 0.16, 0.06), glowMat, 0, 0.16, -0.36);
  put(root, box(0.7, 0.12, 0.52), darkMat, 0, -0.42, 0);

  put(root, sph(0.3, 12, 10), armorMat, 0, 0.74, 0, 0, 0, 0, true);
  put(root, box(0.4, 0.08, 0.16), darkMat, 0, 0.74, -0.26);
  put(root, box(0.34, 0.1, 0.06), glowMat, 0, 0.74, -0.32);
  put(root, cyl(0.02, 0.015, 0.28, 5), trimMat, 0, 1.02, 0);

  put(root, box(0.32, 0.18, 0.4), trimMat, -0.48, 0.28, 0);
  put(root, box(0.32, 0.18, 0.4), trimMat, 0.48, 0.28, 0);
  put(root, box(0.16, 0.42, 0.2), armorMat, -0.5, -0.02, -0.02);
  put(root, box(0.16, 0.38, 0.18), darkMat, 0.52, -0.08, -0.16);

  put(root, box(0.62, 0.7, 0.3), trimMat, 0, 0.06, 0.38);
  put(root, cyl(0.09, 0.12, 0.22, 8), darkMat, -0.18, -0.22, 0.5, Math.PI / 2);
  put(root, cyl(0.09, 0.12, 0.22, 8), darkMat, 0.18, -0.22, 0.5, Math.PI / 2);

  const plumeGeo = cone(0.1, 0.85, 7, true);
  const plumeL = put(root, plumeGeo, plumeMat, -0.18, -0.72, 0.5, Math.PI);
  const plumeR = put(root, plumeGeo, plumeMat, 0.18, -0.72, 0.5, Math.PI);

  for (const sx of [-0.22, 0.22]) {
    put(root, box(0.26, 0.55, 0.28), armorMat, sx, -0.78, 0.06);
    put(root, box(0.28, 0.12, 0.3), trimMat, sx, -1.02, 0.02);
    put(root, box(0.24, 0.28, 0.3), armorMat, sx, -1.22, 0.12);
    put(root, box(0.28, 0.1, 0.4), darkMat, sx, -1.38, 0.16);
  }

  put(root, box(0.12, 0.14, 0.28), darkMat, 0.5, 0.02, -0.22);
  put(root, cyl(0.05, 0.06, 0.85, 7), trimMat, 0.5, 0.0, -0.62, Math.PI / 2);
  put(root, box(0.1, 0.08, 0.22), darkMat, 0.5, 0.1, -0.48);
  put(root, box(0.08, 0.08, 0.08), glowMat, 0.5, 0.0, -1.02);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.5, 0.0, -1.12);
  root.add(muzzle);

  return { root, plumeL, plumeR, muzzle };
}
