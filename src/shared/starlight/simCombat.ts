import { batteryRadius } from './installations.ts';
import { CUTS, RAGE, nextCut, cutDuration, isRaging } from './combatStyles.ts';
import { dropCargo } from './frontier.ts';
import { bearing, facingSource, shotTrait, traits } from './roleTraits.ts';
import {
  REWARDS, VENT_COOLDOWN_SEC,
  STARLIGHT_MATCH_DEFAULTS,
  STARLIGHT_MECHA_MODULES,
  activeWeapon, shotInterval,
  type HitConfirmNet,
  type StarlightTeam,
  type Vec3Net,
} from '../starlightProtocol.ts';
import {
  BLUE_CARRIER_POS,
  RED_CARRIER_POS,
  UNIT_STATS_BASE,
  type FireShotIntent,
  type InternalPlayer,
  type PlayerInputIntent,
  type StarlightSimContext,
} from './simConfig.ts';
import { clamp, dist3, intersectRaySphere, normalizeVec3 } from './simMath.ts';
import { destroyShuttleAndDropCrateAction } from './simEconomy.ts';
import { checkMissionProgressOnRepair } from './simEvents.ts';
import { advanceFlight, boostLocked, flightEnergy } from './flightMotion.ts';

/**
 * Authoritative movement, dual heat, cooling vent, and boundary integration from player intent.
 */
export function applyPlayerInputAction(
  ctx: StarlightSimContext,
  playerId: string,
  intent: PlayerInputIntent,
): { ok: boolean; seq: number } {
  const p = ctx.players.get(playerId);
  if (!p || !p.connected) return { ok: false, seq: 0 };
  const seq = Math.floor(intent.seq);
  if (!Number.isFinite(seq) || seq <= p.lastProcessedSeq) {
    return { ok: false, seq: p.lastProcessedSeq };
  }
  p.lastProcessedSeq = seq;

  if (!p.alive || ctx.winner) {
    p.boosting = false;
    p.firing = false;
    return { ok: true, seq };
  }

  const dt = clamp(Number.isFinite(intent.dt) ? intent.dt : 0.05, 0.008, 0.12);
  const moveX = clamp(Number.isFinite(intent.moveX) ? intent.moveX : 0, -1, 1);
  const moveY = clamp(Number.isFinite(intent.moveY) ? intent.moveY : 0, -1, 1);
  const moveZ = clamp(Number.isFinite(intent.moveZ) ? intent.moveZ : 0, -1, 1);

  p.yaw = clamp(Number.isFinite(intent.yaw) ? intent.yaw : p.yaw, -1000, 1000);
  p.pitch = clamp(Number.isFinite(intent.pitch) ? intent.pitch : p.pitch, -1.5, 1.5);
  p.firing = Boolean(intent.fire);

  const spec = UNIT_STATS_BASE[p.unitId];
  const mod = STARLIGHT_MECHA_MODULES[p.moduleId];
  const overdrive = p.overdriveUntil > ctx.matchTime;
  p.boostExhausted = boostLocked(p.energy, p.boostExhausted, overdrive);
  const canBoost = Boolean(intent.boost) && !p.chassisOverheated && !p.boostExhausted;
  p.energy = flightEnergy(p.energy, p.unitId, p.form, canBoost, Math.hypot(moveX, moveY, moveZ) > 0.05, overdrive, dt);
  p.boosting = canBoost;

  // Authoritative emergency cooling vent (Q key)
  if (intent.vent && ctx.matchTime >= p.lastVentAt + VENT_COOLDOWN_SEC) {
    p.lastVentAt = ctx.matchTime;
    const inEmp = ctx.isInsideEmpStorm(p.position);
    const ventDrop = inEmp ? 24 : 42;
    p.weaponHeat = Math.max(0, p.weaponHeat - ventDrop);
    p.chassisHeat = Math.max(0, p.chassisHeat - ventDrop * 0.85);
    if (p.weaponHeat < 38) p.weaponOverheated = false;
    if (p.chassisHeat < 38) p.chassisOverheated = false;
  }

  p.lastInputAt = ctx.matchTime;

  advanceFlight(p.position, p.velocity, dt, {
    moveX, moveY, moveZ, yaw: p.yaw, pitch: p.pitch, boost: canBoost,
    form: p.form, unitId: p.unitId, moduleId: p.moduleId, overdrive: p.overdriveUntil > ctx.matchTime,
  }, {
    shuttles: ctx.shuttles, relays: ctx.relays, activeEvent: ctx.activeEvent,
    players: Array.from(ctx.players.values()), aiUnits: ctx.enableAi ? ctx.aiDirector.units : undefined,
  }, p.id);
  const curSpd = Math.hypot(p.velocity.x, p.velocity.y, p.velocity.z);

  if (isRaging(p.unitId, p.overdriveUntil, ctx.matchTime)) {
    p.chassisHeat = 0;
    p.chassisOverheated = false;
  } else if (canBoost) {
    p.chassisHeat = clamp(p.chassisHeat + 23 * mod.heatGenMult * dt, 0, 100);
    if (p.chassisHeat >= 100) {
      p.chassisOverheated = true;
      p.boosting = false;
    }
  } else if (p.form === 'ship' && curSpd > spec.baseSpeed * 1.35) {
    p.chassisHeat = clamp(p.chassisHeat + 4.5 * mod.heatGenMult * dt, 0, 100);
  }

  return { ok: true, seq };
}

/**
 * Server-authoritative weapon fire validation, deduplication, ray-sphere hit detection, and damage settlement.
 */
export function processFireShotAction(
  ctx: StarlightSimContext,
  attackerId: string,
  intent: FireShotIntent,
): HitConfirmNet {
  const reject = (reason: string): HitConfirmNet => ({
    shotSeq: intent.shotSeq,
    hit: false,
    damageApplied: 0,
    shieldAbsorbed: 0,
    critical: false,
    destroyed: false,
    creditsAwarded: 0,
    reason,
  });

  if (ctx.winner) return reject('match_ended');
  const attacker = ctx.players.get(attackerId);
  if (!attacker || !attacker.connected || !attacker.alive) return reject('attacker_unavailable');

  const shotSeq = Math.floor(intent.shotSeq);
  if (!Number.isFinite(shotSeq) || shotSeq <= 0) return reject('invalid_shot_seq');
  if (attacker.seenShotSeqs.has(shotSeq) || shotSeq <= attacker.lastShotSeq) {
    return reject('duplicate_shot_seq');
  }

  const wpn = activeWeapon(attacker.unitId, attacker.form);
  const blade = attacker.unitId === 'zephyr-rx07' && attacker.form === 'mecha';
  const rage = isRaging(attacker.unitId, attacker.overdriveUntil, ctx.matchTime);
  const cut = blade ? nextCut(attacker.lastCut, ctx.matchTime - attacker.lastFireAt) : undefined;
  const reachLimit = blade && rage ? RAGE.reach : wpn.maxRange;
  const burstEnd = attacker.unitId === 'exoskeleton-ex09' && attacker.form === 'mecha' &&
    (wpn.ammoCapacity - attacker.ammo + 1) % 3 === 0;
  if (intent.weaponId !== wpn.weaponId) return reject('weapon_mismatch');
  if (attacker.weaponOverheated) return reject('weapon_overheated');
  if (attacker.reloadingUntil > ctx.matchTime) return reject('reloading');

  // Absorb one tick of delivery jitter without compounding it into a faster fire rate.
  if (attacker.ammo <= 0) return reject('reloading');
  if (ctx.matchTime + 1 / STARLIGHT_MATCH_DEFAULTS.tickHz < (attacker.nextFireAt ?? 0)) return reject('fire_rate_exceeded');

  const dir = normalizeVec3(intent.aimDir);
  if (!dir) return reject('invalid_aim_dir');

  attacker.lastShotSeq = shotSeq;
  attacker.seenShotSeqs.add(shotSeq);
  if (attacker.seenShotSeqs.size > 64) {
    const oldest = attacker.seenShotSeqs.values().next().value;
    if (oldest !== undefined) attacker.seenShotSeqs.delete(oldest);
  }
  const interval = cut === undefined
    ? shotInterval(wpn, attacker.form, attacker.overdriveUntil > ctx.matchTime, attacker.ammo)
    : cutDuration(cut, rage);
  attacker.nextFireAt = Math.max(ctx.matchTime, attacker.nextFireAt ?? 0) + interval;
  attacker.lastCut = cut;
  attacker.lastFireAt = ctx.matchTime;
  if (!(rage && blade)) attacker.ammo = Math.max(0, attacker.ammo - 1);
  if (attacker.ammo <= 0) {
    attacker.reloadingUntil = ctx.matchTime + wpn.reloadSec;
  }

  const mod = STARLIGHT_MECHA_MODULES[attacker.moduleId];
  attacker.weaponHeat = rage ? 0 : clamp(attacker.weaponHeat + wpn.heatPerShot * mod.heatGenMult, 0, 100);
  if (attacker.weaponHeat >= 100) {
    attacker.weaponOverheated = true;
  }

  attacker.spottedByEnemyUntil = Math.max(attacker.spottedByEnemyUntil, ctx.matchTime + 3.2);

  type HitCandidate = {
    kind: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node';
    id: string;
    dist: number;
    centerRatio: number;
    assisted?: boolean;
    pos: Vec3Net;
  };
  let best: HitCandidate | null = null;
  const consider = (
    kind: HitCandidate['kind'],
    id: string,
    center: Vec3Net,
    radius: number,
  ) => {
    const distance = dist3(attacker.position, center);
    if (blade) {
      // Strict centre range for pilots. Large objective hulls use their near surface.
      const reach = kind === 'player' || kind === 'ai' ? distance : Math.max(0, distance - radius);
      if (reach > reachLimit || bearing(attacker.position, center, dir) < traits.bladeCos) return;
      if (!best || reach < best.dist) best = { kind, id, dist: reach, centerRatio: 1, pos: center };
      return;
    }
    if (distance > wpn.maxRange) return;
    const hit = intersectRaySphere(attacker.position, dir, center, radius + wpn.projectileRadius * 0.65, wpn.maxRange);
    if (hit && (!best || hit.dist < best.dist))
      best = { kind, id, dist: hit.dist, centerRatio: hit.centerRatio, pos: center };
  };

  ctx.players.forEach((other) => {
    if (other.id === attacker.id || other.team === attacker.team || !other.alive || !other.connected) return;
    consider('player', other.id, other.position, 7.5);
  });

  if (ctx.enableAi) {
    for (const ai of ctx.aiDirector.units) {
      if (!ai.alive || ai.team === attacker.team) continue;
      consider('ai', ai.id, ai.position, 8.5);
    }
  }

  for (const sh of ctx.shuttles) {
    if (sh.team === attacker.team || sh.status === 'destroyed' || sh.status === 'delivered') continue;
    consider('shuttle', sh.id, sh.position, 16.5);
  }

  for (const st of ctx.stations) {
    if (!st.owner || st.owner === attacker.team) continue;
    consider('station', st.id, st.position, 28);
  }

  for (const b of ctx.batteries) {
    if (b.team !== attacker.team && b.hp > 0) consider('relay', b.id, b.position, batteryRadius(b.id));
  }
  for (const rl of ctx.relays) {
    if (rl.team === attacker.team) continue;
    consider('relay', rl.id, rl.position, 11);
  }

  if (ctx.activeEvent && ctx.activeEvent.kind === 'meteor_fall' && ctx.activeEvent.phase === 'active') {
    consider('event_node', ctx.activeEvent.id, ctx.activeEvent.position, 22);
  }

  // Lag-compensated narrow aim-cone fallback for verified targetHint
  if (!blade && attacker.unitId !== 'valkyrie-vx42' && !best && intent.targetHintId && intent.targetHintKind) {
    let hintCenter: Vec3Net | null = null;
    if (intent.targetHintKind === 'player') {
      const other = ctx.players.get(intent.targetHintId);
      if (other && other.id !== attacker.id && other.team !== attacker.team && other.alive && other.connected) {
        hintCenter = other.position;
      }
    } else if (intent.targetHintKind === 'ai' && ctx.enableAi) {
      const ai = ctx.aiDirector.getUnitById(intent.targetHintId);
      if (ai && ai.alive && ai.team !== attacker.team) hintCenter = ai.position;
    } else if (intent.targetHintKind === 'shuttle') {
      const sh = ctx.shuttles.find(
        (s) => s.id === intent.targetHintId && s.team !== attacker.team && s.status !== 'destroyed' && s.status !== 'delivered',
      );
      if (sh) hintCenter = sh.position;
    } else if (intent.targetHintKind === 'station') {
      const st = ctx.stations.find((s) => s.id === intent.targetHintId && s.owner && s.owner !== attacker.team);
      if (st) hintCenter = st.position;
    } else if (intent.targetHintKind === 'relay') {
      const rl = ctx.relays.find((r) => r.id === intent.targetHintId && r.team !== attacker.team);
      const b = ctx.batteries.find(b => b.id === intent.targetHintId && b.team !== attacker.team && b.hp > 0);
      hintCenter = rl?.position ?? b?.position ?? null;
    } else if (
      intent.targetHintKind === 'event_node' &&
      ctx.activeEvent &&
      ctx.activeEvent.id === intent.targetHintId &&
      ctx.activeEvent.kind === 'meteor_fall' &&
      ctx.activeEvent.phase === 'active'
    ) {
      hintCenter = ctx.activeEvent.position;
    }

    if (hintCenter) {
      const d = dist3(attacker.position, hintCenter);
      if (d > 0.1 && d <= wpn.maxRange) {
        const toTargetX = (hintCenter.x - attacker.position.x) / d;
        const toTargetY = (hintCenter.y - attacker.position.y) / d;
        const toTargetZ = (hintCenter.z - attacker.position.z) / d;
        const dot = toTargetX * dir.x + toTargetY * dir.y + toTargetZ * dir.z;
        if (dot >= 0.994) {
          best = {
            kind: intent.targetHintKind,
            id: intent.targetHintId,
            dist: d,
            centerRatio: clamp((1 - dot) / 0.06, 0.25, 0.95),
            pos: hintCenter,
            assisted: true,
          };
        }
      }
    }
  }

  if (!best) {
    ctx.pushCombatShot({
      team: attacker.team,
      shooterKind: 'player', blade: blade || undefined, cut, rage: rage || undefined,
      shooterId: attacker.id,
      from: attacker.position,
      to: {
        x: attacker.position.x + dir.x * Math.min(180, reachLimit),
        y: attacker.position.y + dir.y * Math.min(180, reachLimit),
        z: attacker.position.z + dir.z * Math.min(180, reachLimit),
      },
      hit: false,
    });
    return {
      shotSeq, cut,
      hit: false,
      damageApplied: 0,
      shieldAbsorbed: 0,
      critical: false,
      destroyed: false,
      creditsAwarded: 0,
    };
  }

  const chosen: HitCandidate = best;
  const formDmgMult = attacker.form === 'mecha' ? 1.18 : 0.88;
  const overdriveDmgMult = rage ? RAGE.damage :
    attacker.overdriveUntil > ctx.matchTime ? (burstEnd ? 1.6 : 1.25) : 1;
  const comboMult = cut === undefined ? 1 : CUTS[cut].damage;
  const critical = !chosen.assisted && chosen.centerRatio < 0.34;
  const trait = attacker.form === 'mecha'
    ? shotTrait(
        attacker.unitId,
        chosen.kind,
        dist3(attacker.position, chosen.pos),
        bearing(attacker.position, chosen.pos, dir),
        attacker.boosting,
        critical && !chosen.assisted,
        reachLimit,
      )
    : undefined;
  const bonus = trait ? traits[`${trait}Bonus`] / 100 : 0;
  const falloff =
    attacker.unitId === 'titan-tn99' && attacker.form === 'mecha'
      ? 1 - 0.45 * clamp((dist3(attacker.position, chosen.pos) - 100) / (wpn.maxRange - 100), 0, 1)
      : 1;
  const baseDamage = Math.round(
    wpn.damage * comboMult * falloff * formDmgMult * overdriveDmgMult * (critical ? wpn.critMultiplier : 1.0) * (1 + bonus),
  );

  const outcome = applyAuthoritativeDamageAction(
    ctx,
    attacker,
    chosen.kind,
    chosen.id,
    baseDamage,
    wpn.shieldMultiplier,
  );

  // Only actual hull damage to hostile combatants sustains a blade pilot.
  let restoredHp = 0;
  if (blade && rage && (chosen.kind === 'player' || chosen.kind === 'ai')) {
    restoredHp = Math.min(attacker.maxHp - attacker.hp,
      Math.round(Math.max(0, outcome.applied - outcome.shieldAbsorbed) * RAGE.drain));
    attacker.hp += restoredHp;
  }
  if (attacker.form === 'mecha' && outcome.applied > 0) {
    if (attacker.unitId === 'aegis-mk1') {
      let beneficiary: InternalPlayer | undefined;
      for (const ally of ctx.players.values()) {
        if (
          ally === attacker ||
          !ally.connected ||
          !ally.alive ||
          ally.team !== attacker.team ||
          ally.shield >= ally.maxShield ||
          dist3(ally.position, attacker.position) > traits.relayReach
        )
          continue;
        if (!beneficiary || ally.shield / ally.maxShield < beneficiary.shield / beneficiary.maxShield)
          beneficiary = ally;
      }
      if (beneficiary) beneficiary.shield = Math.min(beneficiary.maxShield, beneficiary.shield + 6);
    }
    if (trait === 'focus' && attacker.skillActiveUntil > ctx.matchTime) {
      // A precision hit extends the pulse beyond its initial area without sharing waypoints.
      if (chosen.kind === 'player') {
        const p = ctx.players.get(chosen.id)!;
        p.markedUntil = Math.max(p.markedUntil, ctx.matchTime + 5);
      } else if (chosen.kind === 'ai') {
        const ai = ctx.aiDirector.getUnitById(chosen.id);
        if (ai) ai.markedUntil = Math.max(ai.markedUntil, ctx.matchTime + 5);
      } else if (chosen.kind === 'shuttle') {
        const sh = ctx.shuttles.find(s => s.id === chosen.id);
        if (sh) sh.slowedUntil = Math.max(sh.slowedUntil, ctx.matchTime + 3);
      }
    }
    if (trait === 'focus' && chosen.kind === 'player') {
      const enemy = ctx.players.get(chosen.id)!;
      enemy.spottedByEnemyUntil = Math.max(enemy.spottedByEnemyUntil, ctx.matchTime + 5);
    }
  }

  ctx.pushCombatShot({
    team: attacker.team,
    shooterKind: 'player', blade: blade || undefined, cut, rage: rage || undefined,
    shooterId: attacker.id,
    from: attacker.position,
    to: chosen.pos,
    hit: outcome.applied > 0,
    targetKind: chosen.kind,
    targetId: chosen.id,
  });

  return {
    shotSeq,
    hit: outcome.applied > 0,
    targetKind: chosen.kind,
    targetId: chosen.id,
    trait,
    guarded: outcome.guarded,
    cut, restoredHp: restoredHp || undefined,
    damageApplied: outcome.applied,
    shieldAbsorbed: outcome.shieldAbsorbed,
    critical,
    destroyed: outcome.destroyed,
    creditsAwarded: outcome.creditsAwarded,
  };
}

export function applyAuthoritativeDamageAction(
  ctx: StarlightSimContext,
  attacker: InternalPlayer | null,
  targetKind: 'player' | 'ai' | 'shuttle' | 'station' | 'relay' | 'event_node',
  targetId: string,
  rawDamage: number,
  shieldMult = 1.0,
  attackerTeamOverride?: StarlightTeam,
  source = attacker?.position,
): { guarded?: boolean; applied: number; shieldAbsorbed: number; destroyed: boolean; creditsAwarded: number } {
  if (ctx.winner) return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
  const attackerTeam = attacker?.team ?? attackerTeamOverride;
  if (!attackerTeam) return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };

  if (targetKind === 'player') {
    const target = ctx.players.get(targetId);
    if (!target || !target.alive || target.team === attackerTeam) {
      return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
    const friendlyBase = target.team === 'blue' ? BLUE_CARRIER_POS : RED_CARRIER_POS;
    if (dist3(target.position, friendlyBase) <= 68) {
      return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
    const formMit = target.form === 'mecha' ? 0.8 : 1.0;
    const armorMit = 1 - UNIT_STATS_BASE[target.unitId].armor;
    const domeMit = target.shieldDomeUntil > ctx.matchTime ? 0.45 :
      ctx.hasNearbyShieldDome(target.team, target.position, 72) ? 0.7 : 1.0;
    const markedMult = target.markedUntil > ctx.matchTime ? 1.2 : 1.0;
    const guarded = target.unitId === 'titan-tn99' && target.form === 'mecha' && !target.boosting &&
      !!source && facingSource(target, source);
    target.lastHitGuarded = guarded;
    const directional = guarded ? 1 - traits.guardReduction / 100 : 1;
    let dmg = Math.max(1, Math.round(rawDamage * formMit * armorMit * domeMit * markedMult * directional));
    let shieldAbsorbed = 0;
    if (target.shield > 0) {
      const effShieldDmg = Math.round(dmg * shieldMult);
      shieldAbsorbed = Math.min(target.shield, effShieldDmg);
      target.shield -= shieldAbsorbed;
      dmg = Math.max(0, dmg - Math.round(shieldAbsorbed / Math.max(0.5, shieldMult)));
    }
    const hpDmg = Math.min(target.hp, dmg);
    target.hp = Math.max(0, target.hp - hpDmg);
    target.lastDamageAt = ctx.matchTime;
    const total = shieldAbsorbed + hpDmg;
    let creditsAwarded = 0;
    let destroyed = false;

    if (attacker) {
      attacker.stats.damageDealt += total;
    }

    if (target.hp <= 0) {
      destroyed = true;
      target.alive = false;
      target.lastCut = undefined;
      target.overdriveUntil = target.skillActiveUntil = target.shieldDomeUntil = 0;
      dropCargo(ctx, target);
      target.respawnTimer = STARLIGHT_MATCH_DEFAULTS.respawnSec;
      target.velocity = { x: 0, y: 0, z: 0 };
      target.stats.deaths += 1;
      if (attacker) {
        creditsAwarded = REWARDS.pilot;
        attacker.stats.kills += 1;
        attacker.credits += creditsAwarded;
        attacker.skillCharge = clamp(attacker.skillCharge + 35, 0, 100);
        ctx.pushLog(`${attacker.name} 击毁了机甲 ${target.name}（+${creditsAwarded} 积分）`, attacker.team, 'all');
      }
    }
    return { applied: total, shieldAbsorbed, destroyed, creditsAwarded, guarded };
  }

  if (targetKind === 'ai') {
    const target = ctx.aiDirector.getUnitById(targetId);
    if (!target || !target.alive || target.team === attackerTeam) {
      return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
    const markedMult = target.markedUntil > ctx.matchTime ? 1.2 : 1.0;
    const res = ctx.aiDirector.applyDamageToAi(targetId, Math.round(rawDamage * markedMult));
    let creditsAwarded = 0;
    if (attacker) {
      attacker.stats.damageDealt += res.applied;
      if (res.destroyed) {
        const isAiMech = target.unitClass === 'ai_mech';
        const counter = isAiMech ? 'aiMechKills' : 'npcKills';
        attacker.stats[counter] = (attacker.stats[counter] ?? 0) + 1;
        creditsAwarded = isAiMech
          ? target.archetype === 'assault' || target.archetype === 'escort'
            ? REWARDS.mech
            : REWARDS.scout
          : REWARDS.trooper;
        attacker.stats.kills += 1;
        attacker.credits += creditsAwarded;
        attacker.skillCharge = clamp(attacker.skillCharge + (isAiMech ? 24 : 10), 0, 100);
        ctx.pushLog(
          `${attacker.name} 摧毁${isAiMech ? ' AI 机甲 ' : '驻防小兵 '}${target.name}（+${creditsAwarded} 积分）`,
          attacker.team,
          isAiMech ? 'all' : attacker.team,
        );
      }
    }
    return {
      applied: res.applied,
      shieldAbsorbed: res.shieldAbsorbed,
      destroyed: res.destroyed,
      creditsAwarded,
    };
  }

  if (targetKind === 'shuttle') {
    const sh = ctx.shuttles.find((s) => s.id === targetId);
    if (!sh || sh.team === attackerTeam || sh.status === 'destroyed' || sh.status === 'delivered') {
      return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
    const markedMult = sh.slowedUntil > ctx.matchTime ? 1.2 : 1.0;
    const domeMult = sh.shieldedByUnit
      ? (ctx.hasNearbyShieldDome(sh.team, sh.position, 40) ? 0.32 : 0.48) : 1;
    let dmg = Math.max(1, Math.round(rawDamage * markedMult * domeMult));
    let shieldAbsorbed = 0;
    if (sh.shield > 0) {
      shieldAbsorbed = Math.min(sh.shield, dmg);
      sh.shield -= shieldAbsorbed;
      dmg -= shieldAbsorbed;
    }
    const hpDmg = Math.min(sh.hp, dmg);
    sh.hp = Math.max(0, sh.hp - hpDmg);
    sh.lastHitAt = ctx.matchTime;
    sh.underAttack = true;
    if (ctx.matchTime - sh.announcedAttackAt >= 12) {
      sh.announcedAttackAt = ctx.matchTime;
      ctx.pushBroadcast(
        'SHUTTLE_UNDER_ATTACK',
        `紧急护航：${sh.team === 'blue' ? '蓝方' : '红方'} ${sh.originStationId} 号运输艇遭到拦截！`,
        'critical',
        'warn',
        sh.team,
        sh.position,
      );
    }

    const total = shieldAbsorbed + hpDmg;
    let creditsAwarded = 0;
    let destroyed = false;
    if (attacker) attacker.stats.damageDealt += total;

    if (sh.hp <= 0) {
      destroyed = true;
      destroyShuttleAndDropCrateAction(ctx, sh, attacker ?? undefined);
      if (attacker) {
        creditsAwarded = REWARDS.intercept;
        attacker.credits += creditsAwarded;
        attacker.skillCharge = clamp(attacker.skillCharge + 35, 0, 100);
      }
    }
    return { applied: total, shieldAbsorbed, destroyed, creditsAwarded };
  }

  if (targetKind === 'station') {
    const st = ctx.stations.find((s) => s.id === targetId);
    if (!st || !st.owner || st.owner === attackerTeam) {
      return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
    const protectedByGuard = ctx.hasNearbyShieldDome(st.owner, st.position, 72);
    const finalDmg = Math.max(1, Math.round(rawDamage * (protectedByGuard ? 0.45 : 1)));
    st.hp = Math.max(Math.round(st.maxHp * 0.12), st.hp - finalDmg);
    if (attacker) attacker.stats.damageDealt += finalDmg;

    if (ctx.matchTime - ctx.stationAttackAnnouncedAt[st.id] >= 14) {
      ctx.stationAttackAnnouncedAt[st.id] = ctx.matchTime;
      ctx.pushBroadcast(
        'STATION_UNDER_ATTACK',
        `${st.id} 点（${st.name}）遭到敌军猛攻，请求协防！`,
        'warning',
        'warn',
        st.owner,
        st.position,
      );
    }
    if (st.hp < st.maxHp * 0.45 && st.state !== 'damaged') {
      st.state = 'damaged';
      ctx.pushLog(`${st.name} 工业模块严重受损，产出大幅下降！`, 'warn', 'all');
    }
    return { applied: finalDmg, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
  }

  if (targetKind === 'relay') {
    const tower = ctx.batteries.find(b => b.id === targetId && b.team !== attackerTeam && b.hp > 0);
    if (tower) {
      const applied = Math.min(tower.hp, rawDamage);
      tower.hp -= applied;
      if (attacker) attacker.stats.damageDealt += applied;
      if (!tower.hp) {
        tower.lockId = undefined;
        tower.restoreAt = ctx.matchTime + 45;
        ctx.pushBroadcast('TOWER_DOWN', (tower.team === 'blue' ? '蓝方' : '红方') + ' 防线被击穿，炮台离线 45 秒', 'warning', 'warn', 'all', tower.position);
      }
      return { applied, shieldAbsorbed: 0, destroyed: !tower.hp, creditsAwarded: 0 };
    }
    const idx = ctx.relays.findIndex((r) => r.id === targetId);
    if (idx < 0) return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    const rl = ctx.relays[idx];
    if (rl.team === attackerTeam) return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    rl.hp = Math.max(0, rl.hp - rawDamage);
    if (attacker) attacker.stats.damageDealt += rawDamage;
    if (rl.hp <= 0) {
      ctx.relays.splice(idx, 1);
      const creditsAwarded = attacker ? REWARDS.relay : 0;
      if (attacker) {
        attacker.credits += creditsAwarded;
        attacker.skillCharge = clamp(attacker.skillCharge + 18, 0, 100);
      }
      ctx.pushLog(`敌方部署中继塔被摧毁！`, attackerTeam, attackerTeam);
      ctx.pushLog(`警报：己方部署中继塔已被敌军摧毁！`, 'warn', rl.team);
      return { applied: rawDamage, shieldAbsorbed: 0, destroyed: true, creditsAwarded };
    }
    return { applied: rawDamage, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
  }

  if (targetKind === 'event_node' && ctx.activeEvent && ctx.activeEvent.id === targetId) {
    if (ctx.activeEvent.kind === 'meteor_fall' && ctx.activeEvent.phase === 'active') {
      const curHp = ctx.activeEvent.hp ?? 450;
      const nextHp = Math.max(0, curHp - rawDamage);
      ctx.activeEvent.hp = nextHp;
      if (attacker) attacker.stats.damageDealt += rawDamage;
      if (nextHp <= 0) {
        ctx.awardEventEnergy(ctx.activeEvent.id, attackerTeam, ctx.activeEvent.rewardEnergy, attacker ?? undefined);
        ctx.pushLog(
          `${attacker ? attacker.name : '舰队'} 击碎富矿陨星核心，为阵营入库 +${ctx.activeEvent.rewardEnergy} 能源！`,
          'gold',
          'all',
        );
        ctx.activeEvent.phase = 'cleanup';
        ctx.activeEvent.timeRemaining = 4;
        ctx.activeEvent.phaseDuration = 4;
        return { applied: rawDamage, shieldAbsorbed: 0, destroyed: true, creditsAwarded: attacker ? REWARDS.event : 0 };
      }
      return { applied: rawDamage, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
    }
  }

  return { applied: 0, shieldAbsorbed: 0, destroyed: false, creditsAwarded: 0 };
}

/**
 * Authoritative repair — server calculates amount strictly from role, module, upgrades, range & cooldown.
 */
export function applyRepairAction(
  ctx: StarlightSimContext,
  healerId: string,
  targetKind: 'station' | 'shuttle',
  targetId: string,
): { ok: boolean; repaired: number; reason?: string } {
  if (ctx.winner) return { ok: false, repaired: 0, reason: 'match_ended' };
  const healer = ctx.players.get(healerId);
  if (!healer || !healer.connected || !healer.alive) {
    return { ok: false, repaired: 0, reason: 'healer_unavailable' };
  }
  if (ctx.matchTime - healer.lastRepairAt < STARLIGHT_MATCH_DEFAULTS.repairCooldownSec) {
    return { ok: false, repaired: 0, reason: 'repair_cooldown' };
  }

  const baseRepair = healer.role === 'engineer' ? 145 : 68;
  const modMult = STARLIGHT_MECHA_MODULES[healer.moduleId].repairMult;
  const upgradeMult = ctx.factions[healer.team].forwardRepairUntil > ctx.matchTime ? 1.28 : 1.0;
  const amount = Math.round(baseRepair * modMult * upgradeMult);

  if (targetKind === 'station') {
    const st = ctx.stations.find((s) => s.id === targetId);
    if (!st || st.owner !== healer.team) {
      return { ok: false, repaired: 0, reason: 'invalid_station' };
    }
    if (dist3(healer.position, st.position) > st.captureRadius + 65) {
      return { ok: false, repaired: 0, reason: 'out_of_range' };
    }
    const before = st.hp;
    if (before >= st.maxHp) return { ok: false, repaired: 0, reason: 'already_full_hp' };
    healer.lastRepairAt = ctx.matchTime;
    st.hp = Math.min(st.maxHp, st.hp + amount);
    const delta = st.hp - before;
    healer.stats.repairs += delta;
    healer.credits += Math.round(delta * REWARDS.stationRepair);
    healer.skillCharge = clamp(healer.skillCharge + 10, 0, 100);
    st.state = st.hp < st.maxHp ? 'repairing' : 'mining';
    checkMissionProgressOnRepair(ctx, healer, st);
    return { ok: true, repaired: delta };
  }

  if (targetKind === 'shuttle') {
    const sh = ctx.shuttles.find((s) => s.id === targetId);
    if (!sh || sh.team !== healer.team || sh.status === 'destroyed' || sh.status === 'delivered') {
      return { ok: false, repaired: 0, reason: 'invalid_shuttle' };
    }
    if (dist3(healer.position, sh.position) > 95) {
      return { ok: false, repaired: 0, reason: 'out_of_range' };
    }
    const before = sh.hp;
    if (before >= sh.maxHp && sh.shield >= sh.maxShield) {
      return { ok: false, repaired: 0, reason: 'already_full_hp' };
    }
    healer.lastRepairAt = ctx.matchTime;
    sh.hp = Math.min(sh.maxHp, sh.hp + amount);
    sh.shield = Math.min(sh.maxShield, sh.shield + Math.round(amount * 0.45));
    const delta = sh.hp - before;
    healer.stats.repairs += delta;
    healer.credits += Math.round(delta * REWARDS.shuttleRepair);
    healer.skillCharge = clamp(healer.skillCharge + 10, 0, 100);
    return { ok: true, repaired: delta };
  }

  return { ok: false, repaired: 0, reason: 'invalid_target' };
}

/**
 * Authoritative skill activation — uses server-side player.position only; enforces charge & cooldown.
 */
export function activatePlayerSkillAction(
  ctx: StarlightSimContext,
  playerId: string,
): { ok: boolean; reason?: string } {
  if (ctx.winner) return { ok: false, reason: 'match_ended' };
  const p = ctx.players.get(playerId);
  if (!p || !p.alive || !p.connected) return { ok: false, reason: 'unavailable' };
  if (p.skillCooldown > 0) return { ok: false, reason: 'skill_cooldown' };
  if (p.skillCharge < 100) return { ok: false, reason: 'insufficient_charge' };

  const origin = { ...p.position };
  const spec = UNIT_STATS_BASE[p.unitId];
  p.skillCharge = 0;
  p.skillCooldown = spec.skillCooldown;

  if (p.role === 'engineer') {
    p.skillActiveUntil = ctx.matchTime + 6;
    let restored = 0;
    for (const ally of ctx.players.values()) {
      if (ally.team !== p.team || !ally.connected || !ally.alive || dist3(origin, ally.position) > traits.relayReach) continue;
      // Do not clip a Titan's temporary overshield.
      const amount = Math.max(0, Math.min(traits.relayShield, ally.maxShield - ally.shield));
      ally.shield += amount;
      restored += amount;
    }
    // One emergency repair per cast, prioritising the most damaged convoy in reach.
    const patient = ctx.shuttles.filter(s => s.team === p.team && s.hp > 0 && s.hp < s.maxHp &&
      s.status !== 'delivered' && s.status !== 'destroyed' && dist3(origin, s.position) <= 95)
      .sort((a,b) => a.hp/a.maxHp - b.hp/b.maxHp)[0];
    if (patient) {
      const repaired = Math.min(180, patient.maxHp - patient.hp);
      patient.hp += repaired;
      p.stats.repairs += repaired;
      ctx.pushLog(`${p.name} 紧急抢修 ${patient.originStationId} 站运输艇 +${Math.round(repaired)}`, p.team, p.team);
    }
    const existing = ctx.relays.filter((r) => r.ownerId === p.id);
    if (existing.length >= 2) {
      const idx = ctx.relays.findIndex((r) => r.id === existing[0].id);
      if (idx >= 0) ctx.relays.splice(idx, 1);
    }
    ctx.relays.push({
      id: `relay-${ctx.nextSeq()}`,
      team: p.team,
      ownerId: p.id,
      position: { x: origin.x, y: origin.y, z: origin.z },
      radius: 90,
      hp: 260,
      maxHp: 260,
      ttl: 45,
    });
    for (const st of ctx.stations) {
      if (st.owner === p.team && dist3(origin, st.position) <= 130) {
        const before = st.hp;
        st.hp = Math.min(st.maxHp, st.hp + 260);
        p.stats.repairs += st.hp - before;
        if (st.hp >= st.maxHp * 0.45 && st.state === 'damaged') st.state = 'repairing';
      }
    }
    ctx.pushLog(`${p.name} 部署战术中继塔，抢修周边设施，恢复 ${Math.round(restored)} 点护盾`, p.team, p.team);
    return { ok: true };
  }

  if (p.role === 'heavy_guard') {
    p.shieldDomeUntil = ctx.matchTime + 8;
    p.skillActiveUntil = ctx.matchTime + 8;
    p.shield = Math.min(p.maxShield * 1.5, p.shield + 140);
    for (const sh of ctx.shuttles) {
      if (sh.team === p.team && dist3(origin, sh.position) <= 90) {
        sh.shield = Math.min(sh.maxShield, sh.shield + 140);
        sh.shieldedByUnit = true;
      }
    }
    ctx.pushLog(`${p.name} 展开重装壁垒护盾穹顶，保护运输艇与据点！`, p.team, p.team);
    return { ok: true };
  }

  if (p.role === 'recon') {
    p.skillActiveUntil = ctx.matchTime + 7.5;
    ctx.players.forEach((other) => {
      if (other.team !== p.team && other.alive && dist3(origin, other.position) <= 340) {
        other.markedUntil = Math.max(other.markedUntil, ctx.matchTime + 9);
        other.spottedByEnemyUntil = Math.max(other.spottedByEnemyUntil, ctx.matchTime + 11);
      }
    });
    if (ctx.enableAi) {
      for (const ai of ctx.aiDirector.units) {
        if (ai.team !== p.team && ai.alive && dist3(origin, ai.position) <= 340) {
          ai.markedUntil = Math.max(ai.markedUntil, ctx.matchTime + 9);
          if (p.team === 'blue') ai.spottedByBlueUntil = Math.max(ai.spottedByBlueUntil, ctx.matchTime + 11);
          else ai.spottedByRedUntil = Math.max(ai.spottedByRedUntil, ctx.matchTime + 11);
        }
      }
    }
    for (const sh of ctx.shuttles) {
      if (sh.team !== p.team && dist3(origin, sh.position) <= 320) {
        sh.slowedUntil = Math.max(sh.slowedUntil, ctx.matchTime + 7.5);
      }
    }
    ctx.pushLog(`${p.name} 释放 EMP 侦察脉冲：标记敌机并干扰敌方运输艇引擎！`, p.team, p.team);
    return { ok: true };
  }

  if (p.role === 'melee') {
    p.overdriveUntil = p.skillActiveUntil = ctx.matchTime + RAGE.duration;
    p.weaponHeat = p.chassisHeat = p.reloadingUntil = 0;
    p.weaponOverheated = p.chassisOverheated = p.boostExhausted = false;
    p.ammo = p.maxAmmo;
    p.energy = spec.energyCapacity;
    ctx.pushLog(`${p.name} 启动双刃暴走，近战吸血、双热解除！`, p.team, p.team);
    return { ok: true };
  }

  if (p.role === 'skirmisher') {
    p.ammo = p.maxAmmo;
    p.reloadingUntil = 0;
    p.overdriveUntil = ctx.matchTime + 6.5;
    p.skillActiveUntil = ctx.matchTime + 6.5;
    p.chassisHeat = Math.max(0, p.chassisHeat - 38);
    p.weaponHeat = Math.max(0, p.weaponHeat - 38);
    p.chassisOverheated = false;
    p.weaponOverheated = false;
    ctx.pushLog(`${p.name} 启动游击超频突袭，大幅提升截击机动与射速！`, p.team, p.team);
    return { ok: true };
  }

  // energy_assault: Orbital Energy Burst along facing direction
  p.skillActiveUntil = ctx.matchTime + 3.0;
  const beamDir = {
    x: -Math.sin(p.yaw) * Math.cos(p.pitch),
    y: Math.sin(p.pitch),
    z: -Math.cos(p.yaw) * Math.cos(p.pitch),
  };
  const norm = normalizeVec3(beamDir) ?? { x: 0, y: 0, z: -1 };
  for (const sh of ctx.shuttles) {
    if (sh.team !== p.team && intersectRaySphere(origin, norm, sh.position, 22, 240)) {
      applyAuthoritativeDamageAction(ctx, p, 'shuttle', sh.id, 130, 1.2);
    }
  }
  if (ctx.enableAi) {
    for (const ai of ctx.aiDirector.units) {
      if (ai.team !== p.team && ai.alive && intersectRaySphere(origin, norm, ai.position, 18, 240)) {
        applyAuthoritativeDamageAction(ctx, p, 'ai', ai.id, 120, 1.2);
      }
    }
  }
  ctx.players.forEach((other) => {
    if (other.team !== p.team && other.alive && intersectRaySphere(origin, norm, other.position, 18, 240)) {
      applyAuthoritativeDamageAction(ctx, p, 'player', other.id, 110, 1.2);
    }
  });
  for (const site of ctx.stations) {
    if (site.owner && site.owner !== p.team && intersectRaySphere(origin, norm, site.position, 28, 240))
      applyAuthoritativeDamageAction(ctx, p, 'station', site.id, 260);
  }
  for (const tower of ctx.batteries) {
    if (tower.team !== p.team && tower.hp > 0 && intersectRaySphere(origin, norm, tower.position, 14, 240))
      applyAuthoritativeDamageAction(ctx, p, 'relay', tower.id, 260);
  }
  ctx.pushLog(`${p.name} 释放天穹轨道聚能光束！`, p.team, p.team);
  return { ok: true };
}
