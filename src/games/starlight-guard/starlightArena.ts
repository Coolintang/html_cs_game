import { installationFactory, resourceCore } from './resourceWorks';
import { buildWorks } from './orbitalWorks';
import * as THREE from 'three';
import { orbitalSky } from './orbitalSky';
import type { ControlPointId, TeamId } from './starlightTypes';
import type { StarlightTexturePack } from './starlightModels';

export interface ArenaSphereCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface ControlPointSceneNode {
  id: ControlPointId;
  name: string;
  position: THREE.Vector3;
  captureRadius: number;
  ringMesh: THREE.Mesh;
  beaconMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshStandardMaterial;
  gyroGroup: THREE.Group;
  animate: (time: number, contested: boolean, stockRatio?: number, stationState?: string) => void;
}

export interface DestructibleStructureNode {
  id: string;
  name: string;
  kind: 'relay_pod' | 'sentry_turret' | 'supply_buoy';
  team: TeamId | 'neutral';
  group: THREE.Group;
  position: THREE.Vector3;
  baseY: number;
  bobPhase: number;
  radius: number;
  maxHp: number;
  hp: number;
  alive: boolean;
  respawnTimer: number;
  respawnDuration: number;
  hitFlash: number;
  fireCooldown: number;
  coreMat: THREE.MeshStandardMaterial;
  baseEmissiveHex: number;
  spinPart: THREE.Object3D;
}

export interface StarlightArenaResult {
  group: THREE.Group;
  blueBasePos: THREE.Vector3;
  redBasePos: THREE.Vector3;
  baseSafeRadius: number;
  controlPoints: ControlPointSceneNode[];
  destructibles: DestructibleStructureNode[];
  colliders: ArenaSphereCollider[];
  skyDome: THREE.Mesh;
  starPoints: THREE.Points;
  updateVisuals: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    pointOwners: Record<ControlPointId, TeamId | 'neutral'>,
    pointContested: Record<ControlPointId, boolean>,
    pointLocked: Record<ControlPointId, boolean>,
    pointStockRatios?: Record<ControlPointId, number>,
    pointStates?: Record<ControlPointId, string>,
  ) => void;
}

const COLOR_NEUTRAL = new THREE.Color(0x94a3b8);
const COLOR_BLUE = new THREE.Color(0x38bdf8);
const COLOR_RED = new THREE.Color(0xf43f5e);
const COLOR_CONTEST = new THREE.Color(0xfbbf24);

export function buildStarlightArena(textures: StarlightTexturePack): StarlightArenaResult {
  const group = new THREE.Group();
  const colliders: ArenaSphereCollider[] = [];

  const skyDome = orbitalSky(textures.noise);
  group.add(skyDome);

  // Local, faint grains give the pilot interstellar velocity & parallax cues against fixed stars.
  const starCount = 2600;
  const starPositions = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  let seed = 424291;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const palette = [
    new THREE.Color(0xffffff),
    new THREE.Color(0xbae6fd),
    new THREE.Color(0xfef08a),
    new THREE.Color(0xc7d2fe),
  ];
  for (let i = 0; i < starCount; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const rad = 45 + rand() * 780;
    const s = Math.sqrt(1 - u * u);
    starPositions[i * 3] = rad * s * Math.cos(theta);
    starPositions[i * 3 + 1] = rad * u;
    starPositions[i * 3 + 2] = rad * s * Math.sin(theta);
    const c = palette[Math.floor(rand() * palette.length)];
    starColors[i * 3] = c.r;
    starColors[i * 3 + 1] = c.g;
    starColors[i * 3 + 2] = c.b;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starPoints = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({
      size: 0.13,
      map: textures.flare,
      depthWrite: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.52,
      fog: false,
      sizeAttenuation: true,
    }),
  );
  group.add(starPoints);

  // Shared Orbital Architecture Materials
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x7a899f,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.05,
    metalness: 0.72,
    roughness: 0.38,
  });
  const darkTrussMat = new THREE.MeshStandardMaterial({
    color: 0x3b4759,
    metalness: 0.82,
    roughness: 0.45,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: textures.stationDeckMap,
    metalness: 0.45,
    roughness: 0.56,
  });

  // 4. Build Blue & Red Orbital Carrier Spawn Bases (grand interstellar sector scale)
  const blueBasePos = new THREE.Vector3(0, 18, 480);
  const redBasePos = new THREE.Vector3(0, 18, -480);
  const baseSafeRadius = 54;

  const buildCarrierBase = (pos: THREE.Vector3, team: TeamId) => {
    const carrier = new THREE.Group();
    carrier.position.copy(pos);
    // Face center (0,0,0)
    carrier.rotation.y = team === 'blue' ? 0 : Math.PI;

    const accentHex = team === 'blue' ? 0x38bdf8 : 0xf43f5e;
    const accentMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.35,
      metalness: 0.5,
      roughness: 0.35,
    });
    const beaconMat = new THREE.MeshBasicMaterial({ color: accentHex });

    // Twin heavy launch deck pontoons (leaving central hangar launch bay open)
    for (const sx of [-18, 18]) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(11, 8, 44), steelMat);
      hull.position.set(sx, -2, 8);
      hull.castShadow = true;
      hull.receiveShadow = true;
      carrier.add(hull);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.09, 42), beaconMat);
      stripe.position.set(sx + (sx > 0 ? -5.6 : 5.6), 0.2, 8);
      carrier.add(stripe);

      // Rear fusion engine bells
      const engine = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.1, 6, 12), darkTrussMat);
      engine.rotation.x = Math.PI / 2;
      engine.position.set(sx, -2, 32);
      carrier.add(engine);

      const engineGlow = new THREE.Mesh(new THREE.CircleGeometry(3.0, 12), beaconMat);
      engineGlow.position.set(sx, -2, 35.1);
      carrier.add(engineGlow);

      // Register world-space collider for each pontoon
      const worldX = pos.x + (team === 'blue' ? sx : -sx);
      const worldZ = pos.z + (team === 'blue' ? 12 : -12);
      colliders.push({ x: worldX, y: pos.y - 2, z: worldZ, radius: 10.5 });
    }

    // Lower flight deck floor
    const deck = new THREE.Mesh(new THREE.BoxGeometry(36, 2.5, 42), deckMat);
    deck.position.set(0, -7.2, 8);
    deck.receiveShadow = true;
    carrier.add(deck);

    // Overhead Command Bridge Arch
    const arch = new THREE.Mesh(new THREE.BoxGeometry(46, 5.5, 11), steelMat);
    arch.position.set(0, 12.5, 18);
    carrier.add(arch);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(14, 6.5, 9), accentMat);
    bridge.position.set(0, 18, 18);
    carrier.add(bridge);

    // Holographic Hangar Safe-Zone Field Ring (Blue base shows armory dock zone)
    const hangarRing = new THREE.Mesh(
      new THREE.TorusGeometry(22, 0.05, 10, 48),
      new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.55,
      }),
    );
    hangarRing.rotation.x = Math.PI / 2;
    hangarRing.position.set(0, -5.5, -2);
    carrier.add(hangarRing);

    group.add(carrier);
  };

  buildCarrierBase(blueBasePos, 'blue');
  buildCarrierBase(redBasePos, 'red');

  // 5. Build 3 Strategic Orbital Industrial Resource Stations (A, B, C)
  const pointConfigs: Array<{ id: ControlPointId; name: string; pos: THREE.Vector3; radius: number }> = [
    { id: 'A', name: 'A · 苍穹精炼中继站', pos: new THREE.Vector3(-380, 62, -45), radius: 42 },
    { id: 'B', name: 'B · 星核主矿港', pos: new THREE.Vector3(0, 0, 0), radius: 46 },
    { id: 'C', name: 'C · 陨石开采坞', pos: new THREE.Vector3(380, -54, 45), radius: 42 },
  ];

  const controlPoints: ControlPointSceneNode[] = [];

  for (const cfg of pointConfigs) {
    const ptGroup = new THREE.Group();
    ptGroup.position.copy(cfg.pos);

    const ringMat = new THREE.MeshBasicMaterial({
      color: COLOR_NEUTRAL.clone(),
      transparent: true,
      opacity: 0.72,
    });
    const beaconMat = new THREE.MeshBasicMaterial({
      color: COLOR_NEUTRAL.clone(),
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x243447,
      emissive: COLOR_NEUTRAL.clone(),
      emissiveIntensity: 0.85,
      metalness: 0.4,
      roughness: 0.22,
    });

    // Central Orbital Reactor Spire
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.6, 18, 12), steelMat);
    spire.castShadow = true;
    spire.receiveShadow = true;
    ptGroup.add(spire);
    colliders.push({ x: cfg.pos.x, y: cfg.pos.y, z: cfg.pos.z, radius: 5.5 });

    // Industrial Sub-Modules: Rotating Mining Drill Arm, Translucent Ore Silo, Loading Gantry Crane, Bottom Thruster Ring
    const drillArmGroup = new THREE.Group();
    drillArmGroup.position.y = -11.5;
    for (let d = 0; d < 3; d++) {
      const ang = (d * Math.PI * 2) / 3;
      const strut = new THREE.Mesh(new THREE.BoxGeometry(1.1, 7.2, 1.4), darkTrussMat);
      strut.position.set(Math.cos(ang) * 4.8, -1.2, Math.sin(ang) * 4.8);
      strut.rotation.z = Math.cos(ang) * 0.22;
      drillArmGroup.add(strut);

      const drillHead = new THREE.Mesh(new THREE.ConeGeometry(1.3, 4.5, 6), steelMat);
      drillHead.rotation.x = Math.PI;
      drillHead.position.set(Math.cos(ang) * 4.2, -5.8, Math.sin(ang) * 4.2);
      drillArmGroup.add(drillHead);
    }
    ptGroup.add(drillArmGroup);

    // Translucent Energy/Ore Storage Silos (scale Y with stock level!)
    const siloFillMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.3,
    });
    const siloFills: THREE.Mesh[] = [];
    for (const sx of [-7.5, 7.5]) {
      const glassCage = new THREE.Mesh(
        new THREE.CylinderGeometry(2.05, 2.05, 11.2, 10),
        new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          wireframe: true,
          transparent: true,
          opacity: 0.35,
        }),
      );
      glassCage.position.set(sx, 1.5, 0);
      ptGroup.add(glassCage);

      const fill = new THREE.Mesh(new THREE.CylinderGeometry(1.65, 1.65, 10.2, 10), siloFillMat);
      fill.position.set(sx, -3.5, 0);
      fill.scale.y = 0.08;
      ptGroup.add(fill);
      siloFills.push(fill);
    }

    // Upper Transport Shuttle Loading Gantry Crane
    const gantryGroup = new THREE.Group();
    gantryGroup.position.y = 19.5;
    const gantryBeam = new THREE.Mesh(new THREE.BoxGeometry(14, 1.2, 2.2), darkTrussMat);
    gantryGroup.add(gantryBeam);
    const gantryLightMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    for (const sx of [-6.5, 6.5]) {
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.6, 0.9), gantryLightMat);
      tip.position.set(sx, -1.2, 0);
      gantryGroup.add(tip);
    }
    ptGroup.add(gantryGroup);

    const { gyroGroup, animate: coreAnimate } = resourceCore(
      ptGroup,
      cfg.id,
      cfg.radius,
      ringMat,
      coreMat,
      textures.flare,
    );

    const animate = (
      time: number,
      contested: boolean,
      stockRatio = 0,
      stationState?: string,
    ) => {
      coreAnimate(time, contested);
      const isActiveIndustrial =
        stationState === 'mining' ||
        stationState === 'refining' ||
        stationState === 'loading' ||
        stationState === 'dispatching';
      drillArmGroup.rotation.y = time * (isActiveIndustrial ? 1.45 : 0.25);
      gantryGroup.rotation.y =
        stationState === 'loading' || stationState === 'dispatching'
          ? Math.sin(time * 2.4) * 0.65
          : time * 0.18;
      const clampedStock = Math.max(0.06, Math.min(1, stockRatio));
      for (const fill of siloFills) {
        fill.scale.y = clampedStock;
        fill.position.y = -3.5 + clampedStock * 5.1;
      }
      if (stationState === 'damaged') {
        siloFillMat.emissive.setHex(0xef4444);
        gantryLightMat.color.setHex(0xef4444);
      } else if (stationState === 'repairing') {
        siloFillMat.emissive.setHex(0x34d399);
        gantryLightMat.color.setHex(0x34d399);
      } else if (stationState === 'loading' || stationState === 'dispatching') {
        siloFillMat.emissive.setHex(0xfbbf24);
        gantryLightMat.color.setHex(0xfbbf24);
      } else {
        siloFillMat.emissive.setHex(0x38bdf8);
        gantryLightMat.color.setHex(0x38bdf8);
      }
    };

    // Capture Radius Boundary Ring
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, 0.16, 8, 64), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -3.5;
    ptGroup.add(ringMesh);

    // Vertical Holographic Beacon Beam (visible across entire interstellar sector)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.92, 138, 8, 1, true), beaconMat);
    ptGroup.add(beam);

    // 4 Floating Armored Cover Bulkheads around the Resource Point
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const dist = cfg.radius * 0.62;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = i % 2 === 0 ? 4.5 : -4.5;

      const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(12, 7.5, 3.2), steelMat);
      bulkhead.position.set(bx, by, bz);
      bulkhead.rotation.y = Math.atan2(-bx, -bz);
      bulkhead.castShadow = true;
      bulkhead.receiveShadow = true;
      ptGroup.add(bulkhead);

      colliders.push({
        x: cfg.pos.x + bx,
        y: cfg.pos.y + by,
        z: cfg.pos.z + bz,
        radius: 5.8,
      });
    }

    group.add(ptGroup);
    controlPoints.push({
      id: cfg.id,
      name: cfg.name,
      position: cfg.pos.clone(),
      captureRadius: cfg.radius,
      ringMesh,
      beaconMat,
      ringMat,
      coreMat,
      gyroGroup,
      animate,
    });
  }

  buildWorks(group, controlPoints, blueBasePos.z, blueBasePos.y);

  // 6. Instanced Orbital Asteroid Belt & Tactical Zero-G Cover Rocks
  function rockGeometry(detail: number) {
    const asteroidBaseGeo = new THREE.IcosahedronGeometry(1, detail);
    const posAttr = asteroidBaseGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vy = posAttr.getY(i);
      const vz = posAttr.getZ(i);
      const ridge = Math.sin(5 * vx + 3 * vy) * Math.cos(4 * vz - vy);
      const wobble =
        0.92 + 0.13 * ridge + 0.06 * Math.sin(vx * 24 - vz * 12 + 5 * vy) + 0.04 * Math.cos(vy * 39 + vz * 13);
      posAttr.setXYZ(i, vx * wobble, vy * wobble, vz * wobble);
    }
    asteroidBaseGeo.computeVertexNormals();
    return asteroidBaseGeo;
  }

  const asteroidMat = new THREE.MeshStandardMaterial({
    color: 0x665d58,
    map: textures.rock,
    bumpMap: textures.noise,
    bumpScale: 0.21,
    roughness: 0.88,
    metalness: 0.14,
  });

  const asteroidTransforms: Array<{ pos: THREE.Vector3; rot: THREE.Euler; scale: number; tint: number }> = [];

  // Tactical mid-field cover asteroids (avoiding bases and control point centers)
  const isClearOfKeyZones = (x: number, y: number, z: number, pad: number): boolean => {
    if (Math.hypot(x - blueBasePos.x, y - blueBasePos.y, z - blueBasePos.z) < baseSafeRadius + pad) return false;
    if (Math.hypot(x - redBasePos.x, y - redBasePos.y, z - redBasePos.z) < baseSafeRadius + pad) return false;
    for (const pt of pointConfigs) {
      if (Math.hypot(x - pt.pos.x, y - pt.pos.y, z - pt.pos.z) < pt.radius + pad) return false;
    }
    return true;
  };

  for (let i = 0; i < 128; i++) {
    const x = (rand() * 2 - 1) * 520;
    const y = (rand() * 2 - 1) * 115;
    const z = (rand() * 2 - 1) * 420;
    const scale = 5.4 + rand() * 12.5;
    if (!isClearOfKeyZones(x, y, z, scale + 14)) continue;
    asteroidTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
      scale,
      tint: 0.72 + rand() * 0.38,
    });
    colliders.push({ x, y, z, radius: scale * 0.92 });
  }

  const coverCount = asteroidTransforms.length;
  // Outer perimeter scenic asteroid ring (grand horizon depth framing)
  for (let i = 0; i < 135; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 880 + rand() * 440;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const y = (rand() * 2 - 1) * 195;
    const scale = 2.0 + Math.pow(rand(), 3) * 24;
    asteroidTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
      scale,
      tint: 0.55 + rand() * 0.45,
    });
  }

  function placeRocks(rocks: typeof asteroidTransforms, scenic: boolean) {
    const asteroidInstanced = new THREE.InstancedMesh(rockGeometry(scenic ? 1 : 5), asteroidMat, rocks.length);
    asteroidInstanced.castShadow = !scenic;
    asteroidInstanced.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const colorTmp = new THREE.Color();
    rocks.forEach((a, idx) => {
      dummy.position.copy(a.pos);
      dummy.rotation.copy(a.rot);
      dummy.scale.set(a.scale, a.scale * (0.78 + (idx % 5) * 0.08), a.scale * 0.94);
      dummy.updateMatrix();
      asteroidInstanced.setMatrixAt(idx, dummy.matrix);
      colorTmp.setRGB(a.tint * 0.85, a.tint * 0.9, a.tint);
      asteroidInstanced.setColorAt(idx, colorTmp);
    });
    asteroidInstanced.instanceMatrix.needsUpdate = true;
    if (asteroidInstanced.instanceColor) asteroidInstanced.instanceColor.needsUpdate = true;
    asteroidInstanced.computeBoundingSphere();
    group.add(asteroidInstanced);
  }
  placeRocks(asteroidTransforms.slice(0, coverCount), false);
  placeRocks(asteroidTransforms.slice(coverCount), true);

  // 7. Destructible Small Floating Orbital Structures (16 pods/turrets/buoys across interstellar lanes)
  const destructibles: DestructibleStructureNode[] = [];
  const structSpecs: Array<{
    kind: DestructibleStructureNode['kind'];
    team: TeamId | 'neutral';
    name: string;
    x: number;
    y: number;
    z: number;
  }> = [
    // Neutral Supply Pods (respawn every 40s after destruction!)
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -185, y: 26, z: 128 },
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 185, y: -22, z: -128 },
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: -195, y: 32, z: -135 },
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 195, y: -28, z: 135 },
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: 38, z: 210 },
    { kind: 'supply_buoy', team: 'neutral', name: '中立能源补给仓', x: 0, y: -36, z: -210 },
    // Red Forward Sentry Turrets
    { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -96, y: 28, z: -225 },
    { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: 108, y: -18, z: -220 },
    { kind: 'sentry_turret', team: 'red', name: '红方浮空哨戒塔', x: -305, y: 68, z: -162 },
    // Blue Forward Sentry Turrets
    { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 96, y: 26, z: 225 },
    { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: -108, y: -18, z: 220 },
    { kind: 'sentry_turret', team: 'blue', name: '蓝方浮空哨戒塔', x: 305, y: -58, z: 162 },
    // Neutral Orbital Relay Pods on outer A/C flanks
    { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -275, y: 46, z: 92 },
    { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 275, y: -40, z: -92 },
    { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: -455, y: 42, z: -85 },
    { kind: 'relay_pod', team: 'neutral', name: '浮空轨道中继舱', x: 455, y: -36, z: 85 },
  ];

  const install = installationFactory(textures.flare);

  structSpecs.forEach((cfg, idx) => {
    const sg = new THREE.Group();
    sg.position.set(cfg.x, cfg.y, cfg.z);

    const emissiveHex =
      cfg.kind === 'sentry_turret'
        ? cfg.team === 'blue'
          ? 0x38bdf8
          : 0xf43f5e
        : cfg.kind === 'supply_buoy'
          ? 0x34d399
          : 0xf59e0b;
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x243447,
      emissive: emissiveHex,
      emissiveIntensity: 0.9,
      metalness: 0.45,
      roughness: 0.25,
    });

    const spinPart = install(cfg.kind, sg, coreMat);

    group.add(sg);
    destructibles.push({
      id: `struct-${idx}`,
      name: cfg.name,
      kind: cfg.kind,
      team: cfg.team,
      group: sg,
      position: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
      baseY: cfg.y,
      bobPhase: idx * 0.9,
      radius: 4.8,
      maxHp: cfg.kind === 'sentry_turret' ? 210 : 165,
      hp: cfg.kind === 'sentry_turret' ? 210 : 165,
      alive: true,
      respawnTimer: 0,
      respawnDuration: cfg.kind === 'supply_buoy' ? 40 : 0,
      hitFlash: 0,
      fireCooldown: 1.5 + (idx % 4) * 0.6,
      coreMat,
      baseEmissiveHex: emissiveHex,
      spinPart,
    });
  });

  const updateVisuals = (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    pointOwners: Record<ControlPointId, TeamId | 'neutral'>,
    pointContested: Record<ControlPointId, boolean>,
    pointLocked: Record<ControlPointId, boolean>,
    pointStockRatios?: Record<ControlPointId, number>,
    pointStates?: Record<ControlPointId, string>,
  ) => {
    skyDome.position.copy(playerPos);
    const skyMat = skyDome.material as THREE.ShaderMaterial;
    if (skyMat.uniforms?.time) {
      skyMat.uniforms.time.value = elapsed;
    }

    for (const pt of controlPoints) {
      const locked = pointLocked[pt.id];
      pt.gyroGroup.rotation.y += dt * (locked ? 1.15 : 0.55);
      pt.gyroGroup.rotation.z = Math.sin(elapsed * 0.7 + pt.position.x * 0.02) * 0.25;

      const owner = pointOwners[pt.id];
      const contested = pointContested[pt.id];
      const stState = pointStates?.[pt.id];
      pt.animate(elapsed, contested, pointStockRatios?.[pt.id] ?? 0, stState);
      const targetColor =
        stState === 'damaged'
          ? new THREE.Color(0xef4444)
          : contested
            ? COLOR_CONTEST
            : owner === 'blue'
              ? COLOR_BLUE
              : owner === 'red'
                ? COLOR_RED
                : COLOR_NEUTRAL;

      pt.ringMat.color.lerp(targetColor, Math.min(1, dt * 6));
      pt.beaconMat.color.lerp(targetColor, Math.min(1, dt * 6));
      pt.coreMat.emissive.lerp(targetColor, Math.min(1, dt * 6));
      pt.coreMat.emissiveIntensity = locked ? 1.25 + Math.sin(elapsed * 5) * 0.25 : 0.85;
      pt.beaconMat.opacity = contested
        ? 0.24 + Math.sin(elapsed * 8) * 0.08
        : locked
          ? 0.3 + Math.sin(elapsed * 4) * 0.05
          : owner === 'neutral'
            ? 0.14
            : 0.22;
    }

    for (const s of destructibles) {
      if (!s.alive) continue;
      s.position.y = s.baseY + Math.sin(elapsed * 1.25 + s.bobPhase) * 1.15;
      s.group.position.copy(s.position);
      if (s.kind === 'sentry_turret') {
        // Hold the firing direction through recoil, then resume scanning.
        if (s.fireCooldown < 0.9) {
          s.spinPart.rotation.y += dt * 0.95;
          s.spinPart.rotation.x *= Math.exp(-dt * 4);
        }
      } else {
        s.spinPart.rotation.y += dt * 0.45;
      }
      // Tilt slightly when damaged below 50%
      const dmgRatio = 1 - s.hp / Math.max(1, s.maxHp);
      s.group.rotation.z = dmgRatio * 0.26 * Math.sin(s.bobPhase);
      if (s.hitFlash > 0) {
        s.hitFlash = Math.max(0, s.hitFlash - dt * 5);
        s.coreMat.emissive.setHex(s.hitFlash > 0.25 ? 0xffffff : s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = 0.9 + s.hitFlash * 2.4;
      } else {
        s.coreMat.emissive.setHex(s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = 1.18 + 0.27 * Math.sin(elapsed * (2.8 + dmgRatio * 6) + s.bobPhase);
      }
    }
  };

  return {
    group,
    blueBasePos,
    redBasePos,
    baseSafeRadius,
    controlPoints,
    destructibles,
    colliders,
    skyDome,
    starPoints,
    updateVisuals,
  };
}
