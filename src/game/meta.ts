import { BALANCE } from './config/balance';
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
import { createStarterWeaponForArchetype } from './loot';
import type { CreateCampaignOptions } from './campaign';
import type { CampaignRunState, WeaponArchetypeId } from './types';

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
    },
    bestSector: 1,
    lifetimeRuns: 0,
    lifetimeNodesCleared: 0,
    lifetimeBestCrit: 0,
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

export function calculateSynthCorePayout(campaign: CampaignRunState): SynthCoreBreakdown {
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
  const totalEarned = Math.max(SYNTH_CORE_RATES.minAward, rawTotal);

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
    totalEarned,
  };
}

export function awardRunSynthCores(
  profile: GarageProfile,
  campaign: CampaignRunState
): SynthCoreBreakdown {
  const breakdown = calculateSynthCorePayout(campaign);
  profile.synthCores += breakdown.totalEarned;
  profile.lifetimeRuns += 1;
  profile.lifetimeNodesCleared += campaign.totals.nodesCleared;
  profile.bestSector = Math.max(profile.bestSector, campaign.sector);
  profile.lifetimeBestCrit = Math.max(profile.lifetimeBestCrit, campaign.totals.highestCrit);
  saveGarageProfile(profile);
  return breakdown;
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

export function buildCampaignOptionsFromGarage(profile: GarageProfile): CreateCampaignOptions {
  const runner =
    STARTING_RUNNERS.find((r) => r.id === profile.selectedRunnerId) ?? STARTING_RUNNERS[0];
  return {
    runnerId: runner.id,
    weapon: createStarterWeaponForArchetype(runner.weaponArchetype),
    wingmen: runner.starterWingman ? [runner.starterWingman] : [],
    drones: runner.starterDrone ? [runner.starterDrone] : [],
    heroMaxHp: runner.heroMaxHp,
    heroMaxShield: runner.heroMaxShield,
    critChanceAdd: runner.critChanceBonus,
    gateFlipAdd: runner.gateFlipBonus ?? 0,
    baseStartingTroopers:
      BALANCE.startingTroopers +
      (runner.baseTrooperBonus ?? 0) +
      (profile.upgrades.squad_barracks ?? 0),
    startingScrap: (profile.upgrades.starting_scrap ?? 0) * 30,
    rerollCharges: profile.upgrades.reroll_chip ?? 0,
    lootLuckAdd: (profile.upgrades.signal_scrambler ?? 0) * 0.04,
  };
}
