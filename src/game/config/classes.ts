import type { DroneId, PassiveAugment, WingmanId } from '../types';

export interface WingmanConfig {
  id: WingmanId;
  name: string;
  shortName: string;
  role: string;
  color: string;
  overdriveColor: string;
  description: string;
  levelStats: Record<
    1 | 2 | 3,
    {
      damage: number;
      fireRate: number;
      pellets: number;
      spreadRad: number;
      knockback: number;
      blastRadius: number;
      vaultMult: number;
      gateMult: number;
      perkText: string;
    }
  >;
}

export const WINGMAN_CONFIGS: Record<WingmanId, WingmanConfig> = {
  vanguard_bruiser: {
    id: 'vanguard_bruiser',
    name: 'Vanguard Bruiser',
    shortName: 'VANGUARD',
    role: 'Scatter + Knockback Pulse',
    color: '#f472b6',
    overdriveColor: '#ff2bd6',
    description: 'Flanking scatter blasts that shove oncoming hordes back up the highway.',
    levelStats: {
      1: {
        damage: 11,
        fireRate: 1.65,
        pellets: 4,
        spreadRad: 0.3,
        knockback: 46,
        blastRadius: 0,
        vaultMult: 1.0,
        gateMult: 1.0,
        perkText: '4-pellet knockback scatter',
      },
      2: {
        damage: 15,
        fireRate: 2.0,
        pellets: 5,
        spreadRad: 0.34,
        knockback: 62,
        blastRadius: 0,
        vaultMult: 1.05,
        gateMult: 1.0,
        perkText: '5-pellet heavy shove',
      },
      3: {
        damage: 21,
        fireRate: 2.45,
        pellets: 7,
        spreadRad: 0.4,
        knockback: 82,
        blastRadius: 24,
        vaultMult: 1.15,
        gateMult: 1.0,
        perkText: 'OVERDRIVE: 7-pellet shockwave',
      },
    },
  },
  breacher_mech: {
    id: 'breacher_mech',
    name: 'Breacher Mech',
    shortName: 'BREACHER',
    role: 'Anti-Armor Micro-Missiles',
    color: '#fb923c',
    overdriveColor: '#ff7b00',
    description: 'Fires armor-cracking micro-missiles prioritizing Vault Crates & heavies.',
    levelStats: {
      1: {
        damage: 26,
        fireRate: 1.15,
        pellets: 1,
        spreadRad: 0.04,
        knockback: 12,
        blastRadius: 42,
        vaultMult: 1.75,
        gateMult: 0.9,
        perkText: '+75% Vault & Heavy armor crack',
      },
      2: {
        damage: 35,
        fireRate: 1.4,
        pellets: 2,
        spreadRad: 0.1,
        knockback: 16,
        blastRadius: 50,
        vaultMult: 2.0,
        gateMult: 0.95,
        perkText: 'Twin homing micro-missiles',
      },
      3: {
        damage: 46,
        fireRate: 1.7,
        pellets: 3,
        spreadRad: 0.14,
        knockback: 22,
        blastRadius: 62,
        vaultMult: 2.4,
        gateMult: 1.0,
        perkText: 'OVERDRIVE: Triple Vault-shred salvo',
      },
    },
  },
  heavy_gunner: {
    id: 'heavy_gunner',
    name: 'Heavy Gunner',
    shortName: 'GUNNER',
    role: 'High-ROF Gate Shredder',
    color: '#38bdf8',
    overdriveColor: '#00f0ff',
    description: 'Sustained suppression stream that rapidly flips red gates green.',
    levelStats: {
      1: {
        damage: 7.5,
        fireRate: 6.2,
        pellets: 1,
        spreadRad: 0.07,
        knockback: 0,
        blastRadius: 0,
        vaultMult: 1.0,
        gateMult: 1.55,
        perkText: '+55% Flip-Gate shred speed',
      },
      2: {
        damage: 10.5,
        fireRate: 7.6,
        pellets: 1,
        spreadRad: 0.06,
        knockback: 0,
        blastRadius: 0,
        vaultMult: 1.05,
        gateMult: 1.85,
        perkText: 'Twin-cycled gate suppression',
      },
      3: {
        damage: 14,
        fireRate: 9.2,
        pellets: 2,
        spreadRad: 0.08,
        knockback: 4,
        blastRadius: 0,
        vaultMult: 1.15,
        gateMult: 2.25,
        perkText: 'OVERDRIVE: Twin hyper-stream',
      },
    },
  },
};

export interface DroneConfig {
  id: DroneId;
  name: string;
  shortName: string;
  role: string;
  color: string;
  overdriveColor: string;
  description: string;
  levelStats: Record<
    1 | 2 | 3,
    {
      damage: number;
      fireRate: number;
      range: number;
      magnetRange: number;
      luckBonus: number;
      scrapBonus: number;
      perkText: string;
    }
  >;
}

export const DRONE_CONFIGS: Record<DroneId, DroneConfig> = {
  gate_hacker: {
    id: 'gate_hacker',
    name: 'Gate-Hacker Drone',
    shortName: 'HACKER',
    role: 'Auto-Zaps Flip-Gates',
    color: '#22c55e',
    overdriveColor: '#00ff88',
    description: 'Hovers above Hero and auto-zaps nearby Flip-Gates while you clear enemies.',
    levelStats: {
      1: {
        damage: 34,
        fireRate: 2.1,
        range: 430,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Auto-hacks gates from any lane',
      },
      2: {
        damage: 54,
        fireRate: 2.8,
        range: 490,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: '+60% hack speed & longer reach',
      },
      3: {
        damage: 82,
        fireRate: 3.6,
        range: 560,
        magnetRange: 0,
        luckBonus: 0.08,
        scrapBonus: 0,
        perkText: 'OVERDRIVE: Rapid dual-lane gate hack',
      },
    },
  },
  lockon_sniper: {
    id: 'lockon_sniper',
    name: 'Lock-On Sniper Drone',
    shortName: 'SNIPER',
    role: 'Priority Vault & Boss Lock',
    color: '#a855f7',
    overdriveColor: '#e879f9',
    description: 'Auto-targets highest-HP priority threats (Vault Crates, Elites, Boss Cores).',
    levelStats: {
      1: {
        damage: 58,
        fireRate: 0.95,
        range: 520,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Guaranteed Crit on Vaults & Bosses',
      },
      2: {
        damage: 88,
        fireRate: 1.25,
        range: 580,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Armor-piercing priority rail-shot',
      },
      3: {
        damage: 130,
        fireRate: 1.65,
        range: 640,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'OVERDRIVE: Overcrit Boss & Vault beam',
      },
    },
  },
  tesla_sentinel: {
    id: 'tesla_sentinel',
    name: 'Tesla Sentinel',
    shortName: 'TESLA',
    role: 'Close-Range Defense Zaps',
    color: '#06b6d4',
    overdriveColor: '#67e8f9',
    description: 'Zaps enemies entering the danger zone around your squad to protect Troopers.',
    levelStats: {
      1: {
        damage: 32,
        fireRate: 2.6,
        range: 205,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Defensive perimeter arc zaps',
      },
      2: {
        damage: 48,
        fireRate: 3.4,
        range: 245,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Chains to 2 close threats',
      },
      3: {
        damage: 72,
        fireRate: 4.4,
        range: 285,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'OVERDRIVE: 3-target defensive storm',
      },
    },
  },
  magnet_scrap_bot: {
    id: 'magnet_scrap_bot',
    name: 'Magnet / Scrap Bot',
    shortName: 'MAGNET',
    role: 'Pulls Drops & Boosts Luck',
    color: '#facc15',
    overdriveColor: '#ffea00',
    description: 'Pulls scrap across lanes, boosts Loot Luck, and increases auto-salvage payouts.',
    levelStats: {
      1: {
        damage: 14,
        fireRate: 1.4,
        range: 280,
        magnetRange: 190,
        luckBonus: 0.18,
        scrapBonus: 0.3,
        perkText: 'Pulls scrap +18% Loot Luck',
      },
      2: {
        damage: 22,
        fireRate: 1.8,
        range: 340,
        magnetRange: 270,
        luckBonus: 0.32,
        scrapBonus: 0.55,
        perkText: 'Wide lane pull +32% Loot Luck',
      },
      3: {
        damage: 34,
        fireRate: 2.2,
        range: 400,
        magnetRange: 380,
        luckBonus: 0.5,
        scrapBonus: 0.9,
        perkText: 'OVERDRIVE: Full-highway pull +50% Luck',
      },
    },
  },
};

export const WINGMAN_IDS: WingmanId[] = ['vanguard_bruiser', 'breacher_mech', 'heavy_gunner'];
export const DRONE_IDS: DroneId[] = [
  'gate_hacker',
  'lockon_sniper',
  'tesla_sentinel',
  'magnet_scrap_bot',
];

export const PASSIVE_AUGMENTS: PassiveAugment[] = [
  {
    id: 'overcrit_optics',
    title: 'Neon Overcrit Optics',
    description: 'Push crit chance past 100% to trigger screen-shaking Solar Overcrits.',
    rarity: 'legendary',
    stats: ['+35% CRIT CHANCE', '+45% CRIT DMG'],
  },
  {
    id: 'twin_capacitor',
    title: 'Twin-Linked Capacitors',
    description: 'Hero and Veteran Troopers fire an additional projectile per volley.',
    rarity: 'legendary',
    stats: ['+1 MULTISHOT', '+15% FIRE RATE'],
  },
  {
    id: 'synth_drop_pod',
    title: 'Orbital Trooper Pod',
    description: 'Deploy immediate reinforcements and restore Hero Shield to full.',
    rarity: 'rare',
    stats: ['+8 TROOPERS', 'FULL HERO SHIELD'],
  },
  {
    id: 'squad_overclock',
    title: 'Pack Sync Overclock',
    description: 'Supercharge Trooper Pack and Wingman firing cycles.',
    rarity: 'epic',
    stats: ['+35% SQUAD ROF', '+20% DAMAGE'],
  },
  {
    id: 'vault_buster_core',
    title: 'Vault-Buster Matrix',
    description: 'Massive bonus damage against Armored Crates, Vaults, and Sector Bosses.',
    rarity: 'epic',
    stats: ['+55% VAULT DMG', '+35% GATE FLIP'],
  },
  {
    id: 'aegis_hull',
    title: 'Outrun Aegis Chassis',
    description: 'Reinforce Hero survivability and immediately repair armor.',
    rarity: 'rare',
    stats: ['+45 MAX SHIELD', '+35 HERO HP'],
  },
  {
    id: 'pierce_rail_mod',
    title: 'Hyper-Velocity Slugs',
    description: 'All Hero projectiles pierce additional targets with higher base damage.',
    rarity: 'epic',
    stats: ['+2 PIERCE', '+25% DAMAGE'],
  },
  {
    id: 'lucky_salvager',
    title: 'Black-Market Scanner',
    description: 'Higher rarity rolls from crates and juicier Run Scrap salvage.',
    rarity: 'rare',
    stats: ['+35% LOOT LUCK', '+40% SCRAP GAIN'],
  },
  {
    id: 'voltage_magnet_core',
    title: 'Voltage Magnet Core',
    description: 'Garage-unlocked magnetic coil that pulls scrap wide and accelerates fire rate.',
    rarity: 'epic',
    stats: ['+140 MAGNET RANGE', '+22% FIRE RATE'],
    garageUnlock: true,
  },
  {
    id: 'prism_crit_amp',
    title: 'Prism Crit Amplifier',
    description: 'Garage-unlocked optical lens pushing crit spikes deeper into Overcrit range.',
    rarity: 'legendary',
    stats: ['+25% CRIT CHANCE', '+65% CRIT DMG'],
    garageUnlock: true,
  },
];

export const BOSS_RELICS = [
  {
    id: 'barracks_uplink',
    title: 'Barracks Drop-Uplink',
    description: 'Deploy deeper every node with a larger Base Trooper Pack and faster squad volleys.',
    rarity: 'legendary' as const,
    stats: ['+2 BASE TROOPERS', '+15% SQUAD ROF'],
  },
  {
    id: 'overdrive_relay',
    title: 'Overdrive Sync Relay',
    description: 'Force-upgrades every equipped Wingman & Drone by +1 Level (up to Lv.3) and boosts damage.',
    rarity: 'legendary' as const,
    stats: ['+1 LV ALL SLOTS', '+20% DAMAGE'],
  },
  {
    id: 'aegis_reactor',
    title: 'Aegis Pulse Reactor',
    description: 'Reinforces Hero shields massively, accelerates shield regen, and restores Hero hull.',
    rarity: 'legendary' as const,
    stats: ['+35% MAX SHIELD', '+50% SHD REGEN', '+35% HP HEAL'],
  },
  {
    id: 'overcrit_engine',
    title: 'Boss Overcrit Engine',
    description: 'Pushes Crit Chance deeper past 100% and escalates Overcrit multiplier to 2.0×.',
    rarity: 'legendary' as const,
    stats: ['+25% CRIT CHANCE', '+60% CRIT DMG', '2.0× OVERCRIT'],
  },
  {
    id: 'hyper_ammo_forge',
    title: 'Hyper-Ammo Forge',
    description: 'Fires an extra projectile per Hero volley with bonus pierce and rapid cycling.',
    rarity: 'legendary' as const,
    stats: ['+1 MULTISHOT', '+1 PIERCE', '+20% FIRE RATE'],
  },
  {
    id: 'syndicate_vault_key',
    title: 'Syndicate Vault Key',
    description: 'Cracks the black-market economy wide open with Luck, Scrap scaling, and instant Scrap.',
    rarity: 'legendary' as const,
    stats: ['+30% LOOT LUCK', '+50% SCRAP GAIN', '+120 SCRAP'],
  },
];
