import * as THREE from 'three';
import type { MapId } from './types';

export interface ArenaMaterials {
  toonGradient: THREE.DataTexture;
  inkOutlineMat: THREE.MeshBasicMaterial;
  edgeLineMat: THREE.LineBasicMaterial;
  sandGround: THREE.MeshToonMaterial;
  desertOuter: THREE.MeshToonMaterial;
  asphaltGround: THREE.MeshToonMaterial;
  mirageGround: THREE.MeshToonMaterial;
  sandstoneWall: THREE.MeshToonMaterial;
  sandstoneTrim: THREE.MeshToonMaterial;
  mirageWall: THREE.MeshToonMaterial;
  warehouseWall: THREE.MeshToonMaterial;
  concreteBarrier: THREE.MeshToonMaterial;
  crateWood: THREE.MeshToonMaterial;
  crateTrim: THREE.MeshToonMaterial;
  containerBlue: THREE.MeshToonMaterial;
  containerRust: THREE.MeshToonMaterial;
  containerOlive: THREE.MeshToonMaterial;
  mesaRock: THREE.MeshToonMaterial;
  foliageLight: THREE.MeshToonMaterial;
  foliageMid: THREE.MeshToonMaterial;
  foliageDark: THREE.MeshToonMaterial;
  treeTrunk: THREE.MeshToonMaterial;
  roofTile: THREE.MeshToonMaterial;
  siteADecal: THREE.MeshBasicMaterial;
  siteBDecal: THREE.MeshBasicMaterial;
  gunMetal: THREE.MeshToonMaterial;
  gunChrome: THREE.MeshToonMaterial;
  gunWood: THREE.MeshToonMaterial;
  gunGold: THREE.MeshToonMaterial;
  gunGrip: THREE.MeshToonMaterial;
  gunOlive: THREE.MeshToonMaterial;
  gunHolo: THREE.MeshToonMaterial;
  gloveFabric: THREE.MeshToonMaterial;
  sleeveFabric: THREE.MeshToonMaterial;
  steelBridge: THREE.MeshToonMaterial;
  pipeMetal: THREE.MeshToonMaterial;
  ventDark: THREE.MeshToonMaterial;
  jumpPadGlow: THREE.MeshToonMaterial;
  portalCyan: THREE.MeshToonMaterial;
  portalAmber: THREE.MeshToonMaterial;
  lootCommon: THREE.MeshToonMaterial;
  lootRare: THREE.MeshToonMaterial;
  lootEpic: THREE.MeshToonMaterial;
  extractGlow: THREE.MeshBasicMaterial;
  smokeCanMat: THREE.MeshToonMaterial;
  flashCanMat: THREE.MeshToonMaterial;
  molotovGlassMat: THREE.MeshToonMaterial;
  molotovClothMat: THREE.MeshToonMaterial;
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

/** 5-band luminous Studio Ghibli / Kazuo Oga gouache shading ramp — airy, warm shadows */
export function createAnimeGradientMap(): THREE.DataTexture {
  const levels = new Uint8Array([126, 166, 202, 232, 255]);
  const tex = new THREE.DataTexture(levels, levels.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Hand-painted Hayao Miyazaki / Studio Ghibli sky dome with towering billowing summer clouds */
export function createAnimeSkyTexture(mapId: MapId): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (mapId === 'warehouse') {
    // Porco Rosso Adriatic coastal sky (radiant cerulean -> turquoise -> warm ivory sea-mist)
    grad.addColorStop(0.0, '#1e6db8');
    grad.addColorStop(0.28, '#4fa9e2');
    grad.addColorStop(0.49, '#9be0f2');
    grad.addColorStop(0.61, '#f4f0dc');
    grad.addColorStop(1.0, '#8ba89c');
  } else if (mapId === 'mirage') {
    // Howl's Moving Castle / Spirited Away sunset (indigo -> lavender -> apricot rose -> golden peach)
    grad.addColorStop(0.0, '#365594');
    grad.addColorStop(0.24, '#7d78b0');
    grad.addColorStop(0.44, '#eb9279');
    grad.addColorStop(0.55, '#ffd48c');
    grad.addColorStop(0.65, '#ffedc4');
    grad.addColorStop(1.0, '#c29972');
  } else {
    // Laputa / Totoro iconic sunlit summer sky (cerulean -> azure -> luminous warm cream horizon)
    grad.addColorStop(0.0, '#2275cc');
    grad.addColorStop(0.28, '#58b4ec');
    grad.addColorStop(0.49, '#a9e4f7');
    grad.addColorStop(0.61, '#fbf3da');
    grad.addColorStop(1.0, '#8db56d');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft warm Ghibli sun glow (painterly diffused aura)
  const sunX = mapId === 'mirage' ? w * 0.72 : w * 0.27;
  const sunY = mapId === 'mirage' ? h * 0.45 : h * 0.32;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 185);
  halo.addColorStop(0, 'rgba(255, 253, 236, 0.96)');
  halo.addColorStop(0.26, 'rgba(255, 242, 200, 0.48)');
  halo.addColorStop(0.6, 'rgba(255, 236, 188, 0.16)');
  halo.addColorStop(1, 'rgba(255, 230, 180, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 185, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fffef4';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 20, 0, Math.PI * 2);
  ctx.fill();

  // Signature Miyazaki billowing cumulonimbus thunderheads (3 painted gouache layers per cloud)
  const rand = seededRandom(mapId === 'dust2' ? 104 : mapId === 'mirage' ? 209 : 317);
  const deepShadow =
    mapId === 'mirage'
      ? 'rgba(166, 104, 134, 0.54)'
      : mapId === 'warehouse'
        ? 'rgba(116, 162, 198, 0.48)'
        : 'rgba(130, 178, 218, 0.52)';
  const midTint =
    mapId === 'mirage'
      ? 'rgba(246, 196, 174, 0.76)'
      : 'rgba(232, 244, 250, 0.84)';
  const creamHighlight =
    mapId === 'mirage' ? 'rgba(255, 244, 218, 0.96)' : 'rgba(255, 253, 245, 0.96)';

  // Towering background thunderhead castles along horizon
  for (let i = 0; i < 12; i++) {
    const cx = (i / 12) * w + (rand() - 0.5) * 55;
    const baseY = h * (0.47 + rand() * 0.08);
    const s = 0.85 + rand() * 0.95;

    // 1. Soft lavender-blue underside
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
    // 2. Painterly mid-body puffs rising upward
    ctx.fillStyle = midTint;
    for (let p = -2; p <= 2; p++) {
      const tower = Math.abs(p) === 0 ? 34 : Math.abs(p) === 1 ? 20 : 6;
      ctx.beginPath();
      ctx.arc(cx + p * 23 * s, baseY - tower * s, (22 + (2 - Math.abs(p)) * 10) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    // 3. Sunlit buttery-cream gouache crest
    ctx.fillStyle = creamHighlight;
    for (let p = -2; p <= 2; p++) {
      const tower = Math.abs(p) === 0 ? 42 : Math.abs(p) === 1 ? 26 : 10;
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

  // Soft distant misty mountain ridges painted along the horizon line
  ctx.fillStyle =
    mapId === 'mirage'
      ? 'rgba(164, 118, 128, 0.36)'
      : mapId === 'warehouse'
        ? 'rgba(104, 152, 168, 0.34)'
        : 'rgba(116, 166, 138, 0.34)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.65);
  for (let x = 0; x <= w; x += 32) {
    const ridge = Math.sin(x * 0.015) * 16 + Math.cos(x * 0.037) * 9;
    ctx.lineTo(x, h * 0.56 - ridge);
  }
  ctx.lineTo(w, h * 0.68);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGhibliCanvasTexture(
  kind: 'meadowStone' | 'meadowOuter' | 'brick' | 'crate' | 'corrugated' | 'concrete' | 'harbor' | 'mirageTile',
  baseHex: string,
  accentHex: string,
  rx: number,
  ry: number,
  maxAniso: number,
  seed: number
): THREE.CanvasTexture {
  const size = 512;
  const rand = seededRandom(seed);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (kind === 'meadowOuter') {
    // Painterly Kazuo Oga lush rolling summer meadow with brush dabs & wildflowers
    for (let i = 0; i < 160; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 18 + rand() * 34;
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(164, 214, 108, 0.24)' : 'rgba(66, 122, 58, 0.22)';
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.4, r * 0.7, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Delicate painted grass blades & clover/dandelion flecks
    for (let i = 0; i < 95; i++) {
      const fx = rand() * size;
      const fy = rand() * size;
      ctx.fillStyle =
        rand() > 0.65
          ? 'rgba(255, 246, 186, 0.78)'
          : rand() > 0.35
            ? 'rgba(255, 255, 245, 0.65)'
            : accentHex;
      ctx.beginPath();
      ctx.arc(fx, fy, 2.2 + rand() * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'meadowStone') {
    // Sunlit warm Mediterranean limestone courtyard with painted mossy clover seams
    const step = 128;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const shift = ((y / step) % 2) * (step / 2);
        const sx = (x + shift) % size;
        ctx.fillStyle =
          rand() > 0.5 ? 'rgba(255, 249, 228, 0.25)' : 'rgba(182, 146, 98, 0.14)';
        ctx.fillRect(sx + 5, y + 5, step - 10, step - 10);
        // Subtle moss tuft along warm stone cracks
        ctx.strokeStyle = 'rgba(116, 146, 84, 0.38)';
        ctx.lineWidth = 5;
        ctx.strokeRect(sx + 3, y + 3, step - 6, step - 6);
      }
    }
    // Soft sun-dappled watercolor patches + tiny meadow moss speckles
    for (let i = 0; i < 48; i++) {
      const px = rand() * size;
      const py = rand() * size;
      ctx.fillStyle = rand() > 0.55 ? 'rgba(114, 166, 86, 0.35)' : accentHex;
      ctx.beginPath();
      ctx.ellipse(px, py, 5 + rand() * 8, 3 + rand() * 5, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'mirageTile') {
    // Warm sunlit terracotta & ochre Ghibli plaza tiles with mossy grooves
    const step = 128;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const alt = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = alt ? 'rgba(255, 246, 224, 0.22)' : 'rgba(202, 122, 82, 0.16)';
        ctx.fillRect(x + 5, y + 5, step - 10, step - 10);
        ctx.strokeStyle = 'rgba(110, 76, 56, 0.36)';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
      }
    }
    for (let i = 0; i < 28; i++) {
      ctx.fillStyle = 'rgba(126, 166, 96, 0.32)';
      ctx.beginPath();
      ctx.arc(rand() * size, rand() * size, 4 + rand() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'harbor') {
    // Porco Rosso Adriatic stone-and-timber harbor quay deck
    const step = 128;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 250, 236, 0.15)' : 'rgba(82, 108, 126, 0.14)';
        ctx.fillRect(x + 4, y + 4, step - 8, step - 8);
        ctx.strokeStyle = 'rgba(62, 74, 86, 0.42)';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
      }
    }
    // Warm brass deck rivets
    ctx.fillStyle = accentHex;
    for (const [bx, by] of [
      [18, 18],
      [size - 18, 18],
      [18, size - 18],
      [size - 18, size - 18],
    ]) {
      ctx.beginPath();
      ctx.arc(bx, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'brick') {
    // Hand-painted European/Laputa sunlit plaster & warm ashlar stone blocks with soft moss
    const rows = 6;
    const rh = size / rows;
    const cols = 4;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset;
        const pick = rand();
        ctx.fillStyle =
          pick > 0.65
            ? 'rgba(255, 252, 238, 0.28)'
            : pick < 0.3
              ? 'rgba(164, 124, 82, 0.15)'
              : 'rgba(255, 248, 232, 0.08)';
        ctx.fillRect(x + 4, y + 4, cw - 8, rh - 8);
        // Sunlit warm top bevel
        ctx.fillStyle = 'rgba(255, 253, 242, 0.28)';
        ctx.fillRect(x + 5, y + 5, cw - 10, 6);
      }
      // Warm sepia stone mortar
      ctx.fillStyle = 'rgba(104, 82, 64, 0.36)';
      ctx.fillRect(0, y - 2, size, 3.5);
      for (let c = 0; c <= cols; c++) {
        const x = (c * cw + offset) % size;
        ctx.fillRect(x - 1.5, y, 3.5, rh);
      }
    }
    // Gentle painterly creeping ivy/moss touches along bottom of wall
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = 'rgba(108, 158, 84, 0.34)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, size - 12 - rand() * 52, 10 + rand() * 14, 6 + rand() * 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'crate') {
    // Warm honey-cedar Ghibli airship cargo crate with hand-painted wood grain & walnut braces
    for (let y = 0; y < size; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? 'rgba(255, 242, 210, 0.18)' : 'rgba(126, 72, 34, 0.1)';
      ctx.fillRect(28, y, size - 56, 62);
      ctx.fillStyle = 'rgba(72, 46, 28, 0.46)';
      ctx.fillRect(28, y, size - 56, 3.5);
    }
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 28;
    ctx.beginPath();
    ctx.moveTo(34, 34);
    ctx.lineTo(size - 34, size - 34);
    ctx.moveTo(size - 34, 34);
    ctx.lineTo(34, size - 34);
    ctx.stroke();

    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 34;
    ctx.strokeRect(18, 18, size - 36, size - 36);

    ctx.strokeStyle = 'rgba(62, 42, 28, 0.62)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, size - 4, size - 4);
  } else if (kind === 'corrugated') {
    // Weathered painted harbor timber-iron panels with warm cream Mediterranean trim band
    const ribW = 32;
    for (let x = 0; x < size; x += ribW) {
      ctx.fillStyle = 'rgba(255, 250, 236, 0.18)';
      ctx.fillRect(x + 3, 0, 10, size);
      ctx.fillStyle = 'rgba(46, 38, 34, 0.24)';
      ctx.fillRect(x + ribW - 7, 0, 7, size);
    }
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, size, 26);
    ctx.fillRect(0, size - 26, size, 26);
    ctx.fillStyle = 'rgba(252, 245, 224, 0.82)';
    ctx.fillRect(0, size * 0.45, size, 20);
  } else if (kind === 'concrete') {
    // Carved Laputa mossy garden parapet stone with warm cream top trim
    ctx.fillStyle = 'rgba(255, 252, 240, 0.22)';
    ctx.fillRect(10, 10, size - 20, size - 20);
    ctx.strokeStyle = 'rgba(84, 72, 58, 0.48)';
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, size - 6, size - 6);
    ctx.fillStyle = '#e8c47a';
    ctx.fillRect(6, 6, size - 12, 34);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = 'rgba(104, 152, 82, 0.34)';
      ctx.beginPath();
      ctx.ellipse(rand() * size, size - 18 - rand() * 44, 12 + rand() * 14, 7 + rand() * 6, 0, 0, Math.PI * 2);
      ctx.fill();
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
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const strokeCol = letter === 'A' ? '#e06448' : '#3594c7';
  ctx.fillStyle = 'rgba(252, 246, 232, 0.56)';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 98, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 12;
  ctx.stroke();
  ctx.font = 'bold 132px "Chakra Petch", Arial, sans-serif';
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

  const regTex = (t: THREE.CanvasTexture) => {
    textures.push(t);
    return t;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Warm Miyazaki sepia-umber linework (softer and more painterly than harsh jet-black ink)
  const inkOutlineMat = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x352b24,
      side: THREE.BackSide,
    })
  );
  const edgeLineMat = regMat(
    new THREE.LineBasicMaterial({
      color: 0x4b3d33,
      transparent: true,
      opacity: 0.42,
    })
  );

  // Hand-painted Studio Ghibli gouache textures
  const sandTex = regTex(
    createGhibliCanvasTexture('meadowStone', '#e5d4a6', '#9bb870', 22, 22, maxAniso, 11)
  );
  const desertOuterTex = regTex(
    createGhibliCanvasTexture('meadowOuter', '#6ea854', '#8cc267', 38, 38, maxAniso, 19)
  );
  const asphaltTex = regTex(
    createGhibliCanvasTexture('harbor', '#7e8f9c', '#dfb15b', 16, 16, maxAniso, 83)
  );
  const mirageGroundTex = regTex(
    createGhibliCanvasTexture('mirageTile', '#ecc89c', '#c8875b', 20, 20, maxAniso, 97)
  );
  const brickTex = regTex(
    createGhibliCanvasTexture('brick', '#f3e5c6', '#c8a678', 2.4, 1.2, maxAniso, 23)
  );
  const mirageWallTex = regTex(
    createGhibliCanvasTexture('brick', '#f2c199', '#c9825c', 2.4, 1.2, maxAniso, 107)
  );
  const warehouseWallTex = regTex(
    createGhibliCanvasTexture('brick', '#d8d5c7', '#899ca8', 2.6, 1.2, maxAniso, 113)
  );
  const crateTex = regTex(
    createGhibliCanvasTexture('crate', '#d59652', '#825128', 1, 1, maxAniso, 37)
  );
  const containerBlueTex = regTex(
    createGhibliCanvasTexture('corrugated', '#4583b8', '#295782', 2, 1, maxAniso, 53)
  );
  const containerRustTex = regTex(
    createGhibliCanvasTexture('corrugated', '#d6644f', '#923d2e', 2, 1, maxAniso, 61)
  );
  const containerOliveTex = regTex(
    createGhibliCanvasTexture('corrugated', '#4d966d', '#2e6647', 2, 1, maxAniso, 67)
  );
  const concreteTex = regTex(
    createGhibliCanvasTexture('concrete', '#ddd5c2', '#a89f8c', 1.4, 1, maxAniso, 73)
  );

  const toon = (params: THREE.MeshToonMaterialParameters) =>
    regMat(new THREE.MeshToonMaterial({ gradientMap: toonGradient, ...params }));

  const sandGround = toon({ map: sandTex });
  const desertOuter = toon({ map: desertOuterTex });
  const asphaltGround = toon({ map: asphaltTex });
  const mirageGround = toon({ map: mirageGroundTex });
  const sandstoneWall = toon({ map: brickTex });
  const sandstoneTrim = toon({ color: 0xc9694b }); // Terracotta cornice trim
  const mirageWall = toon({ map: mirageWallTex });
  const warehouseWall = toon({ map: warehouseWallTex });
  const concreteBarrier = toon({ map: concreteTex });
  const crateWood = toon({ map: crateTex });
  const crateTrim = toon({ color: 0x5c4738 }); // Warm walnut timber / iron trim
  const containerBlue = toon({ map: containerBlueTex });
  const containerRust = toon({ map: containerRustTex });
  const containerOlive = toon({ map: containerOliveTex });
  const mesaRock = toon({ color: 0x6ea662 }); // Lush green Ghibli rolling hills!

  // Painterly Ghibli foliage & terracotta roof materials
  const foliageLight = toon({ color: 0x7bc25d });
  const foliageMid = toon({ color: 0x53994b });
  const foliageDark = toon({ color: 0x3b763e });
  const treeTrunk = toon({ color: 0x7c563a });
  const roofTile = toon({ color: 0xc95e45 });

  const siteADecal = regMat(createSiteDecalMaterial('A', maxAniso));
  if (siteADecal.map) textures.push(siteADecal.map);
  const siteBDecal = regMat(createSiteDecalMaterial('B', maxAniso));
  if (siteBDecal.map) textures.push(siteBDecal.map);

  // Warm Ghibli-shaded weapon materials (weathered blued steel, walnut stock, antique brass)
  const gunMetal = toon({ color: 0x3e4756 });
  const gunChrome = toon({ color: 0xe6e4da });
  const gunWood = toon({ color: 0xb86d38 });
  const gunGold = toon({ color: 0xebb948, emissive: 0x4a3408, emissiveIntensity: 0.22 });
  const gunGrip = toon({ color: 0x332c28 });
  const gunOlive = toon({ color: 0x568259 });
  const gunHolo = toon({ color: 0x45e898, emissive: 0x22c55e, emissiveIntensity: 1.25 });
  const gloveFabric = toon({ color: 0x4c3d34 });
  const sleeveFabric = toon({ color: 0x4a7aa6 });

  // Laputa / Steampunk interactive architecture materials
  const steelBridge = toon({ color: 0x8a7965 }); // Warm stone & timber viaduct
  const pipeMetal = toon({ color: 0xb8764c }); // Laputa riveted copper/bronze pipe
  const ventDark = toon({ color: 0x627068 }); // Mossy slate wind-tunnel arch
  const jumpPadGlow = toon({
    color: 0x66e8c8,
    emissive: 0x2ec4a6,
    emissiveIntensity: 1.05,
  });
  const portalCyan = toon({
    color: 0x6ce8d6,
    emissive: 0x2ab7a9,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const portalAmber = toon({
    color: 0xffd066,
    emissive: 0xe89c2e,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });

  // Extraction mode loot chest & extraction beacon materials
  const lootCommon = toon({ color: 0x6ea862 });
  const lootRare = toon({ color: 0x4999d6, emissive: 0x1e5c94, emissiveIntensity: 0.22 });
  const lootEpic = toon({ color: 0xf2bc44, emissive: 0x996512, emissiveIntensity: 0.35 });
  const extractGlow = regMat(
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  // Grenade materials
  const smokeCanMat = toon({ color: 0x697d76 });
  const flashCanMat = toon({ color: 0xd6d9cf });
  const molotovGlassMat = toon({ color: 0xd97332 });
  const molotovClothMat = toon({
    color: 0xff9438,
    emissive: 0xf97316,
    emissiveIntensity: 0.85,
  });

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
    siteADecal,
    siteBDecal,
    gunMetal,
    gunChrome,
    gunWood,
    gunGold,
    gunGrip,
    gunOlive,
    gunHolo,
    gloveFabric,
    sleeveFabric,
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
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
