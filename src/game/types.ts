export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'glitched';

export type GlitchQuirkId =
  | 'sine_wave_overdrive'
  | 'glass_overclock'
  | 'blood_siphon_cap'
  | 'volatile_chamber'
  | 'ricochet_virus'
  | 'scrap_fueled_core'
  | 'hyper_recoil_loop'
  | 'trooper_overfeed';

export interface GlitchQuirkMeta {
  id: GlitchQuirkId;
  name: string;
  shortBadge: string;
  upside: string;
  curse: string;
  label: string;
}

export type WeaponArchetypeId =
  | 'pulse_repeater'
  | 'prism_scattergun'
  | 'volt_rail_lance'
  | 'gyro_rocket_pod'
  | 'ricochet_disc'
  | 'arc_coil';

export type AffixId =
  | 'damage_pct'
  | 'fire_rate_pct'
  | 'crit_chance_pct'
  | 'crit_damage_pct'
  | 'multishot'
  | 'pierce'
  | 'blast_radius'
  | 'gate_flip_speed'
  | 'vault_breaker'
  | 'squad_fire_rate'
  | 'loot_luck'
  | 'scrap_gain';

export type LegendaryHookId =
  | 'crit_split_3'
  | 'prism_nova_burst'
  | 'rail_hyper_overcharge'
  | 'gyro_cluster_mini'
  | 'disc_bounce_split'
  | 'arc_overload_burst';

export interface RarityMeta {
  id: Rarity;
  label: string;
  color: string;
  bgTint: string;
  beamColor: string;
  glowColor: string;
  affixSlots: number;
  damageMult: number;
  critBonus: number;
  salvageScrap: number;
}

// ---------- Elements, Combos & Fixed Manufacturers (Phase 3 · G) ----------

export type ElementId = 'cryo' | 'shock' | 'plasma' | 'corrosive';

export type ComboId = 'superconduct' | 'meltdown' | 'thermal_shatter' | 'acid_arc';

export type ManufacturerId = 'kestrel' | 'redline' | 'meridian' | 'caldera' | 'parallax' | 'faraday';

export interface ElementMeta {
  id: ElementId;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  glowColor: string;
  tintRgba: string;
}

export interface ManufacturerMeta {
  id: ManufacturerId;
  name: string;
  code: string;
  color: string;
  traitName: string;
  traitDesc: string;
}

export interface EnemyStatusState {
  cryoTimer: number;
  brittleIcd: number;
  shockTimer: number;
  shockChainIcd: number;
  plasmaStacks: number; // 0..5
  plasmaTimer: number;
  plasmaRefDmg: number;
  burnTickTimer: number;
  burnAccumDmg: number;
  corrosiveStacks: number; // 0..3
  corrosiveTimer: number;
  comboIcd: number;
  superconductVulnTimer: number; // +25% Crit Damage taken for 2.5s
  recentElements: ElementId[]; // most recent active elements (max 2 pips rendered)
}

export interface AcidPoolZone {
  id: number;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  dpsRef: number;
}

// ---------- Depth-Scaled Rarity Economy (P2-1 / P3-7) ----------

/** Rarity band derived from Act + map depth (`endless` = Act 4+). */
export type DepthBand = 'act1_early' | 'act1_late' | 'act2' | 'act3' | 'endless';

/** Where a drop came from; modifies band weights/floors (see DROP_SOURCE_MODIFIERS). */
export type DropSource = 'standard' | 'vault' | 'elite' | 'boss';

/** Mutable soft anti-drought tracker (persisted in CampaignRunState between nodes). */
export interface LootDroughtState {
  consecutiveCommons: number;
  sinceRarePlus: number;
}

/** Inputs for a single depth-scaled rarity roll. */
export interface RarityRollContext {
  depth: number; // 1..8
  sector: number; // 1-based Act (4+ = Endless band)
  source?: DropSource; // default 'standard'
  lootLuck?: number; // additive luck (0.35 = +35%)
  minRarity?: Rarity; // extra hard floor (combined with source floor)
}

export interface AffixRoll {
  id: AffixId;
  badge: string; // concise tag e.g. "+CRIT", "PIERCE", "+VAULT"
  label: string; // readable e.g. "+18% Crit Chance"
  value: number;
}

export interface Weapon {
  id: string;
  name: string;
  shortName: string;
  archetype: WeaponArchetypeId;
  manufacturer: ManufacturerId;
  element: ElementId | null;
  rarity: Rarity;
  level: number;
  damage: number;
  fireRate: number;
  pellets: number;
  spreadRad: number;
  bulletSpeed: number;
  pierce: number;
  piercesShields: boolean;
  critChance: number;
  critMult: number;
  blastRadius: number;
  gateFlipMult: number; // multiplier to Flip-Gate damage (1 = baseline)
  vaultBreakerMult: number; // multiplier to Crates/Vaults/Bosses (1 = baseline)
  squadFireRateBonus: number; // additive % bonus to Trooper Pack & Wingmen fire rate
  lootLuckBonus: number; // additive luck bonus
  scrapGainBonus: number; // additive scrap multiplier
  affixes: AffixRoll[];
  tagBadges: string[]; // 1-2 concise badges for lane drop beams
  legendaryHook: LegendaryHookId | null;
  legendaryLabel: string | null;
  glitchQuirk?: GlitchQuirkId | null;
  glitchQuirkName?: string | null;
  glitchQuirkLabel?: string | null;
  glitchUpside?: string | null;
  glitchCurse?: string | null;
  dps: number;
  salvageValue: number;
}

// ---------- Hybrid Squad & 4 Specialized Class Slots ----------

export type WingmanId = 'vanguard_bruiser' | 'breacher_mech' | 'heavy_gunner';
export type DroneId = 'gate_hacker' | 'lockon_sniper' | 'tesla_sentinel' | 'magnet_scrap_bot';

export interface WingmanSlot {
  id: WingmanId;
  level: 1 | 2 | 3;
  side: 'left' | 'right';
  cooldown: number;
  muzzleFlash: number;
}

export interface DroneSlot {
  id: DroneId;
  level: 1 | 2 | 3;
  slotIndex: 0 | 1;
  x: number;
  y: number;
  cooldown: number;
  beamTimer: number;
  beamTargetX: number;
  beamTargetY: number;
  beamColor: string;
}

export interface PassiveAugment {
  id: string;
  title: string;
  description: string;
  rarity: Rarity;
  stats: string[];
  garageUnlock?: boolean;
  isGlitched?: boolean;
  reactive?: boolean;
  contractUnlockId?: string;
  armoryUnlockId?: string;
}

export interface BossRelic {
  id: string;
  title: string;
  description: string;
  rarity: 'legendary';
  stats: string[];
  contractUnlockId?: string;
  armoryUnlockId?: string;
}

export interface PlayerMods {
  damageMult: number;
  fireRateMult: number;
  critChanceAdd: number;
  critDamageAdd: number;
  extraPellets: number;
  extraPierce: number;
  blastRadiusAdd: number;
  gateFlipMult: number;
  vaultBreakerMult: number;
  squadFireRateMult: number;
  lootLuckAdd: number;
  scrapGainMult: number;
  magnetRangeAdd: number;
  heroMaxHp: number;
  heroMaxShield: number;
  moveSpeedMult?: number;
  comboDamageAdd?: number;
  statusPotencyAdd?: number;
}

// ---------- Persistent Campaign Run State (P2-1) ----------
// Run-level loadout that persists across Route Map nodes. Per-node combat state
// (Active Troopers, current Shield, entities, timeline) lives only inside the engine.

/** Serializable Wingman slot (runtime cooldown/flash fields are rebuilt each node). */
export interface CampaignWingmanSlot {
  id: WingmanId;
  level: 1 | 2 | 3;
  side: 'left' | 'right';
}

/** Serializable Drone slot (runtime position/beam fields are rebuilt each node). */
export interface CampaignDroneSlot {
  id: DroneId;
  level: 1 | 2 | 3;
  slotIndex: 0 | 1;
}

/** Cumulative run counters (feeds Synth-Core payout in P2-7 and End-of-Run summary). */
export interface CampaignRunTotals {
  nodesCleared: number;
  combatNodesCleared: number;
  elitesDefeated: number;
  bossesDefeated: number;
  kills: number;
  totalDamage: number;
  highestCrit: number;
  overcritCount: number;
  gatesFlipped: number;
  vaultsCracked: number;
  scrapEarned: number;
  scrapSpentAtShop: number;
  speedersKilled: number;
  maxTroopers: number;
  weaponsLooted: number;
  combosTriggered: number;
  combosByType: Record<ComboId, number>;
}

export type CampaignRunStatus = 'active' | 'victory' | 'defeated' | 'extracted';

export type CombatNodeKind =
  | 'highway_clash'
  | 'elite_convoy'
  | 'vault_heist'
  | 'boss_interchange';

export type MapNodeType =
  | CombatNodeKind
  | 'chop_shop'
  | 'service_bay'
  | 'glitch_signal';

/** One node on the branching Neon GPS Route Map (P2-2). */
export interface MapNode {
  id: string;
  row: number; // 1..totalRows (1 = entry, totalRows = Boss Interchange)
  col: number; // 0..(rowCount - 1), left to right
  lanePos: number; // normalized horizontal position 0..1 for SVG/DOM rendering
  type: MapNodeType;
  nextIds: string[];
  prevIds: string[];
  visited: boolean;
  cleared: boolean;
}

/** Complete branching Sector map DAG persisted alongside CampaignRunState. */
export interface SectorMap {
  sector: number;
  seed: number;
  totalRows: number;
  nodes: MapNode[];
  currentNodeId: string | null; // last cleared node id (null before Row 1)
  visitedPath: string[];
}

/** JSON-serializable persistent run state (safe for localStorage auto-save in P2-2). */
export interface CampaignRunState {
  version: number;
  runId: string;
  seed: number;
  runnerId: string;
  status: CampaignRunStatus;
  sector: number; // 1-based; 2+ = Overdrive Sectors
  depth: number; // current/next map depth 1..8 within the act
  heatLevel: number; // Overdrive Heat 0..10
  banishCharges: number;
  banishedKeys: string[];
  bountyCritStacks: number;
  runStartTimeMs: number;
  runDurationSeconds: number;
  heroHp: number; // carries between nodes (heal via Service Bay / Chop Shop / Relics)
  heroMaxHp: number;
  heroMaxShield: number; // Shield refills to this at every node start
  weapon: Weapon;
  wingmen: CampaignWingmanSlot[];
  drones: CampaignDroneSlot[];
  augmentIds: string[]; // Passive Augments taken (stat effects are baked into `mods`)
  relicIds: string[]; // Boss / Elite Relics (P2-3+)
  mods: PlayerMods; // accumulated persistent stat mods (heroMaxHp/heroMaxShield mirror top-level fields)
  runScrap: number;
  baseStartingTroopers: number; // Active Troopers reset to this at every combat node
  rerollCharges: number;
  shopPaidRerollsUsed: number;
  shopTroopersBought: number;
  synthCoresEarned: number;
  lootGuard: LootDroughtState;
  totals: CampaignRunTotals;
  map: SectorMap | null;
  seenEventIds?: string[];
}

/** Per-node parameters supplied by the Route Map (P2-2/P2-3) when launching combat. */
export interface CombatNodeParams {
  nodeKind?: CombatNodeKind;
  depth?: number; // defaults to campaign.depth
  sector?: number; // defaults to campaign.sector
}

/** Outcome of one combat node, written back into the campaign via applyCombatNodeResult(). */
import type { NodeScrapBountyBreakdown } from './config/rewards';
import type { NodeTelemetrySample } from './telemetry';

export interface CombatNodeResult {
  victory: boolean;
  nodeKind: CombatNodeKind;
  depth: number;
  sector: number;
  heroHp: number;
  heroMaxHp: number;
  heroMaxShield: number;
  weapon: Weapon;
  wingmen: CampaignWingmanSlot[];
  drones: CampaignDroneSlot[];
  augmentIds: string[];
  mods: PlayerMods;
  runScrap: number; // total run scrap after the node
  baseStartingTroopers: number;
  scrapEarned: number; // scrap gained during this node
  elitesDefeated: number;
  bossDefeated: boolean;
  banishCharges: number;
  banishedKeys: string[];
  bountyCritStacks: number;
  speedersKilled: number;
  lowHpEliteClear: boolean;
  lootGuard: LootDroughtState;
  scrapBounty?: NodeScrapBountyBreakdown;
  telemetry?: NodeTelemetrySample;
  effectiveDpsEnd?: number;
  critChanceTotal?: number;
  stats: RunStats;
}

// ---------- Lane Interactables (P1-2) ----------

export type LaneIndex = 0 | 1 | 2;
export type GateKind = 'troopers' | 'troopers_mult' | 'fire_rate' | 'damage' | 'crit_chance';
export type GateClaimMode = 'on_hit' | 'on_pass';

export interface FlipGate {
  id: number;
  lane: LaneIndex;
  forkId: number | null; // paired gates share forkId; claiming or entering one despawns the other
  x: number;
  y: number;
  w: number;
  h: number;
  kind: GateKind;
  value: number; // current displayed value (e.g. -5..+8 troopers, or -15..+30 %, or 1..2 for mult)
  step: number;
  charge: number;
  chargeNeeded: number;
  minValue: number;
  maxValue: number;
  claimedCount: number; // number of positive ticks already granted on bullet hit
  hitFlash: number;
  flipFlash: number;
  consumed: boolean;
  lockedOut: boolean;
  overclockEligible: boolean;
  overclockCharge: number;
  overclockNeeded: number;
  overclocked: boolean;
}

export type CrateKind = 'armored' | 'vault';

export interface LootCrate {
  id: number;
  kind: CrateKind;
  forkId: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  hp: number;
  maxHp: number;
  rarity: Rarity;
  hitFlash: number;
  weapon: Weapon | null; // armored crates drop instant weapon; vault crates trigger Synth-Terminal Draft
  unlocked: boolean;
  broken: boolean;
  overclockEligible: boolean;
  overclockCharge: number;
  overclockNeeded: number;
  overclocked: boolean;
}

export interface ExplosiveBarrel {
  id: number;
  x: number;
  y: number;
  radius: number;
  vy: number;
  hp: number;
  maxHp: number;
  blastRadius: number;
  blastDamage: number;
  element: ElementId | null;
  hitFlash: number;
  detonated: boolean;
}

export interface ShieldBarrier {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  broken: boolean;
}

export interface LootDrop {
  id: number;
  kind: 'weapon' | 'scrap';
  x: number;
  y: number;
  vx: number;
  vy: number;
  weapon?: Weapon;
  scrapAmount: number;
  rarity: Rarity;
  pulse: number;
  collected: boolean;
  magnetized: boolean;
}

// ---------- Enemies & Multi-Part Boss (P1-6 / P3-8 / P3-9) ----------

export type EnemyKind =
  | 'swarm_runner'
  | 'barrier_bruiser'
  | 'bomb_bot'
  | 'lane_sniper'
  | 'loot_speeder'
  | 'mini_boss'
  | 'shield_pylon_drone'
  | 'solar_prism_turret'
  | 'vault_guardian_mech';

export type EnemyTier = 'standard' | 'armored' | 'overcharged' | 'apex';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  level: number;
  tier: EnemyTier;
  isEliteVariant?: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  shieldHp: number; // Barrier Bruiser frontal shield
  maxShieldHp: number;
  trooperDamage: number; // troopers shaved on collision
  heroDamage: number; // hero shield/HP damage on direct hit or if troopers=0
  scrapReward: number;
  score: number;
  hitFlash: number;
  wobblePhase: number;
  knockbackTimer: number;
  status?: EnemyStatusState;
  // Marching horde engagement at Defense Line
  engaged?: boolean;
  attackCooldown?: number;
  /** Lane-locked mobs (swarm runners, bruisers): home lane center X and formation offset within it. */
  laneX?: number;
  laneOffsetX?: number;
  attackFlash?: number;
  // Lane Sniper telegraph state
  sniperState?: 'entering' | 'aiming' | 'firing' | 'cooldown';
  sniperTimer?: number;
  sniperStopY?: number;
  sniperLaneX?: number;
  // Loot-Speeder horizontal drift
  speederDir?: 1 | -1;
  // Act 2 Shield Pylon Drone state
  pylonCooldown?: number;
  pylonTargets?: number[];
  // Act 3 Solar Prism Turret state
  prismState?: 'entering' | 'aiming' | 'sweeping' | 'cooldown';
  prismTimer?: number;
  prismStopY?: number;
  prismAngle?: number;
  prismSweepDir?: 1 | -1;
  // Mini-Boss sliding laser & burst AI state
  miniBossState?: 'entering' | 'patrol' | 'telegraph' | 'sweeping' | 'cooldown';
  miniBossTimer?: number;
  miniBossSweepDir?: 1 | -1;
  miniBossVolleyCd?: number;
  spawnedAt?: number;
  firstHitAt?: number;
  dead?: boolean;
}

export interface EnemyProjectile {
  id: number;
  kind: 'artillery_shell' | 'rolling_mine' | 'solar_orb';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  hp: number;
  maxHp: number;
  color: string;
  accentColor: string;
  life: number;
  pulse: number;
  hitFlash?: number;
}

export interface EnemySweepingLaser {
  id: number;
  enemyId: number;
  x: number;
  y: number;
  startX: number;
  endX: number;
  width: number;
  phase: 'telegraph' | 'fire';
  progress: number;
  damage: number;
  hitCooldown: number;
  color: string;
  accentColor: string;
}

export interface SniperBeam {
  id: number;
  enemyId: number;
  x: number;
  y: number;
  width: number;
  phase: 'telegraph' | 'fire';
  progress: number; // 0..1
  damage: number;
  hasHit: boolean;
}

export interface OrbitalStrike {
  id: number;
  x: number;
  y: number;
  radius: number;
  timer: number;
  duration: number; // 1.5s telegraph
  phase: 'telegraph' | 'impact';
  damage: number;
  hasHit: boolean;
}

export interface SolarPrismRay {
  id: number;
  enemyId: number;
  ownerKind?: 'enemy' | 'boss';
  mirrorPartId?: number;
  x: number;
  y: number;
  angle: number; // radians from straight down (0 = straight down)
  length: number;
  width: number;
  phase: 'telegraph' | 'fire';
  progress: number;
  damage: number;
  hitCooldown: number;
}

export type BossKind = 'war_rig' | 'aegis_carrier' | 'helios_zero';

export type BiomeId = 'neon_skyway' | 'orbital_causeway' | 'solar_vault';

export type BossPartKind =
  | 'left_turret'
  | 'right_turret'
  | 'armor_pod'
  | 'crit_core'
  | 'left_shield_pylon'
  | 'right_shield_pylon'
  | 'left_missile_pod'
  | 'right_missile_pod'
  | 'carrier_core'
  | 'mirror_shield'
  | 'sovereign_core';

export interface BossPart {
  id: number;
  kind: BossPartKind;
  label: string;
  offsetX: number;
  offsetY: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  exposed: boolean;
  destroyed: boolean;
  hitFlash: number;
  shieldHp?: number;
  maxShieldHp?: number;
  orbitAngle?: number;
  orbitRadiusX?: number;
  orbitRadiusY?: number;
  deflectFlash?: number;
}

export interface BossLaserAttack {
  active: boolean;
  phase: 'telegraph' | 'firing';
  timer: number;
  duration: number;
  laneX: number; // center X of sweeping/targeted beam
  startX: number;
  endX: number;
  width: number;
  damagePerHit: number;
  hitCooldown: number;
}

export interface SectorBoss {
  id: number;
  kind: BossKind;
  act: number;
  name: string;
  x: number;
  y: number;
  targetY: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  shieldHp: number;
  maxShieldHp: number;
  phase: 1 | 2 | 3;
  strafePhase: number;
  attackCooldown: number;
  supplyGateCooldown: number;
  spawnAddCooldown: number;
  parts: BossPart[];
  laser: BossLaserAttack;
  secondaryLaser?: BossLaserAttack;
  missileCooldown?: number;
  singularityTimer?: number;
  attackPatternIndex?: number;
  ramState?: 'idle' | 'telegraph' | 'charging' | 'returning';
  ramTimer?: number;
  ramDuration?: number;
  ramLaneX?: number;
  ramHasHit?: boolean;
  volleyCooldown?: number;
  volleyShotsLeft?: number;
  volleySafeLane?: LaneIndex;
  mineCooldown?: number;
  orbVolleyCooldown?: number;
  orbWavesLeft?: number;
  prismSalvoCooldown?: number;
  cascadeStrikes?: Array<{ lane: LaneIndex; delay: number }>;
  droneSquadCooldown?: number;
  status?: EnemyStatusState;
  hitFlash: number;
  defeated: boolean;
}

// ---------- Projectiles & VFX ----------

export type BulletSource = 'hero' | 'trooper' | 'veteran' | 'wingman' | 'drone';

export interface Bullet {
  active: boolean;
  poolIndex?: number;
  source: BulletSource;
  archetype: WeaponArchetypeId;
  rarity: Rarity;
  element: ElementId | null;
  /** Inherited visual element for trooper/veteran shots without altering status proc balance */
  visualElement?: ElementId | null;
  manufacturer?: ManufacturerId;
  bounceStacks?: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  critTier: 0 | 1 | 2; // 0=normal, 1=crit, 2=overcrit
  pierceLeft: number;
  piercesShields: boolean;
  blastRadius: number;
  gateFlipMult: number;
  vaultBreakerMult: number;
  knockback: number;
  color: string;
  width: number;
  length: number;
  life: number;
  hitIds: Set<number>;
  legendaryHook: LegendaryHookId | null;
  homingTargetId?: number;
  bouncesLeft?: number;
  hasSplit?: boolean;
  chainCount?: number;
  sinePhase?: number;
  sineAmp?: number;
  isRicochetVirus?: boolean;
  hasBouncedOrPierced?: boolean;
  volatileSplash?: boolean;
}

export interface DamageNumber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  accentColor?: string;
  scale: number;
  life: number;
  maxLife: number;
  critTier: 0 | 1 | 2;
  isBanner?: boolean;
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
  gravity: number;
}

export interface EffectRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth?: number;
}

export interface LaserZap {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

export interface ComboBurst {
  comboId: ComboId;
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
}

// ---------- Draft, HUD, Telemetry & Debug ----------

export type DraftCardKind = 'wingman' | 'drone' | 'augment' | 'weapon';

export interface DraftOption {
  id: string;
  kind: DraftCardKind;
  title: string;
  subtitle: string;
  rarity: Rarity;
  badge: string;
  stats: string[];
  isUpgrade?: boolean;
  upgradeLevel?: number;
  wingmanId?: WingmanId;
  droneId?: DroneId;
  weapon?: Weapon;
  augmentId?: string;
  banishKey?: string;
}

export interface RunStats {
  victory: boolean;
  elapsedSeconds: number;
  zoneProgress: number;
  totalDamage: number;
  highestCrit: number;
  overcritCount: number;
  maxTroopers: number;
  kills: number;
  cratesBroken: number;
  vaultsCracked: number;
  gatesFlipped: number;
  scrapCollected: number;
  weaponsLooted: number;
  score: number;
  speedersKilled: number;
  combosTriggered: number;
  combosByType: Record<ComboId, number>;
}

export interface SquadDisplayUnit {
  x: number;
  y: number;
  isVeteran: boolean;
  scale: number;
  tier?: 1 | 2 | 3 | 4 | 5;
}

export interface HudSnapshot {
  state: GameState;
  heroHp: number;
  heroMaxHp: number;
  heroShield: number;
  heroMaxShield: number;
  trooperCount: number;
  veteranCount: number;
  packDps: number;
  effectiveFirepowerTroopers: number;
  nextVeteranProgress: number; // 0..1 progress toward next Veteran condensation
  condensationRatio: number;
  runScrap: number;
  zoneProgress: number; // 0..1
  elapsedSeconds: number;
  phaseLabel: string;
  bossActive: boolean;
  bossHpPct: number;
  bossName: string;
  bossShieldPct: number;
  weapon: Weapon;
  effectiveDps: number;
  critChanceTotal: number;
  combosTriggered: number;
  spoolRatio: number;
  meridianLockStacks: number;
  heatLevel: number;
  comboOverdriveStacks: number;
  activeReactiveBuffs?: string[];
  wingmen: Array<{
    id: WingmanId;
    name: string;
    level: 1 | 2 | 3;
    side: 'left' | 'right';
    color: string;
    element: ElementId | 'hero' | null;
  }>;
  drones: Array<{
    id: DroneId;
    name: string;
    level: 1 | 2 | 3;
    color: string;
    element: ElementId | 'hero' | null;
  }>;
  mods: PlayerMods;
  nodeBuffs: { damageAdd: number; fireRateAdd: number; critChanceAdd: number };
  depth: number;
  sector: number;
  act: number;
  biomeId: BiomeId;
  biomeName: string;
  isEndless: boolean;
  enemyLevel: number;
  enemyTier: EnemyTier;
  baseStartingTroopers: number;
  nodeKind: CombatNodeKind;
}

export type GameState = 'title' | 'map' | 'playing' | 'draft' | 'paused' | 'victory' | 'gameover';

export interface BalanceConfig {
  worldWidth: number;
  worldHeight: number;
  roadLeft: number;
  roadRight: number;
  playerY: number;
  baseScrollSpeed: number;
  laneSpeedScale: number;
  gateClaimMode: GateClaimMode;
  enemyConvergeY: number;
  enemyAttackInterval: number;
  /** Multiplier on horde-column runner counts (enemy density). */
  enemyDensityMult: number;
  /** Max simultaneous enemies before filler waves pause. */
  maxActiveEnemies: number;
  /** Scales every encounter's filler-wave interval (lower = more frequent waves). */
  fillerIntervalScale: number;
  /** Hard floor on seconds between filler waves. */
  fillerMinInterval: number;
  /** Chance a filler wave also drops a small mob picket in front of a power-up lane. */
  powerLanePicketChance: number;
  /** Seconds between ranged breach shots from dug-in mobs when you are NOT in their lane. */
  enemyBreachInterval: number;
  /** Fraction of heroDamage dealt by each breach shot. */
  enemyBreachDamageMult: number;
  heroBaseHp: number;
  heroBaseShield: number;
  shieldRegenDelay: number;
  shieldRegenRate: number;
  startingTroopers: number;
  trooperSoftCap: number;
  trooperHardCap: number;
  condensationRatio: number; // e.g., 10 basic troopers -> 1 Veteran trooper
  maxVisibleTroopers: number;
  formationSpread: number; // horizontal spacing multiplier (0.6..1.6)
  trooperFireRateMult: number;
  trooperDamageMult: number;
  veteranDamageBonus: number;
  maxActiveBullets: number;
  aggregateTrooperDamageNumbers: boolean;
  aggregateRapidHits: boolean;
  trooperDmgThrottleMs: number;
  postDraftGraceSeconds: number;
  zoneDurationSeconds: number;
}

export interface RenderState {
  time: number;
  state: GameState;
  act: number;
  biomeId: BiomeId;
  isEndless: boolean;
  roadScroll: number;
  horizonPulse: number;
  shakeOffsetX: number;
  shakeOffsetY: number;
  hordeLane: LaneIndex | null;
  gateClaimMode: GateClaimMode;
  playerX: number;
  playerBankAngle: number;
  heroHp: number;
  heroMaxHp: number;
  heroShield: number;
  heroMaxShield: number;
  heroInvulnTimer: number;
  heroHurtFlash: number;
  muzzleFlashTimer: number;
  dragging: boolean;
  spoolRatio: number;
  meridianLockTargetId: number | null;
  meridianLockStacks: number;
  dysonSweepTimer: number;
  dysonSweepMax: number;
  trooperCount: number;
  veteranCount: number;
  trooperUnits: SquadDisplayUnit[];
  wingmen: WingmanSlot[];
  drones: DroneSlot[];
  weapon: Weapon;
  scrapMult: number;
  gates: FlipGate[];
  crates: LootCrate[];
  barrels: ExplosiveBarrel[];
  barriers: ShieldBarrier[];
  acidPools: AcidPoolZone[];
  drops: LootDrop[];
  enemies: Enemy[];
  sniperBeams: SniperBeam[];
  orbitalStrikes: OrbitalStrike[];
  prismRays: SolarPrismRay[];
  enemyProjectiles: EnemyProjectile[];
  enemyLasers: EnemySweepingLaser[];
  boss: SectorBoss | null;
  bullets: Bullet[];
  dmgNumbers: DamageNumber[];
  particles: Particle[];
  rings: EffectRing[];
  zaps: LaserZap[];
  comboBursts: ComboBurst[];
  bannerText: string;
  bannerSubtext: string;
  bannerColor: string;
  bannerTimer: number;
  graceTimer: number;
  finishGateY: number | null;
  finishGateCrossed: boolean;
  outroKind: NodeOutroKind;
  outroProgress: number;
}

export type NodeOutroKind = 'none' | 'victory_cruise' | 'boss_explode' | 'defeat_fade';

// ---------- Build & Career Dossier / Run History / Field Codex (P3-6) ----------

export interface ComboMatrixEntry {
  comboId: ComboId;
  label: string;
  color: string;
  pair: [ElementId, ElementId];
  sourcesA: string[];
  sourcesB: string[];
  status: 'LIVE' | 'PARTIAL' | 'OFF';
}

export interface RunSnapshot {
  runId: string;
  timestamp: number;
  runnerId: string;
  heatLevel: number;
  sector: number;
  depth: number;
  outcome: 'victory' | 'extracted' | 'defeated';
  seed: number;
  durationSeconds: number;
  weapon: Weapon;
  wingmen: CampaignWingmanSlot[];
  drones: CampaignDroneSlot[];
  augmentIds: string[];
  relicIds: string[];
  mods: PlayerMods;
  heroMaxHp: number;
  heroMaxShield: number;
  baseStartingTroopers: number;
  maxTroopers: number;
  effectiveDps: number;
  packDps: number;
  totalCritChance: number;
  kills: number;
  totalDamage: number;
  highestCrit: number;
  overcritCount: number;
  combosTriggered: number;
  combosByType: Record<ComboId, number>;
  gatesFlipped: number;
  vaultsCracked: number;
  elitesDefeated: number;
  bossesDefeated: number;
  speedersKilled: number;
  scrapEarned: number;
  scrapSpentAtShop: number;
  synthCoresEarned: number;
  nodesCleared: number;
  pinReason?: 'highest_heat_victory' | 'deepest_endless' | 'highest_crit';
}

export interface RunnerCareerRecord {
  runs: number;
  wins: number;
  bestAct: number;
  highestHeatCleared: number;
}

export interface CodexState {
  weapons: string[];
  manufacturers: string[];
  elements: string[];
  combos: string[];
  quirks: string[];
  augments: string[];
  glitchedAugments: string[];
  relics: string[];
  bosses: string[];
}

export interface CareerHistoryState {
  version: number;
  runs: RunSnapshot[]; // most recent 20
  pinned: {
    highestHeatVictory: RunSnapshot | null;
    deepestEndless: RunSnapshot | null;
    highestCrit: RunSnapshot | null;
  };
  lifetime: {
    totalRuns: number;
    victories: number;
    extractions: number;
    highestAct: number;
    totalKills: number;
    totalCombos: number;
    combosByType: Record<ComboId, number>;
    allTimeHighestCrit: number;
    allTimeMaxTroopers: number;
    totalSynthCores: number;
    totalVaultsCracked: number;
    totalGatesFlipped: number;
    totalSpeedersKilled: number;
    bestRunGatesFlipped: number;
    bestRunVaultsCracked: number;
    bestRunScrapSpentAtShop: number;
    hasLowHpEliteClear: boolean;
    hasGlitchedActWin: boolean;
    byArchetype: Record<string, number>;
    byManufacturer: Record<string, number>;
    byElement: Record<string, number>;
  };
  runners: Record<string, RunnerCareerRecord>;
  codex: CodexState;
}
