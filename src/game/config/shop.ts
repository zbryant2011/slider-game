import { DRONE_CONFIGS, DRONE_IDS, WINGMAN_CONFIGS, WINGMAN_IDS } from './classes';
import { ELEMENT_IDS, ELEMENT_META } from './elements';
import { getHeatEffects } from './heat';
import { DEPTH_BAND_RARITY_WEIGHTS, MANUFACTURER_TABLE } from './weapons';
import {
  generateWeapon,
  getActiveAugmentPool,
  getActiveGlitchedAugmentPool,
  getDepthBand,
  RARITY_TABLE,
} from '../loot';
import type { CampaignRunState, DroneId, ElementId, Rarity, Weapon, WingmanId } from '../types';

export const SHOP_CONFIG = {
  weaponPriceByRarity: {
    common: 45,
    uncommon: 75,
    rare: 120,
    epic: 190,
    legendary: 280,
    glitched: 240,
  } as Record<Rarity, number>,
  classRecruitPrice: 110,
  classUpgrade2Price: 145,
  classUpgrade3Price: 210,
  augmentPriceByRarity: {
    common: 60,
    uncommon: 75,
    rare: 95,
    epic: 140,
    legendary: 200,
    glitched: 165,
  } as Record<Rarity, number>,
  affixRerollCost: 65,
  elementInfusionCost: 75,
  elementInfusionLicensedCost: 50,
  emergencyRepairCost: 50,
  emergencyRepairPct: 0.3,
  baseTrooperBaseCost: 120,
  baseTrooperCostStep: 95,
  baseTrooperCostQuadStep: 15,
  weaponLevelSyncBaseCost: 40,
  weaponLevelSyncPerLevelCost: 30,
  shopRerollScrapCost: 45,
  shopRerollCostStep: 25,
};

export interface ShopOffer {
  id: string;
  kind: 'weapon' | 'wingman' | 'drone' | 'augment';
  title: string;
  subtitle: string;
  badge: string;
  rarity: Rarity;
  cost: number;
  stats: string[];
  sold: boolean;
  isBlackMarket?: boolean;
  hpCost?: number;
  weapon?: Weapon;
  wingmanId?: WingmanId;
  droneId?: DroneId;
  augmentId?: string;
}

let shopOfferUid = 1;

function pickOne<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Scales any base Chop Shop Scrap cost by Overdrive Heat H2 (Stingy Syndicate). */
export function getShopPrice(baseCost: number, heatLevel = 0): number {
  if (baseCost <= 0) return 0;
  return Math.round(baseCost * getHeatEffects(heatLevel).shopPriceMult);
}

/** Escalating Scrap price for each paid Chop Shop reroll across the entire run. */
export function getShopRerollCost(paidRerollsUsed: number, heatLevel = 0): number {
  const count = Math.max(0, Math.floor(paidRerollsUsed));
  return getShopPrice(
    SHOP_CONFIG.shopRerollScrapCost + count * SHOP_CONFIG.shopRerollCostStep,
    heatLevel
  );
}

/** Steeply escalating Scrap price for +1 Base Starting Trooper purchased at Chop Shops (120, 230, 370, 540...). */
export function getBaseTrooperShopCost(campaign: CampaignRunState): number {
  const bought = Math.max(0, Math.floor(campaign.shopTroopersBought ?? 0));
  return getShopPrice(
    SHOP_CONFIG.baseTrooperBaseCost +
      bought * SHOP_CONFIG.baseTrooperCostStep +
      bought * bought * SHOP_CONFIG.baseTrooperCostQuadStep,
    campaign.heatLevel ?? 0
  );
}

/** Rolls 2 distinct random elements different from the player's currently equipped weapon element. */
export function rollShopElementSwaps(currentElement: ElementId | null): ElementId[] {
  const candidates = ELEMENT_IDS.filter((el) => el !== currentElement);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  return candidates.slice(0, 2);
}

/** Replaces any element swap slot matching the newly equipped weapon element with another unused element. */
export function ensureDistinctShopElementSwaps(
  swaps: ElementId[],
  currentElement: ElementId | null
): ElementId[] {
  const next = swaps.slice(0, 2);
  const used = new Set<ElementId>();
  if (currentElement) used.add(currentElement);
  for (let i = 0; i < next.length; i++) {
    if (used.has(next[i])) {
      const replacement = ELEMENT_IDS.find((el) => !used.has(el) && !next.includes(el))
        ?? ELEMENT_IDS.find((el) => !used.has(el));
      if (replacement) next[i] = replacement;
    }
    used.add(next[i]);
  }
  return next;
}

/** Scrap price to sync an equipped weapon up to the current node's unlocked level tier. */
export function getWeaponLevelSyncCost(
  weaponLevel: number,
  targetLevel: number,
  heatLevel = 0
): number {
  const levels = Math.max(0, Math.round(targetLevel) - Math.round(weaponLevel));
  if (levels <= 0) return 0;
  return getShopPrice(
    SHOP_CONFIG.weaponLevelSyncBaseCost + (levels - 1) * SHOP_CONFIG.weaponLevelSyncPerLevelCost,
    heatLevel
  );
}

function makeWeaponOffer(
  campaign: CampaignRunState,
  forcedRarity?: Rarity,
  isBlackMarket = false,
  freeByCrown = false
): ShopOffer {
  const luck = campaign.mods.lootLuckAdd + campaign.weapon.lootLuckBonus;
  const weapon = generateWeapon({
    depth: campaign.depth,
    sector: campaign.sector,
    source: campaign.depth >= 4 ? 'vault' : 'standard',
    forcedRarity,
    lootLuckBonus: luck,
    lootGuard: campaign.lootGuard,
  });
  const maker = MANUFACTURER_TABLE[weapon.manufacturer];
  const elemPill = weapon.element
    ? `${ELEMENT_META[weapon.element].icon} ${ELEMENT_META[weapon.element].shortLabel}`
    : 'KINETIC';
  const delta = weapon.dps - campaign.weapon.dps;
  const sign = delta >= 0 ? '+' : '';
  const stats: string[] = [`${weapon.dps} DPS (${sign}${delta})`, elemPill];
  if (weapon.glitchQuirkLabel) stats.push(weapon.glitchQuirkLabel);
  else if (weapon.legendaryLabel) stats.push(weapon.legendaryLabel);
  for (const a of weapon.affixes) {
    if (stats.length >= 4) break;
    stats.push(a.label);
  }
  const baseCost = SHOP_CONFIG.weaponPriceByRarity[weapon.rarity];
  return {
    id: `shop-${shopOfferUid++}`,
    kind: 'weapon',
    title: `LV.${weapon.level} ${weapon.name}`,
    subtitle: weapon.glitchQuirkName
      ? `${maker.code} · ${elemPill} · ${weapon.glitchQuirkName}`
      : `LV.${weapon.level} ${RARITY_TABLE[weapon.rarity].label} ${weapon.shortName} · ${maker.code} · ${elemPill}`,
    badge: isBlackMarket ? `LV.${weapon.level} BLACK-MARKET` : `LV.${weapon.level} ${maker.code} ${weapon.shortName}`,
    rarity: weapon.rarity,
    cost: freeByCrown ? 0 : getShopPrice(baseCost, campaign.heatLevel ?? 0),
    stats,
    sold: false,
    isBlackMarket,
    weapon,
  };
}

function makeClassOffer(campaign: CampaignRunState): ShopOffer | null {
  const canWing = campaign.wingmen.length < 2 || campaign.wingmen.some((w) => w.level < 3);
  const canDrone = campaign.drones.length < 2 || campaign.drones.some((d) => d.level < 3);
  if (!canWing && !canDrone) return null;

  const chooseWing = canWing && (!canDrone || Math.random() < 0.5);
  if (chooseWing) {
    const owned = new Set(campaign.wingmen.map((w) => w.id));
    const upgradable = campaign.wingmen.filter((w) => w.level < 3);
    const recruitable = campaign.wingmen.length < 2 ? WINGMAN_IDS.filter((id) => !owned.has(id)) : [];
    const doUpgrade = upgradable.length > 0 && (recruitable.length === 0 || Math.random() < 0.55);
    if (doUpgrade) {
      const slot = pickOne(upgradable);
      const cfg = WINGMAN_CONFIGS[slot.id];
      const nextLv = (slot.level + 1) as 2 | 3;
      const elemChip = cfg.innateElement
        ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
        : null;
      return {
        id: `shop-${shopOfferUid++}`,
        kind: 'wingman',
        title: `${cfg.name} Lv.${nextLv}`,
        subtitle: cfg.levelStats[nextLv].perkText,
        badge: nextLv === 3 ? 'OVERDRIVE' : 'UPGRADE',
        rarity: nextLv === 3 ? 'legendary' : 'epic',
        cost: getShopPrice(
          nextLv === 3 ? SHOP_CONFIG.classUpgrade3Price : SHOP_CONFIG.classUpgrade2Price,
          campaign.heatLevel ?? 0
        ),
        stats: [
          `LV.${slot.level} → LV.${nextLv}`,
          ...(elemChip ? [elemChip] : []),
          cfg.role.toUpperCase(),
        ],
        sold: false,
        wingmanId: slot.id,
      };
    }
    const id = pickOne(recruitable);
    const cfg = WINGMAN_CONFIGS[id];
    const elemChip = cfg.innateElement
      ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
      : null;
    return {
      id: `shop-${shopOfferUid++}`,
      kind: 'wingman',
      title: cfg.name,
      subtitle: cfg.description,
      badge: 'WINGMAN',
      rarity: 'rare',
      cost: getShopPrice(SHOP_CONFIG.classRecruitPrice, campaign.heatLevel ?? 0),
      stats: [cfg.levelStats[1].perkText, ...(elemChip ? [elemChip] : []), cfg.role.toUpperCase()],
      sold: false,
      wingmanId: id,
    };
  }

  const owned = new Set(campaign.drones.map((d) => d.id));
  const upgradable = campaign.drones.filter((d) => d.level < 3);
  const recruitable = campaign.drones.length < 2 ? DRONE_IDS.filter((id) => !owned.has(id)) : [];
  const doUpgrade = upgradable.length > 0 && (recruitable.length === 0 || Math.random() < 0.55);
  if (doUpgrade) {
    const slot = pickOne(upgradable);
    const cfg = DRONE_CONFIGS[slot.id];
    const nextLv = (slot.level + 1) as 2 | 3;
    const elemChip =
      cfg.innateElement === 'hero'
        ? nextLv >= 2
          ? 'HERO + ⚡'
          : 'HERO ELEM'
        : cfg.innateElement
          ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
          : null;
    return {
      id: `shop-${shopOfferUid++}`,
      kind: 'drone',
      title: `${cfg.name} Lv.${nextLv}`,
      subtitle: cfg.levelStats[nextLv].perkText,
      badge: nextLv === 3 ? 'OVERDRIVE' : 'UPGRADE',
      rarity: nextLv === 3 ? 'legendary' : 'epic',
      cost: getShopPrice(
        nextLv === 3 ? SHOP_CONFIG.classUpgrade3Price : SHOP_CONFIG.classUpgrade2Price,
        campaign.heatLevel ?? 0
      ),
      stats: [
        `LV.${slot.level} → LV.${nextLv}`,
        ...(elemChip ? [elemChip] : []),
        cfg.role.toUpperCase(),
      ],
      sold: false,
      droneId: slot.id,
    };
  }
  const id = pickOne(recruitable);
  const cfg = DRONE_CONFIGS[id];
  const elemChip =
    cfg.innateElement === 'hero'
      ? 'HERO ELEM'
      : cfg.innateElement === 'corrosive' && id === 'magnet_scrap_bot'
        ? '☣ CORR LV.2+'
        : cfg.innateElement
          ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
          : null;
  return {
    id: `shop-${shopOfferUid++}`,
    kind: 'drone',
    title: cfg.name,
    subtitle: cfg.description,
    badge: 'DRONE',
    rarity: 'rare',
    cost: getShopPrice(SHOP_CONFIG.classRecruitPrice, campaign.heatLevel ?? 0),
    stats: [cfg.levelStats[1].perkText, ...(elemChip ? [elemChip] : []), cfg.role.toUpperCase()],
    sold: false,
    droneId: id,
  };
}

function makeAugmentOffer(
  usedIds: Set<string>,
  heatLevel: number,
  depth = 1,
  sector = 1
): ShopOffer {
  const augPool = getActiveAugmentPool();
  const pool = augPool.filter((a) => !usedIds.has(a.id));
  const candidates = pool.length > 0 ? pool : augPool;
  const bandWeights = DEPTH_BAND_RARITY_WEIGHTS[getDepthBand(depth, sector)];
  const weights = candidates.map((a) => Math.max(0.35, bandWeights[a.rarity] ?? 5));
  const totalW = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * totalW;
  let aug = candidates[candidates.length - 1];
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      aug = candidates[i];
      break;
    }
  }
  usedIds.add(aug.id);
  return {
    id: `shop-${shopOfferUid++}`,
    kind: 'augment',
    title: aug.title,
    subtitle: aug.description,
    badge: 'AUGMENT',
    rarity: aug.rarity,
    cost: getShopPrice(SHOP_CONFIG.augmentPriceByRarity[aug.rarity], heatLevel),
    stats: [...aug.stats],
    sold: false,
    augmentId: aug.id,
  };
}

function makeBlackMarketOffer(campaign: CampaignRunState, usedIds: Set<string>): ShopOffer {
  const freeByCrown = campaign.relicIds.includes('glitch_crown');
  const glitchAugs = getActiveGlitchedAugmentPool().filter((a) => !usedIds.has(a.id));
  if (glitchAugs.length > 0 && Math.random() < 0.45) {
    const aug = pickOne(glitchAugs);
    usedIds.add(aug.id);
    return {
      id: `shop-${shopOfferUid++}`,
      kind: 'augment',
      title: aug.title,
      subtitle: aug.description,
      badge: 'BLACK-MARKET',
      rarity: 'glitched',
      cost: freeByCrown ? 0 : getShopPrice(SHOP_CONFIG.augmentPriceByRarity.glitched, campaign.heatLevel ?? 0),
      stats: [...aug.stats],
      sold: false,
      isBlackMarket: true,
      augmentId: aug.id,
    };
  }
  return makeWeaponOffer(campaign, 'glitched', true, freeByCrown);
}

/** Generates 4 (+ extraSlots from Garage perk) purchasable Chop Shop neon offers + optional Black-Market Glitch slot. */
export function generateChopShopInventory(
  campaign: CampaignRunState,
  extraSlots = 0,
  options?: { blackMarketUnlocked?: boolean }
): ShopOffer[] {
  const offers: ShopOffer[] = [];
  const usedAugIds = new Set<string>(campaign.augmentIds);
  const heatLevel = campaign.heatLevel ?? 0;

  offers.push(makeWeaponOffer(campaign));
  offers.push(makeWeaponOffer(campaign));

  const classOffer = makeClassOffer(campaign);
  offers.push(classOffer ?? makeAugmentOffer(usedAugIds, heatLevel, campaign.depth, campaign.sector));
  offers.push(makeAugmentOffer(usedAugIds, heatLevel, campaign.depth, campaign.sector));

  for (let i = 0; i < extraSlots; i++) {
    offers.push(
      Math.random() < 0.55
        ? makeWeaponOffer(campaign)
        : makeAugmentOffer(usedAugIds, heatLevel, campaign.depth, campaign.sector)
    );
  }

  if (options?.blackMarketUnlocked || campaign.relicIds.includes('glitch_crown')) {
    offers.push(makeBlackMarketOffer(campaign, usedAugIds));
  }

  return offers;
}
