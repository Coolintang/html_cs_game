import * as THREE from 'three';
import { audioEngine } from '../../game/audio';
import { createArenaMaterials, type ArenaMaterials } from '../../game/materials';
import {
  MAP_SKY_PRESETS,
  buildAtmosphericPmremEnv,
  createRealisticAtmosphericSky,
  enhanceRealisticPbr,
} from '../../game/realisticPbr';
import { WEAPONS, type WeaponKey } from '../../game/types';
import { createWeaponRig, type WeaponRig } from '../../game/weapons';

export type RangeModeId = 'grid' | 'strafe' | 'sniper' | 'free';

export const RANGE_WEAPONS: WeaponKey[] = ['ak47', 'm4a1s', 'awp', 'ssg08', 'deagle', 'usps'];

export interface RangeHudSnapshot {
  mode: RangeModeId;
  weaponKey: WeaponKey;
  weaponName: string;
  ammo: number;
  magSize: number;
  reloading: boolean;
  running: boolean;
  finished: boolean;
  pointerLocked: boolean;
  timeLeft: number;
  score: number;
  bestScore: number;
  hits: number;
  shots: number;
  kills: number;
  headshots: number;
  streak: number;
  maxStreak: number;
  scopeLevel: 0 | 1 | 2;
  breathActive: boolean;
  breathRatio: number; // 0..1 remaining
  breathCooldown: boolean;
  hitMarkerKind: 'none' | 'body' | 'head';
  hitMarkerAlpha: number;
  lastCallout: string;
  sensitivity: number;
}

interface RangeTarget {
  id: number;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  baseX: number;
  baseZ: number;
  moveAmp: number;
  moveSpeed: number;
  movePhase: number;
  knockTilt: number;
  respawnTimer: number;
  flashTimer: number;
  alive: boolean;
}

interface TracerFX {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SparkFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

const STORAGE_BEST_KEY = 'saltline_aim_range_best_v1';
const BREATH_MAX_SEC = 3.0;
const ROUND_DURATION_SEC = 60;

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function loadBestScores(): Record<RangeModeId, number> {
  try {
    const raw = localStorage.getItem(STORAGE_BEST_KEY);
    if (!raw) return { grid: 0, strafe: 0, sniper: 0, free: 0 };
    const parsed = JSON.parse(raw) as Partial<Record<RangeModeId, number>>;
    return {
      grid: Number(parsed.grid) || 0,
      strafe: Number(parsed.strafe) || 0,
      sniper: Number(parsed.sniper) || 0,
      free: Number(parsed.free) || 0,
    };
  } catch {
    return { grid: 0, strafe: 0, sniper: 0, free: 0 };
  }
}

function saveBestScores(scores: Record<RangeModeId, number>) {
  try {
    localStorage.setItem(STORAGE_BEST_KEY, JSON.stringify(scores));
  } catch {
    // ignore storage quota errors
  }
}

function createDistanceSignTexture(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1b222a';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#d99b38';
  g.fillRect(0, 0, 256, 14);
  g.strokeStyle = 'rgba(235, 228, 210, 0.35)';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 248, 120);
  g.fillStyle = '#f2ead6';
  g.font = '900 58px monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 128, 72);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTargetFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#242a31';
  g.fillRect(0, 0, 256, 384);
  // Subtle brushed steel scratches
  g.strokeStyle = 'rgba(255,255,255,0.06)';
  g.lineWidth = 1;
  for (let i = 0; i < 65; i++) {
    const y = (i * 19) % 384;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(256, y + ((i % 3) - 1) * 4);
    g.stroke();
  }
  // High-visibility tactical concentric scoring rings on chest
  const cx = 128;
  const cy = 166;
  const rings: Array<[number, string, number]> = [
    [96, 'rgba(230, 224, 210, 0.78)', 5],
    [66, 'rgba(230, 224, 210, 0.65)', 4],
    [36, 'rgba(242, 168, 56, 0.90)', 4],
  ];
  for (const [r, col, lw] of rings) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = '#e05336';
  g.beginPath();
  g.arc(cx, cy, 13, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.22)';
  g.lineWidth = 6;
  g.strokeRect(5, 5, 246, 374);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRangeFloorTexture(maxAniso: number): THREE.CanvasTexture {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#53585d';
  g.fillRect(0, 0, N, N);

  // Subtle concrete & compacted range gravel variation
  let s = 99123;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 420; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(20,24,28,0.14)' : 'rgba(182,188,194,0.08)';
    g.beginPath();
    g.ellipse(rnd() * N, rnd() * N, 12 + rnd() * 44, 8 + rnd() * 30, rnd() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }

  // Concrete bay & range firing lane expansion joints
  g.strokeStyle = 'rgba(18, 22, 26, 0.36)';
  g.lineWidth = 2;
  for (let x = 0; x <= N; x += 128) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, N);
    g.stroke();
  }
  for (let y = 0; y <= N; y += 128) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(N, y);
    g.stroke();
  }

  // Firing line yellow hazard strip near player bay (bottom of texture)
  g.fillStyle = 'rgba(218, 166, 56, 0.72)';
  g.fillRect(0, N - 118, N, 10);
  // Subtle white yardage lines across downrange concrete
  g.strokeStyle = 'rgba(220, 224, 228, 0.25)';
  g.lineWidth = 3;
  for (const frac of [0.76, 0.58, 0.38, 0.16]) {
    g.beginPath();
    g.moveTo(40, N * frac);
    g.lineTo(N - 40, N * frac);
    g.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class AimRangeEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: RangeHudSnapshot) => void;
  private isSoftwareGl = false;
  private disposed = false;
  private frameId = 0;
  private lastTickMs = 0;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private viewmodelScene!: THREE.Scene;
  private viewmodelCamera!: THREE.PerspectiveCamera;
  private envTexture: THREE.Texture | null = null;
  private mats: ArenaMaterials | null = null;
  private weaponRig: WeaponRig | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;

  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  private targets: RangeTarget[] = [];
  private targetHitMeshes: THREE.Mesh[] = [];
  private sprayWallMesh: THREE.Mesh | null = null;
  private bulletHoles: THREE.Mesh[] = [];
  private tracers: TracerFX[] = [];
  private sparks: SparkFX[] = [];

  private raycaster = new THREE.Raycaster();
  private _v1 = new THREE.Vector3();
  private _v2 = new THREE.Vector3();
  private _v3 = new THREE.Vector3();

  // Player & weapon state
  private mode: RangeModeId = 'grid';
  private weaponKey: WeaponKey = 'ak47';
  private ammo = 30;
  private reloading = false;
  private reloadTimer = 0;
  private fireCooldown = 0;
  private mouseDown = false;
  private yaw = 0;
  private pitch = 0;
  private posX = 0;
  private keys = new Set<string>();
  private sensitivity = 0.0021;
  private pointerLocked = false;
  private dragLooking = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private touchMoveX = 0;
  private touchFiring = false;
  private touchBreathHeld = false;

  // Recoil & scope breath-hold state
  private recoilPitch = 0;
  private recoilYaw = 0;
  private sprayShots = 0;
  private scopeLevel: 0 | 1 | 2 = 0;
  private breathRemaining = BREATH_MAX_SEC;
  private breathActive = false;
  private breathCooldown = false;
  private swayTime = 0;

  // Round telemetry
  private running = false;
  private finished = false;
  private timeLeft = ROUND_DURATION_SEC;
  private score = 0;
  private bestScores = loadBestScores();
  private hits = 0;
  private shots = 0;
  private kills = 0;
  private headshots = 0;
  private streak = 0;
  private maxStreak = 0;
  private hitMarkerKind: 'none' | 'body' | 'head' = 'none';
  private hitMarkerAlpha = 0;
  private lastCallout = '点击画面锁定视角 · 左键射击 · 右键开镜 · Shift 屏息';
  private lastHudEmit = 0;
  private nextTargetId = 1;

  // Shared FX resources
  private holeGeo!: THREE.CircleGeometry;
  private holeMat!: THREE.MeshBasicMaterial;
  private sparkGeo!: THREE.BoxGeometry;
  private sparkMat!: THREE.MeshBasicMaterial;
  private targetBodyMat!: THREE.MeshStandardMaterial;
  private targetHeadMat!: THREE.MeshStandardMaterial;
  private targetHeadLitMat!: THREE.MeshStandardMaterial;
  private targetPostMat!: THREE.MeshStandardMaterial;

  constructor(container: HTMLElement, onHudUpdate: (snap: RangeHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.init();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }
  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }
  private trackTex<T extends THREE.Texture>(t: T): T {
    this.textures.push(t);
    return t;
  }

  private init() {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      stencil: false,
      powerPreference: 'high-performance',
    });
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(canvas);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.autoClear = false;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x5b6c7a);
    this.scene.fog = new THREE.FogExp2(0x889196, 0.0048);

    this.camera = new THREE.PerspectiveCamera(74, w / Math.max(1, h), 0.1, 320);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(0, 1.68, 0);
    this.scene.add(this.camera);

    this.viewmodelScene = new THREE.Scene();
    this.viewmodelCamera = new THREE.PerspectiveCamera(58, w / Math.max(1, h), 0.03, 10);
    this.viewmodelScene.add(this.viewmodelCamera);

    // Sky-matched PMREM cubemap for photorealistic metal & concrete reflections
    this.envTexture = buildAtmosphericPmremEnv(this.renderer, 'range');
    this.scene.environment = this.envTexture;
    this.viewmodelScene.environment = this.envTexture;

    // Realistic atmospheric sky dome
    const sky = createRealisticAtmosphericSky('range');
    this.trackGeo(sky.geometry);
    this.trackMat(sky.material);
    this.trackTex(sky.noiseTex);
    this.skyMat = sky.material;
    this.scene.add(sky.mesh);

    // Three-point outdoor lighting calibrated to MAP_SKY_PRESETS.range
    const preset = MAP_SKY_PRESETS.range;
    const hemi = new THREE.HemisphereLight(0x9ab4cc, 0x4b463d, 0.72);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffebd0, 2.45);
    sun.position.copy(preset.sunDir).multiplyScalar(95);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 8;
    sun.shadow.camera.far = 190;
    sun.shadow.camera.left = -48;
    sun.shadow.camera.right = 48;
    sun.shadow.camera.top = 48;
    sun.shadow.camera.bottom = -48;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.024;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x7c9eb8, 0.34);
    rim.position.set(-40, 22, 30);
    this.scene.add(rim);

    // Warm overhead pavilion pendant fill light
    const bayLight = new THREE.PointLight(0xffcb82, 18, 22, 1.6);
    bayLight.position.set(0, 3.6, 0.4);
    this.scene.add(bayLight);

    // Viewmodel scene lighting
    this.viewmodelScene.add(new THREE.HemisphereLight(0xa8c2d8, 0x4c443a, 1.05));
    const vmSun = new THREE.DirectionalLight(0xfff0d6, 2.05);
    vmSun.position.set(2.2, 3.6, 2.0);
    this.viewmodelScene.add(vmSun);

    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.mats = createArenaMaterials(maxAniso);
    this.weaponRig = createWeaponRig(this.viewmodelCamera, this.mats);
    this.weaponRig.setHeldItem(this.weaponKey);

    this.buildRangeEnvironment(maxAniso);
    this.spawnTargetsForMode(this.mode);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.lastTickMs = performance.now();
    this.emitHud(true);
    this.frameId = requestAnimationFrame(this.tick);
  }

  private buildRangeEnvironment(maxAniso: number) {
    const floorTex = this.trackTex(createRangeFloorTexture(maxAniso));
    const floorMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          map: floorTex,
          roughness: 0.78,
          metalness: 0.05,
          envMapIntensity: 1.15,
        }),
        'ground_harbor'
      )
    );
    const concreteMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0x73797e,
          roughness: 0.84,
          metalness: 0.06,
        }),
        'concrete_weathered'
      )
    );
    const darkSteelMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0x2c343d,
          roughness: 0.42,
          metalness: 0.65,
          envMapIntensity: 1.35,
        }),
        'corrugated_metal'
      )
    );
    const woodMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0x7c5f42,
          roughness: 0.80,
          metalness: 0.04,
        }),
        'wood_crate'
      )
    );
    const bermMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0x6f6554,
          roughness: 0.94,
          metalness: 0.0,
        }),
        'ground_desert'
      )
    );
    const outerMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0x5f6452,
          roughness: 0.94,
          metalness: 0.0,
        }),
        'ground_desert'
      )
    );

    // Outer valley terrain so world never floats in a void
    const outerGround = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(420, 420)), outerMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(0, -0.06, -42);
    outerGround.receiveShadow = true;
    this.scene.add(outerGround);

    // Main firing range concrete pad (34m wide x 96m deep)
    const rangeFloor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(36, 98)), floorMat);
    rangeFloor.rotation.x = -Math.PI / 2;
    rangeFloor.position.set(0, 0, -42);
    rangeFloor.receiveShadow = true;
    this.scene.add(rangeFloor);

    // Acoustic flanking concrete retaining walls (left & right)
    const sideWallGeo = this.trackGeo(new THREE.BoxGeometry(1.4, 5.2, 92));
    for (const sx of [-18.5, 18.5]) {
      const wall = new THREE.Mesh(sideWallGeo, concreteMat);
      wall.position.set(sx, 2.6, -41);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);

      // Steel baffle ribs along side walls
      for (let z = -6; z >= -80; z -= 12) {
        const rib = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.45, 5.4, 0.55)), darkSteelMat);
        rib.position.set(sx + (sx < 0 ? 0.8 : -0.8), 2.7, z);
        rib.castShadow = true;
        this.scene.add(rib);
      }
    }

    // Sloped earth & timber bullet-trap backstop berm at z = -85m
    const berm = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(44, 11, 10)), bermMat);
    berm.position.set(0, 4.4, -88);
    berm.rotation.x = 0.24;
    berm.receiveShadow = true;
    this.scene.add(berm);

    // Overhead covered shooting pavilion (canopy + beams + lane counter + ammo boxes)
    const canopy = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(20, 0.28, 7.6)), darkSteelMat);
    canopy.position.set(0, 4.15, 0.6);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    this.scene.add(canopy);

    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 4.15, 0.28));
    for (const px of [-9.2, -3.2, 3.2, 9.2]) {
      for (const pz of [-2.8, 3.8]) {
        const p = new THREE.Mesh(postGeo, darkSteelMat);
        p.position.set(px, 2.08, pz);
        p.castShadow = true;
        this.scene.add(p);
      }
    }
    // Shooting counter ledge in front of player (z = -2.2m)
    const counter = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(17.5, 0.14, 0.85)), woodMat);
    counter.position.set(0, 0.96, -2.2);
    counter.castShadow = true;
    counter.receiveShadow = true;
    this.scene.add(counter);

    const counterBase = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(17.4, 0.92, 0.25)), concreteMat);
    counterBase.position.set(0, 0.46, -2.42);
    counterBase.receiveShadow = true;
    this.scene.add(counterBase);

    // Overhead warm pendant fixture strip
    const lampGlow = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffe4aa }));
    for (const lx of [-5.5, 0, 5.5]) {
      const fixture = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.2, 0.12, 0.36)), darkSteelMat);
      fixture.position.set(lx, 3.94, -0.8);
      this.scene.add(fixture);
      const tube = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(2.0, 0.06, 0.22)), lampGlow);
      tube.position.set(lx, 3.86, -0.8);
      this.scene.add(tube);
    }

    // Tactical distance yardage signs along left & right walls (15M, 30M, 50M, 75M)
    for (const dist of [15, 30, 50, 75]) {
      const signTex = this.trackTex(createDistanceSignTexture(`${dist}M`));
      const signMat = this.trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45, metalness: 0.18 }));
      const signGeo = this.trackGeo(new THREE.PlaneGeometry(2.4, 1.2));
      for (const side of [-1, 1]) {
        const sign = new THREE.Mesh(signGeo, signMat);
        sign.position.set(side * 17.4, 2.8, -dist);
        sign.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        this.scene.add(sign);
      }
      // Overhead steel baffle frame at 30m & 55m for architectural depth
      if (dist === 30 || dist === 50) {
        const baffle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(36, 1.35, 0.45)), darkSteelMat);
        baffle.position.set(0, 6.2, -dist);
        baffle.castShadow = true;
        this.scene.add(baffle);
      }
    }

    // Dedicated 18m Ballistic Recoil Spray Wall on right bay (visible in Free Spray mode)
    const wallMat = this.trackMat(
      enhanceRealisticPbr(
        new THREE.MeshStandardMaterial({
          color: 0xc8c2b4,
          roughness: 0.86,
          metalness: 0.02,
        }),
        'plaster_stone'
      )
    );
    const sprayWall = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(4.8, 3.4, 0.25)), wallMat);
    sprayWall.position.set(9.2, 1.7, -18);
    sprayWall.castShadow = true;
    sprayWall.receiveShadow = true;
    sprayWall.name = 'spray_wall';
    this.sprayWallMesh = sprayWall;
    this.scene.add(sprayWall);

    // Distant mountain ridge silhouettes framing the outdoor range horizon
    const hillMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x4b575d, roughness: 0.96 }));
    const hillGeo = this.trackGeo(new THREE.ConeGeometry(42, 26, 7));
    for (const [hx, hz, sx, sy] of [
      [-95, -145, 2.2, 1.1],
      [-28, -168, 2.8, 1.35],
      [48, -158, 2.4, 1.15],
      [112, -138, 2.1, 0.95],
    ]) {
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.position.set(hx, 6, hz);
      hill.scale.set(sx, sy, sx * 0.7);
      this.scene.add(hill);
    }

    // Shared target & impact materials
    const targetFaceTex = this.trackTex(createTargetFaceTexture());
    this.targetBodyMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: targetFaceTex,
        roughness: 0.46,
        metalness: 0.42,
        envMapIntensity: 1.2,
      })
    );
    this.targetHeadMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xd65b36,
        emissive: 0x52160a,
        emissiveIntensity: 0.4,
        roughness: 0.34,
        metalness: 0.48,
      })
    );
    this.targetHeadLitMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe49e,
        emissive: 0xffa62b,
        emissiveIntensity: 1.2,
        roughness: 0.25,
        metalness: 0.3,
      })
    );
    this.targetPostMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x262d35, roughness: 0.45, metalness: 0.72 })
    );

    this.holeGeo = this.trackGeo(new THREE.CircleGeometry(0.048, 10));
    this.holeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x15181c,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    this.sparkGeo = this.trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.055));
    this.sparkMat = this.trackMat(new THREE.MeshBasicMaterial({ color: 0xffd275 }));
  }

  private clearTargets() {
    for (const t of this.targets) {
      this.scene.remove(t.group);
    }
    this.targets = [];
    this.targetHitMeshes = [];
  }

  private createTarget(
    x: number,
    z: number,
    hp: number,
    moveAmp = 0,
    moveSpeed = 0,
    scale = 1
  ): RangeTarget {
    const id = this.nextTargetId++;
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const pivot = new THREE.Group();
    pivot.name = 'tilt_pivot';
    group.add(pivot);

    // Base sled & steel spring post
    const sled = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.9 * scale, 0.14, 0.55)), this.targetPostMat);
    sled.position.y = 0.07;
    sled.castShadow = true;
    group.add(sled);

    const post = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 1.05 * scale, 8)), this.targetPostMat);
    post.position.y = 0.52 * scale;
    post.castShadow = true;
    pivot.add(post);

    // Armored torso plate
    const bodyMesh = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.68 * scale, 0.96 * scale, 0.08)),
      this.targetBodyMat.clone()
    );
    this.trackMat(bodyMesh.material as THREE.Material);
    bodyMesh.position.y = 1.28 * scale;
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMesh.userData = { targetId: id, hitZone: 'body' };
    pivot.add(bodyMesh);

    // Distinct headshot steel disk plate
    const headMesh = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.19 * scale, 0.19 * scale, 0.08, 16)),
      this.targetHeadMat.clone()
    );
    this.trackMat(headMesh.material as THREE.Material);
    headMesh.rotation.x = Math.PI / 2;
    headMesh.position.y = 1.96 * scale;
    headMesh.castShadow = true;
    headMesh.userData = { targetId: id, hitZone: 'head' };
    pivot.add(headMesh);

    this.scene.add(group);
    this.targetHitMeshes.push(bodyMesh, headMesh);

    return {
      id,
      group,
      bodyMesh,
      headMesh,
      hp,
      maxHp: hp,
      baseX: x,
      baseZ: z,
      moveAmp,
      moveSpeed,
      movePhase: Math.random() * Math.PI * 2,
      knockTilt: 0,
      respawnTimer: 0,
      flashTimer: 0,
      alive: true,
    };
  }

  private spawnTargetsForMode(mode: RangeModeId) {
    this.clearTargets();
    if (this.sprayWallMesh) {
      this.sprayWallMesh.visible = mode === 'free';
    }
    if (mode !== 'free') {
      this.clearBulletHoles();
    }

    if (mode === 'grid') {
      const slots: Array<[number, number]> = [
        [-6.4, -18],
        [-2.8, -24],
        [0.4, -16],
        [3.8, -26],
        [6.8, -20],
      ];
      for (const [x, z] of slots) {
        this.targets.push(this.createTarget(x, z, 100, 0, 0, 1.0));
      }
    } else if (mode === 'strafe') {
      const slots: Array<[number, number, number, number]> = [
        [-4.5, -20, 4.2, 1.65],
        [3.5, -28, 5.2, 1.35],
        [-2.0, -36, 5.8, 1.5],
        [4.2, -44, 6.2, 1.2],
      ];
      for (const [x, z, amp, spd] of slots) {
        this.targets.push(this.createTarget(x, z, 100, amp, spd, 1.02));
      }
    } else if (mode === 'sniper') {
      const slots: Array<[number, number, number, number]> = [
        [-7.5, -42, 1.8, 0.55],
        [0.0, -56, 2.4, 0.45],
        [7.2, -48, 2.0, 0.6],
        [-3.5, -70, 2.6, 0.4],
        [4.8, -64, 2.2, 0.5],
      ];
      for (const [x, z, amp, spd] of slots) {
        this.targets.push(this.createTarget(x, z, 100, amp, spd, 1.08));
      }
    } else {
      // Free spray sandbox: staggered 15m/25m/40m/60m targets + 18m ballistic wall
      const slots: Array<[number, number, number, number]> = [
        [-6.5, -16, 0, 0],
        [-1.8, -22, 0, 0],
        [2.6, -30, 2.8, 1.1],
        [-4.5, -42, 3.5, 0.9],
        [1.5, -58, 0, 0],
      ];
      for (const [x, z, amp, spd] of slots) {
        this.targets.push(this.createTarget(x, z, 100, amp, spd, 1.0));
      }
    }
  }

  public setMode(mode: RangeModeId) {
    this.mode = mode;
    if (mode === 'sniper' && this.weaponKey !== 'awp' && this.weaponKey !== 'ssg08') {
      this.setWeapon('awp');
    } else if (mode !== 'sniper' && (this.weaponKey === 'awp' || this.weaponKey === 'ssg08')) {
      this.setWeapon('ak47');
    }
    this.resetRound(false);
    this.spawnTargetsForMode(mode);
    this.emitHud(true);
  }

  public setWeapon(key: WeaponKey) {
    if (!WEAPONS[key]) return;
    this.weaponKey = key;
    this.ammo = WEAPONS[key].magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0.14;
    this.scopeLevel = 0;
    this.breathActive = false;
    this.sprayShots = 0;
    this.weaponRig?.setHeldItem(key);
    this.emitHud(true);
  }

  public setSensitivity(sens: number) {
    this.sensitivity = THREE.MathUtils.clamp(sens, 0.0007, 0.006);
    this.emitHud(true);
  }

  public startRound() {
    this.resetRound(true);
    this.requestPointerLock();
    this.emitHud(true);
  }

  public resetRound(autoStart = false) {
    this.running = autoStart || this.mode === 'free';
    this.finished = false;
    this.timeLeft = this.mode === 'free' ? 0 : ROUND_DURATION_SEC;
    this.score = 0;
    this.hits = 0;
    this.shots = 0;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
    this.maxStreak = 0;
    this.ammo = WEAPONS[this.weaponKey].magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.breathRemaining = BREATH_MAX_SEC;
    this.breathActive = false;
    this.breathCooldown = false;
    this.lastCallout =
      this.mode === 'sniper'
        ? '右键开镜 · 按住 Shift 最多 3 秒屏息稳准狙击'
        : this.mode === 'free'
          ? '自由练枪模式 · 右侧 18M 弹道墙可检验压枪（按 C 清空弹孔）'
          : '点击画面开火 · 60 秒挑战最高连击与爆头率';
    for (const t of this.targets) {
      t.alive = true;
      t.hp = t.maxHp;
      t.knockTilt = 0;
      t.respawnTimer = 0;
    }
    this.emitHud(true);
  }

  public clearBulletHoles() {
    for (const h of this.bulletHoles) {
      this.scene.remove(h);
    }
    this.bulletHoles = [];
  }

  public requestPointerLock() {
    const canvas = this.renderer?.domElement;
    if (!canvas) return;
    audioEngine.unlock();
    try {
      const p = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // fallback drag-look remains active
    }
  }

  public setTouchMoveX(x: number) {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
  }

  public addTouchLook(dx: number, dy: number) {
    if (this.finished) return;
    audioEngine.unlock();
    const zoomScale = this.scopeLevel === 2 ? 0.34 : this.scopeLevel === 1 ? 0.58 : 1.0;
    const scale = this.sensitivity * 1.45 * zoomScale;
    this.yaw = THREE.MathUtils.clamp(this.yaw - dx * scale, -1.05, 1.05);
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * scale, -0.78, 0.78);
  }

  public setTouchFire(down: boolean) {
    audioEngine.unlock();
    this.touchFiring = down;
    if (down) {
      this.fireShot();
    }
  }

  public toggleTouchScope() {
    audioEngine.unlock();
    const w = WEAPONS[this.weaponKey];
    if (w.canScope) {
      this.scopeLevel = this.scopeLevel === 0 ? 1 : this.scopeLevel === 1 ? 2 : 0;
    } else {
      this.scopeLevel = this.scopeLevel === 0 ? 1 : 0;
    }
    if (this.scopeLevel === 0) {
      this.breathActive = false;
      this.touchBreathHeld = false;
    }
    audioEngine.playScopeZoom(this.scopeLevel);
    this.emitHud(true);
  }

  public setTouchBreathHold(down: boolean) {
    audioEngine.unlock();
    this.touchBreathHeld = down;
  }

  public triggerTouchReload() {
    audioEngine.unlock();
    this.startReload();
  }

  public resetTouchInputs() {
    this.touchMoveX = 0;
    this.touchFiring = false;
    this.touchBreathHeld = false;
  }

  private startReload() {
    const w = WEAPONS[this.weaponKey];
    if (this.reloading || this.ammo >= w.magSize) return;
    this.reloading = true;
    this.reloadTimer = w.reloadMs / 1000;
    this.scopeLevel = 0;
    this.breathActive = false;
    audioEngine.playReload();
    this.emitHud(true);
  }

  private fireShot() {
    if (this.reloading || this.fireCooldown > 0) return;
    const w = WEAPONS[this.weaponKey];
    if (this.ammo <= 0) {
      this.startReload();
      return;
    }

    // Auto-start timer on first shot in timed modes
    if (!this.running && !this.finished && this.mode !== 'free') {
      this.running = true;
    }
    if (this.finished) return;

    this.ammo -= 1;
    this.shots += 1;
    this.fireCooldown = w.fireRateMs / 1000;
    this.sprayShots = Math.min(18, this.sprayShots + 1);

    audioEngine.playShot(this.weaponKey, 0.55, 0);
    this.weaponRig?.triggerMuzzleFlash(Boolean(w.silenced));

    // Spread & CS-style spray pattern + breath-hold stabilization
    let spread = this.scopeLevel > 0 ? (w.scopedSpread ?? w.baseSpread * 0.2) : w.baseSpread;
    if (this.breathActive && this.scopeLevel > 0) {
      spread *= 0.16;
    }
    spread += Math.min(0.028, (this.sprayShots - 1) * 0.0024) * (this.scopeLevel > 0 ? 0.35 : 1);

    const patIdx = Math.min(Math.max(0, Math.floor(this.sprayShots) - 1), (w.sprayPattern?.length ?? 1) - 1);
    const pat = w.sprayPattern?.[patIdx];
    const patY = pat ? pat[0] * (this.scopeLevel > 0 ? 0.25 : 1) : 0;
    const patX = pat ? pat[1] * (this.scopeLevel > 0 ? 0.25 : 1) : 0;

    const sx = patX + (Math.random() - 0.5) * spread * 2;
    const sy = patY + (Math.random() - 0.5) * spread * 2;
    this.raycaster.setFromCamera(new THREE.Vector2(sx, sy), this.camera);

    const checkList: THREE.Object3D[] = [...this.targetHitMeshes];
    if (this.sprayWallMesh && this.sprayWallMesh.visible) {
      checkList.push(this.sprayWallMesh);
    }

    const hitList = this.raycaster.intersectObjects(checkList, false);
    const origin = this._v1.copy(this.camera.position);
    const dir = this._v2.copy(this.raycaster.ray.direction);
    let endPt = this._v3.copy(origin).addScaledVector(dir, 88);

    let hitRegistered = false;
    for (const hit of hitList) {
      const obj = hit.object;
      if (obj === this.sprayWallMesh) {
        endPt.copy(hit.point);
        this.spawnBulletHole(hit.point, hit.face?.normal);
        this.spawnSparks(hit.point, 5);
        audioEngine.playSurfaceImpact('stone', 0.18);
        hitRegistered = true;
        break;
      }

      const tid = Number(obj.userData?.targetId);
      const zone = obj.userData?.hitZone as 'body' | 'head' | undefined;
      const target = this.targets.find((t) => t.id === tid);
      if (!target || !target.alive) continue;

      endPt.copy(hit.point);
      const isHead = zone === 'head';
      const dmg = isHead ? w.headshotDamage : w.damage;
      target.hp -= dmg;
      target.flashTimer = 0.12;
      this.hits += 1;
      this.streak += 1;
      if (this.streak > this.maxStreak) this.maxStreak = this.streak;

      const killed = target.hp <= 0;
      audioEngine.playHit(isHead, 0, killed);
      this.spawnSparks(hit.point, isHead ? 10 : 6);
      this.hitMarkerKind = isHead ? 'head' : 'body';
      this.hitMarkerAlpha = 1;

      if (killed) {
        target.alive = false;
        target.knockTilt = 0.01;
        target.respawnTimer = this.mode === 'grid' ? 0.28 : 0.72;
        this.kills += 1;
        if (isHead) this.headshots += 1;
        const distBonus = Math.round(Math.abs(target.baseZ) * 1.6);
        const streakBonus = Math.min(80, this.streak * 6);
        const pts = (isHead ? 150 : 100) + distBonus + streakBonus;
        this.score += pts;
        if (this.score > this.bestScores[this.mode]) {
          this.bestScores[this.mode] = this.score;
          saveBestScores(this.bestScores);
        }
        audioEngine.playKillConfirm(isHead);
        this.lastCallout = isHead
          ? `爆头击破 · ${Math.round(Math.abs(target.baseZ))}M · +${pts}`
          : `命中击破 · ${Math.round(Math.abs(target.baseZ))}M · +${pts}`;
      }
      hitRegistered = true;
      break;
    }

    if (!hitRegistered) {
      this.streak = 0;
    }

    // Spawn bright ballistic tracer from right-hand muzzle toward impact point
    const muzzleStart = origin
      .clone()
      .addScaledVector(dir, 0.75)
      .add(new THREE.Vector3(0.12, -0.09, 0).applyQuaternion(this.camera.quaternion));
    this.spawnTracer(muzzleStart, endPt.clone());

    // Apply physical weapon recoil kick
    const kickScale = this.breathActive && this.scopeLevel > 0 ? 0.55 : 1.0;
    this.recoilPitch += w.recoilPitch * kickScale;
    this.recoilYaw += (Math.random() - 0.5) * w.recoilYaw * 2 * kickScale;
    this.pitch = THREE.MathUtils.clamp(this.pitch + w.recoilPitch * 0.42 * kickScale, -1.25, 1.25);

    if (this.ammo === 0) {
      this.startReload();
    }
    this.emitHud(true);
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3) {
    const dist = start.distanceTo(end);
    if (dist < 0.5) return;
    const geo = new THREE.CylinderGeometry(0.012, 0.012, dist, 5);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.tracers.push({ mesh, mat, life: 0.08, maxLife: 0.08 });
  }

  private spawnSparks(pos: THREE.Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.position.copy(pos);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 7.5,
          1.4 + Math.random() * 4.5,
          2.0 + Math.random() * 5.2
        ),
        life: 0.22 + Math.random() * 0.16,
      });
    }
  }

  private spawnBulletHole(pos: THREE.Vector3, normal?: THREE.Vector3) {
    const hole = new THREE.Mesh(this.holeGeo, this.holeMat);
    hole.position.copy(pos);
    if (normal) {
      hole.position.addScaledVector(normal, 0.012);
    } else {
      hole.position.z += 0.014;
    }
    this.scene.add(hole);
    this.bulletHoles.push(hole);
    if (this.bulletHoles.length > 70) {
      const old = this.bulletHoles.shift();
      if (old) this.scene.remove(old);
    }
  }

  private respawnTargetRandomly(t: RangeTarget) {
    if (this.mode === 'grid') {
      const occupied = this.targets.filter((o) => o !== t && o.alive);
      let nx = (Math.random() - 0.5) * 16;
      let nz = -(14 + Math.random() * 18);
      for (let tries = 0; tries < 10; tries++) {
        const cx = (Math.random() - 0.5) * 16;
        const cz = -(14 + Math.random() * 18);
        if (occupied.every((o) => Math.hypot(o.baseX - cx, o.baseZ - cz) > 2.8)) {
          nx = cx;
          nz = cz;
          break;
        }
      }
      t.baseX = nx;
      t.baseZ = nz;
      t.group.position.set(nx, 0, nz);
    } else if (this.mode === 'sniper') {
      t.baseX = (Math.random() - 0.5) * 17;
      t.baseZ = -(38 + Math.random() * 34);
      t.group.position.set(t.baseX, 0, t.baseZ);
    }
    t.alive = true;
    t.hp = t.maxHp;
    t.knockTilt = 0;
  }

  private update(dt: number, elapsedSec: number) {
    if (this.skyMat?.uniforms?.uTime) {
      this.skyMat.uniforms.uTime.value = elapsedSec;
    }

    // Timer update
    if (this.running && !this.finished && this.mode !== 'free') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.finished = true;
        this.running = false;
        this.scopeLevel = 0;
        this.breathActive = false;
        if (document.pointerLockElement === this.renderer.domElement) {
          document.exitPointerLock?.();
        }
        this.emitHud(true);
      }
    }

    // Subtle lateral lane strafing (A/D + touch joystick) inside the firing bay
    const moveDir = THREE.MathUtils.clamp(
      (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0) + this.touchMoveX,
      -1,
      1,
    );
    if (moveDir !== 0) {
      this.posX = THREE.MathUtils.clamp(this.posX + moveDir * dt * 4.4, -6.2, 6.2);
    }
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.posX, 14, dt);

    // Reload & firing cooldown
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammo = WEAPONS[this.weaponKey].magSize;
        this.emitHud(true);
      }
    }
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }
    if (
      WEAPONS[this.weaponKey].auto &&
      ((this.mouseDown && (this.pointerLocked || this.dragLooking)) || this.touchFiring)
    ) {
      this.fireShot();
    }

    // Recoil recovery
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 12, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 12, dt);
    if (!this.mouseDown && !this.touchFiring && this.sprayShots > 0) {
      this.sprayShots = Math.max(0, this.sprayShots - dt * 14);
    }

    // Shift / Touch 3-second breath-hold stabilization while scoped
    const shiftHeld =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBreathHeld;
    const wasBreath = this.breathActive;
    if (this.scopeLevel > 0 && shiftHeld && !this.breathCooldown && this.breathRemaining > 0.02) {
      this.breathActive = true;
      this.breathRemaining = Math.max(0, this.breathRemaining - dt);
      if (this.breathRemaining <= 0) {
        this.breathActive = false;
        this.breathCooldown = true;
      }
    } else {
      this.breathActive = false;
      this.breathRemaining = Math.min(BREATH_MAX_SEC, this.breathRemaining + dt * 0.9);
      if (this.breathCooldown && this.breathRemaining >= BREATH_MAX_SEC * 0.4) {
        this.breathCooldown = false;
      }
    }
    if (this.breathActive !== wasBreath) {
      audioEngine.playBreathHold(this.breathActive);
    }

    // Scope FOV & subtle breathing sway
    this.swayTime += dt;
    const targetFov =
      this.scopeLevel === 2 ? 16 : this.scopeLevel === 1 ? (WEAPONS[this.weaponKey].canScope ? 32 : 52) : 74;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 18, dt);
      this.camera.updateProjectionMatrix();
    }

    const swayAmp =
      this.scopeLevel > 0 ? (this.breathActive ? 0.00028 : 0.0038) : 0.0004;
    const swayY = Math.sin(this.swayTime * 1.85) * swayAmp;
    const swayX = Math.cos(this.swayTime * 1.2) * swayAmp * 0.65;

    this.camera.rotation.y = this.yaw + this.recoilYaw + swayX;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.pitch + this.recoilPitch + swayY, -1.25, 1.25);

    // Hide viewmodel during sniper full-scope overlay
    if (this.weaponRig) {
      const sniperOverlay = Boolean(WEAPONS[this.weaponKey].canScope) && this.scopeLevel > 0;
      this.weaponRig.pivot.visible = !sniperOverlay;
      this.weaponRig.pivot.position.set(
        this.scopeLevel > 0 ? 0.03 : 0.0,
        this.reloading ? -0.14 : -this.recoilPitch * 0.28,
        this.recoilPitch * 0.45
      );
      this.weaponRig.updateMuzzleFlash(dt);
    }

    // Update targets (movement, hit-flash, knockback spring tilt & respawn)
    for (const t of this.targets) {
      const pivot = t.group.getObjectByName('tilt_pivot');
      if (t.alive) {
        if (t.moveAmp > 0) {
          t.movePhase += dt * t.moveSpeed;
          t.group.position.x = THREE.MathUtils.clamp(
            t.baseX + Math.sin(t.movePhase) * t.moveAmp,
            -14.5,
            14.5
          );
        }
        if (t.flashTimer > 0) {
          t.flashTimer = Math.max(0, t.flashTimer - dt);
          (t.headMesh.material as THREE.MeshStandardMaterial).emissiveIntensity =
            t.flashTimer > 0 ? 2.2 : 0.4;
        }
        if (pivot) {
          pivot.rotation.x = THREE.MathUtils.damp(pivot.rotation.x, 0, 14, dt);
        }
      } else {
        t.knockTilt = THREE.MathUtils.damp(t.knockTilt, -Math.PI * 0.48, 16, dt);
        if (pivot) pivot.rotation.x = t.knockTilt;
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          this.respawnTargetRandomly(t);
        }
      }
    }

    // Update tracers & sparks
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        tr.mesh.geometry.dispose();
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        tr.mat.opacity = (tr.life / tr.maxLife) * 0.78;
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life -= dt;
      if (sp.life <= 0) {
        this.scene.remove(sp.mesh);
        this.sparks.splice(i, 1);
      } else {
        sp.vel.y -= 16 * dt;
        sp.mesh.position.addScaledVector(sp.vel, dt);
      }
    }

    if (this.hitMarkerAlpha > 0) {
      this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - dt * 5.2);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed || !this.renderer) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    this.update(dt, now * 0.001);

    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.weaponRig && this.weaponRig.pivot.visible) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
    }

    if (now - this.lastHudEmit >= 65) {
      this.emitHud(false);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitHud(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastHudEmit < 55) return;
    this.lastHudEmit = now;
    const w = WEAPONS[this.weaponKey];
    this.onHudUpdate({
      mode: this.mode,
      weaponKey: this.weaponKey,
      weaponName: w.name,
      ammo: this.ammo,
      magSize: w.magSize,
      reloading: this.reloading,
      running: this.running,
      finished: this.finished,
      pointerLocked: this.pointerLocked,
      timeLeft: this.timeLeft,
      score: this.score,
      bestScore: this.bestScores[this.mode],
      hits: this.hits,
      shots: this.shots,
      kills: this.kills,
      headshots: this.headshots,
      streak: this.streak,
      maxStreak: this.maxStreak,
      scopeLevel: this.scopeLevel,
      breathActive: this.breathActive,
      breathRatio: this.breathRemaining / BREATH_MAX_SEC,
      breathCooldown: this.breathCooldown,
      hitMarkerKind: this.hitMarkerKind,
      hitMarkerAlpha: this.hitMarkerAlpha,
      lastCallout: this.lastCallout,
      sensitivity: this.sensitivity,
    });
  }

  private onResize = () => {
    if (!this.renderer || !this.container) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.viewmodelCamera.aspect = w / Math.max(1, h);
    this.viewmodelCamera.updateProjectionMatrix();
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer?.domElement;
    if (!this.pointerLocked) {
      this.mouseDown = false;
    }
    this.emitHud(true);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.pointerLocked) {
      const zoomScale = this.scopeLevel === 2 ? 0.34 : this.scopeLevel === 1 ? 0.56 : 1.0;
      this.yaw = THREE.MathUtils.clamp(this.yaw - e.movementX * this.sensitivity * zoomScale, -1.05, 1.05);
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * this.sensitivity * zoomScale, -0.78, 0.78);
    } else if (this.dragLooking) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      const zoomScale = this.scopeLevel === 2 ? 0.42 : this.scopeLevel === 1 ? 0.65 : 1.0;
      this.yaw = THREE.MathUtils.clamp(this.yaw - dx * this.sensitivity * 1.2 * zoomScale, -1.05, 1.05);
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * this.sensitivity * 1.2 * zoomScale, -0.78, 0.78);
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (e.target !== this.renderer?.domElement) return;
    audioEngine.unlock();
    if (e.button === 0) {
      if (!this.pointerLocked) {
        this.requestPointerLock();
        this.dragLooking = true;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
      }
      this.mouseDown = true;
      this.fireShot();
    } else if (e.button === 2) {
      e.preventDefault();
      const w = WEAPONS[this.weaponKey];
      if (w.canScope) {
        this.scopeLevel = this.scopeLevel === 0 ? 1 : this.scopeLevel === 1 ? 2 : 0;
      } else {
        this.scopeLevel = this.scopeLevel === 0 ? 1 : 0;
      }
      if (this.scopeLevel === 0) this.breathActive = false;
      audioEngine.playScopeZoom(this.scopeLevel);
      this.emitHud(true);
    }
  };

  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseDown = false;
      this.dragLooking = false;
    }
  };

  private onContextMenu = (e: MouseEvent) => {
    if (e.target === this.renderer?.domElement) {
      e.preventDefault();
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (e.code === 'KeyR') {
      this.startReload();
    } else if (e.code === 'KeyC' && this.mode === 'free') {
      this.clearBulletHoles();
      this.lastCallout = '已清空弹道墙弹孔';
      this.emitHud(true);
    } else if (e.code.startsWith('Digit')) {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      if (idx >= 0 && idx < RANGE_WEAPONS.length) {
        this.setWeapon(RANGE_WEAPONS[idx]);
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);

    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }

    for (const tr of this.tracers) {
      tr.mesh.geometry.dispose();
      tr.mat.dispose();
    }
    this.tracers = [];
    this.weaponRig?.dispose();
    this.mats?.dispose();
    this.envTexture?.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
    this.renderer?.dispose();
  }
}
