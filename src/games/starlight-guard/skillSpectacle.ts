import * as THREE from 'three';
import type { UnitSkillKind, UnitSpecDef } from './starlightTypes';
import type { EnergyLines } from './energyLines';

const tau = 2 * Math.PI;
const X = new THREE.Vector3(1, 0, 0),
  Y = new THREE.Vector3(0, 1, 0),
  Z = new THREE.Vector3(0, 0, 1);

export interface SkillContact {
  alive: boolean;
  team: string;
  pos: THREE.Vector3;
  jamTimer: number;
}

// The shell is visible from both sides. Tangent light and moving contour bands
// leave the forward view transparent when the pilot is inside the field.
function fieldShell() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tone: { value: new THREE.Color() },
      age: { value: 0 },
      strength: { value: 1 },
      armor: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 n,eye;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        n=position;
        eye=normalize(cameraPosition-(modelMatrix*vec4(position,1.)).xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 n,eye;
      uniform vec3 tone;
      uniform float age,strength,armor;
      float hex(vec2 p) {
        vec2 cell=vec2(1.73205,1.);
        vec2 a=mod(p,cell)-.5*cell;
        vec2 b=mod(p-.5*cell,cell)-.5*cell;
        vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
        float d=max(dot(q,vec2(.866025,.5)),q.y);
        return smoothstep(.46,.499,d);
      }
      void main(){
        vec3 d=normalize(n);
        float edge=pow(max(0.,1.-abs(dot(d,normalize(eye)))),2.7);
        float scan=pow(max(0.,cos(d.y*12.-age*4.)),20.);
        vec2 uv=vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.)));
        float net=hex(uv*vec2(8.27,8.));
        float k=edge*.7+scan*.105+(.025+armor*.18+edge*.4)*net+.011;
        gl_FragColor=vec4(sqrt(tone)*strength*k,1.);
      }`,
  });
  material.forceSinglePass = true;
  return new THREE.Mesh(new THREE.SphereGeometry(1, 52, 32), material);
}

export class SkillSpectacle {
  private field = fieldShell();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private c = new THREE.Vector3();
  private x = new THREE.Vector3();
  private y = new THREE.Vector3();
  private f = new THREE.Vector3();
  private tangent = new THREE.Vector3();
  private castOrigin = new THREE.Vector3();
  constructor(
    scene: THREE.Scene,
    private lines: EnergyLines,
  ) {
    this.field.visible = false;
    scene.add(this.field);
  }
  cast(pos: THREE.Vector3) {
    this.castOrigin.copy(pos);
  }
  reset() {
    this.field.visible = false;
  }
  draw(
    kind: UnitSkillKind | null,
    spec: UnitSpecDef,
    remaining: number,
    pos: THREE.Vector3,
    camera: THREE.Camera,
    pilots: SkillContact[],
    beam: THREE.Group,
    cockpit: boolean,
    playerTeam: string = 'blue',
  ) {
    this.field.visible = false;
    if (!kind || remaining <= 0) return;
    const age = Math.max(0, spec.skill.durationSec - remaining);
    const fade = Math.min(1, remaining * 4);
    const color = spec.skill.colorHex;
    const l = this.lines;
    const x = this.x.copy(X).applyQuaternion(camera.quaternion);
    const y = this.y.copy(Y).applyQuaternion(camera.quaternion);
    const f = camera.getWorldDirection(this.f);
    const { a, b, c } = this;
    const ease = 1 - Math.pow(1 - Math.min(age / 0.84, 1), 3);
    const center = kind === 'jam' || kind === 'heal' ? this.castOrigin : pos;
    if (kind !== 'orbital' && kind !== 'berserk') {
      const radius = kind === 'heal' ? 65 : kind === 'jam' ? 95 : 40;
      const r = 2 + (radius - 2) * ease;
      this.field.visible = true;
      this.field.position.copy(center);
      this.field.scale.setScalar(r);
      const u = this.field.material.uniforms;
      u.tone.value.setHex(color);
      u.age.value = age;
      u.armor.value = kind === 'fortress' ? 1 : 0;
      u.strength.value = fade * (kind === 'jam' ? Math.max(0, 1 - age / 1.6) : 1);
      this.field.visible = u.strength.value > 0.01;
      l.arc(
        center,
        X,
        Z,
        r,
        0.2 + r * 0.009,
        color,
        fade * (kind === 'jam' ? Math.max(0, 1 - age) : 0.75),
        age,
        tau,
        88,
      );
    }
    if (kind === 'heal') {
      // A double helix of nanites, plus a cross and tether at each recipient.
      for (let side = 0; side < 2; side++) {
        for (let j = 0; j < 60; j++) {
          const p = (j / 60 + age * 0.42) % 1;
          const theta = side * Math.PI + p * 7 + age * 1.3;
          const r = 4.3 + 2.4 * p;
          a.set(Math.cos(theta) * r, p * 9 - 4.4, Math.sin(theta) * r).add(pos);
          b.copy(a).addScaledVector(Y, 0.1 + (j % 4) * 0.13);
          l.line(a, b, 0.115, 0x56ffd2, fade * Math.sin(p * Math.PI));
        }
        if (!cockpit) {
          c.copy(pos).addScaledVector(Y, side ? -1.65 : 1.05);
          l.arc(c, X, Z, 4.55 + 0.33 * side, 0.12, 0x4bffbb, fade, age * 2 + side * Math.PI, 4.8, 54, true);
        }
      }
      const beat = (age % 0.4) / 0.4;
      for (const u of pilots) {
        if (!u.alive || u.team !== playerTeam || u.pos.distanceToSquared(center) > 65 * 65) continue;
        c.copy(u.pos).addScaledVector(Y, 2.1 + beat * 0.45);
        for (const axis of [x, y]) {
          a.copy(c).addScaledVector(axis, -0.48);
          b.copy(c).addScaledVector(axis, 0.48);
          l.line(a, b, 0.22, 0x5affaa, 1.4 * fade);
        }
        a.copy(pos)
          .addScaledVector(Y, -1.25)
          .lerp(u.pos, 0.22 + 0.66 * beat);
        b.copy(a).lerp(u.pos, 0.4);
        l.line(a, b, 0.095, 0x34ffba, 0.88 * fade);
      }
    } else if (kind === 'berserk' && spec.id === 'exoskeleton-ex09') {
      // EX-09 vents a pair of cyan rail wakes, leaving its sight line open.
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const t = (age * 2.4 + i * 0.25) % 1;
          a.copy(pos).addScaledVector(x, side * (1.1 + 1.8*t)).addScaledVector(y, 0.55 - 1.4*t)
            .addScaledVector(f, (cockpit ? 5 : -1) - 8*t);
          b.copy(a).addScaledVector(f, -3.6).addScaledVector(x, side * 0.55);
          l.line(a,b,0.065+0.12*(1-t),color,fade*(1-t));
        }
      }
    } else if (kind === 'berserk') {
      // Three swept pairs of tapered plasma sabres peel off the shoulders.
      const spread = Math.min(1, 0.25 + age * 3);
      c.copy(pos).addScaledVector(f, cockpit ? 10 : 1.25);
      for (const side of [-1, 1])
        for (let blade = 0; blade < 3; blade++) {
          const lean = 0.58 - blade * 0.45 + 0.09 * Math.sin(age * 6 + blade);
          for (let i = 0; i <= 26; i++) {
            const t = i / 26,
              r = 1.1 + t * (7.25 - blade * 0.72) * spread;
            b.copy(c)
              .addScaledVector(x, side * r)
              .addScaledVector(y, lean * r - 1.55 * Math.sin(t * Math.PI))
              .addScaledVector(f, 2.55 * t * t);
            if (i) {
              const w = 0.045 + 0.54 * Math.sin(t * Math.PI);
              l.line(a, b, w, 0xff670e, 1.25 * fade);
              l.line(a, b, w * 0.23, 0xffea74, fade);
            }
            a.copy(b);
          }
        }
      for (let i = 0; i < 5; i++)
        l.arc(
          c,
          x,
          y,
          5.8 + 0.65 * Math.sin(age * 4 + i),
          0.17,
          0xffac32,
          fade,
          age * 3 + (i * tau) / 5,
          0.83,
          16,
          true,
        );
    } else if (kind === 'jam') {
      // Jagged electromagnetic lobes continue to arc on disabled opponents.
      c.copy(pos).addScaledVector(f, cockpit ? 11 : 2);
      for (let j = 0; j < 8; j++) {
        const theta = (tau * j) / 8 + Math.floor(age * 9) * 0.24;
        for (let k = 0; k <= 16; k++) {
          const t = k / 16,
            r = 3.1 + t * (8 + 6 * Math.sin(age * 3 + j));
          const phi = theta + 0.12 * Math.sin(k * 79 + j + Math.floor(age * 15));
          b.copy(c)
            .addScaledVector(x, r * Math.cos(phi))
            .addScaledVector(y, r * Math.sin(phi))
            .addScaledVector(f, t * 12);
          if (k) l.line(a, b, 0.22 * (1 - t) + 0.035, 0xc486ff, fade * (1 - t * 0.76));
          a.copy(b);
        }
      }
      for (const u of pilots)
        if (u.alive && u.team !== playerTeam && u.jamTimer > 0) {
          for (let j = 0; j <= 12; j++) {
            const angle = (j * tau) / 12;
            b.copy(u.pos)
              .addScaledVector(x, Math.cos(angle) * 2.2)
              .addScaledVector(y, Math.sin(angle) * 2.2)
              .addScaledVector(Y, 0.79 * Math.sin(j * 9 + Math.floor(age * 16)));
            if (j) l.line(a, b, 0.24, 0xd181ff, fade);
            a.copy(b);
          }
        }
    } else if (kind === 'fortress') {
      const phase = (age % 0.5) * 2;
      l.arc(pos, X, Z, 3 + 37 * phase, 0.43, 0x80edff, fade * (1 - phase), 0, tau, 72);
      for (let i = 0; i < 8; i++) {
        const a0 = (i * tau) / 8 + age * 0.24;
        this.tangent.set(Math.cos(a0), 0, Math.sin(a0));
        l.arc(pos, this.tangent, Y, 40 * ease, 0.32, 0x46cbff, 0.65 * fade, -1.2, 2.4, 28);
        if (!cockpit) l.arc(pos, x, y, 4.95, 0.23, 0x7aefff, fade, a0, 0.55, 9);
      }
    } else {
      // Gates follow the actual beam transform, including off-axis chase views.
      for (let i = 0; i < 6; i++) {
        const d = 5 + Math.pow(i, 1.85) * 7;
        c.copy(beam.position).addScaledVector(f, d);
        const r = (i === 0 ? 6.6 : 12.6) + Math.sin(age * 6 - i) * 0.7;
        for (let j = 0; j < 6; j++) {
          const theta = (j * tau) / 6 + age * (i % 2 ? 1 : -1);
          l.arc(c, x, y, r, 0.56, 0xff335c, fade, theta, 0.89, 12);
          l.arc(c, x, y, r * 0.93, 0.19, 0xffce81, fade, theta, 0.43, 7);
        }
      }
      for (let j = 0; j < 4; j++)
        for (let i = 0; i <= 72; i++) {
          const t = i / 72,
            angle = (j * tau) / 4 + t * 18 - age * 6;
          const r = 2.65 + 4.4 * Math.sin(Math.PI * t);
          b.copy(beam.position)
            .addScaledVector(f, 240 * t)
            .addScaledVector(x, Math.cos(angle) * r)
            .addScaledVector(y, Math.sin(angle) * r);
          if (i) l.line(a, b, 0.7, 0xff465a, fade);
          a.copy(b);
        }
    }
  }
}
