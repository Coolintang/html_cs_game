import type { WeaponKind } from './types';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public playShot(kind: WeaponKind, volume = 0.48) {
    if (this.muted || !this.ctx || volume <= 0.015) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    if (kind === 'knife') {
      const dur = 0.09;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const env = Math.sin((i / data.length) * Math.PI);
        data[i] = (Math.random() * 2 - 1) * env * 0.6;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, t);
      filter.frequency.exponentialRampToValueAtTime(600, t + dur);
      filter.Q.value = 2.0;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume * 0.6, t);
      gain.gain.exponentialRampToValueAtTime(0.005, t + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      return;
    }

    // Gunfire supersonic crack + body noise
    const dur = kind === 'pistol' ? 0.21 : 0.16;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const decay = Math.exp(-i / (data.length * (kind === 'pistol' ? 0.28 : 0.22)));
      data[i] = (Math.random() * 2 - 1) * decay;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(kind === 'pistol' ? 2400 : 3400, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + dur);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(120, t);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(volume, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.008, t + dur);

    noise.connect(lp);
    lp.connect(hp);
    hp.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(t);

    // Low-end breech punch
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kind === 'pistol' ? 230 : 168, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);
    oscGain.gain.setValueAtTime(volume * 1.1, t);
    oscGain.gain.exponentialRampToValueAtTime(0.008, t + 0.11);
    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.12);
  }

  public playHit(isHeadshot: boolean) {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isHeadshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHeadshot ? 1650 : 780, t);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 980 : 420, t + 0.085);

    g.gain.setValueAtTime(isHeadshot ? 0.36 : 0.24, t);
    g.gain.exponentialRampToValueAtTime(0.006, t + 0.09);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);

    if (isHeadshot) {
      // Crisp helmet dink overtone
      const dink = ctx.createOscillator();
      const dg = ctx.createGain();
      dink.type = 'sine';
      dink.frequency.setValueAtTime(2950, t);
      dg.gain.setValueAtTime(0.22, t);
      dg.gain.exponentialRampToValueAtTime(0.005, t + 0.065);
      dink.connect(dg);
      dg.connect(ctx.destination);
      dink.start(t);
      dink.stop(t + 0.07);
    }
  }

  public playReload() {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const clacks = [
      { offset: 0.0, freq: 340, dur: 0.06 },
      { offset: 0.32, freq: 520, dur: 0.05 },
      { offset: 0.92, freq: 680, dur: 0.07 },
    ];
    for (const c of clacks) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(c.freq, t + c.offset);
      osc.frequency.exponentialRampToValueAtTime(c.freq * 0.55, t + c.offset + c.dur);
      g.gain.setValueAtTime(0.08, t + c.offset);
      g.gain.exponentialRampToValueAtTime(0.005, t + c.offset + c.dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + c.offset);
      osc.stop(t + c.offset + c.dur + 0.01);
    }
  }

  public playFootstep() {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = 0.055;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520 + Math.random() * 140;
    filter.Q.value = 1.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }
}

export const audioEngine = new TacticalAudioEngine();
