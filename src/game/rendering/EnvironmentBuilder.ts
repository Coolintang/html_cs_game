import * as THREE from 'three';
import type { ArenaMaterials } from '../materials';
import type { MapId } from '../types';
import type { DebugRenderToggles, GraphicsSettings } from './types';
import { createSaltlineCoastalSea, type SaltlineWaterSurface } from './WaterSystem';

export interface EnvironmentBuildOptions {
  arenaRoot: THREE.Group;
  mats: ArenaMaterials;
  mapId: MapId;
  halfX: number;
  halfZ: number;
  sunDir: THREE.Vector3;
  sunColor: number;
  skyColor: number;
  fogColor: number;
  fogDensity: number;
}

export interface EnvironmentBuildHandle {
  update: (dt: number, elapsedSec: number, animateEnabled: boolean) => void;
  applyQuality: (settings: GraphicsSettings, toggles: DebugRenderToggles) => void;
  dispose: () => void;
}

interface RotatingNode {
  obj: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  speed: number;
}

interface OrbitNode {
  obj: THREE.Object3D;
  cx: number;
  cz: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  bobAmp: number;
  speed: number;
  phase: number;
}

interface BoatBobNode {
  obj: THREE.Object3D;
  baseY: number;
  baseYaw: number;
  phase: number;
  bobSpeed: number;
}

interface SteamPuff {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Builds a crossed 5-blade tufted grass BufferGeometry with root-to-tip vertex colors
 * so grass blends naturally into sunlit meadows without harsh plastic shading.
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rootCol = new THREE.Color(0x3a6428);
  const midCol = new THREE.Color(0x639d3d);
  const tipCol = new THREE.Color(0xb2cc5c);

  const bladeCount = 5;
  let vOffset = 0;

  for (let b = 0; b < bladeCount; b++) {
    const angle = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.28;
    const offsetR = 0.08 + (b % 3) * 0.06;
    const ox = Math.cos(angle) * offsetR;
    const oz = Math.sin(angle) * offsetR;
    const h = 0.56 + ((b * 17) % 10) * 0.042;
    const w = 0.085;
    const lean = 0.14 + (b % 3) * 0.06;

    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const px = -dz;
    const pz = dx;

    const verts: Array<[number, number, number, THREE.Color, number, number]> = [
      [ox - px * w, 0, oz - pz * w, rootCol, 0, 0],
      [ox + px * w, 0, oz + pz * w, rootCol, 1, 0],
      [ox - px * (w * 0.62) + dx * (lean * 0.45), h * 0.52, oz - pz * (w * 0.62) + dz * (lean * 0.45), midCol, 0, 0.5],
      [ox + px * (w * 0.62) + dx * (lean * 0.45), h * 0.52, oz + pz * (w * 0.62) + dz * (lean * 0.45), midCol, 1, 0.5],
      [ox + dx * lean, h, oz + dz * lean, tipCol, 0.5, 1],
    ];

    for (const [vx, vy, vz, col, u, v] of verts) {
      positions.push(vx, vy, vz);
      normals.push(dx * 0.25, 0.94, dz * 0.25);
      colors.push(col.r, col.g, col.b);
      uvs.push(u, v);
    }

    indices.push(
      vOffset + 0, vOffset + 1, vOffset + 2,
      vOffset + 1, vOffset + 3, vOffset + 2,
      vOffset + 2, vOffset + 3, vOffset + 4,
    );
    vOffset += 5;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a crisp swept-wing coastal gull silhouette for GPU-animated seabird flocks.
 */
function createSeabirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, 0, 0.26,
    -0.55, 0.04, 0.08,
    0, 0, -0.22,
    -0.55, 0.04, 0.08,
    -1.15, -0.02, -0.14,
    -0.48, 0.02, -0.16,
    0, 0, 0.26,
    0, 0, -0.22,
    0.55, 0.04, 0.08,
    0.55, 0.04, 0.08,
    0.48, 0.02, -0.16,
    1.15, -0.02, -0.14,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a continuous multi-ridge coastal mountain range surrounding the horizon
 * with vertex-colored sunlit meadow foothills, limestone crags, and misty alpine peaks.
 */
function createCoastalMountainRange(
  innerR: number,
  outerR: number,
  segments: number,
  rings: number,
  palette: { low: number; mid: number; peak: number; seaGapStart: number; seaGapEnd: number },
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const cLow = new THREE.Color(palette.low);
  const cMid = new THREE.Color(palette.mid);
  const cPeak = new THREE.Color(palette.peak);
  const tmp = new THREE.Color();

  for (let r = 0; r <= rings; r++) {
    const rt = r / rings;
    const radius = THREE.MathUtils.lerp(innerR, outerR, rt);
    const ridgeProfile = Math.sin(rt * Math.PI);

    for (let s = 0; s <= segments; s++) {
      const st = s / segments;
      const angle = st * Math.PI * 2;

      let seaMask = 1.0;
      const normAngle = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      if (normAngle >= palette.seaGapStart && normAngle <= palette.seaGapEnd) {
        const midGap = (palette.seaGapStart + palette.seaGapEnd) * 0.5;
        const halfGap = (palette.seaGapEnd - palette.seaGapStart) * 0.5;
        const d = Math.abs(normAngle - midGap) / Math.max(0.01, halfGap);
        seaMask = THREE.MathUtils.smoothstep(d, 0.55, 1.0);
      }

      const n1 = Math.sin(angle * 5.0 + 0.7) * 0.5 + 0.5;
      const n2 = Math.cos(angle * 11.0 - 1.4 + rt * 2.2) * 0.5 + 0.5;
      const n3 = Math.sin(angle * 23.0 + rt * 5.1) * 0.5 + 0.5;

      const peakHeight = (18 + n1 * 24 + n2 * 12 + n3 * 5) * ridgeProfile * seaMask;
      const y = -2.2 + peakHeight;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      positions.push(x, y, z);

      const ht = THREE.MathUtils.clamp(peakHeight / 42, 0, 1);
      if (ht < 0.45) {
        tmp.copy(cLow).lerp(cMid, ht / 0.45);
      } else {
        tmp.copy(cMid).lerp(cPeak, (ht - 0.45) / 0.55);
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const stride = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a cambered triangular lateen sail geometry with gentle wind belly.
 */
function createBillowingSailGeometry(width: number, height: number): THREE.BufferGeometry {
  const segU = 5;
  const segV = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let v = 0; v <= segV; v++) {
    const vt = v / segV; // 0 = foot, 1 = peak
    const rowWidth = width * (1 - vt * 0.92);
    for (let u = 0; u <= segU; u++) {
      const ut = u / segU;
      const z = -ut * rowWidth;
      const y = vt * height;
      const belly = Math.sin(ut * Math.PI) * Math.sin(vt * Math.PI) * (width * 0.2);
      positions.push(belly, y, z);
    }
  }

  const stride = segU + 1;
  for (let v = 0; v < segV; v++) {
    for (let u = 0; u < segU; u++) {
      const a = v * stride + u;
      const b = a + 1;
      const c = (v + 1) * stride + u;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Injects gentle GPU wind vertex animation into a MeshStandardMaterial.
 */
function attachWindShader(
  mat: THREE.MeshStandardMaterial,
  windUniforms: { uWindTime: { value: number }; uWindStrength: { value: number } },
  amplitude: number,
) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindStrength;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instW = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 instW = vec3(0.0);
        #endif
        float tipWeight = clamp(position.y * 1.4, 0.0, 1.0);
        float gust = sin(uWindTime * 2.15 + instW.x * 0.14 + instW.z * 0.11)
                   + cos(uWindTime * 1.25 - instW.z * 0.09) * 0.45;
        transformed.x += gust * ${amplitude.toFixed(3)} * tipWeight * uWindStrength;
        transformed.z += gust * ${(amplitude * 0.65).toFixed(3)} * tipWeight * uWindStrength;`,
      );
  };
  mat.customProgramCacheKey = () => `saltline_wind_${amplitude.toFixed(3)}`;
}

/**
 * Builds the flagship Japanese anime-film coastal steampunk environmental layers:
 * Fresnel coastal sea with balustrade promenade & bobbing wooden sailboats, layered mountain
 * horizon, sculpted LatheGeometry stone lighthouse with keeper's cottage & rotating beacon,
 * distant steampunk windmills, aerodynamic Ghibli Zeppelin airship, animated seabirds,
 * GPU-wind instanced grass & wildflowers, articulated coastal olive & cypress trees,
 * riveted copper steam pipes with curved elbows & brass pressure boilers, curved scroll-iron
 * streetlamps, draped awnings, coopered oak casks, and spoked wooden handcarts.
 *
 * Pure Three.js (zero DOM dependency) so Node headless verification passes 100%.
 */
export function buildSaltlineEnvironment(opts: EnvironmentBuildOptions): EnvironmentBuildHandle {
  const { arenaRoot, mats, mapId, halfX, halfZ, sunDir, sunColor, skyColor, fogColor, fogDensity } = opts;

  const envRoot = new THREE.Group();
  envRoot.name = `SaltlineEnv_${mapId}`;
  arenaRoot.add(envRoot);

  const vegetationGroup = new THREE.Group();
  vegetationGroup.name = 'Env_Vegetation';
  const waterGroup = new THREE.Group();
  waterGroup.name = 'Env_Water';
  const vistaGroup = new THREE.Group();
  vistaGroup.name = 'Env_Vista';
  const steampunkGroup = new THREE.Group();
  steampunkGroup.name = 'Env_SteampunkDetails';
  const detailPropsGroup = new THREE.Group();
  detailPropsGroup.name = 'Env_StorytellingProps';

  envRoot.add(vistaGroup, waterGroup, vegetationGroup, steampunkGroup, detailPropsGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const waterSurfaces: SaltlineWaterSurface[] = [];
  const rotatingNodes: RotatingNode[] = [];
  const orbitNodes: OrbitNode[] = [];
  const boatBobs: BoatBobNode[] = [];
  const steamPuffs: SteamPuff[] = [];
  const awningMeshes: Array<{ mesh: THREE.Object3D; baseRotX: number; phase: number }> = [];
  const lanternGroups: Array<{ group: THREE.Object3D; phase: number }> = [];

  const windUniforms = {
    uWindTime: { value: 0 },
    uWindStrength: { value: 1.0 },
  };
  const birdUniforms = {
    uTime: { value: 0 },
  };

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const isBerth4 = mapId === 'berth4';
  const isMirage = mapId === 'mirage';
  const isWarehouse = mapId === 'warehouse';

  // Shared artisanal materials
  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4a454,
      roughness: 0.32,
      metalness: 0.85,
      envMapIntensity: 1.15,
    }),
  );
  const copperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb5663e,
      roughness: 0.36,
      metalness: 0.82,
      envMapIntensity: 1.1,
    }),
  );
  const verdigrisMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c8a7e,
      roughness: 0.48,
      metalness: 0.56,
    }),
  );
  const darkIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353b42,
      roughness: 0.52,
      metalness: 0.76,
    }),
  );
  const mahoganyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c3624,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  const limestoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6decb,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  const lighthouseStoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2ead9,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const lighthouseBandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb94833,
      roughness: 0.76,
      metalness: 0.04,
    }),
  );
  const lanternGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffe4a3,
      emissive: 0xffb847,
      emissiveIntensity: isBerth4 ? 1.85 : 1.4,
      roughness: 0.22,
      metalness: 0.04,
    }),
  );
  const dialFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf5ecd6,
      roughness: 0.45,
      metalness: 0.05,
    }),
  );
  const beaconBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: isMirage ? 0xffcf88 : 0xfff0c2,
      transparent: true,
      opacity: isBerth4 ? 0.07 : 0.025,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const sailCanvasMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6ecd6,
      roughness: 0.86,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const awningTealMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2b7d82,
      roughness: 0.8,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const awningCoralMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc85838,
      roughness: 0.8,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  const steamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: isMirage ? 0xfbe7d0 : 0xf4f7fa,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }),
  );

  // ============================================================================
  // 1. COASTAL FRESNEL SEA BAY, STONE PROMENADE SEAWALL & BOBBING WOODEN SAILBOATS
  // ============================================================================
  if (!isBerth4) {
    const seaShallow = isMirage ? 0x2d8d88 : isWarehouse ? 0x2a7a88 : 0x29a3a8;
    const seaDeep = isMirage ? 0x173a5a : isWarehouse ? 0x163852 : 0x134b78;
    const sea = createSaltlineCoastalSea({
      x: 0,
      y: -1.75,
      z: -(halfZ + 115),
      width: 560,
      depth: 220,
      sunDir,
      sunColor,
      shallowColor: seaShallow,
      deepColor: seaDeep,
      skyColor,
      fogColor,
      fogDensity,
      shoreLine: halfZ + 18,
      shoreAxis: 'z',
    });
    waterSurfaces.push(sea);
    waterGroup.add(sea.mesh);

    // Artisanal stepped limestone coastal promenade seawall with coping, stone balustrade piers & harbor bollard lamps
    const seawallZ = -(halfZ + 22);
    const seawallBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(260, 2.7, 3.4)),
      mats.concreteBarrier,
    );
    seawallBase.position.set(0, -1.05, seawallZ);
    seawallBase.receiveShadow = true;

    const seawallCoping = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(260, 0.28, 3.85)),
      limestoneMat,
    );
    seawallCoping.position.set(0, 0.36, seawallZ);
    seawallCoping.receiveShadow = true;

    const seaRailTop = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(220, 0.1, 0.12)),
      darkIronMat,
    );
    seaRailTop.position.set(0, 1.32, seawallZ - 1.45);
    const seaRailMid = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(220, 0.07, 0.09)),
      darkIronMat,
    );
    seaRailMid.position.set(0, 0.88, seawallZ - 1.45);
    vistaGroup.add(seawallBase, seawallCoping, seaRailTop, seaRailMid);

    const pierGeo = trackGeo(new THREE.BoxGeometry(0.95, 1.45, 0.95));
    const pierCapGeo = trackGeo(new THREE.BoxGeometry(1.16, 0.18, 1.16));
    const bollardPoleGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.11, 1.25, 8));
    const bollardLampGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.14, 0.36, 6));
    const bollardHatGeo = trackGeo(new THREE.ConeGeometry(0.28, 0.22, 6));

    for (let px = -98; px <= 98; px += 14) {
      const pier = new THREE.Mesh(pierGeo, limestoneMat);
      pier.position.set(px, 0.95, seawallZ - 1.45);
      const cap = new THREE.Mesh(pierCapGeo, limestoneMat);
      cap.position.set(px, 1.72, seawallZ - 1.45);
      vistaGroup.add(pier, cap);

      if (Math.abs(px) % 28 === 0) {
        const pole = new THREE.Mesh(bollardPoleGeo, darkIronMat);
        pole.position.set(px, 2.38, seawallZ - 1.45);
        const lamp = new THREE.Mesh(bollardLampGeo, lanternGlowMat);
        lamp.position.set(px, 3.12, seawallZ - 1.45);
        const hat = new THREE.Mesh(bollardHatGeo, darkIronMat);
        hat.position.set(px, 3.4, seawallZ - 1.45);
        vistaGroup.add(pole, lamp, hat);
      }
    }

    // 4 sculpted wooden lateen-rig sailboats bobbing peacefully in the sunlit coastal bay
    const boatHullShape = new THREE.Shape();
    boatHullShape.moveTo(0, 3.8);
    boatHullShape.quadraticCurveTo(1.55, 1.4, 1.35, -1.8);
    boatHullShape.quadraticCurveTo(0.8, -3.2, 0, -3.4);
    boatHullShape.quadraticCurveTo(-0.8, -3.2, -1.35, -1.8);
    boatHullShape.quadraticCurveTo(-1.55, 1.4, 0, 3.8);
    const boatHullGeo = trackGeo(
      new THREE.ExtrudeGeometry(boatHullShape, {
        depth: 0.95,
        bevelEnabled: true,
        bevelThickness: 0.24,
        bevelSize: 0.18,
        bevelSegments: 2,
      }),
    );
    boatHullGeo.rotateX(Math.PI / 2);
    const boatSailGeo = trackGeo(createBillowingSailGeometry(4.2, 6.2));
    const boatJibGeo = trackGeo(createBillowingSailGeometry(2.1, 4.4));
    const mastGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.11, 7.4, 8));
    const boomGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 4.5, 6));
    boomGeo.rotateX(Math.PI / 2);

    const boatSpecs: Array<[number, number, number, number, boolean]> = [
      [-34, -(halfZ + 44), 0.72, 1.05, true],
      [18, -(halfZ + 56), -0.58, 0.92, false],
      [-74, -(halfZ + 72), 1.15, 1.15, false],
      [54, -(halfZ + 86), -1.05, 1.0, true],
    ];

    boatSpecs.forEach(([bx, bz, yaw, scale, tealTrim], idx) => {
      const boat = new THREE.Group();
      boat.position.set(bx, -1.52, bz);
      boat.rotation.y = yaw;
      boat.scale.setScalar(scale);

      const hull = new THREE.Mesh(boatHullGeo, mahoganyMat);
      hull.position.y = 0.65;
      const stripe = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(2.4, 0.18, 4.4)),
        tealTrim ? awningTealMat : awningCoralMat,
      );
      stripe.position.set(0, 0.58, 0.1);
      const cabin = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.35, 0.58, 2.1)),
        limestoneMat,
      );
      cabin.position.set(0, 0.92, -0.5);
      const mast = new THREE.Mesh(mastGeo, mahoganyMat);
      mast.position.set(0, 4.2, 0.45);
      const boom = new THREE.Mesh(boomGeo, mahoganyMat);
      boom.position.set(0, 1.65, -1.75);

      const mainSail = new THREE.Mesh(boatSailGeo, sailCanvasMat);
      mainSail.position.set(0.06, 1.75, 0.42);
      const jibSail = new THREE.Mesh(boatJibGeo, sailCanvasMat);
      jibSail.position.set(-0.04, 1.65, 2.85);
      jibSail.rotation.y = Math.PI;

      const pennant = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.04, 0.22, 0.95)),
        tealTrim ? awningCoralMat : awningTealMat,
      );
      pennant.position.set(0, 7.82, -0.05);

      boat.add(hull, stripe, cabin, mast, boom, mainSail, jibSail, pennant);
      waterGroup.add(boat);
      boatBobs.push({
        obj: boat,
        baseY: -1.52,
        baseYaw: yaw,
        phase: idx * 1.9 + 0.4,
        bobSpeed: 1.05 + idx * 0.14,
      });
    });
  }

  // ============================================================================
  // 2. LAYERED COASTAL MOUNTAIN HORIZON & CLIFF HEADLANDS
  // ============================================================================
  const mountainPalette = isBerth4
    ? { low: 0x222c36, mid: 0x2e3a46, peak: 0x455362, seaGapStart: 0.25, seaGapEnd: 2.35 }
    : isMirage
      ? { low: 0x6b6f47, mid: 0xa47b5c, peak: 0x7c748c, seaGapStart: 4.05, seaGapEnd: 5.45 }
      : isWarehouse
        ? { low: 0x4b7448, mid: 0x748578, peak: 0x6f8ba6, seaGapStart: 4.0, seaGapEnd: 5.5 }
        : { low: 0x568b44, mid: 0x899a74, peak: 0x779ec2, seaGapStart: 4.05, seaGapEnd: 5.42 };

  const mountainGeo = trackGeo(createCoastalMountainRange(128, 285, 96, 8, mountainPalette));
  const mountainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      flatShading: false,
    }),
  );
  const mountainMesh = new THREE.Mesh(mountainGeo, mountainMat);
  mountainMesh.name = 'saltline_coastal_mountains';
  vistaGroup.add(mountainMesh);

  // ============================================================================
  // 3. ARTISAN COASTAL LIGHTHOUSE + KEEPER'S COTTAGE + ROTATING GOLDEN BEACON
  // ============================================================================
  {
    const lh = new THREE.Group();
    const lhX = isBerth4 ? -84 : 78;
    const lhZ = isBerth4 ? 62 : -(halfZ + 52);
    lh.position.set(lhX, -1.75, lhZ);

    // Sculpted rocky headland crags instead of a single cylinder
    const cragGeo = trackGeo(new THREE.DodecahedronGeometry(6.8, 1));
    const crags: Array<[number, number, number, number, number, number]> = [
      [0, 1.4, 0, 1.7, 0.65, 1.55],
      [-5.6, 0.9, 3.2, 1.15, 0.48, 1.1],
      [6.1, 0.8, -2.5, 1.25, 0.45, 1.05],
      [-2.2, 0.6, -5.8, 1.1, 0.42, 0.95],
      [3.4, 1.1, 4.8, 1.05, 0.5, 1.0],
    ];
    for (const [cx, cy, cz, sx, sy, sz] of crags) {
      const rock = new THREE.Mesh(cragGeo, mats.mesaRock);
      rock.position.set(cx, cy, cz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(cx * 0.1, cz * 0.15, sx * 0.2);
      lh.add(rock);
    }

    // Tapered entasis LatheGeometry limestone lighthouse tower
    const lhShaftProfile = [
      new THREE.Vector2(4.45, 3.2),
      new THREE.Vector2(4.15, 5.4),
      new THREE.Vector2(3.55, 10.6),
      new THREE.Vector2(3.02, 16.5),
      new THREE.Vector2(2.62, 22.0),
      new THREE.Vector2(2.48, 25.0),
      new THREE.Vector2(3.15, 25.8),
      new THREE.Vector2(3.25, 26.4),
    ];
    const lhTower = new THREE.Mesh(
      trackGeo(new THREE.LatheGeometry(lhShaftProfile, 20)),
      lighthouseStoneMat,
    );
    lh.add(lhTower);

    // Dual maritime red-ochre painted stone bands
    for (const [by, rTop, rBot, bh] of [
      [12.4, 3.32, 3.62, 3.6],
      [20.2, 2.74, 2.94, 2.8],
    ]) {
      const band = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(rTop, rBot, bh, 20)),
        lighthouseBandMat,
      );
      band.position.y = by;
      lh.add(band);
    }

    // Wrought-iron wrap-around gallery railing & 14 stanchions
    const galRail = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(3.18, 0.08, 8, 24)),
      darkIronMat,
    );
    galRail.rotation.x = Math.PI / 2;
    galRail.position.y = 27.55;
    lh.add(galRail);
    const stanchionGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 1.15, 6));
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const st = new THREE.Mesh(stanchionGeo, darkIronMat);
      st.position.set(Math.cos(a) * 3.16, 26.95, Math.sin(a) * 3.16);
      lh.add(st);
    }

    // Mullioned brass & glowing glass lantern room
    const lanternCore = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.88, 1.94, 3.1, 16)),
      lanternGlowMat,
    );
    lanternCore.position.y = 27.95;
    lh.add(lanternCore);

    const mullionGeo = trackGeo(new THREE.BoxGeometry(0.12, 3.25, 0.12));
    for (let m = 0; m < 8; m++) {
      const a = (m / 8) * Math.PI * 2;
      const mul = new THREE.Mesh(mullionGeo, darkIronMat);
      mul.position.set(Math.cos(a) * 1.96, 27.95, Math.sin(a) * 1.96);
      lh.add(mul);
    }

    // Ogee curved verdigris copper cupola dome + brass lightning spire
    const cupolaProfile = [
      new THREE.Vector2(2.45, 0.0),
      new THREE.Vector2(2.38, 0.55),
      new THREE.Vector2(1.92, 1.45),
      new THREE.Vector2(1.12, 2.35),
      new THREE.Vector2(0.45, 3.05),
      new THREE.Vector2(0.12, 3.55),
    ];
    const cupola = new THREE.Mesh(
      trackGeo(new THREE.LatheGeometry(cupolaProfile, 16)),
      verdigrisMat,
    );
    cupola.position.y = 29.48;
    const finialBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 10, 8)), brassMat);
    finialBall.position.y = 33.15;
    const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.1, 1.6, 6)), brassMat);
    spire.position.y = 34.05;
    lh.add(cupola, finialBall, spire);

    // Attached whitewashed stone keeper's cottage beside lighthouse base
    const keeper = new THREE.Group();
    keeper.position.set(-5.8, 3.3, 1.8);
    keeper.rotation.y = 0.45;
    const kBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 3.8, 4.6)), lighthouseStoneMat);
    kBody.position.y = 1.9;
    const kRoofL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.9, 0.24, 3.3)), mats.terracottaRoof);
    kRoofL.position.set(0, 4.55, 1.25);
    kRoofL.rotation.x = 0.52;
    const kRoofR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.9, 0.24, 3.3)), mats.terracottaRoof);
    kRoofR.position.set(0, 4.55, -1.25);
    kRoofR.rotation.x = -0.52;
    const kChimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 2.4, 0.85)), mats.chimneyBrick);
    kChimney.position.set(1.9, 5.2, -0.6);
    const kWin1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 1.05, 0.16)), lanternGlowMat);
    kWin1.position.set(-1.4, 2.0, 2.32);
    const kWin2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.9, 1.05, 0.16)), lanternGlowMat);
    kWin2.position.set(1.4, 2.0, 2.32);
    keeper.add(kBody, kRoofL, kRoofR, kChimney, kWin1, kWin2);
    lh.add(keeper);

    // Dual opposing translucent golden volumetric searchlight cones
    const beamRotor = new THREE.Group();
    beamRotor.position.y = 27.95;
    const coneGeo = trackGeo(new THREE.ConeGeometry(6.8, 52, 16, 1, true));
    for (const dir of [1, -1]) {
      const cone = new THREE.Mesh(coneGeo, beaconBeamMat);
      cone.rotation.z = dir * (Math.PI / 2);
      cone.position.x = dir * 26.5;
      beamRotor.add(cone);
    }
    rotatingNodes.push({ obj: beamRotor, axis: 'y', speed: 0.42 });
    if (isBerth4 || isMirage) lh.add(beamRotor);

    vistaGroup.add(lh);
  }

  // ============================================================================
  // 4. DISTANT HILLSIDE STEAMPUNK WINDMILLS (sculpted LatheGeometry bell-domes & latticed sails)
  // ============================================================================
  if (!isBerth4) {
    const distTowerProfile = [
      new THREE.Vector2(4.4, 0.0),
      new THREE.Vector2(3.85, 4.5),
      new THREE.Vector2(3.12, 10.5),
      new THREE.Vector2(2.52, 16.0),
      new THREE.Vector2(2.85, 16.5),
    ];
    const millTowerGeo = trackGeo(new THREE.LatheGeometry(distTowerProfile, 14));
    const distDomeProfile = [
      new THREE.Vector2(2.95, 0.0),
      new THREE.Vector2(2.85, 0.9),
      new THREE.Vector2(2.1, 2.3),
      new THREE.Vector2(1.1, 3.5),
      new THREE.Vector2(0.18, 4.4),
    ];
    const millRoofGeo = trackGeo(new THREE.LatheGeometry(distDomeProfile, 14));
    const sparGeo = trackGeo(new THREE.BoxGeometry(0.24, 11.2, 0.18));
    const sailGeo = trackGeo(new THREE.BoxGeometry(1.55, 8.1, 0.08));
    const rungGeo = trackGeo(new THREE.BoxGeometry(1.65, 0.1, 0.1));

    const millConfigs: Array<[number, number, number, number, number]> = [
      [-86, -(halfZ + 38), 1.05, 0.42, 0.55],
      [96, 36, 1.15, -1.25, 0.46],
      [-94, 58, 0.95, 1.1, 0.62],
    ];

    for (const [mx, mz, scale, yaw, speed] of millConfigs) {
      const mill = new THREE.Group();
      mill.position.set(mx, 0, mz);
      mill.rotation.y = yaw;
      mill.scale.setScalar(scale);

      const tower = new THREE.Mesh(millTowerGeo, lighthouseStoneMat);
      const roof = new THREE.Mesh(millRoofGeo, verdigrisMat);
      roof.position.y = 16.45;
      const galleryRing = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(4.15, 3.95, 0.35, 14)),
        mahoganyMat,
      );
      galleryRing.position.y = 11.2;

      const rotor = new THREE.Group();
      rotor.position.set(0, 15.8, 2.95);
      const hub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.55, 0.62, 1.15, 10)), brassMat);
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);

      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const spar = new THREE.Mesh(sparGeo, mahoganyMat);
        spar.position.y = 5.6;
        const sail = new THREE.Mesh(sailGeo, sailCanvasMat);
        sail.position.set(0.88, 6.4, 0.08);
        sail.rotation.y = 0.18;
        arm.add(spar, sail);
        for (let r = 0; r < 5; r++) {
          const rung = new THREE.Mesh(rungGeo, mahoganyMat);
          rung.position.set(0.84, 2.9 + r * 1.65, 0.04);
          arm.add(rung);
        }
        rotor.add(arm);
      }

      rotatingNodes.push({ obj: rotor, axis: 'z', speed });
      mill.add(tower, galleryRing, roof, rotor);
      vistaGroup.add(mill);
    }
  }

  // ============================================================================
  // 5. AERODYNAMIC GHIBLI COASTAL BRASS & CANVAS ZEPPELIN AIRSHIP
  // ============================================================================
  if (!isBerth4) {
    const airship = new THREE.Group();

    // True aerodynamic teardrop Zeppelin hull profile via LatheGeometry (aligned along +Z nose)
    const hullPts: THREE.Vector2[] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 = stern (-13.5), 1 = nose (+13.5)
      const z = (t - 0.5) * 27.0;
      // Asymmetric streamlined teardrop: fuller nose, graceful tapering tail
      const r = Math.pow(Math.sin(t * Math.PI), 0.72) * (0.76 + 0.34 * t) * 4.7;
      hullPts.push(new THREE.Vector2(Math.max(0.05, r), z));
    }
    const hullGeo = trackGeo(new THREE.LatheGeometry(hullPts, 24));
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, sailCanvasMat);
    airship.add(hull);

    // Decorative coastal-teal & brass structural hull rib bands
    const bandColorMat = isMirage ? awningCoralMat : awningTealMat;
    for (const [bz, br, bw, mat] of [
      [2.8, 4.58, 2.4, bandColorMat],
      [-2.2, 4.35, 1.1, brassMat],
      [6.8, 3.85, 0.65, brassMat],
    ] as Array<[number, number, number, THREE.Material]>) {
      const ring = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(br, br, bw, 24, 1, true)),
        mat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.z = bz;
      airship.add(ring);
    }

    // Polished brass mooring nose cone + ventral keel spine
    const noseCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.25, 2.4, 14)), brassMat);
    noseCone.rotation.x = Math.PI / 2;
    noseCone.position.z = 13.9;
    const keel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.95, 16.5)), darkIronMat);
    keel.position.set(0, -4.15, -0.5);
    airship.add(noseCone, keel);

    // Swept aerodynamic stabilizer tail fins with rudders
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(5.6, 0);
    finShape.lineTo(1.2, 3.4);
    finShape.lineTo(-0.5, 3.0);
    finShape.closePath();
    const finGeo = trackGeo(
      new THREE.ExtrudeGeometry(finShape, { depth: 0.16, bevelEnabled: false }),
    );
    finGeo.rotateY(Math.PI / 2);

    const topFin = new THREE.Mesh(finGeo, awningCoralMat);
    topFin.position.set(-0.08, 2.1, -11.6);
    const botFin = new THREE.Mesh(finGeo, awningCoralMat);
    botFin.rotation.z = Math.PI;
    botFin.position.set(0.08, -2.1, -11.6);
    const leftFin = new THREE.Mesh(finGeo, awningCoralMat);
    leftFin.rotation.z = Math.PI / 2;
    leftFin.position.set(-2.3, -0.08, -11.6);
    const rightFin = new THREE.Mesh(finGeo, awningCoralMat);
    rightFin.rotation.z = -Math.PI / 2;
    rightFin.position.set(2.3, 0.08, -11.6);
    airship.add(topFin, botFin, leftFin, rightFin);

    // Curved boat-hulled mahogany gondola with brass prow & warm arched observation cabin
    const gondolaShape = new THREE.Shape();
    gondolaShape.moveTo(0, 4.2);
    gondolaShape.quadraticCurveTo(1.35, 1.8, 1.2, -2.6);
    gondolaShape.quadraticCurveTo(0.65, -3.8, 0, -4.0);
    gondolaShape.quadraticCurveTo(-0.65, -3.8, -1.2, -2.6);
    gondolaShape.quadraticCurveTo(-1.35, 1.8, 0, 4.2);
    const gondolaGeo = trackGeo(
      new THREE.ExtrudeGeometry(gondolaShape, {
        depth: 1.55,
        bevelEnabled: true,
        bevelThickness: 0.18,
        bevelSize: 0.14,
        bevelSegments: 2,
      }),
    );
    gondolaGeo.rotateX(Math.PI / 2);
    const gondola = new THREE.Mesh(gondolaGeo, mahoganyMat);
    gondola.position.set(0, -5.2, 0.8);

    const cabinWindows = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.15, 0.72, 4.8)),
      lanternGlowMat,
    );
    cabinWindows.position.set(0, -5.45, 1.1);
    const gondolaRoof = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.3, 0.22, 5.4)),
      brassMat,
    );
    gondolaRoof.position.set(0, -5.02, 1.1);
    airship.add(gondola, cabinWindows, gondolaRoof);

    // Diagonal rigging struts suspending gondola from envelope keel
    const cableGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6));
    for (const cx of [-1.05, 1.05]) {
      for (const cz of [-1.6, 0.8, 3.2]) {
        const strut = new THREE.Mesh(cableGeo, darkIronMat);
        strut.position.set(cx * 1.1, -4.35, cz);
        strut.rotation.z = cx > 0 ? 0.34 : -0.34;
        airship.add(strut);
      }
    }

    // Twin brass outrigger engine nacelles with spinning 4-blade propellers
    const propBladeGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.6, 0.07));
    const nacelleGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.48, 2.2, 10));
    nacelleGeo.rotateX(Math.PI / 2);
    for (const sx of [-2.45, 2.45]) {
      const boomArm = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.5, 0.14, 0.22)),
        darkIronMat,
      );
      boomArm.position.set(sx * 0.65, -5.6, -1.6);
      const nacelle = new THREE.Mesh(nacelleGeo, brassMat);
      nacelle.position.set(sx, -5.6, -1.6);

      const prop = new THREE.Group();
      prop.position.set(sx, -5.6, -2.75);
      for (let b = 0; b < 2; b++) {
        const bl = new THREE.Mesh(propBladeGeo, brassMat);
        bl.rotation.z = (b * Math.PI) / 2;
        prop.add(bl);
      }
      rotatingNodes.push({ obj: prop, axis: 'z', speed: sx > 0 ? 7.8 : -7.8 });
      airship.add(boomArm, nacelle, prop);
    }

    airship.scale.setScalar(0.95);
    vistaGroup.add(airship);

    orbitNodes.push({
      obj: airship,
      cx: 12,
      cz: -(halfZ + 52),
      radiusX: 118,
      radiusZ: 58,
      baseY: 46,
      bobAmp: 2.2,
      speed: 0.036,
      phase: 0.8,
    });
  }

  // ============================================================================
  // 6. GLIDING COASTAL SEABIRDS (GPU wing-flapping InstancedMesh)
  // ============================================================================
  const birdCount = isBerth4 ? 12 : 26;
  const birdGeo = trackGeo(createSeabirdGeometry());
  const birdMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isBerth4 ? 0xb4c2cc : 0xfbf8f0,
      roughness: 0.75,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  birdMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = birdUniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float span = abs(position.x);
        float phase = float(gl_InstanceID) * 1.37;
        transformed.y += sin(uTime * 5.2 + phase) * span * 0.42;`,
      );
  };
  birdMat.customProgramCacheKey = () => 'saltline_seabird_flap';

  const birdInst = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;
  birdInst.userData = { maxCount: birdCount };
  instancedMeshes.push(birdInst);
  vistaGroup.add(birdInst);

  const birdParams = Array.from({ length: birdCount }, (_, i) => ({
    cx: (seededRand(i * 3 + 1) - 0.5) * 90,
    cz: -25 + (seededRand(i * 3 + 2) - 0.5) * 95,
    rx: 28 + seededRand(i * 5 + 3) * 58,
    rz: 22 + seededRand(i * 5 + 4) * 48,
    y: 20 + seededRand(i * 7 + 5) * 24,
    speed: (0.14 + seededRand(i * 7 + 6) * 0.14) * (i % 2 === 0 ? 1 : -1),
    phase: seededRand(i * 11 + 7) * Math.PI * 2,
    scale: 0.75 + seededRand(i * 13 + 8) * 0.5,
  }));
  const birdDummy = new THREE.Object3D();

  const updateBirds = (t: number) => {
    for (let i = 0; i < birdCount; i++) {
      const b = birdParams[i];
      const ang = t * b.speed + b.phase;
      const x = b.cx + Math.cos(ang) * b.rx;
      const z = b.cz + Math.sin(ang) * b.rz;
      const y = b.y + Math.sin(ang * 2.0) * 1.6;
      const vx = -Math.sin(ang) * b.rx * b.speed;
      const vz = Math.cos(ang) * b.rz * b.speed;
      birdDummy.position.set(x, y, z);
      birdDummy.rotation.set(0, Math.atan2(vx, vz), Math.sin(ang) * 0.18);
      birdDummy.scale.setScalar(b.scale);
      birdDummy.updateMatrix();
      birdInst.setMatrixAt(i, birdDummy.matrix);
    }
    birdInst.instanceMatrix.needsUpdate = true;
  };
  updateBirds(0);

  // ============================================================================
  // 7. GPU WIND-ANIMATED INSTANCED GRASS MEADOWS, WILDFLOWERS & ARTICULATED TREES
  // ============================================================================
  let grassInst: THREE.InstancedMesh | null = null;
  let flowerInst: THREE.InstancedMesh | null = null;
  const maxGrassCount = isBerth4 ? 0 : 920;
  const maxFlowerCount = isBerth4 ? 0 : 240;

  if (maxGrassCount > 0) {
    const grassGeo = trackGeo(createGrassTuftGeometry());
    const grassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: isMirage ? 0xd9d49c : 0xeaf4d2,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    attachWindShader(grassMat, windUniforms, 0.18);

    grassInst = new THREE.InstancedMesh(grassGeo, grassMat, maxGrassCount);
    grassInst.receiveShadow = true;
    grassInst.userData = { maxCount: maxGrassCount };
    instancedMeshes.push(grassInst);

    const flowerGeo = trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    const flowerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.78,
        metalness: 0.0,
      }),
    );
    attachWindShader(flowerMat, windUniforms, 0.14);

    flowerInst = new THREE.InstancedMesh(flowerGeo, flowerMat, maxFlowerCount);
    flowerInst.userData = { maxCount: maxFlowerCount };
    instancedMeshes.push(flowerInst);

    const dummy = new THREE.Object3D();
    const cTmp = new THREE.Color();
    const grassTints = isMirage
      ? [0xc6ba6c, 0xa8aa5b, 0x879954, 0xd8c87e]
      : [0x82be4e, 0x99cc58, 0x5da449, 0xb2d864];
    const flowerTints = isMirage
      ? [0xfff2c6, 0xffad5a, 0xe86246, 0xf2d9ff]
      : [0xfffbe0, 0xffd268, 0xf26c4f, 0x9bd2ff];

    const sampleOuterMeadow = (idx: number): { x: number; z: number } => {
      const band = idx % 4;
      const u = seededRand(idx * 3.1 + 17) * 2 - 1;
      const depth = 2.4 + seededRand(idx * 5.7 + 31) * 34;
      if (band === 0) return { x: halfX + depth, z: u * (halfZ + 20) };
      if (band === 1) return { x: -(halfX + depth), z: u * (halfZ + 20) };
      if (band === 2) return { x: u * (halfX + 26), z: halfZ + depth };
      return { x: u * (halfX + 26), z: -(halfZ + 2.2 + seededRand(idx * 7.3 + 9) * 16.5) };
    };

    for (let i = 0; i < maxGrassCount; i++) {
      const pt = sampleOuterMeadow(i);
      const sx = 0.85 + seededRand(i * 11 + 1) * 0.9;
      const sy = 0.78 + seededRand(i * 11 + 2) * 0.95;
      dummy.position.set(pt.x, 0, pt.z);
      dummy.rotation.set(0, seededRand(i * 11 + 3) * Math.PI * 2, 0);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      grassInst.setMatrixAt(i, dummy.matrix);
      grassInst.setColorAt(i, cTmp.setHex(grassTints[i % grassTints.length]));
    }
    grassInst.instanceMatrix.needsUpdate = true;
    if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
    grassInst.computeBoundingSphere();
    vegetationGroup.add(grassInst);

    for (let i = 0; i < maxFlowerCount; i++) {
      const pt = sampleOuterMeadow(i + 1400);
      const sc = 0.75 + seededRand(i * 13 + 5) * 0.65;
      dummy.position.set(pt.x, 0.34 * sc, pt.z);
      dummy.rotation.set(0, seededRand(i * 13 + 6) * Math.PI, 0);
      dummy.scale.set(sc, sc * 0.75, sc);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      flowerInst.setColorAt(i, cTmp.setHex(flowerTints[i % flowerTints.length]));
    }
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    flowerInst.computeBoundingSphere();
    vegetationGroup.add(flowerInst);

    // Sculpted coastal olive & Mediterranean cypress trees framing perimeter hillsides
    const oliveTrunkProfile = [
      new THREE.Vector2(0.56, 0.0),
      new THREE.Vector2(0.42, 0.55),
      new THREE.Vector2(0.32, 1.8),
      new THREE.Vector2(0.24, 3.3),
    ];
    const oliveTrunkGeo = trackGeo(new THREE.LatheGeometry(oliveTrunkProfile, 10));
    const branchGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.19, 1.9, 7));
    const crownPadGeo = trackGeo(new THREE.SphereGeometry(1.48, 10, 8));

    // Organic sculpted Tuscan/Mediterranean cypress silhouette via LatheGeometry
    const cypressProfile = [
      new THREE.Vector2(0.22, 1.1),
      new THREE.Vector2(0.95, 1.8),
      new THREE.Vector2(1.18, 3.0),
      new THREE.Vector2(1.06, 4.4),
      new THREE.Vector2(1.12, 5.2),
      new THREE.Vector2(0.84, 6.5),
      new THREE.Vector2(0.52, 7.6),
      new THREE.Vector2(0.18, 8.6),
      new THREE.Vector2(0.03, 9.2),
    ];
    const cypressGeo = trackGeo(new THREE.LatheGeometry(cypressProfile, 12));

    const addCoastalTree = (x: number, z: number, scale: number, cypress: boolean) => {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);
      tree.rotation.y = seededRand(x * 7 + z * 13) * Math.PI * 2;

      if (cypress) {
        const trunk = new THREE.Mesh(oliveTrunkGeo, mats.treeTrunk);
        trunk.scale.set(0.55, 0.55, 0.55);
        const foliage = new THREE.Mesh(cypressGeo, mats.foliageDark);
        foliage.castShadow = true;
        const crownHighlight = new THREE.Mesh(cypressGeo, mats.foliageMid);
        crownHighlight.scale.set(0.82, 0.86, 0.82);
        crownHighlight.position.set(0.16, 0.85, 0.12);
        tree.add(trunk, foliage, crownHighlight);
      } else {
        const trunk = new THREE.Mesh(oliveTrunkGeo, mats.treeTrunk);
        trunk.rotation.z = 0.05;
        trunk.castShadow = true;
        tree.add(trunk);

        for (let b = 0; b < 4; b++) {
          const ang = (b * Math.PI * 2) / 4 + 0.35;
          const br = new THREE.Mesh(branchGeo, mats.treeTrunk);
          br.position.set(Math.cos(ang) * 0.58, 3.15, Math.sin(ang) * 0.58);
          br.rotation.z = -Math.cos(ang) * 0.6;
          br.rotation.x = Math.sin(ang) * 0.6;
          tree.add(br);
        }

        const clusters: Array<[number, number, number, number, number, THREE.Material]> = [
          [-1.15, 3.65, 0.62, 1.02, 0.54, mats.foliageDark],
          [1.12, 3.6, -0.58, 0.98, 0.52, mats.foliageDark],
          [0, 4.18, 0, 1.28, 0.58, mats.foliageMid],
          [-0.65, 4.35, -0.75, 0.94, 0.54, mats.foliageMid],
          [0.85, 4.4, 0.58, 0.92, 0.52, mats.foliageMid],
          [0.22, 4.92, 0.22, 0.96, 0.48, mats.foliageLight],
        ];
        for (const [cx, cy, cz, cs, cyScale, cm] of clusters) {
          const pad = new THREE.Mesh(crownPadGeo, cm);
          pad.position.set(cx, cy, cz);
          pad.scale.set(cs, cyScale, cs * 0.92);
          pad.castShadow = true;
          tree.add(pad);
        }
      }
      vegetationGroup.add(tree);
    };

    const perimeterTrees: Array<[number, number, number, boolean]> = [
      [halfX + 8.5, -halfZ + 6, 1.25, true],
      [halfX + 12.5, -6, 1.35, false],
      [halfX + 9.0, halfZ - 8, 1.2, true],
      [-(halfX + 8.5), -halfZ + 10, 1.3, false],
      [-(halfX + 11.5), 14, 1.2, true],
      [-(halfX + 9.0), halfZ - 6, 1.35, false],
      [-22, halfZ + 11, 1.3, false],
      [18, halfZ + 12, 1.25, true],
      [34, -(halfZ + 11), 1.15, true],
      [-32, -(halfZ + 12), 1.25, false],
    ];
    for (const [tx, tz, sc, cy] of perimeterTrees) {
      addCoastalTree(tx, tz, sc, cy);
    }
  }

  // ============================================================================
  // 8. STEAMPUNK CRAFT: COPPER STEAM MAINS WITH ELBOWS, DOMED BRASS BOILERS,
  //    CLOCKWORK GEARS, CURVED SCROLL-IRON STREETLAMPS & DRAPED AWNINGS
  //    Strictly placed along perimeter walls or high overhead (y >= 4.4m) — zero collision change!
  // ============================================================================
  {
    const gearRingGeo = trackGeo(new THREE.TorusGeometry(0.74, 0.14, 10, 18));
    const gearHubGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.26, 12));
    gearHubGeo.rotateX(Math.PI / 2);
    const gearToothGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.16));
    const gearSpokeGeo = trackGeo(new THREE.BoxGeometry(1.42, 0.11, 0.1));
    const flangeGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 0.18, 12));
    const pipeRunGeo = trackGeo(new THREE.CylinderGeometry(0.26, 0.26, 1, 12));
    const elbowGeo = trackGeo(new THREE.TorusGeometry(0.65, 0.26, 10, 12, Math.PI / 2));

    const createBrassGear = (x: number, y: number, z: number, rotY: number, speed: number, scale = 1) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      g.rotation.y = rotY;
      g.scale.setScalar(scale);

      // Wrought-iron backing arch frame
      const backPlate = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.96, 0.96, 0.1, 16)),
        darkIronMat,
      );
      backPlate.rotation.x = Math.PI / 2;
      backPlate.position.z = -0.14;
      g.add(backPlate);

      const spin = new THREE.Group();
      spin.add(new THREE.Mesh(gearRingGeo, brassMat));
      spin.add(new THREE.Mesh(gearHubGeo, copperMat));
      for (let sp = 0; sp < 3; sp++) {
        const spoke = new THREE.Mesh(gearSpokeGeo, brassMat);
        spoke.rotation.z = (sp * Math.PI) / 3;
        spin.add(spoke);
      }
      for (let t = 0; t < 12; t++) {
        const a = (t / 12) * Math.PI * 2;
        const tooth = new THREE.Mesh(gearToothGeo, brassMat);
        tooth.position.set(Math.cos(a) * 0.9, Math.sin(a) * 0.9, 0);
        tooth.rotation.z = a;
        spin.add(tooth);
      }
      g.add(spin);
      rotatingNodes.push({ obj: spin, axis: 'z', speed });
      steampunkGroup.add(g);
    };

    const addOverheadCopperPipe = (x1: number, z1: number, x2: number, z2: number, y: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const pipe = new THREE.Mesh(pipeRunGeo, copperMat);
      pipe.scale.set(1, len, 1);
      pipe.position.set((x1 + x2) * 0.5, y, (z1 + z2) * 0.5);
      pipe.rotation.z = Math.PI / 2;
      pipe.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
      steampunkGroup.add(pipe);

      // Brass bolted flanges + wrought-iron wall mounting straps
      const flangeCount = Math.max(2, Math.floor(len / 7.5));
      for (let i = 1; i < flangeCount; i++) {
        const t = i / flangeCount;
        const fl = new THREE.Mesh(flangeGeo, brassMat);
        fl.position.set(THREE.MathUtils.lerp(x1, x2, t), y, THREE.MathUtils.lerp(z1, z2, t));
        fl.rotation.copy(pipe.rotation);
        steampunkGroup.add(fl);
      }
    };

    // High perimeter copper steam conduits spanning above side alleys
    const pipeY = 6.9;
    addOverheadCopperPipe(-halfX + 2.2, -halfZ + 2.2, halfX - 2.2, -halfZ + 2.2, pipeY);
    addOverheadCopperPipe(-halfX + 2.2, halfZ - 2.2, halfX - 2.2, halfZ - 2.2, pipeY);
    addOverheadCopperPipe(-halfX + 2.2, -halfZ + 3.0, -halfX + 2.2, halfZ - 3.0, pipeY - 0.55);
    addOverheadCopperPipe(halfX - 2.2, -halfZ + 3.0, halfX - 2.2, halfZ - 3.0, pipeY - 0.55);

    // 90-degree curved copper corner elbows joining the steam conduits
    for (const [ex, ez, ry] of [
      [-halfX + 2.85, -halfZ + 2.85, Math.PI],
      [halfX - 2.85, -halfZ + 2.85, Math.PI / 2],
      [halfX - 2.85, halfZ - 2.85, 0],
      [-halfX + 2.85, halfZ - 2.85, -Math.PI / 2],
    ]) {
      const elb = new THREE.Mesh(elbowGeo, copperMat);
      elb.rotation.x = Math.PI / 2;
      elb.rotation.z = ry;
      elb.position.set(ex, pipeY - 0.25, ez);
      steampunkGroup.add(elb);
    }

    // Domed LatheGeometry vertical brass steam pressure boilers with pressure dial gauges mounted high on perimeter corners
    const boilerProfile = [
      new THREE.Vector2(0.05, 0.0),
      new THREE.Vector2(0.75, 0.22),
      new THREE.Vector2(0.82, 0.55),
      new THREE.Vector2(0.82, 2.05),
      new THREE.Vector2(0.72, 2.42),
      new THREE.Vector2(0.35, 2.68),
      new THREE.Vector2(0.05, 2.76),
    ];
    const boilerGeo = trackGeo(new THREE.LatheGeometry(boilerProfile, 16));
    const gaugeRimGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.05, 8, 16));
    const gaugeFaceGeo = trackGeo(new THREE.CircleGeometry(0.22, 16));

    const boilerSpots: Array<[number, number, number]> = [
      [halfX - 2.0, -13.2, -Math.PI / 2],
      [-halfX + 2.0, 14.0, Math.PI / 2],
    ];
    for (const [bx, bz, rotY] of boilerSpots) {
      const bGrp = new THREE.Group();
      bGrp.position.set(bx, 4.9, bz);
      bGrp.rotation.y = rotY;
      const tank = new THREE.Mesh(boilerGeo, copperMat);
      const band1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.84, 0.06, 8, 18)), brassMat);
      band1.rotation.x = Math.PI / 2;
      band1.position.y = 0.85;
      const band2 = band1.clone();
      band2.position.y = 1.75;
      const gRim = new THREE.Mesh(gaugeRimGeo, brassMat);
      gRim.position.set(0, 1.32, 0.85);
      const gFace = new THREE.Mesh(gaugeFaceGeo, dialFaceMat);
      gFace.position.set(0, 1.32, 0.86);
      bGrp.add(tank, band1, band2, gRim, gFace);
      steampunkGroup.add(bGrp);
    }

    // Meshing twin brass steampunk clockwork gears mounted high on east & west wall towers
    createBrassGear(halfX - 1.6, 6.2, -12, Math.PI / 2, 0.52, 1.25);
    createBrassGear(halfX - 1.6, 7.6, -10.5, Math.PI / 2, -0.78, 0.85);
    createBrassGear(-halfX + 1.6, 6.2, 12, -Math.PI / 2, -0.48, 1.25);
    createBrassGear(-halfX + 1.6, 7.6, 13.5, -Math.PI / 2, 0.72, 0.85);

    // Graceful curved scroll-iron streetlamp brackets (TubeGeometry) suspending hexagonal brass-and-glass lanterns
    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -0.52, 0),
      new THREE.Vector3(0.24, -0.18, 0),
      new THREE.Vector3(0.56, 0.14, 0),
      new THREE.Vector3(0.92, 0.08, 0),
      new THREE.Vector3(1.06, -0.12, 0),
    ]);
    const scrollArmGeo = trackGeo(new THREE.TubeGeometry(scrollCurve, 14, 0.042, 6, false));
    const backPlateGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.82, 0.24));
    const capGeo = trackGeo(new THREE.ConeGeometry(0.32, 0.28, 6));
    const bulbGeo = trackGeo(new THREE.CylinderGeometry(0.2, 0.14, 0.42, 6));
    const finialGeo = trackGeo(new THREE.ConeGeometry(0.08, 0.18, 6));

    const lanternSpots: Array<[number, number, number]> = [
      [-halfX + 1.2, -18, 0],
      [-halfX + 1.2, 0, 0],
      [-halfX + 1.2, 18, 0],
      [halfX - 1.2, -18, Math.PI],
      [halfX - 1.2, 0, Math.PI],
      [halfX - 1.2, 18, Math.PI],
    ];
    lanternSpots.forEach(([lx, lz, rotY], idx) => {
      const mount = new THREE.Group();
      mount.position.set(lx, 5.15, lz);
      mount.rotation.y = rotY;

      const plate = new THREE.Mesh(backPlateGeo, darkIronMat);
      plate.position.set(0.02, -0.22, 0);
      const arm = new THREE.Mesh(scrollArmGeo, darkIronMat);
      mount.add(plate, arm);

      const swing = new THREE.Group();
      swing.position.set(1.06, -0.12, 0);
      const cap = new THREE.Mesh(capGeo, darkIronMat);
      cap.position.y = -0.18;
      const bulb = new THREE.Mesh(bulbGeo, lanternGlowMat);
      bulb.position.y = -0.5;
      const baseTip = new THREE.Mesh(finialGeo, brassMat);
      baseTip.rotation.x = Math.PI;
      baseTip.position.y = -0.78;
      swing.add(cap, bulb, baseTip);
      mount.add(swing);

      lanternGroups.push({ group: swing, phase: idx * 1.15 });
      steampunkGroup.add(mount);
    });

    // Draped scalloped cloth market awnings with angled wrought-iron support rods
    if (!isBerth4) {
      const awningSlopeGeo = trackGeo(new THREE.PlaneGeometry(4.8, 2.05, 8, 4));
      const aPos = awningSlopeGeo.attributes.position;
      for (let v = 0; v < aPos.count; v++) {
        const vx = aPos.getX(v);
        const vy = aPos.getY(v);
        // Gentle scalloped drape sagging slightly between support ribs
        const sag = -Math.abs(Math.sin(vx * 1.65)) * 0.09 * (0.5 - vy * 0.45);
        aPos.setZ(v, sag);
      }
      awningSlopeGeo.computeVertexNormals();

      const valanceGeo = trackGeo(new THREE.BoxGeometry(4.8, 0.28, 0.06));
      const rodGeo = trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 1.95, 6));

      const awningSpecs: Array<[number, number, number, boolean]> = [
        [-halfX + 1.5, -12, Math.PI / 2, true],
        [-halfX + 1.5, 14, Math.PI / 2, false],
        [halfX - 1.5, -14, -Math.PI / 2, false],
        [halfX - 1.5, 12, -Math.PI / 2, true],
      ];
      awningSpecs.forEach(([ax, az, rotY, teal], idx) => {
        const pivot = new THREE.Group();
        pivot.position.set(ax, 4.45, az);
        pivot.rotation.y = rotY;

        const clothGrp = new THREE.Group();
        clothGrp.rotation.x = 0.36;
        const slope = new THREE.Mesh(awningSlopeGeo, teal ? awningTealMat : awningCoralMat);
        slope.rotation.x = -Math.PI / 2;
        slope.position.set(0, 0, 1.0);
        const valance = new THREE.Mesh(valanceGeo, sailCanvasMat);
        valance.position.set(0, -0.14, 1.98);
        clothGrp.add(slope, valance);
        pivot.add(clothGrp);

        // Twin angled iron support braces under the awning
        for (const rx of [-2.15, 2.15]) {
          const rod = new THREE.Mesh(rodGeo, darkIronMat);
          rod.position.set(rx, -0.58, 0.92);
          rod.rotation.x = 1.02;
          pivot.add(rod);
        }

        awningMeshes.push({ mesh: clothGrp, baseRotX: 0.36, phase: idx * 1.7 });
        steampunkGroup.add(pivot);
      });
    }

    // Gentle rising steam wisps from perimeter steampunk valves / cottage chimneys
    const puffGeo = trackGeo(new THREE.DodecahedronGeometry(0.65, 0));
    const steamSources: Array<[number, number, number]> = [
      [halfX - 1.8, 7.1, -11.5],
      [-halfX + 1.8, 7.1, 12.5],
      [halfX + 14, 8.2, 18],
      [-(halfX + 14), 8.2, -18],
    ];
    steamSources.forEach(([sx, sy, sz], sIdx) => {
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, steamMat);
        puff.position.set(sx, sy, sz);
        steampunkGroup.add(puff);
        steamPuffs.push({
          mesh: puff,
          baseX: sx,
          baseY: sy,
          baseZ: sz,
          phase: p / 3 + sIdx * 0.23,
          speed: 0.16 + (p % 2) * 0.04,
          driftX: 1.6 + sIdx * 0.2,
          driftZ: -0.9,
        });
      }
    });
  }

  // ============================================================================
  // 9. PERIMETER STORYTELLING PROPS: COOPERED OAK CASKS, SALT SACKS & SPOKED HANDCARTS
  // ============================================================================
  if (!isBerth4) {
    // True coopered curved-stave oak barrel via LatheGeometry
    const barrelProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.38, 0.02),
      new THREE.Vector2(0.45, 0.28),
      new THREE.Vector2(0.49, 0.62),
      new THREE.Vector2(0.45, 0.96),
      new THREE.Vector2(0.38, 1.22),
      new THREE.Vector2(0.0, 1.24),
    ];
    const barrelBodyGeo = trackGeo(new THREE.LatheGeometry(barrelProfile, 14));
    const barrelHoopMidGeo = trackGeo(new THREE.TorusGeometry(0.475, 0.026, 6, 16));
    barrelHoopMidGeo.rotateX(Math.PI / 2);
    const barrelHoopEndGeo = trackGeo(new THREE.TorusGeometry(0.41, 0.024, 6, 16));
    barrelHoopEndGeo.rotateX(Math.PI / 2);

    const sackGeo = trackGeo(new THREE.SphereGeometry(0.44, 9, 7));
    sackGeo.scale(1.18, 0.66, 0.88);
    const sackMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcab38b, roughness: 0.92, metalness: 0 }),
    );

    const addBarrelCluster = (cx: number, cz: number) => {
      for (const [ox, oz] of [
        [0, 0],
        [1.04, 0.24],
        [0.44, -0.92],
      ]) {
        const b = new THREE.Mesh(barrelBodyGeo, mats.crateWood);
        b.position.set(cx + ox, 0, cz + oz);
        b.castShadow = true;
        b.receiveShadow = true;
        const h1 = new THREE.Mesh(barrelHoopEndGeo, darkIronMat);
        h1.position.set(cx + ox, 0.16, cz + oz);
        const h2 = new THREE.Mesh(barrelHoopMidGeo, darkIronMat);
        h2.position.set(cx + ox, 0.44, cz + oz);
        const h3 = new THREE.Mesh(barrelHoopMidGeo, darkIronMat);
        h3.position.set(cx + ox, 0.8, cz + oz);
        const h4 = new THREE.Mesh(barrelHoopEndGeo, darkIronMat);
        h4.position.set(cx + ox, 1.08, cz + oz);
        detailPropsGroup.add(b, h1, h2, h3, h4);
      }
      for (let s = 0; s < 3; s++) {
        const sack = new THREE.Mesh(sackGeo, sackMat);
        sack.position.set(cx - 0.9 + s * 0.45, 0.28 + (s === 2 ? 0.34 : 0), cz + 0.56);
        sack.rotation.y = s * 0.9;
        detailPropsGroup.add(sack);
      }
    };

    // Spoked wooden market handcart loaded with burlap salt sacks
    const wheelRimGeo = trackGeo(new THREE.TorusGeometry(0.62, 0.06, 8, 18));
    const wheelSpokeGeo = trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 6));
    const addWoodenHandcart = (cx: number, cz: number, yaw: number) => {
      const cart = new THREE.Group();
      cart.position.set(cx, 0, cz);
      cart.rotation.y = yaw;

      const bed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.14, 2.35)), mahoganyMat);
      bed.position.set(0, 0.68, 0);
      const sideL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.68, 2.35)), mats.crateWood);
      sideL.position.set(-0.72, 1.06, 0);
      const sideR = sideL.clone();
      sideR.position.x = 0.72;
      const backBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 0.68, 0.1)), mats.crateWood);
      backBoard.position.set(0, 1.06, -1.14);
      cart.add(bed, sideL, sideR, backBoard);

      // Twin pulling shafts extending forward
      const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 1.55, 6));
      shaftGeo.rotateX(Math.PI / 2);
      for (const sx of [-0.55, 0.55]) {
        const shaft = new THREE.Mesh(shaftGeo, mahoganyMat);
        shaft.position.set(sx, 0.66, 1.85);
        cart.add(shaft);
      }

      // Twin multi-spoked wooden wheels with iron tires
      for (const wx of [-0.88, 0.88]) {
        const wheel = new THREE.Group();
        wheel.position.set(wx, 0.62, 0);
        wheel.rotation.y = Math.PI / 2;
        wheel.add(new THREE.Mesh(wheelRimGeo, mahoganyMat));
        for (let sp = 0; sp < 4; sp++) {
          const spk = new THREE.Mesh(wheelSpokeGeo, mahoganyMat);
          spk.rotation.z = (sp * Math.PI) / 4;
          wheel.add(spk);
        }
        cart.add(wheel);
      }

      // Cargo sacks tucked in cart bed
      for (const [sx, sy, sz] of [
        [-0.26, 0.98, -0.35],
        [0.28, 0.98, -0.15],
        [0.0, 1.02, 0.45],
      ]) {
        const cargo = new THREE.Mesh(sackGeo, sackMat);
        cargo.position.set(sx, sy, sz);
        cart.add(cargo);
      }

      detailPropsGroup.add(cart);
    };

    addBarrelCluster(halfX + 4.5, -16);
    addBarrelCluster(-(halfX + 4.5), 16);
    addBarrelCluster(12, halfZ + 4.8);
    addBarrelCluster(-14, -(halfZ + 4.8));

    addWoodenHandcart(halfX + 5.8, 12, -0.45);
    addWoodenHandcart(-(halfX + 5.8), -14, 0.62);
  }

  // ============================================================================
  // UPDATE & QUALITY CONTROL HANDLE
  // ============================================================================
  let animTime = 0;

  const update = (dt: number, elapsedSec: number, animateEnabled: boolean) => {
    if (animateEnabled) {
      animTime += dt;
    }
    const t = animTime;

    windUniforms.uWindTime.value = t;
    windUniforms.uWindStrength.value = animateEnabled ? 1.0 : 0.0;
    birdUniforms.uTime.value = t;

    for (const w of waterSurfaces) {
      w.material.uniforms.uTime.value = t;
    }

    if (!animateEnabled) return;

    for (const r of rotatingNodes) {
      r.obj.rotation[r.axis] += dt * r.speed;
    }

    for (const o of orbitNodes) {
      const ang = t * o.speed + o.phase;
      const x = o.cx + Math.cos(ang) * o.radiusX;
      const z = o.cz + Math.sin(ang) * o.radiusZ;
      const y = o.baseY + Math.sin(ang * 2.2) * o.bobAmp;
      const vx = -Math.sin(ang) * o.radiusX * o.speed;
      const vz = Math.cos(ang) * o.radiusZ * o.speed;
      o.obj.position.set(x, y, z);
      o.obj.rotation.y = Math.atan2(vx, vz);
    }

    for (const b of boatBobs) {
      const wave = t * b.bobSpeed + b.phase;
      b.obj.position.y = b.baseY + Math.sin(wave) * 0.14;
      b.obj.rotation.x = Math.sin(wave * 0.85 + 0.5) * 0.032;
      b.obj.rotation.z = Math.cos(wave * 1.1) * 0.045;
      b.obj.rotation.y = b.baseYaw + Math.sin(wave * 0.35) * 0.04;
    }

    if (birdInst.visible) {
      updateBirds(t);
    }

    for (const a of awningMeshes) {
      a.mesh.rotation.x = a.baseRotX + Math.sin(t * 2.4 + a.phase) * 0.04;
    }

    for (const l of lanternGroups) {
      l.group.rotation.z = Math.sin(t * 1.55 + l.phase) * 0.065;
    }

    for (const p of steamPuffs) {
      const life = (elapsedSec * p.speed + p.phase) % 1.0;
      p.mesh.position.set(
        p.baseX + life * p.driftX + Math.sin(t + p.phase * 6) * 0.25,
        p.baseY + life * 4.4,
        p.baseZ + life * p.driftZ,
      );
      const sc = 0.55 + life * 1.85;
      p.mesh.scale.setScalar(sc);
      p.mesh.visible = life < 0.94;
    }
  };

  const applyQuality = (settings: GraphicsSettings, toggles: DebugRenderToggles) => {
    const vegOn = toggles.vegetation && settings.vegetationDensity !== 'off';
    vegetationGroup.visible = vegOn;
    const vegRatio =
      settings.vegetationDensity === 'high'
        ? 1.0
        : settings.vegetationDensity === 'medium'
          ? 0.65
          : settings.vegetationDensity === 'low'
            ? 0.34
            : 0;
    if (grassInst) {
      grassInst.count = Math.floor(maxGrassCount * vegRatio);
    }
    if (flowerInst) {
      flowerInst.count = Math.floor(maxFlowerCount * vegRatio);
    }

    waterGroup.visible = toggles.water;
    const wQual =
      settings.waterQuality === 'high' ? 2.0 : settings.waterQuality === 'medium' ? 1.0 : 0.0;
    for (const w of waterSurfaces) {
      w.material.uniforms.uQuality.value = wQual;
    }

    detailPropsGroup.visible = settings.modelDetail !== 'low';
    birdInst.visible = settings.modelDetail !== 'low';
    birdInst.count =
      settings.modelDetail === 'high'
        ? birdCount
        : Math.max(6, Math.floor(birdCount * 0.55));
  };

  const dispose = () => {
    instancedMeshes.forEach((im) => im.dispose());
    waterSurfaces.forEach((w) => {
      w.geometry.dispose();
      w.material.dispose();
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    envRoot.parent?.remove(envRoot);
  };

  return { update, applyQuality, dispose };
}
