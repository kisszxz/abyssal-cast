// Web Audio 国风五声音阶、动态天气环境音与水声程序化合成器
// 零外部音频依赖；仅在首次用户交互后启动，严格遵循静音偏好与页面后台挂起。

export class SafeAudioEngine {
  constructor(stateManager) {
    this.sm = stateManager;
    this.ctx = null;
    this.master = null;
    this.sfxBus = null;
    this.ambBus = null;
    this.unlocked = false;

    // Ambience graph nodes
    this.ambStarted = false;
    this.waterGain = null;
    this.waterFilter = null;
    this.rainGain = null;
    this.duckGain = null;
    this.currentWeatherId = 'sunny';
    this.sceneMode = 'water'; // 'water' | 'town'
    this.accentTimer = null;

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
      this.syncMuteState();
      if (this.ctx.state === 'suspended' && !this.sm.state.muted) {
        this.ctx.resume().catch(() => {});
      }
      if (!this.ambStarted) this.startAmbience();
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
      this.master.gain.value = this.sm.state.muted ? 0 : 0.56;
      this.master.connect(comp);
      comp.connect(this.ctx.destination);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 1.0;
      this.sfxBus.connect(this.master);

      this.ambBus = this.ctx.createGain();
      this.ambBus.gain.value = 0.0001;
      this.ambBus.connect(this.master);

      this.duckGain = this.ctx.createGain();
      this.duckGain.gain.value = 1.0;
      this.duckGain.connect(this.ambBus);

      this.unlocked = true;
      this.startAmbience();
    } catch {
      this.ctx = null;
    }
  }

  syncMuteState() {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const target = this.sm.state.muted ? 0 : 0.56;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, 0.06);
    if (!this.sm.state.muted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  canPlay() {
    return Boolean(this.ctx && this.sfxBus && !this.sm.state.muted);
  }

  // ---- 动态天气环境音（零外部文件，低功耗循环噪声 + 稀疏国风点缀） ----
  createNoiseBuffer(seconds = 3) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, sampleRate);
    const data = buf.getChannelData(0);
    // Pink-ish smoothed noise so water & rain feel warm, never harsh
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.048;
      b1 = 0.985 * b1 + white * 0.085;
      b2 = 0.94 * b2 + white * 0.14;
      data[i] = (b0 + b1 + b2 + white * 0.04) * 0.42;
    }
    return buf;
  }

  startAmbience() {
    if (this.ambStarted || !this.ctx || !this.duckGain) return;
    this.ambStarted = true;
    try {
      const noiseBuf = this.createNoiseBuffer(3.5);

      // 1. 江水柔波层
      const waterSrc = this.ctx.createBufferSource();
      waterSrc.buffer = noiseBuf;
      waterSrc.loop = true;

      this.waterFilter = this.ctx.createBiquadFilter();
      this.waterFilter.type = 'lowpass';
      this.waterFilter.frequency.value = 340;
      this.waterFilter.Q.value = 0.8;

      this.waterGain = this.ctx.createGain();
      this.waterGain.gain.value = 0.13;

      // Gentle wave swell LFO
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.15;
      lfoGain.gain.value = 95;
      lfo.connect(lfoGain);
      lfoGain.connect(this.waterFilter.frequency);

      waterSrc.connect(this.waterFilter);
      this.waterFilter.connect(this.waterGain);
      this.waterGain.connect(this.duckGain);

      waterSrc.start();
      lfo.start();

      // 2. 烟雨细声层
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;

      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1650;
      rainFilter.Q.value = 0.65;

      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0.0001;

      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.duckGain);
      rainSrc.start();

      // Fade ambience in smoothly
      const now = this.ctx.currentTime;
      this.ambBus.gain.setTargetAtTime(0.85, now, 0.7);
      this.applyWeatherAmbience(this.currentWeatherId, this.sceneMode);
      this.scheduleAmbientAccent();
    } catch {
      this.ambStarted = false;
    }
  }

  setWeatherAmbience(weatherId) {
    this.currentWeatherId = weatherId || 'sunny';
    this.applyWeatherAmbience(this.currentWeatherId, this.sceneMode);
  }

  setSceneMode(mode) {
    this.sceneMode = mode === 'town' ? 'town' : 'water';
    this.applyWeatherAmbience(this.currentWeatherId, this.sceneMode);
  }

  applyWeatherAmbience(weatherId, mode) {
    if (!this.ctx || !this.waterGain || !this.rainGain || !this.waterFilter) return;
    const now = this.ctx.currentTime;
    const isTown = mode === 'town';
    const baseWater = isTown ? 0.055 : weatherId === 'night' ? 0.1 : weatherId === 'rain' ? 0.12 : 0.14;
    const baseFreq = isTown ? 260 : weatherId === 'night' ? 250 : weatherId === 'dusk' ? 310 : 370;
    const baseRain = weatherId === 'rain' ? (isTown ? 0.045 : 0.12) : 0.0001;

    this.waterGain.gain.setTargetAtTime(baseWater, now, 0.6);
    this.waterFilter.frequency.setTargetAtTime(baseFreq, now, 0.6);
    this.rainGain.gain.setTargetAtTime(baseRain, now, 0.7);
  }

  scheduleAmbientAccent() {
    if (this.accentTimer) clearTimeout(this.accentTimer);
    const delayMs = 4500 + Math.random() * 6000;
    this.accentTimer = setTimeout(() => {
      if (this.canPlay() && this.ctx.state === 'running' && this.sceneMode === 'water') {
        this.playWeatherAccent(this.currentWeatherId);
      }
      this.scheduleAmbientAccent();
    }, delayMs);
  }

  playWeatherAccent(weatherId) {
    if (!this.canPlay() || !this.duckGain) return;
    const now = this.ctx.currentTime;
    if (weatherId === 'sunny') {
      // Soft distant bird chirp
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const base = 1750 + Math.random() * 480;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.28, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(base * 0.94, now + 0.18);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.exponentialRampToValueAtTime(0.022, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.22);
      osc.connect(g);
      g.connect(this.duckGain);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (weatherId === 'rain') {
      // Delicate water droplet plink
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const f = 920 + Math.random() * 520;
      osc.frequency.setValueAtTime(f * 0.72, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.07);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.exponentialRampToValueAtTime(0.032, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.11);
      osc.connect(g);
      g.connect(this.duckGain);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (weatherId === 'dusk') {
      // Sparse pentatonic guqin harmonic pluck
      const pent = [293.66, 329.63, 392.0, 440.0, 523.25];
      const f = pent[Math.floor(Math.random() * pent.length)];
      this.ambNote(f, 1.4, 'triangle', 0.028, 0);
    } else if (weatherId === 'night') {
      // Quiet celestial bell / night cricket harmonic
      const pent = [587.33, 659.25, 783.99, 880.0];
      const f = pent[Math.floor(Math.random() * pent.length)];
      this.ambNote(f, 1.6, 'sine', 0.022, 0);
    }
  }

  ambNote(freq, dur, type, gainVal, delay = 0) {
    if (!this.canPlay() || !this.duckGain) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0005, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.035);
    g.gain.exponentialRampToValueAtTime(0.0004, now + dur);
    osc.connect(g);
    g.connect(this.duckGain);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  /**
   * 巨物掠过音效：遵循 art/README.md —— 水声短暂减弱，配以深渊低鸣共鸣
   */
  playLeviathanPass(durationSec = 5.5) {
    if (!this.canPlay() || !this.duckGain) return;
    const now = this.ctx.currentTime;
    const duckDur = Math.max(2.4, durationSec * 0.72);

    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setTargetAtTime(0.24, now, 0.35);
    this.duckGain.gain.setTargetAtTime(1.0, now + duckDur, 0.9);

    // Subtle deep abyssal resonance hum
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(66, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + duckDur);
    g.gain.setValueAtTime(0.0005, now);
    g.gain.exponentialRampToValueAtTime(0.085, now + 0.9);
    g.gain.exponentialRampToValueAtTime(0.0006, now + duckDur + 0.6);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + duckDur + 0.7);
  }

  /** 出航水面光效过渡音 */
  playSailTransition() {
    if (!this.canPlay()) return;
    const notes = [392.0, 440.0, 523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      this.tone(f, 0.42, 'sine', 0.11, i * 0.07);
    });
  }

  /** 博物志朱砂印章落印声 */
  playSealStamp() {
    if (!this.canPlay()) return;
    this.tone(165, 0.09, 'triangle', 0.16, 0);
    this.tone(523.25, 0.22, 'sine', 0.1, 0.04);
  }

  // ---- 原有动作音效（完全保留） ----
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
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  playCast() {
    if (!this.canPlay()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.22);
    this.tone(240, 0.12, 'triangle', 0.15, 0.14);
  }

  playJig() {
    this.tone(523.25, 0.09, 'sine', 0.1, 0);
    this.tone(659.25, 0.1, 'sine', 0.08, 0.05);
  }

  playBite() {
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
    this.tone(220, 0.18, 'sawtooth', 0.09, 0);
    this.tone(246.94, 0.16, 'triangle', 0.1, 0.12);
  }

  playSurge() {
    this.tone(164.81, 0.26, 'sawtooth', 0.12, 0);
  }

  playCatchFanfare(isRare) {
    const notes = isRare
      ? [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
      : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tone(n, 0.28, 'triangle', 0.18, i * 0.075);
    });
  }

  /** 包 C2 四种异变专属五声出水华彩 */
  playVariantFanfare(variant) {
    if (!this.canPlay()) return;
    if (variant === 'ink') {
      // 古琴沉静泛音
      [293.66, 392.0, 440.0, 587.33, 659.25].forEach((n, i) => {
        this.tone(n, 0.44, 'triangle', 0.16, i * 0.09);
      });
    } else if (variant === 'gold') {
      // 明快鎏金编钟上升
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((n, i) => {
        this.tone(n, 0.36, 'sine', 0.19, i * 0.07);
      });
    } else if (variant === 'moon') {
      // 清冷月华空灵高音
      [587.33, 783.99, 880.0, 1174.66, 1318.5].forEach((n, i) => {
        this.tone(n, 0.48, 'sine', 0.15, i * 0.085);
      });
    } else if (variant === 'dragon') {
      // 龙吟厚重底音 + 华贵金声齐鸣
      this.tone(130.81, 0.65, 'triangle', 0.18, 0);
      [523.25, 587.33, 659.25, 783.99, 1046.5, 1318.5].forEach((n, i) => {
        this.tone(n, 0.42, 'triangle', 0.19, 0.05 + i * 0.07);
      });
    } else {
      this.playCatchFanfare(true);
    }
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
    this.tone(587.33, 0.1, 'triangle', 0.22, 0);
    this.tone(880.0, 0.14, 'triangle', 0.24, 0.045);
    this.tone(1174.66, 0.22, 'sine', 0.22, 0.09);
  }

  playExhaustedCue() {
    this.tone(659.25, 0.12, 'sine', 0.15, 0);
    this.tone(987.77, 0.18, 'triangle', 0.16, 0.06);
  }

  playTreasure() {
    this.tone(659.25, 0.09, 'sine', 0.16, 0);
    this.tone(783.99, 0.1, 'sine', 0.18, 0.055);
    this.tone(1046.5, 0.18, 'triangle', 0.18, 0.11);
  }
}
