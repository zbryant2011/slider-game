import type { GlitchQuirkId, GlitchQuirkMeta, PassiveAugment } from '../types';

export const GLITCH_COLOR = '#ff1e56';
export const GLITCH_ACCENT_CYAN = '#00f0ff';

export const GLITCH_QUIRK_IDS: GlitchQuirkId[] = [
  'sine_wave_overdrive',
  'glass_overclock',
  'blood_siphon_cap',
  'volatile_chamber',
  'ricochet_virus',
  'scrap_fueled_core',
  'hyper_recoil_loop',
  'trooper_overfeed',
];

export const GLITCH_QUIRKS: Record<GlitchQuirkId, GlitchQuirkMeta> = {
  sine_wave_overdrive: {
    id: 'sine_wave_overdrive',
    name: 'Sine-Wave Overdrive',
    shortBadge: 'SINE-WAVE',
    upside: '+2 Multishot & +25% Fire Rate',
    curse: 'Shots weave sideways in a rhythmic sine wave',
    label: '+2 Multi, +25% ROF · Weaves sideways',
  },
  glass_overclock: {
    id: 'glass_overclock',
    name: 'Glass Overclock',
    shortBadge: 'GLASS OC',
    upside: '+65% Damage & +20% Crit Chance',
    curse: '-25% Max Shield while equipped',
    label: '+65% DMG, +20% Crit · -25% Max SHD',
  },
  blood_siphon_cap: {
    id: 'blood_siphon_cap',
    name: 'Blood Siphon Capacitor',
    shortBadge: 'SIPHON',
    upside: '+45% Crit DMG · 4% kill heal (+2 HP)',
    curse: 'Every 8s firing drains 2 HP (stops at 1)',
    label: '+45% Crit DMG, kill heal · HP drain/8s',
  },
  volatile_chamber: {
    id: 'volatile_chamber',
    name: 'Volatile Chamber',
    shortBadge: 'VOLATILE',
    upside: '+50% Blast Radius · all hits splash (35%)',
    curse: '±8° spread jitter & wide barrel pops',
    label: 'All hits splash +50% · ±8° recoil',
  },
  ricochet_virus: {
    id: 'ricochet_virus',
    name: 'Ricochet Virus',
    shortBadge: 'VIRUS BANK',
    upside: '+2 Guardrail Bounces & +20% bounce DMG',
    curse: '-10% raw DMG before first bounce/pierce',
    label: '+2 Bounces (+20%) · -10% pre-bounce',
  },
  scrap_fueled_core: {
    id: 'scrap_fueled_core',
    name: 'Scrap-Fueled Core',
    shortBadge: 'SCRAP CORE',
    upside: '+1% DMG per 10 Scrap (max +60%)',
    curse: '-50% passive Auto-Scrap salvage value',
    label: '+1% DMG/10 Scrap · -50% auto-scrap',
  },
  hyper_recoil_loop: {
    id: 'hyper_recoil_loop',
    name: 'Hyper-Recoil Loop',
    shortBadge: 'HYPER-REC',
    upside: '+55% Fire Rate & +20% Gate Flip',
    curse: 'Every 4th volley nudges Hero X ±14px',
    label: '+55% ROF, +20% Gate · Drift kick',
  },
  trooper_overfeed: {
    id: 'trooper_overfeed',
    name: 'Trooper Overfeed',
    shortBadge: 'OVERFEED',
    upside: '+40% Trooper & Wingman Fire Rate',
    curse: '-15% personal Hero weapon base damage',
    label: '+40% Squad ROF · -15% Hero DMG',
  },
};

export const GLITCH_AUGMENTS: PassiveAugment[] = [
  {
    id: 'corrupted_gate_protocol',
    title: 'Corrupted Gate Protocol',
    description:
      'Flip-Gates start 1 step worse, but flipping one green grants +18 Scrap and +50% Overclock bonus.',
    rarity: 'glitched',
    isGlitched: true,
    contractUnlockId: 'embrace_the_glitch',
    stats: ['GATES +18 SCRAP / ×1.5 OC', 'GATES START -1 STEP'],
  },
  {
    id: 'overload_greed',
    title: 'Overload Greed',
    description: '+60% Loot Luck & +50% Scrap Gain, but non-boss enemies spawn with +15% HP.',
    rarity: 'glitched',
    isGlitched: true,
    contractUnlockId: 'embrace_the_glitch',
    stats: ['+60% LUCK / +50% SCRAP', '+15% ENEMY HP'],
  },
  {
    id: 'phantom_squad',
    title: 'Phantom Squad',
    description: 'Spawn +3 extra Troopers every node start, but incoming Trooper loss is +1.',
    rarity: 'glitched',
    isGlitched: true,
    contractUnlockId: 'embrace_the_glitch',
    stats: ['+3 BASE TROOPERS', '+1 COLLISION LOSS'],
  },
  {
    id: 'chromatic_instability',
    title: 'Chromatic Instability',
    description:
      'Hero hits have a 20% chance to fire a random second element (self-combo!), at -12% Crit Chance.',
    rarity: 'glitched',
    isGlitched: true,
    armoryUnlockId: 'glitch_vault_license',
    stats: ['20% 2ND ELEMENT HIT', '-12% CRIT CHANCE'],
  },
  {
    id: 'feedback_siphon',
    title: 'Feedback Siphon',
    description:
      'Taking Hero HP damage emits a 220px Shock blast & +40% ROF for 4s. Caps Max Shield at -20%.',
    rarity: 'glitched',
    isGlitched: true,
    armoryUnlockId: 'glitch_vault_license',
    stats: ['HP HIT: SHOCK NOVA +40% ROF', '-20% MAX SHIELD'],
  },
  {
    id: 'cursed_vault_key',
    title: 'Cursed Vault Key',
    description:
      'Armored & Vault Crates spawn with +25% HP, but cracking one drops +1 golden orb & +35% rarity shift.',
    rarity: 'glitched',
    isGlitched: true,
    contractUnlockId: 'embrace_the_glitch',
    stats: ['+1 ORB / +35% LUCK', '+25% CRATE HP'],
  },
];

export const GLITCH_DROP_ODDS = {
  act2Wildcard: 0.03,
  act3PlusWildcard: 0.07,
  corruptedOverclockChance: 0.1,
} as const;
