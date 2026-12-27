import { BitmapFont, Cache, ImageSource, Spritesheet, Texture, type SpritesheetData } from 'pixi.js';
import type { BiomeId } from '../types';
import { WORLD_H, WORLD_W } from '../config/balance';

import vfxAtlasUrl from '../../assets/vfx/vfx_atlas.png';
import vfxAtlasData from '../../assets/vfx/vfx_atlas.json';
import entitiesAtlasUrl from '../../assets/sprites/entities_atlas.png';
import entitiesAtlasData from '../../assets/sprites/entities_atlas.json';
import bossesAtlasUrl from '../../assets/sprites/bosses_atlas.png';
import bossesAtlasData from '../../assets/sprites/bosses_atlas.json';

export const FONT_DISPLAY = 'LootLaneDisplay';
export const FONT_MONO = 'LootLaneMono';

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Central PixiJS v8 texture & BitmapFont registry:
 * - Parses vfx_atlas, entities_atlas, and bosses_atlas (single-file data-URI safe)
 * - Installs LootLaneDisplay and LootLaneMono BitmapFonts (re-bakes on document.fonts.ready)
 * - Bakes per-biome sky/horizon backdrops, hurt vignette, and ground shadow once at startup
 */
export class AssetBank {
  public readonly textures = new Map<string, Texture>();
  public readonly biomeBackdrops = new Map<BiomeId, Texture>();
  public hurtVignette: Texture = Texture.WHITE;
  public shadowDisc: Texture = Texture.WHITE;

  private sheets: Spritesheet[] = [];
  private proceduralTextures: Texture[] = [];
  private fontsInstalled = false;
  private disposed = false;

  public async init(): Promise<void> {
    this.installBitmapFonts();
    this.rebuildProceduralTextures();

    await Promise.all([
      this.loadSheet(vfxAtlasUrl, vfxAtlasData as unknown as SpritesheetData),
      this.loadSheet(entitiesAtlasUrl, entitiesAtlasData as unknown as SpritesheetData),
      this.loadSheet(bossesAtlasUrl, bossesAtlasData as unknown as SpritesheetData),
    ]);

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!this.disposed) {
          this.installBitmapFonts(true);
        }
      });
    }
  }

  private async loadSheet(imageUrl: string, data: SpritesheetData): Promise<void> {
    try {
      const img = await loadHtmlImage(imageUrl);
      if (this.disposed) return;
      const source = new ImageSource({
        resource: img,
        scaleMode: 'linear',
        autoGenerateMipmaps: false,
      });
      const baseTex = new Texture({ source });
      const sheet = new Spritesheet(baseTex, data);
      await sheet.parse();
      this.sheets.push(sheet);
      for (const [key, tex] of Object.entries(sheet.textures)) {
        this.textures.set(key, tex);
      }
    } catch (err) {
      console.warn('[AssetBank] Failed to load atlas:', imageUrl, err);
    }
  }

  public get(name: string): Texture {
    return this.textures.get(name) ?? Texture.WHITE;
  }

  public has(name: string): boolean {
    return this.textures.has(name);
  }

  public get textureCount(): number {
    return this.textures.size + this.proceduralTextures.length;
  }

  public installBitmapFonts(forceReinstall = false): void {
    if (this.fontsInstalled && !forceReinstall) return;
    if (Cache.has(`${FONT_DISPLAY}-bitmap`)) {
      if (!forceReinstall) {
        this.fontsInstalled = true;
        return;
      }
      try {
        BitmapFont.uninstall(FONT_DISPLAY);
      } catch {
        // Ignore if not previously installed
      }
    }
    if (Cache.has(`${FONT_MONO}-bitmap`)) {
      try {
        BitmapFont.uninstall(FONT_MONO);
      } catch {
        // Ignore if not previously installed
      }
    }

    const displayChars =
      ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~×·★⚠▲▼';
    const monoChars =
      ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~×·▲▼';

    BitmapFont.install({
      name: FONT_DISPLAY,
      style: {
        fontFamily: '"Chakra Petch", system-ui, sans-serif',
        fontWeight: '900',
        fontSize: 32,
        fill: '#ffffff',
        stroke: { color: '#070512', width: 6, join: 'round' },
      },
      chars: displayChars,
      resolution: 2,
      padding: 4,
    });

    BitmapFont.install({
      name: FONT_MONO,
      style: {
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontWeight: '900',
        fontSize: 20,
        fill: '#ffffff',
        stroke: { color: '#070512', width: 4, join: 'round' },
      },
      chars: monoChars,
      resolution: 2,
      padding: 3,
    });

    this.fontsInstalled = true;
  }

  /**
   * Re-bakes procedural Canvas textures (sky/horizon backdrops, hurt vignette, shadow disc).
   * Safe to invoke both at startup and on webglcontextrestored.
   */
  public refreshProceduralTexturesOnRestore(): void {
    for (const tex of this.proceduralTextures) {
      tex.source.update();
    }
  }

  public rebuildProceduralTextures(deferDestroy = false): Texture[] {
    const oldTextures = this.proceduralTextures;
    if (!deferDestroy) {
      for (const tex of oldTextures) {
        tex.destroy(true);
      }
    }
    this.proceduralTextures = [];
    this.biomeBackdrops.clear();

    const biomes: BiomeId[] = ['neon_skyway', 'orbital_causeway', 'solar_vault'];
    for (const biome of biomes) {
      const tex = this.bakeBiomeBackdrop(biome);
      this.biomeBackdrops.set(biome, tex);
      this.proceduralTextures.push(tex);
    }

    this.hurtVignette = this.bakeHurtVignette();
    this.proceduralTextures.push(this.hurtVignette);

    this.shadowDisc = this.bakeShadowDisc();
    this.proceduralTextures.push(this.shadowDisc);
    return deferDestroy ? oldTextures : [];
  }

  private bakeBiomeBackdrop(biome: BiomeId): Texture {
    const c = document.createElement('canvas');
    c.width = WORLD_W;
    c.height = WORLD_H;
    const ctx = c.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    if (biome === 'neon_skyway') {
      grad.addColorStop(0, '#070514');
      grad.addColorStop(0.2, '#140b2e');
      grad.addColorStop(0.32, '#1f103d');
      grad.addColorStop(1, '#090717');
    } else if (biome === 'orbital_causeway') {
      grad.addColorStop(0, '#040a18');
      grad.addColorStop(0.2, '#0a1e3c');
      grad.addColorStop(0.34, '#0f2c52');
      grad.addColorStop(1, '#061124');
    } else {
      grad.addColorStop(0, '#120816');
      grad.addColorStop(0.2, '#28112d');
      grad.addColorStop(0.34, '#3d1c2e');
      grad.addColorStop(1, '#0d0818');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle deterministic starfield in upper sky
    let seed = biome === 'neon_skyway' ? 17 : biome === 'orbital_causeway' ? 41 : 73;
    for (let i = 0; i < 42; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const sx = (seed % 1000) / 1000 * WORLD_W;
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const sy = (seed % 1000) / 1000 * 140;
      const r = 0.7 + (i % 3) * 0.45;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(255, 220, 180, 0.55)' : 'rgba(210, 235, 255, 0.42)';
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant horizon silhouette skyline / orbital ring / vault arches
    ctx.fillStyle =
      biome === 'neon_skyway'
        ? 'rgba(12, 8, 28, 0.85)'
        : biome === 'orbital_causeway'
          ? 'rgba(8, 22, 46, 0.85)'
          : 'rgba(22, 11, 28, 0.85)';
    for (let x = 0; x < WORLD_W; x += 26) {
      const h = 18 + ((x * 37) % 44);
      ctx.fillRect(x, 128 - h, 20, h);
    }

    return Texture.from(c);
  }

  private bakeHurtVignette(): Texture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(128, 128, 52, 128, 128, 148);
    g.addColorStop(0, 'rgba(255, 20, 60, 0)');
    g.addColorStop(0.68, 'rgba(255, 20, 60, 0.16)');
    g.addColorStop(1, 'rgba(255, 20, 60, 0.72)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    return Texture.from(c);
  }

  private bakeShadowDisc(): Texture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 16, 4, 32, 16, 30);
    g.addColorStop(0, 'rgba(5, 3, 14, 0.58)');
    g.addColorStop(0.7, 'rgba(5, 3, 14, 0.25)');
    g.addColorStop(1, 'rgba(5, 3, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 32);
    return Texture.from(c);
  }

  public dispose(): void {
    this.disposed = true;
    for (const tex of this.proceduralTextures) {
      tex.destroy(true);
    }
    this.proceduralTextures = [];
    for (const sheet of this.sheets) {
      sheet.destroy(true);
    }
    this.sheets = [];
    this.textures.clear();
    this.biomeBackdrops.clear();
  }
}
