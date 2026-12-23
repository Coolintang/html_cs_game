import * as THREE from 'three';

export interface CombatEntity {
  id: string;
  name: string;
  team: 'CT' | 'T' | 'BOT';
  isBot: boolean;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  labelSprite: THREE.Sprite;
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  targetYaw: number;
  hp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  headshots: number;
  aiTimer: number;
  aiDir: THREE.Vector3;
  shootCooldown: number;
  walkPhase: number;
  dispose: () => void;
}

function createCallsignTexture(name: string, team: 'CT' | 'T' | 'BOT'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 56;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
  ctx.fillRect(14, 8, 228, 38);

  const accent = team === 'CT' ? '#60a5fa' : team === 'T' ? '#f59e0b' : '#f87171';
  ctx.fillStyle = accent;
  ctx.fillRect(14, 8, 5, 38);

  ctx.font = '600 22px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name.slice(0, 15), 132, 28);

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;

export function createCombatEntity(
  scene: THREE.Scene,
  id: string,
  name: string,
  team: 'CT' | 'T' | 'BOT',
  isBot: boolean
): CombatEntity {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Distinct CT Navy vs T Desert-Olive vs Bot Crimson-Slate uniforms
  const uniformHex = team === 'CT' ? 0x2a4d6e : team === 'T' ? 0x735b3d : 0x8f3434;
  const armorHex = team === 'CT' ? 0x1a2636 : team === 'T' ? 0x3b3329 : 0x262930;
  const pantsHex = team === 'CT' ? 0x223244 : 0x3a342a;

  const uniformMat = trackMat(
    new THREE.MeshStandardMaterial({ color: uniformHex, roughness: 0.78, metalness: 0.08 })
  );
  const vestMat = trackMat(
    new THREE.MeshStandardMaterial({ color: armorHex, roughness: 0.58, metalness: 0.25 })
  );
  const pantsMat = trackMat(
    new THREE.MeshStandardMaterial({ color: pantsHex, roughness: 0.84, metalness: 0.05 })
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xdfb895, roughness: 0.68, metalness: 0.02 })
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15, metalness: 0.92 })
  );
  const metalMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x1e242c, roughness: 0.3, metalness: 0.85 })
  );

  // Soft contact shadow disc grounded at y = 0.025
  if (!sharedShadowTex) sharedShadowTex = createShadowDiscTexture();
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.85,
    })
  );
  const shadowDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.15, 1.15)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  group.add(shadowDisc);

  // Articulated legs + boots
  const legGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.72, 0.24));
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.15, 0.36, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.15, 0.36, 0);
  rightLeg.castShadow = true;

  // Primary Torso + Body Hitbox
  const bodyMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.74, 0.34)), uniformMat);
  bodyMesh.position.set(0, 1.08, 0);
  bodyMesh.castShadow = true;
  bodyMesh.userData = { entityId: id, part: 'body' };

  // Armored Tactical Plate Carrier Vest
  const vest = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.61, 0.56, 0.4)), vestMat);
  vest.position.set(0, 1.1, 0);
  vest.castShadow = true;

  // Arms holding rifle
  const armGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.52, 0.18));
  const leftArm = new THREE.Mesh(armGeo, uniformMat);
  leftArm.position.set(-0.37, 1.14, -0.14);
  leftArm.rotation.x = 0.75;
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, uniformMat);
  rightArm.position.set(0.37, 1.12, -0.12);
  rightArm.rotation.x = 0.82;
  rightArm.castShadow = true;

  // Head + Headshot Hitbox + Tactical Helmet & Visor
  const headMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.32)), skinMat);
  headMesh.position.set(0, 1.63, 0);
  headMesh.castShadow = true;
  headMesh.userData = { entityId: id, part: 'head' };

  const helmet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.37, 0.2, 0.38)), vestMat);
  helmet.position.set(0, 1.75, 0.01);
  helmet.castShadow = true;

  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 0.09, 0.06)), visorMat);
  visor.position.set(0, 1.66, -0.165);

  // Held tactical rifle
  const rifleBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.09, 0.62)), metalMat);
  rifleBody.position.set(0.24, 1.21, -0.4);
  rifleBody.castShadow = true;

  // Floating callsign sprite
  const labelTex = createCallsignTexture(name, team);
  const spriteMat = trackMat(new THREE.SpriteMaterial({ map: labelTex, depthTest: false }));
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(1.55, 0.34, 1);
  labelSprite.position.set(0, 2.22, 0);

  group.add(
    leftLeg,
    rightLeg,
    bodyMesh,
    vest,
    leftArm,
    rightArm,
    headMesh,
    helmet,
    visor,
    rifleBody,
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
    kills: 0,
    deaths: 0,
    headshots: 0,
    aiTimer: 0,
    aiDir: new THREE.Vector3(1, 0, 0),
    shootCooldown: 0.9,
    walkPhase: 0,
    dispose: () => {
      scene.remove(group);
      labelTex.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
