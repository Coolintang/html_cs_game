import * as THREE from 'three';
import type {
  AiUnitNet,
  CargoCrateNet,
  DeployableRelayNet,
  DynamicEventNet,
  QualityTier,
  RemotePlayerNet,
  StarlightSimSnapshot,
  TransportShuttleNet,
} from '../../shared/starlightProtocol';
import { buildConvoyRoute } from '../../shared/starlightSim';
import {
  buildSpaceTrooperModel,
  buildTransformableUnit,
  getSpaceTrooperInstancedAssets,
  type SpaceTrooperRig,
  type StarlightTexturePack,
  type TransformableUnitRig,
} from './starlightModels';
import { getUnitSpec } from './starlightTypes';
import { buildShuttleFreighter } from './orbitalArchitecture';
import { EntityInterpolator, type InterpolatedPose } from './engine/EntityInterpolator';

interface ShuttleVisual {
  id: string;
  team: 'blue' | 'red';
  group: THREE.Group;
  basePos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentYaw: number;
  currentPitch: number;
  currentRoll: number;
  targetYaw: number;
  targetPitch: number;
  plumeMat: THREE.MeshBasicMaterial;
  plumeMeshes: THREE.Mesh[];
  shieldMesh: THREE.Mesh;
  shieldMat: THREE.ShaderMaterial;
  cargoMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
  markers: {
    bridge: THREE.Object3D;
    stern: THREE.Object3D;
    nozzles: THREE.Object3D[];
    plumeTips: THREE.Object3D[];
  };
}

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

function computeShuttleDesiredPose(sh: TransportShuttleNet): { yaw: number; pitch: number } {
  const route =
    sh.route && sh.route.length >= 2
      ? sh.route
      : buildConvoyRoute(sh.originStationId, sh.team);

  if (sh.status === 'loading') {
    // Orient level on the loading berth facing the exact first departure segment -> zero 180° snap on launch!
    const p0 = route[0];
    const p1 = route[1];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const yaw = Math.hypot(dx, dz) > 0.01 ? Math.atan2(-dx, -dz) : sh.team === 'blue' ? Math.PI : 0;
    return { yaw, pitch: 0 };
  }

  if (sh.status === 'docking') {
    // Align straight into the carrier drydock mouth (blue enters toward +Z => yaw PI; red enters toward -Z => yaw 0)
    return { yaw: sh.team === 'blue' ? Math.PI : 0, pitch: 0 };
  }

  // en_route: derive heading & slope from the live route segment tangent so first-frame reconnect and
  // turns stay continuous and aligned with actual measured velocity.
  const nextIdx = Math.min(Math.max(1, sh.waypointIndex + 1), route.length - 1);
  const target = route[nextIdx];
  const dx = target.x - sh.position.x;
  const dy = target.y - sh.position.y;
  const dz = target.z - sh.position.z;
  const horiz = Math.hypot(dx, dz);
  const yaw = horiz > 0.5 ? Math.atan2(-dx, -dz) : sh.yaw;
  const pitch = horiz > 0.5 ? THREE.MathUtils.clamp(Math.atan2(dy, horiz), -0.34, 0.34) : 0;
  return { yaw, pitch };
}

interface CrateVisual {
  id: string;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface RelayVisual {
  id: string;
  group: THREE.Group;
  rotor: THREE.Object3D;
}

interface RemotePilotVisual {
  id: string;
  unitId: RemotePlayerNet['unitId'];
  team: 'blue' | 'red';
  rig: TransformableUnitRig;
  targetPos: THREE.Vector3;
  currentYaw: number;
  currentPitch: number;
  targetYaw: number;
  targetPitch: number;
  morphT: number;
  isHighDetail: boolean;
  shieldDome: THREE.Mesh;
  markRing: THREE.Mesh;
}

interface AiUnitVisual {
  id: string;
  archetype: AiUnitNet['archetype'];
  unitId: AiUnitNet['unitId'];
  team: 'blue' | 'red';
  root: THREE.Group;
  rigAce?: TransformableUnitRig;
  rigTrooper?: SpaceTrooperRig;
  targetPos: THREE.Vector3;
  currentYaw: number;
  targetYaw: number;
  targetPitch: number;
  morphT: number;
  isHighDetail: boolean;
  inRange: boolean;
  markRing: THREE.Mesh;
}

interface InstancedTrooperState {
  id: string;
  team: 'blue' | 'red';
  pos: THREE.Vector3;
  targetPos: THREE.Vector3;
  currentYaw: number;
  plumePhase: number;
  alive: boolean;
  visible: boolean;
  marked: boolean;
}

interface TrooperInstancedBatch {
  bodyMeshes: THREE.InstancedMesh[];
  plumeMesh: THREE.InstancedMesh;
}

const MAX_INSTANCED_TROOPERS_PER_TEAM = 32;
const TROOPER_SCALE = 1.32;

const BLUE_HEX = 0x38bdf8;
const RED_HEX = 0xf43f5e;
const GOLD_HEX = 0xfbbf24;
const EMERALD_HEX = 0x34d399;
const VIOLET_HEX = 0xc084fc;

export class StarlightConvoyVisuals {
  readonly root = new THREE.Group();

  private laneGroup = new THREE.Group();
  private fleetGroup = new THREE.Group();
  private shuttleGroup = new THREE.Group();
  private crateGroup = new THREE.Group();
  private relayGroup = new THREE.Group();
  private remoteGroup = new THREE.Group();
  private aiGroup = new THREE.Group();
  private trooperBatchGroup = new THREE.Group();
  private eventGroup = new THREE.Group();

  private shuttles = new Map<string, ShuttleVisual>();
  private crates = new Map<string, CrateVisual>();
  private relays = new Map<string, RelayVisual>();
  private remotes = new Map<string, RemotePilotVisual>();
  private aiVisuals = new Map<string, AiUnitVisual>();
  private trooperStates = new Map<string, InstancedTrooperState>();
  private trooperBatches: Record<'blue' | 'red', TrooperInstancedBatch>;
  private trooperMarkRingMesh: THREE.InstancedMesh;

  // Reusable zero-GC scratch containers for 60Hz updates
  private readonly scratchShuttleIds = new Set<string>();
  private readonly scratchCrateIds = new Set<string>();
  private readonly scratchRelayIds = new Set<string>();
  private readonly scratchRemoteIds = new Set<string>();
  private readonly scratchAiIds = new Set<string>();
  private readonly scratchTrooperIds = new Set<string>();
  private readonly scratchMatrix = new THREE.Matrix4();
  private readonly scratchPlumeMatrix = new THREE.Matrix4();
  private readonly scratchLocalMatrix = new THREE.Matrix4();
  private readonly scratchPos = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly scratchScale = new THREE.Vector3();
  private readonly scratchEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly scratchPlumeQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
  private readonly scratchMarkQuat = new THREE.Quaternion();
  private readonly interpolator = new EntityInterpolator();
  private readonly scratchPose: InterpolatedPose = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    pitch: 0,
    alive: false,
    valid: false,
  };

  // Shared materials & geometries
  private hullMat: THREE.MeshStandardMaterial;
  private darkMat: THREE.MeshStandardMaterial;
  private crateGeo: THREE.CylinderGeometry;
  private crateCoreGeo: THREE.OctahedronGeometry;
  private shieldGeo: THREE.SphereGeometry;
  private relayBaseGeo: THREE.CylinderGeometry;

  // Dynamic event reusable visuals
  private eventTelegraphRing: THREE.Mesh;
  private eventTelegraphMat: THREE.MeshBasicMaterial;
  private meteorGroup: THREE.Group;
  private empGroup: THREE.Group;
  private relicGroup: THREE.Group;
  private freighterGroup: THREE.Group;
  private fleetShips: Array<{ mesh: THREE.Group; baseY: number; phase: number; speed: number }> = [];

  private quality: QualityTier = 'high';

  constructor(private textures: StarlightTexturePack) {
    this.root.add(this.laneGroup);
    this.root.add(this.fleetGroup);
    this.root.add(this.shuttleGroup);
    this.root.add(this.crateGroup);
    this.root.add(this.relayGroup);
    this.root.add(this.remoteGroup);
    this.root.add(this.aiGroup);
    this.root.add(this.trooperBatchGroup);
    this.root.add(this.eventGroup);

    const buildTrooperBatch = (team: 'blue' | 'red'): TrooperInstancedBatch => {
      const assets = getSpaceTrooperInstancedAssets(team, textures);
      const bodyMeshes = assets.geometries.map((geo, i) => {
        const im = new THREE.InstancedMesh(geo, assets.materials[i], MAX_INSTANCED_TROOPERS_PER_TEAM);
        im.count = 0;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        this.trooperBatchGroup.add(im);
        return im;
      });
      const plumeMesh = new THREE.InstancedMesh(
        assets.plumeGeometry,
        assets.plumeMaterial,
        MAX_INSTANCED_TROOPERS_PER_TEAM * 2,
      );
      plumeMesh.count = 0;
      plumeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      plumeMesh.frustumCulled = false;
      this.trooperBatchGroup.add(plumeMesh);
      return { bodyMeshes, plumeMesh };
    };
    this.trooperBatches = {
      blue: buildTrooperBatch('blue'),
      red: buildTrooperBatch('red'),
    };
    this.trooperMarkRingMesh = new THREE.InstancedMesh(
      new THREE.TorusGeometry(2.6, 0.16, 6, 24),
      new THREE.MeshBasicMaterial({ color: VIOLET_HEX }),
      MAX_INSTANCED_TROOPERS_PER_TEAM * 2,
    );
    this.trooperMarkRingMesh.count = 0;
    this.trooperMarkRingMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trooperMarkRingMesh.frustumCulled = false;
    this.trooperBatchGroup.add(this.trooperMarkRingMesh);

    this.hullMat = new THREE.MeshStandardMaterial({
      color: 0xb7c6d9,
      map: textures.hullPanelMap,
      bumpMap: textures.hullBumpMap,
      bumpScale: 0.04,
      metalness: 0.68,
      roughness: 0.34,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x263244,
      metalness: 0.78,
      roughness: 0.42,
    });
    this.crateGeo = new THREE.CylinderGeometry(2.8, 2.8, 3.6, 6);
    this.crateCoreGeo = new THREE.OctahedronGeometry(1.55, 0);
    this.shieldGeo = new THREE.SphereGeometry(1, 20, 14);
    this.relayBaseGeo = new THREE.CylinderGeometry(1.1, 2.1, 4.2, 6);

    this.buildConvoyLanes();
    this.buildDistantCapitalFleet();

    // Dynamic event shared meshes
    this.eventTelegraphMat = new THREE.MeshBasicMaterial({
      color: GOLD_HEX,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.eventTelegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1.0, 48),
      this.eventTelegraphMat,
    );
    this.eventTelegraphRing.rotation.x = -Math.PI / 2;
    this.eventTelegraphRing.visible = false;
    this.eventGroup.add(this.eventTelegraphRing);

    this.meteorGroup = this.buildMeteorVisual();
    this.empGroup = this.buildEmpStormVisual();
    this.relicGroup = this.buildRelicVisual();
    this.freighterGroup = this.buildOrbitalFreighterVisual();
    this.eventGroup.add(this.meteorGroup, this.empGroup, this.relicGroup, this.freighterGroup);
  }

  setQuality(tier: QualityTier): void {
    this.quality = tier;
    this.fleetGroup.visible = tier !== 'low';
    this.laneGroup.visible = true;
    this.laneGroup.children.forEach((child, idx) => {
      // Keep station-entrance approach gates visible across all quality tiers for marker-free navigation!
      if (child.userData.entryGate) {
        child.visible = true;
      } else if (child.userData.cosmeticBeacon) {
        child.visible = tier === 'high';
      } else {
        child.visible = tier !== 'low' || idx % 2 === 0;
      }
    });
  }

  private buildConvoyLanes(): void {
    const stations: Array<'A' | 'B' | 'C'> = ['A', 'B', 'C'];
    const teams: Array<'blue' | 'red'> = ['blue', 'red'];
    const beaconGeo = new THREE.TorusGeometry(4.4, 0.12, 6, 20);

    for (const st of stations) {
      for (const team of teams) {
        const waypoints = buildConvoyRoute(st, team).map((p) => new THREE.Vector3(p.x, p.y, p.z));
        const curve = new THREE.CatmullRomCurve3(waypoints);
        const pts = curve.getPoints(36);
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineBasicMaterial({
          color: team === 'blue' ? 0x38bdf8 : 0xf43f5e,
          transparent: true,
          opacity: st === 'B' ? 0.28 : 0.18,
        });
        const line = new THREE.Line(lineGeo, lineMat);
        this.laneGroup.add(line);

        // Mid-lane route beacons strictly along open deep-space corridor (zero fake hoops near station portals!)
        const ringMat = new THREE.MeshBasicMaterial({
          color: team === 'blue' ? 0x38bdf8 : 0xf43f5e,
          transparent: true,
          opacity: 0.22,
        });
        for (const t of [0.35, 0.68]) {
          const p = curve.getPointAt(t);
          const tan = curve.getTangentAt(t);
          const ring = new THREE.Mesh(beaconGeo, ringMat);
          ring.position.copy(p);
          ring.lookAt(p.clone().add(tan));
          ring.userData.cosmeticBeacon = true;
          this.laneGroup.add(ring);
        }
      }
    }
  }

  private buildDistantCapitalFleet(): void {
    const shipConfigs = [
      { x: -640, y: 155, z: 760, rotY: 0.35, scale: 2.3, team: 'blue' as const },
      { x: 520, y: 120, z: 810, rotY: -0.4, scale: 1.9, team: 'blue' as const },
      { x: 180, y: 240, z: 920, rotY: -0.1, scale: 2.8, team: 'blue' as const },
      { x: 640, y: 148, z: -760, rotY: Math.PI + 0.35, scale: 2.3, team: 'red' as const },
      { x: -520, y: 112, z: -810, rotY: Math.PI - 0.4, scale: 1.9, team: 'red' as const },
      { x: -180, y: 235, z: -920, rotY: Math.PI + 0.1, scale: 2.8, team: 'red' as const },
    ];

    const bodyGeo = new THREE.BoxGeometry(22, 12, 96);
    const prowGeo = new THREE.ConeGeometry(13, 32, 4);
    const bridgeGeo = new THREE.BoxGeometry(10, 12, 22);
    const engGeo = new THREE.CylinderGeometry(3.8, 4.6, 10, 10);

    shipConfigs.forEach((cfg, idx) => {
      const g = new THREE.Group();
      g.position.set(cfg.x, cfg.y, cfg.z + Math.sign(cfg.z) * 1050); // keep scenery outside flight bounds
      g.rotation.y = cfg.rotY;
      g.scale.setScalar(cfg.scale);

      const hull = new THREE.Mesh(bodyGeo, this.darkMat);
      g.add(hull);

      const prow = new THREE.Mesh(prowGeo, this.hullMat);
      prow.rotation.x = Math.PI / 2;
      prow.rotation.y = Math.PI / 4;
      prow.position.z = -62;
      g.add(prow);

      const bridge = new THREE.Mesh(bridgeGeo, this.hullMat);
      bridge.position.set(0, 10, 16);
      g.add(bridge);

      const glowMat = new THREE.MeshBasicMaterial({
        color: cfg.team === 'blue' ? BLUE_HEX : RED_HEX,
      });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(23, 1.2, 68), glowMat);
      strip.position.y = 1.5;
      g.add(strip);

      for (const sx of [-7, 7]) {
        const eng = new THREE.Mesh(engGeo, this.darkMat);
        eng.rotation.x = Math.PI / 2;
        eng.position.set(sx, -1, 51);
        g.add(eng);
        const flare = new THREE.Mesh(new THREE.CircleGeometry(3.4, 10), glowMat);
        flare.position.set(sx, -1, 56.2);
        g.add(flare);
      }

      this.fleetGroup.add(g);
      this.fleetShips.push({
        mesh: g,
        baseY: cfg.y,
        phase: idx * 1.3,
        speed: 0.25 + (idx % 3) * 0.08,
      });
    });
  }

  private buildMeteorVisual(): THREE.Group {
    const g = new THREE.Group();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x4b423f,
      map: this.textures.rock,
      roughness: 0.85,
      metalness: 0.2,
    });
    const coreRock = new THREE.Mesh(new THREE.IcosahedronGeometry(14, 2), rockMat);
    g.add(coreRock);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0xfde68a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.4,
    });
    const shardGeo = new THREE.OctahedronGeometry(4.5, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const shard = new THREE.Mesh(shardGeo, crystalMat);
      shard.position.set(Math.cos(a) * 11, (i % 3 - 1) * 5.5, Math.sin(a) * 11);
      shard.scale.set(0.7, 1.9, 0.7);
      shard.rotation.set(a * 0.5, a, 0.6);
      g.add(shard);
    }
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(24, 0.45, 8, 48),
      new THREE.MeshBasicMaterial({
        color: GOLD_HEX,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.rotation.x = Math.PI / 2;
    g.add(halo);
    g.visible = false;
    return g;
  }

  private buildEmpStormVisual(): THREE.Group {
    const g = new THREE.Group();
    const sphereMat = new THREE.MeshBasicMaterial({
      color: VIOLET_HEX,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    g.add(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), sphereMat));
    const bandMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.008, 6, 48), bandMat);
      ring.rotation.set(i * 0.9, i * 1.1, 0);
      g.add(ring);
    }
    g.visible = false;
    return g;
  }

  private buildRelicVisual(): THREE.Group {
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.78,
      roughness: 0.25,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    const obelisk = new THREE.Mesh(new THREE.OctahedronGeometry(10, 0), stoneMat);
    obelisk.scale.set(0.8, 2.6, 0.8);
    g.add(obelisk);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(5.5, 0), glowMat);
    core.scale.set(1, 1.8, 1);
    g.add(core);
    for (let i = 0; i < 2; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(19 + i * 7, 0.4, 8, 48),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0x38bdf8 : GOLD_HEX,
          transparent: true,
          opacity: 0.75,
        }),
      );
      r.rotation.x = Math.PI / 2 + i * 0.55;
      g.add(r);
    }
    g.visible = false;
    return g;
  }

  private buildOrbitalFreighterVisual(): THREE.Group {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(28, 14, 110), this.hullMat);
    g.add(hull);
    const goldMat = new THREE.MeshBasicMaterial({ color: GOLD_HEX });
    const spine = new THREE.Mesh(new THREE.BoxGeometry(30, 1.8, 92), goldMat);
    g.add(spine);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.5, 18, 140, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: GOLD_HEX,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    beam.position.y = -72;
    g.add(beam);
    g.visible = false;
    return g;
  }

  private createShuttleVisual(sh: TransportShuttleNet): ShuttleVisual {
    const {
      group: g,
      plumeMat,
      plumeMeshes,
      shieldMesh,
      shieldMat,
      cargoMat,
      beamMesh,
      markers,
    } = buildShuttleFreighter(sh.team);

    const initialPose = computeShuttleDesiredPose(sh);
    g.position.set(sh.position.x, sh.position.y, sh.position.z);
    g.rotation.order = 'YXZ';
    g.rotation.set(initialPose.pitch, initialPose.yaw, 0, 'YXZ');

    const isThrusting = sh.status === 'en_route';
    const initPlumeZ = isThrusting ? 1.0 : 0.16;
    for (const pm of plumeMeshes) {
      pm.scale.set(isThrusting ? 1 : 0.65, isThrusting ? 1 : 0.65, initPlumeZ);
    }
    plumeMat.opacity = isThrusting ? 0.72 : 0.14;
    beamMesh.visible = sh.status === 'loading' || sh.status === 'docking';

    this.shuttleGroup.add(g);

    return {
      id: sh.id,
      team: sh.team,
      group: g,
      basePos: new THREE.Vector3(sh.position.x, sh.position.y, sh.position.z),
      targetPos: new THREE.Vector3(sh.position.x, sh.position.y, sh.position.z),
      currentYaw: initialPose.yaw,
      currentPitch: initialPose.pitch,
      currentRoll: 0,
      targetYaw: initialPose.yaw,
      targetPitch: initialPose.pitch,
      plumeMat,
      plumeMeshes,
      shieldMesh,
      shieldMat,
      cargoMat,
      beamMesh,
      markers,
    };
  }

  private createCrateVisual(crate: CargoCrateNet): CrateVisual {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(this.crateGeo, this.darkMat);
    g.add(shell);

    const coreMat = new THREE.MeshStandardMaterial({
      color: GOLD_HEX,
      emissive: GOLD_HEX,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    });
    const coreMesh = new THREE.Mesh(this.crateCoreGeo, coreMat);
    coreMesh.position.y = 2.6;
    g.add(coreMesh);

    const ringMat = new THREE.MeshBasicMaterial({
      color: GOLD_HEX,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.22, 8, 36), ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    g.add(ringMesh);

    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.85, 52, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color: GOLD_HEX,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    beacon.position.y = 24;
    g.add(beacon);

    g.position.set(crate.position.x, crate.position.y, crate.position.z);
    this.crateGroup.add(g);
    return { id: crate.id, group: g, coreMesh, ringMesh, ringMat };
  }

  private createRelayVisual(relay: DeployableRelayNet): RelayVisual {
    const g = new THREE.Group();
    const col = relay.team === 'blue' ? EMERALD_HEX : 0xfb923c;
    const base = new THREE.Mesh(this.relayBaseGeo, this.darkMat);
    g.add(base);

    const rotor = new THREE.Group();
    const emitter = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.4, 0),
      new THREE.MeshBasicMaterial({ color: col }),
    );
    emitter.position.y = 3.2;
    rotor.add(emitter);

    const fieldRing = new THREE.Mesh(
      new THREE.TorusGeometry(12, 0.22, 8, 36),
      new THREE.MeshBasicMaterial({
        color: col,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    fieldRing.rotation.x = Math.PI / 2;
    rotor.add(fieldRing);
    g.add(rotor);

    g.position.set(relay.position.x, relay.position.y, relay.position.z);
    this.relayGroup.add(g);
    return { id: relay.id, group: g, rotor };
  }

  private createRemotePilotVisual(p: RemotePlayerNet): RemotePilotVisual {
    const spec = getUnitSpec(p.unitId);
    const rig = buildTransformableUnit(spec, p.team, this.textures);
    rig.root.position.set(p.position.x, p.position.y, p.position.z);

    const shieldDome = new THREE.Mesh(
      this.shieldGeo,
      new THREE.MeshBasicMaterial({
        color: p.team === 'blue' ? BLUE_HEX : RED_HEX,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    shieldDome.scale.setScalar(14);
    shieldDome.visible = false;
    rig.root.add(shieldDome);

    const markRing = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.18, 6, 24),
      new THREE.MeshBasicMaterial({ color: VIOLET_HEX }),
    );
    markRing.rotation.x = Math.PI / 2;
    markRing.position.y = 4.5;
    markRing.visible = false;
    rig.root.add(markRing);

    this.remoteGroup.add(rig.root);
    return {
      id: p.id,
      unitId: p.unitId,
      team: p.team,
      rig,
      targetPos: new THREE.Vector3(p.position.x, p.position.y, p.position.z),
      currentYaw: p.yaw,
      currentPitch: p.pitch,
      targetYaw: p.yaw,
      targetPitch: p.pitch,
      morphT: p.form === 'ship' ? 1 : 0,
      isHighDetail: true,
      shieldDome,
      markRing,
    };
  }

  private createAiUnitVisual(ai: AiUnitNet): AiUnitVisual {
    const isPatrol = ai.archetype === 'patrol';
    let root: THREE.Group;
    let rigAce: TransformableUnitRig | undefined;
    let rigTrooper: SpaceTrooperRig | undefined;

    if (isPatrol) {
      rigTrooper = buildSpaceTrooperModel(ai.team, this.textures);
      root = rigTrooper.root;
      root.scale.setScalar(1.32);
    } else {
      const spec = getUnitSpec(ai.unitId);
      rigAce = buildTransformableUnit(spec, ai.team, this.textures);
      root = rigAce.root;
    }

    root.position.set(ai.position.x, ai.position.y, ai.position.z);

    const markRing = new THREE.Mesh(
      new THREE.TorusGeometry(isPatrol ? 2.6 : 4.1, 0.16, 6, 24),
      new THREE.MeshBasicMaterial({ color: VIOLET_HEX }),
    );
    markRing.rotation.x = Math.PI / 2;
    markRing.position.y = isPatrol ? 2.8 : 4.4;
    markRing.visible = false;
    root.add(markRing);

    this.aiGroup.add(root);
    return {
      id: ai.id,
      archetype: ai.archetype,
      unitId: ai.unitId,
      team: ai.team,
      root,
      rigAce,
      rigTrooper,
      targetPos: new THREE.Vector3(ai.position.x, ai.position.y, ai.position.z),
      currentYaw: ai.yaw,
      targetYaw: ai.yaw,
      targetPitch: 0,
      morphT: ai.state === 'retreat' || ai.state === 'regroup' ? 1 : 0,
      isHighDetail: true,
      inRange: true,
      markRing,
    };
  }

  resetTimeline(): void {
    this.interpolator.reset();
  }

  ingestSnapshot(snap: StarlightSimSnapshot): void {
    this.interpolator.ingestSnapshot(snap);
  }

  getRenderedAiPosition(id: string): THREE.Vector3 | null {
    const vis = this.aiVisuals.get(id);
    if (vis && vis.root.visible) return vis.root.position;
    const st = this.trooperStates.get(id);
    if (st && st.alive) return st.pos;
    return null;
  }

  getRenderedRemotePosition(id: string): THREE.Vector3 | null {
    const vis = this.remotes.get(id);
    if (vis && vis.rig.root.visible) return vis.rig.root.position;
    return null;
  }

  syncAndAnimate(
    dt: number,
    elapsed: number,
    snap: StarlightSimSnapshot | null,
    localPlayerId: string,
    cameraPosition: THREE.Vector3,
    frameDelta = dt,
  ): void {
    const detailRangeSq = (this.quality === 'low' ? 65 : this.quality === 'high' ? 155 : 105) ** 2;
    const detailOffSq = detailRangeSq * 1.38;
    const orientBlend = 1 - Math.exp(-12 * Math.max(0.001, dt));
    // Animate distant capital fleet subtle orbital hover
    if (this.fleetGroup.visible) {
      for (const s of this.fleetShips) {
        s.mesh.position.y = s.baseY + Math.sin(elapsed * s.speed + s.phase) * 4.5;
      }
    }

    if (!snap) return;
    // Defensive idempotent ingest (real online frames are already ingested immediately on WS receipt)
    this.interpolator.ingestSnapshot(snap);
    this.interpolator.advanceClock(frameDelta);

    // 1. Shuttles — unified orientation, smooth turn banking, slope pitch & docked plume retraction
    const activeShuttleIds = this.scratchShuttleIds;
    activeShuttleIds.clear();
    for (const sh of snap.shuttles) {
      activeShuttleIds.add(sh.id);
      let vis = this.shuttles.get(sh.id);
      if (!vis) {
        vis = this.createShuttleVisual(sh);
        this.shuttles.set(sh.id, vis);
      }
      vis.targetPos.set(sh.position.x, sh.position.y, sh.position.z);
      const desired = computeShuttleDesiredPose(sh);
      vis.targetYaw = desired.yaw;
      vis.targetPitch = desired.pitch;

      if (vis.basePos.distanceToSquared(vis.targetPos) > 90 * 90) {
        // Large snap (e.g. reconnect / teleport): jump cleanly without sweeping through geometry
        vis.basePos.copy(vis.targetPos);
        vis.currentYaw = vis.targetYaw;
        vis.currentPitch = vis.targetPitch;
        vis.currentRoll = 0;
      } else {
        vis.basePos.lerp(vis.targetPos, Math.min(1, dt * 10));
        const yawErr = wrapAngle(vis.targetYaw - vis.currentYaw);
        const yawBlend = 1 - Math.exp(-8.5 * Math.max(0.001, dt));
        vis.currentYaw = wrapAngle(vis.currentYaw + yawErr * yawBlend);

        const pitchBlend = 1 - Math.exp(-6.5 * Math.max(0.001, dt));
        vis.currentPitch += (vis.targetPitch - vis.currentPitch) * pitchBlend;

        const targetRoll =
          sh.status === 'en_route'
            ? THREE.MathUtils.clamp(-yawErr * 0.9, -0.22, 0.22)
            : 0;
        const rollBlend = 1 - Math.exp(-5.5 * Math.max(0.001, dt));
        vis.currentRoll += (targetRoll - vis.currentRoll) * rollBlend;
      }

      const hoverBob = Math.sin(elapsed * 2.4 + sh.progress * 10) * 0.05;
      vis.group.position.set(vis.basePos.x, vis.basePos.y + hoverBob, vis.basePos.z);
      vis.group.rotation.set(vis.currentPitch, vis.currentYaw, vis.currentRoll, 'YXZ');

      const shieldActive = sh.shieldedByUnit || sh.shield > 0;
      vis.shieldMesh.visible = shieldActive;
      if (shieldActive) {
        const s = sh.shieldedByUnit ? 1.06 : 0.96;
        vis.shieldMesh.scale.set(9.0 * s, 6.2 * s, 12.4 * s);
        vis.shieldMat.uniforms.uTime.value = elapsed;
        vis.shieldMat.uniforms.uBoost.value = sh.shieldedByUnit ? 1 : 0;
      }

      const isDockedState = sh.status === 'loading' || sh.status === 'docking';
      vis.beamMesh.visible = isDockedState;

      // Retract and dim main thruster plumes while docked/loading; full burn during en_route
      const targetPlumeZ = isDockedState ? 0.18 : 0.96 + Math.sin(elapsed * 24) * 0.12;
      const targetPlumeXY = isDockedState ? 0.45 : 1.0;
      const plumeBlend = 1 - Math.exp(-10 * Math.max(0.001, dt));
      for (const pm of vis.plumeMeshes) {
        pm.scale.x += (targetPlumeXY - pm.scale.x) * plumeBlend;
        pm.scale.y += (targetPlumeXY - pm.scale.y) * plumeBlend;
        pm.scale.z += (targetPlumeZ - pm.scale.z) * plumeBlend;
      }
      vis.plumeMat.opacity = isDockedState
        ? 0.14
        : 0.82 + Math.sin(elapsed * 24) * 0.14;
      vis.cargoMat.emissiveIntensity = sh.underAttack ? 2.4 : 1.15;
    }
    this.shuttles.forEach((vis, id) => {
      if (!activeShuttleIds.has(id)) {
        this.shuttleGroup.remove(vis.group);
        this.shuttles.delete(id);
      }
    });

    // 2. Salvageable Cargo Crates
    const activeCrateIds = this.scratchCrateIds;
    activeCrateIds.clear();
    for (const c of snap.crates) {
      activeCrateIds.add(c.id);
      let vis = this.crates.get(c.id);
      if (!vis) {
        vis = this.createCrateVisual(c);
        this.crates.set(c.id, vis);
      }
      vis.group.position.set(
        c.position.x,
        c.position.y + Math.sin(elapsed * 2.6) * 0.9,
        c.position.z,
      );
      vis.coreMesh.rotation.y += dt * 2.2;
      vis.ringMesh.rotation.z += dt * 1.4;
      const ringColor =
        c.claimingTeam === 'blue' ? BLUE_HEX : c.claimingTeam === 'red' ? RED_HEX : GOLD_HEX;
      vis.ringMat.color.setHex(ringColor);
      vis.ringMesh.scale.setScalar(1 + c.claimProgress * 0.35);
    }
    this.crates.forEach((vis, id) => {
      if (!activeCrateIds.has(id)) {
        this.crateGroup.remove(vis.group);
        this.crates.delete(id);
      }
    });

    // 3. Engineer Deployable Relays
    const activeRelayIds = this.scratchRelayIds;
    activeRelayIds.clear();
    for (const r of snap.relays) {
      activeRelayIds.add(r.id);
      let vis = this.relays.get(r.id);
      if (!vis) {
        vis = this.createRelayVisual(r);
        this.relays.set(r.id, vis);
      }
      vis.rotor.rotation.y += dt * 1.9;
    }
    this.relays.forEach((vis, id) => {
      if (!activeRelayIds.has(id)) {
        this.relayGroup.remove(vis.group);
        this.relays.delete(id);
      }
    });

    // 4. Remote Multiplayer Pilots
    const activeRemoteIds = this.scratchRemoteIds;
    activeRemoteIds.clear();
    for (const p of snap.players) {
      if (p.id === localPlayerId || !p.connected) continue;
      activeRemoteIds.add(p.id);
      let vis = this.remotes.get(p.id);
      if (!vis || vis.unitId !== p.unitId || vis.team !== p.team) {
        if (vis) this.remoteGroup.remove(vis.rig.root);
        vis = this.createRemotePilotVisual(p);
        this.remotes.set(p.id, vis);
      }
      vis.rig.root.visible = p.alive;
      if (!p.alive) continue;
      if (this.interpolator.sample(`pl:${p.id}`, dt, this.scratchPose)) {
        if (!this.scratchPose.alive) {
          vis.rig.root.visible = false;
          continue;
        }
        vis.rig.root.position.set(this.scratchPose.x, this.scratchPose.y, this.scratchPose.z);
        vis.currentYaw = this.scratchPose.yaw;
        vis.currentPitch = this.scratchPose.pitch;
      } else {
        vis.targetPos.set(p.position.x, p.position.y, p.position.z);
        if (vis.rig.root.position.distanceToSquared(vis.targetPos) > 120 * 120) {
          vis.rig.root.position.copy(vis.targetPos);
          vis.currentYaw = p.yaw;
          vis.currentPitch = p.pitch;
        } else {
          vis.rig.root.position.lerp(vis.targetPos, 1 - Math.exp(-14 * dt));
          vis.currentYaw = wrapAngle(vis.currentYaw + wrapAngle(p.yaw - vis.currentYaw) * orientBlend);
          vis.currentPitch += (p.pitch - vis.currentPitch) * orientBlend;
        }
      }
      vis.rig.root.rotation.set(vis.currentPitch * 0.45, vis.currentYaw, 0, 'YXZ');
      const targetMorph = p.form === 'ship' ? 1 : 0;
      vis.morphT += (targetMorph - vis.morphT) * Math.min(1, dt * 7);
      const distSq = vis.rig.root.position.distanceToSquared(cameraPosition);
      vis.isHighDetail = vis.isHighDetail ? distSq < detailOffSq : distSq < detailRangeSq;
      vis.rig.applyMorph(
        vis.morphT,
        elapsed,
        p.chassisHeat > 30 ? 0.9 : 0.4,
        p.chassisHeat > 60 ? 1 : 0,
        0,
        0,
        false,
        false,
        p.shield / Math.max(1, p.maxShield),
        p.shieldDomeUntil > snap.matchTime ? (p.team === 'blue' ? BLUE_HEX : RED_HEX) : null,
        p.firing,
      );
      vis.rig.setDetail(vis.isHighDetail, vis.morphT);
      vis.rig.updateTemperature(p.weaponHeat / 100, p.chassisHeat / 100, 0);
      vis.shieldDome.visible = p.shieldDomeUntil > snap.matchTime;
      vis.markRing.visible = p.markedUntil > snap.matchTime;
      if (vis.markRing.visible) vis.markRing.rotation.z += dt * 3;
    }
    this.remotes.forEach((vis, id) => {
      if (!activeRemoteIds.has(id)) {
        this.remoteGroup.remove(vis.rig.root);
        this.remotes.delete(id);
      }
    });

    // 5. Server-Authoritative Tactical AI Mechs (full transformable rigs) + Fixed NPC Troopers (GPU InstancedMesh)
    const activeAiIds = this.scratchAiIds;
    activeAiIds.clear();
    const activeTrooperIds = this.scratchTrooperIds;
    activeTrooperIds.clear();

    let blueTrooperCount = 0;
    let redTrooperCount = 0;
    let markedTrooperCount = 0;
    // Generous hysteresis prevents pop-in/pop-out blinking at range edges
    const trooperCullOnSq = (this.quality === 'low' ? 480 : 680) ** 2;
    const trooperCullOffSq = (this.quality === 'low' ? 560 : 780) ** 2;
    const mechCullOnSq = 760 ** 2;
    const mechCullOffSq = 860 ** 2;

    for (const ai of snap.aiUnits ?? []) {
      const isNpcTrooper = ai.unitClass === 'npc_trooper' || (!ai.unitClass && ai.archetype === 'patrol');
      if (isNpcTrooper) {
        activeTrooperIds.add(ai.id);
        let st = this.trooperStates.get(ai.id);
        if (!st) {
          let phaseHash = 0;
          for (let c = 0; c < ai.id.length; c++) phaseHash = phaseHash * 31 + ai.id.charCodeAt(c);
          st = {
            id: ai.id,
            team: ai.team,
            pos: new THREE.Vector3(ai.position.x, ai.position.y, ai.position.z),
            targetPos: new THREE.Vector3(ai.position.x, ai.position.y, ai.position.z),
            currentYaw: ai.yaw,
            plumePhase: (phaseHash % 628) * 0.01,
            alive: ai.alive,
            visible: true,
            marked: false,
          };
          this.trooperStates.set(ai.id, st);
        }
        st.alive = ai.alive;
        st.team = ai.team;
        st.marked = (ai.markedUntil ?? 0) > snap.matchTime;
        if (!ai.alive) {
          st.visible = false;
          continue;
        }
        if (this.interpolator.sample(`ai:${ai.id}`, dt, this.scratchPose)) {
          if (!this.scratchPose.alive) {
            st.visible = false;
            continue;
          }
          st.pos.set(this.scratchPose.x, this.scratchPose.y, this.scratchPose.z);
          st.currentYaw = this.scratchPose.yaw;
        } else {
          st.targetPos.set(ai.position.x, ai.position.y, ai.position.z);
          if (st.pos.distanceToSquared(st.targetPos) > 120 * 120) {
            st.pos.copy(st.targetPos);
            st.currentYaw = ai.yaw;
          } else {
            st.pos.lerp(st.targetPos, 1 - Math.exp(-14 * dt));
            st.currentYaw = wrapAngle(st.currentYaw + wrapAngle(ai.yaw - st.currentYaw) * orientBlend);
          }
        }
        const camDistSq = cameraPosition.distanceToSquared(st.pos);
        const inRange = st.visible ? camDistSq <= trooperCullOffSq : camDistSq <= trooperCullOnSq;
        st.visible = inRange;
        if (!inRange) continue;

        const batch = this.trooperBatches[ai.team];
        const slot = ai.team === 'blue' ? blueTrooperCount : redTrooperCount;
        if (slot >= MAX_INSTANCED_TROOPERS_PER_TEAM) continue;
        if (ai.team === 'blue') blueTrooperCount++;
        else redTrooperCount++;

        this.scratchEuler.set(0, st.currentYaw, 0, 'YXZ');
        this.scratchQuat.setFromEuler(this.scratchEuler);
        this.scratchScale.setScalar(TROOPER_SCALE);
        this.scratchMatrix.compose(st.pos, this.scratchQuat, this.scratchScale);
        for (let mIdx = 0; mIdx < batch.bodyMeshes.length; mIdx++) {
          batch.bodyMeshes[mIdx].setMatrixAt(slot, this.scratchMatrix);
        }

        const fl = 0.8 + Math.sin(elapsed * 22 + st.plumePhase) * 0.2;
        this.scratchScale.set(1, fl, 1);
        this.scratchPos.set(-0.12, -0.55, 0.4);
        this.scratchLocalMatrix.compose(this.scratchPos, this.scratchPlumeQuat, this.scratchScale);
        this.scratchPlumeMatrix.multiplyMatrices(this.scratchMatrix, this.scratchLocalMatrix);
        batch.plumeMesh.setMatrixAt(slot * 2, this.scratchPlumeMatrix);

        this.scratchPos.set(0.12, -0.55, 0.4);
        this.scratchLocalMatrix.compose(this.scratchPos, this.scratchPlumeQuat, this.scratchScale);
        this.scratchPlumeMatrix.multiplyMatrices(this.scratchMatrix, this.scratchLocalMatrix);
        batch.plumeMesh.setMatrixAt(slot * 2 + 1, this.scratchPlumeMatrix);

        if (st.marked && markedTrooperCount < MAX_INSTANCED_TROOPERS_PER_TEAM * 2) {
          this.scratchEuler.set(Math.PI / 2, 0, elapsed * 3, 'YXZ');
          this.scratchMarkQuat.setFromEuler(this.scratchEuler);
          this.scratchPos.set(st.pos.x, st.pos.y + 3.4, st.pos.z);
          this.scratchScale.set(1, 1, 1);
          this.scratchLocalMatrix.compose(this.scratchPos, this.scratchMarkQuat, this.scratchScale);
          this.trooperMarkRingMesh.setMatrixAt(markedTrooperCount++, this.scratchLocalMatrix);
        }
        continue;
      }

      // Tier 1: Tactical AI Mechs (full transformable 3D unit rig, always pose-tracked via EntityInterpolator)
      activeAiIds.add(ai.id);
      let vis = this.aiVisuals.get(ai.id);
      if (!vis || vis.unitId !== ai.unitId || vis.team !== ai.team || vis.archetype !== ai.archetype) {
        if (vis) this.aiGroup.remove(vis.root);
        vis = this.createAiUnitVisual(ai);
        this.aiVisuals.set(ai.id, vis);
      }
      if (!ai.alive) {
        vis.root.visible = false;
        continue;
      }
      if (this.interpolator.sample(`ai:${ai.id}`, dt, this.scratchPose)) {
        if (!this.scratchPose.alive) {
          vis.root.visible = false;
          continue;
        }
        vis.root.position.set(this.scratchPose.x, this.scratchPose.y, this.scratchPose.z);
        vis.currentYaw = this.scratchPose.yaw;
      } else {
        vis.targetPos.set(ai.position.x, ai.position.y, ai.position.z);
        if (vis.root.position.distanceToSquared(vis.targetPos) > 120 * 120) {
          vis.root.position.copy(vis.targetPos);
          vis.currentYaw = ai.yaw;
        } else {
          vis.root.position.lerp(vis.targetPos, 1 - Math.exp(-14 * dt));
          vis.currentYaw = wrapAngle(vis.currentYaw + wrapAngle(ai.yaw - vis.currentYaw) * orientBlend);
        }
      }
      const distSq = vis.root.position.distanceToSquared(cameraPosition);
      vis.inRange = vis.inRange ? distSq <= mechCullOffSq : distSq <= mechCullOnSq;
      vis.root.visible = vis.inRange;
      if (!vis.inRange) continue;

      vis.root.rotation.set(0, vis.currentYaw, 0, 'YXZ');
      if (vis.rigAce) {
        const isCruising = ai.state === 'retreat' || ai.state === 'regroup' || ai.state === 'escort';
        const targetMorph = isCruising ? 1 : 0;
        vis.morphT += (targetMorph - vis.morphT) * Math.min(1, dt * 7);
        vis.isHighDetail = vis.isHighDetail ? distSq < detailOffSq : distSq < detailRangeSq;
        vis.rigAce.applyMorph(
          vis.morphT,
          elapsed,
          isCruising ? 0.9 : 0.48,
          isCruising ? 0.65 : 0,
          0,
          ai.state === 'attack' || ai.state === 'defend' ? 0.25 : 0,
          false,
          false,
          ai.shield / Math.max(1, ai.maxShield),
          (ai.markedUntil ?? 0) > snap.matchTime ? VIOLET_HEX : null,
          ai.state === 'attack' || ai.state === 'defend',
        );
        vis.rigAce.setDetail(vis.isHighDetail, vis.morphT);
      }
      vis.markRing.visible = (ai.markedUntil ?? 0) > snap.matchTime;
      if (vis.markRing.visible) vis.markRing.rotation.z += dt * 3;
    }

    // Finalize instanced GPU counts & upload dirty buffers
    for (const [team, count] of [
      ['blue', blueTrooperCount],
      ['red', redTrooperCount],
    ] as const) {
      const batch = this.trooperBatches[team];
      for (let i = 0; i < batch.bodyMeshes.length; i++) {
        batch.bodyMeshes[i].count = count;
        if (count > 0) batch.bodyMeshes[i].instanceMatrix.needsUpdate = true;
      }
      batch.plumeMesh.count = count * 2;
      if (count > 0) batch.plumeMesh.instanceMatrix.needsUpdate = true;
    }
    this.trooperMarkRingMesh.count = markedTrooperCount;
    if (markedTrooperCount > 0) this.trooperMarkRingMesh.instanceMatrix.needsUpdate = true;

    this.trooperStates.forEach((_st, id) => {
      if (!activeTrooperIds.has(id)) this.trooperStates.delete(id);
    });
    this.aiVisuals.forEach((vis, id) => {
      if (!activeAiIds.has(id)) {
        this.aiGroup.remove(vis.root);
        this.aiVisuals.delete(id);
      }
    });

    // 6. Dynamic Space Events
    this.updateDynamicEventVisual(dt, elapsed, snap.activeEvent);
  }

  private updateDynamicEventVisual(
    dt: number,
    elapsed: number,
    ev: DynamicEventNet | null,
  ): void {
    this.eventTelegraphRing.visible = false;
    this.meteorGroup.visible = false;
    this.empGroup.visible = false;
    this.relicGroup.visible = false;
    this.freighterGroup.visible = false;
    if (!ev) return;

    const pos = ev.position;
    if (ev.phase === 'telegraph') {
      this.eventTelegraphRing.visible = true;
      this.eventTelegraphRing.position.set(pos.x, pos.y, pos.z);
      const pulse = 0.85 + 0.15 * Math.sin(elapsed * 7);
      this.eventTelegraphRing.scale.setScalar(ev.radius * pulse);
      this.eventTelegraphMat.color.setHex(
        ev.kind === 'emp_storm' ? VIOLET_HEX : ev.kind === 'ancient_relic' ? BLUE_HEX : GOLD_HEX,
      );
      return;
    }

    if (ev.phase === 'active') {
      if (ev.kind === 'meteor_fall') {
        this.meteorGroup.visible = true;
        this.meteorGroup.position.set(pos.x, pos.y + Math.sin(elapsed * 1.4) * 2.5, pos.z);
        this.meteorGroup.rotation.y += dt * 0.45;
      } else if (ev.kind === 'emp_storm') {
        this.empGroup.visible = true;
        this.empGroup.position.set(pos.x, pos.y, pos.z);
        this.empGroup.scale.setScalar(ev.radius);
        this.empGroup.rotation.y += dt * 0.25;
        this.empGroup.rotation.z += dt * 0.14;
      } else if (ev.kind === 'ancient_relic') {
        this.relicGroup.visible = true;
        this.relicGroup.position.set(pos.x, pos.y + Math.sin(elapsed * 1.6) * 2.2, pos.z);
        this.relicGroup.rotation.y += dt * 0.65;
      } else if (ev.kind === 'orbital_supply') {
        this.freighterGroup.visible = true;
        const t = 1 - ev.timeRemaining / Math.max(1, ev.phaseDuration);
        this.freighterGroup.position.set(
          pos.x - 280 + t * 560,
          pos.y + 135,
          pos.z,
        );
        this.freighterGroup.rotation.y = Math.PI / 2;
      }
    }
  }

  getShuttleHitTargets(): Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> {
    const out: Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> = [];
    this.shuttles.forEach((v) => {
      out.push({ id: v.id, team: v.team, pos: v.group.position, radius: 9.2 });
    });
    return out;
  }

  getRemoteHitTargets(): Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> {
    const out: Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> = [];
    this.remotes.forEach((v) => {
      if (!v.rig.root.visible) return;
      out.push({ id: v.id, team: v.team, pos: v.rig.root.position, radius: 5.5 });
    });
    return out;
  }

  getAiHitTargets(): Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> {
    const out: Array<{ id: string; team: 'blue' | 'red'; pos: THREE.Vector3; radius: number }> = [];
    this.aiVisuals.forEach((v) => {
      if (!v.root.visible) return;
      out.push({
        id: v.id,
        team: v.team,
        pos: v.root.position,
        radius: 5.5,
      });
    });
    this.trooperStates.forEach((st) => {
      if (!st.alive || !st.visible) return;
      out.push({
        id: st.id,
        team: st.team,
        pos: st.pos,
        radius: 4.2,
      });
    });
    return out;
  }

  getQuality(): QualityTier {
    return this.quality;
  }
}
