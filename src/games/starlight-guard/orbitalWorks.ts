import * as THREE from 'three';
import type { ControlPointSceneNode } from './starlightArena';

// Builds the distant horizon orbital ring habitat (2 instanced draw calls) for deep-space
// parallax and directional framing without competing in brightness with the combat stations.
// Carrier citadels and distinct station architectures A/B/C are now built by orbitalArchitecture.ts.
export function buildWorks(group: THREE.Group, _points: ControlPointSceneNode[], _baseZ = 480, _baseY = 18) {
  const panel = new THREE.BoxGeometry();
  const alloy = new THREE.MeshStandardMaterial({ metalness: 0.68, roughness: 0.42 });
  const light = new THREE.MeshBasicMaterial({ toneMapped: false });
  const hull = 0x5c7088,
    ivory = 0xa9bac4,
    basalt = 0x222d42,
    amber = 0xe89748;
  const matrix = new THREE.Object3D();
  const parts: { transform: THREE.Matrix4; color: number; lit: boolean }[] = [];

  function beam(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    color: number,
    lit = false,
    rz = 0,
    ry = 0,
    rx = 0,
  ) {
    matrix.position.set(x, y, z);
    matrix.scale.set(w, h, l);
    matrix.rotation.set(rx, ry, rz, 'YZX');
    matrix.updateMatrix();
    parts.push({ transform: matrix.matrix.clone(), color, lit });
  }

  function finish(pos: THREE.Vector3, yaw = 0) {
    for (const lit of [false, true]) {
      const batch = parts.filter((p) => p.lit === lit);
      if (!batch.length) continue;
      const mesh = new THREE.InstancedMesh(panel, lit ? light : alloy, batch.length);
      mesh.position.copy(pos);
      mesh.rotation.y = yaw;
      batch.forEach((p, i) => {
        mesh.setMatrixAt(i, p.transform);
        mesh.setColorAt(i, new THREE.Color(p.color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.receiveShadow = !lit;
      group.add(mesh);
    }
    parts.length = 0;
  }

  // Distant Orbital Ring Habitat beyond the combat volume (quiet horizon landmark & parallax cue)
  for (let i = 0; i < 290; i++) {
    const a = (i * 2 * Math.PI) / 290;
    const x = Math.cos(a),
      y = Math.sin(a);
    const radial = (r: number, h: number, w: number, z: number, depth: number, c: number, lit = false) =>
      beam(r * x, r * y, z, h, w, depth, c, lit, a);
    radial(359, 7, 7.9, 0, 12, basalt);
    radial(365, 2, 7.9, 0, 9, hull);
    radial(363, 0.52, 7, 5, 0.5, 0x6ec3eb, true);
    radial(355, 0.45, 5, 6, 0.7, i % 4 ? ivory : amber, true);
    if (i % 5 === 0) {
      radial(361, 14, 4, 0, 16, ivory);
      radial(346, 14, 2.3, 0, 4, hull);
      radial(338, 2, 6, 0, 7, basalt);
    }
    if (i % 20 === 0) {
      radial(366, 38, 11, 0, 13, basalt);
      radial(382, 4, 12, 0, 14, amber);
      radial(391, 0.9, 1, 0, 1, amber, true);
    }
  }
  finish(new THREE.Vector3(1480, -410, -1720), -0.28);
}
