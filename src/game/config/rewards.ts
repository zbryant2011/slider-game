import { syncWeaponToLevel } from '../loot';
import type { CampaignRunState, CombatNodeKind } from '../types';

export interface NodeScrapBountyBreakdown {
  base: number;
  multBonus: number;
  speederBonus: number;
  interestBonus: number;
  total: number;
}

/**
 * Data-driven End-of-Node Scrap Bounty table (Slay the Spire style controlled economy).
 * Replaces mid-run enemy kill scrap drops with predictable, node-scaled payouts.
 */
export const NODE_SCRAP_BOUNTY_CONFIG: Record<
  CombatNodeKind,
  { base: number; perAct: number; perDepth: number }
> = {
  highway_clash: { base: 45, perAct: 20, perDepth: 4 },
  vault_heist: { base: 75, perAct: 30, perDepth: 5 },
  elite_convoy: { base: 85, perAct: 35, perDepth: 6 },
  boss_interchange: { base: 150, perAct: 60, perDepth: 0 },
};

export const SPEEDER_BOUNTY_SCRAP = 20;
export const SCRAP_INTEREST_RATE = 0.12;
export const SCRAP_INTEREST_CAP = 55;
/** Dampens scrapGainMult on end-of-node bounties so economy stays tight and meaningful. */
export const SCRAP_MULT_DAMPING = 0.55;
export const SCRAP_MULT_MAX_EFFECTIVE = 2.0;

export function computeNodeScrapBounty(params: {
  nodeKind: CombatNodeKind;
  sector: number;
  depth: number;
  scrapMult: number;
  speedersKilled: number;
  hasScrapInterest: boolean;
  currentScrap: number;
}): NodeScrapBountyBreakdown {
  const cfg = NODE_SCRAP_BOUNTY_CONFIG[params.nodeKind] ?? NODE_SCRAP_BOUNTY_CONFIG.highway_clash;
  const actIdx = Math.max(0, Math.round(params.sector) - 1);
  const depthIdx = Math.max(0, Math.round(params.depth) - 1);

  const base = cfg.base + actIdx * cfg.perAct + depthIdx * cfg.perDepth;
  const effectiveMult = Math.min(
    SCRAP_MULT_MAX_EFFECTIVE,
    1 + Math.max(0, params.scrapMult - 1) * SCRAP_MULT_DAMPING
  );
  const multBonus = Math.max(0, Math.round(base * (effectiveMult - 1)));
  const speederBonus = Math.max(0, Math.round(params.speedersKilled)) * SPEEDER_BOUNTY_SCRAP;
  const interestBonus = params.hasScrapInterest
    ? Math.min(SCRAP_INTEREST_CAP, Math.floor(Math.max(0, params.currentScrap) * SCRAP_INTEREST_RATE))
    : 0;

  return {
    base,
    multBonus,
    speederBonus,
    interestBonus,
    total: base + multBonus + speederBonus + interestBonus,
  };
}

export type PermanentUpgradeId =
  | 'overclock_barrel'
  | 'weapon_calibration'
  | 'reinforced_dropship'
  | 'rapid_cycling'
  | 'targeting_optics'
  | 'hull_plating'
  | 'capacitor_shield'
  | 'squad_telemetry'
  | 'elemental_amp'
  | 'salvage_cache';

export interface PermanentUpgradeOption {
  id: PermanentUpgradeId;
  title: string;
  badge: string;
  icon: string;
  color: string;
  subtitle: string;
  stats: string[];
  /** Magnitude values applied when selected */
  values: {
    damagePct?: number;
    weaponLevels?: number;
    startingTroopers?: number;
    fireRatePct?: number;
    critChancePct?: number;
    critDamagePct?: number;
    maxHp?: number;
    maxShield?: number;
    squadFireRatePct?: number;
    comboDamagePct?: number;
    bonusScrap?: number;
    lootLuckPct?: number;
  };
}

/**
 * Generates 3 distinct Slay-the-Spire style permanent campaign upgrades after clearing
 * a Clash or Vault node so the player feels steady, intentional progression.
 */
export function generatePermanentUpgradeChoices(
  campaign: CampaignRunState,
  nodeKind: CombatNodeKind,
  count = 3
): PermanentUpgradeOption[] {
  const act = Math.max(1, campaign.sector);
  const isVault = nodeKind === 'vault_heist';
  const tierBoost = (isVault ? 1 : 0) + (act >= 3 ? 1 : 0);

  const dmgPct = 10 + (act - 1) * 2 + (isVault ? 4 : 0);
  const weaponLvls = isVault || act >= 3 ? 2 : 1;
  const startTroopers = act >= 2 || isVault ? 2 : 1;
  const fireRatePct = 10 + (act - 1) * 2 + (isVault ? 3 : 0);
  const critChancePct = 7 + (isVault ? 3 : 0);
  const critDmgPct = 15 + (act - 1) * 5 + (isVault ? 5 : 0);
  const maxHpGain = 20 + (act - 1) * 5 + (isVault ? 10 : 0);
  const maxShieldGain = 20 + (act - 1) * 5 + (isVault ? 10 : 0);
  const squadRofPct = 12 + (act - 1) * 3 + (isVault ? 4 : 0);
  const comboDmgPct = 15 + (act - 1) * 5 + (isVault ? 5 : 0);
  const bonusScrap = 35 + (act - 1) * 15 + (isVault ? 25 : 0);
  const lootLuckPct = 10 + tierBoost * 4;

  const currentLv = campaign.weapon.level ?? 1;

  const pool: PermanentUpgradeOption[] = [
    {
      id: 'overclock_barrel',
      title: 'Overclocked Barrel',
      badge: 'FIREPOWER',
      icon: '🔥',
      color: '#ff7b00',
      subtitle: 'Permanently boosts all weapon & volley base damage for this run.',
      stats: [`+${dmgPct}% Base Damage`],
      values: { damagePct: dmgPct },
    },
    {
      id: 'weapon_calibration',
      title: 'Weapon Calibration',
      badge: 'GUN TIER',
      icon: '🔫',
      color: '#38e8ff',
      subtitle: `Upgrades your equipped ${campaign.weapon.shortName} directly from Lv.${currentLv} to Lv.${currentLv + weaponLvls}.`,
      stats: [`+${weaponLvls} Weapon Level${weaponLvls > 1 ? 's' : ''}`, `Lv.${currentLv} → Lv.${currentLv + weaponLvls}`],
      values: { weaponLevels: weaponLvls },
    },
    {
      id: 'reinforced_dropship',
      title: 'Reinforced Dropship',
      badge: 'SQUAD PACK',
      icon: '🪖',
      color: '#22c55e',
      subtitle: 'Permanently increases your starting trooper pack size at every node.',
      stats: [
        `+${startTroopers} Starting Trooper${startTroopers > 1 ? 's' : ''}`,
        `Base Pack: x${campaign.baseStartingTroopers} → x${campaign.baseStartingTroopers + startTroopers}`,
      ],
      values: { startingTroopers: startTroopers },
    },
    {
      id: 'rapid_cycling',
      title: 'Rapid Cycling',
      badge: 'CADENCE',
      icon: '⚡',
      color: '#facc15',
      subtitle: 'Accelerates hero weapon trigger cycling across every node.',
      stats: [`+${fireRatePct}% Fire Rate`],
      values: { fireRatePct },
    },
    {
      id: 'targeting_optics',
      title: 'Targeting Optics',
      badge: 'PRECISION',
      icon: '🎯',
      color: '#f43f8e',
      subtitle: 'Sharpens critical strike probability and overcrit punch.',
      stats: [`+${critChancePct}% Crit Chance`, `+${critDmgPct}% Crit Damage`],
      values: { critChancePct, critDamagePct: critDmgPct },
    },
    {
      id: 'hull_plating',
      title: 'Reinforced Hull',
      badge: 'SURVIVAL',
      icon: '❤️',
      color: '#4ade80',
      subtitle: 'Bolsters maximum Hero HP and immediately repairs your chassis.',
      stats: [`+${maxHpGain} Max HP`, `Heal +${maxHpGain} HP`],
      values: { maxHp: maxHpGain },
    },
    {
      id: 'capacitor_shield',
      title: 'Capacitor Shielding',
      badge: 'DEFENSE',
      icon: '🛡️',
      color: '#60a5fa',
      subtitle: 'Expands regenerating energy shield capacity for future encounters.',
      stats: [`+${maxShieldGain} Max Shield`],
      values: { maxShield: maxShieldGain },
    },
    {
      id: 'squad_telemetry',
      title: 'Squad Telemetry Link',
      badge: 'PACK SYNC',
      icon: '📡',
      color: '#a78bfa',
      subtitle: 'Synchronizes trooper volley cadence for heavier pack fire.',
      stats: [`+${squadRofPct}% Squad Fire Rate`],
      values: { squadFireRatePct: squadRofPct },
    },
    {
      id: 'elemental_amp',
      title: 'Elemental Amplifier',
      badge: 'SYNERGY',
      icon: '⚗️',
      color: '#c084fc',
      subtitle: 'Supercharges elemental combo detonations across your loadout.',
      stats: [`+${comboDmgPct}% Combo Damage`],
      values: { comboDamagePct: comboDmgPct },
    },
    {
      id: 'salvage_cache',
      title: 'Syndicate Cache',
      badge: 'ECONOMY',
      icon: '⚙️',
      color: '#fbbf24',
      subtitle: 'Claims a bonus stash of Scrap and boosts future loot rarity odds.',
      stats: [`+⚙ ${bonusScrap} Scrap`, `+${lootLuckPct}% Loot Luck`],
      values: { bonusScrap, lootLuckPct },
    },
  ];

  // Shuffle pool cleanly and guarantee at least one offensive/core option (barrel, weapon level, or troopers)
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const coreIds = new Set<PermanentUpgradeId>([
    'overclock_barrel',
    'weapon_calibration',
    'reinforced_dropship',
  ]);
  const picked = shuffled.slice(0, count);
  if (!picked.some((p) => coreIds.has(p.id))) {
    const coreOption = shuffled.find((p) => coreIds.has(p.id));
    if (coreOption) {
      picked[0] = coreOption;
    }
  }
  return picked;
}

export function applyPermanentUpgradeToCampaign(
  campaign: CampaignRunState,
  upgrade: PermanentUpgradeOption
): void {
  const v = upgrade.values;
  if (v.damagePct) {
    campaign.mods.damageMult = Number((campaign.mods.damageMult + v.damagePct / 100).toFixed(2));
  }
  if (v.weaponLevels) {
    const nextLevel = (campaign.weapon.level ?? 1) + v.weaponLevels;
    campaign.weapon = syncWeaponToLevel(campaign.weapon, nextLevel);
  }
  if (v.startingTroopers) {
    campaign.baseStartingTroopers += v.startingTroopers;
  }
  if (v.fireRatePct) {
    campaign.mods.fireRateMult = Number((campaign.mods.fireRateMult + v.fireRatePct / 100).toFixed(2));
  }
  if (v.critChancePct) {
    campaign.mods.critChanceAdd = Number((campaign.mods.critChanceAdd + v.critChancePct / 100).toFixed(3));
  }
  if (v.critDamagePct) {
    campaign.mods.critDamageAdd = Number((campaign.mods.critDamageAdd + v.critDamagePct / 100).toFixed(2));
  }
  if (v.maxHp) {
    campaign.mods.heroMaxHp += v.maxHp;
    campaign.heroMaxHp = campaign.mods.heroMaxHp;
    campaign.heroHp = Math.min(campaign.heroMaxHp, campaign.heroHp + v.maxHp);
  }
  if (v.maxShield) {
    campaign.mods.heroMaxShield += v.maxShield;
    campaign.heroMaxShield = campaign.mods.heroMaxShield;
  }
  if (v.squadFireRatePct) {
    campaign.mods.squadFireRateMult = Number(
      (campaign.mods.squadFireRateMult + v.squadFireRatePct / 100).toFixed(2)
    );
  }
  if (v.comboDamagePct) {
    campaign.mods.comboDamageAdd = Number(
      ((campaign.mods.comboDamageAdd ?? 0) + v.comboDamagePct / 100).toFixed(2)
    );
  }
  if (v.bonusScrap) {
    campaign.runScrap += v.bonusScrap;
    campaign.totals.scrapEarned += v.bonusScrap;
  }
  if (v.lootLuckPct) {
    campaign.mods.lootLuckAdd = Number((campaign.mods.lootLuckAdd + v.lootLuckPct / 100).toFixed(2));
  }
}
