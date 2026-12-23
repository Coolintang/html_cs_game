import * as THREE from 'three';

export interface ArenaMaterials {
  sandGround: THREE.MeshStandardMaterial;
  desertOuter: THREE.MeshStandardMaterial;
  sandstoneWall: THREE.MeshStandardMaterial;
  sandstoneTrim: THREE.MeshStandardMaterial;
  concreteBarrier: THREE.MeshStandardMaterial;
  crateWood: THREE.MeshStandardMaterial;
  crateTrim: THREE.MeshStandardMaterial;
  containerBlue: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  mesaRock: THREE.MeshStandardMaterial;
  siteADecal: THREE.MeshStandardMaterial;
  siteBDecal: THREE.MeshStandardMaterial;
  gunMetal: THREE.MeshStandardMaterial;
  gunWood: THREE.MeshStandardMaterial;
  gunGold: THREE.MeshStandardMaterial;
  gunGrip: THREE.MeshStandardMaterial;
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

function createProceduralPbrPair(
  kind: 'sand' | 'brick' | 'crate' | 'corrugated' | 'concrete',
  baseHex: string,
  accentHex: string,
  rx: number,
  ry: number,
  maxAniso: number,
  seed: number
): { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const size = 512;
  const rand = seededRandom(seed);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Fine mineral grain for 4K surface crispness
  const grainCount = kind === 'sand' ? 24000 : 16000;
  for (let i = 0; i < grainCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = rand() > 0.85 ? 3 : 2;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,248,230,0.065)' : 'rgba(30,22,12,0.075)';
    ctx.fillRect(x, y, w, w);
    bctx.fillStyle = bright ? 'rgba(220,220,220,0.18)' : 'rgba(40,40,40,0.18)';
    bctx.fillRect(x, y, w, w);
  }

  if (kind === 'sand') {
    // Wind-rippled desert strata & subtle pebbles
    for (let y = 0; y < size; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? 'rgba(255,244,215,0.05)' : 'rgba(110,82,48,0.05)';
      ctx.fillRect(0, y, size, 8);
      bctx.fillStyle = y % 32 === 0 ? 'rgba(190,190,190,0.12)' : 'rgba(90,90,90,0.12)';
      bctx.fillRect(0, y, size, 8);
    }
    for (let i = 0; i < 160; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const r = 1.5 + rand() * 3.5;
      ctx.fillStyle = rand() > 0.5 ? accentHex : 'rgba(95,78,56,0.35)';
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'brick') {
    // Weathered Dust2 sandstone masonry courses with plaster patches
    const rows = 8;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // Subtle per-block tone variation
      const cols = 4;
      const cw = size / cols;
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * cw + offset;
        const tint = (rand() - 0.5) * 18;
        ctx.fillStyle =
          tint > 0 ? `rgba(255,245,225,${tint / 240})` : `rgba(60,44,28,${-tint / 220})`;
        ctx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      }
      // Mortar seams
      ctx.fillStyle = 'rgba(58,44,28,0.35)';
      ctx.fillRect(0, y - 2, size, 4);
      bctx.fillStyle = '#252525';
      bctx.fillRect(0, y - 2, size, 4);

      for (let c = 0; c <= cols; c++) {
        const x = (c * cw + offset) % size;
        ctx.fillRect(x - 2, y, 4, rh);
        bctx.fillRect(x - 2, y, 4, rh);
      }
    }
    // Lower weathering grime band
    const grad = ctx.createLinearGradient(0, size * 0.72, 0, size);
    grad.addColorStop(0, 'rgba(65,50,32,0)');
    grad.addColorStop(1, 'rgba(65,50,32,0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, size * 0.72, size, size * 0.28);
  } else if (kind === 'crate') {
    // Plank slats + reinforced frame + diagonal brace + military stencil
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    bctx.fillStyle = '#303030';
    for (let y = 64; y < size; y += 64) {
      ctx.fillRect(28, y, size - 56, 3);
      bctx.fillRect(28, y, size - 56, 4);
    }
    // Diagonal cross brace
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.moveTo(32, 32);
    ctx.lineTo(size - 32, size - 32);
    ctx.moveTo(size - 32, 32);
    ctx.lineTo(32, size - 32);
    ctx.stroke();

    bctx.strokeStyle = '#cfcfcf';
    bctx.lineWidth = 26;
    bctx.beginPath();
    bctx.moveTo(32, 32);
    bctx.lineTo(size - 32, size - 32);
    bctx.moveTo(size - 32, 32);
    bctx.lineTo(32, size - 32);
    bctx.stroke();

    // Outer frame border
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 36;
    ctx.strokeRect(18, 18, size - 36, size - 36);
    bctx.strokeStyle = '#e5e5e5';
    bctx.lineWidth = 36;
    bctx.strokeRect(18, 18, size - 36, size - 36);

    // Corner bolt rivets
    const rivets = [
      [24, 24],
      [size - 24, 24],
      [24, size - 24],
      [size - 24, size - 24],
    ];
    ctx.fillStyle = '#252930';
    for (const [rxp, ryp] of rivets) {
      ctx.beginPath();
      ctx.arc(rxp, ryp, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'corrugated') {
    // Shipping container vertical ribs
    const ribW = 32;
    for (let x = 0; x < size; x += ribW) {
      const grad = ctx.createLinearGradient(x, 0, x + ribW, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.28)');
      grad.addColorStop(0.25, 'rgba(255,255,255,0.14)');
      grad.addColorStop(0.55, 'rgba(255,255,255,0.03)');
      grad.addColorStop(1, 'rgba(0,0,0,0.32)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, ribW, size);

      const bgrad = bctx.createLinearGradient(x, 0, x + ribW, 0);
      bgrad.addColorStop(0, '#303030');
      bgrad.addColorStop(0.35, '#e8e8e8');
      bgrad.addColorStop(0.75, '#b0b0b0');
      bgrad.addColorStop(1, '#2a2a2a');
      bctx.fillStyle = bgrad;
      bctx.fillRect(x, 0, ribW, size);
    }
    // Top/bottom container rails
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, size, 24);
    ctx.fillRect(0, size - 24, size, 24);
  } else if (kind === 'concrete') {
    // Formwork panel seams & bolt holes
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();

    bctx.strokeStyle = '#333333';
    bctx.lineWidth = 4;
    bctx.strokeRect(2, 2, size - 4, size - 4);
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(rx, ry);
  albedo.anisotropy = maxAniso;
  albedo.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(rx, ry);
  bump.anisotropy = maxAniso;
  bump.colorSpace = THREE.NoColorSpace;

  return { albedo, bump };
}

function createSiteDecalMaterial(letter: 'A' | 'B', maxAniso: number): THREE.MeshStandardMaterial {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(185, 42, 34, 0.85)';
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  ctx.font = 'bold 148px "Chakra Petch", Arial, sans-serif';
  ctx.fillStyle = 'rgba(185, 42, 34, 0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;

  return new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    roughness: 0.92,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

export function createArenaMaterials(maxAniso: number): ArenaMaterials {
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const regTex = (pair: { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture }) => {
    textures.push(pair.albedo, pair.bump);
    return pair;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const sandTex = regTex(createProceduralPbrPair('sand', '#cab087', '#a88c62', 26, 26, maxAniso, 11));
  const desertOuterTex = regTex(
    createProceduralPbrPair('sand', '#be9f73', '#997d54', 50, 50, maxAniso, 19)
  );
  const brickTex = regTex(createProceduralPbrPair('brick', '#d7c099', '#b59a72', 2.5, 1.2, maxAniso, 23));
  const crateTex = regTex(createProceduralPbrPair('crate', '#94663b', '#5e3c1f', 1, 1, maxAniso, 37));
  const containerBlueTex = regTex(
    createProceduralPbrPair('corrugated', '#2b4764', '#1d3247', 2, 1, maxAniso, 53)
  );
  const containerRustTex = regTex(
    createProceduralPbrPair('corrugated', '#7c3f2c', '#53271a', 2, 1, maxAniso, 61)
  );
  const concreteTex = regTex(
    createProceduralPbrPair('concrete', '#a8a298', '#7d776e', 1.5, 1, maxAniso, 73)
  );

  const sandGround = regMat(
    new THREE.MeshStandardMaterial({
      map: sandTex.albedo,
      bumpMap: sandTex.bump,
      bumpScale: 0.045,
      roughness: 0.92,
      metalness: 0.02,
    })
  );

  const desertOuter = regMat(
    new THREE.MeshStandardMaterial({
      map: desertOuterTex.albedo,
      bumpMap: desertOuterTex.bump,
      bumpScale: 0.06,
      roughness: 0.95,
      metalness: 0.0,
    })
  );

  const sandstoneWall = regMat(
    new THREE.MeshStandardMaterial({
      map: brickTex.albedo,
      bumpMap: brickTex.bump,
      bumpScale: 0.09,
      roughness: 0.88,
      metalness: 0.04,
    })
  );

  const sandstoneTrim = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xbda179,
      roughness: 0.82,
      metalness: 0.05,
    })
  );

  const concreteBarrier = regMat(
    new THREE.MeshStandardMaterial({
      map: concreteTex.albedo,
      bumpMap: concreteTex.bump,
      bumpScale: 0.06,
      roughness: 0.86,
      metalness: 0.06,
    })
  );

  const crateWood = regMat(
    new THREE.MeshStandardMaterial({
      map: crateTex.albedo,
      bumpMap: crateTex.bump,
      bumpScale: 0.08,
      roughness: 0.78,
      metalness: 0.05,
    })
  );

  const crateTrim = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b3d42,
      roughness: 0.36,
      metalness: 0.78,
    })
  );

  const containerBlue = regMat(
    new THREE.MeshStandardMaterial({
      map: containerBlueTex.albedo,
      bumpMap: containerBlueTex.bump,
      bumpScale: 0.11,
      roughness: 0.42,
      metalness: 0.72,
    })
  );

  const containerRust = regMat(
    new THREE.MeshStandardMaterial({
      map: containerRustTex.albedo,
      bumpMap: containerRustTex.bump,
      bumpScale: 0.11,
      roughness: 0.56,
      metalness: 0.58,
    })
  );

  const mesaRock = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xb9966a,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    })
  );

  const siteADecal = regMat(createSiteDecalMaterial('A', maxAniso));
  if (siteADecal.map) textures.push(siteADecal.map);
  const siteBDecal = regMat(createSiteDecalMaterial('B', maxAniso));
  if (siteBDecal.map) textures.push(siteBDecal.map);

  const gunMetal = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e232b,
      roughness: 0.28,
      metalness: 0.88,
    })
  );

  const gunWood = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x6f3c1c,
      roughness: 0.64,
      metalness: 0.08,
    })
  );

  const gunGold = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a938,
      roughness: 0.22,
      metalness: 0.94,
    })
  );

  const gunGrip = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x17191e,
      roughness: 0.85,
      metalness: 0.12,
    })
  );

  return {
    sandGround,
    desertOuter,
    sandstoneWall,
    sandstoneTrim,
    concreteBarrier,
    crateWood,
    crateTrim,
    containerBlue,
    containerRust,
    mesaRock,
    siteADecal,
    siteBDecal,
    gunMetal,
    gunWood,
    gunGold,
    gunGrip,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
