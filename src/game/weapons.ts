import * as THREE from 'three';
import type { ArenaMaterials } from './materials';
import type { GrenadeType, WeaponKey } from './types';

export type HeldViewItem = WeaponKey | `grenade_${GrenadeType}`;

export interface WeaponRig {
  pivot: THREE.Group;
  muzzleLight: THREE.PointLight;
  muzzleFlash: THREE.Group;
  setHeldItem: (item: HeldViewItem) => void;
  triggerMuzzleFlash: (silenced?: boolean) => void;
  dispose: () => void;
}

export function createWeaponRig(parent: THREE.Object3D, mats: ArenaMaterials): WeaponRig {
  const pivot = new THREE.Group();
  parent.add(pivot);

  const geometries: THREE.BufferGeometry[] = [];
  const extraMats: THREE.Material[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    extraMats.push(m);
    return m;
  };

  // Crisp anime cel-shaded inverted-hull outline for hero weapon parts
  const outline = (mesh: THREE.Mesh, sx = 1.06, sy = 1.06, sz = 1.03) => {
    const shell = new THREE.Mesh(mesh.geometry, mats.inkOutlineMat);
    shell.scale.set(sx, sy, sz);
    mesh.add(shell);
    return mesh;
  };

  // Shared helper to attach sculpted anime tactical gloved right/left hands to a weapon
  const addGlovedHands = (
    g: THREE.Group,
    rightPos: [number, number, number],
    leftPos?: [number, number, number]
  ) => {
    const rPalm = outline(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.062, 0.072)), mats.gloveFabric),
      1.07,
      1.07,
      1.06
    );
    rPalm.position.set(rightPos[0], rightPos[1], rightPos[2]);
    const rKnuckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.022, 0.028)), mats.gunGrip);
    rKnuckle.position.set(rightPos[0], rightPos[1] + 0.015, rightPos[2] - 0.026);
    const rArm = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.044, 0.26, 8)), mats.sleeveFabric),
      1.07,
      1.02,
      1.07
    );
    rArm.rotation.x = Math.PI / 2 - 0.28;
    rArm.rotation.z = -0.18;
    rArm.position.set(rightPos[0] + 0.032, rightPos[1] - 0.055, rightPos[2] + 0.14);
    g.add(rPalm, rKnuckle, rArm);

    if (leftPos) {
      const lPalm = outline(
        new THREE.Mesh(track(new THREE.BoxGeometry(0.054, 0.052, 0.076)), mats.gloveFabric),
        1.07,
        1.07,
        1.06
      );
      lPalm.position.set(leftPos[0], leftPos[1], leftPos[2]);
      const lArm = outline(
        new THREE.Mesh(track(new THREE.CylinderGeometry(0.035, 0.043, 0.28, 8)), mats.sleeveFabric),
        1.07,
        1.02,
        1.07
      );
      lArm.rotation.x = Math.PI / 2 - 0.18;
      lArm.rotation.z = 0.55;
      lArm.position.set(leftPos[0] - 0.1, leftPos[1] - 0.05, leftPos[2] + 0.12);
      g.add(lPalm, lArm);
    }
  };

  // Illuminated holographic reflex sight module
  const addHoloSight = (g: THREE.Group, y: number, z: number) => {
    const housing = outline(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.034, 0.058)), mats.gunMetal),
      1.07,
      1.07,
      1.05
    );
    housing.position.set(0, y, z);
    const hood = new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.008, 0.06)), mats.gunGrip);
    hood.position.set(0, y + 0.02, z);
    const dot = new THREE.Mesh(track(new THREE.BoxGeometry(0.005, 0.005, 0.005)), mats.gunHolo);
    dot.position.set(0, y + 0.003, z - 0.01);
    g.add(housing, hood, dot);
  };

  const models: Record<HeldViewItem, THREE.Group> = {
    usps: new THREE.Group(),
    glock: new THREE.Group(),
    deagle: new THREE.Group(),
    mp9: new THREE.Group(),
    nova: new THREE.Group(),
    p90: new THREE.Group(),
    m4a1s: new THREE.Group(),
    ak47: new THREE.Group(),
    negev: new THREE.Group(),
    awp: new THREE.Group(),
    knife: new THREE.Group(),
    grenade_smoke: new THREE.Group(),
    grenade_flash: new THREE.Group(),
    grenade_molotov: new THREE.Group(),
  };

  // --- USP-S (Starter Silenced Pistol) ---
  {
    const g = models.usps;
    const slide = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.042, 0.215)), mats.gunMetal));
    slide.position.set(0, 0.012, -0.02);
    const ejectionPort = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.018, 0.048)), mats.gunChrome);
    ejectionPort.position.set(0.001, 0.02, -0.02);
    const frame = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.033, 0.022, 0.195)), mats.gunGrip));
    frame.position.set(0, -0.018, -0.01);
    const suppressor = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 12)), mats.gunMetal),
      1.1,
      1.02,
      1.1
    );
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.013, -0.23);
    const sightFront = new THREE.Mesh(track(new THREE.BoxGeometry(0.006, 0.008, 0.008)), mats.gunHolo);
    sightFront.position.set(0, 0.038, -0.11);
    const grip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.115, 0.052)), mats.gunGrip));
    grip.position.set(0, -0.075, 0.062);
    grip.rotation.x = -0.22;
    g.add(slide, ejectionPort, frame, suppressor, sightFront, grip);
    addGlovedHands(g, [0.005, -0.075, 0.075]);
    g.position.set(0.21, -0.195, -0.4);
  }

  // --- Glock-18 Tactical Polymer Pistol ---
  {
    const g = models.glock;
    const slide = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.038, 0.21)), mats.gunGrip));
    slide.position.set(0, 0.012, -0.02);
    const topStrip = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.008, 0.2)), mats.gunMetal);
    topStrip.position.set(0, 0.033, -0.02);
    const frame = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.02, 0.19)), mats.gunOlive));
    frame.position.set(0, -0.016, -0.012);
    const muzzle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.01, 0.01, 0.035, 10)), mats.gunChrome);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.014, -0.13);
    const extMag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.145, 0.044)), mats.gunMetal));
    extMag.position.set(0, -0.088, 0.068);
    extMag.rotation.x = -0.24;
    const sight = new THREE.Mesh(track(new THREE.BoxGeometry(0.006, 0.007, 0.007)), mats.gunHolo);
    sight.position.set(0, 0.04, -0.11);
    g.add(slide, topStrip, frame, muzzle, extMag, sight);
    addGlovedHands(g, [0.005, -0.072, 0.074]);
    g.position.set(0.21, -0.195, -0.4);
  }

  // --- Desert Eagle | Gold Tactical ---
  {
    const g = models.deagle;
    const slide = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.052, 0.275)), mats.gunGold));
    slide.position.set(0, 0.012, -0.04);
    const lowerFrame = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.026, 0.235)), mats.gunMetal));
    lowerFrame.position.set(0, -0.022, -0.02);
    const barrelRib = new THREE.Mesh(track(new THREE.BoxGeometry(0.022, 0.012, 0.25)), mats.gunMetal);
    barrelRib.position.set(0, 0.042, -0.05);
    const muzzle = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 10)), mats.gunGrip);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.016, -0.185);
    const grip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.125, 0.062)), mats.gunGrip));
    grip.position.set(0, -0.082, 0.072);
    grip.rotation.x = -0.24;
    g.add(slide, lowerFrame, barrelRib, muzzle, grip);
    addGlovedHands(g, [0.006, -0.078, 0.082]);
    g.position.set(0.21, -0.195, -0.41);
  }

  // --- MP9 Compact Tactical SMG ---
  {
    const g = models.mp9;
    const body = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.054, 0.075, 0.31)), mats.gunGrip));
    body.position.set(0, 0, -0.06);
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.014, 0.27)), mats.gunMetal);
    rail.position.set(0, 0.044, -0.06);
    addHoloSight(g, 0.066, -0.03);
    const barrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.013, 0.15, 10)), mats.gunChrome),
      1.12,
      1.02,
      1.12
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.01, -0.27);
    const foregrip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.095, 0.032)), mats.gunGrip));
    foregrip.position.set(0, -0.075, -0.16);
    const mag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.21, 0.044)), mats.gunMetal));
    mag.position.set(0, -0.11, 0.04);
    mag.rotation.x = -0.1;
    g.add(body, rail, barrel, foregrip, mag);
    addGlovedHands(g, [0.008, -0.072, 0.052], [-0.006, -0.068, -0.16]);
    g.position.set(0.22, -0.2, -0.39);
  }

  // --- Nova Tactical Pump Shotgun ---
  {
    const g = models.nova;
    const receiver = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.076, 0.3)), mats.gunMetal));
    receiver.position.set(0, 0.004, -0.02);
    const bolt = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.022, 0.065)), mats.gunChrome);
    bolt.position.set(0.002, 0.014, -0.04);
    const barrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.017, 0.54, 12)), mats.gunMetal),
      1.1,
      1.01,
      1.1
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.024, -0.4);
    const magTube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 10)), mats.gunGrip);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.006, -0.36);
    const pump = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.026, 0.21, 10)), mats.gunOlive),
      1.08,
      1.02,
      1.08
    );
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.008, -0.34);
    const stock = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.088, 0.26)), mats.gunGrip));
    stock.position.set(0, -0.036, 0.23);
    stock.rotation.x = -0.16;
    const beadSight = new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.012, 0.012)), mats.gunHolo);
    beadSight.position.set(0, 0.046, -0.65);
    g.add(receiver, bolt, barrel, magTube, pump, stock, beadSight);
    addGlovedHands(g, [0.006, -0.056, 0.1], [-0.008, -0.032, -0.33]);
    g.position.set(0.24, -0.22, -0.42);
  }

  // --- P90 Bullpup 50-Round SMG ---
  {
    const g = models.p90;
    const chassis = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.058, 0.095, 0.44)), mats.gunGrip));
    chassis.position.set(0, -0.01, -0.02);
    const topMagMat = trackMat(
      new THREE.MeshToonMaterial({
        color: 0xe67e22,
        gradientMap: mats.toonGradient,
        transparent: true,
        opacity: 0.88,
      })
    );
    const topMag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.028, 0.26)), topMagMat));
    topMag.position.set(0, 0.05, -0.05);
    const sightBridge = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.04, 0.055, 0.11)), mats.gunMetal));
    sightBridge.position.set(0, 0.07, -0.16);
    addHoloSight(g, 0.106, -0.16);
    const barrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 10)), mats.gunChrome),
      1.12,
      1.02,
      1.12
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.28);
    g.add(chassis, topMag, sightBridge, barrel);
    addGlovedHands(g, [0.008, -0.068, 0.02], [-0.008, -0.058, -0.17]);
    g.position.set(0.23, -0.22, -0.4);
  }

  // --- M4A1-S Silenced Rifle ---
  {
    const g = models.m4a1s;
    const receiver = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.052, 0.07, 0.32)), mats.gunMetal));
    receiver.position.set(0, 0, -0.02);
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.012, 0.3)), mats.gunChrome);
    rail.position.set(0, 0.042, -0.02);
    addHoloSight(g, 0.062, -0.02);
    const handguard = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10)), mats.gunGrip),
      1.08,
      1.02,
      1.08
    );
    handguard.rotation.x = Math.PI / 2;
    handguard.position.set(0, 0.008, -0.28);
    const suppressor = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.019, 0.29, 12)), mats.gunMetal),
      1.1,
      1.01,
      1.1
    );
    suppressor.rotation.x = Math.PI / 2;
    suppressor.position.set(0, 0.01, -0.53);
    const mag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.165, 0.062)), mats.gunMetal));
    mag.position.set(0, -0.1, -0.09);
    mag.rotation.x = 0.14;
    const grip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.1, 0.046)), mats.gunGrip));
    grip.position.set(0, -0.075, 0.07);
    grip.rotation.x = -0.3;
    const stock = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.044, 0.076, 0.2)), mats.gunGrip));
    stock.position.set(0, -0.012, 0.22);
    g.add(receiver, rail, handguard, suppressor, mag, grip, stock);
    addGlovedHands(g, [0.008, -0.074, 0.076], [-0.01, -0.024, -0.26]);
    g.position.set(0.24, -0.22, -0.44);
  }

  // --- AK-47 Classic Rifle ---
  {
    const g = models.ak47;
    const receiver = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.056, 0.072, 0.34)), mats.gunMetal));
    receiver.position.set(0, 0, -0.02);
    const dustCover = new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.028, 0.28, 10)), mats.gunMetal);
    dustCover.rotation.x = Math.PI / 2;
    dustCover.position.set(0, 0.034, -0.01);
    const boltHandle = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.012, 0.018)), mats.gunChrome);
    boltHandle.position.set(0.034, 0.014, -0.06);
    const barrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.011, 0.012, 0.4, 12)), mats.gunMetal),
      1.14,
      1.01,
      1.14
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.012, -0.37);
    const gasTube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 10)), mats.gunMetal);
    gasTube.rotation.x = Math.PI / 2;
    gasTube.position.set(0, 0.034, -0.28);
    const frontSight = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.044, 0.022)), mats.gunMetal);
    frontSight.position.set(0, 0.036, -0.53);
    const handguardLower = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.054, 0.048, 0.22)), mats.gunWood));
    handguardLower.position.set(0, -0.004, -0.26);
    const stock = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.046, 0.078, 0.22)), mats.gunWood));
    stock.position.set(0, -0.022, 0.23);
    stock.rotation.x = -0.14;
    const mag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.2, 0.072)), mats.gunGrip));
    mag.position.set(0, -0.118, -0.08);
    mag.rotation.x = 0.28;
    const pistolGrip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.034, 0.11, 0.048)), mats.gunGrip));
    pistolGrip.position.set(0, -0.078, 0.07);
    pistolGrip.rotation.x = -0.34;
    g.add(
      receiver,
      dustCover,
      boltHandle,
      barrel,
      gasTube,
      frontSight,
      handguardLower,
      stock,
      mag,
      pistolGrip
    );
    addGlovedHands(g, [0.008, -0.074, 0.075], [-0.01, -0.026, -0.25]);
    g.position.set(0.24, -0.22, -0.44);
  }

  // --- Negev Heavy Suppression LMG ---
  {
    const g = models.negev;
    const receiver = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.076, 0.088, 0.42)), mats.gunMetal));
    receiver.position.set(0, 0.004, -0.05);
    const feedCover = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.068, 0.022, 0.24)), mats.gunGrip));
    feedCover.position.set(0, 0.058, -0.03);
    addHoloSight(g, 0.084, -0.01);
    const ammoBox = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.135, 0.13)), mats.gunOlive));
    ammoBox.position.set(-0.02, -0.098, -0.1);
    const belt = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.065, 0.055)), mats.gunGold));
    belt.position.set(-0.045, -0.01, -0.1);
    belt.rotation.z = -0.35;
    const barrelShroud = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.026, 0.028, 0.32, 10)), mats.gunGrip),
      1.08,
      1.02,
      1.08
    );
    barrelShroud.rotation.x = Math.PI / 2;
    barrelShroud.position.set(0, 0.012, -0.38);
    const heavyBarrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.016, 0.46, 12)), mats.gunChrome),
      1.12,
      1.01,
      1.12
    );
    heavyBarrel.rotation.x = Math.PI / 2;
    heavyBarrel.position.set(0, 0.012, -0.48);
    const bipodL = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6)), mats.gunMetal);
    bipodL.rotation.x = Math.PI / 2;
    bipodL.position.set(-0.032, -0.028, -0.44);
    const bipodR = new THREE.Mesh(track(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 6)), mats.gunMetal);
    bipodR.rotation.x = Math.PI / 2;
    bipodR.position.set(0.032, -0.028, -0.44);
    const grip = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.11, 0.052)), mats.gunGrip));
    grip.position.set(0, -0.078, 0.09);
    grip.rotation.x = -0.28;
    g.add(receiver, feedCover, ammoBox, belt, barrelShroud, heavyBarrel, bipodL, bipodR, grip);
    addGlovedHands(g, [0.008, -0.075, 0.095], [-0.015, -0.045, -0.32]);
    g.position.set(0.25, -0.23, -0.43);
  }

  // --- AWP Heavy Bolt-Action Sniper Rifle ---
  {
    const g = models.awp;
    const chassis = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.058, 0.076, 0.56)), mats.gunOlive));
    chassis.position.set(0, -0.01, -0.06);
    const stock = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.095, 0.24)), mats.gunOlive));
    stock.position.set(0, -0.02, 0.28);
    const boltKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 8, 8)), mats.gunChrome);
    boltKnob.position.set(0.044, 0.018, 0.02);
    const barrel = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.018, 0.64, 12)), mats.gunMetal),
      1.12,
      1.01,
      1.12
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.024, -0.53);
    const muzzleBrake = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.036, 0.075)), mats.gunMetal));
    muzzleBrake.position.set(0, 0.024, -0.86);
    const scopeTube = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.02, 0.32, 12)), mats.gunMetal),
      1.1,
      1.02,
      1.1
    );
    scopeTube.rotation.x = Math.PI / 2;
    scopeTube.position.set(0, 0.078, -0.06);
    const scopeBell = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.029, 0.02, 0.08, 12)), mats.gunMetal),
      1.08,
      1.04,
      1.08
    );
    scopeBell.rotation.x = Math.PI / 2;
    scopeBell.position.set(0, 0.078, -0.23);
    const scopeRingF = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.04, 0.022)), mats.gunGrip);
    scopeRingF.position.set(0, 0.05, -0.14);
    const scopeRingR = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.04, 0.022)), mats.gunGrip);
    scopeRingR.position.set(0, 0.05, 0.02);
    const mag = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.1, 0.08)), mats.gunGrip));
    mag.position.set(0, -0.08, -0.1);
    g.add(chassis, stock, boltKnob, barrel, muzzleBrake, scopeTube, scopeBell, scopeRingF, scopeRingR, mag);
    addGlovedHands(g, [0.008, -0.062, 0.14], [-0.01, -0.038, -0.24]);
    g.position.set(0.25, -0.23, -0.42);
  }

  // --- M9 Bayonet (Anime Chrome + Gold Edge) ---
  {
    const g = models.knife;
    const bladeMain = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.009, 0.044, 0.23)), mats.gunChrome), 1.35, 1.07, 1.03);
    bladeMain.position.set(0, 0, -0.13);
    const bladeEdge = new THREE.Mesh(track(new THREE.BoxGeometry(0.011, 0.012, 0.22)), mats.gunGold);
    bladeEdge.position.set(0, -0.018, -0.13);
    const bladeTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.025, 0.08, 4)), mats.gunChrome);
    bladeTip.rotation.x = -Math.PI / 2;
    bladeTip.rotation.z = Math.PI / 4;
    bladeTip.scale.set(0.24, 1, 1);
    bladeTip.position.set(0, 0, -0.28);
    const guard = outline(new THREE.Mesh(track(new THREE.BoxGeometry(0.02, 0.076, 0.018)), mats.gunMetal));
    guard.position.set(0, 0, -0.015);
    const handle = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.019, 0.021, 0.13, 10)), mats.gunOlive),
      1.1,
      1.04,
      1.1
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0, 0.052);
    const pommel = new THREE.Mesh(track(new THREE.CylinderGeometry(0.022, 0.022, 0.02, 10)), mats.gunMetal);
    pommel.rotation.x = Math.PI / 2;
    pommel.position.set(0, 0, 0.12);
    g.add(bladeMain, bladeEdge, bladeTip, guard, handle, pommel);
    addGlovedHands(g, [0.005, -0.015, 0.055]);
    g.position.set(0.24, -0.21, -0.37);
    g.rotation.set(0.08, 0.24, -0.12);
  }

  // --- Tactical Grenades in Hand ---
  const buildCanister = (g: THREE.Group, bodyMat: THREE.Material, stripeHex: number) => {
    const can = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.135, 12)), bodyMat),
      1.08,
      1.04,
      1.08
    );
    const cap = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.034, 0.028, 10)), mats.gunMetal);
    cap.position.y = 0.08;
    const spoon = new THREE.Mesh(track(new THREE.BoxGeometry(0.014, 0.1, 0.014)), mats.gunChrome);
    spoon.position.set(0.04, 0.02, 0);
    const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.015, 0.003, 6, 12)), mats.gunGold);
    ring.position.set(-0.026, 0.085, 0);
    const stripeMat = trackMat(
      new THREE.MeshToonMaterial({ color: stripeHex, gradientMap: mats.toonGradient })
    );
    const stripe = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.038, 0.038, 0.022, 12)),
      stripeMat
    );
    stripe.position.y = 0.015;
    g.add(can, cap, spoon, ring, stripe);
    addGlovedHands(g, [0.015, -0.04, 0.02]);
    g.position.set(0.22, -0.22, -0.4);
    g.rotation.set(0.15, 0.1, -0.18);
  };

  buildCanister(models.grenade_smoke, mats.smokeCanMat, 0x34d399);
  buildCanister(models.grenade_flash, mats.flashCanMat, 0x38bdf8);

  // Molotov bottle + lit rag
  {
    const g = models.grenade_molotov;
    const bottle = outline(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.04, 0.14, 12)), mats.molotovGlassMat),
      1.08,
      1.04,
      1.08
    );
    const neck = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.014, 0.028, 0.075, 10)),
      mats.molotovGlassMat
    );
    neck.position.y = 0.105;
    const rag = new THREE.Mesh(track(new THREE.ConeGeometry(0.026, 0.085, 7)), mats.molotovClothMat);
    rag.position.set(0, 0.175, 0);
    rag.rotation.z = -0.25;
    g.add(bottle, neck, rag);
    addGlovedHands(g, [0.015, -0.04, 0.02]);
    g.position.set(0.22, -0.23, -0.42);
    g.rotation.set(0.14, 0.1, -0.15);
  }

  Object.values(models).forEach((m, idx) => {
    m.visible = idx === 0;
    pivot.add(m);
  });

  // Crisp anime starburst muzzle flash (two crossed cel-styled spikes)
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfff099,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const flashCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  const muzzleFlash = new THREE.Group();
  const flashStar = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.085, 0)), flashMat);
  flashStar.scale.set(1.2, 1.2, 0.7);
  const flashCore = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.042, 0)), flashCoreMat);
  muzzleFlash.add(flashStar, flashCore);
  muzzleFlash.position.set(0.24, -0.18, -0.95);
  muzzleFlash.visible = false;
  parent.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffcf6b, 0, 7.5);
  muzzleLight.position.set(0.24, -0.16, -0.9);
  parent.add(muzzleLight);

  let flashTimeout = 0;

  return {
    pivot,
    muzzleLight,
    muzzleFlash,
    setHeldItem: (item: HeldViewItem) => {
      (Object.keys(models) as HeldViewItem[]).forEach((k) => {
        models[k].visible = k === item;
      });
      const zMap: Partial<Record<HeldViewItem, number>> = {
        usps: -0.72,
        glock: -0.64,
        deagle: -0.68,
        mp9: -0.7,
        nova: -1.1,
        p90: -0.74,
        m4a1s: -1.12,
        ak47: -1.0,
        negev: -1.16,
        awp: -1.28,
      };
      muzzleFlash.position.set(0.23, -0.18, zMap[item] ?? -0.9);
    },
    triggerMuzzleFlash: (silenced = false) => {
      window.clearTimeout(flashTimeout);
      muzzleLight.intensity = silenced ? 1.8 : 6.5;
      muzzleFlash.visible = !silenced;
      muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
      const s = 0.8 + Math.random() * 0.55;
      muzzleFlash.scale.set(s, s, s * 1.35);
      flashTimeout = window.setTimeout(() => {
        muzzleLight.intensity = 0;
        muzzleFlash.visible = false;
      }, 42);
    },
    dispose: () => {
      window.clearTimeout(flashTimeout);
      parent.remove(pivot, muzzleLight, muzzleFlash);
      geometries.forEach((g) => g.dispose());
      extraMats.forEach((m) => m.dispose());
    },
  };
}
