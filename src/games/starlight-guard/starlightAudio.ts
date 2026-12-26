import type { UnitForm, UnitSkillKind, WeaponArchetype } from './starlightTypes';

export class StarlightAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private thrusterOsc: OscillatorNode | null = null;
  private thrusterSub: OscillatorNode | null = null;
  private thrusterFilter: BiquadFilterNode | null = null;
  private thrusterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastShotAudioAt = 0;
  public muted = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.44;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuf = this.buildNoiseBuffer(this.ctx);
      this.initThrusterBed();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.44, this.ctx.currentTime, 0.04);
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initThrusterBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 54;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 34;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 140;
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.02;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start();
    sub.start();

    this.thrusterOsc = osc;
    this.thrusterSub = sub;
    this.thrusterFilter = filter;
    this.thrusterGain = gain;
  }

  public updatePropulsion(
    speedRatio: number,
    spool: number,
    boosting: boolean,
    form: UnitForm,
    alive: boolean,
  ): void {
    if (!this.ctx || !this.thrusterOsc || !this.thrusterSub || !this.thrusterFilter || !this.thrusterGain) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!alive) {
      this.thrusterGain.gain.setTargetAtTime(0.005, now, 0.12);
      return;
    }
    const formPitch = form === 'ship' ? 1.28 : 0.96;
    const targetFreq = (50 + speedRatio * 55 + spool * 26 + (boosting ? 42 : 0)) * formPitch;
    const targetCutoff = 130 + speedRatio * 340 + spool * 160 + (boosting ? 520 : 0);
    const targetGain = 0.025 + speedRatio * 0.055 + spool * 0.035 + (boosting ? 0.075 : 0);

    this.thrusterOsc.frequency.setTargetAtTime(targetFreq, now, 0.08);
    this.thrusterSub.frequency.setTargetAtTime(targetFreq * 0.52, now, 0.08);
    this.thrusterFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);
    this.thrusterGain.gain.setTargetAtTime(targetGain, now, 0.08);
  }

  public playTransform(toShip: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(toShip ? 190 : 460, now);
    osc.frequency.exponentialRampToValueAtTime(toShip ? 520 : 170, now + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);

    const lock = this.ctx.createOscillator();
    lock.type = 'square';
    lock.frequency.setValueAtTime(toShip ? 680 : 320, now + 0.24);
    lock.frequency.exponentialRampToValueAtTime(toShip ? 980 : 220, now + 0.33);
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.001, now + 0.24);
    lg.gain.linearRampToValueAtTime(0.14, now + 0.25);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    lock.connect(lg);
    lg.connect(this.masterGain);
    lock.start(now + 0.24);
    lock.stop(now + 0.36);
  }

  public playWeaponFire(form: UnitForm, style: WeaponArchetype, isBladeWave = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Prevent audio clipping at 20+ shots/sec while keeping rapid staccato punch
    if (now - this.lastShotAudioAt < 0.036) return;
    this.lastShotAudioAt = now;

    const jitter = 0.94 + Math.random() * 0.12;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (isBladeWave) {
      // Slicing plasma blade wave whoosh
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1180 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.13);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    } else if (style === 'laser_emp') {
      // Sharp phased laser zap
      osc.type = 'sawtooth';
      const base = (form === 'mecha' ? 1480 : 1720) * jitter;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.11);
      g.gain.setValueAtTime(0.19, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    } else if (style === 'gatling_shield') {
      // Punchy heavy rotary autocannon thump + snap
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((form === 'mecha' ? 320 : 390) * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.085);
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    } else if (style === 'blade_smg') {
      // Ultra-crisp rapid sub-cannon dart
      osc.type = 'triangle';
      osc.frequency.setValueAtTime((form === 'ship' ? 1020 : 840) * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.055);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    } else if (style === 'prism_array') {
      // Twin prism laser hum-crack
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((form === 'mecha' ? 1150 : 1380) * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.095);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
    } else {
      // Rapid pulse autocannon
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime((form === 'mecha' ? 620 : 810) * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.075);
      g.gain.setValueAtTime(0.19, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = style === 'gatling_shield' ? 540 : 1450;
    filter.Q.value = 1.1;

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);

    // Add brief transient noise punch on kinetic/gatling/autocannon shots for tactile recoil feel
    if (this.noiseBuf && (style === 'gatling_shield' || style === 'autocannon' || style === 'blade_smg')) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuf;
      const nFilt = this.ctx.createBiquadFilter();
      nFilt.type = 'highpass';
      nFilt.frequency.value = style === 'gatling_shield' ? 650 : 1200;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(style === 'gatling_shield' ? 0.16 : 0.09, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      nSrc.connect(nFilt);
      nFilt.connect(nGain);
      nGain.connect(this.masterGain);
      nSrc.start(now);
      nSrc.stop(now + 0.05);
    }
  }

  public playSkillCast(kind: UnitSkillKind): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (kind === 'heal') {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        const t = now + idx * 0.055;
        osc.frequency.setValueAtTime(f, t);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.18, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    } else if (kind === 'berserk') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.42);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.58);
    } else if (kind === 'jam') {
      // Descending EMP wave distortion
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1250, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.52);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.58);
    } else if (kind === 'fortress') {
      // Deep resonant barrier lock
      [180, 270, 360].forEach((f) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.45, now + 0.35);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.52);
      });
    } else {
      // Orbital hyper-beam discharge
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(90, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.25);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.9);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.98);
    }
  }

  public playHitMarker(isKill: boolean, isAce: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = isKill ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isKill ? (isAce ? 1360 : 1120) : 920, now);
    if (isKill) {
      osc.frequency.setValueAtTime(isAce ? 1820 : 1440, now + 0.05);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isKill ? 0.25 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.19 : 0.05));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playExplosion(distanceScale = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const vol = Math.max(0.04, Math.min(1, distanceScale));
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(580, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.52);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.34 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.58);
  }

  public playPointCaptured(isBlue: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isBlue ? [440, 554.37, 659.25, 880] : [392, 349.23, 293.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playPurchase(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const t = now + idx * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public dispose(): void {
    try {
      this.thrusterOsc?.stop();
      this.thrusterSub?.stop();
    } catch {
      // already stopped
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.masterGain = null;
    this.thrusterOsc = null;
    this.thrusterSub = null;
    this.thrusterFilter = null;
    this.thrusterGain = null;
  }
}
