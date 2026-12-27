import { Container, Sprite, Texture } from 'pixi.js';
import type { BiomeId, RenderState } from '../types';
import { LANE_W, ROAD_CENTER, ROAD_LEFT, ROAD_RIGHT, ROAD_W, WORLD_H, WORLD_W } from '../config/balance';
import { QUALITY_PRESETS } from '../config/vfx';
import type { AssetBank } from './assetBank';
import type { QualityTier } from './types';
import { createRoadGridMesh, syncUniformGroup, type RoadGridMeshBundle } from './shaders';

const BIOME_PALETTES: Record<
  BiomeId,
  {
    index: number;
    deckTop: [number, number, number];
    deckBot: [number, number, number];
    accent: [number, number, number];
    accentHex: number;
    sunHex: number;
    railHex: number;
    deckHex: number;
  }
> = {
  neon_skyway: {
    index: 0,
    deckTop: [0.055, 0.042, 0.135],
    deckBot: [0.068, 0.05, 0.175],
    accent: [0.18, 0.8, 1.0],
    accentHex: 0x22d3ee,
    sunHex: 0xff2bd6,
    railHex: 0x38bdf8,
    deckHex: 0x100c26,
  },
  orbital_causeway: {
    index: 1,
    deckTop: [0.035, 0.088, 0.185],
    deckBot: [0.048, 0.115, 0.225],
    accent: [0.22, 0.9, 0.85],
    accentHex: 0x2dd4bf,
    sunHex: 0x38bdf8,
    railHex: 0x38e8ff,
    deckHex: 0x0b1a34,
  },
  solar_vault: {
    index: 2,
    deckTop: [0.085, 0.045, 0.135],
    deckBot: [0.11, 0.06, 0.165],
    accent: [1.0, 0.78, 0.25],
    accentHex: 0xfbbf24,
    sunHex: 0xff7b00,
    railHex: 0xfbbf24,
    deckHex: 0x120c22,
  },
};

const ROAD_TOP_Y = 76;
const ROAD_HEIGHT = WORLD_H - ROAD_TOP_Y;

/**
 * Layer 1: Cached per-biome sky/horizon texture, RoadGridShader (with battery fallback),
 * animated horizon sun/orbital/Dyson glow, and glowing guardrails.
 */
export class BackdropLayer {
  public readonly container = new Container();

  private readonly skySprite: Sprite;
  private readonly horizonGlow: Sprite;
  private readonly roadShaderBundle: RoadGridMeshBundle | null;
  private readonly roadFallbackDeck: Sprite;
  private readonly fallbackLaneDividers: Sprite[] = [];
  private readonly fallbackRibs: Sprite[] = [];
  private readonly leftRail: Sprite;
  private readonly rightRail: Sprite;
  private readonly leftRailGlow: Sprite;
  private readonly rightRailGlow: Sprite;
  private readonly hordeLaneTint: Sprite;

  private lastBiome: BiomeId | null = null;
  private qualityTier: QualityTier = 'high';

  private readonly assets: AssetBank;

  constructor(assets: AssetBank) {
    this.assets = assets;
    // Sky backdrop
    this.skySprite = new Sprite(Texture.WHITE);
    this.skySprite.width = WORLD_W;
    this.skySprite.height = WORLD_H;
    this.container.addChild(this.skySprite);

    // Animated horizon sun / orbital / Dyson bloom
    this.horizonGlow = new Sprite(assets.get('vfx_glow_soft'));
    this.horizonGlow.anchor.set(0.5);
    this.horizonGlow.position.set(ROAD_CENTER, 76);
    this.horizonGlow.blendMode = 'add';
    this.container.addChild(this.horizonGlow);

    // Fallback dark deck (used when battery disables RoadGridShader)
    this.roadFallbackDeck = new Sprite(Texture.WHITE);
    this.roadFallbackDeck.position.set(ROAD_LEFT, ROAD_TOP_Y);
    this.roadFallbackDeck.width = ROAD_W;
    this.roadFallbackDeck.height = ROAD_HEIGHT;
    this.container.addChild(this.roadFallbackDeck);

    // Fallback scrolling ribs (8 horizontal lines) + 2 lane dividers
    for (let i = 0; i < 8; i++) {
      const rib = new Sprite(Texture.WHITE);
      rib.position.set(ROAD_LEFT, ROAD_TOP_Y);
      rib.width = ROAD_W;
      rib.height = 1.5;
      rib.alpha = 0.09;
      this.container.addChild(rib);
      this.fallbackRibs.push(rib);
    }
    for (let l = 1; l <= 2; l++) {
      const div = new Sprite(Texture.WHITE);
      div.position.set(ROAD_LEFT + l * LANE_W - 0.75, ROAD_TOP_Y);
      div.width = 1.5;
      div.height = ROAD_HEIGHT;
      div.alpha = 0.11;
      this.container.addChild(div);
      this.fallbackLaneDividers.push(div);
    }

    // Shader 1: RoadGridShader (1 quad)
    this.roadShaderBundle = createRoadGridMesh(ROAD_W, ROAD_HEIGHT);
    if (this.roadShaderBundle) {
      this.roadShaderBundle.mesh.position.set(ROAD_LEFT, ROAD_TOP_Y);
      this.container.addChild(this.roadShaderBundle.mesh);
    }

    // Subtle horde lane indicator strip
    this.hordeLaneTint = new Sprite(Texture.WHITE);
    this.hordeLaneTint.visible = false;
    this.hordeLaneTint.alpha = 0.06;
    this.hordeLaneTint.tint = 0xff2b55;
    this.container.addChild(this.hordeLaneTint);

    // Guardrails (solid core + additive neon edge glow)
    this.leftRail = new Sprite(Texture.WHITE);
    this.leftRail.position.set(ROAD_LEFT - 4, ROAD_TOP_Y);
    this.leftRail.width = 4;
    this.leftRail.height = ROAD_HEIGHT;
    this.container.addChild(this.leftRail);

    this.rightRail = new Sprite(Texture.WHITE);
    this.rightRail.position.set(ROAD_RIGHT, ROAD_TOP_Y);
    this.rightRail.width = 4;
    this.rightRail.height = ROAD_HEIGHT;
    this.container.addChild(this.rightRail);

    this.leftRailGlow = new Sprite(Texture.WHITE);
    this.leftRailGlow.position.set(ROAD_LEFT - 8, ROAD_TOP_Y);
    this.leftRailGlow.width = 10;
    this.leftRailGlow.height = ROAD_HEIGHT;
    this.leftRailGlow.blendMode = 'add';
    this.leftRailGlow.alpha = 0.28;
    this.container.addChild(this.leftRailGlow);

    this.rightRailGlow = new Sprite(Texture.WHITE);
    this.rightRailGlow.position.set(ROAD_RIGHT - 2, ROAD_TOP_Y);
    this.rightRailGlow.width = 10;
    this.rightRailGlow.height = ROAD_HEIGHT;
    this.rightRailGlow.blendMode = 'add';
    this.rightRailGlow.alpha = 0.28;
    this.container.addChild(this.rightRailGlow);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  public refreshTextures(): void {
    this.horizonGlow.texture = this.assets.get('vfx_glow_soft');
    this.lastBiome = null;
  }

  public render(state: RenderState): void {
    const pal = BIOME_PALETTES[state.biomeId] ?? BIOME_PALETTES.neon_skyway;
    if (this.lastBiome !== state.biomeId) {
      this.lastBiome = state.biomeId;
      const bg = this.assets.biomeBackdrops.get(state.biomeId);
      if (bg) this.skySprite.texture = bg;
      this.horizonGlow.tint = pal.sunHex;
      this.roadFallbackDeck.tint = pal.deckHex;
      this.leftRail.tint = pal.railHex;
      this.rightRail.tint = pal.railHex;
      this.leftRailGlow.tint = pal.accentHex;
      this.rightRailGlow.tint = pal.accentHex;
      for (const rib of this.fallbackRibs) rib.tint = pal.accentHex;
      for (const div of this.fallbackLaneDividers) div.tint = pal.accentHex;
    }

    // Horizon sun pulse
    const pulse = 0.86 + 0.14 * state.horizonPulse;
    this.horizonGlow.width = 240 * pulse;
    this.horizonGlow.height = 128 * pulse;
    this.horizonGlow.alpha = 0.42 + 0.18 * state.horizonPulse;

    const useRoadShader =
      this.roadShaderBundle !== null && QUALITY_PRESETS[this.qualityTier].enableRoadShader;

    if (this.roadShaderBundle) {
      this.roadShaderBundle.mesh.visible = useRoadShader;
    }
    this.roadFallbackDeck.visible = !useRoadShader;
    for (const div of this.fallbackLaneDividers) div.visible = !useRoadShader;

    if (useRoadShader && this.roadShaderBundle) {
      const u = this.roadShaderBundle.uniforms;
      u.uTime = state.time;
      u.uScroll = state.roadScroll;
      u.uBiome = pal.index;
      u.uDeckTop[0] = pal.deckTop[0];
      u.uDeckTop[1] = pal.deckTop[1];
      u.uDeckTop[2] = pal.deckTop[2];
      u.uDeckBot[0] = pal.deckBot[0];
      u.uDeckBot[1] = pal.deckBot[1];
      u.uDeckBot[2] = pal.deckBot[2];
      u.uAccent[0] = pal.accent[0];
      u.uAccent[1] = pal.accent[1];
      u.uAccent[2] = pal.accent[2];
      syncUniformGroup(this.roadShaderBundle.mesh.shader, 'roadUniforms', u);
      for (const rib of this.fallbackRibs) rib.visible = false;
    } else {
      const spacing = ROAD_HEIGHT / this.fallbackRibs.length;
      const offset = (state.roadScroll * 1.1) % spacing;
      for (let i = 0; i < this.fallbackRibs.length; i++) {
        const rib = this.fallbackRibs[i];
        rib.visible = true;
        rib.y = ROAD_TOP_Y + ((i * spacing + offset) % ROAD_HEIGHT);
      }
    }

    // Subtle horde lane highlight
    if (state.hordeLane !== null) {
      this.hordeLaneTint.visible = true;
      this.hordeLaneTint.position.set(ROAD_LEFT + state.hordeLane * LANE_W, ROAD_TOP_Y);
      this.hordeLaneTint.width = LANE_W;
      this.hordeLaneTint.height = ROAD_HEIGHT;
    } else {
      this.hordeLaneTint.visible = false;
    }
  }
}
