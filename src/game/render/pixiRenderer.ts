import { Application, Container } from 'pixi.js';
import type { RenderState } from '../types';
import { WORLD_H, WORLD_W } from '../config/balance';
import { AssetBank } from './assetBank';
import { BackdropLayer } from './backdropLayer';
import { CombatVfxLayer } from './combatVfxLayer';
import { DamageTextLayer } from './damageTextLayer';
import { EntityLayer } from './entityLayer';
import { OverlayLayer } from './overlayLayer';
import type { GameRenderer, QualityTier, RendererPerfStats } from './types';

/**
 * Top-level PixiJS v8 WebGL scene graph orchestrator:
 * - Synchronous rendering driven by engine.ts requestAnimationFrame (no app.ticker)
 * - 15 batch-separated normal/add containers inside worldContainer + screenContainer
 * - WebGL context-loss / context-restored lifecycle handling + DEV Sim Context Loss hook
 */
export class PixiGameRenderer implements GameRenderer {
  public readonly mode = 'pixi' as const;

  private app: Application | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private readonly assets = new AssetBank();

  private readonly worldContainer = new Container();
  private readonly screenContainer = new Container();

  private backdropLayer: BackdropLayer | null = null;
  private entityLayer: EntityLayer | null = null;
  private combatVfxLayer: CombatVfxLayer | null = null;
  private damageTextLayer: DamageTextLayer | null = null;
  private overlayLayer: OverlayLayer | null = null;

  private cssWidth = WORLD_W;
  private cssHeight = WORLD_H;
  private effectiveDpr = 1;
  private qualityTier: QualityTier = 'high';
  private contextLost = false;
  private initialized = false;

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly onContextRestored = (): void => {
    this.contextLost = false;
    this.assets.refreshProceduralTexturesOnRestore();
  };

  public async init(
    canvas: HTMLCanvasElement,
    cssWidth: number,
    cssHeight: number,
    dprCap: number
  ): Promise<void> {
    this.canvas = canvas;
    this.cssWidth = Math.max(1, Math.round(cssWidth));
    this.cssHeight = Math.max(1, Math.round(cssHeight));
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.effectiveDpr = Math.min(rawDpr, dprCap);

    const app = new Application();
    await app.init({
      canvas,
      width: this.cssWidth,
      height: this.cssHeight,
      resolution: this.effectiveDpr,
      autoDensity: false,
      antialias: false,
      powerPreference: 'high-performance',
      preference: 'webgl',
      backgroundColor: 0x080614,
      autoStart: false,
    });
    this.app = app;

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    await this.assets.init();

    // Assemble canonical 15-layer batch-separated scene graph
    this.backdropLayer = new BackdropLayer(this.assets);
    this.entityLayer = new EntityLayer(this.assets);
    this.combatVfxLayer = new CombatVfxLayer(this.assets);
    this.damageTextLayer = new DamageTextLayer(this.assets);
    this.overlayLayer = new OverlayLayer(this.assets);

    this.worldContainer.addChild(
      this.backdropLayer.container,
      this.entityLayer.groundFxLayer,
      this.entityLayer.propLayer,
      this.entityLayer.tetherLayer,
      this.entityLayer.enemyLayer,
      this.entityLayer.enemyStatusAddLayer,
      this.entityLayer.bossLayer,
      this.entityLayer.squadLayer,
      this.combatVfxLayer.bulletGlowLayer,
      this.combatVfxLayer.bulletCoreLayer,
      this.combatVfxLayer.beamLayer,
      this.combatVfxLayer.vfxNormalLayer,
      this.combatVfxLayer.vfxAdditiveLayer,
      this.entityLayer.dropCardLayer,
      this.damageTextLayer.container
    );

    this.screenContainer.addChild(this.overlayLayer.container);
    app.stage.addChild(this.worldContainer, this.screenContainer);

    this.setQualityTier(this.qualityTier);
    this.applyStageScale();
    this.initialized = true;
  }

  public resize(cssWidth: number, cssHeight: number, dprCap: number): void {
    this.cssWidth = Math.max(1, Math.round(cssWidth));
    this.cssHeight = Math.max(1, Math.round(cssHeight));
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    this.effectiveDpr = Math.min(rawDpr, dprCap);

    if (this.app) {
      this.app.renderer.resize(this.cssWidth, this.cssHeight, this.effectiveDpr);
      this.applyStageScale();
    }
  }

  private applyStageScale(): void {
    if (!this.app) return;
    const sx = this.cssWidth / WORLD_W;
    const sy = this.cssHeight / WORLD_H;
    this.app.stage.scale.set(sx, sy);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
    this.backdropLayer?.setQualityTier(tier);
    this.entityLayer?.setQualityTier(tier);
    this.combatVfxLayer?.setQualityTier(tier);
    this.damageTextLayer?.setQualityTier(tier);
  }

  public render(state: RenderState): void {
    if (!this.initialized || !this.app || this.contextLost) return;

    // Apply camera shake strictly to worldContainer (screenContainer stays unshaken)
    this.worldContainer.position.set(state.shakeOffsetX, state.shakeOffsetY);

    this.backdropLayer?.render(state);
    this.entityLayer?.render(state);
    this.combatVfxLayer?.render(state);
    this.damageTextLayer?.render(state);
    this.overlayLayer?.render(state);

    // Synchronous render locked to engine.ts rAF loop
    this.app.renderer.render(this.app.stage);
  }

  public simulateContextLoss(): boolean {
    if (!this.canvas) return false;
    const gl =
      (this.canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (this.canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (!ext) return false;
    ext.loseContext();
    setTimeout(() => {
      try {
        ext.restoreContext();
      } catch {
        // Ignore if disposed
      }
    }, 350);
    return true;
  }

  public getPerfStats(): RendererPerfStats {
    const active =
      (this.entityLayer?.activeSprites ?? 0) +
      (this.combatVfxLayer?.activeSprites ?? 0) +
      (this.damageTextLayer?.activeSprites ?? 0);
    const max =
      (this.entityLayer?.maxSprites ?? 0) +
      (this.combatVfxLayer?.maxSprites ?? 0) +
      (this.damageTextLayer?.maxSprites ?? 0);

    // Batched draw-call estimate across our 15 separated normal/add layers
    let draws = 4; // sky + road shader + rails + squad
    if (this.entityLayer && this.entityLayer.activeSprites > 0) draws += 6;
    if (this.combatVfxLayer && this.combatVfxLayer.activeSprites > 0) draws += 6;
    if (this.damageTextLayer && this.damageTextLayer.activeSprites > 0) draws += 2;

    return {
      mode: 'pixi',
      qualityTier: this.qualityTier,
      effectiveDpr: this.effectiveDpr,
      activePooledSprites: active,
      maxPooledSprites: max,
      textureCount: this.assets.textureCount,
      estimatedDrawCalls: draws,
    };
  }

  public dispose(): void {
    this.initialized = false;
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.onContextLost, false);
      this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored, false);
    }
    this.assets.dispose();
    if (this.app) {
      try {
        this.app.destroy(false, { children: true });
      } catch {
        // Ignore teardown warnings
      }
      this.app = null;
    }
    this.canvas = null;
  }
}
