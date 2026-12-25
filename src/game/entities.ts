// SKYPORT08
import { animateEntity } from './SkyportMotion.mjs';
import * as THREE from 'three';
import type { ArenaMaterials } from './materials';
import { SQUAD_META, type SquadId } from './types';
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
  squadId?: SquadId;
  isBot: boolean;
  lifeId: number;
  crouching: boolean;
  crouchBlend: number;
  airborne: boolean;
  airBlend: number;
  weaponKey: string;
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
  botRollTimer: number;
  botRollCooldown: number;
  botRollDir: 0 | 1 | 2 | 3;
  botRollVecX: number;
  botRollVecZ: number;
  skyportId: SkyportCrewId;
  skyportSkin: SkyportSkin;
  updatePosture: (dt: number) => void;
  setWeapon: (weaponKey: string) => void;
  setSquad: (squadId: SquadId | undefined) => void;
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

// ==================== Shared Ultra-Lightweight Resources (Zero Duplicate Meshes / VRAM!) ====================
let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedShadowMat: THREE.MeshBasicMaterial | null = null;
let sharedShadowGeo: THREE.PlaneGeometry | null = null;
let sharedBodyHitGeo: THREE.LatheGeometry | null = null;
let sharedHeadHitGeo: THREE.SphereGeometry | null = null;
let sharedHitboxBaseMat: THREE.MeshBasicMaterial | null = null;

// Shared primitives & palette for third-person weapon meshes mounted onto Skyport's Weapon bone
let tpUnitBox: THREE.BoxGeometry | null = null;
let tpUnitCyl: THREE.CylinderGeometry | null = null;
let tpUnitSphere: THREE.SphereGeometry | null = null;

interface TpWeaponPalette {
  dark: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  olive: THREE.MeshStandardMaterial;
  tan: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  grip: THREE.MeshStandardMaterial;
  scope: THREE.MeshStandardMaterial;
  laser: THREE.MeshStandardMaterial;
  smoke: THREE.MeshStandardMaterial;
  flash: THREE.MeshStandardMaterial;
  fire: THREE.MeshStandardMaterial;
  frag: THREE.MeshStandardMaterial;
}

let tpPalette: TpWeaponPalette | null = null;

function getSharedResources() {
  if (!sharedShadowTex) {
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
    sharedShadowTex = new THREE.CanvasTexture(c);
  }
  if (!sharedShadowMat) {
    sharedShadowMat = new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }
  if (!sharedShadowGeo) {
    sharedShadowGeo = new THREE.PlaneGeometry(1.12, 1.12);
  }
  if (!sharedBodyHitGeo) {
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
    sharedBodyHitGeo = new THREE.LatheGeometry(torsoProfile, 12);
  }
  if (!sharedHeadHitGeo) {
    sharedHeadHitGeo = new THREE.SphereGeometry(0.21, 10, 8);
  }
  if (!sharedHitboxBaseMat) {
    sharedHitboxBaseMat = new THREE.MeshBasicMaterial({ color: 0xffffff, visible: false });
  }
  if (!tpUnitBox) tpUnitBox = new THREE.BoxGeometry(1, 1, 1);
  if (!tpUnitCyl) tpUnitCyl = new THREE.CylinderGeometry(1, 1, 1, 8);
  if (!tpUnitSphere) tpUnitSphere = new THREE.SphereGeometry(1, 8, 6);
  if (!tpPalette) {
    const mk = (color: number, roughness = 0.52, metalness = 0.28, emissive = 0x000000, ei = 0) =>
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        ...(emissive ? { emissive, emissiveIntensity: ei } : {}),
      });
    tpPalette = {
      dark: mk(0x222936, 0.52, 0.45),
      metal: mk(0x4c586b, 0.42, 0.6),
      chrome: mk(0xcfd9e6, 0.24, 0.85),
      wood: mk(0xa85f32, 0.68, 0.08),
      olive: mk(0x456343, 0.62, 0.12),
      tan: mk(0xc8a36c, 0.62, 0.12),
      gold: mk(0xf0b246, 0.34, 0.68),
      grip: mk(0x1b2029, 0.78, 0.08),
      scope: mk(0x4ef0d6, 0.2, 0.3, 0x22c8b0, 0.7),
      laser: mk(0xff2f76, 0.2, 0.3, 0xff1e66, 1.35),
      smoke: mk(0x2dd4bf, 0.45, 0.2),
      flash: mk(0x38bdf8, 0.4, 0.25),
      fire: mk(0xf97316, 0.35, 0.1, 0xff5a1f, 0.9),
      frag: mk(0x526b3d, 0.55, 0.2),
    };
  }

  return {
    shadowMat: sharedShadowMat,
    shadowGeo: sharedShadowGeo,
    bodyHitGeo: sharedBodyHitGeo,
    headHitGeo: sharedHeadHitGeo,
    hitboxBaseMat: sharedHitboxBaseMat,
    unitBox: tpUnitBox,
    unitCyl: tpUnitCyl,
    unitSphere: tpUnitSphere,
    pal: tpPalette,
  };
}

/**
 * Populate a lightweight, unmistakable 3rd-person weapon silhouette inside Skyport's `Weapon` bone.
 * Coordinate system matches Skyport.mjs `carbine()`: origin at right grip, barrel along +Z, units in metres.
 */
function buildThirdPersonWeapon(root: THREE.Group, weaponKey: string) {
  while (root.children.length > 0) {
    root.remove(root.children[0]);
  }
  const { unitBox, unitCyl, unitSphere, pal } = getSharedResources();

  const box = (
    sx: number,
    sy: number,
    sz: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(unitBox, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    root.add(m);
  };
  const cyl = (
    r: number,
    len: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = Math.PI / 2,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(unitCyl, mat);
    m.scale.set(r, len, r);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    root.add(m);
  };
  const sph = (rx: number, ry: number, rz: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(unitSphere, mat);
    m.scale.set(rx, ry, rz);
    m.position.set(x, y, z);
    m.castShadow = true;
    root.add(m);
  };

  switch (weaponKey) {
    case 'usps': {
      box(0.055, 0.14, 0.065, 0, 0.0, 0, pal.grip, -0.2);
      box(0.065, 0.075, 0.24, 0, 0.085, 0.08, pal.dark);
      cyl(0.025, 0.2, 0, 0.09, 0.28, pal.dark); // Silencer
      cyl(0.028, 0.02, 0, 0.09, 0.37, pal.gold);
      break;
    }
    case 'glock': {
      box(0.055, 0.145, 0.065, 0, 0.0, 0, pal.grip, -0.22);
      box(0.068, 0.078, 0.23, 0, 0.085, 0.075, pal.metal);
      box(0.07, 0.03, 0.22, 0, 0.11, 0.075, pal.dark);
      break;
    }
    case 'fiveseven': {
      box(0.055, 0.145, 0.065, 0, 0.0, 0, pal.grip, -0.2);
      box(0.066, 0.078, 0.25, 0, 0.086, 0.09, pal.dark);
      box(0.068, 0.024, 0.22, 0, 0.12, 0.09, pal.chrome);
      break;
    }
    case 'deagle': {
      box(0.06, 0.15, 0.072, 0, 0.0, 0, pal.grip, -0.22);
      box(0.082, 0.095, 0.31, 0, 0.095, 0.12, pal.chrome);
      box(0.086, 0.026, 0.28, 0, 0.135, 0.12, pal.gold);
      break;
    }
    case 'revolver': {
      box(0.055, 0.145, 0.068, 0, -0.01, -0.01, pal.wood, -0.32);
      cyl(0.044, 0.09, 0, 0.09, 0.07, pal.chrome); // Revolving cylinder
      cyl(0.046, 0.016, 0, 0.09, 0.07, pal.gold);
      box(0.052, 0.075, 0.24, 0, 0.098, 0.21, pal.chrome);
      break;
    }
    case 'mac10': {
      box(0.055, 0.14, 0.062, 0, -0.01, 0, pal.grip, -0.1);
      box(0.046, 0.22, 0.05, 0, -0.13, 0.01, pal.dark, -0.1); // Stick mag
      box(0.092, 0.115, 0.28, 0, 0.09, 0.07, pal.dark);
      cyl(0.024, 0.11, 0, 0.095, 0.25, pal.metal);
      break;
    }
    case 'mp9': {
      box(0.055, 0.14, 0.065, 0, 0, 0, pal.grip, -0.18);
      box(0.052, 0.21, 0.055, 0, -0.11, 0.03, pal.metal, -0.12);
      box(0.085, 0.11, 0.32, 0, 0.09, 0.09, pal.dark);
      box(0.045, 0.09, 0.045, 0, 0.01, 0.2, pal.grip); // Foregrip
      cyl(0.022, 0.12, 0, 0.095, 0.29, pal.chrome);
      break;
    }
    case 'p90': {
      box(0.088, 0.13, 0.44, 0, 0.075, 0.03, pal.dark);
      box(0.065, 0.04, 0.3, 0, 0.155, 0.09, pal.tan); // Top horizontal mag
      box(0.058, 0.12, 0.07, 0, -0.01, 0.01, pal.grip, -0.15);
      cyl(0.024, 0.11, 0, 0.09, 0.29, pal.metal);
      break;
    }
    case 'nova': {
      box(0.068, 0.11, 0.24, 0, 0.05, -0.13, pal.wood);
      box(0.082, 0.1, 0.28, 0, 0.085, 0.09, pal.dark);
      cyl(0.026, 0.46, 0, 0.11, 0.43, pal.metal);
      cyl(0.024, 0.38, 0, 0.065, 0.39, pal.dark);
      box(0.082, 0.072, 0.2, 0, 0.065, 0.35, pal.wood); // Pump forend
      break;
    }
    case 'xm1014': {
      box(0.068, 0.115, 0.22, 0, 0.05, -0.12, pal.grip);
      box(0.086, 0.11, 0.3, 0, 0.09, 0.09, pal.dark);
      cyl(0.028, 0.46, 0, 0.115, 0.44, pal.dark);
      cyl(0.024, 0.4, 0, 0.07, 0.41, pal.metal);
      box(0.086, 0.075, 0.22, 0, 0.07, 0.34, pal.olive);
      break;
    }
    case 'famas': {
      box(0.058, 0.14, 0.065, 0, 0, 0, pal.grip, -0.18);
      box(0.086, 0.12, 0.48, 0, 0.085, 0.03, pal.dark);
      box(0.055, 0.038, 0.32, 0, 0.2, 0.07, pal.dark); // Carry handle
      box(0.052, 0.065, 0.05, 0, 0.16, -0.06, pal.metal);
      box(0.052, 0.065, 0.05, 0, 0.16, 0.2, pal.metal);
      box(0.048, 0.15, 0.08, 0, -0.04, -0.12, pal.metal); // Rear bullpup mag
      cyl(0.02, 0.22, 0, 0.095, 0.36, pal.metal);
      break;
    }
    case 'm4a1s': {
      box(0.058, 0.14, 0.065, 0, 0, 0, pal.grip, -0.2);
      box(0.07, 0.115, 0.22, 0, 0.07, -0.13, pal.dark);
      box(0.088, 0.12, 0.32, 0, 0.09, 0.09, pal.dark);
      box(0.048, 0.17, 0.078, 0, -0.04, 0.15, pal.metal, -0.15);
      box(0.078, 0.085, 0.22, 0, 0.095, 0.34, pal.metal);
      cyl(0.026, 0.24, 0, 0.098, 0.56, pal.dark); // Suppressor
      cyl(0.028, 0.022, 0, 0.098, 0.67, pal.gold);
      break;
    }
    case 'ak47': {
      box(0.058, 0.14, 0.065, 0, 0, 0, pal.wood, -0.2);
      box(0.072, 0.115, 0.24, 0, 0.065, -0.14, pal.wood);
      box(0.09, 0.12, 0.3, 0, 0.09, 0.09, pal.dark);
      box(0.052, 0.21, 0.085, 0, -0.055, 0.16, pal.wood, -0.34); // Banana mag
      box(0.082, 0.088, 0.22, 0, 0.095, 0.33, pal.wood);
      cyl(0.022, 0.24, 0, 0.098, 0.54, pal.metal);
      break;
    }
    case 'aug': {
      box(0.058, 0.14, 0.065, 0, 0, 0, pal.olive, -0.18);
      box(0.09, 0.125, 0.52, 0, 0.085, 0.04, pal.olive);
      box(0.048, 0.16, 0.082, 0, -0.04, -0.12, pal.tan);
      cyl(0.02, 0.13, 0, -0.01, 0.24, pal.dark, -0.15); // Foregrip
      cyl(0.022, 0.24, 0, 0.105, 0.4, pal.dark);
      cyl(0.036, 0.2, 0, 0.2, 0.1, pal.dark); // Optic
      cyl(0.038, 0.022, 0, 0.2, 0.2, pal.gold);
      break;
    }
    case 'negev': {
      box(0.06, 0.14, 0.068, 0, 0, 0, pal.grip, -0.2);
      box(0.085, 0.13, 0.22, 0, 0.07, -0.13, pal.dark);
      box(0.125, 0.145, 0.38, 0, 0.1, 0.13, pal.metal);
      box(0.14, 0.16, 0.14, 0, -0.05, 0.18, pal.olive); // Heavy ammo box drum
      box(0.12, 0.03, 0.07, 0.05, 0.07, 0.18, pal.gold); // Brass ammo belt
      cyl(0.028, 0.36, 0, 0.11, 0.48, pal.dark);
      break;
    }
    case 'ssg08': {
      box(0.056, 0.135, 0.062, 0, 0, 0, pal.grip, -0.2);
      box(0.066, 0.11, 0.26, 0, 0.065, -0.14, pal.metal);
      box(0.078, 0.095, 0.36, 0, 0.085, 0.14, pal.metal);
      cyl(0.02, 0.46, 0, 0.105, 0.54, pal.dark);
      cyl(0.036, 0.3, 0, 0.2, 0.14, pal.dark); // Scope
      cyl(0.042, 0.04, 0, 0.2, 0.29, pal.gold);
      cyl(0.03, 0.015, 0, 0.2, 0.31, pal.scope);
      break;
    }
    case 'awp': {
      box(0.058, 0.14, 0.066, 0, 0, 0, pal.grip, -0.22);
      box(0.075, 0.12, 0.28, 0, 0.065, -0.15, pal.olive);
      box(0.088, 0.115, 0.42, 0, 0.09, 0.16, pal.olive);
      cyl(0.024, 0.52, 0, 0.11, 0.6, pal.dark);
      box(0.05, 0.05, 0.08, 0, 0.11, 0.87, pal.gold); // Muzzle brake
      cyl(0.04, 0.34, 0, 0.21, 0.16, pal.dark); // Big sniper scope
      cyl(0.048, 0.05, 0, 0.21, 0.33, pal.gold);
      cyl(0.036, 0.016, 0, 0.21, 0.355, pal.scope);
      break;
    }
    case 'scar20': {
      box(0.058, 0.14, 0.066, 0, 0, 0, pal.grip, -0.2);
      box(0.078, 0.125, 0.24, 0, 0.07, -0.14, pal.tan);
      box(0.094, 0.12, 0.44, 0, 0.095, 0.16, pal.tan);
      box(0.052, 0.18, 0.09, 0, -0.045, 0.16, pal.dark);
      cyl(0.024, 0.38, 0, 0.105, 0.54, pal.dark);
      cyl(0.038, 0.3, 0, 0.215, 0.15, pal.dark);
      cyl(0.044, 0.035, 0, 0.215, 0.3, pal.gold);
      break;
    }
    case 'laser_cannon': {
      box(0.065, 0.14, 0.07, 0, 0, 0, pal.grip, -0.2);
      box(0.11, 0.14, 0.42, 0, 0.1, 0.1, pal.dark);
      cyl(0.058, 0.2, 0, 0.11, 0.18, pal.laser); // Glowing nuclear core
      box(0.036, 0.055, 0.44, -0.05, 0.11, 0.5, pal.metal);
      box(0.036, 0.055, 0.44, 0.05, 0.11, 0.5, pal.metal);
      cyl(0.022, 0.42, 0, 0.11, 0.5, pal.laser);
      box(0.135, 0.026, 0.04, 0, 0.11, 0.42, pal.gold);
      box(0.135, 0.026, 0.04, 0, 0.11, 0.56, pal.gold);
      break;
    }
    case 'knife': {
      cyl(0.028, 0.15, 0, 0.0, 0.0, pal.wood, 0);
      box(0.03, 0.022, 0.11, 0, 0.08, 0.01, pal.gold); // Crossguard
      box(0.014, 0.28, 0.06, 0, 0.22, 0.01, pal.chrome); // Bowie blade
      break;
    }
    case 'grenade_smoke': {
      cyl(0.055, 0.17, 0, 0.02, 0.02, pal.smoke, 0);
      cyl(0.032, 0.045, 0, 0.115, 0.02, pal.gold, 0);
      break;
    }
    case 'grenade_flash': {
      cyl(0.055, 0.17, 0, 0.02, 0.02, pal.flash, 0);
      cyl(0.032, 0.045, 0, 0.115, 0.02, pal.gold, 0);
      break;
    }
    case 'grenade_molotov': {
      cyl(0.056, 0.16, 0, 0.02, 0.02, pal.wood, 0);
      cyl(0.026, 0.08, 0, 0.125, 0.02, pal.wood, 0);
      sph(0.045, 0.065, 0.045, 0, 0.19, 0.02, pal.fire);
      break;
    }
    case 'grenade_frag': {
      sph(0.068, 0.082, 0.068, 0, 0.02, 0.02, pal.frag);
      cyl(0.024, 0.05, 0, 0.11, 0.02, pal.gold, 0);
      break;
    }
    default: {
      // Fallback compact carbine
      box(0.058, 0.14, 0.065, 0, 0, 0, pal.grip, -0.2);
      box(0.085, 0.12, 0.36, 0, 0.09, 0.1, pal.dark);
      cyl(0.022, 0.24, 0, 0.095, 0.38, pal.metal);
      break;
    }
  }
}

function createCallsignTexture(
  name: string,
  team: 'CT' | 'T' | 'BOT',
  isBot: boolean,
  squadId?: SquadId
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 54;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);

  const sq = squadId ? SQUAD_META[squadId] : null;
  const badgeFill = sq
    ? sq.bgHex
    : team === 'CT'
      ? 'rgba(13, 46, 68, 0.86)'
      : team === 'T'
        ? 'rgba(84, 24, 20, 0.86)'
        : 'rgba(18, 42, 48, 0.84)';
  const accent = sq
    ? sq.color
    : team === 'CT'
      ? '#5ed3ff'
      : team === 'T'
        ? '#ff7d4d'
        : isBot
          ? '#ffcf6b'
          : '#7ae7c7';

  ctx.fillStyle = badgeFill;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 42, 9);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(14, 14, 6, 26, 3);
  ctx.fill();

  const tag = sq ? `[${sq.shortName}] ` : team === 'CT' ? '[CT] ' : team === 'T' ? '[T] ' : '';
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

/**
 * Lightweight Skyport 07 Combat Entity wrapper:
 * - Zero hidden duplicate legacy meshes/textures (saves >85% per-entity RAM/VRAM!)
 * - Exact raycast hitboxes (`bodyMesh`, `headMesh`) kept synced via SkyportMotion.mjs
 * - Real-time 3rd-person weapon sync mounted directly on Skyport's `Weapon` bone
 * - Full airborne Jump & Jump-Crouch (`跳蹲`) state tracking
 */
export function createCombatEntity(
  scene: THREE.Scene,
  _mats: ArenaMaterials,
  id: string,
  name: string,
  team: 'CT' | 'T' | 'BOT',
  isBot: boolean,
  squadId?: SquadId
): CombatEntity {
  const shared = getSharedResources();
  const group = new THREE.Group();

  // Soft warm ground contact shadow disc (shared geo + shared mat)
  const shadowDisc = new THREE.Mesh(shared.shadowGeo, shared.shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.025;
  group.add(shadowDisc);

  // Minimal structural placeholders required by CombatEntity interface & Skyport raycast hitboxes
  const leftLeg = new THREE.Group();
  const rightLeg = new THREE.Group();
  const upperBody = new THREE.Group();

  const bodyMesh = new THREE.Mesh(shared.bodyHitGeo, shared.hitboxBaseMat);
  bodyMesh.scale.set(1.08, 1.0, 0.82);
  bodyMesh.position.set(0, 0.82, 0);
  bodyMesh.userData = { entityId: id, part: 'body' };

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, 0);
  const headMesh = new THREE.Mesh(shared.headHitGeo, shared.hitboxBaseMat);
  headMesh.position.set(0, 0.22, 0);
  headMesh.userData = { entityId: id, part: 'head' };
  headPivot.add(headMesh);
  upperBody.add(bodyMesh, headPivot);

  // Floating Windpost callsign plate
  let labelTex = createCallsignTexture(name, team, isBot, squadId);
  const spriteMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
  const labelSprite = new THREE.Sprite(spriteMat);
  labelSprite.scale.set(1.68, 0.36, 1);
  labelSprite.position.set(0, 2.34, 0);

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

  // 3rd-person dynamic weapon container mounted onto Skyport's `Weapon` bone
  const tpWeaponMount = new THREE.Group();
  tpWeaponMount.name = 'SkyportDynamicWeapon';
  let mountedWeaponKey = '';

  const attachWeaponMountToSkin = (skin: SkyportSkin, wKey: string) => {
    const weaponBone = skin.model.getObjectByName('Weapon');
    if (!weaponBone) return;
    // Hide default carbine surface mesh inside Skyport's Weapon bone without modifying Skyport.mjs
    for (const ch of weaponBone.children) {
      if (ch.name === 'Weapon_surface') {
        ch.visible = false;
      }
    }
    if (tpWeaponMount.parent !== weaponBone) {
      weaponBone.add(tpWeaponMount);
    }
    if (mountedWeaponKey !== wKey) {
      mountedWeaponKey = wKey;
      buildThirdPersonWeapon(tpWeaponMount, wKey);
    }
  };

  const entity: CombatEntity = {
    id,
    name,
    team,
    squadId,
    isBot,
    lifeId: 1,
    crouching: false,
    crouchBlend: 0,
    airborne: false,
    airBlend: 0,
    weaponKey: isBot ? 'ak47' : 'usps',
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
    botRollTimer: -1,
    botRollCooldown: 2.2 + Math.random() * 2.5,
    botRollDir: 0,
    botRollVecX: 0,
    botRollVecZ: 0,
    skyportId: initialCrewId,
    skyportSkin: null as unknown as SkyportSkin,
    setWeapon: (weaponKey: string) => {
      const nextKey = weaponKey || 'usps';
      entity.weaponKey = nextKey;
      if (entity.skyportSkin) {
        attachWeaponMountToSkin(entity.skyportSkin, nextKey);
      }
    },
    setSquad: (nextSquadId: SquadId | undefined) => {
      if (entity.squadId === nextSquadId) return;
      entity.squadId = nextSquadId;
      const oldTex = labelTex;
      labelTex = createCallsignTexture(entity.name, entity.team, entity.isBot, nextSquadId);
      spriteMat.map = labelTex;
      spriteMat.needsUpdate = true;
      oldTex.dispose();
    },
    updatePosture: (dt: number) => {
      const targetCrouch = entity.crouching ? 1 : 0;
      entity.crouchBlend = THREE.MathUtils.damp(entity.crouchBlend, targetCrouch, 14, dt);
      const targetAir = entity.alive && entity.airborne ? 1 : 0;
      entity.airBlend = THREE.MathUtils.damp(entity.airBlend, targetAir, 18, dt);

      const groundDrop = -0.45 * entity.crouchBlend * (1 - entity.airBlend);
      const airLift = 0.14 * entity.airBlend * entity.crouchBlend;

      upperBody.position.y = groundDrop + airLift;
      labelSprite.position.y = 2.34 + groundDrop + airLift;
      // Fade/shrink ground contact shadow slightly when airborne
      const sScale = Math.max(0.55, 1 - 0.35 * entity.airBlend);
      shadowDisc.scale.set(sScale, sScale, 1);

      const skin = entity.skyportSkin;
      if (!skin) return;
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
      } else if (entity.airborne) {
        nextAction = 'Idle';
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

      animateEntity(entity, currentAction, playTime, dt);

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
      entity.airborne = false;
      entity.airBlend = 0;
      entity.moveSpeed = 0;
      entity.botRollTimer = -1;
      entity.tactical = 0;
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
      entity.airborne = false;
      entity.airBlend = 0;
      entity.moveSpeed = 0;
      entity.botRollTimer = -1;
      entity.botRollCooldown = 2.0 + Math.random() * 2.0;
      entity.skyportSkin?.flash(0);
      currentAction = 'Idle';
      actionTime = 0;
      bodyMesh.visible = true;
      headMesh.visible = true;
      labelSprite.visible = true;
      group.visible = true;
      entity.tactical = 0;
      entity.skyportSkin?.play('Idle', 0);
    },
    setSkyportCrew: (crewId: SkyportCrewId) => {
      if (entity.skyportId === crewId && entity.skyportSkin) return;
      tpWeaponMount.parent?.remove(tpWeaponMount);
      entity.skyportSkin?.release();
      entity.skyportId = crewId;
      entity.skyportSkin = mountSkyport(entity, crewId, {
        keep: [labelSprite, shadowDisc],
        shadows: true,
      });
      mountedWeaponKey = '';
      attachWeaponMountToSkin(entity.skyportSkin, entity.weaponKey);
      entity.skyportSkin.play(currentAction, 0);
    },
    dispose: () => {
      tpWeaponMount.parent?.remove(tpWeaponMount);
      while (tpWeaponMount.children.length > 0) tpWeaponMount.remove(tpWeaponMount.children[0]);
      entity.skyportSkin?.release();
      scene.remove(group);
      labelTex.dispose();
      spriteMat.dispose();
    },
  };

  // Mount Skyport 07 character skin via official mountSkyport interface
  entity.skyportSkin = mountSkyport(entity, initialCrewId, {
    keep: [labelSprite, shadowDisc],
    shadows: true,
  });
  attachWeaponMountToSkin(entity.skyportSkin, entity.weaponKey);
  entity.skyportSkin.play('Idle', actionTime % motions.Idle);

  return entity;
}
