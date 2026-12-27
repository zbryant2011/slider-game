import type { DroneId, ElementId, PassiveAugment, WingmanId } from '../types';

export interface WingmanConfig {
  id: WingmanId;
  name: string;
  shortName: string;
  role: string;
  innateElement: ElementId | null;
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
    role: 'Cryo Scatter + Knockback',
    innateElement: 'cryo',
    color: '#f472b6',
    overdriveColor: '#ff2bd6',
    description: 'Flanking Cryo scatter blasts that chill and shove oncoming hordes back.',
    levelStats: {
      1: {
        damage: 7.5,
        fireRate: 1.6,
        pellets: 4,
        spreadRad: 0.3,
        knockback: 46,
        blastRadius: 0,
        vaultMult: 1.0,
        gateMult: 1.0,
        perkText: '4-pellet Cryo knockback scatter',
      },
      2: {
        damage: 9.5,
        fireRate: 2.0,
        pellets: 5,
        spreadRad: 0.34,
        knockback: 62,
        blastRadius: 0,
        vaultMult: 1.05,
        gateMult: 1.0,
        perkText: '5-pellet Cryo heavy shove',
      },
      3: {
        damage: 10.5,
        fireRate: 2.3,
        pellets: 7,
        spreadRad: 0.4,
        knockback: 82,
        blastRadius: 24,
        vaultMult: 1.15,
        gateMult: 1.0,
        perkText: 'OVERDRIVE: 7-pellet Cryo shockwave',
      },
    },
  },
  breacher_mech: {
    id: 'breacher_mech',
    name: 'Breacher Mech',
    shortName: 'BREACHER',
    role: 'Corrosive Armor Missiles',
    innateElement: 'corrosive',
    color: '#fb923c',
    overdriveColor: '#ff7b00',
    description: 'Fires Corrosive micro-missiles prioritizing Vault Crates & heavies.',
    levelStats: {
      1: {
        damage: 34,
        fireRate: 1.3,
        pellets: 1,
        spreadRad: 0.04,
        knockback: 12,
        blastRadius: 42,
        vaultMult: 1.75,
        gateMult: 0.9,
        perkText: '+75% Vault & Corrosive shred',
      },
      2: {
        damage: 31,
        fireRate: 1.5,
        pellets: 2,
        spreadRad: 0.1,
        knockback: 16,
        blastRadius: 50,
        vaultMult: 2.0,
        gateMult: 0.95,
        perkText: 'Twin homing Corrosive missiles',
      },
      3: {
        damage: 32,
        fireRate: 1.75,
        pellets: 3,
        spreadRad: 0.14,
        knockback: 22,
        blastRadius: 62,
        vaultMult: 2.25,
        gateMult: 1.0,
        perkText: 'OVERDRIVE: Triple Vault-shred salvo',
      },
    },
  },
  heavy_gunner: {
    id: 'heavy_gunner',
    name: 'Heavy Gunner',
    shortName: 'GUNNER',
    role: 'Plasma Gate Shredder',
    innateElement: 'plasma',
    color: '#38bdf8',
    overdriveColor: '#00f0ff',
    description: 'Sustained Plasma stream that burns targets and rapidly flips gates.',
    levelStats: {
      1: {
        damage: 7.8,
        fireRate: 6.2,
        pellets: 1,
        spreadRad: 0.07,
        knockback: 0,
        blastRadius: 0,
        vaultMult: 1.0,
        gateMult: 1.55,
        perkText: '+55% Gate shred & Plasma Burn',
      },
      2: {
        damage: 12.5,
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
        damage: 9.2,
        fireRate: 9.2,
        pellets: 2,
        spreadRad: 0.08,
        knockback: 4,
        blastRadius: 0,
        vaultMult: 1.15,
        gateMult: 2.25,
        perkText: 'OVERDRIVE: Twin Plasma hyper-stream',
      },
    },
  },
};

export interface DroneConfig {
  id: DroneId;
  name: string;
  shortName: string;
  role: string;
  innateElement: ElementId | 'hero' | null;
  elementHint: string;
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
    innateElement: 'shock',
    elementHint: '⚡ Shock chip',
    color: '#22c55e',
    overdriveColor: '#00ff88',
    description: 'Hovers above Hero, auto-zaps Flip-Gates, and Shock-chips nearby threats.',
    levelStats: {
      1: {
        damage: 22,
        fireRate: 2.1,
        range: 430,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: '22% gate step hack from any lane',
      },
      2: {
        damage: 32,
        fireRate: 2.7,
        range: 490,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: '32% gate step hack & longer reach',
      },
      3: {
        damage: 45,
        fireRate: 3.4,
        range: 560,
        magnetRange: 0,
        luckBonus: 0.08,
        scrapBonus: 0,
        perkText: 'OVERDRIVE: Dual-lane % gate hack',
      },
    },
  },
  lockon_sniper: {
    id: 'lockon_sniper',
    name: 'Lock-On Sniper Drone',
    shortName: 'SNIPER',
    role: 'Priority Vault & Boss Lock',
    innateElement: 'hero',
    elementHint: 'Inherits Hero (+⚡ Lv.2+)',
    color: '#a855f7',
    overdriveColor: '#e879f9',
    description: 'Auto-targets Vaults, Elites, and Bosses using Hero element (+Shock Lv.2+).',
    levelStats: {
      1: {
        damage: 29,
        fireRate: 0.95,
        range: 520,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Guaranteed Crit on Vaults & Bosses',
      },
      2: {
        damage: 41,
        fireRate: 1.2,
        range: 580,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Armor-pierce rail + Shock pairing',
      },
      3: {
        damage: 46,
        fireRate: 1.45,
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
    role: 'Shock Perimeter Zaps',
    innateElement: 'shock',
    elementHint: '⚡ Shock',
    color: '#06b6d4',
    overdriveColor: '#67e8f9',
    description: 'Shock-zaps enemies near your squad to overload threats and protect Troopers.',
    levelStats: {
      1: {
        damage: 18,
        fireRate: 2.5,
        range: 175,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Defensive perimeter arc zaps',
      },
      2: {
        damage: 17,
        fireRate: 3.1,
        range: 205,
        magnetRange: 0,
        luckBonus: 0,
        scrapBonus: 0,
        perkText: 'Chains to 2 close threats',
      },
      3: {
        damage: 17,
        fireRate: 3.8,
        range: 235,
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
    innateElement: 'corrosive',
    elementHint: '☣ Corr ping Lv.2+',
    color: '#facc15',
    overdriveColor: '#ffea00',
    description: 'Pulls scrap across lanes, boosts Loot Luck, and pings Corrosive at Lv.2+.',
    levelStats: {
      1: {
        damage: 16,
        fireRate: 1.5,
        range: 280,
        magnetRange: 190,
        luckBonus: 0.15,
        scrapBonus: 0.25,
        perkText: 'Pulls scrap +15% Loot Luck',
      },
      2: {
        damage: 25,
        fireRate: 1.9,
        range: 340,
        magnetRange: 270,
        luckBonus: 0.28,
        scrapBonus: 0.45,
        perkText: 'Wide pull +28% Luck + Corr ping',
      },
      3: {
        damage: 37,
        fireRate: 2.3,
        range: 400,
        magnetRange: 380,
        luckBonus: 0.42,
        scrapBonus: 0.75,
        perkText: 'OVERDRIVE: Full-highway pull +42% Luck',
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
    stats: ['+25% CRIT CHANCE', '+35% CRIT DMG'],
  },
  {
    id: 'twin_capacitor',
    title: 'Twin-Linked Capacitors',
    description: 'Hero and Veteran Troopers fire an additional projectile per volley.',
    rarity: 'legendary',
    stats: ['+1 MULTISHOT', '+10% FIRE RATE'],
  },
  {
    id: 'synth_drop_pod',
    title: 'Orbital Trooper Pod',
    description: 'Permanently expands Base Trooper Pack, deploys reinforcements, and restores Hero Shield.',
    rarity: 'rare',
    stats: ['+2 BASE TROOPERS', '+6 TROOPERS / FULL SHD'],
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
    stats: ['+20% CRIT CHANCE', '+45% CRIT DMG'],
    garageUnlock: true,
  },
  // --- Phase 3 Reactive Passive Augments (+12 -> 22 standard total) ---
  {
    id: 'gate_surge_cap',
    title: 'Gate-Surge Capacitor',
    description: 'Flipping any gate green fires +40% Fire Rate surge for 3.5s & shoves nearby mobs back.',
    rarity: 'rare',
    reactive: true,
    armoryUnlockId: 'tactical_surge_pack',
    stats: ['GATE FLIP: +40% ROF 3.5s', 'PUSH SHOCKWAVE'],
  },
  {
    id: 'overclock_dynamo',
    title: 'Overclock Dynamo',
    description: 'Pushing any Gate or Crate to OVERCLOCKED drops +25 Scrap and restores +20 Shield.',
    rarity: 'epic',
    reactive: true,
    stats: ['OVERCLOCK: +25 SCRAP', '+20 HERO SHIELD'],
  },
  {
    id: 'shatter_shield_matrix',
    title: 'Shatter-Shield Matrix',
    description: 'Triggering any Elemental Combo or Ice Shatter regenerates +12% Max Shield (1.2s ICD).',
    rarity: 'rare',
    reactive: true,
    contractUnlockId: 'thermal_shock',
    stats: ['COMBO/SHATTER: +12% SHD', '1.2s ICD'],
  },
  {
    id: 'veteran_rally_banner',
    title: 'Veteran Rally Banner',
    description: 'Condensing a Veteran Trooper triggers a 4s Rally Aura (+25% Squad ROF, +15% Crit, +5 HP).',
    rarity: 'epic',
    reactive: true,
    armoryUnlockId: 'tactical_surge_pack',
    stats: ['VET: +25% SQUAD ROF 4s', '+15% CRIT / +5 HP'],
  },
  {
    id: 'combo_overdrive',
    title: 'Combo Overdrive',
    description: 'Every Elemental Combo grants +6% damage for the rest of the node (max 10x = +60%).',
    rarity: 'legendary',
    reactive: true,
    contractUnlockId: 'sub_zero_drift',
    stats: ['COMBO: +6% DMG (NODE)', 'STACKS TO +60%'],
  },
  {
    id: 'crit_chain_injector',
    title: 'Crit-Chain Injector',
    description: 'Overcrits (>100%) splash 100% status buildup of your Hero element onto 2 nearby foes.',
    rarity: 'epic',
    reactive: true,
    armoryUnlockId: 'overdrive_optics_pack',
    stats: ['OVERCRIT: STATUS SPLASH', '2 FOES · 120px'],
  },
  {
    id: 'barrel_alchemist',
    title: 'Barrel Alchemist',
    description: '+50% Elemental Barrel chance, +35% blast radius, and detonations grant +8 Scrap.',
    rarity: 'uncommon',
    reactive: true,
    contractUnlockId: 'thermite_run',
    stats: ['+50% ELEM BARRELS', '+35% RADIUS / +8 SCRAP'],
  },
  {
    id: 'bounty_hunter_optics',
    title: 'Bounty Hunter Optics',
    description: 'Defeating an Elite, Mini-Boss, or Loot-Speeder grants permanent +4% Crit Damage.',
    rarity: 'rare',
    reactive: true,
    armoryUnlockId: 'overdrive_optics_pack',
    stats: ['ELITE/SPEEDER KILL', '+4% CRIT DMG (RUN)'],
  },
  {
    id: 'trooper_elem_sync',
    title: 'Trooper Elemental Sync',
    description: 'Every 4th volley from Veteran Troopers inherits your Hero Weapon active element!',
    rarity: 'legendary',
    reactive: true,
    armoryUnlockId: 'overdrive_optics_pack',
    stats: ['4TH VET VOLLEY', 'INHERITS HERO ELEM'],
  },
  {
    id: 'scrap_interest_engine',
    title: 'Scrap Interest Engine',
    description: 'Clearing a combat node grants +15% interest on unspent Run Scrap (capped at +65).',
    rarity: 'rare',
    reactive: true,
    armoryUnlockId: 'tactical_surge_pack',
    stats: ['NODE CLEAR: +15% SCRAP', 'CAP +65 / NODE'],
  },
  {
    id: 'executioner_protocol',
    title: 'Executioner Protocol',
    description: 'Deals +45% damage to enemies below 35% HP and cracked Vault Crates below 40% HP.',
    rarity: 'epic',
    reactive: true,
    stats: ['+45% EXEC (<35% HP)', 'CRATES <40% HP'],
  },
  {
    id: 'kinetic_salvage_loop',
    title: 'Kinetic Salvage Loop',
    description: 'Every lane Auto-Scrap pickup restores +10 Shield and grants +18% ROF for 2.5s.',
    rarity: 'uncommon',
    reactive: true,
    stats: ['AUTO-SCRAP: +10 SHD', '+18% ROF (2.5s)'],
  },
];

export const BOSS_RELICS = [
  {
    id: 'barracks_uplink',
    title: 'Barracks Drop-Uplink',
    description: 'Deploy a full assault platoon every node with +4 Base Troopers and +30% squad fire rate.',
    rarity: 'legendary' as const,
    stats: ['+4 BASE TROOPERS', '+30% SQUAD ROF'],
  },
  {
    id: 'overdrive_relay',
    title: 'Overdrive Sync Relay',
    description: 'Force-upgrades every equipped Wingman & Drone by +1 Level (up to Lv.3) and supercharges Hero output.',
    rarity: 'legendary' as const,
    stats: ['+1 LV ALL SLOTS', '+35% DAMAGE', '+15% FIRE RATE'],
  },
  {
    id: 'aegis_reactor',
    title: 'Aegis Pulse Reactor',
    description: 'Massively reinforces Hero hull & shields, accelerates shield regen, and fully restores Hero HP.',
    rarity: 'legendary' as const,
    stats: ['+60% MAX SHIELD', '+75% SHD REGEN', 'FULL HP + 40 MAX HP'],
  },
  {
    id: 'overcrit_engine',
    title: 'Boss Overcrit Engine',
    description: 'Pushes Crit Chance deep past 100% and escalates Solar Overcrit multiplier to 2.0×.',
    rarity: 'legendary' as const,
    stats: ['+35% CRIT CHANCE', '+70% CRIT DMG', '2.0× OVERCRIT'],
  },
  {
    id: 'hyper_ammo_forge',
    title: 'Hyper-Ammo Forge',
    description: 'Unleashes two extra projectiles per Hero volley with heavy armor pierce and rapid cycling.',
    rarity: 'legendary' as const,
    stats: ['+2 MULTISHOT', '+2 PIERCE', '+30% FIRE RATE'],
  },
  {
    id: 'syndicate_vault_key',
    title: 'Syndicate Vault Key',
    description: 'Cracks the black-market economy wide open with massive Luck, Scrap scaling, and an instant war chest.',
    rarity: 'legendary' as const,
    stats: ['+50% LOOT LUCK', '+80% SCRAP GAIN', '+250 SCRAP'],
  },
  // --- Phase 3 Expanded Boss Relics (+6 -> 12 total) ---
  {
    id: 'prismatic_core',
    title: 'Prismatic Core',
    description: 'Hero hits apply a random secondary element (55% chance) on primed foes with +50% Combo DMG & +20% DMG.',
    rarity: 'legendary' as const,
    armoryUnlockId: 'solar_relic_schematics',
    stats: ['55% 2ND ELEM (PRIMED)', '+50% COMBO DMG', '+20% DAMAGE'],
  },
  {
    id: 'dyson_battery',
    title: 'Dyson Battery',
    description: 'Every 8s during combat, unleash an automatic Solar Lane Sweep across the center lane plus +25% DMG.',
    rarity: 'legendary' as const,
    contractUnlockId: 'orbit_broken',
    stats: ['8s SOLAR SWEEP', '+25% DAMAGE', 'PLASMA + SHOCK'],
  },
  {
    id: 'glitch_crown',
    title: 'Glitch Crown',
    description: '+1 free Glitch slot in Chop Shops, +40% DMG, +15% Crit, and negates Glitched HP/Shield penalties!',
    rarity: 'legendary' as const,
    contractUnlockId: 'sovereign_slayer',
    stats: ['FREE GLITCH SLOT', '+40% DMG / +15% CRIT', 'NO CURSE HP/SHD'],
  },
  {
    id: 'swarm_command_relay',
    title: 'Swarm Command Relay',
    description: '+4 Base Starting Troopers, +20% Squad ROF, and tightens Veteran condensation ratio from 10 → 7!',
    rarity: 'legendary' as const,
    contractUnlockId: 'skyway_cleared',
    stats: ['+4 BASE TROOPERS', 'VET RATIO 10 → 7', '+20% SQUAD ROF'],
  },
  {
    id: 'elemental_catalyst',
    title: 'Elemental Catalyst',
    description: '+75% status duration, +2 max Burn/Corrosive stacks, +50% Combo AoE radius, and +25% Combo DMG.',
    rarity: 'legendary' as const,
    contractUnlockId: 'corrosive_storm',
    stats: ['+75% STATUS DUR', '+2 MAX STACK / +50% AOE', '+25% COMBO DMG'],
  },
  {
    id: 'high_roller_beacon',
    title: 'High-Roller Beacon',
    description: 'All future Synth-Terminal Drafts offer 4 choices, plus +60% Scrap gain, +30% Luck, and +20% DMG.',
    rarity: 'legendary' as const,
    armoryUnlockId: 'solar_relic_schematics',
    stats: ['4-CARD DRAFTS', '+60% SCRAP / +30% LUCK', '+20% DAMAGE'],
  },
];
