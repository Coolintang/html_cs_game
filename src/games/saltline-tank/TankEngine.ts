import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { TankAudioEngine } from './tankAudio';
import {
  buildTankBattlefield,
  MAP_HALF_SIZE,
  terrainHeightAt,
  terrainNormalAt,
  type MapBoxCollider,
  type MinimapRect,
  type TankBattlefieldHandle,
} from './tankMap';
import { buildRealisticTank, type TankVariant, type TankVisualRig } from './tankModel';
import { createTankTextureBundle, type TankTextureBundle } from './tankTextures';

export type TankCameraMode = 'third' | 'first';
export type ShellAmmoType = 'APFSDS' | 'HE';
export type MatchStatus = 'playing' | 'victory' | 'defeat';

export interface MinimapTankMarker {
  id: string;
  x: number;
  z: number;
  yaw: number;
  isBoss: boolean;
  hpRatio: number;
}

export interface CombatCallout {
  id: number;
  text: string;
  tone: 'hit' | 'crit' | 'ricochet' | 'kill' | 'warn' | 'info';
}

export interface TankHudSnapshot {
  status: MatchStatus;
  hp: number;
  maxHp: number;
  speedKmh: number;
  hullYawDeg: number;
  turretRelDeg: number;
  gunPitchDeg: number;
  cameraMode: TankCameraMode;
  firstPersonZoom: 2 | 4;
  ammoType: ShellAmmoType;
  chamberReady: boolean;
  reloading: boolean;
  reloadProgress: number; // 0..1
  smokeCooldownSec: number;
  smokeActive: boolean;
  rangeMeters: number | null;
  aimingAtEnemy: boolean;
  aimArmorZone: 'front' | 'side' | 'rear' | null;
  wave: number;
  totalWaves: number;
  enemiesRemaining: number;
  kills: number;
  ricochets: number;
  score: number;
  muted: boolean;
  playerX: number;
  playerZ: number;
  turretWorldYaw: number;
  enemies: MinimapTankMarker[];
  minimapRects: MinimapRect[];
  callouts: CombatCallout[];
}

interface TankActor {
  id: string;
  isPlayer: boolean;
  variant: TankVariant;
  rig: TankVisualRig;
  x: number;
  y: number;
  z: number;
  hullYaw: number;
  turretRelYaw: number;
  gunPitch: number;
  speed: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  recoil: number;
  hullKickPitch: number;
  muzzleFlashTimer: number;
  smoothedNormal: THREE.Vector3;
  // AI fields
  lane: 'west' | 'center' | 'east';
  waypointIdx: number;
  aiFireCooldown: number;
  aiStrafeSeed: number;
  wreckSmokeTimer: number;
}

interface ShellProjectile {
  mesh: THREE.Mesh;
  ownerId: string;
  fromPlayer: boolean;
  ammo: ShellAmmoType;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface FxParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  gravity: number;
}

// Pre-allocated math helpers for zero GC in render loop
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _qAlign = new THREE.Quaternion();
const _qYaw = new THREE.Quaternion();
const _qTilt = new THREE.Quaternion();
const _qRecoil = new THREE.Quaternion();
const _xAxis = new THREE.Vector3(1, 0, 0);

const TANK_RADIUS = 2.65;
const TOTAL_WAVES = 3;

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class SaltlineTankEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: TankHudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private envTex: THREE.Texture | null = null;
  private textures: TankTextureBundle;
  private battlefield: TankBattlefieldHandle;
  private audio = new TankAudioEngine();

  private player!: TankActor;
  private enemies: TankActor[] = [];
  private shells: ShellProjectile[] = [];
  private particles: FxParticle[] = [];

  // Shared projectile & FX geometries/materials
  private shellGeo: THREE.BufferGeometry;
  private shellMatAp: THREE.MeshBasicMaterial;
  private shellMatHe: THREE.MeshBasicMaterial;
  private shellMatEnemy: THREE.MeshBasicMaterial;
  private sparkGeo: THREE.BufferGeometry;
  private smokeGeo: THREE.BufferGeometry;
  private sparkMat: THREE.MeshBasicMaterial;
  private fireMat: THREE.MeshBasicMaterial;
  private darkSmokeMat: THREE.MeshStandardMaterial;
  private tacticSmokeMat: THREE.MeshStandardMaterial;

  // Input & control state
  private keys = new Set<string>();
  private virtualInputs = {
    forward: 0,
    turn: 0,
    turret: 0,
    pitch: 0,
  };
  private isPointerDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // Camera state
  private cameraMode: TankCameraMode = 'third';
  private firstPersonZoom: 2 | 4 = 2;
  private thirdPersonDist = 12.6;
  private camPos = new THREE.Vector3(0, 8, 122);
  private camLook = new THREE.Vector3(0, 2, 100);
  private screenShake = 0;

  // Combat & match state
  private status: MatchStatus = 'playing';
  private ammoType: ShellAmmoType = 'APFSDS';
  private chamberReady = true;
  private reloading = false;
  private reloadElapsed = 0;
  private reloadDuration = 3.2;
  private autoReloadDelay = 0;
  private smokeCooldownSec = 0;
  private smokeActiveSec = 0;
  private wave = 1;
  private nextWaveTimer = 0;
  private kills = 0;
  private ricochets = 0;
  private score = 0;
  private muted = false;
  private calloutSeq = 1;
  private callouts: Array<CombatCallout & { expiresAt: number }> = [];
  private elapsedSec = 0;
  private hudEmitAccum = 0;

  // Loop & lifecycle
  private frameId = 0;
  private lastTimeMs = 0;
  private disposed = false;

  // Event handler refs
  private onResizeBound: () => void;
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: () => void;
  private onWheelBound: (e: WheelEvent) => void;
  private onContextMenuBound: (e: MouseEvent) => void;

  constructor(container: HTMLElement, onHudUpdate: (snap: TankHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9db7c8);
    this.scene.fog = new THREE.FogExp2(0x9fb5c2, 0.0036);

    // Mandatory studio environment reflection map (RoomEnvironment) for realistic steel/optics
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.25, 620);

    // Warm golden-afternoon key sun + cool sky/earth HemisphereLight fill
    const hemi = new THREE.HemisphereLight(0xbcd8ee, 0x5c5340, 0.72);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe6bd, 2.15);
    this.sunLight.position.set(85, 110, 62);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 290;
    const d = 72;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural sunlit atmospheric sky dome
    this.addSkyDome();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createTankTextureBundle(maxAniso);
    this.battlefield = buildTankBattlefield(this.textures, !this.isSoftwareGl);
    this.scene.add(this.battlefield.root);

    // Shared projectile & FX pools
    this.shellGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.85, 6);
    this.shellGeo.rotateX(Math.PI / 2);
    this.shellMatAp = new THREE.MeshBasicMaterial({ color: 0xffe494 });
    this.shellMatHe = new THREE.MeshBasicMaterial({ color: 0xff8b42 });
    this.shellMatEnemy = new THREE.MeshBasicMaterial({ color: 0xff5436 });
    this.sparkGeo = new THREE.BoxGeometry(0.18, 0.18, 0.65);
    this.smokeGeo = new THREE.DodecahedronGeometry(0.95, 1);
    this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    this.fireMat = new THREE.MeshBasicMaterial({ color: 0xff7626, transparent: true, opacity: 0.9 });
    this.darkSmokeMat = new THREE.MeshStandardMaterial({
      color: 0x2c2b29,
      roughness: 0.96,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    });
    this.tacticSmokeMat = new THREE.MeshStandardMaterial({
      color: 0xd9dfd8,
      roughness: 0.98,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });

    // Spawn player & wave 1
    this.initPlayerTank();
    this.spawnWave(1);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.onResizeBound = this.handleResize.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onPointerDownBound = this.handlePointerDown.bind(this);
    this.onPointerMoveBound = this.handlePointerMove.bind(this);
    this.onPointerUpBound = this.handlePointerUp.bind(this);
    this.onWheelBound = this.handleWheel.bind(this);
    this.onContextMenuBound = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenuBound);

    this.pushCallout('第 1 波装甲突击开始 · WASD驾驶 · QE转炮塔 · R装弹 · V切视角', 'info');
    this.emitHud();

    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private addSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(520, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x4b77a6) },
        uMid: { value: new THREE.Color(0x8db2ca) },
        uHorizon: { value: new THREE.Color(0xd2d6cb) },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        varying vec3 vWorldPos;
        void main() {
          float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
          col = mix(col, uTop, smoothstep(0.24, 0.85, h));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(skyGeo, skyMat));
  }

  private initPlayerTank(): void {
    const startX = 0;
    const startZ = 108;
    const startY = terrainHeightAt(startX, startZ);
    const rig = buildRealisticTank('player', this.textures, !this.isSoftwareGl);
    this.scene.add(rig.root);

    this.player = {
      id: 'player',
      isPlayer: true,
      variant: 'player',
      rig,
      x: startX,
      y: startY,
      z: startZ,
      hullYaw: 0, // Facing North (-Z)
      turretRelYaw: 0,
      gunPitch: 0,
      speed: 0,
      hp: 1500,
      maxHp: 1500,
      alive: true,
      recoil: 0,
      hullKickPitch: 0,
      muzzleFlashTimer: 0,
      smoothedNormal: new THREE.Vector3(0, 1, 0),
      lane: 'center',
      waypointIdx: 0,
      aiFireCooldown: 0,
      aiStrafeSeed: 0,
      wreckSmokeTimer: 0,
    };
    this.syncTankTransform(this.player, 1);
    this.camPos.set(startX, startY + 6.5, startZ + this.thirdPersonDist);
    this.camLook.set(startX, startY + 2.2, startZ - 14);
  }

  private spawnWave(waveNum: number): void {
    this.wave = waveNum;
    const lanes: Array<'west' | 'center' | 'east'> = ['west', 'center', 'east'];
    const specs: Array<{ x: number; z: number; variant: TankVariant; lane: 'west' | 'center' | 'east' }> =
      waveNum === 1
        ? [
            { x: -74, z: -96, variant: 'enemy_medium', lane: 'west' },
            { x: -6, z: -104, variant: 'enemy_heavy', lane: 'center' },
            { x: 96, z: -92, variant: 'enemy_medium', lane: 'east' },
          ]
        : waveNum === 2
          ? [
              { x: -76, z: -102, variant: 'enemy_heavy', lane: 'west' },
              { x: -42, z: -108, variant: 'enemy_medium', lane: 'west' },
              { x: 0, z: -106, variant: 'enemy_heavy', lane: 'center' },
              { x: 56, z: -104, variant: 'enemy_medium', lane: 'east' },
              { x: 100, z: -96, variant: 'enemy_heavy', lane: 'east' },
            ]
          : [
              { x: -78, z: -104, variant: 'enemy_heavy', lane: 'west' },
              { x: -68, z: -88, variant: 'enemy_medium', lane: 'west' },
              { x: 0, z: -108, variant: 'enemy_boss', lane: 'center' },
              { x: 24, z: -102, variant: 'enemy_heavy', lane: 'center' },
              { x: 96, z: -102, variant: 'enemy_heavy', lane: 'east' },
              { x: 86, z: -86, variant: 'enemy_medium', lane: 'east' },
            ];

    specs.forEach((sp, idx) => {
      const rig = buildRealisticTank(sp.variant, this.textures, !this.isSoftwareGl);
      this.scene.add(rig.root);
      const maxHp =
        sp.variant === 'enemy_boss' ? 1450 : sp.variant === 'enemy_heavy' ? 880 : 620;
      const actor: TankActor = {
        id: `enemy_w${waveNum}_${idx}`,
        isPlayer: false,
        variant: sp.variant,
        rig,
        x: sp.x,
        y: terrainHeightAt(sp.x, sp.z),
        z: sp.z,
        hullYaw: Math.PI, // Facing South (+Z) toward player base
        turretRelYaw: 0,
        gunPitch: 0,
        speed: 0,
        hp: maxHp,
        maxHp,
        alive: true,
        recoil: 0,
        hullKickPitch: 0,
        muzzleFlashTimer: 0,
        smoothedNormal: new THREE.Vector3(0, 1, 0),
        lane: sp.lane ?? lanes[idx % 3],
        waypointIdx: 0,
        aiFireCooldown: 2.8 + idx * 0.9,
        aiStrafeSeed: idx * 1.9 + waveNum,
        wreckSmokeTimer: 0,
      };
      this.syncTankTransform(actor, 1);
      this.enemies.push(actor);
    });
  }

  // ============================================================================
  // PUBLIC CONTROLS FOR REACT HUD & TOUCH OVERLAYS
  // ============================================================================
  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    this.pushCallout(
      this.cameraMode === 'first' ? '切换至第一视角炮手瞄准镜（滚轮/Z调倍率）' : '切换至第三视角车长跟拍',
      'info',
    );
    this.emitHud();
  }

  public toggleFirstPersonZoom(): void {
    if (this.cameraMode !== 'first') {
      this.cameraMode = 'first';
    } else {
      this.firstPersonZoom = this.firstPersonZoom === 2 ? 4 : 2;
    }
    this.emitHud();
  }

  public selectAmmo(type: ShellAmmoType): void {
    if (this.ammoType === type && this.chamberReady) return;
    this.ammoType = type;
    this.triggerReload(true);
    this.pushCallout(
      type === 'APFSDS' ? '装填 APFSDS 穿甲弹（高初速·高穿深）' : '装填 HE 高爆榴弹（大溅射·侧翼重伤）',
      'info',
    );
  }

  public triggerReload(force = false): void {
    if (this.status !== 'playing' || !this.player.alive) return;
    if (this.reloading && !force) return;
    this.chamberReady = false;
    this.reloading = true;
    this.reloadElapsed = 0;
    this.autoReloadDelay = 0;
    this.reloadDuration = this.ammoType === 'APFSDS' ? 3.1 : 3.6;
    this.audio.unlockAndStartLoops();
    this.audio.playReloadClank();
    this.emitHud();
  }

  public triggerFire(): void {
    this.audio.unlockAndStartLoops();
    if (this.status !== 'playing' || !this.player.alive) return;
    if (!this.chamberReady || this.reloading) {
      if (!this.reloading) this.triggerReload();
      return;
    }
    this.fireTankCannon(this.player, this.ammoType);
    this.chamberReady = false;
    this.autoReloadDelay = 0.42; // Short breech recoil pause before auto-reload (or immediate R)
    this.screenShake = Math.max(this.screenShake, this.cameraMode === 'first' ? 0.24 : 0.42);
    this.emitHud();
  }

  public triggerSmokeScreen(): void {
    this.audio.unlockAndStartLoops();
    if (this.status !== 'playing' || !this.player.alive) return;
    if (this.smokeCooldownSec > 0) return;
    this.smokeCooldownSec = 18;
    this.smokeActiveSec = 9;
    this.audio.playSmokePop();
    this.pushCallout('释放战术烟幕弹 · 敌方瞄准锁定中断', 'info');

    // Eject 14 thick drifting tactical smoke clouds around tank
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const dist = 2.5 + Math.random() * 5.2;
      const px = this.player.x + Math.cos(ang) * dist;
      const pz = this.player.z + Math.sin(ang) * dist;
      this.spawnParticle(
        px,
        this.player.y + 1.6,
        pz,
        Math.cos(ang) * 1.4,
        0.55 + Math.random() * 0.4,
        Math.sin(ang) * 1.4,
        7.5 + Math.random() * 2.5,
        1.6,
        5.8,
        0,
        this.tacticSmokeMat,
        this.smokeGeo,
      );
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.emitHud();
  }

  public setVirtualInput(field: 'forward' | 'turn' | 'turret' | 'pitch', value: number): void {
    this.audio.unlockAndStartLoops();
    this.virtualInputs[field] = value;
  }

  public setTouchDrive(steerX: number, throttleY: number): void {
    this.audio.unlockAndStartLoops();
    this.virtualInputs.forward = THREE.MathUtils.clamp(throttleY, -1, 1);
    // KeyA (+1) turns left, KeyD (-1) turns right; invert joystick +X (right)
    this.virtualInputs.turn = THREE.MathUtils.clamp(-steerX, -1, 1);
  }

  public addTouchLook(dx: number, dy: number): void {
    if (this.status !== 'playing' || !this.player.alive) return;
    this.audio.unlockAndStartLoops();
    const sens =
      this.cameraMode === 'first'
        ? this.firstPersonZoom === 4
          ? 0.0014
          : 0.0022
        : 0.0044;
    this.player.turretRelYaw = normalizeAngle(this.player.turretRelYaw - dx * sens);
    this.player.gunPitch = THREE.MathUtils.clamp(
      this.player.gunPitch - dy * sens * 0.72,
      THREE.MathUtils.degToRad(-8),
      THREE.MathUtils.degToRad(16),
    );
  }

  public resetTouchInputs(): void {
    this.virtualInputs.forward = 0;
    this.virtualInputs.turn = 0;
    this.virtualInputs.turret = 0;
    this.virtualInputs.pitch = 0;
  }

  public restartMatch(): void {
    // Clear existing enemies, shells, particles
    for (const e of this.enemies) {
      this.scene.remove(e.rig.root);
      e.rig.dispose();
    }
    this.enemies = [];
    for (const s of this.shells) this.scene.remove(s.mesh);
    this.shells = [];
    for (const p of this.particles) this.scene.remove(p.mesh);
    this.particles = [];

    // Restore destructible barriers
    for (const col of this.battlefield.colliders) {
      if (col.destructible && col.destroyed && col.mesh) {
        col.destroyed = false;
        col.mesh.visible = true;
      }
    }

    // Reset player
    this.player.x = 0;
    this.player.z = 108;
    this.player.y = terrainHeightAt(0, 108);
    this.player.hullYaw = 0;
    this.player.turretRelYaw = 0;
    this.player.gunPitch = 0;
    this.player.speed = 0;
    this.player.hp = this.player.maxHp;
    this.player.alive = true;
    this.player.recoil = 0;
    this.player.hullKickPitch = 0;
    this.syncTankTransform(this.player, 1);

    this.status = 'playing';
    this.ammoType = 'APFSDS';
    this.chamberReady = true;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.smokeCooldownSec = 0;
    this.smokeActiveSec = 0;
    this.kills = 0;
    this.ricochets = 0;
    this.score = 0;
    this.nextWaveTimer = 0;
    this.callouts = [];

    this.spawnWave(1);
    this.pushCallout('重新部署完成 · 第 1 波敌军装甲已进入战场', 'info');
    this.emitHud();
  }

  // ============================================================================
  // INPUT HANDLERS
  // ============================================================================
  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.audio.unlockAndStartLoops();
    const code = e.code;
    this.keys.add(code);

    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'Space') {
      this.triggerFire();
    } else if (code === 'KeyR') {
      this.triggerReload(true);
    } else if (code === 'KeyV' || code === 'ShiftLeft' || code === 'ShiftRight') {
      this.toggleCameraMode();
    } else if (code === 'KeyZ') {
      this.toggleFirstPersonZoom();
    } else if (code === 'Digit1') {
      this.selectAmmo('APFSDS');
    } else if (code === 'Digit2') {
      this.selectAmmo('HE');
    } else if (code === 'KeyX') {
      this.triggerSmokeScreen();
    } else if (code === 'KeyM') {
      this.toggleMute();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio.unlockAndStartLoops();
    // Touch aiming & firing are handled by UnifiedMobileControls so panning never misfires the main gun
    if (e.pointerType === 'touch') return;
    if (e.button === 2) {
      this.toggleCameraMode();
      return;
    }
    if (e.button === 0) {
      this.isPointerDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.triggerFire();
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.isPointerDragging || this.status !== 'playing') return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const sens = this.cameraMode === 'first' ? 0.0018 : 0.0036;
    this.player.turretRelYaw = normalizeAngle(this.player.turretRelYaw - dx * sens);
    this.player.gunPitch = THREE.MathUtils.clamp(
      this.player.gunPitch - dy * sens * 0.75,
      THREE.MathUtils.degToRad(-8),
      THREE.MathUtils.degToRad(16),
    );
  }

  private handlePointerUp(): void {
    this.isPointerDragging = false;
  }

  private handleWheel(e: WheelEvent): void {
    e.preventDefault();
    if (this.cameraMode === 'first') {
      this.firstPersonZoom = e.deltaY < 0 ? 4 : 2;
      this.emitHud();
    } else {
      this.thirdPersonDist = THREE.MathUtils.clamp(
        this.thirdPersonDist + Math.sign(e.deltaY) * 1.1,
        9.0,
        18.0,
      );
    }
  }

  // ============================================================================
  // MAIN SIMULATION & RENDER LOOP (GPU rAF + Software-WebGL afterDraw Pacing)
  // ============================================================================
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTimeMs) / 1000));
    this.lastTimeMs = now;
    this.elapsedSec += dt;

    if (this.status === 'playing') {
      this.updatePlayer(dt);
      this.updateEnemies(dt);
      this.updateWaveProgression(dt);
    }
    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updateCamera(dt);
    this.updateSunShadowFollow();

    this.renderer.render(this.scene, this.camera);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    if (!p.alive) return;

    // 1. WASD hull movement + virtual touch inputs
    let throttle = this.virtualInputs.forward;
    if (this.keys.has('KeyW')) throttle += 1;
    if (this.keys.has('KeyS')) throttle -= 1;
    throttle = THREE.MathUtils.clamp(throttle, -1, 1);

    let hullTurn = this.virtualInputs.turn;
    if (this.keys.has('KeyA')) hullTurn += 1;
    if (this.keys.has('KeyD')) hullTurn -= 1;
    hullTurn = THREE.MathUtils.clamp(hullTurn, -1, 1);

    // 2. Q / E turret rotation (primary requested control!)
    let turretTurn = this.virtualInputs.turret;
    if (this.keys.has('KeyQ')) turretTurn += 1;
    if (this.keys.has('KeyE')) turretTurn -= 1;
    turretTurn = THREE.MathUtils.clamp(turretTurn, -1, 1);

    let pitchInput = this.virtualInputs.pitch;
    if (this.keys.has('ArrowUp')) pitchInput += 1;
    if (this.keys.has('ArrowDown')) pitchInput -= 1;

    // Smooth heavy diesel acceleration & rolling friction
    const maxFwd = 16.5;
    const maxRev = -8.5;
    const targetSpeed = throttle > 0 ? throttle * maxFwd : throttle < 0 ? throttle * -maxRev : 0;
    const accelLambda = throttle !== 0 ? 3.2 : 4.6;
    p.speed = THREE.MathUtils.damp(p.speed, targetSpeed, accelLambda, dt);
    if (Math.abs(p.speed) < 0.04 && throttle === 0) p.speed = 0;

    // Hull turn rate (reverse steering feels natural; supports neutral pivot turn in place)
    const turnDir = p.speed < -1.0 ? -hullTurn : hullTurn;
    const turnRate = 1.18;
    const yawDelta = turnDir * turnRate * dt;
    p.hullYaw = normalizeAngle(p.hullYaw + yawDelta);

    // Turret traverse speed (finer precision in 1st-person gunner optic!)
    const turretRate = this.cameraMode === 'first' ? (this.firstPersonZoom === 4 ? 0.42 : 0.68) : 1.48;
    p.turretRelYaw = normalizeAngle(p.turretRelYaw + turretTurn * turretRate * dt);

    // Gun barrel pitch (-8 deg depression to +16 deg elevation)
    p.gunPitch = THREE.MathUtils.clamp(
      p.gunPitch + pitchInput * 0.65 * dt,
      THREE.MathUtils.degToRad(-8),
      THREE.MathUtils.degToRad(16),
    );

    // Move along hull forward (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(p.hullYaw);
    const fwdZ = -Math.cos(p.hullYaw);
    const prevX = p.x;
    const prevZ = p.z;
    p.x += fwdX * p.speed * dt;
    p.z += fwdZ * p.speed * dt;

    // Terrain boundary & obstacle collision resolution
    this.resolveTankCollisions(p, prevX, prevZ, true);
    p.y = terrainHeightAt(p.x, p.z);

    // Scroll tracks & spin 14 road wheels based on independent left/right track speeds!
    const leftTrackVel = p.speed - turnDir * 2.8;
    const rightTrackVel = p.speed + turnDir * 2.8;
    this.animateRunningGear(p, leftTrackVel, rightTrackVel, dt);

    // Reload timer
    if (this.autoReloadDelay > 0 && !this.reloading && !this.chamberReady) {
      this.autoReloadDelay -= dt;
      if (this.autoReloadDelay <= 0) {
        this.triggerReload();
      }
    }
    if (this.reloading) {
      this.reloadElapsed += dt;
      if (this.reloadElapsed >= this.reloadDuration) {
        this.reloading = false;
        this.chamberReady = true;
        this.reloadElapsed = this.reloadDuration;
        this.audio.playReloadClank();
      }
    }

    // Smoke cooldowns
    if (this.smokeCooldownSec > 0) this.smokeCooldownSec = Math.max(0, this.smokeCooldownSec - dt);
    if (this.smokeActiveSec > 0) this.smokeActiveSec = Math.max(0, this.smokeActiveSec - dt);

    // Recoil & muzzle flash decay
    p.recoil = THREE.MathUtils.damp(p.recoil, 0, 7.5, dt);
    p.hullKickPitch = THREE.MathUtils.damp(p.hullKickPitch, 0, 5.2, dt);
    if (p.muzzleFlashTimer > 0) {
      p.muzzleFlashTimer -= dt;
      const vis = p.muzzleFlashTimer > 0;
      p.rig.muzzleFlashMesh.visible = vis;
      if (p.rig.muzzleLight) p.rig.muzzleLight.intensity = vis ? 14 : 0;
    }

    this.syncTankTransform(p, dt);
    this.audio.updateContinuous(p.speed / maxFwd, Math.abs(turretTurn) > 0.05);
  }

  private updateEnemies(dt: number): void {
    for (const e of this.enemies) {
      if (!e.alive) {
        // Rising dark smoke plume from destroyed enemy tank hull
        e.wreckSmokeTimer -= dt;
        if (e.wreckSmokeTimer <= 0) {
          e.wreckSmokeTimer = 0.28;
          this.spawnParticle(
            e.x + (Math.random() - 0.5) * 1.4,
            e.y + 1.8,
            e.z + (Math.random() - 0.5) * 1.4,
            0.6 + Math.random() * 0.4,
            2.4 + Math.random() * 0.8,
            -0.3,
            3.2,
            0.9,
            3.4,
            0,
            this.darkSmokeMat,
            this.smokeGeo,
          );
        }
        continue;
      }

      const dxToPlayer = this.player.x - e.x;
      const dzToPlayer = this.player.z - e.z;
      const distToPlayer = Math.hypot(dxToPlayer, dzToPlayer);
      const canSeePlayer =
        this.player.alive &&
        this.smokeActiveSec <= 0 &&
        distToPlayer < 165 &&
        this.hasLineOfSight(e.x, e.y + 2.1, e.z, this.player.x, this.player.y + 1.8, this.player.z);

      // Lane navigation toward tactical waypoints or angling toward player
      const waypoints = this.battlefield.laneWaypoints[e.lane];
      const wp = waypoints[Math.min(e.waypointIdx, waypoints.length - 1)];
      let navX = wp[0];
      let navZ = wp[1];
      if (Math.hypot(navX - e.x, navZ - e.z) < 12 && e.waypointIdx < waypoints.length - 1) {
        e.waypointIdx++;
      }

      // If within engagement range and visible, hold tactical firing distance (45m–85m)
      let desiredSpeed = e.variant === 'enemy_medium' ? 9.5 : e.variant === 'enemy_boss' ? 6.4 : 7.5;
      if (canSeePlayer && distToPlayer < 62) {
        navX = this.player.x + Math.sin(this.elapsedSec * 0.45 + e.aiStrafeSeed) * 24;
        navZ = this.player.z + Math.cos(this.elapsedSec * 0.45 + e.aiStrafeSeed) * 24;
        if (distToPlayer < 42) desiredSpeed = 2.5;
      } else if (distToPlayer < 110 && !canSeePlayer) {
        // Flank toward player along lane
        navX = THREE.MathUtils.lerp(navX, this.player.x, 0.35);
        navZ = THREE.MathUtils.lerp(navZ, this.player.z, 0.35);
      }

      const desiredHullYaw = Math.atan2(-(navX - e.x), -(navZ - e.z));
      const hullDiff = normalizeAngle(desiredHullYaw - e.hullYaw);
      const hullStep = THREE.MathUtils.clamp(hullDiff, -0.95 * dt, 0.95 * dt);
      e.hullYaw = normalizeAngle(e.hullYaw + hullStep);

      const moveFactor = Math.max(0.15, Math.cos(hullDiff));
      e.speed = THREE.MathUtils.damp(e.speed, desiredSpeed * moveFactor, 2.8, dt);

      const prevX = e.x;
      const prevZ = e.z;
      e.x += -Math.sin(e.hullYaw) * e.speed * dt;
      e.z += -Math.cos(e.hullYaw) * e.speed * dt;
      this.resolveTankCollisions(e, prevX, prevZ, false);
      e.y = terrainHeightAt(e.x, e.z);

      // Independent AI turret tracking
      const targetWorldYaw = canSeePlayer
        ? Math.atan2(-dxToPlayer, -dzToPlayer)
        : e.hullYaw;
      const desiredTurretRel = normalizeAngle(targetWorldYaw - e.hullYaw);
      const turretDiff = normalizeAngle(desiredTurretRel - e.turretRelYaw);
      const aiTurretSpeed = e.variant === 'enemy_boss' ? 1.15 : 0.9;
      e.turretRelYaw = normalizeAngle(
        e.turretRelYaw + THREE.MathUtils.clamp(turretDiff, -aiTurretSpeed * dt, aiTurretSpeed * dt),
      );

      if (canSeePlayer) {
        const dy = this.player.y + 1.5 - (e.y + 2.0);
        const desiredPitch = Math.atan2(dy, Math.max(8, distToPlayer)) + distToPlayer * 0.00055;
        e.gunPitch = THREE.MathUtils.damp(
          e.gunPitch,
          THREE.MathUtils.clamp(desiredPitch, -0.14, 0.25),
          4,
          dt,
        );
      }

      // AI Firing logic
      e.aiFireCooldown -= dt;
      if (canSeePlayer && Math.abs(turretDiff) < 0.08 && e.aiFireCooldown <= 0) {
        this.fireTankCannon(e, 'APFSDS');
        e.aiFireCooldown =
          (e.variant === 'enemy_boss' ? 3.8 : e.variant === 'enemy_heavy' ? 4.8 : 4.2) +
          Math.random() * 1.4;
      }

      e.recoil = THREE.MathUtils.damp(e.recoil, 0, 7.0, dt);
      e.hullKickPitch = THREE.MathUtils.damp(e.hullKickPitch, 0, 5.0, dt);
      if (e.muzzleFlashTimer > 0) {
        e.muzzleFlashTimer -= dt;
        e.rig.muzzleFlashMesh.visible = e.muzzleFlashTimer > 0;
      }

      this.animateRunningGear(e, e.speed, e.speed, dt);
      this.syncTankTransform(e, dt);
    }
  }

  private updateWaveProgression(dt: number): void {
    const aliveEnemies = this.enemies.filter((e) => e.alive).length;
    if (aliveEnemies > 0) return;

    if (this.wave >= TOTAL_WAVES) {
      this.status = 'victory';
      this.score += 1000;
      this.pushCallout('全歼敌方装甲集群 · 盐线防线大捷！', 'kill');
      this.emitHud();
      return;
    }

    if (this.nextWaveTimer <= 0) {
      this.nextWaveTimer = 4.0;
      const heal = Math.round(this.player.maxHp * 0.35);
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
      this.pushCallout(
        `第 ${this.wave} 波击退！野战抢修恢复 +${heal} 装甲 · 4秒后迎来第 ${this.wave + 1} 波`,
        'info',
      );
      this.emitHud();
    } else {
      this.nextWaveTimer -= dt;
      if (this.nextWaveTimer <= 0) {
        this.spawnWave(this.wave + 1);
        this.pushCallout(
          this.wave === TOTAL_WAVES
            ? '最终决战：敌方指挥官重型主战坦克「CMD-01」已入场！'
            : `第 ${this.wave} 波敌军装甲集群逼近三线阵地！`,
          'warn',
        );
        this.emitHud();
      }
    }
  }

  private fireTankCannon(actor: TankActor, ammo: ShellAmmoType): void {
    actor.recoil = 0.68;
    actor.hullKickPitch = 0.042;
    actor.muzzleFlashTimer = 0.085;
    actor.rig.muzzleFlashMesh.visible = true;
    if (actor.rig.muzzleLight) actor.rig.muzzleLight.intensity = 15;

    actor.rig.root.updateMatrixWorld(true);
    actor.rig.muzzleNode.getWorldPosition(_vA);
    actor.rig.muzzleNode.getWorldQuaternion(_qYaw);
    _vB.set(0, 0, -1).applyQuaternion(_qYaw).normalize();

    const shellSpeed = actor.isPlayer
      ? ammo === 'APFSDS'
        ? 152
        : 108
      : 112;
    const mat = actor.isPlayer
      ? ammo === 'APFSDS'
        ? this.shellMatAp
        : this.shellMatHe
      : this.shellMatEnemy;

    const mesh = new THREE.Mesh(this.shellGeo, mat);
    mesh.position.copy(_vA);
    mesh.quaternion.copy(_qYaw);
    this.scene.add(mesh);

    this.shells.push({
      mesh,
      ownerId: actor.id,
      fromPlayer: actor.isPlayer,
      ammo,
      pos: _vA.clone(),
      vel: _vB.clone().multiplyScalar(shellSpeed),
      age: 0,
      maxAge: 3.2,
    });

    // Muzzle blast dust puff
    for (let i = 0; i < 4; i++) {
      this.spawnParticle(
        _vA.x + _vB.x * 0.6,
        _vA.y,
        _vA.z + _vB.z * 0.6,
        _vB.x * (5 + i * 2) + (Math.random() - 0.5) * 3,
        1.2 + Math.random() * 1.4,
        _vB.z * (5 + i * 2) + (Math.random() - 0.5) * 3,
        0.75,
        0.55,
        2.6,
        0,
        this.tacticSmokeMat,
        this.smokeGeo,
      );
    }

    const dist = actor.isPlayer
      ? 1.0
      : Math.max(0.16, 1 - Math.hypot(actor.x - this.player.x, actor.z - this.player.z) / 190);
    this.audio.playCannonFire(dist);
  }

  private updateProjectiles(dt: number): void {
    const gravity = 9.8;
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      if (s.age > s.maxAge) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
        continue;
      }

      const prevX = s.pos.x;
      const prevY = s.pos.y;
      const prevZ = s.pos.z;

      s.vel.y -= (s.ammo === 'APFSDS' ? gravity * 0.45 : gravity * 1.15) * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      _vA.copy(s.pos).add(s.vel);
      s.mesh.lookAt(_vA);

      let impacted = false;

      // 1. Check tank hits (sub-step midpoint to prevent tunneling at 150 m/s)
      const targets = s.fromPlayer ? this.enemies : [this.player];
      for (const t of targets) {
        if (!t.alive) continue;
        const midX = (prevX + s.pos.x) * 0.5;
        const midY = (prevY + s.pos.y) * 0.5;
        const midZ = (prevZ + s.pos.z) * 0.5;
        const hitDist = Math.min(
          Math.hypot(s.pos.x - t.x, s.pos.z - t.z),
          Math.hypot(midX - t.x, midZ - t.z),
        );
        if (hitDist < 3.1 && Math.abs(midY - (t.y + 1.45)) < 1.85) {
          this.handleShellTankImpact(s, t);
          impacted = true;
          break;
        }
      }

      // 2. Check map building/bunker/rock/destructible barrier hits
      if (!impacted) {
        for (const col of this.battlefield.colliders) {
          if (col.destroyed) continue;
          if (
            s.pos.x >= col.minX &&
            s.pos.x <= col.maxX &&
            s.pos.z >= col.minZ &&
            s.pos.z <= col.maxZ &&
            s.pos.y >= col.minY &&
            s.pos.y <= col.maxY
          ) {
            if (col.destructible && col.mesh) {
              col.destroyed = true;
              col.mesh.visible = false;
              this.spawnExplosionFx(s.pos.x, s.pos.y, s.pos.z, false);
              this.audio.playExplosion(false);
            } else {
              this.spawnExplosionFx(s.pos.x, s.pos.y, s.pos.z, false);
            }
            impacted = true;
            break;
          }
        }
      }

      // 3. Check terrain impact (+ HE splash damage!)
      if (!impacted && s.pos.y <= terrainHeightAt(s.pos.x, s.pos.z)) {
        this.spawnExplosionFx(s.pos.x, terrainHeightAt(s.pos.x, s.pos.z) + 0.2, s.pos.z, false);
        if (s.ammo === 'HE' && s.fromPlayer) {
          for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - s.pos.x, e.z - s.pos.z);
            if (d < 8.5) {
              const splashDmg = Math.round((1 - d / 8.5) * 240);
              if (splashDmg > 20) {
                this.applyTankDamage(e, splashDmg, '高爆溅射');
              }
            }
          }
        }
        impacted = true;
      }

      if (impacted) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }
  }

  private handleShellTankImpact(shell: ShellProjectile, target: TankActor): void {
    // Compute directional armor zone relative to target hull forward (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(target.hullYaw);
    const fwdZ = -Math.cos(target.hullYaw);
    const inDirX = -shell.vel.x;
    const inDirZ = -shell.vel.z;
    const inLen = Math.max(0.001, Math.hypot(inDirX, inDirZ));
    const frontDot = (fwdX * inDirX + fwdZ * inDirZ) / inLen;

    // Angled frontal ricochet mechanic (APFSDS on sharp oblique front armor!)
    const isAngledFront = frontDot > 0.35 && frontDot < 0.72;
    const ricochetChance =
      shell.ammo === 'HE' ? 0 : target.isPlayer ? (isAngledFront ? 0.55 : 0.14) : isAngledFront ? 0.32 : 0;

    if (Math.random() < ricochetChance) {
      this.audio.playRicochet();
      this.spawnSparksFx(shell.pos.x, shell.pos.y, shell.pos.z, 10);
      if (target.isPlayer) {
        this.ricochets++;
        this.score += 50;
        this.pushCallout('正面倾斜装甲成功跳弹！（+50）', 'ricochet');
      } else {
        this.pushCallout('敌方首上装甲跳弹！尝试绕侧或切换 HE 高爆弹', 'ricochet');
      }
      return;
    }

    let baseDmg = shell.fromPlayer
      ? shell.ammo === 'APFSDS'
        ? 360
        : 290
      : 145;
    let zoneLabel = '正面击穿';
    let tone: CombatCallout['tone'] = 'hit';

    if (frontDot < -0.45) {
      baseDmg = Math.round(baseDmg * 1.65);
      zoneLabel = '尾部引擎暴击';
      tone = 'crit';
    } else if (Math.abs(frontDot) <= 0.45) {
      baseDmg = Math.round(baseDmg * 1.32);
      zoneLabel = '侧翼装甲击穿';
      tone = 'crit';
    }

    if (target.isPlayer) {
      target.hp = Math.max(0, target.hp - baseDmg);
      this.screenShake = Math.max(this.screenShake, 0.55);
      this.spawnExplosionFx(shell.pos.x, shell.pos.y, shell.pos.z, target.hp <= 0);
      this.audio.playExplosion(target.hp <= 0);
      this.pushCallout(`遭到炮击（${zoneLabel} -${baseDmg}）`, 'warn');
      if (target.hp <= 0) {
        target.alive = false;
        this.status = 'defeat';
        this.pushCallout('我方主战坦克装甲击毁 · 点击重新部署', 'warn');
      }
      this.emitHud();
    } else {
      this.applyTankDamage(target, baseDmg, zoneLabel, tone);
    }
  }

  private applyTankDamage(
    enemy: TankActor,
    dmg: number,
    label: string,
    tone: CombatCallout['tone'] = 'hit',
  ): void {
    enemy.hp = Math.max(0, enemy.hp - dmg);
    const killed = enemy.hp <= 0;
    this.spawnExplosionFx(enemy.x, enemy.y + 1.8, enemy.z, killed);
    this.audio.playExplosion(killed);

    if (killed) {
      enemy.alive = false;
      this.kills++;
      const pts = enemy.variant === 'enemy_boss' ? 800 : enemy.variant === 'enemy_heavy' ? 400 : 280;
      this.score += pts;
      // Darken destroyed tank hull slightly & pitch turret back like knocked-out armor
      enemy.gunPitch = 0.28;
      enemy.rig.gunPitchPivot.rotation.x = enemy.gunPitch;
      this.pushCallout(
        enemy.variant === 'enemy_boss'
          ? `击毁敌方重型指挥坦克 CMD-01！（+${pts}）`
          : `摧毁敌方坦克！（${label} · +${pts}）`,
        'kill',
      );
    } else {
      this.score += Math.round(dmg * 0.25);
      this.pushCallout(`${label} -${dmg}（剩余 ${enemy.hp}）`, tone);
    }
    this.emitHud();
  }

  private resolveTankCollisions(actor: TankActor, prevX: number, prevZ: number, canRamBarriers: boolean): void {
    // 1. Keep inside natural mountain rim
    const limit = MAP_HALF_SIZE - 4;
    actor.x = THREE.MathUtils.clamp(actor.x, -limit, limit);
    actor.z = THREE.MathUtils.clamp(actor.z, -limit, limit);

    // 2. Collide with buildings, bunkers, rocks & destructible barriers
    for (const col of this.battlefield.colliders) {
      if (col.destroyed) continue;
      const closestX = THREE.MathUtils.clamp(actor.x, col.minX, col.maxX);
      const closestZ = THREE.MathUtils.clamp(actor.z, col.minZ, col.maxZ);
      const dx = actor.x - closestX;
      const dz = actor.z - closestZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < TANK_RADIUS * TANK_RADIUS) {
        if (col.destructible && col.mesh && canRamBarriers && Math.abs(actor.speed) > 4.5) {
          col.destroyed = true;
          col.mesh.visible = false;
          this.spawnExplosionFx(closestX, actor.y + 0.8, closestZ, false);
          this.audio.playExplosion(false);
          continue;
        }
        const d = Math.sqrt(dSq);
        if (d > 0.001) {
          const push = TANK_RADIUS - d;
          actor.x += (dx / d) * push;
          actor.z += (dz / d) * push;
        } else {
          actor.x = prevX;
          actor.z = prevZ;
        }
        actor.speed *= 0.65;
      }
    }

    // 3. Tank-to-tank solid separation
    const others = actor.isPlayer ? this.enemies : [this.player, ...this.enemies];
    for (const o of others) {
      if (o.id === actor.id) continue;
      const dx = actor.x - o.x;
      const dz = actor.z - o.z;
      const minSep = TANK_RADIUS * 2.05;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSep * minSep && dSq > 0.001) {
        const d = Math.sqrt(dSq);
        const push = (minSep - d) * 0.55;
        actor.x += (dx / d) * push;
        actor.z += (dz / d) * push;
      }
    }
  }

  private hasLineOfSight(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
  ): boolean {
    const steps = 16;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = THREE.MathUtils.lerp(x1, x2, t);
      const sy = THREE.MathUtils.lerp(y1, y2, t);
      const sz = THREE.MathUtils.lerp(z1, z2, t);
      if (sy < terrainHeightAt(sx, sz) + 0.35) return false;
      for (const col of this.battlefield.colliders) {
        if (col.destroyed || col.kind === 'barrier') continue;
        if (
          sx >= col.minX &&
          sx <= col.maxX &&
          sz >= col.minZ &&
          sz <= col.maxZ &&
          sy <= col.maxY
        ) {
          return false;
        }
      }
    }
    return true;
  }

  private animateRunningGear(actor: TankActor, leftVel: number, rightVel: number, dt: number): void {
    actor.rig.leftTrackTex.offset.y -= leftVel * dt * 0.32;
    actor.rig.rightTrackTex.offset.y -= rightVel * dt * 0.32;
    const wheelRadius = 0.39;
    const leftSpin = -(leftVel / wheelRadius) * dt;
    const rightSpin = -(rightVel / wheelRadius) * dt;
    for (const w of actor.rig.leftRoadWheels) w.rotation.x += leftSpin;
    for (const w of actor.rig.rightRoadWheels) w.rotation.x += rightSpin;

    // Gentle antenna whip sway from speed & recoil
    const sway = Math.sin(this.elapsedSec * 7.5) * (0.04 + Math.abs(actor.speed) * 0.008) + actor.recoil * 0.25;
    for (const ant of actor.rig.antennas) {
      ant.rotation.x = sway;
    }
  }

  private syncTankTransform(actor: TankActor, dt: number): void {
    actor.rig.root.position.set(actor.x, actor.y, actor.z);

    // Smoothly align hull pitch/roll to rolling terrain normal!
    terrainNormalAt(actor.x, actor.z, _vA);
    const blend = Math.min(1, dt * 8.5);
    actor.smoothedNormal.lerp(_vA, blend).normalize();

    _qTilt.setFromUnitVectors(_vUp, actor.smoothedNormal);
    _qYaw.setFromAxisAngle(_vUp, actor.hullYaw);
    _qAlign.copy(_qTilt).multiply(_qYaw);
    actor.rig.root.quaternion.copy(_qAlign);

    // Subtle chassis pitch rock when firing 125mm gun
    _qRecoil.setFromAxisAngle(_xAxis, actor.hullKickPitch);
    actor.rig.hullTiltGroup.quaternion.copy(_qRecoil);

    actor.rig.turretPivot.rotation.y = actor.turretRelYaw;
    actor.rig.gunPitchPivot.rotation.x = actor.gunPitch;
    actor.rig.barrelRecoilGroup.position.z = actor.recoil;
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    p.rig.root.updateMatrixWorld(true);

    this.screenShake = THREE.MathUtils.damp(this.screenShake, 0, 9.0, dt);
    const shakeX = (Math.random() - 0.5) * this.screenShake * 0.35;
    const shakeY = (Math.random() - 0.5) * this.screenShake * 0.35;

    if (this.cameraMode === 'first') {
      // Exact coaxial gunner optical sight right beside the 125mm gun mantlet!
      const targetFov = this.firstPersonZoom === 4 ? 15 : 26;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 12, dt);
        this.camera.updateProjectionMatrix();
      }
      p.rig.gunnerSightNode.getWorldPosition(_vA);
      p.rig.gunnerSightNode.getWorldQuaternion(_qYaw);
      _vB.set(0, 0, -1).applyQuaternion(_qYaw).normalize();

      this.camera.position.set(_vA.x + shakeX * 0.3, _vA.y + shakeY * 0.3, _vA.z);
      _vC.copy(this.camera.position).addScaledVector(_vB, 60);
      this.camera.lookAt(_vC);
    } else {
      // Smooth third-person over-turret chase cam so player admires the realistic MBT!
      const targetFov = 54;
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
        this.camera.updateProjectionMatrix();
      }

      const turretWorldYaw = p.hullYaw + p.turretRelYaw;
      const backX = Math.sin(turretWorldYaw);
      const backZ = Math.cos(turretWorldYaw);

      const desiredX = p.x + backX * this.thirdPersonDist;
      const desiredZ = p.z + backZ * this.thirdPersonDist;
      const groundUnderCam = terrainHeightAt(desiredX, desiredZ);
      const desiredY = Math.max(groundUnderCam + 2.2, p.y + 4.4 + (this.thirdPersonDist - 9) * 0.25);

      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredX, 9.0, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredY, 9.0, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredZ, 9.0, dt);

      const lookDist = 28;
      const targetLookX = p.x - backX * lookDist;
      const targetLookY = p.y + 2.35 + Math.sin(p.gunPitch) * lookDist * 0.55;
      const targetLookZ = p.z - backZ * lookDist;

      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, targetLookX, 11.0, dt);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, targetLookY, 11.0, dt);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, targetLookZ, 11.0, dt);

      this.camera.position.set(this.camPos.x + shakeX, this.camPos.y + shakeY, this.camPos.z);
      this.camera.lookAt(this.camLook);
    }
  }

  private updateSunShadowFollow(): void {
    this.sunLight.position.set(this.player.x + 85, this.player.y + 108, this.player.z + 62);
    this.sunLight.target.position.set(this.player.x, this.player.y, this.player.z);
    this.sunLight.target.updateMatrixWorld();
  }

  // ============================================================================
  // PARTICLE EFFECTS
  // ============================================================================
  private spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    startScale: number,
    endScale: number,
    gravity: number,
    mat: THREE.Material,
    geo: THREE.BufferGeometry,
  ): void {
    if (this.particles.length > 130) {
      const oldest = this.particles.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(startScale);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(vx, vy, vz),
      age: 0,
      maxAge,
      startScale,
      endScale,
      gravity,
    });
  }

  private spawnSparksFx(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawnParticle(
        x,
        y,
        z,
        (Math.random() - 0.5) * 18,
        4 + Math.random() * 11,
        (Math.random() - 0.5) * 18,
        0.48 + Math.random() * 0.25,
        0.9,
        0.1,
        24,
        this.sparkMat,
        this.sparkGeo,
      );
    }
  }

  private spawnExplosionFx(x: number, y: number, z: number, big: boolean): void {
    const fireCount = big ? 10 : 5;
    for (let i = 0; i < fireCount; i++) {
      this.spawnParticle(
        x + (Math.random() - 0.5) * 1.2,
        y + Math.random() * 0.8,
        z + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * (big ? 11 : 6),
        2.5 + Math.random() * (big ? 7 : 4),
        (Math.random() - 0.5) * (big ? 11 : 6),
        big ? 0.85 : 0.45,
        big ? 1.1 : 0.65,
        big ? 3.8 : 2.1,
        3.5,
        this.fireMat,
        this.smokeGeo,
      );
    }
    this.spawnSparksFx(x, y, z, big ? 14 : 6);
    for (let i = 0; i < (big ? 6 : 3); i++) {
      this.spawnParticle(
        x,
        y + 0.5,
        z,
        (Math.random() - 0.5) * 3.5,
        2.2 + Math.random() * 2.2,
        (Math.random() - 0.5) * 3.5,
        big ? 2.6 : 1.4,
        1.0,
        big ? 4.8 : 2.9,
        0,
        this.darkSmokeMat,
        this.smokeGeo,
      );
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= pt.gravity * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      const t = pt.age / pt.maxAge;
      const sc = THREE.MathUtils.lerp(pt.startScale, pt.endScale, t);
      pt.mesh.scale.setScalar(sc);
    }
  }

  // ============================================================================
  // LASER RANGEFINDER & HUD SNAPSHOT
  // ============================================================================
  private sampleLaserRangefinder(): {
    rangeMeters: number | null;
    aimingAtEnemy: boolean;
    aimArmorZone: 'front' | 'side' | 'rear' | null;
  } {
    this.player.rig.root.updateMatrixWorld(true);
    this.player.rig.muzzleNode.getWorldPosition(_vA);
    this.player.rig.muzzleNode.getWorldQuaternion(_qYaw);
    _vB.set(0, 0, -1).applyQuaternion(_qYaw).normalize();

    let bestDist = 260;
    let hitEnemy: TankActor | null = null;

    // Ray-step check against alive enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      _vC.set(e.x - _vA.x, e.y + 1.4 - _vA.y, e.z - _vA.z);
      const proj = _vC.dot(_vB);
      if (proj > 4 && proj < bestDist) {
        const perpSq = _vC.lengthSq() - proj * proj;
        if (perpSq < 3.4 * 3.4) {
          bestDist = proj;
          hitEnemy = e;
        }
      }
    }

    if (hitEnemy) {
      const fwdX = -Math.sin(hitEnemy.hullYaw);
      const fwdZ = -Math.cos(hitEnemy.hullYaw);
      const dot = fwdX * -_vB.x + fwdZ * -_vB.z;
      const zone: 'front' | 'side' | 'rear' =
        dot > 0.45 ? 'front' : dot < -0.45 ? 'rear' : 'side';
      return {
        rangeMeters: Math.round(bestDist),
        aimingAtEnemy: true,
        aimArmorZone: zone,
      };
    }

    // Terrain laser distance fallback
    for (let dist = 12; dist <= 240; dist += 6) {
      const sx = _vA.x + _vB.x * dist;
      const sy = _vA.y + _vB.y * dist;
      const sz = _vA.z + _vB.z * dist;
      if (sy <= terrainHeightAt(sx, sz)) {
        return { rangeMeters: Math.round(dist), aimingAtEnemy: false, aimArmorZone: null };
      }
    }
    return { rangeMeters: null, aimingAtEnemy: false, aimArmorZone: null };
  }

  private pushCallout(text: string, tone: CombatCallout['tone']): void {
    this.callouts.push({
      id: this.calloutSeq++,
      text,
      tone,
      expiresAt: this.elapsedSec + 4.2,
    });
    if (this.callouts.length > 4) {
      this.callouts.shift();
    }
  }

  private emitHud(): void {
    const activeCallouts = this.callouts
      .filter((c) => c.expiresAt > this.elapsedSec)
      .map(({ id, text, tone }) => ({ id, text, tone }));
    this.callouts = this.callouts.filter((c) => c.expiresAt > this.elapsedSec);

    const rf = this.sampleLaserRangefinder();
    const aliveEnemies = this.enemies.filter((e) => e.alive);

    this.onHudUpdate({
      status: this.status,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      speedKmh: Math.round(this.player.speed * 3.6),
      hullYawDeg: Math.round(((THREE.MathUtils.radToDeg(-this.player.hullYaw) % 360) + 360) % 360),
      turretRelDeg: Math.round(THREE.MathUtils.radToDeg(-this.player.turretRelYaw)),
      gunPitchDeg: Math.round(THREE.MathUtils.radToDeg(this.player.gunPitch)),
      cameraMode: this.cameraMode,
      firstPersonZoom: this.firstPersonZoom,
      ammoType: this.ammoType,
      chamberReady: this.chamberReady,
      reloading: this.reloading,
      reloadProgress: this.chamberReady
        ? 1
        : this.reloading
          ? Math.min(1, this.reloadElapsed / Math.max(0.1, this.reloadDuration))
          : 0,
      smokeCooldownSec: Math.ceil(this.smokeCooldownSec),
      smokeActive: this.smokeActiveSec > 0,
      rangeMeters: rf.rangeMeters,
      aimingAtEnemy: rf.aimingAtEnemy,
      aimArmorZone: rf.aimArmorZone,
      wave: this.wave,
      totalWaves: TOTAL_WAVES,
      enemiesRemaining: aliveEnemies.length,
      kills: this.kills,
      ricochets: this.ricochets,
      score: this.score,
      muted: this.muted,
      playerX: this.player.x,
      playerZ: this.player.z,
      turretWorldYaw: this.player.hullYaw + this.player.turretRelYaw,
      enemies: aliveEnemies.map((e) => ({
        id: e.id,
        x: e.x,
        z: e.z,
        yaw: e.hullYaw,
        isBoss: e.variant === 'enemy_boss',
        hpRatio: e.hp / e.maxHp,
      })),
      minimapRects: this.battlefield.minimapRects,
      callouts: activeCallouts,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    canvas.removeEventListener('wheel', this.onWheelBound);
    canvas.removeEventListener('contextmenu', this.onContextMenuBound);

    this.audio.dispose();
    this.player.rig.dispose();
    for (const e of this.enemies) e.rig.dispose();
    this.battlefield.dispose();
    this.textures.dispose();
    this.envTex?.dispose();

    this.shellGeo.dispose();
    this.shellMatAp.dispose();
    this.shellMatHe.dispose();
    this.shellMatEnemy.dispose();
    this.sparkGeo.dispose();
    this.smokeGeo.dispose();
    this.sparkMat.dispose();
    this.fireMat.dispose();
    this.darkSmokeMat.dispose();
    this.tacticSmokeMat.dispose();

    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
