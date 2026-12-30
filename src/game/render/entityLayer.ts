import { Container, Sprite, Texture } from 'pixi.js';
import type {
  BossKind,
  BossPartKind,
  DroneId,
  ElementId,
  Enemy,
  EnemyKind,
  FlipGate,
  RenderState,
  WingmanId,
} from '../types';
import { PLAYER_Y, ROAD_CENTER, ROAD_LEFT, ROAD_RIGHT, ROAD_W, WORLD_H } from '../config/balance';
import { ELEMENT_META } from '../config/elements';
import { MANUFACTURER_TABLE, RARITY_TABLE } from '../config/weapons';
import { GLITCH_QUIRKS } from '../config/glitch';
import { bumpRarity, isAutoScrapWeapon } from '../loot';
import {
  ELEMENT_VFX_PROFILES,
  parseCssHex,
  POOL_CAPS,
  QUALITY_PRESETS,
} from '../config/vfx';
import { FONT_DISPLAY, FONT_MONO, type AssetBank } from './assetBank';
import { BitmapTextPool, SpritePool } from './spritePools';
import type { QualityTier } from './types';
import { createShieldHexMesh, syncUniformGroup, type ShieldHexMeshBundle } from './shaders';

const DEFENSE_LINE_Y = 620;
const SLIDER_Y = 662;

const ENEMY_SPRITE_MAP: Record<EnemyKind, string> = {
  swarm_runner: 'swarm_runner',
  barrier_bruiser: 'barrier_bruiser',
  bomb_bot: 'enemy_bomb_bot',
  lane_sniper: 'enemy_lane_sniper',
  loot_speeder: 'enemy_loot_speeder',
  mini_boss: 'mini_boss',
  shield_pylon_drone: 'enemy_shield_pylon_drone',
  solar_prism_turret: 'enemy_solar_prism_turret',
  vault_guardian_mech: 'enemy_vault_guardian_mech',
};

const WINGMAN_SPRITE_MAP: Record<WingmanId, string> = {
  vanguard_bruiser: 'wingman_vanguard',
  breacher_mech: 'wingman_breacher',
  heavy_gunner: 'wingman_gunner',
};

const DRONE_SPRITE_MAP: Record<DroneId, string> = {
  gate_hacker: 'drone_hacker',
  lockon_sniper: 'drone_sniper',
  tesla_sentinel: 'drone_tesla',
  magnet_scrap_bot: 'drone_magnet',
};

const BOSS_CHASSIS_MAP: Record<BossKind, string> = {
  war_rig: 'boss_warrig_chassis',
  aegis_carrier: 'boss_aegis_chassis',
  helios_zero: 'boss_helios_chassis',
};

const BOSS_PART_SPRITE_MAP: Record<BossPartKind, string> = {
  left_turret: 'part_warrig_turret',
  right_turret: 'part_warrig_turret',
  armor_pod: 'part_warrig_prow',
  crit_core: 'part_warrig_core',
  left_shield_pylon: 'part_aegis_pylon',
  right_shield_pylon: 'part_aegis_pylon',
  left_missile_pod: 'part_aegis_missile_pod',
  right_missile_pod: 'part_aegis_missile_pod',
  carrier_core: 'part_aegis_core',
  mirror_shield: 'part_helios_mirror',
  sovereign_core: 'part_helios_core',
};

const DROP_ELEMENT_SHORT: Record<ElementId, string> = {
  cryo: 'CRYO',
  shock: 'SHK',
  plasma: 'PLS',
  corrosive: 'CORR',
};

function formatGateLabel(gate: FlipGate): string {
  const v = Math.round(gate.value);
  const sign = v >= 0 ? '+' : '';
  switch (gate.kind) {
    case 'troopers':
      return `${sign}${v} SQD`;
    case 'troopers_mult':
      if (v <= 0) return `${v} SQD`;
      if (v === 1) return '+2 SQD';
      return '×2 SQD';
    case 'fire_rate':
      return `${sign}${v}% ROF`;
    case 'damage':
      return `${sign}${v}% DMG`;
    case 'crit_chance':
      return `${sign}${v}% CRIT`;
  }
}

/**
 * Layers 2–8: Ground FX, Props, Tethers, Y-sorted Enemies + Status Overlays + Hit-Flashes,
 * Multi-Part Bosses, and Hybrid Squad (Troopers, Wingmen, Hero, Drones).
 */
export class EntityLayer {
  public readonly groundFxLayer = new Container();
  public readonly propLayer = new Container();
  public readonly tetherLayer = new Container();
  public readonly enemyLayer = new Container();
  public readonly enemyStatusAddLayer = new Container();
  public readonly bossLayer = new Container();
  public readonly squadLayer = new Container();
  public readonly dropCardLayer = new Container();

  private readonly groundNormPool: SpritePool;
  private readonly groundAddPool: SpritePool;
  private readonly propNormPool: SpritePool;
  private readonly propTextPool: BitmapTextPool;
  private readonly tetherAddPool: SpritePool;

  private readonly enemyShadowPool: SpritePool;
  private readonly enemyBodyPool: SpritePool;
  private readonly enemyStatusNormPool: SpritePool;
  private readonly enemyBarPool: SpritePool;
  private readonly enemyTextPool: BitmapTextPool;
  private readonly enemyStatusAddPool: SpritePool;

  private readonly bossNormPool: SpritePool;
  private readonly bossAddPool: SpritePool;
  private readonly bossTextPool: BitmapTextPool;

  private readonly squadNormPool: SpritePool;
  private readonly squadAddPool: SpritePool;

  private readonly dropCardBgPool: SpritePool;
  private readonly dropCardMonoPool: BitmapTextPool;
  private readonly dropCardDispPool: BitmapTextPool;

  private readonly defenseLine: Sprite;
  private readonly sliderTrack: Sprite;
  private readonly sliderThumb: Sprite;

  // Lightweight pooled ShieldHexShader quads (up to 4 barriers + 1 boss + 1 hero bubble)
  private readonly barrierShieldMeshes: ShieldHexMeshBundle[] = [];
  private readonly bossShieldMesh: ShieldHexMeshBundle | null;
  private readonly heroShieldMesh: ShieldHexMeshBundle | null;

  private readonly sortedEnemies: Enemy[] = [];
  private readonly enemyPosById = new Map<number, Enemy>();
  private qualityTier: QualityTier = 'high';

  private readonly assets: AssetBank;

  constructor(assets: AssetBank) {
    this.assets = assets;
    const glowTex = assets.get('vfx_glow_soft');

    // Layer 2: Ground FX
    const gNorm = new Container();
    const gAdd = new Container();
    this.groundFxLayer.addChild(gNorm, gAdd);
    this.groundNormPool = new SpritePool(gNorm, 32, Texture.WHITE, 'normal');
    this.groundAddPool = new SpritePool(gAdd, 80, Texture.WHITE, 'add');

    this.defenseLine = new Sprite(Texture.WHITE);
    this.defenseLine.position.set(ROAD_LEFT, DEFENSE_LINE_Y);
    this.defenseLine.width = ROAD_W;
    this.defenseLine.height = 2;
    this.defenseLine.tint = 0x38bdf8;
    this.defenseLine.alpha = 0.28;
    gAdd.addChild(this.defenseLine);

    // Layer 3: Props
    this.propNormPool = new SpritePool(this.propLayer, 220, Texture.WHITE, 'normal');
    this.propTextPool = new BitmapTextPool(this.propLayer, 48, FONT_DISPLAY, 16);

    for (let i = 0; i < 4; i++) {
      const m = createShieldHexMesh(100, 18);
      if (m) {
        m.mesh.visible = false;
        this.propLayer.addChild(m.mesh);
        this.barrierShieldMeshes.push(m);
      }
    }

    // Layer 4: Tethers & Loot Beams (add)
    this.tetherAddPool = new SpritePool(this.tetherLayer, 80, Texture.WHITE, 'add');

    // Layer 5: Enemies (normal)
    const eShad = new Container();
    const eBody = new Container();
    const eStat = new Container();
    const eBars = new Container();
    const eTxt = new Container();
    this.enemyLayer.addChild(eShad, eBody, eStat, eBars, eTxt);
    this.enemyShadowPool = new SpritePool(eShad, 240, assets.shadowDisc, 'normal');
    this.enemyBodyPool = new SpritePool(eBody, 240, Texture.WHITE, 'normal');
    this.enemyStatusNormPool = new SpritePool(eStat, POOL_CAPS.statusOverlays, Texture.WHITE, 'normal');
    this.enemyBarPool = new SpritePool(eBars, POOL_CAPS.hpBarSprites, Texture.WHITE, 'normal');
    this.enemyTextPool = new BitmapTextPool(eTxt, 96, FONT_MONO, 12);

    // Layer 6: Enemy additive status overlays & hit-flashes (zero FBO Filters!)
    this.enemyStatusAddPool = new SpritePool(
      this.enemyStatusAddLayer,
      POOL_CAPS.statusOverlays + 96,
      glowTex,
      'add'
    );

    // Layer 7: Boss
    const bNorm = new Container();
    const bAdd = new Container();
    const bTxt = new Container();
    this.bossLayer.addChild(bNorm, bAdd, bTxt);
    this.bossNormPool = new SpritePool(bNorm, 48, Texture.WHITE, 'normal');
    this.bossAddPool = new SpritePool(bAdd, 32, glowTex, 'add');
    this.bossTextPool = new BitmapTextPool(bTxt, 12, FONT_DISPLAY, 14);
    this.bossShieldMesh = createShieldHexMesh(260, 22);
    if (this.bossShieldMesh) {
      this.bossShieldMesh.mesh.visible = false;
      bAdd.addChild(this.bossShieldMesh.mesh);
    }

    // Layer 8: Squad
    const sNorm = new Container();
    const sAdd = new Container();
    this.squadLayer.addChild(sNorm, sAdd);
    this.squadNormPool = new SpritePool(sNorm, 64, Texture.WHITE, 'normal');
    this.squadAddPool = new SpritePool(sAdd, 48, glowTex, 'add');

    this.heroShieldMesh = createShieldHexMesh(56, 56);
    if (this.heroShieldMesh) {
      this.heroShieldMesh.mesh.visible = false;
      sAdd.addChild(this.heroShieldMesh.mesh);
    }

    this.sliderTrack = new Sprite(Texture.WHITE);
    this.sliderTrack.anchor.set(0.5);
    this.sliderTrack.position.set(ROAD_CENTER, SLIDER_Y);
    this.sliderTrack.width = ROAD_W - 24;
    this.sliderTrack.height = 4;
    this.sliderTrack.tint = 0x38bdf8;
    this.sliderTrack.alpha = 0.22;
    sAdd.addChild(this.sliderTrack);

    this.sliderThumb = new Sprite(glowTex);
    this.sliderThumb.anchor.set(0.5);
    this.sliderThumb.position.set(ROAD_CENTER, SLIDER_Y);
    this.sliderThumb.width = 48;
    this.sliderThumb.height = 18;
    this.sliderThumb.tint = 0x22d3ee;
    this.sliderThumb.alpha = 0.55;
    sAdd.addChild(this.sliderThumb);

    // Layer 14b: Floating Loot Drop Cards & Crate Previews (above bullets, below damage numbers)
    const dcBg = new Container();
    const dcMono = new Container();
    const dcDisp = new Container();
    this.dropCardLayer.addChild(dcBg, dcMono, dcDisp);
    this.dropCardBgPool = new SpritePool(dcBg, 96, Texture.WHITE, 'normal');
    this.dropCardMonoPool = new BitmapTextPool(dcMono, 72, FONT_MONO, 10);
    this.dropCardDispPool = new BitmapTextPool(dcDisp, 28, FONT_DISPLAY, 11);
  }

  public refreshTextures(): void {
    this.enemyShadowPool.replaceTexture(this.assets.shadowDisc);
  }

  public setQualityTier(tier: QualityTier): void {
    this.qualityTier = tier;
  }

  public get activeSprites(): number {
    return (
      this.groundNormPool.activeCount +
      this.groundAddPool.activeCount +
      this.propNormPool.activeCount +
      this.propTextPool.activeCount +
      this.tetherAddPool.activeCount +
      this.enemyShadowPool.activeCount +
      this.enemyBodyPool.activeCount +
      this.enemyStatusNormPool.activeCount +
      this.enemyBarPool.activeCount +
      this.enemyTextPool.activeCount +
      this.enemyStatusAddPool.activeCount +
      this.bossNormPool.activeCount +
      this.bossAddPool.activeCount +
      this.bossTextPool.activeCount +
      this.squadNormPool.activeCount +
      this.squadAddPool.activeCount +
      this.dropCardBgPool.activeCount +
      this.dropCardMonoPool.activeCount +
      this.dropCardDispPool.activeCount
    );
  }

  public get maxSprites(): number {
    return (
      this.groundNormPool.capacity +
      this.groundAddPool.capacity +
      this.propNormPool.capacity +
      this.propTextPool.capacity +
      this.tetherAddPool.capacity +
      this.enemyShadowPool.capacity +
      this.enemyBodyPool.capacity +
      this.enemyStatusNormPool.capacity +
      this.enemyBarPool.capacity +
      this.enemyTextPool.capacity +
      this.enemyStatusAddPool.capacity +
      this.bossNormPool.capacity +
      this.bossAddPool.capacity +
      this.bossTextPool.capacity +
      this.squadNormPool.capacity +
      this.squadAddPool.capacity +
      this.dropCardBgPool.capacity +
      this.dropCardMonoPool.capacity +
      this.dropCardDispPool.capacity
    );
  }

  public render(state: RenderState): void {
    this.groundNormPool.beginFrame();
    this.groundAddPool.beginFrame();
    this.propNormPool.beginFrame();
    this.propTextPool.beginFrame();
    this.tetherAddPool.beginFrame();
    this.enemyShadowPool.beginFrame();
    this.enemyBodyPool.beginFrame();
    this.enemyStatusNormPool.beginFrame();
    this.enemyBarPool.beginFrame();
    this.enemyTextPool.beginFrame();
    this.enemyStatusAddPool.beginFrame();
    this.bossNormPool.beginFrame();
    this.bossAddPool.beginFrame();
    this.bossTextPool.beginFrame();
    this.squadNormPool.beginFrame();
    this.squadAddPool.beginFrame();
    this.dropCardBgPool.beginFrame();
    this.dropCardMonoPool.beginFrame();
    this.dropCardDispPool.beginFrame();

    const preset = QUALITY_PRESETS[this.qualityTier];

    this.renderGroundFx(state);
    this.renderProps(state, preset.enableShieldShader);
    this.renderEnemies(state, preset.mobStatusOverlayCap);
    this.renderBoss(state, preset.enableShieldShader);
    this.renderSquad(state, preset.enableShieldShader);

    this.groundNormPool.endFrame();
    this.groundAddPool.endFrame();
    this.propNormPool.endFrame();
    this.propTextPool.endFrame();
    this.tetherAddPool.endFrame();
    this.enemyShadowPool.endFrame();
    this.enemyBodyPool.endFrame();
    this.enemyStatusNormPool.endFrame();
    this.enemyBarPool.endFrame();
    this.enemyTextPool.endFrame();
    this.enemyStatusAddPool.endFrame();
    this.bossNormPool.endFrame();
    this.bossAddPool.endFrame();
    this.bossTextPool.endFrame();
    this.squadNormPool.endFrame();
    this.squadAddPool.endFrame();
    this.dropCardBgPool.endFrame();
    this.dropCardMonoPool.endFrame();
    this.dropCardDispPool.endFrame();
  }

  private renderGroundFx(state: RenderState): void {
    // 1. Acid Pools (Meltdown combo craters)
    const poolTex = this.assets.get('vfx_acid_pool');
    for (let i = 0; i < state.acidPools.length; i++) {
      const ap = state.acidPools[i];
      const sp = this.groundNormPool.next(poolTex);
      if (!sp) break;
      const ratio = ap.maxLife > 0 ? Math.max(0, ap.life / ap.maxLife) : 0;
      const pulse = 0.94 + 0.08 * Math.sin(state.time * 7 + i);
      sp.anchor.set(0.5);
      sp.position.set(ap.x, ap.y);
      sp.width = ap.radius * 2.1 * pulse;
      sp.height = ap.radius * 2.1 * pulse;
      sp.tint = 0xffffff;
      sp.alpha = Math.min(0.88, ratio * 2.2);
    }

    // 2. Sniper Telegraphs
    for (let i = 0; i < state.sniperBeams.length; i++) {
      const sb = state.sniperBeams[i];
      if (sb.phase !== 'telegraph') continue;
      const sp = this.groundAddPool.next(Texture.WHITE);
      if (!sp) break;
      sp.anchor.set(0.5, 0);
      sp.position.set(sb.x, sb.y);
      sp.rotation = 0;
      sp.width = Math.max(2, sb.width * (0.25 + 0.75 * sb.progress));
      sp.height = WORLD_H - sb.y;
      sp.tint = 0xff2b55;
      sp.alpha = 0.16 + 0.34 * sb.progress * (0.65 + 0.35 * Math.sin(state.time * 28));
    }

    // 3. Orbital Strike Telegraphs
    const ringTex = this.assets.get('vfx_ring_crisp');
    for (let i = 0; i < state.orbitalStrikes.length; i++) {
      const os = state.orbitalStrikes[i];
      if (os.phase !== 'telegraph') continue;
      const prog = os.duration > 0 ? 1 - Math.max(0, os.timer / os.duration) : 1;
      const outer = this.groundAddPool.next(ringTex);
      if (outer) {
        outer.anchor.set(0.5);
        outer.position.set(os.x, os.y);
        outer.width = os.radius * 2;
        outer.height = os.radius * 2;
        outer.tint = 0xff2b55;
        outer.alpha = 0.45 + 0.4 * prog;
      }
      const inner = this.groundAddPool.next(ringTex);
      if (inner) {
        inner.anchor.set(0.5);
        inner.position.set(os.x, os.y);
        const r = Math.max(6, os.radius * 2 * (1 - prog * 0.85));
        inner.width = r;
        inner.height = r;
        inner.tint = 0xfef08a;
        inner.alpha = 0.65;
      }
    }

    // 4. Solar Prism Ray Telegraphs
    for (let i = 0; i < state.prismRays.length; i++) {
      const pr = state.prismRays[i];
      if (pr.phase !== 'telegraph') continue;
      const sp = this.groundAddPool.next(Texture.WHITE);
      if (!sp) break;
      sp.anchor.set(0.5, 0);
      sp.position.set(pr.x, pr.y);
      sp.rotation = -pr.angle;
      sp.width = Math.max(3, pr.width * 0.4);
      sp.height = pr.length;
      sp.tint = 0xfbbf24;
      sp.alpha = 0.25 + 0.35 * pr.progress;
    }

    // 5. Mini-Boss Sweeping Laser Telegraphs + Sweep Path Indicator
    for (let i = 0; i < state.enemyLasers.length; i++) {
      const el = state.enemyLasers[i];
      if (el.phase !== 'telegraph') continue;
      const colorHex = parseCssHex(el.color, 0xf43f5e);
      const sp = this.groundAddPool.next(Texture.WHITE);
      if (sp) {
        sp.anchor.set(0.5, 0);
        sp.position.set(el.x, el.y);
        sp.rotation = 0;
        sp.width = Math.max(4, el.width * (0.35 + 0.65 * el.progress));
        sp.height = WORLD_H - el.y;
        sp.tint = colorHex;
        sp.alpha = 0.22 + 0.34 * el.progress * (0.65 + 0.35 * Math.sin(state.time * 26));
      }
      // Subtle horizontal sweep-direction band showing startX -> endX
      const pathMin = Math.min(el.startX, el.endX);
      const pathMax = Math.max(el.startX, el.endX);
      const arrow = this.groundAddPool.next(Texture.WHITE);
      if (arrow) {
        arrow.anchor.set(0, 0.5);
        arrow.position.set(pathMin, PLAYER_Y - 16);
        arrow.rotation = 0;
        arrow.width = Math.max(8, pathMax - pathMin);
        arrow.height = 6;
        arrow.tint = parseCssHex(el.accentColor, 0xfbbf24);
        arrow.alpha = 0.24 + 0.16 * Math.sin(state.time * 18);
      }
    }

    // 6. Boss Laser Telegraphs & War-Rig Ram Lane Warning
    if (state.boss && !state.boss.defeated) {
      const bossTint =
        state.boss.kind === 'aegis_carrier'
          ? 0x38bdf8
          : state.boss.kind === 'helios_zero'
            ? 0xfbbf24
            : 0xff2b55;
      if (state.boss.ramState === 'telegraph') {
        const laneX = state.boss.ramLaneX ?? state.boss.x;
        const startY = state.boss.y + state.boss.h * 0.3;
        const ramStrip = this.groundAddPool.next(Texture.WHITE);
        if (ramStrip) {
          ramStrip.anchor.set(0.5, 0);
          ramStrip.position.set(laneX, startY);
          ramStrip.rotation = 0;
          ramStrip.width = state.boss.w * 0.58;
          ramStrip.height = Math.max(40, PLAYER_Y + 24 - startY);
          ramStrip.tint = 0xff2b55;
          ramStrip.alpha = 0.22 + 0.28 * Math.abs(Math.sin(state.time * 16));
        }
        const ramEdge = this.groundAddPool.next(Texture.WHITE);
        if (ramEdge) {
          ramEdge.anchor.set(0.5, 0.5);
          ramEdge.position.set(laneX, PLAYER_Y);
          ramEdge.rotation = 0;
          ramEdge.width = state.boss.w * 0.58;
          ramEdge.height = 6;
          ramEdge.tint = 0xfef08a;
          ramEdge.alpha = 0.72;
        }
      }
      const lasers = [state.boss.laser, state.boss.secondaryLaser];
      for (const lz of lasers) {
        if (!lz || !lz.active || lz.phase !== 'telegraph') continue;
        const sp = this.groundAddPool.next(Texture.WHITE);
        if (!sp) break;
        const startY = state.boss.y + state.boss.h * 0.35;
        sp.anchor.set(0.5, 0);
        sp.position.set(lz.laneX, startY);
        sp.rotation = 0;
        sp.width = lz.width;
        sp.height = WORLD_H - startY;
        sp.tint = bossTint;
        sp.alpha = 0.2 + 0.25 * Math.sin(state.time * 24);
      }
    }
  }

  private renderProps(state: RenderState, enableShieldShader: boolean): void {
    // 1. Finish Gate
    if (state.finishGateY !== null) {
      const fg = this.propNormPool.next(Texture.WHITE);
      if (fg) {
        fg.anchor.set(0.5);
        fg.position.set(ROAD_CENTER, state.finishGateY);
        fg.width = ROAD_W;
        fg.height = 14;
        fg.tint = state.finishGateCrossed ? 0x22c55e : 0xfbbf24;
        fg.alpha = 0.85;
      }
      const txt = this.propTextPool.next('SECTOR FINISH');
      if (txt) {
        txt.position.set(ROAD_CENTER, state.finishGateY - 14);
        txt.scale.set(0.75);
        txt.tint = 0xfef08a;
      }
    }

    // 2. Flip-Gates (g.x, g.y is the top-left corner of the lane rect; center is cx, cy)
    const gatePylonTex = this.assets.get('flip_gate_pylon');
    for (let i = 0; i < state.gates.length; i++) {
      const g = state.gates[i];
      if (g.consumed || g.lockedOut) continue;
      const cx = g.x + g.w * 0.5;
      const cy = g.y + g.h * 0.5;
      const isPos = g.value > 0;
      const panelHex = g.overclocked ? 0xfbbf24 : isPos ? 0x22c55e : 0xff2b55;

      // Translucent tinted energy panel centered cleanly in its lane
      const panel = this.propNormPool.next(Texture.WHITE);
      if (panel) {
        panel.anchor.set(0.5);
        panel.position.set(cx, cy);
        panel.width = g.w - 8;
        panel.height = g.h;
        panel.tint = g.hitFlash > 0 ? 0xffffff : panelHex;
        panel.alpha = g.hitFlash > 0 ? 0.55 : 0.28;
      }

      // Left & right gate pylons aligned to lane boundaries
      for (const side of [-1, 1]) {
        const py = this.propNormPool.next(gatePylonTex);
        if (py) {
          py.anchor.set(0.5);
          py.position.set(cx + side * (g.w * 0.5 - 4), cy);
          py.width = 16;
          py.height = g.h + 12;
          py.tint = g.overclocked ? 0xfef08a : 0xffffff;
          py.alpha = 1;
        }
      }

      // Charge / Overclock progress bar along bottom of gate
      if (isPos && g.overclockEligible && !g.overclocked && g.overclockNeeded > 0) {
        const ocFrac = Math.min(1, g.overclockCharge / g.overclockNeeded);
        const bar = this.propNormPool.next(Texture.WHITE);
        if (bar) {
          bar.anchor.set(0, 0.5);
          bar.position.set(cx - g.w * 0.42, cy + g.h * 0.42);
          bar.width = g.w * 0.84 * ocFrac;
          bar.height = 4;
          bar.tint = 0xfbbf24;
          bar.alpha = 0.95;
        }
      } else if (g.chargeNeeded > 0) {
        const frac = Math.min(1, g.charge / g.chargeNeeded);
        const bar = this.propNormPool.next(Texture.WHITE);
        if (bar) {
          bar.anchor.set(0, 0.5);
          bar.position.set(cx - g.w * 0.42, cy + g.h * 0.42);
          bar.width = g.w * 0.84 * frac;
          bar.height = 4;
          bar.tint = panelHex;
          bar.alpha = 0.92;
        }
      }

      // Gate value text centered in lane
      const lbl = this.propTextPool.next(formatGateLabel(g));
      if (lbl) {
        lbl.position.set(cx, cy - 2);
        lbl.scale.set(0.76);
        lbl.tint = g.overclocked ? 0xfef08a : isPos ? 0x86efac : 0xffa6b8;
      }
    }

    // 3. Shield Barriers (with ShieldHexShader!)
    const barPylonTex = this.assets.get('shield_barrier_pylon');
    let shaderIdx = 0;
    for (let i = 0; i < state.barriers.length; i++) {
      const b = state.barriers[i];
      if (b.broken) continue;

      if (enableShieldShader && shaderIdx < this.barrierShieldMeshes.length) {
        const bundle = this.barrierShieldMeshes[shaderIdx++];
        bundle.mesh.visible = true;
        bundle.mesh.position.set(b.x - b.w * 0.5, b.y - b.h * 0.5);
        bundle.mesh.scale.set(b.w / 100, b.h / 18);
        bundle.uniforms.uTime = state.time;
        bundle.uniforms.uHitPulse = Math.min(1, b.hitFlash * 6);
        bundle.uniforms.uColor[0] = 0.22;
        bundle.uniforms.uColor[1] = 0.85;
        bundle.uniforms.uColor[2] = 1.0;
        bundle.uniforms.uAlpha = 0.92;
        syncUniformGroup(bundle.mesh.shader, 'shieldUniforms', bundle.uniforms);
      } else {
        const wall = this.propNormPool.next(Texture.WHITE);
        if (wall) {
          wall.anchor.set(0.5);
          wall.position.set(b.x, b.y);
          wall.width = b.w;
          wall.height = b.h;
          wall.tint = b.hitFlash > 0 ? 0xffffff : 0x38bdf8;
          wall.alpha = 0.55;
        }
      }

      for (const side of [-1, 1]) {
        const py = this.propNormPool.next(barPylonTex);
        if (py) {
          py.anchor.set(0.5);
          py.position.set(b.x + side * (b.w * 0.5), b.y);
          py.width = 22;
          py.height = 22;
          py.tint = 0xffffff;
        }
      }
      this.drawMiniBar(this.propNormPool, b.x, b.y - b.h * 0.5 - 6, b.w * 0.72, b.hp / Math.max(1, b.maxHp), 0x38bdf8);
    }
    for (let k = shaderIdx; k < this.barrierShieldMeshes.length; k++) {
      this.barrierShieldMeshes[k].mesh.visible = false;
    }

    // 4. Explosive Barrels
    const barrelTex = this.assets.get('barrel_base');
    const glowTex = this.assets.get('vfx_glow_soft');
    for (let i = 0; i < state.barrels.length; i++) {
      const bar = state.barrels[i];
      if (bar.detonated) continue;
      const sp = this.propNormPool.next(barrelTex);
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(bar.x, bar.y);
        sp.width = bar.radius * 2.1;
        sp.height = bar.radius * 2.5;
        sp.tint = bar.hitFlash > 0 ? 0xffffff : 0xffffff;
      }
      // Elemental collar glow
      const elemHex = bar.element ? ELEMENT_VFX_PROFILES[bar.element].primaryHex : 0xff4d2e;
      const gl = this.tetherAddPool.next(glowTex);
      if (gl) {
        gl.anchor.set(0.5);
        gl.position.set(bar.x, bar.y);
        gl.width = bar.radius * 3.0;
        gl.height = bar.radius * 3.0;
        gl.tint = elemHex;
        gl.alpha = 0.42 + 0.15 * Math.sin(state.time * 8 + i);
      }
    }

    // 5. Loot Crates (Armored & Vault)
    const armTex = this.assets.get('armored_crate');
    const vaultTex = this.assets.get('vault_crate');
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (c.broken) continue;
      const sp = this.propNormPool.next(c.kind === 'vault' ? vaultTex : armTex);
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(c.x, c.y);
        sp.width = c.w * 1.12;
        sp.height = c.h * 1.15;
        sp.tint = c.hitFlash > 0 ? 0xffffff : 0xffffff;
      }
      const rarHex = parseCssHex(RARITY_TABLE[c.rarity]?.color ?? '#38bdf8', 0x38bdf8);
      // Rarity glow slit overlay
      const slit = this.tetherAddPool.next(glowTex);
      if (slit) {
        slit.anchor.set(0.5);
        slit.position.set(c.x, c.y);
        slit.width = c.w * 0.9;
        slit.height = c.h * 0.55;
        slit.tint = rarHex;
        slit.alpha = 0.48;
      }
      if (c.kind === 'armored' && c.unlocked && !c.overclocked) {
        this.drawMiniBar(
          this.propNormPool,
          c.x,
          c.y - c.h * 0.5 - 7,
          c.w * 0.85,
          c.overclockCharge / Math.max(1, c.overclockNeeded),
          0xff2bd6
        );
      } else {
        this.drawMiniBar(
          this.propNormPool,
          c.x,
          c.y - c.h * 0.5 - 7,
          c.w * 0.85,
          c.hp / Math.max(1, c.maxHp),
          rarHex
        );
      }
      this.renderCratePreviewTag(c.x, c.y - c.h * 0.5 - 12, c);
    }

    // 6. Loot Drops (Weapon Pedestals & Scrap Cells + Rarity Light Pillars + Floating Cards)
    const pedTex = this.assets.get('pickup_weapon_pedestal');
    const scrapTex = this.assets.get('pickup_scrap_cell');
    for (let i = 0; i < state.drops.length; i++) {
      const d = state.drops[i];
      if (d.collected) continue;
      const isWeapon = d.kind === 'weapon' && Boolean(d.weapon);
      const isAutoScrap =
        isWeapon && d.weapon
          ? isAutoScrapWeapon(d.weapon.dps, state.weapon.dps, d.weapon.rarity)
          : false;
      const rarHex = isAutoScrap
        ? 0xfde047
        : parseCssHex(RARITY_TABLE[d.rarity]?.color ?? '#fbbf24', 0xfbbf24);
      const sp = this.propNormPool.next(isWeapon ? pedTex : scrapTex);
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(d.x, d.y);
        const bob = 1 + 0.08 * Math.sin(state.time * 7 + i);
        const sz = (isWeapon ? 36 : 24) * bob;
        sp.width = sz;
        sp.height = sz;
        sp.tint = isAutoScrap ? 0xfef08a : 0xffffff;
      }
      // Rarity / Auto-Scrap light pillar in tetherLayer (add) + Floating Info Card
      if (isWeapon && d.weapon) {
        const isHigh = d.rarity === 'epic' || d.rarity === 'legendary' || d.rarity === 'glitched';
        const beam = this.tetherAddPool.next(Texture.WHITE);
        if (beam) {
          beam.anchor.set(0.5, 1);
          beam.position.set(d.x, d.y + 4);
          beam.width = isHigh || isAutoScrap ? 16 : 12;
          beam.height = isHigh || isAutoScrap ? 116 : 82;
          beam.tint = rarHex;
          beam.alpha = 0.44 + 0.18 * Math.sin(state.time * 9 + i);
        }
        const effectiveScrap = Math.max(1, Math.round(d.scrapAmount * state.scrapMult));
        this.renderWeaponDropCard(d.x, d.y, d.weapon, state.weapon.dps, effectiveScrap, isAutoScrap);
      }
    }

    // 7. Enemy & Boss Projectiles (artillery shells, shootable rolling mines, solar orbs)
    const ringTex = this.assets.get('vfx_ring_crisp');
    for (let i = 0; i < state.enemyProjectiles.length; i++) {
      const p = state.enemyProjectiles[i];
      const colorHex = parseCssHex(p.color, 0xff2e63);
      const accentHex = parseCssHex(p.accentColor, 0xfde047);
      const pulse = 1 + 0.1 * Math.sin(p.pulse);

      // Outer additive glow halo
      const halo = this.tetherAddPool.next(glowTex);
      if (halo) {
        halo.anchor.set(0.5);
        halo.position.set(p.x, p.y);
        halo.width = p.radius * 3.1 * pulse;
        halo.height = p.radius * 3.1 * pulse;
        halo.tint = p.hitFlash && p.hitFlash > 0 ? 0xffffff : colorHex;
        halo.alpha = p.kind === 'solar_orb' ? 0.78 : 0.6;
      }

      if (p.kind === 'rolling_mine') {
        const ring = this.propNormPool.next(ringTex);
        if (ring) {
          ring.anchor.set(0.5);
          ring.position.set(p.x, p.y);
          ring.rotation = p.pulse * 0.5;
          ring.width = p.radius * 2.25;
          ring.height = p.radius * 2.25;
          ring.tint = p.hitFlash && p.hitFlash > 0 ? 0xffffff : colorHex;
          ring.alpha = 0.96;
        }
        const core = this.propNormPool.next(glowTex);
        if (core) {
          core.anchor.set(0.5);
          core.position.set(p.x, p.y);
          core.width = p.radius * 1.15 * pulse;
          core.height = p.radius * 1.15 * pulse;
          core.tint = accentHex;
          core.alpha = 0.95;
        }
        if (p.maxHp > 0) {
          this.drawMiniBar(
            this.propNormPool,
            p.x,
            p.y - p.radius - 7,
            p.radius * 2.0,
            Math.max(0, p.hp) / p.maxHp,
            0xfbbf24
          );
        }
      } else {
        const core = this.propNormPool.next(ringTex);
        if (core) {
          core.anchor.set(0.5);
          core.position.set(p.x, p.y);
          core.width = p.radius * 1.85;
          core.height = p.radius * 1.85;
          core.tint = colorHex;
          core.alpha = 0.95;
        }
        const inner = this.tetherAddPool.next(glowTex);
        if (inner) {
          inner.anchor.set(0.5);
          inner.position.set(p.x, p.y);
          inner.width = p.radius * 1.25 * pulse;
          inner.height = p.radius * 1.25 * pulse;
          inner.tint = accentHex;
          inner.alpha = 0.92;
        }
      }
    }
  }


  private drawCardRect(
    x: number,
    y: number,
    w: number,
    h: number,
    tint: number,
    alpha: number
  ): void {
    const sp = this.dropCardBgPool.next(Texture.WHITE);
    if (!sp) return;
    sp.anchor.set(0, 0);
    sp.position.set(x, y);
    sp.width = w;
    sp.height = h;
    sp.tint = tint;
    sp.alpha = alpha;
  }

  private renderCratePreviewTag(
    cx: number,
    bottomY: number,
    crate: RenderState['crates'][number]
  ): void {
    if (bottomY < 8) return;
    if (crate.kind === 'vault') {
      const w = 88;
      const h = 17;
      const x = Math.max(ROAD_LEFT + 4, Math.min(ROAD_RIGHT - w - 4, cx - w * 0.5));
      const y = bottomY - h;
      this.drawCardRect(x, y, w, h, 0x241604, 0.9);
      this.drawCardRect(x, y, w, 2, 0xfbbf24, 0.95);
      const t = this.dropCardMonoPool.next('VAULT DRAFT');
      if (t) {
        t.anchor.set(0.5, 0.5);
        t.position.set(x + w * 0.5, y + h * 0.5 + 1);
        t.scale.set(0.86);
        t.tint = 0xfef08a;
      }
      return;
    }

    const isOverclocking = crate.unlocked && !crate.overclocked;
    const rarHex = isOverclocking
      ? 0xff2bd6
      : parseCssHex(RARITY_TABLE[crate.rarity]?.color ?? '#38bdf8', 0x38bdf8);
    const labelStr = isOverclocking
      ? `OC -> ${RARITY_TABLE[bumpRarity(crate.rarity, 1)].label}`
      : `${RARITY_TABLE[crate.rarity].label}${crate.overclockEligible && !crate.overclocked ? ' +OC' : ''}`;
    const w = Math.max(82, Math.min(120, Math.round(labelStr.length * 6.8 + 16)));
    const h = 18;
    const x = Math.max(ROAD_LEFT + 4, Math.min(ROAD_RIGHT - w - 4, cx - w * 0.5));
    const y = bottomY - h;

    this.drawCardRect(x, y, w, h, isOverclocking ? 0x240928 : 0x090718, 0.9);
    this.drawCardRect(x, y, w, 2, rarHex, 0.96);
    const t = this.dropCardMonoPool.next(labelStr);
    if (t) {
      t.anchor.set(0.5, 0.5);
      t.position.set(x + w * 0.5, y + h * 0.5 + 1);
      t.scale.set(0.84);
      t.tint = isOverclocking ? 0xfef08a : rarHex;
    }
  }

  private renderWeaponDropCard(
    dropX: number,
    dropY: number,
    weapon: NonNullable<RenderState['drops'][number]['weapon']>,
    equippedDps: number,
    effectiveScrap: number,
    isAutoScrap: boolean
  ): void {
    const cardW = isAutoScrap ? 136 : 144;
    const cardH = 56;
    const cardX = Math.max(
      ROAD_LEFT + 6,
      Math.min(ROAD_RIGHT - cardW - 6, dropX - cardW * 0.5)
    );
    const cardY = Math.max(8, dropY - cardH - 22);

    if (isAutoScrap) {
      // Golden Auto-Scrap card
      this.drawCardRect(cardX - 1, cardY - 1, cardW + 2, cardH + 2, 0xfde047, 0.92);
      this.drawCardRect(cardX, cardY, cardW, cardH, 0x201404, 0.95);
      this.drawCardRect(cardX, cardY, 4, cardH, 0xfacc15, 1);

      const h1 = this.dropCardMonoPool.next('$ AUTO-SCRAP');
      if (h1) {
        h1.anchor.set(0, 0);
        h1.position.set(cardX + 8, cardY + 4);
        h1.scale.set(0.86);
        h1.tint = 0xfde047;
      }
      const cash = this.dropCardMonoPool.next('$$$');
      if (cash) {
        cash.anchor.set(1, 0);
        cash.position.set(cardX + cardW - 6, cardY + 4);
        cash.scale.set(0.84);
        cash.tint = 0xfacc15;
      }
      const l2 = this.dropCardDispPool.next(`+${effectiveScrap} RUN SCRAP`);
      if (l2) {
        l2.anchor.set(0, 0);
        l2.position.set(cardX + 8, cardY + 16);
        l2.scale.set(0.95);
        l2.tint = 0xfef08a;
      }
      const lossPct =
        equippedDps > 0 ? Math.round(((equippedDps - weapon.dps) / equippedDps) * 100) : 0;
      const rarShort = RARITY_TABLE[weapon.rarity].label.slice(0, 4);
      const shortLbl = weapon.shortName.length > 7 ? weapon.shortName.slice(0, 7) : weapon.shortName;
      const l3 = this.dropCardMonoPool.next(`[${rarShort}] LV.${weapon.level} ${shortLbl} -${lossPct}%`);
      if (l3) {
        l3.anchor.set(0, 0);
        l3.position.set(cardX + 8, cardY + 32);
        l3.scale.set(0.76);
        l3.tint = 0xfde047;
      }
      const l4 = this.dropCardMonoPool.next('TOUCH OR PASS = CASH');
      if (l4) {
        l4.anchor.set(0, 0);
        l4.position.set(cardX + 8, cardY + 44);
        l4.scale.set(0.74);
        l4.tint = 0xfbbf24;
      }
      return;
    }

    const meta = RARITY_TABLE[weapon.rarity];
    const isGlitched = weapon.rarity === 'glitched';
    const rarHex = parseCssHex(meta.color, 0x38bdf8);
    const mfg = MANUFACTURER_TABLE[weapon.manufacturer];
    const mfgHex = parseCssHex(mfg.color, 0x22d3ee);

    // Outer rarity border + dark card body + 4px left rarity stripe
    if (isGlitched) {
      this.drawCardRect(cardX - 2, cardY - 2, cardW + 2, cardH + 2, 0x00f0ff, 0.78);
    }
    this.drawCardRect(cardX - 1, cardY - 1, cardW + 2, cardH + 2, rarHex, 0.94);
    this.drawCardRect(cardX, cardY, cardW, cardH, isGlitched ? 0x140410 : 0x090718, 0.94);
    this.drawCardRect(cardX, cardY, 4, cardH, rarHex, 1);

    // Line 1: [RAR] LV.X SHORTNAME (left) + MFG code (right)
    const rarShort = isGlitched ? 'GLIT' : meta.label.slice(0, 4);
    const l1 = this.dropCardMonoPool.next(`[${rarShort}] LV.${weapon.level} ${weapon.shortName}`);
    if (l1) {
      l1.anchor.set(0, 0);
      l1.position.set(cardX + 8, cardY + 4);
      l1.scale.set(0.8);
      l1.tint = rarHex;
    }
    const mfgTxt = this.dropCardMonoPool.next(mfg.code);
    if (mfgTxt) {
      mfgTxt.anchor.set(1, 0);
      mfgTxt.position.set(cardX + cardW - 5, cardY + 4);
      mfgTxt.scale.set(0.74);
      mfgTxt.tint = mfgHex;
    }

    // Line 2: Element + top badge/quirk
    const elShort = weapon.element ? DROP_ELEMENT_SHORT[weapon.element] : 'KIN';
    const elHex = weapon.element
      ? parseCssHex(ELEMENT_META[weapon.element].glowColor, 0x67e8f9)
      : 0xcbd5e1;
    const quirkTag =
      isGlitched && weapon.glitchQuirk ? GLITCH_QUIRKS[weapon.glitchQuirk].shortBadge : null;
    const badgeStr = quirkTag ?? weapon.tagBadges.slice(0, 2).join(' · ');
    const l2 = this.dropCardMonoPool.next(badgeStr ? `${elShort} · ${badgeStr}` : elShort);
    if (l2) {
      l2.anchor.set(0, 0);
      l2.position.set(cardX + 8, cardY + 17);
      l2.scale.set(0.76);
      l2.tint = elHex;
    }

    // Line 3: DPS & delta vs equipped weapon
    const diff = Math.round(weapon.dps - equippedDps);
    const pct = equippedDps > 0 ? Math.round((diff / equippedDps) * 100) : 0;
    const isUpgrade = diff >= 0;
    const diffStr = isUpgrade
      ? `${weapon.dps} DPS ▲+${diff} (+${pct}%)`
      : `${weapon.dps} DPS ▼${diff} (${pct}%)`;
    const l3 = this.dropCardMonoPool.next(diffStr);
    if (l3) {
      l3.anchor.set(0, 0);
      l3.position.set(cardX + 8, cardY + 30);
      l3.scale.set(0.78);
      l3.tint = isUpgrade ? 0x4ade80 : 0xfb923c;
    }

    // Line 4: Scrap fallback hint
    const l4 = this.dropCardMonoPool.next(`MISS = +${effectiveScrap} SCRAP`);
    if (l4) {
      l4.anchor.set(0, 0);
      l4.position.set(cardX + 8, cardY + 43);
      l4.scale.set(0.74);
      l4.tint = 0xfcd34d;
    }
  }

  private renderEnemies(state: RenderState, mobStatusCap: number): void {
    // Reuse scratch array & position map for Y-sorting and Shield Pylon tethers
    this.sortedEnemies.length = 0;
    this.enemyPosById.clear();
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;
      this.sortedEnemies.push(e);
      this.enemyPosById.set(e.id, e);
    }
    this.sortedEnemies.sort((a, b) => a.y - b.y);

    const glowTex = this.assets.get('vfx_glow_soft');
    const ringTex = this.assets.get('vfx_ring_crisp');
    const zapTex = this.assets.get('vfx_zap_seg');

    let statusSpritesUsed = 0;

    for (let i = 0; i < this.sortedEnemies.length; i++) {
      const e = this.sortedEnemies[i];

      // Shield Pylon Drone tethers (Layer 4)
      if (e.kind === 'shield_pylon_drone' && e.pylonTargets && e.pylonTargets.length > 0) {
        for (let t = 0; t < e.pylonTargets.length; t++) {
          const target = this.enemyPosById.get(e.pylonTargets[t]);
          if (!target) continue;
          const dx = target.x - e.x;
          const dy = target.y - e.y;
          const len = Math.hypot(dx, dy);
          if (len < 2) continue;
          const beam = this.tetherAddPool.next(zapTex);
          if (beam) {
            beam.anchor.set(0.5, 0);
            beam.position.set(e.x, e.y);
            beam.rotation = Math.atan2(dy, dx) - Math.PI * 0.5;
            beam.width = 10;
            beam.height = len;
            beam.tint = 0x38e8ff;
            beam.alpha = 0.65;
          }
        }
      }

      // Ground shadow
      const sh = this.enemyShadowPool.next(this.assets.shadowDisc);
      if (sh) {
        sh.anchor.set(0.5);
        sh.position.set(e.x, e.y + e.radius * 0.65);
        sh.width = e.radius * 2.1;
        sh.height = e.radius * 0.95;
        sh.alpha = 0.65;
      }

      // Enemy sprite
      const spriteKey = ENEMY_SPRITE_MAP[e.kind] ?? 'swarm_runner';
      const tex = this.assets.get(spriteKey);
      const body = this.enemyBodyPool.next(tex);
      const spriteDim = e.radius * (e.kind === 'mini_boss' ? 2.45 : e.kind === 'loot_speeder' ? 2.4 : 2.3);
      if (body) {
        body.anchor.set(0.5);
        body.position.set(e.x, e.y);
        if (e.kind === 'loot_speeder' && e.speederDir) {
          body.rotation = e.speederDir * 0.22;
        } else {
          body.rotation = Math.sin(e.wobblePhase) * 0.04;
        }
        const aspect = tex.width > 0 && tex.height > 0 ? tex.width / tex.height : 1;
        body.width = aspect >= 1 ? spriteDim : spriteDim * aspect;
        body.height = aspect >= 1 ? spriteDim / aspect : spriteDim;

        // Subtle Cryo chill tint; never replace with Filters
        const hasCryo = Boolean(e.status && e.status.cryoTimer > 0);
        body.tint = hasCryo ? 0xc7eeff : e.isEliteVariant ? 0xfde68a : 0xffffff;
        body.alpha = 1;
      }

      // Additive hit-flash overlay (zero per-enemy FBO Filters!)
      if (e.hitFlash > 0.01) {
        const hf = this.enemyStatusAddPool.next(tex);
        if (hf && body) {
          hf.anchor.set(0.5);
          hf.position.set(e.x, e.y);
          hf.rotation = body.rotation;
          hf.width = body.width;
          hf.height = body.height;
          hf.tint = 0xffffff;
          hf.alpha = Math.min(0.85, e.hitFlash * 5.5);
        }
      }

      // Barrier Bruiser frontal shield arc
      if (e.shieldHp > 0) {
        const sArc = this.enemyStatusAddPool.next(ringTex);
        if (sArc) {
          sArc.anchor.set(0.5);
          sArc.position.set(e.x, e.y + e.radius * 0.3);
          sArc.width = e.radius * 2.2;
          sArc.height = e.radius * 1.1;
          sArc.tint = 0x38bdf8;
          sArc.alpha = 0.62;
        }
      }

      // Meridian Lock Reticle
      if (state.meridianLockTargetId === e.id && state.meridianLockStacks > 0) {
        const lockRing = this.enemyStatusAddPool.next(ringTex);
        if (lockRing) {
          lockRing.anchor.set(0.5);
          lockRing.position.set(e.x, e.y);
          const tighten = 1.2 - state.meridianLockStacks * 0.08;
          lockRing.width = e.radius * 2.5 * tighten;
          lockRing.height = e.radius * 2.5 * tighten;
          lockRing.tint = 0xfde047;
          lockRing.alpha = 0.55 + state.meridianLockStacks * 0.14;
        }
      }

      // Body-anchored Elemental Status Overlays (Section 4.2)
      const isPriority =
        e.kind === 'mini_boss' || e.isEliteVariant || e.y > PLAYER_Y - 260;
      if (e.status && (isPriority || statusSpritesUsed < mobStatusCap)) {
        const activeEls = this.collectActiveStatusElements(e.status);
        const maxShow = Math.min(2, activeEls.length);
        for (let k = 0; k < maxShow; k++) {
          const el = activeEls[k];
          const prof = ELEMENT_VFX_PROFILES[el];
          const sTex = this.assets.get(prof.statusSprite);
          const baseScale = (e.radius * 2.35) / 96;

          if (prof.statusBlend === 'add') {
            const ov = this.enemyStatusAddPool.next(sTex);
            if (ov) {
              ov.anchor.set(0.5);
              ov.position.set(e.x, e.y);
              if (el === 'shock') {
                // Snapped rotation every 0.06s for electric stutter
                ov.rotation = Math.floor(state.time / 0.06) * 0.72 + i;
                ov.scale.set(baseScale);
                ov.alpha = 0.88;
              } else {
                // Plasma flame wreath scales 0.78x -> 1.28x across stacks 1..5
                const stackScale = 0.78 + Math.min(4, Math.max(0, e.status.plasmaStacks - 1)) * 0.125;
                ov.rotation = 0;
                ov.scale.set(baseScale * stackScale);
                ov.alpha = 0.9;
              }
              ov.tint = 0xffffff;
              statusSpritesUsed++;
            }
          } else {
            const ov = this.enemyStatusNormPool.next(sTex);
            if (ov) {
              ov.anchor.set(0.5);
              ov.position.set(e.x, e.y);
              ov.rotation = el === 'cryo' ? 0.15 * Math.sin(state.time * 2 + i) : 0;
              const pulse =
                el === 'corrosive'
                  ? 0.96 + 0.08 * Math.sin(state.time * (5 + e.status.corrosiveStacks * 2.5) + i)
                  : 1.0;
              ov.scale.set(baseScale * pulse);
              ov.tint = 0xffffff;
              ov.alpha = el === 'cryo' ? 0.75 : 0.82;
              statusSpritesUsed++;
            }
          }
        }

        // Stack counter badge (x2..x5) at bottom-right
        const topStacks = Math.max(e.status.plasmaStacks, e.status.corrosiveStacks);
        if (topStacks >= 2) {
          const badge = this.enemyTextPool.next(`×${topStacks}`);
          if (badge) {
            badge.position.set(e.x + e.radius * 0.85, e.y + e.radius * 0.65);
            badge.scale.set(0.85);
            badge.tint = e.status.plasmaStacks >= e.status.corrosiveStacks ? 0xff4d2e : 0x84ff2e;
          }
        }
      }

      // Pooled HP & Shield bars (only when damaged or mini-boss/elite)
      if (e.hp < e.maxHp || e.shieldHp > 0 || e.kind === 'mini_boss') {
        const barW = Math.max(24, e.radius * 1.75);
        const barY = e.y - e.radius - 7;
        this.drawMiniBar(this.enemyBarPool, e.x, barY, barW, e.hp / Math.max(1, e.maxHp), e.kind === 'mini_boss' ? 0xff7b00 : 0xff2b55);
        if (e.maxShieldHp > 0 && e.shieldHp > 0) {
          this.drawMiniBar(this.enemyBarPool, e.x, barY - 4, barW, e.shieldHp / e.maxShieldHp, 0x38bdf8);
        }
      }
    }

    // Silence unused var lint if glowTex isn't needed above
    void glowTex;
  }

  private renderBoss(state: RenderState, enableShieldShader: boolean): void {
    const boss = state.boss;
    if (!boss || boss.defeated) {
      if (this.bossShieldMesh) this.bossShieldMesh.mesh.visible = false;
      return;
    }

    const hpFrac = boss.hp / Math.max(1, boss.maxHp);
    const glowTex = this.assets.get('vfx_glow_soft');

    // 1. HELIOS-ZERO Corona Wings (Phase 2+, add blend mirrored L/R)
    if (boss.kind === 'helios_zero' && boss.phase >= 2) {
      const wingTex = this.assets.get('part_helios_corona_wing');
      const pulse = 0.94 + 0.1 * Math.sin(state.time * 6);
      for (const side of [-1, 1]) {
        const w = this.bossAddPool.next(wingTex);
        if (w) {
          w.anchor.set(0.5);
          w.position.set(boss.x + side * (boss.w * 0.46), boss.y - 6);
          w.scale.set(side * 0.78 * pulse, 0.78 * pulse);
          w.tint = boss.phase === 3 ? 0xff7b00 : 0xfbbf24;
          w.alpha = 0.82;
        }
      }
    }

    // 2. Boss Chassis
    const chassisTex = this.assets.get(BOSS_CHASSIS_MAP[boss.kind]);
    const chassis = this.bossNormPool.next(chassisTex);
    if (chassis) {
      chassis.anchor.set(0.5);
      chassis.position.set(boss.x, boss.y);
      chassis.width = boss.w * 1.18;
      chassis.height = boss.h * 1.55;
      // <25% HP / Phase 3 subtle crimson rim tint
      chassis.tint = hpFrac < 0.25 || boss.phase === 3 ? 0xffcccc : 0xffffff;
    }

    // Chassis additive hit-flash
    if (boss.hitFlash > 0.01 && chassis) {
      const hf = this.bossAddPool.next(chassisTex);
      if (hf) {
        hf.anchor.set(0.5);
        hf.position.set(boss.x, boss.y);
        hf.width = chassis.width;
        hf.height = chassis.height;
        hf.tint = 0xffffff;
        hf.alpha = Math.min(0.75, boss.hitFlash * 5);
      }
    }

    // 3. Modular Boss Parts
    const lockedTex = this.assets.get('part_core_locked');
    const wreckTex = this.assets.get('part_crater_wreck');
    for (let i = 0; i < boss.parts.length; i++) {
      const part = boss.parts[i];
      const px = boss.x + part.offsetX;
      const py = boss.y + part.offsetY;
      const isCore =
        part.kind === 'crit_core' || part.kind === 'carrier_core' || part.kind === 'sovereign_core';

      let tex: Texture;
      if (part.destroyed) {
        tex = wreckTex;
      } else if (isCore && !part.exposed) {
        tex = lockedTex;
      } else {
        tex = this.assets.get(BOSS_PART_SPRITE_MAP[part.kind]);
      }

      const sp = this.bossNormPool.next(tex);
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(px, py);
        const mirrorX =
          part.kind === 'right_turret' ||
          part.kind === 'right_shield_pylon' ||
          part.kind === 'right_missile_pod'
            ? -1
            : 1;
        const w = Math.max(36, part.w * 1.15);
        const h = Math.max(36, part.h * 1.15);
        sp.width = w;
        sp.height = h;
        if (mirrorX < 0) sp.scale.x = -Math.abs(sp.scale.x);
        sp.tint = part.destroyed ? 0xcbd5e1 : 0xffffff;
      }

      // Part hit-flash or mirror deflect flash
      if (!part.destroyed && (part.hitFlash > 0.01 || (part.deflectFlash ?? 0) > 0.01)) {
        const hf = this.bossAddPool.next(tex);
        if (hf && sp) {
          hf.anchor.set(0.5);
          hf.position.set(px, py);
          hf.width = sp.width;
          hf.height = sp.height;
          hf.tint = (part.deflectFlash ?? 0) > 0.01 ? 0x38e8ff : 0xffffff;
          hf.alpha = 0.72;
        }
      }

      // Per-part HP bar when exposed and alive
      if (!part.destroyed && part.exposed) {
        this.drawMiniBar(this.bossNormPool, px, py - part.h * 0.5 - 5, Math.max(28, part.w * 0.8), part.hp / Math.max(1, part.maxHp), 0xfbbf24);
      }
    }

    // 4. Boss Shield Barrier Arc (ShieldHexShader)
    if (boss.shieldHp > 0) {
      if (this.bossShieldMesh && enableShieldShader) {
        this.bossShieldMesh.mesh.visible = true;
        this.bossShieldMesh.mesh.position.set(boss.x - boss.w * 0.5, boss.y + boss.h * 0.44);
        this.bossShieldMesh.mesh.scale.set(boss.w / 260, 1);
        this.bossShieldMesh.uniforms.uTime = state.time;
        this.bossShieldMesh.uniforms.uHitPulse = Math.min(1, boss.hitFlash * 5);
        this.bossShieldMesh.uniforms.uColor[0] = 0.22;
        this.bossShieldMesh.uniforms.uColor[1] = 0.85;
        this.bossShieldMesh.uniforms.uColor[2] = 1.0;
        this.bossShieldMesh.uniforms.uAlpha = 0.88;
        syncUniformGroup(this.bossShieldMesh.mesh.shader, 'shieldUniforms', this.bossShieldMesh.uniforms);
      } else {
        if (this.bossShieldMesh) this.bossShieldMesh.mesh.visible = false;
        const bar = this.bossAddPool.next(Texture.WHITE);
        if (bar) {
          bar.anchor.set(0.5);
          bar.position.set(boss.x, boss.y + boss.h * 0.52);
          bar.width = boss.w * 0.92;
          bar.height = 8;
          bar.tint = 0x38bdf8;
          bar.alpha = 0.7;
        }
      }
    } else if (this.bossShieldMesh) {
      this.bossShieldMesh.mesh.visible = false;
    }

    // 5. Boss Hull Elemental Status Overlays & Header Badges
    if (boss.status) {
      const activeEls = this.collectActiveStatusElements(boss.status);
      for (let k = 0; k < Math.min(2, activeEls.length); k++) {
        const el = activeEls[k];
        const prof = ELEMENT_VFX_PROFILES[el];
        const ov = this.bossAddPool.next(this.assets.get(prof.statusSprite));
        if (ov) {
          ov.anchor.set(0.5);
          ov.position.set(boss.x + (k === 0 ? -36 : 36), boss.y);
          ov.width = 92;
          ov.height = 92;
          ov.tint = 0xffffff;
          ov.alpha = 0.78;
        }
      }
      // Header element badges
      for (let k = 0; k < activeEls.length; k++) {
        const el = activeEls[k];
        const bTxt = this.bossTextPool.next(ELEMENT_META[el].shortLabel);
        if (bTxt) {
          bTxt.position.set(boss.x - 72 + k * 54, boss.y - boss.h * 0.68 - 18);
          bTxt.scale.set(0.68);
          bTxt.tint = ELEMENT_VFX_PROFILES[el].primaryHex;
        }
      }
    }

    // 6. Boss HP / Shield Header Bar
    const headerY = boss.y - boss.h * 0.68;
    this.drawMiniBar(this.bossNormPool, boss.x, headerY, 220, hpFrac, 0xff2b55, 6);
    if (boss.maxShieldHp > 0 && boss.shieldHp > 0) {
      this.drawMiniBar(this.bossNormPool, boss.x, headerY - 6, 220, boss.shieldHp / boss.maxShieldHp, 0x38bdf8, 4);
    }
    void glowTex;
  }

  private renderSquad(state: RenderState, enableShieldShader: boolean): void {
    const glowTex = this.assets.get('vfx_glow_soft');

    // 1. Trooper Pack (<= 20)
    const trooperTex = this.assets.get('trooper_base');
    for (let i = 0; i < state.trooperUnits.length; i++) {
      const u = state.trooperUnits[i];
      if (u.isVeteran) {
        const aura = this.squadAddPool.next(glowTex);
        if (aura) {
          aura.anchor.set(0.5);
          aura.position.set(u.x, u.y);
          aura.width = 34;
          aura.height = 38;
          aura.tint = 0xfbbf24;
          aura.alpha = 0.42;
        }
      }
      const sp = this.squadNormPool.next(trooperTex);
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(u.x, u.y);
        sp.rotation = state.playerBankAngle * 0.5;
        const h = u.isVeteran ? 32 : 25;
        sp.width = h * (94 / 160);
        sp.height = h;
        sp.tint = u.isVeteran ? 0xfef08a : 0xffffff;
      }
    }

    // 2. Wingmen (left / right)
    for (let i = 0; i < state.wingmen.length; i++) {
      const w = state.wingmen[i];
      const wx = state.playerX + (w.side === 'left' ? -42 : 42);
      const wy = PLAYER_Y + 12;
      const sp = this.squadNormPool.next(this.assets.get(WINGMAN_SPRITE_MAP[w.id]));
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(wx, wy);
        sp.rotation = state.playerBankAngle * 0.65;
        sp.width = 36;
        sp.height = 42;
        sp.tint = 0xffffff;
      }
    }

    // 3. Hero Commander
    const heroTex = this.assets.get('hero_commander');
    const hero = this.squadNormPool.next(heroTex);
    if (hero) {
      hero.anchor.set(0.5);
      hero.position.set(state.playerX, PLAYER_Y);
      hero.rotation = state.playerBankAngle;
      hero.width = 46;
      hero.height = 56;
      hero.tint = state.heroInvulnTimer > 0 && Math.floor(state.time * 18) % 2 === 0 ? 0x93e5ff : 0xffffff;
    }

    // Hero Shield Bubble (ShieldHexShader or additive ring fallback)
    if (state.heroShield > 0) {
      if (this.heroShieldMesh && enableShieldShader) {
        this.heroShieldMesh.mesh.visible = true;
        this.heroShieldMesh.mesh.position.set(state.playerX - 28, PLAYER_Y - 28);
        this.heroShieldMesh.uniforms.uTime = state.time;
        this.heroShieldMesh.uniforms.uHitPulse = Math.min(1, state.heroHurtFlash * 3);
        this.heroShieldMesh.uniforms.uColor[0] = 0.16;
        this.heroShieldMesh.uniforms.uColor[1] = 0.85;
        this.heroShieldMesh.uniforms.uColor[2] = 1.0;
        this.heroShieldMesh.uniforms.uAlpha = 0.48;
        syncUniformGroup(this.heroShieldMesh.mesh.shader, 'shieldUniforms', this.heroShieldMesh.uniforms);
      } else {
        if (this.heroShieldMesh) this.heroShieldMesh.mesh.visible = false;
        const sh = this.squadAddPool.next(this.assets.get('vfx_ring_crisp'));
        if (sh) {
          sh.anchor.set(0.5);
          sh.position.set(state.playerX, PLAYER_Y);
          sh.width = 58;
          sh.height = 58;
          sh.tint = 0x38bdf8;
          sh.alpha = 0.42;
        }
      }
    } else if (this.heroShieldMesh) {
      this.heroShieldMesh.mesh.visible = false;
    }

    // 4. Orbital Drones & Drone Beams
    for (let i = 0; i < state.drones.length; i++) {
      const d = state.drones[i];
      const sp = this.squadNormPool.next(this.assets.get(DRONE_SPRITE_MAP[d.id]));
      if (sp) {
        sp.anchor.set(0.5);
        sp.position.set(d.x, d.y);
        sp.rotation = Math.sin(state.time * 4 + i) * 0.12;
        sp.width = 26;
        sp.height = 26;
        sp.tint = 0xffffff;
      }
      if (d.beamTimer > 0.01) {
        const dx = d.beamTargetX - d.x;
        const dy = d.beamTargetY - d.y;
        const len = Math.hypot(dx, dy);
        if (len > 2) {
          const bm = this.squadAddPool.next(Texture.WHITE);
          if (bm) {
            bm.anchor.set(0.5, 0);
            bm.position.set(d.x, d.y);
            bm.rotation = Math.atan2(dy, dx) - Math.PI * 0.5;
            bm.width = 3.5;
            bm.height = len;
            bm.tint = parseCssHex(d.beamColor, 0x38bdf8);
            bm.alpha = Math.min(1, d.beamTimer * 5);
          }
        }
      }
    }

    // 5. Thumb Slider Indicator at SLIDER_Y = 662
    this.sliderThumb.position.set(state.playerX, SLIDER_Y);
    this.sliderThumb.alpha = state.dragging ? 0.85 : 0.45;
  }

  private drawMiniBar(
    pool: SpritePool,
    cx: number,
    cy: number,
    width: number,
    frac: number,
    fillHex: number,
    height = 3.5
  ): void {
    const clamped = Math.max(0, Math.min(1, frac));
    const bg = pool.next(Texture.WHITE);
    if (bg) {
      bg.anchor.set(0.5);
      bg.position.set(cx, cy);
      bg.width = width + 2;
      bg.height = height + 2;
      bg.tint = 0x070512;
      bg.alpha = 0.85;
    }
    if (clamped > 0.005) {
      const fg = pool.next(Texture.WHITE);
      if (fg) {
        fg.anchor.set(0, 0.5);
        fg.position.set(cx - width * 0.5, cy);
        fg.width = width * clamped;
        fg.height = height;
        fg.tint = fillHex;
        fg.alpha = 1;
      }
    }
  }

  private collectActiveStatusElements(status: NonNullable<Enemy['status']>): ElementId[] {
    const out: ElementId[] = [];
    // Respect recentElements order when present
    if (status.recentElements && status.recentElements.length > 0) {
      for (let i = 0; i < status.recentElements.length; i++) {
        const el = status.recentElements[i];
        if (this.isStatusActive(status, el) && !out.includes(el)) {
          out.push(el);
        }
      }
    }
    if (status.cryoTimer > 0 && !out.includes('cryo')) out.push('cryo');
    if (status.shockTimer > 0 && !out.includes('shock')) out.push('shock');
    if (status.plasmaStacks > 0 && status.plasmaTimer > 0 && !out.includes('plasma')) out.push('plasma');
    if (status.corrosiveStacks > 0 && status.corrosiveTimer > 0 && !out.includes('corrosive')) out.push('corrosive');
    return out;
  }

  private isStatusActive(status: NonNullable<Enemy['status']>, el: ElementId): boolean {
    switch (el) {
      case 'cryo':
        return status.cryoTimer > 0;
      case 'shock':
        return status.shockTimer > 0;
      case 'plasma':
        return status.plasmaStacks > 0 && status.plasmaTimer > 0;
      case 'corrosive':
        return status.corrosiveStacks > 0 && status.corrosiveTimer > 0;
    }
  }
}
