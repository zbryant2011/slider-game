import { COMBO_CONFIG, ELEMENT_META, createEmptyComboCounts } from './config/elements';
import { DRONE_CONFIGS, WINGMAN_CONFIGS } from './config/classes';
import { GLITCH_AUGMENTS } from './config/glitch';
import { createStarterWeaponForArchetype, cloneWeapon } from './loot';
import type {
  CampaignDroneSlot,
  CampaignRunState,
  CampaignWingmanSlot,
  CareerHistoryState,
  CodexState,
  ComboId,
  ComboMatrixEntry,
  ElementId,
  RunSnapshot,
} from './types';

export const STORAGE_CAREER_HISTORY = 'lootlane_p3_history';
const HISTORY_VERSION = 1;
const MAX_STORED_RUNS = 20;

export function createEmptyCodex(): CodexState {
  return {
    weapons: [],
    manufacturers: [],
    elements: [],
    combos: [],
    quirks: [],
    augments: [],
    glitchedAugments: [],
    relics: [],
    bosses: [],
  };
}

export function createDefaultCareerHistory(): CareerHistoryState {
  return {
    version: HISTORY_VERSION,
    runs: [],
    pinned: {
      highestHeatVictory: null,
      deepestEndless: null,
      highestCrit: null,
    },
    lifetime: {
      totalRuns: 0,
      victories: 0,
      extractions: 0,
      highestAct: 1,
      totalKills: 0,
      totalCombos: 0,
      combosByType: createEmptyComboCounts(),
      allTimeHighestCrit: 0,
      allTimeMaxTroopers: 0,
      totalSynthCores: 0,
      totalVaultsCracked: 0,
      totalGatesFlipped: 0,
      totalSpeedersKilled: 0,
      bestRunGatesFlipped: 0,
      bestRunVaultsCracked: 0,
      bestRunScrapSpentAtShop: 0,
      hasLowHpEliteClear: false,
      hasGlitchedActWin: false,
      byArchetype: {},
      byManufacturer: {},
      byElement: {},
    },
    runners: {},
    codex: createEmptyCodex(),
  };
}

export function loadCareerHistory(): CareerHistoryState {
  try {
    const raw = localStorage.getItem(STORAGE_CAREER_HISTORY);
    if (!raw) return createDefaultCareerHistory();
    const parsed = JSON.parse(raw) as Partial<CareerHistoryState>;
    if (!parsed || parsed.version !== HISTORY_VERSION) return createDefaultCareerHistory();
    const base = createDefaultCareerHistory();
    return {
      ...base,
      ...parsed,
      runs: Array.isArray(parsed.runs) ? parsed.runs.slice(0, MAX_STORED_RUNS) : [],
      pinned: {
        ...base.pinned,
        ...(parsed.pinned ?? {}),
      },
      lifetime: {
        ...base.lifetime,
        ...(parsed.lifetime ?? {}),
        combosByType: {
          ...base.lifetime.combosByType,
          ...(parsed.lifetime?.combosByType ?? {}),
        },
        byArchetype: { ...(parsed.lifetime?.byArchetype ?? {}) },
        byManufacturer: { ...(parsed.lifetime?.byManufacturer ?? {}) },
        byElement: { ...(parsed.lifetime?.byElement ?? {}) },
      },
      runners: { ...(parsed.runners ?? {}) },
      codex: {
        ...base.codex,
        ...(parsed.codex ?? {}),
        weapons: Array.isArray(parsed.codex?.weapons) ? parsed.codex.weapons : [],
        manufacturers: Array.isArray(parsed.codex?.manufacturers) ? parsed.codex.manufacturers : [],
        elements: Array.isArray(parsed.codex?.elements) ? parsed.codex.elements : [],
        combos: Array.isArray(parsed.codex?.combos) ? parsed.codex.combos : [],
        quirks: Array.isArray(parsed.codex?.quirks) ? parsed.codex.quirks : [],
        augments: Array.isArray(parsed.codex?.augments) ? parsed.codex.augments : [],
        glitchedAugments: Array.isArray(parsed.codex?.glitchedAugments)
          ? parsed.codex.glitchedAugments
          : [],
        relics: Array.isArray(parsed.codex?.relics) ? parsed.codex.relics : [],
        bosses: Array.isArray(parsed.codex?.bosses) ? parsed.codex.bosses : [],
      },
    };
  } catch {
    return createDefaultCareerHistory();
  }
}

export function saveCareerHistory(history: CareerHistoryState): void {
  try {
    localStorage.setItem(STORAGE_CAREER_HISTORY, JSON.stringify(history));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetCareerHistory(): CareerHistoryState {
  const fresh = createDefaultCareerHistory();
  saveCareerHistory(fresh);
  return fresh;
}

export function discoverCodexEntry(
  history: CareerHistoryState,
  category: keyof CodexState,
  id: string | null | undefined
): boolean {
  if (!id) return false;
  const list = history.codex[category];
  if (list.includes(id)) return false;
  list.push(id);
  return true;
}

export function syncCodexFromCampaign(
  history: CareerHistoryState,
  campaign: CampaignRunState
): void {
  discoverCodexEntry(history, 'weapons', campaign.weapon.archetype);
  discoverCodexEntry(history, 'manufacturers', campaign.weapon.manufacturer);
  if (campaign.weapon.element) {
    discoverCodexEntry(history, 'elements', campaign.weapon.element);
  }
  if (campaign.weapon.glitchQuirk) {
    discoverCodexEntry(history, 'quirks', campaign.weapon.glitchQuirk);
  }
  for (const w of campaign.wingmen) {
    const el = WINGMAN_CONFIGS[w.id].innateElement;
    if (el) discoverCodexEntry(history, 'elements', el);
  }
  for (const d of campaign.drones) {
    const el = DRONE_CONFIGS[d.id].innateElement;
    if (el && el !== 'hero') discoverCodexEntry(history, 'elements', el);
  }
  const glitchAugIds = new Set(GLITCH_AUGMENTS.map((a) => a.id));
  for (const id of campaign.augmentIds) {
    discoverCodexEntry(history, glitchAugIds.has(id) ? 'glitchedAugments' : 'augments', id);
  }
  for (const id of campaign.relicIds) {
    discoverCodexEntry(history, 'relics', id);
  }
  if (campaign.totals.combosByType) {
    for (const [k, count] of Object.entries(campaign.totals.combosByType)) {
      if (count > 0) discoverCodexEntry(history, 'combos', k);
    }
  }
}

export function recordRunSnapshot(
  history: CareerHistoryState,
  snapshot: RunSnapshot
): void {
  const cloned: RunSnapshot = {
    ...snapshot,
    weapon: cloneWeapon(snapshot.weapon),
    wingmen: snapshot.wingmen.map((w) => ({ ...w })),
    drones: snapshot.drones.map((d) => ({ ...d })),
    augmentIds: [...snapshot.augmentIds],
    relicIds: [...snapshot.relicIds],
    mods: { ...snapshot.mods },
    combosByType: { ...createEmptyComboCounts(), ...snapshot.combosByType },
  };

  // Dedupe by runId
  history.runs = [cloned, ...history.runs.filter((r) => r.runId !== cloned.runId)].slice(
    0,
    MAX_STORED_RUNS
  );

  // Update auto-pinned records
  if (cloned.outcome === 'victory') {
    const cur = history.pinned.highestHeatVictory;
    if (
      !cur ||
      cloned.heatLevel > cur.heatLevel ||
      (cloned.heatLevel === cur.heatLevel && cloned.sector > cur.sector)
    ) {
      history.pinned.highestHeatVictory = { ...cloned, pinReason: 'highest_heat_victory' };
    }
  }
  if (cloned.sector >= 4) {
    const cur = history.pinned.deepestEndless;
    if (!cur || cloned.sector > cur.sector || (cloned.sector === cur.sector && cloned.depth > cur.depth)) {
      history.pinned.deepestEndless = { ...cloned, pinReason: 'deepest_endless' };
    }
  }
  if (cloned.highestCrit > 0) {
    const cur = history.pinned.highestCrit;
    if (!cur || cloned.highestCrit > cur.highestCrit) {
      history.pinned.highestCrit = { ...cloned, pinReason: 'highest_crit' };
    }
  }

  // Update lifetime aggregates
  const lt = history.lifetime;
  lt.totalRuns += 1;
  if (cloned.outcome === 'victory') lt.victories += 1;
  if (cloned.outcome === 'extracted') lt.extractions += 1;
  lt.highestAct = Math.max(lt.highestAct, cloned.sector);
  lt.totalKills += cloned.kills;
  lt.totalCombos += cloned.combosTriggered;
  for (const key of Object.keys(lt.combosByType) as ComboId[]) {
    lt.combosByType[key] = (lt.combosByType[key] ?? 0) + (cloned.combosByType[key] ?? 0);
  }
  lt.allTimeHighestCrit = Math.max(lt.allTimeHighestCrit, cloned.highestCrit);
  lt.allTimeMaxTroopers = Math.max(lt.allTimeMaxTroopers, cloned.maxTroopers);
  lt.totalSynthCores += cloned.synthCoresEarned;
  lt.totalVaultsCracked += cloned.vaultsCracked;
  lt.totalGatesFlipped += cloned.gatesFlipped;
  lt.totalSpeedersKilled += cloned.speedersKilled;
  lt.bestRunGatesFlipped = Math.max(lt.bestRunGatesFlipped, cloned.gatesFlipped);
  lt.bestRunVaultsCracked = Math.max(lt.bestRunVaultsCracked, cloned.vaultsCracked);
  lt.bestRunScrapSpentAtShop = Math.max(lt.bestRunScrapSpentAtShop, cloned.scrapSpentAtShop);

  lt.byArchetype[cloned.weapon.archetype] = (lt.byArchetype[cloned.weapon.archetype] ?? 0) + 1;
  lt.byManufacturer[cloned.weapon.manufacturer] =
    (lt.byManufacturer[cloned.weapon.manufacturer] ?? 0) + 1;
  const elKey = cloned.weapon.element ?? 'kinetic';
  lt.byElement[elKey] = (lt.byElement[elKey] ?? 0) + 1;

  // Per-runner record
  const prevRunner = history.runners[cloned.runnerId] ?? {
    runs: 0,
    wins: 0,
    bestAct: 1,
    highestHeatCleared: 0,
  };
  prevRunner.runs += 1;
  if (cloned.outcome === 'victory') {
    prevRunner.wins += 1;
    prevRunner.highestHeatCleared = Math.max(prevRunner.highestHeatCleared, cloned.heatLevel);
  }
  prevRunner.bestAct = Math.max(prevRunner.bestAct, cloned.sector);
  history.runners[cloned.runnerId] = prevRunner;

  // Update codex
  discoverCodexEntry(history, 'weapons', cloned.weapon.archetype);
  discoverCodexEntry(history, 'manufacturers', cloned.weapon.manufacturer);
  if (cloned.weapon.element) discoverCodexEntry(history, 'elements', cloned.weapon.element);
  if (cloned.weapon.glitchQuirk) discoverCodexEntry(history, 'quirks', cloned.weapon.glitchQuirk);
  const glitchAugIds = new Set(GLITCH_AUGMENTS.map((a) => a.id));
  for (const id of cloned.augmentIds) {
    discoverCodexEntry(history, glitchAugIds.has(id) ? 'glitchedAugments' : 'augments', id);
  }
  for (const id of cloned.relicIds) {
    discoverCodexEntry(history, 'relics', id);
  }
  for (const [k, count] of Object.entries(cloned.combosByType)) {
    if (count > 0) discoverCodexEntry(history, 'combos', k);
  }

  saveCareerHistory(history);
}

/**
 * Computes live 4-combo readiness matrix across Hero Weapon, Wingmen, Drones,
 * Chromatic Instability, and Prismatic Core.
 */
export function computeComboMatrix(
  heroElement: ElementId | null,
  wingmen: Array<{ id: CampaignWingmanSlot['id']; level: 1 | 2 | 3 }>,
  drones: Array<{ id: CampaignDroneSlot['id']; level: 1 | 2 | 3 }>,
  hasChromaticInstability = false,
  hasPrismaticCore = false
): ComboMatrixEntry[] {
  const sourcesByEl: Record<ElementId, string[]> = {
    cryo: [],
    shock: [],
    plasma: [],
    corrosive: [],
  };

  if (heroElement) {
    sourcesByEl[heroElement].push('Hero');
  }
  for (const wm of wingmen) {
    const cfg = WINGMAN_CONFIGS[wm.id];
    if (cfg.innateElement) {
      sourcesByEl[cfg.innateElement].push(cfg.shortName);
    }
  }
  for (const dr of drones) {
    const cfg = DRONE_CONFIGS[dr.id];
    if (cfg.innateElement === 'hero') {
      if (heroElement) sourcesByEl[heroElement].push('SNIPER');
      if (dr.level >= 2 && heroElement !== 'shock') {
        sourcesByEl.shock.push('SNIPER Lv2');
      }
    } else if (cfg.innateElement === 'corrosive' && dr.id === 'magnet_scrap_bot') {
      if (dr.level >= 2) sourcesByEl.corrosive.push('MAGNET Lv2');
    } else if (cfg.innateElement) {
      sourcesByEl[cfg.innateElement].push(cfg.shortName);
    }
  }

  const wildcardLabel = hasChromaticInstability
    ? 'Chromatic'
    : hasPrismaticCore
      ? 'Prismatic'
      : null;

  const comboIds: ComboId[] = ['superconduct', 'meltdown', 'thermal_shatter', 'acid_arc'];
  return comboIds.map((comboId) => {
    const cfg = COMBO_CONFIG[comboId];
    const [a, b] = cfg.pair;
    const sourcesA = [...sourcesByEl[a]];
    const sourcesB = [...sourcesByEl[b]];
    if (wildcardLabel && sourcesA.length === 0) sourcesA.push(wildcardLabel);
    if (wildcardLabel && sourcesB.length === 0) sourcesB.push(wildcardLabel);

    const hasA = sourcesByEl[a].length > 0 || Boolean(wildcardLabel);
    const hasB = sourcesByEl[b].length > 0 || Boolean(wildcardLabel);
    const status: ComboMatrixEntry['status'] =
      hasA && hasB ? 'LIVE' : hasA || hasB ? 'PARTIAL' : 'OFF';

    return {
      comboId,
      label: `${ELEMENT_META[a].icon}+${ELEMENT_META[b].icon} ${cfg.label.replace('!', '')}`,
      color: cfg.color,
      pair: cfg.pair,
      sourcesA,
      sourcesB,
      status,
    };
  });
}

export function createSampleRunSnapshot(): RunSnapshot {
  const sampleWeapon = createStarterWeaponForArchetype('arc_coil');
  sampleWeapon.rarity = 'glitched';
  sampleWeapon.name = 'Faraday Voltaic Sample';
  sampleWeapon.dps = 1840;
  sampleWeapon.critChance = 0.72;
  sampleWeapon.glitchQuirk = 'sine_wave_overdrive';
  sampleWeapon.glitchQuirkName = 'Sine-Wave Overdrive';
  sampleWeapon.glitchQuirkLabel = '+2 Multi, +25% ROF · Weaves sideways';
  sampleWeapon.glitchUpside = '+2 Multishot & +25% Fire Rate';
  sampleWeapon.glitchCurse = 'Shots weave sideways in a rhythmic sine wave';
  return {
    runId: `sample-${Date.now().toString(36)}`,
    timestamp: Date.now(),
    runnerId: 'voltaic_architect',
    heatLevel: 3,
    sector: 3,
    depth: 8,
    outcome: 'victory',
    seed: 133742,
    durationSeconds: 982,
    weapon: sampleWeapon,
    wingmen: [{ id: 'vanguard_bruiser', level: 3, side: 'left' }],
    drones: [
      { id: 'tesla_sentinel', level: 2, slotIndex: 0 },
      { id: 'lockon_sniper', level: 2, slotIndex: 1 },
    ],
    augmentIds: ['combo_overdrive', 'shatter_shield_matrix', 'corrupted_gate_protocol'],
    relicIds: ['dyson_battery', 'glitch_crown'],
    mods: {
      damageMult: 1.55,
      fireRateMult: 1.32,
      critChanceAdd: 0.34,
      critDamageAdd: 0.85,
      extraPellets: 1,
      extraPierce: 2,
      blastRadiusAdd: 22,
      gateFlipMult: 1.25,
      vaultBreakerMult: 1.4,
      squadFireRateMult: 1.35,
      lootLuckAdd: 0.42,
      scrapGainMult: 1.45,
      magnetRangeAdd: 120,
      heroMaxHp: 130,
      heroMaxShield: 95,
      comboDamageAdd: 0.2,
    },
    heroMaxHp: 130,
    heroMaxShield: 95,
    baseStartingTroopers: 6,
    maxTroopers: 34,
    effectiveDps: 4280,
    packDps: 1120,
    totalCritChance: 1.18,
    kills: 486,
    totalDamage: 612400,
    highestCrit: 2840,
    overcritCount: 64,
    combosTriggered: 73,
    combosByType: {
      superconduct: 38,
      meltdown: 9,
      thermal_shatter: 12,
      acid_arc: 14,
    },
    gatesFlipped: 31,
    vaultsCracked: 9,
    elitesDefeated: 4,
    bossesDefeated: 3,
    speedersKilled: 2,
    scrapEarned: 940,
    scrapSpentAtShop: 680,
    synthCoresEarned: 365,
    nodesCleared: 24,
  };
}
