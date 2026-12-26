import { EnergyLines } from './energyLines';
import { ArsenalFx, crescent, type ShotKind as ProjectileVisualKind } from './arsenalFx';
import { SkillSpectacle } from './skillSpectacle';
import { FlightFx } from './flightFx';
import * as THREE from 'three';
import { KEY_DIRECTION } from './orbitalSky';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { StarlightAudio } from './starlightAudio';
import {
  buildStarlightArena,
  type DestructibleStructureNode,
  type StarlightArenaResult,
} from './starlightArena';
import {
  buildSpaceTrooperModel,
  buildTransformableUnit,
  createStarlightTextures,
  type SpaceTrooperRig,
  type StarlightTexturePack,
  type TransformableUnitRig,
} from './starlightModels';
import {
  FORM_MODIFIERS,
  STARLIGHT_UNITS,
  getUnitSpec,
  type CameraMode,
  type ControlPointHudState,
  type ControlPointId,
  type KillFeedItem,
  type MatchPhase,
  type ProjectedMarker,
  type RadarBlip,
  type StarlightHudSnapshot,
  type TeamId,
  type UnitChassisId,
  type UnitForm,
  type UnitSkillKind,
} from './starlightTypes';
import {
  STARLIGHT_MATCH_DEFAULTS,
  type FactionUpgradeId,
  type QualityTier,
  type StarlightSimSnapshot,
  type TacticalPingKind,
  type TransformPhase,
} from '../../shared/starlightProtocol';
import { UNIT_ROLE_MAP } from '../../shared/starlightSim';
import { StarlightNetClient, type NetConnectionStatus } from './starlightNet';
import { StarlightConvoyVisuals } from './starlightConvoy';

const BEST_SCORE_STORAGE_KEY = 'saltline_starlight_guard_best_score_v1';
const PLAYER_NAME_STORAGE_KEY = 'saltline_starlight_guard_player_name_v1';
const QUALITY_STORAGE_KEY = 'saltline_starlight_guard_quality_v1';

// Module-scope zero-GC scratch math objects
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _vForward = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vUp = new THREE.Vector3(0, 1, 0);
const _vCamTarget = new THREE.Vector3();
const _vLookAt = new THREE.Vector3();
const _vProj = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');

const ACE_CALLSIGNS_BLUE = ['蓝翼·天狼', '蓝翼·织女', '蓝翼·启明'];
const ACE_CALLSIGNS_RED = ['猩红·猎户', '猩红·天蝎', '猩红·冥王'];

interface AiUnitEntity {
  id: string;
  callsign: string;
  team: TeamId;
  kind: 'trooper' | 'ace';
  chassisId: UnitChassisId;
  form: UnitForm;
  morphT: number;
  rigAce?: TransformableUnitRig;
  rigTrooper?: SpaceTrooperRig;
  root: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  shieldDelay: number;
  alive: boolean;
  respawnTimer: number;
  fireCooldown: number;
  targetPointId: ControlPointId;
  orbitPhase: number;
  orbitDir: number;
  retargetTimer: number;
  recoil: number;
  hitRadius: number;
  altFireToggle: boolean;
  jamTimer: number;
}

const shotColors: Partial<Record<ProjectileVisualKind, number>> = {
  blade: 0x39ffcb,
  emp: 0xb151ff,
  gatling: 0xff930e,
  prism: 0x76faff,
};

interface ProjectileEntity {
  active: boolean;
  team: TeamId;
  ownerIsPlayer: boolean;
  ownerName: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  life: number;
  kind: ProjectileVisualKind;
  tint: number;
  hot: number;
  travel: number;
  pierce: boolean;
  hitRadius: number;
  mesh: THREE.Mesh;
}

interface BeamStreak {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface DebrisChunk {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
  maxAge: number;
}

interface BurstEffect {
  mesh: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface ControlPointRuntime {
  id: ControlPointId;
  name: string;
  position: THREE.Vector3;
  captureRadius: number;
  owner: TeamId | 'neutral';
  progress: number; // -100 Red .. +100 Blue
  contested: boolean;
  lockTimer: number; // 60s capture lock after flipping owner
  blueCount: number;
  redCount: number;
}

export class StarlightEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: StarlightHudSnapshot) => void;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private textures: StarlightTexturePack;
  private arena: StarlightArenaResult;
  private audio = new StarlightAudio();
  private sunLight: THREE.DirectionalLight;

  private rafId = 0;
  private disposed = false;
  private clock = new THREE.Timer();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private shopOpen = false;

  // Player state
  private phase: MatchPhase = 'setup';
  private playerTeam: TeamId = 'blue';
  private playerName = '星穹指挥官';
  private setupOrbitTime = 0;
  private chassisId: UnitChassisId = 'aegis-mk1';
  private ownedUnits: UnitChassisId[] = ['aegis-mk1'];
  private form: UnitForm = 'mecha';
  private morphT = 0;
  private cameraMode: CameraMode = 'third';
  private playerRig!: TransformableUnitRig;
  private playerPos = new THREE.Vector3(0, 12, 268);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0;
  private playerRoll = 0;
  private hp = 220;
  private maxHp = 220;
  private shield = 140;
  private maxShield = 140;
  private shieldRegenDelay = 0;
  private energy = 100;
  private maxEnergy = 100;
  // Network & Authoritative Resource War State
  private net: StarlightNetClient;
  private convoy: StarlightConvoyVisuals;
  private simSnap: StarlightSimSnapshot | null = null;
  private roomId = 'starlight-alpha';
  private connectionStatus: NetConnectionStatus = 'connecting';
  private qualityTier: QualityTier = 'high';
  private netStateAccum = 0;
  private botPresenceAccum = 0;
  private seenLogId = 0;
  private lastEventKey = '';
  private lastBlueDelivered = 0;
  private lastRedDelivered = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;

  // Dual Heat & Transform State Machine
  private chassisHeat = 0;
  private chassisOverheated = false;
  private transformPhase: TransformPhase = 'idle';
  private transformCooldown = 0;
  private transformTimer = 0;
  private repairCooldown = 0;
  private inEmpStorm = false;

  private weaponHeat = 0;
  private overheated = false;
  private heatCoolDelay = 0;
  private ventCooldown = 0;
  private fireCooldown = 0;
  private recoil = 0;
  private cameraRecoil = 0;
  private altMuzzle = false;
  private shotCounter = 0;
  private propulsionSpool = 0;
  private wasBoosting = false;
  private respawnTimer = 0;
  private camCurrentPos = new THREE.Vector3(0, 22, 492);
  private camCurrentLook = new THREE.Vector3(0, 14, 420);

  // Unit Ultimate Skill (F key)
  private skillKills = 0;
  private skillActiveTimer = 0;
  private skillActiveKind: UnitSkillKind | null = null;
  private skillEffectTick = 0;
  private lightLines: EnergyLines;
  private spectacle: SkillSpectacle;
  private arsenal: ArsenalFx;
  private orbitalBeamGroup: THREE.Group;
  private orbitalBeamCoreMat: THREE.MeshBasicMaterial;
  private orbitalBeamGlowMat: THREE.MeshBasicMaterial;

  // Scoring & stats
  private credits = 0;
  private totalScore = 0;
  private trooperKills = 0;
  private aceKills = 0;
  private structuresDestroyed = 0;
  private captures = 0;
  private deaths = 0;
  private bestScore = 0;
  private hitFlash = 0;
  private damageFlash = 0;
  private damageDir = { front: 0, back: 0, left: 0, right: 0 };
  private damageAngleRad: number | null = null;
  private damageAngleTimer = 0;
  private damageHint: string | null = null;
  private damageHintTimer = 0;
  private killBanner: string | null = null;
  private killBannerTimer = 0;
  private killFeed: KillFeedItem[] = [];
  private feedSeq = 1;

  // Control points, AI entities, projectiles & VFX
  private points: ControlPointRuntime[] = [];
  private aiUnits: AiUnitEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private beamStreaks: BeamStreak[] = [];
  private debrisChunks: DebrisChunk[] = [];
  private bursts: BurstEffect[] = [];
  private projGeoBlue: THREE.CylinderGeometry;
  private projGeoBlade: THREE.BufferGeometry;
  private beamUnitGeo: THREE.CylinderGeometry;
  private debrisGeo: THREE.BoxGeometry;
  private projMatBlue: THREE.MeshBasicMaterial;
  private projMatRed: THREE.MeshBasicMaterial;
  private projMatLaser: THREE.MeshBasicMaterial;
  private projMatGatling: THREE.MeshBasicMaterial;
  private projMatBlade: THREE.MeshBasicMaterial;
  private projMatEmp: THREE.MeshBasicMaterial;
  private projMatPrism: THREE.MeshBasicMaterial;
  private fx: FlightFx;
  private environment: THREE.WebGLRenderTarget;
  private muzzleLight = new THREE.PointLight(0x70dfff, 0, 11);
  private muzzleGlow: THREE.Sprite;

  // Input state
  private keys = new Set<string>();
  private firing = false;
  private pointerLocked = false;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchAscend = false;
  private touchDescend = false;
  private touchBoost = false;
  private touchFire = false;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: StarlightHudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    try {
      const saved = localStorage.getItem(BEST_SCORE_STORAGE_KEY);
      if (saved) this.bestScore = Number(saved) || 0;
      const savedName = localStorage.getItem(PLAYER_NAME_STORAGE_KEY);
      if (savedName && savedName.trim()) this.playerName = savedName.trim().slice(0, 16);
    } catch {
      // ignore storage errors
    }

    // Software WebGL detection from GPU renderer string
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030712);
    this.scene.environmentIntensity = 0.38;
    this.scene.fog = new THREE.FogExp2(0x1b2b48, 0.00072);

    // Mandatory studio environment map via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.environment = pmrem.fromScene(studio, 0.04);
    this.scene.environment = this.environment.texture;
    studio.dispose();
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(68, w / Math.max(1, h), 0.35, 3600);

    // 3-Point Space Lighting Rig (Key Star + Cool Nebula Hemisphere + Rim Light)
    const hemi = new THREE.HemisphereLight(0x88c8ff, 0x1e2544, 0.72);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffe2bb, 3.6);
    this.sunLight.position.copy(KEY_DIRECTION).multiplyScalar(180);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.03;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x72c4ff, 1.26);
    rimLight.position.set(-140, -60, 150);
    this.scene.add(rimLight);

    // Textures, Orbital Arena & Convoy/Event 3D Systems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createStarlightTextures(maxAniso);
    this.arena = buildStarlightArena(this.textures);
    this.scene.add(this.arena.group);

    this.convoy = new StarlightConvoyVisuals(this.textures);
    this.scene.add(this.convoy.root);

    try {
      const savedQ = localStorage.getItem(QUALITY_STORAGE_KEY);
      if (savedQ === 'low' || savedQ === 'medium' || savedQ === 'high') {
        this.qualityTier = savedQ;
      }
    } catch {
      // ignore
    }

    this.net = new StarlightNetClient({
      onSnapshot: (snap) => this.handleServerSnapshot(snap),
      onStatusChange: (status, reconnected) => {
        this.connectionStatus = status;
        if (reconnected) {
          this.pushFeed('已断线重连并恢复当前战局状态！', 'cyan');
        }
        this.emitHud();
      },
      onActionResult: (ok, action, reason) => {
        if (!ok && reason) {
          const msgMap: Record<string, string> = {
            team_cooldown: '阵营支援冷却中',
            player_cooldown: '个人支援指令冷却中',
            insufficient_energy: '阵营能源不足',
            reserve_guard: '需保留最低战备能源储备，无法耗尽库存',
            rate_limited: '战术标记过于频繁，请稍候',
            chassis_overheated: '机体过热，暂时无法变形',
            transform_cooldown: '形态切换冷却中',
          };
          this.pushFeed(`${action === 'faction_upgrade' ? '阵营支援：' : ''}${msgMap[reason] ?? reason}`, 'red');
          this.emitHud();
        }
      },
    });

    // Shared projectile, beam, skill & debris geometries/materials
    this.projGeoBlue = new THREE.CylinderGeometry(0.11, 0.025, 4.8, 6);
    this.projGeoBlue.rotateX(Math.PI / 2);
    this.projGeoBlade = crescent();
    this.beamUnitGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    this.beamUnitGeo.rotateX(Math.PI / 2);
    this.debrisGeo = new THREE.BoxGeometry(1.15, 0.48, 0.85);

    this.projMatBlue = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
    this.projMatRed = new THREE.MeshBasicMaterial({ color: 0xff4965 });
    this.projMatLaser = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    this.projMatGatling = new THREE.MeshBasicMaterial({ color: 0xffcb57 });
    this.projMatBlade = new THREE.MeshBasicMaterial({
      color: 0x5efce8,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.projMatEmp = new THREE.MeshBasicMaterial({ color: 0xc084fc });
    this.projMatPrism = new THREE.MeshBasicMaterial({ color: 0x9ff6ff });

    this.lightLines = new EnergyLines(this.scene);
    this.arsenal = new ArsenalFx(this.lightLines);
    this.spectacle = new SkillSpectacle(this.scene, this.lightLines);

    // Solaris-Omega giant 240m Orbital Hyper-Beam
    this.orbitalBeamGroup = new THREE.Group();
    this.orbitalBeamCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.orbitalBeamGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamCore = new THREE.Mesh(this.beamUnitGeo, this.orbitalBeamCoreMat);
    beamCore.scale.set(.84, .84, 240);
    beamCore.position.z = 120;
    const beamOuter = new THREE.Mesh(this.beamUnitGeo, this.orbitalBeamGlowMat);
    beamOuter.scale.set(3.3, 3.3, 240);
    beamOuter.position.z = 120;
    this.orbitalBeamGroup.add(beamCore, beamOuter);
    this.orbitalBeamGroup.visible = false;
    this.scene.add(this.orbitalBeamGroup);

    this.fx = new FlightFx(this.scene);
    this.muzzleGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.textures.flare, color: 0x7cdfff, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.muzzleGlow.scale.set(5.2, 3.4, 1);
    this.scene.add(this.muzzleLight, this.muzzleGlow);

    // Initialize expanded projectile pool (260 slots for high-RPM rapid fire, zero runtime allocation!)
    for (let i = 0; i < 260; i++) {
      const mesh = new THREE.Mesh(this.projGeoBlue, this.projMatBlue);
      mesh.visible = false;
      this.scene.add(mesh);
      this.projectiles.push({
        active: false,
        team: 'blue',
        ownerIsPlayer: false,
        ownerName: '',
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        damage: 20,
        life: 0,
        kind: 'bolt',
        tint: 0x38e8ff,
        hot: 0,
        travel: 0,
        pierce: false,
        hitRadius: 0.8,
        mesh,
      });
    }

    this.initControlPoints();
    this.buildPlayerRig(this.chassisId);
    this.spawnAiForces();
    this.setQualityTier(this.qualityTier);
    this.resetMatch(true, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.update();
    this.tick();
  }

  private handleServerSnapshot(snap: StarlightSimSnapshot): void {
    this.simSnap = snap;
    // Sync authoritative station ownership, progress, lock timers
    for (const srvSt of snap.stations) {
      const localPt = this.points.find((p) => p.id === srvSt.id);
      if (!localPt) continue;
      const prevOwner = localPt.owner;
      const nextOwner: TeamId | 'neutral' = srvSt.owner ?? 'neutral';
      if (prevOwner !== nextOwner && nextOwner !== 'neutral' && this.phase === 'playing') {
        this.audio.playPointCaptured(nextOwner === this.playerTeam);
      }
      localPt.owner = nextOwner;
      localPt.progress = srvSt.captureProgress;
      localPt.contested = srvSt.contested;
      localPt.lockTimer = srvSt.lockTimer;
    }

    // Audio notifications on shuttle delivery
    if (snap.factions.blue.shuttlesDelivered > this.lastBlueDelivered) {
      this.lastBlueDelivered = snap.factions.blue.shuttlesDelivered;
      if (this.phase === 'playing') this.audio.playConvoyCue('delivered');
    }
    if (snap.factions.red.shuttlesDelivered > this.lastRedDelivered) {
      this.lastRedDelivered = snap.factions.red.shuttlesDelivered;
      if (this.phase === 'playing') this.audio.playConvoyCue('delivered');
    }

    // Audio notifications on dynamic space event phase transitions
    const evKey = snap.activeEvent ? `${snap.activeEvent.id}:${snap.activeEvent.phase}` : '';
    if (evKey && evKey !== this.lastEventKey && this.phase === 'playing') {
      this.lastEventKey = evKey;
      if (snap.activeEvent?.phase === 'telegraph' || snap.activeEvent?.phase === 'active') {
        this.audio.playEventAlert(snap.activeEvent.phase);
      }
    }

    // Sync recent server war logs into killFeed without duplicates
    if (snap.recentLogs.length > 0) {
      const fresh = snap.recentLogs.filter((l) => l.id > this.seenLogId).reverse();
      for (const entry of fresh) {
        this.seenLogId = Math.max(this.seenLogId, entry.id);
        const accent: KillFeedItem['accent'] =
          entry.tone === 'blue'
            ? 'blue'
            : entry.tone === 'red' || entry.tone === 'warn'
              ? 'red'
              : entry.tone === 'gold'
                ? 'gold'
                : 'cyan';
        this.pushFeed(entry.text, accent);
      }
    }

    // Authoritative match victory/defeat adjudication
    if (this.phase === 'playing' && snap.winner !== null) {
      if (snap.winner === this.playerTeam) {
        this.phase = 'victory';
        this.addScoreAndCredits(500);
        this.audio.playPurchase();
      } else {
        this.phase = 'defeat';
      }
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.emitHud();
    }
  }

  private getEnemyTeam(): TeamId {
    return this.playerTeam === 'blue' ? 'red' : 'blue';
  }

  private getFriendlyBasePos(): THREE.Vector3 {
    return this.playerTeam === 'blue' ? this.arena.blueBasePos : this.arena.redBasePos;
  }

  private getFriendlyBaseName(): string {
    return this.playerTeam === 'blue' ? '蓝方母舰机库' : '红方母舰机库';
  }

  private initControlPoints(): void {
    this.points = this.arena.controlPoints.map((cp) => ({
      id: cp.id,
      name: cp.name,
      position: cp.position.clone(),
      captureRadius: cp.captureRadius,
      owner: 'neutral',
      progress: 0,
      contested: false,
      lockTimer: 0,
      blueCount: 0,
      redCount: 0,
    }));
  }

  private buildPlayerRig(chassisId: UnitChassisId): void {
    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      // Geometry is cached across units. Materials belong to this rig.
      const old = new Set<THREE.Material>();
      this.playerRig.root.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) old.add(o.material);
      });
      old.forEach((m) => m.dispose());
    }
    const spec = getUnitSpec(chassisId);
    this.arsenal.resetPilot();
    this.spectacle.reset();
    this.playerRig = buildTransformableUnit(spec, this.playerTeam, this.textures, true);
    this.playerRig.root.position.copy(this.playerPos);
    this.scene.add(this.playerRig.root);

    this.maxHp = spec.maxHp;
    this.maxShield = spec.maxShield;
    this.maxEnergy = spec.energyCapacity;
    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.energy = this.maxEnergy;
  }

  private spawnAiForces(): void {
    // Clear existing AI
    for (const u of this.aiUnits) {
      this.scene.remove(u.root);
    }
    this.aiUnits = [];

    const createAi = (
      id: string,
      callsign: string,
      team: TeamId,
      kind: 'trooper' | 'ace',
      chassisId: UnitChassisId,
      index: number,
    ) => {
      const spec = getUnitSpec(chassisId);
      let root: THREE.Group;
      let rigAce: TransformableUnitRig | undefined;
      let rigTrooper: SpaceTrooperRig | undefined;
      if (kind === 'ace') {
        rigAce = buildTransformableUnit(spec, team, this.textures);
        root = rigAce.root;
      } else {
        rigTrooper = buildSpaceTrooperModel(team, this.textures);
        root = rigTrooper.root;
      }
      this.scene.add(root);

      const ptIds: ControlPointId[] = ['A', 'B', 'C'];
      const assignedPt = ptIds[index % 3];
      const maxHp = kind === 'ace' ? spec.maxHp * 0.92 : 76;
      const maxShield = kind === 'ace' ? spec.maxShield * 0.88 : 38;

      const entity: AiUnitEntity = {
        id,
        callsign,
        team,
        kind,
        chassisId,
        form: kind === 'ace' ? 'ship' : 'mecha',
        morphT: kind === 'ace' ? 1 : 0,
        rigAce,
        rigTrooper,
        root,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        yaw: team === 'blue' ? 0 : Math.PI,
        pitch: 0,
        hp: maxHp,
        maxHp,
        shield: maxShield,
        maxShield,
        shieldDelay: 0,
        alive: true,
        respawnTimer: 0,
        fireCooldown: 0.4 + Math.random() * 1.2,
        targetPointId: assignedPt,
        orbitPhase: Math.random() * Math.PI * 2,
        orbitDir: Math.random() < 0.5 ? 1 : -1,
        retargetTimer: 2 + Math.random() * 4,
        recoil: 0,
        hitRadius: kind === 'ace' ? 2.75 : 1.75,
        altFireToggle: false,
        jamTimer: 0,
      };
      this.placeAtBase(entity, index);
      this.aiUnits.push(entity);
    };

    // Balance teams symmetrically around the player's chosen team (player + 2 AI aces + 11 troopers vs 3 AI aces + 12 troopers)
    const blueTrooperCount = this.playerTeam === 'blue' ? 11 : 12;
    const blueAceCount = this.playerTeam === 'blue' ? 2 : 3;
    const redTrooperCount = this.playerTeam === 'red' ? 11 : 12;
    const redAceCount = this.playerTeam === 'red' ? 2 : 3;

    for (let i = 0; i < blueTrooperCount; i++) {
      createAi(`blue-tr-${i}`, `蓝军太空兵-${i + 1}`, 'blue', 'trooper', 'aegis-mk1', i);
    }
    const blueAceChassis: UnitChassisId[] = ['zephyr-rx07', 'valkyrie-vx42', 'titan-tn99'];
    ACE_CALLSIGNS_BLUE.slice(0, blueAceCount).forEach((name, idx) => {
      createAi(`blue-ace-${idx}`, name, 'blue', 'ace', blueAceChassis[idx % blueAceChassis.length], idx + 1);
    });

    for (let i = 0; i < redTrooperCount; i++) {
      createAi(`red-tr-${i}`, `红军太空兵-${i + 1}`, 'red', 'trooper', 'aegis-mk1', i);
    }
    const redAceChassis: UnitChassisId[] = ['zephyr-rx07', 'titan-tn99', 'valkyrie-vx42'];
    ACE_CALLSIGNS_RED.slice(0, redAceCount).forEach((name, idx) => {
      createAi(`red-ace-${idx}`, name, 'red', 'ace', redAceChassis[idx % redAceChassis.length], idx);
    });
  }

  private placeAtBase(entity: AiUnitEntity, spreadIdx: number): void {
    const base = entity.team === 'blue' ? this.arena.blueBasePos : this.arena.redBasePos;
    const side = ((spreadIdx % 7) - 3) * 6.5;
    const alt = ((spreadIdx % 3) - 1) * 5.2;
    const fwd = entity.team === 'blue' ? -18 - (spreadIdx % 4) * 5 : 18 + (spreadIdx % 4) * 5;
    entity.pos.set(base.x + side, base.y + alt, base.z + fwd);
    entity.vel.set(0, 0, 0);
    entity.yaw = entity.team === 'blue' ? 0 : Math.PI;
    entity.pitch = 0;
    entity.hp = entity.maxHp;
    entity.shield = entity.maxShield;
    entity.jamTimer = 0;
    entity.alive = true;
    entity.root.visible = true;
    entity.root.position.copy(entity.pos);
  }

  public startMatch(team: TeamId, rawName: string, rawRoomId?: string): void {
    const cleaned = rawName.trim().slice(0, 16) || '星穹指挥官';
    const nextRoom = (rawRoomId?.trim().slice(0, 28) || this.roomId || 'starlight-alpha').toLowerCase();
    const teamChanged = team !== this.playerTeam;
    this.playerTeam = team;
    this.playerName = cleaned;
    this.roomId = nextRoom;
    try {
      localStorage.setItem(PLAYER_NAME_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    this.audio.unlock();
    if (teamChanged) {
      this.spawnAiForces();
    }
    this.resetMatch(false, false);
    this.net.connect({
      roomId: this.roomId,
      name: this.playerName,
      team: this.playerTeam,
      unitId: this.chassisId,
    });
    this.pushFeed(
      `${this.playerName} 已加入战区 [${this.roomId}] · ${team === 'blue' ? '蓝方星联' : '红方赤星'}！`,
      team,
    );
    this.emitHud();
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, tier);
    } catch {
      // ignore
    }
    this.renderer.setPixelRatio(this.pixelRatio());
    const useShadows = !this.isSoftwareGl && tier !== 'low';
    this.renderer.shadowMap.enabled = useShadows;
    this.sunLight.castShadow = useShadows;
    this.arena.starPoints.visible = tier !== 'low';
    this.convoy.setQuality(tier);
    this.emitHud();
  }

  public activateFactionUpgrade(upgradeId: FactionUpgradeId): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    this.net.sendFactionUpgrade(upgradeId);
    this.audio.playConvoyCue('upgrade');
  }

  public sendTacticalPing(kind: TacticalPingKind): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0) return;
    this.audio.unlock();
    const camDir = this.camera.getWorldDirection(_v1);
    const targetPos = _v2.copy(this.playerPos).addScaledVector(camDir, 110);
    // Snap ping onto aimed station, shuttle, crate, or event within cone for precision teamwork
    let bestDot = 0.94;
    const snapTo = (wx: number, wy: number, wz: number) => {
      _v3.set(wx - this.camera.position.x, wy - this.camera.position.y, wz - this.camera.position.z);
      const len = _v3.length();
      if (len < 6 || len > 760) return;
      const d = _v3.dot(camDir) / len;
      if (d > bestDot) {
        bestDot = d;
        targetPos.set(wx, wy, wz);
      }
    };
    for (const pt of this.points) snapTo(pt.position.x, pt.position.y, pt.position.z);
    if (this.simSnap) {
      for (const sh of this.simSnap.shuttles) snapTo(sh.position.x, sh.position.y, sh.position.z);
      for (const cr of this.simSnap.crates) snapTo(cr.position.x, cr.position.y, cr.position.z);
      if (this.simSnap.activeEvent) {
        const ep = this.simSnap.activeEvent.position;
        snapTo(ep.x, ep.y, ep.z);
      }
    }
    this.net.sendPing(kind, { x: targetPos.x, y: targetPos.y, z: targetPos.z });
    this.audio.playTacticalPing();
  }

  public triggerEngineerRepair(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0 || this.repairCooldown > 0 || !this.simSnap) {
      return;
    }
    // Repair nearest friendly station or transport shuttle in range
    let bestStation: { id: string; dist: number; pos: THREE.Vector3 } | null = null;
    for (const st of this.simSnap.stations) {
      if (st.owner !== this.playerTeam || st.hp >= st.maxHp) continue;
      const d = Math.hypot(
        st.position.x - this.playerPos.x,
        st.position.y - this.playerPos.y,
        st.position.z - this.playerPos.z,
      );
      if (d <= st.captureRadius + 50 && (!bestStation || d < bestStation.dist)) {
        bestStation = { id: st.id, dist: d, pos: new THREE.Vector3(st.position.x, st.position.y, st.position.z) };
      }
    }
    let bestShuttle: { id: string; dist: number; pos: THREE.Vector3 } | null = null;
    for (const sh of this.simSnap.shuttles) {
      if (sh.team !== this.playerTeam || (sh.hp >= sh.maxHp && sh.shield >= sh.maxShield)) continue;
      const d = Math.hypot(
        sh.position.x - this.playerPos.x,
        sh.position.y - this.playerPos.y,
        sh.position.z - this.playerPos.z,
      );
      if (d <= 88 && (!bestShuttle || d < bestShuttle.dist)) {
        bestShuttle = { id: sh.id, dist: d, pos: new THREE.Vector3(sh.position.x, sh.position.y, sh.position.z) };
      }
    }
    if (bestShuttle && (!bestStation || bestShuttle.dist < bestStation.dist)) {
      this.net.sendRepair('shuttle', bestShuttle.id, 95);
      this.spawnBeamStreak(this.playerPos, bestShuttle.pos, 0x34d399, 0.35, 0.35);
      this.audio.playConvoyCue('salvage');
      this.repairCooldown = 2.0;
      this.pushFeed('纳米工程光束：已抢修友方运输艇！', 'cyan');
    } else if (bestStation) {
      this.net.sendRepair('station', bestStation.id, 130);
      this.spawnBeamStreak(this.playerPos, bestStation.pos, 0x34d399, 0.42, 0.38);
      this.audio.playConvoyCue('salvage');
      this.repairCooldown = 2.0;
      this.pushFeed(`纳米工程光束：已抢修 ${bestStation.id} 号资源站模块！`, 'cyan');
    } else {
      this.pushFeed('附近 85m 内无受损的己方资源站或运输艇', 'cyan');
    }
  }

  public enterSetup(): void {
    this.resetInput();
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.phase = 'setup';
    this.shopOpen = false;
    this.emitHud();
  }

  public resetMatch(initial = false, stayInSetup = false): void {
    this.phase = stayInSetup ? 'setup' : 'playing';
    this.elapsed = 0;
    this.credits = 0;
    this.totalScore = 0;
    this.trooperKills = 0;
    this.aceKills = 0;
    this.structuresDestroyed = 0;
    this.captures = 0;
    this.deaths = 0;
    this.ownedUnits = ['aegis-mk1'];
    this.chassisId = 'aegis-mk1';
    this.form = 'mecha';
    this.morphT = 0;
    this.weaponHeat = 0;
    this.overheated = false;
    this.chassisHeat = 0;
    this.chassisOverheated = false;
    this.transformPhase = 'idle';
    this.transformCooldown = 0;
    this.transformTimer = 0;
    this.repairCooldown = 0;
    this.inEmpStorm = false;
    this.heatCoolDelay = 0;
    this.ventCooldown = 0;
    if (!initial && !stayInSetup && this.simSnap?.winner) {
      this.net.sendReset();
    }
    this.respawnTimer = 0;
    this.propulsionSpool = 0;
    this.wasBoosting = false;
    this.shotCounter = 0;
    this.cameraRecoil = 0;
    this.skillKills = 0;
    this.skillActiveTimer = 0;
    this.skillActiveKind = null;
    this.skillEffectTick = 0;
    this.arsenal.reset();
    this.spectacle.reset();
    this.orbitalBeamGroup.visible = false;
    this.hitFlash = 0;
    this.damageFlash = 0;
    this.damageDir = { front: 0, back: 0, left: 0, right: 0 };
    this.damageAngleRad = null;
    this.damageAngleTimer = 0;
    this.damageHint = null;
    this.damageHintTimer = 0;
    this.killBanner = null;
    this.killBannerTimer = 0;
    this.killFeed = [];

    if (!initial) {
      this.buildPlayerRig('aegis-mk1');
    }
    this.respawnPlayerImmediate();

    for (const pt of this.points) {
      pt.owner = 'neutral';
      pt.progress = 0;
      pt.contested = false;
      pt.lockTimer = 0;
      pt.blueCount = 0;
      pt.redCount = 0;
    }

    for (const s of this.arena.destructibles) {
      s.alive = true;
      s.hp = s.maxHp;
      s.respawnTimer = 0;
      s.hitFlash = 0;
      s.fireCooldown = 1.4 + Math.random() * 1.4;
      s.group.visible = true;
      s.group.rotation.set(0, 0, 0);
      s.position.y = s.baseY;
      s.group.position.copy(s.position);
    }

    this.aiUnits.forEach((u, idx) => {
      const ptIds: ControlPointId[] = ['A', 'B', 'C'];
      u.targetPointId = ptIds[idx % 3];
      this.placeAtBase(u, idx);
    });

    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }

    this.fx.reset();
    this.updateBursts(Infinity);
    this.updateBeamStreaks(Infinity);
    this.updateDebris(Infinity);
    this.hudEmitAccum = 1;
    this.emitHud();
  }

  private respawnPlayerImmediate(): void {
    const base = this.getFriendlyBasePos();
    const inwardZ = this.playerTeam === 'blue' ? -15 : 15;
    this.playerPos.set(base.x, base.y + 1.5, base.z + inwardZ);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = this.playerTeam === 'blue' ? 0 : Math.PI;
    this.playerPitch = 0;
    this.playerRoll = 0;
    const spec = getUnitSpec(this.chassisId);
    this.maxHp = spec.maxHp;
    this.maxShield = spec.maxShield;
    this.maxEnergy = spec.energyCapacity;
    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.energy = this.maxEnergy;
    this.weaponHeat = 0;
    this.overheated = false;
    this.heatCoolDelay = 0;
    this.ventCooldown = 0;
    this.wasBoosting = false;
    this.damageFlash = 0;
    this.damageDir = { front: 0, back: 0, left: 0, right: 0 };
    this.damageAngleRad = null;
    this.damageAngleTimer = 0;
    this.damageHint = null;
    this.damageHintTimer = 0;
    this.respawnTimer = 0;
    this.playerRig.root.visible = this.cameraMode === 'third';
    this.playerRig.root.position.copy(this.playerPos);
    this.resetChaseCamera();
  }

  private resetChaseCamera(): void {
    _e1.set(0, this.playerYaw, 0, 'YXZ');
    _q1.setFromEuler(_e1);
    _vForward.set(0, 0, -1).applyQuaternion(_q1).normalize();
    _vRight.set(1, 0, 0).applyQuaternion(_q1).normalize();
    const fit = Math.max(1, 0.84 / this.camera.aspect);
    this.camCurrentPos
      .copy(this.playerPos)
      .addScaledVector(_vForward, -11.5 * fit)
      .addScaledVector(_vUp, 3.04)
      .addScaledVector(_vRight, 2.25 * Math.min(1, this.camera.aspect));
    this.camCurrentLook.copy(this.playerPos).addScaledVector(_vForward, 58);
  }

  // Public interactive commands from HUD
  public setShopOpen(open: boolean): void {
    this.shopOpen = open;
    if (open) this.resetInput();
    if (open && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
  }

  public toggleForm(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0) return;
    if (this.chassisOverheated) {
      this.pushFeed('机体过热中，暂时无法执行形态变形（可按 R 紧急散热）', 'red');
      this.emitHud();
      return;
    }
    if (this.transformCooldown > 0) return;
    this.audio.unlock();
    const nextForm: UnitForm = this.form === 'mecha' ? 'ship' : 'mecha';
    const role = UNIT_ROLE_MAP[this.chassisId];
    this.form = nextForm;
    this.transformPhase = 'entering';
    this.transformTimer = role === 'skirmisher' ? 0.24 : 0.45;
    this.transformCooldown = role === 'skirmisher' ? 1.05 : 2.1;
    this.chassisHeat = Math.min(100, this.chassisHeat + (role === 'skirmisher' ? 8 : 14));
    if (this.chassisHeat >= 100) this.chassisOverheated = true;
    this.net.sendTransform(nextForm);
    this.arsenal.transform(this.form === 'ship');
    this.audio.playTransform(this.form === 'ship');
    this.emitHud();
  }

  public activateSkill(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0 || this.shopOpen) return;
    const spec = getUnitSpec(this.chassisId);
    const skill = spec.skill;
    if (this.skillActiveTimer > 0) return;
    if (this.skillKills < skill.killsRequired) {
      this.pushFeed(
        `技能充能中（${this.skillKills}/${skill.killsRequired}），击败敌人或摧毁浮空设施充能`,
        'cyan',
      );
      this.emitHud();
      return;
    }

    this.audio.unlock();
    this.skillKills = 0;
    this.skillActiveTimer = skill.durationSec;
    this.skillActiveKind = skill.kind;
    this.skillEffectTick = 0;
    this.audio.playSkillCast(skill.kind);
    this.killBanner = `技能发动：${skill.name} [${skill.tag}]`;
    this.killBannerTimer = 2.6;
    this.pushFeed(`${this.playerName} 释放了专属技能「${skill.name}」(${skill.tag})！`, 'gold');

    const enemyTeam = this.getEnemyTeam();
    this.spectacle.cast(this.playerPos);
    if (skill.kind === 'heal') {
      // Instant team repair + 68m healing dome
      this.hp = Math.min(this.maxHp, this.hp + 95);
      this.shield = Math.min(this.maxShield, this.shield + 100);
      let healedCount = 0;
      for (const u of this.aiUnits) {
        if (!u.alive || u.team !== this.playerTeam) continue;
        if (u.pos.distanceTo(this.playerPos) <= 68) {
          u.hp = Math.min(u.maxHp, u.hp + 120);
          u.shield = Math.min(u.maxShield, u.shield + 80);
          healedCount += 1;
        }
      }
      this.fx.burst(this.playerPos, skill.colorHex, 10);
      if (healedCount > 0) {
        this.pushFeed(`星穹修复脉冲已为 ${healedCount} 名友军恢复护盾与装甲！`, 'cyan');
      }
    } else if (skill.kind === 'berserk') {
      this.weaponHeat = 0;
      this.overheated = false;
      this.energy = this.maxEnergy;
      this.fx.burst(this.playerPos, skill.colorHex, 8.5);
    } else if (skill.kind === 'jam') {
      this.fx.burst(this.playerPos, skill.colorHex, 11);
      let jammedCount = 0;
      for (const u of this.aiUnits) {
        if (!u.alive || u.team !== enemyTeam) continue;
        if (u.pos.distanceTo(this.playerPos) <= 95) {
          u.shield *= 0.25;
          u.jamTimer = 6.0;
          jammedCount += 1;
          this.damageAiUnit(u, 45, true, this.playerName, false);
        }
      }
      for (const s of this.arena.destructibles) {
        if (!s.alive || (s.team !== 'neutral' && s.team === this.playerTeam)) continue;
        if (s.position.distanceTo(this.playerPos) <= 95) {
          s.fireCooldown = Math.max(s.fireCooldown, 6.5);
          this.damageStructure(s, 65, true);
        }
      }
      this.pushFeed(`量子电磁干扰波命中 ${jammedCount} 名敌军，敌方火力瘫痪 6 秒！`, 'cyan');
    } else if (skill.kind === 'fortress') {
      this.shield = Math.min(this.maxShield + 200, this.shield + 200);
      this.fx.burst(this.playerPos, skill.colorHex, 9.5);
    } else if (skill.kind === 'orbital') {
      this.orbitalBeamGroup.visible = true;
      this.fx.burst(this.playerPos, skill.colorHex, 11);
    }

    this.net.sendUseSkill({ x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z });
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    if (this.respawnTimer <= 0) {
      this.playerRig.root.visible = this.cameraMode === 'third';
    }
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitHud();
  }

  public warpToFriendlyBase(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0) return;
    this.audio.unlock();
    const base = this.getFriendlyBasePos();
    const inwardZ = this.playerTeam === 'blue' ? -13 : 13;
    this.playerPos.set(base.x, base.y + 2, base.z + inwardZ);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = this.playerTeam === 'blue' ? 0 : Math.PI;
    this.playerPitch = 0;
    this.resetChaseCamera();
    this.pushFeed(`已紧急跃迁返回${this.getFriendlyBaseName()}`, 'cyan');
    this.emitHud();
  }

  public warpToBlueBase(): void {
    this.warpToFriendlyBase();
  }

  public purchaseOrEquipUnit(targetId: UnitChassisId): { ok: boolean; message: string } {
    this.audio.unlock();
    const spec = getUnitSpec(targetId);
    const inBase =
      this.respawnTimer > 0 ||
      this.playerPos.distanceTo(this.getFriendlyBasePos()) <= this.arena.baseSafeRadius + 4;

    if (!inBase) {
      return { ok: false, message: `请先返回${this.getFriendlyBaseName()}再购置/更换战甲战舰` };
    }

    const alreadyOwned = this.ownedUnits.includes(targetId);
    if (!alreadyOwned) {
      if (this.credits < spec.cost) {
        return { ok: false, message: `积分不足，还差 ${spec.cost - this.credits} 积分` };
      }
      this.credits -= spec.cost;
      this.ownedUnits = [...this.ownedUnits, targetId];
      this.audio.playPurchase();
      this.pushFeed(`机库购置成功：已解锁「${spec.code} ${spec.name}」`, 'gold');
    } else {
      this.audio.playTransform(true);
      this.pushFeed(`机库整备完成：已切换驾驶「${spec.code} ${spec.name}」`, 'cyan');
    }

    this.chassisId = targetId;
    this.skillActiveTimer = 0;
    this.skillActiveKind = null;
    this.orbitalBeamGroup.visible = false;
    this.skillKills = Math.min(this.skillKills, spec.skill.killsRequired);
    this.buildPlayerRig(targetId);
    this.playerRig.root.visible = this.respawnTimer <= 0 && this.cameraMode === 'third';
    this.net.sendUnitSelect(targetId);
    this.emitHud();
    return { ok: true, message: `已装备 ${spec.code} ${spec.name}` };
  }

  public requestPointerLock(): void {
    this.audio.unlock();
    if (!this.shopOpen && this.phase === 'playing') {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  public setTouchInput(input: {
    moveX?: number;
    moveY?: number;
    ascend?: boolean;
    descend?: boolean;
    boost?: boolean;
    fire?: boolean;
    lookDeltaX?: number;
    lookDeltaY?: number;
  }): void {
    this.audio.unlock();
    if (input.moveX !== undefined) this.touchMoveX = input.moveX;
    if (input.moveY !== undefined) this.touchMoveY = input.moveY;
    if (input.ascend !== undefined) this.touchAscend = input.ascend;
    if (input.descend !== undefined) this.touchDescend = input.descend;
    if (input.boost !== undefined) this.touchBoost = input.boost;
    if (input.fire !== undefined) this.touchFire = input.fire;
    if (input.lookDeltaX) {
      this.playerYaw -= input.lookDeltaX * 0.0055;
    }
    if (input.lookDeltaY) {
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - input.lookDeltaY * 0.0045,
        -1.15,
        1.15,
      );
    }
  }

  public resetInput = () => {
    this.keys.clear();
    this.firing = this.dragging = this.touchFire = this.touchBoost = false;
    this.touchMoveX = this.touchMoveY = 0;
    this.touchAscend = this.touchDescend = false;
  };

  // Event listeners
  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;
    if (this.phase === 'setup') {
      if (code === 'KeyM' && !e.repeat) this.toggleMute();
      return;
    }
    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }
    if (this.shopOpen && code !== 'KeyG' && code !== 'KeyM') return;
    this.keys.add(code);
    this.audio.unlock();

    if (e.repeat) return;
    if (code === 'KeyQ') {
      this.toggleForm();
    } else if (code === 'KeyF') {
      this.activateSkill();
    } else if (code === 'KeyV') {
      this.toggleCameraMode();
    } else if (code === 'KeyM') {
      this.toggleMute();
    } else if (code === 'KeyG') {
      this.warpToFriendlyBase();
    } else if (code === 'KeyE') {
      this.triggerEngineerRepair();
    } else if (code === 'KeyT') {
      this.sendTacticalPing('attack');
    } else if (code === 'Digit1') {
      this.sendTacticalPing('attack');
    } else if (code === 'Digit2') {
      this.sendTacticalPing('defend');
    } else if (code === 'Digit3') {
      this.sendTacticalPing('escort');
    } else if (code === 'Digit4') {
      this.sendTacticalPing('repair');
    } else if (code === 'Digit5') {
      this.sendTacticalPing('rally');
    } else if (code === 'KeyR') {
      if (this.ventCooldown <= 0 && (this.weaponHeat > 8 || this.chassisHeat > 10)) {
        this.arsenal.cool();
        this.weaponHeat = Math.max(0, this.weaponHeat - 48);
        this.chassisHeat = Math.max(0, this.chassisHeat - 45);
        this.heatCoolDelay = 0;
        this.ventCooldown = 2.2;
        if (this.weaponHeat <= 25) this.overheated = false;
        if (this.chassisHeat <= 32) this.chassisOverheated = false;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.shopOpen || this.phase !== 'playing') return;
    this.audio.unlock();
    if (e.button === 0) {
      this.firing = true;
      if (!this.pointerLocked) {
        this.dragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.renderer.domElement.requestPointerLock?.();
      }
    } else if (e.button === 2) {
      e.preventDefault();
      this.toggleForm();
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.firing = false;
      this.dragging = false;
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.shopOpen || this.phase !== 'playing') return;
    const sens = 0.0022;
    if (this.pointerLocked) {
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - e.movementY * sens,
        -1.15,
        1.15,
      );
    } else if (this.dragging) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.playerYaw -= dx * 0.004;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * 0.0035, -1.15, 1.15);
    }
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handlePointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked) {
      this.firing = false;
      this.dragging = false;
    }
    this.emitHud();
  };

  private pixelRatio(): number {
    if (this.isSoftwareGl || this.qualityTier === 'low') return 1;
    const cap = this.qualityTier === 'medium' ? 1.35 : 2;
    const area = Math.max(1, this.container.clientWidth * this.container.clientHeight);
    return Math.min(window.devicePixelRatio, cap, Math.sqrt(4150000 / area));
  }

  private handleResize = () => {
    this.renderer.setPixelRatio(this.pixelRatio());
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('blur',this.resetInput);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.handleMouseDown);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private pushFeed(text: string, accent: KillFeedItem['accent']): void {
    this.killFeed = [{ id: this.feedSeq++, text, accent }, ...this.killFeed].slice(0, 5);
  }

  private addScoreAndCredits(points: number): void {
    this.credits += points;
    this.totalScore += points;
    if (this.totalScore > this.bestScore) {
      this.bestScore = this.totalScore;
      try {
        localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
      } catch {
        // ignore
      }
    }
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number, maxScale: number, maxAge = 0.45): void {
    this.fx.burst(pos,colorHex,maxScale);
    const mat = new THREE.SpriteMaterial({
      map: this.textures.flare,
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Sprite(mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);
    this.bursts.push({ mesh, mat, age: 0, maxAge, maxScale });
  }

  private gainSkillCharge(amount: number): void {
    if (this.skillActiveTimer > 0) return;
    const spec = getUnitSpec(this.chassisId);
    const req = spec.skill.killsRequired;
    const wasReady = this.skillKills >= req;
    this.skillKills = Math.min(req, this.skillKills + amount);
    if (!wasReady && this.skillKills >= req) {
      this.audio.playPurchase();
      this.killBanner = `技能已就绪！按 F 释放「${spec.skill.name}」`;
      this.killBannerTimer = 2.8;
      this.pushFeed(`技能充能完毕：按 F 释放「${spec.skill.name}」[${spec.skill.tag}]`, 'gold');
    }
  }

  private spawnBeamStreak(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex: number,
    radius = 0.22,
    maxAge = 0.095,
  ): void {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.beamUnitGeo, mat);
    mesh.position.copy(start).lerp(end, 0.5);
    mesh.scale.set(radius, radius, dist);
    mesh.lookAt(end);
    this.scene.add(mesh);
    this.beamStreaks.push({ mesh, mat, age: 0, maxAge });
  }

  private spawnDebris(origin: THREE.Vector3, glowHex: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 3 === 0 ? 0x334155 : 0x64748b,
        emissive: glowHex,
        emissiveIntensity: i % 2 === 0 ? 1.1 : 0.35,
        metalness: 0.72,
        roughness: 0.38,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(this.debrisGeo, mat);
      const s = 0.65 + Math.random() * 1.45;
      mesh.scale.set(s, s * (0.6 + Math.random() * 0.7), s);
      mesh.position.copy(origin);
      mesh.position.x += (Math.random() - 0.5) * 3.2;
      mesh.position.y += (Math.random() - 0.5) * 3.2;
      mesh.position.z += (Math.random() - 0.5) * 3.2;
      this.scene.add(mesh);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 36,
        (Math.random() - 0.5) * 32,
        (Math.random() - 0.5) * 36,
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7,
        (Math.random() - 0.5) * 7,
      );
      this.debrisChunks.push({ mesh, mat, vel, rotVel, age: 0, maxAge: 2.2 + Math.random() * 1.1 });
    }
  }

  private spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    team: TeamId,
    ownerIsPlayer: boolean,
    ownerName: string,
    kind: ProjectileVisualKind = 'bolt',
  ): void {
    const slot = this.projectiles.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.team = team;
    slot.ownerIsPlayer = ownerIsPlayer;
    slot.ownerName = ownerName;
    slot.pos.copy(origin);
    slot.vel.copy(dir).normalize().multiplyScalar(speed);
    slot.damage = damage;
    slot.kind = kind;
    slot.travel = 0;
    slot.hot = ownerIsPlayer ? this.arsenal.barrel : 0;
    slot.tint = team === 'red' ? 0xff3e28 : 0x39bfff;
    if (ownerIsPlayer) {
      slot.tint = this.skillActiveKind === 'berserk'
        ? 0xff9c19
        : shotColors[kind] ?? getUnitSpec(this.chassisId).glowColor;
      this.arsenal.stamp(slot, false, true);
    }
    slot.pierce = kind === 'blade';
    slot.hitRadius = kind === 'blade' ? 3.1 : ownerIsPlayer ? 1.25 : 0.45;
    slot.life = kind === 'blade' ? 1.15 : 1.95;

    if (kind === 'blade') {
      slot.mesh.geometry = this.projGeoBlade;
      slot.mesh.material = this.projMatBlade;
      slot.mesh.scale.set(1.2, 1.0, 1.15);
    } else {
      slot.mesh.geometry = this.projGeoBlue;
      if (team === 'red') {
        slot.mesh.material = this.projMatRed;
        slot.mesh.scale.set(1, 1, 1);
      } else if (kind === 'gatling') {
        slot.mesh.material = this.projMatGatling;
        slot.mesh.scale.set(1.05, 1.05, 1.45);
      } else if (kind === 'emp') {
        slot.mesh.material = this.projMatEmp;
        slot.mesh.scale.set(1.25, 1.25, 2.2);
      } else if (kind === 'prism') {
        slot.mesh.material = this.projMatPrism;
        slot.mesh.scale.set(1.15, 1.15, 2.35);
      } else if (kind === 'laser') {
        slot.mesh.material = this.projMatLaser;
        slot.mesh.scale.set(1.2, 1.2, 2.2);
      } else {
        slot.mesh.material = this.projMatBlue;
        slot.mesh.scale.set(1.05, 1.05, 1.35);
      }
    }

    slot.mesh.position.copy(origin);
    // origin may alias _v2. Preserve it for the muzzle flash and beam streak.
    slot.mesh.lookAt(_vProj.copy(origin).add(slot.vel));
    slot.mesh.visible = true;
  }

  private resolveSphereColliders(pos: THREE.Vector3, vel: THREE.Vector3, unitRadius: number): void {
    const pushFromSphere = (cx: number, cy: number, cz: number, cr: number) => {
      const dx = pos.x - cx;
      const dy = pos.y - cy;
      const dz = pos.z - cz;
      const minD = cr + unitRadius;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq < minD * minD && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const nz = dz / dist;
        const push = minD - dist;
        pos.x += nx * push;
        pos.y += ny * push;
        pos.z += nz * push;
        const vn = vel.x * nx + vel.y * ny + vel.z * nz;
        if (vn < 0) {
          vel.x -= nx * vn * 1.2;
          vel.y -= ny * vn * 1.2;
          vel.z -= nz * vn * 1.2;
        }
      }
    };

    const cols = this.arena.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      pushFromSphere(c.x, c.y, c.z, c.radius);
    }
    const structs = this.arena.destructibles;
    for (let i = 0; i < structs.length; i++) {
      const s = structs[i];
      if (!s.alive) continue;
      pushFromSphere(s.position.x, s.position.y, s.position.z, s.radius);
    }

    // Soft interstellar orbital sector bounds
    pos.x = THREE.MathUtils.clamp(pos.x, -600, 600);
    pos.y = THREE.MathUtils.clamp(pos.y, -155, 170);
    pos.z = THREE.MathUtils.clamp(pos.z, -600, 600);
  }

  private updatePlayer(dt: number): void {
    const spec = getUnitSpec(this.chassisId);
    const mod = FORM_MODIFIERS[this.form];

    // Smooth dual-form morph progress
    const targetMorph = this.form === 'ship' ? 1 : 0;
    this.morphT = THREE.MathUtils.damp(this.morphT, targetMorph, 7.5, dt);

    // Handle respawn timer
    if (this.respawnTimer > 0) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer === 0) {
        this.respawnPlayerImmediate();
        this.pushFeed(`已从${this.getFriendlyBaseName()}重新整备出击`, 'cyan');
      }
      return;
    }

    // Optional keyboard look assist
    if (!this.shopOpen) {
      if (this.keys.has('ArrowLeft')) this.playerYaw += dt * 1.9;
      if (this.keys.has('ArrowRight')) this.playerYaw -= dt * 1.9;
      if (this.keys.has('ArrowUp')) {
        this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + dt * 1.4, -1.15, 1.15);
      }
      if (this.keys.has('ArrowDown')) {
        this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dt * 1.4, -1.15, 1.15);
      }
    }

    // Gather directional space thrust input (WASD + Space ascend + C descend + Shift boost)
    let moveFwd = 0;
    let moveRight = 0;
    let moveUp = 0;
    let wantBoost = false;

    if (!this.shopOpen && this.phase === 'playing') {
      if (this.keys.has('KeyW')) moveFwd += 1;
      if (this.keys.has('KeyS')) moveFwd -= 1;
      if (this.keys.has('KeyD')) moveRight += 1;
      if (this.keys.has('KeyA')) moveRight -= 1;
      moveFwd += this.touchMoveY;
      moveRight += this.touchMoveX;

      if (this.keys.has('Space') || this.touchAscend) moveUp += 1;
      if (this.keys.has('KeyC') || this.touchDescend) moveUp -= 1;

      wantBoost =
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost) &&
        this.energy > 4 &&
        !this.chassisOverheated;
    }

    // Update transform lifecycle & repair cooldown
    this.transformCooldown = Math.max(0, this.transformCooldown - dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);
    if (this.transformPhase === 'entering') {
      this.transformTimer -= dt;
      if (this.transformTimer <= 0) {
        this.transformPhase = 'active';
        this.transformTimer = 0.22;
      }
    } else if (this.transformPhase === 'active') {
      this.transformTimer -= dt;
      if (this.transformTimer <= 0) {
        this.transformPhase = 'exiting';
        this.transformTimer = 0.18;
      }
    } else if (this.transformPhase === 'exiting') {
      this.transformTimer -= dt;
      if (this.transformTimer <= 0) {
        this.transformPhase = 'idle';
      }
    }

    // Check EMP Storm localized cooling interference
    const ev = this.simSnap?.activeEvent;
    this.inEmpStorm = Boolean(
      ev &&
        ev.kind === 'emp_storm' &&
        ev.phase === 'active' &&
        Math.hypot(
          this.playerPos.x - ev.position.x,
          this.playerPos.y - ev.position.y,
          this.playerPos.z - ev.position.z,
        ) <= ev.radius,
    );

    if (wantBoost && !this.wasBoosting) {
      this.audio.playBoostEngage(this.form);
    }
    this.wasBoosting = wantBoost;

    const inputMag = Math.min(1, Math.hypot(moveFwd, moveRight, moveUp));
    const isThrusting = inputMag > 0.05 || wantBoost;

    // Thruster spool-up / propulsion readiness (推进准备)
    if (isThrusting) {
      this.propulsionSpool = Math.min(1, this.propulsionSpool + dt * (wantBoost ? 5.2 : 3.4));
    } else {
      this.propulsionSpool = Math.max(0, this.propulsionSpool - dt * 1.65);
    }

    const berserkActive = this.skillActiveTimer > 0 && this.skillActiveKind === 'berserk';

    // Energy management for Shift starlight warp afterburner
    if (berserkActive) {
      this.energy = this.maxEnergy;
    } else if (wantBoost) {
      this.energy = Math.max(0, this.energy - dt * (this.form === 'ship' ? 18 : 28));
    } else {
      this.energy = Math.min(this.maxEnergy, this.energy + dt * (isThrusting ? 16 : 26));
    }

    // Compute camera-aligned 3D basis vectors
    _e1.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _q1.setFromEuler(_e1);
    _vForward.set(0, 0, -1).applyQuaternion(_q1).normalize();
    _vRight.set(1, 0, 0).applyQuaternion(_q1).normalize();

    // Desired thrust vector
    _v1.set(0, 0, 0);
    if (Math.abs(moveFwd) > 0.01) _v1.addScaledVector(_vForward, moveFwd);
    if (Math.abs(moveRight) > 0.01) _v1.addScaledVector(_vRight, moveRight);
    if (Math.abs(moveUp) > 0.01) _v1.addScaledVector(_vUp, moveUp * 0.92);
    // In Starfighter boost with no directional keys, push straight forward
    if (wantBoost && _v1.lengthSq() < 0.01) {
      _v1.copy(_vForward);
    }
    if (_v1.lengthSq() > 0.001) {
      _v1.normalize();
    }

    // Effective max speed & acceleration (Starfighter interstellar cruise + Berserk overdrive)
    const speedBonus = berserkActive ? 1.38 : 1.0;
    const cruiseMax = spec.baseSpeed * mod.speedMult * speedBonus;
    const boostMax = spec.boostSpeed * mod.speedMult * speedBonus;
    const targetMaxSpeed = wantBoost ? boostMax : cruiseMax;
    const spoolFactor = 0.35 + this.propulsionSpool * 0.65;
    const accel =
      (wantBoost ? 118 : 66) * (this.form === 'ship' ? 1.32 : 1.0) * spoolFactor * speedBonus;

    if (_v1.lengthSq() > 0.001) {
      this.playerVel.addScaledVector(_v1, accel * dt);
    }

    // Authentic zero-G space floating inertia (gentle inertial drift damping rather than instant stop)
    const dragRate = isThrusting ? 1.45 : 0.72;
    const dragMult = Math.exp(-dragRate * dt);
    this.playerVel.multiplyScalar(dragMult);

    const curSpeed = this.playerVel.length();
    if (curSpeed > targetMaxSpeed) {
      this.playerVel.multiplyScalar(
        THREE.MathUtils.damp(curSpeed, targetMaxSpeed, 5.5, dt) / curSpeed,
      );
    }

    // Apply displacement + orbital cover & floating structure collision
    this.playerPos.addScaledVector(this.playerVel, dt);
    this.resolveSphereColliders(this.playerPos, this.playerVel, 2.3);

    // Banking roll for cinematic flight sensation
    const targetRoll = -moveRight * (this.form === 'ship' ? 0.56 : 0.24);
    this.playerRoll = THREE.MathUtils.damp(this.playerRoll, targetRoll, 7, dt);

    // Orient & animate Player 3D Rig
    this.playerRig.root.position.copy(this.playerPos);
    _e1.set(this.playerPitch * (this.form === 'ship' ? 0.85 : 0.32), this.playerYaw, 0, 'YXZ');
    this.playerRig.root.quaternion.setFromEuler(_e1);

    this.recoil = THREE.MathUtils.damp(this.recoil, 0, 18, dt);
    this.cameraRecoil = THREE.MathUtils.damp(this.cameraRecoil, 0, 22, dt);
    const activeSkillAura = this.skillActiveTimer > 0 ? spec.skill.colorHex : null;
    this.playerRig.applyMorph(
      this.morphT,
      this.elapsed,
      Math.min(1, curSpeed / Math.max(1, cruiseMax)),
      wantBoost || berserkActive ? 1 : 0,
      this.playerRoll,
      this.recoil,
      moveUp > 0.1,
      moveUp < -0.1,
      this.shield / Math.max(1, this.maxShield),
      activeSkillAura,
    );

    // Shield regeneration + Friendly Base Hangar repair
    const inFriendlyBase =
      this.playerPos.distanceTo(this.getFriendlyBasePos()) <= this.arena.baseSafeRadius;
    if (inFriendlyBase) {
      this.hp = Math.min(this.maxHp, this.hp + dt * 55);
      this.shield = Math.min(this.maxShield, this.shield + dt * 65);
    } else {
      this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
      if (this.shieldRegenDelay <= 0 && this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + dt * 16 * mod.shieldRegenMult);
      }
    }

    // Smooth camera choreography (3rd-person chase vs 1st-person visor cockpit)
    const targetFov = berserkActive
      ? 84
      : wantBoost
        ? 82
        : this.form === 'ship'
          ? 74
          : 67;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    const recoilKick = this.cameraRecoil * 0.0085;
    if (this.cameraMode === 'first') {
      this.playerRig.root.visible = false;
      _vCamTarget.copy(this.playerPos).addScaledVector(_vUp, 0.75).addScaledVector(_vForward, 0.8);
      this.camera.position.copy(_vCamTarget);
      _vLookAt.copy(_vCamTarget).addScaledVector(_vForward, 80);
      this.camera.lookAt(_vLookAt);
      this.camera.rotateX(recoilKick);
    } else {
      this.playerRig.root.visible = true;
      const fit = Math.max(1, 0.84 / this.camera.aspect);
      const camBack =
        (THREE.MathUtils.lerp(11.5, 11.2, this.morphT) +
          (wantBoost ? 1.6 : 0) +
          this.cameraRecoil * 0.42) *
        fit;
      const camUp = THREE.MathUtils.lerp(3.04, 4.3, this.morphT) * Math.sqrt(fit);
      _vCamTarget
        .copy(this.playerPos)
        .addScaledVector(_vForward, -camBack)
        .addScaledVector(_vUp, camUp)
        .addScaledVector(_vRight, 2.25 * Math.min(1, this.camera.aspect) * (1 - this.morphT * 0.85));

      this.camCurrentPos.x = THREE.MathUtils.damp(this.camCurrentPos.x, _vCamTarget.x, 12, dt);
      this.camCurrentPos.y = THREE.MathUtils.damp(this.camCurrentPos.y, _vCamTarget.y, 12, dt);
      this.camCurrentPos.z = THREE.MathUtils.damp(this.camCurrentPos.z, _vCamTarget.z, 12, dt);
      this.camera.position.copy(this.camCurrentPos);

      _vLookAt.copy(this.playerPos).addScaledVector(_vForward, 58);
      this.camCurrentLook.x = THREE.MathUtils.damp(this.camCurrentLook.x, _vLookAt.x, 16, dt);
      this.camCurrentLook.y = THREE.MathUtils.damp(this.camCurrentLook.y, _vLookAt.y, 16, dt);
      this.camCurrentLook.z = THREE.MathUtils.damp(this.camCurrentLook.z, _vLookAt.z, 16, dt);
      this.camera.lookAt(this.camCurrentLook);
      this.camera.rotateX(recoilKick);
      this.camera.rotateZ(this.playerRoll * 0.13);
    }

    // Dual Heat cooling: Weapon Heat + Chassis Heat (EMP storm slows cooling by 45%)
    const coolFactor = this.inEmpStorm ? 0.55 : 1.0;
    this.ventCooldown = Math.max(0, this.ventCooldown - dt);
    this.heatCoolDelay = Math.max(0, this.heatCoolDelay - dt);
    if (berserkActive) {
      this.weaponHeat = 0;
      this.overheated = false;
      this.chassisHeat = Math.min(100, this.chassisHeat + dt * 7.5);
    } else if (this.overheated) {
      this.weaponHeat = Math.max(0, this.weaponHeat - dt * 32 * coolFactor);
      if (this.weaponHeat <= 16) {
        this.overheated = false;
      }
    } else if (this.heatCoolDelay <= 0) {
      this.weaponHeat = Math.max(0, this.weaponHeat - dt * 46 * coolFactor);
    }

    // Chassis heat rises during Shift boost or sustained heavy fire; cools otherwise
    const role = UNIT_ROLE_MAP[this.chassisId];
    if (wantBoost) {
      const boostHeatRate = role === 'skirmisher' ? 19 : role === 'energy_assault' ? 21 : 15;
      this.chassisHeat = Math.min(100, this.chassisHeat + dt * boostHeatRate);
      if (this.chassisHeat >= 100 && !this.chassisOverheated) {
        this.chassisOverheated = true;
        this.pushFeed('机体核心过热！推进器与变形暂锁，按 R 散热', 'red');
      }
    } else {
      const chassisCoolRate = this.chassisOverheated ? 26 : 22;
      this.chassisHeat = Math.max(0, this.chassisHeat - dt * chassisCoolRate * coolFactor);
      if (this.chassisOverheated && this.chassisHeat <= 32) {
        this.chassisOverheated = false;
      }
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const wantsFire =
      (this.firing || this.touchFire) && !this.shopOpen && this.phase === 'playing';
    if (wantsFire && !this.overheated && this.fireCooldown <= 0) {
      const fireRate = spec.baseFireRate * mod.fireRateMult * (berserkActive ? 1.55 : 1.0);
      this.fireCooldown = 1 / fireRate;
      const dmg = spec.baseDamage * mod.damageMult * (berserkActive ? 1.45 : 1.0);
      const spread = spec.spreadRad * mod.spreadMult;
      this.shotCounter += 1;

      // Compute crosshair convergence point in world space (converges cleanly onto aimed enemies/structures!)
      const camDir = this.camera.getWorldDirection(_vLookAt);
      const enemyTeam = this.getEnemyTeam();
      let aimDist = 380;
      for (let uIdx = 0; uIdx < this.aiUnits.length; uIdx++) {
        const u = this.aiUnits[uIdx];
        if (!u.alive || u.team !== enemyTeam) continue;
        _v2.copy(u.pos).sub(this.camera.position);
        const along = _v2.dot(camDir);
        if (along > 8 && along < aimDist) {
          const perpSq = _v2.lengthSq() - along * along;
          const lockR = u.hitRadius + 2.4;
          if (perpSq < lockR * lockR) {
            aimDist = along;
          }
        }
      }
      for (let sIdx = 0; sIdx < this.arena.destructibles.length; sIdx++) {
        const s = this.arena.destructibles[sIdx];
        if (!s.alive || (s.team !== 'neutral' && s.team === this.playerTeam)) continue;
        _v2.copy(s.position).sub(this.camera.position);
        const along = _v2.dot(camDir);
        if (along > 8 && along < aimDist) {
          const perpSq = _v2.lengthSq() - along * along;
          const lockR = s.radius + 1.5;
          if (perpSq < lockR * lockR) {
            aimDist = along;
          }
        }
      }
      _v1.copy(this.camera.position).addScaledVector(camDir, aimDist);
      this.playerRig.root.updateMatrixWorld(true);

      const fireFromNode = (
        muzzleNode: THREE.Object3D,
        kind: ProjectileVisualKind,
        shotDmg: number,
        shotSpeed: number,
        drawBeamColor?: number,
      ) => {
        muzzleNode.getWorldPosition(_v2);
        _v3.copy(_v1).sub(_v2).normalize();
        _v3.x += (Math.random() - 0.5) * spread * 2;
        _v3.y += (Math.random() - 0.5) * spread * 2;
        _v3.z += (Math.random() - 0.5) * spread * 2;
        _v3.normalize();
        this.spawnProjectile(_v2, _v3, shotSpeed, shotDmg, this.playerTeam, true, this.playerName, kind);
        if (drawBeamColor !== undefined) {
          const beamEnd = _v2.clone().addScaledVector(_v3, Math.min(aimDist, 165));
          this.spawnBeamStreak(_v2, beamEnd, drawBeamColor, kind === 'prism' ? 0.105 : 0.095, 0.085);
        }
      };

      const style = spec.weaponStyle;
      let isBladeWaveShot = false;
      let flashColor = 0x7cdfff;

      if (style === 'blade_smg') {
        isBladeWaveShot = berserkActive || this.shotCounter % 3 === 0;
        const node = this.altMuzzle ? this.playerRig.muzzleLeft : this.playerRig.muzzleRight;
        this.altMuzzle = !this.altMuzzle;
        if (isBladeWaveShot) {
          flashColor = berserkActive ? 0xfbbf24 : 0x5efce8;
          fireFromNode(node, 'blade', dmg * 1.45, spec.projectileSpeed * 0.92);
        } else {
          flashColor = 0x38f8d4;
          fireFromNode(node, 'bolt', dmg, spec.projectileSpeed);
        }
      } else if (style === 'laser_emp') {
        flashColor = 0xc084fc;
        const node =
          this.form === 'ship'
            ? this.altMuzzle
              ? this.playerRig.muzzleLeft
              : this.playerRig.muzzleRight
            : this.playerRig.muzzleRight;
        this.altMuzzle = !this.altMuzzle;
        fireFromNode(node, 'emp', dmg, spec.projectileSpeed, 0xa855f7);
      } else if (style === 'gatling_shield') {
        flashColor = 0xffb84d;
        const node =
          this.form === 'ship'
            ? this.altMuzzle
              ? this.playerRig.muzzleLeft
              : this.playerRig.muzzleRight
            : this.playerRig.muzzleRight;
        this.altMuzzle = !this.altMuzzle;
        fireFromNode(node, 'gatling', dmg, spec.projectileSpeed);
      } else if (style === 'prism_array') {
        flashColor = 0x9ff6ff;
        // Twin simultaneous prism laser salvo!
        fireFromNode(
          this.playerRig.muzzleLeft,
          'prism',
          dmg * 0.62,
          spec.projectileSpeed,
          0x67e8f9,
        );
        fireFromNode(
          this.playerRig.muzzleRight,
          'prism',
          dmg * 0.62,
          spec.projectileSpeed,
          0x67e8f9,
        );
      } else {
        // autocannon
        flashColor = 0x5ee6ff;
        if (this.form === 'ship' && this.shotCounter % 2 === 0) {
          fireFromNode(this.playerRig.muzzleLeft, 'bolt', dmg * 0.56, spec.projectileSpeed);
          fireFromNode(this.playerRig.muzzleRight, 'bolt', dmg * 0.56, spec.projectileSpeed);
        } else {
          const node =
            this.form === 'ship'
              ? this.altMuzzle
                ? this.playerRig.muzzleLeft
                : this.playerRig.muzzleRight
              : this.playerRig.muzzleRight;
          this.altMuzzle = !this.altMuzzle;
          fireFromNode(node, 'bolt', dmg, spec.projectileSpeed);
        }
      }

      // Punchy muzzle glow & tactile recoil feedback
      this.muzzleLight.color.setHex(flashColor);
      this.muzzleGlow.material.color.setHex(flashColor);
      this.muzzleGlow.position.copy(_v2);
      this.muzzleLight.position.copy(_v2);
      this.muzzleLight.intensity = 44;
      this.recoil = 1;
      this.cameraRecoil = Math.min(1, this.cameraRecoil + (style === 'gatling_shield' ? 0.52 : 0.36));

      if (!berserkActive) {
        const heatGain = spec.heatPerShot * (this.form === 'ship' ? 0.68 : 1.0);
        this.weaponHeat = Math.min(100, this.weaponHeat + heatGain);
        this.heatCoolDelay = 0.28;
        if (this.weaponHeat >= 99.5) {
          this.overheated = true;
          this.pushFeed('武器过热强制冷却中，可按 R 紧急散热或停火控温', 'red');
        }
      }
      this.audio.playWeaponFire(this.form, style, isBladeWaveShot);
    }

    this.arsenal.updateHeat(
      dt,
      wantsFire && !this.overheated,
      wantBoost,
      this.weaponHeat,
      this.overheated,
      berserkActive,
      this.chassisHeat,
      this.chassisOverheated,
    );

    // Update audio propulsion hum
    this.audio.updatePropulsion(
      Math.min(1, curSpeed / Math.max(1, cruiseMax)),
      this.propulsionSpool,
      wantBoost || berserkActive,
      this.form,
      true,
    );
  }

  private updateActiveSkill(dt: number): void {
    if (this.skillActiveTimer <= 0 || !this.skillActiveKind) {
      this.orbitalBeamGroup.visible = false;
      return;
    }

    this.skillActiveTimer = Math.max(0, this.skillActiveTimer - dt);
    this.skillEffectTick += dt;

    const enemyTeam = this.getEnemyTeam();
    if (this.skillActiveKind === 'heal') {
      if (this.skillEffectTick >= 0.4) {
        this.skillEffectTick = 0;
        this.hp = Math.min(this.maxHp, this.hp + 16);
        this.shield = Math.min(this.maxShield, this.shield + 20);
        for (const u of this.aiUnits) {
          if (!u.alive || u.team !== this.playerTeam) continue;
          if (u.pos.distanceTo(this.playerPos) <= 68) {
            u.hp = Math.min(u.maxHp, u.hp + 20);
            u.shield = Math.min(u.maxShield, u.shield + 18);
          }
        }
      }
    } else if (this.skillActiveKind === 'fortress') {
      if (this.skillEffectTick >= 0.5) {
        this.skillEffectTick = 0;
        for (const u of this.aiUnits) {
          if (!u.alive || u.team !== enemyTeam) continue;
          const dist = u.pos.distanceTo(this.playerPos);
          if (dist <= 30) {
            this.damageAiUnit(u, 24, true, this.playerName, false);
            _v1.copy(u.pos).sub(this.playerPos).normalize();
            u.vel.addScaledVector(_v1, 22);
          }
        }
      }
    } else if (this.skillActiveKind === 'orbital') {
      // Giant 240m piercing orbital hyper-beam aligned straight down camera aim!
      const aimDir = this.camera.getWorldDirection(_v1);
      _v2.copy(this.playerPos).addScaledVector(aimDir, 4.2);
      this.orbitalBeamGroup.position.copy(_v2);
      _v3.copy(_v2).addScaledVector(aimDir, 50);
      this.orbitalBeamGroup.lookAt(_v3);
      const pulse = 1 + Math.sin(this.elapsed * 42) * 0.16;
      this.orbitalBeamGroup.scale.set(pulse, pulse, 1);
      this.orbitalBeamGroup.visible = this.respawnTimer <= 0;

      if (this.skillEffectTick >= 0.12 && this.respawnTimer <= 0) {
        this.skillEffectTick = 0;
        const beamLen = 240;
        const beamRadius = 14.5;
        for (const u of this.aiUnits) {
          if (!u.alive || u.team !== enemyTeam) continue;
          _v3.copy(u.pos).sub(_v2);
          const along = _v3.dot(aimDir);
          if (along > 0 && along < beamLen) {
            const perpSq = _v3.lengthSq() - along * along;
            if (perpSq < beamRadius * beamRadius) {
              this.damageAiUnit(u, 36, true, this.playerName, false);
              this.spawnBurst(u.pos, 0xf43f5e, 3.6, 0.25);
            }
          }
        }
        for (const s of this.arena.destructibles) {
          if (!s.alive || (s.team !== 'neutral' && s.team === this.playerTeam)) continue;
          _v3.copy(s.position).sub(_v2);
          const along = _v3.dot(aimDir);
          if (along > 0 && along < beamLen) {
            const perpSq = _v3.lengthSq() - along * along;
            const r = beamRadius + s.radius;
            if (perpSq < r * r) {
              this.damageStructure(s, 44, true);
              this.spawnBurst(s.position, 0xfb7185, 4.2, 0.28);
            }
          }
        }
      }
    }

    if (this.skillActiveTimer <= 0) {
      this.skillActiveKind = null;
      this.orbitalBeamGroup.visible = false;
      this.emitHud();
    }
  }

  private pickStrategicPoint(team: TeamId): ControlPointId {
    // Prefer unlocked neutral or enemy-held points; avoid stalling on 60s-locked enemy points
    const scores = this.points.map((pt) => {
      let weight = 10 + Math.random() * 14;
      if (pt.owner === 'neutral') weight += 26;
      else if (pt.owner !== team) {
        weight += pt.lockTimer > 6 ? -36 : 22;
      } else if (pt.contested) {
        weight += 30;
      } else if (pt.lockTimer > 6) {
        weight -= 14;
      }
      return { id: pt.id, weight };
    });
    scores.sort((a, b) => b.weight - a.weight);
    return scores[0].id;
  }

  private updateAiUnits(dt: number): void {
    for (let i = 0; i < this.aiUnits.length; i++) {
      const u = this.aiUnits[i];
      if (!u.alive) {
        u.respawnTimer -= dt;
        if (u.respawnTimer <= 0) {
          this.placeAtBase(u, i);
          u.targetPointId = this.pickStrategicPoint(u.team);
        }
        continue;
      }

      const spec = getUnitSpec(u.chassisId);
      // Shield regen
      u.shieldDelay = Math.max(0, u.shieldDelay - dt);
      if (u.shieldDelay <= 0 && u.shield < u.maxShield) {
        u.shield = Math.min(u.maxShield, u.shield + dt * (u.kind === 'ace' ? 12 : 6));
      }

      // Periodic strategic objective reassignment (also redirect away from locked enemy points)
      u.retargetTimer -= dt;
      if (u.retargetTimer <= 0) {
        u.retargetTimer = 4.2 + Math.random() * 3.8;
        const currentPt = this.points.find((p) => p.id === u.targetPointId);
        const lockedUnusable =
          currentPt &&
          ((currentPt.owner === u.team && !currentPt.contested) ||
            (currentPt.owner !== u.team && currentPt.lockTimer > 6));
        if (lockedUnusable) {
          u.targetPointId = this.pickStrategicPoint(u.team);
        }
      }

      const goalPt = this.points.find((p) => p.id === u.targetPointId) ?? this.points[1];
      const distToGoal = u.pos.distanceTo(goalPt.position);

      // Find nearest visible hostile target
      let enemyPos: THREE.Vector3 | null = null;
      let enemyDist = 195;

      // Enemy units can target the player
      if (u.team !== this.playerTeam && this.respawnTimer <= 0) {
        const dp = u.pos.distanceTo(this.playerPos);
        if (dp < enemyDist) {
          enemyDist = dp;
          enemyPos = this.playerPos;
        }
      }
      for (let j = 0; j < this.aiUnits.length; j++) {
        const other = this.aiUnits[j];
        if (!other.alive || other.team === u.team) continue;
        const d = u.pos.distanceTo(other.pos);
        if (d < enemyDist) {
          enemyDist = d;
          enemyPos = other.pos;
        }
      }

      // Ace pilots dynamically transform: Ship form while transiting, Mecha form while brawling/capturing!
      if (u.kind === 'ace') {
        const wantShip = distToGoal > 95 && enemyDist > 60;
        u.form = wantShip ? 'ship' : 'mecha';
        u.morphT = THREE.MathUtils.damp(u.morphT, wantShip ? 1 : 0, 5.5, dt);
      }

      // Compute 3D orbital steering target
      u.orbitPhase += dt * (u.kind === 'ace' ? 0.85 : 0.72) * u.orbitDir;
      const orbitR = goalPt.captureRadius * 0.56;
      const desiredX = goalPt.position.x + Math.cos(u.orbitPhase) * orbitR;
      const desiredY = goalPt.position.y + Math.sin(u.orbitPhase * 1.4) * 11;
      const desiredZ = goalPt.position.z + Math.sin(u.orbitPhase) * orbitR;

      _v1.set(desiredX - u.pos.x, desiredY - u.pos.y, desiredZ - u.pos.z);
      const distToSlot = _v1.length();
      if (distToSlot > 0.1) _v1.divideScalar(distToSlot);

      // Repel slightly from other nearby units so troopers form cool spaced zero-G swarms
      for (let j = 0; j < this.aiUnits.length; j++) {
        if (i === j) continue;
        const other = this.aiUnits[j];
        if (!other.alive) continue;
        const dx = u.pos.x - other.pos.x;
        const dy = u.pos.y - other.pos.y;
        const dz = u.pos.z - other.pos.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < 64 && dSq > 0.01) {
          const inv = 1 / Math.sqrt(dSq);
          _v1.x += dx * inv * 0.65;
          _v1.y += dy * inv * 0.65;
          _v1.z += dz * inv * 0.65;
        }
      }

      const mod = FORM_MODIFIERS[u.form];
      if (u.jamTimer > 0) {
        u.jamTimer = Math.max(0, u.jamTimer - dt);
      }
      const jamSpeedMult = u.jamTimer > 0 ? 0.35 : 1.0;
      const maxSpeed = (u.kind === 'ace' ? spec.baseSpeed * 0.96 : 24.5) * mod.speedMult * jamSpeedMult;
      const desiredSpeed = distToSlot < 10 ? maxSpeed * 0.45 : maxSpeed;
      u.vel.x = THREE.MathUtils.damp(u.vel.x, _v1.x * desiredSpeed, 2.8, dt);
      u.vel.y = THREE.MathUtils.damp(u.vel.y, _v1.y * desiredSpeed, 2.8, dt);
      u.vel.z = THREE.MathUtils.damp(u.vel.z, _v1.z * desiredSpeed, 2.8, dt);

      u.pos.addScaledVector(u.vel, dt);
      this.resolveSphereColliders(u.pos, u.vel, u.hitRadius);

      // Face enemy if engaged, else face velocity direction
      const lookTarget = enemyPos ?? goalPt.position;
      const dx = lookTarget.x - u.pos.x;
      const dy = lookTarget.y - u.pos.y;
      const dz = lookTarget.z - u.pos.z;
      const targetYaw = Math.atan2(-dx, -dz);
      const horiz = Math.max(0.001, Math.hypot(dx, dz));
      const targetPitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.9, 0.9);

      // Shortest angle lerp for yaw
      let diffYaw = targetYaw - u.yaw;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      u.yaw += diffYaw * Math.min(1, dt * 6);
      u.pitch = THREE.MathUtils.damp(u.pitch, targetPitch, 6, dt);

      u.root.position.copy(u.pos);
      _e1.set(u.pitch * 0.55, u.yaw, 0, 'YXZ');
      u.root.quaternion.setFromEuler(_e1);

      u.recoil = THREE.MathUtils.damp(u.recoil, 0, 12, dt);
      if (u.rigAce) {
        u.rigAce.setDetail(u.pos.distanceToSquared(this.camera.position) < 72 * 72, u.morphT);
        u.rigAce.applyMorph(
          u.morphT,
          this.elapsed + i,
          Math.min(1, u.vel.length() / Math.max(1, maxSpeed)),
          u.form === 'ship' ? 0.5 : 0,
          0,
          u.recoil,
          u.vel.y > 4,
          u.vel.y < -4,
          u.shield / Math.max(1, u.maxShield),
          u.jamTimer > 0 ? 0xa855f7 : null,
        );
      } else if (u.rigTrooper) {
        const fl = 0.75 + Math.sin(this.elapsed * 28 + i) * 0.25;
        u.rigTrooper.plumeL.scale.set(1, fl, 1);
        u.rigTrooper.plumeR.scale.set(1, fl, 1);
      }

      // AI Combat Firing (disabled while EMP-jammed)
      u.fireCooldown -= dt;
      if (
        enemyPos &&
        enemyDist < 170 &&
        u.fireCooldown <= 0 &&
        u.jamTimer <= 0 &&
        this.phase === 'playing'
      ) {
        const isAce = u.kind === 'ace';
        u.fireCooldown = isAce
          ? (u.form === 'ship' ? 0.36 : 0.62) + Math.random() * 0.25
          : 0.72 + Math.random() * 0.55;

        _v2.copy(u.pos);
        _v2.y += 0.2;
        _v3.copy(enemyPos).sub(_v2).normalize();
        const aiSpread = isAce ? 0.048 : 0.075;
        _v3.x += (Math.random() - 0.5) * aiSpread * 2;
        _v3.y += (Math.random() - 0.5) * aiSpread * 2;
        _v3.z += (Math.random() - 0.5) * aiSpread * 2;
        _v3.normalize();

        const dmg = isAce ? spec.baseDamage * 0.58 : 9.5;
        this.spawnProjectile(
          _v2,
          _v3,
          isAce ? 210 : 175,
          dmg,
          u.team,
          false,
          u.callsign,
          'bolt',
        );
        u.recoil = 0.85;
      }
    }
  }

  private damagePlayer(rawDmg: number, attackerName: string, hitOrigin?: THREE.Vector3): void {
    if (this.respawnTimer > 0 || this.phase !== 'playing') return;
    // Safe shield inside friendly carrier hangar
    if (this.playerPos.distanceTo(this.getFriendlyBasePos()) <= this.arena.baseSafeRadius * 0.78) {
      return;
    }
    const spec = getUnitSpec(this.chassisId);
    const mod = FORM_MODIFIERS[this.form];
    // Fortress skill boosts total damage mitigation to 85%!
    const fortressActive = this.skillActiveTimer > 0 && this.skillActiveKind === 'fortress';
    const totalMitigation = fortressActive
      ? 0.85
      : Math.min(0.68, spec.defenseRating + mod.defenseBonus);
    let dmg = rawDmg * (1 - totalMitigation);

    const hadShield = this.shield > 0;
    this.shieldRegenDelay = 3.2;
    this.damageFlash = fortressActive ? 0.32 : 0.92;
    this.audio.playPlayerHit(hadShield);

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      this.hp = Math.max(0, this.hp - dmg);
    }

    // Compute directional red flash & hit warning cue relative to camera heading
    const layerTag = this.shield <= 0 ? '装甲受损' : '护盾受损';
    const strength = fortressActive ? 0.55 : 1.0;
    if (hitOrigin) {
      _v1.copy(hitOrigin).sub(this.playerPos);
      this.camera.getWorldDirection(_v2);
      _v3.crossVectors(_v2, _vUp);
      if (_v3.lengthSq() < 0.0001) {
        _v3.set(1, 0, 0);
      } else {
        _v3.normalize();
      }
      const fwdDot = _v1.dot(_v2);
      const rightDot = _v1.dot(_v3);
      const planarLen = Math.hypot(fwdDot, rightDot);
      if (planarLen > 0.001) {
        const nf = fwdDot / planarLen;
        const nr = rightDot / planarLen;
        this.damageAngleRad = Math.atan2(nr, nf);
        this.damageAngleTimer = 1.35;
        if (nf > 0.12) {
          this.damageDir.front = Math.min(1, Math.max(this.damageDir.front, Math.min(1, nf * 1.18) * strength));
        }
        if (nf < -0.12) {
          this.damageDir.back = Math.min(1, Math.max(this.damageDir.back, Math.min(1, -nf * 1.18) * strength));
        }
        if (nr > 0.12) {
          this.damageDir.right = Math.min(1, Math.max(this.damageDir.right, Math.min(1, nr * 1.18) * strength));
        }
        if (nr < -0.12) {
          this.damageDir.left = Math.min(1, Math.max(this.damageDir.left, Math.min(1, -nr * 1.18) * strength));
        }
        const dirLabel =
          Math.abs(nf) >= Math.abs(nr)
            ? nf >= 0
              ? '前方受击'
              : '后方受击'
            : nr >= 0
              ? '右侧受击'
              : '左侧受击';
        this.damageHint = `${dirLabel} · ${layerTag}`;
        this.damageHintTimer = 1.4;
      }
    } else {
      this.damageDir.front = Math.max(this.damageDir.front, 0.7 * strength);
      this.damageDir.back = Math.max(this.damageDir.back, 0.7 * strength);
      this.damageDir.left = Math.max(this.damageDir.left, 0.7 * strength);
      this.damageDir.right = Math.max(this.damageDir.right, 0.7 * strength);
      this.damageHint = `机身受击 · ${layerTag}`;
      this.damageHintTimer = 1.4;
    }

    if (this.hp <= 0) {
      this.arsenal.resetPilot();
      this.deaths += 1;
      this.respawnTimer = 4.5;
      this.skillActiveTimer = 0;
      this.skillActiveKind = null;
      this.orbitalBeamGroup.visible = false;
      this.playerRig.root.visible = false;
      this.spawnBurst(this.playerPos, this.playerTeam === 'blue' ? 0x38bdf8 : 0xf43f5e, 8.5, 0.7);
      this.audio.playExplosion(1);
      this.pushFeed(
        `${this.playerName} 被 ${attackerName} 击毁，4.5 秒后于${this.getFriendlyBaseName()}重生`,
        'red',
      );
    }
  }

  private damageAiUnit(
    unit: AiUnitEntity,
    rawDmg: number,
    fromPlayer: boolean,
    attackerName: string,
    grantSkillCharge = true,
    isEmpShot = false,
  ): void {
    if (!unit.alive) return;
    const spec = getUnitSpec(unit.chassisId);
    const mod = FORM_MODIFIERS[unit.form];
    const mitigation =
      unit.kind === 'ace' ? Math.min(0.55, spec.defenseRating + mod.defenseBonus * 0.75) : 0.05;
    let dmg = rawDmg * (1 - mitigation);

    unit.shieldDelay = 3.4;
    if (unit.shield > 0) {
      const shieldMult = isEmpShot ? 1.35 : 1.0;
      const absorbed = Math.min(unit.shield, dmg * shieldMult);
      unit.shield -= absorbed;
      dmg = Math.max(0, dmg - absorbed / shieldMult);
    }
    if (dmg > 0) {
      unit.hp -= dmg;
    }

    if (fromPlayer) {
      this.hitFlash = 0.85;
    }

    if (unit.hp <= 0) {
      unit.alive = false;
      unit.root.visible = false;
      unit.respawnTimer = unit.kind === 'ace' ? 11.5 : 5.5;
      this.spawnBurst(
        unit.pos,
        unit.team === 'red' ? 0xff5a36 : 0x38bdf8,
        unit.kind === 'ace' ? 7.5 : 4.2,
        0.55,
      );
      const dist = this.playerPos.distanceTo(unit.pos);
      if (dist < 160) {
        this.audio.playExplosion(1 - dist / 170);
      }

      if (fromPlayer && unit.team !== this.playerTeam) {
        const isAce = unit.kind === 'ace';
        const reward = isAce ? 180 : 50;
        this.addScoreAndCredits(reward);
        if (isAce) {
          this.aceKills += 1;
          this.killBanner = `击毁敌方王牌「${unit.callsign}」 +${reward} 积分`;
        } else {
          this.trooperKills += 1;
          this.killBanner = `击杀敌方太空兵 +${reward} 积分`;
        }
        this.killBannerTimer = 2.4;
        this.audio.playHitMarker(true, isAce);
        this.pushFeed(
          `${this.playerName} 击毁了 ${unit.callsign} (+${reward} 积分)`,
          isAce ? 'gold' : this.playerTeam,
        );
        if (grantSkillCharge) {
          this.gainSkillCharge(isAce ? 2 : 1);
        }
      } else if (unit.kind === 'ace') {
        this.pushFeed(`${attackerName} 击毁了 ${unit.callsign}`, unit.team === 'red' ? 'blue' : 'red');
      }
    } else if (fromPlayer) {
      this.audio.playHitMarker(false, false);
    }
  }

  private damageStructure(s: DestructibleStructureNode, rawDmg: number, fromPlayer: boolean): void {
    if (!s.alive) return;
    s.hp -= rawDmg;
    s.hitFlash = 1;
    if (fromPlayer) {
      this.hitFlash = 0.78;
    }
    if (s.hp <= 0) {
      s.alive = false;
      s.hp = 0;
      s.group.visible = false;
      if (s.kind === 'supply_buoy' && s.respawnDuration > 0) {
        s.respawnTimer = s.respawnDuration;
      }
      this.structuresDestroyed += 1;
      this.spawnBurst(s.position, 0xff8b3d, 9.5, 0.72);
      this.spawnBurst(s.position, s.baseEmissiveHex, 6.2, 0.5);
      this.spawnDebris(s.position, s.baseEmissiveHex, 10);
      const dist = this.playerPos.distanceTo(s.position);
      if (dist < 220) {
        this.audio.playExplosion(Math.max(0.25, 1 - dist / 230));
      }

      if (fromPlayer) {
        this.audio.playHitMarker(true, true);
        this.addScoreAndCredits(75);
        this.gainSkillCharge(1);
        if (s.kind === 'supply_buoy') {
          this.hp = Math.min(this.maxHp, this.hp + 40);
          this.shield = Math.min(this.maxShield, this.shield + 75);
          this.energy = Math.min(this.maxEnergy, this.energy + 60);
          this.killBanner = `摧毁中立补给仓 +75 积分 · 装甲护盾能量补给`;
          this.pushFeed(
            `${this.playerName} 摧毁「${s.name}」获得补给 (+75 积分，${s.respawnDuration}秒后重新刷新)`,
            'gold',
          );
        } else {
          this.shield = Math.min(this.maxShield, this.shield + 25);
          this.killBanner = `摧毁浮空设施「${s.name}」 +75 积分`;
          this.pushFeed(`${this.playerName} 摧毁了浮空设施「${s.name}」(+75 积分)`, 'gold');
        }
        this.killBannerTimer = 2.4;
      }
    } else if (fromPlayer) {
      this.audio.playHitMarker(false, false);
    }
  }

  private updateStructuresCombat(dt: number): void {
    if (this.phase !== 'playing') return;
    for (let i = 0; i < this.arena.destructibles.length; i++) {
      const s = this.arena.destructibles[i];

      // Neutral supply pod automatic timed respawn after destruction
      if (!s.alive) {
        if (s.kind === 'supply_buoy' && s.respawnTimer > 0) {
          s.respawnTimer -= dt;
          if (s.respawnTimer <= 0) {
            s.respawnTimer = 0;
            s.alive = true;
            s.hp = s.maxHp;
            s.hitFlash = 1;
            s.group.visible = true;
            s.group.rotation.set(0, 0, 0);
            s.position.y = s.baseY;
            s.group.position.copy(s.position);
            this.spawnBurst(s.position, 0x34d399, 8.2, 0.65);
            this.pushFeed(`中立能源补给仓已重新空投刷新！`, 'cyan');
          }
        }
        continue;
      }

      if (s.kind !== 'sentry_turret') continue;
      s.fireCooldown -= dt;
      if (s.fireCooldown > 0) continue;

      const turretTeam: TeamId = s.team === 'blue' ? 'blue' : 'red';
      const targetTeam: TeamId = turretTeam === 'blue' ? 'red' : 'blue';

      let targetPos: THREE.Vector3 | null = null;
      let bestDist = 145;
      if (this.respawnTimer <= 0 && this.playerTeam === targetTeam) {
        const dp = s.position.distanceTo(this.playerPos);
        if (
          dp < bestDist &&
          this.playerPos.distanceTo(this.getFriendlyBasePos()) > this.arena.baseSafeRadius
        ) {
          bestDist = dp;
          targetPos = this.playerPos;
        }
      }
      if (!targetPos) {
        for (let j = 0; j < this.aiUnits.length; j++) {
          const u = this.aiUnits[j];
          if (!u.alive || u.team !== targetTeam) continue;
          const d = s.position.distanceTo(u.pos);
          if (d < bestDist) {
            bestDist = d;
            targetPos = u.pos;
          }
        }
      }

      if (targetPos) {
        s.spinPart.rotation.order = 'YXZ';
        s.spinPart.lookAt(targetPos);
        s.fireCooldown = 1.15 + Math.random() * 0.45;
        _v2.copy(s.position);
        _v3.copy(targetPos).sub(_v2).normalize();
        _v3.x += (Math.random() - 0.5) * 0.08;
        _v3.y += (Math.random() - 0.5) * 0.08;
        _v3.z += (Math.random() - 0.5) * 0.08;
        _v3.normalize();
        this.spawnProjectile(_v2, _v3, 175, 11, turretTeam, false, s.name, 'bolt');
      } else {
        s.fireCooldown = 0.5;
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      p.travel += p.vel.length() * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      // Check solid arena collider obstacles
      let hitSomething = false;
      for (let cIdx = 0; cIdx < this.arena.colliders.length; cIdx++) {
        const c = this.arena.colliders[cIdx];
        const dx = p.pos.x - c.x;
        const dy = p.pos.y - c.y;
        const dz = p.pos.z - c.z;
        if (dx * dx + dy * dy + dz * dz < c.radius * c.radius) {
          hitSomething = true;
          this.arsenal.stamp(p);
          this.spawnBurst(p.pos, p.team === 'blue' ? 0x7dd3fc : 0xfda4af, 1.8, 0.22);
          break;
        }
      }
      if (hitSomething) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Check hit on destructible floating structures (friendly turrets ignore friendly fire)
      let hitStruct = false;
      for (let sIdx = 0; sIdx < this.arena.destructibles.length; sIdx++) {
        const s = this.arena.destructibles[sIdx];
        if (!s.alive) continue;
        if (s.team !== 'neutral' && s.team === p.team) continue;
        const r = s.radius + p.hitRadius;
        if (p.pos.distanceToSquared(s.position) < r * r) {
          this.arsenal.stamp(p);
          this.damageStructure(s, p.damage, p.ownerIsPlayer);
          this.spawnBurst(p.pos, p.tint, 2.5, 0.24);
          if (p.pierce) {
            _v1.copy(p.vel).normalize();
            p.pos.addScaledVector(_v1, r * 1.9);
            p.mesh.position.copy(p.pos);
          } else {
            hitStruct = true;
          }
          break;
        }
      }
      if (hitStruct) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Check hit on player (hostile projectiles)
      if (p.team !== this.playerTeam && this.respawnTimer <= 0) {
        const distSq = p.pos.distanceToSquared(this.playerPos);
        if (distSq < 9.5) {
          this.arsenal.stamp(p, this.shield > 0);
          _vCamTarget.copy(p.pos).addScaledVector(p.vel, -0.25);
          this.damagePlayer(p.damage, p.ownerName, _vCamTarget);
          this.spawnBurst(p.pos, p.team === 'red' ? 0xff5a36 : 0x38bdf8, 2.2, 0.24);
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
      }

      // Check hit on enemy AI units
      let hitUnit = false;
      for (let uIdx = 0; uIdx < this.aiUnits.length; uIdx++) {
        const u = this.aiUnits[uIdx];
        if (!u.alive || u.team === p.team) continue;
        const r = u.hitRadius + p.hitRadius;
        if (p.pos.distanceToSquared(u.pos) < r * r) {
          this.arsenal.stamp(p, u.shield > 0);
          const prevAlive = u.alive;
          this.damageAiUnit(u, p.damage, p.ownerIsPlayer, p.ownerName, true, p.kind === 'emp');
          if (p.ownerIsPlayer && prevAlive && !u.alive) {
            this.net.sendKill('bot', u.kind === 'ace' ? 120 : 40, p.damage);
          }
          this.spawnBurst(p.pos, p.tint, p.kind === 'blade' ? 3.0 : 2.1, 0.24);
          if (p.pierce) {
            // Crescent blade wave slices through target and continues forward!
            _v1.copy(p.vel).normalize();
            p.pos.addScaledVector(_v1, u.hitRadius * 2.1);
            p.mesh.position.copy(p.pos);
          } else {
            p.active = false;
            p.mesh.visible = false;
            hitUnit = true;
          }
          break;
        }
      }
      if (hitUnit || !p.ownerIsPlayer) continue;

      // Authoritative player hits on Enemy Shuttles, Enemy Remote Pilots, Enemy Stations, & Active Rich Meteor
      const shuttleTargets = this.convoy.getShuttleHitTargets();
      let hitAuth = false;
      for (const sh of shuttleTargets) {
        if (sh.team === p.team) continue;
        const r = sh.radius + p.hitRadius;
        if (p.pos.distanceToSquared(sh.pos) < r * r) {
          this.net.sendDamage('shuttle', sh.id, p.damage);
          this.hitFlash = 1;
          this.audio.playHitMarker(false, true);
          this.spawnBurst(p.pos, 0xfbbf24, 3.2, 0.28);
          p.active = false;
          p.mesh.visible = false;
          hitAuth = true;
          break;
        }
      }
      if (hitAuth) continue;

      const remoteTargets = this.convoy.getRemoteHitTargets();
      for (const rp of remoteTargets) {
        if (rp.team === p.team) continue;
        const r = rp.radius + p.hitRadius;
        if (p.pos.distanceToSquared(rp.pos) < r * r) {
          this.net.sendDamage('player', rp.id, p.damage);
          this.hitFlash = 1;
          this.audio.playHitMarker(false, true);
          this.spawnBurst(p.pos, p.tint, 2.8, 0.24);
          p.active = false;
          p.mesh.visible = false;
          hitAuth = true;
          break;
        }
      }
      if (hitAuth) continue;

      // Sabotage enemy Resource Station industrial core
      for (const pt of this.points) {
        if (pt.owner === 'neutral' || pt.owner === p.team) continue;
        const r = 10.5 + p.hitRadius;
        if (p.pos.distanceToSquared(pt.position) < r * r) {
          this.net.sendDamage('station', pt.id, p.damage);
          this.hitFlash = 1;
          this.audio.playHitMarker(false, false);
          this.spawnBurst(p.pos, 0xf97316, 2.9, 0.25);
          p.active = false;
          p.mesh.visible = false;
          hitAuth = true;
          break;
        }
      }
      if (hitAuth) continue;

      // Rich Crystal Meteor event target
      const activeEv = this.simSnap?.activeEvent;
      if (activeEv && activeEv.kind === 'meteor_fall' && activeEv.phase === 'active' && (activeEv.hp ?? 0) > 0) {
        const dx = p.pos.x - activeEv.position.x;
        const dy = p.pos.y - activeEv.position.y;
        const dz = p.pos.z - activeEv.position.z;
        const r = 18 + p.hitRadius;
        if (dx * dx + dy * dy + dz * dz < r * r) {
          this.net.sendDamage('event_node', activeEv.id, p.damage);
          this.hitFlash = 1;
          this.audio.playHitMarker(false, true);
          this.spawnBurst(p.pos, 0xfbbf24, 3.6, 0.28);
          p.active = false;
          p.mesh.visible = false;
        }
      }
    }
  }

  private updateBeamStreaks(dt: number): void {
    for (let i = this.beamStreaks.length - 1; i >= 0; i--) {
      const b = this.beamStreaks[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.mesh);
        b.mat.dispose();
        this.beamStreaks.splice(i, 1);
        continue;
      }
      const p = b.age / b.maxAge;
      b.mat.opacity = (1 - p) * 0.92;
    }
  }

  private updateDebris(dt: number): void {
    for (let i = this.debrisChunks.length - 1; i >= 0; i--) {
      const d = this.debrisChunks[i];
      d.age += dt;
      if (d.age >= d.maxAge) {
        this.scene.remove(d.mesh);
        d.mat.dispose();
        this.debrisChunks.splice(i, 1);
        continue;
      }
      d.mesh.position.addScaledVector(d.vel, dt);
      d.vel.multiplyScalar(Math.exp(-0.55 * dt));
      d.mesh.rotation.x += d.rotVel.x * dt;
      d.mesh.rotation.y += d.rotVel.y * dt;
      d.mesh.rotation.z += d.rotVel.z * dt;
      const fade = 1 - d.age / d.maxAge;
      d.mat.opacity = Math.min(1, fade * 1.4);
      d.mat.emissiveIntensity = fade * 1.2;
    }
  }

  private updateBursts(dt: number): void {
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      if (b.age >= b.maxAge) {
        this.scene.remove(b.mesh);
        b.mat.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const p = b.age / b.maxAge;
      const scale = 0.35 + (b.maxScale - 0.35) * (1 - (1 - p) * (1 - p));
      b.mesh.scale.setScalar(scale * 4.4);
      b.mat.opacity = (1 - p) * 0.88;
    }
  }

  private updateControlPoints(dt: number): void {
    if (this.phase !== 'playing') return;

    const botPresence: Record<'A' | 'B' | 'C', { blue: number; red: number }> = {
      A: { blue: 0, red: 0 },
      B: { blue: 0, red: 0 },
      C: { blue: 0, red: 0 },
    };

    for (const pt of this.points) {
      let blueCount = 0;
      let redCount = 0;
      if (this.respawnTimer <= 0 && this.playerPos.distanceTo(pt.position) <= pt.captureRadius) {
        if (this.playerTeam === 'blue') blueCount += 1;
        else redCount += 1;
      }
      for (const u of this.aiUnits) {
        if (!u.alive) continue;
        if (u.pos.distanceTo(pt.position) <= pt.captureRadius) {
          if (u.team === 'blue') {
            blueCount += 1;
            botPresence[pt.id].blue += u.kind === 'ace' ? 2 : 1;
          } else {
            redCount += 1;
            botPresence[pt.id].red += u.kind === 'ace' ? 2 : 1;
          }
        }
      }
      pt.blueCount = blueCount;
      pt.redCount = redCount;
    }

    // Periodically send AI bot station counts so server simulation stays synchronized with orbital forces
    this.botPresenceAccum += dt;
    if (this.botPresenceAccum >= 0.45) {
      this.botPresenceAccum = 0;
      this.net.sendBotPresence(botPresence);
    }
  }

  private buildProjectedMarkers(): ProjectedMarker[] {
    const markers: ProjectedMarker[] = [];
    this.camera.updateMatrixWorld();

    const projectWorld = (pos: THREE.Vector3): { x: number; y: number; visible: boolean } => {
      _vProj.copy(pos).project(this.camera);
      const visible = _vProj.z >= -1 && _vProj.z <= 1;
      const x = (_vProj.x + 1) * 0.5;
      const y = (1 - _vProj.y) * 0.5;
      return { x, y, visible };
    };

    // 3 Resource Points
    for (const pt of this.points) {
      _v1.copy(pt.position);
      _v1.y += 26;
      const p = projectWorld(_v1);
      if (!p.visible) continue;
      markers.push({
        id: `pt-${pt.id}`,
        label: pt.id,
        subLabel: `${Math.round(this.playerPos.distanceTo(pt.position))}m`,
        x: THREE.MathUtils.clamp(p.x, 0.04, 0.96),
        y: THREE.MathUtils.clamp(p.y, 0.09, 0.9),
        distance: Math.round(this.playerPos.distanceTo(pt.position)),
        kind: 'point',
        owner: pt.owner,
        contested: pt.contested,
        lockTimer: Math.ceil(pt.lockTimer),
      });
    }

    // Friendly Spawn Hangar Base Marker
    const friendlyBase = this.getFriendlyBasePos();
    _v1.copy(friendlyBase);
    _v1.y += 18;
    const bp = projectWorld(_v1);
    if (bp.visible && this.playerPos.distanceTo(friendlyBase) > this.arena.baseSafeRadius) {
      markers.push({
        id: 'friendly-base',
        label: this.playerTeam === 'blue' ? '蓝方机库' : '红方机库',
        subLabel: `${Math.round(this.playerPos.distanceTo(friendlyBase))}m`,
        x: THREE.MathUtils.clamp(bp.x, 0.04, 0.96),
        y: THREE.MathUtils.clamp(bp.y, 0.09, 0.9),
        distance: Math.round(this.playerPos.distanceTo(friendlyBase)),
        kind: 'base',
        owner: this.playerTeam,
      });
    }

    // Nearby Enemy Ace Pilots & Close Troopers (target lock diamonds)
    const enemyTeam = this.getEnemyTeam();
    for (const u of this.aiUnits) {
      if (!u.alive || u.team !== enemyTeam) continue;
      const dist = this.playerPos.distanceTo(u.pos);
      if (u.kind === 'trooper' && dist > 200) continue;
      if (u.kind === 'ace' && dist > 460) continue;
      // Don't draw target brackets through solid cover.
      _v3.copy(u.pos).sub(this.camera.position);
      const range = _v3.length();
      _v3.normalize();
      const occluded = this.arena.colliders.some((c) => {
        _v2.set(c.x, c.y, c.z).sub(this.camera.position);
        const along = _v2.dot(_v3);
        return along > 0 && along < range && _v2.lengthSq() - along * along < c.radius * c.radius;
      });
      if (occluded) continue;
      _v1.copy(u.pos);
      _v1.y += u.kind === 'ace' ? 3.2 : 1.9;
      const ep = projectWorld(_v1);
      if (!ep.visible || ep.x < 0.05 || ep.x > 0.95 || ep.y < 0.08 || ep.y > 0.92) continue;
      markers.push({
        id: u.id,
        label: u.kind === 'ace' ? u.callsign : '',
        x: ep.x,
        y: ep.y,
        distance: Math.round(dist),
        kind: u.kind === 'ace' ? 'enemy_ace' : 'enemy_trooper',
        hpRatio: Math.max(0, (u.hp + u.shield) / Math.max(1, u.maxHp + u.maxShield)),
        jammed: u.jamTimer > 0,
      });
    }

    // Nearby or damaged Destructible Floating Structures (skip friendly turrets)
    for (const s of this.arena.destructibles) {
      if (!s.alive) continue;
      if (s.team !== 'neutral' && s.team === this.playerTeam) continue;
      const dist = this.playerPos.distanceTo(s.position);
      if (dist > 260 && s.hp >= s.maxHp) continue;
      _v1.copy(s.position);
      const aim = projectWorld(_v1);
      const focused = aim.visible && Math.abs(aim.x - 0.5) < 0.058 && Math.abs(aim.y - 0.5) < 0.085;
      if (dist > 115 && !focused && s.hp >= s.maxHp) continue;
      _v1.y += s.radius + 1.8;
      const sp = projectWorld(_v1);
      if (!sp.visible || sp.x < 0.05 || sp.x > 0.95 || sp.y < 0.08 || sp.y > 0.92) continue;
      markers.push({
        id: s.id,
        label: s.name,
        x: sp.x,
        y: sp.y,
        distance: Math.round(dist),
        kind: 'structure',
        signal: '#' + s.baseEmissiveHex.toString(16).padStart(6, '0'),
        hpRatio: Math.max(0, s.hp / Math.max(1, s.maxHp)),
      });
    }

    // Authoritative Shuttles, Salvage Crates, Dynamic Space Events, Tactical Pings & Remote Pilots
    if (this.simSnap) {
      for (const sh of this.simSnap.shuttles) {
        _v1.set(sh.position.x, sh.position.y + 8, sh.position.z);
        const sp = projectWorld(_v1);
        if (!sp.visible) continue;
        const dist = Math.round(this.playerPos.distanceTo(_v1));
        markers.push({
          id: sh.id,
          label: `${sh.team === 'blue' ? '蓝方' : '红方'}运输艇 (${sh.cargoEnergy})`,
          subLabel:
            sh.status === 'loading'
              ? '装载中'
              : sh.status === 'docking'
                ? '入港中'
                : sh.underAttack
                  ? '遇袭!'
                  : `${dist}m`,
          x: THREE.MathUtils.clamp(sp.x, 0.05, 0.95),
          y: THREE.MathUtils.clamp(sp.y, 0.09, 0.9),
          distance: dist,
          kind: 'shuttle',
          owner: sh.team,
          hpRatio: Math.max(0, (sh.hp + sh.shield) / Math.max(1, sh.maxHp + sh.maxShield)),
        });
      }

      for (const cr of this.simSnap.crates) {
        _v1.set(cr.position.x, cr.position.y + 6, cr.position.z);
        const cp = projectWorld(_v1);
        if (!cp.visible) continue;
        const dist = Math.round(this.playerPos.distanceTo(_v1));
        markers.push({
          id: cr.id,
          label: `能源货箱 +${cr.energyValue}`,
          subLabel:
            cr.claimProgress > 0
              ? `回收 ${Math.round(cr.claimProgress * 100)}%`
              : `${dist}m · ${cr.ttl}s`,
          x: THREE.MathUtils.clamp(cp.x, 0.05, 0.95),
          y: THREE.MathUtils.clamp(cp.y, 0.09, 0.9),
          distance: dist,
          kind: 'crate',
          owner: cr.claimingTeam ?? 'neutral',
          hpRatio: cr.claimProgress,
          ttl: cr.ttl,
        });
      }

      if (this.simSnap.activeEvent) {
        const ev = this.simSnap.activeEvent;
        _v1.set(ev.position.x, ev.position.y + 22, ev.position.z);
        const ep = projectWorld(_v1);
        if (ep.visible) {
          const dist = Math.round(this.playerPos.distanceTo(_v1));
          markers.push({
            id: ev.id,
            label: `${ev.phase === 'telegraph' ? '预警 · ' : ''}${ev.title}`,
            subLabel: `${dist}m · ${ev.timeRemaining}s`,
            x: THREE.MathUtils.clamp(ep.x, 0.06, 0.94),
            y: THREE.MathUtils.clamp(ep.y, 0.1, 0.88),
            distance: dist,
            kind: 'event',
            hpRatio: ev.maxHp ? (ev.hp ?? 0) / ev.maxHp : undefined,
          });
        }
      }

      for (const ping of this.simSnap.pings) {
        if (ping.team !== this.playerTeam) continue;
        _v1.set(ping.position.x, ping.position.y + 4, ping.position.z);
        const pp = projectWorld(_v1);
        if (!pp.visible) continue;
        const dist = Math.round(this.playerPos.distanceTo(_v1));
        markers.push({
          id: ping.id,
          label: `${ping.label} · ${ping.senderName}`,
          subLabel: `${dist}m · ${Math.ceil(ping.ttl)}s`,
          x: THREE.MathUtils.clamp(pp.x, 0.05, 0.95),
          y: THREE.MathUtils.clamp(pp.y, 0.09, 0.9),
          distance: dist,
          kind: 'ping',
          owner: ping.team,
          ttl: Math.ceil(ping.ttl),
        });
      }

      for (const rp of this.simSnap.players) {
        if (rp.id === this.net.playerId || !rp.connected || !rp.alive) continue;
        _v1.set(rp.position.x, rp.position.y + 4.5, rp.position.z);
        const pp = projectWorld(_v1);
        if (!pp.visible || pp.x < 0.04 || pp.x > 0.96 || pp.y < 0.08 || pp.y > 0.92) continue;
        const dist = Math.round(this.playerPos.distanceTo(_v1));
        markers.push({
          id: rp.id,
          label: rp.name,
          subLabel: `${dist}m`,
          x: pp.x,
          y: pp.y,
          distance: dist,
          kind: 'remote_player',
          owner: rp.team,
          hpRatio: Math.max(0, (rp.hp + rp.shield) / Math.max(1, rp.maxHp + rp.maxShield)),
        });
      }
    }

    return markers;
  }

  private buildRadarBlips(): RadarBlip[] {
    const blips: RadarBlip[] = [];
    const radarRange = 580;
    const cosY = Math.cos(this.playerYaw);
    const sinY = Math.sin(this.playerYaw);

    const toLocal = (wx: number, wy: number, wz: number) => {
      const dx = wx - this.playerPos.x;
      const dz = wz - this.playerPos.z;
      const rx = (dx * cosY - dz * sinY) / radarRange;
      const rz = (dx * sinY + dz * cosY) / radarRange;
      const len = Math.hypot(rx, rz);
      const clamp = len > 0.94 ? 0.94 / len : 1;
      return { x: rx * clamp, z: rz * clamp, dy: wy - this.playerPos.y };
    };

    for (const pt of this.points) {
      const rel = toLocal(pt.position.x, pt.position.y, pt.position.z);
      blips.push({ ...rel, kind: 'point', label: pt.id, owner: pt.owner });
    }
    const bb = toLocal(this.arena.blueBasePos.x, this.arena.blueBasePos.y, this.arena.blueBasePos.z);
    blips.push({ ...bb, kind: 'base_blue', label: '蓝' });
    const rb = toLocal(this.arena.redBasePos.x, this.arena.redBasePos.y, this.arena.redBasePos.z);
    blips.push({ ...rb, kind: 'base_red', label: '红' });

    for (const s of this.arena.destructibles) {
      if (!s.alive) continue;
      const rel = toLocal(s.position.x, s.position.y, s.position.z);
      blips.push({ ...rel, kind: 'structure' });
    }

    for (const u of this.aiUnits) {
      if (!u.alive) continue;
      if (this.inEmpStorm && u.team !== this.playerTeam) continue;
      const rel = toLocal(u.pos.x, u.pos.y, u.pos.z);
      blips.push({
        ...rel,
        kind:
          u.team === this.playerTeam
            ? u.kind === 'ace'
              ? 'ally_ace'
              : 'ally_trooper'
            : u.kind === 'ace'
              ? 'enemy_ace'
              : 'enemy_trooper',
      });
    }

    if (this.simSnap) {
      for (const sh of this.simSnap.shuttles) {
        const rel = toLocal(sh.position.x, sh.position.y, sh.position.z);
        blips.push({
          ...rel,
          kind: sh.team === 'blue' ? 'shuttle_blue' : 'shuttle_red',
          owner: sh.team,
        });
      }
      for (const cr of this.simSnap.crates) {
        const rel = toLocal(cr.position.x, cr.position.y, cr.position.z);
        blips.push({ ...rel, kind: 'crate' });
      }
      if (this.simSnap.activeEvent) {
        const ep = this.simSnap.activeEvent.position;
        const rel = toLocal(ep.x, ep.y, ep.z);
        blips.push({ ...rel, kind: 'event', label: '!' });
      }
      for (const ping of this.simSnap.pings) {
        if (ping.team !== this.playerTeam) continue;
        const rel = toLocal(ping.position.x, ping.position.y, ping.position.z);
        blips.push({ ...rel, kind: 'ping', owner: ping.team });
      }
    }
    return blips;
  }

  private emitHud(): void {
    const snap = this.simSnap;
    const pointStates: ControlPointHudState[] = this.points.map((pt) => {
      const srv = snap?.stations.find((s) => s.id === pt.id);
      return {
        id: pt.id,
        name: srv?.name ?? pt.name,
        moduleLabel: srv?.moduleLabel ?? '浮空工业设施',
        owner: pt.owner,
        state: srv?.state ?? 'neutral',
        progress: Math.round(pt.progress),
        contested: pt.contested,
        lockTimer: Math.ceil(pt.lockTimer),
        hp: srv?.hp ?? 1100,
        maxHp: srv?.maxHp ?? 1100,
        stock: srv?.stock ?? 0,
        stockCap: srv?.stockCap ?? 240,
        mineProgress: srv?.mineProgress ?? 0,
        loadProgress: srv?.loadProgress ?? 0,
        activeShuttleId: srv?.activeShuttleId ?? null,
        blueCount: pt.blueCount,
        redCount: pt.redCount,
      };
    });

    const distToBase = this.playerPos.distanceTo(this.getFriendlyBasePos());
    const speed = this.playerVel.length();
    const wantBoost =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost) &&
      this.energy > 4 &&
      !this.chassisOverheated &&
      !this.shopOpen;

    let propulsionState: StarlightHudSnapshot['propulsionState'] = 'drift';
    if (wantBoost) propulsionState = 'afterburner';
    else if (this.propulsionSpool > 0.72) propulsionState = 'cruise';
    else if (this.propulsionSpool > 0.14) propulsionState = 'spooling';

    let blueAliveTroopers = 0;
    let redAliveTroopers = 0;
    let blueAliveAces = 0;
    let redAliveAces = 0;
    for (const u of this.aiUnits) {
      if (!u.alive) continue;
      if (u.team === 'blue') {
        if (u.kind === 'ace') blueAliveAces++;
        else blueAliveTroopers++;
      } else {
        if (u.kind === 'ace') redAliveAces++;
        else redAliveTroopers++;
      }
    }

    const spec = getUnitSpec(this.chassisId);
    const skill = spec.skill;
    const roleId = UNIT_ROLE_MAP[this.chassisId];
    const roleLabelMap: Record<typeof roleId, string> = {
      engineer: '工程机甲 · 维修与中继',
      skirmisher: '高机动游击 · 快速抢点与拦截',
      recon: '侦察机甲 · 扫描标记与干扰',
      heavy_guard: '重装守卫 · 护盾掩护与抗压',
      energy_assault: '能量突击 · 高爆发破防',
    };

    const friendlyFaction = snap ? snap.factions[this.playerTeam] : null;
    const onlinePlayers = snap ? snap.players.filter((p) => p.connected).length : 1;

    this.onHudUpdate({
      phase: this.phase,
      playerTeam: this.playerTeam,
      playerName: this.playerName,
      roomId: this.roomId,
      connectionStatus: this.connectionStatus,
      onlinePlayers,
      latencyMs: this.net.latencyMs,
      qualityTier: this.qualityTier,
      fps: this.currentFps,
      elapsedSec: this.elapsed,
      timeRemainingSec: snap?.timeRemaining ?? STARLIGHT_MATCH_DEFAULTS.matchDurationSec,
      targetEnergy: snap?.targetEnergy ?? STARLIGHT_MATCH_DEFAULTS.targetEnergy,
      blueEnergy: snap?.factions.blue.bankedEnergy ?? 0,
      redEnergy: snap?.factions.red.bankedEnergy ?? 0,
      blueShuttlesDelivered: snap?.factions.blue.shuttlesDelivered ?? 0,
      redShuttlesDelivered: snap?.factions.red.shuttlesDelivered ?? 0,
      winReason: snap?.winReason ?? null,
      chassisId: this.chassisId,
      roleLabel: roleLabelMap[roleId],
      ownedUnits: this.ownedUnits,
      form: this.form,
      transformPhase: this.transformPhase,
      transformCooldown: Number(this.transformCooldown.toFixed(1)),
      morphProgress: this.morphT,
      cameraMode: this.cameraMode,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      shield: Math.round(this.shield),
      maxShield: this.maxShield,
      energy: Math.round(this.energy),
      maxEnergy: this.maxEnergy,
      barrelGlow: this.arsenal.barrel,
      hullGlow: this.arsenal.chassis,
      ventGlow: this.arsenal.vent,
      weaponHeat: Math.round(this.weaponHeat),
      overheated: this.overheated,
      chassisHeat: Math.round(this.chassisHeat),
      chassisOverheated: this.chassisOverheated,
      inEmpStorm: this.inEmpStorm,
      ventCooldown: Number(this.ventCooldown.toFixed(1)),
      speed: Math.round(speed),
      altitude: Math.round(this.playerPos.y),
      propulsionSpool: this.propulsionSpool,
      propulsionState,
      isAscending: this.keys.has('Space') || this.touchAscend,
      isDescending: this.keys.has('KeyC') || this.touchDescend,
      skillName: skill.name,
      skillTag: skill.tag,
      skillKind: skill.kind,
      skillAccentCss: skill.accentCss,
      skillKills: this.skillKills,
      skillKillsRequired: skill.killsRequired,
      skillReady: this.skillKills >= skill.killsRequired && this.skillActiveTimer <= 0,
      skillActiveTimer: Number(this.skillActiveTimer.toFixed(1)),
      skillDuration: skill.durationSec,
      shuttles: snap?.shuttles ?? [],
      crates: snap?.crates ?? [],
      activeEvent: snap?.activeEvent ?? null,
      nextEventCountdown: snap?.nextEventCountdown ?? 0,
      factionUpgrades: friendlyFaction?.upgrades ?? [],
      pings: (snap?.pings ?? []).filter((p) => p.team === this.playerTeam),
      playersContribution: snap?.players ?? [],
      localPlayerId: this.net.playerId,
      credits: this.credits,
      totalScore: this.totalScore,
      trooperKills: this.trooperKills,
      aceKills: this.aceKills,
      structuresDestroyed: this.structuresDestroyed,
      structuresTotal: this.arena.destructibles.length,
      captures: this.captures,
      deaths: this.deaths,
      inFriendlyBase: this.respawnTimer > 0 || distToBase <= this.arena.baseSafeRadius,
      distToFriendlyBase: Math.round(distToBase),
      respawnTimer: Number(this.respawnTimer.toFixed(1)),
      points: pointStates,
      bluePointsHeld: pointStates.filter((p) => p.owner === 'blue').length,
      redPointsHeld: pointStates.filter((p) => p.owner === 'red').length,
      blueAliveTroopers,
      redAliveTroopers,
      blueAliveAces,
      redAliveAces,
      pointerLocked: this.pointerLocked,
      hitFlash: this.hitFlash,
      damageFlash: this.damageFlash,
      damageDir: { ...this.damageDir },
      damageAngleRad: this.damageAngleRad,
      damageHint: this.damageHint,
      killBanner: this.killBanner,
      markers: this.phase === 'playing' ? this.buildProjectedMarkers() : [],
      radarBlips: this.phase === 'playing' ? this.buildRadarBlips() : [],
      killFeed: this.killFeed,
      muted: this.audio.muted,
      bestScore: this.bestScore,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(cb, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    this.clock.update();
    const dt = Math.min(0.05, this.clock.getDelta());

    const owners: Record<ControlPointId, TeamId | 'neutral'> = {
      A: this.points[0].owner,
      B: this.points[1].owner,
      C: this.points[2].owner,
    };
    const contested: Record<ControlPointId, boolean> = {
      A: this.points[0].contested,
      B: this.points[1].contested,
      C: this.points[2].contested,
    };
    const locked: Record<ControlPointId, boolean> = {
      A: this.points[0].lockTimer > 0,
      B: this.points[1].lockTimer > 0,
      C: this.points[2].lockTimer > 0,
    };

    if (this.phase === 'setup') {
      // Smooth orbital camera pan over the live 3D interstellar battlefield while player picks team & callsign
      this.setupOrbitTime += dt;
      const ang = this.setupOrbitTime * 0.12;
      const radius = 340;
      this.camera.position.set(
        Math.cos(ang) * radius,
        68 + Math.sin(ang * 0.7) * 26,
        Math.sin(ang) * radius,
      );
      this.camera.lookAt(0, 8, 0);
      this.sunLight.position.set(0, 0, 0).addScaledVector(KEY_DIRECTION, 180);
      this.sunLight.target.position.set(0, 0, 0);
      this.muzzleGlow.visible = false;
      this.arena.updateVisuals(dt, this.setupOrbitTime, this.camera.position, owners, contested, locked);
      this.renderer.render(this.scene, this.camera);
    } else {
      if (this.phase === 'playing') {
        this.elapsed += dt;
      }

      this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
      this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
      this.damageDir.front = Math.max(0, this.damageDir.front - dt * 2.15);
      this.damageDir.back = Math.max(0, this.damageDir.back - dt * 2.15);
      this.damageDir.left = Math.max(0, this.damageDir.left - dt * 2.15);
      this.damageDir.right = Math.max(0, this.damageDir.right - dt * 2.15);
      if (this.damageAngleTimer > 0) {
        this.damageAngleTimer = Math.max(0, this.damageAngleTimer - dt);
        if (this.damageAngleTimer <= 0) this.damageAngleRad = null;
      }
      if (this.damageHintTimer > 0) {
        this.damageHintTimer = Math.max(0, this.damageHintTimer - dt);
        if (this.damageHintTimer <= 0) this.damageHint = null;
      }
      if (this.killBannerTimer > 0) {
        this.killBannerTimer -= dt;
        if (this.killBannerTimer <= 0) this.killBanner = null;
      }

      this.muzzleLight.intensity *= Math.exp(-32 * dt);
      this.updatePlayer(dt);
      this.updateActiveSkill(dt);
      this.muzzleGlow.visible = this.muzzleLight.intensity > 1 && this.cameraMode === 'third';
      this.muzzleGlow.material.opacity = Math.min(1, this.muzzleLight.intensity * 0.032);
      this.fx.update(dt, this.playerPos, this.playerVel);
      this.updateAiUnits(dt);
      this.updateStructuresCombat(dt);
      this.updateProjectiles(dt);
      this.updateBeamStreaks(dt);
      this.updateDebris(dt);
      this.updateBursts(dt);
      this.updateControlPoints(dt);

      // Keep shadow frustum centered near player
      this.sunLight.position.copy(this.playerPos).addScaledVector(KEY_DIRECTION, 180);
      this.sunLight.target.position.copy(this.playerPos);

      // Compute station stock ratios and operational states for industrial 3D visuals
      const stockRatios: Record<ControlPointId, number> = { A: 0, B: 0, C: 0 };
      const stStates: Record<ControlPointId, string> = { A: 'neutral', B: 'neutral', C: 'neutral' };
      if (this.simSnap) {
        for (const s of this.simSnap.stations) {
          stockRatios[s.id] = s.stock / Math.max(1, s.stockCap);
          stStates[s.id] = s.state;
        }
      }
      this.arena.updateVisuals(dt, this.elapsed, this.playerPos, owners, contested, locked, stockRatios, stStates);
      this.convoy.syncAndAnimate(dt, this.elapsed, this.simSnap, this.net.playerId);

      // Send authoritative player kinematic + dual-heat snapshot at 15Hz
      this.netStateAccum += dt;
      if (this.phase === 'playing' && this.netStateAccum >= 0.066) {
        this.netStateAccum = 0;
        this.net.sendState({
          position: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
          yaw: this.playerYaw,
          pitch: this.playerPitch,
          form: this.form,
          boosting: this.wasBoosting,
          firing: this.firing || this.touchFire,
          weaponHeat: this.weaponHeat,
          chassisHeat: this.chassisHeat,
          weaponOverheated: this.overheated,
          chassisOverheated: this.chassisOverheated,
          hp: this.hp,
          shield: this.shield,
          alive: this.respawnTimer <= 0,
        });
      }

      const spec = getUnitSpec(this.chassisId);
      const cockpit = this.cameraMode === 'first';
      this.spectacle.draw(
        this.skillActiveKind,
        spec,
        this.skillActiveTimer,
        this.playerPos,
        this.camera,
        this.aiUnits,
        this.orbitalBeamGroup,
        cockpit,
        this.playerTeam,
      );
      if (this.respawnTimer <= 0) this.arsenal.pilot(this.playerRig, this.camera, cockpit, spec.glowColor);
      for (const p of this.projectiles) if (p.active) this.arsenal.trace(p);
      this.arsenal.contacts(dt);
      this.lightLines.flush(this.renderer);
      this.renderer.render(this.scene, this.camera);
    }

    // Measure actual client FPS smoothly
    this.fpsFrames += 1;
    this.fpsAccum += dt;
    if (this.fpsAccum >= 0.6) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    this.net.dispose();
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);

    window.removeEventListener('blur',this.resetInput);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('mousedown', this.handleMouseDown);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    if (document.pointerLockElement === dom) {
      document.exitPointerLock?.();
    }

    this.clock.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.projGeoBlue.dispose();
    this.projGeoBlade.dispose();
    this.beamUnitGeo.dispose();
    this.debrisGeo.dispose();
    this.projMatBlue.dispose();
    this.projMatRed.dispose();
    this.projMatLaser.dispose();
    this.projMatGatling.dispose();
    this.projMatBlade.dispose();
    this.projMatEmp.dispose();
    this.projMatPrism.dispose();
    this.orbitalBeamCoreMat.dispose();
    this.orbitalBeamGlowMat.dispose();
    this.environment.dispose();
    this.sunLight.shadow.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) obj.dispose();
      if (obj instanceof THREE.Sprite) obj.material.dispose();
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}

export { STARLIGHT_UNITS };
