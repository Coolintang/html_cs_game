import * as THREE from 'three';
import type { TankTextureBundle } from './tankTextures';

export const MAP_HALF_SIZE = 138;

export interface MapBoxCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'bunker' | 'rock' | 'barrier';
  destructible?: boolean;
  destroyed?: boolean;
  mesh?: THREE.Object3D;
}

export interface MinimapRect {
  x: number;
  z: number;
  w: number;
  d: number;
  kind: 'building' | 'bunker' | 'ridge' | 'water' | 'rock';
}

export interface TankBattlefieldHandle {
  root: THREE.Group;
  colliders: MapBoxCollider[];
  minimapRects: MinimapRect[];
  laneWaypoints: {
    west: Array<[number, number]>;
    center: Array<[number, number]>;
    east: Array<[number, number]>;
  };
  dispose: () => void;
}

/**
 * Analytical rolling heightfield for our WoT / War Thunder inspired 3-lane hybrid map:
 * - West (-X): Flat terraced ruined town plateau for urban heavy brawling
 * - Center (X ~ 0): Rolling hull-down ridges (cresting ~5.5m) with gentle firing slopes
 * - East (+X): Dipping river valley flank (~ -1.4m creek bed) + flanking knolls
 * - North & South Base approaches: Protective earth berms blocking spawn-to-spawn sniping
 */
export function terrainHeightAt(x: number, z: number): number {
  let h = 0;

  // 1. Center hull-down ridge twin crests (slightly north & south of Z=0 so mid has a tactical saddle)
  const midRidgeS = Math.exp(-((x - 4) * (x - 4)) / 920 - ((z - 22) * (z - 22)) / 520) * 5.2;
  const midRidgeN = Math.exp(-((x + 6) * (x + 6)) / 960 - ((z + 24) * (z + 24)) / 520) * 5.1;
  const midCrown = Math.exp(-(x * x) / 680 - (z * z) / 280) * 3.2;
  h += midRidgeS + midRidgeN + midCrown;

  // 2. East flank gentle knolls overlooking the river valley
  const eastKnollS = Math.exp(-((x - 94) * (x - 94)) / 780 - ((z - 42) * (z - 42)) / 680) * 4.4;
  const eastKnollN = Math.exp(-((x - 96) * (x - 96)) / 780 - ((z + 44) * (z + 44)) / 680) * 4.2;
  h += eastKnollS + eastKnollN;

  // 3. Shallow fordable East river channel running along X ~ 70
  const riverCenter = 70 + Math.sin(z * 0.028) * 10;
  const riverDist = Math.abs(x - riverCenter);
  if (riverDist < 18) {
    const t = Math.cos((riverDist / 18) * (Math.PI / 2));
    // Flatten slightly near the stone bridge at z ~ 0
    const bridgeFlatten = 1 - Math.exp(-(z * z) / 90) * 0.75;
    h -= t * t * 2.1 * bridgeFlatten;
  }

  // 4. Protective Spawn Berms near South (z ~ 88) & North (z ~ -88) flank approaches
  const southBerm = Math.exp(-((x - 16) * (x - 16)) / 720 - ((z - 82) * (z - 82)) / 180) * 3.4;
  const northBerm = Math.exp(-((x + 16) * (x + 16)) / 720 - ((z + 82) * (z + 82)) / 180) * 3.4;
  h += southBerm + northBerm;

  // 5. Flatten West urban town smoothly so buildings sit flush
  if (x < -38) {
    const urbanBlend = THREE.MathUtils.clamp((-38 - x) / 26, 0, 1);
    h *= 1 - urbanBlend * 0.88;
  }

  // 6. Subtle natural micro-undulation across open meadows
  h += Math.sin(x * 0.045) * Math.cos(z * 0.042) * 0.38;

  // 7. Rising natural cliff perimeter outside playable zone (prevents floating void edges)
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  if (edgeDist > MAP_HALF_SIZE + 4) {
    const rim = (edgeDist - (MAP_HALF_SIZE + 4)) / 52;
    const crag = 0.72 + Math.sin(x * 0.09 + z * 0.07) * 0.28;
    h += rim * rim * 34 * crag;
  }

  return h;
}

const _hEps = 0.65;

/**
 * Computes unit surface normal of the rolling terrain at (x, z) so tanks tilt naturally over crests.
 */
export function terrainNormalAt(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const hL = terrainHeightAt(x - _hEps, z);
  const hR = terrainHeightAt(x + _hEps, z);
  const hD = terrainHeightAt(x, z - _hEps);
  const hU = terrainHeightAt(x, z + _hEps);
  return out.set(hL - hR, 2 * _hEps, hD - hU).normalize();
}

export function buildTankBattlefield(
  textures: TankTextureBundle,
  castShadow = true,
): TankBattlefieldHandle {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const colliders: MapBoxCollider[] = [];
  const minimapRects: MinimapRect[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // ============================================================================
  // 1. CONTINUOUS ROLLING HEIGHTFIELD TERRAIN (440m × 440m with vertex biome colors)
  // ============================================================================
  const terrainSize = 440;
  const segs = 128;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segs, segs));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x6d7d52);
  const cRidge = new THREE.Color(0x887f5d);
  const cRoad = new THREE.Color(0x7c715c);
  const cTown = new THREE.Color(0x74726c);
  const cRiver = new THREE.Color(0x4f5a4a);
  const cCliff = new THREE.Color(0x5b5c58);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const vy = terrainHeightAt(vx, vz);
    posAttr.setY(i, vy);

    tmpCol.copy(cGrass);
    // Town cobble/earth tint in West sector
    if (vx < -44 && Math.abs(vz) < 92) {
      const t = THREE.MathUtils.clamp((-44 - vx) / 22, 0, 0.85);
      tmpCol.lerp(cTown, t);
    }
    // Dirt armor lanes running N-S in West, Center, and East
    const nearWestRoad = Math.abs(vx + 72) < 6.5 && Math.abs(vz) < 118;
    const nearEastRoad = Math.abs(vx - 102) < 6.5 && Math.abs(vz) < 115;
    const nearCrossRoad = Math.abs(vz) < 6.2 && Math.abs(vx) < 115;
    if (nearWestRoad || nearEastRoad || nearCrossRoad) {
      tmpCol.lerp(cRoad, 0.62);
    }
    // High ridges & cliffs take rocky ochre/slate tones
    if (vy > 2.2) {
      tmpCol.lerp(cRidge, THREE.MathUtils.clamp((vy - 2.2) / 5.5, 0, 0.72));
    }
    if (vy > 8.5) {
      tmpCol.lerp(cCliff, THREE.MathUtils.clamp((vy - 8.5) / 14, 0, 0.88));
    }
    if (vy < -0.7) {
      tmpCol.lerp(cRiver, 0.65);
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.terrainMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // East Valley shallow shimmering river water ribbon (y = -1.05)
  const waterMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x355c68,
      roughness: 0.14,
      metalness: 0.15,
      transparent: true,
      opacity: 0.84,
      clearcoat: 0.9,
    }),
  );
  const waterGeo = trackGeo(new THREE.PlaneGeometry(28, 300, 12, 32));
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const wz = wPos.getZ(i);
    wPos.setX(i, wPos.getX(i) + 70 + Math.sin(wz * 0.028) * 10);
  }
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.y = -1.05;
  waterMesh.receiveShadow = true;
  root.add(waterMesh);
  minimapRects.push({ x: 70, z: 0, w: 18, d: 260, kind: 'water' });
  minimapRects.push({ x: 0, z: 22, w: 46, d: 34, kind: 'ridge' });
  minimapRects.push({ x: -4, z: -24, w: 46, d: 34, kind: 'ridge' });

  // Shared Architectural & Prop Materials
  const stoneWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.stoneWallMap,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7a3d2b,
      roughness: 0.82,
      metalness: 0.05,
    }),
  );
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.concreteMap,
      roughness: 0.84,
      metalness: 0.08,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x32373b,
      roughness: 0.45,
      metalness: 0.78,
    }),
  );
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67655e,
      roughness: 0.92,
      metalness: 0.03,
    }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c4632,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );

  // Helper to add a grounded multi-part European Townhouse (West Urban Lane)
  let buildingSeq = 0;
  const addTownBuilding = (cx: number, cz: number, w: number, h: number, d: number, ruined = false) => {
    const baseY = terrainHeightAt(cx, cz) - 0.5;
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);

    // Main masonry shell
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), stoneWallMat);
    body.position.y = h / 2;
    body.castShadow = castShadow;
    body.receiveShadow = true;
    grp.add(body);

    // Concrete foundation plinth
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.5, 1.1, d + 0.5)), concreteMat);
    plinth.position.y = 0.55;
    plinth.receiveShadow = true;
    grp.add(plinth);

    // Recessed dark window frames along sides
    const winGeo = trackGeo(new THREE.BoxGeometry(1.5, 1.9, 0.2));
    const cols = Math.max(2, Math.floor(w / 4.2));
    for (let c = 0; c < cols; c++) {
      const wx = -w * 0.36 + (c / Math.max(1, cols - 1)) * (w * 0.72);
      for (const fz of [-d / 2 - 0.06, d / 2 + 0.06]) {
        const win = new THREE.Mesh(winGeo, darkMetalMat);
        win.position.set(wx, h * 0.58, fz);
        grp.add(win);
      }
    }

    // Pitched terracotta roof (or broken rubble rim if ruined)
    if (!ruined) {
      const rise = Math.min(3.8, d * 0.36);
      const slopeLen = Math.hypot(d / 2 + 0.6, rise);
      const ang = Math.atan2(rise, d / 2 + 0.6);
      const slopeGeo = trackGeo(new THREE.BoxGeometry(w + 0.9, 0.3, slopeLen));
      const fSlope = new THREE.Mesh(slopeGeo, roofMat);
      fSlope.position.set(0, h + rise / 2 - 0.1, (d / 2 + 0.6) / 2);
      fSlope.rotation.x = ang;
      fSlope.castShadow = castShadow;
      const bSlope = new THREE.Mesh(slopeGeo, roofMat);
      bSlope.position.set(0, h + rise / 2 - 0.1, -(d / 2 + 0.6) / 2);
      bSlope.rotation.x = -ang;
      bSlope.castShadow = castShadow;
      grp.add(fSlope, bSlope);
    } else {
      const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.25, 0.85, d + 0.25)), concreteMat);
      parapet.position.y = h + 0.3;
      grp.add(parapet);
    }

    root.add(grp);
    buildingSeq++;
    colliders.push({
      id: `bldg_${buildingSeq}`,
      minX: cx - w / 2 - 0.3,
      maxX: cx + w / 2 + 0.3,
      minY: baseY,
      maxY: baseY + h + 2.5,
      minZ: cz - d / 2 - 0.3,
      maxZ: cz + d / 2 + 0.3,
      kind: 'building',
    });
    minimapRects.push({ x: cx, z: cz, w, d, kind: 'building' });
  };

  // ============================================================================
  // 2. WEST URBAN SECTOR — Classic WoT Side-Scraping Streets & Town Square
  // ============================================================================
  const townBlocks: Array<[number, number, number, number, number, boolean]> = [
    [-96, -54, 15, 9.5, 11, false],
    [-96, -16, 14, 7.2, 13, true],
    [-96, 22, 15, 9.2, 12, false],
    [-96, 58, 14, 8.4, 11, false],
    [-54, -46, 13, 8.2, 12, false],
    [-54, -14, 12, 6.4, 10, true],
    [-54, 18, 12, 7.6, 11, true],
    [-54, 52, 13, 8.8, 12, false],
  ];
  for (const [bx, bz, bw, bh, bd, ruined] of townBlocks) {
    addTownBuilding(bx, bz, bw, bh, bd, ruined);
  }

  // ============================================================================
  // 3. CENTER STRATEGIC RIDGE — Military Radio Outpost & Hull-Down Rock Cover
  // ============================================================================
  const addBunker = (cx: number, cz: number, w: number, h: number, d: number) => {
    const baseY = terrainHeightAt(cx, cz) - 0.4;
    const grp = new THREE.Group();
    grp.position.set(cx, baseY, cz);

    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), concreteMat);
    body.position.y = h / 2;
    body.castShadow = castShadow;
    body.receiveShadow = true;

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.8, 0.55, d + 0.8)), concreteMat);
    roof.position.y = h + 0.25;
    roof.castShadow = castShadow;

    const slit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w * 0.58, 0.42, d + 0.16)), darkMetalMat);
    slit.position.y = h * 0.68;

    grp.add(body, roof, slit);
    root.add(grp);
    colliders.push({
      id: `bunker_${cx}_${cz}`,
      minX: cx - w / 2 - 0.25,
      maxX: cx + w / 2 + 0.25,
      minY: baseY,
      maxY: baseY + h + 0.6,
      minZ: cz - d / 2 - 0.25,
      maxZ: cz + d / 2 + 0.25,
      kind: 'bunker',
    });
    minimapRects.push({ x: cx, z: cz, w, d, kind: 'bunker' });
  };

  // Central hill radio bunker & tall steel communications mast (landmark visible map-wide!)
  addBunker(0, 0, 10, 4.2, 7.5);
  {
    const mastY = terrainHeightAt(0, 0) + 4.1;
    const mast = new THREE.Group();
    mast.position.set(0, mastY, 0);
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.48, 16, 8)), darkMetalMat);
    pole.position.y = 8;
    pole.castShadow = castShadow;
    const dish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.1, 0.4, 0.9, 14)), concreteMat);
    dish.rotation.x = Math.PI / 3;
    dish.position.set(0, 14.5, 0.8);
    const crossArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.18, 0.18)), darkMetalMat);
    crossArm.position.y = 11.2;
    mast.add(pole, dish, crossArm);
    root.add(mast);
  }

  // Protected South (Player) & North (Enemy) Base Concrete Cover Bunkers
  addBunker(-22, 96, 12, 3.8, 5.5);
  addBunker(28, 94, 12, 3.8, 5.5);
  addBunker(22, -96, 12, 3.8, 5.5);
  addBunker(-28, -94, 12, 3.8, 5.5);

  // ============================================================================
  // 4. EAST VALLEY STONE ARCH BRIDGE & GRANITE BOULDER OUTCROPS
  // ============================================================================
  {
    const bridge = new THREE.Group();
    bridge.position.set(70, terrainHeightAt(70, 0), 0);
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 0.7, 10.5)), concreteMat);
    deck.position.y = 0.65;
    deck.receiveShadow = true;
    const railN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 1.05, 0.65)), stoneWallMat);
    railN.position.set(0, 1.45, -4.9);
    railN.castShadow = castShadow;
    const railS = railN.clone();
    railS.position.z = 4.9;
    bridge.add(deck, railN, railS);
    root.add(bridge);
  }

  // Strategic rock boulder cover clusters along Center ridge flanks & East valley
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1, 1));
  const rockSpecs: Array<[number, number, number, number]> = [
    [-22, 24, 5.2, 3.6],
    [24, -22, 5.6, 3.8],
    [32, 34, 4.8, 3.2],
    [-28, -32, 4.8, 3.3],
    [94, -18, 5.4, 4.0],
    [92, 24, 5.2, 3.8],
    [52, -52, 4.6, 3.4],
    [54, 56, 4.6, 3.4],
  ];
  for (const [rx, rz, rad, h] of rockSpecs) {
    const ry = terrainHeightAt(rx, rz);
    const rock = new THREE.Mesh(rockGeo, rockMat);
    rock.position.set(rx, ry + h * 0.35, rz);
    rock.scale.set(rad, h * 0.62, rad * 0.88);
    rock.rotation.set(rx * 0.1, rz * 0.2, 0.15);
    rock.castShadow = castShadow;
    rock.receiveShadow = true;
    root.add(rock);

    colliders.push({
      id: `rock_${rx}_${rz}`,
      minX: rx - rad * 0.82,
      maxX: rx + rad * 0.82,
      minY: ry - 1,
      maxY: ry + h,
      minZ: rz - rad * 0.78,
      maxZ: rz + rad * 0.78,
      kind: 'rock',
    });
    minimapRects.push({ x: rx, z: rz, w: rad * 1.6, d: rad * 1.5, kind: 'rock' });
  }

  // ============================================================================
  // 5. DESTRUCTIBLE CONCRETE JERSEY BARRIERS (Smashable by cannon or tank ram!)
  // ============================================================================
  const barrierGeo = trackGeo(new THREE.BoxGeometry(4.4, 1.5, 1.1));
  const barrierSpots: Array<[number, number, number]> = [
    [-74, -30, 0],
    [-74, 34, 0],
    [-34, 4, Math.PI / 2],
    [36, -6, Math.PI / 2],
    [86, 0, Math.PI / 2],
    [52, 0, Math.PI / 2],
    [-12, 48, 0.2],
    [14, -48, -0.2],
  ];
  barrierSpots.forEach(([bx, bz, rotY], idx) => {
    const by = terrainHeightAt(bx, bz);
    const mesh = new THREE.Mesh(barrierGeo, concreteMat);
    mesh.position.set(bx, by + 0.72, bz);
    mesh.rotation.y = rotY;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);

    const halfW = Math.abs(Math.cos(rotY)) * 2.2 + Math.abs(Math.sin(rotY)) * 0.6;
    const halfD = Math.abs(Math.sin(rotY)) * 2.2 + Math.abs(Math.cos(rotY)) * 0.6;
    colliders.push({
      id: `barrier_${idx}`,
      minX: bx - halfW,
      maxX: bx + halfW,
      minY: by,
      maxY: by + 1.6,
      minZ: bz - halfD,
      maxZ: bz + halfD,
      kind: 'barrier',
      destructible: true,
      destroyed: false,
      mesh,
    });
  });

  // ============================================================================
  // 6. INSTANCED ARTICULATED FOREST GROVES (Natural Perimeter & East Flank Cover)
  // ============================================================================
  const treePoints: Array<[number, number, number]> = [];
  // East flank wooded groves & perimeter tree ring
  for (let i = 0; i < 86; i++) {
    const seedA = Math.sin(i * 43.1 + 11.7) * 43758.5453;
    const randA = seedA - Math.floor(seedA);
    const seedB = Math.sin(i * 91.3 + 27.9) * 43758.5453;
    const randB = seedB - Math.floor(seedB);

    let tx: number;
    let tz: number;
    if (i < 34) {
      // East flank wooded hills (keep clear of road X ~ 102 and bridge Z ~ 0)
      tx = 52 + randA * 78;
      tz = (randB * 2 - 1) * 116;
      if (Math.abs(tx - 102) < 11 || (Math.abs(tz) < 14 && tx < 88)) continue;
      if (Math.abs(tx - (70 + Math.sin(tz * 0.028) * 10)) < 12) continue;
    } else {
      // Natural wooded outer perimeter ring (never bare box wall!)
      const ang = ((i - 34) / 52) * Math.PI * 2;
      const dist = MAP_HALF_SIZE - 4 + randA * 22;
      tx = Math.cos(ang) * dist;
      tz = Math.sin(ang) * dist;
    }
    const sc = 0.85 + randB * 0.45;
    treePoints.push([tx, tz, sc]);
  }

  if (treePoints.length > 0) {
    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.48, 3.8, 7));
    trunkGeo.translate(0, 1.9, 0);
    const pineLowerGeo = trackGeo(new THREE.ConeGeometry(2.65, 5.2, 8));
    pineLowerGeo.translate(0, 5.4, 0);
    const pineUpperGeo = trackGeo(new THREE.ConeGeometry(1.95, 4.4, 8));
    pineUpperGeo.translate(0, 8.2, 0);

    const foliageMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.88,
        metalness: 0.0,
      }),
    );

    const trunkInst = new THREE.InstancedMesh(trunkGeo, woodMat, treePoints.length);
    const lowerInst = new THREE.InstancedMesh(pineLowerGeo, foliageMat, treePoints.length);
    const upperInst = new THREE.InstancedMesh(pineUpperGeo, foliageMat, treePoints.length);
    lowerInst.castShadow = castShadow;
    upperInst.castShadow = castShadow;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const leafTints = [0x3c5832, 0x4b683b, 0x354d2d, 0x566c3c];

    treePoints.forEach(([tx, tz, sc], i) => {
      const ty = terrainHeightAt(tx, tz);
      dummy.position.set(tx, ty - 0.15, tz);
      dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      lowerInst.setMatrixAt(i, dummy.matrix);
      upperInst.setMatrixAt(i, dummy.matrix);

      tint.setHex(leafTints[i % leafTints.length]);
      lowerInst.setColorAt(i, tint);
      tint.offsetHSL(0.01, 0.03, 0.06);
      upperInst.setColorAt(i, tint);
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    lowerInst.instanceMatrix.needsUpdate = true;
    upperInst.instanceMatrix.needsUpdate = true;
    if (lowerInst.instanceColor) lowerInst.instanceColor.needsUpdate = true;
    if (upperInst.instanceColor) upperInst.instanceColor.needsUpdate = true;
    trunkInst.computeBoundingSphere();
    lowerInst.computeBoundingSphere();
    upperInst.computeBoundingSphere();

    instancedMeshes.push(trunkInst, lowerInst, upperInst);
    root.add(trunkInst, lowerInst, upperInst);
  }

  return {
    root,
    colliders,
    minimapRects,
    laneWaypoints: {
      west: [
        [-74, -84],
        [-74, -34],
        [-74, 4],
        [-74, 44],
        [-74, 82],
      ],
      center: [
        [0, -82],
        [-14, -36],
        [18, -14],
        [-18, 22],
        [14, 58],
        [0, 86],
      ],
      east: [
        [98, -82],
        [102, -32],
        [96, 4],
        [102, 42],
        [88, 84],
      ],
    },
    dispose: () => {
      instancedMeshes.forEach((im) => im.dispose());
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
