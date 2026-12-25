export const MAX_OVERDRIVE_HEAT = 10;

export interface HeatModifierEntry {
  level: number;
  code: string;
  name: string;
  effectText: string;
  coreBonusPct: number;
}

export interface ResolvedHeatEffects {
  level: number;
  coreMultiplier: number;
  enemyHpMult: number;
  shopPriceMult: number;
  hazardRateMult: number;
  barrierSpawnBonus: number;
  gateStartPenalty: number;
  overclockChargeMult: number;
  eliteHpMult: number;
  eliteLevelBonus: number;
  serviceBayRepairPct: number;
  enemySpeedMult: number;
  sniperTelegraphMult: number;
  glitchEventBonus: number;
  incomingDamageMult: number;
  bossHpMult: number;
  bossCadenceMult: number;
  enemyDensityMult: number;
  baseCritPenalty: number;
}

export const HEAT_MODIFIERS: HeatModifierEntry[] = [
  {
    level: 1,
    code: 'H1',
    name: 'Reinforced Plating',
    effectText: 'Enemy HP +12%',
    coreBonusPct: 15,
  },
  {
    level: 2,
    code: 'H2',
    name: 'Stingy Syndicate',
    effectText: 'Chop Shop prices +15%',
    coreBonusPct: 30,
  },
  {
    level: 3,
    code: 'H3',
    name: 'Hazard Corridor',
    effectText: '+25% lane hazards & Shield Barriers',
    coreBonusPct: 45,
  },
  {
    level: 4,
    code: 'H4',
    name: 'Tougher Locks',
    effectText: 'Flip-Gates start -1 step · Overclock charge +15%',
    coreBonusPct: 60,
  },
  {
    level: 5,
    code: 'H5',
    name: 'Overclocked Escorts',
    effectText: 'Elite/Mini-Boss +1 LV & +20% HP',
    coreBonusPct: 75,
  },
  {
    level: 6,
    code: 'H6',
    name: 'Thin Bulkheads',
    effectText: 'Service Bay Repair 40% → 28% Max HP',
    coreBonusPct: 90,
  },
  {
    level: 7,
    code: 'H7',
    name: 'Apex Velocity',
    effectText: 'Enemy speed +10% · Sniper telegraph -12%',
    coreBonusPct: 105,
  },
  {
    level: 8,
    code: 'H8',
    name: 'Glitch Storm',
    effectText: 'More Glitched ? events · +15% incoming Hero damage',
    coreBonusPct: 120,
  },
  {
    level: 9,
    code: 'H9',
    name: 'Sovereign Protocol',
    effectText: 'Act Bosses +25% HP & faster laser cadence',
    coreBonusPct: 135,
  },
  {
    level: 10,
    code: 'H10',
    name: 'SOLAR OVERDRIVE',
    effectText: '+15% enemy density · -10% base Crit · 2.5× Cores',
    coreBonusPct: 150,
  },
];

export function clampHeatLevel(heatLevel: number): number {
  if (!Number.isFinite(heatLevel)) return 0;
  return Math.max(0, Math.min(MAX_OVERDRIVE_HEAT, Math.round(heatLevel)));
}

export function getHeatBadgeColor(heatLevel: number): string {
  const h = clampHeatLevel(heatLevel);
  if (h <= 0) return '#94a3b8';
  if (h <= 3) return '#22d3ee';
  if (h <= 6) return '#fb923c';
  if (h <= 9) return '#ff1e56';
  return '#fde047';
}

export function getHeatEffects(heatLevel: number): ResolvedHeatEffects {
  const level = clampHeatLevel(heatLevel);
  return {
    level,
    coreMultiplier: Number((1 + level * 0.15).toFixed(2)),
    enemyHpMult: level >= 1 ? 1.12 : 1.0,
    shopPriceMult: level >= 2 ? 1.15 : 1.0,
    hazardRateMult: level >= 3 ? 1.25 : 1.0,
    barrierSpawnBonus: level >= 3 ? 0.25 : 0,
    gateStartPenalty: level >= 4 ? 1 : 0,
    overclockChargeMult: level >= 4 ? 1.15 : 1.0,
    eliteHpMult: level >= 5 ? 1.2 : 1.0,
    eliteLevelBonus: level >= 5 ? 1 : 0,
    serviceBayRepairPct: level >= 6 ? 0.28 : 0.4,
    enemySpeedMult: level >= 7 ? 1.1 : 1.0,
    sniperTelegraphMult: level >= 7 ? 0.88 : 1.0,
    glitchEventBonus: level >= 8 ? 0.25 : 0,
    incomingDamageMult: level >= 8 ? 1.15 : 1.0,
    bossHpMult: level >= 9 ? 1.25 : 1.0,
    bossCadenceMult: level >= 9 ? 0.85 : 1.0,
    enemyDensityMult: level >= 10 ? 1.15 : 1.0,
    baseCritPenalty: level >= 10 ? 0.1 : 0,
  };
}
