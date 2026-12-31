import * as THREE from 'three';
import { EnergyLines } from './energyLines';
import type { TransformableUnitRig } from './starlightModels';

export type ShotKind = 'bolt' | 'laser' | 'blade' | 'gatling' | 'emp' | 'prism';
interface Trace {
  kind: ShotKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  ownerIsPlayer: boolean;
  tint: number;
  hot: number;
  travel: number;
}
const up = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3(1, 0, 0);
const tau = 2 * Math.PI;
const gradient = (n: number) => THREE.MathUtils.smoothstep(n, 0.38, 1);

export function crescent() {
  const shape = new THREE.Shape();
  shape.moveTo(-2.2, -0.72);
  shape.quadraticCurveTo(0, 1.8, 2.2, -0.72);
  shape.quadraticCurveTo(0, 1.05, -2.2, -0.72);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.068, bevelEnabled: false, curveSegments: 22 });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export class ArsenalFx {
  // Thermal inertia is cosmetic. No weapon cooldown, energy, damage or movement depends on it.
  barrel = 0;
  chassis = 0;
  vent = 0;
  private morphAge = 1;
  private toShip = false;
  private time = 0;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private x = new THREE.Vector3();
  private y = new THREE.Vector3();
  private f = new THREE.Vector3();
  private hotColor = new THREE.Color(0xff490c);
  private tint = new THREE.Color();
  private marks = Array.from({ length: 48 }, () => ({
    p: new THREE.Vector3(),
    n: new THREE.Vector3(),
    color: 0,
    kind: 'bolt' as ShotKind,
    life: 0,
    shield: false,
    size: 1,
    muzzle: false,
  }));
  private cursor = 0;
  constructor(private l: EnergyLines) {}

  reset() {
    this.resetPilot();
    for (const mark of this.marks) mark.life = 0;
  }
  resetPilot() {
    this.barrel = this.chassis = this.vent = 0;
    this.morphAge = 1;
  }
  transform(ship: boolean) {
    this.morphAge = 0;
    this.toShip = ship;
  }
  cool() {
    this.vent = Math.max(this.barrel, this.chassis, 0.34);
    this.barrel *= 0.22;
    this.chassis *= 0.48;
  }
  updateHeat(
    dt: number,
    firing: boolean,
    boost: boolean,
    heat: number,
    locked: boolean,
    berserk: boolean,
    authoritativeChassisHeat?: number,
    chassisLocked = false,
  ) {
    this.time += dt;
    this.morphAge += dt;
    this.vent = Math.max(0, this.vent - dt * 1.65);
    this.barrel = berserk
      ? 0
      : Math.max(
          heat / 100,
          locked ? 1 : 0,
          THREE.MathUtils.clamp(this.barrel + dt * (firing ? 0.39 : -0.67), 0, 1),
        );
    if (typeof authoritativeChassisHeat === 'number') {
      const targetChassis = chassisLocked ? 1 : THREE.MathUtils.clamp(authoritativeChassisHeat / 100, 0, 1);
      this.chassis += (targetChassis - this.chassis) * Math.min(1, dt * 10);
    } else {
      this.chassis = THREE.MathUtils.clamp(
        this.chassis + dt * ((boost ? 0.34 : 0) + this.barrel * 0.3 - (boost || firing ? 0 : 0.45)),
        0,
        1,
      );
    }
  }
  stamp(p: Trace, shield = false, muzzle = false) {
    const m = this.marks[this.cursor++ % this.marks.length];
    m.p.copy(p.pos);
    m.n.copy(p.vel).normalize();
    m.kind = p.kind;
    m.color = p.tint;
    m.muzzle = muzzle;
    m.shield = shield;
    m.life = muzzle ? 0.11 : 0.31;
    m.size = p.ownerIsPlayer ? (p.kind === 'blade' ? 3.6 : p.kind === 'gatling' ? 1.55 : 2.7) : 1.42;
  }
  private basis(dir: THREE.Vector3) {
    this.f.copy(dir).normalize();
    this.x.crossVectors(Math.abs(this.f.y) > 0.98 ? axis : up, this.f).normalize();
    this.y.crossVectors(this.f, this.x);
  }
  trace(p: Trace) {
    const { a, b, c, x, y, f, l } = this;
    this.basis(p.vel);
    const color = p.tint;
    const maxLength =
      p.kind === 'gatling' ? 12 : p.kind === 'emp' ? 14 : p.kind === 'prism' ? 17 : p.ownerIsPlayer ? 9 : 5;
    // Grow trails from the muzzle. A full-length trail on the first frame
    // would stretch behind the cockpit and obscure the aiming reticle.
    const length = Math.min(p.travel * 0.8, maxLength);
    const width = (p.ownerIsPlayer ? 0.45 : 0.3) * (1 + 0.35 * p.hot) * Math.min(1, 0.36 + p.travel / 19);
    if (p.kind === 'blade') {
      for (let j = 0; j < 3 && p.travel > 3 + j * 1.45; j++) {
        c.copy(p.pos).addScaledVector(f, -3.05 - j * 1.45);
        l.arc(c, x, f, 3.45, width * (1 - j * 0.25), color, 1.1 - 0.34 * j, 0.65, 1.84, 15);
      }
      return;
    }
    a.copy(p.pos).addScaledVector(f, -length);
    b.copy(p.pos).addScaledVector(f, 1.3);
    l.line(a, b, width, color, 0.84);
    if (!p.ownerIsPlayer) return;
    if (p.hot > 0.1) l.line(a, p.pos, width * 1.8, 0xff5412, p.hot * 0.55);
    if (p.kind === 'prism') {
      for (const s of [-1, 1]) {
        a.copy(p.pos)
          .addScaledVector(f, -length * 0.85)
          .addScaledVector(x, s * 0.55);
        l.line(p.pos, a, 0.17, s > 0 ? 0xff74de : 0x31eeff, 0.96);
      }
    } else if (p.kind === 'emp') {
      for (let i = 0; i < 3 && p.travel > i * 2; i++) {
        c.copy(p.pos).addScaledVector(f, -i * 2);
        l.arc(c, x, y, 0.9 - i * 0.18, 0.14, 0xcf91ff, 1 - i * 0.2, this.time * 7 + i, 4.6, 10);
      }
    } else if (p.kind === 'gatling') {
      a.copy(p.pos).addScaledVector(f, -Math.min(5, length));
      l.line(a, p.pos, 0.17, 0xfff9b6, 1);
    } else {
      c.copy(p.pos).addScaledVector(f, -1.2);
      l.arc(c, x, y, 0.32, 0.12, color, 0.9, 0, tau, 8);
    }
  }
  contacts(dt: number) {
    const { a, b, c, x, y, f, l } = this;
    for (const m of this.marks) {
      if (m.life <= 0) continue;
      const k = m.life / (m.muzzle ? 0.11 : 0.31),
        age = 1 - k;
      m.life -= dt;
      this.basis(m.n);
      const r = m.size * (0.14 + age * (2 - age));
      if (m.muzzle) {
        c.copy(m.p).addScaledVector(f, age * 2);
        l.arc(c, x, y, r * 0.34, 0.16, m.color, k, 0, tau, 12);
        a.copy(c).addScaledVector(f, 1.8 * k);
        l.line(m.p, a, 0.42, m.color, k);
        continue;
      }
      if (m.shield || m.kind === 'emp' || m.kind === 'prism') {
        l.arc(m.p, x, y, r, 0.24 * k, m.shield ? 0x86eeff : m.color, k, 0, tau, m.kind === 'prism' ? 6 : 22);
      }
      if (m.kind === 'blade') {
        a.copy(m.p)
          .addScaledVector(x, -r)
          .addScaledVector(y, -0.34 * r);
        b.copy(m.p)
          .addScaledVector(x, r)
          .addScaledVector(y, 0.34 * r);
        l.line(a, b, 0.38 * k, m.color, k * 1.6);
      }
      for (let i = 0; i < (m.kind === 'gatling' ? 9 : 5); i++) {
        const angle = 2.4 * i + 1.9 * m.p.x;
        const size = r * (0.66 + 0.55 * Math.cos(i * 13.4));
        a.copy(m.p)
          .addScaledVector(x, Math.cos(angle) * size)
          .addScaledVector(y, Math.sin(angle) * size)
          .addScaledVector(f, -r * (0.6 + 0.45 * Math.sin(i)));
        b.copy(a).lerp(m.p, 0.4);
        l.line(a, b, 0.135 * k, m.kind === 'gatling' ? 0xff9638 : m.color, k);
        if (m.kind === 'emp') {
          b.addScaledVector(y, 0.42 * Math.sin(this.time * 49 + i));
          l.line(b, m.p, 0.11, m.color, k);
        }
      }
    }
  }
  pilot(rig: TransformableUnitRig, camera: THREE.Camera, cockpit: boolean, accent: number) {
    const { a, b, c, x, y, f, l } = this;
    const t = this.time;
    rig.updateTemperature(this.barrel, this.chassis, this.vent);
    const heat = gradient(this.chassis);
    const h = gradient(this.barrel);
    const origin = rig.root.position;
    camera.getWorldDirection(f);
    x.copy(axis).applyQuaternion(camera.quaternion);
    y.copy(up).applyQuaternion(camera.quaternion);
    if (!cockpit && (heat > 0 || this.vent > 0 || h > 0)) {
      for (const s of [-1, 1]) {
        if (h > 0) {
          (s > 0 ? rig.muzzleRight : rig.muzzleLeft).getWorldPosition(c);
          l.arc(c, x, y, 0.24, 0.14, 0xff5310, h, 0, tau, 12);
        }
        const strength = Math.max(heat, this.vent);
        if (strength <= 0) continue;
        // Two fans of compressed coolant bloom behind the shoulder vents.
        for (let i = 0; i < 7 && this.vent > 0; i++) {
          a.copy(origin)
            .addScaledVector(x, s * 0.55)
            .addScaledVector(y, 0.16)
            .addScaledVector(f, -0.9);
          b.copy(a)
            .addScaledVector(x, s * (2.38 + 0.24 * Math.sin(i * 5 + t * 23)))
            .addScaledVector(y, 0.58 + i * 0.27)
            .addScaledVector(f, -1.2);
          l.line(a, b, 0.46, 0x62eaff, 0.31 * this.vent);
        }
        for (let i = 0; i < 16; i++) {
          const k = (t * 1.76 + i * 0.377) % 1;
          a.copy(origin)
            .addScaledVector(x, s * (0.52 + k * (0.8 + 0.04 * i)))
            .addScaledVector(y, 0.2 + k * (0.4 + 0.09 * i))
            .addScaledVector(f, -0.85 - k * 0.74);
          b.copy(a)
            .addScaledVector(x, 0.24 * s)
            .addScaledVector(y, 0.21);
          l.line(a, b, this.vent > 0 ? 0.27 : 0.096, this.vent > 0 ? 0xb3f4ff : 0xff681a, strength * (1 - k));
        }
      }
    }
    if (this.morphAge >= 0.67) return;
    const p = this.morphAge / 0.67;
    const power = Math.sin(Math.PI * p);
    // Two banks of short vent trails follow the opening wing roots.
    // Cockpit use keeps the hot gas outside the central reticle.
    const spread = this.toShip ? p : 1 - p;
    this.tint.setHex(accent).lerp(this.hotColor, h * 0.44);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 12; i++) {
        const travel = (p * 2 + i * 0.618) % 1;
        a.copy(origin)
          .addScaledVector(x, side * ((cockpit ? 4.9 : 0.54) + spread * 1.31 + travel * 0.89))
          .addScaledVector(y, 0.38 - travel * (0.67 + i * 0.11))
          .addScaledVector(f, (cockpit ? 5.8 : -0.52) - travel * 0.87);
        b.copy(a)
          .addScaledVector(f, -0.49)
          .addScaledVector(x, side * 0.33)
          .addScaledVector(y, -0.17);
        l.line(a, b, 0.083, i % 4 ? this.tint.getHex() : 0xe6fbff, power * (1 - travel));
      }
    }
  }
}
