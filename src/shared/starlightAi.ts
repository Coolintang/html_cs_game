import type {
  AiArchetypeId,
  AiDifficulty,
  AiFsmState,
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
  respawnTimer: number;
  homeStationId: 'A' | 'B' | 'C';
  waypoint: Vec3Net;
  patrolAngle: number;
  assignedShuttleId: string | null;
  assignedStationId: 'A' | 'B' | 'C' | null;
  targetId: string | null;
  targetKind: 'player' | 'ai' | 'shuttle' | 'station' | null;
  fireCooldown: number;
  alertCooldown: number;
  strafeSign: number;
  decisionOffset: number;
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
    label: '巡逻机甲',
    maxHp: 210,
    maxShield: 120,
    speed: 31,
    damage: 14,
    range: 195,
  },
  escort: {
    unitId: 'titan-tn99',
    label: '护航机甲',
    maxHp: 290,
    maxShield: 185,
    speed: 28,
    damage: 16,
    range: 210,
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

function dist3(a: Vec3Net, b: Vec3Net): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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
    // Four specialist roles plus station wings for each faction.
    const roster: Array<{ archetype: AiArchetypeId; home: 'A' | 'B' | 'C'; code: string }> = [
      { archetype: 'patrol', home: 'A', code: '巡逻-01' },
      { archetype: 'escort', home: 'B', code: '护航-02' },
      { archetype: 'assault', home: 'B', code: '突击-03' },
      { archetype: 'recon', home: 'C', code: '侦察-04' },
    ];

    for (const home of ['A', 'B', 'C'] as const) {
      roster.push({ archetype: 'patrol', home, code: home + '驻防' },
                  { archetype: 'patrol', home, code: home + '先锋' });
    }
    roster.push({ archetype: 'assault', home: 'C', code: '截击' }, { archetype: 'escort', home: 'A', code: '支援' });
    (['blue', 'red'] as StarlightTeam[]).forEach((team) => {
      const base = team === 'blue' ? blueBase : redBase;
      const prefix = team === 'blue' ? '蓝翼' : '赤星';
      roster.forEach((entry, idx) => {
        const spec = ARCHETYPE_SPECS[entry.archetype];
        const spawn: Vec3Net = {
          x: base.x + (idx % 4 - 1.5) * 28,
          y: base.y + 10,
          z: base.z + (team === 'blue' ? -1 : 1) * (60 + Math.floor(idx / 4) * 18),
        };
        resolveArenaCollision(spawn, null, unitRadius(spec));
        this.units.push({
          id: `ai-${team}-${entry.archetype}-${idx + 1}`,
          name: `${prefix}${entry.code}`,
          team,
          archetype: entry.archetype,
          unitId: spec.unitId,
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
          respawnTimer: 0,
          homeStationId: entry.home,
          waypoint: { ...spawn },
          patrolAngle: idx * 1.57,
          assignedShuttleId: null,
          assignedStationId: entry.home,
          targetId: null,
          targetKind: null,
          fireCooldown: 0.4 + idx * 0.15,
          alertCooldown: 0,
          strafeSign: idx % 2 === 0 ? 1 : -1,
          decisionOffset: idx * 0.11,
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
      u.respawnTimer = 11.5;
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

    // Continuous lightweight waypoint steering + weapon fire cadence
    const world = {
      shuttles: ctx.shuttles, relays: ctx.relays, activeEvent: ctx.activeEvent, aiUnits: this.units,
      players: ctx.targets.filter(t => t.kind === 'player' && t.hp > 0),
    };
    for (const u of this.units) {
      if (!u.alive) {
        u.respawnTimer -= dt;
        if (u.respawnTimer <= 0) {
          const base = u.team === 'blue' ? ctx.blueBase : ctx.redBase;
          u.alive = true;
          u.hp = u.maxHp;
          u.shield = u.maxShield;
          u.state = 'regroup';
          u.position = {
            x: base.x + (this.rand() - 0.5) * 52,
            y: base.y + 10,
            z: base.z + (u.team === 'blue' ? -48 : 48),
          };
          resolveActorContacts(u.position, null, unitRadius(u), world, u.id);
          u.waypoint = { ...u.position };
        }
        continue;
      }

      if (u.alertCooldown > 0) u.alertCooldown = Math.max(0, u.alertCooldown - dt);
      if (u.fireCooldown > 0) u.fireCooldown = Math.max(0, u.fireCooldown - dt);

      // Shield passive recharge when retreating or patrolling out of combat
      if (u.state === 'retreat' || u.state === 'patrol' || u.state === 'regroup') {
        u.shield = Math.min(u.maxShield, u.shield + 7 * dt);
      }

      if (u.state === 'retreat' && dist3(u.position, u.team === 'blue' ? ctx.blueBase : ctx.redBase) <= 72) {
        u.hp = Math.min(u.maxHp, u.hp + 28 * dt);
      }

      // Lightweight waypoint steering
      const spec = ARCHETYPE_SPECS[u.archetype];
      const dx = u.waypoint.x - u.position.x;
      const dy = u.waypoint.y - u.position.y;
      const dz = u.waypoint.z - u.position.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const lockedTarget =
        u.targetId && u.targetKind && u.state !== 'retreat'
          ? ctx.targets.find((t) => t.id === u.targetId && t.kind === u.targetKind && t.hp > 0 && t.team !== u.team)
          : undefined;
      const move = d > 4 ? Math.min(d, spec.speed * dt) / d : 0;
      if (move && !lockedTarget) u.yaw = Math.atan2(-dx, -dz);
      const evade = (u.state === 'attack' || u.state === 'retreat') && tuning.evadeFactor > 0.25
        ? Math.sin(ctx.matchTime * 2.1 + u.patrolAngle) * spec.speed * 0.26 * tuning.evadeFactor * dt
          * Math.cos(u.yaw) * u.strafeSign : 0;
      const radius = unitRadius(u);
      const steps = Math.max(1, Math.ceil((d * move + Math.abs(evade)) / (radius * 0.6)));
      for (let i = 0; i < steps; i++) {
        u.position.x = clamp(u.position.x + (dx * move + evade) / steps, -1420, 1420);
        u.position.y = clamp(u.position.y + dy * move / steps, -210, 240);
        u.position.z = clamp(u.position.z + dz * move / steps, -1420, 1420);
        resolveActorContacts(u.position, null, radius, world, u.id);
      }

      // Keep stable heading toward locked combat target & fire when cooldown permits
      if (lockedTarget) {
        const dist = dist3(u.position, lockedTarget.position);
        const effectiveRange = lockedTarget.kind === 'player' ? Math.min(spec.range, 168) : spec.range;
        if (dist <= effectiveRange + 35) {
          u.yaw = Math.atan2(-(lockedTarget.position.x - u.position.x), -(lockedTarget.position.z - u.position.z));
        }
        if (u.fireCooldown <= 0 && dist <= effectiveRange) {
          u.fireCooldown = tuning.reactionFireDelay * (u.archetype === 'assault' ? 0.85 : 1.0);
          const hitRoll = this.rand();
          const rangeFalloff = clamp(1 - (dist / effectiveRange) * 0.28, 0.48, 1);
          const didHit = hitRoll <= tuning.accuracy * rangeFalloff;
          ctx.onAiFire?.(u, lockedTarget.position, lockedTarget.kind, lockedTarget.id, didHit);
          if (didHit) {
            const dmg =
              lockedTarget.kind === 'player' ? Math.max(4, Math.round(spec.damage * 0.65)) : spec.damage;
            ctx.onAiDamage(u, lockedTarget.kind, lockedTarget.id, dmg);
          }
        }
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
      const ownStations = ctx.stations.filter((s) => s.owner === team);
      const threatenedStation = ownStations.find((s) => s.contested || s.state === 'damaged') ?? null;

      // Track claimed mission targets and limit simultaneous AI focus-fire on any single player
      const claimedStations = new Set<string>();
      const carrier = ctx.targets.find(t => t.team === team && t.carrying);
      const playerFocusCounts = new Map<string, number>();
      let eventClaimed = false;

      for (const u of squad) {
        const spec = ARCHETYPE_SPECS[u.archetype];
        const hpRatio = (u.hp + u.shield * 0.5) / (u.maxHp + u.maxShield * 0.5);
        const nearbyEnemies = ctx.targets
          .filter((t) => {
            if (t.team === team || t.hp <= 0 || (t.kind !== 'player' && t.kind !== 'ai')) return false;
            if (t.kind === 'player' && (playerFocusCounts.get(t.id) ?? 0) >= 2) return false;
            return true;
          })
          .map((t) => ({ target: t, dist: dist3(u.position, t.position) }))
          .sort((a, b) => a.dist - b.dist);
        const closestEnemy = nearbyEnemies.find(e => e.target.carrying && e.dist <= spec.range) ?? nearbyEnemies[0] ?? null;
        if (closestEnemy && closestEnemy.target.kind === 'player' && closestEnemy.dist <= spec.range) {
          playerFocusCounts.set(
            closestEnemy.target.id,
            (playerFocusCounts.get(closestEnemy.target.id) ?? 0) + 1,
          );
        }

        // Recon automatically spots & marks nearby enemies for teammates
        if (u.archetype === 'recon' && closestEnemy && closestEnemy.dist <= 320) {
          ctx.onAiSpotEnemy(team, closestEnemy.target.kind as 'player' | 'ai', closestEnemy.target.id, tuning.spotDuration);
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
          u.targetId = closestEnemy && closestEnemy.dist <= spec.range ? closestEnemy.target.id : null;
          u.targetKind = closestEnemy?.target.kind ?? null;
          continue;
        }
        if (closestEnemy?.target.carrying && closestEnemy.dist <= spec.range && u.archetype !== 'recon') {
          u.state = 'attack';
          u.targetId = closestEnemy.target.id;
          u.targetKind = 'player';
          u.waypoint = { ...closestEnemy.target.position, y: closestEnemy.target.position.y + 18 };
          continue;
        }
        // Priority 2: Escort endangered friendly shuttle (Escort archetype always prioritizes; Ace/Elite assist)
        if (
          endangeredShuttle &&
          (u.archetype === 'escort' ||
            (endangeredShuttle.underAttack && this.difficulty !== 'normal' && u.archetype === 'patrol'))
        ) {
          u.state = 'escort';
          u.assignedShuttleId = endangeredShuttle.id;
          u.waypoint = {
            x: endangeredShuttle.position.x + u.strafeSign * 24,
            y: endangeredShuttle.position.y + 10,
            z: endangeredShuttle.position.z + (team === 'blue' ? 14 : -14),
          };
          if (closestEnemy && closestEnemy.dist <= spec.range + 40) {
            u.targetId = closestEnemy.target.id;
            u.targetKind = closestEnemy.target.kind;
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
          u.targetId = closestEnemy && closestEnemy.dist <= spec.range ? closestEnemy.target.id : null;
          u.targetKind = u.targetId ? closestEnemy!.target.kind : null;
          continue;
        }

        // Priority 3: High-value dynamic space event (only 1 non-escort unit claims it to prevent swarming)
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
          u.targetId = closestEnemy && closestEnemy.dist <= spec.range ? closestEnemy.target.id : null;
          u.targetKind = u.targetId ? closestEnemy!.target.kind : null;
          continue;
        }

        // Recon archetype: outer-rim patrol, spot enemies, avoid heavy frontal duels
        if (u.archetype === 'recon') {
          if (closestEnemy && closestEnemy.target.isHeavy && closestEnemy.dist < 150) {
            u.state = 'regroup';
            const awayX = u.position.x - closestEnemy.target.position.x;
            const awayZ = u.position.z - closestEnemy.target.position.z;
            const len = Math.max(1, Math.hypot(awayX, awayZ));
            u.waypoint = {
              x: clamp(u.position.x + (awayX / len) * 140, -1360, 1360),
              y: 45,
              z: clamp(u.position.z + (awayZ / len) * 140, -1360, 1360),
            };
            u.targetId = null;
          } else {
            u.patrolAngle += 0.35;
            u.state = closestEnemy && closestEnemy.dist < 280 ? 'investigate' : 'patrol';
            u.waypoint = {
              x: Math.cos(u.patrolAngle) * 440,
              y: 52,
              z: Math.sin(u.patrolAngle) * 320,
            };
            u.targetId =
              closestEnemy && !closestEnemy.target.isHeavy && closestEnemy.dist <= spec.range
                ? closestEnemy.target.id
                : null;
            u.targetKind = u.targetId ? closestEnemy!.target.kind : null;
          }
          continue;
        }

        // Priority 4: Assault archetype raids enemy shuttles or exposed enemy/neutral stations
        if (u.archetype === 'assault') {
          if (enemyShuttles.length > 0 && (this.difficulty !== 'normal' || enemyStations.length === 0)) {
            const prey = enemyShuttles[0];
            u.state = 'attack';
            u.targetId = prey.id;
            u.targetKind = 'shuttle';
            u.waypoint = {
              x: prey.position.x + u.strafeSign * 42,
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
            x: targetStation.position.x + u.strafeSign * 19,
            y: targetStation.position.y + 16,
            z: targetStation.position.z + (team === 'blue' ? 21 : -21),
          };
          if (closestEnemy && closestEnemy.dist <= spec.range) {
            u.state = 'attack';
            u.targetId = closestEnemy.target.id;
            u.targetKind = closestEnemy.target.kind;
          } else if (targetStation.owner && targetStation.owner !== team && distToSt <= spec.range) {
            u.state = 'attack';
            u.targetId = targetStation.id;
            u.targetKind = 'station';
          } else {
            u.state = 'capture';
            u.targetId = null;
          }
          continue;
        }

        // Priority 5: Patrol archetype guards home/threatened station & raises alarm on enemy sighting
        const guardStation =
          threatenedStation ??
          ctx.stations.find((s) => s.id === u.homeStationId) ??
          ctx.stations[0];
        if (closestEnemy && dist3(closestEnemy.target.position, guardStation.position) <= 210) {
          u.state = 'defend';
          u.targetId = closestEnemy.target.id;
          u.targetKind = closestEnemy.target.kind;
          const midX = (guardStation.position.x + closestEnemy.target.position.x) * 0.5;
          const midZ = (guardStation.position.z + closestEnemy.target.position.z) * 0.5;
          const offX = midX - guardStation.position.x;
          const offZ = midZ - guardStation.position.z;
          const offDist = Math.hypot(offX, offZ);
          const safeScale = offDist > 0.1 && offDist < 34 ? 34 / offDist : 1;
          u.waypoint = {
            x: guardStation.position.x + (offDist > 0.1 ? offX * safeScale : u.strafeSign * 34),
            y: guardStation.position.y + 18,
            z: guardStation.position.z + (offDist > 0.1 ? offZ * safeScale : 24),
          };
          if (u.alertCooldown <= 0) {
            u.alertCooldown = 16;
            ctx.onAiAlert(team, `${u.name} 警报：${guardStation.name} 附近发现敌方机甲！`, guardStation.position);
          }
        } else {
          u.patrolAngle += 0.42;
          u.state = guardStation.owner !== team ? 'capture' : 'patrol';
          u.targetId = null;
          u.waypoint = {
            x: guardStation.position.x + Math.cos(u.patrolAngle) * 27,
            y: guardStation.position.y + 16,
            z: guardStation.position.z + Math.sin(u.patrolAngle) * 27,
          };
        }
      }
    }
  }

  toPublicUnits(): AiUnitNet[] {
    return this.units.map((u) => ({
      id: u.id,
      name: u.name,
      team: u.team,
      archetype: u.archetype,
      unitId: u.unitId,
      difficulty: u.difficulty,
      state: u.state,
      position: {
        x: Math.round(u.position.x * 10) / 10,
        y: Math.round(u.position.y * 10) / 10,
        z: Math.round(u.position.z * 10) / 10,
      },
      yaw: Math.round(u.yaw * 100) / 100,
      hp: Math.round(u.hp),
      maxHp: u.maxHp,
      shield: Math.round(u.shield),
      maxShield: u.maxShield,
      alive: u.alive,
      markedUntil: Number(u.markedUntil.toFixed(1)),
      spottedByBlueUntil: Number(u.spottedByBlueUntil.toFixed(1)),
      spottedByRedUntil: Number(u.spottedByRedUntil.toFixed(1)),
    }));
  }
}
