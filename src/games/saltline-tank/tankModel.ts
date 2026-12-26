import * as THREE from 'three';
import type { TankTextureBundle } from './tankTextures';

export type TankVariant = 'player' | 'enemy_medium' | 'enemy_heavy' | 'enemy_boss';

export interface TankVisualRig {
  root: THREE.Group;
  hullTiltGroup: THREE.Group;
  turretPivot: THREE.Group;
  gunPitchPivot: THREE.Group;
  barrelRecoilGroup: THREE.Group;
  muzzleNode: THREE.Object3D;
  gunnerSightNode: THREE.Object3D;
  muzzleFlashMesh: THREE.Mesh;
  muzzleLight: THREE.PointLight | null;
  leftRoadWheels: THREE.Object3D[];
  rightRoadWheels: THREE.Object3D[];
  leftTrackTex: THREE.Texture;
  rightTrackTex: THREE.Texture;
  antennas: THREE.Object3D[];
  dispose: () => void;
}

/**
 * Builds an anatomically authentic, multi-part Modern Main Battle Tank (Type 99A / Leopard 2A7 inspired):
 * - Forward direction is -Z; bottom of tracks rests flush at Y = 0.
 * - Sloped welded composite hull with modular glacis ERA cassettes, side armor skirts,
 *   14 dual rubber-tired road wheels, rear sprockets, scrolling left/right rubber-pad tracks,
 *   engine deck radiator louvers, rear fuel drums & armored headlights.
 * - Arrowhead composite wedge turret with V-angled ERA cheek blocks, CITV panoramic thermal sight,
 *   gunner primary sight housing, dual 6-tube smoke grenade launchers, roof 12.7mm MG, rear bustle rack,
 *   whip antennas, and a 125mm smoothbore thermal-sleeved cannon with bore evacuator & recoil slide.
 */
export function buildRealisticTank(
  variant: TankVariant,
  textures: TankTextureBundle,
  castShadow = true,
): TankVisualRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const ownedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const scaleFactor =
    variant === 'enemy_boss' ? 1.16 : variant === 'enemy_heavy' ? 1.06 : variant === 'enemy_medium' ? 0.94 : 1.0;

  const camoMap =
    variant === 'player'
      ? textures.playerCamoMap
      : variant === 'enemy_boss'
        ? textures.bossCamoMap
        : textures.enemyCamoMap;

  // Varied PBR materials (>= 0.25 roughness contrast between painted steel, raw gunmetal, rubber & optics)
  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: camoMap,
      bumpMap: textures.armorBumpMap,
      bumpScale: 0.035,
      roughness: 0.68,
      metalness: 0.28,
    }),
  );

  const eraBlockMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: camoMap,
      bumpMap: textures.armorBumpMap,
      bumpScale: 0.045,
      color: variant === 'player' ? 0xd8dfd2 : variant === 'enemy_boss' ? 0xc8a89e : 0xe4d9c4,
      roughness: 0.74,
      metalness: 0.22,
    }),
  );

  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2e32,
      roughness: 0.42,
      metalness: 0.82,
    }),
  );

  const barrelSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: camoMap,
      color: 0xc2c6be,
      roughness: 0.36,
      metalness: 0.72,
    }),
  );

  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x191b1d,
      roughness: 0.92,
      metalness: 0.05,
    }),
  );

  const wheelHubMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: variant === 'player' ? 0x45523d : variant === 'enemy_boss' ? 0x4c3632 : 0x695c47,
      roughness: 0.52,
      metalness: 0.55,
    }),
  );

  const opticGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x183446,
      emissive: variant === 'player' ? 0x104642 : 0x4a1612,
      emissiveIntensity: 0.45,
      roughness: 0.08,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    }),
  );

  const headlightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff2cc,
      emissive: 0xffd584,
      emissiveIntensity: 1.6,
      roughness: 0.15,
      metalness: 0.1,
    }),
  );

  const tailLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc82820,
      emissive: 0xd93024,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    }),
  );

  const leftTrackTex = textures.trackMap.clone();
  leftTrackTex.needsUpdate = true;
  const rightTrackTex = textures.trackMap.clone();
  rightTrackTex.needsUpdate = true;
  ownedTextures.push(leftTrackTex, rightTrackTex);

  const leftTrackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: leftTrackTex,
      roughness: 0.85,
      metalness: 0.35,
    }),
  );
  const rightTrackMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: rightTrackTex,
      roughness: 0.85,
      metalness: 0.35,
    }),
  );

  const root = new THREE.Group();
  root.scale.setScalar(scaleFactor);

  const hullTiltGroup = new THREE.Group();
  root.add(hullTiltGroup);

  const applyShadows = (m: THREE.Object3D) => {
    m.castShadow = castShadow;
    m.receiveShadow = true;
  };

  // ============================================================================
  // 1. SLOPED WELDED COMPOSITE HULL (ExtrudeGeometry side profile)
  // ============================================================================
  // Side profile in (z, y) mapped to shape (x = z, y = y), then rotated so -Z is front
  const hullProfile = new THREE.Shape();
  hullProfile.moveTo(-3.55, 0.72); // Front nose beak
  hullProfile.lineTo(-2.25, 1.38); // Sloped upper glacis
  hullProfile.lineTo(1.65, 1.42);  // Crew & turret ring roof
  hullProfile.lineTo(1.95, 1.54);  // Raised rear engine deck step
  hullProfile.lineTo(3.48, 1.48);  // Rear engine transom top
  hullProfile.lineTo(3.38, 0.62);  // Rear transom lower
  hullProfile.lineTo(-2.85, 0.44); // Belly floor
  hullProfile.closePath();

  const hullWidth = 2.48;
  const hullGeo = trackGeo(
    new THREE.ExtrudeGeometry(hullProfile, {
      depth: hullWidth,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    }),
  );
  hullGeo.translate(0, 0, -hullWidth / 2);
  hullGeo.rotateY(-Math.PI / 2); // Maps shape +X -> +Z, shape -X -> -Z (nose at -Z!)
  const hullMesh = new THREE.Mesh(hullGeo, armorMat);
  applyShadows(hullMesh);
  hullTiltGroup.add(hullMesh);

  // Front Upper Glacis Modular ERA Brick Cassettes (2 rows of 5 bricks)
  const eraGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.46));
  for (let row = 0; row < 2; row++) {
    for (let col = -2; col <= 2; col++) {
      const brick = new THREE.Mesh(eraGeo, eraBlockMat);
      brick.position.set(col * 0.46, 0.96 + row * 0.24, -3.1 + row * 0.48);
      brick.rotation.x = 0.47;
      applyShadows(brick);
      hullTiltGroup.add(brick);
    }
  }

  // Driver's Periscope Hood & Dual Armored Front Headlights
  const driverHood = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.62, 0.18, 0.56)), darkSteelMat);
  driverHood.position.set(-0.52, 1.44, -2.02);
  const driverGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.09, 0.06)), opticGlassMat);
  driverGlass.position.set(-0.52, 1.46, -2.31);
  hullTiltGroup.add(driverHood, driverGlass);

  const hlHousingGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.22, 0.24));
  const hlLensGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 10));
  hlLensGeo.rotateX(Math.PI / 2);
  for (const sx of [-1.22, 1.22]) {
    const housing = new THREE.Mesh(hlHousingGeo, darkSteelMat);
    housing.position.set(sx, 1.18, -3.15);
    const lens = new THREE.Mesh(hlLensGeo, headlightMat);
    lens.position.set(sx, 1.18, -3.28);
    hullTiltGroup.add(housing, lens);

    const tail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.12, 0.06)), tailLightMat);
    tail.position.set(sx, 1.25, 3.5);
    hullTiltGroup.add(tail);
  }

  // Rear Engine Deck Radiator Louvers + Dual External Auxiliary Fuel Drums
  const louverGeo = trackGeo(new THREE.BoxGeometry(0.92, 0.08, 0.95));
  for (const sx of [-0.58, 0.58]) {
    const louver = new THREE.Mesh(louverGeo, darkSteelMat);
    louver.position.set(sx, 1.56, 2.55);
    hullTiltGroup.add(louver);
  }

  const drumGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.24, 0.92, 12));
  drumGeo.rotateZ(Math.PI / 2);
  for (const sx of [-0.66, 0.66]) {
    const drum = new THREE.Mesh(drumGeo, armorMat);
    drum.position.set(sx, 1.24, 3.68);
    applyShadows(drum);
    hullTiltGroup.add(drum);
  }

  // ============================================================================
  // 2. RUNNING GEAR: 14 DUAL ROAD WHEELS, SPROCKETS, SIDE SKIRTS & SCROLLING TRACKS
  // ============================================================================
  const leftRoadWheels: THREE.Object3D[] = [];
  const rightRoadWheels: THREE.Object3D[] = [];

  const wheelTireGeo = trackGeo(new THREE.CylinderGeometry(0.39, 0.39, 0.56, 16));
  wheelTireGeo.rotateZ(Math.PI / 2);
  const wheelRimGeo = trackGeo(new THREE.CylinderGeometry(0.27, 0.27, 0.6, 12));
  wheelRimGeo.rotateZ(Math.PI / 2);
  const wheelBoltGeo = trackGeo(new THREE.BoxGeometry(0.62, 0.09, 0.42));

  const sprocketGeo = trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.58, 12));
  sprocketGeo.rotateZ(Math.PI / 2);

  // Side track belt loop (ExtrudeGeometry stadium loop around the wheels)
  const trackOuter = new THREE.Shape();
  trackOuter.moveTo(-3.18, 0.96);
  trackOuter.lineTo(3.15, 0.96);
  trackOuter.quadraticCurveTo(3.52, 0.72, 3.04, 0.08);
  trackOuter.lineTo(-2.96, 0.08);
  trackOuter.quadraticCurveTo(-3.55, 0.62, -3.18, 0.96);
  const trackLoopGeo = trackGeo(
    new THREE.ExtrudeGeometry(trackOuter, {
      depth: 0.62,
      bevelEnabled: false,
    }),
  );
  trackLoopGeo.translate(0, 0, -0.31);
  trackLoopGeo.rotateY(-Math.PI / 2);

  // Heavy segmented side armor skirts + modular ARAT ERA side tiles
  const skirtPanelGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.58, 0.96));
  const mudFlapGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.14));

  for (const side of [-1, 1]) {
    const trackX = side * 1.54;

    // Track belt envelope
    const trackMesh = new THREE.Mesh(trackLoopGeo, side < 0 ? leftTrackMat : rightTrackMat);
    trackMesh.position.set(trackX, 0.01, 0);
    applyShadows(trackMesh);
    hullTiltGroup.add(trackMesh);

    // 7 Dual Rubber-Tired Road Wheels per side (authentic Leopard 2A7 / M1A2 count)
    for (let w = 0; w < 7; w++) {
      const wz = -2.42 + w * 0.81;
      const wheelGrp = new THREE.Group();
      wheelGrp.position.set(trackX + side * 0.04, 0.42, wz);
      wheelGrp.add(new THREE.Mesh(wheelTireGeo, rubberMat));
      wheelGrp.add(new THREE.Mesh(wheelRimGeo, wheelHubMat));
      // Cross bar makes wheel rotation clearly visible in 3rd-person view!
      wheelGrp.add(new THREE.Mesh(wheelBoltGeo, darkSteelMat));
      hullTiltGroup.add(wheelGrp);
      if (side < 0) leftRoadWheels.push(wheelGrp);
      else rightRoadWheels.push(wheelGrp);
    }

    // Front idler & rear drive sprocket
    const frontIdler = new THREE.Mesh(sprocketGeo, darkSteelMat);
    frontIdler.position.set(trackX + side * 0.04, 0.68, -3.18);
    const rearSprocket = new THREE.Mesh(sprocketGeo, darkSteelMat);
    rearSprocket.position.set(trackX + side * 0.04, 0.72, 3.12);
    hullTiltGroup.add(frontIdler, rearSprocket);

    // Segmented side ballistic skirts along upper track line (leaves lower road wheels exposed!)
    for (let s = 0; s < 6; s++) {
      const sz = -2.55 + s * 1.01;
      const skirt = new THREE.Mesh(skirtPanelGeo, s < 3 ? eraBlockMat : armorMat);
      skirt.position.set(side * 1.88, 1.02, sz);
      applyShadows(skirt);
      hullTiltGroup.add(skirt);
    }

    // Upper fender rail + front rubber mudflap
    const fender = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.72, 0.1, 6.7)), armorMat);
    fender.position.set(trackX + side * 0.04, 1.24, -0.05);
    applyShadows(fender);
    const mudflap = new THREE.Mesh(mudFlapGeo, rubberMat);
    mudflap.position.set(trackX + side * 0.04, 0.96, -3.44);
    mudflap.rotation.x = 0.22;
    hullTiltGroup.add(fender, mudflap);
  }

  // ============================================================================
  // 3. ARROWHEAD WEDGE COMPOSITE TURRET (Type 99A / Leopard 2A7 silhouette)
  // ============================================================================
  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, 1.44, -0.18);
  hullTiltGroup.add(turretPivot);

  // Turret ring collar
  const turretCollar = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.18, 1.26, 0.16, 20)),
    darkSteelMat,
  );
  turretCollar.position.y = 0.06;
  turretPivot.add(turretCollar);

  // Arrowhead turret planform extruded vertically (pointing toward -Z!)
  const turretPlan = new THREE.Shape();
  turretPlan.moveTo(0, -1.96);       // Sharp mantlet nose tip
  turretPlan.lineTo(1.38, -0.95);    // Right arrowhead cheek
  turretPlan.lineTo(1.42, 0.88);     // Right flank
  turretPlan.lineTo(1.02, 2.08);     // Right bustle taper
  turretPlan.lineTo(-1.02, 2.08);    // Left bustle taper
  turretPlan.lineTo(-1.42, 0.88);    // Left flank
  turretPlan.lineTo(-1.38, -0.95);   // Left arrowhead cheek
  turretPlan.closePath();

  const turretGeo = trackGeo(
    new THREE.ExtrudeGeometry(turretPlan, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.12,
      bevelSegments: 2,
    }),
  );
  // Rotate from XY plane into XZ horizontal plane with extrusion upwards (+Y)
  turretGeo.rotateX(Math.PI / 2);
  turretGeo.translate(0, 0.88, 0);
  const turretMain = new THREE.Mesh(turretGeo, armorMat);
  applyShadows(turretMain);
  turretPivot.add(turretMain);

  // V-Angled Arrowhead Front Cheek ERA Armor Wedge Modules (iconic Type 99A / Leopard 2A7 look)
  const cheekEraGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.56, 0.24));
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const cheek = new THREE.Mesh(cheekEraGeo, eraBlockMat);
      cheek.position.set(side * (0.62 + i * 0.34), 0.52, -1.78 + i * 0.32);
      cheek.rotation.y = side * -0.68;
      cheek.rotation.x = 0.24;
      applyShadows(cheek);
      turretPivot.add(cheek);
    }
  }

  // Commander's Cupola + CITV Panoramic Thermal Viewer (right roof)
  const cupola = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.38, 0.44, 0.22, 14)),
    armorMat,
  );
  cupola.position.set(0.56, 1.06, 0.28);
  const citvBase = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 0.34, 12)),
    darkSteelMat,
  );
  citvBase.position.set(0.56, 1.32, -0.18);
  const citvLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.14)), opticGlassMat);
  citvLens.position.set(0.56, 1.38, -0.34);
  turretPivot.add(cupola, citvBase, citvLens);

  // Gunner's Primary Sight Housing (left front turret roof)
  const gunnerBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.32, 0.48)), armorMat);
  gunnerBox.position.set(-0.62, 1.06, -0.82);
  const gunnerLens = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.2, 0.08)), opticGlassMat);
  gunnerLens.position.set(-0.62, 1.06, -1.07);
  turretPivot.add(gunnerBox, gunnerLens);

  // Roof-mounted 12.7mm Heavy Machine Gun (right cupola)
  const mgMount = new THREE.Group();
  mgMount.position.set(0.58, 1.24, 0.38);
  const mgReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.58)), darkSteelMat);
  const mgBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.032, 0.88, 8)), darkSteelMat);
  mgBarrel.rotation.x = Math.PI / 2;
  mgBarrel.position.z = -0.68;
  const mgAmmoBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.18, 0.24)), armorMat);
  mgAmmoBox.position.set(0.14, -0.02, 0.04);
  mgMount.add(mgReceiver, mgBarrel, mgAmmoBox);
  turretPivot.add(mgMount);

  // Dual 6-Tube Smoke Grenade Dischargers on turret flanks
  const smokeTubeGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.048, 0.34, 8));
  for (const side of [-1, 1]) {
    const rack = new THREE.Group();
    rack.position.set(side * 1.48, 0.62, -0.32);
    rack.rotation.y = side * -0.42;
    for (let t = 0; t < 6; t++) {
      const row = Math.floor(t / 3);
      const col = t % 3;
      const tube = new THREE.Mesh(smokeTubeGeo, darkSteelMat);
      tube.position.set(0, row * 0.11, (col - 1) * 0.11);
      tube.rotation.x = 0.78;
      rack.add(tube);
    }
    turretPivot.add(rack);
  }

  // Rear Turret Bustle Stowage Basket & Rolled Canvas Tarp
  const bustleFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 0.42, 0.66)), darkSteelMat);
  bustleFrame.position.set(0, 0.56, 2.38);
  const rolledTarp = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 1.56, 10)),
    eraBlockMat,
  );
  rolledTarp.rotation.z = Math.PI / 2;
  rolledTarp.position.set(0, 0.72, 2.42);
  turretPivot.add(bustleFrame, rolledTarp);

  // Flexible Whip Radio Antennas
  const antennas: THREE.Object3D[] = [];
  const antGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.02, 2.05, 6));
  antGeo.translate(0, 1.02, 0);
  for (const sx of [-0.88, 0.88]) {
    const ant = new THREE.Mesh(antGeo, darkSteelMat);
    ant.position.set(sx, 0.96, 1.65);
    turretPivot.add(ant);
    antennas.push(ant);
  }

  // ============================================================================
  // 4. 125mm SMOOTHBORE MAIN CANNON (Thermal Sleeve, Bore Evacuator & Recoil Slide)
  // ============================================================================
  const gunPitchPivot = new THREE.Group();
  gunPitchPivot.position.set(0, 0.56, -1.68);
  turretPivot.add(gunPitchPivot);

  // Armored Gun Mantlet
  const mantlet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.86, 0.52, 0.62)), darkSteelMat);
  mantlet.position.set(0, 0, -0.15);
  applyShadows(mantlet);
  gunPitchPivot.add(mantlet);

  // Coaxial First-Person Gunner Optical Sight Mount (right beside gun mantlet!)
  const gunnerSightNode = new THREE.Object3D();
  gunnerSightNode.position.set(-0.52, 0.36, -0.35);
  gunPitchPivot.add(gunnerSightNode);

  // Recoilable Barrel Sub-Group
  const barrelRecoilGroup = new THREE.Group();
  gunPitchPivot.add(barrelRecoilGroup);

  const barrelLen = variant === 'enemy_boss' ? 5.65 : 5.15;

  // Inner breech sleeve
  const breechTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.135, 0.155, 1.45, 14)),
    barrelSteelMat,
  );
  breechTube.rotation.x = Math.PI / 2;
  breechTube.position.z = -0.95;
  applyShadows(breechTube);

  // Prominent Bore Evacuator (Fume Extractor) midway down barrel
  const boreEvac = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.185, 0.185, 0.88, 16)),
    barrelSteelMat,
  );
  boreEvac.rotation.x = Math.PI / 2;
  boreEvac.position.z = -2.28;
  applyShadows(boreEvac);

  // Forward Thermal-Shrouded Smoothbore Tube
  const forwardTubeLen = barrelLen - 2.4;
  const forwardTube = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.095, 0.118, forwardTubeLen, 14)),
    barrelSteelMat,
  );
  forwardTube.rotation.x = Math.PI / 2;
  forwardTube.position.z = -(2.4 + forwardTubeLen / 2);
  applyShadows(forwardTube);

  // Thermal shroud clamping bands & Muzzle Reference Sensor (MRS) tip collar
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.14, 14));
  collarGeo.rotateX(Math.PI / 2);
  const muzzleCollar = new THREE.Mesh(collarGeo, darkSteelMat);
  muzzleCollar.position.z = -(barrelLen - 0.12);
  const mrsPin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.16, 0.08)), darkSteelMat);
  mrsPin.position.set(0, 0.14, -(barrelLen - 0.14));

  // Blackened bore opening at muzzle
  const boreHole = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.06, 12)),
    rubberMat,
  );
  boreHole.rotation.x = Math.PI / 2;
  boreHole.position.z = -barrelLen;

  barrelRecoilGroup.add(breechTube, boreEvac, forwardTube, muzzleCollar, mrsPin, boreHole);

  // Muzzle world reference node + dynamic muzzle flash fireball
  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.set(0, 0, -(barrelLen + 0.15));
  barrelRecoilGroup.add(muzzleNode);

  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd17a,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const muzzleFlashMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.75, 10, 8)), flashMat);
  muzzleFlashMesh.scale.set(1.1, 0.9, 2.2);
  muzzleFlashMesh.position.set(0, 0, -(barrelLen + 0.7));
  muzzleFlashMesh.visible = false;
  barrelRecoilGroup.add(muzzleFlashMesh);

  let muzzleLight: THREE.PointLight | null = null;
  if (variant === 'player') {
    muzzleLight = new THREE.PointLight(0xffb44d, 0, 28, 1.8);
    muzzleLight.position.set(0, 0.3, -(barrelLen + 0.8));
    barrelRecoilGroup.add(muzzleLight);
  }

  return {
    root,
    hullTiltGroup,
    turretPivot,
    gunPitchPivot,
    barrelRecoilGroup,
    muzzleNode,
    gunnerSightNode,
    muzzleFlashMesh,
    muzzleLight,
    leftRoadWheels,
    rightRoadWheels,
    leftTrackTex,
    rightTrackTex,
    antennas,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      ownedTextures.forEach((t) => t.dispose());
    },
  };
}
