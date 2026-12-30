import { SoundFX } from './audio';
import { computeNodeScrapBounty } from './config/rewards';
import type { NodeTelemetrySample } from './telemetry';
import { getActConfig } from './config/acts';
import {
  BALANCE,
  getLaneCenter,
  getLaneLeft,
  LANE_W,
  PLAYER_Y,
  resetBalanceConfig,
  ROAD_CENTER,
  ROAD_LEFT,
  ROAD_RIGHT,
  ROAD_W,
  WORLD_H,
} from './config/balance';
import { DRONE_CONFIGS, PASSIVE_AUGMENTS, WINGMAN_CONFIGS } from './config/classes';
import {
  COMBO_BOSS_HULL_SCALE,
  COMBO_CONFIG,
  COMBO_TARGET_ICD,
  createEmptyComboCounts,
  createEmptyEnemyStatus,
  ELEMENT_IDS,
  ELEMENT_META,
  ELEMENT_STATUS_CONFIG,
  ELEMENTAL_BARREL_CHANCE,
  ELEMENTAL_BARREL_RADIUS,
  KINETIC_DAMAGE_BONUS,
  resolveComboPair,
} from './config/elements';
import {
  buildNodeEncounter,
  ENEMY_CONFIGS,
  GATE_TEMPLATES,
  getEnemyLevel,
  getEnemyStatsForLevel,
  getEnemyTier,
  getExpectedDepthDps,
  getSectorBossHpForSector,
  getGateStageProfile,
  getWaveDensityProfile,
  OVERCLOCK_CONFIG,
  SECTOR_BOSS_CONFIG,
  type NodeEncounterProfile,
  type ZoneTimelineEvent,
} from './config/encounters';
import {
  GLITCH_AUGMENTS,
  GLITCH_DROP_ODDS,
} from './config/glitch';
import { getHeatEffects, clampHeatLevel, type ResolvedHeatEffects } from './config/heat';
import {
  getBonusPelletsForRank,
  getMultishotDamageScale,
  RARITY_ORDER,
  RARITY_TABLE,
  WEAPON_ARCHETYPES,
} from './config/weapons';
import {
  applyPassiveAugmentStats,
  createCampaignRun,
  createDefaultPlayerMods,
} from './campaign';
import {
  bumpRarity,
  clampEncounterFloor,
  cloneWeapon,
  computeWeaponDps,
  createLootDroughtState,
  createStarterWeapon,
  generateReplacementDraftOption,
  generateSynthTerminalDraft,
  generateWeapon,
  getBaseNodeWeaponLevel,
  isAutoScrapWeapon,
  rollGlitchedWildcard,
  rollRarity,
} from './loot';
import { CanvasGameRenderer } from './render/canvasRenderer';
import { PixiGameRenderer } from './render/pixiRenderer';
import { PerfMonitor } from './render/perfMonitor';
import type {
  GameRenderer,
  PerfTelemetrySnapshot,
  QualityOverride,
  QualityTier,
  RendererMode,
} from './render/types';
import { COMBO_VFX_PROFILES, QUALITY_PRESETS } from './config/vfx';
import type {
  AcidPoolZone,
  BalanceConfig,
  BossPart,
  Bullet,
  BulletSource,
  CampaignRunState,
  CombatNodeKind,
  CombatNodeParams,
  CombatNodeResult,
  ComboBurst,
  ComboId,
  CrateKind,
  DamageNumber,
  DraftOption,
  DroneId,
  DroneSlot,
  DropSource,
  EffectRing,
  ElementId,
  Enemy,
  EnemyKind,
  EnemyProjectile,
  EnemyStatusState,
  EnemySweepingLaser,
  ExplosiveBarrel,
  FlipGate,
  GameState,
  GateKind,
  GlitchQuirkId,
  HudSnapshot,
  LaneIndex,
  LaserZap,
  LootCrate,
  LootDrop,
  LootDroughtState,
  ManufacturerId,
  NodeOutroKind,
  OrbitalStrike,
  Particle,
  PlayerMods,
  Rarity,
  RenderState,
  RunStats,
  SectorBoss,
  ShieldBarrier,
  SniperBeam,
  SolarPrismRay,
  SquadDisplayUnit,
  Weapon,
  WeaponArchetypeId,
  WingmanId,
  WingmanSlot,
} from './types';

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onLootToast: (text: string, color: string) => void;
  onDraftTrigger: (sourceLabel: string, options: DraftOption[]) => void;
  onRunEnd: (
    stats: RunStats,
    weapon: Weapon,
    wingmen: HudSnapshot['wingmen'],
    drones: HudSnapshot['drones']
  ) => void;
  onNodeComplete?: (result: CombatNodeResult) => void;
}

export class LootLaneEngine {
  private canvas: HTMLCanvasElement;
  private renderer: GameRenderer;
  private rendererMode: RendererMode = 'pixi';
  private rendererReady = false;
  private readonly perfMonitor = new PerfMonitor();
  private comboBursts: ComboBurst[] = [];
  private bulletFreeStack: number[] = [];
  private readonly enemyById = new Map<number, Enemy>();
  private lastDmgPruneClock = 0;
  private dmgOverflowCursor = 0;
  private particleOverflowCursor = 0;
  private heroDmgBuffer = new Map<number, { x: number; y: number; sum: number; lastEmitAt: number }>();
  public audio = new SoundFX();
  private callbacks: EngineCallbacks;

  private rafId = 0;
  private lastTs = 0;
  private clock = 0;
  public state: GameState = 'title';

  // Campaign / Node context (P2-1 / Phase 3 H/J)
  private currentDepth = 1;
  private currentSector = 1;
  private currentNodeKind: CombatNodeKind = 'highway_clash';
  private heatLevel = 0;
  private banishCharges = 0;
  private banishedKeys: string[] = [];
  private bountyCritStacks = 0;
  private nodeSpeedersKilled = 0;
  private lowHpEliteClear = false;
  private draftExtraCardUnlocked = false;
  private lastDraftSource: DropSource = 'standard';
  private baseStartingTroopers = BALANCE.startingTroopers;
  private augmentIds: string[] = [];
  private relicIds: string[] = [];
  private lootGuard: LootDroughtState = createLootDroughtState();
  private nodeStartScrap = 0;
  private nodeElitesDefeated = 0;
  private currentEncounter: NodeEncounterProfile = buildNodeEncounter('highway_clash', 1, 1);
  private currentTimeline: ZoneTimelineEvent[] = this.currentEncounter.timeline;
  private currentNodeDuration = this.currentEncounter.durationSeconds;
  private nodeTimelineDone = false;
  private nodeSweepTimer = 0;
  private miniBossDefeated = false;
  private finishWarningShown = false;
  private nodeOutroKind: NodeOutroKind = 'none';
  private nodeOutroTimer = 0;
  private nodeOutroDuration = 0;
  private finishGateY: number | null = null;
  private finishGateCrossed = false;
  private bossBlastCooldown = 0;
  private victorySoundPlayed = false;

  // Hero & Hybrid Squad
  private playerX = ROAD_CENTER;
  private prevPlayerX = ROAD_CENTER;
  private targetX = ROAD_CENTER;
  private playerBankAngle = 0;
  private heroHp = BALANCE.heroBaseHp;
  private heroShield = BALANCE.heroBaseShield;
  private shieldRegenCooldown = 0;
  private heroInvulnTimer = 0;
  private heroHurtFlash = 0;
  private graceTimer = 0;

  private trooperCount = BALANCE.startingTroopers;
  private wingmen: WingmanSlot[] = [];
  private drones: DroneSlot[] = [];
  private weapon: Weapon = createStarterWeapon();
  private mods: PlayerMods = createDefaultPlayerMods();
  private nodeMods = { damageAdd: 0, fireRateAdd: 0, critChanceAdd: 0 };
  private runScrap = 0;

  // Firing timers & counters
  private heroFireCooldown = 0;
  private trooperFireCooldown = 0;
  private heroVolleyCount = 0;
  private veteranVolleyCount = 0;
  private muzzleFlashTimer = 0;

  // Input state
  private dragging = false;
  private keys = { left: false, right: false };

  // World & Zone Pacing
  private roadScroll = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private minorShakeCooldown = 0;
  private elapsedSeconds = 0;
  private timelineIndex = 0;
  private fillerCooldown = 3.5;
  private armoredCrateCooldown = 10.0;
  private gateWaveCooldown = 0;
  private activeHordeLane: LaneIndex = 2;
  private laneWaveCounter = 0;
  private phaseLabel = 'BEAT 1 · NEON ON-RAMP';
  private nextEntityId = 1;
  private nextForkId = 1;
  private hudSyncTimer = 0;

  // Banner callout
  private bannerText = '';
  private bannerSubtext = '';
  private bannerColor = '#22d3ee';
  private bannerTimer = 0;

  // Damage number aggregation for Trooper Pack
  private trooperDmgBuffer = new Map<number, { x: number; y: number; sum: number; lastEmitAt: number }>();

  // Per-node Progression & Game-Feel Telemetry accumulators
  private nodeTelemetry = {
    effectiveDpsStart: 0,
    troopersStart: 0,
    heroHpStart: 0,
    bulletsFiredHero: 0,
    bulletsFiredTrooper: 0,
    bulletsFiredAlly: 0,
    bulletsHit: 0,
    overkillDamage: 0,
    enemiesSpawned: 0,
    enemyMaxHpSum: 0,
    enemiesKilled: 0,
    enemiesLeaked: 0,
    ttkSamples: [] as number[],
    aliveTimeSum: 0,
    peakConcurrentEnemies: 0,
    concurrentEnemyWeightedSum: 0,
    activeTimeWeighted: 0,
    idleNoEnemySec: 0,
    idleNoHitSec: 0,
    lastHitAt: -10,
    hpDamageTaken: 0,
    shieldDamageTaken: 0,
    hitsTakenCount: 0,
    shieldBreaksCount: 0,
    bossMaxHp: 0,
    bossStartTime: -1,
    bossEndTime: -1,
    bossDamageDealt: 0,
  };

  // Object-pooled Bullets + Entities
  private bulletPool: Bullet[] = [];
  private activeBullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private sniperBeams: SniperBeam[] = [];
  private orbitalStrikes: OrbitalStrike[] = [];
  private prismRays: SolarPrismRay[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private enemyLasers: EnemySweepingLaser[] = [];
  private biomeHazardCooldown = 5.0;
  private mirrorDeflectToastCooldown = 0;
  private aegisShieldBreachTimer = 0;
  private boss: SectorBoss | null = null;
  private gates: FlipGate[] = [];
  private crates: LootCrate[] = [];
  private barrels: ExplosiveBarrel[] = [];
  private barriers: ShieldBarrier[] = [];
  private acidPools: AcidPoolZone[] = [];
  private drops: LootDrop[] = [];
  private dmgNumbers: DamageNumber[] = [];
  private particles: Particle[] = [];
  private rings: EffectRing[] = [];
  private zaps: LaserZap[] = [];

  // Manufacturer & Drone status runtime state (P3-2 / P3-3)
  private kestrelSpool = 0;
  private meridianLockTargetId: number | null = null;
  private meridianLockStacks = 0;
  private meridianLockTimer = 0;
  private magnetCorrCooldowns = new Map<number, number>();

  // Reactive Augments, Glitched Quirks & Dyson Battery runtime state (P3-4 / P3-5)
  private gateSurgeTimer = 0;
  private shatterShieldIcd = 0;
  private rallyAuraTimer = 0;
  private comboOverdriveStacks = 0;
  private kineticSalvageTimer = 0;
  private feedbackSiphonBuffTimer = 0;
  private bloodSiphonTimer = 0;
  private dysonSweepTimer = 12.0;
  private dysonSweepVisualTimer = 0;

  // Run telemetry
  private stats: RunStats = this.createEmptyStats();

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.rendererMode = this.resolveInitialRendererMode();
    this.renderer =
      this.rendererMode === 'canvas' ? new CanvasGameRenderer() : new PixiGameRenderer();

    this.initBulletPool();
    window.addEventListener('resize', this.handleResize);
    this.bindInputs();
    void this.initActiveRenderer();
  }

  private resolveInitialRendererMode(): RendererMode {
    try {
      const params = new URLSearchParams(window.location.search);
      const q = params.get('renderer');
      if (q === 'canvas' || q === 'pixi') return q;
      const saved = localStorage.getItem('lootlane_renderer');
      if (saved === 'canvas' || saved === 'pixi') return saved;
    } catch {
      // Ignore storage / URL restrictions
    }
    return 'pixi';
  }

  private getCurrentDprCap(): number {
    const preset = QUALITY_PRESETS[this.perfMonitor.getQualityTier()];
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 640;
    return isMobile ? preset.mobileDprCap : preset.desktopDprCap;
  }

  private async initActiveRenderer(): Promise<void> {
    this.rendererReady = false;
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || 420));
    const cssH = Math.max(1, Math.round(rect.height || 760));
    const dprCap = this.getCurrentDprCap();
    const targetRenderer = this.renderer;
    targetRenderer.setQualityTier(this.perfMonitor.getQualityTier());
    try {
      await targetRenderer.init(this.canvas, cssW, cssH, dprCap);
      if (this.renderer === targetRenderer) {
        this.rendererReady = true;
      }
    } catch (err) {
      console.warn('[LootLaneEngine] Renderer init failed, falling back to Canvas 2D:', err);
      if (this.renderer === targetRenderer && this.rendererMode !== 'canvas') {
        await this.setRendererMode('canvas');
      }
    }
  }

  public async setRendererMode(mode: RendererMode): Promise<void> {
    if (this.rendererMode === mode && this.rendererReady) return;
    this.rendererReady = false;
    this.renderer.dispose();

    // Clean <canvas> DOM replacement so WebGL & 2D contexts never collide
    const oldCanvas = this.canvas;
    const freshCanvas = document.createElement('canvas');
    freshCanvas.id = oldCanvas.id;
    freshCanvas.className = oldCanvas.className;
    freshCanvas.setAttribute('aria-label', oldCanvas.getAttribute('aria-label') ?? 'Loot Lane Canvas');
    if (oldCanvas.parentElement) {
      oldCanvas.parentElement.replaceChild(freshCanvas, oldCanvas);
    }
    this.canvas = freshCanvas;

    this.rendererMode = mode;
    try {
      localStorage.setItem('lootlane_renderer', mode);
    } catch {
      // Ignore storage errors
    }
    this.renderer = mode === 'canvas' ? new CanvasGameRenderer() : new PixiGameRenderer();
    await this.initActiveRenderer();
  }

  public getRendererMode(): RendererMode {
    return this.rendererMode;
  }

  public setQualityOverride(override: QualityOverride): QualityTier {
    const tier = this.perfMonitor.setQualityOverride(override);
    this.renderer.setQualityTier(tier);
    this.handleResize();
    return tier;
  }

  public getQualityOverride(): QualityOverride {
    return this.perfMonitor.getQualityOverride();
  }

  public simulateContextLoss(): boolean {
    return this.renderer.simulateContextLoss?.() ?? false;
  }

  public getPerfTelemetry(): PerfTelemetrySnapshot {
    const { p95Ms, maxMs } = this.perfMonitor.getP95AndMaxMs();
    const rStats = this.renderer.getPerfStats();
    return {
      fps: this.perfMonitor.getFps(),
      p95Ms,
      maxMs,
      bulletsActive: this.activeBullets.length,
      bulletsCap: this.bulletPool.length,
      enemiesCount: this.enemies.length,
      particlesCount: this.particles.length,
      dmgNumbersCount: this.dmgNumbers.length,
      ringsCount: this.rings.length,
      zapsCount: this.zaps.length,
      dpr: rStats.effectiveDpr || Math.min(window.devicePixelRatio || 1, this.getCurrentDprCap()),
      rendererMode: this.rendererMode,
      qualityTier: this.perfMonitor.getQualityTier(),
      qualityOverride: this.perfMonitor.getQualityOverride(),
      activePooledSprites: rStats.activePooledSprites,
      maxPooledSprites: rStats.maxPooledSprites,
      estimatedDrawCalls: rStats.estimatedDrawCalls,
      textureCount: rStats.textureCount,
    };
  }

  /** One-click Phase 0/2/3/4 Chaos Stress Preset: Act 3 + 100 troopers + 2x density + Legendary Shock Disc + 4 Lv.3 allies. */
  public runChaosStress(): void {
    BALANCE.enemyDensityMult = 2.0;
    if (this.state !== 'playing') {
      this.startNewRun();
    }
    this.currentSector = 3;
    this.trooperCount = 100;
    this.debugSpawnWeapon('ricochet_disc', 'legendary', 'shock');
    this.wingmen = [
      { id: 'vanguard_bruiser', level: 3, side: 'left', cooldown: 0, muzzleFlash: 0 },
      { id: 'breacher_mech', level: 3, side: 'right', cooldown: 0, muzzleFlash: 0 },
    ];
    this.drones = [
      {
        id: 'tesla_sentinel',
        level: 3,
        slotIndex: 0,
        x: this.playerX - 38,
        y: PLAYER_Y - 40,
        cooldown: 0,
        beamTimer: 0,
        beamTargetX: this.playerX,
        beamTargetY: 200,
        beamColor: '#c084fc',
      },
      {
        id: 'lockon_sniper',
        level: 3,
        slotIndex: 1,
        x: this.playerX + 38,
        y: PLAYER_Y - 40,
        cooldown: 0,
        beamTimer: 0,
        beamTargetX: this.playerX,
        beamTargetY: 200,
        beamColor: '#fde047',
      },
    ];
    // Spawn dense mixed Act 3 enemy pack immediately for instant benchmark load
    for (let i = 0; i < 6; i++) {
      this.debugSpawnBiomeEnemy('solar_prism_turret');
      this.debugSpawnBiomeEnemy('vault_guardian_mech');
    }
    this.debugSpawnElementalBarrel('plasma');
    this.debugSpawnElementalBarrel('corrosive');
    this.emitHud();
  }

  private initBulletPool(): void {
    const cap = Math.max(BALANCE.maxActiveBullets, 560);
    this.bulletPool = [];
    this.bulletFreeStack = [];
    for (let i = 0; i < cap; i++) {
      this.bulletPool.push({
        active: false,
        poolIndex: i,
        source: 'hero',
        archetype: 'pulse_repeater',
        rarity: 'common',
        element: null,
        manufacturer: undefined,
        bounceStacks: 0,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        damage: 0,
        critTier: 0,
        pierceLeft: 0,
        piercesShields: false,
        blastRadius: 0,
        gateFlipMult: 1,
        vaultBreakerMult: 1,
        knockback: 0,
        color: '#22d3ee',
        width: 3,
        length: 14,
        life: 0,
        hitIds: new Set<number>(),
        legendaryHook: null,
      });
      this.bulletFreeStack.push(cap - 1 - i);
    }
  }

  private acquireBullet(): Bullet | null {
    if (this.activeBullets.length >= BALANCE.maxActiveBullets) return null;
    const idx = this.bulletFreeStack.pop();
    if (idx === undefined) return null;
    const b = this.bulletPool[idx];
    b.active = true;
    b.element = null;
    b.visualElement = null;
    b.manufacturer = undefined;
    b.bounceStacks = 0;
    b.hitIds.clear();
    b.homingTargetId = undefined;
    b.bouncesLeft = 0;
    b.hasSplit = false;
    b.chainCount = 0;
    this.activeBullets.push(b);
    return b;
  }

  private releaseBulletAt(activeIdx: number): void {
    const b = this.activeBullets[activeIdx];
    if (b.active) {
      b.active = false;
      if (b.poolIndex !== undefined) {
        this.bulletFreeStack.push(b.poolIndex);
      }
    }
    const last = this.activeBullets.length - 1;
    if (activeIdx !== last) {
      this.activeBullets[activeIdx] = this.activeBullets[last];
    }
    this.activeBullets.pop();
  }

  private compactInPlace<T>(arr: T[], keep: (item: T) => boolean): void {
    let write = 0;
    for (let i = 0; i < arr.length; i++) {
      const item = arr[i];
      if (keep(item)) {
        arr[write++] = item;
      }
    }
    arr.length = write;
  }

  private pickOtherElement(exclude: ElementId | null): ElementId {
    const start = Math.floor(Math.random() * ELEMENT_IDS.length);
    for (let i = 0; i < ELEMENT_IDS.length; i++) {
      const el = ELEMENT_IDS[(start + i) % ELEMENT_IDS.length];
      if (el !== exclude) return el;
    }
    return ELEMENT_IDS[0];
  }

  private pushComboBurst(comboId: ComboId, x: number, y: number, radius: number): void {
    const prof = COMBO_VFX_PROFILES[comboId];
    const maxLife = prof?.duration ?? 0.38;
    if (this.comboBursts.length >= 12) {
      this.comboBursts[0] = this.comboBursts[this.comboBursts.length - 1];
      this.comboBursts.pop();
    }
    this.comboBursts.push({ comboId, x, y, radius, life: maxLife, maxLife });
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const rawDtMs = now - this.lastTs;
      const dt = Math.min(rawDtMs / 1000, 0.05);
      this.lastTs = now;
      if (this.perfMonitor.recordFrame(rawDtMs, this.state === 'playing')) {
        const tier = this.perfMonitor.getQualityTier();
        this.renderer.setQualityTier(tier);
        this.handleResize();
      }
      try {
        this.update(dt);
        this.renderFrame();
      } catch (err) {
        console.error('LootLane frame error:', err);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public startNewRun(): void {
    this.startCombatNode(createCampaignRun());
  }

  /**
   * Starts a single combat node from persistent CampaignRunState (P2-1).
   * Resets per-node Active Troopers to `baseStartingTroopers` and refills Hero Shield to max,
   * while preserving Hero HP, equipped weapon, class slots, augments, relics, scrap, and loot guard.
   */
  public startCombatNode(campaign: CampaignRunState, params?: CombatNodeParams): void {
    this.audio.unlock();
    this.currentDepth = params?.depth ?? campaign.depth;
    this.currentSector = params?.sector ?? campaign.sector;
    this.currentNodeKind = params?.nodeKind ?? 'highway_clash';
    this.heatLevel = clampHeatLevel(campaign.heatLevel ?? 0);
    this.banishCharges = Math.max(0, Math.round(campaign.banishCharges ?? 0));
    this.banishedKeys = Array.isArray(campaign.banishedKeys) ? [...campaign.banishedKeys] : [];
    this.bountyCritStacks = Math.max(0, Math.round(campaign.bountyCritStacks ?? 0));
    this.nodeSpeedersKilled = 0;
    this.lowHpEliteClear = false;
    this.baseStartingTroopers = Math.max(1, campaign.baseStartingTroopers);
    this.augmentIds = [...campaign.augmentIds];
    this.relicIds = [...campaign.relicIds];
    this.lootGuard = { ...campaign.lootGuard };
    this.nodeStartScrap = Math.max(0, Math.round(campaign.runScrap));
    this.nodeElitesDefeated = 0;

    this.currentEncounter = buildNodeEncounter(
      this.currentNodeKind,
      this.currentDepth,
      this.currentSector
    );
    this.currentTimeline = this.currentEncounter.timeline;
    this.currentNodeDuration = this.currentEncounter.durationSeconds;
    this.nodeTimelineDone = false;
    this.nodeSweepTimer = 0;
    this.miniBossDefeated = false;
    this.finishWarningShown = false;
    this.nodeOutroKind = 'none';
    this.nodeOutroTimer = 0;
    this.nodeOutroDuration = 0;
    this.finishGateY = null;
    this.finishGateCrossed = false;
    this.bossBlastCooldown = 0;
    this.victorySoundPlayed = false;

    this.playerX = ROAD_CENTER;
    this.prevPlayerX = ROAD_CENTER;
    this.targetX = ROAD_CENTER;
    this.playerBankAngle = 0;
    this.kestrelSpool = 0;
    this.meridianLockTargetId = null;
    this.meridianLockStacks = 0;
    this.meridianLockTimer = 0;
    this.magnetCorrCooldowns.clear();

    this.gateSurgeTimer = 0;
    this.shatterShieldIcd = 0;
    this.rallyAuraTimer = 0;
    this.comboOverdriveStacks = 0;
    this.kineticSalvageTimer = 0;
    this.feedbackSiphonBuffTimer = 0;
    this.bloodSiphonTimer = 0;
    this.dysonSweepTimer = 8.0;
    this.dysonSweepVisualTimer = 0;

    this.mods = {
      ...campaign.mods,
      heroMaxHp: Math.max(1, Math.round(campaign.heroMaxHp)),
      heroMaxShield: Math.max(0, Math.round(campaign.heroMaxShield)),
    };
    this.weapon = cloneWeapon(campaign.weapon);
    this.nodeMods = { damageAdd: 0, fireRateAdd: 0, critChanceAdd: 0 };
    this.heroHp = Math.max(1, Math.min(this.mods.heroMaxHp, Math.round(campaign.heroHp)));
    this.heroShield = this.getEffectiveMaxShield();
    this.shieldRegenCooldown = 0;
    this.heroInvulnTimer = 0;
    this.heroHurtFlash = 0;
    this.graceTimer = 0.4;

    // Fresh Trooper Pack every node (preserves the +5 / x2 ramp)
    this.trooperCount = this.baseStartingTroopers;
    this.wingmen = campaign.wingmen.slice(0, 2).map((w) => ({
      id: w.id,
      level: w.level,
      side: w.side,
      cooldown: 0.25,
      muzzleFlash: 0,
    }));
    this.drones = campaign.drones.slice(0, 2).map((d) => ({
      id: d.id,
      level: d.level,
      slotIndex: d.slotIndex,
      x: ROAD_CENTER + (d.slotIndex === 0 ? -34 : 34),
      y: PLAYER_Y - 38,
      cooldown: 0.3,
      beamTimer: 0,
      beamTargetX: ROAD_CENTER,
      beamTargetY: PLAYER_Y - 120,
      beamColor: DRONE_CONFIGS[d.id].color,
    }));
    this.runScrap = this.nodeStartScrap;

    this.heroFireCooldown = 0.08;
    this.trooperFireCooldown = 0.16;
    this.heroVolleyCount = 0;
    this.veteranVolleyCount = 0;
    this.muzzleFlashTimer = 0;

    const startDensity = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind,
      this.getHeatEffects().enemyDensityMult
    );
    const actInfo = getActConfig(this.currentSector);
    const actBadge = this.formatActBadge(actInfo.act, actInfo.isEndless);
    this.elapsedSeconds = 0;
    this.timelineIndex = 0;
    this.fillerCooldown = Math.max(0.78, startDensity.fillerInterval * 0.65);
    this.armoredCrateCooldown = 12.0;
    this.gateWaveCooldown = 0;
    this.biomeHazardCooldown = 4.6 / this.getHeatEffects().hazardRateMult;
    this.mirrorDeflectToastCooldown = 0;
    this.aegisShieldBreachTimer = 0;
    this.activeHordeLane = 2;
    this.laneWaveCounter = 0;
    this.phaseLabel = `${actBadge} D${this.currentDepth} · ${actInfo.config.name.toUpperCase()} · LV.${this.getCurrentEnemyLevel()}`;
    this.bannerTimer = 0;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.minorShakeCooldown = 0;
    this.trooperDmgBuffer.clear();
    this.heroDmgBuffer.clear();
    this.comboBursts = [];
    this.bulletFreeStack.length = 0;
    for (let i = this.bulletPool.length - 1; i >= 0; i--) {
      this.bulletPool[i].active = false;
      this.bulletFreeStack.push(i);
    }

    for (const b of this.bulletPool) b.active = false;
    this.activeBullets = [];
    this.enemies = [];
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.boss = null;
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.acidPools = [];
    this.drops = [];
    this.dmgNumbers = [];
    this.particles = [];
    this.rings = [];
    this.zaps = [];

    this.stats = this.createEmptyStats();
    this.stats.maxTroopers = this.trooperCount;
    this.resetNodeTelemetry();
    this.state = 'playing';
    this.audio.startMusic('highway');
    this.emitHud();
  }

  public returnToMenu(nextState: 'title' | 'map' = 'title'): void {
    for (const b of this.bulletPool) b.active = false;
    this.activeBullets = [];
    this.enemies = [];
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.biomeHazardCooldown = 5.0;
    this.mirrorDeflectToastCooldown = 0;
    this.aegisShieldBreachTimer = 0;
    this.boss = null;
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.acidPools = [];
    this.drops = [];
    this.kestrelSpool = 0;
    this.meridianLockTargetId = null;
    this.meridianLockStacks = 0;
    this.meridianLockTimer = 0;
    this.magnetCorrCooldowns.clear();
    this.nodeOutroKind = 'none';
    this.nodeOutroTimer = 0;
    this.nodeOutroDuration = 0;
    this.finishGateY = null;
    this.finishGateCrossed = false;
    this.finishWarningShown = false;
    this.bossBlastCooldown = 0;
    this.victorySoundPlayed = false;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.minorShakeCooldown = 0;
    this.state = nextState;
    this.audio.setMusicMode('ducked');
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    if (this.state === 'playing' && paused) {
      this.state = 'paused';
      this.audio.setMusicMode('ducked');
      this.emitHud();
    } else if (this.state === 'paused' && !paused) {
      this.state = 'playing';
      this.lastTs = performance.now();
      this.audio.setMusicMode(this.boss && !this.boss.defeated ? 'boss' : 'highway');
      this.emitHud();
    }
  }

  public selectDraftOption(option: DraftOption): void {
    if (this.state !== 'draft') return;
    this.audio.unlock();

    if (option.kind === 'weapon' && option.weapon) {
      this.equipWeapon(option.weapon);
    } else if (option.kind === 'wingman' && option.wingmanId) {
      this.recruitOrUpgradeWingman(option.wingmanId);
    } else if (option.kind === 'drone' && option.droneId) {
      this.recruitOrUpgradeDrone(option.droneId);
    } else if (option.kind === 'augment' && option.augmentId) {
      this.applyPassiveAugment(option.augmentId, option.rarity);
    }

    // Brief 0.5s+ grace period so resuming feels crisp and fair (P1-5)
    this.graceTimer = BALANCE.postDraftGraceSeconds;
    this.heroInvulnTimer = Math.max(this.heroInvulnTimer, BALANCE.postDraftGraceSeconds);
    this.state = 'playing';
    this.lastTs = performance.now();
    this.audio.setMusicMode(this.boss && !this.boss.defeated ? 'boss' : 'highway');
    this.emitHud();
  }

  public skipDraftForScrap(bonusScrap = 25): void {
    if (this.state !== 'draft') return;
    this.audio.unlock();
    const reward = Math.max(0, Math.round(bonusScrap));
    if (reward > 0) {
      this.addScrap(reward);
      this.spawnFloatingText(this.playerX, PLAYER_Y - 34, `SALVAGED +${reward} ⚙`, '#fde047', 1.05, 1);
    }
    this.audio.playSalvage();
    this.graceTimer = BALANCE.postDraftGraceSeconds;
    this.heroInvulnTimer = Math.max(this.heroInvulnTimer, BALANCE.postDraftGraceSeconds);
    this.state = 'playing';
    this.lastTs = performance.now();
    this.audio.setMusicMode(this.boss && !this.boss.defeated ? 'boss' : 'highway');
    this.emitHud();
  }

  public setDraftExtraCardUnlocked(unlocked: boolean): void {
    this.draftExtraCardUnlocked = unlocked;
  }

  public getBanishCharges(): number {
    return this.banishCharges;
  }

  public getBanishedKeys(): string[] {
    return [...this.banishedKeys];
  }

  public getHeatLevel(): number {
    return this.heatLevel;
  }

  public banishDraftOption(
    options: DraftOption[],
    index: number,
    source?: DropSource
  ): DraftOption[] {
    if (this.banishCharges <= 0 || index < 0 || index >= options.length) return options;
    const target = options[index];
    this.banishCharges -= 1;
    const key =
      target.banishKey ??
      (target.augmentId
        ? `augment:${target.augmentId}`
        : target.wingmanId
          ? `wingman:${target.wingmanId}`
          : target.droneId
            ? `drone:${target.droneId}`
            : target.weapon
              ? `weapon:${target.weapon.archetype}`
              : '');
    if (key && !this.banishedKeys.includes(key)) {
      this.banishedKeys.push(key);
    }
    const replacement = generateReplacementDraftOption(
      {
        powerLevel: this.getPowerLevel(),
        lootLuckBonus: this.getTotalLootLuck(),
        currentWeapon: this.weapon,
        wingmen: this.wingmen,
        drones: this.drones,
        depth: this.currentDepth,
        sector: this.currentSector,
        source: source ?? this.lastDraftSource,
        lootGuard: this.lootGuard,
        ownedAugmentIds: this.augmentIds,
        banishedKeys: this.banishedKeys,
      },
      options.filter((_, idx) => idx !== index),
      this.banishedKeys
    );
    const next = [...options];
    next[index] = replacement;
    this.callbacks.onLootToast(`BANISHED: ${target.title.toUpperCase()}`, '#f472b6');
    return next;
  }

  // ==================== PLAYTEST / DEBUG CONTROLS (P1-7 / P3-12) ====================

  public debugSpawnWeapon(
    archetype: WeaponArchetypeId,
    rarity: Rarity,
    forcedElement?: ElementId | 'none',
    forcedGlitchQuirk?: GlitchQuirkId
  ): void {
    if (this.state === 'title') this.startNewRun();
    const w = generateWeapon({
      powerLevel: this.getPowerLevel(),
      forcedArchetype: archetype,
      forcedRarity: rarity,
      forcedElement,
      forcedGlitchQuirk,
      lootLuckBonus: this.getTotalLootLuck(),
      depth: this.currentDepth,
      sector: this.currentSector,
    });
    this.equipWeapon(w);
  }

  public debugDropWeapon(
    rarity: Rarity,
    archetype?: WeaponArchetypeId,
    forcedElement?: ElementId | 'none',
    forcedGlitchQuirk?: GlitchQuirkId
  ): Weapon | null {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return null;
    const w = generateWeapon({
      powerLevel: this.getPowerLevel(),
      forcedRarity: rarity,
      forcedArchetype: archetype,
      forcedElement,
      forcedGlitchQuirk,
      lootLuckBonus: this.getTotalLootLuck(),
      depth: this.currentDepth,
      sector: this.currentSector,
    });
    this.drops.push({
      id: this.nextEntityId++,
      kind: 'weapon',
      x: Math.max(ROAD_LEFT + 44, Math.min(ROAD_RIGHT - 44, this.playerX)),
      y: 220,
      vx: 0,
      vy: 104,
      weapon: w,
      scrapAmount: w.salvageValue,
      rarity: w.rarity,
      pulse: 0,
      collected: false,
      magnetized: false,
    });
    return w;
  }

  public debugGrantAugment(augmentId: string): void {
    if (this.state === 'title') this.startNewRun();
    const aug =
      PASSIVE_AUGMENTS.find((a) => a.id === augmentId) ??
      GLITCH_AUGMENTS.find((a) => a.id === augmentId);
    if (!aug) return;
    this.applyPassiveAugment(aug.id, aug.rarity);
    this.emitHud();
  }

  public debugSetHeatLevel(heat: number): void {
    this.heatLevel = clampHeatLevel(heat);
    this.emitHud();
  }

  public debugSetWeaponElement(element: ElementId | null): void {
    if (this.state === 'title') this.startNewRun();
    const prev = this.weapon.element;
    if (prev !== element) {
      if (prev === null && element !== null) {
        this.weapon.damage = Math.max(
          1,
          Math.round((this.weapon.damage / (1 + KINETIC_DAMAGE_BONUS)) * 10) / 10
        );
      } else if (prev !== null && element === null) {
        this.weapon.damage = Math.max(
          1,
          Math.round(this.weapon.damage * (1 + KINETIC_DAMAGE_BONUS) * 10) / 10
        );
      }
      this.weapon.element = element;
      this.weapon.dps = computeWeaponDps(this.weapon);
    }
    const label = element ? `${ELEMENT_META[element].icon} ${ELEMENT_META[element].label}` : 'KINETIC (+8%)';
    const color = element ? ELEMENT_META[element].color : '#e2e8f0';
    this.callbacks.onLootToast(`WEAPON ELEMENT: ${label}`, color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 52, label, color, 1.12, 1);
    this.emitHud();
  }

  public debugSpawnElementalBarrel(element?: ElementId): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    const el = element ?? ELEMENT_IDS[Math.floor(Math.random() * ELEMENT_IDS.length)];
    this.spawnBarrel(this.playerX, 190, 1, el);
    const meta = ELEMENT_META[el];
    this.callbacks.onLootToast(`SPAWNED ${meta.icon} ${meta.label} BARREL`, meta.color);
    this.spawnFloatingText(this.playerX, 165, `${meta.icon} ${meta.label} BARREL`, meta.color, 1.0, 0);
  }

  public debugTriggerDraft(): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    this.openSynthTerminalDraft('DEBUG TERMINAL // PLAYTEST DRAFT', 'standard');
  }

  public debugJumpToBoss(): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    this.enemies = [];
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.acidPools = [];
    this.elapsedSeconds = this.currentNodeDuration;
    this.timelineIndex = this.currentTimeline.length;
    this.spawnSectorBoss();
    this.emitHud();
  }

  public debugJumpToActBoss(act: number, heliosPhase?: 1 | 2 | 3): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    this.enemies = [];
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.acidPools = [];
    this.drops = [];
    this.nodeOutroKind = 'none';
    this.nodeOutroTimer = 0;
    this.nodeOutroDuration = 0;
    this.currentSector = Math.max(1, Math.round(act));
    this.currentDepth = 8;
    this.currentNodeKind = 'boss_interchange';
    this.currentEncounter = buildNodeEncounter('boss_interchange', 8, this.currentSector);
    this.currentTimeline = this.currentEncounter.timeline;
    this.currentNodeDuration = this.currentEncounter.durationSeconds;
    this.elapsedSeconds = this.currentNodeDuration;
    this.timelineIndex = this.currentTimeline.length;
    this.spawnSectorBoss();
    if (heliosPhase && this.boss && this.boss.kind === 'helios_zero' && heliosPhase >= 2) {
      this.boss.y = this.boss.targetY;
      if (heliosPhase === 2) {
        this.boss.hp = Math.round(this.boss.maxHp * 0.65);
        this.transitionHeliosPhase2(false);
      } else {
        this.boss.hp = Math.round(this.boss.maxHp * 0.32);
        this.transitionHeliosPhase2(true);
        this.transitionHeliosPhase3();
      }
    }
    this.emitHud();
  }

  public debugSpawnMiniBoss(): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    this.boss = null;
    this.enemies = this.enemies.filter((e) => e.kind !== 'mini_boss');
    this.enemyLasers = [];
    this.spawnEnemy('mini_boss', getLaneCenter(1), 20, this.getCurrentEnemyLevel() + 1, false);
    this.showBanner('⚠ MINI-BOSS INTERCEPT', 'EVADE THE SLIDING PLASMA LASER', '#fbbf24', 2.4);
    this.callbacks.onLootToast('SPAWNED ENFORCER DREADNOUGHT', '#f43f5e');
    this.emitHud();
  }

  public debugSpawnBiomeEnemy(kind: EnemyKind | 'orbital_strike'): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    if (kind === 'orbital_strike') {
      const lane = this.getPlayerLane();
      this.spawnOrbitalStrike(lane);
      this.callbacks.onLootToast('SPAWNED ORBITAL STRIKE', '#38bdf8');
      this.spawnFloatingText(
        getLaneCenter(lane),
        PLAYER_Y - 56,
        'ORBITAL STRIKE!',
        '#38bdf8',
        1.08,
        1
      );
      return;
    }
    this.spawnEnemy(kind, ROAD_CENTER, 120, this.getCurrentEnemyLevel());
    const cfg = ENEMY_CONFIGS[kind];
    this.callbacks.onLootToast(`SPAWNED ${cfg.name.toUpperCase()}`, cfg.accentColor);
  }

  public debugSpawnLootSpeeder(): void {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return;
    this.spawnLootSpeeder();
    this.showBanner('⚡ OUTRUN LOOT-SPEEDER!', 'MELT IT FOR A LOOT FOUNTAIN', '#ff7b00', 2.2);
  }

  public debugAddTroopers(delta: number): void {
    if (this.state === 'title') this.startNewRun();
    this.setTrooperCount(this.trooperCount + delta);
    this.spawnFloatingText(
      this.playerX,
      PLAYER_Y - 40,
      delta >= 0 ? `+${delta} TROOPERS` : `${delta} TROOPERS`,
      delta >= 0 ? '#22c55e' : '#ff2e63',
      1.1,
      1
    );
    this.emitHud();
  }

  public debugDoubleTroopers(): void {
    if (this.state === 'title') this.startNewRun();
    const next = Math.max(2, this.trooperCount * 2);
    this.setTrooperCount(next);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 40, 'x2 TROOPERS!', '#22c55e', 1.25, 1);
    this.emitHud();
  }

  public debugApplyBalance(patch: Partial<BalanceConfig>): void {
    Object.assign(BALANCE, patch);
    if (this.trooperCount > BALANCE.trooperHardCap) {
      this.trooperCount = BALANCE.trooperHardCap;
    }
    this.emitHud();
  }

  public debugResetBalance(): void {
    resetBalanceConfig();
    this.emitHud();
  }

  public debugAddScrap(amount: number): void {
    this.runScrap = Math.max(0, this.runScrap + amount);
    this.emitHud();
  }

  public debugAddBaseTroopers(delta: number): void {
    this.baseStartingTroopers = Math.max(1, this.baseStartingTroopers + delta);
    this.emitHud();
  }

  // ==================== HUD SNAPSHOT ====================

  public getHudSnapshot(): HudSnapshot {
    const ratio = this.getEffectiveCondensationRatio();
    const { veteranCount, standardCount, effectiveFirepowerTroopers } = this.getSquadBreakdown();
    const nextVeteranProgress =
      this.trooperCount >= BALANCE.trooperHardCap ? 1 : standardCount / ratio;
    const progress = this.boss
      ? 1
      : Math.min(1, this.elapsedSeconds / Math.max(1, this.currentNodeDuration));
    const actInfo = getActConfig(this.currentSector);
    const activeReactiveBuffs: string[] = [];
    if (this.gateSurgeTimer > 0) activeReactiveBuffs.push('GATE SURGE');
    if (this.rallyAuraTimer > 0) activeReactiveBuffs.push('RALLY AURA');
    if (this.kineticSalvageTimer > 0) activeReactiveBuffs.push('SALVAGE ROF');
    if (this.feedbackSiphonBuffTimer > 0) activeReactiveBuffs.push('FEEDBACK ROF');
    if (this.comboOverdriveStacks > 0) {
      activeReactiveBuffs.push(`COMBO +${this.comboOverdriveStacks * 6}%`);
    }

    return {
      state: this.state,
      heroHp: Math.ceil(this.heroHp),
      heroMaxHp: Math.ceil(this.mods.heroMaxHp),
      heroShield: Math.ceil(this.heroShield),
      heroMaxShield: Math.ceil(this.getEffectiveMaxShield()),
      trooperCount: this.trooperCount,
      veteranCount,
      packDps: Math.round(this.getEffectivePackDps()),
      effectiveFirepowerTroopers,
      nextVeteranProgress,
      condensationRatio: ratio,
      runScrap: this.runScrap,
      zoneProgress: progress,
      elapsedSeconds: this.elapsedSeconds,
      phaseLabel: this.phaseLabel,
      bossActive: Boolean(this.boss && !this.boss.defeated),
      bossHpPct: this.boss ? Math.max(0, this.boss.hp / this.boss.maxHp) : 0,
      bossName: this.boss ? this.boss.name : '',
      bossShieldPct:
        this.boss && this.boss.maxShieldHp > 0
          ? Math.max(0, this.boss.shieldHp / this.boss.maxShieldHp)
          : 0,
      weapon: this.weapon,
      effectiveDps: this.getEffectiveTeamDps(),
      critChanceTotal: this.getTotalCritChance(),
      combosTriggered: this.stats.combosTriggered,
      spoolRatio: this.weapon.manufacturer === 'kestrel' ? this.kestrelSpool : 0,
      meridianLockStacks:
        this.weapon.manufacturer === 'meridian' && this.meridianLockTimer > 0
          ? this.meridianLockStacks
          : 0,
      heatLevel: this.heatLevel,
      comboOverdriveStacks: this.comboOverdriveStacks,
      activeReactiveBuffs,
      wingmen: this.wingmen.map((wm) => {
        const cfg = WINGMAN_CONFIGS[wm.id];
        return {
          id: wm.id,
          name: cfg.shortName,
          level: wm.level,
          side: wm.side,
          color: wm.level === 3 ? cfg.overdriveColor : cfg.color,
          element: cfg.innateElement,
        };
      }),
      drones: this.drones.map((d) => {
        const cfg = DRONE_CONFIGS[d.id];
        return {
          id: d.id,
          name: cfg.shortName,
          level: d.level,
          color: d.level === 3 ? cfg.overdriveColor : cfg.color,
          element: cfg.innateElement,
        };
      }),
      mods: { ...this.mods },
      nodeBuffs: { ...this.nodeMods },
      depth: this.currentDepth,
      sector: this.currentSector,
      act: actInfo.act,
      biomeId: actInfo.config.biomeId,
      biomeName: actInfo.config.name,
      isEndless: actInfo.isEndless,
      enemyLevel: this.getCurrentEnemyLevel(),
      enemyTier: getEnemyTier(this.getCurrentEnemyLevel()),
      baseStartingTroopers: this.baseStartingTroopers,
      nodeKind: this.currentNodeKind,
    };
  }

  private resetNodeTelemetry(): void {
    this.nodeTelemetry = {
      effectiveDpsStart: this.getEffectiveTeamDps(),
      troopersStart: this.trooperCount,
      heroHpStart: this.heroHp,
      bulletsFiredHero: 0,
      bulletsFiredTrooper: 0,
      bulletsFiredAlly: 0,
      bulletsHit: 0,
      overkillDamage: 0,
      enemiesSpawned: 0,
      enemyMaxHpSum: 0,
      enemiesKilled: 0,
      enemiesLeaked: 0,
      ttkSamples: [],
      aliveTimeSum: 0,
      peakConcurrentEnemies: 0,
      concurrentEnemyWeightedSum: 0,
      activeTimeWeighted: 0,
      idleNoEnemySec: 0,
      idleNoHitSec: 0,
      lastHitAt: -10,
      hpDamageTaken: 0,
      shieldDamageTaken: 0,
      hitsTakenCount: 0,
      shieldBreaksCount: 0,
      bossMaxHp: 0,
      bossStartTime: -1,
      bossEndTime: -1,
      bossDamageDealt: 0,
    };
  }

  private updateNodeTelemetryTick(dt: number): void {
    if (this.nodeOutroKind !== 'none') return;
    const t = this.nodeTelemetry;
    const activeEnemies = this.enemies.length;
    const bossAlive = Boolean(this.boss && !this.boss.defeated && this.boss.hp > 0);
    if (bossAlive && this.boss) {
      if (t.bossStartTime < 0) {
        t.bossStartTime = this.elapsedSeconds;
        t.bossMaxHp = this.boss.maxHp;
      }
      t.bossEndTime = this.elapsedSeconds;
    }
    const concurrent = activeEnemies + (bossAlive ? 1 : 0);
    if (concurrent > t.peakConcurrentEnemies) {
      t.peakConcurrentEnemies = concurrent;
    }
    t.concurrentEnemyWeightedSum += concurrent * dt;
    t.activeTimeWeighted += dt;
    if (concurrent === 0) {
      t.idleNoEnemySec += dt;
    }
    if (this.elapsedSeconds - t.lastHitAt > 0.5) {
      t.idleNoHitSec += dt;
    }
  }

  private buildNodeTelemetrySample(): NodeTelemetrySample {
    const t = this.nodeTelemetry;
    const sortedTtk = [...t.ttkSamples].sort((a, b) => a - b);
    const n = sortedTtk.length;
    const ttkMedianSec =
      n === 0
        ? 0
        : n % 2 === 1
          ? sortedTtk[Math.floor(n / 2)]
          : (sortedTtk[n / 2 - 1] + sortedTtk[n / 2]) * 0.5;
    const ttkMeanSec = n > 0 ? sortedTtk.reduce((a, b) => a + b, 0) / n : 0;
    const ttkP90Sec = n > 0 ? sortedTtk[Math.min(n - 1, Math.floor(n * 0.9))] : 0;
    const bossFightDurationSec =
      t.bossStartTime >= 0 && t.bossEndTime >= t.bossStartTime
        ? Math.max(0.1, t.bossEndTime - t.bossStartTime)
        : 0;

    return {
      effectiveDpsStart: t.effectiveDpsStart,
      effectiveDpsEnd: this.getEffectiveTeamDps(),
      packDpsEnd: this.getEffectivePackDps(),
      troopersStart: t.troopersStart,
      troopersPeak: this.stats.maxTroopers,
      troopersEnd: this.trooperCount,
      heroHpStart: t.heroHpStart,
      heroHpEnd: Math.max(0, this.heroHp),
      heroMaxHp: this.mods.heroMaxHp,
      bulletsFiredHero: t.bulletsFiredHero,
      bulletsFiredTrooper: t.bulletsFiredTrooper,
      bulletsFiredAlly: t.bulletsFiredAlly,
      bulletsHit: t.bulletsHit,
      overkillDamage: t.overkillDamage,
      enemiesSpawned: t.enemiesSpawned,
      enemiesKilled: t.enemiesKilled,
      enemiesLeaked: t.enemiesLeaked,
      avgEnemyMaxHp: t.enemiesSpawned > 0 ? t.enemyMaxHpSum / t.enemiesSpawned : 0,
      ttkMedianSec,
      ttkMeanSec,
      ttkP90Sec,
      avgEnemyAliveTimeSec: t.enemiesKilled > 0 ? t.aliveTimeSum / t.enemiesKilled : 0,
      peakConcurrentEnemies: t.peakConcurrentEnemies,
      avgConcurrentEnemies:
        t.activeTimeWeighted > 0 ? t.concurrentEnemyWeightedSum / t.activeTimeWeighted : 0,
      idleNoEnemySec: t.idleNoEnemySec,
      idleNoHitSec: t.idleNoHitSec,
      hpDamageTaken: t.hpDamageTaken,
      shieldDamageTaken: t.shieldDamageTaken,
      hitsTakenCount: t.hitsTakenCount,
      shieldBreaksCount: t.shieldBreaksCount,
      bossMaxHp: t.bossMaxHp,
      bossFightDurationSec,
      bossDamageDealt: t.bossDamageDealt,
    };
  }

  private createEmptyStats(): RunStats {
    return {
      victory: false,
      elapsedSeconds: 0,
      zoneProgress: 0,
      totalDamage: 0,
      highestCrit: 0,
      overcritCount: 0,
      maxTroopers: BALANCE.startingTroopers,
      kills: 0,
      cratesBroken: 0,
      vaultsCracked: 0,
      gatesFlipped: 0,
      scrapCollected: 0,
      weaponsLooted: 0,
      score: 0,
      speedersKilled: 0,
      combosTriggered: 0,
      combosByType: createEmptyComboCounts(),
    };
  }

  // ==================== INPUT & RESIZE ====================

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.round(rect.width || 420));
    const cssH = Math.max(1, Math.round(rect.height || 760));
    this.renderer.resize(cssW, cssH, this.getCurrentDprCap());
  };

  private bindInputs(): void {
    const stageEl = this.canvas.parentElement ?? this.canvas;

    const clientXToWorldX = (clientX: number): number => {
      const rect = this.canvas.getBoundingClientRect();
      const norm = (clientX - rect.left) / Math.max(1, rect.width);
      // Comfortable middle 76% maps to full highway width for effortless one-thumb reach
      const roadPad = 0.12;
      const roadNorm = (norm - roadPad) / (1 - roadPad * 2);
      return this.clampPlayerX(ROAD_LEFT + roadNorm * ROAD_W);
    };

    const isInteractiveUi = (target: EventTarget | null): boolean => {
      return (
        target instanceof Element &&
        Boolean(target.closest('button, input, select, label, .debug-panel, .overlay:not(.hidden)'))
      );
    };

    const moveToClientX = (clientX: number, instant = false) => {
      const nextX = clientXToWorldX(clientX);
      this.targetX = nextX;
      if (instant) {
        this.playerX = nextX;
      }
    };

    // Dedicated non-passive touch controller
    let activeTouchId: number | null = null;

    stageEl.addEventListener(
      'touchstart',
      (e) => {
        if (isInteractiveUi(e.target)) return;
        this.audio.unlock();
        if (this.state !== 'playing' || e.changedTouches.length === 0) return;
        e.preventDefault();
        const t = e.changedTouches[0];
        activeTouchId = t.identifier;
        this.dragging = true;
        moveToClientX(t.clientX, false);
      },
      { passive: false }
    );

    window.addEventListener(
      'touchmove',
      (e) => {
        if (this.state !== 'playing' || e.touches.length === 0) return;
        let t: Touch | null = null;
        if (activeTouchId !== null) {
          for (let i = 0; i < e.touches.length; i++) {
            if (e.touches[i].identifier === activeTouchId) {
              t = e.touches[i];
              break;
            }
          }
        }
        if (!t && this.dragging) {
          t = e.touches[0];
          activeTouchId = t.identifier;
        }
        if (!t) return;
        e.preventDefault();
        this.dragging = true;
        moveToClientX(t.clientX, true);
      },
      { passive: false }
    );

    const endTouch = (e: TouchEvent) => {
      if (e.touches.length === 0) {
        activeTouchId = null;
        this.dragging = false;
      } else if (activeTouchId !== null) {
        let stillActive = false;
        for (let i = 0; i < e.touches.length; i++) {
          if (e.touches[i].identifier === activeTouchId) stillActive = true;
        }
        if (!stillActive) {
          activeTouchId = e.touches[0].identifier;
        }
      }
    };
    window.addEventListener('touchend', endTouch);
    window.addEventListener('touchcancel', endTouch);

    // Mouse / Pen pointer controller
    let mouseDown = false;
    stageEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' || isInteractiveUi(e.target)) return;
      this.audio.unlock();
      if (this.state !== 'playing') return;
      e.preventDefault();
      mouseDown = true;
      this.dragging = true;
      moveToClientX(e.clientX, false);
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || this.state !== 'playing') return;
      if (!mouseDown && (e.buttons & 1) === 0) return;
      mouseDown = true;
      this.dragging = true;
      moveToClientX(e.clientX, true);
    });

    const endMouse = (e?: PointerEvent) => {
      if (e && e.pointerType === 'touch') return;
      mouseDown = false;
      if (activeTouchId === null) this.dragging = false;
    };
    window.addEventListener('pointerup', endMouse);
    window.addEventListener('blur', () => {
      mouseDown = false;
      activeTouchId = null;
      this.dragging = false;
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = true;
      if (e.key === 'Escape' && (this.state === 'playing' || this.state === 'paused')) {
        this.setPaused(this.state === 'playing');
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.keys.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.keys.right = false;
    });
  }

  private clampPlayerX(x: number): number {
    const wingMargin = this.wingmen.length > 0 ? 36 : 24;
    return Math.max(ROAD_LEFT + wingMargin, Math.min(ROAD_RIGHT - wingMargin, x));
  }

  // ==================== STAT & SQUAD CALCULATIONS ====================

  private getPowerLevel(): number {
    const progress = Math.min(1, this.elapsedSeconds / Math.max(1, this.currentNodeDuration));
    return Math.max(
      0,
      (this.currentDepth - 1) * 0.2 + (this.currentSector - 1) * 1.8 + progress * 0.15
    );
  }

  private getCurrentEnemyLevel(offset = 0): number {
    const lateBoost =
      this.currentNodeKind === 'highway_clash' &&
      this.elapsedSeconds >= this.currentNodeDuration * 0.72
        ? 1
        : 0;
    return getEnemyLevel(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind,
      offset + lateBoost
    );
  }

  public hasAugment(id: string): boolean {
    return this.augmentIds.includes(id);
  }

  private getHeatEffects(): ResolvedHeatEffects {
    return getHeatEffects(this.heatLevel);
  }

  private getEffectiveMaxShield(): number {
    let mult = 1.0;
    if (!this.hasRelic('glitch_crown')) {
      if (this.weapon.glitchQuirk === 'glass_overclock') mult *= 0.75;
      if (this.hasAugment('feedback_siphon')) mult *= 0.8;
    }
    return Math.max(0, Math.round(this.mods.heroMaxShield * mult));
  }

  private getEffectiveCondensationRatio(): number {
    const base = Math.max(2, Math.round(BALANCE.condensationRatio));
    return this.hasRelic('swarm_command_relay') ? Math.max(2, base - 3) : base;
  }

  private applyNodeSoftCap(value: number, knee = 0.6): number {
    if (value <= knee) return value;
    return knee + (value - knee) * 0.45;
  }

  private getTotalDamageMult(): number {
    const nodeAdd = this.applyNodeSoftCap(this.nodeMods.damageAdd);
    let base = Math.max(0.55, this.mods.damageMult + nodeAdd);
    if (this.hasAugment('combo_overdrive') && this.comboOverdriveStacks > 0) {
      base *= 1 + Math.min(10, this.comboOverdriveStacks) * 0.05;
    }
    if (this.weapon.glitchQuirk === 'scrap_fueled_core') {
      base *= 1 + Math.min(0.45, Math.floor(this.runScrap / 12) * 0.01);
    }
    return base;
  }

  private getTotalFireRateMult(): number {
    const nodeAdd = this.applyNodeSoftCap(this.nodeMods.fireRateAdd);
    let base = Math.max(0.55, this.mods.fireRateMult + nodeAdd);
    if (this.gateSurgeTimer > 0) base += 0.32;
    if (this.kineticSalvageTimer > 0) base += 0.15;
    if (this.feedbackSiphonBuffTimer > 0) base += 0.32;
    return this.weapon.manufacturer === 'kestrel'
      ? base * (1 + this.kestrelSpool * 0.2)
      : base;
  }

  private getTotalCritChance(): number {
    const rallyBonus = this.rallyAuraTimer > 0 ? 0.15 : 0;
    const heatPen = this.getHeatEffects().baseCritPenalty;
    return Math.max(
      0,
      this.weapon.critChance +
        this.mods.critChanceAdd +
        this.nodeMods.critChanceAdd +
        rallyBonus -
        heatPen
    );
  }

  private getTotalCritMult(): number {
    return this.weapon.critMult + this.mods.critDamageAdd + this.bountyCritStacks * 0.04;
  }

  private getOvercritBonusMult(): number {
    return this.hasRelic('overcrit_engine') ? 2.0 : 1.5;
  }

  private getSlotPowerScale(): number {
    return (1 + this.getPowerLevel() * 0.16) * (0.65 + 0.35 * this.getTotalDamageMult());
  }

  private getHybridScaleDps(): number {
    return Math.max(
      75,
      getExpectedDepthDps(this.currentDepth, this.currentSector) * 0.7 +
        this.getEffectiveTeamDps() * 0.3
    );
  }

  private getHeroPelletInfo(): { basePellets: number; totalPellets: number; pelletScale: number } {
    const basePellets = WEAPON_ARCHETYPES[this.weapon.archetype].pellets;
    const bonusPellets = getBonusPelletsForRank(basePellets, this.mods.extraPellets);
    const totalPellets = this.weapon.pellets + bonusPellets;
    return {
      basePellets,
      totalPellets,
      pelletScale: getMultishotDamageScale(basePellets, totalPellets),
    };
  }

  private getHeroBlastRatio(): number {
    const { totalPellets } = this.getHeroPelletInfo();
    return 0.62 / Math.sqrt(Math.max(1, totalPellets));
  }

  private getTrooperVolleyStats(): { trooperFr: number; perTrooperBaseDmg: number } {
    const arch = WEAPON_ARCHETYPES[this.weapon.archetype];
    const weaponBaseVolleyDps =
      this.weapon.damage *
      this.weapon.pellets *
      getMultishotDamageScale(arch.pellets, this.weapon.pellets) *
      this.weapon.fireRate;
    const rofMult = Math.min(1.65, this.getTotalFireRateMult() * this.getSquadFireRateMult());
    const trooperFr = Math.max(1.2, Math.min(8.0, 3.4 * Math.sqrt(rofMult)));
    // Dampen weapon multiplier coupling so upgrades don't double-dip exponentially into every trooper.
    const dmgFactor = 0.55 + 0.45 * Math.sqrt(Math.max(0.25, this.getTotalDamageMult()));
    const perTrooperDps =
      weaponBaseVolleyDps * (BALANCE.trooperDamageMult * 0.32) * dmgFactor * Math.sqrt(rofMult);
    return { trooperFr, perTrooperBaseDmg: perTrooperDps / trooperFr };
  }

  private getTotalLootLuck(): number {
    let droneLuck = 0;
    for (const d of this.drones) {
      droneLuck += DRONE_CONFIGS[d.id].levelStats[d.level].luckBonus;
    }
    return this.weapon.lootLuckBonus + this.mods.lootLuckAdd + droneLuck;
  }

  private getTotalScrapMult(): number {
    let droneScrap = 0;
    for (const d of this.drones) {
      droneScrap += DRONE_CONFIGS[d.id].levelStats[d.level].scrapBonus;
    }
    const vaultFeverMult = this.currentNodeKind === 'vault_heist' ? 2.0 : 1.0;
    return Math.max(1, (this.mods.scrapGainMult + this.weapon.scrapGainBonus + droneScrap) * vaultFeverMult);
  }

  private getTotalMagnetRange(): number {
    let range = 66 + this.mods.magnetRangeAdd;
    for (const d of this.drones) {
      range = Math.max(range, DRONE_CONFIGS[d.id].levelStats[d.level].magnetRange);
    }
    return range;
  }

  public hasRelic(id: string): boolean {
    return this.relicIds.includes(id);
  }

  private getSquadFireRateMult(): number {
    const rallyBonus = this.rallyAuraTimer > 0 ? 0.25 : 0;
    return this.mods.squadFireRateMult + this.weapon.squadFireRateBonus + rallyBonus;
  }

  private rollCritTier(bonusCrit = 0): 0 | 1 | 2 {
    const chance = this.getTotalCritChance() + bonusCrit;
    if (chance > 1) {
      const overChance = Math.min(0.95, chance - 1);
      return Math.random() < overChance ? 2 : 1;
    }
    return Math.random() < chance ? 1 : 0;
  }

  private computeCritDamage(baseDmg: number, critTier: 0 | 1 | 2): number {
    if (critTier === 0) return Math.max(1, Math.round(baseDmg));
    const mult = this.getTotalCritMult();
    if (critTier === 1) return Math.max(1, Math.round(baseDmg * mult));
    return Math.max(1, Math.round(baseDmg * mult * this.getOvercritBonusMult()));
  }

  private getSquadBreakdown(): {
    veteranCount: number;
    standardCount: number;
    effectiveFirepowerTroopers: number;
  } {
    const ratio = this.getEffectiveCondensationRatio();
    const veteranCount = Math.floor(this.trooperCount / ratio);
    const standardCount = this.trooperCount % ratio;
    const softCap = Math.max(1, Math.round(BALANCE.trooperSoftCap));
    const tr = this.trooperCount;
    const softCount =
      tr <= softCap
        ? tr
        : tr <= softCap + 25
          ? softCap + (tr - softCap) * 0.45
          : softCap + 25 * 0.45 + (tr - softCap - 25) * 0.2;
    const vetShare = tr > 0 ? (veteranCount * ratio) / tr : 0;
    const effectiveFirepowerTroopers =
      softCount * (1 + vetShare * (BALANCE.veteranDamageBonus - 1));
    return { veteranCount, standardCount, effectiveFirepowerTroopers };
  }

  private getTrooperDisplayUnits(): SquadDisplayUnit[] {
    const units: SquadDisplayUnit[] = [];
    const maxVis = Math.max(4, Math.round(BALANCE.maxVisibleTroopers));
    const tr = this.trooperCount;
    if (tr <= 0) return units;

    const total = Math.min(maxVis, tr);
    const rowCapacities = [4, 5, 5, 6];
    let idx = 0;
    const spread = 20 * BALANCE.formationSpread;

    for (let r = 0; r < rowCapacities.length && idx < total; r++) {
      const cap = rowCapacities[r];
      const countInRow = Math.min(cap, total - idx);
      const rowWidth = (countInRow - 1) * spread;
      const startX = this.playerX - rowWidth / 2;
      const y = PLAYER_Y + 25 + r * (17 * Math.min(1.2, BALANCE.formationSpread));

      for (let c = 0; c < countInRow; c++) {
        const tier = Math.min(5, Math.max(1, Math.ceil((tr - idx) / maxVis))) as 1 | 2 | 3 | 4 | 5;
        const isVeteran = tier >= 2;
        const jitterX = (c - (countInRow - 1) / 2) * 1.1;
        units.push({
          x: Math.max(ROAD_LEFT + 14, Math.min(ROAD_RIGHT - 14, startX + c * spread + jitterX)),
          y,
          isVeteran,
          scale: 0.84 + (tier - 1) * 0.08,
          tier,
        });
        idx++;
      }
    }
    return units;
  }

  private getEffectivePackDps(): number {
    const totalCrit = this.getTotalCritChance();
    const critMult = this.getTotalCritMult();
    const { effectiveFirepowerTroopers } = this.getSquadBreakdown();
    const { trooperFr, perTrooperBaseDmg } = this.getTrooperVolleyStats();

    return (
      effectiveFirepowerTroopers *
      perTrooperBaseDmg *
      trooperFr *
      (1 + Math.min(0.45, Math.max(0, totalCrit - 0.22) * 0.45) * (critMult - 1))
    );
  }

  private getEffectiveTeamDps(): number {
    const w = this.weapon;
    const totalCrit = this.getTotalCritChance();
    const critMult = this.getTotalCritMult();
    const overMult = this.getOvercritBonusMult();
    const critFactor =
      totalCrit <= 1
        ? 1 + totalCrit * (critMult - 1)
        : critMult + Math.min(1, totalCrit - 1) * (critMult * (overMult - 1));

    const { totalPellets, pelletScale } = this.getHeroPelletInfo();
    const heroDmg = w.damage * pelletScale * this.getTotalDamageMult();
    const heroFr = w.fireRate * this.getTotalFireRateMult();
    const heroDps = heroDmg * totalPellets * heroFr * critFactor;
    const trooperDps = this.getEffectivePackDps();
    const slotScale = this.getSlotPowerScale();

    let wingmanDps = 0;
    for (const wm of this.wingmen) {
      const s = WINGMAN_CONFIGS[wm.id].levelStats[wm.level];
      wingmanDps += s.damage * s.pellets * s.fireRate * this.getSquadFireRateMult() * slotScale;
    }

    let droneDps = 0;
    for (const d of this.drones) {
      if (d.id === 'gate_hacker') continue;
      const s = DRONE_CONFIGS[d.id].levelStats[d.level];
      if (d.id === 'lockon_sniper') {
        const mult = d.level === 3 ? critMult * 1.35 : critMult;
        droneDps += s.damage * s.fireRate * slotScale * mult;
      } else if (d.id === 'tesla_sentinel') {
        droneDps += s.damage * s.fireRate * slotScale * d.level;
      } else {
        droneDps += s.damage * s.fireRate * slotScale;
      }
    }

    return Math.round(heroDps + trooperDps + wingmanDps + droneDps);
  }

  private setTrooperCount(next: number): void {
    const prevVets = this.getSquadBreakdown().veteranCount;
    const clamped = Math.max(0, Math.min(BALANCE.trooperHardCap, Math.round(next)));
    this.trooperCount = clamped;
    if (this.trooperCount > this.stats.maxTroopers) {
      this.stats.maxTroopers = this.trooperCount;
    }

    const newVets = this.getSquadBreakdown().veteranCount;
    if (newVets > prevVets && this.state === 'playing') {
      const burstY = PLAYER_Y + 24;
      this.pushRing({
        x: this.playerX,
        y: burstY,
        radius: 12,
        maxRadius: 72,
        color: '#fde047',
        life: 0.34,
        maxLife: 0.34,
      });
      this.spawnSparks(this.playerX, burstY, '#fde047', 16);
      this.spawnSparks(this.playerX, burstY, '#ff7b00', 8);
      this.spawnFloatingText(
        this.playerX,
        PLAYER_Y - 14,
        `★ VETERAN x${newVets}! +15% DMG`,
        '#fde047',
        1.22,
        2
      );
      if (this.hasAugment('veteran_rally_banner')) {
        this.rallyAuraTimer = 4.0;
        this.heroHp = Math.min(this.mods.heroMaxHp, this.heroHp + 5);
        this.spawnFloatingText(this.playerX, PLAYER_Y - 38, 'RALLY AURA! +5 HP', '#fbbf24', 1.05, 1);
      }
      this.addShake(3.2, 0.14);
      this.audio.playLootPickup('rare');
      this.callbacks.onLootToast(
        `★ VETERAN x${newVets} FORMED — +15% DMG & PIERCE!`,
        '#fde047'
      );
    }
  }

  private equipWeapon(next: Weapon): void {
    this.weapon = next;
    const effMaxShield = this.getEffectiveMaxShield();
    if (this.heroShield > effMaxShield) {
      this.heroShield = effMaxShield;
    }
    this.stats.weaponsLooted += 1;
    const meta = RARITY_TABLE[next.rarity];
    this.audio.playLootPickup(next.rarity);
    this.callbacks.onLootToast(`${meta.label}: ${next.name}`, meta.color);
    this.spawnFloatingText(
      this.playerX,
      PLAYER_Y - 52,
      `${meta.label} ${next.shortName}!`,
      meta.color,
      1.15,
      next.rarity === 'legendary' || next.rarity === 'glitched' ? 2 : 1
    );
    this.emitHud();
  }

  private recruitOrUpgradeWingman(id: WingmanId): void {
    const cfg = WINGMAN_CONFIGS[id];
    const existing = this.wingmen.find((w) => w.id === id);
    if (existing) {
      if (existing.level < 3) {
        existing.level = (existing.level + 1) as 1 | 2 | 3;
      }
      const tag = existing.level === 3 ? 'LV.3 OVERDRIVE!' : `LV.${existing.level} UPGRADE!`;
      this.audio.playLootPickup(existing.level === 3 ? 'legendary' : 'epic');
      this.callbacks.onLootToast(`${cfg.name.toUpperCase()} · ${tag}`, cfg.overdriveColor);
      this.spawnFloatingText(this.playerX, PLAYER_Y - 52, `${cfg.shortName} ${tag}`, cfg.overdriveColor, 1.2, 1);
      return;
    }
    if (this.wingmen.length >= 2) return;
    const side: 'left' | 'right' = this.wingmen.some((w) => w.side === 'left') ? 'right' : 'left';
    this.wingmen.push({ id, level: 1, side, cooldown: 0.25, muzzleFlash: 0 });
    this.audio.playLootPickup('rare');
    this.callbacks.onLootToast(`WINGMAN JOINED: ${cfg.name.toUpperCase()}`, cfg.color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 52, `+WINGMAN: ${cfg.shortName}`, cfg.color, 1.15, 1);
  }

  private recruitOrUpgradeDrone(id: DroneId): void {
    const cfg = DRONE_CONFIGS[id];
    const existing = this.drones.find((d) => d.id === id);
    if (existing) {
      if (existing.level < 3) {
        existing.level = (existing.level + 1) as 1 | 2 | 3;
      }
      const tag = existing.level === 3 ? 'LV.3 OVERDRIVE!' : `LV.${existing.level} UPGRADE!`;
      this.audio.playLootPickup(existing.level === 3 ? 'legendary' : 'epic');
      this.callbacks.onLootToast(`${cfg.name.toUpperCase()} · ${tag}`, cfg.overdriveColor);
      this.spawnFloatingText(this.playerX, PLAYER_Y - 52, `${cfg.shortName} ${tag}`, cfg.overdriveColor, 1.2, 1);
      return;
    }
    if (this.drones.length >= 2) return;
    const slotIndex: 0 | 1 = this.drones.some((d) => d.slotIndex === 0) ? 1 : 0;
    this.drones.push({
      id,
      level: 1,
      slotIndex,
      x: this.playerX + (slotIndex === 0 ? -34 : 34),
      y: PLAYER_Y - 38,
      cooldown: 0.3,
      beamTimer: 0,
      beamTargetX: this.playerX,
      beamTargetY: PLAYER_Y - 120,
      beamColor: cfg.color,
    });
    this.audio.playLootPickup('rare');
    this.callbacks.onLootToast(`DRONE ONLINE: ${cfg.name.toUpperCase()}`, cfg.color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 52, `+DRONE: ${cfg.shortName}`, cfg.color, 1.15, 1);
  }

  private applyPassiveAugment(augmentId: string, rarity: Rarity): void {
    const aug =
      PASSIVE_AUGMENTS.find((a) => a.id === augmentId) ??
      GLITCH_AUGMENTS.find((a) => a.id === augmentId);
    const { healHp, healShield, bonusTroopers, baseTrooperAdd } = applyPassiveAugmentStats(
      this.mods,
      augmentId
    );
    if (baseTrooperAdd > 0) this.baseStartingTroopers += baseTrooperAdd;
    if (bonusTroopers > 0) this.setTrooperCount(this.trooperCount + bonusTroopers);
    if (!this.augmentIds.includes(augmentId)) {
      this.augmentIds.push(augmentId);
    }
    const effMaxShield = this.getEffectiveMaxShield();
    if (healShield > 0) {
      this.heroShield = Math.min(effMaxShield, this.heroShield + healShield);
    } else if (this.heroShield > effMaxShield) {
      this.heroShield = effMaxShield;
    }
    if (healHp > 0) this.heroHp = Math.min(this.mods.heroMaxHp, this.heroHp + healHp);
    const color = RARITY_TABLE[rarity].color;
    this.audio.playLootPickup(rarity);
    this.callbacks.onLootToast(aug ? aug.title.toUpperCase() : 'AUGMENT INSTALLED', color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 52, aug ? aug.title.toUpperCase() : 'AUGMENT!', color, 1.15, rarity === 'glitched' ? 2 : 1);
  }

  // ==================== MAIN UPDATE LOOP ====================

  private update(dt: number): void {
    this.clock += dt;

    if (this.state === 'title' || this.state === 'map') {
      this.roadScroll = (this.roadScroll + 165 * dt) % 80;
      return;
    }

    if (this.state !== 'playing') return;

    if (this.nodeOutroKind !== 'none') {
      this.updateNodeOutro(dt);
      return;
    }

    this.elapsedSeconds += dt;
    this.stats.elapsedSeconds = this.elapsedSeconds;

    const baseScroll = this.boss
      ? BALANCE.baseScrollSpeed * 0.72
      : BALANCE.baseScrollSpeed + this.elapsedSeconds * 0.14;
    const scrollSpeed = baseScroll * BALANCE.laneSpeedScale;
    this.roadScroll = (this.roadScroll + scrollSpeed * dt) % 80;

    // Keyboard fallback (scaled by Vector Drifter moveSpeedMult)
    const moveMult = this.mods.moveSpeedMult ?? 1.0;
    const keySpeed = 470 * moveMult;
    if (this.keys.left) this.targetX = this.clampPlayerX(this.targetX - keySpeed * dt);
    if (this.keys.right) this.targetX = this.clampPlayerX(this.targetX + keySpeed * dt);

    this.prevPlayerX = this.playerX;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 36 * moveMult);
    this.playerX = this.clampPlayerX(this.playerX);

    // Smooth banking/tilt angle from horizontal slide speed
    const vx = (this.playerX - this.prevPlayerX) / Math.max(0.001, dt);
    const desiredBank = Math.max(-0.26, Math.min(0.26, vx * 0.00055));
    this.playerBankAngle += (desiredBank - this.playerBankAngle) * Math.min(1, dt * 16);

    // Kestrel Overdrive Spool (ramps +24% ROF over 2s while holding lane, decays when dashing)
    if (this.weapon.manufacturer === 'kestrel') {
      if (Math.abs(vx) < 130) {
        this.kestrelSpool = Math.min(1, this.kestrelSpool + dt / 2.0);
      } else {
        this.kestrelSpool = Math.max(0, this.kestrelSpool - dt * 1.15);
      }
    } else if (this.kestrelSpool > 0) {
      this.kestrelSpool = Math.max(0, this.kestrelSpool - dt * 2.5);
    }

    // Meridian Smart-Lock decay
    if (this.meridianLockTimer > 0) {
      this.meridianLockTimer -= dt;
      if (this.meridianLockTimer <= 0) {
        this.meridianLockTimer = 0;
        this.meridianLockTargetId = null;
        this.meridianLockStacks = 0;
      }
    }

    // Reactive timers & Dyson Battery sweep
    if (this.gateSurgeTimer > 0) this.gateSurgeTimer = Math.max(0, this.gateSurgeTimer - dt);
    if (this.shatterShieldIcd > 0) this.shatterShieldIcd = Math.max(0, this.shatterShieldIcd - dt);
    if (this.rallyAuraTimer > 0) this.rallyAuraTimer = Math.max(0, this.rallyAuraTimer - dt);
    if (this.kineticSalvageTimer > 0) this.kineticSalvageTimer = Math.max(0, this.kineticSalvageTimer - dt);
    if (this.feedbackSiphonBuffTimer > 0) {
      this.feedbackSiphonBuffTimer = Math.max(0, this.feedbackSiphonBuffTimer - dt);
    }
    if (this.dysonSweepVisualTimer > 0) {
      this.dysonSweepVisualTimer = Math.max(0, this.dysonSweepVisualTimer - dt);
    }

    // Blood Siphon Capacitor: drains 2 HP every 8s of firing (stops safely at 1 HP; negated by Glitch Crown)
    if (
      this.weapon.glitchQuirk === 'blood_siphon_cap' &&
      !this.hasRelic('glitch_crown')
    ) {
      this.bloodSiphonTimer += dt;
      if (this.bloodSiphonTimer >= 8.0) {
        this.bloodSiphonTimer -= 8.0;
        if (this.heroHp > 1) {
          this.heroHp = Math.max(1, this.heroHp - 2);
          this.spawnFloatingText(this.playerX, PLAYER_Y - 30, 'SIPHON -2 HP', '#ff1e56', 0.9, 0);
        }
      }
    } else {
      this.bloodSiphonTimer = 0;
    }

    // Dyson Battery Relic: every 12s fire Solar Lane Sweep down center highway
    if (this.hasRelic('dyson_battery')) {
      this.dysonSweepTimer -= dt;
      if (this.dysonSweepTimer <= 0) {
        this.dysonSweepTimer = 12.0;
        this.triggerDysonSolarSweep();
      }
    }

    // Timers
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.heroHurtFlash > 0) this.heroHurtFlash -= dt;
    if (this.heroInvulnTimer > 0) this.heroInvulnTimer -= dt;
    if (this.graceTimer > 0) this.graceTimer -= dt;
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.minorShakeCooldown > 0) this.minorShakeCooldown = Math.max(0, this.minorShakeCooldown - dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) {
        this.shakeIntensity = 0;
      } else {
        this.shakeIntensity *= Math.pow(0.06, dt);
      }
    } else {
      this.shakeIntensity = 0;
    }

    // Hero Shield regeneration out of direct combat hits
    const effMaxShield = this.getEffectiveMaxShield();
    if (this.shieldRegenCooldown > 0) {
      this.shieldRegenCooldown -= dt;
    } else if (this.heroShield < effMaxShield) {
      const regenMult = this.hasRelic('aegis_reactor') ? 1.75 : 1.0;
      this.heroShield = Math.min(
        effMaxShield,
        this.heroShield + BALANCE.shieldRegenRate * regenMult * dt
      );
    }

    // Zone Timeline & Spawning
    this.updateZoneDirector(dt);

    // Auto-fire: Hero, Trooper Pack, Wingmen, Orbital Drones
    this.updateHeroShooting(dt);
    this.updateTrooperShooting(dt);
    this.updateWingmen(dt);
    this.updateDrones(dt);

    // Progression & game-feel telemetry sampling
    this.updateNodeTelemetryTick(dt);

    // Entities & collisions
    this.updateBullets(dt);
    this.updateGates(dt);
    this.updateBarriers(dt);
    this.updateBarrels(dt);
    this.updateCrates(dt);
    this.updateDrops(dt);
    this.updateEnemies(dt);
    this.updateSniperBeams(dt);
    this.updateBoss(dt);
    this.updateEnemyProjectiles(dt);
    this.updateBiomeHazards(dt);
    this.updateStatusEffects(dt);
    this.updateVfx(dt);

    // Throttled HUD sync
    this.hudSyncTimer -= dt;
    if (this.hudSyncTimer <= 0) {
      this.hudSyncTimer = 0.09;
      this.emitHud();
    }
  }

  private triggerDysonSolarSweep(): void {
    this.dysonSweepVisualTimer = 0.72;
    this.audio.playLaserFire();
    this.addShake(8.5, 0.28);
    this.spawnFloatingText(ROAD_CENTER, 240, '☀ SOLAR LANE SWEEP!', '#fde047', 1.32, 2);
    const sweepHalfW = LANE_W * 0.62;
    const sweepDmg = Math.max(120, Math.round(this.getEffectiveTeamDps() * 1.45));
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e || e.dead || e.hp <= 0) continue;
      if (Math.abs(e.x - ROAD_CENTER) <= sweepHalfW + e.radius) {
        this.hitEnemy(e, sweepDmg, 2, e.x, e.y, 'hero', 24, true, 'plasma', false, false);
        if (!e.dead && e.hp > 0) {
          this.applyElementalStatus(e, 'shock', sweepDmg * 0.6, 'hero', false, 1.2, false, 1);
        }
      }
    }
    if (this.boss && !this.boss.defeated && Math.abs(this.boss.x - ROAD_CENTER) <= this.boss.w * 0.65) {
      this.damageBossHull(Math.round(sweepDmg * 0.8), 2, this.boss.x, this.boss.y, 'plasma', 'hero', false, true);
      if (!this.boss.defeated) {
        this.applyElementToBoss(this.boss, 'shock', sweepDmg * 0.5, this.boss.x, this.boss.y, false, 1.2, false, 1);
      }
    }
    // Clear enemy beams/strikes inside center lane
    this.sniperBeams = this.sniperBeams.filter((b) => Math.abs(b.x - ROAD_CENTER) > sweepHalfW);
    this.orbitalStrikes = this.orbitalStrikes.filter((s) => Math.abs(s.x - ROAD_CENTER) > sweepHalfW);
  }

  // ==================== SHOOTING: HERO, TROOPERS, WINGMEN, DRONES ====================

  private updateHeroShooting(dt: number): void {
    this.heroFireCooldown -= dt;
    if (this.heroFireCooldown > 0) return;

    const effectiveFr = this.weapon.fireRate * this.getTotalFireRateMult();
    this.heroFireCooldown = 1 / Math.max(0.4, effectiveFr);
    this.muzzleFlashTimer = 0.06;
    this.heroVolleyCount += 1;

    // Hyper-Recoil Loop quirk: gentle ±14px lateral kick every 4th volley (easily countered by thumb drag)
    if (this.weapon.glitchQuirk === 'hyper_recoil_loop' && this.heroVolleyCount % 4 === 0) {
      const dir = this.playerX > ROAD_CENTER ? -1 : 1;
      this.targetX = this.clampPlayerX(this.targetX + dir * 14);
    }

    const arch = WEAPON_ARCHETYPES[this.weapon.archetype];
    const { totalPellets, pelletScale } = this.getHeroPelletInfo();
    const isNovaBurst =
      this.weapon.legendaryHook === 'prism_nova_burst' && this.heroVolleyCount % 3 === 0;
    const finalPellets = isNovaBurst ? totalPellets + 5 : totalPellets;
    const spreadRad = isNovaBurst ? this.weapon.spreadRad * 1.45 : this.weapon.spreadRad;
    const totalPierce = this.weapon.pierce + this.mods.extraPierce;
    const piercesShields = this.weapon.piercesShields || totalPierce >= 2;
    const blastRadius =
      this.weapon.blastRadius > 0
        ? this.weapon.blastRadius + this.mods.blastRadiusAdd
        : this.mods.blastRadiusAdd;
    const isSineWave = this.weapon.glitchQuirk === 'sine_wave_overdrive';
    const isRicochetVirus = this.weapon.glitchQuirk === 'ricochet_virus';
    const isVolatile = this.weapon.glitchQuirk === 'volatile_chamber';

    for (let p = 0; p < finalPellets; p++) {
      const b = this.acquireBullet();
      if (!b) break;

      const critTier = this.rollCritTier();
      const rawBase =
        this.weapon.damage *
        pelletScale *
        this.getTotalDamageMult() *
        (isNovaBurst ? 1.15 : 1);
      const dmg = this.computeCritDamage(rawBase, critTier);

      let originX = this.playerX;
      let angle = 0;

      if (this.weapon.archetype === 'pulse_repeater' && finalPellets >= 2) {
        const laneOffset = ((p / (finalPellets - 1)) - 0.5) * 14;
        originX = this.playerX + laneOffset;
        angle = (Math.random() - 0.5) * spreadRad;
      } else if (this.weapon.archetype === 'ricochet_disc') {
        const dir = (this.heroVolleyCount + p) % 2 === 0 ? 1 : -1;
        angle =
          finalPellets <= 2
            ? dir * (0.34 + p * 0.08)
            : ((p / (finalPellets - 1)) - 0.5) * 0.92;
      } else if (finalPellets === 1) {
        angle = (Math.random() - 0.5) * spreadRad;
      } else {
        angle = ((p / (finalPellets - 1)) - 0.5) * spreadRad + (Math.random() - 0.5) * 0.02;
      }
      if (isVolatile) {
        angle += (Math.random() - 0.5) * (16 * Math.PI / 180);
      }

      const rarityTier =
        this.weapon.rarity === 'glitched'
          ? 2
          : Math.floor(RARITY_ORDER.indexOf(this.weapon.rarity) / 2);
      const nonCritColor =
        this.weapon.rarity === 'glitched'
          ? '#ff1e56'
          : this.weapon.element !== null
            ? this.blendHexColor(
                arch.projectileColor,
                ELEMENT_META[this.weapon.element].color,
                0.62
              )
            : arch.projectileColor;
      b.source = 'hero';
      b.archetype = this.weapon.archetype;
      this.nodeTelemetry.bulletsFiredHero += 1;
      b.rarity = this.weapon.rarity;
      b.element = this.weapon.element;
      b.manufacturer = this.weapon.manufacturer;
      b.bounceStacks = 0;
      b.x = originX;
      b.y = PLAYER_Y - 24;
      b.vx = Math.sin(angle) * this.weapon.bulletSpeed;
      b.vy = -Math.cos(angle) * this.weapon.bulletSpeed;
      b.damage = dmg;
      b.critTier = critTier;
      b.pierceLeft = totalPierce;
      b.piercesShields = piercesShields;
      b.blastRadius = blastRadius;
      b.gateFlipMult = this.weapon.gateFlipMult * this.mods.gateFlipMult;
      b.vaultBreakerMult = this.weapon.vaultBreakerMult * this.mods.vaultBreakerMult;
      b.knockback = this.weapon.manufacturer === 'caldera' ? 24 : 0;
      b.color =
        critTier === 2
          ? '#ff7b00'
          : critTier === 1
            ? '#fde047'
            : nonCritColor;
      b.width = arch.projectileWidth + (critTier === 2 ? 1.8 : critTier === 1 ? 0.8 : 0);
      b.length = arch.projectileLength + (critTier === 2 ? 6 : 0);
      b.life = this.weapon.archetype === 'ricochet_disc' || isRicochetVirus ? 2.4 : 1.45;
      b.legendaryHook = this.weapon.legendaryHook;
      b.bouncesLeft =
        (this.weapon.archetype === 'ricochet_disc' ? 2 + rarityTier : 0) +
        (isRicochetVirus ? 2 : 0);
      b.hasSplit = false;
      b.chainCount =
        (this.weapon.archetype === 'arc_coil' ? 2 + rarityTier : 0) +
        (this.weapon.manufacturer === 'faraday' ? 1 : 0);
      b.sinePhase = isSineWave ? (p * Math.PI * 2) / Math.max(1, finalPellets) : undefined;
      b.sineAmp = isSineWave ? 185 : undefined;
      b.isRicochetVirus = isRicochetVirus || undefined;
      b.hasBouncedOrPierced = false;
      b.volatileSplash = isVolatile || undefined;
    }

    this.audio.playShot(this.weapon.archetype, this.weapon.element);
  }

  private updateTrooperShooting(dt: number): void {
    if (this.trooperCount <= 0) return;
    this.trooperFireCooldown -= dt;
    if (this.trooperFireCooldown > 0) return;

    const { trooperFr, perTrooperBaseDmg } = this.getTrooperVolleyStats();
    this.trooperFireCooldown = 1 / Math.max(0.5, trooperFr);

    const units = this.getTrooperDisplayUnits();
    if (units.length === 0) return;

    const { veteranCount, standardCount, effectiveFirepowerTroopers } = this.getSquadBreakdown();
    const vetUnits = units.filter((u) => u.isVeteran);
    const stdUnits = units.filter((u) => !u.isVeteran);
    const ratio = this.getEffectiveCondensationRatio();
    const rawVet = veteranCount * ratio * BALANCE.veteranDamageBonus;
    const rawTotal = Math.max(1, rawVet + standardCount);
    const vetFirepowerTotal = effectiveFirepowerTroopers * (rawVet / rawTotal);
    const stdFirepowerTotal = effectiveFirepowerTroopers * (standardCount / rawTotal);

    let vetElemSync: ElementId | null = null;
    if (vetUnits.length > 0 && veteranCount > 0) {
      this.veteranVolleyCount += 1;
      if (
        this.hasAugment('trooper_elem_sync') &&
        this.veteranVolleyCount % 4 === 0 &&
        this.weapon.element
      ) {
        vetElemSync = this.weapon.element;
      }
    }

    const spawnPackBolt = (
      x: number,
      y: number,
      angle: number,
      firepower: number,
      isVeteran: boolean,
      element: ElementId | null
    ): void => {
      const b = this.acquireBullet();
      if (!b) return;

      const arch = WEAPON_ARCHETYPES[this.weapon.archetype];
      const critTier = this.rollCritTier(-0.22);
      const streamDmg = this.computeCritDamage(perTrooperBaseDmg * firepower, critTier);
      const powerBoost = Math.min(isVeteran ? 1.55 : 1.38, 1 + Math.log2(Math.max(1, firepower)) * 0.14);
      const speed = Math.max(
        540,
        Math.min(1150, Math.round(this.weapon.bulletSpeed * (isVeteran ? 0.96 : 0.9)))
      );
      const inheritedColor =
        this.weapon.rarity === 'glitched'
          ? '#ff1e56'
          : this.weapon.element !== null
            ? this.blendHexColor(
                arch.projectileColor,
                ELEMENT_META[this.weapon.element].color,
                0.65
              )
            : arch.projectileColor;

      b.source = isVeteran ? 'veteran' : 'trooper';
      b.archetype = this.weapon.archetype;
      b.manufacturer = this.weapon.manufacturer;
      b.rarity = this.weapon.rarity;
      b.element = element;
      b.visualElement = this.weapon.element;
      b.x = x;
      b.y = y - 14;
      b.vx = Math.sin(angle) * speed;
      b.vy = -Math.cos(angle) * speed;
      b.damage = streamDmg;
      b.critTier = critTier;
      b.pierceLeft = isVeteran ? 1 : 0;
      b.piercesShields = false;
      b.blastRadius = 0;
      b.gateFlipMult = this.mods.gateFlipMult * (isVeteran ? 1.15 : 1);
      b.vaultBreakerMult = this.mods.vaultBreakerMult;
      b.knockback = 0;
      b.color = inheritedColor;
      b.width = Math.max(2.0, arch.projectileWidth * (isVeteran ? 0.86 : 0.7) * powerBoost);
      b.length = Math.max(9.5, arch.projectileLength * (isVeteran ? 0.86 : 0.72) * (0.9 + powerBoost * 0.14));
      b.life = this.weapon.archetype === 'ricochet_disc' ? 1.5 : 1.3;
      this.nodeTelemetry.bulletsFiredTrooper += 1;
      b.legendaryHook = null;
      b.sineAmp = undefined;
      b.isRicochetVirus = undefined;
      b.volatileSplash = undefined;
    };

    if (vetUnits.length > 0 && veteranCount > 0) {
      const vetStreams = Math.min(vetUnits.length * 3, 6);
      const fpPerVetStream = vetFirepowerTotal / vetStreams;

      for (let s = 0; s < vetStreams; s++) {
        const u = vetUnits[s % vetUnits.length];
        const fanPos = vetStreams > 1 ? s / (vetStreams - 1) - 0.5 : 0;
        const jitter = (Math.random() - 0.5) * 0.03;
        const angle = fanPos * 0.16 + jitter;
        const offsetX = fanPos * (vetUnits.length === 1 ? 18 : 8);
        spawnPackBolt(u.x + offsetX, u.y, angle, fpPerVetStream, true, vetElemSync);
      }
    }

    if (stdUnits.length > 0 && standardCount > 0) {
      const maxStd = vetUnits.length > 0 ? 4 : 6;
      const stdStreams = Math.min(stdUnits.length, maxStd);
      const fpPerStdStream = stdFirepowerTotal / stdStreams;

      for (let s = 0; s < stdStreams; s++) {
        const uIdx = Math.floor((s * stdUnits.length) / stdStreams);
        const u = stdUnits[uIdx];
        const spread = (Math.random() - 0.5) * 0.07;
        spawnPackBolt(u.x, u.y, spread, fpPerStdStream, false, null);
      }
    }
  }

  private updateWingmen(dt: number): void {
    const squadRof = this.getSquadFireRateMult();
    const slotScale = this.getSlotPowerScale();

    for (const wm of this.wingmen) {
      if (wm.muzzleFlash > 0) wm.muzzleFlash -= dt;
      wm.cooldown -= dt;
      if (wm.cooldown > 0) continue;

      const cfg = WINGMAN_CONFIGS[wm.id];
      const st = cfg.levelStats[wm.level];
      wm.cooldown = 1 / Math.max(0.4, st.fireRate * squadRof);
      wm.muzzleFlash = 0.08;

      const wx = this.playerX + (wm.side === 'left' ? -38 : 38);
      const wy = PLAYER_Y + 6;
      const color = wm.level === 3 ? cfg.overdriveColor : cfg.color;
      const wmElement = cfg.innateElement;
      const boltColor =
        wmElement !== null ? this.blendHexColor(color, ELEMENT_META[wmElement].color, 0.45) : color;

      // Breacher Mech targets nearest Vault Crate / Heavy / Boss for micro-missiles
      let targetX: number | null = null;
      let targetY: number | null = null;
      if (wm.id === 'breacher_mech') {
        const prio = this.findPriorityTarget(wx, wy, 560, true);
        if (prio) {
          targetX = prio.x;
          targetY = prio.y;
        }
      }

      for (let p = 0; p < st.pellets; p++) {
        const b = this.acquireBullet();
        if (!b) break;

        let angle =
          st.pellets === 1
            ? (Math.random() - 0.5) * st.spreadRad
            : ((p / (st.pellets - 1)) - 0.5) * st.spreadRad;

        if (targetX !== null && targetY !== null) {
          const dx = targetX - wx;
          const dy = targetY - wy;
          const aimAngle = Math.atan2(dx, -dy);
          angle = Math.max(-0.55, Math.min(0.55, aimAngle)) + (p - (st.pellets - 1) / 2) * 0.07;
        }

        const speed = wm.id === 'breacher_mech' ? 620 : wm.id === 'heavy_gunner' ? 860 : 700;
        const critTier = this.rollCritTier(-0.15);
        const dmg = this.computeCritDamage(st.damage * slotScale, critTier);

        b.source = 'wingman';
        this.nodeTelemetry.bulletsFiredAlly += 1;
        b.archetype = wm.id === 'breacher_mech' ? 'gyro_rocket_pod' : wm.id === 'vanguard_bruiser' ? 'prism_scattergun' : 'pulse_repeater';
        b.rarity = wm.level === 3 ? 'legendary' : wm.level === 2 ? 'epic' : 'rare';
        b.element = wmElement;
        b.x = wx;
        b.y = wy - 16;
        b.vx = Math.sin(angle) * speed;
        b.vy = -Math.cos(angle) * speed;
        b.damage = dmg;
        b.critTier = critTier;
        b.pierceLeft = wm.level === 3 && wm.id === 'heavy_gunner' ? 1 : 0;
        b.piercesShields = wm.id === 'breacher_mech' && wm.level === 3;
        b.blastRadius = st.blastRadius;
        b.gateFlipMult = st.gateMult * this.mods.gateFlipMult;
        b.vaultBreakerMult = st.vaultMult * this.mods.vaultBreakerMult;
        b.knockback = st.knockback;
        b.color = boltColor;
        b.width = wm.id === 'breacher_mech' ? 5 : 3;
        b.length = wm.id === 'heavy_gunner' ? 16 : 12;
        b.life = 1.35;
        b.legendaryHook = null;
      }
    }
  }

  private updateDrones(dt: number): void {
    const slotScale = this.getSlotPowerScale();
    for (const d of this.drones) {
      const cfg = DRONE_CONFIGS[d.id];
      const st = cfg.levelStats[d.level];
      const targetX = this.playerX + (d.slotIndex === 0 ? -36 : 36);
      const targetY = PLAYER_Y - 40 + Math.sin(this.clock * 4.5 + d.slotIndex * 2.2) * 5;
      d.x += (targetX - d.x) * Math.min(1, dt * 14);
      d.y += (targetY - d.y) * Math.min(1, dt * 14);

      if (d.beamTimer > 0) d.beamTimer -= dt;

      // Magnet/Scrap Bot Lv.2+ Corrosive aura ping (1.2s cooldown independent of zap cooldown)
      if (d.id === 'magnet_scrap_bot' && d.level >= 2) {
        const prevCd = this.magnetCorrCooldowns.get(d.slotIndex) ?? 0;
        const nextCd = prevCd - dt;
        if (nextCd <= 0) {
          const pingRange = st.magnetRange * 0.65;
          const pingTargets = this.enemies.filter(
            (e) => !e.dead && e.hp > 0 && Math.hypot(e.x - d.x, e.y - d.y) <= pingRange
          );
          if (pingTargets.length > 0) {
            this.magnetCorrCooldowns.set(d.slotIndex, 1.2);
            const pingDmg = Math.max(4, Math.round(st.damage * 0.35 * slotScale));
            this.rings.push({
              x: d.x,
              y: d.y,
              radius: 12,
              maxRadius: pingRange,
              color: ELEMENT_META.corrosive.color,
              life: 0.28,
              maxLife: 0.28,
              lineWidth: 2,
            });
            for (const e of pingTargets) {
              this.applyElementalStatus(e, 'corrosive', pingDmg, 'drone', false, 1, false, 1);
            }
          } else {
            this.magnetCorrCooldowns.set(d.slotIndex, 0.2);
          }
        } else {
          this.magnetCorrCooldowns.set(d.slotIndex, nextCd);
        }
      }

      d.cooldown -= dt;
      if (d.cooldown > 0) continue;

      const beamColor = d.level === 3 ? cfg.overdriveColor : cfg.color;
      let fired = false;

      if (d.id === 'gate_hacker') {
        // Percentage-based gate hacking (scales cleanly from Depth 1 to Sector 3; Lv.3 hits 2 gates!)
        const candidates: Array<{ gate: FlipGate; score: number }> = [];
        for (const g of this.gates) {
          const canOverclock = g.value > 0 && g.overclockEligible && !g.overclocked;
          if (
            g.consumed ||
            g.lockedOut ||
            (g.value >= g.maxValue && !canOverclock) ||
            g.y < -20 ||
            g.y > PLAYER_Y
          ) {
            continue;
          }
          const dist = Math.hypot(g.x + g.w / 2 - d.x, g.y + g.h / 2 - d.y);
          if (dist <= st.range) {
            const prioScore = dist - (g.value < 0 ? 180 : 0);
            candidates.push({ gate: g, score: prioScore });
          }
        }
        candidates.sort((a, b) => a.score - b.score);
        const maxTargets = d.level === 3 ? 2 : 1;
        const chosen = candidates.slice(0, maxTargets);
        if (chosen.length > 0) {
          for (let ci = 0; ci < chosen.length; ci++) {
            const g = chosen[ci].gate;
            const gx = g.x + g.w / 2;
            const gy = g.y + g.h / 2;
            const isOc = g.value > 0 && g.overclockEligible && !g.overclocked;
            const gateStep = isOc ? g.overclockNeeded : g.chargeNeeded;
            const hackDmg = Math.max(12, Math.round(gateStep * (st.damage / 100) * this.mods.gateFlipMult));
            this.damageGate(g, hackDmg);
            this.spawnSparks(gx, gy, beamColor, 4);
            if (ci === 0) {
              this.fireDroneBeam(d, gx, gy, beamColor, 0.14);
            } else {
              this.zaps.push({
                x1: d.x,
                y1: d.y,
                x2: gx,
                y2: gy,
                color: beamColor,
                width: 2.6,
                life: 0.14,
                maxLife: 0.14,
              });
            }
          }
          fired = true;
        } else {
          // Fallback: when no Flip-Gate is in range, Shock-chip closest visible threat!
          const chipRange = st.range * 0.72;
          let closestEnemy: Enemy | null = null;
          let bestDist = chipRange;
          for (const e of this.enemies) {
            if (e.dead || e.hp <= 0 || e.y < -10) continue;
            const dist = Math.hypot(e.x - d.x, e.y - d.y);
            if (dist <= bestDist) {
              bestDist = dist;
              closestEnemy = e;
            }
          }
          if (closestEnemy) {
            const chipDmg = Math.round(14 * slotScale);
            this.fireDroneBeam(d, closestEnemy.x, closestEnemy.y, ELEMENT_META.shock.color, 0.12);
            this.hitEnemy(
              closestEnemy,
              chipDmg,
              0,
              closestEnemy.x,
              closestEnemy.y,
              'drone',
              0,
              false,
              'shock'
            );
            this.spawnSparks(closestEnemy.x, closestEnemy.y, ELEMENT_META.shock.color, 3);
            fired = true;
          }
        }
      } else if (d.id === 'lockon_sniper') {
        // Priority lock: Boss Crit Core / Boss Part > Vault Crate > Mini-Boss > Barrier Bruiser > Armored Crate > Highest HP Enemy
        const prio = this.findPriorityTarget(d.x, d.y, st.range, true);
        if (prio) {
          const critTier: 0 | 1 | 2 = d.level === 3 ? 2 : 1;
          const dmg =
            d.level === 3
              ? Math.max(1, Math.round(st.damage * slotScale * this.getTotalCritMult() * 1.35))
              : this.computeCritDamage(st.damage * slotScale, 1);
          const heroEl = this.weapon.element;
          this.fireDroneBeam(d, prio.x, prio.y, beamColor, 0.18);
          prio.applyDamage(dmg, critTier, heroEl);
          if (d.level >= 2 && heroEl !== 'shock' && prio.applyExtraElement) {
            prio.applyExtraElement('shock', Math.round(dmg * 0.45), critTier >= 1);
          }
          this.audio.playHit(critTier);
          fired = true;
        }
      } else if (d.id === 'tesla_sentinel') {
        // Close-range defensive zap against threats entering danger zone
        const closeEnemies = this.enemies
          .filter((e) => !e.dead && e.hp > 0 && Math.hypot(e.x - d.x, e.y - d.y) <= st.range)
          .sort((a, b) => b.y - a.y); // closest to squad first!
        const targets = closeEnemies.slice(0, d.level); // 1 target Lv1, 2 Lv2, 3 Lv3!
        if (targets.length > 0) {
          let fromX = d.x;
          let fromY = d.y;
          for (const target of targets) {
            const dmg = Math.round(st.damage * slotScale);
            this.zaps.push({
              x1: fromX,
              y1: fromY,
              x2: target.x,
              y2: target.y,
              color: beamColor,
              width: 2.8,
              life: 0.14,
              maxLife: 0.14,
            });
            this.hitEnemy(target, dmg, 0, target.x, target.y, 'drone', 22, false, 'shock');
            fromX = target.x;
            fromY = target.y;
          }
          this.fireDroneBeam(d, targets[0].x, targets[0].y, beamColor, 0.12);
          fired = true;
        }
      } else if (d.id === 'magnet_scrap_bot') {
        // Opportunistic light zap on nearby enemy or crate while passively pulling drops
        const prio = this.findPriorityTarget(d.x, d.y, st.range, false);
        if (prio) {
          const dmg = Math.round(st.damage * slotScale);
          const el: ElementId | null = d.level >= 2 ? 'corrosive' : null;
          this.fireDroneBeam(d, prio.x, prio.y, el ? ELEMENT_META.corrosive.color : beamColor, 0.12);
          prio.applyDamage(dmg, 0, el);
          fired = true;
        }
      }

      d.cooldown = fired ? 1 / Math.max(0.4, st.fireRate) : 0.14;
    }
  }

  private fireDroneBeam(d: DroneSlot, tx: number, ty: number, color: string, dur: number): void {
    d.beamTargetX = tx;
    d.beamTargetY = ty;
    d.beamColor = color;
    d.beamTimer = dur;
  }

  private findPriorityTarget(
    ox: number,
    oy: number,
    range: number,
    prioritizeVaultsAndBoss: boolean
  ): {
    x: number;
    y: number;
    applyDamage: (dmg: number, critTier: 0 | 1 | 2, element?: ElementId | null) => void;
    applyExtraElement?: (element: ElementId, refDmg: number, isCrit: boolean) => void;
  } | null {
    // 1. Sector Boss exposed Crit/Carrier/Sovereign Core or active parts
    if (prioritizeVaultsAndBoss && this.boss && !this.boss.defeated) {
      const targetPart =
        this.boss.parts.find(
          (p) =>
            (p.kind === 'crit_core' || p.kind === 'carrier_core' || p.kind === 'sovereign_core') &&
            p.exposed &&
            !p.destroyed
        ) ??
        this.boss.parts.find(
          (p) =>
            !p.destroyed &&
            p.kind !== 'crit_core' &&
            p.kind !== 'carrier_core' &&
            p.kind !== 'sovereign_core'
        );
      if (targetPart) {
        const px = this.boss.x + targetPart.offsetX;
        const py = this.boss.y + targetPart.offsetY;
        if (Math.hypot(px - ox, py - oy) <= range + 140) {
          return {
            x: px,
            y: py,
            applyDamage: (dmg, critTier, element) =>
              this.hitBossPart(targetPart, dmg, critTier, px, py, element ?? null, 'drone'),
            applyExtraElement: (element, refDmg, isCrit) => {
              if (this.boss && !this.boss.defeated && this.boss.hp > 0) {
                this.applyElementToBoss(this.boss, element, refDmg, px, py, isCrit, 1.0, false);
              }
            },
          };
        }
      }
    }

    // 2. Vault Crates
    if (prioritizeVaultsAndBoss) {
      for (const c of this.crates) {
        if (c.kind === 'vault' && c.y > 0 && Math.hypot(c.x - ox, c.y - oy) <= range) {
          return {
            x: c.x,
            y: c.y,
            applyDamage: (dmg, critTier, element) =>
              this.hitCrate(c, dmg, critTier, c.x, c.y, element ?? null),
          };
        }
      }
    }

    // 3. Highest-HP visible enemy (Loot-Speeder / Mini-Boss / Vault Guardian / Barrier Bruiser / etc.)
    let bestEnemy: Enemy | null = null;
    let bestWeight = -1;
    for (const e of this.enemies) {
      if (e.dead || e.hp <= 0 || e.y < -10) continue;
      if (Math.hypot(e.x - ox, e.y - oy) > range) continue;
      const bonus =
        e.kind === 'loot_speeder'
          ? 2000
          : e.kind === 'mini_boss'
            ? 1400
            : e.kind === 'vault_guardian_mech'
              ? 850
              : e.kind === 'barrier_bruiser'
                ? 600
                : e.kind === 'solar_prism_turret'
                  ? 500
                  : e.kind === 'shield_pylon_drone'
                    ? 450
                    : 0;
      const w = e.hp + bonus;
      if (w > bestWeight) {
        bestWeight = w;
        bestEnemy = e;
      }
    }
    if (bestEnemy) {
      const target = bestEnemy;
      return {
        x: target.x,
        y: target.y,
        applyDamage: (dmg, critTier, element) =>
          this.hitEnemy(target, dmg, critTier, target.x, target.y, 'drone', 0, true, element ?? null),
        applyExtraElement: (element, refDmg, isCrit) => {
          if (!target.dead && target.hp > 0) {
            this.applyElementalStatus(target, element, refDmg, 'drone', isCrit, 1.0, false);
          }
        },
      };
    }

    // 4. Armored Crates
    for (const c of this.crates) {
      if (c.y > 0 && Math.hypot(c.x - ox, c.y - oy) <= range) {
        return {
          x: c.x,
          y: c.y,
          applyDamage: (dmg, critTier, element) =>
            this.hitCrate(c, dmg, critTier, c.x, c.y, element ?? null),
        };
      }
    }
    return null;
  }

  // ==================== BULLET COLLISIONS ====================

  private updateBullets(dt: number): void {
    let triggerMiniBossDraft = false;
    this.enemyById.clear();
    for (let k = 0; k < this.enemies.length; k++) {
      const en = this.enemies[k];
      if (!en.dead && en.hp > 0) this.enemyById.set(en.id, en);
    }

    for (let i = this.activeBullets.length - 1; i >= 0; i--) {
      const b = this.activeBullets[i];
      if (!b.active) {
        this.activeBullets.splice(i, 1);
        continue;
      }

      // Optional homing steering (Legendary Hydra Gyro mini-rockets)
      if (b.homingTargetId !== undefined) {
        const target = this.enemyById.get(b.homingTargetId);
        if (target) {
          const desiredAngle = Math.atan2(target.x - b.x, -(target.y - b.y));
          const speed = Math.hypot(b.vx, b.vy);
          b.vx = Math.sin(desiredAngle) * speed;
          b.vy = -Math.cos(desiredAngle) * speed;
        }
      }

      b.x += b.vx * dt;
      if (b.sineAmp && b.sinePhase !== undefined) {
        b.sinePhase += dt * 15;
        b.x += Math.cos(b.sinePhase) * b.sineAmp * dt;
      }
      b.y += b.vy * dt;
      b.life -= dt;

      // Ricochet Disc / Ricochet Virus guardrail bounce physics (P2-6 / P3-4)
      if (b.bouncesLeft && b.bouncesLeft > 0) {
        const minX = ROAD_LEFT + 7;
        const maxX = ROAD_RIGHT - 7;
        if ((b.x <= minX && b.vx < 0) || (b.x >= maxX && b.vx > 0)) {
          b.x = b.x <= minX ? minX : maxX;
          b.vx = -b.vx;
          b.bouncesLeft -= 1;
          b.hitIds.clear();
          if (b.manufacturer === 'parallax' && (b.bounceStacks ?? 0) < 3) {
            b.bounceStacks = (b.bounceStacks ?? 0) + 1;
            b.damage = Math.round(b.damage * 1.25);
          } else if (b.isRicochetVirus && (b.bounceStacks ?? 0) < 3) {
            b.bounceStacks = (b.bounceStacks ?? 0) + 1;
            b.damage = Math.round(b.damage * 1.2);
            b.hasBouncedOrPierced = true;
          }
          this.spawnSparks(b.x, b.y, b.isRicochetVirus ? '#ff1e56' : '#00f0ff', 7);
          this.spawnSparks(b.x, b.y, '#ff2bd6', 4);
          this.pushRing({
            x: b.x,
            y: b.y,
            radius: 4,
            maxRadius: 24,
            color: b.isRicochetVirus ? '#ff1e56' : '#00f0ff',
            life: 0.16,
            maxLife: 0.16,
            lineWidth: 2,
          });
          this.audio.playGateBump(true);

          if (b.legendaryHook === 'disc_bounce_split' && !b.hasSplit) {
            b.hasSplit = true;
            this.spawnSplitDisc(b);
          }
        }
      }

      if (b.life <= 0 || b.y < -40 || b.x < ROAD_LEFT - 24 || b.x > ROAD_RIGHT + 24) {
        this.releaseBulletAt(i);
        continue;
      }

      let consumed = false;

      // 1. Shield Barriers (block non-piercing shots; piercing shots like Volt Rail-Lance punch straight through!)
      for (const bar of this.barriers) {
        if (bar.broken || b.hitIds.has(bar.id)) continue;
        if (
          b.x >= bar.x - bar.w / 2 &&
          b.x <= bar.x + bar.w / 2 &&
          b.y >= bar.y - bar.h / 2 &&
          b.y <= bar.y + bar.h / 2
        ) {
          b.hitIds.add(bar.id);
          bar.hitFlash = 0.08;
          const barDmg =
            b.element === 'shock'
              ? Math.round(b.damage * ELEMENT_STATUS_CONFIG.shock.shieldMult)
              : b.damage;
          bar.hp -= barDmg;
          this.spawnSparks(b.x, b.y, '#38bdf8', b.piercesShields ? 4 : 3);
          if (bar.hp <= 0) {
            bar.broken = true;
            this.audio.playExplosion(false);
            this.spawnSparks(bar.x, bar.y, '#38bdf8', 16);
            this.rings.push({
              x: bar.x,
              y: bar.y,
              radius: 10,
              maxRadius: 48,
              color: '#38bdf8',
              life: 0.22,
              maxLife: 0.22,
            });
          }
          if (!b.piercesShields) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.releaseBulletAt(i);
        continue;
      }

      // 2. Flip-Gates (energy fields charge on pass-through so enemies behind gates are never shielded from gunfire)
      for (const g of this.gates) {
        if (g.consumed || g.lockedOut || b.hitIds.has(g.id)) continue;
        if (g.overclocked && (BALANCE.gateClaimMode === 'on_pass' || g.value >= g.maxValue)) {
          continue;
        }
        if (b.x >= g.x && b.x <= g.x + g.w && b.y >= g.y && b.y <= g.y + g.h) {
          b.hitIds.add(g.id);
          this.damageGate(g, b.damage * b.gateFlipMult);
          this.spawnSparks(b.x, b.y, g.overclocked ? '#ff2bd6' : g.value >= 0 ? '#22c55e' : '#ff2e63', 2);
          break;
        }
      }

      // 3. Explosive Barrels
      for (const barrel of this.barrels) {
        if (barrel.detonated || b.hitIds.has(barrel.id)) continue;
        const dist = Math.hypot(b.x - barrel.x, b.y - barrel.y);
        if (dist <= barrel.radius + (b.volatileSplash ? 26 : 6)) {
          b.hitIds.add(barrel.id);
          barrel.hp -= b.damage;
          barrel.hitFlash = 0.08;
          this.spawnSparks(b.x, b.y, '#fb923c', 3);
          if (barrel.hp <= 0) {
            if (this.detonateBarrel(barrel)) triggerMiniBossDraft = true;
          }
          if (b.chainCount && b.chainCount > 0) {
            if (
              this.triggerArcChain(
                barrel.x,
                barrel.y,
                b.damage,
                b.critTier,
                b.chainCount,
                -1,
                barrel.id,
                b.legendaryHook === 'arc_overload_burst',
                b.element
              )
            ) {
              triggerMiniBossDraft = true;
            }
          }
          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.releaseBulletAt(i);
        continue;
      }

      // 3b. Shootable Enemy Projectiles (War-Rig Rolling Mines)
      for (let pi = this.enemyProjectiles.length - 1; pi >= 0; pi--) {
        const proj = this.enemyProjectiles[pi];
        if (proj.hp <= 0 || b.hitIds.has(proj.id)) continue;
        const dist = Math.hypot(b.x - proj.x, b.y - proj.y);
        if (dist <= proj.radius + 8) {
          b.hitIds.add(proj.id);
          proj.hp -= b.damage;
          proj.hitFlash = 0.08;
          this.spawnSparks(b.x, b.y, proj.accentColor, 3);
          this.audio.playHit(0);
          if (proj.hp <= 0) {
            this.spawnSparks(proj.x, proj.y, proj.color, 14);
            this.spawnSparks(proj.x, proj.y, proj.accentColor, 8);
            this.pushRing({
              x: proj.x,
              y: proj.y,
              radius: 8,
              maxRadius: 48,
              color: proj.color,
              life: 0.24,
              maxLife: 0.24,
            });
            this.audio.playExplosion(false);
            this.spawnFloatingText(proj.x, proj.y - 10, 'MINE CLEARED!', '#fbbf24', 0.92, 0);
            this.enemyProjectiles.splice(pi, 1);
          }
          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.releaseBulletAt(i);
        continue;
      }

      // 4. Armored & Vault Crates
      for (let ci = this.crates.length - 1; ci >= 0; ci--) {
        const c = this.crates[ci];
        if (c.broken || b.hitIds.has(c.id)) continue;
        if (
          b.x >= c.x - c.w / 2 &&
          b.x <= c.x + c.w / 2 &&
          b.y >= c.y - c.h / 2 &&
          b.y <= c.y + c.h / 2
        ) {
          b.hitIds.add(c.id);
          const redlineMult = this.getRedlineFlakMult(b.manufacturer, c.y);
          const meridianMult = this.registerMeridianHit(b.source, b.manufacturer, c.id, b.critTier);
          const dmg = Math.round(b.damage * b.vaultBreakerMult * redlineMult * meridianMult);
          this.hitCrate(c, dmg, b.critTier, b.x, b.y, b.element);
          if (b.blastRadius > 0) {
            const ratio = b.source === 'hero' ? this.getHeroBlastRatio() : 0.6;
            const allowCaldera = b.source === 'hero' && b.manufacturer === 'caldera';
            if (
              this.triggerBlastAoE(
                b.x,
                b.y,
                b.blastRadius,
                Math.round(dmg * ratio),
                -1,
                b.element,
                allowCaldera
              )
            ) {
              triggerMiniBossDraft = true;
            }
          }
          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
          } else {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.releaseBulletAt(i);
        continue;
      }

      // 5. Sector Boss Multi-Parts
      if (this.boss && !this.boss.defeated) {
        let hitBoss = false;
        for (const part of this.boss.parts) {
          if (part.destroyed || b.hitIds.has(part.id)) continue;
          if (
            (part.kind === 'crit_core' ||
              part.kind === 'carrier_core' ||
              part.kind === 'sovereign_core') &&
            !part.exposed
          ) {
            continue;
          }
          const px = this.boss.x + part.offsetX;
          const py = this.boss.y + part.offsetY;
          if (
            b.x >= px - part.w / 2 &&
            b.x <= px + part.w / 2 &&
            b.y >= py - part.h / 2 &&
            b.y <= py + part.h / 2
          ) {
            b.hitIds.add(part.id);
            let mirrorGlancing = false;
            if (part.kind === 'mirror_shield' && !part.destroyed) {
              const bypassesMirror =
                b.piercesShields ||
                b.blastRadius > 0 ||
                (b.bounceStacks ?? 0) > 0 ||
                b.element !== null;
              if (!bypassesMirror) {
                mirrorGlancing = true;
                part.deflectFlash = 0.18;
                this.audio.playShieldDeflect();
                this.spawnSparks(b.x, b.y, '#fde047', 5);
                if (this.mirrorDeflectToastCooldown <= 0) {
                  this.mirrorDeflectToastCooldown = 0.85;
                  this.spawnFloatingText(b.x, b.y - 14, 'DEFLECT!', '#fde047', 0.96, 1);
                }
              }
            }
            const redlineMult = this.getRedlineFlakMult(b.manufacturer, py);
            const meridianMult = this.registerMeridianHit(
              b.source,
              b.manufacturer,
              part.id,
              b.critTier
            );
            const rawDmg = Math.round(b.damage * b.vaultBreakerMult * redlineMult * meridianMult);
            const dmg = mirrorGlancing ? Math.max(1, Math.round(rawDmg * 0.25)) : rawDmg;
            this.hitBossPart(
              part,
              dmg,
              b.critTier,
              b.x,
              b.y,
              b.element,
              b.source,
              false,
              b.piercesShields
            );
            if (b.blastRadius > 0) {
              const ratio = b.source === 'hero' ? this.getHeroBlastRatio() * 0.72 : 0.45;
              const allowCaldera = b.source === 'hero' && b.manufacturer === 'caldera';
              this.triggerBlastAoE(
                b.x,
                b.y,
                b.blastRadius,
                Math.round(dmg * ratio),
                -1,
                b.element,
                allowCaldera
              );
            }
            if (b.legendaryHook === 'crit_split_3' && b.critTier >= 1) {
              this.spawnCritSplitBolts(b.x, b.y, b.damage * 0.55, part.id, b.element, b.manufacturer);
            }
            hitBoss = true;
            if (b.pierceLeft > 0) {
              b.pierceLeft -= 1;
              if (b.legendaryHook === 'rail_hyper_overcharge') {
                b.damage = Math.round(b.damage * 1.25);
                b.critTier = b.critTier === 0 ? 1 : 2;
              }
            } else {
              consumed = true;
              break;
            }
          }
        }
        // Fallback hull hit if inside main boss chassis
        if (
          !hitBoss &&
          !consumed &&
          !b.hitIds.has(this.boss.id) &&
          b.x >= this.boss.x - this.boss.w / 2 &&
          b.x <= this.boss.x + this.boss.w / 2 &&
          b.y >= this.boss.y - this.boss.h / 2 &&
          b.y <= this.boss.y + this.boss.h / 2
        ) {
          b.hitIds.add(this.boss.id);
          const redlineMult = this.getRedlineFlakMult(b.manufacturer, this.boss.y);
          const meridianMult = this.registerMeridianHit(
            b.source,
            b.manufacturer,
            this.boss.id,
            b.critTier
          );
          const dmg = Math.round(b.damage * b.vaultBreakerMult * 0.65 * redlineMult * meridianMult);
          this.damageBossHull(
            dmg,
            b.critTier,
            b.x,
            b.y,
            b.element,
            b.source,
            false,
            b.piercesShields
          );
          if (b.blastRadius > 0) {
            const ratio = b.source === 'hero' ? this.getHeroBlastRatio() * 0.8 : 0.5;
            const allowCaldera = b.source === 'hero' && b.manufacturer === 'caldera';
            this.triggerBlastAoE(
              b.x,
              b.y,
              b.blastRadius,
              Math.round(dmg * ratio),
              -1,
              b.element,
              allowCaldera
            );
          }
          consumed = true;
        }
      }
      if (consumed) {
        this.releaseBulletAt(i);
        continue;
      }

      // 6. Enemies (deferred sweep for array safety)
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const e = this.enemies[ei];
        if (!e || e.dead || e.hp <= 0 || b.hitIds.has(e.id)) continue;
        const dx = b.x - e.x;
        const dy = b.y - e.y;
        const hitR = e.radius + 7;
        if (dx * dx + dy * dy <= hitR * hitR) {
          b.hitIds.add(e.id);
          const isHeavy =
            e.kind === 'mini_boss' ||
            e.kind === 'barrier_bruiser' ||
            e.kind === 'vault_guardian_mech';
          const redlineMult = this.getRedlineFlakMult(b.manufacturer, e.y);
          const meridianMult = this.registerMeridianHit(b.source, b.manufacturer, e.id, b.critTier);
          const allowCaldera = b.source === 'hero' && b.manufacturer === 'caldera';
          const execMult =
            this.hasAugment('executioner_protocol') && e.hp / Math.max(1, e.maxHp) < 0.35
              ? 1.45
              : 1;
          const finalDmg = Math.round(
            b.damage *
              (isHeavy ? b.vaultBreakerMult : 1) *
              redlineMult *
              meridianMult *
              execMult
          );
          const killedMini = this.hitEnemy(
            e,
            finalDmg,
            b.critTier,
            b.x,
            b.y,
            b.source,
            b.knockback,
            b.piercesShields,
            b.element,
            false,
            allowCaldera
          );
          if (killedMini) triggerMiniBossDraft = true;

          // Chromatic Instability (20% random 2nd element) & Prismatic Core (35% on primed targets)
          if (b.source === 'hero' && !e.dead && e.hp > 0) {
            const hasExistingStatus = Boolean(
              e.status && this.getActiveElements(e.status).length > 0
            );
            const triggerChromatic =
              this.hasAugment('chromatic_instability') && Math.random() < 0.2;
            const triggerPrismatic =
              this.hasRelic('prismatic_core') && hasExistingStatus && Math.random() < 0.55;
            if (triggerChromatic || triggerPrismatic) {
              const bonusEl = this.pickOtherElement(b.element);
              if (
                this.applyElementalStatus(
                  e,
                  bonusEl,
                  finalDmg * 0.75,
                  'hero',
                  b.critTier >= 1,
                  this.getStatusPotencyMult('hero'),
                  false,
                  1
                )
              ) {
                triggerMiniBossDraft = true;
              }
            }
          }

          // Crit-Chain Injector: Overcrits splash Hero element status to 2 nearby foes (120px)
          if (
            b.source === 'hero' &&
            b.critTier === 2 &&
            this.hasAugment('crit_chain_injector') &&
            this.weapon.element
          ) {
            const splashEl = this.weapon.element;
            const nearby: Enemy[] = [];
            for (let oi = 0; oi < this.enemies.length && nearby.length < 2; oi++) {
              const o = this.enemies[oi];
              if (!o.dead && o.hp > 0 && o.id !== e.id) {
                const dx = o.x - e.x;
                const dy = o.y - e.y;
                if (dx * dx + dy * dy <= 14400) nearby.push(o);
              }
            }
            for (const o of nearby) {
              this.pushZap({
                x1: e.x,
                y1: e.y,
                x2: o.x,
                y2: o.y,
                color: ELEMENT_META[splashEl].color,
                width: 2.2,
                life: 0.16,
                maxLife: 0.16,
              });
              if (
                this.applyElementalStatus(
                  o,
                  splashEl,
                  finalDmg * 0.85,
                  'hero',
                  false,
                  this.getStatusPotencyMult('hero'),
                  false,
                  1
                )
              ) {
                triggerMiniBossDraft = true;
              }
            }
          }

          if (b.blastRadius > 0 || b.volatileSplash) {
            const effRadius = b.blastRadius > 0 ? b.blastRadius : 48;
            const ratio = b.volatileSplash
              ? 0.35
              : b.source === 'hero'
                ? this.getHeroBlastRatio()
                : 0.62;
            if (
              this.triggerBlastAoE(
                b.x,
                b.y,
                effRadius,
                Math.round(finalDmg * ratio),
                e.id,
                b.element,
                allowCaldera
              )
            ) {
              triggerMiniBossDraft = true;
            }
          }
          if (b.chainCount && b.chainCount > 0) {
            if (
              this.triggerArcChain(
                e.x,
                e.y,
                finalDmg,
                b.critTier,
                b.chainCount,
                e.id,
                -1,
                b.legendaryHook === 'arc_overload_burst',
                b.element
              )
            ) {
              triggerMiniBossDraft = true;
            }
          }
          if (b.legendaryHook === 'crit_split_3' && b.critTier >= 1) {
            this.spawnCritSplitBolts(b.x, b.y, finalDmg * 0.55, e.id, b.element, b.manufacturer);
          } else if (b.legendaryHook === 'gyro_cluster_mini') {
            this.spawnGyroClusterRockets(b.x, b.y, finalDmg * 0.45, e.id, b.element, b.manufacturer);
          }

          if (b.pierceLeft > 0) {
            b.pierceLeft -= 1;
            if (b.isRicochetVirus && !b.hasBouncedOrPierced) {
              b.hasBouncedOrPierced = true;
              b.damage = Math.round(b.damage / 0.9);
            }
            if (b.legendaryHook === 'rail_hyper_overcharge') {
              b.damage = Math.round(b.damage * 1.25);
              b.critTier = b.critTier === 0 ? 1 : 2;
            }
          } else {
            consumed = true;
            break;
          }
        }
      }

      if (consumed) {
        this.releaseBulletAt(i);
      }
    }

    // Safe single-pass sweeps
    this.compactInPlace(this.enemies, (e) => {
      if (e.dead) {
        this.trooperDmgBuffer.delete(e.id);
        this.heroDmgBuffer.delete(e.id);
        return false;
      }
      return true;
    });
    this.compactInPlace(this.crates, (c) => {
      if (c.broken) {
        this.trooperDmgBuffer.delete(c.id);
        this.heroDmgBuffer.delete(c.id);
        return false;
      }
      return true;
    });
    this.compactInPlace(this.barrels, (bar) => !bar.detonated);
    this.compactInPlace(this.barriers, (bar) => !bar.broken);

    if (triggerMiniBossDraft && this.state === 'playing') {
      this.openSynthTerminalDraft('MINI-BOSS DEFEATED // SYNTH-TERMINAL', 'elite');
    }
  }

  private spawnSplitDisc(src: Bullet): void {
    const nb = this.acquireBullet();
    if (!nb) return;
    nb.source = 'hero';
    nb.archetype = 'ricochet_disc';
    nb.rarity = src.rarity;
    nb.element = src.element;
    nb.manufacturer = src.manufacturer;
    nb.bounceStacks = src.bounceStacks ?? 0;
    nb.x = src.x;
    nb.y = src.y;
    nb.vx = src.vx * 1.15;
    nb.vy = src.vy * 0.78;
    nb.damage = Math.max(1, Math.round(src.damage * 0.8));
    nb.critTier = src.critTier;
    nb.pierceLeft = Math.max(0, src.pierceLeft);
    nb.piercesShields = src.piercesShields;
    nb.blastRadius = src.blastRadius;
    nb.gateFlipMult = src.gateFlipMult;
    nb.vaultBreakerMult = src.vaultBreakerMult;
    nb.knockback = 0;
    nb.color = '#ff2bd6';
    nb.width = src.width * 0.92;
    nb.length = src.length;
    nb.life = 1.8;
    nb.legendaryHook = null;
    nb.bouncesLeft = Math.max(1, src.bouncesLeft ?? 1);
    nb.hasSplit = true;
    nb.chainCount = 0;
  }

  private triggerArcChain(
    originX: number,
    originY: number,
    baseDmg: number,
    critTier: 0 | 1 | 2,
    chains: number,
    excludeEnemyId: number,
    excludeBarrelId: number,
    isHyperdrive: boolean,
    element: ElementId | null = null
  ): boolean {
    let curX = originX;
    let curY = originY;
    let remaining = chains;
    let bonusUsed = 0;
    let killedMini = false;
    const hitEnemies = new Set<number>();
    const hitBarrels = new Set<number>();
    if (excludeEnemyId >= 0) hitEnemies.add(excludeEnemyId);
    if (excludeBarrelId >= 0) hitBarrels.add(excludeBarrelId);

    const arcRange = 165;
    const arcColor =
      critTier === 2
        ? '#ff7b00'
        : critTier === 1
          ? '#fde047'
          : element
            ? ELEMENT_META[element].color
            : '#a855f7';

    while (remaining > 0) {
      remaining -= 1;
      let bestDist = arcRange;
      let bestEnemy: Enemy | null = null;
      let bestBarrel: ExplosiveBarrel | null = null;

      for (const e of this.enemies) {
        if (e.dead || e.hp <= 0 || hitEnemies.has(e.id)) continue;
        const d = Math.hypot(e.x - curX, e.y - curY);
        if (d < bestDist) {
          bestDist = d;
          bestEnemy = e;
          bestBarrel = null;
        }
      }
      for (const bar of this.barrels) {
        if (bar.detonated || hitBarrels.has(bar.id)) continue;
        const d = Math.hypot(bar.x - curX, bar.y - curY);
        if (d < bestDist) {
          bestDist = d;
          bestBarrel = bar;
          bestEnemy = null;
        }
      }

      if (!bestEnemy && !bestBarrel) break;

      if (bestBarrel) {
        hitBarrels.add(bestBarrel.id);
        this.zaps.push({
          x1: curX,
          y1: curY,
          x2: bestBarrel.x,
          y2: bestBarrel.y,
          color: '#00f0ff',
          width: 2.8,
          life: 0.16,
          maxLife: 0.16,
        });
        bestBarrel.hp -= Math.max(1, Math.round(baseDmg * 0.85));
        bestBarrel.hitFlash = 0.08;
        this.spawnSparks(bestBarrel.x, bestBarrel.y, '#00f0ff', 4);
        curX = bestBarrel.x;
        curY = bestBarrel.y;
        if (bestBarrel.hp <= 0 && this.detonateBarrel(bestBarrel)) {
          killedMini = true;
        }
      } else if (bestEnemy) {
        hitEnemies.add(bestEnemy.id);
        this.zaps.push({
          x1: curX,
          y1: curY,
          x2: bestEnemy.x,
          y2: bestEnemy.y,
          color: arcColor,
          width: critTier >= 1 ? 3.2 : 2.5,
          life: 0.17,
          maxLife: 0.17,
        });
        const chainDmg = Math.max(1, Math.round(baseDmg * 0.68));
        const wasAlive = bestEnemy.hp > 0 && !bestEnemy.dead;
        if (
          this.hitEnemy(
            bestEnemy,
            chainDmg,
            critTier,
            bestEnemy.x,
            bestEnemy.y,
            'hero',
            0,
            false,
            element,
            false,
            false
          )
        ) {
          killedMini = true;
        }
        curX = bestEnemy.x;
        curY = bestEnemy.y;
        this.spawnSparks(curX, curY, '#00f0ff', 4);

        // Legendary Tesla Hyperdrive: chained kills emit a voltaic shockwave & extend chain!
        if (isHyperdrive && wasAlive && (bestEnemy.dead || bestEnemy.hp <= 0)) {
          this.rings.push({
            x: curX,
            y: curY,
            radius: 10,
            maxRadius: 105,
            color: '#00f0ff',
            life: 0.24,
            maxLife: 0.24,
            lineWidth: 3,
          });
          if (
            this.triggerBlastAoE(
              curX,
              curY,
              105,
              Math.round(baseDmg * 0.55),
              bestEnemy.id,
              element,
              false
            )
          ) {
            killedMini = true;
          }
          if (bonusUsed < 2) {
            bonusUsed += 1;
            remaining += 1;
          }
        }
      }
    }

    return killedMini;
  }

  private spawnCritSplitBolts(
    x: number,
    y: number,
    dmg: number,
    ignoreId: number,
    element: ElementId | null = null,
    manufacturer?: ManufacturerId
  ): void {
    const angles = [-0.45, 0, 0.45];
    for (const a of angles) {
      const b = this.acquireBullet();
      if (!b) break;
      b.source = 'hero';
      b.archetype = 'pulse_repeater';
      b.rarity = 'legendary';
      b.element = element;
      b.manufacturer = manufacturer;
      b.bounceStacks = 0;
      b.x = x;
      b.y = y;
      b.vx = Math.sin(a) * 760;
      b.vy = -Math.cos(a) * 760;
      b.damage = Math.max(4, Math.round(dmg));
      b.critTier = 1;
      b.pierceLeft = 0;
      b.piercesShields = false;
      b.blastRadius = 0;
      b.gateFlipMult = 1;
      b.vaultBreakerMult = 1;
      b.knockback = 0;
      b.color = '#ff7b00';
      b.width = 3.2;
      b.length = 14;
      b.life = 0.55;
      b.hitIds.add(ignoreId);
      b.legendaryHook = null;
    }
  }

  private spawnGyroClusterRockets(
    x: number,
    y: number,
    dmg: number,
    ignoreId: number,
    element: ElementId | null = null,
    manufacturer?: ManufacturerId
  ): void {
    const candidates = this.enemies
      .filter((e) => !e.dead && e.hp > 0 && e.id !== ignoreId)
      .slice(0, 3);
    const angles = [-0.65, 0, 0.65];
    for (let i = 0; i < 3; i++) {
      const b = this.acquireBullet();
      if (!b) break;
      b.source = 'hero';
      b.archetype = 'gyro_rocket_pod';
      b.rarity = 'legendary';
      b.element = element;
      b.manufacturer = manufacturer;
      b.bounceStacks = 0;
      b.x = x;
      b.y = y;
      b.vx = Math.sin(angles[i]) * 520;
      b.vy = -Math.cos(angles[i]) * 520;
      b.damage = Math.max(5, Math.round(dmg));
      b.critTier = 1;
      b.pierceLeft = 0;
      b.piercesShields = false;
      b.blastRadius = 32;
      b.gateFlipMult = 1;
      b.vaultBreakerMult = 1.2;
      b.knockback = 0;
      b.color = '#fb923c';
      b.width = 4.2;
      b.length = 12;
      b.life = 0.7;
      b.hitIds.add(ignoreId);
      b.legendaryHook = null;
      if (candidates[i]) b.homingTargetId = candidates[i].id;
    }
  }

  // ==================== DAMAGE APPLICATION ====================

  private recordDamage(dmg: number, critTier: 0 | 1 | 2): void {
    this.stats.totalDamage += dmg;
    if (critTier >= 1 && dmg > this.stats.highestCrit) {
      this.stats.highestCrit = dmg;
    }
    if (critTier === 2) {
      this.stats.overcritCount += 1;
    }
  }

  // ==================== ELEMENTAL STATUS & COMBO ENGINE (P3-1 / P3-3) ====================

  private ensureEnemyStatus(e: Enemy): EnemyStatusState {
    if (!e.status) {
      e.status = createEmptyEnemyStatus();
    }
    return e.status;
  }

  private ensureBossStatus(boss: SectorBoss): EnemyStatusState {
    if (!boss.status) {
      boss.status = createEmptyEnemyStatus();
    }
    return boss.status;
  }

  private registerRecentElement(status: EnemyStatusState, el: ElementId): void {
    const idx = status.recentElements.indexOf(el);
    if (idx !== -1) {
      status.recentElements.splice(idx, 1);
    }
    status.recentElements.unshift(el);
    if (status.recentElements.length > 4) {
      status.recentElements.length = 4;
    }
  }

  private pruneRecentElements(status: EnemyStatusState): void {
    status.recentElements = status.recentElements.filter((el) => {
      if (el === 'cryo') return status.cryoTimer > 0;
      if (el === 'shock') return status.shockTimer > 0;
      if (el === 'plasma') return status.plasmaStacks > 0 && status.plasmaTimer > 0;
      if (el === 'corrosive') return status.corrosiveStacks > 0 && status.corrosiveTimer > 0;
      return false;
    });
  }

  private getActiveElements(status: EnemyStatusState): ElementId[] {
    const active: ElementId[] = [];
    if (status.cryoTimer > 0) active.push('cryo');
    if (status.shockTimer > 0) active.push('shock');
    if (status.plasmaStacks > 0 && status.plasmaTimer > 0) active.push('plasma');
    if (status.corrosiveStacks > 0 && status.corrosiveTimer > 0) active.push('corrosive');
    return active;
  }

  private getStatusPotencyMult(source: BulletSource): number {
    const faraday = source === 'hero' && this.weapon.manufacturer === 'faraday' ? 1.35 : 1.0;
    const modBonus = 1 + (this.mods.statusPotencyAdd ?? 0);
    const catalyst = this.hasRelic('elemental_catalyst') ? 1.75 : 1.0;
    return faraday * modBonus * catalyst;
  }

  private getComboBurstMult(): number {
    let mult = 1 + (this.mods.comboDamageAdd ?? 0);
    if (this.weapon.manufacturer === 'faraday') mult *= 1.2;
    return mult;
  }

  private getComboRadiusMult(): number {
    return this.hasRelic('elemental_catalyst') ? 1.5 : 1.0;
  }

  private triggerComboReactiveHooks(isCombo: boolean): void {
    if (isCombo && this.hasAugment('combo_overdrive') && this.comboOverdriveStacks < 10) {
      this.comboOverdriveStacks += 1;
    }
    if (this.hasAugment('shatter_shield_matrix') && this.shatterShieldIcd <= 0) {
      this.shatterShieldIcd = 1.2;
      const effMax = this.getEffectiveMaxShield();
      const gain = Math.max(1, Math.round(effMax * 0.12));
      this.heroShield = Math.min(effMax, this.heroShield + gain);
    }
  }

  private getExpectedComboRefDmg(hitDmg: number): number {
    return Math.max(hitDmg * 1.4, this.weapon.damage * this.weapon.fireRate * 0.35);
  }

  private getRedlineFlakMult(
    manufacturer: ManufacturerId | undefined,
    targetY: number
  ): number {
    if (manufacturer !== 'redline' || targetY <= 380) return 1;
    return 1 + 0.15 + 0.15 * Math.min(1, (targetY - 380) / 140);
  }

  private registerMeridianHit(
    source: BulletSource,
    manufacturer: ManufacturerId | undefined,
    targetId: number,
    critTier: 0 | 1 | 2
  ): number {
    if (source !== 'hero' || manufacturer !== 'meridian') return 1;
    if (this.meridianLockTargetId === targetId) {
      this.meridianLockStacks = Math.min(3, this.meridianLockStacks + 1);
    } else {
      this.meridianLockTargetId = targetId;
      this.meridianLockStacks = 1;
    }
    this.meridianLockTimer = 2.2;
    return critTier >= 1 ? 1 + this.meridianLockStacks * 0.1 : 1;
  }

  private blendHexColor(hexA: string, hexB: string, t: number): string {
    const parse = (hex: string): [number, number, number] | null => {
      const clean = hex.replace('#', '');
      if (clean.length !== 6) return null;
      const n = parseInt(clean, 16);
      if (Number.isNaN(n)) return null;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    const a = parse(hexA);
    const b = parse(hexB);
    if (!a || !b) return hexB;
    const clamped = Math.max(0, Math.min(1, t));
    const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
    const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
    const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
    return `#${((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1)}`;
  }

  private applyComboSplashDamage(
    other: Enemy,
    rawDmg: number,
    critTier: 0 | 1 | 2,
    color: string
  ): boolean {
    if (other.dead || other.hp <= 0) return false;
    let dmg = rawDmg;
    if (other.status) {
      if (other.status.corrosiveStacks > 0) {
        dmg = Math.round(
          dmg * (1 + other.status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
        );
      }
      if (critTier >= 1 && other.status.superconductVulnTimer > 0) {
        dmg = Math.round(dmg * (1 + (COMBO_CONFIG.superconduct.critDmgVulnAdd ?? 0.25)));
      }
    }
    if (other.shieldHp > 0) {
      const absorbed = Math.min(other.shieldHp, dmg);
      other.shieldHp -= absorbed;
      const overflow = dmg - absorbed;
      if (overflow > 0) other.hp -= overflow;
    } else {
      other.hp -= dmg;
    }
    other.hitFlash = 0.1;
    this.recordDamage(dmg, critTier);
    this.spawnDamageNumber(other.x, other.y - 10, dmg, critTier, color);
    if (other.hp <= 0) {
      return this.killEnemy(other);
    }
    return false;
  }

  private applyDirectComboDamageToBoss(
    boss: SectorBoss,
    rawDmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    color: string
  ): void {
    if (boss.defeated || boss.hp <= 0) return;
    let dmg = rawDmg;
    if (boss.status) {
      if (boss.status.corrosiveStacks > 0) {
        dmg = Math.round(
          dmg * (1 + boss.status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
        );
      }
      if (critTier >= 1 && boss.status.superconductVulnTimer > 0) {
        dmg = Math.round(dmg * (1 + (COMBO_CONFIG.superconduct.critDmgVulnAdd ?? 0.25)));
      }
    }
    if (boss.shieldHp > 0) {
      const absorbed = Math.min(boss.shieldHp, dmg);
      boss.shieldHp -= absorbed;
      const overflow = dmg - absorbed;
      if (overflow > 0) boss.hp = Math.max(0, boss.hp - overflow);
    } else {
      boss.hp = Math.max(0, boss.hp - dmg);
    }
    boss.hitFlash = 0.1;
    this.recordDamage(dmg, critTier);
    this.spawnDamageNumber(hitX, hitY - 12, dmg, critTier, color, critTier === 2 ? 1.05 : 1);
    if (boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private applyElementalStatus(
    target: Enemy,
    element: ElementId,
    hitDmg: number,
    source: BulletSource,
    isCrit: boolean,
    potencyMult: number,
    fromCombo = false,
    extraStacks = 1
  ): boolean {
    if (target.dead || target.hp <= 0) return false;
    const status = this.ensureEnemyStatus(target);
    let killedMini = false;
    let skipBaseStatus = false;

    // 1. Check Signature Combo pairing against already-active elements
    if (!fromCombo && status.comboIcd <= 0) {
      const activeEls = this.getActiveElements(status);
      let matchedCombo: ComboId | null = null;
      for (let i = 0; i < activeEls.length; i++) {
        const pair = resolveComboPair(element, activeEls[i]);
        if (pair) {
          matchedCombo = pair;
          break;
        }
      }

      if (matchedCombo) {
        status.comboIcd = COMBO_TARGET_ICD;
        this.stats.combosTriggered += 1;
        this.stats.combosByType[matchedCombo] += 1;
        this.triggerComboReactiveHooks(true);
        this.audio.playComboStinger(matchedCombo);
        this.pushComboBurst(matchedCombo, target.x, target.y, Math.round(COMBO_VFX_PROFILES[matchedCombo].ringRadius * this.getComboRadiusMult()));

        const refDmg = this.getExpectedComboRefDmg(hitDmg);
        const comboMult = this.getComboBurstMult();
        const radiusMult = this.getComboRadiusMult();

        if (matchedCombo === 'superconduct') {
          const cfg = COMBO_CONFIG.superconduct;
          const radius = Math.round((cfg.radius ?? 96) * radiusMult);
          status.superconductVulnTimer = cfg.vulnDuration ?? 2.5;
          this.pushRing({
            x: target.x,
            y: target.y,
            radius: 10,
            maxRadius: radius,
            color: cfg.color,
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 3.5,
          });
          this.spawnFloatingText(target.x, target.y - 22, cfg.label, cfg.color, 1.3, 2);
          this.spawnSparks(target.x, target.y, cfg.color, 16);
          this.spawnSparks(target.x, target.y, '#00f0ff', 8);

          const burstDmg = Math.max(1, Math.round(refDmg * 1.2 * comboMult));
          const shredPct = cfg.shieldShredPct ?? 0.4;
          for (let i = 0; i < this.enemies.length; i++) {
            const other = this.enemies[i];
            if (!other || other.dead || other.hp <= 0) continue;
            if (Math.hypot(other.x - target.x, other.y - target.y) <= radius + other.radius) {
              if (other.shieldHp > 0) {
                other.shieldHp = Math.max(0, Math.floor(other.shieldHp * (1 - shredPct)));
              }
              if (this.applyComboSplashDamage(other, burstDmg, 1, cfg.color)) {
                killedMini = true;
              }
            }
          }
        } else if (matchedCombo === 'meltdown') {
          const cfg = COMBO_CONFIG.meltdown;
          const radius = Math.round((cfg.radius ?? 104) * radiusMult);
          const consumedStacks = status.plasmaStacks + status.corrosiveStacks;
          status.plasmaStacks = 0;
          status.plasmaTimer = 0;
          status.corrosiveStacks = 0;
          status.corrosiveTimer = 0;
          this.pruneRecentElements(status);
          skipBaseStatus = true;

          this.rings.push({
            x: target.x,
            y: target.y,
            radius: 12,
            maxRadius: radius,
            color: cfg.color,
            life: 0.38,
            maxLife: 0.38,
            lineWidth: 4,
          });
          this.spawnFloatingText(target.x, target.y - 22, cfg.label, cfg.color, 1.34, 2);
          this.spawnSparks(target.x, target.y, cfg.color, 18);
          this.spawnSparks(target.x, target.y, '#ff5e3a', 10);

          const aoeDmg = Math.max(
            1,
            Math.round(refDmg * 1.5 * (1 + consumedStacks * 0.12) * comboMult)
          );
          for (let i = 0; i < this.enemies.length; i++) {
            const other = this.enemies[i];
            if (!other || other.dead || other.hp <= 0) continue;
            if (Math.hypot(other.x - target.x, other.y - target.y) <= radius + other.radius) {
              if (this.applyComboSplashDamage(other, aoeDmg, 1, cfg.color)) {
                killedMini = true;
              }
            }
          }

          if (this.acidPools.length >= 6) this.acidPools.shift();
          this.acidPools.push({
            id: this.nextEntityId++,
            x: target.x,
            y: target.y,
            radius: cfg.poolRadius ?? 74,
            life: cfg.poolDuration ?? 2.2,
            maxLife: cfg.poolDuration ?? 2.2,
            tickTimer: 0.2,
            dpsRef: refDmg * 0.45,
          });
        } else if (matchedCombo === 'thermal_shatter') {
          const cfg = COMBO_CONFIG.thermal_shatter;
          const comboRadMult = this.getComboRadiusMult();
          this.pushRing({
            x: target.x,
            y: target.y,
            radius: 10,
            maxRadius: (cfg.radius ?? 64) * comboRadMult,
            color: cfg.color,
            life: 0.32,
            maxLife: 0.32,
            lineWidth: 3.5,
          });
          this.spawnFloatingText(target.x, target.y - 24, cfg.label, cfg.color, 1.34, 2);
          this.spawnSparks(target.x, target.y, cfg.color, 14);
          this.spawnSparks(target.x, target.y, '#38e8ff', 10);
          if (this.minorShakeCooldown <= 0) {
            this.minorShakeCooldown = 0.18;
            this.addShake(3.2, 0.12);
          }

          const burstDmg = Math.max(1, Math.round(refDmg * 1.8 * comboMult));
          if (this.applyComboSplashDamage(target, burstDmg, 2, cfg.color)) {
            killedMini = true;
          }
          if (!target.dead && target.kind !== 'mini_boss' && target.kind !== 'loot_speeder') {
            target.y = Math.max(40, target.y - (cfg.knockbackPx ?? 38));
            target.knockbackTimer = 0.25;
            if (target.engaged && target.y < PLAYER_Y - 46) {
              target.engaged = false;
            }
          }
        } else if (matchedCombo === 'acid_arc') {
          const cfg = COMBO_CONFIG.acid_arc;
          const comboRadMult = this.getComboRadiusMult();
          const jumpRange = (cfg.chainRange ?? 165) * comboRadMult;
          const maxJumps = cfg.chainTargets ?? 4;
          const spreadStacks = cfg.corrosiveStacksSpread ?? 2;

          this.pushRing({
            x: target.x,
            y: target.y,
            radius: 10,
            maxRadius: 72 * comboRadMult,
            color: cfg.color,
            life: 0.3,
            maxLife: 0.3,
            lineWidth: 3,
          });
          this.spawnFloatingText(target.x, target.y - 22, cfg.label, cfg.color, 1.3, 2);
          this.spawnSparks(target.x, target.y, cfg.color, 14);

          const arcDmg = Math.max(1, Math.round(refDmg * 0.95 * comboMult));
          if (this.applyComboSplashDamage(target, arcDmg, 1, cfg.color)) {
            killedMini = true;
          } else if (!target.dead && target.hp > 0) {
            if (
              this.applyElementalStatus(
                target,
                'corrosive',
                refDmg * 0.4,
                source,
                false,
                potencyMult,
                true,
                spreadStacks
              )
            ) {
              killedMini = true;
            }
          }

          let curX = target.x;
          let curY = target.y;
          const visited = new Set<number>([target.id]);
          const hitBarrels = new Set<number>();

          for (let j = 0; j < maxJumps; j++) {
            // Detonate adjacent un-detonated barrels within chain range
            for (const bar of this.barrels) {
              if (bar.detonated || hitBarrels.has(bar.id)) continue;
              if (Math.hypot(bar.x - curX, bar.y - curY) <= jumpRange) {
                hitBarrels.add(bar.id);
                this.zaps.push({
                  x1: curX,
                  y1: curY,
                  x2: bar.x,
                  y2: bar.y,
                  color: cfg.color,
                  width: 3,
                  life: 0.2,
                  maxLife: 0.2,
                });
                if (this.detonateBarrel(bar)) killedMini = true;
              }
            }

            let bestDist = jumpRange;
            let nextEnemy: Enemy | null = null;
            for (const other of this.enemies) {
              if (other.dead || other.hp <= 0 || visited.has(other.id)) continue;
              const d = Math.hypot(other.x - curX, other.y - curY);
              if (d <= bestDist) {
                bestDist = d;
                nextEnemy = other;
              }
            }
            if (!nextEnemy) break;

            visited.add(nextEnemy.id);
            this.zaps.push({
              x1: curX,
              y1: curY,
              x2: nextEnemy.x,
              y2: nextEnemy.y,
              color: cfg.color,
              width: 3.2,
              life: 0.2,
              maxLife: 0.2,
            });
            this.spawnSparks(nextEnemy.x, nextEnemy.y, cfg.color, 6);
            curX = nextEnemy.x;
            curY = nextEnemy.y;

            if (this.applyComboSplashDamage(nextEnemy, arcDmg, 1, cfg.color)) {
              killedMini = true;
            } else if (!nextEnemy.dead && nextEnemy.hp > 0) {
              if (
                this.applyElementalStatus(
                  nextEnemy,
                  'corrosive',
                  refDmg * 0.4,
                  source,
                  false,
                  potencyMult,
                  true,
                  spreadStacks
                )
              ) {
                killedMini = true;
              }
            }
          }
        }
      }
    }

    if (skipBaseStatus || target.dead || target.hp <= 0) {
      return killedMini;
    }

    // 2. Apply base elemental status (unpaired elements coexist cleanly)
    if (element === 'cryo') {
      const cfg = ELEMENT_STATUS_CONFIG.cryo;
      status.cryoTimer = Math.max(status.cryoTimer, cfg.duration * potencyMult);
      if (source === 'hero' && isCrit && status.brittleIcd <= 0) {
        status.brittleIcd = cfg.brittleIcd;
        const shatterDmg = Math.max(1, Math.round(hitDmg * cfg.brittleShatterDmgRatio));
        this.rings.push({
          x: target.x,
          y: target.y,
          radius: 8,
          maxRadius: cfg.brittleRadius,
          color: ELEMENT_META.cryo.color,
          life: 0.24,
          maxLife: 0.24,
          lineWidth: 2.5,
        });
        this.spawnFloatingText(target.x, target.y - 16, 'SHATTER!', ELEMENT_META.cryo.color, 1.0, 1);
        this.spawnSparks(target.x, target.y, ELEMENT_META.cryo.glowColor, 10);
        this.audio.playElementProc('cryo');
        this.triggerComboReactiveHooks(false);
        for (let i = 0; i < this.enemies.length; i++) {
          const other = this.enemies[i];
          if (!other || other.dead || other.hp <= 0) continue;
          if (Math.hypot(other.x - target.x, other.y - target.y) <= cfg.brittleRadius + other.radius) {
            if (this.applyComboSplashDamage(other, shatterDmg, 0, ELEMENT_META.cryo.color)) {
              killedMini = true;
            }
          }
        }
      }
    } else if (element === 'shock') {
      const cfg = ELEMENT_STATUS_CONFIG.shock;
      status.shockTimer = Math.max(status.shockTimer, cfg.duration * potencyMult);
      if (!fromCombo && status.shockChainIcd <= 0) {
        status.shockChainIcd = cfg.chainIcd;
        const chainDmg = Math.max(1, Math.round(hitDmg * cfg.chainDmgRatio * potencyMult));
        const nearby = this.enemies
          .filter(
            (other) =>
              !other.dead &&
              other.hp > 0 &&
              other.id !== target.id &&
              Math.hypot(other.x - target.x, other.y - target.y) <= cfg.chainRadius
          )
          .sort(
            (a, b) =>
              Math.hypot(a.x - target.x, a.y - target.y) -
              Math.hypot(b.x - target.x, b.y - target.y)
          )
          .slice(0, cfg.chainMaxTargets);

        if (nearby.length > 0) {
          this.audio.playElementProc('shock');
          for (const other of nearby) {
            this.pushZap({
              x1: target.x,
              y1: target.y,
              x2: other.x,
              y2: other.y,
              color: ELEMENT_META.shock.color,
              width: 2.2,
              life: 0.14,
              maxLife: 0.14,
            });
            if (
              this.hitEnemy(
                other,
                chainDmg,
                0,
                other.x,
                other.y,
                source,
                0,
                false,
                'shock',
                true,
                false
              )
            ) {
              killedMini = true;
            }
          }
        }
      }
    } else if (element === 'plasma') {
      const cfg = ELEMENT_STATUS_CONFIG.plasma;
      const maxStacks = cfg.maxStacks + (this.hasRelic('elemental_catalyst') ? 2 : 0);
      status.plasmaStacks = Math.min(maxStacks, status.plasmaStacks + extraStacks);
      status.plasmaTimer = Math.max(status.plasmaTimer, cfg.duration * potencyMult);
      status.plasmaRefDmg = Math.max(status.plasmaRefDmg * 0.7, hitDmg * potencyMult);
    } else if (element === 'corrosive') {
      const cfg = ELEMENT_STATUS_CONFIG.corrosive;
      const maxStacks = cfg.maxStacks + (this.hasRelic('elemental_catalyst') ? 2 : 0);
      status.corrosiveStacks = Math.min(maxStacks, status.corrosiveStacks + extraStacks);
      status.corrosiveTimer = Math.max(status.corrosiveTimer, cfg.duration * potencyMult);
    }

    this.registerRecentElement(status, element);
    return killedMini;
  }

  private applyElementToBoss(
    boss: SectorBoss,
    element: ElementId,
    hitDmg: number,
    hitX: number,
    hitY: number,
    isCrit: boolean,
    potencyMult: number,
    fromCombo = false,
    extraStacks = 1
  ): void {
    if (boss.defeated || boss.hp <= 0) return;
    const status = this.ensureBossStatus(boss);
    let skipBaseStatus = false;

    if (!fromCombo && status.comboIcd <= 0) {
      const activeEls = this.getActiveElements(status);
      let matchedCombo: ComboId | null = null;
      for (let i = 0; i < activeEls.length; i++) {
        const pair = resolveComboPair(element, activeEls[i]);
        if (pair) {
          matchedCombo = pair;
          break;
        }
      }

      if (matchedCombo) {
        status.comboIcd = COMBO_TARGET_ICD;
        this.stats.combosTriggered += 1;
        this.stats.combosByType[matchedCombo] += 1;
        this.triggerComboReactiveHooks(true);
        this.audio.playComboStinger(matchedCombo);
        this.pushComboBurst(matchedCombo, boss.x, boss.y, Math.round(COMBO_VFX_PROFILES[matchedCombo].ringRadius * this.getComboRadiusMult()));

        const refDmg = this.getExpectedComboRefDmg(hitDmg);
        const comboScale = this.getComboBurstMult() * COMBO_BOSS_HULL_SCALE;

        if (matchedCombo === 'superconduct') {
          const cfg = COMBO_CONFIG.superconduct;
          status.superconductVulnTimer = cfg.vulnDuration ?? 2.5;
          if (boss.shieldHp > 0) {
            boss.shieldHp = Math.max(
              0,
              Math.floor(boss.shieldHp * (1 - (cfg.shieldShredPct ?? 0.4)))
            );
          }
          const burstDmg = Math.max(1, Math.round(refDmg * 1.2 * comboScale));
          this.rings.push({
            x: hitX,
            y: hitY,
            radius: 12,
            maxRadius: cfg.radius ?? 96,
            color: cfg.color,
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 3.5,
          });
          this.spawnFloatingText(hitX, hitY - 24, cfg.label, cfg.color, 1.32, 2);
          this.spawnSparks(hitX, hitY, cfg.color, 16);
          this.applyDirectComboDamageToBoss(boss, burstDmg, 1, hitX, hitY, cfg.color);
        } else if (matchedCombo === 'meltdown') {
          const cfg = COMBO_CONFIG.meltdown;
          const consumedStacks = status.plasmaStacks + status.corrosiveStacks;
          status.plasmaStacks = 0;
          status.plasmaTimer = 0;
          status.corrosiveStacks = 0;
          status.corrosiveTimer = 0;
          this.pruneRecentElements(status);
          skipBaseStatus = true;

          const burstDmg = Math.max(
            1,
            Math.round(refDmg * 1.5 * (1 + consumedStacks * 0.12) * comboScale)
          );
          this.rings.push({
            x: hitX,
            y: hitY,
            radius: 12,
            maxRadius: cfg.radius ?? 104,
            color: cfg.color,
            life: 0.38,
            maxLife: 0.38,
            lineWidth: 4,
          });
          this.spawnFloatingText(hitX, hitY - 24, cfg.label, cfg.color, 1.34, 2);
          this.spawnSparks(hitX, hitY, cfg.color, 18);
          this.applyDirectComboDamageToBoss(boss, burstDmg, 1, hitX, hitY, cfg.color);

          if (this.acidPools.length >= 6) this.acidPools.shift();
          this.acidPools.push({
            id: this.nextEntityId++,
            x: hitX,
            y: hitY,
            radius: cfg.poolRadius ?? 74,
            life: cfg.poolDuration ?? 2.2,
            maxLife: cfg.poolDuration ?? 2.2,
            tickTimer: 0.2,
            dpsRef: refDmg * 0.45,
          });
        } else if (matchedCombo === 'thermal_shatter') {
          const cfg = COMBO_CONFIG.thermal_shatter;
          const comboRadMult = this.getComboRadiusMult();
          const burstDmg = Math.max(1, Math.round(refDmg * 1.8 * comboScale));
          this.pushRing({
            x: hitX,
            y: hitY,
            radius: 12,
            maxRadius: (cfg.radius ?? 64) * comboRadMult,
            color: cfg.color,
            life: 0.32,
            maxLife: 0.32,
            lineWidth: 3.5,
          });
          this.spawnFloatingText(hitX, hitY - 24, cfg.label, cfg.color, 1.36, 2);
          this.spawnSparks(hitX, hitY, cfg.color, 14);
          if (this.minorShakeCooldown <= 0) {
            this.minorShakeCooldown = 0.18;
            this.addShake(3.2, 0.12);
          }
          this.applyDirectComboDamageToBoss(boss, burstDmg, 2, hitX, hitY, cfg.color);
        } else if (matchedCombo === 'acid_arc') {
          const cfg = COMBO_CONFIG.acid_arc;
          const comboRadMult = this.getComboRadiusMult();
          const burstDmg = Math.max(1, Math.round(refDmg * 0.95 * comboScale));
          this.pushRing({
            x: hitX,
            y: hitY,
            radius: 10,
            maxRadius: 72 * comboRadMult,
            color: cfg.color,
            life: 0.3,
            maxLife: 0.3,
            lineWidth: 3,
          });
          this.spawnFloatingText(hitX, hitY - 24, cfg.label, cfg.color, 1.3, 2);
          this.spawnSparks(hitX, hitY, cfg.color, 14);
          this.applyDirectComboDamageToBoss(boss, burstDmg, 1, hitX, hitY, cfg.color);

          // Chain emerald arcs onto nearby escort enemies
          const jumpRange = (cfg.chainRange ?? 165) * comboRadMult;
          const maxJumps = cfg.chainTargets ?? 4;
          const spreadStacks = cfg.corrosiveStacksSpread ?? 2;
          const enemyArcDmg = Math.max(1, Math.round(refDmg * 0.95 * this.getComboBurstMult()));
          let curX = hitX;
          let curY = hitY;
          const visited = new Set<number>();
          for (let j = 0; j < maxJumps; j++) {
            let bestDist = jumpRange;
            let nextEnemy: Enemy | null = null;
            for (const other of this.enemies) {
              if (other.dead || other.hp <= 0 || visited.has(other.id)) continue;
              const d = Math.hypot(other.x - curX, other.y - curY);
              if (d <= bestDist) {
                bestDist = d;
                nextEnemy = other;
              }
            }
            if (!nextEnemy) break;
            visited.add(nextEnemy.id);
            this.zaps.push({
              x1: curX,
              y1: curY,
              x2: nextEnemy.x,
              y2: nextEnemy.y,
              color: cfg.color,
              width: 3.2,
              life: 0.2,
              maxLife: 0.2,
            });
            curX = nextEnemy.x;
            curY = nextEnemy.y;
            this.applyComboSplashDamage(nextEnemy, enemyArcDmg, 1, cfg.color);
            if (!nextEnemy.dead && nextEnemy.hp > 0) {
              this.applyElementalStatus(
                nextEnemy,
                'corrosive',
                refDmg * 0.4,
                'hero',
                false,
                potencyMult,
                true,
                spreadStacks
              );
            }
          }
        }
      }
    }

    if (skipBaseStatus || boss.defeated || boss.hp <= 0) return;

    if (element === 'cryo') {
      const cfg = ELEMENT_STATUS_CONFIG.cryo;
      status.cryoTimer = Math.max(status.cryoTimer, cfg.duration * potencyMult);
      if (isCrit && status.brittleIcd <= 0) {
        status.brittleIcd = cfg.brittleIcd;
        const shatterDmg = Math.max(1, Math.round(hitDmg * cfg.brittleShatterDmgRatio * COMBO_BOSS_HULL_SCALE));
        this.rings.push({
          x: hitX,
          y: hitY,
          radius: 8,
          maxRadius: cfg.brittleRadius,
          color: ELEMENT_META.cryo.color,
          life: 0.24,
          maxLife: 0.24,
          lineWidth: 2.5,
        });
        this.spawnFloatingText(hitX, hitY - 16, 'SHATTER!', ELEMENT_META.cryo.color, 1.0, 1);
        this.audio.playElementProc('cryo');
        this.applyDirectComboDamageToBoss(boss, shatterDmg, 0, hitX, hitY, ELEMENT_META.cryo.color);
      }
    } else if (element === 'shock') {
      const cfg = ELEMENT_STATUS_CONFIG.shock;
      status.shockTimer = Math.max(status.shockTimer, cfg.duration * potencyMult);
      if (!fromCombo && status.shockChainIcd <= 0) {
        status.shockChainIcd = cfg.chainIcd;
        const chainDmg = Math.max(1, Math.round(hitDmg * cfg.chainDmgRatio * potencyMult));
        const nearby = this.enemies
          .filter(
            (other) =>
              !other.dead &&
              other.hp > 0 &&
              Math.hypot(other.x - hitX, other.y - hitY) <= cfg.chainRadius + 45
          )
          .slice(0, cfg.chainMaxTargets);
        if (nearby.length > 0) {
          this.audio.playElementProc('shock');
          for (const other of nearby) {
            this.zaps.push({
              x1: hitX,
              y1: hitY,
              x2: other.x,
              y2: other.y,
              color: ELEMENT_META.shock.color,
              width: 2.2,
              life: 0.14,
              maxLife: 0.14,
            });
            this.hitEnemy(other, chainDmg, 0, other.x, other.y, 'hero', 0, false, 'shock', true, false);
          }
        }
      }
    } else if (element === 'plasma') {
      const cfg = ELEMENT_STATUS_CONFIG.plasma;
      status.plasmaStacks = Math.min(cfg.maxStacks, status.plasmaStacks + extraStacks);
      status.plasmaTimer = Math.max(status.plasmaTimer, cfg.duration * potencyMult);
      status.plasmaRefDmg = Math.max(status.plasmaRefDmg * 0.7, hitDmg * potencyMult);
    } else if (element === 'corrosive') {
      const cfg = ELEMENT_STATUS_CONFIG.corrosive;
      status.corrosiveStacks = Math.min(cfg.maxStacks, status.corrosiveStacks + extraStacks);
      status.corrosiveTimer = Math.max(status.corrosiveTimer, cfg.duration * potencyMult);
    }

    this.registerRecentElement(status, element);
  }

  private tickStatusTimers(status: EnemyStatusState, dt: number): void {
    if (status.cryoTimer > 0) status.cryoTimer = Math.max(0, status.cryoTimer - dt);
    if (status.brittleIcd > 0) status.brittleIcd = Math.max(0, status.brittleIcd - dt);
    if (status.shockTimer > 0) status.shockTimer = Math.max(0, status.shockTimer - dt);
    if (status.shockChainIcd > 0) status.shockChainIcd = Math.max(0, status.shockChainIcd - dt);
    if (status.comboIcd > 0) status.comboIcd = Math.max(0, status.comboIcd - dt);
    if (status.superconductVulnTimer > 0) {
      status.superconductVulnTimer = Math.max(0, status.superconductVulnTimer - dt);
    }
    if (status.plasmaTimer > 0) {
      status.plasmaTimer = Math.max(0, status.plasmaTimer - dt);
      if (status.plasmaTimer <= 0) {
        status.plasmaStacks = 0;
        status.plasmaRefDmg = 0;
      }
    }
    if (status.corrosiveTimer > 0) {
      status.corrosiveTimer = Math.max(0, status.corrosiveTimer - dt);
      if (status.corrosiveTimer <= 0) {
        status.corrosiveStacks = 0;
      }
    }
    this.pruneRecentElements(status);
  }

  private updateStatusEffects(dt: number): void {
    let triggerMiniBossDraft = false;

    // 1. Update enemy statuses & rolled-up Plasma Burn DoT
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e || e.dead || !e.status) continue;
      const st = e.status;
      this.tickStatusTimers(st, dt);

      if (st.plasmaStacks > 0 && st.plasmaTimer > 0 && e.hp > 0) {
        const corrMult = 1 + st.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack;
        const tickDmg =
          st.plasmaRefDmg *
          ELEMENT_STATUS_CONFIG.plasma.burnDpsRatio *
          st.plasmaStacks *
          dt *
          corrMult;
        e.hp -= tickDmg;
        st.burnAccumDmg += tickDmg;
        st.burnTickTimer -= dt;
        if (st.burnTickTimer <= 0) {
          st.burnTickTimer = ELEMENT_STATUS_CONFIG.plasma.dotRollupInterval;
          const shown = Math.round(st.burnAccumDmg);
          if (shown >= 1) {
            this.recordDamage(shown, 0);
            this.spawnDamageNumber(e.x, e.y - 12, shown, 0, ELEMENT_META.plasma.color, 0.84);
          }
          st.burnAccumDmg = 0;
        }
        if (e.hp <= 0) {
          const shown = Math.round(st.burnAccumDmg);
          if (shown >= 1) {
            this.recordDamage(shown, 0);
            this.spawnDamageNumber(e.x, e.y - 12, shown, 0, ELEMENT_META.plasma.color, 0.84);
            st.burnAccumDmg = 0;
          }
          if (this.killEnemy(e)) triggerMiniBossDraft = true;
        }
      }
    }

    // 2. Update Boss status & rolled-up Plasma Burn DoT
    const activeBoss = this.boss;
    if (activeBoss && !activeBoss.defeated && activeBoss.status) {
      const boss = activeBoss;
      const st = activeBoss.status;
      this.tickStatusTimers(st, dt);
      if (st.plasmaStacks > 0 && st.plasmaTimer > 0 && boss.hp > 0) {
        const corrMult = 1 + st.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack;
        const tickDmg =
          st.plasmaRefDmg *
          ELEMENT_STATUS_CONFIG.plasma.burnDpsRatio *
          st.plasmaStacks *
          dt *
          corrMult *
          COMBO_BOSS_HULL_SCALE;
        if (boss.shieldHp > 0) {
          const absorbed = Math.min(boss.shieldHp, tickDmg);
          boss.shieldHp -= absorbed;
          const overflow = tickDmg - absorbed;
          if (overflow > 0) boss.hp = Math.max(0, boss.hp - overflow);
        } else {
          boss.hp = Math.max(0, boss.hp - tickDmg);
        }
        st.burnAccumDmg += tickDmg;
        st.burnTickTimer -= dt;
        if (st.burnTickTimer <= 0) {
          st.burnTickTimer = ELEMENT_STATUS_CONFIG.plasma.dotRollupInterval;
          const shown = Math.round(st.burnAccumDmg);
          if (shown >= 1) {
            this.recordDamage(shown, 0);
            this.spawnDamageNumber(boss.x, boss.y - 10, shown, 0, ELEMENT_META.plasma.color, 0.9);
          }
          st.burnAccumDmg = 0;
        }
        if (boss.hp <= 0) {
          const shown = Math.round(st.burnAccumDmg);
          if (shown >= 1) {
            this.recordDamage(shown, 0);
            this.spawnDamageNumber(boss.x, boss.y - 10, shown, 0, ELEMENT_META.plasma.color, 0.9);
            st.burnAccumDmg = 0;
          }
          this.defeatBoss();
        }
      }
    }

    // 3. Update Meltdown Acid Pools
    for (let i = this.acidPools.length - 1; i >= 0; i--) {
      const pool = this.acidPools[i];
      pool.life -= dt;
      pool.tickTimer -= dt;
      if (pool.tickTimer <= 0) {
        pool.tickTimer = 0.4;
        const baseTick = Math.max(2, Math.round(pool.dpsRef * 0.4));
        for (let ei = 0; ei < this.enemies.length; ei++) {
          const e = this.enemies[ei];
          if (!e || e.dead || e.hp <= 0) continue;
          if (Math.hypot(e.x - pool.x, e.y - pool.y) <= pool.radius + e.radius) {
            const corrMult = e.status
              ? 1 + e.status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack
              : 1;
            const dmg = Math.max(1, Math.round(baseTick * corrMult));
            e.hp -= dmg;
            this.recordDamage(dmg, 0);
            this.spawnDamageNumber(e.x, e.y - 8, dmg, 0, '#d9ff00', 0.78);
            if (e.hp <= 0) {
              if (this.killEnemy(e)) triggerMiniBossDraft = true;
            } else {
              if (this.applyElementalStatus(e, 'plasma', baseTick, 'hero', false, 1, true, 1)) {
                triggerMiniBossDraft = true;
              }
              if (!e.dead && e.hp > 0) {
                if (
                  this.applyElementalStatus(e, 'corrosive', baseTick, 'hero', false, 1, true, 1)
                ) {
                  triggerMiniBossDraft = true;
                }
              }
            }
          }
        }
      }
      if (pool.life <= 0) {
        this.acidPools.splice(i, 1);
      }
    }

    this.enemies = this.enemies.filter((e) => !e.dead);
    if (triggerMiniBossDraft && this.state === 'playing') {
      this.openSynthTerminalDraft('MINI-BOSS DEFEATED // SYNTH-TERMINAL', 'elite');
    }
  }

  private hitEnemy(
    e: Enemy,
    dmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    source: BulletSource,
    knockback = 0,
    piercesShields = false,
    element: ElementId | null = null,
    fromCombo = false,
    allowCalderaChain = false
  ): boolean {
    if (e.dead) return false;
    e.hitFlash = 0.085;
    if (e.firstHitAt === undefined) {
      e.firstHitAt = this.elapsedSeconds;
    }
    this.nodeTelemetry.bulletsHit += 1;
    this.nodeTelemetry.lastHitAt = this.elapsedSeconds;

    let finalDmg = dmg;
    let finalCrit = critTier;

    if (element === 'corrosive' && e.kind === 'vault_guardian_mech') {
      finalDmg = Math.round(finalDmg * ELEMENT_STATUS_CONFIG.corrosive.armorCrateMult);
    }

    if (e.status) {
      if (
        e.status.shockTimer > 0 &&
        finalCrit === 0 &&
        Math.random() < ELEMENT_STATUS_CONFIG.shock.overloadedCritAdd
      ) {
        finalCrit = 1;
        finalDmg = Math.round(finalDmg * 1.45);
      }
      if (e.status.corrosiveStacks > 0) {
        finalDmg = Math.round(
          finalDmg * (1 + e.status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
        );
      }
      if (e.status.superconductVulnTimer > 0 && finalCrit >= 1) {
        finalDmg = Math.round(
          finalDmg * (1 + (COMBO_CONFIG.superconduct.critDmgVulnAdd ?? 0.25))
        );
      }
    }

    // Barrier Bruiser frontal energy shield absorbs non-piercing shots first!
    if (e.shieldHp > 0 && !piercesShields) {
      const shieldDmg =
        element === 'shock'
          ? Math.round(finalDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult)
          : finalDmg;
      const absorbed = Math.min(e.shieldHp, shieldDmg);
      e.shieldHp -= absorbed;
      const overflowRatio = shieldDmg > 0 ? Math.max(0, (shieldDmg - absorbed) / shieldDmg) : 0;
      const overflow = Math.round(finalDmg * overflowRatio);
      this.recordDamage(finalDmg, finalCrit);
      this.spawnSparks(hitX, hitY, '#38bdf8', 3);
      if (overflow > 0) {
        e.hp -= overflow;
      }
      this.emitDamageNumber(e.id, hitX, hitY - 8, finalDmg, finalCrit, source, '#38bdf8');
      this.audio.playHit(finalCrit);
    } else {
      e.hp -= finalDmg;
      this.recordDamage(finalDmg, finalCrit);
      this.emitDamageNumber(e.id, hitX, hitY - 8, finalDmg, finalCrit, source);
      this.spawnSparks(
        hitX,
        hitY,
        finalCrit === 2 ? '#ff7b00' : finalCrit === 1 ? '#fde047' : '#ff2e63',
        finalCrit === 2 ? 7 : finalCrit === 1 ? 4 : 2
      );
      this.audio.playHit(finalCrit);
    }

    // Knockback pulse (e.g. Vanguard Bruiser Wingman / Caldera)
    if (knockback > 0 && e.kind !== 'mini_boss' && e.kind !== 'loot_speeder') {
      e.y = Math.max(40, e.y - knockback * 0.48);
      e.knockbackTimer = 0.16;
      if (e.engaged && e.y < PLAYER_Y - 46) {
        e.engaged = false;
      }
    }

    let killedMini = false;
    if (e.hp <= 0) {
      if (e.hp < 0) {
        this.nodeTelemetry.overkillDamage += Math.abs(e.hp);
      }
      killedMini = this.killEnemy(e);
      if (allowCalderaChain) {
        this.rings.push({
          x: e.x,
          y: e.y,
          radius: 8,
          maxRadius: 46,
          color: '#fb923c',
          life: 0.22,
          maxLife: 0.22,
          lineWidth: 2.8,
        });
        if (
          this.triggerBlastAoE(
            e.x,
            e.y,
            46,
            Math.max(1, Math.round(finalDmg * 0.4)),
            e.id,
            null,
            false
          )
        ) {
          killedMini = true;
        }
      }
      return killedMini;
    }

    if (element !== null && !e.dead && e.hp > 0) {
      if (
        this.applyElementalStatus(
          e,
          element,
          finalDmg,
          source,
          finalCrit >= 1,
          this.getStatusPotencyMult(source),
          fromCombo
        )
      ) {
        killedMini = true;
      }
    }

    return killedMini;
  }

  private killEnemy(e: Enemy): boolean {
    if (e.dead) return false;
    e.dead = true;
    this.stats.kills += 1;
    this.stats.score += e.score;
    this.nodeTelemetry.enemiesKilled += 1;
    const spawnedAt = e.spawnedAt ?? this.elapsedSeconds;
    const firstHitAt = e.firstHitAt ?? spawnedAt;
    this.nodeTelemetry.aliveTimeSum += Math.max(0, this.elapsedSeconds - spawnedAt);
    this.nodeTelemetry.ttkSamples.push(Math.max(0, this.elapsedSeconds - firstHitAt));
    let killedMini = false;

    const isHeavy =
      e.kind === 'mini_boss' ||
      e.kind === 'loot_speeder' ||
      e.kind === 'barrier_bruiser' ||
      e.kind === 'vault_guardian_mech';
    this.audio.playExplosion(
      e.kind === 'mini_boss' || e.kind === 'bomb_bot' || e.kind === 'vault_guardian_mech'
    );
    if (e.kind === 'mini_boss') {
      this.addShake(7.5, 0.26);
    } else if (
      (e.kind === 'bomb_bot' || e.kind === 'vault_guardian_mech' || e.kind === 'barrier_bruiser') &&
      this.minorShakeCooldown <= 0
    ) {
      this.minorShakeCooldown = 0.18;
      this.addShake(3.5, 0.12);
    }
    this.spawnSparks(e.x, e.y, ENEMY_CONFIGS[e.kind].primaryColor, isHeavy ? 22 : 10);
    this.rings.push({
      x: e.x,
      y: e.y,
      radius: 8,
      maxRadius: e.radius * 2.1,
      color: ENEMY_CONFIGS[e.kind].accentColor,
      life: 0.24,
      maxLife: 0.24,
    });

    // Plasma Ember Pop on burning enemy death!
    if (e.status && e.status.plasmaStacks > 0) {
      const cfg = ELEMENT_STATUS_CONFIG.plasma;
      const popDmg = Math.max(1, Math.round(e.status.plasmaRefDmg * cfg.emberPopRatio));
      this.rings.push({
        x: e.x,
        y: e.y,
        radius: 6,
        maxRadius: cfg.emberPopRadius,
        color: ELEMENT_META.plasma.color,
        life: 0.24,
        maxLife: 0.24,
        lineWidth: 2.5,
      });
      this.spawnSparks(e.x, e.y, ELEMENT_META.plasma.color, 8);
      this.audio.playElementProc('plasma');
      if (this.triggerBlastAoE(e.x, e.y, cfg.emberPopRadius, popDmg, e.id, null, false)) {
        killedMini = true;
      }
    }

    // Scrap is now awarded as a controlled End-of-Node Bounty (Slay the Spire style)
    // instead of mid-run enemy kill drops. Loot Speeders still drop their signature weapon!
    if (e.kind === 'loot_speeder') {
      this.nodeSpeedersKilled += 1;
      this.stats.speedersKilled += 1;
      if (this.hasAugment('bounty_hunter_optics')) {
        this.bountyCritStacks += 1;
        this.spawnFloatingText(e.x, e.y - 38, 'BOUNTY +4% CRIT DMG', '#c084fc', 1.0, 1);
      }
      this.spawnFloatingText(e.x, e.y - 16, 'LOOT FOUNTAIN! (+20⚙ BOUNTY)', '#ff7b00', 1.32, 2);
      const forcedGlitch = rollGlitchedWildcard(this.currentSector, 'vault')
        ? 'glitched'
        : undefined;
      const speederNodeLv = getBaseNodeWeaponLevel(this.currentDepth, this.currentSector);
      const fountainWeapon = generateWeapon({
        forcedLevel: this.currentNodeKind === 'vault_heist' ? speederNodeLv + 1 : speederNodeLv,
        source: 'vault',
        forcedRarity: forcedGlitch,
        depth: this.currentDepth,
        sector: this.currentSector,
        lootLuckBonus: this.getTotalLootLuck(),
        lootGuard: this.lootGuard,
      });
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'weapon',
        x: Math.max(ROAD_LEFT + 44, Math.min(ROAD_RIGHT - 44, e.x)),
        y: e.y,
        vx: 0,
        vy: 96,
        weapon: fountainWeapon,
        scrapAmount: fountainWeapon.salvageValue,
        rarity: fountainWeapon.rarity,
        pulse: 0,
        collected: false,
        magnetized: false,
      });
      this.audio.playLootPickup('legendary');
    }

    // Blood Siphon Capacitor: 4% kill chance to restore +2 HP
    if (this.weapon.glitchQuirk === 'blood_siphon_cap' && Math.random() < 0.04) {
      this.heroHp = Math.min(this.mods.heroMaxHp, this.heroHp + 2);
      this.spawnSparks(this.playerX, PLAYER_Y, '#22c55e', 4);
    }

    if (e.kind === 'vault_guardian_mech') {
      this.spawnSparks(e.x, e.y, '#fbbf24', 18);
      this.spawnFloatingText(e.x, e.y - 14, 'VAULT GUARDIAN DOWN!', '#fde047', 1.22, 1);
    }

    // Bomb-Bot explodes in AoE on death — scaled to 2.2x Runner HP so chain pops stay punchy at every level!
    if (e.kind === 'bomb_bot') {
      const blastDmg = Math.round(getEnemyStatsForLevel('swarm_runner', e.level).hp * 2.2);
      if (this.triggerBlastAoE(e.x, e.y, 92, blastDmg, e.id)) {
        killedMini = true;
      }
    }

    // Remove any sniper beam tied to this sniper
    if (e.kind === 'lane_sniper') {
      this.sniperBeams = this.sniperBeams.filter((beam) => beam.enemyId !== e.id);
    }

    // Remove any solar prism ray tied to this turret
    if (e.kind === 'solar_prism_turret') {
      this.prismRays = this.prismRays.filter((ray) => ray.enemyId !== e.id);
    }

    // Remove any sweeping laser tied to this mini-boss
    if (e.kind === 'mini_boss') {
      this.enemyLasers = this.enemyLasers.filter((laser) => laser.enemyId !== e.id);
    }

    if (e.kind === 'mini_boss' || e.isEliteVariant) {
      if (this.hasAugment('bounty_hunter_optics')) {
        this.bountyCritStacks += 1;
        this.spawnFloatingText(e.x, e.y - 26, 'BOUNTY +4% CRIT DMG', '#c084fc', 0.96, 1);
      }
    }

    if (e.kind === 'mini_boss') {
      this.nodeElitesDefeated += 1;
      this.miniBossDefeated = true;
      this.spawnFloatingText(e.x, e.y, 'ENFORCER DESTROYED!', '#fbbf24', 1.35, 2);
      return true;
    }
    return killedMini;
  }

  private detonateBarrel(barrel: ExplosiveBarrel): boolean {
    if (barrel.detonated) return false;
    barrel.detonated = true;
    if (this.hasAugment('barrel_alchemist')) {
      this.addScrap(Math.round(8 * this.getTotalScrapMult()));
    }
    this.audio.playExplosion(true);
    this.addShake(8, 0.2);

    const elemMeta = barrel.element ? ELEMENT_META[barrel.element] : null;
    const primaryColor = elemMeta ? elemMeta.color : '#ff7b00';
    this.spawnSparks(barrel.x, barrel.y, primaryColor, 22);
    if (elemMeta) {
      this.spawnSparks(barrel.x, barrel.y, elemMeta.glowColor, 10);
      this.audio.playElementProc(barrel.element!);
    }
    this.rings.push({
      x: barrel.x,
      y: barrel.y,
      radius: 12,
      maxRadius: barrel.blastRadius,
      color: primaryColor,
      life: 0.28,
      maxLife: 0.28,
      lineWidth: 4,
    });
    this.spawnFloatingText(
      barrel.x,
      barrel.y - 12,
      elemMeta ? `${elemMeta.icon} ${elemMeta.label} BOOM!` : 'BOOM!',
      elemMeta ? elemMeta.color : '#fbbf24',
      1.18,
      1
    );

    let killedMini = false;

    // Elemental Barrel applies FULL status stacks BEFORE blast damage so primed packs pop combos cleanly!
    if (barrel.element) {
      const barrelEl = barrel.element;
      for (let i = 0; i < this.enemies.length; i++) {
        const target = this.enemies[i];
        if (!target || target.dead || target.hp <= 0) continue;
        if (Math.hypot(target.x - barrel.x, target.y - barrel.y) <= barrel.blastRadius + target.radius) {
          if (
            this.applyElementalStatus(
              target,
              barrelEl,
              barrel.blastDamage * 0.5,
              'hero',
              false,
              1.0,
              false,
              2
            )
          ) {
            killedMini = true;
          }
        }
      }
      if (
        this.boss &&
        !this.boss.defeated &&
        Math.hypot(this.boss.x - barrel.x, this.boss.y - barrel.y) <=
          barrel.blastRadius + this.boss.w * 0.45
      ) {
        this.applyElementToBoss(
          this.boss,
          barrelEl,
          barrel.blastDamage * 0.6,
          this.boss.x,
          this.boss.y + 16,
          false,
          1.0,
          false,
          2
        );
      }
    }

    if (this.triggerBlastAoE(barrel.x, barrel.y, barrel.blastRadius, barrel.blastDamage, -1, null, false)) {
      killedMini = true;
    }

    // Chain-detonate adjacent barrels!
    for (const other of this.barrels) {
      if (other.detonated || other.id === barrel.id) continue;
      if (Math.hypot(other.x - barrel.x, other.y - barrel.y) <= barrel.blastRadius + other.radius) {
        if (this.detonateBarrel(other)) killedMini = true;
      }
    }
    return killedMini;
  }

  private triggerBlastAoE(
    x: number,
    y: number,
    radius: number,
    blastDmg: number,
    ignoreEnemyId: number,
    element: ElementId | null = null,
    allowCalderaChain = false
  ): boolean {
    let killedMini = false;
    const ringColor = element ? ELEMENT_META[element].color : '#fb923c';
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: radius,
      color: ringColor,
      life: 0.22,
      maxLife: 0.22,
    });

    for (let i = 0; i < this.enemies.length; i++) {
      const target = this.enemies[i];
      if (!target || target.dead || target.id === ignoreEnemyId || target.hp <= 0) continue;
      if (Math.hypot(target.x - x, target.y - y) <= radius + target.radius) {
        let dmg = blastDmg;
        if (target.status && target.status.corrosiveStacks > 0) {
          dmg = Math.round(
            dmg * (1 + target.status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
          );
        }
        target.hp -= dmg;
        target.hitFlash = 0.08;
        this.recordDamage(dmg, 0);
        this.spawnDamageNumber(target.x, target.y - 10, dmg, 0, ringColor);
        if (target.hp <= 0) {
          if (this.killEnemy(target)) killedMini = true;
          if (allowCalderaChain) {
            this.rings.push({
              x: target.x,
              y: target.y,
              radius: 8,
              maxRadius: 46,
              color: '#fb923c',
              life: 0.22,
              maxLife: 0.22,
              lineWidth: 2.8,
            });
            if (
              this.triggerBlastAoE(
                target.x,
                target.y,
                46,
                Math.max(1, Math.round(dmg * 0.4)),
                target.id,
                null,
                false
              )
            ) {
              killedMini = true;
            }
          }
        } else if (element !== null) {
          if (
            this.applyElementalStatus(
              target,
              element,
              dmg,
              'hero',
              false,
              this.getStatusPotencyMult('hero'),
              false
            )
          ) {
            killedMini = true;
          }
        }
      }
    }
    return killedMini;
  }

  private hitCrate(
    c: LootCrate,
    dmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    element: ElementId | null = null
  ): void {
    if (c.broken) return;
    let finalDmg =
      element === 'corrosive'
        ? Math.round(dmg * ELEMENT_STATUS_CONFIG.corrosive.armorCrateMult)
        : dmg;
    if (this.hasAugment('executioner_protocol') && !c.unlocked && c.hp / Math.max(1, c.maxHp) < 0.4) {
      finalDmg = Math.round(finalDmg * 1.45);
    }

    if (c.unlocked) {
      if (!c.overclockEligible || c.overclocked) return;
      c.overclockCharge = Math.min(c.overclockNeeded, c.overclockCharge + finalDmg);
      c.hitFlash = 0.08;
      this.recordDamage(finalDmg, critTier);
      this.spawnSparks(hitX, hitY, '#ff2bd6', 3);
      this.audio.playHit(critTier);

      if (c.overclockCharge >= c.overclockNeeded) {
        c.overclocked = true;
        const canCorrupt =
          this.currentSector >= 2 &&
          (c.rarity === 'epic' || c.rarity === 'legendary') &&
          Math.random() < GLITCH_DROP_ODDS.corruptedOverclockChance;
        if (canCorrupt) {
          c.rarity = 'glitched';
        } else {
          c.rarity = bumpRarity(c.rarity, 1);
        }
        c.weapon = generateWeapon({
          powerLevel: this.getPowerLevel(),
          forcedRarity: c.rarity,
          lootLuckBonus: this.getTotalLootLuck(),
          depth: this.currentDepth,
          sector: this.currentSector,
        });
        if (this.hasAugment('overclock_dynamo')) {
          this.addScrap(25);
          this.heroShield = Math.min(this.getEffectiveMaxShield(), this.heroShield + 20);
          this.spawnFloatingText(this.playerX, PLAYER_Y - 46, '+25⚙ +20🛡 DYNAMO', '#00f0ff', 1.0, 1);
        }
        const nextMeta = RARITY_TABLE[c.rarity];
        if (canCorrupt) {
          this.spawnFloatingText(c.x, c.y - 20, 'CORRUPTED OVERCLOCK!', '#ff1e56', 1.32, 2);
          this.pushRing({
            x: c.x,
            y: c.y,
            radius: 14,
            maxRadius: 86,
            color: '#ff1e56',
            life: 0.42,
            maxLife: 0.42,
            lineWidth: 4.5,
          });
          this.pushRing({
            x: c.x + 4,
            y: c.y,
            radius: 10,
            maxRadius: 68,
            color: '#00f0ff',
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 3,
          });
          this.spawnSparks(c.x, c.y, '#ff1e56', 16);
          this.spawnSparks(c.x, c.y, '#00f0ff', 14);
        } else {
          this.spawnFloatingText(c.x, c.y - 18, `OVERCLOCKED! → ${nextMeta.label}`, '#ff2bd6', 1.25, 2);
          this.pushRing({
            x: c.x,
            y: c.y,
            radius: 12,
            maxRadius: 72,
            color: '#ff2bd6',
            life: 0.34,
            maxLife: 0.34,
            lineWidth: 4,
          });
          this.spawnSparks(c.x, c.y, '#fbbf24', 18);
        }
        this.audio.playLootPickup(c.rarity);
        this.addShake(canCorrupt ? 8 : 6, 0.2);
        this.breakCrate(c);
      }
      return;
    }

    if (c.hp <= 0) return;
    c.hp -= finalDmg;
    c.hitFlash = 0.08;
    this.recordDamage(finalDmg, critTier);
    this.spawnDamageNumber(hitX, hitY - 8, finalDmg, critTier);
    this.spawnSparks(hitX, hitY, RARITY_TABLE[c.rarity].color, 3);
    this.audio.playHit(critTier);

    if (c.hp <= 0) {
      if (c.kind === 'armored' && c.overclockEligible && !c.overclocked) {
        c.hp = 0;
        c.unlocked = true;
        c.hitFlash = 0.16;
        this.spawnFloatingText(c.x, c.y - 14, 'OVERCLOCK OPEN!', '#ff2bd6', 1.12, 1);
        this.spawnSparks(c.x, c.y, '#fbbf24', 12);
        this.audio.playGateBump(true);
      } else {
        this.breakCrate(c);
      }
    }
  }

  private breakCrate(c: LootCrate): void {
    if (c.broken) return;
    c.broken = true;
    const meta = RARITY_TABLE[c.rarity];
    this.stats.cratesBroken += 1;
    this.stats.score += c.kind === 'vault' ? 350 : 140;
    this.audio.playExplosion(c.kind === 'vault');
    this.addShake(c.kind === 'vault' ? 9 : 4.5, 0.18);
    this.spawnSparks(c.x, c.y, meta.color, c.kind === 'vault' ? 28 : 16);
    this.pushRing({
      x: c.x,
      y: c.y,
      radius: 10,
      maxRadius: c.kind === 'vault' ? 76 : 54,
      color: meta.color,
      life: 0.28,
      maxLife: 0.28,
    });

    if (this.hasAugment('cursed_vault_key')) {
      const bonusScrap = Math.max(15, Math.round(35 * this.getTotalScrapMult()));
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'scrap',
        x: c.x + 14,
        y: c.y,
        vx: 30,
        vy: 112,
        scrapAmount: bonusScrap,
        rarity: 'rare',
        pulse: 0,
        collected: false,
        magnetized: true,
      });
      this.spawnFloatingText(c.x, c.y - 30, `+${bonusScrap}⚙ CURSED KEY`, '#fde047', 1.0, 1);
    }

    if (c.kind === 'vault') {
      this.stats.vaultsCracked += 1;
      this.spawnFloatingText(c.x, c.y - 14, 'VAULT CRACKED!', '#fbbf24', 1.3, 2);
      if (this.currentSector >= 2 && rollGlitchedWildcard(this.currentSector, 'vault')) {
        const glitchedDrop = generateWeapon({
          powerLevel: this.getPowerLevel(),
          forcedRarity: 'glitched',
          lootLuckBonus: this.getTotalLootLuck(),
          depth: this.currentDepth,
          sector: this.currentSector,
        });
        this.drops.push({
          id: this.nextEntityId++,
          kind: 'weapon',
          x: c.x,
          y: c.y,
          vx: 0,
          vy: 96,
          weapon: glitchedDrop,
          scrapAmount: glitchedDrop.salvageValue,
          rarity: 'glitched',
          pulse: 0,
          collected: false,
          magnetized: false,
        });
        this.spawnFloatingText(c.x, c.y - 44, 'GLITCHED SIGNAL!', '#ff1e56', 1.26, 2);
      }
      if (this.state === 'playing') {
        this.openSynthTerminalDraft('VAULT CRATE CRACKED // SYNTH-TERMINAL', 'vault');
      }
    } else if (c.weapon) {
      let dropWeapon = c.weapon;
      if (
        this.currentSector >= 2 &&
        this.currentNodeKind === 'elite_convoy' &&
        dropWeapon.rarity !== 'glitched' &&
        rollGlitchedWildcard(this.currentSector, 'elite')
      ) {
        dropWeapon = generateWeapon({
          powerLevel: this.getPowerLevel(),
          forcedRarity: 'glitched',
          lootLuckBonus: this.getTotalLootLuck(),
          depth: this.currentDepth,
          sector: this.currentSector,
        });
        this.spawnFloatingText(c.x, c.y - 28, 'GLITCHED DROP!', '#ff1e56', 1.22, 2);
      }
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'weapon',
        x: c.x,
        y: c.y,
        vx: 0,
        vy: 104,
        weapon: dropWeapon,
        scrapAmount: dropWeapon.salvageValue,
        rarity: dropWeapon.rarity,
        pulse: 0,
        collected: false,
        magnetized: false,
      });
    }
  }

  private lockOutFork(claimedGate: FlipGate): void {
    if (claimedGate.forkId === null) return;
    for (const other of this.gates) {
      if (other.id !== claimedGate.id && other.forkId === claimedGate.forkId && !other.lockedOut) {
        other.lockedOut = true;
        other.consumed = true;
        this.spawnSparks(other.x + other.w / 2, other.y + other.h / 2, '#94a3b8', 10);
      }
    }
  }

  private grantGateHitBonus(g: FlipGate): void {
    const gx = g.x + g.w / 2;
    const gy = g.y + g.h / 2;
    let callout = '';
    let color = '#22c55e';

    if (g.kind === 'troopers') {
      if (this.trooperCount >= BALANCE.trooperHardCap) {
        this.heroShield = Math.min(this.getEffectiveMaxShield(), this.heroShield + 10);
        callout = 'MAX · +10 SHD';
        color = '#38bdf8';
      } else {
        this.setTrooperCount(this.trooperCount + g.step);
        callout = `+${g.step} TROOPER!`;
        color = '#22c55e';
      }
    } else if (g.kind === 'troopers_mult') {
      if (this.trooperCount >= BALANCE.trooperHardCap) {
        this.heroShield = Math.min(this.getEffectiveMaxShield(), this.heroShield + 15);
        callout = 'MAX · +15 SHD';
        color = '#38bdf8';
      } else if (g.value >= 2) {
        const added = Math.max(2, this.trooperCount);
        this.setTrooperCount(this.trooperCount + added);
        callout = 'x2 TROOPERS!!';
        color = '#00f0ff';
      } else {
        this.setTrooperCount(this.trooperCount + 2);
        callout = '+2 TROOPERS!';
        color = '#22c55e';
      }
    } else if (g.kind === 'fire_rate') {
      this.nodeMods.fireRateAdd = Math.max(-0.45, Number((this.nodeMods.fireRateAdd + g.step / 100).toFixed(2)));
      callout = `+${g.step}% ROF`;
      color = '#38bdf8';
    } else if (g.kind === 'damage') {
      this.nodeMods.damageAdd = Math.max(-0.45, Number((this.nodeMods.damageAdd + g.step / 100).toFixed(2)));
      callout = `+${g.step}% DMG`;
      color = '#fbbf24';
    } else if (g.kind === 'crit_chance') {
      this.nodeMods.critChanceAdd = Math.max(-0.2, Number((this.nodeMods.critChanceAdd + g.step / 100).toFixed(2)));
      callout = `+${g.step}% CRIT`;
      color = '#f472b6';
    }

    g.claimedCount += 1;
    // Neon energy transfer beam straight from gate to Hero so bullet-hit grants feel unmistakable!
    this.zaps.push({
      x1: gx,
      y1: gy,
      x2: this.playerX,
      y2: PLAYER_Y - 12,
      color,
      width: 3.2,
      life: 0.18,
      maxLife: 0.18,
    });
    this.spawnFloatingText(gx, g.y - 10, callout, color, 1.08, g.kind === 'troopers_mult' && g.value >= 2 ? 2 : 1);
    this.spawnSparks(this.playerX, PLAYER_Y - 12, color, 6);
    this.audio.playGateTrigger(true);
    this.lockOutFork(g);
    this.emitHud();
  }

  private damageGate(g: FlipGate, dmg: number): void {
    g.hitFlash = 0.08;
    if (g.consumed || g.lockedOut) return;

    // Single-tier Overclock charging once flipped positive/green (capped strictly at 1 upgrade)
    if (g.value > 0 && g.overclockEligible && !g.overclocked) {
      g.overclockCharge = Math.min(g.overclockNeeded, g.overclockCharge + dmg);
      if (g.overclockCharge >= g.overclockNeeded) {
        g.overclocked = true;
        g.flipFlash = 0.5;
        const baseBonus = OVERCLOCK_CONFIG.gateBonus[g.kind];
        const bonus = this.hasAugment('corrupted_gate_protocol')
          ? Math.ceil(baseBonus * 1.5)
          : baseBonus;
        const gx = g.x + g.w / 2;
        const gy = g.y + g.h / 2;

        if (BALANCE.gateClaimMode === 'on_hit') {
          if (g.kind === 'troopers' || g.kind === 'troopers_mult') {
            this.setTrooperCount(this.trooperCount + bonus);
          } else if (g.kind === 'fire_rate') {
            this.nodeMods.fireRateAdd = Number((this.nodeMods.fireRateAdd + bonus / 100).toFixed(2));
          } else if (g.kind === 'damage') {
            this.nodeMods.damageAdd = Number((this.nodeMods.damageAdd + bonus / 100).toFixed(2));
          } else if (g.kind === 'crit_chance') {
            this.nodeMods.critChanceAdd = Number((this.nodeMods.critChanceAdd + bonus / 100).toFixed(2));
          }
          if (g.value >= g.maxValue) {
            g.value = g.maxValue + (g.kind === 'troopers_mult' ? 0 : bonus);
            g.consumed = true;
            this.lockOutFork(g);
          }
          this.emitHud();
        } else {
          g.value += bonus;
          g.maxValue = Math.max(g.maxValue, g.value);
        }

        if (this.hasAugment('overclock_dynamo')) {
          this.addScrap(25);
          this.heroShield = Math.min(this.getEffectiveMaxShield(), this.heroShield + 20);
          this.spawnFloatingText(this.playerX, PLAYER_Y - 46, '+25⚙ +20🛡 DYNAMO', '#00f0ff', 1.0, 1);
        }

        const ocLabel =
          g.kind === 'troopers' || g.kind === 'troopers_mult'
            ? `OVERCLOCKED! +${bonus}`
            : `OVERCLOCKED! +${bonus}%`;
        this.spawnFloatingText(gx, g.y - 14, ocLabel, '#ff2bd6', 1.28, 2);
        this.pushRing({
          x: gx,
          y: gy,
          radius: 12,
          maxRadius: 72,
          color: '#ff2bd6',
          life: 0.34,
          maxLife: 0.34,
          lineWidth: 4,
        });
        this.spawnSparks(gx, gy, '#fbbf24', 18);
        this.spawnSparks(gx, gy, '#ff2bd6', 12);
        this.addShake(5.5, 0.16);
        this.audio.playLootPickup('epic');
        return;
      }
    }

    if (g.value >= g.maxValue) return;

    g.charge += dmg;
    while (g.charge >= g.chargeNeeded && g.value < g.maxValue) {
      g.charge -= g.chargeNeeded;
      const wasNeg = g.value < 0;
      g.value = Math.min(g.maxValue, g.value + g.step);
      this.audio.playGateBump(g.value >= 0);

      if (wasNeg && g.value >= 0) {
        g.flipFlash = 0.35;
        this.stats.gatesFlipped += 1;
        this.spawnFloatingText(g.x + g.w / 2, g.y - 10, 'UNLOCKED!', '#22c55e', 1.05, 1);
        this.spawnSparks(g.x + g.w / 2, g.y + g.h / 2, '#22c55e', 12);
        if (this.hasAugment('corrupted_gate_protocol')) {
          this.addScrap(18);
          this.spawnFloatingText(g.x + g.w / 2, g.y - 26, '+18 CORRUPT SCRAP', '#ff1e56', 0.96, 1);
        }
        if (this.hasAugment('gate_surge_cap')) {
          this.gateSurgeTimer = 3.5;
          this.pushRing({
            x: this.playerX,
            y: PLAYER_Y,
            radius: 16,
            maxRadius: 140,
            color: '#00f0ff',
            life: 0.32,
            maxLife: 0.32,
            lineWidth: 3.5,
          });
          for (const e of this.enemies) {
            if (e.dead || e.kind === 'loot_speeder') continue;
            if (Math.hypot(e.x - this.playerX, e.y - PLAYER_Y) <= 140) {
              e.y = Math.max(-30, e.y - 58);
              e.knockbackTimer = 0.25;
              if (e.engaged && e.y < PLAYER_Y - 46) e.engaged = false;
            }
          }
          this.spawnFloatingText(this.playerX, PLAYER_Y - 54, 'GATE SURGE!', '#00f0ff', 1.12, 1);
        }
      }

      if (BALANCE.gateClaimMode === 'on_hit' && g.value > 0) {
        this.grantGateHitBonus(g);
        if (g.value >= g.maxValue && (!g.overclockEligible || g.overclocked)) {
          g.consumed = true;
          this.pushRing({
            x: g.x + g.w / 2,
            y: g.y + g.h / 2,
            radius: 10,
            maxRadius: 56,
            color: '#22c55e',
            life: 0.25,
            maxLife: 0.25,
          });
          this.spawnSparks(g.x + g.w / 2, g.y + g.h / 2, '#22c55e', 16);
          break;
        }
      }

      g.chargeNeeded = Math.round(g.chargeNeeded * 1.12);
    }
  }

  // ==================== TWO-LAYER SQUAD ATTRITION (P1-3) ====================

  private applySquadDamage(_trooperLoss: number, heroDirectDamage: number, _bypassTroopers = false): void {
    if (
      this.nodeOutroKind !== 'none' ||
      this.heroInvulnTimer > 0 ||
      this.graceTimer > 0 ||
      this.state !== 'playing'
    ) {
      return;
    }

    // All combat damage routes straight to Hero Shield -> Hero HP (troops are never lost to combat hits).
    this.applyHeroDamage(heroDirectDamage);
  }

  private applyHeroDamage(amount: number): void {
    if (amount <= 0 || this.nodeOutroKind !== 'none') return;
    const phantomMult =
      this.hasAugment('phantom_squad') && !this.hasRelic('glitch_crown') ? 1.18 : 1.0;
    let remaining = Math.round(amount * this.getHeatEffects().incomingDamageMult * phantomMult);
    if (remaining <= 0) return;
    this.shieldRegenCooldown = BALANCE.shieldRegenDelay;

    this.nodeTelemetry.hitsTakenCount += 1;
    if (this.heroShield > 0) {
      const prevShield = this.heroShield;
      const absorbed = Math.min(this.heroShield, remaining);
      this.heroShield -= absorbed;
      remaining -= absorbed;
      this.nodeTelemetry.shieldDamageTaken += absorbed;
      if (prevShield > 0 && this.heroShield <= 0) {
        this.nodeTelemetry.shieldBreaksCount += 1;
      }
      this.spawnFloatingText(this.playerX, PLAYER_Y - 34, `SHIELD -${Math.ceil(absorbed)}`, '#38bdf8', 1.05, 0);
    }

    if (remaining > 0) {
      this.heroHp = Math.max(0, this.heroHp - remaining);
      this.nodeTelemetry.hpDamageTaken += remaining;
      this.heroHurtFlash = 0.3;
      this.spawnFloatingText(this.playerX, PLAYER_Y - 18, `HP -${Math.ceil(remaining)}`, '#ff2e63', 1.2, 1);

      if (this.hasAugment('feedback_siphon') && this.heroHp > 0) {
        this.feedbackSiphonBuffTimer = 4.0;
        const blastDmg = Math.max(20, Math.round(this.getEffectiveTeamDps() * 1.25));
        this.pushRing({
          x: this.playerX,
          y: PLAYER_Y,
          radius: 20,
          maxRadius: 220,
          color: '#38bdf8',
          life: 0.38,
          maxLife: 0.38,
          lineWidth: 4,
        });
        this.spawnSparks(this.playerX, PLAYER_Y, '#38bdf8', 18);
        this.spawnFloatingText(this.playerX, PLAYER_Y - 52, 'FEEDBACK BLAST!', '#38bdf8', 1.18, 2);
        for (const e of this.enemies) {
          if (e.dead || e.hp <= 0) continue;
          if (Math.hypot(e.x - this.playerX, e.y - PLAYER_Y) <= 220) {
            e.hp -= blastDmg;
            e.hitFlash = 0.1;
            this.recordDamage(blastDmg, 1);
            if (e.hp <= 0) {
              this.killEnemy(e);
            } else {
              this.applyElementalStatus(e, 'shock', blastDmg * 0.5, 'hero', false, this.getStatusPotencyMult('hero'));
            }
          }
        }
      }
    }

    this.heroInvulnTimer = 0.45;
    this.audio.playSquadHit(true);
    this.addShake(10, 0.24);
    this.emitHud();

    if (this.heroHp <= 0) {
      this.nodeOutroKind = 'defeat_fade';
      this.nodeOutroDuration = 1.45;
      this.nodeOutroTimer = 1.45;
      this.spawnSparks(this.playerX, PLAYER_Y, '#ff2e63', 34);
      this.pushRing({
        x: this.playerX,
        y: PLAYER_Y,
        radius: 10,
        maxRadius: 110,
        color: '#ff2e63',
        life: 0.55,
        maxLife: 0.55,
        lineWidth: 4,
      });
      this.addShake(12, 0.38);
      this.audio.playExplosion(true);
      this.enemyProjectiles = [];
      this.enemyLasers = [];
      this.showBanner('RIG DISABLED', 'LOGGING TELEMETRY...', '#ff2e63', 1.45);
    }
  }

  private magnetizeAllDrops(): void {
    for (const d of this.drops) {
      d.magnetized = true;
    }
  }

  private beginVictoryCruise(): void {
    if (this.nodeOutroKind !== 'none' || this.state !== 'playing') return;
    this.nodeOutroKind = 'victory_cruise';
    this.nodeOutroDuration = 2.1;
    this.nodeOutroTimer = 2.1;
    this.finishGateY = -48;
    this.finishGateCrossed = false;
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.gates = [];
    this.crates = [];
    this.barriers = [];
    this.barrels = [];
    this.magnetizeAllDrops();

    const bonus = Math.round(this.currentEncounter.clearScrapBonus * this.getTotalScrapMult());
    this.addScrap(bonus);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 56, `+⚙ ${bonus} CLEAR BONUS`, '#fbbf24', 1.2, 2);

    this.phaseLabel = 'EXIT INTERCHANGE · CLEAR';
    this.showBanner('EXIT INTERCHANGE!', 'CRUISING TO HIGHWAY MAP', '#22c55e', 2.1);
    this.audio.playVictory();
    this.victorySoundPlayed = true;
    this.emitHud();
  }

  private updateNodeOutro(dt: number): void {
    this.nodeOutroTimer -= dt;
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.minorShakeCooldown > 0) this.minorShakeCooldown = Math.max(0, this.minorShakeCooldown - dt);
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime <= 0) {
        this.shakeIntensity = 0;
      } else {
        this.shakeIntensity *= Math.pow(0.06, dt);
      }
    } else {
      this.shakeIntensity = 0;
    }
    if (this.heroHurtFlash > 0) this.heroHurtFlash -= dt;
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;

    if (this.nodeOutroKind === 'victory_cruise') {
      const scrollSpeed = BALANCE.baseScrollSpeed * 1.55 * BALANCE.laneSpeedScale;
      this.roadScroll = (this.roadScroll + scrollSpeed * dt) % 80;

      // Responsive sliding during victory cruise
      const keySpeed = 470;
      if (this.keys.left) this.targetX = this.clampPlayerX(this.targetX - keySpeed * dt);
      if (this.keys.right) this.targetX = this.clampPlayerX(this.targetX + keySpeed * dt);
      this.prevPlayerX = this.playerX;
      this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 36);
      this.playerX = this.clampPlayerX(this.playerX);
      const vx = (this.playerX - this.prevPlayerX) / Math.max(0.001, dt);
      const desiredBank = Math.max(-0.26, Math.min(0.26, vx * 0.00055));
      this.playerBankAngle += (desiredBank - this.playerBankAngle) * Math.min(1, dt * 16);

      this.finishGateY = (this.finishGateY ?? -48) + 410 * dt;
      if (!this.finishGateCrossed && this.finishGateY >= PLAYER_Y - 12) {
        this.finishGateCrossed = true;
        this.rings.push({
          x: this.playerX,
          y: PLAYER_Y,
          radius: 12,
          maxRadius: 96,
          color: '#22d3ee',
          life: 0.42,
          maxLife: 0.42,
          lineWidth: 3.5,
        });
        this.rings.push({
          x: this.playerX,
          y: PLAYER_Y,
          radius: 6,
          maxRadius: 68,
          color: '#fde047',
          life: 0.34,
          maxLife: 0.34,
          lineWidth: 2.5,
        });
        this.spawnSparks(this.playerX, PLAYER_Y, '#fde047', 18);
        this.spawnSparks(this.playerX, PLAYER_Y, '#22d3ee', 14);
        this.addShake(4, 0.16);
      }

      this.magnetizeAllDrops();
      this.updateDrops(dt);
      this.updateBullets(dt);
      this.updateVfx(dt);

      if (this.nodeOutroTimer <= 0) {
        this.finishRun(true);
      }
      return;
    }

    if (this.nodeOutroKind === 'boss_explode') {
      const simDt = this.nodeOutroTimer > 1.25 ? dt * 0.45 : dt;
      this.roadScroll = (this.roadScroll + BALANCE.baseScrollSpeed * 0.38 * simDt) % 80;

      this.bossBlastCooldown -= dt;
      if (this.bossBlastCooldown <= 0 && this.boss) {
        this.bossBlastCooldown = 0.24;
        const ox = this.boss.x + (Math.random() - 0.5) * 180;
        const oy = this.boss.y + (Math.random() - 0.5) * 65;
        const palette =
          this.boss.kind === 'helios_zero'
            ? ['#fbbf24', '#fde047', '#c084fc']
            : this.boss.kind === 'aegis_carrier'
              ? ['#14b8a6', '#38bdf8', '#2563eb']
              : ['#ff7b00', '#fde047', '#f43f8e'];
        const col = palette[Math.floor(Math.random() * palette.length)];
        this.rings.push({
          x: ox,
          y: oy,
          radius: 10,
          maxRadius: 62 + Math.random() * 44,
          color: col,
          life: 0.38,
          maxLife: 0.38,
          lineWidth: 3.5,
        });
        this.spawnSparks(ox, oy, col, 16);
        this.audio.playExplosion(false);
        this.addShake(8, 0.18);
      }

      this.magnetizeAllDrops();
      this.updateDrops(dt);
      this.updateVfx(simDt);

      if (this.nodeOutroTimer <= 0) {
        this.finishRun(true);
      }
      return;
    }

    if (this.nodeOutroKind === 'defeat_fade') {
      const simDt = dt * 0.35;
      this.roadScroll = (this.roadScroll + BALANCE.baseScrollSpeed * 0.25 * simDt) % 80;
      this.updateVfx(simDt);
      if (this.nodeOutroTimer <= 0) {
        this.finishRun(false);
      }
    }
  }

  private finishRun(victory: boolean): void {
    this.nodeOutroKind = 'none';
    this.finishGateY = null;
    this.finishGateCrossed = false;
    this.stats.victory = victory;
    this.stats.elapsedSeconds = this.elapsedSeconds;
    this.stats.zoneProgress = victory
      ? 1
      : Math.min(1, this.elapsedSeconds / Math.max(1, this.currentNodeDuration));
    let scrapBounty = undefined as ReturnType<typeof computeNodeScrapBounty> | undefined;
    if (victory) {
      scrapBounty = computeNodeScrapBounty({
        nodeKind: this.currentNodeKind,
        sector: this.currentSector,
        depth: this.currentDepth,
        scrapMult: this.getTotalScrapMult(),
        speedersKilled: this.nodeSpeedersKilled,
        hasScrapInterest: this.hasAugment('scrap_interest_engine'),
        currentScrap: this.runScrap,
      });
      if (scrapBounty.total > 0) {
        this.addScrap(scrapBounty.total);
      }
    }
    if (victory && this.currentNodeKind === 'elite_convoy') {
      this.lowHpEliteClear = this.heroHp / Math.max(1, this.mods.heroMaxHp) < 0.35;
    }
    this.state = victory ? 'victory' : 'gameover';
    this.audio.setMusicMode('summary');
    if (victory && !this.victorySoundPlayed) {
      this.audio.playVictory();
    }
    const hud = this.getHudSnapshot();
    this.emitHud();

    if (this.callbacks.onNodeComplete) {
      const result: CombatNodeResult = {
        victory,
        nodeKind: this.currentNodeKind,
        depth: this.currentDepth,
        sector: this.currentSector,
        heroHp: victory ? Math.max(1, Math.ceil(this.heroHp)) : 0,
        heroMaxHp: Math.round(this.mods.heroMaxHp),
        heroMaxShield: Math.round(this.getEffectiveMaxShield()),
        weapon: cloneWeapon(this.weapon),
        wingmen: this.wingmen.map((w) => ({ id: w.id, level: w.level, side: w.side })),
        drones: this.drones.map((d) => ({ id: d.id, level: d.level, slotIndex: d.slotIndex })),
        augmentIds: [...this.augmentIds],
        mods: { ...this.mods },
        runScrap: Math.round(this.runScrap),
        baseStartingTroopers: this.baseStartingTroopers,
        scrapEarned: Math.max(0, Math.round(this.runScrap - this.nodeStartScrap)),
        elitesDefeated: this.nodeElitesDefeated,
        bossDefeated: Boolean(this.boss?.defeated),
        lootGuard: { ...this.lootGuard },
        banishCharges: this.banishCharges,
        banishedKeys: [...this.banishedKeys],
        bountyCritStacks: this.bountyCritStacks,
        speedersKilled: this.nodeSpeedersKilled,
        lowHpEliteClear: this.lowHpEliteClear,
        scrapBounty,
        telemetry: this.buildNodeTelemetrySample(),
        effectiveDpsEnd: this.getEffectiveTeamDps(),
        critChanceTotal: this.getTotalCritChance(),
        stats: { ...this.stats, combosByType: { ...this.stats.combosByType } },
      };
      this.callbacks.onNodeComplete(result);
    } else {
      this.callbacks.onRunEnd(
        { ...this.stats, combosByType: { ...this.stats.combosByType } },
        this.weapon,
        hud.wingmen,
        hud.drones
      );
    }
  }

  // ==================== ENTITY UPDATES ====================

  private updateGates(dt: number): void {
    const gateSpeed = (74 + this.elapsedSeconds * 0.07) * BALANCE.laneSpeedScale;
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.y += gateSpeed * dt;
      if (g.hitFlash > 0) g.hitFlash -= dt;
      if (g.flipFlash > 0) g.flipFlash -= dt;

      if (!g.consumed && !g.lockedOut && g.y + g.h >= PLAYER_Y - 14 && g.y <= PLAYER_Y + 20) {
        if (this.playerX >= g.x - 10 && this.playerX <= g.x + g.w + 10) {
          g.consumed = true;
          if (BALANCE.gateClaimMode === 'on_hit') {
            // Unflipped negative red gates still penalize on collision; unlocked/claimed gates dissolve cleanly
            if (g.value < 0) {
              this.applyGateEffect(g);
            } else {
              this.spawnSparks(g.x + g.w / 2, g.y + g.h / 2, '#22c55e', 8);
            }
          } else {
            this.applyGateEffect(g);
          }
          this.lockOutFork(g);
        }
      }

      if (g.consumed || g.lockedOut || g.y > WORLD_H + 55) {
        this.gates.splice(i, 1);
      }
    }
  }

  private applyGateEffect(g: FlipGate): void {
    const positive = g.value >= 0;
    this.audio.playGateTrigger(positive);

    let callout = '';
    let color = positive ? '#22c55e' : '#ff2e63';

    if (g.kind === 'troopers') {
      if (g.value > 0) {
        this.setTrooperCount(this.trooperCount + g.value);
        callout = `+${g.value} TROOPERS!`;
      } else if (g.value < 0) {
        this.setTrooperCount(this.trooperCount + g.value);
        callout = `${g.value} TROOPERS!`;
      } else {
        callout = '0 TROOPERS';
        color = '#cbd5e1';
      }
    } else if (g.kind === 'troopers_mult') {
      if (g.value >= 2) {
        const added = Math.max(2, this.trooperCount);
        this.setTrooperCount(this.trooperCount + added);
        callout = 'x2 TROOPERS!!';
        color = '#00f0ff';
      } else if (g.value === 1) {
        this.setTrooperCount(this.trooperCount + 2);
        callout = '+2 TROOPERS!';
      } else if (g.value < 0) {
        this.setTrooperCount(this.trooperCount + g.value);
        callout = `${g.value} TROOPERS!`;
      } else {
        callout = '0 TROOPERS';
        color = '#cbd5e1';
      }
    } else if (g.kind === 'fire_rate') {
      this.nodeMods.fireRateAdd = Math.max(-0.45, Number((this.nodeMods.fireRateAdd + g.value / 100).toFixed(2)));
      callout = `${g.value >= 0 ? '+' : ''}${g.value}% FIRE RATE`;
      if (positive) color = '#38bdf8';
    } else if (g.kind === 'damage') {
      this.nodeMods.damageAdd = Math.max(-0.45, Number((this.nodeMods.damageAdd + g.value / 100).toFixed(2)));
      callout = `${g.value >= 0 ? '+' : ''}${g.value}% DAMAGE`;
      if (positive) color = '#fbbf24';
    } else if (g.kind === 'crit_chance') {
      this.nodeMods.critChanceAdd = Math.max(-0.2, Number((this.nodeMods.critChanceAdd + g.value / 100).toFixed(2)));
      callout = `${g.value >= 0 ? '+' : ''}${g.value}% CRIT`;
      if (positive) color = '#f472b6';
    }

    this.spawnFloatingText(this.playerX, PLAYER_Y - 40, callout, color, 1.18, positive ? 1 : 0);
    this.spawnSparks(this.playerX, PLAYER_Y - 12, color, 14);
    this.emitHud();
  }

  private updateBarriers(dt: number): void {
    for (let i = this.barriers.length - 1; i >= 0; i--) {
      const bar = this.barriers[i];
      bar.y += bar.vy * BALANCE.laneSpeedScale * dt;
      if (bar.hitFlash > 0) bar.hitFlash -= dt;

      // Colliding with unbroken barrier shaves troopers / jolts squad
      if (
        !bar.broken &&
        Math.abs(bar.y - PLAYER_Y) < 22 &&
        Math.abs(bar.x - this.playerX) < bar.w / 2 + 16
      ) {
        bar.broken = true;
        this.applySquadDamage(2, 16, false);
        this.spawnSparks(bar.x, bar.y, '#38bdf8', 14);
      }

      if (bar.broken || bar.y > WORLD_H + 50) {
        this.barriers.splice(i, 1);
      }
    }
  }

  private updateBarrels(dt: number): void {
    for (let i = this.barrels.length - 1; i >= 0; i--) {
      const bar = this.barrels[i];
      bar.y += bar.vy * BALANCE.laneSpeedScale * dt;
      if (bar.hitFlash > 0) bar.hitFlash -= dt;

      if (!bar.detonated && Math.hypot(bar.x - this.playerX, bar.y - PLAYER_Y) < bar.radius + 26) {
        this.detonateBarrel(bar);
        this.applySquadDamage(3, 24, false);
      }

      if (bar.detonated || bar.y > WORLD_H + 50) {
        this.barrels.splice(i, 1);
      }
    }
  }

  private updateCrates(dt: number): void {
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i];
      c.y += c.vy * BALANCE.laneSpeedScale * dt;
      if (c.hitFlash > 0) c.hitFlash -= dt;

      if (c.unlocked && !c.broken && c.y >= PLAYER_Y - 24) {
        this.breakCrate(c);
      }

      if (c.broken || c.y > WORLD_H + 55) {
        this.crates.splice(i, 1);
      }
    }
  }

  private salvageWeaponDrop(d: LootDrop, pickedUp: boolean): void {
    const quirkMult = this.weapon.glitchQuirk === 'scrap_fueled_core' ? 0.5 : 1.0;
    const salvage = Math.max(1, Math.round(d.scrapAmount * this.getTotalScrapMult() * quirkMult));
    this.addScrap(salvage);
    if (this.hasAugment('kinetic_salvage_loop')) {
      this.heroShield = Math.min(this.getEffectiveMaxShield(), this.heroShield + 10);
      this.kineticSalvageTimer = 2.5;
    }
    this.audio.playSalvage();
    const fx = Math.max(ROAD_LEFT + 60, Math.min(ROAD_RIGHT - 60, d.x));
    const fy = pickedUp ? d.y - 20 : WORLD_H - 42;
    const sparkY = pickedUp ? d.y : WORLD_H - 22;
    this.spawnSparks(d.x, sparkY, '#fde047', pickedUp ? 16 : 10);
    this.spawnSparks(d.x, sparkY, '#f59e0b', pickedUp ? 8 : 5);
    if (pickedUp) {
      this.pushRing({
        x: d.x,
        y: d.y,
        radius: 10,
        maxRadius: 48,
        color: '#fde047',
        life: 0.28,
        maxLife: 0.28,
        lineWidth: 2.8,
      });
      this.spawnFloatingText(fx, fy, `AUTO-SCRAP +${salvage} ⚙`, '#fde047', 1.1, 1);
      this.callbacks.onLootToast(
        `AUTO-SCRAP (${d.weapon?.shortName ?? 'GEAR'}): +${salvage} RUN SCRAP`,
        '#fde047'
      );
    } else {
      this.spawnFloatingText(fx, fy, `SALVAGED +${salvage} SCRAP`, '#facc15', 0.95, 0);
      this.callbacks.onLootToast(`AUTO-SALVAGED: +${salvage} RUN SCRAP`, '#facc15');
    }
    this.emitHud();
  }

  private updateDrops(dt: number): void {
    const magnetRange = this.getTotalMagnetRange();

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.pulse += dt * 6.5;

      // Magnet pulls scrap drops smoothly across lanes (weapons stay in lane so player chooses Equip vs Auto-Salvage!)
      // End-of-node sweep (`magnetized` set by magnetizeAllDrops) also pulls auto-scrap weapons cleanly.
      if (d.kind === 'scrap') {
        const dist = Math.hypot(this.playerX - d.x, PLAYER_Y - d.y);
        if (dist <= magnetRange) {
          d.magnetized = true;
          const pullSpeed = 420;
          d.x += ((this.playerX - d.x) / Math.max(1, dist)) * pullSpeed * dt;
          d.y += ((PLAYER_Y - d.y) / Math.max(1, dist)) * pullSpeed * dt;
        } else {
          d.x += d.vx * dt;
          d.vx *= 0.94;
          d.y += d.vy * BALANCE.laneSpeedScale * dt;
        }
      } else if (
        d.kind === 'weapon' &&
        d.magnetized &&
        d.weapon &&
        isAutoScrapWeapon(d.weapon.dps, this.weapon.dps, d.weapon.rarity)
      ) {
        const dist = Math.hypot(this.playerX - d.x, PLAYER_Y - d.y);
        const pullSpeed = 420;
        d.x += ((this.playerX - d.x) / Math.max(1, dist)) * pullSpeed * dt;
        d.y += ((PLAYER_Y - d.y) / Math.max(1, dist)) * pullSpeed * dt;
      } else {
        d.y += d.vy * BALANCE.laneSpeedScale * dt;
      }

      // Collection check
      const grabX = d.kind === 'weapon' ? 46 : 36;
      const grabY = d.kind === 'weapon' ? 32 : 34;
      if (!d.collected && Math.abs(d.y - PLAYER_Y) < grabY && Math.abs(d.x - this.playerX) < grabX) {
        d.collected = true;
        if (d.kind === 'weapon' && d.weapon) {
          if (isAutoScrapWeapon(d.weapon.dps, this.weapon.dps, d.weapon.rarity)) {
            this.salvageWeaponDrop(d, true);
          } else {
            this.equipWeapon(d.weapon);
          }
        } else {
          this.addScrap(d.scrapAmount);
          this.audio.playSalvage();
          this.spawnFloatingText(d.x, d.y - 16, `+${d.scrapAmount} SCRAP`, '#facc15', 0.9, 0);
        }
      }

      // Weapon drop passing bottom line -> AUTO-SALVAGE into Run Scrap! (P1-4)
      if (!d.collected && d.y > WORLD_H - 18) {
        if (d.kind === 'weapon') {
          this.salvageWeaponDrop(d, false);
        }
        this.drops.splice(i, 1);
        continue;
      }

      if (d.collected) {
        this.drops.splice(i, 1);
      }
    }
  }

  private addScrap(amount: number): void {
    this.runScrap += amount;
    this.stats.scrapCollected += amount;
    this.stats.score += amount * 2;
  }

  private updateEnemies(dt: number): void {
    const heat = this.getHeatEffects();
    const speedScale = BALANCE.laneSpeedScale * heat.enemySpeedMult;
    const squadRadius = Math.min(48, 22 + Math.sqrt(Math.max(1, this.trooperCount)) * 4.5);
    const engageLineY = PLAYER_Y - 22;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.wobblePhase += dt * 5;
      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.knockbackTimer > 0) e.knockbackTimer -= dt;
      if (e.attackFlash && e.attackFlash > 0) e.attackFlash = Math.max(0, e.attackFlash - dt);

      const cryoSlow =
        e.status && e.status.cryoTimer > 0
          ? e.kind === 'mini_boss'
            ? 1 - ELEMENT_STATUS_CONFIG.cryo.bossSlowPct
            : 1 - ELEMENT_STATUS_CONFIG.cryo.slowPct
          : 1;
      const effDt = dt * cryoSlow;

      if (e.kind === 'loot_speeder') {
        const dir = e.speederDir ?? 1;
        e.x += dir * 82 * speedScale * effDt;
        e.y += Math.sin(e.wobblePhase * 0.6) * 24 * effDt;
        if (e.x < ROAD_LEFT - 55 || e.x > ROAD_RIGHT + 55) {
          this.spawnFloatingText(ROAD_CENTER, e.y, 'SPEEDER ESCAPED!', '#94a3b8', 1.0, 0);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.kind === 'lane_sniper') {
        this.updateLaneSniper(e, effDt);
        if (e.y > WORLD_H + 55) {
          this.sniperBeams = this.sniperBeams.filter((beam) => beam.enemyId !== e.id);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.kind === 'shield_pylon_drone') {
        this.updateShieldPylonDrone(e, effDt, speedScale);
        continue;
      }

      if (e.kind === 'solar_prism_turret') {
        this.updateSolarPrismTurret(e, effDt, speedScale);
        continue;
      }

      if (e.kind === 'mini_boss') {
        this.updateMiniBoss(e, effDt, speedScale);
        continue;
      }

      if (e.kind === 'bomb_bot') {
        e.y += e.vy * speedScale * effDt;
        // Bomb-Bots funnel aggressively toward the squad below enemyConvergeY!
        if (e.y >= BALANCE.enemyConvergeY) {
          const dx = this.playerX - e.x;
          const t = Math.min(1, (e.y - BALANCE.enemyConvergeY) / Math.max(1, engageLineY - BALANCE.enemyConvergeY));
          const chaseSpeed = (75 + 130 * t) * speedScale;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), chaseSpeed * effDt);
        }
        if (e.y >= engageLineY) {
          e.y = engageLineY;
          const dx = this.playerX - e.x;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), 215 * speedScale * effDt);
        }
        e.x = Math.max(ROAD_LEFT + e.radius, Math.min(ROAD_RIGHT - e.radius, e.x));

        const dist = Math.hypot(e.x - this.playerX, e.y - (PLAYER_Y - 4));
        if (dist <= e.radius + squadRadius * 0.78) {
          this.applySquadDamage(e.trooperDamage, e.heroDamage, false);
          this.audio.playExplosion(true);
          this.spawnSparks(e.x, e.y, '#ff7b00', 18);
          this.pushRing({
            x: e.x,
            y: e.y,
            radius: 10,
            maxRadius: 70,
            color: '#ff7b00',
            life: 0.24,
            maxLife: 0.24,
          });
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Marching Horde Units: swarm_runner, barrier_bruiser, vault_guardian_mech
      // Mobs (runners, bruisers & vault guardians) are LANE-LOCKED: they march straight down their own lane and never
      // drift toward the squad, so you must slide into that lane to clear them. On reaching the Defense Line they dig in
      // and keep attacking until gunned down.
      const laneLocked = e.laneX !== undefined;
      if (!e.engaged) {
        e.y += e.vy * speedScale * effDt;
        if (laneLocked) {
          const slotX = (e.laneX ?? e.x) + (e.laneOffsetX ?? 0) + Math.sin(e.wobblePhase * 0.4) * 3;
          e.x += (slotX - e.x) * Math.min(1, effDt * 6);
        }
        e.x = Math.max(ROAD_LEFT + e.radius, Math.min(ROAD_RIGHT - e.radius, e.x));

        const dist = Math.hypot(e.x - this.playerX, e.y - (PLAYER_Y - 4));
        if (e.y >= engageLineY || dist <= e.radius + squadRadius * 0.78) {
          e.engaged = true;
          this.nodeTelemetry.enemiesLeaked += 1;
          e.y = Math.min(e.y, engageLineY);
          e.attackCooldown = 0.25; // quick first strike once they reach you!
        }
      } else if (laneLocked) {
        // Dug in at the Defense Line inside THEIR lane (5 staggered rows for dense hordes).
        const row = e.id % 5;
        const isHeavyBruiser = e.kind === 'barrier_bruiser' || e.kind === 'vault_guardian_mech';
        const holdY = PLAYER_Y - 28 - row * 13 - (isHeavyBruiser ? 10 : 0);
        e.y += (holdY - e.y) * Math.min(1, effDt * 8);
        const slotX = (e.laneX ?? e.x) + (e.laneOffsetX ?? 0);
        e.x += (slotX - e.x) * Math.min(1, effDt * 8);

        e.attackCooldown = (e.attackCooldown ?? BALANCE.enemyAttackInterval) - effDt;
        const inStrikeRange = Math.abs(e.x - this.playerX) <= squadRadius + e.radius + 14;
        if (e.attackCooldown <= 0) {
          e.attackFlash = 0.22;
          if (inStrikeRange) {
            // You're in their lane: full-strength melee.
            e.attackCooldown = BALANCE.enemyAttackInterval * (isHeavyBruiser ? 1.2 : 1.0);
            this.applySquadDamage(e.trooperDamage, e.heroDamage, false);
            this.spawnSparks(e.x, e.y + e.radius * 0.6, '#ff2e63', 10);
          } else {
            // You're powering up elsewhere: they pepper you with ranged breach shots until cleared.
            e.attackCooldown = BALANCE.enemyBreachInterval * (0.85 + Math.random() * 0.3);
            this.applySquadDamage(
              Math.max(1, Math.round(e.trooperDamage * 0.5)),
              Math.round(e.heroDamage * BALANCE.enemyBreachDamageMult),
              false
            );
            this.pushZap({
              x1: e.x,
              y1: e.y,
              x2: this.playerX,
              y2: PLAYER_Y + 6,
              color: '#ff2e63',
              width: 2.2,
              life: 0.16,
              maxLife: 0.16,
            });
            this.spawnSparks(this.playerX, PLAYER_Y + 6, '#ff2e63', 5);
          }
        }
      }
    }
  }

  private updateLaneSniper(e: Enemy, dt: number): void {
    const stopY = e.sniperStopY ?? 210;
    const telegraphDur = Math.max(0.65, 1.35 * this.getHeatEffects().sniperTelegraphMult);
    if (e.sniperState === 'entering') {
      e.y += e.vy * dt;
      if (e.y >= stopY) {
        e.y = stopY;
        e.sniperState = 'aiming';
        e.sniperTimer = telegraphDur;
        e.sniperLaneX = e.x;
        this.audio.playSniperTelegraph();
        this.sniperBeams.push({
          id: this.nextEntityId++,
          enemyId: e.id,
          x: e.x,
          y: e.y + 18,
          width: 44,
          phase: 'telegraph',
          progress: 0,
          damage: e.heroDamage,
          hasHit: false,
        });
      }
    } else if (e.sniperState === 'aiming') {
      e.sniperTimer = (e.sniperTimer ?? 0) - dt;
      const beam = this.sniperBeams.find((b) => b.enemyId === e.id);
      if (beam) {
        beam.x = e.x;
        beam.y = e.y + 18;
        beam.progress = Math.min(1, 1 - (e.sniperTimer ?? 0) / telegraphDur);
      }
      if ((e.sniperTimer ?? 0) <= 0) {
        e.sniperState = 'firing';
        e.sniperTimer = 0.45;
        this.audio.playLaserFire();
        if (beam) {
          beam.phase = 'fire';
          beam.progress = 1;
        }
      }
    } else if (e.sniperState === 'firing') {
      e.sniperTimer = (e.sniperTimer ?? 0) - dt;
      if ((e.sniperTimer ?? 0) <= 0) {
        e.sniperState = 'cooldown';
        e.sniperTimer = 1.5;
        this.sniperBeams = this.sniperBeams.filter((b) => b.enemyId !== e.id);
      }
    } else {
      // Movement enemy: instead of drifting off-screen, it slides over to your current lane
      // and re-telegraphs, staying on the highway until you shoot it down.
      e.sniperTimer = (e.sniperTimer ?? 0) - dt;
      const lane = Math.max(0, Math.min(2, Math.floor((this.playerX - ROAD_LEFT) / LANE_W))) as LaneIndex;
      const dx = getLaneCenter(lane) - e.x;
      e.x += Math.sign(dx) * Math.min(Math.abs(dx), 95 * dt);
      if ((e.sniperTimer ?? 0) <= 0) {
        e.sniperState = 'entering';
      }
    }
  }

  private formatActBadge(act: number, isEndless: boolean): string {
    return isEndless ? `ACT ${act} OD` : `ACT ${act}`;
  }

  private getPlayerLane(): LaneIndex {
    return Math.max(0, Math.min(2, Math.floor((this.playerX - ROAD_LEFT) / LANE_W))) as LaneIndex;
  }

  private countEnemiesByKind(kind: EnemyKind): number {
    let count = 0;
    for (const e of this.enemies) {
      if (!e.dead && e.hp > 0 && e.kind === kind) count += 1;
    }
    return count;
  }

  private pickSafeLanesForStrike(count: number, preferPlayerLane = true): LaneIndex[] {
    const clamped = Math.max(1, Math.min(2, count));
    const all: LaneIndex[] = [0, 1, 2];
    const picked: LaneIndex[] = [];
    if (preferPlayerLane) {
      picked.push(this.getPlayerLane());
    } else {
      picked.push(all[Math.floor(Math.random() * all.length)]);
    }
    if (clamped === 2) {
      const remaining = all.filter((l) => !picked.includes(l));
      picked.push(remaining[Math.floor(Math.random() * remaining.length)]);
    }
    return picked;
  }

  private spawnOrbitalStrike(lane: LaneIndex, damageScale = 1): void {
    this.orbitalStrikes.push({
      id: this.nextEntityId++,
      x: getLaneCenter(lane),
      y: PLAYER_Y,
      radius: 46,
      timer: 1.5,
      duration: 1.5,
      phase: 'telegraph',
      damage: Math.round(20 * (1 + (this.currentSector - 1) * 0.2) * damageScale),
      hasHit: false,
    });
    this.audio.playOrbitalWarning();
  }

  private updateShieldPylonDrone(e: Enemy, dt: number, speedScale: number): void {
    const stopY = 170 + (e.id % 4) * 20;
    if (e.y < stopY) {
      e.y = Math.min(stopY, e.y + e.vy * speedScale * dt);
    }
    // Gentle strafe across lanes (respects Cryo slow via effDt)
    e.x += Math.sin(e.wobblePhase * 0.35 + e.id * 1.1) * 44 * speedScale * dt;
    e.x = Math.max(ROAD_LEFT + e.radius + 6, Math.min(ROAD_RIGHT - e.radius - 6, e.x));

    // Find up to 3 living nearby non-pylon allies within 155px
    const candidates: Array<{ ally: Enemy; dist: number }> = [];
    for (const ally of this.enemies) {
      if (
        ally.dead ||
        ally.hp <= 0 ||
        ally.id === e.id ||
        ally.kind === 'shield_pylon_drone' ||
        ally.kind === 'loot_speeder'
      ) {
        continue;
      }
      const dist = Math.hypot(ally.x - e.x, ally.y - e.y);
      if (dist <= 155) {
        candidates.push({ ally, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const tethered = candidates.slice(0, 3).map((c) => c.ally);
    e.pylonTargets = tethered.map((a) => a.id);

    e.pylonCooldown = (e.pylonCooldown ?? 1.5) - dt;
    if (e.pylonCooldown <= 0) {
      e.pylonCooldown = 1.5;
      for (const ally of tethered) {
        const cap = Math.round(ally.maxHp * 0.5);
        const bonus = Math.round(ally.maxHp * 0.25);
        ally.maxShieldHp = Math.max(ally.maxShieldHp, cap);
        ally.shieldHp = Math.min(cap, ally.shieldHp + bonus);
        this.spawnSparks(ally.x, ally.y, '#5eead4', 4);
        this.zaps.push({
          x1: e.x,
          y1: e.y,
          x2: ally.x,
          y2: ally.y,
          color: '#5eead4',
          width: 2.0,
          life: 0.2,
          maxLife: 0.2,
        });
      }
    }
  }

  private updateSolarPrismTurret(e: Enemy, dt: number, speedScale: number): void {
    const stopY = e.prismStopY ?? 220;
    const state = e.prismState ?? 'entering';
    if (state === 'entering') {
      e.y += e.vy * speedScale * dt;
      if (e.y >= stopY) {
        e.y = stopY;
        e.prismState = 'aiming';
        e.prismTimer = 1.3;
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
        e.prismSweepDir = dir;
        e.prismAngle = -dir * 0.34;
        this.prismRays = this.prismRays.filter((r) => r.enemyId !== e.id);
        this.prismRays.push({
          id: this.nextEntityId++,
          enemyId: e.id,
          x: e.x,
          y: e.y + 18,
          angle: e.prismAngle,
          length: 560,
          width: 24,
          phase: 'telegraph',
          progress: 0,
          damage: e.heroDamage,
          hitCooldown: 0,
        });
        this.audio.playSniperTelegraph();
      }
    } else if (state === 'aiming') {
      e.prismTimer = (e.prismTimer ?? 0) - dt;
      const ray = this.prismRays.find((r) => r.enemyId === e.id);
      if (ray) {
        ray.x = e.x;
        ray.y = e.y + 18;
        ray.angle = e.prismAngle ?? 0;
        ray.progress = Math.min(1, Math.max(0, 1 - (e.prismTimer ?? 0) / 1.3));
      }
      if ((e.prismTimer ?? 0) <= 0) {
        e.prismState = 'sweeping';
        e.prismTimer = 0.95;
        if (ray) {
          ray.phase = 'fire';
          ray.progress = 1;
          ray.hitCooldown = 0;
        }
        this.audio.playLaserFire();
      }
    } else if (state === 'sweeping') {
      e.prismTimer = (e.prismTimer ?? 0) - dt;
      const dir = e.prismSweepDir ?? 1;
      const p = Math.min(1, Math.max(0, 1 - (e.prismTimer ?? 0) / 0.95));
      e.prismAngle = -dir * 0.34 + dir * 0.68 * p;
      const ray = this.prismRays.find((r) => r.enemyId === e.id);
      if (ray) {
        ray.x = e.x;
        ray.y = e.y + 18;
        ray.angle = e.prismAngle;
      }
      if ((e.prismTimer ?? 0) <= 0) {
        e.prismState = 'cooldown';
        e.prismTimer = 1.8;
        this.prismRays = this.prismRays.filter((r) => r.enemyId !== e.id);
      }
    } else {
      // Cooldown: drift gently toward player's lane then re-enter aiming
      e.prismTimer = (e.prismTimer ?? 0) - dt;
      const dx = getLaneCenter(this.getPlayerLane()) - e.x;
      e.x += Math.sign(dx) * Math.min(Math.abs(dx), 72 * speedScale * dt);
      e.x = Math.max(ROAD_LEFT + e.radius + 4, Math.min(ROAD_RIGHT - e.radius - 4, e.x));
      if ((e.prismTimer ?? 0) <= 0) {
        e.prismState = 'entering';
      }
    }
  }

  private updateSniperBeams(_dt: number): void {
    for (const beam of this.sniperBeams) {
      if (beam.phase === 'fire' && !beam.hasHit) {
        if (Math.abs(this.playerX - beam.x) <= beam.width / 2 + 14) {
          beam.hasHit = true;
          // Lane Sniper beam targets Hero directly (Shield -> HP)
          this.applySquadDamage(0, beam.damage, true);
        }
      }
    }
  }

  private updateMiniBoss(e: Enemy, dt: number, speedScale: number): void {
    const enterY = 195;
    const minX = ROAD_LEFT + 68;
    const maxX = ROAD_RIGHT - 68;
    const state = e.miniBossState ?? 'entering';
    if (e.miniBossVolleyCd && e.miniBossVolleyCd > 0) {
      e.miniBossVolleyCd = Math.max(0, e.miniBossVolleyCd - dt);
    }

    if (state === 'entering') {
      e.y = Math.min(enterY, e.y + e.vy * speedScale * 2.2 * dt);
      e.x += (ROAD_CENTER - e.x) * Math.min(1, dt * 3);
      if (e.y >= enterY) {
        e.miniBossState = 'patrol';
        e.miniBossTimer = 0.85;
        e.miniBossSweepDir = Math.random() < 0.5 ? 1 : -1;
        e.miniBossVolleyCd = 2.2;
      }
      return;
    }

    // Gentle patrol strafe along the upper highway
    const targetPatrolX = ROAD_CENTER + Math.sin(e.wobblePhase * 0.45 + e.id) * 90;
    const clampedTarget = Math.max(minX, Math.min(maxX, targetPatrolX));
    e.x += (clampedTarget - e.x) * Math.min(1, dt * 2.2);
    e.x = Math.max(minX, Math.min(maxX, e.x));

    if (state === 'patrol') {
      e.miniBossTimer = (e.miniBossTimer ?? 1.2) - dt;
      if (e.miniBossTimer <= 0) {
        const dir: 1 | -1 = e.miniBossSweepDir ?? 1;
        const startX = dir > 0 ? ROAD_LEFT + 54 : ROAD_RIGHT - 54;
        const endX = dir > 0 ? ROAD_RIGHT - 70 : ROAD_LEFT + 70;
        e.miniBossState = 'telegraph';
        e.miniBossTimer = 1.1;
        this.enemyLasers = this.enemyLasers.filter((l) => l.enemyId !== e.id);
        this.enemyLasers.push({
          id: this.nextEntityId++,
          enemyId: e.id,
          x: startX,
          y: e.y + 22,
          startX,
          endX,
          width: 44,
          phase: 'telegraph',
          progress: 0,
          damage: e.heroDamage,
          hitCooldown: 0,
          color: '#f43f5e',
          accentColor: '#fbbf24',
        });
        this.audio.playSniperTelegraph();
      }
      return;
    }

    if (state === 'telegraph') {
      e.miniBossTimer = (e.miniBossTimer ?? 1.1) - dt;
      const laser = this.enemyLasers.find((l) => l.enemyId === e.id);
      if (laser) {
        laser.y = e.y + 22;
        laser.progress = Math.min(1, Math.max(0, 1 - e.miniBossTimer / 1.1));
      }
      if (e.miniBossTimer <= 0) {
        e.miniBossState = 'sweeping';
        e.miniBossTimer = 1.25;
        if (laser) {
          laser.phase = 'fire';
          laser.progress = 0;
          laser.hitCooldown = 0;
        }
        this.audio.playLaserFire();
        this.addShake(4.2, 0.16);
      }
      return;
    }

    if (state === 'sweeping') {
      e.miniBossTimer = (e.miniBossTimer ?? 1.25) - dt;
      const p = Math.min(1, Math.max(0, 1 - e.miniBossTimer / 1.25));
      const laser = this.enemyLasers.find((l) => l.enemyId === e.id);
      if (laser) {
        laser.y = e.y + 22;
        laser.progress = p;
        laser.x = laser.startX + (laser.endX - laser.startX) * p;
        if (laser.hitCooldown > 0) laser.hitCooldown -= dt;
        if (
          laser.hitCooldown <= 0 &&
          Math.abs(this.playerX - laser.x) <= laser.width * 0.5 + 12
        ) {
          laser.hitCooldown = 0.45;
          this.applySquadDamage(0, laser.damage, true);
        }
      }
      if (e.miniBossTimer <= 0) {
        this.enemyLasers = this.enemyLasers.filter((l) => l.enemyId !== e.id);
        e.miniBossSweepDir = (e.miniBossSweepDir ?? 1) > 0 ? -1 : 1;
        e.miniBossState = 'cooldown';
        e.miniBossTimer = 2.1;
      }
      return;
    }

    // cooldown
    e.miniBossTimer = (e.miniBossTimer ?? 2.1) - dt;
    if (e.hp < e.maxHp * 0.6 && (e.miniBossVolleyCd ?? 0) <= 0) {
      e.miniBossVolleyCd = 3.1;
      const attackLanes = this.pickSafeLanesForStrike(2, true);
      for (const lane of attackLanes) {
        this.spawnEnemyProjectile({
          kind: 'artillery_shell',
          x: e.x,
          y: e.y + 24,
          vx: (getLaneCenter(lane) - e.x) * 0.55,
          vy: 210 * BALANCE.laneSpeedScale,
          radius: 10,
          damage: Math.max(10, Math.round(e.heroDamage * 0.72)),
          hp: 0,
          color: '#f97316',
          accentColor: '#fde047',
        });
      }
    }
    if (e.miniBossTimer <= 0) {
      e.miniBossState = 'patrol';
      e.miniBossTimer = 0.6;
    }
  }

  private spawnEnemyProjectile(cfg: {
    kind: EnemyProjectile['kind'];
    x: number;
    y: number;
    vx: number;
    vy: number;
    radius: number;
    damage: number;
    hp: number;
    color: string;
    accentColor: string;
  }): void {
    if (this.enemyProjectiles.length >= 64) return;
    this.enemyProjectiles.push({
      id: this.nextEntityId++,
      kind: cfg.kind,
      x: cfg.x,
      y: cfg.y,
      vx: cfg.vx,
      vy: cfg.vy,
      radius: cfg.radius,
      damage: cfg.damage,
      hp: cfg.hp,
      maxHp: cfg.hp,
      color: cfg.color,
      accentColor: cfg.accentColor,
      life: 7.5,
      pulse: Math.random() * Math.PI * 2,
      hitFlash: 0,
    });
  }

  private updateEnemyProjectiles(dt: number): void {
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const p = this.enemyProjectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.pulse += dt * 7;
      p.life -= dt;
      if (p.hitFlash && p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);

      // Keep rolling mines inside guardrails
      if (p.kind === 'rolling_mine') {
        if (p.x < ROAD_LEFT + p.radius) {
          p.x = ROAD_LEFT + p.radius;
          p.vx = Math.abs(p.vx);
        } else if (p.x > ROAD_RIGHT - p.radius) {
          p.x = ROAD_RIGHT - p.radius;
          p.vx = -Math.abs(p.vx);
        }
      }

      if (Math.hypot(p.x - this.playerX, p.y - PLAYER_Y) <= p.radius + 15) {
        this.applySquadDamage(0, p.damage, true);
        this.spawnSparks(p.x, p.y, p.color, 12);
        this.pushRing({
          x: p.x,
          y: p.y,
          radius: 8,
          maxRadius: p.kind === 'rolling_mine' ? 56 : 38,
          color: p.color,
          life: 0.24,
          maxLife: 0.24,
        });
        this.audio.playExplosion(p.kind === 'rolling_mine');
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      if (
        p.life <= 0 ||
        p.y > WORLD_H + 50 ||
        p.y < -80 ||
        p.x < ROAD_LEFT - 80 ||
        p.x > ROAD_RIGHT + 80
      ) {
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  private spawnBossPrismCross(boss: SectorBoss, damage: number): void {
    this.prismRays = this.prismRays.filter((r) => r.ownerKind !== 'boss');
    for (const side of [-1, 1] as const) {
      this.prismRays.push({
        id: this.nextEntityId++,
        enemyId: boss.id,
        ownerKind: 'boss',
        mirrorPartId: side,
        x: boss.x + side * 96,
        y: boss.y + 22,
        angle: -side * 0.42,
        length: 600,
        width: 24,
        phase: 'telegraph',
        progress: 0,
        damage,
        hitCooldown: 0,
      });
    }
    this.audio.playSniperTelegraph();
  }

  private updateBiomeHazards(dt: number): void {
    if (this.mirrorDeflectToastCooldown > 0) {
      this.mirrorDeflectToastCooldown = Math.max(0, this.mirrorDeflectToastCooldown - dt);
    }
    if (this.aegisShieldBreachTimer > 0) {
      this.aegisShieldBreachTimer = Math.max(0, this.aegisShieldBreachTimer - dt);
    }

    // Act 2 Orbital Causeway ambient telegraphed Orbital Strikes (always leave >= 1 lane clear!)
    if (
      getActConfig(this.currentSector).biomeAct === 2 &&
      !this.boss &&
      !this.nodeTimelineDone &&
      this.nodeOutroKind === 'none'
    ) {
      this.biomeHazardCooldown -= dt;
      if (this.biomeHazardCooldown <= 0) {
        const hazMult = Math.max(0.5, this.getHeatEffects().hazardRateMult);
        this.biomeHazardCooldown = (6.2 + Math.random() * 1.8) / hazMult;
        const strikeCount = this.currentDepth >= 4 ? 2 : 1;
        const targetLanes = this.pickSafeLanesForStrike(strikeCount, true);
        for (const lane of targetLanes) {
          this.spawnOrbitalStrike(lane, 1);
        }
      }
    }

    // Update Orbital Strikes
    for (let i = this.orbitalStrikes.length - 1; i >= 0; i--) {
      const s = this.orbitalStrikes[i];
      if (s.phase === 'telegraph') {
        s.timer -= dt;
        if (s.timer <= 0) {
          s.phase = 'impact';
          s.timer = 0.24;
          s.duration = 0.24;
          this.audio.playLaserFire();
          this.pushRing({
            x: s.x,
            y: s.y,
            radius: 10,
            maxRadius: s.radius + 20,
            color: '#38bdf8',
            life: 0.24,
            maxLife: 0.24,
            lineWidth: 3.5,
          });
          this.spawnSparks(s.x, s.y, '#38bdf8', 12);
          this.spawnSparks(s.x, s.y, '#5eead4', 8);
          this.addShake(4.2, 0.14);
          if (!s.hasHit && Math.hypot(this.playerX - s.x, PLAYER_Y - s.y) <= s.radius + 14) {
            s.hasHit = true;
            this.applySquadDamage(1, s.damage, true);
          }
        }
      } else {
        s.timer -= dt;
        if (s.timer <= 0) {
          this.orbitalStrikes.splice(i, 1);
        }
      }
    }

    // Update Solar Prism Rays (enemy turrets + Helios-Zero angled crossing rays)
    for (let i = this.prismRays.length - 1; i >= 0; i--) {
      const ray = this.prismRays[i];
      if (ray.ownerKind === 'boss') {
        if (!this.boss || this.boss.defeated) {
          this.prismRays.splice(i, 1);
          continue;
        }
        const side = ray.mirrorPartId ?? 1;
        ray.x = this.boss.x + side * 96;
        ray.y = this.boss.y + 22;
        if (ray.phase === 'telegraph') {
          ray.progress += dt / 1.15;
          if (ray.progress >= 1) {
            ray.phase = 'fire';
            ray.progress = 0;
            ray.hitCooldown = 0;
            this.audio.playLaserFire();
          }
        } else {
          ray.progress += dt / 1.0;
          ray.angle = -side * (0.42 - 0.56 * Math.min(1, ray.progress));
          if (ray.progress >= 1) {
            this.prismRays.splice(i, 1);
            continue;
          }
        }
      } else {
        const owner = this.enemies.find((en) => en.id === ray.enemyId && !en.dead && en.hp > 0);
        if (!owner) {
          this.prismRays.splice(i, 1);
          continue;
        }
        ray.x = owner.x;
        ray.y = owner.y + 18;
      }

      if (ray.phase === 'fire') {
        if (ray.hitCooldown > 0) ray.hitCooldown -= dt;
        if (ray.hitCooldown <= 0) {
          const dx = Math.sin(ray.angle);
          const dy = Math.cos(ray.angle);
          const px = this.playerX - ray.x;
          const py = PLAYER_Y - ray.y;
          const t = px * dx + py * dy;
          const perp = Math.abs(px * dy - py * dx);
          if (t >= 0 && t <= ray.length && perp <= ray.width * 0.5 + 12) {
            ray.hitCooldown = 0.45;
            this.applySquadDamage(0, ray.damage, true);
          }
        }
      }
    }
  }

  // ==================== MULTI-PART ACT BOSSES (P1-6 / P3-8 / P3-9) ====================

  private spawnSectorBoss(): void {
    const actInfo = getActConfig(this.currentSector);
    const actBadge = this.formatActBadge(actInfo.act, actInfo.isEndless);
    const bossKind = actInfo.config.bossKind;
    const bossCfg = getSectorBossHpForSector(this.currentSector, this.getEffectiveTeamDps());
    const bossHpMult = this.getHeatEffects().bossHpMult;
    const totalMaxHp = Math.round(bossCfg.totalHp * bossHpMult);
    const scaledShieldHp = Math.round(bossCfg.shieldHp * bossHpMult);

    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    this.aegisShieldBreachTimer = 0;
    this.audio.setMusicMode('boss');

    if (bossKind === 'aegis_carrier') {
      const pylonHp = Math.round(totalMaxHp * 0.14);
      const pylonShield = Math.round(totalMaxHp * 0.06);
      const podHp = Math.round(totalMaxHp * 0.11);
      const coreHp = Math.round(totalMaxHp * 0.28);
      const parts: BossPart[] = [
        {
          id: this.nextEntityId++,
          kind: 'left_shield_pylon',
          label: 'L-PYLON',
          offsetX: -102,
          offsetY: 18,
          w: 48,
          h: 52,
          hp: pylonHp,
          maxHp: pylonHp,
          shieldHp: pylonShield,
          maxShieldHp: pylonShield,
          exposed: true,
          destroyed: false,
          hitFlash: 0,
        },
        {
          id: this.nextEntityId++,
          kind: 'right_shield_pylon',
          label: 'R-PYLON',
          offsetX: 102,
          offsetY: 18,
          w: 48,
          h: 52,
          hp: pylonHp,
          maxHp: pylonHp,
          shieldHp: pylonShield,
          maxShieldHp: pylonShield,
          exposed: true,
          destroyed: false,
          hitFlash: 0,
        },
        {
          id: this.nextEntityId++,
          kind: 'left_missile_pod',
          label: 'L-POD',
          offsetX: -54,
          offsetY: 26,
          w: 44,
          h: 36,
          hp: podHp,
          maxHp: podHp,
          exposed: true,
          destroyed: false,
          hitFlash: 0,
        },
        {
          id: this.nextEntityId++,
          kind: 'right_missile_pod',
          label: 'R-POD',
          offsetX: 54,
          offsetY: 26,
          w: 44,
          h: 36,
          hp: podHp,
          maxHp: podHp,
          exposed: true,
          destroyed: false,
          hitFlash: 0,
        },
        {
          id: this.nextEntityId++,
          kind: 'carrier_core',
          label: 'CARRIER CORE',
          offsetX: 0,
          offsetY: -6,
          w: 66,
          h: 44,
          hp: coreHp,
          maxHp: coreHp,
          exposed: false,
          destroyed: false,
          hitFlash: 0,
        },
      ];

      const bossName = `${actInfo.config.bossName}${actInfo.isEndless ? ' OD' : ''} · LV.${bossCfg.level}`;
      this.phaseLabel = `${actBadge} · ${actInfo.config.bossShortName} LV.${bossCfg.level}`;
      this.boss = {
        id: this.nextEntityId++,
        kind: 'aegis_carrier',
        act: this.currentSector,
        name: bossName,
        x: ROAD_CENTER,
        y: -102,
        targetY: 170,
        w: 280,
        h: 102,
        hp: totalMaxHp,
        maxHp: totalMaxHp,
        shieldHp: scaledShieldHp,
        maxShieldHp: scaledShieldHp,
        phase: 1,
        strafePhase: 0,
        attackCooldown: 3.4,
        supplyGateCooldown: 7.5,
        spawnAddCooldown: 6.4,
        missileCooldown: 5.2,
        parts,
        laser: {
          active: false,
          phase: 'telegraph',
          timer: 0,
          duration: 1.45,
          laneX: getLaneCenter(0),
          startX: getLaneCenter(0),
          endX: getLaneCenter(0),
          width: 58,
          damagePerHit: bossCfg.laserDamage,
          hitCooldown: 0,
        },
        secondaryLaser: {
          active: false,
          phase: 'telegraph',
          timer: 0,
          duration: 1.45,
          laneX: getLaneCenter(2),
          startX: getLaneCenter(2),
          endX: getLaneCenter(2),
          width: 58,
          damagePerHit: bossCfg.laserDamage,
          hitCooldown: 0,
        },
        status: createEmptyEnemyStatus(),
        hitFlash: 0,
        defeated: false,
      };
      this.showBanner(
        `⚠ ${actBadge} BOSS: ${actInfo.config.bossShortName}`,
        actInfo.config.bossSubtitle,
        '#38bdf8',
        3.2
      );
      this.audio.playOrbitalWarning();
      return;
    }

    if (bossKind === 'helios_zero') {
      const mirrorHp = Math.round(totalMaxHp * 0.11);
      const coreHp = Math.round(totalMaxHp * 0.42);
      const mirrorLabels = ['MIRROR I', 'MIRROR II', 'MIRROR III'];
      const parts: BossPart[] = mirrorLabels.map((label, idx) => {
        const angle = (idx * 2 * Math.PI) / 3;
        const rx = 98;
        const ry = 34;
        return {
          id: this.nextEntityId++,
          kind: 'mirror_shield',
          label,
          offsetX: Math.cos(angle) * rx,
          offsetY: Math.sin(angle) * ry + 18,
          w: 44,
          h: 38,
          hp: mirrorHp,
          maxHp: mirrorHp,
          exposed: true,
          destroyed: false,
          hitFlash: 0,
          orbitAngle: angle,
          orbitRadiusX: rx,
          orbitRadiusY: ry,
          deflectFlash: 0,
        };
      });
      parts.push({
        id: this.nextEntityId++,
        kind: 'sovereign_core',
        label: 'SOVEREIGN CORE',
        offsetX: 0,
        offsetY: 0,
        w: 72,
        h: 52,
        hp: coreHp,
        maxHp: coreHp,
        exposed: false,
        destroyed: false,
        hitFlash: 0,
      });

      const bossName = `${actInfo.config.bossShortName}${actInfo.isEndless ? ' OD' : ''} · LV.${bossCfg.level}`;
      this.phaseLabel = `${actBadge} · ${actInfo.config.bossShortName} LV.${bossCfg.level}`;
      this.boss = {
        id: this.nextEntityId++,
        kind: 'helios_zero',
        act: this.currentSector,
        name: bossName,
        x: ROAD_CENTER,
        y: -108,
        targetY: 168,
        w: 288,
        h: 108,
        hp: totalMaxHp,
        maxHp: totalMaxHp,
        shieldHp: 0,
        maxShieldHp: 0,
        phase: 1,
        strafePhase: 0,
        attackCooldown: 3.1,
        supplyGateCooldown: 7.5,
        spawnAddCooldown: 6.8,
        singularityTimer: 3.6,
        parts,
        laser: {
          active: false,
          phase: 'telegraph',
          timer: 0,
          duration: 1.3,
          laneX: ROAD_CENTER,
          startX: ROAD_CENTER,
          endX: ROAD_CENTER,
          width: 60,
          damagePerHit: bossCfg.laserDamage,
          hitCooldown: 0,
        },
        secondaryLaser: {
          active: false,
          phase: 'telegraph',
          timer: 0,
          duration: 1.3,
          laneX: ROAD_CENTER,
          startX: ROAD_CENTER,
          endX: ROAD_CENTER,
          width: 60,
          damagePerHit: bossCfg.laserDamage,
          hitCooldown: 0,
        },
        status: createEmptyEnemyStatus(),
        hitFlash: 0,
        defeated: false,
      };
      this.showBanner(
        `⚠ ${actBadge} BOSS: ${actInfo.config.bossShortName}`,
        actInfo.config.bossSubtitle,
        '#fbbf24',
        3.4
      );
      this.audio.playSniperTelegraph();
      return;
    }

    // Default: Act 1 (and Endless Act 4, 7...) Outrun War-Rig Mk-IV
    const turretHp = Math.round(bossCfg.turretHp * bossHpMult);
    const armorHp = Math.round(bossCfg.armorHp * bossHpMult);
    const coreHp = Math.round(bossCfg.coreHp * bossHpMult);

    const parts: BossPart[] = [
      {
        id: this.nextEntityId++,
        kind: 'left_turret',
        label: 'L-TURRET',
        offsetX: -94,
        offsetY: 16,
        w: 58,
        h: 44,
        hp: turretHp,
        maxHp: turretHp,
        exposed: true,
        destroyed: false,
        hitFlash: 0,
      },
      {
        id: this.nextEntityId++,
        kind: 'right_turret',
        label: 'R-TURRET',
        offsetX: 94,
        offsetY: 16,
        w: 58,
        h: 44,
        hp: turretHp,
        maxHp: turretHp,
        exposed: true,
        destroyed: false,
        hitFlash: 0,
      },
      {
        id: this.nextEntityId++,
        kind: 'armor_pod',
        label: 'ARMOR PROW',
        offsetX: 0,
        offsetY: 26,
        w: 84,
        h: 36,
        hp: armorHp,
        maxHp: armorHp,
        exposed: true,
        destroyed: false,
        hitFlash: 0,
      },
      {
        id: this.nextEntityId++,
        kind: 'crit_core',
        label: 'CRIT CORE',
        offsetX: 0,
        offsetY: -4,
        w: 64,
        h: 42,
        hp: coreHp,
        maxHp: coreHp,
        exposed: false, // Exposed once Armor Prow or both Turrets are destroyed!
        destroyed: false,
        hitFlash: 0,
      },
    ];

    const bossName = `OUTRUN WAR-RIG MK-${this.currentSector + 3}${actInfo.isEndless ? ' OD' : ''} · LV.${bossCfg.level}`;
    this.phaseLabel = `${actBadge} · ${actInfo.config.bossShortName} LV.${bossCfg.level}`;
    this.boss = {
      id: this.nextEntityId++,
      kind: 'war_rig',
      act: this.currentSector,
      name: bossName,
      x: ROAD_CENTER,
      y: -95,
      targetY: SECTOR_BOSS_CONFIG.targetY,
      w: SECTOR_BOSS_CONFIG.width,
      h: SECTOR_BOSS_CONFIG.height,
      hp: totalMaxHp,
      maxHp: totalMaxHp,
      shieldHp: 0,
      maxShieldHp: 0,
      phase: 1,
      strafePhase: 0,
      attackCooldown: 3.0,
      supplyGateCooldown: 7.5,
      spawnAddCooldown: 5.5,
      parts,
      laser: {
        active: false,
        phase: 'telegraph',
        timer: 0,
        duration: SECTOR_BOSS_CONFIG.laserTelegraphSeconds,
        laneX: ROAD_CENTER,
        startX: ROAD_CENTER,
        endX: ROAD_CENTER,
        width: SECTOR_BOSS_CONFIG.laserWidth,
        damagePerHit: bossCfg.laserDamage,
        hitCooldown: 0,
      },
      status: createEmptyEnemyStatus(),
      hitFlash: 0,
      defeated: false,
    };

    this.showBanner(
      `⚠ ${actBadge} BOSS: OUTRUN WAR-RIG`,
      actInfo.config.bossSubtitle,
      '#ff2e63',
      3.2
    );
    this.audio.playSniperTelegraph();
  }

  private transitionHeliosPhase2(silent = false): void {
    const boss = this.boss;
    if (!boss || boss.kind !== 'helios_zero' || boss.phase >= 2) return;
    boss.phase = 2;
    this.prismRays = this.prismRays.filter((r) => r.ownerKind !== 'boss');
    for (const p of boss.parts) {
      if (p.kind === 'mirror_shield' && !p.destroyed) {
        p.destroyed = true;
        p.hp = 0;
        if (!silent) {
          const px = boss.x + p.offsetX;
          const py = boss.y + p.offsetY;
          this.spawnSparks(px, py, '#fde047', 16);
          this.rings.push({
            x: px,
            y: py,
            radius: 10,
            maxRadius: 56,
            color: '#fbbf24',
            life: 0.28,
            maxLife: 0.28,
          });
        }
      } else if (p.kind === 'sovereign_core') {
        p.exposed = true;
      }
    }
    boss.supplyGateCooldown = Math.min(boss.supplyGateCooldown, 3.0);
    if (!silent) {
      this.addShake(10, 0.3);
      this.audio.playExplosion(true);
      this.showBanner(
        'PHASE 2: CORONA SURGE!',
        'SOLAR FLARES & SUPPLY GATES ACTIVE',
        '#fbbf24',
        2.6
      );
    }
  }

  private transitionHeliosPhase3(): void {
    const boss = this.boss;
    if (!boss || boss.kind !== 'helios_zero' || boss.phase >= 3) return;
    boss.phase = 3;
    for (const p of boss.parts) {
      if (p.kind === 'mirror_shield' && !p.destroyed) {
        p.destroyed = true;
        p.hp = 0;
      } else if (p.kind === 'sovereign_core') {
        p.exposed = true;
      }
    }
    boss.singularityTimer = 2.4;
    this.addShake(13, 0.35);
    this.audio.playExplosion(true);
    this.rings.push({
      x: boss.x,
      y: boss.y,
      radius: 14,
      maxRadius: 155,
      color: '#c084fc',
      life: 0.48,
      maxLife: 0.48,
      lineWidth: 4.5,
    });
    this.showBanner(
      'PHASE 3: DYSON SINGULARITY!',
      'SOVEREIGN CORE VULNERABLE — SHATTER IT!',
      '#c084fc',
      2.8
    );
  }

  private hitBossPart(
    part: BossPart,
    dmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    element: ElementId | null = null,
    source: BulletSource = 'hero',
    fromCombo = false,
    piercesShields = false
  ): void {
    if (!this.boss || this.boss.defeated || part.destroyed) return;

    const status = this.ensureBossStatus(this.boss);
    let finalDmg = dmg;
    let finalCrit = critTier;

    if (part.kind === 'crit_core') {
      // Exposed Crit Core guarantees Crit / escalates to Overcrit + bonus multiplier!
      finalDmg = Math.round(finalDmg * SECTOR_BOSS_CONFIG.critCoreDamageMult);
      finalCrit = critTier >= 1 ? 2 : 1;
    } else if (part.kind === 'carrier_core') {
      finalDmg = Math.round(finalDmg * 1.7);
      finalCrit = critTier >= 1 ? 2 : 1;
    } else if (part.kind === 'sovereign_core') {
      const mult = this.boss.phase >= 3 ? 1.85 : 1.55;
      finalDmg = Math.round(finalDmg * mult);
      finalCrit = critTier >= 1 ? 2 : 1;
    }

    if (
      (element === 'corrosive' && (part.kind === 'armor_pod' || part.kind === 'mirror_shield')) ||
      (element === 'shock' && part.kind === 'mirror_shield')
    ) {
      finalDmg = Math.round(finalDmg * ELEMENT_STATUS_CONFIG.corrosive.armorCrateMult);
    }

    if (
      status.shockTimer > 0 &&
      finalCrit === 0 &&
      Math.random() < ELEMENT_STATUS_CONFIG.shock.overloadedCritAdd
    ) {
      finalCrit = 1;
      finalDmg = Math.round(finalDmg * 1.45);
    }

    if (status.corrosiveStacks > 0) {
      finalDmg = Math.round(
        finalDmg * (1 + status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
      );
    }

    if (status.superconductVulnTimer > 0 && finalCrit >= 1) {
      finalDmg = Math.round(finalDmg * (1 + (COMBO_CONFIG.superconduct.critDmgVulnAdd ?? 0.25)));
    }

    const isShieldPylon =
      part.kind === 'left_shield_pylon' || part.kind === 'right_shield_pylon';
    let partHpDmg = finalDmg;
    let hitColor: string | undefined = undefined;
    if (part.shieldHp && part.shieldHp > 0 && !piercesShields) {
      const shieldDmg =
        element === 'shock'
          ? Math.round(finalDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult)
          : finalDmg;
      const absorbed = Math.min(part.shieldHp, shieldDmg);
      part.shieldHp -= absorbed;
      const overflowRatio = shieldDmg > 0 ? Math.max(0, (shieldDmg - absorbed) / shieldDmg) : 0;
      partHpDmg = Math.round(finalDmg * overflowRatio);
      if (element === 'shock' && isShieldPylon && partHpDmg > 0) {
        partHpDmg = Math.round(partHpDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult);
      }
      hitColor = '#38bdf8';
    } else if (part.kind === 'carrier_core' && this.boss.shieldHp > 0 && !piercesShields) {
      const shieldDmg =
        element === 'shock'
          ? Math.round(finalDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult)
          : finalDmg;
      const absorbed = Math.min(this.boss.shieldHp, shieldDmg);
      this.boss.shieldHp -= absorbed;
      const overflowRatio = shieldDmg > 0 ? Math.max(0, (shieldDmg - absorbed) / shieldDmg) : 0;
      partHpDmg = Math.round(finalDmg * overflowRatio);
      hitColor = '#38bdf8';
      if (this.boss.shieldHp <= 0) {
        this.aegisShieldBreachTimer = 3.5;
      }
    } else if (element === 'shock' && isShieldPylon) {
      partHpDmg = Math.round(finalDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult);
    }

    part.hp = Math.max(0, part.hp - partHpDmg);
    part.hitFlash = 0.08;
    this.boss.hp = Math.max(0, this.boss.hp - partHpDmg);
    this.nodeTelemetry.bulletsHit += 1;
    this.nodeTelemetry.lastHitAt = this.elapsedSeconds;
    this.nodeTelemetry.bossDamageDealt += partHpDmg;
    this.boss.hitFlash = 0.06;

    const isCore =
      part.kind === 'crit_core' || part.kind === 'carrier_core' || part.kind === 'sovereign_core';
    this.recordDamage(finalDmg, finalCrit);
    this.spawnDamageNumber(hitX, hitY - 8, finalDmg, finalCrit, hitColor);
    this.spawnSparks(
      hitX,
      hitY,
      hitColor ?? (isCore ? '#ff7b00' : '#fde047'),
      finalCrit === 2 ? 7 : 3
    );
    this.audio.playHit(finalCrit);

    if (part.hp <= 0 && !part.destroyed) {
      part.destroyed = true;
      this.audio.playExplosion(true);
      this.addShake(11, 0.28);
      const px = this.boss.x + part.offsetX;
      const py = this.boss.y + part.offsetY;
      const breakColor =
        this.boss.kind === 'aegis_carrier'
          ? '#38bdf8'
          : this.boss.kind === 'helios_zero'
            ? '#fbbf24'
            : '#ff7b00';
      this.spawnSparks(px, py, breakColor, 26);
      this.rings.push({
        x: px,
        y: py,
        radius: 12,
        maxRadius: 72,
        color: breakColor,
        life: 0.32,
        maxLife: 0.32,
      });
      this.spawnFloatingText(px, py, `${part.label} BROKEN!`, '#fbbf24', 1.25, 2);

      if (this.boss.kind === 'war_rig') {
        const core = this.boss.parts.find((p) => p.kind === 'crit_core');
        const armor = this.boss.parts.find((p) => p.kind === 'armor_pod');
        const turretsAlive = this.boss.parts.filter(
          (p) => (p.kind === 'left_turret' || p.kind === 'right_turret') && !p.destroyed
        ).length;

        if (core && !core.exposed && (armor?.destroyed || turretsAlive === 0)) {
          core.exposed = true;
          this.boss.phase = 2;
          this.showBanner('CRIT CORE EXPOSED!', 'FOCUS CENTER FOR MASSIVE OVERCRITS', '#ff7b00', 2.4);
        }

        if (part.kind === 'crit_core') {
          this.boss.hp = Math.max(0, this.boss.hp - Math.round(this.boss.maxHp * 0.25));
        }
      } else if (this.boss.kind === 'aegis_carrier') {
        const pylonsAlive = this.boss.parts.filter(
          (p) =>
            (p.kind === 'left_shield_pylon' || p.kind === 'right_shield_pylon') && !p.destroyed
        ).length;
        const core = this.boss.parts.find((p) => p.kind === 'carrier_core');
        if (pylonsAlive === 0 && this.boss.phase < 2) {
          this.boss.shieldHp = 0;
          this.boss.phase = 2;
          if (core) core.exposed = true;
          this.showBanner(
            'SHIELD PYLONS DOWN — CORE EXPOSED!',
            'REGEN OFFLINE · FOCUS CARRIER CORE',
            '#38bdf8',
            2.6
          );
        }
        if (part.kind === 'carrier_core') {
          this.boss.hp = Math.max(0, this.boss.hp - Math.round(this.boss.maxHp * 0.25));
        }
      } else if (this.boss.kind === 'helios_zero') {
        const mirrorsAlive = this.boss.parts.filter(
          (p) => p.kind === 'mirror_shield' && !p.destroyed
        ).length;
        if (this.boss.phase === 1 && mirrorsAlive === 0) {
          this.transitionHeliosPhase2(false);
        }
        if (part.kind === 'sovereign_core') {
          this.boss.hp = Math.max(0, this.boss.hp - Math.round(this.boss.maxHp * 0.3));
        }
      }
    }

    if (this.boss && !this.boss.defeated && this.boss.kind === 'helios_zero') {
      if (this.boss.phase === 1 && this.boss.hp <= this.boss.maxHp * 0.68) {
        this.transitionHeliosPhase2(false);
      }
      if (this.boss.phase < 3 && this.boss.hp <= this.boss.maxHp * 0.35 && this.boss.hp > 0) {
        this.transitionHeliosPhase3();
      }
    }

    if (element !== null && !this.boss.defeated && this.boss.hp > 0) {
      this.applyElementToBoss(
        this.boss,
        element,
        finalDmg,
        hitX,
        hitY,
        finalCrit >= 1,
        this.getStatusPotencyMult(source),
        fromCombo
      );
    }

    if (this.boss && !this.boss.defeated && this.boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private damageBossHull(
    dmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    element: ElementId | null = null,
    source: BulletSource = 'hero',
    fromCombo = false,
    piercesShields = false
  ): void {
    if (!this.boss || this.boss.defeated) return;
    const status = this.ensureBossStatus(this.boss);
    let finalDmg = dmg;
    let finalCrit = critTier;

    if (
      status.shockTimer > 0 &&
      finalCrit === 0 &&
      Math.random() < ELEMENT_STATUS_CONFIG.shock.overloadedCritAdd
    ) {
      finalCrit = 1;
      finalDmg = Math.round(finalDmg * 1.45);
    }

    if (status.corrosiveStacks > 0) {
      finalDmg = Math.round(
        finalDmg * (1 + status.corrosiveStacks * ELEMENT_STATUS_CONFIG.corrosive.vulnPerStack)
      );
    }

    if (status.superconductVulnTimer > 0 && finalCrit >= 1) {
      finalDmg = Math.round(finalDmg * (1 + (COMBO_CONFIG.superconduct.critDmgVulnAdd ?? 0.25)));
    }

    let hitColor: string | undefined = undefined;
    if (this.boss.shieldHp > 0 && !piercesShields) {
      const shieldDmg =
        element === 'shock'
          ? Math.round(finalDmg * ELEMENT_STATUS_CONFIG.shock.shieldMult)
          : finalDmg;
      const absorbed = Math.min(this.boss.shieldHp, shieldDmg);
      this.boss.shieldHp -= absorbed;
      const overflowRatio = shieldDmg > 0 ? Math.max(0, (shieldDmg - absorbed) / shieldDmg) : 0;
      const overflow = Math.round(finalDmg * overflowRatio);
      this.boss.hp = Math.max(0, this.boss.hp - overflow);
      hitColor = '#38bdf8';
      if (this.boss.kind === 'aegis_carrier' && this.boss.shieldHp <= 0) {
        this.aegisShieldBreachTimer = 3.5;
        const core = this.boss.parts.find((p) => p.kind === 'carrier_core');
        if (core && !core.exposed) {
          core.exposed = true;
          this.spawnFloatingText(this.boss.x, this.boss.y - 24, 'SHIELDS BREACHED!', '#38bdf8', 1.15, 1);
        }
      }
    } else {
      this.boss.hp = Math.max(0, this.boss.hp - finalDmg);
      this.nodeTelemetry.bulletsHit += 1;
      this.nodeTelemetry.lastHitAt = this.elapsedSeconds;
      this.nodeTelemetry.bossDamageDealt += finalDmg;
    }

    this.boss.hitFlash = 0.06;
    this.recordDamage(finalDmg, finalCrit);
    this.spawnDamageNumber(hitX, hitY - 8, finalDmg, finalCrit, hitColor);
    this.spawnSparks(hitX, hitY, hitColor ?? '#cbd5e1', 2);
    this.audio.playHit(finalCrit);

    if (this.boss && !this.boss.defeated && this.boss.kind === 'helios_zero') {
      if (this.boss.phase === 1 && this.boss.hp <= this.boss.maxHp * 0.68) {
        this.transitionHeliosPhase2(false);
      }
      if (this.boss.phase < 3 && this.boss.hp <= this.boss.maxHp * 0.35 && this.boss.hp > 0) {
        this.transitionHeliosPhase3();
      }
    }

    if (element !== null && !this.boss.defeated && this.boss.hp > 0) {
      this.applyElementToBoss(
        this.boss,
        element,
        finalDmg,
        hitX,
        hitY,
        finalCrit >= 1,
        this.getStatusPotencyMult(source),
        fromCombo
      );
    }

    if (this.boss && !this.boss.defeated && this.boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private defeatBoss(): void {
    if (!this.boss || this.boss.defeated) return;
    const boss = this.boss;
    boss.defeated = true;
    boss.laser.active = false;
    if (boss.secondaryLaser) boss.secondaryLaser.active = false;
    this.sniperBeams = [];
    this.orbitalStrikes = [];
    this.prismRays = [];
    this.enemyProjectiles = [];
    this.enemyLasers = [];
    for (const enemy of this.enemies) {
      this.spawnSparks(enemy.x, enemy.y, '#ff7b00', 8);
    }
    this.enemies = [];

    this.stats.score += boss.kind === 'helios_zero' ? 5000 : boss.kind === 'aegis_carrier' ? 3500 : 2500;
    this.addScrap(Math.round(50 * this.getTotalScrapMult()));
    this.audio.playExplosion(true);
    this.addShake(12, 0.38);

    if (boss.kind === 'helios_zero') {
      this.spawnSparks(boss.x, boss.y, '#fbbf24', 52);
      this.spawnSparks(boss.x, boss.y, '#c084fc', 36);
      this.rings.push({
        x: boss.x,
        y: boss.y,
        radius: 18,
        maxRadius: 190,
        color: '#fbbf24',
        life: 0.55,
        maxLife: 0.55,
        lineWidth: 6,
      });
      // Boss Scrap is now awarded cleanly via the scaled End-of-Node Boss Bounty!
      const effMaxHp = this.mods.heroMaxHp;
      const bossHeal = Math.round(effMaxHp * 0.4);
      this.heroHp = Math.min(effMaxHp, this.heroHp + bossHeal);
      this.spawnFloatingText(this.playerX, PLAYER_Y - 56, `BOSS BOUNTY +${bossHeal} HP`, '#22c55e', 1.15, 2);
      const legWeapon = generateWeapon({
        forcedLevel: getBaseNodeWeaponLevel(this.currentDepth, this.currentSector) + 2,
        forcedRarity: 'legendary',
        source: 'boss',
        depth: this.currentDepth,
        sector: this.currentSector,
        lootLuckBonus: this.getTotalLootLuck(),
        lootGuard: this.lootGuard,
      });
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'weapon',
        x: Math.max(ROAD_LEFT + 44, Math.min(ROAD_RIGHT - 44, boss.x)),
        y: boss.y,
        vx: 0,
        vy: 82,
        weapon: legWeapon,
        scrapAmount: legWeapon.salvageValue,
        rarity: 'legendary',
        pulse: 0,
        collected: false,
        magnetized: false,
      });

      this.nodeOutroKind = 'boss_explode';
      this.nodeOutroDuration = 2.8;
      this.nodeOutroTimer = 2.8;
      this.bossBlastCooldown = 0.2;
      this.phaseLabel = 'HELIOS-ZERO SHATTERED';
      this.showBanner('HELIOS-ZERO SHATTERED!', 'THE SOLAR VAULT IS YOURS', '#fbbf24', 2.8);
      this.audio.playCampaignVictory();
    } else if (boss.kind === 'aegis_carrier') {
      this.spawnSparks(boss.x, boss.y, '#38bdf8', 48);
      this.spawnSparks(boss.x, boss.y, '#5eead4', 28);
      this.rings.push({
        x: boss.x,
        y: boss.y,
        radius: 16,
        maxRadius: 155,
        color: '#38bdf8',
        life: 0.45,
        maxLife: 0.45,
        lineWidth: 5,
      });
      this.nodeOutroKind = 'boss_explode';
      this.nodeOutroDuration = 2.2;
      this.nodeOutroTimer = 2.2;
      this.bossBlastCooldown = 0.22;
      this.phaseLabel = 'AEGIS CARRIER DESTROYED';
      this.showBanner('AEGIS CARRIER DESTROYED!', 'ORBITAL CAUSEWAY SECURED', '#38bdf8', 2.2);
      this.audio.playVictory();
    } else {
      this.spawnSparks(boss.x, boss.y, '#ff7b00', 48);
      this.rings.push({
        x: boss.x,
        y: boss.y,
        radius: 16,
        maxRadius: 150,
        color: '#ff7b00',
        life: 0.45,
        maxLife: 0.45,
        lineWidth: 5,
      });
      this.nodeOutroKind = 'boss_explode';
      this.nodeOutroDuration = 2.2;
      this.nodeOutroTimer = 2.2;
      this.bossBlastCooldown = 0.22;
      this.phaseLabel = 'WAR-RIG DESTROYED';
      this.showBanner('WAR-RIG DESTROYED!', 'INTERCHANGE SECURED', '#ff7b00', 2.2);
      this.audio.playVictory();
    }

    this.magnetizeAllDrops();
    this.victorySoundPlayed = true;
    this.emitHud();
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss || boss.defeated) return;

    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    for (const part of boss.parts) {
      if (part.hitFlash > 0) part.hitFlash -= dt;
      if (part.deflectFlash && part.deflectFlash > 0) {
        part.deflectFlash = Math.max(0, part.deflectFlash - dt);
      }
    }

    const cryoSlow =
      boss.status && boss.status.cryoTimer > 0
        ? 1 - ELEMENT_STATUS_CONFIG.cryo.bossSlowPct
        : 1;
    const bossCadence = this.getHeatEffects().bossCadenceMult;
    const effDt = dt * cryoSlow;

    // Enter smoothly to targetY
    if (boss.y < boss.targetY && (!boss.ramState || boss.ramState === 'idle')) {
      boss.y += (boss.targetY - boss.y) * Math.min(1, dt * 3.2) + 40 * dt;
      if (boss.y > boss.targetY) boss.y = boss.targetY;
      return;
    }

    // Gentle strafe across the upper highway (paused while War-Rig lines up a Prow Ram)
    if (!boss.ramState || boss.ramState === 'idle') {
      boss.strafePhase += effDt * (boss.phase >= 2 ? 1.15 : 0.8);
      boss.x = ROAD_CENTER + Math.sin(boss.strafePhase) * 38;
    }

    // -------- ACT 2 BOSS: AEGIS ORBITAL CARRIER --------
    if (boss.kind === 'aegis_carrier') {
      const pylonsAlive = boss.parts.filter(
        (p) =>
          (p.kind === 'left_shield_pylon' || p.kind === 'right_shield_pylon') && !p.destroyed
      ).length;
      const podsAlive = boss.parts.filter(
        (p) => (p.kind === 'left_missile_pod' || p.kind === 'right_missile_pod') && !p.destroyed
      ).length;
      const core = boss.parts.find((p) => p.kind === 'carrier_core');

      if (pylonsAlive > 0 && !boss.defeated && this.aegisShieldBreachTimer <= 0) {
        boss.shieldHp = Math.min(boss.maxShieldHp, boss.shieldHp + boss.maxShieldHp * 0.045 * dt);
      }
      if (core) {
        if (pylonsAlive === 0) {
          core.exposed = true;
          if (boss.phase < 2) {
            boss.phase = 2;
            boss.shieldHp = 0;
            this.showBanner(
              'SHIELD PYLONS DOWN — CORE EXPOSED!',
              'REGEN OFFLINE · FOCUS CARRIER CORE',
              '#38bdf8',
              2.6
            );
          }
        } else {
          core.exposed = boss.shieldHp <= 0;
        }
      }

      // Process queued cascading Orbital Strike wave beats
      if (boss.cascadeStrikes && boss.cascadeStrikes.length > 0) {
        for (let ci = boss.cascadeStrikes.length - 1; ci >= 0; ci--) {
          boss.cascadeStrikes[ci].delay -= dt;
          if (boss.cascadeStrikes[ci].delay <= 0) {
            this.spawnOrbitalStrike(boss.cascadeStrikes[ci].lane, 1.0);
            boss.cascadeStrikes.splice(ci, 1);
          }
        }
      }

      // Active Dual-Lane Stationary Orbital Ion Beams (always leaving 1 lane safe!)
      const laser = boss.laser;
      const secLaser = boss.secondaryLaser;
      if (laser.active) {
        laser.timer -= dt;
        if (secLaser && secLaser.active) secLaser.timer = laser.timer;
        if (laser.phase === 'telegraph') {
          if (laser.timer <= 0) {
            laser.phase = 'firing';
            laser.duration = 0.95;
            laser.timer = 0.95;
            laser.hitCooldown = 0;
            if (secLaser && secLaser.active) {
              secLaser.phase = 'firing';
              secLaser.duration = 0.95;
              secLaser.timer = 0.95;
              secLaser.hitCooldown = 0;
            }
            this.audio.playLaserFire();
            this.addShake(4.8, 0.18);
          }
        } else {
          const beams = secLaser && secLaser.active ? [laser, secLaser] : [laser];
          for (const beam of beams) {
            if (beam.hitCooldown > 0) beam.hitCooldown -= dt;
            if (
              beam.hitCooldown <= 0 &&
              Math.abs(this.playerX - beam.laneX) <= beam.width / 2 + 12
            ) {
              beam.hitCooldown = 0.45;
              this.applySquadDamage(0, beam.damagePerHit, true);
            }
          }
          if (laser.timer <= 0) {
            laser.active = false;
            if (secLaser) secLaser.active = false;
            boss.attackCooldown = (boss.phase >= 2 ? 2.6 : 3.2) * bossCadence;
          }
        }
      } else {
        boss.attackCooldown -= effDt;
        if (boss.attackCooldown <= 0) {
          const pat = (boss.attackPatternIndex ?? 0) % 3;
          boss.attackPatternIndex = pat + 1;

          if (pat === 0) {
            // Move 0: Dual Stationary Orbital Ion Columns
            const [l1, l2] = this.pickSafeLanesForStrike(2, true);
            const x1 = getLaneCenter(l1);
            const x2 = getLaneCenter(l2);
            laser.active = true;
            laser.phase = 'telegraph';
            laser.duration = 1.3;
            laser.timer = 1.3;
            laser.startX = x1;
            laser.endX = x1;
            laser.laneX = x1;
            laser.width = 58;
            if (secLaser) {
              secLaser.active = true;
              secLaser.phase = 'telegraph';
              secLaser.duration = 1.3;
              secLaser.timer = 1.3;
              secLaser.startX = x2;
              secLaser.endX = x2;
              secLaser.laneX = x2;
              secLaser.width = 58;
            }
            this.audio.playOrbitalWarning();
          } else if (pat === 1) {
            // Move 1: Cascading 3-Beat Orbital Strike Wave
            const forward = Math.random() < 0.5;
            const order: LaneIndex[] = forward ? [0, 1, 2] : [2, 1, 0];
            boss.cascadeStrikes = order.map((lane, idx) => ({ lane, delay: idx * 0.38 }));
            boss.attackCooldown = (boss.phase >= 2 ? 2.8 : 3.5) * bossCadence;
            this.audio.playOrbitalWarning();
          } else {
            // Move 2: Shield Pylon Drone Squadron + 2-Lane Pincer Strike
            if (
              this.countEnemiesByKind('shield_pylon_drone') < 2 &&
              (pylonsAlive > 0 || podsAlive > 0)
            ) {
              const addLv = this.getCurrentEnemyLevel();
              const spawnCount = Math.min(2 - this.countEnemiesByKind('shield_pylon_drone'), boss.phase >= 2 ? 2 : 1);
              for (let k = 0; k < spawnCount; k++) {
                const lx = getLaneCenter(k === 0 ? 0 : 2);
                this.spawnEnemy('shield_pylon_drone', lx, boss.y + 40, addLv);
              }
            }
            for (const lane of this.pickSafeLanesForStrike(2, true)) {
              this.spawnOrbitalStrike(lane, 1.0);
            }
            boss.attackCooldown = (boss.phase >= 2 ? 2.6 : 3.4) * bossCadence;
          }
        }
      }

      boss.supplyGateCooldown -= dt;
      if (boss.supplyGateCooldown <= 0) {
        boss.supplyGateCooldown = SECTOR_BOSS_CONFIG.supplyGateInterval;
        const lane: LaneIndex = Math.random() < 0.5 ? 0 : 2;
        const kind: GateKind = Math.random() < 0.55 ? 'troopers' : 'crit_chance';
        this.spawnFlipGate(lane, kind, null, true);
      }

      boss.spawnAddCooldown -= effDt;
      if (boss.spawnAddCooldown <= 0 && (pylonsAlive > 0 || podsAlive > 0)) {
        boss.spawnAddCooldown = 7.4;
        const sideLane: LaneIndex = Math.random() < 0.5 ? 0 : 2;
        const sideX = getLaneCenter(sideLane);
        const addLevel = this.getCurrentEnemyLevel();
        this.spawnEnemy('swarm_runner', sideX - 18, boss.y + 42, addLevel);
        this.spawnEnemy(Math.random() < 0.35 ? 'bomb_bot' : 'swarm_runner', sideX + 18, boss.y + 52, addLevel);
      }
      return;
    }

    // -------- ACT 3 BOSS: HELIOS-ZERO: THE VAULT SOVEREIGN --------
    if (boss.kind === 'helios_zero') {
      // Orbiting Mirror Shields
      for (const part of boss.parts) {
        if (part.kind === 'mirror_shield' && !part.destroyed) {
          const nextAngle = (part.orbitAngle ?? 0) + effDt * 1.15;
          part.orbitAngle = nextAngle;
          part.offsetX = Math.cos(nextAngle) * (part.orbitRadiusX ?? 98);
          part.offsetY = Math.sin(nextAngle) * (part.orbitRadiusY ?? 34) + 18;
        }
      }

      // Guard HP-threshold phase transitions (catches DoTs/combo splashes too)
      if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.68) {
        this.transitionHeliosPhase2(false);
      }
      if (boss.phase < 3 && boss.hp <= boss.maxHp * 0.35 && boss.hp > 0) {
        this.transitionHeliosPhase3();
      }

      // Process queued Radial Solar Orb Fan waves (Phase 2 & 3)
      if (boss.orbWavesLeft && boss.orbWavesLeft > 0) {
        boss.orbVolleyCooldown = (boss.orbVolleyCooldown ?? 0) - dt;
        if (boss.orbVolleyCooldown <= 0) {
          const isSecondWave = boss.orbWavesLeft === 1;
          const orbCount = isSecondWave ? 4 : 5;
          const spreadSpan = isSecondWave ? 240 : 300;
          const dmg = Math.round(boss.laser.damagePerHit * 0.8);
          for (let k = 0; k < orbCount; k++) {
            const t = orbCount > 1 ? k / (orbCount - 1) : 0.5;
            const vx = -spreadSpan * 0.5 + t * spreadSpan;
            const vy = (210 + (1 - Math.abs(t - 0.5) * 2) * 25) * BALANCE.laneSpeedScale;
            this.spawnEnemyProjectile({
              kind: 'solar_orb',
              x: boss.x,
              y: boss.y + 30,
              vx,
              vy,
              radius: 10,
              damage: dmg,
              hp: 0,
              color: '#fbbf24',
              accentColor: '#c084fc',
            });
          }
          this.audio.playLaserFire();
          boss.orbWavesLeft -= 1;
          boss.orbVolleyCooldown = 0.65;
        }
      }

      // Active lasers (Golden Corona sweep or Phase 3 Dual Ion Columns)
      const laser = boss.laser;
      const secLaser = boss.secondaryLaser;
      if (laser.active) {
        laser.timer -= dt;
        if (secLaser && secLaser.active) secLaser.timer = laser.timer;
        if (laser.phase === 'telegraph') {
          if (laser.timer <= 0) {
            laser.phase = 'firing';
            const fireDur = boss.phase >= 2 ? 0.9 : 1.05;
            laser.duration = fireDur;
            laser.timer = fireDur;
            laser.hitCooldown = 0;
            if (secLaser && secLaser.active) {
              secLaser.phase = 'firing';
              secLaser.duration = fireDur;
              secLaser.timer = fireDur;
              secLaser.hitCooldown = 0;
            }
            this.audio.playLaserFire();
            this.addShake(boss.phase >= 3 ? 5.2 : 4.2, 0.16);
          }
        } else {
          const progress = 1 - Math.max(0, laser.timer / Math.max(0.01, laser.duration));
          laser.laneX = laser.startX + (laser.endX - laser.startX) * progress;
          if (secLaser && secLaser.active) {
            secLaser.laneX = secLaser.startX + (secLaser.endX - secLaser.startX) * progress;
          }
          const beams = secLaser && secLaser.active ? [laser, secLaser] : [laser];
          for (const beam of beams) {
            if (beam.hitCooldown > 0) beam.hitCooldown -= dt;
            if (
              beam.hitCooldown <= 0 &&
              Math.abs(this.playerX - beam.laneX) <= beam.width / 2 + 12
            ) {
              beam.hitCooldown = 0.45;
              this.applySquadDamage(0, beam.damagePerHit, true);
            }
          }
          if (laser.timer <= 0) {
            laser.active = false;
            if (secLaser) secLaser.active = false;
            boss.attackCooldown = (boss.phase >= 3 ? 2.2 : 2.55) * bossCadence;
          }
        }
      } else {
        boss.attackCooldown -= effDt;
        if (boss.attackCooldown <= 0 && !(boss.orbWavesLeft && boss.orbWavesLeft > 0)) {
          if (boss.phase === 1) {
            // Phase 1: Mirror Prism Crossfire
            this.spawnBossPrismCross(boss, boss.laser.damagePerHit);
            boss.attackCooldown = 2.8 * bossCadence;
          } else if (boss.phase === 2) {
            // Phase 2: Alternate Twin Radial Solar Orb Fan & Golden Corona Sweep
            const pat = (boss.attackPatternIndex ?? 0) % 2;
            boss.attackPatternIndex = pat + 1;
            if (pat === 0) {
              boss.orbWavesLeft = 2;
              boss.orbVolleyCooldown = 0.05;
              boss.attackCooldown = 2.6 * bossCadence;
            } else {
              const leftToRight = Math.random() < 0.5;
              laser.active = true;
              laser.phase = 'telegraph';
              laser.duration = 1.05;
              laser.timer = 1.05;
              laser.startX = leftToRight ? ROAD_LEFT + 62 : ROAD_RIGHT - 62;
              laser.endX = leftToRight ? ROAD_RIGHT - 78 : ROAD_LEFT + 78;
              laser.laneX = laser.startX;
              laser.width = 58;
              if (secLaser) secLaser.active = false;
              this.audio.playSniperTelegraph();
            }
          } else {
            // Phase 3: Dyson Singularity — Cross Prism + Strikes / Twin Solar Orbs / Dual Ion Columns
            const pat = (boss.attackPatternIndex ?? 0) % 3;
            boss.attackPatternIndex = pat + 1;
            if (pat === 0) {
              this.pushRing({
                x: boss.x,
                y: boss.y,
                radius: 16,
                maxRadius: 185,
                color: '#fbbf24',
                life: 0.55,
                maxLife: 0.55,
                lineWidth: 5,
              });
              this.pushRing({
                x: boss.x,
                y: boss.y,
                radius: 10,
                maxRadius: 120,
                color: '#c084fc',
                life: 0.42,
                maxLife: 0.42,
                lineWidth: 3.5,
              });
              this.addShake(5.0, 0.18);
              this.spawnBossPrismCross(boss, boss.laser.damagePerHit);
              for (const lane of this.pickSafeLanesForStrike(2, true)) {
                this.spawnOrbitalStrike(lane, 1.0);
              }
              boss.attackCooldown = 2.9 * bossCadence;
            } else if (pat === 1) {
              boss.orbWavesLeft = 2;
              boss.orbVolleyCooldown = 0.05;
              boss.attackCooldown = 2.4 * bossCadence;
            } else if (secLaser) {
              const [l1, l2] = this.pickSafeLanesForStrike(2, true);
              const x1 = getLaneCenter(l1);
              const x2 = getLaneCenter(l2);
              laser.active = true;
              laser.phase = 'telegraph';
              laser.duration = 1.2;
              laser.timer = 1.2;
              laser.startX = x1;
              laser.endX = x1;
              laser.laneX = x1;
              laser.width = 58;
              secLaser.active = true;
              secLaser.phase = 'telegraph';
              secLaser.duration = 1.2;
              secLaser.timer = 1.2;
              secLaser.startX = x2;
              secLaser.endX = x2;
              secLaser.laneX = x2;
              secLaser.width = 58;
              this.audio.playOrbitalWarning();
            }
          }
        }
      }

      // Overclockable Supply Gates in Phase 2+ (every 7.5s); lighter cadence in Phase 1
      boss.supplyGateCooldown -= dt;
      if (boss.supplyGateCooldown <= 0) {
        boss.supplyGateCooldown = boss.phase >= 2 ? 7.5 : 10.0;
        const lane: LaneIndex = Math.random() < 0.5 ? 0 : 2;
        const kind: GateKind = Math.random() < 0.55 ? 'troopers' : 'crit_chance';
        this.spawnFlipGate(lane, kind, null, true);
        if (boss.phase >= 2) {
          const spawned = this.gates[this.gates.length - 1];
          if (spawned) spawned.overclockEligible = true;
        }
      }

      return;
    }

    // -------- ACT 1 BOSS: OUTRUN WAR-RIG MK-IV --------
    const leftTurret = boss.parts.find((p) => p.kind === 'left_turret');
    const rightTurret = boss.parts.find((p) => p.kind === 'right_turret');
    const armorPod = boss.parts.find((p) => p.kind === 'armor_pod');
    const turretsAlive =
      (leftTurret && !leftTurret.destroyed ? 1 : 0) +
      (rightTurret && !rightTurret.destroyed ? 1 : 0);

    // 1. Active Turret Artillery Barrage bursts
    if (boss.volleyShotsLeft && boss.volleyShotsLeft > 0) {
      boss.volleyCooldown = (boss.volleyCooldown ?? 0) - dt;
      if (boss.volleyCooldown <= 0) {
        const allLanes: LaneIndex[] = [0, 1, 2];
        const safeLane = boss.volleySafeLane ?? 1;
        const targets = allLanes.filter((l) => l !== safeLane);
        const dmg = Math.round(boss.laser.damagePerHit * 0.85);
        const maxShots = turretsAlive >= 2 ? 2 : 1;
        for (let t = 0; t < maxShots && t < targets.length; t++) {
          const lane = turretsAlive === 1 ? targets[boss.volleyShotsLeft % targets.length] : targets[t];
          const originX =
            turretsAlive === 0
              ? boss.x
              : t === 0 && leftTurret && !leftTurret.destroyed
                ? boss.x + leftTurret.offsetX
                : rightTurret && !rightTurret.destroyed
                  ? boss.x + rightTurret.offsetX
                  : boss.x;
          const targetX = getLaneCenter(lane);
          this.spawnEnemyProjectile({
            kind: 'artillery_shell',
            x: originX,
            y: boss.y + 34,
            vx: (targetX - originX) * 0.72,
            vy: 235 * BALANCE.laneSpeedScale,
            radius: 11,
            damage: dmg,
            hp: 0,
            color: '#ff2e63',
            accentColor: '#fde047',
          });
        }
        this.audio.playExplosion(false);
        boss.volleyShotsLeft -= 1;
        boss.volleyCooldown = 0.32;
      }
    }

    // 2. Active Armor Prow Ram Charge
    const ramState = boss.ramState ?? 'idle';
    if (ramState !== 'idle') {
      boss.ramTimer = (boss.ramTimer ?? 0) - dt;
      const dur = Math.max(0.01, boss.ramDuration ?? 1);
      const p = Math.min(1, Math.max(0, 1 - boss.ramTimer / dur));
      if (ramState === 'telegraph') {
        const destX = boss.ramLaneX ?? ROAD_CENTER;
        boss.x += (destX - boss.x) * Math.min(1, dt * 6.5);
        if (boss.ramTimer <= 0) {
          boss.ramState = 'charging';
          boss.ramTimer = 0.52;
          boss.ramDuration = 0.52;
          boss.ramHasHit = false;
          this.audio.playExplosion(false);
        }
      } else if (ramState === 'charging') {
        const eased = p * p;
        boss.y = boss.targetY + (PLAYER_Y - 58 - boss.targetY) * eased;
        if (
          !boss.ramHasHit &&
          boss.y >= PLAYER_Y - 115 &&
          Math.abs(this.playerX - boss.x) <= boss.w * 0.28 + 18
        ) {
          boss.ramHasHit = true;
          this.applySquadDamage(0, Math.round(boss.laser.damagePerHit * 1.15), true);
          this.addShake(8, 0.22);
        }
        if (boss.ramTimer <= 0) {
          boss.ramState = 'returning';
          boss.ramTimer = 0.72;
          boss.ramDuration = 0.72;
        }
      } else if (ramState === 'returning') {
        const eased = 1 - (1 - p) * (1 - p);
        boss.y = PLAYER_Y - 58 + (boss.targetY - (PLAYER_Y - 58)) * eased;
        if (boss.ramTimer <= 0) {
          boss.y = boss.targetY;
          boss.ramState = 'idle';
          boss.attackCooldown = (boss.phase >= 2 ? 2.2 : 2.9) * bossCadence;
        }
      }
    } else if (!(boss.volleyShotsLeft && boss.volleyShotsLeft > 0)) {
      boss.attackCooldown -= effDt;
      if (boss.attackCooldown <= 0) {
        const pat = (boss.attackPatternIndex ?? 0) % 3;
        boss.attackPatternIndex = pat + 1;

        if (pat === 0) {
          // Move 0: Turret Artillery Barrage
          const safeChoices: LaneIndex[] = [0, 1, 2];
          boss.volleySafeLane = safeChoices[Math.floor(Math.random() * safeChoices.length)];
          boss.volleyShotsLeft = boss.phase >= 2 ? 4 : 3;
          boss.volleyCooldown = 0.05;
          boss.attackCooldown = (boss.phase >= 2 ? 2.5 : 3.2) * bossCadence;
          this.audio.playSniperTelegraph();
        } else if (pat === 1) {
          // Move 1: Rolling Highway Mines (shootable!)
          const lanes = this.pickSafeLanesForStrike(2, true);
          const mineHp = Math.max(90, Math.round(this.getHybridScaleDps() * 0.35));
          const mineDmg = Math.round(boss.laser.damagePerHit * 0.95);
          for (const lane of lanes) {
            this.spawnEnemyProjectile({
              kind: 'rolling_mine',
              x: getLaneCenter(lane),
              y: boss.y + 42,
              vx: 0,
              vy: 135 * BALANCE.laneSpeedScale,
              radius: 18,
              damage: mineDmg,
              hp: mineHp,
              color: '#f97316',
              accentColor: '#fde047',
            });
          }
          this.audio.playOrbitalWarning();
          boss.attackCooldown = (boss.phase >= 2 ? 2.4 : 3.0) * bossCadence;
        } else {
          // Move 2: Armor Prow Ram Charge (while armor_pod lives; otherwise quick Rolling Mine)
          if (armorPod && !armorPod.destroyed) {
            boss.ramState = 'telegraph';
            boss.ramTimer = 1.35;
            boss.ramDuration = 1.35;
            boss.ramLaneX = getLaneCenter(this.getPlayerLane());
            boss.ramHasHit = false;
            this.audio.playSniperTelegraph();
          } else {
            const lane = this.getPlayerLane();
            const mineHp = Math.max(90, Math.round(this.getHybridScaleDps() * 0.32));
            this.spawnEnemyProjectile({
              kind: 'rolling_mine',
              x: getLaneCenter(lane),
              y: boss.y + 42,
              vx: 0,
              vy: 145 * BALANCE.laneSpeedScale,
              radius: 18,
              damage: Math.round(boss.laser.damagePerHit * 0.95),
              hp: mineHp,
              color: '#f97316',
              accentColor: '#fde047',
            });
            boss.attackCooldown = 1.6 * bossCadence;
          }
        }
      }
    }

    // Periodic mid-fight supply Flip-Gate (keeps DPS triage active during Boss!)
    boss.supplyGateCooldown -= dt;
    if (boss.supplyGateCooldown <= 0) {
      boss.supplyGateCooldown = SECTOR_BOSS_CONFIG.supplyGateInterval;
      const lane: LaneIndex = Math.random() < 0.5 ? 0 : 2;
      const kind: GateKind = Math.random() < 0.55 ? 'troopers' : 'crit_chance';
      this.spawnFlipGate(lane, kind, null, true);
    }

    // Occasional flank drones / bomb-bots if turrets remain alive
    boss.spawnAddCooldown -= effDt;
    if (boss.spawnAddCooldown <= 0 && turretsAlive > 0) {
      boss.spawnAddCooldown = SECTOR_BOSS_CONFIG.addSpawnInterval;
      const sideLane: LaneIndex = Math.random() < 0.5 ? 0 : 2;
      const sideX = getLaneCenter(sideLane);
      const addLevel = this.getCurrentEnemyLevel();
      this.spawnEnemy(Math.random() < 0.35 ? 'bomb_bot' : 'swarm_runner', sideX - 18, boss.y + 42, addLevel);
      this.spawnEnemy('swarm_runner', sideX + 18, boss.y + 52, addLevel);
    }
  }

  // ==================== 3-LANE ZONE TIMELINE DIRECTOR (1 Horde + 2 Power-Up Options) ====================

  private getThreeLaneSetup(): {
    hordeLane: LaneIndex;
    powerLaneA: LaneIndex;
    powerLaneB: LaneIndex;
    hordeX: number;
    powerAX: number;
    powerBX: number;
  } {
    const hordeLane = this.activeHordeLane;
    const allLanes: LaneIndex[] = [0, 1, 2];
    const powerLanes = allLanes.filter((l) => l !== hordeLane);
    const powerLaneA = powerLanes[0];
    const powerLaneB = powerLanes[1];
    return {
      hordeLane,
      powerLaneA,
      powerLaneB,
      hordeX: getLaneCenter(hordeLane),
      powerAX: getLaneCenter(powerLaneA),
      powerBX: getLaneCenter(powerLaneB),
    };
  }

  private hasActiveStructureInLane(lane: LaneIndex): boolean {
    const cx = getLaneCenter(lane);
    for (const g of this.gates) {
      if (!g.consumed && !g.lockedOut && g.lane === lane && g.y < PLAYER_Y - 16) return true;
    }
    for (const c of this.crates) {
      if (!c.broken && Math.abs(c.x - cx) < LANE_W * 0.45 && c.y < PLAYER_Y - 16) return true;
    }
    for (const b of this.barriers) {
      if (!b.broken && Math.abs(b.x - cx) < LANE_W * 0.45 && b.y < PLAYER_Y - 16) return true;
    }
    return false;
  }

  private hasUpperHighwayGate(yThreshold = 310): boolean {
    for (const g of this.gates) {
      if (!g.consumed && !g.lockedOut && g.y < yThreshold) return true;
    }
    return false;
  }

  private getActiveGateCount(): number {
    let count = 0;
    for (const g of this.gates) {
      if (!g.consumed && !g.lockedOut) count += 1;
    }
    return count;
  }

  private advanceLaneRotation(): void {
    this.laneWaveCounter += 1;
    // Hold the Horde lane steady for 5 waves and only rotate into a lane that has no active gates/crates
    if (this.laneWaveCounter >= 5) {
      const rotation: LaneIndex[] = [2, 0, 1];
      const curIdx = rotation.indexOf(this.activeHordeLane);
      for (let step = 1; step < rotation.length; step++) {
        const candidate = rotation[(curIdx + step) % rotation.length];
        if (!this.hasActiveStructureInLane(candidate)) {
          this.activeHordeLane = candidate;
          this.laneWaveCounter = 0;
          break;
        }
      }
    }
  }

  private updateZoneDirector(dt: number): void {
    if (this.boss) return;

    const heat = this.getHeatEffects();
    const density = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind,
      heat.enemyDensityMult
    );
    const cadenceMult = BALANCE.fillerIntervalScale / 0.75;

    // Trigger scripted timeline beats in exact order
    while (
      this.timelineIndex < this.currentTimeline.length &&
      this.elapsedSeconds >= this.currentTimeline[this.timelineIndex].atSeconds
    ) {
      const ev = this.currentTimeline[this.timelineIndex];
      this.timelineIndex += 1;
      this.executeTimelineEvent(ev);
      // Partial cooldown cap keeps waves overlapping continuously instead of resetting dead gaps!
      this.fillerCooldown = Math.min(
        this.fillerCooldown,
        Math.max(0.78, density.fillerInterval * 0.55 * cadenceMult)
      );
    }

    // 10-second warning before Exit Interchange arrives on non-boss combat nodes
    if (
      !this.currentEncounter.hasBoss &&
      !this.finishWarningShown &&
      this.elapsedSeconds >= Math.max(0, this.currentNodeDuration - 10)
    ) {
      this.finishWarningShown = true;
      const actInfo = getActConfig(this.currentSector);
      const actBadge = this.formatActBadge(actInfo.act, actInfo.isEndless);
      this.phaseLabel = `${actBadge} D${this.currentDepth} · FINAL STRETCH · LV.${this.getCurrentEnemyLevel()}`;
      this.showBanner('EXIT INTERCHANGE AHEAD', 'CLEAR THE LANE — FINAL 10 SECONDS', '#22d3ee', 1.9);
    }

    // Check clean completion for non-boss combat nodes (Highway Clash, Elite Convoy, Vault Heist)
    if (
      !this.currentEncounter.hasBoss &&
      this.timelineIndex >= this.currentTimeline.length &&
      this.elapsedSeconds >= this.currentNodeDuration
    ) {
      if (!this.nodeTimelineDone) {
        this.nodeTimelineDone = true;
        this.nodeSweepTimer = 5.5;
        this.magnetizeAllDrops();
        if (this.enemies.length > 0) {
          this.showBanner('FINAL HOSTILES!', 'CLEAR LANE FOR EXIT GATE', '#fbbf24', 1.8);
        }
      } else {
        this.nodeSweepTimer -= dt;
        this.magnetizeAllDrops();
      }
      const objectivesMet =
        !this.currentEncounter.hasMiniBoss || this.miniBossDefeated;
      if (
        this.state === 'playing' &&
        ((this.enemies.length === 0 && this.drops.length === 0 && objectivesMet) ||
          this.nodeSweepTimer <= 0)
      ) {
        this.beginVictoryCruise();
      }
      return;
    }

    // Continuous lively 3-lane triage waves with board-floor acceleration (eliminates sparse highway gaps!)
    const activeCap = Math.max(BALANCE.maxActiveEnemies, density.maxActiveEnemies);
    if (!this.boss && !this.nodeTimelineDone) {
      if (this.enemies.length === 0) {
        this.fillerCooldown = Math.min(this.fillerCooldown, 0.45);
      }
      this.fillerCooldown -= dt * (this.enemies.length < density.minBoardFloor ? 2.4 : 1.0);
    } else {
      this.fillerCooldown -= dt;
    }
    if (this.armoredCrateCooldown > 0) {
      this.armoredCrateCooldown = Math.max(0, this.armoredCrateCooldown - dt);
    }
    if (this.gateWaveCooldown > 0) {
      this.gateWaveCooldown = Math.max(0, this.gateWaveCooldown - dt);
    }
    if (
      this.fillerCooldown <= 0 &&
      this.enemies.length < activeCap &&
      !this.boss &&
      (this.currentEncounter.hasBoss || this.elapsedSeconds < this.currentNodeDuration - 4.5)
    ) {
      const isVault = this.currentNodeKind === 'vault_heist';
      const scale = this.currentEncounter.difficultyMult * (0.95 + this.getPowerLevel() * 0.14);
      const enemyLevel = this.getCurrentEnemyLevel();
      this.fillerCooldown = Math.max(0.78, density.fillerInterval * cadenceMult);
      this.advanceLaneRotation();
      const { powerLaneA, powerLaneB, hordeX, powerAX, powerBX } = this.getThreeLaneSetup();
      const roll = Math.random();
      const dualLane = !isVault && Math.random() < density.dualLaneChance;
      const tripleLane = dualLane && Math.random() < density.tripleLaneChance;
      const secondaryLane = Math.random() < 0.5 ? powerLaneA : powerLaneB;
      const secondaryX = secondaryLane === powerLaneA ? powerAX : powerBX;
      const tertiaryLane = secondaryLane === powerLaneA ? powerLaneB : powerLaneA;
      const tertiaryX = tertiaryLane === powerLaneA ? powerAX : powerBX;
      const mainCount = dualLane
        ? Math.max(4, Math.round(density.runnersPerWave * 0.78))
        : density.runnersPerWave;
      const secondaryCount = Math.max(4, Math.round(density.runnersPerWave * 0.68));
      const tertiaryCount = Math.max(3, Math.round(density.runnersPerWave * 0.48));
      const spawnExtraBomb = Math.random() < density.bombBotChance;

      if (Math.random() < density.picketChance) {
        this.spawnLanePicket(
          dualLane ? tertiaryLane : secondaryLane,
          enemyLevel,
          density.picketCount,
          density.overchargedChance
        );
      }

      if (heat.barrierSpawnBonus > 0 && Math.random() < heat.barrierSpawnBonus) {
        this.spawnShieldBarrier(Math.random() < 0.5 ? powerAX : powerBX, -30, scale);
      }

      const gateStage = getGateStageProfile(enemyLevel);
      const allowFillerGates = this.gateWaveCooldown <= 0 && !this.hasUpperHighwayGate(320);

      if (isVault) {
        // Unique Vault Heist Gold-Rush wave: pre-flipped Gold Overclock Gate + Vault Guardian escort + rare high-tier crate!
        if (allowFillerGates) {
          this.spawnFlipGate(powerLaneA, Math.random() < 0.45 ? 'troopers' : this.pickStatGateKind(), null, false);
          if (this.armoredCrateCooldown <= 0) {
            const rarity = rollRarity(
              {
                depth: this.currentDepth,
                sector: this.currentSector,
                source: 'vault',
                lootLuck: this.getTotalLootLuck(),
              },
              this.lootGuard
            );
            this.spawnShieldBarrier(powerBX, -30, scale * 0.85);
            this.spawnCrate(powerLaneB, 'armored', rarity, scale, null, -104);
            this.armoredCrateCooldown = 14.0;
          } else if (!gateStage.singleGateFiller) {
            this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), null, false);
          }
          this.gateWaveCooldown = gateStage.gateWaveCooldown;
        }
        if (this.countEnemiesByKind('vault_guardian_mech') < 2) {
          this.spawnEnemy('vault_guardian_mech', hordeX, -58, enemyLevel);
        }
        this.spawnHordeColumn(
          hordeX,
          Math.max(3, Math.round(mainCount * 0.65)),
          enemyLevel,
          false,
          spawnExtraBomb,
          density.overchargedChance,
          0
        );
      } else if (roll < 0.62) {
        // Classic 3-lane triage: paced Upgrade Gate(s) vs Marching Horde Column!
        if (allowFillerGates) {
          if (gateStage.singleGateFiller) {
            const chosenLane = Math.random() < 0.5 ? powerLaneA : powerLaneB;
            this.spawnFlipGate(chosenLane, Math.random() < 0.55 ? 'troopers' : this.pickStatGateKind(), null, true);
          } else {
            this.spawnFlipGate(powerLaneA, 'troopers', null, true);
            this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), null, true);
          }
          this.gateWaveCooldown = gateStage.gateWaveCooldown;
        }
        this.spawnHordeColumn(
          hordeX,
          mainCount,
          enemyLevel,
          density.extraBruisers > 0 && Math.random() < 0.38,
          spawnExtraBomb,
          density.overchargedChance,
          Math.max(0, density.extraBruisers - 1)
        );
        const secondaryOpen = this.isLaneClearForStructure(secondaryLane, -60, 260);
        const tertiaryOpen = this.isLaneClearForStructure(tertiaryLane, -60, 260);
        if (dualLane && secondaryOpen) {
          this.spawnHordeColumn(
            secondaryX,
            secondaryCount,
            enemyLevel,
            false,
            Math.random() < density.bombBotChance * 0.6,
            density.overchargedChance
          );
        }
        if (tripleLane && tertiaryOpen) {
          this.spawnHordeColumn(tertiaryX, tertiaryCount, enemyLevel, false, false, density.overchargedChance);
        }
      } else if (roll < 0.78 && this.armoredCrateCooldown <= 0) {
        // Weapon Crate + optional Flip-Gate vs Marching Horde + Explosive Barrel! (paced by cooldown)
        const rarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'standard',
            lootLuck: this.getTotalLootLuck(),
          },
          this.lootGuard
        );
        if (allowFillerGates) {
          this.spawnFlipGate(powerLaneA, Math.random() < 0.55 ? 'troopers' : this.pickStatGateKind(), null, true);
          this.gateWaveCooldown = gateStage.gateWaveCooldown;
        }
        this.spawnCrate(powerLaneB, 'armored', rarity, scale, null, -58);
        this.armoredCrateCooldown = 16.0;
        this.spawnHordeColumn(
          hordeX,
          mainCount,
          enemyLevel,
          Math.random() < 0.45 || density.extraBruisers > 0,
          spawnExtraBomb,
          density.overchargedChance,
          density.extraBruisers
        );
        if (dualLane && this.isLaneClearForStructure(secondaryLane, -60, 260)) {
          this.spawnHordeColumn(secondaryX, secondaryCount, enemyLevel, false, false, density.overchargedChance);
        }
        if (tripleLane && this.isLaneClearForStructure(tertiaryLane, -60, 260)) {
          this.spawnHordeColumn(tertiaryX, tertiaryCount, enemyLevel, false, false, density.overchargedChance);
        }
        if (Math.random() < 0.55) {
          this.spawnBarrel(hordeX, -42, scale);
        }
      } else {
        // Heavy Bruiser Horde vs paced Power-Up Lane(s)
        if (allowFillerGates) {
          if (gateStage.singleGateFiller) {
            const chosenLane = Math.random() < 0.5 ? powerLaneA : powerLaneB;
            this.spawnFlipGate(chosenLane, Math.random() < 0.5 ? 'troopers' : 'damage', null, true);
          } else {
            this.spawnFlipGate(powerLaneA, 'troopers', null, true);
            this.spawnFlipGate(powerLaneB, 'damage', null, true);
          }
          this.gateWaveCooldown = gateStage.gateWaveCooldown;
        }
        this.spawnHordeColumn(
          hordeX,
          Math.max(5, mainCount - 1),
          enemyLevel,
          true,
          Math.random() < 0.45 || spawnExtraBomb,
          density.overchargedChance,
          density.extraBruisers
        );
        if (dualLane && this.isLaneClearForStructure(secondaryLane, -60, 260)) {
          this.spawnHordeColumn(
            secondaryX,
            secondaryCount,
            enemyLevel,
            density.extraBruisers >= 2,
            Math.random() < Math.max(0.3, density.bombBotChance),
            density.overchargedChance
          );
        }
        if (tripleLane && this.isLaneClearForStructure(tertiaryLane, -60, 260)) {
          this.spawnHordeColumn(tertiaryX, tertiaryCount, enemyLevel, false, false, density.overchargedChance);
        }
      }

      // Biome signature support/turret spawns in filler waves (capped at 2 active each)
      const fillerBiomeAct = getActConfig(this.currentSector).biomeAct;
      if (
        fillerBiomeAct === 2 &&
        Math.random() < 0.35 &&
        this.countEnemiesByKind('shield_pylon_drone') < 2
      ) {
        this.spawnEnemy('shield_pylon_drone', hordeX, -92, enemyLevel);
      } else if (
        fillerBiomeAct === 3 &&
        !isVault &&
        Math.random() < 0.3 &&
        this.countEnemiesByKind('solar_prism_turret') < 2
      ) {
        this.spawnEnemy(
          'solar_prism_turret',
          Math.random() < 0.5 ? powerAX : powerBX,
          -62,
          enemyLevel
        );
      }
    }
  }

  private executeTimelineEvent(ev: ZoneTimelineEvent): void {
    const heat = this.getHeatEffects();
    const density = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind,
      heat.enemyDensityMult
    );
    const enemyLevel = this.getCurrentEnemyLevel();
    const actInfo = getActConfig(this.currentSector);
    const actBadge = this.formatActBadge(actInfo.act, actInfo.isEndless);
    const biomeAct = actInfo.biomeAct;
    const normalizedLabel = ev.phaseLabel.replace(/^A\d+(?: OD)?\s*/, '');
    this.phaseLabel = `${actBadge} ${normalizedLabel} · LV.${enemyLevel}`;
    if (ev.bannerText) {
      const sub =
        ev.type === 'opening_gate_crate'
          ? `HOSTILES LV.${enemyLevel} · ${ev.bannerSubtext ?? 'SLIDE & SHRED'}`
          : ev.bannerSubtext ?? '';
      this.showBanner(ev.bannerText, sub, actInfo.config.palette.accent, 2.8);
    }

    const scale = ev.difficultyScale;
    const minRarity = ev.minRarity;
    const basePack = density.runnersPerWave;
    const oc = density.overchargedChance;
    this.advanceLaneRotation();
    const { powerLaneA, powerLaneB, hordeX, powerAX, powerBX } = this.getThreeLaneSetup();
    const gateStage = getGateStageProfile(enemyLevel);
    if (ev.type !== 'sector_boss') {
      this.gateWaveCooldown = Math.max(this.gateWaveCooldown, gateStage.gateWaveCooldown);
    }

    switch (ev.type) {
      case 'opening_gate_crate': {
        // Signature Opening 3-Lane Beat: Troopers Gate (L) + Weapon Crate (C) vs Marching Horde (R)!
        this.activeHordeLane = 2;
        const rarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'standard',
            lootLuck: this.getTotalLootLuck(),
            minRarity: clampEncounterFloor(minRarity, this.currentDepth, this.currentSector),
          },
          this.lootGuard
        );
        this.spawnFlipGate(0, 'troopers', null, true);
        this.spawnLanePicket(0, enemyLevel, density.picketCount, oc);
        this.spawnCrate(1, 'armored', rarity, scale, null, -60);
        this.spawnHordeColumn(getLaneCenter(2), basePack, enemyLevel, density.extraBruisers > 0, false, oc);
        break;
      }
      case 'swarm_and_gate': {
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), null, true);
        this.spawnLanePicket(powerLaneA, enemyLevel, density.picketCount, oc);
        this.spawnHordeColumn(hordeX, basePack + 1, enemyLevel, density.extraBruisers > 0, false, oc, Math.max(0, density.extraBruisers - 1));
        if (Math.random() < density.dualLaneChance) {
          this.spawnHordeColumn(powerBX, Math.max(4, Math.round(basePack * 0.62)), enemyLevel, false, false, oc);
        }
        break;
      }
      case 'barrel_ambush': {
        // Chain-detonatable barrels inside the Horde lane while 2 Power-Up gates tempt you!
        this.spawnFlipGate(powerLaneA, this.pickStatGateKind(), null, true);
        this.spawnFlipGate(powerLaneB, 'troopers', null, true);
        this.spawnBarrel(hordeX - 18, -50, scale);
        this.spawnBarrel(hordeX + 18, -94, scale);
        this.spawnHordeColumn(hordeX, basePack + 2, enemyLevel, density.extraBruisers > 0, false, oc, Math.max(0, density.extraBruisers - 1));
        break;
      }
      case 'fork_choice': {
        // Mutually exclusive Split-Lane Fork across the 2 Power-Up lanes + Marching Horde in the 3rd lane!
        const forkId = this.nextForkId++;
        this.spawnFlipGate(powerLaneA, 'troopers', forkId, true);
        this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), forkId, true);
        this.spawnLanePicket(Math.random() < 0.5 ? powerLaneA : powerLaneB, enemyLevel, density.picketCount, oc);
        this.spawnHordeColumn(hordeX, basePack + 1, enemyLevel, false, false, oc);
        break;
      }
      case 'shielded_crate': {
        // Shield Barrier screening a juicy Crate in Power Lane B + Gate in Power Lane A vs Bruiser Horde!
        const crateRarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'vault',
            lootLuck: this.getTotalLootLuck(),
            minRarity: clampEncounterFloor(minRarity, this.currentDepth, this.currentSector),
          },
          this.lootGuard
        );
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnShieldBarrier(powerBX, -36, scale);
        this.spawnCrate(powerLaneB, 'armored', crateRarity, scale, null, -112);
        this.spawnHordeColumn(hordeX, Math.max(5, basePack - 1), enemyLevel, true, Math.random() < density.bombBotChance, oc, density.extraBruisers);
        if (biomeAct === 2 && this.countEnemiesByKind('shield_pylon_drone') < 2) {
          this.spawnEnemy('shield_pylon_drone', hordeX, -92, enemyLevel);
        }
        break;
      }
      case 'vault_heist': {
        // Armored Vault Crate (Synth-Terminal Draft) + Stat Gate vs Bruiser + Bomb-Bot Horde!
        this.spawnFlipGate(powerLaneA, this.pickStatGateKind(), null, true);
        this.spawnCrate(powerLaneB, 'vault', 'legendary', scale, null, -64);
        this.spawnHordeColumn(hordeX, Math.max(4, basePack - 1), enemyLevel, true, true, oc, density.extraBruisers);
        break;
      }
      case 'sniper_lane_pressure': {
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, 'crit_chance', null, true);
        this.spawnEnemy('lane_sniper', powerAX, -46, enemyLevel);
        if (biomeAct === 2) {
          this.spawnEnemy('lane_sniper', powerBX, -68, enemyLevel);
          if (this.countEnemiesByKind('shield_pylon_drone') < 2) {
            this.spawnEnemy('shield_pylon_drone', hordeX, -92, enemyLevel);
          }
        } else if (biomeAct === 3) {
          if (this.countEnemiesByKind('solar_prism_turret') < 2) {
            this.spawnEnemy('solar_prism_turret', powerBX, -68, enemyLevel);
          } else {
            this.spawnEnemy('lane_sniper', powerBX, -68, enemyLevel);
          }
        } else if (this.currentSector >= 2) {
          this.spawnEnemy('lane_sniper', powerBX, -68, enemyLevel);
        }
        this.spawnHordeColumn(hordeX, basePack, enemyLevel, false, false, oc);
        break;
      }
      case 'mini_boss_wave': {
        this.spawnEnemy('mini_boss', getLaneCenter(1), -65, enemyLevel + 1, false);
        this.spawnFlipGate(0, 'troopers', null, true);
        this.spawnFlipGate(2, 'damage', null, true);
        this.spawnHordeColumn(hordeX, Math.max(5, Math.round(basePack * 0.78)), enemyLevel, density.extraBruisers > 0, false, oc);
        break;
      }
      case 'multiplier_gamble': {
        const forkId = this.nextForkId++;
        this.spawnFlipGate(powerLaneA, 'troopers_mult', forkId, true);
        this.spawnFlipGate(powerLaneB, 'crit_chance', forkId, true);
        this.spawnLanePicket(powerLaneA, enemyLevel, density.picketCount, oc);
        this.spawnLanePicket(powerLaneB, enemyLevel, density.picketCount, oc);
        this.spawnHordeColumn(hordeX, basePack, enemyLevel, false, true, oc);
        break;
      }
      case 'loot_speeder': {
        this.spawnLootSpeeder();
        this.spawnFlipGate(powerLaneA, 'fire_rate', null, true);
        this.spawnHordeColumn(hordeX, Math.max(4, Math.round(basePack * 0.75)), enemyLevel, false, false, oc);
        break;
      }
      case 'escalation_gauntlet': {
        const crateRarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'vault',
            lootLuck: this.getTotalLootLuck(),
            minRarity: clampEncounterFloor(minRarity, this.currentDepth, this.currentSector),
          },
          this.lootGuard
        );
        this.spawnShieldBarrier(powerAX, -34, scale);
        this.spawnCrate(powerLaneA, 'armored', crateRarity, scale, null, -108);
        this.spawnFlipGate(powerLaneB, 'troopers_mult', null, true);
        this.spawnEnemy('lane_sniper', powerBX, -52, enemyLevel);
        this.spawnBarrel(hordeX, -48, scale);
        this.spawnHordeColumn(hordeX, basePack + 1, enemyLevel, true, true, oc, density.extraBruisers);
        if (biomeAct === 2 && this.countEnemiesByKind('shield_pylon_drone') < 2) {
          this.spawnEnemy('shield_pylon_drone', hordeX + 20, -90, enemyLevel);
        } else if (biomeAct === 3 && this.countEnemiesByKind('solar_prism_turret') < 2) {
          this.spawnEnemy('solar_prism_turret', powerBX, -88, enemyLevel);
        }
        if (density.dualLaneChance > 0) {
          this.spawnHordeColumn(powerAX, Math.max(4, Math.round(basePack * 0.58)), enemyLevel, false, false, oc);
        }
        break;
      }
      case 'sector_boss': {
        this.spawnSectorBoss();
        break;
      }
    }
  }

  // ==================== ENTITY SPAWNERS ====================

  private pickStatGateKind(): GateKind {
    const r = Math.random();
    if (r < 0.35) return 'fire_rate';
    if (r < 0.68) return 'damage';
    return 'crit_chance';
  }

  private isLaneClearForStructure(lane: LaneIndex, targetY: number, minGapPx = 180): boolean {
    const cx = getLaneCenter(lane);
    for (const g of this.gates) {
      if (g.consumed || g.lockedOut || g.lane !== lane) continue;
      if (Math.abs(g.y - targetY) < minGapPx) return false;
    }
    for (const c of this.crates) {
      if (c.broken) continue;
      if (Math.abs(c.x - cx) < LANE_W * 0.45 && Math.abs(c.y - targetY) < minGapPx * 0.85) return false;
    }
    for (const b of this.barriers) {
      if (b.broken) continue;
      if (Math.abs(b.x - cx) < LANE_W * 0.45 && Math.abs(b.y - targetY) < minGapPx * 0.7) return false;
    }
    return true;
  }

  private spawnFlipGate(
    lane: LaneIndex,
    kind: GateKind,
    forkId: number | null,
    startNegative: boolean
  ): void {
    const h = 60;
    const spawnY = -h - 14;
    const enemyLevel = this.getCurrentEnemyLevel();
    const stageProfile = getGateStageProfile(enemyLevel);
    // Cap total active gates on screen and require generous vertical clearance before adding another in the same lane
    if (this.getActiveGateCount() >= stageProfile.maxActiveGates) return;
    if (!this.isLaneClearForStructure(lane, spawnY, 340)) return;
    // Never create a 3-lane wall of gates: keep at least one lane free of Flip-Gates at all times
    const occupiedGateLanes = new Set<LaneIndex>();
    for (const g of this.gates) {
      if (!g.consumed && !g.lockedOut && g.y < PLAYER_Y - 12) {
        occupiedGateLanes.add(g.lane);
      }
    }
    occupiedGateLanes.add(lane);
    if (occupiedGateLanes.size >= 3) return;

    let resolvedKind: GateKind = kind;
    if (resolvedKind === 'troopers' && this.trooperCount >= BALANCE.trooperHardCap) {
      resolvedKind = this.pickStatGateKind();
    } else if (resolvedKind === 'troopers_mult' && this.trooperCount >= BALANCE.trooperHardCap - 5) {
      resolvedKind = this.pickStatGateKind();
    }
    const tmpl = GATE_TEMPLATES[resolvedKind];
    const heat = this.getHeatEffects();
    const teamDps = this.getHybridScaleDps();
    const x = getLaneLeft(lane) + 4;
    const w = LANE_W - 8;
    const penaltySteps =
      heat.gateStartPenalty + (this.hasAugment('corrupted_gate_protocol') ? 1 : 0);

    let stageMin = stageProfile.statStartMin;
    let stageMax = stageProfile.statStartMax;
    if (resolvedKind === 'troopers') {
      stageMin = stageProfile.trooperStartMin;
      stageMax = stageProfile.trooperStartMax;
    } else if (resolvedKind === 'troopers_mult') {
      stageMin = stageProfile.multStartMin;
      stageMax = stageProfile.multStartMax;
    }
    const effMin = Math.min(tmpl.startMin, stageMin) - penaltySteps * tmpl.step;

    const isVaultGoldGate = this.currentNodeKind === 'vault_heist';
    let startVal = tmpl.step;
    if (startNegative && !isVaultGoldGate) {
      const stepsRange = Math.max(0, Math.round((stageMax - stageMin) / tmpl.step));
      startVal = stageMin + Math.floor(Math.random() * (stepsRange + 1)) * tmpl.step;
      startVal -= penaltySteps * tmpl.step;
    } else if (isVaultGoldGate) {
      startVal = Math.min(tmpl.maxValue, tmpl.step * 2);
    }

    const chargeNeeded = Math.max(22, Math.round(teamDps * tmpl.dpsChargeSeconds * stageProfile.chargeMult));
    const overclockEligible = isVaultGoldGate ? true : Math.random() < OVERCLOCK_CONFIG.gateChance;
    const overclockNeeded = Math.max(
      40,
      Math.round(teamDps * OVERCLOCK_CONFIG.gateChargeSeconds * heat.overclockChargeMult)
    );

    this.gates.push({
      id: this.nextEntityId++,
      lane,
      forkId,
      x,
      y: -h - 14,
      w,
      h,
      kind: resolvedKind,
      value: startVal,
      step: tmpl.step,
      charge: 0,
      chargeNeeded,
      minValue: effMin,
      maxValue: tmpl.maxValue,
      claimedCount: 0,
      hitFlash: 0,
      flipFlash: 0,
      consumed: false,
      lockedOut: false,
      overclockEligible,
      overclockCharge: 0,
      overclockNeeded,
      overclocked: false,
    });
  }

  private spawnCrate(
    lane: LaneIndex,
    kind: CrateKind,
    rarity: Rarity,
    scale: number,
    forkId: number | null,
    startY = -56
  ): void {
    if (!this.isLaneClearForStructure(lane, startY, 130)) return;
    const teamDps = this.getHybridScaleDps();
    const cx = getLaneCenter(lane);
    const hasCursedKey = this.hasAugment('cursed_vault_key');
    const hpMult = (kind === 'vault' ? 1.55 : 0.92) * (hasCursedKey ? 1.25 : 1.0);
    const hp = Math.max(65, Math.round(teamDps * hpMult * (0.85 + scale * 0.14)));

    let crateRarity = rarity;
    if (
      crateRarity !== 'glitched' &&
      this.currentSector >= 2 &&
      (kind === 'vault' || this.currentNodeKind === 'elite_convoy') &&
      rollGlitchedWildcard(this.currentSector, kind === 'vault' ? 'vault' : 'elite')
    ) {
      crateRarity = 'glitched';
    }

    const weapon =
      kind === 'armored'
        ? generateWeapon({
            powerLevel: this.getPowerLevel(),
            forcedRarity: crateRarity,
            lootLuckBonus: this.getTotalLootLuck() + (hasCursedKey ? 0.35 : 0),
            depth: this.currentDepth,
            sector: this.currentSector,
          })
        : null;

    const crateOverclockChance =
      crateRarity === 'epic' ? OVERCLOCK_CONFIG.epicCrateChance : OVERCLOCK_CONFIG.crateChance;
    const overclockEligible =
      kind === 'armored' &&
      crateRarity !== 'legendary' &&
      crateRarity !== 'glitched' &&
      !(this.currentSector <= 1 && crateRarity === 'epic') &&
      Math.random() < crateOverclockChance;
    const overclockNeeded = Math.max(
      45,
      Math.round(hp * OVERCLOCK_CONFIG.crateChargeRatio * this.getHeatEffects().overclockChargeMult)
    );

    this.crates.push({
      id: this.nextEntityId++,
      kind,
      forkId,
      x: cx,
      y: startY,
      w: kind === 'vault' ? 84 : 68,
      h: kind === 'vault' ? 56 : 46,
      vy: kind === 'vault' ? 66 : 74,
      hp,
      maxHp: hp,
      rarity: crateRarity,
      hitFlash: 0,
      weapon,
      unlocked: false,
      broken: false,
      overclockEligible,
      overclockCharge: 0,
      overclockNeeded,
      overclocked: false,
    });
  }

  private spawnBarrel(
    x: number,
    y: number,
    _scale: number,
    forcedElement?: ElementId | null
  ): void {
    const teamDps = this.getHybridScaleDps();
    const hasAlchemist = this.hasAugment('barrel_alchemist');
    const hp = Math.max(24, Math.round(teamDps * 0.22));
    const blastDamage = Math.round(
      getEnemyStatsForLevel('swarm_runner', this.getCurrentEnemyLevel()).hp * 3.2
    );
    const elemChance = hasAlchemist ? 0.95 : ELEMENTAL_BARREL_CHANCE;
    const element: ElementId | null =
      forcedElement !== undefined
        ? forcedElement
        : Math.random() < elemChance
          ? ELEMENT_IDS[Math.floor(Math.random() * ELEMENT_IDS.length)]
          : null;
    const baseRadius = element ? ELEMENTAL_BARREL_RADIUS : 112;
    this.barrels.push({
      id: this.nextEntityId++,
      x: Math.max(ROAD_LEFT + 24, Math.min(ROAD_RIGHT - 24, x)),
      y,
      radius: 18,
      vy: 74,
      hp,
      maxHp: hp,
      blastRadius: Math.round(baseRadius * (hasAlchemist ? 1.35 : 1.0)),
      blastDamage,
      element,
      hitFlash: 0,
      detonated: false,
    });
  }

  private spawnShieldBarrier(x: number, y: number, scale: number): void {
    const teamDps = this.getHybridScaleDps();
    const hp = Math.max(80, Math.round(teamDps * 0.72 * (0.9 + scale * 0.1)));
    this.barriers.push({
      id: this.nextEntityId++,
      x,
      y,
      w: Math.round(LANE_W - 14),
      h: 18,
      vy: 74,
      hp,
      maxHp: hp,
      hitFlash: 0,
      broken: false,
    });
  }

  private spawnHordeColumn(
    centerX: number,
    runnerCount: number,
    level: number,
    includeBruiser: boolean,
    includeBombBot: boolean,
    overchargedChance = 0,
    extraBruisers = 0
  ): void {
    let leadOffsetY = 0;
    if (includeBruiser) {
      const biomeAct = getActConfig(this.currentSector).biomeAct;
      const bruiserTotal = 1 + Math.min(2, Math.max(0, extraBruisers));
      for (let i = 0; i < bruiserTotal; i++) {
        const bruiserKind: EnemyKind =
          biomeAct === 3 && Math.random() < 0.45 ? 'vault_guardian_mech' : 'barrier_bruiser';
        const ox = bruiserTotal === 1 ? 0 : (i - (bruiserTotal - 1) / 2) * 26;
        const oy = -52 - i * 26;
        this.spawnEnemy(bruiserKind, centerX + ox, oy, level, Math.random() < overchargedChance * 0.5);
      }
      leadOffsetY = 48 + (bruiserTotal - 1) * 24;
    }
    if (includeBombBot) {
      this.spawnEnemy('bomb_bot', centerX + 20, -48 - leadOffsetY, level, false);
      leadOffsetY += 32;
    }

    // Tight horde packing inside the 117px lane: 5-col for Act 2/3 mega swarms, 4-col big, 3-col mid, 2-col small
    const count = Math.max(1, Math.round(runnerCount * BALANCE.enemyDensityMult));
    const cols = count > 22 ? 5 : count > 9 ? 4 : count > 4 ? 3 : 2;
    const colOffsets =
      cols === 5
        ? [-42, -21, 0, 21, 42]
        : cols === 4
          ? [-39, -13, 13, 39]
          : cols === 3
            ? [-34, 0, 34]
            : [-24, 24];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = colOffsets[col] + (Math.random() - 0.5) * 5;
      const oy = -34 - leadOffsetY - row * 24 - Math.random() * 5;
      this.spawnEnemy('swarm_runner', centerX + ox, oy, level, Math.random() < overchargedChance);
    }
  }

  /**
   * Small mob picket marching just ahead of a power-up lane's gate/crate, so powering up
   * means shooting through enemies instead of free-charging gates while the horde is ignored.
   */
  private spawnLanePicket(
    lane: LaneIndex,
    level: number,
    picketCount: number,
    overchargedChance = 0
  ): void {
    if (BALANCE.powerLanePicketChance <= 0 || picketCount <= 0 || level <= 4) return;
    const cx = getLaneCenter(lane);
    const count = Math.max(1, Math.round(picketCount * BALANCE.enemyDensityMult));
    const cols = Math.min(3, count);
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = cols === 1 ? 0 : (col / (cols - 1) - 0.5) * 58;
      this.spawnEnemy(
        'swarm_runner',
        cx + ox,
        -20 - row * 24 - (i % 2) * 6,
        level,
        Math.random() < overchargedChance * 0.65
      );
    }
  }

  private spawnEnemy(
    kind: EnemyKind,
    x: number,
    y: number,
    levelOverride?: number,
    isEliteVariant = false
  ): void {
    const heat = this.getHeatEffects();
    const cfg = ENEMY_CONFIGS[kind];
    const isElite = kind === 'mini_boss' || isEliteVariant;
    const baseLevel = Math.max(1, Math.round(levelOverride ?? this.getCurrentEnemyLevel()));
    const level = isElite ? baseLevel + heat.eliteLevelBonus : baseLevel;
    const tier = getEnemyTier(level);
    const scaled = getEnemyStatsForLevel(kind, level, isEliteVariant);
    const hpMult =
      heat.enemyHpMult *
      (isElite ? heat.eliteHpMult : 1.0) *
      (this.hasAugment('overload_greed') ? 1.15 : 1.0);
    const finalHp = Math.max(1, Math.round(scaled.hp * hpMult));
    const finalShieldHp = Math.round(scaled.shieldHp * hpMult);
    const spawnX = Math.max(ROAD_LEFT + cfg.radius + 4, Math.min(ROAD_RIGHT - cfg.radius - 4, x));

    // Lane-lock standard mobs & Vault Guardian Mechs to whichever lane they spawn in
    const laneLocked =
      kind === 'swarm_runner' ||
      kind === 'barrier_bruiser' ||
      kind === 'vault_guardian_mech';
    let laneX: number | undefined;
    let laneOffsetX: number | undefined;
    if (laneLocked) {
      const lane = Math.max(0, Math.min(2, Math.floor((spawnX - ROAD_LEFT) / LANE_W))) as LaneIndex;
      laneX = getLaneCenter(lane);
      const maxOff = Math.max(0, LANE_W / 2 - cfg.radius - 4);
      laneOffsetX = Math.max(-maxOff, Math.min(maxOff, spawnX - laneX));
    }

    this.enemies.push({
      id: this.nextEntityId++,
      kind,
      level,
      tier,
      isEliteVariant: isEliteVariant || undefined,
      x: spawnX,
      y,
      vx: 0,
      vy: scaled.speedY,
      radius: cfg.radius,
      hp: finalHp,
      maxHp: finalHp,
      shieldHp: finalShieldHp,
      maxShieldHp: finalShieldHp,
      trooperDamage: scaled.trooperDamage,
      heroDamage: scaled.heroDamage,
      scrapReward: scaled.scrapReward,
      score: cfg.score,
      hitFlash: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      knockbackTimer: 0,
      engaged: false,
      attackCooldown: 0,
      attackFlash: 0,
      laneX,
      laneOffsetX,
      sniperState: kind === 'lane_sniper' ? 'entering' : undefined,
      sniperStopY: kind === 'lane_sniper' ? 175 + Math.random() * 75 : undefined,
      pylonCooldown: kind === 'shield_pylon_drone' ? 1.5 : undefined,
      pylonTargets: kind === 'shield_pylon_drone' ? [] : undefined,
      prismState: kind === 'solar_prism_turret' ? 'entering' : undefined,
      prismStopY: kind === 'solar_prism_turret' ? 185 + Math.random() * 70 : undefined,
      prismTimer: kind === 'solar_prism_turret' ? 0 : undefined,
      prismAngle: kind === 'solar_prism_turret' ? 0 : undefined,
      prismSweepDir: kind === 'solar_prism_turret' ? (Math.random() < 0.5 ? 1 : -1) : undefined,
      spawnedAt: this.elapsedSeconds,
    });
    this.nodeTelemetry.enemiesSpawned += 1;
    this.nodeTelemetry.enemyMaxHpSum += finalHp + finalShieldHp;
  }

  private spawnLootSpeeder(): void {
    const fromLeft = Math.random() < 0.5;
    const level = this.getCurrentEnemyLevel();
    const tier = getEnemyTier(level);
    const scaled = getEnemyStatsForLevel('loot_speeder', level);
    const cfg = ENEMY_CONFIGS.loot_speeder;

    this.enemies.push({
      id: this.nextEntityId++,
      kind: 'loot_speeder',
      level,
      tier,
      x: fromLeft ? ROAD_LEFT - 24 : ROAD_RIGHT + 24,
      y: 220,
      vx: 0,
      vy: 0,
      radius: cfg.radius,
      hp: scaled.hp,
      maxHp: scaled.hp,
      shieldHp: 0,
      maxShieldHp: 0,
      trooperDamage: 0,
      heroDamage: 0,
      scrapReward: scaled.scrapReward,
      score: cfg.score,
      hitFlash: 0,
      wobblePhase: 0,
      knockbackTimer: 0,
      speederDir: fromLeft ? 1 : -1,
      spawnedAt: this.elapsedSeconds,
    });
    this.nodeTelemetry.enemiesSpawned += 1;
    this.nodeTelemetry.enemyMaxHpSum += scaled.hp;
  }

  private openSynthTerminalDraft(sourceLabel: string, source: DropSource = 'standard'): void {
    if (this.nodeOutroKind !== 'none') return;
    this.lastDraftSource = source;
    this.state = 'draft';
    this.audio.setMusicMode('ducked');
    this.audio.playDraftOpen();
    const cardCount = this.draftExtraCardUnlocked || this.hasRelic('high_roller_beacon') ? 4 : 3;
    const options = generateSynthTerminalDraft({
      powerLevel: this.getPowerLevel(),
      lootLuckBonus: this.getTotalLootLuck(),
      currentWeapon: this.weapon,
      wingmen: this.wingmen,
      drones: this.drones,
      depth: this.currentDepth,
      sector: this.currentSector,
      source,
      lootGuard: this.lootGuard,
      ownedAugmentIds: this.augmentIds,
      cardCount,
      banishedKeys: this.banishedKeys,
    });
    this.callbacks.onDraftTrigger(sourceLabel, options);
    this.emitHud();
  }

  // ==================== VFX & DAMAGE NUMBERS ====================

  private pushRing(ring: EffectRing): void {
    if (this.rings.length < 48) {
      this.rings.push(ring);
    }
  }

  private pushZap(zap: LaserZap): void {
    if (this.zaps.length < 45) {
      this.zaps.push(zap);
    }
  }

  private showBanner(text: string, subtext: string, color: string, duration: number): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  private addShake(intensity: number, duration: number): void {
    const capped = Math.min(12, Math.max(0, intensity));
    this.shakeIntensity = Math.min(12, Math.max(this.shakeIntensity, capped));
    this.shakeTime = Math.max(this.shakeTime, Math.min(0.42, duration));
  }

  private emitDamageNumber(
    targetId: number,
    x: number,
    y: number,
    amount: number,
    critTier: 0 | 1 | 2,
    source: BulletSource,
    overrideColor?: string
  ): void {
    // Phase 3: Optional rapid non-crit Hero multi-pellet aggregation (55ms window; crits/overcrits stay immediate)
    if (BALANCE.aggregateRapidHits && source === 'hero' && critTier === 0) {
      const nowMs = this.clock * 1000;
      const entry = this.heroDmgBuffer.get(targetId);
      if (entry && nowMs - entry.lastEmitAt < 55) {
        entry.sum += amount;
        entry.x = x;
        entry.y = y;
        return;
      }
      const total = entry ? entry.sum + amount : amount;
      this.heroDmgBuffer.set(targetId, { x, y, sum: 0, lastEmitAt: nowMs });
      this.spawnDamageNumber(x, y, total, 0, overrideColor);
      return;
    }

    // Optionally aggregate Trooper Pack non-crit hits (P1-4)
    if (
      BALANCE.aggregateTrooperDamageNumbers &&
      (source === 'trooper' || source === 'veteran') &&
      critTier === 0
    ) {
      const nowMs = this.clock * 1000;
      const entry = this.trooperDmgBuffer.get(targetId);
      if (entry && nowMs - entry.lastEmitAt < BALANCE.trooperDmgThrottleMs) {
        entry.sum += amount;
        entry.x = x;
        entry.y = y;
        return;
      }
      const total = entry ? entry.sum + amount : amount;
      this.trooperDmgBuffer.set(targetId, { x, y, sum: 0, lastEmitAt: nowMs });
      this.spawnDamageNumber(x, y, total, 0, overrideColor ?? '#cbd5e1', 0.84);
      return;
    }

    this.spawnDamageNumber(x, y, amount, critTier, overrideColor);
  }

  private spawnDamageNumber(
    x: number,
    y: number,
    amount: number,
    critTier: 0 | 1 | 2,
    overrideColor?: string,
    scaleMult = 1
  ): void {
    if (this.dmgNumbers.length > 84) {
      const slot = this.dmgOverflowCursor % this.dmgNumbers.length;
      this.dmgOverflowCursor++;
      this.dmgNumbers[slot] = this.dmgNumbers[this.dmgNumbers.length - 1];
      this.dmgNumbers.pop();
    }

    const color =
      overrideColor ??
      (critTier === 2 ? '#ff7b00' : critTier === 1 ? '#fde047' : '#f8fafc');
    const accentColor = critTier === 2 ? '#ff2bd6' : undefined;
    const text =
      critTier === 2
        ? `${amount}!!`
        : critTier === 1
          ? `${amount}!`
          : `${amount}`;

    this.dmgNumbers.push({
      x: x + (Math.random() - 0.5) * 16,
      y,
      vx: (Math.random() - 0.5) * (critTier === 2 ? 64 : 40),
      vy: critTier === 2 ? -145 : critTier === 1 ? -118 : -84,
      text,
      color,
      accentColor,
      scale: (critTier === 2 ? 1.55 : critTier === 1 ? 1.24 : 0.92) * scaleMult,
      life: critTier === 2 ? 0.85 : critTier === 1 ? 0.68 : 0.48,
      maxLife: critTier === 2 ? 0.85 : critTier === 1 ? 0.68 : 0.48,
      critTier,
    });
  }

  private spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale = 1,
    critTier: 0 | 1 | 2 = 0
  ): void {
    if (this.dmgNumbers.length >= 90) return;
    this.dmgNumbers.push({
      x,
      y,
      vx: 0,
      vy: -56,
      text,
      color,
      scale,
      life: 0.98,
      maxLife: 0.98,
      critTier,
      isBanner: true,
    });
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 220) {
        const slot = this.particleOverflowCursor % this.particles.length;
        this.particleOverflowCursor++;
        this.particles[slot] = this.particles[this.particles.length - 1];
        this.particles.pop();
      }
      const angle = Math.random() * Math.PI * 2;
      const speed = 55 + Math.random() * 185;
      const life = 0.18 + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 3.4,
        color,
        life,
        maxLife: life,
        gravity: 165,
      });
    }
  }

  private updateVfx(dt: number): void {
    for (let i = this.dmgNumbers.length - 1; i >= 0; i--) {
      const d = this.dmgNumbers[i];
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.vy += 175 * dt;
      d.life -= dt;
      if (d.life <= 0) {
        this.dmgNumbers[i] = this.dmgNumbers[this.dmgNumbers.length - 1];
        this.dmgNumbers.pop();
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.radius = r.maxRadius * t;
      if (r.life <= 0) {
        this.rings[i] = this.rings[this.rings.length - 1];
        this.rings.pop();
      }
    }

    for (let i = this.zaps.length - 1; i >= 0; i--) {
      this.zaps[i].life -= dt;
      if (this.zaps[i].life <= 0) {
        this.zaps[i] = this.zaps[this.zaps.length - 1];
        this.zaps.pop();
      }
    }

    for (let i = this.comboBursts.length - 1; i >= 0; i--) {
      this.comboBursts[i].life -= dt;
      if (this.comboBursts[i].life <= 0) {
        this.comboBursts[i] = this.comboBursts[this.comboBursts.length - 1];
        this.comboBursts.pop();
      }
    }

    // Periodic 1s prune of stale damage aggregation entries (> 2000ms)
    if (this.clock - this.lastDmgPruneClock >= 1.0) {
      this.lastDmgPruneClock = this.clock;
      const cutoff = this.clock * 1000 - 2000;
      for (const [id, entry] of this.trooperDmgBuffer) {
        if (entry.lastEmitAt < cutoff) this.trooperDmgBuffer.delete(id);
      }
      for (const [id, entry] of this.heroDmgBuffer) {
        if (entry.lastEmitAt < cutoff) this.heroDmgBuffer.delete(id);
      }
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getHudSnapshot());
  }

  // ==================== RENDER DELEGATION ====================

  private renderFrame(): void {
    const mag = this.shakeTime > 0 ? this.shakeIntensity * Math.min(1, this.shakeTime / 0.25) : 0;
    const { veteranCount } = this.getSquadBreakdown();
    const actInfo = getActConfig(this.currentSector);

    const renderState: RenderState = {
      time: this.clock,
      state: this.state,
      act: actInfo.act,
      biomeId: actInfo.config.biomeId,
      isEndless: actInfo.isEndless,
      roadScroll: this.roadScroll,
      horizonPulse: 0.5 + 0.5 * Math.sin(this.clock * 1.8),
      shakeOffsetX: mag > 0 ? (Math.random() - 0.5) * mag : 0,
      shakeOffsetY: mag > 0 ? (Math.random() - 0.5) * mag : 0,
      hordeLane: this.boss ? null : this.activeHordeLane,
      gateClaimMode: BALANCE.gateClaimMode,
      playerX: this.playerX,
      playerBankAngle: this.playerBankAngle,
      heroHp: this.heroHp,
      heroMaxHp: this.mods.heroMaxHp,
      heroShield: this.heroShield,
      heroMaxShield: this.getEffectiveMaxShield(),
      heroInvulnTimer: this.heroInvulnTimer,
      heroHurtFlash: this.heroHurtFlash,
      muzzleFlashTimer: this.muzzleFlashTimer,
      dragging: this.dragging,
      spoolRatio: this.weapon.manufacturer === 'kestrel' ? this.kestrelSpool : 0,
      meridianLockTargetId:
        this.weapon.manufacturer === 'meridian' && this.meridianLockTimer > 0
          ? this.meridianLockTargetId
          : null,
      meridianLockStacks:
        this.weapon.manufacturer === 'meridian' && this.meridianLockTimer > 0
          ? this.meridianLockStacks
          : 0,
      trooperCount: this.trooperCount,
      veteranCount,
      trooperUnits: this.getTrooperDisplayUnits(),
      wingmen: this.wingmen,
      drones: this.drones,
      weapon: this.weapon,
      scrapMult: this.getTotalScrapMult(),
      gates: this.gates,
      crates: this.crates,
      barrels: this.barrels,
      barriers: this.barriers,
      acidPools: this.acidPools,
      drops: this.drops,
      enemies: this.enemies,
      sniperBeams: this.sniperBeams,
      orbitalStrikes: this.orbitalStrikes,
      prismRays: this.prismRays,
      enemyProjectiles: this.enemyProjectiles,
      enemyLasers: this.enemyLasers,
      boss: this.boss,
      bullets: this.activeBullets,
      dmgNumbers: this.dmgNumbers,
      particles: this.particles,
      rings: this.rings,
      zaps: this.zaps,
      comboBursts: this.comboBursts,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerColor: this.bannerColor,
      bannerTimer: this.bannerTimer,
      graceTimer: this.graceTimer,
      finishGateY: this.finishGateY,
      finishGateCrossed: this.finishGateCrossed,
      outroKind: this.nodeOutroKind,
      outroProgress:
        this.nodeOutroDuration > 0
          ? Math.max(0, Math.min(1, 1 - this.nodeOutroTimer / this.nodeOutroDuration))
          : 0,
      dysonSweepTimer: this.dysonSweepVisualTimer,
      dysonSweepMax: 0.72,
    };

    if (this.rendererReady) this.renderer.render(renderState);
  }
}
