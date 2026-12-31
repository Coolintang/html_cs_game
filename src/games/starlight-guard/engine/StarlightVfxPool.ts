import * as THREE from 'three';
import { CUTS, cutDuration } from '../../../shared/starlight/combatStyles';

// A crescent with a thin hot edge, tapered ends and a broad translucent wake.
// All attacks share one immutable mesh. Per-swing changes only affect transforms.
function crescent() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = i / 48,
      a = ((t - 0.5) * Math.PI) / 2;
    const envelope = Math.sin(t * Math.PI);
    for (const [inset, light] of [
      [0.2, 0],
      [0.052, 0.46],
      [0.018, 1.8],
      [0, 0.04],
    ]) {
      const radius = 1 - inset * envelope;
      positions.push(Math.sin(a) * radius, 0, -Math.cos(a) * radius);
      const c = light * Math.sqrt(envelope);
      colors.push(c, c, c);
    }
    for (let k = 0; i > 0 && k < 3; k++) {
      const m = (i - 1) * 4 + k;
      indices.push(m, m + 1, m + 4, m + 4, m + 1, m + 5);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

interface BurstEffect {
  mesh: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface BeamStreakEffect {
  reach?: number;
  delay?: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Manages transient 3D explosion bursts, laser/tracer beam streaks, and shattered hull debris.
 */
export class StarlightVfxPool {
  private readonly scene: THREE.Scene;
  private readonly flareTexture: THREE.Texture;
  private readonly beamUnitGeo: THREE.CylinderGeometry;
  private readonly debrisGeo: THREE.DodecahedronGeometry;
  private readonly arc = crescent();
  private readonly idleCuts: BeamStreakEffect[] = [];
  private bursts: BurstEffect[] = [];
  private beamStreaks: BeamStreakEffect[] = [];
  private debrisChunks: DebrisChunk[] = [];

  constructor(scene: THREE.Scene, flareTexture: THREE.Texture) {
    this.scene = scene;
    this.flareTexture = flareTexture;
    this.beamUnitGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    this.beamUnitGeo.rotateX(Math.PI * 0.5);
    this.debrisGeo = new THREE.DodecahedronGeometry(0.95, 0);
  }

  spawnBurst(pos: THREE.Vector3, colorHex: number, maxScale: number, maxAge = 0.45): void {
    const mat = new THREE.SpriteMaterial({
      map: this.flareTexture,
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Sprite(mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.bursts.push({ mesh, mat, age: 0, maxAge, maxScale });
  }

  slash(origin: THREE.Vector3, dir: THREE.Vector3, cut: number, color: number, reach: number, rage: boolean) {
    const duration = cutDuration(cut, rage);
    for (let i = 0; i < (cut === 3 ? 2 : 1); i++) {
      let arc = this.idleCuts.pop();
      if (!arc) {
        const mat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        });
        mat.forceSinglePass = true;
        arc = { mesh: new THREE.Mesh(this.arc, mat), mat, age: 0, maxAge: 0 };
      }
      arc.age = 0;
      arc.delay = duration * (cut === 3 ? 0.21 : 0.12);
      arc.maxAge = duration * 0.85;
      arc.reach = reach;
      arc.mat.color.setHex(color);
      arc.mat.opacity = 0;
      arc.mesh.position.copy(origin);
      arc.mesh.rotation.set(
        Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)),
        Math.atan2(-dir.x, -dir.z),
        CUTS[cut].tilt * (i ? -1 : 1),
        'YXZ',
      );
      arc.mesh.scale.setScalar(2);
      this.scene.add(arc.mesh);
      this.beamStreaks.push(arc);
    }
  }

  spawnBeamStreak(start: THREE.Vector3, end: THREE.Vector3, colorHex: number, radius = 0.22, maxAge = 0.095): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.beamUnitGeo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.scale.set(radius, radius, dist);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.beamStreaks.push({ mesh, mat, age: 0, maxAge });
  }

  spawnDebris(origin: THREE.Vector3, glowHex: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x334155 : 0x64748b,
        emissive: glowHex,
        emissiveIntensity: i % 2 === 0 ? 1.1 : 0.35,
        metalness: 0.72,
        roughness: 0.38,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      const s = 0.65 + Math.random() * 1.45;
      mesh.scale.set(s, s * (0.6 + Math.random() * 0.7), s);
      mesh.position.copy(origin);
      mesh.position.x += (Math.random() - 0.5) * 3.2;
      mesh.position.y += (Math.random() - 0.5) * 3.2;
      mesh.position.z += (Math.random() - 0.5) * 3.2;
      this.scene.add(mesh);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 36, (Math.random() - 0.5) * 32, (Math.random() - 0.5) * 36);
      const rotVel = new THREE.Vector3((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7);
      this.debrisChunks.push({ mesh, mat, vel, rotVel, age: 0, maxAge: 2.2 + Math.random() * 1.1 });
    }
  }

  update(dt: number): void {
    for (let i = this.beamStreaks.length - 1; i >= 0; i--) {
      const b = this.beamStreaks[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.mesh);
        if (b.reach && this.idleCuts.length < 24) this.idleCuts.push(b);
        else b.mat.dispose();
        this.beamStreaks.splice(i, 1);
        continue;
      }
      const delay = b.delay ?? 0;
      const p = Math.max(0, (b.age - delay) / (b.maxAge - delay));
      if (b.reach) {
        b.mesh.scale.setScalar(2 + (b.reach - 2) * (1 - (1 - p) ** 3));
        b.mat.opacity = Math.min(1, p * 9) * (1 - p * p);
      } else b.mat.opacity = (1 - p) * 0.92;
    }

    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const d = this.debrisChunks[i];
      d.age += dt;
      if (d.age >= d.maxAge) {
        this.scene.remove(d.mesh);
        d.mat.dispose();
        this.debrisChunks.splice(i, 1);
        continue;
      }
      d.mesh.position.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(Math.exp(-0.55 * dt));
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;
      const fade = 1 - d.age / d.maxAge;
      d.mat.opacity = Math.min(1, fade * 1.4);
      d.mat.emissiveIntensity = fade * 1.2;
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.mesh);
        b.mat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const p = b.age / b.maxAge;
      const scale = 0.35 + (b.maxScale - 0.35) * (1 - (1 - p) * (1 - p));
      b.mesh.scale.setScalar(scale * 4.4);
      b.mat.opacity = (1 - p) * 0.88;
    }
  }

  clear(): void {
    for (const b of this.bursts) {
      this.scene.remove(b.mesh);
      b.mat.dispose();
    }
    this.bursts = [];
    for (const s of this.beamStreaks) {
      this.scene.remove(s.mesh);
      s.mat.dispose();
    }
    this.beamStreaks = [];
    for (const d of this.debrisChunks) {
      this.scene.remove(d.mesh);
      d.mat.dispose();
    }
    this.debrisChunks = [];
  }

  dispose(): void {
    this.clear();
    for (const arc of this.idleCuts) arc.mat.dispose();
    this.idleCuts.length = 0;
    this.arc.dispose();
    this.beamUnitGeo.dispose();
    this.debrisGeo.dispose();
  }
}
