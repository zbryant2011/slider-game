import { BALANCE } from './config/balance';
import { createStarterWeapon, cloneWeapon, createLootDroughtState } from './loot';
import { generateSectorMap } from './map';
import type {
  CampaignRunState,
  CombatNodeResult,
  DroneId,
  PlayerMods,
  Weapon,
  WingmanId,
} from './types';

export const CAMPAIGN_SAVE_VERSION = 1;
export const STORAGE_ACTIVE_RUN = 'lootlane_p2_active_run';

let runUid = 1;

export function createDefaultPlayerMods(): PlayerMods {
  return {
    damageMult: 1,
    fireRateMult: 1,
    critChanceAdd: 0,
    critDamageAdd: 0,
    extraPellets: 0,
    extraPierce: 0,
    blastRadiusAdd: 0,
    gateFlipMult: 1,
    vaultBreakerMult: 1,
    squadFireRateMult: 1,
    lootLuckAdd: 0,
    scrapGainMult: 1,
    magnetRangeAdd: 0,
    heroMaxHp: BALANCE.heroBaseHp,
    heroMaxShield: BALANCE.heroBaseShield,
  };
}

export interface CreateCampaignOptions {
  seed?: number;
  runnerId?: string;
  weapon?: Weapon;
  wingmen?: Array<{ id: WingmanId; level: 1 | 2 | 3 }>;
  drones?: Array<{ id: DroneId; level: 1 | 2 | 3 }>;
  heroMaxHp?: number;
  heroMaxShield?: number;
  baseStartingTroopers?: number;
  startingScrap?: number;
  rerollCharges?: number;
  lootLuckAdd?: number;
  critChanceAdd?: number;
}

/** Creates a fresh persistent CampaignRunState ready for Sector 1, Depth 1. */
export function createCampaignRun(options?: CreateCampaignOptions): CampaignRunState {
  const seed = options?.seed ?? Math.floor(Math.random() * 0x7fffffff);
  const heroMaxHp = Math.max(1, Math.round(options?.heroMaxHp ?? BALANCE.heroBaseHp));
  const heroMaxShield = Math.max(0, Math.round(options?.heroMaxShield ?? BALANCE.heroBaseShield));

  const mods = createDefaultPlayerMods();
  mods.heroMaxHp = heroMaxHp;
  mods.heroMaxShield = heroMaxShield;
  if (options?.lootLuckAdd) mods.lootLuckAdd += options.lootLuckAdd;
  if (options?.critChanceAdd) mods.critChanceAdd += options.critChanceAdd;

  const wingmen = (options?.wingmen ?? []).slice(0, 2).map((w, idx) => ({
    id: w.id,
    level: w.level,
    side: (idx === 0 ? 'left' : 'right') as 'left' | 'right',
  }));

  const drones = (options?.drones ?? []).slice(0, 2).map((d, idx) => ({
    id: d.id,
    level: d.level,
    slotIndex: (idx === 0 ? 0 : 1) as 0 | 1,
  }));

  return {
    version: CAMPAIGN_SAVE_VERSION,
    runId: `run-${Date.now().toString(36)}-${runUid++}`,
    seed,
    runnerId: options?.runnerId ?? 'street_runner',
    status: 'active',
    sector: 1,
    depth: 1,
    heroHp: heroMaxHp,
    heroMaxHp,
    heroMaxShield,
    weapon: options?.weapon ? cloneWeapon(options.weapon) : createStarterWeapon(),
    wingmen,
    drones,
    augmentIds: [],
    relicIds: [],
    mods,
    runScrap: Math.max(0, Math.round(options?.startingScrap ?? 0)),
    baseStartingTroopers: Math.max(1, Math.round(options?.baseStartingTroopers ?? BALANCE.startingTroopers)),
    rerollCharges: Math.max(0, Math.round(options?.rerollCharges ?? 0)),
    synthCoresEarned: 0,
    lootGuard: createLootDroughtState(),
    totals: {
      nodesCleared: 0,
      combatNodesCleared: 0,
      elitesDefeated: 0,
      bossesDefeated: 0,
      kills: 0,
      totalDamage: 0,
      highestCrit: 0,
      scrapEarned: 0,
      weaponsLooted: 0,
    },
    map: generateSectorMap(1, seed),
  };
}

export function saveCampaignRun(campaign: CampaignRunState | null): void {
  try {
    if (!campaign || campaign.status !== 'active') {
      localStorage.removeItem(STORAGE_ACTIVE_RUN);
      return;
    }
    localStorage.setItem(STORAGE_ACTIVE_RUN, JSON.stringify(campaign));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function loadCampaignRun(): CampaignRunState | null {
  try {
    const raw = localStorage.getItem(STORAGE_ACTIVE_RUN);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CampaignRunState>;
    if (
      !parsed ||
      parsed.version !== CAMPAIGN_SAVE_VERSION ||
      parsed.status !== 'active' ||
      !parsed.map ||
      !Array.isArray(parsed.map.nodes) ||
      parsed.map.nodes.length === 0 ||
      !parsed.weapon
    ) {
      return null;
    }
    return parsed as CampaignRunState;
  } catch {
    return null;
  }
}

export function clearCampaignRun(): void {
  try {
    localStorage.removeItem(STORAGE_ACTIVE_RUN);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Shared passive augment math used by both in-combat Synth-Terminals and
 * out-of-combat reward screens (Elite drafts, Chop Shop, etc.).
 */
export function applyPassiveAugmentStats(
  mods: PlayerMods,
  augmentId: string
): { healHp: number; healShield: number; bonusTroopers: number } {
  let healHp = 0;
  let healShield = 0;
  let bonusTroopers = 0;

  switch (augmentId) {
    case 'overcrit_optics':
      mods.critChanceAdd += 0.35;
      mods.critDamageAdd += 0.45;
      break;
    case 'twin_capacitor':
      mods.extraPellets += 1;
      mods.fireRateMult = Number((mods.fireRateMult + 0.15).toFixed(2));
      break;
    case 'synth_drop_pod':
      bonusTroopers = 8;
      healShield = mods.heroMaxShield;
      break;
    case 'squad_overclock':
      mods.squadFireRateMult = Number((mods.squadFireRateMult + 0.35).toFixed(2));
      mods.damageMult = Number((mods.damageMult + 0.2).toFixed(2));
      break;
    case 'vault_buster_core':
      mods.vaultBreakerMult = Number((mods.vaultBreakerMult + 0.55).toFixed(2));
      mods.gateFlipMult = Number((mods.gateFlipMult + 0.35).toFixed(2));
      break;
    case 'aegis_hull':
      mods.heroMaxShield += 45;
      healShield = 45;
      mods.heroMaxHp += 35;
      healHp = 35;
      break;
    case 'pierce_rail_mod':
      mods.extraPierce += 2;
      mods.damageMult = Number((mods.damageMult + 0.25).toFixed(2));
      break;
    case 'lucky_salvager':
      mods.lootLuckAdd += 0.35;
      mods.scrapGainMult = Number((mods.scrapGainMult + 0.4).toFixed(2));
      break;
  }

  return { healHp, healShield, bonusTroopers };
}

/**
 * Writes persistent combat node outcomes back into the campaign state.
 * Active Troopers and current Shield are intentionally NOT written back — they
 * reset at every combat node start.
 */
export function applyCombatNodeResult(
  campaign: CampaignRunState,
  result: CombatNodeResult
): CampaignRunState {
  campaign.heroMaxHp = Math.max(1, Math.round(result.heroMaxHp));
  campaign.heroMaxShield = Math.max(0, Math.round(result.heroMaxShield));
  campaign.heroHp = result.victory
    ? Math.max(1, Math.min(campaign.heroMaxHp, Math.round(result.heroHp)))
    : 0;
  campaign.weapon = cloneWeapon(result.weapon);
  campaign.wingmen = result.wingmen.map((w) => ({ ...w }));
  campaign.drones = result.drones.map((d) => ({ ...d }));
  campaign.augmentIds = [...result.augmentIds];
  campaign.mods = {
    ...result.mods,
    heroMaxHp: campaign.heroMaxHp,
    heroMaxShield: campaign.heroMaxShield,
  };
  campaign.runScrap = Math.max(0, Math.round(result.runScrap));
  campaign.lootGuard = { ...result.lootGuard };

  campaign.totals.kills += result.stats.kills;
  campaign.totals.totalDamage += Math.round(result.stats.totalDamage);
  campaign.totals.highestCrit = Math.max(campaign.totals.highestCrit, Math.round(result.stats.highestCrit));
  campaign.totals.scrapEarned += Math.max(0, Math.round(result.scrapEarned));
  campaign.totals.weaponsLooted += result.stats.weaponsLooted;
  campaign.totals.elitesDefeated += result.elitesDefeated;
  if (result.bossDefeated) {
    campaign.totals.bossesDefeated += 1;
  }

  if (result.victory) {
    campaign.totals.nodesCleared += 1;
    campaign.totals.combatNodesCleared += 1;
  } else {
    campaign.status = 'defeated';
  }

  return campaign;
}
