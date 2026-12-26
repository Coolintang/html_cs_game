import type { SurfaceMaterial } from '../shared/combat';
import type { WeaponKey } from './types';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private activeVoices = 0;
  private readonly maxVoices = 20;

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
    if (!this.noiseBuffer && this.ctx) {
      // Pre-generate 1.5s reusable white noise buffer to eliminate per-shot buffer allocations
      const len = Math.floor(this.ctx.sampleRate * 1.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
  }

  private acquireVoice(durationSec: number, priority = false): boolean {
    if (!priority && this.activeVoices >= this.maxVoices) return false;
    this.activeVoices++;
    window.setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.max(40, Math.round(durationSec * 1000) + 20));
    return true;
  }

  public playShot(weaponKey: WeaponKey, volume = 0.48, pan = 0) {
    if (this.muted || !this.ctx || volume <= 0.015) return;
    const isLocal = volume >= 0.4;
    if (!this.acquireVoice(0.32, isLocal)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Optional lightweight stereo panning for remote spatial positioning
    let dest: AudioNode = ctx.destination;
    if (Math.abs(pan) > 0.04 && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-0.92, Math.min(0.92, pan)), t);
      panner.connect(ctx.destination);
      dest = panner;
    }

    if (weaponKey === 'knife') {
      const dur = 0.085;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      if (!src.buffer) return;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, t);
      filter.frequency.exponentialRampToValueAtTime(620, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(volume * 0.55, t);
      g.gain.exponentialRampToValueAtTime(0.005, t + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(dest);
      src.start(t, Math.random() * 0.8, dur);
      return;
    }

    const isSilenced = weaponKey === 'usps' || weaponKey === 'm4a1s';
    const isAwp = weaponKey === 'awp';
    const isLightSniper = weaponKey === 'ssg08';
    const isAutoSniper = weaponKey === 'scar20';
    const isSniper = isAwp || isLightSniper || isAutoSniper;
    const isPumpShotgun = weaponKey === 'nova';
    const isAutoShotgun = weaponKey === 'xm1014';
    const isShotgun = isPumpShotgun || isAutoShotgun;
    const isHeavyPistol = weaponKey === 'deagle' || weaponKey === 'revolver';
    const isSmg = weaponKey === 'mp9' || weaponKey === 'p90' || weaponKey === 'mac10';
    const isLmg = weaponKey === 'negev';
    const isLightPistol = weaponKey === 'glock' || weaponKey === 'fiveseven';

    const dur = isAwp
      ? 0.42
      : isLightSniper
        ? 0.34
        : isAutoSniper
          ? 0.27
          : isShotgun
            ? isAutoShotgun
              ? 0.25
              : 0.31
            : isHeavyPistol
              ? weaponKey === 'revolver'
                ? 0.28
                : 0.23
              : isSilenced
                ? 0.095
                : isLightPistol || isSmg
                  ? 0.1
                  : isLmg
                    ? 0.14
                    : 0.16;

    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(
        isSilenced
          ? 1600
          : isAwp
            ? 4200
            : isSniper
              ? 3900
              : isShotgun
                ? 2900
                : isSmg
                  ? weaponKey === 'mac10'
                    ? 4300
                    : 3900
                  : weaponKey === 'aug'
                    ? 3450
                    : 3200,
        t
      );
      lp.frequency.exponentialRampToValueAtTime(isSilenced ? 360 : 180, t + dur);

      const g = ctx.createGain();
      g.gain.setValueAtTime(
        isSilenced
          ? volume * 0.55
          : isAwp
            ? Math.min(0.85, volume * 1.45)
            : isSniper || isShotgun
              ? Math.min(0.82, volume * 1.28)
              : isHeavyPistol
                ? Math.min(0.8, volume * 1.18)
                : volume,
        t
      );
      g.gain.exponentialRampToValueAtTime(0.006, t + dur);

      noise.connect(lp);
      lp.connect(g);
      g.connect(dest);
      noise.start(t, Math.random() * 0.7, dur);
    }

    // Breech punch / Sniper thunderous boom / Shotgun thump
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = isSniper || isShotgun || weaponKey === 'revolver' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(
      isAwp
        ? 125
        : isLightSniper
          ? 155
          : isAutoSniper
            ? 148
            : isShotgun
              ? 145
              : isHeavyPistol
                ? weaponKey === 'revolver'
                  ? 188
                  : 215
                : isLmg
                  ? 155
                  : isSilenced
                    ? 260
                    : weaponKey === 'mac10'
                      ? 235
                      : 175,
      t
    );
    osc.frequency.exponentialRampToValueAtTime(
      isAwp ? 28 : isShotgun || isSniper ? 34 : 42,
      t + (isAwp ? 0.28 : isShotgun || isLightSniper ? 0.19 : 0.11)
    );
    og.gain.setValueAtTime(
      isSilenced ? volume * 0.35 : isAwp || isShotgun ? volume * 1.25 : isSniper || isHeavyPistol ? volume * 1.1 : volume,
      t
    );
    og.gain.exponentialRampToValueAtTime(0.006, t + (isAwp ? 0.29 : isShotgun || isLightSniper ? 0.2 : 0.12));
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + (isAwp ? 0.3 : isShotgun || isLightSniper ? 0.21 : 0.13));

    // Bolt-action (AWP / SSG-08) or Nova shotgun pump-action rack clack
    if ((isAwp || isLightSniper || isPumpShotgun) && volume > 0.35) {
      const boltTimes = isAwp ? [0.46, 0.72] : isLightSniper ? [0.32, 0.52] : [0.28, 0.42];
      for (const off of boltTimes) {
        const b = ctx.createOscillator();
        const bg = ctx.createGain();
        b.type = 'square';
        b.frequency.setValueAtTime(off === boltTimes[0] ? 580 : 440, t + off);
        bg.gain.setValueAtTime(0.065, t + off);
        bg.gain.exponentialRampToValueAtTime(0.004, t + off + 0.055);
        b.connect(bg);
        bg.connect(ctx.destination);
        b.start(t + off);
        b.stop(t + off + 0.06);
      }
    }
  }

  public playScopeZoom(zoomLevel: number) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(zoomLevel === 0 ? 420 : zoomLevel === 1 ? 660 : 880, t);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + 0.055);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  public playSurfaceImpact(surface: SurfaceMaterial, volume = 0.16) {
    if (this.muted || !this.ctx || volume <= 0.02) return;
    if (!this.acquireVoice(0.14, false)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    if (surface === 'metal') {
      // Bright brass/steel ricochet ping + short metallic harmonic
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const base = 1850 + Math.random() * 520;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.68, t + 0.11);
      g.gain.setValueAtTime(volume * 0.85, t);
      g.gain.exponentialRampToValueAtTime(0.004, t + 0.12);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.125);
      return;
    }

    if (surface === 'wood') {
      // Warm hollow wooden crate thwack
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(290 + Math.random() * 70, t);
      osc.frequency.exponentialRampToValueAtTime(115, t + 0.065);
      g.gain.setValueAtTime(volume * 0.95, t);
      g.gain.exponentialRampToValueAtTime(0.005, t + 0.075);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    }

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = surface === 'grass' ? 'lowpass' : 'bandpass';
      filt.frequency.setValueAtTime(
        surface === 'stone' ? 1650 + Math.random() * 420 : surface === 'wood' ? 780 : 420,
        t
      );
      filt.Q.value = surface === 'stone' ? 1.4 : 0.9;
      const dur = surface === 'stone' ? 0.065 : surface === 'wood' ? 0.055 : 0.07;
      const g = ctx.createGain();
      g.gain.setValueAtTime(volume * (surface === 'grass' ? 0.65 : 0.85), t);
      g.gain.exponentialRampToValueAtTime(0.004, t + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      src.start(t, Math.random() * 0.9, dur);
    }
  }

  public playGlassShatter(volume = 0.36) {
    if (this.muted || !this.ctx || volume <= 0.02) return;
    if (!this.acquireVoice(0.32, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // 1. Crisp high-passed crystalline burst
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(2600, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(volume * 0.85, t);
      g.gain.exponentialRampToValueAtTime(0.004, t + 0.19);
      src.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      src.start(t, Math.random() * 0.6, 0.2);
    }

    // 2. Cascading high-frequency glass shard tinkles
    const shardFreqs = [3450, 4280, 2920, 5120, 3860];
    for (let i = 0; i < shardFreqs.length; i++) {
      const delay = i * 0.024 + Math.random() * 0.015;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const f = shardFreqs[i] + (Math.random() - 0.5) * 320;
      osc.frequency.setValueAtTime(f, t + delay);
      osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + delay + 0.09);
      g.gain.setValueAtTime(volume * (0.28 - i * 0.03), t + delay);
      g.gain.exponentialRampToValueAtTime(0.003, t + delay + 0.095);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.1);
    }
  }

  public playHit(isHeadshot: boolean, armorAbsorbed = 0, isKill = false) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = isHeadshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHeadshot ? 1680 : 780, t);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 980 : 420, t + 0.085);
    g.gain.setValueAtTime(isHeadshot ? 0.36 : 0.24, t);
    g.gain.exponentialRampToValueAtTime(0.006, t + 0.09);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.095);

    if (armorAbsorbed > 0) {
      // Crisp metallic armor impact clink so player hears vest/helmet absorption
      const arm = this.ctx.createOscillator();
      const ag = this.ctx.createGain();
      arm.type = 'square';
      arm.frequency.setValueAtTime(1320, t);
      arm.frequency.exponentialRampToValueAtTime(640, t + 0.055);
      ag.gain.setValueAtTime(0.11, t);
      ag.gain.exponentialRampToValueAtTime(0.004, t + 0.06);
      arm.connect(ag);
      ag.connect(this.ctx.destination);
      arm.start(t);
      arm.stop(t + 0.065);
    }

    if (isHeadshot || isKill) {
      const dink = this.ctx.createOscillator();
      const dg = this.ctx.createGain();
      dink.type = 'sine';
      dink.frequency.setValueAtTime(isHeadshot ? 2950 : 2150, t);
      dg.gain.setValueAtTime(isHeadshot ? 0.22 : 0.16, t);
      dg.gain.exponentialRampToValueAtTime(0.005, t + (isKill ? 0.1 : 0.065));
      dink.connect(dg);
      dg.connect(this.ctx.destination);
      dink.start(t);
      dink.stop(t + (isKill ? 0.11 : 0.07));
    }
  }

  public playReload() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const clacks = [
      { offset: 0.0, freq: 340, dur: 0.06 },
      { offset: 0.32, freq: 520, dur: 0.05 },
      { offset: 0.92, freq: 680, dur: 0.07 },
    ];
    for (const c of clacks) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(c.freq, t + c.offset);
      osc.frequency.exponentialRampToValueAtTime(c.freq * 0.55, t + c.offset + c.dur);
      g.gain.setValueAtTime(0.08, t + c.offset);
      g.gain.exponentialRampToValueAtTime(0.005, t + c.offset + c.dur);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + c.offset);
      osc.stop(t + c.offset + c.dur + 0.01);
    }
  }

  public playPinPull() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1200, t);
    osc.frequency.exponentialRampToValueAtTime(2100, t + 0.05);
    g.gain.setValueAtTime(0.12, t);
    g.gain.exponentialRampToValueAtTime(0.005, t + 0.06);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  public playGrenadeBounce(volume = 0.2) {
    if (this.muted || !this.ctx || volume <= 0.02) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480 + Math.random() * 140, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.045);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + 0.05);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.055);
  }

  public playSmokeHiss(volume = 0.32) {
    if (this.muted || !this.ctx || volume <= 0.02) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = 1.25;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const p = i / data.length;
      const env = p < 0.08 ? p / 0.08 : Math.exp(-(p - 0.08) * 3.2);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, t);
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }

  public playFlashbang(blindStrength: number, distanceVol: number) {
    if (this.muted || !this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    // Concussive pop
    if (distanceVol > 0.03) {
      const dur = 0.25;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.2));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.setValueAtTime(Math.min(0.75, distanceVol * 1.1), t);
      g.gain.exponentialRampToValueAtTime(0.008, t + dur);
      src.connect(g);
      g.connect(ctx.destination);
      src.start(t);
    }

    // High-pitched ear-ringing tinnitus if player was flashed
    if (blindStrength > 0.22) {
      const ringDur = 1.4 + blindStrength * 1.6;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3450, t);
      g.gain.setValueAtTime(0.14 * blindStrength, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + ringDur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + ringDur + 0.05);
    }
  }

  public playMolotovShatter(volume = 0.38) {
    if (this.muted || !this.ctx || volume <= 0.02) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = 0.55;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.32));
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, t);
    lp.frequency.exponentialRampToValueAtTime(380, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, t);
    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start(t);

    // Glass clink burst
    const clink = ctx.createOscillator();
    const cg = ctx.createGain();
    clink.type = 'triangle';
    clink.frequency.setValueAtTime(2600, t);
    clink.frequency.exponentialRampToValueAtTime(1100, t + 0.09);
    cg.gain.setValueAtTime(volume * 0.45, t);
    cg.gain.exponentialRampToValueAtTime(0.005, t + 0.1);
    clink.connect(cg);
    cg.connect(ctx.destination);
    clink.start(t);
    clink.stop(t + 0.11);
  }

  public playBuy(success: boolean) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    if (success) {
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.setValueAtTime(780, t + 0.06);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.005, t + 0.18);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    } else {
      osc.frequency.setValueAtTime(210, t);
      osc.frequency.setValueAtTime(160, t + 0.07);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.005, t + 0.18);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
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
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.085, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }

  public playKnifeDraw() {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.24, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, t);
    osc.frequency.exponentialRampToValueAtTime(3480, t + 0.14);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.003, t + 0.17);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.18);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, t);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.075, t);
      ng.gain.exponentialRampToValueAtTime(0.003, t + 0.12);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, Math.random() * 0.5, 0.13);
    }
  }

  public playKnifeSwing(heavy: boolean) {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(heavy ? 0.34 : 0.16, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dur = heavy ? 0.24 : 0.115;

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = heavy ? 2.1 : 1.6;
      bp.frequency.setValueAtTime(heavy ? 1150 : 2550, t);
      bp.frequency.exponentialRampToValueAtTime(heavy ? 240 : 680, t + dur);
      const g = ctx.createGain();
      g.gain.setValueAtTime(heavy ? 0.36 : 0.22, t);
      g.gain.exponentialRampToValueAtTime(0.004, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(t, Math.random() * 0.6, dur);
    }

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(heavy ? 210 : 940, t);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 58 : 340, t + (heavy ? 0.21 : 0.085));
    og.gain.setValueAtTime(heavy ? 0.18 : 0.06, t);
    og.gain.exponentialRampToValueAtTime(0.003, t + (heavy ? 0.22 : 0.095));
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + (heavy ? 0.23 : 0.1));
  }

  public playKnifeHit(heavy: boolean, isBackstab = false) {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(heavy ? 0.35 : 0.18, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = heavy ? 'sawtooth' : 'triangle';
    thud.frequency.setValueAtTime(heavy ? 165 : 260, t);
    thud.frequency.exponentialRampToValueAtTime(heavy ? 36 : 75, t + (heavy ? 0.18 : 0.09));
    tg.gain.setValueAtTime(heavy ? 0.36 : 0.22, t);
    tg.gain.exponentialRampToValueAtTime(0.004, t + (heavy ? 0.19 : 0.1));
    thud.connect(tg);
    tg.connect(ctx.destination);
    thud.start(t);
    thud.stop(t + (heavy ? 0.2 : 0.11));

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(heavy ? 1950 : 2850, t);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.28 : 0.18, t);
      ng.gain.exponentialRampToValueAtTime(0.004, t + (heavy ? 0.13 : 0.075));
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, Math.random() * 0.6, heavy ? 0.14 : 0.08);
    }

    if (heavy || isBackstab) {
      const ring = ctx.createOscillator();
      const rg = ctx.createGain();
      ring.type = 'sine';
      ring.frequency.setValueAtTime(isBackstab ? 2280 : 1580, t);
      ring.frequency.exponentialRampToValueAtTime(isBackstab ? 1320 : 880, t + 0.18);
      rg.gain.setValueAtTime(isBackstab ? 0.24 : 0.15, t);
      rg.gain.exponentialRampToValueAtTime(0.003, t + 0.2);
      ring.connect(rg);
      rg.connect(ctx.destination);
      ring.start(t);
      ring.stop(t + 0.21);
    }
  }

  public playLanding(intensity = 0.5) {
    if (this.muted || !this.ctx || intensity <= 0.08) return;
    if (!this.acquireVoice(0.14, false)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = Math.min(0.24, 0.08 + intensity * 0.16);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.09);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + 0.1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playKillConfirm(isHead: boolean) {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.32, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const notes = isHead ? [880, 1318.5, 1760] : [659.25, 987.77];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.045);
      g.gain.setValueAtTime(isHead ? 0.16 : 0.12, t + idx * 0.045);
      g.gain.exponentialRampToValueAtTime(0.003, t + idx * 0.045 + 0.22);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + idx * 0.045);
      osc.stop(t + idx * 0.045 + 0.24);
    });
  }

  public playJumpPad() {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.36, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    for (const [f0, f1, delay, amp] of [
      [190, 820, 0, 0.22],
      [380, 1240, 0.03, 0.13],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = delay === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f0, t + delay);
      osc.frequency.exponentialRampToValueAtTime(f1, t + delay + 0.24);
      g.gain.setValueAtTime(amp, t + delay);
      g.gain.exponentialRampToValueAtTime(0.004, t + delay + 0.28);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.3);
    }

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, t);
      bp.frequency.exponentialRampToValueAtTime(2400, t + 0.26);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.14, t);
      ng.gain.exponentialRampToValueAtTime(0.004, t + 0.28);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, Math.random() * 0.4, 0.29);
    }
  }

  public playPortalWarp() {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.4, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (const [freqStart, freqEnd, delay, amp] of [
      [280, 1080, 0, 0.16],
      [560, 1620, 0.055, 0.13],
      [840, 2160, 0.11, 0.09],
    ] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqStart, t + delay);
      osc.frequency.exponentialRampToValueAtTime(freqEnd, t + delay + 0.24);
      g.gain.setValueAtTime(amp, t + delay);
      g.gain.exponentialRampToValueAtTime(0.003, t + delay + 0.26);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.28);
    }

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1800, t);
      bp.frequency.exponentialRampToValueAtTime(420, t + 0.3);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.15, t);
      ng.gain.exponentialRampToValueAtTime(0.004, t + 0.32);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, Math.random() * 0.4, 0.33);
    }
  }

  public playLootPickup(tier: 1 | 2 | 3) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes =
      tier === 3
        ? [523.25, 659.25, 783.99, 1046.5]
        : tier === 2
          ? [440, 554.37, 659.25]
          : [392, 523.25];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.06);
      g.gain.setValueAtTime(0.14, t + idx * 0.06);
      g.gain.exponentialRampToValueAtTime(0.004, t + idx * 0.06 + 0.26);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + idx * 0.06);
      osc.stop(t + idx * 0.06 + 0.28);
    });
  }

  public playExtractTick(progress: number) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440 + progress * 340, t);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.004, t + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playExtractSuccess() {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + idx * 0.07);
      g.gain.setValueAtTime(0.15, t + idx * 0.07);
      g.gain.exponentialRampToValueAtTime(0.004, t + idx * 0.07 + 0.55);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t + idx * 0.07);
      osc.stop(t + idx * 0.07 + 0.58);
    });
  }

  public playFragExplosion(volume = 1.0) {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.75, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const vol = Math.max(0.15, Math.min(1.2, volume));

    // Sub-bass shockwave boom
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(145, t);
    sub.frequency.exponentialRampToValueAtTime(28, t + 0.48);
    subGain.gain.setValueAtTime(0.42 * vol, t);
    subGain.gain.exponentialRampToValueAtTime(0.004, t + 0.54);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 0.56);

    // Filtered explosion blast roar + metallic shrapnel crackle
    if (this.noiseBuffer) {
      const blast = ctx.createBufferSource();
      blast.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(140, t + 0.62);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.45 * vol, t);
      ng.gain.exponentialRampToValueAtTime(0.004, t + 0.66);
      blast.connect(lp);
      lp.connect(ng);
      ng.connect(ctx.destination);
      blast.start(t, Math.random() * 0.2, 0.68);

      const crack = ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(2800, t);
      hp.Q.value = 1.6;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.22 * vol, t);
      cg.gain.exponentialRampToValueAtTime(0.004, t + 0.22);
      crack.connect(hp);
      hp.connect(cg);
      cg.connect(ctx.destination);
      crack.start(t, Math.random() * 0.3, 0.24);
    }
  }

  public playLaserCannon() {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(1.2, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;

    // Piercing plasma discharge sweep
    const beam = ctx.createOscillator();
    const beamGain = ctx.createGain();
    beam.type = 'sawtooth';
    beam.frequency.setValueAtTime(1680, t);
    beam.frequency.exponentialRampToValueAtTime(92, t + 0.72);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, t);
    bp.frequency.exponentialRampToValueAtTime(220, t + 0.75);
    bp.Q.value = 1.8;
    beamGain.gain.setValueAtTime(0.32, t);
    beamGain.gain.exponentialRampToValueAtTime(0.004, t + 0.85);
    beam.connect(bp);
    bp.connect(beamGain);
    beamGain.connect(ctx.destination);
    beam.start(t);
    beam.stop(t + 0.88);

    // Earth-shattering nuclear sub-bass punch
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(185, t);
    sub.frequency.exponentialRampToValueAtTime(24, t + 0.82);
    subGain.gain.setValueAtTime(0.48, t);
    subGain.gain.exponentialRampToValueAtTime(0.004, t + 0.92);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(t);
    sub.stop(t + 0.94);

    // High-energy crackling plasma thunder
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400, t);
      lp.frequency.exponentialRampToValueAtTime(190, t + 0.95);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.42, t);
      ng.gain.exponentialRampToValueAtTime(0.004, t + 1.0);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(ctx.destination);
      src.start(t, Math.random() * 0.2, 1.02);
    }
  }

  public playNukeDropAlert() {
    if (this.muted || !this.ctx) return;
    if (!this.acquireVoice(0.95, true)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const tones = [
      [587.33, 0.0, 0.18],
      [880.0, 0.2, 0.18],
      [587.33, 0.42, 0.18],
      [1174.66, 0.62, 0.34],
    ] as const;
    for (const [freq, delay, dur] of tones) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + delay);
      g.gain.setValueAtTime(0.18, t + delay);
      g.gain.exponentialRampToValueAtTime(0.004, t + delay + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + dur + 0.02);
    }
  }

  public playBreathHold(inhale: boolean) {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const dur = inhale ? 0.24 : 0.3;
    if (!this.acquireVoice(dur + 0.04, false)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(inhale ? 2.4 : 1.9, t);
    bp.frequency.setValueAtTime(inhale ? 420 : 820, t);
    bp.frequency.exponentialRampToValueAtTime(inhale ? 940 : 320, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.002, t);
    g.gain.linearRampToValueAtTime(inhale ? 0.065 : 0.055, t + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.002, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t, Math.random() * 0.5, dur + 0.02);
  }
}

export const audioEngine = new TacticalAudioEngine();
