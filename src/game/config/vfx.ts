import type { ComboId, ElementId, WeaponArchetypeId } from '../types';
import type { QualityTier } from '../render/types';

export interface WeaponVfxProfile {
  archetype: WeaponArchetypeId;
  coreSprite: string;
  coreBlend: 'normal' | 'add';
  muzzleSprite: string;
  muzzleDuration: number;
  baseTint: number;
  coreTint: number;
  glowScaleX: number;
  glowScaleY: number;
  spriteScaleX: number;
  spriteScaleY: number;
  rotationSpeed: number;
  trailMode: 'streak' | 'shimmer' | 'rail_wake' | 'smoke_flame' | 'disc_ribbon' | 'zap_tail';
}

export interface ElementVfxProfile {
  element: ElementId;
  primaryHex: number;
  glowHex: number;
  statusSprite: string;
  statusBlend: 'normal' | 'add';
  trailSprite: string;
  trailBlend: 'normal' | 'add';
  impactBurstCount: number;
}

export interface ComboVfxProfile {
  comboId: ComboId;
  centerSprite: string;
  primaryHex: number;
  secondaryHex: number;
  ringRadius: number;
  duration: number;
  shardSprite: string;
  shardBlend: 'normal' | 'add';
  calloutScale: number;
}

export interface QualityPresetConfig {
  tier: QualityTier;
  mobileDprCap: number;
  desktopDprCap: number;
  particleBudget: number;
  trailDensity: number;
  mobStatusOverlayCap: number;
  damageNumberCap: number;
  enableRoadShader: boolean;
  enableShieldShader: boolean;
  enableDysonShader: boolean;
}

export const POOL_CAPS = {
  bulletCores: 560,
  bulletGlows: 560,
  bulletCritFlares: 240,
  bulletTrails: 320,
  particlesAdd: 160,
  particlesNorm: 80,
  rings: 48,
  zaps: 64,
  muzzleFlashes: 32,
  comboBursts: 12,
  statusOverlays: 96,
  hpBarSprites: 320,
  dmgTexts: 96,
  dmgOvercritGlows: 24,
} as const;

export const QUALITY_PRESETS: Record<QualityTier, QualityPresetConfig> = {
  high: {
    tier: 'high',
    mobileDprCap: 1.75,
    desktopDprCap: 2.0,
    particleBudget: 240,
    trailDensity: 1.0,
    mobStatusOverlayCap: 48,
    damageNumberCap: 84,
    enableRoadShader: true,
    enableShieldShader: true,
    enableDysonShader: true,
  },
  balanced: {
    tier: 'balanced',
    mobileDprCap: 1.5,
    desktopDprCap: 1.5,
    particleBudget: 140,
    trailDensity: 0.6,
    mobStatusOverlayCap: 28,
    damageNumberCap: 56,
    enableRoadShader: true,
    enableShieldShader: true,
    enableDysonShader: false,
  },
  battery: {
    tier: 'battery',
    mobileDprCap: 1.25,
    desktopDprCap: 1.25,
    particleBudget: 80,
    trailDensity: 0.3,
    mobStatusOverlayCap: 16,
    damageNumberCap: 36,
    enableRoadShader: false,
    enableShieldShader: false,
    enableDysonShader: false,
  },
};

export const WEAPON_VFX_PROFILES: Record<WeaponArchetypeId, WeaponVfxProfile> = {
  pulse_repeater: {
    archetype: 'pulse_repeater',
    coreSprite: 'proj_pulse_dart',
    coreBlend: 'normal',
    muzzleSprite: 'muzzle_pulse',
    muzzleDuration: 0.05,
    baseTint: 0x22d3ee,
    coreTint: 0xecfeff,
    glowScaleX: 0.38,
    glowScaleY: 0.9,
    spriteScaleX: 0.42,
    spriteScaleY: 0.48,
    rotationSpeed: 0,
    trailMode: 'streak',
  },
  prism_scattergun: {
    archetype: 'prism_scattergun',
    coreSprite: 'proj_prism_shard',
    coreBlend: 'normal',
    muzzleSprite: 'muzzle_prism_cone',
    muzzleDuration: 0.08,
    baseTint: 0xf43f9e,
    coreTint: 0xfdf2f8,
    glowScaleX: 0.45,
    glowScaleY: 0.55,
    spriteScaleX: 0.36,
    spriteScaleY: 0.38,
    rotationSpeed: 0.4,
    trailMode: 'shimmer',
  },
  volt_rail_lance: {
    archetype: 'volt_rail_lance',
    coreSprite: 'proj_rail_lance',
    coreBlend: 'normal',
    muzzleSprite: 'muzzle_rail_spike',
    muzzleDuration: 0.1,
    baseTint: 0xfde047,
    coreTint: 0xffffff,
    glowScaleX: 0.52,
    glowScaleY: 1.65,
    spriteScaleX: 0.46,
    spriteScaleY: 0.54,
    rotationSpeed: 0,
    trailMode: 'rail_wake',
  },
  gyro_rocket_pod: {
    archetype: 'gyro_rocket_pod',
    coreSprite: 'proj_gyro_rocket',
    coreBlend: 'normal',
    muzzleSprite: 'muzzle_rocket_blast',
    muzzleDuration: 0.12,
    baseTint: 0xfb923c,
    coreTint: 0xfef08a,
    glowScaleX: 0.55,
    glowScaleY: 0.72,
    spriteScaleX: 0.46,
    spriteScaleY: 0.48,
    rotationSpeed: 0,
    trailMode: 'smoke_flame',
  },
  ricochet_disc: {
    archetype: 'ricochet_disc',
    coreSprite: 'proj_ricochet_disc',
    coreBlend: 'normal',
    muzzleSprite: 'muzzle_disc_flare',
    muzzleDuration: 0.08,
    baseTint: 0x2dd4bf,
    coreTint: 0x5eead4,
    glowScaleX: 0.62,
    glowScaleY: 0.62,
    spriteScaleX: 0.38,
    spriteScaleY: 0.38,
    rotationSpeed: 22,
    trailMode: 'disc_ribbon',
  },
  arc_coil: {
    archetype: 'arc_coil',
    coreSprite: 'proj_arc_orb',
    coreBlend: 'add',
    muzzleSprite: 'muzzle_arc_snap',
    muzzleDuration: 0.07,
    baseTint: 0xa855f7,
    coreTint: 0xfef9c3,
    glowScaleX: 0.65,
    glowScaleY: 0.65,
    spriteScaleX: 0.44,
    spriteScaleY: 0.44,
    rotationSpeed: 6,
    trailMode: 'zap_tail',
  },
};

export const ELEMENT_VFX_PROFILES: Record<ElementId, ElementVfxProfile> = {
  cryo: {
    element: 'cryo',
    primaryHex: 0x93e5ff,
    glowHex: 0xe0f7ff,
    statusSprite: 'status_cryo_shell',
    statusBlend: 'normal',
    trailSprite: 'vfx_ice_shard',
    trailBlend: 'normal',
    impactBurstCount: 6,
  },
  shock: {
    element: 'shock',
    primaryHex: 0xc084fc,
    glowHex: 0xfef08a,
    statusSprite: 'status_shock_halo',
    statusBlend: 'add',
    trailSprite: 'vfx_zap_seg',
    trailBlend: 'add',
    impactBurstCount: 6,
  },
  plasma: {
    element: 'plasma',
    primaryHex: 0xff4d2e,
    glowHex: 0xfde047,
    statusSprite: 'status_plasma_wreath',
    statusBlend: 'add',
    trailSprite: 'vfx_flame_tongue',
    trailBlend: 'add',
    impactBurstCount: 7,
  },
  corrosive: {
    element: 'corrosive',
    primaryHex: 0x84ff2e,
    glowHex: 0xd9f99d,
    statusSprite: 'status_corrosive_drip',
    statusBlend: 'normal',
    trailSprite: 'vfx_acid_drop',
    trailBlend: 'normal',
    impactBurstCount: 6,
  },
};

export const COMBO_VFX_PROFILES: Record<ComboId, ComboVfxProfile> = {
  superconduct: {
    comboId: 'superconduct',
    centerSprite: 'combo_superconduct',
    primaryHex: 0xc4b5fd,
    secondaryHex: 0x93e5ff,
    ringRadius: 96,
    duration: 0.38,
    shardSprite: 'vfx_ice_shard',
    shardBlend: 'normal',
    calloutScale: 1.32,
  },
  meltdown: {
    comboId: 'meltdown',
    centerSprite: 'combo_meltdown',
    primaryHex: 0xd9ff00,
    secondaryHex: 0xff4d2e,
    ringRadius: 104,
    duration: 0.42,
    shardSprite: 'vfx_smoke_puff',
    shardBlend: 'normal',
    calloutScale: 1.36,
  },
  thermal_shatter: {
    comboId: 'thermal_shatter',
    centerSprite: 'combo_thermal_shatter',
    primaryHex: 0xffb86c,
    secondaryHex: 0x93e5ff,
    ringRadius: 68,
    duration: 0.34,
    shardSprite: 'vfx_ice_shard',
    shardBlend: 'normal',
    calloutScale: 1.34,
  },
  acid_arc: {
    comboId: 'acid_arc',
    centerSprite: 'combo_acid_arc',
    primaryHex: 0x4ade80,
    secondaryHex: 0xfef08a,
    ringRadius: 84,
    duration: 0.32,
    shardSprite: 'vfx_acid_drop',
    shardBlend: 'normal',
    calloutScale: 1.32,
  },
};

/** Blend a 24-bit RGB hex color toward white by ratio [0..1] (e.g. 0.7 = 70% white / 30% base). */
export function blendHexTowardWhite(hex: number, whiteRatio: number): number {
  const r = (hex >> 16) & 0xff;
  const g = (hex >> 8) & 0xff;
  const b = hex & 0xff;
  const nr = Math.round(r + (255 - r) * whiteRatio);
  const ng = Math.round(g + (255 - g) * whiteRatio);
  const nb = Math.round(b + (255 - b) * whiteRatio);
  return (nr << 16) | (ng << 8) | nb;
}

/** Parse CSS `#rrggbb` string to 24-bit PixiJS tint integer (cached). */
const HEX_CACHE = new Map<string, number>();
export function parseCssHex(css: string, fallback = 0xffffff): number {
  const cached = HEX_CACHE.get(css);
  if (cached !== undefined) return cached;
  let val = fallback;
  if (css.startsWith('#')) {
    const raw = css.slice(1);
    if (raw.length === 6) {
      const parsed = Number.parseInt(raw, 16);
      if (Number.isFinite(parsed)) val = parsed;
    } else if (raw.length === 3) {
      const r = raw[0] + raw[0];
      const g = raw[1] + raw[1];
      const b = raw[2] + raw[2];
      const parsed = Number.parseInt(r + g + b, 16);
      if (Number.isFinite(parsed)) val = parsed;
    }
  }
  HEX_CACHE.set(css, val);
  return val;
}
