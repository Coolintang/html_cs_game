// SKYPORT08
import {animateEntity} from './SkyportMotion.mjs';
import * as THREE from 'three';
import type { ArenaMaterials } from './materials';
import {
  mountSkyport,
  motions,
  type SkyportCrewId,
  type SkyportMotion,
  type SkyportSkin,
} from './Skyport.mjs';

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
  moveSpeed: number;
  tactical?: number;
  skyportId: SkyportCrewId;
  skyportSkin: SkyportSkin;
  updatePosture: (dt: number) => void;
  triggerHitFlash: () => void;
  updateHitFlash: (dt: number) => void;
  triggerFireAnim: () => void;
  triggerDownAnim: () => void;
  triggerRespawnAnim: () => void;
  setSkyportCrew: (crewId: SkyportCrewId) => void;
  dispose: () => void;
}

function pickSkyportCrew(id: string, team: 'CT' | 'T' | 'BOT'): SkyportCrewId {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = Math.abs(hash);
  if (team === 'CT') {
    return idx % 3 === 2 ? 'moss' : 'piper';
  }
  if (team === 'T') {
    return 'forge';
  }
  const roster: SkyportCrewId[] = ['piper', 'forge', 'moss'];
  return roster[idx % roster.length];
}

// Shared cached resources across all anime operatives (minimal VRAM for 2c2g)
let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedToonGradient: THREE.DataTexture | null = null;
let sharedFaceTexCT: THREE.CanvasTexture | null = null;
let sharedFaceTexT: THREE.CanvasTexture | null = null;

function getSharedToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  // Crisp 4-step Miyazaki / Genshin anime cel-shading ramp
  const bands = new Uint8Array([92, 152, 212, 255]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

function getAnimeFaceTexture(isCT: boolean): THREE.CanvasTexture {
  if (isCT && sharedFaceTexCT) return sharedFaceTexCT;
  if (!isCT && sharedFaceTexT) return sharedFaceTexT;

  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Smooth warm anime porcelain skin base (UV u=0.5 is front center of sphere)
  const skinGrad = ctx.createLinearGradient(0, 0, 0, h);
  skinGrad.addColorStop(0, '#ffe9d6');
  skinGrad.addColorStop(0.65, '#ffdfc6');
  skinGrad.addColorStop(1, '#f4c7ab');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const eyeY = h * 0.53;
  const eyeSep = 44;

  // Soft anime cheek blush ovals
  const drawBlush = (bx: number) => {
    const bg = ctx.createRadialGradient(bx, eyeY + 26, 2, bx, eyeY + 26, 24);
    bg.addColorStop(0, 'rgba(255, 134, 128, 0.36)');
    bg.addColorStop(1, 'rgba(255, 134, 128, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.ellipse(bx, eyeY + 26, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawBlush(cx - eyeSep - 8);
  drawBlush(cx + eyeSep + 8);

  // Expressive layered anime eyes (upper lash, sclera, gradient iris, pupil, star highlights)
  const irisTop = isCT ? '#14588c' : '#9c2d19';
  const irisMid = isCT ? '#38bdf8' : '#f59e0b';
  const irisBot = isCT ? '#a5f3fc' : '#fef08a';
  const browColor = isCT ? '#2d4660' : '#4a2117';

  const drawAnimeEye = (ex: number, flip: number) => {
    ctx.save();
    ctx.translate(ex, eyeY);

    // Sclera (white of eye)
    ctx.fillStyle = '#fffdf9';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle cool upper sclera shadow
    ctx.fillStyle = 'rgba(130, 155, 190, 0.22)';
    ctx.beginPath();
    ctx.ellipse(0, -6, 20, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rich vertical-gradient anime iris
    const ig = ctx.createLinearGradient(0, -13, 0, 17);
    ig.addColorStop(0, irisTop);
    ig.addColorStop(0.55, irisMid);
    ig.addColorStop(1, irisBot);
    ctx.fillStyle = ig;
    ctx.beginPath();
    ctx.ellipse(flip * -1.5, 3, 13.5, 15.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Deep pupil
    ctx.fillStyle = '#131d2c';
    ctx.beginPath();
    ctx.ellipse(flip * -1.5, 3.5, 6.2, 7.6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Bright anime specular catchlights (big upper-left + tiny lower-right)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(-5.5, -5.5, 5.2, 4.4, -0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(5.5, 8.5, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Bold sweeping upper anime eyelash
    ctx.strokeStyle = '#1b1d29';
    ctx.lineWidth = 5.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-23 * flip, 2);
    ctx.quadraticCurveTo(0, -21, 24 * flip, -4);
    ctx.stroke();

    // Delicate lower lash accent
    ctx.strokeStyle = 'rgba(40, 34, 48, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, 18);
    ctx.quadraticCurveTo(0, 21, 13, 17);
    ctx.stroke();

    // Confident angled anime eyebrow
    ctx.strokeStyle = browColor;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-21 * flip, -26);
    ctx.quadraticCurveTo(0, -33, 21 * flip, -22);
    ctx.stroke();

    ctx.restore();
  };

  drawAnimeEye(cx - eyeSep, -1);
  drawAnimeEye(cx + eyeSep, 1);

  // Subtle cel-shaded anime nose dot & confident mouth smile
  ctx.fillStyle = 'rgba(186, 125, 98, 0.6)';
  ctx.beginPath();
  ctx.moveTo(cx - 2, eyeY + 26);
  ctx.lineTo(cx + 3, eyeY + 32);
  ctx.lineTo(cx - 1, eyeY + 33);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#9c524b';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 13, eyeY + 48);
  ctx.quadraticCurveTo(cx, eyeY + 54, cx + 15, eyeY + 46);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (isCT) sharedFaceTexCT = tex;
  else sharedFaceTexT = tex;
  return tex;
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
  grad.addColorStop(0, 'rgba(32, 42, 44, 0.52)');
  grad.addColorStop(0.7, 'rgba(32, 42, 44, 0.2)');
  grad.addColorStop(1, 'rgba(32, 42, 44, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/**
 * High-Craft Cel-Shaded Anime Tactical Operative (Miyazaki / Windpost / Valorant-inspired).
 * Smooth sculpted humanoid proportions (Lathe/Capsule/Sphere), expressive painted anime face,
 * dynamic layered anime hair, flowing tactical scarf & coat tails, and third-person carbine.
 * Preserves exact bodyMesh & headMesh raycast hitboxes and bottom-center grounding at y = 0.
 */
export function createCombatEntity(
  scene: THREE.Scene,
  _mats: ArenaMaterials,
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

  const toonGrad = getSharedToonGradient();
  const isCT = team === 'CT';

  // Cel-shaded anime material helper + crisp metallic accent helper
  const toon = (params: THREE.MeshToonMaterialParameters) =>
    trackMat(new THREE.MeshToonMaterial({ gradientMap: toonGrad, ...params }));
  const metal = (params: THREE.MeshStandardMaterialParameters) =>
    trackMat(new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.78, ...params }));

  // Distinct high-readability Anime Faction Palettes:
  // CT (蓝翼卫队): Sky-cerulean aviator coat, cream shirt, silver-azure hair, brass goggles
  // T / BOT (赤铜突击): Vermilion-crimson tactical haori/jacket, charcoal undershirt, fiery chestnut-gold hair, crimson scarf
  const coatMat = toon({ color: isCT ? 0x2675a8 : 0xc93829 });
  const coatTrimMat = toon({ color: isCT ? 0xf5f2e6 : 0xffbe55 });
  const innerShirtMat = toon({ color: isCT ? 0xeaf4fa : 0x2a2f3a });
  const pantsMat = toon({ color: isCT ? 0x213647 : 0x2c2930 });
  const bootMat = toon({ color: isCT ? 0x3b2c26 : 0x261f1e });
  const hairMat = toon({ color: isCT ? 0x5c8ab5 : 0x5c2c24 });
  const hairHighlightMat = toon({ color: isCT ? 0x9ad1f5 : 0xd96b38 });
  const scarfMat = toon({ color: isCT ? 0x5bc0eb : 0xff7847 });
  const skinMat = toon({ color: 0xffdfc6 });
  const faceMat = toon({ map: getAnimeFaceTexture(isCT), color: 0xffffff });
  const leatherMat = toon({ color: 0x4f3528 });
  const brassMat = metal({ color: isCT ? 0xdbe6ef : 0xf4b942 });
  const gunBodyMat = metal({ color: 0x2a3642, roughness: 0.42, metalness: 0.68 });
  const gunWoodMat = toon({ color: isCT ? 0x3d556b : 0x8a5230 });
  const emblemGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isCT ? 0x7ce8ff : 0xffd166,
      emissive: isCT ? 0x38bdf8 : 0xff8c2b,
      emissiveIntensity: 0.85,
      roughness: 0.25,
    })
  );
  const goggleGlassMat = metal({
    color: isCT ? 0x6ce5ff : 0xffb347,
    emissive: isCT ? 0x1d8eb8 : 0xb84c14,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.85,
  });

  // Soft warm ground contact shadow disc (y = 0.025)
  if (!sharedShadowTex) sharedShadowTex = createShadowDiscTexture();
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.12, 1.12)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  group.add(shadowDisc);

  // ==================== 1. Articulated Anime Legs & Tall Cuffed Boots (y = 0 -> 0.84) ====================
  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.088, 0.26, 6, 12));
  const kneeGeo = trackGeo(new THREE.SphereGeometry(0.082, 10, 8));
  const bootShaftGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.07, 0.34, 12));
  const bootCuffGeo = trackGeo(new THREE.TorusGeometry(0.084, 0.02, 6, 12));
  const bootFootGeo = trackGeo(new THREE.CapsuleGeometry(0.068, 0.11, 6, 10));

  const buildAnimeLeg = (hipX: number): { hip: THREE.Group; knee: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(hipX, 0.84, 0);

    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, -0.2, 0);
    thigh.castShadow = true;

    // Knee hinge for smooth natural anime stride bend
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, 0);

    const kneeCap = new THREE.Mesh(kneeGeo, pantsMat);
    const bootShaft = new THREE.Mesh(bootShaftGeo, bootMat);
    bootShaft.position.set(0, -0.21, 0);
    bootShaft.castShadow = true;

    const bootCuff = new THREE.Mesh(bootCuffGeo, coatTrimMat);
    bootCuff.rotation.x = Math.PI / 2;
    bootCuff.position.set(0, -0.06, 0);

    const bootBuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.036, 0.028, 0.03)), brassMat);
    bootBuckle.position.set(hipX < 0 ? -0.072 : 0.072, -0.1, -0.02);

    const foot = new THREE.Mesh(bootFootGeo, bootMat);
    foot.rotation.x = Math.PI / 2;
    foot.scale.set(1.05, 1.0, 0.72);
    foot.position.set(0, -0.39, -0.055);
    foot.castShadow = true;

    knee.add(kneeCap, bootShaft, bootCuff, bootBuckle, foot);
    hip.add(thigh, knee);
    return { hip, knee };
  };

  const leftLegRig = buildAnimeLeg(-0.125);
  const rightLegRig = buildAnimeLeg(0.125);
  const leftLeg = leftLegRig.hip;
  const rightLeg = rightLegRig.hip;

  // ==================== 2. Upper Body (Sculpted Anime Torso, Jacket, Flowing Scarf & Coat Tails) ====================
  const upperBody = new THREE.Group();

  // Sculpted Lathe torso silhouette (tapered anime waist -> athletic chest -> clean collar)
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.21, 0.03),
    new THREE.Vector2(0.19, 0.14),
    new THREE.Vector2(0.17, 0.25),
    new THREE.Vector2(0.23, 0.44),
    new THREE.Vector2(0.245, 0.56),
    new THREE.Vector2(0.14, 0.64),
    new THREE.Vector2(0.0, 0.66),
  ];
  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(torsoProfile, 16)), coatMat);
  bodyMesh.scale.set(1.08, 1.0, 0.82);
  bodyMesh.position.set(0, 0.82, 0);
  bodyMesh.castShadow = true;
  bodyMesh.userData = { entityId: id, part: 'body' };

  // Front V-plastron inner tunic + gold lapel trim (-Z is forward!)
  const chestFront = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.135, 0.105, 0.42, 12)), innerShirtMat);
  chestFront.scale.set(0.95, 1, 0.55);
  chestFront.position.set(0, 1.18, -0.145);

  // Diagonal leather chest bandolier + glowing Windpost wing crest
  const strap = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.255, 0.022, 6, 16)), leatherMat);
  strap.position.set(0, 1.16, 0);
  strap.rotation.set(0.45, 0.2, 0.72);
  strap.scale.set(1.06, 1.25, 0.82);

  const emblem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.052, 0)), emblemGlowMat);
  emblem.scale.set(1.15, 1.25, 0.45);
  emblem.position.set(0, 1.25, -0.205);

  // Cinched waist belt + brass buckle + tactical side pouches
  const waistBelt = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.205, 0.03, 8, 16)), leatherMat);
  waistBelt.rotation.x = Math.PI / 2;
  waistBelt.scale.set(1.06, 0.82, 1);
  waistBelt.position.set(0, 0.94, 0);

  const beltBuckle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.055, 0.032)), brassMat);
  beltBuckle.position.set(0, 0.94, -0.19);

  const pouchGeo = trackGeo(new THREE.CapsuleGeometry(0.042, 0.055, 5, 8));
  const lPouch = new THREE.Mesh(pouchGeo, leatherMat);
  lPouch.position.set(-0.21, 0.91, -0.02);
  const rPouch = new THREE.Mesh(pouchGeo, leatherMat);
  rPouch.position.set(0.21, 0.91, -0.02);

  // Flowing pleated anime coat tails (+Z back & flanks, dynamically animated!)
  const coatTailGroup = new THREE.Group();
  coatTailGroup.position.set(0, 0.92, 0.14);
  const backTail = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.27, 0.44, 12, 1, true, -Math.PI * 0.45, Math.PI * 0.9)), coatMat);
  backTail.material = trackMat(
    new THREE.MeshToonMaterial({ color: isCT ? 0x2675a8 : 0xc93829, gradientMap: toonGrad, side: THREE.DoubleSide })
  );
  backTail.position.set(0, -0.22, -0.12);
  backTail.rotation.y = 0; // faces +Z back
  backTail.castShadow = true;
  const tailHem = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.265, 0.015, 6, 14, Math.PI * 0.88)),
    coatTrimMat
  );
  tailHem.rotation.x = Math.PI / 2;
  tailHem.rotation.z = Math.PI * 0.06;
  tailHem.position.set(0, -0.43, -0.12);
  coatTailGroup.add(backTail, tailHem);

  // Flowing anime tactical scarf around neck + fluttering rear streamer!
  const scarfCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.145, 0.046, 8, 16)), scarfMat);
  scarfCollar.rotation.x = Math.PI / 2 + 0.12;
  scarfCollar.position.set(0, 1.43, -0.01);

  const scarfTailPivot = new THREE.Group();
  scarfTailPivot.position.set(0.06, 1.42, 0.13);
  const scarfSeg1 = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.048, 0.22, 5, 8)), scarfMat);
  scarfSeg1.scale.set(1.25, 1, 0.42);
  scarfSeg1.position.set(0, -0.13, 0.08);
  scarfSeg1.rotation.x = 0.48;
  const scarfTailTip = new THREE.Group();
  scarfTailTip.position.set(0, -0.24, 0.16);
  const scarfSeg2 = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.042, 0.2, 5, 8)), scarfMat);
  scarfSeg2.scale.set(1.3, 1, 0.35);
  scarfSeg2.position.set(0.02, -0.12, 0.08);
  scarfSeg2.rotation.x = 0.65;
  scarfTailTip.add(scarfSeg2);
  scarfTailPivot.add(scarfSeg1, scarfTailTip);

  // Sculpted shoulder pads with golden epaulette trim
  const shoulderGeo = trackGeo(new THREE.SphereGeometry(0.11, 12, 10));
  const lShoulder = new THREE.Mesh(shoulderGeo, coatMat);
  lShoulder.scale.set(1.1, 0.88, 1.0);
  lShoulder.position.set(-0.28, 1.37, 0);
  const rShoulder = new THREE.Mesh(shoulderGeo, coatMat);
  rShoulder.scale.set(1.1, 0.88, 1.0);
  rShoulder.position.set(0.28, 1.37, 0);

  const epauletteGeo = trackGeo(new THREE.TorusGeometry(0.088, 0.014, 6, 12, Math.PI));
  const lEp = new THREE.Mesh(epauletteGeo, brassMat);
  lEp.position.set(-0.28, 1.41, 0);
  lEp.rotation.y = Math.PI / 2;
  const rEp = new THREE.Mesh(epauletteGeo, brassMat);
  rEp.position.set(0.28, 1.41, 0);
  rEp.rotation.y = Math.PI / 2;

  // ==================== 3. Articulated Anime Arms & Sleek Third-Person Carbine ====================
  const armPivot = new THREE.Group();
  armPivot.position.set(0, 1.34, 0);

  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.056, 0.22, 6, 10));
  const forearmGeo = trackGeo(new THREE.CapsuleGeometry(0.05, 0.2, 6, 10));
  const gloveHandGeo = trackGeo(new THREE.SphereGeometry(0.054, 10, 8));

  // Left support arm reaching forward to cradle carbine handguard
  const lArmGroup = new THREE.Group();
  lArmGroup.position.set(-0.29, 0, 0);
  const lUpperArm = new THREE.Mesh(upperArmGeo, coatMat);
  lUpperArm.position.set(0.03, -0.1, -0.1);
  lUpperArm.rotation.set(0.82, 0, -0.25);
  const lForearm = new THREE.Mesh(forearmGeo, innerShirtMat);
  lForearm.position.set(0.14, -0.16, -0.29);
  lForearm.rotation.set(1.38, -0.45, 0);
  const lHand = new THREE.Mesh(gloveHandGeo, leatherMat);
  lHand.position.set(0.24, -0.18, -0.42);
  lArmGroup.add(lUpperArm, lForearm, lHand);

  // Right trigger arm holding tactical rifle
  const rArmGroup = new THREE.Group();
  rArmGroup.position.set(0.29, 0, 0);
  const rUpperArm = new THREE.Mesh(upperArmGeo, coatMat);
  rUpperArm.position.set(-0.02, -0.11, -0.09);
  rUpperArm.rotation.set(0.75, 0, 0.16);
  const rForearm = new THREE.Mesh(forearmGeo, innerShirtMat);
  rForearm.position.set(-0.06, -0.18, -0.24);
  rForearm.rotation.set(1.42, 0.22, 0);
  const rHand = new THREE.Mesh(gloveHandGeo, leatherMat);
  rHand.position.set(-0.09, -0.19, -0.32);
  rArmGroup.add(rUpperArm, rForearm, rHand);

  // Sleek Third-Person Tactical Rifle held across chest/right shoulder
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.14, -0.16, -0.34);
  gunGroup.rotation.y = 0.14;
  const gunReceiver = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.085, 0.36)), gunBodyMat);
  const gunHandguard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.032, 0.24, 10)), gunWoodMat);
  gunHandguard.rotation.x = Math.PI / 2;
  gunHandguard.position.set(0, 0.01, -0.28);
  const gunBarrel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.016, 0.26, 8)), brassMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.018, -0.48);
  const gunStock = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.088, 0.22)), gunWoodMat);
  gunStock.position.set(0, -0.022, 0.25);
  const gunMag = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.15, 0.06)), gunBodyMat);
  gunMag.position.set(0, -0.1, -0.09);
  gunMag.rotation.x = -0.25;
  const gunOptic = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 10)), gunBodyMat);
  gunOptic.rotation.x = Math.PI / 2;
  gunOptic.position.set(0, 0.068, -0.04);
  gunGroup.add(gunReceiver, gunHandguard, gunBarrel, gunStock, gunMag, gunOptic);

  armPivot.add(lArmGroup, rArmGroup, gunGroup);

  // ==================== 4. Expressive Sculpted Anime Head, Hair & Headgear (y = 1.48 -> 2.02) ====================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, 0);

  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.062, 0.072, 0.12, 10)), skinMat);
  neck.position.set(0, 0.04, 0);

  // Smooth oval anime head with painted expressive eyes/face (headMesh — headshot hitbox!)
  const headMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.205, 18, 16)), faceMat);
  headMesh.scale.set(0.96, 1.08, 0.98);
  // Rotate Y by -PI/2 so sphere texture u=0.5 faces directly toward -Z (forward)!
  headMesh.rotation.y = -Math.PI / 2;
  headMesh.position.set(0, 0.22, 0);
  headMesh.castShadow = true;
  headMesh.userData = { entityId: id, part: 'head' };

  // Delicate anime ears
  const earGeo = trackGeo(new THREE.SphereGeometry(0.036, 8, 8));
  const lEar = new THREE.Mesh(earGeo, skinMat);
  lEar.scale.set(0.55, 1.15, 0.75);
  lEar.position.set(-0.195, 0.21, 0.01);
  const rEar = new THREE.Mesh(earGeo, skinMat);
  rEar.scale.set(0.55, 1.15, 0.75);
  rEar.position.set(0.195, 0.21, 0.01);

  // Layered Anime Hair Crown (smooth outer dome covering top & back of skull)
  const hairCrown = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.218, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.66)),
    hairMat
  );
  hairCrown.scale.set(1.01, 1.07, 1.04);
  hairCrown.position.set(0, 0.235, 0.015);
  hairCrown.rotation.x = 0.22;
  hairCrown.castShadow = true;

  // Swept Anime Bangs framing the forehead (zero boxy geometry!)
  const bangGeo = trackGeo(new THREE.ConeGeometry(0.052, 0.17, 7));
  const bangConfigs: Array<[number, number, number, number, number, number]> = [
    [-0.1, 0.34, -0.175, 0.26, 0.1, -0.32],
    [-0.035, 0.355, -0.195, 0.18, 0, -0.12],
    [0.04, 0.352, -0.192, 0.18, 0, 0.16],
    [0.105, 0.335, -0.17, 0.24, -0.1, 0.34],
  ];
  for (let i = 0; i < bangConfigs.length; i++) {
    const [bx, by, bz, rx, ry, rz] = bangConfigs[i];
    const bang = new THREE.Mesh(bangGeo, i === 1 ? hairHighlightMat : hairMat);
    bang.scale.set(0.95, 1, 0.45);
    bang.position.set(bx, by, bz);
    bang.rotation.set(Math.PI + rx, ry, rz);
    headPivot.add(bang);
  }

  // Cheek-framing anime side locks
  const sideLockGeo = trackGeo(new THREE.CapsuleGeometry(0.036, 0.16, 5, 8));
  const lSideLock = new THREE.Mesh(sideLockGeo, hairMat);
  lSideLock.position.set(-0.185, 0.17, -0.065);
  lSideLock.rotation.set(-0.12, 0, 0.16);
  const rSideLock = new THREE.Mesh(sideLockGeo, hairMat);
  rSideLock.position.set(0.185, 0.17, -0.065);
  rSideLock.rotation.set(-0.12, 0, -0.16);

  // Dynamic Back Hair Tail / Ponytail (sways when running!)
  const hairTailPivot = new THREE.Group();
  hairTailPivot.position.set(0, 0.27, 0.21);
  if (isCT) {
    // Sleek anime high ponytail + brass hair tie
    const tie = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.055, 0.016, 6, 12)), brassMat);
    tie.position.set(0, 0.02, 0.01);
    const tailUpper = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.068, 0.22, 6, 10)), hairMat);
    tailUpper.position.set(0, -0.12, 0.09);
    tailUpper.rotation.x = 0.52;
    const tailTip = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.062, 0.18, 8)), hairHighlightMat);
    tailTip.position.set(0, -0.29, 0.16);
    tailTip.rotation.x = Math.PI + 0.35;
    hairTailPivot.add(tie, tailUpper, tailTip);
  } else {
    // Windswept anime spiky wolf-tail + crimson ribbon
    const spikes: Array<[number, number, number, number, number]> = [
      [0, -0.05, 0.08, 0.72, 0],
      [-0.08, -0.02, 0.07, 0.65, -0.38],
      [0.08, -0.02, 0.07, 0.65, 0.38],
      [0, 0.09, 0.05, 1.08, 0],
    ];
    for (let i = 0; i < spikes.length; i++) {
      const [sx, sy, sz, rx, rz] = spikes[i];
      const sp = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.064, 0.24, 7)), i === 3 ? hairHighlightMat : hairMat);
      sp.position.set(sx, sy, sz);
      sp.rotation.set(Math.PI - rx, 0, rz);
      hairTailPivot.add(sp);
    }
  }

  // Signature Windpost Anime Headgear: Aviator Goggles (CT) or Tactical Headband + Goggle Lens (T)
  const band = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.214, 0.02, 6, 18)), isCT ? leatherMat : coatTrimMat);
  band.rotation.x = Math.PI / 2 - 0.24;
  band.position.set(0, 0.33, 0.0);

  const goggleFrameGeo = trackGeo(new THREE.TorusGeometry(0.058, 0.015, 6, 14));
  const goggleLensGeo = trackGeo(new THREE.CircleGeometry(0.05, 12));

  const lGoggleFrame = new THREE.Mesh(goggleFrameGeo, brassMat);
  lGoggleFrame.position.set(-0.078, 0.355, -0.188);
  lGoggleFrame.rotation.set(-0.24, 0.24, 0);
  const lGoggleLens = new THREE.Mesh(goggleLensGeo, goggleGlassMat);
  lGoggleLens.position.set(-0.078, 0.355, -0.195);
  lGoggleLens.rotation.set(-0.24, Math.PI + 0.24, 0);

  const rGoggleFrame = new THREE.Mesh(goggleFrameGeo, brassMat);
  rGoggleFrame.position.set(0.078, 0.355, -0.188);
  rGoggleFrame.rotation.set(-0.24, -0.24, 0);
  const rGoggleLens = new THREE.Mesh(goggleLensGeo, goggleGlassMat);
  rGoggleLens.position.set(0.078, 0.355, -0.195);
  rGoggleLens.rotation.set(-0.24, Math.PI - 0.24, 0);

  headPivot.add(
    neck,
    headMesh,
    lEar,
    rEar,
    hairCrown,
    lSideLock,
    rSideLock,
    hairTailPivot,
    band,
    lGoggleFrame,
    lGoggleLens,
    rGoggleFrame,
    rGoggleLens
  );

  // Floating Windpost callsign plate
  const labelTex = createCallsignTexture(name, team, isBot);
  const spriteMat = trackMat(new THREE.SpriteMaterial({ map: labelTex, depthTest: false }));
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(1.68, 0.36, 1);
  labelSprite.position.set(0, 2.34, 0);

  upperBody.add(
    bodyMesh,
    chestFront,
    strap,
    emblem,
    waistBelt,
    beltBuckle,
    lPouch,
    rPouch,
    coatTailGroup,
    scarfCollar,
    scarfTailPivot,
    lShoulder,
    rShoulder,
    lEp,
    rEp,
    armPivot,
    headPivot
  );

  group.add(leftLeg, rightLeg, upperBody, labelSprite);
  scene.add(group);

  const HIT_FLASH_DURATION = 0.16;
  const DOWN_HIDE_DELAY = 1.35;
  let currentAction: SkyportMotion = 'Idle';
  let actionTime = Math.random() * motions.Idle;
  let fireAnimTimer = 0;
  let hitAnimTimer = 0;
  let downHideTimer = 0;
  const initialCrewId = pickSkyportCrew(id, team);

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
    moveSpeed: 0,
    skyportId: initialCrewId,
    skyportSkin: null as unknown as SkyportSkin,
    updatePosture: (dt: number) => {
      const target = entity.crouching ? 1 : 0;
      entity.crouchBlend = THREE.MathUtils.damp(entity.crouchBlend, target, 14, dt);
      const dropY = -0.45 * entity.crouchBlend;

      // Preserve exact raycast hitbox crouch alignment (bodyMesh & headMesh live inside upperBody)
      upperBody.position.y = dropY;
      labelSprite.position.y = 2.34 + dropY;

      const skin = entity.skyportSkin;
      if (!skin) return;

      // Subtle visual crouch drop on mounted Skyport root without modifying Skyport geometry
      skin.model.position.y = 0;

      if (fireAnimTimer > 0) fireAnimTimer = Math.max(0, fireAnimTimer - dt);
      if (hitAnimTimer > 0) hitAnimTimer = Math.max(0, hitAnimTimer - dt);

      let nextAction: SkyportMotion;
      if (!entity.alive) {
        nextAction = 'Down';
      } else if (hitAnimTimer > 0) {
        nextAction = 'Hit';
      } else if (fireAnimTimer > 0) {
        nextAction = 'Fire';
      } else if (entity.moveSpeed > 3.1 && !entity.crouching) {
        nextAction = 'Run';
      } else if (entity.moveSpeed > 0.25) {
        nextAction = 'Walk';
      } else {
        nextAction = 'Idle';
      }

      if (nextAction !== currentAction) {
        currentAction = nextAction;
        actionTime = 0;
      }

      actionTime += dt;
      const duration = motions[currentAction];
      const playTime =
        currentAction === 'Down' || currentAction === 'Hit' || currentAction === 'Fire'
          ? Math.min(duration, actionTime)
          : actionTime % duration;

      animateEntity(entity,currentAction,playTime,dt);

      if (!entity.alive && downHideTimer > 0) {
        downHideTimer = Math.max(0, downHideTimer - dt);
        if (downHideTimer === 0) {
          group.visible = false;
        }
      }
    },
    triggerHitFlash: () => {
      entity.hitFlashTimer = HIT_FLASH_DURATION;
      entity.skyportSkin?.flash(1);
      if (entity.alive) {
        hitAnimTimer = motions.Hit;
        if (currentAction === 'Hit') {
          actionTime = 0;
        }
      }
    },
    updateHitFlash: (dt: number) => {
      if (entity.hitFlashTimer > 0) {
        entity.hitFlashTimer = Math.max(0, entity.hitFlashTimer - dt);
        entity.skyportSkin?.flash(entity.hitFlashTimer / HIT_FLASH_DURATION);
      }
    },
    triggerFireAnim: () => {
      if (!entity.alive) return;
      fireAnimTimer = motions.Fire;
      if (currentAction === 'Fire') {
        actionTime = 0;
      }
    },
    triggerDownAnim: () => {
      entity.alive = false;
      entity.moveSpeed = 0;
      fireAnimTimer = 0;
      hitAnimTimer = 0;
      bodyMesh.visible = false;
      headMesh.visible = false;
      labelSprite.visible = false;
      group.visible = true;
      currentAction = 'Down';
      actionTime = 0;
      downHideTimer = DOWN_HIDE_DELAY;
      entity.skyportSkin?.play('Down', 0);
    },
    triggerRespawnAnim: () => {
      downHideTimer = 0;
      fireAnimTimer = 0;
      hitAnimTimer = 0;
      entity.hitFlashTimer = 0;
      entity.moveSpeed = 0;
      entity.skyportSkin?.flash(0);
      currentAction = 'Idle';
      actionTime = 0;
      bodyMesh.visible = true;
      headMesh.visible = true;
      labelSprite.visible = true;
      group.visible = true;
      entity.tactical=0; entity.skyportSkin?.play('Idle', 0);
    },
    setSkyportCrew: (crewId: SkyportCrewId) => {
      if (entity.skyportId === crewId && entity.skyportSkin) return;
      entity.skyportSkin?.release();
      entity.skyportId = crewId;
      entity.skyportSkin = mountSkyport(entity, crewId, {
        keep: [labelSprite, shadowDisc],
        shadows: true,
      });
      entity.skyportSkin.play(currentAction, 0);
    },
    dispose: () => {
      // Release Skyport model & restore original hitbox materials before disposing local resources
      entity.skyportSkin?.release();
      scene.remove(group);
      labelTex.dispose();
      geos.forEach((g) => g.dispose());
      localMats.forEach((m) => m.dispose());
    },
  };

  // Mount Skyport 07 character skin via official mountSkyport interface (keeps hitboxes, callsign & shadow disc)
  entity.skyportSkin = mountSkyport(entity, initialCrewId, {
    keep: [labelSprite, shadowDisc],
    shadows: true,
  });
  entity.skyportSkin.play('Idle', actionTime % motions.Idle);

  return entity;
}
