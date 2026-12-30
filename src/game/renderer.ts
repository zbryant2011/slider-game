import { bumpRarity, isAutoScrapWeapon } from './loot';
import { getActConfig } from './config/acts';
import {
  getLaneCenter,
  getLaneLeft,
  LANE_COUNT,
  LANE_W,
  PLAYER_Y,
  ROAD_CENTER,
  ROAD_LEFT,
  ROAD_RIGHT,
  ROAD_W,
  WORLD_H,
  WORLD_W,
} from './config/balance';
import { DRONE_CONFIGS, WINGMAN_CONFIGS } from './config/classes';
import { ELEMENT_META } from './config/elements';
import { ENEMY_CONFIGS } from './config/encounters';
import { GLITCH_ACCENT_CYAN, GLITCH_COLOR, GLITCH_QUIRKS } from './config/glitch';
import { MANUFACTURER_TABLE, RARITY_TABLE, WEAPON_ARCHETYPES } from './config/weapons';
import type {
  AcidPoolZone,
  BiomeId,
  BossLaserAttack,
  BossPart,
  Bullet,
  DamageNumber,
  DroneSlot,
  EffectRing,
  ElementId,
  Enemy,
  ExplosiveBarrel,
  FlipGate,
  GateKind,
  LaserZap,
  LootCrate,
  LootDrop,
  OrbitalStrike,
  Particle,
  RenderState,
  SectorBoss,
  ShieldBarrier,
  SniperBeam,
  SolarPrismRay,
  SquadDisplayUnit,
  Weapon,
  WeaponArchetypeId,
  WingmanSlot,
} from './types';

const FONT_DISPLAY = '"Chakra Petch", system-ui, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, monospace';
const INK_DARK = '#070512';
const SLIDER_Y = 662;
const DEFENSE_LINE_Y = PLAYER_Y + 34;

const DROP_ELEMENT_SHORT: Record<ElementId, string> = {
  cryo: 'CRYO',
  shock: 'SHK',
  plasma: 'PLS',
  corrosive: 'CORR',
};

export class SynthwaveRenderer {
  public render(ctx: CanvasRenderingContext2D, cw: number, ch: number, state: RenderState): void {
    if (cw <= 0 || ch <= 0) return;

    ctx.save();
    ctx.clearRect(0, 0, cw, ch);
    ctx.scale(cw / WORLD_W, ch / WORLD_H);

    // World space pass (with camera shake)
    ctx.save();
    ctx.translate(state.shakeOffsetX, state.shakeOffsetY);

    this.drawBackdrop(ctx, state);
    this.drawAcidPools(ctx, state);
    this.drawLaneTelegraphs(ctx, state);
    this.drawGatesAndForks(ctx, state);
    if (state.finishGateY !== null) {
      this.drawFinishGate(ctx, state.finishGateY, state.finishGateCrossed, state.time);
    }
    this.drawBarriers(ctx, state);
    this.drawBarrels(ctx, state);
    this.drawCrates(ctx, state);
    this.drawDrops(ctx, state);
    this.drawShieldPylonTethers(ctx, state);
    this.drawEnemies(ctx, state);
    if (state.boss) {
      this.drawBoss(ctx, state.boss, state.time);
    }
    this.drawSquad(ctx, state);
    this.drawBullets(ctx, state.bullets, state.time);
    this.drawActiveBeams(ctx, state);
    if ((state.dysonSweepTimer ?? 0) > 0) {
      this.drawDysonSolarSweep(ctx, state.dysonSweepTimer ?? 0, state.dysonSweepMax ?? 0.72, state.time);
    }
    this.drawEffects(ctx, state.rings, state.zaps, state.particles);
    this.drawDamageNumbers(ctx, state.dmgNumbers);

    ctx.restore();

    // Screen-space UI/feedback pass (unshaken)
    this.drawOverlays(ctx, state);

    ctx.restore();
  }

  private drawDysonSolarSweep(
    ctx: CanvasRenderingContext2D,
    timer: number,
    maxTimer: number,
    time: number
  ): void {
    const t = Math.max(0, Math.min(1, 1 - timer / Math.max(0.01, maxTimer)));
    const alpha = Math.sin(t * Math.PI) * 0.92;
    const sweepY = PLAYER_Y - 10 - t * (PLAYER_Y + 40);
    const beamH = 44 + (1 - t) * 24;

    ctx.save();
    ctx.globalAlpha = Math.max(0.05, alpha);

    // Full 3-lane golden-solar sweeping curtain
    const grad = ctx.createLinearGradient(ROAD_LEFT, sweepY - beamH, ROAD_LEFT, sweepY + beamH * 0.6);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0)');
    grad.addColorStop(0.35, 'rgba(251, 146, 60, 0.48)');
    grad.addColorStop(0.55, 'rgba(254, 240, 138, 0.92)');
    grad.addColorStop(0.75, 'rgba(249, 115, 22, 0.55)');
    grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(ROAD_LEFT, sweepY - beamH, ROAD_W, beamH * 1.6);

    // White-hot leading solar rail
    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(ROAD_LEFT, sweepY - 3, ROAD_W, 6);

    // Energy filaments arcing across lanes
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = ROAD_LEFT; x <= ROAD_RIGHT; x += 18) {
      const y = sweepY + Math.sin(x * 0.08 + time * 26) * 8;
      if (x === ROAD_LEFT) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 1. BIOME-DRIVEN SKYWAY BACKDROP (P1-1 / P3-7 / P3-8 / P3-9)
  // =========================================================================

  private drawBackdrop(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const pad = 16;
    const actInfo = getActConfig(state.act);
    const pal = actInfo.config.palette;
    const biomeId = actInfo.config.biomeId;

    // Biome-driven sky gradient
    const bgGrad = ctx.createLinearGradient(0, -pad, 0, WORLD_H + pad);
    bgGrad.addColorStop(0, pal.skyTop);
    bgGrad.addColorStop(0.28, pal.skyMid);
    bgGrad.addColorStop(0.75, pal.skyBot);
    bgGrad.addColorStop(1, pal.deckBot);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-pad, -pad, WORLD_W + pad * 2, WORLD_H + pad * 2);

    // Subtle upper horizon glow band (y: 0..96), kept low-contrast
    const pulse = 0.88 + 0.12 * Math.sin(state.horizonPulse * 1.4 + state.time * 1.1);
    const horizonGrad = ctx.createLinearGradient(0, 0, 0, 96);
    horizonGrad.addColorStop(0, pal.horizonGlowA);
    horizonGrad.addColorStop(0.5, pal.horizonGlowB);
    horizonGrad.addColorStop(1, 'rgba(9, 7, 26, 0)');
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = horizonGrad;
    ctx.fillRect(-pad, 0, WORLD_W + pad * 2, 96);
    ctx.restore();

    // Flank scrolling perspective neon grids (0..ROAD_LEFT and ROAD_RIGHT..WORLD_W)
    this.drawFlankGrids(ctx, state.roadScroll, biomeId);

    // Dark obsidian/indigo highway deck (keeps foreground bullets & numbers razor-sharp)
    const deckGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    deckGrad.addColorStop(0, pal.deckTop);
    deckGrad.addColorStop(0.18, pal.deckMid);
    deckGrad.addColorStop(0.85, pal.deckTop);
    deckGrad.addColorStop(1, pal.deckBot);
    ctx.fillStyle = deckGrad;
    ctx.fillRect(ROAD_LEFT, -pad, ROAD_W, WORLD_H + pad * 2);

    // Biome-specific horizon centerpiece (drawn over upper deck behind gridlines & entities so it stays visible)
    if (biomeId === 'orbital_causeway') {
      this.drawOrbitalHorizon(ctx, pulse, state.time, pal.sunPrimary, pal.sunSecondary, pal.railLeft);
    } else if (biomeId === 'solar_vault') {
      this.drawDysonVaultHorizon(
        ctx,
        pulse,
        state.time,
        pal.sunPrimary,
        pal.sunSecondary,
        pal.sunTertiary,
      );
    } else {
      this.drawHorizonSunAndMountains(ctx, pulse);
    }

    // Faint perspective lane grid lines on road deck
    ctx.save();
    ctx.strokeStyle = pal.gridLine;
    ctx.lineWidth = 1;
    const subLane1 = ROAD_LEFT + ROAD_W * 0.25;
    const subLane3 = ROAD_LEFT + ROAD_W * 0.75;
    ctx.beginPath();
    ctx.moveTo(subLane1, 0);
    ctx.lineTo(subLane1, WORLD_H);
    ctx.moveTo(subLane3, 0);
    ctx.lineTo(subLane3, WORLD_H);
    ctx.stroke();

    // Subtle horizontal road deck seams
    const seamStep = 64;
    const seamOffset = ((state.roadScroll % seamStep) + seamStep) % seamStep;
    ctx.strokeStyle =
      biomeId === 'solar_vault'
        ? 'rgba(251, 191, 36, 0.06)'
        : biomeId === 'orbital_causeway'
          ? 'rgba(56, 189, 248, 0.08)'
          : 'rgba(56, 189, 248, 0.06)';
    ctx.beginPath();
    for (let y = seamOffset - seamStep; y < WORLD_H + seamStep; y += seamStep) {
      ctx.moveTo(ROAD_LEFT + 2, y);
      ctx.lineTo(ROAD_RIGHT - 2, y);
    }
    ctx.stroke();

    // Subtle 3-lane role tinting (Horde lane crimson vs Power-Up lanes)
    if (state.hordeLane !== null && state.state === 'playing') {
      const hx = getLaneLeft(state.hordeLane);
      const hordeGrad = ctx.createLinearGradient(0, 68, 0, PLAYER_Y);
      hordeGrad.addColorStop(0, 'rgba(255, 46, 99, 0.14)');
      hordeGrad.addColorStop(0.55, 'rgba(255, 46, 99, 0.055)');
      hordeGrad.addColorStop(1, 'rgba(255, 46, 99, 0)');
      ctx.fillStyle = hordeGrad;
      ctx.fillRect(hx + 2, 68, LANE_W - 4, PLAYER_Y - 68);
    }

    // Scrolling speed chevrons in all 3 lanes
    const chevStep = 128;
    const chevOffset = ((state.roadScroll % chevStep) + chevStep) % chevStep;
    for (let lane = 0; lane < LANE_COUNT; lane++) {
      const cx = getLaneCenter(lane as 0 | 1 | 2);
      const isHorde = state.hordeLane === lane && state.state === 'playing';
      ctx.strokeStyle = isHorde ? 'rgba(255, 46, 99, 0.11)' : pal.chevron;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y = chevOffset - chevStep; y < WORLD_H + chevStep; y += chevStep) {
        ctx.moveTo(cx - 22, y - 9);
        ctx.lineTo(cx, y + 6);
        ctx.lineTo(cx + 22, y - 9);
      }
      ctx.stroke();
    }

    // Crisp 3-lane dashed lane dividers (2 dividers separating Left / Center / Right)
    ctx.strokeStyle = pal.laneDivider;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([16, 20]);
    ctx.lineDashOffset = -(state.roadScroll % 36);
    ctx.beginPath();
    for (let d = 1; d < LANE_COUNT; d++) {
      const divX = ROAD_LEFT + d * LANE_W;
      ctx.moveTo(divX, 0);
      ctx.lineTo(divX, WORLD_H);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Endless Overdrive subtle shoulder rim glow + faint telemetry stamp near y: 92
    if (state.isEndless) {
      const odPulse = 0.55 + 0.45 * Math.sin(state.time * 3.8);
      const leftRim = ctx.createLinearGradient(ROAD_LEFT, 0, ROAD_LEFT + 34, 0);
      leftRim.addColorStop(0, `rgba(244, 63, 94, ${0.14 * odPulse})`);
      leftRim.addColorStop(0.45, `rgba(251, 191, 36, ${0.06 * odPulse})`);
      leftRim.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = leftRim;
      ctx.fillRect(ROAD_LEFT, 0, 34, WORLD_H);

      const rightRim = ctx.createLinearGradient(ROAD_RIGHT, 0, ROAD_RIGHT - 34, 0);
      rightRim.addColorStop(0, `rgba(244, 63, 94, ${0.14 * odPulse})`);
      rightRim.addColorStop(0.45, `rgba(251, 191, 36, ${0.06 * odPulse})`);
      rightRim.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = rightRim;
      ctx.fillRect(ROAD_RIGHT - 34, 0, 34, WORLD_H);

      ctx.font = `900 8px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(251, 191, 36, ${0.26 + 0.1 * odPulse})`;
      ctx.fillText(`OVERDRIVE ACT ${state.act}`, ROAD_CENTER, 92);
    }

    // Subtle top lane-role telemetry tags below Top HUD (only when active non-boss wave)
    if (state.hordeLane !== null && state.state === 'playing' && !state.boss) {
      const tagY = 82;
      ctx.font = `800 8px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let lane = 0; lane < LANE_COUNT; lane++) {
        const cx = getLaneCenter(lane as 0 | 1 | 2);
        const isHorde = lane === state.hordeLane;
        ctx.fillStyle = isHorde
          ? 'rgba(255, 46, 99, 0.72)'
          : this.hexToRgba(pal.accent, 0.52);
        ctx.fillText(isHorde ? '▼ HORDE' : '⚡ POWER', cx, tagY);
      }
    }
    ctx.restore();

    // Glowing biome-themed highway guardrails + animated pylons
    this.drawGuardrails(
      ctx,
      state.roadScroll,
      state.time,
      pal.railLeft,
      pal.railRight,
      pal.railLeftGlow,
      pal.railRightGlow,
      biomeId,
    );

    // Subtle neon defense / danger line near PLAYER_Y + 34
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 46, 99, 0.26)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT + 6, DEFENSE_LINE_Y);
    ctx.lineTo(ROAD_RIGHT - 6, DEFENSE_LINE_Y);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(255, 46, 99, 0.32)';
    ctx.font = `700 8px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText('DEFENSE LINE', ROAD_LEFT + 8, DEFENSE_LINE_Y - 3);
    ctx.textAlign = 'right';
    ctx.fillText('DEFENSE LINE', ROAD_RIGHT - 8, DEFENSE_LINE_Y - 3);
    ctx.restore();

    // Tactile neon thumb slider rail near y = 662
    this.drawThumbSlider(ctx, state.playerX, state.dragging, state.time);
  }

  private drawHorizonSunAndMountains(ctx: CanvasRenderingContext2D, pulse: number): void {
    ctx.save();
    const sunX = ROAD_CENTER;
    const sunY = 52;
    const sunR = 38;

    // Subtle sun glow halo
    const halo = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, sunR * 2.1);
    halo.addColorStop(0, `rgba(255, 100, 180, ${0.18 * pulse})`);
    halo.addColorStop(0.5, `rgba(168, 85, 247, ${0.1 * pulse})`);
    halo.addColorStop(1, 'rgba(9, 7, 26, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 2.1, 0, Math.PI * 2);
    ctx.fill();

    // Sliced outrun sun disc
    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.clip();

    const sunGrad = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
    sunGrad.addColorStop(0, `rgba(251, 191, 36, ${0.22 * pulse})`);
    sunGrad.addColorStop(0.55, `rgba(255, 43, 214, ${0.2 * pulse})`);
    sunGrad.addColorStop(1, `rgba(124, 58, 237, ${0.14 * pulse})`);
    ctx.fillStyle = sunGrad;
    ctx.fillRect(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2);

    // Horizontal scanline cutouts in lower half of sun
    ctx.fillStyle = '#0c0820';
    for (let i = 0; i < 5; i++) {
      const sliceY = sunY + 4 + i * 7;
      const sliceH = 1.5 + i * 0.7;
      ctx.fillRect(sunX - sunR, sliceY, sunR * 2, sliceH);
    }
    ctx.restore();

    // Muted geometric horizon ridge silhouette (y: 66..95)
    ctx.fillStyle = 'rgba(13, 8, 32, 0.78)';
    ctx.beginPath();
    ctx.moveTo(-10, 96);
    ctx.lineTo(-10, 74);
    ctx.lineTo(42, 60);
    ctx.lineTo(86, 78);
    ctx.lineTo(138, 66);
    ctx.lineTo(188, 82);
    ctx.lineTo(234, 82);
    ctx.lineTo(285, 64);
    ctx.lineTo(334, 79);
    ctx.lineTo(382, 58);
    ctx.lineTo(WORLD_W + 10, 76);
    ctx.lineTo(WORLD_W + 10, 96);
    ctx.closePath();
    ctx.fill();

    // Faint horizon magenta neon line
    ctx.strokeStyle = 'rgba(255, 43, 214, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 95);
    ctx.lineTo(WORLD_W, 95);
    ctx.stroke();

    ctx.restore();
  }

  private drawOrbitalHorizon(
    ctx: CanvasRenderingContext2D,
    pulse: number,
    time: number,
    sunPrimary: string,
    sunSecondary: string,
    tealColor: string,
  ): void {
    ctx.save();

    // Deterministic twinkling stratospheric starfield in upper sky & flanks
    for (let i = 0; i < 38; i++) {
      const sx = ((i * 97 + 19) % WORLD_W);
      const sy = i < 24 ? ((i * 31 + 7) % 88) : ((i * 53 + 11) % WORLD_H);
      if (sy >= 96 && sx > ROAD_LEFT - 4 && sx < ROAD_RIGHT + 4) continue;
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * (1.2 + (i % 4) * 0.55) + i * 2.1));
      const r = i % 5 === 0 ? 1.5 : 0.9;
      ctx.fillStyle = i % 3 === 0 ? this.hexToRgba(sunPrimary, twinkle) : `rgba(224, 242, 254, ${twinkle})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle cosmic teal nebula halo above planetary curve
    const halo = ctx.createRadialGradient(ROAD_CENTER, 76, 20, ROAD_CENTER, 88, 220);
    halo.addColorStop(0, this.hexToRgba(sunSecondary, 0.2 * pulse));
    halo.addColorStop(0.55, this.hexToRgba(tealColor, 0.1 * pulse));
    halo.addColorStop(1, 'rgba(4, 9, 27, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-12, 0, WORLD_W + 24, 118);

    // Curved chrome-teal planetary horizon limb arcing smoothly across y: 42..98
    ctx.beginPath();
    ctx.moveTo(-24, 108);
    ctx.quadraticCurveTo(ROAD_CENTER, 42, WORLD_W + 24, 108);
    ctx.lineTo(WORLD_W + 24, 118);
    ctx.lineTo(-24, 118);
    ctx.closePath();
    const planetGrad = ctx.createLinearGradient(0, 46, 0, 108);
    planetGrad.addColorStop(0, 'rgba(20, 184, 166, 0.22)');
    planetGrad.addColorStop(0.35, 'rgba(14, 116, 144, 0.18)');
    planetGrad.addColorStop(1, 'rgba(4, 11, 24, 0.95)');
    ctx.fillStyle = planetGrad;
    ctx.fill();

    // Crisp atmospheric limb arc highlight
    ctx.strokeStyle = this.hexToRgba(tealColor, 0.52 * pulse);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-24, 108);
    ctx.quadraticCurveTo(ROAD_CENTER, 42, WORLD_W + 24, 108);
    ctx.stroke();

    // Inner bright electric-blue orbital station ring crest
    ctx.strokeStyle = this.hexToRgba(sunSecondary, 0.34);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-24, 111);
    ctx.quadraticCurveTo(ROAD_CENTER, 47, WORLD_W + 24, 111);
    ctx.stroke();

    ctx.restore();
  }

  private drawDysonVaultHorizon(
    ctx: CanvasRenderingContext2D,
    pulse: number,
    time: number,
    sunPrimary: string,
    sunSecondary: string,
    sunTertiary: string,
  ): void {
    ctx.save();
    const sunX = ROAD_CENTER;
    const sunY = 82;
    const sunR = 42;

    // Radiant ultraviolet-to-gold Dyson horizon aura (confined to upper sky so road deck stays high-contrast)
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 148);
    halo.addColorStop(0, this.hexToRgba(sunPrimary, 0.28 * pulse));
    halo.addColorStop(0.38, this.hexToRgba(sunSecondary, 0.16 * pulse));
    halo.addColorStop(0.7, this.hexToRgba(sunTertiary, 0.11 * pulse));
    halo.addColorStop(1, 'rgba(20, 7, 36, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(-16, 0, WORLD_W + 32, 150);

    // Subtle horizontal vault conduit rays framing the Dyson core
    ctx.strokeStyle = this.hexToRgba(sunSecondary, 0.22);
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 3; i++) {
      const ry = 56 + i * 24;
      ctx.beginPath();
      ctx.moveTo(0, ry);
      ctx.lineTo(sunX - sunR - 18, ry + 3);
      ctx.moveTo(WORLD_W, ry);
      ctx.lineTo(sunX + sunR + 18, ry + 3);
      ctx.stroke();
    }

    // Colossal glowing Dyson-Vault megastructure Sun core
    ctx.save();
    ctx.translate(sunX, sunY);
    const coreGrad = ctx.createRadialGradient(0, 0, 5, 0, 0, sunR);
    coreGrad.addColorStop(0, 'rgba(254, 240, 138, 0.56)');
    coreGrad.addColorStop(0.5, this.hexToRgba(sunSecondary, 0.3));
    coreGrad.addColorStop(0.88, this.hexToRgba(sunTertiary, 0.18));
    coreGrad.addColorStop(1, 'rgba(20, 7, 36, 0)');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Outer counter-rotating geometric segmented Dyson ring
    ctx.save();
    ctx.rotate(time * 0.22);
    ctx.strokeStyle = this.hexToRgba(sunPrimary, 0.5);
    ctx.lineWidth = 3.2;
    for (let i = 0; i < 6; i++) {
      const a0 = i * (Math.PI / 3) + 0.14;
      const a1 = (i + 1) * (Math.PI / 3) - 0.14;
      ctx.beginPath();
      ctx.arc(0, 0, sunR + 10, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // Inner counter-rotating ultraviolet segmented containment ring
    ctx.save();
    ctx.rotate(-time * 0.34);
    ctx.strokeStyle = this.hexToRgba(sunTertiary, 0.58);
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI / 2) + 0.2;
      const a1 = (i + 1) * (Math.PI / 2) - 0.2;
      ctx.beginPath();
      ctx.arc(0, 0, sunR + 2, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // Horizontal solar vault shutter bar across lower sun
    ctx.fillStyle = 'rgba(18, 8, 34, 0.72)';
    ctx.fillRect(-sunR - 14, 14, (sunR + 14) * 2, 4);
    ctx.fillRect(-sunR - 10, 23, (sunR + 10) * 2, 5);
    ctx.restore();

    // Dark obsidian horizon silhouette flanking the vault
    ctx.fillStyle = 'rgba(16, 7, 30, 0.85)';
    ctx.beginPath();
    ctx.moveTo(-12, 96);
    ctx.lineTo(-12, 70);
    ctx.lineTo(54, 70);
    ctx.lineTo(74, 84);
    ctx.lineTo(116, 84);
    ctx.lineTo(136, 92);
    ctx.lineTo(WORLD_W - 136, 92);
    ctx.lineTo(WORLD_W - 116, 84);
    ctx.lineTo(WORLD_W - 74, 84);
    ctx.lineTo(WORLD_W - 54, 70);
    ctx.lineTo(WORLD_W + 12, 70);
    ctx.lineTo(WORLD_W + 12, 96);
    ctx.closePath();
    ctx.fill();

    // Crisp gold-UV vault horizon datum line
    ctx.strokeStyle = this.hexToRgba(sunPrimary, 0.28);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 95);
    ctx.lineTo(WORLD_W, 95);
    ctx.stroke();

    ctx.restore();
  }

  private drawFlankGrids(ctx: CanvasRenderingContext2D, roadScroll: number, biomeId: BiomeId): void {
    ctx.save();
    const step = 44;
    const offset = ((roadScroll % step) + step) % step;

    // Left flank (0..ROAD_LEFT) & Right flank (ROAD_RIGHT..WORLD_W)
    ctx.strokeStyle =
      biomeId === 'orbital_causeway'
        ? 'rgba(56, 189, 248, 0.2)'
        : biomeId === 'solar_vault'
          ? 'rgba(251, 191, 36, 0.16)'
          : 'rgba(192, 132, 252, 0.17)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Vertical perspective lines on flanks
    ctx.moveTo(ROAD_LEFT * 0.45, 0);
    ctx.lineTo(ROAD_LEFT * 0.18, WORLD_H);
    ctx.moveTo(ROAD_RIGHT + (WORLD_W - ROAD_RIGHT) * 0.55, 0);
    ctx.lineTo(ROAD_RIGHT + (WORLD_W - ROAD_RIGHT) * 0.82, WORLD_H);

    // Scrolling angled crossbars
    for (let y = offset - step; y < WORLD_H + step; y += step) {
      ctx.moveTo(0, y + 10);
      ctx.lineTo(ROAD_LEFT, y);
      ctx.moveTo(ROAD_RIGHT, y);
      ctx.lineTo(WORLD_W, y + 10);
    }
    ctx.stroke();

    // Orbital Causeway: passing translucent orbital ring arches on the flanks
    if (biomeId === 'orbital_causeway') {
      const archStep = 180;
      const archOffset = ((roadScroll * 0.85) % archStep + archStep) % archStep;
      for (let y = archOffset - archStep; y < WORLD_H + archStep; y += archStep) {
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.24)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(-4, y + 24);
        ctx.quadraticCurveTo(ROAD_LEFT * 0.48, y - 16, ROAD_LEFT - 2, y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.beginPath();
        ctx.moveTo(ROAD_RIGHT + 2, y);
        ctx.quadraticCurveTo(ROAD_RIGHT + (WORLD_W - ROAD_RIGHT) * 0.52, y - 16, WORLD_W + 4, y + 24);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(153, 246, 228, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-4, y + 24);
        ctx.quadraticCurveTo(ROAD_LEFT * 0.48, y - 16, ROAD_LEFT - 2, y);
        ctx.moveTo(ROAD_RIGHT + 2, y);
        ctx.quadraticCurveTo(ROAD_RIGHT + (WORLD_W - ROAD_RIGHT) * 0.52, y - 16, WORLD_W + 4, y + 24);
        ctx.stroke();
      }
    }

    // Solar Vault: scrolling golden/UV vault conduit nodes along flanks
    if (biomeId === 'solar_vault') {
      const nodeStep = 140;
      const nodeOffset = ((roadScroll % nodeStep) + nodeStep) % nodeStep;
      for (let y = nodeOffset - nodeStep; y < WORLD_H + nodeStep; y += nodeStep) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
        ctx.fillRect(4, y - 16, ROAD_LEFT - 12, 32);
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(4, y - 16, ROAD_LEFT - 12, 32);

        ctx.fillStyle = 'rgba(192, 132, 252, 0.13)';
        ctx.fillRect(ROAD_RIGHT + 8, y - 16, WORLD_W - ROAD_RIGHT - 12, 32);
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.25)';
        ctx.strokeRect(ROAD_RIGHT + 8, y - 16, WORLD_W - ROAD_RIGHT - 12, 32);
      }
    }

    ctx.restore();
  }

  private drawGuardrails(
    ctx: CanvasRenderingContext2D,
    roadScroll: number,
    time: number,
    railLeft: string,
    railRight: string,
    railLeftGlow: string,
    railRightGlow: string,
    biomeId: BiomeId,
  ): void {
    ctx.save();
    const pad = 16;

    // Dark metallic guardrail shoulder strips
    ctx.fillStyle =
      biomeId === 'orbital_causeway'
        ? '#0a1f36'
        : biomeId === 'solar_vault'
          ? '#1e1030'
          : '#181136';
    ctx.fillRect(ROAD_LEFT - 7, -pad, 7, WORLD_H + pad * 2);
    ctx.fillRect(ROAD_RIGHT, -pad, 7, WORLD_H + pad * 2);

    // Left rail & right rail biome-themed plasma strips
    ctx.fillStyle = railLeftGlow;
    ctx.fillRect(ROAD_LEFT - 3, -pad, 6, WORLD_H + pad * 2);
    ctx.fillStyle = railLeft;
    ctx.fillRect(ROAD_LEFT - 1.5, -pad, 2.5, WORLD_H + pad * 2);

    ctx.fillStyle = railRightGlow;
    ctx.fillRect(ROAD_RIGHT - 3, -pad, 6, WORLD_H + pad * 2);
    ctx.fillStyle = railRight;
    ctx.fillRect(ROAD_RIGHT - 1, -pad, 2.5, WORLD_H + pad * 2);

    // Scrolling neon highway pylons
    const pylonStep = 96;
    const pylonOffset = ((roadScroll % pylonStep) + pylonStep) % pylonStep;
    const glowPulse = 0.72 + 0.28 * Math.sin(time * 5);

    for (let y = pylonOffset - pylonStep; y < WORLD_H + pylonStep; y += pylonStep) {
      // Left pylon + road glow pool
      ctx.fillStyle = this.hexToRgba(railLeft, 0.14 * glowPulse);
      ctx.beginPath();
      ctx.ellipse(ROAD_LEFT + 7, y, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(ROAD_LEFT - 10, y - 5, 10, 10);
      ctx.fillStyle = railLeft;
      ctx.fillRect(ROAD_LEFT - 7, y - 3, 5, 6);

      // Right pylon + road glow pool
      ctx.fillStyle = this.hexToRgba(railRight, 0.14 * glowPulse);
      ctx.beginPath();
      ctx.ellipse(ROAD_RIGHT - 7, y, 12, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#1e1035';
      ctx.fillRect(ROAD_RIGHT, y - 5, 10, 10);
      ctx.fillStyle = railRight;
      ctx.fillRect(ROAD_RIGHT + 2, y - 3, 5, 6);
    }
    ctx.restore();
  }

  private drawThumbSlider(
    ctx: CanvasRenderingContext2D,
    playerX: number,
    dragging: boolean,
    time: number,
  ): void {
    ctx.save();
    const railLeft = ROAD_LEFT + 18;
    const railRight = ROAD_RIGHT - 18;
    const railW = railRight - railLeft;
    const puckX = Math.max(railLeft + 14, Math.min(railRight - 14, playerX));

    // Recessed track
    ctx.fillStyle = dragging ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.65)';
    this.roundRect(ctx, railLeft, SLIDER_Y - 7, railW, 14, 7);
    ctx.fill();

    ctx.strokeStyle = dragging ? 'rgba(0, 240, 255, 0.72)' : 'rgba(139, 92, 246, 0.36)';
    ctx.lineWidth = dragging ? 1.8 : 1.2;
    ctx.stroke();

    // Subtle calibration ticks along rail
    ctx.strokeStyle = dragging ? 'rgba(0, 240, 255, 0.25)' : 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = railLeft + 24; x < railRight - 16; x += 24) {
      ctx.moveTo(x, SLIDER_Y - 3);
      ctx.lineTo(x, SLIDER_Y + 3);
    }
    ctx.stroke();

    // Active glow bar spanning from center to puck
    const beamGrad = ctx.createLinearGradient(ROAD_CENTER, SLIDER_Y, puckX, SLIDER_Y);
    beamGrad.addColorStop(0, 'rgba(255, 43, 214, 0.2)');
    beamGrad.addColorStop(1, dragging ? 'rgba(0, 240, 255, 0.65)' : 'rgba(0, 240, 255, 0.3)');
    ctx.fillStyle = beamGrad;
    const minX = Math.min(ROAD_CENTER, puckX);
    const spanW = Math.abs(puckX - ROAD_CENTER);
    ctx.fillRect(minX, SLIDER_Y - 3, spanW, 6);

    // Thumb puck halo
    const pulse = 0.85 + 0.15 * Math.sin(time * 8);
    ctx.fillStyle = dragging
      ? `rgba(0, 240, 255, ${0.34 * pulse})`
      : 'rgba(0, 240, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(puckX, SLIDER_Y, dragging ? 34 : 26, dragging ? 16 : 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Futuristic thumb puck capsule
    ctx.fillStyle = '#0b1026';
    this.roundRect(ctx, puckX - 22, SLIDER_Y - 10, 44, 20, 10);
    ctx.fill();

    ctx.strokeStyle = dragging ? '#67e8f9' : '#00f0ff';
    ctx.lineWidth = dragging ? 2.4 : 1.7;
    ctx.stroke();

    // Inner bright grip chevrons
    ctx.fillStyle = dragging ? '#ffffff' : '#67e8f9';
    ctx.font = `800 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('◄ • ►', puckX, SLIDER_Y + 0.5);
    ctx.restore();
  }

  // =========================================================================
  // 2. ACID POOLS & LANE TELEGRAPHS (UNDER ENTITIES)
  // =========================================================================

  private drawAcidPools(ctx: CanvasRenderingContext2D, state: RenderState): void {
    if (state.acidPools.length === 0) return;
    for (const pool of state.acidPools) {
      this.drawAcidPool(ctx, pool, state.time);
    }
  }

  private drawAcidPool(ctx: CanvasRenderingContext2D, pool: AcidPoolZone, time: number): void {
    const lifeRatio = Math.max(0, Math.min(1, pool.life / Math.max(0.001, pool.maxLife)));
    const fade = lifeRatio < 0.25 ? lifeRatio / 0.25 : 1;
    const pulse = 0.86 + 0.14 * Math.sin(time * 9 + pool.id * 1.7);

    ctx.save();
    ctx.globalAlpha = fade;

    // Outer ambient lime-amber spill bloom
    const glow = ctx.createRadialGradient(
      pool.x,
      pool.y,
      pool.radius * 0.25,
      pool.x,
      pool.y,
      pool.radius * 1.15,
    );
    glow.addColorStop(0, 'rgba(217, 255, 0, 0.22)');
    glow.addColorStop(0.65, 'rgba(125, 255, 43, 0.18)');
    glow.addColorStop(1, 'rgba(125, 255, 43, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.radius * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Translucent bubbling neon-lime acid puddle fill
    ctx.fillStyle = 'rgba(125, 255, 43, 0.24)';
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.radius * pulse, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing #d9ff00 acidic rim
    ctx.strokeStyle = '#d9ff00';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([12, 6]);
    ctx.lineDashOffset = -time * 22;
    ctx.beginPath();
    ctx.arc(pool.x, pool.y, pool.radius * 0.96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Animated rising bubbles
    for (let i = 0; i < 6; i++) {
      const phase = (time * 1.8 + pool.id * 0.73 + i * 0.31) % 1;
      const angle = i * 1.08 + pool.id * 0.6;
      const dist = pool.radius * (0.2 + ((i * 19) % 55) / 100);
      const bx = pool.x + Math.cos(angle) * dist;
      const by = pool.y + Math.sin(angle) * dist * 0.85 - phase * 6;
      const br = Math.max(1.5, (2.2 + (i % 3) * 1.4) * Math.sin(phase * Math.PI));
      ctx.fillStyle = i % 2 === 0 ? '#d9ff00' : '#bef264';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawLaneTelegraphs(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Lane Sniper telegraphs
    for (const beam of state.sniperBeams) {
      if (beam.phase !== 'telegraph') continue;
      this.drawSniperTelegraph(ctx, beam, state.time);
    }

    // Orbital Strike telegraphs
    for (const strike of state.orbitalStrikes) {
      if (strike.phase !== 'telegraph') continue;
      this.drawOrbitalStrikeTelegraph(ctx, strike, state.time);
    }

    // Solar Prism Ray telegraphs
    for (const ray of state.prismRays) {
      if (ray.phase !== 'telegraph') continue;
      this.drawPrismRayTelegraph(ctx, ray, state.time);
    }

    // Mini-Boss sweeping laser telegraphs + horizontal sweep indicator
    for (const el of state.enemyLasers) {
      if (el.phase !== 'telegraph') continue;
      ctx.save();
      ctx.fillStyle = el.color;
      ctx.globalAlpha = 0.24 + 0.34 * el.progress * (0.65 + 0.35 * Math.sin(state.time * 26));
      const w = Math.max(4, el.width * (0.35 + 0.65 * el.progress));
      ctx.fillRect(el.x - w / 2, el.y, w, WORLD_H - el.y);
      ctx.fillStyle = el.accentColor;
      ctx.globalAlpha = 0.28 + 0.16 * Math.sin(state.time * 18);
      const minX = Math.min(el.startX, el.endX);
      const maxX = Math.max(el.startX, el.endX);
      ctx.fillRect(minX, PLAYER_Y - 19, Math.max(8, maxX - minX), 6);
      ctx.restore();
    }

    // Sector Boss sweeping/locked laser telegraphs (primary + secondary) & War-Rig ram lane strip
    if (state.boss) {
      if (state.boss.ramState === 'telegraph') {
        const laneX = state.boss.ramLaneX ?? state.boss.x;
        const startY = state.boss.y + state.boss.h * 0.3;
        const stripW = state.boss.w * 0.58;
        ctx.save();
        ctx.fillStyle = '#ff2b55';
        ctx.globalAlpha = 0.2 + 0.28 * Math.abs(Math.sin(state.time * 16));
        ctx.fillRect(laneX - stripW / 2, startY, stripW, Math.max(40, PLAYER_Y + 24 - startY));
        ctx.fillStyle = '#fef08a';
        ctx.globalAlpha = 0.72;
        ctx.fillRect(laneX - stripW / 2, PLAYER_Y - 3, stripW, 6);
        ctx.restore();
      }
      if (state.boss.laser.active && state.boss.laser.phase === 'telegraph') {
        this.drawBossLaserTelegraph(ctx, state.boss, state.boss.laser, state.time);
      }
      if (
        state.boss.secondaryLaser &&
        state.boss.secondaryLaser.active &&
        state.boss.secondaryLaser.phase === 'telegraph'
      ) {
        this.drawBossLaserTelegraph(ctx, state.boss, state.boss.secondaryLaser, state.time);
      }
    }
  }

  private drawOrbitalStrikeTelegraph(
    ctx: CanvasRenderingContext2D,
    s: OrbitalStrike,
    time: number,
  ): void {
    ctx.save();
    const progress = Math.max(0, Math.min(1, 1 - s.timer / Math.max(0.01, s.duration)));
    const pulse = 0.5 + 0.5 * Math.sin(time * (14 + progress * 22));
    const ringColor = progress > 0.65 && pulse > 0.45 ? '#ff2e63' : '#38bdf8';

    // Outer translucent warning floor tint
    ctx.fillStyle = `rgba(56, 189, 248, ${0.08 + progress * 0.1})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.fill();

    // Expanding fill disc growing from 0 -> radius over duration
    ctx.fillStyle =
      progress > 0.72
        ? `rgba(255, 46, 99, ${0.18 + pulse * 0.16})`
        : `rgba(56, 189, 248, ${0.16 + progress * 0.14})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(2, s.radius * progress), 0, Math.PI * 2);
    ctx.fill();

    // Outer crisp warning ring
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.stroke();

    // Rotating crosshair ticks
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(time * (1.8 + progress * 3.5));
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(s.radius * 0.58, 0);
      ctx.lineTo(s.radius * 1.12, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Small ⚠ ORBIT tag at center
    ctx.fillStyle = 'rgba(8, 16, 36, 0.9)';
    this.roundRect(ctx, s.x - 28, s.y - 9, 56, 18, 4);
    ctx.fill();
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = progress > 0.7 && pulse > 0.5 ? '#fde047' : '#e0f2fe';
    ctx.font = `900 8.5px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚠ ORBIT', s.x, s.y + 0.5);

    ctx.restore();
  }

  private drawPrismRayTelegraph(
    ctx: CanvasRenderingContext2D,
    ray: SolarPrismRay,
    time: number,
  ): void {
    ctx.save();
    const urgency = Math.max(0, Math.min(1, ray.progress));
    const pulse = 0.5 + 0.5 * Math.sin(time * 24);
    const ex = ray.x + Math.sin(ray.angle) * ray.length;
    const ey = ray.y + Math.cos(ray.angle) * ray.length;

    // Subtle golden-amber corridor wash
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.14 + urgency * 0.16})`;
    ctx.lineWidth = Math.max(6, ray.width * (0.9 + urgency * 0.2));
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ray.x, ray.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    // Angled dashed golden-amber guide line
    ctx.strokeStyle = urgency > 0.7 && pulse > 0.5 ? '#fef08a' : '#f59e0b';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -time * 48;
    ctx.beginPath();
    ctx.moveTo(ray.x, ray.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    // Emitter charge glint at prism origin
    ctx.fillStyle = `rgba(254, 240, 138, ${0.5 + urgency * 0.45})`;
    ctx.beginPath();
    ctx.arc(ray.x, ray.y, 4 + urgency * 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawSniperTelegraph(ctx: CanvasRenderingContext2D, beam: SniperBeam, time: number): void {
    ctx.save();
    const halfW = beam.width / 2;
    const pulse = 0.5 + 0.5 * Math.sin(time * 26);
    const urgency = Math.min(1, beam.progress);

    // Translucent magenta/red warning corridor down the lane
    const grad = ctx.createLinearGradient(beam.x - halfW, 0, beam.x + halfW, 0);
    grad.addColorStop(0, 'rgba(255, 43, 214, 0.05)');
    grad.addColorStop(0.5, `rgba(255, 43, 214, ${0.18 + urgency * 0.22 + pulse * 0.08})`);
    grad.addColorStop(1, 'rgba(255, 43, 214, 0.05)');
    ctx.fillStyle = grad;
    ctx.fillRect(beam.x - halfW, beam.y, beam.width, WORLD_H - beam.y);

    // Outer dashed boundary rails
    ctx.strokeStyle = `rgba(255, 46, 99, ${0.55 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(beam.x - halfW, beam.y);
    ctx.lineTo(beam.x - halfW, WORLD_H);
    ctx.moveTo(beam.x + halfW, beam.y);
    ctx.lineTo(beam.x + halfW, WORLD_H);
    ctx.stroke();
    ctx.setLineDash([]);

    // Converging inner lock-on rails closing toward center as progress -> 1
    const converge = halfW * (1 - urgency * 0.85);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(beam.x - converge, beam.y);
    ctx.lineTo(beam.x - converge, WORLD_H);
    ctx.moveTo(beam.x + converge, beam.y);
    ctx.lineTo(beam.x + converge, WORLD_H);
    ctx.stroke();

    // ⚠ LOCK warning badge near player line
    const markerY = Math.max(beam.y + 40, PLAYER_Y - 58);
    ctx.fillStyle = 'rgba(18, 6, 26, 0.9)';
    this.roundRect(ctx, beam.x - 32, markerY - 11, 64, 22, 5);
    ctx.fill();
    ctx.strokeStyle = pulse > 0.5 ? '#ffffff' : '#ff2bd6';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = pulse > 0.5 ? '#fde047' : '#ff2bd6';
    ctx.font = `900 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚠ LOCK', beam.x, markerY + 0.5);

    ctx.restore();
  }

  private getBossBeamColors(kind: SectorBoss['kind']): { outer: string; inner: string; label: string } {
    if (kind === 'aegis_carrier') {
      return { outer: '#0ea5e9', inner: '#38bdf8', label: 'ION BEAM' };
    }
    if (kind === 'helios_zero') {
      return { outer: '#f59e0b', inner: '#fef08a', label: 'SOLAR BEAM' };
    }
    return { outer: '#ff2e63', inner: '#ff7b00', label: 'BOSS BEAM' };
  }

  private drawBossLaserTelegraph(
    ctx: CanvasRenderingContext2D,
    boss: SectorBoss,
    laser: BossLaserAttack,
    time: number,
  ): void {
    ctx.save();
    const startY = boss.y + boss.h * 0.35;
    const halfW = laser.width / 2;
    const progress = laser.duration > 0 ? Math.min(1, laser.timer / laser.duration) : 0.5;
    const pulse = 0.5 + 0.5 * Math.sin(time * 24);
    const theme = this.getBossBeamColors(boss.kind);

    // Sweeping corridor preview zone (subtle tint between startX and endX)
    const sweepMin = Math.min(laser.startX, laser.endX) - halfW * 0.6;
    const sweepMax = Math.max(laser.startX, laser.endX) + halfW * 0.6;
    if (sweepMax - sweepMin > laser.width + 6) {
      ctx.fillStyle = this.hexToRgba(theme.outer, 0.08);
      ctx.fillRect(sweepMin, startY, sweepMax - sweepMin, WORLD_H - startY);
    }

    // Active origin lane telegraph corridor
    const grad = ctx.createLinearGradient(laser.laneX - halfW, 0, laser.laneX + halfW, 0);
    grad.addColorStop(0, this.hexToRgba(theme.outer, 0.08));
    grad.addColorStop(0.5, this.hexToRgba(theme.outer, 0.24 + progress * 0.25 + pulse * 0.1));
    grad.addColorStop(1, this.hexToRgba(theme.outer, 0.08));
    ctx.fillStyle = grad;
    ctx.fillRect(laser.laneX - halfW, startY, laser.width, WORLD_H - startY);

    // Outer hazard rails
    ctx.strokeStyle = pulse > 0.5 ? '#fde047' : theme.inner;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([12, 8]);
    ctx.beginPath();
    ctx.moveTo(laser.laneX - halfW, startY);
    ctx.lineTo(laser.laneX - halfW, WORLD_H);
    ctx.moveTo(laser.laneX + halfW, startY);
    ctx.lineTo(laser.laneX + halfW, WORLD_H);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sweep direction arrow indicator
    const dir = Math.sign(laser.endX - laser.startX);
    const arrowY = PLAYER_Y - 76;
    ctx.fillStyle = 'rgba(20, 6, 22, 0.92)';
    this.roundRect(ctx, laser.laneX - 54, arrowY - 12, 108, 24, 6);
    ctx.fill();
    ctx.strokeStyle = theme.outer;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    const sweepLabel =
      dir > 0
        ? `⚠ ${theme.label} ►`
        : dir < 0
          ? `◄ ${theme.label} ⚠`
          : `⚠ ${theme.label} ⚠`;
    ctx.fillStyle = pulse > 0.5 ? '#ffffff' : theme.inner;
    ctx.font = `900 9.5px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sweepLabel, laser.laneX, arrowY + 0.5);

    ctx.restore();
  }

  // =========================================================================
  // 3. FLIP-GATES & SPLIT-LANE FORKS (P1-2)
  // =========================================================================

  private drawGatesAndForks(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Track fork positions across active gates & crates sharing a forkId
    const forkMap = new Map<number, { sumX: number; sumY: number; count: number }>();

    for (const gate of state.gates) {
      if (gate.consumed) continue;
      const bounds = this.getGateRect(gate);
      this.drawFlipGate(ctx, gate, bounds.x, bounds.y, state.time, state.gateClaimMode === 'on_hit');

      if (gate.forkId !== null && !gate.lockedOut) {
        const cx = bounds.x + gate.w / 2;
        const cy = bounds.y + gate.h / 2;
        const entry = forkMap.get(gate.forkId) ?? { sumX: 0, sumY: 0, count: 0 };
        entry.sumX += cx;
        entry.sumY += cy;
        entry.count += 1;
        forkMap.set(gate.forkId, entry);
      }
    }

    // Also include forked crates so Gate-vs-Crate forks display the central OR badge
    for (const crate of state.crates) {
      if (crate.forkId === null) continue;
      const entry = forkMap.get(crate.forkId) ?? { sumX: 0, sumY: 0, count: 0 };
      entry.sumX += crate.x;
      entry.sumY += crate.y;
      entry.count += 1;
      forkMap.set(crate.forkId, entry);
    }

    // Draw split-lane OR badges cleanly between the paired power-up lanes
    for (const [, info] of forkMap) {
      if (info.count >= 2) {
        this.drawForkDividerBadge(ctx, info.sumX / info.count, info.sumY / info.count, state.time);
      }
    }
  }

  private getGateRect(gate: FlipGate): { x: number; y: number } {
    return { x: gate.x, y: gate.y };
  }

  private drawFlipGate(
    ctx: CanvasRenderingContext2D,
    gate: FlipGate,
    gx: number,
    gy: number,
    time: number,
    isOnHitMode: boolean,
  ): void {
    ctx.save();

    const locked = gate.lockedOut;
    const isStatGate =
      gate.kind === 'fire_rate' || gate.kind === 'damage' || gate.kind === 'crit_chance';
    const isMultMax = gate.kind === 'troopers_mult' && gate.value >= 2;

    let primary = '#22c55e';
    let secondary = '#4ade80';
    let glassBg = 'rgba(20, 83, 45, 0.36)';

    if (locked) {
      primary = '#64748b';
      secondary = '#94a3b8';
      glassBg = 'rgba(15, 23, 42, 0.45)';
    } else if (gate.value < 0) {
      primary = '#ff2e63';
      secondary = '#fb7185';
      glassBg = 'rgba(127, 29, 29, 0.42)';
    } else if (gate.value === 0) {
      primary = '#f59e0b';
      secondary = '#cbd5e1';
      glassBg = 'rgba(71, 85, 105, 0.38)';
    } else if (gate.overclocked) {
      primary = '#ff2bd6';
      secondary = '#fbbf24';
      glassBg = 'rgba(112, 26, 117, 0.44)';
    } else if (isMultMax) {
      primary = '#fbbf24';
      secondary = '#00f0ff';
      glassBg = 'rgba(146, 64, 14, 0.42)';
    } else if (isStatGate) {
      primary = gate.kind === 'fire_rate' ? '#00f0ff' : gate.kind === 'damage' ? '#fbbf24' : '#e879f9';
      secondary = '#ffffff';
      glassBg =
        gate.kind === 'fire_rate'
          ? 'rgba(8, 145, 178, 0.38)'
          : gate.kind === 'damage'
            ? 'rgba(180, 83, 9, 0.38)'
            : 'rgba(134, 25, 143, 0.38)';
    }

    if (locked) {
      ctx.globalAlpha = 0.45;
    }

    // Flip celebration glow halo
    if (gate.flipFlash > 0 && !locked) {
      const f = Math.min(1, gate.flipFlash * 3);
      ctx.fillStyle = this.hexToRgba(primary, 0.45 * f);
      this.roundRect(ctx, gx - 6 * f, gy - 6 * f, gate.w + 12 * f, gate.h + 12 * f, 12);
      ctx.fill();
    }

    // Holographic glass energy panel
    ctx.fillStyle = glassBg;
    this.roundRect(ctx, gx, gy, gate.w, gate.h, 9);
    ctx.fill();

    // Subtle animated scanlines clipped to panel
    ctx.save();
    this.roundRect(ctx, gx, gy, gate.w, gate.h, 9);
    ctx.clip();
    ctx.fillStyle = this.hexToRgba(primary, 0.13);
    const scanOff = (time * 36) % 8;
    for (let sy = gy + scanOff; sy < gy + gate.h; sy += 8) {
      ctx.fillRect(gx, sy, gate.w, 2);
    }
    // Diagonal hologram gloss sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.moveTo(gx + 8, gy);
    ctx.lineTo(gx + 38, gy);
    ctx.lineTo(gx + 16, gy + gate.h);
    ctx.lineTo(gx - 14, gy + gate.h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Hit / flip white flash wash
    if (gate.hitFlash > 0 || gate.flipFlash > 0) {
      const flashAlpha = Math.min(0.65, gate.hitFlash * 2.4 + gate.flipFlash * 1.8);
      ctx.fillStyle =
        gate.flipFlash > 0
          ? `rgba(187, 247, 208, ${flashAlpha})`
          : `rgba(255, 255, 255, ${flashAlpha})`;
      this.roundRect(ctx, gx, gy, gate.w, gate.h, 9);
      ctx.fill();
    }

    // Cel-shaded dark outer border + neon inner frame
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 4;
    this.roundRect(ctx, gx, gy, gate.w, gate.h, 9);
    ctx.stroke();

    ctx.strokeStyle = gate.hitFlash > 0 ? '#ffffff' : primary;
    ctx.lineWidth = 2.2;
    this.roundRect(ctx, gx, gy, gate.w, gate.h, 9);
    ctx.stroke();

    // Side metallic laser emitter pylons
    ctx.fillStyle = '#181430';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 1.8;
    this.roundRect(ctx, gx - 3, gy + 4, 6, gate.h - 8, 2.5);
    ctx.fill();
    ctx.stroke();
    this.roundRect(ctx, gx + gate.w - 3, gy + 4, 6, gate.h - 8, 2.5);
    ctx.fill();
    ctx.stroke();

    // Emitter glowing nodes
    ctx.fillStyle = secondary;
    ctx.fillRect(gx - 1.5, gy + gate.h * 0.35, 3, gate.h * 0.3);
    ctx.fillRect(gx + gate.w - 1.5, gy + gate.h * 0.35, 3, gate.h * 0.3);

    // Value & sub-label text (tuned cleanly for 3-lane 109px gate width)
    const cx = gx + gate.w / 2;
    const { mainText, subText } = this.formatGateLabels(gate);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const valueY = gy + gate.h * 0.37;
    ctx.font = `900 ${isMultMax ? 24 : 21}px ${FONT_DISPLAY}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK_DARK;
    ctx.strokeText(locked ? 'LOCKED' : mainText, cx, valueY);
    ctx.fillStyle = locked ? '#94a3b8' : isMultMax ? '#fef08a' : '#ffffff';
    ctx.fillText(locked ? 'LOCKED' : mainText, cx, valueY);

    ctx.font = `800 8.5px ${FONT_MONO}`;
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = INK_DARK;
    ctx.strokeText(subText, cx, gy + gate.h * 0.69);
    ctx.fillStyle = locked ? '#64748b' : primary;
    ctx.fillText(subText, cx, gy + gate.h * 0.69);

    // On-Hit claim micro-tag or OVERCLOCKED lock stamp
    if (!locked && gate.overclocked) {
      ctx.fillStyle = '#070512';
      this.roundRect(ctx, gx + gate.w - 64, gy + 3, 60, 12, 3);
      ctx.fill();
      ctx.strokeStyle = '#ff2bd6';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#fbbf24';
      ctx.font = `900 7px ${FONT_MONO}`;
      ctx.fillText('⚡ OC LOCK', gx + gate.w - 34, gy + 9.5);
    } else if (isOnHitMode && !locked && gate.value >= 0) {
      const tag = gate.claimedCount > 0 ? `+${gate.claimedCount} HIT` : 'SHOOT';
      ctx.fillStyle = 'rgba(7, 5, 18, 0.85)';
      this.roundRect(ctx, gx + gate.w - 42, gy + 3, 38, 11, 3);
      ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.font = `800 7px ${FONT_MONO}`;
      ctx.fillText(tag, gx + gate.w - 23, gy + 9);
    }

    // Secondary magenta→gold Overclock meter along top edge when gate is green & eligible
    if (!locked && gate.value > 0 && gate.overclockEligible && !gate.overclocked) {
      const ocPct = Math.max(0, Math.min(1, gate.overclockCharge / Math.max(1, gate.overclockNeeded)));
      const ocPad = 6;
      const ocW = gate.w - ocPad * 2;
      ctx.fillStyle = 'rgba(7, 5, 18, 0.82)';
      this.roundRect(ctx, gx + ocPad, gy - 8, ocW, 5.5, 2.5);
      ctx.fill();
      if (ocPct > 0) {
        const grad = ctx.createLinearGradient(gx + ocPad, 0, gx + ocPad + ocW, 0);
        grad.addColorStop(0, '#ff2bd6');
        grad.addColorStop(1, '#fbbf24');
        ctx.fillStyle = grad;
        this.roundRect(ctx, gx + ocPad + 1, gy - 7, Math.max(3, (ocW - 2) * ocPct), 3.5, 1.5);
        ctx.fill();
      }
      ctx.font = `900 7px ${FONT_MONO}`;
      ctx.fillStyle = '#f472b6';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`⚡ OC ${Math.round(ocPct * 100)}%`, cx, gy - 9);
      ctx.textBaseline = 'middle';
    }

    // Bottom charge progress bar (or MAXED stamp)
    if (!locked) {
      const barPad = 9;
      const barW = gate.w - barPad * 2;
      const barY = gy + gate.h - 9;

      if (gate.value < gate.maxValue) {
        const pct = Math.max(0, Math.min(1, gate.charge / Math.max(0.001, gate.chargeNeeded)));
        ctx.fillStyle = 'rgba(7, 5, 18, 0.75)';
        this.roundRect(ctx, gx + barPad, barY, barW, 4.5, 2);
        ctx.fill();

        if (pct > 0) {
          ctx.fillStyle = gate.value < 0 ? '#fde047' : '#ffffff';
          this.roundRect(ctx, gx + barPad, barY, Math.max(3, barW * pct), 4.5, 2);
          ctx.fill();
        }
      } else if (!gate.overclocked) {
        ctx.fillStyle = '#070512';
        this.roundRect(ctx, gx + gate.w - 36, gy + 3, 32, 12, 3);
        ctx.fill();
        ctx.fillStyle = '#fde047';
        ctx.font = `900 7.5px ${FONT_MONO}`;
        ctx.fillText('MAX', gx + gate.w - 20, gy + 9.5);
      }
    }

    ctx.restore();
  }

  private formatGateLabels(gate: FlipGate): { mainText: string; subText: string } {
    const v = gate.value;
    const sign = v > 0 ? '+' : '';
    const subMap: Record<GateKind, string> = {
      troopers: 'TROOPERS',
      troopers_mult: 'TROOPER MULT',
      fire_rate: 'FIRE RATE',
      damage: 'DAMAGE',
      crit_chance: 'CRIT CHANCE',
    };

    if (gate.kind === 'troopers_mult') {
      if (v >= 2) return { mainText: 'x2', subText: subMap[gate.kind] };
      if (v === 1) return { mainText: '+2', subText: subMap[gate.kind] };
      return { mainText: `${v}`, subText: subMap[gate.kind] };
    }

    if (gate.kind === 'troopers') {
      return { mainText: `${sign}${v}`, subText: subMap[gate.kind] };
    }

    return { mainText: `${sign}${v}%`, subText: subMap[gate.kind] };
  }

  private drawForkDividerBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    time: number,
  ): void {
    ctx.save();
    const pulse = 0.8 + 0.2 * Math.sin(time * 7);

    // Vertical split-fork neon rail accent
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 28);
    ctx.lineTo(x, y + 28);
    ctx.stroke();

    // Diamond/hex badge
    ctx.fillStyle = '#0c0820';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 15);
    ctx.lineTo(x + 20, y);
    ctx.lineTo(x, y + 15);
    ctx.lineTo(x - 20, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = `900 9.5px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('OR', x, y + 0.5);

    // Tiny split chevrons pointing left & right
    ctx.fillStyle = '#00f0ff';
    ctx.font = `900 9px ${FONT_MONO}`;
    ctx.fillText('◄', x - 25, y + 0.5);
    ctx.fillText('►', x + 25, y + 0.5);

    ctx.restore();
  }

  // =========================================================================
  // 4. SHIELD BARRIERS, EXPLOSIVE BARRELS, ARMORED & VAULT CRATES (P1-2)
  // =========================================================================

  private drawBarriers(ctx: CanvasRenderingContext2D, state: RenderState): void {
    for (const b of state.barriers) {
      if (b.broken) continue;
      this.drawShieldBarrier(ctx, b, state.time);
    }
  }

  private drawShieldBarrier(ctx: CanvasRenderingContext2D, b: ShieldBarrier, time: number): void {
    ctx.save();
    const left = b.x - b.w / 2;
    const top = b.y - b.h / 2;
    const pulse = 0.8 + 0.2 * Math.sin(time * 9);

    // Outer cyan glow aura
    ctx.fillStyle = `rgba(0, 240, 255, ${0.18 * pulse})`;
    this.roundRect(ctx, left - 4, top - 4, b.w + 8, b.h + 8, 6);
    ctx.fill();

    // Translucent cyan energy wall body
    ctx.fillStyle = b.hitFlash > 0 ? 'rgba(255, 255, 255, 0.72)' : 'rgba(6, 182, 212, 0.34)';
    this.roundRect(ctx, left, top, b.w, b.h, 4);
    ctx.fill();

    // Hexagonal lattice pattern inside barrier
    ctx.save();
    this.roundRect(ctx, left, top, b.w, b.h, 4);
    ctx.clip();
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.55)';
    ctx.lineWidth = 1;
    const hexR = 7;
    const stepX = hexR * 2.1;
    for (let hx = left + hexR; hx < left + b.w + hexR; hx += stepX) {
      this.strokeHexagon(ctx, hx, b.y, hexR);
    }
    ctx.restore();

    // Top & bottom bright plasma edges
    ctx.strokeStyle = b.hitFlash > 0 ? '#ffffff' : '#67e8f9';
    ctx.lineWidth = 2.2;
    this.roundRect(ctx, left, top, b.w, b.h, 4);
    ctx.stroke();

    // Heavy metallic emitter posts on left & right ends
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2;
    this.roundRect(ctx, left - 6, top - 3, 10, b.h + 6, 3);
    ctx.fill();
    ctx.stroke();
    this.roundRect(ctx, left + b.w - 4, top - 3, 10, b.h + 6, 3);
    ctx.fill();
    ctx.stroke();

    // Emitter cores
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(left - 3, b.y - 3, 4, 6);
    ctx.fillRect(left + b.w - 1, b.y - 3, 4, 6);

    // SHIELD label + HP bar
    const hpPct = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
    const barW = Math.min(b.w - 12, 86);
    const barY = top - 11;

    ctx.fillStyle = 'rgba(7, 5, 18, 0.85)';
    ctx.fillRect(b.x - barW / 2, barY, barW, 5);
    ctx.fillStyle = '#00f0ff';
    ctx.fillRect(b.x - barW / 2 + 1, barY + 1, (barW - 2) * hpPct, 3);

    ctx.font = `800 8.5px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = INK_DARK;
    ctx.strokeText('SHIELD · PIERCE', b.x, barY - 1);
    ctx.fillStyle = '#67e8f9';
    ctx.fillText('SHIELD · PIERCE', b.x, barY - 1);

    ctx.restore();
  }

  private drawBarrels(ctx: CanvasRenderingContext2D, state: RenderState): void {
    for (const barrel of state.barrels) {
      if (barrel.detonated) continue;
      this.drawExplosiveBarrel(ctx, barrel, state.time);
    }
  }

  private drawExplosiveBarrel(
    ctx: CanvasRenderingContext2D,
    barrel: ExplosiveBarrel,
    time: number,
  ): void {
    ctx.save();
    const damaged = barrel.hp < barrel.maxHp;
    const dmgRatio = 1 - Math.max(0, barrel.hp / Math.max(1, barrel.maxHp));
    const pulse = 0.5 + 0.5 * Math.sin(time * (damaged ? 16 : 6));
    const elMeta = barrel.element ? ELEMENT_META[barrel.element] : null;
    const blastColor = elMeta ? elMeta.color : '#ff4500';
    const glowAccent = elMeta ? elMeta.glowColor : '#fde047';

    // Blast radius preview shimmer when damaged
    if (damaged) {
      ctx.save();
      ctx.fillStyle = this.hexToRgba(blastColor, 0.06 + dmgRatio * 0.08 + pulse * 0.04);
      ctx.beginPath();
      ctx.arc(barrel.x, barrel.y, barrel.blastRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = this.hexToRgba(blastColor, 0.42 + pulse * 0.35);
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -time * 32;
      ctx.beginPath();
      ctx.arc(barrel.x, barrel.y, barrel.blastRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    const r = barrel.radius;
    const w = r * 1.55;
    const h = r * 2.05;

    // Ground glow
    ctx.fillStyle = this.hexToRgba(blastColor, 0.24 + pulse * 0.14);
    ctx.beginPath();
    ctx.ellipse(barrel.x, barrel.y + h * 0.35, w * 0.72, r * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    // Canister body (cel-shaded elemental or hazard orange/crimson)
    const bodyGrad = ctx.createLinearGradient(barrel.x - w / 2, barrel.y, barrel.x + w / 2, barrel.y);
    if (elMeta) {
      bodyGrad.addColorStop(0, '#0f172a');
      bodyGrad.addColorStop(0.32, elMeta.color);
      bodyGrad.addColorStop(0.68, elMeta.glowColor);
      bodyGrad.addColorStop(1, '#0c1220');
    } else {
      bodyGrad.addColorStop(0, '#9a3412');
      bodyGrad.addColorStop(0.35, '#f97316');
      bodyGrad.addColorStop(0.7, '#ef4444');
      bodyGrad.addColorStop(1, '#7f1d1d');
    }
    ctx.fillStyle = barrel.hitFlash > 0 ? '#ffffff' : bodyGrad;
    this.roundRect(ctx, barrel.x - w / 2, barrel.y - h / 2, w, h, 7);
    ctx.fill();

    // Warning stripe band across middle (or clean dark elemental band)
    ctx.save();
    this.roundRect(ctx, barrel.x - w / 2, barrel.y - h / 2, w, h, 7);
    ctx.clip();
    if (elMeta) {
      ctx.fillStyle = 'rgba(7, 5, 18, 0.8)';
      ctx.fillRect(barrel.x - w / 2, barrel.y - 8, w, 16);
      ctx.fillStyle = elMeta.color;
      ctx.fillRect(barrel.x - w / 2, barrel.y - 8, w, 1.8);
      ctx.fillRect(barrel.x - w / 2, barrel.y + 6.2, w, 1.8);
    } else {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(barrel.x - w / 2, barrel.y - 6, w, 12);
      ctx.fillStyle = '#09071a';
      for (let sx = -w; sx < w; sx += 9) {
        ctx.beginPath();
        ctx.moveTo(barrel.x + sx, barrel.y - 6);
        ctx.lineTo(barrel.x + sx + 4.5, barrel.y - 6);
        ctx.lineTo(barrel.x + sx - 1, barrel.y + 6);
        ctx.lineTo(barrel.x + sx - 5.5, barrel.y + 6);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Metallic caps
    ctx.fillStyle = '#27272a';
    ctx.fillRect(barrel.x - w / 2, barrel.y - h / 2, w, 6);
    ctx.fillRect(barrel.x - w / 2, barrel.y + h / 2 - 6, w, 6);
    ctx.restore();

    // Bold Borderlands ink outline
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    this.roundRect(ctx, barrel.x - w / 2, barrel.y - h / 2, w, h, 7);
    ctx.stroke();

    // Crisp colored rim + center badge glyph for elemental barrels
    if (elMeta) {
      ctx.strokeStyle = elMeta.color;
      ctx.lineWidth = 1.4;
      this.roundRect(ctx, barrel.x - w / 2 + 1, barrel.y - h / 2 + 1, w - 2, h - 2, 6);
      ctx.stroke();

      ctx.fillStyle = 'rgba(7, 5, 18, 0.94)';
      ctx.strokeStyle = elMeta.glowColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(barrel.x, barrel.y, 9.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = elMeta.glowColor;
      ctx.font = `900 11px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(elMeta.icon, barrel.x, barrel.y + 0.5);
    }

    // Pulsing warning icon dot on top cap
    ctx.fillStyle = pulse > 0.4 ? glowAccent : blastColor;
    ctx.beginPath();
    ctx.arc(barrel.x, barrel.y - h / 2 + 3, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Compact HP bar if damaged
    if (damaged) {
      const pct = Math.max(0, barrel.hp / Math.max(1, barrel.maxHp));
      const bw = w + 6;
      ctx.fillStyle = 'rgba(7, 5, 18, 0.85)';
      ctx.fillRect(barrel.x - bw / 2, barrel.y - h / 2 - 9, bw, 5);
      ctx.fillStyle = elMeta ? elMeta.color : '#fb923c';
      ctx.fillRect(barrel.x - bw / 2 + 1, barrel.y - h / 2 - 8, (bw - 2) * pct, 3);
    }

    ctx.restore();
  }

  private drawCrates(ctx: CanvasRenderingContext2D, state: RenderState): void {
    for (const crate of state.crates) {
      if (crate.kind === 'vault') {
        this.drawVaultCrate(ctx, crate, state.time);
      } else {
        this.drawArmoredCrate(ctx, crate, state.time);
      }
    }
  }

  private drawArmoredCrate(ctx: CanvasRenderingContext2D, crate: LootCrate, time: number): void {
    ctx.save();
    const meta = RARITY_TABLE[crate.rarity];
    const left = crate.x - crate.w / 2;
    const top = crate.y - crate.h / 2;
    const pulse = 0.8 + 0.2 * Math.sin(time * 5 + crate.id);

    // Rarity-colored underglow on road
    ctx.fillStyle = this.hexToRgba(meta.color, 0.28 * pulse);
    ctx.beginPath();
    ctx.ellipse(crate.x, crate.y + 5, crate.w * 0.62, crate.h * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cel-shaded chamfered supply chest body
    this.chamferRect(ctx, left, top, crate.w, crate.h, 8);
    ctx.fillStyle = crate.hitFlash > 0 ? '#ffffff' : '#18142e';
    ctx.fill();

    // Inner armored lid highlight & dark recess
    if (crate.hitFlash <= 0) {
      ctx.fillStyle = '#241e42';
      this.roundRect(ctx, left + 5, top + 5, crate.w - 10, crate.h * 0.44, 4);
      ctx.fill();

      // Rarity glowing horizontal energy seam
      ctx.fillStyle = meta.color;
      ctx.fillRect(left + 6, crate.y - 2, crate.w - 12, 4);

      // Center metallic latch clasp
      ctx.fillStyle = '#0f0c20';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 2;
      this.roundRect(ctx, crate.x - 10, crate.y - 7, 20, 14, 3);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.glowColor;
      ctx.fillRect(crate.x - 4, crate.y - 2, 8, 4);
    }

    // Thick Borderlands ink outline + neon trim
    this.chamferRect(ctx, left, top, crate.w, crate.h, 8);
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = crate.hitFlash > 0 ? '#ffffff' : meta.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Corner bracket highlights
    ctx.fillStyle = meta.color;
    ctx.fillRect(left + 3, top + 3, 7, 2.5);
    ctx.fillRect(left + crate.w - 10, top + 3, 7, 2.5);
    ctx.fillRect(left + 3, top + crate.h - 5.5, 7, 2.5);
    ctx.fillRect(left + crate.w - 10, top + crate.h - 5.5, 7, 2.5);

    // Crisp HP bar & rarity label (or Overclock charge bar once unlocked!)
    const barW = crate.w + 8;
    const barY = top - 13;

    if (crate.unlocked && !crate.overclocked) {
      const ocPct = Math.max(0, Math.min(1, crate.overclockCharge / Math.max(1, crate.overclockNeeded)));
      const nextRarity = bumpRarity(crate.rarity, 1);
      ctx.fillStyle = 'rgba(7, 5, 18, 0.92)';
      this.roundRect(ctx, crate.x - barW / 2, barY, barW, 8.5, 3);
      ctx.fill();
      const grad = ctx.createLinearGradient(crate.x - barW / 2, 0, crate.x + barW / 2, 0);
      grad.addColorStop(0, '#ff2bd6');
      grad.addColorStop(1, '#fbbf24');
      ctx.fillStyle = grad;
      this.roundRect(ctx, crate.x - barW / 2 + 1.5, barY + 1.5, Math.max(4, (barW - 3) * ocPct), 5.5, 2);
      ctx.fill();

      ctx.font = `900 8.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK_DARK;
      const ocLabel = `⚡ OC → ${RARITY_TABLE[nextRarity].label}`;
      ctx.strokeText(ocLabel, crate.x, barY - 2);
      ctx.fillStyle = '#ff2bd6';
      ctx.fillText(ocLabel, crate.x, barY - 2);
    } else {
      const hpPct = Math.max(0, Math.min(1, crate.hp / Math.max(1, crate.maxHp)));
      ctx.fillStyle = 'rgba(7, 5, 18, 0.88)';
      this.roundRect(ctx, crate.x - barW / 2, barY, barW, 8, 3);
      ctx.fill();

      ctx.fillStyle = meta.color;
      this.roundRect(ctx, crate.x - barW / 2 + 1.5, barY + 1.5, Math.max(0, (barW - 3) * hpPct), 5, 2);
      ctx.fill();

      ctx.font = `800 9.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK_DARK;
      const ocPip = crate.overclockEligible && !crate.overclocked ? ' +OC' : '';
      const label = `${meta.label}${ocPip} · ${Math.max(1, Math.ceil(crate.hp))}`;
      ctx.strokeText(label, crate.x, barY - 2);
      ctx.fillStyle = meta.color;
      ctx.fillText(label, crate.x, barY - 2);
    }

    ctx.restore();
  }

  private drawVaultCrate(ctx: CanvasRenderingContext2D, crate: LootCrate, time: number): void {
    ctx.save();
    const left = crate.x - crate.w / 2;
    const top = crate.y - crate.h / 2;
    const pulse = 0.72 + 0.28 * Math.sin(time * 7);

    // Prestige golden-holographic + cyan underglow aura
    const aura = ctx.createRadialGradient(
      crate.x,
      crate.y,
      crate.w * 0.15,
      crate.x,
      crate.y,
      crate.w * 0.9,
    );
    aura.addColorStop(0, `rgba(251, 191, 36, ${0.42 * pulse})`);
    aura.addColorStop(0.55, `rgba(0, 240, 255, ${0.24 * pulse})`);
    aura.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.ellipse(crate.x, crate.y, crate.w * 0.92, crate.h * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Heavy titanium/gold beveled VAULT chassis
    this.chamferRect(ctx, left, top, crate.w, crate.h, 11);
    const bodyGrad = ctx.createLinearGradient(left, top, left, top + crate.h);
    bodyGrad.addColorStop(0, '#2a1f44');
    bodyGrad.addColorStop(0.5, '#191430');
    bodyGrad.addColorStop(1, '#261a38');
    ctx.fillStyle = crate.hitFlash > 0 ? '#ffffff' : bodyGrad;
    ctx.fill();

    if (crate.hitFlash <= 0) {
      // Gold armored shoulder trim bars
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(left + 10, top + 3, crate.w - 20, 4);
      ctx.fillRect(left + 10, top + crate.h - 7, crate.w - 20, 4);

      // Cyan side holo-latches
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(left + 4, crate.y - 10, 4, 20);
      ctx.fillRect(left + crate.w - 8, crate.y - 10, 4, 20);

      // Pulsing central hexagonal energy lock
      ctx.save();
      ctx.translate(crate.x, crate.y);
      ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
      this.fillHexagon(ctx, 0, 0, 16 + pulse * 2);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      this.strokeHexagon(ctx, 0, 0, 14);

      ctx.rotate(time * 1.4);
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.6;
      this.strokeHexagon(ctx, 0, 0, 9);

      // Bright core keyhole diamond
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Thick Borderlands outline + gold/cyan double border
    this.chamferRect(ctx, left, top, crate.w, crate.h, 11);
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = crate.hitFlash > 0 ? '#ffffff' : '#fbbf24';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Segmented 4-bar armor meter above Vault
    const hpPct = Math.max(0, Math.min(1, crate.hp / Math.max(1, crate.maxHp)));
    const barW = crate.w + 14;
    const barY = top - 15;
    const segments = 4;
    const gap = 2.5;
    const segW = (barW - gap * (segments - 1)) / segments;

    ctx.fillStyle = 'rgba(7, 5, 18, 0.9)';
    this.roundRect(ctx, crate.x - barW / 2 - 2, barY - 2, barW + 4, 11, 4);
    ctx.fill();

    for (let i = 0; i < segments; i++) {
      const sx = crate.x - barW / 2 + i * (segW + gap);
      const segStart = i / segments;
      const segEnd = (i + 1) / segments;
      const fillRatio = Math.max(0, Math.min(1, (hpPct - segStart) / (segEnd - segStart)));

      ctx.fillStyle = 'rgba(51, 65, 85, 0.6)';
      ctx.fillRect(sx, barY, segW, 7);
      if (fillRatio > 0) {
        ctx.fillStyle = i % 2 === 0 ? '#fbbf24' : '#00f0ff';
        ctx.fillRect(sx, barY, segW * fillRatio, 7);
      }
    }

    // Floating VAULT · DRAFT header pill badge
    const pillW = 94;
    const pillH = 16;
    const pillY = barY - pillH - 4;
    ctx.fillStyle = 'rgba(12, 8, 28, 0.94)';
    this.roundRect(ctx, crate.x - pillW / 2, pillY, pillW, pillH, 5);
    ctx.fill();
    ctx.strokeStyle = pulse > 0.85 ? '#00f0ff' : '#fbbf24';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = `900 9px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VAULT · DRAFT', crate.x, pillY + pillH / 2 + 0.5);

    ctx.restore();
  }

  // =========================================================================
  // 5. INSTANT LANE DROPS & BORDERLANDS RARITY BEAMS (P1-4)
  // =========================================================================

  private drawDrops(ctx: CanvasRenderingContext2D, state: RenderState): void {
    for (const drop of state.drops) {
      if (drop.collected) continue;
      if (drop.kind === 'scrap') {
        this.drawScrapDrop(ctx, drop, state.time);
      } else {
        this.drawWeaponDrop(ctx, drop, state.weapon.dps, state.scrapMult, state.time);
      }
    }
  }

  private drawScrapDrop(ctx: CanvasRenderingContext2D, drop: LootDrop, time: number): void {
    ctx.save();

    // Magnet zip trail when pulling toward Hero
    if (drop.magnetized) {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(drop.x, drop.y);
      ctx.lineTo(drop.x - drop.vx * 0.045, drop.y - drop.vy * 0.045);
      ctx.stroke();
    }

    ctx.translate(drop.x, drop.y);
    ctx.rotate(time * 3.5 + drop.id);

    // Glow halo
    ctx.fillStyle = 'rgba(251, 191, 36, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();

    // Hexagonal amber scrap shard
    ctx.fillStyle = '#f59e0b';
    this.fillHexagon(ctx, 0, 0, 6.8);
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 1.8;
    this.strokeHexagon(ctx, 0, 0, 6.8);

    // Bright pale-gold center facet
    ctx.fillStyle = '#fef08a';
    this.fillHexagon(ctx, 0, 0, 3.2);

    ctx.restore();
  }

  private drawSparkleStar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    outerR: number,
    color: string,
  ): void {
    const innerR = outerR * 0.3;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const angle = (i * Math.PI) / 4;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawAutoScrapWeaponDrop(
    ctx: CanvasRenderingContext2D,
    drop: LootDrop,
    weapon: Weapon,
    equippedDps: number,
    effectiveScrap: number,
    time: number,
  ): void {
    const pulse = 0.8 + 0.2 * Math.sin(time * 7 + drop.pulse);
    const beamH = 175;
    const beamW = 30;

    ctx.save();

    // Radiant golden light pillar (distinct bright coin gold vs Legendary orange)
    const beamGrad = ctx.createLinearGradient(drop.x, drop.y, drop.x, drop.y - beamH);
    beamGrad.addColorStop(0, 'rgba(253, 224, 71, 0.92)');
    beamGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.42)');
    beamGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(drop.x - beamW * 0.55, drop.y);
    ctx.lineTo(drop.x - beamW * 0.22, drop.y - beamH);
    ctx.lineTo(drop.x + beamW * 0.22, drop.y - beamH);
    ctx.lineTo(drop.x + beamW * 0.55, drop.y);
    ctx.closePath();
    ctx.fill();

    // Bright white-gold central core pillar
    const coreGrad = ctx.createLinearGradient(drop.x, drop.y, drop.x, drop.y - beamH * 0.88);
    coreGrad.addColorStop(0, 'rgba(255, 255, 240, 0.95)');
    coreGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.65)');
    coreGrad.addColorStop(1, 'rgba(255, 255, 240, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(drop.x - 2.75, drop.y - beamH * 0.88, 5.5, beamH * 0.88);

    // Rising golden sparkle motes inside the beam
    for (let k = 0; k < 5; k++) {
      const progress = ((time * 58 + drop.id * 23 + k * 35) % beamH) / beamH;
      const sy = drop.y - progress * beamH;
      const sway = Math.sin(time * 4.5 + k * 1.9 + drop.id) * (8 - progress * 3);
      const twinkle = 0.55 + 0.45 * Math.sin(time * 10 + k * 2.3);
      const starR = (2.6 + (k % 2) * 1.4) * twinkle * (1 - progress * 0.45);
      ctx.globalAlpha = Math.max(0.15, (1 - progress) * 0.95);
      this.drawSparkleStar(ctx, drop.x + sway, sy, starR, k % 2 === 0 ? '#fef9c3' : '#fde047');
    }
    ctx.globalAlpha = 1;

    // Golden ground halo + crisp outer ring
    ctx.fillStyle = `rgba(250, 204, 21, ${(0.34 * pulse).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(drop.x, drop.y + 4, 24 * pulse, 11 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Shining gold coin medallion (replaces gun silhouette)
    const coinGrad = ctx.createRadialGradient(drop.x - 5, drop.y - 5, 2, drop.x, drop.y, 17);
    coinGrad.addColorStop(0, '#fef9c3');
    coinGrad.addColorStop(0.55, '#facc15');
    coinGrad.addColorStop(1, '#d97706');
    ctx.fillStyle = coinGrad;
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner embossed coin rim
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.65)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, 12.8, 0, Math.PI * 2);
    ctx.stroke();

    // Upper-left specular glint arc
    ctx.strokeStyle = '#fef9c3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, 14.5, Math.PI * 1.08, Math.PI * 1.48);
    ctx.stroke();

    // Bold dark-bronze $ emblem
    ctx.fillStyle = '#451a03';
    ctx.font = `900 18px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', drop.x, drop.y + 0.8);

    // 3 orbiting 4-point twinkle sparkles around the medallion
    for (let k = 0; k < 3; k++) {
      const ang = time * 2.2 + k * ((Math.PI * 2) / 3) + drop.pulse;
      const sx = drop.x + Math.cos(ang) * 21;
      const sy = drop.y + Math.sin(ang) * 21;
      const tw = 0.5 + 0.5 * Math.sin(time * 9 + k * 2.1);
      this.drawSparkleStar(ctx, sx, sy, 3.2 + tw * 2.2, '#fef9c3');
    }

    // Golden cash sign card clamped cleanly inside the highway
    const cardW = 136;
    const cardH = 58;
    const cardX = Math.max(
      ROAD_LEFT + 6,
      Math.min(ROAD_RIGHT - cardW - 6, drop.x - cardW / 2),
    );
    const cardY = drop.y - cardH - 24;

    // Warm dark-gold card background with diagonal animated gold shimmer
    ctx.save();
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.fillStyle = 'rgba(32, 20, 4, 0.94)';
    ctx.fill();
    ctx.clip();

    const shimmerOffset = ((time * 95 + drop.id * 40) % (cardW + 90)) - 45;
    const shimmerGrad = ctx.createLinearGradient(
      cardX + shimmerOffset - 24,
      cardY,
      cardX + shimmerOffset + 24,
      cardY + cardH,
    );
    shimmerGrad.addColorStop(0, 'rgba(254, 240, 138, 0)');
    shimmerGrad.addColorStop(0.5, 'rgba(254, 240, 138, 0.2)');
    shimmerGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = shimmerGrad;
    ctx.fillRect(cardX, cardY, cardW, cardH);

    // Solid left gold accent bar
    ctx.fillStyle = '#facc15';
    ctx.fillRect(cardX, cardY, 4, cardH);
    ctx.restore();

    // Gleaming bright gold card border
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 2;
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.stroke();

    // Line 1: $ AUTO-SCRAP (left) / $$$ (right)
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.font = `900 9.5px ${FONT_MONO}`;
    ctx.fillStyle = '#fde047';
    ctx.fillText('$ AUTO-SCRAP', cardX + 9, cardY + 5);

    ctx.textAlign = 'right';
    ctx.font = `900 9px ${FONT_MONO}`;
    ctx.fillStyle = '#facc15';
    ctx.fillText('$$$', cardX + cardW - 7, cardY + 5.5);

    // Line 2: +XX RUN SCRAP
    ctx.textAlign = 'left';
    ctx.font = `900 11px ${FONT_DISPLAY}`;
    ctx.fillStyle = '#fef08a';
    ctx.fillText(`+${effectiveScrap} RUN SCRAP`, cardX + 9, cardY + 18);

    // Line 3: Dropped item summary & DPS loss %
    const lossPct = equippedDps > 0 ? Math.round(((equippedDps - weapon.dps) / equippedDps) * 100) : 0;
    const rarityShort = RARITY_TABLE[weapon.rarity].label.slice(0, 4);
    const shortLabel = weapon.shortName.length > 7 ? weapon.shortName.slice(0, 7) : weapon.shortName;
    ctx.font = `700 8px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(253, 224, 71, 0.75)';
    ctx.fillText(`[${rarityShort}] ${shortLabel} · -${lossPct}%`, cardX + 9, cardY + 33);

    // Line 4: Explicit cash-out hint
    ctx.font = `800 8px ${FONT_MONO}`;
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('TOUCH OR PASS = CASH', cardX + 9, cardY + 45);

    ctx.restore();
  }

  private drawWeaponDrop(
    ctx: CanvasRenderingContext2D,
    drop: LootDrop,
    equippedDps: number,
    scrapMult: number,
    time: number,
  ): void {
    const weapon = drop.weapon;
    if (!weapon) return;

    const effectiveScrap = Math.max(1, Math.round(drop.scrapAmount * scrapMult));
    if (isAutoScrapWeapon(weapon.dps, equippedDps, weapon.rarity)) {
      this.drawAutoScrapWeaponDrop(ctx, drop, weapon, equippedDps, effectiveScrap, time);
      return;
    }

    const meta = RARITY_TABLE[drop.rarity];
    const pulse = 0.78 + 0.22 * Math.sin(time * 6 + drop.pulse);
    const isGlitched = drop.rarity === 'glitched';
    const isHighTier = drop.rarity === 'epic' || drop.rarity === 'legendary' || isGlitched;
    const beamH = isGlitched ? 205 : isHighTier ? 185 : drop.rarity === 'rare' ? 150 : 125;
    const beamW = isGlitched ? 30 : isHighTier ? 26 : 18;
    const glitchJitter = isGlitched ? Math.sin(time * 38 + drop.id) * 2.1 : 0;

    ctx.save();

    if (isGlitched) {
      // Flickering dual-offset crimson (#ff1e56) + cyan (#00f0ff) Glitched loot pillar
      const cyanGrad = ctx.createLinearGradient(drop.x - 5 + glitchJitter, drop.y, drop.x - 5, drop.y - beamH * 0.92);
      cyanGrad.addColorStop(0, this.hexToRgba(GLITCH_ACCENT_CYAN, 0.78));
      cyanGrad.addColorStop(0.5, this.hexToRgba(GLITCH_ACCENT_CYAN, 0.3));
      cyanGrad.addColorStop(1, this.hexToRgba(GLITCH_ACCENT_CYAN, 0));
      ctx.fillStyle = cyanGrad;
      ctx.beginPath();
      ctx.moveTo(drop.x - beamW * 0.45 - 4 + glitchJitter, drop.y);
      ctx.lineTo(drop.x - beamW * 0.2 - 3, drop.y - beamH * 0.92);
      ctx.lineTo(drop.x + beamW * 0.16 - 3, drop.y - beamH * 0.92);
      ctx.lineTo(drop.x + beamW * 0.35 - 4 + glitchJitter, drop.y);
      ctx.closePath();
      ctx.fill();
    }

    // Dramatic Borderlands vertical glowing rarity beam shooting upward
    const beamOriginX = drop.x + (isGlitched ? 3 - glitchJitter : 0);
    const beamGrad = ctx.createLinearGradient(beamOriginX, drop.y, beamOriginX, drop.y - beamH);
    beamGrad.addColorStop(0, meta.beamColor);
    beamGrad.addColorStop(0.55, this.hexToRgba(isGlitched ? GLITCH_COLOR : meta.color, isHighTier ? 0.46 : 0.26));
    beamGrad.addColorStop(1, this.hexToRgba(meta.color, 0));

    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beamOriginX - beamW * 0.55, drop.y);
    ctx.lineTo(beamOriginX - beamW * 0.22, drop.y - beamH);
    ctx.lineTo(beamOriginX + beamW * 0.22, drop.y - beamH);
    ctx.lineTo(beamOriginX + beamW * 0.55, drop.y);
    ctx.closePath();
    ctx.fill();

    // White-hot narrow central light pillar
    const coreGrad = ctx.createLinearGradient(drop.x, drop.y, drop.x, drop.y - beamH * 0.82);
    coreGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    coreGrad.addColorStop(0.4, this.hexToRgba(meta.glowColor, 0.55));
    coreGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(drop.x - 2.2 + glitchJitter * 0.4, drop.y - beamH * 0.82, 4.4, beamH * 0.82);

    // Pulsing ground pad ring
    ctx.fillStyle = this.hexToRgba(meta.color, 0.26 * pulse);
    ctx.beginPath();
    ctx.ellipse(drop.x, drop.y + 4, 22 * pulse, 10 * pulse, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isGlitched) {
      ctx.strokeStyle = this.hexToRgba(GLITCH_ACCENT_CYAN, 0.65 * pulse);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(drop.x + glitchJitter * 0.6, drop.y + 4, 26 * pulse, 12 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Pulsing weapon core medallion
    ctx.fillStyle = '#0c0820';
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Distinct stylized mini-silhouette for each weapon archetype
    this.drawWeaponMiniSilhouette(ctx, weapon.archetype, drop.x, drop.y, meta.color);

    // Compact dark floating loot info card clamped neatly inside highway
    const cardW = 142;
    const cardH = 58;
    const cardX = Math.max(
      ROAD_LEFT + 6,
      Math.min(ROAD_RIGHT - cardW - 6, drop.x - cardW / 2),
    );
    const cardY = drop.y - cardH - 22;

    if (isGlitched) {
      // Chromatic cyan offset shadow border behind card
      ctx.strokeStyle = this.hexToRgba(GLITCH_ACCENT_CYAN, 0.8);
      ctx.lineWidth = 1.8;
      this.roundRect(ctx, cardX - 2.2, cardY - 1.5, cardW, cardH, 6);
      ctx.stroke();
    }

    // Card background
    ctx.fillStyle = isGlitched ? 'rgba(20, 4, 16, 0.95)' : 'rgba(9, 7, 24, 0.93)';
    this.roundRect(ctx, cardX, cardY, cardW, cardH, 6);
    ctx.fill();

    // Rarity left/top accent border
    ctx.strokeStyle = isGlitched ? GLITCH_COLOR : meta.color;
    ctx.lineWidth = isHighTier ? 2 : 1.5;
    ctx.stroke();

    ctx.fillStyle = isGlitched ? GLITCH_COLOR : meta.color;
    ctx.fillRect(cardX + 1, cardY + 1, 4, cardH - 2);

    // Line 1: [RARITY] SHORT (left) + Manufacturer code pill (right)
    const rarityShort = isGlitched ? 'GLIT' : meta.label.slice(0, 4);
    const mfg = MANUFACTURER_TABLE[weapon.manufacturer];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `900 8.5px ${FONT_MONO}`;
    ctx.fillStyle = isGlitched ? '#ff4d7a' : meta.color;
    ctx.fillText(`[${rarityShort}]`, cardX + 9, cardY + 5);

    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 9.5px ${FONT_DISPLAY}`;
    ctx.fillText(`LV.${weapon.level} ${weapon.shortName}`, cardX + 44, cardY + 4.5, 63);

    const mfgW = 24;
    const mfgH = 11;
    const mfgX = cardX + cardW - mfgW - 5;
    const mfgY = cardY + 4;
    ctx.fillStyle = this.hexToRgba(mfg.color, 0.16);
    this.roundRect(ctx, mfgX, mfgY, mfgW, mfgH, 3);
    ctx.fill();
    ctx.strokeStyle = mfg.color;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 7px ${FONT_MONO}`;
    ctx.fillStyle = mfg.color;
    ctx.fillText(mfg.code, mfgX + mfgW / 2, mfgY + mfgH / 2 + 0.4);

    // Line 2: Element pill (CRYO / SHK / PLS / CORR / KIN) + concise tag badge(s) or Glitch Quirk tag
    const elMeta = weapon.element ? ELEMENT_META[weapon.element] : null;
    const elLabel = weapon.element && elMeta ? `${elMeta.icon} ${DROP_ELEMENT_SHORT[weapon.element]}` : 'KIN';
    const elColor = elMeta ? elMeta.color : '#94a3b8';
    const elW = weapon.element ? 40 : 25;
    const elH = 11.5;
    const elX = cardX + 9;
    const elY = cardY + 18;

    ctx.fillStyle = this.hexToRgba(elColor, elMeta ? 0.2 : 0.14);
    this.roundRect(ctx, elX, elY, elW, elH, 3);
    ctx.fill();
    ctx.strokeStyle = elColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `900 7px ${FONT_MONO}`;
    ctx.fillStyle = elMeta ? elMeta.glowColor : '#cbd5e1';
    ctx.fillText(elLabel, elX + elW / 2, elY + elH / 2 + 0.4);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const quirkTag =
      isGlitched && weapon.glitchQuirk ? GLITCH_QUIRKS[weapon.glitchQuirk].shortBadge : null;
    if (quirkTag || weapon.tagBadges.length > 0) {
      const badgeLine = quirkTag
        ? quirkTag
        : weapon.tagBadges.slice(0, 2).join(' · ');
      const tagX = elX + elW + 5;
      const maxTagW = Math.max(20, cardX + cardW - 6 - tagX);
      ctx.font = `800 8px ${FONT_MONO}`;
      ctx.fillStyle = isGlitched ? '#7ef9ff' : '#67e8f9';
      ctx.fillText(badgeLine, tagX, elY + 2, maxTagW);
    }

    // Line 3: DPS comparison arrow with % delta (green upgrade, warm amber within-20% swap)
    const diff = Math.round(weapon.dps - equippedDps);
    const pct = equippedDps > 0 ? Math.round((diff / equippedDps) * 100) : 0;
    const isUpgrade = diff >= 0;
    const diffStr = isUpgrade ? `▲ +${diff} DPS (+${pct}%)` : `▼ ${diff} DPS (${pct}%)`;
    ctx.font = `900 8.8px ${FONT_MONO}`;
    ctx.fillStyle = isUpgrade ? '#4ade80' : '#fb923c';
    ctx.fillText(diffStr, cardX + 9, cardY + 33, cardW - 14);

    // Line 4: subtle MISS = +XX SCRAP hint
    ctx.font = `700 8px ${FONT_MONO}`;
    ctx.fillStyle = 'rgba(252, 211, 77, 0.85)';
    ctx.fillText(`MISS = +${effectiveScrap} SCRAP`, cardX + 9, cardY + 45);

    ctx.restore();
  }

  private drawWeaponMiniSilhouette(
    ctx: CanvasRenderingContext2D,
    archetype: WeaponArchetypeId,
    cx: number,
    cy: number,
    accentColor: string,
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 1.4;

    switch (archetype) {
      case 'pulse_repeater': {
        // Twin-barrel cyber-carbine
        ctx.fillRect(-9, -4, 15, 3);
        ctx.fillRect(-9, 1, 15, 3);
        ctx.fillStyle = accentColor;
        ctx.fillRect(5, -4, 5, 2.5);
        ctx.fillRect(5, 1.5, 5, 2.5);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(-7, 3, 4, 5);
        break;
      }
      case 'prism_scattergun': {
        // Wide flared triple-emitter sci-fi shotgun
        ctx.beginPath();
        ctx.moveTo(-10, -2);
        ctx.lineTo(2, -5);
        ctx.lineTo(10, -8);
        ctx.lineTo(10, 8);
        ctx.lineTo(2, 5);
        ctx.lineTo(-10, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accentColor;
        ctx.fillRect(6, -6, 3, 12);
        break;
      }
      case 'volt_rail_lance': {
        // Long needle-thin twin-rail lance
        ctx.fillRect(-11, -2.5, 9, 5);
        ctx.fillStyle = accentColor;
        ctx.fillRect(-2, -3.5, 13, 2);
        ctx.fillRect(-2, 1.5, 13, 2);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, -1, 11, 2);
        break;
      }
      case 'gyro_rocket_pod': {
        // Boxy multi-tube shoulder rocket pod
        this.roundRect(ctx, -9, -7, 18, 14, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = accentColor;
        ctx.beginPath();
        ctx.arc(-3, -2.5, 2.2, 0, Math.PI * 2);
        ctx.arc(3.5, -2.5, 2.2, 0, Math.PI * 2);
        ctx.arc(-3, 2.8, 2.2, 0, Math.PI * 2);
        ctx.arc(3.5, 2.8, 2.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'ricochet_disc': {
        // Spinning glowing Outrun disc ring icon
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, -0.8, 1.0);
        ctx.stroke();
        break;
      }
      case 'arc_coil': {
        // Tesla arc coil lightning icon
        ctx.fillRect(-8, -3.5, 7, 7);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-1, 0);
        ctx.lineTo(3, -5);
        ctx.lineTo(5, 1);
        ctx.lineTo(9, -3);
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  // =========================================================================
  // 6. ALL ENEMY SILHOUETTES + TETHERS + 3 MULTI-PART ACT BOSSES (P1-6 / P3-8 / P3-9)
  // =========================================================================

  private drawShieldPylonTethers(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const aliveMap = new Map<number, Enemy>();
    let hasPylon = false;
    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      aliveMap.set(enemy.id, enemy);
      if (enemy.kind === 'shield_pylon_drone' && enemy.pylonTargets && enemy.pylonTargets.length > 0) {
        hasPylon = true;
      }
    }
    if (!hasPylon) return;

    ctx.save();
    const pulse = 0.65 + 0.35 * Math.sin(state.time * 10);
    for (const pylon of state.enemies) {
      if (pylon.dead || pylon.kind !== 'shield_pylon_drone' || !pylon.pylonTargets) continue;
      for (const targetId of pylon.pylonTargets) {
        const target = aliveMap.get(targetId);
        if (!target) continue;

        // Soft pulsing aurora-teal outer tether beam
        ctx.strokeStyle = `rgba(20, 184, 166, ${0.32 * pulse})`;
        ctx.lineWidth = 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pylon.x, pylon.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();

        // Crisp flowing inner teal tether line
        ctx.strokeStyle = '#5eead4';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 6]);
        ctx.lineDashOffset = -state.time * 42;
        ctx.beginPath();
        ctx.moveTo(pylon.x, pylon.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Subtle anchor pulse dot on target
        ctx.fillStyle = 'rgba(94, 234, 212, 0.72)';
        ctx.beginPath();
        ctx.arc(target.x, target.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, state: RenderState): void {
    for (const enemy of state.enemies) {
      if (enemy.dead) continue;
      this.drawEnemy(
        ctx,
        enemy,
        state.time,
        state.meridianLockTargetId,
        state.meridianLockStacks,
      );
    }
  }

  private drawEnemy(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    time: number,
    meridianLockTargetId: number | null,
    meridianLockStacks: number,
  ): void {
    ctx.save();
    const cfg = ENEMY_CONFIGS[e.kind];
    const flash = e.hitFlash > 0;

    // Ground drop shadow
    ctx.fillStyle = 'rgba(4, 2, 12, 0.52)';
    ctx.beginPath();
    ctx.ellipse(e.x, e.y + e.radius * 0.58, e.radius * 0.85, e.radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle threat-tier silhouette rim (keeps Swarm Runners clean while surfacing deeper threats)
    if (e.isEliteVariant || e.tier === 'overcharged' || e.tier === 'apex') {
      const pulse = 0.45 + 0.35 * Math.sin(time * 9 + e.id);
      ctx.save();
      ctx.strokeStyle =
        e.tier === 'apex'
          ? `rgba(255, 123, 0, ${pulse + 0.15})`
          : `rgba(232, 121, 249, ${pulse})`;
      ctx.lineWidth = e.isEliteVariant ? 2.6 : 1.9;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + (e.isEliteVariant ? 4.5 : 3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (
      e.tier === 'armored' &&
      (e.kind === 'barrier_bruiser' ||
        e.kind === 'lane_sniper' ||
        e.kind === 'mini_boss' ||
        e.kind === 'vault_guardian_mech')
    ) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Translucent elemental status rim/ring tint (20-26%, never washes out threat tier silhouette)
    if (e.status && e.status.recentElements.length > 0) {
      const primaryEl = e.status.recentElements[0];
      const elMeta = ELEMENT_META[primaryEl];
      const heavyStack = e.status.plasmaStacks >= 3 || e.status.corrosiveStacks >= 2;
      ctx.save();
      ctx.fillStyle = elMeta.tintRgba;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + (heavyStack ? 3 : 1.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = this.hexToRgba(elMeta.color, heavyStack ? 0.58 : 0.34);
      ctx.lineWidth = heavyStack ? 2.6 : 1.6;
      ctx.stroke();
      ctx.restore();
    }

    // Pulsing melee engagement warning ring when attacking the squad at the Defense Line
    if (e.engaged) {
      const atkPulse = (e.attackFlash ?? 0) > 0 ? 1 : 0.45 + 0.35 * Math.sin(time * 14 + e.id);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 46, 99, ${atkPulse})`;
      ctx.lineWidth = (e.attackFlash ?? 0) > 0 ? 3.2 : 1.8;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + ((e.attackFlash ?? 0) > 0 ? 7 : 4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const lungeY = (e.attackFlash ?? 0) > 0 ? 6 : 0;
    if (lungeY > 0) ctx.translate(0, lungeY);

    switch (e.kind) {
      case 'swarm_runner':
        this.drawSwarmRunner(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'barrier_bruiser':
        this.drawBarrierBruiser(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'bomb_bot':
        this.drawBombBot(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'lane_sniper':
        this.drawLaneSniper(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'loot_speeder':
        this.drawLootSpeeder(ctx, e, flash, time);
        break;
      case 'mini_boss':
        this.drawMiniBoss(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'shield_pylon_drone':
        this.drawShieldPylonDrone(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'solar_prism_turret':
        this.drawSolarPrismTurret(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
      case 'vault_guardian_mech':
        this.drawVaultGuardianMech(ctx, e, cfg.primaryColor, cfg.accentColor, flash, time);
        break;
    }

    // Meridian Smart-Lock rotating corner bracket reticle + stack badge
    if (e.id === meridianLockTargetId && meridianLockStacks > 0) {
      this.drawMeridianLockReticle(ctx, e.x, e.y, e.radius, meridianLockStacks, time);
    }

    // Enemy HP, Shield bars & max 2 elemental status pips
    this.drawEnemyHealthBar(ctx, e, cfg.primaryColor);

    ctx.restore();
  }

  private drawMeridianLockReticle(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    stacks: number,
    time: number,
  ): void {
    const rr = radius + 8 + Math.sin(time * 12) * 1.4;
    const arm = 7;

    ctx.save();
    ctx.translate(x, y);
    ctx.save();
    ctx.rotate(time * 1.4);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(rr - arm, -rr);
      ctx.lineTo(rr, -rr);
      ctx.lineTo(rr, -rr + arm);
      ctx.stroke();
    }
    ctx.restore();

    // Compact ×N stack badge at lower-right corner of reticle
    const bx = rr * 0.72;
    const by = rr * 0.72;
    ctx.fillStyle = 'rgba(7, 16, 36, 0.94)';
    this.roundRect(ctx, bx - 10, by - 7, 20, 14, 4);
    ctx.fill();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = '#e0f2fe';
    ctx.font = `900 8px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`×${stacks}`, bx, by + 0.5);
    ctx.restore();
  }

  private drawSwarmRunner(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const tilt = Math.sin(time * 8 + e.wobblePhase) * 0.08;
    ctx.rotate(tilt);
    const r = e.radius;

    // Rear thruster flame trail
    const flameLen = r * (0.7 + 0.35 * Math.sin(time * 28 + e.id));
    ctx.fillStyle = 'rgba(255, 154, 60, 0.65)';
    ctx.beginPath();
    ctx.moveTo(-4, -r * 0.6);
    ctx.lineTo(4, -r * 0.6);
    ctx.lineTo(0, -r * 0.6 - flameLen);
    ctx.closePath();
    ctx.fill();

    // Sleek angular hover-dart chassis pointing downward
    ctx.beginPath();
    ctx.moveTo(0, r * 1.05);
    ctx.lineTo(r * 0.92, -r * 0.55);
    ctx.lineTo(r * 0.32, -r * 0.85);
    ctx.lineTo(0, -r * 0.45);
    ctx.lineTo(-r * 0.32, -r * 0.85);
    ctx.lineTo(-r * 0.92, -r * 0.55);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : primary;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Inner armored spine & glowing visor slit
    if (!flash) {
      ctx.fillStyle = '#2d0a1e';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.55);
      ctx.lineTo(r * 0.36, -r * 0.25);
      ctx.lineTo(-r * 0.36, -r * 0.25);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.fillRect(-5, 0, 10, 3);
    }
    ctx.restore();
  }

  private drawBarrierBruiser(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;

    // Heavy armored violet shoulders & boxy mech chassis
    ctx.fillStyle = flash ? '#ffffff' : '#3b0764';
    this.chamferRect(ctx, -r * 0.95, -r * 0.72, r * 1.9, r * 1.32, 7);
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    ctx.stroke();

    if (!flash) {
      // Shoulder pauldrons
      ctx.fillStyle = primary;
      this.roundRect(ctx, -r * 0.98, -r * 0.58, r * 0.56, r * 0.9, 4);
      ctx.fill();
      ctx.stroke();
      this.roundRect(ctx, r * 0.42, -r * 0.58, r * 0.56, r * 0.9, 4);
      ctx.fill();
      ctx.stroke();

      // Glowing magenta optic visor
      ctx.fillStyle = '#ff2bd6';
      ctx.fillRect(-r * 0.34, -2, r * 0.68, 5);
    }

    // Prominent curved cyan frontal energy riot-shield whenever shieldHp > 0
    if (e.shieldHp > 0) {
      const pulse = 0.8 + 0.2 * Math.sin(time * 10 + e.id);
      ctx.save();
      ctx.strokeStyle = `rgba(0, 240, 255, ${0.35 * pulse})`;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 1.06, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();

      ctx.strokeStyle = flash ? '#ffffff' : accent;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 1.06, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 1.06, Math.PI * 0.28, Math.PI * 0.72);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawBombBot(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const pulse = 0.5 + 0.5 * Math.sin(time * 14 + e.id);

    // Pulsing volatile danger warning ring
    ctx.strokeStyle = `rgba(255, 46, 99, ${0.3 + pulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.18 + pulse * 0.18), 0, Math.PI * 2);
    ctx.stroke();

    // Spinning metallic spikes
    ctx.save();
    ctx.rotate(time * 3.8 + e.wobblePhase);
    ctx.fillStyle = flash ? '#ffffff' : '#27272a';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2;
    const spikes = 8;
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(-3.5, -r * 0.78);
      ctx.lineTo(3.5, -r * 0.78);
      ctx.lineTo(0, -r * 1.18);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Spherical hazard core body
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fillStyle = flash ? '#ffffff' : primary;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    // Glowing volatile inner reactor eye
    if (!flash) {
      ctx.fillStyle = pulse > 0.5 ? '#ff2e63' : accent;
      ctx.beginPath();
      ctx.arc(0, 0, r * (0.36 + pulse * 0.12), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawLaneSniper(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const charging = e.sniperState === 'aiming' || e.sniperState === 'firing';
    const pulse = 0.5 + 0.5 * Math.sin(time * 22);

    // Sharp magenta triangular turret-craft with twin forward rail prongs
    ctx.beginPath();
    ctx.moveTo(0, r * 1.15);
    ctx.lineTo(r * 0.95, -r * 0.72);
    ctx.lineTo(0, -r * 0.95);
    ctx.lineTo(-r * 0.95, -r * 0.72);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#3b0740';
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Forward rail prongs
    ctx.fillStyle = flash ? '#ffffff' : primary;
    ctx.fillRect(-r * 0.42, 0, 4.5, r * 1.1);
    ctx.fillRect(r * 0.42 - 4.5, 0, 4.5, r * 1.1);

    // Central glowing targeting lens
    if (charging) {
      ctx.fillStyle = `rgba(255, 43, 214, ${0.45 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(0, r * 0.25, r * 0.58, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = charging ? '#ffffff' : accent;
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, r * 0.22, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawLootSpeeder(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const dir = e.speederDir ?? (e.vx >= 0 ? 1 : -1);
    ctx.scale(dir, 1);

    const w = e.radius * 2.45;
    const h = e.radius * 1.05;
    const pulse = 0.7 + 0.3 * Math.sin(time * 16);

    // Neon cyan underglow pool beneath supercar
    ctx.fillStyle = `rgba(0, 240, 255, ${0.38 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(0, h * 0.35, w * 0.56, h * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Headlight beam cone (front = +x)
    const headGrad = ctx.createLinearGradient(w * 0.45, 0, w * 0.95, 0);
    headGrad.addColorStop(0, 'rgba(254, 240, 138, 0.55)');
    headGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.moveTo(w * 0.46, -h * 0.22);
    ctx.lineTo(w * 0.95, -h * 0.5);
    ctx.lineTo(w * 0.95, h * 0.5);
    ctx.lineTo(w * 0.46, h * 0.22);
    ctx.closePath();
    ctx.fill();

    // Wedge Outrun supercar body silhouette
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, -h * 0.36);
    ctx.lineTo(-w * 0.44, -h * 0.48);
    ctx.lineTo(w * 0.14, -h * 0.44);
    ctx.lineTo(w * 0.52, -h * 0.16);
    ctx.lineTo(w * 0.52, h * 0.22);
    ctx.lineTo(w * 0.38, h * 0.42);
    ctx.lineTo(-w * 0.48, h * 0.42);
    ctx.closePath();

    const carGrad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    carGrad.addColorStop(0, '#ff7b00');
    carGrad.addColorStop(0.5, '#fbbf24');
    carGrad.addColorStop(1, '#ff2bd6');
    ctx.fillStyle = flash ? '#ffffff' : carGrad;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.8;
    ctx.stroke();

    if (!flash) {
      // Dark synthwave windshield cockpit
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(-w * 0.16, -h * 0.34);
      ctx.lineTo(w * 0.16, -h * 0.32);
      ctx.lineTo(w * 0.28, -h * 0.04);
      ctx.lineTo(-w * 0.12, -h * 0.04);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Neon cyan side trim line
      ctx.fillStyle = '#00f0ff';
      ctx.fillRect(-w * 0.44, h * 0.12, w * 0.86, 3);

      // Glowing red rear tail-light bar + exhaust trail
      ctx.fillStyle = '#ff2e63';
      ctx.fillRect(-w * 0.52, -h * 0.26, 4.5, h * 0.52);

      // Gold rotating roof loot beacon
      ctx.fillStyle = pulse > 0.8 ? '#ffffff' : '#fde047';
      ctx.beginPath();
      ctx.arc(-w * 0.05, -h * 0.46, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawMiniBoss(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const pulse = 0.75 + 0.25 * Math.sin(time * 8);

    // Outer crimson/gold menace aura
    ctx.fillStyle = `rgba(225, 29, 72, ${0.24 * pulse})`;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.22, 0, Math.PI * 2);
    ctx.fill();

    // Wide Enforcer Dreadnought main hull
    ctx.beginPath();
    ctx.moveTo(0, r * 0.95);
    ctx.lineTo(r * 0.72, r * 0.52);
    ctx.lineTo(r * 1.12, -r * 0.22);
    ctx.lineTo(r * 0.85, -r * 0.88);
    ctx.lineTo(-r * 0.85, -r * 0.88);
    ctx.lineTo(-r * 1.12, -r * 0.22);
    ctx.lineTo(-r * 0.72, r * 0.52);
    ctx.closePath();
    ctx.fillStyle = flash ? '#ffffff' : '#2a0818';
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3.6;
    ctx.stroke();

    if (!flash) {
      // Twin armored crimson-gold shoulder weapon plates
      ctx.fillStyle = primary;
      this.chamferRect(ctx, -r * 1.08, -r * 0.62, r * 0.6, r * 0.96, 5);
      ctx.fill();
      ctx.stroke();

      this.chamferRect(ctx, r * 0.48, -r * 0.62, r * 0.6, r * 0.96, 5);
      ctx.fill();
      ctx.stroke();

      // Gold trim chevrons
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-r * 0.45, -r * 0.28);
      ctx.lineTo(0, r * 0.35);
      ctx.lineTo(r * 0.45, -r * 0.28);
      ctx.stroke();

      // Glowing Dreadnought reactor core
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -r * 0.05, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Frontal energy shield arc if shieldHp > 0
    if (e.shieldHp > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 4, r * 1.15, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawShieldPylonDrone(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const pulse = 0.72 + 0.28 * Math.sin(time * 9 + e.id);

    // Rotating translucent energy shield ring around drone
    ctx.save();
    ctx.rotate(time * 2.1 + e.id);
    ctx.strokeStyle = this.hexToRgba(accent, 0.55 * pulse);
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Sleek hovering teal/blue hex-diamond projector pylon
    ctx.fillStyle = flash ? '#ffffff' : '#082f49';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2.8;
    this.hexPath(ctx, 0, 0, r * 0.88);
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Inner faceted diamond shell
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.86);
      ctx.lineTo(r * 0.56, 0);
      ctx.lineTo(0, r * 0.86);
      ctx.lineTo(-r * 0.56, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Side tether emitter fins
      ctx.fillStyle = accent;
      ctx.fillRect(-r * 0.96, -3, 5, 6);
      ctx.fillRect(r * 0.96 - 5, -3, 5, 6);

      // Bright core orb
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16 * pulse + 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawSolarPrismTurret(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const active = e.prismState === 'aiming' || e.prismState === 'sweeping';
    const pulse = 0.65 + 0.35 * Math.sin(time * (active ? 22 : 8));

    // Rotate turret slightly toward firing angle when aiming/sweeping
    if (typeof e.prismAngle === 'number' && active) {
      ctx.rotate(-e.prismAngle * 0.45);
    }

    // Golden/amber triangular prism turret base
    ctx.fillStyle = flash ? '#ffffff' : '#2d1606';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, r * 1.1);
    ctx.lineTo(r * 1.02, -r * 0.56);
    ctx.lineTo(0, -r * 0.96);
    ctx.lineTo(-r * 1.02, -r * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Faceted reflective crystal flanks
      ctx.fillStyle = primary;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.92);
      ctx.lineTo(r * 0.8, -r * 0.46);
      ctx.lineTo(0, -r * 0.12);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.moveTo(0, r * 0.92);
      ctx.lineTo(-r * 0.8, -r * 0.46);
      ctx.lineTo(0, -r * 0.12);
      ctx.closePath();
      ctx.fill();

      // UV-gold crown trim
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, -r * 0.42);
      ctx.lineTo(0, -r * 0.78);
      ctx.lineTo(r * 0.65, -r * 0.42);
      ctx.stroke();

      // Glowing reflective crystal lens core (brighter while aiming/sweeping)
      if (active) {
        ctx.fillStyle = `rgba(253, 224, 71, ${0.42 + pulse * 0.36})`;
        ctx.beginPath();
        ctx.arc(0, r * 0.18, r * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = active ? '#ffffff' : accent;
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.18);
      ctx.lineTo(r * 0.32, r * 0.22);
      ctx.lineTo(0, r * 0.56);
      ctx.lineTo(-r * 0.32, r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawVaultGuardianMech(
    ctx: CanvasRenderingContext2D,
    e: Enemy,
    primary: string,
    accent: string,
    flash: boolean,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(e.x, e.y);
    const r = e.radius;
    const pulse = 0.75 + 0.25 * Math.sin(time * 9 + e.id);

    // Gilded heavy bronze-gold & ultraviolet shouldered bruiser chassis
    ctx.fillStyle = flash ? '#ffffff' : '#260b36';
    this.chamferRect(ctx, -r * 0.98, -r * 0.78, r * 1.96, r * 1.46, 8);
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3.4;
    ctx.stroke();

    if (!flash) {
      // Heavy bronze-gold armored pauldrons
      ctx.fillStyle = primary;
      this.chamferRect(ctx, -r * 1.04, -r * 0.64, r * 0.62, r * 1.06, 5);
      ctx.fill();
      ctx.stroke();
      this.chamferRect(ctx, r * 0.42, -r * 0.64, r * 0.62, r * 1.06, 5);
      ctx.fill();
      ctx.stroke();

      // Gold trim plates on shoulders
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(-r * 0.92, -r * 0.48, r * 0.38, 4);
      ctx.fillRect(r * 0.54, -r * 0.48, r * 0.38, 4);

      // Ultraviolet vault-crest chest diamond
      ctx.fillStyle = '#581c87';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.42);
      ctx.lineTo(r * 0.36, -r * 0.02);
      ctx.lineTo(0, r * 0.38);
      ctx.lineTo(-r * 0.36, -r * 0.02);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing magenta vault-crest visor
      ctx.fillStyle = accent;
      ctx.fillRect(-r * 0.36, -r * 0.08, r * 0.72, 5.5);
      ctx.fillStyle = '#fdf4ff';
      ctx.fillRect(-r * 0.2, -r * 0.06, r * 0.4, 2.2);
    }

    // Prominent curved ultraviolet/gold frontal shield arc whenever shieldHp > 0
    if (e.shieldHp > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(232, 121, 249, ${0.34 * pulse})`;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 1.12, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();

      ctx.strokeStyle = flash ? '#ffffff' : '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 1.12, Math.PI * 0.14, Math.PI * 0.86);
      ctx.stroke();

      ctx.strokeStyle = '#f5d0fe';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, r * 0.08, r * 1.12, Math.PI * 0.26, Math.PI * 0.74);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawStatusPips(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    status: Enemy['status'],
    align: 'center' | 'left' = 'center',
  ): void {
    if (!status || status.recentElements.length === 0) return;
    const shown = status.recentElements.slice(0, 2);
    const pipR = 6.2;
    const gap = 3.5;
    const step = pipR * 2 + gap;
    const totalW = shown.length * pipR * 2 + (shown.length - 1) * gap;
    const startX = align === 'center' ? cx - totalW / 2 + pipR : cx + pipR;

    ctx.save();
    for (let i = 0; i < shown.length; i++) {
      const el = shown[i];
      const meta = ELEMENT_META[el];
      const px = startX + i * step;

      ctx.fillStyle = 'rgba(7, 5, 18, 0.94)';
      ctx.beginPath();
      ctx.arc(px, y, pipR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = meta.glowColor;
      ctx.font = `900 7.5px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.icon, px, y + 0.4);

      // Subtle stack numeral (2..5) for plasma / corrosive stacks
      const stack =
        el === 'plasma' ? status.plasmaStacks : el === 'corrosive' ? status.corrosiveStacks : 0;
      if (stack >= 2) {
        ctx.fillStyle = '#070512';
        ctx.beginPath();
        ctx.arc(px + pipR * 0.72, y + pipR * 0.62, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = meta.glowColor;
        ctx.font = `900 6.2px ${FONT_MONO}`;
        ctx.fillText(`${stack}`, px + pipR * 0.72, y + pipR * 0.66);
      }
    }
    ctx.restore();
  }

  private drawEnemyHealthBar(ctx: CanvasRenderingContext2D, e: Enemy, primary: string): void {
    const isSpecial = e.kind === 'mini_boss' || e.kind === 'loot_speeder';
    const hasBar = isSpecial || e.hp < e.maxHp || e.shieldHp < e.maxShieldHp;
    const hasStatus = Boolean(e.status && e.status.recentElements.length > 0);
    if (!hasBar && !hasStatus) return;

    const barW =
      e.kind === 'mini_boss'
        ? 84
        : e.kind === 'loot_speeder'
          ? 76
          : Math.max(30, e.radius * 1.8);
    const barH = isSpecial ? 6.5 : 4.5;
    const barY = e.y - e.radius - (isSpecial ? 15 : 10);

    if (hasBar) {
      // HP bar
      const hpPct = Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp)));
      ctx.fillStyle = 'rgba(7, 5, 18, 0.86)';
      ctx.fillRect(e.x - barW / 2, barY, barW, barH);
      ctx.fillStyle = e.kind === 'loot_speeder' ? '#fbbf24' : primary;
      ctx.fillRect(e.x - barW / 2 + 1, barY + 1, (barW - 2) * hpPct, barH - 2);

      // Optional frontal shield bar right above HP bar
      if (e.maxShieldHp > 0 && e.shieldHp > 0) {
        const shPct = Math.max(0, Math.min(1, e.shieldHp / e.maxShieldHp));
        ctx.fillStyle = 'rgba(7, 5, 18, 0.86)';
        ctx.fillRect(e.x - barW / 2, barY - 5, barW, 4);
        ctx.fillStyle = '#00f0ff';
        ctx.fillRect(e.x - barW / 2 + 1, barY - 4, (barW - 2) * shPct, 2);
      }
    }

    // Special callout header for Loot-Speeder, Mini-Boss, Elite Variants & Lv.4+ Bruisers/Guardians
    const hasShieldBar = hasBar && e.maxShieldHp > 0 && e.shieldHp > 0;
    const showLevelTag =
      e.kind === 'mini_boss' ||
      Boolean(e.isEliteVariant) ||
      ((e.kind === 'barrier_bruiser' || e.kind === 'vault_guardian_mech') && e.level >= 4);
    let topY = hasShieldBar ? barY - 7 : hasBar ? barY - 2 : e.y - e.radius - 4;

    if (e.kind === 'loot_speeder' || showLevelTag) {
      const labelY = hasShieldBar ? barY - 8 : barY - 3;
      ctx.font = `900 9px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK_DARK;
      const text =
        e.kind === 'loot_speeder'
          ? '⚡ LOOT SPEEDER!'
          : e.kind === 'mini_boss'
            ? `ENFORCER · LV.${e.level}`
            : e.isEliteVariant
              ? `★ LV.${e.level}`
              : `LV.${e.level}`;
      ctx.strokeText(text, e.x, labelY);
      ctx.fillStyle =
        e.kind === 'loot_speeder'
          ? '#fde047'
          : e.kind === 'mini_boss'
            ? '#fb7185'
            : e.isEliteVariant
              ? '#e879f9'
              : '#7dd3fc';
      ctx.fillText(text, e.x, labelY);
      topY = labelY - 11;
    }

    // At most 2 crisp elemental status pips above the enemy bar/tag
    if (hasStatus) {
      this.drawStatusPips(ctx, e.x, topY - 6, e.status, 'center');
    }
  }

  private drawBoss(ctx: CanvasRenderingContext2D, boss: SectorBoss, time: number): void {
    ctx.save();
    const bx = boss.x;
    const by = boss.y;
    const hw = boss.w / 2;
    const hh = boss.h / 2;
    const pulse = 0.75 + 0.25 * Math.sin(time * 8);
    if (boss.defeated) {
      const flicker = 0.55 + 0.35 * Math.sin(time * 42);
      ctx.globalAlpha = flicker;
      ctx.translate(Math.sin(time * 61) * 4, Math.cos(time * 53) * 3);
    }

    if (boss.kind === 'aegis_carrier') {
      this.drawAegisCarrierChassis(ctx, boss, bx, by, hw, hh, pulse, time);
    } else if (boss.kind === 'helios_zero') {
      this.drawHeliosZeroChassis(ctx, boss, bx, by, hw, hh, pulse, time);
    } else {
      this.drawWarRigChassis(ctx, boss, bx, by, hw, hh, pulse, time);
    }

    // Draw independent BossParts (chassis pods/pylons first, cores & orbiting mirrors on top)
    const partOrder = (p: BossPart): number => {
      if (p.kind === 'crit_core' || p.kind === 'carrier_core' || p.kind === 'sovereign_core') return 2;
      if (p.kind === 'mirror_shield') return 3;
      return 1;
    };
    const orderedParts = [...boss.parts].sort((a, b) => partOrder(a) - partOrder(b));
    for (const part of orderedParts) {
      this.drawBossPart(ctx, boss, part, time);
    }

    // Master Hull HP bar, optional Boss Shield bar & status pips above boss
    this.drawBossHeaderBar(ctx, boss);

    ctx.restore();
  }

  private drawWarRigChassis(
    ctx: CanvasRenderingContext2D,
    boss: SectorBoss,
    bx: number,
    by: number,
    hw: number,
    hh: number,
    pulse: number,
    time: number,
  ): void {
    // Roaring hover-rig engine thrusters along rear (top) edge
    const engineXs = boss.defeated ? [] : [-hw * 0.68, -hw * 0.28, hw * 0.28, hw * 0.68];
    for (let i = 0; i < engineXs.length; i++) {
      const ex = bx + engineXs[i];
      const flameH = 18 + 10 * Math.sin(time * 24 + i * 1.7);
      const eGrad = ctx.createLinearGradient(ex, by - hh, ex, by - hh - flameH);
      eGrad.addColorStop(0, '#00f0ff');
      eGrad.addColorStop(0.5, '#ff2bd6');
      eGrad.addColorStop(1, 'rgba(255, 43, 214, 0)');
      ctx.fillStyle = eGrad;
      ctx.beginPath();
      ctx.moveTo(ex - 11, by - hh + 4);
      ctx.lineTo(ex + 11, by - hh + 4);
      ctx.lineTo(ex, by - hh - flameH);
      ctx.closePath();
      ctx.fill();
    }

    // Underglow shadow beneath massive War-Rig
    ctx.fillStyle = `rgba(255, 43, 214, ${0.2 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(bx, by + 10, hw * 1.06, hh * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();

    // Main stylized neon-chrome Outrun War-Rig hull
    ctx.beginPath();
    ctx.moveTo(bx - hw, by - hh * 0.45);
    ctx.lineTo(bx - hw * 0.82, by - hh);
    ctx.lineTo(bx + hw * 0.82, by - hh);
    ctx.lineTo(bx + hw, by - hh * 0.45);
    ctx.lineTo(bx + hw * 0.94, by + hh * 0.55);
    ctx.lineTo(bx + hw * 0.52, by + hh * 0.92);
    ctx.lineTo(bx - hw * 0.52, by + hh * 0.92);
    ctx.lineTo(bx - hw * 0.94, by + hh * 0.55);
    ctx.closePath();

    const hullGrad = ctx.createLinearGradient(bx, by - hh, bx, by + hh);
    hullGrad.addColorStop(0, '#2e1a4a');
    hullGrad.addColorStop(0.45, '#191130');
    hullGrad.addColorStop(1, '#26143a');
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : hullGrad;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 4.5;
    ctx.stroke();

    if (boss.hitFlash <= 0) {
      // Chrome deck armor plates & Outrun neon stripes
      ctx.strokeStyle = '#ff2bd6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.85, by - hh * 0.3);
      ctx.lineTo(bx + hw * 0.85, by - hh * 0.3);
      ctx.stroke();

      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.72, by + hh * 0.42);
      ctx.lineTo(bx + hw * 0.72, by + hh * 0.42);
      ctx.stroke();
    }
  }

  private drawAegisCarrierChassis(
    ctx: CanvasRenderingContext2D,
    boss: SectorBoss,
    bx: number,
    by: number,
    hw: number,
    hh: number,
    pulse: number,
    time: number,
  ): void {
    // Electric-blue rear thruster plumes
    const engineXs = boss.defeated ? [] : [-hw * 0.76, -hw * 0.36, 0, hw * 0.36, hw * 0.76];
    for (let i = 0; i < engineXs.length; i++) {
      const ex = bx + engineXs[i];
      const flameH = (i === 2 ? 26 : 18) + 9 * Math.sin(time * 26 + i * 1.4);
      const eGrad = ctx.createLinearGradient(ex, by - hh * 0.75, ex, by - hh * 0.75 - flameH);
      eGrad.addColorStop(0, '#e0f2fe');
      eGrad.addColorStop(0.45, '#38bdf8');
      eGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = eGrad;
      ctx.beginPath();
      ctx.moveTo(ex - 9, by - hh * 0.72);
      ctx.lineTo(ex + 9, by - hh * 0.72);
      ctx.lineTo(ex, by - hh * 0.72 - flameH);
      ctx.closePath();
      ctx.fill();
    }

    // Aurora-teal hovering orbital glow pool
    ctx.fillStyle = `rgba(20, 184, 166, ${0.22 * pulse})`;
    ctx.beginPath();
    ctx.ellipse(bx, by + 6, hw * 1.12, hh * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swept orbital dreadnought wings (white-chrome & aurora-teal)
    ctx.beginPath();
    ctx.moveTo(bx - hw * 1.04, by + hh * 0.08);
    ctx.lineTo(bx - hw * 0.88, by - hh * 0.82);
    ctx.lineTo(bx - hw * 0.36, by - hh * 0.96);
    ctx.lineTo(bx + hw * 0.36, by - hh * 0.96);
    ctx.lineTo(bx + hw * 0.88, by - hh * 0.82);
    ctx.lineTo(bx + hw * 1.04, by + hh * 0.08);
    ctx.lineTo(bx + hw * 0.76, by + hh * 0.76);
    ctx.lineTo(bx + hw * 0.28, by + hh * 0.96);
    ctx.lineTo(bx - hw * 0.28, by + hh * 0.96);
    ctx.lineTo(bx - hw * 0.76, by + hh * 0.76);
    ctx.closePath();

    const hullGrad = ctx.createLinearGradient(bx, by - hh, bx, by + hh);
    hullGrad.addColorStop(0, '#cbd5e1');
    hullGrad.addColorStop(0.22, '#334155');
    hullGrad.addColorStop(0.65, '#0f2942');
    hullGrad.addColorStop(1, '#1e3a5f');
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : hullGrad;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 4.4;
    ctx.stroke();

    if (boss.hitFlash <= 0) {
      // Crisp white-chrome flight deck panels & teal trim ribs
      ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.65, by - hh * 0.56);
      ctx.lineTo(bx + hw * 0.65, by - hh * 0.56);
      ctx.lineTo(bx + hw * 0.42, by - hh * 0.14);
      ctx.lineTo(bx - hw * 0.42, by - hh * 0.14);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.94, by + hh * 0.04);
      ctx.lineTo(bx - hw * 0.26, by + hh * 0.72);
      ctx.lineTo(bx + hw * 0.26, by + hh * 0.72);
      ctx.lineTo(bx + hw * 0.94, by + hh * 0.04);
      ctx.stroke();

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.72, by - hh * 0.66);
      ctx.lineTo(bx + hw * 0.72, by - hh * 0.66);
      ctx.stroke();
    }

    // Glowing energy conduits from alive shield pylons into the carrier barrier
    if (boss.shieldHp > 0 && !boss.defeated) {
      for (const p of boss.parts) {
        if ((p.kind === 'left_shield_pylon' || p.kind === 'right_shield_pylon') && !p.destroyed) {
          const px = bx + p.offsetX;
          const py = by + p.offsetY;
          ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 * pulse})`;
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.moveTo(px, py + 18);
          ctx.quadraticCurveTo(px * 0.35 + bx * 0.65, by + hh * 1.15, bx, by + hh * 1.08);
          ctx.stroke();

          ctx.strokeStyle = '#99f6e4';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 6]);
          ctx.lineDashOffset = -time * 48;
          ctx.beginPath();
          ctx.moveTo(px, py + 18);
          ctx.quadraticCurveTo(px * 0.35 + bx * 0.65, by + hh * 1.15, bx, by + hh * 1.08);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Curved shimmering Carrier Barrier arc protecting the lower dreadnought
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.32 * pulse})`;
      ctx.lineWidth = 12;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(bx, by + 6, hw * 1.12, hh * 1.06, 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();

      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(bx, by + 6, hw * 1.12, hh * 1.06, 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();

      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.ellipse(bx, by + 6, hw * 1.12, hh * 1.06, 0, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawHeliosZeroChassis(
    ctx: CanvasRenderingContext2D,
    boss: SectorBoss,
    bx: number,
    by: number,
    hw: number,
    hh: number,
    pulse: number,
    time: number,
  ): void {
    // Phase 3 expanding concentric golden Singularity aura rings
    if (boss.phase >= 3 && !boss.defeated) {
      for (let i = 0; i < 2; i++) {
        const ringPhase = (time * 0.72 + i * 0.5) % 1;
        const rr = 48 + ringPhase * 126;
        ctx.save();
        ctx.strokeStyle =
          i === 0
            ? `rgba(251, 191, 36, ${(1 - ringPhase) * 0.45})`
            : `rgba(192, 132, 252, ${(1 - ringPhase) * 0.42})`;
        ctx.lineWidth = 3.2 - ringPhase * 1.8;
        ctx.beginPath();
        ctx.arc(bx, by, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Slowly counter-rotating geometric Dyson halo rings behind chassis
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(time * 0.35);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.42 * pulse})`;
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      const a0 = (i * Math.PI) / 3 + 0.12;
      const a1 = ((i + 1) * Math.PI) / 3 - 0.12;
      ctx.beginPath();
      ctx.ellipse(0, 0, hw * 0.92, hh * 1.24, 0, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(-time * 0.48);
    ctx.strokeStyle = `rgba(192, 132, 252, ${0.48 * pulse})`;
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 4; i++) {
      const a0 = (i * Math.PI) / 2 + 0.18;
      const a1 = ((i + 1) * Math.PI) / 2 - 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, hh * 1.05, a0, a1);
      ctx.stroke();
    }
    ctx.restore();

    // Flaring golden Corona Wings in Phase 2+
    if (boss.phase >= 2 && !boss.defeated) {
      const flare = 0.8 + 0.2 * Math.sin(time * 16);
      const wingW = hw * (1.18 + (boss.phase >= 3 ? 0.12 : 0)) * flare;
      const leftWing = ctx.createLinearGradient(bx - hw * 0.5, by, bx - wingW, by - 14);
      leftWing.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
      leftWing.addColorStop(0.5, 'rgba(245, 158, 11, 0.45)');
      leftWing.addColorStop(1, 'rgba(192, 132, 252, 0)');
      ctx.fillStyle = leftWing;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.48, by - 12);
      ctx.lineTo(bx - wingW, by - hh * 0.65);
      ctx.lineTo(bx - wingW * 0.92, by + hh * 0.3);
      ctx.lineTo(bx - hw * 0.48, by + 22);
      ctx.closePath();
      ctx.fill();

      const rightWing = ctx.createLinearGradient(bx + hw * 0.5, by, bx + wingW, by - 14);
      rightWing.addColorStop(0, 'rgba(254, 240, 138, 0.72)');
      rightWing.addColorStop(0.5, 'rgba(245, 158, 11, 0.45)');
      rightWing.addColorStop(1, 'rgba(192, 132, 252, 0)');
      ctx.fillStyle = rightWing;
      ctx.beginPath();
      ctx.moveTo(bx + hw * 0.48, by - 12);
      ctx.lineTo(bx + wingW, by - hh * 0.65);
      ctx.lineTo(bx + wingW * 0.92, by + hh * 0.3);
      ctx.lineTo(bx + hw * 0.48, by + 22);
      ctx.closePath();
      ctx.fill();
    }

    // Main gilded ultraviolet Dyson Sovereign hull
    ctx.beginPath();
    ctx.moveTo(bx, by - hh * 1.04);
    ctx.lineTo(bx + hw * 0.42, by - hh * 0.72);
    ctx.lineTo(bx + hw * 0.96, by - hh * 0.16);
    ctx.lineTo(bx + hw * 0.72, by + hh * 0.72);
    ctx.lineTo(bx + hw * 0.32, by + hh * 0.98);
    ctx.lineTo(bx - hw * 0.32, by + hh * 0.98);
    ctx.lineTo(bx - hw * 0.72, by + hh * 0.72);
    ctx.lineTo(bx - hw * 0.96, by - hh * 0.16);
    ctx.lineTo(bx - hw * 0.42, by - hh * 0.72);
    ctx.closePath();

    const hullGrad = ctx.createLinearGradient(bx, by - hh, bx, by + hh);
    hullGrad.addColorStop(0, '#4c1d95');
    hullGrad.addColorStop(0.35, '#1f1037');
    hullGrad.addColorStop(0.75, '#451a03');
    hullGrad.addColorStop(1, '#2a0e3a');
    ctx.fillStyle = boss.hitFlash > 0 ? '#ffffff' : hullGrad;
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 4.6;
    ctx.stroke();

    if (boss.hitFlash <= 0) {
      // Gold solar vein plating & UV containment crest
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.86, by - hh * 0.14);
      ctx.lineTo(bx - hw * 0.38, by - hh * 0.62);
      ctx.lineTo(bx + hw * 0.38, by - hh * 0.62);
      ctx.lineTo(bx + hw * 0.86, by - hh * 0.14);
      ctx.stroke();

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - hw * 0.64, by + hh * 0.56);
      ctx.lineTo(bx, by + hh * 0.82);
      ctx.lineTo(bx + hw * 0.64, by + hh * 0.56);
      ctx.stroke();
    }
  }

  private drawBossPart(
    ctx: CanvasRenderingContext2D,
    boss: SectorBoss,
    part: BossPart,
    time: number,
  ): void {
    const px = boss.x + part.offsetX;
    const py = boss.y + part.offsetY;
    const hw = part.w / 2;
    const hh = part.h / 2;
    const flash = part.hitFlash > 0;

    ctx.save();

    if (part.destroyed) {
      // Scorched crater with flickering sparks/smoke
      ctx.fillStyle = '#090612';
      this.chamferRect(ctx, px - hw * 0.85, py - hh * 0.85, part.w * 0.85, part.h * 0.85, 6);
      ctx.fill();
      ctx.strokeStyle = '#3f2e4d';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Flickering ember dot
      const spark = Math.sin(time * 18 + part.id * 3);
      if (spark > 0.2) {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(px + Math.sin(time * 9 + part.id) * 5, py - 3, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    switch (part.kind) {
      case 'left_turret':
      case 'right_turret': {
        // Armored side cannon pod
        ctx.fillStyle = flash ? '#ffffff' : '#3a1444';
        this.chamferRect(ctx, px - hw, py - hh, part.w, part.h, 6);
        ctx.fill();
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 3;
        ctx.stroke();

        // Twin forward cannon barrels
        ctx.fillStyle = flash ? '#ffffff' : '#64748b';
        ctx.fillRect(px - 10, py + hh - 4, 6, 15);
        ctx.fillRect(px + 4, py + hh - 4, 6, 15);
        ctx.fillStyle = '#ff2e63';
        ctx.fillRect(px - 9, py + hh + 7, 4, 4);
        ctx.fillRect(px + 5, py + hh + 7, 4, 4);

        // Turret trim
        ctx.strokeStyle = '#ff2e63';
        ctx.lineWidth = 1.6;
        this.chamferRect(ctx, px - hw + 2, py - hh + 2, part.w - 4, part.h - 4, 5);
        ctx.stroke();

        this.drawBossPartHpBar(ctx, px, py - hh - 7, part.w, part.hp, part.maxHp, '#ff2e63');
        break;
      }

      case 'armor_pod': {
        // Heavy central neon-shielded armor prow
        ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
        this.chamferRect(ctx, px - hw, py - hh, part.w, part.h, 8);
        ctx.fill();
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        if (!flash) {
          ctx.strokeStyle = '#00f0ff';
          ctx.lineWidth = 2.2;
          this.chamferRect(ctx, px - hw + 2, py - hh + 2, part.w - 4, part.h - 4, 6);
          ctx.stroke();

          // Armor chevron vents
          ctx.strokeStyle = 'rgba(103, 232, 249, 0.7)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px - 18, py - 4);
          ctx.lineTo(px, py + 7);
          ctx.lineTo(px + 18, py - 4);
          ctx.stroke();
        }

        this.drawBossPartHpBar(ctx, px, py + hh + 5, part.w, part.hp, part.maxHp, '#00f0ff');
        break;
      }

      case 'left_shield_pylon':
      case 'right_shield_pylon': {
        const pulse = 0.75 + 0.25 * Math.sin(time * 11 + part.id);
        ctx.fillStyle = flash ? '#ffffff' : '#0b2a42';
        this.chamferRect(ctx, px - hw, py - hh, part.w, part.h, 7);
        ctx.fill();
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 3;
        ctx.stroke();

        if (!flash) {
          ctx.strokeStyle = '#14b8a6';
          ctx.lineWidth = 2;
          this.chamferRect(ctx, px - hw + 3, py - hh + 3, part.w - 6, part.h - 6, 5);
          ctx.stroke();

          // Shield emitter coil
          ctx.fillStyle = `rgba(56, 189, 248, ${0.35 * pulse})`;
          ctx.beginPath();
          ctx.arc(px, py, Math.min(hw, hh) * 0.78, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#5eead4';
          ctx.beginPath();
          ctx.arc(px, py, Math.min(hw, hh) * 0.44, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px, py, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        const hasPartShield = (part.maxShieldHp ?? 0) > 0 && (part.shieldHp ?? 0) > 0;
        if (hasPartShield) {
          this.drawBossPartHpBar(
            ctx,
            px,
            py - hh - 13,
            part.w,
            part.shieldHp ?? 0,
            part.maxShieldHp ?? 1,
            '#38bdf8',
          );
        }
        this.drawBossPartHpBar(ctx, px, py - hh - 7, part.w, part.hp, part.maxHp, '#14b8a6');
        break;
      }

      case 'left_missile_pod':
      case 'right_missile_pod': {
        ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
        this.chamferRect(ctx, px - hw, py - hh, part.w, part.h, 5);
        ctx.fill();
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 2.8;
        ctx.stroke();

        if (!flash) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.6;
          this.chamferRect(ctx, px - hw + 2, py - hh + 2, part.w - 4, part.h - 4, 4);
          ctx.stroke();

          // Armored missile bay cells (2x2)
          for (const dx of [-8, 8]) {
            for (const dy of [-6, 6]) {
              ctx.fillStyle = '#090e1c';
              ctx.beginPath();
              ctx.arc(px + dx, py + dy, 4.6, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = dy > 0 ? '#fbbf24' : '#38bdf8';
              ctx.beginPath();
              ctx.arc(px + dx, py + dy, 2.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }

        this.drawBossPartHpBar(ctx, px, py + hh + 5, part.w, part.hp, part.maxHp, '#fbbf24');
        break;
      }

      case 'mirror_shield': {
        const deflect = Math.min(1, (part.deflectFlash ?? 0) * 4);
        const radius = Math.min(hw, hh);
        ctx.save();
        ctx.translate(px, py);

        // Deflect flash shock ring
        if (deflect > 0) {
          ctx.strokeStyle = `rgba(224, 242, 254, ${deflect})`;
          ctx.lineWidth = 3.2;
          this.strokeHexagon(ctx, 0, 0, radius * (1.2 + (1 - deflect) * 0.45));
        }

        // Hexagonal reflective mirror body
        ctx.fillStyle = deflect > 0.2 ? '#e0f2fe' : flash ? '#ffffff' : '#1e1038';
        this.fillHexagon(ctx, 0, 0, radius);
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 3;
        this.strokeHexagon(ctx, 0, 0, radius);

        if (!flash && deflect <= 0.2) {
          // Faceted golden/cyan mirror sheen
          ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
          this.fillHexagon(ctx, 0, 0, radius * 0.78);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2;
          this.strokeHexagon(ctx, 0, 0, radius * 0.88);

          // Specular diagonal glint stripe
          ctx.strokeStyle = '#e0f2fe';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(-radius * 0.42, -radius * 0.32);
          ctx.lineTo(radius * 0.32, radius * 0.42);
          ctx.stroke();
        } else {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.4;
          this.strokeHexagon(ctx, 0, 0, radius * 0.85);
        }
        ctx.restore();

        this.drawBossPartHpBar(ctx, px, py - radius - 8, part.w, part.hp, part.maxHp, '#fde047');
        break;
      }

      case 'crit_core':
      case 'carrier_core':
      case 'sovereign_core': {
        const pulse = 0.7 + 0.3 * Math.sin(time * 12);
        const radius = Math.min(hw, hh);
        const isCarrier = part.kind === 'carrier_core';
        const isSovereign = part.kind === 'sovereign_core';
        const outerAura = isCarrier ? '#38bdf8' : isSovereign ? '#c084fc' : '#ff2bd6';
        const coreColor = isCarrier ? '#5eead4' : isSovereign ? '#fde047' : '#fbbf24';
        const lockColor = isCarrier ? '#14b8a6' : isSovereign ? '#fbbf24' : '#38bdf8';
        const label = isCarrier ? 'CORE EXPOSED!' : isSovereign ? 'SOLAR CORE!' : 'CRIT CORE!';

        if (!part.exposed) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = this.hexToRgba(lockColor, 0.65);
          ctx.lineWidth = 2.2;
          ctx.stroke();

          ctx.fillStyle = this.hexToRgba(coreColor, 0.32);
          ctx.beginPath();
          ctx.arc(px, py, radius * 0.55, 0, Math.PI * 2);
          ctx.fill();

          // Containment lock bars
          ctx.strokeStyle = lockColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(px - radius * 0.8, py - 4);
          ctx.lineTo(px + radius * 0.8, py - 4);
          ctx.moveTo(px - radius * 0.8, py + 4);
          ctx.lineTo(px + radius * 0.8, py + 4);
          ctx.stroke();
        } else {
          ctx.fillStyle = this.hexToRgba(outerAura, 0.42 * pulse);
          ctx.beginPath();
          ctx.arc(px, py, radius * (isSovereign ? 1.65 : 1.45), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = flash ? '#ffffff' : coreColor;
          ctx.beginPath();
          ctx.arc(px, py, radius * 0.94, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = outerAura;
          ctx.lineWidth = 2.8;
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(px, py, radius * 0.44 * pulse, 0, Math.PI * 2);
          ctx.fill();

          // Rotating holographic targeting reticle
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(time * (isSovereign ? -2.8 : 2.5));
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.8;
          for (let i = 0; i < 4; i++) {
            ctx.rotate(Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(radius * 1.05, 0);
            ctx.lineTo(radius * 1.44, 0);
            ctx.stroke();
          }
          ctx.restore();

          ctx.font = `900 9px ${FONT_MONO}`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.lineWidth = 3;
          ctx.strokeStyle = INK_DARK;
          ctx.strokeText(label, px, py + radius + 5);
          ctx.fillStyle = isCarrier ? '#99f6e4' : '#fde047';
          ctx.fillText(label, px, py + radius + 5);

          this.drawBossPartHpBar(
            ctx,
            px,
            py - radius - 8,
            part.w + 8,
            part.hp,
            part.maxHp,
            coreColor,
          );
        }
        break;
      }
    }

    ctx.restore();
  }

  private drawBossPartHpBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    y: number,
    w: number,
    hp: number,
    maxHp: number,
    color: string,
  ): void {
    const pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    ctx.fillStyle = 'rgba(7, 5, 18, 0.88)';
    ctx.fillRect(cx - w / 2, y, w, 4.5);
    ctx.fillStyle = color;
    ctx.fillRect(cx - w / 2 + 1, y + 1, (w - 2) * pct, 2.5);
  }

  private drawBossHeaderBar(ctx: CanvasRenderingContext2D, boss: SectorBoss): void {
    const barW = Math.min(ROAD_W - 24, 286);
    const barH = 10;
    const barX = ROAD_CENTER - barW / 2;
    const barY = Math.max(94, boss.y - boss.h / 2 - 24);
    const hpPct = Math.max(0, Math.min(1, boss.hp / Math.max(1, boss.maxHp)));

    const borderColor =
      boss.kind === 'aegis_carrier'
        ? '#38bdf8'
        : boss.kind === 'helios_zero'
          ? '#fbbf24'
          : '#ff2bd6';

    // Header text
    ctx.font = `900 9.5px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = INK_DARK;
    const header = `${boss.name} · PHASE ${boss.phase}`;
    ctx.strokeText(header, ROAD_CENTER, barY - 3);
    ctx.fillStyle = boss.kind === 'aegis_carrier' ? '#e0f2fe' : '#fef08a';
    ctx.fillText(header, ROAD_CENTER, barY - 3);

    // Master hull HP bar
    ctx.fillStyle = 'rgba(7, 5, 18, 0.92)';
    this.roundRect(ctx, barX - 2, barY - 2, barW + 4, barH + 4, 4);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const fillGrad = ctx.createLinearGradient(barX, barY, barX + barW, barY);
    if (boss.kind === 'aegis_carrier') {
      fillGrad.addColorStop(0, '#0ea5e9');
      fillGrad.addColorStop(0.55, '#14b8a6');
      fillGrad.addColorStop(1, '#67e8f9');
    } else if (boss.kind === 'helios_zero') {
      fillGrad.addColorStop(0, '#c084fc');
      fillGrad.addColorStop(0.5, '#f59e0b');
      fillGrad.addColorStop(1, '#fef08a');
    } else {
      fillGrad.addColorStop(0, '#ff2e63');
      fillGrad.addColorStop(0.65, '#ff7b00');
      fillGrad.addColorStop(1, '#fbbf24');
    }
    ctx.fillStyle = fillGrad;
    this.roundRect(ctx, barX, barY, Math.max(0, barW * hpPct), barH, 3);
    ctx.fill();

    // Optional Boss Shield bar right beneath the HP bar
    if (boss.maxShieldHp > 0 && boss.shieldHp > 0) {
      const shPct = Math.max(0, Math.min(1, boss.shieldHp / boss.maxShieldHp));
      const shY = barY + barH + 3;
      const shH = 5.5;
      ctx.fillStyle = 'rgba(7, 5, 18, 0.92)';
      this.roundRect(ctx, barX - 1, shY - 1, barW + 2, shH + 2, 3);
      ctx.fill();

      const shGrad = ctx.createLinearGradient(barX, shY, barX + barW, shY);
      shGrad.addColorStop(0, '#0284c7');
      shGrad.addColorStop(0.6, '#38bdf8');
      shGrad.addColorStop(1, '#99f6e4');
      ctx.fillStyle = shGrad;
      this.roundRect(ctx, barX, shY, Math.max(0, barW * shPct), shH, 2.5);
      ctx.fill();
    }

    // Max 2 active boss status pips cleanly aligned at the right end of the boss bar
    if (boss.status && boss.status.recentElements.length > 0) {
      this.drawStatusPips(ctx, barX + barW + 7, barY + barH / 2, boss.status, 'left');
    }
  }

  // =========================================================================
  // 7. HYBRID SQUAD: TROOPER PACK, 2 WINGMEN, HERO, 2 ORBITAL DRONES (P1-3, P1-5)
  // =========================================================================

  private drawSquad(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // 0. Subtle heat-gradient troop formation backdrop behind the Hero & squad
    if (state.trooperCount > 0) {
      const maxTier = Math.min(5, Math.max(1, Math.ceil(state.trooperCount / 20))) as 1 | 2 | 3 | 4 | 5;
      const tierColors: Record<1 | 2 | 3 | 4 | 5, string> = {
        1: '#38bdf8', // Cool Cyan
        2: '#14b8a6', // Teal
        3: '#facc15', // Yellow
        4: '#fb923c', // Orange
        5: '#ff2bd6', // Hot Magenta
      };
      const accent = tierColors[maxTier];
      const fillRatio = Math.min(1, state.trooperCount / 100);
      const halfW = 30 + fillRatio * 48;
      const topY = PLAYER_Y + 8;
      const botY = PLAYER_Y + 34 + Math.min(4, Math.ceil(state.trooperCount / 5)) * 13;
      const pulse = 0.78 + 0.22 * Math.sin(state.time * (4 + maxTier * 1.1));

      ctx.save();
      const grad = ctx.createLinearGradient(state.playerX, topY, state.playerX, botY + 12);
      grad.addColorStop(0, this.hexToRgba(accent, (0.08 + fillRatio * 0.14) * pulse));
      grad.addColorStop(0.65, this.hexToRgba(accent, (0.14 + fillRatio * 0.18) * pulse));
      grad.addColorStop(1, 'rgba(9, 7, 24, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(state.playerX, topY);
      ctx.lineTo(state.playerX + halfW, botY);
      ctx.lineTo(state.playerX, botY - 8);
      ctx.lineTo(state.playerX - halfW, botY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = this.hexToRgba(accent, (0.28 + fillRatio * 0.35) * pulse);
      ctx.lineWidth = 1.2 + maxTier * 0.22;
      ctx.beginPath();
      ctx.moveTo(state.playerX - halfW * 0.85, botY - 6);
      ctx.lineTo(state.playerX, topY + 6);
      ctx.lineTo(state.playerX + halfW * 0.85, botY - 6);
      ctx.stroke();
      ctx.restore();
    }

    // 1. Draw lower-tier troopers behind higher-tier troopers
    const sorted = [...state.trooperUnits].sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1));
    for (const unit of sorted) {
      this.drawTrooperUnit(ctx, unit, state.time);
    }

    // 2. Flanking Wingmen (left & right of Hero)
    for (const wingman of state.wingmen) {
      this.drawWingman(ctx, wingman, state.playerX, state.playerBankAngle, state.time);
    }

    // 3. Center Apex Hero
    this.drawHero(ctx, state);

    // 4. Compact Squad Pill Badge beneath formation
    this.drawSquadPillBadge(ctx, state.playerX, state.trooperCount, state.veteranCount);

    // 5. Orbital Drones + active drone laser/zap beams
    for (const drone of state.drones) {
      this.drawDrone(ctx, drone, state.time);
    }
  }

  private drawTrooperUnit(
    ctx: CanvasRenderingContext2D,
    unit: SquadDisplayUnit,
    time: number,
  ): void {
    ctx.save();
    ctx.translate(unit.x, unit.y);
    const tier = (unit.tier ?? (unit.isVeteran ? 5 : 1)) as 1 | 2 | 3 | 4 | 5;
    const s = unit.scale;
    const palettes: Record<
      1 | 2 | 3 | 4 | 5,
      { body: string; main: string; visor: string; glow: string }
    > = {
      1: { body: '#1e1b4b', main: '#38bdf8', visor: '#e0f2fe', glow: '#22d3ee' }, // Cool Cyan
      2: { body: '#0f2f2f', main: '#14b8a6', visor: '#ccfbf1', glow: '#2dd4bf' }, // Teal
      3: { body: '#312308', main: '#facc15', visor: '#fef9c3', glow: '#fde047' }, // Yellow
      4: { body: '#361708', main: '#fb923c', visor: '#ffedd5', glow: '#f97316' }, // Orange
      5: { body: '#3b0a33', main: '#ff2bd6', visor: '#ffffff', glow: '#f43f8e' }, // Hot Magenta
    };
    const pal = palettes[tier];

    if (tier >= 2) {
      const pulse = 0.8 + 0.2 * Math.sin(time * (6 + tier * 1.2) + unit.x);
      const r = 7.4 * s;

      // Tier glow aura ring (stronger on higher tiers)
      ctx.fillStyle = this.hexToRgba(pal.glow, (0.14 + (tier - 2) * 0.05) * pulse);
      ctx.beginPath();
      ctx.arc(0, 0, r * (1.28 + tier * 0.05), 0, Math.PI * 2);
      ctx.fill();

      if (tier >= 4) {
        ctx.strokeStyle = this.hexToRgba(pal.main, 0.58 * pulse);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.22, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Forward blaster barrel
      ctx.fillStyle = pal.main;
      ctx.fillRect(-1.8, -r * 1.42, 3.6, r * 0.78);

      // Shoulder armor
      ctx.fillStyle = pal.body;
      this.chamferRect(ctx, -r, -r * 0.55, r * 2, r * 1.22, 3.5);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Angled helmet crest
      ctx.fillStyle = pal.main;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.05);
      ctx.lineTo(r * 0.7, -r * 0.22);
      ctx.lineTo(r * 0.48, r * 0.52);
      ctx.lineTo(-r * 0.48, r * 0.52);
      ctx.lineTo(-r * 0.7, -r * 0.22);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Visor + apex pip for Tier 5
      ctx.fillStyle = pal.visor;
      ctx.fillRect(-r * 0.42, -r * 0.34, r * 0.84, 2.4);
      if (tier >= 5) {
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(0, -r * 0.72, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Tier 1 compact Cool Cyan trooper
      const r = 6.6 * s;

      ctx.fillStyle = pal.main;
      ctx.fillRect(-1.4, -r * 1.35, 2.8, r * 0.75);

      ctx.fillStyle = pal.body;
      this.roundRect(ctx, -r, -r * 0.5, r * 2, r * 1.15, 3);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = pal.main;
      ctx.beginPath();
      ctx.arc(0, -r * 0.1, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.visor;
      ctx.fillRect(-r * 0.38, -r * 0.32, r * 0.76, 2.2);
    }

    ctx.restore();
  }

  private drawWingman(
    ctx: CanvasRenderingContext2D,
    wingman: WingmanSlot,
    playerX: number,
    bankAngle: number,
    time: number,
  ): void {
    const cfg = WINGMAN_CONFIGS[wingman.id];
    const isOverdrive = wingman.level === 3;
    const accent = isOverdrive ? cfg.overdriveColor : cfg.color;
    const offsetX = wingman.side === 'left' ? -42 : 42;
    const wx = Math.max(ROAD_LEFT + 20, Math.min(ROAD_RIGHT - 20, playerX + offsetX));
    const recoilY = wingman.muzzleFlash > 0 ? 3 : 0;
    const wy = PLAYER_Y + 11 + recoilY;
    const pulse = 0.75 + 0.25 * Math.sin(time * 9 + (wingman.side === 'left' ? 0 : 2));

    ctx.save();
    ctx.translate(wx, wy);
    ctx.rotate(bankAngle * 0.65);

    // Overdrive neon halo for Lv.3 MAX
    if (isOverdrive) {
      ctx.fillStyle = this.hexToRgba(accent, 0.24 * pulse);
      ctx.beginPath();
      ctx.arc(0, 0, 21, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = this.hexToRgba(accent, 0.8 * pulse);
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, 18.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Distinct silhouette per Wingman archetype
    if (wingman.id === 'vanguard_bruiser') {
      // Bulky magenta shoulder-cannon mech
      ctx.fillStyle = '#2e1042';
      this.chamferRect(ctx, -14, -10, 28, 22, 5);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Wide blast pauldrons + heavy shoulder scatter cannon
      ctx.fillStyle = accent;
      this.roundRect(ctx, -16, -8, 8, 15, 3);
      ctx.fill();
      ctx.stroke();
      this.roundRect(ctx, 8, -8, 8, 15, 3);
      ctx.fill();
      ctx.stroke();

      // Forward flared scatter barrel
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(-4, -18, 8, 10);
      ctx.strokeRect(-4, -18, 8, 10);
      ctx.fillStyle = accent;
      ctx.fillRect(-5, -19, 10, 3);
    } else if (wingman.id === 'breacher_mech') {
      // Boxy orange missile-pod walker
      ctx.fillStyle = '#33170b';
      this.roundRect(ctx, -13, -10, 26, 21, 4);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Twin shoulder rocket racks
      ctx.fillStyle = accent;
      this.roundRect(ctx, -15, -14, 9, 13, 2);
      ctx.fill();
      ctx.stroke();
      this.roundRect(ctx, 6, -14, 9, 13, 2);
      ctx.fill();
      ctx.stroke();

      // Missile tube dots
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(-13, -12, 2.5, 2.5);
      ctx.fillRect(-9.5, -12, 2.5, 2.5);
      ctx.fillRect(8, -12, 2.5, 2.5);
      ctx.fillRect(11.5, -12, 2.5, 2.5);

      // Visor core
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-5, -3, 10, 4);
    } else {
      // heavy_gunner: Wide cyan twin-barrel minigunner
      ctx.fillStyle = '#0c2138';
      this.chamferRect(ctx, -15, -9, 30, 20, 5);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Twin rotary barrels extending forward
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(-10, -20, 4.5, 13);
      ctx.fillRect(5.5, -20, 4.5, 13);
      ctx.fillStyle = accent;
      ctx.fillRect(-11, -18, 6.5, 3);
      ctx.fillRect(4.5, -18, 6.5, 3);

      // Center chest core
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Muzzle flash bloom
    if (wingman.muzzleFlash > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, -21, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = this.hexToRgba(accent, 0.7);
      ctx.beginPath();
      ctx.arc(0, -21, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Level pips / MAX overdrive pill right below Wingman
    ctx.save();
    if (isOverdrive) {
      ctx.fillStyle = 'rgba(7, 5, 18, 0.9)';
      this.roundRect(ctx, wx - 14, wy + 13, 28, 11, 3);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = `900 7.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MAX', wx, wy + 19);
    } else {
      const pipGap = 6.5;
      for (let i = 0; i < 3; i++) {
        const px = wx + (i - 1) * pipGap;
        ctx.fillStyle = i < wingman.level ? accent : 'rgba(148, 163, 184, 0.28)';
        ctx.beginPath();
        ctx.arc(px, wy + 17, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawHero(ctx: CanvasRenderingContext2D, state: RenderState): void {
    const x = state.playerX;
    const y = PLAYER_Y;
    const weaponCfg = WEAPON_ARCHETYPES[state.weapon.archetype];
    const rarityMeta = RARITY_TABLE[state.weapon.rarity];
    const invulnBlink = state.heroInvulnTimer > 0 && Math.floor(state.time * 18) % 2 === 0;

    ctx.save();
    ctx.translate(x, y);

    // Sync Grace or invuln outer ring
    if (state.graceTimer > 0 || state.heroInvulnTimer > 0) {
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 16);
      ctx.strokeStyle =
        state.graceTimer > 0
          ? `rgba(0, 240, 255, ${0.75 * pulse})`
          : `rgba(255, 255, 255, ${0.75 * pulse})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 27 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hero Shield protective translucent cyan arc when heroShield > 0
    if (state.heroShield > 0 && state.heroMaxShield > 0) {
      const shPct = Math.max(0.15, Math.min(1, state.heroShield / state.heroMaxShield));
      const arcSpan = Math.PI * (0.42 + shPct * 0.52);
      const startA = -Math.PI / 2 - arcSpan / 2;
      const endA = -Math.PI / 2 + arcSpan / 2;

      ctx.strokeStyle = 'rgba(0, 240, 255, 0.24)';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 25, startA, endA);
      ctx.stroke();

      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 25, startA, endA);
      ctx.stroke();
    }

    // KESTREL Overdrive Spool charge arc curving above Hero nose
    if (state.spoolRatio > 0.08) {
      const sp = Math.max(0, Math.min(1, state.spoolRatio));
      const fullSpan = Math.PI * 0.56;
      const fillSpan = fullSpan * sp;
      const arcR = 34;
      const pulse = 0.78 + 0.22 * Math.sin(state.time * (14 + sp * 10));

      ctx.strokeStyle = 'rgba(8, 47, 73, 0.55)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -Math.PI / 2 - fullSpan / 2, -Math.PI / 2 + fullSpan / 2);
      ctx.stroke();

      ctx.strokeStyle = sp >= 0.95 ? `rgba(165, 243, 252, ${0.95 * pulse})` : `rgba(34, 211, 238, ${0.72 * pulse})`;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(0, 0, arcR, -Math.PI / 2 - fillSpan / 2, -Math.PI / 2 + fillSpan / 2);
      ctx.stroke();
    }

    ctx.rotate(state.playerBankAngle);
    if (invulnBlink) {
      ctx.globalAlpha = 0.6;
    }

    // Weapon-rarity underglow
    ctx.fillStyle = this.hexToRgba(rarityMeta.color, 0.22);
    ctx.beginPath();
    ctx.ellipse(0, 5, 20, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Twin synth-thruster back-pack flames
    const jetH = 9 + 5 * Math.sin(state.time * 32);
    ctx.fillStyle = '#00f0ff';
    ctx.beginPath();
    ctx.moveTo(-9, 13);
    ctx.lineTo(-4, 13);
    ctx.lineTo(-6.5, 13 + jetH);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(4, 13);
    ctx.lineTo(9, 13);
    ctx.lineTo(6.5, 13 + jetH);
    ctx.closePath();
    ctx.fill();

    // Sleek cel-shaded cyber-trooper / Outrun mech-suit silhouette
    ctx.beginPath();
    ctx.moveTo(0, -21);
    ctx.lineTo(13, -8);
    ctx.lineTo(19, 6);
    ctx.lineTo(11, 14);
    ctx.lineTo(5, 11);
    ctx.lineTo(-5, 11);
    ctx.lineTo(-11, 14);
    ctx.lineTo(-19, 6);
    ctx.lineTo(-13, -8);
    ctx.closePath();
    ctx.fillStyle = '#1b1438';
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Sculpted chrome-indigo shoulders & magenta/cyan neon trim
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-15, 4);
    ctx.lineTo(-9, -6);
    ctx.moveTo(15, 4);
    ctx.lineTo(9, -6);
    ctx.stroke();

    // Forward weapon barrel matched to current archetype
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 1.8;
    if (state.weapon.archetype === 'volt_rail_lance') {
      ctx.fillRect(-3.5, -31, 2.5, 16);
      ctx.fillRect(1, -31, 2.5, 16);
      ctx.fillStyle = weaponCfg.projectileColor;
      ctx.fillRect(-1.2, -30, 2.4, 14);
    } else if (state.weapon.archetype === 'prism_scattergun') {
      ctx.beginPath();
      ctx.moveTo(-4, -14);
      ctx.lineTo(-7, -25);
      ctx.lineTo(7, -25);
      ctx.lineTo(4, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (state.weapon.archetype === 'gyro_rocket_pod') {
      this.roundRect(ctx, -7, -24, 14, 11, 2.5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = weaponCfg.projectileColor;
      ctx.fillRect(-5, -23, 10, 3);
    } else if (state.weapon.archetype === 'ricochet_disc') {
      ctx.fillRect(-6, -22, 12, 7);
      ctx.stroke();
      ctx.strokeStyle = weaponCfg.projectileColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, -25, 5.5, 0, Math.PI * 2);
      ctx.stroke();
    } else if (state.weapon.archetype === 'arc_coil') {
      ctx.fillRect(-3.5, -28, 7, 14);
      ctx.stroke();
      ctx.strokeStyle = weaponCfg.projectileColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -28, 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(0, -28, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(-5, -26, 3.2, 13);
      ctx.fillRect(1.8, -26, 3.2, 13);
    }

    // Weapon-colored chest core
    ctx.fillStyle = weaponCfg.projectileColor;
    ctx.beginPath();
    ctx.arc(0, 1, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 1, 2, 0, Math.PI * 2);
    ctx.fill();

    // Cyber-helmet & glowing visor
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, -9, 7.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ff2bd6';
    ctx.beginPath();
    ctx.moveTo(-6, -11);
    ctx.lineTo(6, -11);
    ctx.lineTo(4.5, -7.5);
    ctx.lineTo(-4.5, -7.5);
    ctx.closePath();
    ctx.fill();

    // Muzzle flash bloom
    if (state.muzzleFlashTimer > 0) {
      const f = Math.min(1, state.muzzleFlashTimer * 16);
      const tipY = state.weapon.archetype === 'volt_rail_lance' ? -33 : -28;
      ctx.fillStyle = this.hexToRgba(weaponCfg.projectileColor, 0.72 * f);
      ctx.beginPath();
      ctx.arc(0, tipY, 12 * f, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, tipY, 5.5 * f, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawSquadPillBadge(
    ctx: CanvasRenderingContext2D,
    playerX: number,
    trooperCount: number,
    _veteranCount: number,
  ): void {
    ctx.save();
    const maxTier = Math.min(5, Math.max(1, Math.ceil(trooperCount / 20))) as 1 | 2 | 3 | 4 | 5;
    const tierColors: Record<1 | 2 | 3 | 4 | 5, string> = {
      1: '#38bdf8',
      2: '#14b8a6',
      3: '#facc15',
      4: '#fb923c',
      5: '#ff2bd6',
    };
    const accent = tierColors[maxTier];
    const hasTier = trooperCount > 0;
    const isMax = trooperCount >= 100;
    const pillW = isMax ? 88 : hasTier ? 74 : 48;
    const pillH = 18;
    const cx = Math.max(
      ROAD_LEFT + pillW / 2 + 6,
      Math.min(ROAD_RIGHT - pillW / 2 - 6, playerX),
    );
    const cy = PLAYER_Y + 46;

    ctx.fillStyle = 'rgba(9, 7, 24, 0.9)';
    this.roundRect(ctx, cx - pillW / 2, cy - pillH / 2, pillW, pillH, 9);
    ctx.fill();
    ctx.strokeStyle = hasTier ? accent : '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.font = `900 10.5px ${FONT_MONO}`;

    if (hasTier) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`x${trooperCount}`, cx + (isMax ? 0 : 2), cy + 0.5);
      ctx.textAlign = 'left';
      ctx.fillStyle = accent;
      ctx.fillText(isMax ? ' MAX' : ` T${maxTier}`, cx + (isMax ? 1 : 3), cy + 0.5);
    } else {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(`x${trooperCount}`, cx, cy + 0.5);
    }
    ctx.restore();
  }

  private drawDrone(ctx: CanvasRenderingContext2D, drone: DroneSlot, time: number): void {
    const cfg = DRONE_CONFIGS[drone.id];
    const isOverdrive = drone.level === 3;
    const accent = isOverdrive ? cfg.overdriveColor : cfg.color;
    const bob = Math.sin(time * 5.2 + drone.slotIndex * Math.PI) * 3.5;
    const dx = drone.x;
    const dy = drone.y + bob;

    ctx.save();

    // Active laser/zap beam to target
    if (drone.beamTimer > 0) {
      const beamAlpha = Math.min(1, drone.beamTimer * 5.5);
      const beamColor = drone.beamColor || accent;

      ctx.save();
      ctx.strokeStyle = this.hexToRgba(beamColor, 0.45 * beamAlpha);
      ctx.lineWidth = isOverdrive ? 9 : 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(drone.beamTargetX, drone.beamTargetY);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = isOverdrive ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(drone.beamTargetX, drone.beamTargetY);
      ctx.stroke();

      // Impact glow burst at target
      ctx.fillStyle = this.hexToRgba(beamColor, 0.8 * beamAlpha);
      ctx.beginPath();
      ctx.arc(drone.beamTargetX, drone.beamTargetY, 8 * beamAlpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(drone.beamTargetX, drone.beamTargetY, 3.5 * beamAlpha, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.translate(dx, dy);

    // Overdrive halo for Lv.3
    if (isOverdrive) {
      ctx.strokeStyle = this.hexToRgba(accent, 0.85);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + Math.sin(time * 10) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Drone underglow
    ctx.fillStyle = this.hexToRgba(accent, 0.25);
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();

    // Distinct silhouette per DroneId
    ctx.strokeStyle = INK_DARK;
    ctx.lineWidth = 2;

    switch (drone.id) {
      case 'gate_hacker': {
        // Emerald diamond cyber-deck probe with twin antennae
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-4, -8);
        ctx.lineTo(-7, -14);
        ctx.moveTo(4, -8);
        ctx.lineTo(7, -14);
        ctx.stroke();

        ctx.fillStyle = '#064e3b';
        ctx.beginPath();
        ctx.moveTo(0, -10);
        ctx.lineTo(10, 0);
        ctx.lineTo(0, 10);
        ctx.lineTo(-10, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.fillRect(-3.5, -3.5, 7, 7);
        break;
      }
      case 'lockon_sniper': {
        // Violet triangular targeting eye with forward sniper lens
        ctx.fillStyle = '#3b0764';
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(10, 7);
        ctx.lineTo(-10, 7);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'tesla_sentinel': {
        // Cyan circular coil-orb
        ctx.fillStyle = '#083344';
        ctx.beginPath();
        ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(0, 0, 6, time * 4, time * 4 + Math.PI * 1.3);
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'magnet_scrap_bot': {
        // Gold horseshoe/collector ring drone
        ctx.fillStyle = '#422006';
        this.fillHexagon(ctx, 0, 0, 9.5);
        ctx.strokeStyle = INK_DARK;
        ctx.lineWidth = 2;
        this.strokeHexagon(ctx, 0, 0, 9.5);

        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 1, 5.2, Math.PI * 0.9, Math.PI * 2.1);
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-6.5, 1, 3, 3.5);
        ctx.fillRect(3.5, 1, 3, 3.5);
        break;
      }
    }

    // Tiny Lv.1/2/3 badge under drone
    ctx.fillStyle = isOverdrive ? '#fef08a' : accent;
    ctx.font = `900 7px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(isOverdrive ? 'MAX' : `L${drone.level}`, 0, 11);

    ctx.restore();
  }

  // =========================================================================
  // 8. PROJECTILES, ACTIVE BEAMS & VFX (P1-4, P1-6)
  // =========================================================================

  private drawBullets(ctx: CanvasRenderingContext2D, bullets: Bullet[], time: number): void {
    for (const b of bullets) {
      if (!b.active) continue;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);

      const isTrooper = b.source === 'trooper';
      const isVeteran = b.source === 'veteran';
      const isCrit = b.critTier >= 1;
      const visualElem = b.visualElement ?? b.element;
      const isElementalTinted = visualElem !== null && !isCrit;
      const color =
        isElementalTinted && visualElem
          ? ELEMENT_META[visualElem].color
          : b.color;
      const scale = isTrooper ? 0.76 : isVeteran ? 0.92 : 1;
      ctx.scale(scale, scale);

      switch (b.archetype) {
        case 'pulse_repeater': {
          // Glowing cyan plasma bolt capsule with bright core (and solar-gold halo for Veterans)
          const w = Math.max(3, b.width);
          const l = Math.max(12, b.length);
          if (isVeteran) {
            ctx.fillStyle = 'rgba(255, 123, 0, 0.28)';
            this.roundRect(ctx, -w * 1.55, -l * 0.72, w * 3.1, l * 1.44, w * 1.3);
            ctx.fill();
          }
          ctx.fillStyle = this.hexToRgba(color, isVeteran ? 0.45 : 0.35);
          this.roundRect(ctx, -w * 1.1, -l * 0.6, w * 2.2, l * 1.2, w);
          ctx.fill();

          ctx.fillStyle = color;
          this.roundRect(ctx, -w * 0.55, -l * 0.5, w * 1.1, l, w * 0.55);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          this.roundRect(ctx, -w * 0.25, -l * 0.42, w * 0.5, l * 0.72, w * 0.25);
          ctx.fill();
          break;
        }

        case 'prism_scattergun': {
          // Faceted glowing magenta prism diamond shard
          const w = Math.max(3.6, b.width);
          const l = Math.max(11, b.length);
          ctx.fillStyle = this.hexToRgba(color, 0.38);
          ctx.beginPath();
          ctx.moveTo(0, -l * 0.75);
          ctx.lineTo(w * 1.15, 0);
          ctx.lineTo(0, l * 0.65);
          ctx.lineTo(-w * 1.15, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(0, -l * 0.58);
          ctx.lineTo(w * 0.72, 0);
          ctx.lineTo(0, l * 0.48);
          ctx.lineTo(-w * 0.72, 0);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, -l * 0.1, w * 0.32, 0, Math.PI * 2);
          ctx.fill();
          break;
        }

        case 'volt_rail_lance': {
          // Blazing elongated electric-cyan rail-lance beam
          const w = Math.max(4, b.width);
          const l = Math.max(28, b.length);
          ctx.fillStyle = this.hexToRgba(color, 0.36);
          ctx.fillRect(-w * 1.2, -l * 0.55, w * 2.4, l * 1.1);

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(0, -l * 0.65);
          ctx.lineTo(w * 0.65, -l * 0.3);
          ctx.lineTo(w * 0.45, l * 0.55);
          ctx.lineTo(-w * 0.45, l * 0.55);
          ctx.lineTo(-w * 0.65, -l * 0.3);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-w * 0.24, -l * 0.56, w * 0.48, l * 1.02);
          break;
        }

        case 'gyro_rocket_pod': {
          // Chunky cel-shaded orange gyro-rocket with exhaust flame
          const w = Math.max(5.5, b.width);
          const l = Math.max(16, b.length);
          const flicker = 0.75 + 0.25 * Math.sin(time * 40 + b.x);

          // Exhaust plume
          ctx.fillStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.beginPath();
          ctx.moveTo(-w * 0.4, l * 0.4);
          ctx.lineTo(w * 0.4, l * 0.4);
          ctx.lineTo(0, l * (0.85 + 0.35 * flicker));
          ctx.closePath();
          ctx.fill();

          // Fins
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.moveTo(-w * 0.85, l * 0.45);
          ctx.lineTo(-w * 0.35, 0);
          ctx.lineTo(w * 0.35, 0);
          ctx.lineTo(w * 0.85, l * 0.45);
          ctx.closePath();
          ctx.fill();

          // Rocket body + pointed warhead
          ctx.fillStyle = color;
          ctx.strokeStyle = INK_DARK;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(0, -l * 0.62);
          ctx.lineTo(w * 0.52, -l * 0.15);
          ctx.lineTo(w * 0.48, l * 0.42);
          ctx.lineTo(-w * 0.48, l * 0.42);
          ctx.lineTo(-w * 0.52, -l * 0.15);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#fef08a';
          ctx.fillRect(-w * 0.25, -l * 0.18, w * 0.5, l * 0.28);
          break;
        }

        case 'ricochet_disc': {
          // Extended bright glowing banked afterimage trail proportional to bounceStacks (1..3)
          const r = Math.max(6.5, b.width * 0.95);
          const stacks = Math.min(3, Math.max(0, b.bounceStacks ?? 0));
          if (stacks > 0) {
            const trailLen = 14 + stacks * 15;
            const trailGrad = ctx.createLinearGradient(0, 0, 0, trailLen);
            trailGrad.addColorStop(0, this.hexToRgba(color, 0.55 + stacks * 0.1));
            trailGrad.addColorStop(0.45, this.hexToRgba('#ffffff', 0.25 + stacks * 0.08));
            trailGrad.addColorStop(1, this.hexToRgba(color, 0));
            ctx.fillStyle = trailGrad;
            ctx.fillRect(-r * (0.72 + stacks * 0.08), 0, r * (1.44 + stacks * 0.16), trailLen);

            for (let t = 1; t <= stacks; t++) {
              ctx.strokeStyle = this.hexToRgba(t === stacks ? '#fef08a' : color, 0.42 - t * 0.09);
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.arc(0, t * 11, r * (1 - t * 0.1), 0, Math.PI * 2);
              ctx.stroke();
            }
          }

          // Spinning Outrun glowing Tron-style ring disc
          ctx.rotate(time * 16 + b.x * 0.05);
          ctx.fillStyle = this.hexToRgba(color, 0.28 + stacks * 0.08);
          ctx.beginPath();
          ctx.arc(0, 0, r * (1.45 + stacks * 0.15), 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = stacks >= 3 ? '#fef08a' : color;
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = '#0c0820';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.82, -0.7, 0.9);
          ctx.stroke();
          break;
        }

        case 'arc_coil': {
          // High-velocity crackling voltaic orb with jagged electric tail
          const r = Math.max(4.2, b.width * 0.82);
          ctx.strokeStyle = color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(0, r * 0.4);
          ctx.lineTo(Math.sin(time * 60 + b.y) * 5, r * 1.8);
          ctx.lineTo(Math.cos(time * 55 + b.x) * -4, r * 3.1);
          ctx.stroke();

          ctx.fillStyle = this.hexToRgba(color, 0.45);
          ctx.beginPath();
          ctx.arc(0, 0, r * 1.65, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
      }

      // Extra bright shimmer dot for crit / overcrit projectiles
      if (isCrit && !isTrooper) {
        ctx.fillStyle = b.critTier === 2 ? '#ff2bd6' : '#fde047';
        ctx.beginPath();
        ctx.arc(0, -b.length * 0.45, b.critTier === 2 ? 3.5 : 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawActiveBeams(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Active firing Lane Sniper beams
    for (const beam of state.sniperBeams) {
      if (beam.phase !== 'fire') continue;
      this.drawBlazingBeam(ctx, beam.x, beam.y, beam.width, '#ff2bd6', '#fde047', state.time);
    }

    // Blazing Orbital Strike ion columns on impact
    for (const strike of state.orbitalStrikes) {
      if (strike.phase !== 'impact') continue;
      this.drawOrbitalStrikeImpact(ctx, strike, state.time);
    }

    // Active firing angled Solar Prism Rays
    for (const ray of state.prismRays) {
      if (ray.phase !== 'fire') continue;
      this.drawSolarPrismBeam(ctx, ray, state.time);
    }

    // Active firing mini-boss sweeping lasers
    for (const el of state.enemyLasers) {
      if (el.phase !== 'fire') continue;
      this.drawBlazingBeam(ctx, el.x, el.y, el.width, el.color, el.accentColor, state.time);
    }

    // Active firing Sector Boss sweeping/locked lasers (primary + secondary)
    if (state.boss) {
      const startY = state.boss.y + state.boss.h * 0.35;
      const theme = this.getBossBeamColors(state.boss.kind);
      if (state.boss.laser.active && state.boss.laser.phase === 'firing') {
        this.drawBlazingBeam(
          ctx,
          state.boss.laser.laneX,
          startY,
          state.boss.laser.width,
          theme.outer,
          theme.inner,
          state.time,
        );
      }
      if (
        state.boss.secondaryLaser &&
        state.boss.secondaryLaser.active &&
        state.boss.secondaryLaser.phase === 'firing'
      ) {
        this.drawBlazingBeam(
          ctx,
          state.boss.secondaryLaser.laneX,
          startY,
          state.boss.secondaryLaser.width,
          theme.outer,
          theme.inner,
          state.time,
        );
      }
    }

    // Enemy & Boss projectiles (artillery shells, shootable rolling mines, solar orbs)
    for (const p of state.enemyProjectiles) {
      ctx.save();
      const pulse = 1 + 0.1 * Math.sin(p.pulse);
      ctx.fillStyle = p.hitFlash && p.hitFlash > 0 ? '#ffffff' : p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = INK_DARK;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.fillStyle = p.accentColor;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 0.5, 0, Math.PI * 2);
      ctx.fill();

      if (p.kind === 'rolling_mine' && p.maxHp > 0) {
        const bw = p.radius * 2;
        const pct = Math.max(0, Math.min(1, p.hp / p.maxHp));
        ctx.fillStyle = 'rgba(7,5,18,0.88)';
        ctx.fillRect(p.x - bw / 2, p.y - p.radius - 10, bw, 5);
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(p.x - bw / 2 + 1, p.y - p.radius - 9, (bw - 2) * pct, 3);
      }
      ctx.restore();
    }
  }

  private drawOrbitalStrikeImpact(
    ctx: CanvasRenderingContext2D,
    s: OrbitalStrike,
    time: number,
  ): void {
    ctx.save();
    const fade = Math.max(0.15, Math.min(1, s.timer / Math.max(0.01, s.duration)));
    const jitter = 0.92 + 0.16 * Math.sin(time * 60 + s.id);
    const colW = s.radius * 1.15 * jitter;

    ctx.globalAlpha = fade;

    // Blazing vertical electric-cyan ion column plunging from top of skyway to s.y
    const outerGrad = ctx.createLinearGradient(s.x - colW, 0, s.x + colW, 0);
    outerGrad.addColorStop(0, 'rgba(14, 165, 233, 0)');
    outerGrad.addColorStop(0.5, 'rgba(56, 189, 248, 0.78)');
    outerGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = outerGrad;
    ctx.fillRect(s.x - colW, 0, colW * 2, s.y + 8);

    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(s.x - colW * 0.38, 0, colW * 0.76, s.y + 6);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(s.x - colW * 0.18, 0, colW * 0.36, s.y + 6);

    // Bright impact dome bursting outward at s.x, s.y
    const domeGrad = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, s.radius * 1.18);
    domeGrad.addColorStop(0, '#ffffff');
    domeGrad.addColorStop(0.32, 'rgba(165, 243, 252, 0.92)');
    domeGrad.addColorStop(0.68, 'rgba(14, 165, 233, 0.45)');
    domeGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = domeGrad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius * 1.18, 0, Math.PI * 2);
    ctx.fill();

    // Crisp outer shockwave ring
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawSolarPrismBeam(
    ctx: CanvasRenderingContext2D,
    ray: SolarPrismRay,
    time: number,
  ): void {
    const jitter = 0.9 + 0.18 * Math.sin(time * 54 + ray.id);
    const w = Math.max(8, ray.width) * jitter;

    ctx.save();
    ctx.translate(ray.x, ray.y);
    // Straight down (+Y) is angle = 0; positive angle tilts along (+sin(angle), +cos(angle))
    ctx.rotate(-ray.angle);

    // Golden-amber outer bloom
    ctx.fillStyle = 'rgba(245, 158, 11, 0.36)';
    ctx.fillRect(-w * 0.85, 0, w * 1.7, ray.length);

    // Amber beam body
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-w * 0.5, 0, w, ray.length);

    // Bright gold inner plasma
    ctx.fillStyle = '#fde047';
    ctx.fillRect(-w * 0.3, 0, w * 0.6, ray.length);

    // Blinding white core
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-w * 0.14, 0, w * 0.28, ray.length);

    // Emitter muzzle flare
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.28, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawBlazingBeam(
    ctx: CanvasRenderingContext2D,
    x: number,
    startY: number,
    width: number,
    outerColor: string,
    midColor: string,
    time: number,
  ): void {
    ctx.save();
    const jitter = 0.92 + 0.16 * Math.sin(time * 55);
    const w = width * jitter;
    const h = WORLD_H - startY;

    // Wide outer neon bloom
    ctx.fillStyle = this.hexToRgba(outerColor, 0.36);
    ctx.fillRect(x - w * 0.78, startY, w * 1.56, h);

    // Mid high-energy beam body
    ctx.fillStyle = outerColor;
    ctx.fillRect(x - w * 0.5, startY, w, h);

    // Inner plasma accent
    ctx.fillStyle = midColor;
    ctx.fillRect(x - w * 0.32, startY, w * 0.64, h);

    // Blinding white core
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - w * 0.16, startY, w * 0.32, h);

    // Emitter muzzle flare at origin
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, startY, w * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEffects(
    ctx: CanvasRenderingContext2D,
    rings: EffectRing[],
    zaps: LaserZap[],
    particles: Particle[],
  ): void {
    // Shockwave rings
    for (const r of rings) {
      const alpha = Math.max(0, Math.min(1, r.life / Math.max(0.001, r.maxLife)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = (r.lineWidth ?? 3) * (0.5 + alpha * 0.7);
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(1, r.radius), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Laser zaps (chain lightning / drone arcs)
    for (const z of zaps) {
      const alpha = Math.max(0, Math.min(1, z.life / Math.max(0.001, z.maxLife)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.strokeStyle = z.color;
      ctx.lineWidth = z.width * 2.1;
      ctx.beginPath();
      ctx.moveTo(z.x1, z.y1);
      const midX = (z.x1 + z.x2) * 0.5 + (Math.sin(z.x1 + z.y2) * 8);
      const midY = (z.y1 + z.y2) * 0.5;
      ctx.lineTo(midX, midY);
      ctx.lineTo(z.x2, z.y2);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.2, z.width * 0.7);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of particles) {
      const alpha = Math.max(0, Math.min(1, p.life / Math.max(0.001, p.maxLife)));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      const sz = Math.max(1.2, p.size * (0.4 + alpha * 0.6));
      ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      ctx.restore();
    }
  }

  // =========================================================================
  // 9. FLOATING DAMAGE NUMBERS (P1-4)
  // =========================================================================

  private drawDamageNumbers(ctx: CanvasRenderingContext2D, dmgNumbers: DamageNumber[]): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const d of dmgNumbers) {
      const lifeRatio = Math.max(0, Math.min(1, d.life / Math.max(0.001, d.maxLife)));
      const age = 1 - lifeRatio;
      const pop = age < 0.16 ? 0.75 + (age / 0.16) * 0.42 : 1.0 + Math.max(0, 0.25 - age) * 0.6;
      const alpha = lifeRatio < 0.28 ? lifeRatio / 0.28 : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(d.x, d.y);

      if (d.isBanner) {
        const fontSize = Math.round(14 * d.scale * Math.min(1.2, pop));
        ctx.font = `900 ${fontSize}px ${FONT_DISPLAY}`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = INK_DARK;
        ctx.strokeText(d.text, 0, 0);
        ctx.fillStyle = d.color;
        ctx.fillText(d.text, 0, 0);
      } else if (d.critTier === 2) {
        // OVERCRIT: Huge screen-punching Solar Orange + Magenta glow/stroke
        const fontSize = Math.round(23 * d.scale * pop);
        ctx.font = `900 ${fontSize}px ${FONT_DISPLAY}`;

        ctx.shadowColor = d.accentColor ?? '#ff2bd6';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 5.5;
        ctx.strokeStyle = '#ff2bd6';
        ctx.strokeText(d.text, 0, 0);

        ctx.shadowBlur = 0;
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK_DARK;
        ctx.strokeText(d.text, 0, 0);

        ctx.fillStyle = '#ff7b00';
        ctx.fillText(d.text, 0, 0);

        // Micro OVERCRIT tag above
        ctx.font = `900 8px ${FONT_MONO}`;
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = INK_DARK;
        ctx.strokeText('OVERCRIT!', 0, -fontSize * 0.64);
        ctx.fillStyle = '#fef08a';
        ctx.fillText('OVERCRIT!', 0, -fontSize * 0.64);
      } else if (d.critTier === 1) {
        // CRIT: Popping Electric Yellow (#fde047) with crisp dark outline
        const fontSize = Math.round(17 * d.scale * pop);
        ctx.font = `900 ${fontSize}px ${FONT_DISPLAY}`;
        ctx.lineWidth = 4.2;
        ctx.strokeStyle = INK_DARK;
        ctx.strokeText(d.text, 0, 0);
        ctx.fillStyle = '#fde047';
        ctx.fillText(d.text, 0, 0);
      } else {
        // Standard hit: crisp white (#f8fafc)
        const fontSize = Math.round(12.5 * d.scale);
        ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
        ctx.lineWidth = 3;
        ctx.strokeStyle = INK_DARK;
        ctx.strokeText(d.text, 0, 0);
        ctx.fillStyle = d.color || '#f8fafc';
        ctx.fillText(d.text, 0, 0);
      }

      ctx.restore();
    }

    ctx.restore();
  }

  // =========================================================================
  // 10. SCREEN-SPACE OVERLAYS (HURT VIGNETTE, SYNC GRACE, PHASE BANNERS)
  // =========================================================================

  private drawOverlays(ctx: CanvasRenderingContext2D, state: RenderState): void {
    // Subtle crimson hurt vignette
    if (state.heroHurtFlash > 0) {
      const alpha = Math.min(0.55, state.heroHurtFlash * 1.15);
      const vig = ctx.createRadialGradient(
        WORLD_W / 2,
        WORLD_H / 2,
        WORLD_W * 0.34,
        WORLD_W / 2,
        WORLD_H / 2,
        WORLD_H * 0.62,
      );
      vig.addColorStop(0, 'rgba(255, 46, 99, 0)');
      vig.addColorStop(1, `rgba(255, 46, 99, ${alpha})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Brief cyan SYNC GRACE shimmer after Synth-Terminal Draft resume
    if (state.graceTimer > 0) {
      const alpha = Math.min(0.45, state.graceTimer * 0.9);
      const pulse = 0.7 + 0.3 * Math.sin(state.time * 18);

      ctx.save();
      ctx.strokeStyle = `rgba(0, 240, 255, ${alpha * pulse})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, WORLD_W - 6, WORLD_H - 6);

      // Sleek SYNC GRACE indicator pill
      const pillW = 114;
      const pillH = 20;
      const py = 116;
      ctx.fillStyle = 'rgba(8, 20, 38, 0.88)';
      this.roundRect(ctx, ROAD_CENTER - pillW / 2, py, pillW, pillH, 10);
      ctx.fill();
      ctx.strokeStyle = '#00f0ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#67e8f9';
      ctx.font = `900 9.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡ SYNC GRACE', ROAD_CENTER, py + pillH / 2 + 0.5);
      ctx.restore();
    }

    // Smooth outro vignette for defeat shatter fade
    if (state.outroKind === 'defeat_fade') {
      const alpha = Math.min(0.62, state.outroProgress * 0.62);
      const vig = ctx.createRadialGradient(
        WORLD_W / 2,
        WORLD_H / 2,
        WORLD_W * 0.14,
        WORLD_W / 2,
        WORLD_H / 2,
        WORLD_H * 0.68
      );
      vig.addColorStop(0, `rgba(28, 6, 18, ${alpha * 0.55})`);
      vig.addColorStop(1, `rgba(20, 4, 14, ${Math.min(0.85, alpha * 1.35)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Celebratory turbo speed lines along margins during Exit Interchange cruise
    if (state.outroKind === 'victory_cruise') {
      ctx.save();
      const lineAlpha = 0.28 + 0.22 * (1 - state.outroProgress);
      for (let i = 0; i < 14; i++) {
        const side = i % 2 === 0 ? 1 : -1;
        const x = side < 0 ? 6 + ((i * 7) % 24) : WORLD_W - 6 - ((i * 7) % 24);
        const speedY = ((state.time * 920 + i * 110) % (WORLD_H + 140)) - 70;
        const len = 46 + (i % 4) * 20;
        ctx.strokeStyle =
          i % 3 === 0
            ? `rgba(253, 224, 71, ${lineAlpha})`
            : `rgba(34, 211, 238, ${lineAlpha})`;
        ctx.lineWidth = i % 3 === 0 ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.moveTo(x, speedY);
        ctx.lineTo(x, speedY + len);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Phase / Boss callout banner
    if (state.bannerTimer > 0 && state.bannerText) {
      this.drawCalloutBanner(
        ctx,
        state.bannerText,
        state.bannerSubtext,
        state.bannerColor || '#00f0ff',
        state.bannerTimer,
      );
    }
  }

  private drawFinishGate(
    ctx: CanvasRenderingContext2D,
    gateY: number,
    crossed: boolean,
    time: number
  ): void {
    ctx.save();
    const stripH = 26;
    const cols = 12;
    const cellW = ROAD_W / cols;
    const pulse = 0.8 + 0.2 * Math.sin(time * 16);

    // Subtle glowing laser runway ahead/behind finish line
    const glowGrad = ctx.createLinearGradient(0, gateY - 46, 0, gateY + stripH + 22);
    glowGrad.addColorStop(0, 'rgba(34, 211, 238, 0)');
    glowGrad.addColorStop(0.5, crossed ? `rgba(253, 224, 71, ${0.28 * pulse})` : `rgba(34, 197, 94, ${0.24 * pulse})`);
    glowGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = glowGrad;
    ctx.fillRect(ROAD_LEFT, gateY - 46, ROAD_W, stripH + 68);

    // Checkered cyan/gold neon finish cells
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < cols; c++) {
        const isLit = (r + c) % 2 === 0;
        if (isLit) {
          ctx.fillStyle = crossed ? 'rgba(253, 224, 71, 0.92)' : 'rgba(34, 211, 238, 0.92)';
        } else {
          ctx.fillStyle = 'rgba(11, 8, 28, 0.88)';
        }
        ctx.fillRect(ROAD_LEFT + c * cellW, gateY + r * (stripH / 2), cellW, stripH / 2);
      }
    }

    // Horizontal neon laser tape borders
    ctx.strokeStyle = crossed ? '#fde047' : '#22c55e';
    ctx.lineWidth = 3;
    ctx.shadowColor = crossed ? '#fde047' : '#22c55e';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(ROAD_LEFT - 4, gateY);
    ctx.lineTo(ROAD_RIGHT + 4, gateY);
    ctx.moveTo(ROAD_LEFT - 4, gateY + stripH);
    ctx.lineTo(ROAD_RIGHT + 4, gateY + stripH);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Twin guardrail light pylons
    for (const px of [ROAD_LEFT - 6, ROAD_RIGHT + 6]) {
      ctx.fillStyle = '#0b081c';
      ctx.fillRect(px - 6, gateY - 18, 12, stripH + 26);
      ctx.strokeStyle = crossed ? '#fde047' : '#22d3ee';
      ctx.lineWidth = 2;
      ctx.strokeRect(px - 6, gateY - 18, 12, stripH + 26);
      ctx.fillStyle = crossed ? '#fde047' : '#22c55e';
      ctx.beginPath();
      ctx.arc(px, gateY - 12, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Overhead holographic gantry pill reading EXIT INTERCHANGE // CLEAR
    const barW = Math.min(ROAD_W - 22, 246);
    const barH = 22;
    const barX = ROAD_CENTER - barW / 2;
    const barY = gateY - 30;
    ctx.fillStyle = 'rgba(8, 12, 30, 0.94)';
    this.roundRect(ctx, barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.strokeStyle = crossed ? '#fde047' : '#22c55e';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.fillStyle = crossed ? '#fde047' : '#86efac';
    ctx.font = `900 10px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('EXIT INTERCHANGE // CLEAR', ROAD_CENTER, barY + barH / 2 + 0.5);
    ctx.restore();
  }

  private drawCalloutBanner(
    ctx: CanvasRenderingContext2D,
    title: string,
    subtext: string,
    accentColor: string,
    timer: number,
  ): void {
    ctx.save();
    const fade = Math.min(1, timer * 2.2);
    ctx.globalAlpha = fade;

    const bannerY = 198;
    const bannerH = subtext ? 54 : 38;

    // Full-width dark synthwave callout strip
    const grad = ctx.createLinearGradient(0, bannerY, WORLD_W, bannerY);
    grad.addColorStop(0, 'rgba(9, 7, 24, 0)');
    grad.addColorStop(0.12, 'rgba(11, 7, 28, 0.92)');
    grad.addColorStop(0.88, 'rgba(11, 7, 28, 0.92)');
    grad.addColorStop(1, 'rgba(9, 7, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, bannerY - bannerH / 2, WORLD_W, bannerH);

    // Top & bottom neon accent rails
    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, bannerY - bannerH / 2);
    ctx.lineTo(WORLD_W - 22, bannerY - bannerH / 2);
    ctx.moveTo(22, bannerY + bannerH / 2);
    ctx.lineTo(WORLD_W - 22, bannerY + bannerH / 2);
    ctx.stroke();

    // Title
    const maxTextW = WORLD_W - 44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 18px ${FONT_DISPLAY}`;
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK_DARK;
    const titleY = subtext ? bannerY - 8 : bannerY;
    ctx.strokeText(title, ROAD_CENTER, titleY, maxTextW);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(title, ROAD_CENTER, titleY, maxTextW);

    // Subtext
    if (subtext) {
      ctx.font = `800 9.5px ${FONT_MONO}`;
      ctx.fillStyle = accentColor;
      ctx.fillText(subtext, ROAD_CENTER, bannerY + 13, maxTextW);
    }

    ctx.restore();
  }

  // =========================================================================
  // GEOMETRY & COLOR HELPERS
  // =========================================================================

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  private chamferRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    c: number,
  ): void {
    const ch = Math.min(c, w / 3, h / 3);
    ctx.beginPath();
    ctx.moveTo(x + ch, y);
    ctx.lineTo(x + w - ch, y);
    ctx.lineTo(x + w, y + ch);
    ctx.lineTo(x + w, y + h - ch);
    ctx.lineTo(x + w - ch, y + h);
    ctx.lineTo(x + ch, y + h);
    ctx.lineTo(x, y + h - ch);
    ctx.lineTo(x, y + ch);
    ctx.closePath();
  }

  private fillHexagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    this.hexPath(ctx, cx, cy, r);
    ctx.fill();
  }

  private strokeHexagon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    this.hexPath(ctx, cx, cy, r);
    ctx.stroke();
  }

  private hexPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private hexToRgba(hex: string, alpha: number): string {
    if (!hex.startsWith('#')) return hex;
    let raw = hex.slice(1);
    if (raw.length === 3) {
      raw = raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2];
    }
    const num = Number.parseInt(raw, 16);
    if (Number.isNaN(num)) return `rgba(255, 255, 255, ${alpha})`;
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
}
