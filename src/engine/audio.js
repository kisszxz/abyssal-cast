// Web Audio 国风五声音阶与水声程序化合成器（零外部音频依赖，首次点击自动解锁）

export class SafeAudioEngine {
  constructor(stateManager) {
    this.sm = stateManager;
    this.ctx = null;
    this.master = null;
    this.unlocked = false;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) {
          this.ctx.suspend().catch(() => {});
        } else if (!this.sm.state.muted) {
          this.ctx.resume().catch(() => {});
        }
      });
    }
  }

  unlock() {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended' && !this.sm.state.muted) {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 6;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.unlocked = true;
    } catch {
      this.ctx = null;
    }
  }

  canPlay() {
    return Boolean(this.ctx && this.master && !this.sm.state.muted);
  }

  tone(freq, dur = 0.14, type = 'sine', gainVal = 0.18, delay = 0) {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playCast() {
    if (!this.canPlay()) return;
    // Soft swoosh + water plop
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.22);
    // Plop chime
    this.tone(240, 0.12, 'triangle', 0.15, 0.14);
  }

  playJig() {
    this.tone(523.25, 0.09, 'sine', 0.1, 0);
    this.tone(659.25, 0.1, 'sine', 0.08, 0.05);
  }

  playBite() {
    // Crisp pentatonic alert (D5 -> A5)
    this.tone(587.33, 0.14, 'triangle', 0.24, 0);
    this.tone(880.0, 0.24, 'sine', 0.26, 0.08);
  }

  playHookSet() {
    this.tone(392.0, 0.12, 'triangle', 0.22, 0);
    this.tone(587.33, 0.18, 'triangle', 0.2, 0.06);
  }

  playReelTick(tensionNorm) {
    const freq = 260 + tensionNorm * 320;
    this.tone(freq, 0.045, 'triangle', 0.08, 0);
  }

  playWarning() {
    // Low guqin-like pluck warning before red surge
    this.tone(220, 0.18, 'sawtooth', 0.09, 0);
    this.tone(246.94, 0.16, 'triangle', 0.1, 0.12);
  }

  playSurge() {
    this.tone(164.81, 0.26, 'sawtooth', 0.12, 0);
  }

  playCatchFanfare(isRare) {
    // Chinese pentatonic ascending (C5 D5 E5 G5 A5 C6)
    const notes = isRare
      ? [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.28, 'triangle', 0.18, i * 0.075);
    });
  }

  playSnap() {
    this.tone(190, 0.14, 'sawtooth', 0.22, 0);
    this.tone(110, 0.28, 'sawtooth', 0.18, 0.08);
  }

  playEscape() {
    this.tone(440, 0.16, 'sine', 0.14, 0);
    this.tone(330, 0.24, 'sine', 0.12, 0.1);
  }

  playCoin() {
    this.tone(783.99, 0.1, 'sine', 0.15, 0);
    this.tone(1046.5, 0.18, 'sine', 0.16, 0.07);
  }

  playPerfectHook() {
    // Crisp golden triad for 神速刺鱼
    this.tone(587.33, 0.1, 'triangle', 0.22, 0);
    this.tone(880.0, 0.14, 'triangle', 0.24, 0.045);
    this.tone(1174.66, 0.22, 'sine', 0.22, 0.09);
  }

  playExhaustedCue() {
    // Gentle bright jade chime signaling counter-attack window
    this.tone(659.25, 0.12, 'sine', 0.15, 0);
    this.tone(987.77, 0.18, 'triangle', 0.16, 0.06);
  }

  playTreasure() {
    this.tone(659.25, 0.09, 'sine', 0.16, 0);
    this.tone(783.99, 0.1, 'sine', 0.18, 0.055);
    this.tone(1046.5, 0.18, 'triangle', 0.18, 0.11);
  }
}
