import type {
  AffixId,
  DepthBand,
  DropSource,
  LegendaryHookId,
  Rarity,
  RarityMeta,
  WeaponArchetypeId,
} from '../types';

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export const RARITY_TABLE: Record<Rarity, RarityMeta> = {
  common: {
    id: 'common',
    label: 'COMMON',
    color: '#f8fafc',
    bgTint: 'rgba(248, 250, 252, 0.14)',
    beamColor: 'rgba(248, 250, 252, 0.65)',
    glowColor: '#cbd5e1',
    affixSlots: 0,
    damageMult: 1.0,
    critBonus: 0,
    salvageScrap: 15,
  },
  uncommon: {
    id: 'uncommon',
    label: 'UNCOMMON',
    color: '#22c55e',
    bgTint: 'rgba(34, 197, 94, 0.16)',
    beamColor: 'rgba(34, 197, 94, 0.78)',
    glowColor: '#4ade80',
    affixSlots: 1,
    damageMult: 1.18,
    critBonus: 0.05,
    salvageScrap: 30,
  },
  rare: {
    id: 'rare',
    label: 'RARE',
    color: '#38bdf8',
    bgTint: 'rgba(56, 189, 248, 0.18)',
    beamColor: 'rgba(56, 189, 248, 0.85)',
    glowColor: '#7dd3fc',
    affixSlots: 2,
    damageMult: 1.38,
    critBonus: 0.1,
    salvageScrap: 55,
  },
  epic: {
    id: 'epic',
    label: 'EPIC',
    color: '#c084fc',
    bgTint: 'rgba(192, 132, 252, 0.2)',
    beamColor: 'rgba(192, 132, 252, 0.9)',
    glowColor: '#e879f9',
    affixSlots: 3,
    damageMult: 1.62,
    critBonus: 0.16,
    salvageScrap: 90,
  },
  legendary: {
    id: 'legendary',
    label: 'LEGENDARY',
    color: '#ff7b00',
    bgTint: 'rgba(255, 123, 0, 0.24)',
    beamColor: 'rgba(255, 136, 0, 0.96)',
    glowColor: '#fbbf24',
    affixSlots: 3,
    damageMult: 1.88,
    critBonus: 0.24,
    salvageScrap: 150,
  },
};

export interface WeaponArchetypeConfig {
  id: WeaponArchetypeId;
  displayName: string;
  shortName: string;
  roleTag: string;
  prefixes: string[];
  models: string[];
  baseDamage: number;
  fireRate: number;
  pellets: number;
  spreadRad: number;
  bulletSpeed: number;
  pierce: number;
  piercesShields: boolean;
  critChance: number;
  critMult: number;
  blastRadius: number;
  gateFlipMult: number;
  vaultBreakerMult: number;
  projectileColor: string;
  projectileWidth: number;
  projectileLength: number;
  legendaryHook: LegendaryHookId;
  legendaryName: string;
  legendaryLabel: string;
}

export const WEAPON_ARCHETYPES: Record<WeaponArchetypeId, WeaponArchetypeConfig> = {
  pulse_repeater: {
    id: 'pulse_repeater',
    displayName: 'Pulse Repeater',
    shortName: 'PULSE',
    roleTag: 'Twin-Stream · Gate Flipper',
    prefixes: ['Mali-Tech', 'Hyper-Wave', 'Neon-Pulse', 'Synth-Core'],
    models: ['Pulse Repeater', 'Twin Repeater', 'Vector Pulse'],
    baseDamage: 10.5,
    fireRate: 5.4,
    pellets: 2,
    spreadRad: 0.045,
    bulletSpeed: 840,
    pierce: 0,
    piercesShields: false,
    critChance: 0.16,
    critMult: 1.85,
    blastRadius: 0,
    gateFlipMult: 1.32, // Excels at flipping red gates to green
    vaultBreakerMult: 1.0,
    projectileColor: '#22d3ee',
    projectileWidth: 3.2,
    projectileLength: 18,
    legendaryHook: 'crit_split_3',
    legendaryName: 'SOLAR PRISMATOR',
    legendaryLabel: 'Crits split into 3 bolts',
  },
  prism_scattergun: {
    id: 'prism_scattergun',
    displayName: 'Prism Scattergun',
    shortName: 'SCATTER',
    roleTag: 'Wide Cone · Swarm Shredder',
    prefixes: ['Vlado-Flux', 'Chroma', 'Outrun', 'Spectrum'],
    models: ['Prism Scattergun', 'Neon Flak', 'Refractor Shotgun'],
    baseDamage: 7.4,
    fireRate: 2.35,
    pellets: 6,
    spreadRad: 0.34,
    bulletSpeed: 740,
    pierce: 0,
    piercesShields: false,
    critChance: 0.15,
    critMult: 1.9,
    blastRadius: 0,
    gateFlipMult: 1.0,
    vaultBreakerMult: 0.95,
    projectileColor: '#f472b6',
    projectileWidth: 3.6,
    projectileLength: 13,
    legendaryHook: 'prism_nova_burst',
    legendaryName: 'SUPERNOVA PRISM',
    legendaryLabel: 'Every 3rd volley fires a wide neon nova wave',
  },
  volt_rail_lance: {
    id: 'volt_rail_lance',
    displayName: 'Volt Rail-Lance',
    shortName: 'RAIL-LANCE',
    roleTag: 'Shield-Piercing · High Crit',
    prefixes: ['Atlas-Volt', 'Apex', 'Ion-Helix', 'Zero-Day'],
    models: ['Volt Rail-Lance', 'Gauss Lance', 'Hyper-Rail'],
    baseDamage: 32,
    fireRate: 1.95,
    pellets: 1,
    spreadRad: 0.008,
    bulletSpeed: 1180,
    pierce: 4,
    piercesShields: true, // Punches straight through Shield Barriers & Barrier Bruisers
    critChance: 0.34,
    critMult: 2.4,
    blastRadius: 0,
    gateFlipMult: 0.95,
    vaultBreakerMult: 1.25,
    projectileColor: '#38bdf8',
    projectileWidth: 4.5,
    projectileLength: 36,
    legendaryHook: 'rail_hyper_overcharge',
    legendaryName: 'OBLIVION RAIL',
    legendaryLabel: 'Pierce hits escalate +25% dmg & guarantee Crit',
  },
  gyro_rocket_pod: {
    id: 'gyro_rocket_pod',
    displayName: 'Gyro-Rocket Pod',
    shortName: 'ROCKET POD',
    roleTag: 'Heavy AoE · Vault Crusher',
    prefixes: ['Torgue-Synth', 'Omega', 'Valkyrie', 'Nitro'],
    models: ['Gyro-Rocket Pod', 'Micro-Salvo Pod', 'Blast Pod'],
    baseDamage: 38,
    fireRate: 1.95,
    pellets: 1,
    spreadRad: 0.025,
    bulletSpeed: 640,
    pierce: 0,
    piercesShields: false,
    critChance: 0.18,
    critMult: 2.05,
    blastRadius: 64,
    gateFlipMult: 0.95,
    vaultBreakerMult: 1.35,
    projectileColor: '#fb923c',
    projectileWidth: 6.2,
    projectileLength: 18,
    legendaryHook: 'gyro_cluster_mini',
    legendaryName: 'HYDRA GYRO-SWARM',
    legendaryLabel: 'Impacts release 3 homing mini-rockets',
  },
  ricochet_disc: {
    id: 'ricochet_disc',
    displayName: 'Ricochet Disc Launcher',
    shortName: 'DISC',
    roleTag: 'Guardrail Ricochet · Cross-Lane',
    prefixes: ['Tron-Wave', 'Vector', 'Neon-Arc', 'Prism'],
    models: ['Ricochet Disc', 'Gyro Disc', 'Banked Disc'],
    baseDamage: 25,
    fireRate: 2.95,
    pellets: 1,
    spreadRad: 0.08,
    bulletSpeed: 760,
    pierce: 1,
    piercesShields: false,
    critChance: 0.22,
    critMult: 2.05,
    blastRadius: 0,
    gateFlipMult: 1.12,
    vaultBreakerMult: 1.1,
    projectileColor: '#00f0ff',
    projectileWidth: 7.5,
    projectileLength: 14,
    legendaryHook: 'disc_bounce_split',
    legendaryName: 'TRON PRISM',
    legendaryLabel: 'First guardrail bounce splits into 2 diverging discs',
  },
  arc_coil: {
    id: 'arc_coil',
    displayName: 'Arc Coil',
    shortName: 'ARC COIL',
    roleTag: 'Chain Lightning · Barrel Popper',
    prefixes: ['Tesla-Sync', 'Voltaic', 'Storm-Grid', 'Hyper'],
    models: ['Arc Coil', 'Chain Emitter', 'Volt Arc'],
    baseDamage: 22,
    fireRate: 3.35,
    pellets: 1,
    spreadRad: 0.03,
    bulletSpeed: 980,
    pierce: 0,
    piercesShields: false,
    critChance: 0.2,
    critMult: 2.0,
    blastRadius: 0,
    gateFlipMult: 1.05,
    vaultBreakerMult: 1.05,
    projectileColor: '#a855f7',
    projectileWidth: 5.0,
    projectileLength: 20,
    legendaryHook: 'arc_overload_burst',
    legendaryName: 'TESLA HYPERDRIVE',
    legendaryLabel: 'Chained kills emit a voltaic shockwave & extend chain',
  },
};

export const CORE_WEAPON_ARCHETYPES: WeaponArchetypeId[] = [
  'pulse_repeater',
  'prism_scattergun',
  'volt_rail_lance',
  'gyro_rocket_pod',
];

export const EXPANSION_WEAPON_ARCHETYPES: WeaponArchetypeId[] = [
  'ricochet_disc',
  'arc_coil',
];

export const WEAPON_ARCHETYPE_LIST: WeaponArchetypeId[] = [
  ...CORE_WEAPON_ARCHETYPES,
  ...EXPANSION_WEAPON_ARCHETYPES,
];

export interface AffixConfig {
  id: AffixId;
  badge: string;
  minByRarity: Record<Rarity, number>;
  maxByRarity: Record<Rarity, number>;
  formatLabel: (val: number) => string;
  weight: number;
}

export const AFFIX_POOL: AffixConfig[] = [
  {
    id: 'damage_pct',
    badge: '+DMG',
    minByRarity: { common: 0, uncommon: 9, rare: 14, epic: 20, legendary: 26 },
    maxByRarity: { common: 0, uncommon: 15, rare: 22, epic: 30, legendary: 38 },
    formatLabel: (v) => `+${v}% Damage`,
    weight: 14,
  },
  {
    id: 'fire_rate_pct',
    badge: '+ROF',
    minByRarity: { common: 0, uncommon: 8, rare: 12, epic: 17, legendary: 22 },
    maxByRarity: { common: 0, uncommon: 14, rare: 19, epic: 25, legendary: 32 },
    formatLabel: (v) => `+${v}% Fire Rate`,
    weight: 13,
  },
  {
    id: 'crit_chance_pct',
    badge: '+CRIT',
    minByRarity: { common: 0, uncommon: 8, rare: 12, epic: 18, legendary: 24 },
    maxByRarity: { common: 0, uncommon: 14, rare: 20, epic: 26, legendary: 36 },
    formatLabel: (v) => `+${v}% Crit Chance`,
    weight: 13,
  },
  {
    id: 'crit_damage_pct',
    badge: '+CRIT DMG',
    minByRarity: { common: 0, uncommon: 16, rare: 24, epic: 36, legendary: 50 },
    maxByRarity: { common: 0, uncommon: 26, rare: 38, epic: 52, legendary: 75 },
    formatLabel: (v) => `+${v}% Crit Damage`,
    weight: 11,
  },
  {
    id: 'multishot',
    badge: '+MULTI',
    minByRarity: { common: 0, uncommon: 1, rare: 1, epic: 1, legendary: 2 },
    maxByRarity: { common: 0, uncommon: 1, rare: 1, epic: 2, legendary: 2 },
    formatLabel: (v) => `+${v} Multishot`,
    weight: 8,
  },
  {
    id: 'pierce',
    badge: 'PIERCE',
    minByRarity: { common: 0, uncommon: 1, rare: 2, epic: 2, legendary: 3 },
    maxByRarity: { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 },
    formatLabel: (v) => `+${v} Pierce`,
    weight: 9,
  },
  {
    id: 'blast_radius',
    badge: '+BLAST',
    minByRarity: { common: 0, uncommon: 18, rare: 26, epic: 34, legendary: 44 },
    maxByRarity: { common: 0, uncommon: 24, rare: 34, epic: 46, legendary: 58 },
    formatLabel: (v) => `+${v} Blast Radius`,
    weight: 8,
  },
  {
    id: 'gate_flip_speed',
    badge: '+GATE',
    minByRarity: { common: 0, uncommon: 22, rare: 32, epic: 45, legendary: 60 },
    maxByRarity: { common: 0, uncommon: 32, rare: 45, epic: 65, legendary: 85 },
    formatLabel: (v) => `+${v}% Gate Flip`,
    weight: 10,
  },
  {
    id: 'vault_breaker',
    badge: '+VAULT',
    minByRarity: { common: 0, uncommon: 22, rare: 34, epic: 48, legendary: 65 },
    maxByRarity: { common: 0, uncommon: 34, rare: 48, epic: 65, legendary: 90 },
    formatLabel: (v) => `+${v}% Vault Breaker`,
    weight: 10,
  },
  {
    id: 'squad_fire_rate',
    badge: '+SQUAD',
    minByRarity: { common: 0, uncommon: 12, rare: 18, epic: 26, legendary: 36 },
    maxByRarity: { common: 0, uncommon: 18, rare: 26, epic: 36, legendary: 50 },
    formatLabel: (v) => `+${v}% Squad ROF`,
    weight: 10,
  },
  {
    id: 'loot_luck',
    badge: '+LUCK',
    minByRarity: { common: 0, uncommon: 12, rare: 20, epic: 30, legendary: 45 },
    maxByRarity: { common: 0, uncommon: 20, rare: 30, epic: 45, legendary: 65 },
    formatLabel: (v) => `+${v}% Loot Luck`,
    weight: 7,
  },
  {
    id: 'scrap_gain',
    badge: '+SCRAP',
    minByRarity: { common: 0, uncommon: 18, rare: 28, epic: 40, legendary: 60 },
    maxByRarity: { common: 0, uncommon: 28, rare: 40, epic: 58, legendary: 80 },
    formatLabel: (v) => `+${v}% Scrap Gain`,
    weight: 7,
  },
];

// ==================== DEPTH-SCALED RARITY ECONOMY (Phase 2 · P2-1) ====================
// Replaces the Phase 1 flat BASE_RARITY_WEIGHTS + linear powerLevel ramp.
// See docs/design/progression.md §3 for the target distribution.

/** Map depth range within a Sector (Route Map rows). */
export const MIN_MAP_DEPTH = 1;
export const MAX_MAP_DEPTH = 10;

/**
 * Depth-band boundaries. Sector 2+ always uses the `overdrive` band regardless of depth.
 * Early = Depth 1..earlyMaxDepth, Mid = ..midMaxDepth, Late = the rest.
 */
export const DEPTH_BAND_BOUNDS = {
  earlyMaxDepth: 3,
  midMaxDepth: 7,
  overdriveFromSector: 2,
} as const;

/** Standard-drop rarity weights per depth band (each row sums to 100). */
export const DEPTH_BAND_RARITY_WEIGHTS: Record<DepthBand, Record<Rarity, number>> = {
  early: { common: 42, uncommon: 40, rare: 14.75, epic: 3.0, legendary: 0.25 },
  mid: { common: 22, uncommon: 38, rare: 27.25, epic: 11.5, legendary: 1.25 },
  late: { common: 8, uncommon: 24, rare: 38.0, epic: 26.0, legendary: 4.0 },
  overdrive: { common: 4, uncommon: 16, rare: 37.0, epic: 36.0, legendary: 7.0 },
};

export interface DropSourceBandModifier {
  /** Minimum rarity this source can ever roll in this band. */
  floor: Rarity;
  /** Multipliers applied to the band's base weights (missing keys = ×1). */
  weightMult: Partial<Record<Rarity, number>>;
}

/**
 * Drop source modifiers. Vaults / Loot-Speeders boost Epic/Legendary weights (~2× Epic, ~5× Legendary)
 * without hard-forcing early Legendaries. Elite/Boss sources apply floors (Rare early/mid, Epic late)
 * with halved base Legendary weights (~1.5% early → ~5.3% mid → ~11.6% late → ~16.3% overdrive for Elite).
 */
export const DROP_SOURCE_MODIFIERS: Record<DropSource, Record<DepthBand, DropSourceBandModifier>> = {
  standard: {
    early: { floor: 'common', weightMult: {} },
    mid: { floor: 'common', weightMult: {} },
    late: { floor: 'common', weightMult: {} },
    overdrive: { floor: 'common', weightMult: {} },
  },
  vault: {
    early: { floor: 'uncommon', weightMult: { uncommon: 0.9, rare: 1.3, epic: 2.2, legendary: 5.0 } },
    mid: { floor: 'uncommon', weightMult: { uncommon: 0.85, rare: 1.2, epic: 1.8, legendary: 3.0 } },
    late: { floor: 'rare', weightMult: { rare: 1.0, epic: 1.4, legendary: 2.0 } },
    overdrive: { floor: 'rare', weightMult: { rare: 0.9, epic: 1.25, legendary: 1.6 } },
  },
  elite: {
    early: { floor: 'rare', weightMult: { legendary: 1.1 } }, // ~1.5% Legendary
    mid: { floor: 'rare', weightMult: { legendary: 1.75 } }, // ~5.3% Legendary
    late: { floor: 'epic', weightMult: { legendary: 0.85 } }, // ~11.6% Legendary
    overdrive: { floor: 'epic', weightMult: { legendary: 1.0 } }, // ~16.3% Legendary
  },
  boss: {
    early: { floor: 'rare', weightMult: { epic: 1.3, legendary: 1.6 } },
    mid: { floor: 'rare', weightMult: { epic: 1.2, legendary: 2.2 } },
    late: { floor: 'epic', weightMult: { legendary: 1.1 } },
    overdrive: { floor: 'epic', weightMult: { legendary: 1.3 } },
  },
};

/**
 * Loot Luck → rarity weight scaling. Each tier's weight is multiplied by (1 + luck × coef),
 * clamped to `minMult`. With +35% luck at Depth 1: Epic ~3% → ~5.8%, Legendary ~0.25% → ~0.6%.
 */
export const LOOT_LUCK_RARITY_SCALING = {
  maxLuck: 1.5,
  coef: { common: -1.2, uncommon: -0.2, rare: 1.0, epic: 2.0, legendary: 3.0 } as Record<Rarity, number>,
  minMult: 0.2,
};

/**
 * Synth-Terminal curated weapon card floor by depth (`uncommon` 1–2 → `rare` 3–6 → `epic` 7+).
 * Sector 2+ always uses the deepest entry.
 */
export const CURATED_CARD_FLOOR_BY_DEPTH: Array<{ maxDepth: number; floor: Rarity }> = [
  { maxDepth: 2, floor: 'uncommon' },
  { maxDepth: 6, floor: 'rare' },
  { maxDepth: MAX_MAP_DEPTH, floor: 'epic' },
];

/**
 * Highest floor a curated card may push to when "upgrading" the current archetype (+1 tier),
 * so a lucky early Rare can't snowball into a guaranteed Node 1 Epic and late Epics don't force
 * guaranteed Legendaries.
 */
export const CURATED_UPGRADE_FLOOR_CAP: Record<DepthBand, Rarity> = {
  early: 'rare',
  mid: 'epic',
  late: 'epic',
  overdrive: 'epic',
};

/**
 * Highest rarity floor a scripted encounter (e.g. timeline `minRarity` on crates) may impose per band.
 * Timeline hints above this cap are clamped so Phase 1 pacing can't force early Epics.
 */
export const ENCOUNTER_FLOOR_CAP: Record<DepthBand, Rarity> = {
  early: 'uncommon',
  mid: 'rare',
  late: 'epic',
  overdrive: 'epic',
};

/** Soft early anti-drought guard (Depth 1..maxDepth in Sector 1 only). */
export const LOOT_ANTI_DROUGHT = {
  maxDepth: 2,
  /** After this many Commons in a row, the next roll is floored at Uncommon (never 4+ in a row). */
  maxConsecutiveCommons: 3,
  /** After this many non-Rare+ drops in a row, the next roll is floored at Rare. */
  rarePityAfter: 9,
};

/**
 * Lane weapon drops whose DPS is strictly more than this fraction lower than the currently
 * equipped weapon switch into golden Auto-Scrap mode (touch or pass off-screen -> Run Scrap).
 * Drops within 20% lower (or higher) stay equippable for archetype sidegrades and upgrades.
 */
export const AUTO_SCRAP_DPS_DROP_THRESHOLD = 0.2;

/**
 * Returns bonus pellets granted for a given number of multishot ranks, keeping spray
 * satisfying on high-pellet scatterguns (+2 per rank) and single-shot weapons (+1 per rank).
 */
export function getBonusPelletsForRank(basePellets: number, multishotRanks: number): number {
  const ranks = Math.max(0, Math.round(multishotRanks));
  if (ranks <= 0) return 0;
  return basePellets >= 4 ? ranks * 2 : ranks;
}

/**
 * Normalizes per-pellet damage when multishot increases total pellets so +1 Multishot
 * delivers roughly +35-45% effective volley DPS across all weapon archetypes while still
 * spraying extra visible projectiles.
 */
export function getMultishotDamageScale(basePellets: number, totalPellets: number): number {
  const base = Math.max(1, basePellets);
  const total = Math.max(base, totalPellets);
  const added = total - base;
  if (added <= 0) return 1;
  if (base >= 4) return 0.96;
  if (base === 2) return (1 + added * 0.36) / (total / base);
  return (1 + added * 0.42) / total;
}
