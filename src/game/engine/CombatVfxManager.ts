import * as THREE from 'three';
import type { SurfaceMaterial } from '../../shared/combat';
import type { RenderPipeline } from '../rendering/RenderPipeline';
import {
  MAX_DECAL_IMPACTS,
  MAX_TRACERS,
  MAX_TRANSIENT_IMPACTS,
  type ActiveLaserBeam,
  type FlashBurst,
  type ImpactEffect,
  type ShellCasing,
  type TracerEffect,
} from './engineTypes';

const _upAxis = new THREE.Vector3(0, 1, 0);
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();

export class CombatVfxManager {
  private tracers: TracerEffect[] = [];
  private laserBeams: ActiveLaserBeam[] = [];
  private impacts: ImpactEffect[] = [];
  private shellCasings: ShellCasing[] = [];
  private flashBursts: FlashBurst[] = [];

  private tracerGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 5);
  private shellGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.032, 6);
  private shellMat = new THREE.MeshStandardMaterial({
    color: 0xf4c753,
    roughness: 0.28,
    metalness: 0.88,
  });
  private sparkGeo = new THREE.CylinderGeometry(0.014, 0.004, 0.24, 5);
  private impactRingGeo = new THREE.RingGeometry(0.06, 0.14, 20);
  private dustPuffGeo = new THREE.SphereGeometry(0.12, 7, 6);
  public readonly sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffe46b,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private decalGeo = new THREE.CircleGeometry(0.065, 10);
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x1a1715,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  public getActiveCount(): number {
    return this.impacts.length + this.tracers.length + this.shellCasings.length;
  }

  public addFlashBurst(scene: THREE.Scene, light: THREE.PointLight, life: number) {
    scene.add(light);
    this.flashBursts.push({ light, life });
  }

  public spawnTracer(scene: THREE.Scene, start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffe073) {
    const dir = _tmpVecB.subVectors(end, start);
    const len = dir.length();
    if (len < 0.2) return;

    if (this.tracers.length >= MAX_TRACERS) {
      const old = this.tracers.shift();
      if (old) {
        scene.remove(old.mesh);
        old.mat.dispose();
      }
    }

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(this.tracerGeo, mat);
    beam.position.copy(start).addScaledVector(dir, 0.5);
    beam.scale.set(1, len, 1);
    beam.quaternion.setFromUnitVectors(_upAxis, dir.normalize());
    scene.add(beam);
    this.tracers.push({ mesh: beam, mat, life: 0.085, maxLife: 0.085 });
  }

  private countImpacts(isDecal: boolean): number {
    let n = 0;
    for (let i = 0; i < this.impacts.length; i++) {
      if (Boolean(this.impacts[i].isDecal) === isDecal) n++;
    }
    return n;
  }

  private evictOldestImpact(scene: THREE.Scene, isDecal: boolean) {
    for (let i = 0; i < this.impacts.length; i++) {
      if (Boolean(this.impacts[i].isDecal) === isDecal) {
        const old = this.impacts[i];
        scene.remove(old.mesh);
        if (old.disposeMat && old.fadeMat) old.fadeMat.dispose();
        this.impacts.splice(i, 1);
        return;
      }
    }
  }

  public spawnImpact(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    renderPipeline: RenderPipeline | null,
    point: THREE.Vector3,
    leaveDecal: boolean,
    normal?: THREE.Vector3,
    kind: 'wall' | 'body' | 'head' = 'wall',
    surface: SurfaceMaterial = 'stone'
  ) {
    if (renderPipeline && !renderPipeline.getDebugToggles().particles) {
      return;
    }
    const particleTier = renderPipeline?.getSettings().particleQuality ?? 'high';
    const particleScale =
      particleTier === 'high' ? 1.15 : particleTier === 'medium' ? 0.78 : 0.45;

    const nrm = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const isHead = kind === 'head';
    const isEntity = kind === 'body' || kind === 'head';

    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - 12) {
      this.evictOldestImpact(scene, false);
    }

    const ringCol = isHead
      ? 0xff4f32
      : isEntity
        ? 0xffd54f
        : surface === 'glass'
          ? 0x9ce8f7
          : surface === 'metal'
            ? 0xffd25a
            : surface === 'wood'
              ? 0xe8b572
              : surface === 'grass'
                ? 0xa4c977
                : 0xfff0c2;
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isEntity ? 0.95 : surface === 'metal' || surface === 'glass' ? 0.88 : 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
    ring.position.copy(point).addScaledVector(nrm, 0.045);
    if (isEntity) {
      ring.lookAt(camera.position);
    } else {
      ring.lookAt(point.x + nrm.x, point.y + nrm.y, point.z + nrm.z);
    }
    ring.scale.setScalar(isHead ? 1.1 : surface === 'metal' || surface === 'glass' ? 0.88 : 0.68);
    scene.add(ring);
    this.impacts.push({
      mesh: ring,
      life: isHead ? 0.24 : 0.18,
      maxLife: isHead ? 0.24 : 0.18,
      expandRate: isHead ? 10.5 : isEntity ? 7.8 : surface === 'metal' || surface === 'glass' ? 6.4 : 4.8,
      fadeMat: ringMat,
      disposeMat: true,
      faceCamera: isEntity,
    });

    const baseSparkCount = isHead
      ? 9
      : isEntity
        ? 7
        : surface === 'glass'
          ? 8
          : surface === 'metal'
            ? 8
            : surface === 'wood'
              ? 6
              : surface === 'grass'
                ? 4
                : 5;
    const sparkCount = Math.max(2, Math.round(baseSparkCount * particleScale));
    const sparkHex = isHead
      ? 0xff6e38
      : isEntity
        ? 0xffe266
        : surface === 'glass'
          ? 0xbcf2ff
          : surface === 'metal'
            ? 0xffb833
            : surface === 'wood'
              ? 0xd69648
              : surface === 'grass'
                ? 0x8bb858
                : 0xede2c4;
    const useAdditiveSparks = isEntity || surface === 'metal' || surface === 'glass';
    for (let i = 0; i < sparkCount; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 && useAdditiveSparks ? (surface === 'glass' ? 0xffffff : 0xfff8cf) : sparkHex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: useAdditiveSparks ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(point).addScaledVector(nrm, 0.04);

      const speedBase = isHead ? 6.4 : surface === 'metal' || surface === 'glass' ? 5.8 : surface === 'wood' ? 4.2 : 3.8;
      const vel = new THREE.Vector3(
        nrm.x + (Math.random() - 0.5) * 1.65,
        nrm.y + (Math.random() - 0.25) * 1.45,
        nrm.z + (Math.random() - 0.5) * 1.65
      )
        .normalize()
        .multiplyScalar(speedBase + Math.random() * 3.5);
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(isHead ? 1.25 : surface === 'wood' || surface === 'glass' ? 1.15 : 0.92);
      scene.add(sp);
      const life = 0.2 + Math.random() * 0.1;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 13.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }

    if (leaveDecal && surface !== 'glass') {
      const puffCol =
        surface === 'wood'
          ? 0xdcb47a
          : surface === 'grass'
            ? 0x97a86b
            : surface === 'metal'
              ? 0xffe4a8
              : 0xf4e3be;
      const puffMat = new THREE.MeshBasicMaterial({
        color: puffCol,
        transparent: true,
        opacity: surface === 'metal' ? 0.35 : 0.54,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(this.dustPuffGeo, puffMat);
      puff.position.copy(point).addScaledVector(nrm, 0.08);
      scene.add(puff);
      this.impacts.push({
        mesh: puff,
        life: 0.3,
        maxLife: 0.3,
        vel: nrm.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 0.45, 0)),
        expandRate: 3.4,
        fadeMat: puffMat,
        disposeMat: true,
      });

      if (this.countImpacts(true) >= MAX_DECAL_IMPACTS) {
        this.evictOldestImpact(scene, true);
      }
      const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
      decal.position.copy(point);
      if (normal) {
        decal.position.addScaledVector(nrm, 0.016);
        decal.lookAt(point.x + nrm.x, point.y + nrm.y, point.z + nrm.z);
      } else {
        decal.lookAt(camera.position);
      }
      scene.add(decal);
      this.impacts.push({ mesh: decal, life: 6.5, maxLife: 6.5, isDecal: true });
    }
  }

  public spawnShellCasing(
    scene: THREE.Scene | undefined,
    eyeOrigin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3
  ) {
    if (!scene) return;
    if (this.shellCasings.length >= 14) {
      const old = this.shellCasings.shift();
      if (old) scene.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position
      .copy(eyeOrigin)
      .addScaledVector(right, 0.19)
      .addScaledVector(_upAxis, -0.11)
      .addScaledVector(forward, 0.36);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    scene.add(mesh);

    const vel = new THREE.Vector3()
      .copy(right)
      .multiplyScalar(1.9 + Math.random() * 1.1)
      .addScaledVector(_upAxis, 1.35 + Math.random() * 0.75)
      .addScaledVector(forward, -0.35 + (Math.random() - 0.5) * 0.4);
    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24
    );
    this.shellCasings.push({ mesh, vel, rotVel, life: 0.75 });
  }

  public spawnRadialBurst(
    scene: THREE.Scene | undefined,
    origin: THREE.Vector3,
    colorHex: number,
    ringCount = 1,
    sparkCount = 8,
    scale = 1.6,
    upBoost = 4.2
  ) {
    if (!scene) return;
    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - (ringCount + sparkCount + 2)) {
      this.evictOldestImpact(scene, false);
    }

    for (let r = 0; r < ringCount; r++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: r === 0 ? colorHex : 0xfff8dc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
      ring.position.copy(origin).add(new THREE.Vector3(0, r * 0.16, 0));
      ring.rotation.x = -Math.PI / 2;
      ring.scale.setScalar(scale * (0.7 + r * 0.45));
      scene.add(ring);
      const life = 0.28 + r * 0.1;
      this.impacts.push({
        mesh: ring,
        life,
        maxLife: life,
        expandRate: (8.5 + r * 4.5) * scale,
        fadeMat: ringMat,
        disposeMat: true,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colorHex : 0xfffbe6,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(origin);
      const ang = (i / Math.max(1, sparkCount)) * Math.PI * 2 + Math.random() * 0.35;
      const horiz = (2.4 + Math.random() * 3.4) * Math.min(1.6, scale * 0.75);
      const vel = new THREE.Vector3(
        Math.cos(ang) * horiz,
        upBoost * (0.55 + Math.random() * 0.65),
        Math.sin(ang) * horiz
      );
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(1.0 + Math.random() * 0.55);
      scene.add(sp);
      const life = 0.28 + Math.random() * 0.18;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 11.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }
  }

  public spawnKnifeImpact(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    point: THREE.Vector3,
    normal: THREE.Vector3 | undefined,
    heavy: boolean,
    isCrit: boolean
  ) {
    const nrm = normal ? normal.clone().normalize() : new THREE.Vector3(0, 0.3, 1);
    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - 14) {
      this.evictOldestImpact(scene, false);
    }

    const ringCol = isCrit ? 0xff4632 : heavy ? 0xff9e3d : 0x9cf0ff;
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
    ring.position.copy(point);
    ring.lookAt(camera.position);
    ring.scale.setScalar(heavy ? 1.55 : 0.95);
    scene.add(ring);
    this.impacts.push({
      mesh: ring,
      life: heavy ? 0.28 : 0.2,
      maxLife: heavy ? 0.28 : 0.2,
      expandRate: heavy ? 14.5 : 9.5,
      fadeMat: ringMat,
      disposeMat: true,
      faceCamera: true,
    });

    const count = heavy ? 12 : 7;
    for (let i = 0; i < count; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfff8dc : ringCol,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(point);
      const speed = (heavy ? 7.5 : 5.2) + Math.random() * 4.2;
      const vel = new THREE.Vector3(
        nrm.x + (Math.random() - 0.5) * 2.1,
        nrm.y + (Math.random() - 0.2) * 1.8,
        nrm.z + (Math.random() - 0.5) * 2.1
      )
        .normalize()
        .multiplyScalar(speed);
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(heavy ? 1.45 : 1.05);
      scene.add(sp);
      const life = heavy ? 0.3 : 0.22;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 12.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }
  }

  public spawnKillBurst(scene: THREE.Scene, pos: THREE.Vector3, isHead: boolean) {
    this.spawnRadialBurst(
      scene,
      pos,
      isHead ? 0xff5a36 : 0xffcf56,
      2,
      isHead ? 14 : 10,
      isHead ? 2.1 : 1.65,
      6.4
    );
  }

  public spawnLaserBeam(scene: THREE.Scene, from: THREE.Vector3, to: THREE.Vector3) {
    const dir = _tmpVecA.subVectors(to, from);
    const len = Math.max(1, dir.length());
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(_upAxis, dir.clone().normalize());

    const group = new THREE.Group();
    group.position.copy(mid);
    group.quaternion.copy(quat);

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xff2a6d,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 8), coreMat);
    const aura = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.44, len, 10), auraMat);
    group.add(core, aura);
    scene.add(group);

    this.laserBeams.push({ group, coreMat, auraMat, life: 1.15, maxLife: 1.15 });

    const light = new THREE.PointLight(0xff2a6d, 22, 34);
    light.position.copy(to);
    this.addFlashBurst(scene, light, 0.36);
    this.spawnRadialBurst(scene, to, 0xff2a6d, 2, 16, 4.2, 9.5);
  }

  public update(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number) {
    for (let i = this.shellCasings.length - 1; i >= 0; i--) {
      const sh = this.shellCasings[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        scene.remove(sh.mesh);
        this.shellCasings.splice(i, 1);
        continue;
      }
      sh.vel.y -= 14.5 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      if (sh.mesh.position.y < 0.03) {
        sh.mesh.position.y = 0.03;
        sh.vel.y = Math.abs(sh.vel.y) * 0.35;
        sh.vel.x *= 0.72;
        sh.vel.z *= 0.72;
      }
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.mat.opacity = Math.max(0, (tr.life / tr.maxLife) * 0.88);
      if (tr.life <= 0) {
        scene.remove(tr.mesh);
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        scene.remove(imp.mesh);
        if (imp.disposeMat && imp.fadeMat) imp.fadeMat.dispose();
        this.impacts.splice(i, 1);
        continue;
      }
      const frac = imp.life / Math.max(0.001, imp.maxLife);
      if (imp.vel) {
        if (imp.gravity) imp.vel.y -= imp.gravity * dt;
        imp.mesh.position.addScaledVector(imp.vel, dt);
        if (imp.gravity && imp.vel.lengthSq() > 0.01) {
          imp.mesh.quaternion.setFromUnitVectors(_upAxis, _tmpVecC.copy(imp.vel).normalize());
        }
      }
      if (imp.expandRate) {
        imp.mesh.scale.addScalar(imp.expandRate * dt);
      }
      if (imp.faceCamera) {
        imp.mesh.lookAt(camera.position);
      }
      if (imp.fadeMat) {
        imp.fadeMat.opacity = frac * frac;
      }
    }

    for (let i = this.flashBursts.length - 1; i >= 0; i--) {
      const fb = this.flashBursts[i];
      fb.life -= dt;
      fb.light.intensity = Math.max(0, (fb.life / 0.2) * 18);
      if (fb.life <= 0) {
        scene.remove(fb.light);
        this.flashBursts.splice(i, 1);
      }
    }

    for (let i = this.laserBeams.length - 1; i >= 0; i--) {
      const lb = this.laserBeams[i];
      lb.life -= dt;
      const frac = Math.max(0, lb.life / lb.maxLife);
      lb.coreMat.opacity = frac * frac;
      lb.auraMat.opacity = frac * 0.58;
      lb.group.scale.set(0.35 + frac * 1.1, 1, 0.35 + frac * 1.1);
      if (lb.life <= 0) {
        scene.remove(lb.group);
        lb.group.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
        lb.coreMat.dispose();
        lb.auraMat.dispose();
        this.laserBeams.splice(i, 1);
      }
    }
  }

  public clearTactical(scene: THREE.Scene | undefined) {
    this.shellCasings.forEach((s) => scene?.remove(s.mesh));
    this.shellCasings = [];
    this.flashBursts.forEach((fb) => scene?.remove(fb.light));
    this.flashBursts = [];
    this.laserBeams.forEach((lb) => {
      scene?.remove(lb.group);
      lb.group.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      lb.coreMat.dispose();
      lb.auraMat.dispose();
    });
    this.laserBeams = [];
  }

  public dispose(scene: THREE.Scene | undefined) {
    this.tracers.forEach((t) => {
      scene?.remove(t.mesh);
      t.mat.dispose();
    });
    this.tracers = [];
    this.impacts.forEach((i) => {
      scene?.remove(i.mesh);
      if (i.disposeMat && i.fadeMat) i.fadeMat.dispose();
    });
    this.impacts = [];
    this.clearTactical(scene);

    this.tracerGeo.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.sparkGeo.dispose();
    this.impactRingGeo.dispose();
    this.dustPuffGeo.dispose();
    this.sparkMat.dispose();
    this.decalGeo.dispose();
    this.decalMat.dispose();
  }
}
