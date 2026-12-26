import { FlightFx } from './flightFx';
import * as THREE from 'three';
import { KEY_DIRECTION } from './orbitalSky';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { StarlightAudio } from './starlightAudio';
import { buildStarlightArena, type StarlightArenaResult } from './starlightArena';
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
} from './starlightTypes';

const BEST_SCORE_STORAGE_KEY = 'saltline_starlight_guard_best_score_v1';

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

const ACE_CALLSIGNS_BLUE = ['蓝翼·天狼', '蓝翼·织女'];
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
}

interface ProjectileEntity {
  active: boolean;
  team: TeamId;
  ownerIsPlayer: boolean;
  ownerName: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  life: number;
  mesh: THREE.Mesh;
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
  private phase: MatchPhase = 'playing';
  private chassisId: UnitChassisId = 'aegis-mk1';
  private ownedUnits: UnitChassisId[] = ['aegis-mk1'];
  private form: UnitForm = 'mecha';
  private morphT = 0;
  private cameraMode: CameraMode = 'third';
  private playerRig!: TransformableUnitRig;
  private playerPos = new THREE.Vector3(0, 10, 152);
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
  private weaponHeat = 0;
  private overheated = false;
  private fireCooldown = 0;
  private recoil = 0;
  private altMuzzle = false;
  private propulsionSpool = 0;
  private respawnTimer = 0;
  private camCurrentPos = new THREE.Vector3(0, 14, 165);
  private camCurrentLook = new THREE.Vector3(0, 10, 130);

  // Scoring & stats
  private credits = 0;
  private totalScore = 0;
  private trooperKills = 0;
  private aceKills = 0;
  private captures = 0;
  private deaths = 0;
  private bestScore = 0;
  private hitFlash = 0;
  private damageFlash = 0;
  private killBanner: string | null = null;
  private killBannerTimer = 0;
  private killFeed: KillFeedItem[] = [];
  private feedSeq = 1;

  // Control points & AI entities
  private points: ControlPointRuntime[] = [];
  private aiUnits: AiUnitEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private bursts: BurstEffect[] = [];
  private projGeoBlue: THREE.CylinderGeometry;
  private projMatBlue: THREE.MeshBasicMaterial;
  private projMatRed: THREE.MeshBasicMaterial;
  private projMatRail: THREE.MeshBasicMaterial;
  private fx: FlightFx;
  private environment: THREE.WebGLRenderTarget;
  private muzzleLight = new THREE.PointLight(0x70dfff, 0, 9);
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
    this.scene.environmentIntensity = .38;
    this.scene.fog = new THREE.FogExp2(0x263657, 0.0026);

    // Mandatory studio environment map via PMREMGenerator
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.environment = pmrem.fromScene(studio, .04);
    this.scene.environment = this.environment.texture;
    studio.dispose();
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(68, w / Math.max(1, h), 0.35, 1300);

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

    // Textures & Orbital Arena
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createStarlightTextures(maxAniso);
    this.arena = buildStarlightArena(this.textures);
    this.scene.add(this.arena.group);

    // Shared projectile geometries/materials
    this.projGeoBlue = new THREE.CylinderGeometry(0.16, 0.16, 4.4, 6);
    this.projGeoBlue.rotateX(Math.PI / 2);
    this.projMatBlue = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
    this.projMatRed = new THREE.MeshBasicMaterial({ color: 0xff4965 });
    this.projMatRail = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    this.fx = new FlightFx(this.scene);
    this.muzzleGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.textures.flare, color: 0x7cdfff, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.muzzleGlow.scale.set(4.6, 3, 1);
    this.scene.add(this.muzzleLight, this.muzzleGlow);

    // Initialize projectile pool (120 slots, zero runtime allocation!)
    for (let i = 0; i < 120; i++) {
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
        mesh,
      });
    }

    // Initialize control points, player unit, and AI forces
    this.initControlPoints();
    this.buildPlayerRig(this.chassisId);
    this.spawnAiForces();
    this.resetMatch(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.clock.update();
    this.tick();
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
      blueCount: 0,
      redCount: 0,
    }));
  }

  private buildPlayerRig(chassisId: UnitChassisId): void {
    if (this.playerRig) {
      this.scene.remove(this.playerRig.root);
      // Geometry is cached across units. Materials belong to this rig.
      const old = new Set<THREE.Material>();
      this.playerRig.root.traverse(o => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) old.add(o.material);
      });
      old.forEach(m => m.dispose());
    }
    const spec = getUnitSpec(chassisId);
    this.playerRig = buildTransformableUnit(spec, 'blue', this.textures, true);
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
      };
      this.placeAtBase(entity, index);
      this.aiUnits.push(entity);
    };

    // 11 Blue Space Troopers + 2 Blue Ace Pilots
    for (let i = 0; i < 11; i++) {
      createAi(`blue-tr-${i}`, `蓝军太空兵-${i + 1}`, 'blue', 'trooper', 'aegis-mk1', i);
    }
    const blueAceChassis: UnitChassisId[] = ['zephyr-rx07', 'valkyrie-vx42'];
    ACE_CALLSIGNS_BLUE.forEach((name, idx) => {
      createAi(`blue-ace-${idx}`, name, 'blue', 'ace', blueAceChassis[idx % blueAceChassis.length], idx + 1);
    });

    // 12 Red Space Troopers + 3 Red Ace Pilots
    for (let i = 0; i < 12; i++) {
      createAi(`red-tr-${i}`, `红军太空兵-${i + 1}`, 'red', 'trooper', 'aegis-mk1', i);
    }
    const redAceChassis: UnitChassisId[] = ['zephyr-rx07', 'titan-tn99', 'valkyrie-vx42'];
    ACE_CALLSIGNS_RED.forEach((name, idx) => {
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
    entity.alive = true;
    entity.root.visible = true;
    entity.root.position.copy(entity.pos);
  }

  public resetMatch(initial = false): void {
    this.phase = 'playing';
    this.elapsed = 0;
    this.credits = 0;
    this.totalScore = 0;
    this.trooperKills = 0;
    this.aceKills = 0;
    this.captures = 0;
    this.deaths = 0;
    this.ownedUnits = ['aegis-mk1'];
    this.chassisId = 'aegis-mk1';
    this.form = 'mecha';
    this.morphT = 0;
    this.weaponHeat = 0;
    this.overheated = false;
    this.respawnTimer = 0;
    this.propulsionSpool = 0;
    this.hitFlash = 0;
    this.damageFlash = 0;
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
      pt.blueCount = 0;
      pt.redCount = 0;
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
    this.hudEmitAccum = 1;
    this.emitHud();
  }

  private respawnPlayerImmediate(): void {
    this.playerPos.set(
      this.arena.blueBasePos.x,
      this.arena.blueBasePos.y + 1.5,
      this.arena.blueBasePos.z - 14,
    );
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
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
    this.respawnTimer = 0;
    this.playerRig.root.visible = this.cameraMode === 'third';
    this.playerRig.root.position.copy(this.playerPos);
    this.resetChaseCamera();
  }

  private resetChaseCamera(): void {
    this.camCurrentPos.copy(this.playerPos);
    this.camCurrentPos.x += 2.25 * Math.min(1, this.camera.aspect);
    this.camCurrentPos.y += 3.04;
    this.camCurrentPos.z += 11.5 * Math.max(1, .84 / this.camera.aspect);
    this.camCurrentLook.set(this.playerPos.x, this.playerPos.y, this.playerPos.z - 58);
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
    this.audio.unlock();
    this.form = this.form === 'mecha' ? 'ship' : 'mecha';
    this.audio.playTransform(this.form === 'ship');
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

  public warpToBlueBase(): void {
    if (this.phase !== 'playing' || this.respawnTimer > 0) return;
    this.audio.unlock();
    this.playerPos.set(
      this.arena.blueBasePos.x,
      this.arena.blueBasePos.y + 2,
      this.arena.blueBasePos.z - 12,
    );
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.resetChaseCamera();
    this.pushFeed('已紧急跃迁返回蓝方母舰出生点机库', 'cyan');
    this.emitHud();
  }

  public purchaseOrEquipUnit(targetId: UnitChassisId): { ok: boolean; message: string } {
    this.audio.unlock();
    const spec = getUnitSpec(targetId);
    const inBase =
      this.respawnTimer > 0 ||
      this.playerPos.distanceTo(this.arena.blueBasePos) <= this.arena.baseSafeRadius + 4;

    if (!inBase) {
      return { ok: false, message: '请先返回蓝方出生点机库再购置/更换战甲战舰' };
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
    this.buildPlayerRig(targetId);
    this.playerRig.root.visible = this.respawnTimer <= 0 && this.cameraMode === 'third';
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
    if (code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown') {
      e.preventDefault();
    }
    if (this.shopOpen && code !== 'KeyG' && code !== 'KeyM') return;
    this.keys.add(code);
    this.audio.unlock();

    if (e.repeat) return;
    if (code === 'KeyF') {
      this.toggleForm();
    } else if (code === 'KeyV') {
      this.toggleCameraMode();
    } else if (code === 'KeyM') {
      this.toggleMute();
    } else if (code === 'KeyG') {
      this.warpToBlueBase();
    } else if (code === 'KeyR') {
      // Manual heat vent
      this.weaponHeat = Math.max(0, this.weaponHeat - 38);
      if (this.weaponHeat < 25) this.overheated = false;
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
    const area = Math.max(1,this.container.clientWidth*this.container.clientHeight);
    return this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2, Math.sqrt(4150000 / area));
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

  private spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    team: TeamId,
    ownerIsPlayer: boolean,
    ownerName: string,
    isRail = false,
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
    slot.life = 1.65;

    slot.mesh.material = isRail
      ? this.projMatRail
      : team === 'blue'
        ? this.projMatBlue
        : this.projMatRed;
    slot.mesh.scale.set(isRail ? 1.4 : 1, isRail ? 1.4 : 1, isRail ? 2.1 : 1);
    slot.mesh.position.copy(origin);
    _v2.copy(origin).add(slot.vel);
    slot.mesh.lookAt(_v2);
    slot.mesh.visible = true;
  }

  private resolveSphereColliders(pos: THREE.Vector3, vel: THREE.Vector3, unitRadius: number): void {
    const cols = this.arena.colliders;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      const dx = pos.x - c.x;
      const dy = pos.y - c.y;
      const dz = pos.z - c.z;
      const minD = c.radius + unitRadius;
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
    }
    // Soft orbital sector bounds
    pos.x = THREE.MathUtils.clamp(pos.x, -215, 215);
    pos.y = THREE.MathUtils.clamp(pos.y, -72, 84);
    pos.z = THREE.MathUtils.clamp(pos.z, -208, 208);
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
        this.pushFeed('已从蓝方母舰机库重新整备出击', 'cyan');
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
        this.energy > 4;
    }

    const inputMag = Math.min(1, Math.hypot(moveFwd, moveRight, moveUp));
    const isThrusting = inputMag > 0.05 || wantBoost;

    // Thruster spool-up / propulsion readiness (推进准备)
    if (isThrusting) {
      this.propulsionSpool = Math.min(1, this.propulsionSpool + dt * (wantBoost ? 4.8 : 3.2));
    } else {
      this.propulsionSpool = Math.max(0, this.propulsionSpool - dt * 1.65);
    }

    // Energy management for Shift afterburner
    if (wantBoost) {
      this.energy = Math.max(0, this.energy - dt * (this.form === 'ship' ? 24 : 30));
    } else {
      this.energy = Math.min(this.maxEnergy, this.energy + dt * (isThrusting ? 14 : 24));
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

    // Effective max speed & acceleration (Starfighter gets +62% speed boost!)
    const cruiseMax = spec.baseSpeed * mod.speedMult;
    const boostMax = spec.boostSpeed * mod.speedMult;
    const targetMaxSpeed = wantBoost ? boostMax : cruiseMax;
    const spoolFactor = 0.35 + this.propulsionSpool * 0.65;
    const accel = (wantBoost ? 96 : 58) * (this.form === 'ship' ? 1.25 : 1.0) * spoolFactor;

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

    // Apply displacement + orbital cover collision
    this.playerPos.addScaledVector(this.playerVel, dt);
    this.resolveSphereColliders(this.playerPos, this.playerVel, 2.3);

    // Banking roll for cinematic flight sensation
    const targetRoll = -moveRight * (this.form === 'ship' ? 0.56 : 0.24);
    this.playerRoll = THREE.MathUtils.damp(this.playerRoll, targetRoll, 7, dt);

    // Orient & animate Player 3D Rig
    this.playerRig.root.position.copy(this.playerPos);
    _e1.set(this.playerPitch * (this.form === 'ship' ? 0.85 : 0.32), this.playerYaw, 0, 'YXZ');
    this.playerRig.root.quaternion.setFromEuler(_e1);

    this.recoil = THREE.MathUtils.damp(this.recoil, 0, 14, dt);
    this.playerRig.applyMorph(
      this.morphT,
      this.elapsed,
      Math.min(1, curSpeed / Math.max(1, cruiseMax)),
      wantBoost ? 1 : 0,
      this.playerRoll,
      this.recoil,
      moveUp > 0.1,
      moveUp < -0.1,
      this.shield / Math.max(1, this.maxShield),
    );

    // Shield regeneration + Base Hangar repair
    const inBlueBase = this.playerPos.distanceTo(this.arena.blueBasePos) <= this.arena.baseSafeRadius;
    if (inBlueBase) {
      this.hp = Math.min(this.maxHp, this.hp + dt * 55);
      this.shield = Math.min(this.maxShield, this.shield + dt * 65);
    } else {
      this.shieldRegenDelay = Math.max(0, this.shieldRegenDelay - dt);
      if (this.shieldRegenDelay <= 0 && this.shield < this.maxShield) {
        this.shield = Math.min(this.maxShield, this.shield + dt * 16 * mod.shieldRegenMult);
      }
    }

    // Smooth camera choreography (3rd-person chase vs 1st-person visor cockpit)
    const targetFov = wantBoost ? 82 : this.form === 'ship' ? 74 : 67;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'first') {
      this.playerRig.root.visible = false;
      _vCamTarget.copy(this.playerPos).addScaledVector(_vUp, 0.75).addScaledVector(_vForward, 0.8);
      this.camera.position.copy(_vCamTarget);
      _vLookAt.copy(_vCamTarget).addScaledVector(_vForward, 80);
      this.camera.lookAt(_vLookAt);
    } else {
      this.playerRig.root.visible = true;
      const fit = Math.max(1, .84 / this.camera.aspect);
      const camBack = (THREE.MathUtils.lerp(11.5, 11.2, this.morphT) + (wantBoost ? 1.6 : 0)) * fit;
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
      this.camera.rotateZ(this.playerRoll * .13);
    }

    // Weapon heat cooling & firing
    const coolingRate = this.overheated ? 26 : 32;
    this.weaponHeat = Math.max(0, this.weaponHeat - dt * coolingRate);
    if (this.overheated && this.weaponHeat <= 18) {
      this.overheated = false;
    }

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    const wantsFire =
      (this.firing || this.touchFire) && !this.shopOpen && this.phase === 'playing';
    if (wantsFire && !this.overheated && this.fireCooldown <= 0) {
      const fireRate = spec.baseFireRate * mod.fireRateMult;
      this.fireCooldown = 1 / fireRate;
      const dmg = spec.baseDamage * mod.damageMult;
      const spread = spec.spreadRad * mod.spreadMult;

      // Compute world aim target point straight down camera center crosshair
      _v1.copy(this.camera.position).addScaledVector(this.camera.getWorldDirection(_vLookAt), 260);
      this.playerRig.root.updateMatrixWorld(true);
      const muzzleNode = this.altMuzzle ? this.playerRig.muzzleLeft : this.playerRig.muzzleRight;
      this.altMuzzle = !this.altMuzzle;
      muzzleNode.getWorldPosition(_v2);
      this.muzzleGlow.position.copy(_v2);
      this.muzzleLight.position.copy(_v2);
      this.muzzleLight.intensity = 38;

      // Fire direction from muzzle toward crosshair focus + weapon accuracy spread
      _v3.copy(_v1).sub(_v2).normalize();
      _v3.x += (Math.random() - 0.5) * spread * 2;
      _v3.y += (Math.random() - 0.5) * spread * 2;
      _v3.z += (Math.random() - 0.5) * spread * 2;
      _v3.normalize();

      this.spawnProjectile(
        _v2,
        _v3,
        spec.projectileSpeed,
        dmg,
        'blue',
        true,
        '你',
        spec.weaponStyle === 'rail' || spec.weaponStyle === 'omega',
      );
      this.recoil = 1;
      this.weaponHeat = Math.min(100, this.weaponHeat + (this.form === 'ship' ? 4.8 : 7.5));
      if (this.weaponHeat >= 99.5) {
        this.overheated = true;
      }
      this.audio.playWeaponFire(this.form, spec.weaponStyle);
    }

    // Update audio propulsion hum
    this.audio.updatePropulsion(
      Math.min(1, curSpeed / Math.max(1, cruiseMax)),
      this.propulsionSpool,
      wantBoost,
      this.form,
      true,
    );
  }

  private pickStrategicPoint(team: TeamId): ControlPointId {
    // Prefer neutral or enemy-held points, with slight randomization so squads spread across A/B/C
    const scores = this.points.map((pt) => {
      let weight = 10 + Math.random() * 14;
      if (pt.owner === 'neutral') weight += 24;
      else if (pt.owner !== team) weight += 20;
      else if (pt.contested) weight += 28;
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

      // Periodic strategic objective reassignment
      u.retargetTimer -= dt;
      if (u.retargetTimer <= 0) {
        u.retargetTimer = 4.5 + Math.random() * 4;
        const currentPt = this.points.find((p) => p.id === u.targetPointId);
        if (currentPt && currentPt.owner === u.team && !currentPt.contested) {
          u.targetPointId = this.pickStrategicPoint(u.team);
        }
      }

      const goalPt = this.points.find((p) => p.id === u.targetPointId) ?? this.points[1];
      const distToGoal = u.pos.distanceTo(goalPt.position);

      // Find nearest visible hostile target
      let enemyPos: THREE.Vector3 | null = null;
      let enemyDist = 115;

      // Red units can target the player
      if (u.team === 'red' && this.respawnTimer <= 0) {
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
        const wantShip = distToGoal > 56 && enemyDist > 42;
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
      const maxSpeed = (u.kind === 'ace' ? spec.baseSpeed * 0.86 : 19.5) * mod.speedMult;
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
        u.rigAce.setDetail(u.pos.distanceToSquared(this.camera.position) < 72*72, u.morphT);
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
        );
      } else if (u.rigTrooper) {
        const fl = 0.75 + Math.sin(this.elapsed * 28 + i) * 0.25;
        u.rigTrooper.plumeL.scale.set(1, fl, 1);
        u.rigTrooper.plumeR.scale.set(1, fl, 1);
      }

      // AI Combat Firing
      u.fireCooldown -= dt;
      if (enemyPos && enemyDist < 105 && u.fireCooldown <= 0 && this.phase === 'playing') {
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

        const dmg = isAce ? spec.baseDamage * 0.48 : 9.5;
        this.spawnProjectile(
          _v2,
          _v3,
          isAce ? 185 : 155,
          dmg,
          u.team,
          false,
          u.callsign,
          false,
        );
        u.recoil = 0.85;
      }
    }
  }

  private damagePlayer(rawDmg: number, attackerName: string): void {
    if (this.respawnTimer > 0 || this.phase !== 'playing') return;
    // Safe shield inside Blue Base hangar
    if (this.playerPos.distanceTo(this.arena.blueBasePos) <= this.arena.baseSafeRadius * 0.78) {
      return;
    }
    const spec = getUnitSpec(this.chassisId);
    const mod = FORM_MODIFIERS[this.form];
    // Mecha form defense bonus significantly reduces incoming damage!
    const totalMitigation = Math.min(0.68, spec.defenseRating + mod.defenseBonus);
    let dmg = rawDmg * (1 - totalMitigation);

    this.shieldRegenDelay = 3.2;
    this.damageFlash = 0.85;

    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      this.hp = Math.max(0, this.hp - dmg);
    }
    if (this.hp <= 0) {
      this.deaths += 1;
      this.respawnTimer = 4.5;
      this.playerRig.root.visible = false;
      this.spawnBurst(this.playerPos, 0x38bdf8, 8.5, 0.7);
      this.audio.playExplosion(1);
      this.pushFeed(`你被 ${attackerName} 击毁，4.5 秒后于蓝方母舰机库重生`, 'red');
    }
  }

  private damageAiUnit(unit: AiUnitEntity, rawDmg: number, fromPlayer: boolean, attackerName: string): void {
    if (!unit.alive) return;
    const spec = getUnitSpec(unit.chassisId);
    const mod = FORM_MODIFIERS[unit.form];
    const mitigation =
      unit.kind === 'ace' ? Math.min(0.55, spec.defenseRating + mod.defenseBonus * 0.75) : 0.05;
    let dmg = rawDmg * (1 - mitigation);

    unit.shieldDelay = 3.4;
    if (unit.shield > 0) {
      const absorbed = Math.min(unit.shield, dmg);
      unit.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      unit.hp -= dmg;
    }

    if (fromPlayer) {
      this.hitFlash = 0.8;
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
      if (dist < 140) {
        this.audio.playExplosion(1 - dist / 150);
      }

      if (fromPlayer && unit.team === 'red') {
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
        this.pushFeed(`你 击毁了 ${unit.callsign} (+${reward} 积分)`, isAce ? 'gold' : 'blue');
      } else if (unit.kind === 'ace') {
        this.pushFeed(`${attackerName} 击毁了 ${unit.callsign}`, unit.team === 'red' ? 'blue' : 'red');
      }
    } else if (fromPlayer) {
      this.audio.playHitMarker(false, false);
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

      p.pos.addScaledVector(p.vel, dt);
      p.mesh.position.copy(p.pos);

      // Check collider obstacles
      let hitSomething = false;
      for (let cIdx = 0; cIdx < this.arena.colliders.length; cIdx++) {
        const c = this.arena.colliders[cIdx];
        const dx = p.pos.x - c.x;
        const dy = p.pos.y - c.y;
        const dz = p.pos.z - c.z;
        if (dx * dx + dy * dy + dz * dz < c.radius * c.radius) {
          hitSomething = true;
          this.spawnBurst(p.pos, p.team === 'blue' ? 0x7dd3fc : 0xfda4af, 1.8, 0.22);
          break;
        }
      }
      if (hitSomething) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }

      // Check hit on player (Red projectiles)
      if (p.team === 'red' && this.respawnTimer <= 0) {
        const distSq = p.pos.distanceToSquared(this.playerPos);
        if (distSq < 9.5) {
          this.damagePlayer(p.damage, p.ownerName);
          this.spawnBurst(p.pos, 0xff5a36, 2.2, 0.24);
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
      }

      // Check hit on enemy AI units
      for (let uIdx = 0; uIdx < this.aiUnits.length; uIdx++) {
        const u = this.aiUnits[uIdx];
        if (!u.alive || u.team === p.team) continue;
        const r = u.hitRadius + (p.ownerIsPlayer ? 1.15 : 0.45);
        if (p.pos.distanceToSquared(u.pos) < r * r) {
          this.damageAiUnit(u, p.damage, p.ownerIsPlayer, p.ownerName);
          this.spawnBurst(p.pos, p.team === 'blue' ? 0x38e8ff : 0xff5a36, 2.1, 0.24);
          p.active = false;
          p.mesh.visible = false;
          break;
        }
      }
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

    let blueHeld = 0;
    let redHeld = 0;

    for (const pt of this.points) {
      let blueWeight = 0;
      let redWeight = 0;
      let blueCount = 0;
      let redCount = 0;
      let playerInside = false;

      if (this.respawnTimer <= 0 && this.playerPos.distanceTo(pt.position) <= pt.captureRadius) {
        blueWeight += 2.6;
        blueCount += 1;
        playerInside = true;
      }

      for (const u of this.aiUnits) {
        if (!u.alive) continue;
        if (u.pos.distanceTo(pt.position) <= pt.captureRadius) {
          const w = u.kind === 'ace' ? 1.6 : 1.0;
          if (u.team === 'blue') {
            blueWeight += w;
            blueCount += 1;
          } else {
            redWeight += w;
            redCount += 1;
          }
        }
      }

      pt.blueCount = blueCount;
      pt.redCount = redCount;
      pt.contested = blueCount > 0 && redCount > 0;

      const net = blueWeight - redWeight;
      if (Math.abs(net) > 0.05) {
        const rate = Math.min(18, Math.abs(net) * 4.2);
        const prevOwner = pt.owner;
        pt.progress = THREE.MathUtils.clamp(pt.progress + Math.sign(net) * rate * dt, -100, 100);

        if (pt.progress >= 100 && prevOwner !== 'blue') {
          pt.owner = 'blue';
          this.audio.playPointCaptured(true);
          if (playerInside) {
            this.captures += 1;
            this.addScoreAndCredits(120);
            this.killBanner = `成功占领 ${pt.name} +120 积分`;
            this.killBannerTimer = 2.6;
          }
          this.pushFeed(`蓝方已占领资源点「${pt.name}」！`, 'blue');
        } else if (pt.progress <= -100 && prevOwner !== 'red') {
          pt.owner = 'red';
          this.audio.playPointCaptured(false);
          this.pushFeed(`警报：红方已夺取资源点「${pt.name}」！`, 'red');
        } else if (Math.abs(pt.progress) < 12 && prevOwner !== 'neutral') {
          pt.owner = 'neutral';
        }
      }

      if (pt.owner === 'blue') blueHeld += 1;
      if (pt.owner === 'red') redHeld += 1;
    }

    // All 3 Resource Points held simultaneously = Instant Victory!
    if (blueHeld === 3) {
      this.phase = 'victory';
      this.addScoreAndCredits(500);
      this.audio.playPurchase();
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.emitHud();
    } else if (redHeld === 3) {
      this.phase = 'defeat';
      if (document.pointerLockElement) document.exitPointerLock?.();
      this.emitHud();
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
      _v1.y += 25;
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
      });
    }

    // Blue Spawn Hangar Base Marker
    _v1.copy(this.arena.blueBasePos);
    _v1.y += 16;
    const bp = projectWorld(_v1);
    if (bp.visible && this.playerPos.distanceTo(this.arena.blueBasePos) > this.arena.baseSafeRadius) {
      markers.push({
        id: 'blue-base',
        label: '蓝方机库',
        subLabel: `${Math.round(this.playerPos.distanceTo(this.arena.blueBasePos))}m`,
        x: THREE.MathUtils.clamp(bp.x, 0.04, 0.96),
        y: THREE.MathUtils.clamp(bp.y, 0.09, 0.9),
        distance: Math.round(this.playerPos.distanceTo(this.arena.blueBasePos)),
        kind: 'base',
        owner: 'blue',
      });
    }

    // Nearby Enemy Ace Pilots & Close Troopers (target lock diamonds)
    for (const u of this.aiUnits) {
      if (!u.alive || u.team !== 'red') continue;
      const dist = this.playerPos.distanceTo(u.pos);
      if (u.kind === 'trooper' && dist > 95) continue;
      if (u.kind === 'ace' && dist > 195) continue;
      // Don't draw target brackets through solid cover.
      _v3.copy(u.pos).sub(this.camera.position);
      const range = _v3.length();
      _v3.normalize();
      const occluded = this.arena.colliders.some(c => {
        _v2.set(c.x, c.y, c.z).sub(this.camera.position);
        const along = _v2.dot(_v3);
        return along > 0 && along < range && _v2.lengthSq() - along*along < c.radius*c.radius;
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
      });
    }

    return markers;
  }

  private buildRadarBlips(): RadarBlip[] {
    const blips: RadarBlip[] = [];
    const radarRange = 220;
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

    for (const u of this.aiUnits) {
      if (!u.alive) continue;
      const rel = toLocal(u.pos.x, u.pos.y, u.pos.z);
      blips.push({
        ...rel,
        kind:
          u.team === 'blue'
            ? u.kind === 'ace'
              ? 'ally_ace'
              : 'ally_trooper'
            : u.kind === 'ace'
              ? 'enemy_ace'
              : 'enemy_trooper',
      });
    }
    return blips;
  }

  private emitHud(): void {
    const pointStates: ControlPointHudState[] = this.points.map((pt) => ({
      id: pt.id,
      name: pt.name,
      owner: pt.owner,
      progress: Math.round(pt.progress),
      contested: pt.contested,
      blueCount: pt.blueCount,
      redCount: pt.redCount,
    }));

    const distToBase = this.playerPos.distanceTo(this.arena.blueBasePos);
    const speed = this.playerVel.length();
    const wantBoost =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchBoost) &&
      this.energy > 4 &&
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

    this.onHudUpdate({
      phase: this.phase,
      elapsedSec: this.elapsed,
      chassisId: this.chassisId,
      ownedUnits: this.ownedUnits,
      form: this.form,
      morphProgress: this.morphT,
      cameraMode: this.cameraMode,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      shield: Math.round(this.shield),
      maxShield: this.maxShield,
      energy: Math.round(this.energy),
      maxEnergy: this.maxEnergy,
      weaponHeat: Math.round(this.weaponHeat),
      overheated: this.overheated,
      speed: Math.round(speed),
      altitude: Math.round(this.playerPos.y),
      propulsionSpool: this.propulsionSpool,
      propulsionState,
      isAscending: this.keys.has('Space') || this.touchAscend,
      isDescending: this.keys.has('KeyC') || this.touchDescend,
      credits: this.credits,
      totalScore: this.totalScore,
      trooperKills: this.trooperKills,
      aceKills: this.aceKills,
      captures: this.captures,
      deaths: this.deaths,
      inBlueBase: this.respawnTimer > 0 || distToBase <= this.arena.baseSafeRadius,
      distToBlueBase: Math.round(distToBase),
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
      killBanner: this.killBanner,
      markers: this.buildProjectedMarkers(),
      radarBlips: this.buildRadarBlips(),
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
    if (this.phase === 'playing') {
      this.elapsed += dt;
    }

    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.5);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 3.0);
    if (this.killBannerTimer > 0) {
      this.killBannerTimer -= dt;
      if (this.killBannerTimer <= 0) this.killBanner = null;
    }

    this.muzzleLight.intensity *= Math.exp(-28*dt);
    this.updatePlayer(dt);
    this.muzzleGlow.visible = this.muzzleLight.intensity>1 && this.cameraMode==='third';
    this.muzzleGlow.material.opacity = Math.min(1,this.muzzleLight.intensity*.033);
    this.fx.update(dt,this.playerPos,this.playerVel);
    this.updateAiUnits(dt);
    this.updateProjectiles(dt);
    this.updateBursts(dt);
    this.updateControlPoints(dt);

    // Keep shadow frustum centered near player
    this.sunLight.position.copy(this.playerPos).addScaledVector(KEY_DIRECTION, 180);
    this.sunLight.target.position.copy(this.playerPos);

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
    this.arena.updateVisuals(dt, this.elapsed, this.playerPos, owners, contested);

    this.renderer.render(this.scene, this.camera);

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
    this.projMatBlue.dispose();
    this.projMatRed.dispose();
    this.projMatRail.dispose();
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
