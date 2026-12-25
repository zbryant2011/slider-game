import type { EnemyKind, GateKind, Rarity } from '../types';

export interface EnemyArchetypeConfig {
  kind: EnemyKind;
  name: string;
  baseHp: number;
  baseShieldHp: number;
  speedY: number;
  radius: number;
  trooperDamage: number;
  heroDamage: number;
  scrapReward: number;
  score: number;
  primaryColor: string;
  accentColor: string;
}

export const ENEMY_CONFIGS: Record<EnemyKind, EnemyArchetypeConfig> = {
  swarm_runner: {
    kind: 'swarm_runner',
    name: 'Swarm Runner',
    baseHp: 34,
    baseShieldHp: 0,
    speedY: 142,
    radius: 17,
    trooperDamage: 1,
    heroDamage: 12,
    scrapReward: 4,
    score: 35,
    primaryColor: '#ff2e63',
    accentColor: '#ff9a3c',
  },
  barrier_bruiser: {
    kind: 'barrier_bruiser',
    name: 'Barrier Bruiser',
    baseHp: 135,
    baseShieldHp: 95,
    speedY: 78,
    radius: 27,
    trooperDamage: 3,
    heroDamage: 24,
    scrapReward: 16,
    score: 120,
    primaryColor: '#7c3aed',
    accentColor: '#38bdf8',
  },
  bomb_bot: {
    kind: 'bomb_bot',
    name: 'Bomb-Bot',
    baseHp: 46,
    baseShieldHp: 0,
    speedY: 126,
    radius: 20,
    trooperDamage: 3,
    heroDamage: 26,
    scrapReward: 8,
    score: 65,
    primaryColor: '#f97316',
    accentColor: '#facc15',
  },
  lane_sniper: {
    kind: 'lane_sniper',
    name: 'Lane Sniper',
    baseHp: 90,
    baseShieldHp: 0,
    speedY: 112,
    radius: 22,
    trooperDamage: 2,
    heroDamage: 22,
    scrapReward: 14,
    score: 110,
    primaryColor: '#ec4899',
    accentColor: '#fdf4ff',
  },
  loot_speeder: {
    kind: 'loot_speeder',
    name: 'Outrun Loot-Speeder',
    baseHp: 220,
    baseShieldHp: 0,
    speedY: 18,
    radius: 28,
    trooperDamage: 0,
    heroDamage: 0,
    scrapReward: 65,
    score: 450,
    primaryColor: '#ff7b00',
    accentColor: '#00f0ff',
  },
  mini_boss: {
    kind: 'mini_boss',
    name: 'Enforcer Dreadnought',
    baseHp: 620,
    baseShieldHp: 160,
    speedY: 46,
    radius: 38,
    trooperDamage: 5,
    heroDamage: 34,
    scrapReward: 55,
    score: 420,
    primaryColor: '#e11d48',
    accentColor: '#fbbf24',
  },
};

export interface GateTemplate {
  kind: GateKind;
  startMin: number;
  startMax: number;
  step: number;
  maxValue: number;
  dpsChargeSeconds: number;
}

export const GATE_TEMPLATES: Record<GateKind, GateTemplate> = {
  troopers: {
    kind: 'troopers',
    startMin: -5,
    startMax: -2,
    step: 1,
    maxValue: 8,
    dpsChargeSeconds: 0.44,
  },
  troopers_mult: {
    kind: 'troopers_mult',
    startMin: -3,
    startMax: -2,
    step: 1,
    maxValue: 2, // 2 represents x2 Troopers! (values <=0 act as trooper penalty, 1 = +2 troopers, 2 = x2 Troopers)
    dpsChargeSeconds: 0.72,
  },
  fire_rate: {
    kind: 'fire_rate',
    startMin: -15,
    startMax: -5,
    step: 5,
    maxValue: 30,
    dpsChargeSeconds: 0.42,
  },
  damage: {
    kind: 'damage',
    startMin: -15,
    startMax: -5,
    step: 5,
    maxValue: 35,
    dpsChargeSeconds: 0.44,
  },
  crit_chance: {
    kind: 'crit_chance',
    startMin: -10,
    startMax: 0,
    step: 5,
    maxValue: 35,
    dpsChargeSeconds: 0.44,
  },
};

export type TimelineEventType =
  | 'opening_gate_crate'
  | 'swarm_and_gate'
  | 'fork_choice'
  | 'barrel_ambush'
  | 'shielded_crate'
  | 'vault_heist'
  | 'sniper_lane_pressure'
  | 'mini_boss_wave'
  | 'loot_speeder'
  | 'escalation_gauntlet'
  | 'multiplier_gamble'
  | 'sector_boss';

export interface ZoneTimelineEvent {
  atSeconds: number;
  type: TimelineEventType;
  phaseLabel: string;
  bannerText?: string;
  bannerSubtext?: string;
  minRarity?: Rarity;
  difficultyScale: number;
}

/**
 * Scripted, data-driven ~3-4 minute Single-Zone Pacing Timeline (Story P1-6):
 * 1. Opening Beat (0:00 - 0:34)
 * 2. Triage & Greed (0:34 - 1:42) — includes Vault Crate & Mini-Boss Synth-Terminal Drafts
 * 3. Escalation (1:42 - 3:05) — Snipers, Bomb-Bots, high-risk negative gates, Outrun Loot-Speeder, Vault Crate
 * 4. Boss Interchange (3:05+) — Multi-Part Outrun War-Rig Sector Boss
 */
export const ZONE_1_TIMELINE: ZoneTimelineEvent[] = [
  // --- BEAT 1: OPENING BEAT ---
  {
    atSeconds: 1.0,
    type: 'opening_gate_crate',
    phaseLabel: 'BEAT 1 · NEON ON-RAMP',
    bannerText: 'SECTOR 01 // NEON SKYWAY',
    bannerSubtext: 'SLIDE · FLIP RED GATES GREEN · CRACK CRATES',
    minRarity: 'uncommon',
    difficultyScale: 0.85,
  },
  {
    atSeconds: 10.5,
    type: 'swarm_and_gate',
    phaseLabel: 'BEAT 1 · NEON ON-RAMP',
    difficultyScale: 0.95,
  },
  {
    atSeconds: 20.0,
    type: 'barrel_ambush',
    phaseLabel: 'BEAT 1 · NEON ON-RAMP',
    difficultyScale: 1.05,
  },
  {
    atSeconds: 29.0,
    type: 'fork_choice',
    phaseLabel: 'BEAT 1 · NEON ON-RAMP',
    minRarity: 'uncommon',
    difficultyScale: 1.15,
  },

  // --- BEAT 2: TRIAGE & GREED ---
  {
    atSeconds: 38.5,
    type: 'shielded_crate',
    phaseLabel: 'BEAT 2 · TRIAGE & GREED',
    bannerText: 'TRIAGE & GREED',
    bannerSubtext: 'PIERCE BARRIERS · CRACK VAULTS FOR CLASS SLOTS',
    minRarity: 'rare',
    difficultyScale: 1.25,
  },
  {
    atSeconds: 48.0,
    type: 'vault_heist',
    phaseLabel: 'BEAT 2 · TRIAGE & GREED',
    minRarity: 'rare',
    difficultyScale: 1.32,
  },
  {
    atSeconds: 59.0,
    type: 'swarm_and_gate',
    phaseLabel: 'BEAT 2 · TRIAGE & GREED',
    difficultyScale: 1.42,
  },
  {
    atSeconds: 68.5,
    type: 'sniper_lane_pressure',
    phaseLabel: 'BEAT 2 · TRIAGE & GREED',
    difficultyScale: 1.5,
  },
  {
    atSeconds: 78.5,
    type: 'fork_choice',
    phaseLabel: 'BEAT 2 · TRIAGE & GREED',
    minRarity: 'rare',
    difficultyScale: 1.6,
  },
  {
    atSeconds: 89.0,
    type: 'mini_boss_wave',
    phaseLabel: 'BEAT 2 · ENFORCER INTERCEPT',
    bannerText: '⚠ MINI-BOSS INTERCEPT',
    bannerSubtext: 'DESTROY ENFORCER FOR SYNTH-TERMINAL DRAFT',
    difficultyScale: 1.75,
  },

  // --- BEAT 3: ESCALATION ---
  {
    atSeconds: 105.0,
    type: 'multiplier_gamble',
    phaseLabel: 'BEAT 3 · OVERDRIVE ESCALATION',
    bannerText: 'OVERDRIVE ESCALATION',
    bannerSubtext: 'HIGH-RISK GATES · LANE SNIPERS · RARE LOOT',
    difficultyScale: 1.85,
  },
  {
    atSeconds: 115.5,
    type: 'loot_speeder',
    phaseLabel: 'BEAT 3 · LOOT-SPEEDER SIGHTED',
    bannerText: '⚡ OUTRUN LOOT-SPEEDER!',
    bannerSubtext: 'MELT IT BEFORE EXIT FOR A LOOT FOUNTAIN',
    minRarity: 'epic',
    difficultyScale: 1.95,
  },
  {
    atSeconds: 127.0,
    type: 'barrel_ambush',
    phaseLabel: 'BEAT 3 · OVERDRIVE ESCALATION',
    difficultyScale: 2.05,
  },
  {
    atSeconds: 136.5,
    type: 'shielded_crate',
    phaseLabel: 'BEAT 3 · OVERDRIVE ESCALATION',
    minRarity: 'epic',
    difficultyScale: 2.15,
  },
  {
    atSeconds: 147.0,
    type: 'vault_heist',
    phaseLabel: 'BEAT 3 · OVERDRIVE ESCALATION',
    minRarity: 'epic',
    difficultyScale: 2.25,
  },
  {
    atSeconds: 158.0,
    type: 'sniper_lane_pressure',
    phaseLabel: 'BEAT 3 · OVERDRIVE ESCALATION',
    difficultyScale: 2.38,
  },
  {
    atSeconds: 168.5,
    type: 'escalation_gauntlet',
    phaseLabel: 'BEAT 3 · FINAL APPROACH',
    minRarity: 'epic',
    difficultyScale: 2.5,
  },

  // --- BEAT 4: BOSS INTERCHANGE ---
  {
    atSeconds: 185.0,
    type: 'sector_boss',
    phaseLabel: 'BOSS INTERCHANGE · WAR-RIG',
    bannerText: '⚠ SECTOR BOSS: OUTRUN WAR-RIG',
    bannerSubtext: 'BREAK TURRETS & ARMOR PODS TO EXPOSE CRIT CORES',
    difficultyScale: 2.75,
  },
];

export const SECTOR_BOSS_CONFIG = {
  name: 'OUTRUN WAR-RIG MK-IV',
  targetY: 176,
  width: 264,
  height: 98,
  baseHullHp: 2200,
  turretHp: 560,
  armorPodHp: 740,
  critCoreHp: 1150,
  critCoreDamageMult: 1.75,
  laserTelegraphSeconds: 1.35,
  laserFireSeconds: 1.15,
  laserWidth: 56,
  laserDamage: 24,
  attackInterval: 4.4,
  supplyGateInterval: 9.5,
  addSpawnInterval: 6.2,
};
