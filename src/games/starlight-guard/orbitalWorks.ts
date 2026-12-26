import * as THREE from 'three';
import type { ControlPointSceneNode } from './starlightArena';

// All fixed construction is batched into two instanced draws per site.
export function buildWorks(group: THREE.Group, points: ControlPointSceneNode[], baseZ = 480, baseY = 18) {
  const panel = new THREE.BoxGeometry();
  const alloy = new THREE.MeshStandardMaterial({ metalness: 0.68, roughness: 0.39 });
  const light = new THREE.MeshBasicMaterial({ toneMapped: false });
  const hull = 0x687b93,
    ivory = 0xb9c9cf,
    basalt = 0x263249,
    amber = 0xfaa04b;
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
      const mesh = new THREE.InstancedMesh(panel, lit ? light : alloy, batch.length);
      mesh.position.copy(pos);
      mesh.rotation.y = yaw;
      batch.forEach((p, i) => {
        mesh.setMatrixAt(i, p.transform);
        mesh.setColorAt(i, new THREE.Color(p.color));
      });
      mesh.receiveShadow = !lit;
      group.add(mesh);
    }
    parts.length = 0;
  }
  for (const side of [1, -1]) {
    const strip = side === 1 ? 0x65e7ff : 0xff5f53;
    for (const s of [1, -1]) {
      // A recessed launch rail, anvils, armour ribs and inset service lights.
      beam(7 * s, -5.9, 5, 0.9, 0.38, 39, basalt);
      beam(7 * s, -5.68, 5, 0.09, 0.1, 39, strip, true);
      beam(11.8 * s, -3, 7, 1.8, 3.4, 41, hull);
      for (let i = 0; i < 12; i++) {
        const z = -12 + i * 3.6;
        beam(12.2 * s, 1, z, 1, 5, 2.95, i % 3 === 0 ? ivory : hull);
        beam(11.56 * s, 1, z, 0.36, 3.9, 2.04, basalt);
        beam(11.34 * s, 1.69, z, 0.12, 0.12, 1.65, strip, true);
        beam(11.34 * s, 0.2, z, 0.12, 0.07, 1.65, ivory, true);
        beam(11.54 * s, 2.82, z, 0.88, 0.32, 2.93, i % 4 === 0 ? amber : hull, false, -s * 0.3);
        beam(10.84 * s, -3, z, 0.28, 2.9, 0.65, basalt, false, 0, 0, 0.47);
        beam(8 * s, -5.83, z, 0.32, 0.34, 1.62, amber, true);
        beam(6 * s, -5.89, z, 0.16, 0.2, 2, ivory);
      }
      for (let i = 0; i < 4; i++) {
        const z = i * 10 - 11;
        beam(15 * s, 5, z, 3, 8.1, 3.7, hull, false, -s * 0.16);
        beam(15.7 * s, 10, z, 1.67, 4.1, 2.8, basalt);
        beam(15.7 * s, 12, z, 1.92, 0.23, 2.85, amber, true);
        beam(14.8 * s, 7, z, 0.6, 3, 4.1, ivory, false, -s * 0.16);
        beam(14.15 * s, 7, z, 0.12, 2.12, 2, strip, true);
      }
    }
    finish(new THREE.Vector3(0, baseY, baseZ * side), side === 1 ? 0 : Math.PI);
  }

  for (const point of points) {
    // Each outpost has a different skyline. Keep its centre and capture radius.
    const type = point.id;
    const color = type === 'A' ? 0x6cdeff : type === 'B' ? 0xffcf82 : 0xff8854;
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * i) / 6;
      const x = Math.sin(a),
        z = Math.cos(a);
      const r = type === 'B' ? 7.4 : 5.1;
      beam(r * x, -3, r * z, r * 0.49, 2.6, 2, ivory, false, 0, a);
      beam(r * x, -1.56, r * z, r * 0.42, 0.22, 2, color, true, 0, a);
      beam(4.45 * x, 1, 4.45 * z, 1.5, 14, 1.3, i % 3 ? hull : basalt, false, 0, a);
      beam(5 * x, 4.3, 5 * z, 0.24, 5, 0.36, color, true, 0, a);
      if (type === 'B' && i % 3 === 0) {
        beam(8.6 * x, 6, 8.6 * z, 1.4, 19, 2.1, basalt, false, 0, a);
        beam(8.6 * x, 14, 8.6 * z, 1.6, 3.3, 2.3, ivory, false, 0, a);
        beam(8.6 * x, 16, 8.6 * z, 0.8, 0.56, 1, color, true, 0, a);
      }
    }
    for (const s of [-1, 1]) {
      if (type === 'A') {
        beam(10 * s, -1, 0, 15, 0.6, 0.6, hull);
        for (let i = 0; i < 5; i++) {
          beam((7 + i * 2.7) * s, -1, 0, 2.47, 6, 0.33, 0x274887, false, 0, 0, 0.45);
          beam((7 + i * 2.7) * s, -1, 0.33, 2.47, 0.15, 0.27, ivory);
        }
      }
      if (type === 'C') {
        beam(6 * s, -3, 0, 3, 11, 3, hull);
        beam(9 * s, 3, 0, 8, 1.4, 1.7, amber, false, s * 0.28);
        for (let i = 0; i < 4; i++) beam(6 * s, -i * 2, 0, 3.1, 0.31, 3.1, amber, true);
      }
    }
    // Wrap each piece of cover in protective corner ribs and marker lights.
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5 + Math.PI * 0.25;
      const y = i % 2 === 0 ? 4.5 : -4.5;
      const x = point.captureRadius * 0.62 * Math.cos(a);
      const z = point.captureRadius * 0.62 * Math.sin(a);
      const angle = Math.atan2(-x, -z);
      const local = (
        u: number,
        v: number,
        d: number,
        w: number,
        h: number,
        l: number,
        tint: number,
        lit = false,
      ) =>
        beam(
          x + u * Math.cos(angle) + d * Math.sin(angle),
          y + v,
          z - u * Math.sin(angle) + d * Math.cos(angle),
          w,
          h,
          l,
          tint,
          lit,
          0,
          angle,
        );
      for (const side of [-1, 1]) {
        local(side * 5.3, 0, 0, 1.14, 7.8, 3.7, basalt);
        local(side * 5.3, 2.6, 0, 1.22, 0.35, 3.8, color, true);
        local(side * 3.8, 0, 0, 0.17, 7.56, 3.38, ivory);
        local(0, 0.4, side * 1.64, 6, 2.4, 0.18, basalt);
        for (const v of [-0.14, 0.4, 0.94])
          local(0, v, side * 1.77, 5, 0.09, 0.12, v === 0.94 ? color : hull, v === 0.94);
      }
    }
    finish(point.position);
  }
  // Ring habitat beyond the combat volume. Lit windows break up its silhouette.
  for (let i = 0; i < 290; i++) {
    const a = (i * 2 * Math.PI) / 290;
    const x = Math.cos(a),
      y = Math.sin(a);
    const radial = (r: number, h: number, w: number, z: number, depth: number, c: number, lit = false) =>
      beam(r * x, r * y, z, h, w, depth, c, lit, a);
    radial(359, 7, 7.9, 0, 12, basalt);
    radial(365, 2, 7.9, 0, 9, hull);
    radial(363, 0.62, 7, 5, 0.5, 0x82d5ff, true);
    radial(355, 0.55, 5, 6, 0.7, i % 4 ? ivory : amber, true);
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
  finish(new THREE.Vector3(880, -410, -1040), -0.28);
}
