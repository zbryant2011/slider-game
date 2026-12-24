import type { Rarity, RarityMeta, Weapon, WeaponAffixId, WeaponArchetype } from './types';

export const RARITY_TABLE: Record<Rarity, RarityMeta> = {
  common: {
    id: 'common',
    label: 'COMMON',
    color: '#e2e8f0',
    bgTint: 'rgba(226, 232, 240, 0.12)',
    beamColor: 'rgba(226, 232, 240, 0.55)',
    damageMult: 1.0,
    critBonus: 0,
  },
  uncommon: {
    id: 'uncommon',
    label: 'UNCOMMON',
    color: '#34d399',
    bgTint: 'rgba(52, 211, 153, 0.16)',
    beamColor: 'rgba(52, 211, 153, 0.72)',
    damageMult: 1.26,
    critBonus: 0.04,
  },
  rare: {
    id: 'rare',
    label: 'RARE',
    color: '#38bdf8',
    bgTint: 'rgba(56, 189, 248, 0.18)',
    beamColor: 'rgba(56, 189, 248, 0.8)',
    damageMult: 1.58,
    critBonus: 0.08,
  },
  epic: {
    id: 'epic',
    label: 'EPIC',
    color: '#f472b6',
    bgTint: 'rgba(244, 114, 182, 0.2)',
    beamColor: 'rgba(244, 114, 182, 0.85)',
    damageMult: 2.0,
    critBonus: 0.13,
  },
  legendary: {
    id: 'legendary',
    label: 'LEGENDARY',
    color: '#fbbf24',
    bgTint: 'rgba(251, 191, 36, 0.22)',
    beamColor: 'rgba(251, 191, 36, 0.95)',
    damageMult: 2.55,
    critBonus: 0.18,
  },
};

export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

interface ArchetypeTemplate {
  archetype: WeaponArchetype;
  baseNames: string[];
  baseDamage: number;
  fireRate: number;
  pellets: number;
  spreadRad: number;
  bulletSpeed: number;
  pierce: number;
  critChance: number;
  critMult: number;
  splashRadius: number;
}

const ARCHETYPES: ArchetypeTemplate[] = [
  {
    archetype: 'carbine',
    baseNames: ['Pulse Carbine', 'Vanguard Rifle', 'Striker AR'],
    baseDamage: 12,
    fireRate: 4.4,
    pellets: 1,
    spreadRad: 0.03,
    bulletSpeed: 760,
    pierce: 0,
    critChance: 0.12,
    critMult: 1.85,
    splashRadius: 0,
  },
  {
    archetype: 'shotgun',
    baseNames: ['Breach Scattergun', 'Trench Ripper', 'Flak Sweeper'],
    baseDamage: 7.5,
    fireRate: 2.05,
    pellets: 4,
    spreadRad: 0.24,
    bulletSpeed: 680,
    pierce: 0,
    critChance: 0.14,
    critMult: 1.9,
    splashRadius: 0,
  },
  {
    archetype: 'railgun',
    baseNames: ['Rail Lance', 'Gauss Piercer', 'Helios Repeater'],
    baseDamage: 30,
    fireRate: 1.85,
    pellets: 1,
    spreadRad: 0.008,
    bulletSpeed: 1020,
    pierce: 2,
    critChance: 0.22,
    critMult: 2.25,
    splashRadius: 0,
  },
  {
    archetype: 'minigun',
    baseNames: ['Rotary Shredder', 'Vulcan Chaingun', 'Leadstorm MG'],
    baseDamage: 6.2,
    fireRate: 9.2,
    pellets: 1,
    spreadRad: 0.11,
    bulletSpeed: 790,
    pierce: 0,
    critChance: 0.09,
    critMult: 1.75,
    splashRadius: 0,
  },
  {
    archetype: 'plasma',
    baseNames: ['Plasma Mortar', 'Solar Lobber', 'Nova Cannon'],
    baseDamage: 22,
    fireRate: 2.25,
    pellets: 1,
    spreadRad: 0.02,
    bulletSpeed: 620,
    pierce: 0,
    critChance: 0.15,
    critMult: 2.0,
    splashRadius: 52,
  },
];

interface AffixDef {
  id: WeaponAffixId;
  prefix: string;
  label: string;
  apply: (w: Weapon) => void;
}

const AFFIXES: AffixDef[] = [
  {
    id: 'overclocked',
    prefix: 'Overclocked',
    label: '+24% Fire Rate',
    apply: (w) => {
      w.fireRate *= 1.24;
    },
  },
  {
    id: 'deadeye',
    prefix: 'Deadeye',
    label: '+18% Crit / +0.4x Crit',
    apply: (w) => {
      w.critChance = Math.min(0.85, w.critChance + 0.18);
      w.critMult += 0.4;
    },
  },
  {
    id: 'explosive',
    prefix: 'Volatile',
    label: 'Explosive Splash AoE',
    apply: (w) => {
      w.splashRadius = Math.max(w.splashRadius + 24, 46);
    },
  },
  {
    id: 'chain',
    prefix: 'Arc-Tuned',
    label: 'Chain Lightning x2',
    apply: (w) => {
      w.chainCount += 2;
    },
  },
  {
    id: 'piercing',
    prefix: 'Armor-Piercing',
    label: '+2 Pierce Through',
    apply: (w) => {
      w.pierce += 2;
    },
  },
  {
    id: 'bossbane',
    prefix: 'Titan-Slayer',
    label: '+45% Boss & Crate DMG',
    apply: (w) => {
      w.bossBonus += 0.45;
    },
  },
  {
    id: 'vampiric',
    prefix: 'Aegis',
    label: 'Kills Recharge Shield',
    apply: (w) => {
      w.shieldOnKill += 0.12;
    },
  },
];

let weaponUid = 1;

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

export function rollRarity(wave: number, minRarityIndex = 0): Rarity {
  // Higher waves gradually raise drop rarity weights
  const wBoost = Math.min(wave - 1, 10);
  const weights = [
    Math.max(8, 42 - wBoost * 4), // common
    Math.max(16, 33 - wBoost * 1.4), // uncommon
    16 + wBoost * 2.2, // rare
    7 + wBoost * 2.1, // epic
    2 + wBoost * 1.5, // legendary
  ];

  for (let i = 0; i < minRarityIndex; i++) {
    weights[i] = 0;
  }

  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return RARITY_ORDER[i];
  }
  return RARITY_ORDER[Math.max(minRarityIndex, 2)];
}

export function computeWeaponDps(w: Weapon): number {
  const avgCritFactor = 1 + w.critChance * (w.critMult - 1);
  const utilityBonus =
    1 +
    w.pierce * 0.14 +
    (w.splashRadius > 0 ? 0.22 : 0) +
    w.chainCount * 0.16 +
    w.bossBonus * 0.15;
  return Math.round(w.damage * w.pellets * w.fireRate * avgCritFactor * utilityBonus);
}

export function createStarterWeapon(): Weapon {
  const t = ARCHETYPES[0];
  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: 'Issue Pulse Carbine',
    archetype: t.archetype,
    rarity: 'common',
    level: 1,
    damage: t.baseDamage,
    fireRate: t.fireRate,
    pellets: t.pellets,
    spreadRad: t.spreadRad,
    bulletSpeed: t.bulletSpeed,
    pierce: t.pierce,
    critChance: t.critChance,
    critMult: t.critMult,
    splashRadius: t.splashRadius,
    chainCount: 0,
    bossBonus: 0,
    shieldOnKill: 0,
    affix: 'none',
    affixLabel: 'Balanced Auto-Fire',
    dps: 0,
  };
  weapon.dps = computeWeaponDps(weapon);
  return weapon;
}

export function generateWeapon(wave: number, forcedRarity?: Rarity, minRarityIndex = 0): Weapon {
  const rarity = forcedRarity ?? rollRarity(wave, minRarityIndex);
  const meta = RARITY_TABLE[rarity];
  const tmpl = pick(ARCHETYPES);

  // Wave scaling + small random RPG roll variance (0.93..1.12)
  const waveScale = 1 + (wave - 1) * 0.24;
  const variance = 0.93 + Math.random() * 0.19;
  const damage = Math.max(4, Math.round(tmpl.baseDamage * meta.damageMult * waveScale * variance * 10) / 10);

  const rarityIdx = RARITY_ORDER.indexOf(rarity);
  const extraPellets = tmpl.archetype === 'shotgun' && rarityIdx >= 3 ? 1 : 0;

  const weapon: Weapon = {
    id: `w-${weaponUid++}`,
    name: pick(tmpl.baseNames),
    archetype: tmpl.archetype,
    rarity,
    level: wave,
    damage,
    fireRate: Number((tmpl.fireRate * (1 + rarityIdx * 0.045)).toFixed(2)),
    pellets: tmpl.pellets + extraPellets,
    spreadRad: tmpl.spreadRad,
    bulletSpeed: tmpl.bulletSpeed,
    pierce: tmpl.pierce,
    critChance: Math.min(0.8, tmpl.critChance + meta.critBonus),
    critMult: Number((tmpl.critMult + rarityIdx * 0.1).toFixed(2)),
    splashRadius: tmpl.splashRadius,
    chainCount: 0,
    bossBonus: 0,
    shieldOnKill: 0,
    affix: 'none',
    affixLabel: 'Standard Optics',
    dps: 0,
  };

  // Uncommon and above always roll an RPG weapon affix; Legendary gets a bonus boost!
  if (rarityIdx >= 1) {
    const affix = pick(AFFIXES);
    affix.apply(weapon);
    weapon.affix = affix.id;
    weapon.affixLabel = affix.label;
    weapon.name = `${affix.prefix} ${weapon.name}`;
  }

  if (rarity === 'legendary') {
    weapon.damage = Math.round(weapon.damage * 1.12 * 10) / 10;
    weapon.critChance = Math.min(0.85, weapon.critChance + 0.08);
    if (weapon.chainCount === 0 && weapon.splashRadius === 0) {
      weapon.chainCount = 1;
      weapon.affixLabel += ' + Arc';
    }
  }

  if (wave >= 2) {
    const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
    const suffix = roman[Math.min(wave, roman.length - 1)] || `${wave}`;
    weapon.name = `${weapon.name} Mk.${suffix}`;
  }

  weapon.dps = computeWeaponDps(weapon);
  return weapon;
}
