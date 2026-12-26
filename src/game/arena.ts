// SKYPORT08
import {field,drawField,batchDetails} from './SkyportMaps.mjs';
import * as THREE from 'three';
import { type ArenaMaterials } from './materials';
import type { MapId, RadarBox, TeamId } from './types';
import { createSkyport, disposeSkyport, type SkyportItemId } from './Skyport.mjs';
import {
  BERTH4_PALETTE,
  BERTH4_SUN_DIR,
  createBerth4ContainerTexture,
  createBerth4RainSystem,
  createBerth4Sea,
  createBerth4Sky,
  createChainlinkFenceTexture,
  createHarborSignTexture,
} from './berth4Atmosphere';
import {
  MAP_SKY_PRESETS,
  createRealisticAtmosphericSky,
  enhanceRealisticPbr,
} from './realisticPbr';
import {
  buildSaltlineEnvironment,
  type EnvironmentBuildHandle,
} from './rendering/EnvironmentBuilder';

export interface AabbCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  destructibleId?: string;
}

export interface DestructibleObstacleEntry {
  id: string;
  objects: THREE.Object3D[];
  box: AabbCollider;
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
  arenaRoot: THREE.Group;
  wallMeshes: THREE.Object3D[];
  colliders: AabbCollider[];
  destructibleMap: Map<string, DestructibleObstacleEntry>;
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
  hemiIntensity?: number;
  sunDir?: THREE.Vector3;
  useStormPmrem?: boolean;
  skyPresetKey?: keyof typeof MAP_SKY_PRESETS;
  mapWarmth?: number;
  environmentHandle?: EnvironmentBuildHandle;
  dispose: () => void;
}

export function buildArenaMap(
  scene: THREE.Scene,
  mats: ArenaMaterials,
  mapId: MapId
): ArenaBuildResult {
  const wallMeshes: THREE.Object3D[] = [];
  const colliders: AabbCollider[] = [];
  const destructibleMap = new Map<string, DestructibleObstacleEntry>();
  let destructibleSeq = 0;
  let glassSeq = 0;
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
    includeOnRadar = true,
    destructibleId?: string
  ): AabbCollider => {
    const box: AabbCollider = {
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      ...(destructibleId ? { destructibleId } : {}),
    };
    colliders.push(box);
    if (includeOnRadar && y < 1.5 && h >= 1.1) {
      radarWalls.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        isTall: h >= 2.8,
        ...(destructibleId ? { destructibleId } : {}),
      });
    }
    return box;
  };

  // Live procedural atmospheric GLSL sky dome for every map (storm-dawn for berth4; realistic Rayleigh/Mie skies for dust2/warehouse/mirage)
  if (mapId === 'berth4') {
    const berthSky = createBerth4Sky();
    trackGeo(berthSky.geometry);
    extraMaterials.push(berthSky.material);
    extraTextures.push(berthSky.noiseTex);
    animatedProps.push(berthSky.mesh);
    arenaRoot.add(berthSky.mesh);
  } else {
    const atmosSky = createRealisticAtmosphericSky(mapId);
    trackGeo(atmosSky.geometry);
    extraMaterials.push(atmosSky.material);
    extraTextures.push(atmosSky.noiseTex);
    animatedProps.push(atmosSky.mesh);
    arenaRoot.add(atmosSky.mesh);
  }

  const wallMat =
    mapId === 'berth4'
      ? mats.berth4Wall
      : mapId === 'warehouse'
        ? mats.warehouseWall
        : mapId === 'mirage'
          ? mats.mirageWall
          : mats.sandstoneWall;
  const trimMat =
    mapId === 'berth4'
      ? mats.gunDarkSteel
      : mapId === 'warehouse'
        ? mats.crateTrim
        : mats.sandstoneTrim;

  // Dedicated weathered corrugated shipping container materials for Berth 04 (matching Jimao palette)
  const berth4ContainerMats: Record<'red' | 'blue' | 'green' | 'teal' | 'yellow' | 'white', THREE.MeshStandardMaterial> | null =
    mapId === 'berth4'
      ? (() => {
          const specs: Array<['red' | 'blue' | 'green' | 'teal' | 'yellow' | 'white', string, string, number]> = [
            ['red', '#7d2219', 'SLTU 482915 7', 101],
            ['blue', '#1f3e66', 'HBMU 307144 2', 202],
            ['green', '#2c5944', 'NRDU 665201 9', 303],
            ['teal', '#1f5d63', 'OKTU 119873 4', 404],
            ['yellow', '#b98a1c', 'VSLU 850362 1', 505],
            ['white', '#a4aaae', 'TQLU 274590 6', 606],
          ];
          const mapOut = {} as Record<'red' | 'blue' | 'green' | 'teal' | 'yellow' | 'white', THREE.MeshStandardMaterial>;
          for (const [k, hex, code, seed] of specs) {
            const tex = createBerth4ContainerTexture(hex, code, seed, 4);
            if (tex) extraTextures.push(tex);
            const m = enhanceRealisticPbr(
              new THREE.MeshStandardMaterial({
                map: tex || undefined,
                color: tex ? 0xffffff : hex,
                roughness: 0.42,
                metalness: 0.30,
                envMapIntensity: 1.4,
              }),
              'corrugated_metal'
            );
            extraMaterials.push(m);
            mapOut[k] = m;
          }
          return mapOut;
        })()
      : null;

  const berth4ConcreteMat =
    mapId === 'berth4'
      ? (() => {
          const m = enhanceRealisticPbr(
            new THREE.MeshStandardMaterial({
              color: BERTH4_PALETTE.concrete,
              roughness: 0.62,
              metalness: 0.06,
              envMapIntensity: 1.15,
            }),
            'concrete_weathered'
          );
          extraMaterials.push(m);
          return m;
        })()
      : mats.concreteBarrier;

  const berth4SteelDeckMat =
    mapId === 'berth4'
      ? (() => {
          const m = new THREE.MeshStandardMaterial({
            color: BERTH4_PALETTE.steelDark,
            roughness: 0.36,
            metalness: 0.62,
            envMapIntensity: 1.45,
          });
          extraMaterials.push(m);
          return m;
        })()
      : mats.steelBridge;

  // Shared tactical materials for shatterable transparent glass & CT/T high-ground banners
  const breakableGlassMat = new THREE.MeshStandardMaterial({
    color: mapId === 'berth4' ? 0x7ea6b8 : 0x9ce8f7,
    emissive: mapId === 'berth4' ? 0x10222c : 0x164452,
    emissiveIntensity: mapId === 'berth4' ? 0.16 : 0.28,
    roughness: 0.08,
    metalness: 0.32,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const glassSheenMat = new THREE.MeshBasicMaterial({
    color: mapId === 'berth4' ? 0xd9e8f0 : 0xe6fbff,
    transparent: true,
    opacity: mapId === 'berth4' ? 0.32 : 0.54,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ctBannerMat = new THREE.MeshStandardMaterial({
    color: mapId === 'berth4' ? 0x264e78 : 0x1f6fb2,
    roughness: 0.52,
    metalness: mapId === 'berth4' ? 0.28 : 0.08,
  });
  const tBannerMat = new THREE.MeshStandardMaterial({
    color: mapId === 'berth4' ? 0x8a3222 : 0xc23b2b,
    roughness: 0.52,
    metalness: mapId === 'berth4' ? 0.28 : 0.08,
  });
  extraMaterials.push(breakableGlassMat, glassSheenMat, ctBannerMat, tBannerMat);

  // Articulated coastal umbrella-pine / olive canopy tree (organic flared trunk + spreading boughs + 3-tier painterly pads)
  const treeTrunkProfile = [
    new THREE.Vector2(0.62, 0.0),
    new THREE.Vector2(0.46, 0.45),
    new THREE.Vector2(0.36, 1.35),
    new THREE.Vector2(0.31, 2.35),
    new THREE.Vector2(0.24, 3.15),
  ];
  const trunkGeo = trackGeo(new THREE.LatheGeometry(treeTrunkProfile, 10));
  const boughGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.21, 1.95, 7));
  const canopyPadGeo = trackGeo(new THREE.SphereGeometry(1.55, 11, 8));
  const addCanopyTree = (x: number, z: number, scale = 1.0, addCollider = false) => {
    const tree = new THREE.Group();
    tree.position.set(x, 0, z);
    tree.scale.setScalar(scale);

    const seedAngle = Math.sin(x * 12.7 + z * 31.3) * 3.14;
    tree.rotation.y = seedAngle;

    const trunk = new THREE.Mesh(trunkGeo, mats.treeTrunk);
    trunk.rotation.z = Math.sin(x * 0.7) * 0.06;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    tree.add(trunk);

    // 4 spreading boughs carrying the layered umbrella crown
    for (let b = 0; b < 4; b++) {
      const ang = (b * Math.PI * 2) / 4 + 0.35;
      const bough = new THREE.Mesh(boughGeo, mats.treeTrunk);
      bough.position.set(Math.cos(ang) * 0.62, 2.95 + (b % 2) * 0.18, Math.sin(ang) * 0.62);
      bough.rotation.z = -Math.cos(ang) * 0.62;
      bough.rotation.x = Math.sin(ang) * 0.62;
      bough.castShadow = true;
      tree.add(bough);
    }

    // Painterly 3-tier flattened canopy strata (deep underside -> lush mid -> sunlit crown)
    const canopyClusters: Array<[number, number, number, number, number, THREE.Material]> = [
      [-1.18, 3.35, 0.72, 1.05, 0.56, mats.foliageDark],
      [1.15, 3.3, -0.68, 1.02, 0.55, mats.foliageDark],
      [0.12, 3.25, 1.08, 0.92, 0.52, mats.foliageDark],
      [0.0, 3.85, 0.0, 1.32, 0.62, mats.foliageMid],
      [-0.85, 4.05, -0.58, 0.98, 0.56, mats.foliageMid],
      [0.92, 4.1, 0.55, 0.96, 0.54, mats.foliageMid],
      [0.18, 4.65, 0.12, 1.04, 0.52, mats.foliageLight],
      [-0.55, 4.5, 0.45, 0.76, 0.48, mats.foliageLight],
    ];
    for (const [ox, oy, oz, sx, sy, mat] of canopyClusters) {
      const pad = new THREE.Mesh(canopyPadGeo, mat);
      pad.position.set(ox, oy, oz);
      pad.scale.set(sx, sy, sx * 0.94);
      pad.rotation.set(oz * 0.08, ox * 0.4, -ox * 0.07);
      pad.castShadow = true;
      pad.receiveShadow = true;
      tree.add(pad);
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

  const districtWallMats = new Map<number, THREE.MeshStandardMaterial>();
  const getWallMat = (colorHex?: number) => {
    if (colorHex === undefined) return wallMat;
    let m = districtWallMats.get(colorHex);
    if (!m) {
      m = wallMat.clone();
      m.color = new THREE.Color(colorHex);
      districtWallMats.set(colorHex, m);
      extraMaterials.push(m);
    }
    return m;
  };

  const addWall = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    withCap = true,
    onRadar = true,
    wallColorHex?: number
  ) => {
    // Only interior walls (onRadar === true) are destructible; perimeter walls stay indestructible
    const destId = onRadar ? `obs-${destructibleSeq++}` : undefined;
    const ownedObjects: THREE.Object3D[] = [];

    const main = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), getWallMat(wallColorHex));
    main.position.set(x, y + h / 2, z);
    main.castShadow = true;
    main.receiveShadow = true;
    main.userData.surface = 'stone';
    if (destId) main.userData.destructibleId = destId;
    arenaRoot.add(main);
    wallMeshes.push(main);
    ownedObjects.push(main);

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
      if (destId) cap.userData.destructibleId = destId;
      arenaRoot.add(cap);
      wallMeshes.push(cap);
      ownedObjects.push(cap);
    }

    // Windpost timber corner pilasters & shuttered upper-story village windows (strictly non-Berth04 pastoral maps)
    if (mapId !== 'berth4' && y === 0 && h >= 4.2 && Math.max(w, d) >= 6.0) {
      const isLongX = w >= d;
      const span = isLongX ? w : d;
      const winY = Math.min(h - 1.15, Math.max(2.95, h * 0.62));
      const count = span >= 40 ? 6 : span >= 10 ? 2 : 1;
      const faces = !onRadar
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
          ownedObjects.push(winGroup);
        }
      }
    }

    const box = registerBox(
      x,
      y,
      z,
      w + capPad,
      h + (withCap ? 0.28 : 0),
      d + capPad,
      onRadar,
      destId
    );
    if (destId) {
      destructibleMap.set(destId, { id: destId, objects: ownedObjects, box });
    }
  };

  const addCrate = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const destId = `obs-${destructibleSeq++}`;
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mats.crateWood);
    core.position.set(x, y + h / 2, z);
    core.castShadow = true;
    core.receiveShadow = true;
    core.userData.surface = 'wood';
    core.userData.penetrable = true;
    core.userData.destructibleId = destId;
    addInkEdges(core);
    arenaRoot.add(core);
    wallMeshes.push(core);

    const bandH = Math.min(0.14, h * 0.12);
    const topBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.04, bandH, d + 0.04)),
      mats.crateTrim
    );
    topBand.position.set(x, y + h - bandH / 2 + 0.005, z);
    topBand.userData.destructibleId = destId;
    topBand.userData.penetrable = true;
    const sideBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(Math.min(0.12, w * 0.18), h * 0.72, d + 0.05)),
      mats.crateTrim
    );
    sideBand.position.set(x, y + h * 0.42, z);
    sideBand.userData.destructibleId = destId;
    sideBand.userData.penetrable = true;
    arenaRoot.add(topBand, sideBand);

    const box = registerBox(x, y, z, w + 0.04, h + 0.01, d + 0.04, true, destId);
    destructibleMap.set(destId, { id: destId, objects: [core, topBand, sideBand], box });
  };

  /** Breakable transparent glass window. Visible sightline; shatters on first bullet/knife leaving frame intact. */
  const addGlassWindow = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    withFrame = true
  ) => {
    const glassId = `glass-${glassSeq++}`;
    const glassObjects: THREE.Object3D[] = [];
    const alongX = w >= d;
    const paneW = alongX ? Math.max(0.24, w - (withFrame ? 0.14 : 0)) : Math.max(0.08, w);
    const paneD = alongX ? Math.max(0.08, d) : Math.max(0.24, d - (withFrame ? 0.14 : 0));
    const paneH = Math.max(0.24, h - (withFrame ? 0.14 : 0));

    const pane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(paneW, paneH, paneD)), breakableGlassMat);
    pane.position.set(x, y + h / 2, z);
    pane.renderOrder = 3;
    pane.userData.surface = 'glass';
    pane.userData.glassId = glassId;
    pane.userData.destructibleId = glassId;
    arenaRoot.add(pane);
    wallMeshes.push(pane);
    glassObjects.push(pane);

    // Two subtle diagonal specular glints so transparent glass reads clearly against sunlit sky
    const span = alongX ? paneW : paneD;
    const sheenLen = Math.min(span, paneH) * 0.74;
    for (const [offset, width] of [
      [-span * 0.14, 0.1],
      [span * 0.12, 0.055],
    ] as const) {
      const sheenGeo = alongX
        ? trackGeo(new THREE.BoxGeometry(width, sheenLen, paneD + 0.02))
        : trackGeo(new THREE.BoxGeometry(paneW + 0.02, sheenLen, width));
      const sheen = new THREE.Mesh(sheenGeo, glassSheenMat);
      sheen.position.set(
        x + (alongX ? offset : 0),
        y + h / 2,
        z + (alongX ? 0 : offset)
      );
      if (alongX) sheen.rotation.z = -0.58;
      else sheen.rotation.x = 0.58;
      sheen.renderOrder = 4;
      arenaRoot.add(sheen);
      glassObjects.push(sheen);
    }

    if (withFrame) {
      const ft = 0.11;
      const fd = Math.max(0.16, alongX ? d + 0.06 : w + 0.06);
      const topBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(alongX ? w : fd, ft, alongX ? fd : d)),
        mats.gunDarkSteel
      );
      topBar.position.set(x, y + h - ft / 2, z);
      const botBar = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(alongX ? w : fd, ft, alongX ? fd : d)),
        mats.gunDarkSteel
      );
      botBar.position.set(x, y + ft / 2, z);
      arenaRoot.add(topBar, botBar);
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(alongX ? ft : fd, h, alongX ? fd : ft)),
          mats.gunDarkSteel
        );
        post.position.set(
          x + (alongX ? side * (w / 2 - ft / 2) : 0),
          y + h / 2,
          z + (alongX ? 0 : side * (d / 2 - ft / 2))
        );
        arenaRoot.add(post);
      }
    }

    const box = registerBox(x, y, z, Math.max(w, 0.22), h, Math.max(d, 0.22), false, glassId);
    destructibleMap.set(glassId, { id: glassId, objects: glassObjects, box });
  };

  /** Elevated CT/T high-ground sniper platform with smooth ramp, head-glitch parapet, team banner, shatterable glass & wood flank crate. */
  const addVantageTower = (cfg: {
    x: number;
    z: number;
    y: number;
    w: number;
    d: number;
    team: 'CT' | 'T';
    faceDir: 'N' | 'S' | 'E' | 'W';
    rampSide: 'N' | 'S' | 'E' | 'W';
    rampLen: number;
    rampW: number;
  }) => {
    const { x, z, y, w, d, team, faceDir, rampSide, rampLen, rampW } = cfg;
    const deckH = 0.34;
    const bannerMat = team === 'CT' ? ctBannerMat : tBannerMat;

    // Main elevated deck (walkable top, open walkthrough underside)
    const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, deckH, d)), berth4SteelDeckMat);
    deck.position.set(x, y - deckH / 2, z);
    deck.castShadow = true;
    deck.receiveShadow = true;
    deck.userData.surface = mapId === 'berth4' ? 'metal' : 'stone';
    arenaRoot.add(deck);
    wallMeshes.push(deck);
    registerBox(x, y - deckH, z, w, deckH, d, false);

    // 4 corner structural columns (wide open center beneath platform)
    const colH = y - deckH;
    const colGeo = trackGeo(new THREE.BoxGeometry(0.42, colH, 0.42));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = x + sx * (w / 2 - 0.28);
        const cz = z + sz * (d / 2 - 0.28);
        const col = new THREE.Mesh(colGeo, mapId === 'berth4' ? mats.gunDarkSteel : mats.crateTrim);
        col.position.set(cx, colH / 2, cz);
        col.castShadow = true;
        col.receiveShadow = true;
        col.userData.surface = mapId === 'berth4' ? 'metal' : 'wood';
        arenaRoot.add(col);
        wallMeshes.push(col);
        registerBox(cx, 0, cz, 0.44, colH, 0.44, false);
      }
    }

    // Smooth walkable access ramp
    if (rampSide === 'W') {
      addRamp(x - w / 2 - rampLen, x - w / 2, z - rampW / 2, z + rampW / 2, 0, y, 'x');
    } else if (rampSide === 'E') {
      addRamp(x + w / 2, x + w / 2 + rampLen, z - rampW / 2, z + rampW / 2, y, 0, 'x');
    } else if (rampSide === 'N') {
      addRamp(x - rampW / 2, x + rampW / 2, z - d / 2 - rampLen, z - d / 2, 0, y, 'z');
    } else {
      addRamp(x - rampW / 2, x + rampW / 2, z + d / 2, z + d / 2 + rampLen, y, 0, 'z');
    }

    // Helper for adding parapet / side guard segments
    const addDeckParapet = (px: number, pz: number, pw: number, ph: number, pd: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(pw, ph, pd)), mat);
      m.position.set(px, y + ph / 2, pz);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.surface = 'stone';
      arenaRoot.add(m);
      wallMeshes.push(m);
      registerBox(px, y, pz, pw, ph, pd, false);
    };

    const pThick = 0.3;
    const frontH = 1.12; // Head-glitch / crouch cover height
    const sideH = 0.92;
    const sides: Array<'N' | 'S' | 'E' | 'W'> = ['N', 'S', 'E', 'W'];

    for (const side of sides) {
      const isNS = side === 'N' || side === 'S';
      const dir = side === 'S' || side === 'E' ? 1 : -1;
      const edgeSpan = isNS ? w : d;
      const cx = isNS ? x : x + dir * (w / 2 - pThick / 2);
      const cz = isNS ? z + dir * (d / 2 - pThick / 2) : z;

      if (side === faceDir) {
        // Front head-glitch parapet + team strip + 2 breakable sniper glass panes above
        addDeckParapet(cx, cz, isNS ? w : pThick, frontH, isNS ? pThick : d, berth4ConcreteMat);

        // Team-colored exterior stripe (industrial weathered stripe on Berth 04)
        const banner = new THREE.Mesh(
          trackGeo(
            new THREE.BoxGeometry(
              isNS ? w * 0.78 : 0.08,
              mapId === 'berth4' ? 0.28 : 0.56,
              isNS ? 0.08 : d * 0.78
            )
          ),
          bannerMat
        );
        banner.position.set(
          isNS ? x : x + dir * (w / 2 + 0.04),
          y + 0.42,
          isNS ? z + dir * (d / 2 + 0.04) : z
        );
        arenaRoot.add(banner);

        // Central steel pier + 2 shatterable transparent sniper glass panes above parapet
        const pier = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(isNS ? 0.34 : pThick, 1.32, isNS ? pThick : 0.34)),
          mats.gunDarkSteel
        );
        pier.position.set(cx, y + frontH + 0.66, cz);
        pier.userData.surface = 'metal';
        arenaRoot.add(pier);
        wallMeshes.push(pier);
        registerBox(cx, y + frontH, cz, isNS ? 0.36 : pThick, 1.32, isNS ? pThick : 0.36, false);

        const glassSpan = Math.max(1.2, (edgeSpan - 0.9) / 2);
        const glassOffset = 0.17 + glassSpan / 2;
        for (const gSide of [-1, 1]) {
          const gx = isNS ? x + gSide * glassOffset : cx;
          const gz = isNS ? cz : z + gSide * glassOffset;
          addGlassWindow(
            gx,
            y + frontH,
            gz,
            isNS ? glassSpan : 0.18,
            1.28,
            isNS ? 0.18 : glassSpan,
            true
          );
        }
      } else if (side === rampSide) {
        // Leave ramp opening completely clear; add short side cheeks if deck is wider than ramp
        const cheek = (edgeSpan - rampW - 0.3) / 2;
        if (cheek > 0.35) {
          for (const cSide of [-1, 1]) {
            const off = cSide * (edgeSpan / 2 - cheek / 2);
            addDeckParapet(
              isNS ? x + off : cx,
              isNS ? cz : z + off,
              isNS ? cheek : 0.22,
              sideH,
              isNS ? 0.22 : cheek,
              mats.steelBridge
            );
          }
        }
      } else {
        // Protective side / rear railing
        addDeckParapet(cx, cz, isNS ? w : 0.22, sideH, isNS ? 0.22 : d, mats.steelBridge);
      }
    }

    // Penetrable wood crate on back corner opposite the ramp for extra cover & boost angle
    const crateSize = 1.25;
    const backX = faceDir === 'E' ? -1 : faceDir === 'W' ? 1 : rampSide === 'W' ? 1 : -1;
    const backZ = faceDir === 'S' ? -1 : faceDir === 'N' ? 1 : rampSide === 'N' ? 1 : -1;
    addCrate(
      x + backX * (w / 2 - crateSize / 2 - 0.42),
      y,
      z + backZ * (d / 2 - crateSize / 2 - 0.42),
      crateSize,
      1.16,
      crateSize
    );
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
    const destId = `obs-${destructibleSeq++}`;
    const ownedObjects: THREE.Object3D[] = [];
    let mat: THREE.MeshStandardMaterial;
    if (berth4ContainerMats) {
      const hash = Math.abs(Math.round(x * 7 + z * 13));
      if (variant === 'blue') {
        mat = hash % 3 === 0 ? berth4ContainerMats.teal : hash % 5 === 0 ? berth4ContainerMats.white : berth4ContainerMats.blue;
      } else if (variant === 'olive') {
        mat = hash % 2 === 0 ? berth4ContainerMats.green : berth4ContainerMats.yellow;
      } else {
        mat = hash % 3 === 0 ? berth4ContainerMats.yellow : berth4ContainerMats.red;
      }
    } else {
      mat =
        variant === 'blue'
          ? mats.containerBlue
          : variant === 'olive'
            ? mats.containerOlive
            : mats.containerRust;
    }
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    body.position.set(x, y + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    body.userData.surface = 'metal';
    body.userData.destructibleId = destId;
    addInkEdges(body);
    arenaRoot.add(body);
    wallMeshes.push(body);
    ownedObjects.push(body);

    const postGeo = trackGeo(new THREE.BoxGeometry(0.22, h + 0.04, 0.22));
    const postMat = mapId === 'berth4' ? mats.gunDarkSteel : mats.crateTrim;
    for (const [ox, oz] of [
      [-w / 2 + 0.04, -d / 2 + 0.04],
      [w / 2 - 0.04, -d / 2 + 0.04],
      [-w / 2 + 0.04, d / 2 - 0.04],
      [w / 2 - 0.04, d / 2 - 0.04],
    ]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(x + ox, y + h / 2, z + oz);
      post.userData.destructibleId = destId;
      arenaRoot.add(post);
      ownedObjects.push(post);
    }

    const box = registerBox(x, y, z, w + 0.18, h + 0.02, d + 0.18, true, destId);
    destructibleMap.set(destId, { id: destId, objects: ownedObjects, box });
  };

  const addBarrier = (x: number, z: number, len: number, rotY = 0) => {
    const destId = `obs-${destructibleSeq++}`;
    const w = rotY === 0 ? len : 0.92;
    const d = rotY === 0 ? 0.92 : len;
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.45, d)), mats.concreteBarrier);
    base.position.set(x, 0.225, z);
    base.castShadow = true;
    base.receiveShadow = true;
    base.userData.surface = 'stone';
    base.userData.destructibleId = destId;
    addInkEdges(base);
    const upper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rotY === 0 ? len - 0.04 : 0.48, 0.8, rotY === 0 ? 0.48 : len - 0.04)),
      mats.concreteBarrier
    );
    upper.position.set(x, 0.85, z);
    upper.castShadow = true;
    upper.receiveShadow = true;
    upper.userData.surface = 'stone';
    upper.userData.destructibleId = destId;
    addInkEdges(upper);
    arenaRoot.add(base, upper);
    wallMeshes.push(base, upper);
    const box = registerBox(x, 0, z, w, 1.25, d, true, destId);
    destructibleMap.set(destId, { id: destId, objects: [base, upper], box });
  };

  /** Crouch-height sandbag stack. Stand to shoot over it, jump to mantle on top. */
  const addSandbag = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const destId = `obs-${destructibleSeq++}`;
    const owned: THREE.Object3D[] = [];
    const place = (
      ox: number,
      oy: number,
      oz: number,
      bw: number,
      bh: number,
      bd: number,
      mat: THREE.Material
    ) => {
      const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, bh, bd)), mat);
      mesh.position.set(x + ox, oy, z + oz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.surface = 'stone';
      mesh.userData.destructibleId = destId;
      addInkEdges(mesh);
      arenaRoot.add(mesh);
      wallMeshes.push(mesh);
      owned.push(mesh);
    };
    if (mapId === 'berth4') {
      // Weathered concrete Jersey road barrier (matching Jimao port cover)
      place(0, h * 0.22, 0, w * 0.98, h * 0.44, d * 0.98, berth4ConcreteMat);
      place(0, h * 0.68, 0, w >= d ? w * 0.96 : w * 0.56, h * 0.56, w >= d ? d * 0.56 : d * 0.96, berth4ConcreteMat);
      place(0, h * 0.98, 0, w >= d ? w * 0.72 : w * 0.36, 0.07, w >= d ? d * 0.36 : d * 0.72, mats.gunDarkSteel);
    } else {
      place(0, h * 0.32, 0, w * 0.98, h * 0.64, d * 0.98, mats.plasterWarm);
      place(0, h * 0.72, 0, w * 0.72, h * 0.5, d * 0.72, mats.plasterCream);
      const strapAlongX = w >= d;
      place(
        0,
        h * 0.5,
        0,
        strapAlongX ? w * 0.16 : w * 1.02,
        h * 0.22,
        strapAlongX ? d * 1.02 : d * 0.16,
        mats.pipeMetal
      );
    }
    const box = registerBox(x, y, z, w, h, d, true, destId);
    destructibleMap.set(destId, { id: destId, objects: owned, box });
  };

  /** Shoulder-width post for jiggle peeks. Too tall to shoot over. */
  const addPeekPost = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const destId = `obs-${destructibleSeq++}`;
    const owned: THREE.Object3D[] = [];
    const shaft = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w, h, d)),
      mapId === 'berth4' ? berth4SteelDeckMat : mats.concreteBarrier
    );
    shaft.position.set(x, y + h / 2, z);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    shaft.userData.surface = mapId === 'berth4' ? 'metal' : 'stone';
    shaft.userData.destructibleId = destId;
    addInkEdges(shaft);
    const cap = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.16, 0.12, d + 0.16)),
      mats.gunDarkSteel
    );
    cap.position.set(x, y + h + 0.02, z);
    cap.userData.surface = 'metal';
    cap.userData.destructibleId = destId;
    arenaRoot.add(shaft, cap);
    wallMeshes.push(shaft, cap);
    owned.push(shaft, cap);
    if (mapId !== 'berth4') {
      const flag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.42, 0.7)), mats.pipeMetal);
      flag.position.set(0.38, 0, 0);
      const vane = new THREE.Group();
      vane.position.set(x, y + h + 0.28, z);
      vane.userData = { anim: 'sway', phase: x * 0.2 + z * 0.15 };
      vane.add(flag);
      arenaRoot.add(vane);
      owned.push(vane);
      animatedProps.push(vane);
    }
    const box = registerBox(x, y, z, w + 0.16, h + 0.14, d + 0.16, true, destId);
    destructibleMap.set(destId, { id: destId, objects: owned, box });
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

    // Grounded stepped stone abutment strictly beneath the unwalkable low toe (y <= 1.25m)
    const riseAbs = Math.abs(rise);
    if (riseAbs > 1.5 && Math.min(yStart, yEnd) <= 0.1) {
      const lowFrac = Math.min(0.32, 1.15 / riseAbs);
      const lowLen = run * lowFrac;
      const lowH = 0.72;
      const lowAtStart = yStart < yEnd;
      const abutW = axis === 'x' ? lowLen : Math.max(0.4, w - 0.16);
      const abutD = axis === 'z' ? lowLen : Math.max(0.4, d - 0.16);
      const abutX = axis === 'x' ? (lowAtStart ? minX + lowLen * 0.52 : maxX - lowLen * 0.52) : cx;
      const abutZ = axis === 'z' ? (lowAtStart ? minZ + lowLen * 0.52 : maxZ - lowLen * 0.52) : cz;
      const abut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(abutW, lowH, abutD)), mats.concreteBarrier);
      abut.position.set(abutX, lowH * 0.5, abutZ);
      abut.receiveShadow = true;
      abut.userData.surface = 'stone';
      arenaRoot.add(abut);
    }

    ramps.push({ minX, maxX, minZ, maxZ, yStart, yEnd, axis });
  };

  // Elevated stone-and-timber skybridge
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
    const colGeo = trackGeo(new THREE.BoxGeometry(0.42, colH, 0.42));
    const offsets: Array<[number, number]> =
      openEnds === 'z'
        ? [
            [-w / 2 + 0.24, -d / 2 + 0.85],
            [w / 2 - 0.24, -d / 2 + 0.85],
            [-w / 2 + 0.24, d / 2 - 0.85],
            [w / 2 - 0.24, d / 2 - 0.85],
          ]
        : [
            [-w / 2 + 0.85, -d / 2 + 0.24],
            [-w / 2 + 0.85, d / 2 - 0.24],
            [w / 2 - 0.85, -d / 2 + 0.24],
            [w / 2 - 0.85, d / 2 - 0.24],
          ];
    for (const [ox, oz] of offsets) {
      const col = new THREE.Mesh(colGeo, mats.crateTrim);
      col.position.set(x + ox, colH / 2, z + oz);
      col.castShadow = true;
      col.userData.surface = 'wood';
      addInkEdges(col);
      arenaRoot.add(col);
      wallMeshes.push(col);
      registerBox(x + ox, 0, z + oz, 0.44, colH, 0.44, false);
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

  // Outer meadow ground (or rainy port tarmac + dark harbor ocean for berth4) + playable floor
  const outerGroundMat =
    mapId === 'berth4'
      ? (() => {
          const m = new THREE.MeshStandardMaterial({ color: 0x192028, roughness: 0.45, metalness: 0.1 });
          extraMaterials.push(m);
          return m;
        })()
      : mats.desertOuter;
  const innerGroundMat =
    mapId === 'berth4'
      ? mats.berth4Ground
      : mapId === 'warehouse'
        ? mats.asphaltGround
        : mapId === 'mirage'
          ? mats.mirageGround
          : mats.sandGround;

  // See-through galvanized chain-link security fence helper for Berth 04 open harbor perimeter
  const chainlinkTex = mapId === 'berth4' ? createChainlinkFenceTexture(4) : null;
  if (chainlinkTex) extraTextures.push(chainlinkTex);
  const addChainlinkFence = (x: number, z: number, len: number, axis: 'x' | 'z', height = 3.2) => {
    const tex = chainlinkTex ? chainlinkTex.clone() : null;
    if (tex) {
      tex.needsUpdate = true;
      tex.repeat.set(Math.max(2, len / 1.4), Math.max(1, height / 1.4));
      extraTextures.push(tex);
    }
    const fenceMat = new THREE.MeshStandardMaterial({
      color: 0x9aa6b0,
      map: tex || undefined,
      alphaMap: tex || undefined,
      transparent: true,
      alphaTest: 0.22,
      roughness: 0.42,
      metalness: 0.65,
      side: THREE.DoubleSide,
    });
    extraMaterials.push(fenceMat);
    const mesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(len, height)), fenceMat);
    mesh.position.set(x, 0.68 + height / 2, z);
    if (axis === 'z') mesh.rotation.y = Math.PI / 2;
    arenaRoot.add(mesh);

    // Concrete jersey plinth base along fence line
    const plinth = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(axis === 'x' ? len : 0.62, 0.72, axis === 'z' ? len : 0.62)),
      berth4ConcreteMat
    );
    plinth.position.set(x, 0.36, z);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    plinth.userData.surface = 'stone';
    arenaRoot.add(plinth);
    wallMeshes.push(plinth);
  };

  if (mapId === 'berth4') {
    const berthHalfX = field(mapId).halfX;
    // West/North/South dark wet industrial tarmac apron extending outside the security fence
    const landApron = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(260, 480)), outerGroundMat);
    landApron.rotation.x = -Math.PI / 2;
    landApron.position.set(berthHalfX - 128, -0.05, 0);
    landApron.receiveShadow = true;
    arenaRoot.add(landApron);

    // East animated choppy harbor ocean with Gerstner swells, hull/quay foam & sunrise glitter
    const sea = createBerth4Sea(berthHalfX + 2.4, berthHalfX + 19.5, 4);
    trackGeo(sea.geometry);
    extraMaterials.push(sea.material);
    animatedProps.push(sea.mesh);
    arenaRoot.add(sea.mesh);

    // Dark weathered concrete quay drop wall & heavy black rubber fenders along waterfront
    const quayMat = new THREE.MeshStandardMaterial({ color: 0x262d34, roughness: 0.78, metalness: 0.12 });
    extraMaterials.push(quayMat);
    const quayWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 3.6, 300)), quayMat);
    quayWall.position.set(berthHalfX + 1.1, -1.78, 0);
    quayWall.receiveShadow = true;
    arenaRoot.add(quayWall);
  } else {
    // Stop outer land cleanly at the northern seawall (z = -(halfZ + 22)) so the Fresnel sea bay opens unobstructed
    const coastNorthZ = -(field(mapId).halfZ + 22);
    const landDepth = 260;
    const outerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(460, landDepth)), outerGroundMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.05, coastNorthZ + landDepth * 0.5);
    outerGround.receiveShadow = true;
    arenaRoot.add(outerGround);
  }

  const innerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2*field(mapId).halfX, 2*field(mapId).halfZ)), innerGroundMat);
  innerGround.rotation.x = -Math.PI / 2;
  innerGround.position.y = 0;
  innerGround.receiveShadow = true;
  innerGround.userData.surface = mapId === 'warehouse' || mapId === 'berth4' ? 'stone' : 'grass';
  arenaRoot.add(innerGround);
  wallMeshes.push(innerGround);


  const layout = field(mapId)
  const X = layout.halfX, Z = layout.halfZ
  drawField(mapId,{
    T:THREE,arenaRoot,mats,trackGeo,extraMaterials,extraTextures,
    addWall,addCrate,addContainer,addSandbag,addPeekPost,addGlassWindow,
    addVantageTower,addSkybridge,addRamp,addVentTunnel,addJumpPad,addSkyportProp,
    registerBox,addChainlinkFence,createHarborSignTexture
  })
  const spawnPoints = layout.spawns.map((s: any)=>({pos:new THREE.Vector3(s.x,0,s.z), yaw:s.yaw,team:s.team as TeamId}))

  // Shared artisanal materials for coastal storybook cottages & steampunk mills
  const darkTimberMat = new THREE.MeshStandardMaterial({
    color: 0x4d3524,
    roughness: 0.84,
    metalness: 0.04,
  });
  const warmStoneQuoinMat = new THREE.MeshStandardMaterial({
    color: 0xc9beaa,
    roughness: 0.88,
    metalness: 0.02,
  });
  const verdigrisCopperMat = new THREE.MeshStandardMaterial({
    color: 0x4d8a7e,
    roughness: 0.46,
    metalness: 0.58,
  });
  const millCanvasMat = new THREE.MeshStandardMaterial({
    color: 0xf4e9d2,
    roughness: 0.86,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const flowerBloomMat = new THREE.MeshStandardMaterial({
    color: 0xe86b52,
    roughness: 0.72,
    metalness: 0.0,
  });
  extraMaterials.push(darkTimberMat, warmStoneQuoinMat, verdigrisCopperMat, millCanvasMat, flowerBloomMat);

  // Shared micro-detail geometries for cottages
  const quoinGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.42, 0.42));
  const rafterTailGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.85));
  const flowerPuffGeo = trackGeo(new THREE.SphereGeometry(0.18, 7, 6));
  const bloomDotGeo = trackGeo(new THREE.SphereGeometry(0.085, 6, 5));
  const chimneyPotGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 8));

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

    // Stepped ashlar stone plinth foundation + water-table ledge
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.42, 0.82, d + 0.42)), mats.concreteBarrier);
    plinth.position.y = 0.41;
    plinth.receiveShadow = true;
    const plinthCap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.56, 0.14, d + 0.56)), warmStoneQuoinMat);
    plinthCap.position.y = 0.86;
    cottage.add(plinth, plinthCap);

    // Alternating stone corner quoins on all 4 corners
    const quoinRows = Math.max(3, Math.floor((h - 1.1) / 0.95));
    for (let q = 0; q < quoinRows; q++) {
      const qy = 1.2 + q * 0.92;
      const alt = q % 2 === 0;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const quoin = new THREE.Mesh(quoinGeo, warmStoneQuoinMat);
          quoin.scale.set(alt ? 1.35 : 0.85, 1.0, alt ? 0.85 : 1.35);
          quoin.position.set(sx * (w * 0.5 - 0.04), qy, sz * (d * 0.5 - 0.04));
          cottage.add(quoin);
        }
      }
    }

    // Half-timber framing: horizontal story belt beam, top eaves plate & upper vertical studs + diagonal knee braces
    const beltY = h * 0.52;
    const beltBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.22, 0.22, d + 0.22)), darkTimberMat);
    beltBeam.position.y = beltY;
    const eavesBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w + 0.26, 0.22, d + 0.26)), darkTimberMat);
    eavesBeam.position.y = h - 0.12;
    cottage.add(beltBeam, eavesBeam);

    const upperH = Math.max(1.2, h - beltY - 0.18);
    const studGeo = trackGeo(new THREE.BoxGeometry(0.18, upperH, 0.12));
    const braceGeo = trackGeo(new THREE.BoxGeometry(0.14, Math.min(1.4, upperH * 0.72), 0.1));
    for (const faceZ of [d * 0.5 + 0.04, -(d * 0.5 + 0.04)]) {
      for (const sx of [-w * 0.44, -w * 0.14, w * 0.14, w * 0.44]) {
        const stud = new THREE.Mesh(studGeo, darkTimberMat);
        stud.position.set(sx, beltY + upperH * 0.5, faceZ);
        cottage.add(stud);
      }
      // Corner diagonal timber braces
      for (const dir of [-1, 1]) {
        const brace = new THREE.Mesh(braceGeo, darkTimberMat);
        brace.position.set(dir * (w * 0.34), beltY + upperH * 0.46, faceZ);
        brace.rotation.z = dir * 0.58;
        cottage.add(brace);
      }
    }

    // True extruded triangular gable masonry ends (clean flush fit with roof slopes)
    const roofRise = Math.min(3.6, d * 0.46);
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-d * 0.5, 0);
    gableShape.lineTo(d * 0.5, 0);
    gableShape.lineTo(0, roofRise);
    gableShape.closePath();
    const gableGeo = trackGeo(
      new THREE.ExtrudeGeometry(gableShape, { depth: 0.24, bevelEnabled: false }),
    );
    gableGeo.rotateY(Math.PI / 2);

    const lGable = new THREE.Mesh(gableGeo, wallM);
    lGable.position.set(-w * 0.5 - 0.01, h, 0);
    lGable.castShadow = true;
    const rGable = new THREE.Mesh(gableGeo, wallM);
    rGable.position.set(w * 0.5 - 0.23, h, 0);
    rGable.castShadow = true;
    cottage.add(lGable, rGable);

    // Decorative timber king-post truss inside each gable
    const kingPostGeo = trackGeo(new THREE.BoxGeometry(0.14, roofRise * 0.85, 0.18));
    for (const gx of [-w * 0.5 - 0.05, w * 0.5 + 0.05]) {
      const kp = new THREE.Mesh(kingPostGeo, darkTimberMat);
      kp.position.set(gx, h + roofRise * 0.45, 0);
      cottage.add(kp);
    }

    // Overhanging pitched terracotta roof slopes + half-round ridge cap + fascia + exposed wooden rafter tails
    const overhangZ = 0.85;
    const overhangX = 1.25;
    const halfSpanZ = d * 0.5 + overhangZ;
    const slopeLen = Math.hypot(halfSpanZ, roofRise);
    const slopeAngle = Math.atan2(roofRise, halfSpanZ);
    const roofSlopeGeo = trackGeo(new THREE.BoxGeometry(w + overhangX, 0.26, slopeLen));

    const frontSlope = new THREE.Mesh(roofSlopeGeo, mats.terracottaRoof);
    frontSlope.position.set(0, h + roofRise * 0.5 - 0.08, halfSpanZ * 0.5);
    frontSlope.rotation.x = slopeAngle;
    frontSlope.castShadow = true;
    frontSlope.receiveShadow = true;
    addInkEdges(frontSlope);

    const backSlope = new THREE.Mesh(roofSlopeGeo, mats.terracottaRoof);
    backSlope.position.set(0, h + roofRise * 0.5 - 0.08, -halfSpanZ * 0.5);
    backSlope.rotation.x = -slopeAngle;
    backSlope.castShadow = true;
    backSlope.receiveShadow = true;
    addInkEdges(backSlope);

    // Sculpted terracotta cylindrical ridge roll + timber bargeboards
    const ridgeGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, w + overhangX + 0.12, 8));
    ridgeGeo.rotateZ(Math.PI / 2);
    const ridge = new THREE.Mesh(ridgeGeo, mats.roofTile);
    ridge.position.set(0, h + roofRise + 0.06, 0);
    cottage.add(frontSlope, backSlope, ridge);

    // Timber bargeboards framing gable roof edges
    const bargeGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.34, slopeLen + 0.1));
    for (const bx of [-(w + overhangX) * 0.5 + 0.06, (w + overhangX) * 0.5 - 0.06]) {
      const bf = new THREE.Mesh(bargeGeo, darkTimberMat);
      bf.position.set(bx, h + roofRise * 0.5 - 0.14, halfSpanZ * 0.5);
      bf.rotation.x = slopeAngle;
      const bb = new THREE.Mesh(bargeGeo, darkTimberMat);
      bb.position.set(bx, h + roofRise * 0.5 - 0.14, -halfSpanZ * 0.5);
      bb.rotation.x = -slopeAngle;
      cottage.add(bf, bb);
    }

    // Exposed wooden rafter tails tucked rhythmically under front & back eaves
    const rafterCount = Math.max(4, Math.floor(w / 1.45));
    for (let r = 0; r <= rafterCount; r++) {
      const rx = -w * 0.46 + (r / rafterCount) * (w * 0.92);
      for (const side of [-1, 1]) {
        const rafter = new THREE.Mesh(rafterTailGeo, darkTimberMat);
        rafter.position.set(rx, h - 0.16, side * (d * 0.5 + 0.32));
        rafter.rotation.x = side * slopeAngle;
        cottage.add(rafter);
      }
    }

    // Charming roof dormer protruding from front slope on wider cottages
    if (w >= 7.2) {
      const dormer = new THREE.Group();
      dormer.position.set(-w * 0.18, h + roofRise * 0.42, d * 0.26);
      const dBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.7, 1.35, 1.75)), wallM);
      const dRoofL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.14, 2.05)), mats.terracottaRoof);
      dRoofL.position.set(-0.48, 0.9, 0.08);
      dRoofL.rotation.z = 0.58;
      const dRoofR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.14, 2.05)), mats.terracottaRoof);
      dRoofR.position.set(0.48, 0.9, 0.08);
      dRoofR.rotation.z = -0.58;
      const dWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.86, 0.1)), mats.windowGlass);
      dWin.position.set(0, -0.02, 0.88);
      const dFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.12, 1.02, 0.08)), darkTimberMat);
      dFrame.position.set(0, -0.02, 0.85);
      dormer.add(dBody, dRoofL, dRoofR, dFrame, dWin);
      cottage.add(dormer);
    }

    // Sculpted brick chimney with stepped stone cornice crown & twin clay chimney pots
    const chimX = w * 0.28;
    const chimZ = -d * 0.18;
    const chimBaseY = h + roofRise * 0.72;
    const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 2.5, 1.02)), mats.chimneyBrick);
    chimney.position.set(chimX, chimBaseY, chimZ);
    chimney.castShadow = true;
    addInkEdges(chimney);
    const chimCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.24, 1.26)), warmStoneQuoinMat);
    chimCrown.position.set(chimX, chimBaseY + 1.32, chimZ);
    const pot1 = new THREE.Mesh(chimneyPotGeo, mats.roofTile);
    pot1.position.set(chimX - 0.22, chimBaseY + 1.62, chimZ);
    const pot2 = new THREE.Mesh(chimneyPotGeo, mats.roofTile);
    pot2.position.set(chimX + 0.22, chimBaseY + 1.62, chimZ);
    cottage.add(chimney, chimCrown, pot1, pot2);

    // Recessed multi-pane mullioned windows with louvered sage shutters & sculpted organic flowerboxes
    const frameGeo = trackGeo(new THREE.BoxGeometry(1.38, 1.56, 0.14));
    const winGeo = trackGeo(new THREE.BoxGeometry(1.14, 1.32, 0.16));
    const muntVGeo = trackGeo(new THREE.BoxGeometry(0.08, 1.32, 0.2));
    const muntHGeo = trackGeo(new THREE.BoxGeometry(1.14, 0.08, 0.2));
    const shutterGeo = trackGeo(new THREE.BoxGeometry(0.44, 1.48, 0.1));
    const sillGeo = trackGeo(new THREE.BoxGeometry(1.52, 0.18, 0.34));
    const boxGeo = trackGeo(new THREE.BoxGeometry(1.34, 0.28, 0.34));

    const addWindowAssembly = (wx: number, wy: number, wz: number, facingSign: number) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      if (facingSign < 0) wg.rotation.y = Math.PI;

      const frame = new THREE.Mesh(frameGeo, darkTimberMat);
      const win = new THREE.Mesh(winGeo, mats.windowGlass);
      win.position.z = 0.02;
      const mv = new THREE.Mesh(muntVGeo, darkTimberMat);
      mv.position.z = 0.03;
      const mh = new THREE.Mesh(muntHGeo, darkTimberMat);
      mh.position.z = 0.03;
      const lShut = new THREE.Mesh(shutterGeo, mats.shutterSage);
      lShut.position.set(-0.92, 0, 0.05);
      lShut.rotation.y = 0.18;
      const rShut = new THREE.Mesh(shutterGeo, mats.shutterSage);
      rShut.position.set(0.92, 0, 0.05);
      rShut.rotation.y = -0.18;
      const sill = new THREE.Mesh(sillGeo, warmStoneQuoinMat);
      sill.position.set(0, -0.84, 0.12);
      const fBox = new THREE.Mesh(boxGeo, mats.roofTile);
      fBox.position.set(0, -0.68, 0.22);
      wg.add(frame, win, mv, mh, lShut, rShut, sill, fBox);

      // Organic rounded foliage tufts & warm terracotta/coral blossoms spilling from flowerbox
      for (let f = -2; f <= 2; f++) {
        const tuft = new THREE.Mesh(flowerPuffGeo, f % 2 === 0 ? mats.foliageLight : mats.foliageMid);
        tuft.position.set(f * 0.24, -0.48 + (Math.abs(f) % 2) * 0.06, 0.26);
        tuft.scale.set(1.05, 0.8, 0.9);
        wg.add(tuft);
        if (f !== 0) {
          const bloom = new THREE.Mesh(bloomDotGeo, flowerBloomMat);
          bloom.position.set(f * 0.24 + 0.05, -0.38, 0.34);
          wg.add(bloom);
        }
      }
      cottage.add(wg);
    };

    const upperWinY = beltY + upperH * 0.52;
    for (const wx of [-w * 0.28, w * 0.28]) {
      addWindowAssembly(wx, upperWinY, d * 0.5 + 0.03, 1);
      addWindowAssembly(wx, beltY * 0.54, d * 0.5 + 0.03, 1);
    }

    // Upper timber Juliette balcony centered above front porch on wider cottages
    if (w >= 7.8) {
      const balcY = beltY + 0.1;
      const balcDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.16, 1.05)), darkTimberMat);
      balcDeck.position.set(0, balcY, d * 0.5 + 0.5);
      const balcRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.5, 0.1, 0.1)), darkTimberMat);
      balcRail.position.set(0, balcY + 0.92, d * 0.5 + 0.96);
      cottage.add(balcDeck, balcRail);

      const balPostGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.88, 0.08));
      for (let b = -4; b <= 4; b++) {
        const post = new THREE.Mesh(balPostGeo, darkTimberMat);
        post.position.set(b * 0.28, balcY + 0.48, d * 0.5 + 0.96);
        cottage.add(post);
      }
      // Curved corbel brackets supporting balcony
      const corbGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.86, 0.14));
      for (const bx of [-0.92, 0.92]) {
        const corb = new THREE.Mesh(corbGeo, darkTimberMat);
        corb.position.set(bx, balcY - 0.34, d * 0.5 + 0.4);
        corb.rotation.x = 0.68;
        cottage.add(corb);
      }
    }

    // Arched oak front door set inside stone surround + pitched timber porch portico + twin stone steps
    const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.62, 2.55, 0.2)), warmStoneQuoinMat);
    doorFrame.position.set(0, 1.55, d * 0.5 + 0.04);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 2.28, 0.16)), mats.fenceWood);
    door.position.set(0, 1.45, d * 0.5 + 0.08);
    const doorArch = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.63, 0.63, 0.16, 12, 1, false, 0, Math.PI)),
      mats.fenceWood,
    );
    doorArch.rotation.z = Math.PI / 2;
    doorArch.rotation.y = Math.PI / 2;
    doorArch.position.set(0, 2.48, d * 0.5 + 0.08);

    const step1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.24, 0.85)), warmStoneQuoinMat);
    step1.position.set(0, 0.12, d * 0.5 + 0.48);
    const step2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.85, 0.24, 0.52)), warmStoneQuoinMat);
    step2.position.set(0, 0.36, d * 0.5 + 0.32);

    // Pitched terracotta entry canopy on angled timber brackets
    const canopyL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.28, 0.14, 1.18)), mats.terracottaRoof);
    canopyL.position.set(-0.56, 3.24, d * 0.5 + 0.58);
    canopyL.rotation.z = 0.36;
    const canopyR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.28, 0.14, 1.18)), mats.terracottaRoof);
    canopyR.position.set(0.56, 3.24, d * 0.5 + 0.58);
    canopyR.rotation.z = -0.36;
    const canopyBracketGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.92, 0.12));
    for (const bx of [-0.95, 0.95]) {
      const cb = new THREE.Mesh(canopyBracketGeo, darkTimberMat);
      cb.position.set(bx, 2.66, d * 0.5 + 0.38);
      cb.rotation.x = 0.72;
      cottage.add(cb);
    }

    cottage.add(doorFrame, door, doorArch, step1, step2, canopyL, canopyR);
    arenaRoot.add(cottage);
  };

  // Shared LatheGeometry profiles for artisanal Windpost Coastal Windmill
  const millTowerProfile = [
    new THREE.Vector2(4.25, 0.0),
    new THREE.Vector2(4.02, 2.2),
    new THREE.Vector2(3.52, 5.2),
    new THREE.Vector2(3.05, 9.2),
    new THREE.Vector2(2.68, 12.8),
    new THREE.Vector2(2.46, 15.2),
    new THREE.Vector2(2.72, 15.55),
  ];
  const millTowerLatheGeo = trackGeo(new THREE.LatheGeometry(millTowerProfile, 16));

  const millDomeProfile = [
    new THREE.Vector2(2.82, 0.0),
    new THREE.Vector2(2.94, 0.45),
    new THREE.Vector2(2.66, 1.35),
    new THREE.Vector2(2.05, 2.45),
    new THREE.Vector2(1.18, 3.42),
    new THREE.Vector2(0.45, 4.15),
    new THREE.Vector2(0.16, 4.55),
  ];
  const millDomeLatheGeo = trackGeo(new THREE.LatheGeometry(millDomeProfile, 16));
  const millButtressGeo = trackGeo(new THREE.BoxGeometry(1.15, 3.8, 1.35));
  const millCorbelGeo = trackGeo(new THREE.BoxGeometry(0.16, 1.35, 0.18));
  const millPostGeo = trackGeo(new THREE.BoxGeometry(0.12, 1.05, 0.12));

  // Saltline coastal beacon windmill: battered stone masonry, cantilevered timber gallery, verdigris bell dome, 4 latticed canvas sails
  const addWindmill = (wx: number, wz: number, yaw = 0) => {
    const mill = new THREE.Group();
    mill.position.set(wx, 0, wz);
    mill.rotation.y = yaw;

    // Tapered entasis limestone tower
    const tower = new THREE.Mesh(millTowerLatheGeo, mats.sandstoneWall);
    tower.castShadow = true;
    tower.receiveShadow = true;
    mill.add(tower);

    // 4 heavy battered stone buttresses anchoring the base
    for (let b = 0; b < 4; b++) {
      const ang = (b * Math.PI) / 2 + Math.PI / 4;
      const buttress = new THREE.Mesh(millButtressGeo, mats.concreteBarrier);
      buttress.position.set(Math.cos(ang) * 3.85, 1.65, Math.sin(ang) * 3.85);
      buttress.rotation.y = -ang + Math.PI / 2;
      buttress.rotation.x = -0.18;
      buttress.castShadow = true;
      mill.add(buttress);
    }

    // Raised stone belt rings for architectural rhythm
    for (const [ry, rr] of [
      [2.25, 4.08],
      [8.6, 3.16],
      [15.45, 2.78],
    ]) {
      const belt = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(rr, 0.16, 8, 20)), warmStoneQuoinMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = ry;
      mill.add(belt);
    }

    // Arched oak mill entrance door with stone surround
    const doorSurround = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 2.75, 0.65)), warmStoneQuoinMat);
    doorSurround.position.set(0, 1.38, 3.88);
    const doorWood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.24, 2.38, 0.68)), darkTimberMat);
    doorWood.position.set(0, 1.26, 3.92);
    mill.add(doorSurround, doorWood);

    // Cantilevered wrap-around wooden observation gallery balcony with radial brackets & railing
    const galleryY = 10.6;
    const deckRing = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.15, 4.05, 0.24, 16)), darkTimberMat);
    deckRing.position.y = galleryY;
    deckRing.castShadow = true;
    const railRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.02, 0.085, 8, 24)), darkTimberMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.y = galleryY + 1.05;
    mill.add(deckRing, railRing);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const corb = new THREE.Mesh(millCorbelGeo, darkTimberMat);
      corb.position.set(Math.cos(a) * 3.35, galleryY - 0.56, Math.sin(a) * 3.35);
      corb.rotation.y = -a + Math.PI / 2;
      corb.rotation.x = 0.62;
      mill.add(corb);

      const post = new THREE.Mesh(millPostGeo, darkTimberMat);
      post.position.set(Math.cos(a) * 4.02, galleryY + 0.55, Math.sin(a) * 4.02);
      mill.add(post);
    }

    // Ogee bell-curved verdigris copper dome cap + brass finial spire & weathervane
    const dome = new THREE.Mesh(millDomeLatheGeo, verdigrisCopperMat);
    dome.position.y = 15.5;
    dome.castShadow = true;
    const finial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.15, 1.9, 8)), mats.gunGold);
    finial.position.y = 20.8;
    const vane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.14, 0.06)), mats.gunGold);
    vane.position.set(0.2, 21.35, 0);
    mill.add(dome, finial, vane);

    // Stone-framed mullioned windows up the shaft
    const winFrameGeo = trackGeo(new THREE.BoxGeometry(0.98, 1.48, 0.26));
    const winGlassGeo = trackGeo(new THREE.BoxGeometry(0.72, 1.24, 0.3));
    for (const [wy, wzOff] of [
      [5.8, 3.38],
      [13.0, 2.66],
    ]) {
      const wf = new THREE.Mesh(winFrameGeo, warmStoneQuoinMat);
      wf.position.set(0, wy, wzOff);
      const wg = new THREE.Mesh(winGlassGeo, mats.windowGlass);
      wg.position.set(0, wy, wzOff + 0.02);
      mill.add(wf, wg);
    }

    // Articulated 4-sail latticed wooden rotor with pitched billowing canvas sails
    const rotor = new THREE.Group();
    rotor.position.set(0, 15.0, 2.85);
    rotor.userData = { anim: 'windmill' };

    const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.54, 0.62, 1.15, 12)), mats.gunDarkSteel);
    hub.rotation.x = Math.PI / 2;
    const hubCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.54, 10, 8)), mats.gunGold);
    hubCap.position.z = 0.52;
    rotor.add(hub, hubCap);

    const sparGeo = trackGeo(new THREE.BoxGeometry(0.18, 7.6, 0.16));
    const rungGeo = trackGeo(new THREE.BoxGeometry(1.48, 0.08, 0.08));
    const sailGeo = trackGeo(new THREE.PlaneGeometry(1.24, 5.8, 2, 4));
    // Subtle aerodynamic camber on canvas sail vertices
    const sPos = sailGeo.attributes.position;
    for (let v = 0; v < sPos.count; v++) {
      const vx = sPos.getX(v);
      const vy = sPos.getY(v);
      sPos.setZ(v, Math.sin(((vx + 0.62) / 1.24) * Math.PI) * 0.16 + vy * 0.012);
    }
    sailGeo.computeVertexNormals();

    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;

      const spar = new THREE.Mesh(sparGeo, darkTimberMat);
      spar.position.y = 3.95;
      spar.castShadow = true;
      arm.add(spar);

      // Wooden lattice crossbars along the sail frame
      for (let r = 0; r < 6; r++) {
        const rung = new THREE.Mesh(rungGeo, darkTimberMat);
        rung.position.set(0.66, 1.75 + r * 1.05, 0.04);
        arm.add(rung);
      }

      // Gently angled canvas sail catching the sea breeze
      const sail = new THREE.Mesh(sailGeo, millCanvasMat);
      sail.position.set(0.72, 4.45, 0.1);
      sail.rotation.y = 0.18;
      sail.castShadow = true;
      arm.add(sail);

      rotor.add(arm);
    }

    animatedProps.push(rotor);
    mill.add(rotor);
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


  if (mapId === 'berth4') {
    // Authentic Jimao GPU instanced slanted rain streaks (Mie forward-scattered golden glow) + ground puddle splashes
    const rainSys = createBerth4RainSystem(X + 2.4);
    rainSys.geometries.forEach((g) => trackGeo(g));
    rainSys.materials.forEach((m) => extraMaterials.push(m));
    animatedProps.push(rainSys.group);
    arenaRoot.add(rainSys.group);

    // 4 real warm sodium-amber floodlight pools across the rainy container terminal
    const lampSpots: Array<[number, number, number]> = [
      [-32, 13.5, -26],
      [26, 13.5, -22],
      [-26, 13.5, 24],
      [28, 13.5, 24],
    ];
    for (const [lx, ly, lz] of lampSpots) {
      const pl = new THREE.PointLight(0xffb454, 42, 46, 1.55);
      pl.position.set(lx, ly, lz);
      arenaRoot.add(pl);
    }

    // Distant dark harbor breakwater, cranes & industrial skyline silhouettes across the mist
    const silMat = new THREE.MeshStandardMaterial({ color: 0x151d26, roughness: 0.92, metalness: 0.14 });
    extraMaterials.push(silMat);
    const silGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    for (const [bx, by, bz, bw, bh, bd] of [
      [-132, 9, -52, 24, 18, 56],
      [-136, 14, 34, 20, 28, 38],
      [-55, 10, -124, 62, 20, 18],
      [42, 13, -122, 48, 26, 16],
      [-40, 8, 122, 64, 16, 18],
      [46, 11, 128, 32, 22, 20],
    ]) {
      const m = new THREE.Mesh(silGeo, silMat);
      m.position.set(bx, by, bz);
      m.scale.set(bw, bh, bd);
      arenaRoot.add(m);
    }
  } else {
    addWindmill(mapId==='warehouse'?-10:8,-Z-17,.18)
    for(const a of [1,-1]){
      addWindpostCottage(a*(X+15),a*18,-a*Math.PI/2,10,6.2,7.6,a===1)
      addWindpostCottage(a*26,a*(Z+16),a===1?Math.PI-.1:.12,10,6,7.5,a===-1)
      if(mapId==='dust2')addBuntingString(-X,9,a*39,X,9,a*39,24)
      addFenceRun(-28,a*(Z+9),28,a*(Z+9))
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
      addCanopyTree(tx*X/44, tz*Z/44, sc, false);
    }

    // Subtle atmospheric sunlit dust motes (grounded, non-cartoon)
    const moteCount = 42;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 76;
      motePos[i * 3 + 1] = 1.2 + Math.abs(Math.sin(i * 78.233)) * 8.5;
      motePos[i * 3 + 2] = (Math.cos(i * 39.425) * 23421.631 % 1) * 76;
    }
    const moteGeo = trackGeo(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: mapId === 'mirage' ? 0xf2cfa0 : 0xe8e4d8,
      size: 0.14,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    extraMaterials.push(moteMat);
    const motes = new THREE.Points(moteGeo, moteMat);
    motes.userData = { anim: 'drift' };
    animatedProps.push(motes);
    arenaRoot.add(motes);
  }

  batchDetails(THREE,arenaRoot,wallMeshes,animatedProps);

  // Calibrated luminous Japanese hand-painted anime-film atmosphere per map
  const atmosphere =
    mapId === 'berth4'
      ? {
          skyColor: 0x101c2a,
          fogColor: 0x384858,
          fogDensity: 0.0052,
          sunColor: 0xffbc72,
          sunIntensity: 3.05,
          hemiSky: 0x567492,
          hemiGround: 0x1a222c,
          hemiIntensity: 0.68,
          sunDir: BERTH4_SUN_DIR.clone(),
          useStormPmrem: true,
          mapWarmth: -0.06,
        }
      : mapId === 'warehouse'
        ? {
            skyColor: 0x2c6ba6,
            fogColor: 0xa6c4d4,
            fogDensity: 0.0036,
            sunColor: 0xfff0d4,
            sunIntensity: 2.65,
            hemiSky: 0x9ac6e4,
            hemiGround: 0x52524c,
            hemiIntensity: 0.82,
            sunDir: MAP_SKY_PRESETS.warehouse.sunDir.clone(),
            skyPresetKey: 'warehouse' as const,
            mapWarmth: 0.04,
          }
        : mapId === 'mirage'
          ? {
              skyColor: 0x2a4576,
              fogColor: 0xdca57c,
              fogDensity: 0.0039,
              sunColor: 0xffbe74,
              sunIntensity: 2.95,
              hemiSky: 0xd29c8e,
              hemiGround: 0x5c4334,
              hemiIntensity: 0.78,
              sunDir: MAP_SKY_PRESETS.mirage.sunDir.clone(),
              skyPresetKey: 'mirage' as const,
              mapWarmth: 0.14,
            }
          : {
              skyColor: 0x2878c8,
              fogColor: 0xb6d6e6,
              fogDensity: 0.0032,
              sunColor: 0xfff1d2,
              sunIntensity: 2.85,
              hemiSky: 0x96cef2,
              hemiGround: 0x6b604a,
              hemiIntensity: 0.86,
              sunDir: MAP_SKY_PRESETS.dust2.sunDir.clone(),
              skyPresetKey: 'dust2' as const,
              mapWarmth: 0.09,
            };

  // Build dynamic coastal steampunk environment (Fresnel sea, mountains, lighthouse,
  // distant windmills, cruising airship, seabirds, GPU-wind grass, copper pipes & gears)
  const environmentHandle = buildSaltlineEnvironment({
    arenaRoot,
    mats,
    mapId,
    halfX: X,
    halfZ: Z,
    sunDir: atmosphere.sunDir,
    sunColor: atmosphere.sunColor,
    skyColor: atmosphere.skyColor,
    fogColor: atmosphere.fogColor,
    fogDensity: atmosphere.fogDensity,
  });

  return {
    arenaRoot,
    wallMeshes,
    colliders,
    destructibleMap,
    ramps,
    jumpPads,
    portals,
    ventPaths,
    pipePaths,
    animatedProps,
    radarWalls,
    spawnPoints,
    ...atmosphere,
    environmentHandle,
    dispose: () => {
      environmentHandle.dispose();
      skyportProps.forEach((p) => disposeSkyport(p));
      arenaRoot.traverse(o=>{if(o instanceof THREE.InstancedMesh)o.dispose()});
      scene.remove(arenaRoot);
      geometries.forEach((g) => g.dispose());
      extraTextures.forEach((t) => t.dispose());
      extraMaterials.forEach((m) => m.dispose());
    },
  };
}
