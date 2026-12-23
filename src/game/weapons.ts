import * as THREE from 'three';
import type { ArenaMaterials } from './materials';
import type { WeaponId } from './types';

export interface WeaponRig {
  pivot: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleFlash: THREE.Mesh;
  setWeapon: (id: WeaponId) => void;
  triggerMuzzleFlash: () => void;
  dispose: () => void;
}

export function createWeaponRig(camera: THREE.PerspectiveCamera, mats: ArenaMaterials): WeaponRig {
  const pivot = new THREE.Group();
  camera.add(pivot);

  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Pre-build all 3 multi-part tactical weapon models so switching has zero GC/stutter
  const models: Record<WeaponId, THREE.Group> = {
    1: new THREE.Group(),
    2: new THREE.Group(),
    3: new THREE.Group(),
  };

  // --- 1. AK-47 (9-part composite rifle) ---
  {
    const g = models[1];
    const receiver = new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.072, 0.34)), mats.gunMetal);
    receiver.position.set(0, 0, -0.02);

    const dustCover = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.026, 0.028, 0.28, 10)),
      mats.gunMetal
    );
    dustCover.rotation.x = Math.PI / 2;
    dustCover.position.set(0, 0.032, -0.01);

    const barrel = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.011, 0.012, 0.38, 12)),
      mats.gunMetal
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.36);

    const gasTube = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 10)),
      mats.gunMetal
    );
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.034, -0.28);

    const frontSight = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.042, 0.022)), mats.gunMetal);
    frontSight.position.set(0, 0.034, -0.52);

    const handguardLower = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.052, 0.044, 0.21)),
      mats.gunWood
    );
    handguardLower.position.set(0, -0.005, -0.26);

    const handguardUpper = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.046, 0.026, 0.17)),
      mats.gunWood
    );
    handguardUpper.position.set(0, 0.026, -0.25);

    const stock = new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.078, 0.22)), mats.gunWood);
    stock.position.set(0, -0.022, 0.23);
    stock.rotation.x = -0.14;

    const mag = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.19, 0.072)), mats.gunGrip);
    mag.position.set(0, -0.115, -0.08);
    mag.rotation.x = 0.28;

    const pistolGrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.11, 0.048)), mats.gunGrip);
    pistolGrip.position.set(0, -0.078, 0.07);
    pistolGrip.rotation.x = -0.34;

    g.add(
      receiver,
      dustCover,
      barrel,
      gasTube,
      frontSight,
      handguardLower,
      handguardUpper,
      stock,
      mag,
      pistolGrip
    );
    g.position.set(0.24, -0.22, -0.44);
  }

  // --- 2. Desert Eagle | Gold Tactical (6-part composite heavy pistol) ---
  {
    const g = models[2];
    const slide = new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.052, 0.27)), mats.gunGold);
    slide.position.set(0, 0.012, -0.04);

    const lowerFrame = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.026, 0.23)), mats.gunMetal);
    lowerFrame.position.set(0, -0.022, -0.02);

    const barrelRib = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.012, 0.24)), mats.gunMetal);
    barrelRib.position.set(0, 0.04, -0.05);

    const grip = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.125, 0.062)), mats.gunGrip);
    grip.position.set(0, -0.082, 0.072);
    grip.rotation.x = -0.24;

    const triggerGuard = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.016, 0.032, 0.055)),
      mats.gunMetal
    );
    triggerGuard.position.set(0, -0.048, 0.005);

    const sightRear = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.014, 0.016)), mats.gunMetal);
    sightRear.position.set(0, 0.042, 0.078);

    g.add(slide, lowerFrame, barrelRib, grip, triggerGuard, sightRear);
    g.position.set(0.21, -0.195, -0.41);
  }

  // --- 3. M9 Bayonet (5-part composite tactical blade) ---
  {
    const g = models[3];
    const bladeMain = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.042, 0.22)), mats.gunGold);
    bladeMain.position.set(0, 0, -0.13);

    const bladeTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.075, 4)), mats.gunGold);
    bladeTip.rotation.x = -Math.PI / 2;
    bladeTip.rotation.z = Math.PI / 4;
    bladeTip.scale.set(0.24, 1, 1);
    bladeTip.position.set(0, 0, -0.275);

    const guard = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.072, 0.016)), mats.gunMetal);
    guard.position.set(0, 0, -0.015);

    const handle = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.018, 0.02, 0.125, 10)),
      mats.gunGrip
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.052);

    const pommel = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.021, 0.021, 0.02, 10)),
      mats.gunMetal
    );
    pommel.rotation.x = Math.PI / 2;
    pommel.position.set(0, 0, 0.12);

    g.add(bladeMain, bladeTip, guard, handle, pommel);
    g.position.set(0.24, -0.21, -0.37);
    g.rotation.set(0.08, 0.24, -0.12);
  }

  pivot.add(models[1], models[2], models[3]);
  models[2].visible = false;
  models[3].visible = false;

  // Muzzle flash star mesh + dynamic point light
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd26a,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flashGeo = track(new THREE.OctahedronGeometry(0.075, 0));
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.set(0.24, -0.18, -1.0);
  muzzleFlash.visible = false;
  camera.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffb44c, 0, 7.5);
  muzzleLight.position.set(0.24, -0.16, -0.92);
  camera.add(muzzleLight);

  let flashTimeout = 0;

  return {
    pivot,
    muzzleLight,
    muzzleFlash,
    setWeapon: (id: WeaponId) => {
      models[1].visible = id === 1;
      models[2].visible = id === 2;
      models[3].visible = id === 3;
      muzzleFlash.position.set(id === 2 ? 0.21 : 0.24, id === 2 ? -0.165 : -0.185, id === 2 ? -0.68 : -0.99);
    },
    triggerMuzzleFlash: () => {
      window.clearTimeout(flashTimeout);
      muzzleLight.intensity = 6.5;
      muzzleFlash.visible = true;
      muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.55;
      muzzleFlash.scale.set(s, s, s * 1.4);
      flashTimeout = window.setTimeout(() => {
        muzzleLight.intensity = 0;
        muzzleFlash.visible = false;
      }, 42);
    },
    dispose: () => {
      window.clearTimeout(flashTimeout);
      camera.remove(pivot, muzzleLight, muzzleFlash);
      geometries.forEach((g) => g.dispose());
      flashMat.dispose();
    },
  };
}
