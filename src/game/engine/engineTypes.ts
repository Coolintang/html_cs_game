import * as THREE from 'three';
import {
  WEAPONS,
  type GrenadeType,
  type LootCrateState,
  type WeaponKey,
} from '../types';

export const GRENADE_GRAVITY = 19.5;
export const TRAJ_STEPS = 34;
export const TRAJ_BEADS = 28;
export const MAX_TRACERS = 16;
export const MAX_TRANSIENT_IMPACTS = 128;
export const MAX_DECAL_IMPACTS = 48;

export interface TracerEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export interface ImpactEffect {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  isDecal?: boolean;
  vel?: THREE.Vector3;
  gravity?: number;
  expandRate?: number;
  fadeMat?: THREE.MeshBasicMaterial;
  disposeMat?: boolean;
  faceCamera?: boolean;
}

export interface WorldDamagePopup {
  id: number;
  pos: THREE.Vector3;
  amount: number;
  armorAbsorbed?: number;
  isHead: boolean;
  isKill: boolean;
  life: number;
  maxLife: number;
}

export interface ActiveGrenade {
  type: GrenadeType;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  isLocalThrower: boolean;
  throwerName: string;
  bounces: number;
}

export interface SmokeCloud {
  group: THREE.Group;
  center: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
  mat: THREE.MeshToonMaterial;
}

export interface FireZone {
  group: THREE.Group;
  flames: THREE.Mesh[];
  center: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
  tickAccum: number;
  isLocalThrower: boolean;
  throwerName: string;
  light: THREE.PointLight;
}

export interface FlashBurst {
  light: THREE.PointLight;
  life: number;
}

export interface LootCrateVisual {
  state: LootCrateState;
  group: THREE.Group;
  lid: THREE.Mesh;
  marker: THREE.Mesh;
  beamMesh?: THREE.Mesh;
  beamMat?: THREE.MeshBasicMaterial;
  openAnim: number;
  beamLife: number;
  vanishTimer: number;
}

export interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

export interface NukeDropInfo {
  dropId: string;
  x: number;
  y: number;
  z: number;
  zoneName: string;
  claimedBy: string | null;
  claimedByName: string | null;
}

export interface ActiveLaserBeam {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  auraMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

export function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createInitialAmmo(): Record<WeaponKey, number> {
  return {
    usps: WEAPONS.usps.magSize,
    glock: WEAPONS.glock.magSize,
    fiveseven: WEAPONS.fiveseven.magSize,
    deagle: WEAPONS.deagle.magSize,
    revolver: WEAPONS.revolver.magSize,
    mac10: WEAPONS.mac10.magSize,
    mp9: WEAPONS.mp9.magSize,
    nova: WEAPONS.nova.magSize,
    xm1014: WEAPONS.xm1014.magSize,
    p90: WEAPONS.p90.magSize,
    famas: WEAPONS.famas.magSize,
    m4a1s: WEAPONS.m4a1s.magSize,
    ak47: WEAPONS.ak47.magSize,
    aug: WEAPONS.aug.magSize,
    negev: WEAPONS.negev.magSize,
    ssg08: WEAPONS.ssg08.magSize,
    awp: WEAPONS.awp.magSize,
    scar20: WEAPONS.scar20.magSize,
    laser_cannon: 0,
    knife: 0,
  };
}

export function createInitialReserve(): Record<WeaponKey, number> {
  return {
    usps: WEAPONS.usps.maxReserve,
    glock: WEAPONS.glock.maxReserve,
    fiveseven: WEAPONS.fiveseven.maxReserve,
    deagle: WEAPONS.deagle.maxReserve,
    revolver: WEAPONS.revolver.maxReserve,
    mac10: WEAPONS.mac10.maxReserve,
    mp9: WEAPONS.mp9.maxReserve,
    nova: WEAPONS.nova.maxReserve,
    xm1014: WEAPONS.xm1014.maxReserve,
    p90: WEAPONS.p90.maxReserve,
    famas: WEAPONS.famas.maxReserve,
    m4a1s: WEAPONS.m4a1s.maxReserve,
    ak47: WEAPONS.ak47.maxReserve,
    aug: WEAPONS.aug.maxReserve,
    negev: WEAPONS.negev.maxReserve,
    ssg08: WEAPONS.ssg08.maxReserve,
    awp: WEAPONS.awp.maxReserve,
    scar20: WEAPONS.scar20.maxReserve,
    laser_cannon: 0,
    knife: 0,
  };
}
