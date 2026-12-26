import type { UnitForm } from './starlightTypes';

export class StarlightAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private thrusterOsc: OscillatorNode | null = null;
  private thrusterSub: OscillatorNode | null = null;
  private thrusterFilter: BiquadFilterNode | null = null;
  private thrusterGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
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
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.04);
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

    // Servo hydraulic sweep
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

    // Mechanical lock click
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

  public playWeaponFire(
    form: UnitForm,
    style: 'plasma' | 'pulse' | 'rail' | 'heavy' | 'omega',
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (style === 'rail') {
      osc.type = 'sawtooth';
      const base = form === 'mecha' ? 920 : 1120;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.22);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    } else if (style === 'heavy') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(form === 'mecha' ? 280 : 360, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.24);
      g.gain.setValueAtTime(0.28, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    } else if (style === 'pulse') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(form === 'ship' ? 980 : 720, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.09);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    } else if (style === 'omega') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(form === 'mecha' ? 760 : 940, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.16);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(form === 'mecha' ? 540 : 780, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.14);
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    }

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = style === 'heavy' ? 420 : 1200;
    filter.Q.value = 1.2;

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public playHitMarker(isKill: boolean, isAce: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isKill ? (isAce ? 1320 : 1080) : 840, now);
    if (isKill) {
      osc.frequency.setValueAtTime(isAce ? 1760 : 1380, now + 0.055);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(isKill ? 0.22 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isKill ? 0.18 : 0.065));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playExplosion(distanceScale = 1): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuf || this.muted) return;
    const vol = Math.max(0.04, Math.min(1, distanceScale));
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + 0.48);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.52);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.54);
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
