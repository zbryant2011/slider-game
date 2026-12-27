import type { RenderState } from '../types';

export type RendererMode = 'pixi' | 'canvas';
export type QualityTier = 'high' | 'balanced' | 'battery';
export type QualityOverride = 'auto' | QualityTier;

export interface RendererPerfStats {
  mode: RendererMode;
  qualityTier: QualityTier;
  effectiveDpr: number;
  activePooledSprites: number;
  maxPooledSprites: number;
  textureCount: number;
  estimatedDrawCalls: number;
}

export interface PerfTelemetrySnapshot {
  fps: number;
  p95Ms: number;
  maxMs: number;
  bulletsActive: number;
  bulletsCap: number;
  enemiesCount: number;
  particlesCount: number;
  dmgNumbersCount: number;
  ringsCount: number;
  zapsCount: number;
  dpr: number;
  rendererMode: RendererMode;
  qualityTier: QualityTier;
  qualityOverride: QualityOverride;
  activePooledSprites: number;
  maxPooledSprites: number;
  estimatedDrawCalls: number;
  textureCount: number;
}

export interface GameRenderer {
  readonly mode: RendererMode;
  init(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, dprCap: number): Promise<void>;
  resize(cssWidth: number, cssHeight: number, dprCap: number): void;
  render(state: RenderState): void;
  setQualityTier(tier: QualityTier): void;
  getPerfStats(): RendererPerfStats;
  simulateContextLoss?(): boolean;
  dispose(): void;
}
