import { DRONE_CONFIGS, DRONE_IDS, WINGMAN_CONFIGS, WINGMAN_IDS } from './classes';
import { BALANCE } from './balance';
import { ELEMENT_META } from './elements';
import { MANUFACTURER_TABLE } from './weapons';
import { generateWeapon, getActiveAugmentPool, RARITY_TABLE } from '../loot';
import type { CampaignRunState, DroneId, Rarity, Weapon, WingmanId } from '../types';

export const SHOP_CONFIG = {
  weaponPriceByRarity: {
    common: 45,
    uncommon: 75,
    rare: 120,
    epic: 190,
    legendary: 280,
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
  } as Record<Rarity, number>,
  affixRerollCost: 65,
  emergencyRepairCost: 50,
  emergencyRepairPct: 0.3,
  baseTrooperBaseCost: 90,
  baseTrooperCostStep: 55,
  shopRerollScrapCost: 45,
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
  weapon?: Weapon;
  wingmanId?: WingmanId;
  droneId?: DroneId;
  augmentId?: string;
}

let shopOfferUid = 1;

function pickOne<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Escalating Scrap price for +1 Base Starting Trooper at the Chop Shop. */
export function getBaseTrooperShopCost(campaign: CampaignRunState): number {
  const purchased = Math.max(0, campaign.baseStartingTroopers - BALANCE.startingTroopers);
  return SHOP_CONFIG.baseTrooperBaseCost + purchased * SHOP_CONFIG.baseTrooperCostStep;
}

function makeWeaponOffer(campaign: CampaignRunState): ShopOffer {
  const luck = campaign.mods.lootLuckAdd + campaign.weapon.lootLuckBonus;
  const weapon = generateWeapon({
    depth: campaign.depth,
    sector: campaign.sector,
    source: campaign.depth >= 4 ? 'vault' : 'standard',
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
  if (weapon.legendaryLabel) stats.push(weapon.legendaryLabel);
  for (const a of weapon.affixes) {
    if (stats.length >= 4) break;
    stats.push(a.label);
  }
  return {
    id: `shop-${shopOfferUid++}`,
    kind: 'weapon',
    title: weapon.name,
    subtitle: `${RARITY_TABLE[weapon.rarity].label} ${weapon.shortName} · ${maker.code} · ${elemPill}`,
    badge: `${maker.code} ${weapon.shortName}`,
    rarity: weapon.rarity,
    cost: SHOP_CONFIG.weaponPriceByRarity[weapon.rarity],
    stats,
    sold: false,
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
        cost: nextLv === 3 ? SHOP_CONFIG.classUpgrade3Price : SHOP_CONFIG.classUpgrade2Price,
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
      cost: SHOP_CONFIG.classRecruitPrice,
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
      cost: nextLv === 3 ? SHOP_CONFIG.classUpgrade3Price : SHOP_CONFIG.classUpgrade2Price,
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
    cost: SHOP_CONFIG.classRecruitPrice,
    stats: [cfg.levelStats[1].perkText, ...(elemChip ? [elemChip] : []), cfg.role.toUpperCase()],
    sold: false,
    droneId: id,
  };
}

function makeAugmentOffer(usedIds: Set<string>): ShopOffer {
  const augPool = getActiveAugmentPool();
  const pool = augPool.filter((a) => !usedIds.has(a.id));
  const aug = pickOne(pool.length > 0 ? pool : augPool);
  usedIds.add(aug.id);
  return {
    id: `shop-${shopOfferUid++}`,
    kind: 'augment',
    title: aug.title,
    subtitle: aug.description,
    badge: 'AUGMENT',
    rarity: aug.rarity,
    cost: SHOP_CONFIG.augmentPriceByRarity[aug.rarity],
    stats: [...aug.stats],
    sold: false,
    augmentId: aug.id,
  };
}

/** Generates 4 (+ extraSlots from Garage perk) purchasable Chop Shop neon offers. */
export function generateChopShopInventory(
  campaign: CampaignRunState,
  extraSlots = 0
): ShopOffer[] {
  const offers: ShopOffer[] = [];
  const usedAugIds = new Set<string>(campaign.augmentIds);

  offers.push(makeWeaponOffer(campaign));
  offers.push(makeWeaponOffer(campaign));

  const classOffer = makeClassOffer(campaign);
  offers.push(classOffer ?? makeAugmentOffer(usedAugIds));
  offers.push(makeAugmentOffer(usedAugIds));

  for (let i = 0; i < extraSlots; i++) {
    offers.push(Math.random() < 0.55 ? makeWeaponOffer(campaign) : makeAugmentOffer(usedAugIds));
  }

  return offers;
}
