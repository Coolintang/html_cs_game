/**
 * Procedural Web Audio synthesizer for Saltline Tank Battle:
 * Continuous diesel/turbine engine rumble, turret hydraulic hum,
 * 125mm smoothbore main cannon blast, metallic breech reload,
 * armor ricochet ping, penetration impact, and smoke grenade pop.
 */
export class TankAudioEngine {
  private ctx: AudioContext | null = null;
  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private turretOsc: OscillatorNode | null = null;
  private turretGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private started = false;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      // Pre-build 1.5s white noise buffer for cannon blasts & explosions
      const sampleRate = this.ctx.sampleRate;
      const len = Math.floor(sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlockAndStartLoops(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.started) return;
    this.started = true;

    // Twin-oscillator filtered heavy diesel engine rumble
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 145;

    const engGain = ctx.createGain();
    engGain.gain.value = this.muted ? 0 : 0.045;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 34;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 68;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(engGain);
    engGain.connect(ctx.destination);
    oscA.start();
    oscB.start();

    this.engineOscA = oscA;
    this.engineOscB = oscB;
    this.engineGain = engGain;

    // Electric/hydraulic turret traverse hum
    const tFilter = ctx.createBiquadFilter();
    tFilter.type = 'bandpass';
    tFilter.frequency.value = 280;
    tFilter.Q.value = 3.5;

    const tGain = ctx.createGain();
    tGain.gain.value = 0.0001;

    const tOsc = ctx.createOscillator();
    tOsc.type = 'sawtooth';
    tOsc.frequency.value = 140;
    tOsc.connect(tFilter);
    tFilter.connect(tGain);
    tGain.connect(ctx.destination);
    tOsc.start();

    this.turretOsc = tOsc;
    this.turretGain = tGain;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(muted ? 0 : 0.045, this.ctx.currentTime, 0.06);
    }
    if (this.ctx && this.turretGain && muted) {
      this.turretGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.04);
    }
  }

  public updateContinuous(speedRatio: number, turretTurning: boolean): void {
    if (!this.ctx || !this.started) return;
    const now = this.ctx.currentTime;
    const absSpd = Math.min(1, Math.abs(speedRatio));

    if (this.engineOscA && this.engineOscB && this.engineGain) {
      const baseFreq = 32 + absSpd * 34;
      this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.08);
      this.engineOscB.frequency.setTargetAtTime(baseFreq * 2.02, now, 0.08);
      const targetVol = this.muted ? 0 : 0.036 + absSpd * 0.04;
      this.engineGain.gain.setTargetAtTime(targetVol, now, 0.09);
    }

    if (this.turretOsc && this.turretGain) {
      const targetTurretGain = !this.muted && turretTurning ? 0.022 : 0.0001;
      this.turretGain.gain.setTargetAtTime(targetTurretGain, now, 0.05);
    }
  }

  public playCannonFire(distanceFactor = 1.0): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const vol = Math.min(1, Math.max(0.12, distanceFactor));

    // 1. Sub-bass breech concussion punch
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(128, now);
    thump.frequency.exponentialRampToValueAtTime(26, now + 0.36);
    thumpGain.gain.setValueAtTime(0.55 * vol, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    thump.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.44);

    // 2. Filtered muzzle blast crack & rolling echo
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1850, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.65);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.52 * vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.75);
  }

  public playReloadClank(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Metallic breech lock double clack
    const playMetalHit = (delay: number, freq: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.45, now + delay + 0.09);
      g.gain.setValueAtTime(gainPeak, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.11);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.12);
    };
    playMetalHit(0, 620, 0.16);
    playMetalHit(0.11, 880, 0.2);
  }

  public playRicochet(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1680, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.34);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playExplosion(isKill = false): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const dur = isKill ? 1.15 : 0.55;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isKill ? 950 : 1200, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(isKill ? 0.52 : 0.34, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + dur + 0.03);

    if (isKill) {
      const boom = ctx.createOscillator();
      const bg = ctx.createGain();
      boom.type = 'sine';
      boom.frequency.setValueAtTime(95, now);
      boom.frequency.exponentialRampToValueAtTime(22, now + 0.65);
      bg.gain.setValueAtTime(0.45, now);
      bg.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      boom.connect(bg);
      bg.connect(ctx.destination);
      boom.start(now);
      boom.stop(now + 0.72);
    }
  }

  public playSmokePop(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 640;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.5);
  }

  public dispose(): void {
    this.disposed = true;
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.turretOsc?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
