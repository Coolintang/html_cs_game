import { installationFactory, resourceCore } from './resourceWorks';
import { buildWorks } from './orbitalWorks';
import { buildCarrierCitadel, buildStationArchitecture } from './orbitalArchitecture';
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
  muzzleIndex: number;
  recoil: number;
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
const COLOR_DAMAGED = new THREE.Color(0xef4444);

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

  // 4. Build Blue & Red Orbital Carrier Spawn Bases (sculpted futuristic citadels & shuttle drydocks)
  const blueBasePos = new THREE.Vector3(0, 18, 480);
  const redBasePos = new THREE.Vector3(0, 18, -480);
  const baseSafeRadius = 54;

  const buildCarrierBase = (pos: THREE.Vector3, team: TeamId) => {
    const carrier = buildCarrierCitadel(team, textures);
    carrier.position.copy(pos);
    // Face center (0,0,0)
    carrier.rotation.y = team === 'blue' ? 0 : Math.PI;

    // Preserve exact world-space colliders for twin launch pontoons
    for (const sx of [-18, 18]) {
      const worldX = pos.x + (team === 'blue' ? sx : -sx);
      const worldZ = pos.z + (team === 'blue' ? 12 : -12);
      colliders.push({ x: worldX, y: pos.y - 2, z: worldZ, radius: 10.5 });
    }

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

    // Distinct sci-fi station architecture (A: vertical refinery spire, B: horizontal through-port, C: 3-arm asteroid claw)
    // Includes 4 sculpted chamfered cover bastions matching the exact existing collision footprint!
    const { animate: archAnimate } = buildStationArchitecture(ptGroup, cfg.id, cfg.radius, coreMat);
    colliders.push({ x: cfg.pos.x, y: cfg.pos.y, z: cfg.pos.z, radius: 5.5 });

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
      archAnimate(time, contested, stockRatio, stationState);
    };

    // Capture Radius Boundary Ring
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(cfg.radius, 0.16, 8, 64), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    ringMesh.position.y = -3.5;
    ptGroup.add(ringMesh);

    // Vertical Holographic Beacon Beam (kept restrained so sculpted station skylines remain crisp!)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.85, 132, 8, 1, true), beaconMat);
    ptGroup.add(beam);

    // Preserve exact 4 Armored Cover Bulkhead colliders around each station
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const dist = cfg.radius * 0.62;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const by = i % 2 === 0 ? 4.5 : -4.5;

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
      muzzleIndex: idx % 4,
      recoil: 0,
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
          ? COLOR_DAMAGED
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
        ? 0.2 + Math.sin(elapsed * 8) * 0.06
        : locked
          ? 0.24 + Math.sin(elapsed * 4) * 0.04
          : owner === 'neutral'
            ? 0.1
            : 0.17;
    }

    for (const s of destructibles) {
      if (!s.alive) continue;
      s.position.y = s.baseY + Math.sin(elapsed * 1.25 + s.bobPhase) * 1.15;
      s.group.position.copy(s.position);
      if (s.kind === 'sentry_turret') {
        // Decay firing recoil smoothly along local barrel axis
        if (s.recoil > 0) {
          s.recoil = Math.max(0, s.recoil - dt * 5.2);
          s.spinPart.position.set(0, 0, 0);
          if (s.recoil > 0.001) {
            s.spinPart.translateZ(-s.recoil * 0.32);
          }
        } else if (s.spinPart.position.lengthSq() > 0) {
          s.spinPart.position.set(0, 0, 0);
        }
        // Hold the firing direction through recoil, then resume scanning.
        if (s.fireCooldown < 0.9) {
          s.spinPart.rotation.y += dt * 0.95;
          s.spinPart.rotation.x *= Math.exp(-dt * 4);
        }
      } else {
        s.spinPart.rotation.y += dt * 0.45;
      }
      // Tilt and trigger distress flicker when damaged below 50% HP
      const dmgRatio = 1 - s.hp / Math.max(1, s.maxHp);
      s.group.rotation.z = dmgRatio * 0.28 * (Math.sin(s.bobPhase) || 1);
      if (s.hitFlash > 0) {
        s.hitFlash = Math.max(0, s.hitFlash - dt * 5);
        s.coreMat.emissive.setHex(s.hitFlash > 0.25 ? 0xffffff : s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = 0.9 + s.hitFlash * 2.4;
      } else if (dmgRatio > 0.5) {
        const distressPulse = Math.sin(elapsed * 14 + s.bobPhase) > 0.25;
        s.coreMat.emissive.setHex(distressPulse ? 0xff4d2e : s.baseEmissiveHex);
        s.coreMat.emissiveIntensity = distressPulse ? 1.85 : 0.65;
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
