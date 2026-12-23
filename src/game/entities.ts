import * as THREE from 'three';
import type { ArenaMaterials } from './materials';

export interface CombatEntity {
  id: string;
  name: string;
  team: 'CT' | 'T' | 'BOT';
  isBot: boolean;
  group: THREE.Group;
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

  ctx.fillStyle = 'rgba(14, 18, 30, 0.84)';
  ctx.fillRect(10, 8, 236, 38);

  const accent = team === 'CT' ? '#38d9ff' : team === 'T' ? '#ffb020' : '#ff5c77';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(10, 8, 236, 38);
  ctx.fillStyle = accent;
  ctx.fillRect(10, 8, 8, 38);

  const tag = team === 'CT' ? '[CT] ' : team === 'T' ? '[T] ' : '';
  const display = `${tag}${name}`.slice(0, 17);

  ctx.font = '700 20px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillStyle = isBot ? '#f1f5f9' : '#ffffff';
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
  grad.addColorStop(0, 'rgba(16, 20, 36, 0.56)');
  grad.addColorStop(0.72, 'rgba(16, 20, 36, 0.25)');
  grad.addColorStop(1, 'rgba(16, 20, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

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

  // Inverted-hull anime ink outline helper (uses shared BackSide inkOutlineMat — zero extra materials!)
  const addOutline = (mesh: THREE.Mesh, thickness = 1.075) => {
    const shell = new THREE.Mesh(mesh.geometry, mats.inkOutlineMat);
    shell.scale.setScalar(thickness);
    mesh.add(shell);
  };

  // Warm Studio Ghibli aviator / sky-pirate / forest-ranger faction palettes
  const uniformHex = team === 'CT' ? 0x3b7eb8 : team === 'T' ? 0xd46046 : 0x5c8f58;
  const armorHex = team === 'CT' ? 0x2c425e : team === 'T' ? 0x5c3c2e : 0x4f4335;
  const pantsHex = team === 'CT' ? 0x364963 : 0x5e4d3e;
  const accentHex = team === 'CT' ? 0x7be8e0 : team === 'T' ? 0xffcb57 : 0xe8a848;

  const toon = (params: THREE.MeshToonMaterialParameters) =>
    trackMat(new THREE.MeshToonMaterial({ gradientMap: mats.toonGradient, ...params }));

  const uniformMat = toon({ color: uniformHex });
  const vestMat = toon({ color: armorHex });
  const pantsMat = toon({ color: pantsHex });
  const bootMat = toon({ color: 0x3b2e26 });
  const accentMat = toon({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.35 });
  const skinMat = toon({ color: 0xffdfc2 });
  const visorMat = toon({ color: 0x70e3d8, emissive: 0x3ab8ae, emissiveIntensity: 0.25 });
  const metalMat = toon({ color: 0x454a54 });

  // Soft anime contact shadow grounded cleanly above floor (y = 0.025)
  if (!sharedShadowTex) sharedShadowTex = createShadowDiscTexture();
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.16, 1.16)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  group.add(shadowDisc);

  // Hip-pivoted articulated legs + boots so feet swing cleanly from hip and NEVER clip below ground!
  const legGeo = trackGeo(new THREE.BoxGeometry(0.21, 0.56, 0.22));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.23, 0.16, 0.28));
  const kneeGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.12, 0.05));

  const buildLeg = (hipX: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(hipX, 0.72, 0);

    const thigh = new THREE.Mesh(legGeo, pantsMat);
    thigh.position.set(0, -0.28, 0);
    thigh.castShadow = true;
    addOutline(thigh, 1.07);

    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.64, -0.02);
    boot.castShadow = true;
    addOutline(boot, 1.07);

    const knee = new THREE.Mesh(kneeGeo, vestMat);
    knee.position.set(0, -0.34, -0.13);

    hip.add(thigh, boot, knee);
    return hip;
  };

  const leftLeg = buildLeg(-0.15);
  const rightLeg = buildLeg(0.15);

  // Primary Torso + Body Hitbox (non-overlapping clearance with vest)
  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.72, 0.32)), uniformMat);
  bodyMesh.position.set(0, 1.08, 0);
  bodyMesh.castShadow = true;
  bodyMesh.userData = { entityId: id, part: 'body' };
  addOutline(bodyMesh, 1.06);

  // Armored Tactical Plate Carrier Vest + Magazine Pouches + Backpack
  const vest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.6, 0.52, 0.38)), vestMat);
  vest.position.set(0, 1.1, 0);
  vest.castShadow = true;
  addOutline(vest, 1.055);

  const pouch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.44, 0.17, 0.08)), vestMat);
  pouch.position.set(0, 0.96, -0.23);

  const backpack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.42, 0.16)), vestMat);
  backpack.position.set(0, 1.14, 0.28);
  backpack.castShadow = true;
  addOutline(backpack, 1.06);

  const antenna = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6)), metalMat);
  antenna.position.set(-0.13, 1.52, 0.31);

  // Shoulder armor pads with glowing anime faction identification strip
  const padGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.17, 0.23));
  const lPad = new THREE.Mesh(padGeo, vestMat);
  lPad.position.set(-0.38, 1.32, 0);
  addOutline(lPad, 1.07);
  const rPad = new THREE.Mesh(padGeo, vestMat);
  rPad.position.set(0.38, 1.32, 0);
  addOutline(rPad, 1.07);

  const bandGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.048, 0.26));
  const lBand = new THREE.Mesh(bandGeo, accentMat);
  lBand.position.set(-0.38, 1.25, 0);
  const rBand = new THREE.Mesh(bandGeo, accentMat);
  rBand.position.set(0.38, 1.25, 0);

  // Arms holding rifle cleanly spaced from torso
  const armGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.5, 0.16));
  const leftArm = new THREE.Mesh(armGeo, uniformMat);
  leftArm.position.set(-0.39, 1.1, -0.14);
  leftArm.rotation.x = 0.75;
  leftArm.castShadow = true;
  addOutline(leftArm, 1.07);

  const rightArm = new THREE.Mesh(armGeo, uniformMat);
  rightArm.position.set(0.39, 1.08, -0.12);
  rightArm.rotation.x = 0.82;
  rightArm.castShadow = true;
  addOutline(rightArm, 1.07);

  // Head + Headshot Hitbox + Stylized Anime Tactical Helmet & Glowing Visor
  const headMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.31, 0.33, 0.31)), skinMat);
  headMesh.position.set(0, 1.63, 0);
  headMesh.castShadow = true;
  headMesh.userData = { entityId: id, part: 'head' };
  addOutline(headMesh, 1.07);

  const helmet = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.38, 0.2, 0.39)),
    team === 'CT' ? vestMat : uniformMat
  );
  helmet.position.set(0, 1.77, 0.01);
  helmet.castShadow = true;
  addOutline(helmet, 1.065);

  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.095, 0.06)), visorMat);
  visor.position.set(0, 1.65, -0.18);

  const nvgMount = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.09, 0.065, 0.065)),
    team === 'CT' ? accentMat : metalMat
  );
  nvgMount.position.set(0, 1.78, -0.22);

  // Held anime tactical rifle
  const rifleBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 0.095, 0.54)), metalMat);
  rifleBody.position.set(0.25, 1.2, -0.35);
  rifleBody.castShadow = true;
  addOutline(rifleBody, 1.08);

  const rifleBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 8)), metalMat);
  rifleBarrel.rotation.x = Math.PI / 2;
  rifleBarrel.position.set(0.25, 1.21, -0.74);

  const rifleMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.18, 0.075)), vestMat);
  rifleMag.position.set(0.25, 1.08, -0.41);
  rifleMag.rotation.x = 0.24;

  // Floating callsign sprite
  const labelTex = createCallsignTexture(name, team, isBot);
  const spriteMat = trackMat(new THREE.SpriteMaterial({ map: labelTex, depthTest: false }));
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(1.65, 0.36, 1);
  labelSprite.position.set(0, 2.28, 0);

  group.add(
    leftLeg,
    rightLeg,
    bodyMesh,
    vest,
    pouch,
    backpack,
    antenna,
    lPad,
    rPad,
    lBand,
    rBand,
    leftArm,
    rightArm,
    headMesh,
    helmet,
    visor,
    nvgMount,
    rifleBody,
    rifleBarrel,
    rifleMag,
    labelSprite
  );
  scene.add(group);

  return {
    id,
    name,
    team,
    isBot,
    group,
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
    dispose: () => {
      scene.remove(group);
      labelTex.dispose();
      geos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };
}
