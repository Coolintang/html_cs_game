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
  getAiVisualPos?: (id: string) => { x: number; y: number; z: number } | null;
  getRemoteVisualPos?: (id: string) => { x: number; y: number; z: number } | null;
  viewportWidth?: number;
  viewportHeight?: number;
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

export type HitFeedbackKind = 'normal' | 'trait' | 'critical' | 'guarded' | null;

/**
 * Classifies server-authoritative hit receipt into distinct HUD reticle feedback tiers.
 * Ordinary role trait hits (e.g. blade/siege/focus) without critical=true map to 'trait',
 * never inflating into 'critical'.
 */
export function classifyHitFeedbackKind(receipt: {
  hit: boolean;
  guarded?: boolean;
  critical?: boolean;
  trait?: string;
}): HitFeedbackKind {
  if (!receipt.hit) return null;
  if (receipt.guarded) return 'guarded';
  if (receipt.critical) return 'critical';
  if (receipt.trait) return 'trait';
  return 'normal';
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

    for (const b of input.simSnap.batteries ?? []) {
      const dist = Math.round(input.playerPos.distanceTo(b.position));
      if (dist > 400) continue;
      const pp = projectWorld(_v1.set(b.position.x, b.position.y + 16, b.position.z));
      if (!pp.visible || pp.x < 0.04 || pp.x > 0.96 || pp.y < 0.08 || pp.y > 0.92) continue;
      markers.push({
        id: b.id,
        label: b.hp
          ? '轨道炮 ' + Math.ceil((b.hp / b.maxHp) * 100) + '%'
          : '离线 ' + Math.ceil(b.restoreAt - input.simSnap.matchTime) + 's',
        subLabel: dist + 'm',
        kind: 'ping',
        owner: b.team,
        x: pp.x,
        y: pp.y,
        distance: dist,
        hpRatio: b.hp / b.maxHp,
      });
    }
    for (const rp of input.simSnap.players) {
      if (rp.id === input.localPlayerId || !rp.connected || !rp.alive) continue;
      if (
        rp.team !== input.playerTeam &&
        !rp.cargo && !isEnemyDetected(input, rp.position, rp.spottedByEnemyUntil, rp.markedUntil)
      ) {
        continue;
      }
      const rPos = input.getRemoteVisualPos?.(rp.id) ?? rp.position;
      _v1.set(rPos.x, rPos.y + 4.5, rPos.z);
      const pp = projectWorld(_v1);
      if (!pp.visible || pp.x < 0.04 || pp.x > 0.96 || pp.y < 0.08 || pp.y > 0.92) continue;
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      markers.push({
        id: rp.id,
        label: rp.cargo ? '◆ 携货 ' + rp.name : rp.name,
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
      patrol: '驻防兵',
      escort: '护航机甲',
      assault: '突击机甲',
      recon: '侦察机甲',
    };
    for (const ai of input.simSnap.aiUnits ?? []) {
      if (!ai.alive) continue;
      const isNpcTrooper = ai.unitClass === 'npc_trooper' || (!ai.unitClass && ai.archetype === 'patrol');
      const isEnemy = ai.team !== input.playerTeam;
      const spottedUntil = (input.playerTeam === 'blue' ? ai.spottedByBlueUntil : ai.spottedByRedUntil) ?? 0;
      if (isEnemy && !isEnemyDetected(input, ai.position, spottedUntil, ai.markedUntil ?? 0)) {
        continue;
      }
      const aPos = input.getAiVisualPos?.(ai.id) ?? ai.position;
      _v1.set(aPos.x, aPos.y + (isNpcTrooper ? 2.5 : 4.2), aPos.z);
      const dist = Math.round(input.playerPos.distanceTo(_v1));
      if (isNpcTrooper) {
        if (!isEnemy && dist > 140) continue;
        if (isEnemy && dist > 220) continue;
      } else {
        if (!isEnemy && dist > 360) continue;
        if (isEnemy && dist > 520) continue;
      }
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

  return resolveMarkerOverlaps(
    markers,
    input.playerTeam,
    input.viewportWidth ?? 1366,
    input.viewportHeight ?? 768,
  );
}

function estimateTextPx(text: string | undefined, fontSizePx: number, bold = false): number {
  if (!text) return 0;
  let units = 0;
  const wideScale = bold ? 1.12 : 1.06;
  const asciiScale = bold ? 0.72 : 0.66;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0x20) {
      units += 0.36;
    } else if (
      code > 0x2e7f ||
      code === 0x25c6 || // ◆
      code === 0x25b2 || // ▲
      code === 0x25a0 || // ■
      code === 0x25c2 || // ◂
      code === 0x25b8 // ▸
    ) {
      units += wideScale;
    } else if (
      code === 0x00b7 || // ·
      code === 0x2e || // .
      code === 0x3a || // :
      code === 0x2d || // -
      code === 0x28 || // (
      code === 0x29 || // )
      code === 0x5b || // [
      code === 0x5d // ]
    ) {
      units += 0.5;
    } else {
      units += asciiScale;
    }
  }
  return Math.ceil(units * fontSizePx);
}

function joinUniqueMeta(
  parts: Array<string | undefined>,
  distance: number,
  includeDistance: boolean,
): string {
  const seen = new Set<string>();
  const out: string[] = [];
  let hasDistanceToken = false;
  const distPattern = /\b\d+m\b/;

  for (const raw of parts) {
    if (!raw) continue;
    for (const seg of raw.split('·')) {
      const token = seg.trim();
      if (!token || seen.has(token)) continue;
      seen.add(token);
      if (distPattern.test(token)) hasDistanceToken = true;
      out.push(token);
    }
  }

  if (includeDistance && !hasDistanceToken && Number.isFinite(distance)) {
    const distTok = `${Math.round(distance)}m`;
    if (!seen.has(distTok)) out.push(distTok);
  }
  return out.join(' · ');
}

export interface FormattedMarkerDisplay {
  displayText: string;
  displaySubText?: string;
}

/**
 * Single source of truth for projected 3D marker strings shared by layout estimation and DOM rendering.
 * Prevents duplicate distance suffixes (e.g. "210m · 24s · 210m") and single-line vs multi-line drift.
 */
export function formatMarkerDisplay(m: ProjectedMarker, compact: boolean): FormattedMarkerDisplay {
  switch (m.kind) {
    case 'point': {
      const arrow = m.offscreen ? (m.x <= 0.05 ? '◂ ' : m.x >= 0.95 ? '▸ ' : '') : '';
      const status =
        m.lockTimer && m.lockTimer > 0
          ? `锁 ${m.lockTimer}s`
          : m.contested
            ? '争夺'
            : undefined;
      const meta = joinUniqueMeta([m.subLabel, status], m.distance, true);
      return {
        displayText: m.label,
        displaySubText: compact ? undefined : `${arrow}${meta}`,
      };
    }
    case 'shuttle': {
      if (compact) {
        return { displayText: `▲ ${m.owner === 'blue' ? '蓝' : '红'}运 ${Math.round(m.distance)}m` };
      }
      return { displayText: `▲ ${joinUniqueMeta([m.label, m.subLabel], m.distance, true)}` };
    }
    case 'crate': {
      if (compact) {
        return { displayText: `■ 货箱 ${Math.round(m.distance)}m` };
      }
      return { displayText: `■ ${joinUniqueMeta([m.label, m.subLabel], m.distance, true)}` };
    }
    case 'event': {
      if (compact) {
        const shortLabel = m.label.replace(/^预警\s*·\s*/, '');
        return { displayText: `◆ ${joinUniqueMeta([shortLabel], m.distance, true)}` };
      }
      return { displayText: `◆ ${joinUniqueMeta([m.label, m.subLabel], m.distance, true)}` };
    }
    case 'ping': {
      if (compact) {
        return { displayText: `[${m.label}]` };
      }
      const meta = joinUniqueMeta([m.subLabel], m.distance, true);
      return { displayText: meta ? `[${m.label}] ${meta}` : `[${m.label}]` };
    }
    case 'remote_player':
    case 'ai_unit': {
      return {
        displayText: compact ? m.label : joinUniqueMeta([m.label], m.distance, true),
      };
    }
    case 'base': {
      return {
        displayText: compact ? m.label : joinUniqueMeta([m.label, m.subLabel], m.distance, true),
      };
    }
    case 'structure': {
      return {
        displayText: compact ? `${Math.round(m.distance)}m` : joinUniqueMeta([m.label], m.distance, true),
      };
    }
    default: {
      const isAce = m.kind === 'enemy_ace';
      const prefix = m.jammed ? 'EMP干扰 ' : '';
      const body = isAce ? joinUniqueMeta([m.label], m.distance, true) : '';
      return {
        displayText: `${prefix}${body}`.trim(),
      };
    }
  }
}

export interface MarkerRectNorm {
  halfW: number;
  halfH: number;
  widthPx: number;
  heightPx: number;
}

/**
 * Estimates the rendered DOM bounding box of a projected 3D world marker in normalized [0..1]
 * viewport coordinates using the exact single-line string produced by formatMarkerDisplay.
 */
export function estimateMarkerRect(
  m: ProjectedMarker,
  compact: boolean,
  viewportWidth = 1366,
  viewportHeight = 768,
): MarkerRectNorm {
  const vw = Math.max(320, viewportWidth);
  const vh = Math.max(320, viewportHeight);
  const formatted = formatMarkerDisplay(m, compact);

  let widthPx = 64;
  let heightPx = 22;

  switch (m.kind) {
    case 'point': {
      const subW = formatted.displaySubText ? estimateTextPx(formatted.displaySubText, 11, false) + 8 : 0;
      widthPx = Math.max(32, subW);
      heightPx = compact ? 30 : 48;
      break;
    }
    case 'shuttle': {
      widthPx = Math.max(66, estimateTextPx(formatted.displayText, 10, true) + 20);
      heightPx = 22 + (m.hpRatio !== undefined ? 6 : 0);
      break;
    }
    case 'crate': {
      widthPx = Math.max(64, estimateTextPx(formatted.displayText, 10, true) + 20);
      heightPx = 22;
      break;
    }
    case 'event': {
      widthPx = Math.max(76, estimateTextPx(formatted.displayText, 11, true) + 24);
      heightPx = 24 + (m.hpRatio !== undefined ? 6 : 0);
      break;
    }
    case 'ping': {
      widthPx = Math.max(54, estimateTextPx(formatted.displayText, 10, true) + 20);
      heightPx = 22;
      break;
    }
    case 'remote_player':
    case 'ai_unit': {
      widthPx = Math.max(52, estimateTextPx(formatted.displayText, 10, true) + 14);
      heightPx = 18 + (m.hpRatio !== undefined ? 7 : 0);
      break;
    }
    case 'base': {
      widthPx = Math.max(60, estimateTextPx(formatted.displayText, 11, true) + 20);
      heightPx = 24;
      break;
    }
    case 'structure': {
      widthPx = Math.max(44, estimateTextPx(formatted.displayText, 10, false) + 14);
      heightPx = 18 + (m.hpRatio !== undefined ? 8 : 0);
      break;
    }
    default: {
      const textW = formatted.displayText ? estimateTextPx(formatted.displayText, 10, true) + 8 : 0;
      widthPx = Math.max(30, textW);
      heightPx = (formatted.displayText ? 16 : 0) + (m.kind === 'enemy_ace' ? 28 : 12) + (m.hpRatio !== undefined ? 8 : 0);
      break;
    }
  }

  // Add breathing room so adjacent borders/text never touch in real font rendering
  const padX = 8;
  const padY = 6;
  const totalW = widthPx + padX;
  const totalH = heightPx + padY;

  return {
    halfW: (totalW * 0.5) / vw,
    halfH: (totalH * 0.5) / vh,
    widthPx: totalW,
    heightPx: totalH,
  };
}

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
 * Uses the exact single-line rendered strings from formatMarkerDisplay so long labels
 * never duplicate distance, collide, or clip outside the viewport.
 */
export function resolveMarkerOverlaps(
  markers: ProjectedMarker[],
  playerTeam: TeamId,
  viewportWidth = 1366,
  viewportHeight = 768,
): ProjectedMarker[] {
  const vw = Math.max(320, viewportWidth);
  const ordered = [...markers].sort((a, b) => {
    const dp = markerPriority(b, playerTeam) - markerPriority(a, playerTeam);
    if (dp !== 0) return dp;
    return a.distance - b.distance;
  });

  const placed: Array<{ marker: ProjectedMarker; halfW: number; halfH: number }> = [];

  for (const m of ordered) {
    let compact = Boolean(m.compact);
    let rect = estimateMarkerRect(m, compact, viewportWidth, viewportHeight);
    // Auto-compact if full single-line badge would exceed 84% of a narrow viewport
    if (!compact && rect.widthPx > vw * 0.84) {
      compact = true;
      rect = estimateMarkerRect(m, true, viewportWidth, viewportHeight);
    }

    const clampPos = (cx: number, cy: number, r: MarkerRectNorm) => {
      const marginX = 0.015;
      const minX = r.halfW + marginX;
      const maxX = 1 - marginX - r.halfW;
      const clampedX = minX <= maxX ? THREE.MathUtils.clamp(cx, minX, maxX) : 0.5;

      const minY = Math.min(0.45, 0.075 + r.halfH);
      const maxY = Math.max(0.55, 0.915 - r.halfH);
      const clampedY = minY <= maxY ? THREE.MathUtils.clamp(cy, minY, maxY) : 0.5;
      return { x: clampedX, y: clampedY };
    };

    const overlapsAny = (cx: number, cy: number, r: MarkerRectNorm): boolean =>
      placed.some(
        (p) =>
          Math.abs(cx - p.marker.x) < r.halfW + p.halfW &&
          Math.abs(cy - p.marker.y) < r.halfH + p.halfH,
      );

    const minOverlapClearance = (cx: number, cy: number, r: MarkerRectNorm): number => {
      let minScore = Infinity;
      for (const p of placed) {
        const dx = Math.abs(cx - p.marker.x) - (r.halfW + p.halfW);
        const dy = Math.abs(cy - p.marker.y) - (r.halfH + p.halfH);
        const score = Math.max(dx, dy);
        if (score < minScore) minScore = score;
      }
      return minScore;
    };

    const initial = clampPos(m.x, m.y, rect);
    let finalX = initial.x;
    let finalY = initial.y;

    if (overlapsAny(finalX, finalY, rect)) {
      let resolved = false;
      const tryResolveWithRect = (candRect: MarkerRectNorm, allowHorizontalShift: boolean): boolean => {
        const stepY = Math.max(0.032, candRect.halfH * 2 + 0.008);
        const yShifts = [
          -stepY,
          stepY,
          -stepY * 2,
          stepY * 2,
          -stepY * 3,
          stepY * 3,
          -stepY * 4,
          stepY * 4,
          -stepY * 5,
          stepY * 5,
          -stepY * 6,
          stepY * 6,
        ];
        // Limit horizontal nudge so markers stay anchored above their 3D target
        const maxShiftX = Math.min(0.08, candRect.halfW * 1.1 + 0.015);
        const xShifts = allowHorizontalShift ? [0, -maxShiftX, maxShiftX] : [0];

        for (const dx of xShifts) {
          for (const dy of yShifts) {
            const c = clampPos(m.x + dx, m.y + dy, candRect);
            if (!overlapsAny(c.x, c.y, candRect)) {
              finalX = c.x;
              finalY = c.y;
              rect = candRect;
              return true;
            }
          }
        }
        return false;
      };

      // Pass 1: Keep full label, nudge vertically first
      resolved = tryResolveWithRect(rect, false);

      // Pass 2: Collapse to compact string and nudge vertically / gently horizontally
      if (!resolved) {
        const compactRect = estimateMarkerRect(m, true, viewportWidth, viewportHeight);
        const cInit = clampPos(m.x, m.y, compactRect);
        if (!overlapsAny(cInit.x, cInit.y, compactRect)) {
          finalX = cInit.x;
          finalY = cInit.y;
          rect = compactRect;
          compact = true;
          resolved = true;
        } else if (tryResolveWithRect(compactRect, true)) {
          compact = true;
          resolved = true;
        } else {
          // Pass 3: Extreme crowding — maximize separation with compacted label
          compact = true;
          rect = compactRect;
          const stepY = Math.max(0.032, compactRect.halfH * 2 + 0.008);
          const maxShiftX = Math.min(0.09, compactRect.halfW * 1.15 + 0.015);
          const xShifts = [0, -maxShiftX, maxShiftX];
          let bestX = cInit.x;
          let bestY = cInit.y;
          let bestClear = minOverlapClearance(cInit.x, cInit.y, compactRect);
          for (const dx of xShifts) {
            for (let k = -6; k <= 6; k++) {
              const c = clampPos(m.x + dx, m.y + k * stepY, compactRect);
              const clear = minOverlapClearance(c.x, c.y, compactRect);
              if (clear > bestClear) {
                bestClear = clear;
                bestX = c.x;
                bestY = c.y;
              }
            }
          }
          finalX = bestX;
          finalY = bestY;
        }
      }
    }

    const isHostile =
      (m.kind === 'remote_player' || m.kind === 'ai_unit' || m.kind === 'enemy_ace' || m.kind === 'enemy_trooper') &&
      m.owner !== playerTeam;
    const nearCenter = !isHostile && Math.hypot(finalX - 0.5, finalY - 0.5) < 0.088;
    const formatted = formatMarkerDisplay({ ...m, x: finalX, y: finalY, compact }, compact);

    placed.push({
      marker: {
        ...m,
        x: finalX,
        y: finalY,
        compact,
        nearCenter,
        displayText: formatted.displayText,
        displaySubText: formatted.displaySubText,
      },
      halfW: rect.halfW,
      halfH: rect.halfH,
    });
  }

  return placed.map((entry) => entry.marker);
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
      if (isEnemy && !rp.cargo && !isEnemyDetected(input, rp.position, rp.spottedByEnemyUntil, rp.markedUntil)) {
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
      const spottedUntil = (input.playerTeam === 'blue' ? ai.spottedByBlueUntil : ai.spottedByRedUntil) ?? 0;
      if (isEnemy && !isEnemyDetected(input, ai.position, spottedUntil, ai.markedUntil ?? 0)) {
        continue;
      }
      const rel = toLocal(ai.position.x, ai.position.y, ai.position.z);
      const isAiMech = ai.unitClass ? ai.unitClass === 'ai_mech' : ai.archetype !== 'patrol';
      blips.push({
        ...rel,
        kind: isEnemy
          ? isAiMech
            ? 'enemy_ace'
            : 'enemy_trooper'
          : isAiMech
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
