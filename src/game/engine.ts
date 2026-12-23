import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildDustArena, type AabbCollider } from './arena';
import { audioEngine } from './audio';
import { createCombatEntity, type CombatEntity } from './entities';
import { createArenaMaterials } from './materials';
import {
  WEAPONS,
  type HudSnapshot,
  type KillFeedEntry,
  type LobbyStats,
  type QualityPreset,
  type ScoreboardRow,
  type WeaponId,
} from './types';
import { createWeaponRig } from './weapons';

// Pre-allocated math scratch objects for zero-GC animation loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();
const _rayNdc = new THREE.Vector2();

interface TracerEffect {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface ImpactEffect {
  mesh: THREE.Mesh;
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

export class CSGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private sunLight!: THREE.DirectionalLight;
  private envTexture: THREE.Texture | null = null;
  private isSoftwareGl = false;

  private arenaDispose: (() => void) | null = null;
  private matsDispose: (() => void) | null = null;
  private weaponRig: ReturnType<typeof createWeaponRig> | null = null;
  private wallMeshes: THREE.Object3D[] = [];
  private colliders: AabbCollider[] = [];
  private spawnPoints: Array<{ pos: THREE.Vector3; yaw: number }> = [];

  private entities = new Map<string, CombatEntity>();
  private hitboxes: THREE.Mesh[] = [];
  private tracers: TracerEffect[] = [];
  private impacts: ImpactEffect[] = [];
  private raycaster = new THREE.Raycaster();
  private sparkGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb732 });
  private decalGeo = new THREE.BoxGeometry(0.09, 0.09, 0.02);
  private decalMat = new THREE.MeshBasicMaterial({ color: 0x161412 });

  // Local player state
  private player = {
    id: '',
    name: 'Operator',
    team: 'CT' as 'CT' | 'T',
    roomId: 'dust2-public',
    pos: new THREE.Vector3(0, 0, 36),
    vel: new THREE.Vector3(),
    yaw: 0,
    pitch: 0,
    hp: 100,
    armor: 100,
    alive: true,
    onGround: false,
    crouching: false,
    eyeHeight: 1.58,
    kills: 0,
    deaths: 0,
    headshots: 0,
    respawnEndsAt: 0,
  };

  private weaponState = {
    current: 1 as WeaponId,
    ammo: { 1: 30, 2: 7, 3: 0 } as Record<WeaponId, number>,
    reserve: { 1: 90, 2: 35, 3: 0 } as Record<WeaponId, number>,
    reloading: false,
    reloadTimer: 0,
    lastShotAt: 0,
    equipOffset: 0,
  };

  // Controls & visual feedback
  private keys: Record<string, boolean> = {};
  private mouseDown = false;
  private dragLooking = false;
  private pointerLocked = false;
  private playMode: 'lobby' | 'playing' = 'lobby';
  private dragLookFallback = false;
  private quality: QualityPreset = '4k';
  private sensitivity = 0.0022;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private crosshairSpreadPx = 6;
  private hitmarker: 'none' | 'body' | 'head' = 'none';
  private hitmarkerTimer = 0;
  private damageFlash = 0;
  private footstepAccum = 0;
  private lobbyAngle = 0.6;

  // Network state
  private ws: WebSocket | null = null;
  private connected = false;
  private pingMs = 0;
  private roomPlayerCount = 1;
  private lobbyStats: LobbyStats = {
    total: 0,
    list: [{ roomId: 'dust2-public', count: 0, max: 16 }],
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
    this.initRendererAndScene();
    this.bindEvents();
    this.connectWebSocket();
    // Spawn 2 patrolling AI targets by default so solo players can fight immediately
    this.addBot();
    this.addBot();
    this.emitHud(true);
    this.startLoop();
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
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(canvas);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x98bddb);
    this.scene.fog = new THREE.FogExp2(0xb9c9d4, 0.0068);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(75, w / Math.max(1, h), 0.08, 360);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Procedural RoomEnvironment for crisp PBR metallic reflections on weapons & containers
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // Warm desert sunlight + cool sky/warm sand hemisphere fill
    const hemi = new THREE.HemisphereLight(0xdceeff, 0x9b7e59, 0.8);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.15);
    this.sunLight.position.set(48, 72, 34);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.camera.near = 12;
    this.sunLight.shadow.camera.far = 170;
    const d = 56;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const mats = createArenaMaterials(maxAniso);
    this.matsDispose = mats.dispose;

    const arena = buildDustArena(this.scene, mats);
    this.wallMeshes = arena.wallMeshes;
    this.colliders = arena.colliders;
    this.spawnPoints = arena.spawnPoints;
    this.arenaDispose = arena.dispose;

    this.weaponRig = createWeaponRig(this.camera, mats);
    this.weaponRig.pivot.visible = false;

    this.applyQuality('4k');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public applyQuality(preset: QualityPreset) {
    this.quality = preset;
    if (!this.renderer || !this.camera || !this.sunLight) return;

    const vw = this.container.clientWidth || window.innerWidth;
    const vh = this.container.clientHeight || window.innerHeight;

    if (this.isSoftwareGl) {
      // Keep rendering cost fast on CPU WebGL while preserving exact layout & scene
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(vw, vh, false);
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

    this.camera.aspect = vw / Math.max(1, vh);
    this.camera.updateProjectionMatrix();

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
      // Request fullscreen on top-level window so Chromium Keyboard Lock can intercept Ctrl+W
      if (window.self === window.top && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      }
    } catch {
      // Fullscreen may be declined or restricted; proceed cleanly with pointer lock + beforeunload guard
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
        'KeyC',
        'ControlLeft',
        'ControlRight',
        'ShiftLeft',
        'Space',
        'Tab',
      ]);
    } catch {
      // Keyboard Lock API is Chromium-only in fullscreen; beforeunload + preventDefault remain active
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

  public async deploy(playerName: string, roomId: string, quality: QualityPreset) {
    audioEngine.unlock();
    this.serverError = null;
    this.player.name = playerName.trim().slice(0, 16) || 'Operator';
    const targetRoom = roomId.trim().slice(0, 24).toLowerCase() || 'dust2-public';
    this.player.roomId = targetRoom;

    if (quality !== this.quality) {
      this.applyQuality(quality);
    }

    this.sendWs({ type: 'join', roomId: targetRoom, name: this.player.name });
    this.playMode = 'playing';
    if (this.weaponRig) {
      this.weaponRig.pivot.visible = true;
    }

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
      // Sandboxed iframes or non-HTTPS IPs may reject pointer lock — enable drag-look fallback seamlessly
      this.dragLookFallback = true;
    }
    this.emitHud(true);
  }

  public returnToLobby() {
    this.playMode = 'lobby';
    this.mouseDown = false;
    this.dragLooking = false;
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

  public switchWeapon(id: WeaponId) {
    if (this.weaponState.current === id) return;
    this.weaponState.current = id;
    this.weaponState.reloading = false;
    window.clearTimeout(this.weaponState.reloadTimer);
    this.weaponState.equipOffset = -0.18;
    this.weaponRig?.setWeapon(id);
    this.emitHud(true);
  }

  public addBot() {
    audioEngine.unlock();
    const id = `bot-${this.botSeq++}`;
    const callsigns = ['Bot_Viper', 'Bot_Kestrel', 'Bot_Mantis', 'Bot_Ghost', 'Bot_Apex', 'Bot_Raptor'];
    const name = callsigns[(this.botSeq - 2) % callsigns.length] + `_${this.botSeq - 1}`;
    const ent = createCombatEntity(this.scene, id, name, 'BOT', true);
    const sp = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)];
    ent.pos.set(
      THREE.MathUtils.clamp(sp.pos.x + (Math.random() - 0.5) * 8, -38, 38),
      0,
      THREE.MathUtils.clamp(sp.pos.z + (Math.random() - 0.5) * 8, -38, 38)
    );
    ent.targetPos.copy(ent.pos);
    ent.group.position.copy(ent.pos);
    this.entities.set(id, ent);
    this.hitboxes.push(ent.bodyMesh, ent.headMesh);
    this.emitHud(true);
  }

  public clearBots() {
    const toRemove: string[] = [];
    this.entities.forEach((ent, id) => {
      if (ent.isBot) toRemove.push(id);
    });
    toRemove.forEach((id) => this.removeEntity(id));
    this.emitHud(true);
  }

  private removeEntity(id: string) {
    const ent = this.entities.get(id);
    if (!ent) return;
    this.hitboxes = this.hitboxes.filter((h) => h !== ent.bodyMesh && h !== ent.headMesh);
    ent.dispose();
    this.entities.delete(id);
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
        this.sendWs({ type: 'join', roomId: this.player.roomId, name: this.player.name });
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
      } else if (msg.type === 'joined') {
        this.player.roomId = String(msg.roomId || 'dust2-public');
        this.player.team = msg.team === 'T' ? 'T' : 'CT';
        if (msg.spawn && typeof msg.spawn === 'object') {
          const sp = msg.spawn as { x: number; y: number; z: number; yaw?: number };
          this.player.pos.set(sp.x, sp.y, sp.z);
          this.player.vel.set(0, 0, 0);
          this.player.yaw = sp.yaw || 0;
        }
        if (msg.stats) this.lobbyStats = msg.stats as LobbyStats;
        // Remove previous room's networked players
        const stale: string[] = [];
        this.entities.forEach((ent, id) => {
          if (!ent.isBot) stale.push(id);
        });
        stale.forEach((id) => this.removeEntity(id));
        this.emitHud(true);
      } else if (msg.type === 'snapshot' && Array.isArray(msg.players)) {
        const activeIds = new Set<string>();
        const players = msg.players as Array<{
          id: string;
          name: string;
          team: 'CT' | 'T';
          x: number;
          y: number;
          z: number;
          yaw: number;
          hp: number;
          armor: number;
          alive: boolean;
          kills: number;
          deaths: number;
          headshots: number;
        }>;
        this.roomPlayerCount = players.length;

        for (const p of players) {
          if (p.id === this.player.id) {
            this.player.kills = p.kills;
            this.player.deaths = p.deaths;
            this.player.headshots = p.headshots;
            this.player.hp = p.hp;
            this.player.armor = p.armor;
            continue;
          }
          activeIds.add(p.id);
          let ent = this.entities.get(p.id);
          if (!ent) {
            ent = createCombatEntity(this.scene, p.id, p.name, p.team, false);
            ent.pos.set(p.x, p.y, p.z);
            this.entities.set(p.id, ent);
            this.hitboxes.push(ent.bodyMesh, ent.headMesh);
          }
          ent.targetPos.set(p.x, p.y, p.z);
          ent.targetYaw = p.yaw;
          ent.hp = p.hp;
          ent.alive = p.alive;
          ent.kills = p.kills;
          ent.deaths = p.deaths;
          ent.headshots = p.headshots;
          ent.group.visible = p.alive;
          ent.bodyMesh.visible = p.alive;
          ent.headMesh.visible = p.alive;
        }

        const disconnected: string[] = [];
        this.entities.forEach((ent, id) => {
          if (!ent.isBot && !activeIds.has(id)) disconnected.push(id);
        });
        disconnected.forEach((id) => this.removeEntity(id));
      } else if (msg.type === 'shoot') {
        if (Array.isArray(msg.from) && Array.isArray(msg.to)) {
          const from = new THREE.Vector3(Number(msg.from[0]), Number(msg.from[1]), Number(msg.from[2]));
          const to = new THREE.Vector3(Number(msg.to[0]), Number(msg.to[1]), Number(msg.to[2]));
          this.spawnTracer(from, to);
          const dist = from.distanceTo(this.player.pos);
          const vol = Math.max(0, 0.36 * (1 - dist / 60));
          const kind =
            msg.weaponType === 'pistol' || msg.weaponType === 'knife' ? msg.weaponType : 'rifle';
          audioEngine.playShot(kind, vol);
        }
      } else if (msg.type === 'damage') {
        this.player.hp = Number(msg.hp) || 0;
        if (typeof msg.armor === 'number') this.player.armor = msg.armor;
        this.damageFlash = 1;
        this.emitHud(true);
      } else if (msg.type === 'kill') {
        this.pushKillFeed({
          id: `${Date.now()}-${Math.random()}`,
          killerName: String(msg.killerName || 'Unknown'),
          killerTeam: msg.killerTeam === 'T' ? 'T' : 'CT',
          victimName: String(msg.victimName || 'Unknown'),
          victimTeam: msg.victimTeam === 'T' ? 'T' : 'CT',
          weapon: String(msg.weapon || 'AK-47'),
          isHead: Boolean(msg.isHead),
          timestamp: Date.now(),
        });
        if (msg.victimId === this.player.id) {
          this.player.alive = false;
          this.player.respawnEndsAt = performance.now() + 3000;
          this.mouseDown = false;
          this.emitHud(true);
        }
      } else if (msg.type === 'respawn') {
        if (msg.spawn && typeof msg.spawn === 'object') {
          const sp = msg.spawn as { x: number; y: number; z: number; yaw?: number };
          this.player.pos.set(sp.x, sp.y, sp.z);
          this.player.yaw = sp.yaw || 0;
        }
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

  private resetLocalVitals() {
    this.player.vel.set(0, 0, 0);
    this.player.hp = 100;
    this.player.armor = 100;
    this.player.alive = true;
    this.player.respawnEndsAt = 0;
    this.weaponState.ammo = { 1: 30, 2: 7, 3: 0 };
    this.weaponState.reserve = { 1: 90, 2: 35, 3: 0 };
    this.weaponState.reloading = false;
    window.clearTimeout(this.weaponState.reloadTimer);
    this.emitHud(true);
  }

  // ==================== Physics & Shooting ====================
  private checkAabb(x: number, y: number, z: number, height: number): AabbCollider | null {
    const r = 0.44;
    for (let i = 0; i < this.colliders.length; i++) {
      const b = this.colliders[i];
      if (
        x + r > b.minX &&
        x - r < b.maxX &&
        z + r > b.minZ &&
        z - r < b.maxZ &&
        y + height > b.minY &&
        y < b.maxY
      ) {
        return b;
      }
    }
    return null;
  }

  private isControlActive(): boolean {
    return this.playMode === 'playing' && (this.pointerLocked || this.dragLookFallback);
  }

  private updatePhysics(dt: number) {
    if (this.playMode === 'lobby') {
      this.lobbyAngle += dt * 0.14;
      const radius = 34;
      this.camera.position.set(
        Math.cos(this.lobbyAngle) * radius,
        15.5 + Math.sin(this.lobbyAngle * 0.7) * 1.5,
        Math.sin(this.lobbyAngle) * radius
      );
      this.camera.lookAt(0, 2.2, 0);
      return;
    }

    if (!this.player.alive) {
      // Gentle death cam tilt
      this.camera.position.set(this.player.pos.x, this.player.pos.y + 0.55, this.player.pos.z);
      this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, 0.28, 6, dt);
      return;
    }

    this.camera.rotation.z = THREE.MathUtils.damp(this.camera.rotation.z, 0, 12, dt);

    const active = this.isControlActive();
    // Optional keyboard turn (Q / E) when in fallback mode
    if (active && this.dragLookFallback) {
      if (this.keys['KeyQ']) this.player.yaw += 2.1 * dt;
      if (this.keys['KeyE']) this.player.yaw -= 2.1 * dt;
    }

    const wantCrouch = active && (Boolean(this.keys['ControlLeft']) || Boolean(this.keys['KeyC']));
    this.player.crouching = wantCrouch;
    const playerHeight = wantCrouch ? 1.25 : 1.75;
    const targetEye = wantCrouch ? 1.08 : 1.58;
    this.player.eyeHeight = THREE.MathUtils.damp(this.player.eyeHeight, targetEye, 14, dt);

    const isWalking = active && Boolean(this.keys['ShiftLeft']);
    const moveSpeed = wantCrouch ? 3.5 : isWalking ? 4.4 : 8.4;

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

    this.player.vel.x = THREE.MathUtils.damp(this.player.vel.x, _moveDir.x * moveSpeed, 16, dt);
    this.player.vel.z = THREE.MathUtils.damp(this.player.vel.z, _moveDir.z * moveSpeed, 16, dt);

    if (active && this.keys['Space'] && this.player.onGround) {
      this.player.vel.y = 7.6;
      this.player.onGround = false;
    }

    this.player.vel.y -= 20.5 * dt;

    // X-axis collision
    const dx = this.player.vel.x * dt;
    this.player.pos.x += dx;
    if (this.checkAabb(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, playerHeight)) {
      this.player.pos.x -= dx;
      this.player.vel.x = 0;
    }

    // Z-axis collision
    const dz = this.player.vel.z * dt;
    this.player.pos.z += dz;
    if (this.checkAabb(this.player.pos.x, this.player.pos.y + 0.08, this.player.pos.z, playerHeight)) {
      this.player.pos.z -= dz;
      this.player.vel.z = 0;
    }

    // Y-axis collision & crate landing
    const prevY = this.player.pos.y;
    this.player.pos.y += this.player.vel.y * dt;
    this.player.onGround = false;

    if (this.player.pos.y <= 0) {
      this.player.pos.y = 0;
      this.player.vel.y = 0;
      this.player.onGround = true;
    } else {
      const hitBox = this.checkAabb(this.player.pos.x, this.player.pos.y, this.player.pos.z, playerHeight);
      if (hitBox) {
        if (this.player.vel.y <= 0 && prevY >= hitBox.maxY - 0.2) {
          this.player.pos.y = hitBox.maxY;
          this.player.vel.y = 0;
          this.player.onGround = true;
        } else if (this.player.vel.y > 0) {
          this.player.pos.y = hitBox.minY - playerHeight;
          this.player.vel.y = 0;
        }
      }
    }

    // Recoil & weapon rig spring damping
    this.recoilPitch = THREE.MathUtils.damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = THREE.MathUtils.damp(this.recoilYaw, 0, 11, dt);
    this.weaponState.equipOffset = THREE.MathUtils.damp(this.weaponState.equipOffset, 0, 12, dt);

    this.camera.position.set(
      this.player.pos.x,
      this.player.pos.y + this.player.eyeHeight,
      this.player.pos.z
    );
    this.camera.rotation.y = this.player.yaw + this.recoilYaw;
    this.camera.rotation.x = THREE.MathUtils.clamp(this.player.pitch + this.recoilPitch, -1.48, 1.48);

    // Weapon walk sway & footsteps
    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const isMoving = horizSpeed > 1.2 && this.player.onGround;
    if (isMoving && !isWalking && !wantCrouch) {
      this.footstepAccum += dt * horizSpeed;
      if (this.footstepAccum > 2.85) {
        this.footstepAccum = 0;
        audioEngine.playFootstep();
      }
    }

    if (this.weaponRig) {
      const t = performance.now() * 0.0085;
      const swayAmt = isMoving ? (wantCrouch ? 0.004 : 0.009) : 0;
      const targetX = Math.cos(t) * swayAmt;
      const targetY = Math.abs(Math.sin(t)) * swayAmt + this.weaponState.equipOffset;
      this.weaponRig.pivot.position.x = THREE.MathUtils.damp(this.weaponRig.pivot.position.x, targetX, 14, dt);
      this.weaponRig.pivot.position.y = THREE.MathUtils.damp(this.weaponRig.pivot.position.y, targetY, 14, dt);
      this.weaponRig.pivot.position.z = THREE.MathUtils.damp(this.weaponRig.pivot.position.z, 0, 15, dt);

      const targetRotX = this.weaponState.reloading ? -0.58 : 0;
      this.weaponRig.pivot.rotation.x = THREE.MathUtils.damp(
        this.weaponRig.pivot.rotation.x,
        targetRotX,
        12,
        dt
      );
    }

    // Dynamic crosshair expansion
    const targetSpread =
      5 +
      (isMoving ? (wantCrouch ? 3 : 9) : 0) +
      (!this.player.onGround ? 15 : 0) +
      this.recoilPitch * 195;
    this.crosshairSpreadPx = THREE.MathUtils.damp(this.crosshairSpreadPx, targetSpread, 18, dt);
  }

  private triggerShoot() {
    if (!this.player.alive || !this.isControlActive() || this.weaponState.reloading) return;
    const spec = WEAPONS[this.weaponState.current];
    const now = performance.now();
    if (now - this.weaponState.lastShotAt < spec.fireRateMs) return;

    if (spec.kind !== 'knife') {
      if (this.weaponState.ammo[spec.id] <= 0) {
        this.startReload();
        return;
      }
      this.weaponState.ammo[spec.id] -= 1;
    }
    this.weaponState.lastShotAt = now;

    audioEngine.playShot(spec.kind);
    if (this.weaponRig) {
      this.weaponRig.pivot.position.z = spec.kind === 'knife' ? -0.14 : 0.085;
      this.weaponRig.pivot.rotation.x = spec.kind === 'knife' ? -0.28 : 0.13;
      if (spec.kind !== 'knife') {
        this.weaponRig.triggerMuzzleFlash();
      }
    }

    if (spec.kind !== 'knife') {
      this.recoilPitch = Math.min(0.24, this.recoilPitch + spec.recoilPitch);
      this.recoilYaw += (Math.random() - 0.5) * spec.recoilYaw * 2;
    }

    // Calculate tactical accuracy spread
    const horizSpeed = Math.hypot(this.player.vel.x, this.player.vel.z);
    const movePen = horizSpeed > 1.2 ? (this.player.crouching ? 0.004 : 0.016) : 0;
    const airPen = !this.player.onGround ? 0.042 : 0;
    const crouchBonus = this.player.crouching ? 0.65 : 1;
    const totalSpread = (spec.baseSpread + movePen + airPen) * crouchBonus;

    _rayNdc.set((Math.random() - 0.5) * totalSpread * 2, (Math.random() - 0.5) * totalSpread * 2);
    this.raycaster.setFromCamera(_rayNdc, this.camera);
    this.raycaster.far = spec.range;

    this.scene.updateMatrixWorld();
    const activeHitboxes = this.hitboxes.filter((h) => h.visible);
    const hits = this.raycaster.intersectObjects([...this.wallMeshes, ...activeHitboxes], false);

    _tmpVecA
      .copy(this.raycaster.ray.origin)
      .addScaledVector(this.raycaster.ray.direction, Math.min(spec.range, 90));

    if (hits.length > 0) {
      const hit = hits[0];
      _tmpVecA.copy(hit.point);
      this.spawnImpact(hit.point, !hit.object.userData?.entityId);

      const entId = hit.object.userData?.entityId as string | undefined;
      if (entId) {
        const isHead = hit.object.userData?.part === 'head';
        const dmg = isHead ? spec.headshotDamage : spec.damage;

        audioEngine.playHit(isHead);
        this.hitmarker = isHead ? 'head' : 'body';
        window.clearTimeout(this.hitmarkerTimer);
        this.hitmarkerTimer = window.setTimeout(() => {
          this.hitmarker = 'none';
          this.emitHud(true);
        }, 125);

        const ent = this.entities.get(entId);
        if (ent && ent.isBot) {
          this.applyDamageToBot(ent, dmg, isHead, spec.shortName);
        } else {
          this.sendWs({ type: 'hit', targetId: entId, dmg, isHead, weaponId: spec.id });
        }
      }
    }

    if (spec.kind !== 'knife') {
      const muzzleWorld = new THREE.Vector3(0.21, -0.15, -0.62).applyMatrix4(this.camera.matrixWorld);
      const endPoint = _tmpVecA.clone();
      this.spawnTracer(muzzleWorld, endPoint);
      this.sendWs({
        type: 'shoot',
        from: muzzleWorld.toArray(),
        to: endPoint.toArray(),
        weaponType: spec.kind,
      });
    }

    this.emitHud(true);
  }

  public startReload() {
    const spec = WEAPONS[this.weaponState.current];
    if (
      spec.kind === 'knife' ||
      this.weaponState.reloading ||
      this.weaponState.ammo[spec.id] >= spec.magSize ||
      this.weaponState.reserve[spec.id] <= 0
    ) {
      return;
    }

    this.weaponState.reloading = true;
    audioEngine.playReload();
    this.emitHud(true);

    const weaponId = spec.id;
    window.clearTimeout(this.weaponState.reloadTimer);
    this.weaponState.reloadTimer = window.setTimeout(() => {
      const needed = spec.magSize - this.weaponState.ammo[weaponId];
      const taken = Math.min(needed, this.weaponState.reserve[weaponId]);
      this.weaponState.ammo[weaponId] += taken;
      this.weaponState.reserve[weaponId] -= taken;
      this.weaponState.reloading = false;
      this.emitHud(true);
    }, spec.reloadMs);
  }

  private applyDamageToBot(bot: CombatEntity, dmg: number, isHead: boolean, weaponName: string) {
    if (!bot.alive) return;
    bot.hp -= dmg;
    if (bot.hp <= 0) {
      bot.alive = false;
      bot.deaths += 1;
      bot.group.visible = false;
      bot.bodyMesh.visible = false;
      bot.headMesh.visible = false;

      this.player.kills += 1;
      if (isHead) this.player.headshots += 1;

      this.pushKillFeed({
        id: `${Date.now()}-${Math.random()}`,
        killerName: this.player.name,
        killerTeam: this.player.team,
        victimName: bot.name,
        victimTeam: 'BOT',
        weapon: weaponName,
        isHead,
        timestamp: Date.now(),
      });

      window.setTimeout(() => {
        if (this.disposed || !this.entities.has(bot.id)) return;
        const sp = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)];
        bot.pos.copy(sp.pos);
        bot.targetPos.copy(sp.pos);
        bot.hp = 100;
        bot.alive = true;
        bot.group.visible = true;
        bot.bodyMesh.visible = true;
        bot.headMesh.visible = true;
        bot.group.position.copy(bot.pos);
        this.emitHud(true);
      }, 3000);
    }
  }

  private applyLocalBotDamage(dmg: number, attackerName: string) {
    if (!this.player.alive || this.playMode !== 'playing') return;
    let applied = dmg;
    if (this.player.armor > 0) {
      const absorbed = Math.round(dmg * 0.25);
      this.player.armor = Math.max(0, this.player.armor - absorbed);
      applied = Math.max(1, dmg - Math.round(absorbed * 0.6));
    }
    this.player.hp = Math.max(0, this.player.hp - applied);
    this.damageFlash = 1;

    if (this.player.hp <= 0) {
      this.player.alive = false;
      this.player.deaths += 1;
      this.player.respawnEndsAt = performance.now() + 3000;
      this.mouseDown = false;
      this.pushKillFeed({
        id: `${Date.now()}-${Math.random()}`,
        killerName: attackerName,
        killerTeam: 'BOT',
        victimName: this.player.name,
        victimTeam: this.player.team,
        weapon: 'AK-47',
        isHead: false,
        timestamp: Date.now(),
      });

      window.setTimeout(() => {
        if (this.disposed) return;
        if (!this.player.alive) {
          const sp = this.spawnPoints[Math.floor(Math.random() * this.spawnPoints.length)];
          this.player.pos.copy(sp.pos);
          this.player.yaw = sp.yaw;
          this.resetLocalVitals();
        }
      }, 3000);
    }
    this.emitHud(true);
  }

  private updateEntities(dt: number) {
    this.entities.forEach((ent) => {
      if (!ent.isBot) {
        // Smooth interpolation for networked players
        const prevX = ent.pos.x;
        const prevZ = ent.pos.z;
        ent.pos.lerp(ent.targetPos, 1 - Math.exp(-16 * dt));
        ent.yaw = THREE.MathUtils.damp(ent.yaw, ent.targetYaw, 16, dt);
        ent.group.position.copy(ent.pos);
        ent.group.rotation.y = ent.yaw;

        const moved = Math.hypot(ent.pos.x - prevX, ent.pos.z - prevZ);
        if (moved > 0.01) {
          ent.walkPhase += dt * 11;
          ent.leftLeg.rotation.x = Math.sin(ent.walkPhase) * 0.55;
          ent.rightLeg.rotation.x = -Math.sin(ent.walkPhase) * 0.55;
        } else {
          ent.leftLeg.rotation.x = THREE.MathUtils.damp(ent.leftLeg.rotation.x, 0, 10, dt);
          ent.rightLeg.rotation.x = THREE.MathUtils.damp(ent.rightLeg.rotation.x, 0, 10, dt);
        }
        return;
      }

      if (!ent.alive) return;

      ent.aiTimer -= dt;
      if (ent.aiTimer <= 0) {
        ent.aiTimer = 1.6 + Math.random() * 2.4;
        const angle = Math.random() * Math.PI * 2;
        ent.aiDir.set(Math.cos(angle), 0, Math.sin(angle));
      }

      const step = 4.1 * dt;
      const nx = ent.pos.x + ent.aiDir.x * step;
      const nz = ent.pos.z + ent.aiDir.z * step;
      if (Math.abs(nx) < 40 && Math.abs(nz) < 40 && !this.checkAabb(nx, 0.2, nz, 1.6)) {
        ent.pos.x = nx;
        ent.pos.z = nz;
        ent.walkPhase += dt * 9;
        ent.leftLeg.rotation.x = Math.sin(ent.walkPhase) * 0.45;
        ent.rightLeg.rotation.x = -Math.sin(ent.walkPhase) * 0.45;
      } else {
        ent.aiTimer = 0;
      }

      _tmpVecB.subVectors(this.player.pos, ent.pos);
      const dist = _tmpVecB.length();
      ent.yaw = Math.atan2(-_tmpVecB.x, -_tmpVecB.z);
      ent.group.position.copy(ent.pos);
      ent.group.rotation.y = ent.yaw;

      // Engage player only during active play
      if (this.playMode === 'playing' && this.player.alive && dist < 36) {
        ent.shootCooldown -= dt;
        if (ent.shootCooldown <= 0) {
          ent.shootCooldown = 1.15 + Math.random() * 0.85;
          _tmpVecA.set(ent.pos.x, ent.pos.y + 1.52, ent.pos.z);
          _tmpVecC.set(this.player.pos.x, this.player.pos.y + 1.32, this.player.pos.z);
          _tmpVecB.subVectors(_tmpVecC, _tmpVecA).normalize();

          this.raycaster.set(_tmpVecA, _tmpVecB);
          this.raycaster.far = dist;
          const wallHits = this.raycaster.intersectObjects(this.wallMeshes, false);

          if (wallHits.length === 0) {
            const aimEnd = _tmpVecC
              .clone()
              .add(new THREE.Vector3((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 1.1));
            this.spawnTracer(_tmpVecA.clone(), aimEnd);
            audioEngine.playShot('rifle', Math.max(0.05, 0.28 * (1 - dist / 55)));
            if (Math.random() < 0.34) {
              this.applyLocalBotDamage(16, ent.name);
            }
          }
        }
      }
    });
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3) {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xffe073, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: 0.085, maxLife: 0.085 });
  }

  private spawnImpact(point: THREE.Vector3, leaveDecal: boolean) {
    const spark = new THREE.Mesh(this.sparkGeo, this.sparkMat);
    spark.position.copy(point);
    this.scene.add(spark);
    this.impacts.push({ mesh: spark, life: 0.16 });

    if (leaveDecal && this.impacts.length < 48) {
      const decal = new THREE.Mesh(this.decalGeo, this.decalMat);
      decal.position.copy(point);
      decal.lookAt(this.camera.position);
      this.scene.add(decal);
      this.impacts.push({ mesh: decal, life: 6.5 });
    }
  }

  private updateEffects(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= dt;
      const mat = tr.line.material as THREE.LineBasicMaterial;
      mat.opacity = Math.max(0, tr.life / tr.maxLife);
      if (tr.life <= 0) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        mat.dispose();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life -= dt;
      if (imp.life <= 0) {
        this.scene.remove(imp.mesh);
        this.impacts.splice(i, 1);
      }
    }

    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 4.5);
    }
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
        kills: ent.kills,
        deaths: ent.deaths,
        headshots: ent.headshots,
      });
    });
    rows.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    return rows;
  }

  private emitHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 50) return;
    this.lastHudPush = now;

    // Expire old killfeed entries (> 6.5s)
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
      this.quality === '4k'
        ? '4K UHD (3840×2160)'
        : this.quality === '1080p'
          ? '1080p FHD'
          : 'Native';

    this.onHudUpdate({
      hp: this.player.hp,
      armor: this.player.armor,
      alive: this.player.alive,
      respawnSeconds,
      weaponId: this.weaponState.current,
      ammo: this.weaponState.ammo[this.weaponState.current],
      reserve: this.weaponState.reserve[this.weaponState.current],
      reloading: this.weaponState.reloading,
      fps: this.currentFps,
      resolutionLabel: resLabel,
      quality: this.quality,
      pingMs: this.pingMs,
      roomId: this.player.roomId,
      roomPlayerCount: Math.max(1, this.roomPlayerCount),
      connected: this.connected,
      pointerLocked: this.pointerLocked,
      playMode: this.playMode,
      dragLookFallback: this.dragLookFallback,
      crosshairSpreadPx: Math.round(this.crosshairSpreadPx),
      hitmarker: this.hitmarker,
      damageFlash: this.damageFlash,
      botCount,
      scoreboard: this.buildScoreboard(),
      killFeed: this.killFeed,
      lobbyStats: this.lobbyStats,
      serverError: this.serverError,
      webglError: this.webglError,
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
        this.sendWs({
          type: 'state',
          x: this.player.pos.x,
          y: this.player.pos.y,
          z: this.player.pos.z,
          yaw: this.player.yaw,
          pitch: this.player.pitch,
          crouching: this.player.crouching,
          weapon: this.weaponState.current,
        });
      }
    }, 33);

    const tick = () => {
      if (this.disposed || !this.renderer) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickMs) / 1000));
      this.lastTickMs = now;

      if (this.mouseDown && WEAPONS[this.weaponState.current].auto) {
        this.triggerShoot();
      }

      this.updatePhysics(dt);
      this.updateEntities(dt);
      this.updateEffects(dt);

      this.renderer.render(this.scene, this.camera);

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

    if (this.isSoftwareGl) {
      this.frameId = requestAnimationFrame(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  // ==================== DOM Input Event Listeners ====================
  private handlePointerLockChange = () => {
    const locked = document.pointerLockElement === this.renderer?.domElement;
    this.pointerLocked = locked;
    if (locked) {
      this.dragLookFallback = false;
    } else if (this.playMode === 'playing' && !this.dragLookFallback) {
      // Pressing ESC releases pointer lock and returns cleanly to tactical menu
      this.playMode = 'lobby';
      this.mouseDown = false;
      this.keys = {};
      this.unlockBrowserShortcuts();
      if (this.weaponRig) this.weaponRig.pivot.visible = false;
    }
    this.emitHud(true);
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (!this.player.alive || this.playMode !== 'playing') return;
    if (!this.pointerLocked && !(this.dragLookFallback && this.dragLooking)) return;
    this.player.yaw -= e.movementX * this.sensitivity;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - e.movementY * this.sensitivity,
      -1.48,
      1.48
    );
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.playMode !== 'playing') return;
    // Ignore clicks on overlay buttons
    const target = e.target as HTMLElement | null;
    if (target && target !== this.renderer?.domElement) return;

    audioEngine.unlock();
    if (this.pointerLocked) {
      if (e.button === 0) {
        this.mouseDown = true;
        this.triggerShoot();
      }
    } else if (this.dragLookFallback) {
      if (e.button === 2) {
        this.dragLooking = true;
      } else if (e.button === 0) {
        this.dragLooking = true;
        this.mouseDown = true;
        this.triggerShoot();
      }
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 0 || e.button === 2) this.dragLooking = false;
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.playMode === 'playing') e.preventDefault();
  };

  private handleWheel = (e: WheelEvent) => {
    if (!this.isControlActive()) return;
    const order: WeaponId[] = [1, 2, 3];
    const idx = order.indexOf(this.weaponState.current);
    const next = order[(idx + (e.deltaY > 0 ? 1 : 2)) % 3];
    this.switchWeapon(next);
  };

  private static readonly BLOCKED_CTRL_CODES = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyR',
    'KeyC',
    'KeyQ',
    'KeyE',
    'KeyF',
    'KeyG',
    'KeyT',
    'KeyN',
    'KeyP',
    'Digit1',
    'Digit2',
    'Digit3',
    'Space',
    'Tab',
  ]);

  private handleKeyDown = (e: KeyboardEvent) => {
    // Do not intercept typing inside lobby inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    if (this.playMode === 'playing') {
      // Block browser shortcuts (Ctrl+W/D/S/A/R/F/1/2/3, Space scroll, Tab focus) during combat
      if (
        ((e.ctrlKey || e.metaKey || e.altKey) && CSGameEngine.BLOCKED_CTRL_CODES.has(e.code)) ||
        e.code === 'Space' ||
        e.code === 'Tab'
      ) {
        e.preventDefault();
        if (e.code !== 'Tab') {
          e.stopPropagation();
        }
      }
    }

    this.keys[e.code] = true;
    if (this.playMode !== 'playing') return;

    if (e.code === 'KeyR') this.startReload();
    if (e.code === 'Digit1') this.switchWeapon(1);
    if (e.code === 'Digit2') this.switchWeapon(2);
    if (e.code === 'Digit3') this.switchWeapon(3);
    if (e.code === 'Escape' && this.dragLookFallback) {
      this.returnToLobby();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleBeforeUnload = (e: BeforeUnloadEvent) => {
    if (this.playMode === 'playing') {
      // Prevent accidental tab closure (e.g. Ctrl+W while crouched in windowed mode)
      e.preventDefault();
      e.returnValue = '';
    }
  };

  private handleWindowBlur = () => {
    this.keys = {};
    this.mouseDown = false;
    this.dragLooking = false;
  };

  private handleResize = () => {
    if (!this.renderer || !this.camera) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    if (this.quality === 'native' || this.isSoftwareGl) {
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
    window.clearTimeout(this.weaponState.reloadTimer);
    window.clearTimeout(this.hitmarkerTimer);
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
      this.scene?.remove(t.line);
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    });
    this.tracers = [];
    this.impacts.forEach((i) => this.scene?.remove(i.mesh));
    this.impacts = [];

    this.sparkGeo.dispose();
    this.sparkMat.dispose();
    this.decalGeo.dispose();
    this.decalMat.dispose();

    this.weaponRig?.dispose();
    this.arenaDispose?.();
    this.matsDispose?.();
    this.envTexture?.dispose();

    if (this.renderer) {
      const canvas = this.renderer.domElement;
      canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
    }
  }
}
