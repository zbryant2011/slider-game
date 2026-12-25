import type { CareerHistoryState, CampaignRunState } from '../types';

export type ContractCategory = 'elemental' | 'combat' | 'glitched' | 'campaign';

export interface ContractConfig {
  id: string;
  title: string;
  category: ContractCategory;
  description: string;
  target: number;
  coreReward: number;
  unlocksItemId?: string;
  unlockLabel?: string;
  color: string;
}

export interface ContractEvalInput {
  history: CareerHistoryState;
  runnerAct3Victories: string[];
  highestHeatCleared: number;
  liveCampaign?: CampaignRunState | null;
}

export interface ContractProgress {
  current: number;
  target: number;
  completed: boolean;
}

export const MILESTONE_CONTRACTS: ContractConfig[] = [
  // --- Elemental Mastery (4) ---
  {
    id: 'sub_zero_drift',
    title: 'Sub-Zero Drift',
    category: 'elemental',
    description: 'Trigger 10 Superconduct combos (Cryo + Shock).',
    target: 10,
    coreReward: 40,
    unlocksItemId: 'combo_overdrive',
    unlockLabel: 'Combo Overdrive Augment',
    color: '#7df9ff',
  },
  {
    id: 'thermite_run',
    title: 'Thermite Run',
    category: 'elemental',
    description: 'Trigger 10 Meltdown combos (Plasma + Corrosive).',
    target: 10,
    coreReward: 40,
    unlocksItemId: 'barrel_alchemist',
    unlockLabel: 'Barrel Alchemist Augment',
    color: '#d9ff00',
  },
  {
    id: 'thermal_shock',
    title: 'Thermal Shock',
    category: 'elemental',
    description: 'Trigger 10 Thermal Shatter combos (Cryo + Plasma).',
    target: 10,
    coreReward: 40,
    unlocksItemId: 'shatter_shield_matrix',
    unlockLabel: 'Shatter-Shield Matrix Augment',
    color: '#ffb86c',
  },
  {
    id: 'corrosive_storm',
    title: 'Corrosive Storm',
    category: 'elemental',
    description: 'Trigger 10 Acid Arc combos (Shock + Corrosive).',
    target: 10,
    coreReward: 40,
    unlocksItemId: 'elemental_catalyst',
    unlockLabel: 'Elemental Catalyst Relic',
    color: '#4ade80',
  },

  // --- Build & Combat Feats (5) ---
  {
    id: 'overcrit_millionaire',
    title: 'Overcrit Millionaire',
    category: 'combat',
    description: 'Land a single Crit or Overcrit of 1,000+ damage.',
    target: 1000,
    coreReward: 45,
    color: '#fde047',
  },
  {
    id: 'pack_commander',
    title: 'Pack Commander',
    category: 'combat',
    description: 'Reach 30+ Active Troopers during a combat node.',
    target: 30,
    coreReward: 40,
    color: '#22c55e',
  },
  {
    id: 'gate_flipper',
    title: 'Gate Flipper',
    category: 'combat',
    description: 'Flip 25 red gates green in a single run.',
    target: 25,
    coreReward: 40,
    color: '#22d3ee',
  },
  {
    id: 'vault_breaker',
    title: 'Vault Breaker',
    category: 'combat',
    description: 'Crack 8 Vault Crates in a single run.',
    target: 8,
    coreReward: 45,
    color: '#fb923c',
  },
  {
    id: 'speeder_hunter',
    title: 'Speeder Hunter',
    category: 'combat',
    description: 'Destroy 3 Outrun Loot-Speeders lifetime.',
    target: 3,
    coreReward: 50,
    color: '#ff7b00',
  },

  // --- Glitched & Risk Feats (3) ---
  {
    id: 'embrace_the_glitch',
    title: 'Embrace the Glitch',
    category: 'glitched',
    description: 'Clear an Act Boss while wielding a Glitched weapon.',
    target: 1,
    coreReward: 60,
    unlocksItemId: 'glitch_augment_pack',
    unlockLabel: 'Glitched Augment Pack',
    color: '#ff1e56',
  },
  {
    id: 'high_stakes',
    title: 'High Stakes',
    category: 'glitched',
    description: 'Clear an Elite Convoy while below 35% Hero HP.',
    target: 1,
    coreReward: 55,
    color: '#f43f8e',
  },
  {
    id: 'pure_greed',
    title: 'Pure Greed',
    category: 'glitched',
    description: 'Spend 600+ Scrap at Chop Shops in a single run.',
    target: 600,
    coreReward: 55,
    color: '#fbbf24',
  },

  // --- Campaign & Heat Feats (6) ---
  {
    id: 'skyway_cleared',
    title: 'Skyway Cleared',
    category: 'campaign',
    description: 'Defeat the Act 1 Boss (Outrun War-Rig Mk-IV).',
    target: 1,
    coreReward: 45,
    unlocksItemId: 'swarm_command_relay',
    unlockLabel: 'Swarm Command Relay Relic',
    color: '#22d3ee',
  },
  {
    id: 'orbit_broken',
    title: 'Orbit Broken',
    category: 'campaign',
    description: 'Defeat the Act 2 Boss (Aegis Orbital Carrier).',
    target: 2,
    coreReward: 60,
    unlocksItemId: 'dyson_battery',
    unlockLabel: 'Dyson Battery Relic',
    color: '#38bdf8',
  },
  {
    id: 'sovereign_slayer',
    title: 'Sovereign Slayer',
    category: 'campaign',
    description: 'Defeat HELIOS-ZERO at the end of Act 3.',
    target: 3,
    coreReward: 90,
    unlocksItemId: 'glitch_crown',
    unlockLabel: 'Overdrive Heat + Glitch Crown Relic',
    color: '#fbbf24',
  },
  {
    id: 'endless_voyager',
    title: 'Endless Voyager',
    category: 'campaign',
    description: 'Reach Act 5 in Endless Overdrive.',
    target: 5,
    coreReward: 75,
    color: '#c084fc',
  },
  {
    id: 'arsenal_master',
    title: 'Arsenal Master',
    category: 'campaign',
    description: 'Win Act 3 with 3 different Starting Runners.',
    target: 3,
    coreReward: 85,
    color: '#e879f9',
  },
  {
    id: 'solar_crown',
    title: 'Solar Crown',
    category: 'campaign',
    description: 'Clear Act 3 at Overdrive Heat 10 (H10).',
    target: 10,
    coreReward: 150,
    color: '#fde047',
  },
];

export function getContractProgress(
  contractId: string,
  ctx: ContractEvalInput,
  alreadyCompleted = false
): ContractProgress {
  const cfg = MILESTONE_CONTRACTS.find((c) => c.id === contractId);
  const target = cfg?.target ?? 1;
  if (alreadyCompleted) return { current: target, target, completed: true };

  const lt = ctx.history.lifetime;
  const lc = ctx.liveCampaign;
  let current = 0;

  switch (contractId) {
    case 'sub_zero_drift':
      current = lt.combosByType.superconduct ?? 0;
      break;
    case 'thermite_run':
      current = lt.combosByType.meltdown ?? 0;
      break;
    case 'thermal_shock':
      current = lt.combosByType.thermal_shatter ?? 0;
      break;
    case 'corrosive_storm':
      current = lt.combosByType.acid_arc ?? 0;
      break;
    case 'overcrit_millionaire':
      current = Math.max(lt.allTimeHighestCrit, lc?.totals.highestCrit ?? 0);
      break;
    case 'pack_commander':
      current = Math.max(lt.allTimeMaxTroopers, lc?.totals.maxTroopers ?? 0);
      break;
    case 'gate_flipper':
      current = Math.max(lt.bestRunGatesFlipped, lc?.totals.gatesFlipped ?? 0);
      break;
    case 'vault_breaker':
      current = Math.max(lt.bestRunVaultsCracked, lc?.totals.vaultsCracked ?? 0);
      break;
    case 'speeder_hunter':
      current = lt.totalSpeedersKilled;
      break;
    case 'embrace_the_glitch':
      current = lt.hasGlitchedActWin ? 1 : 0;
      break;
    case 'high_stakes':
      current = lt.hasLowHpEliteClear ? 1 : 0;
      break;
    case 'pure_greed':
      current = Math.max(lt.bestRunScrapSpentAtShop, lc?.totals.scrapSpentAtShop ?? 0);
      break;
    case 'skyway_cleared':
      current = lt.highestAct >= 2 || ctx.history.codex.bosses.includes('war_rig') ? 1 : 0;
      break;
    case 'orbit_broken':
      current =
        lt.highestAct >= 3 || ctx.history.codex.bosses.includes('aegis_carrier') ? 2 : lt.highestAct >= 2 ? 1 : 0;
      break;
    case 'sovereign_slayer':
      current =
        ctx.history.codex.bosses.includes('helios_zero') || lt.victories > 0
          ? 3
          : Math.min(2, lt.highestAct - 1);
      break;
    case 'endless_voyager':
      current = Math.max(lt.highestAct, lc?.sector ?? 1);
      break;
    case 'arsenal_master':
      current = ctx.runnerAct3Victories.length;
      break;
    case 'solar_crown':
      current = ctx.highestHeatCleared;
      break;
  }

  const clamped = Math.max(0, Math.min(target, Math.floor(current)));
  return { current: clamped, target, completed: current >= target };
}
