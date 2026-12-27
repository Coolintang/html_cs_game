import * as THREE from 'three';
import type { JumpPad, PortalNode } from '../arena';
import type { CombatEntity } from '../entities';
import type {
  DamagePopup,
  ExtractionZoneDef,
  GameMode,
  RadarBlip,
  ScoreboardRow,
  SquadId,
  TeamId,
} from '../types';
import type {
  FireZone,
  LootCrateVisual,
  NukeDropInfo,
  SmokeCloud,
  WorldDamagePopup,
} from './engineTypes';

const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpVecC = new THREE.Vector3();

export interface LocalPlayerHudRef {
  id: string;
  name: string;
  team: TeamId;
  squadId: SquadId;
  alive: boolean;
  score: number;
  kills: number;
  deaths: number;
  headshots: number;
  pos: THREE.Vector3;
  eyeHeight: number;
  yaw: number;
  pitch: number;
}

export function buildScoreboardData(
  player: LocalPlayerHudRef,
  gameMode: GameMode,
  pendingScore: number,
  entities: Map<string, CombatEntity>,
  entityPendingScores: Map<string, number>
): ScoreboardRow[] {
  const rows: ScoreboardRow[] = [
    {
      id: player.id || 'local',
      name: player.name,
      team: player.team,
      squadId: gameMode === 'extraction' ? player.squadId : undefined,
      isSelf: true,
      isBot: false,
      alive: player.alive,
      score: player.score,
      pendingScore: gameMode === 'extraction' ? pendingScore : undefined,
      kills: player.kills,
      deaths: player.deaths,
      headshots: player.headshots,
    },
  ];
  entities.forEach((ent) => {
    rows.push({
      id: ent.id,
      name: ent.name,
      team: ent.team,
      squadId: gameMode === 'extraction' ? ent.squadId : undefined,
      isSelf: false,
      isBot: ent.isBot,
      alive: ent.alive,
      score: ent.score,
      pendingScore:
        gameMode === 'extraction' && !ent.isBot
          ? (entityPendingScores.get(ent.id) ?? 0)
          : undefined,
      kills: ent.kills,
      deaths: ent.deaths,
      headshots: ent.headshots,
    });
  });
  rows.sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
  return rows;
}

export function isSegmentBlockedBySmokeClouds(
  smokeClouds: SmokeCloud[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  radiusScale = 1.0
): boolean {
  if (smokeClouds.length === 0) return false;
  const abX = b.x - a.x;
  const abY = b.y - a.y;
  const abZ = b.z - a.z;
  const abLenSq = abX * abX + abY * abY + abZ * abZ;
  if (abLenSq < 0.0001) return false;
  for (let i = 0; i < smokeClouds.length; i++) {
    const s = smokeClouds[i];
    const t = THREE.MathUtils.clamp(
      ((s.center.x - a.x) * abX + (s.center.y - a.y) * abY + (s.center.z - a.z) * abZ) / abLenSq,
      0,
      1
    );
    const cx = a.x + abX * t - s.center.x;
    const cy = a.y + abY * t - s.center.y;
    const cz = a.z + abZ * t - s.center.z;
    const r = s.radius * radiusScale;
    if (cx * cx + cy * cy + cz * cz <= r * r) return true;
  }
  return false;
}

export function isEntityInPlayerFOV(
  player: LocalPlayerHudRef,
  ent: CombatEntity,
  smokeClouds: SmokeCloud[],
  raycaster: THREE.Raycaster,
  wallMeshes: THREE.Object3D[]
): boolean {
  const eyeX = player.pos.x;
  const eyeY = player.pos.y + player.eyeHeight;
  const eyeZ = player.pos.z;
  const targetY = ent.pos.y + (ent.crouching ? 0.92 : 1.38);
  const dx = ent.pos.x - eyeX;
  const dy = targetY - eyeY;
  const dz = ent.pos.z - eyeZ;
  const dist = Math.hypot(dx, dy, dz);
  if (dist > 95) return false;
  if (dist < 0.35) return true;

  const cosP = Math.cos(player.pitch);
  const fwdX = -Math.sin(player.yaw) * cosP;
  const fwdY = Math.sin(player.pitch);
  const fwdZ = -Math.cos(player.yaw) * cosP;
  const dot = (dx * fwdX + dy * fwdY + dz * fwdZ) / dist;
  if (dot < 0.454) return false;

  _tmpVecA.set(eyeX, eyeY, eyeZ);
  _tmpVecB.set(ent.pos.x, targetY, ent.pos.z);
  if (isSegmentBlockedBySmokeClouds(smokeClouds, _tmpVecA, _tmpVecB, 0.88)) return false;

  const prevFar = raycaster.far;
  raycaster.near = 0.1;
  raycaster.far = Math.max(0.1, dist - 0.35);
  raycaster.set(_tmpVecA, _tmpVecC.set(dx / dist, dy / dist, dz / dist));
  const chestHits = raycaster.intersectObjects(wallMeshes, false);
  if (!chestHits.some((h) => !h.object.userData?.glassId)) {
    raycaster.far = prevFar;
    return true;
  }

  const headY = ent.pos.y + (ent.crouching ? 1.26 : 1.74);
  const hdy = headY - eyeY;
  const hDist = Math.hypot(dx, hdy, dz);
  _tmpVecB.set(ent.pos.x, headY, ent.pos.z);
  if (!isSegmentBlockedBySmokeClouds(smokeClouds, _tmpVecA, _tmpVecB, 0.88)) {
    raycaster.far = Math.max(0.1, hDist - 0.35);
    raycaster.set(_tmpVecA, _tmpVecC.set(dx / hDist, hdy / hDist, dz / hDist));
    const headHits = raycaster.intersectObjects(wallMeshes, false);
    raycaster.far = prevFar;
    return !headHits.some((h) => !h.object.userData?.glassId);
  }

  raycaster.far = prevFar;
  return false;
}

export function buildRadarBlipsData(params: {
  gameMode: GameMode;
  player: LocalPlayerHudRef;
  extractionZones: ExtractionZoneDef[];
  lootCrates: LootCrateVisual[];
  activeNukeDrop: NukeDropInfo | null;
  portals: PortalNode[];
  jumpPads: JumpPad[];
  entities: Map<string, CombatEntity>;
  smokeClouds: SmokeCloud[];
  fireZones: FireZone[];
  raycaster: THREE.Raycaster;
  wallMeshes: THREE.Object3D[];
  isFriendlyEntity: (ent: CombatEntity) => boolean;
}): RadarBlip[] {
  const {
    gameMode,
    player,
    extractionZones,
    lootCrates,
    activeNukeDrop,
    portals,
    jumpPads,
    entities,
    smokeClouds,
    fireZones,
    raycaster,
    wallMeshes,
    isFriendlyEntity,
  } = params;
  const blips: RadarBlip[] = [];
  if (gameMode === 'extraction') {
    extractionZones.forEach((ez) => {
      blips.push({ id: ez.id, x: ez.x, z: ez.z, kind: 'extract' });
    });
    lootCrates.forEach((c) => {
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
    if (activeNukeDrop && !activeNukeDrop.claimedBy) {
      blips.push({
        id: activeNukeDrop.dropId,
        x: activeNukeDrop.x,
        z: activeNukeDrop.z,
        kind: 'nuke',
      });
    }
  }
  portals.forEach((p) => {
    blips.push({ id: p.id, x: p.x, z: p.z, kind: 'portal' });
  });
  jumpPads.forEach((j) => {
    blips.push({ id: j.id, x: j.x, z: j.z, kind: 'jumppad' });
  });
  entities.forEach((ent) => {
    if (!ent.alive) return;
    const friendly = isFriendlyEntity(ent);
    if (gameMode === 'tdm' || gameMode === 'extraction') {
      if (friendly) {
        blips.push({ id: ent.id, x: ent.pos.x, z: ent.pos.z, kind: 'ally' });
      } else if (isEntityInPlayerFOV(player, ent, smokeClouds, raycaster, wallMeshes)) {
        blips.push({ id: ent.id, x: ent.pos.x, z: ent.pos.z, kind: 'enemy' });
      }
      return;
    }
    if (gameMode === 'ffa') {
      if (isEntityInPlayerFOV(player, ent, smokeClouds, raycaster, wallMeshes)) {
        blips.push({ id: ent.id, x: ent.pos.x, z: ent.pos.z, kind: 'enemy' });
      }
      return;
    }
    blips.push({
      id: ent.id,
      x: ent.pos.x,
      z: ent.pos.z,
      kind: friendly ? 'ally' : 'enemy',
    });
  });
  smokeClouds.forEach((s, i) => {
    blips.push({ id: `s-${i}`, x: s.center.x, z: s.center.z, kind: 'smoke' });
  });
  fireZones.forEach((f, i) => {
    blips.push({ id: `f-${i}`, x: f.center.x, z: f.center.z, kind: 'fire' });
  });
  return blips;
}

export function projectWorldDamagePopups(
  worldPopups: WorldDamagePopup[],
  camera: THREE.PerspectiveCamera | undefined
): DamagePopup[] {
  if (worldPopups.length === 0 || !camera) return [];
  const out: DamagePopup[] = [];
  for (let i = 0; i < worldPopups.length; i++) {
    const wp = worldPopups[i];
    _tmpVecA.copy(wp.pos).project(camera);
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
