import type { DroneId, WeaponArchetypeId, WingmanId } from '../types';

export type GarageArmoryId =
  | 'weapon_ricochet_disc'
  | 'weapon_arc_coil'
  | 'relic_bonus_pack';

export type StartingRunnerId =
  | 'street_runner'
  | 'highway_breacher'
  | 'overdrive_sniper';

export type GarageUpgradeId =
  | 'reroll_chip'
  | 'shop_extra_slot'
  | 'starting_scrap'
  | 'signal_scrambler'
  | 'squad_barracks';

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
  heroMaxHp: number;
  heroMaxShield: number;
  critChanceBonus: number;
  baseTrooperBonus?: number;
  gateFlipBonus?: number;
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
    cost: 60,
    color: '#00f0ff',
    unlocksWeapon: 'ricochet_disc',
  },
  {
    id: 'weapon_arc_coil',
    title: 'Arc Coil',
    subtitle: 'High-voltage bolts that chain lightning across enemies & explosive barrels.',
    badge: 'WEAPON',
    cost: 75,
    color: '#a855f7',
    unlocksWeapon: 'arc_coil',
  },
  {
    id: 'relic_bonus_pack',
    title: 'Overdrive Augment Pack',
    subtitle: 'Unlocks 2 bonus Passive Augments (Voltage Magnet Core & Prism Crit Amp) into run drafts.',
    badge: 'AUGMENTS',
    cost: 55,
    color: '#fbbf24',
  },
];

export const STARTING_RUNNERS: StartingRunnerConfig[] = [
  {
    id: 'street_runner',
    name: 'Street Runner',
    subtitle: 'Starts with x3 Troopers & +10% Gate Flip paired with the rapid Pulse Repeater.',
    cost: 0,
    weaponArchetype: 'pulse_repeater',
    heroMaxHp: 100,
    heroMaxShield: 60,
    critChanceBonus: 0,
    baseTrooperBonus: 1,
    gateFlipBonus: 0.1,
    color: '#22d3ee',
  },
  {
    id: 'highway_breacher',
    name: 'Highway Breacher',
    subtitle: 'Close-quarters swarm shredder flanked by a Vanguard Bruiser Lv.1.',
    cost: 80,
    weaponArchetype: 'prism_scattergun',
    heroMaxHp: 110,
    heroMaxShield: 45,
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
    heroMaxHp: 90,
    heroMaxShield: 60,
    critChanceBonus: 0.05,
    starterDrone: { id: 'lockon_sniper', level: 1 },
    color: '#a855f7',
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
];

export const SYNTH_CORE_RATES = {
  perNodeCleared: 6,
  perElite: 14,
  perBoss: 35,
  per100Scrap: 3,
  extractionBonus: 15,
  campaignVictoryBonus: 80,
  minAward: 5,
};
