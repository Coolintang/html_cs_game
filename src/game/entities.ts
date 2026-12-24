import * as THREE from 'three';
import type { ArenaMaterials } from './materials';

export interface CombatEntity {
  id: string;
  name: string;
  team: 'CT' | 'T' | 'BOT';
  isBot: boolean;
  lifeId: number;
  crouching: boolean;
  crouchBlend: number;
  group: THREE.Group;
  upperBody: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  labelSprite: THREE.Sprite;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  hp: number;
  alive: boolean;
  score: number;
  kills: number;
  deaths: number;
  headshots: number;
  aiTimer: number;
  aiDir: THREE.Vector3;
  shootCooldown: number;
  blindTimer: number;
  burnTickAccum: number;
  walkPhase: number;
  hitFlashTimer: number;
  updatePosture: (dt: number) => void;
  triggerHitFlash: () => void;
  updateHitFlash: (dt: number) => void;
  dispose: () => void;
}

function createCallsignTexture(
  name: string,
  team: 'CT' | 'T' | 'BOT',
  isBot: boolean
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d')!;

  // Windpost translucent coastal teal-slate plate with warm cream-gold hairline border
  ctx.fillStyle = 'rgba(9, 37, 52, 0.88)';
  ctx.beginPath();
  ctx.roundRect(10, 8, 236, 38, 8);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 246, 215, 0.58)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const accent = team === 'CT' ? '#5bc0eb' : team === 'T' ? '#ffcf6b' : '#ff6846';
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(14, 14, 6, 26, 3);
  ctx.fill();

  const tag = team === 'CT' ? '[CT] ' : team === 'T' ? '[T] ' : '';
  const display = `${tag}${name}`.slice(0, 17);

  ctx.font = '700 20px "Plus Jakarta Sans", "PingFang SC", Arial, sans-serif';
  ctx.fillStyle = isBot ? '#fff7dd' : '#fffae9';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(display, 134, 28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShadowDiscTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(62, 56, 38, 0.52)');
  grad.addColorStop(0.7, 'rgba(62, 56, 38, 0.22)');
  grad.addColorStop(1, 'rgba(62, 56, 38, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

/**
 * Windpost-inspired Miyazaki Clockwork Mechanical Guard.
 * Preserves exact raycast hitboxes (bodyMesh, headMesh), hip-pivoted articulated legs,
 * and zero-clipping bottom-center grounding at y = 0.
 */
export function createCombatEntity(
  scene: THREE.Scene,
  mats: ArenaMaterials,
  id: string,
  name: string,
  team: 'CT' | 'T' | 'BOT',
  isBot: boolean
): CombatEntity {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const localMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    localMats.push(m);
    return m;
  };

  // Clean sunlit Windpost shading (no thick black BackSide outlines!)
  const addOutline = (_mesh: THREE.Mesh, _thickness = 1.06) => {
    // Intentionally empty — clean PBR metallic/enamel silhouettes match Windpost
  };

  // Windpost Clockwork Guard faction color palettes (high-contrast against meadow & cream plaster)
  const isCT = team === 'CT';
  const shellHex = isCT ? 0x2b7da8 : 0xdd3822; // Coastal sky-blue (CT) vs Windpost vermilion (T / BOT)
  const collarHex = isCT ? 0x5bc0eb : 0xfe592b;
  const brassHex = isCT ? 0xd9e4ec : 0xffb127; // Brushed silver-brass for CT, warm Windpost gold-brass for T/BOT
  const brassRimHex = isCT ? 0x9bb3c4 : 0xe68e21;
  const eyeOuterHex = isCT ? 0x38e8ff : 0xff3216;
  const eyeCoreHex = isCT ? 0xe8ffff : 0xffffa6;

  const pbr = (params: THREE.MeshStandardMaterialParameters) =>
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25, ...params }));

  const chassisMat = pbr({ color: 0x213442, roughness: 0.45, metalness: 0.65 });
  const steelMat = pbr({ color: 0x2f4859, roughness: 0.4, metalness: 0.72 });
  const bootTrimMat = pbr({ color: 0x4f6d80, roughness: 0.5, metalness: 0.55 });
  const bootSoleMat = pbr({ color: 0x182c39, roughness: 0.8, metalness: 0.2 });
  const copperMat = pbr({ color: 0xc26e36, roughness: 0.35, metalness: 0.78 });
  const copperBrightMat = pbr({ color: 0xf1ad43, roughness: 0.28, metalness: 0.85 });
  const shellMat = pbr({ color: shellHex, roughness: 0.38, metalness: 0.22 });
  const collarMat = pbr({ color: collarHex, roughness: 0.42, metalness: 0.18 });
  const helmetMat = pbr({ color: brassHex, roughness: 0.28, metalness: 0.82 });
  const rimMat = pbr({ color: brassRimHex, roughness: 0.32, metalness: 0.8 });
  const visorMat = pbr({ color: 0x132539, roughness: 0.18, metalness: 0.65 });
  const coreFrameMat = pbr({ color: 0xffbd18, emissive: 0xb36b00, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.75 });
  const coreGlowMat = pbr({ color: 0xfff1af, emissive: 0xffd24d, emissiveIntensity: 1.0, roughness: 0.2 });
  const eyeOuterMat = pbr({ color: eyeOuterHex, emissive: eyeOuterHex, emissiveIntensity: 1.0, roughness: 0.2 });
  const eyeCoreMat = pbr({ color: eyeCoreHex, emissive: eyeCoreHex, emissiveIntensity: 1.3, roughness: 0.15 });
  const muzzleMat = pbr({ color: 0xff9346, emissive: 0xff6b1a, emissiveIntensity: 0.9, roughness: 0.35 });

  // Soft warm Windpost ground contact shadow disc (y = 0.025)
  if (!sharedShadowTex) sharedShadowTex = createShadowDiscTexture();
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.24, 1.24)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  group.add(shadowDisc);

  // Articulated hip-pivoted mechanical stomping boots (pivoted at y = 0.72, sole bottom sits cleanly at y = 0)
  const legCylGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.115, 0.52, 8));
  const kneeCapGeo = trackGeo(new THREE.SphereGeometry(0.11, 8, 8));
  const kneeRingGeo = trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.09, 8));
  const bootUpperGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.14, 0.3));
  const bootSoleGeo = trackGeo(new THREE.BoxGeometry(0.26, 0.08, 0.34));

  const buildClockworkLeg = (hipX: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(hipX, 0.72, 0);

    const shin = new THREE.Mesh(legCylGeo, steelMat);
    shin.position.set(0, -0.28, 0);
    shin.castShadow = true;
    addOutline(shin, 1.07);

    const kneeRing = new THREE.Mesh(kneeRingGeo, copperMat);
    kneeRing.position.set(0, -0.32, 0);

    const kneeCap = new THREE.Mesh(kneeCapGeo, copperBrightMat);
    kneeCap.scale.set(0.95, 0.85, 0.65);
    kneeCap.position.set(0, -0.32, -0.1);

    const bootUpper = new THREE.Mesh(bootUpperGeo, bootTrimMat);
    bootUpper.position.set(0, -0.61, -0.03);
    bootUpper.castShadow = true;
    addOutline(bootUpper, 1.06);

    const bootSole = new THREE.Mesh(bootSoleGeo, bootSoleMat);
    bootSole.position.set(0, -0.68, -0.03);

    hip.add(shin, kneeRing, kneeCap, bootUpper, bootSole);
    return hip;
  };

  const leftLeg = buildClockworkLeg(-0.18);
  const rightLeg = buildClockworkLeg(0.18);

  // Dark steel pelvis / waist chassis
  const pelvis = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.24, 0.24, 10)), chassisMat);
  pelvis.position.set(0, 0.78, 0);
  pelvis.castShadow = true;
  addOutline(pelvis, 1.055);

  const beltRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.29, 0.04, 6, 14)), copperMat);
  beltRing.rotation.x = Math.PI / 2;
  beltRing.position.set(0, 0.86, 0);

  // Domed Clockwork Torso Shell (bodyMesh — primary body hitbox!)
  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.41, 14, 12)), shellMat);
  bodyMesh.scale.set(1.02, 1.06, 0.88);
  bodyMesh.position.set(0, 1.18, 0);
  bodyMesh.castShadow = true;
  bodyMesh.userData = { entityId: id, part: 'body' };
  addOutline(bodyMesh, 1.05);

  // Bright armored shoulder collar ring
  const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.32, 0.055, 8, 16)), collarMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.46, 0);

  // Front glowing amber chest reactor emblem (-Z is forward!)
  const chestPlate = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.145, 0.16, 0.07, 12)), coreFrameMat);
  chestPlate.rotation.x = Math.PI / 2;
  chestPlate.position.set(0, 1.2, -0.34);

  const chestCore = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.1, 12)), coreGlowMat);
  chestCore.rotation.y = Math.PI; // face -Z
  chestCore.position.set(0, 1.2, -0.382);

  // Rear steampunk boiler pack (+Z back) with twin brass vents
  const boilerPack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.42, 0.2)), chassisMat);
  boilerPack.position.set(0, 1.2, 0.34);
  boilerPack.castShadow = true;
  addOutline(boilerPack, 1.06);

  const pipeGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.06, 0.32, 8));
  const lBoilerPipe = new THREE.Mesh(pipeGeo, copperMat);
  lBoilerPipe.position.set(-0.11, 1.38, 0.36);
  const rBoilerPipe = new THREE.Mesh(pipeGeo, copperMat);
  rBoilerPipe.position.set(0.11, 1.38, 0.36);

  // Rounded Brass Pauldrons (left & right shoulders)
  const pauldronGeo = trackGeo(new THREE.SphereGeometry(0.18, 10, 8));
  const lPauldron = new THREE.Mesh(pauldronGeo, helmetMat);
  lPauldron.scale.set(1.05, 0.85, 1.05);
  lPauldron.position.set(-0.46, 1.36, 0);
  lPauldron.castShadow = true;
  addOutline(lPauldron, 1.065);

  const rPauldron = new THREE.Mesh(pauldronGeo, helmetMat);
  rPauldron.scale.set(1.05, 0.85, 1.05);
  rPauldron.position.set(0.46, 1.36, 0);
  rPauldron.castShadow = true;
  addOutline(rPauldron, 1.065);

  // Left mechanical stabilizer arm
  const armCylGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.075, 0.44, 8));
  const cuffGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 8));

  const leftArm = new THREE.Mesh(armCylGeo, steelMat);
  leftArm.position.set(-0.46, 1.12, -0.14);
  leftArm.rotation.x = 0.68;
  leftArm.castShadow = true;
  addOutline(leftArm, 1.065);

  const leftCuff = new THREE.Mesh(cuffGeo, copperBrightMat);
  leftCuff.position.set(-0.46, 0.98, -0.26);
  leftCuff.rotation.x = 0.68;

  // Right mechanical arm with integrated Windpost steampunk barrel cannon!
  const rightArm = new THREE.Mesh(armCylGeo, steelMat);
  rightArm.position.set(0.46, 1.14, -0.14);
  rightArm.rotation.x = 1.05;
  rightArm.castShadow = true;
  addOutline(rightArm, 1.065);

  const cannonBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.105, 0.52, 10)), chassisMat);
  cannonBody.rotation.x = Math.PI / 2;
  cannonBody.position.set(0.44, 1.12, -0.44);
  cannonBody.castShadow = true;
  addOutline(cannonBody, 1.065);

  const cannonBand = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.09, 10)), copperBrightMat);
  cannonBand.rotation.x = Math.PI / 2;
  cannonBand.position.set(0.44, 1.12, -0.52);

  const cannonMuzzle = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.075, 0.025, 6, 12)), muzzleMat);
  cannonMuzzle.position.set(0.44, 1.12, -0.71);

  // Domed Brass Armored Helmet (headMesh — headshot hitbox!)
  const headMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.255, 14, 12)), helmetMat);
  headMesh.scale.set(1.06, 0.96, 1.08);
  headMesh.position.set(0, 1.67, 0);
  headMesh.castShadow = true;
  headMesh.userData = { entityId: id, part: 'head' };
  addOutline(headMesh, 1.06);

  // Brass brow rim + dark naval visor band
  const browRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.26, 0.032, 6, 16)), rimMat);
  browRim.rotation.x = Math.PI / 2;
  browRim.position.set(0, 1.72, -0.01);

  const visorBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.125, 0.14)), visorMat);
  visorBand.position.set(0, 1.64, -0.2);

  // Glowing Cyclops Optic Eye (-Z forward)
  const opticOuter = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 10, 8)), eyeOuterMat);
  opticOuter.scale.set(1.15, 0.95, 0.55);
  opticOuter.position.set(0, 1.64, -0.265);

  const opticPupil = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.032, 8, 6)), eyeCoreMat);
  opticPupil.position.set(0, 1.64, -0.295);

  // Side brass ear pods
  const earGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.08, 8));
  const lEar = new THREE.Mesh(earGeo, rimMat);
  lEar.rotation.z = Math.PI / 2;
  lEar.position.set(-0.275, 1.65, 0);
  const rEar = new THREE.Mesh(earGeo, rimMat);
  rEar.rotation.z = Math.PI / 2;
  rEar.position.set(0.275, 1.65, 0);

  // Top Clockwork Antenna + Glowing Beacon Orb
  const antennaMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.022, 0.26, 6)), chassisMat);
  antennaMast.position.set(0, 1.98, 0.02);

  const antennaOrb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 8, 8)), eyeOuterMat);
  antennaOrb.position.set(0, 2.12, 0.02);

  // Floating Windpost callsign plate
  const labelTex = createCallsignTexture(name, team, isBot);
  const spriteMat = trackMat(new THREE.SpriteMaterial({ map: labelTex, depthTest: false }));
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(1.68, 0.36, 1);
  labelSprite.position.set(0, 2.42, 0);

  // Upper torso + head + arms pivot inside upperBody so crouching lowers both visuals & hitboxes accurately
  const upperBody = new THREE.Group();
  upperBody.add(
    pelvis,
    beltRing,
    bodyMesh,
    collar,
    chestPlate,
    chestCore,
    boilerPack,
    lBoilerPipe,
    rBoilerPipe,
    lPauldron,
    rPauldron,
    leftArm,
    leftCuff,
    rightArm,
    cannonBody,
    cannonBand,
    cannonMuzzle,
    headMesh,
    browRim,
    visorBand,
    opticOuter,
    opticPupil,
    lEar,
    rEar,
    antennaMast,
    antennaOrb
  );

  group.add(leftLeg, rightLeg, upperBody, labelSprite);
  scene.add(group);

  const entity: CombatEntity = {
    id,
    name,
    team,
    isBot,
    lifeId: 1,
    crouching: false,
    crouchBlend: 0,
    group,
    upperBody,
    bodyMesh,
    headMesh,
    leftLeg,
    rightLeg,
    labelSprite,
    pos: new THREE.Vector3(0, 0, -25),
    targetPos: new THREE.Vector3(0, 0, -25),
    yaw: 0,
    targetYaw: 0,
    hp: 100,
    alive: true,
    score: 0,
    kills: 0,
    deaths: 0,
    headshots: 0,
    aiTimer: 0,
    aiDir: new THREE.Vector3(1, 0, 0),
    shootCooldown: 0.9,
    blindTimer: 0,
    burnTickAccum: 0,
    walkPhase: 0,
    hitFlashTimer: 0,
    updatePosture: (dt: number) => {
      const target = entity.crouching ? 1 : 0;
      entity.crouchBlend = THREE.MathUtils.damp(entity.crouchBlend, target, 14, dt);
      const dropY = -0.46 * entity.crouchBlend;
      upperBody.position.y = dropY;
      // Slight forward combat tuck while crouching (visually clear, keeps hitboxes aligned)
      upperBody.rotation.x = entity.crouchBlend * 0.14 + (entity.hitFlashTimer > 0 ? -0.1 * (entity.hitFlashTimer / 0.11) : 0);
      leftLeg.scale.y = 1 - entity.crouchBlend * 0.32;
      rightLeg.scale.y = 1 - entity.crouchBlend * 0.32;
      leftLeg.position.y = 0.72 * (1 - entity.crouchBlend * 0.32);
      rightLeg.position.y = 0.72 * (1 - entity.crouchBlend * 0.32);
      labelSprite.position.y = 2.42 + dropY;
    },
    triggerHitFlash: () => {
      entity.hitFlashTimer = 0.11;
      shellMat.emissive.setHex(0xffe093);
      shellMat.emissiveIntensity = 0.72;
      helmetMat.emissive.setHex(0xfff4c2);
      helmetMat.emissiveIntensity = 0.65;
    },
    updateHitFlash: (dt: number) => {
      if (entity.hitFlashTimer > 0) {
        entity.hitFlashTimer = Math.max(0, entity.hitFlashTimer - dt);
        if (entity.hitFlashTimer === 0) {
          shellMat.emissive.setHex(0x000000);
          shellMat.emissiveIntensity = 0;
          helmetMat.emissive.setHex(0x000000);
          helmetMat.emissiveIntensity = 0;
        }
      }
    },
    dispose: () => {
      scene.remove(group);
      labelTex.dispose();
      geos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };

  return entity;
}
