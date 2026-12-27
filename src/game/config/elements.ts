import type { ComboId, ElementId, ElementMeta, EnemyStatusState, Rarity } from '../types';

export const ELEMENT_IDS: readonly ElementId[] = ['cryo', 'shock', 'plasma', 'corrosive'];

export const ELEMENT_META: Record<ElementId, ElementMeta> = {
  cryo: {
    id: 'cryo',
    label: 'CRYO',
    shortLabel: 'CRYO',
    icon: '❄',
    color: '#93e5ff',
    glowColor: '#e0f7ff',
    tintRgba: 'rgba(147, 229, 255, 0.24)',
  },
  shock: {
    id: 'shock',
    label: 'SHOCK',
    shortLabel: 'SHOCK',
    icon: '⚡',
    color: '#c084fc',
    glowColor: '#fef08a',
    tintRgba: 'rgba(192, 132, 252, 0.26)',
  },
  plasma: {
    id: 'plasma',
    label: 'PLASMA',
    shortLabel: 'PLASMA',
    icon: '🔥',
    color: '#ff4d2e',
    glowColor: '#fde047',
    tintRgba: 'rgba(255, 77, 46, 0.26)',
  },
  corrosive: {
    id: 'corrosive',
    label: 'CORROSIVE',
    shortLabel: 'CORR',
    icon: '☣',
    color: '#84ff2e',
    glowColor: '#d9f99d',
    tintRgba: 'rgba(132, 255, 46, 0.24)',
  },
};

export const ELEMENT_STATUS_CONFIG = {
  cryo: {
    slowPct: 0.35,
    bossSlowPct: 0.2,
    duration: 3.2,
    brittleShatterDmgRatio: 0.45,
    brittleRadius: 52,
    brittleIcd: 1.8,
  },
  shock: {
    shieldMult: 1.55,
    overloadedCritAdd: 0.15,
    chainDmgRatio: 0.28,
    chainMaxTargets: 2,
    chainRadius: 110,
    chainIcd: 0.35,
    duration: 3.0,
  },
  plasma: {
    burnDpsRatio: 0.22,
    maxStacks: 5,
    duration: 3.6,
    dotRollupInterval: 0.45,
    emberPopRatio: 0.3,
    emberPopRadius: 44,
  },
  corrosive: {
    vulnPerStack: 0.1,
    maxStacks: 3,
    armorCrateMult: 1.3,
    duration: 4.5,
  },
} as const;

export interface ComboConfigEntry {
  id: ComboId;
  pair: [ElementId, ElementId];
  color: string;
  label: string;
  radius?: number;
  burstMult?: number;
  shieldShredPct?: number;
  critDmgVulnAdd?: number;
  vulnDuration?: number;
  poolDuration?: number;
  poolRadius?: number;
  knockbackPx?: number;
  chainTargets?: number;
  chainRange?: number;
  corrosiveStacksSpread?: number;
}

export const COMBO_CONFIG = {
  superconduct: {
    id: 'superconduct' as ComboId,
    pair: ['cryo', 'shock'] as [ElementId, ElementId],
    color: '#c4b5fd',
    label: 'SUPERCONDUCT!',
    radius: 96,
    burstMult: 1.2,
    shieldShredPct: 0.4,
    critDmgVulnAdd: 0.25,
    vulnDuration: 2.5,
  },
  meltdown: {
    id: 'meltdown' as ComboId,
    pair: ['plasma', 'corrosive'] as [ElementId, ElementId],
    color: '#d9ff00',
    label: 'MELTDOWN!',
    radius: 104,
    burstMult: 1.5,
    poolDuration: 2.2,
    poolRadius: 74,
  },
  thermal_shatter: {
    id: 'thermal_shatter' as ComboId,
    pair: ['cryo', 'plasma'] as [ElementId, ElementId],
    color: '#ffb86c',
    label: 'THERMAL SHATTER!',
    radius: 64,
    burstMult: 1.8,
    knockbackPx: 38,
  },
  acid_arc: {
    id: 'acid_arc' as ComboId,
    pair: ['shock', 'corrosive'] as [ElementId, ElementId],
    color: '#4ade80',
    label: 'ACID ARC!',
    chainTargets: 4,
    chainRange: 165,
    corrosiveStacksSpread: 2,
  },
} satisfies Record<ComboId, ComboConfigEntry>;

export const COMBO_TARGET_ICD = 0.9;
export const COMBO_BOSS_HULL_SCALE = 0.65;
export const ELEMENTAL_BARREL_CHANCE = 0.45;
export const ELEMENTAL_BARREL_RADIUS = 115;
export const KINETIC_DAMAGE_BONUS = 0.08;

export const WEAPON_ELEMENT_ROLL_ODDS: Record<Rarity, number> = {
  common: 0,
  uncommon: 0.4,
  rare: 0.65,
  epic: 0.85,
  legendary: 1.0,
  glitched: 1.0,
};

/** Resolves an order-independent elemental pair into one of the 4 Signature Combos, or null. */
export function resolveComboPair(a: ElementId, b: ElementId): ComboId | null {
  if (a === b) return null;
  if ((a === 'cryo' && b === 'shock') || (a === 'shock' && b === 'cryo')) return 'superconduct';
  if ((a === 'plasma' && b === 'corrosive') || (a === 'corrosive' && b === 'plasma')) {
    return 'meltdown';
  }
  if ((a === 'cryo' && b === 'plasma') || (a === 'plasma' && b === 'cryo')) {
    return 'thermal_shatter';
  }
  if ((a === 'shock' && b === 'corrosive') || (a === 'corrosive' && b === 'shock')) {
    return 'acid_arc';
  }
  return null;
}

export function createEmptyEnemyStatus(): EnemyStatusState {
  return {
    cryoTimer: 0,
    brittleIcd: 0,
    shockTimer: 0,
    shockChainIcd: 0,
    plasmaStacks: 0,
    plasmaTimer: 0,
    plasmaRefDmg: 0,
    burnTickTimer: 0,
    burnAccumDmg: 0,
    corrosiveStacks: 0,
    corrosiveTimer: 0,
    comboIcd: 0,
    superconductVulnTimer: 0,
    recentElements: [],
  };
}

export function createEmptyComboCounts(): Record<ComboId, number> {
  return {
    superconduct: 0,
    meltdown: 0,
    thermal_shatter: 0,
    acid_arc: 0,
  };
}
