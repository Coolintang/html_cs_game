import * as THREE from 'three';

interface BurstEffect {
  mesh: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface BeamStreakEffect {
  reach?: number;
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
  private readonly arc = new THREE.RingGeometry(0.92,1,36,1,Math.PI/4,Math.PI/2).rotateX(-Math.PI/2);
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

  slash(origin: THREE.Vector3, dir: THREE.Vector3, left: boolean, color: number, reach: number) {
    const mat = new THREE.MeshBasicMaterial({
      color, transparent:true, depthWrite:false, side:THREE.DoubleSide, blending:THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(this.arc,mat);
    mesh.position.copy(origin);
    mesh.rotation.set(Math.asin(THREE.MathUtils.clamp(dir.y,-1,1)),Math.atan2(-dir.x,-dir.z),
      left ? -0.35 : 0.35,'YXZ');
    mesh.scale.setScalar(reach*0.48);
    this.scene.add(mesh);
    this.beamStreaks.push({mesh,mat,age:0,maxAge:0.18,reach});
  }

  spawnBeamStreak(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex: number,
    radius = 0.22,
    maxAge = 0.095,
  ): void {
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
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 36,
        (Math.random() - 0.5) * 32,
        (Math.random() - 0.5) * 36,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7,
      );
      this.debrisChunks.push({ mesh, mat, vel, rotVel, age: 0, maxAge: 2.2 + Math.random() * 1.1 });
    }
  }

  update(dt: number): void {
    for (let i = this.beamStreaks.length - 1; i >= 0; i--) {
      const b = this.beamStreaks[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.mesh);
        b.mat.dispose();
        this.beamStreaks.splice(i, 1);
        continue;
      }
      const p = b.age / b.maxAge;
      if (b.reach) b.mesh.scale.setScalar(b.reach*(1-0.52*(1-p)**3));
      b.mat.opacity = (1 - p) * 0.92;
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
    this.arc.dispose();
    this.beamUnitGeo.dispose();
    this.debrisGeo.dispose();
  }
}
