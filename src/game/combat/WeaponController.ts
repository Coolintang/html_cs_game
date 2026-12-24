import {
  MAX_WEAPON_STEPS_PER_FRAME,
  WEAPON_STEP_MS,
} from '../../shared/combat';
import { WEAPONS, type WeaponKey } from '../types';

export interface WeaponStepCallbacks {
  getActiveWeapon: () => WeaponKey | null;
  canFireNow: () => boolean;
  getAmmo: (key: WeaponKey) => number;
  getReserve: (key: WeaponKey) => number;
  onStartAutoReload: (key: WeaponKey) => void;
  onExecuteShot: (key: WeaponKey, shotIdx: number, logicTimeMs: number) => void;
  onCompleteReload: (key: WeaponKey) => void;
}

/**
 * Independent 120 Hz fixed-step weapon firing & reload clock.
 * - Preserves firing interval remainder across frames so 30/60/144 FPS fire identical mag durations.
 * - Never banks idle time into burst catch-up shots after pauses or window blur.
 * - Drives reload via logic time instead of setTimeout so weapon switches/deaths cancel cleanly.
 * - Tracks per-weapon cooldowns so quick-switching cannot bypass fireRateMs.
 */
export class WeaponController {
  private logicTimeMs = 0;
  private accumulatorMs = 0;
  private triggerHeld = false;
  private pendingPressEdge = false;
  private shotSequenceActive = false;

  /** Next allowed fire timestamp per weapon (persists across quick-switches) */
  private nextFireAtMs: Partial<Record<WeaponKey, number>> = {};
  /** Scheduled next fire timestamp during continuous auto fire (remainder-preserving) */
  private autoChainAtMs = 0;
  private lastShotTimeMs = -10000;
  private sprayIndex = 0;

  // Logic-driven reload state
  private reloading = false;
  private reloadWeapon: WeaponKey | null = null;
  private reloadElapsedMs = 0;
  private reloadDurationMs = 1;

  public getLogicTimeMs(): number {
    return this.logicTimeMs;
  }

  public getSprayIndex(): number {
    return this.sprayIndex;
  }

  public getLastShotTimeMs(): number {
    return this.lastShotTimeMs;
  }

  public isReloading(): boolean {
    return this.reloading;
  }

  public getReloadProgress(): number {
    if (!this.reloading || this.reloadDurationMs <= 0) return 0;
    return Math.min(1, Math.max(0, this.reloadElapsedMs / this.reloadDurationMs));
  }

  public isTriggerHeld(): boolean {
    return this.triggerHeld;
  }

  public pressTrigger() {
    this.triggerHeld = true;
    this.pendingPressEdge = true;
  }

  public releaseTrigger() {
    this.triggerHeld = false;
    this.pendingPressEdge = false;
    this.shotSequenceActive = false;
  }

  /** Clear held trigger & pending shots on blur, death, buy menu open, or disconnect */
  public clearInputs(cancelReload = false) {
    this.triggerHeld = false;
    this.pendingPressEdge = false;
    this.shotSequenceActive = false;
    this.accumulatorMs = 0;
    if (cancelReload) {
      this.cancelReload();
    }
  }

  public startReload(key: WeaponKey, durationMs: number) {
    if (durationMs <= 0) return;
    this.reloading = true;
    this.reloadWeapon = key;
    this.reloadElapsedMs = 0;
    this.reloadDurationMs = Math.max(1, durationMs);
    this.sprayIndex = 0;
    this.shotSequenceActive = false;
  }

  public cancelReload() {
    this.reloading = false;
    this.reloadWeapon = null;
    this.reloadElapsedMs = 0;
    this.reloadDurationMs = 1;
  }

  public onWeaponSwitch() {
    this.cancelReload();
    this.sprayIndex = 0;
    this.shotSequenceActive = false;
    this.pendingPressEdge = false;
  }

  public resetAll() {
    this.cancelReload();
    this.triggerHeld = false;
    this.pendingPressEdge = false;
    this.shotSequenceActive = false;
    this.sprayIndex = 0;
    this.autoChainAtMs = 0;
    this.lastShotTimeMs = -10000;
    this.nextFireAtMs = {};
    this.accumulatorMs = 0;
  }

  /**
   * Immediately process a fresh click edge at current logic time so single-tap / flick shots
   * fire with zero frame delay while preserving the exact firing clock for subsequent auto rounds.
   */
  public flushImmediateClick(cb: WeaponStepCallbacks) {
    if (!this.pendingPressEdge) return;
    this.tryFireAt(this.logicTimeMs, cb);
  }

  /**
   * Advance weapon clock by frame delta (ms), stepping at 120 Hz up to MAX_WEAPON_STEPS_PER_FRAME.
   * Long stalls (> 8 steps = 66.7ms) are clamped so lag spikes never fire phantom burst catch-ups.
   */
  public update(frameDeltaMs: number, cb: WeaponStepCallbacks) {
    const clampedMs = Math.min(frameDeltaMs, MAX_WEAPON_STEPS_PER_FRAME * WEAPON_STEP_MS);
    this.accumulatorMs += Math.max(0, clampedMs);

    let steps = 0;
    while (this.accumulatorMs >= WEAPON_STEP_MS && steps < MAX_WEAPON_STEPS_PER_FRAME) {
      this.accumulatorMs -= WEAPON_STEP_MS;
      this.logicTimeMs += WEAPON_STEP_MS;
      steps++;
      this.stepLogic(WEAPON_STEP_MS, cb);
    }

    // Drop excess backlog if browser tab hung so we never burst-fire on resume
    if (this.accumulatorMs > WEAPON_STEP_MS * MAX_WEAPON_STEPS_PER_FRAME) {
      this.accumulatorMs = 0;
    }
  }

  private stepLogic(stepMs: number, cb: WeaponStepCallbacks) {
    // 1. Advance active reload transaction
    if (this.reloading && this.reloadWeapon) {
      this.reloadElapsedMs += stepMs;
      if (this.reloadElapsedMs >= this.reloadDurationMs) {
        const finishedKey = this.reloadWeapon;
        this.cancelReload();
        cb.onCompleteReload(finishedKey);
      }
    }

    // 2. Smoothly decay spray index after weapon-specific recovery delay
    const activeKey = cb.getActiveWeapon();
    const spec = activeKey ? WEAPONS[activeKey] : null;
    const recoveryDelayMs =
      activeKey === 'ak47' ? 150 : activeKey === 'm4a1s' ? 115 : 140;
    if (this.sprayIndex > 0 && this.logicTimeMs - this.lastShotTimeMs > recoveryDelayMs) {
      const resetRate = spec ? spec.recoilResetRate : 11;
      this.sprayIndex = Math.max(0, this.sprayIndex - (stepMs / 1000) * resetRate * 2.4);
    }

    // 3. Process firing
    if (this.pendingPressEdge || this.triggerHeld) {
      this.tryFireAt(this.logicTimeMs, cb);
    }
  }

  private tryFireAt(nowMs: number, cb: WeaponStepCallbacks) {
    if (!cb.canFireNow() || this.reloading) {
      this.pendingPressEdge = false;
      this.shotSequenceActive = false;
      return;
    }

    const key = cb.getActiveWeapon();
    if (!key) {
      this.pendingPressEdge = false;
      this.shotSequenceActive = false;
      return;
    }

    const spec = WEAPONS[key];
    // Semi-auto weapons consume press edge ONLY
    if (!spec.auto && !this.pendingPressEdge) {
      return;
    }

    const perWeaponReadyAt = this.nextFireAtMs[key] ?? 0;

    if (this.shotSequenceActive && spec.auto) {
      // Remainder-preserving continuous auto clock: next round fires at exact scheduled timestamp
      if (nowMs < this.autoChainAtMs || nowMs < perWeaponReadyAt) return;
    } else {
      // Fresh press or first shot after pause: never bank idle time into multiple shots
      if (nowMs < perWeaponReadyAt) {
        if (!spec.auto) this.pendingPressEdge = false;
        return;
      }
    }

    // Consume click edge
    this.pendingPressEdge = false;

    // Ammo check
    if (spec.kind !== 'knife') {
      if (cb.getAmmo(key) <= 0) {
        this.shotSequenceActive = false;
        if (cb.getReserve(key) > 0) {
          cb.onStartAutoReload(key);
        }
        return;
      }
    }

    // Advance spray sequence
    if (nowMs - this.lastShotTimeMs > 420) {
      this.sprayIndex = 0;
    }
    const shotIdx = Math.floor(this.sprayIndex);
    this.sprayIndex += 1;

    // Schedule next shot cleanly preserving sub-step remainder
    const scheduledTime =
      this.shotSequenceActive && spec.auto ? this.autoChainAtMs : nowMs;
    this.autoChainAtMs = scheduledTime + spec.fireRateMs;
    this.nextFireAtMs[key] = scheduledTime + spec.fireRateMs;
    this.lastShotTimeMs = scheduledTime;
    this.shotSequenceActive = spec.auto && this.triggerHeld;

    cb.onExecuteShot(key, shotIdx, scheduledTime);
  }
}
