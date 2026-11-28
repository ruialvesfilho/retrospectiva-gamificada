class RetroAudioEngine {
  private ctx: AudioContext | null = null;
  private lofiTimer: number | null = null;
  private muted = false;
  private lofiPlaying = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted && this.lofiPlaying) {
      this.stopLofi();
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  isLofiPlaying(): boolean {
    return this.lofiPlaying;
  }

  private playTone(freq: number, durationSec: number, type: OscillatorType = 'square', delay = 0, gainVal = 0.05) {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);

    gain.gain.setValueAtTime(0.001, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(gainVal, ctx.currentTime + delay + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + durationSec + 0.02);
  }

  playVote() {
    this.playTone(587.33, 0.08, 'square', 0, 0.04);
    this.playTone(880, 0.1, 'square', 0.06, 0.04);
  }

  playCluster() {
    this.playTone(392, 0.08, 'triangle', 0, 0.06);
    this.playTone(523.25, 0.08, 'triangle', 0.07, 0.06);
    this.playTone(659.25, 0.14, 'triangle', 0.14, 0.06);
  }

  playTimerDone() {
    this.playTone(783.99, 0.14, 'square', 0, 0.05);
    this.playTone(659.25, 0.14, 'square', 0.16, 0.05);
    this.playTone(523.25, 0.25, 'square', 0.32, 0.05);
  }

  /** Gentle two-note heads-up for the warning threshold. */
  playAlertWarning() {
    this.playTone(659.25, 0.1, 'triangle', 0, 0.045);
    this.playTone(587.33, 0.12, 'triangle', 0.12, 0.045);
  }

  /** Sharper three-note nudge for the urgency threshold. */
  playAlertUrgency() {
    this.playTone(880, 0.09, 'square', 0, 0.05);
    this.playTone(783.99, 0.09, 'square', 0.11, 0.05);
    this.playTone(880, 0.09, 'square', 0.22, 0.05);
  }

  /**
   * Play the sound for an alert level. 'none' is silent, 'finished' reuses the
   * existing timer-done jingle. Honors `muted` through `playTone`.
   */
  playAlert(level: 'none' | 'warning' | 'urgency' | 'finished') {
    if (level === 'warning') {
      this.playAlertWarning();
    } else if (level === 'urgency') {
      this.playAlertUrgency();
    } else if (level === 'finished') {
      this.playTimerDone();
    }
  }

  playBossDefeated() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.1, 0.2, 0.3, 0.48, 0.6];
    notes.forEach((n, i) => {
      this.playTone(n, i === notes.length - 1 ? 0.4 : 0.14, 'square', times[i], 0.06);
    });
  }

  toggleLofi(): boolean {
    if (this.lofiPlaying) {
      this.stopLofi();
      return false;
    }
    this.startLofi();
    return true;
  }

  startLofi() {
    if (this.muted || this.lofiPlaying) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.lofiPlaying = true;
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 349.23], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7
    ];
    let step = 0;

    const playChord = () => {
      if (!this.lofiPlaying || this.muted) return;
      const chord = chords[step % chords.length];
      chord.forEach((freq, idx) => {
        this.playTone(freq, 1.8, 'sine', idx * 0.05, 0.022);
      });
      step += 1;
    };

    playChord();
    this.lofiTimer = window.setInterval(playChord, 2200);
  }

  stopLofi() {
    this.lofiPlaying = false;
    if (this.lofiTimer !== null) {
      window.clearInterval(this.lofiTimer);
      this.lofiTimer = null;
    }
  }
}

export const retroAudio = new RetroAudioEngine();
