// SKYPORT08
import {field,groundPlanner} from './SkyportMaps.mjs';
import {Footwork} from './SkyportMotion.mjs';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  buildArenaMap,
  type AabbCollider,
  type JumpPad,
  type PortalNode,
  type RampSurface,
} from './arena';
import { audioEngine } from './audio';
import { createCombatEntity, type CombatEntity } from './entities';
import { createArenaMaterials, type ArenaMaterials } from './materials';
import {
  EXTRACTION_CONFIG,
  MAP_EXTRACTION_BLUEPRINTS,
  createInitialLootStates,
  rollLootReward,
} from './extractionData';
import {
  BUY_CATALOG,
  ECONOMY,
  GRENADES,
  KNIFE_HEAVY,
  WEAPONS,
  type BuyItemId,
  type CrouchBinding,
  type DamagePopup,
  type ExtractionSummary,
  type ExtractionZoneDef,
  type GameMode,
  type GrenadeType,
  type HudSnapshot,
  type KillFeedEntry,
  type LobbyStats,
  type LootCrateState,
  type LootItem,
  type LootTier,
  type MapId,
  type QualityPreset,
  type RadarBlip,
  type RadarBox,
  type ScoreboardRow,
  type TeamChoice,
  type TeamId,
  type WeaponKey,
  type WeaponSlot,
} from './types';
import { WeaponController, type WeaponStepCallbacks } from './combat/WeaponController';
import {
  computeMoveInaccuracyFactor,
  createSeededRng,
  legacySpreadToRadians,
  ndcOffsetToRadians,
  resolveArmorDamage,
  sampleAngularDiskSpread,
  spreadRadToScreenPx,
  type SurfaceMaterial,
} from '../shared/combat';
import { createWeaponRig, type HeldViewItem } from './weapons';

// Pre-allocated math scratch objects for zero-GC animation loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _aimEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _aimDir = new THREE.Vector3();
const _eyeOrigin = new THREE.Vector3();
const _muzzleLogic = new THREE.Vector3();
const _muzzleProj = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _trajDummy = new THREE.Object3D();

const GRENADE_GRAVITY = 19.5;
const TRAJ_STEPS = 34;
const TRAJ_BEADS = 28;
const MAX_TRACERS = 16;
const MAX_TRANSIENT_IMPACTS = 128;
const MAX_DECAL_IMPACTS = 48;

interface TracerEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface ImpactEffect {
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

interface WorldDamagePopup {
  id: number;
  pos: THREE.Vector3;
  amount: number;
  armorAbsorbed?: number;
  isHead: boolean;
  isKill: boolean;
  life: number;
  maxLife: number;
}

interface ActiveGrenade {
  type: GrenadeType;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  isLocalThrower: boolean;
  throwerName: string;
  bounces: number;
}

interface SmokeCloud {
  group: THREE.Group;
  center: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
  mat: THREE.MeshToonMaterial;
}

interface FireZone {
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

interface FlashBurst {
  light: THREE.PointLight;
  life: number;
}

interface LootCrateVisual {
  state: LootCrateState;
  group: THREE.Group;
  lid: THREE.Mesh;
  marker: THREE.Mesh;
  beamMesh?: THREE.Mesh;
  beamMat?: THREE.MeshBasicMaterial;
  openAnim: number;
  beamLife: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

function detectSoftwareWebGL(): boolean {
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

function createInitialAmmo(): Record<WeaponKey, number> {
  return {
    usps: WEAPONS.usps.magSize,
    glock: WEAPONS.glock.magSize,
    deagle: WEAPONS.deagle.magSize,
    mp9: WEAPONS.mp9.magSize,
    nova: WEAPONS.nova.magSize,
    p90: WEAPONS.p90.magSize,
    m4a1s: WEAPONS.m4a1s.magSize,
    ak47: WEAPONS.ak47.magSize,
    negev: WEAPONS.negev.magSize,
    awp: WEAPONS.awp.magSize,
    knife: 0,
  };
}

function createInitialReserve(): Record<WeaponKey, number> {
  return {
    usps: WEAPONS.usps.maxReserve,
    glock: WEAPONS.glock.maxReserve,
    deagle: WEAPONS.deagle.maxReserve,
    mp9: WEAPONS.mp9.maxReserve,
    nova: WEAPONS.nova.maxReserve,
    p90: WEAPONS.p90.maxReserve,
    m4a1s: WEAPONS.m4a1s.maxReserve,
    ak47: WEAPONS.ak47.maxReserve,
    negev: WEAPONS.negev.maxReserve,
    awp: WEAPONS.awp.maxReserve,
    knife: 0,
  };
}

export class CSGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private viewmodelScene!: THREE.Scene;
  private viewmodelCamera!: THREE.PerspectiveCamera;
  private vmSunLight!: THREE.DirectionalLight;
  private vmHemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private mats: ArenaMaterials | null = null;
  private arenaDispose: (() => void) | null = null;
  private weaponRig: ReturnType<typeof createWeaponRig> | null = null;
  private wallMeshes: THREE.Object3D[] = [];
  private colliders: AabbCollider[] = [];
  private ramps: RampSurface[] = [];
  private jumpPads: JumpPad[] = [];
  private portals: PortalNode[] = [];
  private animatedProps: THREE.Object3D[] = [];
  private radarWalls: RadarBox[] = [];
  private spawnPoints: Array<{ pos: THREE.Vector3; yaw: number; team: TeamId }> = [];
  private mapId: MapId = 'dust2';
  private gameMode: GameMode = 'tdm';
  private ctScore = 0;
  private tScore = 0;
  private teamWinner: TeamId | null = null;

  private entities = new Map<string, CombatEntity>();
  private hitboxes: THREE.Mesh[] = [];
  private tracers: TracerEffect[] = [];
  private impacts: ImpactEffect[] = [];
  private shellCasings: ShellCasing[] = [];
  private activeGrenades: ActiveGrenade[] = [];
  private smokeClouds: SmokeCloud[] = [];
  private fireZones: FireZone[] = [];
  private flashBursts: FlashBurst[] = [];

  // AAA knife combat & tactile camera motion state
  private knifeComboIndex = 0;
  private knifeNextAttackAt = 0;
  private fovImpulse = 0;
  private cameraRoll = 0;
  private footwork = new Footwork();
  private reducedMotion08 = typeof matchMedia!=='undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private planner08?: ReturnType<typeof groundPlanner>;
  private landingDip = 0;
  private wasOnGround = true;
  private prevVelY = 0;

  // Extraction ("搜/打/撤") state & 3D visuals
  private extractionRoot: THREE.Group | null = null;
  private extractionGeos: THREE.BufferGeometry[] = [];
  private extractionMats: THREE.Material[] = [];
  private lootCrates: LootCrateVisual[] = [];
  private extractionZones: ExtractionZoneDef[] = [];
  private stormMesh: THREE.Mesh | null = null;
  private raidTimeLeft: number = EXTRACTION_CONFIG.RAID_DURATION_SEC;
  private stormRadius: number = field(this.mapId).storm;
  private stormTickAccum = 0;
  private inStorm = false;
  private backpackItems: LootItem[] = [];
  private backpackValue = 0;
  private raidKills = 0;
  private stashTotal = 0;
  private nearbyCrate: LootCrateVisual | null = null;
  private extractProgress = 0;
  private extractZoneName: string | null = null;
  private extractTickSoundAccum = 0;
  private extractionSummary: ExtractionSummary | null = null;
  private dropBagSeq = 1;

  private raycaster = new THREE.Raycaster();
  private tracerGeo = new THREE.CylinderGeometry(0.011, 0.011, 1, 5);
  private shellGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.032, 6);
  private shellMat = new THREE.MeshStandardMaterial({
    color: 0xf4c753,
    roughness: 0.28,
    metalness: 0.88,
  });
  private sparkGeo = new THREE.CylinderGeometry(0.014, 0.004, 0.24, 5);
  private impactRingGeo = new THREE.RingGeometry(0.06, 0.14, 20);
  private dustPuffGeo = new THREE.SphereGeometry(0.12, 7, 6);
  private sparkMat = new THREE.MeshBasicMaterial({
    color: 0xffe46b,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private decalGeo = new THREE.CircleGeometry(0.065, 10);
  private decalMat = new THREE.MeshBasicMaterial({
    color: 0x1a1715,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  private grenadeGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.17, 10);
  private smokePuffGeo = new THREE.SphereGeometry(1.75, 10, 8);
  private fireDiscGeo = new THREE.CircleGeometry(3.6, 20);
  private flameGeo = new THREE.ConeGeometry(0.45, 1.35, 6);
  private fireDiscMat = new THREE.MeshBasicMaterial({
    color: 0xff5a1f,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  private flameMat = new THREE.MeshBasicMaterial({
    color: 0xff9a2e,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Pre-allocated vivid 3D beaded grenade parabolic trajectory preview + landing beacon & bounce ring
  private trajectoryPositions = new Float32Array(TRAJ_STEPS * 3);
  private trajectoryGeo = new THREE.BufferGeometry();
  private trajectoryMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.92,
  });
  private trajectoryLine!: THREE.Line;
  private trajectoryBeadGeo = new THREE.SphereGeometry(0.078, 8, 8);
  private trajectoryBeadMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  private trajectoryBeads!: THREE.InstancedMesh;
  private landingRingGeo = new THREE.RingGeometry(0.22, 0.42, 24);
  private landingRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  private landingRing!: THREE.Mesh;
  private landingOuterRingGeo = new THREE.RingGeometry(1.05, 1.24, 32);
  private landingOuterRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private landingOuterRing!: THREE.Mesh;
  private landingBeaconGeo = new THREE.CylinderGeometry(0.04, 0.14, 1.45, 10, 1, true);
  private landingBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  private landingBeacon!: THREE.Mesh;
  private bounceRingGeo = new THREE.RingGeometry(0.14, 0.28, 16);
  private bounceRingMat = new THREE.MeshBasicMaterial({
    color: 0xfff5c0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  private bounceRing!: THREE.Mesh;

  // Local player state
  private player = {
    id: '',
    name: 'Operator',
    team: 'CT' as TeamId,
    preferredTeam: 'auto' as TeamChoice,
    roomId: 'dust2-public',
    pos: new THREE.Vector3(0, 0, 36),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    hp: 100,
    armor: 0,
    hasHelmet: false,
    score: 0,
    killStreak: 0,
    alive: true,
    onGround: false,
    crouching: false,
    eyeHeight: 1.58,
    kills: 0,
    deaths: 0,
    headshots: 0,
    respawnEndsAt: 0,
  };

  private loadout = {
    activeSlot: 2 as WeaponSlot,
    previousSlot: 3 as WeaponSlot,
    primaryWeapon: null as WeaponKey | null,
    secondaryWeapon: 'usps' as WeaponKey,
    activeGrenade: 'smoke' as GrenadeType,
    grenades: { smoke: 0, flash: 0, molotov: 0 } as Record<GrenadeType, number>,
    grenadeCharging: 'none' as 'none' | 'high' | 'low',
    ammo: createInitialAmmo(),
    reserve: createInitialReserve(),
    reloading: false,
    reloadTimer: 0,
    reloadStartAt: 0,
    reloadDurationMs: 1,
    lastShotAt: 0,
    sprayIndex: 0,
    equipOffset: 0,
    scopeLevel: 0 as 0 | 1 | 2,
    inspectTimer: 0,
  };

  // Controls & visual feedback
  private readonly isFirefox =
    typeof navigator !== 'undefined' && /firefox/i.test(navigator.userAgent);
  private crouchBinding: CrouchBinding = 'ctrl-hold';
  private toggleCrouched = false;
  private lastFirefoxCtrlHintAt = 0;
  private keys: Record<string, boolean> = {};
  private mouseDown = false;
  private dragLooking = false;
  private pointerLocked = false;
  private playMode: 'lobby' | 'playing' = 'lobby';
  private buyMenuOpen = false;
  private buyMessage: string | null = null;
  private buyMessageTimer = 0;
  private streakBanner: string | null = null;
  private streakBannerTimer = 0;
  private dragLookFallback = false;
  private quality: QualityPreset = 'auto';
  private sensitivity = 0.0022;
  private weaponCtrl = new WeaponController();
  private shotSeq = 1;
  private pendingShots = new Map<
    string,
    { targetId: string; hitPos: THREE.Vector3; isHead: boolean; sentAt: number }
  >();
  private userAdjustedBots = false;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private visualPunchPitch = 0;
  private visualPunchYaw = 0;
  private currentSpreadRad = 0.005;
  private crosshairSpreadPx = 6;
  private hitmarker: 'none' | 'body' | 'head' | 'kill' = 'none';
  private hitmarkerTimer = 0;
  private worldPopups: WorldDamagePopup[] = [];
  private popupSeq = 1;
  private damageFlash = 0;
  private flashBlind = 0;
  private portalFlash = 0;
  private burningTimer = 0;
  private jumpPadCooldown = 0;
  private portalCooldown = 0;
  private footstepAccum = 0;
  private lobbyAngle = 0.6;

  // Network state
  private ws: WebSocket | null = null;
  private connected = false;
  private pingMs = 0;
  private roomPlayerCount = 1;
  private lobbyStats: LobbyStats = {
    total: 0,
    list: [
      {
        roomId: 'dust2-public',
        mapId: 'dust2',
        gameMode: 'tdm',
        botCount: 3,
        ctCount: 0,
        tCount: 0,
        count: 0,
        max: 16,
      },
    ],
  };
  private killFeed: KillFeedEntry[] = [];
  private serverError: string | null = null;
  private webglError: string | null = null;
  private botSeq = 1;

  // Loop & timers
  private disposed = false;
  private frameId = 0;
  private lastTickMs = performance.now();
  private fpsFrames = 0;
  private fpsWindowStart = performance.now();
  private currentFps = 60;
  private lastHudPush = 0;
  private pingInterval = 0;
  private syncInterval = 0;
  private reconnectTimer = 0;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.crouchBinding = this.loadInitialCrouchBinding();
    this.stashTotal = this.loadStashTotal();
    this.initRendererAndScene();
    this.bindEvents();
    this.connectWebSocket();
    // Spawn 2 enemy bots + 1 allied bot by default for immediate action (not a manual override)
    this.addBot('T', false);
    this.addBot('T', false);
    this.addBot('CT', false);
    this.emitHud(true);
    this.startLoop();
  }

  private loadStashTotal(): number {
    try {
      const raw = Number(window.localStorage.getItem(EXTRACTION_CONFIG.STASH_STORAGE_KEY) || '0');
      return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0;
    } catch {
      return 0;
    }
  }

  private saveStashTotal(val: number) {
    this.stashTotal = Math.max(0, Math.floor(val));
    try {
      window.localStorage.setItem(EXTRACTION_CONFIG.STASH_STORAGE_KEY, String(this.stashTotal));
    } catch {
      // Ignore storage errors
    }
  }

  private loadInitialCrouchBinding(): CrouchBinding {
    try {
      const saved = window.localStorage.getItem('csweb_crouch_binding');
      if (saved === 'c-toggle' || saved === 'c-hold' || saved === 'ctrl-hold') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return this.isFirefox ? 'c-toggle' : 'ctrl-hold';
  }

  public setCrouchBinding(mode: CrouchBinding) {
    this.crouchBinding = mode;
    this.toggleCrouched = false;
    try {
      window.localStorage.setItem('csweb_crouch_binding', mode);
    } catch {
      // Ignore storage access errors
    }
    this.emitHud(true);
  }

  private initRendererAndScene() {
    this.isSoftwareGl = detectSoftwareWebGL();
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      this.webglError = 'WebGL 2 rendering context is unavailable on this browser.';
      this.emitHud(true);
      return;
    }

    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.outline = 'none';
    this.container.innerHTML = '';
    this.container.appendChild(canvas);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.autoClear = false;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(75, w / Math.max(1, h), 0.12, 360);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Dedicated viewmodel pass with 58deg natural FPS FOV & RoomEnvironment IBL for crisp PBR guns
    this.viewmodelScene = new THREE.Scene();
    this.viewmodelCamera = new THREE.PerspectiveCamera(58, w / Math.max(1, h), 0.03, 10);
    this.viewmodelScene.add(this.viewmodelCamera);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    this.viewmodelScene.environment = this.envTexture;
    pmrem.dispose();

    // Warm sunlit Miyazaki / Windpost 3-point lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xd4f0ff, 0x7ea162, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff4d6, 2.05);
    this.sunLight.position.set(48, 72, 34);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.camera.near = 12;
    this.sunLight.shadow.camera.far = 170;
    const d = 98;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.028;
    this.scene.add(this.sunLight);

    this.rimLight = new THREE.DirectionalLight(0xffe6b3, 0.56);
    this.rimLight.position.set(-42, 34, -46);
    this.scene.add(this.rimLight);

    // Synced warm Windpost lighting for dedicated PBR viewmodel scene
    this.vmHemiLight = new THREE.HemisphereLight(0xdcf2ff, 0x8d7b5e, 1.12);
    this.viewmodelScene.add(this.vmHemiLight);
    this.vmSunLight = new THREE.DirectionalLight(0xfff6dc, 1.85);
    this.vmSunLight.position.set(2.2, 3.8, 2.4);
    this.viewmodelScene.add(this.vmSunLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = createArenaMaterials(maxAniso);

    // Pre-allocate vivid 3D beaded grenade trajectory preview objects
    this.trajectoryGeo.setAttribute('position', new THREE.BufferAttribute(this.trajectoryPositions, 3));
    this.trajectoryLine = new THREE.Line(this.trajectoryGeo, this.trajectoryMat);
    this.trajectoryLine.visible = false;
    this.trajectoryLine.frustumCulled = false;
    this.scene.add(this.trajectoryLine);

    this.trajectoryBeads = new THREE.InstancedMesh(
      this.trajectoryBeadGeo,
      this.trajectoryBeadMat,
      TRAJ_BEADS
    );
    this.trajectoryBeads.visible = false;
    this.trajectoryBeads.frustumCulled = false;
    this.scene.add(this.trajectoryBeads);

    this.landingRing = new THREE.Mesh(this.landingRingGeo, this.landingRingMat);
    this.landingRing.rotation.x = -Math.PI / 2;
    this.landingRing.visible = false;
    this.scene.add(this.landingRing);

    this.landingOuterRing = new THREE.Mesh(this.landingOuterRingGeo, this.landingOuterRingMat);
    this.landingOuterRing.rotation.x = -Math.PI / 2;
    this.landingOuterRing.visible = false;
    this.scene.add(this.landingOuterRing);

    this.landingBeacon = new THREE.Mesh(this.landingBeaconGeo, this.landingBeaconMat);
    this.landingBeacon.visible = false;
    this.scene.add(this.landingBeacon);

    this.bounceRing = new THREE.Mesh(this.bounceRingGeo, this.bounceRingMat);
    this.bounceRing.visible = false;
    this.scene.add(this.bounceRing);

    this.buildCurrentMap('dust2');

    this.weaponRig = createWeaponRig(this.viewmodelCamera, this.mats);
    this.weaponRig.setHeldItem('usps');
    this.weaponRig.pivot.visible = false;

    this.applyQuality('4k');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
      this.renderer.compile(this.viewmodelScene, this.viewmodelCamera);
    }
  }

  private pickSpawnForTeam(team?: TeamId | 'BOT'): { pos: THREE.Vector3; yaw: number } {
    const pool =
      this.gameMode === 'tdm' && (team === 'CT' || team === 'T')
        ? this.spawnPoints.filter((s) => s.team === team)
        : this.spawnPoints;
    const list = pool.length > 0 ? pool : this.spawnPoints;
    return list[Math.floor(Math.random() * list.length)] ?? { pos: new THREE.Vector3(0, 0, 36), yaw: 0 };
  }

  private buildCurrentMap(mapId: MapId) {
    if (!this.scene || !this.mats) return;
    this.mapId = mapId;
    this.clearTacticalEffects();
    this.arenaDispose?.();

    const arena = buildArenaMap(this.scene, this.mats, mapId);
    this.wallMeshes = arena.wallMeshes;
    this.colliders = arena.colliders;
    this.ramps = arena.ramps;
    this.jumpPads = arena.jumpPads;
    this.portals = arena.portals;
    this.animatedProps = arena.animatedProps;
    this.radarWalls = arena.radarWalls;
    this.spawnPoints = arena.spawnPoints;
    this.footwork.reset(); this.planner08=groundPlanner(mapId,arena.colliders,arena.ramps);
    this.arenaDispose = arena.dispose;

    this.scene.background = new THREE.Color(arena.skyColor);
    this.scene.fog = new THREE.FogExp2(arena.fogColor, arena.fogDensity);
    this.sunLight.color.setHex(arena.sunColor);
    this.sunLight.intensity = arena.sunIntensity;
    this.hemiLight.color.setHex(arena.hemiSky);
    this.hemiLight.groundColor.setHex(arena.hemiGround);
    this.vmSunLight?.color.setHex(arena.sunColor);
    this.vmHemiLight?.color.setHex(arena.hemiSky);
    this.vmHemiLight?.groundColor.setHex(arena.hemiGround);

    const pSpawn = this.pickSpawnForTeam(this.player.team);
    this.player.pos.copy(this.findSafePosition(pSpawn.pos.x, pSpawn.pos.y, pSpawn.pos.z));
    this.player.yaw = pSpawn.yaw;
    this.player.vel.set(0, 0, 0);

    this.entities.forEach((ent) => {
      if (!ent.isBot) return;
      const sp = this.pickSpawnForTeam(ent.team);
      const safe = this.findSafePosition(
        sp.pos.x + (Math.random() - 0.5) * 2.6,
        0,
        sp.pos.z + (Math.random() - 0.5) * 2.6,
        0.66
      );
      ent.pos.copy(safe);
      ent.targetPos.copy(ent.pos);
      ent.group.position.copy(ent.pos);
    });

    this.rebuildExtractionObjects();
  }

  private clearExtractionObjects() {
    if (this.extractionRoot) {
      this.scene?.remove(this.extractionRoot);
      this.extractionRoot = null;
    }
    this.extractionGeos.forEach((g) => g.dispose());
    this.extractionGeos = [];
    this.extractionMats.forEach((m) => m.dispose());
    this.extractionMats = [];
    this.lootCrates = [];
    this.extractionZones = [];
    this.stormMesh = null;
    this.nearbyCrate = null;
    this.extractProgress = 0;
    this.extractZoneName = null;
  }

  private buildLootCrateMesh(state: LootCrateState): LootCrateVisual {
    const mats = this.mats!;
    const group = new THREE.Group();
    group.position.set(state.x, state.y, state.z);

    const tierMat =
      state.tier === 3 ? mats.lootEpic : state.tier === 2 ? mats.lootRare : mats.lootCommon;
    const w = state.isDropBag ? 0.68 : 0.96;
    const h = state.isDropBag ? 0.42 : 0.56;
    const d = state.isDropBag ? 0.56 : 0.72;

    const baseGeo = new THREE.BoxGeometry(w, h, d);
    this.extractionGeos.push(baseGeo);
    const base = new THREE.Mesh(baseGeo, tierMat);
    base.position.y = h / 2;
    base.castShadow = !this.isSoftwareGl;
    const baseShell = new THREE.Mesh(baseGeo, mats.inkOutlineMat);
    baseShell.scale.setScalar(1.06);
    base.add(baseShell);

    const lidGeo = new THREE.BoxGeometry(w + 0.05, 0.14, d + 0.05);
    this.extractionGeos.push(lidGeo);
    const lid = new THREE.Mesh(lidGeo, mats.crateTrim);
    lid.position.set(0, h + 0.06, 0);

    const claspGeo = new THREE.BoxGeometry(0.18, 0.16, 0.08);
    this.extractionGeos.push(claspGeo);
    const clasp = new THREE.Mesh(claspGeo, mats.gunGold);
    clasp.position.set(0, h - 0.02, d / 2 + 0.03);

    // Floating glowing Ghibli diamond marker so players can spot unopened loot from afar
    const markerColor = state.tier === 3 ? 0xfbbf24 : state.tier === 2 ? 0x60a5fa : 0x6ee7b7;
    const markerGeo = new THREE.OctahedronGeometry(state.tier === 3 ? 0.24 : 0.18, 0);
    this.extractionGeos.push(markerGeo);
    const markerMat = new THREE.MeshBasicMaterial({ color: markerColor });
    this.extractionMats.push(markerMat);
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.position.y = h + 0.68;

    // Luminous AAA treasure light pillar that flares upward when the crate is opened
    const beamGeo = new THREE.CylinderGeometry(0.16, 0.42, 4.2, 12, 1, true);
    this.extractionGeos.push(beamGeo);
    const beamMat = new THREE.MeshBasicMaterial({
      color: markerColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.extractionMats.push(beamMat);
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.y = h + 2.05;
    beamMesh.visible = false;

    group.add(base, lid, clasp, marker, beamMesh);
    if (state.opened) {
      lid.rotation.x = -1.18;
      lid.position.set(0, h + 0.24, -d * 0.35);
      marker.visible = false;
    }

    this.extractionRoot?.add(group);
    return {
      state,
      group,
      lid,
      marker,
      beamMesh,
      beamMat,
      openAnim: state.opened ? 1 : 0,
      beamLife: 0,
    };
  }

  private rebuildExtractionObjects(openedIds?: string[]) {
    this.clearExtractionObjects();
    if (this.gameMode !== 'extraction' || !this.scene || !this.mats) return;

    const root = new THREE.Group();
    root.name = 'ExtractionObjects';
    this.scene.add(root);
    this.extractionRoot = root;

    const openedSet = new Set(openedIds || []);
    const bp = MAP_EXTRACTION_BLUEPRINTS[this.mapId] ?? MAP_EXTRACTION_BLUEPRINTS.dust2;
    this.extractionZones = bp.extractionZones.map((z) => ({ ...z }));

    const initialCrates = createInitialLootStates(this.mapId);
    for (const c of initialCrates) {
      if (openedSet.has(c.id)) c.opened = true;
      this.lootCrates.push(this.buildLootCrateMesh(c));
    }

    // Glowing emerald Ghibli extraction beacon pillars
    const pillarGeo = new THREE.CylinderGeometry(2.7, 3.1, 24, 18, 1, true);
    const ringGeo = new THREE.RingGeometry(2.6, 3.3, 24);
    this.extractionGeos.push(pillarGeo, ringGeo);

    for (const ez of this.extractionZones) {
      const zGroup = new THREE.Group();
      zGroup.position.set(ez.x, ez.y, ez.z);

      const pillar = new THREE.Mesh(pillarGeo, this.mats.extractGlow);
      pillar.position.y = 12;

      const ring = new THREE.Mesh(ringGeo, this.mats.extractGlow);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;

      zGroup.add(pillar, ring);
      root.add(zGroup);
    }

    // Shrinking wind-storm boundary cylinder (吃鸡缩圈风墙)
    const stormGeo = new THREE.CylinderGeometry(1, 1, 28, 36, 1, true);
    const stormMat = new THREE.MeshBasicMaterial({
      color: 0x6366f1,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.extractionGeos.push(stormGeo);
    this.extractionMats.push(stormMat);
    const storm = new THREE.Mesh(stormGeo, stormMat);
    storm.position.set(0, 14, 0);
    storm.scale.set(this.stormRadius, 1, this.stormRadius);
    root.add(storm);
    this.stormMesh = storm;
  }

  private spawnDropBagAt(pos: THREE.Vector3, label: string, tier: LootTier = 2) {
    if (this.gameMode !== 'extraction' || !this.extractionRoot || !this.mats) return;
    if (this.lootCrates.length >= 26) return;
    const state: LootCrateState = {
      id: `drop-${Date.now()}-${this.dropBagSeq++}`,
      x: THREE.MathUtils.clamp(pos.x, -field(this.mapId).limitX, field(this.mapId).limitX),
      y: Math.max(0, pos.y),
      z: THREE.MathUtils.clamp(pos.z, -field(this.mapId).limitZ, field(this.mapId).limitZ),
      tier,
      opened: false,
      label,
      isDropBag: true,
    };
    this.lootCrates.push(this.buildLootCrateMesh(state));
  }

  private markCrateOpenedVisual(crateId: string) {
    const found = this.lootCrates.find((c) => c.state.id === crateId);
    if (!found || found.state.opened) return;
    found.state.opened = true;
    found.marker.visible = false;
    found.beamLife = 1.25;
    if (found.beamMesh) found.beamMesh.visible = true;

    const burstCol = found.state.tier === 3 ? 0xfbbf24 : found.state.tier === 2 ? 0x60a5fa : 0x6ee7b7;
    const h = found.state.isDropBag ? 0.42 : 0.56;
    this.spawnRadialBurst(
      new THREE.Vector3(found.state.x, found.state.y + h + 0.15, found.state.z),
      burstCol,
      2,
      found.state.tier === 3 ? 12 : 8,
      1.7,
      5.8
    );
  }

  public interactLoot() {
    if (
      this.gameMode !== 'extraction' ||
      this.playMode !== 'playing' ||
      !this.player.alive ||
      this.buyMenuOpen ||
      this.extractionSummary
    ) {
      return;
    }
    const crate = this.nearbyCrate;
    if (!crate || crate.state.opened) return;

    this.markCrateOpenedVisual(crate.state.id);
    if (!crate.state.isDropBag) {
      this.sendWs({ type: 'lootCrate', crateId: crate.state.id });
    }

    const rolled = rollLootReward(crate.state.tier);
    const notes: string[] = [];
    for (const item of rolled) {
      if (item.kind === 'weapon' && item.weaponKey) {
        const wKey = item.weaponKey;
        const spec = WEAPONS[wKey];
        this.loadout.ammo[wKey] = spec.magSize;
        this.loadout.reserve[wKey] = spec.maxReserve;
        if (spec.slot === 1) {
          this.loadout.primaryWeapon = wKey;
          this.switchSlot(1);
        } else if (spec.slot === 2) {
          this.loadout.secondaryWeapon = wKey;
        }
        notes.push(`装备 ${item.name}`);
      } else if (item.kind === 'medkit') {
        this.player.hp = Math.min(100, this.player.hp + 45);
        notes.push('生命 +45');
      } else if (item.kind === 'armor') {
        this.player.armor = Math.min(100, this.player.armor + (crate.state.tier === 3 ? 100 : 50));
        if (crate.state.tier >= 2) this.player.hasHelmet = true;
        notes.push('护甲补充');
      } else if (item.kind === 'grenade') {
        const gTypes: GrenadeType[] = ['smoke', 'flash', 'molotov'];
        const pick = gTypes[Math.floor(Math.random() * gTypes.length)];
        this.loadout.grenades[pick] = Math.min(GRENADES[pick].maxCarry, this.loadout.grenades[pick] + 1);
        notes.push(`+1 ${GRENADES[pick].name}`);
      } else {
        this.backpackItems = [item, ...this.backpackItems].slice(0, 14);
        this.backpackValue += item.value;
        notes.push(`${item.name} (+${item.value})`);
      }
    }

    audioEngine.playLootPickup(crate.state.tier);
    this.showBuyMessage(`搜获：${notes.join(' · ')}`);
    this.emitHud(true);
  }

  public restartExtractionRaid() {
    this.extractionSummary = null;
    this.backpackItems = [];
    this.backpackValue = 0;
    this.raidKills = 0;
    this.extractProgress = 0;
    this.extractZoneName = null;
    this.raidTimeLeft = EXTRACTION_CONFIG.RAID_DURATION_SEC;
    this.stormRadius = field(this.mapId).storm;
    this.inStorm = false;

    this.rebuildExtractionObjects();
    this.sendWs({ type: 'resetRaid' });

    const sp = this.pickSpawnForTeam(this.player.team);
    this.player.pos.copy(this.findSafePosition(sp.pos.x, sp.pos.y, sp.pos.z));
    this.player.yaw = sp.yaw;
    this.resetLocalVitals();
    this.syncHeldViewModel();
    this.renderer?.domElement.focus({ preventScroll: true });
    if (!this.dragLookFallback) {
      void this.requestPointerLockSafe();
    }
    this.emitHud(true);
  }

  public setMap(mapId: MapId) {
    if (this.mapId === mapId) return;
    this.buildCurrentMap(mapId);
    this.emitHud(true);
  }

  public setGameMode(mode: GameMode) {
    if (this.gameMode === mode) return;
    this.gameMode = mode;
    this.ctScore = 0;
    this.tScore = 0;
    this.teamWinner = null;
    this.extractionSummary = null;
    this.rebuildExtractionObjects();
    this.emitHud(true);
  }

  public applyQuality(preset: QualityPreset) {
    this.quality = preset;
    if (!this.renderer || !this.camera || !this.sunLight) return;

    const vw = this.container.clientWidth || window.innerWidth;
    const vh = this.container.clientHeight || window.innerHeight;

    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      const swScale08 = preset === 'auto' ? Math.min(1,800/vw,480/vh) : 1;
      this.renderer.setSize(Math.round(vw*swScale08),Math.round(vh*swScale08),false);
    } else if (preset === 'auto') {
      // Auto quality: native aspect capped at 1920x1080 with lightweight 1024^2 shadows for smooth 60fps
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rawW = Math.round(vw * dpr);
      const rawH = Math.round(vh * dpr);
      const scale = Math.min(1, 1920 / Math.max(1, rawW), 1080 / Math.max(1, rawH));
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(Math.max(640, Math.round(rawW * scale)), Math.max(360, Math.round(rawH * scale)), false);
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else if (preset === '4k') {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(3840, 2160, false);
      this.sunLight.shadow.mapSize.set(4096, 4096);
    } else if (preset === '1080p') {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(1920, 1080, false);
      this.sunLight.shadow.mapSize.set(2048, 2048);
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setSize(vw, vh, false);
      this.sunLight.shadow.mapSize.set(2048, 2048);
    }

    const aspect = vw / Math.max(1, vh);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (this.viewmodelCamera) {
      this.viewmodelCamera.aspect = aspect;
      this.viewmodelCamera.updateProjectionMatrix();
    }

    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }

    this.emitHud(true);
  }

  public setSensitivity(val: number) {
    this.sensitivity = THREE.MathUtils.clamp(val, 0.0006, 0.006);
  }

  public setMuted(muted: boolean) {
    audioEngine.setMuted(muted);
  }

  private async lockBrowserShortcuts() {
    try {
      if (window.self === window.top && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      // Fullscreen may be declined or restricted
    }
    try {
      const kb = (
        navigator as Navigator & {
          keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void };
        }
      ).keyboard;
      await kb?.lock?.([
        'KeyW',
        'KeyA',
        'KeyS',
        'KeyD',
        'KeyR',
        'KeyB',
        'KeyC',
        'KeyF',
        'KeyQ',
        'ControlLeft',
        'ControlRight',
        'ShiftLeft',
        'Space',
        'Tab',
      ]);
    } catch {
      // Keyboard Lock API is Chromium-only in fullscreen
    }
  }

  private unlockBrowserShortcuts() {
    try {
      const kb = (
        navigator as Navigator & {
          keyboard?: { unlock?: () => void };
        }
      ).keyboard;
      kb?.unlock?.();
    } catch {
      // Ignore unlock errors
    }
  }

  public async deploy(
    playerName: string,
    roomId: string,
    quality: QualityPreset,
    mapId: MapId,
    gameMode: GameMode,
    teamChoice: TeamChoice
  ) {
    audioEngine.unlock();
    this.serverError = null;
    this.player.name = playerName.trim().slice(0, 16) || 'Operator';
    const targetRoom = roomId.trim().slice(0, 24).toLowerCase() || 'dust2-public';
    this.player.roomId = targetRoom;
    this.player.preferredTeam = teamChoice;
    this.gameMode = gameMode;
    this.buyMenuOpen = false;

    if (teamChoice === 'CT' || teamChoice === 'T') {
      this.player.team = teamChoice;
    }

    if (mapId !== this.mapId) {
      this.buildCurrentMap(mapId);
    }
    if (quality !== this.quality) {
      this.applyQuality(quality);
    }

    // Prepare Extraction mode fresh raid state (respect user's explicit bot count choice!)
    this.extractionSummary = null;
    this.extractProgress = 0;
    this.extractZoneName = null;
    if (this.gameMode === 'extraction') {
      this.backpackItems = [];
      this.backpackValue = 0;
      this.raidKills = 0;
      this.raidTimeLeft = EXTRACTION_CONFIG.RAID_DURATION_SEC;
      this.stormRadius = field(this.mapId).storm;
      this.inStorm = false;
      this.rebuildExtractionObjects();
      if (!this.userAdjustedBots) {
        const curBots = this.getBotCount();
        if (curBots < 4) {
          this.syncRoomBotCount(4);
        }
      }
    } else {
      this.clearExtractionObjects();
    }

    // Place at safe spawn locally (will reconcile with server joined message)
    const sp = this.pickSpawnForTeam(this.player.team);
    this.player.pos.copy(this.findSafePosition(sp.pos.x, sp.pos.y, sp.pos.z));
    this.player.yaw = sp.yaw;
    this.player.vel.set(0, 0, 0);

    this.sendWs({
      type: 'join',
      roomId: targetRoom,
      name: this.player.name,
      mapId: this.mapId,
      gameMode: this.gameMode,
      team: teamChoice,
      botCount: this.getBotCount(),
    });

    this.playMode = 'playing';
    this.toggleCrouched = false;
    this.weaponCtrl.clearInputs(false);
    this.syncHeldViewModel();
    this.renderer?.domElement.focus({ preventScroll: true });

    await this.lockBrowserShortcuts();
    await this.requestPointerLockSafe();
    this.emitHud(true);
  }

  public async requestPointerLockSafe() {
    if (!this.renderer) return;
    const canvas = this.renderer.domElement;
    try {
      const req = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (req && typeof req.then === 'function') {
        await req;
      }
      this.dragLookFallback = false;
    } catch {
      this.dragLookFallback = true;
    }
    this.emitHud(true);
  }

  public returnToLobby() {
    this.playMode = 'lobby';
    this.buyMenuOpen = false;
    this.toggleCrouched = false;
    this.mouseDown = false;
    this.dragLooking = false;
    this.weaponCtrl.clearInputs(true);
    this.loadout.reloading = false;
    this.loadout.grenadeCharging = 'none';
    this.hideTrajectory();
    this.setScopeLevel(0, false);
    this.keys = {};
    this.unlockBrowserShortcuts();
    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
    if (this.weaponRig) {
      this.weaponRig.pivot.visible = false;
    }
    this.emitHud(true);
  }

  // ==================== Economy & Buy Menu ====================
  public openBuyMenu() {
    if (this.playMode !== 'playing' || this.buyMenuOpen) return;
    this.buyMenuOpen = true;
    this.mouseDown = false;
    this.dragLooking = false;
    this.weaponCtrl.clearInputs(false);
    this.loadout.grenadeCharging = 'none';
    this.hideTrajectory();
    this.setScopeLevel(0, false);
    this.keys = {};
    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud(true);
  }

  public closeBuyMenu() {
    if (!this.buyMenuOpen) return;
    this.buyMenuOpen = false;
    this.emitHud(true);
    this.renderer?.domElement.focus({ preventScroll: true });
    if (this.playMode === 'playing' && !this.dragLookFallback) {
      void this.requestPointerLockSafe();
    }
  }

  public toggleBuyMenu() {
    if (this.buyMenuOpen) this.closeBuyMenu();
    else this.openBuyMenu();
  }

  private showBuyMessage(msg: string) {
    this.buyMessage = msg;
    window.clearTimeout(this.buyMessageTimer);
    this.buyMessageTimer = window.setTimeout(() => {
      this.buyMessage = null;
      this.emitHud(true);
    }, 2200);
    this.emitHud(true);
  }

  private triggerStreakBanner(text: string) {
    this.streakBanner = text;
    window.clearTimeout(this.streakBannerTimer);
    this.streakBannerTimer = window.setTimeout(() => {
      this.streakBanner = null;
      this.emitHud(true);
    }, 2400);
    this.emitHud(true);
  }

  public buyItem(itemId: BuyItemId) {
    audioEngine.unlock();
    const item = BUY_CATALOG.find((c) => c.id === itemId);
    if (!item) return;

    if (!this.player.alive) {
      audioEngine.playBuy(false);
      this.showBuyMessage('阵亡等待复活期间无法购买');
      return;
    }

    if (this.player.score <= 0) {
      audioEngine.playBuy(false);
      this.showBuyMessage('当前无得分或负得分，无法购买装备，仅可使用初始手枪');
      return;
    }

    if (this.player.score < item.cost) {
      audioEngine.playBuy(false);
      this.showBuyMessage(`积分不足（需要 ${item.cost}，当前 ${this.player.score}）`);
      return;
    }

    if (itemId === 'armor' && this.player.armor >= 100 && this.player.hasHelmet) {
      audioEngine.playBuy(false);
      this.showBuyMessage('防弹衣与头盔已处于满值');
      return;
    }

    if (itemId === 'smoke' || itemId === 'flash' || itemId === 'molotov') {
      const cap = GRENADES[itemId].maxCarry;
      if (this.loadout.grenades[itemId] >= cap) {
        audioEngine.playBuy(false);
        this.showBuyMessage(`${GRENADES[itemId].name} 已达携带上限 (${cap})`);
        return;
      }
    } else if (itemId !== 'armor') {
      const spec = WEAPONS[itemId];
      const alreadyOwned =
        (spec.slot === 1 && this.loadout.primaryWeapon === itemId) ||
        (spec.slot === 2 && this.loadout.secondaryWeapon === itemId);
      if (
        alreadyOwned &&
        this.loadout.ammo[itemId] >= spec.magSize &&
        this.loadout.reserve[itemId] >= spec.maxReserve
      ) {
        audioEngine.playBuy(false);
        this.showBuyMessage(`已装备 ${spec.name} 且弹药已满`);
        return;
      }
    }

    this.player.score -= item.cost;
    this.applyPurchasedItem(itemId);
    if (this.connected) {
      this.sendWs({ type: 'buy', itemId });
    }
    audioEngine.playBuy(true);
    this.showBuyMessage(`已购买 ${item.name} (-${item.cost} 积分)`);
  }

  private applyPurchasedItem(itemId: BuyItemId) {
    if (itemId === 'armor') {
      this.player.armor = 100;
      this.player.hasHelmet = true;
      return;
    }
    if (itemId === 'smoke' || itemId === 'flash' || itemId === 'molotov') {
      this.loadout.grenades[itemId] = Math.min(
        GRENADES[itemId].maxCarry,
        this.loadout.grenades[itemId] + 1
      );
      this.loadout.activeGrenade = itemId;
      return;
    }
    const spec = WEAPONS[itemId];
    this.loadout.ammo[itemId] = spec.magSize;
    this.loadout.reserve[itemId] = spec.maxReserve;
    if (spec.slot === 1) {
      this.loadout.primaryWeapon = itemId;
      this.switchSlot(1);
    } else if (spec.slot === 2) {
      this.loadout.secondaryWeapon = itemId;
      this.switchSlot(2);
    }
  }

  // ==================== Loadout, Scope & Weapon Inspect ====================
  public getActiveWeaponKey(): WeaponKey | null {
    if (this.loadout.activeSlot === 1) return this.loadout.primaryWeapon;
    if (this.loadout.activeSlot === 2) return this.loadout.secondaryWeapon;
    if (this.loadout.activeSlot === 3) return 'knife';
    return null;
  }

  private getTotalGrenades(): number {
    return (
      this.loadout.grenades.smoke +
      this.loadout.grenades.flash +
      this.loadout.grenades.molotov
    );
  }

  private pickOwnedGrenade(preferred?: GrenadeType): GrenadeType | null {
    const order: GrenadeType[] = ['smoke', 'flash', 'molotov'];
    if (preferred && this.loadout.grenades[preferred] > 0) return preferred;
    for (const g of order) {
      if (this.loadout.grenades[g] > 0) return g;
    }
    return null;
  }

  private syncHeldViewModel() {
    if (!this.weaponRig) return;
    if (this.playMode !== 'playing' || !this.player.alive) {
      this.weaponRig.pivot.visible = false;
      return;
    }
    if (this.loadout.scopeLevel > 0) {
      this.weaponRig.pivot.visible = false;
      return;
    }
    let item: HeldViewItem = this.loadout.secondaryWeapon;
    if (this.loadout.activeSlot === 1 && this.loadout.primaryWeapon) {
      item = this.loadout.primaryWeapon;
    } else if (this.loadout.activeSlot === 2) {
      item = this.loadout.secondaryWeapon;
    } else if (this.loadout.activeSlot === 3) {
      item = 'knife';
    } else if (this.loadout.activeSlot === 4) {
      item = `grenade_${this.loadout.activeGrenade}`;
    }
    this.weaponRig.setHeldItem(item);
    this.weaponRig.pivot.visible = true;
  }

  public switchSlot(slot: WeaponSlot, specificGrenade?: GrenadeType) {
    if (slot === 1 && !this.loadout.primaryWeapon) {
      this.showBuyMessage('未持有主武器，按 B 打开战术商店购买');
      return;
    }
    if (slot === 4) {
      if (specificGrenade) {
        if (this.loadout.grenades[specificGrenade] <= 0) {
          this.showBuyMessage(`未持有${GRENADES[specificGrenade].name}，按 B 购买`);
          return;
        }
        this.loadout.activeGrenade = specificGrenade;
      } else if (this.loadout.activeSlot === 4) {
        const order: GrenadeType[] = ['smoke', 'flash', 'molotov'];
        const curIdx = order.indexOf(this.loadout.activeGrenade);
        for (let i = 1; i <= 3; i++) {
          const cand = order[(curIdx + i) % 3];
          if (this.loadout.grenades[cand] > 0) {
            this.loadout.activeGrenade = cand;
            break;
          }
        }
      } else {
        const owned = this.pickOwnedGrenade(this.loadout.activeGrenade);
        if (!owned) {
          this.showBuyMessage('未持有投掷物，按 B 购买烟雾/闪光/燃烧弹');
          return;
        }
        this.loadout.activeGrenade = owned;
      }
    }

    if (this.loadout.activeSlot !== slot) {
      this.loadout.previousSlot = this.loadout.activeSlot;
      this.loadout.activeSlot = slot;
    }

    this.loadout.reloading = false;
    this.loadout.grenadeCharging = 'none';
    this.loadout.inspectTimer = 0;
    this.loadout.sprayIndex = 0;
    this.weaponCtrl.onWeaponSwitch();
    this.hideTrajectory();
    this.setScopeLevel(0, false);
    window.clearTimeout(this.loadout.reloadTimer);
    this.loadout.equipOffset = -0.18;
    this.syncHeldViewModel();
    if (slot === 3) {
      this.weaponRig?.triggerKnifeDraw();
      audioEngine.playKnifeDraw();
    }
    this.emitHud(true);
  }

  public quickSwitch() {
    const target = this.loadout.previousSlot;
    if (target === 1 && !this.loadout.primaryWeapon) {
      this.switchSlot(this.loadout.activeSlot === 2 ? 3 : 2);
      return;
    }
    if (target === 4 && this.getTotalGrenades() === 0) {
      this.switchSlot(this.loadout.activeSlot === 2 ? 3 : 2);
      return;
    }
    this.switchSlot(target);
  }

  public inspectWeapon() {
    if (this.playMode !== 'playing' || !this.player.alive || this.loadout.scopeLevel > 0) return;
    if (this.loadout.reloading || this.loadout.grenadeCharging !== 'none') return;
    this.loadout.inspectTimer = 1.65;
  }

  public cycleScope() {
    if (!this.player.alive || this.playMode !== 'playing' || this.buyMenuOpen) return;
    const key = this.getActiveWeaponKey();
    if (!key || !WEAPONS[key].canScope || this.loadout.reloading) return;
    const next = ((this.loadout.scopeLevel + 1) % 3) as 0 | 1 | 2;
    this.setScopeLevel(next, true);
  }

  private setScopeLevel(level: 0 | 1 | 2, playSound: boolean) {
    if (this.loadout.scopeLevel === level) return;
    this.loadout.scopeLevel = level;
    if (playSound) audioEngine.playScopeZoom(level);
    this.syncHeldViewModel();
    this.emitHud(true);
  }

  // ==================== Team-Aware AI Bots (Room-Synchronized) ====================
  private getBotCount(): number {
    let count = 0;
    this.entities.forEach((e) => {
      if (e.isBot) count++;
    });
    return count;
  }

  private spawnBotLocal(forcedTeam?: TeamId) {
    if (!this.mats) return;
    const id = `bot-${this.botSeq++}`;
    const callsigns = ['Viper', 'Kestrel', 'Mantis', 'Ghost', 'Apex', 'Raptor', 'Hawk', 'Cobalt'];
    const name = `Bot_${callsigns[(this.botSeq - 2) % callsigns.length]}_${this.botSeq - 1}`;

    let botTeam: 'CT' | 'T' | 'BOT' = 'BOT';
    if (this.gameMode === 'tdm') {
      if (forcedTeam) {
        botTeam = forcedTeam;
      } else {
        let ctBots = this.player.team === 'CT' ? 1 : 0;
        let tBots = this.player.team === 'T' ? 1 : 0;
        this.entities.forEach((e) => {
          if (e.team === 'CT') ctBots++;
          else if (e.team === 'T') tBots++;
        });
        botTeam = ctBots <= tBots ? 'CT' : 'T';
      }
    }

    const ent = createCombatEntity(this.scene, this.mats, id, name, botTeam, true);
    const sp = this.pickSpawnForTeam(botTeam);
    const safe = this.findSafePosition(
      sp.pos.x + (Math.random() - 0.5) * 2.6,
      0,
      sp.pos.z + (Math.random() - 0.5) * 2.6,
      0.66
    );
    ent.pos.copy(safe);
    ent.targetPos.copy(ent.pos);
    ent.group.position.copy(ent.pos);
    this.entities.set(id, ent);
    this.hitboxes.push(ent.bodyMesh, ent.headMesh);
  }

  /** Reconcile local bot count strictly to the server room's authoritative botCount */
  private syncRoomBotCount(targetCount: number) {
    const clamped = Math.max(0, Math.min(12, Math.round(targetCount)));
    const botIds: string[] = [];
    this.entities.forEach((ent, id) => {
      if (ent.isBot) botIds.push(id);
    });
    while (botIds.length > clamped) {
      const rm = botIds.pop();
      if (rm) this.removeEntity(rm);
    }
    while (botIds.length < clamped) {
      this.spawnBotLocal();
      botIds.push('added');
    }
  }

  public addBot(forcedTeam?: TeamId, fromUser = true) {
    audioEngine.unlock();
    if (fromUser) this.userAdjustedBots = true;
    this.spawnBotLocal(forcedTeam);
    if (fromUser && this.connected) {
      this.sendWs({ type: 'setBots', count: this.getBotCount() });
    }
    this.emitHud(true);
  }

  public clearBots(fromUser = true) {
    if (fromUser) this.userAdjustedBots = true;
    const toRemove: string[] = [];
    this.entities.forEach((ent, id) => {
      if (ent.isBot) toRemove.push(id);
    });
    toRemove.forEach((id) => this.removeEntity(id));
    if (fromUser && this.connected) {
      this.sendWs({ type: 'setBots', count: 0 });
    }
    this.emitHud(true);
  }

  private removeEntity(id: string) {
    const ent = this.entities.get(id);
    if (!ent) return;
    this.hitboxes = this.hitboxes.filter((h) => h !== ent.bodyMesh && h !== ent.headMesh);
    ent.dispose();
    this.entities.delete(id);
  }

  private isFriendlyEntity(ent: CombatEntity): boolean {
    return this.gameMode === 'tdm' && ent.team === this.player.team;
  }

  // ==================== WebSocket Multiplayer ====================
  private connectWebSocket() {
    if (this.disposed) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(wsUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this.serverError = null;
      this.sendWs({ type: 'ping', t: performance.now() });
      if (this.playMode === 'playing') {
        this.sendWs({
          type: 'join',
          roomId: this.player.roomId,
          name: this.player.name,
          mapId: this.mapId,
          gameMode: this.gameMode,
          team: this.player.preferredTeam,
          botCount: this.getBotCount(),
        });
      }
      this.emitHud(true);
    };

    this.ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.player.id = String(msg.id || '');
        this.player.team = msg.team === 'T' ? 'T' : 'CT';
        if (msg.spawn && typeof msg.spawn === 'object') {
          const sp = msg.spawn as { x: number; y: number; z: number; yaw?: number };
          this.player.pos.set(sp.x, sp.y, sp.z);
          this.player.yaw = sp.yaw || 0;
        }
        if (msg.stats) this.lobbyStats = msg.stats as LobbyStats;
        this.emitHud(true);
      } else if (msg.type === 'pong') {
        const sentAt = typeof msg.t === 'number' ? msg.t : performance.now();
        this.pingMs = Math.max(1, Math.round(performance.now() - sentAt));
        if (msg.stats) this.lobbyStats = msg.stats as LobbyStats;
        this.emitHud(true);
      } else if (msg.type === 'error') {
        this.serverError = String(msg.message || 'Server error');
        this.emitHud(true);
      } else if (msg.type === 'roomBots') {
        if (typeof msg.botCount === 'number') {
          this.syncRoomBotCount(msg.botCount);
          this.emitHud(true);
        }
      } else if (msg.type === 'joined') {
        this.player.roomId = String(msg.roomId || 'dust2-public');
        this.player.team = msg.team === 'T' ? 'T' : 'CT';
        if (msg.gameMode === 'tdm' || msg.gameMode === 'ffa' || msg.gameMode === 'extraction') {
          this.gameMode = msg.gameMode;
        }
        if (typeof msg.score === 'number') this.player.score = msg.score;
        if (typeof msg.ctScore === 'number') this.ctScore = msg.ctScore;
        if (typeof msg.tScore === 'number') this.tScore = msg.tScore;
        this.teamWinner = msg.teamWinner === 'CT' || msg.teamWinner === 'T' ? msg.teamWinner : null;
        if (typeof msg.raidTimeLeft === 'number' && this.gameMode === 'extraction') {
          this.raidTimeLeft = msg.raidTimeLeft;
        }
        const roomMap = msg.mapId as MapId | undefined;
        if (roomMap && roomMap !== this.mapId) {
          this.buildCurrentMap(roomMap);
        }
        // Authoritatively sync local AI bots to room's botCount (if host cleared AI, joiners also have 0 bots!)
        if (typeof msg.botCount === 'number') {
          this.syncRoomBotCount(msg.botCount);
        }
        if (this.gameMode === 'extraction') {
          const opened = Array.isArray(msg.openedCrates) ? (msg.openedCrates as string[]) : [];
          this.rebuildExtractionObjects(opened);
        }
        if (msg.spawn && typeof msg.spawn === 'object') {
          const sp = msg.spawn as { x: number; y: number; z: number; yaw?: number };
          this.player.pos.copy(this.findSafePosition(sp.x, sp.y, sp.z));
          this.player.vel.set(0, 0, 0);
          this.player.yaw = sp.yaw || 0;
        }
        if (msg.stats) this.lobbyStats = msg.stats as LobbyStats;
        const stale: string[] = [];
        this.entities.forEach((ent, id) => {
          if (!ent.isBot) stale.push(id);
        });
        stale.forEach((id) => this.removeEntity(id));
        this.emitHud(true);
      } else if (msg.type === 'fireResult') {
        const shotId = typeof msg.shotId === 'string' ? msg.shotId : '';
        const pending = shotId ? this.pendingShots.get(shotId) : undefined;
        if (shotId) this.pendingShots.delete(shotId);
        if (!msg.accepted) return;

        const targetId = typeof msg.targetId === 'string' ? msg.targetId : pending?.targetId || '';
        const appliedHp = Math.max(0, Number(msg.appliedHp) || 0);
        const armorAbsorbed = Math.max(0, Number(msg.armorAbsorbed) || 0);
        const isHead = Boolean(msg.isHead);
        const killed = Boolean(msg.killed);
        const ent = this.entities.get(targetId);

        if (ent) ent.triggerHitFlash();

        const popupPos = ent
          ? new THREE.Vector3(
              ent.pos.x,
              ent.pos.y + (ent.crouching ? 1.45 : isHead ? 2.25 : 1.75),
              ent.pos.z
            )
          : pending
            ? pending.hitPos.clone().add(new THREE.Vector3(0, 0.35, 0))
            : null;

        if (popupPos && appliedHp > 0) {
          this.worldPopups.push({
            id: this.popupSeq++,
            pos: popupPos,
            amount: appliedHp,
            armorAbsorbed: armorAbsorbed > 0 ? armorAbsorbed : undefined,
            isHead,
            isKill: killed,
            life: 0.7,
            maxLife: 0.7,
          });
          if (this.worldPopups.length > 10) this.worldPopups.shift();
        }

        if (popupPos && armorAbsorbed > 0) {
          this.spawnRadialBurst(popupPos, 0x67e8f9, 1, 5, 0.95, 2.4);
        }
        if (killed) {
          if (popupPos) this.spawnKillBurst(popupPos, isHead);
          audioEngine.playKillConfirm(isHead);
        }

        audioEngine.playHit(isHead, armorAbsorbed, killed);
        this.hitmarker = killed ? 'kill' : isHead ? 'head' : 'body';
        window.clearTimeout(this.hitmarkerTimer);
        this.hitmarkerTimer = window.setTimeout(() => {
          this.hitmarker = 'none';
          this.emitHud(true);
        }, killed ? 195 : 145);
        this.emitHud(true);
      } else if (msg.type === 'crateOpened') {
        if (typeof msg.crateId === 'string') {
          this.markCrateOpenedVisual(msg.crateId);
        }
      } else if (msg.type === 'raidReset') {
        if (this.gameMode === 'extraction') {
          this.raidTimeLeft = typeof msg.raidTimeLeft === 'number' ? msg.raidTimeLeft : EXTRACTION_CONFIG.RAID_DURATION_SEC;
          this.rebuildExtractionObjects([]);
        }
      } else if (msg.type === 'extracted') {
        if (typeof msg.score === 'number') this.player.score = msg.score;
        this.emitHud(true);
      } else if (msg.type === 'teamWin') {
        this.teamWinner = msg.winner === 'T' ? 'T' : 'CT';
        if (typeof msg.ctScore === 'number') this.ctScore = msg.ctScore;
        if (typeof msg.tScore === 'number') this.tScore = msg.tScore;
        this.emitHud(true);
      } else if (msg.type === 'buyResult') {
        if (typeof msg.score === 'number') this.player.score = msg.score;
        if (typeof msg.armor === 'number') this.player.armor = msg.armor;
        if (typeof msg.hasHelmet === 'boolean') this.player.hasHelmet = msg.hasHelmet;
        if (!msg.ok && msg.reason) this.showBuyMessage(String(msg.reason));
        this.emitHud(true);
      } else if (msg.type === 'snapshot' && Array.isArray(msg.players)) {
        const snapMap = msg.mapId as MapId | undefined;
        if (snapMap && snapMap !== this.mapId && this.playMode === 'playing') {
          this.buildCurrentMap(snapMap);
        }
        if (msg.gameMode === 'tdm' || msg.gameMode === 'ffa' || msg.gameMode === 'extraction') {
          this.gameMode = msg.gameMode;
        }
        if (
          typeof msg.botCount === 'number' &&
          this.playMode === 'playing' &&
          msg.botCount !== this.getBotCount()
        ) {
          this.syncRoomBotCount(msg.botCount);
        }
        if (typeof msg.ctScore === 'number') this.ctScore = msg.ctScore;
        if (typeof msg.tScore === 'number') this.tScore = msg.tScore;
        this.teamWinner = msg.teamWinner === 'CT' || msg.teamWinner === 'T' ? msg.teamWinner : null;
        if (this.gameMode === 'extraction') {
          if (typeof msg.raidTimeLeft === 'number') this.raidTimeLeft = msg.raidTimeLeft;
          if (Array.isArray(msg.openedCrates)) {
            for (const cid of msg.openedCrates as string[]) {
              this.markCrateOpenedVisual(cid);
            }
          }
        }

        const activeIds = new Set<string>();
        const players = msg.players as Array<{
          id: string;
          name: string;
          team: TeamId;
          lifeId?: number;
          x: number;
          y: number;
          z: number;
          yaw: number;
          crouching?: boolean;
          m?: number;
          hp: number;
          armor: number;
          hasHelmet?: boolean;
          score?: number;
          alive: boolean;
          kills: number;
          deaths: number;
          headshots: number;
        }>;
        this.roomPlayerCount = players.length;

        for (const p of players) {
          if (p.id === this.player.id) {
            this.player.team = p.team;
            this.player.kills = p.kills;
            this.player.deaths = p.deaths;
            this.player.headshots = p.headshots;
            this.player.hp = p.hp;
            this.player.armor = p.armor;
            if (typeof p.hasHelmet === 'boolean') this.player.hasHelmet = p.hasHelmet;
            if (typeof p.score === 'number') this.player.score = p.score;
            continue;
          }
          activeIds.add(p.id);
          let ent = this.entities.get(p.id);
          // Recreate remote player mesh cleanly if they switched factions
          if (ent && ent.team !== p.team) {
            this.removeEntity(p.id);
            ent = undefined;
          }
          let newlyCreated = false;
          if (!ent && this.mats) {
            ent = createCombatEntity(this.scene, this.mats, p.id, p.name, p.team, false);
            ent.pos.set(p.x, p.y, p.z);
            this.entities.set(p.id, ent);
            this.hitboxes.push(ent.bodyMesh, ent.headMesh);
            newlyCreated = true;
          }
          if (!ent) continue;

          const prevAlive = ent.alive;
          const prevLife = ent.lifeId;
          if (typeof p.lifeId === 'number') ent.lifeId = p.lifeId;
          ent.targetPos.set(p.x, p.y, p.z);
          // Snap position cleanly on respawn or portal teleport so remote player never slides through walls!
          if ((!prevAlive && p.alive) || prevLife !== ent.lifeId || ent.pos.distanceTo(ent.targetPos) > 8.5) {
            ent.pos.copy(ent.targetPos);
            ent.group.position.copy(ent.pos);
          }
          ent.targetYaw = p.yaw;
          ent.crouching = Boolean(p.crouching);
          ent.tactical = p.m ?? 0;
          ent.hp = p.hp;
          ent.score = typeof p.score === 'number' ? p.score : ent.score;
          ent.kills = p.kills;
          ent.deaths = p.deaths;
          ent.headshots = p.headshots;

          if (newlyCreated && !p.alive) {
            ent.alive = false;
            ent.group.visible = false;
            ent.bodyMesh.visible = false;
            ent.headMesh.visible = false;
            ent.labelSprite.visible = false;
          } else if (prevAlive && !p.alive) {
            ent.triggerDownAnim();
          } else if (!prevAlive && p.alive) {
            ent.alive = true;
            ent.triggerRespawnAnim();
          } else if (p.alive) {
            ent.alive = true;
            ent.group.visible = true;
            ent.bodyMesh.visible = true;
            ent.headMesh.visible = true;
            ent.labelSprite.visible = true;
          } else {
            ent.alive = false;
            ent.bodyMesh.visible = false;
            ent.headMesh.visible = false;
            ent.labelSprite.visible = false;
          }
        }

        const disconnected: string[] = [];
        this.entities.forEach((ent, id) => {
          if (!ent.isBot && !activeIds.has(id)) disconnected.push(id);
        });
        disconnected.forEach((id) => this.removeEntity(id));
      } else if (msg.type === 'shoot') {
        if (typeof msg.shooterId === 'string') {
          this.entities.get(msg.shooterId)?.triggerFireAnim();
        }
        if (Array.isArray(msg.from) && Array.isArray(msg.to)) {
          const from = new THREE.Vector3(Number(msg.from[0]), Number(msg.from[1]), Number(msg.from[2]));
          const to = new THREE.Vector3(Number(msg.to[0]), Number(msg.to[1]), Number(msg.to[2]));
          const wKey = (typeof msg.weaponKey === 'string' && msg.weaponKey in WEAPONS
            ? msg.weaponKey
            : 'usps') as WeaponKey;
          const spec = WEAPONS[wKey];
          this.spawnTracer(from, to, spec.tracerColor);

          // Reproduce seeded decorative pellet fan for remote Nova shotgun blasts
          if (wKey === 'nova' && typeof msg.seed === 'number') {
            const rng = createSeededRng(msg.seed);
            const mainDir = _tmpVecA.subVectors(to, from);
            const distLen = Math.min(spec.range, mainDir.length());
            if (distLen > 0.5) {
              mainDir.normalize();
              for (let k = 0; k < 4; k++) {
                const spread = sampleAngularDiskSpread(legacySpreadToRadians(spec.baseSpread), rng);
                const subEnd = from
                  .clone()
                  .addScaledVector(
                    mainDir
                      .clone()
                      .add(new THREE.Vector3(spread.yawRad, spread.pitchRad, (rng() - 0.5) * 0.04))
                      .normalize(),
                    distLen
                  );
                this.spawnTracer(from, subEnd, spec.tracerColor);
              }
            }
          }

          const dist = from.distanceTo(this.player.pos);
          const vol = Math.max(0, 0.42 * (1 - dist / 65));
          // Lightweight stereo pan based on shooter bearing relative to player's right axis
          _right.set(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
          _tmpVecB.subVectors(from, this.player.pos);
          _tmpVecB.y = 0;
          const pan = _tmpVecB.lengthSq() > 0.25 ? THREE.MathUtils.clamp(_tmpVecB.normalize().dot(_right), -0.9, 0.9) : 0;
          audioEngine.playShot(wKey, vol, pan);
        }
      } else if (msg.type === 'grenade') {
        if (Array.isArray(msg.origin) && Array.isArray(msg.vel)) {
          const gType =
            msg.grenadeType === 'smoke' || msg.grenadeType === 'flash' || msg.grenadeType === 'molotov'
              ? msg.grenadeType
              : 'smoke';
          const origin = new THREE.Vector3(
            Number(msg.origin[0]),
            Number(msg.origin[1]),
            Number(msg.origin[2])
          );
          const vel = new THREE.Vector3(Number(msg.vel[0]), Number(msg.vel[1]), Number(msg.vel[2]));
          this.spawnGrenadeProjectile(gType, origin, vel, false, String(msg.throwerName || 'Enemy'));
        }
      } else if (msg.type === 'damage') {
        this.player.hp = Number(msg.hp) || 0;
        if (typeof msg.armor === 'number') this.player.armor = msg.armor;
        this.damageFlash = 1;
        if (msg.burning) this.burningTimer = 0.55;
        this.emitHud(true);
      } else if (msg.type === 'kill') {
        this.pushKillFeed({
          id: `${Date.now()}-${Math.random()}`,
          killerName: String(msg.killerName || 'Unknown'),
          killerTeam: msg.killerTeam === 'T' ? 'T' : 'CT',
          victimName: String(msg.victimName || 'Unknown'),
          victimTeam: msg.victimTeam === 'T' ? 'T' : 'CT',
          weapon: String(msg.weapon || 'USP-S'),
          isHead: Boolean(msg.isHead),
          timestamp: Date.now(),
        });
        if (msg.killerId === this.player.id && msg.victimId !== this.player.id) {
          if (typeof msg.killerScore === 'number') this.player.score = msg.killerScore;
          this.handleKillStreakBonus(Boolean(msg.isHead));
        }
        if (msg.victimId === this.player.id) {
          if (typeof msg.victimScore === 'number') this.player.score = msg.victimScore;
          this.handleLocalElimination();
        }
      } else if (msg.type === 'respawn') {
        if (msg.spawn && typeof msg.spawn === 'object') {
          const sp = msg.spawn as { x: number; y: number; z: number; yaw?: number };
          this.player.pos.set(sp.x, sp.y, sp.z);
          this.player.yaw = sp.yaw || 0;
        }
        if (typeof msg.score === 'number') this.player.score = msg.score;
        this.resetLocalVitals();
      }
    };

    this.ws.onclose = () => {
      this.connected = false;
      this.emitHud(true);
      this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      this.ws?.close();
    };
  }

  private scheduleReconnect() {
    if (this.disposed) return;
    window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => this.connectWebSocket(), 2000);
  }

  private sendWs(payload: object) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private handleKillStreakBonus(isHead: boolean) {
    this.player.killStreak += 1;
    const reward = ECONOMY.KILL_REWARD + (isHead ? ECONOMY.HEADSHOT_BONUS : 0);
    if (this.player.killStreak === 2) {
      this.triggerStreakBanner(`双杀 DOUBLE KILL  +${reward}`);
    } else if (this.player.killStreak === 3) {
      this.triggerStreakBanner(`三杀 TRIPLE KILL  +${reward}`);
    } else if (this.player.killStreak === 4) {
      this.triggerStreakBanner(`四杀 QUAD KILL  +${reward}`);
    } else if (this.player.killStreak >= 5) {
      this.triggerStreakBanner(`暴走 RAMPAGE ×${this.player.killStreak}  +${reward}`);
    } else if (isHead) {
      this.triggerStreakBanner(`爆头击杀 HEADSHOT  +${reward}`);
    }
  }

  private handleLocalElimination() {
    this.player.alive = false;
    this.player.killStreak = 0;
    this.player.armor = 0;
    this.player.hasHelmet = false;
    this.player.respawnEndsAt = performance.now() + 3000;
    this.toggleCrouched = false;
    this.mouseDown = false;
    this.buyMenuOpen = false;
    this.weaponCtrl.clearInputs(true);
    this.loadout.grenadeCharging = 'none';
    this.loadout.sprayIndex = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.visualPunchPitch = 0;
    this.visualPunchYaw = 0;
    this.hideTrajectory();
    this.setScopeLevel(0, false);

    this.loadout.primaryWeapon = null;
    this.loadout.secondaryWeapon = 'usps';
    this.loadout.activeSlot = 2;
    this.loadout.grenades = { smoke: 0, flash: 0, molotov: 0 };
    this.loadout.reloading = false;
    window.clearTimeout(this.loadout.reloadTimer);

    // Extraction mode: dying drops un-extracted raid backpack loot (banked stash stays safe!)
    if (this.gameMode === 'extraction') {
      if (this.backpackValue > 0) {
        this.spawnDropBagAt(this.player.pos, `${this.player.name} 的遗落物资包`, 2);
      }
      this.backpackItems = [];
      this.backpackValue = 0;
      this.raidKills = 0;
      this.extractProgress = 0;
      this.extractZoneName = null;
    }

    this.syncHeldViewModel();
    this.emitHud(true);
  }

  private resetLocalVitals() {
    this.footwork.reset();
    this.player.vel.set(0, 0, 0);
    this.player.hp = 100;
    this.player.armor = 0;
    this.player.hasHelmet = false;
    this.player.alive = true;
    this.player.respawnEndsAt = 0;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.visualPunchPitch = 0;
    this.visualPunchYaw = 0;
    this.weaponCtrl.resetAll();
    this.loadout.reloading = false;
    this.loadout.ammo = createInitialAmmo();
    this.loadout.reserve = createInitialReserve();
    this.loadout.reloading = false;
    this.loadout.sprayIndex = 0;
    window.clearTimeout(this.loadout.reloadTimer);
    this.syncHeldViewModel();
    this.emitHud(true);
  }

  // ==================== Physics, Ramps, Jump Pads & Portals ====================
  private checkAabb(x: number, y: number, z: number, height: number, radius = 0.56): AabbCollider | null {
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (
        x + radius > b.minX &&
        x - radius < b.maxX &&
        z + radius > b.minZ &&
        z - radius < b.maxZ &&
        y + height > b.minY &&
        y < b.maxY
      ) {
        return b;
      }
    }
    return null;
  }

  /** Detect collisions against the underside of sloped ramps so players/bots never clip through ramp bottoms */
  private hitsRampUnderside(x: number, y: number, z: number, height: number, radius = 0.52): boolean {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (
        x + radius > r.minX &&
        x - radius < r.maxX &&
        z + radius > r.minZ &&
        z - radius < r.maxZ
      ) {
        const t =
          r.axis === 'x'
            ? THREE.MathUtils.clamp((x - r.minX) / Math.max(0.01, r.maxX - r.minX), 0, 1)
            : THREE.MathUtils.clamp((z - r.minZ) / Math.max(0.01, r.maxZ - r.minZ), 0, 1);
        const surfY = THREE.MathUtils.lerp(r.yStart, r.yEnd, t);
        const undersideY = surfY - 0.28;
        // Player/bot is strictly underneath the sloped deck and their head intersects the ramp slab
        if (y < undersideY - 0.2 && y + height > undersideY) {
          return true;
        }
      }
    }
    return false;
  }

  private getRampFloorY(x: number, y: number, z: number): number | null {
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      if (x >= r.minX - 0.25 && x <= r.maxX + 0.25 && z >= r.minZ - 0.25 && z <= r.maxZ + 0.25) {
        const t =
          r.axis === 'x'
            ? THREE.MathUtils.clamp((x - r.minX) / Math.max(0.01, r.maxX - r.minX), 0, 1)
            : THREE.MathUtils.clamp((z - r.minZ) / Math.max(0.01, r.maxZ - r.minZ), 0, 1);
        const surfY = THREE.MathUtils.lerp(r.yStart, r.yEnd, t);
        // Snap onto ramp only when player is near or above the deck (allows walking cleanly underneath high end)
        if (y >= surfY - 0.65 && y <= surfY + 1.0) {
          return surfY;
        }
      }
    }
    return null;
  }

  /** Guarantee spawns & portal exits are completely clear of walls/colliders */
  private findSafePosition(x: number, y: number, z: number, radius = 0.58): THREE.Vector3 {
    const cx = THREE.MathUtils.clamp(x, -field(this.mapId).limitX, field(this.mapId).limitX);
    const cz = THREE.MathUtils.clamp(z, -field(this.mapId).limitZ, field(this.mapId).limitZ);
    if (!this.checkAabb(cx, y + 0.08, cz, 1.75, radius) && !this.hitsRampUnderside(cx, y, cz, 1.75, radius)) {
      return new THREE.Vector3(cx, y, cz);
    }
    for (let ring = 1; ring <= 4; ring++) {
      const dist = ring * 1.1;
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const tx = THREE.MathUtils.clamp(cx + Math.cos(ang) * dist, -field(this.mapId).limitX, field(this.mapId).limitX);
        const tz = THREE.MathUtils.clamp(cz + Math.sin(ang) * dist, -field(this.mapId).limitZ, field(this.mapId).limitZ);
        if (!this.checkAabb(tx, y + 0.08, tz, 1.75, radius) && !this.hitsRampUnderside(tx, y, tz, 1.75, radius)) {
          return new THREE.Vector3(tx, y, tz);
        }
      }
    }
    return new THREE.Vector3(cx, y, cz);
  }

  /** Anti-stuck depenetration safeguard: gently slide player out if ever overlapping a collider */
  private resolveStuck(height: number, radius = 0.56) {
    for (let iter = 0; iter < 3; iter++) {
      const b = this.checkAabb(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, height, radius);
      if (!b) return;
      const penLeft = this.player.pos.x + radius - b.minX;
      const penRight = b.maxX - (this.player.pos.x - radius);
      const penFront = this.player.pos.z + radius - b.minZ;
      const penBack = b.maxZ - (this.player.pos.z - radius);
      const minPen = Math.min(penLeft, penRight, penFront, penBack);
      if (minPen > 0.65) break; // Ignore deep vertical overlap (e.g., ceiling)
      const eps = 0.02;
      if (minPen === penLeft) this.player.pos.x -= penLeft + eps;
      else if (minPen === penRight) this.player.pos.x += penRight + eps;
      else if (minPen === penFront) this.player.pos.z -= penFront + eps;
      else this.player.pos.z += penBack + eps;
    }
  }

  private isControlActive(): boolean {
    return (
      this.playMode === 'playing' &&
      !this.buyMenuOpen &&
      !this.extractionSummary &&
      (this.pointerLocked || this.dragLookFallback)
    );
  }

  private updatePhysics(dt: number) {
    // Animate portal discs, jump pad rings, floating islands & Ghibli meadow pollen motes
    const animT = performance.now() * 0.003;
    for (let i = 0; i < this.animatedProps.length; i++) {
      const prop = this.animatedProps[i];
      if (prop.userData.anim === 'spin') {
        prop.rotation.z += dt * 1.9;
      } else if (prop.userData.anim === 'bob') {
        const baseY = Number(prop.userData.baseY) || 0.55;
        const phase = Number(prop.userData.phase) || 0;
        prop.position.y = baseY + Math.sin(animT * 1.5 + phase) * 0.14;
      } else if (prop.userData.anim === 'windmill') {
        prop.rotation.z -= dt * 0.36;
      } else if (prop.userData.anim === 'drift') {
        prop.position.x = Math.sin(animT * 0.25) * 1.8;
        prop.position.y = Math.sin(animT * 0.4) * 0.5;
        prop.rotation.y += dt * 0.015;
      }
    }

    // Animate unopened Extraction loot markers & smooth AAA lid-open / light-pillar flair
    if (this.gameMode === 'extraction') {
      for (let i = 0; i < this.lootCrates.length; i++) {
        const c = this.lootCrates[i];
        const baseH = c.state.isDropBag ? 0.42 : 0.56;
        const baseD = c.state.isDropBag ? 0.56 : 0.72;
        if (!c.state.opened && c.marker.visible) {
          c.marker.rotation.y += dt * 2.2;
          c.marker.position.y = baseH + 0.68 + Math.sin(animT * 1.8 + i) * 0.1;
        }
        if (c.state.opened && c.openAnim < 1) {
          c.openAnim = Math.min(1, c.openAnim + dt * 4.2);
          const ease = 1 - Math.pow(1 - c.openAnim, 3);
          c.lid.rotation.x = -1.18 * ease;
          c.lid.position.set(0, baseH + 0.06 + 0.18 * ease, -baseD * 0.35 * ease);
        }
        if (c.beamLife > 0 && c.beamMesh && c.beamMat) {
          c.beamLife = Math.max(0, c.beamLife - dt);
          const frac = c.beamLife / 1.25;
          c.beamMat.opacity = frac * frac * 0.52;
          c.beamMesh.scale.set(0.8 + (1 - frac) * 0.65, 0.45 + Math.sin(frac * Math.PI) * 0.85, 0.8 + (1 - frac) * 0.65);
          c.beamMesh.rotation.y += dt * 3.4;
          if (c.beamLife <= 0) c.beamMesh.visible = false;
        }
      }
    }

    if (this.playMode === 'lobby') {
      // Gentle, cinema-slow valley vista drift (~1.37 deg/s) — eliminates lobby motion sickness
      this.lobbyAngle += dt * 0.024;
      const radius = 50;
      this.camera.position.set(
        Math.cos(this.lobbyAngle) * radius,
        23.2 + Math.sin(this.lobbyAngle * 0.5) * 0.45,
        Math.sin(this.lobbyAngle) * radius
      );
      this.camera.lookAt(0, 2.2, 0);
      if (Math.abs(this.camera.fov - 75) > 0.1) {
        this.camera.fov = 75;
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.extractionSummary) return;

    if (this.jumpPadCooldown > 0) this.jumpPadCooldown = Math.max(0, this.jumpPadCooldown - dt);
    if (this.portalCooldown > 0) this.portalCooldown = Math.max(0, this.portalCooldown - dt);

    this.fovImpulse = THREE.MathUtils.damp(this.fovImpulse, 0, 7.5, dt);
    const baseFov =
      this.loadout.scopeLevel === 2 ? 16 : this.loadout.scopeLevel === 1 ? 32 : 75;
    const targetFov = this.loadout.scopeLevel > 0 ? baseFov : baseFov + this.fovImpulse + this.footwork.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 20, dt);
      this.camera.updateProjectionMatrix();
    }

    if (!this.player.alive) {
      this.camera.position.set(this.player.pos.x, this.player.pos.y + 0.55, this.player.pos.z);
      this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, 0.28, 6, dt);
      return;
    }

    const active = this.isControlActive();
    if (active && this.dragLookFallback) {
      if (this.keys['KeyQ']) this.player.yaw += 2.1 * dt;
      if (this.keys['KeyE']) this.player.yaw -= 2.1 * dt;
    }

    let wantCrouch = false;
    if (active) {
      if (this.crouchBinding === 'c-toggle') {
        wantCrouch = this.toggleCrouched;
      } else if (this.crouchBinding === 'c-hold') {
        wantCrouch = Boolean(this.keys['KeyC']);
      } else {
        wantCrouch =
          Boolean(this.keys['ControlLeft']) ||
          Boolean(this.keys['ControlRight']) ||
          Boolean(this.keys['KeyC']);
      }
    }

    // Prevent standing up if under a vent tunnel roof (ceiling clearance < 1.75m)
    const standingBlockedHere = Boolean(
      this.checkAabb(this.player.pos.x, this.player.pos.y + 0.06, this.player.pos.z, 1.75)
    );
    if (!wantCrouch && standingBlockedHere) {
      wantCrouch = true;
    }

    _forward.set(-Math.sin(this.player.yaw), 0, -Math.cos(this.player.yaw));
    _right.set(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    _moveDir.set(0, 0, 0);

    if (active) {
      if (this.keys['KeyW']) _moveDir.add(_forward);
      if (this.keys['KeyS']) _moveDir.sub(_forward);
      if (this.keys['KeyD']) _moveDir.add(_right);
      if (this.keys['KeyA']) _moveDir.sub(_right);
    }
    if (_moveDir.lengthSq() > 0) _moveDir.normalize();

    // Smart Auto-Crouch Entry Assist: walking smoothly into a vent tunnel automatically ducks instead of snagging!
    if (!wantCrouch && this.player.onGround && _moveDir.lengthSq() > 0.01) {
      const probeX = this.player.pos.x + _moveDir.x * 0.42;
      const probeZ = this.player.pos.z + _moveDir.z * 0.42;
      const hitStanding = this.checkAabb(probeX, this.player.pos.y + 0.08, probeZ, 1.75);
      const clearCrouched = !this.checkAabb(probeX, this.player.pos.y + 0.08, probeZ, 1.25);
      if (hitStanding && clearCrouched) {
        wantCrouch = true;
      }
    }

    this.player.crouching = wantCrouch;
    const playerHeight = wantCrouch ? 1.25 : 1.75;
    const targetEye = wantCrouch ? 1.08 : 1.58;
    this.player.eyeHeight = THREE.MathUtils.damp(this.player.eyeHeight, targetEye, 14, dt);

    const activeWeaponKey = this.getActiveWeaponKey();
    const activeSpec = activeWeaponKey ? WEAPONS[activeWeaponKey] : null;
    const isKnife = activeWeaponKey === 'knife';
    const isHeavy = activeWeaponKey === 'awp' || activeWeaponKey === 'negev';
    const isSmg = activeWeaponKey === 'mp9' || activeWeaponKey === 'p90';
    const isWalking = active && Boolean(this.keys['ShiftLeft']);

    let moveSpeed = wantCrouch
      ? 4.3
      : isWalking
        ? 4.5
        : isKnife
          ? 9.6
          : isSmg
            ? 8.8
            : isHeavy
              ? 7.2
              : 8.4;
    if (this.loadout.scopeLevel > 0) moveSpeed = Math.min(moveSpeed, 3.8);


    const fw = this.footwork;
    moveSpeed=fw.step(dt,this.player,_moveDir,this.keys,active,moveSpeed,
       this.loadout.scopeLevel>0 || this.weaponCtrl.isReloading() || this.loadout.grenadeCharging!=='none' || this.loadout.inspectTimer>0,
       wantCrouch,isWalking,this.mouseDown || this.weaponCtrl.isTriggerHeld(),this.reducedMotion08)
    const horizDamp=fw.accel;
    this.player.vel.x = THREE.MathUtils.damp(this.player.vel.x, _moveDir.x * moveSpeed, horizDamp, dt);
    this.player.vel.z = THREE.MathUtils.damp(this.player.vel.z, _moveDir.z * moveSpeed, horizDamp, dt);

    // Only allow jumping if overhead headroom is clear (prevents vent ceiling wedging!)
    if (active && !fw.blocked && this.keys['Space'] && this.player.onGround) {
      const hasHeadroom = !this.checkAabb(
        this.player.pos.x,
        this.player.pos.y + 0.28,
        this.player.pos.z,
        playerHeight
      );
      if (hasHeadroom) {
        this.player.vel.y = 7.8;
        this.player.onGround = false;
        if (!standingBlockedHere) this.toggleCrouched = false;
      }
    }

    this.player.vel.y -= 20.5 * dt;

    // Sub-stepped horizontal collision (zero tunneling, zero vent-wall snagging)
    const totalDx = this.player.vel.x * dt;
    const totalDz = this.player.vel.z * dt;
    const subSteps = Math.max(1, Math.min(4, Math.ceil(Math.hypot(totalDx, totalDz) / 0.24)));
    const stepDx = totalDx / subSteps;
    const stepDz = totalDz / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.player.pos.x += stepDx;
      if (
        this.checkAabb(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, playerHeight) ||
        this.hitsRampUnderside(this.player.pos.x, this.player.pos.y, this.player.pos.z, playerHeight)
      ) {
        // Allow small smooth step-up (<= 0.42m, e.g. container-to-pipe seam) only when NOT under a low ceiling
        const canStep =
          this.player.onGround &&
          !standingBlockedHere &&
          !this.checkAabb(this.player.pos.x, this.player.pos.y + 0.46, this.player.pos.z, playerHeight) &&
          !this.hitsRampUnderside(this.player.pos.x, this.player.pos.y + 0.42, this.player.pos.z, playerHeight);
        if (canStep) {
          this.player.pos.y += 0.42;
        } else {
          this.player.pos.x -= stepDx;
          this.player.vel.x = 0;
        }
      }

      this.player.pos.z += stepDz;
      if (
        this.checkAabb(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, playerHeight) ||
        this.hitsRampUnderside(this.player.pos.x, this.player.pos.y, this.player.pos.z, playerHeight)
      ) {
        const canStep =
          this.player.onGround &&
          !standingBlockedHere &&
          !this.checkAabb(this.player.pos.x, this.player.pos.y + 0.46, this.player.pos.z, playerHeight) &&
          !this.hitsRampUnderside(this.player.pos.x, this.player.pos.y + 0.42, this.player.pos.z, playerHeight);
        if (canStep) {
          this.player.pos.y += 0.42;
        } else {
          this.player.pos.z -= stepDz;
          this.player.vel.z = 0;
        }
      }
    }

    if (fw.blocked && Math.hypot(this.player.vel.x, this.player.vel.z)<.5) {
      fw.roll=-1; fw.net=0; fw.blocked=false; fw.lock=.18;
    }
    // Clamp cleanly inside outer compound walls
    this.player.pos.x = THREE.MathUtils.clamp(this.player.pos.x, -field(this.mapId).limitX, field(this.mapId).limitX);
    this.player.pos.z = THREE.MathUtils.clamp(this.player.pos.z, -field(this.mapId).limitZ, field(this.mapId).limitZ);

    // Multi-box Y-axis collision (fixes vent sidewall ceiling-snap bug completely!)
    const prevY = this.player.pos.y;
    this.player.pos.y += this.player.vel.y * dt;
    this.player.onGround = false;

    const rampY = this.getRampFloorY(this.player.pos.x, this.player.pos.y, this.player.pos.z);
    if (rampY !== null && this.player.vel.y <= 1.2 && this.player.pos.y <= rampY + 0.25) {
      this.player.pos.y = rampY;
      this.player.vel.y = 0;
      this.player.onGround = true;
    } else if (this.player.pos.y <= 0) {
      this.player.pos.y = 0;
      this.player.vel.y = 0;
      this.player.onGround = true;
    } else if (
      this.player.vel.y > 0 &&
      this.hitsRampUnderside(this.player.pos.x, this.player.pos.y, this.player.pos.z, playerHeight)
    ) {
      this.player.pos.y = prevY;
      this.player.vel.y = 0;
    } else {
      const r = 0.54;
      let highestFloor = -Infinity;
      let lowestCeiling = Infinity;
      for (let i = 0; i < this.colliders.length; i++) {
        const b = this.colliders[i];
        if (
          this.player.pos.x + r > b.minX &&
          this.player.pos.x - r < b.maxX &&
          this.player.pos.z + r > b.minZ &&
          this.player.pos.z - r < b.maxZ &&
          this.player.pos.y + playerHeight > b.minY &&
          this.player.pos.y < b.maxY
        ) {
          if (this.player.vel.y <= 0 && prevY >= b.maxY - 0.42) {
            if (b.maxY > highestFloor) highestFloor = b.maxY;
          } else if (this.player.vel.y > 0 && prevY + playerHeight <= b.minY + 0.16) {
            const ceilY = b.minY - playerHeight - 0.02;
            if (ceilY < lowestCeiling) lowestCeiling = ceilY;
          }
        }
      }
      if (highestFloor > -Infinity) {
        this.player.pos.y = highestFloor;
        this.player.vel.y = 0;
        this.player.onGround = true;
      } else if (lowestCeiling < Infinity) {
        this.player.pos.y = Math.max(0, Math.min(prevY, lowestCeiling));
        this.player.vel.y = 0;
      }
    }

    // Final safety depenetration so player can NEVER be wedged inside any pipe/vent/corner
    this.resolveStuck(playerHeight);

    // Tactile landing dip & footfall thud when touching down from a jump or ledge
    if (!this.wasOnGround && this.player.onGround && this.prevVelY < -3.6) {
      const impactIntensity = THREE.MathUtils.clamp((Math.abs(this.prevVelY) - 3.6) / 11, 0.15, 1);
      this.landingDip = Math.max(this.landingDip, 0.035 + impactIntensity * 0.095);
      audioEngine.playLanding(impactIntensity);
    }
    this.wasOnGround = this.player.onGround;
    this.prevVelY = this.player.vel.y;
    this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 14, dt);

    // Interactive Jump Pad trigger with AAA wind-shockwave burst & speed FOV warp
    if (this.jumpPadCooldown <= 0) {
      for (let i = 0; i < this.jumpPads.length; i++) {
        const pad = this.jumpPads[i];
        const dist = Math.hypot(this.player.pos.x - pad.x, this.player.pos.z - pad.z);
        if (dist < pad.radius && Math.abs(this.player.pos.y - pad.y) < 1.2) {
          this.player.vel.y = pad.launchY;
          this.player.vel.x += pad.boostX;
          this.player.vel.z += pad.boostZ;
          this.player.onGround = false;
          this.toggleCrouched = false;
          this.jumpPadCooldown = 0.45;
          this.fovImpulse = 10.5;
          audioEngine.playJumpPad();
          this.spawnRadialBurst(
            new THREE.Vector3(pad.x, pad.y + 0.18, pad.z),
            0x7ef2c8,
            2,
            10,
            2.2,
            7.4
          );
          break;
        }
      }
    }

    // Interactive Bidirectional Portal trigger (guaranteed wall-free arrival + dual vortex bursts)
    if (this.portalCooldown <= 0) {
      for (let i = 0; i < this.portals.length; i++) {
        const pt = this.portals[i];
        const dist = Math.hypot(this.player.pos.x - pt.x, this.player.pos.z - pt.z);
        if (dist < pt.radius && Math.abs(this.player.pos.y - pt.y) < 1.8) {
          const entryPos = new THREE.Vector3(pt.x, pt.y + 1.15, pt.z);
          const safeExit = this.findSafePosition(pt.targetX, pt.targetY, pt.targetZ);
          this.spawnRadialBurst(entryPos, 0x58e2ff, 2, 10, 2.0, 4.2);
          this.player.pos.copy(safeExit);
          this.player.yaw = pt.exitYaw;
          this.player.vel.set(0, 0, 0);
          this.portalCooldown = 1.45;
          this.portalFlash = 1.0;
          this.fovImpulse = 12.0;
          audioEngine.playPortalWarp();
          this.spawnRadialBurst(
            new THREE.Vector3(safeExit.x, safeExit.y + 1.15, safeExit.z),
            0xffd166,
            2,
            12,
            2.3,
            5.2
          );
          this.showBuyMessage('已通过风之传送门瞬移至目标点');
          break;
        }
      }
    }

    // Extraction Mode ("搜/打/撤") live loop: nearby loot scan, shrinking storm ring, extraction countdown
    if (this.gameMode === 'extraction') {
      this.updateExtractionGameplay(dt);
    }

    // Separated angular recoil recovery (only decays recoil residual; never fights player mouse aim!)
    const resetRate = activeSpec ? activeSpec.recoilResetRate : 11;
    const recoveryDelayMs = activeWeaponKey === 'ak47' ? 150 : activeWeaponKey === 'm4a1s' ? 115 : 135;
    const sinceShotMs = this.weaponCtrl.getLogicTimeMs() - this.weaponCtrl.getLastShotTimeMs();
    if (sinceShotMs > recoveryDelayMs) {
      this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, resetRate, dt);
      this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, resetRate, dt);
    }
    // Fast cosmetic camera punch decay (separate from ballistic recoil so scope center stays rock steady)
    this.visualPunchPitch = THREE.MathUtils.damp(this.visualPunchPitch, 0, 24, dt);
    this.visualPunchYaw = THREE.MathUtils.damp(this.visualPunchYaw, 0, 24, dt);
    this.loadout.sprayIndex = this.weaponCtrl.getSprayIndex();
    this.loadout.equipOffset = THREE.MathUtils.damp(this.loadout.equipOffset, 0, 12, dt);

    // Weapon walk sway, strafe banking & footsteps
    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const isMoving = horizSpeed > 1.2 && this.player.onGround;
    if (isMoving && !isWalking && !wantCrouch) {
      this.footstepAccum += dt * horizSpeed;
      if (this.footstepAccum > 2.85) {
        this.footstepAccum = 0;
        audioEngine.playFootstep();
      }
    }

    if (this.loadout.inspectTimer > 0) {
      this.loadout.inspectTimer = Math.max(0, this.loadout.inspectTimer - dt);
    }

    const inspectPhase =
      this.loadout.inspectTimer > 0 ? Math.sin((this.loadout.inspectTimer / 1.65) * Math.PI) : 0;

    // Advance realistic knife choreography & harvest physical camera torque impulse
    const knifeCam =
      this.weaponRig && isKnife
        ? this.weaponRig.updateKnifeAnim(dt, inspectPhase)
        : this.weaponRig
          ? (this.weaponRig.updateKnifeAnim(dt, 0), { pitch: 0, yaw: 0, roll: 0 })
          : { pitch: 0, yaw: 0, roll: 0 };

    const strafeInput =
      active && this.loadout.scopeLevel === 0
        ? (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0)
        : 0;
    const targetRoll = -strafeInput * (isMoving ? 0.017 : 0.005);
    this.cameraRoll = THREE.MathUtils.damp(this.cameraRoll, targetRoll, 11, dt);

    this.camera.position.set(
      this.player.pos.x,
      this.player.pos.y + this.player.eyeHeight - this.landingDip - fw.dip,
      this.player.pos.z
    );
    const scopePunchScale = this.loadout.scopeLevel > 0 ? 0.18 : 1;
    this.camera.rotation.y =
      this.player.yaw + this.recoilYaw * 0.45 + this.visualPunchYaw * scopePunchScale + knifeCam.yaw;
    this.camera.rotation.x = THREE.MathUtils.clamp(
      this.player.pitch +
        this.recoilPitch * 0.48 +
        this.visualPunchPitch * scopePunchScale +
        knifeCam.pitch,
      -1.48,
      1.48
    );
    this.camera.rotation.z = this.cameraRoll + knifeCam.roll + fw.bank;

    if (this.weaponRig) {
      const t = performance.now() * 0.0085;
      const swayAmt = isMoving ? (wantCrouch ? 0.004 : 0.01) : 0;
      const chargePull = this.loadout.grenadeCharging !== 'none' ? 0.09 : 0;

      // Multi-stage AAA reload choreography (cant & eject -> magazine seat bump -> bolt rack snap!)
      let reloadPosX = 0;
      let reloadPosY = 0;
      let reloadPosZ = 0;
      let reloadRotX = 0;
      let reloadRotY = 0;
      let reloadRotZ = 0;
      if (this.weaponCtrl.isReloading()) {
        const rp = THREE.MathUtils.clamp(
          (performance.now() - this.loadout.reloadStartAt) / Math.max(1, this.loadout.reloadDurationMs),
          0,
          1
        );
        if (rp < 0.24) {
          const p = rp / 0.24;
          const e = p * p * (3 - 2 * p);
          reloadRotX = -0.34 * e;
          reloadRotY = 0.22 * e;
          reloadRotZ = 0.42 * e;
          reloadPosY = -0.09 * e;
          reloadPosX = -0.03 * e;
        } else if (rp < 0.72) {
          const p = (rp - 0.24) / 0.48;
          const seatBump = Math.exp(-Math.pow((p - 0.62) * 8.5, 2));
          reloadRotX = -0.34 + seatBump * 0.14;
          reloadRotY = 0.22 - p * 0.08;
          reloadRotZ = 0.42 - p * 0.06;
          reloadPosY = -0.09 + seatBump * 0.042;
          reloadPosX = -0.03;
          reloadPosZ = seatBump * -0.025;
        } else {
          const p = (rp - 0.72) / 0.28;
          const inv = 1 - p * p * (3 - 2 * p);
          const boltSnap = Math.sin(p * Math.PI);
          reloadRotX = -0.34 * inv + boltSnap * 0.12;
          reloadRotY = 0.14 * inv;
          reloadRotZ = 0.36 * inv - boltSnap * 0.12;
          reloadPosY = -0.09 * inv;
          reloadPosX = -0.03 * inv;
          reloadPosZ = boltSnap * 0.055;
        }
      }

      const targetX = Math.cos(t) * swayAmt + reloadPosX - strafeInput * 0.012;
      const targetY =
        Math.abs(Math.sin(t)) * swayAmt +
        this.loadout.equipOffset -
        this.landingDip * 0.55 +
        reloadPosY -
        (this.loadout.grenadeCharging === 'low' ? 0.05 : 0);
      const targetZ = chargePull + reloadPosZ;
      this.weaponRig.pivot.position.x = THREE.MathUtils.damp(this.weaponRig.pivot.position.x, targetX, 15, dt);
      this.weaponRig.pivot.position.y = THREE.MathUtils.damp(this.weaponRig.pivot.position.y, targetY + fw.drop, 15, dt);
      this.weaponRig.pivot.position.z = THREE.MathUtils.damp(this.weaponRig.pivot.position.z, targetZ + fw.pull, 16, dt);

      const targetRotX = this.weaponCtrl.isReloading()
        ? reloadRotX
        : isKnife
          ? 0
          : inspectPhase * 0.24;
      const targetRotY = this.weaponCtrl.isReloading()
        ? reloadRotY
        : isKnife
          ? 0
          : inspectPhase * -0.52;
      const targetRotZ = this.weaponCtrl.isReloading()
        ? reloadRotZ
        : (isKnife ? 0 : inspectPhase * 0.36) - strafeInput * 0.04;
      this.weaponRig.pivot.rotation.x = THREE.MathUtils.damp(this.weaponRig.pivot.rotation.x, targetRotX + fw.pitch, 13, dt);
      this.weaponRig.pivot.rotation.y = THREE.MathUtils.damp(this.weaponRig.pivot.rotation.y, targetRotY, 11, dt);
      this.weaponRig.pivot.rotation.z = THREE.MathUtils.damp(this.weaponRig.pivot.rotation.z, targetRotZ + fw.cant, 11, dt);
      this.weaponRig.updateMuzzleFlash(dt);
    }

    if (
      this.loadout.activeSlot === 4 &&
      this.loadout.grenades[this.loadout.activeGrenade] > 0 &&
      !this.buyMenuOpen
    ) {
      this.updateTrajectoryPreview();
    } else if (this.trajectoryLine.visible || this.trajectoryBeads.visible) {
      this.hideTrajectory();
    }

    // Dynamic crosshair projected directly from real angular spread half-cone & camera FOV
    const spreadRad = this.computeWeaponSpreadRad(activeWeaponKey, this.weaponCtrl.getSprayIndex());
    this.currentSpreadRad = THREE.MathUtils.damp(this.currentSpreadRad, spreadRad, 18, dt);
    const vh = this.container.clientHeight || window.innerHeight || 720;
    this.crosshairSpreadPx = spreadRadToScreenPx(this.currentSpreadRad, this.camera.fov, vh);
  }

  private updateExtractionGameplay(dt: number) {
    if (!this.connected) {
      this.raidTimeLeft = Math.max(0, this.raidTimeLeft - dt);
      if (this.raidTimeLeft <= 0) {
        this.raidTimeLeft = EXTRACTION_CONFIG.RAID_DURATION_SEC;
        this.rebuildExtractionObjects([]);
      }
    }

    // Compute shrinking wind-storm radius smoothly from raid elapsed time
    const elapsed = EXTRACTION_CONFIG.RAID_DURATION_SEC - this.raidTimeLeft;
    if (elapsed <= EXTRACTION_CONFIG.STORM_START_DELAY_SEC) {
      this.stormRadius = field(this.mapId).storm;
    } else {
      const shrinkSpan = EXTRACTION_CONFIG.RAID_DURATION_SEC - EXTRACTION_CONFIG.STORM_START_DELAY_SEC;
      const frac = THREE.MathUtils.clamp(
        (elapsed - EXTRACTION_CONFIG.STORM_START_DELAY_SEC) / Math.max(1, shrinkSpan),
        0,
        1
      );
      this.stormRadius = THREE.MathUtils.lerp(
        field(this.mapId).storm,
        EXTRACTION_CONFIG.STORM_MIN_RADIUS,
        frac
      );
    }
    if (this.stormMesh) {
      this.stormMesh.scale.set(this.stormRadius, 1, this.stormRadius);
      this.stormMesh.rotation.y += dt * 0.08;
    }

    const distFromCenter = Math.hypot(this.player.pos.x, this.player.pos.z);
    this.inStorm = distFromCenter > this.stormRadius;
    if (this.inStorm) {
      this.stormTickAccum += dt;
      if (this.stormTickAccum >= 1.0) {
        this.stormTickAccum = 0;
        this.applyLocalDamage(EXTRACTION_CONFIG.STORM_DPS, '风墙毒圈', 'BOT', '风暴', true);
      }
    } else {
      this.stormTickAccum = 0;
    }

    // Find nearest unopened loot crate within interact radius
    let nearest: LootCrateVisual | null = null;
    let bestDist: number = EXTRACTION_CONFIG.INTERACT_RADIUS;
    for (let i = 0; i < this.lootCrates.length; i++) {
      const c = this.lootCrates[i];
      if (c.state.opened) continue;
      const d = Math.hypot(
        this.player.pos.x - c.state.x,
        (this.player.pos.y - c.state.y) * 0.9,
        this.player.pos.z - c.state.z
      );
      if (d < bestDist) {
        bestDist = d;
        nearest = c;
      }
    }
    this.nearbyCrate = nearest;

    // Check if standing inside an active green extraction beacon
    let insideZone: ExtractionZoneDef | null = null;
    for (let i = 0; i < this.extractionZones.length; i++) {
      const ez = this.extractionZones[i];
      const d = Math.hypot(this.player.pos.x - ez.x, this.player.pos.z - ez.z);
      if (d <= ez.radius && Math.abs(this.player.pos.y - ez.y) < 2.2) {
        insideZone = ez;
        break;
      }
    }

    if (insideZone) {
      this.extractZoneName = insideZone.name;
      this.extractProgress = Math.min(
        1,
        this.extractProgress + dt / EXTRACTION_CONFIG.EXTRACT_HOLD_SEC
      );
      this.extractTickSoundAccum += dt;
      if (this.extractTickSoundAccum >= 0.85) {
        this.extractTickSoundAccum = 0;
        audioEngine.playExtractTick(this.extractProgress);
      }
      if (this.extractProgress >= 1) {
        this.completeExtraction();
      }
    } else {
      this.extractZoneName = null;
      this.extractProgress = Math.max(0, this.extractProgress - dt * 1.4);
      this.extractTickSoundAccum = 0;
    }
  }

  private completeExtraction() {
    const killBonus = this.raidKills * 200;
    const totalEarned = this.backpackValue + killBonus;
    this.saveStashTotal(this.stashTotal + totalEarned);
    this.player.score += totalEarned;
    this.sendWs({ type: 'extractSuccess', payout: totalEarned });
    audioEngine.playExtractSuccess();

    this.extractionSummary = {
      status: 'extracted',
      lootCount: this.backpackItems.length,
      lootValue: this.backpackValue,
      killBonus,
      totalEarned,
      stashTotal: this.stashTotal,
      items: [...this.backpackItems],
    };

    this.mouseDown = false;
    this.keys = {};
    this.setScopeLevel(0, false);
    if (document.pointerLockElement === this.renderer?.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud(true);
  }

  // ==================== Grenade Ballistics ====================
  private computeGrenadeLaunch(mode: 'high' | 'low'): { origin: THREE.Vector3; vel: THREE.Vector3 } {
    this.camera.updateMatrixWorld();
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const origin = this.camera.position.clone().addScaledVector(dir, 0.55);
    origin.y = Math.max(0.4, origin.y - 0.12);
    const speed = mode === 'high' ? 21.5 : 10.5;
    const loft = mode === 'high' ? 3.2 : 1.8;
    const vel = dir.multiplyScalar(speed);
    vel.y += loft;
    vel.x += this.player.vel.x * 0.25;
    vel.z += this.player.vel.z * 0.25;
    return { origin, vel };
  }

  private hideTrajectory() {
    this.trajectoryLine.visible = false;
    this.trajectoryBeads.visible = false;
    this.landingRing.visible = false;
    this.landingOuterRing.visible = false;
    this.landingBeacon.visible = false;
    this.bounceRing.visible = false;
  }

  private updateTrajectoryPreview() {
    const isCharging = this.loadout.grenadeCharging !== 'none';
    const mode: 'high' | 'low' = this.loadout.grenadeCharging === 'low' ? 'low' : 'high';

    const gColor =
      this.loadout.activeGrenade === 'smoke'
        ? 0x2ef2a8
        : this.loadout.activeGrenade === 'flash'
          ? 0x38d9ff
          : 0xff7b24;
    this.trajectoryMat.color.setHex(gColor);
    this.trajectoryMat.opacity = isCharging ? 0.92 : 0.62;
    this.trajectoryBeadMat.color.setHex(gColor);
    this.trajectoryBeadMat.opacity = isCharging ? 0.96 : 0.72;
    this.landingRingMat.color.setHex(gColor);
    this.landingOuterRingMat.color.setHex(gColor);
    this.landingBeaconMat.color.setHex(gColor);

    const { origin, vel } = this.computeGrenadeLaunch(mode);
    const pos = origin.clone();
    const v = vel.clone();
    const simDt = 0.048;
    let landingPoint = pos.clone();
    let landed = false;
    let bouncePoint: THREE.Vector3 | null = null;
    let bounceNormal = new THREE.Vector3(0, 1, 0);
    let activeSteps = TRAJ_STEPS;

    for (let i = 0; i < TRAJ_STEPS; i++) {
      this.trajectoryPositions[i * 3] = pos.x;
      this.trajectoryPositions[i * 3 + 1] = pos.y;
      this.trajectoryPositions[i * 3 + 2] = pos.z;

      if (!landed) {
        v.y -= GRENADE_GRAVITY * simDt;
        const nx = pos.x + v.x * simDt;
        const ny = pos.y + v.y * simDt;
        const nz = pos.z + v.z * simDt;

        if (this.checkAabb(nx, pos.y, pos.z, 0.14, 0.12)) {
          if (!bouncePoint) {
            bouncePoint = pos.clone();
            bounceNormal.set(v.x > 0 ? -1 : 1, 0, 0);
          }
          v.x *= -0.45;
          v.z *= 0.78;
        } else {
          pos.x = nx;
        }

        if (this.checkAabb(pos.x, pos.y, nz, 0.14, 0.12)) {
          if (!bouncePoint) {
            bouncePoint = pos.clone();
            bounceNormal.set(0, 0, v.z > 0 ? -1 : 1);
          }
          v.z *= -0.45;
          v.x *= 0.78;
        } else {
          pos.z = nz;
        }

        if (ny <= 0.08) {
          pos.y = 0.08;
          landingPoint.copy(pos);
          if (this.loadout.activeGrenade === 'molotov') {
            landed = true;
            activeSteps = i + 1;
          } else {
            if (!bouncePoint) {
              bouncePoint = pos.clone();
              bounceNormal.set(0, 1, 0);
            }
            v.y = Math.abs(v.y) * 0.42;
            v.x *= 0.72;
            v.z *= 0.72;
            if (v.lengthSq() < 0.8) {
              landed = true;
              activeSteps = i + 1;
            }
          }
        } else if (this.checkAabb(pos.x, ny, pos.z, 0.14, 0.12)) {
          v.y *= -0.42;
        } else {
          pos.y = ny;
          landingPoint.copy(pos);
        }
      }
    }

    // Update animated 3D glowing beads gliding smoothly forward along the parabolic arc
    const now = performance.now();
    const travelPhase = (now * 0.0026) % 1;
    const maxIdx = Math.max(2, activeSteps - 1);
    for (let b = 0; b < TRAJ_BEADS; b++) {
      const frac = ((b + travelPhase) / TRAJ_BEADS) * maxIdx;
      const idx0 = Math.min(maxIdx - 1, Math.floor(frac));
      const idx1 = Math.min(maxIdx, idx0 + 1);
      const t = frac - idx0;

      const bx = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3],
        this.trajectoryPositions[idx1 * 3],
        t
      );
      const by = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3 + 1],
        this.trajectoryPositions[idx1 * 3 + 1],
        t
      );
      const bz = THREE.MathUtils.lerp(
        this.trajectoryPositions[idx0 * 3 + 2],
        this.trajectoryPositions[idx1 * 3 + 2],
        t
      );

      // Pulse bead scale larger near mid-arc & when actively charging
      const normT = b / TRAJ_BEADS;
      const pulse = (isCharging ? 1.18 : 0.86) * (0.65 + 0.55 * Math.sin(normT * Math.PI));
      _trajDummy.position.set(bx, by, bz);
      _trajDummy.scale.setScalar(pulse);
      _trajDummy.updateMatrix();
      this.trajectoryBeads.setMatrixAt(b, _trajDummy.matrix);
    }
    this.trajectoryBeads.instanceMatrix.needsUpdate = true;

    (this.trajectoryGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.trajectoryLine.visible = true;
    this.trajectoryBeads.visible = true;

    const ringY = Math.max(0.06, landingPoint.y + 0.03);
    this.landingRing.position.set(landingPoint.x, ringY, landingPoint.z);
    this.landingRing.visible = true;

    const blastScale =
      this.loadout.activeGrenade === 'smoke'
        ? 2.2
        : this.loadout.activeGrenade === 'molotov'
          ? 2.35
          : 1.5;
    const ringPulse = blastScale * (0.9 + 0.14 * Math.sin(now * 0.008));
    this.landingOuterRing.position.set(landingPoint.x, ringY + 0.01, landingPoint.z);
    this.landingOuterRing.scale.setScalar(ringPulse);
    this.landingOuterRingMat.opacity = isCharging ? 0.62 : 0.36;
    this.landingOuterRing.visible = true;

    this.landingBeacon.position.set(landingPoint.x, ringY + 0.72, landingPoint.z);
    this.landingBeaconMat.opacity = isCharging ? 0.5 : 0.28;
    this.landingBeacon.visible = true;

    if (bouncePoint && bouncePoint.distanceToSquared(landingPoint) > 0.6) {
      this.bounceRing.position.copy(bouncePoint).addScaledVector(bounceNormal, 0.04);
      this.bounceRing.lookAt(
        bouncePoint.x + bounceNormal.x,
        bouncePoint.y + bounceNormal.y,
        bouncePoint.z + bounceNormal.z
      );
      this.bounceRing.visible = true;
    } else {
      this.bounceRing.visible = false;
    }
  }

  private releaseGrenadeThrow() {
    const mode = this.loadout.grenadeCharging;
    if (mode === 'none') return;
    this.loadout.grenadeCharging = 'none';
    this.hideTrajectory();

    const gType = this.loadout.activeGrenade;
    if (this.loadout.grenades[gType] <= 0) return;

    this.loadout.grenades[gType] -= 1;
    audioEngine.playPinPull();
    const { origin, vel } = this.computeGrenadeLaunch(mode);
    this.spawnGrenadeProjectile(gType, origin, vel, true, this.player.name);

    this.sendWs({
      type: 'grenade',
      grenadeType: gType,
      origin: origin.toArray(),
      vel: vel.toArray(),
    });

    if (this.loadout.grenades[gType] <= 0) {
      const nextOwned = this.pickOwnedGrenade();
      if (nextOwned) {
        this.loadout.activeGrenade = nextOwned;
        this.syncHeldViewModel();
      } else {
        this.switchSlot(this.loadout.primaryWeapon ? 1 : 2);
      }
    }
    this.emitHud(true);
  }

  private spawnGrenadeProjectile(
    type: GrenadeType,
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    isLocalThrower: boolean,
    throwerName: string
  ) {
    const mat =
      type === 'smoke'
        ? this.mats?.smokeCanMat
        : type === 'flash'
          ? this.mats?.flashCanMat
          : this.mats?.molotovGlassMat;
    const mesh = new THREE.Mesh(this.grenadeGeo, mat || this.sparkMat);
    mesh.position.copy(origin);
    mesh.castShadow = !this.isSoftwareGl;
    this.scene.add(mesh);

    this.activeGrenades.push({
      type,
      mesh,
      pos: origin.clone(),
      vel: vel.clone(),
      fuse: GRENADES[type].fuseSec,
      isLocalThrower,
      throwerName,
      bounces: 0,
    });
  }

  private detonateGrenade(g: ActiveGrenade) {
    const distToMe = g.pos.distanceTo(this.player.pos);
    const distVol = Math.max(0.05, 0.55 * (1 - distToMe / 55));

    if (g.type === 'smoke') {
      audioEngine.playSmokeHiss(distVol);
      this.spawnRadialBurst(g.pos, 0xdcf4ff, 1, 6, 2.4, 3.2);
      const group = new THREE.Group();
      group.position.set(g.pos.x, Math.max(0.2, g.pos.y), g.pos.z);
      const mat = new THREE.MeshToonMaterial({
        color: 0xeef6ff,
        gradientMap: this.mats?.toonGradient,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const offsets: Array<[number, number, number, number]> = [
        [0, 1.4, 0, 1.35],
        [-1.6, 1.1, -0.8, 1.15],
        [1.6, 1.2, 0.7, 1.15],
        [-0.7, 1.2, 1.6, 1.1],
        [0.9, 1.1, -1.6, 1.1],
        [-1.1, 2.3, 0.5, 1.0],
        [1.1, 2.2, -0.5, 1.0],
        [0, 2.8, 0, 0.95],
      ];
      for (const [ox, oy, oz, s] of offsets) {
        const puff = new THREE.Mesh(this.smokePuffGeo, mat);
        puff.position.set(ox, oy, oz);
        puff.scale.setScalar(s);
        group.add(puff);
      }
      group.scale.setScalar(0.2);
      this.scene.add(group);
      this.smokeClouds.push({
        group,
        center: group.position.clone().add(new THREE.Vector3(0, 1.6, 0)),
        radius: 4.5,
        life: 11,
        maxLife: 11,
        mat,
      });
    } else if (g.type === 'flash') {
      this.spawnRadialBurst(g.pos, 0xfff8d6, 2, 12, 3.4, 5.2);
      const light = new THREE.PointLight(0xffffff, 18, 28);
      light.position.copy(g.pos).add(new THREE.Vector3(0, 0.5, 0));
      this.scene.add(light);
      this.flashBursts.push({ light, life: 0.2 });

      let myBlind = 0;
      if (this.playMode === 'playing' && this.player.alive && distToMe < 28) {
        const eyePos = _tmpVecA.set(
          this.player.pos.x,
          this.player.pos.y + this.player.eyeHeight,
          this.player.pos.z
        );
        const toFlash = _tmpVecB.subVectors(g.pos, eyePos);
        const d = toFlash.length();
        toFlash.normalize();
        this.raycaster.set(eyePos, toFlash);
        this.raycaster.far = d;
        const occluded = this.raycaster.intersectObjects(this.wallMeshes, false).length > 0;
        if (!occluded) {
          const lookDir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
          const facing = lookDir.dot(toFlash);
          const distFactor = Math.max(0.25, 1 - d / 28);
          const angleFactor = facing > 0.2 ? 1.0 : facing > -0.35 ? 0.52 : 0.24;
          myBlind = Math.min(1, distFactor * angleFactor * 1.15);
          this.flashBlind = Math.max(this.flashBlind, myBlind);
        }
      }
      audioEngine.playFlashbang(myBlind, distVol);

      this.entities.forEach((ent) => {
        if (!ent.isBot || !ent.alive) return;
        const d = ent.pos.distanceTo(g.pos);
        if (d > 22) return;
        _tmpVecA.set(ent.pos.x, ent.pos.y + 1.5, ent.pos.z);
        _tmpVecB.subVectors(g.pos, _tmpVecA).normalize();
        this.raycaster.set(_tmpVecA, _tmpVecB);
        this.raycaster.far = d;
        if (this.raycaster.intersectObjects(this.wallMeshes, false).length === 0) {
          ent.blindTimer = 3.5;
        }
      });
    } else if (g.type === 'molotov') {
      audioEngine.playMolotovShatter(distVol);
      this.spawnRadialBurst(g.pos, 0xff7b29, 2, 12, 2.8, 5.6);
      const group = new THREE.Group();
      group.position.set(g.pos.x, Math.max(0.04, g.pos.y), g.pos.z);

      const disc = new THREE.Mesh(this.fireDiscGeo, this.fireDiscMat);
      disc.rotation.x = -Math.PI / 2;
      group.add(disc);

      const flames: THREE.Mesh[] = [];
      for (let i = 0; i < 9; i++) {
        const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.4;
        const r = i === 0 ? 0.2 : 1.0 + Math.random() * 2.2;
        const cone = new THREE.Mesh(this.flameGeo, this.flameMat);
        cone.position.set(Math.cos(ang) * r, 0.65, Math.sin(ang) * r);
        group.add(cone);
        flames.push(cone);
      }

      const light = new THREE.PointLight(0xff6b1a, 5.5, 13);
      light.position.set(0, 1.4, 0);
      group.add(light);

      this.scene.add(group);
      this.fireZones.push({
        group,
        flames,
        center: new THREE.Vector3(g.pos.x, g.pos.y + 0.2, g.pos.z),
        radius: 3.8,
        life: 6.5,
        maxLife: 6.5,
        tickAccum: 0.1,
        isLocalThrower: g.isLocalThrower,
        throwerName: g.throwerName,
        light,
      });
    }
  }

  private segmentIntersectsSmoke(start: THREE.Vector3, end: THREE.Vector3): boolean {
    if (this.smokeClouds.length === 0) return false;
    const ab = _tmpVecC.subVectors(end, start);
    const abLenSq = ab.lengthSq();
    if (abLenSq < 0.001) return false;
    for (let i = 0; i < this.smokeClouds.length; i++) {
      const sc = this.smokeClouds[i];
      const t = THREE.MathUtils.clamp(
        ((sc.center.x - start.x) * ab.x +
          (sc.center.y - start.y) * ab.y +
          (sc.center.z - start.z) * ab.z) /
          abLenSq,
        0,
        1
      );
      const cx = start.x + ab.x * t - sc.center.x;
      const cy = start.y + ab.y * t - sc.center.y;
      const cz = start.z + ab.z * t - sc.center.z;
      if (cx * cx + cy * cy + cz * cz < sc.radius * sc.radius) {
        return true;
      }
    }
    return false;
  }

  // ==================== 120Hz Angular Ballistics, Dual-Ray Cover Check & Hit Receipts ====================
  private computeWeaponSpreadRad(weaponKey: WeaponKey | null, sprayIdx: number): number {
    if (!weaponKey) return 0.004;
    const spec = WEAPONS[weaponKey];
    if (spec.kind === 'knife') return 0;

    const isNegevLaser = weaponKey === 'negev' && sprayIdx >= 10;
    const baseLegacy =
      spec.canScope && this.loadout.scopeLevel > 0 && spec.scopedSpread !== undefined
        ? spec.scopedSpread
        : isNegevLaser
          ? spec.baseSpread * 0.22
          : spec.baseSpread;

    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const moveFactor = computeMoveInaccuracyFactor(horizSpeed, this.player.crouching);
    const movePen = moveFactor * 0.017 * spec.moveInaccuracyScale;
    const airPen = !this.player.onGround ? 0.044 * Math.max(0.5, spec.moveInaccuracyScale) : 0;
    const crouchBonus = this.player.crouching ? 0.65 : 1;
    const recoilBloom = isNegevLaser ? this.recoilPitch * 0.08 : this.recoilPitch * 0.22;

    return legacySpreadToRadians((baseLegacy + movePen + airPen) * crouchBonus) + recoilBloom;
  }

  private getVisualMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    if (this.loadout.scopeLevel > 0 || !this.weaponRig || !this.viewmodelCamera) {
      out.set(0, -0.06, -0.62).applyMatrix4(this.camera.matrixWorld);
      return out;
    }
    this.viewmodelScene.updateMatrixWorld();
    this.weaponRig.muzzleFlash.getWorldPosition(_muzzleProj);
    // Project 58° viewmodel muzzle tip into screen NDC, then unproject through 75° world camera at near distance
    _muzzleProj.project(this.viewmodelCamera);
    _muzzleProj.z = 0.5;
    _muzzleProj.unproject(this.camera);
    _muzzleProj.sub(this.camera.position).normalize();
    out.copy(this.camera.position).addScaledVector(_muzzleProj, 0.72);
    return out;
  }

  private buildWeaponCallbacks(): WeaponStepCallbacks {
    return {
      getActiveWeapon: () =>
        this.loadout.activeSlot === 4 ? null : this.getActiveWeaponKey(),
      canFireNow: () => !this.footwork.blocked &&
        this.player.alive &&
        this.isControlActive() &&
        this.loadout.activeSlot !== 4 &&
        !this.buyMenuOpen,
      getAmmo: (key) => this.loadout.ammo[key],
      getReserve: (key) => this.loadout.reserve[key],
      onStartAutoReload: () => this.startReload(),
      onExecuteShot: (key, shotIdx, logicTimeMs) => this.executeShot(key, shotIdx, logicTimeMs),
      onCompleteReload: (key) => {
        const spec = WEAPONS[key];
        const needed = spec.magSize - this.loadout.ammo[key];
        const taken = Math.min(needed, this.loadout.reserve[key]);
        this.loadout.ammo[key] += taken;
        this.loadout.reserve[key] -= taken;
        this.loadout.reloading = false;
        this.emitHud(true);
      },
    };
  }

  private executeShot(weaponKey: WeaponKey, shotIdx: number, logicTimeMs: number) {
    const spec = WEAPONS[weaponKey];
    if (spec.kind === 'knife') {
      this.executeKnifeLightSlash(logicTimeMs);
      return;
    }

    if (this.loadout.ammo[weaponKey] <= 0) {
      this.startReload();
      return;
    }
    this.loadout.ammo[weaponKey] -= 1;

    this.loadout.sprayIndex = shotIdx + 1;
    this.loadout.lastShotAt = logicTimeMs;
    this.loadout.inspectTimer = 0;

    const shotSeq = this.shotSeq++;
    const shotId = `${this.player.id || 'local'}-${shotSeq}`;
    const shotSeed = ((shotSeq * 2654435761) ^ Math.floor(logicTimeMs)) >>> 0;
    const rng = createSeededRng(shotSeed);

    audioEngine.playShot(weaponKey);
    if (this.weaponRig) {
      this.weaponRig.pivot.position.z =
        spec.kind === 'shotgun' || spec.kind === 'sniper' ? 0.13 : 0.085;
      this.weaponRig.pivot.rotation.x =
        spec.kind === 'shotgun' || spec.kind === 'sniper' ? 0.2 : 0.13;
      this.weaponRig.triggerMuzzleFlash(Boolean(spec.silenced));
    }

    // 1. Compute deterministic angular spray offset from pre-shot pattern (aspect-ratio independent!)
    let patternPitchRad = 0;
    let patternYawRad = 0;
    if (spec.sprayPattern && spec.sprayPattern.length > 0) {
      const idx = Math.min(shotIdx, spec.sprayPattern.length - 1);
      let upNdc = spec.sprayPattern[idx][0];
      let sideNdc = spec.sprayPattern[idx][1];
      if (shotIdx >= spec.sprayPattern.length && weaponKey !== 'negev') {
        sideNdc += Math.sin(shotIdx * 0.9) * 0.018;
      }
      [patternPitchRad, patternYawRad] = ndcOffsetToRadians(upNdc, sideNdc);
    }

    // Use ALREADY-ACCUMULATED recoil for this shot (first shot fires cleanly at clicked aim!)
    const baseYaw = this.player.yaw + this.recoilYaw * 0.45 + patternYawRad;
    const basePitch = THREE.MathUtils.clamp(
      this.player.pitch + this.recoilPitch * 0.48 + patternPitchRad,
      -1.48,
      1.48
    );

    const spreadRad = this.computeWeaponSpreadRad(weaponKey, shotIdx);

    // 2. Build logical eye origin and logical barrel muzzle (independent of previous frame camera matrix!)
    _eyeOrigin.set(
      this.player.pos.x,
      this.player.pos.y + this.player.eyeHeight,
      this.player.pos.z
    );
    _aimEuler.set(basePitch, baseYaw, 0, 'YXZ');
    _forward.set(0, 0, -1).applyEuler(_aimEuler).normalize();
    _right.set(1, 0, 0).applyEuler(_aimEuler).normalize();
    _muzzleLogic
      .copy(_eyeOrigin)
      .addScaledVector(_right, this.loadout.scopeLevel > 0 ? 0 : 0.12)
      .addScaledVector(_upAxis, -0.09)
      .addScaledVector(_forward, 0.38);

    // Eject spinning brass shell casing from receiver for tactile AAA weapon feel
    if (this.loadout.scopeLevel === 0) {
      this.spawnShellCasing(_eyeOrigin, _forward, _right);
    }

    // Sync world camera matrix for accurate dual-camera visual tracer origin
    this.camera.position.copy(_eyeOrigin);
    this.camera.rotation.y = this.player.yaw + this.recoilYaw * 0.45;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.player.pitch + this.recoilPitch * 0.48, -1.48, 1.48);
    this.camera.updateMatrixWorld();
    this.scene.updateMatrixWorld();

    const activeHitboxes = this.hitboxes.filter((h) => h.visible);
    const pellets = spec.pellets ?? 1;
    const visualMuzzle = this.getVisualMuzzleWorldPos(new THREE.Vector3());

    // Split per-target body vs head damage aggregation (fixes Nova mixed-pellet inflation!)
    const hitAgg = new Map<
      string,
      { bodyDmg: number; headDmg: number; hitPos: THREE.Vector3 }
    >();
    let anyHit: 'none' | 'body' | 'head' | 'kill' = 'none';
    let surfaceAudioPlayed = false;

    for (let p = 0; p < pellets; p++) {
      const disk = sampleAngularDiskSpread(spreadRad, rng);
      _aimEuler.set(
        THREE.MathUtils.clamp(basePitch + disk.pitchRad, -1.48, 1.48),
        baseYaw + disk.yawRad,
        0,
        'YXZ'
      );
      _aimDir.set(0, 0, -1).applyEuler(_aimEuler).normalize();

      // Ray 1: Logical eye -> world + active hitboxes
      this.raycaster.set(_eyeOrigin, _aimDir);
      this.raycaster.far = spec.range;
      const hits = this.raycaster.intersectObjects([...this.wallMeshes, ...activeHitboxes], false);

      _tmpVecA.copy(_eyeOrigin).addScaledVector(_aimDir, Math.min(spec.range, 95));
      let primaryHit = hits.length > 0 ? hits[0] : null;
      if (primaryHit) {
        _tmpVecA.copy(primaryHit.point);
      }

      // Ray 2: Near-wall barrel check (only if eye-ray isn't already point-blank)
      if (!primaryHit || primaryHit.distance > 1.25) {
        _tmpVecB.subVectors(_tmpVecA, _muzzleLogic);
        const segLen = _tmpVecB.length();
        if (segLen > 0.25) {
          _tmpVecB.divideScalar(segLen);
          this.raycaster.set(_muzzleLogic, _tmpVecB);
          this.raycaster.far = Math.min(segLen - 0.12, 2.2);
          const nearWalls = this.raycaster.intersectObjects(this.wallMeshes, false);
          if (nearWalls.length > 0 && nearWalls[0].distance < 1.65) {
            primaryHit = nearWalls[0];
            _tmpVecA.copy(primaryHit.point);
          }
        }
      }

      if (primaryHit) {
        const entId = primaryHit.object.userData?.entityId as string | undefined;
        const hitIsHead = primaryHit.object.userData?.part === 'head';
        const surface = (primaryHit.object.userData?.surface as SurfaceMaterial | undefined) || 'stone';

        if (p < 3) {
          let worldNormal: THREE.Vector3 | undefined;
          if (primaryHit.face) {
            worldNormal = primaryHit.face.normal
              .clone()
              .transformDirection(primaryHit.object.matrixWorld)
              .normalize();
          }
          this.spawnImpact(
            primaryHit.point,
            !entId,
            worldNormal,
            entId ? (hitIsHead ? 'head' : 'body') : 'wall',
            surface
          );
          if (!entId && !surfaceAudioPlayed) {
            surfaceAudioPlayed = true;
            const dVol = Math.max(0.03, 0.18 * (1 - primaryHit.distance / 48));
            audioEngine.playSurfaceImpact(surface, dVol);
          }
        }

        if (entId) {
          const ent = this.entities.get(entId);
          if (ent && this.isFriendlyEntity(ent)) {
            continue;
          }
          let dmg = hitIsHead ? spec.headshotDamage : spec.damage;

          if (spec.falloffStart && primaryHit.distance > spec.falloffStart) {
            const fallFrac = THREE.MathUtils.clamp(
              1 - ((primaryHit.distance - spec.falloffStart) / Math.max(1, spec.range - spec.falloffStart)) * 0.65,
              0.35,
              1
            );
            dmg = Math.max(4, Math.round(dmg * fallFrac));
          }

          const prev = hitAgg.get(entId);
          if (prev) {
            if (hitIsHead) prev.headDmg += dmg;
            else prev.bodyDmg += dmg;
          } else {
            hitAgg.set(entId, {
              bodyDmg: hitIsHead ? 0 : dmg,
              headDmg: hitIsHead ? dmg : 0,
              hitPos: primaryHit.point.clone(),
            });
          }
          if (hitIsHead) anyHit = 'head';
          else if (anyHit === 'none') anyHit = 'body';
        }
      }

      const endPoint = _tmpVecA.clone();
      this.spawnTracer(visualMuzzle, endPoint, spec.tracerColor);
      if (p === 0) {
        this.sendWs({
          type: 'shoot',
          shotId,
          seed: shotSeed,
          from: visualMuzzle.toArray(),
          to: endPoint.toArray(),
          weaponKey,
        });
      }
    }

    // 3. Apply recoil impulse AFTER this shot's rays have been resolved!
    const isNegevLaser = weaponKey === 'negev' && shotIdx >= 10;
    const pitchMul = isNegevLaser ? 0.25 : 1;
    const yawStep = spec.sprayPattern ? patternYawRad * 0.18 : (rng() - 0.5) * spec.recoilYaw * 2;
    this.recoilPitch = Math.min(0.24, this.recoilPitch + spec.recoilPitch * pitchMul);
    this.recoilYaw = THREE.MathUtils.clamp(
      this.recoilYaw + yawStep + (rng() - 0.5) * spec.recoilYaw * (isNegevLaser ? 0.2 : 0.55),
      -0.12,
      0.12
    );
    // Short decorative camera punch (never displaces player base yaw/pitch)
    this.visualPunchPitch = Math.min(0.06, this.visualPunchPitch + spec.recoilPitch * 0.42 * pitchMul);
    this.visualPunchYaw = THREE.MathUtils.clamp(
      this.visualPunchYaw + (rng() - 0.5) * spec.recoilYaw * 0.5,
      -0.03,
      0.03
    );

    // 4. Settle hits: local bots resolve immediately; remote players await authoritative fireResult receipt
    if (anyHit !== 'none') {
      let botKill = false;
      let hitLocalBot = false;
      hitAgg.forEach((info, entId) => {
        const ent = this.entities.get(entId);
        const totalRaw = info.bodyDmg + info.headDmg;
        const isHead = info.headDmg > 0;
        if (ent) ent.triggerHitFlash();

        if (ent && ent.isBot) {
          hitLocalBot = true;
          const settled = resolveArmorDamage({
            weaponKey,
            bodyDmg: info.bodyDmg,
            headDmg: info.headDmg,
            armor: 0,
            hasHelmet: false,
          });
          const wouldKill = ent.alive && ent.hp <= settled.appliedHp;
          if (wouldKill) botKill = true;

          const popupPos = new THREE.Vector3(
            ent.pos.x,
            ent.pos.y + (isHead ? 2.25 : 1.75),
            ent.pos.z
          );
          this.worldPopups.push({
            id: this.popupSeq++,
            pos: popupPos,
            amount: settled.appliedHp,
            isHead,
            isKill: wouldKill,
            life: 0.65,
            maxLife: 0.65,
          });
          if (this.worldPopups.length > 10) this.worldPopups.shift();
          this.applyDamageToBot(ent, settled.appliedHp, isHead, spec.shortName, 'player');
        } else {
          // Remote human player: record pending shotId & send split body/head hit for authoritative fireResult!
          const perTargetShotId = `${shotId}:${entId}`;
          this.pendingShots.set(perTargetShotId, {
            targetId: entId,
            hitPos: info.hitPos.clone(),
            isHead,
            sentAt: performance.now(),
          });
          if (this.pendingShots.size > 48) {
            const oldestKey = this.pendingShots.keys().next().value;
            if (oldestKey) this.pendingShots.delete(oldestKey);
          }
          this.sendWs({
            type: 'hit',
            shotId: perTargetShotId,
            targetId: entId,
            targetLifeId: ent?.lifeId,
            bodyDmg: info.bodyDmg,
            headDmg: info.headDmg,
            dmg: totalRaw,
            isHead,
            weaponKey,
          });
        }
      });

      if (hitLocalBot) {
        audioEngine.playHit(anyHit === 'head', 0, botKill);
        this.hitmarker = botKill ? 'kill' : anyHit;
        window.clearTimeout(this.hitmarkerTimer);
        this.hitmarkerTimer = window.setTimeout(() => {
          this.hitmarker = 'none';
          this.emitHud(true);
        }, botKill ? 185 : 145);
      }
    }

    if (spec.canScope && this.loadout.scopeLevel > 0) {
      this.setScopeLevel(0, false);
    }

    this.emitHud(true);
  }

  private resolveKnifeStrike(heavy: boolean) {
    const spec = WEAPONS.knife;
    const range = heavy ? KNIFE_HEAVY.range : spec.range;
    const fanAngles = heavy ? [0, -0.036, 0.036] : [0, -0.058, 0.058];

    _eyeOrigin.set(
      this.player.pos.x,
      this.player.pos.y + this.player.eyeHeight,
      this.player.pos.z
    );
    this.scene.updateMatrixWorld();
    const activeHitboxes = this.hitboxes.filter((h) => h.visible);
    const targets = [...this.wallMeshes, ...activeHitboxes];

    let bestEntityHit: THREE.Intersection | null = null;
    let bestWallHit: THREE.Intersection | null = null;

    for (let i = 0; i < fanAngles.length; i++) {
      _aimEuler.set(
        THREE.MathUtils.clamp(this.player.pitch, -1.48, 1.48),
        this.player.yaw + fanAngles[i],
        0,
        'YXZ'
      );
      _aimDir.set(0, 0, -1).applyEuler(_aimEuler).normalize();
      this.raycaster.set(_eyeOrigin, _aimDir);
      this.raycaster.far = range;
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length === 0) continue;
      const h = hits[0];
      const entId = h.object.userData?.entityId as string | undefined;
      if (entId) {
        const ent = this.entities.get(entId);
        if (ent && !this.isFriendlyEntity(ent)) {
          if (!bestEntityHit || h.distance < bestEntityHit.distance) {
            bestEntityHit = h;
          }
        }
      } else if (!bestWallHit || h.distance < bestWallHit.distance) {
        bestWallHit = h;
      }
    }

    const chosenHit = bestEntityHit || bestWallHit;
    if (!chosenHit) return;

    let worldNormal: THREE.Vector3 | undefined;
    if (chosenHit.face) {
      worldNormal = chosenHit.face.normal
        .clone()
        .transformDirection(chosenHit.object.matrixWorld)
        .normalize();
    }

    const entId = chosenHit.object.userData?.entityId as string | undefined;
    if (!entId) {
      const surface = (chosenHit.object.userData?.surface as SurfaceMaterial | undefined) || 'stone';
      this.spawnImpact(chosenHit.point, true, worldNormal, 'wall', surface);
      audioEngine.playSurfaceImpact(surface, heavy ? 0.28 : 0.18);
      if (heavy) {
        this.visualPunchPitch = Math.max(-0.04, this.visualPunchPitch - 0.022);
      }
      return;
    }

    const ent = this.entities.get(entId);
    if (!ent || this.isFriendlyEntity(ent)) return;
    const hitIsHead = chosenHit.object.userData?.part === 'head';

    // Backstab detection for heavy thrust: attacker behind target looking in the same horizontal direction
    let isBackstab = false;
    if (heavy) {
      const attackerFx = -Math.sin(this.player.yaw);
      const attackerFz = -Math.cos(this.player.yaw);
      const targetFx = -Math.sin(ent.yaw);
      const targetFz = -Math.cos(ent.yaw);
      const alignDot = attackerFx * targetFx + attackerFz * targetFz;
      if (alignDot > 0.42) isBackstab = true;
    }

    const dmg = heavy
      ? isBackstab
        ? KNIFE_HEAVY.backstabDamage
        : hitIsHead
          ? KNIFE_HEAVY.headshotDamage
          : KNIFE_HEAVY.damage
      : hitIsHead
        ? spec.headshotDamage
        : spec.damage;

    ent.triggerHitFlash();
    audioEngine.playKnifeHit(heavy, isBackstab);
    this.spawnKnifeImpact(chosenHit.point, worldNormal, heavy, hitIsHead || isBackstab);

    if (heavy) {
      this.visualPunchPitch = Math.max(-0.06, this.visualPunchPitch - 0.042);
      if (isBackstab) {
        this.showBuyMessage('背刺重击！致命贯穿伤害');
      }
    }

    const shotSeq = this.shotSeq++;
    const shotId = `${this.player.id || 'local'}-knife-${shotSeq}`;

    if (ent.isBot) {
      const wouldKill = ent.alive && ent.hp <= dmg;
      const popupPos = new THREE.Vector3(
        ent.pos.x,
        ent.pos.y + (hitIsHead ? 2.25 : 1.75),
        ent.pos.z
      );
      this.worldPopups.push({
        id: this.popupSeq++,
        pos: popupPos,
        amount: dmg,
        isHead: hitIsHead || isBackstab,
        isKill: wouldKill,
        life: heavy ? 0.78 : 0.65,
        maxLife: heavy ? 0.78 : 0.65,
      });
      if (this.worldPopups.length > 10) this.worldPopups.shift();

      const killLabel = isBackstab ? 'M9 背刺' : heavy ? 'M9 重刺' : 'M9 轻斩';
      this.applyDamageToBot(ent, dmg, hitIsHead || isBackstab, killLabel, 'player');

      this.hitmarker = wouldKill ? 'kill' : hitIsHead || isBackstab ? 'head' : 'body';
      window.clearTimeout(this.hitmarkerTimer);
      this.hitmarkerTimer = window.setTimeout(() => {
        this.hitmarker = 'none';
        this.emitHud(true);
      }, wouldKill ? 210 : 160);
    } else {
      const perTargetShotId = `${shotId}:${entId}`;
      this.pendingShots.set(perTargetShotId, {
        targetId: entId,
        hitPos: chosenHit.point.clone(),
        isHead: hitIsHead || isBackstab,
        sentAt: performance.now(),
      });
      if (this.pendingShots.size > 48) {
        const oldestKey = this.pendingShots.keys().next().value;
        if (oldestKey) this.pendingShots.delete(oldestKey);
      }
      this.sendWs({
        type: 'hit',
        shotId: perTargetShotId,
        targetId: entId,
        targetLifeId: ent.lifeId,
        bodyDmg: hitIsHead ? 0 : dmg,
        headDmg: hitIsHead ? dmg : 0,
        dmg,
        isHead: hitIsHead || isBackstab,
        weaponKey: 'knife',
      });
    }
  }

  private executeKnifeLightSlash(logicTimeMs: number) {
    const now = performance.now();
    if (now < this.knifeNextAttackAt) return;
    this.knifeNextAttackAt = now + WEAPONS.knife.fireRateMs;
    this.loadout.lastShotAt = logicTimeMs;
    this.loadout.inspectTimer = 0;

    const mode = this.knifeComboIndex % 2 === 0 ? 'light-left' : 'light-right';
    this.knifeComboIndex += 1;
    this.weaponRig?.triggerKnifeSwing(mode);
    audioEngine.playKnifeSwing(false);
    this.resolveKnifeStrike(false);
    this.emitHud(true);
  }

  private executeKnifeHeavyStab() {
    if (
      !this.player.alive ||
      !this.isControlActive() ||
      this.loadout.activeSlot !== 3 ||
      this.buyMenuOpen
    ) {
      return;
    }
    const now = performance.now();
    if (now < this.knifeNextAttackAt) return;
    this.knifeNextAttackAt = now + KNIFE_HEAVY.cooldownMs;
    this.loadout.inspectTimer = 0;
    this.fovImpulse = Math.max(this.fovImpulse, 4.4);

    this.weaponRig?.triggerKnifeSwing('heavy');
    audioEngine.playKnifeSwing(true);
    this.resolveKnifeStrike(true);
    this.emitHud(true);
  }

  public startReload() {
    const weaponKey = this.getActiveWeaponKey();
    if (!weaponKey) return;
    const spec = WEAPONS[weaponKey];
    if (
      spec.kind === 'knife' ||
      this.weaponCtrl.isReloading() ||
      this.loadout.ammo[weaponKey] >= spec.magSize ||
      this.loadout.reserve[weaponKey] <= 0
    ) {
      return;
    }

    this.setScopeLevel(0, false);
    this.loadout.reloading = true;
    this.loadout.reloadStartAt = performance.now();
    this.loadout.reloadDurationMs = Math.max(1, spec.reloadMs);
    this.loadout.sprayIndex = 0;
    this.weaponCtrl.startReload(weaponKey, spec.reloadMs);
    audioEngine.playReload();
    this.emitHud(true);
  }

  private applyDamageToBot(
    bot: CombatEntity,
    dmg: number,
    isHead: boolean,
    weaponName: string,
    killer: 'player' | CombatEntity
  ) {
    if (!bot.alive) return;
    bot.hp -= dmg;
    if (killer !== 'player' && bot.hp > 0) {
      bot.triggerHitFlash();
    }
    if (bot.hp <= 0) {
      bot.deaths += 1;
      bot.score -= ECONOMY.DEATH_PENALTY;
      bot.triggerDownAnim();

      if (killer === 'player') {
        const reward = ECONOMY.KILL_REWARD + (isHead ? ECONOMY.HEADSHOT_BONUS : 0);
        this.player.kills += 1;
        this.raidKills += 1;
        if (isHead) this.player.headshots += 1;
        this.player.score += reward;
        this.sendWs({ type: 'botScore', delta: reward, isHead });
        if (!this.connected && this.gameMode === 'tdm') {
          this.incrementLocalTeamScore(this.player.team);
        }
        this.handleKillStreakBonus(isHead);
        this.spawnKillBurst(
          new THREE.Vector3(bot.pos.x, bot.pos.y + 1.25, bot.pos.z),
          isHead
        );
        audioEngine.playKillConfirm(isHead);

        // Drop a lootable supply bag in Extraction ("搜/打/撤") mode!
        if (this.gameMode === 'extraction') {
          this.spawnDropBagAt(bot.pos, `${bot.name} 的战利品包`, Math.random() > 0.6 ? 3 : 2);
        }

        this.pushKillFeed({
          id: `${Date.now()}-${Math.random()}`,
          killerName: this.player.name,
          killerTeam: this.player.team,
          victimName: bot.name,
          victimTeam: bot.team,
          weapon: weaponName,
          isHead,
          timestamp: Date.now(),
        });
      } else {
        killer.kills += 1;
        killer.score += ECONOMY.KILL_REWARD;
        if (!this.connected && this.gameMode === 'tdm' && (killer.team === 'CT' || killer.team === 'T')) {
          this.incrementLocalTeamScore(killer.team);
        }
        this.pushKillFeed({
          id: `${Date.now()}-${Math.random()}`,
          killerName: killer.name,
          killerTeam: killer.team,
          victimName: bot.name,
          victimTeam: bot.team,
          weapon: weaponName,
          isHead: false,
          timestamp: Date.now(),
        });
      }

      window.setTimeout(() => {
        if (this.disposed || !this.entities.has(bot.id)) return;
        const sp = this.pickSpawnForTeam(bot.team);
        const safe = this.findSafePosition(sp.pos.x, 0, sp.pos.z, 0.66);
        bot.pos.copy(safe);
        bot.targetPos.copy(safe);
        bot.hp = 100;
        bot.blindTimer = 0;
        bot.alive = true;
        bot.triggerRespawnAnim();
        bot.group.position.copy(bot.pos);
        this.emitHud(true);
      }, 3000);
    }
  }

  private incrementLocalTeamScore(team: TeamId) {
    if (this.teamWinner) return;
    if (team === 'CT') this.ctScore += 1;
    else this.tScore += 1;
    if (this.ctScore >= ECONOMY.TDM_WIN_TARGET) this.teamWinner = 'CT';
    else if (this.tScore >= ECONOMY.TDM_WIN_TARGET) this.teamWinner = 'T';
    if (this.teamWinner) {
      window.setTimeout(() => {
        if (this.disposed) return;
        this.ctScore = 0;
        this.tScore = 0;
        this.teamWinner = null;
        this.emitHud(true);
      }, 5000);
    }
  }

  private applyLocalDamage(
    dmg: number,
    attackerName: string,
    attackerTeam: 'CT' | 'T' | 'BOT',
    weaponLabel: string,
    isFire = false
  ) {
    if (!this.player.alive || this.playMode !== 'playing') return;
    let applied = dmg;
    if (!isFire && this.player.armor > 0) {
      const absorbed = Math.round(dmg * 0.25);
      this.player.armor = Math.max(0, this.player.armor - absorbed);
      applied = Math.max(1, dmg - Math.round(absorbed * 0.65));
    }
    this.player.hp = Math.max(0, this.player.hp - applied);
    this.damageFlash = 1;
    if (isFire) this.burningTimer = 0.55;

    if (this.player.hp <= 0) {
      this.player.deaths += 1;
      this.player.score -= ECONOMY.DEATH_PENALTY;
      this.sendWs({ type: 'botScore', delta: -ECONOMY.DEATH_PENALTY, isHead: false });
      if (!this.connected && this.gameMode === 'tdm') {
        this.incrementLocalTeamScore(this.player.team === 'CT' ? 'T' : 'CT');
      }
      this.handleLocalElimination();

      this.pushKillFeed({
        id: `${Date.now()}-${Math.random()}`,
        killerName: attackerName,
        killerTeam: attackerTeam,
        victimName: this.player.name,
        victimTeam: this.player.team,
        weapon: weaponLabel,
        isHead: false,
        timestamp: Date.now(),
      });

      window.setTimeout(() => {
        if (this.disposed) return;
        if (!this.player.alive) {
          const sp = this.pickSpawnForTeam(this.player.team);
          this.player.pos.copy(sp.pos);
          this.player.yaw = sp.yaw;
          this.resetLocalVitals();
        }
      }, 3000);
    }
    this.emitHud(true);
  }

  private updateEntities(dt: number) {
    const safeDt = Math.max(dt, 0.001);
    this.entities.forEach((ent) => {
      if (!ent.isBot) {
        if (!ent.alive) {
          ent.moveSpeed = 0;
          ent.updateHitFlash(dt);
          ent.updatePosture(dt);
          return;
        }
        const prevX = ent.pos.x;
        const prevZ = ent.pos.z;
        ent.pos.lerp(ent.targetPos, 1 - Math.exp(-16 * dt));
        ent.yaw = THREE.MathUtils.damp(ent.yaw, ent.targetYaw, 16, dt);
        ent.group.position.copy(ent.pos);
        ent.group.rotation.y = ent.yaw;

        const moved = Math.hypot(ent.pos.x - prevX, ent.pos.z - prevZ);
        const instantSpeed = moved / safeDt;
        ent.moveSpeed = THREE.MathUtils.damp(ent.moveSpeed, instantSpeed, 14, dt);
        if (moved > 0.01) {
          ent.walkPhase += dt * (ent.crouching ? 7.5 : 11);
        }
        ent.updateHitFlash(dt);
        ent.updatePosture(dt);
        return;
      }

      if (!ent.alive) {
        ent.moveSpeed = 0;
        ent.updateHitFlash(dt);
        ent.updatePosture(dt);
        return;
      }

      if (ent.blindTimer > 0) {
        ent.blindTimer = Math.max(0, ent.blindTimer - dt);
      }

      ent.aiTimer -= dt;
      if (ent.aiTimer <= 0) {
        ent.aiTimer = .13;
        if(!this.planner08?.direct(ent)){
          const angle=Math.random()*Math.PI*2;
          ent.aiDir.set(Math.cos(angle),0,Math.sin(angle));
        }
      }

      const prevBotX = ent.pos.x;
      const prevBotZ = ent.pos.z;
      const closing=ent.pos.distanceTo(this.player.pos)>27 && ent.blindTimer<=0;
      const speed=ent.blindTimer>0?1.8:closing?7.6:4.2;
      ent.tactical=closing ? 1+Math.floor((ent.walkPhase%4.41)/4.41*99) : 0;
      const step = speed * dt;
      let nx = ent.pos.x + ent.aiDir.x * step;
      let nz = ent.pos.z + ent.aiDir.z * step;

      // Soft entity-entity & entity-player radial separation so operators never clip through each other
      const minSep = 1.02;
      if (this.playMode === 'playing' && this.player.alive && Math.abs(this.player.pos.y - ent.pos.y) < 1.5) {
        const pdx = nx - this.player.pos.x;
        const pdz = nz - this.player.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd > 0.001 && pd < minSep) {
          const push = (minSep - pd) * 0.5;
          nx += (pdx / pd) * push;
          nz += (pdz / pd) * push;
        }
      }
      this.entities.forEach((other) => {
        if (other === ent || !other.alive || Math.abs(other.pos.y - ent.pos.y) > 1.5) return;
        const odx = nx - other.pos.x;
        const odz = nz - other.pos.z;
        const od = Math.hypot(odx, odz);
        if (od > 0.001 && od < minSep) {
          const push = (minSep - od) * 0.5;
          nx += (odx / od) * push;
          nz += (odz / od) * push;
        }
      });

      if (
        Math.abs(nx) < field(this.mapId).limitX &&
        Math.abs(nz) < field(this.mapId).limitZ &&
        !this.checkAabb(nx, 0.12, nz, 1.72, 0.64) &&
        !this.hitsRampUnderside(nx, 0, nz, 1.72, 0.64)
      ) {
        ent.pos.x = nx;
        ent.pos.z = nz;
        ent.walkPhase += dt * 9;
      } else {
        ent.aiTimer = 0;
      }

      const botMoved = Math.hypot(ent.pos.x - prevBotX, ent.pos.z - prevBotZ);
      ent.moveSpeed = THREE.MathUtils.damp(ent.moveSpeed, botMoved / safeDt, 12, dt);

      // Find nearest hostile target (respecting TDM teams: allied bots fight enemy bots!)
      let targetPos: THREE.Vector3 | null = null;
      let targetEntity: CombatEntity | 'player' | null = null;
      let bestDist = this.mapId==='dust2'?54:this.mapId==='warehouse'?29:40;

      const playerIsHostile = this.gameMode !== 'tdm' || ent.team !== this.player.team;
      if (this.playMode === 'playing' && this.player.alive && playerIsHostile) {
        const dPlayer = ent.pos.distanceTo(this.player.pos);
        if (dPlayer < bestDist) {
          bestDist = dPlayer;
          targetPos = this.player.pos;
          targetEntity = 'player';
        }
      }

      this.entities.forEach((other) => {
        if (other === ent || !other.alive || !other.isBot) return;
        const hostile = this.gameMode !== 'tdm' || other.team !== ent.team;
        if (!hostile) return;
        const dOther = ent.pos.distanceTo(other.pos);
        if (dOther < bestDist) {
          bestDist = dOther;
          targetPos = other.pos;
          targetEntity = other;
        }
      });

      if (ent.blindTimer > 0) {
        ent.yaw += dt * 4.2;
      } else if (targetPos) {
        _tmpVecB.subVectors(targetPos, ent.pos);
        ent.yaw = Math.atan2(-_tmpVecB.x, -_tmpVecB.z);
      } else {
        ent.yaw = Math.atan2(-ent.aiDir.x, -ent.aiDir.z);
      }

      ent.group.position.copy(ent.pos);
      ent.group.rotation.y = ent.yaw;

      if (this.playMode === 'playing' && ent.blindTimer <= 0 && targetPos && targetEntity) {
        ent.shootCooldown -= dt;
        if (ent.shootCooldown <= 0) {
          ent.shootCooldown = 1.2 + Math.random() * 0.9;
          _tmpVecA.set(ent.pos.x, ent.pos.y + 1.52, ent.pos.z);
          _tmpVecC.set(targetPos.x, targetPos.y + 1.32, targetPos.z);

          if (!this.segmentIntersectsSmoke(_tmpVecA, _tmpVecC)) {
            _tmpVecB.subVectors(_tmpVecC, _tmpVecA).normalize();
            this.raycaster.set(_tmpVecA, _tmpVecB);
            this.raycaster.far = bestDist;
            const wallHits = this.raycaster.intersectObjects(this.wallMeshes, false);

            if (wallHits.length === 0) {
              ent.triggerFireAnim();
              const aimEnd = _tmpVecC
                .clone()
                .add(
                  new THREE.Vector3(
                    (Math.random() - 0.5) * 1.1,
                    (Math.random() - 0.5) * 0.5,
                    (Math.random() - 0.5) * 1.1
                  )
                );
              this.spawnTracer(_tmpVecA.clone(), aimEnd, 0xffe066);
              const dToMe = ent.pos.distanceTo(this.player.pos);
              audioEngine.playShot('ak47', Math.max(0.03, 0.25 * (1 - dToMe / 55)));
              if (Math.random() < 0.32) {
                if (targetEntity === 'player') {
                  this.applyLocalDamage(15, ent.name, ent.team, 'AK-47', false);
                } else {
                  this.applyDamageToBot(targetEntity, 26, false, 'AK-47', ent);
                }
              }
            }
          }
        }
      }

      ent.updateHitFlash(dt);
      ent.updatePosture(dt);
    });
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffe073) {
    const dir = _tmpVecB.subVectors(end, start);
    const len = dir.length();
    if (len < 0.2) return;

    // Enforce tracer quota so rapid-fire Negev/P90 never bloat draw calls
    if (this.tracers.length >= MAX_TRACERS) {
      const old = this.tracers.shift();
      if (old) {
        this.scene.remove(old.mesh);
        old.mat.dispose();
      }
    }

    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(this.tracerGeo, mat);
    beam.position.copy(start).addScaledVector(dir, 0.5);
    beam.scale.set(1, len, 1);
    beam.quaternion.setFromUnitVectors(_upAxis, dir.normalize());
    this.scene.add(beam);
    this.tracers.push({ mesh: beam, mat, life: 0.085, maxLife: 0.085 });
  }

  private countImpacts(isDecal: boolean): number {
    let n = 0;
    for (let i = 0; i < this.impacts.length; i++) {
      if (Boolean(this.impacts[i].isDecal) === isDecal) n++;
    }
    return n;
  }

  private evictOldestImpact(isDecal: boolean) {
    for (let i = 0; i < this.impacts.length; i++) {
      if (Boolean(this.impacts[i].isDecal) === isDecal) {
        const old = this.impacts[i];
        this.scene.remove(old.mesh);
        if (old.disposeMat && old.fadeMat) old.fadeMat.dispose();
        this.impacts.splice(i, 1);
        return;
      }
    }
  }

  private spawnImpact(
    point: THREE.Vector3,
    leaveDecal: boolean,
    normal?: THREE.Vector3,
    kind: 'wall' | 'body' | 'head' = 'wall',
    surface: SurfaceMaterial = 'stone'
  ) {
    const nrm = normal ? normal.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const isHead = kind === 'head';
    const isEntity = kind === 'body' || kind === 'head';

    // Separate transient particle quota vs persistent decal quota so decals NEVER starve new sparks
    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - 10) {
      this.evictOldestImpact(false);
    }

    // 1. Expanding luminous hit shockwave ring (material-differentiated on walls!)
    const ringCol = isHead
      ? 0xff4f32
      : isEntity
        ? 0xffd54f
        : surface === 'metal'
          ? 0xffd25a
          : surface === 'wood'
            ? 0xe8b572
            : surface === 'grass'
              ? 0xa4c977
              : 0xfff0c2;
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: isEntity ? 0.95 : surface === 'metal' ? 0.88 : 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
    ring.position.copy(point).addScaledVector(nrm, 0.045);
    if (isEntity) {
      ring.lookAt(this.camera.position);
    } else {
      ring.lookAt(point.x + nrm.x, point.y + nrm.y, point.z + nrm.z);
    }
    ring.scale.setScalar(isHead ? 1.1 : surface === 'metal' ? 0.85 : 0.68);
    this.scene.add(ring);
    this.impacts.push({
      mesh: ring,
      life: isHead ? 0.24 : 0.18,
      maxLife: isHead ? 0.24 : 0.18,
      expandRate: isHead ? 10.5 : isEntity ? 7.8 : surface === 'metal' ? 6.4 : 4.8,
      fadeMat: ringMat,
      disposeMat: true,
      faceCamera: isEntity,
    });

    // 2. Directional flying sparks / wood splinters / stone chips along surface normal
    const sparkCount = isHead ? 9 : isEntity ? 7 : surface === 'metal' ? 7 : surface === 'wood' ? 5 : surface === 'grass' ? 3 : 4;
    const sparkHex = isHead
      ? 0xff6e38
      : isEntity
        ? 0xffe266
        : surface === 'metal'
          ? 0xffb833
          : surface === 'wood'
            ? 0xd69648
            : surface === 'grass'
              ? 0x8bb858
              : 0xede2c4;
    const useAdditiveSparks = isEntity || surface === 'metal';
    for (let i = 0; i < sparkCount; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 && useAdditiveSparks ? 0xfff8cf : sparkHex,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: useAdditiveSparks ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(point).addScaledVector(nrm, 0.04);

      const speedBase = isHead ? 6.4 : surface === 'metal' ? 5.8 : surface === 'wood' ? 4.2 : 3.8;
      const vel = new THREE.Vector3(
        nrm.x + (Math.random() - 0.5) * 1.65,
        nrm.y + (Math.random() - 0.25) * 1.45,
        nrm.z + (Math.random() - 0.5) * 1.65
      )
        .normalize()
        .multiplyScalar(speedBase + Math.random() * 3.5);
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(isHead ? 1.25 : surface === 'wood' ? 1.15 : 0.92);
      this.scene.add(sp);
      const life = 0.2 + Math.random() * 0.1;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 13.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }

    // 3. Wall impact: surface-tinted dust puff + separate-quota bullet hole decal
    if (leaveDecal) {
      const puffCol =
        surface === 'wood'
          ? 0xdcb47a
          : surface === 'grass'
            ? 0x97a86b
            : surface === 'metal'
              ? 0xffe4a8
              : 0xf4e3be;
      const puffMat = new THREE.MeshBasicMaterial({
        color: puffCol,
        transparent: true,
        opacity: surface === 'metal' ? 0.35 : 0.54,
        depthWrite: false,
      });
      const puff = new THREE.Mesh(this.dustPuffGeo, puffMat);
      puff.position.copy(point).addScaledVector(nrm, 0.08);
      this.scene.add(puff);
      this.impacts.push({
        mesh: puff,
        life: 0.3,
        maxLife: 0.3,
        vel: nrm.clone().multiplyScalar(0.9).add(new THREE.Vector3(0, 0.45, 0)),
        expandRate: 3.4,
        fadeMat: puffMat,
        disposeMat: true,
      });

      if (this.countImpacts(true) >= MAX_DECAL_IMPACTS) {
        this.evictOldestImpact(true);
      }
      const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
      decal.position.copy(point);
      if (normal) {
        decal.position.addScaledVector(nrm, 0.016);
        decal.lookAt(point.x + nrm.x, point.y + nrm.y, point.z + nrm.z);
      } else {
        decal.lookAt(this.camera.position);
      }
      this.scene.add(decal);
      this.impacts.push({ mesh: decal, life: 6.5, maxLife: 6.5, isDecal: true });
    }
  }

  private spawnShellCasing(
    eyeOrigin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3
  ) {
    if (!this.scene) return;
    if (this.shellCasings.length >= 14) {
      const old = this.shellCasings.shift();
      if (old) this.scene.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position
      .copy(eyeOrigin)
      .addScaledVector(right, 0.19)
      .addScaledVector(_upAxis, -0.11)
      .addScaledVector(forward, 0.36);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    this.scene.add(mesh);

    const vel = new THREE.Vector3()
      .copy(right)
      .multiplyScalar(1.9 + Math.random() * 1.1)
      .addScaledVector(_upAxis, 1.35 + Math.random() * 0.75)
      .addScaledVector(forward, -0.35 + (Math.random() - 0.5) * 0.4);
    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24,
      (Math.random() - 0.5) * 24
    );
    this.shellCasings.push({ mesh, vel, rotVel, life: 0.75 });
  }

  private spawnRadialBurst(
    origin: THREE.Vector3,
    colorHex: number,
    ringCount = 1,
    sparkCount = 8,
    scale = 1.6,
    upBoost = 4.2
  ) {
    if (!this.scene) return;
    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - (ringCount + sparkCount + 2)) {
      this.evictOldestImpact(false);
    }

    for (let r = 0; r < ringCount; r++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: r === 0 ? colorHex : 0xfff8dc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
      ring.position.copy(origin).add(new THREE.Vector3(0, r * 0.16, 0));
      ring.rotation.x = -Math.PI / 2;
      ring.scale.setScalar(scale * (0.7 + r * 0.45));
      this.scene.add(ring);
      const life = 0.28 + r * 0.1;
      this.impacts.push({
        mesh: ring,
        life,
        maxLife: life,
        expandRate: (8.5 + r * 4.5) * scale,
        fadeMat: ringMat,
        disposeMat: true,
      });
    }

    for (let i = 0; i < sparkCount; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? colorHex : 0xfffbe6,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(origin);
      const ang = (i / Math.max(1, sparkCount)) * Math.PI * 2 + Math.random() * 0.35;
      const horiz = (2.4 + Math.random() * 3.4) * Math.min(1.6, scale * 0.75);
      const vel = new THREE.Vector3(
        Math.cos(ang) * horiz,
        upBoost * (0.55 + Math.random() * 0.65),
        Math.sin(ang) * horiz
      );
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(1.0 + Math.random() * 0.55);
      this.scene.add(sp);
      const life = 0.28 + Math.random() * 0.18;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 11.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }
  }

  private spawnKnifeImpact(
    point: THREE.Vector3,
    normal: THREE.Vector3 | undefined,
    heavy: boolean,
    isCrit: boolean
  ) {
    const nrm = normal ? normal.clone().normalize() : new THREE.Vector3(0, 0.3, 1);
    while (this.countImpacts(false) >= MAX_TRANSIENT_IMPACTS - 14) {
      this.evictOldestImpact(false);
    }

    // Crisp anime slash flash ring facing camera
    const ringCol = isCrit ? 0xff4632 : heavy ? 0xff9e3d : 0x9cf0ff;
    const ringMat = new THREE.MeshBasicMaterial({
      color: ringCol,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.impactRingGeo, ringMat);
    ring.position.copy(point);
    ring.lookAt(this.camera.position);
    ring.scale.setScalar(heavy ? 1.55 : 0.95);
    this.scene.add(ring);
    this.impacts.push({
      mesh: ring,
      life: heavy ? 0.28 : 0.2,
      maxLife: heavy ? 0.28 : 0.2,
      expandRate: heavy ? 14.5 : 9.5,
      fadeMat: ringMat,
      disposeMat: true,
      faceCamera: true,
    });

    const count = heavy ? 12 : 7;
    for (let i = 0; i < count; i++) {
      const sm = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfff8dc : ringCol,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sp = new THREE.Mesh(this.sparkGeo, sm);
      sp.position.copy(point);
      const speed = (heavy ? 7.5 : 5.2) + Math.random() * 4.2;
      const vel = new THREE.Vector3(
        nrm.x + (Math.random() - 0.5) * 2.1,
        nrm.y + (Math.random() - 0.2) * 1.8,
        nrm.z + (Math.random() - 0.5) * 2.1
      )
        .normalize()
        .multiplyScalar(speed);
      sp.quaternion.setFromUnitVectors(_upAxis, vel.clone().normalize());
      sp.scale.setScalar(heavy ? 1.45 : 1.05);
      this.scene.add(sp);
      const life = heavy ? 0.3 : 0.22;
      this.impacts.push({
        mesh: sp,
        life,
        maxLife: life,
        vel,
        gravity: 12.5,
        fadeMat: sm,
        disposeMat: true,
      });
    }
  }

  private spawnKillBurst(pos: THREE.Vector3, isHead: boolean) {
    // Radiant anime elimination starburst + rising wind petals/sparks
    this.spawnRadialBurst(
      pos,
      isHead ? 0xff5a36 : 0xffcf56,
      2,
      isHead ? 14 : 10,
      isHead ? 2.1 : 1.65,
      6.4
    );
  }

  private clearTacticalEffects() {
    this.activeGrenades.forEach((g) => this.scene?.remove(g.mesh));
    this.activeGrenades = [];
    this.shellCasings.forEach((s) => this.scene?.remove(s.mesh));
    this.shellCasings = [];
    this.smokeClouds.forEach((s) => {
      this.scene?.remove(s.group);
      s.mat.dispose();
    });
    this.smokeClouds = [];
    this.fireZones.forEach((f) => this.scene?.remove(f.group));
    this.fireZones = [];
    this.flashBursts.forEach((fb) => this.scene?.remove(fb.light));
    this.flashBursts = [];
  }

  private updateEffects(dt: number) {
    for (let i = this.shellCasings.length - 1; i >= 0; i--) {
      const sh = this.shellCasings[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        this.scene.remove(sh.mesh);
        this.shellCasings.splice(i, 1);
        continue;
      }
      sh.vel.y -= 14.5 * dt;
      sh.mesh.position.addScaledVector(sh.vel, dt);
      if (sh.mesh.position.y < 0.03) {
        sh.mesh.position.y = 0.03;
        sh.vel.y = Math.abs(sh.vel.y) * 0.35;
        sh.vel.x *= 0.72;
        sh.vel.z *= 0.72;
      }
      sh.mesh.rotation.x += sh.rotVel.x * dt;
      sh.mesh.rotation.y += sh.rotVel.y * dt;
      sh.mesh.rotation.z += sh.rotVel.z * dt;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      tr.mat.opacity = Math.max(0, (tr.life / tr.maxLife) * 0.88);
      if (tr.life <= 0) {
        this.scene.remove(tr.mesh);
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        this.scene.remove(imp.mesh);
        if (imp.disposeMat && imp.fadeMat) imp.fadeMat.dispose();
        this.impacts.splice(i, 1);
        continue;
      }
      const frac = imp.life / Math.max(0.001, imp.maxLife);
      if (imp.vel) {
        if (imp.gravity) imp.vel.y -= imp.gravity * dt;
        imp.mesh.position.addScaledVector(imp.vel, dt);
        if (imp.gravity && imp.vel.lengthSq() > 0.01) {
          imp.mesh.quaternion.setFromUnitVectors(_upAxis, _tmpVecC.copy(imp.vel).normalize());
        }
      }
      if (imp.expandRate) {
        imp.mesh.scale.addScalar(imp.expandRate * dt);
      }
      if (imp.faceCamera) {
        imp.mesh.lookAt(this.camera.position);
      }
      if (imp.fadeMat) {
        imp.fadeMat.opacity = frac * frac;
      }
    }

    // Update rising Windpost floating damage numbers
    for (let i = this.worldPopups.length - 1; i >= 0; i--) {
      const wp = this.worldPopups[i];
      wp.life -= dt;
      wp.pos.y += dt * 1.15;
      if (wp.life <= 0) {
        this.worldPopups.splice(i, 1);
      }
    }

    for (let i = this.activeGrenades.length - 1; i >= 0; i--) {
      const g = this.activeGrenades[i];
      g.fuse -= dt;
      g.vel.y -= GRENADE_GRAVITY * dt;

      const nx = g.pos.x + g.vel.x * dt;
      const ny = g.pos.y + g.vel.y * dt;
      const nz = g.pos.z + g.vel.z * dt;
      let bounced = false;

      if (this.checkAabb(nx, g.pos.y, g.pos.z, 0.14, 0.12)) {
        g.vel.x *= -0.45;
        g.vel.z *= 0.8;
        bounced = true;
      } else {
        g.pos.x = nx;
      }

      if (this.checkAabb(g.pos.x, g.pos.y, nz, 0.14, 0.12)) {
        g.vel.z *= -0.45;
        g.vel.x *= 0.8;
        bounced = true;
      } else {
        g.pos.z = nz;
      }

      let hitGround = false;
      if (ny <= 0.09) {
        g.pos.y = 0.09;
        if (Math.abs(g.vel.y) > 1.2) {
          g.vel.y = Math.abs(g.vel.y) * 0.44;
          g.vel.x *= 0.72;
          g.vel.z *= 0.72;
          bounced = true;
          hitGround = true;
        } else {
          g.vel.y = 0;
          g.vel.x *= 0.86;
          g.vel.z *= 0.86;
          hitGround = true;
        }
      } else if (this.checkAabb(g.pos.x, ny, g.pos.z, 0.14, 0.12)) {
        g.vel.y *= -0.42;
        bounced = true;
        if (g.vel.y > 0) hitGround = true;
      } else {
        g.pos.y = ny;
      }

      if (bounced && g.bounces < 4) {
        g.bounces += 1;
        const d = g.pos.distanceTo(this.player.pos);
        audioEngine.playGrenadeBounce(Math.max(0.02, 0.22 * (1 - d / 35)));
      }

      g.mesh.position.copy(g.pos);
      g.mesh.rotation.x += dt * 7;
      g.mesh.rotation.z += dt * 5;

      const shouldDetonate = g.fuse <= 0 || (g.type === 'molotov' && hitGround);
      if (shouldDetonate) {
        this.scene.remove(g.mesh);
        this.activeGrenades.splice(i, 1);
        this.detonateGrenade(g);
      }
    }

    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.life -= dt;
      const age = sc.maxLife - sc.life;
      const expand = Math.min(1, 0.25 + age * 1.4);
      sc.group.scale.setScalar(expand);
      sc.group.rotation.y += dt * 0.12;
      sc.mat.opacity = sc.life < 2 ? Math.max(0, (sc.life / 2) * 0.88) : 0.88;
      if (sc.life <= 0) {
        this.scene.remove(sc.group);
        sc.mat.dispose();
        this.smokeClouds.splice(i, 1);
      }
    }

    const tNow = performance.now() * 0.012;
    for (let i = this.fireZones.length - 1; i >= 0; i--) {
      const fz = this.fireZones[i];
      fz.life -= dt;
      fz.tickAccum -= dt;
      const fade = fz.life < 1.2 ? Math.max(0.05, fz.life / 1.2) : 1;
      fz.light.intensity = (4.5 + Math.sin(tNow * 2 + i) * 1.4) * fade;
      for (let j = 0; j < fz.flames.length; j++) {
        const fl = fz.flames[j];
        const flicker = (0.75 + 0.4 * Math.sin(tNow * 1.7 + j * 1.9)) * fade;
        fl.scale.set(0.9, flicker, 0.9);
      }

      if (fz.tickAccum <= 0) {
        fz.tickAccum = 0.35;
        if (this.playMode === 'playing' && this.player.alive) {
          const dMe = Math.hypot(this.player.pos.x - fz.center.x, this.player.pos.z - fz.center.z);
          if (dMe < fz.radius && Math.abs(this.player.pos.y - fz.center.y) < 1.8) {
            this.applyLocalDamage(12, fz.throwerName, 'BOT', '燃烧弹', true);
          }
        }
        this.entities.forEach((ent) => {
          if (!ent.alive) return;
          if (this.isFriendlyEntity(ent) && fz.isLocalThrower) return;
          const dEnt = Math.hypot(ent.pos.x - fz.center.x, ent.pos.z - fz.center.z);
          if (dEnt < fz.radius && Math.abs(ent.pos.y - fz.center.y) < 1.8) {
            if (ent.isBot) {
              this.applyDamageToBot(ent, 16, false, '燃烧弹', 'player');
            } else if (fz.isLocalThrower) {
              this.sendWs({ type: 'hit', targetId: ent.id, dmg: 14, isHead: false, weaponKey: 'molotov' });
            }
          }
        });
      }

      if (fz.life <= 0) {
        this.scene.remove(fz.group);
        this.fireZones.splice(i, 1);
      }
    }

    for (let i = this.flashBursts.length - 1; i >= 0; i--) {
      const fb = this.flashBursts[i];
      fb.life -= dt;
      fb.light.intensity = Math.max(0, (fb.life / 0.2) * 18);
      if (fb.life <= 0) {
        this.scene.remove(fb.light);
        this.flashBursts.splice(i, 1);
      }
    }

    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 4.5);
    if (this.flashBlind > 0) this.flashBlind = Math.max(0, this.flashBlind - dt * 0.34);
    if (this.portalFlash > 0) this.portalFlash = Math.max(0, this.portalFlash - dt * 2.8);
    if (this.burningTimer > 0) this.burningTimer = Math.max(0, this.burningTimer - dt);
  }

  private pushKillFeed(entry: KillFeedEntry) {
    this.killFeed = [entry, ...this.killFeed].slice(0, 5);
    this.emitHud(true);
  }

  private buildScoreboard(): ScoreboardRow[] {
    const rows: ScoreboardRow[] = [
      {
        id: this.player.id || 'local',
        name: this.player.name,
        team: this.player.team,
        isSelf: true,
        isBot: false,
        alive: this.player.alive,
        score: this.player.score,
        kills: this.player.kills,
        deaths: this.player.deaths,
        headshots: this.player.headshots,
      },
    ];
    this.entities.forEach((ent) => {
      rows.push({
        id: ent.id,
        name: ent.name,
        team: ent.team,
        isSelf: false,
        isBot: ent.isBot,
        alive: ent.alive,
        score: ent.score,
        kills: ent.kills,
        deaths: ent.deaths,
        headshots: ent.headshots,
      });
    });
    rows.sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
    return rows;
  }

  private buildRadarBlips(): RadarBlip[] {
    const blips: RadarBlip[] = [];
    if (this.gameMode === 'extraction') {
      this.extractionZones.forEach((ez) => {
        blips.push({ id: ez.id, x: ez.x, z: ez.z, kind: 'extract' });
      });
      this.lootCrates.forEach((c) => {
        if (!c.state.opened) {
          blips.push({
            id: c.state.id,
            x: c.state.x,
            z: c.state.z,
            kind: 'loot',
            tier: c.state.tier,
          });
        }
      });
    }
    this.portals.forEach((p) => {
      blips.push({ id: p.id, x: p.x, z: p.z, kind: 'portal' });
    });
    this.jumpPads.forEach((j) => {
      blips.push({ id: j.id, x: j.x, z: j.z, kind: 'jumppad' });
    });
    this.entities.forEach((ent) => {
      if (!ent.alive) return;
      blips.push({
        id: ent.id,
        x: ent.pos.x,
        z: ent.pos.z,
        kind: this.isFriendlyEntity(ent) ? 'ally' : 'enemy',
      });
    });
    this.smokeClouds.forEach((s, i) => {
      blips.push({ id: `s-${i}`, x: s.center.x, z: s.center.z, kind: 'smoke' });
    });
    this.fireZones.forEach((f, i) => {
      blips.push({ id: `f-${i}`, x: f.center.x, z: f.center.z, kind: 'fire' });
    });
    return blips;
  }

  private projectDamagePopups(): DamagePopup[] {
    if (this.worldPopups.length === 0 || !this.camera) return [];
    const out: DamagePopup[] = [];
    for (let i = 0; i < this.worldPopups.length; i++) {
      const wp = this.worldPopups[i];
      _tmpVecA.copy(wp.pos).project(this.camera);
      if (_tmpVecA.z < -1 || _tmpVecA.z > 1) continue;
      const x = (_tmpVecA.x * 0.5 + 0.5) * 100;
      const y = (-_tmpVecA.y * 0.5 + 0.5) * 100;
      if (x < -10 || x > 110 || y < -10 || y > 110) continue;
      out.push({
        id: wp.id,
        x,
        y,
        amount: wp.amount,
        armorAbsorbed: wp.armorAbsorbed,
        isHead: wp.isHead,
        isKill: wp.isKill,
        alpha: Math.min(1, (wp.life / Math.max(0.01, wp.maxLife)) * 2.2),
      });
    }
    return out;
  }

  private emitHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 50) return;
    this.lastHudPush = now;

    const cutoff = Date.now() - 6500;
    if (this.killFeed.some((k) => k.timestamp < cutoff)) {
      this.killFeed = this.killFeed.filter((k) => k.timestamp >= cutoff);
    }

    let botCount = 0;
    this.entities.forEach((e) => {
      if (e.isBot) botCount++;
    });

    const respawnSeconds = this.player.alive
      ? 0
      : Math.max(0, Math.ceil((this.player.respawnEndsAt - now) / 1000));

    const resLabel =
      this.quality === 'auto'
        ? '自动流畅 (≤1080p)'
        : this.quality === '4k'
          ? '4K UHD (3840×2160)'
          : this.quality === '1080p'
            ? '1080p FHD'
            : 'Native';

    const activeWeaponKey = this.getActiveWeaponKey();
    const ammo = activeWeaponKey ? this.loadout.ammo[activeWeaponKey] : 0;
    const reserve = activeWeaponKey ? this.loadout.reserve[activeWeaponKey] : 0;

    this.onHudUpdate({
      hp: this.player.hp,
      armor: this.player.armor,
      hasHelmet: this.player.hasHelmet,
      score: this.player.score,
      killStreak: this.player.killStreak,
      streakBanner: this.streakBanner,
      alive: this.player.alive,
      respawnSeconds,
      activeSlot: this.loadout.activeSlot,
      primaryWeapon: this.loadout.primaryWeapon,
      secondaryWeapon: this.loadout.secondaryWeapon,
      activeWeaponKey,
      activeGrenade: this.loadout.activeGrenade,
      grenades: { ...this.loadout.grenades },
      grenadeCharging: this.loadout.grenadeCharging,
      ammo,
      reserve,
      reloading: this.weaponCtrl.isReloading(),
      reloadProgress: this.weaponCtrl.getReloadProgress(),
      scopeLevel: this.loadout.scopeLevel,
      flashBlind: this.flashBlind,
      portalFlash: this.portalFlash,
      burning: this.burningTimer > 0,
      buyMenuOpen: this.buyMenuOpen,
      buyMessage: this.buyMessage,
      fps: this.currentFps,
      resolutionLabel: resLabel,
      quality: this.quality,
      mapId: this.mapId,
      gameMode: this.gameMode,
      playerTeam: this.player.team,
      ctScore: this.ctScore,
      tScore: this.tScore,
      teamWinner: this.teamWinner,
      pingMs: this.pingMs,
      roomId: this.player.roomId,
      roomPlayerCount: Math.max(1, this.roomPlayerCount),
      connected: this.connected,
      pointerLocked: this.pointerLocked,
      playMode: this.playMode,
      dragLookFallback: this.dragLookFallback,
      crosshairSpreadPx: Math.round(this.crosshairSpreadPx),
      hitmarker: this.hitmarker,
      damagePopups: this.projectDamagePopups(),
      damageFlash: this.damageFlash,
      botCount,
      playerX: this.player.pos.x,
      playerZ: this.player.pos.z,
      playerYaw: this.player.yaw,
      radarBlips: this.buildRadarBlips(),
      radarWalls: this.radarWalls,
      scoreboard: this.buildScoreboard(),
      killFeed: this.killFeed,
      lobbyStats: this.lobbyStats,
      serverError: this.serverError,
      webglError: this.webglError,
      isFirefox: this.isFirefox,
      crouchBinding: this.crouchBinding,
      crouching: this.player.crouching,
      raidTimeLeft: Math.ceil(this.raidTimeLeft),
      stormRadius: Math.round(this.stormRadius),
      inStorm: this.inStorm,
      backpackItems: this.backpackItems,
      backpackValue: this.backpackValue,
      stashTotal: this.stashTotal,
      nearbyLootLabel: this.nearbyCrate?.state.label ?? null,
      nearbyLootTier: this.nearbyCrate?.state.tier ?? null,
      extractProgress: this.extractProgress,
      extractZoneName: this.extractZoneName,
      extractionSummary: this.extractionSummary,
    });
  }

  // ==================== Loop & Software WebGL Pacing ====================
  private afterDraw(cb: () => void) {
    if (this.disposed || !this.renderer) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    this.lastTickMs = performance.now();
    this.pingInterval = window.setInterval(() => {
      this.sendWs({ type: 'ping', t: performance.now() });
    }, 2000);

    this.syncInterval = window.setInterval(() => {
      if (this.playMode === 'playing' && this.player.id && this.player.alive) {
        const activeKey = this.getActiveWeaponKey() || 'usps';
        this.sendWs({
          type: 'state',
          x: this.player.pos.x,
          y: this.player.pos.y,
          z: this.player.pos.z,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          crouching: this.player.crouching,
          ...(this.footwork.net?{m:this.footwork.net}:{}),
          weaponKey: activeKey,
        });
      }
    }, 40);

    const weaponCbs = this.buildWeaponCallbacks();

    const tick = () => {
      if (this.disposed || !this.renderer) return;
      const now = performance.now();
      const rawDeltaMs = Math.max(1, now - this.lastTickMs);
      const dt = Math.min(0.05, rawDeltaMs / 1000);
      this.lastTickMs = now;

      // Update player pose & world physics FIRST, then run 120Hz weapon clock on fresh logical pose!
      this.updatePhysics(dt);
      this.weaponCtrl.update(rawDeltaMs, weaponCbs);
      this.updateEntities(dt);
      this.updateEffects(dt);

      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      if (this.weaponRig && this.weaponRig.pivot.visible) {
        this.renderer.clearDepth();
        this.renderer.render(this.viewmodelScene, this.viewmodelCamera);
      }

      this.fpsFrames += 1;
      if (now - this.fpsWindowStart >= 500) {
        this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsWindowStart));
        this.fpsFrames = 0;
        this.fpsWindowStart = now;
      }

      this.emitHud(false);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  // ==================== DOM Input Event Listeners ====================
  private handlePointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer?.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.dragLookFallback = false;
    } else if (
      this.playMode === 'playing' &&
      !this.dragLookFallback &&
      !this.buyMenuOpen &&
      !this.extractionSummary
    ) {
      this.playMode = 'lobby';
      this.mouseDown = false;
      this.weaponCtrl.clearInputs(false);
      this.loadout.grenadeCharging = 'none';
      this.hideTrajectory();
      this.setScopeLevel(0, false);
      this.keys = {};
      this.unlockBrowserShortcuts();
      if (this.weaponRig) this.weaponRig.pivot.visible = false;
    }
    this.emitHud(true);
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.player.alive || this.playMode !== 'playing' || this.buyMenuOpen) return;
    if (!this.pointerLocked && !(this.dragLookFallback && this.dragLooking)) return;
    const zoomScale =
      this.loadout.scopeLevel === 2 ? 0.22 : this.loadout.scopeLevel === 1 ? 0.42 : 1;
    const sens = this.sensitivity * zoomScale;
    this.player.yaw -= e.movementX * sens;
    this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - e.movementY * sens, -1.48, 1.48);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.footwork.blocked) return;
    this.footwork.cancelRun();
    if (this.playMode !== 'playing' || this.buyMenuOpen) return;
    const target = e.target as HTMLElement | null;
    if (target && target !== this.renderer?.domElement) return;

    audioEngine.unlock();

    if (this.loadout.activeSlot === 4 && this.player.alive && this.isControlActive()) {
      if (e.button === 0 && this.loadout.grenades[this.loadout.activeGrenade] > 0) {
        this.loadout.grenadeCharging = 'high';
        this.emitHud(true);
        return;
      }
      if (e.button === 2 && this.loadout.grenades[this.loadout.activeGrenade] > 0) {
        this.loadout.grenadeCharging = 'low';
        this.emitHud(true);
        return;
      }
    }

    if (this.loadout.activeSlot === 3 && this.player.alive && this.isControlActive()) {
      if (e.button === 2) {
        this.executeKnifeHeavyStab();
        return;
      }
    }

    if (this.pointerLocked) {
      if (e.button === 0) {
        this.mouseDown = true;
        this.weaponCtrl.pressTrigger();
        this.weaponCtrl.flushImmediateClick(this.buildWeaponCallbacks());
      } else if (e.button === 2) {
        this.cycleScope();
      }
    } else if (this.dragLookFallback) {
      if (e.button === 2) {
        const activeKey = this.getActiveWeaponKey();
        if (activeKey && WEAPONS[activeKey].canScope) {
          this.cycleScope();
        } else {
          this.dragLooking = true;
        }
      } else if (e.button === 0) {
        this.dragLooking = true;
        this.mouseDown = true;
        this.weaponCtrl.pressTrigger();
        this.weaponCtrl.flushImmediateClick(this.buildWeaponCallbacks());
      }
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (this.loadout.grenadeCharging !== 'none' && (e.button === 0 || e.button === 2)) {
      this.releaseGrenadeThrow();
    }
    if (e.button === 0) {
      this.mouseDown = false;
      this.weaponCtrl.releaseTrigger();
    }
    if (e.button === 0 || e.button === 2) this.dragLooking = false;
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.playMode === 'playing') e.preventDefault();
  };

  private handleWheel = (e: WheelEvent) => {
    if (!this.isControlActive()) return;
    const slots: WeaponSlot[] = [];
    if (this.loadout.primaryWeapon) slots.push(1);
    slots.push(2, 3);
    if (this.getTotalGrenades() > 0) slots.push(4);
    const idx = Math.max(0, slots.indexOf(this.loadout.activeSlot));
    const next = slots[(idx + (e.deltaY > 0 ? 1 : slots.length - 1)) % slots.length];
    this.switchSlot(next);
  };

  private static readonly BLOCKED_SINGLE_CODES = new Set([
    'Space',
    'Tab',
    'Backspace',
    'F1',
    'F3',
    'F5',
    'F6',
    'F7',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
  ]);

  private handleKeyPress = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (this.playMode !== 'playing') return;

    if (e.ctrlKey || e.metaKey || e.altKey || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (this.playMode === 'playing') {
      const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
      const isPureModifier =
        e.key === 'Control' || e.key === 'Meta' || e.key === 'Alt' || e.key === 'Shift';

      if ((hasModifier && !isPureModifier) || CSGameEngine.BLOCKED_SINGLE_CODES.has(e.code)) {
        e.preventDefault();
        if (e.code !== 'Tab') {
          e.stopPropagation();
          e.stopImmediatePropagation();
        }
      }
    }

    this.keys[e.code] = true;
    if (this.playMode !== 'playing') return;

    if (
      this.isFirefox &&
      this.crouchBinding !== 'ctrl-hold' &&
      (e.code === 'ControlLeft' || e.code === 'ControlRight') &&
      !e.repeat &&
      !this.buyMenuOpen
    ) {
      const now = performance.now();
      if (now - this.lastFirefoxCtrlHintAt > 8000) {
        this.lastFirefoxCtrlHintAt = now;
        this.showBuyMessage('Firefox 底层锁定 Ctrl+W，已自动启用 C 键下蹲（可在菜单调整）');
      }
    }

    if (e.code === 'KeyB' && !e.repeat) {
      e.preventDefault();
      this.toggleBuyMenu();
      return;
    }

    if (this.buyMenuOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        this.closeBuyMenu();
        return;
      }
      if (e.code.startsWith('Digit') && !e.repeat) {
        const digit = e.code.slice(5);
        const match = BUY_CATALOG.find((c) => c.hotkey === digit);
        if (match) {
          e.preventDefault();
          this.buyItem(match.id);
        }
      }
      return;
    }

    if (e.code === 'KeyC' && !e.repeat && this.crouchBinding === 'c-toggle') {
      this.toggleCrouched = !this.toggleCrouched;
      this.emitHud(true);
    }
    if (e.code === 'KeyE' && !e.repeat && this.gameMode === 'extraction') {
      this.interactLoot();
    }
    if (e.code === 'KeyZ' && !e.repeat && this.isControlActive()) this.footwork.tap();
    if(this.footwork.blocked) return;
    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'KeyF' && !e.repeat) this.inspectWeapon();
    if (e.code === 'KeyQ' && !e.repeat && !this.dragLookFallback) this.quickSwitch();
    if (e.code === 'KeyV' && !e.repeat) this.cycleScope();
    if (e.code === 'Digit1') this.switchSlot(1);
    if (e.code === 'Digit2') this.switchSlot(2);
    if (e.code === 'Digit3') this.switchSlot(3);
    if (e.code === 'Digit4') this.switchSlot(4);
    if (e.code === 'Digit5') this.switchSlot(4, 'smoke');
    if (e.code === 'Digit6') this.switchSlot(4, 'flash');
    if (e.code === 'Digit7') this.switchSlot(4, 'molotov');
    if (e.code === 'Escape' && this.dragLookFallback) {
      this.returnToLobby();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleBeforeUnload = (e: BeforeUnloadEvent) => {
    if (this.playMode === 'playing') {
      e.preventDefault();
      e.returnValue = '';
    }
  };

  private handleWindowBlur = () => {
    this.keys = {};
    this.mouseDown = false;
    this.dragLooking = false;
    this.weaponCtrl.clearInputs(false);
    this.loadout.grenadeCharging = 'none';
    this.hideTrajectory();
  };

  private handleResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (this.viewmodelCamera) {
      this.viewmodelCamera.aspect = aspect;
      this.viewmodelCamera.updateProjectionMatrix();
    }
    if (this.quality === 'auto') {
      this.applyQuality('auto');
    } else if (this.quality === 'native' || this.isSoftwareGl) {
      this.renderer.setSize(w, h, false);
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.webglError = 'WebGL context lost. Attempting to restore graphics pipeline...';
    this.emitHud(true);
  };

  private handleContextRestored = () => {
    this.webglError = null;
    this.emitHud(true);
  };

  private bindEvents() {
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('keydown', this.handleKeyDown, { capture: true });
    window.addEventListener('keypress', this.handleKeyPress, { capture: true });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('beforeunload', this.handleBeforeUnload);
    window.addEventListener('blur', this.handleWindowBlur);
    window.addEventListener('resize', this.handleResize);
  }

  public dispose() {
    this.disposed = true;
    this.unlockBrowserShortcuts();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.clearTimeout(this.loadout.reloadTimer);
    window.clearTimeout(this.hitmarkerTimer);
    window.clearTimeout(this.buyMessageTimer);
    window.clearTimeout(this.streakBannerTimer);
    window.clearTimeout(this.reconnectTimer);
    window.clearInterval(this.pingInterval);
    window.clearInterval(this.syncInterval);

    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keypress', this.handleKeyPress, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    window.removeEventListener('blur', this.handleWindowBlur);
    window.removeEventListener('resize', this.handleResize);

    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }

    this.entities.forEach((ent) => ent.dispose());
    this.entities.clear();
    this.tracers.forEach((t) => {
      this.scene?.remove(t.mesh);
      t.mat.dispose();
    });
    this.tracers = [];
    this.impacts.forEach((i) => {
      this.scene?.remove(i.mesh);
      if (i.disposeMat && i.fadeMat) i.fadeMat.dispose();
    });
    this.impacts = [];
    this.clearTacticalEffects();

    this.scene?.remove(
      this.trajectoryLine,
      this.trajectoryBeads,
      this.landingRing,
      this.landingOuterRing,
      this.landingBeacon,
      this.bounceRing
    );
    this.trajectoryGeo.dispose();
    this.trajectoryMat.dispose();
    this.trajectoryBeadGeo.dispose();
    this.trajectoryBeadMat.dispose();
    this.landingRingGeo.dispose();
    this.landingRingMat.dispose();
    this.landingOuterRingGeo.dispose();
    this.landingOuterRingMat.dispose();
    this.landingBeaconGeo.dispose();
    this.landingBeaconMat.dispose();
    this.bounceRingGeo.dispose();
    this.bounceRingMat.dispose();
    this.tracerGeo.dispose();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.sparkGeo.dispose();
    this.impactRingGeo.dispose();
    this.dustPuffGeo.dispose();
    this.sparkMat.dispose();
    this.decalGeo.dispose();
    this.decalMat.dispose();
    this.grenadeGeo.dispose();
    this.smokePuffGeo.dispose();
    this.fireDiscGeo.dispose();
    this.flameGeo.dispose();
    this.fireDiscMat.dispose();
    this.flameMat.dispose();

    this.clearExtractionObjects();
    this.weaponRig?.dispose();
    this.arenaDispose?.();
    this.mats?.dispose();
    this.envTexture?.dispose();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
    }
  }
}
