import { batteryRadius, isSentry } from '../../shared/starlight/installations';
import { BladeTrails } from './engine/BladeTrails';
import { FrontierArt } from './frontierArt';
import { FRONTIER } from '../../shared/starlight/frontier';
import { flightGuide } from './navigation';
import { CUTS, RAGE, nextCut, cutDuration, driveSpeed } from '../../shared/starlight/combatStyles';
import { advanceFlight, boostLocked, flightEnergy, type FlightInput } from '../../shared/starlight/flightMotion';
import { traitLabels, traits } from '../../shared/starlight/roleTraits';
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
import { SENTRY_MUZZLE_OFFSETS } from './resourceWorks';
import { ViewportSyncController } from './engine/viewportSync';
import {
  buildTransformableUnit,
  createStarlightTextures,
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
  activeWeapon, shotInterval, startingFrames,
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_MECHA_MODULES,
  VENT_COOLDOWN_SEC,
  STARLIGHT_WEAPONS,
  type AiDifficulty,
  type FactionUpgradeId,
  type HitConfirmNet,
  type MechaModuleId,
  type QualityTier,
  type StarlightSimSnapshot,
  type TacticalPingKind,
  type TransformPhase,
} from '../../shared/starlightProtocol';
import { UNIT_ROLE_MAP } from '../../shared/starlightSim';
import { UNIT_STATS_BASE } from '../../shared/starlight/simConfig';
import { StarlightNetClient, type NetConnectionStatus } from './starlightNet';
import { StarlightConvoyVisuals } from './starlightConvoy';
import { StarlightVfxPool } from './engine/StarlightVfxPool';
import {
  buildProjectedMarkers as projectHudMarkers,
  buildRadarBlips as projectRadarBlips,
  classifyHitFeedbackKind,
  isEnemyDetected as checkEnemyDetected,
} from './engine/StarlightHudProjector';
import {
  type ContactWorld,
  resolveCameraObstruction,
  unitRadius,
  type SphereSolid,
} from '../../shared/starlight/arenaCollision';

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
const _vCamResolved = new THREE.Vector3();
const _vLookAt = new THREE.Vector3();
const _vProj = new THREE.Vector3();
const _vLockedPoint = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _e1 = new THREE.Euler(0, 0, 0, 'YXZ');

// Server-authoritative AI units are rendered via StarlightConvoyVisuals.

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
  private viewportSync: ViewportSyncController;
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
  private pendingUnitId: UnitChassisId | null = null;
  private pendingUnitUntil = 0;
  private ownedUnits: UnitChassisId[] = ['aegis-mk1', 'exoskeleton-ex09'];
  private form: UnitForm = 'mecha';
  private flightForm: UnitForm = 'mecha';
  private pendingTransformTarget: UnitForm | null = null;
  private pendingTransformUntil = 0;
  private morphT = 0;
  private boostExhausted = false;
  private pointerLockGraceUntil = 0;
  private destructibleSolidScratch: SphereSolid[] = [];
  private readonly _vAttackerScratch = new THREE.Vector3();
  private readonly _vBurstScratch = new THREE.Vector3();
  private readonly _vVelScratch = new THREE.Vector3();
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
  // Network & Authoritative Resource War State (Starlight Guard 2.0)
  private net: StarlightNetClient;
  private frontier = new FrontierArt();
  private convoy: StarlightConvoyVisuals;
  private simSnap: StarlightSimSnapshot | null = null;
  private roomId = 'starlight-alpha';
  private connectionStatus: NetConnectionStatus = 'connecting';
  private qualityTier: QualityTier = 'high';
  private aiDifficulty: AiDifficulty = 'normal';
  private moduleId: MechaModuleId = 'thermal_sink';
  private netStateAccum = 0;
  private inputSeq = 0;
  private shotSeq = 0;
  private pendingVent = false;
  private ventAckSeq = 0;
  private latestInputMove = { x: 0, y: 0, z: 0 };
  private joinError = '';
  private warpSeq = 0;
  private hasSyncedSpawn = false;
  private reconcileError = new THREE.Vector3();
  private predictedHistory: Array<{ seq: number; dt: number; input: FlightInput }> = [];
  private lastMotionAck = -1;
  private pendingMotion: FlightInput | null = null;
  private readonly motionDelta = new THREE.Vector3();
  private readonly motionCorrection = new THREE.Vector3();
  private sunRight = new THREE.Vector3();
  private sunUp = new THREE.Vector3();
  private seenLogId = 0;
  private seenBroadcastId = 0;
  private seenShotEventId = 0;
  private lastEventKey = '';
  private lastBlueDelivered = 0;
  private lastRedDelivered = 0;
  private lastKnownHp = 220;
  private lastKnownShield = 140;
  private lastKnownAlive = true;
  private ammo = STARLIGHT_WEAPONS['aegis-mk1'].ammoCapacity;
  private maxAmmo = STARLIGHT_WEAPONS['aegis-mk1'].ammoCapacity;
  private reloadingUntil = 0;
  private pendingReloadUntilPerf = 0;
  private skillCharge = 0;
  private skillCooldown = 0;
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
  private lastCut?: number;
  private readonly bladeTrails = new BladeTrails();
  private readonly contacts: import('./skillSpectacle').SkillContact[] = [];
  private cutStarted = -10;
  private awaitingSkillUntil = 0;
  // Keep the burst phase correct even when several shots are in flight.
  private readonly pendingShots = new Set<number>();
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
  private totalKills = 0;
  private trooperKills = 0;
  private aceKills = 0;
  private structuresDestroyed = 0;
  private captures = 0;
  private deaths = 0;
  private bestScore = 0;
  private traitMessage = '';
  private traitUntil = 0;
  private hitFlash = 0;
  private hitKind: 'normal' | 'trait' | 'critical' | 'guarded' | null = null;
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

  // Control points, projectiles & VFX
  private points: ControlPointRuntime[] = [];
  private projectiles: ProjectileEntity[] = [];
  private vfx: StarlightVfxPool;
  private projGeoBlue: THREE.CylinderGeometry;
  private projGeoBlade: THREE.BufferGeometry;
  private beamUnitGeo: THREE.CylinderGeometry;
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
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030712);
    this.scene.environmentIntensity = 0.49;
    this.scene.fog = new THREE.FogExp2(0x354351, 0.00064);

    // Mandatory studio environment map via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.environment = pmrem.fromScene(studio, 0.04);
    this.scene.environment = this.environment.texture;
    studio.dispose();
    pmrem.dispose();

    const initRect = container.getBoundingClientRect();
    const initW = Math.max(1, Math.round(initRect.width || container.clientWidth || window.innerWidth));
    const initH = Math.max(1, Math.round(initRect.height || container.clientHeight || window.innerHeight));
    this.camera = new THREE.PerspectiveCamera(68, initW / initH, 0.35, 6000);
    this.viewportSync = new ViewportSyncController({
      container,
      renderer: this.renderer,
      camera: this.camera,
      getQualityTier: () => this.qualityTier,
      isSoftwareGl: this.isSoftwareGl,
      onSynced: () => {
        if (this.phase === 'playing') {
          this.emitHud();
        }
      },
    });
    this.viewportSync.syncNow(true);

    // 3-Point Space Lighting Rig (Key Star + Cool Nebula Hemisphere + Rim Light)
    const hemi = new THREE.HemisphereLight(0xc0cddb, 0x899fbb, 0.62);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xffefda, 4.15);
    this.sunLight.position.copy(KEY_DIRECTION).multiplyScalar(180);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.08;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 360;
    // Precompute orthonormal light-space basis for texel-snapped zero-shimmer shadow tracking
    this.sunRight.crossVectors(_vUp, KEY_DIRECTION).normalize();
    this.sunUp.crossVectors(KEY_DIRECTION, this.sunRight).normalize();
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0xb1d5ff, 1.82);
    rimLight.position.set(-160, 54, 120);
    this.scene.add(rimLight);

    // Textures, Orbital Arena & Convoy/Event 3D Systems
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createStarlightTextures(maxAniso);
    this.arena = buildStarlightArena(this.textures);
    this.scene.add(this.arena.group);
    this.scene.onBeforeRender = (_, __, camera) => this.arena.prepareView(camera, this.sunLight);

    this.convoy = new StarlightConvoyVisuals(this.textures);
    this.scene.add(this.convoy.root, this.frontier.root);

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
      onHitConfirm: (receipt) => this.handleHitConfirm(receipt),
      onStatusChange: (status, reconnected) => {
        this.connectionStatus = status;
        this.pendingShots.clear();
        if (status === 'online' || status === 'local_fallback') {
          this.simSnap = null;
          this.resetTimeline(!reconnected);
        }
        if (reconnected) {
          this.pushFeed('已断线重连并恢复权威战局状态！', 'cyan');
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
            rate_limited: '指令过于频繁，请稍候',
            chassis_overheated: '机体过热，暂时无法变形',
            transform_cooldown: '形态切换冷却中',
            not_ready: '技能尚未充能完成或处于冷却中',
            not_in_base: '请返回己方母舰机库后再更换机甲/模组',
            insufficient_credits: '战局积分不足',
            reset_forbidden_mid_match: '仅房主或战局结束后可重置战场',
            room_full: '战区已满，请换房间（5 对 5）',
            team_full: '该阵营已有 5 人，请换阵营或房间',
            carrying: '携货时无法跃迁，请按指引进港交付',
            emp: '离子风暴阻断跃迁',
            recall_cooldown: '返航装置冷却中',
            jump_cooldown: '跃迁装置冷却中',
            gate_cooldown: '虫洞已开启或部署装置冷却中',
            no_gate: '等待侦察机甲部署虫洞',
            gate_origin: '请在母港或己方安全站内跃迁',
            gate_exclusion: '请离开母港并与敌方基地保持 330 米距离',
            blocked_gate: '虫洞出口受阻，请稍后再试',
            session_in_use: '会话已在其他窗口连接',
            out_of_range: '目标超出有效距离',
            repair_cooldown: '纳米维修冷却中',
          };
          if (action === 'use_skill') {
            this.skillActiveTimer = this.awaitingSkillUntil = 0;
            this.skillActiveKind = null;
          }
          if (action === 'select_unit') this.pendingUnitId = null;
          if (action === 'join') {
            this.joinError = msgMap[reason] ?? reason;
            this.net.dispose();
            this.enterSetup();
            return;
          }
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
    this.vfx = new StarlightVfxPool(this.scene, this.textures.flare);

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
    this.setQualityTier(this.qualityTier);
    this.resetMatch(true, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.update();
    this.tick();
  }

  private handleHitConfirm(receipt: HitConfirmNet): void {
    if (receipt.reason) this.pendingShots.delete(receipt.shotSeq);
    if (receipt.cut !== undefined && receipt.shotSeq === this.shotSeq) this.lastCut = receipt.cut;
    if (!receipt.hit) return;
    if (receipt.cut === undefined && receipt.trait !== 'blade' && (receipt.trait || receipt.guarded)) {
      this.traitMessage = [
        receipt.trait && traitLabels[receipt.trait],
        receipt.restoredHp && `吸血 +${receipt.restoredHp}`,
        receipt.guarded && '敌方格挡',
        String(receipt.damageApplied),
      ].filter(Boolean).join(' · ');
      this.traitUntil = this.elapsed + 0.55;
    } else {
      this.traitUntil = 0;
    }
    this.hitKind = classifyHitFeedbackKind(receipt);
    this.hitFlash = receipt.guarded ? 0.72 : receipt.critical ? 1.0 : receipt.trait ? 0.9 : 0.85;
    this.audio.playHitMarker(receipt.destroyed, receipt.critical);
    // Spawn authoritative hit burst at target world position when available
    if (receipt.targetKind && receipt.targetId && this.simSnap) {
      let pos: { x: number; y: number; z: number } | null = null;
      if (receipt.targetKind === 'ai') {
        pos = this.convoy.getRenderedAiPosition(receipt.targetId) ??
          this.simSnap.aiUnits.find((u) => u.id === receipt.targetId)?.position ?? null;
      } else if (receipt.targetKind === 'player') {
        pos = this.convoy.getRenderedRemotePosition(receipt.targetId) ??
          this.simSnap.players.find((p) => p.id === receipt.targetId)?.position ?? null;
      } else if (receipt.targetKind === 'shuttle') {
        pos = this.simSnap.shuttles.find((s) => s.id === receipt.targetId)?.position ?? null;
      } else if (receipt.targetKind === 'station') {
        pos = this.simSnap.stations.find((s) => s.id === receipt.targetId)?.position ?? null;
      } else if (receipt.targetKind === 'relay') {
        pos = this.simSnap.batteries.find(b => b.id === receipt.targetId)?.position ?? this.simSnap.relays.find((r) => r.id === receipt.targetId)?.position ?? null;
      } else if (receipt.targetKind === 'event_node' && this.simSnap.activeEvent) {
        pos = this.simSnap.activeEvent.position;
      }
      if (pos) {
        this.frontier.strike(pos, receipt.destroyed ? 0xff8238 : receipt.critical ? 0xffd55b : 0x92eaff,
          receipt.destroyed ? 22 : receipt.targetKind === 'relay' ? 17 : 6);
        _v1.set(pos.x, pos.y, pos.z);
        this.spawnBurst(
          _v1,
          receipt.destroyed ? 0xff7a2f : receipt.critical ? 0xfbbf24 : 0x38bdf8,
          receipt.destroyed ? 6.8 : 2.6,
          receipt.destroyed ? 0.52 : 0.24,
        );
      }
    }
    if (receipt.destroyed) {
      this.audio.playExplosion(0.72);
      const kindLabel: Record<string, string> = {
        player: '敌方机师',
        ai: this.simSnap?.aiUnits.find(u => u.id === receipt.targetId)?.unitClass === 'npc_trooper'
          ? '敌方驻防小兵' : '敌方 AI 机甲',
        shuttle: '敌方运输艇',
        station: '敌方资源站核心',
        relay: isSentry(receipt.targetId ?? '') ? '敌方哨台'
          : this.simSnap?.batteries.some(b => b.id === receipt.targetId) ? '敌方轨道炮台' : '敌方中继站',
        event_node: '富矿陨石核心',
      };
      const tag = (receipt.targetKind && kindLabel[receipt.targetKind]) || '敌方目标';
      const bonus = receipt.creditsAwarded > 0 ? ` +${receipt.creditsAwarded} 积分` : '';
      this.killBanner = `击毁${tag}${bonus}`;
      this.killBannerTimer = 2.4;
    }
  }

  private resetTimeline(clearFeed: boolean): void {
    this.lastCut = undefined;
    this.cutStarted = -10;
    this.convoy.resetTimeline();
    this.hasSyncedSpawn = false;
    this.pendingVent = false;
    this.pendingUnitId = null;
    this.pendingTransformTarget = null;
    this.pendingTransformUntil = 0;
    this.ventAckSeq = 0;
    this.ventCooldown = 0;
    this.reloadingUntil = 0;
    this.pendingReloadUntilPerf = 0;
    if (clearFeed) {
      this.seenLogId = this.seenBroadcastId = this.seenShotEventId = 0;
      this.killFeed = [];
    }
  }

  private handleServerSnapshot(snap: StarlightSimSnapshot): void {
    const prev = this.simSnap;
    if (prev) {
      // A reset can arrive even at the same tick. Legacy servers only have a tick counter.
      const legacy = snap.round == null || prev.round == null;
      if (prev.roomId !== snap.roomId || (legacy ? snap.tick < prev.tick : snap.round! > prev.round!)) {
        this.totalScore = 0;
        this.resetTimeline(true);
      } else if (snap.tick < prev.tick || (!legacy && snap.round! < prev.round!)) {
        return;
      }
    }
    this.simSnap = snap;
    for (const mount of this.arena.destructibles) {
      if (mount.kind !== 'sentry_turret') continue;
      const tower = snap.batteries.find(b => b.id === mount.id);
      if (!tower) continue;
      if (mount.hp > tower.hp) mount.hitFlash = 1;
      if (mount.alive && !tower.hp) this.spawnBurst(mount.position, mount.baseEmissiveHex, 6, 0.5);
      mount.alive = mount.group.visible = tower.hp > 0;
      mount.hp = tower.hp;
      mount.maxHp = tower.maxHp;
    }
    this.aiDifficulty = snap.aiDifficulty;
    // Ingest every packet immediately so bursty WS delivery never drops intermediate timeline frames
    this.convoy.ingestSnapshot(snap);

    // 1. Reconcile local player with server-authoritative combat & kinematic state
    const me = snap.players.find((p) => p.id === this.net.playerId);
    let lastAttackerOrigin: THREE.Vector3 | null = null;

    // 1a. Render authoritative server AI & remote player weapon fire so incoming attacks are always visible
    if (snap.recentShots && snap.recentShots.length > 0 && this.phase === 'playing') {
      for (const shot of snap.recentShots) {
        if (shot.id <= this.seenShotEventId) continue;
        this.seenShotEventId = shot.id;
        if (shot.shooterKind === 'player' && shot.shooterId === this.net.playerId) continue;

        _v1.set(shot.from.x, shot.from.y, shot.from.z);
        _v2.set(shot.to.x, shot.to.y, shot.to.z);
        const beamCol = shot.team === 'blue' ? 0x38bdf8 : 0xf43f5e;
        if (shot.hit && _v2.distanceToSquared(this.playerPos) < 480 ** 2) {
          this.frontier.strike(shot.to, beamCol, shot.targetKind === 'shuttle' ? 12 : 5);
        }
        if (_v1.distanceToSquared(this.playerPos) > 650 ** 2 && _v2.distanceToSquared(this.playerPos) > 650 ** 2) continue;
        const cannon = snap.batteries.some(b => b.id === shot.shooterId);
        if (isSentry(shot.shooterId)) {
          const mount = this.arena.destructibles.find(s => s.id === shot.shooterId);
          if (mount?.alive) {
            mount.spinPart.lookAt(_v2);
            const muzzle = SENTRY_MUZZLE_OFFSETS[mount.muzzleIndex];
            mount.muzzleIndex = (mount.muzzleIndex + 1) % SENTRY_MUZZLE_OFFSETS.length;
            mount.recoil = 1;
            mount.spinPart.localToWorld(_v1.set(...muzzle));
            this.spawnBurst(_v1, mount.baseEmissiveHex, 2.3, 0.14);
          }
        }
        if (!shot.blade) this.spawnBeamStreak(_v1, _v2, cannon ? 0xffae55 : beamCol, cannon ? 0.58 : 0.24, 0.16);
        _v3.copy(_v2).sub(_v1);
        const segLen = _v3.length();
        if (segLen > 1) {
          _v3.divideScalar(segLen);
          if (shot.blade) {
            const cut = shot.cut ?? 0;
            this.convoy.playCut(shot.shooterId, cut, this.elapsed, !!shot.rage);
            this.vfx.slash(_v1, _v3, cut, shot.rage ? 0xffaf39 : beamCol,
              shot.rage ? RAGE.reach : traits.bladeReach, !!shot.rage);
          }
          else if (!cannon) this.spawnProjectile(_v1, _v3, 240, 0, shot.team, false, '', 'bolt');
        }
        if (shot.hit && shot.targetKind === 'player' && shot.targetId === this.net.playerId) {
          lastAttackerOrigin = this._vAttackerScratch.set(shot.from.x, shot.from.y, shot.from.z);
        }
      }
    }

    if (me) {
      // A page reload can reconnect to a pilot whose input counter is already high.
      this.inputSeq = Math.max(this.inputSeq, me.lastProcessedSeq);
      this.shotSeq = Math.max(this.shotSeq, me.lastShotSeq ?? 0);
      if (!this.pendingVent && me.lastProcessedSeq >= this.ventAckSeq) {
        this.ventCooldown = Math.max(0, (me.ventReadyAt ?? 0) - snap.matchTime);
      }
      // Detect authoritative incoming damage for exact directional hit flash & audio
      if (this.hasSyncedSpawn && me.alive && this.phase === 'playing') {
        const hpDrop = this.lastKnownHp - me.hp;
        const shDrop = this.lastKnownShield - me.shield;
        if (hpDrop > 1 || shDrop > 1) {
          this.damageFlash = Math.min(1, 0.52 + (hpDrop + shDrop) * 0.012);
          this.audio.playPlayerHit(me.shield > 0);
          const layerTag = me.lastHitGuarded
            ? `${traitLabels.guard} · 减伤 ${traits.guardReduction}%`
            : me.shield <= 0 ? '装甲受损' : '护盾受损';
          if (lastAttackerOrigin) {
            _v1.copy(lastAttackerOrigin).sub(this.playerPos);
            this.camera.getWorldDirection(_v2);
            _v3.crossVectors(_v2, _vUp);
            if (_v3.lengthSq() < 0.0001) _v3.set(1, 0, 0);
            else _v3.normalize();
            const fwdDot = _v1.dot(_v2);
            const rightDot = _v1.dot(_v3);
            const planarLen = Math.hypot(fwdDot, rightDot);
            if (planarLen > 0.001) {
              const nf = fwdDot / planarLen;
              const nr = rightDot / planarLen;
              this.damageAngleRad = Math.atan2(nr, nf);
              this.damageAngleTimer = 1.4;
              if (nf > 0.12) this.damageDir.front = Math.min(1, Math.max(this.damageDir.front, nf * 1.15));
              if (nf < -0.12) this.damageDir.back = Math.min(1, Math.max(this.damageDir.back, -nf * 1.15));
              if (nr > 0.12) this.damageDir.right = Math.min(1, Math.max(this.damageDir.right, nr * 1.15));
              if (nr < -0.12) this.damageDir.left = Math.min(1, Math.max(this.damageDir.left, -nr * 1.15));
              const dirLabel =
                Math.abs(nf) >= Math.abs(nr)
                  ? nf >= 0
                    ? '前方来袭'
                    : '后方来袭'
                  : nr >= 0
                    ? '右侧来袭'
                    : '左侧来袭';
              this.damageHint = `${dirLabel} · ${layerTag}`;
              this.damageHintTimer = 1.35;
            }
          } else {
            this.damageDir.front = Math.max(this.damageDir.front, 0.55);
            this.damageDir.back = Math.max(this.damageDir.back, 0.55);
            this.damageHint = `${layerTag} · 注意规避`;
            this.damageHintTimer = 1.25;
          }
        }
      }

      if (me.team !== this.playerTeam) {
        this.killFeed = [];
        this.seenLogId = 0;
        this.playerTeam = me.team;
        this.buildPlayerRig(me.unitId);
      }
      if ((me.warpSeq ?? 0) !== this.warpSeq) {
        this.warpSeq = me.warpSeq ?? 0;
        this.hasSyncedSpawn = false;
        this.pendingMotion = null;
        this.spawnBurst(this._vBurstScratch.copy(me.position), 0x62ecff, 10, 0.45);
      }
      // Death / Respawn transitions
      if (!me.alive) this.pendingVent = false;
      if (this.lastKnownAlive && !me.alive && this.phase === 'playing') {
        this.arsenal.resetPilot();
        this.skillActiveTimer = 0;
        this.skillActiveKind = null;
        this.orbitalBeamGroup.visible = false;
        this.playerRig.root.visible = false;
        this.spawnBurst(this.playerPos, this.playerTeam === 'blue' ? 0x38bdf8 : 0xf43f5e, 8.5, 0.7);
        this.audio.playExplosion(1);
        this.pushFeed(`机体已被击毁，${me.respawnTimer.toFixed(1)} 秒后于${this.getFriendlyBaseName()}重生`, 'red', 'team');
      } else if (!this.lastKnownAlive && me.alive && this.phase === 'playing') {
        this.playerPos.set(me.position.x, me.position.y, me.position.z);
        this.playerVel.set(0, 0, 0);
        this.playerYaw = me.yaw;
        this.playerPitch = me.pitch;
        this.flightForm = me.form;
        this.form = me.form;
        this.boostExhausted = false;
        this.reconcileError.set(0, 0, 0);
        this.predictedHistory.length = 0;
        this.pendingMotion = null;
        this.lastMotionAck = me.lastProcessedSeq;
        this.netStateAccum = 0;
        this.hasSyncedSpawn = true;
        this.playerRig.root.visible = this.cameraMode === 'third';
        this.playerRig.root.position.copy(this.playerPos);
        this.resetChaseCamera();
        this.pushFeed(`已从${this.getFriendlyBaseName()}重新整备出击`, 'cyan', 'team');
      } else if (me.alive && this.phase === 'playing') {
        if (!this.hasSyncedSpawn) {
          this.playerYaw = me.yaw;
          this.playerPitch = me.pitch;
          this.flightForm = me.form;
          this.form = me.form;
          this.hasSyncedSpawn = true;
          this.playerPos.set(me.position.x, me.position.y, me.position.z);
          this.playerVel.set(me.velocity.x, me.velocity.y, me.velocity.z);
          this.reconcileError.set(0, 0, 0);
          this.predictedHistory.length = 0;
          this.pendingMotion = null;
          this.lastMotionAck = me.lastProcessedSeq;
          this.netStateAccum = 0;
          this.playerRig.root.position.copy(this.playerPos);
          this.resetChaseCamera();
        } else {
          if (me.lastProcessedSeq > this.lastMotionAck) {
            this.lastMotionAck = me.lastProcessedSeq;
            const queue = this.predictedHistory;
            while (queue.length && queue[0].seq <= me.lastProcessedSeq) queue.shift();

            // Replay only unacknowledged commands against the exact server-equivalent contact world.
            const position = { ...me.position };
            const velocity = { ...me.velocity };
            const world = this.physicsContactWorld();
            for (const cmd of queue) {
              advanceFlight(position, velocity, cmd.dt, cmd.input, world, me.id);
            }
            if (this.netStateAccum > 0 && this.pendingMotion) {
              advanceFlight(position, velocity, this.netStateAccum, this.pendingMotion, world, me.id);
            }
            this._vVelScratch.set(velocity.x, velocity.y, velocity.z);
            this.reconcileError.copy(position).sub(this.playerPos);
            const errSq = this.reconcileError.lengthSq();
            if (errSq > 65 * 65) {
              this.playerPos.copy(position);
              this.playerVel.copy(this._vVelScratch);
              this.resetChaseCamera();
              this.reconcileError.set(0, 0, 0);
            } else if (errSq < 0.16 * 0.16) {
              // Within 16cm precision deadzone: never snap position or hard-overwrite velocity
              this.reconcileError.set(0, 0, 0);
              this.playerVel.lerp(this._vVelScratch, 0.22);
            } else {
              // Smooth velocity alignment paired with exponential motionCorrection (zero frame pop)
              this.playerVel.lerp(this._vVelScratch, 0.45);
            }
          }
        }
      }

      // Sync authoritative vitals, ammo, dual-heat, skill, unit & module
      const nowPerf = performance.now();
      if (this.pendingUnitId && me.unitId === this.pendingUnitId) {
        this.audio.playPurchase();
        this.pushFeed(`已换装 ${getUnitSpec(me.unitId).code} · 余额 ${me.credits}`, 'cyan');
        this.pendingUnitId = null;
      }
      if (me.unitId !== this.chassisId) {
        this.chassisId = me.unitId;
        this.pendingShots.clear();
        this.traitUntil = this.skillActiveTimer = 0;
        this.skillActiveKind = null;
        this.orbitalBeamGroup.visible = false;
        this.buildPlayerRig(me.unitId);
      }
      this.moduleId = me.moduleId;
      this.hp = me.hp;
      this.maxHp = me.maxHp;
      this.shield = me.shield;
      this.maxShield = me.maxShield;
      if (me.energy !== undefined) {
        let predicted = me.energy;
        for (const {seq,dt,input} of this.predictedHistory) {
          if (seq <= me.lastProcessedSeq || input.unitId !== me.unitId) continue;
          const moving = Math.hypot(input.moveX,input.moveY,input.moveZ)>0.05;
          predicted = flightEnergy(predicted,me.unitId,input.form,input.boost,moving,input.overdrive,dt);
        }
        // Never chase rounding noise near the 1/24 energy hysteresis boundaries.
        if (Math.abs(predicted-this.energy)>5) this.energy = predicted;
      }
      for (const seq of this.pendingShots) {
        if (seq <= (me.lastShotSeq ?? 0) || !me.alive || me.reloadingUntil > snap.matchTime)
          this.pendingShots.delete(seq);
      }
      this.ammo = me.ammo;
      this.maxAmmo = me.maxAmmo;
      if (me.reloadingUntil > 0 || nowPerf >= this.pendingReloadUntilPerf) {
        this.reloadingUntil = me.reloadingUntil;
        if (me.reloadingUntil > 0) this.pendingReloadUntilPerf = 0;
      }
      if (Math.abs(me.weaponHeat - this.weaponHeat) > 14 || me.weaponOverheated !== this.overheated) {
        this.weaponHeat = me.weaponHeat;
      } else {
        this.weaponHeat += (me.weaponHeat - this.weaponHeat) * 0.35;
      }
      this.overheated = me.weaponOverheated;
      if (Math.abs(me.chassisHeat - this.chassisHeat) > 14 || me.chassisOverheated !== this.chassisOverheated) {
        this.chassisHeat = me.chassisHeat;
      } else {
        this.chassisHeat += (me.chassisHeat - this.chassisHeat) * 0.35;
      }
      this.chassisOverheated = me.chassisOverheated;
      this.flightForm = me.form;
      if (
        this.pendingTransformTarget &&
        (me.form === this.pendingTransformTarget ||
          (nowPerf >= this.pendingTransformUntil && me.transformPhase === 'idle'))
      ) {
        this.pendingTransformTarget = null;
        this.pendingTransformUntil = 0;
      }
      const awaitingTransformAck =
        this.pendingTransformTarget !== null && nowPerf < this.pendingTransformUntil;
      if (!awaitingTransformAck) {
        this.form = me.form;
      }
      this.transformPhase = me.transformPhase;
      this.transformCooldown = me.transformCooldown;
      this.credits = me.credits;
      this.skillCharge = me.skillCharge;
      this.skillCooldown = me.skillCooldown;
      const spec = getUnitSpec(this.chassisId);
      // Ignore snapshots sent before the F request, then use server time even after a reconnect.
      if (!me.alive || me.skillActiveUntil > snap.matchTime || nowPerf >= this.awaitingSkillUntil) {
        this.awaitingSkillUntil = 0;
        const until = spec.skill.kind === 'berserk' ? me.overdriveUntil : me.skillActiveUntil;
        this.skillActiveTimer = me.alive ? Math.max(0, until - snap.matchTime) : 0;
        this.skillActiveKind = this.skillActiveTimer > 0 ? spec.skill.kind : null;
      }
      if (!me.alive || me.form === 'ship' || me.unitId !== 'zephyr-rx07') this.lastCut = undefined;
      else if (!this.pendingShots.size) this.lastCut = me.lastCut;
      this.skillKills = Math.floor((me.skillCharge / 100) * spec.skill.killsRequired);
      this.respawnTimer = me.alive ? 0 : me.respawnTimer;
      this.totalKills = me.stats.kills;
      this.trooperKills = me.stats.npcKills ?? 0;
      this.aceKills = me.stats.aiMechKills ?? 0;
      this.captures = me.stats.captures;
      this.deaths = me.stats.deaths;
      this.totalScore = me.earnedCredits ?? me.credits;
      if (me.ownedUnits) this.ownedUnits = me.ownedUnits;
      if (this.totalScore > this.bestScore) {
        this.bestScore = this.totalScore;
        try {
          localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(this.bestScore));
        } catch {
          // ignore
        }
      }

      this.lastKnownHp = me.hp;
      this.lastKnownShield = me.shield;
      this.lastKnownAlive = me.alive;
    }

    // 2. Sync authoritative station ownership, progress, lock timers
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

    // 3. Audio notifications on shuttle delivery
    if (snap.factions.blue.shuttlesDelivered > this.lastBlueDelivered) {
      this.lastBlueDelivered = snap.factions.blue.shuttlesDelivered;
      if (this.phase === 'playing') this.audio.playConvoyCue('delivered');
    }
    if (snap.factions.red.shuttlesDelivered > this.lastRedDelivered) {
      this.lastRedDelivered = snap.factions.red.shuttlesDelivered;
      if (this.phase === 'playing') this.audio.playConvoyCue('delivered');
    }

    // 4. Audio notifications on dynamic space event phase transitions
    const evKey = snap.activeEvent ? `${snap.activeEvent.id}:${snap.activeEvent.phase}` : '';
    if (evKey && evKey !== this.lastEventKey && this.phase === 'playing') {
      this.lastEventKey = evKey;
      if (snap.activeEvent?.phase === 'telegraph' || snap.activeEvent?.phase === 'active') {
        this.audio.playEventAlert(snap.activeEvent.phase);
      }
    }

    // 5. Command broadcast audio cue on critical alerts
    if (snap.broadcasts && snap.broadcasts.length > 0 && this.phase === 'playing') {
      const newest = snap.broadcasts.find(
        (b) => b.teamScope === 'all' || b.teamScope === this.playerTeam,
      );
      if (newest && newest.id > this.seenBroadcastId) {
        this.seenBroadcastId = newest.id;
        if (newest.priority === 'critical') {
          this.audio.playEventAlert('telegraph');
        }
      }
    }

    // 6. Sync recent server war logs into killFeed without duplicates (strictly respecting global vs faction scope)
    if (snap.recentLogs.length > 0) {
      const fresh = snap.recentLogs
        .filter((l) => l.id > this.seenLogId && (l.scope === 'all' || l.scope === this.playerTeam))
        .reverse();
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
        const scope: KillFeedItem['scope'] = entry.scope === 'all' ? 'all' : 'team';
        this.pushFeed(entry.text, accent, scope);
      }
    }

    // 7. Authoritative match victory/defeat adjudication
    if (this.phase === 'playing' && snap.winner !== null) {
      if (snap.winner === this.playerTeam) {
        this.phase = 'victory';
        this.audio.playPurchase();
      } else {
        this.phase = snap.winner === 'draw' ? 'draw' : 'defeat';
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
    this.playerRig.root.rotation.set(0, this.playerYaw, 0);
    this.playerRig.applyMorph(this.morphT, this.elapsed, 0, 0, 0, 0, false, false, 1, null);
    this.scene.add(this.playerRig.root);

    this.maxHp = spec.maxHp;
    this.maxShield = spec.maxShield;
    this.maxEnergy = spec.energyCapacity;
    this.hp = this.maxHp;
    this.shield = this.maxShield;
    this.energy = this.maxEnergy;
  }

  public startMatch(
    team: TeamId,
    rawName: string,
    rawRoomId?: string,
    aiDifficulty?: AiDifficulty,
    moduleId?: MechaModuleId,
    initialUnit: UnitChassisId = 'aegis-mk1',
  ): void {
    this.joinError = '';
    const cleaned = rawName.trim().slice(0, 16) || '星穹指挥官';
    const nextRoom = (rawRoomId?.trim().slice(0, 28) || this.roomId || 'starlight-alpha').toLowerCase();
    this.playerTeam = team;
    this.playerName = cleaned;
    this.roomId = nextRoom;
    if (aiDifficulty) this.aiDifficulty = aiDifficulty;
    if (moduleId) this.moduleId = moduleId;
    try {
      localStorage.setItem(PLAYER_NAME_STORAGE_KEY, cleaned);
    } catch {
      // ignore storage errors
    }
    this.audio.unlock();
    this.resetMatch(false, false, initialUnit);
    this.net.connect({
      roomId: this.roomId,
      name: this.playerName,
      team: this.playerTeam,
      unitId: this.chassisId,
      moduleId: this.moduleId,
      aiDifficulty: this.aiDifficulty,
    });
    this.emitHud();
  }

  public selectModule(moduleId: MechaModuleId): void {
    this.moduleId = moduleId;
    this.net.sendModuleSelect(moduleId);
    this.pushFeed(`已切换机甲战术模组：${STARLIGHT_MECHA_MODULES[moduleId].name}`, 'cyan');
    this.emitHud();
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, tier);
    } catch {
      // ignore
    }
    this.viewportSync.syncNow(true);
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
      this.net.sendRepair('shuttle', bestShuttle.id);
      this.spawnBeamStreak(this.playerPos, bestShuttle.pos, 0x34d399, 0.35, 0.35);
      this.audio.playConvoyCue('salvage');
      this.repairCooldown = 2.0;
      this.pushFeed('纳米工程光束：已向服务端请求抢修友方运输艇！', 'cyan');
    } else if (bestStation) {
      this.net.sendRepair('station', bestStation.id);
      this.spawnBeamStreak(this.playerPos, bestStation.pos, 0x34d399, 0.42, 0.38);
      this.audio.playConvoyCue('salvage');
      this.repairCooldown = 2.0;
      this.pushFeed(`纳米工程光束：已向服务端请求抢修 ${bestStation.id} 号资源站！`, 'cyan');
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

  public resetMatch(initial = false, stayInSetup = false, initialUnit: UnitChassisId = 'aegis-mk1'): void {
    this.phase = stayInSetup ? 'setup' : 'playing';
    this.elapsed = 0;
    this.credits = 0;
    this.totalScore = 0;
    this.totalKills = 0;
    this.trooperKills = 0;
    this.aceKills = 0;
    this.structuresDestroyed = 0;
    this.captures = 0;
    this.deaths = 0;
    this.ownedUnits = startingFrames(initialUnit);
    this.chassisId = initialUnit;
    this.warpSeq = 0;
    this.form = 'mecha';
    this.flightForm = 'mecha';
    this.pendingTransformTarget = null;
    this.pendingTransformUntil = 0;
    this.morphT = 0;
    this.boostExhausted = false;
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
    this.resetTimeline(true);
    this.reconcileError.set(0, 0, 0);
    this.predictedHistory.length = 0;
    this.lastMotionAck = -1;
    this.pendingMotion = null;
    this.netStateAccum = 0;
    this.lastKnownAlive = true;
    this.simSnap = null;
    this.shotCounter = 0;
    this.lastCut = undefined;
    this.awaitingSkillUntil = 0;
    this.pendingShots.clear();
    this.cameraRecoil = 0;
    this.skillKills = 0;
    this.skillActiveTimer = 0;
    this.skillActiveKind = null;
    this.skillEffectTick = 0;
    this.arsenal.reset();
    this.spectacle.reset();
    this.orbitalBeamGroup.visible = false;
    this.traitUntil = 0;
    this.hitFlash = 0;
    this.hitKind = null;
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
      this.buildPlayerRig(initialUnit);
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

    for (const p of this.projectiles) {
      p.active = false;
      p.mesh.visible = false;
    }

    this.fx.reset();
    this.vfx.clear();
    this.hudEmitAccum = 1;
    this.emitHud();
  }

  private respawnPlayerImmediate(): void {
    const base = this.getFriendlyBasePos();
    const inwardZ = this.playerTeam === 'blue' ? -48 : 48;
    this.playerPos.set(base.x, base.y + 5.5, base.z + inwardZ);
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
    this.boostExhausted = false;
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
    _e1.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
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
      this.pushFeed('机体过热中，暂时无法执行形态变形（可按 Q 紧急散热）', 'red', 'team');
      this.emitHud();
      return;
    }
    if (this.transformCooldown > 0 || this.transformPhase !== 'idle') return;
    this.audio.unlock();
    const nextForm: UnitForm = this.form === 'mecha' ? 'ship' : 'mecha';
    const role = UNIT_ROLE_MAP[this.chassisId];
    const stats = UNIT_STATS_BASE[this.chassisId];
    // Begin visual morph immediately, while flightForm stays aligned with server's entering-phase duration
    this.form = nextForm;
    this.pendingTransformTarget = nextForm;
    this.pendingTransformUntil = performance.now() + 1200;
    this.transformPhase = 'entering';
    this.transformTimer = stats.transformDuration;
    this.transformCooldown = stats.transformCooldown;
    const heatAdd = role === 'skirmisher' || role === 'melee' ? 8 : 14;
    this.lastCut = undefined;
    if (!(role === 'melee' && this.skillActiveTimer > 0))
      this.chassisHeat = Math.min(100, this.chassisHeat + heatAdd * STARLIGHT_MECHA_MODULES[this.moduleId].heatGenMult);
    if (this.chassisHeat >= 100) this.chassisOverheated = true;
    this.net.sendTransform(nextForm);
    this.arsenal.transform(nextForm === 'ship');
    this.audio.playTransform(nextForm === 'ship');
    this.emitHud();
  }

  public activateSkill(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0 || this.shopOpen) return;
    const spec = getUnitSpec(this.chassisId);
    const skill = spec.skill;
    if (this.skillActiveTimer > 0) return;
    if (this.skillCharge < 100 || this.skillCooldown > 0) {
      this.pushFeed(
        this.skillCooldown > 0
          ? `技能冷却中（剩余 ${this.skillCooldown.toFixed(1)} 秒）`
          : `技能充能中（${Math.round(this.skillCharge)}%），参与战斗、占点或维修可加速充能`,
        'cyan',
      );
      this.emitHud();
      return;
    }

    this.audio.unlock();
    this.awaitingSkillUntil = performance.now() + 800;
    this.skillActiveTimer = skill.durationSec;
    this.skillActiveKind = skill.kind;
    this.skillEffectTick = 0;
    this.audio.playSkillCast(skill.kind);
    this.killBanner = `技能发动：${skill.name} [${skill.tag}]`;
    this.killBannerTimer = 2.6;
    this.spectacle.cast(this.playerPos);
    this.fx.burst(this.playerPos, skill.colorHex, 10);
    if (skill.kind === 'orbital') {
      this.orbitalBeamGroup.visible = true;
    }

    // Server computes all authoritative skill damage/heal/relay/shield/scan effects from server position
    this.net.sendUseSkill();
    this.emitHud();
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
    if (this.cameraMode === 'third') this.resetChaseCamera();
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
    this.net.send({ type: 'recall' });
  }

  public useGate(): void {
    if (this.phase === 'playing' && this.respawnTimer <= 0) this.net.send({ type: 'gate' });
  }

  public warpToBlueBase(): void {
    this.warpToFriendlyBase();
  }

  public purchaseOrEquipUnit(targetId: UnitChassisId): { ok: boolean; message: string } {
    this.audio.unlock();
    const spec = getUnitSpec(targetId);
    const inBase =
      this.respawnTimer > 0 ||
      this.playerPos.distanceTo(this.getFriendlyBasePos()) <= FRONTIER.berth;

    if (!inBase) {
      return { ok: false, message: `请先返回${this.getFriendlyBaseName()}再购置/更换战甲战舰` };
    }

    const alreadyOwned = this.ownedUnits.includes(targetId);
    if (!alreadyOwned && this.credits < spec.cost) {
      return { ok: false, message: `积分不足，还差 ${spec.cost - this.credits} 积分` };
    }
    if (this.pendingUnitId && performance.now() < this.pendingUnitUntil)
      return { ok: false, message: '换装确认中' };
    this.pendingUnitId = targetId;
    this.pendingUnitUntil = performance.now() + 2400;
    this.net.sendUnitSelect(targetId, this.moduleId);
    return { ok: true, message: `已请求换装 ${spec.code}` };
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

  public triggerEmergencyVent(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0 || !this.lastKnownAlive) return;
    this.audio.unlock();
    if (this.ventCooldown <= 0 && (this.weaponHeat > 8 || this.chassisHeat > 10)) {
      this.arsenal.cool();
      this.pendingVent = true;
      this.ventCooldown = VENT_COOLDOWN_SEC;
      this.emitHud();
    }
  }

  public triggerReload(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0 || !this.lastKnownAlive) return;
    this.audio.unlock();
    const nowTime = this.simSnap?.matchTime ?? this.elapsed;
    if (this.reloadingUntil > nowTime) return;
    if (this.ammo >= this.maxAmmo ||
        (this.chassisId === 'zephyr-rx07' && this.flightForm === 'mecha' && this.skillActiveTimer > 0)) return;
    const wpn = STARLIGHT_WEAPONS[this.chassisId];
    this.reloadingUntil = nowTime + wpn.reloadSec;
    this.pendingReloadUntilPerf = performance.now() + 380;
    this.net.sendReload();
    this.emitHud();
  }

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
      this.triggerEmergencyVent();
    } else if (code === 'KeyR') {
      this.triggerReload();
    } else if (code === 'KeyX') {
      this.toggleForm();
    } else if (code === 'KeyF') {
      this.activateSkill();
    } else if (code === 'KeyV') {
      this.toggleCameraMode();
    } else if (code === 'KeyM') {
      this.toggleMute();
    } else if (code === 'KeyJ') {
      this.useGate();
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
      // Guard against browser/iframe pointer-lock transition mouse spikes
      if (
        performance.now() < this.pointerLockGraceUntil &&
        (Math.abs(e.movementX) > 220 || Math.abs(e.movementY) > 220)
      ) {
        return;
      }
      const clampedX = THREE.MathUtils.clamp(e.movementX, -110, 110);
      const clampedY = THREE.MathUtils.clamp(e.movementY, -110, 110);
      this.playerYaw -= clampedX * sens;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - clampedY * sens,
        -1.15,
        1.15,
      );
    } else if (this.dragging) {
      const dx = THREE.MathUtils.clamp(e.clientX - this.lastPointerX, -110, 110);
      const dy = THREE.MathUtils.clamp(e.clientY - this.lastPointerY, -110, 110);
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
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked && !this.pointerLocked) {
      this.pointerLockGraceUntil = performance.now() + 90;
    }
    this.pointerLocked = locked;
    if (!this.pointerLocked) {
      this.firing = false;
      this.dragging = false;
    }
    this.emitHud();
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('blur', this.resetInput);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    const dom = this.renderer.domElement;
    dom.addEventListener('mousedown', this.handleMouseDown);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private pushFeed(
    text: string,
    accent: KillFeedItem['accent'],
    scope: KillFeedItem['scope'] = 'team',
  ): void {
    this.killFeed = [{ id: this.feedSeq++, text, accent, scope }, ...this.killFeed].slice(0, 12);
  }

  private spawnBurst(pos: THREE.Vector3, colorHex: number, maxScale: number, maxAge = 0.45): void {
    this.fx.burst(pos, colorHex, maxScale);
    this.vfx.spawnBurst(pos, colorHex, maxScale, maxAge);
  }

  private spawnBeamStreak(
    start: THREE.Vector3,
    end: THREE.Vector3,
    colorHex: number,
    radius = 0.22,
    maxAge = 0.095,
  ): void {
    this.vfx.spawnBeamStreak(start, end, colorHex, radius, maxAge);
  }

  private spawnDebris(origin: THREE.Vector3, glowHex: number, count = 10): void {
    this.vfx.spawnDebris(origin, glowHex, count);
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
    slot.life = ownerIsPlayer ? activeWeapon(this.chassisId,this.flightForm).maxRange / speed : 1.95;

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

  private flightInput(): FlightInput {
    return {
      moveX: this.latestInputMove.x, moveY: this.latestInputMove.y, moveZ: this.latestInputMove.z,
      yaw: this.playerYaw, pitch: this.playerPitch, boost: this.wasBoosting,
      form: this.flightForm, unitId: this.chassisId, moduleId: this.moduleId,
      overdrive: this.skillActiveTimer > 0 && this.skillActiveKind === 'berserk',
    };
  }

  private sendMotion(input: FlightInput): void {
    const dt = THREE.MathUtils.clamp(this.netStateAccum, 0.008, 0.12);
    this.netStateAccum = 0;
    const seq = ++this.inputSeq;
    const { moveX, moveY, moveZ, yaw, pitch, boost } = input;
    this.predictedHistory.push({ seq, dt, input });
    if (this.predictedHistory.length > 48) this.predictedHistory.shift();
    if (this.pendingVent) this.ventAckSeq = seq;
    this.net.sendInput({
      seq, dt, moveX, moveY, moveZ, yaw, pitch, boost,
      fire: this.firing || this.touchFire, vent: this.pendingVent,
    });
    this.pendingVent = false;
  }

  /** Authoritative physics solid world matching server simCombat.ts 1:1 (no client-only extraSpheres). */
  private physicsContactWorld(): ContactWorld {
    return {
      shuttles: this.simSnap?.shuttles,
      relays: this.simSnap?.relays,
      activeEvent: this.simSnap?.activeEvent,
      players: this.simSnap?.players,
      aiUnits: this.simSnap?.aiUnits,
    };
  }

  /** Camera obstruction solid world including client-only visual destructible buoys/cover. */
  private cameraContactWorld(): ContactWorld {
    const structs = this.arena.destructibles;
    let activeCount = 0;
    for (let i = 0; i < structs.length; i++) {
      const s = structs[i];
      if (!s.alive) continue;
      let slot = this.destructibleSolidScratch[activeCount];
      if (!slot) {
        slot = { x: s.position.x, y: s.position.y, z: s.position.z, r: s.radius };
        this.destructibleSolidScratch[activeCount] = slot;
      } else {
        slot.x = s.position.x;
        slot.y = s.position.y;
        slot.z = s.position.z;
        slot.r = s.radius;
      }
      activeCount++;
    }
    this.destructibleSolidScratch.length = activeCount;

    return {
      shuttles: this.simSnap?.shuttles, relays: this.simSnap?.relays,
      activeEvent: this.simSnap?.activeEvent, extraSpheres: this.destructibleSolidScratch,
      players: this.simSnap?.players, aiUnits: this.simSnap?.aiUnits,
    };
  }

  private updatePlayer(dt: number): void {
    const spec = getUnitSpec(this.chassisId);
    const mod = FORM_MODIFIERS[this.flightForm];

    // Smooth dual-form morph progress
    const targetMorph = this.form === 'ship' ? 1 : 0;
    this.morphT = THREE.MathUtils.damp(this.morphT, targetMorph, 7.5, dt);

    // Only the authoritative snapshot can end an online respawn countdown.
    if (this.simSnap && !this.lastKnownAlive) {
      this.playerRig.root.visible = false;
      this.wasBoosting = false;
      this.latestInputMove.x = this.latestInputMove.y = this.latestInputMove.z = 0;
      return;
    }
    // Handle respawn timer
    if (this.respawnTimer > 0) {
      this.respawnTimer = Math.max(0, this.respawnTimer - dt);
      if (this.respawnTimer === 0) {
        this.respawnPlayerImmediate();
        this.pushFeed(`已从${this.getFriendlyBaseName()}重新整备出击`, 'cyan', 'team');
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

    const berserkActive = this.skillActiveTimer > 0 && this.skillActiveKind === 'berserk';
    const rage = berserkActive && this.chassisId === 'zephyr-rx07';
    if (rage) {
      this.weaponHeat = this.chassisHeat = 0;
      this.overheated = this.chassisOverheated = false;
    }
    this.boostExhausted = boostLocked(this.energy, this.boostExhausted, berserkActive);

    if (!this.shopOpen && this.phase === 'playing') {
      if (this.keys.has('KeyW')) moveFwd += 1;
      if (this.keys.has('KeyS')) moveFwd -= 1;
      if (this.keys.has('KeyD')) moveRight += 1;
      if (this.keys.has('KeyA')) moveRight -= 1;
      moveFwd += this.touchMoveY;
      moveRight += this.touchMoveX;

      if (this.keys.has('Space') || this.touchAscend) moveUp += 1;
      if (this.keys.has('KeyC') || this.touchDescend) moveUp -= 1;

      const boostPressed =
        this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost;
      wantBoost = boostPressed && !this.boostExhausted && !this.chassisOverheated;
    }

    // Record pure client movement intent for 30Hz server-authoritative input streaming
    this.latestInputMove.x = THREE.MathUtils.clamp(moveRight, -1, 1);
    this.latestInputMove.z = THREE.MathUtils.clamp(moveFwd, -1, 1);
    this.latestInputMove.y = THREE.MathUtils.clamp(moveUp, -1, 1);

    // Update transform lifecycle & repair cooldown (matches server entering->active->exiting timing)
    this.transformCooldown = Math.max(0, this.transformCooldown - dt);
    this.repairCooldown = Math.max(0, this.repairCooldown - dt);
    if (this.transformPhase === 'entering') {
      this.transformTimer -= dt;
      if (this.transformTimer <= 0) {
        this.flightForm = this.pendingTransformTarget ?? this.form;
        this.transformPhase = 'active';
        this.transformTimer = 0.25;
      }
    } else if (this.transformPhase === 'active') {
      this.transformTimer -= dt;
      if (this.transformTimer <= 0) {
        this.transformPhase = 'exiting';
        this.transformTimer = 0.2;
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

    // Energy management for Shift starlight warp afterburner
    this.energy = flightEnergy(this.energy,this.chassisId,this.flightForm,wantBoost,isThrusting,berserkActive,dt);

    // Compute camera-aligned 3D basis vectors
    _e1.set(this.playerPitch, this.playerYaw, 0, 'YXZ');
    _q1.setFromEuler(_e1);
    _vForward.set(0, 0, -1).applyQuaternion(_q1).normalize();
    _vRight.set(1, 0, 0).applyQuaternion(_q1).normalize();

    const moduleSpec = STARLIGHT_MECHA_MODULES[this.moduleId];
    const cruiseMax = spec.baseSpeed * mod.speedMult * moduleSpec.speedMult * driveSpeed(this.chassisId, berserkActive);
    const input = this.flightInput();
    if (this.phase === 'playing') {
      // Flush partial packet on discrete control changes or sharp heading turns to keep server integration locked
      const prev = this.pendingMotion;
      if (
        prev &&
        this.netStateAccum >= 0.008 &&
        (prev.boost !== input.boost ||
          prev.form !== input.form ||
          Math.abs(prev.moveX - input.moveX) +
            Math.abs(prev.moveY - input.moveY) +
            Math.abs(prev.moveZ - input.moveZ) >=
            0.5 ||
          Math.abs(prev.yaw - input.yaw) + Math.abs(prev.pitch - input.pitch) >= 0.09)
      ) {
        this.sendMotion(prev);
      }
      this.pendingMotion = input;
      this.netStateAccum += dt;
      if (this.netStateAccum >= 1 / 30 - 1e-6) this.sendMotion(input);
    }
    this.motionDelta.copy(this.playerPos);
    this.motionCorrection.copy(this.reconcileError).multiplyScalar(1 - Math.exp(-8 * dt)).clampLength(0, 18 * dt);
    this.reconcileError.sub(this.motionCorrection);
    const physWorld = this.physicsContactWorld();
    advanceFlight(this.playerPos, this.playerVel, dt, input, physWorld, this.net.playerId, this.motionCorrection);
    const curSpeed = this.playerVel.length();

    // Follow actual displacement, including slides and corrections. Only the
    // camera offset should lag, never the moving pilot's world-space origin.
    this.motionDelta.subVectors(this.playerPos, this.motionDelta);
    this.camCurrentPos.add(this.motionDelta);
    this.camCurrentLook.add(this.motionDelta);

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
      (this.firing || this.touchFire) && !this.shopOpen && !this.overheated,
    );

    // Shield regeneration + Friendly Base Hangar repair (offline fallback only; online uses server authority)
    if (!this.simSnap) {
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

      // Clip the final smoothed segment against visual+authoritative obstacles.
      const camWorld = this.cameraContactWorld();
      this.camCurrentPos.lerp(_vCamTarget, 1 - Math.exp(-16 * dt));
      resolveCameraObstruction(this.playerPos, this.camCurrentPos, _vCamResolved, 0.85, 3.6, camWorld);
      this.camCurrentPos.copy(_vCamResolved);
      // Hysteresis avoids flickering between hull and unobstructed view when backed against a wall.
      const clearance = unitRadius(input) + (this.playerRig.root.visible ? 0.25 : 0.7);
      this.playerRig.root.visible = this.camCurrentPos.distanceToSquared(this.playerPos) > clearance ** 2;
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
    if (!this.simSnap) this.ventCooldown = Math.max(0, this.ventCooldown - dt);
    this.heatCoolDelay = Math.max(0, this.heatCoolDelay - dt);
    if (this.overheated) {
      this.weaponHeat = Math.max(0, this.weaponHeat - dt * 32 * coolFactor);
      if (this.weaponHeat <= 16) {
        this.overheated = false;
      }
    } else if (this.heatCoolDelay <= 0) {
      this.weaponHeat = Math.max(0, this.weaponHeat - dt * 46 * coolFactor);
    }

    // Chassis heat rises during Shift boost or high-speed ship cruise; matches simCombat.ts rates 1:1
    if (rage) {
      this.chassisHeat = 0;
    } else if (wantBoost) {
      this.chassisHeat = Math.min(100, this.chassisHeat + dt * 23 * moduleSpec.heatGenMult);
      if (this.chassisHeat >= 100 && !this.chassisOverheated) {
        this.chassisOverheated = true;
        this.pushFeed('机体核心过热！推进器与变形暂锁，按 Q 散热', 'red', 'team');
      }
    } else {
      if (this.flightForm === 'ship' && curSpeed > spec.baseSpeed * 1.35) {
        this.chassisHeat = Math.min(100, this.chassisHeat + dt * 4.5 * moduleSpec.heatGenMult);
      }
      const chassisCoolRate = (this.chassisOverheated ? 19 : 13) * coolFactor * moduleSpec.coolingMult;
      this.chassisHeat = Math.max(0, this.chassisHeat - dt * chassisCoolRate);
      if (this.chassisOverheated && this.chassisHeat <= 36) {
        this.chassisOverheated = false;
      }
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const simTime = this.simSnap?.matchTime ?? this.elapsed;
    const isReloading = this.reloadingUntil > simTime;
    const wantsFire =
      (this.firing || this.touchFire) && !this.shopOpen && this.phase === 'playing';
    const ammoBefore = rage && this.flightForm === 'mecha' ? this.maxAmmo : this.ammo - this.pendingShots.size;
    if (wantsFire && ammoBefore > 0 && !this.overheated && !isReloading && this.fireCooldown <= 0) {
      const wpnSpec = activeWeapon(this.chassisId,this.flightForm);
      const blade = this.chassisId === 'zephyr-rx07' && this.flightForm === 'mecha';
      const cut = blade ? nextCut(this.lastCut, this.elapsed - this.cutStarted) : 0;
      const reach = rage && blade ? RAGE.reach : wpnSpec.maxRange;
      if (blade) {
        this.cutStarted = this.elapsed;
        this.lastCut = cut;
        this.playerRig.strike?.(cut, this.elapsed, rage);
      }
      this.fireCooldown = blade ? cutDuration(cut, rage) : shotInterval(wpnSpec, this.flightForm, berserkActive, ammoBefore);
      const dmg = wpnSpec.damage * mod.damageMult * (rage ? RAGE.damage : berserkActive ? 1.25 : 1)
        * (blade ? CUTS[cut].damage : 1);
      const spread = spec.spreadRad * mod.spreadMult;
      this.shotCounter += 1;

      // Compute crosshair convergence point & verified server targetHint (eliminates 3rd-person parallax misses)
      const camDir = this.camera.getWorldDirection(_vLookAt);
      const enemyTeam = this.getEnemyTeam();
      let aimDist = wpnSpec.maxRange;
      let lockedPoint: THREE.Vector3 | null = null;
      let targetHintId: string | undefined;
      let targetHintKind: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node' | undefined;

      const checkConvergence = (
        wx: number,
        wy: number,
        wz: number,
        hitR: number,
        hintKind?: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node',
        hintId?: string,
      ) => {
        _v2.set(wx - this.camera.position.x, wy - this.camera.position.y, wz - this.camera.position.z);
        const along = _v2.dot(camDir);
        if (along > 5 && along < aimDist) {
          const perpSq = _v2.lengthSq() - along * along;
          if (perpSq < hitR * hitR) {
            aimDist = along;
            if (hintKind && hintId) {
              targetHintKind = hintKind;
              targetHintId = hintId;
              lockedPoint = _vLockedPoint.set(wx, wy, wz);
            } else {
              targetHintKind = undefined;
              targetHintId = undefined;
              lockedPoint = _vLockedPoint.set(wx, wy, wz);
            }
          }
        }
      };

      for (const ai of this.convoy.getAiHitTargets()) {
        if (ai.team !== enemyTeam) continue;
        checkConvergence(ai.pos.x, ai.pos.y, ai.pos.z, ai.radius + 5.2, 'ai', ai.id);
      }
      for (const rp of this.convoy.getRemoteHitTargets()) {
        if (rp.team !== enemyTeam) continue;
        checkConvergence(rp.pos.x, rp.pos.y, rp.pos.z, rp.radius + 4.8, 'player', rp.id);
      }
      for (const sh of this.convoy.getShuttleHitTargets()) {
        if (sh.team !== enemyTeam) continue;
        checkConvergence(sh.pos.x, sh.pos.y, sh.pos.z, sh.radius + 5.5, 'shuttle', sh.id);
      }
      for (const pt of this.points) {
        if (pt.owner !== enemyTeam) continue;
        checkConvergence(pt.position.x, pt.position.y, pt.position.z, 26, 'station', pt.id);
      }
      if (this.simSnap) {
        for (const b of this.simSnap.batteries) {
          if (b.hp && b.team === enemyTeam) checkConvergence(b.position.x,b.position.y,b.position.z,batteryRadius(b.id),'relay',b.id);
        }
        for (const rl of this.simSnap.relays) {
          if (rl.team === this.playerTeam) continue;
          checkConvergence(rl.position.x, rl.position.y, rl.position.z, 11, 'relay', rl.id);
        }
        if (
          this.simSnap.activeEvent &&
          this.simSnap.activeEvent.kind === 'meteor_fall' &&
          this.simSnap.activeEvent.phase === 'active'
        ) {
          const ep = this.simSnap.activeEvent.position;
          checkConvergence(ep.x, ep.y, ep.z, 22, 'event_node', this.simSnap.activeEvent.id);
        }
      }
      for (let sIdx = 0; sIdx < this.arena.destructibles.length; sIdx++) {
        const s = this.arena.destructibles[sIdx];
        if (!s.alive || (s.team !== 'neutral' && s.team === this.playerTeam)) continue;
        if (s.kind === 'sentry_turret') continue;
        checkConvergence(s.position.x, s.position.y, s.position.z, s.radius + 2.4);
      }

      // Preserve the crosshair offset for precision shots. Snapping the ray
      // to a hinted centre would make every distant hit count as focused.
      const precisionAim = this.chassisId === 'valkyrie-vx42' && this.form === 'mecha' &&
        lockedPoint && this.playerPos.distanceTo(lockedPoint) >= traits.focusRange;
      if (lockedPoint && !precisionAim) {
        _v1.copy(lockedPoint);
      } else {
        _v1.copy(this.camera.position).addScaledVector(camDir, aimDist);
      }
      this.playerRig.root.updateMatrixWorld(true);

      // Submit authoritative fire_shot intent (server computes ray-sphere hit, damage, ammo, heat & credits)
      const shotDir = blade ? _v3.copy(_vForward) : _v3.copy(_v1).sub(this.playerPos).normalize();
      if (blade) {
        targetHintId = undefined;
        targetHintKind = undefined;
      }
      this.pendingShots.add(++this.shotSeq);
      this.net.sendFireShot({
        shotSeq: this.shotSeq,
        weaponId: wpnSpec.weaponId,
        inputSeq: this.inputSeq,
        aimDir: { x: shotDir.x, y: shotDir.y, z: shotDir.z },
        targetHintId,
        targetHintKind,
      });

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
          const beamEnd = _v2.clone().addScaledVector(_v3, Math.min(aimDist, wpnSpec.maxRange));
          this.spawnBeamStreak(_v2, beamEnd, drawBeamColor, kind === 'prism' ? 0.105 : 0.095, 0.085);
        }
      };

      const style = spec.weaponStyle;
      let isBladeWaveShot = false;
      let flashColor = 0x7cdfff;

      if (style === 'blade_smg') {
        const node = this.altMuzzle ? this.playerRig.muzzleLeft : this.playerRig.muzzleRight;
        this.altMuzzle = !this.altMuzzle;
        if (blade) {
          isBladeWaveShot = true;
          flashColor = rage ? 0xffaf39 : cut === 3 ? 0xc6fbff : 0x5efce8;
          (cut === 1 ? this.playerRig.muzzleLeft : this.playerRig.muzzleRight).getWorldPosition(_v2);
          this.vfx.slash(this.playerPos, _vForward, cut, flashColor, reach, rage);
          // Local scenery uses the same cone instead of spawning an unbounded bolt.
          for (const item of this.arena.destructibles) {
            if (!item.alive || item.team === this.playerTeam) continue;
            _v3.copy(item.position).sub(this.playerPos);
            if (_v3.length() <= reach && _v3.normalize().dot(_vForward) >= traits.bladeCos) {
              this.damageStructure(item,dmg,true);
              break;
            }
          }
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
      } else if (style === 'rail_carbine') {
        flashColor = berserkActive ? 0x67e8f9 : 0x22d3ee;
        const arcPulse = (wpnSpec.ammoCapacity - ammoBefore + 1) % 3 === 0;
        if (this.form === 'ship' || arcPulse) {
          fireFromNode(
            this.playerRig.muzzleRight,
            'prism',
            dmg * (this.form === 'ship' ? 0.62 : 0.78),
            spec.projectileSpeed,
            0x22d3ee,
          );
          fireFromNode(
            this.playerRig.muzzleLeft,
            'bolt',
            dmg * (this.form === 'ship' ? 0.58 : 0.42),
            spec.projectileSpeed * 1.04,
            arcPulse ? 0x38bdf8 : undefined,
          );
        } else {
          const node = this.altMuzzle ? this.playerRig.muzzleLeft : this.playerRig.muzzleRight;
          this.altMuzzle = !this.altMuzzle;
          fireFromNode(node, 'bolt', dmg, spec.projectileSpeed, 0x22d3ee);
        }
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
      this.cameraRecoil = Math.min(1, this.cameraRecoil + (blade ? 0.12 : style === 'gatling_shield' ? 0.35 : 0.36));

      const heatGain = rage ? 0 : wpnSpec.heatPerShot * moduleSpec.heatGenMult;
      this.weaponHeat = Math.min(100, this.weaponHeat + heatGain);
      this.heatCoolDelay = 0.28;
      if (this.weaponHeat >= 100) {
        this.overheated = true;
        this.pushFeed('武器过热强制冷却中，可按 Q 紧急散热或停火控温', 'red');
      }
      this.audio.playWeaponFire(this.form, style, isBladeWaveShot);
    }

    this.arsenal.updateHeat(
      dt,
      wantsFire && !this.overheated,
      wantBoost,
      this.weaponHeat,
      this.overheated,
      rage,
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

    if (this.skillActiveKind === 'orbital') {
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

  private damageStructure(s: DestructibleStructureNode, rawDmg: number, fromPlayer: boolean): void {
    if (!s.alive || s.kind === 'sentry_turret') return;
    s.hp -= rawDmg;
    s.hitFlash = 1;
    if (fromPlayer) {
      this.hitFlash = 0.78;
      this.hitKind = 'normal';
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
        if (s.kind === 'supply_buoy') {
          this.hp = Math.min(this.maxHp, this.hp + 40);
          this.shield = Math.min(this.maxShield, this.shield + 75);
          this.energy = Math.min(this.maxEnergy, this.energy + 60);
          this.killBanner = `摧毁中立补给仓 · 装甲护盾能量补给`;
          this.pushFeed(
            `${this.playerName} 摧毁「${s.name}」获得补给 (${s.respawnDuration}秒后重新刷新)`,
            'gold',
          );
        } else {
          this.shield = Math.min(this.maxShield, this.shield + 25);
          this.killBanner = `摧毁浮空设施「${s.name}」`;
          this.pushFeed(`${this.playerName} 摧毁了浮空设施「${s.name}」`, 'gold');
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
      // Both online and local rooms simulate the same lock, occlusion and damage.
      const state = this.simSnap?.batteries.find(b => b.id === s.id);
      const id = state?.lockId;
      const target = id && (id === this.net.playerId ? this.playerPos :
        this.convoy.getRenderedAiPosition(id) ?? this.convoy.getRenderedRemotePosition(id) ??
        this.simSnap?.players.find(p => p.id===id)?.position ?? this.simSnap?.aiUnits.find(u => u.id===id)?.position);
      s.fireCooldown = target ? 1 : 0;
      if (target) {
        s.spinPart.rotation.order = 'YXZ';
        s.spinPart.lookAt(target.x, target.y, target.z);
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

      // Damage interactive floating destructible structures (supply pods, turrets, orbital cover)
      for (let sIdx = 0; sIdx < this.arena.destructibles.length; sIdx++) {
        const s = this.arena.destructibles[sIdx];
        if (!s.alive) continue;
        if (s.team !== 'neutral' && s.team === p.team) continue;
        const r = s.radius + p.hitRadius;
        if (p.pos.distanceToSquared(s.position) < r * r) {
          if (p.damage > 0) {
            this.damageStructure(s, p.damage, p.ownerIsPlayer);
          }
          this.arsenal.stamp(p);
          this.spawnBurst(p.pos, p.tint, 2.2, 0.22);
          if (!p.pierce) {
            p.active = false;
            p.mesh.visible = false;
          }
          break;
        }
      }
      if (!p.active || !p.ownerIsPlayer) continue;

      let hitVisual = false;
      for (const ai of this.convoy.getAiHitTargets()) {
        if (ai.team === p.team) continue;
        const r = ai.radius + p.hitRadius;
        if (p.pos.distanceToSquared(ai.pos) < r * r) {
          this.arsenal.stamp(p, true);
          this.spawnBurst(p.pos, p.tint, 2.4, 0.22);
          p.active = false;
          p.mesh.visible = false;
          hitVisual = true;
          break;
        }
      }
      if (hitVisual) continue;

      for (const sh of this.convoy.getShuttleHitTargets()) {
        if (sh.team === p.team) continue;
        const r = sh.radius + p.hitRadius;
        if (p.pos.distanceToSquared(sh.pos) < r * r) {
          this.spawnBurst(p.pos, 0xfbbf24, 2.8, 0.24);
          p.active = false;
          p.mesh.visible = false;
          hitVisual = true;
          break;
        }
      }
      if (hitVisual) continue;

      for (const rp of this.convoy.getRemoteHitTargets()) {
        if (rp.team === p.team) continue;
        const r = rp.radius + p.hitRadius;
        if (p.pos.distanceToSquared(rp.pos) < r * r) {
          this.spawnBurst(p.pos, p.tint, 2.5, 0.22);
          p.active = false;
          p.mesh.visible = false;
          break;
        }
      }
    }
  }

  // VFX lifecycle delegated to StarlightVfxPool.

  private updateControlPoints(_dt: number): void {
    if (this.phase !== 'playing' || !this.simSnap) return;

    // Derive displayed station unit counts directly from authoritative server players & tactical AI
    for (const pt of this.points) {
      let blueCount = 0;
      let redCount = 0;
      for (const p of this.simSnap.players) {
        if (!p.connected || !p.alive) continue;
        const d = Math.hypot(
          p.position.x - pt.position.x,
          p.position.y - pt.position.y,
          p.position.z - pt.position.z,
        );
        if (d <= pt.captureRadius) {
          if (p.team === 'blue') blueCount += 1;
          else redCount += 1;
        }
      }
      for (const ai of this.simSnap.aiUnits ?? []) {
        if (!ai.alive) continue;
        const d = Math.hypot(
          ai.position.x - pt.position.x,
          ai.position.y - pt.position.y,
          ai.position.z - pt.position.z,
        );
        if (d <= pt.captureRadius) {
          if (ai.team === 'blue') blueCount += 1;
          else redCount += 1;
        }
      }
      pt.blueCount = blueCount;
      pt.redCount = redCount;
    }
  }

  private getHudProjectionInput() {
    return {
      camera: this.camera,
      playerPos: this.playerPos,
      playerYaw: this.playerYaw,
      playerTeam: this.playerTeam,
      localPlayerId: this.net.playerId,
      moduleId: this.moduleId,
      inEmpStorm: this.inEmpStorm,
      elapsed: this.elapsed,
      points: this.points,
      arena: this.arena,
      friendlyBasePos: this.getFriendlyBasePos(),
      simSnap: this.simSnap,
      getShuttleVisualPos: (id: string) => this.convoy.getRenderedShuttlePosition(id),
      getAiVisualPos: (id: string) => this.convoy.getRenderedAiPosition(id),
      getRemoteVisualPos: (id: string) => this.convoy.getRenderedRemotePosition(id),
      viewportWidth: this.viewportSync.width || this.container.clientWidth || window.innerWidth || 1366,
      viewportHeight: this.viewportSync.height || this.container.clientHeight || window.innerHeight || 768,
    };
  }

  private buildProjectedMarkers(): ProjectedMarker[] {
    return projectHudMarkers(this.getHudProjectionInput());
  }

  private buildRadarBlips(): RadarBlip[] {
    const input = this.getHudProjectionInput();
    const status = this.net.getStatus();
    if (status !== 'local_fallback' && (status !== 'online' || this.net.snapshotAgeMs > 500)) {
      input.simSnap = null;
    }
    return projectRadarBlips(input);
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
    const wantBoost = this.wasBoosting && !this.shopOpen && this.lastKnownAlive;

    let propulsionState: StarlightHudSnapshot['propulsionState'] = 'drift';
    if (wantBoost) propulsionState = 'afterburner';
    else if (this.propulsionSpool > 0.72) propulsionState = 'cruise';
    else if (this.propulsionSpool > 0.14) propulsionState = 'spooling';

    let blueAliveTroopers = 0;
    let redAliveTroopers = 0;
    let blueAliveAces = 0;
    let redAliveAces = 0;
    let spottedEnemyCount = 0;
    const hudProjInput = this.getHudProjectionInput();
    for (const ai of snap?.aiUnits ?? []) {
      if (!ai.alive) continue;
      const isTrooper = ai.unitClass ? ai.unitClass === 'npc_trooper' : ai.archetype === 'patrol';
      if (ai.team === 'blue') {
        if (isTrooper) blueAliveTroopers++;
        else blueAliveAces++;
      } else {
        if (isTrooper) redAliveTroopers++;
        else redAliveAces++;
      }
      if (ai.team !== this.playerTeam) {
        const spUntil = (this.playerTeam === 'blue' ? ai.spottedByBlueUntil : ai.spottedByRedUntil) ?? 0;
        if (checkEnemyDetected(hudProjInput, ai.position, spUntil, ai.markedUntil ?? 0)) spottedEnemyCount++;
      }
    }
    for (const rp of snap?.players ?? []) {
      if (!rp.connected || !rp.alive || rp.team === this.playerTeam) continue;
      if (checkEnemyDetected(hudProjInput, rp.position, rp.spottedByEnemyUntil, rp.markedUntil)) {
        spottedEnemyCount++;
      }
    }

    const spec = getUnitSpec(this.chassisId);
    const skill = spec.skill;
    const friendlyFaction = snap ? snap.factions[this.playerTeam] : null;
    const onlinePlayers = snap ? snap.players.filter((p) => p.connected).length : 1;
    const nowTime = snap?.matchTime ?? this.elapsed;
    const reloadRemaining = Math.max(0, this.reloadingUntil - nowTime);
    const activeBroadcasts = (snap?.broadcasts ?? []).filter(
      (b) => b.teamScope === 'all' || b.teamScope === this.playerTeam,
    );
    const activeMission =
      (snap?.missions ?? []).find((m) => m.team === this.playerTeam && !m.completed) ?? null;

    this.onHudUpdate({
      joinError: this.joinError,
      guide: flightGuide(snap, this.net.playerId, this.playerPos, this.playerYaw),
      phase: this.phase,
      playerTeam: this.playerTeam,
      playerName: this.playerName,
      roomId: this.roomId,
      isHost: this.net.isHost,
      connectionStatus: this.connectionStatus,
      onlinePlayers,
      latencyMs: this.net.latencyMs,
      snapshotHz: this.net.snapshotHz,
      snapshotAgeMs: this.net.snapshotAgeMs,
      qualityTier: this.qualityTier,
      aiDifficulty: this.aiDifficulty,
      moduleId: this.moduleId,
      fps: this.currentFps,
      elapsedSec: snap?.matchTime ?? this.elapsed,
      timeRemainingSec: snap?.timeRemaining ?? STARLIGHT_MATCH_DEFAULTS.matchDurationSec,
      targetEnergy: snap?.targetEnergy ?? STARLIGHT_MATCH_DEFAULTS.targetEnergy,
      blueEnergy: snap?.factions.blue.bankedEnergy ?? 0,
      redEnergy: snap?.factions.red.bankedEnergy ?? 0,
      blueShuttlesDelivered: snap?.factions.blue.shuttlesDelivered ?? 0,
      redShuttlesDelivered: snap?.factions.red.shuttlesDelivered ?? 0,
      winReason: snap?.winReason ?? null,
      chassisId: this.chassisId,
      roleLabel: spec.role,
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
      ammo: this.ammo,
      maxAmmo: this.maxAmmo,
      reloading: reloadRemaining > 0,
      reloadRemaining: Math.ceil(reloadRemaining * 10) / 10,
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
      ventCooldown: Math.ceil(this.ventCooldown * 10) / 10,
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
      skillCharge: Math.round(this.skillCharge),
      skillCooldown: Number(this.skillCooldown.toFixed(1)),
      skillReady: this.skillCharge >= 100 && this.skillCooldown <= 0 && this.skillActiveTimer <= 0,
      skillActiveTimer: Number(this.skillActiveTimer.toFixed(1)),
      skillDuration: skill.durationSec,
      shuttles: snap?.shuttles ?? [],
      crates: snap?.crates ?? [],
      activeEvent: snap?.activeEvent ?? null,
      nextEventCountdown: snap?.nextEventCountdown ?? 0,
      factionUpgrades: friendlyFaction?.upgrades ?? [],
      pings: (snap?.pings ?? []).filter((p) => p.team === this.playerTeam),
      broadcasts: activeBroadcasts,
      activeMission,
      spottedEnemyCount,
      playersContribution: snap?.players ?? [],
      localPlayerId: this.net.playerId,
      credits: this.credits,
      totalScore: this.totalScore,
      totalKills: this.totalKills,
      trooperKills: this.trooperKills,
      aceKills: this.aceKills,
      structuresDestroyed: this.structuresDestroyed,
      structuresTotal: this.arena.destructibles.length,
      captures: this.captures,
      deaths: this.deaths,
      inFriendlyBase: this.respawnTimer > 0 || distToBase <= FRONTIER.berth,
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
      traitMessage: this.elapsed < this.traitUntil ? this.traitMessage : '',
      hitFlash: this.hitFlash,
      hitKind: this.hitFlash > 0.05 ? this.hitKind : null,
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
        this.rafId = requestAnimationFrame(cb);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    this.clock.update();
    // Only physics is capped. A slow client must not accumulate a timeline deficit
    // and periodically skip enemy poses to catch up with the server.
    const frameDelta = this.clock.getDelta();
    const dt = Math.min(0.05, frameDelta);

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
      if (this.hitFlash <= 0) this.hitKind = null;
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
      this.updateStructuresCombat(dt);
      this.updateProjectiles(dt);
      this.vfx.update(dt);
      this.updateControlPoints(dt);

      // Keep shadow frustum centered near player with light-space texel snapping (eliminates shadow shimmer while moving)
      const shadowTexel = (2 * 85) / 1024;
      const projR = Math.round(this.playerPos.dot(this.sunRight) / shadowTexel) * shadowTexel;
      const projU = Math.round(this.playerPos.dot(this.sunUp) / shadowTexel) * shadowTexel;
      const projF = Math.round(this.playerPos.dot(KEY_DIRECTION) / shadowTexel) * shadowTexel;
      _v1
        .set(0, 0, 0)
        .addScaledVector(this.sunRight, projR)
        .addScaledVector(this.sunUp, projU)
        .addScaledVector(KEY_DIRECTION, projF);
      this.sunLight.target.position.copy(_v1);
      this.sunLight.target.updateMatrixWorld();
      this.sunLight.position.copy(_v1).addScaledVector(KEY_DIRECTION, 180);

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
      this.frontier.update(dt, this.elapsed, this.simSnap, this.camera);
      this.convoy.syncAndAnimate(dt, this.elapsed, this.simSnap, this.net.playerId, this.camera.position, frameDelta);

      const spec = getUnitSpec(this.chassisId);
      const cockpit = this.cameraMode === 'first';
      // Reuse the interpolated rig positions, so support effects stay on their actual recipients.
      let count = 0;
      if (this.simSnap && (this.skillActiveKind === 'heal' || this.skillActiveKind === 'jam')) {
        for (const p of this.simSnap.players) {
          if (!p.alive || !p.connected || p.id === this.net.playerId) continue;
          const pos = this.convoy.getRenderedRemotePosition(p.id);
          if (!pos) continue;
          let entry = this.contacts[count++];
          if (!entry) {
            entry = {alive:true, pos, team:p.team, jamTimer:0};
            this.contacts.push(entry);
          }
          entry.pos = pos;
          entry.team = p.team;
          entry.jamTimer = p.markedUntil - this.simSnap.matchTime;
        }
      }
      this.contacts.length = count;
      this.spectacle.draw(
        this.skillActiveKind,
        spec,
        this.skillActiveTimer,
        this.playerPos,
        this.camera,
        this.contacts,
        this.orbitalBeamGroup,
        cockpit,
        this.playerTeam,
      );
      if (this.respawnTimer <= 0) this.arsenal.pilot(this.playerRig, this.camera, cockpit, spec.glowColor);
      if (!cockpit && this.lastCut !== undefined && this.respawnTimer <= 0 && this.morphT < 0.1) {
        this.bladeTrails.stroke(this.lightLines, this.playerRig, this.lastCut, this.cutStarted, this.elapsed, this.skillActiveTimer > 0);
      }
      for (const p of this.projectiles) if (p.active) this.arsenal.trace(p);
      this.arsenal.contacts(dt);
      this.lightLines.flush(this.renderer);
      this.renderer.render(this.scene, this.camera);
    }

    // Measure actual client FPS smoothly
    this.fpsFrames += 1;
    this.fpsAccum += frameDelta;
    if (this.fpsAccum >= 0.6) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }

    this.hudEmitAccum += frameDelta;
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
    this.viewportSync.dispose();
    this.net.dispose();
    cancelAnimationFrame(this.rafId);
    window.clearTimeout(this.rafId);

    window.removeEventListener('blur', this.resetInput);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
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
    this.vfx.dispose();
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
