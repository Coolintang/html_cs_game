import type { AiUnitNet, CombatShotNet, StarlightSimSnapshot } from '../starlightProtocol.ts';

// Full independent frames. Missing a packet never requires a keyframe or a roster resync.
// Append new fields only, and negotiate a new version before changing column order.
function packUnit(u: AiUnitNet) {
  return [
    u.id,
    u.name,
    u.team,
    u.unitClass,
    u.archetype,
    u.unitId,
    u.state,
    u.position.x,
    u.position.y,
    u.position.z,
    u.yaw,
    u.hp,
    u.maxHp,
    u.shield,
    u.maxShield,
    u.alive,
    u.markedUntil,
    u.spottedByBlueUntil,
    u.spottedByRedUntil,
    u.difficulty,
  ] as const;
}

function unpackUnit(row: ReturnType<typeof packUnit>): AiUnitNet {
  const [
    id,
    name,
    team,
    unitClass,
    archetype,
    unitId,
    state,
    x,
    y,
    z,
    yaw,
    hp,
    maxHp,
    shield,
    maxShield,
    alive,
    markedUntil,
    spottedByBlueUntil,
    spottedByRedUntil,
    difficulty,
  ] = row;
  return {
    id,
    name,
    team,
    unitClass,
    archetype,
    unitId,
    state,
    position: { x, y, z },
    yaw,
    hp,
    maxHp,
    shield,
    maxShield,
    alive,
    // JSON encodes missing tuple entries as null.
    markedUntil: markedUntil ?? undefined,
    spottedByBlueUntil: spottedByBlueUntil ?? undefined,
    spottedByRedUntil: spottedByRedUntil ?? undefined,
    difficulty: difficulty ?? undefined,
  };
}

function packShot(s: CombatShotNet) {
  return [s.id, s.team, s.shooterKind, s.shooterId, s.from, s.to, s.hit, s.targetKind, s.targetId, s.blade, s.cut, s.rage] as const;
}

function unpackShot(row: ReturnType<typeof packShot>): CombatShotNet {
  const [id, team, shooterKind, shooterId, from, to, hit, targetKind, targetId, blade, cut, rage] = row;
  return {
    id,
    team,
    shooterKind,
    shooterId,
    from,
    to,
    hit,
    targetKind: targetKind ?? undefined,
    targetId: targetId ?? undefined,
    blade: blade ?? undefined,
    cut: cut ?? undefined,
    rage: rage ?? undefined,
  };
}

export function packSnapshot(s: StarlightSimSnapshot) {
  return { ...s, aiUnits: s.aiUnits.map(packUnit), recentShots: s.recentShots?.map(packShot) };
}

export function unpackSnapshot(s: ReturnType<typeof packSnapshot>): StarlightSimSnapshot {
  return { ...s, aiUnits: s.aiUnits.map(unpackUnit), recentShots: s.recentShots?.map(unpackShot) };
}
