import type { AffixId, LegendaryHookId, Rarity, RarityMeta, WeaponArchetypeId } from '../types';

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
    damageMult: 1.24,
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
    damageMult: 1.54,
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
    damageMult: 1.92,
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
    damageMult: 2.38,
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
    baseDamage: 7.2,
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
    baseDamage: 34,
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
    baseDamage: 28,
    fireRate: 1.75,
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
};

export const WEAPON_ARCHETYPE_LIST: WeaponArchetypeId[] = [
  'pulse_repeater',
  'prism_scattergun',
  'volt_rail_lance',
  'gyro_rocket_pod',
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
    minByRarity: { common: 0, uncommon: 10, rare: 16, epic: 24, legendary: 32 },
    maxByRarity: { common: 0, uncommon: 16, rare: 24, epic: 34, legendary: 46 },
    formatLabel: (v) => `+${v}% Damage`,
    weight: 14,
  },
  {
    id: 'fire_rate_pct',
    badge: '+ROF',
    minByRarity: { common: 0, uncommon: 10, rare: 15, epic: 22, legendary: 28 },
    maxByRarity: { common: 0, uncommon: 16, rare: 22, epic: 30, legendary: 40 },
    formatLabel: (v) => `+${v}% Fire Rate`,
    weight: 13,
  },
  {
    id: 'crit_chance_pct',
    badge: '+CRIT',
    minByRarity: { common: 0, uncommon: 10, rare: 16, epic: 24, legendary: 34 },
    maxByRarity: { common: 0, uncommon: 16, rare: 24, epic: 34, legendary: 48 },
    formatLabel: (v) => `+${v}% Crit Chance`,
    weight: 13,
  },
  {
    id: 'crit_damage_pct',
    badge: '+CRIT DMG',
    minByRarity: { common: 0, uncommon: 20, rare: 30, epic: 45, legendary: 65 },
    maxByRarity: { common: 0, uncommon: 32, rare: 45, epic: 65, legendary: 95 },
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

export const BASE_RARITY_WEIGHTS: Record<Rarity, number> = {
  common: 34,
  uncommon: 32,
  rare: 20,
  epic: 10,
  legendary: 4,
};
