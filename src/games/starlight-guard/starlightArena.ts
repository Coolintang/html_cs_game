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
}

export interface DestructibleStructureNode {
  id: string;
  name: string;
  kind: 'relay_pod' | 'sentry_turret' | 'supply_buoy';
  group: THREE.Group;
  position: THREE.Vector3;
  baseY: number;
  bobPhase: number;
  radius: number;
  maxHp: number;
  hp: number;
  alive: boolean;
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

  // Local, faint grains give the pilot velocity cues against the fixed stars.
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
    const rad = 24 + rand() * 280;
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
    const coreMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(2.8, 2), coreMat);
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: textures.flare,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    halo.material.color = coreMat.emissive;
    halo.position.y = 11.5;
    halo.scale.set(27, 27, 1);
    ptGroup.add(halo);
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
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, 0.16, 8, 64), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -3.5;
    ptGroup.add(ringMesh);

    // Vertical Holographic Beacon Beam (visible across entire orbital sector)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.58, 75, 8, 1, true), beaconMat);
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
    });
  }

  buildWorks(group, controlPoints);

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

  const coverCount = asteroidTransforms.length;
  // Outer perimeter scenic asteroid ring (horizon depth framing)
  for (let i = 0; i < 85; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = 375 + rand() * 190;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const y = (rand() * 2 - 1) * 95;
    const scale = 1 + Math.pow(rand(), 3) * 13;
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

  // 7. Destructible Small Floating Orbital Structures (16 pods/turrets/buoys across lanes)
  const destructibles: DestructibleStructureNode[] = [];
  const structSpecs: Array<{
    kind: DestructibleStructureNode['kind'];
    name: string;
    x: number;
    y: number;
    z: number;
  }> = [
    // Mid-lane & B approaches
    { kind: 'sentry_turret', name: '红方浮空哨戒塔', x: -24, y: 12, z: -42 },
    { kind: 'sentry_turret', name: '红方浮空哨戒塔', x: 26, y: -8, z: -44 },
    { kind: 'supply_buoy', name: '浮空能源补给坞', x: -22, y: -6, z: 46 },
    { kind: 'supply_buoy', name: '浮空能源补给坞', x: 24, y: 14, z: 48 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: -48, y: 16, z: -8 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: 48, y: -12, z: 10 },
    // Around Point A (West High)
    { kind: 'sentry_turret', name: '红方浮空哨戒塔', x: -94, y: 32, z: -38 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: -136, y: 18, z: 34 },
    { kind: 'supply_buoy', name: '浮空能源补给坞', x: -78, y: 18, z: 54 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: -84, y: 34, z: -76 },
    // Around Point C (East Low)
    { kind: 'sentry_turret', name: '红方浮空哨戒塔', x: 96, y: -10, z: -40 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: 138, y: -24, z: 32 },
    { kind: 'supply_buoy', name: '浮空能源补给坞', x: 76, y: -14, z: 58 },
    { kind: 'relay_pod', name: '浮空轨道中继舱', x: 86, y: -22, z: -78 },
    // Forward orbital outposts
    { kind: 'sentry_turret', name: '红方浮空哨戒塔', x: 0, y: 26, z: -78 },
    { kind: 'supply_buoy', name: '浮空能源补给坞', x: 0, y: -20, z: 82 },
  ];

  const structBodyGeo = new THREE.CylinderGeometry(2.6, 3.1, 6.2, 8);
  const structCapGeo = new THREE.ConeGeometry(2.8, 2.2, 8);
  const structWingGeo = new THREE.BoxGeometry(8.8, 0.35, 2.2);
  const structRingGeo = new THREE.TorusGeometry(4.2, 0.34, 8, 20);
  const structPodGeo = new THREE.BoxGeometry(1.7, 3.6, 1.7);
  const structBarrelGeo = new THREE.CylinderGeometry(0.24, 0.28, 3.6, 8);
  structBarrelGeo.rotateX(Math.PI / 2);

  structSpecs.forEach((cfg, idx) => {
    const sg = new THREE.Group();
    sg.position.set(cfg.x, cfg.y, cfg.z);

    const emissiveHex =
      cfg.kind === 'sentry_turret' ? 0xf43f5e : cfg.kind === 'supply_buoy' ? 0x38bdf8 : 0xf59e0b;
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: emissiveHex,
      emissiveIntensity: 0.9,
      metalness: 0.45,
      roughness: 0.25,
    });

    const coreBody = new THREE.Mesh(structBodyGeo, steelMat);
    coreBody.castShadow = true;
    coreBody.receiveShadow = true;
    sg.add(coreBody);

    const capTop = new THREE.Mesh(structCapGeo, darkTrussMat);
    capTop.position.y = 4.2;
    sg.add(capTop);

    const capBot = new THREE.Mesh(structCapGeo, darkTrussMat);
    capBot.rotation.x = Math.PI;
    capBot.position.y = -4.2;
    sg.add(capBot);

    const spinPart = new THREE.Group();
    sg.add(spinPart);

    if (cfg.kind === 'sentry_turret') {
      const ring = new THREE.Mesh(structRingGeo, darkTrussMat);
      ring.rotation.x = Math.PI / 2;
      spinPart.add(ring);
      const eye = new THREE.Mesh(new THREE.OctahedronGeometry(1.6, 0), coreMat);
      eye.position.y = 1.4;
      spinPart.add(eye);
      const bL = new THREE.Mesh(structBarrelGeo, darkTrussMat);
      bL.position.set(-1.3, 0.4, 2.2);
      spinPart.add(bL);
      const bR = new THREE.Mesh(structBarrelGeo, darkTrussMat);
      bR.position.set(1.3, 0.4, 2.2);
      spinPart.add(bR);
    } else if (cfg.kind === 'supply_buoy') {
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 4.4, 8), coreMat);
      sg.add(cell);
      for (let p = 0; p < 3; p++) {
        const a = (p * Math.PI * 2) / 3;
        const pod = new THREE.Mesh(structPodGeo, steelMat);
        pod.position.set(Math.cos(a) * 3.4, 0, Math.sin(a) * 3.4);
        pod.rotation.y = -a;
        spinPart.add(pod);
      }
    } else {
      // relay_pod with wide orbital solar wings
      const wing1 = new THREE.Mesh(structWingGeo, darkTrussMat);
      wing1.position.y = 0.8;
      spinPart.add(wing1);
      const wing2 = new THREE.Mesh(structWingGeo, steelMat);
      wing2.position.y = -0.8;
      wing2.rotation.y = Math.PI / 2;
      spinPart.add(wing2);
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(1.4, 0), coreMat);
      beacon.position.y = 5.4;
      sg.add(beacon);
    }

    group.add(sg);
    destructibles.push({
      id: `struct-${idx}`,
      name: cfg.name,
      kind: cfg.kind,
      group: sg,
      position: new THREE.Vector3(cfg.x, cfg.y, cfg.z),
      baseY: cfg.y,
      bobPhase: idx * 0.9,
      radius: 4.8,
      maxHp: cfg.kind === 'sentry_turret' ? 210 : 165,
      hp: cfg.kind === 'sentry_turret' ? 210 : 165,
      alive: true,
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
  ) => {
    skyDome.position.copy(playerPos);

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
      pt.beaconMat.opacity = contested ? 0.24 + Math.sin(elapsed * 8) * 0.08 : owner === 'neutral' ? 0.14 : 0.22;
    }

    for (const s of destructibles) {
      if (!s.alive) continue;
      s.position.y = s.baseY + Math.sin(elapsed * 1.25 + s.bobPhase) * 1.15;
      s.group.position.copy(s.position);
      s.spinPart.rotation.y += dt * (s.kind === 'sentry_turret' ? 0.95 : 0.45);
      // Tilt slightly when damaged below 50%
      const dmgRatio = 1 - s.hp / Math.max(1, s.maxHp);
      s.group.rotation.z = dmgRatio * 0.26 * Math.sin(s.bobPhase);
      if (s.hitFlash > 0) {
        s.hitFlash = Math.max(0, s.hitFlash - dt * 5);
        s.coreMat.emissive.setHex(s.hitFlash > 0.25 ? 0xffffff : s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = 0.9 + s.hitFlash * 2.4;
      } else {
        s.coreMat.emissive.setHex(s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = 0.9;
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
