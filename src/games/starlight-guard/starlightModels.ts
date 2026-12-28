import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createTerrainNoise } from './orbitalSky';
import { buildExoStriderUnit } from './models/exoStriderModel';
import type { TeamId, UnitSpecDef } from './starlightTypes';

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

const wingCache = new Map<string, THREE.BufferGeometry>();

function createSweptWingGeometry(style: UnitSpecDef['wingStyle']): THREE.BufferGeometry {
  const cached = wingCache.get(style);
  if (cached) return cached;
  const shape = new THREE.Shape();
  if (style === 'swept') {
    shape.moveTo(0.05, 0.22);
    shape.lineTo(0.55, 0.72);
    shape.lineTo(3.15, 1.28);
    shape.lineTo(3.45, 0.62);
    shape.lineTo(1.35, -0.08);
    shape.lineTo(0.2, -0.62);
  } else if (style === 'sniper') {
    shape.moveTo(0.04, 0.16);
    shape.lineTo(1.1, 0.28);
    shape.lineTo(4.35, -0.18);
    shape.lineTo(4.15, -0.48);
    shape.lineTo(0.85, -0.42);
    shape.lineTo(0.08, -0.22);
  } else if (style === 'fortress') {
    shape.moveTo(0.06, 0.42);
    shape.lineTo(0.9, 0.78);
    shape.lineTo(2.55, 0.28);
    shape.lineTo(2.72, -0.42);
    shape.lineTo(0.7, -0.95);
    shape.lineTo(0.05, -0.55);
  } else if (style === 'solaris') {
    shape.moveTo(0.05, 0.28);
    shape.lineTo(1.15, 0.62);
    shape.lineTo(2.35, 0.18);
    shape.lineTo(4.05, -0.72);
    shape.lineTo(3.35, -1.05);
    shape.lineTo(1.85, -0.28);
    shape.lineTo(0.95, -0.72);
    shape.lineTo(0.12, -0.38);
  } else if (style === 'exo_delta') {
    shape.moveTo(0.05, 0.34);
    shape.lineTo(0.88, 0.56);
    shape.lineTo(3.55, -0.32);
    shape.lineTo(3.18, -0.84);
    shape.lineTo(1.72, -0.26);
    shape.lineTo(0.92, -0.78);
    shape.lineTo(0.14, -0.52);
  } else {
    shape.moveTo(0.05, 0.28);
    shape.lineTo(0.7, 0.48);
    shape.lineTo(3.25, -0.22);
    shape.lineTo(2.85, -0.78);
    shape.lineTo(0.45, -0.62);
    shape.lineTo(0.06, -0.28);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.07,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -0.035, 0);
  wingCache.set(style, geo);
  return geo;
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
function tor(r: number, t: number, rs = 6, ts = 16): THREE.BufferGeometry {
  return shared(`t:${r}:${t}:${rs}:${ts}`, () => new THREE.TorusGeometry(r, t, rs, ts));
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

export function buildTransformableUnit(
  spec: UnitSpecDef,
  team: TeamId,
  textures: StarlightTexturePack,
  hero = false,
): TransformableUnitRig {
  if (spec.id === 'exoskeleton-ex09') {
    return buildExoStriderUnit(spec, team, textures, hero);
  }
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  const hullTint = team === 'blue' ? spec.hullColor : 0x3a414c;
  const accentTint = team === 'blue' ? spec.accentColor : 0xe11d48;
  const glowTint = team === 'blue' ? spec.glowColor : 0xff5a36;

  const hullMat = new THREE.MeshStandardMaterial({
    color: hullTint,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.035,
    metalness: 0.59,
    roughness: 0.32,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentTint,
    metalness: 0.72,
    roughness: 0.24,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x141a24,
    metalness: 0.88,
    roughness: 0.34,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x070b12,
    metalness: 0.6,
    roughness: 0.45,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: team === 'blue' ? 0x083044 : 0x3a1018,
    emissive: glowTint,
    emissiveIntensity: 0.85,
    metalness: 0.05,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.9,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: glowTint });
  const plumeMat = new THREE.MeshBasicMaterial({
    map: textures.exhaust,
    color: glowTint,
    transparent: true,
    opacity: 0.85,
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
  const muzzleBands = new THREE.MeshBasicMaterial({ color: glowTint, toneMapped: false });
  const radiator = new THREE.MeshBasicMaterial({ color: glowTint, toneMapped: false });

  const chassisPivot = new THREE.Group();
  root.add(chassisPivot);

  const bulky = spec.wingStyle === 'fortress' ? 1.12 : spec.wingStyle === 'swept' ? 0.9 : 1;

  // Dark spine, then a turned armor shell — narrow waist, sloped chest, not a crate.
  put(chassisPivot, cyl(0.16, 0.2, 1.55, 10), darkMat, 0, 0.02, 0.06);
  const torso = put(
    chassisPivot,
    lathe('torso', [
      [0.22, -0.82],
      [0.34, -0.48],
      [0.58, -0.05],
      [0.64, 0.28],
      [0.46, 0.62],
      [0.24, 0.86],
    ]),
    hullMat,
    0,
    0,
    0.02,
    0,
    0,
    0,
    true,
  );
  torso.scale.set(bulky, 1, 0.92);

  const breast = put(
    chassisPivot,
    plate('breast', (s) => {
      s.moveTo(0, 0.62);
      s.lineTo(0.5, 0.28);
      s.lineTo(0.58, -0.05);
      s.lineTo(0.28, -0.58);
      s.lineTo(0, -0.72);
      s.lineTo(-0.28, -0.58);
      s.lineTo(-0.58, -0.05);
      s.lineTo(-0.5, 0.28);
    }, 0.16),
    accentMat,
    0,
    0.08,
    -0.5,
    0.42,
    0,
    0,
    true,
  );
  breast.scale.set(bulky, 1, 1);

  put(chassisPivot, tor(0.2, 0.035, 8, 18), frameMat, 0, 0.18, -0.62, Math.PI / 2);
  put(chassisPivot, shared('core', () => new THREE.OctahedronGeometry(0.16, 0)), glowMat, 0, 0.18, -0.66);
  put(chassisPivot, tor(0.34, 0.028, 8, 20), glowMat, 0, 0.78, -0.02, Math.PI / 2);
  put(chassisPivot, cyl(0.2, 0.16, 0.22, 10), frameMat, 0, -0.72, 0.02);

  // Flared hip armor
  const skirt = put(
    chassisPivot,
    plate('skirt', (s) => {
      s.moveTo(-0.72, 0.12);
      s.lineTo(-0.95, -0.28);
      s.lineTo(-0.15, -0.18);
      s.lineTo(0, 0.16);
      s.lineTo(0.15, -0.18);
      s.lineTo(0.95, -0.28);
      s.lineTo(0.72, 0.12);
    }, 0.1),
    hullMat,
    0,
    -0.78,
    -0.06,
    0.5,
  );
  skirt.scale.set(bulky, 1, 1);

  const isExo = spec.wingStyle === 'exo_delta';
  if (isExo) {
    // Exposed dark hydraulic abdominal pistons & articulated collar cowl
    for (const sx of [-1, 1] as const) {
      put(chassisPivot, cyl(0.055, 0.05, 0.68, 8), frameMat, sx * 0.28, -0.32, -0.24, 0.14, 0, sx * -0.22);
      put(chassisPivot, cyl(0.04, 0.04, 0.62, 8), darkMat, sx * 0.38, -0.28, 0.08, -0.1, 0, sx * -0.16);
      // High muscular armored trapezius collar plates cradling the predator helmet
      put(
        chassisPivot,
        plate('exo-collar', (s) => {
          s.moveTo(0, 0);
          s.lineTo(0.44, 0.14);
          s.lineTo(0.56, -0.14);
          s.lineTo(0.12, -0.26);
        }, 0.18),
        hullMat,
        sx * 0.28,
        0.84,
        -0.02,
        0.18,
        sx * -0.42,
        sx * 0.24,
        true,
      );
      // Dual recessed pectoral radiator louvers
      put(chassisPivot, cyl(0.045, 0.045, 0.32, 6), darkMat, sx * 0.34, 0.3, -0.56, 0, sx * -0.32, Math.PI / 2);
      put(chassisPivot, cyl(0.022, 0.022, 0.26, 6), radiator, sx * 0.34, 0.3, -0.61, 0, sx * -0.32, Math.PI / 2);
    }
    // Segmented abdominal armor ribs over dark spine
    for (let r = 0; r < 3; r++) {
      put(chassisPivot, cyl(0.2 - r * 0.025, 0.18 - r * 0.025, 0.09, 6), hullMat, 0, -0.24 - r * 0.16, -0.32, 0, Math.PI / 6, 0);
    }
  } else if (spec.wingStyle === 'swept') {
    for (const sx of [-1, 1] as const) {
      const canard = put(
        chassisPivot,
        plate('canard', (s) => {
          s.moveTo(0, 0.05);
          s.lineTo(0.7, 0.22);
          s.lineTo(0.78, -0.02);
          s.lineTo(0.08, -0.16);
        }, 0.04),
        accentMat,
        sx * 0.55,
        0.42,
        -0.42,
      );
      canard.rotation.y = sx * 0.7;
      canard.rotation.z = sx * -0.25;
    }
  }

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.05, -0.08);
  chassisPivot.add(headGroup);

  const helmet = put(
    headGroup,
    lathe('helm', [
      [0.08, -0.3],
      [0.22, -0.16],
      [0.3, 0.02],
      [0.28, 0.2],
      [0.16, 0.36],
      [0.04, 0.44],
    ]),
    hullMat,
    0,
    0,
    0,
    0,
    0,
    0,
    true,
  );
  helmet.scale.set(1, 1, 0.86);
  put(
    headGroup,
    plate('visor', (s) => {
      s.moveTo(-0.34, 0.045);
      s.lineTo(0.34, 0.045);
      s.lineTo(0.28, -0.03);
      s.lineTo(0, -0.07);
      s.lineTo(-0.28, -0.03);
    }, 0.045),
    canopyMat,
    0,
    0.02,
    -0.28,
    -0.25,
  );
  put(headGroup, tor(0.3, 0.02, 6, 16), frameMat, 0, 0.02, -0.02, Math.PI / 2.6);

  const finL = put(
    headGroup,
    plate('fin', (s) => {
      s.moveTo(0, 0);
      s.lineTo(0.46, 0.22);
      s.lineTo(0.34, 0.02);
    }, 0.035),
    accentMat,
    -0.02,
    0.3,
    -0.08,
  );
  finL.rotation.z = 0.55;
  const finR = put(
    headGroup,
    plate('fin', (s) => {
      s.moveTo(0, 0);
      s.lineTo(0.46, 0.22);
      s.lineTo(0.34, 0.02);
    }, 0.035),
    accentMat,
    0.02,
    0.3,
    -0.08,
  );
  finR.rotation.z = -0.55;
  finR.scale.x = -1;

  if (spec.wingStyle === 'sniper') {
    put(headGroup, cyl(0.025, 0.012, 0.95, 6), frameMat, 0, 0.78, 0.02);
    put(headGroup, sph(0.06, 8, 6), glowMat, 0, 1.22, 0.02);
  } else if (spec.wingStyle === 'solaris') {
    put(headGroup, tor(0.4, 0.028, 8, 24), glowMat, 0, 0.5, 0, Math.PI / 2);
  } else if (spec.wingStyle === 'exo_delta') {
    // Low-profile forward-canted predator helmet brow + swept twin crest ears + cyan optic slits
    helmet.scale.set(0.95, 0.92, 1.06);
    headGroup.position.set(0, 0.98, -0.14);
    for (const sx of [-1, 1] as const) {
      const ear = put(
        headGroup,
        plate('exo-ear', (s) => {
          s.moveTo(0, 0);
          s.lineTo(0.14, 0.52);
          s.lineTo(0.03, 0.56);
          s.lineTo(-0.08, 0.06);
        }, 0.035),
        hullMat,
        sx * 0.22,
        0.18,
        0.04,
        -0.42,
        sx * -0.22,
        sx * -0.28,
      );
      ear.scale.x = sx;
      put(headGroup, cyl(0.018, 0.018, 0.14, 6), glowMat, sx * 0.11, 0.04, -0.32, 0, sx * -0.25, Math.PI / 2 + sx * 0.22);
    }
  } else if (spec.wingStyle === 'swept') {
    const aL = put(headGroup, cyl(0.02, 0.01, 0.42, 5), accentMat, -0.16, 0.42, 0.06);
    aL.rotation.z = 0.85;
    const aR = put(headGroup, cyl(0.02, 0.01, 0.42, 5), accentMat, 0.16, 0.42, 0.06);
    aR.rotation.z = -0.85;
  } else if (spec.wingStyle === 'fortress') {
    put(headGroup, tor(0.36, 0.05, 6, 14), accentMat, 0, 0.05, 0, Math.PI / 2);
  }

  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.55, 0.45);
  chassisPivot.add(noseGroup);
  const nose = put(noseGroup, cone(0.42, 2.05, 14), hullMat, 0, 1.02, 0, 0, 0, 0, true);
  nose.scale.set(1.15, 1, 0.62);
  put(noseGroup, tor(0.36, 0.04, 6, 16), accentMat, 0, 0.12, 0, Math.PI / 2);
  const canopy = put(noseGroup, shared('canopy', () => new THREE.CapsuleGeometry(0.24, 0.7, 6, 12)), canopyMat, 0, 0.32, -0.22);
  canopy.scale.set(1.05, 1, 0.55);
  canopy.rotation.z = Math.PI / 2;

  const cockpitNode = new THREE.Object3D();
  cockpitNode.position.set(0, 0.8, -0.95);
  root.add(cockpitNode);

  const leftArm = new THREE.Group();
  leftArm.position.set(-1.05, 0.48, 0);
  chassisPivot.add(leftArm);
  const rightArm = new THREE.Group();
  rightArm.position.set(1.05, 0.48, 0);
  chassisPivot.add(rightArm);

  const barrelLen =
    spec.weaponStyle === 'laser_emp'
      ? 2.45
      : spec.weaponStyle === 'gatling_shield'
        ? 2.05
        : spec.weaponStyle === 'prism_array'
          ? 2.15
          : spec.weaponStyle === 'rail_carbine'
            ? 2.18
            : 1.75;
  const pauldronScale =
    spec.wingStyle === 'fortress'
      ? 1.28
      : spec.wingStyle === 'exo_delta'
        ? 1.14
        : spec.wingStyle === 'swept'
          ? 0.82
          : 1;

  const holoShieldMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const bladeEdgeMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fins: THREE.Mesh[] = [];
  const cold = new THREE.Color(glowTint),
    hot = new THREE.Color(0xff3c0b),
    coolant = new THREE.Color(0xd3fffc);
  const updateTemperature = (barrel: number, hull: number, vent: number) => {
    const heat = THREE.MathUtils.smoothstep(barrel, 0.2, 1);
    muzzleBands.color.copy(cold).lerp(hot, heat).lerp(coolant, vent);
    radiator.color
      .copy(cold)
      .lerp(hot, THREE.MathUtils.smoothstep(hull, 0.32, 0.95))
      .lerp(coolant, vent);
    for (const fin of fins) fin.rotation.x = -0.12 - 0.72 * Math.max(hull, vent);
    plumeMat.color.copy(radiator.color);
  };
  const rotaryGroups: THREE.Group[] = [];
  const empRings: THREE.Mesh[] = [];
  const gyroWheels: THREE.Group[] = [];

  const buildArm = (armGroup: THREE.Group, side: -1 | 1): THREE.Object3D => {
    put(armGroup, sph(0.22, 12, 8), darkMat, 0, 0.02, 0);
    const pauldron = put(
      armGroup,
      plate('pauldron', (s) => {
        s.moveTo(-0.05, 0.22);
        s.lineTo(0.62, 0.34);
        s.lineTo(0.95, 0.02);
        s.lineTo(0.72, -0.28);
        s.lineTo(0.12, -0.22);
        s.lineTo(-0.08, 0.02);
      }, 0.42),
      accentMat,
      side * 0.18,
      0.16,
      0,
      0.15,
      side * -0.4,
      side * -0.15,
      true,
    );
    pauldron.scale.set(pauldronScale, pauldronScale, 1);

    put(armGroup, cyl(0.11, 0.15, 0.58, 10), frameMat, side * 0.08, -0.36, 0.02);
    put(
      armGroup,
      lathe('upper', [
        [0.12, -0.28],
        [0.2, -0.08],
        [0.18, 0.16],
        [0.12, 0.28],
      ]),
      hullMat,
      side * 0.1,
      -0.34,
      0,
    );
    put(armGroup, sph(0.15, 10, 8), darkMat, side * 0.12, -0.66, -0.06);
    const forearm = put(armGroup, cyl(0.12, 0.16, 0.78, 10), hullMat, side * 0.14, -0.74, -0.48, Math.PI / 2, 0, 0, true);
    forearm.scale.z = 1;
    put(armGroup, cyl(0.07, 0.09, 0.55, 8), accentMat, side * 0.14, -0.62, -0.5, Math.PI / 2);

    const bx = side * 0.14;
    const by = -0.76;
    const style = spec.weaponStyle;

    if (style === 'gatling_shield') {
      if (side === 1) {
        // Right arm: 6-Barrel Rotary Gatling Autocannon + Drum Magazine
        const rotary = new THREE.Group();
        rotary.position.set(bx, by, -1.08);
        armGroup.add(rotary);
        rotaryGroups.push(rotary);
        for (let b = 0; b < 6; b++) {
          const ang = (b * Math.PI * 2) / 6;
          put(rotary, cyl(0.036, 0.038, barrelLen * 0.92, 6), darkMat, Math.cos(ang) * 0.14, Math.sin(ang) * 0.14, -barrelLen * 0.28, Math.PI / 2);
        }
        put(rotary, tor(0.18, 0.03, 6, 14), accentMat, 0, 0, -barrelLen * 0.52);
        put(rotary, tor(0.18, 0.028, 6, 14), glowMat, 0, 0, -barrelLen * 0.12);
        put(armGroup, cyl(0.28, 0.28, 0.55, 12), frameMat, bx + 0.24, by - 0.18, -0.82, 0, 0, Math.PI / 2);
      } else {
        // Left arm: Heavy Curved Holographic Tower Shield + Secondary Autocannon
        const shieldFrame = put(
          armGroup,
          plate('tower-shield', (s) => {
            s.moveTo(-0.58, 1.05);
            s.lineTo(0.58, 1.05);
            s.lineTo(0.72, 0.2);
            s.lineTo(0.45, -1.05);
            s.lineTo(0, -1.28);
            s.lineTo(-0.45, -1.05);
            s.lineTo(-0.72, 0.2);
          }, 0.12),
          accentMat,
          bx - 0.36,
          by + 0.08,
          -0.68,
          0,
          Math.PI / 2.2,
          0,
          true,
        );
        shieldFrame.scale.set(0.95, 0.92, 1);
        const shieldField = put(
          armGroup,
          plate('tower-field', (s) => {
            s.moveTo(-0.5, 0.96);
            s.lineTo(0.5, 0.96);
            s.lineTo(0.62, 0.18);
            s.lineTo(0.38, -0.94);
            s.lineTo(0, -1.14);
            s.lineTo(-0.38, -0.94);
            s.lineTo(-0.62, 0.18);
          }, 0.03),
          holoShieldMat,
          bx - 0.44,
          by + 0.08,
          -0.7,
          0,
          Math.PI / 2.2,
          0,
        );
        shieldField.scale.set(0.95, 0.92, 1);
        put(armGroup, cyl(0.08, 0.1, barrelLen * 0.72, 8), darkMat, bx, by, -1.0 - barrelLen * 0.2, Math.PI / 2);
      }
    } else if (style === 'blade_smg') {
      // Twin High-Frequency Plasma Energy Blades + Rapid Sub-Cannons
      const bladeGeo = plate('plasma-blade', (s) => {
        s.moveTo(0, 0.08);
        s.lineTo(0.24, 0.12);
        s.lineTo(2.35, 0.04);
        s.lineTo(2.75, -0.14);
        s.lineTo(0.22, -0.18);
        s.lineTo(0, -0.08);
      }, 0.045);
      const blade = put(armGroup, bladeGeo, bladeEdgeMat, bx + side * 0.16, by + 0.14, -0.68, 0, Math.PI / 2, 0);
      blade.scale.set(1, 0.85, 1);
      put(armGroup, cyl(0.09, 0.11, 0.42, 8), accentMat, bx + side * 0.16, by + 0.14, -0.68, Math.PI / 2);
      // Compact rapid-fire twin rotary dart barrels under the blade
      put(armGroup, cyl(0.045, 0.052, barrelLen * 0.78, 8), darkMat, bx, by - 0.08, -0.9 - barrelLen * 0.22, Math.PI / 2);
      put(armGroup, cyl(0.045, 0.052, barrelLen * 0.78, 8), darkMat, bx, by - 0.2, -0.9 - barrelLen * 0.22, Math.PI / 2);
      put(armGroup, tor(0.13, 0.02, 5, 12), glowMat, bx, by - 0.14, -1.22);
    } else if (style === 'laser_emp') {
      if (side === 1) {
        // Right arm: Phased Continuous Laser Lance with Focusing Coils
        put(armGroup, cyl(0.055, 0.075, barrelLen, 10), darkMat, bx, by, -0.98 - barrelLen * 0.3, Math.PI / 2);
        put(armGroup, cyl(0.032, 0.032, barrelLen * 0.94, 6), accentMat, bx, by + 0.14, -0.98 - barrelLen * 0.3, Math.PI / 2);
        put(armGroup, cyl(0.032, 0.032, barrelLen * 0.94, 6), accentMat, bx, by - 0.14, -0.98 - barrelLen * 0.3, Math.PI / 2);
        for (let r = 0; r < 4; r++) {
          put(armGroup, tor(0.15 - r * 0.015, 0.022, 6, 16), glowMat, bx, by, -1.05 - r * 0.46);
        }
      } else {
        // Left arm: Quantum EMP Disruptor Wave Emitter Dish + Secondary Laser
        put(armGroup, cyl(0.05, 0.06, barrelLen * 0.72, 8), darkMat, bx, by, -0.95 - barrelLen * 0.2, Math.PI / 2);
        const dish = put(armGroup, cone(0.42, 0.32, 12, true), accentMat, bx - 0.12, by + 0.06, -1.18, -Math.PI / 2);
        dish.scale.set(1, 1, 1);
        const empR1 = put(armGroup, tor(0.32, 0.025, 6, 18), glowMat, bx - 0.12, by + 0.06, -1.36);
        const empR2 = put(armGroup, tor(0.2, 0.02, 6, 16), holoShieldMat, bx - 0.12, by + 0.06, -1.54);
        empRings.push(empR1, empR2);
      }
    } else if (style === 'prism_array') {
      // Twin Solaris Prism Laser Cannons + Wing/Arm Floating Blade Fins
      put(armGroup, cyl(0.065, 0.08, barrelLen, 10), darkMat, bx, by + 0.1, -0.95 - barrelLen * 0.26, Math.PI / 2);
      put(armGroup, cyl(0.065, 0.08, barrelLen, 10), darkMat, bx, by - 0.1, -0.95 - barrelLen * 0.26, Math.PI / 2);
      put(armGroup, tor(0.26, 0.035, 8, 18), glowMat, bx, by, -0.95 - barrelLen * 0.52);
      put(armGroup, tor(0.19, 0.025, 6, 14), accentMat, bx, by, -0.95 - barrelLen * 0.78);
      const finBlade = put(
        armGroup,
        plate('fin-blade', (s) => {
          s.moveTo(0, 0.06);
          s.lineTo(1.5, 0.12);
          s.lineTo(1.8, -0.06);
          s.lineTo(0.1, -0.1);
        }, 0.035),
        bladeEdgeMat,
        bx + side * 0.28,
        by + 0.18,
        -0.72,
        0,
        Math.PI / 2,
        0,
      );
      finBlade.scale.set(1, 0.9, 1);
    } else if (style === 'rail_carbine') {
      // EX-09 Original Arsenal: Right Twin-Rail Electromagnetic Accelerator Carbine + Left Hydraulic Claw & Kinetic Fin
      if (side === 1) {
        // Upper ceramic rail shroud + twin parallel dark electromagnetic rails + glowing capacitor spine
        put(armGroup, cyl(0.052, 0.06, barrelLen * 0.96, 8), darkMat, bx, by + 0.075, -0.95 - barrelLen * 0.28, Math.PI / 2, 0, 0, true);
        put(armGroup, cyl(0.052, 0.06, barrelLen * 0.96, 8), darkMat, bx, by - 0.075, -0.95 - barrelLen * 0.28, Math.PI / 2, 0, 0, true);
        put(armGroup, cyl(0.026, 0.026, barrelLen * 0.88, 6), muzzleBands, bx, by, -0.98 - barrelLen * 0.28, Math.PI / 2);
        put(
          armGroup,
          plate('rail-shroud', (s) => {
            s.moveTo(0, 0.14);
            s.lineTo(1.55, 0.09);
            s.lineTo(1.75, -0.02);
            s.lineTo(0.12, -0.06);
          }, 0.24),
          hullMat,
          bx,
          by + 0.14,
          -0.78,
          0,
          Math.PI / 2,
          0,
          true,
        );
        for (let r = 0; r < 3; r++) {
          put(armGroup, tor(0.15, 0.022, 6, 12), accentMat, bx, by, -1.08 - r * 0.44);
        }
      } else {
        // Left forearm: compact sub-rail emitter + swept wrist kinetic stabilizer fin + articulated dark manipulator claws
        put(armGroup, cyl(0.048, 0.056, barrelLen * 0.72, 8), darkMat, bx, by, -0.92 - barrelLen * 0.22, Math.PI / 2);
        put(armGroup, cyl(0.022, 0.022, barrelLen * 0.65, 6), glowMat, bx, by + 0.07, -0.92 - barrelLen * 0.22, Math.PI / 2);
        put(
          armGroup,
          plate('wrist-fin', (s) => {
            s.moveTo(0, 0.06);
            s.lineTo(0.76, 0.34);
            s.lineTo(0.88, 0.1);
            s.lineTo(0.12, -0.14);
          }, 0.06),
          hullMat,
          bx - 0.24,
          by + 0.1,
          -0.64,
          0,
          Math.PI / 2,
          0.26,
          true,
        );
        put(armGroup, cyl(0.018, 0.018, 0.56, 6), accentMat, bx - 0.26, by + 0.18, -0.68, Math.PI / 2);
        for (let c = -1; c <= 1; c++) {
          put(armGroup, cone(0.032, 0.26, 5), frameMat, bx + c * 0.08, by - 0.08, -1.02, -Math.PI / 2.2);
        }
      }
    } else {
      // autocannon (MK-I): Right Twin Pulse Autocannon + Left Hex Nano-Buckler Shield & Pulse Emitter
      if (side === 1) {
        put(armGroup, cyl(0.06, 0.075, barrelLen * 0.96, 8), darkMat, bx - 0.08, by, -0.95 - barrelLen * 0.26, Math.PI / 2, 0, 0, true);
        put(armGroup, cyl(0.06, 0.075, barrelLen * 0.96, 8), darkMat, bx + 0.08, by, -0.95 - barrelLen * 0.26, Math.PI / 2, 0, 0, true);
        for (let i = 0; i < 3; i++) {
          put(armGroup, tor(0.16, 0.02, 6, 14), glowMat, bx, by, -1.1 - i * 0.34);
        }
      } else {
        put(armGroup, cyl(0.065, 0.08, barrelLen * 0.82, 8), darkMat, bx, by, -0.95 - barrelLen * 0.22, Math.PI / 2);
        // Hexagonal Nano-Shield on left forearm
        put(armGroup, tor(0.56, 0.045, 6, 6), accentMat, bx - 0.28, by + 0.06, -0.68, 0, Math.PI / 2.2);
        put(armGroup, cyl(0.52, 0.52, 0.04, 6), holoShieldMat, bx - 0.32, by + 0.06, -0.68, 0, 0, Math.PI / 2);
      }
    }

    if (hero) {
      // Weapon-specific ceramic jackets, heat sinks and focusing apertures.
      const sleeve = new THREE.Group();
      sleeve.position.set(bx, by, -0.95 - barrelLen * 0.85);
      armGroup.add(sleeve);
      const axial = (r: number, length: number, z: number, mat: THREE.Material, x = 0, y = 0, n = 10) =>
        put(sleeve, cyl(r, r, length, n), mat, x, y, z, Math.PI / 2);
      if (style === 'gatling_shield' && side === 1) {
        rotaryGroups.push(sleeve);
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          axial(0.057, 0.19, 0.093, muzzleBands, 0.14 * Math.cos(a), 0.14 * Math.sin(a), 6);
        }
        for (const z of [0.22, 0.59, 1.14]) put(sleeve, tor(0.205, 0.043, 5, 12), frameMat, 0, 0, z);
        axial(0.235, 0.37, 1.33, hullMat);
      } else if (style === 'blade_smg') {
        for (const y of [-0.08, -0.2]) axial(0.073, 0.59, 0.29, frameMat, 0, y);
        for (const y of [-0.08, -0.2]) axial(0.063, 0.08, 0.03, muzzleBands, 0, y);
        put(sleeve, cyl(0.027, 0.014, 2.49, 6), muzzleBands, side * 0.17, 0.24, 0.31, Math.PI / 2);
      } else if (style === 'laser_emp') {
        for (let i = 0; i < 3; i++) {
          const coil = put(
            sleeve,
            tor(0.18 + i * 0.044, 0.021, 5, 16),
            i === 1 ? accentMat : muzzleBands,
            0,
            0,
            0.09 + 0.17 * i,
          );
          empRings.push(coil);
        }
        axial(0.097, 0.67, 0.34, frameMat);
        put(sleeve, sph(0.082), muzzleBands, 0, 0, -0.02);
      } else if (style === 'prism_array') {
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3;
          const optic = put(
            sleeve,
            cone(0.095, 0.73, 4),
            muzzleBands,
            0.22 * Math.cos(a),
            0.22 * Math.sin(a),
            0.31,
            -Math.PI / 2,
          );
          optic.rotation.z = a;
        }
        put(sleeve, tor(0.296, 0.039, 5, 6), hullMat, 0, 0, 0.62);
      } else {
        for (const x of [-0.086, 0.086]) {
          axial(0.09, 0.44, 0.23, frameMat, x);
          axial(0.092, 0.048, 0.09, muzzleBands, x);
        }
        axial(0.198, 0.37, 0.54, hullMat);
        axial(0.206, 0.05, 0.74, accentMat);
      }
    }
    const muzzle = new THREE.Object3D();
    muzzle.position.set(bx, by, -0.95 - barrelLen * 0.85);
    armGroup.add(muzzle);
    return muzzle;
  };

  const muzzleLeft = buildArm(leftArm, -1);
  const muzzleRight = buildArm(rightArm, 1);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.42, -0.95, 0);
  chassisPivot.add(leftLeg);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.42, -0.95, 0);
  chassisPivot.add(rightLeg);

  const jets: THREE.Sprite[] = [];
  const mainPlumes: THREE.Mesh[] = [];
  const buildLeg = (legGroup: THREE.Group, side: -1 | 1) => {
    put(legGroup, sph(0.2, 12, 8), darkMat, 0, 0.02, 0);
    put(legGroup, cyl(0.09, 0.11, 0.72, 8), darkMat, 0, -0.42, 0.02);
    const thigh = put(
      legGroup,
      lathe('thigh', [
        [0.14, -0.62],
        [0.26, -0.38],
        [0.3, -0.08],
        [0.18, 0.16],
      ]),
      hullMat,
      0,
      -0.12,
      0,
      0,
      0,
      0,
      true,
    );
    thigh.scale.set(bulky * 0.95, 1, 0.86);
    put(legGroup, tor(0.2, 0.045, 6, 12), accentMat, 0, -0.78, -0.04, Math.PI / 2);
    put(legGroup, sph(0.08, 8, 6), glowMat, 0, -0.78, -0.22);
    put(
      legGroup,
      lathe('shin', [
        [0.12, -0.62],
        [0.22, -0.28],
        [0.2, 0.08],
        [0.13, 0.28],
      ]),
      hullMat,
      0,
      -1.15,
      0.04,
      0,
      0,
      0,
      true,
    );
    const boot = put(
      legGroup,
      plate('boot', (s) => {
        s.moveTo(-0.28, 0.18);
        s.lineTo(0.28, 0.18);
        s.lineTo(0.34, -0.02);
        s.lineTo(0.22, -0.22);
        s.lineTo(-0.22, -0.22);
        s.lineTo(-0.34, -0.02);
      }, 0.72),
      frameMat,
      0,
      -1.78,
      0.12,
      0.35,
    );
    boot.scale.x = bulky;
    put(legGroup, cyl(0.16, 0.24, 0.28, 12), darkMat, 0, -1.92, -0.02);
    put(legGroup, tor(0.2, 0.03, 6, 14), glowMat, 0, -2.04, -0.02, Math.PI / 2);
    const plume = put(legGroup, cone(0.18, 1.55, 12, true), plumeMat, 0, -2.85, -0.02, Math.PI);
    mainPlumes.push(plume);
    if (hero) {
      const jet = new THREE.Sprite(new THREE.SpriteMaterial({
        map: textures.flare, color: glowTint, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      jet.position.set(0,-2.3,.21);
      legGroup.add(jet);
      jets.push(jet);
      const guard = put(legGroup, plate('calf-guard', s => {
        s.moveTo(-.26,.48); s.lineTo(.26,.48); s.lineTo(.2,-.28);
        s.lineTo(0,-.5); s.lineTo(-.2,-.28);
      }, .08), accentMat, 0,-1.28,.24);
      guard.rotation.x = -.08;
      for (const h of [-1.05,-1.19,-1.33]) put(legGroup, cyl(.03,.03,.35), frameMat,0,h,.35,0,0,Math.PI/2);
    }
    if (isExo) {
      // Exposed inner-thigh dark hydraulic piston & signature twin ankle gyro-roller thruster wheels
      put(legGroup, cyl(0.045, 0.045, 0.68, 8), frameMat, -side * 0.16, -0.34, -0.06, 0.06, 0, side * 0.12);
      put(legGroup, cyl(0.04, 0.04, 0.58, 8), darkMat, side * 0.18, -1.18, 0.14);
      for (const wx of [-0.26, 0.26]) {
        const wheel = new THREE.Group();
        wheel.position.set(wx, -1.8, 0.12);
        legGroup.add(wheel);
        gyroWheels.push(wheel);
        put(wheel, tor(0.22, 0.055, 8, 16), darkMat, 0, 0, 0, 0, Math.PI / 2);
        put(wheel, cyl(0.14, 0.14, 0.07, 10), frameMat, 0, 0, 0, 0, 0, Math.PI / 2);
        put(wheel, tor(0.14, 0.018, 6, 14), glowMat, 0, 0, 0, 0, Math.PI / 2);
      }
    }
    put(legGroup, cyl(0.05, 0.07, 0.36, 8), accentMat, side * 0.28, -1.2, 0.08);
  };
  buildLeg(leftLeg, -1);
  buildLeg(rightLeg, 1);

  const backpack = new THREE.Group();
  backpack.position.set(0, 0.28, 0.62);
  chassisPivot.add(backpack);
  put(
    backpack,
    lathe('pack', [
      [0.18, -0.45],
      [0.42, -0.1],
      [0.4, 0.28],
      [0.2, 0.5],
    ]),
    frameMat,
    0,
    0.05,
    0.08,
    0,
    0,
    0,
    true,
  );
  put(backpack, cyl(0.06, 0.06, 0.7, 8), glowMat, -0.16, 0.05, 0.28);
  put(backpack, cyl(0.06, 0.06, 0.7, 8), glowMat, 0.16, 0.05, 0.28);
  if (spec.wingStyle === 'sniper') {
    put(backpack, cyl(0.04, 0.08, 0.7, 6), accentMat, 0, 0.72, 0.05);
  } else if (spec.wingStyle === 'solaris') {
    put(backpack, tor(0.34, 0.03, 6, 16), glowMat, 0, 0.62, 0.05, Math.PI / 3);
  }

  const wingGeo = createSweptWingGeometry(spec.wingStyle);
  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.42, 0.18, 0.12);
  backpack.add(leftWingPivot);
  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.42, 0.18, 0.12);
  backpack.add(rightWingPivot);

  const rightWingMesh = new THREE.Mesh(wingGeo, hullMat);
  rightWingMesh.castShadow = true;
  rightWingPivot.add(rightWingMesh);
  const leftWingMesh = new THREE.Mesh(wingGeo, hullMat);
  leftWingMesh.scale.x = -1;
  leftWingMesh.castShadow = true;
  leftWingPivot.add(leftWingMesh);
  // Inlaid swept vanes and luminous navigation strips follow the folding wings.
  for (const side of [-1, 1]) {
    const pivot = side < 0 ? leftWingPivot : rightWingPivot;
    const vane = new THREE.Group();
    vane.scale.x = side;
    pivot.add(vane);
    const blade = put(vane, wingGeo, accentMat, .31, .061, .02);
    blade.scale.set(.71, .47, .59);
    const rail = put(vane, wingGeo, frameMat, .43, .09, .04);
    rail.scale.set(.54, .32, .32);
    const light = put(vane, wingGeo, glowMat, .65, .11, .04);
    light.scale.set(.38, .22, .10);
    if (hero) {
      const fin = put(vane, wingGeo, hullMat, .23, -.28, .33);
      fin.scale.set(.68,.78,.58);
      fin.rotation.z = -.38;
      const stripe = put(vane, wingGeo, accentMat, .24, -.32, .39);
      stripe.scale.set(.57,.8,.44);
      stripe.rotation.z = -.38;
      const tip = put(vane, wingGeo, frameMat, .12, -.15, .43);
      tip.scale.set(.84, .46, .55);
      tip.rotation.z = -.65;
      const edge = put(vane, wingGeo, glowMat, .25, -.126, .44);
      edge.scale.set(.65, .32, .09);
      edge.rotation.z = -.65;
      for (let i=0;i<3;i++) {
        const slash = put(vane, cyl(.024,.024,.36), i===0 ? glowMat : frameMat, .77+i*.1,.088,-.15, Math.PI/2);
        slash.rotation.y = -.25;
      }
    }
  }

  if (spec.wingStyle === 'solaris') {
    const subGeo = plate('subwing', (s) => {
      s.moveTo(0, 0.08);
      s.lineTo(2.1, 0.28);
      s.lineTo(1.85, -0.08);
      s.lineTo(0.1, -0.12);
    }, 0.05);
    const subL = put(leftWingPivot, subGeo, accentMat, -1.15, 0.42, 0.12);
    subL.rotation.z = -0.4;
    const subR = put(rightWingPivot, subGeo, accentMat, 1.15, 0.42, 0.12);
    subR.rotation.z = 0.4;
  }

  if (hero)
    for (const side of [-1, 1]) {
      const sink = put(backpack, cyl(0.14, 0.12, 0.82, 6), frameMat, side * 0.5, 0.05, 0.35);
      sink.scale.z = 0.7;
      for (let i = 0; i < 5; i++) {
        const fin = put(
          backpack,
          plate(
            'radiator',
            (s) => {
              s.moveTo(-0.105, 0);
              s.lineTo(0.105, 0);
              s.lineTo(0.082, 0.066);
              s.lineTo(-0.082, 0.066);
            },
            0.08,
          ),
          radiator,
          side * 0.5,
          -0.24 + i * 0.13,
          0.46,
        );
        fins.push(fin);
      }
    }
  const packPlumes: THREE.Mesh[] = [];
  const turbines = new THREE.Group();
  backpack.add(turbines);
  for (const sx of [-0.28, 0.28]) {
    put(turbines, cyl(0.12, 0.2, 0.36, 12), darkMat, sx, -0.18, 0.32, Math.PI / 2);
    put(turbines, tor(0.16, 0.025, 6, 14), accentMat, sx, -0.18, 0.5, 0, 0);
    put(turbines, cyl(.125,.125,.04,16), glowMat,sx,-.18,.525,Math.PI / 2);
    if (hero) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: textures.flare, color: glowTint, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      glow.position.set(sx, -.18, .66);
      glow.scale.set(1.55, 1.25, 1);
      turbines.add(glow);
    }
    packPlumes.push(put(turbines, cone(0.15, 1.35, 12, true), plumeMat, sx, -0.18, 1.15, Math.PI / 2));
  }

  const ascentJet = put(root, cone(0.22, 1.05, 10, true), vernierMat, 0, -2.15, 0.35, Math.PI);
  const descentJet = put(root, cone(0.18, 0.9, 10, true), vernierMat, 0, 1.7, 0.15);

  const shieldShellMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldShell = new THREE.Mesh(shared('shield', () => new THREE.IcosahedronGeometry(2.55, 1)), shieldShellMat);
  root.add(shieldShell);

  let lastShield = 1;
  let hitTime = -10;
  let lastPoseTime=0;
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
    skillAuraColor: number | null = null,
  ) => {
    const t = THREE.MathUtils.clamp(morphT, 0, 1);
    const invT = 1 - t;
    const floatBob = Math.sin(elapsed * 2.15) * (0.14 * invT + 0.05 * t);
    chassisPivot.position.y = floatBob;
    chassisPivot.rotation.x = -t * (Math.PI * 0.5) - thrust * 0.16 * invT;
    chassisPivot.rotation.z = rollRad;

    headGroup.scale.setScalar(1 - t * 0.65);
    headGroup.position.y = 1.05 - t * 0.42;

    noseGroup.scale.set(0.35 + t * 0.65, 0.35 + t * 0.65, 0.35 + t * 0.65);
    noseGroup.position.set(0, 0.22 + t * 0.92, 0.62 - t * 0.64);

    leftArm.position.set(-1.05 + t * 0.16, 0.48 - t * 0.22, recoil * 0.22);
    rightArm.position.set(1.05 - t * 0.16, 0.48 - t * 0.22, recoil * 0.22);
    leftArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.1;
    rightArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.1;

    // Spin rotary gatling barrels when firing, spin EX-09 ankle gyro-wheels, & pulse EMP rings
    const stepDt = Math.min(0.05, Math.max(0, elapsed - lastPoseTime));
    for (const rg of rotaryGroups) {
      rg.rotation.z += stepDt * (2.4 + recoil * 33);
    }
    for (const gw of gyroWheels) {
      gw.rotation.x += stepDt * (3.2 + thrust * 9 + boost * 16);
    }
    lastPoseTime = elapsed;
    for (let r = 0; r < empRings.length; r++) {
      const s = 0.9 + Math.sin(elapsed * 7 + r * 1.4) * 0.14;
      empRings[r].scale.setScalar(s);
    }

    leftLeg.position.x = -0.42 - t * 0.22;
    rightLeg.position.x = 0.42 + t * 0.22;
    leftLeg.rotation.z = -invT*.15;
    rightLeg.rotation.z = invT*.11;
    leftLeg.rotation.x = invT * (-.17 + thrust * .09 + .045*Math.sin(elapsed*2));
    rightLeg.rotation.x = invT * (0.12 + thrust * 0.22);

    const wingAngleZ = invT * 0.64;
    const wingSweepY = invT * .28 + .08*t;
    leftWingPivot.rotation.set(1.08 + .49*t, wingSweepY, -wingAngleZ, 'ZYX');
    rightWingPivot.rotation.set(1.08 + .49*t, -wingSweepY, wingAngleZ, 'ZYX');

    const flicker = 0.88 + Math.sin(elapsed * 42) * 0.12;
    const shipPlumeScale = (.44 + thrust * .85 + boost * 1.08) * (.56 + t * .74) * flicker;
    for (const jet of jets) {
      jet.scale.set(1.12 + shipPlumeScale*.5, 1.65 + shipPlumeScale, 1);
      jet.position.y = -2.32 - shipPlumeScale*.33;
    }
    plumeMat.opacity = .84;
    turbines.rotation.x = t * 1.36;
    for (const plume of mainPlumes) {
      plume.visible = shipPlumeScale > 0.12;
      plume.position.y = -2.04 - .775 * shipPlumeScale;
      plume.scale.set(0.85 + boost * 0.35, shipPlumeScale, 0.85 + boost * 0.35);
    }
    const packPlumeScale = (0.28 + thrust * 0.85 + boost * 1.15) * (1.0 - t * 0.4) * flicker;
    for (const plume of packPlumes) {
      plume.visible = packPlumeScale > 0.12;
      plume.position.z = .52 + .675 * packPlumeScale;
      plume.scale.set(0.8 + boost * 0.3, packPlumeScale, 0.8 + boost * 0.3);
    }
    ascentJet.visible = ascend;
    if (ascend) ascentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    descentJet.visible = descend;
    if (descend) descentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    if (hitTime > elapsed) hitTime = -10;
    if (shieldRatio < lastShield - 0.015) hitTime = elapsed;
    lastShield = shieldRatio;
    const pulse = Math.exp(-Math.max(0, elapsed - hitTime) * 10);
    if (skillAuraColor) {
      shieldShell.visible = true;
      shieldShellMat.color.setHex(skillAuraColor);
      shieldShellMat.opacity = 0.08 + Math.sin(elapsed * 5) * 0.03 + .23*pulse;
      shieldShell.rotation.y = elapsed * 1.5;
      shieldShell.scale.setScalar(1.18);
    } else {
      shieldShellMat.color.setHex(glowTint);
      shieldShell.scale.setScalar(1.0);
      shieldShell.visible = pulse > 0.045;
      shieldShellMat.opacity = pulse * 0.32;
    }
  };

  // At distance, replace the dozens of sub-pixel armour parts with a single
  // vertex-coloured silhouette. The player always keeps the fully rigged model.
  const distant: THREE.Mesh[] = [];
  if (!hero) {
    for (const form of [0, 1]) {
      applyMorph(form,0,0,0,0,0,false,false,1);
      root.updateMatrixWorld(true);
      const inverse = root.matrixWorld.clone().invert();
      const pieces: THREE.BufferGeometry[] = [];
      chassisPivot.traverse(o => {
        if (!(o instanceof THREE.Mesh) || o.material.transparent) return;
        const source = o.geometry;
        if (!source.boundingSphere) source.computeBoundingSphere();
        if (source.boundingSphere.radius < .28) return;
        const piece = source.index ? source.toNonIndexed() : source.clone();
        const transform = new THREE.Matrix4().multiplyMatrices(inverse,o.matrixWorld);
        piece.applyMatrix4(transform);
        // Restore winding on mirrored wing panels.
        if (transform.determinant()<0) {
          for (const attr of [piece.attributes.position,piece.attributes.normal]) {
            for (let i=0; i<attr.count; i+=3) {
              const x=attr.getX(i), y=attr.getY(i), z=attr.getZ(i);
              attr.setXYZ(i,attr.getX(i+1),attr.getY(i+1),attr.getZ(i+1));
              attr.setXYZ(i+1,x,y,z);
            }
          }
        }
        piece.deleteAttribute('uv');
        const colors = new THREE.BufferAttribute(new Float32Array(piece.attributes.position.count*3),3);
        const tint = o.material.color;
        for (let i=0;i<colors.count;i++) colors.setXYZ(i,tint.r,tint.g,tint.b);
        piece.setAttribute('color',colors);
        pieces.push(piece);
      });
      const mesh = new THREE.Mesh(mergeGeometries(pieces),new THREE.MeshStandardMaterial({vertexColors:true}));
      mesh.visible = false;
      root.add(mesh);
      distant.push(mesh);
    }
  }
  const setDetail = (near:boolean, t:number) => {
    if (hero) return;
    chassisPivot.visible = near;
    distant[0].visible = !near && t<.5;
    distant[1].visible = !near && t>=.5;
  };
  return { root, muzzleLeft, muzzleRight, cockpitNode, shieldShell, setDetail, applyMorph, updateTemperature };
}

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
