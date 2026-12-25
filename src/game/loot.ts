import type {
  AffixRoll,
  DraftOption,
  DroneId,
  DroneSlot,
  LegendaryHookId,
  PassiveAugment,
  Rarity,
  Weapon,
  WeaponArchetypeId,
  WingmanId,
  WingmanSlot,
} from './types';
import {
  AFFIX_POOL,
  BASE_RARITY_WEIGHTS,
  RARITY_ORDER,
  RARITY_TABLE,
  WEAPON_ARCHETYPE_LIST,
  WEAPON_ARCHETYPES,
} from './config/weapons';
import type { AffixConfig } from './config/weapons';
import {
  DRONE_CONFIGS,
  DRONE_IDS,
  PASSIVE_AUGMENTS,
  WINGMAN_CONFIGS,
  WINGMAN_IDS,
} from './config/classes';

export { RARITY_ORDER, RARITY_TABLE } from './config/weapons';

export interface GenerateWeaponOptions {
  powerLevel?: number;
  forcedRarity?: Rarity;
  forcedArchetype?: WeaponArchetypeId;
  minRarity?: Rarity;
  lootLuckBonus?: number;
}

export interface SynthDraftContext {
  powerLevel: number;
  lootLuckBonus: number;
  currentWeapon: Weapon;
  wingmen: WingmanSlot[];
  drones: DroneSlot[];
}

const ARCHETYPE_BASE_BADGES: Record<WeaponArchetypeId, [string, string]> = {
  pulse_repeater: ['TWIN-BOLT', '+GATE'],
  prism_scattergun: ['WIDE CONE', 'SWARM'],
  volt_rail_lance: ['SHIELD-PIERCE', 'HI-CRIT'],
  gyro_rocket_pod: ['AOE BLAST', '+VAULT'],
};

const LEGENDARY_HOOK_BADGES: Record<LegendaryHookId, string> = {
  crit_split_3: 'SOLAR SPLIT',
  prism_nova_burst: 'NOVA WAVE',
  rail_hyper_overcharge: 'OVERCHARGE',
  gyro_cluster_mini: 'CLUSTER',
};

let weaponUid = 1;
let draftUid = 1;

function pick<T>(list: readonly T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function rollInt(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(Math.random() * (max - min + 1));
}

function pickDistinctWeightedAffixes(count: number): AffixConfig[] {
  if (count <= 0) return [];
  const pool = [...AFFIX_POOL];
  const chosen: AffixConfig[] = [];

  for (let i = 0; i < count && pool.length > 0; i++) {
    const totalWeight = pool.reduce((sum, item) => sum + item.weight, 0);
    let r = Math.random() * totalWeight;
    let chosenIdx = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      r -= pool[j].weight;
      if (r <= 0) {
        chosenIdx = j;
        break;
      }
    }
    chosen.push(pool[chosenIdx]);
    pool.splice(chosenIdx, 1);
  }

  return chosen;
}

/**
 * Rolls a weapon/crate rarity tier using BASE_RARITY_WEIGHTS shifted upward
 * by powerLevel (0..3+) and lootLuckBonus (e.g. +0.3 boosts rare/epic/legendary).
 */
export function rollRarity(powerLevel: number, lootLuckBonus = 0, minRarity?: Rarity): Rarity {
  const pl = Math.max(0, Math.min(powerLevel, 6));
  const luck = Math.max(0, lootLuckBonus);

  const weights: Record<Rarity, number> = {
    common: Math.max(4, BASE_RARITY_WEIGHTS.common - pl * 6.5 - luck * 18),
    uncommon: Math.max(10, BASE_RARITY_WEIGHTS.uncommon - pl * 2.5 - luck * 8),
    rare: BASE_RARITY_WEIGHTS.rare + pl * 4.5 + luck * 14,
    epic: BASE_RARITY_WEIGHTS.epic + pl * 4.2 + luck * 15,
    legendary: BASE_RARITY_WEIGHTS.legendary + pl * 2.5 + luck * 11,
  };

  const minIdx = minRarity ? Math.max(0, RARITY_ORDER.indexOf(minRarity)) : 0;
  let total = 0;
  for (let i = 0; i < RARITY_ORDER.length; i++) {
    const r = RARITY_ORDER[i];
    if (i < minIdx) {
      weights[r] = 0;
    } else {
      total += weights[r];
    }
  }

  if (total <= 0) {
    return RARITY_ORDER[minIdx];
  }

  let roll = Math.random() * total;
  for (let i = minIdx; i < RARITY_ORDER.length; i++) {
    const rarity = RARITY_ORDER[i];
    roll -= weights[rarity];
    if (roll <= 0) return rarity;
  }

  return RARITY_ORDER[RARITY_ORDER.length - 1];
}

/**
 * Computes effective DPS score for weapon comparisons and HUD readouts.
 * Supports >100% crit chance (Overcrit tier adds an additional (critMult - 1) tier).
 */
export function computeWeaponDps(w: Weapon): number {
  const critClamped = Math.max(0, w.critChance);
  const normalCritTier = Math.min(1, critClamped);
  const overcritTier = Math.max(0, critClamped - 1);
  const critFactor = 1 + normalCritTier * (w.critMult - 1) + overcritTier * (w.critMult - 1);

  const pierceBonus = w.pierce * 0.12 + (w.piercesShields ? 0.06 : 0);
  const blastBonus = w.blastRadius > 0 ? 0.14 + Math.min(0.24, w.blastRadius / 260) : 0;
  const vaultBonus = Math.max(0, w.vaultBreakerMult - 1) * 0.18;
  const gateBonus = Math.max(0, w.gateFlipMult - 1) * 0.14;
  const squadBonus = Math.max(0, w.squadFireRateBonus) * 0.22;
  const legendaryBonus = w.legendaryHook ? 0.28 : 0;

  const utilityBonus = 1 + pierceBonus + blastBonus + vaultBonus + gateBonus + squadBonus + legendaryBonus;

  return Math.round(w.damage * w.pellets * w.fireRate * critFactor * utilityBonus);
}

/**
 * Creates the balanced starter Common Pulse Repeater (0 affixes).
 */
export function createStarterWeapon(): Weapon {
  const cfg = WEAPON_ARCHETYPES.pulse_repeater;
  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: cfg.displayName,
    shortName: cfg.shortName,
    archetype: 'pulse_repeater',
    rarity: 'common',
    level: 1,
    damage: cfg.baseDamage,
    fireRate: cfg.fireRate,
    pellets: cfg.pellets,
    spreadRad: cfg.spreadRad,
    bulletSpeed: cfg.bulletSpeed,
    pierce: cfg.pierce,
    piercesShields: cfg.piercesShields,
    critChance: cfg.critChance,
    critMult: cfg.critMult,
    blastRadius: cfg.blastRadius,
    gateFlipMult: cfg.gateFlipMult,
    vaultBreakerMult: cfg.vaultBreakerMult,
    squadFireRateBonus: 0,
    lootLuckBonus: 0,
    scrapGainBonus: 0,
    affixes: [],
    tagBadges: ['TWIN-BOLT', '+GATE'],
    legendaryHook: null,
    legendaryLabel: null,
    dps: 0,
    salvageValue: RARITY_TABLE.common.salvageScrap,
  };
  weapon.dps = computeWeaponDps(weapon);
  return weapon;
}

function applyAffixToWeapon(weapon: Weapon, affixCfg: AffixConfig, value: number): void {
  switch (affixCfg.id) {
    case 'damage_pct':
      weapon.damage = round1(weapon.damage * (1 + value / 100));
      break;
    case 'fire_rate_pct':
      weapon.fireRate = round2(weapon.fireRate * (1 + value / 100));
      break;
    case 'crit_chance_pct':
      weapon.critChance = round3(weapon.critChance + value / 100);
      break;
    case 'crit_damage_pct':
      weapon.critMult = round2(weapon.critMult + value / 100);
      break;
    case 'multishot':
      weapon.pellets += value;
      if (weapon.archetype === 'volt_rail_lance') {
        weapon.spreadRad = Math.max(weapon.spreadRad, 0.032);
      } else {
        weapon.spreadRad = Math.max(weapon.spreadRad, 0.06);
      }
      break;
    case 'pierce':
      weapon.pierce += value;
      if (weapon.pierce >= 2 || weapon.archetype === 'volt_rail_lance') {
        weapon.piercesShields = true;
      }
      break;
    case 'blast_radius':
      weapon.blastRadius += value;
      break;
    case 'gate_flip_speed':
      weapon.gateFlipMult = round2(weapon.gateFlipMult + value / 100);
      break;
    case 'vault_breaker':
      weapon.vaultBreakerMult = round2(weapon.vaultBreakerMult + value / 100);
      break;
    case 'squad_fire_rate':
      weapon.squadFireRateBonus = round3(weapon.squadFireRateBonus + value / 100);
      break;
    case 'loot_luck':
      weapon.lootLuckBonus = round3(weapon.lootLuckBonus + value / 100);
      break;
    case 'scrap_gain':
      weapon.scrapGainBonus = round3(weapon.scrapGainBonus + value / 100);
      break;
  }
}

function buildTagBadges(weapon: Weapon): string[] {
  const badges: string[] = [];

  if (weapon.legendaryHook) {
    badges.push(LEGENDARY_HOOK_BADGES[weapon.legendaryHook]);
    if (weapon.affixes.length > 0) {
      badges.push(weapon.affixes[0].badge);
    }
    return badges;
  }

  for (const affix of weapon.affixes) {
    if (badges.length >= 2) break;
    if (!badges.includes(affix.badge)) {
      badges.push(affix.badge);
    }
  }

  const baseDefaults = ARCHETYPE_BASE_BADGES[weapon.archetype];
  if (badges.length === 0) {
    return [baseDefaults[0], baseDefaults[1]];
  }
  if (badges.length === 1) {
    const fallback = baseDefaults[1] !== badges[0] ? baseDefaults[1] : baseDefaults[0];
    if (fallback !== badges[0]) {
      badges.push(fallback);
    }
  }

  return badges;
}

/**
 * Generates a rolled RPG weapon across the 4 Phase 1 archetypes with rarity-scaled
 * stats, distinct affixes, Legendary archetype hooks, readable drop badges, and salvage scrap.
 */
export function generateWeapon(options?: GenerateWeaponOptions): Weapon {
  const powerLevel = Math.max(0, options?.powerLevel ?? 0);
  const lootLuckBonus = options?.lootLuckBonus ?? 0;
  const rarity = options?.forcedRarity ?? rollRarity(powerLevel, lootLuckBonus, options?.minRarity);
  const archetypeId = options?.forcedArchetype ?? pick(WEAPON_ARCHETYPE_LIST);

  const cfg = WEAPON_ARCHETYPES[archetypeId];
  const meta = RARITY_TABLE[rarity];
  const rarityIdx = RARITY_ORDER.indexOf(rarity);

  const level = Math.max(1, Math.round(powerLevel) + 1);
  const powerScale = 1 + powerLevel * 0.22;
  const variance = 0.94 + Math.random() * 0.14;

  const baseDamage = Math.max(4, round1(cfg.baseDamage * meta.damageMult * powerScale * variance));
  const baseFireRate = round2(cfg.fireRate * (1 + rarityIdx * 0.04));
  const baseCritChance = round3(cfg.critChance + meta.critBonus);
  const baseCritMult = round2(cfg.critMult + rarityIdx * 0.08);

  const model = pick(cfg.models);
  const prefix = pick(cfg.prefixes);
  const generatedName =
    rarity === 'legendary' ? cfg.legendaryName : rarityIdx >= 1 ? `${prefix} ${model}` : model;

  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: generatedName,
    shortName: cfg.shortName,
    archetype: archetypeId,
    rarity,
    level,
    damage: baseDamage,
    fireRate: baseFireRate,
    pellets: cfg.pellets,
    spreadRad: cfg.spreadRad,
    bulletSpeed: cfg.bulletSpeed,
    pierce: cfg.pierce,
    piercesShields: cfg.piercesShields,
    critChance: baseCritChance,
    critMult: baseCritMult,
    blastRadius: cfg.blastRadius,
    gateFlipMult: cfg.gateFlipMult,
    vaultBreakerMult: cfg.vaultBreakerMult,
    squadFireRateBonus: 0,
    lootLuckBonus: 0,
    scrapGainBonus: 0,
    affixes: [],
    tagBadges: [],
    legendaryHook: rarity === 'legendary' ? cfg.legendaryHook : null,
    legendaryLabel: rarity === 'legendary' ? cfg.legendaryLabel : null,
    dps: 0,
    salvageValue: Math.round(meta.salvageScrap * (1 + powerLevel * 0.18)),
  };

  const rolledAffixConfigs = pickDistinctWeightedAffixes(meta.affixSlots);
  const affixes: AffixRoll[] = [];
  for (const affixCfg of rolledAffixConfigs) {
    const val = rollInt(affixCfg.minByRarity[rarity], affixCfg.maxByRarity[rarity]);
    if (val <= 0) continue;
    applyAffixToWeapon(weapon, affixCfg, val);
    affixes.push({
      id: affixCfg.id,
      badge: affixCfg.badge,
      label: affixCfg.formatLabel(val),
      value: val,
    });
  }

  // Ensure Rail-Lance or high-pierce weapons always punch through shields
  if (weapon.pierce >= 2 || weapon.archetype === 'volt_rail_lance') {
    weapon.piercesShields = true;
  }

  weapon.affixes = affixes;
  weapon.tagBadges = buildTagBadges(weapon);
  weapon.dps = computeWeaponDps(weapon);
  return weapon;
}

// ---------- Synth-Terminal 3-Card Draft Generator (P1-5) ----------

function makeWingmanCard(wingmanId: WingmanId, existing?: WingmanSlot): DraftOption {
  const cfg = WINGMAN_CONFIGS[wingmanId];
  if (existing) {
    const nextLv = Math.min(3, existing.level + 1) as 2 | 3;
    const statsCfg = cfg.levelStats[nextLv];
    const isOverdrive = nextLv === 3;
    const baseDps = Math.round(statsCfg.damage * statsCfg.pellets * statsCfg.fireRate);
    return {
      id: `draft-${draftUid++}`,
      kind: 'wingman',
      title: `${cfg.name} Lv.${nextLv}`,
      subtitle: statsCfg.perkText,
      rarity: isOverdrive ? 'legendary' : 'epic',
      badge: isOverdrive ? 'LV.3 OVERDRIVE' : 'UPGRADE LV.2',
      stats: [`LV.${existing.level} → LV.${nextLv}`, `${baseDps} BASE DPS`, cfg.role.toUpperCase()],
      isUpgrade: true,
      upgradeLevel: nextLv,
      wingmanId,
    };
  }

  const lv1 = cfg.levelStats[1];
  const baseDps = Math.round(lv1.damage * lv1.pellets * lv1.fireRate);
  return {
    id: `draft-${draftUid++}`,
    kind: 'wingman',
    title: cfg.name,
    subtitle: cfg.description,
    rarity: 'rare',
    badge: 'NEW WINGMAN',
    stats: [lv1.perkText, `${baseDps} BASE DPS`, cfg.role.toUpperCase()],
    isUpgrade: false,
    upgradeLevel: 1,
    wingmanId,
  };
}

function makeDroneCard(droneId: DroneId, existing?: DroneSlot): DraftOption {
  const cfg = DRONE_CONFIGS[droneId];
  if (existing) {
    const nextLv = Math.min(3, existing.level + 1) as 2 | 3;
    const statsCfg = cfg.levelStats[nextLv];
    const isOverdrive = nextLv === 3;
    const secondStat =
      statsCfg.luckBonus > 0
        ? `+${Math.round(statsCfg.luckBonus * 100)}% LOOT LUCK`
        : `${Math.round(statsCfg.damage * statsCfg.fireRate)} ZAP DPS`;
    return {
      id: `draft-${draftUid++}`,
      kind: 'drone',
      title: `${cfg.name} Lv.${nextLv}`,
      subtitle: statsCfg.perkText,
      rarity: isOverdrive ? 'legendary' : 'epic',
      badge: isOverdrive ? 'LV.3 OVERDRIVE' : 'UPGRADE LV.2',
      stats: [`LV.${existing.level} → LV.${nextLv}`, secondStat, cfg.role.toUpperCase()],
      isUpgrade: true,
      upgradeLevel: nextLv,
      droneId,
    };
  }

  const lv1 = cfg.levelStats[1];
  const secondStat =
    lv1.luckBonus > 0
      ? `+${Math.round(lv1.luckBonus * 100)}% LOOT LUCK`
      : `${Math.round(lv1.damage * lv1.fireRate)} ZAP DPS`;
  return {
    id: `draft-${draftUid++}`,
    kind: 'drone',
    title: cfg.name,
    subtitle: cfg.description,
    rarity: 'rare',
    badge: 'NEW DRONE',
    stats: [lv1.perkText, secondStat, cfg.role.toUpperCase()],
    isUpgrade: false,
    upgradeLevel: 1,
    droneId,
  };
}

function makeAugmentCard(aug: PassiveAugment): DraftOption {
  return {
    id: `draft-${draftUid++}`,
    kind: 'augment',
    title: aug.title,
    subtitle: aug.description,
    rarity: aug.rarity,
    badge: aug.rarity === 'legendary' ? 'LEGENDARY AUGMENT' : 'PASSIVE AUGMENT',
    stats: [...aug.stats],
    augmentId: aug.id,
  };
}

function makeWeaponCard(weapon: Weapon, currentWeapon: Weapon): DraftOption {
  const delta = weapon.dps - currentWeapon.dps;
  const deltaPct = currentWeapon.dps > 0 ? Math.round((delta / currentWeapon.dps) * 100) : 0;
  const sign = delta >= 0 ? '+' : '';
  const dpsLine = `${weapon.dps} DPS (${sign}${delta} / ${sign}${deltaPct}%)`;

  const stats: string[] = [dpsLine];
  if (weapon.legendaryLabel) {
    stats.push(weapon.legendaryLabel);
  }
  for (const affix of weapon.affixes) {
    if (stats.length >= 3) break;
    stats.push(affix.label);
  }
  if (stats.length < 2) {
    stats.push(`CRIT ${Math.round(weapon.critChance * 100)}% · x${weapon.critMult.toFixed(1)}`);
  }

  return {
    id: `draft-${draftUid++}`,
    kind: 'weapon',
    title: weapon.name,
    subtitle: WEAPON_ARCHETYPES[weapon.archetype].roleTag,
    rarity: weapon.rarity,
    badge: `${RARITY_TABLE[weapon.rarity].label} ${weapon.shortName}`,
    stats,
    weapon,
  };
}

function pickWingmanOption(
  wingmen: WingmanSlot[],
  usedKeys: Set<string>
): { option: DraftOption; key: string } | null {
  const ownedIds = new Set(wingmen.map((w) => w.id));
  const upgradeable = wingmen.filter((w) => w.level < 3 && !usedKeys.has(`wingman:${w.id}`));
  const canRecruit = wingmen.length < 2;
  const recruitable = canRecruit
    ? WINGMAN_IDS.filter((id) => !ownedIds.has(id) && !usedKeys.has(`wingman:${id}`))
    : [];

  if (upgradeable.length === 0 && recruitable.length === 0) return null;

  // Strongly favor upgrading an existing slot when available, while still offering recruits into empty slots
  const pickUpgrade =
    upgradeable.length > 0 && (recruitable.length === 0 || Math.random() < 0.62);

  if (pickUpgrade) {
    const slot = pick(upgradeable);
    return { option: makeWingmanCard(slot.id, slot), key: `wingman:${slot.id}` };
  }

  const recruitId = pick(recruitable);
  return { option: makeWingmanCard(recruitId), key: `wingman:${recruitId}` };
}

function pickDroneOption(
  drones: DroneSlot[],
  usedKeys: Set<string>
): { option: DraftOption; key: string } | null {
  const ownedIds = new Set(drones.map((d) => d.id));
  const upgradeable = drones.filter((d) => d.level < 3 && !usedKeys.has(`drone:${d.id}`));
  const canRecruit = drones.length < 2;
  const recruitable = canRecruit
    ? DRONE_IDS.filter((id) => !ownedIds.has(id) && !usedKeys.has(`drone:${id}`))
    : [];

  if (upgradeable.length === 0 && recruitable.length === 0) return null;

  const pickUpgrade =
    upgradeable.length > 0 && (recruitable.length === 0 || Math.random() < 0.62);

  if (pickUpgrade) {
    const slot = pick(upgradeable);
    return { option: makeDroneCard(slot.id, slot), key: `drone:${slot.id}` };
  }

  const recruitId = pick(recruitable);
  return { option: makeDroneCard(recruitId), key: `drone:${recruitId}` };
}

function pickAugmentOption(
  usedKeys: Set<string>,
  preferHighTier: boolean,
  legendaryOnly = false
): { option: DraftOption; key: string } | null {
  const available = PASSIVE_AUGMENTS.filter((a) => !usedKeys.has(`augment:${a.id}`));
  if (available.length === 0) return null;

  if (legendaryOnly) {
    const legendaries = available.filter((a) => a.rarity === 'legendary');
    if (legendaries.length > 0) {
      const chosen = pick(legendaries);
      return { option: makeAugmentCard(chosen), key: `augment:${chosen.id}` };
    }
  }

  if (preferHighTier) {
    const highTier = available.filter((a) => a.rarity === 'legendary' || a.rarity === 'epic');
    if (highTier.length > 0 && Math.random() < 0.78) {
      const chosen = pick(highTier);
      return { option: makeAugmentCard(chosen), key: `augment:${chosen.id}` };
    }
  }

  const chosen = pick(available);
  return { option: makeAugmentCard(chosen), key: `augment:${chosen.id}` };
}

function generateCuratedWeaponCard(ctx: SynthDraftContext): DraftOption {
  const otherArchetypes = WEAPON_ARCHETYPE_LIST.filter((a) => a !== ctx.currentWeapon.archetype);
  const currentRarityIdx = RARITY_ORDER.indexOf(ctx.currentWeapon.rarity);

  // Prefer a fresh archetype (~80%) or push rarity higher on same archetype
  const pickDifferentArchetype = otherArchetypes.length > 0 && Math.random() < 0.8;
  const forcedArchetype = pickDifferentArchetype
    ? pick(otherArchetypes)
    : ctx.currentWeapon.archetype;

  let minRarity: Rarity = ctx.powerLevel >= 2 ? 'epic' : 'rare';
  if (!pickDifferentArchetype && currentRarityIdx >= RARITY_ORDER.indexOf('rare')) {
    minRarity = RARITY_ORDER[Math.min(RARITY_ORDER.length - 1, currentRarityIdx + 1)];
  }

  const weapon = generateWeapon({
    powerLevel: ctx.powerLevel + 0.35,
    forcedArchetype,
    minRarity,
    lootLuckBonus: ctx.lootLuckBonus + 0.35,
  });

  return makeWeaponCard(weapon, ctx.currentWeapon);
}

/**
 * Generates exactly 3 distinct Synth-Terminal Draft cards (P1-5):
 * - Card 1: Wingman or Drone slot (strongly favors Lv.1→2 / Lv.2→3 OVERDRIVE upgrades or empty-slot recruits; falls back to Legendary Augment if all 4 slots are Lv.3).
 * - Card 2: Opposite-category Class Slot if available, OR high-tier Passive Augment.
 * - Card 3: Curated high-tier Weapon (Rare/Epic/Legendary with DPS delta readout) OR Passive Augment.
 */
export function generateSynthTerminalDraft(ctx: SynthDraftContext): DraftOption[] {
  const cards: DraftOption[] = [];
  const usedKeys = new Set<string>();

  const pushEntry = (entry: { option: DraftOption; key: string } | null): boolean => {
    if (!entry || usedKeys.has(entry.key)) return false;
    usedKeys.add(entry.key);
    cards.push(entry.option);
    return true;
  };

  // --- Card 1: Primary Class Slot (Wingman or Drone) ---
  const wingmanAvailable =
    ctx.wingmen.length < 2 || ctx.wingmen.some((w) => w.level < 3);
  const droneAvailable =
    ctx.drones.length < 2 || ctx.drones.some((d) => d.level < 3);

  let card1Category: 'wingman' | 'drone' | null = null;
  if (wingmanAvailable && droneAvailable) {
    // Slightly lean toward whichever category has fewer total slots so early builds round out
    if (ctx.wingmen.length < ctx.drones.length) {
      card1Category = Math.random() < 0.65 ? 'wingman' : 'drone';
    } else if (ctx.drones.length < ctx.wingmen.length) {
      card1Category = Math.random() < 0.65 ? 'drone' : 'wingman';
    } else {
      card1Category = Math.random() < 0.5 ? 'wingman' : 'drone';
    }
  } else if (wingmanAvailable) {
    card1Category = 'wingman';
  } else if (droneAvailable) {
    card1Category = 'drone';
  }

  if (card1Category === 'wingman') {
    pushEntry(pickWingmanOption(ctx.wingmen, usedKeys));
  } else if (card1Category === 'drone') {
    pushEntry(pickDroneOption(ctx.drones, usedKeys));
  } else {
    // All 4 slots are Lv.3 OVERDRIVE -> offer a Legendary Passive Augment
    pushEntry(pickAugmentOption(usedKeys, true, true));
  }

  // --- Card 2: Opposite Class Slot OR High-Tier Passive Augment ---
  const totalSlotsFilled = ctx.wingmen.length + ctx.drones.length;
  const preferSecondClass = totalSlotsFilled < 3 ? 0.78 : 0.58;
  let addedCard2 = false;

  if (card1Category !== null && Math.random() < preferSecondClass) {
    const oppositeEntry =
      card1Category === 'wingman'
        ? pickDroneOption(ctx.drones, usedKeys)
        : pickWingmanOption(ctx.wingmen, usedKeys);
    addedCard2 = pushEntry(oppositeEntry);

    if (!addedCard2) {
      const sameEntry =
        card1Category === 'wingman'
          ? pickWingmanOption(ctx.wingmen, usedKeys)
          : pickDroneOption(ctx.drones, usedKeys);
      addedCard2 = pushEntry(sameEntry);
    }
  }

  if (!addedCard2) {
    addedCard2 = pushEntry(pickAugmentOption(usedKeys, true, false));
  }
  if (!addedCard2) {
    pushEntry(pickWingmanOption(ctx.wingmen, usedKeys) ?? pickDroneOption(ctx.drones, usedKeys));
  }

  // --- Card 3: Curated High-Tier Weapon OR Passive Augment ---
  const card2WasAugment = cards.some((c) => c.kind === 'augment');
  const offerCuratedWeapon = card2WasAugment || Math.random() < 0.76;

  if (offerCuratedWeapon) {
    const weaponCard = generateCuratedWeaponCard(ctx);
    usedKeys.add(`weapon:${weaponCard.weapon?.id ?? weaponCard.id}`);
    cards.push(weaponCard);
  } else {
    const augEntry = pickAugmentOption(usedKeys, true, false);
    if (!pushEntry(augEntry)) {
      const weaponCard = generateCuratedWeaponCard(ctx);
      cards.push(weaponCard);
    }
  }

  // Safety guarantee: always return exactly 3 distinct cards
  while (cards.length < 3) {
    const fallbackAug = pickAugmentOption(usedKeys, false, false);
    if (pushEntry(fallbackAug)) continue;
    const fallbackWeapon = generateCuratedWeaponCard(ctx);
    cards.push(fallbackWeapon);
  }

  return cards.slice(0, 3);
}
