import { BALANCE } from './config/balance';
import { createEmptyComboCounts } from './config/elements';
import { createStarterWeapon, cloneWeapon, createLootDroughtState } from './loot';
import { generateSectorMap } from './map';
import type {
  CampaignRunState,
  CombatNodeResult,
  DraftOption,
  DroneId,
  PlayerMods,
  Weapon,
  WingmanId,
} from './types';

export const CAMPAIGN_SAVE_VERSION = 2;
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
  banishCharges?: number;
  heatLevel?: number;
  lootLuckAdd?: number;
  critChanceAdd?: number;
  gateFlipAdd?: number;
  blastRadiusAdd?: number;
  moveSpeedMult?: number;
  comboDamageAdd?: number;
  statusPotencyAdd?: number;
}

/** Creates a fresh persistent CampaignRunState ready for Act 1, Depth 1. */
export function createCampaignRun(options?: CreateCampaignOptions): CampaignRunState {
  const seed = options?.seed ?? Math.floor(Math.random() * 0x7fffffff);
  const heroMaxHp = Math.max(1, Math.round(options?.heroMaxHp ?? BALANCE.heroBaseHp));
  const heroMaxShield = Math.max(0, Math.round(options?.heroMaxShield ?? BALANCE.heroBaseShield));

  const mods = createDefaultPlayerMods();
  mods.heroMaxHp = heroMaxHp;
  mods.heroMaxShield = heroMaxShield;
  if (options?.lootLuckAdd) mods.lootLuckAdd += options.lootLuckAdd;
  if (options?.critChanceAdd) mods.critChanceAdd += options.critChanceAdd;
  if (options?.gateFlipAdd) mods.gateFlipMult = Number((mods.gateFlipMult + options.gateFlipAdd).toFixed(2));
  if (options?.blastRadiusAdd) mods.blastRadiusAdd += options.blastRadiusAdd;
  if (options?.moveSpeedMult) mods.moveSpeedMult = options.moveSpeedMult;
  if (options?.comboDamageAdd) mods.comboDamageAdd = options.comboDamageAdd;
  if (options?.statusPotencyAdd) mods.statusPotencyAdd = options.statusPotencyAdd;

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
    heatLevel: Math.max(0, Math.min(10, Math.round(options?.heatLevel ?? 0))),
    banishCharges: Math.max(0, Math.round(options?.banishCharges ?? 0)),
    banishedKeys: [],
    bountyCritStacks: 0,
    runStartTimeMs: Date.now(),
    runDurationSeconds: 0,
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
    shopPaidRerollsUsed: 0,
    shopTroopersBought: 0,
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
      overcritCount: 0,
      gatesFlipped: 0,
      vaultsCracked: 0,
      scrapEarned: 0,
      scrapSpentAtShop: 0,
      speedersKilled: 0,
      maxTroopers: Math.max(1, Math.round(options?.baseStartingTroopers ?? BALANCE.startingTroopers)),
      weaponsLooted: 0,
      combosTriggered: 0,
      combosByType: createEmptyComboCounts(),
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
    const c = parsed as CampaignRunState;
    c.heatLevel = typeof c.heatLevel === 'number' ? c.heatLevel : 0;
    c.banishCharges = typeof c.banishCharges === 'number' ? c.banishCharges : 0;
    c.banishedKeys = Array.isArray(c.banishedKeys) ? c.banishedKeys : [];
    c.bountyCritStacks = typeof c.bountyCritStacks === 'number' ? c.bountyCritStacks : 0;
    c.shopPaidRerollsUsed = typeof c.shopPaidRerollsUsed === 'number' ? c.shopPaidRerollsUsed : 0;
    c.shopTroopersBought = typeof c.shopTroopersBought === 'number' ? c.shopTroopersBought : 0;
    c.runStartTimeMs = typeof c.runStartTimeMs === 'number' ? c.runStartTimeMs : Date.now();
    c.runDurationSeconds = typeof c.runDurationSeconds === 'number' ? c.runDurationSeconds : 0;
    c.totals = {
      nodesCleared: c.totals?.nodesCleared ?? 0,
      combatNodesCleared: c.totals?.combatNodesCleared ?? 0,
      elitesDefeated: c.totals?.elitesDefeated ?? 0,
      bossesDefeated: c.totals?.bossesDefeated ?? 0,
      kills: c.totals?.kills ?? 0,
      totalDamage: c.totals?.totalDamage ?? 0,
      highestCrit: c.totals?.highestCrit ?? 0,
      overcritCount: c.totals?.overcritCount ?? 0,
      gatesFlipped: c.totals?.gatesFlipped ?? 0,
      vaultsCracked: c.totals?.vaultsCracked ?? 0,
      scrapEarned: c.totals?.scrapEarned ?? 0,
      scrapSpentAtShop: c.totals?.scrapSpentAtShop ?? 0,
      speedersKilled: c.totals?.speedersKilled ?? 0,
      maxTroopers: c.totals?.maxTroopers ?? c.baseStartingTroopers ?? BALANCE.startingTroopers,
      weaponsLooted: c.totals?.weaponsLooted ?? 0,
      combosTriggered: c.totals?.combosTriggered ?? 0,
      combosByType: { ...createEmptyComboCounts(), ...(c.totals?.combosByType ?? {}) },
    };
    return c;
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
 * out-of-combat reward screens (Elite drafts, Chop Shop, Glitch Signals).
 */
export function applyPassiveAugmentStats(
  mods: PlayerMods,
  augmentId: string
): { healHp: number; healShield: number; bonusTroopers: number; baseTrooperAdd: number } {
  let healHp = 0;
  let healShield = 0;
  let bonusTroopers = 0;
  let baseTrooperAdd = 0;

  switch (augmentId) {
    case 'overcrit_optics':
      mods.critChanceAdd += 0.25;
      mods.critDamageAdd += 0.35;
      break;
    case 'twin_capacitor':
      mods.extraPellets += 1;
      mods.fireRateMult = Number((mods.fireRateMult + 0.1).toFixed(2));
      break;
    case 'synth_drop_pod':
      baseTrooperAdd = 2;
      bonusTroopers = 6;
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
    case 'voltage_magnet_core':
      mods.magnetRangeAdd += 140;
      mods.fireRateMult = Number((mods.fireRateMult + 0.22).toFixed(2));
      break;
    case 'prism_crit_amp':
      mods.critChanceAdd += 0.2;
      mods.critDamageAdd += 0.45;
      break;
    // Glitched Passive Augments (static portions; reactive triggers live in engine.ts)
    case 'overload_greed':
      mods.lootLuckAdd = Number((mods.lootLuckAdd + 0.6).toFixed(2));
      mods.scrapGainMult = Number((mods.scrapGainMult + 0.5).toFixed(2));
      break;
    case 'phantom_squad':
      baseTrooperAdd = 3;
      bonusTroopers = 3;
      break;
    case 'chromatic_instability':
      mods.critChanceAdd = Number((mods.critChanceAdd - 0.12).toFixed(2));
      break;
  }

  return { healHp, healShield, bonusTroopers, baseTrooperAdd };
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
  campaign.baseStartingTroopers = Math.max(1, Math.round(result.baseStartingTroopers));
  campaign.banishCharges = Math.max(0, Math.round(result.banishCharges));
  campaign.banishedKeys = [...result.banishedKeys];
  campaign.bountyCritStacks = Math.max(0, Math.round(result.bountyCritStacks));
  campaign.lootGuard = { ...result.lootGuard };
  campaign.runDurationSeconds += Math.max(0, Math.round(result.stats.elapsedSeconds));

  campaign.totals.kills += result.stats.kills;
  campaign.totals.totalDamage += Math.round(result.stats.totalDamage);
  campaign.totals.highestCrit = Math.max(campaign.totals.highestCrit, Math.round(result.stats.highestCrit));
  campaign.totals.overcritCount = (campaign.totals.overcritCount ?? 0) + (result.stats.overcritCount ?? 0);
  campaign.totals.gatesFlipped = (campaign.totals.gatesFlipped ?? 0) + (result.stats.gatesFlipped ?? 0);
  campaign.totals.vaultsCracked = (campaign.totals.vaultsCracked ?? 0) + (result.stats.vaultsCracked ?? 0);
  campaign.totals.speedersKilled = (campaign.totals.speedersKilled ?? 0) + (result.speedersKilled ?? result.stats.speedersKilled ?? 0);
  campaign.totals.maxTroopers = Math.max(campaign.totals.maxTroopers ?? 0, result.stats.maxTroopers ?? 0);
  campaign.totals.scrapEarned += Math.max(0, Math.round(result.scrapEarned));
  campaign.totals.weaponsLooted += result.stats.weaponsLooted;
  campaign.totals.combosTriggered =
    (campaign.totals.combosTriggered ?? 0) + (result.stats.combosTriggered ?? 0);
  if (!campaign.totals.combosByType) {
    campaign.totals.combosByType = createEmptyComboCounts();
  }
  if (result.stats.combosByType) {
    for (const key of Object.keys(campaign.totals.combosByType) as Array<keyof typeof campaign.totals.combosByType>) {
      campaign.totals.combosByType[key] =
        (campaign.totals.combosByType[key] ?? 0) + (result.stats.combosByType[key] ?? 0);
    }
  }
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

/** Applies a chosen Synth-Terminal DraftOption directly to CampaignRunState (e.g. Elite Reward Draft). */
export function applyDraftOptionToCampaign(
  campaign: CampaignRunState,
  option: DraftOption
): void {
  if (option.kind === 'weapon' && option.weapon) {
    campaign.weapon = cloneWeapon(option.weapon);
    campaign.totals.weaponsLooted += 1;
  } else if (option.kind === 'wingman' && option.wingmanId) {
    const existing = campaign.wingmen.find((w) => w.id === option.wingmanId);
    if (existing) {
      if (existing.level < 3) existing.level = (existing.level + 1) as 1 | 2 | 3;
    } else if (campaign.wingmen.length < 2) {
      const side: 'left' | 'right' = campaign.wingmen.some((w) => w.side === 'left')
        ? 'right'
        : 'left';
      campaign.wingmen.push({ id: option.wingmanId, level: 1, side });
    }
  } else if (option.kind === 'drone' && option.droneId) {
    const existing = campaign.drones.find((d) => d.id === option.droneId);
    if (existing) {
      if (existing.level < 3) existing.level = (existing.level + 1) as 1 | 2 | 3;
    } else if (campaign.drones.length < 2) {
      const slotIndex: 0 | 1 = campaign.drones.some((d) => d.slotIndex === 0) ? 1 : 0;
      campaign.drones.push({ id: option.droneId, level: 1, slotIndex });
    }
  } else if (option.kind === 'augment' && option.augmentId) {
    const { healHp, baseTrooperAdd } = applyPassiveAugmentStats(campaign.mods, option.augmentId);
    campaign.heroMaxHp = campaign.mods.heroMaxHp;
    campaign.heroMaxShield = campaign.mods.heroMaxShield;
    if (baseTrooperAdd > 0) {
      campaign.baseStartingTroopers += baseTrooperAdd;
    }
    if (healHp > 0) {
      campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + healHp);
    }
    if (!campaign.augmentIds.includes(option.augmentId)) {
      campaign.augmentIds.push(option.augmentId);
    }
  }
}

/** Applies a run-defining Boss Relic to CampaignRunState (P2-3 / P3-5). */
export function applyBossRelicToCampaign(campaign: CampaignRunState, relicId: string): void {
  if (!campaign.relicIds.includes(relicId)) {
    campaign.relicIds.push(relicId);
  }
  switch (relicId) {
    case 'barracks_uplink':
      campaign.baseStartingTroopers += 4;
      campaign.mods.squadFireRateMult = Number((campaign.mods.squadFireRateMult + 0.3).toFixed(2));
      break;
    case 'overdrive_relay':
      for (const wm of campaign.wingmen) {
        if (wm.level < 3) wm.level = (wm.level + 1) as 1 | 2 | 3;
      }
      for (const dr of campaign.drones) {
        if (dr.level < 3) dr.level = (dr.level + 1) as 1 | 2 | 3;
      }
      campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.35).toFixed(2));
      campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + 0.15).toFixed(2));
      break;
    case 'aegis_reactor': {
      const nextShield = Math.round(campaign.heroMaxShield * 1.6);
      campaign.heroMaxShield = nextShield;
      campaign.mods.heroMaxShield = nextShield;
      campaign.heroMaxHp = Math.round(campaign.heroMaxHp + 40);
      campaign.mods.heroMaxHp = campaign.heroMaxHp;
      campaign.heroHp = campaign.heroMaxHp;
      break;
    }
    case 'overcrit_engine':
      campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.35).toFixed(2));
      campaign.mods.critDamageAdd = Number((campaign.mods.critDamageAdd + 0.7).toFixed(2));
      break;
    case 'hyper_ammo_forge':
      campaign.mods.extraPellets += 2;
      campaign.mods.extraPierce += 2;
      campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + 0.3).toFixed(2));
      break;
    case 'syndicate_vault_key':
      campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + 0.5).toFixed(2));
      campaign.mods.scrapGainMult = Number((campaign.mods.scrapGainMult + 0.8).toFixed(2));
      campaign.runScrap += 250;
      campaign.totals.scrapEarned += 250;
      break;
    case 'glitch_crown':
      campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.4).toFixed(2));
      campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + 0.15).toFixed(2));
      break;
    case 'swarm_command_relay':
      campaign.baseStartingTroopers += 4;
      campaign.mods.squadFireRateMult = Number((campaign.mods.squadFireRateMult + 0.2).toFixed(2));
      break;
    case 'high_roller_beacon':
      campaign.mods.scrapGainMult = Number((campaign.mods.scrapGainMult + 0.6).toFixed(2));
      campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + 0.3).toFixed(2));
      campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.2).toFixed(2));
      break;
    case 'prismatic_core':
      campaign.mods.comboDamageAdd = Number(((campaign.mods.comboDamageAdd ?? 0) + 0.5).toFixed(2));
      campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.2).toFixed(2));
      break;
    case 'dyson_battery':
      campaign.mods.damageMult = Number((campaign.mods.damageMult + 0.25).toFixed(2));
      break;
    case 'elemental_catalyst':
      campaign.mods.comboDamageAdd = Number(((campaign.mods.comboDamageAdd ?? 0) + 0.25).toFixed(2));
      break;
  }
}
