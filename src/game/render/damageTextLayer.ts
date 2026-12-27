import { Container } from 'pixi.js';
import type { RenderState } from '../types';
import { parseCssHex, POOL_CAPS, QUALITY_PRESETS } from '../config/vfx';
import { FONT_DISPLAY, FONT_MONO, type AssetBank } from './assetBank';
import { BitmapTextPool, SpritePool } from './spritePools';
import type { QualityTier } from './types';

/**
 * Layer 14: Pooled BitmapText damage numbers & floating callouts with
 * additive vfx_glow_soft overcrit backing (zero shadowBlur, zero strokeText).
 */
export class DamageTextLayer {
  public readonly container = new Container();
  private readonly glowContainer = new Container();
  private readonly textContainer = new Container();

  private readonly overcritGlowPool: SpritePool;
  private readonly displayPool: BitmapTextPool;
  private readonly monoTagPool: BitmapTextPool;
  private qualityTier: QualityTier = 'high';

  private readonly assets: AssetBank;

  constructor(assets: AssetBank) {
    this.assets = assets;
    this.container.addChild(this.glowContainer, this.textContainer);
    this.overcritGlowPool = new SpritePool(
      this.glowContainer,
      POOL_CAPS.dmgOvercritGlows,
      assets.get('vfx_glow_soft'),
      'add'
    );
    this.displayPool = new BitmapTextPool(this.textContainer, POOL_CAPS.dmgTexts, FONT_DISPLAY, 24);
    this.monoTagPool = new BitmapTextPool(this.textContainer, POOL_CAPS.dmgOvercritGlows, FONT_MONO, 11);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  public get activeSprites(): number {
    return this.overcritGlowPool.activeCount + this.displayPool.activeCount + this.monoTagPool.activeCount;
  }

  public get maxSprites(): number {
    return this.overcritGlowPool.capacity + this.displayPool.capacity + this.monoTagPool.capacity;
  }

  public render(state: RenderState): void {
    this.overcritGlowPool.beginFrame();
    this.displayPool.beginFrame();
    this.monoTagPool.beginFrame();

    const cap = QUALITY_PRESETS[this.qualityTier].damageNumberCap;
    const list = state.dmgNumbers;
    const glowTex = this.assets.get('vfx_glow_soft');

    let shown = 0;
    for (let i = 0; i < list.length; i++) {
      const d = list[i];
      // Always render crits, overcrits, and combo banners even if normal count hits cap
      if (shown >= cap && d.critTier === 0 && !d.isBanner) continue;
      shown++;

      const ratio = d.maxLife > 0 ? Math.max(0, d.life / d.maxLife) : 0;
      const pop = ratio > 0.78 ? 1 + (1 - ratio) * 1.15 : 1;
      const alpha = Math.min(1, ratio * 2.1);

      const tintHex = parseCssHex(d.color, 0xf8fafc);

      // Overcrit or Banner additive backing glow (replaces legacy ctx.shadowBlur!)
      if (d.critTier === 2 || d.isBanner) {
        const g = this.overcritGlowPool.next(glowTex);
        if (g) {
          g.position.set(d.x, d.y);
          const sz = d.critTier === 2 ? 78 * d.scale : 92 * d.scale;
          g.width = sz;
          g.height = sz * 0.56;
          g.tint = d.accentColor ? parseCssHex(d.accentColor, 0xff2bd6) : tintHex;
          g.alpha = alpha * (d.critTier === 2 ? 0.62 : 0.42);
        }
      }

      const bt = this.displayPool.next(d.text);
      if (bt) {
        bt.position.set(d.x, d.y);
        const s = (d.isBanner ? 0.68 : 0.62) * d.scale * pop;
        bt.scale.set(s);
        bt.tint = tintHex;
        bt.alpha = alpha;
      }

      if (d.critTier === 2 && !d.isBanner) {
        const tag = this.monoTagPool.next('OVERCRIT!');
        if (tag) {
          tag.position.set(d.x, d.y - 16 * d.scale);
          tag.scale.set(0.76 * pop);
          tag.tint = 0xff2bd6;
          tag.alpha = alpha;
        }
      }
    }

    this.overcritGlowPool.endFrame();
    this.displayPool.endFrame();
    this.monoTagPool.endFrame();
  }
}
