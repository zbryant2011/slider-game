import { getActConfig } from './acts';
import type { CombatNodeKind, EnemyKind, EnemyTier, GateKind, Rarity } from '../types';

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
    baseHp: 28,
    baseShieldHp: 0,
    speedY: 88,
    radius: 17,
    trooperDamage: 1,
    heroDamage: 7,
    scrapReward: 0,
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
    heroDamage: 14,
    scrapReward: 8,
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
    heroDamage: 16,
    scrapReward: 4,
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
    heroDamage: 16,
    scrapReward: 7,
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
    scrapReward: 30,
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
    heroDamage: 22,
    scrapReward: 28,
    score: 420,
    primaryColor: '#e11d48',
    accentColor: '#fbbf24',
  },
  shield_pylon_drone: {
    kind: 'shield_pylon_drone',
    name: 'Shield Pylon Drone',
    baseHp: 62,
    baseShieldHp: 45,
    speedY: 46,
    radius: 20,
    trooperDamage: 1,
    heroDamage: 10,
    scrapReward: 8,
    score: 140,
    primaryColor: '#0ea5e9',
    accentColor: '#5eead4',
  },
  solar_prism_turret: {
    kind: 'solar_prism_turret',
    name: 'Solar Prism Turret',
    baseHp: 112,
    baseShieldHp: 35,
    speedY: 64,
    radius: 22,
    trooperDamage: 2,
    heroDamage: 17,
    scrapReward: 10,
    score: 165,
    primaryColor: '#f59e0b',
    accentColor: '#fde047',
  },
  vault_guardian_mech: {
    kind: 'vault_guardian_mech',
    name: 'Vault Guardian Mech',
    baseHp: 185,
    baseShieldHp: 120,
    speedY: 48,
    radius: 30,
    trooperDamage: 3,
    heroDamage: 18,
    scrapReward: 16,
    score: 240,
    primaryColor: '#d97706',
    accentColor: '#e879f9',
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

export interface GateStageProfile {
  trooperStartMin: number;
  trooperStartMax: number;
  multStartMin: number;
  multStartMax: number;
  statStartMin: number;
  statStartMax: number;
  chargeMult: number;
  maxActiveGates: number;
  gateWaveCooldown: number;
  singleGateFiller: boolean;
}

/**
 * Scales Flip-Gate starting penalties, flip speed, and active gate caps by enemy level.
 * Early runs (Lv.1-2) start neutral/positive with low congestion so Lv.1 guns can engage cleanly.
 */
export function getGateStageProfile(enemyLevel: number): GateStageProfile {
  const lv = Math.max(1, Math.round(enemyLevel));
  if (lv <= 2) {
    return {
      trooperStartMin: 0,
      trooperStartMax: 1,
      multStartMin: 0,
      multStartMax: 0,
      statStartMin: 0,
      statStartMax: 5,
      chargeMult: 0.78,
      maxActiveGates: 2,
      gateWaveCooldown: 7.2,
      singleGateFiller: true,
    };
  }
  if (lv <= 4) {
    return {
      trooperStartMin: -1,
      trooperStartMax: 0,
      multStartMin: -1,
      multStartMax: 0,
      statStartMin: -5,
      statStartMax: 0,
      chargeMult: 0.86,
      maxActiveGates: 2,
      gateWaveCooldown: 6.4,
      singleGateFiller: true,
    };
  }
  if (lv <= 7) {
    return {
      trooperStartMin: -2,
      trooperStartMax: -1,
      multStartMin: -2,
      multStartMax: -1,
      statStartMin: -5,
      statStartMax: -5,
      chargeMult: 0.94,
      maxActiveGates: 3,
      gateWaveCooldown: 5.5,
      singleGateFiller: false,
    };
  }
  return {
    trooperStartMin: lv >= 12 ? -4 : -3,
    trooperStartMax: -2,
    multStartMin: -3,
    multStartMax: -2,
    statStartMin: -10,
    statStartMax: -5,
    chargeMult: 1.0,
    maxActiveGates: 3,
    gateWaveCooldown: 4.8,
    singleGateFiller: false,
  };
}

export const GATE_TEMPLATES: Record<GateKind, GateTemplate> = {
  troopers: {
    kind: 'troopers',
    startMin: -4,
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
    startMin: -10,
    startMax: -5,
    step: 5,
    maxValue: 15,
    dpsChargeSeconds: 0.42,
  },
  damage: {
    kind: 'damage',
    startMin: -10,
    startMax: -5,
    step: 5,
    maxValue: 15,
    dpsChargeSeconds: 0.44,
  },
  crit_chance: {
    kind: 'crit_chance',
    startMin: -10,
    startMax: 0,
    step: 5,
    maxValue: 15,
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

/** Smooth enemy HP / pressure scaling across Depth 1..8 and Acts 2+ / Endless. */
export function getDepthDifficultyScale(depth: number, sector: number): number {
  const d = Math.max(1, Math.min(8, Math.round(depth)));
  const s = Math.max(1, Math.round(sector));
  return Number(((0.82 + (d - 1) * 0.16) * Math.pow(1.42, s - 1)).toFixed(2));
}

/** Builds a node-tailored encounter timeline for Highway Clash, Elite Convoy, Vault Heist, or Boss Interchange. */
export function buildNodeEncounter(
  kind: CombatNodeKind,
  depth: number,
  sector: number
): NodeEncounterProfile {
  const d = Math.max(1, Math.min(8, Math.round(depth)));
  const s = Math.max(1, Math.round(sector));
  const actInfo = getActConfig(s);
  const actTag = actInfo.shortTag;
  const diff = getDepthDifficultyScale(d, s);

  switch (kind) {
    case 'elite_convoy':
      return {
        kind,
        title: `${actTag} D${d} · ELITE CONVOY`,
        durationSeconds: 64,
        hasBoss: false,
        hasMiniBoss: true,
        difficultyMult: Number((diff * 1.18).toFixed(2)),
        fillerIntervalBase: 5.8,
        clearScrapBonus: 55 + d * 10,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${actTag} D${d} · ELITE CONVOY`,
            bannerText: '☠ ELITE CONVOY',
            bannerSubtext: 'ARMORED ESCORTS · MINI-BOSS INBOUND',
            minRarity: 'uncommon',
            difficultyScale: diff * 1.05,
          },
          {
            atSeconds: 10.0,
            type: 'shielded_crate',
            phaseLabel: `${actTag} D${d} · ELITE CONVOY`,
            minRarity: 'rare',
            difficultyScale: diff * 1.12,
          },
          {
            atSeconds: 19.0,
            type: 'sniper_lane_pressure',
            phaseLabel: `${actTag} D${d} · ELITE CONVOY`,
            difficultyScale: diff * 1.18,
          },
          {
            atSeconds: 28.0,
            type: 'barrel_ambush',
            phaseLabel: `${actTag} D${d} · ELITE CONVOY`,
            difficultyScale: diff * 1.22,
          },
          {
            atSeconds: 36.0,
            type: 'escalation_gauntlet',
            phaseLabel: `${actTag} D${d} · ELITE CONVOY`,
            minRarity: 'rare',
            difficultyScale: diff * 1.26,
          },
          {
            atSeconds: 45.0,
            type: 'mini_boss_wave',
            phaseLabel: `${actTag} D${d} · ENFORCER INTERCEPT`,
            bannerText: '⚠ ENFORCER DREADNOUGHT',
            bannerSubtext: 'DESTROY FOR ELITE REWARD DRAFT',
            difficultyScale: diff * 1.32,
          },
          {
            atSeconds: 56.0,
            type: 'swarm_and_gate',
            phaseLabel: `${actTag} D${d} · FINAL ESCORT`,
            difficultyScale: diff * 1.25,
          },
        ],
      };

    case 'vault_heist':
      return {
        kind,
        title: `${actTag} D${d} · VAULT HEIST (2× SCRAP)`,
        durationSeconds: 36,
        hasBoss: false,
        hasMiniBoss: false,
        difficultyMult: Number((diff * 0.88).toFixed(2)),
        fillerIntervalBase: 6.8,
        clearScrapBonus: 70 + d * 14,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${actTag} D${d} · VAULT FEVER (2× SCRAP)`,
            bannerText: '💎 VAULT HEIST // 2× SCRAP',
            bannerSubtext: 'GOLD GATES · DUAL SPEEDERS · CRACK VAULTS',
            minRarity: 'rare',
            difficultyScale: diff * 0.85,
          },
          {
            atSeconds: 7.0,
            type: 'loot_speeder',
            phaseLabel: `${actTag} D${d} · FIRST SPEEDER!`,
            bannerText: '⚡ GOLD CONVOY SPEEDER!',
            bannerSubtext: 'MELT IT FOR 2× SCRAP + HIGH-LEVEL LOOT!',
            minRarity: 'rare',
            difficultyScale: diff * 0.9,
          },
          {
            atSeconds: 15.0,
            type: 'vault_heist',
            phaseLabel: `${actTag} D${d} · VAULT BREACH`,
            minRarity: 'rare',
            difficultyScale: diff * 0.92,
          },
          {
            atSeconds: 22.0,
            type: 'loot_speeder',
            phaseLabel: `${actTag} D${d} · TWIN SPEEDER RUSH!`,
            bannerText: '⚡⚡ GOLD RUSH SPEEDER #2!',
            bannerSubtext: 'GUARDIAN ESCORT · JACKPOT LOOT FOUNTAIN!',
            minRarity: 'epic',
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 29.0,
            type: 'vault_heist',
            phaseLabel: `${actTag} D${d} · FINAL JACKPOT VAULT`,
            minRarity: 'epic',
            difficultyScale: diff * 0.98,
          },
        ],
      };

    case 'boss_interchange':
      return {
        kind,
        title: `${actTag} · BOSS INTERCHANGE`,
        durationSeconds: 16,
        hasBoss: true,
        hasMiniBoss: false,
        difficultyMult: Number((diff * 1.15).toFixed(2)),
        fillerIntervalBase: 7.0,
        clearScrapBonus: 180 + s * 90,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${actTag} · BOSS APPROACH`,
            bannerText: `⚠ ACT ${s} INTERCHANGE`,
            bannerSubtext: `POWER UP — ${actInfo.config.bossShortName} INBOUND IN 14S`,
            minRarity: 'rare',
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 8.0,
            type: 'fork_choice',
            phaseLabel: `${actTag} · BOSS APPROACH`,
            difficultyScale: diff * 1.0,
          },
          {
            atSeconds: 15.0,
            type: 'sector_boss',
            phaseLabel: `${actTag} · ${actInfo.config.bossShortName}`,
            bannerText: `⚠ ACT ${s} BOSS: ${actInfo.config.bossShortName}`,
            bannerSubtext: actInfo.config.bossSubtitle,
            difficultyScale: diff * 1.25,
          },
        ],
      };

    case 'highway_clash':
    default:
      return {
        kind: 'highway_clash',
        title: `${actTag} D${d} · HIGHWAY CLASH`,
        durationSeconds: 56,
        hasBoss: false,
        hasMiniBoss: false,
        difficultyMult: diff,
        fillerIntervalBase: 6.2,
        clearScrapBonus: 25 + d * 6,
        timeline: [
          {
            atSeconds: 1.0,
            type: 'opening_gate_crate',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            bannerText: `ACT ${s} · ${actInfo.config.name.toUpperCase()}`,
            bannerSubtext: 'SLIDE · FLIP RED GATES GREEN · CRACK CRATES',
            minRarity: 'uncommon',
            difficultyScale: diff * 0.9,
          },
          {
            atSeconds: 9.0,
            type: 'swarm_and_gate',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 0.95,
          },
          {
            atSeconds: 17.0,
            type: 'barrel_ambush',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.0,
          },
          {
            atSeconds: 25.0,
            type: 'fork_choice',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.04,
          },
          {
            atSeconds: 33.0,
            type: 'shielded_crate',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            minRarity: 'rare',
            difficultyScale: diff * 1.08,
          },
          {
            atSeconds: 42.0,
            type: d >= 4 ? 'multiplier_gamble' : 'sniper_lane_pressure',
            phaseLabel: `${actTag} D${d} · HIGHWAY CLASH`,
            difficultyScale: diff * 1.12,
          },
          {
            atSeconds: 49.0,
            type: 'vault_heist',
            phaseLabel: `${actTag} D${d} · FINAL STRETCH`,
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
  crateChance: 0.45,
  /** Reduced Overclock chance for Epic crates so Epic→Legendary promotions stay rare. */
  epicCrateChance: 0.08,
  /** Team DPS-seconds needed to push an unlocked green Flip-Gate from 0% → 100% Overclock. */
  gateChargeSeconds: 0.85,
  /** Fraction of crate maxHp needed to push a cracked Armored Crate from 0% → 100% Overclock. */
  crateChargeRatio: 0.52,
  /** Strict single-tier (+1 max) reward upgrade granted on reaching 100% Overclock. */
  gateBonus: {
    troopers: 3,
    troopers_mult: 4,
    fire_rate: 8,
    damage: 8,
    crit_chance: 8,
  } as Record<GateKind, number>,
};

// ==================== ENEMY LEVELS, DETERMINISTIC SCALING & DENSITY ====================

export interface ScaledEnemyStats {
  hp: number;
  shieldHp: number;
  speedY: number;
  trooperDamage: number;
  heroDamage: number;
  scrapReward: number;
}

export interface WaveDensityProfile {
  level: number;
  runnersPerWave: number;
  maxActiveEnemies: number;
  fillerInterval: number;
  dualLaneChance: number;
  tripleLaneChance: number;
  picketChance: number;
  picketCount: number;
  overchargedChance: number;
  extraBruisers: number;
  bombBotChance: number;
  minBoardFloor: number;
}

/** Explicit Enemy Level derived from act/sector, depth (1..8), node kind, and optional wave offset. */
export function getEnemyLevel(
  depth: number,
  sector: number,
  nodeKind: CombatNodeKind,
  offset = 0
): number {
  const s = Math.max(1, Math.round(sector));
  const d = Math.max(1, Math.min(8, Math.round(depth)));
  const base = (s - 1) * 8 + d;
  const nodeOffset =
    nodeKind === 'vault_heist'
      ? -1
      : nodeKind === 'elite_convoy' || nodeKind === 'boss_interchange'
        ? 1
        : 0;
  return Math.max(1, base + nodeOffset + offset);
}

/** Visual silhouette/threat tier from Enemy Level. */
export function getEnemyTier(level: number): EnemyTier {
  if (level <= 4) return 'standard';
  if (level <= 10) return 'armored';
  if (level <= 17) return 'overcharged';
  return 'apex';
}

/**
 * Smooth 4-phase level multiplier across the 3-Act Campaign + Endless:
 * - Lv.1–4 (earlySteps): rateS1
 * - Lv.5–8 (lateSteps): (rateS1 + rateS2) / 2
 * - Lv.9–16 (act2Steps): rateS2
 * - Lv.17+ (act3PlusSteps): min(rateS2, 1.085) so Act 3 & Endless never turn spongy
 */
export function getEnemyLevelHpMult(level: number, rateS1: number, rateS2: number): number {
  const lv = Math.max(1, level);
  const earlySteps = Math.min(3, Math.max(0, lv - 1));
  const lateSteps = Math.min(4, Math.max(0, lv - 4));
  const act2Steps = Math.min(8, Math.max(0, lv - 8));
  const act3PlusSteps = Math.max(0, lv - 16);
  const midRate = (rateS1 + rateS2) / 2;
  const act2Rate = rateS2 * 1.035;
  const act3Rate = Math.min(rateS2 * 1.045, 1.16);
  return (
    Math.pow(rateS1, earlySteps) *
    Math.pow(midRate, lateSteps) *
    Math.pow(act2Rate, act2Steps) *
    Math.pow(act3Rate, act3PlusSteps)
  );
}

/** Deterministic anti-meat-shield enemy stats (zero hidden teamDps rubber-banding). */
export function getEnemyStatsForLevel(
  kind: EnemyKind,
  level: number,
  isEliteVariant = false
): ScaledEnemyStats {
  const cfg = ENEMY_CONFIGS[kind];
  const lv = Math.max(1, Math.round(level));
  let hpBase = cfg.baseHp;
  let shieldBase = cfg.baseShieldHp;
  let hpRateS1 = 1.28;
  let hpRateS2 = 1.13;

  switch (kind) {
    case 'swarm_runner':
      hpBase = 28;
      hpRateS1 = 1.16;
      hpRateS2 = 1.1;
      break;
    case 'bomb_bot':
      hpBase = 42;
      hpRateS1 = 1.16;
      hpRateS2 = 1.1;
      break;
    case 'lane_sniper':
      hpBase = 74;
      hpRateS1 = 1.22;
      hpRateS2 = 1.11;
      break;
    case 'barrier_bruiser':
      hpBase = 115;
      shieldBase = 75;
      hpRateS1 = 1.24;
      hpRateS2 = 1.11;
      break;
    case 'shield_pylon_drone':
      hpBase = 62;
      shieldBase = 45;
      hpRateS1 = 1.2;
      hpRateS2 = 1.1;
      break;
    case 'solar_prism_turret':
      hpBase = 112;
      shieldBase = 35;
      hpRateS1 = 1.22;
      hpRateS2 = 1.1;
      break;
    case 'vault_guardian_mech':
      hpBase = 185;
      shieldBase = 120;
      hpRateS1 = 1.24;
      hpRateS2 = 1.11;
      break;
    case 'mini_boss':
      hpBase = 1700;
      shieldBase = 420;
      hpRateS1 = 1.24;
      hpRateS2 = 1.11;
      break;
    case 'loot_speeder':
      hpBase = 520;
      shieldBase = 0;
      hpRateS1 = 1.24;
      hpRateS2 = 1.11;
      break;
  }

  const hpMult = getEnemyLevelHpMult(lv, hpRateS1, hpRateS2);
  const eliteMult = isEliteVariant ? 1.65 : 1.0;
  const act1SpeedBonus = Math.min(7, lv - 1) * 0.022;
  const act2SpeedBonus = Math.min(8, Math.max(0, lv - 8)) * 0.038;
  const act3SpeedBonus = Math.max(0, lv - 16) * 0.042;
  const speedScale = Math.min(1.88, 1 + act1SpeedBonus + act2SpeedBonus + act3SpeedBonus);
  const heroDmgScale = 1 + Math.min(0.85, (lv - 1) * 0.038);
  const scrapScale = 1 + Math.min(0.9, (lv - 1) * 0.055);

  return {
    hp: Math.round(hpBase * hpMult * eliteMult),
    shieldHp: Math.round(shieldBase * hpMult * (isEliteVariant ? 1.3 : 1)),
    speedY: cfg.speedY * speedScale,
    trooperDamage: cfg.trooperDamage + (lv >= 11 && cfg.trooperDamage >= 2 ? 1 : 0),
    heroDamage: Math.round(cfg.heroDamage * heroDmgScale),
    scrapReward: Math.round(cfg.scrapReward * scrapScale) + (isEliteVariant ? 4 : 0),
  };
}

/** Smooth target DPS baseline for hybrid Gate/Crate scaling and Boss HP tuning. */
export function getExpectedDepthDps(depth: number, sector: number): number {
  const s = Math.max(1, Math.round(sector));
  const d = Math.max(1, Math.min(8, Math.round(depth)));
  const lv = (s - 1) * 8 + d;
  return Math.round(240 * getEnemyLevelHpMult(lv, 1.22, 1.11));
}

/**
 * Dynamic hybrid Act Boss HP/shield split:
 * baseline fight time (40s A1 / 44s A2 / 48s A3) scaled sublinearly by (liveDps / baseDps)^exp
 * with steeper Act 2/3 multipliers so late bosses showcase all phases & unique moves.
 */
export function getSectorBossHpForSector(
  sector: number,
  liveTeamDps?: number
): {
  totalHp: number;
  hullHp: number;
  turretHp: number;
  armorHp: number;
  coreHp: number;
  shieldHp: number;
  laserDamage: number;
  level: number;
} {
  const s = Math.max(1, Math.round(sector));
  const actInfo = getActConfig(s);
  const targetSeconds =
    actInfo.config.bossKind === 'helios_zero'
      ? 48
      : actInfo.config.bossKind === 'aegis_carrier'
        ? 44
        : 40;
  const baseDps = getExpectedDepthDps(8, s);
  const ratio =
    liveTeamDps && liveTeamDps > 0 ? Math.max(1, liveTeamDps / Math.max(1, baseDps)) : 1;
  const exp = s === 1 ? 0.68 : 0.78;
  const actBossMult = s === 1 ? 1.05 : s === 2 ? 1.48 : 1.9 * Math.pow(1.18, Math.max(0, s - 3));
  const totalHp = Math.round(baseDps * targetSeconds * Math.pow(ratio, exp) * actBossMult);
  const hullHp = Math.round(totalHp * 0.38);
  const turretHp = Math.round(totalHp * 0.12);
  const armorHp = Math.round(totalHp * 0.16);
  const coreHp = Math.max(1, totalHp - hullHp - turretHp * 2 - armorHp);
  const shieldHp = actInfo.config.bossKind === 'aegis_carrier' ? Math.round(totalHp * 0.24) : 0;
  return {
    totalHp,
    hullHp,
    turretHp,
    armorHp,
    coreHp,
    shieldHp,
    laserDamage: Math.round(24 * (1 + (s - 1) * 0.28)),
    level: s * 8,
  };
}

/** Density-first wave cadence, active enemy cap, and multi-lane surge scaling by level. */
export function getWaveDensityProfile(
  depth: number,
  sector: number,
  nodeKind: CombatNodeKind,
  heatDensityMult = 1
): WaveDensityProfile {
  const lv = getEnemyLevel(depth, sector, nodeKind);
  const runnerSlope = lv <= 8 ? 1.8 : lv <= 16 ? 2.45 : 3.05;
  const baseRunners = (7 + (lv - 1) * runnerSlope) * heatDensityMult;
  const nodeRunnerMult =
    nodeKind === 'vault_heist' ? 0.72 : nodeKind === 'elite_convoy' ? 1.22 : 1.0;
  const runnersPerWave = Math.min(78, Math.max(5, Math.round(baseRunners * nodeRunnerMult)));
  const maxActiveEnemies = Math.min(165, Math.round((36 + (lv - 1) * 6.0) * heatDensityMult));
  const baseInterval =
    lv <= 8
      ? Math.max(2.1, 3.45 - (lv - 1) * 0.14)
      : lv <= 16
        ? Math.max(1.2, 2.25 - (lv - 8) * 0.13)
        : Math.max(0.85, 1.2 - (lv - 16) * 0.045);
  const fillerInterval = Number(
    Math.max(
      0.85,
      (baseInterval + (nodeKind === 'vault_heist' ? 0.55 : nodeKind === 'elite_convoy' ? -0.2 : 0)) /
        Math.sqrt(heatDensityMult)
    ).toFixed(2)
  );
  // Keep early runs concentrated in the dedicated Horde lane so enemies don't scatter across power-up lanes
  const dualLaneChance =
    lv <= 4 ? 0 : lv <= 8 ? 0.25 : lv <= 14 ? 0.62 : 0.82;
  const tripleLaneChance = lv < 10 ? 0 : lv < 16 ? 0.3 : 0.55;
  const picketChance = 0;
  const picketCount = lv <= 4 ? 0 : lv <= 8 ? 3 : lv <= 14 ? 5 : 7;
  const overchargedChance = lv < 4 ? 0 : Math.min(0.48, (lv - 3) * 0.04);
  const extraBruisers = lv < 4 ? 0 : lv < 9 ? 1 : lv < 15 ? 2 : lv < 20 ? 3 : 4;
  const bombBotChance = Math.min(0.55, 0.12 + (lv - 1) * 0.025);
  const minBoardFloor = Math.min(48, Math.round((7 + (lv - 1) * 1.8) * heatDensityMult));

  return {
    level: lv,
    runnersPerWave,
    maxActiveEnemies,
    fillerInterval,
    dualLaneChance,
    tripleLaneChance,
    picketChance,
    picketCount,
    overchargedChance,
    extraBruisers,
    bombBotChance,
    minBoardFloor,
  };
}
