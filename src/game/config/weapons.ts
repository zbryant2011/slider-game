import type {
  AffixId,
  DepthBand,
  DropSource,
  ElementId,
  LegendaryHookId,
  ManufacturerId,
  ManufacturerMeta,
  Rarity,
  RarityMeta,
  WeaponArchetypeId,
} from '../types';

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const ALL_RARITIES: Rarity[] = [...RARITY_ORDER, 'glitched'];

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
    salvageScrap: 6,
  },
  uncommon: {
    id: 'uncommon',
    label: 'UNCOMMON',
    color: '#22c55e',
    bgTint: 'rgba(34, 197, 94, 0.16)',
    beamColor: 'rgba(34, 197, 94, 0.78)',
    glowColor: '#4ade80',
    affixSlots: 1,
    damageMult: 1.09,
    critBonus: 0.04,
    salvageScrap: 12,
  },
  rare: {
    id: 'rare',
    label: 'RARE',
    color: '#38bdf8',
    bgTint: 'rgba(56, 189, 248, 0.18)',
    beamColor: 'rgba(56, 189, 248, 0.85)',
    glowColor: '#7dd3fc',
    affixSlots: 2,
    damageMult: 1.19,
    critBonus: 0.08,
    salvageScrap: 22,
  },
  epic: {
    id: 'epic',
    label: 'EPIC',
    color: '#c084fc',
    bgTint: 'rgba(192, 132, 252, 0.2)',
    beamColor: 'rgba(192, 132, 252, 0.9)',
    glowColor: '#e879f9',
    affixSlots: 3,
    damageMult: 1.30,
    critBonus: 0.12,
    salvageScrap: 38,
  },
  legendary: {
    id: 'legendary',
    label: 'LEGENDARY',
    color: '#ff7b00',
    bgTint: 'rgba(255, 123, 0, 0.24)',
    beamColor: 'rgba(255, 136, 0, 0.96)',
    glowColor: '#fbbf24',
    affixSlots: 3,
    damageMult: 1.44,
    critBonus: 0.18,
    salvageScrap: 65,
  },
  glitched: {
    id: 'glitched',
    label: 'GLITCHED',
    color: '#ff1e56',
    bgTint: 'rgba(255, 30, 86, 0.24)',
    beamColor: 'rgba(255, 30, 86, 0.96)',
    glowColor: '#00f0ff',
    affixSlots: 2,
    damageMult: 1.36,
    critBonus: 0.14,
    salvageScrap: 60,
  },
};

export const MANUFACTURER_TABLE: Record<ManufacturerId, ManufacturerMeta> = {
  kestrel: {
    id: 'kestrel',
    name: 'KESTREL',
    code: 'KST',
    color: '#22d3ee',
    traitName: 'Overdrive Spool',
    traitDesc: 'Sustained lane fire ramps up to +24% ROF over 2s',
  },
  redline: {
    id: 'redline',
    name: 'REDLINE',
    code: 'RDL',
    color: '#f43f9e',
    traitName: 'Point-Blank Flak',
    traitDesc: 'Up to +30% damage vs targets in close half (y > 380)',
  },
  meridian: {
    id: 'meridian',
    name: 'MERIDIAN',
    code: 'MRD',
    color: '#fde047',
    traitName: 'Smart-Lock Execution',
    traitDesc: 'Consecutive hits stack +10% Crit DMG (max +30%)',
  },
  caldera: {
    id: 'caldera',
    name: 'CALDERA',
    code: 'CLD',
    color: '#fb923c',
    traitName: 'Chain Detonator',
    traitDesc: 'Blast kills trigger 40% micro-blast (46px) & +20% knockback',
  },
  parallax: {
    id: 'parallax',
    name: 'PARALLAX',
    code: 'PLX',
    color: '#2dd4bf',
    traitName: 'Kinetic Bank',
    traitDesc: '+25% disc damage per guardrail bounce (up to 3x)',
  },
  faraday: {
    id: 'faraday',
    name: 'FARADAY',
    code: 'FRD',
    color: '#a855f7',
    traitName: 'Elemental Conduit',
    traitDesc: 'Innate Shock, +1 chain jump, +35% status & +20% Combo dmg',
  },
};

export interface WeaponArchetypeConfig {
  id: WeaponArchetypeId;
  manufacturer: ManufacturerId;
  innateElement?: ElementId;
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
    manufacturer: 'kestrel',
    displayName: 'Pulse Repeater',
    shortName: 'PULSE',
    roleTag: 'Twin-Stream · Gate Flipper',
    prefixes: ['Kestrel', 'Kestrel-X', 'KST-Evo', 'Kestrel Vector'],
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
    manufacturer: 'redline',
    displayName: 'Prism Scattergun',
    shortName: 'SCATTER',
    roleTag: 'Wide Cone · Swarm Shredder',
    prefixes: ['Redline', 'Redline GT', 'RDL-Flak', 'Redline Apex'],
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
    projectileColor: '#f43f9e',
    projectileWidth: 3.6,
    projectileLength: 13,
    legendaryHook: 'prism_nova_burst',
    legendaryName: 'SUPERNOVA PRISM',
    legendaryLabel: 'Every 3rd volley fires a wide neon nova wave',
  },
  volt_rail_lance: {
    id: 'volt_rail_lance',
    manufacturer: 'meridian',
    displayName: 'Volt Rail-Lance',
    shortName: 'RAIL-LANCE',
    roleTag: 'Shield-Piercing · High Crit',
    prefixes: ['Meridian', 'MRD-Gauss', 'Meridian Zero', 'Meridian Prime'],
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
    projectileColor: '#fde047',
    projectileWidth: 4.5,
    projectileLength: 36,
    legendaryHook: 'rail_hyper_overcharge',
    legendaryName: 'OBLIVION RAIL',
    legendaryLabel: 'Pierce hits escalate +25% dmg & guarantee Crit',
  },
  gyro_rocket_pod: {
    id: 'gyro_rocket_pod',
    manufacturer: 'caldera',
    displayName: 'Gyro-Rocket Pod',
    shortName: 'ROCKET POD',
    roleTag: 'Heavy AoE · Vault Crusher',
    prefixes: ['Caldera', 'CLD-Blast', 'Caldera Core', 'Caldera Fury'],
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
    manufacturer: 'parallax',
    displayName: 'Ricochet Disc Launcher',
    shortName: 'DISC',
    roleTag: 'Guardrail Ricochet · Cross-Lane',
    prefixes: ['Parallax', 'PLX-Arc', 'Parallax Drift', 'Parallax Prism'],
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
    projectileColor: '#2dd4bf',
    projectileWidth: 7.5,
    projectileLength: 14,
    legendaryHook: 'disc_bounce_split',
    legendaryName: 'TRON PRISM',
    legendaryLabel: 'First guardrail bounce splits into 2 diverging discs',
  },
  arc_coil: {
    id: 'arc_coil',
    manufacturer: 'faraday',
    innateElement: 'shock',
    displayName: 'Arc Coil',
    shortName: 'ARC COIL',
    roleTag: 'Chain Lightning · Barrel Popper',
    prefixes: ['Faraday', 'FRD-Volt', 'Faraday Coil', 'Faraday Storm'],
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
    minByRarity: { common: 0, uncommon: 6, rare: 10, epic: 14, legendary: 18, glitched: 16 },
    maxByRarity: { common: 0, uncommon: 10, rare: 15, epic: 21, legendary: 26, glitched: 26 },
    formatLabel: (v) => `+${v}% Damage`,
    weight: 14,
  },
  {
    id: 'fire_rate_pct',
    badge: '+ROF',
    minByRarity: { common: 0, uncommon: 6, rare: 9, epic: 12, legendary: 16, glitched: 15 },
    maxByRarity: { common: 0, uncommon: 10, rare: 14, epic: 18, legendary: 24, glitched: 24 },
    formatLabel: (v) => `+${v}% Fire Rate`,
    weight: 13,
  },
  {
    id: 'crit_chance_pct',
    badge: '+CRIT',
    minByRarity: { common: 0, uncommon: 5, rare: 8, epic: 12, legendary: 16, glitched: 15 },
    maxByRarity: { common: 0, uncommon: 10, rare: 14, epic: 18, legendary: 24, glitched: 24 },
    formatLabel: (v) => `+${v}% Crit Chance`,
    weight: 13,
  },
  {
    id: 'crit_damage_pct',
    badge: '+CRIT DMG',
    minByRarity: { common: 0, uncommon: 12, rare: 18, epic: 26, legendary: 36, glitched: 32 },
    maxByRarity: { common: 0, uncommon: 20, rare: 28, epic: 38, legendary: 52, glitched: 50 },
    formatLabel: (v) => `+${v}% Crit Damage`,
    weight: 11,
  },
  {
    id: 'multishot',
    badge: '+MULTI',
    minByRarity: { common: 0, uncommon: 1, rare: 1, epic: 1, legendary: 2, glitched: 1 },
    maxByRarity: { common: 0, uncommon: 1, rare: 1, epic: 2, legendary: 2, glitched: 2 },
    formatLabel: (v) => `+${v} Multishot`,
    weight: 8,
  },
  {
    id: 'pierce',
    badge: 'PIERCE',
    minByRarity: { common: 0, uncommon: 1, rare: 2, epic: 2, legendary: 3, glitched: 2 },
    maxByRarity: { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, glitched: 4 },
    formatLabel: (v) => `+${v} Pierce`,
    weight: 9,
  },
  {
    id: 'blast_radius',
    badge: '+BLAST',
    minByRarity: { common: 0, uncommon: 18, rare: 26, epic: 34, legendary: 44, glitched: 38 },
    maxByRarity: { common: 0, uncommon: 24, rare: 34, epic: 46, legendary: 58, glitched: 56 },
    formatLabel: (v) => `+${v} Blast Radius`,
    weight: 8,
  },
  {
    id: 'gate_flip_speed',
    badge: '+GATE',
    minByRarity: { common: 0, uncommon: 22, rare: 32, epic: 45, legendary: 60, glitched: 50 },
    maxByRarity: { common: 0, uncommon: 32, rare: 45, epic: 65, legendary: 85, glitched: 82 },
    formatLabel: (v) => `+${v}% Gate Flip`,
    weight: 10,
  },
  {
    id: 'vault_breaker',
    badge: '+VAULT',
    minByRarity: { common: 0, uncommon: 22, rare: 34, epic: 48, legendary: 65, glitched: 55 },
    maxByRarity: { common: 0, uncommon: 34, rare: 48, epic: 65, legendary: 90, glitched: 85 },
    formatLabel: (v) => `+${v}% Vault Breaker`,
    weight: 10,
  },
  {
    id: 'squad_fire_rate',
    badge: '+SQUAD',
    minByRarity: { common: 0, uncommon: 12, rare: 18, epic: 26, legendary: 36, glitched: 30 },
    maxByRarity: { common: 0, uncommon: 18, rare: 26, epic: 36, legendary: 50, glitched: 48 },
    formatLabel: (v) => `+${v}% Squad ROF`,
    weight: 10,
  },
  {
    id: 'loot_luck',
    badge: '+LUCK',
    minByRarity: { common: 0, uncommon: 12, rare: 20, epic: 30, legendary: 45, glitched: 35 },
    maxByRarity: { common: 0, uncommon: 20, rare: 30, epic: 45, legendary: 65, glitched: 62 },
    formatLabel: (v) => `+${v}% Loot Luck`,
    weight: 7,
  },
  {
    id: 'scrap_gain',
    badge: '+SCRAP',
    minByRarity: { common: 0, uncommon: 18, rare: 28, epic: 40, legendary: 60, glitched: 45 },
    maxByRarity: { common: 0, uncommon: 28, rare: 40, epic: 58, legendary: 80, glitched: 78 },
    formatLabel: (v) => `+${v}% Scrap Gain`,
    weight: 7,
  },
];

// ==================== DEPTH-SCALED RARITY ECONOMY (Phase 2 · P2-1 / Phase 3 · 3-Act) ====================
// See docs/design/phase-3-systems.md §5.3 for the target 3-Act distribution.

/** Map depth range within an Act (Route Map rows). */
export const MIN_MAP_DEPTH = 1;
export const MAX_MAP_DEPTH = 8;

/**
 * Depth-band boundaries across the 3-Act campaign.
 * Act 1 Rows 1..act1EarlyMaxDepth = `act1_early`, Act 1 Rows 4..8 = `act1_late`,
 * Act 2 = `act2`, Act 3 = `act3`, Act endlessFromAct+ = `endless`.
 */
export const DEPTH_BAND_BOUNDS = {
  act1EarlyMaxDepth: 3,
  endlessFromAct: 4,
} as const;

/** Standard-drop rarity weights per depth band (each row sums to 100; Glitched rolls via wildcard/events). */
export const DEPTH_BAND_RARITY_WEIGHTS: Record<DepthBand, Record<Rarity, number>> = {
  act1_early: { common: 46, uncommon: 38, rare: 14.0, epic: 2.0, legendary: 0, glitched: 0 },
  act1_late: { common: 24, uncommon: 40, rare: 27.0, epic: 7.5, legendary: 1.5, glitched: 0 },
  act2: { common: 10, uncommon: 28, rare: 38.0, epic: 19.5, legendary: 4.5, glitched: 0 },
  act3: { common: 4, uncommon: 14, rare: 34.0, epic: 36.0, legendary: 12.0, glitched: 0 },
  endless: { common: 0, uncommon: 8, rare: 26.0, epic: 44.0, legendary: 22.0, glitched: 0 },
};

export interface DropSourceBandModifier {
  /** Minimum rarity this source can ever roll in this band. */
  floor: Rarity;
  /** Multipliers applied to the band's base weights (missing keys = ×1). */
  weightMult: Partial<Record<Rarity, number>>;
}

/**
 * Drop source modifiers across the 5 Phase 3 bands.
 * Act 1 Vaults/Elites/Bosses boost Uncommon/Rare cleanly without flooding Epics/Legendaries early.
 */
export const DROP_SOURCE_MODIFIERS: Record<DropSource, Record<DepthBand, DropSourceBandModifier>> = {
  standard: {
    act1_early: { floor: 'common', weightMult: {} },
    act1_late: { floor: 'common', weightMult: {} },
    act2: { floor: 'common', weightMult: {} },
    act3: { floor: 'common', weightMult: {} },
    endless: { floor: 'common', weightMult: {} },
  },
  vault: {
    act1_early: { floor: 'uncommon', weightMult: { uncommon: 1.0, rare: 1.35, epic: 1.4, legendary: 0 } },
    act1_late: { floor: 'uncommon', weightMult: { uncommon: 0.9, rare: 1.25, epic: 1.4, legendary: 1.2 } },
    act2: { floor: 'rare', weightMult: { rare: 1.0, epic: 1.35, legendary: 1.5 } },
    act3: { floor: 'rare', weightMult: { rare: 0.9, epic: 1.25, legendary: 1.5 } },
    endless: { floor: 'rare', weightMult: { rare: 0.85, epic: 1.2, legendary: 1.4 } },
  },
  elite: {
    act1_early: { floor: 'uncommon', weightMult: { rare: 1.5, epic: 1.4, legendary: 0 } },
    act1_late: { floor: 'rare', weightMult: { epic: 1.25, legendary: 1.1 } },
    act2: { floor: 'rare', weightMult: { epic: 1.2, legendary: 1.4 } },
    act3: { floor: 'rare', weightMult: { epic: 1.25, legendary: 1.1 } },
    endless: { floor: 'epic', weightMult: { legendary: 1.0 } },
  },
  boss: {
    act1_early: { floor: 'rare', weightMult: { epic: 1.3, legendary: 0 } },
    act1_late: { floor: 'rare', weightMult: { epic: 1.25, legendary: 1.25 } },
    act2: { floor: 'rare', weightMult: { epic: 1.3, legendary: 1.2 } },
    act3: { floor: 'epic', weightMult: { legendary: 1.2 } },
    endless: { floor: 'epic', weightMult: { legendary: 1.25 } },
  },
};

/**
 * Loot Luck → rarity weight scaling. Each tier's weight is multiplied by (1 + luck × coef),
 * clamped to `minMult`.
 */
export const LOOT_LUCK_RARITY_SCALING = {
  maxLuck: 1.5,
  coef: { common: -1.0, uncommon: -0.15, rare: 0.85, epic: 1.1, legendary: 1.4, glitched: 0 } as Record<Rarity, number>,
  minMult: 0.2,
};

/**
 * Synth-Terminal curated weapon card floor for Act 1 (`uncommon` D1–4 → `rare` D5–8).
 * Act 2 returns `rare`; Act 3 & Endless return `epic` (see `getCuratedCardFloor` in loot.ts).
 */
export const CURATED_CARD_FLOOR_BY_DEPTH: Array<{ maxDepth: number; floor: Rarity }> = [
  { maxDepth: 4, floor: 'uncommon' },
  { maxDepth: MAX_MAP_DEPTH, floor: 'rare' },
];

/**
 * Highest floor a curated card may push to when "upgrading" the current archetype (+1 tier),
 * so early Act 1 stays grounded and late Epics don't force guaranteed Legendaries.
 */
export const CURATED_UPGRADE_FLOOR_CAP: Record<DepthBand, Rarity> = {
  act1_early: 'uncommon',
  act1_late: 'rare',
  act2: 'epic',
  act3: 'epic',
  endless: 'epic',
};

/**
 * Highest rarity floor a scripted encounter (e.g. timeline `minRarity` on crates) may impose per band.
 * Timeline hints above this cap are clamped so Phase 1 pacing can't force early Epics.
 */
export const ENCOUNTER_FLOOR_CAP: Record<DepthBand, Rarity> = {
  act1_early: 'uncommon',
  act1_late: 'rare',
  act2: 'epic',
  act3: 'epic',
  endless: 'epic',
};

/** Soft early anti-drought guard (Depth 1..maxDepth in Sector 1 only). */
export const LOOT_ANTI_DROUGHT = {
  maxDepth: 3,
  /** After this many Commons in a row, the next roll is floored at Uncommon (never 3+ in a row). */
  maxConsecutiveCommons: 2,
  /** After this many non-Rare+ drops in a row, the next roll is floored at Rare. */
  rarePityAfter: 5,
};

// ==================== NODE-TIER WEAPON LEVEL PROGRESSION ====================

/** Compound per-level weapon damage scaling across Acts 1, 2, and 3+. */
export const WEAPON_LEVEL_SCALING = {
  act1PerLevel: 1.13,
  act2PerLevel: 1.10,
  act3PlusPerLevel: 1.08,
  salvagePerLevel: 0.14,
} as const;

/** Deterministic base weapon level unlocked by the current Act & Map Depth (Act 1 D1=1 .. A3 D8=24). */
export function getBaseNodeWeaponLevel(depth: number, sector = 1): number {
  const s = Math.max(1, Math.round(sector));
  const d = Math.max(MIN_MAP_DEPTH, Math.min(MAX_MAP_DEPTH, Math.round(depth)));
  return (s - 1) * MAX_MAP_DEPTH + d;
}

/** Rolls the weapon level for a drop source (standard = node tier; vault/elite = +0..1; boss = +1). */
export function rollWeaponLevel(depth: number, sector = 1, source: DropSource = 'standard'): number {
  const base = getBaseNodeWeaponLevel(depth, sector);
  if (source === 'boss') return base + 1;
  if (source === 'vault' || source === 'elite') {
    return base + (Math.random() < 0.5 ? 1 : 0);
  }
  return base;
}

/** Smooth compounding damage multiplier for a weapon's level (tracks enemy HP scaling per node). */
export function getWeaponLevelDamageMult(level: number): number {
  const lv = Math.max(1, Math.round(level));
  const act1Steps = Math.min(7, Math.max(0, lv - 1));
  const act2Steps = Math.min(8, Math.max(0, lv - 8));
  const act3Steps = Math.max(0, lv - 16);
  return (
    Math.pow(WEAPON_LEVEL_SCALING.act1PerLevel, act1Steps) *
    Math.pow(WEAPON_LEVEL_SCALING.act2PerLevel, act2Steps) *
    Math.pow(WEAPON_LEVEL_SCALING.act3PlusPerLevel, act3Steps)
  );
}

/**
 * Lane weapon drops whose DPS is strictly more than this fraction lower than the currently
 * equipped weapon switch into golden Auto-Scrap mode (touch or pass off-screen -> Run Scrap).
 * Drops within 20% lower (or higher) stay equippable for archetype sidegrades and upgrades.
 */
export const AUTO_SCRAP_DPS_DROP_THRESHOLD = 0.15;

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
