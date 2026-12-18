// 设备性能感知与动态降级管理器
// 支持 prefers-reduced-motion、硬件能力评估与运行时 FPS 自动降级

export class PerformanceProfile {
  constructor() {
    this.reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 6 : 6;
    const mem = typeof navigator !== 'undefined' ? navigator.deviceMemory || 8 : 8;
    const saveData = typeof navigator !== 'undefined' && Boolean(navigator.connection?.saveData);

    this.lowPower = this.reducedMotion || saveData || cores <= 4 || mem <= 4;
    this.fpsWindow = 0;
    this.frameCount = 0;
    this.slowStreak = 0;
  }

  sampleFrame(dt) {
    if (this.lowPower || dt <= 0 || dt > 0.25) return;
    this.fpsWindow += dt;
    this.frameCount += 1;
    if (this.fpsWindow >= 1.5) {
      const avgFps = this.frameCount / this.fpsWindow;
      if (avgFps < 34) {
        this.slowStreak += 1;
        if (this.slowStreak >= 2) {
          this.lowPower = true;
        }
      } else {
        this.slowStreak = 0;
      }
      this.fpsWindow = 0;
      this.frameCount = 0;
    }
  }

  get tier() {
    if (this.reducedMotion) return 'reduced';
    return this.lowPower ? 'low' : 'high';
  }

  get causticsEnabled() {
    return !this.reducedMotion;
  }

  get causticsLayers() {
    return this.lowPower ? 1 : 2;
  }

  get particleScale() {
    if (this.reducedMotion) return 0.35;
    return this.lowPower ? 0.5 : 1.0;
  }

  get enableGlowBlur() {
    return !this.lowPower && !this.reducedMotion;
  }

  get enableWaterRipples() {
    return !this.reducedMotion;
  }
}

export const perfProfile = new PerformanceProfile();
