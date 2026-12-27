import type { QualityOverride, QualityTier } from './types';

const RING_SIZE = 120;
const STEP_DOWN_MS = 22.0;
const STEP_UP_MS = 15.5;
const STEP_UP_COOLDOWN_SEC = 15.0;

/**
 * Tracks rolling frame timings (60-frame EMA FPS, 120-frame P95/Max ms) and
 * governs automatic QualityTier transitions with hysteresis.
 */
export class PerfMonitor {
  private readonly frameRing = new Float32Array(RING_SIZE);
  private readonly scratch = new Float32Array(RING_SIZE);
  private ringCursor = 0;
  private ringCount = 0;

  private emaFrameMs = 16.67;
  private ema2sMs = 16.67;
  private ema8sMs = 16.67;

  private override: QualityOverride = 'auto';
  private activeTier: QualityTier;
  private lastStepDownClock = -999;
  private activePlayClock = 0;

  constructor() {
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 8 : 8;
    this.activeTier = cores <= 4 ? 'balanced' : 'high';
  }

  public getQualityTier(): QualityTier {
    return this.override === 'auto' ? this.activeTier : this.override;
  }

  public getQualityOverride(): QualityOverride {
    return this.override;
  }

  public setQualityOverride(override: QualityOverride): QualityTier {
    this.override = override;
    if (override !== 'auto') {
      this.activeTier = override;
    }
    return this.getQualityTier();
  }

  /**
   * Record one animation frame delta in milliseconds.
   * Returns true if the effective QualityTier changed.
   */
  public recordFrame(dtMs: number, isActiveGameplay: boolean): boolean {
    if (!Number.isFinite(dtMs) || dtMs <= 0) return false;
    // Ignore pause / tab-switch spikes > 100ms for governor stability
    if (dtMs > 100) return false;

    this.frameRing[this.ringCursor] = dtMs;
    this.ringCursor = (this.ringCursor + 1) % RING_SIZE;
    if (this.ringCount < RING_SIZE) this.ringCount++;

    // 60-frame EMA
    const alpha60 = 2 / 61;
    this.emaFrameMs += alpha60 * (dtMs - this.emaFrameMs);

    if (!isActiveGameplay) return false;

    const dtSec = dtMs / 1000;
    this.activePlayClock += dtSec;

    // Time-constant EMAs (2.0s and 8.0s)
    const a2 = 1 - Math.exp(-dtSec / 2.0);
    const a8 = 1 - Math.exp(-dtSec / 8.0);
    this.ema2sMs += a2 * (dtMs - this.ema2sMs);
    this.ema8sMs += a8 * (dtMs - this.ema8sMs);

    if (this.override !== 'auto') return false;

    const prev = this.activeTier;
    if (this.ema2sMs > STEP_DOWN_MS) {
      if (this.activeTier === 'high') {
        this.activeTier = 'balanced';
        this.lastStepDownClock = this.activePlayClock;
        this.ema2sMs = 17.0;
      } else if (this.activeTier === 'balanced') {
        this.activeTier = 'battery';
        this.lastStepDownClock = this.activePlayClock;
        this.ema2sMs = 17.0;
      }
    } else if (
      this.ema8sMs < STEP_UP_MS &&
      this.activePlayClock - this.lastStepDownClock >= STEP_UP_COOLDOWN_SEC
    ) {
      if (this.activeTier === 'battery') {
        this.activeTier = 'balanced';
        this.lastStepDownClock = this.activePlayClock;
      } else if (this.activeTier === 'balanced') {
        this.activeTier = 'high';
        this.lastStepDownClock = this.activePlayClock;
      }
    }

    return this.activeTier !== prev;
  }

  public getFps(): number {
    return this.emaFrameMs > 0.1 ? Math.min(240, 1000 / this.emaFrameMs) : 60;
  }

  public getP95AndMaxMs(): { p95Ms: number; maxMs: number } {
    if (this.ringCount === 0) return { p95Ms: 16.7, maxMs: 16.7 };
    const n = this.ringCount;
    for (let i = 0; i < n; i++) {
      this.scratch[i] = this.frameRing[i];
    }
    const view = this.scratch.subarray(0, n);
    view.sort();
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    return {
      p95Ms: view[p95Idx],
      maxMs: view[n - 1],
    };
  }
}
