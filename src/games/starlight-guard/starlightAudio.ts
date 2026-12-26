import type { UnitForm, UnitSkillKind, WeaponArchetype } from './starlightTypes';

export class StarlightAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private thrusterOsc: OscillatorNode | null = null;
  private thrusterSub: OscillatorNode | null = null;
  private thrusterShimmerA: OscillatorNode | null = null;
  private thrusterShimmerB: OscillatorNode | null = null;
  private thrusterFilter: BiquadFilterNode | null = null;
  private thrusterShimmerFilter: BiquadFilterNode | null = null;
  private thrusterGain: GainNode | null = null;
  private thrusterShimmerGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private lastShotAudioAt = 0;
  private lastBoostEngageAt = 0;
  private lastHitAudioAt = 0;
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
      this.masterGain.gain.value = this.muted ? 0 : 0.46;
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
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.46, this.ctx.currentTime, 0.04);
    }
  }

  private buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private initThrusterBed(): void {
    if (!this.ctx || !this.masterGain) return;

    // Deep cosmic warp drive core (triangle ion hum + sub resonance)
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 96;

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.value = 42;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 220;
    filter.Q.value = 2.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.015;

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    // Ethereal starlight harmonic shimmer (detuned celestial 5th pad that blooms during flight & boost)
    const shimmerA = this.ctx.createOscillator();
    shimmerA.type = 'sine';
    shimmerA.frequency.value = 293.66;

    const shimmerB = this.ctx.createOscillator();
    shimmerB.type = 'sine';
    shimmerB.frequency.value = 440.5;

    const shimmerFilter = this.ctx.createBiquadFilter();
    shimmerFilter.type = 'bandpass';
    shimmerFilter.frequency.value = 720;
    shimmerFilter.Q.value = 1.8;

    const shimmerGain = this.ctx.createGain();
    shimmerGain.gain.value = 0.004;

    shimmerA.connect(shimmerFilter);
    shimmerB.connect(shimmerFilter);
    shimmerFilter.connect(shimmerGain);
    shimmerGain.connect(this.masterGain);

    osc.start();
    sub.start();
    shimmerA.start();
    shimmerB.start();

    this.thrusterOsc = osc;
    this.thrusterSub = sub;
    this.thrusterShimmerA = shimmerA;
    this.thrusterShimmerB = shimmerB;
    this.thrusterFilter = filter;
    this.thrusterShimmerFilter = shimmerFilter;
    this.thrusterGain = gain;
    this.thrusterShimmerGain = shimmerGain;
  }

  public updatePropulsion(
    speedRatio: number,
    spool: number,
    boosting: boolean,
    form: UnitForm,
    alive: boolean,
  ): void {
    if (
      !this.ctx ||
      !this.thrusterOsc ||
      !this.thrusterSub ||
      !this.thrusterShimmerA ||
      !this.thrusterShimmerB ||
      !this.thrusterFilter ||
      !this.thrusterShimmerFilter ||
      !this.thrusterGain ||
      !this.thrusterShimmerGain
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!alive) {
      this.thrusterGain.gain.setTargetAtTime(0.003, now, 0.12);
      this.thrusterShimmerGain.gain.setTargetAtTime(0.001, now, 0.12);
      return;
    }

    const clampedSpeed = Math.min(1.8, Math.max(0, speedRatio));
    const formPitch = form === 'ship' ? 1.32 : 1.0;

    // Smooth stellar warp drive hum
    const baseFreq = (76 + clampedSpeed * 52 + spool * 32 + (boosting ? 56 : 0)) * formPitch;
    const targetCutoff = 190 + clampedSpeed * 420 + spool * 210 + (boosting ? 760 : 0);
    const targetGain = 0.02 + clampedSpeed * 0.045 + spool * 0.028 + (boosting ? 0.068 : 0);

    this.thrusterOsc.frequency.setTargetAtTime(baseFreq, now, 0.09);
    this.thrusterSub.frequency.setTargetAtTime(baseFreq * 0.48, now, 0.09);
    this.thrusterFilter.frequency.setTargetAtTime(targetCutoff, now, 0.09);
    this.thrusterGain.gain.setTargetAtTime(targetGain, now, 0.09);

    // Ethereal cosmic starlight harmonic choir (swells cleanly during high-speed / Shift warp)
    const shimmerRoot = (260 + clampedSpeed * 125 + spool * 65 + (boosting ? 175 : 0)) * (form === 'ship' ? 1.18 : 1.0);
    const shimmerGain =
      0.004 + clampedSpeed * 0.014 + spool * 0.012 + (boosting ? 0.048 : 0);
    this.thrusterShimmerA.frequency.setTargetAtTime(shimmerRoot, now, 0.11);
    this.thrusterShimmerB.frequency.setTargetAtTime(shimmerRoot * 1.498, now, 0.11);
    this.thrusterShimmerFilter.frequency.setTargetAtTime(shimmerRoot * 1.65, now, 0.11);
    this.thrusterShimmerGain.gain.setTargetAtTime(shimmerGain, now, 0.11);
  }

  public playBoostEngage(form: UnitForm): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBoostEngageAt < 0.55) return;
    this.lastBoostEngageAt = now;

    // 1. Starlight warp harmonic sweep (celestial fifth interval rising into hyperspace)
    const roots = form === 'ship' ? [329.63, 493.88, 659.25] : [261.63, 392.0, 523.25];
    roots.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.72, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.92, now + 0.34);
      osc.frequency.exponentialRampToValueAtTime(f * 1.38, now + 0.62);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.11 : 0.075, now + 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.66);

      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.68);
    });

    // 2. Deep gravity-well ignition sub pulse
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.36);
    const subG = this.ctx.createGain();
    subG.gain.setValueAtTime(0.001, now);
    subG.gain.linearRampToValueAtTime(0.22, now + 0.04);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    sub.connect(subG);
    subG.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.44);

    // 3. Airy cosmic solar-wind whoosh
    if (this.noiseBuf) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.Q.value = 2.8;
      filt.frequency.setValueAtTime(380, now);
      filt.frequency.exponentialRampToValueAtTime(2900, now + 0.24);
      filt.frequency.exponentialRampToValueAtTime(920, now + 0.56);

      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.14, now + 0.09);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

      src.connect(filt);
      filt.connect(ng);
      ng.connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.6);
    }
  }

  public playTransform(toShip: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(toShip ? 220 : 540, now);
    osc.frequency.exponentialRampToValueAtTime(toShip ? 660 : 200, now + 0.28);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.2, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.36);

    const chime = this.ctx.createOscillator();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(toShip ? 880 : 440, now + 0.22);
    chime.frequency.exponentialRampToValueAtTime(toShip ? 1320 : 330, now + 0.35);
    const lg = this.ctx.createGain();
    lg.gain.setValueAtTime(0.001, now + 0.22);
    lg.gain.linearRampToValueAtTime(0.14, now + 0.24);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    chime.connect(lg);
    lg.connect(this.masterGain);
    chime.start(now + 0.22);
    chime.stop(now + 0.4);
  }

  public playWeaponFire(form: UnitForm, style: WeaponArchetype, isBladeWave = false): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Prevent audio clipping at 20+ shots/sec while preserving crisp cosmic texture
    if (now - this.lastShotAudioAt < 0.038) return;
    this.lastShotAudioAt = now;

    const jitter = 0.95 + Math.random() * 0.1;
    const pitchBoost = form === 'ship' ? 1.18 : 1.0;

    // Layer 1: Primary cosmic plasma/laser sweep
    const core = this.ctx.createOscillator();
    const coreGain = this.ctx.createGain();
    // Layer 2: Crystalline starlight overtone shimmer
    const harmonic = this.ctx.createOscillator();
    const harmGain = this.ctx.createGain();

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.6;

    let dur = 0.13;
    if (isBladeWave) {
      // Sweeping celestial plasma blade wave
      dur = 0.22;
      core.type = 'triangle';
      core.frequency.setValueAtTime(1680 * jitter, now);
      core.frequency.exponentialRampToValueAtTime(290, now + 0.2);
      coreGain.gain.setValueAtTime(0.18, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(2840 * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(760, now + 0.19);
      harmGain.gain.setValueAtTime(0.11, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      filter.frequency.value = 1950;
    } else if (style === 'laser_emp') {
      // Glassy deep-space quantum ion beam
      dur = 0.17;
      core.type = 'sine';
      core.frequency.setValueAtTime(2250 * pitchBoost * jitter, now);
      core.frequency.exponentialRampToValueAtTime(420, now + 0.15);
      coreGain.gain.setValueAtTime(0.17, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(1120 * pitchBoost * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(210, now + 0.15);
      harmGain.gain.setValueAtTime(0.1, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      filter.frequency.value = 1850;
    } else if (style === 'gatling_shield') {
      // Magnetic star-rail rapid pulse with metallic celestial ring
      dur = 0.12;
      core.type = 'triangle';
      core.frequency.setValueAtTime(440 * pitchBoost * jitter, now);
      core.frequency.exponentialRampToValueAtTime(86, now + 0.1);
      coreGain.gain.setValueAtTime(0.22, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(1780 * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(640, now + 0.085);
      harmGain.gain.setValueAtTime(0.085, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      filter.frequency.value = 920;
    } else if (style === 'blade_smg') {
      // High-RPM crystalline starlight darts
      dur = 0.095;
      core.type = 'sine';
      core.frequency.setValueAtTime(1580 * pitchBoost * jitter, now);
      core.frequency.exponentialRampToValueAtTime(460, now + 0.08);
      coreGain.gain.setValueAtTime(0.14, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.088);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(2460 * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(980, now + 0.075);
      harmGain.gain.setValueAtTime(0.075, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.082);
      filter.frequency.value = 2100;
    } else if (style === 'prism_array') {
      // Chorused dual-prism starlight resonance
      dur = 0.15;
      core.type = 'sine';
      core.frequency.setValueAtTime(1760 * pitchBoost * jitter, now);
      core.frequency.exponentialRampToValueAtTime(520, now + 0.13);
      coreGain.gain.setValueAtTime(0.16, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(2640 * pitchBoost * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(780, now + 0.13);
      harmGain.gain.setValueAtTime(0.11, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      filter.frequency.value = 2250;
    } else {
      // Autocannon: bright futuristic star-pulse blaster with ethereal harmonic tail
      dur = 0.13;
      core.type = 'triangle';
      core.frequency.setValueAtTime(1240 * pitchBoost * jitter, now);
      core.frequency.exponentialRampToValueAtTime(240, now + 0.11);
      coreGain.gain.setValueAtTime(0.17, now);
      coreGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(2320 * pitchBoost * jitter, now);
      harmonic.frequency.exponentialRampToValueAtTime(740, now + 0.1);
      harmGain.gain.setValueAtTime(0.09, now);
      harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      filter.frequency.value = 1720;
    }

    core.connect(filter);
    filter.connect(coreGain);
    coreGain.connect(this.masterGain);

    harmonic.connect(harmGain);
    harmGain.connect(this.masterGain);

    core.start(now);
    harmonic.start(now);
    core.stop(now + dur);
    harmonic.stop(now + dur);

    // Subtle starry ion-air transient shimmer
    if (this.noiseBuf) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuf;
      const nFilt = this.ctx.createBiquadFilter();
      nFilt.type = 'bandpass';
      nFilt.frequency.value = style === 'gatling_shield' ? 1400 : 3400;
      nFilt.Q.value = 2.2;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(style === 'gatling_shield' ? 0.1 : 0.065, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      nSrc.connect(nFilt);
      nFilt.connect(nGain);
      nGain.connect(this.masterGain);
      nSrc.start(now);
      nSrc.stop(now + 0.07);
    }
  }

  public playPlayerHit(shielded: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastHitAudioAt < 0.08) return;
    this.lastHitAudioAt = now;

    if (shielded) {
      // Crystalline shield deflection chime + soft impact thump
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    } else {
      // Armor hull impact thud + urgent warning chirp
      const thud = this.ctx.createOscillator();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(195, now);
      thud.frequency.exponentialRampToValueAtTime(52, now + 0.16);
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(0.28, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      thud.connect(tg);
      tg.connect(this.masterGain);
      thud.start(now);
      thud.stop(now + 0.19);

      const alert = this.ctx.createOscillator();
      alert.type = 'square';
      alert.frequency.setValueAtTime(640, now);
      alert.frequency.setValueAtTime(480, now + 0.06);
      const ag = this.ctx.createGain();
      ag.gain.setValueAtTime(0.08, now);
      ag.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      alert.connect(ag);
      ag.connect(this.masterGain);
      alert.start(now);
      alert.stop(now + 0.15);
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

  public playPointCaptured(isFriendly: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFriendly ? [440, 554.37, 659.25, 880] : [392, 349.23, 293.66];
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

  public playConvoyCue(kind: 'launch' | 'delivered' | 'salvage' | 'upgrade'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const seq =
      kind === 'delivered'
        ? [523.25, 659.25, 783.99, 1046.5]
        : kind === 'salvage'
          ? [659.25, 880, 1174.66]
          : kind === 'upgrade'
            ? [392, 587.33, 880, 1174.66]
            : [329.63, 440, 587.33];
    seq.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = kind === 'upgrade' ? 'triangle' : 'sine';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playEventAlert(phase: 'telegraph' | 'active'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = phase === 'telegraph' ? [349.23, 523.25, 349.23] : [261.63, 392, 523.25, 783.99];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(f, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.16, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  public playTacticalPing(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.setValueAtTime(1560, now + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public dispose(): void {
    try {
      this.thrusterOsc?.stop();
      this.thrusterSub?.stop();
      this.thrusterShimmerA?.stop();
      this.thrusterShimmerB?.stop();
    } catch {
      // already stopped
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.masterGain = null;
    this.thrusterOsc = null;
    this.thrusterSub = null;
    this.thrusterShimmerA = null;
    this.thrusterShimmerB = null;
    this.thrusterFilter = null;
    this.thrusterShimmerFilter = null;
    this.thrusterGain = null;
    this.thrusterShimmerGain = null;
  }
}
