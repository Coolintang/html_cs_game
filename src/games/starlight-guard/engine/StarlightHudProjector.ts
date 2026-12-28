import * as THREE from 'three';
import type {
  ControlPointId,
  ProjectedMarker,
  RadarBlip,
  TeamId,
} from '../starlightTypes';
import type { StarlightArenaResult } from '../starlightArena';
import {
  STARLIGHT_MECHA_MODULES,
  type MechaModuleId,
  type StarlightSimSnapshot,
} from '../../../shared/starlightProtocol';

export interface HudControlPointRef {
  id: ControlPointId;
  name: string;
  position: THREE.Vector3;
  captureRadius: number;
  owner: TeamId | 'neutral';
  contested: boolean;
  lockTimer: number;
}

export interface HudProjectionInput {
  camera: THREE.PerspectiveCamera;
  playerPos: THREE.Vector3;
  playerYaw: number;
  playerTeam: TeamId;
  localPlayerId: string | null;
  moduleId: MechaModuleId;
  inEmpStorm: boolean;
  elapsed: number;
  points: HudControlPointRef[];
  arena: StarlightArenaResult;
  friendlyBasePos: THREE.Vector3;
  simSnap: StarlightSimSnapshot | null;
}

const _v1 = new THREE.Vector3();
const _vProj = new THREE.Vector3();

export function isEnemyDetected(
  input: HudProjectionInput,
  pos: { x: number; y: number; z: number },
  spottedUntil: number,
  markedUntil: number,
): boolean {
  if (input.inEmpStorm) return false;
  const snap = input.simSnap;
  const now = snap?.matchTime ?? input.elapsed;
  if (snap && snap.factions[input.playerTeam].orbitalScanUntil > now) return true;
  if (spottedUntil > now || markedUntil > now) return true;
  const sensorRange = 330 * STARLIGHT_MECHA_MODULES[input.moduleId].radarRangeMult;
  const d = Math.hypot(
    pos.x - input.playerPos.x,
    pos.y - input.playerPos.y,
    pos.z - input.playerPos.z,
  );
  return d <= sensorRange;
}

export function buildProjectedMarkers(input: HudProjectionInput): ProjectedMarker[] {
  const markers: ProjectedMarker[] = [];
  input.camera.updateMatrixWorld();

  const projectWorld = (pos: THREE.Vector3): { x: number; y: number; visible: boolean } => {
    _vProj.copy(pos).project(input.camera);
    const visible = _vProj.z >= -1 && _vProj.z <= 1;
    const x = (_vProj.x + 1) * 0.5;
    const y = (1 - _vProj.y) * 0.5;
    return { x, y, visible };
  };

  // 3 Resource Points
  for (const pt of input.points) {
    _v1.copy(pt.position);
    _v1.y += 26;
    const p = projectWorld(_v1);
    if (!p.visible) continue;
    const dist = Math.round(input.playerPos.distanceTo(pt.position));
    const offscreen = p.x < 0.04 || p.x > 0.96 || p.y < 0.09 || p.y > 0.9;
    markers.push({
      id: `pt-${pt.id}`,
      label: pt.id,
      subLabel: `${dist}m`,
      x: THREE.MathUtils.clamp(p.x, 0.04, 0.96),
      y: THREE.MathUtils.clamp(p.y, 0.09, 0.9),
      distance: dist,
      kind: 'point',
      owner: pt.owner,
      contested: pt.contested,
      lockTimer: Math.ceil(pt.lockTimer),
      offscreen,
    });
  }

  // Friendly Spawn Hangar Base Marker
  _v1.copy(input.friendlyBasePos);
  _v1.y += 18;
  const bp = projectWorld(_v1);
  if (bp.visible && input.playerPos.distanceTo(input.friendlyBasePos) > input.arena.baseSafeRadius) {
    const dist = Math.round(input.playerPos.distanceTo(input.friendlyBasePos));
    const offscreen = bp.x < 0.04 || bp.x > 0.96 || bp.y < 0.09 || bp.y > 0.9;
    markers.push({
      id: 'friendly-base',
      label: input.playerTeam === 'blue' ? '蓝方机库' : '红方机库',
      subLabel: `${dist}m`,
      x: THREE.MathUtils.clamp(bp.x, 0.04, 0.96),
      y: THREE.MathUtils.clamp(bp.y, 0.09, 0.9),
      distance: dist,
      kind: 'base',
      owner: input.playerTeam,
      offscreen,
    });
  }

  // Nearby or damaged Destructible Floating Structures (skip friendly turrets)
  for (const s of input.arena.destructibles) {
    if (!s.alive) continue;
    if (s.team !== 'neutral' && s.team === input.playerTeam) continue;
    const dist = input.playerPos.distanceTo(s.position);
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

  // Authoritative Shuttles, Salvage Crates, Dynamic Space Events, Tactical Pings, Remote Pilots & Server AI
  if (input.simSnap) {
    for (const sh of input.simSnap.shuttles) {
      _v1.set(sh.position.x, sh.position.y + 8, sh.position.z);
      const sp = projectWorld(_v1);
      if (!sp.visible) continue;
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      const offscreen = sp.x < 0.05 || sp.x > 0.95 || sp.y < 0.09 || sp.y > 0.9;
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
        offscreen,
      });
    }

    for (const cr of input.simSnap.crates) {
      _v1.set(cr.position.x, cr.position.y + 6, cr.position.z);
      const cp = projectWorld(_v1);
      if (!cp.visible) continue;
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      const offscreen = cp.x < 0.05 || cp.x > 0.95 || cp.y < 0.09 || cp.y > 0.9;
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
        offscreen,
      });
    }

    if (input.simSnap.activeEvent) {
      const ev = input.simSnap.activeEvent;
      _v1.set(ev.position.x, ev.position.y + 22, ev.position.z);
      const ep = projectWorld(_v1);
      if (ep.visible) {
        const dist = Math.round(input.playerPos.distanceTo(_v1));
        const offscreen = ep.x < 0.06 || ep.x > 0.94 || ep.y < 0.1 || ep.y > 0.88;
        markers.push({
          id: ev.id,
          label: `${ev.phase === 'telegraph' ? '预警 · ' : ''}${ev.title}`,
          subLabel: `${dist}m · ${ev.timeRemaining}s`,
          x: THREE.MathUtils.clamp(ep.x, 0.06, 0.94),
          y: THREE.MathUtils.clamp(ep.y, 0.1, 0.88),
          distance: dist,
          kind: 'event',
          hpRatio: ev.maxHp ? (ev.hp ?? 0) / ev.maxHp : undefined,
          offscreen,
        });
      }
    }

    for (const ping of input.simSnap.pings) {
      if (ping.team !== input.playerTeam) continue;
      _v1.set(ping.position.x, ping.position.y + 4, ping.position.z);
      const pp = projectWorld(_v1);
      if (!pp.visible) continue;
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      const offscreen = pp.x < 0.05 || pp.x > 0.95 || pp.y < 0.09 || pp.y > 0.9;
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
        offscreen,
      });
    }

    for (const rp of input.simSnap.players) {
      if (rp.id === input.localPlayerId || !rp.connected || !rp.alive) continue;
      if (
        rp.team !== input.playerTeam &&
        !isEnemyDetected(input, rp.position, rp.spottedByEnemyUntil, rp.markedUntil)
      ) {
        continue;
      }
      _v1.set(rp.position.x, rp.position.y + 4.5, rp.position.z);
      const pp = projectWorld(_v1);
      if (!pp.visible || pp.x < 0.04 || pp.x > 0.96 || pp.y < 0.08 || pp.y > 0.92) continue;
      const dist = Math.round(input.playerPos.distanceTo(_v1));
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

    const archTag: Record<string, string> = {
      patrol: '巡逻',
      escort: '护航',
      assault: '突击',
      recon: '侦察',
    };
    for (const ai of input.simSnap.aiUnits ?? []) {
      if (!ai.alive) continue;
      const isEnemy = ai.team !== input.playerTeam;
      const spottedUntil = input.playerTeam === 'blue' ? ai.spottedByBlueUntil : ai.spottedByRedUntil;
      if (isEnemy && !isEnemyDetected(input, ai.position, spottedUntil, ai.markedUntil)) {
        continue;
      }
      _v1.set(ai.position.x, ai.position.y + (ai.archetype === 'patrol' ? 2.5 : 4.2), ai.position.z);
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      if (!isEnemy && dist > 360) continue;
      if (isEnemy && ai.archetype === 'patrol' && dist > 380) continue;
      const ap = projectWorld(_v1);
      if (!ap.visible || ap.x < 0.04 || ap.x > 0.96 || ap.y < 0.08 || ap.y > 0.92) continue;
      markers.push({
        id: ai.id,
        label: isEnemy ? `${ai.name} [${archTag[ai.archetype] ?? 'AI'}]` : ai.name,
        subLabel: `${dist}m`,
        x: ap.x,
        y: ap.y,
        distance: dist,
        kind: 'ai_unit',
        owner: ai.team,
        archetype: ai.archetype,
        hpRatio: Math.max(0, (ai.hp + ai.shield) / Math.max(1, ai.maxHp + ai.maxShield)),
      });
    }
  }

  return resolveMarkerOverlaps(markers, input.playerTeam);
}

const MARKER_SEP_X = 0.072;
const MARKER_SEP_Y = 0.044;
const NUDGE_OFFSETS = [-0.046, 0.046, -0.092, 0.092, -0.138, 0.138];

function markerPriority(m: ProjectedMarker, playerTeam: TeamId): number {
  const isHostile = Boolean(m.owner && m.owner !== 'neutral' && m.owner !== playerTeam);
  switch (m.kind) {
    case 'event':
      return 100;
    case 'shuttle':
      return 90;
    case 'point':
      return 80;
    case 'crate':
      return 70;
    case 'remote_player':
    case 'ai_unit':
      return isHostile ? 65 : 45;
    case 'ping':
      return 60;
    case 'base':
      return 40;
    case 'structure':
      return 30;
    default:
      return 50;
  }
}

/**
 * Deterministic screen-space anti-overlap & center-reticle protection pass.
 * Keeps highest-priority tactical markers anchored while nudging or compacting
 * secondary overlapping labels, and marks non-hostile markers inside the center reticle cone.
 */
export function resolveMarkerOverlaps(
  markers: ProjectedMarker[],
  playerTeam: TeamId,
): ProjectedMarker[] {
  const ordered = [...markers].sort((a, b) => {
    const dp = markerPriority(b, playerTeam) - markerPriority(a, playerTeam);
    if (dp !== 0) return dp;
    return a.distance - b.distance;
  });

  const placed: ProjectedMarker[] = [];

  for (const m of ordered) {
    const collidesAt = (cx: number, cy: number): boolean =>
      placed.some(
        (p) => Math.abs(cx - p.x) < MARKER_SEP_X && Math.abs(cy - p.y) < MARKER_SEP_Y,
      );

    let finalY = m.y;
    let compact = false;

    if (collidesAt(m.x, finalY)) {
      let resolved = false;
      for (const dy of NUDGE_OFFSETS) {
        const candY = THREE.MathUtils.clamp(m.y + dy, 0.085, 0.905);
        if (!collidesAt(m.x, candY)) {
          finalY = candY;
          resolved = true;
          break;
        }
      }
      if (!resolved) {
        // Extreme crowding: pick candidate maximizing clearance & collapse sub-label
        let bestY = finalY;
        let bestClear = -1;
        for (const dy of NUDGE_OFFSETS) {
          const candY = THREE.MathUtils.clamp(m.y + dy, 0.085, 0.905);
          let minDist = Infinity;
          for (const p of placed) {
            const d = Math.hypot((m.x - p.x) / MARKER_SEP_X, (candY - p.y) / MARKER_SEP_Y);
            if (d < minDist) minDist = d;
          }
          if (minDist > bestClear) {
            bestClear = minDist;
            bestY = candY;
          }
        }
        finalY = bestY;
        compact = true;
      }
    }

    const isHostile =
      (m.kind === 'remote_player' || m.kind === 'ai_unit' || m.kind === 'enemy_ace' || m.kind === 'enemy_trooper') &&
      m.owner !== playerTeam;
    const nearCenter = !isHostile && Math.hypot(m.x - 0.5, finalY - 0.5) < 0.088;

    placed.push({
      ...m,
      y: finalY,
      compact: compact || m.compact,
      nearCenter,
    });
  }

  return placed;
}

export function buildRadarBlips(input: HudProjectionInput): RadarBlip[] {
  const blips: RadarBlip[] = [];
  const radarRange = 580;
  const cosY = Math.cos(input.playerYaw);
  const sinY = Math.sin(input.playerYaw);

  const toLocal = (wx: number, wy: number, wz: number) => {
    const dx = wx - input.playerPos.x;
    const dz = wz - input.playerPos.z;
    const rx = (dx * cosY - dz * sinY) / radarRange;
    const rz = (dx * sinY + dz * cosY) / radarRange;
    const len = Math.hypot(rx, rz);
    const scale = len > 0.94 ? 0.94 / len : 1;
    return { x: rx * scale, z: rz * scale, dy: wy - input.playerPos.y };
  };

  for (const pt of input.points) {
    const rel = toLocal(pt.position.x, pt.position.y, pt.position.z);
    blips.push({ ...rel, kind: 'point', label: pt.id, owner: pt.owner });
  }
  const bb = toLocal(input.arena.blueBasePos.x, input.arena.blueBasePos.y, input.arena.blueBasePos.z);
  blips.push({ ...bb, kind: 'base_blue', label: '蓝' });
  const rb = toLocal(input.arena.redBasePos.x, input.arena.redBasePos.y, input.arena.redBasePos.z);
  blips.push({ ...rb, kind: 'base_red', label: '红' });

  for (const s of input.arena.destructibles) {
    if (!s.alive) continue;
    const rel = toLocal(s.position.x, s.position.y, s.position.z);
    blips.push({ ...rel, kind: 'structure' });
  }

  if (input.simSnap) {
    for (const rp of input.simSnap.players) {
      if (rp.id === input.localPlayerId || !rp.connected || !rp.alive) continue;
      const isEnemy = rp.team !== input.playerTeam;
      if (isEnemy && !isEnemyDetected(input, rp.position, rp.spottedByEnemyUntil, rp.markedUntil)) {
        continue;
      }
      const rel = toLocal(rp.position.x, rp.position.y, rp.position.z);
      blips.push({
        ...rel,
        kind: isEnemy ? 'enemy_ace' : 'ally_ace',
        owner: rp.team,
      });
    }

    for (const ai of input.simSnap.aiUnits ?? []) {
      if (!ai.alive) continue;
      const isEnemy = ai.team !== input.playerTeam;
      const spottedUntil = input.playerTeam === 'blue' ? ai.spottedByBlueUntil : ai.spottedByRedUntil;
      if (isEnemy && !isEnemyDetected(input, ai.position, spottedUntil, ai.markedUntil)) {
        continue;
      }
      const rel = toLocal(ai.position.x, ai.position.y, ai.position.z);
      const isHeavy = ai.archetype !== 'patrol';
      blips.push({
        ...rel,
        kind: isEnemy
          ? isHeavy
            ? 'enemy_ace'
            : 'enemy_trooper'
          : isHeavy
            ? 'ally_ace'
            : 'ally_trooper',
        owner: ai.team,
      });
    }

    for (const sh of input.simSnap.shuttles) {
      const rel = toLocal(sh.position.x, sh.position.y, sh.position.z);
      blips.push({
        ...rel,
        kind: sh.team === 'blue' ? 'shuttle_blue' : 'shuttle_red',
        owner: sh.team,
      });
    }
    for (const cr of input.simSnap.crates) {
      const rel = toLocal(cr.position.x, cr.position.y, cr.position.z);
      blips.push({ ...rel, kind: 'crate' });
    }
    if (input.simSnap.activeEvent) {
      const ev = input.simSnap.activeEvent;
      const ep = ev.position;
      const rel = toLocal(ep.x, ep.y, ep.z);
      if (ev.kind === 'emp_storm' && ev.phase === 'active') {
        blips.push({ ...rel, kind: 'emp_zone', radius: ev.radius / radarRange });
      }
      blips.push({ ...rel, kind: 'event', label: '!' });
    }
    for (const ping of input.simSnap.pings) {
      if (ping.team !== input.playerTeam) continue;
      const rel = toLocal(ping.position.x, ping.position.y, ping.position.z);
      blips.push({ ...rel, kind: 'ping', owner: ping.team });
    }
  }

  return blips;
}
