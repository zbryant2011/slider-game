import type { BiomeId, BossKind } from '../types';

export const CAMPAIGN_TOTAL_ACTS = 3;

export interface ActPalette {
  skyTop: string;
  skyMid: string;
  skyBot: string;
  horizonGlowA: string;
  horizonGlowB: string;
  deckTop: string;
  deckMid: string;
  deckBot: string;
  gridLine: string;
  railLeft: string;
  railRight: string;
  railLeftGlow: string;
  railRightGlow: string;
  laneDivider: string;
  chevron: string;
  sunPrimary: string;
  sunSecondary: string;
  sunTertiary: string;
  accent: string;
  mapAccent: string;
  mapBgTint: string;
}

export interface ActConfig {
  biomeAct: 1 | 2 | 3;
  biomeId: BiomeId;
  name: string;
  subtitle: string;
  levelMin: number;
  levelMax: number;
  bossKind: BossKind;
  bossName: string;
  bossShortName: string;
  bossSubtitle: string;
  palette: ActPalette;
}

export const ACT_CONFIGS: Record<1 | 2 | 3, ActConfig> = {
  1: {
    biomeAct: 1,
    biomeId: 'neon_skyway',
    name: 'Neon Skyway',
    subtitle: 'Outrun Megacity',
    levelMin: 1,
    levelMax: 8,
    bossKind: 'war_rig',
    bossName: 'OUTRUN WAR-RIG MK-IV',
    bossShortName: 'WAR-RIG',
    bossSubtitle: 'Dodge Artillery, shoot Rolling Mines & evade Prow Ram',
    palette: {
      skyTop: '#09071a',
      skyMid: '#100926',
      skyBot: '#150b2e',
      horizonGlowA: 'rgba(255, 43, 214, 0.16)',
      horizonGlowB: 'rgba(124, 58, 237, 0.15)',
      deckTop: '#0c091e',
      deckMid: '#100c26',
      deckBot: '#080615',
      gridLine: 'rgba(139, 92, 246, 0.09)',
      railLeft: '#00f0ff',
      railRight: '#ff2bd6',
      railLeftGlow: 'rgba(0, 240, 255, 0.22)',
      railRightGlow: 'rgba(255, 43, 214, 0.22)',
      laneDivider: 'rgba(244, 114, 182, 0.32)',
      chevron: 'rgba(0, 240, 255, 0.065)',
      sunPrimary: '#fbbf24',
      sunSecondary: '#ff2bd6',
      sunTertiary: '#7c3aed',
      accent: '#22d3ee',
      mapAccent: '#ff2bd6',
      mapBgTint: 'rgba(255, 43, 214, 0.08)',
    },
  },
  2: {
    biomeAct: 2,
    biomeId: 'orbital_causeway',
    name: 'Orbital Causeway',
    subtitle: 'Stratospheric Rail',
    levelMin: 9,
    levelMax: 16,
    bossKind: 'aegis_carrier',
    bossName: 'AEGIS ORBITAL CARRIER',
    bossShortName: 'AEGIS CARRIER',
    bossSubtitle: 'Break Shield Pylons · Evade Dual Ion & Cascading Strikes',
    palette: {
      skyTop: '#04091b',
      skyMid: '#091834',
      skyBot: '#061126',
      horizonGlowA: 'rgba(20, 184, 166, 0.17)',
      horizonGlowB: 'rgba(56, 189, 248, 0.14)',
      deckTop: '#071225',
      deckMid: '#0b1a34',
      deckBot: '#040b18',
      gridLine: 'rgba(56, 189, 248, 0.12)',
      railLeft: '#14b8a6',
      railRight: '#38bdf8',
      railLeftGlow: 'rgba(20, 184, 166, 0.24)',
      railRightGlow: 'rgba(56, 189, 248, 0.24)',
      laneDivider: 'rgba(94, 234, 212, 0.34)',
      chevron: 'rgba(56, 189, 248, 0.085)',
      sunPrimary: '#99f6e4',
      sunSecondary: '#38bdf8',
      sunTertiary: '#1d4ed8',
      accent: '#38bdf8',
      mapAccent: '#14b8a6',
      mapBgTint: 'rgba(20, 184, 166, 0.09)',
    },
  },
  3: {
    biomeAct: 3,
    biomeId: 'solar_vault',
    name: 'The Solar Vault',
    subtitle: 'Dyson Horizon',
    levelMin: 17,
    levelMax: 24,
    bossKind: 'helios_zero',
    bossName: 'HELIOS-ZERO: THE VAULT SOVEREIGN',
    bossShortName: 'HELIOS-ZERO',
    bossSubtitle: 'Weave Crossing Prism Rays, Solar Orbs & Singularity Surge',
    palette: {
      skyTop: '#140724',
      skyMid: '#240e2d',
      skyBot: '#1a0d1c',
      horizonGlowA: 'rgba(251, 191, 36, 0.18)',
      horizonGlowB: 'rgba(192, 132, 252, 0.16)',
      deckTop: '#0c0818',
      deckMid: '#120c22',
      deckBot: '#090612',
      gridLine: 'rgba(251, 191, 36, 0.1)',
      railLeft: '#fbbf24',
      railRight: '#c084fc',
      railLeftGlow: 'rgba(251, 191, 36, 0.24)',
      railRightGlow: 'rgba(192, 132, 252, 0.24)',
      laneDivider: 'rgba(251, 191, 36, 0.34)',
      chevron: 'rgba(251, 191, 36, 0.08)',
      sunPrimary: '#fde047',
      sunSecondary: '#f59e0b',
      sunTertiary: '#c084fc',
      accent: '#fbbf24',
      mapAccent: '#fbbf24',
      mapBgTint: 'rgba(251, 191, 36, 0.09)',
    },
  },
};

export interface ResolvedActInfo {
  act: number;
  biomeAct: 1 | 2 | 3;
  isEndless: boolean;
  config: ActConfig;
  displayTitle: string;
  shortTag: string;
}

export function getActConfig(actNumber: number): ResolvedActInfo {
  const act = Math.max(1, Math.round(actNumber));
  const biomeAct = (((act - 1) % 3) + 1) as 1 | 2 | 3;
  const config = ACT_CONFIGS[biomeAct];
  const isEndless = act > CAMPAIGN_TOTAL_ACTS;
  const displayTitle = isEndless
    ? `ACT ${act} · ENDLESS ${config.name.toUpperCase()}`
    : `ACT ${act} · ${config.name.toUpperCase()}`;
  const shortTag = isEndless ? `A${act} OD` : `A${act}`;

  return {
    act,
    biomeAct,
    isEndless,
    config,
    displayTitle,
    shortTag,
  };
}
