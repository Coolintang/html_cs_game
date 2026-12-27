import * as THREE from 'three';
import type { GrenadeType } from '../types';
import { GRENADE_GRAVITY, TRAJ_BEADS, TRAJ_STEPS } from './engineTypes';

const _trajDummy = new THREE.Object3D();

export class TrajectoryPreview {
  private trajectoryPositions = new Float32Array(TRAJ_STEPS * 3);
  private trajectoryGeo = new THREE.BufferGeometry();
  private trajectoryMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  });
  private trajectoryLine!: THREE.Line;
  private trajectoryBeadGeo = new THREE.SphereGeometry(0.078, 8, 8);
  private trajectoryBeadMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  private trajectoryBeads!: THREE.InstancedMesh;
  private landingRingGeo = new THREE.RingGeometry(0.22, 0.42, 24);
  private landingRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  private landingRing!: THREE.Mesh;
  private landingOuterRingGeo = new THREE.RingGeometry(1.05, 1.24, 32);
  private landingOuterRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private landingOuterRing!: THREE.Mesh;
  private landingBeaconGeo = new THREE.CylinderGeometry(0.04, 0.14, 1.45, 10, 1, true);
  private landingBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private landingBeacon!: THREE.Mesh;
  private bounceRingGeo = new THREE.RingGeometry(0.14, 0.28, 16);
  private bounceRingMat = new THREE.MeshBasicMaterial({
    color: 0xfff5c0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private bounceRing!: THREE.Mesh;

  public attachToScene(scene: THREE.Scene) {
    this.trajectoryGeo.setAttribute('position', new THREE.BufferAttribute(this.trajectoryPositions, 3));
    this.trajectoryLine = new THREE.Line(this.trajectoryGeo, this.trajectoryMat);
    this.trajectoryLine.visible = false;
    this.trajectoryLine.frustumCulled = false;
    scene.add(this.trajectoryLine);

    this.trajectoryBeads = new THREE.InstancedMesh(
      this.trajectoryBeadGeo,
      this.trajectoryBeadMat,
      TRAJ_BEADS
    );
    this.trajectoryBeads.visible = false;
    this.trajectoryBeads.frustumCulled = false;
    scene.add(this.trajectoryBeads);

    this.landingRing = new THREE.Mesh(this.landingRingGeo, this.landingRingMat);
    this.landingRing.rotation.x = -Math.PI / 2;
    this.landingRing.visible = false;
    scene.add(this.landingRing);

    this.landingOuterRing = new THREE.Mesh(this.landingOuterRingGeo, this.landingOuterRingMat);
    this.landingOuterRing.rotation.x = -Math.PI / 2;
    this.landingOuterRing.visible = false;
    scene.add(this.landingOuterRing);

    this.landingBeacon = new THREE.Mesh(this.landingBeaconGeo, this.landingBeaconMat);
    this.landingBeacon.visible = false;
    scene.add(this.landingBeacon);

    this.bounceRing = new THREE.Mesh(this.bounceRingGeo, this.bounceRingMat);
    this.bounceRing.visible = false;
    scene.add(this.bounceRing);
  }

  public isVisible(): boolean {
    return Boolean(this.trajectoryLine?.visible || this.trajectoryBeads?.visible);
  }

  public hide() {
    if (!this.trajectoryLine) return;
    this.trajectoryLine.visible = false;
    this.trajectoryBeads.visible = false;
    this.landingRing.visible = false;
    this.landingOuterRing.visible = false;
    this.landingBeacon.visible = false;
    this.bounceRing.visible = false;
  }

  public update(
    activeGrenade: GrenadeType,
    isCharging: boolean,
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    checkAabb: (x: number, y: number, z: number, height: number, radius?: number) => unknown
  ) {
    const gColor =
      activeGrenade === 'smoke'
        ? 0x2ef2a8
        : activeGrenade === 'flash'
          ? 0x38d9ff
          : 0xff7b24;
    this.trajectoryMat.color.setHex(gColor);
    this.trajectoryMat.opacity = isCharging ? 0.92 : 0.62;
    this.trajectoryBeadMat.color.setHex(gColor);
    this.trajectoryBeadMat.opacity = isCharging ? 0.96 : 0.72;
    this.landingRingMat.color.setHex(gColor);
    this.landingOuterRingMat.color.setHex(gColor);
    this.landingBeaconMat.color.setHex(gColor);

    const pos = origin.clone();
    const v = vel.clone();
    const simDt = 0.048;
    const landingPoint = pos.clone();
    let landed = false;
    let bouncePoint: THREE.Vector3 | null = null;
    const bounceNormal = new THREE.Vector3(0, 1, 0);
    let activeSteps = TRAJ_STEPS;

    for (let i = 0; i < TRAJ_STEPS; i++) {
      this.trajectoryPositions[i * 3] = pos.x;
      this.trajectoryPositions[i * 3 + 1] = pos.y;
      this.trajectoryPositions[i * 3 + 2] = pos.z;

      if (!landed) {
        v.y -= GRENADE_GRAVITY * simDt;
        const nx = pos.x + v.x * simDt;
        const ny = pos.y + v.y * simDt;
        const nz = pos.z + v.z * simDt;

        if (checkAabb(nx, pos.y, pos.z, 0.14, 0.12)) {
          if (!bouncePoint) {
            bouncePoint = pos.clone();
            bounceNormal.set(v.x > 0 ? -1 : 1, 0, 0);
          }
          v.x *= -0.45;
          v.z *= 0.78;
        } else {
          pos.x = nx;
        }

        if (checkAabb(pos.x, pos.y, nz, 0.14, 0.12)) {
          if (!bouncePoint) {
            bouncePoint = pos.clone();
            bounceNormal.set(0, 0, v.z > 0 ? -1 : 1);
          }
          v.z *= -0.45;
          v.x *= 0.78;
        } else {
          pos.z = nz;
        }

        if (ny <= 0.08) {
          pos.y = 0.08;
          landingPoint.copy(pos);
          if (activeGrenade === 'molotov') {
            landed = true;
            activeSteps = i + 1;
          } else {
            if (!bouncePoint) {
              bouncePoint = pos.clone();
              bounceNormal.set(0, 1, 0);
            }
            v.y = Math.abs(v.y) * 0.42;
            v.x *= 0.72;
            v.z *= 0.72;
            if (v.lengthSq() < 0.8) {
              landed = true;
              activeSteps = i + 1;
            }
          }
        } else if (checkAabb(pos.x, ny, pos.z, 0.14, 0.12)) {
          v.y *= -0.42;
        } else {
          pos.y = ny;
          landingPoint.copy(pos);
        }
      }
    }

    const now = performance.now();
    const travelPhase = (now * 0.0026) % 1;
    const maxIdx = Math.max(2, activeSteps - 1);
    for (let b = 0; b < TRAJ_BEADS; b++) {
      const frac = ((b + travelPhase) / TRAJ_BEADS) * maxIdx;
      const idx0 = Math.min(maxIdx - 1, Math.floor(frac));
      const idx1 = Math.min(maxIdx, idx0 + 1);
      const t = frac - idx0;

      const bx = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3],
        this.trajectoryPositions[idx1 * 3],
        t
      );
      const by = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3 + 1],
        this.trajectoryPositions[idx1 * 3 + 1],
        t
      );
      const bz = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3 + 2],
        this.trajectoryPositions[idx1 * 3 + 2],
        t
      );

      const normT = b / TRAJ_BEADS;
      const pulse = (isCharging ? 1.18 : 0.86) * (0.65 + 0.55 * Math.sin(normT * Math.PI));
      _trajDummy.position.set(bx, by, bz);
      _trajDummy.scale.setScalar(pulse);
      _trajDummy.updateMatrix();
      this.trajectoryBeads.setMatrixAt(b, _trajDummy.matrix);
    }
    this.trajectoryBeads.instanceMatrix.needsUpdate = true;

    (this.trajectoryGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.trajectoryLine.visible = true;
    this.trajectoryBeads.visible = true;

    const ringY = Math.max(0.06, landingPoint.y + 0.03);
    this.landingRing.position.set(landingPoint.x, ringY, landingPoint.z);
    this.landingRing.visible = true;

    const blastScale =
      activeGrenade === 'smoke'
        ? 2.2
        : activeGrenade === 'molotov'
          ? 2.35
          : 1.5;
    const ringPulse = blastScale * (0.9 + 0.14 * Math.sin(now * 0.008));
    this.landingOuterRing.position.set(landingPoint.x, ringY + 0.01, landingPoint.z);
    this.landingOuterRing.scale.setScalar(ringPulse);
    this.landingOuterRingMat.opacity = isCharging ? 0.62 : 0.36;
    this.landingOuterRing.visible = true;

    this.landingBeacon.position.set(landingPoint.x, ringY + 0.72, landingPoint.z);
    this.landingBeaconMat.opacity = isCharging ? 0.5 : 0.28;
    this.landingBeacon.visible = true;

    if (bouncePoint && bouncePoint.distanceToSquared(landingPoint) > 0.6) {
      this.bounceRing.position.copy(bouncePoint).addScaledVector(bounceNormal, 0.04);
      this.bounceRing.lookAt(
        bouncePoint.x + bounceNormal.x,
        bouncePoint.y + bounceNormal.y,
        bouncePoint.z + bounceNormal.z
      );
      this.bounceRing.visible = true;
    } else {
      this.bounceRing.visible = false;
    }
  }

  public dispose(scene: THREE.Scene | undefined) {
    if (this.trajectoryLine) {
      scene?.remove(
        this.trajectoryLine,
        this.trajectoryBeads,
        this.landingRing,
        this.landingOuterRing,
        this.landingBeacon,
        this.bounceRing
      );
    }
    this.trajectoryGeo.dispose();
    this.trajectoryMat.dispose();
    this.trajectoryBeadGeo.dispose();
    this.trajectoryBeadMat.dispose();
    this.landingRingGeo.dispose();
    this.landingRingMat.dispose();
    this.landingOuterRingGeo.dispose();
    this.landingOuterRingMat.dispose();
    this.landingBeaconGeo.dispose();
    this.landingBeaconMat.dispose();
    this.bounceRingGeo.dispose();
    this.bounceRingMat.dispose();
  }
}
