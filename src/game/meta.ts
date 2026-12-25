import { BALANCE } from './config/balance';
import {
  MILESTONE_CONTRACTS,
  getContractProgress,
  type ContractConfig,
} from './config/contracts';
import { getHeatEffects, clampHeatLevel } from './config/heat';
import {
  GARAGE_ARMORY_ITEMS,
  GARAGE_UPGRADES,
  STARTING_RUNNERS,
  SYNTH_CORE_RATES,
  type GarageArmoryId,
  type GarageUpgradeId,
  type StartingRunnerId,
} from './config/meta';
import { CORE_WEAPON_ARCHETYPES } from './config/weapons';
import { createStarterWeaponForArchetype, infuseWeaponElement } from './loot';
import type { CreateCampaignOptions } from './campaign';
import type { CampaignRunState, CareerHistoryState, WeaponArchetypeId } from './types';

export const STORAGE_GARAGE_PROFILE = 'lootlane_p2_garage_profile';
const GARAGE_VERSION = 1;

export interface GarageProfile {
  version: number;
  synthCores: number;
  unlockedArmory: GarageArmoryId[];
  unlockedRunners: StartingRunnerId[];
  selectedRunnerId: StartingRunnerId;
  upgrades: Record<GarageUpgradeId, number>;
  bestSector: number;
  lifetimeRuns: number;
  lifetimeNodesCleared: number;
  lifetimeBestCrit: number;
  // Phase 3 · Milestone J
  heatUnlocked: boolean;
  selectedHeat: number;
  highestHeatCleared: number;
  completedContracts: string[];
  runnerAct3Victories: StartingRunnerId[];
}

export interface SynthCoreBreakdown {
  nodesCleared: number;
  nodesCores: number;
  elitesDefeated: number;
  elitesCores: number;
  bossesDefeated: number;
  bossesCores: number;
  scrapBonusCores: number;
  extractionBonusCores: number;
  victoryBonusCores: number;
  midRunSiphonedCores: number;
  heatBonusCores: number;
  extractorBonusCores: number;
  heatLevel: number;
  totalEarned: number;
}

export function createDefaultGarageProfile(): GarageProfile {
  return {
    version: GARAGE_VERSION,
    synthCores: 0,
    unlockedArmory: [],
    unlockedRunners: ['street_runner'],
    selectedRunnerId: 'street_runner',
    upgrades: {
      reroll_chip: 0,
      shop_extra_slot: 0,
      starting_scrap: 0,
      signal_scrambler: 0,
      squad_barracks: 0,
      elemental_infuser: 0,
      black_market_pass: 0,
      draft_banish_chip: 0,
      draft_extra_card: 0,
      starter_elem_cap: 0,
      emergency_shield_cell: 0,
      core_extractor: 0,
    },
    bestSector: 1,
    lifetimeRuns: 0,
    lifetimeNodesCleared: 0,
    lifetimeBestCrit: 0,
    heatUnlocked: false,
    selectedHeat: 0,
    highestHeatCleared: 0,
    completedContracts: [],
    runnerAct3Victories: [],
  };
}

export function loadGarageProfile(): GarageProfile {
  try {
    const raw = localStorage.getItem(STORAGE_GARAGE_PROFILE);
    if (!raw) return createDefaultGarageProfile();
    const parsed = JSON.parse(raw) as Partial<GarageProfile>;
    if (!parsed || parsed.version !== GARAGE_VERSION) return createDefaultGarageProfile();
    const base = createDefaultGarageProfile();
    return {
      ...base,
      ...parsed,
      unlockedArmory: Array.isArray(parsed.unlockedArmory) ? parsed.unlockedArmory : [],
      unlockedRunners:
        Array.isArray(parsed.unlockedRunners) && parsed.unlockedRunners.length > 0
          ? parsed.unlockedRunners
          : ['street_runner'],
      upgrades: {
        ...base.upgrades,
        ...(parsed.upgrades ?? {}),
      },
      heatUnlocked: Boolean(parsed.heatUnlocked),
      selectedHeat: clampHeatLevel(parsed.selectedHeat ?? 0),
      highestHeatCleared: clampHeatLevel(parsed.highestHeatCleared ?? 0),
      completedContracts: Array.isArray(parsed.completedContracts) ? parsed.completedContracts : [],
      runnerAct3Victories: Array.isArray(parsed.runnerAct3Victories)
        ? parsed.runnerAct3Victories
        : [],
    };
  } catch {
    return createDefaultGarageProfile();
  }
}

export function saveGarageProfile(profile: GarageProfile): void {
  try {
    localStorage.setItem(STORAGE_GARAGE_PROFILE, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetGarageProfile(): GarageProfile {
  const fresh = createDefaultGarageProfile();
  saveGarageProfile(fresh);
  return fresh;
}

export function calculateSynthCorePayout(
  campaign: CampaignRunState,
  profile?: GarageProfile
): SynthCoreBreakdown {
  const nodesCleared = campaign.totals.nodesCleared;
  const elitesDefeated = campaign.totals.elitesDefeated;
  const bossesDefeated = campaign.totals.bossesDefeated;
  const nodesCores = nodesCleared * SYNTH_CORE_RATES.perNodeCleared;
  const elitesCores = elitesDefeated * SYNTH_CORE_RATES.perElite;
  const bossesCores = bossesDefeated * SYNTH_CORE_RATES.perBoss;
  const scrapBonusCores = Math.floor(campaign.totals.scrapEarned / 100) * SYNTH_CORE_RATES.per100Scrap;
  const extractionBonusCores = campaign.status === 'extracted' ? SYNTH_CORE_RATES.extractionBonus : 0;
  const victoryBonusCores = campaign.status === 'victory' ? SYNTH_CORE_RATES.campaignVictoryBonus : 0;
  const midRunSiphonedCores = Math.max(0, Math.round(campaign.synthCoresEarned));
  const rawTotal =
    nodesCores +
    elitesCores +
    bossesCores +
    scrapBonusCores +
    extractionBonusCores +
    victoryBonusCores +
    midRunSiphonedCores;
  const baseSubtotal = Math.max(SYNTH_CORE_RATES.minAward, rawTotal);

  const heatLevel = clampHeatLevel(campaign.heatLevel ?? 0);
  const heatMult = getHeatEffects(heatLevel).coreMultiplier;
  const withHeat = Math.round(baseSubtotal * heatMult);
  const heatBonusCores = Math.max(0, withHeat - baseSubtotal);

  const extractorRank = profile?.upgrades.core_extractor ?? 0;
  const extractorMult = 1 + extractorRank * 0.1;
  const totalEarned = Math.round(withHeat * extractorMult);
  const extractorBonusCores = Math.max(0, totalEarned - withHeat);

  return {
    nodesCleared,
    nodesCores,
    elitesDefeated,
    elitesCores,
    bossesDefeated,
    bossesCores,
    scrapBonusCores,
    extractionBonusCores,
    victoryBonusCores,
    midRunSiphonedCores,
    heatBonusCores,
    extractorBonusCores,
    heatLevel,
    totalEarned,
  };
}

export function awardRunSynthCores(
  profile: GarageProfile,
  campaign: CampaignRunState
): SynthCoreBreakdown {
  const breakdown = calculateSynthCorePayout(campaign, profile);
  profile.synthCores += breakdown.totalEarned;
  profile.lifetimeRuns += 1;
  profile.lifetimeNodesCleared += campaign.totals.nodesCleared;
  profile.bestSector = Math.max(profile.bestSector, campaign.sector);
  profile.lifetimeBestCrit = Math.max(profile.lifetimeBestCrit, campaign.totals.highestCrit);

  if (campaign.status === 'victory') {
    profile.heatUnlocked = true;
    profile.highestHeatCleared = Math.max(
      profile.highestHeatCleared,
      clampHeatLevel(campaign.heatLevel ?? 0)
    );
    const runnerId = campaign.runnerId as StartingRunnerId;
    if (!profile.runnerAct3Victories.includes(runnerId)) {
      profile.runnerAct3Victories.push(runnerId);
    }
  }

  saveGarageProfile(profile);
  return breakdown;
}

export function evaluateAndClaimContracts(
  profile: GarageProfile,
  history: CareerHistoryState,
  liveCampaign?: CampaignRunState | null
): ContractConfig[] {
  const newlyCompleted: ContractConfig[] = [];
  const ctx = {
    history,
    runnerAct3Victories: profile.runnerAct3Victories,
    highestHeatCleared: profile.highestHeatCleared,
    liveCampaign,
  };
  for (const contract of MILESTONE_CONTRACTS) {
    if (profile.completedContracts.includes(contract.id)) continue;
    const progress = getContractProgress(contract.id, ctx, false);
    if (progress.completed) {
      profile.completedContracts.push(contract.id);
      profile.synthCores += contract.coreReward;
      if (contract.id === 'sovereign_slayer') {
        profile.heatUnlocked = true;
      }
      newlyCompleted.push(contract);
    }
  }
  if (newlyCompleted.length > 0) {
    saveGarageProfile(profile);
  }
  return newlyCompleted;
}

export function purchaseArmoryItem(profile: GarageProfile, id: GarageArmoryId): boolean {
  const item = GARAGE_ARMORY_ITEMS.find((i) => i.id === id);
  if (!item || profile.unlockedArmory.includes(id) || profile.synthCores < item.cost) return false;
  profile.synthCores -= item.cost;
  profile.unlockedArmory.push(id);
  saveGarageProfile(profile);
  return true;
}

export function purchaseRunner(profile: GarageProfile, runnerId: StartingRunnerId): boolean {
  const runner = STARTING_RUNNERS.find((r) => r.id === runnerId);
  if (!runner || profile.unlockedRunners.includes(runnerId) || profile.synthCores < runner.cost) {
    return false;
  }
  profile.synthCores -= runner.cost;
  profile.unlockedRunners.push(runnerId);
  profile.selectedRunnerId = runnerId;
  saveGarageProfile(profile);
  return true;
}

export function selectRunner(profile: GarageProfile, runnerId: StartingRunnerId): boolean {
  if (!profile.unlockedRunners.includes(runnerId)) return false;
  profile.selectedRunnerId = runnerId;
  saveGarageProfile(profile);
  return true;
}

export function setSelectedHeat(profile: GarageProfile, heat: number): void {
  profile.selectedHeat = clampHeatLevel(heat);
  saveGarageProfile(profile);
}

export function purchaseGarageUpgrade(profile: GarageProfile, upgradeId: GarageUpgradeId): boolean {
  const cfg = GARAGE_UPGRADES.find((u) => u.id === upgradeId);
  if (!cfg) return false;
  const currentRank = profile.upgrades[upgradeId] ?? 0;
  if (currentRank >= cfg.maxRank) return false;
  const cost = cfg.costs[currentRank] ?? 9999;
  if (profile.synthCores < cost) return false;
  profile.synthCores -= cost;
  profile.upgrades[upgradeId] = currentRank + 1;
  saveGarageProfile(profile);
  return true;
}

export function unlockAllGarageItems(profile: GarageProfile): void {
  profile.unlockedArmory = GARAGE_ARMORY_ITEMS.map((i) => i.id);
  profile.unlockedRunners = STARTING_RUNNERS.map((r) => r.id);
  for (const u of GARAGE_UPGRADES) {
    profile.upgrades[u.id] = u.maxRank;
  }
  profile.heatUnlocked = true;
  for (const c of MILESTONE_CONTRACTS) {
    if (!profile.completedContracts.includes(c.id)) {
      profile.completedContracts.push(c.id);
    }
  }
  saveGarageProfile(profile);
}

export function getUnlockedWeaponArchetypes(
  profile: GarageProfile,
  devUnlockAll = false
): WeaponArchetypeId[] {
  const pool: WeaponArchetypeId[] = [...CORE_WEAPON_ARCHETYPES];
  for (const item of GARAGE_ARMORY_ITEMS) {
    if (!item.unlocksWeapon) continue;
    if (devUnlockAll || profile.unlockedArmory.includes(item.id)) {
      if (!pool.includes(item.unlocksWeapon)) pool.push(item.unlocksWeapon);
    }
  }
  return pool;
}

export function buildCampaignOptionsFromGarage(
  profile: GarageProfile,
  devUnlockAll = false
): CreateCampaignOptions {
  const runner =
    STARTING_RUNNERS.find((r) => r.id === profile.selectedRunnerId) ?? STARTING_RUNNERS[0];
  let weapon = createStarterWeaponForArchetype(runner.weaponArchetype);
  let statusPotencyAdd = 0;

  if ((profile.upgrades.starter_elem_cap ?? 0) > 0) {
    if (runner.weaponArchetype === 'arc_coil' || weapon.element !== null) {
      statusPotencyAdd = 0.15;
    } else {
      weapon = infuseWeaponElement(weapon, runner.starterCapElement);
    }
  }

  return {
    runnerId: runner.id,
    weapon,
    wingmen: runner.starterWingman ? [runner.starterWingman] : [],
    drones: runner.starterDrone ? [runner.starterDrone] : [],
    heroMaxHp: runner.heroMaxHp,
    heroMaxShield: runner.heroMaxShield + (profile.upgrades.emergency_shield_cell ?? 0) * 10,
    critChanceAdd: runner.critChanceBonus,
    gateFlipAdd: runner.gateFlipBonus ?? 0,
    blastRadiusAdd: runner.blastRadiusBonus ?? 0,
    moveSpeedMult: 1 + (runner.moveSpeedBonus ?? 0),
    comboDamageAdd: runner.comboDamageBonus ?? 0,
    statusPotencyAdd,
    baseStartingTroopers:
      BALANCE.startingTroopers +
      (runner.baseTrooperBonus ?? 0) +
      (profile.upgrades.squad_barracks ?? 0),
    startingScrap: (profile.upgrades.starting_scrap ?? 0) * 30,
    rerollCharges: profile.upgrades.reroll_chip ?? 0,
    banishCharges: profile.upgrades.draft_banish_chip ?? 0,
    heatLevel: profile.heatUnlocked || devUnlockAll ? clampHeatLevel(profile.selectedHeat ?? 0) : 0,
    lootLuckAdd: (profile.upgrades.signal_scrambler ?? 0) * 0.04,
  };
}
