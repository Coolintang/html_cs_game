import type * as THREE from 'three';

export type SkyportCrewId = 'piper' | 'forge' | 'moss';
export type SkyportItemId = 'carbine' | 'cargo' | 'aid' | 'lantern' | 'spring' | 'cell';
export type SkyportId = SkyportCrewId | SkyportItemId;
export type SkyportMotion = 'Idle' | 'Walk' | 'Run' | 'Fire' | 'Hit' | 'Down';

export interface SkyportOptions {
  shadows?: boolean;
  accent?: number;
  armed?: boolean;
}

export interface SkyportMountOptions extends SkyportOptions {
  keep?: THREE.Object3D[];
}

export interface SkyportEntityLike {
  group: THREE.Object3D;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
}

export interface SkyportSkin {
  model: THREE.Group;
  play(name: SkyportMotion, time: number): void;
  flash(amount: number): void;
  release(): void;
}

export declare const crew: SkyportCrewId[];
export declare const items: SkyportItemId[];
export declare const motions: Record<SkyportMotion, number>;

export declare function createSkyport(id: SkyportId, opts?: SkyportOptions): THREE.Group;
export declare function animateSkyport(root: THREE.Object3D, action?: SkyportMotion, t?: number): void;
export declare function disposeSkyport(root: THREE.Object3D): void;
export declare function mountSkyport(
  ent: SkyportEntityLike,
  id?: SkyportCrewId,
  opts?: SkyportMountOptions
): SkyportSkin;
