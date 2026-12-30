import type { DroneId, ElementId, WeaponArchetypeId, WingmanId } from '../types';

export type GarageArmoryId =
  | 'weapon_ricochet_disc'
  | 'weapon_arc_coil'
  | 'relic_bonus_pack'
  | 'tactical_surge_pack'
  | 'overdrive_optics_pack'
  | 'glitch_vault_license'
  | 'solar_relic_schematics';

export type StartingRunnerId =
  | 'street_runner'
  | 'highway_breacher'
  | 'overdrive_sniper'
  | 'demolition_specialist'
  | 'vector_drifter'
  | 'voltaic_architect';

export type GarageUpgradeId =
  | 'reroll_chip'
  | 'shop_extra_slot'
  | 'starting_scrap'
  | 'signal_scrambler'
  | 'squad_barracks'
  | 'elemental_infuser'
  | 'black_market_pass'
  | 'draft_banish_chip'
  | 'draft_extra_card'
  | 'starter_elem_cap'
  | 'emergency_shield_cell'
  | 'core_extractor';

export interface GarageArmoryItem {
  id: GarageArmoryId;
  title: string;
  subtitle: string;
  badge: string;
  cost: number;
  color: string;
  unlocksWeapon?: WeaponArchetypeId;
}

export interface StartingRunnerConfig {
  id: StartingRunnerId;
  name: string;
  subtitle: string;
  cost: number;
  weaponArchetype: WeaponArchetypeId;
  starterCapElement: ElementId;
  synergyHint: string;
  heroMaxHp: number;
  heroMaxShield: number;
  critChanceBonus: number;
  baseTrooperBonus?: number;
  gateFlipBonus?: number;
  blastRadiusBonus?: number;
  moveSpeedBonus?: number;
  comboDamageBonus?: number;
  starterWingman?: { id: WingmanId; level: 1 | 2 | 3 };
  starterDrone?: { id: DroneId; level: 1 | 2 | 3 };
  color: string;
}

export interface GarageUpgradeConfig {
  id: GarageUpgradeId;
  title: string;
  description: string;
  maxRank: number;
  costs: number[];
  formatEffect: (rank: number) => string;
  color: string;
}

export const GARAGE_ARMORY_ITEMS: GarageArmoryItem[] = [
  {
    id: 'weapon_ricochet_disc',
    title: 'Ricochet Disc Launcher',
    subtitle: 'Outrun neon discs that bank diagonally off guardrails. Legendary splits on bounce!',
    badge: 'WEAPON',
    cost: 120,
    color: '#00f0ff',
    unlocksWeapon: 'ricochet_disc',
  },
  {
    id: 'weapon_arc_coil',
    title: 'Arc Coil',
    subtitle: 'High-voltage bolts that chain lightning across enemies & explosive barrels.',
    badge: 'WEAPON',
    cost: 150,
    color: '#a855f7',
    unlocksWeapon: 'arc_coil',
  },
  {
    id: 'relic_bonus_pack',
    title: 'Overdrive Augment Pack',
    subtitle: 'Unlocks 2 bonus Passive Augments (Voltage Magnet Core & Prism Crit Amp) into run drafts.',
    badge: 'AUGMENTS',
    cost: 110,
    color: '#fbbf24',
  },
  {
    id: 'tactical_surge_pack',
    title: 'Tactical Surge Blueprints',
    subtitle: 'Unlocks Gate-Surge Capacitor, Veteran Rally Banner & Scrap Interest Engine into drafts.',
    badge: 'REACTIVE',
    cost: 240,
    color: '#22d3ee',
  },
  {
    id: 'overdrive_optics_pack',
    title: 'Overdrive Optics Blueprints',
    subtitle: 'Unlocks Crit-Chain Injector, Bounty Hunter Optics & Trooper Elemental Sync into drafts.',
    badge: 'REACTIVE',
    cost: 280,
    color: '#c084fc',
  },
  {
    id: 'glitch_vault_license',
    title: 'Glitch Vault License',
    subtitle: 'Unlocks Chromatic Instability & Feedback Siphon Glitched Augments into Black-Market & ? pools.',
    badge: 'GLITCHED',
    cost: 260,
    color: '#ff1e56',
  },
  {
    id: 'solar_relic_schematics',
    title: 'Solar Relic Schematics',
    subtitle: 'Unlocks Prismatic Core & High-Roller Beacon Boss Relics for Act Boss clear choices.',
    badge: 'RELICS',
    cost: 260,
    color: '#fde047',
  },
];

export const STARTING_RUNNERS: StartingRunnerConfig[] = [
  {
    id: 'street_runner',
    name: 'Street Runner',
    subtitle: 'Starts with x3 Troopers & +10% Gate Flip paired with the rapid Pulse Repeater.',
    cost: 0,
    weaponArchetype: 'pulse_repeater',
    starterCapElement: 'cryo',
    synergyHint: 'KESTREL · Pairs Cryo + Shock',
    heroMaxHp: 100,
    heroMaxShield: 20,
    critChanceBonus: 0,
    baseTrooperBonus: 1,
    gateFlipBonus: 0.1,
    color: '#22d3ee',
  },
  {
    id: 'highway_breacher',
    name: 'Highway Breacher',
    subtitle: 'Close-quarters swarm shredder flanked by a Vanguard Bruiser Lv.1 (Cryo).',
    cost: 80,
    weaponArchetype: 'prism_scattergun',
    starterCapElement: 'plasma',
    synergyHint: 'REDLINE · Cryo + Plasma Shatter',
    heroMaxHp: 110,
    heroMaxShield: 15,
    critChanceBonus: 0,
    starterWingman: { id: 'vanguard_bruiser', level: 1 },
    color: '#f472b6',
  },
  {
    id: 'overdrive_sniper',
    name: 'Overdrive Sniper',
    subtitle: 'Precision shield-piercer paired with Lock-On Sniper Drone Lv.1 & +5% Crit.',
    cost: 95,
    weaponArchetype: 'volt_rail_lance',
    starterCapElement: 'shock',
    synergyHint: 'MERIDIAN · High Crit + Shock',
    heroMaxHp: 90,
    heroMaxShield: 20,
    critChanceBonus: 0.05,
    starterDrone: { id: 'lockon_sniper', level: 1 },
    color: '#a855f7',
  },
  {
    id: 'demolition_specialist',
    name: 'Demolition Specialist',
    subtitle: 'Heavy AoE rocket rig flanked by Breacher Mech Lv.1 (Corrosive) & +15% Blast Radius.',
    cost: 120,
    weaponArchetype: 'gyro_rocket_pod',
    starterCapElement: 'plasma',
    synergyHint: 'CALDERA · Corr + Plasma Meltdown',
    heroMaxHp: 115,
    heroMaxShield: 18,
    critChanceBonus: 0,
    blastRadiusBonus: 15,
    starterWingman: { id: 'breacher_mech', level: 1 },
    color: '#fb923c',
  },
  {
    id: 'vector_drifter',
    name: 'Vector Drifter',
    subtitle: 'Banked Disc launcher paired with Gate-Hacker Drone Lv.1, +10% Move Speed & +1 Base Trooper.',
    cost: 135,
    weaponArchetype: 'ricochet_disc',
    starterCapElement: 'corrosive',
    synergyHint: 'PARALLAX · Corr + Shock Acid Arc',
    heroMaxHp: 95,
    heroMaxShield: 25,
    critChanceBonus: 0,
    baseTrooperBonus: 1,
    moveSpeedBonus: 0.1,
    starterDrone: { id: 'gate_hacker', level: 1 },
    color: '#00f0ff',
  },
  {
    id: 'voltaic_architect',
    name: 'Voltaic Architect',
    subtitle: 'Arc Coil (innate Shock) with Tesla Sentinel Lv.1 & +20% Elemental Combo Damage.',
    cost: 150,
    weaponArchetype: 'arc_coil',
    starterCapElement: 'shock',
    synergyHint: 'FARADAY · +20% Combo Specialist',
    heroMaxHp: 95,
    heroMaxShield: 25,
    critChanceBonus: 0,
    comboDamageBonus: 0.2,
    starterDrone: { id: 'tesla_sentinel', level: 1 },
    color: '#7dff2b',
  },
];

export const GARAGE_UPGRADES: GarageUpgradeConfig[] = [
  {
    id: 'reroll_chip',
    title: 'Shop Reroll Chip',
    description: 'Start every run with free Chop Shop restock chips.',
    maxRank: 2,
    costs: [40, 80],
    formatEffect: (r) => `+${r} Free Reroll${r === 1 ? '' : 's'} / run`,
    color: '#38bdf8',
  },
  {
    id: 'shop_extra_slot',
    title: 'Chop Shop Extra Slot',
    description: 'Adds +1 additional gear card to every Chop Shop visit.',
    maxRank: 1,
    costs: [70],
    formatEffect: (r) => `+${r} Shop Card Slot`,
    color: '#fb923c',
  },
  {
    id: 'starting_scrap',
    title: 'Starting Scrap Stash',
    description: 'Begin every highway run with extra Run Scrap ready to spend.',
    maxRank: 2,
    costs: [35, 70],
    formatEffect: (r) => `+${r * 30} Starting Scrap`,
    color: '#fbbf24',
  },
  {
    id: 'signal_scrambler',
    title: 'Signal Scrambler',
    description: 'Permanent passive boost to Loot Luck across all depth bands.',
    maxRank: 3,
    costs: [40, 75, 115],
    formatEffect: (r) => `+${r * 4}% Loot Luck`,
    color: '#c084fc',
  },
  {
    id: 'squad_barracks',
    title: 'Squad Barracks',
    description: 'Permanently boosts starting Base Trooper Pack for every run.',
    maxRank: 2,
    costs: [65, 130],
    formatEffect: (r) => `+${r} Base Trooper${r === 1 ? '' : 's'}`,
    color: '#22c55e',
  },
  // --- Phase 3 Agency Upgrades (+7 -> 12 total) ---
  {
    id: 'elemental_infuser',
    title: 'Elemental Infuser License',
    description: 'Unlocks free Elemental Infusion in Service Bays & discounts Chop Shop element swaps (75 → 50 Scrap).',
    maxRank: 1,
    costs: [110],
    formatEffect: () => 'Infusion Unlocked',
    color: '#38e8ff',
  },
  {
    id: 'black_market_pass',
    title: 'Black-Market Pass',
    description: 'Adds 1 Glitched Crimson slot (weapon or augment) to every Chop Shop visit.',
    maxRank: 1,
    costs: [130],
    formatEffect: () => '+1 Glitched Shop Slot',
    color: '#ff1e56',
  },
  {
    id: 'draft_banish_chip',
    title: 'Draft Banish Chips',
    description: 'Start each run with Banish × chips to remove & reroll unwanted Draft cards.',
    maxRank: 2,
    costs: [85, 160],
    formatEffect: (r) => `+${r} Banish Chip${r === 1 ? '' : 's'} / run`,
    color: '#f472b6',
  },
  {
    id: 'draft_extra_card',
    title: 'Expanded Synth-Terminal',
    description: 'Adds +1 extra choice card (3 → 4) in Synth-Terminal drafts.',
    maxRank: 1,
    costs: [220],
    formatEffect: () => '4-Card Synth Drafts',
    color: '#a855f7',
  },
  {
    id: 'starter_elem_cap',
    title: 'Starter Elemental Capacitor',
    description: 'Starting Runner weapons begin pre-infused (Arc Coil gains +15% status potency).',
    maxRank: 1,
    costs: [165],
    formatEffect: () => 'Pre-Infused Starter',
    color: '#7dff2b',
  },
  {
    id: 'emergency_shield_cell',
    title: 'Emergency Shield Cell',
    description: 'Adds +10/+20 permanent Starting Max Shield to every Runner.',
    maxRank: 2,
    costs: [90, 170],
    formatEffect: (r) => `+${r * 10} Max Shield`,
    color: '#38bdf8',
  },
  {
    id: 'core_extractor',
    title: 'Synth-Core Extractor',
    description: 'Permanent +10%/+20% Synth-Core payout multiplier across all runs.',
    maxRank: 2,
    costs: [120, 240],
    formatEffect: (r) => `+${r * 10}% Synth-Cores`,
    color: '#fde047',
  },
];

export const SYNTH_CORE_RATES = {
  perNodeCleared: 2,
  perElite: 5,
  perBoss: 15,
  per100Scrap: 1,
  extractionBonus: 8,
  campaignVictoryBonus: 30,
  minAward: 3,
};
