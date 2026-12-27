import type { RenderState } from '../types';
import { SynthwaveRenderer } from '../renderer';
import type { GameRenderer, QualityTier, RendererPerfStats } from './types';

/**
 * Thin adapter wrapping the legacy immediate-mode Canvas 2D SynthwaveRenderer
 * behind the GameRenderer contract for live A/B benchmarking and fallback.
 */
export class CanvasGameRenderer implements GameRenderer {
  public readonly mode = 'canvas' as const;
  private readonly inner = new SynthwaveRenderer();
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private cssWidth = 420;
  private cssHeight = 760;
  private effectiveDpr = 1;
  private qualityTier: QualityTier = 'high';

  public async init(
    canvas: HTMLCanvasElement,
    cssWidth: number,
    cssHeight: number,
    dprCap: number
  ): Promise<void> {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;
    this.resize(cssWidth, cssHeight, dprCap);
  }

  public resize(cssWidth: number, cssHeight: number, dprCap: number): void {
    if (!this.canvas || !this.ctx) return;
    this.cssWidth = Math.max(1, Math.round(cssWidth));
    this.cssHeight = Math.max(1, Math.round(cssHeight));
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.effectiveDpr = Math.min(rawDpr, dprCap);
    this.canvas.width = Math.max(1, Math.floor(this.cssWidth * this.effectiveDpr));
    this.canvas.height = Math.max(1, Math.floor(this.cssHeight * this.effectiveDpr));
    this.ctx.setTransform(this.effectiveDpr, 0, 0, this.effectiveDpr, 0, 0);
  }

  public render(state: RenderState): void {
    if (!this.ctx) return;
    this.inner.render(this.ctx, this.cssWidth, this.cssHeight, state);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  public getPerfStats(): RendererPerfStats {
    return {
      mode: 'canvas',
      qualityTier: this.qualityTier,
      effectiveDpr: this.effectiveDpr,
      activePooledSprites: 0,
      maxPooledSprites: 0,
      textureCount: 0,
      estimatedDrawCalls: 0,
    };
  }

  public dispose(): void {
    this.ctx = null;
    this.canvas = null;
  }
}
