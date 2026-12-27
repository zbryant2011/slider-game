import type {
  AffixRoll,
  BossRelic,
  DepthBand,
  DraftOption,
  DropSource,
  DroneId,
  DroneSlot,
  ElementId,
  GlitchQuirkId,
  LegendaryHookId,
  LootDroughtState,
  PassiveAugment,
  Rarity,
  RarityRollContext,
  Weapon,
  WeaponArchetypeId,
  WingmanId,
  WingmanSlot,
} from './types';
import {
  AFFIX_POOL,
  AUTO_SCRAP_DPS_DROP_THRESHOLD,
  CORE_WEAPON_ARCHETYPES,
  CURATED_CARD_FLOOR_BY_DEPTH,
  CURATED_UPGRADE_FLOOR_CAP,
  DEPTH_BAND_BOUNDS,
  DEPTH_BAND_RARITY_WEIGHTS,
  DROP_SOURCE_MODIFIERS,
  ENCOUNTER_FLOOR_CAP,
  getBonusPelletsForRank,
  getMultishotDamageScale,
  getWeaponLevelDamageMult,
  LOOT_ANTI_DROUGHT,
  LOOT_LUCK_RARITY_SCALING,
  MANUFACTURER_TABLE,
  MAX_MAP_DEPTH,
  MIN_MAP_DEPTH,
  RARITY_ORDER,
  RARITY_TABLE,
  rollWeaponLevel,
  WEAPON_ARCHETYPES,
  WEAPON_LEVEL_SCALING,
} from './config/weapons';
import type { AffixConfig } from './config/weapons';
import {
  ELEMENT_IDS,
  ELEMENT_META,
  KINETIC_DAMAGE_BONUS,
  WEAPON_ELEMENT_ROLL_ODDS,
} from './config/elements';
import {
  GLITCH_AUGMENTS,
  GLITCH_DROP_ODDS,
  GLITCH_QUIRKS,
  GLITCH_QUIRK_IDS,
} from './config/glitch';
import {
  BOSS_RELICS,
  DRONE_CONFIGS,
  DRONE_IDS,
  PASSIVE_AUGMENTS,
  WINGMAN_CONFIGS,
  WINGMAN_IDS,
} from './config/classes';

export {
  ALL_RARITIES,
  AUTO_SCRAP_DPS_DROP_THRESHOLD,
  getBaseNodeWeaponLevel,
  getWeaponLevelDamageMult,
  RARITY_ORDER,
  RARITY_TABLE,
} from './config/weapons';

let weaponPoolResolver: () => WeaponArchetypeId[] = () => CORE_WEAPON_ARCHETYPES;
let bonusAugmentsUnlockedResolver: () => boolean = () => false;
let unlockedArmoryResolver: () => string[] = () => [];
let unlockedContractsResolver: () => string[] = () => [];
let devUnlockAllResolver: () => boolean = () => false;

/** Configures the active weapon drop pool (driven by Neon Garage unlocks / DEV override). */
export function setWeaponPoolResolver(fn: () => WeaponArchetypeId[]): void {
  weaponPoolResolver = fn;
}

export function setBonusAugmentsUnlockedResolver(fn: () => boolean): void {
  bonusAugmentsUnlockedResolver = fn;
}

export function setUnlockedArmoryResolver(fn: () => string[]): void {
  unlockedArmoryResolver = fn;
}

export function setUnlockedContractsResolver(fn: () => string[]): void {
  unlockedContractsResolver = fn;
}

export function setDevUnlockAllResolver(fn: () => boolean): void {
  devUnlockAllResolver = fn;
}

function isPoolEntryUnlocked(entry: {
  garageUnlock?: boolean;
  armoryUnlockId?: string;
  contractUnlockId?: string;
}): boolean {
  if (devUnlockAllResolver()) return true;
  if (entry.garageUnlock && !bonusAugmentsUnlockedResolver()) return false;
  if (entry.armoryUnlockId && !unlockedArmoryResolver().includes(entry.armoryUnlockId)) {
    return false;
  }
  if (entry.contractUnlockId && !unlockedContractsResolver().includes(entry.contractUnlockId)) {
    return false;
  }
  return true;
}

export function getActiveAugmentPool(): PassiveAugment[] {
  return PASSIVE_AUGMENTS.filter((a) => isPoolEntryUnlocked(a));
}

export function getActiveGlitchedAugmentPool(): PassiveAugment[] {
  return GLITCH_AUGMENTS.filter((a) => isPoolEntryUnlocked(a));
}

export function getActiveBossRelicPool(): BossRelic[] {
  return BOSS_RELICS.filter((r) => isPoolEntryUnlocked(r));
}

export function getActiveWeaponPool(): WeaponArchetypeId[] {
  const pool = weaponPoolResolver();
  return pool.length > 0 ? pool : CORE_WEAPON_ARCHETYPES;
}

export interface GenerateWeaponOptions {
  /** Legacy stat scaling hint (level is now driven directly by depth/sector/source unless forcedLevel is set). */
  powerLevel?: number;
  forcedLevel?: number;
  forcedRarity?: Rarity;
  forcedArchetype?: WeaponArchetypeId;
  forcedElement?: ElementId | 'none';
  forcedGlitchQuirk?: GlitchQuirkId;
  allowedArchetypes?: WeaponArchetypeId[];
  minRarity?: Rarity;
  lootLuckBonus?: number;
  depth?: number; // map depth 1..8 (default 1)
  sector?: number; // default 1
  source?: DropSource; // default 'standard'
  /** When supplied, the roll counts toward (and is protected by) the early anti-drought guard. */
  lootGuard?: LootDroughtState | null;
}

export interface SynthDraftContext {
  powerLevel: number;
  lootLuckBonus: number;
  currentWeapon: Weapon;
  wingmen: WingmanSlot[];
  drones: DroneSlot[];
  depth?: number; // default 1
  sector?: number; // default 1
  source?: DropSource; // what opened the terminal (vault / elite / standard)
  lootGuard?: LootDroughtState | null;
  ownedAugmentIds?: string[];
  cardCount?: number;
  banishedKeys?: string[];
}

const ARCHETYPE_BASE_BADGES: Record<WeaponArchetypeId, [string, string]> = {
  pulse_repeater: ['TWIN-BOLT', '+GATE'],
  prism_scattergun: ['WIDE CONE', 'SWARM'],
  volt_rail_lance: ['SHIELD-PIERCE', 'HI-CRIT'],
  gyro_rocket_pod: ['AOE BLAST', '+VAULT'],
  ricochet_disc: ['RICOCHET', 'CROSS-LANE'],
  arc_coil: ['CHAIN-ARC', 'VOLTAIC'],
};

const LEGENDARY_HOOK_BADGES: Record<LegendaryHookId, string> = {
  crit_split_3: 'SOLAR SPLIT',
  prism_nova_burst: 'NOVA WAVE',
  rail_hyper_overcharge: 'OVERCHARGE',
  gyro_cluster_mini: 'CLUSTER',
  disc_bounce_split: 'TRON PRISM',
  arc_overload_burst: 'HYPERDRIVE',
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

/** Clamps a map depth into the valid 1..8 range. */
export function clampDepth(depth: number): number {
  if (!Number.isFinite(depth)) return MIN_MAP_DEPTH;
  return Math.max(MIN_MAP_DEPTH, Math.min(MAX_MAP_DEPTH, Math.round(depth)));
}

/** Resolves the rarity band for a map depth + act/sector (Act 4+ → `endless`). */
export function getDepthBand(depth: number, sector = 1): DepthBand {
  if (sector >= DEPTH_BAND_BOUNDS.endlessFromAct) return 'endless';
  if (sector === 3) return 'act3';
  if (sector === 2) return 'act2';
  const d = clampDepth(depth);
  if (d <= DEPTH_BAND_BOUNDS.act1EarlyMaxDepth) return 'act1_early';
  return 'act1_late';
}

function rarityIndex(r: Rarity | undefined): number {
  return r ? Math.max(0, RARITY_ORDER.indexOf(r)) : 0;
}

function higherRarity(a: Rarity, b: Rarity | undefined): Rarity {
  return rarityIndex(b) > rarityIndex(a) ? (b as Rarity) : a;
}

function lowerRarity(a: Rarity, b: Rarity): Rarity {
  return rarityIndex(b) < rarityIndex(a) ? b : a;
}

/** Fresh anti-drought tracker for a new run. */
export function createLootDroughtState(): LootDroughtState {
  return { consecutiveCommons: 0, sinceRarePlus: 0 };
}

/**
 * Computes raw (unnormalized) rarity weights for a roll: depth-band base table →
 * drop source multipliers → Loot Luck scaling → floors (source floor + ctx.minRarity) zeroed out.
 */
export function computeRarityWeights(ctx: RarityRollContext): Record<Rarity, number> {
  const band = getDepthBand(ctx.depth, ctx.sector);
  const base = DEPTH_BAND_RARITY_WEIGHTS[band];
  const mod = DROP_SOURCE_MODIFIERS[ctx.source ?? 'standard'][band];
  const luck = Math.max(0, Math.min(LOOT_LUCK_RARITY_SCALING.maxLuck, ctx.lootLuck ?? 0));
  const floorIdx = rarityIndex(higherRarity(mod.floor, ctx.minRarity));

  const weights = { ...base };
  for (let i = 0; i < RARITY_ORDER.length; i++) {
    const r = RARITY_ORDER[i];
    if (i < floorIdx) {
      weights[r] = 0;
      continue;
    }
    const luckMult = Math.max(
      LOOT_LUCK_RARITY_SCALING.minMult,
      1 + luck * LOOT_LUCK_RARITY_SCALING.coef[r]
    );
    weights[r] = base[r] * (mod.weightMult[r] ?? 1) * luckMult;
  }
  return weights;
}

/** Normalized rarity probabilities (0..1) for a roll context — handy for DEV readouts. */
export function getRarityOdds(ctx: RarityRollContext): Record<Rarity, number> {
  const w = computeRarityWeights(ctx);
  const total = RARITY_ORDER.reduce((s, r) => s + w[r], 0);
  const odds = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, glitched: 0 } as Record<Rarity, number>;
  if (total <= 0) return odds;
  for (const r of RARITY_ORDER) odds[r] = w[r] / total;
  return odds;
}

/** Extra floor imposed by the soft early anti-drought guard (Act 1, Depth 1..2). */
function getAntiDroughtFloor(ctx: RarityRollContext, guard: LootDroughtState | null | undefined): Rarity | undefined {
  if (!guard) return undefined;
  if (ctx.sector > 1) return undefined;
  if (clampDepth(ctx.depth) > LOOT_ANTI_DROUGHT.maxDepth) return undefined;
  if (guard.sinceRarePlus >= LOOT_ANTI_DROUGHT.rarePityAfter) return 'rare';
  if (guard.consecutiveCommons >= LOOT_ANTI_DROUGHT.maxConsecutiveCommons) return 'uncommon';
  return undefined;
}

/** Records a visible drop outcome into the anti-drought tracker. */
export function recordLootDrop(guard: LootDroughtState, rarity: Rarity): void {
  if (rarity === 'glitched') {
    guard.consecutiveCommons = 0;
    guard.sinceRarePlus = 0;
    return;
  }
  const idx = rarityIndex(rarity);
  guard.consecutiveCommons = idx === 0 ? guard.consecutiveCommons + 1 : 0;
  guard.sinceRarePlus = idx >= rarityIndex('rare') ? 0 : guard.sinceRarePlus + 1;
}

/**
 * Rolls a weapon/crate rarity tier from the Depth-Band Rarity Table (P2-1 / Phase 3),
 * applying drop source modifiers, Loot Luck, floors and (if a guard is supplied)
 * the soft early anti-drought guard. The guard is updated with the result.
 */
export function rollRarity(ctx: RarityRollContext, guard?: LootDroughtState | null): Rarity {
  const droughtFloor = getAntiDroughtFloor(ctx, guard);
  const effectiveCtx: RarityRollContext =
    droughtFloor ? { ...ctx, minRarity: higherRarity(droughtFloor, ctx.minRarity) } : ctx;
  const weights = computeRarityWeights(effectiveCtx);

  let total = 0;
  for (const r of RARITY_ORDER) total += weights[r];

  let result: Rarity = RARITY_ORDER[RARITY_ORDER.length - 1];
  if (total <= 0) {
    result = higherRarity('common', effectiveCtx.minRarity);
  } else {
    let roll = Math.random() * total;
    for (const r of RARITY_ORDER) {
      if (weights[r] <= 0) continue;
      roll -= weights[r];
      if (roll <= 0) {
        result = r;
        break;
      }
    }
  }

  if (guard) recordLootDrop(guard, result);
  return result;
}

/** Wildcard Glitched drop chance for Act 2–3+ Elite / Vault / Boss drops (0% in Act 1). */
export function rollGlitchedWildcard(sector: number, source: DropSource): boolean {
  if (sector < 2) return false;
  if (source !== 'elite' && source !== 'vault' && source !== 'boss') return false;
  const chance = sector >= 3 ? GLITCH_DROP_ODDS.act3PlusWildcard : GLITCH_DROP_ODDS.act2Wildcard;
  return Math.random() < chance;
}

/** Curated Synth-Terminal weapon card floor: Act 1 D1–2 `uncommon`, Act 1 D3–8 `rare`, Act 2 `rare`, Act 3+ `epic`. */
export function getCuratedCardFloor(depth: number, sector = 1): Rarity {
  if (sector >= 3) return 'epic';
  if (sector === 2) return 'rare';
  const d = clampDepth(depth);
  for (const entry of CURATED_CARD_FLOOR_BY_DEPTH) {
    if (d <= entry.maxDepth) return entry.floor;
  }
  return CURATED_CARD_FLOOR_BY_DEPTH[CURATED_CARD_FLOOR_BY_DEPTH.length - 1].floor;
}

/** Clamps a scripted encounter rarity hint (e.g. timeline `minRarity`) to the band's allowed floor cap. */
export function clampEncounterFloor(hint: Rarity | undefined, depth: number, sector = 1): Rarity | undefined {
  if (!hint) return undefined;
  return lowerRarity(hint, ENCOUNTER_FLOOR_CAP[getDepthBand(depth, sector)]);
}

export interface RaritySimulationResult {
  depth: number;
  sector: number;
  band: DepthBand;
  source: DropSource;
  luck: number;
  n: number;
  counts: Record<Rarity, number>;
  pct: Record<Rarity, number>; // 0..100
  glitchedWildcardPct: number;
  elementCounts: Record<ElementId | 'kinetic', number>;
  elementPct: Record<ElementId | 'kinetic', number>; // 0..100
  maxCommonStreak: number;
}

/**
 * Pure Monte-Carlo helper for the DEV drawer "Simulate 1000 Rolls" readout (P2-8 / P3-12) and tuning.
 * Uses a private anti-drought tracker (when `withGuard`) so it never touches live run state.
 */
export function simulateRarityRolls(
  depth: number,
  sector = 1,
  source: DropSource = 'standard',
  luck = 0,
  n = 1000,
  withGuard = true
): RaritySimulationResult {
  const counts = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, glitched: 0 } as Record<Rarity, number>;
  const elementCounts: Record<ElementId | 'kinetic', number> = {
    cryo: 0,
    shock: 0,
    plasma: 0,
    corrosive: 0,
    kinetic: 0,
  };
  const guard = withGuard ? createLootDroughtState() : null;
  const ctx: RarityRollContext = { depth, sector, source, lootLuck: luck };
  let streak = 0;
  let maxCommonStreak = 0;
  let glitchWildcards = 0;
  const total = Math.max(1, Math.floor(n));
  for (let i = 0; i < total; i++) {
    if (rollGlitchedWildcard(sector, source)) {
      glitchWildcards++;
      counts.glitched++;
      const elem = pick(ELEMENT_IDS);
      elementCounts[elem]++;
      streak = 0;
      continue;
    }
    const r = rollRarity(ctx, guard);
    counts[r]++;
    const elem = Math.random() < WEAPON_ELEMENT_ROLL_ODDS[r] ? pick(ELEMENT_IDS) : null;
    elementCounts[elem ?? 'kinetic']++;
    streak = r === 'common' ? streak + 1 : 0;
    if (streak > maxCommonStreak) maxCommonStreak = streak;
  }
  const pct = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, glitched: 0 } as Record<Rarity, number>;
  for (const r of [...RARITY_ORDER, 'glitched'] as Rarity[]) {
    pct[r] = Math.round((counts[r] / total) * 1000) / 10;
  }
  const elementPct: Record<ElementId | 'kinetic', number> = {
    cryo: 0,
    shock: 0,
    plasma: 0,
    corrosive: 0,
    kinetic: 0,
  };
  for (const key of [...ELEMENT_IDS, 'kinetic'] as const) {
    elementPct[key] = Math.round((elementCounts[key] / total) * 1000) / 10;
  }
  return {
    depth: clampDepth(depth),
    sector,
    band: getDepthBand(depth, sector),
    source,
    luck,
    n: total,
    counts,
    pct,
    glitchedWildcardPct: Math.round((glitchWildcards / total) * 1000) / 10,
    elementCounts,
    elementPct,
    maxCommonStreak,
  };
}

/**
 * Computes effective DPS score for weapon comparisons and HUD readouts.
 * Supports >100% crit chance (Overcrit tier adds an additional (critMult - 1) tier).
 */
export function computeWeaponDps(w: Weapon): number {
  const basePellets = WEAPON_ARCHETYPES[w.archetype].pellets;
  const pelletScale = getMultishotDamageScale(basePellets, w.pellets);
  const critClamped = Math.max(0, w.critChance);
  const normalCritTier = Math.min(1, critClamped);
  const overcritTier = Math.max(0, critClamped - 1);
  const critFactor = 1 + normalCritTier * (w.critMult - 1) + overcritTier * (w.critMult * 0.5);

  const pierceBonus = w.pierce * 0.12 + (w.piercesShields ? 0.06 : 0);
  const blastBonus = w.blastRadius > 0 ? 0.22 + Math.min(0.24, w.blastRadius / 240) : 0;
  const archetypeBonus =
    w.archetype === 'arc_coil' ? 0.34 : w.archetype === 'ricochet_disc' ? 0.28 : 0;
  const vaultBonus = Math.max(0, w.vaultBreakerMult - 1) * 0.18;
  const gateBonus = Math.max(0, w.gateFlipMult - 1) * 0.14;
  const squadBonus = Math.max(0, w.squadFireRateBonus) * 0.22;
  const legendaryBonus = w.legendaryHook ? 0.28 : w.glitchQuirk ? 0.2 : 0;

  const utilityBonus =
    1 + pierceBonus + blastBonus + archetypeBonus + vaultBonus + gateBonus + squadBonus + legendaryBonus;

  return Math.round(w.damage * pelletScale * w.pellets * w.fireRate * critFactor * utilityBonus);
}

/**
 * Returns true when a dropped weapon's DPS is more than 20% lower than the currently equipped
 * weapon's DPS (with 1e-9 float tolerance). Glitched weapons are strictly immune to Auto-Scrap.
 */
export function isAutoScrapWeapon(
  dropDps: number,
  equippedDps: number,
  dropRarity?: Rarity
): boolean {
  if (dropRarity === 'glitched') return false;
  if (equippedDps <= 0) return false;
  return (equippedDps - dropDps) / equippedDps > AUTO_SCRAP_DPS_DROP_THRESHOLD + 1e-9;
}

/** Resolves a weapon's element from forced override, archetype innate element, or rarity odds. */
export function rollWeaponElement(
  rarity: Rarity,
  archetype: WeaponArchetypeId,
  forcedElement?: ElementId | 'none'
): ElementId | null {
  if (forcedElement === 'none') return null;
  if (forcedElement) return forcedElement;
  const innate = WEAPON_ARCHETYPES[archetype].innateElement;
  if (innate) return innate;
  return Math.random() < WEAPON_ELEMENT_ROLL_ODDS[rarity] ? pick(ELEMENT_IDS) : null;
}

/** Creates a balanced Common Lv.1 starter weapon (0 affixes) for any archetype. */
export function createStarterWeaponForArchetype(archetype: WeaponArchetypeId): Weapon {
  const cfg = WEAPON_ARCHETYPES[archetype];
  const element = rollWeaponElement('common', archetype);
  const damage =
    element === null ? round1(cfg.baseDamage * (1 + KINETIC_DAMAGE_BONUS)) : cfg.baseDamage;
  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: cfg.displayName,
    shortName: cfg.shortName,
    archetype,
    manufacturer: cfg.manufacturer,
    element,
    rarity: 'common',
    level: 1,
    damage,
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
    tagBadges: [...ARCHETYPE_BASE_BADGES[archetype]],
    legendaryHook: null,
    legendaryLabel: null,
    dps: 0,
    salvageValue: RARITY_TABLE.common.salvageScrap,
  };
  weapon.dps = computeWeaponDps(weapon);
  return weapon;
}

/**
 * Creates the balanced starter Common Pulse Repeater (0 affixes).
 */
export function createStarterWeapon(): Weapon {
  return createStarterWeaponForArchetype('pulse_repeater');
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
      weapon.pellets += getBonusPelletsForRank(WEAPON_ARCHETYPES[weapon.archetype].pellets, value);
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

function applyGlitchQuirkToWeapon(weapon: Weapon, quirkId: GlitchQuirkId): void {
  const meta = GLITCH_QUIRKS[quirkId];
  weapon.glitchQuirk = quirkId;
  weapon.glitchQuirkName = meta.name;
  weapon.glitchQuirkLabel = meta.label;
  weapon.glitchUpside = meta.upside;
  weapon.glitchCurse = meta.curse;

  switch (quirkId) {
    case 'sine_wave_overdrive':
      weapon.pellets += 2;
      weapon.fireRate = round2(weapon.fireRate * 1.25);
      weapon.spreadRad = Math.max(weapon.spreadRad, 0.08);
      break;
    case 'glass_overclock':
      weapon.damage = round1(weapon.damage * 1.65);
      weapon.critChance = round3(weapon.critChance + 0.2);
      break;
    case 'blood_siphon_cap':
      weapon.critMult = round2(weapon.critMult + 0.45);
      break;
    case 'volatile_chamber':
      weapon.blastRadius = Math.max(48, Math.round(Math.max(32, weapon.blastRadius) * 1.5));
      weapon.spreadRad = Math.max(weapon.spreadRad, 0.16);
      break;
    case 'ricochet_virus':
      weapon.damage = round1(weapon.damage * 0.9);
      break;
    case 'scrap_fueled_core':
      // Dynamic DMG boost & auto-scrap penalty applied inside engine
      break;
    case 'hyper_recoil_loop':
      weapon.fireRate = round2(weapon.fireRate * 1.55);
      weapon.gateFlipMult = round2(weapon.gateFlipMult + 0.2);
      break;
    case 'trooper_overfeed':
      weapon.squadFireRateBonus = round3(weapon.squadFireRateBonus + 0.4);
      weapon.damage = round1(weapon.damage * 0.85);
      break;
  }
}

function buildTagBadges(weapon: Weapon): string[] {
  const badges: string[] = [];

  if (weapon.glitchQuirk) {
    badges.push(GLITCH_QUIRKS[weapon.glitchQuirk].shortBadge);
    if (weapon.affixes.length > 0) {
      badges.push(weapon.affixes[0].badge);
    }
    return badges;
  }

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

/** Steps a rarity up (or down if negative) within RARITY_ORDER, preserving glitched as-is. */
export function bumpRarity(rarity: Rarity, steps = 1): Rarity {
  if (rarity === 'glitched') return 'glitched';
  const idx = rarityIndex(rarity);
  const next = Math.max(0, Math.min(RARITY_ORDER.length - 1, idx + Math.round(steps)));
  return RARITY_ORDER[next];
}

/** Returns a safe copy of a weapon (cloned arrays) so run state does not alias live engine state. */
export function cloneWeapon(w: Weapon): Weapon {
  return {
    ...w,
    affixes: w.affixes.map((a) => ({ ...a })),
    tagBadges: [...w.tagBadges],
  };
}

/** Infuses or swaps a weapon's element directly (Service Bay / Chop Shop / Starter Capacitor). */
export function infuseWeaponElement(weapon: Weapon, element: ElementId): Weapon {
  const next = cloneWeapon(weapon);
  if (next.element === null) {
    // Strip the +8% Kinetic bonus when infusing an element onto a Kinetic weapon
    next.damage = Math.max(4, round1(next.damage / (1 + KINETIC_DAMAGE_BONUS)));
  }
  next.element = element;
  next.dps = computeWeaponDps(next);
  return next;
}

/** Corrupts an existing weapon into Glitch Crimson rarity while keeping its archetype & element. */
export function corruptWeaponToGlitched(
  weapon: Weapon,
  forcedQuirk?: GlitchQuirkId
): Weapon {
  const next = cloneWeapon(weapon);
  next.rarity = 'glitched';
  if (next.element === null) {
    next.element = WEAPON_ARCHETYPES[next.archetype].innateElement ?? pick(ELEMENT_IDS);
  }
  next.legendaryHook = null;
  next.legendaryLabel = null;
  next.name = `GLITCHED ${WEAPON_ARCHETYPES[next.archetype].shortName}`;
  if (next.affixes.length < 2) {
    const existingIds = new Set(next.affixes.map((a) => a.id));
    const candidates = AFFIX_POOL.filter((a) => !existingIds.has(a.id));
    while (next.affixes.length < 2 && candidates.length > 0) {
      const idx = Math.floor(Math.random() * candidates.length);
      const affixCfg = candidates.splice(idx, 1)[0];
      const val = rollInt(affixCfg.minByRarity.glitched, affixCfg.maxByRarity.glitched);
      if (val > 0) {
        applyAffixToWeapon(next, affixCfg, val);
        next.affixes.push({
          id: affixCfg.id,
          badge: affixCfg.badge,
          label: affixCfg.formatLabel(val),
          value: val,
        });
      }
    }
  }
  const quirk = forcedQuirk ?? pick(GLITCH_QUIRK_IDS);
  applyGlitchQuirkToWeapon(next, quirk);
  next.damage = round1(next.damage * 1.15);
  next.tagBadges = buildTagBadges(next);
  next.salvageValue = Math.max(next.salvageValue, RARITY_TABLE.glitched.salvageScrap);
  next.dps = computeWeaponDps(next);
  return next;
}

/**
 * Generates a rolled RPG weapon across the active archetypes with rarity-scaled
 * stats, distinct affixes, Legendary archetype hooks or Glitched Quirks, readable drop badges, and salvage scrap.
 */
export function generateWeapon(options?: GenerateWeaponOptions): Weapon {
  const depth = clampDepth(options?.depth ?? 1);
  const sector = Math.max(1, options?.sector ?? 1);
  const source: DropSource = options?.source ?? 'standard';
  const _legacyPower = options?.powerLevel;
  void _legacyPower;
  const lootLuckBonus = options?.lootLuckBonus ?? 0;
  const rarity: Rarity =
    options?.forcedRarity ??
    (rollGlitchedWildcard(sector, source)
      ? 'glitched'
      : rollRarity(
          { depth, sector, source, lootLuck: lootLuckBonus, minRarity: options?.minRarity },
          options?.lootGuard
        ));
  const pool = options?.allowedArchetypes ?? getActiveWeaponPool();
  const archetypeId = options?.forcedArchetype ?? pick(pool);

  const cfg = WEAPON_ARCHETYPES[archetypeId];
  const meta = RARITY_TABLE[rarity];
  const isGlitched = rarity === 'glitched';
  const rarityIdx = isGlitched ? 3 : RARITY_ORDER.indexOf(rarity);

  const level =
    options?.forcedLevel !== undefined
      ? Math.max(1, Math.round(options.forcedLevel))
      : rollWeaponLevel(depth, sector, source);
  const levelScale = getWeaponLevelDamageMult(level);
  const variance = 0.96 + Math.random() * 0.08;

  const element = rollWeaponElement(rarity, archetypeId, options?.forcedElement);
  const rawDamage = Math.max(4, round1(cfg.baseDamage * meta.damageMult * levelScale * variance));
  const baseDamage =
    element === null ? round1(rawDamage * (1 + KINETIC_DAMAGE_BONUS)) : rawDamage;
  const baseFireRate = round2(cfg.fireRate * (1 + rarityIdx * 0.04));
  const baseCritChance = round3(cfg.critChance + meta.critBonus);
  const baseCritMult = round2(cfg.critMult + rarityIdx * 0.08);

  const model = pick(cfg.models);
  const prefix = pick(cfg.prefixes);
  const generatedName = isGlitched
    ? `ERR//${cfg.shortName} ${Math.floor(10 + Math.random() * 89)}`
    : rarity === 'legendary'
      ? cfg.legendaryName
      : rarityIdx >= 1
        ? `${prefix} ${model}`
        : model;

  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: generatedName,
    shortName: cfg.shortName,
    archetype: archetypeId,
    manufacturer: cfg.manufacturer,
    element,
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
    salvageValue: Math.round(meta.salvageScrap * (1 + (level - 1) * WEAPON_LEVEL_SCALING.salvagePerLevel)),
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

  if (isGlitched) {
    const quirk = options?.forcedGlitchQuirk ?? pick(GLITCH_QUIRK_IDS);
    applyGlitchQuirkToWeapon(weapon, quirk);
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
  const elemChip = cfg.innateElement
    ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
    : null;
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
      stats: [
        `LV.${existing.level} → LV.${nextLv}`,
        `${baseDps} BASE DPS`,
        ...(elemChip ? [elemChip] : []),
        cfg.role.toUpperCase(),
      ],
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
    stats: [
      lv1.perkText,
      `${baseDps} BASE DPS`,
      ...(elemChip ? [elemChip] : []),
      cfg.role.toUpperCase(),
    ],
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
    const elemChip =
      cfg.innateElement === 'hero'
        ? nextLv >= 2
          ? 'HERO + ⚡'
          : 'HERO ELEM'
        : cfg.innateElement
          ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
          : null;
    const secondStat =
      droneId === 'gate_hacker'
        ? `${statsCfg.damage}% GATE HACK`
        : statsCfg.luckBonus > 0
          ? `+${Math.round(statsCfg.luckBonus * 100)}% LOOT LUCK`
          : `${Math.round(statsCfg.damage * statsCfg.fireRate)} ZAP DPS`;
    return {
      id: `draft-${draftUid++}`,
      kind: 'drone',
      title: `${cfg.name} Lv.${nextLv}`,
      subtitle: statsCfg.perkText,
      rarity: isOverdrive ? 'legendary' : 'epic',
      badge: isOverdrive ? 'LV.3 OVERDRIVE' : 'UPGRADE LV.2',
      stats: [
        `LV.${existing.level} → LV.${nextLv}`,
        secondStat,
        ...(elemChip ? [elemChip] : []),
        cfg.role.toUpperCase(),
      ],
      isUpgrade: true,
      upgradeLevel: nextLv,
      droneId,
    };
  }

  const lv1 = cfg.levelStats[1];
  const elemChip =
    cfg.innateElement === 'hero'
      ? 'HERO ELEM'
      : cfg.innateElement === 'corrosive' && droneId === 'magnet_scrap_bot'
        ? '☣ CORR LV.2+'
        : cfg.innateElement
          ? `${ELEMENT_META[cfg.innateElement].icon} ${ELEMENT_META[cfg.innateElement].shortLabel}`
          : null;
  const secondStat =
    droneId === 'gate_hacker'
      ? `${lv1.damage}% GATE HACK`
      : lv1.luckBonus > 0
        ? `+${Math.round(lv1.luckBonus * 100)}% LOOT LUCK`
        : `${Math.round(lv1.damage * lv1.fireRate)} ZAP DPS`;
  return {
    id: `draft-${draftUid++}`,
    kind: 'drone',
    title: cfg.name,
    subtitle: cfg.description,
    rarity: 'rare',
    badge: 'NEW DRONE',
    stats: [
      lv1.perkText,
      secondStat,
      ...(elemChip ? [elemChip] : []),
      cfg.role.toUpperCase(),
    ],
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
    badge: aug.isGlitched
      ? 'GLITCHED AUGMENT'
      : aug.rarity === 'legendary'
        ? 'LEGENDARY AUGMENT'
        : aug.reactive
          ? 'REACTIVE AUGMENT'
          : 'PASSIVE AUGMENT',
    stats: [...aug.stats],
    augmentId: aug.id,
    banishKey: `augment:${aug.id}`,
  };
}

function makeWeaponCard(weapon: Weapon, currentWeapon: Weapon): DraftOption {
  const maker = MANUFACTURER_TABLE[weapon.manufacturer];
  const elemLabel = weapon.element
    ? `${ELEMENT_META[weapon.element].icon} ${ELEMENT_META[weapon.element].label}`
    : `Kinetic +${Math.round(KINETIC_DAMAGE_BONUS * 100)}%`;
  const delta = weapon.dps - currentWeapon.dps;
  const deltaPct = currentWeapon.dps > 0 ? Math.round((delta / currentWeapon.dps) * 100) : 0;
  const sign = delta >= 0 ? '+' : '';
  const dpsLine = `${weapon.dps} DPS (${sign}${delta} / ${sign}${deltaPct}%)`;

  const stats: string[] = [dpsLine];
  if (weapon.glitchQuirkLabel) {
    stats.push(weapon.glitchQuirkLabel);
  } else if (weapon.legendaryLabel) {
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
    title: `LV.${weapon.level} ${weapon.name}`,
    subtitle: weapon.glitchQuirkName
      ? `${maker.name} · ${weapon.glitchQuirkName} · ${elemLabel}`
      : `${maker.name} · ${maker.traitName} · ${elemLabel}`,
    rarity: weapon.rarity,
    badge: `LV.${weapon.level} ${RARITY_TABLE[weapon.rarity].label} ${weapon.shortName}`,
    stats,
    weapon,
    banishKey: `weapon:${weapon.archetype}`,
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
    const option = makeWingmanCard(slot.id, slot);
    option.banishKey = `wingman:${slot.id}`;
    return { option, key: `wingman:${slot.id}` };
  }

  const recruitId = pick(recruitable);
  const option = makeWingmanCard(recruitId);
  option.banishKey = `wingman:${recruitId}`;
  return { option, key: `wingman:${recruitId}` };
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
    const option = makeDroneCard(slot.id, slot);
    option.banishKey = `drone:${slot.id}`;
    return { option, key: `drone:${slot.id}` };
  }

  const recruitId = pick(recruitable);
  const option = makeDroneCard(recruitId);
  option.banishKey = `drone:${recruitId}`;
  return { option, key: `drone:${recruitId}` };
}

function pickAugmentOption(
  usedKeys: Set<string>,
  preferHighTier: boolean,
  legendaryOnly = false,
  depth = 1,
  sector = 1
): { option: DraftOption; key: string } | null {
  const activePool = getActiveAugmentPool();
  const unowned = activePool.filter((a) => !usedKeys.has(`augment:${a.id}`));
  const available = unowned.length > 0 ? unowned : activePool;
  if (available.length === 0) return null;

  if (legendaryOnly) {
    const legendaries = available.filter((a) => a.rarity === 'legendary');
    if (legendaries.length > 0) {
      const chosen = pick(legendaries);
      return { option: makeAugmentCard(chosen), key: `augment:${chosen.id}` };
    }
  }

  // Weight candidates by the depth-band rarity table so Act 1 drafts aren't flooded with Epic/Legendary mods.
  const band = getDepthBand(depth, sector);
  const bandWeights = DEPTH_BAND_RARITY_WEIGHTS[band];
  const weights = available.map((a) => {
    const w = bandWeights[a.rarity] ?? 5;
    const base = Math.max(0.35, w);
    return preferHighTier && (a.rarity === 'epic' || a.rarity === 'legendary') ? base * 1.15 : base;
  });
  const totalW = weights.reduce((s, w) => s + w, 0);
  let r = Math.random() * totalW;
  let chosen = available[available.length - 1];
  for (let i = 0; i < available.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosen = available[i];
      break;
    }
  }
  return { option: makeAugmentCard(chosen), key: `augment:${chosen.id}` };
}

function generateCuratedWeaponCard(ctx: SynthDraftContext, excludedKeys?: Set<string>): DraftOption {
  const depth = clampDepth(ctx.depth ?? 1);
  const sector = Math.max(1, ctx.sector ?? 1);
  const band = getDepthBand(depth, sector);
  const source: DropSource = ctx.source ?? 'standard';
  const activePool = getActiveWeaponPool().filter((a) => !excludedKeys?.has(`weapon:${a}`));
  const poolToUse = activePool.length > 0 ? activePool : getActiveWeaponPool();
  const otherArchetypes = poolToUse.filter((a) => a !== ctx.currentWeapon.archetype);
  const currentRarityIdx =
    ctx.currentWeapon.rarity === 'glitched'
      ? 3
      : RARITY_ORDER.indexOf(ctx.currentWeapon.rarity);

  // Prefer a fresh archetype (~80%) or push rarity higher on same archetype
  const pickDifferentArchetype = otherArchetypes.length > 0 && Math.random() < 0.8;
  const forcedArchetype = pickDifferentArchetype
    ? pick(otherArchetypes)
    : poolToUse.includes(ctx.currentWeapon.archetype)
      ? ctx.currentWeapon.archetype
      : pick(poolToUse);

  const baseFloor = getCuratedCardFloor(depth, sector);
  let minRarity: Rarity = baseFloor;
  if (!pickDifferentArchetype) {
    const capIdx = rarityIndex(CURATED_UPGRADE_FLOOR_CAP[band]);
    const bumpedIdx = Math.min(capIdx, currentRarityIdx + 1);
    minRarity = higherRarity(baseFloor, RARITY_ORDER[bumpedIdx]);
  }

  const minAcceptableDps = Math.round(ctx.currentWeapon.dps * (1 - AUTO_SCRAP_DPS_DROP_THRESHOLD));
  let weapon = generateWeapon({
    powerLevel: ctx.powerLevel + 0.25,
    forcedArchetype,
    minRarity,
    lootLuckBonus: ctx.lootLuckBonus,
    depth,
    sector,
    source,
    lootGuard: ctx.lootGuard,
  });

  // Re-roll up to 4 times to avoid offering steep downgrades; clamp damage to the 15% floor if needed.
  for (let attempt = 0; attempt < 4 && weapon.dps < minAcceptableDps; attempt++) {
    const candidate = generateWeapon({
      powerLevel: ctx.powerLevel + 0.25,
      forcedArchetype,
      minRarity,
      lootLuckBonus: ctx.lootLuckBonus,
      depth,
      sector,
      source,
    });
    if (candidate.dps > weapon.dps) weapon = candidate;
  }
  if (weapon.dps < minAcceptableDps && weapon.dps > 0) {
    const scale = minAcceptableDps / weapon.dps;
    weapon.damage = round1(weapon.damage * scale);
    weapon.dps = computeWeaponDps(weapon);
  }

  return makeWeaponCard(weapon, ctx.currentWeapon);
}

/**
 * Generates 3 (or 4 with Expanded Synth-Terminal / High-Roller Beacon) distinct Synth-Terminal Draft cards.
 */
export function generateSynthTerminalDraft(ctx: SynthDraftContext): DraftOption[] {
  const depth = clampDepth(ctx.depth ?? 1);
  const sector = Math.max(1, ctx.sector ?? 1);
  const targetCount = Math.max(3, Math.min(4, Math.round(ctx.cardCount ?? 3)));
  const preferHighTier = getDepthBand(depth, sector) !== 'act1_early';
  const cards: DraftOption[] = [];
  const usedKeys = new Set<string>();
  if (ctx.ownedAugmentIds) {
    for (const id of ctx.ownedAugmentIds) {
      usedKeys.add(`augment:${id}`);
    }
  }
  if (ctx.banishedKeys) {
    for (const key of ctx.banishedKeys) {
      usedKeys.add(key);
    }
  }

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
    pushEntry(pickAugmentOption(usedKeys, true, true, depth, sector));
  }

  // --- Card 2: Opposite Class Slot OR Passive Augment ---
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
    addedCard2 = pushEntry(pickAugmentOption(usedKeys, preferHighTier, false, depth, sector));
  }
  if (!addedCard2) {
    pushEntry(pickWingmanOption(ctx.wingmen, usedKeys) ?? pickDroneOption(ctx.drones, usedKeys));
  }

  // --- Card 3: Curated Depth-Scaled Weapon OR Passive Augment ---
  const card2WasAugment = cards.some((c) => c.kind === 'augment');
  const offerCuratedWeapon = card2WasAugment || Math.random() < 0.76;

  if (offerCuratedWeapon) {
    const weaponCard = generateCuratedWeaponCard(ctx, usedKeys);
    usedKeys.add(`weapon:${weaponCard.weapon?.id ?? weaponCard.id}`);
    cards.push(weaponCard);
  } else {
    const augEntry = pickAugmentOption(usedKeys, preferHighTier, false, depth, sector);
    if (!pushEntry(augEntry)) {
      const weaponCard = generateCuratedWeaponCard(ctx, usedKeys);
      cards.push(weaponCard);
    }
  }

  // --- Card 4 (optional): Extra Augment / Class / Weapon card ---
  while (cards.length < targetCount) {
    const roll = Math.random();
    if (roll < 0.5) {
      const augEntry = pickAugmentOption(usedKeys, preferHighTier, false, depth, sector);
      if (pushEntry(augEntry)) continue;
    } else if (roll < 0.78) {
      const slotEntry =
        pickWingmanOption(ctx.wingmen, usedKeys) ?? pickDroneOption(ctx.drones, usedKeys);
      if (pushEntry(slotEntry)) continue;
    }
    const fallbackAug = pickAugmentOption(usedKeys, false, false, depth, sector);
    if (pushEntry(fallbackAug)) continue;
    const fallbackWeapon = generateCuratedWeaponCard(ctx, usedKeys);
    cards.push(fallbackWeapon);
  }

  return cards.slice(0, targetCount);
}

/** Generates a single distinct replacement DraftOption after Banishing one card. */
export function generateReplacementDraftOption(
  ctx: SynthDraftContext,
  existingCards: DraftOption[],
  banishedKeys: string[]
): DraftOption {
  const depth = clampDepth(ctx.depth ?? 1);
  const sector = Math.max(1, ctx.sector ?? 1);
  const preferHighTier = getDepthBand(depth, sector) !== 'act1_early';
  const usedKeys = new Set<string>(banishedKeys);
  if (ctx.ownedAugmentIds) {
    for (const id of ctx.ownedAugmentIds) usedKeys.add(`augment:${id}`);
  }
  for (const c of existingCards) {
    if (c.banishKey) usedKeys.add(c.banishKey);
    if (c.augmentId) usedKeys.add(`augment:${c.augmentId}`);
    if (c.wingmanId) usedKeys.add(`wingman:${c.wingmanId}`);
    if (c.droneId) usedKeys.add(`drone:${c.droneId}`);
  }

  const aug = pickAugmentOption(usedKeys, preferHighTier, false, depth, sector);
  if (aug && Math.random() < 0.55) return aug.option;
  const slot = pickWingmanOption(ctx.wingmen, usedKeys) ?? pickDroneOption(ctx.drones, usedKeys);
  if (slot && Math.random() < 0.65) return slot.option;
  if (aug) return aug.option;
  return generateCuratedWeaponCard(ctx, usedKeys);
}

/** Picks distinct Boss Relic choices from the unlocked Boss Relic pool (P2-3 / P3-5). */
export function pickBossRelicChoices(ownedRelicIds: string[], count = 3): BossRelic[] {
  const unlocked = getActiveBossRelicPool();
  const basePool = unlocked.length >= count ? unlocked : BOSS_RELICS;
  const unowned = basePool.filter((r) => !ownedRelicIds.includes(r.id));
  const pool = [...(unowned.length >= count ? unowned : basePool)];
  const chosen: BossRelic[] = [];
  while (chosen.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    chosen.push(pool[idx]);
    pool.splice(idx, 1);
  }
  return chosen;
}

/** Rerolls a weapon's affixes at its current archetype, rarity, and level (Chop Shop service). */
export function rerollWeaponAffixes(weapon: Weapon): Weapon {
  const cfg = WEAPON_ARCHETYPES[weapon.archetype];
  const meta = RARITY_TABLE[weapon.rarity];
  const isGlitched = weapon.rarity === 'glitched';
  const rarityIdx = isGlitched ? 3 : RARITY_ORDER.indexOf(weapon.rarity);
  const levelScale = getWeaponLevelDamageMult(weapon.level);
  const element = weapon.element ?? null;
  const rawDamage = Math.max(4, round1(cfg.baseDamage * meta.damageMult * levelScale));
  const baseDamage = element === null ? round1(rawDamage * (1 + KINETIC_DAMAGE_BONUS)) : rawDamage;

  const next: Weapon = {
    ...weapon,
    manufacturer: weapon.manufacturer ?? cfg.manufacturer,
    element,
    damage: baseDamage,
    fireRate: round2(cfg.fireRate * (1 + rarityIdx * 0.04)),
    pellets: cfg.pellets,
    spreadRad: cfg.spreadRad,
    bulletSpeed: cfg.bulletSpeed,
    pierce: cfg.pierce,
    piercesShields: cfg.piercesShields,
    critChance: round3(cfg.critChance + meta.critBonus),
    critMult: round2(cfg.critMult + rarityIdx * 0.08),
    blastRadius: cfg.blastRadius,
    gateFlipMult: cfg.gateFlipMult,
    vaultBreakerMult: cfg.vaultBreakerMult,
    squadFireRateBonus: 0,
    lootLuckBonus: 0,
    scrapGainBonus: 0,
    affixes: [],
    tagBadges: [],
    legendaryHook: weapon.rarity === 'legendary' ? cfg.legendaryHook : null,
    legendaryLabel: weapon.rarity === 'legendary' ? cfg.legendaryLabel : null,
  };

  const rolled = pickDistinctWeightedAffixes(meta.affixSlots);
  const affixes: AffixRoll[] = [];
  for (const affixCfg of rolled) {
    const val = rollInt(affixCfg.minByRarity[next.rarity], affixCfg.maxByRarity[next.rarity]);
    if (val <= 0) continue;
    applyAffixToWeapon(next, affixCfg, val);
    affixes.push({
      id: affixCfg.id,
      badge: affixCfg.badge,
      label: affixCfg.formatLabel(val),
      value: val,
    });
  }
  if (isGlitched && weapon.glitchQuirk) {
    applyGlitchQuirkToWeapon(next, weapon.glitchQuirk);
  }
  if (next.pierce >= 2 || next.archetype === 'volt_rail_lance') {
    next.piercesShields = true;
  }
  next.affixes = affixes;
  next.tagBadges = buildTagBadges(next);
  next.dps = computeWeaponDps(next);
  return next;
}

/**
 * Upgrades a weapon's rarity by +1 tier (capped at Legendary; Glitched levels +1 +15% DMG),
 * preserving manufacturer and any existing element and guaranteeing DPS never regresses.
 */
/** Scales an existing weapon cleanly to a higher node level (Chop Shop Level Sync & Forge). */
export function syncWeaponToLevel(weapon: Weapon, targetLevel: number): Weapon {
  const nextLv = Math.max(weapon.level, Math.round(targetLevel));
  const tuned = cloneWeapon(weapon);
  if (nextLv === weapon.level) return tuned;
  const oldMult = getWeaponLevelDamageMult(weapon.level);
  const newMult = getWeaponLevelDamageMult(nextLv);
  const ratio = newMult / Math.max(0.01, oldMult);
  tuned.level = nextLv;
  tuned.damage = round1(tuned.damage * ratio);
  tuned.salvageValue = Math.round(
    RARITY_TABLE[tuned.rarity].salvageScrap * (1 + (nextLv - 1) * WEAPON_LEVEL_SCALING.salvagePerLevel)
  );
  tuned.dps = computeWeaponDps(tuned);
  return tuned;
}

export function upgradeWeaponRarity(weapon: Weapon, targetLevel?: number): Weapon {
  const resolvedLevel = Math.max(weapon.level, Math.round(targetLevel ?? weapon.level));
  if (weapon.rarity === 'glitched' || weapon.rarity === 'legendary') {
    const leveled = syncWeaponToLevel(weapon, Math.max(resolvedLevel, weapon.level + 1));
    leveled.damage = round1(leveled.damage * 1.12);
    leveled.fireRate = round2(leveled.fireRate * 1.06);
    leveled.dps = computeWeaponDps(leveled);
    return leveled;
  }
  const nextRarity = bumpRarity(weapon.rarity, 1);
  if (nextRarity === weapon.rarity) {
    const leveled = syncWeaponToLevel(weapon, Math.max(resolvedLevel, weapon.level + 1));
    leveled.damage = round1(leveled.damage * 1.12);
    leveled.dps = computeWeaponDps(leveled);
    return leveled;
  }
  const rolled = generateWeapon({
    forcedLevel: resolvedLevel,
    forcedArchetype: weapon.archetype,
    forcedRarity: nextRarity,
    forcedElement: weapon.element ?? undefined,
  });
  if (rolled.dps < weapon.dps * 1.08) {
    const boost = (weapon.dps * 1.14) / Math.max(1, rolled.dps);
    rolled.damage = round1(rolled.damage * boost);
    rolled.dps = computeWeaponDps(rolled);
  }
  return rolled;
}

/**
 * Exclusive Service Bay Masterwork Forge: bumps rarity +1 tier (up to Legendary; Legendary/Glitched gain
 * +12% DMG & +6% ROF) AND jumps weapon level to max(weapon.level + 2, currentNodeLevel + 1).
 */
export function tuneUpWeapon(
  weapon: Weapon,
  currentNodeLevel?: number
): { weapon: Weapon; summary: string } {
  const targetLv = Math.max(weapon.level + 2, (currentNodeLevel ?? weapon.level) + 1);
  const upgraded = upgradeWeaponRarity(weapon, targetLv);
  const tierChanged = upgraded.rarity !== weapon.rarity;
  return {
    weapon: upgraded,
    summary: tierChanged
      ? `LV.${upgraded.level} ${RARITY_TABLE[upgraded.rarity].label}`
      : `LV.${upgraded.level} MASTERWORK (+12% DMG / +6% ROF)`,
  };
}
