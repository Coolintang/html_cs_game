import * as THREE from 'three';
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
}

export interface StarlightArenaResult {
  group: THREE.Group;
  blueBasePos: THREE.Vector3;
  redBasePos: THREE.Vector3;
  baseSafeRadius: number;
  controlPoints: ControlPointSceneNode[];
  colliders: ArenaSphereCollider[];
  skyDome: THREE.Mesh;
  starPoints: THREE.Points;
  updateVisuals: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    pointOwners: Record<ControlPointId, TeamId | 'neutral'>,
    pointContested: Record<ControlPointId, boolean>,
  ) => void;
}

const COLOR_NEUTRAL = new THREE.Color(0x94a3b8);
const COLOR_BLUE = new THREE.Color(0x38bdf8);
const COLOR_RED = new THREE.Color(0xf43f5e);
const COLOR_CONTEST = new THREE.Color(0xfbbf24);

export function buildStarlightArena(textures: StarlightTexturePack): StarlightArenaResult {
  const group = new THREE.Group();
  const colliders: ArenaSphereCollider[] = [];

  // 1. Deep-Space Nebula Sky Dome (follows player so horizon stays infinite)
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(920, 32, 24),
    new THREE.MeshBasicMaterial({
      map: textures.nebulaSkyMap,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  group.add(skyDome);

  // 2. Crisp 3D Parallax Starfield Points
  const starCount = 1900;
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
    const rad = 420 + rand() * 380;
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
      size: 2.4,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      fog: false,
      sizeAttenuation: true,
    }),
  );
  group.add(starPoints);

  // 3. Distant Ringed Gas Giant + Blue-White Orbital Sun
  const planetGroup = new THREE.Group();
  planetGroup.position.set(-340, 145, -390);
  const gasGiant = new THREE.Mesh(
    new THREE.SphereGeometry(96, 32, 24),
    new THREE.MeshStandardMaterial({
      map: textures.gasGiantMap,
      roughness: 0.82,
      metalness: 0.05,
      fog: false,
    }),
  );
  planetGroup.add(gasGiant);

  const planetRing = new THREE.Mesh(
    new THREE.RingGeometry(122, 185, 64),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      fog: false,
    }),
  );
  planetRing.rotation.set(1.22, 0.35, 0.15);
  planetGroup.add(planetRing);
  group.add(planetGroup);

  // Orbital Blue-White Star Sun
  const sunCore = new THREE.Mesh(
    new THREE.SphereGeometry(28, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xfff8e7, fog: false }),
  );
  sunCore.position.set(320, 210, -280);
  group.add(sunCore);

  const sunCorona = new THREE.Mesh(
    new THREE.SphereGeometry(48, 24, 16),
    new THREE.MeshBasicMaterial({
      color: 0x93c5fd,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  sunCorona.position.copy(sunCore.position);
  group.add(sunCorona);

  // Shared Orbital Architecture Materials
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    map: textures.hullPanelMap,
    bumpMap: textures.hullBumpMap,
    bumpScale: 0.05,
    metalness: 0.72,
    roughness: 0.38,
  });
  const darkTrussMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.82,
    roughness: 0.45,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: textures.stationDeckMap,
    metalness: 0.45,
    roughness: 0.56,
  });

  // 4. Build Blue & Red Orbital Carrier Spawn Bases
  const blueBasePos = new THREE.Vector3(0, 8, 168);
  const redBasePos = new THREE.Vector3(0, 8, -168);
  const baseSafeRadius = 42;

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

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 42), beaconMat);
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
      new THREE.TorusGeometry(22, 0.35, 10, 48),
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

  // 5. Build 3 Strategic Orbital Resource Points (A, B, C)
  const pointConfigs: Array<{ id: ControlPointId; name: string; pos: THREE.Vector3; radius: number }> = [
    { id: 'A', name: 'A · 苍穹中继站', pos: new THREE.Vector3(-112, 22, 0), radius: 30 },
    { id: 'B', name: 'B · 星核反应塔', pos: new THREE.Vector3(0, 0, 0), radius: 34 },
    { id: 'C', name: 'C · 陨石采矿坞', pos: new THREE.Vector3(112, -18, 0), radius: 30 },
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
      color: 0xe2e8f0,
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

    // Energy Core Sphere in center
    const coreMesh = new THREE.Mesh(new THREE.OctahedronGeometry(4.2, 1), coreMat);
    coreMesh.position.y = 11.5;
    ptGroup.add(coreMesh);

    // Spinning Gyro Ring Assembly around Spire
    const gyroGroup = new THREE.Group();
    gyroGroup.position.y = 11.5;
    const gyroOuter = new THREE.Mesh(new THREE.TorusGeometry(8.2, 0.55, 8, 32), darkTrussMat);
    gyroGroup.add(gyroOuter);
    const gyroInner = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.28, 8, 28), ringMat);
    gyroInner.rotation.x = Math.PI / 2;
    gyroGroup.add(gyroInner);
    ptGroup.add(gyroGroup);

    // Capture Radius Boundary Ring
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, 0.42, 8, 64), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -3.5;
    ptGroup.add(ringMesh);

    // Vertical Holographic Beacon Beam (visible across entire orbital sector)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.1, 4.2, 160, 16, 1, true),
      beaconMat,
    );
    ptGroup.add(beam);

    // 4 Floating Armored Cover Bulkheads around the Resource Point
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const dist = cfg.radius * 0.62;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = (i % 2 === 0 ? 4.5 : -4.5);

      const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(12, 7.5, 3.2), steelMat);
      bulkhead.position.set(bx, by, bz);
      bulkhead.lookAt(cfg.pos.x, cfg.pos.y + by, cfg.pos.z);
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
    });
  }

  // 6. Instanced Orbital Asteroid Belt & Tactical Zero-G Cover Rocks
  const asteroidBaseGeo = new THREE.DodecahedronGeometry(1, 1);
  const posAttr = asteroidBaseGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const wobble = 0.82 + 0.32 * Math.sin(vx * 4.3 + vy * 3.1) * Math.cos(vz * 3.7);
    posAttr.setXYZ(i, vx * wobble, vy * wobble, vz * wobble);
  }
  asteroidBaseGeo.computeVertexNormals();

  const asteroidMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    map: textures.asteroidMap,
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

  for (let i = 0; i < 68; i++) {
    const x = (rand() * 2 - 1) * 195;
    const y = (rand() * 2 - 1) * 58;
    const z = (rand() * 2 - 1) * 155;
    const scale = 4.2 + rand() * 8.5;
    if (!isClearOfKeyZones(x, y, z, scale + 8)) continue;
    asteroidTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
      scale,
      tint: 0.72 + rand() * 0.38,
    });
    colliders.push({ x, y, z, radius: scale * 0.92 });
  }

  // Outer perimeter scenic asteroid ring (horizon depth framing)
  for (let i = 0; i < 85; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 245 + rand() * 140;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const y = (rand() * 2 - 1) * 95;
    const scale = 6 + rand() * 18;
    asteroidTransforms.push({
      pos: new THREE.Vector3(x, y, z),
      rot: new THREE.Euler(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI),
      scale,
      tint: 0.55 + rand() * 0.45,
    });
  }

  const asteroidInstanced = new THREE.InstancedMesh(
    asteroidBaseGeo,
    asteroidMat,
    asteroidTransforms.length,
  );
  asteroidInstanced.castShadow = true;
  asteroidInstanced.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  asteroidTransforms.forEach((a, idx) => {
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

  // 7. Orbital Energy Corridor Guide Rings between Bases and Point B
  const guideMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.2,
  });
  for (const gz of [-92, -48, 48, 92]) {
    const gate = new THREE.Mesh(new THREE.TorusGeometry(19, 0.22, 6, 36), guideMat);
    gate.position.set(0, 4, gz);
    group.add(gate);
  }

  const updateVisuals = (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    pointOwners: Record<ControlPointId, TeamId | 'neutral'>,
    pointContested: Record<ControlPointId, boolean>,
  ) => {
    skyDome.position.copy(playerPos);
    gasGiant.rotation.y += dt * 0.008;

    for (const pt of controlPoints) {
      pt.gyroGroup.rotation.y += dt * 0.55;
      pt.gyroGroup.rotation.z = Math.sin(elapsed * 0.7 + pt.position.x * 0.02) * 0.25;

      const owner = pointOwners[pt.id];
      const contested = pointContested[pt.id];
      const targetColor = contested
        ? COLOR_CONTEST
        : owner === 'blue'
          ? COLOR_BLUE
          : owner === 'red'
            ? COLOR_RED
            : COLOR_NEUTRAL;

      pt.ringMat.color.lerp(targetColor, Math.min(1, dt * 6));
      pt.beaconMat.color.lerp(targetColor, Math.min(1, dt * 6));
      pt.coreMat.emissive.lerp(targetColor, Math.min(1, dt * 6));
      pt.beaconMat.opacity = contested
        ? 0.24 + Math.sin(elapsed * 8) * 0.08
        : owner === 'neutral'
          ? 0.14
          : 0.22;
    }
  };

  return {
    group,
    blueBasePos,
    redBasePos,
    baseSafeRadius,
    controlPoints,
    colliders,
    skyDome,
    starPoints,
    updateVisuals,
  };
}
