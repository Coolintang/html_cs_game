import * as THREE from 'three';
import { createAnimeSkyTexture, type ArenaMaterials } from './materials';
import type { MapId, RadarBox, TeamId } from './types';
import { createSkyport, disposeSkyport, type SkyportItemId } from './Skyport.mjs';

export interface AabbCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface RampSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  axis: 'x' | 'z';
}

export interface JumpPad {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  launchY: number;
  boostX: number;
  boostZ: number;
}

export interface PortalNode {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  exitYaw: number;
  color: 'cyan' | 'amber';
}

export interface VentPathCheck {
  id: string;
  axis: 'x' | 'z';
  x: number;
  z: number;
  length: number;
  width: number;
  clearance: number;
}

export interface PipePathCheck {
  id: string;
  axis: 'x' | 'z';
  x: number;
  z: number;
  length: number;
  topY: number;
  bottomY: number;
}

export interface ArenaBuildResult {
  wallMeshes: THREE.Object3D[];
  colliders: AabbCollider[];
  ramps: RampSurface[];
  jumpPads: JumpPad[];
  portals: PortalNode[];
  ventPaths: VentPathCheck[];
  pipePaths: PipePathCheck[];
  animatedProps: THREE.Object3D[];
  radarWalls: RadarBox[];
  spawnPoints: Array<{ pos: THREE.Vector3; yaw: number; team: TeamId }>;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  dispose: () => void;
}

export function buildArenaMap(
  scene: THREE.Scene,
  mats: ArenaMaterials,
  mapId: MapId
): ArenaBuildResult {
  const wallMeshes: THREE.Object3D[] = [];
  const colliders: AabbCollider[] = [];
  const ramps: RampSurface[] = [];
  const jumpPads: JumpPad[] = [];
  const portals: PortalNode[] = [];
  const ventPaths: VentPathCheck[] = [];
  const pipePaths: PipePathCheck[] = [];
  const animatedProps: THREE.Object3D[] = [];
  const radarWalls: RadarBox[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const extraTextures: THREE.Texture[] = [];
  const extraMaterials: THREE.Material[] = [];
  const skyportProps: THREE.Object3D[] = [];
  const arenaRoot = new THREE.Group();
  arenaRoot.name = `Arena_${mapId}`;
  scene.add(arenaRoot);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  const addSkyportProp = (
    id: SkyportItemId,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    scale = 1,
    rotX = 0,
    rotZ = 0,
    parent: THREE.Object3D = arenaRoot
  ) => {
    const prop = createSkyport(id, { shadows: true });
    prop.position.set(x, y, z);
    prop.rotation.set(rotX, rotY, rotZ);
    if (scale !== 1) prop.scale.setScalar(scale);
    parent.add(prop);
    skyportProps.push(prop);
    return prop;
  };

  // Clean Windpost painterly shading relies on crisp sunlight & shadows (no wireframe box lines)
  const addInkEdges = (_mesh: THREE.Mesh, _thresholdDeg = 34) => {
    // Intentionally empty — clean sunlit gouache silhouettes match Windpost
  };

  const registerBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    includeOnRadar = true
  ) => {
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
    if (includeOnRadar && y < 1.5 && h >= 1.1) {
      radarWalls.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        isTall: h >= 2.8,
      });
    }
  };

  // Painterly Studio Ghibli Sky Dome (cumulus thunderheads + warm horizon glow)
  if (typeof document !== 'undefined') {
    const skyTex = createAnimeSkyTexture(mapId);
    extraTextures.push(skyTex);
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    extraMaterials.push(skyMat);
    const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(255, 20, 14)), skyMat);
    skyDome.renderOrder = -10;
    arenaRoot.add(skyDome);
  }

  const wallMat =
    mapId === 'warehouse'
      ? mats.warehouseWall
      : mapId === 'mirage'
        ? mats.mirageWall
        : mats.sandstoneWall;
  const trimMat = mapId === 'warehouse' ? mats.crateTrim : mats.sandstoneTrim;

  // Lush rounded Studio Ghibli tree (layered painterly canopy puffs + grounded trunk)
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.52, 2.8, 7));
  const puffGeo = trackGeo(new THREE.IcosahedronGeometry(1.65, 1));
  const addGhibliTree = (x: number, z: number, scale = 1.0, addCollider = false) => {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(trunkGeo, mats.treeTrunk);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    tree.add(trunk);

    const canopyOffsets: Array<[number, number, number, number, THREE.Material]> = [
      [0, 3.6, 0, 1.25, mats.foliageMid],
      [-1.15, 3.1, 0.65, 0.95, mats.foliageDark],
      [1.1, 3.25, -0.55, 1.0, mats.foliageMid],
      [0.2, 4.55, 0.25, 0.92, mats.foliageLight],
    ];
    for (const [ox, oy, oz, s, mat] of canopyOffsets) {
      const puff = new THREE.Mesh(puffGeo, mat);
      puff.position.set(ox, oy, oz);
      puff.scale.setScalar(s);
      puff.castShadow = true;
      tree.add(puff);
    }

    arenaRoot.add(tree);
    if (addCollider) {
      registerBox(x, 0, z, 1.2 * scale, 4.0 * scale, 1.2 * scale, false);
    }
  };

  // Shared Windpost architectural facade geometries (windows, shutters, flowerboxes, timber trim)
  const fWinGeo = trackGeo(new THREE.BoxGeometry(1.1, 1.24, 0.08));
  const fMuntinVGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.24, 0.1));
  const fMuntinHGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.08, 0.1));
  const fShutGeo = trackGeo(new THREE.BoxGeometry(0.36, 1.28, 0.08));
  const fSillGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.24, 0.24));
  const fLeafGeo = trackGeo(new THREE.BoxGeometry(1.16, 0.2, 0.2));
  const fFlowerGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.18, 0.22));

  const addWall = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    withCap = true,
    onRadar = true
  ) => {
    const main = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    main.position.set(x, y + h / 2, z);
    main.castShadow = true;
    main.receiveShadow = true;
    main.userData.surface = 'stone';
    arenaRoot.add(main);
    wallMeshes.push(main);

    const capPad = withCap ? 0.16 : 0;
    if (withCap) {
      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + capPad, 0.28, d + capPad)),
        trimMat
      );
      cap.position.set(x, y + h + 0.14, z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      cap.userData.surface = 'stone';
      arenaRoot.add(cap);
      wallMeshes.push(cap);
    }

    // Windpost timber corner pilasters & shuttered upper-story village windows (strictly >= 2.6m height, zero collision!)
    if (y === 0 && h >= 4.2 && Math.max(w, d) >= 6.0) {
      const isLongX = w >= d;
      const span = isLongX ? w : d;
      const winY = Math.min(h - 1.15, Math.max(2.95, h * 0.62));
      const count = span >= 40 ? 6 : span >= 10 ? 2 : 1;
      const faces = Math.abs(x) > 40 || Math.abs(z) > 40
        ? [isLongX ? (z < 0 ? 1 : -1) : x < 0 ? 1 : -1]
        : [-1, 1];

      for (const face of faces) {
        for (let i = 0; i < count; i++) {
          const frac = count === 1 ? 0 : (i + 0.5) / count - 0.5;
          const offset = frac * (span - 4.4);
          const winGroup = new THREE.Group();
          if (isLongX) {
            winGroup.position.set(x + offset, winY, z + face * (d / 2 + 0.04));
            if (face < 0) winGroup.rotation.y = Math.PI;
          } else {
            winGroup.position.set(x + face * (w / 2 + 0.04), winY, z + offset);
            winGroup.rotation.y = face > 0 ? Math.PI / 2 : -Math.PI / 2;
          }

          const glass = new THREE.Mesh(fWinGeo, mats.windowGlass);
          const mv = new THREE.Mesh(fMuntinVGeo, mats.plasterCream);
          const mh = new THREE.Mesh(fMuntinHGeo, mats.plasterCream);
          const ls = new THREE.Mesh(fShutGeo, mats.shutterSage);
          ls.position.x = -0.76;
          const rs = new THREE.Mesh(fShutGeo, mats.shutterSage);
          rs.position.x = 0.76;
          const sill = new THREE.Mesh(fSillGeo, mats.roofTile);
          sill.position.set(0, -0.74, 0.08);
          const leaves = new THREE.Mesh(fLeafGeo, mats.foliageLight);
          leaves.position.set(0, -0.56, 0.09);
          const flA = new THREE.Mesh(fFlowerGeo, mats.flowerCoral);
          flA.position.set(-0.34, -0.49, 0.12);
          const flB = new THREE.Mesh(fFlowerGeo, mats.flowerCoral);
          flB.position.set(0.28, -0.48, 0.12);

          winGroup.add(glass, mv, mh, ls, rs, sill, leaves, flA, flB);
          arenaRoot.add(winGroup);
        }
      }
    }

    registerBox(x, y, z, w + capPad, h + (withCap ? 0.28 : 0), d + capPad, onRadar);
  };

  const addCrate = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mats.crateWood);
    core.position.set(x, y + h / 2, z);
    core.castShadow = true;
    core.receiveShadow = true;
    core.userData.surface = 'wood';
    addInkEdges(core);
    arenaRoot.add(core);
    wallMeshes.push(core);

    const bandH = Math.min(0.14, h * 0.12);
    const topBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.04, bandH, d + 0.04)),
      mats.crateTrim
    );
    topBand.position.set(x, y + h - bandH / 2 + 0.005, z);
    arenaRoot.add(topBand);

    registerBox(x, y, z, w + 0.04, h + 0.01, d + 0.04, true);
  };

  const addContainer = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    variant: 'blue' | 'rust' | 'olive'
  ) => {
    const mat =
      variant === 'blue'
        ? mats.containerBlue
        : variant === 'olive'
          ? mats.containerOlive
          : mats.containerRust;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    body.position.set(x, y + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.surface = 'metal';
    addInkEdges(body);
    arenaRoot.add(body);
    wallMeshes.push(body);

    const postGeo = trackGeo(new THREE.BoxGeometry(0.22, h + 0.04, 0.22));
    for (const [ox, oz] of [
      [-w / 2 + 0.04, -d / 2 + 0.04],
      [w / 2 - 0.04, -d / 2 + 0.04],
      [-w / 2 + 0.04, d / 2 - 0.04],
      [w / 2 - 0.04, d / 2 - 0.04],
    ]) {
      const post = new THREE.Mesh(postGeo, mats.crateTrim);
      post.position.set(x + ox, y + h / 2, z + oz);
      arenaRoot.add(post);
    }

    registerBox(x, y, z, w + 0.18, h + 0.02, d + 0.18, true);
  };

  const addBarrier = (x: number, z: number, len: number, rotY = 0) => {
    const w = rotY === 0 ? len : 0.92;
    const d = rotY === 0 ? 0.92 : len;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.45, d)), mats.concreteBarrier);
    base.position.set(x, 0.225, z);
    base.castShadow = true;
    base.receiveShadow = true;
    base.userData.surface = 'stone';
    addInkEdges(base);
    const upper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rotY === 0 ? len - 0.04 : 0.48, 0.8, rotY === 0 ? 0.48 : len - 0.04)),
      mats.concreteBarrier
    );
    upper.position.set(x, 0.85, z);
    upper.castShadow = true;
    upper.receiveShadow = true;
    upper.userData.surface = 'stone';
    addInkEdges(upper);
    arenaRoot.add(base, upper);
    wallMeshes.push(base, upper);
    registerBox(x, 0, z, w, 1.25, d, true);
  };

  // Smooth walkable sloped viaduct ramp
  const addRamp = (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    yStart: number,
    yEnd: number,
    axis: 'x' | 'z'
  ) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const run = axis === 'x' ? w : d;
    const rise = yEnd - yStart;
    const hyp = Math.hypot(run, rise);
    const angle = Math.atan2(rise, run);

    const deck = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(axis === 'x' ? hyp : w, 0.26, axis === 'z' ? hyp : d)),
      mats.steelBridge
    );
    deck.position.set(cx, (yStart + yEnd) / 2 - 0.13, cz);
    if (axis === 'x') deck.rotation.z = angle;
    else deck.rotation.x = -angle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    deck.userData.surface = 'metal';
    addInkEdges(deck);
    arenaRoot.add(deck);
    wallMeshes.push(deck);

    const railH = 0.62;
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(axis === 'x' ? hyp : 0.14, railH, axis === 'z' ? hyp : 0.14)),
        mats.crateTrim
      );
      if (axis === 'x') {
        rail.position.set(cx, (yStart + yEnd) / 2 + railH / 2 - 0.13, cz + side * (d / 2 - 0.08));
        rail.rotation.z = angle;
      } else {
        rail.position.set(cx + side * (w / 2 - 0.08), (yStart + yEnd) / 2 + railH / 2 - 0.13, cz);
        rail.rotation.x = -angle;
      }
      addInkEdges(rail);
      arenaRoot.add(rail);
    }

    ramps.push({ minX, maxX, minZ, maxZ, yStart, yEnd, axis });
  };

  // Elevated Ghibli stone-and-timber Skybridge with generous open ends and solid waist-high railings
  const addSkybridge = (
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    openEnds: 'x' | 'z' | 'cross'
  ) => {
    const deckH = 0.34;
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, deckH, d)), mats.steelBridge);
    deck.position.set(x, y - deckH / 2, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    deck.userData.surface = 'stone';
    addInkEdges(deck);
    arenaRoot.add(deck);
    wallMeshes.push(deck);
    registerBox(x, y - deckH, z, w, deckH, d, false);

    const addRailingSeg = (rx: number, rz: number, rw: number, rd: number) => {
      const railH = 0.92;
      const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rw, 0.14, rd)), mats.crateTrim);
      bar.position.set(rx, y + railH, rz);
      bar.userData.surface = 'wood';
      const skirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(rw, 0.44, rd)), mats.steelBridge);
      skirt.position.set(rx, y + 0.22, rz);
      skirt.userData.surface = 'stone';
      addInkEdges(skirt);
      arenaRoot.add(bar, skirt);
      wallMeshes.push(skirt, bar);
      registerBox(rx, y, rz, Math.max(rw, 0.24), railH + 0.07, Math.max(rd, 0.24), false);
    };

    if (openEnds === 'x') {
      for (const side of [-1, 1]) {
        addRailingSeg(x, z + side * (d / 2 - 0.12), w, 0.18);
      }
    } else if (openEnds === 'z') {
      for (const side of [-1, 1]) {
        addRailingSeg(x + side * (w / 2 - 0.12), z, 0.18, d);
      }
    } else {
      // Wide 3.8m Z-gap so players transition smoothly onto Mirage aqueduct pipes without snagging
      const segW = (w - 3.8) / 2;
      if (segW > 0.5) {
        for (const sideZ of [-1, 1]) {
          addRailingSeg(x - (w / 2 - segW / 2), z + sideZ * (d / 2 - 0.12), segW, 0.18);
          addRailingSeg(x + (w / 2 - segW / 2), z + sideZ * (d / 2 - 0.12), segW, 0.18);
        }
      }
    }

    const colH = y - deckH;
    const colGeo = trackGeo(new THREE.BoxGeometry(0.62, colH, 0.62));
    const offsets: Array<[number, number]> =
      openEnds === 'z'
        ? [
            [-w / 2 + 0.45, -d / 2 + 1.2],
            [w / 2 - 0.45, -d / 2 + 1.2],
            [-w / 2 + 0.45, d / 2 - 1.2],
            [w / 2 - 0.45, d / 2 - 1.2],
          ]
        : [
            [-w / 2 + 1.2, -d / 2 + 0.45],
            [-w / 2 + 1.2, d / 2 - 0.45],
            [w / 2 - 1.2, -d / 2 + 0.45],
            [w / 2 - 1.2, d / 2 - 0.45],
          ];
    for (const [ox, oz] of offsets) {
      const col = new THREE.Mesh(colGeo, mats.crateTrim);
      col.position.set(x + ox, colH / 2, z + oz);
      col.castShadow = true;
      col.userData.surface = 'wood';
      addInkEdges(col);
      arenaRoot.add(col);
      wallMeshes.push(col);
      registerBox(x + ox, 0, z + oz, 0.68, colH, 0.68, false);
    }
  };

  // Walkable Laputa Copper Pipe Walkway — guaranteed >= 1.98m under-pipe clearance & flush top deck!
  const addWalkablePipe = (
    id: string,
    x: number,
    y: number,
    z: number,
    length: number,
    axis: 'x' | 'z',
    radius = 0.62
  ) => {
    const cyl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius, length, 14)),
      mats.pipeMetal
    );
    cyl.position.set(x, y, z);
    if (axis === 'x') cyl.rotation.z = Math.PI / 2;
    else cyl.rotation.x = Math.PI / 2;
    cyl.castShadow = true;
    cyl.receiveShadow = true;
    cyl.userData.surface = 'metal';
    arenaRoot.add(cyl);
    wallMeshes.push(cyl);

    const ringGeo = trackGeo(new THREE.CylinderGeometry(radius + 0.1, radius + 0.1, 0.2, 14));
    for (const t of [-0.36, 0, 0.36]) {
      const ring = new THREE.Mesh(ringGeo, mats.crateTrim);
      if (axis === 'x') {
        ring.position.set(x + t * length, y, z);
        ring.rotation.z = Math.PI / 2;
      } else {
        ring.position.set(x, y, z + t * length);
        ring.rotation.x = Math.PI / 2;
      }
      arenaRoot.add(ring);
    }

    // Wide 1.75m timber-stone catwalk deck flush on pipe crown so players never slip off
    const catWidth = 1.75;
    const catW = axis === 'x' ? length : catWidth;
    const catD = axis === 'z' ? length : catWidth;
    const catwalk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(catW, 0.12, catD)), mats.steelBridge);
    catwalk.position.set(x, y + radius - 0.02, z);
    catwalk.userData.surface = 'metal';
    addInkEdges(catwalk);
    arenaRoot.add(catwalk);
    wallMeshes.push(catwalk);

    // Collider covers full catwalk footprint cleanly; underside stays >= y - radius (1.98m+)
    const colBottom = y - radius;
    const colTop = y + radius + 0.04;
    registerBox(x, colBottom, z, catW, colTop - colBottom, catD, false);

    pipePaths.push({
      id,
      axis,
      x,
      z,
      length,
      topY: colTop,
      bottomY: colBottom,
    });
  };

  // Wide Anti-Stuck Crouch Vent Tunnel (3.0m total width -> 2.52m inner passage, 1.64m ceiling)
  const addVentTunnel = (
    id: string,
    x: number,
    z: number,
    length: number,
    axis: 'x' | 'z',
    width = 3.0,
    clearance = 1.64
  ) => {
    const thick = 0.24;
    const w = axis === 'x' ? length : width;
    const d = axis === 'z' ? length : width;

    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, thick, d)), mats.ventDark);
    roof.position.set(x, clearance + thick / 2, z);
    roof.castShadow = true;
    roof.receiveShadow = true;
    roof.userData.surface = 'metal';
    addInkEdges(roof);
    arenaRoot.add(roof);
    wallMeshes.push(roof);
    registerBox(x, clearance, z, w, thick, d, true);

    for (const side of [-1, 1]) {
      const sw = axis === 'x' ? length : thick;
      const sd = axis === 'z' ? length : thick;
      const sx = axis === 'x' ? x : x + side * (width / 2 - thick / 2);
      const sz = axis === 'z' ? z : z + side * (width / 2 - thick / 2);
      const sideWall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(sw, clearance, sd)),
        mats.pipeMetal
      );
      sideWall.position.set(sx, clearance / 2, sz);
      sideWall.castShadow = true;
      sideWall.receiveShadow = true;
      sideWall.userData.surface = 'metal';
      addInkEdges(sideWall);
      arenaRoot.add(sideWall);
      wallMeshes.push(sideWall);
      registerBox(sx, 0, sz, sw, clearance, sd, false);
    }

    // Warm antique brass arch markers above tunnel openings
    const rimGeo = trackGeo(
      new THREE.BoxGeometry(axis === 'x' ? 0.18 : width + 0.12, 0.14, axis === 'z' ? 0.18 : width + 0.12)
    );
    for (const end of [-1, 1]) {
      const rim = new THREE.Mesh(rimGeo, mats.gunGold);
      rim.position.set(
        axis === 'x' ? x + end * (length / 2 - 0.1) : x,
        clearance + thick + 0.08,
        axis === 'z' ? z + end * (length / 2 - 0.1) : z
      );
      addInkEdges(rim);
      arenaRoot.add(rim);
    }

    ventPaths.push({
      id,
      axis,
      x,
      z,
      length,
      width: width - thick * 2,
      clearance,
    });
  };

  // Skyport 07 Spring-Boost Updraft Jump Pad (弹跳台 — preserves exact jumpPads trigger!)
  const addJumpPad = (
    id: string,
    x: number,
    y: number,
    z: number,
    launchY: number,
    boostX = 0,
    boostZ = 0
  ) => {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    addSkyportProp('spring', 0, 0, 0, 0, 1.85, 0, 0, group);

    const floatRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.05, 0.065, 8, 20)),
      mats.jumpPadGlow
    );
    floatRing.rotation.x = Math.PI / 2;
    floatRing.position.y = 0.56;
    floatRing.userData = { anim: 'bob', baseY: 0.56, phase: x + z };
    animatedProps.push(floatRing);

    group.add(floatRing);
    arenaRoot.add(group);

    jumpPads.push({ id, x, y, z, radius: 1.5, launchY, boostX, boostZ });
  };

  // Spirited Wind-Shrine Stone Portal Archways (传送门 — flanked by Skyport energy cells)
  const addPortalPair = (
    idA: string,
    ax: number,
    ay: number,
    az: number,
    yawA: number,
    idB: string,
    bx: number,
    by: number,
    bz: number,
    yawB: number
  ) => {
    const buildGate = (x: number, y: number, z: number, yaw: number, mat: THREE.Material) => {
      const gate = new THREE.Group();
      gate.position.set(x, y, z);
      gate.rotation.y = yaw;

      const arch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.38, 0.18, 10, 24)), mats.concreteBarrier);
      arch.position.y = 1.52;
      arch.castShadow = true;

      const energy = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.2, 20)), mat);
      energy.position.y = 1.52;
      energy.userData = { anim: 'spin' };
      animatedProps.push(energy);

      const pedestal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.18, 0.9)), mats.steelBridge);
      pedestal.position.y = 0.09;
      addInkEdges(pedestal);

      addSkyportProp('cell', -1.24, 0.18, 0, 0.3, 1.25, 0, 0, gate);
      addSkyportProp('cell', 1.24, 0.18, 0, -0.3, 1.25, 0, 0, gate);

      gate.add(arch, energy, pedestal);
      arenaRoot.add(gate);
    };

    buildGate(ax, ay, az, yawA, mats.portalCyan);
    buildGate(bx, by, bz, yawB, mats.portalAmber);

    const safeTarget = (px: number, pz: number, yaw: number) => ({
      x: THREE.MathUtils.clamp(px - Math.sin(yaw) * 2.5, -39.5, 39.5),
      z: THREE.MathUtils.clamp(pz - Math.cos(yaw) * 2.5, -39.5, 39.5),
    });
    const exitFromA = safeTarget(bx, bz, yawB);
    const exitFromB = safeTarget(ax, az, yawA);

    portals.push(
      {
        id: idA,
        x: ax,
        y: ay,
        z: az,
        radius: 1.5,
        targetX: exitFromA.x,
        targetY: by,
        targetZ: exitFromA.z,
        exitYaw: yawB,
        color: 'cyan',
      },
      {
        id: idB,
        x: bx,
        y: by,
        z: bz,
        radius: 1.5,
        targetX: exitFromB.x,
        targetY: ay,
        targetZ: exitFromB.z,
        exitYaw: yawA,
        color: 'amber',
      }
    );
  };

  // Extended lush Ghibli valley meadow outer ground + sunlit playable courtyard floor
  const outerGroundMat = mats.desertOuter;
  const innerGroundMat =
    mapId === 'warehouse'
      ? mats.asphaltGround
      : mapId === 'mirage'
        ? mats.mirageGround
        : mats.sandGround;

  const outerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(440, 440)), outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  arenaRoot.add(outerGround);

  const innerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(88, 88)), innerGroundMat);
  innerGround.rotation.x = -Math.PI / 2;
  innerGround.position.y = 0;
  innerGround.receiveShadow = true;
  innerGround.userData.surface = mapId === 'warehouse' ? 'stone' : 'grass';
  arenaRoot.add(innerGround);
  wallMeshes.push(innerGround);

  // Decorative Windpost wall-mounted street lanterns (high at y = 3.8m along inner perimeter, zero collision!)
  const lanternBracketGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.12, 0.65));
  const lanternCapGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.26, 4));
  const lanternBulbGeo = trackGeo(new THREE.BoxGeometry(0.3, 0.42, 0.3));
  for (const [lx, lz, rotY] of [
    [-22, -43.6, 0],
    [22, -43.6, 0],
    [-22, 43.6, Math.PI],
    [22, 43.6, Math.PI],
    [-43.6, -22, Math.PI / 2],
    [-43.6, 22, Math.PI / 2],
    [43.6, -22, -Math.PI / 2],
    [43.6, 22, -Math.PI / 2],
  ]) {
    const lantern = new THREE.Group();
    lantern.position.set(lx, 3.9, lz);
    lantern.rotation.y = rotY;
    const arm = new THREE.Mesh(lanternBracketGeo, mats.crateTrim);
    arm.position.set(0, 0.2, 0.32);
    const cap = new THREE.Mesh(lanternCapGeo, mats.crateTrim);
    cap.position.set(0, 0.12, 0.56);
    cap.rotation.y = Math.PI / 4;
    const bulb = new THREE.Mesh(lanternBulbGeo, mats.lanternGlow);
    bulb.position.set(0, -0.14, 0.56);
    lantern.add(arm, cap, bulb);
    arenaRoot.add(lantern);
  }

  // Outer stone garden walls
  addWall(0, 0, -45, 92, 6.2, 2.2, true, false);
  addWall(0, 0, 45, 92, 6.2, 2.2, true, false);
  addWall(-45, 0, 0, 2.2, 6.2, 90, true, false);
  addWall(45, 0, 0, 2.2, 6.2, 90, true, false);

  // Corner Miyazaki stone watchtowers with pitched terracotta tile roofs!
  const roofGeo = trackGeo(new THREE.ConeGeometry(5.1, 3.6, 4));
  for (const [tx, tz] of [
    [-45, -45],
    [45, -45],
    [-45, 45],
    [45, 45],
  ]) {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.4, 10.6, 6.4)), wallMat);
    tower.position.set(tx, 5.3, tz);
    tower.castShadow = true;
    addInkEdges(tower);
    arenaRoot.add(tower);

    const roof = new THREE.Mesh(roofGeo, mats.roofTile);
    roof.position.set(tx, 12.3, tz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    addInkEdges(roof, 24);
    arenaRoot.add(roof);
  }

  // Painted courtyard site emblems
  const siteAMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.5, 5.5)), mats.siteADecal);
  siteAMesh.rotation.x = -Math.PI / 2;
  siteAMesh.position.set(-28, 0.025, -24);
  arenaRoot.add(siteAMesh);

  const siteBMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.5, 5.5)), mats.siteBDecal);
  siteBMesh.rotation.x = -Math.PI / 2;
  siteBMesh.position.set(28, 0.025, 24);
  arenaRoot.add(siteBMesh);

  if (mapId === 'dust2') {
    addWall(-15.5, 0, -12, 11, 5.0, 2.6);
    addWall(15.5, 0, -12, 11, 5.0, 2.6);
    addWall(-15.5, 0, 12, 11, 5.0, 2.6);
    addWall(15.5, 0, 12, 11, 5.0, 2.6);

    // Elevated Skybridge spanning East-West across Mid courtyard (y = 4.2m)
    addSkybridge(0, 4.2, 0, 28, 3.8, 'x');
    addRamp(-23, -14, -1.9, 1.9, 0, 4.2, 'x');
    addRamp(14, 23, -1.9, 1.9, 4.2, 0, 'x');

    // Walkable copper pipe FLUSH with West container top (yTop = 3.24 vs container 3.22!) + ramp onto container
    addWalkablePipe('d2-pipe-w', -28, 2.6, -12.5, 15.6, 'z', 0.62);
    addRamp(-29.5, -26.5, 4.8, 12.8, 3.22, 0, 'z');

    // Wide 3.0m crouch-crawl wind tunnels (2.52m inner passage, zero snagging!)
    addVentTunnel('d2-vent-w', -36, 0, 14, 'z');
    addVentTunnel('d2-vent-e', 36, 0, 14, 'z');

    // Wind-crystal jump pads launching onto Mid skybridge
    addJumpPad('jp-south', 0, 0, 18, 13.8, 0, -4.5);
    addJumpPad('jp-north', 0, 0, -18, 13.8, 0, 4.5);

    // Spirited Wind-Shrine portals
    addPortalPair('p-dust-a', -36, 0, -33, Math.PI * 0.75, 'p-dust-b', 36, 0, 33, -Math.PI * 0.25);

    // Ground cover crates & harbor containers
    addCrate(0, 0, 0, 3.4, 1.8, 3.4);
    addContainer(-28, 0, 0, 3.6, 3.2, 9.6, 'blue');
    addContainer(28, 0, 0, 3.6, 3.2, 9.6, 'rust');
    addCrate(-10, 0, -26, 3.0, 2.1, 3.0);
    addWall(12, 0, -28, 6.2, 4.2, 2.4);
    addWall(-12, 0, 28, 6.2, 4.2, 2.4);
    addCrate(10, 0, 26, 3.0, 2.1, 3.0);
    addBarrier(-7.5, -5.5, 4.2, 0);
    addBarrier(7.5, 5.5, 4.2, 0);
  } else if (mapId === 'warehouse') {
    addContainer(-12, 0, -14, 3.6, 3.2, 11, 'blue');
    addContainer(12, 0, 14, 3.6, 3.2, 11, 'rust');
    addContainer(14, 0, -16, 10.5, 3.2, 3.6, 'olive');
    addContainer(-14, 0, 16, 10.5, 3.2, 3.6, 'blue');

    // Elevated central cross Skybridge (y = 4.2m) with dual ramps
    addSkybridge(0, 4.2, 0, 4.2, 30, 'z');
    addRamp(-2.1, 2.1, 15, 24, 4.2, 0, 'z');
    addRamp(-2.1, 2.1, -24, -15, 0, 4.2, 'z');

    // Twin walkable copper pipes FLUSH with container roofs (yTop = 3.24, under-pipe clearance 1.98m!)
    addWalkablePipe('wh-pipe-w', -18.5, 2.6, 0, 28.4, 'z', 0.62);
    addWalkablePipe('wh-pipe-e', 18.5, 2.6, 0, 28.4, 'z', 0.62);

    // Wide 3.0m central wind tunnel underneath skybridge (zero column interference)
    addVentTunnel('wh-vent-mid', 0, 0, 14, 'x');

    // Wind-crystal jump pads launching onto container roofs & pipes
    addJumpPad('jp-wh-w', -26, 0, 0, 13.6, 4.2, 0);
    addJumpPad('jp-wh-e', 26, 0, 0, 13.6, -4.2, 0);
    addJumpPad('jp-wh-mid', -8, 0, 8, 13.6, 3.2, -3.2);

    addPortalPair('p-wh-nw', -35, 0, -31, Math.PI * 0.85, 'p-wh-se', 35, 0, 31, -Math.PI * 0.15);

    addContainer(-30, 0, -12, 3.6, 3.2, 11, 'olive');
    addContainer(30, 0, 12, 3.6, 3.2, 11, 'blue');

    for (const bz of [-22, 0, 22]) {
      const beam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(88, 0.7, 0.9)), mats.crateTrim);
      beam.position.set(0, 10.4, bz);
      addInkEdges(beam);
      arenaRoot.add(beam);
    }

    addBarrier(-12, -28, 5.5, 0);
    addBarrier(12, 28, 5.5, 0);
  } else {
    // Twilight Courtyard (Mirage) — wide 3.8m cross skybridge openings flush with aqueduct pipes!
    addSkybridge(0, 4.0, 0, 10, 10, 'cross');
    addRamp(-14, -5, -2.0, 2.0, 0, 4.0, 'x');
    addRamp(5, 14, -2.0, 2.0, 4.0, 0, 'x');

    // Overhead palace copper aqueducts flush with skybridge (yTop = 4.02, under-pipe clearance 2.76m!)
    addWalkablePipe('mr-pipe-n', 0, 3.38, -14, 18.2, 'z', 0.62);
    addWalkablePipe('mr-pipe-s', 0, 3.38, 14, 18.2, 'z', 0.62);

    // Wide 3.0m courtyard secret passages
    addVentTunnel('mr-vent-w', -24, 0, 14, 'z');
    addVentTunnel('mr-vent-e', 24, 0, 14, 'z');

    addJumpPad('jp-mir-sw', -16, 0, 20, 14.0, 4.5, -4.5);
    addJumpPad('jp-mir-ne', 16, 0, -20, 14.0, -4.5, 4.5);

    addPortalPair('p-mir-a', -34, 0, -26, Math.PI * 0.65, 'p-mir-b', 34, 0, 26, -Math.PI * 0.35);

    for (const [px, pz] of [
      [-14, -14],
      [14, -14],
      [-14, 14],
      [14, 14],
    ]) {
      addWall(px, 0, pz, 3.2, 7.6, 3.2);
    }

    addWall(-10, 0, -28, 10, 4.2, 2.4);
    addWall(10, 0, 28, 10, 4.2, 2.4);
    addCrate(16, 0, -27, 3.2, 2.1, 3.2);
    addCrate(-16, 0, 27, 3.2, 2.1, 3.2);
    addBarrier(-18, -22, 4.5, 0);
    addBarrier(18, 22, 4.5, 0);
  }

  // --- SKYPORT 07 TACTICAL PROPS (cargo, aid, lantern, cell, carbine; zero collider obstruction!) ---
  // CT & T Spawn Supply Depots tucked cleanly along North/South perimeter walls (z = ±41.8, well behind ±36 spawns)
  for (const sideZ of [1, -1]) {
    const zBase = sideZ * 41.8;
    const faceYaw = sideZ > 0 ? 0 : Math.PI;
    // West depot: cargo crate + resting Skyport carbine + field aid kit + guiding lantern
    addSkyportProp('cargo', -8.2, 0, zBase, faceYaw + 0.14, 1.2);
    addSkyportProp('carbine', -8.2, 1.03, zBase, faceYaw + 0.35, 1.25, 0, Math.PI / 2);
    addSkyportProp('aid', -6.85, 0, zBase + sideZ * 0.1, faceYaw - 0.25, 1.25);
    addSkyportProp('lantern', -10.2, 0, zBase + sideZ * 0.2, faceYaw, 1.18);
    // East depot: cargo crate + aid kit atop + energy cell + guiding lantern
    addSkyportProp('cargo', 8.2, 0, zBase, faceYaw - 0.16, 1.2);
    addSkyportProp('aid', 8.2, 0.97, zBase, faceYaw + 0.38, 1.2);
    addSkyportProp('cell', 6.85, 0, zBase + sideZ * 0.15, faceYaw + 0.4, 1.3);
    addSkyportProp('lantern', 10.2, 0, zBase + sideZ * 0.2, faceYaw, 1.18);
  }

  // Map-specific Skyport tactical cover accents (mounted atop existing crates/containers & safe ramp flanks)
  if (mapId === 'dust2') {
    addSkyportProp('cargo', 0, 1.8, 0, 0.42, 1.08);
    addSkyportProp('aid', -1.0, 1.8, 0.85, 0.28, 1.15);
    addSkyportProp('cell', 1.0, 1.8, -0.85, -0.3, 1.25);
    addSkyportProp('lantern', -10, 2.1, -26, 0.2, 1.05);
    addSkyportProp('aid', -10.8, 2.1, -25.2, 0.55, 1.1);
    addSkyportProp('lantern', 10, 2.1, 26, -0.2, 1.05);
    addSkyportProp('aid', 10.8, 2.1, 25.2, -0.55, 1.1);
    addSkyportProp('lantern', -23.5, 0, -3.2, 0, 1.15);
    addSkyportProp('lantern', -23.5, 0, 3.2, 0, 1.15);
    addSkyportProp('lantern', 23.5, 0, -3.2, Math.PI, 1.15);
    addSkyportProp('lantern', 23.5, 0, 3.2, Math.PI, 1.15);
  } else if (mapId === 'warehouse') {
    addSkyportProp('cargo', -12, 3.2, -14, 0.22, 1.15);
    addSkyportProp('cell', -12, 3.2, -12.3, 0.5, 1.3);
    addSkyportProp('lantern', -12, 3.2, -16.2, 0, 1.08);
    addSkyportProp('cargo', 12, 3.2, 14, -0.22, 1.15);
    addSkyportProp('aid', 12, 3.2, 12.3, -0.4, 1.2);
    addSkyportProp('lantern', 12, 3.2, 16.2, Math.PI, 1.08);
    addSkyportProp('lantern', -3.2, 0, 24.5, 0, 1.15);
    addSkyportProp('lantern', 3.2, 0, 24.5, 0, 1.15);
    addSkyportProp('lantern', -3.2, 0, -24.5, Math.PI, 1.15);
    addSkyportProp('lantern', 3.2, 0, -24.5, Math.PI, 1.15);
  } else {
    addSkyportProp('cargo', 16, 2.1, -27, 0.35, 1.12);
    addSkyportProp('aid', 14.9, 2.1, -26.2, 0.6, 1.15);
    addSkyportProp('lantern', 16.9, 2.1, -27.9, 0, 1.05);
    addSkyportProp('cargo', -16, 2.1, 27, -0.35, 1.12);
    addSkyportProp('aid', -14.9, 2.1, 26.2, -0.6, 1.15);
    addSkyportProp('lantern', -16.9, 2.1, 27.9, Math.PI, 1.05);
    addSkyportProp('lantern', 4.1, 4.0, 4.1, 0, 1.05);
    addSkyportProp('lantern', -4.1, 4.0, -4.1, Math.PI, 1.05);
    addSkyportProp('lantern', -14.5, 0, -3.2, 0, 1.15);
    addSkyportProp('lantern', 14.5, 0, 3.2, Math.PI, 1.15);
  }

  // --- WINDPOST PASTORAL ARCHITECTURE & LANDMARKS (zero gameplay collider obstruction!) ---

  // 1. Detailed Windpost Ghibli Cottage (cream plaster, terracotta gable roof, chimney, shuttered windows, flowerboxes, canopy door)
  const addWindpostCottage = (
    cx: number,
    cz: number,
    rotY: number,
    w: number,
    h: number,
    d: number,
    warmTint = false
  ) => {
    const cottage = new THREE.Group();
    cottage.position.set(cx, 0, cz);
    cottage.rotation.y = rotY;

    const wallM = warmTint ? mats.plasterWarm : mats.plasterCream;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallM);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    addInkEdges(body);
    cottage.add(body);

    // Stone plinth foundation
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.35, 0.7, d + 0.35)), mats.concreteBarrier);
    plinth.position.y = 0.35;
    cottage.add(plinth);

    // Pitched terracotta gable roof (two overhanging eaves slopes + ridge cap)
    const roofRise = Math.min(3.4, d * 0.44);
    const slopeLen = Math.hypot(d / 2 + 0.75, roofRise);
    const slopeAngle = Math.atan2(roofRise, d / 2 + 0.75);
    const roofSlopeGeo = trackGeo(new THREE.BoxGeometry(w + 1.1, 0.28, slopeLen));

    const frontSlope = new THREE.Mesh(roofSlopeGeo, mats.terracottaRoof);
    frontSlope.position.set(0, h + roofRise / 2 - 0.1, (d / 2 + 0.75) / 2);
    frontSlope.rotation.x = slopeAngle;
    frontSlope.castShadow = true;
    addInkEdges(frontSlope);

    const backSlope = new THREE.Mesh(roofSlopeGeo, mats.terracottaRoof);
    backSlope.position.set(0, h + roofRise / 2 - 0.1, -(d / 2 + 0.75) / 2);
    backSlope.rotation.x = -slopeAngle;
    backSlope.castShadow = true;
    addInkEdges(backSlope);

    const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 1.2, 0.32, 0.36)), mats.roofTile);
    ridge.position.set(0, h + roofRise, 0);
    cottage.add(frontSlope, backSlope, ridge);

    // Gable end triangles (simple prism fill using rotated 3-sided cylinder)
    const gableGeo = trackGeo(new THREE.ConeGeometry(d / 2, roofRise, 4));
    const lGable = new THREE.Mesh(gableGeo, wallM);
    lGable.scale.set(0.06, 1, 1.38);
    lGable.rotation.y = Math.PI / 4;
    lGable.position.set(-w / 2 + 0.08, h + roofRise / 2, 0);
    const rGable = lGable.clone();
    rGable.position.x = w / 2 - 0.08;
    cottage.add(lGable, rGable);

    // Brick chimney rising above roof
    const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 2.5, 0.95)), mats.chimneyBrick);
    chimney.position.set(w * 0.26, h + roofRise * 0.75, -d * 0.18);
    addInkEdges(chimney);
    cottage.add(chimney);

    // Front teal-glass paned windows with sage shutters & terracotta flowerboxes
    const winGeo = trackGeo(new THREE.BoxGeometry(1.15, 1.35, 0.12));
    const shutterGeo = trackGeo(new THREE.BoxGeometry(0.42, 1.38, 0.1));
    const boxGeo = trackGeo(new THREE.BoxGeometry(1.3, 0.32, 0.36));
    const shrubGeo = trackGeo(new THREE.BoxGeometry(1.12, 0.28, 0.28));

    for (const wx of [-w * 0.26, w * 0.26]) {
      const win = new THREE.Mesh(winGeo, mats.windowGlass);
      win.position.set(wx, h * 0.56, d / 2 + 0.04);
      const lShut = new THREE.Mesh(shutterGeo, mats.shutterSage);
      lShut.position.set(wx - 0.82, h * 0.56, d / 2 + 0.05);
      const rShut = new THREE.Mesh(shutterGeo, mats.shutterSage);
      rShut.position.set(wx + 0.82, h * 0.56, d / 2 + 0.05);
      const fBox = new THREE.Mesh(boxGeo, mats.roofTile);
      fBox.position.set(wx, h * 0.56 - 0.82, d / 2 + 0.16);
      const fGreens = new THREE.Mesh(shrubGeo, mats.foliageLight);
      fGreens.position.set(wx, h * 0.56 - 0.58, d / 2 + 0.16);
      cottage.add(win, lShut, rShut, fBox, fGreens);
    }

    // Wooden door + terracotta awning canopy
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 2.3, 0.14)), mats.fenceWood);
    door.position.set(0, 1.5, d / 2 + 0.04);
    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.16, 0.95)), mats.terracottaRoof);
    awning.position.set(0, 2.85, d / 2 + 0.44);
    awning.rotation.x = 0.28;
    cottage.add(door, awning);

    arenaRoot.add(cottage);
  };

  // 2. Iconic Rotating Valley Windmill Landmark (dramatic skyline focal point behind North wall!)
  const addWindmill = (wx: number, wz: number, yaw = 0) => {
    const mill = new THREE.Group();
    mill.position.set(wx, 0, wz);
    mill.rotation.y = yaw;

    // Stone foundation drum
    const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.85, 4.2, 2.4, 12)), mats.concreteBarrier);
    plinth.position.y = 1.2;
    plinth.castShadow = true;
    addInkEdges(plinth);

    // Tapered cream plaster tower
    const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.35, 3.65, 13.8, 12)), mats.plasterCream);
    tower.position.y = 9.1;
    tower.castShadow = true;
    addInkEdges(tower);

    // Timber observation gallery collar
    const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.15, 3.15, 0.42, 12)), mats.fenceWood);
    collar.position.y = 14.5;

    // Conical terracotta roof + brass spire finial
    const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.05, 4.0, 12)), mats.terracottaRoof);
    roof.position.y = 17.9;
    roof.castShadow = true;
    addInkEdges(roof, 24);

    const finial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.1, 0.18, 1.3, 6)), mats.gunGold);
    finial.position.y = 20.3;

    // Small arched teal-glass tower windows
    const winGeo = trackGeo(new THREE.BoxGeometry(1.0, 1.5, 0.2));
    for (const wy of [6.2, 11.0]) {
      const win = new THREE.Mesh(winGeo, mats.windowGlass);
      win.position.set(0, wy, 3.15 - (wy - 6.2) * 0.08);
      mill.add(win);
    }

    // Rotating 4-sail wooden & cream-canvas rotor hub
    const rotor = new THREE.Group();
    rotor.position.set(0, 14.9, 2.75);
    rotor.userData = { anim: 'windmill' };

    const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 1.2, 10)), mats.crateTrim);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);

    const sparGeo = trackGeo(new THREE.BoxGeometry(0.24, 7.6, 0.18));
    const canvasGeo = trackGeo(new THREE.BoxGeometry(1.55, 6.2, 0.05));
    const ribGeo = trackGeo(new THREE.BoxGeometry(1.62, 0.09, 0.1));

    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;

      const spar = new THREE.Mesh(sparGeo, mats.fenceWood);
      spar.position.y = 3.9;
      arm.add(spar);

      const sail = new THREE.Mesh(canvasGeo, mats.windmillSail);
      sail.position.set(0.86, 4.35, 0.04);
      sail.rotation.y = 0.16;
      sail.castShadow = true;
      arm.add(sail);

      for (const ry of [1.8, 3.4, 5.0, 6.6]) {
        const rib = new THREE.Mesh(ribGeo, mats.fenceWood);
        rib.position.set(0.86, ry, 0.06);
        rib.rotation.y = 0.16;
        arm.add(rib);
      }

      rotor.add(arm);
    }

    animatedProps.push(rotor);
    mill.add(plinth, tower, collar, roof, finial, rotor);
    arenaRoot.add(mill);
  };

  // 3. Festive Windpost Overhead Pennant Bunting Strings (strung high at y = 7.4m, zero collision!)
  const pennantColors = [0xe84826, 0xffcf6b, 0x10a6a7, 0xfff3d1];
  const pennantMats = pennantColors.map((hex) => {
    const m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide });
    extraMaterials.push(m);
    return m;
  });
  const cordMat = new THREE.LineBasicMaterial({ color: 0x4b4036 });
  extraMaterials.push(cordMat);
  const pennantGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.62, 3));

  const addBuntingString = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, flags = 10) => {
    const pts: THREE.Vector3[] = [];
    const segs = flags + 1;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const sag = Math.sin(t * Math.PI) * 1.15;
      pts.push(
        new THREE.Vector3(
          THREE.MathUtils.lerp(x1, x2, t),
          THREE.MathUtils.lerp(y1, y2, t) - sag,
          THREE.MathUtils.lerp(z1, z2, t)
        )
      );
    }
    const lineGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    arenaRoot.add(new THREE.Line(lineGeo, cordMat));

    const yaw = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 1; i <= flags; i++) {
      const p = pts[i];
      const flag = new THREE.Mesh(pennantGeo, pennantMats[i % pennantMats.length]);
      flag.position.set(p.x, p.y - 0.3, p.z);
      flag.rotation.set(Math.PI, yaw + Math.PI / 2, 0);
      arenaRoot.add(flag);
    }
  };

  // 4. Windpost Wooden Ranch Perimeter Fence enclosing outer meadow (±56m)
  const fencePostGeo = trackGeo(new THREE.BoxGeometry(0.26, 1.45, 0.26));
  const fenceRailGeo = trackGeo(new THREE.BoxGeometry(5.8, 0.14, 0.12));
  const addFenceRun = (x1: number, z1: number, x2: number, z2: number) => {
    const dist = Math.hypot(x2 - x1, z2 - z1);
    const steps = Math.max(1, Math.round(dist / 5.8));
    const yaw = Math.atan2(x2 - x1, z2 - z1);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = THREE.MathUtils.lerp(x1, x2, t);
      const pz = THREE.MathUtils.lerp(z1, z2, t);
      const post = new THREE.Mesh(fencePostGeo, mats.fenceWood);
      post.position.set(px, 0.72, pz);
      arenaRoot.add(post);
      if (i < steps) {
        const nx = THREE.MathUtils.lerp(x1, x2, (i + 0.5) / steps);
        const nz = THREE.MathUtils.lerp(z1, z2, (i + 0.5) / steps);
        for (const ry of [0.55, 1.08]) {
          const rail = new THREE.Mesh(fenceRailGeo, mats.fenceWood);
          rail.position.set(nx, ry, nz);
          rail.rotation.y = yaw + Math.PI / 2;
          arenaRoot.add(rail);
        }
      }
    }
  };

  // Place iconic Windmill + Perimeter Windpost Cottages + Ranch Fences (outside ±45m walls, 0 collision risk)
  addWindmill(mapId === 'warehouse' ? -10 : 8, -60, 0.18);

  addWindpostCottage(-59, -18, Math.PI / 2, 10, 6.2, 7.6, false);
  addWindpostCottage(59, 16, -Math.PI / 2, 10.5, 6.4, 7.8, true);
  addWindpostCottage(-24, -61, 0.12, 9.5, 5.8, 7.2, true);
  addWindpostCottage(28, 60, Math.PI - 0.1, 10.2, 6.0, 7.5, false);

  // Overhead festive courtyard bunting strung cleanly between perimeter walls at y = 7.6m
  addBuntingString(-43.8, 7.6, -24, 43.8, 7.6, -24, 16);
  addBuntingString(-43.8, 7.6, 24, 43.8, 7.6, 24, 16);
  if (mapId !== 'warehouse') {
    addBuntingString(-20, 7.4, -12, 20, 7.4, -12, 9);
    addBuntingString(-20, 7.4, 12, 20, 7.4, 12, 9);
  }

  // Ranch fence segments framing the sunlit outer meadow
  addFenceRun(-76, -54, -49, -54);
  addFenceRun(49, -54, 76, -54);
  addFenceRun(-76, 54, -49, 54);
  addFenceRun(49, 54, 76, 54);

  // 5. Single-draw-call InstancedMesh Grass Blades & Windpost Wildflowers in outer meadow & courtyard corners
  const grassGeo = trackGeo(new THREE.ConeGeometry(0.18, 0.72, 4));
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x6fb347, roughness: 0.9, metalness: 0 });
  extraMaterials.push(grassMat);
  const grassCount = 160;
  const grassInst = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  const flowerGeo = trackGeo(new THREE.IcosahedronGeometry(0.17, 0));
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  extraMaterials.push(flowerMat);
  const flowerCount = 96;
  const flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  const flowerHexes = [0xfffbd4, 0xffcf6b, 0xff6846];
  const grassHexes = [0x6fb347, 0x8cc248, 0x4b9448];

  const placeMeadowPoint = (idx: number, minR: number, maxR: number) => {
    const angle = idx * 2.399963229728653; // golden-angle distribution
    const r = minR + ((idx * 37) % 100) / 100 * (maxR - minR);
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
  };

  for (let i = 0; i < grassCount; i++) {
    const pt = placeMeadowPoint(i, 48, 86);
    const sc = 0.8 + ((i * 19) % 10) * 0.07;
    dummy.position.set(pt.x, 0.32 * sc, pt.z);
    dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    grassInst.setColorAt(i, tmpColor.setHex(grassHexes[i % grassHexes.length]));
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  arenaRoot.add(grassInst);

  for (let i = 0; i < flowerCount; i++) {
    const pt = placeMeadowPoint(i + 200, 48, 82);
    const sc = 0.85 + ((i * 13) % 8) * 0.07;
    dummy.position.set(pt.x, 0.22 * sc, pt.z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    flowerInst.setMatrixAt(i, dummy.matrix);
    flowerInst.setColorAt(i, tmpColor.setHex(flowerHexes[i % flowerHexes.length]));
  }
  flowerInst.instanceMatrix.needsUpdate = true;
  if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
  flowerInst.computeBoundingSphere();
  arenaRoot.add(flowerInst);

  // Lush Miyazaki rolling valley hills framing the compound horizon
  const hillGeo = trackGeo(new THREE.SphereGeometry(26, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52));
  for (const [hx, hz, sx, sy] of [
    [-92, -88, 1.8, 0.9],
    [102, -82, 2.0, 1.15],
    [-108, 38, 1.7, 0.85],
    [112, 68, 2.1, 1.0],
    [12, -112, 2.4, 0.95],
    [-22, 114, 2.2, 1.05],
  ]) {
    const hill = new THREE.Mesh(hillGeo, mats.mesaRock);
    hill.position.set(hx, -2.5, hz);
    hill.scale.set(sx, sy, sx * 0.85);
    arenaRoot.add(hill);
  }

  // Perimeter Windpost oak tree groves peeking gracefully above compound walls
  for (const [tx, tz, sc] of [
    [-53, -34, 1.9],
    [-55, 8, 2.1],
    [-52, 34, 1.8],
    [53, -32, 2.0],
    [55, -2, 1.85],
    [52, 34, 2.1],
    [-38, -53, 2.0],
    [26, -54, 1.9],
    [-14, 54, 2.1],
    [42, 53, 1.85],
  ]) {
    addGhibliTree(tx, tz, sc, false);
  }

  // Distant Laputa-inspired floating sky-islands high on the horizon
  const skyIslandGeo = trackGeo(new THREE.ConeGeometry(8, 11, 7));
  const skyCapGeo = trackGeo(new THREE.CylinderGeometry(8.4, 7.6, 2.4, 7));
  for (const [ix, iy, iz, isc] of [
    [-75, 42, -98, 1.1],
    [88, 48, -92, 0.85],
  ]) {
    const island = new THREE.Group();
    island.position.set(ix, iy, iz);
    island.scale.setScalar(isc);
    const rock = new THREE.Mesh(skyIslandGeo, mats.concreteBarrier);
    rock.rotation.x = Math.PI;
    rock.position.y = -5.2;
    const cap = new THREE.Mesh(skyCapGeo, mats.foliageMid);
    cap.position.y = 0.6;
    island.add(rock, cap);
    island.userData = { anim: 'bob', baseY: iy, phase: ix };
    animatedProps.push(island);
    arenaRoot.add(island);
  }

  // Single-draw-call sunlit drifting dandelion/pollen motes (56 points — ultra-lightweight Ghibli magic!)
  const moteCount = 56;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 76;
    motePos[i * 3 + 1] = 1.2 + Math.abs(Math.sin(i * 78.233)) * 10.5;
    motePos[i * 3 + 2] = (Math.cos(i * 39.425) * 23421.631 % 1) * 76;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: mapId === 'mirage' ? 0xffe6a8 : 0xfffce0,
    size: 0.24,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
  });
  extraMaterials.push(moteMat);
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.userData = { anim: 'drift' };
  animatedProps.push(motes);
  arenaRoot.add(motes);

  const spawnPoints: Array<{ pos: THREE.Vector3; yaw: number; team: TeamId }> = [
    { pos: new THREE.Vector3(0, 0, 36), yaw: 0, team: 'CT' },
    { pos: new THREE.Vector3(-32, 0, 31), yaw: -0.6, team: 'CT' },
    { pos: new THREE.Vector3(30, 0, 33), yaw: 0.6, team: 'CT' },
    { pos: new THREE.Vector3(-20, 0, 35), yaw: -0.2, team: 'CT' },
    { pos: new THREE.Vector3(0, 0, -36), yaw: Math.PI, team: 'T' },
    { pos: new THREE.Vector3(32, 0, -31), yaw: Math.PI - 0.6, team: 'T' },
    { pos: new THREE.Vector3(-30, 0, -33), yaw: Math.PI + 0.6, team: 'T' },
    { pos: new THREE.Vector3(20, 0, -35), yaw: Math.PI - 0.2, team: 'T' },
  ];

  // Windpost-calibrated Miyazaki sunlit lighting & airy horizon mist
  const atmosphere =
    mapId === 'warehouse'
      ? {
          skyColor: 0x3f9fe5,
          fogColor: 0xaad8ea,
          fogDensity: 0.0033,
          sunColor: 0xfff5db,
          sunIntensity: 1.9,
          hemiSky: 0xd2f0ff,
          hemiGround: 0x6f9678,
        }
      : mapId === 'mirage'
        ? {
            skyColor: 0xeb8f70,
            fogColor: 0xf4cfa6,
            fogDensity: 0.0035,
            sunColor: 0xffe0ad,
            sunIntensity: 1.95,
            hemiSky: 0xffe8cf,
            hemiGround: 0x99795c,
          }
        : {
            skyColor: 0x4ca8ec,
            fogColor: 0xb3dbe8,
            fogDensity: 0.0032,
            sunColor: 0xfff4d6,
            sunIntensity: 1.95,
            hemiSky: 0xd4f0ff,
            hemiGround: 0x72a158,
          };

  return {
    wallMeshes,
    colliders,
    ramps,
    jumpPads,
    portals,
    ventPaths,
    pipePaths,
    animatedProps,
    radarWalls,
    spawnPoints,
    ...atmosphere,
    dispose: () => {
      skyportProps.forEach((p) => disposeSkyport(p));
      scene.remove(arenaRoot);
      geometries.forEach((g) => g.dispose());
      extraTextures.forEach((t) => t.dispose());
      extraMaterials.forEach((m) => m.dispose());
    },
  };
}
