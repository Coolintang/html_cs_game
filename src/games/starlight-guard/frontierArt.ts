import * as THREE from 'three';
import { BEACONS, DOCKS, SITES } from '../../shared/starlight/frontier';
import type { StarlightSimSnapshot, StarlightTeam, Vec3Net } from '../../shared/starlightProtocol';

const teal = 0x65eeff,
  coral = 0xff5865,
  gold = 0xffbd58;
const signal = (team: StarlightTeam) => (team === 'blue' ? teal : coral);
const dark = 0x182438,
  steel = 0x4d6380,
  white = 0xc1d7de;
const tau = Math.PI * 2;

// Chamfered armour, heat sinks, windows and runway strips share two draws per port.
function buildDocks(group: THREE.Group) {
  const shape = new THREE.Shape();
  const points = [
    [-0.5, -0.26],
    [-0.36, -0.5],
    [0.36, -0.5],
    [0.5, -0.26],
    [0.5, 0.26],
    [0.36, 0.5],
    [-0.36, 0.5],
    [-0.5, 0.26],
  ];
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const panel = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
  const alloy = new THREE.MeshStandardMaterial({ roughness: 0.64, metalness: 0.34 });
  const light = new THREE.MeshBasicMaterial({ toneMapped: false });
  const obj = new THREE.Object3D();
  for (const team of ['blue', 'red'] as const) {
    const sign = team === 'blue' ? 1 : -1;
    const color = signal(team);
    const parts: { mat: THREE.Matrix4; color: number; lit: boolean }[] = [];
    const plate = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      tint: number,
      lit = false,
      roll = 0,
    ) => {
      obj.position.set(x, y, z);
      obj.rotation.set(0, 0, roll);
      obj.scale.set(w, h, d);
      obj.updateMatrix();
      parts.push({ mat: obj.matrix.clone(), color: tint, lit });
    };
    for (const bay of DOCKS.filter((b) => b.team === team)) {
      const {
        position: { x, y, z },
        width: w,
        height: h,
        depth: d,
      } = bay;
      const face = z - (sign * d) / 2;
      const tower = h > w;
      if (y > 90) {
        // Interrupted power rails and hangar vents follow the keystone, then slope down the flanks.
        const roll = x === 0 ? 0 : -Math.sign(x) * (Math.abs(x) > 70 ? 0.48 : 0.18);
        plate(x, y, z, w, h, d * 0.89, dark);
        for (const side of [-1, 1]) {
          plate(x, y + side * h * 0.29, z, w, h * 0.33, d, side === 1 ? white : steel);
          plate(x, y + side * h * 0.16, face, w * 0.84, 0.8, 0.7, color, true);
        }
        for (let k = -4; k <= 4; k++) {
          plate(x + k * w * 0.1, y, face - sign * 0.32, w * 0.055, h * 0.24, 1, k === 0 ? gold : steel, k === 0, roll);
        }
        if (x === 0) {
          plate(0, y, face - sign * 0.7, 12, 12, 1.8, steel, false, Math.PI / 4);
          plate(0, y, face - sign * 1.65, 8, 8, 0.3, color, true, Math.PI / 4);
          plate(0, y, face - sign * 1.9, 5, 5, 0.35, dark, false, Math.PI / 4);
        }
        continue;
      }
      if (w > 90 && d > 85) {
        // Recessed launch channels, alignment chevrons, blast shutters and outriggers.
        plate(x, y, z, w, h, d, dark);
        for (const side of [-1, 1]) {
          plate(x + side * w * 0.39, y, z, w * 0.21, h * 1.01, d, steel);
          plate(x + side * w * 0.38, y + h * 0.48, z, w * 0.18, 1, d * 0.82, team === 'blue' ? white : 0xbd6652);
          for (let i = 0; i < 9; i++) {
            const lineZ = z + (i - 4) * d * 0.094;
            plate(x + side * w * 0.25, y + h * 0.51, lineZ, w * 0.026, 0.28, d * 0.072, color, true);
            plate(
              x + side * w * 0.08,
              y + h * 0.51,
              lineZ,
              w * 0.132,
              0.23,
              d * 0.028,
              i % 3 === 0 ? gold : steel,
              i % 3 === 0,
              0,
            );
            plate(x + side * w * 0.46, y, lineZ, w * 0.08, h * 0.81, 6, i % 3 === 0 ? white : steel);
          }
          for (let i = 0; i < 4; i++) {
            const x0 = x + side * (6 + i * 8);
            plate(x0, y, face, 6, 8, 0.7, steel);
            plate(x0, y, face - sign * 0.6, 5, 5, 0.7, dark);
            plate(x0, y + 2, face - sign * 1.1, 5, 0.9, 0.5, gold, true);
          }
        }
        continue;
      }
      plate(x, y, z, w, h, d * 0.9, dark);
      plate(x, y, face + sign * d * 0.07, w * 0.94, h * 0.94, d * 0.14, team === 'blue' ? steel : 0x764451);
      plate(x, y, face, w * 0.75, h * 0.74, 0.24, dark);
      for (const side of [-1, 1]) {
        plate(x + side * w * 0.36, y, z, w * 0.19, h * 0.7, d * 0.98, team === 'blue' ? white : 0xb47561);
        plate(x + side * w * 0.3, y, face - sign * 0.24, w * 0.037, h * 0.56, 0.34, color, true);
        plate(x, y + side * h * 0.36, face - sign * 0.2, w * 0.53, h * 0.045, 0.45, white);
        if (tower) {
          plate(x + side * w * 0.41, y, face - sign * 0.12, w * 0.06, h * 0.46, 0.36, white);
        } else {
          plate(x + side * w * 0.22, y + h * 0.48, z, w * 0.035, 0.6, d * 0.86, color, true);
          for (let i = 0; i < 10; i++)
            plate(x + side * w * 0.27, y + h * 0.49, z + (i - 4.5) * d * 0.085, w * 0.025, 0.58, d * 0.028, gold, true);
        }
      }
      if (tower && h > 45) {
        for (const side of [-1, 1]) {
          plate(x + w * 0.13 * side, y, face - sign * 0.32, 0.9, h * 0.53, 0.44, color, true);
          for (let i = -3; i <= 3; i++) {
            plate(x + side * w * 0.37, y + i * h * 0.115, face, w * 0.18, h * 0.085, d * 0.19, steel);
          }
        }
        plate(x, y + h * 0.25, face - sign * 0.42, w * 0.47, h * 0.068, 1.4, white);
        plate(x, y + h * 0.22, face - sign * 1.18, w * 0.42, h * 0.021, 0.5, gold, true);
        continue;
      }
      for (let i = 0; i < 7; i++) {
        const offset = (i - 3) * 0.078;
        plate(
          x + w * (tower ? 0 : offset),
          y + h * (tower ? offset : 0),
          face - sign * 0.21,
          w * (tower ? 0.39 : 0.061),
          h * (tower ? 0.05 : 0.43),
          0.4,
          i % 3 === 0 ? steel : 0x303b53,
        );
        for (const side of [-1, 1]) {
          plate(
            x + w * (tower ? side * 0.09 : offset),
            y + h * (tower ? offset : side * 0.14),
            face - sign * 0.46,
            w * (tower ? 0.115 : 0.034),
            h * (tower ? 0.012 : 0.062),
            0.17,
            i % 3 === 0 ? gold : color,
            true,
          );
        }
      }
    }
    // Non-solid induction halo floats just in front of the launch arch.
    const arch = DOCKS.find((b) => b.team === team && b.position.y > 120 && b.position.x === 0)!;
    for (let i = 0; i < 96; i++) {
      const a = (tau * i) / 96;
      if (Math.sin(a) < -0.35 || i % 12 === 0) continue;
      for (const r of [86, 91, 93])
        plate(
          Math.cos(a) * r,
          18 + Math.sin(a) * r,
          arch.position.z - sign * 14,
          i % 4 === 0 ? 3 : 1.2,
          5.3,
          0.16,
          i % 4 === 0 ? gold : color,
          true,
          a,
        );
    }
    for (const b of SITES.filter((s) => s.team === team)) {
      const { x, y, z } = b.position;
      plate(x, y - 2, z, 18, 12, 15, steel);
      plate(x, y - 6, z, 14, 9, 11, dark);
      for (let i = 0; i < 8; i++) {
        const a = (tau * i) / 8;
        plate(x + Math.cos(a) * 9, y - 2, z + Math.sin(a) * 9, 3, 8, 3, white);
        plate(x + Math.cos(a) * 9, y - 4, z + Math.sin(a) * 9, 3.1, 1, 3.1, color, true);
      }
    }
    for (const { x, y, z } of BEACONS.filter((p) => p.z * sign > 0)) {
      plate(x, y, z, 3.8, 15, 3.8, white);
      for (const side of [-1, 1]) {
        plate(x + side * 5, y, z, 6, 1, 5, steel);
        plate(x + side * 5, y + 0.5, z, 5, 0.3, 4.5, 0x203768);
        plate(x, y + 6 * side, z, 4, 1.1, 4, color, true);
      }
      for (let j = 0; j < 12; j++) {
        const a = (j * tau) / 12;
        plate(x + 7 * Math.cos(a), y + 7 * Math.sin(a), z, 1, 3.15, 0.65, j % 3 === 0 ? gold : color, true, a);
      }
    }
    for (const lit of [false, true]) {
      const batch = parts.filter((p) => p.lit === lit);
      const mesh = new THREE.InstancedMesh(panel, lit ? light : alloy, batch.length);
      batch.forEach((p, i) => {
        mesh.setMatrixAt(i, p.mat);
        mesh.setColorAt(i, new THREE.Color(p.color));
      });
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
}

const vec = new THREE.Vector3();
const axis = new THREE.Vector3(0, 0, 1);
function glow(color: number, opacity = 1) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
}
function createBattery(site: (typeof SITES)[number]) {
  const turret = new THREE.Group();
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.23, 1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.5),
    glow(0xff7940),
  );
  const lamp = glow(signal(site.team));
  const casing = new THREE.MeshStandardMaterial({ color: 0x7389a6, metalness: 0.42 });
  turret.position.copy(site.position);
  turret.position.y += 3;
  turret.add(new THREE.Mesh(new THREE.DodecahedronGeometry(5.8), casing), beam);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(2.8, 3, 12), casing);
    rail.position.set(side * 3.5, 0, 4);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 12.6), lamp);
    edge.position.set(side * 3.5, 1.4, 4);
    turret.add(rail, edge);
  }
  turret.add(new THREE.Mesh(new THREE.TorusGeometry(7, 0.55, 5, 24), lamp));
  return { turret, beam, lamp, casing, site };
}

function portal(team: StarlightTeam) {
  const body = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6 + i * 1.25, i === 4 ? 0.38 : 0.16, 5, 56, 5.3),
      glow(i % 2 === 0 ? signal(team) : 0x9463ff, 0.84),
    );
    ring.position.z = i - 2;
    body.add(ring);
  }
  body.add(new THREE.Mesh(new THREE.CircleGeometry(11, 48), glow(0x875bff, 0.22)));
  body.visible = false;
  return body;
}

// One expanding shock front and a fan of hot splinters per confirmed hit.
// Reuse geometry even during simultaneous AI volleys.
function impact() {
  const group = new THREE.Group();
  const material = glow(gold);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 36), material);
  const sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), material, 18);
  const obj = new THREE.Object3D();
  for (let i = 0; i < 18; i++) {
    const a = i * 2.4;
    obj.position.set(Math.cos(a), Math.sin(a), ((i % 7) - 3) * 0.24).multiplyScalar(0.58 + (i % 5) * 0.23);
    obj.scale.set(0.17 + 0.05 * (i % 4), 0.022, 0.026);
    obj.rotation.z = a;
    obj.updateMatrix();
    sparks.setMatrixAt(i, obj.matrix);
  }
  group.add(ring, sparks);
  group.visible = false;
  return { group, material, age: 0, size: 1 };
}

export class FrontierArt {
  root = new THREE.Group();
  private towers = SITES.map(createBattery);
  private gates = { blue: portal('blue'), red: portal('red') };
  private cargo = Array.from({ length: 10 }, () => new THREE.Mesh(new THREE.OctahedronGeometry(1.45), glow(gold)));
  private hits = Array.from({ length: 16 }, impact);
  private index = 0;
  constructor() {
    buildDocks(this.root);
    this.root.add(
      ...this.towers.map((b) => b.turret),
      ...Object.values(this.gates),
      ...this.cargo,
      ...this.hits.map((h) => h.group),
    );
    for (const item of this.cargo) item.visible = false;
    for (const b of this.towers) b.beam.visible = false;
  }

  strike(pos: Vec3Net, color: number, size: number) {
    const h = this.hits[this.index++ % this.hits.length];
    h.age = 0;
    h.size = size;
    h.group.position.copy(pos);
    h.material.color.setHex(color);
    h.group.visible = true;
  }

  update(dt: number, time: number, snap: StarlightSimSnapshot | null, camera: THREE.Camera) {
    for (const h of this.hits) {
      if (!h.group.visible) continue;
      h.age += dt / (h.size > 10 ? 0.64 : 0.32);
      if (h.age >= 1) {
        h.group.visible = false;
        continue;
      }
      h.group.quaternion.copy(camera.quaternion);
      h.group.scale.setScalar((1 - (1 - h.age) ** 3) * h.size);
      h.material.opacity = (1 - h.age) ** 1.4;
    }
    for (const { site, turret, beam, lamp, casing } of this.towers) {
      const state = snap?.batteries.find((b) => b.id === site.id);
      const target =
        state?.lockId &&
        (snap?.players.find((p) => p.id === state.lockId) ?? snap?.aiUnits.find((p) => p.id === state.lockId));
      beam.visible = !!target;
      lamp.visible = state?.hp !== 0;
      casing.color.setHex(state?.hp === 0 ? 0x212531 : 0x7389a6);
      if (target && snap && state) {
        vec.copy(target.position).sub(turret.position);
        beam.scale.z = vec.length();
        turret.quaternion.setFromUnitVectors(axis, vec.normalize());
        beam.material.opacity = 0.15 + 0.8 * Math.max(0, 1 - (state.fireAt - snap.matchTime));
        lamp.color.setHex(0xffab45);
      } else {
        lamp.color.setHex(signal(site.team));
        turret.rotation.set(
          state?.hp === 0 ? 0.6 : 0,
          (site.team === 'blue' ? Math.PI : 0) + Math.sin(time * 0.42) * 0.65,
          0,
        );
      }
    }
    let count = 0;
    for (const gate of Object.values(this.gates)) gate.visible = false;
    for (const p of snap?.players ?? []) {
      if (p.gate) {
        const gate = this.gates[p.team];
        gate.visible = true;
        gate.position.copy(p.gate.position);
        gate.quaternion.copy(camera.quaternion);
        gate.children.forEach((r, i) => (r.rotation.z = i * 1.7 + time * (i % 2 === 0 ? 1 : -1) * (1.2 + i * 0.29)));
      }
      if (p.cargo && count < this.cargo.length) {
        const mesh = this.cargo[count++];
        mesh.visible = true;
        mesh.position.copy(p.position);
        mesh.position.y += 5.8 + Math.sin(time * 3) * 0.35;
        mesh.rotation.y = time * 2.5;
      }
    }
    for (; count < this.cargo.length; count++) this.cargo[count].visible = false;
  }
}
