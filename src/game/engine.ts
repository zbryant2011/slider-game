import { SoundFX } from './audio';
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
  buildNodeEncounter,
  ENEMY_CONFIGS,
  GATE_TEMPLATES,
  getEnemyLevel,
  getEnemyStatsForLevel,
  getEnemyTier,
  getExpectedDepthDps,
  getSectorBossHpForSector,
  getWaveDensityProfile,
  OVERCLOCK_CONFIG,
  SECTOR_BOSS_CONFIG,
  type NodeEncounterProfile,
  type ZoneTimelineEvent,
} from './config/encounters';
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
  createLootDroughtState,
  createStarterWeapon,
  generateSynthTerminalDraft,
  generateWeapon,
  isAutoScrapWeapon,
  rollRarity,
} from './loot';
import { SynthwaveRenderer } from './renderer';
import type {
  BalanceConfig,
  BossPart,
  Bullet,
  BulletSource,
  CampaignRunState,
  CombatNodeKind,
  CombatNodeParams,
  CombatNodeResult,
  CrateKind,
  DamageNumber,
  DraftOption,
  DroneId,
  DroneSlot,
  DropSource,
  EffectRing,
  Enemy,
  EnemyKind,
  ExplosiveBarrel,
  FlipGate,
  GameState,
  GateKind,
  HudSnapshot,
  LaneIndex,
  LaserZap,
  LootCrate,
  LootDrop,
  LootDroughtState,
  NodeOutroKind,
  Particle,
  PlayerMods,
  Rarity,
  RenderState,
  RunStats,
  SectorBoss,
  ShieldBarrier,
  SniperBeam,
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
  private ctx: CanvasRenderingContext2D;
  private renderer = new SynthwaveRenderer();
  public audio = new SoundFX();
  private callbacks: EngineCallbacks;

  private rafId = 0;
  private lastTs = 0;
  private clock = 0;
  public state: GameState = 'title';

  // Campaign / Node context (P2-1)
  private currentDepth = 1;
  private currentSector = 1;
  private currentNodeKind: CombatNodeKind = 'highway_clash';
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
  private muzzleFlashTimer = 0;

  // Input state
  private dragging = false;
  private keys = { left: false, right: false };

  // World & Zone Pacing
  private roadScroll = 0;
  private shakeTime = 0;
  private shakeIntensity = 0;
  private elapsedSeconds = 0;
  private timelineIndex = 0;
  private fillerCooldown = 3.5;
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

  // Object-pooled Bullets + Entities
  private bulletPool: Bullet[] = [];
  private activeBullets: Bullet[] = [];
  private enemies: Enemy[] = [];
  private sniperBeams: SniperBeam[] = [];
  private boss: SectorBoss | null = null;
  private gates: FlipGate[] = [];
  private crates: LootCrate[] = [];
  private barrels: ExplosiveBarrel[] = [];
  private barriers: ShieldBarrier[] = [];
  private drops: LootDrop[] = [];
  private dmgNumbers: DamageNumber[] = [];
  private particles: Particle[] = [];
  private rings: EffectRing[] = [];
  private zaps: LaserZap[] = [];

  // Run telemetry
  private stats: RunStats = this.createEmptyStats();

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D Canvas context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.initBulletPool();
    this.handleResize();
    window.addEventListener('resize', this.handleResize);
    this.bindInputs();
  }

  private initBulletPool(): void {
    this.bulletPool = [];
    for (let i = 0; i < 480; i++) {
      this.bulletPool.push({
        active: false,
        source: 'hero',
        archetype: 'pulse_repeater',
        rarity: 'common',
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
    }
  }

  private acquireBullet(): Bullet | null {
    if (this.activeBullets.length >= BALANCE.maxActiveBullets) return null;
    for (let i = 0; i < this.bulletPool.length; i++) {
      const b = this.bulletPool[i];
      if (!b.active) {
        b.active = true;
        b.hitIds.clear();
        b.homingTargetId = undefined;
        b.bouncesLeft = 0;
        b.hasSplit = false;
        b.chainCount = 0;
        this.activeBullets.push(b);
        return b;
      }
    }
    return null;
  }

  public startLoop(): void {
    if (this.rafId) return;
    this.lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - this.lastTs) / 1000, 0.05);
      this.lastTs = now;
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

    this.mods = {
      ...campaign.mods,
      heroMaxHp: Math.max(1, Math.round(campaign.heroMaxHp)),
      heroMaxShield: Math.max(0, Math.round(campaign.heroMaxShield)),
    };
    this.nodeMods = { damageAdd: 0, fireRateAdd: 0, critChanceAdd: 0 };
    this.heroHp = Math.max(1, Math.min(this.mods.heroMaxHp, Math.round(campaign.heroHp)));
    this.heroShield = this.mods.heroMaxShield;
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
    this.weapon = cloneWeapon(campaign.weapon);
    this.runScrap = this.nodeStartScrap;

    this.heroFireCooldown = 0.08;
    this.trooperFireCooldown = 0.16;
    this.heroVolleyCount = 0;
    this.muzzleFlashTimer = 0;

    const startDensity = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind
    );
    this.elapsedSeconds = 0;
    this.timelineIndex = 0;
    this.fillerCooldown = Math.max(1.8, startDensity.fillerInterval * 0.85);
    this.activeHordeLane = 2;
    this.laneWaveCounter = 0;
    this.phaseLabel = `${this.currentEncounter.title} · LV.${this.getCurrentEnemyLevel()}`;
    this.bannerTimer = 0;
    this.trooperDmgBuffer.clear();

    for (const b of this.bulletPool) b.active = false;
    this.activeBullets = [];
    this.enemies = [];
    this.sniperBeams = [];
    this.boss = null;
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.drops = [];
    this.dmgNumbers = [];
    this.particles = [];
    this.rings = [];
    this.zaps = [];

    this.stats = this.createEmptyStats();
    this.stats.maxTroopers = this.trooperCount;
    this.state = 'playing';
    this.audio.startMusic('highway');
    this.emitHud();
  }

  public returnToMenu(nextState: 'title' | 'map' = 'title'): void {
    for (const b of this.bulletPool) b.active = false;
    this.activeBullets = [];
    this.enemies = [];
    this.sniperBeams = [];
    this.boss = null;
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.drops = [];
    this.nodeOutroKind = 'none';
    this.nodeOutroTimer = 0;
    this.nodeOutroDuration = 0;
    this.finishGateY = null;
    this.finishGateCrossed = false;
    this.finishWarningShown = false;
    this.bossBlastCooldown = 0;
    this.victorySoundPlayed = false;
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

  // ==================== PLAYTEST / DEBUG CONTROLS (P1-7) ====================

  public debugSpawnWeapon(archetype: WeaponArchetypeId, rarity: Rarity): void {
    if (this.state === 'title') this.startNewRun();
    const w = generateWeapon({
      powerLevel: this.getPowerLevel(),
      forcedArchetype: archetype,
      forcedRarity: rarity,
      lootLuckBonus: this.getTotalLootLuck(),
      depth: this.currentDepth,
      sector: this.currentSector,
    });
    this.equipWeapon(w);
  }

  public debugDropWeapon(rarity: Rarity, archetype?: WeaponArchetypeId): Weapon | null {
    if (this.state === 'title') this.startNewRun();
    if (this.state !== 'playing') return null;
    const w = generateWeapon({
      powerLevel: this.getPowerLevel(),
      forcedRarity: rarity,
      forcedArchetype: archetype,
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
    this.gates = [];
    this.crates = [];
    this.barrels = [];
    this.barriers = [];
    this.elapsedSeconds = this.currentNodeDuration;
    this.timelineIndex = this.currentTimeline.length;
    this.spawnSectorBoss();
    this.emitHud();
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
    const ratio = Math.max(2, Math.round(BALANCE.condensationRatio));
    const { veteranCount, standardCount, effectiveFirepowerTroopers } = this.getSquadBreakdown();
    const nextVeteranProgress =
      this.trooperCount >= BALANCE.trooperHardCap ? 1 : standardCount / ratio;
    const progress = this.boss
      ? 1
      : Math.min(1, this.elapsedSeconds / Math.max(1, this.currentNodeDuration));

    return {
      state: this.state,
      heroHp: Math.ceil(this.heroHp),
      heroMaxHp: Math.ceil(this.mods.heroMaxHp),
      heroShield: Math.ceil(this.heroShield),
      heroMaxShield: Math.ceil(this.mods.heroMaxShield),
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
      weapon: this.weapon,
      effectiveDps: this.getEffectiveTeamDps(),
      critChanceTotal: this.getTotalCritChance(),
      wingmen: this.wingmen.map((wm) => {
        const cfg = WINGMAN_CONFIGS[wm.id];
        return {
          id: wm.id,
          name: cfg.shortName,
          level: wm.level,
          side: wm.side,
          color: wm.level === 3 ? cfg.overdriveColor : cfg.color,
        };
      }),
      drones: this.drones.map((d) => {
        const cfg = DRONE_CONFIGS[d.id];
        return {
          id: d.id,
          name: cfg.shortName,
          level: d.level,
          color: d.level === 3 ? cfg.overdriveColor : cfg.color,
        };
      }),
      mods: { ...this.mods },
      nodeBuffs: { ...this.nodeMods },
      depth: this.currentDepth,
      sector: this.currentSector,
      enemyLevel: this.getCurrentEnemyLevel(),
      enemyTier: getEnemyTier(this.getCurrentEnemyLevel()),
      baseStartingTroopers: this.baseStartingTroopers,
      nodeKind: this.currentNodeKind,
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
    };
  }

  // ==================== INPUT & RESIZE ====================

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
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

  private getTotalDamageMult(): number {
    return Math.max(0.55, this.mods.damageMult + this.nodeMods.damageAdd);
  }

  private getTotalFireRateMult(): number {
    return Math.max(0.55, this.mods.fireRateMult + this.nodeMods.fireRateAdd);
  }

  private getTotalCritChance(): number {
    return Math.max(0, this.weapon.critChance + this.mods.critChanceAdd + this.nodeMods.critChanceAdd);
  }

  private getTotalCritMult(): number {
    return this.weapon.critMult + this.mods.critDamageAdd;
  }

  private getOvercritBonusMult(): number {
    return this.hasRelic('overcrit_engine') ? 1.7 : 1.5;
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
    const rofMult = Math.min(1.85, this.getTotalFireRateMult() * this.getSquadFireRateMult());
    const trooperFr = Math.max(1.2, Math.min(9.5, 3.6 * rofMult));
    const dmgFactor = 0.5 + 0.5 * this.getTotalDamageMult();
    const perTrooperDps =
      weaponBaseVolleyDps * (BALANCE.trooperDamageMult * 0.35) * dmgFactor * rofMult;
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
    return Math.max(1, this.mods.scrapGainMult + this.weapon.scrapGainBonus + droneScrap);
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
    return this.mods.squadFireRateMult + this.weapon.squadFireRateBonus;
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
    // OVERCRIT! Massive escalation reward for stacking crit past 100%
    return Math.max(1, Math.round(baseDmg * mult * this.getOvercritBonusMult()));
  }

  private getSquadBreakdown(): {
    veteranCount: number;
    standardCount: number;
    effectiveFirepowerTroopers: number;
  } {
    const ratio = Math.max(2, Math.round(BALANCE.condensationRatio));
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
    const { veteranCount, standardCount } = this.getSquadBreakdown();
    const units: SquadDisplayUnit[] = [];
    const maxVis = Math.max(4, Math.round(BALANCE.maxVisibleTroopers));

    const visVets = Math.min(veteranCount, Math.min(8, maxVis));
    const visStd = Math.min(standardCount, Math.max(0, maxVis - visVets));

    const total = visVets + visStd;
    if (total === 0) return units;

    // Arrange behind Hero in crisp V-formation / chevron rows
    const rowCapacities = [3, 4, 5, 6];
    let idx = 0;
    const spread = 21 * BALANCE.formationSpread;

    for (let r = 0; r < rowCapacities.length && idx < total; r++) {
      const cap = rowCapacities[r];
      const countInRow = Math.min(cap, total - idx);
      const rowWidth = (countInRow - 1) * spread;
      const startX = this.playerX - rowWidth / 2;
      const y = PLAYER_Y + 26 + r * (19 * Math.min(1.2, BALANCE.formationSpread));

      for (let c = 0; c < countInRow; c++) {
        const isVeteran = idx < visVets;
        const jitterX = (r % 2 === 1 ? 0 : 0) + (c - (countInRow - 1) / 2) * 1.2;
        units.push({
          x: Math.max(ROAD_LEFT + 14, Math.min(ROAD_RIGHT - 14, startX + c * spread + jitterX)),
          y,
          isVeteran,
          scale: isVeteran ? 1.18 : 0.88,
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
      this.rings.push({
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
      next.rarity === 'legendary' ? 2 : 1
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
    const aug = PASSIVE_AUGMENTS.find((a) => a.id === augmentId);
    const { healHp, healShield, bonusTroopers, baseTrooperAdd } = applyPassiveAugmentStats(
      this.mods,
      augmentId
    );
    if (baseTrooperAdd > 0) this.baseStartingTroopers += baseTrooperAdd;
    if (bonusTroopers > 0) this.setTrooperCount(this.trooperCount + bonusTroopers);
    if (healShield > 0) this.heroShield = Math.min(this.mods.heroMaxShield, this.heroShield + healShield);
    if (healHp > 0) this.heroHp = Math.min(this.mods.heroMaxHp, this.heroHp + healHp);
    if (!this.augmentIds.includes(augmentId)) {
      this.augmentIds.push(augmentId);
    }
    const color = RARITY_TABLE[rarity].color;
    this.audio.playLootPickup(rarity);
    this.callbacks.onLootToast(aug ? aug.title.toUpperCase() : 'AUGMENT INSTALLED', color);
    this.spawnFloatingText(this.playerX, PLAYER_Y - 52, aug ? aug.title.toUpperCase() : 'AUGMENT!', color, 1.15, 1);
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

    // Keyboard fallback
    const keySpeed = 470;
    if (this.keys.left) this.targetX = this.clampPlayerX(this.targetX - keySpeed * dt);
    if (this.keys.right) this.targetX = this.clampPlayerX(this.targetX + keySpeed * dt);

    this.prevPlayerX = this.playerX;
    this.playerX += (this.targetX - this.playerX) * Math.min(1, dt * 36);
    this.playerX = this.clampPlayerX(this.playerX);

    // Smooth banking/tilt angle from horizontal slide speed
    const vx = (this.playerX - this.prevPlayerX) / Math.max(0.001, dt);
    const desiredBank = Math.max(-0.26, Math.min(0.26, vx * 0.00055));
    this.playerBankAngle += (desiredBank - this.playerBankAngle) * Math.min(1, dt * 16);

    // Timers
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.heroHurtFlash > 0) this.heroHurtFlash -= dt;
    if (this.heroInvulnTimer > 0) this.heroInvulnTimer -= dt;
    if (this.graceTimer > 0) this.graceTimer -= dt;
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.shakeTime > 0) this.shakeTime -= dt;

    // Hero Shield regeneration out of direct combat hits
    if (this.shieldRegenCooldown > 0) {
      this.shieldRegenCooldown -= dt;
    } else if (this.heroShield < this.mods.heroMaxShield) {
      const regenMult = this.hasRelic('aegis_reactor') ? 1.5 : 1.0;
      this.heroShield = Math.min(
        this.mods.heroMaxShield,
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
    this.updateVfx(dt);

    // Throttled HUD sync
    this.hudSyncTimer -= dt;
    if (this.hudSyncTimer <= 0) {
      this.hudSyncTimer = 0.09;
      this.emitHud();
    }
  }

  // ==================== SHOOTING: HERO, TROOPERS, WINGMEN, DRONES ====================

  private updateHeroShooting(dt: number): void {
    this.heroFireCooldown -= dt;
    if (this.heroFireCooldown > 0) return;

    const effectiveFr = this.weapon.fireRate * this.getTotalFireRateMult();
    this.heroFireCooldown = 1 / Math.max(0.4, effectiveFr);
    this.muzzleFlashTimer = 0.06;
    this.heroVolleyCount += 1;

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
        // Crisp twin-stream plasma rails!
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

      const rarityTier = Math.floor(RARITY_ORDER.indexOf(this.weapon.rarity) / 2);
      b.source = 'hero';
      b.archetype = this.weapon.archetype;
      b.rarity = this.weapon.rarity;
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
      b.knockback = 0;
      b.color =
        critTier === 2
          ? '#ff7b00'
          : critTier === 1
            ? '#fde047'
            : arch.projectileColor;
      b.width = arch.projectileWidth + (critTier === 2 ? 1.8 : critTier === 1 ? 0.8 : 0);
      b.length = arch.projectileLength + (critTier === 2 ? 6 : 0);
      b.life = this.weapon.archetype === 'ricochet_disc' ? 2.4 : 1.45;
      b.legendaryHook = this.weapon.legendaryHook;
      b.bouncesLeft = this.weapon.archetype === 'ricochet_disc' ? 2 + rarityTier : 0;
      b.hasSplit = false;
      b.chainCount = this.weapon.archetype === 'arc_coil' ? 2 + rarityTier : 0;
    }

    this.audio.playShot(this.weapon.archetype);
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
    const ratio = Math.max(2, Math.round(BALANCE.condensationRatio));
    const rawVet = veteranCount * ratio * BALANCE.veteranDamageBonus;
    const rawTotal = Math.max(1, rawVet + standardCount);
    const vetFirepowerTotal = effectiveFirepowerTroopers * (rawVet / rawTotal);
    const stdFirepowerTotal = effectiveFirepowerTroopers * (standardCount / rawTotal);

    const spawnPackBolt = (
      x: number,
      y: number,
      angle: number,
      firepower: number,
      isVeteran: boolean
    ): void => {
      const b = this.acquireBullet();
      if (!b) return;

      const critTier = this.rollCritTier(-0.22); // Troopers crit slightly less than Hero so Hero crits shine
      const streamDmg = this.computeCritDamage(perTrooperBaseDmg * firepower, critTier);
      const powerBoost = Math.min(isVeteran ? 1.65 : 1.45, 1 + Math.log2(Math.max(1, firepower)) * 0.16);
      const speed = isVeteran ? 820 : 780;

      b.source = isVeteran ? 'veteran' : 'trooper';
      b.archetype = 'pulse_repeater';
      b.rarity = this.weapon.rarity;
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
      b.color = isVeteran ? '#facc15' : '#67e8f9';
      b.width = (isVeteran ? 3.2 : 2.2) * powerBoost;
      b.length = (isVeteran ? 14 : 10.5) * (0.92 + powerBoost * 0.18);
      b.life = 1.25;
      b.legendaryHook = null;
    };

    // Veterans fire fanned golden piercing salvos (3 bolts for 1 Vet, up to 6 for 2+ Vets)
    // so condensing 10 troopers always feels like an explosive visual upgrade.
    if (vetUnits.length > 0 && veteranCount > 0) {
      const vetStreams = Math.min(vetUnits.length * 3, 6);
      const fpPerVetStream = vetFirepowerTotal / vetStreams;

      for (let s = 0; s < vetStreams; s++) {
        const u = vetUnits[s % vetUnits.length];
        const fanPos = vetStreams > 1 ? s / (vetStreams - 1) - 0.5 : 0;
        const jitter = (Math.random() - 0.5) * 0.03;
        const angle = fanPos * 0.16 + jitter;
        const offsetX = fanPos * (vetUnits.length === 1 ? 18 : 8);
        spawnPackBolt(u.x + offsetX, u.y, angle, fpPerVetStream, true);
      }
    }

    // Standard troopers add cyan support streams alongside any Veterans
    if (stdUnits.length > 0 && standardCount > 0) {
      const maxStd = vetUnits.length > 0 ? 4 : 6;
      const stdStreams = Math.min(stdUnits.length, maxStd);
      const fpPerStdStream = stdFirepowerTotal / stdStreams;

      for (let s = 0; s < stdStreams; s++) {
        const uIdx = Math.floor((s * stdUnits.length) / stdStreams);
        const u = stdUnits[uIdx];
        const spread = (Math.random() - 0.5) * 0.07;
        spawnPackBolt(u.x, u.y, spread, fpPerStdStream, false);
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
        b.archetype = wm.id === 'breacher_mech' ? 'gyro_rocket_pod' : wm.id === 'vanguard_bruiser' ? 'prism_scattergun' : 'pulse_repeater';
        b.rarity = wm.level === 3 ? 'legendary' : wm.level === 2 ? 'epic' : 'rare';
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
        b.color = color;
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
          this.fireDroneBeam(d, prio.x, prio.y, beamColor, 0.18);
          prio.applyDamage(dmg, critTier);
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
            this.hitEnemy(target, dmg, 0, target.x, target.y, 'drone', 22);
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
          this.fireDroneBeam(d, prio.x, prio.y, beamColor, 0.12);
          prio.applyDamage(dmg, 0);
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
  ): { x: number; y: number; applyDamage: (dmg: number, critTier: 0 | 1 | 2) => void } | null {
    // 1. Sector Boss exposed Crit Core or active parts
    if (prioritizeVaultsAndBoss && this.boss && !this.boss.defeated) {
      const targetPart =
        this.boss.parts.find((p) => p.kind === 'crit_core' && p.exposed && !p.destroyed) ??
        this.boss.parts.find((p) => !p.destroyed && p.kind !== 'crit_core');
      if (targetPart) {
        const px = this.boss.x + targetPart.offsetX;
        const py = this.boss.y + targetPart.offsetY;
        if (Math.hypot(px - ox, py - oy) <= range + 140) {
          return {
            x: px,
            y: py,
            applyDamage: (dmg, critTier) => this.hitBossPart(targetPart, dmg, critTier, px, py),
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
            applyDamage: (dmg, critTier) => this.hitCrate(c, dmg, critTier, c.x, c.y),
          };
        }
      }
    }

    // 3. Highest-HP visible enemy (Loot-Speeder / Mini-Boss / Barrier Bruiser / etc.)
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
            : e.kind === 'barrier_bruiser'
              ? 600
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
        applyDamage: (dmg, critTier) => this.hitEnemy(target, dmg, critTier, target.x, target.y, 'drone', 0, true),
      };
    }

    // 4. Armored Crates
    for (const c of this.crates) {
      if (c.y > 0 && Math.hypot(c.x - ox, c.y - oy) <= range) {
        return {
          x: c.x,
          y: c.y,
          applyDamage: (dmg, critTier) => this.hitCrate(c, dmg, critTier, c.x, c.y),
        };
      }
    }
    return null;
  }

  // ==================== BULLET COLLISIONS ====================

  private updateBullets(dt: number): void {
    let triggerMiniBossDraft = false;

    for (let i = this.activeBullets.length - 1; i >= 0; i--) {
      const b = this.activeBullets[i];
      if (!b.active) {
        this.activeBullets.splice(i, 1);
        continue;
      }

      // Optional homing steering (Legendary Hydra Gyro mini-rockets)
      if (b.homingTargetId !== undefined) {
        const target = this.enemies.find((e) => e.id === b.homingTargetId && !e.dead && e.hp > 0);
        if (target) {
          const desiredAngle = Math.atan2(target.x - b.x, -(target.y - b.y));
          const speed = Math.hypot(b.vx, b.vy);
          b.vx = Math.sin(desiredAngle) * speed;
          b.vy = -Math.cos(desiredAngle) * speed;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      // Ricochet Disc guardrail bounce physics (P2-6)
      if (b.bouncesLeft && b.bouncesLeft > 0) {
        const minX = ROAD_LEFT + 7;
        const maxX = ROAD_RIGHT - 7;
        if ((b.x <= minX && b.vx < 0) || (b.x >= maxX && b.vx > 0)) {
          b.x = b.x <= minX ? minX : maxX;
          b.vx = -b.vx;
          b.bouncesLeft -= 1;
          b.hitIds.clear();
          this.spawnSparks(b.x, b.y, '#00f0ff', 7);
          this.spawnSparks(b.x, b.y, '#ff2bd6', 4);
          this.rings.push({
            x: b.x,
            y: b.y,
            radius: 4,
            maxRadius: 24,
            color: '#00f0ff',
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
        b.active = false;
        this.activeBullets.splice(i, 1);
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
          bar.hp -= b.damage;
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
        b.active = false;
        this.activeBullets.splice(i, 1);
        continue;
      }

      // 2. Flip-Gates
      for (const g of this.gates) {
        if (g.consumed || g.lockedOut || b.hitIds.has(g.id)) continue;
        // Let bullets pass cleanly through fully Overclocked gates so players pivot DPS elsewhere
        if (g.overclocked && (BALANCE.gateClaimMode === 'on_pass' || g.value >= g.maxValue)) {
          continue;
        }
        if (b.x >= g.x && b.x <= g.x + g.w && b.y >= g.y && b.y <= g.y + g.h) {
          b.hitIds.add(g.id);
          this.damageGate(g, b.damage * b.gateFlipMult);
          this.spawnSparks(b.x, b.y, g.overclocked ? '#ff2bd6' : g.value >= 0 ? '#22c55e' : '#ff2e63', 2);
          consumed = true;
          break;
        }
      }
      if (consumed) {
        b.active = false;
        this.activeBullets.splice(i, 1);
        continue;
      }

      // 3. Explosive Barrels
      for (const barrel of this.barrels) {
        if (barrel.detonated || b.hitIds.has(barrel.id)) continue;
        const dist = Math.hypot(b.x - barrel.x, b.y - barrel.y);
        if (dist <= barrel.radius + 6) {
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
                b.legendaryHook === 'arc_overload_burst'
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
        b.active = false;
        this.activeBullets.splice(i, 1);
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
          const dmg = Math.round(b.damage * b.vaultBreakerMult);
          this.hitCrate(c, dmg, b.critTier, b.x, b.y);
          if (b.blastRadius > 0) {
            const ratio = b.source === 'hero' ? this.getHeroBlastRatio() : 0.6;
            if (this.triggerBlastAoE(b.x, b.y, b.blastRadius, Math.round(dmg * ratio), -1)) {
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
        b.active = false;
        this.activeBullets.splice(i, 1);
        continue;
      }

      // 5. Sector Boss Multi-Parts
      if (this.boss && !this.boss.defeated) {
        let hitBoss = false;
        for (const part of this.boss.parts) {
          if (part.destroyed || b.hitIds.has(part.id)) continue;
          if (part.kind === 'crit_core' && !part.exposed) continue;
          const px = this.boss.x + part.offsetX;
          const py = this.boss.y + part.offsetY;
          if (
            b.x >= px - part.w / 2 &&
            b.x <= px + part.w / 2 &&
            b.y >= py - part.h / 2 &&
            b.y <= py + part.h / 2
          ) {
            b.hitIds.add(part.id);
            const dmg = Math.round(b.damage * b.vaultBreakerMult);
            this.hitBossPart(part, dmg, b.critTier, b.x, b.y);
            if (b.blastRadius > 0) {
              const ratio = b.source === 'hero' ? this.getHeroBlastRatio() * 0.72 : 0.45;
              this.triggerBlastAoE(b.x, b.y, b.blastRadius, Math.round(dmg * ratio), -1);
            }
            if (b.legendaryHook === 'crit_split_3' && b.critTier >= 1) {
              this.spawnCritSplitBolts(b.x, b.y, b.damage * 0.55, part.id);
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
        // Fallback hull hit if inside main War-Rig chassis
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
          const dmg = Math.round(b.damage * b.vaultBreakerMult * 0.65);
          this.damageBossHull(dmg, b.critTier, b.x, b.y);
          if (b.blastRadius > 0) {
            const ratio = b.source === 'hero' ? this.getHeroBlastRatio() * 0.8 : 0.5;
            this.triggerBlastAoE(b.x, b.y, b.blastRadius, Math.round(dmg * ratio), -1);
          }
          consumed = true;
        }
      }
      if (consumed) {
        b.active = false;
        this.activeBullets.splice(i, 1);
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
          const isHeavy = e.kind === 'mini_boss' || e.kind === 'barrier_bruiser';
          const finalDmg = Math.round(b.damage * (isHeavy ? b.vaultBreakerMult : 1));
          const killedMini = this.hitEnemy(
            e,
            finalDmg,
            b.critTier,
            b.x,
            b.y,
            b.source,
            b.knockback,
            b.piercesShields
          );
          if (killedMini) triggerMiniBossDraft = true;

          if (b.blastRadius > 0) {
            const ratio = b.source === 'hero' ? this.getHeroBlastRatio() : 0.62;
            if (this.triggerBlastAoE(b.x, b.y, b.blastRadius, Math.round(finalDmg * ratio), e.id)) {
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
                b.legendaryHook === 'arc_overload_burst'
              )
            ) {
              triggerMiniBossDraft = true;
            }
          }
          if (b.legendaryHook === 'crit_split_3' && b.critTier >= 1) {
            this.spawnCritSplitBolts(b.x, b.y, finalDmg * 0.55, e.id);
          } else if (b.legendaryHook === 'gyro_cluster_mini') {
            this.spawnGyroClusterRockets(b.x, b.y, finalDmg * 0.45, e.id);
          }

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

      if (consumed) {
        b.active = false;
        this.activeBullets.splice(i, 1);
      }
    }

    // Safe single-pass sweeps
    this.enemies = this.enemies.filter((e) => !e.dead);
    this.crates = this.crates.filter((c) => !c.broken);
    this.barrels = this.barrels.filter((bar) => !bar.detonated);
    this.barriers = this.barriers.filter((bar) => !bar.broken);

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
    isHyperdrive: boolean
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
    const arcColor = critTier === 2 ? '#ff7b00' : critTier === 1 ? '#fde047' : '#a855f7';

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
        if (this.hitEnemy(bestEnemy, chainDmg, critTier, bestEnemy.x, bestEnemy.y, 'hero', 0, false)) {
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
          if (this.triggerBlastAoE(curX, curY, 105, Math.round(baseDmg * 0.55), bestEnemy.id)) {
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

  private spawnCritSplitBolts(x: number, y: number, dmg: number, ignoreId: number): void {
    const angles = [-0.45, 0, 0.45];
    for (const a of angles) {
      const b = this.acquireBullet();
      if (!b) break;
      b.source = 'hero';
      b.archetype = 'pulse_repeater';
      b.rarity = 'legendary';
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

  private spawnGyroClusterRockets(x: number, y: number, dmg: number, ignoreId: number): void {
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

  private hitEnemy(
    e: Enemy,
    dmg: number,
    critTier: 0 | 1 | 2,
    hitX: number,
    hitY: number,
    source: BulletSource,
    knockback = 0,
    piercesShields = false
  ): boolean {
    if (e.dead) return false;
    e.hitFlash = 0.085;

    // Barrier Bruiser frontal energy shield absorbs non-piercing shots first!
    if (e.shieldHp > 0 && !piercesShields) {
      const absorbed = Math.min(e.shieldHp, dmg);
      e.shieldHp -= absorbed;
      const overflow = dmg - absorbed;
      this.recordDamage(dmg, critTier);
      this.spawnSparks(hitX, hitY, '#38bdf8', 3);
      if (overflow > 0) {
        e.hp -= overflow;
      }
      this.emitDamageNumber(e.id, hitX, hitY - 8, dmg, critTier, source, '#38bdf8');
      this.audio.playHit(critTier);
    } else {
      e.hp -= dmg;
      this.recordDamage(dmg, critTier);
      this.emitDamageNumber(e.id, hitX, hitY - 8, dmg, critTier, source);
      this.spawnSparks(
        hitX,
        hitY,
        critTier === 2 ? '#ff7b00' : critTier === 1 ? '#fde047' : '#ff2e63',
        critTier === 2 ? 7 : critTier === 1 ? 4 : 2
      );
      this.audio.playHit(critTier);
      if (critTier === 2) {
        this.addShake(5.5, 0.14);
      }
    }

    // Knockback pulse (e.g. Vanguard Bruiser Wingman)
    if (knockback > 0 && e.kind !== 'mini_boss' && e.kind !== 'loot_speeder') {
      e.y = Math.max(40, e.y - knockback * 0.48);
      e.knockbackTimer = 0.16;
      if (e.engaged && e.y < PLAYER_Y - 46) {
        e.engaged = false;
      }
    }

    if (e.hp <= 0) {
      return this.killEnemy(e);
    }
    return false;
  }

  private killEnemy(e: Enemy): boolean {
    if (e.dead) return false;
    e.dead = true;
    this.stats.kills += 1;
    this.stats.score += e.score;

    const isHeavy = e.kind === 'mini_boss' || e.kind === 'loot_speeder' || e.kind === 'barrier_bruiser';
    this.audio.playExplosion(e.kind === 'mini_boss' || e.kind === 'bomb_bot');
    this.addShake(e.kind === 'mini_boss' ? 11 : e.kind === 'bomb_bot' ? 6 : 2.5, e.kind === 'mini_boss' ? 0.3 : 0.12);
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

    // Drop Run Scrap shard
    const scrapAmt = Math.round(e.scrapReward * this.getTotalScrapMult());
    if (e.kind === 'loot_speeder') {
      // OUTRUN LOOT FOUNTAIN!
      this.spawnFloatingText(e.x, e.y - 16, 'LOOT FOUNTAIN!', '#ff7b00', 1.4, 2);
      const fountainWeapon = generateWeapon({
        powerLevel: this.getPowerLevel() + 0.35,
        source: 'vault',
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
      for (let k = 0; k < 6; k++) {
        this.drops.push({
          id: this.nextEntityId++,
          kind: 'scrap',
          x: e.x + (Math.random() - 0.5) * 60,
          y: e.y + (Math.random() - 0.5) * 30,
          vx: (Math.random() - 0.5) * 90,
          vy: 115 + Math.random() * 45,
          scrapAmount: Math.round(18 * this.getTotalScrapMult()),
          rarity: 'legendary',
          pulse: Math.random() * 6,
          collected: false,
          magnetized: false,
        });
      }
      this.audio.playLootPickup('legendary');
    } else if (scrapAmt > 0) {
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'scrap',
        x: e.x,
        y: e.y,
        vx: (Math.random() - 0.5) * 30,
        vy: 128,
        scrapAmount: scrapAmt,
        rarity: isHeavy ? 'rare' : 'uncommon',
        pulse: 0,
        collected: false,
        magnetized: false,
      });
    }

    // Bomb-Bot explodes in AoE on death — scaled to 2.2x Runner HP so chain pops stay punchy at every level!
    if (e.kind === 'bomb_bot') {
      const blastDmg = Math.round(getEnemyStatsForLevel('swarm_runner', e.level).hp * 2.2);
      this.triggerBlastAoE(e.x, e.y, 92, blastDmg, e.id);
    }

    // Remove any sniper beam tied to this sniper
    if (e.kind === 'lane_sniper') {
      this.sniperBeams = this.sniperBeams.filter((beam) => beam.enemyId !== e.id);
    }

    if (e.kind === 'mini_boss') {
      this.nodeElitesDefeated += 1;
      this.miniBossDefeated = true;
      this.spawnFloatingText(e.x, e.y, 'ENFORCER DESTROYED!', '#fbbf24', 1.35, 2);
      return true;
    }
    return false;
  }

  private detonateBarrel(barrel: ExplosiveBarrel): boolean {
    if (barrel.detonated) return false;
    barrel.detonated = true;
    this.audio.playExplosion(true);
    this.addShake(8, 0.2);
    this.spawnSparks(barrel.x, barrel.y, '#ff7b00', 22);
    this.rings.push({
      x: barrel.x,
      y: barrel.y,
      radius: 12,
      maxRadius: barrel.blastRadius,
      color: '#ff7b00',
      life: 0.28,
      maxLife: 0.28,
      lineWidth: 4,
    });
    this.spawnFloatingText(barrel.x, barrel.y - 12, 'BOOM!', '#fbbf24', 1.15, 1);

    // Chain-detonate adjacent barrels!
    let killedMini = this.triggerBlastAoE(barrel.x, barrel.y, barrel.blastRadius, barrel.blastDamage, -1);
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
    ignoreEnemyId: number
  ): boolean {
    let killedMini = false;
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius: radius,
      color: '#fb923c',
      life: 0.22,
      maxLife: 0.22,
    });

    for (let i = 0; i < this.enemies.length; i++) {
      const target = this.enemies[i];
      if (!target || target.dead || target.id === ignoreEnemyId || target.hp <= 0) continue;
      if (Math.hypot(target.x - x, target.y - y) <= radius + target.radius) {
        target.hp -= blastDmg;
        target.hitFlash = 0.08;
        this.recordDamage(blastDmg, 0);
        this.spawnDamageNumber(target.x, target.y - 10, blastDmg, 0, '#fb923c');
        if (target.hp <= 0) {
          if (this.killEnemy(target)) killedMini = true;
        }
      }
    }
    return killedMini;
  }

  private hitCrate(c: LootCrate, dmg: number, critTier: 0 | 1 | 2, hitX: number, hitY: number): void {
    if (c.broken) return;

    if (c.unlocked) {
      if (!c.overclockEligible || c.overclocked) return;
      c.overclockCharge = Math.min(c.overclockNeeded, c.overclockCharge + dmg);
      c.hitFlash = 0.08;
      this.recordDamage(dmg, critTier);
      this.spawnSparks(hitX, hitY, '#ff2bd6', 3);
      this.audio.playHit(critTier);

      if (c.overclockCharge >= c.overclockNeeded) {
        c.overclocked = true;
        c.rarity = bumpRarity(c.rarity, 1);
        c.weapon = generateWeapon({
          powerLevel: this.getPowerLevel(),
          forcedRarity: c.rarity,
          lootLuckBonus: this.getTotalLootLuck(),
          depth: this.currentDepth,
          sector: this.currentSector,
        });
        const nextMeta = RARITY_TABLE[c.rarity];
        this.spawnFloatingText(c.x, c.y - 18, `OVERCLOCKED! → ${nextMeta.label}`, '#ff2bd6', 1.25, 2);
        this.rings.push({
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
        this.audio.playLootPickup(c.rarity);
        this.addShake(6, 0.18);
        this.breakCrate(c);
      }
      return;
    }

    if (c.hp <= 0) return;
    c.hp -= dmg;
    c.hitFlash = 0.08;
    this.recordDamage(dmg, critTier);
    this.spawnDamageNumber(hitX, hitY - 8, dmg, critTier);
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
    this.rings.push({
      x: c.x,
      y: c.y,
      radius: 10,
      maxRadius: c.kind === 'vault' ? 76 : 54,
      color: meta.color,
      life: 0.28,
      maxLife: 0.28,
    });

    if (c.kind === 'vault') {
      this.stats.vaultsCracked += 1;
      this.spawnFloatingText(c.x, c.y - 14, 'VAULT CRACKED!', '#fbbf24', 1.3, 2);
      if (this.state === 'playing') {
        this.openSynthTerminalDraft('VAULT CRATE CRACKED // SYNTH-TERMINAL', 'vault');
      }
    } else if (c.weapon) {
      this.drops.push({
        id: this.nextEntityId++,
        kind: 'weapon',
        x: c.x,
        y: c.y,
        vx: 0,
        vy: 104,
        weapon: c.weapon,
        scrapAmount: c.weapon.salvageValue,
        rarity: c.weapon.rarity,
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
      this.setTrooperCount(this.trooperCount + g.step);
      callout = `+${g.step} TROOPER!`;
      color = '#22c55e';
    } else if (g.kind === 'troopers_mult') {
      if (g.value >= 2) {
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
        const bonus = OVERCLOCK_CONFIG.gateBonus[g.kind];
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
          }
          this.emitHud();
        } else {
          g.value += bonus;
          g.maxValue = Math.max(g.maxValue, g.value);
        }

        const ocLabel =
          g.kind === 'troopers' || g.kind === 'troopers_mult'
            ? `OVERCLOCKED! +${bonus}`
            : `OVERCLOCKED! +${bonus}%`;
        this.spawnFloatingText(gx, g.y - 14, ocLabel, '#ff2bd6', 1.28, 2);
        this.rings.push({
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
      }

      if (BALANCE.gateClaimMode === 'on_hit' && g.value > 0) {
        this.grantGateHitBonus(g);
        if (g.value >= g.maxValue && (!g.overclockEligible || g.overclocked)) {
          g.consumed = true;
          this.rings.push({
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

  private applySquadDamage(trooperLoss: number, heroDirectDamage: number, bypassTroopers = false): void {
    if (
      this.nodeOutroKind !== 'none' ||
      this.heroInvulnTimer > 0 ||
      this.graceTimer > 0 ||
      this.state !== 'playing'
    ) {
      return;
    }

    if (!bypassTroopers && this.trooperCount > 0 && trooperLoss > 0) {
      // Layer 1: Shave Troopers first!
      const lost = Math.min(this.trooperCount, trooperLoss);
      const overflow = trooperLoss - lost;
      this.setTrooperCount(this.trooperCount - lost);
      this.audio.playSquadHit(false);
      this.addShake(6.5, 0.18);
      this.spawnFloatingText(this.playerX, PLAYER_Y - 26, `-${lost} TROOPERS`, '#ff2e63', 1.15, 1);
      this.spawnSparks(this.playerX, PLAYER_Y + 20, '#ff2e63', 12);

      if (overflow > 0) {
        // Excess collision damage spills into Hero Shield -> Hero HP
        this.applyHeroDamage(Math.round(heroDirectDamage * (overflow / trooperLoss)));
      } else {
        this.heroInvulnTimer = 0.22;
      }
      this.emitHud();
      return;
    }

    // Layer 2: Hero Shield -> Hero HP
    this.applyHeroDamage(heroDirectDamage);
  }

  private applyHeroDamage(amount: number): void {
    if (amount <= 0 || this.nodeOutroKind !== 'none') return;
    let remaining = amount;
    this.shieldRegenCooldown = BALANCE.shieldRegenDelay;

    if (this.heroShield > 0) {
      const absorbed = Math.min(this.heroShield, remaining);
      this.heroShield -= absorbed;
      remaining -= absorbed;
      this.spawnFloatingText(this.playerX, PLAYER_Y - 34, `SHIELD -${Math.ceil(absorbed)}`, '#38bdf8', 1.05, 0);
    }

    if (remaining > 0) {
      this.heroHp = Math.max(0, this.heroHp - remaining);
      this.heroHurtFlash = 0.3;
      this.spawnFloatingText(this.playerX, PLAYER_Y - 18, `HP -${Math.ceil(remaining)}`, '#ff2e63', 1.2, 1);
    }

    this.heroInvulnTimer = 0.35;
    this.audio.playSquadHit(true);
    this.addShake(10, 0.24);
    this.emitHud();

    if (this.heroHp <= 0) {
      this.nodeOutroKind = 'defeat_fade';
      this.nodeOutroDuration = 1.45;
      this.nodeOutroTimer = 1.45;
      this.spawnSparks(this.playerX, PLAYER_Y, '#ff2e63', 34);
      this.rings.push({
        x: this.playerX,
        y: PLAYER_Y,
        radius: 10,
        maxRadius: 110,
        color: '#ff2e63',
        life: 0.55,
        maxLife: 0.55,
        lineWidth: 4,
      });
      this.addShake(14, 0.4);
      this.audio.playExplosion(true);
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
    if (this.shakeTime > 0) this.shakeTime -= dt;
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
        const palette = ['#ff7b00', '#fde047', '#f43f8e'];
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
        heroMaxShield: Math.round(this.mods.heroMaxShield),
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
        stats: { ...this.stats },
      };
      this.callbacks.onNodeComplete(result);
    } else {
      this.callbacks.onRunEnd({ ...this.stats }, this.weapon, hud.wingmen, hud.drones);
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
        this.applySquadDamage(Math.abs(g.value), Math.abs(g.value) * 6, false);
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
        this.applySquadDamage(Math.abs(g.value), Math.abs(g.value) * 6, false);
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
    const salvage = Math.max(1, Math.round(d.scrapAmount * this.getTotalScrapMult()));
    this.addScrap(salvage);
    this.audio.playSalvage();
    const fx = Math.max(ROAD_LEFT + 60, Math.min(ROAD_RIGHT - 60, d.x));
    const fy = pickedUp ? d.y - 20 : WORLD_H - 42;
    const sparkY = pickedUp ? d.y : WORLD_H - 22;
    this.spawnSparks(d.x, sparkY, '#fde047', pickedUp ? 16 : 10);
    this.spawnSparks(d.x, sparkY, '#f59e0b', pickedUp ? 8 : 5);
    if (pickedUp) {
      this.rings.push({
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
        isAutoScrapWeapon(d.weapon.dps, this.weapon.dps)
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
          if (isAutoScrapWeapon(d.weapon.dps, this.weapon.dps)) {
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
    const speedScale = BALANCE.laneSpeedScale;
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

      if (e.kind === 'loot_speeder') {
        const dir = e.speederDir ?? 1;
        e.x += dir * 82 * speedScale * dt;
        e.y += Math.sin(e.wobblePhase * 0.6) * 24 * dt;
        if (e.x < ROAD_LEFT - 55 || e.x > ROAD_RIGHT + 55) {
          this.spawnFloatingText(ROAD_CENTER, e.y, 'SPEEDER ESCAPED!', '#94a3b8', 1.0, 0);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.kind === 'lane_sniper') {
        this.updateLaneSniper(e, dt);
        if (e.y > WORLD_H + 55) {
          this.sniperBeams = this.sniperBeams.filter((beam) => beam.enemyId !== e.id);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      if (e.kind === 'bomb_bot') {
        e.y += e.vy * speedScale * dt;
        // Bomb-Bots funnel aggressively toward the squad below enemyConvergeY!
        if (e.y >= BALANCE.enemyConvergeY) {
          const dx = this.playerX - e.x;
          const t = Math.min(1, (e.y - BALANCE.enemyConvergeY) / Math.max(1, engageLineY - BALANCE.enemyConvergeY));
          const chaseSpeed = (75 + 130 * t) * speedScale;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), chaseSpeed * dt);
        }
        if (e.y >= engageLineY) {
          e.y = engageLineY;
          const dx = this.playerX - e.x;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), 215 * speedScale * dt);
        }
        e.x = Math.max(ROAD_LEFT + e.radius, Math.min(ROAD_RIGHT - e.radius, e.x));

        const dist = Math.hypot(e.x - this.playerX, e.y - (PLAYER_Y - 4));
        if (dist <= e.radius + squadRadius * 0.78) {
          this.applySquadDamage(e.trooperDamage, e.heroDamage, false);
          this.audio.playExplosion(true);
          this.spawnSparks(e.x, e.y, '#ff7b00', 18);
          this.rings.push({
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

      // Marching Horde Units: swarm_runner, barrier_bruiser, mini_boss
      // Mobs (runners & bruisers) are LANE-LOCKED: they march straight down their own lane and never
      // drift toward the squad, so you must slide into that lane to clear them. Only the Mini-Boss
      // still homes in. On reaching the Defense Line they dig in and keep attacking until gunned down.
      const laneLocked = e.kind !== 'mini_boss' && e.laneX !== undefined;
      if (!e.engaged) {
        e.y += e.vy * speedScale * dt;
        if (e.kind === 'mini_boss') {
          const targetX = e.y >= BALANCE.enemyConvergeY ? this.playerX : ROAD_CENTER + Math.sin(e.wobblePhase * 0.35) * 85;
          const dx = targetX - e.x;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), 85 * speedScale * dt);
        } else if (laneLocked) {
          const slotX = (e.laneX ?? e.x) + (e.laneOffsetX ?? 0) + Math.sin(e.wobblePhase * 0.4) * 3;
          e.x += (slotX - e.x) * Math.min(1, dt * 6);
        }
        e.x = Math.max(ROAD_LEFT + e.radius, Math.min(ROAD_RIGHT - e.radius, e.x));

        const dist = Math.hypot(e.x - this.playerX, e.y - (PLAYER_Y - 4));
        if (e.y >= engageLineY || dist <= e.radius + squadRadius * 0.78) {
          e.engaged = true;
          e.y = Math.min(e.y, engageLineY);
          e.attackCooldown = 0.25; // quick first strike once they reach you!
        }
      } else if (laneLocked) {
        // Dug in at the Defense Line inside THEIR lane. They hold position (staggered rows so the pile
        // reads clearly) and never leave until killed.
        const row = e.id % 3;
        const holdY = PLAYER_Y - 30 - row * 16 - (e.kind === 'barrier_bruiser' ? 10 : 0);
        e.y += (holdY - e.y) * Math.min(1, dt * 8);
        const slotX = (e.laneX ?? e.x) + (e.laneOffsetX ?? 0);
        e.x += (slotX - e.x) * Math.min(1, dt * 8);

        e.attackCooldown = (e.attackCooldown ?? BALANCE.enemyAttackInterval) - dt;
        const inStrikeRange = Math.abs(e.x - this.playerX) <= squadRadius + e.radius + 14;
        if (e.attackCooldown <= 0) {
          e.attackFlash = 0.22;
          if (inStrikeRange) {
            // You're in their lane: full-strength melee.
            e.attackCooldown = BALANCE.enemyAttackInterval * (e.kind === 'barrier_bruiser' ? 1.2 : 1.0);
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
            this.zaps.push({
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
      } else {
        // Mini-Boss engaged at the Defense Line: relentlessly closes onto playerX and melee-attacks your squad!
        const meleeY = PLAYER_Y - 44;
        e.y += (meleeY - e.y) * Math.min(1, dt * 8);

        const desiredOffset = ((e.id % 5) - 2) * 14;
        const targetX = Math.max(
          ROAD_LEFT + e.radius,
          Math.min(ROAD_RIGHT - e.radius, this.playerX + desiredOffset)
        );
        const dx = targetX - e.x;
        const chaseSpeed = 115 * speedScale;
        e.x += Math.sign(dx) * Math.min(Math.abs(dx), chaseSpeed * dt);

        e.attackCooldown = (e.attackCooldown ?? BALANCE.enemyAttackInterval) - dt;
        const inStrikeRange = Math.abs(e.x - this.playerX) <= squadRadius + e.radius + 14;
        if (inStrikeRange && e.attackCooldown <= 0) {
          e.attackCooldown = BALANCE.enemyAttackInterval;
          e.attackFlash = 0.22;
          this.applySquadDamage(e.trooperDamage, e.heroDamage, false);
          this.spawnSparks(e.x, e.y + e.radius * 0.6, '#ff2e63', 10);
        }
      }
    }
  }

  private updateLaneSniper(e: Enemy, dt: number): void {
    const stopY = e.sniperStopY ?? 210;
    if (e.sniperState === 'entering') {
      e.y += e.vy * dt;
      if (e.y >= stopY) {
        e.y = stopY;
        e.sniperState = 'aiming';
        e.sniperTimer = 1.35;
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
        beam.progress = Math.min(1, 1 - (e.sniperTimer ?? 0) / 1.35);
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

  // ==================== MULTI-PART SECTOR BOSS (P1-6) ====================

  private spawnSectorBoss(): void {
    const bossCfg = getSectorBossHpForSector(this.currentSector);
    const turretHp = bossCfg.turretHp;
    const armorHp = bossCfg.armorHp;
    const coreHp = bossCfg.coreHp;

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

    const totalMaxHp = bossCfg.totalHp;
    const bossName = `OUTRUN WAR-RIG MK-${this.currentSector + 3}${this.currentSector >= 2 ? ' OD' : ''} · LV.${bossCfg.level}`;
    this.phaseLabel = `S${this.currentSector} · BOSS LV.${bossCfg.level}`;
    this.audio.setMusicMode('boss');
    this.boss = {
      id: this.nextEntityId++,
      name: bossName,
      x: ROAD_CENTER,
      y: -95,
      targetY: SECTOR_BOSS_CONFIG.targetY,
      w: SECTOR_BOSS_CONFIG.width,
      h: SECTOR_BOSS_CONFIG.height,
      hp: totalMaxHp,
      maxHp: totalMaxHp,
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
      hitFlash: 0,
      defeated: false,
    };

    this.showBanner(
      '⚠ SECTOR BOSS: OUTRUN WAR-RIG',
      'BREAK TURRETS & ARMOR PROW TO EXPOSE CRIT CORE',
      '#ff2e63',
      3.2
    );
    this.audio.playSniperTelegraph();
  }

  private hitBossPart(part: BossPart, dmg: number, critTier: 0 | 1 | 2, hitX: number, hitY: number): void {
    if (!this.boss || this.boss.defeated || part.destroyed) return;

    let finalDmg = dmg;
    let finalCrit = critTier;
    if (part.kind === 'crit_core') {
      // Exposed Crit Core guarantees Crit / escalates to Overcrit + bonus multiplier!
      finalDmg = Math.round(dmg * SECTOR_BOSS_CONFIG.critCoreDamageMult);
      finalCrit = critTier >= 1 ? 2 : 1;
    }

    part.hp = Math.max(0, part.hp - finalDmg);
    part.hitFlash = 0.08;
    this.boss.hp = Math.max(0, this.boss.hp - finalDmg);
    this.boss.hitFlash = 0.06;

    this.recordDamage(finalDmg, finalCrit);
    this.spawnDamageNumber(hitX, hitY - 8, finalDmg, finalCrit);
    this.spawnSparks(hitX, hitY, part.kind === 'crit_core' ? '#ff7b00' : '#fde047', finalCrit === 2 ? 7 : 3);
    this.audio.playHit(finalCrit);

    if (part.hp <= 0 && !part.destroyed) {
      part.destroyed = true;
      this.audio.playExplosion(true);
      this.addShake(11, 0.28);
      const px = this.boss.x + part.offsetX;
      const py = this.boss.y + part.offsetY;
      this.spawnSparks(px, py, '#ff7b00', 26);
      this.rings.push({
        x: px,
        y: py,
        radius: 12,
        maxRadius: 72,
        color: '#ff7b00',
        life: 0.32,
        maxLife: 0.32,
      });
      this.spawnFloatingText(px, py, `${part.label} BROKEN!`, '#fbbf24', 1.25, 2);

      // Expose Crit Core when Armor Prow breaks OR both turrets are destroyed!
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
        // Destroying Crit Core finishes off a huge chunk of War-Rig hull
        this.boss.hp = Math.max(0, this.boss.hp - Math.round(this.boss.maxHp * 0.25));
      }
    }

    if (this.boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private damageBossHull(dmg: number, critTier: 0 | 1 | 2, hitX: number, hitY: number): void {
    if (!this.boss || this.boss.defeated) return;
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlash = 0.06;
    this.recordDamage(dmg, critTier);
    this.spawnDamageNumber(hitX, hitY - 8, dmg, critTier);
    this.spawnSparks(hitX, hitY, '#cbd5e1', 2);
    this.audio.playHit(critTier);

    if (this.boss.hp <= 0) {
      this.defeatBoss();
    }
  }

  private defeatBoss(): void {
    if (!this.boss || this.boss.defeated) return;
    this.boss.defeated = true;
    this.boss.laser.active = false;
    this.sniperBeams = [];
    for (const enemy of this.enemies) {
      this.spawnSparks(enemy.x, enemy.y, '#ff7b00', 8);
    }
    this.enemies = [];
    this.magnetizeAllDrops();

    this.stats.score += 2500;
    this.addScrap(Math.round(120 * this.getTotalScrapMult()));
    this.audio.playExplosion(true);
    this.addShake(15, 0.45);
    this.spawnSparks(this.boss.x, this.boss.y, '#ff7b00', 48);
    this.rings.push({
      x: this.boss.x,
      y: this.boss.y,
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
    this.victorySoundPlayed = true;
    this.emitHud();
  }

  private updateBoss(dt: number): void {
    const boss = this.boss;
    if (!boss || boss.defeated) return;

    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    for (const part of boss.parts) {
      if (part.hitFlash > 0) part.hitFlash -= dt;
    }

    // Enter smoothly to targetY
    if (boss.y < boss.targetY) {
      boss.y += (boss.targetY - boss.y) * Math.min(1, dt * 3.2) + 40 * dt;
      if (boss.y > boss.targetY) boss.y = boss.targetY;
      return;
    }

    // Gentle strafe across the upper highway
    boss.strafePhase += dt * (boss.phase >= 2 ? 1.15 : 0.8);
    boss.x = ROAD_CENTER + Math.sin(boss.strafePhase) * 38;

    // Sweeping telegraphed lane laser attack
    const laser = boss.laser;
    if (laser.active) {
      laser.timer -= dt;
      if (laser.phase === 'telegraph') {
        if (laser.timer <= 0) {
          laser.phase = 'firing';
          laser.duration = SECTOR_BOSS_CONFIG.laserFireSeconds;
          laser.timer = laser.duration;
          laser.hitCooldown = 0;
          this.audio.playLaserFire();
          this.addShake(5, 0.2);
        }
      } else {
        // Sweep beam from startX -> endX
        const progress = 1 - Math.max(0, laser.timer / Math.max(0.01, laser.duration));
        laser.laneX = laser.startX + (laser.endX - laser.startX) * progress;
        if (laser.hitCooldown > 0) laser.hitCooldown -= dt;
        if (
          laser.hitCooldown <= 0 &&
          Math.abs(this.playerX - laser.laneX) <= laser.width / 2 + 12
        ) {
          laser.hitCooldown = 0.45;
          this.applySquadDamage(0, laser.damagePerHit, true);
        }
        if (laser.timer <= 0) {
          laser.active = false;
          boss.attackCooldown = Math.max(2.6, SECTOR_BOSS_CONFIG.attackInterval - (boss.phase - 1) * 0.6);
        }
      }
    } else {
      boss.attackCooldown -= dt;
      if (boss.attackCooldown <= 0) {
        const leftToRight = Math.random() < 0.5;
        laser.active = true;
        laser.phase = 'telegraph';
        laser.duration = SECTOR_BOSS_CONFIG.laserTelegraphSeconds;
        laser.timer = laser.duration;
        laser.startX = leftToRight ? ROAD_LEFT + 62 : ROAD_RIGHT - 62;
        laser.endX = leftToRight ? ROAD_RIGHT - 78 : ROAD_LEFT + 78;
        laser.laneX = laser.startX;
        this.audio.playSniperTelegraph();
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
    const turretsAlive = boss.parts.filter(
      (p) => (p.kind === 'left_turret' || p.kind === 'right_turret') && !p.destroyed
    ).length;
    boss.spawnAddCooldown -= dt;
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

  private advanceLaneRotation(): void {
    this.laneWaveCounter += 1;
    // Hold the Horde lane steady for 3 waves so lane-reading feels clear, then rotate cleanly
    if (this.laneWaveCounter % 3 === 0) {
      const rotation: LaneIndex[] = [2, 0, 1];
      const nextIdx = (rotation.indexOf(this.activeHordeLane) + 1) % rotation.length;
      this.activeHordeLane = rotation[nextIdx];
    }
  }

  private updateZoneDirector(dt: number): void {
    if (this.boss) return;

    const density = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind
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
      this.fillerCooldown = Math.max(1.65, density.fillerInterval * cadenceMult);
    }

    // 10-second warning before Exit Interchange arrives on non-boss combat nodes
    if (
      !this.currentEncounter.hasBoss &&
      !this.finishWarningShown &&
      this.elapsedSeconds >= Math.max(0, this.currentNodeDuration - 10)
    ) {
      this.finishWarningShown = true;
      this.phaseLabel = `${this.currentEncounter.title} · FINAL STRETCH · LV.${this.getCurrentEnemyLevel()}`;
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

    // Continuous lively 3-lane triage waves: 1 Horde Lane (+ Dual-Lane Surges mid/late) + Power-Up Option Lanes
    const activeCap = Math.max(BALANCE.maxActiveEnemies, density.maxActiveEnemies);
    this.fillerCooldown -= dt;
    if (
      this.fillerCooldown <= 0 &&
      this.enemies.length < activeCap &&
      !this.boss &&
      (this.currentEncounter.hasBoss || this.elapsedSeconds < this.currentNodeDuration - 4.5)
    ) {
      const isVault = this.currentNodeKind === 'vault_heist';
      const scale = this.currentEncounter.difficultyMult * (0.95 + this.getPowerLevel() * 0.14);
      const enemyLevel = this.getCurrentEnemyLevel();
      this.fillerCooldown = Math.max(1.65, density.fillerInterval * cadenceMult);
      this.advanceLaneRotation();
      const { powerLaneA, powerLaneB, hordeX, powerAX, powerBX } = this.getThreeLaneSetup();
      const roll = Math.random();
      const dualLane = !isVault && Math.random() < density.dualLaneChance;
      const secondaryLane = Math.random() < 0.5 ? powerLaneA : powerLaneB;
      const secondaryX = secondaryLane === powerLaneA ? powerAX : powerBX;
      const mainCount = dualLane
        ? Math.max(3, Math.round(density.runnersPerWave * 0.65))
        : density.runnersPerWave;
      const secondaryCount = Math.max(2, Math.round(density.runnersPerWave * 0.45));

      if (Math.random() < density.picketChance) {
        this.spawnLanePicket(
          dualLane ? (secondaryLane === powerLaneA ? powerLaneB : powerLaneA) : secondaryLane,
          enemyLevel,
          density.picketCount,
          density.overchargedChance
        );
      }

      if (isVault) {
        // High-greed Vault Heist sprint: armored crate + gate vs light horde column
        const rarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'vault',
            lootLuck: this.getTotalLootLuck(),
          },
          this.lootGuard
        );
        this.spawnFlipGate(powerLaneA, this.pickStatGateKind(), null, true);
        this.spawnCrate(powerLaneB, 'armored', rarity, scale, null, -58);
        this.spawnHordeColumn(hordeX, mainCount, enemyLevel, false, false, density.overchargedChance);
      } else if (roll < 0.48) {
        // Classic 3-lane triage: Trooper Gate + Stat Gate vs Marching Horde Column!
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), null, true);
        this.spawnHordeColumn(hordeX, mainCount, enemyLevel, false, false, density.overchargedChance);
        if (dualLane) {
          this.spawnHordeColumn(secondaryX, secondaryCount, enemyLevel, false, false, density.overchargedChance);
        }
      } else if (roll < 0.82) {
        // Weapon Crate + Flip-Gate vs Marching Horde + Explosive Barrel!
        const rarity = rollRarity(
          {
            depth: this.currentDepth,
            sector: this.currentSector,
            source: 'standard',
            lootLuck: this.getTotalLootLuck(),
          },
          this.lootGuard
        );
        this.spawnFlipGate(powerLaneA, Math.random() < 0.55 ? 'troopers' : this.pickStatGateKind(), null, true);
        this.spawnCrate(powerLaneB, 'armored', rarity, scale, null, -58);
        this.spawnHordeColumn(hordeX, mainCount, enemyLevel, Math.random() < 0.35, false, density.overchargedChance);
        if (dualLane) {
          this.spawnHordeColumn(secondaryX, secondaryCount, enemyLevel, false, false, density.overchargedChance);
        }
        if (Math.random() < 0.55) {
          this.spawnBarrel(hordeX, -42, scale);
        }
      } else {
        // Heavy Bruiser Horde vs Dual Stat/Trooper Power-Up Lanes
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, 'damage', null, true);
        this.spawnHordeColumn(hordeX, Math.max(4, mainCount - 1), enemyLevel, true, Math.random() < 0.4, density.overchargedChance);
        if (dualLane) {
          this.spawnHordeColumn(secondaryX, secondaryCount, enemyLevel, false, Math.random() < 0.3, density.overchargedChance);
        }
      }
    }
  }

  private executeTimelineEvent(ev: ZoneTimelineEvent): void {
    const density = getWaveDensityProfile(
      this.currentDepth,
      this.currentSector,
      this.currentNodeKind
    );
    const enemyLevel = this.getCurrentEnemyLevel();
    this.phaseLabel = `${ev.phaseLabel} · LV.${enemyLevel}`;
    if (ev.bannerText) {
      const sub =
        ev.type === 'opening_gate_crate'
          ? `HOSTILES LV.${enemyLevel} · ${ev.bannerSubtext ?? 'SLIDE & SHRED'}`
          : ev.bannerSubtext ?? '';
      this.showBanner(ev.bannerText, sub, '#22d3ee', 2.8);
    }

    const scale = ev.difficultyScale;
    const minRarity = ev.minRarity;
    const basePack = density.runnersPerWave;
    const oc = density.overchargedChance;
    this.advanceLaneRotation();
    const { powerLaneA, powerLaneB, hordeX, powerAX, powerBX } = this.getThreeLaneSetup();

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
        this.spawnCrate(1, 'armored', rarity, scale, null, -60);
        this.spawnHordeColumn(getLaneCenter(2), basePack, enemyLevel, false, false, oc);
        break;
      }
      case 'swarm_and_gate': {
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, this.pickStatGateKind(), null, true);
        this.spawnLanePicket(powerLaneA, enemyLevel, density.picketCount, oc);
        this.spawnHordeColumn(hordeX, basePack + 1, enemyLevel, false, false, oc);
        if (Math.random() < density.dualLaneChance) {
          this.spawnHordeColumn(powerBX, Math.max(3, Math.round(basePack * 0.48)), enemyLevel, false, false, oc);
        }
        break;
      }
      case 'barrel_ambush': {
        // Chain-detonatable barrels inside the Horde lane while 2 Power-Up options tempt you!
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
        this.spawnFlipGate(powerLaneA, this.pickStatGateKind(), null, true);
        this.spawnCrate(powerLaneB, 'armored', rarity, scale, null, -62);
        this.spawnBarrel(hordeX - 18, -50, scale);
        this.spawnBarrel(hordeX + 18, -94, scale);
        this.spawnHordeColumn(hordeX, basePack + 2, enemyLevel, false, false, oc);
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
        this.spawnHordeColumn(hordeX, Math.max(4, basePack - 1), enemyLevel, true, false, oc);
        break;
      }
      case 'vault_heist': {
        // Armored Vault Crate (Synth-Terminal Draft) + Stat Gate vs Bruiser + Bomb-Bot Horde!
        this.spawnFlipGate(powerLaneA, this.pickStatGateKind(), null, true);
        this.spawnCrate(powerLaneB, 'vault', 'legendary', scale, null, -64);
        this.spawnHordeColumn(hordeX, Math.max(3, basePack - 1), enemyLevel, true, true, oc);
        break;
      }
      case 'sniper_lane_pressure': {
        this.spawnFlipGate(powerLaneA, 'troopers', null, true);
        this.spawnFlipGate(powerLaneB, 'crit_chance', null, true);
        this.spawnEnemy('lane_sniper', powerAX, -46, enemyLevel);
        if (this.currentSector >= 2) {
          this.spawnEnemy('lane_sniper', powerBX, -68, enemyLevel);
        }
        this.spawnHordeColumn(hordeX, basePack, enemyLevel, false, false, oc);
        break;
      }
      case 'mini_boss_wave': {
        this.spawnEnemy('mini_boss', getLaneCenter(1), -65, enemyLevel + 1, false);
        this.spawnFlipGate(0, 'troopers', null, true);
        this.spawnFlipGate(2, 'damage', null, true);
        this.spawnHordeColumn(hordeX, Math.max(4, Math.round(basePack * 0.7)), enemyLevel, false, false, oc);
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
        this.spawnHordeColumn(hordeX, Math.max(3, Math.round(basePack * 0.7)), enemyLevel, false, false, oc);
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
        this.spawnHordeColumn(hordeX, basePack + 1, enemyLevel, true, true, oc);
        if (density.dualLaneChance > 0) {
          this.spawnHordeColumn(powerAX, Math.max(3, Math.round(basePack * 0.45)), enemyLevel, false, false, oc);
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

  private spawnFlipGate(
    lane: LaneIndex,
    kind: GateKind,
    forkId: number | null,
    startNegative: boolean
  ): void {
    const tmpl = GATE_TEMPLATES[kind];
    const teamDps = this.getHybridScaleDps();
    const x = getLaneLeft(lane) + 4;
    const w = LANE_W - 8;
    const h = 60;

    let startVal = tmpl.step;
    if (startNegative) {
      const stepsRange = Math.max(1, Math.round((tmpl.startMax - tmpl.startMin) / tmpl.step));
      startVal = tmpl.startMin + Math.floor(Math.random() * (stepsRange + 1)) * tmpl.step;
    }

    const chargeNeeded = Math.max(26, Math.round(teamDps * tmpl.dpsChargeSeconds));
    const overclockEligible = Math.random() < OVERCLOCK_CONFIG.gateChance;
    const overclockNeeded = Math.max(40, Math.round(teamDps * OVERCLOCK_CONFIG.gateChargeSeconds));

    this.gates.push({
      id: this.nextEntityId++,
      lane,
      forkId,
      x,
      y: -h - 14,
      w,
      h,
      kind,
      value: startVal,
      step: tmpl.step,
      charge: 0,
      chargeNeeded,
      minValue: tmpl.startMin,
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
    const teamDps = this.getHybridScaleDps();
    const cx = getLaneCenter(lane);
    const hpMult = kind === 'vault' ? 1.55 : 0.92;
    const hp = Math.max(65, Math.round(teamDps * hpMult * (0.85 + scale * 0.14)));

    const weapon =
      kind === 'armored'
        ? generateWeapon({
            powerLevel: this.getPowerLevel(),
            forcedRarity: rarity,
            lootLuckBonus: this.getTotalLootLuck(),
            depth: this.currentDepth,
            sector: this.currentSector,
          })
        : null;

    const crateOverclockChance =
      rarity === 'epic' ? OVERCLOCK_CONFIG.epicCrateChance : OVERCLOCK_CONFIG.crateChance;
    const overclockEligible =
      kind === 'armored' && rarity !== 'legendary' && Math.random() < crateOverclockChance;
    const overclockNeeded = Math.max(45, Math.round(hp * OVERCLOCK_CONFIG.crateChargeRatio));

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
      rarity,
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

  private spawnBarrel(x: number, y: number, _scale: number): void {
    const teamDps = this.getHybridScaleDps();
    const hp = Math.max(24, Math.round(teamDps * 0.22));
    const blastDamage = Math.round(
      getEnemyStatsForLevel('swarm_runner', this.getCurrentEnemyLevel()).hp * 3.2
    );
    this.barrels.push({
      id: this.nextEntityId++,
      x: Math.max(ROAD_LEFT + 24, Math.min(ROAD_RIGHT - 24, x)),
      y,
      radius: 18,
      vy: 74,
      hp,
      maxHp: hp,
      blastRadius: 112,
      blastDamage,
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
    overchargedChance = 0
  ): void {
    let leadOffsetY = 0;
    if (includeBruiser) {
      this.spawnEnemy('barrier_bruiser', centerX, -52, level, Math.random() < overchargedChance * 0.5);
      leadOffsetY = 56;
    }
    if (includeBombBot) {
      this.spawnEnemy('bomb_bot', centerX + 20, -48 - leadOffsetY, level, false);
      leadOffsetY += 38;
    }

    // Disciplined marching horde inside the 117px lane: 2-wide for small packs, 3-wide for dense ones
    const count = Math.max(1, Math.round(runnerCount * BALANCE.enemyDensityMult));
    const cols = count > 6 ? 3 : 2;
    const colOffsets = cols === 3 ? [-34, 0, 34] : [-24, 24];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const ox = colOffsets[col] + (Math.random() - 0.5) * 6;
      const oy = -36 - leadOffsetY - row * 34 - Math.random() * 8;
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
        -20 - row * 28 - (i % 2) * 8,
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
    const cfg = ENEMY_CONFIGS[kind];
    const level = Math.max(1, Math.round(levelOverride ?? this.getCurrentEnemyLevel()));
    const tier = getEnemyTier(level);
    const scaled = getEnemyStatsForLevel(kind, level, isEliteVariant);
    const spawnX = Math.max(ROAD_LEFT + cfg.radius + 4, Math.min(ROAD_RIGHT - cfg.radius - 4, x));

    // Lane-lock standard mobs to whichever lane they spawn in (they never track the player)
    const laneLocked = kind === 'swarm_runner' || kind === 'barrier_bruiser';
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
      hp: scaled.hp,
      maxHp: scaled.hp,
      shieldHp: scaled.shieldHp,
      maxShieldHp: scaled.shieldHp,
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
    });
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
    });
  }

  private openSynthTerminalDraft(sourceLabel: string, source: DropSource = 'standard'): void {
    if (this.nodeOutroKind !== 'none') return;
    this.state = 'draft';
    this.audio.setMusicMode('ducked');
    this.audio.playDraftOpen();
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
    });
    this.callbacks.onDraftTrigger(sourceLabel, options);
    this.emitHud();
  }

  // ==================== VFX & DAMAGE NUMBERS ====================

  private showBanner(text: string, subtext: string, color: string, duration: number): void {
    this.bannerText = text;
    this.bannerSubtext = subtext;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  private addShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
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
    // Always display Hero hits and Crits/Overcrits immediately; optionally aggregate Trooper Pack hits (P1-4)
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
    if (this.dmgNumbers.length > 84) this.dmgNumbers.shift();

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
      if (this.particles.length > 220) this.particles.shift();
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
      if (d.life <= 0) this.dmgNumbers.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.radius = r.maxRadius * t;
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.zaps.length - 1; i >= 0; i--) {
      this.zaps[i].life -= dt;
      if (this.zaps[i].life <= 0) this.zaps.splice(i, 1);
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate(this.getHudSnapshot());
  }

  // ==================== RENDER DELEGATION ====================

  private renderFrame(): void {
    const mag = this.shakeTime > 0 ? this.shakeIntensity * Math.min(1, this.shakeTime / 0.25) : 0;
    const { veteranCount } = this.getSquadBreakdown();

    const renderState: RenderState = {
      time: this.clock,
      state: this.state,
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
      heroMaxShield: this.mods.heroMaxShield,
      heroInvulnTimer: this.heroInvulnTimer,
      heroHurtFlash: this.heroHurtFlash,
      muzzleFlashTimer: this.muzzleFlashTimer,
      dragging: this.dragging,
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
      drops: this.drops,
      enemies: this.enemies,
      sniperBeams: this.sniperBeams,
      boss: this.boss,
      bullets: this.activeBullets,
      dmgNumbers: this.dmgNumbers,
      particles: this.particles,
      rings: this.rings,
      zaps: this.zaps,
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
    };

    this.renderer.render(this.ctx, this.canvas.width, this.canvas.height, renderState);
  }
}
