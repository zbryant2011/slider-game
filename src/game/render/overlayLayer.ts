import { BitmapText, Container, Sprite, Texture } from 'pixi.js';
import type { RenderState } from '../types';
import { ROAD_CENTER, WORLD_H, WORLD_W } from '../config/balance';
import { parseCssHex } from '../config/vfx';
import { FONT_DISPLAY, FONT_MONO, type AssetBank } from './assetBank';

/**
 * Layer 15 (screenContainer, unshaken): Hurt vignette sprite, post-draft sync-grace pulse,
 * callout banners, and node outro transitions.
 */
export class OverlayLayer {
  public readonly container = new Container();

  private readonly hurtVignette: Sprite;
  private readonly graceBar: Sprite;
  private readonly bannerBg: Sprite;
  private readonly bannerTitle: BitmapText;
  private readonly bannerSub: BitmapText;
  private readonly outroOverlay: Sprite;

  private readonly assets: AssetBank;

  constructor(assets: AssetBank) {
    this.assets = assets;
    this.hurtVignette = new Sprite(assets.hurtVignette);
    this.hurtVignette.width = WORLD_W;
    this.hurtVignette.height = WORLD_H;
    this.hurtVignette.visible = false;
    this.container.addChild(this.hurtVignette);

    this.graceBar = new Sprite(Texture.WHITE);
    this.graceBar.position.set(0, 0);
    this.graceBar.width = WORLD_W;
    this.graceBar.height = 4;
    this.graceBar.tint = 0x38bdf8;
    this.graceBar.visible = false;
    this.container.addChild(this.graceBar);

    this.bannerBg = new Sprite(Texture.WHITE);
    this.bannerBg.anchor.set(0.5);
    this.bannerBg.position.set(ROAD_CENTER, 214);
    this.bannerBg.width = 340;
    this.bannerBg.height = 54;
    this.bannerBg.tint = 0x070512;
    this.bannerBg.alpha = 0.78;
    this.bannerBg.visible = false;
    this.container.addChild(this.bannerBg);

    this.bannerTitle = new BitmapText({
      text: '',
      style: { fontFamily: FONT_DISPLAY, fontSize: 22, fill: 0xffffff, align: 'center' },
    });
    this.bannerTitle.anchor.set(0.5);
    this.bannerTitle.position.set(ROAD_CENTER, 206);
    this.bannerTitle.visible = false;
    this.container.addChild(this.bannerTitle);

    this.bannerSub = new BitmapText({
      text: '',
      style: { fontFamily: FONT_MONO, fontSize: 12, fill: 0xe2e8f0, align: 'center' },
    });
    this.bannerSub.anchor.set(0.5);
    this.bannerSub.position.set(ROAD_CENTER, 226);
    this.bannerSub.visible = false;
    this.container.addChild(this.bannerSub);

    this.outroOverlay = new Sprite(Texture.WHITE);
    this.outroOverlay.width = WORLD_W;
    this.outroOverlay.height = WORLD_H;
    this.outroOverlay.visible = false;
    this.container.addChild(this.outroOverlay);
  }

  public refreshTextures(): void {
    this.hurtVignette.texture = this.assets.hurtVignette;
  }

  public render(state: RenderState): void {
    // 1. Hurt vignette
    if (state.heroHurtFlash > 0.01) {
      this.hurtVignette.visible = true;
      this.hurtVignette.alpha = Math.min(0.85, state.heroHurtFlash * 1.4);
    } else {
      this.hurtVignette.visible = false;
    }

    // 2. Post-draft sync grace pulse
    if (state.graceTimer > 0.01) {
      this.graceBar.visible = true;
      this.graceBar.alpha = 0.45 + 0.35 * Math.sin(state.time * 18);
    } else {
      this.graceBar.visible = false;
    }

    // 3. Callout banner
    if (state.bannerTimer > 0 && state.bannerText) {
      const a = Math.min(1, state.bannerTimer * 2.5);
      this.bannerBg.visible = true;
      this.bannerBg.alpha = 0.72 * a;

      const maxBannerW = WORLD_W - 28;

      this.bannerTitle.visible = true;
      if (this.bannerTitle.text !== state.bannerText) {
        this.bannerTitle.text = state.bannerText;
      }
      this.bannerTitle.scale.set(1);
      if (this.bannerTitle.width > maxBannerW && this.bannerTitle.width > 0) {
        this.bannerTitle.scale.set(maxBannerW / this.bannerTitle.width);
      }
      this.bannerTitle.tint = parseCssHex(state.bannerColor, 0x38bdf8);
      this.bannerTitle.alpha = a;

      if (state.bannerSubtext) {
        this.bannerSub.visible = true;
        if (this.bannerSub.text !== state.bannerSubtext) {
          this.bannerSub.text = state.bannerSubtext;
        }
        this.bannerSub.scale.set(1);
        if (this.bannerSub.width > maxBannerW && this.bannerSub.width > 0) {
          this.bannerSub.scale.set(maxBannerW / this.bannerSub.width);
        }
        this.bannerSub.alpha = a * 0.92;
      } else {
        this.bannerSub.visible = false;
      }
    } else {
      this.bannerBg.visible = false;
      this.bannerTitle.visible = false;
      this.bannerSub.visible = false;
    }

    // 4. Node outro transitions
    if (state.outroKind !== 'none' && state.outroProgress > 0) {
      this.outroOverlay.visible = true;
      if (state.outroKind === 'boss_explode') {
        this.outroOverlay.tint = 0xfff7ed;
        this.outroOverlay.alpha = Math.sin(Math.min(1, state.outroProgress) * Math.PI) * 0.55;
      } else if (state.outroKind === 'defeat_fade') {
        this.outroOverlay.tint = 0x070512;
        this.outroOverlay.alpha = Math.min(0.82, state.outroProgress * 0.82);
      } else {
        this.outroOverlay.tint = 0x22d3ee;
        this.outroOverlay.alpha = Math.min(0.28, state.outroProgress * 0.28);
      }
    } else {
      this.outroOverlay.visible = false;
    }
  }
}
