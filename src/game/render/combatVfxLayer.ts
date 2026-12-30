import { Container, Sprite, Texture } from 'pixi.js';
import type { RenderState } from '../types';
import { PLAYER_Y, ROAD_LEFT, ROAD_W, WORLD_H } from '../config/balance';
import {
  blendHexTowardWhite,
  COMBO_VFX_PROFILES,
  ELEMENT_VFX_PROFILES,
  parseCssHex,
  POOL_CAPS,
  QUALITY_PRESETS,
  WEAPON_VFX_PROFILES,
} from '../config/vfx';
import type { AssetBank } from './assetBank';
import { SpritePool } from './spritePools';
import type { QualityTier } from './types';
import { createDysonSweepMesh, syncUniformGroup, type DysonSweepMeshBundle } from './shaders';

/**
 * Layers 9–13 (Batch-separated normal & additive containers):
 * - bulletGlowLayer (add): halos, rail wakes, disc ribbons/ghost rings, rocket flames
 * - bulletCoreLayer (normal): weapon projectile core sprites with Core-vs-Rim tinting
 * - beamLayer (add): active Sniper/Orbital/Prism/Boss beams + DysonSweepShader curtain
 * - vfxNormalLayer (normal): smoke puffs, ice shards, acid drops
 * - vfxAdditiveLayer (add): muzzle flashes, crit/overcrit star flares, rings, zaps, sparks, 4 Signature Combos
 */
export class CombatVfxLayer {
  public readonly bulletGlowLayer = new Container();
  public readonly bulletCoreLayer = new Container();
  public readonly beamLayer = new Container();
  public readonly vfxNormalLayer = new Container();
  public readonly vfxAdditiveLayer = new Container();

  private readonly bulletGlowPool: SpritePool;
  private readonly bulletTrailPool: SpritePool;
  private readonly bulletCorePool: SpritePool;
  private readonly bulletArcCorePool: SpritePool;
  private readonly beamPool: SpritePool;
  private readonly particleNormPool: SpritePool;
  private readonly particleAddPool: SpritePool;
  private readonly ringPool: SpritePool;
  private readonly zapPool: SpritePool;
  private readonly muzzlePool: SpritePool;
  private readonly critFlarePool: SpritePool;
  private readonly comboBurstPool: SpritePool;

  private readonly dysonShaderBundle: DysonSweepMeshBundle | null;
  private readonly dysonFallbackCurtain: Sprite;
  private qualityTier: QualityTier = 'high';
  private pulseBarrelToggle = 0;
  private lastMuzzleTimer = 0;

  private readonly assets: AssetBank;

  constructor(assets: AssetBank) {
    this.assets = assets;
    const glowTex = assets.get('vfx_glow_soft');
    this.bulletGlowPool = new SpritePool(this.bulletGlowLayer, POOL_CAPS.bulletGlows, glowTex, 'add');
    this.bulletTrailPool = new SpritePool(this.bulletGlowLayer, POOL_CAPS.bulletTrails, glowTex, 'add');
    this.bulletCorePool = new SpritePool(this.bulletCoreLayer, POOL_CAPS.bulletCores, Texture.WHITE, 'normal');
    this.bulletArcCorePool = new SpritePool(this.bulletGlowLayer, 96, glowTex, 'add');
    this.beamPool = new SpritePool(this.beamLayer, 48, Texture.WHITE, 'add');
    this.particleNormPool = new SpritePool(this.vfxNormalLayer, POOL_CAPS.particlesNorm, Texture.WHITE, 'normal');
    this.particleAddPool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.particlesAdd, glowTex, 'add');
    this.ringPool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.rings, assets.get('vfx_ring_crisp'), 'add');
    this.zapPool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.zaps, assets.get('vfx_zap_seg'), 'add');
    this.muzzlePool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.muzzleFlashes, glowTex, 'add');
    this.critFlarePool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.bulletCritFlares, assets.get('vfx_star_flare'), 'add');
    this.comboBurstPool = new SpritePool(this.vfxAdditiveLayer, POOL_CAPS.comboBursts * 3, glowTex, 'add');

    // Shader 3: DysonSweepShader (1 quad active only when dysonSweepTimer > 0)
    this.dysonShaderBundle = createDysonSweepMesh(ROAD_W, 130);
    if (this.dysonShaderBundle) {
      this.dysonShaderBundle.mesh.visible = false;
      this.beamLayer.addChild(this.dysonShaderBundle.mesh);
    }

    this.dysonFallbackCurtain = new Sprite(Texture.WHITE);
    this.dysonFallbackCurtain.blendMode = 'add';
    this.dysonFallbackCurtain.tint = 0xfbbf24;
    this.dysonFallbackCurtain.visible = false;
    this.beamLayer.addChild(this.dysonFallbackCurtain);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  public get activeSprites(): number {
    return (
      this.bulletGlowPool.activeCount +
      this.bulletTrailPool.activeCount +
      this.bulletCorePool.activeCount +
      this.bulletArcCorePool.activeCount +
      this.beamPool.activeCount +
      this.particleNormPool.activeCount +
      this.particleAddPool.activeCount +
      this.ringPool.activeCount +
      this.zapPool.activeCount +
      this.muzzlePool.activeCount +
      this.critFlarePool.activeCount +
      this.comboBurstPool.activeCount
    );
  }

  public get maxSprites(): number {
    return (
      this.bulletGlowPool.capacity +
      this.bulletTrailPool.capacity +
      this.bulletCorePool.capacity +
      this.bulletArcCorePool.capacity +
      this.beamPool.capacity +
      this.particleNormPool.capacity +
      this.particleAddPool.capacity +
      this.ringPool.capacity +
      this.zapPool.capacity +
      this.muzzlePool.capacity +
      this.critFlarePool.capacity +
      this.comboBurstPool.capacity
    );
  }

  public render(state: RenderState): void {
    this.bulletGlowPool.beginFrame();
    this.bulletTrailPool.beginFrame();
    this.bulletCorePool.beginFrame();
    this.bulletArcCorePool.beginFrame();
    this.beamPool.beginFrame();
    this.particleNormPool.beginFrame();
    this.particleAddPool.beginFrame();
    this.ringPool.beginFrame();
    this.zapPool.beginFrame();
    this.muzzlePool.beginFrame();
    this.critFlarePool.beginFrame();
    this.comboBurstPool.beginFrame();

    const preset = QUALITY_PRESETS[this.qualityTier];

    this.renderMuzzleFlashes(state);
    this.renderBullets(state, preset.trailDensity);
    this.renderActiveBeams(state, preset.enableDysonShader);
    this.renderRings(state);
    this.renderZaps(state);
    this.renderParticles(state, preset.particleBudget);
    this.renderComboBursts(state);

    this.bulletGlowPool.endFrame();
    this.bulletTrailPool.endFrame();
    this.bulletCorePool.endFrame();
    this.bulletArcCorePool.endFrame();
    this.beamPool.endFrame();
    this.particleNormPool.endFrame();
    this.particleAddPool.endFrame();
    this.ringPool.endFrame();
    this.zapPool.endFrame();
    this.muzzlePool.endFrame();
    this.critFlarePool.endFrame();
    this.comboBurstPool.endFrame();
  }

  private renderMuzzleFlashes(state: RenderState): void {
    // Alternate L/R barrel offset on fresh pulse shots
    if (state.muzzleFlashTimer > this.lastMuzzleTimer + 0.01) {
      this.pulseBarrelToggle ^= 1;
    }
    this.lastMuzzleTimer = state.muzzleFlashTimer;

    if (state.muzzleFlashTimer > 0.005) {
      const profile = WEAPON_VFX_PROFILES[state.weapon.archetype];
      const tex = this.assets.get(profile.muzzleSprite);
      const m = this.muzzlePool.next(tex);
      if (m) {
        const ratio = Math.min(1, state.muzzleFlashTimer / Math.max(0.04, profile.muzzleDuration));
        const elemHex = state.weapon.element
          ? ELEMENT_VFX_PROFILES[state.weapon.element].primaryHex
          : profile.baseTint;
        const barrelOffset =
          state.weapon.archetype === 'pulse_repeater'
            ? this.pulseBarrelToggle === 0
              ? -5
              : 5
            : 0;
        const spoolBoost =
          state.weapon.archetype === 'pulse_repeater' && state.spoolRatio > 0.6 ? 1.3 : 1.0;

        m.anchor.set(0.5, 0.85);
        m.position.set(state.playerX + barrelOffset, PLAYER_Y - 22);
        m.rotation = state.playerBankAngle * 0.4;
        const s = (0.46 + 0.22 * ratio) * spoolBoost;
        m.scale.set(s);
        m.tint = spoolBoost > 1.0 ? 0xffffff : elemHex;
        m.alpha = Math.min(1, ratio * 1.25);
      }
    }

    // Wingman muzzle flashes
    const wingOffsets = [-42, 42];
    for (let i = 0; i < state.wingmen.length; i++) {
      const w = state.wingmen[i];
      if (w.muzzleFlash <= 0.005) continue;
      const m = this.muzzlePool.next(this.assets.get('muzzle_pulse'));
      if (m) {
        const ox = w.side === 'left' ? wingOffsets[0] : wingOffsets[1];
        m.anchor.set(0.5, 0.85);
        m.position.set(state.playerX + ox, PLAYER_Y + 4);
        m.rotation = 0;
        m.scale.set(0.36);
        m.tint = 0xfde047;
        m.alpha = Math.min(1, w.muzzleFlash * 10);
      }
    }
  }

  private renderBullets(state: RenderState, trailDensity: number): void {
    const glowTex = this.assets.get('vfx_glow_soft');
    const starTex = this.assets.get('vfx_star_flare');
    const zapTex = this.assets.get('vfx_zap_seg');
    const flameTex = this.assets.get('vfx_flame_tongue');

    const bullets = state.bullets;
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      if (!b.active) continue;

      const profile = WEAPON_VFX_PROFILES[b.archetype] ?? WEAPON_VFX_PROFILES.pulse_repeater;
      const visualElem = b.visualElement ?? b.element;
      const elemProfile = visualElem ? ELEMENT_VFX_PROFILES[visualElem] : null;
      const isTrooper = b.source === 'trooper';
      const isVeteran = b.source === 'veteran';

      // Heading angle (sprites point UP = -Y, so angle 0 = (0, -1))
      const angle = Math.atan2(b.vy, b.vx) + Math.PI * 0.5;

      // Allied Fire Stratification — troopers & veterans inherit the hero gun's silhouette & element!
      let scaleMult = 1.0;
      let coreAlpha = 1.0;
      let drawGlow = true;
      let drawTrail = trailDensity > 0;

      if (isTrooper) {
        scaleMult = 0.68;
        coreAlpha = 0.74;
        drawGlow = Boolean(elemProfile);
        drawTrail = false;
      } else if (isVeteran) {
        scaleMult = 0.86;
        coreAlpha = 0.9;
        drawGlow = true;
        drawTrail = trailDensity >= 0.55;
      } else {
        if (b.critTier === 1) scaleMult = 1.12;
        else if (b.critTier === 2) scaleMult = 1.22;
      }

      // Ricochet Disc stack escalation (0 -> 3)
      const bounceStacks = b.archetype === 'ricochet_disc' ? Math.min(3, b.bounceStacks ?? 0) : 0;
      if (bounceStacks > 0) {
        scaleMult *= 1 + bounceStacks * 0.08;
      }

      // Core-vs-Rim Elemental Tinting (Section 4.4 — NEVER suppressed by crits!)
      let coreTint: number;
      let glowTint: number;
      if (bounceStacks >= 3) {
        coreTint = 0xfef08a;
        glowTint = 0xfef08a;
      } else if (elemProfile) {
        // Preserve archetype silhouette with full elemental rim/glow for Hero, Veterans, and Troopers
        coreTint =
          b.archetype === 'gyro_rocket_pod'
            ? 0xffffff
            : blendHexTowardWhite(profile.baseTint, isVeteran ? 0.8 : 0.7);
        glowTint = elemProfile.primaryHex;
      } else if (isVeteran) {
        coreTint =
          b.archetype === 'gyro_rocket_pod'
            ? 0xffffff
            : blendHexTowardWhite(profile.baseTint, 0.45);
        glowTint = profile.baseTint;
      } else {
        coreTint = b.archetype === 'gyro_rocket_pod' ? 0xffffff : profile.baseTint;
        glowTint = profile.baseTint;
      }

      // Redline close-range boost (y > 380)
      const closeRangeBoost =
        b.archetype === 'prism_scattergun' && b.y > 380 && !isTrooper ? 1.25 : 1.0;

      // 1. Core sprite
      const coreTex = this.assets.get(profile.coreSprite);
      const coreSprite =
        profile.coreBlend === 'add'
          ? this.bulletArcCorePool.next(coreTex)
          : this.bulletCorePool.next(coreTex);

      if (coreSprite) {
        coreSprite.anchor.set(0.5);
        coreSprite.position.set(b.x, b.y);
        if (b.archetype === 'ricochet_disc') {
          coreSprite.rotation = state.time * 22 + (b.poolIndex ?? i);
        } else if (b.archetype === 'prism_scattergun') {
          coreSprite.rotation = angle + Math.sin(state.time * 10 + i) * 0.35;
        } else if (b.archetype === 'arc_coil') {
          coreSprite.rotation = state.time * 6 + i;
        } else {
          coreSprite.rotation = angle;
        }
        coreSprite.scale.set(
          profile.spriteScaleX * scaleMult,
          profile.spriteScaleY * scaleMult
        );
        coreSprite.tint = coreTint;
        coreSprite.alpha = coreAlpha;
      }

      // 2. Additive outer glow halo
      if (drawGlow) {
        const g = this.bulletGlowPool.next(glowTex);
        if (g) {
          g.anchor.set(0.5);
          g.position.set(b.x, b.y);
          g.rotation = angle;
          const gScale = (isTrooper ? 0.72 : isVeteran ? 0.85 : 1.0) * scaleMult * closeRangeBoost;
          g.scale.set(profile.glowScaleX * gScale, profile.glowScaleY * gScale);
          g.tint = glowTint;
          g.alpha = isTrooper ? 0.3 : isVeteran ? (elemProfile ? 0.46 : 0.32) : elemProfile ? 0.62 : 0.44;
        }
      }

      // 3. Archetype-specific trails (respecting trailDensity)
      if (drawTrail && (trailDensity >= 0.99 || (i % (trailDensity >= 0.55 ? 2 : 3) === 0))) {
        const speed = Math.hypot(b.vx, b.vy) || 1;
        const nx = b.vx / speed;
        const ny = b.vy / speed;

        if (profile.trailMode === 'rail_wake') {
          // Persistent-looking fading vertical laser wake behind Volt Rail-Lance
          const wake = this.bulletTrailPool.next(Texture.WHITE);
          if (wake) {
            wake.anchor.set(0.5, 0);
            wake.position.set(b.x, b.y);
            wake.rotation = angle;
            wake.width = 4.5 * scaleMult;
            wake.height = 64 * scaleMult;
            wake.tint = glowTint;
            wake.alpha = 0.52;
          }
        } else if (profile.trailMode === 'smoke_flame') {
          // Flickering thruster flame cone behind Gyro-Rocket
          const fl = this.bulletTrailPool.next(flameTex);
          if (fl) {
            fl.anchor.set(0.5, 0.2);
            fl.position.set(b.x - nx * 14, b.y - ny * 14);
            fl.rotation = angle + Math.PI;
            const flick = 0.3 + 0.14 * Math.sin(state.time * 48 + i);
            fl.scale.set(flick, flick * 1.25);
            fl.tint = elemProfile ? elemProfile.primaryHex : 0xfbbf24;
            fl.alpha = 0.86;
          }
        } else if (profile.trailMode === 'disc_ribbon' && bounceStacks > 0) {
          // Stack-escalating ghost rings behind bounced Ricochet Discs
          for (let s = 1; s <= bounceStacks; s++) {
            const ghost = this.bulletTrailPool.next(coreTex);
            if (!ghost) break;
            const dist = s * 15;
            ghost.anchor.set(0.5);
            ghost.position.set(b.x - nx * dist, b.y - ny * dist);
            ghost.rotation = state.time * 22 - s * 0.5;
            ghost.scale.set(profile.spriteScaleX * scaleMult * (1 - s * 0.14));
            ghost.tint = bounceStacks >= 3 ? 0xfef08a : glowTint;
            ghost.alpha = 0.42 - s * 0.1;
          }
        } else if (profile.trailMode === 'zap_tail') {
          // Jittering electric tail behind Arc Coil orb
          const z = this.bulletTrailPool.next(zapTex);
          if (z) {
            z.anchor.set(0.5, 0);
            z.position.set(b.x, b.y);
            const jitter = Math.sin(Math.floor(state.time * 25) * 3.1 + i) * 0.22;
            z.rotation = angle + jitter;
            z.width = 12;
            z.height = 34;
            z.tint = elemProfile ? elemProfile.primaryHex : 0xc084fc;
            z.alpha = 0.72;
          }
        }
      }

      // 4. Crit & Overcrit tip star flares (Section 4.4)
      if (!isTrooper && !isVeteran && b.critTier >= 1) {
        const f1 = this.critFlarePool.next(starTex);
        if (f1) {
          f1.anchor.set(0.5);
          f1.position.set(b.x, b.y - 6);
          f1.rotation = state.time * 6 + i;
          const sz = b.critTier === 2 ? 22 : 14;
          f1.width = sz;
          f1.height = sz;
          f1.tint = b.critTier === 2 ? 0xff2bd6 : 0xfde047;
          f1.alpha = 0.92;
        }
        if (b.critTier === 2) {
          const f2 = this.critFlarePool.next(starTex);
          if (f2) {
            f2.anchor.set(0.5);
            f2.position.set(b.x, b.y - 6);
            f2.rotation = -state.time * 8 + i;
            f2.width = 12;
            f2.height = 12;
            f2.tint = 0xff7b00;
            f2.alpha = 0.96;
          }
        }
      }
    }
  }

  private renderActiveBeams(state: RenderState, enableDysonShader: boolean): void {
    // 1. Firing Sniper Beams
    for (let i = 0; i < state.sniperBeams.length; i++) {
      const sb = state.sniperBeams[i];
      if (sb.phase !== 'fire') continue;
      this.drawBeamStrip(sb.x, sb.y, sb.x, WORLD_H, sb.width * 1.4, 0xff2b55, 0.78);
      this.drawBeamStrip(sb.x, sb.y, sb.x, WORLD_H, sb.width * 0.5, 0xffffff, 0.95);
    }

    // 2. Impacting Orbital Strikes
    for (let i = 0; i < state.orbitalStrikes.length; i++) {
      const os = state.orbitalStrikes[i];
      if (os.phase !== 'impact') continue;
      this.drawBeamStrip(os.x, 0, os.x, os.y, os.radius * 1.25, 0x38bdf8, 0.7);
      this.drawBeamStrip(os.x, 0, os.x, os.y, os.radius * 0.42, 0xffffff, 0.95);
    }

    // 3. Firing Solar Prism Rays
    for (let i = 0; i < state.prismRays.length; i++) {
      const pr = state.prismRays[i];
      if (pr.phase !== 'fire') continue;
      const x2 = pr.x + Math.sin(pr.angle) * pr.length;
      const y2 = pr.y + Math.cos(pr.angle) * pr.length;
      this.drawBeamStrip(pr.x, pr.y, x2, y2, pr.width * 1.35, 0xfbbf24, 0.78);
      this.drawBeamStrip(pr.x, pr.y, x2, y2, pr.width * 0.45, 0xfff7ed, 0.96);
    }

    // 3b. Firing Mini-Boss Sweeping Lasers
    for (let i = 0; i < state.enemyLasers.length; i++) {
      const el = state.enemyLasers[i];
      if (el.phase !== 'fire') continue;
      this.drawBeamStrip(el.x, el.y, el.x, WORLD_H, el.width * 1.28, parseCssHex(el.color, 0xf43f5e), 0.8);
      this.drawBeamStrip(el.x, el.y, el.x, WORLD_H, el.width * 0.44, parseCssHex(el.accentColor, 0xfef08a), 0.96);
    }

    // 4. Firing Boss Lasers (tinted per Act Boss)
    if (state.boss && !state.boss.defeated) {
      const outerTint =
        state.boss.kind === 'aegis_carrier'
          ? 0x38bdf8
          : state.boss.kind === 'helios_zero'
            ? 0xfbbf24
            : 0xff2b55;
      const innerTint =
        state.boss.kind === 'aegis_carrier'
          ? 0xe0f2fe
          : state.boss.kind === 'helios_zero'
            ? 0xfef9c3
            : 0xfff7ed;
      const lasers = [state.boss.laser, state.boss.secondaryLaser];
      for (const lz of lasers) {
        if (!lz || !lz.active || lz.phase !== 'firing') continue;
        const startY = state.boss.y + state.boss.h * 0.35;
        this.drawBeamStrip(lz.laneX, startY, lz.laneX, WORLD_H, lz.width * 1.25, outerTint, 0.8);
        this.drawBeamStrip(lz.laneX, startY, lz.laneX, WORLD_H, lz.width * 0.42, innerTint, 0.98);
      }
    }

    // 5. Dyson Solar Sweep Curtain (Shader 3)
    if (state.dysonSweepTimer > 0 && state.dysonSweepMax > 0) {
      const progress = 1 - Math.max(0, state.dysonSweepTimer / state.dysonSweepMax);
      const sweepY = 120 + progress * (WORLD_H - 120);
      const alpha = Math.sin(Math.min(1, progress) * Math.PI) * 0.95;

      if (this.dysonShaderBundle && enableDysonShader) {
        this.dysonFallbackCurtain.visible = false;
        this.dysonShaderBundle.mesh.visible = true;
        this.dysonShaderBundle.mesh.position.set(ROAD_LEFT, sweepY - 105);
        this.dysonShaderBundle.uniforms.uTime = state.time;
        this.dysonShaderBundle.uniforms.uProgress = progress;
        this.dysonShaderBundle.uniforms.uAlpha = alpha;
        syncUniformGroup(this.dysonShaderBundle.mesh.shader, 'dysonUniforms', this.dysonShaderBundle.uniforms);
      } else {
        if (this.dysonShaderBundle) this.dysonShaderBundle.mesh.visible = false;
        this.dysonFallbackCurtain.visible = true;
        this.dysonFallbackCurtain.position.set(ROAD_LEFT, sweepY - 40);
        this.dysonFallbackCurtain.width = ROAD_W;
        this.dysonFallbackCurtain.height = 48;
        this.dysonFallbackCurtain.alpha = alpha * 0.72;
      }
    } else {
      if (this.dysonShaderBundle) this.dysonShaderBundle.mesh.visible = false;
      this.dysonFallbackCurtain.visible = false;
    }
  }

  private drawBeamStrip(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width: number,
    tint: number,
    alpha: number
  ): void {
    const s = this.beamPool.next(Texture.WHITE);
    if (!s) return;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    s.anchor.set(0.5, 0);
    s.position.set(x1, y1);
    s.rotation = Math.atan2(dy, dx) - Math.PI * 0.5;
    s.width = width;
    s.height = len;
    s.tint = tint;
    s.alpha = alpha;
  }

  private renderRings(state: RenderState): void {
    const ringTex = this.assets.get('vfx_ring_crisp');
    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i];
      const sp = this.ringPool.next(ringTex);
      if (!sp) break;
      const ratio = r.maxLife > 0 ? Math.max(0, r.life / r.maxLife) : 0;
      const diam = Math.max(4, r.radius * 2);
      sp.anchor.set(0.5);
      sp.position.set(r.x, r.y);
      sp.rotation = 0;
      sp.width = diam;
      sp.height = diam;
      sp.tint = parseCssHex(r.color, 0x38bdf8);
      sp.alpha = Math.min(1, ratio * 1.15);
    }
  }

  private renderZaps(state: RenderState): void {
    const zapTex = this.assets.get('vfx_zap_seg');
    for (let i = 0; i < state.zaps.length; i++) {
      const z = state.zaps[i];
      const dx = z.x2 - z.x1;
      const dy = z.y2 - z.y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;
      const ratio = z.maxLife > 0 ? Math.max(0, z.life / z.maxLife) : 0;
      const angle = Math.atan2(dy, dx) - Math.PI * 0.5;
      const tint = parseCssHex(z.color, 0xc084fc);

      // Two-pass chain lightning: wide outer glow + crisp white-gold filament core
      const outer = this.zapPool.next(zapTex);
      if (outer) {
        outer.anchor.set(0.5, 0);
        outer.position.set(z.x1, z.y1);
        outer.rotation = angle;
        outer.width = Math.max(10, z.width * 4.5);
        outer.height = len;
        outer.tint = tint;
        outer.alpha = ratio * 0.85;
      }

      const inner = this.zapPool.next(zapTex);
      if (inner) {
        inner.anchor.set(0.5, 0);
        inner.position.set(z.x1, z.y1);
        inner.rotation = angle;
        inner.width = Math.max(4, z.width * 1.6);
        inner.height = len;
        inner.tint = 0xfef9c3;
        inner.alpha = ratio;
      }
    }
  }

  private renderParticles(state: RenderState, budget: number): void {
    const glowTex = this.assets.get('vfx_glow_soft');
    const smokeTex = this.assets.get('vfx_smoke_puff');
    const iceTex = this.assets.get('vfx_ice_shard');
    const acidTex = this.assets.get('vfx_acid_drop');

    const count = Math.min(state.particles.length, budget);
    for (let i = 0; i < count; i++) {
      const p = state.particles[i];
      const ratio = p.maxLife > 0 ? Math.max(0, p.life / p.maxLife) : 0;
      const tint = parseCssHex(p.color, 0xfde047);

      // Route smoke/ice/acid tones to normal layer, luminous sparks to additive layer
      if (p.color === '#93e5ff' || p.color === '#e0f7ff') {
        const sp = this.particleNormPool.next(iceTex);
        if (sp) {
          sp.anchor.set(0.5);
          sp.position.set(p.x, p.y);
          sp.rotation = state.time * 8 + i;
          const sz = p.size * 3.0;
          sp.width = sz;
          sp.height = sz * 1.4;
          sp.tint = tint;
          sp.alpha = ratio * 0.9;
        }
      } else if (p.color === '#84ff2e' || p.color === '#4ade80') {
        const sp = this.particleNormPool.next(acidTex);
        if (sp) {
          sp.anchor.set(0.5);
          sp.position.set(p.x, p.y);
          sp.rotation = 0;
          const sz = p.size * 2.6;
          sp.width = sz;
          sp.height = sz;
          sp.tint = tint;
          sp.alpha = ratio * 0.9;
        }
      } else if (p.color === '#64748b' || p.color === '#94a3b8' || p.color === '#f8fafc') {
        const sp = this.particleNormPool.next(smokeTex);
        if (sp) {
          sp.anchor.set(0.5);
          sp.position.set(p.x, p.y);
          sp.rotation = i * 0.7;
          const sz = p.size * (2.6 + (1 - ratio) * 2.5);
          sp.width = sz;
          sp.height = sz;
          sp.tint = tint;
          sp.alpha = ratio * 0.55;
        }
      } else {
        const sp = this.particleAddPool.next(glowTex);
        if (sp) {
          sp.anchor.set(0.5);
          sp.position.set(p.x, p.y);
          sp.rotation = 0;
          const sz = p.size * 3.4;
          sp.width = sz;
          sp.height = sz;
          sp.tint = tint;
          sp.alpha = Math.min(1, ratio * 1.25);
        }
      }
    }
  }

  private renderComboBursts(state: RenderState): void {
    const bursts = state.comboBursts;
    if (!bursts || bursts.length === 0) return;

    const glowTex = this.assets.get('vfx_glow_soft');
    const ringTex = this.assets.get('vfx_ring_crisp');

    for (let i = 0; i < bursts.length; i++) {
      const cb = bursts[i];
      const profile = COMBO_VFX_PROFILES[cb.comboId];
      if (!profile) continue;

      const t = cb.maxLife > 0 ? 1 - Math.max(0, cb.life / cb.maxLife) : 1;
      const fade = Math.max(0, 1 - t);

      // 1. Initial flash disc (0.00 - 0.35 normalized time)
      if (t < 0.38) {
        const fl = this.comboBurstPool.next(glowTex);
        if (fl) {
          const ft = 1 - t / 0.38;
          fl.anchor.set(0.5);
          fl.position.set(cb.x, cb.y);
          const sz = cb.radius * (1.2 + t * 1.8);
          fl.width = sz;
          fl.height = sz;
          fl.tint = profile.primaryHex;
          fl.alpha = ft * 0.85;
        }
      }

      // 2. Signature centerpiece mandala/plume sprite
      const center = this.comboBurstPool.next(this.assets.get(profile.centerSprite));
      if (center) {
        center.anchor.set(0.5);
        center.position.set(cb.x, cb.y);
        const scaleCurve = 0.32 + Math.min(1, t * 1.35) * 0.92;
        const diam = cb.radius * 2.1 * scaleCurve;
        center.width = diam;
        center.height = cb.comboId === 'meltdown' ? diam * 1.25 : diam;
        center.rotation = cb.comboId === 'superconduct' ? t * 0.35 : 0;
        center.tint = 0xffffff;
        center.alpha = Math.min(1, fade * 1.35);
      }

      // 3. Delayed secondary inner shockwave ring
      if (t > 0.1) {
        const rt = Math.min(1, (t - 0.1) / 0.9);
        const innerRing = this.comboBurstPool.next(ringTex);
        if (innerRing) {
          innerRing.anchor.set(0.5);
          innerRing.position.set(cb.x, cb.y);
          const diam = cb.radius * 1.85 * rt;
          innerRing.width = diam;
          innerRing.height = diam;
          innerRing.tint = profile.secondaryHex;
          innerRing.alpha = (1 - rt) * 0.9;
        }
      }
    }
  }
}
