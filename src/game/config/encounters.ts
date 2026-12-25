import type { CombatNodeKind, EnemyKind, GateKind, Rarity } from '../types';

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
    baseHp: 32,
    baseShieldHp: 0,
    speedY: 88,
    radius: 17,
    trooperDamage: 1,
    heroDamage: 10,
    scrapReward: 4,
    score: 35,
    primaryColor: '#ff2e63',
    accentColor: '#ff9a3c',
  },
  barrier_bruiser: {
    kind: 'barrier_bruiser',
    name: 'Barrier Bruiser',
    baseHp: 130,
    baseShieldHp: 90,
    speedY: 58,
    radius: 27,
    trooperDamage: 2,
    heroDamage: 20,
    scrapReward: 16,
    score: 120,
    primaryColor: '#7c3aed',
    accentColor: '#38bdf8',
  },
  bomb_bot: {
    kind: 'bomb_bot',
    name: 'Bomb-Bot',
    baseHp: 44,
    baseShieldHp: 0,
    speedY: 84,
    radius: 20,
    trooperDamage: 3,
    heroDamage: 24,
    scrapReward: 8,
    score: 65,
    primaryColor: '#f97316',
    accentColor: '#facc15',
  },
  lane_sniper: {
    kind: 'lane_sniper',
    name: 'Lane Sniper',
    baseHp: 88,
    baseShieldHp: 0,
    speedY: 82,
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
    speedY: 16,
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
    baseHp: 600,
    baseShieldHp: 150,
    speedY: 40,
    radius: 38,
    trooperDamage: 4,
    heroDamage: 30,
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

// ==================== PHASE 2 NODE ENCOUNTER PROFILES (P2-3) ====================

export interface NodeEncounterProfile {
  kind: CombatNodeKind;
  title: string;
  durationSeconds: number;
  hasBoss: boolean;
  hasMiniBoss: boolean;
  difficultyMult: number;
  fillerIntervalBase: number;
  clearScrapBonus: number;
  timeline: ZoneTimelineEvent[];
}

/** Smooth enemy HP / pressure scaling across Depth 1..10 and Overdrive Sectors 2+. */
export function getDepthDifficultyScale(depth: number, sector: number): number {
  const d = Math.max(1, Math.min(10, Math.round(depth)));
  const s = Math.max(1, Math.round(sector));
  return Number(((0.82 + (d - 1) * 0.16) * Math.pow(1.65, s - 1)).toFixed(2));
}

/** Builds a node-tailored encounter timeline for Highway Clash, Elite Convoy, Vault Heist, or Boss Interchange. */
export function buildNodeEncounter(
  kind: CombatNodeKind,
  depth: number,
  sector: number
): NodeEncounterProfile {
  const d = Math.max(1, Math.min(10, Math.round(depth)));
  const s = Math.max(1, Math.round(sector));
  const diff = getDepthDifficultyScale(d, s);
  const sectorTag = s >= 2 ? `S${s} OD` : `S${s}`;

  switch (kind) {
    case 'elite_convoy':
      return {
        kind,
        title: `${sectorTag} D${d} · ELITE CONVOY`,
        durationSeconds: 78,
        hasBoss: false,
        hasMiniBoss: true,
        difficultyMult: Number((diff * 1.18).toFixed(2)),
        fillerIntervalBase: 5.8,
        clearScrapBonus: 55 + d * 10,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${sectorTag} D${d} · ELITE CONVOY`,
            bannerText: '☠ ELITE CONVOY',
            bannerSubtext: 'ARMORED ESCORTS · MINI-BOSS INBOUND',
            minRarity: 'uncommon',
            difficultyScale: diff * 1.05,
          },
          {
            atSeconds: 11.0,
            type: 'shielded_crate',
            phaseLabel: `${sectorTag} D${d} · ELITE CONVOY`,
            minRarity: 'rare',
            difficultyScale: diff * 1.12,
          },
          {
            atSeconds: 22.0,
            type: 'sniper_lane_pressure',
            phaseLabel: `${sectorTag} D${d} · ELITE CONVOY`,
            difficultyScale: diff * 1.18,
          },
          {
            atSeconds: 32.0,
            type: 'barrel_ambush',
            phaseLabel: `${sectorTag} D${d} · ELITE CONVOY`,
            difficultyScale: diff * 1.22,
          },
          {
            atSeconds: 42.0,
            type: 'escalation_gauntlet',
            phaseLabel: `${sectorTag} D${d} · ELITE CONVOY`,
            minRarity: 'rare',
            difficultyScale: diff * 1.26,
          },
          {
            atSeconds: 52.0,
            type: 'mini_boss_wave',
            phaseLabel: `${sectorTag} D${d} · ENFORCER INTERCEPT`,
            bannerText: '⚠ ENFORCER DREADNOUGHT',
            bannerSubtext: 'DESTROY FOR ELITE REWARD DRAFT',
            difficultyScale: diff * 1.32,
          },
          {
            atSeconds: 66.0,
            type: 'swarm_and_gate',
            phaseLabel: `${sectorTag} D${d} · FINAL ESCORT`,
            difficultyScale: diff * 1.25,
          },
        ],
      };

    case 'vault_heist':
      return {
        kind,
        title: `${sectorTag} D${d} · VAULT HEIST`,
        durationSeconds: 46,
        hasBoss: false,
        hasMiniBoss: false,
        difficultyMult: Number((diff * 0.85).toFixed(2)),
        fillerIntervalBase: 7.5,
        clearScrapBonus: 40 + d * 8,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${sectorTag} D${d} · VAULT HEIST`,
            bannerText: '💎 VAULT HEIST',
            bannerSubtext: 'CRACK VAULTS · MELT THE LOOT-SPEEDER!',
            minRarity: 'uncommon',
            difficultyScale: diff * 0.82,
          },
          {
            atSeconds: 9.0,
            type: 'shielded_crate',
            phaseLabel: `${sectorTag} D${d} · VAULT HEIST`,
            minRarity: 'rare',
            difficultyScale: diff * 0.88,
          },
          {
            atSeconds: 17.0,
            type: 'vault_heist',
            phaseLabel: `${sectorTag} D${d} · VAULT HEIST`,
            minRarity: 'rare',
            difficultyScale: diff * 0.9,
          },
          {
            atSeconds: 25.0,
            type: 'loot_speeder',
            phaseLabel: `${sectorTag} D${d} · LOOT-SPEEDER!`,
            bannerText: '⚡ OUTRUN LOOT-SPEEDER!',
            bannerSubtext: 'MELT IT BEFORE EXIT FOR A LOOT FOUNTAIN',
            difficultyScale: diff * 0.92,
          },
          {
            atSeconds: 34.0,
            type: 'shielded_crate',
            phaseLabel: `${sectorTag} D${d} · VAULT HEIST`,
            minRarity: 'rare',
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 40.0,
            type: 'vault_heist',
            phaseLabel: `${sectorTag} D${d} · FINAL VAULT`,
            minRarity: 'rare',
            difficultyScale: diff * 0.95,
          },
        ],
      };

    case 'boss_interchange':
      return {
        kind,
        title: `${sectorTag} · BOSS INTERCHANGE`,
        durationSeconds: 20,
        hasBoss: true,
        hasMiniBoss: false,
        difficultyMult: Number((diff * 1.15).toFixed(2)),
        fillerIntervalBase: 7.0,
        clearScrapBonus: 100 + s * 60,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${sectorTag} · BOSS APPROACH`,
            bannerText: `⚠ SECTOR ${s} INTERCHANGE`,
            bannerSubtext: 'POWER UP — WAR-RIG INBOUND IN 18S',
            minRarity: 'rare',
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 9.0,
            type: 'fork_choice',
            phaseLabel: `${sectorTag} · BOSS APPROACH`,
            difficultyScale: diff * 1.0,
          },
          {
            atSeconds: 18.0,
            type: 'sector_boss',
            phaseLabel: `${sectorTag} · OUTRUN WAR-RIG`,
            bannerText: s >= 2 ? `⚠ OVERDRIVE WAR-RIG MK-${s + 3}` : '⚠ SECTOR BOSS: OUTRUN WAR-RIG',
            bannerSubtext: 'BREAK TURRETS & ARMOR PODS TO EXPOSE CRIT CORES',
            difficultyScale: diff * 1.25,
          },
        ],
      };

    case 'highway_clash':
    default:
      return {
        kind: 'highway_clash',
        title: `${sectorTag} D${d} · HIGHWAY CLASH`,
        durationSeconds: 64,
        hasBoss: false,
        hasMiniBoss: false,
        difficultyMult: diff,
        fillerIntervalBase: 6.2,
        clearScrapBonus: 25 + d * 6,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            bannerText: `SECTOR ${String(s).padStart(2, '0')} · DEPTH ${d}`,
            bannerSubtext: 'SLIDE · FLIP RED GATES GREEN · CRACK CRATES',
            minRarity: 'uncommon',
            difficultyScale: diff * 0.9,
          },
          {
            atSeconds: 10.0,
            type: 'swarm_and_gate',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 19.0,
            type: 'barrel_ambush',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.0,
          },
          {
            atSeconds: 29.0,
            type: 'fork_choice',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.04,
          },
          {
            atSeconds: 38.0,
            type: 'shielded_crate',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            minRarity: 'rare',
            difficultyScale: diff * 1.08,
          },
          {
            atSeconds: 48.0,
            type: d >= 4 ? 'multiplier_gamble' : 'sniper_lane_pressure',
            phaseLabel: `${sectorTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.12,
          },
          {
            atSeconds: 56.0,
            type: 'vault_heist',
            phaseLabel: `${sectorTag} D${d} · FINAL STRETCH`,
            difficultyScale: diff * 1.15,
          },
        ],
      };
  }
}

// ==================== SINGLE-TIER OVERCLOCK BANNERS & CRATES (P2-5) ====================

export const OVERCLOCK_CONFIG = {
  /** Fraction of Flip-Gates that expose a push-your-luck Overclock meter once flipped positive. */
  gateChance: 0.72,
  /** Fraction of Common/Uncommon/Rare Armored Crates that enter Overclock charge mode once cracked. */
  crateChance: 0.68,
  /** Reduced Overclock chance for Epic crates so Epic→Legendary promotions stay rare. */
  epicCrateChance: 0.25,
  /** Team DPS-seconds needed to push an unlocked green Flip-Gate from 0% → 100% Overclock. */
  gateChargeSeconds: 0.85,
  /** Fraction of crate maxHp needed to push a cracked Armored Crate from 0% → 100% Overclock. */
  crateChargeRatio: 0.52,
  /** Strict single-tier (+1 max) reward upgrade granted on reaching 100% Overclock. */
  gateBonus: {
    troopers: 3,
    troopers_mult: 4,
    fire_rate: 10,
    damage: 10,
    crit_chance: 10,
  } as Record<GateKind, number>,
};
