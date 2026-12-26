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
    bumpScale: 0.04,
    metalness: 0.68,
    roughness: 0.3,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentTint,
    map: textures.hullPanelMap,
    metalness: 0.58,
    roughness: 0.34,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e2633,
    metalness: 0.78,
    roughness: 0.48,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: team === 'blue' ? 0x0f3b5c : 0x4c121f,
    emissive: glowTint,
    emissiveIntensity: 0.45,
    metalness: 0.2,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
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

  // 1. Armored Core Chest / Fuselage Spine
  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.55, 1.15), hullMat);
  chestCore.castShadow = true;
  chestCore.receiveShadow = true;
  chassisPivot.add(chestCore);

  // Chest sloped armor breastplate
  const breastPlate = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.85, 0.52), accentMat);
  breastPlate.position.set(0, 0.18, -0.46);
  breastPlate.rotation.x = 0.24;
  breastPlate.castShadow = true;
  chassisPivot.add(breastPlate);

  // Reactor core crystal on chest
  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), glowMat);
  coreCrystal.position.set(0, 0.22, -0.73);
  coreCrystal.scale.set(1.15, 0.85, 0.5);
  chassisPivot.add(coreCrystal);

  // 2. Head + Glowing Visor (Mecha) & Sleek Nosecone / Canopy (Starfighter)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.12, -0.05);
  chassisPivot.add(headGroup);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.74), hullMat);
  helmet.castShadow = true;
  headGroup.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.2, 0.22), canopyMat);
  visor.position.set(0, 0.02, -0.32);
  headGroup.add(visor);

  // V-fin crest
  const crestL = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.08), accentMat);
  crestL.position.set(-0.22, 0.34, -0.26);
  crestL.rotation.z = 0.36;
  headGroup.add(crestL);
  const crestR = crestL.clone();
  crestR.position.x = 0.22;
  crestR.rotation.z = -0.36;
  headGroup.add(crestR);

  // Fighter Nosecone + Cockpit Canopy (slides forward & locks over head in Ship form)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, 0.55, 0.45);
  chassisPivot.add(noseGroup);

  const noseCone = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.4, 6), hullMat);
  noseCone.position.set(0, 1.15, 0);
  noseCone.scale.set(1.05, 1.0, 0.72);
  noseCone.castShadow = true;
  noseGroup.add(noseCone);

  const fighterCanopy = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.92, 6, 12), canopyMat);
  fighterCanopy.position.set(0, 0.45, -0.34);
  fighterCanopy.scale.set(1.0, 1.0, 0.65);
  noseGroup.add(fighterCanopy);

  const cockpitNode = new THREE.Object3D();
  cockpitNode.position.set(0, 0.8, -0.95);
  root.add(cockpitNode);

  // 3. Articulated Left & Right Arms + Heavy Plasma/Rail Cannons
  const leftArm = new THREE.Group();
  leftArm.position.set(-1.12, 0.42, 0);
  chassisPivot.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(1.12, 0.42, 0);
  chassisPivot.add(rightArm);

  const pauldronSize = spec.wingStyle === 'fortress' ? 0.96 : 0.74;
  const barrelLen = spec.weaponStyle === 'rail' ? 2.55 : spec.weaponStyle === 'heavy' ? 1.95 : 1.7;

  const buildArm = (armGroup: THREE.Group, side: -1 | 1): THREE.Object3D => {
    const pauldron = new THREE.Mesh(
      new THREE.BoxGeometry(pauldronSize, 0.64, 0.9),
      accentMat,
    );
    pauldron.position.set(side * 0.14, 0.18, 0);
    pauldron.castShadow = true;
    armGroup.add(pauldron);

    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.75, 0.46), frameMat);
    upperArm.position.set(side * 0.12, -0.36, 0);
    armGroup.add(upperArm);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.48, 1.05), hullMat);
    forearm.position.set(side * 0.14, -0.78, -0.45);
    forearm.castShadow = true;
    armGroup.add(forearm);

    // Weapon barrel assembly
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(
        spec.weaponStyle === 'heavy' ? 0.14 : 0.09,
        spec.weaponStyle === 'heavy' ? 0.17 : 0.11,
        barrelLen,
        8,
      ),
      frameMat,
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(side * 0.14, -0.76, -0.85 - barrelLen * 0.35);
    armGroup.add(barrel);

    const barrelGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, barrelLen * 0.72),
      glowMat,
    );
    barrelGlow.position.set(side * 0.14, -0.66, -0.85 - barrelLen * 0.32);
    armGroup.add(barrelGlow);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(side * 0.14, -0.76, -0.95 - barrelLen * 0.85);
    armGroup.add(muzzle);
    return muzzle;
  };

  const muzzleLeft = buildArm(leftArm, -1);
  const muzzleRight = buildArm(rightArm, 1);

  // 4. Pelvis & Articulated Legs -> Transform into Twin Rear Engine Nacelles in Ship Form
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.48, 0.88), frameMat);
  pelvis.position.set(0, -0.95, 0);
  chassisPivot.add(pelvis);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.56, -1.12, 0);
  chassisPivot.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.56, -1.12, 0);
  chassisPivot.add(rightLeg);

  const mainPlumes: THREE.Mesh[] = [];
  const buildLeg = (legGroup: THREE.Group, side: -1 | 1) => {
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.96, 0.62), hullMat);
    thigh.position.set(0, -0.45, 0);
    thigh.castShadow = true;
    legGroup.add(thigh);

    const knee = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.38, 0.42), accentMat);
    knee.position.set(0, -0.94, -0.22);
    legGroup.add(knee);

    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.15, 0.76), hullMat);
    shin.position.set(0, -1.48, 0.06);
    shin.castShadow = true;
    legGroup.add(shin);

    // Thruster nozzle at foot/engine rear
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.42, 10), frameMat);
    nozzle.position.set(0, -2.14, 0.08);
    legGroup.add(nozzle);

    // Thruster plasma cone pointing -Y (which points +Z aft when chassis pitches into ship form!)
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.8, 10, 1, true), plumeMat);
    plume.rotation.x = Math.PI;
    plume.position.set(0, -3.1, 0.08);
    legGroup.add(plume);
    mainPlumes.push(plume);

    // Side vernier pod
    const pod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.45), accentMat);
    pod.position.set(side * 0.36, -1.4, 0.14);
    legGroup.add(pod);
  };
  buildLeg(leftLeg, -1);
  buildLeg(rightLeg, 1);

  // 5. Dorsal Flight Pack + Sweeping Transformable Wings + Dorsal Main Thrusters
  const backpack = new THREE.Group();
  backpack.position.set(0, 0.25, 0.76);
  chassisPivot.add(backpack);

  const packBody = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.15, 0.66), frameMat);
  packBody.castShadow = true;
  backpack.add(packBody);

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

  const rightWingStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.14), glowMat);
  rightWingStrip.position.set(1.5, 0.08, -0.3);
  rightWingStrip.rotation.y = 0.22;
  rightWingPivot.add(rightWingStrip);

  const leftWingMesh = new THREE.Mesh(wingGeo, hullMat);
  leftWingMesh.scale.x = -1;
  leftWingMesh.castShadow = true;
  leftWingPivot.add(leftWingMesh);

  const leftWingStrip = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.07, 0.14), glowMat);
  leftWingStrip.position.set(-1.5, 0.08, -0.3);
  leftWingStrip.rotation.y = -0.22;
  leftWingPivot.add(leftWingStrip);

  // Solaris extra upper halo sub-wings
  if (spec.wingStyle === 'solaris') {
    const subL = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.42), accentMat);
    subL.position.set(-1.35, 0.55, 0.2);
    subL.rotation.z = -0.35;
    leftWingPivot.add(subL);
    const subR = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.1, 0.42), accentMat);
    subR.position.set(1.35, 0.55, 0.2);
    subR.rotation.z = 0.35;
    rightWingPivot.add(subR);
  }

  // Twin Backpack Afterburner Nozzles + Plumes (active in Mecha hover & Ship boost!)
  const packPlumes: THREE.Mesh[] = [];
  for (const sx of [-0.38, 0.38]) {
    const thr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.48, 10), frameMat);
    thr.rotation.x = Math.PI / 2;
    thr.position.set(sx, -0.15, 0.42);
    backpack.add(thr);

    const pCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.5, 10, 1, true), plumeMat);
    pCone.rotation.x = Math.PI / 2;
    pCone.position.set(sx, -0.15, 1.35);
    backpack.add(pCone);
    packPlumes.push(pCone);
  }

  // 6. Directional Vernier Jets (Space Ascent / Descent Visuals)
  const ascentJet = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.25, 8, 1, true), vernierMat);
  ascentJet.rotation.x = Math.PI;
  ascentJet.position.set(0, -2.05, 0.4);
  root.add(ascentJet);

  const descentJet = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.1, 8, 1, true), vernierMat);
  descentJet.position.set(0, 1.85, 0.2);
  root.add(descentJet);

  // 7. Translucent Energy Shield Aura Shell (flashes when hit or in Mecha defense mode)
  const shieldShellMat = new THREE.MeshBasicMaterial({
    color: glowTint,
    transparent: true,
    opacity: 0.0,
    wireframe: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const shieldShell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.45, 1), shieldShellMat);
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

    // Gentle zero-G space floating micro-oscillation
    const floatBob = Math.sin(elapsed * 2.15) * (0.14 * invT + 0.05 * t);
    chassisPivot.position.y = floatBob;

    // Pitch body horizontal into supersonic starfighter (-PI/2 tilts +Y forward along -Z!)
    chassisPivot.rotation.x = -t * (Math.PI * 0.5) - thrust * 0.16 * invT;
    chassisPivot.rotation.z = rollRad;

    // Head retracts slightly while sleek Nosecone slides up/forward into position
    headGroup.scale.setScalar(1 - t * 0.65);
    headGroup.position.y = 1.12 - t * 0.42;

    noseGroup.scale.set(0.35 + t * 0.65, 0.35 + t * 0.65, 0.35 + t * 0.65);
    noseGroup.position.set(0, 0.22 + t * 0.92, 0.62 - t * 0.64);

    // Arms tuck tight under fuselage as twin forward gun nacelles in Ship form
    leftArm.position.set(-1.12 + t * 0.18, 0.42 - t * 0.28, recoil * 0.25);
    rightArm.position.set(1.12 - t * 0.18, 0.42 - t * 0.28, recoil * 0.25);
    leftArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.12;
    rightArm.rotation.x = t * (Math.PI * 0.5) + recoil * 0.12;

    // Legs sweep straight back as twin engine nacelles
    leftLeg.position.x = -0.56 - t * 0.12;
    rightLeg.position.x = 0.56 + t * 0.12;
    leftLeg.rotation.x = invT * (0.12 + thrust * 0.22);
    rightLeg.rotation.x = invT * (0.12 + thrust * 0.22);

    // Wings unfold dramatically outward in Starfighter form
    const wingAngleZ = invT * 0.58; // folded angled up in Mecha, flat wide in Ship
    const wingSweepY = invT * 0.32;
    leftWingPivot.rotation.set(t * (Math.PI * 0.5), wingSweepY, -wingAngleZ);
    rightWingPivot.rotation.set(t * (Math.PI * 0.5), -wingSweepY, wingAngleZ);

    // Main engine plumes & backpack plumes flare with thrust + afterburner boost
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
    if (ascend) {
      ascentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    }
    descentJet.visible = descend;
    if (descend) {
      descentJet.scale.set(1, 0.8 + flicker * 0.55, 1);
    }

    // Subtle defensive energy lattice in Mecha mode when shields are strong
    shieldShell.rotation.y = elapsed * 0.65;
    shieldShellMat.opacity = invT * shieldRatio * 0.085;
  };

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
    metalness: 0.55,
    roughness: 0.38,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: trimColor,
    metalness: 0.5,
    roughness: 0.4,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: glowColor });
  const plumeMat = new THREE.MeshBasicMaterial({
    color: glowColor,
    transparent: true,
    opacity: 0.78,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Armored Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.02, 0.58), armorMat);
  root.add(torso);

  // Chest trim
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.44, 0.24), trimMat);
  chestPlate.position.set(0, 0.16, -0.24);
  root.add(chestPlate);

  // Helmet + Visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), armorMat);
  helmet.position.set(0, 0.78, 0);
  root.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.22), glowMat);
  visor.position.set(0, 0.78, -0.22);
  root.add(visor);

  // Jetpack & Twin Thrusters
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.76, 0.36), trimMat);
  jetpack.position.set(0, 0.08, 0.42);
  root.add(jetpack);

  const plumeGeo = new THREE.ConeGeometry(0.11, 0.9, 6, 1, true);
  const plumeL = new THREE.Mesh(plumeGeo, plumeMat);
  plumeL.rotation.x = Math.PI;
  plumeL.position.set(-0.2, -0.68, 0.45);
  root.add(plumeL);

  const plumeR = new THREE.Mesh(plumeGeo, plumeMat);
  plumeR.rotation.x = Math.PI;
  plumeR.position.set(0.2, -0.68, 0.45);
  root.add(plumeR);

  // Zero-G Legs (slightly angled for floating posture)
  for (const sx of [-0.24, 0.24]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.95, 0.34), armorMat);
    leg.position.set(sx, -0.92, 0.1);
    leg.rotation.x = 0.22;
    root.add(leg);
  }

  // Space Pulse Rifle
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 1.15), trimMat);
  rifle.position.set(0.56, 0.02, -0.52);
  root.add(rifle);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0.56, 0.02, -1.16);
  root.add(muzzle);

  return { root, plumeL, plumeR, muzzle };
}
