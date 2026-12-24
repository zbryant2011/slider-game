export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type WeaponArchetype = 'carbine' | 'shotgun' | 'railgun' | 'minigun' | 'plasma';

export type WeaponAffixId =
  | 'none'
  | 'overclocked'
  | 'deadeye'
  | 'explosive'
  | 'chain'
  | 'piercing'
  | 'bossbane'
  | 'vampiric';

export interface RarityMeta {
  id: Rarity;
  label: string;
  color: string;
  bgTint: string;
  beamColor: string;
  damageMult: number;
  critBonus: number;
}

export interface Weapon {
  id: string;
  name: string;
  archetype: WeaponArchetype;
  rarity: Rarity;
  level: number;
  damage: number;
  fireRate: number; // shots per second per trooper
  pellets: number;
  spreadRad: number;
  bulletSpeed: number;
  pierce: number;
  critChance: number;
  critMult: number;
  splashRadius: number;
  chainCount: number;
  bossBonus: number;
  shieldOnKill: number;
  affix: WeaponAffixId;
  affixLabel: string;
  dps: number; // estimated effective DPS per trooper
}

export type GateKind = 'squad' | 'fireRate' | 'damage' | 'crit' | 'multishot';

export interface UpgradeGate {
  id: number;
  lane: 'left' | 'right';
  x: number;
  y: number;
  w: number;
  h: number;
  kind: GateKind;
  value: number; // e.g. -2..+6 for squad, or +10..+35 for %
  step: number; // increment per full charge
  charge: number; // current damage absorbed toward next step
  chargeNeeded: number;
  maxValue: number;
  hitFlash: number;
  consumed: boolean;
}

export type EnemyKind = 'drone' | 'raider' | 'boss';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  damage: number; // squad troopers knocked out on impact
  score: number;
  hitFlash: number;
  wobblePhase: number;
  dropsLoot: boolean;
  dead?: boolean;
}

export interface LootCrate {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  hp: number;
  maxHp: number;
  rarity: Rarity;
  hitFlash: number;
  guaranteedWeapon: Weapon;
}

export interface LootPickup {
  id: number;
  x: number;
  y: number;
  vy: number;
  weapon: Weapon;
  pulse: number;
  collected: boolean;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  isCrit: boolean;
  archetype: WeaponArchetype;
  rarity: Rarity;
  pierceLeft: number;
  splashRadius: number;
  chainCount: number;
  bossBonus: number;
  hitIds: Set<number>;
  life: number;
}

export interface DamageNumber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  gravity?: number;
}

export interface EffectRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface LightningArc {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
}

export interface PlayerMods {
  fireRateMult: number;
  damageMult: number;
  critChanceAdd: number;
  extraPellets: number;
  armorShield: number; // absorbs squad loss before losing troopers
}

export interface DraftOption {
  id: string;
  type: 'weapon' | 'perk';
  title: string;
  subtitle: string;
  rarity: Rarity;
  badge: string;
  stats: string[];
  weapon?: Weapon;
  applyPerk?: () => void;
}

export interface RunStats {
  wave: number;
  score: number;
  kills: number;
  highestCrit: number;
  cratesBroken: number;
  weaponsLooted: number;
  maxSquad: number;
}

export interface HudSnapshot {
  wave: number;
  score: number;
  waveProgress: number; // 0..1
  phaseLabel: string;
  squadCount: number;
  armorShield: number;
  weapon: Weapon;
  effectiveTeamDps: number;
  mods: PlayerMods;
}
