import type { StarlightSimSnapshot } from '../../../shared/starlightProtocol';

const RING_CAPACITY = 8;
const SERVER_TICK_DT = 1 / 30;
const MIN_INTERP_DELAY = 0.085;
const MAX_INTERP_DELAY = 0.165;
const MAX_EXTRAPOLATION_SEC = 0.18;
const TELEPORT_DIST_SQ = 65 * 65;
const MAX_EXTRAP_SPEED = 95;

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2);
  if (r < 0) r += Math.PI * 2;
  return r - Math.PI;
}

interface PoseSample {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  alive: boolean;
}

interface EntityTrack {
  samples: PoseSample[];
  head: number; // index of oldest sample
  count: number;
  lastTouchedTick: number;
  warpSeq?: number;
  initialized: boolean;
  wasAlive: boolean;
  smoothX: number;
  smoothY: number;
  smoothZ: number;
  smoothYaw: number;
  smoothPitch: number;
}

export interface InterpolatedPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  alive: boolean;
  valid: boolean;
}

function createTrack(): EntityTrack {
  const samples: PoseSample[] = new Array(RING_CAPACITY);
  for (let i = 0; i < RING_CAPACITY; i++) {
    samples[i] = { t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: false };
  }
  return {
    samples,
    head: 0,
    count: 0,
    lastTouchedTick: -1,
    initialized: false,
    wasAlive: false,
    smoothX: 0,
    smoothY: 0,
    smoothZ: 0,
    smoothYaw: 0,
    smoothPitch: 0,
  };
}

/** Reusable pose tracks with an adaptive jitter buffer and bounded extrapolation. */
export class EntityInterpolator {
  private tracks = new Map<string, EntityTrack>();
  private latestTick = -1;
  private nextSweepTick = 30;
  private latestServerTime = 0;
  private renderTime = 0;
  private hasTime = false;
  private interpDelay = MIN_INTERP_DELAY;
  private jitterEma = 0;
  private lastArrivalWallSec = -1;
  private lastServerTimeAtArrival = 0;

  reset(): void {
    this.tracks.clear();
    this.latestTick = -1;
    this.nextSweepTick = 30;
    this.latestServerTime = 0;
    this.renderTime = 0;
    this.hasTime = false;
    this.interpDelay = MIN_INTERP_DELAY;
    this.jitterEma = 0;
    this.lastArrivalWallSec = -1;
    this.lastServerTimeAtArrival = 0;
  }

  getRenderTime(): number {
    return this.renderTime;
  }

  getInterpDelay(): number {
    return this.interpDelay;
  }

  /**
   * Ingest every arriving authoritative snapshot immediately (even if multiple WS packets arrive
   * in the same browser frame), preserving the full server timeline for smooth interpolation.
   */
  ingestSnapshot(snap: StarlightSimSnapshot, arrivalWallSec?: number): void {
    const tick = snap.tick;
    // Only the session owner can reset the timeline. Late bursts must never rewind it.
    if (tick <= this.latestTick) return;

    const serverTime = tick * SERVER_TICK_DT;
    const nowSec = arrivalWallSec ?? performance.now() * 0.001;

    if (this.lastArrivalWallSec >= 0) {
      const wallDelta = Math.max(0, nowSec - this.lastArrivalWallSec);
      const srvDelta = Math.max(0, serverTime - this.lastServerTimeAtArrival);
      // Arrival jitter measures how much packet pacing deviated from server cadence (e.g., bursts/stalls)
      const jitterSample = Math.min(0.18, Math.abs(wallDelta - srvDelta));
      this.jitterEma = this.jitterEma * 0.86 + jitterSample * 0.14;
      const targetDelay = Math.max(
        MIN_INTERP_DELAY,
        Math.min(MAX_INTERP_DELAY, MIN_INTERP_DELAY + this.jitterEma * 1.15),
      );
      this.interpDelay += (targetDelay - this.interpDelay) * 0.15;
    }
    this.lastArrivalWallSec = nowSec;
    this.lastServerTimeAtArrival = serverTime;

    this.latestTick = tick;
    this.latestServerTime = serverTime;
    if (!this.hasTime) {
      this.renderTime = Math.max(0, serverTime - this.interpDelay);
      this.hasTime = true;
    }

    // Ingest AI mechs & fixed NPC troopers
    const aiUnits = snap.aiUnits;
    if (aiUnits) {
      for (let i = 0; i < aiUnits.length; i++) {
        const ai = aiUnits[i];
        this.pushSample(
          `ai:${ai.id}`,
          tick,
          serverTime,
          ai.position.x,
          ai.position.y,
          ai.position.z,
          ai.yaw,
          0,
          ai.alive,
        );
      }
    }

    // Ingest remote players
    const players = snap.players;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (!p.connected) continue;
      this.pushSample(
        `pl:${p.id}`,
        tick,
        serverTime,
        p.position.x,
        p.position.y,
        p.position.z,
        p.yaw,
        p.pitch,
        p.alive,
        p.warpSeq,
      );
    }

    // Ingest active shuttles
    const shuttles = snap.shuttles;
    for (let i = 0; i < shuttles.length; i++) {
      const sh = shuttles[i];
      this.pushSample(
        `sh:${sh.id}`,
        tick,
        serverTime,
        sh.position.x,
        sh.position.y,
        sh.position.z,
        sh.yaw,
        0,
        sh.status !== 'destroyed' && sh.status !== 'delivered',
      );
    }

    // Periodically prune tracks not present for > 45 ticks (1.5s) to prevent unbounded map growth
    if (tick >= this.nextSweepTick) {
      this.nextSweepTick = tick + 30;
      this.tracks.forEach((tr, key) => {
        if (tick - tr.lastTouchedTick > 45) {
          this.tracks.delete(key);
        }
      });
    }
  }

  private pushSample(
    key: string,
    tick: number,
    t: number,
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    alive: boolean,
    warpSeq?: number,
  ): void {
    let tr = this.tracks.get(key);
    if (!tr) {
      tr = createTrack();
      this.tracks.set(key, tr);
    }
    if (tr.count > 0) {
      const prev = tr.samples[(tr.head + tr.count - 1) % RING_CAPACITY];
      // Visibility follows the authoritative life state, so old samples cannot be
      // replayed after respawn, reconnect or a short-range wormhole jump.
      if (alive !== prev.alive || warpSeq !== tr.warpSeq || tick - tr.lastTouchedTick > 15 ||
          (x - prev.x) ** 2 + (y - prev.y) ** 2 + (z - prev.z) ** 2 > TELEPORT_DIST_SQ) {
        tr.head = tr.count = 0;
        tr.initialized = false;
      }
    }
    tr.warpSeq = warpSeq;
    tr.lastTouchedTick = tick;

    let writeIdx: number;
    if (tr.count < RING_CAPACITY) {
      writeIdx = (tr.head + tr.count) % RING_CAPACITY;
      tr.count += 1;
    } else {
      writeIdx = tr.head;
      tr.head = (tr.head + 1) % RING_CAPACITY;
    }
    const slot = tr.samples[writeIdx];
    slot.t = t;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.yaw = yaw;
    slot.pitch = pitch;
    slot.alive = alive;
  }

  /**
   * Advance the smooth render clock once per display frame before sampling entity poses.
   */
  advanceClock(dt: number): void {
    if (!this.hasTime || dt <= 0) return;
    const clampedDt = Math.min(0.25, dt);
    const prevRender = this.renderTime;
    const targetRender = Math.max(0, this.latestServerTime - this.interpDelay);
    const drift = targetRender - (this.renderTime + clampedDt);

    if (Math.abs(drift) > 0.55) {
      this.renderTime = targetRender;
    } else {
      // Gently servo render clock so we never run backwards and never jump
      const servo = drift * Math.min(1, clampedDt * 3.6);
      this.renderTime = Math.max(prevRender, this.renderTime + clampedDt + servo);
      // Never extrapolate beyond MAX_EXTRAPOLATION_SEC ahead of latest server snapshot
      const maxTime = this.latestServerTime + MAX_EXTRAPOLATION_SEC;
      if (this.renderTime > maxTime) this.renderTime = maxTime;
    }
  }

  /**
   * Sample smoothed, jitter-free pose for an entity key (`ai:<id>`, `pl:<id>`, `sh:<id>`).
   */
  sample(key: string, dt: number, out: InterpolatedPose): boolean {
    const tr = this.tracks.get(key);
    if (!tr || tr.count === 0) {
      out.valid = false;
      return false;
    }

    const renderT = this.renderTime;
    const oldest = tr.samples[tr.head];
    const newestIdx = (tr.head + tr.count - 1) % RING_CAPACITY;
    const newest = tr.samples[newestIdx];

    let targetX = newest.x;
    let targetY = newest.y;
    let targetZ = newest.z;
    let targetYaw = newest.yaw;
    let targetPitch = newest.pitch;
    let alive = newest.alive;
    let hardSnap = false;

    if (tr.count === 1 || renderT <= oldest.t) {
      targetX = oldest.x;
      targetY = oldest.y;
      targetZ = oldest.z;
      targetYaw = oldest.yaw;
      targetPitch = oldest.pitch;
      alive = oldest.alive;
    } else if (renderT >= newest.t) {
      // Mild damped dead-reckoning during transient network stalls so units never freeze mid-flight
      const extra = Math.min(MAX_EXTRAPOLATION_SEC, renderT - newest.t);
      const prevIdx = (tr.head + tr.count - 2) % RING_CAPACITY;
      const prev = tr.samples[prevIdx];
      alive = newest.alive;
      if (alive && prev.alive && extra > 0.0005) {
        const span = newest.t - prev.t;
        const dx = newest.x - prev.x;
        const dy = newest.y - prev.y;
        const dz = newest.z - prev.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (span > 0.005 && distSq <= TELEPORT_DIST_SQ) {
          let vx = dx / span;
          let vy = dy / span;
          let vz = dz / span;
          const speed = Math.hypot(vx, vy, vz);
          if (speed > MAX_EXTRAP_SPEED) {
            const s = MAX_EXTRAP_SPEED / speed;
            vx *= s;
            vy *= s;
            vz *= s;
          }
          // Exponentially damped extrapolation: glides smoothly without overshooting on stalls
          const effExtra = (1 - Math.exp(-3.4 * extra)) / 3.4;
          targetX = newest.x + vx * effExtra;
          targetY = newest.y + vy * effExtra;
          targetZ = newest.z + vz * effExtra;
          const yawRate = wrapAngle(newest.yaw - prev.yaw) / span;
          targetYaw = wrapAngle(newest.yaw + Math.max(-4, Math.min(4, yawRate)) * effExtra);
          targetPitch = newest.pitch;
        }
      }
    } else {
      // Standard timeline interpolation between bracketing samples [a, b]
      let a = oldest;
      let b = newest;
      for (let i = 0; i < tr.count - 1; i++) {
        const s0 = tr.samples[(tr.head + i) % RING_CAPACITY];
        const s1 = tr.samples[(tr.head + i + 1) % RING_CAPACITY];
        if (s0.t <= renderT && renderT <= s1.t) {
          a = s0;
          b = s1;
          break;
        }
      }
      alive = b.alive;
      if (!alive) {
        targetX = b.x;
        targetY = b.y;
        targetZ = b.z;
        targetYaw = b.yaw;
        targetPitch = b.pitch;
      } else {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (!a.alive || distSq > TELEPORT_DIST_SQ) {
          // Respawn or warp: snap cleanly to destination
          targetX = b.x;
          targetY = b.y;
          targetZ = b.z;
          targetYaw = b.yaw;
          targetPitch = b.pitch;
          hardSnap = true;
        } else {
          const span = Math.max(0.001, b.t - a.t);
          const alpha = Math.max(0, Math.min(1, (renderT - a.t) / span));
          targetX = a.x + dx * alpha;
          targetY = a.y + dy * alpha;
          targetZ = a.z + dz * alpha;
          targetYaw = wrapAngle(a.yaw + wrapAngle(b.yaw - a.yaw) * alpha);
          targetPitch = a.pitch + (b.pitch - a.pitch) * alpha;
        }
      }
    }

    const clampedDt = Math.max(0.0005, Math.min(0.1, dt));
    const jumpSq =
      (targetX - tr.smoothX) ** 2 + (targetY - tr.smoothY) ** 2 + (targetZ - tr.smoothZ) ** 2;

    if (!tr.initialized || hardSnap || (!tr.wasAlive && alive) || jumpSq > TELEPORT_DIST_SQ) {
      tr.smoothX = targetX;
      tr.smoothY = targetY;
      tr.smoothZ = targetZ;
      tr.smoothYaw = targetYaw;
      tr.smoothPitch = targetPitch;
      tr.initialized = true;
    } else if (alive) {
      // High-responsiveness micro-smoothing removes C1 sample kinks and stall-recovery snaps
      const posBlend = 1 - Math.exp(-26 * clampedDt);
      const angBlend = 1 - Math.exp(-20 * clampedDt);
      tr.smoothX += (targetX - tr.smoothX) * posBlend;
      tr.smoothY += (targetY - tr.smoothY) * posBlend;
      tr.smoothZ += (targetZ - tr.smoothZ) * posBlend;
      tr.smoothYaw = wrapAngle(tr.smoothYaw + wrapAngle(targetYaw - tr.smoothYaw) * angBlend);
      tr.smoothPitch += (targetPitch - tr.smoothPitch) * angBlend;
    }
    tr.wasAlive = alive;

    out.x = tr.smoothX;
    out.y = tr.smoothY;
    out.z = tr.smoothZ;
    out.yaw = tr.smoothYaw;
    out.pitch = tr.smoothPitch;
    out.alive = alive;
    out.valid = true;
    return true;
  }
}
