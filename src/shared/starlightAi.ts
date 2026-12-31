import { nextCut } from './starlight/combatStyles.ts';
import { traits } from './starlight/roleTraits.ts';
import type {
  AiArchetypeId,
  AiDifficulty,
  AiFsmState,
  AiUnitClass,
  AiUnitNet,
  CargoCrateNet,
  DeployableRelayNet,
  DynamicEventNet,
  ResourceStationNet,
  StarlightTeam,
  StarlightUnitId,
  TransportShuttleNet,
  Vec3Net,
} from './starlightProtocol.ts';
import { resolveArenaCollision, resolveActorContacts, unitRadius } from './starlight/arenaCollision.ts';

export interface AiCombatTarget {
  carrying?: boolean;
  unitId?: StarlightUnitId;
  id: string;
  kind: 'player' | 'ai' | 'shuttle' | 'station';
  team: StarlightTeam;
  position: Vec3Net;
  hp: number;
  maxHp: number;
  isHeavy: boolean;
}

export interface AiContext {
  matchTime: number;
  stations: ResourceStationNet[];
  shuttles: TransportShuttleNet[];
  relays?: DeployableRelayNet[];
  crates: CargoCrateNet[];
  activeEvent: DynamicEventNet | null;
  blueEnergy: number;
  redEnergy: number;
  blueBase: Vec3Net;
  redBase: Vec3Net;
  targets: AiCombatTarget[];
  onAiDamage: (
    attacker: InternalAiUnit,
    targetKind: 'player' | 'ai' | 'shuttle' | 'station',
    targetId: string,
    damage: number,
  ) => void;
  onAiFire?: (
    attacker: InternalAiUnit,
    targetPos: Vec3Net,
    targetKind: 'player' | 'ai' | 'shuttle' | 'station',
    targetId: string,
    hit: boolean,
  ) => void;
  onAiAlert: (team: StarlightTeam, text: string, pos: Vec3Net) => void;
  onAiSpotEnemy: (team: StarlightTeam, targetKind: 'player' | 'ai', targetId: string, durationSec: number) => void;
}

export interface InternalAiUnit extends AiUnitNet {
  difficulty: AiDifficulty;
  markedUntil: number;
  spottedByBlueUntil: number;
  spottedByRedUntil: number;
  velocity: Vec3Net;
  respawnTimer: number;
  homeStationId: 'A' | 'B' | 'C';
  anchorPos: Vec3Net;
  anchorRadius: number;
  waypoint: Vec3Net;
  patrolAngle: number;
  assignedShuttleId: string | null;
  assignedStationId: 'A' | 'B' | 'C' | null;
  targetId: string | null;
  targetKind: 'player' | 'ai' | 'shuttle' | 'station' | null;
  lastCut?: number;
  lastCutAt?: number;
  fireCooldown: number;
  alertCooldown: number;
  strafeSign: number;
  decisionOffset: number;
  speed: number;
  damage: number;
  range: number;
  respawnDelay: number;
}

interface DifficultyTuning {
  decisionInterval: number;
  reactionFireDelay: number;
  accuracy: number;
  evadeFactor: number;
  retreatHpRatio: number;
  spotDuration: number;
}

const DIFFICULTY_TUNING: Record<AiDifficulty, DifficultyTuning> = {
  normal: {
    decisionInterval: 0.75,
    reactionFireDelay: 1.35,
    accuracy: 0.44,
    evadeFactor: 0.2,
    retreatHpRatio: 0.22,
    spotDuration: 4.5,
  },
  elite: {
    decisionInterval: 0.5,
    reactionFireDelay: 0.95,
    accuracy: 0.58,
    evadeFactor: 0.55,
    retreatHpRatio: 0.3,
    spotDuration: 7.0,
  },
  ace: {
    decisionInterval: 0.35,
    reactionFireDelay: 0.72,
    accuracy: 0.74,
    evadeFactor: 0.85,
    retreatHpRatio: 0.34,
    spotDuration: 9.5,
  },
};

const ARCHETYPE_SPECS: Record<
  AiArchetypeId,
  {
    unitId: StarlightUnitId;
    label: string;
    maxHp: number;
    maxShield: number;
    speed: number;
    damage: number;
    range: number;
  }
> = {
  patrol: {
    unitId: 'aegis-mk1',
    label: '巡逻兵',
    maxHp: 96,
    maxShield: 48,
    speed: 24,
    damage: 9,
    range: 185,
  },
  escort: {
    unitId: 'titan-tn99',
    label: '护航机甲',
    maxHp: 290,
    maxShield: 185,
    speed: 28,
    damage: 16,
    range: 215,
  },
  assault: {
    unitId: 'solaris-omega',
    label: '突击机甲',
    maxHp: 245,
    maxShield: 150,
    speed: 35,
    damage: 20,
    range: 235,
  },
  recon: {
    unitId: 'valkyrie-vx42',
    label: '侦察机甲',
    maxHp: 175,
    maxShield: 110,
    speed: 41,
    damage: 15,
    range: 270,
  },
};

const STATION_ANCHORS: Record<'A' | 'B' | 'C', Vec3Net> = {
  A: { x: -855, y: 62, z: -101.25 },
  B: { x: 0, y: 0, z: 0 },
  C: { x: 855, y: -54, z: 101.25 },
};

function dist3Sq(a: Vec3Net, b: Vec3Net): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

function dist3(a: Vec3Net, b: Vec3Net): number {
  return Math.sqrt(dist3Sq(a, b));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

export class StarlightAiDirector {
  units: InternalAiUnit[] = [];
  difficulty: AiDifficulty;
  private decisionAccumulator = 0;
  private rand: () => number;
  lastDecisionDurationMs = 0;

  constructor(difficulty: AiDifficulty, rand: () => number, blueBase: Vec3Net, redBase: Vec3Net) {
    this.difficulty = difficulty;
    this.rand = rand;
    this.spawnSquads(blueBase, redBase);
  }

  reset(difficulty: AiDifficulty, blueBase: Vec3Net, redBase: Vec3Net): void {
    this.difficulty = difficulty;
    this.decisionAccumulator = 0;
    this.spawnSquads(blueBase, redBase);
  }

  private spawnSquads(blueBase: Vec3Net, redBase: Vec3Net): void {
    this.units = [];

    // Tier 1: 6 Added Tactical AI Mechs per faction (12 total, all 6 chassis represented)
    const mechRoster: Array<{
      archetype: AiArchetypeId;
      unitId: StarlightUnitId;
      home: 'A' | 'B' | 'C';
      code: string;
    }> = [
      { archetype: 'assault', unitId: 'solaris-omega', home: 'B', code: '突击-01' },
      { archetype: 'assault', unitId: 'zephyr-rx07', home: 'C', code: '截击-02' },
      { archetype: 'escort', unitId: 'titan-tn99', home: 'B', code: '护航-03' },
      { archetype: 'escort', unitId: 'aegis-mk1', home: 'A', code: '支援-04' },
      { archetype: 'recon', unitId: 'valkyrie-vx42', home: 'C', code: '侦察-05' },
      { archetype: 'assault', unitId: 'exoskeleton-ex09', home: 'A', code: '游击-06' },
    ];

    // Tier 2: 24 server-simulated NPC troopers per faction (48 total) for lively battlefield density
    // Distributed across: 6 station garrisons (A/B/C), 4 carrier defense posts, 6 mid-lane and 8 advance posts
    type TrooperPost = {
      home: 'A' | 'B' | 'C';
      code: string;
      anchor: (team: StarlightTeam, base: Vec3Net) => Vec3Net;
      radius: number;
    };
    const trooperPosts: TrooperPost[] = [
      // Station A garrison fireteam (2)
      {
        home: 'A',
        code: 'A哨兵-1',
        anchor: (team) => ({
          x: STATION_ANCHORS.A.x - 42,
          y: STATION_ANCHORS.A.y + 20,
          z: STATION_ANCHORS.A.z + (team === 'blue' ? 74 : -74),
        }),
        radius: 34,
      },
      {
        home: 'A',
        code: 'A哨兵-2',
        anchor: (team) => ({
          x: STATION_ANCHORS.A.x + 42,
          y: STATION_ANCHORS.A.y + 18,
          z: STATION_ANCHORS.A.z + (team === 'blue' ? 68 : -68),
        }),
        radius: 34,
      },
      // Station B central core garrison fireteam (2)
      {
        home: 'B',
        code: 'B哨兵-1',
        anchor: (team) => ({
          x: -44,
          y: 22,
          z: team === 'blue' ? 76 : -76,
        }),
        radius: 36,
      },
      {
        home: 'B',
        code: 'B哨兵-2',
        anchor: (team) => ({
          x: 44,
          y: 18,
          z: team === 'blue' ? 76 : -76,
        }),
        radius: 36,
      },
      // Station C garrison fireteam (2)
      {
        home: 'C',
        code: 'C哨兵-1',
        anchor: (team) => ({
          x: STATION_ANCHORS.C.x - 42,
          y: STATION_ANCHORS.C.y + 20,
          z: STATION_ANCHORS.C.z + (team === 'blue' ? 74 : -74),
        }),
        radius: 34,
      },
      {
        home: 'C',
        code: 'C哨兵-2',
        anchor: (team) => ({
          x: STATION_ANCHORS.C.x + 42,
          y: STATION_ANCHORS.C.y + 18,
          z: STATION_ANCHORS.C.z + (team === 'blue' ? 68 : -68),
        }),
        radius: 34,
      },
      // Frontline mid-lane clash posts (6: central corridor + west lane + east lane)
      {
        home: 'B',
        code: '中线兵-1',
        anchor: (team) => ({ x: -28, y: 12, z: team === 'blue' ? 145 : -145 }),
        radius: 32,
      },
      {
        home: 'B',
        code: '中线兵-2',
        anchor: (team) => ({ x: 28, y: 16, z: team === 'blue' ? 145 : -145 }),
        radius: 32,
      },
      {
        home: 'A',
        code: '西翼兵-1',
        anchor: (team) => ({ x: -410, y: 34, z: team === 'blue' ? 118 : -118 }),
        radius: 36,
      },
      {
        home: 'A',
        code: '西翼兵-2',
        anchor: (team) => ({ x: -470, y: 26, z: team === 'blue' ? 156 : -156 }),
        radius: 36,
      },
      {
        home: 'C',
        code: '东翼兵-1',
        anchor: (team) => ({ x: 410, y: -14, z: team === 'blue' ? 118 : -118 }),
        radius: 36,
      },
      {
        home: 'C',
        code: '东翼兵-2',
        anchor: (team) => ({ x: 470, y: -22, z: team === 'blue' ? 156 : -156 }),
        radius: 36,
      },
      // Carrier forward defense perimeter (4)
      {
        home: 'B',
        code: '母舰卫兵-1',
        anchor: (team, base) => ({ x: base.x - 95, y: base.y + 18, z: base.z + (team === 'blue' ? -135 : 135) }),
        radius: 34,
      },
      {
        home: 'B',
        code: '母舰卫兵-2',
        anchor: (team, base) => ({ x: base.x + 95, y: base.y + 18, z: base.z + (team === 'blue' ? -135 : 135) }),
        radius: 34,
      },
      {
        home: 'A',
        code: '航道哨兵-1',
        anchor: (team, base) => ({ x: base.x - 240, y: base.y + 24, z: base.z + (team === 'blue' ? -290 : 290) }),
        radius: 40,
      },
      {
        home: 'C',
        code: '航道哨兵-2',
        anchor: (team, base) => ({ x: base.x + 240, y: base.y + 12, z: base.z + (team === 'blue' ? -290 : 290) }),
        radius: 40,
      },
    ];

    // Two extra fireteams at each side station, four around the central berth.
    // Inside patrol weapon range, outside the docking and capture volumes.
    for (const home of ['A', 'B', 'C'] as const) {
      const center = STATION_ANCHORS[home];
      for (const x of home === 'B' ? [-95, -54, 54, 95] : [-73, 73]) {
        trooperPosts.push({
          home,
          code: home + '突进' + (x < 0 ? '左' : '右') + (Math.abs(x) > 80 ? '2' : '1'),
          radius: 36,
          anchor: (team) => ({
            x: center.x + x,
            y: center.y + (x < 0 ? -24 : 34),
            z: center.z + (team === 'blue' ? 54 : -54),
          }),
        });
      }
    }
    (['blue', 'red'] as StarlightTeam[]).forEach((team) => {
      const base = team === 'blue' ? blueBase : redBase;
      const prefix = team === 'blue' ? '蓝翼' : '赤星';
      const tTag = team === 'blue' ? 'b' : 'r';

      // Spawn Tier 1: AI Mechs
      mechRoster.forEach((entry, idx) => {
        const spec = ARCHETYPE_SPECS[entry.archetype];
        const spawn: Vec3Net = {
          x: base.x + ((idx % 3) - 1) * 34,
          y: base.y + 12,
          z: base.z + (team === 'blue' ? -1 : 1) * (62 + Math.floor(idx / 3) * 22),
        };
        resolveArenaCollision(spawn, null, unitRadius({ unitId: entry.unitId }));
        this.units.push({
          id: `m-${tTag}-${idx + 1}`,
          name: `${prefix}${entry.code}`,
          team,
          unitClass: 'ai_mech',
          archetype: entry.archetype,
          unitId: entry.unitId,
          difficulty: this.difficulty,
          state: 'patrol',
          position: { ...spawn },
          yaw: team === 'blue' ? 0 : Math.PI,
          hp: spec.maxHp,
          maxHp: spec.maxHp,
          shield: spec.maxShield,
          maxShield: spec.maxShield,
          alive: true,
          markedUntil: 0,
          spottedByBlueUntil: 0,
          spottedByRedUntil: 0,
          velocity: { x: 0, y: 0, z: 0 },
          respawnTimer: 0,
          homeStationId: entry.home,
          anchorPos: { ...spawn },
          anchorRadius: 45,
          waypoint: { ...spawn },
          patrolAngle: idx * 1.15,
          assignedShuttleId: null,
          assignedStationId: entry.home,
          targetId: null,
          targetKind: null,
          fireCooldown: 0.35 + idx * 0.14,
          alertCooldown: 0,
          strafeSign: idx % 2 === 0 ? 1 : -1,
          decisionOffset: idx * 0.11,
          speed: entry.unitId === 'zephyr-rx07' ? 41 : spec.speed,
          damage: entry.unitId === 'zephyr-rx07' ? 38 : spec.damage,
          // Perception radius. Actual blade reach is checked at impact.
          range: spec.range,
          respawnDelay: 11.5,
        });
      });

      // Spawn Tier 2: Fixed / Garrison NPC Troopers
      const trooperSpec = ARCHETYPE_SPECS.patrol;
      trooperPosts.forEach((post, idx) => {
        const anchor = post.anchor(team, base);
        resolveArenaCollision(anchor, null, unitRadius({ unitId: trooperSpec.unitId }));
        const spawn: Vec3Net = { ...anchor };
        this.units.push({
          id: `n-${tTag}-${idx + 1}`,
          name: `${prefix}${post.code}`,
          team,
          unitClass: 'npc_trooper',
          archetype: 'patrol',
          unitId: trooperSpec.unitId,
          difficulty: this.difficulty,
          state: 'patrol',
          position: spawn,
          yaw: team === 'blue' ? 0 : Math.PI,
          hp: trooperSpec.maxHp,
          maxHp: trooperSpec.maxHp,
          shield: trooperSpec.maxShield,
          maxShield: trooperSpec.maxShield,
          alive: true,
          markedUntil: 0,
          spottedByBlueUntil: 0,
          spottedByRedUntil: 0,
          velocity: { x: 0, y: 0, z: 0 },
          respawnTimer: 0,
          homeStationId: post.home,
          anchorPos: { ...anchor },
          anchorRadius: post.radius,
          waypoint: { ...anchor },
          patrolAngle: idx * 0.92,
          assignedShuttleId: null,
          assignedStationId: post.home,
          targetId: null,
          targetKind: null,
          fireCooldown: 0.3 + (idx % 6) * 0.16,
          alertCooldown: 0,
          strafeSign: idx % 2 === 0 ? 1 : -1,
          decisionOffset: (idx % 5) * 0.13,
          speed: trooperSpec.speed,
          damage: trooperSpec.damage,
          range: trooperSpec.range,
          respawnDelay: 7.0,
        });
      });
    });
  }

  getUnitById(id: string): InternalAiUnit | undefined {
    return this.units.find((u) => u.id === id);
  }

  applyDamageToAi(
    unitId: string,
    damage: number,
  ): { applied: number; shieldAbsorbed: number; destroyed: boolean } {
    const u = this.getUnitById(unitId);
    if (!u || !u.alive) return { applied: 0, shieldAbsorbed: 0, destroyed: false };
    let remaining = damage;
    let shieldAbsorbed = 0;
    if (u.shield > 0) {
      shieldAbsorbed = Math.min(u.shield, remaining);
      u.shield -= shieldAbsorbed;
      remaining -= shieldAbsorbed;
    }
    const applied = Math.min(u.hp, remaining);
    u.hp = Math.max(0, u.hp - applied);
    if (u.hp <= 0) {
      u.alive = false;
      u.state = 'destroyed';
      u.respawnTimer = u.respawnDelay;
      u.targetId = null;
      return { applied: applied + shieldAbsorbed, shieldAbsorbed, destroyed: true };
    }
    return { applied: applied + shieldAbsorbed, shieldAbsorbed, destroyed: false };
  }

  step(dt: number, ctx: AiContext): void {
    const tuning = DIFFICULTY_TUNING[this.difficulty];
    this.decisionAccumulator += dt;

    // Staggered low-frequency tactical decision tick (never runs every frame for CPU efficiency)
    if (this.decisionAccumulator >= tuning.decisionInterval) {
      this.decisionAccumulator = 0;
      const t0 = performance.now();
      this.runCommanderAndFsm(ctx, tuning);
      this.lastDecisionDurationMs = performance.now() - t0;
    }

    // Build fast target lookup map once per step to avoid O(N^2) finds across 44+ units
    const targetByKey = new Map<string, AiCombatTarget>();
    const playerTargets: AiCombatTarget[] = [];
    for (let i = 0; i < ctx.targets.length; i++) {
      const t = ctx.targets[i];
      if (t.hp > 0) {
        targetByKey.set(`${t.kind}:${t.id}`, t);
        if (t.kind === 'player') playerTargets.push(t);
      }
    }

    const world = {
      shuttles: ctx.shuttles,
      relays: ctx.relays,
      activeEvent: ctx.activeEvent,
      aiUnits: this.units,
      players: playerTargets,
    };

    for (let idx = 0; idx < this.units.length; idx++) {
      const u = this.units[idx];
      if (!u.alive) {
        u.respawnTimer -= dt;
        if (u.respawnTimer <= 0) {
          const base = u.team === 'blue' ? ctx.blueBase : ctx.redBase;
          u.alive = true;
          u.hp = u.maxHp;
          u.shield = u.maxShield;
          u.state = u.unitClass === 'npc_trooper' ? 'patrol' : 'regroup';
          if (u.unitClass === 'npc_trooper') {
            // Fixed NPC troopers redeploy at their assigned post (or carrier flank if post is deep in enemy-held station)
            const homeSt = ctx.stations.find((s) => s.id === u.homeStationId);
            const usePost = !homeSt || !homeSt.owner || homeSt.owner === u.team;
            u.position = usePost
              ? {
                  x: u.anchorPos.x + (this.rand() - 0.5) * 18,
                  y: u.anchorPos.y + (this.rand() - 0.5) * 6,
                  z: u.anchorPos.z + (this.rand() - 0.5) * 18,
                }
              : {
                  x: base.x + (this.rand() - 0.5) * 72,
                  y: base.y + 12,
                  z: base.z + (u.team === 'blue' ? -64 : 64),
                };
          } else {
            u.position = {
              x: base.x + (this.rand() - 0.5) * 52,
              y: base.y + 10,
              z: base.z + (u.team === 'blue' ? -48 : 48),
            };
          }
          resolveActorContacts(u.position, null, unitRadius(u), world, u.id);
          u.velocity.x = 0;
          u.velocity.y = 0;
          u.velocity.z = 0;
          u.waypoint = { ...u.position };
        }
        continue;
      }

      if (u.alertCooldown > 0) u.alertCooldown = Math.max(0, u.alertCooldown - dt);
      if (u.fireCooldown > 0) u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      // Shield passive recharge when retreating or patrolling out of combat
      if (u.state === 'retreat' || u.state === 'patrol' || u.state === 'regroup') {
        u.shield = Math.min(u.maxShield, u.shield + (u.unitClass === 'npc_trooper' ? 4.5 : 7) * dt);
      }

      if (
        u.unitClass === 'ai_mech' &&
        u.state === 'retreat' &&
        dist3Sq(u.position, u.team === 'blue' ? ctx.blueBase : ctx.redBase) <= 72 * 72
      ) {
        u.hp = Math.min(u.maxHp, u.hp + 28 * dt);
      }

      // Continuous patrol orbit for idle fixed NPC troopers (eliminates discrete FSM waypoint lurches)
      if (
        u.unitClass === 'npc_trooper' &&
        !u.targetId &&
        (u.state === 'patrol' || u.state === 'capture')
      ) {
        u.patrolAngle += 0.52 * dt;
        const orbitR = Math.min(26, u.anchorRadius * 0.72);
        u.waypoint.x = u.anchorPos.x + Math.cos(u.patrolAngle) * orbitR;
        u.waypoint.y = u.anchorPos.y + Math.sin(u.patrolAngle * 0.7) * 5;
        u.waypoint.z = u.anchorPos.z + Math.sin(u.patrolAngle) * orbitR;
      }

      // Smooth velocity-blended steering (eliminates binary start-stop jerks and instant 180° yaw snaps)
      const dx = u.waypoint.x - u.position.x;
      const dy = u.waypoint.y - u.position.y;
      const dz = u.waypoint.z - u.position.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const lockedTarget =
        u.targetId && u.targetKind && u.state !== 'retreat'
          ? targetByKey.get(`${u.targetKind}:${u.targetId}`)
          : undefined;
      const validTarget = lockedTarget && lockedTarget.team !== u.team ? lockedTarget : undefined;

      const arriveScale = d > 1.2 ? clamp((d - 1.2) / 14, 0.08, 1) : 0;
      const targetSpeed = u.speed * arriveScale;
      const invD = d > 0.001 ? 1 / d : 0;
      let desVx = dx * invD * targetSpeed;
      let desVy = dy * invD * targetSpeed;
      let desVz = dz * invD * targetSpeed;

      if ((u.state === 'attack' || u.state === 'retreat') && tuning.evadeFactor > 0.25) {
        const strafeMag =
          Math.sin(ctx.matchTime * 1.9 + u.patrolAngle) *
          u.speed *
          (u.unitClass === 'npc_trooper' ? 0.16 : 0.26) *
          tuning.evadeFactor *
          u.strafeSign;
        desVx += Math.cos(u.yaw) * strafeMag;
        desVz += -Math.sin(u.yaw) * strafeMag;
      }

      const accelBlend = 1 - Math.exp(-5.8 * dt);
      u.velocity.x += (desVx - u.velocity.x) * accelBlend;
      u.velocity.y += (desVy - u.velocity.y) * accelBlend;
      u.velocity.z += (desVz - u.velocity.z) * accelBlend;

      const stepDx = u.velocity.x * dt;
      const stepDy = u.velocity.y * dt;
      const stepDz = u.velocity.z * dt;
      const radius = unitRadius(u);
      const moveDist = Math.hypot(stepDx, stepDy, stepDz);
      if (moveDist > 0.001) {
        const steps = Math.max(1, Math.ceil(moveDist / (radius * 0.6)));
        for (let i = 0; i < steps; i++) {
          u.position.x = clamp(u.position.x + stepDx / steps, -1420, 1420);
          u.position.y = clamp(u.position.y + stepDy / steps, -210, 240);
          u.position.z = clamp(u.position.z + stepDz / steps, -1420, 1420);
          resolveActorContacts(u.position, u.velocity, radius, world, u.id);
        }
      }

      // Smooth heading turn toward locked combat target or velocity direction
      let desiredYaw: number | null = null;
      if (validTarget) {
        const dist = dist3(u.position, validTarget.position);
        const blade = u.unitId === 'zephyr-rx07';
        const hull = validTarget.kind === 'station' ? 28 : validTarget.kind === 'shuttle' ? 16.5 : 0;
        const effectiveRange = blade ? traits.bladeReach + hull :
          validTarget.kind === 'player' ? Math.min(u.range, 168) : u.range;
        if (dist <= effectiveRange + 35) {
          desiredYaw = Math.atan2(
            -(validTarget.position.x - u.position.x),
            -(validTarget.position.z - u.position.z),
          );
        }
        const facing = !blade || (desiredYaw !== null && Math.cos(u.yaw - desiredYaw) >= traits.bladeCos);
        if (facing && u.fireCooldown <= 0 && dist <= effectiveRange) {
          const cadenceMult =
            u.unitClass === 'npc_trooper' ? 1.25 : u.archetype === 'assault' ? 0.85 : 1.0;
          u.fireCooldown = tuning.reactionFireDelay * cadenceMult;
          const hitRoll = this.rand();
          const rangeFalloff = clamp(1 - (dist / effectiveRange) * 0.28, 0.48, 1);
          const accMult = u.unitClass === 'npc_trooper' ? 0.78 : 1.0;
          const didHit = hitRoll <= tuning.accuracy * accMult * rangeFalloff;
          if (blade) {
            u.lastCut = nextCut(u.lastCut, ctx.matchTime - (u.lastCutAt ?? -10));
            u.lastCutAt = ctx.matchTime;
          }
          ctx.onAiFire?.(u, validTarget.position, validTarget.kind, validTarget.id, didHit);
          if (didHit) {
            const dmg =
              validTarget.kind === 'player' ? Math.max(3, Math.round(u.damage * 0.62)) : u.damage;
            ctx.onAiDamage(u, validTarget.kind, validTarget.id, dmg);
          }
        }
      }
      if (desiredYaw === null && Math.hypot(u.velocity.x, u.velocity.z) > 1.5) {
        desiredYaw = Math.atan2(-u.velocity.x, -u.velocity.z);
      }
      if (desiredYaw !== null) {
        const yawBlend = 1 - Math.exp(-8.5 * dt);
        u.yaw = wrapAngle(u.yaw + wrapAngle(desiredYaw - u.yaw) * yawBlend);
      }
    }
  }

  private runCommanderAndFsm(ctx: AiContext, tuning: DifficultyTuning): void {
    for (const team of ['blue', 'red'] as StarlightTeam[]) {
      const squad = this.units.filter((u) => u.team === team && u.alive);
      if (squad.length === 0) continue;
      const friendlyBase = team === 'blue' ? ctx.blueBase : ctx.redBase;
      const friendlyShuttles = ctx.shuttles.filter(
        (s) => s.team === team && (s.status === 'en_route' || s.status === 'loading'),
      );
      const endangeredShuttle =
        friendlyShuttles.find((s) => s.underAttack || s.hp < s.maxHp * 0.65) ?? friendlyShuttles[0] ?? null;
      const enemyShuttles = ctx.shuttles.filter((s) => s.team !== team && s.status === 'en_route');
      const friendlyCrates = ctx.crates.filter((c) => !c.recovered);
      const enemyStations = ctx.stations.filter((s) => s.owner !== team);

      // Pre-filter enemy combatant list once per team (zero per-unit allocations)
      const enemyCombatants: AiCombatTarget[] = [];
      let carrier: AiCombatTarget | undefined;
      for (let i = 0; i < ctx.targets.length; i++) {
        const t = ctx.targets[i];
        if (t.hp <= 0) continue;
        if (t.team === team && t.carrying) {
          carrier = t;
          continue;
        }
        if (t.team !== team && (t.kind === 'player' || t.kind === 'ai')) {
          enemyCombatants.push(t);
        }
      }

      const claimedStations = new Set<string>();
      const playerFocusCounts = new Map<string, number>();
      let eventClaimed = false;

      for (let sIdx = 0; sIdx < squad.length; sIdx++) {
        const u = squad[sIdx];

        // Zero-allocation nearest enemy scan (with player focus-fire fairness cap <= 2)
        let closestEnemy: AiCombatTarget | null = null;
        let closestDistSq = Infinity;
        let carryingEnemy: AiCombatTarget | null = null;
        let carryingDistSq = Infinity;
        const rangeSq = u.range * u.range;

        for (let i = 0; i < enemyCombatants.length; i++) {
          const t = enemyCombatants[i];
          if (t.kind === 'player' && (playerFocusCounts.get(t.id) ?? 0) >= 2) continue;
          const dSq = dist3Sq(u.position, t.position);
          if (t.carrying && dSq <= rangeSq && dSq < carryingDistSq) {
            carryingDistSq = dSq;
            carryingEnemy = t;
          }
          if (dSq < closestDistSq) {
            closestDistSq = dSq;
            closestEnemy = t;
          }
        }
        const chosenEnemy = carryingEnemy ?? closestEnemy;
        const chosenDist = chosenEnemy ? Math.sqrt(carryingEnemy ? carryingDistSq : closestDistSq) : Infinity;

        if (chosenEnemy && chosenEnemy.kind === 'player' && chosenDist <= u.range) {
          playerFocusCounts.set(chosenEnemy.id, (playerFocusCounts.get(chosenEnemy.id) ?? 0) + 1);
        }

        // ── Tier 2: Fixed/Garrison NPC Troopers (fast anchored-post FSM) ──
        if (u.unitClass === 'npc_trooper') {
          const engageRadius = u.range + 65;
          if (chosenEnemy && chosenDist <= engageRadius) {
            u.state = 'defend';
            u.targetId = chosenEnemy.id;
            u.targetKind = chosenEnemy.kind;
            // Hold near fixed post while leaning toward the skirmish edge
            const toEx = chosenEnemy.position.x - u.anchorPos.x;
            const toEz = chosenEnemy.position.z - u.anchorPos.z;
            const toLen = Math.max(1, Math.hypot(toEx, toEz));
            const leash = Math.min(u.anchorRadius, toLen * 0.45);
            u.waypoint = {
              x: u.anchorPos.x + (toEx / toLen) * leash + u.strafeSign * 10,
              y: u.anchorPos.y + Math.sin(ctx.matchTime * 1.2 + u.patrolAngle) * 5,
              z: u.anchorPos.z + (toEz / toLen) * leash,
            };
          } else {
            const homeSt = ctx.stations.find((s) => s.id === u.homeStationId);
            u.state = homeSt && homeSt.owner !== team && dist3Sq(u.anchorPos, homeSt.position) < 120 * 120 ? 'capture' : 'patrol';
            u.targetId = null;
            u.targetKind = null;
          }
          continue;
        }

        // ── Tier 1: Added Tactical AI Mechs (full strategic FSM) ──
        const hpRatio = (u.hp + u.shield * 0.5) / (u.maxHp + u.maxShield * 0.5);

        // Recon automatically spots & marks nearby enemies for teammates
        if (u.archetype === 'recon' && chosenEnemy && chosenDist <= 320) {
          ctx.onAiSpotEnemy(team, chosenEnemy.kind as 'player' | 'ai', chosenEnemy.id, tuning.spotDuration);
        }

        // Priority 1: Retreat when critically low HP
        if (hpRatio < tuning.retreatHpRatio) {
          u.state = 'retreat';
          u.targetId = null;
          u.targetKind = null;
          u.waypoint = {
            x: friendlyBase.x + u.strafeSign * 22,
            y: friendlyBase.y + 12,
            z: friendlyBase.z + (team === 'blue' ? -52 : 52),
          };
          continue;
        }
        if (u.state === 'retreat' && hpRatio < 0.72) {
          continue;
        }

        if (carrier && u.archetype === 'escort' && u.homeStationId === 'A') {
          u.state = 'escort';
          u.waypoint = { ...carrier.position, x: carrier.position.x + 16, y: carrier.position.y + 9 };
          u.targetId = chosenEnemy && chosenDist <= u.range ? chosenEnemy.id : null;
          u.targetKind = u.targetId ? chosenEnemy!.kind : null;
          continue;
        }
        if (chosenEnemy?.carrying && chosenDist <= u.range && u.archetype !== 'recon') {
          u.state = 'attack';
          u.targetId = chosenEnemy.id;
          u.targetKind = 'player';
          u.waypoint = { ...chosenEnemy.position, y: chosenEnemy.position.y + 18 };
          continue;
        }

        // Priority 2: Escort endangered friendly shuttle
        if (endangeredShuttle && u.archetype === 'escort') {
          u.state = 'escort';
          u.assignedShuttleId = endangeredShuttle.id;
          u.waypoint = {
            x: endangeredShuttle.position.x + u.strafeSign * 24,
            y: endangeredShuttle.position.y + 10,
            z: endangeredShuttle.position.z + (team === 'blue' ? 14 : -14),
          };
          if (chosenEnemy && chosenDist <= u.range + 40) {
            u.targetId = chosenEnemy.id;
            u.targetKind = chosenEnemy.kind;
          } else {
            u.targetId = null;
          }
          continue;
        }

        // Escort protects dropped crate if shuttle was destroyed
        if (u.archetype === 'escort' && friendlyCrates.length > 0) {
          const crate = friendlyCrates[0];
          u.state = 'defend';
          u.waypoint = { x: crate.position.x, y: crate.position.y + 8, z: crate.position.z };
          u.targetId = chosenEnemy && chosenDist <= u.range ? chosenEnemy.id : null;
          u.targetKind = u.targetId ? chosenEnemy!.kind : null;
          continue;
        }

        // Priority 3: High-value dynamic space event
        if (
          ctx.activeEvent &&
          ctx.activeEvent.phase === 'active' &&
          ctx.activeEvent.kind !== 'emp_storm' &&
          !eventClaimed &&
          (u.archetype === 'assault' || u.archetype === 'recon')
        ) {
          eventClaimed = true;
          u.state = 'capture';
          u.waypoint = {
            x: ctx.activeEvent.position.x + u.strafeSign * 22,
            y: ctx.activeEvent.position.y + 10,
            z: ctx.activeEvent.position.z,
          };
          u.targetId = chosenEnemy && chosenDist <= u.range ? chosenEnemy.id : null;
          u.targetKind = u.targetId ? chosenEnemy!.kind : null;
          continue;
        }

        // Recon archetype: outer-rim patrol, spot enemies, avoid heavy frontal duels
        if (u.archetype === 'recon') {
          if (chosenEnemy && chosenEnemy.isHeavy && chosenDist < 150) {
            u.state = 'regroup';
            const awayX = u.position.x - chosenEnemy.position.x;
            const awayZ = u.position.z - chosenEnemy.position.z;
            const len = Math.max(1, Math.hypot(awayX, awayZ));
            u.waypoint = {
              x: clamp(u.position.x + (awayX / len) * 140, -1360, 1360),
              y: 45,
              z: clamp(u.position.z + (awayZ / len) * 140, -1360, 1360),
            };
            u.targetId = null;
          } else {
            u.patrolAngle += 0.35;
            u.state = chosenEnemy && chosenDist < 280 ? 'investigate' : 'patrol';
            u.waypoint = {
              x: Math.cos(u.patrolAngle) * 440,
              y: 52,
              z: Math.sin(u.patrolAngle) * 320,
            };
            u.targetId =
              chosenEnemy && !chosenEnemy.isHeavy && chosenDist <= u.range ? chosenEnemy.id : null;
            u.targetKind = u.targetId ? chosenEnemy!.kind : null;
          }
          continue;
        }

        // Priority 4: Assault AI mechs raid enemy shuttles or contest stations
        if (u.archetype === 'assault') {
          if (enemyShuttles.length > 0 && (this.difficulty !== 'normal' || enemyStations.length === 0)) {
            const prey = enemyShuttles[0];
            u.state = 'attack';
            u.targetId = prey.id;
            u.targetKind = 'shuttle';
            u.waypoint = {
              x: prey.position.x + u.strafeSign * (u.unitId === 'zephyr-rx07' ? 10 : 42),
              y: prey.position.y + 12,
              z: prey.position.z,
            };
            continue;
          }

          const targetStation =
            enemyStations.find((s) => !claimedStations.has(s.id) && s.lockTimer <= 0) ??
            enemyStations[0] ??
            ctx.stations[1];
          claimedStations.add(targetStation.id);
          const distToSt = dist3(u.position, targetStation.position);
          u.assignedStationId = targetStation.id;
          u.waypoint = {
            x: targetStation.position.x + u.strafeSign * 22,
            y: targetStation.position.y + 16,
            z: targetStation.position.z + (team === 'blue' ? 24 : -24),
          };
          if (chosenEnemy && chosenDist <= u.range) {
            u.state = 'attack';
            u.targetId = chosenEnemy.id;
            u.targetKind = chosenEnemy.kind;
            if (u.unitId === 'zephyr-rx07') u.waypoint = { ...chosenEnemy.position };
          } else if (targetStation.owner && targetStation.owner !== team && distToSt <= u.range) {
            u.state = 'attack';
            u.targetId = targetStation.id;
            u.targetKind = 'station';
          } else {
            u.state = 'capture';
            u.targetId = null;
          }
          continue;
        }

        // Fallback for escort AI mechs without active shuttle: guard home station
        const guardStation = ctx.stations.find((s) => s.id === u.homeStationId) ?? ctx.stations[0];
        if (chosenEnemy && dist3(chosenEnemy.position, guardStation.position) <= 210) {
          u.state = 'defend';
          u.targetId = chosenEnemy.id;
          u.targetKind = chosenEnemy.kind;
          u.waypoint = {
            x: guardStation.position.x + u.strafeSign * 34,
            y: guardStation.position.y + 18,
            z: guardStation.position.z + (team === 'blue' ? 26 : -26),
          };
          if (u.alertCooldown <= 0) {
            u.alertCooldown = 16;
            ctx.onAiAlert(team, `${u.name} 警报：${guardStation.name} 附近发现敌方机甲！`, guardStation.position);
          }
        } else {
          u.patrolAngle += 0.4;
          u.state = guardStation.owner !== team ? 'capture' : 'patrol';
          u.targetId = null;
          u.waypoint = {
            x: guardStation.position.x + Math.cos(u.patrolAngle) * 30,
            y: guardStation.position.y + 16,
            z: guardStation.position.z + Math.sin(u.patrolAngle) * 30,
          };
        }
      }
    }
  }

  toPublicUnits(matchTime = 0, viewerTeam?: StarlightTeam): AiUnitNet[] {
    return this.units.map((u) => {
      const out: AiUnitNet = {
        id: u.id,
        name: u.name,
        team: u.team,
        unitClass: u.unitClass,
        archetype: u.archetype,
        unitId: u.unitId,
        state: u.state,
        position: {
          x: Math.round(u.position.x * 20) / 20,
          y: Math.round(u.position.y * 20) / 20,
          z: Math.round(u.position.z * 20) / 20,
        },
        yaw: Math.round(u.yaw * 100) / 100,
        hp: Math.round(u.hp),
        maxHp: u.maxHp,
        shield: Math.round(u.shield),
        maxShield: u.maxShield,
        alive: u.alive,
      };
      if (u.markedUntil > matchTime) {
        out.markedUntil = Number(u.markedUntil.toFixed(1));
      }
      if ((!viewerTeam || viewerTeam === 'blue') && u.spottedByBlueUntil > matchTime) {
        out.spottedByBlueUntil = Number(u.spottedByBlueUntil.toFixed(1));
      }
      if ((!viewerTeam || viewerTeam === 'red') && u.spottedByRedUntil > matchTime) {
        out.spottedByRedUntil = Number(u.spottedByRedUntil.toFixed(1));
      }
      return out;
    });
  }
}
