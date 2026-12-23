import * as THREE from 'three';
import type { ArenaMaterials } from './materials';

export interface AabbCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface ArenaBuildResult {
  wallMeshes: THREE.Object3D[];
  colliders: AabbCollider[];
  spawnPoints: Array<{ pos: THREE.Vector3; yaw: number }>;
  dispose: () => void;
}

export function buildDustArena(scene: THREE.Scene, mats: ArenaMaterials): ArenaBuildResult {
  const wallMeshes: THREE.Object3D[] = [];
  const colliders: AabbCollider[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const arenaRoot = new THREE.Group();
  arenaRoot.name = 'DustArenaRoot';
  scene.add(arenaRoot);

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Extended desert landscape beyond playable courtyard so the arena never floats in a void
  const outerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(420, 420)), mats.desertOuter);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  outerGround.receiveShadow = true;
  arenaRoot.add(outerGround);

  // Playable courtyard floor (slightly raised by 0.04 to prevent Z-fighting)
  const innerGround = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(96, 96)), mats.sandGround);
  innerGround.rotation.x = -Math.PI / 2;
  innerGround.position.y = 0;
  innerGround.receiveShadow = true;
  arenaRoot.add(innerGround);
  wallMeshes.push(innerGround);

  // Bombsite A & B painted ground markings
  const siteAMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.5, 5.5)), mats.siteADecal);
  siteAMesh.rotation.x = -Math.PI / 2;
  siteAMesh.position.set(-28, 0.02, -24);
  arenaRoot.add(siteAMesh);

  const siteBMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.5, 5.5)), mats.siteBDecal);
  siteBMesh.rotation.x = -Math.PI / 2;
  siteBMesh.position.set(28, 0.02, 24);
  arenaRoot.add(siteBMesh);

  // Helper: sandstone wall with parapet cap (composite 3-part structure)
  const addMasonryWall = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    withCap = true
  ) => {
    const group = new THREE.Group();
    const main = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mats.sandstoneWall);
    main.position.set(x, y + h / 2, z);
    main.castShadow = true;
    main.receiveShadow = true;
    group.add(main);
    wallMeshes.push(main);

    if (withCap) {
      const cap = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.24, 0.28, d + 0.24)),
        mats.sandstoneTrim
      );
      cap.position.set(x, y + h + 0.14, z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);
      wallMeshes.push(cap);

      const plinth = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w + 0.18, 0.32, d + 0.18)),
        mats.sandstoneTrim
      );
      plinth.position.set(x, y + 0.16, z);
      plinth.receiveShadow = true;
      group.add(plinth);
    }

    arenaRoot.add(group);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h + (withCap ? 0.28 : 0),
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };

  // Helper: reinforced military crate (wood core + metal edge corner brackets)
  const addCrate = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const group = new THREE.Group();
    const core = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mats.crateWood);
    core.position.set(x, y + h / 2, z);
    core.castShadow = true;
    core.receiveShadow = true;
    group.add(core);
    wallMeshes.push(core);

    // Metal corner edge straps for PBR metal/wood roughness contrast
    const bandH = Math.min(0.14, h * 0.12);
    const topBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.04, bandH, d + 0.04)),
      mats.crateTrim
    );
    topBand.position.set(x, y + h - bandH / 2, z);
    topBand.castShadow = true;
    const botBand = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(w + 0.04, bandH, d + 0.04)),
      mats.crateTrim
    );
    botBand.position.set(x, y + bandH / 2, z);
    group.add(topBand, botBand);

    arenaRoot.add(group);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };

  // Helper: corrugated shipping container with structural corner posts
  const addContainer = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    variant: 'blue' | 'rust'
  ) => {
    const group = new THREE.Group();
    const mat = variant === 'blue' ? mats.containerBlue : mats.containerRust;
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), mat);
    body.position.set(x, y + h / 2, z);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);
    wallMeshes.push(body);

    // Heavy corner stanchions
    const postGeo = trackGeo(new THREE.BoxGeometry(0.24, h + 0.06, 0.24));
    const offsets = [
      [-w / 2, -d / 2],
      [w / 2, -d / 2],
      [-w / 2, d / 2],
      [w / 2, d / 2],
    ];
    for (const [ox, oz] of offsets) {
      const post = new THREE.Mesh(postGeo, mats.crateTrim);
      post.position.set(x + ox, y + h / 2, z + oz);
      post.castShadow = true;
      group.add(post);
    }

    arenaRoot.add(group);
    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: y,
      maxY: y + h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };

  // Helper: concrete tactical Jersey barrier
  const addBarrier = (x: number, z: number, len: number, rotY = 0) => {
    const w = rotY === 0 ? len : 0.9;
    const d = rotY === 0 ? 0.9 : len;
    const h = 1.25;
    const group = new THREE.Group();
    const base = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.45, d)), mats.concreteBarrier);
    base.position.set(x, 0.225, z);
    base.castShadow = true;
    base.receiveShadow = true;

    const upper = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(rotY === 0 ? len : 0.48, 0.8, rotY === 0 ? 0.48 : len)),
      mats.concreteBarrier
    );
    upper.position.set(x, 0.85, z);
    upper.castShadow = true;
    upper.receiveShadow = true;
    group.add(base, upper);
    wallMeshes.push(base, upper);
    arenaRoot.add(group);

    colliders.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minY: 0,
      maxY: h,
      minZ: z - d / 2,
      maxZ: z + d / 2,
    });
  };

  // Helper: Dust2 compound perimeter wall segments with corner watchtowers
  addMasonryWall(0, 0, -45, 92, 6.2, 2.2);
  addMasonryWall(0, 0, 45, 92, 6.2, 2.2);
  addMasonryWall(-45, 0, 0, 2.2, 6.2, 90);
  addMasonryWall(45, 0, 0, 2.2, 6.2, 90);

  // Corner architectural towers (visual silhouettes above perimeter)
  const towerPositions = [
    [-45, -45],
    [45, -45],
    [-45, 45],
    [45, 45],
  ];
  for (const [tx, tz] of towerPositions) {
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.5, 11.5, 6.5)), mats.sandstoneWall);
    tower.position.set(tx, 5.75, tz);
    tower.castShadow = true;
    tower.receiveShadow = true;
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.6, 7.2)), mats.sandstoneTrim);
    roof.position.set(tx, 11.8, tz);
    arenaRoot.add(tower, roof);
  }

  // Mid courtyard sandstone gateway arches (iconic Dust2 double-doors / mid frame)
  addMasonryWall(-15.5, 0, -12, 11, 5.2, 2.8);
  addMasonryWall(15.5, 0, -12, 11, 5.2, 2.8);
  addMasonryWall(-15.5, 0, 12, 11, 5.2, 2.8);
  addMasonryWall(15.5, 0, 12, 11, 5.2, 2.8);

  // Overhead lintel beams across Mid gates (visual depth, players walk cleanly beneath)
  const lintelN = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21, 1.4, 2.6)), mats.sandstoneWall);
  lintelN.position.set(0, 5.3, -12);
  lintelN.castShadow = true;
  lintelN.receiveShadow = true;
  const lintelS = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(21, 1.4, 2.6)), mats.sandstoneWall);
  lintelS.position.set(0, 5.3, 12);
  lintelS.castShadow = true;
  lintelS.receiveShadow = true;
  arenaRoot.add(lintelN, lintelS);
  wallMeshes.push(lintelN, lintelS);

  // Central climbable military crate stack (step-box -> main crate -> upper crate)
  addCrate(0, 0, 0, 4.6, 2.1, 4.6);
  addCrate(1.25, 2.1, 0.85, 1.9, 1.65, 1.9);
  addCrate(-2.95, 0, 1.4, 1.55, 1.05, 1.55); // Jump step

  // West & East lane corrugated shipping containers
  addContainer(-28, 0, 0, 3.6, 3.2, 9.6, 'blue');
  addContainer(28, 0, 0, 3.6, 3.2, 9.6, 'rust');

  // Site A (North-West) & Site B (South-East) cover clusters
  addCrate(-10, 0, -26, 3.0, 2.1, 3.0);
  addCrate(-12.2, 0, -24.5, 1.4, 1.05, 1.4);
  addMasonryWall(12, 0, -28, 6.2, 4.2, 2.4);

  addMasonryWall(-12, 0, 28, 6.2, 4.2, 2.4);
  addCrate(10, 0, 26, 3.0, 2.1, 3.0);
  addCrate(12.2, 0, 24.5, 1.4, 1.05, 1.4);

  addCrate(-30, 0, -24, 3.8, 2.1, 3.8);
  addCrate(-28.8, 2.1, -24.8, 1.6, 1.5, 1.6);
  addCrate(30, 0, 24, 3.8, 2.1, 3.8);
  addCrate(28.8, 2.1, 24.8, 1.6, 1.5, 1.6);

  // Tactical waist-high concrete barriers for head-glitch & peek fights
  addBarrier(-7.5, -5.5, 4.2, 0);
  addBarrier(7.5, 5.5, 4.2, 0);
  addBarrier(-22, 18, 4.5, Math.PI / 2);
  addBarrier(22, -18, 4.5, Math.PI / 2);

  // Distant desert sandstone mesas & ridges outside the compound for rich horizon silhouette
  const mesaGeo = trackGeo(new THREE.CylinderGeometry(10, 22, 18, 7));
  const mesaSpecs: Array<[number, number, number, number, number]> = [
    [-95, -90, 1.8, 1.5, 0.4],
    [105, -85, 2.1, 1.9, 1.1],
    [-110, 40, 1.6, 1.3, 2.2],
    [115, 70, 2.2, 1.7, 0.8],
    [10, -118, 2.6, 1.4, 1.7],
    [-25, 118, 2.4, 1.6, 0.2],
    [82, 110, 1.5, 1.2, 2.8],
    [-85, -18, 1.4, 1.1, 1.9],
  ];
  for (const [mx, mz, sx, sy, rot] of mesaSpecs) {
    const mesa = new THREE.Mesh(mesaGeo, mats.mesaRock);
    mesa.position.set(mx, (18 * sy) / 2 - 1.5, mz);
    mesa.scale.set(sx, sy, sx * 0.82);
    mesa.rotation.y = rot;
    arenaRoot.add(mesa);
  }

  const spawnPoints = [
    { pos: new THREE.Vector3(0, 0, 36), yaw: 0 },
    { pos: new THREE.Vector3(0, 0, -36), yaw: Math.PI },
    { pos: new THREE.Vector3(-33, 0, 30), yaw: -0.6 },
    { pos: new THREE.Vector3(33, 0, -30), yaw: Math.PI - 0.6 },
    { pos: new THREE.Vector3(-33, 0, -30), yaw: Math.PI + 0.6 },
    { pos: new THREE.Vector3(33, 0, 30), yaw: 0.6 },
  ];

  return {
    wallMeshes,
    colliders,
    spawnPoints,
    dispose: () => {
      scene.remove(arenaRoot);
      geometries.forEach((g) => g.dispose());
    },
  };
}
