/**
 * Web Audio API precision metronome + optional Chinese speech cues & mobile haptics
 * for the Glute & Pelvic Floor Rhythm Trainer.
 */
export class TrainerCueAudio {
  private ctx: AudioContext | null = null;
  private disposed = false;

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    durationSec: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    delaySec = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (typeof endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  /** Rising crisp double-chime for "夹" (Squeeze & Lift) */
  public playSqueezeCue(soundEnabled: boolean, voiceEnabled: boolean, vibrateEnabled: boolean, isFast = false): void {
    if (soundEnabled) {
      this.playTone(523.25, isFast ? 0.1 : 0.16, 0.18, 'triangle', 0); // C5
      this.playTone(659.25, isFast ? 0.14 : 0.24, 0.16, 'sine', isFast ? 0.055 : 0.085); // E5
    }
    if (vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(isFast ? 35 : 65);
    }
    if (voiceEnabled && !isFast) {
      this.speak('夹紧');
    }
  }

  /** Gentle descending chime for "松" (Full Relax) */
  public playRelaxCue(soundEnabled: boolean, voiceEnabled: boolean, vibrateEnabled: boolean, isFast = false): void {
    if (soundEnabled) {
      this.playTone(440.0, isFast ? 0.1 : 0.18, 0.14, 'sine', 0, 329.63); // A4 -> E4
    }
    if (vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(25);
    }
    if (voiceEnabled && !isFast) {
      this.speak('放松');
    }
  }

  /** Soft wooden metronome tick on each elapsed second inside hold/relax */
  public playBeatTick(soundEnabled: boolean, tickEnabled: boolean, highAccent = false): void {
    if (!soundEnabled || !tickEnabled) return;
    this.playTone(highAccent ? 980 : 740, 0.045, highAccent ? 0.08 : 0.05, 'triangle', 0);
  }

  /** Countdown beep during 3-2-1 prepare phase */
  public playPrepareTick(soundEnabled: boolean): void {
    if (!soundEnabled) return;
    this.playTone(587.33, 0.09, 0.12, 'sine', 0); // D5
  }

  /** Warm triad chord when a set finishes and rest begins */
  public playRestStart(soundEnabled: boolean, voiceEnabled: boolean, vibrateEnabled: boolean): void {
    if (soundEnabled) {
      this.playTone(392.0, 0.22, 0.12, 'sine', 0); // G4
      this.playTone(493.88, 0.25, 0.12, 'sine', 0.11); // B4
      this.playTone(587.33, 0.32, 0.12, 'sine', 0.22); // D5
    }
    if (vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }
    if (voiceEnabled) {
      this.speak('本组完成，组间休息');
    }
  }

  /** Celebratory harmonic arpeggio on full session completion */
  public playSessionComplete(soundEnabled: boolean, voiceEnabled: boolean, vibrateEnabled: boolean): void {
    if (soundEnabled) {
      this.playTone(523.25, 0.24, 0.14, 'sine', 0); // C5
      this.playTone(659.25, 0.24, 0.14, 'sine', 0.12); // E5
      this.playTone(783.99, 0.28, 0.14, 'sine', 0.24); // G5
      this.playTone(1046.5, 0.45, 0.16, 'sine', 0.36); // C6
    }
    if (vibrateEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([60, 70, 60, 70, 120]);
    }
    if (voiceEnabled) {
      this.speak('训练完成，干得漂亮');
    }
  }

  public speak(text: string): void {
    if (this.disposed || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'zh-CN';
      utter.rate = 1.12;
      utter.pitch = 1.0;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Speech synthesis may be unavailable or blocked on some browsers
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
