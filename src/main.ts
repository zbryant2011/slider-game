import './style.css';
import { LootLaneEngine } from './game/engine';
import type { QualityOverride, RendererMode } from './game/render/types';
import { initAutoUpdater } from './updater';
import { MANUFACTURER_TABLE, RARITY_TABLE, WEAPON_ARCHETYPES } from './game/config/weapons';
import { getActConfig } from './game/config/acts';
import {
  COMBO_CONFIG,
  createEmptyComboCounts,
  ELEMENT_IDS,
  ELEMENT_META,
  KINETIC_DAMAGE_BONUS,
} from './game/config/elements';
import { BALANCE, DEFAULT_BALANCE_CONFIG } from './game/config/balance';
import { BOSS_RELICS, DRONE_CONFIGS, PASSIVE_AUGMENTS, WINGMAN_CONFIGS } from './game/config/classes';
import { getEnemyLevel } from './game/config/encounters';
import {
  GLITCH_AUGMENTS,
  GLITCH_QUIRK_IDS,
  GLITCH_QUIRKS,
} from './game/config/glitch';
import {
  getHeatBadgeColor,
  getHeatEffects,
  HEAT_MODIFIERS,
  MAX_OVERDRIVE_HEAT,
} from './game/config/heat';
import {
  getContractProgress,
  MILESTONE_CONTRACTS,
  type ContractConfig,
} from './game/config/contracts';
import { MAP_NODE_META } from './game/config/map';
import {
  generateChopShopInventory,
  getShopPrice,
  getShopRerollCost,
  getWeaponLevelSyncCost,
  SHOP_CONFIG,
  type ShopOffer,
} from './game/config/shop';
import { pickGlitchEvent, resolveGlitchChoice } from './game/config/events';
import {
  applyPermanentUpgradeToCampaign,
  generatePermanentUpgradeChoices,
  type NodeScrapBountyBreakdown,
} from './game/config/rewards';
import {
  attachPermanentUpgradeToLastTelemetry,
  buildNodeTelemetryRecord,
  clearTelemetryRecords,
  exportTelemetryCsv,
  exportTelemetryReportText,
  filterTelemetryByLastRuns,
  getTelemetrySummaryStats,
  loadTelemetryRecords,
  recordNodeTelemetry,
} from './game/telemetry';
import {
  applyBossRelicToCampaign,
  applyCombatNodeResult,
  applyDraftOptionToCampaign,
  applyPassiveAugmentStats,
  clearCampaignRun,
  createCampaignRun,
  loadCampaignRun,
  saveCampaignRun,
} from './game/campaign';
import {
  createStarterWeaponForArchetype,
  generateReplacementDraftOption,
  generateSynthTerminalDraft,
  generateWeapon,
  getBaseNodeWeaponLevel,
  infuseWeaponElement,
  isAutoScrapWeapon,
  pickBossRelicChoices,
  rerollWeaponAffixes,
  setBonusAugmentsUnlockedResolver,
  setDevUnlockAllResolver,
  setUnlockedArmoryResolver,
  setUnlockedContractsResolver,
  setWeaponPoolResolver,
  simulateRarityRolls,
  syncWeaponToLevel,
  tuneUpWeapon,
} from './game/loot';
import {
  GARAGE_ARMORY_ITEMS,
  GARAGE_UPGRADES,
  STARTING_RUNNERS,
} from './game/config/meta';
import {
  awardRunSynthCores,
  buildCampaignOptionsFromGarage,
  evaluateAndClaimContracts,
  getUnlockedWeaponArchetypes,
  loadGarageProfile,
  purchaseArmoryItem,
  purchaseGarageUpgrade,
  purchaseRunner,
  resetGarageProfile,
  saveGarageProfile,
  selectRunner,
  setSelectedHeat,
  unlockAllGarageItems,
  type GarageProfile,
  type SynthCoreBreakdown,
} from './game/meta';
import {
  computeComboMatrix,
  createSampleRunSnapshot,
  discoverCodexEntry,
  loadCareerHistory,
  recordRunSnapshot,
  resetCareerHistory,
  saveCareerHistory,
  syncCodexFromCampaign,
} from './game/history';
import {
  generateSectorMap,
  getMapNode,
  getReachableNodeIds,
  getSelectableNodeIds,
  markMapNodeCleared,
} from './game/map';
import type {
  BalanceConfig,
  CampaignRunState,
  CareerHistoryState,
  CombatNodeKind,
  CombatNodeResult,
  ComboId,
  DraftOption,
  DroneId,
  DropSource,
  ElementId,
  EnemyKind,
  GlitchQuirkId,
  HudSnapshot,
  MapNode,
  Rarity,
  RunSnapshot,
  RunStats,
  Weapon,
  WeaponArchetypeId,
  WingmanId,
} from './game/types';

const STORAGE_BEST_SCRAP = 'lootlane_p1_best_scrap';
const STORAGE_BEST_CRIT = 'lootlane_p1_best_crit';
const STORAGE_CLEARS = 'lootlane_p1_clears';

interface BestRecords {
  scrap: number;
  crit: number;
  clears: number;
}

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function readBest(): BestRecords {
  try {
    return {
      scrap: Number(localStorage.getItem(STORAGE_BEST_SCRAP) || '0') || 0,
      crit: Number(localStorage.getItem(STORAGE_BEST_CRIT) || '0') || 0,
      clears: Number(localStorage.getItem(STORAGE_CLEARS) || '0') || 0,
    };
  } catch {
    return { scrap: 0, crit: 0, clears: 0 };
  }
}

function saveBest(stats: RunStats): void {
  try {
    const curr = readBest();
    const scrap = Math.floor(stats.scrapCollected);
    const crit = Math.round(stats.highestCrit);
    if (scrap > curr.scrap) localStorage.setItem(STORAGE_BEST_SCRAP, String(scrap));
    if (crit > curr.crit) localStorage.setItem(STORAGE_BEST_CRIT, String(crit));
    if (stats.victory) localStorage.setItem(STORAGE_CLEARS, String(curr.clears + 1));
  } catch {
    // Ignore storage quota or private browsing restrictions
  }
}

function boot(): void {
  const canvas = getEl<HTMLCanvasElement>('game-canvas');

  // Top HUD elements
  const hudTop = getEl<HTMLElement>('hud-top');
  const hudProgressWrap = getEl<HTMLElement>('hud-progress-wrap');
  const hudPhaseLabel = getEl<HTMLElement>('hud-phase-label');
  const hudTimerVal = getEl<HTMLElement>('hud-timer-val');
  const hudProgressFill = getEl<HTMLElement>('hud-progress-fill');
  const hudScrapVal = getEl<HTMLElement>('hud-scrap-val');
  const hudShieldFill = getEl<HTMLElement>('hud-shield-fill');
  const hudShieldVal = getEl<HTMLElement>('hud-shield-val');
  const hudHpFill = getEl<HTMLElement>('hud-hp-fill');
  const hudHpVal = getEl<HTMLElement>('hud-hp-val');
  const hudHpContainer = hudHpFill.closest('.vital-hp') as HTMLElement | null;

  // Bottom HUD elements
  const hudBottom = getEl<HTMLElement>('hud-bottom');
  const slotWingman0 = getEl<HTMLElement>('slot-wingman-0');
  const slotWingman1 = getEl<HTMLElement>('slot-wingman-1');
  const slotDrone0 = getEl<HTMLElement>('slot-drone-0');
  const slotDrone1 = getEl<HTMLElement>('slot-drone-1');
  const weaponBadge = getEl<HTMLElement>('weapon-badge');
  const weaponRarityBar = getEl<HTMLElement>('weapon-rarity-bar');
  const weaponName = getEl<HTMLElement>('weapon-name');
  const weaponDps = getEl<HTMLElement>('weapon-dps');
  const weaponCrit = getEl<HTMLElement>('weapon-crit');
  const weaponTier = getEl<HTMLElement>('weapon-tier');
  const weaponAffixes = getEl<HTMLElement>('weapon-affixes');
  const squadChip = getEl<HTMLElement>('squad-chip');
  const squadVal = getEl<HTMLElement>('squad-val');
  const squadDps = getEl<HTMLElement>('squad-dps');
  const squadVetFill = getEl<HTMLElement>('squad-vet-fill');
  const veteranBadge = getEl<HTMLElement>('veteran-badge');

  // Toast & overlays
  const lootToast = getEl<HTMLElement>('loot-toast');
  const overlayStart = getEl<HTMLElement>('overlay-start');
  const overlayMap = getEl<HTMLElement>('overlay-map');
  const overlayChopShop = getEl<HTMLElement>('overlay-chop-shop');
  const overlayServiceBay = getEl<HTMLElement>('overlay-service-bay');
  const overlayGlitchSignal = getEl<HTMLElement>('overlay-glitch-signal');
  const overlayDraft = getEl<HTMLElement>('overlay-draft');
  const overlayPause = getEl<HTMLElement>('overlay-pause');
  const overlaySummary = getEl<HTMLElement>('overlay-summary');
  const overlayGarage = getEl<HTMLElement>('overlay-garage');
  const garageCoresVal = getEl<HTMLElement>('garage-cores-val');
  const garageContent = getEl<HTMLElement>('garage-content');
  const btnGarageClose = getEl<HTMLButtonElement>('btn-garage-close');
  const btnOpenGarageStart = getEl<HTMLButtonElement>('btn-open-garage-start');
  const btnOpenDossierStart = getEl<HTMLButtonElement>('btn-open-dossier-start');
  const btnOpenGarageSummary = getEl<HTMLButtonElement>('btn-open-garage-summary');
  const btnSummaryBuild = getEl<HTMLButtonElement>('btn-summary-build');
  const startRunnerLabel = getEl<HTMLElement>('start-runner-label');
  const startCoresVal = getEl<HTMLElement>('start-cores-val');
  const startHeatStrip = getEl<HTMLElement>('start-heat-strip');
  const summaryCores = getEl<HTMLElement>('summary-cores');

  const contractToast = getEl<HTMLElement>('contract-toast');
  const overlayDossier = getEl<HTMLElement>('overlay-dossier');
  const overlaySettings = getEl<HTMLElement>('overlay-settings');
  const dossierTitle = getEl<HTMLElement>('dossier-title');
  const dossierModePill = getEl<HTMLElement>('dossier-mode-pill');
  const dossierBody = getEl<HTMLElement>('dossier-body');
  const btnDossierBackHistory = getEl<HTMLButtonElement>('btn-dossier-back-history');
  const btnDossierClose = getEl<HTMLButtonElement>('btn-dossier-close');

  const btnResumeRun = getEl<HTMLButtonElement>('btn-resume-run');
  const resumeRunMeta = getEl<HTMLElement>('resume-run-meta');

  // Neon GPS Route Map elements
  const mapSectorLabel = getEl<HTMLElement>('map-sector-label');
  const mapHeatBadge = getEl<HTMLElement>('map-heat-badge');
  const mapProgressLabel = getEl<HTMLElement>('map-progress-label');
  const mapViewport = getEl<HTMLElement>('map-viewport');
  const mapEdgesSvgEl = document.getElementById('map-edges-svg');
  if (!mapEdgesSvgEl) throw new Error('Missing DOM element #map-edges-svg');
  const mapEdgesSvg = mapEdgesSvgEl as unknown as SVGSVGElement;
  const mapRowsGutter = getEl<HTMLElement>('map-rows-gutter');
  const mapNodesLayer = getEl<HTMLElement>('map-nodes-layer');
  const mapHpFill = getEl<HTMLElement>('map-hp-fill');
  const mapHpVal = getEl<HTMLElement>('map-hp-val');
  const mapBaseVal = getEl<HTMLElement>('map-base-val');
  const mapScrapVal = getEl<HTMLElement>('map-scrap-val');
  const mapWeaponChip = getEl<HTMLElement>('map-weapon-chip');
  const mapWeaponTags = getEl<HTMLElement>('map-weapon-tags');
  const mapWeaponName = getEl<HTMLElement>('map-weapon-name');
  const mapWeaponDps = getEl<HTMLElement>('map-weapon-dps');
  const mapSlotsMini = getEl<HTMLElement>('map-slots-mini');
  const mapPreviewIcon = getEl<HTMLElement>('map-preview-icon');
  const mapPreviewTitle = getEl<HTMLElement>('map-preview-title');
  const mapPreviewTag = getEl<HTMLElement>('map-preview-tag');
  const mapPreviewSub = getEl<HTMLElement>('map-preview-sub');
  const btnMapLaunch = getEl<HTMLButtonElement>('btn-map-launch');
  const btnMapBuild = getEl<HTMLButtonElement>('btn-map-build');
  const btnMapMute = getEl<HTMLButtonElement>('btn-map-mute');
  const btnMapDebug = getEl<HTMLButtonElement>('btn-map-debug');
  const btnMapTitle = getEl<HTMLButtonElement>('btn-map-title');

  // Chop Shop, Service Bay & Random Event (?) elements (P2-4)
  const shopScrapVal = getEl<HTMLElement>('shop-scrap-val');
  const shopLoadoutMini = getEl<HTMLElement>('shop-loadout-mini');
  const btnShopReroll = getEl<HTMLButtonElement>('btn-shop-reroll');
  const shopItems = getEl<HTMLElement>('shop-items');
  const shopUtils = getEl<HTMLElement>('shop-utils');
  const btnShopLeave = getEl<HTMLButtonElement>('btn-shop-leave');

  const bayKicker = getEl<HTMLElement>('bay-kicker');
  const bayChoices = getEl<HTMLElement>('bay-choices');

  const glitchCard = getEl<HTMLElement>('glitch-card');
  const glitchEmblem = getEl<HTMLElement>('glitch-emblem');
  const glitchKicker = getEl<HTMLElement>('glitch-kicker');
  const glitchTitle = getEl<HTMLElement>('glitch-title');
  const glitchLoadoutStrip = getEl<HTMLElement>('glitch-loadout-strip');
  const glitchDesc = getEl<HTMLElement>('glitch-desc');
  const glitchChoices = getEl<HTMLElement>('glitch-choices');
  const glitchOutcome = getEl<HTMLElement>('glitch-outcome');
  const glitchOutcomeIcon = getEl<HTMLElement>('glitch-outcome-icon');
  const glitchOutcomeTitle = getEl<HTMLElement>('glitch-outcome-title');
  const glitchOutcomeText = getEl<HTMLElement>('glitch-outcome-text');
  const glitchOutcomeChips = getEl<HTMLElement>('glitch-outcome-chips');
  const btnGlitchContinue = getEl<HTMLButtonElement>('btn-glitch-continue');

  // Node Clear, Boss Relic & Campaign Victory Overlays (P2-3 / P3-9)
  const overlayNodeClear = getEl<HTMLElement>('overlay-node-clear');
  const ncKicker = getEl<HTMLElement>('nc-kicker');
  const ncTitle = getEl<HTMLElement>('nc-title');
  const ncStats = getEl<HTMLElement>('nc-stats');
  const ncEliteDraft = getEl<HTMLElement>('nc-elite-draft');
  const ncEliteBanishPill = getEl<HTMLElement>('nc-elite-banish-pill');
  const ncEliteChoices = getEl<HTMLElement>('nc-elite-choices');
  const btnNcMap = getEl<HTMLButtonElement>('btn-nc-map');

  const overlayBossClear = getEl<HTMLElement>('overlay-boss-clear');
  const bcKicker = getEl<HTMLElement>('bc-kicker');
  const bcTitle = getEl<HTMLElement>('bc-title');
  const bcRelicPhase = getEl<HTMLElement>('bc-relic-phase');
  const bcRelicSub = getEl<HTMLElement>('bc-relic-sub');
  const bcRelicChoices = getEl<HTMLElement>('bc-relic-choices');
  const bcDecisionPhase = getEl<HTMLElement>('bc-decision-phase');
  const bcRelicClaimedMsg = getEl<HTMLElement>('bc-relic-claimed-msg');
  const btnBcNextSector = getEl<HTMLButtonElement>('btn-bc-next-sector');
  const btnBcExtract = getEl<HTMLButtonElement>('btn-bc-extract');

  const overlayCampaignVictory = getEl<HTMLElement>('overlay-campaign-victory');
  const cvStats = getEl<HTMLElement>('cv-stats');
  const btnCvExtract = getEl<HTMLButtonElement>('btn-cv-extract');
  const btnCvEndless = getEl<HTMLButtonElement>('btn-cv-endless');

  const bestScrapVal = getEl<HTMLElement>('best-scrap-val');
  const bestCritVal = getEl<HTMLElement>('best-crit-val');
  const bestClearsVal = getEl<HTMLElement>('best-clears-val');
  const draftKicker = getEl<HTMLElement>('draft-kicker');
  const draftBanishPill = getEl<HTMLElement>('draft-banish-pill');
  const draftChoices = getEl<HTMLElement>('draft-choices');
  const pauseStats = getEl<HTMLElement>('pause-stats');

  const summaryCard = getEl<HTMLElement>('summary-card');
  const summaryKicker = getEl<HTMLElement>('summary-kicker');
  const summaryTitle = getEl<HTMLElement>('summary-title');
  const summaryStats = getEl<HTMLElement>('summary-stats');
  const summaryWeapon = getEl<HTMLElement>('summary-weapon');
  const summarySquad = getEl<HTMLElement>('summary-squad');

  // Primary buttons
  const btnStart = getEl<HTMLButtonElement>('btn-start');
  const btnMute = getEl<HTMLButtonElement>('btn-mute');
  const btnDebug = getEl<HTMLButtonElement>('btn-debug');
  const btnPause = getEl<HTMLButtonElement>('btn-pause');
  const btnResume = getEl<HTMLButtonElement>('btn-resume');
  const btnPauseBuild = getEl<HTMLButtonElement>('btn-pause-build');
  const btnPauseSettings = getEl<HTMLButtonElement>('btn-pause-settings');
  const btnOpenSettingsStart = getEl<HTMLButtonElement>('btn-open-settings-start');
  const btnMapSettings = getEl<HTMLButtonElement>('btn-map-settings');
  const btnSettingsClose = getEl<HTMLButtonElement>('btn-settings-close');
  const btnSettingsCloseX = getEl<HTMLButtonElement>('btn-settings-close-x');
  const setCheckSfx = getEl<HTMLInputElement>('set-check-sfx');
  const setCheckMusic = getEl<HTMLInputElement>('set-check-music');
  const setSliderMusicVol = getEl<HTMLInputElement>('set-slider-musicvol');
  const setValMusicVol = getEl<HTMLElement>('set-val-musicvol');
  const setSelectQuality = getEl<HTMLSelectElement>('set-select-quality');
  const setTelemetryCount = getEl<HTMLElement>('set-telemetry-count');
  const setTelemetryLimit = getEl<HTMLSelectElement>('set-telemetry-limit');
  const btnTelemetryCsv = getEl<HTMLButtonElement>('btn-telemetry-csv');
  const btnTelemetryTxt = getEl<HTMLButtonElement>('btn-telemetry-txt');
  const btnTelemetryCopy = getEl<HTMLButtonElement>('btn-telemetry-copy');
  const btnTelemetryClear = getEl<HTMLButtonElement>('btn-telemetry-clear');
  const ncBountyBanner = getEl<HTMLElement>('nc-bounty-banner');
  const ncUpgradeDraft = getEl<HTMLElement>('nc-upgrade-draft');
  const ncUpgradeKicker = getEl<HTMLElement>('nc-upgrade-kicker');
  const ncUpgradeChoices = getEl<HTMLElement>('nc-upgrade-choices');
  const bcBountyBanner = getEl<HTMLElement>('bc-bounty-banner');
  const btnRestartPause = getEl<HTMLButtonElement>('btn-restart-pause');
  const btnPauseMap = getEl<HTMLButtonElement>('btn-pause-map');
  const btnRetry = getEl<HTMLButtonElement>('btn-retry');

  // Debug / Playtest panel elements
  const debugPanel = getEl<HTMLElement>('debug-panel');
  const btnDebugClose = getEl<HTMLButtonElement>('btn-debug-close');
  const debugRarityBar = getEl<HTMLElement>('debug-rarity-bar');
  const debugElementBar = getEl<HTMLElement>('debug-element-bar');
  const selectQuirk = getEl<HTMLSelectElement>('dbg-select-quirk');
  const selectGlitchAug = getEl<HTMLSelectElement>('dbg-select-glitch-aug');
  const btnDbgGrantGlitchAug = getEl<HTMLButtonElement>('btn-dbg-grant-glitch-aug');
  const btnDbgDropWeapon = getEl<HTMLButtonElement>('btn-dbg-drop-weapon');
  const btnDbgInfuseGun = getEl<HTMLButtonElement>('btn-dbg-infuse-gun');
  const btnDbgElemBarrel = getEl<HTMLButtonElement>('btn-dbg-elem-barrel');
  const btnDbgBossAct1 = getEl<HTMLButtonElement>('btn-dbg-boss-act1');
  const btnDbgBossAct2 = getEl<HTMLButtonElement>('btn-dbg-boss-act2');
  const btnDbgHeliosP1 = getEl<HTMLButtonElement>('btn-dbg-helios-p1');
  const btnDbgHeliosP2 = getEl<HTMLButtonElement>('btn-dbg-helios-p2');
  const btnDbgHeliosP3 = getEl<HTMLButtonElement>('btn-dbg-helios-p3');
  const btnDbgVictoryModal = getEl<HTMLButtonElement>('btn-dbg-victory-modal');
  const btnDbgDraft = getEl<HTMLButtonElement>('btn-dbg-draft');
  const btnDbgSpeeder = getEl<HTMLButtonElement>('btn-dbg-speeder');
  const btnDbgBoss = getEl<HTMLButtonElement>('btn-dbg-boss');
  const btnDbgTroop5 = getEl<HTMLButtonElement>('btn-dbg-troop-5');
  const btnDbgTroop15 = getEl<HTMLButtonElement>('btn-dbg-troop-15');
  const btnDbgTroopX2 = getEl<HTMLButtonElement>('btn-dbg-troop-x2');
  const btnDbgReset = getEl<HTMLButtonElement>('btn-dbg-reset');
  const checkUnlockWeapons = getEl<HTMLInputElement>('dbg-check-unlock-weapons');
  const btnDbgMap = getEl<HTMLButtonElement>('btn-dbg-map');
  const btnDbgShop = getEl<HTMLButtonElement>('btn-dbg-shop');
  const btnDbgBay = getEl<HTMLButtonElement>('btn-dbg-bay');
  const btnDbgGlitch = getEl<HTMLButtonElement>('btn-dbg-glitch');
  const btnDbgVault = getEl<HTMLButtonElement>('btn-dbg-vault');
  const btnDbgElite = getEl<HTMLButtonElement>('btn-dbg-elite');
  const btnDbgBossNode = getEl<HTMLButtonElement>('btn-dbg-boss-node');
  const sliderDepth = getEl<HTMLInputElement>('dbg-slider-depth');
  const valDepth = getEl<HTMLElement>('dbg-val-depth');
  const selectSector = getEl<HTMLSelectElement>('dbg-select-sector');
  const selectSource = getEl<HTMLSelectElement>('dbg-select-source');
  const btnDbgSim1000 = getEl<HTMLButtonElement>('btn-dbg-sim-1000');
  const dbgSimOutput = getEl<HTMLElement>('dbg-sim-output');
  const sliderHeat = getEl<HTMLInputElement>('dbg-slider-heat');
  const valHeat = getEl<HTMLElement>('dbg-val-heat');
  const btnDbgDossier = getEl<HTMLButtonElement>('btn-dbg-dossier');
  const btnDbgSeedHistory = getEl<HTMLButtonElement>('btn-dbg-seed-history');
  const btnDbgGrantScrap = getEl<HTMLButtonElement>('btn-dbg-grant-scrap');
  const btnDbgGrantCores = getEl<HTMLButtonElement>('btn-dbg-grant-cores');
  const btnDbgGrantBase = getEl<HTMLButtonElement>('btn-dbg-grant-base');
  const btnDbgUnlockGarage = getEl<HTMLButtonElement>('btn-dbg-unlock-garage');
  const btnDbgResetSaves = getEl<HTMLButtonElement>('btn-dbg-reset-saves');

  const sliderCondensation = getEl<HTMLInputElement>('dbg-slider-condensation');
  const valCondensation = getEl<HTMLElement>('dbg-val-condensation');
  const sliderSoftCap = getEl<HTMLInputElement>('dbg-slider-softcap');
  const valSoftCap = getEl<HTMLElement>('dbg-val-softcap');
  const sliderSpread = getEl<HTMLInputElement>('dbg-slider-spread');
  const valSpread = getEl<HTMLElement>('dbg-val-spread');
  const sliderDmgMult = getEl<HTMLInputElement>('dbg-slider-dmgmult');
  const valDmgMult = getEl<HTMLElement>('dbg-val-dmgmult');
  const sliderDensity = getEl<HTMLInputElement>('dbg-slider-density');
  const valDensity = getEl<HTMLElement>('dbg-val-density');
  const sliderLaneSpeed = getEl<HTMLInputElement>('dbg-slider-lanespeed');
  const valLaneSpeed = getEl<HTMLElement>('dbg-val-lanespeed');
  const checkOnHit = getEl<HTMLInputElement>('dbg-check-onhit');
  const checkAggregate = getEl<HTMLInputElement>('dbg-check-aggregate');
  const checkMusic = getEl<HTMLInputElement>('dbg-check-music');
  const sliderMusicVol = getEl<HTMLInputElement>('dbg-slider-musicvol');
  const valMusicVol = getEl<HTMLElement>('dbg-val-musicvol');

  let toastTimer: number | null = null;
  let contractToastQueue: ContractConfig[] = [];
  let contractToastBusy = false;
  let debugOpen = false;
  let devUnlockAllGear = false;
  let selectedDebugRarity: Rarity = 'rare';
  let selectedDebugElement: ElementId | 'none' | 'auto' = 'auto';
  let lastEquippedWeaponDps = 0;
  let lastWeaponAffixKey = '';
  let lastSlotsKey = '';
  let lastTrooperCount = BALANCE.startingTroopers;
  let lastVeteranCount = 0;
  let activeCampaign: CampaignRunState | null = null;
  let pendingNodeId: string | null = null;
  let selectedMapNodeId: string | null = null;
  let inspectedMapNodeId: string | null = null;
  let currentShopOffers: ShopOffer[] = [];
  let shopPaidRerollsThisVisit = 0;
  let currentDraftOptions: DraftOption[] = [];
  let currentDraftSourceLabel = 'VAULT CRATE CRACKED // SYNTH-TERMINAL';
  let garageProfile: GarageProfile = loadGarageProfile();
  let careerHistory: CareerHistoryState = loadCareerHistory();
  let activeGarageTab: 'runners' | 'armory' | 'upgrades' | 'contracts' = 'runners';
  let garageReturnTo: 'title' | 'summary' = 'title';
  let activeDossierTab: 'build' | 'history' | 'career' = 'build';
  let dossierReturnTo: 'title' | 'map' | 'pause' | 'summary' | 'garage' | 'live' = 'title';
  let dossierSnapshot: RunSnapshot | null = null;
  let dossierPausedByOpen = false;
  let lastAwardedRunId = '';
  let lastRecordedRunId = '';
  let lastCoreBreakdown: SynthCoreBreakdown | null = null;
  let lastBossResult: CombatNodeResult | null = null;

  function formatCompactDps(dps: number): string {
    const rounded = Math.max(0, Math.round(dps));
    if (rounded >= 10000) return `+${(rounded / 1000).toFixed(1)}K DPS`;
    if (rounded >= 1000) return `+${(rounded / 1000).toFixed(2).replace(/\.00$/, '')}K DPS`;
    return `+${rounded} DPS`;
  }

  function triggerChipPulse(cls: 'is-gain' | 'is-vet-burst'): void {
    squadChip.classList.remove('is-gain', 'is-vet-burst');
    void squadChip.offsetWidth;
    squadChip.classList.add(cls);
  }

  function refreshBestStrip(): void {
    const best = readBest();
    bestScrapVal.textContent = best.scrap.toLocaleString();
    bestCritVal.textContent = best.crit > 0 ? best.crit.toLocaleString() : '—';
    bestClearsVal.textContent = String(best.clears);
  }

  function showToast(text: string, color: string): void {
    lootToast.textContent = text;
    lootToast.style.color = color;
    lootToast.style.borderColor = color;
    lootToast.classList.remove('hidden');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      lootToast.classList.add('hidden');
    }, 2100);
  }

  function setDebugOpen(open: boolean): void {
    debugOpen = open;
    debugPanel.classList.toggle('hidden', !open);
    btnDebug.classList.toggle('is-open', open);
    if (open) {
      syncDebugControls(BALANCE);
    }
  }

  function syncDebugControls(cfg: BalanceConfig): void {
    sliderCondensation.value = String(cfg.condensationRatio);
    valCondensation.textContent = String(cfg.condensationRatio);

    sliderSoftCap.value = String(cfg.trooperSoftCap);
    valSoftCap.textContent = String(cfg.trooperSoftCap);

    sliderSpread.value = String(cfg.formationSpread);
    valSpread.textContent = `${cfg.formationSpread.toFixed(2)}x`;

    sliderDmgMult.value = String(cfg.trooperDamageMult);
    valDmgMult.textContent = `${cfg.trooperDamageMult.toFixed(2)}x`;

    sliderDensity.value = String(cfg.enemyDensityMult);
    valDensity.textContent = `${cfg.enemyDensityMult.toFixed(2)}x`;

    sliderLaneSpeed.value = String(cfg.laneSpeedScale);
    valLaneSpeed.textContent = `${cfg.laneSpeedScale.toFixed(2)}x`;

    checkOnHit.checked = cfg.gateClaimMode === 'on_hit';
    checkAggregate.checked = cfg.aggregateTrooperDamageNumbers;
  }

  function resolveElementGlyph(
    el: ElementId | 'hero' | null | undefined,
    heroElement: ElementId | null
  ): { icon: string; color: string; shortLabel: string } | null {
    const resolved = el === 'hero' ? heroElement : el;
    if (!resolved) return null;
    const meta = ELEMENT_META[resolved];
    return { icon: meta.icon, color: meta.color, shortLabel: meta.shortLabel };
  }

  function renderMakerPillHtml(manufacturerId: Weapon['manufacturer'], compact = false): string {
    const maker = MANUFACTURER_TABLE[manufacturerId];
    return `<span class="${compact ? 'mini-maker-pill' : 'affix-chip maker-chip'}" style="color:${escapeHtml(maker.color)};border-color:${escapeHtml(maker.color)}66;background:${escapeHtml(maker.color)}1f">${escapeHtml(maker.code)}</span>`;
  }

  function renderElementPillHtml(
    element: ElementId | null,
    compact = false,
    showKineticBonus = false
  ): string {
    if (!element) {
      const label = showKineticBonus
        ? `KIN +${Math.round(KINETIC_DAMAGE_BONUS * 100)}%`
        : 'KIN';
      return `<span class="${compact ? 'mini-elem-pill is-kinetic' : 'affix-chip elem-chip is-kinetic'}">${escapeHtml(label)}</span>`;
    }
    const meta = ELEMENT_META[element];
    const label = compact ? meta.icon : `${meta.icon} ${meta.shortLabel}`;
    return `<span class="${compact ? 'mini-elem-pill' : 'affix-chip elem-chip'}" style="color:${escapeHtml(meta.color)};border-color:${escapeHtml(meta.color)}66;background:${escapeHtml(meta.tintRgba)}">${escapeHtml(label)}</span>`;
  }

  function buildOptionMetaTagsHtml(
    kind: DraftOption['kind'] | ShopOffer['kind'],
    weapon: Weapon | undefined,
    wingmanId: WingmanId | undefined,
    droneId: DroneId | undefined,
    heroElement: ElementId | null
  ): string {
    if (kind === 'weapon' && weapon) {
      return `${renderMakerPillHtml(weapon.manufacturer, true)}${renderElementPillHtml(weapon.element, true)}`;
    }
    if (kind === 'wingman' && wingmanId) {
      const el = WINGMAN_CONFIGS[wingmanId].innateElement;
      if (el) {
        const meta = ELEMENT_META[el];
        return `<span class="mini-elem-pill" style="color:${escapeHtml(meta.color)};border-color:${escapeHtml(meta.color)}66;background:${escapeHtml(meta.tintRgba)}" title="${escapeHtml(meta.label)}">${meta.icon}</span>`;
      }
    }
    if (kind === 'drone' && droneId) {
      const el = DRONE_CONFIGS[droneId].innateElement;
      const glyph = resolveElementGlyph(el, heroElement);
      if (glyph) {
        const prefix = el === 'hero' ? 'HERO ' : '';
        return `<span class="mini-elem-pill" style="color:${escapeHtml(glyph.color)};border-color:${escapeHtml(glyph.color)}66;background:${escapeHtml(glyph.color)}24" title="${escapeHtml(prefix + glyph.shortLabel)}">${glyph.icon}</span>`;
      }
    }
    return '';
  }

  function formatComboBreakdown(combosByType: Record<ComboId, number> | undefined): string {
    if (!combosByType) return 'Trigger 2 elements';
    const labels: Array<[ComboId, string]> = [
      ['superconduct', 'SC'],
      ['meltdown', 'MD'],
      ['thermal_shatter', 'TS'],
      ['acid_arc', 'AA'],
    ];
    const parts = labels
      .filter(([id]) => (combosByType[id] ?? 0) > 0)
      .map(([id, tag]) => `${tag}:${combosByType[id]}`);
    return parts.length > 0 ? parts.join(' · ') : 'Trigger 2 elements';
  }

  function renderClassSlot(
    el: HTMLElement,
    emptyTag: string,
    unit: { name: string; level: 1 | 2 | 3; color: string; element: ElementId | 'hero' | null } | undefined,
    heroElement: ElementId | null
  ): void {
    if (!unit) {
      el.classList.add('is-empty');
      el.style.borderLeftColor = '';
      el.innerHTML = `<span class="slot-kind">${escapeHtml(emptyTag)}</span><span class="slot-name">EMPTY</span>`;
      return;
    }
    const glyph = resolveElementGlyph(unit.element, heroElement);
    const elemHtml = glyph
      ? `<span class="slot-elem" style="color:${escapeHtml(glyph.color)}" aria-label="${escapeHtml(glyph.shortLabel)}">${glyph.icon}</span>`
      : '';
    el.classList.remove('is-empty');
    el.style.borderLeftColor = unit.color;
    el.innerHTML = `<span class="slot-name" style="color:${escapeHtml(unit.color)}">${escapeHtml(unit.name)}${elemHtml}</span><span class="slot-lvl">Lv.${unit.level}</span>`;
  }

  function updateHud(hud: HudSnapshot): void {
    const meta = RARITY_TABLE[hud.weapon.rarity];
    const actInfo = getActConfig(hud.act);

    // Top bar: Act/Boss, Timer, Progress / Boss HP, Scrap
    const nodeShort = MAP_NODE_META[hud.nodeKind].shortLabel;
    hudPhaseLabel.textContent = hud.bossActive
      ? `${actInfo.shortTag} · ${actInfo.config.bossShortName}`
      : `${actInfo.shortTag} D${hud.depth} · LV.${hud.enemyLevel} · ${nodeShort}`;
    hudTimerVal.textContent = formatTime(hud.elapsedSeconds);
    hudScrapVal.textContent = Math.floor(hud.runScrap).toLocaleString();

    if (hud.bossActive) {
      hudProgressWrap.classList.add('is-boss');
      const bossPct = Math.max(0, Math.min(100, Math.round(hud.bossHpPct * 100)));
      hudProgressFill.style.width = `${bossPct}%`;
    } else {
      hudProgressWrap.classList.remove('is-boss');
      const progPct = Math.max(0, Math.min(100, Math.round(hud.zoneProgress * 100)));
      hudProgressFill.style.width = `${progPct}%`;
    }

    // Dual Hero Shield + HP bar
    const shieldPct =
      hud.heroMaxShield > 0
        ? Math.max(0, Math.min(100, (hud.heroShield / hud.heroMaxShield) * 100))
        : 0;
    hudShieldFill.style.width = `${shieldPct.toFixed(1)}%`;
    hudShieldVal.textContent = `${Math.ceil(hud.heroShield)}/${Math.round(hud.heroMaxShield)}`;

    const hpPct =
      hud.heroMaxHp > 0
        ? Math.max(0, Math.min(100, (hud.heroHp / hud.heroMaxHp) * 100))
        : 0;
    hudHpFill.style.width = `${hpPct.toFixed(1)}%`;
    hudHpVal.textContent = `${Math.ceil(hud.heroHp)}/${Math.round(hud.heroMaxHp)}`;
    const isLowHp = hpPct <= 25;
    const isMidHp = hpPct > 25 && hpPct <= 55;
    hudHpFill.classList.toggle('is-low', isLowHp);
    hudHpFill.classList.toggle('is-mid', isMidHp);
    if (hudHpContainer) {
      hudHpContainer.classList.toggle('is-low', isLowHp);
    }

    // 4 Specialized Class Slots strip (2 Wingmen + 2 Orbital Drones)
    const leftWingman =
      hud.wingmen.find((w) => w.side === 'left') ?? hud.wingmen[0];
    const rightWingman =
      hud.wingmen.find((w) => w.side === 'right' && w !== leftWingman) ??
      hud.wingmen.find((w) => w !== leftWingman);
    const drone0 = hud.drones[0];
    const drone1 = hud.drones[1];
    const heroEl = hud.weapon.element;

    const slotKeyPart = (
      u: { id: string; level: number; element: ElementId | 'hero' | null } | undefined
    ): string => {
      if (!u) return '-';
      const resolvedEl = u.element === 'hero' ? heroEl ?? 'kin' : u.element ?? 'none';
      return `${u.id}:${u.level}:${resolvedEl}`;
    };

    const slotsKey = [
      slotKeyPart(leftWingman),
      slotKeyPart(rightWingman),
      slotKeyPart(drone0),
      slotKeyPart(drone1),
    ].join('|');

    if (slotsKey !== lastSlotsKey) {
      lastSlotsKey = slotsKey;
      renderClassSlot(slotWingman0, 'WM-L', leftWingman, heroEl);
      renderClassSlot(slotWingman1, 'WM-R', rightWingman, heroEl);
      renderClassSlot(slotDrone0, 'DRN-1', drone0, heroEl);
      renderClassSlot(slotDrone1, 'DRN-2', drone1, heroEl);
    }

    // Equipped Weapon Badge
    lastEquippedWeaponDps = hud.weapon.dps;
    weaponBadge.dataset.rarity = hud.weapon.rarity;
    weaponBadge.style.borderColor = meta.color;
    weaponBadge.style.boxShadow = `0 0 12px ${meta.bgTint}`;
    weaponRarityBar.style.background = meta.color;
    weaponRarityBar.style.boxShadow = `0 0 10px ${meta.glowColor}`;
    weaponBadge.classList.toggle('is-glitched', hud.weapon.rarity === 'glitched');
    weaponName.textContent = `LV.${hud.weapon.level} ${hud.weapon.name}`;
    weaponDps.textContent = `${Math.round(hud.effectiveDps).toLocaleString()} DPS`;

    const critPct = Math.round(hud.critChanceTotal * 100);
    const isOvercrit = critPct > 100;
    weaponCrit.textContent = isOvercrit ? `${critPct}% OVERCRIT!` : `${critPct}% CRIT`;
    weaponCrit.classList.toggle('is-overcrit', isOvercrit);

    weaponTier.textContent = meta.label;
    weaponTier.style.color = meta.color;

    const spoolActive = hud.spoolRatio > 0.25 ? '1' : '0';
    const affixKey = `${hud.weapon.id}|${hud.weapon.rarity}|${hud.weapon.manufacturer}|${hud.weapon.element ?? 'kin'}|${spoolActive}|${hud.meridianLockStacks}|${hud.weapon.legendaryHook ?? ''}|${hud.weapon.glitchQuirk ?? ''}|${hud.weapon.affixes.map((a) => a.badge).join(',')}`;
    if (affixKey !== lastWeaponAffixKey) {
      lastWeaponAffixKey = affixKey;
      const chips: string[] = [
        renderMakerPillHtml(hud.weapon.manufacturer),
        renderElementPillHtml(hud.weapon.element),
      ];
      if (hud.spoolRatio > 0.25) {
        chips.push('<span class="affix-chip trait-pip is-spool">SP</span>');
      }
      if (hud.meridianLockStacks > 0) {
        chips.push(`<span class="affix-chip trait-pip is-lock">LK×${hud.meridianLockStacks}</span>`);
      }
      if (hud.weapon.glitchQuirk) {
        chips.push(`<span class="affix-chip is-glitched-chip">⚡ ${escapeHtml(GLITCH_QUIRKS[hud.weapon.glitchQuirk].shortBadge)}</span>`);
      } else if (hud.weapon.legendaryHook) {
        chips.push('<span class="affix-chip is-legendary">★ PERK</span>');
      }
      for (const affix of hud.weapon.affixes) {
        chips.push(`<span class="affix-chip">${escapeHtml(affix.badge)}</span>`);
      }
      weaponAffixes.innerHTML = chips.join('');
    }

    // Trooper Pack, Pack DPS & Veteran progression indicator
    squadVal.textContent = `x${hud.trooperCount}`;
    squadDps.textContent = formatCompactDps(hud.packDps);
    squadVetFill.style.width = `${Math.round(Math.max(0, Math.min(1, hud.nextVeteranProgress)) * 100)}%`;

    const packTier =
      hud.trooperCount >= 40 ? '3' : hud.trooperCount >= 20 ? '2' : hud.trooperCount >= 10 ? '1' : '0';
    squadChip.dataset.tier = packTier;

    if (hud.veteranCount > 0) {
      veteranBadge.textContent = `★${hud.veteranCount}`;
      veteranBadge.classList.remove('hidden');
    } else {
      veteranBadge.classList.add('hidden');
    }

    if (hud.state === 'playing') {
      if (hud.veteranCount > lastVeteranCount) {
        triggerChipPulse('is-vet-burst');
      } else if (hud.trooperCount > lastTrooperCount) {
        triggerChipPulse('is-gain');
      }
    }
    lastTrooperCount = hud.trooperCount;
    lastVeteranCount = hud.veteranCount;
  }

  function showNextContractToast(): void {
    if (contractToastBusy || contractToastQueue.length === 0) return;
    contractToastBusy = true;
    const c = contractToastQueue.shift()!;
    const rewardParts = [`+⚡ ${c.coreReward} CORES`];
    if (c.unlockLabel) rewardParts.push(c.unlockLabel);
    contractToast.innerHTML = `
      <span class="contract-toast-kicker">🏆 CONTRACT COMPLETE</span>
      <span class="contract-toast-title">${escapeHtml(c.title)}</span>
      <span class="contract-toast-reward">${escapeHtml(rewardParts.join(' · '))}</span>
    `;
    contractToast.classList.remove('hidden');
    engine.audio.playLootPickup('legendary');
    window.setTimeout(() => {
      contractToast.classList.add('hidden');
      contractToastBusy = false;
      showNextContractToast();
    }, 2800);
  }

  function runContractCheck(liveCampaign?: CampaignRunState | null): void {
    const newly = evaluateAndClaimContracts(garageProfile, careerHistory, liveCampaign);
    if (newly.length > 0) {
      saveGarageProfile(garageProfile);
      saveCareerHistory(careerHistory);
      refreshTitleGarageStrip();
      contractToastQueue.push(...newly);
      showNextContractToast();
    }
  }

  function syncCodexSafe(campaign: CampaignRunState | null | undefined): void {
    if (!campaign) return;
    syncCodexFromCampaign(careerHistory, campaign);
    saveCareerHistory(careerHistory);
  }

  function syncEngineGarageFlags(): void {
    const extraCard = (garageProfile.upgrades.draft_extra_card ?? 0) > 0 || devUnlockAllGear;
    engine.setDraftExtraCardUnlocked(extraCard);
  }

  function renderDraftCards(options: DraftOption[]): void {
    currentDraftOptions = [...options];
    const banishCharges = engine.getBanishCharges();
    draftBanishPill.textContent = `BANISH ×${banishCharges}`;
    draftBanishPill.classList.toggle('hidden', banishCharges <= 0);
    draftChoices.classList.toggle('is-four-cards', options.length >= 4);
    draftChoices.innerHTML = '';
    const heroEl = activeCampaign?.weapon.element ?? engine.getHudSnapshot().weapon.element;

    currentDraftOptions.forEach((opt, idx) => {
      const meta = RARITY_TABLE[opt.rarity];
      const wrap = document.createElement('div');
      wrap.className = 'draft-option-wrap';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `draft-option${opt.rarity === 'glitched' ? ' is-glitched' : ''}`;
      card.style.borderColor = meta.color;
      card.style.borderLeftColor = meta.color;
      card.style.boxShadow = `0 0 14px ${meta.bgTint}`;

      const tagsHtml = buildOptionMetaTagsHtml(opt.kind, opt.weapon, opt.wingmanId, opt.droneId, heroEl);
      const statsHtml = opt.stats
        .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
        .join('');

      card.innerHTML = `
        <div class="draft-opt-head">
          <div class="draft-opt-head-left">
            <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">${escapeHtml(opt.badge)}</span>
            ${tagsHtml}
          </div>
          <span class="draft-opt-rarity" style="color:${escapeHtml(meta.color)}">${escapeHtml(meta.label)}</span>
        </div>
        <div class="draft-opt-title" style="color:${escapeHtml(meta.color)}">${escapeHtml(opt.title)}</div>
        <div class="draft-opt-sub">${escapeHtml(opt.subtitle)}</div>
        <div class="draft-opt-stats">${statsHtml}</div>
      `;

      card.addEventListener('click', () => {
        overlayDraft.classList.add('hidden');
        engine.selectDraftOption(opt);
      });
      wrap.appendChild(card);

      if (banishCharges > 0) {
        wrap.classList.add('has-banish');
        const banishBtn = document.createElement('button');
        banishBtn.type = 'button';
        banishBtn.className = 'draft-banish-btn';
        banishBtn.title = 'Banish & reroll card';
        banishBtn.setAttribute('aria-label', `Banish ${opt.title}`);
        banishBtn.textContent = '×';
        banishBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const next = engine.banishDraftOption(currentDraftOptions, idx);
          engine.audio.playGateBump(false);
          showToast(`BANISHED: ${opt.title.toUpperCase()}`, '#f472b6');
          renderDraftCards(next);
        });
        wrap.appendChild(banishBtn);
      }

      draftChoices.appendChild(wrap);
    });
  }

  function showDraftModal(sourceLabel: string, options: DraftOption[]): void {
    setDebugOpen(false);
    currentDraftSourceLabel = sourceLabel;
    const upperSource = currentDraftSourceLabel.trim().toUpperCase();
    draftKicker.textContent = upperSource.includes('SYNTH-TERMINAL')
      ? upperSource
      : `${upperSource} // SYNTH-TERMINAL`;

    renderDraftCards(options);
    let skipBtn = overlayDraft.querySelector<HTMLButtonElement>('.draft-skip-scrap-btn');
    if (!skipBtn) {
      skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'draft-skip-scrap-btn';
      skipBtn.style.cssText =
        'margin-top:10px;width:100%;padding:9px 12px;border-radius:10px;border:1px solid rgba(250,204,21,0.45);background:rgba(15,23,42,0.85);color:#fde047;font-family:var(--font-mono,monospace);font-weight:800;font-size:12px;letter-spacing:0.06em;cursor:pointer;';
      skipBtn.addEventListener('click', () => {
        overlayDraft.classList.add('hidden');
        engine.skipDraftForScrap(25);
      });
      draftChoices.parentElement?.appendChild(skipBtn);
    }
    skipBtn.textContent = 'KEEP CURRENT WEAPON · SALVAGE +25 ⚙';
    overlayDraft.classList.remove('hidden');
  }

  function buildRunSnapshotFromCampaign(
    campaign: CampaignRunState,
    stats: RunStats,
    weapon: Weapon,
    wingmen: HudSnapshot['wingmen'],
    drones: HudSnapshot['drones'],
    outcome: RunSnapshot['outcome'],
    coresEarned: number
  ): RunSnapshot {
    const hud = engine.getHudSnapshot();
    const duration =
      campaign.runDurationSeconds && campaign.runDurationSeconds > 0
        ? campaign.runDurationSeconds
        : Math.max(
            Math.round(stats.elapsedSeconds),
            campaign.runStartTimeMs
              ? Math.max(0, Math.round((Date.now() - campaign.runStartTimeMs) / 1000))
              : 0
          );
    return {
      runId: campaign.runId,
      timestamp: Date.now(),
      runnerId: campaign.runnerId,
      heatLevel: campaign.heatLevel ?? 0,
      sector: campaign.sector,
      depth: campaign.depth,
      outcome,
      seed: campaign.seed,
      durationSeconds: duration,
      weapon,
      wingmen: wingmen.map((w) => ({ id: w.id, level: w.level, side: w.side })),
      drones: drones.map((d, idx) => ({ id: d.id, level: d.level, slotIndex: (idx >= 1 ? 1 : 0) as 0 | 1 })),
      augmentIds: [...campaign.augmentIds],
      relicIds: [...campaign.relicIds],
      mods: { ...campaign.mods },
      heroMaxHp: Math.round(campaign.heroMaxHp),
      heroMaxShield: Math.round(campaign.heroMaxShield),
      baseStartingTroopers: campaign.baseStartingTroopers,
      maxTroopers: Math.max(campaign.totals.maxTroopers ?? 0, stats.maxTroopers),
      effectiveDps: Math.round(hud.effectiveDps || weapon.dps),
      packDps: Math.round(hud.packDps || 0),
      totalCritChance: hud.critChanceTotal || weapon.critChance,
      kills: Math.max(campaign.totals.kills, stats.kills),
      totalDamage: Math.max(campaign.totals.totalDamage, stats.totalDamage),
      highestCrit: Math.max(campaign.totals.highestCrit, stats.highestCrit),
      overcritCount: Math.max(campaign.totals.overcritCount ?? 0, stats.overcritCount),
      combosTriggered: Math.max(campaign.totals.combosTriggered, stats.combosTriggered),
      combosByType: { ...createEmptyComboCounts(), ...campaign.totals.combosByType },
      gatesFlipped: Math.max(campaign.totals.gatesFlipped ?? 0, stats.gatesFlipped),
      vaultsCracked: Math.max(campaign.totals.vaultsCracked ?? 0, stats.vaultsCracked),
      elitesDefeated: campaign.totals.elitesDefeated,
      bossesDefeated: campaign.totals.bossesDefeated,
      speedersKilled: Math.max(campaign.totals.speedersKilled ?? 0, stats.speedersKilled ?? 0),
      scrapEarned: Math.max(campaign.totals.scrapEarned, stats.scrapCollected),
      scrapSpentAtShop: campaign.totals.scrapSpentAtShop ?? 0,
      synthCoresEarned: coresEarned,
      nodesCleared: campaign.totals.nodesCleared,
    };
  }

  function showRunEnd(
    stats: RunStats,
    weapon: Weapon,
    wingmen: HudSnapshot['wingmen'],
    drones: HudSnapshot['drones']
  ): void {
    const campaign = activeCampaign;
    const isCampaignVictory = campaign?.status === 'victory';
    const isExtracted = campaign?.status === 'extracted';
    const isWin = stats.victory || isExtracted || isCampaignVictory;
    const bestPayload: RunStats = campaign
      ? {
          ...stats,
          victory: isWin,
          scrapCollected: Math.max(stats.scrapCollected, campaign.totals.scrapEarned),
          highestCrit: Math.max(stats.highestCrit, campaign.totals.highestCrit),
        }
      : stats;
    saveBest(bestPayload);
    refreshBestStrip();
    setDebugOpen(false);

    summaryCard.classList.toggle('is-victory', isWin && !isCampaignVictory);
    summaryCard.classList.toggle('is-campaign-victory', isCampaignVictory);
    summaryCard.classList.toggle('is-defeat', !isWin);

    if (isCampaignVictory) {
      summaryKicker.textContent = 'CAMPAIGN VICTORY // HELIOS-ZERO SHATTERED';
      summaryTitle.textContent = 'SOVEREIGN SLAIN';
    } else if (isExtracted) {
      const actInfo = getActConfig(campaign?.sector ?? 1);
      summaryKicker.textContent = `EXTRACTED // ${actInfo.displayTitle} CLEARED`;
      summaryTitle.textContent = 'RUN BANKED';
    } else if (stats.victory) {
      summaryKicker.textContent = 'ZONE CLEARED // OUTRUN WAR-RIG DESTROYED';
      summaryTitle.textContent = 'VICTORY';
    } else {
      summaryKicker.textContent = `SIGNAL LOST // ACT ${campaign?.sector ?? 1} · DEPTH ${campaign?.depth ?? 1}`;
      summaryTitle.textContent = 'RUN OVER';
    }

    const totalDmg = campaign ? campaign.totals.totalDamage : stats.totalDamage;
    const bestCrit = campaign ? Math.max(campaign.totals.highestCrit, stats.highestCrit) : stats.highestCrit;
    const totalScrap = campaign ? campaign.totals.scrapEarned : stats.scrapCollected;
    const totalKills = campaign ? campaign.totals.kills : stats.kills;
    const totalCombos = campaign ? campaign.totals.combosTriggered : stats.combosTriggered;
    const combosByType = campaign ? campaign.totals.combosByType : stats.combosByType;
    const nodesCleared = campaign ? campaign.totals.nodesCleared : stats.victory ? 1 : 0;
    const sectorReached = campaign ? campaign.sector : 1;
    const depthReached = campaign ? campaign.depth : 1;

    summaryStats.innerHTML = `
      <div class="stat-box">
        <span>NODES CLEARED</span>
        <strong style="color:#22d3ee">${nodesCleared}</strong>
        <small>A${sectorReached} · D${depthReached}</small>
      </div>
      <div class="stat-box">
        <span>TOTAL DAMAGE</span>
        <strong>${Math.round(totalDmg).toLocaleString()}</strong>
      </div>
      <div class="stat-box">
        <span>HIGHEST CRIT</span>
        <strong style="color:#fde047">${bestCrit > 0 ? Math.round(bestCrit).toLocaleString() : '—'}</strong>
        <small>${campaign?.totals.elitesDefeated ?? 0} elites · ${campaign?.totals.bossesDefeated ?? 0} bosses</small>
      </div>
      <div class="stat-box">
        <span>TOTAL SCRAP</span>
        <strong style="color:#fb923c">⚙ ${Math.floor(totalScrap).toLocaleString()}</strong>
      </div>
      <div class="stat-box">
        <span>BASE PACK</span>
        <strong style="color:#22c55e">x${campaign?.baseStartingTroopers ?? BALANCE.startingTroopers}</strong>
        <small>Peak node: x${stats.maxTroopers}</small>
      </div>
      <div class="stat-box">
        <span>HOSTILES SLAIN</span>
        <strong>${totalKills.toLocaleString()}</strong>
        <small>${formatTime(stats.elapsedSeconds)} last node</small>
      </div>
      <div class="stat-box is-wide">
        <div class="stat-box-wide-left">
          <span>COMBOS TRIGGERED</span>
          <strong style="color:#38e8ff">${totalCombos.toLocaleString()}</strong>
        </div>
        <small class="stat-box-wide-right">${escapeHtml(formatComboBreakdown(combosByType))}</small>
      </div>
    `;

    const meta = RARITY_TABLE[weapon.rarity];
    const maker = MANUFACTURER_TABLE[weapon.manufacturer];
    summaryWeapon.classList.toggle('is-glitched', weapon.rarity === 'glitched');
    summaryWeapon.style.borderLeftColor = meta.color;
    summaryWeapon.style.borderColor = meta.bgTint;
    const affixChipsHtml =
      weapon.affixes.length > 0
        ? weapon.affixes
            .map((a) => `<span class="affix-chip">${escapeHtml(a.label)}</span>`)
            .join('')
        : '<span class="affix-chip">Standard Issue</span>';
    const perkHtml = weapon.glitchQuirkLabel
      ? `<div class="summary-weapon-perk" style="color:#ff4d7a">⚡ GLITCHED: ${escapeHtml(weapon.glitchQuirkName ?? '')} — ${escapeHtml(weapon.glitchQuirkLabel)}</div>`
      : weapon.legendaryLabel
        ? `<div class="summary-weapon-perk">★ LEGENDARY: ${escapeHtml(weapon.legendaryLabel)}</div>`
        : '';

    summaryWeapon.innerHTML = `
      <div class="summary-weapon-kicker" style="color:${escapeHtml(meta.color)}">EQUIPPED WEAPON • ${escapeHtml(meta.label)}</div>
      <div class="summary-weapon-name">LV.${weapon.level} ${escapeHtml(weapon.name)}</div>
      <div class="summary-weapon-trait-row">
        <span class="maker-trait-tag" style="color:${escapeHtml(maker.color)}">${escapeHtml(maker.name)} · ${escapeHtml(maker.traitName)}</span>
        ${renderElementPillHtml(weapon.element, false, true)}
      </div>
      <div class="summary-weapon-meta">${Math.round(weapon.dps).toLocaleString()} Base DPS · ${Math.round(weapon.critChance * 100)}% Base Crit</div>
      <div class="summary-weapon-affixes">${affixChipsHtml}</div>
      ${perkHtml}
    `;

    const squadUnits: Array<{ label: string; name: string; level: 1 | 2 | 3; color: string }> = [
      ...wingmen.map((w) => ({ label: 'WM', name: w.name, level: w.level, color: w.color })),
      ...drones.map((d) => ({ label: 'DRN', name: d.name, level: d.level, color: d.color })),
    ];

    const squadListHtml =
      squadUnits.length > 0
        ? squadUnits
            .map(
              (u) => `
                <span class="summary-unit-pill" style="border-left-color:${escapeHtml(u.color)}">
                  <span style="color:${escapeHtml(u.color)}">${escapeHtml(u.label)}</span>
                  <span>${escapeHtml(u.name)}</span>
                  <span class="summary-unit-lvl">Lv.${u.level}</span>
                </span>
              `
            )
            .join('')
        : '<span class="summary-unit-empty">No Wingmen or Orbital Drones deployed</span>';

    const relicIds = campaign?.relicIds ?? [];
    const relicStripHtml =
      relicIds.length > 0
        ? `<div class="summary-relic-strip">${relicIds
            .map((id) => {
              const relic = BOSS_RELICS.find((r) => r.id === id);
              return `<span class="summary-relic-pill">👑 ${escapeHtml(relic ? relic.title : id)}</span>`;
            })
            .join('')}</div>`
        : '';

    summarySquad.innerHTML = `
      <div class="summary-squad-title">ACTIVE WINGMEN &amp; ORBITAL DRONES (${squadUnits.length}/4)</div>
      <div class="summary-squad-list">${squadListHtml}</div>
      ${relicStripHtml}
    `;

    // Award persistent Synth-Cores once per finished run (P2-7 / P3-9 / P3-11)
    if (campaign && campaign.runId !== lastAwardedRunId) {
      lastAwardedRunId = campaign.runId;
      lastCoreBreakdown = awardRunSynthCores(garageProfile, campaign);
      refreshTitleGarageStrip();
    }

    // Record Career RunSnapshot & evaluate Milestone Contracts exactly once per finished run (P3-6 / P3-12)
    if (campaign && campaign.runId !== lastRecordedRunId) {
      lastRecordedRunId = campaign.runId;
      const outcome: RunSnapshot['outcome'] = isCampaignVictory
        ? 'victory'
        : isExtracted
          ? 'extracted'
          : 'defeated';
      const snap = buildRunSnapshotFromCampaign(
        campaign,
        stats,
        weapon,
        wingmen,
        drones,
        outcome,
        lastCoreBreakdown?.totalEarned ?? 0
      );
      syncCodexSafe(campaign);
      recordRunSnapshot(careerHistory, snap);
      saveCareerHistory(careerHistory);
      runContractCheck(campaign);
    }

    const b = lastCoreBreakdown;
    if (b) {
      const parts = [
        `${b.nodesCleared} nodes (+${b.nodesCores})`,
        b.elitesDefeated > 0 ? `${b.elitesDefeated} elites (+${b.elitesCores})` : '',
        b.bossesDefeated > 0 ? `${b.bossesDefeated} bosses (+${b.bossesCores})` : '',
        b.scrapBonusCores > 0 ? `scrap (+${b.scrapBonusCores})` : '',
        b.extractionBonusCores > 0 ? `extract (+${b.extractionBonusCores})` : '',
        b.victoryBonusCores > 0 ? `victory (+${b.victoryBonusCores})` : '',
        b.midRunSiphonedCores > 0 ? `siphoned (+${b.midRunSiphonedCores})` : '',
        b.heatBonusCores > 0 ? `H${b.heatLevel} (+${b.heatBonusCores})` : '',
        b.extractorBonusCores > 0 ? `extractor (+${b.extractorBonusCores})` : '',
      ].filter(Boolean);
      summaryCores.innerHTML = `
        <div class="summary-cores-head">
          <span>SYNTH-CORES EARNED</span>
          <span>+⚡ ${b.totalEarned} (BANK: ${garageProfile.synthCores})</span>
        </div>
        <div class="summary-cores-detail">${escapeHtml(parts.join(' · ') || 'Minimum salvage payout')}</div>
      `;
      summaryCores.classList.remove('hidden');
    } else {
      summaryCores.classList.add('hidden');
    }

    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');
    overlaySummary.classList.remove('hidden');
  }

  function renderStartHeatStrip(): void {
    const unlocked = garageProfile.heatUnlocked || devUnlockAllGear;
    const sel = garageProfile.selectedHeat ?? 0;
    const badgeColor = getHeatBadgeColor(sel);
    const fx = getHeatEffects(sel);
    if (!unlocked) {
      startHeatStrip.innerHTML = `
        <div class="heat-strip-head">
          <span>OVERDRIVE HEAT</span>
          <span class="heat-badge" style="color:#94a3b8">🔒 CLEAR ACT 3 TO UNLOCK</span>
        </div>
      `;
      return;
    }
    const pills = Array.from({ length: MAX_OVERDRIVE_HEAT + 1 })
      .map(
        (_, h) =>
          `<button type="button" class="heat-pill-btn${h === sel ? ' is-active' : ''}" data-start-heat="${h}">H${h}</button>`
      )
      .join('');
    startHeatStrip.innerHTML = `
      <div class="heat-strip-head">
        <span>OVERDRIVE HEAT</span>
        <span class="heat-badge" style="color:${escapeHtml(badgeColor)}">H${sel} · ×${fx.coreMultiplier.toFixed(2)} CORES</span>
      </div>
      <div class="heat-pills-row">${pills}</div>
    `;
    Array.from(startHeatStrip.querySelectorAll<HTMLButtonElement>('[data-start-heat]')).forEach((btn) => {
      btn.addEventListener('click', () => {
        const h = Number(btn.dataset.startHeat) || 0;
        setSelectedHeat(garageProfile, h);
        sliderHeat.value = String(h);
        valHeat.textContent = `H${h}`;
        engine.audio.playGateBump(true);
        renderStartHeatStrip();
      });
    });
  }

  function refreshTitleGarageStrip(): void {
    const runner =
      STARTING_RUNNERS.find((r) => r.id === garageProfile.selectedRunnerId) ?? STARTING_RUNNERS[0];
    startRunnerLabel.textContent = runner.name.toUpperCase();
    startCoresVal.textContent = `⚡ ${garageProfile.synthCores}`;
    garageCoresVal.textContent = String(garageProfile.synthCores);
    renderStartHeatStrip();
  }

  function renderGarage(): void {
    refreshTitleGarageStrip();
    const tabBtns = Array.from(overlayGarage.querySelectorAll<HTMLButtonElement>('[data-garage-tab]'));
    tabBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.garageTab === activeGarageTab);
    });

    garageContent.innerHTML = '';

    if (activeGarageTab === 'runners') {
      const heatUnlocked = garageProfile.heatUnlocked || devUnlockAllGear;
      const selHeat = garageProfile.selectedHeat ?? 0;
      const fx = getHeatEffects(selHeat);
      const heatCard = document.createElement('div');
      heatCard.className = 'garage-item-card';
      heatCard.style.borderLeftColor = getHeatBadgeColor(selHeat);
      const activeMods = HEAT_MODIFIERS.filter((m) => m.level <= selHeat);
      heatCard.innerHTML = `
        <div class="garage-item-head">
          <span class="garage-item-title" style="color:${escapeHtml(getHeatBadgeColor(selHeat))}">OVERDRIVE HEAT · H${selHeat}</span>
          <span class="heat-badge" style="color:${escapeHtml(getHeatBadgeColor(selHeat))}">${heatUnlocked ? `×${fx.coreMultiplier.toFixed(2)} CORES` : 'LOCKED'}</span>
        </div>
        <div class="garage-item-sub">${heatUnlocked ? 'Stack cumulative modifiers for higher Synth-Core payouts & Heat crowns.' : 'Defeat Act 3 (HELIOS-ZERO) to unlock Overdrive Heat H1–H10.'}</div>
        <div class="heat-pills-row">${Array.from({ length: MAX_OVERDRIVE_HEAT + 1 })
          .map(
            (_, h) =>
              `<button type="button" class="heat-pill-btn${h === selHeat ? ' is-active' : ''}" data-garage-heat="${h}"${heatUnlocked ? '' : ' disabled'}>H${h}</button>`
          )
          .join('')}</div>
        ${
          activeMods.length > 0
            ? `<div class="heat-mods-list">${activeMods.map((m) => `<span>• H${m.level} ${escapeHtml(m.name)}: ${escapeHtml(m.effectText)}</span>`).join('')}</div>`
            : '<div class="garage-item-sub" style="color:#94a3b8">Standard baseline difficulty (H0).</div>'
        }
      `;
      Array.from(heatCard.querySelectorAll<HTMLButtonElement>('[data-garage-heat]')).forEach((btn) => {
        btn.addEventListener('click', () => {
          const h = Number(btn.dataset.garageHeat) || 0;
          setSelectedHeat(garageProfile, h);
          sliderHeat.value = String(h);
          valHeat.textContent = `H${h}`;
          engine.audio.playGateBump(true);
          renderGarage();
        });
      });
      garageContent.appendChild(heatCard);

      for (const runner of STARTING_RUNNERS) {
        const unlocked = garageProfile.unlockedRunners.includes(runner.id);
        const selected = garageProfile.selectedRunnerId === runner.id;
        const rec = careerHistory.runners[runner.id];
        const hasWin =
          (rec?.wins ?? 0) > 0 || garageProfile.runnerAct3Victories.includes(runner.id);
        const crownText = hasWin ? `👑 H${rec?.highestHeatCleared ?? 0}` : 'NO CLEAR';
        const unitNote = runner.starterWingman
          ? `${WINGMAN_CONFIGS[runner.starterWingman.id].name} Lv.1`
          : runner.starterDrone
            ? `${DRONE_CONFIGS[runner.starterDrone.id].name} Lv.1`
            : 'Balanced';
        const capEl = ELEMENT_META[runner.starterCapElement];
        const stats = [
          `${runner.heroMaxHp} HP / ${runner.heroMaxShield} SHD`,
          runner.weaponArchetype.replace(/_/g, ' ').toUpperCase(),
          unitNote.toUpperCase(),
          `CAP: ${capEl.icon} ${capEl.shortLabel}`,
          crownText,
        ];
        if (runner.critChanceBonus > 0) stats.push(`+${Math.round(runner.critChanceBonus * 100)}% CRIT`);
        if (runner.baseTrooperBonus && runner.baseTrooperBonus > 0) stats.push(`+${runner.baseTrooperBonus} BASE`);
        if (runner.gateFlipBonus && runner.gateFlipBonus > 0) stats.push(`+${Math.round(runner.gateFlipBonus * 100)}% GATE`);
        if (runner.blastRadiusBonus && runner.blastRadiusBonus > 0) stats.push(`+${runner.blastRadiusBonus}% BLAST`);
        if (runner.moveSpeedBonus && runner.moveSpeedBonus > 0) stats.push(`+${Math.round(runner.moveSpeedBonus * 100)}% SPD`);
        if (runner.comboDamageBonus && runner.comboDamageBonus > 0) stats.push(`+${Math.round(runner.comboDamageBonus * 100)}% COMBO`);

        const card = document.createElement('div');
        card.className = `garage-item-card${selected ? ' is-selected' : ''}`;
        card.style.borderLeftColor = runner.color;
        card.innerHTML = `
          <div class="garage-item-head">
            <span class="garage-item-title" style="color:${escapeHtml(runner.color)}">${escapeHtml(runner.name)}</span>
            <span class="draft-opt-badge" style="color:${escapeHtml(runner.color)};background:rgba(255,255,255,0.08)">${selected ? 'ACTIVE' : unlocked ? 'READY' : 'LOCKED'}</span>
          </div>
          <div class="garage-item-sub">${escapeHtml(runner.subtitle)}</div>
          <div class="garage-item-sub" style="color:#67e8f9;font-family:var(--font-mono);font-size:9px">SYNERGY: ${escapeHtml(runner.synergyHint)} · BEST ACT ${rec?.bestAct ?? 0}</div>
          <div class="garage-item-stats">${stats.map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`).join('')}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `garage-buy-btn${unlocked ? ' is-unlocked' : ''}`;
        if (selected) {
          btn.textContent = 'SELECTED ✓';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'SELECT RUNNER';
          btn.addEventListener('click', () => {
            selectRunner(garageProfile, runner.id);
            engine.audio.playGateBump(true);
            renderGarage();
          });
        } else {
          btn.textContent = `UNLOCK · ⚡ ${runner.cost}`;
          btn.disabled = garageProfile.synthCores < runner.cost;
          btn.addEventListener('click', () => {
            if (purchaseRunner(garageProfile, runner.id)) {
              engine.audio.playLootPickup('legendary');
              showToast(`RUNNER UNLOCKED: ${runner.name.toUpperCase()}`, runner.color);
              renderGarage();
            }
          });
        }
        card.appendChild(btn);
        garageContent.appendChild(card);
      }
      return;
    }

    if (activeGarageTab === 'armory') {
      for (const item of GARAGE_ARMORY_ITEMS) {
        const unlocked = garageProfile.unlockedArmory.includes(item.id);
        const card = document.createElement('div');
        card.className = `garage-item-card${item.badge === 'GLITCHED' ? ' is-glitched' : ''}`;
        card.style.borderLeftColor = item.color;
        card.innerHTML = `
          <div class="garage-item-head">
            <span class="garage-item-title" style="color:${escapeHtml(item.color)}">${escapeHtml(item.title)}</span>
            <span class="draft-opt-badge" style="color:${escapeHtml(item.color)};background:rgba(255,255,255,0.08)">${escapeHtml(item.badge)}</span>
          </div>
          <div class="garage-item-sub">${escapeHtml(item.subtitle)}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `garage-buy-btn${unlocked ? ' is-unlocked' : ''}`;
        if (unlocked) {
          btn.textContent = 'UNLOCKED ✓';
          btn.disabled = true;
        } else {
          btn.textContent = `UNLOCK · ⚡ ${item.cost}`;
          btn.disabled = garageProfile.synthCores < item.cost;
          btn.addEventListener('click', () => {
            if (purchaseArmoryItem(garageProfile, item.id)) {
              engine.audio.playLootPickup('epic');
              showToast(`UNLOCKED: ${item.title.toUpperCase()}`, item.color);
              renderGarage();
            }
          });
        }
        card.appendChild(btn);
        garageContent.appendChild(card);
      }
      return;
    }

    if (activeGarageTab === 'contracts') {
      const claimedSet = new Set(garageProfile.completedContracts);
      const evalCtx = {
        history: careerHistory,
        runnerAct3Victories: garageProfile.runnerAct3Victories,
        highestHeatCleared: garageProfile.highestHeatCleared,
        liveCampaign: activeCampaign,
      };
      const doneCount = MILESTONE_CONTRACTS.filter((c) => claimedSet.has(c.id)).length;
      const summary = document.createElement('div');
      summary.className = 'contract-meta-row';
      summary.style.padding = '2px 4px';
      summary.innerHTML = `<span>MILESTONE CONTRACTS</span><strong style="color:#fde047">${doneCount} / ${MILESTONE_CONTRACTS.length} CLAIMED</strong>`;
      garageContent.appendChild(summary);

      for (const c of MILESTONE_CONTRACTS) {
        const claimed = claimedSet.has(c.id);
        const prog = getContractProgress(c.id, evalCtx, claimed);
        const pct = Math.min(100, Math.round((prog.current / Math.max(1, prog.target)) * 100));
        const card = document.createElement('div');
        card.className = `contract-card${claimed ? ' is-complete' : ''}`;
        card.style.borderLeftColor = claimed ? '#4ade80' : c.color;
        card.innerHTML = `
          <div class="garage-item-head">
            <span class="garage-item-title" style="color:${escapeHtml(claimed ? '#4ade80' : c.color)};font-size:12px">${escapeHtml(c.title)}</span>
            <span class="draft-opt-badge" style="color:${escapeHtml(c.color)};background:rgba(255,255,255,0.08)">${claimed ? 'CLAIMED ✓' : c.category.toUpperCase()}</span>
          </div>
          <div class="garage-item-sub">${escapeHtml(c.description)}</div>
          <div class="contract-progress-track"><div class="contract-progress-fill" style="width:${claimed ? 100 : pct}%"></div></div>
          <div class="contract-meta-row">
            <span>${Math.min(prog.current, prog.target)} / ${prog.target}</span>
            <span style="color:#fde047">+⚡ ${c.coreReward}${c.unlockLabel ? ` · ${escapeHtml(c.unlockLabel)}` : ''}</span>
          </div>
        `;
        garageContent.appendChild(card);
      }
      return;
    }

    // Upgrades tab (12 entries)
    for (const u of GARAGE_UPGRADES) {
      const rank = garageProfile.upgrades[u.id] ?? 0;
      const maxed = rank >= u.maxRank;
      const nextCost = u.costs[rank] ?? 0;
      const pipsHtml = Array.from({ length: u.maxRank })
        .map((_, idx) => `<span class="garage-pip${idx < rank ? ' is-filled' : ''}"></span>`)
        .join('');
      const card = document.createElement('div');
      card.className = 'garage-item-card';
      card.style.borderLeftColor = u.color;
      card.innerHTML = `
        <div class="garage-item-head">
          <span class="garage-item-title" style="color:${escapeHtml(u.color)}">${escapeHtml(u.title)}</span>
          <div class="garage-pips">${pipsHtml}</div>
        </div>
        <div class="garage-item-sub">${escapeHtml(u.description)}</div>
        <div class="garage-item-stats"><span class="draft-stat-chip">${escapeHtml(rank > 0 ? u.formatEffect(rank) : `NEXT: ${u.formatEffect(1)}`)}</span></div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `garage-buy-btn${maxed ? ' is-unlocked' : ''}`;
      if (maxed) {
        btn.textContent = 'MAXED ✓';
        btn.disabled = true;
      } else {
        btn.textContent = `UPGRADE · ⚡ ${nextCost}`;
        btn.disabled = garageProfile.synthCores < nextCost;
        btn.addEventListener('click', () => {
          if (purchaseGarageUpgrade(garageProfile, u.id)) {
            syncEngineGarageFlags();
            engine.audio.playLootPickup('rare');
            showToast(`${u.title.toUpperCase()} RANK ${rank + 1}!`, u.color);
            renderGarage();
          }
        });
      }
      card.appendChild(btn);
      garageContent.appendChild(card);
    }
  }

  function openGarage(returnTo: 'title' | 'summary'): void {
    garageReturnTo = returnTo;
    hideAllOverlays();
    renderGarage();
    overlayGarage.classList.remove('hidden');
  }

  // ==================== UNIFIED BUILD & CAREER DOSSIER (P3-6) ====================

  function renderUsageBarsHtml(title: string, map: Record<string, number>, labelFn: (k: string) => string): string {
    const entries = Object.entries(map)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    if (entries.length === 0) {
      return `<div class="dossier-section"><div class="dossier-section-title">${escapeHtml(title)}</div><div class="garage-item-sub" style="color:#94a3b8">No runs recorded yet.</div></div>`;
    }
    const maxVal = Math.max(1, entries[0][1]);
    return `
      <div class="dossier-section">
        <div class="dossier-section-title">${escapeHtml(title)}</div>
        ${entries
          .map(
            ([k, v]) => `
            <div class="usage-bar-row">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(labelFn(k))}</span>
              <div class="usage-bar-track"><div class="usage-bar-fill" style="width:${Math.round((v / maxVal) * 100)}%"></div></div>
              <strong style="text-align:right">${v}</strong>
            </div>
          `
          )
          .join('')}
      </div>
    `;
  }

  function renderDossierBuildTab(): void {
    const snap = dossierSnapshot;
    const isLive = !snap;
    const campaign = activeCampaign;
    const hud = engine.getHudSnapshot();
    const inActiveCombat =
      engine.state === 'playing' || engine.state === 'paused' || engine.state === 'draft';

    const weapon = snap ? snap.weapon : inActiveCombat ? hud.weapon : campaign?.weapon ?? hud.weapon;
    const wingmen = snap
      ? snap.wingmen
      : campaign?.wingmen ?? hud.wingmen.map((w) => ({ id: w.id, level: w.level, side: w.side }));
    const drones = snap
      ? snap.drones
      : campaign?.drones ?? hud.drones.map((d, idx) => ({ id: d.id, level: d.level, slotIndex: (idx >= 1 ? 1 : 0) as 0 | 1 }));
    const augmentIds = snap ? snap.augmentIds : campaign?.augmentIds ?? [];
    const relicIds = snap ? snap.relicIds : campaign?.relicIds ?? [];
    const mods = snap ? snap.mods : campaign?.mods;
    const heat = snap ? snap.heatLevel : campaign?.heatLevel ?? hud.heatLevel ?? 0;
    const sector = snap ? snap.sector : inActiveCombat ? hud.act : campaign?.sector ?? 1;
    const depth = snap ? snap.depth : inActiveCombat ? hud.depth : campaign?.depth ?? 1;
    const runnerId = snap ? snap.runnerId : campaign?.runnerId ?? garageProfile.selectedRunnerId;
    const runnerName = STARTING_RUNNERS.find((r) => r.id === runnerId)?.name ?? runnerId;
    const statusLabel = snap
      ? snap.outcome.toUpperCase()
      : campaign
        ? 'LIVE RUN'
        : inActiveCombat
          ? 'LIVE COMBAT'
          : 'LOADOUT PREVIEW';
    const durationSec = snap
      ? snap.durationSeconds
      : inActiveCombat
        ? Math.round(hud.elapsedSeconds)
        : campaign?.runDurationSeconds ?? 0;
    const heroMaxHp = snap ? snap.heroMaxHp : Math.round(campaign?.heroMaxHp ?? hud.heroMaxHp);
    const heroMaxShield = snap
      ? snap.heroMaxShield
      : Math.round(inActiveCombat ? hud.heroMaxShield : campaign?.heroMaxShield ?? hud.heroMaxShield);
    const basePack = snap ? snap.baseStartingTroopers : campaign?.baseStartingTroopers ?? hud.baseStartingTroopers;
    const peakPack = snap ? snap.maxTroopers : hud.trooperCount;
    const effDps = snap ? snap.effectiveDps : Math.round(inActiveCombat ? hud.effectiveDps : weapon.dps);
    const critChance = snap ? snap.totalCritChance : inActiveCombat ? hud.critChanceTotal : weapon.critChance;

    dossierTitle.textContent = snap ? 'ARCHIVED BUILD' : 'ACTIVE BUILD';
    dossierModePill.textContent = statusLabel;
    dossierModePill.style.color =
      snap?.outcome === 'victory'
        ? '#fde047'
        : snap?.outcome === 'defeated'
          ? '#ff4d7a'
          : '#22d3ee';
    btnDossierBackHistory.classList.toggle('hidden', !snap);

    const wMeta = RARITY_TABLE[weapon.rarity];
    const maker = MANUFACTURER_TABLE[weapon.manufacturer];
    const heatFx = getHeatEffects(heat);

    // Header Strip
    const headSec = document.createElement('div');
    headSec.className = 'dossier-section';
    headSec.innerHTML = `
      <div class="dossier-head-strip">
        <span class="draft-stat-chip" style="color:#67e8f9">${escapeHtml(runnerName.toUpperCase())}</span>
        <span class="draft-stat-chip">ACT ${sector} · D${depth}</span>
        <span class="heat-badge" style="color:${escapeHtml(getHeatBadgeColor(heat))}">H${heat}</span>
        <span class="draft-stat-chip">${formatTime(durationSec)}</span>
        <span class="draft-stat-chip">${isLive ? 'LIVE' : 'SNAPSHOT'}</span>
      </div>
    `;
    dossierBody.appendChild(headSec);

    // Weapon Card
    const wSec = document.createElement('div');
    wSec.className = `dossier-section${weapon.rarity === 'glitched' ? ' is-glitched' : ''}`;
    wSec.style.borderLeft = `4px solid ${wMeta.color}`;
    wSec.innerHTML = `
      <div class="dossier-section-title">
        <span style="color:${escapeHtml(wMeta.color)}">${escapeHtml(wMeta.label)} ${escapeHtml(weapon.shortName.toUpperCase())}</span>
        <span>${Math.round(weapon.dps).toLocaleString()} BASE DPS</span>
      </div>
      <div style="font-size:14px;font-weight:900;color:#f8fafc">LV.${weapon.level} ${escapeHtml(weapon.name)}</div>
      <div class="dossier-head-strip">
        ${renderMakerPillHtml(weapon.manufacturer)}
        <span style="font-size:9.5px;color:${escapeHtml(maker.color)};font-family:var(--font-mono)">${escapeHtml(maker.name)} · ${escapeHtml(maker.traitName)}</span>
        ${renderElementPillHtml(weapon.element, false, true)}
      </div>
      <div class="dossier-pill-list">
        ${
          weapon.affixes.length > 0
            ? weapon.affixes.map((a) => `<span class="affix-chip">${escapeHtml(a.label)}</span>`).join('')
            : '<span class="affix-chip">Standard Issue</span>'
        }
      </div>
      ${
        weapon.glitchQuirk
          ? `<div class="dossier-inspect-box" style="border-color:#ff1e56;background:rgba(36,6,20,0.85)">
              <strong style="color:#ff4d7a">⚡ ${escapeHtml(weapon.glitchQuirkName ?? GLITCH_QUIRKS[weapon.glitchQuirk].name)}</strong>
              <span style="color:#4ade80">▲ ${escapeHtml(weapon.glitchUpside ?? GLITCH_QUIRKS[weapon.glitchQuirk].upside)}</span>
              <span style="color:#fb7185">▼ ${escapeHtml(weapon.glitchCurse ?? GLITCH_QUIRKS[weapon.glitchQuirk].curse)}</span>
            </div>`
          : weapon.legendaryLabel
            ? `<div class="dossier-inspect-box" style="border-color:#fbbf24"><strong style="color:#fde047">★ ${escapeHtml(weapon.legendaryLabel)}</strong></div>`
            : ''
      }
    `;
    dossierBody.appendChild(wSec);

    // Hybrid Squad Section
    const squadSec = document.createElement('div');
    squadSec.className = 'dossier-section';
    const unitPills = [
      ...wingmen.map((w) => {
        const cfg = WINGMAN_CONFIGS[w.id];
        const el = cfg.innateElement ? `${ELEMENT_META[cfg.innateElement].icon}` : 'KIN';
        return `<span class="dossier-inspect-pill" style="border-left-color:${escapeHtml(cfg.color)}">WM · ${escapeHtml(cfg.name)} Lv.${w.level} (${el})</span>`;
      }),
      ...drones.map((d) => {
        const cfg = DRONE_CONFIGS[d.id];
        const el =
          cfg.innateElement === 'hero'
            ? 'HERO'
            : cfg.innateElement
              ? ELEMENT_META[cfg.innateElement].icon
              : 'KIN';
        return `<span class="dossier-inspect-pill" style="border-left-color:${escapeHtml(cfg.color)}">DRN · ${escapeHtml(cfg.name)} Lv.${d.level} (${el})</span>`;
      }),
    ];
    squadSec.innerHTML = `
      <div class="dossier-section-title"><span>HYBRID SQUAD</span><span>HP ${heroMaxHp} · SHD ${heroMaxShield} · BASE x${basePack} (PEAK x${peakPack})</span></div>
      <div class="dossier-pill-list">${unitPills.length > 0 ? unitPills.join('') : '<span class="garage-item-sub" style="color:#94a3b8">Solo Hero rig (no Wingmen or Drones yet)</span>'}</div>
    `;
    dossierBody.appendChild(squadSec);

    // Active Elemental Combo Matrix
    const matrix = computeComboMatrix(
      weapon.element,
      wingmen,
      drones,
      augmentIds.includes('chromatic_instability'),
      relicIds.includes('prismatic_core')
    );
    const comboSec = document.createElement('div');
    comboSec.className = 'dossier-section';
    comboSec.innerHTML = `
      <div class="dossier-section-title"><span>ELEMENTAL COMBO MATRIX</span><span>${matrix.filter((m) => m.status === 'LIVE').length}/4 LIVE</span></div>
      <div class="combo-matrix-grid">
        ${matrix
          .map((m) => {
            const elA = ELEMENT_META[m.pair[0]];
            const elB = ELEMENT_META[m.pair[1]];
            const cls = m.status === 'LIVE' ? 'is-live' : m.status === 'PARTIAL' ? 'is-partial' : 'is-off';
            return `
              <div class="combo-matrix-card">
                <div class="combo-matrix-top">
                  <span class="combo-matrix-name" style="color:${escapeHtml(m.color)}">${escapeHtml(m.label)}</span>
                  <span class="combo-status-pill ${cls}">${m.status}</span>
                </div>
                <div class="combo-src-line">${elA.icon}: ${escapeHtml(m.sourcesA.join(', ') || '—')}</div>
                <div class="combo-src-line">${elB.icon}: ${escapeHtml(m.sourcesB.join(', ') || '—')}</div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;
    dossierBody.appendChild(comboSec);

    // Relics, Glitched Augments & Standard Augments (tap-to-inspect!)
    const inspectBox = document.createElement('div');
    inspectBox.className = 'dossier-inspect-box hidden';

    const showInspect = (title: string, badge: string, color: string, desc: string, stats: string[]) => {
      inspectBox.classList.remove('hidden');
      inspectBox.style.borderColor = color;
      inspectBox.innerHTML = `
        <strong style="color:${escapeHtml(color)}">${escapeHtml(title)} <span style="opacity:0.8">(${escapeHtml(badge)})</span></strong>
        <span>${escapeHtml(desc)}</span>
        <div class="dossier-pill-list">${stats.map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`).join('')}</div>
      `;
    };

    const gearSec = document.createElement('div');
    gearSec.className = 'dossier-section';
    gearSec.innerHTML = `<div class="dossier-section-title"><span>RELICS &amp; AUGMENTS</span><span>TAP TO INSPECT</span></div>`;
    const pillsWrap = document.createElement('div');
    pillsWrap.className = 'dossier-pill-list';

    relicIds.forEach((id) => {
      const r = BOSS_RELICS.find((x) => x.id === id);
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'dossier-inspect-pill';
      pill.style.borderLeftColor = '#fbbf24';
      pill.textContent = `👑 ${r ? r.title : id}`;
      pill.addEventListener('click', () => {
        showInspect(r?.title ?? id, 'BOSS RELIC', '#fbbf24', r?.description ?? 'Boss relic modifier.', r?.stats ?? []);
      });
      pillsWrap.appendChild(pill);
    });

    augmentIds.forEach((id) => {
      const g = GLITCH_AUGMENTS.find((x) => x.id === id);
      const p = PASSIVE_AUGMENTS.find((x) => x.id === id);
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `dossier-inspect-pill${g ? ' is-glitched' : ''}`;
      pill.style.borderLeftColor = g ? '#ff1e56' : p ? RARITY_TABLE[p.rarity].color : '#22d3ee';
      pill.textContent = g ? `⚡ ${g.title}` : p ? p.title : id;
      pill.addEventListener('click', () => {
        if (g) showInspect(g.title, 'GLITCHED AUG', '#ff4d7a', g.description, g.stats);
        else if (p) showInspect(p.title, `${RARITY_TABLE[p.rarity].label} AUG`, RARITY_TABLE[p.rarity].color, p.description, p.stats);
      });
      pillsWrap.appendChild(pill);
    });

    if (relicIds.length === 0 && augmentIds.length === 0) {
      pillsWrap.innerHTML = '<span class="garage-item-sub" style="color:#94a3b8">No relics or passive augments installed yet.</span>';
    }
    gearSec.appendChild(pillsWrap);
    gearSec.appendChild(inspectBox);
    dossierBody.appendChild(gearSec);

    // Computed Combat Stats Grid
    const statSec = document.createElement('div');
    statSec.className = 'dossier-section';
    statSec.innerHTML = `
      <div class="dossier-section-title"><span>COMBAT STATS</span><span>H${heat} ACTIVE</span></div>
      <div class="dossier-stats-grid">
        <div class="dossier-stat-cell"><span>TEAM DPS</span><strong>${effDps.toLocaleString()}</strong></div>
        <div class="dossier-stat-cell"><span>CRIT CHANCE</span><strong>${Math.round(critChance * 100)}%</strong></div>
        <div class="dossier-stat-cell"><span>DAMAGE MULT</span><strong>×${(mods?.damageMult ?? 1).toFixed(2)}</strong></div>
        <div class="dossier-stat-cell"><span>FIRE RATE MULT</span><strong>×${(mods?.fireRateMult ?? 1).toFixed(2)}</strong></div>
        <div class="dossier-stat-cell"><span>COMBO BONUS</span><strong>+${Math.round((mods?.comboDamageAdd ?? 0) * 100)}%</strong></div>
        <div class="dossier-stat-cell"><span>STATUS POTENCY</span><strong>+${Math.round((mods?.statusPotencyAdd ?? 0) * 100)}%</strong></div>
        <div class="dossier-stat-cell"><span>LOOT LUCK</span><strong>+${Math.round(((mods?.lootLuckAdd ?? 0) + weapon.lootLuckBonus) * 100)}%</strong></div>
        <div class="dossier-stat-cell"><span>MOVE / SCRAP</span><strong>${Math.round((mods?.moveSpeedMult ?? 1) * 100)}% / ×${((mods?.scrapGainMult ?? 1) + weapon.scrapGainBonus).toFixed(2)}</strong></div>
        <div class="dossier-stat-cell"><span>HEAT HP / DMG</span><strong>×${heatFx.enemyHpMult.toFixed(2)} / ×${heatFx.incomingDamageMult.toFixed(2)}</strong></div>
        <div class="dossier-stat-cell"><span>HEAT CORES</span><strong>×${heatFx.coreMultiplier.toFixed(2)}</strong></div>
      </div>
    `;
    dossierBody.appendChild(statSec);
  }

  function renderDossierHistoryTab(): void {
    dossierTitle.textContent = 'RUN HISTORY';
    dossierModePill.textContent = `${careerHistory.runs.length}/20 SAVED`;
    dossierModePill.style.color = '#fbbf24';
    btnDossierBackHistory.classList.add('hidden');

    const renderSnapCard = (snap: RunSnapshot, tagPrefix = '') => {
      const rName = STARTING_RUNNERS.find((r) => r.id === snap.runnerId)?.name ?? snap.runnerId;
      const wColor = RARITY_TABLE[snap.weapon.rarity].color;
      const outcomeColor =
        snap.outcome === 'victory' ? '#fde047' : snap.outcome === 'extracted' ? '#22d3ee' : '#ff4d7a';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `history-run-card${snap.weapon.rarity === 'glitched' ? ' is-glitched' : ''}`;
      btn.style.borderLeftColor = outcomeColor;
      btn.innerHTML = `
        <div class="history-run-top">
          <span style="color:${outcomeColor}">${escapeHtml(tagPrefix)}${snap.outcome.toUpperCase()} · A${snap.sector} D${snap.depth} · H${snap.heatLevel}</span>
          <span style="color:#fde047">+⚡ ${snap.synthCoresEarned}</span>
        </div>
        <div class="history-run-sub">${escapeHtml(rName)} · <span style="color:${escapeHtml(wColor)}">${escapeHtml(snap.weapon.shortName)}</span> (${Math.round(snap.effectiveDps)} DPS)</div>
        <div class="history-run-sub">${snap.kills} kills · ${snap.combosTriggered} combos · ${formatTime(snap.durationSeconds)} · Best Crit ${Math.round(snap.highestCrit).toLocaleString()}</div>
      `;
      btn.addEventListener('click', () => {
        dossierSnapshot = snap;
        activeDossierTab = 'build';
        renderDossier();
      });
      return btn;
    };

    const pinnedEntries: Array<[string, RunSnapshot | null]> = [
      ['👑 BEST HEAT · ', careerHistory.pinned.highestHeatVictory],
      ['∞ DEEPEST · ', careerHistory.pinned.deepestEndless],
      ['💥 BEST CRIT · ', careerHistory.pinned.highestCrit],
    ];
    const hasPinned = pinnedEntries.some(([, s]) => Boolean(s));
    if (hasPinned) {
      const pSec = document.createElement('div');
      pSec.className = 'dossier-section';
      pSec.innerHTML = '<div class="dossier-section-title">PINNED PERSONAL BESTS</div>';
      pinnedEntries.forEach(([prefix, s]) => {
        if (s) pSec.appendChild(renderSnapCard(s, prefix));
      });
      dossierBody.appendChild(pSec);
    }

    const listSec = document.createElement('div');
    listSec.className = 'dossier-section';
    listSec.innerHTML = `<div class="dossier-section-title"><span>RECENT RUNS</span><span>TAP TO INSPECT</span></div>`;
    if (careerHistory.runs.length === 0) {
      listSec.innerHTML += '<div class="garage-item-sub" style="color:#94a3b8">No finished runs yet. Finish a run or use DEV → Seed Sample History.</div>';
    } else {
      careerHistory.runs.forEach((s) => listSec.appendChild(renderSnapCard(s)));
    }
    dossierBody.appendChild(listSec);
  }

  function renderDossierCareerTab(): void {
    dossierTitle.textContent = 'CAREER & CODEX';
    btnDossierBackHistory.classList.add('hidden');
    const lt = careerHistory.lifetime;
    const codex = careerHistory.codex;

    const totalPossible =
      Object.keys(WEAPON_ARCHETYPES).length +
      Object.keys(MANUFACTURER_TABLE).length +
      ELEMENT_IDS.length +
      Object.keys(COMBO_CONFIG).length +
      GLITCH_QUIRK_IDS.length +
      PASSIVE_AUGMENTS.length +
      GLITCH_AUGMENTS.length +
      BOSS_RELICS.length +
      3;
    const totalFound =
      codex.weapons.length +
      codex.manufacturers.length +
      codex.elements.length +
      codex.combos.length +
      codex.quirks.length +
      codex.augments.length +
      codex.glitchedAugments.length +
      codex.relics.length +
      codex.bosses.length;
    const pct = Math.min(100, Math.round((totalFound / Math.max(1, totalPossible)) * 100));
    dossierModePill.textContent = `${pct}% CODEX`;
    dossierModePill.style.color = '#4ade80';

    const ltSec = document.createElement('div');
    ltSec.className = 'dossier-section';
    ltSec.innerHTML = `
      <div class="dossier-section-title">LIFETIME TOTALS</div>
      <div class="dossier-stats-grid">
        <div class="dossier-stat-cell"><span>TOTAL RUNS</span><strong>${lt.totalRuns}</strong></div>
        <div class="dossier-stat-cell"><span>ACT 3 WINS</span><strong style="color:#fde047">${lt.victories}</strong></div>
        <div class="dossier-stat-cell"><span>HIGHEST ACT</span><strong style="color:#22d3ee">ACT ${lt.highestAct}</strong></div>
        <div class="dossier-stat-cell"><span>HIGHEST HEAT</span><strong style="color:${escapeHtml(getHeatBadgeColor(garageProfile.highestHeatCleared))}">H${garageProfile.highestHeatCleared}</strong></div>
        <div class="dossier-stat-cell"><span>TOTAL KILLS</span><strong>${lt.totalKills.toLocaleString()}</strong></div>
        <div class="dossier-stat-cell"><span>TOTAL COMBOS</span><strong style="color:#38e8ff">${lt.totalCombos.toLocaleString()}</strong></div>
        <div class="dossier-stat-cell"><span>BEST CRIT</span><strong style="color:#fde047">${Math.round(lt.allTimeHighestCrit).toLocaleString()}</strong></div>
        <div class="dossier-stat-cell"><span>CORES EARNED</span><strong>⚡ ${lt.totalSynthCores.toLocaleString()}</strong></div>
      </div>
    `;
    dossierBody.appendChild(ltSec);

    // 6 Runner Cards with Heat Clear Crowns
    const runSec = document.createElement('div');
    runSec.className = 'dossier-section';
    runSec.innerHTML = `
      <div class="dossier-section-title">RUNNER RECORDS</div>
      <div class="career-runners-grid">
        ${STARTING_RUNNERS.map((r) => {
          const rec = careerHistory.runners[r.id];
          const hasWin = (rec?.wins ?? 0) > 0 || garageProfile.runnerAct3Victories.includes(r.id);
          return `
            <div class="career-runner-mini" style="border-left-color:${escapeHtml(r.color)}">
              <strong style="color:${escapeHtml(r.color)}">${escapeHtml(r.name)}</strong>
              <span>${rec?.runs ?? 0} runs · ${rec?.wins ?? 0} wins</span>
              <span style="color:${hasWin ? '#fde047' : '#94a3b8'}">${hasWin ? `👑 H${rec?.highestHeatCleared ?? 0}` : 'NO CLEAR'} · A${rec?.bestAct ?? 0}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
    dossierBody.appendChild(runSec);

    dossierBody.insertAdjacentHTML(
      'beforeend',
      renderUsageBarsHtml('FAVORITE ARCHETYPES', lt.byArchetype, (k) => k.replace(/_/g, ' ').toUpperCase())
    );
    dossierBody.insertAdjacentHTML(
      'beforeend',
      renderUsageBarsHtml('FAVORITE MAKERS', lt.byManufacturer, (k) => MANUFACTURER_TABLE[k as Weapon['manufacturer']]?.code ?? k.toUpperCase())
    );
    dossierBody.insertAdjacentHTML(
      'beforeend',
      renderUsageBarsHtml('FAVORITE ELEMENTS', lt.byElement, (k) => (k === 'kinetic' ? 'KINETIC' : ELEMENT_META[k as ElementId]?.shortLabel ?? k.toUpperCase()))
    );

    const makeCodexCat = (label: string, allItems: Array<{ id: string; name: string }>, foundIds: string[]) => {
      const set = new Set(foundIds);
      const count = allItems.filter((i) => set.has(i.id)).length;
      return `
        <div class="codex-category">
          <div class="codex-cat-head"><span>${escapeHtml(label)}</span><span>${count}/${allItems.length}</span></div>
          <div class="codex-grid">
            ${allItems
              .map((i) =>
                set.has(i.id)
                  ? `<span class="codex-pill">${escapeHtml(i.name)}</span>`
                  : `<span class="codex-pill is-locked">???</span>`
              )
              .join('')}
          </div>
        </div>
      `;
    };

    const codexSec = document.createElement('div');
    codexSec.className = 'dossier-section';
    codexSec.innerHTML = `
      <div class="dossier-section-title"><span>FIELD CODEX</span><strong style="color:#4ade80">${totalFound}/${totalPossible} (${pct}%)</strong></div>
      ${makeCodexCat('WEAPONS', Object.entries(WEAPON_ARCHETYPES).map(([id, w]) => ({ id, name: w.shortName })), codex.weapons)}
      ${makeCodexCat('MANUFACTURERS', Object.entries(MANUFACTURER_TABLE).map(([id, m]) => ({ id, name: m.name })), codex.manufacturers)}
      ${makeCodexCat('ELEMENTS', ELEMENT_IDS.map((id) => ({ id, name: `${ELEMENT_META[id].icon} ${ELEMENT_META[id].shortLabel}` })), codex.elements)}
      ${makeCodexCat('COMBOS', Object.entries(COMBO_CONFIG).map(([id, c]) => ({ id, name: c.label })), codex.combos)}
      ${makeCodexCat('GLITCH QUIRKS', GLITCH_QUIRK_IDS.map((id) => ({ id, name: GLITCH_QUIRKS[id].name })), codex.quirks)}
      ${makeCodexCat('PASSIVE AUGMENTS', PASSIVE_AUGMENTS.map((a) => ({ id: a.id, name: a.title })), codex.augments)}
      ${makeCodexCat('GLITCHED AUGMENTS', GLITCH_AUGMENTS.map((a) => ({ id: a.id, name: a.title })), codex.glitchedAugments)}
      ${makeCodexCat('BOSS RELICS', BOSS_RELICS.map((r) => ({ id: r.id, name: r.title })), codex.relics)}
      ${makeCodexCat('ACT BOSSES', [{ id: 'war_rig', name: 'War-Rig Mk-IV' }, { id: 'aegis_carrier', name: 'Aegis Carrier' }, { id: 'helios_zero', name: 'HELIOS-ZERO' }], codex.bosses)}
    `;
    dossierBody.appendChild(codexSec);
  }

  function renderDossier(): void {
    Array.from(overlayDossier.querySelectorAll<HTMLButtonElement>('[data-dossier-tab]')).forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.dossierTab === activeDossierTab);
    });
    dossierBody.innerHTML = '';
    if (activeDossierTab === 'build') renderDossierBuildTab();
    else if (activeDossierTab === 'history') renderDossierHistoryTab();
    else renderDossierCareerTab();
  }

  function openDossier(
    tab: 'build' | 'history' | 'career',
    returnTo: typeof dossierReturnTo,
    snapshot: RunSnapshot | null = null
  ): void {
    setDebugOpen(false);
    dossierReturnTo = returnTo;
    activeDossierTab = tab;
    dossierSnapshot = snapshot;
    if (returnTo === 'live' && engine.state === 'playing') {
      engine.setPaused(true);
      dossierPausedByOpen = true;
    } else {
      dossierPausedByOpen = false;
    }
    hideAllOverlays();
    renderDossier();
    overlayDossier.classList.remove('hidden');
  }

  function closeDossier(): void {
    overlayDossier.classList.add('hidden');
    dossierSnapshot = null;
    if (dossierReturnTo === 'title') {
      overlayStart.classList.remove('hidden');
    } else if (dossierReturnTo === 'map') {
      overlayMap.classList.remove('hidden');
    } else if (dossierReturnTo === 'pause') {
      overlayPause.classList.remove('hidden');
    } else if (dossierReturnTo === 'summary') {
      overlaySummary.classList.remove('hidden');
    } else if (dossierReturnTo === 'garage') {
      renderGarage();
      overlayGarage.classList.remove('hidden');
    } else if (dossierReturnTo === 'live') {
      if (dossierPausedByOpen && engine.state === 'paused') {
        engine.setPaused(false);
      }
      dossierPausedByOpen = false;
    }
  }

  function refreshResumeButton(): void {
    const saved = loadCampaignRun();
    if (!saved || !saved.map || saved.status !== 'active') {
      btnResumeRun.classList.add('hidden');
      return;
    }
    const clearedCount = saved.map.visitedPath.length;
    resumeRunMeta.textContent = `ACT ${saved.sector} · DEPTH ${clearedCount}/${saved.map.totalRows} · ${saved.weapon.shortName.toUpperCase()}`;
    btnResumeRun.classList.remove('hidden');
  }

  function hideAllOverlays(): void {
    overlayStart.classList.add('hidden');
    overlayMap.classList.add('hidden');
    overlayChopShop.classList.add('hidden');
    overlayServiceBay.classList.add('hidden');
    overlayGlitchSignal.classList.add('hidden');
    overlayNodeClear.classList.add('hidden');
    overlayBossClear.classList.add('hidden');
    overlayCampaignVictory.classList.add('hidden');
    overlayDraft.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayGarage.classList.add('hidden');
    overlayDossier.classList.add('hidden');
    overlaySettings.classList.add('hidden');
    overlaySummary.classList.add('hidden');
  }

  function renderMapLoadoutBar(campaign: CampaignRunState): void {
    const hpPct =
      campaign.heroMaxHp > 0
        ? Math.max(0, Math.min(100, (campaign.heroHp / campaign.heroMaxHp) * 100))
        : 0;
    mapHpFill.style.width = `${hpPct.toFixed(1)}%`;
    mapHpVal.textContent = `${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)}`;
    mapBaseVal.textContent = `x${campaign.baseStartingTroopers}`;
    mapScrapVal.textContent = Math.floor(campaign.runScrap).toLocaleString();

    const meta = RARITY_TABLE[campaign.weapon.rarity];
    mapWeaponChip.style.borderColor = meta.bgTint;
    mapWeaponChip.style.borderLeftColor = meta.color;
    mapWeaponTags.innerHTML = `${renderMakerPillHtml(campaign.weapon.manufacturer, true)}${renderElementPillHtml(campaign.weapon.element, true)}`;
    mapWeaponName.textContent = `LV.${campaign.weapon.level} ${campaign.weapon.name}`;
    mapWeaponName.style.color = meta.color;
    mapWeaponDps.textContent = `${Math.round(campaign.weapon.dps)} DPS`;

    const slotEntries: Array<{ tag: string; filled: boolean; color?: string; label?: string }> = [];
    const wmLeft = campaign.wingmen.find((w) => w.side === 'left') ?? campaign.wingmen[0];
    const wmRight =
      campaign.wingmen.find((w) => w.side === 'right' && w !== wmLeft) ??
      campaign.wingmen.find((w) => w !== wmLeft);
    const d0 = campaign.drones[0];
    const d1 = campaign.drones[1];

    slotEntries.push(
      wmLeft
        ? {
            tag: 'WL',
            filled: true,
            color:
              wmLeft.level === 3
                ? WINGMAN_CONFIGS[wmLeft.id].overdriveColor
                : WINGMAN_CONFIGS[wmLeft.id].color,
            label: `L${wmLeft.level}`,
          }
        : { tag: 'WL', filled: false }
    );
    slotEntries.push(
      wmRight
        ? {
            tag: 'WR',
            filled: true,
            color:
              wmRight.level === 3
                ? WINGMAN_CONFIGS[wmRight.id].overdriveColor
                : WINGMAN_CONFIGS[wmRight.id].color,
            label: `L${wmRight.level}`,
          }
        : { tag: 'WR', filled: false }
    );
    slotEntries.push(
      d0
        ? {
            tag: 'D1',
            filled: true,
            color:
              d0.level === 3
                ? DRONE_CONFIGS[d0.id].overdriveColor
                : DRONE_CONFIGS[d0.id].color,
            label: `L${d0.level}`,
          }
        : { tag: 'D1', filled: false }
    );
    slotEntries.push(
      d1
        ? {
            tag: 'D2',
            filled: true,
            color:
              d1.level === 3
                ? DRONE_CONFIGS[d1.id].overdriveColor
                : DRONE_CONFIGS[d1.id].color,
            label: `L${d1.level}`,
          }
        : { tag: 'D2', filled: false }
    );

    mapSlotsMini.innerHTML = slotEntries
      .map((s) =>
        s.filled
          ? `<div class="map-mini-slot is-filled" style="border-color:${escapeHtml(s.color ?? '#22d3ee')};color:${escapeHtml(s.color ?? '#22d3ee')}">${escapeHtml(s.label ?? s.tag)}</div>`
          : `<div class="map-mini-slot">${escapeHtml(s.tag)}</div>`
      )
      .join('');
  }

  function updateMapPreviewBar(
    map: NonNullable<CampaignRunState['map']>,
    selectable: Set<string>
  ): void {
    const focusId = inspectedMapNodeId ?? selectedMapNodeId;
    const node = focusId ? getMapNode(map, focusId) : undefined;
    if (!node) return;
    const meta = MAP_NODE_META[node.type];
    const actInfo = getActConfig(activeCampaign?.sector ?? 1);
    const isSelectable = selectable.has(node.id);
    const isInspectingLocked = inspectedMapNodeId !== null && !isSelectable;

    mapPreviewIcon.textContent = meta.icon;
    mapPreviewIcon.style.setProperty('--preview-color', meta.color);
    mapPreviewIcon.style.borderColor = meta.color;
    mapPreviewIcon.style.color = meta.color;
    mapPreviewTitle.textContent =
      node.type === 'boss_interchange'
        ? `${actInfo.config.bossName} · FINALE`
        : `${meta.label.toUpperCase()} · D${node.row}`;
    mapPreviewSub.textContent =
      node.type === 'boss_interchange'
        ? `${actInfo.config.bossSubtitle} · Lv.${getEnemyLevel(node.row, activeCampaign?.sector ?? 1, 'boss_interchange')}`
        : meta.isCombat
          ? `${meta.subtitle} · Hostiles Lv.${getEnemyLevel(node.row, activeCampaign?.sector ?? 1, node.type as CombatNodeKind)}`
          : meta.subtitle;

    if (isInspectingLocked) {
      mapPreviewTag.textContent = node.cleared ? 'CLEARED' : 'FUTURE STOP';
      mapPreviewTag.classList.add('is-future');
      btnMapLaunch.textContent = 'NEXT EXIT';
      btnMapLaunch.classList.add('is-back');
    } else {
      mapPreviewTag.textContent = 'NEXT EXIT';
      mapPreviewTag.classList.remove('is-future');
      btnMapLaunch.textContent = meta.isCombat ? 'DRIVE →' : 'ENTER →';
      btnMapLaunch.classList.remove('is-back');
    }
  }

  function renderRouteMap(): void {
    const campaign = activeCampaign;
    if (!campaign || !campaign.map) return;
    const map = campaign.map;
    const actInfo = getActConfig(campaign.sector);
    overlayMap.dataset.act = String(actInfo.biomeAct);
    overlayMap.dataset.endless = String(actInfo.isEndless);

    const boardHeight = 780;
    const topPad = 60;
    const bottomPad = 60;
    const svgW = 380;
    const rowY = (row: number): number => {
      const t = (row - 1) / Math.max(1, map.totalRows - 1);
      return boardHeight - bottomPad - t * (boardHeight - topPad - bottomPad);
    };

    const selectable = getSelectableNodeIds(map);
    const reachable = getReachableNodeIds(map);
    const selectableNodes = map.nodes.filter((n) => selectable.has(n.id));
    if (!selectedMapNodeId || !selectable.has(selectedMapNodeId)) {
      const midIdx = Math.floor(selectableNodes.length / 2);
      selectedMapNodeId = selectableNodes[midIdx]?.id ?? null;
      inspectedMapNodeId = null;
    }

    const byId = new Map<string, MapNode>(map.nodes.map((n) => [n.id, n]));
    const visitedPairs = new Set<string>();
    for (let i = 0; i < map.visitedPath.length - 1; i++) {
      visitedPairs.add(`${map.visitedPath[i]}->${map.visitedPath[i + 1]}`);
    }

    mapSectorLabel.textContent = actInfo.isEndless
      ? `ENDLESS ACT ${actInfo.act} // ${actInfo.config.name.toUpperCase()}`
      : `ACT ${actInfo.act} // ${actInfo.config.name.toUpperCase()}`;
    const clearedCount = map.visitedPath.length;
    mapProgressLabel.textContent =
      clearedCount === 0
        ? `TAP ENTRY ON-RAMP · 0/${map.totalRows} CLEARED`
        : `CHOOSE YOUR NEXT EXIT · ${clearedCount}/${map.totalRows} CLEARED`;

    // Render dual-layer SVG highway edges (asphalt road casings underneath glowing neon lanes)
    mapEdgesSvg.setAttribute('viewBox', `0 0 ${svgW} ${boardHeight}`);
    mapEdgesSvg.setAttribute('preserveAspectRatio', 'none');
    const roadPaths: string[] = [];
    const lanePaths: string[] = [];
    for (const node of map.nodes) {
      const x1 = node.lanePos * svgW;
      const y1 = rowY(node.row);
      for (const nextId of node.nextIds) {
        const target = byId.get(nextId);
        if (!target) continue;
        const x2 = target.lanePos * svgW;
        const y2 = rowY(target.row);
        const midY = (y1 + y2) / 2;
        const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;

        const isVisited = visitedPairs.has(`${node.id}->${nextId}`);
        const isSelectedRoute =
          node.id === map.currentNodeId && target.id === selectedMapNodeId && selectable.has(nextId);
        const isSelectable =
          node.id === map.currentNodeId && selectable.has(nextId) && !isSelectedRoute;
        const isReachableEdge = reachable.has(node.id) && reachable.has(target.id);

        const roadCls =
          isVisited || isSelectedRoute || isSelectable || isReachableEdge
            ? 'map-edge-road'
            : 'map-edge-road is-unreachable';
        roadPaths.push(`<path class="${roadCls}" d="${d}" />`);

        const cls = isVisited
          ? 'map-edge is-visited'
          : isSelectedRoute
            ? 'map-edge is-selected-route'
            : isSelectable
              ? 'map-edge is-selectable'
              : isReachableEdge
                ? 'map-edge is-reachable'
                : 'map-edge is-unreachable';
        lanePaths.push(`<path class="${cls}" d="${d}" />`);
      }
    }
    mapEdgesSvg.innerHTML = roadPaths.join('') + lanePaths.join('');

    // Render milepost ticks
    const currentNode = map.currentNodeId ? byId.get(map.currentNodeId) : undefined;
    const activeRow = currentNode?.row ?? 1;
    const ticks: string[] = [];
    for (let r = 1; r <= map.totalRows; r++) {
      const label = r === map.totalRows ? 'BOSS' : `MI ${String(r).padStart(2, '0')}`;
      const cls = r === activeRow ? 'map-row-tick is-current-row' : 'map-row-tick';
      ticks.push(`<div class="${cls}" style="top:${rowY(r).toFixed(1)}px">${label}</div>`);
    }
    mapRowsGutter.innerHTML = ticks.join('');

    // Render interactive map node tiles
    mapNodesLayer.innerHTML = '';
    for (const node of map.nodes) {
      const meta = MAP_NODE_META[node.type];
      const isSelectable = selectable.has(node.id);
      const isCurrent = node.id === map.currentNodeId;
      const isCleared = node.cleared;
      const isReachable = reachable.has(node.id);
      const isSelected = node.id === selectedMapNodeId && inspectedMapNodeId === null;
      const isInspected = node.id === inspectedMapNodeId;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'map-node';
      if (node.type === 'boss_interchange') btn.classList.add('is-boss');
      if (node.type === 'glitch_signal') btn.classList.add('is-event');
      if (isCurrent) btn.classList.add('is-current');
      else if (isCleared) btn.classList.add('is-cleared');
      else if (isSelectable) btn.classList.add('is-selectable');
      else if (isReachable) btn.classList.add('is-locked');
      else btn.classList.add('is-unreachable');
      if (isSelected) btn.classList.add('is-selected');
      if (isInspected) btn.classList.add('is-inspected');

      btn.style.left = `${(node.lanePos * 100).toFixed(2)}%`;
      btn.style.top = `${rowY(node.row).toFixed(1)}px`;
      btn.style.setProperty('--node-color', meta.color);
      btn.style.setProperty('--node-glow', meta.glow);
      btn.setAttribute('aria-label', `${meta.label} (Depth ${node.row})`);

      const youHtml = isCurrent ? '<span class="map-you-badge">▲ YOU</span>' : '';
      btn.innerHTML = `${youHtml}<span class="map-node-icon">${meta.icon}</span><span class="map-node-tag">${escapeHtml(isCleared && !isCurrent ? 'DONE' : meta.shortLabel)}</span>`;

      btn.addEventListener('click', () => {
        if (isSelectable) {
          if (node.id === selectedMapNodeId && !inspectedMapNodeId) {
            launchMapNode(node);
            return;
          }
          selectedMapNodeId = node.id;
          inspectedMapNodeId = null;
          engine.audio.playHit(0);
          renderRouteMap();
          return;
        }
        inspectedMapNodeId = node.id;
        renderRouteMap();
      });
      mapNodesLayer.appendChild(btn);
    }

    updateMapPreviewBar(map, selectable);
    renderMapLoadoutBar(campaign);

    // Scroll active choice row cleanly into view only when opening or jumping back
    const focusNode = map.nodes.find((n) => n.id === (inspectedMapNodeId ?? selectedMapNodeId));
    if (focusNode && inspectedMapNodeId === null) {
      window.requestAnimationFrame(() => {
        const y = rowY(focusNode.row);
        mapViewport.scrollTop = Math.max(0, y - mapViewport.clientHeight * 0.56);
      });
    }
  }

  function openRouteMap(): void {
    if (!activeCampaign || !activeCampaign.map) return;
    setDebugOpen(false);
    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');
    const heat = activeCampaign.heatLevel ?? 0;
    mapHeatBadge.textContent = `H${heat}`;
    mapHeatBadge.style.color = getHeatBadgeColor(heat);
    mapHeatBadge.classList.toggle('hidden', heat <= 0);
    engine.returnToMenu('map');
    overlayMap.classList.remove('hidden');
    renderRouteMap();
  }

  function launchMapNode(node: MapNode): void {
    if (!activeCampaign) return;
    engine.audio.unlock();
    pendingNodeId = node.id;
    activeCampaign.depth = node.row;
    const meta = MAP_NODE_META[node.type];

    if (meta.isCombat) {
      lastWeaponAffixKey = '';
      lastSlotsKey = '';
      setDebugOpen(false);
      hideAllOverlays();
      hudTop.classList.remove('hidden');
      hudBottom.classList.remove('hidden');
      lastTrooperCount = activeCampaign.baseStartingTroopers;
      lastVeteranCount = 0;
      squadChip.classList.remove('is-gain', 'is-vet-burst');
      engine.startCombatNode(activeCampaign, {
        nodeKind: node.type as CombatNodeKind,
        depth: node.row,
        sector: activeCampaign.sector,
      });
      return;
    }

    if (node.type === 'chop_shop') {
      openChopShop();
    } else if (node.type === 'service_bay') {
      openServiceBay(node.row);
    } else {
      openGlitchSignal(node.row);
    }
  }

  function completeNonCombatStop(): void {
    if (activeCampaign && activeCampaign.map && pendingNodeId) {
      const node = getMapNode(activeCampaign.map, pendingNodeId);
      markMapNodeCleared(activeCampaign.map, pendingNodeId);
      activeCampaign.depth = Math.min(
        activeCampaign.map.totalRows,
        (node?.row ?? activeCampaign.depth) + 1
      );
      activeCampaign.totals.nodesCleared += 1;
      pendingNodeId = null;
      saveCampaignRun(activeCampaign);
      refreshResumeButton();
    }
    openRouteMap();
  }

  function renderChopShop(): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    const heat = campaign.heatLevel ?? 0;
    shopScrapVal.textContent = Math.floor(campaign.runScrap).toLocaleString();
    shopLoadoutMini.textContent = `HP ${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)} · BASE x${campaign.baseStartingTroopers} · LV.${campaign.weapon.level} ${campaign.weapon.shortName} ${Math.round(campaign.weapon.dps)} DPS`;

    const hasChip = campaign.rerollCharges > 0;
    const rerollCost = hasChip ? 0 : getShopRerollCost(shopPaidRerollsThisVisit, heat);
    btnShopReroll.textContent = hasChip
      ? `REROLL (CHIP ×${campaign.rerollCharges})`
      : `REROLL (⚙ ${rerollCost})`;
    btnShopReroll.disabled = !hasChip && campaign.runScrap < rerollCost;

    shopItems.innerHTML = '';
    for (const offer of currentShopOffers) {
      const meta = RARITY_TABLE[offer.rarity];
      const affordable = campaign.runScrap >= offer.cost;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `shop-item-card${offer.sold ? ' is-sold' : ''}${offer.isBlackMarket ? ' is-black-market' : offer.rarity === 'glitched' ? ' is-glitched' : ''}`;
      btn.disabled = offer.sold || !affordable;
      btn.style.borderLeftColor = offer.isBlackMarket ? '#ff1e56' : meta.color;
      btn.style.borderColor = offer.sold ? 'rgba(148,163,255,0.2)' : offer.isBlackMarket ? '#ff1e56' : meta.bgTint;
      const tagsHtml = buildOptionMetaTagsHtml(
        offer.kind,
        offer.weapon,
        offer.wingmanId,
        offer.droneId,
        campaign.weapon.element
      );
      const statsHtml = offer.stats
        .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
        .join('');
      const costLabel = offer.sold
        ? 'SOLD'
        : offer.cost === 0
          ? 'FREE (CROWN)'
          : `⚙ ${offer.cost}`;
      btn.innerHTML = `
        <div class="shop-item-top">
          <div class="draft-opt-head-left">
            <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">${escapeHtml(offer.badge)}</span>
            ${tagsHtml}
          </div>
          <span class="shop-item-cost">${escapeHtml(costLabel)}</span>
        </div>
        <div class="draft-opt-title" style="color:${escapeHtml(meta.color)}">${escapeHtml(offer.title)}</div>
        <div class="draft-opt-sub">${escapeHtml(offer.subtitle)}</div>
        <div class="draft-opt-stats">${statsHtml}</div>
      `;
      btn.addEventListener('click', () => {
        if (!activeCampaign || offer.sold || activeCampaign.runScrap < offer.cost) return;
        activeCampaign.runScrap -= offer.cost;
        activeCampaign.totals.scrapSpentAtShop =
          (activeCampaign.totals.scrapSpentAtShop ?? 0) + offer.cost;
        offer.sold = true;
        if (offer.kind === 'weapon' && offer.weapon) {
          applyDraftOptionToCampaign(activeCampaign, {
            id: offer.id,
            kind: 'weapon',
            title: offer.title,
            subtitle: offer.subtitle,
            rarity: offer.rarity,
            badge: offer.badge,
            stats: offer.stats,
            weapon: offer.weapon,
          });
        } else if (offer.kind === 'wingman' && offer.wingmanId) {
          applyDraftOptionToCampaign(activeCampaign, {
            id: offer.id,
            kind: 'wingman',
            title: offer.title,
            subtitle: offer.subtitle,
            rarity: offer.rarity,
            badge: offer.badge,
            stats: offer.stats,
            wingmanId: offer.wingmanId,
          });
        } else if (offer.kind === 'drone' && offer.droneId) {
          applyDraftOptionToCampaign(activeCampaign, {
            id: offer.id,
            kind: 'drone',
            title: offer.title,
            subtitle: offer.subtitle,
            rarity: offer.rarity,
            badge: offer.badge,
            stats: offer.stats,
            droneId: offer.droneId,
          });
        } else if (offer.kind === 'augment' && offer.augmentId) {
          applyDraftOptionToCampaign(activeCampaign, {
            id: offer.id,
            kind: 'augment',
            title: offer.title,
            subtitle: offer.subtitle,
            rarity: offer.rarity,
            badge: offer.badge,
            stats: offer.stats,
            augmentId: offer.augmentId,
          });
        }
        syncCodexSafe(activeCampaign);
        saveCampaignRun(activeCampaign);
        runContractCheck(activeCampaign);
        engine.audio.playLootPickup(offer.rarity);
        showToast(`BOUGHT: ${offer.title.toUpperCase()}`, meta.color);
        renderChopShop();
      });
      shopItems.appendChild(btn);
    }

    // Fixed utility services (Heat H2 scaled!)
    const nodeWeaponLv = getBaseNodeWeaponLevel(campaign.depth, campaign.sector);
    const levelSyncCost = getWeaponLevelSyncCost(campaign.weapon.level, nodeWeaponLv, heat);
    const canSyncLevel = campaign.weapon.level < nodeWeaponLv && campaign.runScrap >= levelSyncCost;
    const rerollAffixCost = getShopPrice(SHOP_CONFIG.affixRerollCost, heat);
    const repairCost = getShopPrice(SHOP_CONFIG.emergencyRepairCost, heat);
    const infusionCost = getShopPrice(SHOP_CONFIG.elementInfusionCost, heat);
    const healAmt = Math.round(campaign.heroMaxHp * SHOP_CONFIG.emergencyRepairPct);
    const canRerollAffix = campaign.weapon.affixes.length > 0 && campaign.runScrap >= rerollAffixCost;
    const canRepair = campaign.heroHp < campaign.heroMaxHp && campaign.runScrap >= repairCost;
    const infuserUnlocked = (garageProfile.upgrades.elemental_infuser ?? 0) > 0 || devUnlockAllGear;

    shopUtils.innerHTML = '';
    const utils: Array<{ label: string; costText: string; disabled: boolean; onClick: () => void }> = [
      {
        label: 'AFFIX REROLL',
        costText: campaign.weapon.affixes.length > 0 ? `⚙ ${rerollAffixCost}` : '0 AFFIX',
        disabled: !canRerollAffix,
        onClick: () => {
          if (!activeCampaign || activeCampaign.runScrap < rerollAffixCost) return;
          activeCampaign.runScrap -= rerollAffixCost;
          activeCampaign.totals.scrapSpentAtShop =
            (activeCampaign.totals.scrapSpentAtShop ?? 0) + rerollAffixCost;
          activeCampaign.weapon = rerollWeaponAffixes(activeCampaign.weapon);
          saveCampaignRun(activeCampaign);
          runContractCheck(activeCampaign);
          engine.audio.playLootPickup(activeCampaign.weapon.rarity);
          showToast(`REROLLED: ${activeCampaign.weapon.dps} DPS`, RARITY_TABLE[activeCampaign.weapon.rarity].color);
          renderChopShop();
        },
      },
      {
        label: campaign.weapon.level < nodeWeaponLv ? `SYNC → LV.${nodeWeaponLv}` : `LV.${campaign.weapon.level} SYNCED`,
        costText: campaign.weapon.level < nodeWeaponLv ? `⚙ ${levelSyncCost}` : 'MAX TIER',
        disabled: !canSyncLevel,
        onClick: () => {
          if (!activeCampaign || activeCampaign.runScrap < levelSyncCost) return;
          if (activeCampaign.weapon.level >= nodeWeaponLv) return;
          activeCampaign.runScrap -= levelSyncCost;
          activeCampaign.totals.scrapSpentAtShop =
            (activeCampaign.totals.scrapSpentAtShop ?? 0) + levelSyncCost;
          activeCampaign.weapon = syncWeaponToLevel(activeCampaign.weapon, nodeWeaponLv);
          saveCampaignRun(activeCampaign);
          runContractCheck(activeCampaign);
          engine.audio.playLootPickup(activeCampaign.weapon.rarity);
          showToast(`SYNCED TO LV.${nodeWeaponLv} (${activeCampaign.weapon.dps} DPS)`, '#38bdf8');
          renderChopShop();
        },
      },
      {
        label: `REPAIR +${healAmt}`,
        costText: campaign.heroHp >= campaign.heroMaxHp ? 'FULL HP' : `⚙ ${repairCost}`,
        disabled: !canRepair,
        onClick: () => {
          if (!activeCampaign || activeCampaign.runScrap < repairCost) return;
          activeCampaign.runScrap -= repairCost;
          activeCampaign.totals.scrapSpentAtShop =
            (activeCampaign.totals.scrapSpentAtShop ?? 0) + repairCost;
          activeCampaign.heroHp = Math.min(activeCampaign.heroMaxHp, activeCampaign.heroHp + healAmt);
          saveCampaignRun(activeCampaign);
          runContractCheck(activeCampaign);
          engine.audio.playLootPickup('uncommon');
          showToast(`REPAIRED +${healAmt} HERO HP`, '#22c55e');
          renderChopShop();
        },
      },
    ];
    for (const u of utils) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shop-util-btn';
      btn.disabled = u.disabled;
      btn.innerHTML = `<strong>${escapeHtml(u.label)}</strong><span>${escapeHtml(u.costText)}</span>`;
      btn.addEventListener('click', u.onClick);
      shopUtils.appendChild(btn);
    }

    if (infuserUnlocked) {
      const infBox = document.createElement('div');
      infBox.className = 'shop-infusion-box';
      infBox.innerHTML = `
        <div class="elem-picker-head">
          <span>ELEMENTAL INFUSION</span>
          <span style="color:#fb923c">⚙ ${infusionCost}</span>
        </div>
        <div class="elem-picker-row">
          ${ELEMENT_IDS.map((el) => {
            const em = ELEMENT_META[el];
            const isCurr = campaign.weapon.element === el;
            const dis = campaign.runScrap < infusionCost || isCurr;
            return `<button type="button" class="elem-pick-btn" data-shop-infuse="${el}" style="border-color:${escapeHtml(em.color)}88;color:${escapeHtml(em.color)}"${dis ? ' disabled' : ''}>${em.icon} ${escapeHtml(em.shortLabel)}</button>`;
          }).join('')}
        </div>
      `;
      Array.from(infBox.querySelectorAll<HTMLButtonElement>('[data-shop-infuse]')).forEach((btn) => {
        btn.addEventListener('click', () => {
          const el = btn.dataset.shopInfuse as ElementId | undefined;
          if (!el || !activeCampaign || activeCampaign.runScrap < infusionCost) return;
          activeCampaign.runScrap -= infusionCost;
          activeCampaign.totals.scrapSpentAtShop =
            (activeCampaign.totals.scrapSpentAtShop ?? 0) + infusionCost;
          activeCampaign.weapon = infuseWeaponElement(activeCampaign.weapon, el);
          syncCodexSafe(activeCampaign);
          saveCampaignRun(activeCampaign);
          runContractCheck(activeCampaign);
          engine.audio.playLootPickup('rare');
          showToast(`INFUSED: ${ELEMENT_META[el].icon} ${ELEMENT_META[el].label}`, ELEMENT_META[el].color);
          renderChopShop();
        });
      });
      shopUtils.appendChild(infBox);
    }
  }

  function openChopShop(): void {
    if (!activeCampaign) return;
    shopPaidRerollsThisVisit = 0;
    currentShopOffers = generateChopShopInventory(
      activeCampaign,
      garageProfile.upgrades.shop_extra_slot ?? 0,
      {
        blackMarketUnlocked:
          (garageProfile.upgrades.black_market_pass ?? 0) > 0 || devUnlockAllGear,
      }
    );
    hideAllOverlays();
    renderChopShop();
    overlayChopShop.classList.remove('hidden');
  }

  function openServiceBay(depthRow: number): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    hideAllOverlays();
    const nodeWeaponLv = getBaseNodeWeaponLevel(depthRow, campaign.sector);
    bayKicker.textContent = `DEPTH ${depthRow}/${campaign.map?.totalRows ?? 8} · EXCLUSIVE SERVICE BAY`;
    bayChoices.innerHTML = '';

    const heatRepairScale = getHeatEffects(campaign.heatLevel ?? 0).serviceBayRepairPct;
    const overhaulHealPct = Math.max(0.65, Math.min(1.0, heatRepairScale * 2.1));
    const nextMaxHp = Math.round(campaign.heroMaxHp + 25);
    const nextMaxShield = Math.round(campaign.heroMaxShield + 20);
    const heal = Math.round(nextMaxHp * overhaulHealPct);

    const makeBtn = (
      title: string,
      tag: string,
      tone: 'safe' | 'risky' | 'cost',
      sub: string,
      color: string,
      onClick: () => void
    ) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bay-choice-btn';
      btn.style.borderLeftColor = color;
      btn.innerHTML = `
        <div class="bay-choice-head">
          <span class="bay-choice-title" style="color:${escapeHtml(color)}">${escapeHtml(title)}</span>
          <span class="bay-choice-tag tone-${tone}">${escapeHtml(tag)}</span>
        </div>
        <div class="bay-choice-sub">${escapeHtml(sub)}</div>
      `;
      btn.addEventListener('click', onClick);
      bayChoices.appendChild(btn);
    };

    // 1. Exclusive Full Chassis Overhaul (Max HP + Max Shield + Full/Major Repair)
    makeBtn(
      'Full Chassis Overhaul',
      `+25 MAX HP · +20 SHD`,
      'safe',
      `Permanently reinforce hull (+25 Max HP, +20 Max Shield) and restore ${Math.round(overhaulHealPct * 100)}% HP (+${heal} HP).`,
      '#22c55e',
      () => {
        if (!activeCampaign) return;
        activeCampaign.heroMaxHp = nextMaxHp;
        activeCampaign.mods.heroMaxHp = nextMaxHp;
        activeCampaign.heroMaxShield = nextMaxShield;
        activeCampaign.mods.heroMaxShield = nextMaxShield;
        activeCampaign.heroHp = Math.min(nextMaxHp, activeCampaign.heroHp + heal);
        engine.audio.playLootPickup('epic');
        showToast(`CHASSIS OVERHAUL: +25 MAX HP / +20 SHD`, '#22c55e');
        completeNonCombatStop();
      }
    );

    // 2. Exclusive Masterwork Weapon Forge (+1 Rarity Tier AND Level jump above node tier)
    const wMeta = RARITY_TABLE[campaign.weapon.rarity];
    const targetForgeLv = Math.max(campaign.weapon.level + 2, nodeWeaponLv + 1);
    const isTopRarity = campaign.weapon.rarity === 'legendary' || campaign.weapon.rarity === 'glitched';
    const wUpgradeLabel = isTopRarity
      ? `LV.${targetForgeLv} · +12% DMG`
      : `+1 RARITY · LV.${targetForgeLv}`;
    makeBtn(
      `Masterwork Forge: LV.${campaign.weapon.level} ${campaign.weapon.shortName}`,
      wUpgradeLabel,
      'cost',
      isTopRarity
        ? `Overclock your ${wMeta.label} gun to LV.${targetForgeLv} with +12% DMG & +6% Fire Rate.`
        : `Promote equipped ${wMeta.label} ${campaign.weapon.shortName} up +1 Rarity Tier and jump to LV.${targetForgeLv} (node tier +1).`,
      wMeta.color,
      () => {
        if (!activeCampaign) return;
        const { weapon, summary } = tuneUpWeapon(activeCampaign.weapon, nodeWeaponLv);
        activeCampaign.weapon = weapon;
        syncCodexSafe(activeCampaign);
        engine.audio.playLootPickup(weapon.rarity);
        showToast(`MASTERWORK FORGE: ${summary}`, RARITY_TABLE[weapon.rarity].color);
        completeNonCombatStop();
      }
    );

    // 3. Exclusive Squad Barracks Expansion (+3 Base Troopers + +12% Squad ROF — not sold in Chop Shop!)
    makeBtn(
      'Squad Barracks Expansion',
      '+3 BASE PACK · +12% ROF',
      'safe',
      `Service Bay exclusive: permanently expand Base Starting Troopers from x${campaign.baseStartingTroopers} to x${campaign.baseStartingTroopers + 3} and boost Squad ROF +12%.`,
      '#22d3ee',
      () => {
        if (!activeCampaign) return;
        activeCampaign.baseStartingTroopers += 3;
        activeCampaign.mods.squadFireRateMult = Number(
          (activeCampaign.mods.squadFireRateMult + 0.12).toFixed(2)
        );
        engine.audio.playLootPickup('epic');
        showToast(`BARRACKS: x${activeCampaign.baseStartingTroopers} BASE · +12% SQUAD ROF`, '#22d3ee');
        completeNonCombatStop();
      }
    );

    // 4. Exclusive Tactical Core Overclock (Upgrade ALL Wingmen & Drones +1 Lv at once, or +18% DMG / +10% CRIT)
    const upgradeableWingmen = campaign.wingmen.filter((w) => w.level < 3);
    const upgradeableDrones = campaign.drones.filter((d) => d.level < 3);
    const totalUpgradeable = upgradeableWingmen.length + upgradeableDrones.length;
    if (totalUpgradeable > 0) {
      const names = [
        ...upgradeableWingmen.map((w) => WINGMAN_CONFIGS[w.id].shortName),
        ...upgradeableDrones.map((d) => DRONE_CONFIGS[d.id].shortName),
      ].join(', ');
      makeBtn(
        'Tactical Core Overclock',
        `+1 LV ALL (${totalUpgradeable})`,
        'cost',
        `Simultaneously upgrade every active Wingman & Drone (+1 Lv, up to Overdrive): ${names}.`,
        '#c084fc',
        () => {
          if (!activeCampaign) return;
          for (const wm of activeCampaign.wingmen) {
            if (wm.level < 3) wm.level = (wm.level + 1) as 2 | 3;
          }
          for (const dr of activeCampaign.drones) {
            if (dr.level < 3) dr.level = (dr.level + 1) as 2 | 3;
          }
          engine.audio.playLootPickup('legendary');
          showToast(`CORE OVERCLOCK: +1 LV TO ALL SLOTS!`, '#c084fc');
          completeNonCombatStop();
        }
      );
    } else {
      makeBtn(
        'Overdrive Combat Core',
        '+18% DMG · +10% CRIT',
        'cost',
        'Service Bay exclusive: permanently boost Hero & Squad Damage +18% and Crit Chance +10%.',
        '#fbbf24',
        () => {
          if (!activeCampaign) return;
          activeCampaign.mods.damageMult = Number((activeCampaign.mods.damageMult + 0.18).toFixed(2));
          activeCampaign.mods.critChanceAdd = Number(
            (activeCampaign.mods.critChanceAdd + 0.1).toFixed(2)
          );
          engine.audio.playLootPickup('legendary');
          showToast(`OVERDRIVE CORE: +18% DMG / +10% CRIT`, '#fbbf24');
          completeNonCombatStop();
        }
      );
    }

    // Bonus Free Elemental Infuser (does not consume your Service Bay pick!)
    if ((garageProfile.upgrades.elemental_infuser ?? 0) > 0 || devUnlockAllGear) {
      const infBox = document.createElement('div');
      infBox.className = 'bay-infusion-box';
      infBox.innerHTML = `
        <div class="elem-picker-head">
          <span>BONUS ELEMENTAL INFUSER</span>
          <span style="color:#4ade80">FREE BONUS</span>
        </div>
        <div class="elem-picker-row">
          ${ELEMENT_IDS.map((el) => {
            const em = ELEMENT_META[el];
            const isCurr = campaign.weapon.element === el;
            return `<button type="button" class="elem-pick-btn" data-bay-infuse="${el}" style="border-color:${escapeHtml(em.color)}88;color:${escapeHtml(em.color)}"${isCurr ? ' disabled' : ''}>${em.icon} ${escapeHtml(em.shortLabel)}</button>`;
          }).join('')}
        </div>
      `;
      Array.from(infBox.querySelectorAll<HTMLButtonElement>('[data-bay-infuse]')).forEach((btn) => {
        btn.addEventListener('click', () => {
          const el = btn.dataset.bayInfuse as ElementId | undefined;
          if (!el || !activeCampaign) return;
          activeCampaign.weapon = infuseWeaponElement(activeCampaign.weapon, el);
          syncCodexSafe(activeCampaign);
          saveCampaignRun(activeCampaign);
          engine.audio.playLootPickup('rare');
          showToast(`BONUS INFUSED: ${ELEMENT_META[el].icon} ${ELEMENT_META[el].label}`, ELEMENT_META[el].color);
          openServiceBay(depthRow);
        });
      });
      bayChoices.appendChild(infBox);
    }

    overlayServiceBay.classList.remove('hidden');
  }

  function openGlitchSignal(depthRow: number): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    hideAllOverlays();

    const ev = pickGlitchEvent(campaign.seenEventIds, campaign.heatLevel ?? 0);
    campaign.seenEventIds = [...(campaign.seenEventIds ?? []), ev.id];
    saveCampaignRun(campaign);

    glitchCard.classList.toggle('is-glitched', Boolean(ev.isGlitchedEvent));
    glitchCard.style.setProperty('--event-accent', ev.accentColor);
    glitchCard.style.borderColor = ev.accentColor;
    glitchEmblem.textContent = ev.icon;
    glitchEmblem.style.borderColor = ev.accentColor;
    glitchKicker.textContent = `MI ${String(depthRow).padStart(2, '0')} // ${ev.category}`;
    glitchKicker.style.color = ev.accentColor;
    glitchTitle.textContent = ev.title.toUpperCase();
    glitchTitle.style.color = ev.accentColor;
    glitchDesc.textContent = ev.description;
    glitchLoadoutStrip.innerHTML = `
      <span>HP <strong>${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)}</strong></span>
      <span>SCRAP <strong style="color:#fb923c">⚙ ${Math.floor(campaign.runScrap)}</strong></span>
      <span>GUN <strong style="color:${escapeHtml(RARITY_TABLE[campaign.weapon.rarity].color)}">${Math.round(campaign.weapon.dps)} DPS</strong></span>
    `;
    glitchChoices.classList.remove('hidden');
    glitchOutcome.classList.add('hidden');
    glitchChoices.innerHTML = '';

    ev.choices.forEach((choice, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'glitch-choice-card';
      const toneColor =
        choice.riskTone === 'upgrade'
          ? '#22d3ee'
          : choice.riskTone === 'tradeoff'
            ? '#fb923c'
            : choice.riskTone === 'gamble'
              ? '#f472b6'
              : '#4ade80';
      btn.style.borderLeftColor = toneColor;
      const cantAfford = choice.scrapCost !== undefined && campaign.runScrap < choice.scrapCost;
      btn.disabled = cantAfford;
      const costCls =
        choice.costText === 'FREE'
          ? 'glitch-cost-pill is-free'
          : choice.riskTone === 'gamble'
            ? 'glitch-cost-pill is-gamble'
            : 'glitch-cost-pill';
      btn.innerHTML = `
        <div class="glitch-choice-title">${escapeHtml(choice.label)}</div>
        <div class="glitch-pill-row">
          <span class="glitch-gain-pill">▲ ${escapeHtml(choice.gainText)}</span>
          <span class="${costCls}">${escapeHtml(cantAfford ? 'LOW SCRAP' : choice.costText)}</span>
        </div>
        <div class="glitch-choice-detail">${escapeHtml(choice.detail)}</div>
      `;
      btn.addEventListener('click', () => {
        if (!activeCampaign) return;
        const res = resolveGlitchChoice(activeCampaign, ev.id, idx);
        syncCodexSafe(activeCampaign);
        saveCampaignRun(activeCampaign);
        runContractCheck(activeCampaign);
        refreshResumeButton();
        glitchChoices.classList.add('hidden');
        glitchOutcome.classList.remove('hidden');
        glitchOutcomeIcon.textContent = res.icon;
        glitchOutcomeTitle.textContent = res.title;
        glitchOutcomeTitle.style.color = res.color;
        glitchOutcomeText.textContent = res.outcomeText;
        glitchOutcomeChips.innerHTML = res.statChips
          .map((chip) => `<span class="glitch-stat-chip">${escapeHtml(chip)}</span>`)
          .join('');
        btnGlitchContinue.textContent = 'RETURN TO HIGHWAY MAP';
        engine.audio.playLootPickup(ev.isGlitchedEvent ? 'glitched' : 'rare');
      });
      glitchChoices.appendChild(btn);
    });

    overlayGlitchSignal.classList.remove('hidden');
  }

  let lastBossStats: RunStats | null = null;

  function showNodeClearModal(result: CombatNodeResult): void {
    const campaign = activeCampaign;
    const nodeMeta = MAP_NODE_META[result.nodeKind];
    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');

    ncKicker.textContent = `ACT ${result.sector} · DEPTH ${result.depth}/${campaign?.map?.totalRows ?? 8} CLEARED`;
    ncTitle.textContent = `${nodeMeta.label.toUpperCase()} CLEARED`;
    ncTitle.style.color = nodeMeta.color;
    btnNcMap.textContent =
      result.depth === 1 ? 'OPEN HIGHWAY ROUTE MAP →' : 'CHOOSE NEXT ROUTE →';

    renderBountyBanner(ncBountyBanner, result.scrapBounty, result.nodeKind);

    ncStats.innerHTML = `
      <div class="stat-box">
        <span>SCRAP</span>
        <strong style="color:#fb923c">+⚙ ${Math.round(result.scrapEarned)}</strong>
        <small>Bank: ${Math.floor(result.runScrap)}</small>
      </div>
      <div class="stat-box">
        <span>HERO HP</span>
        <strong style="color:#22c55e">${Math.ceil(result.heroHp)}/${Math.round(result.heroMaxHp)}</strong>
        <small>SHD full next</small>
      </div>
      <div class="stat-box">
        <span>SLAIN</span>
        <strong>${result.stats.kills}</strong>
        <small>Peak: x${result.stats.maxTroopers}</small>
      </div>
      <div class="stat-box">
        <span>COMBOS</span>
        <strong style="color:#38e8ff">${result.stats.combosTriggered}</strong>
        <small>Elem procs</small>
      </div>
      <div class="stat-box">
        <span>BEST CRIT</span>
        <strong style="color:#fde047">${result.stats.highestCrit > 0 ? Math.round(result.stats.highestCrit).toLocaleString() : '—'}</strong>
        <small>${result.stats.overcritCount > 0 ? `${result.stats.overcritCount} overcrit` : 'Standard'}</small>
      </div>
      <div class="stat-box">
        <span>TIME</span>
        <strong>${formatTime(result.stats.elapsedSeconds)}</strong>
        <small>${result.stats.gatesFlipped} gates</small>
      </div>
    `;

    if (result.nodeKind === 'elite_convoy' && campaign) {
      ncUpgradeDraft.classList.add('hidden');
      ncEliteDraft.classList.remove('hidden');
      btnNcMap.disabled = true;
      let elitePicked = false;

      const cardCount =
        (garageProfile.upgrades.draft_extra_card ?? 0) > 0 ||
        devUnlockAllGear ||
        campaign.relicIds.includes('high_roller_beacon')
          ? 4
          : 3;

      const draftCtx = {
        powerLevel: (result.depth - 1) * 0.25 + (result.sector - 1) * 2.0,
        lootLuckBonus: campaign.mods.lootLuckAdd + campaign.weapon.lootLuckBonus,
        currentWeapon: campaign.weapon,
        wingmen: campaign.wingmen.map((w) => ({ ...w, cooldown: 0, muzzleFlash: 0 })),
        drones: campaign.drones.map((d) => ({
          ...d,
          x: 0,
          y: 0,
          cooldown: 0,
          beamTimer: 0,
          beamTargetX: 0,
          beamTargetY: 0,
          beamColor: DRONE_CONFIGS[d.id].color,
        })),
        depth: result.depth,
        sector: result.sector,
        source: 'elite' as DropSource,
        lootGuard: campaign.lootGuard,
        ownedAugmentIds: campaign.augmentIds,
        cardCount,
        banishedKeys: campaign.banishedKeys ?? [],
      };

      let eliteOptions = generateSynthTerminalDraft(draftCtx);

      const renderEliteDraft = () => {
        const banishLeft = campaign.banishCharges ?? 0;
        ncEliteBanishPill.textContent = `BANISH ×${banishLeft}`;
        ncEliteBanishPill.classList.toggle('hidden', banishLeft <= 0 || elitePicked);
        ncEliteChoices.classList.toggle('is-four-cards', eliteOptions.length >= 4);
        ncEliteChoices.innerHTML = '';

        eliteOptions.forEach((opt, idx) => {
          const meta = RARITY_TABLE[opt.rarity];
          const wrap = document.createElement('div');
          wrap.className = 'draft-option-wrap';
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `draft-option${opt.rarity === 'glitched' ? ' is-glitched' : ''}`;
          card.disabled = elitePicked;
          card.style.borderColor = meta.color;
          card.style.borderLeftColor = meta.color;
          card.style.boxShadow = `0 0 14px ${meta.bgTint}`;
          const tagsHtml = buildOptionMetaTagsHtml(
            opt.kind,
            opt.weapon,
            opt.wingmanId,
            opt.droneId,
            campaign.weapon.element
          );
          const statsHtml = opt.stats
            .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
            .join('');
          card.innerHTML = `
            <div class="draft-opt-head">
              <div class="draft-opt-head-left">
                <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">${escapeHtml(opt.badge)}</span>
                ${tagsHtml}
              </div>
              <span class="draft-opt-rarity" style="color:${escapeHtml(meta.color)}">${escapeHtml(meta.label)}</span>
            </div>
            <div class="draft-opt-title" style="color:${escapeHtml(meta.color)}">${escapeHtml(opt.title)}</div>
            <div class="draft-opt-sub">${escapeHtml(opt.subtitle)}</div>
            <div class="draft-opt-stats">${statsHtml}</div>
          `;
          card.addEventListener('click', () => {
            if (!activeCampaign || elitePicked) return;
            elitePicked = true;
            applyDraftOptionToCampaign(activeCampaign, opt);
            syncCodexSafe(activeCampaign);
            saveCampaignRun(activeCampaign);
            runContractCheck(activeCampaign);
            engine.audio.playLootPickup(opt.rarity);
            attachPermanentUpgradeToLastTelemetry(
              activeCampaign.runId,
              result.sector,
              result.depth,
              `Elite: ${opt.title}`
            );
            showToast(`ELITE REWARD: ${opt.title.toUpperCase()}`, meta.color);
            ncEliteBanishPill.classList.add('hidden');
            Array.from(ncEliteChoices.querySelectorAll('button')).forEach((b) => {
              (b as HTMLButtonElement).disabled = true;
              b.style.opacity = b === card ? '1' : '0.35';
            });
            btnNcMap.disabled = false;
          });
          wrap.appendChild(card);

          if (!elitePicked && banishLeft > 0) {
            wrap.classList.add('has-banish');
            const bBtn = document.createElement('button');
            bBtn.type = 'button';
            bBtn.className = 'draft-banish-btn';
            bBtn.textContent = '×';
            bBtn.title = 'Banish & reroll card';
            bBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (!activeCampaign || (activeCampaign.banishCharges ?? 0) <= 0) return;
              activeCampaign.banishCharges = (activeCampaign.banishCharges ?? 1) - 1;
              const key =
                opt.banishKey ??
                (opt.augmentId
                  ? `augment:${opt.augmentId}`
                  : opt.wingmanId
                    ? `wingman:${opt.wingmanId}`
                    : opt.droneId
                      ? `drone:${opt.droneId}`
                      : `weapon:${opt.weapon?.archetype ?? opt.id}`);
              activeCampaign.banishedKeys = Array.from(
                new Set([...(activeCampaign.banishedKeys ?? []), key])
              );
              const replacement = generateReplacementDraftOption(
                { ...draftCtx, banishedKeys: activeCampaign.banishedKeys },
                eliteOptions.filter((_, i) => i !== idx),
                activeCampaign.banishedKeys
              );
              if (replacement) {
                eliteOptions = eliteOptions.map((o, i) => (i === idx ? replacement : o));
              }
              saveCampaignRun(activeCampaign);
              engine.audio.playGateBump(false);
              renderEliteDraft();
            });
            wrap.appendChild(bBtn);
          }

          ncEliteChoices.appendChild(wrap);
        });
      };

      renderEliteDraft();
    } else if (campaign) {
      ncEliteDraft.classList.add('hidden');
      ncUpgradeDraft.classList.remove('hidden');
      ncUpgradeKicker.textContent =
        result.nodeKind === 'vault_heist'
          ? 'VAULT PERMANENT UPGRADE // SELECT 1 OF 3 (BOOSTED)'
          : 'PERMANENT UPGRADE // SELECT 1 OF 3';
      btnNcMap.disabled = true;
      let upgradePicked = false;
      const upgradeOptions = generatePermanentUpgradeChoices(campaign, result.nodeKind, 3);
      ncUpgradeChoices.innerHTML = '';

      upgradeOptions.forEach((opt) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'draft-option';
        card.style.borderColor = opt.color;
        card.style.borderLeftColor = opt.color;
        card.style.boxShadow = `0 0 14px ${opt.color}28`;
        const statsHtml = opt.stats
          .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
          .join('');
        card.innerHTML = `
          <div class="draft-opt-head">
            <span class="draft-opt-badge" style="color:${escapeHtml(opt.color)};background:${escapeHtml(opt.color)}22">${escapeHtml(opt.badge)}</span>
            <span class="draft-opt-rarity" style="color:${escapeHtml(opt.color)}">PERMANENT</span>
          </div>
          <div class="draft-opt-title" style="color:${escapeHtml(opt.color)}">${opt.icon} ${escapeHtml(opt.title)}</div>
          <div class="draft-opt-sub">${escapeHtml(opt.subtitle)}</div>
          <div class="draft-opt-stats">${statsHtml}</div>
        `;
        card.addEventListener('click', () => {
          if (!activeCampaign || upgradePicked) return;
          upgradePicked = true;
          applyPermanentUpgradeToCampaign(activeCampaign, opt);
          attachPermanentUpgradeToLastTelemetry(
            activeCampaign.runId,
            result.sector,
            result.depth,
            `${opt.title} (${opt.stats.join(', ')})`
          );
          syncCodexSafe(activeCampaign);
          saveCampaignRun(activeCampaign);
          runContractCheck(activeCampaign);
          engine.audio.playLootPickup(result.nodeKind === 'vault_heist' ? 'epic' : 'rare');
          showToast(`UPGRADE INSTALLED: ${opt.title.toUpperCase()}`, opt.color);
          Array.from(ncUpgradeChoices.querySelectorAll('button')).forEach((b) => {
            (b as HTMLButtonElement).disabled = true;
            b.style.opacity = b === card ? '1' : '0.35';
          });
          btnNcMap.disabled = false;
        });
        ncUpgradeChoices.appendChild(card);
      });
    } else {
      ncEliteDraft.classList.add('hidden');
      ncUpgradeDraft.classList.add('hidden');
      btnNcMap.disabled = false;
    }

    overlayNodeClear.classList.remove('hidden');
  }

  function formatNextActButtonLabel(nextActNumber: number): string {
    const nextInfo = getActConfig(nextActNumber);
    if (nextActNumber === 2) return 'ADVANCE TO ACT 2: ORBITAL CAUSEWAY';
    if (nextActNumber === 3) return 'ADVANCE TO ACT 3: THE SOLAR VAULT';
    return `ADVANCE TO ACT ${nextInfo.act}: ${nextInfo.config.name.toUpperCase()} (OD)`;
  }

  function showBossClearModal(result: CombatNodeResult): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    lastBossResult = result;
    lastBossStats = result.stats;
    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');

    const nextAct = result.sector + 1;
    const nextInfo = getActConfig(nextAct);
    bcKicker.textContent = `ACT ${result.sector} BOSS DESTROYED`;
    bcTitle.textContent = 'CHOOSE A BOSS RELIC';
    renderBountyBanner(bcBountyBanner, result.scrapBounty, 'boss_interchange');
    bcRelicSub.textContent = nextInfo.isEndless
      ? `Run-defining Overdrive tech — persists into Endless Act ${nextInfo.act}`
      : `Run-defining Overdrive tech — persists into Act ${nextInfo.act}: ${nextInfo.config.name}`;
    bcRelicPhase.classList.remove('hidden');
    bcDecisionPhase.classList.add('hidden');
    bcRelicChoices.innerHTML = '';

    const relics = pickBossRelicChoices(campaign.relicIds, 3);
    relics.forEach((relic) => {
      const meta = RARITY_TABLE.legendary;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-option';
      card.style.borderColor = meta.color;
      card.style.borderLeftColor = meta.color;
      card.style.boxShadow = `0 0 18px ${meta.bgTint}`;
      const statsHtml = relic.stats
        .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
        .join('');
      card.innerHTML = `
        <div class="draft-opt-head">
          <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">BOSS RELIC</span>
          <span class="draft-opt-rarity" style="color:${escapeHtml(meta.color)}">LEGENDARY</span>
        </div>
        <div class="draft-opt-title" style="color:${escapeHtml(meta.color)}">👑 ${escapeHtml(relic.title)}</div>
        <div class="draft-opt-sub">${escapeHtml(relic.description)}</div>
        <div class="draft-opt-stats">${statsHtml}</div>
      `;
      card.addEventListener('click', () => {
        if (!activeCampaign) return;
        applyBossRelicToCampaign(activeCampaign, relic.id);
        syncCodexSafe(activeCampaign);
        saveCampaignRun(activeCampaign);
        runContractCheck(activeCampaign);
        engine.audio.playLootPickup('legendary');
        showToast(`RELIC INSTALLED: ${relic.title.toUpperCase()}`, '#ff7b00');
        const targetAct = activeCampaign.sector + 1;
        const targetInfo = getActConfig(targetAct);
        bcTitle.textContent = 'INTERCHANGE SECURED';
        bcRelicPhase.classList.add('hidden');
        bcDecisionPhase.classList.remove('hidden');
        bcRelicClaimedMsg.textContent = `${relic.title} installed! Ready for ${targetInfo.displayTitle} or extract and bank your run.`;
        btnBcNextSector.textContent = formatNextActButtonLabel(targetAct);
      });
      bcRelicChoices.appendChild(card);
    });

    overlayBossClear.classList.remove('hidden');
  }

  function showCampaignVictoryModal(result: CombatNodeResult): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    lastBossResult = result;
    lastBossStats = result.stats;
    setDebugOpen(false);
    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');

    const totalKills = Math.max(campaign.totals.kills, result.stats.kills);
    const totalCombos = Math.max(campaign.totals.combosTriggered, result.stats.combosTriggered);
    const bestCrit = Math.max(campaign.totals.highestCrit, result.stats.highestCrit);
    const weapon = result.weapon;
    const wMeta = RARITY_TABLE[weapon.rarity];
    const maker = MANUFACTURER_TABLE[weapon.manufacturer];
    const elemTag = weapon.element
      ? `${ELEMENT_META[weapon.element].icon} ${ELEMENT_META[weapon.element].shortLabel}`
      : 'KIN';

    cvStats.innerHTML = `
      <div class="stat-box">
        <span>ACTS CLEARED</span>
        <strong style="color:#fbbf24">3 / 3</strong>
        <small>All Bosses Shattered</small>
      </div>
      <div class="stat-box">
        <span>HOSTILES SLAIN</span>
        <strong>${totalKills.toLocaleString()}</strong>
        <small>${campaign.totals.elitesDefeated} elites · ${Math.max(1, campaign.totals.bossesDefeated)} bosses</small>
      </div>
      <div class="stat-box">
        <span>COMBOS</span>
        <strong style="color:#38e8ff">${totalCombos.toLocaleString()}</strong>
        <small>${escapeHtml(formatComboBreakdown(campaign.totals.combosByType))}</small>
      </div>
      <div class="stat-box">
        <span>HIGHEST CRIT</span>
        <strong style="color:#fde047">${bestCrit > 0 ? Math.round(bestCrit).toLocaleString() : '—'}</strong>
        <small>Scrap: ⚙ ${Math.floor(campaign.totals.scrapEarned).toLocaleString()}</small>
      </div>
      <div class="stat-box">
        <span>FINAL WEAPON</span>
        <strong class="cv-weapon-name" style="color:${escapeHtml(wMeta.color)}">${escapeHtml(weapon.shortName)}</strong>
        <small>${escapeHtml(maker.code)} · ${escapeHtml(elemTag)} · ${Math.round(weapon.dps)} DPS</small>
      </div>
      <div class="stat-box cv-bonus-box">
        <span>VICTORY BONUS</span>
        <strong style="color:#fde047">+80 ⚡</strong>
        <small>Synth-Cores on extract</small>
      </div>
    `;

    overlayCampaignVictory.classList.remove('hidden');
  }

  function buildBossFallbackStats(campaign: CampaignRunState): RunStats {
    return (
      lastBossStats ?? {
        victory: true,
        elapsedSeconds: 0,
        zoneProgress: 1,
        totalDamage: campaign.totals.totalDamage,
        highestCrit: campaign.totals.highestCrit,
        overcritCount: 0,
        maxTroopers: campaign.baseStartingTroopers,
        kills: campaign.totals.kills,
        cratesBroken: 0,
        vaultsCracked: 0,
        gatesFlipped: 0,
        scrapCollected: campaign.totals.scrapEarned,
        weaponsLooted: campaign.totals.weaponsLooted,
        score: 0,
        combosTriggered: campaign.totals.combosTriggered,
        combosByType: { ...createEmptyComboCounts(), ...campaign.totals.combosByType },
        speedersKilled: campaign.totals.speedersKilled ?? 0,
      }
    );
  }

  function handleCombatNodeComplete(result: CombatNodeResult): void {
    if (!activeCampaign) {
      activeCampaign = createCampaignRun();
    }
    applyCombatNodeResult(activeCampaign, result);

    if (result.telemetry) {
      const nodeSeq = activeCampaign.totals.combatNodesCleared + (result.victory ? 0 : 1);
      recordNodeTelemetry(
        buildNodeTelemetryRecord({
          runId: activeCampaign.runId,
          nodeSeq: Math.max(1, nodeSeq),
          runnerId: activeCampaign.runnerId,
          heatLevel: activeCampaign.heatLevel ?? 0,
          sector: result.sector,
          depth: result.depth,
          nodeKind: result.nodeKind,
          victory: result.victory,
          durationSec: result.stats.elapsedSeconds,
          weaponArchetype: result.weapon.archetype,
          weaponRarity: result.weapon.rarity,
          weaponElement: result.weapon.element,
          weaponLevel: result.weapon.level ?? 1,
          weaponDps: result.weapon.dps,
          wingmenCount: result.wingmen.length,
          dronesCount: result.drones.length,
          augmentCount: result.augmentIds.length,
          relicCount: activeCampaign.relicIds.length,
          damageMult: result.mods.damageMult,
          fireRateMult: result.mods.fireRateMult,
          critChanceTotal: result.critChanceTotal ?? result.weapon.critChance,
          totalDamageDealt: result.stats.totalDamage,
          gatesFlipped: result.stats.gatesFlipped,
          cratesBroken: result.stats.cratesBroken,
          vaultsCracked: result.stats.vaultsCracked,
          combosTriggered: result.stats.combosTriggered,
          scrapEarnedNode: result.scrapEarned,
          scrapBankEnd: result.runScrap,
          sample: result.telemetry,
        })
      );
    }

    if (result.lowHpEliteClear) {
      careerHistory.lifetime.hasLowHpEliteClear = true;
    }
    if (result.bossDefeated) {
      const bossKind = getActConfig(result.sector).config.bossKind;
      discoverCodexEntry(careerHistory, 'bosses', bossKind);
      if (result.weapon.rarity === 'glitched') {
        careerHistory.lifetime.hasGlitchedActWin = true;
      }
    }
    syncCodexSafe(activeCampaign);
    runContractCheck(activeCampaign);

    if (!result.victory) {
      clearCampaignRun();
      refreshResumeButton();
      const hud = engine.getHudSnapshot();
      showRunEnd(result.stats, result.weapon, hud.wingmen, hud.drones);
      return;
    }

    if (activeCampaign.map && pendingNodeId) {
      markMapNodeCleared(activeCampaign.map, pendingNodeId);
      pendingNodeId = null;
    }
    activeCampaign.depth = Math.min(
      activeCampaign.map?.totalRows ?? 8,
      result.depth + 1
    );
    saveCampaignRun(activeCampaign);
    refreshResumeButton();

    if (result.bossDefeated) {
      lastBossResult = result;
      if (result.sector === 3) {
        showCampaignVictoryModal(result);
        return;
      }
      showBossClearModal(result);
      return;
    }

    showNodeClearModal(result);
  }

  btnNcMap.addEventListener('click', () => {
    openRouteMap();
  });

  btnCvExtract.addEventListener('click', () => {
    if (!activeCampaign) return;
    activeCampaign.status = 'victory';
    clearCampaignRun();
    refreshResumeButton();
    const hud = engine.getHudSnapshot();
    const stats = buildBossFallbackStats(activeCampaign);
    showRunEnd(stats, lastBossResult?.weapon ?? activeCampaign.weapon, hud.wingmen, hud.drones);
  });

  btnCvEndless.addEventListener('click', () => {
    if (!activeCampaign || !lastBossResult) return;
    overlayCampaignVictory.classList.add('hidden');
    showBossClearModal(lastBossResult);
  });

  btnBcNextSector.addEventListener('click', () => {
    if (!activeCampaign) return;
    activeCampaign.sector += 1;
    activeCampaign.depth = 1;
    const heal = Math.round(activeCampaign.heroMaxHp * 0.25);
    activeCampaign.heroHp = Math.min(activeCampaign.heroMaxHp, activeCampaign.heroHp + heal);
    activeCampaign.map = generateSectorMap(
      activeCampaign.sector,
      activeCampaign.seed + activeCampaign.sector * 313
    );
    selectedMapNodeId = null;
    inspectedMapNodeId = null;
    saveCampaignRun(activeCampaign);
    refreshResumeButton();
    const nextInfo = getActConfig(activeCampaign.sector);
    showToast(`${nextInfo.displayTitle} · +${heal} HP`, nextInfo.config.palette.accent);
    const entry = activeCampaign.map.nodes.find((n) => n.row === 1);
    if (entry) {
      launchMapNode(entry);
    } else {
      openRouteMap();
    }
  });

  btnBcExtract.addEventListener('click', () => {
    if (!activeCampaign) return;
    activeCampaign.status = 'extracted';
    clearCampaignRun();
    refreshResumeButton();
    const hud = engine.getHudSnapshot();
    const statsFallback = buildBossFallbackStats(activeCampaign);
    showRunEnd(statsFallback, activeCampaign.weapon, hud.wingmen, hud.drones);
  });

  const engine = new LootLaneEngine(canvas, {
    onHudUpdate: updateHud,
    onLootToast: showToast,
    onDraftTrigger: showDraftModal,
    onRunEnd: showRunEnd,
    onNodeComplete: handleCombatNodeComplete,
  });

  function applyBalancePatch(patch: Partial<BalanceConfig>): void {
    engine.debugApplyBalance(patch);
  }

  function beginNewCampaign(): void {
    engine.audio.unlock();
    syncEngineGarageFlags();
    activeCampaign = createCampaignRun(buildCampaignOptionsFromGarage(garageProfile));
    pendingNodeId = null;
    selectedMapNodeId = null;
    inspectedMapNodeId = null;
    lastCoreBreakdown = null;
    lastRecordedRunId = '';
    lastBossResult = null;
    lastBossStats = null;
    summaryCard.classList.remove('is-campaign-victory');
    syncCodexSafe(activeCampaign);
    saveCampaignRun(activeCampaign);
    refreshResumeButton();
    const entry = activeCampaign.map?.nodes.find((n) => n.row === 1);
    if (entry) {
      launchMapNode(entry);
    } else {
      openRouteMap();
    }
  }

  function resumeSavedCampaign(): void {
    const saved = loadCampaignRun();
    if (!saved || saved.status !== 'active') {
      beginNewCampaign();
      return;
    }
    engine.audio.unlock();
    activeCampaign = saved;
    pendingNodeId = null;
    selectedMapNodeId = null;
    inspectedMapNodeId = null;
    lastBossResult = null;
    lastBossStats = null;
    openRouteMap();
  }

  function restartCurrentNode(): void {
    if (!activeCampaign) {
      beginNewCampaign();
      return;
    }
    const targetNode = pendingNodeId && activeCampaign.map ? getMapNode(activeCampaign.map, pendingNodeId) : undefined;
    if (targetNode) {
      launchMapNode(targetNode);
    } else {
      openRouteMap();
    }
  }

  function openPauseModal(): void {
    if (engine.state !== 'playing') return;
    setDebugOpen(false);
    engine.setPaused(true);
    const hud = engine.getHudSnapshot();
    const critPct = Math.round(hud.critChanceTotal * 100);
    const effPwr =
      hud.veteranCount > 0 ? ` · ${hud.effectiveFirepowerTroopers.toFixed(1)} PWR` : '';
    const nb = hud.nodeBuffs;
    const nodeParts: string[] = [];
    if (nb.damageAdd !== 0) {
      nodeParts.push(`${nb.damageAdd > 0 ? '+' : ''}${Math.round(nb.damageAdd * 100)}% DMG`);
    }
    if (nb.fireRateAdd !== 0) {
      nodeParts.push(`${nb.fireRateAdd > 0 ? '+' : ''}${Math.round(nb.fireRateAdd * 100)}% ROF`);
    }
    if (nb.critChanceAdd !== 0) {
      nodeParts.push(`${nb.critChanceAdd > 0 ? '+' : ''}${Math.round(nb.critChanceAdd * 100)}% CRIT`);
    }
    const nodeGateLine =
      nodeParts.length > 0
        ? `NODE GATES (THIS STOP): <strong>${escapeHtml(nodeParts.join(' · '))}</strong>`
        : 'NODE GATES: None yet (resets each stop)';
    pauseStats.innerHTML = `
      <div>ACT ${hud.act} · DEPTH ${hud.depth} — <strong>${escapeHtml(hud.phaseLabel)}</strong></div>
      <div>PACK: <strong>x${hud.trooperCount}</strong> (BASE x${hud.baseStartingTroopers})${hud.veteranCount > 0 ? ` · ★${hud.veteranCount} Vet${effPwr}` : ''}</div>
      <div>TEAM DPS: <strong>${Math.round(hud.effectiveDps).toLocaleString()}</strong> (PACK: <strong>+${Math.round(hud.packDps).toLocaleString()}</strong>)</div>
      <div>${nodeGateLine}</div>
      <div>CRIT: <strong>${critPct}%</strong> &nbsp;|&nbsp; COMBOS: <strong>${hud.combosTriggered}</strong> &nbsp;|&nbsp; SCRAP: <strong>⚙ ${Math.floor(hud.runScrap)}</strong></div>
      <div>SHD: <strong>${Math.ceil(hud.heroShield)}/${Math.round(hud.heroMaxShield)}</strong> &nbsp;|&nbsp; HP: <strong>${Math.ceil(hud.heroHp)}/${Math.round(hud.heroMaxHp)}</strong></div>
    `;
    overlayPause.classList.remove('hidden');
  }

  function closePauseModal(): void {
    if (engine.state !== 'paused') return;
    overlayPause.classList.add('hidden');
    engine.setPaused(false);
  }

  // Core UI button wiring
  btnStart.addEventListener('click', beginNewCampaign);
  btnResumeRun.addEventListener('click', resumeSavedCampaign);
  btnRetry.addEventListener('click', beginNewCampaign);
  btnRestartPause.addEventListener('click', restartCurrentNode);
  btnPauseMap.addEventListener('click', () => {
    pendingNodeId = null;
    openRouteMap();
  });

  btnMapLaunch.addEventListener('click', () => {
    if (!activeCampaign || !activeCampaign.map) return;
    if (inspectedMapNodeId !== null) {
      inspectedMapNodeId = null;
      renderRouteMap();
      return;
    }
    const target = selectedMapNodeId ? getMapNode(activeCampaign.map, selectedMapNodeId) : undefined;
    if (target) {
      launchMapNode(target);
    }
  });

  btnShopReroll.addEventListener('click', () => {
    if (!activeCampaign) return;
    const heat = activeCampaign.heatLevel ?? 0;
    const rerollCost = getShopRerollCost(shopPaidRerollsThisVisit, heat);
    if (activeCampaign.rerollCharges > 0) {
      activeCampaign.rerollCharges -= 1;
    } else if (activeCampaign.runScrap >= rerollCost) {
      activeCampaign.runScrap -= rerollCost;
      activeCampaign.totals.scrapSpentAtShop =
        (activeCampaign.totals.scrapSpentAtShop ?? 0) + rerollCost;
      shopPaidRerollsThisVisit += 1;
    } else {
      return;
    }
    currentShopOffers = generateChopShopInventory(
      activeCampaign,
      garageProfile.upgrades.shop_extra_slot ?? 0,
      {
        blackMarketUnlocked:
          (garageProfile.upgrades.black_market_pass ?? 0) > 0 || devUnlockAllGear,
      }
    );
    saveCampaignRun(activeCampaign);
    runContractCheck(activeCampaign);
    engine.audio.playLootPickup('uncommon');
    showToast('CHOP SHOP RESTOCKED', '#fb923c');
    renderChopShop();
  });

  btnShopLeave.addEventListener('click', () => {
    completeNonCombatStop();
  });

  btnOpenGarageStart.addEventListener('click', () => {
    openGarage('title');
  });

  btnOpenDossierStart.addEventListener('click', () => {
    openDossier('career', 'title');
  });

  btnOpenGarageSummary.addEventListener('click', () => {
    openGarage('summary');
  });

  btnSummaryBuild.addEventListener('click', () => {
    const lastSnap = careerHistory.runs[0] ?? null;
    openDossier('build', 'summary', lastSnap);
  });

  btnMapBuild.addEventListener('click', () => {
    openDossier('build', 'map');
  });

  btnPauseBuild.addEventListener('click', () => {
    openDossier('build', 'pause');
  });

  function renderBountyBanner(
    el: HTMLElement,
    bounty: NodeScrapBountyBreakdown | undefined,
    nodeKind: CombatNodeKind
  ): void {
    if (!bounty || bounty.total <= 0) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const label =
      nodeKind === 'boss_interchange'
        ? 'BOSS BOUNTY'
        : nodeKind === 'elite_convoy'
          ? 'ELITE BOUNTY'
          : nodeKind === 'vault_heist'
            ? 'VAULT PAYOUT'
            : 'CLASH BOUNTY';
    const chips: string[] = [`Base +${bounty.base}`];
    if (bounty.multBonus > 0) chips.push(`Scrap Mult +${bounty.multBonus}`);
    if (bounty.speederBonus > 0) chips.push(`Speeder +${bounty.speederBonus}`);
    if (bounty.interestBonus > 0) chips.push(`Interest +${bounty.interestBonus}`);

    el.innerHTML = `
      <span class="nc-bounty-main">${label}: +⚙ ${bounty.total} SCRAP</span>
      <div class="nc-bounty-chips">${chips.map((c) => `<span class="nc-bounty-chip">${escapeHtml(c)}</span>`).join('')}</div>
    `;
    el.classList.remove('hidden');
  }

  let settingsReturnTarget: 'title' | 'map' | 'pause' = 'title';

  function refreshSettingsUi(): void {
    const summary = getTelemetrySummaryStats();
    setTelemetryCount.textContent = `Recorded: ${summary.totalRuns} run${summary.totalRuns === 1 ? '' : 's'} · ${summary.totalNodes} combat node${summary.totalNodes === 1 ? '' : 's'}`;
    setCheckSfx.checked = !engine.audio.isMuted();
    setCheckMusic.checked = checkMusic.checked;
    setSliderMusicVol.value = sliderMusicVol.value;
    setValMusicVol.textContent = valMusicVol.textContent;
  }

  function openSettings(returnTo: 'title' | 'map' | 'pause'): void {
    settingsReturnTarget = returnTo;
    refreshSettingsUi();
    overlaySettings.classList.remove('hidden');
  }

  function closeSettings(): void {
    overlaySettings.classList.add('hidden');
    if (settingsReturnTarget === 'title') {
      overlayStart.classList.remove('hidden');
    } else if (settingsReturnTarget === 'map') {
      overlayMap.classList.remove('hidden');
    } else if (settingsReturnTarget === 'pause') {
      overlayPause.classList.remove('hidden');
    }
  }

  function downloadTextFile(filename: string, content: string, mimeType: string): void {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  btnOpenSettingsStart.addEventListener('click', () => openSettings('title'));
  btnMapSettings.addEventListener('click', () => openSettings('map'));
  btnPauseSettings.addEventListener('click', () => openSettings('pause'));
  btnSettingsClose.addEventListener('click', () => closeSettings());
  btnSettingsCloseX.addEventListener('click', () => closeSettings());

  setCheckSfx.addEventListener('change', () => {
    const currentlyMuted = engine.audio.isMuted();
    const shouldBeMuted = !setCheckSfx.checked;
    if (currentlyMuted !== shouldBeMuted) {
      syncMuteButtons(engine.audio.toggleMute());
    }
  });

  setCheckMusic.addEventListener('change', () => {
    checkMusic.checked = setCheckMusic.checked;
    engine.audio.setMusicEnabled(setCheckMusic.checked);
  });

  setSliderMusicVol.addEventListener('input', () => {
    const vol = Number(setSliderMusicVol.value);
    sliderMusicVol.value = setSliderMusicVol.value;
    const pct = `${Math.round(vol * 100)}%`;
    valMusicVol.textContent = pct;
    setValMusicVol.textContent = pct;
    engine.audio.setMusicVolume(vol);
  });

  setSelectQuality.addEventListener('change', () => {
    const val = setSelectQuality.value as QualityOverride;
    engine.setQualityOverride(val);
    showToast(`QUALITY: ${val.toUpperCase()}`, '#38e8ff');
  });

  btnTelemetryCsv.addEventListener('click', () => {
    const limit = Number(setTelemetryLimit.value) || 0;
    const rows = filterTelemetryByLastRuns(loadTelemetryRecords(), limit);
    if (rows.length === 0) {
      showToast('NO TELEMETRY LOGS RECORDED YET', '#fb923c');
      return;
    }
    const csv = exportTelemetryCsv(rows);
    const suffix = limit > 0 ? `last${limit}runs` : 'all';
    downloadTextFile(`loot-lane-telemetry-${suffix}.csv`, csv, 'text/csv;charset=utf-8');
    showToast(`EXPORTED ${rows.length} NODES (.CSV)`, '#22c55e');
  });

  btnTelemetryTxt.addEventListener('click', () => {
    const limit = Number(setTelemetryLimit.value) || 0;
    const rows = filterTelemetryByLastRuns(loadTelemetryRecords(), limit);
    if (rows.length === 0) {
      showToast('NO TELEMETRY LOGS RECORDED YET', '#fb923c');
      return;
    }
    const report = exportTelemetryReportText(rows);
    const suffix = limit > 0 ? `last${limit}runs` : 'all';
    downloadTextFile(`loot-lane-telemetry-report-${suffix}.txt`, report, 'text/plain;charset=utf-8');
    showToast(`EXPORTED ${rows.length} NODES (.TXT)`, '#38e8ff');
  });

  btnTelemetryCopy.addEventListener('click', async () => {
    const limit = Number(setTelemetryLimit.value) || 0;
    const rows = filterTelemetryByLastRuns(loadTelemetryRecords(), limit);
    if (rows.length === 0) {
      showToast('NO TELEMETRY LOGS RECORDED YET', '#fb923c');
      return;
    }
    const report = exportTelemetryReportText(rows);
    try {
      await navigator.clipboard.writeText(report);
      showToast(`COPIED ${rows.length}-NODE REPORT`, '#22c55e');
    } catch {
      showToast('CLIPBOARD BLOCKED — USE EXPORT .TXT', '#fb923c');
    }
  });

  btnTelemetryClear.addEventListener('click', () => {
    clearTelemetryRecords();
    refreshSettingsUi();
    showToast('TELEMETRY LOGS CLEARED', '#f43f8e');
  });

  btnDossierClose.addEventListener('click', closeDossier);

  btnDossierBackHistory.addEventListener('click', () => {
    dossierSnapshot = null;
    activeDossierTab = 'history';
    renderDossier();
  });

  Array.from(overlayDossier.querySelectorAll<HTMLButtonElement>('[data-dossier-tab]')).forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.dossierTab as 'build' | 'history' | 'career' | undefined;
      if (!tab) return;
      if (tab !== 'build') dossierSnapshot = null;
      activeDossierTab = tab;
      renderDossier();
    });
  });

  btnGarageClose.addEventListener('click', () => {
    hideAllOverlays();
    refreshTitleGarageStrip();
    if (garageReturnTo === 'summary') {
      overlaySummary.classList.remove('hidden');
    } else {
      overlayStart.classList.remove('hidden');
    }
  });

  Array.from(overlayGarage.querySelectorAll<HTMLButtonElement>('[data-garage-tab]')).forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.garageTab as 'runners' | 'armory' | 'upgrades' | 'contracts' | 'dossier' | undefined;
      if (!tab) return;
      if (tab === 'dossier') {
        openDossier('career', 'garage');
        return;
      }
      activeGarageTab = tab;
      renderGarage();
    });
  });

  btnGlitchContinue.addEventListener('click', () => {
    if (!activeCampaign) return;
    completeNonCombatStop();
  });

  function syncMuteButtons(muted: boolean): void {
    const icon = muted ? '🔇' : '🔊';
    btnMute.textContent = icon;
    btnMapMute.textContent = icon;
  }

  btnMute.addEventListener('click', () => {
    engine.audio.unlock();
    syncMuteButtons(engine.audio.toggleMute());
  });

  btnMapMute.addEventListener('click', () => {
    engine.audio.unlock();
    syncMuteButtons(engine.audio.toggleMute());
  });

  btnMapDebug.addEventListener('click', () => {
    setDebugOpen(!debugOpen);
  });

  btnMapTitle.addEventListener('click', () => {
    if (activeCampaign) saveCampaignRun(activeCampaign);
    refreshResumeButton();
    setDebugOpen(false);
    hideAllOverlays();
    engine.returnToMenu('title');
    overlayStart.classList.remove('hidden');
  });

  btnPause.addEventListener('click', openPauseModal);
  btnResume.addEventListener('click', closePauseModal);

  btnDebug.addEventListener('click', () => {
    setDebugOpen(!debugOpen);
  });

  btnDebugClose.addEventListener('click', () => {
    setDebugOpen(false);
  });

  // Prevent pointer/touch events on debug panel from sliding the hero on the canvas underneath
  debugPanel.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });
  debugPanel.addEventListener('touchstart', (e) => {
    e.stopPropagation();
  });

  // Phase 0/2/3 PERF TELEMETRY & Renderer Controls (4 Hz DOM update only while DEV panel is open)
  const perfFpsEl = document.getElementById('perf-fps');
  const perfP95El = document.getElementById('perf-p95');
  const perfBltEl = document.getElementById('perf-blt');
  const perfEnmEl = document.getElementById('perf-enm');
  const perfPrtEl = document.getElementById('perf-prt');
  const perfDmgEl = document.getElementById('perf-dmg');
  const perfRngEl = document.getElementById('perf-rng');
  const perfDprEl = document.getElementById('perf-dpr');
  const perfRndrEl = document.getElementById('perf-rndr');
  const perfTierEl = document.getElementById('perf-tier');
  const perfPoolEl = document.getElementById('perf-pool');
  const perfDrawEl = document.getElementById('perf-draw');

  const syncRendererPills = () => {
    const mode = engine.getRendererMode();
    debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-renderer]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.dbgRenderer === mode);
    });
  };

  const syncQualityPills = () => {
    const ov = engine.getQualityOverride();
    debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-quality]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.dbgQuality === ov);
    });
  };

  syncRendererPills();
  syncQualityPills();

  debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-renderer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.dbgRenderer as RendererMode | undefined;
      if (!mode) return;
      void engine.setRendererMode(mode).then(() => {
        syncRendererPills();
      });
    });
  });

  debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ov = btn.dataset.dbgQuality as QualityOverride | undefined;
      if (!ov) return;
      engine.setQualityOverride(ov);
      syncQualityPills();
    });
  });

  const btnChaosStress = document.getElementById('btn-dbg-chaos-stress');
  btnChaosStress?.addEventListener('click', () => {
    [
      overlayStart,
      overlayMap,
      overlayChopShop,
      overlayServiceBay,
      overlayGlitchSignal,
      overlayDraft,
      overlayPause,
      overlaySummary,
      overlayGarage,
      overlayDossier,
    ].forEach((ov) => ov.classList.add('hidden'));
    engine.runChaosStress();
  });

  const btnSimContextLoss = document.getElementById('btn-dbg-context-loss');
  btnSimContextLoss?.addEventListener('click', () => {
    const ok = engine.simulateContextLoss();
    if (!ok) {
      console.info('[DEV] Context loss simulation only available when Pixi WebGL renderer is active.');
    }
  });

  const chkAggRapid = document.getElementById('dbg-aggregate-rapid') as HTMLInputElement | null;
  if (chkAggRapid) {
    chkAggRapid.checked = BALANCE.aggregateRapidHits;
    chkAggRapid.addEventListener('change', () => {
      applyBalancePatch({ aggregateRapidHits: chkAggRapid.checked });
    });
  }

  window.setInterval(() => {
    if (debugPanel.classList.contains('hidden')) return;
    const t = engine.getPerfTelemetry();
    if (perfFpsEl) {
      perfFpsEl.textContent = `${Math.round(t.fps)}`;
      perfFpsEl.classList.remove('perf-fps-good', 'perf-fps-warn', 'perf-fps-bad');
      perfFpsEl.classList.add(
        t.fps >= 55 ? 'perf-fps-good' : t.fps >= 40 ? 'perf-fps-warn' : 'perf-fps-bad'
      );
    }
    if (perfP95El) perfP95El.textContent = `${t.p95Ms.toFixed(1)} / ${t.maxMs.toFixed(1)}ms`;
    if (perfBltEl) perfBltEl.textContent = `${t.bulletsActive} / ${t.bulletsCap}`;
    if (perfEnmEl) perfEnmEl.textContent = `${t.enemiesCount}`;
    if (perfPrtEl) perfPrtEl.textContent = `${t.particlesCount}`;
    if (perfDmgEl) perfDmgEl.textContent = `${t.dmgNumbersCount}`;
    if (perfRngEl) perfRngEl.textContent = `${t.ringsCount} / ${t.zapsCount}`;
    if (perfDprEl) perfDprEl.textContent = t.dpr.toFixed(2);
    if (perfRndrEl) perfRndrEl.textContent = t.rendererMode === 'pixi' ? 'PIXI' : '2D';
    if (perfTierEl) perfTierEl.textContent = t.qualityTier.toUpperCase();
    if (perfPoolEl) {
      perfPoolEl.textContent =
        t.maxPooledSprites > 0 ? `${t.activePooledSprites}/${t.maxPooledSprites}` : '--';
    }
    if (perfDrawEl) {
      perfDrawEl.textContent = t.estimatedDrawCalls > 0 ? `~${t.estimatedDrawCalls}` : '--';
    }
    syncRendererPills();
    syncQualityPills();
  }, 250);

  // Debug rarity selector
  const rarityPills = Array.from(
    debugRarityBar.querySelectorAll<HTMLButtonElement>('[data-rarity]')
  );
  rarityPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const rarity = pill.dataset.rarity as Rarity | undefined;
      if (!rarity) return;
      selectedDebugRarity = rarity;
      rarityPills.forEach((btn) => {
        btn.classList.toggle('is-active', btn === pill);
      });
    });
  });

  function ensureCombatVisibleForDev(): void {
    if (engine.state !== 'playing' && engine.state !== 'paused') {
      ensureActiveCampaign();
      hideAllOverlays();
      hudTop.classList.remove('hidden');
      hudBottom.classList.remove('hidden');
      lastWeaponAffixKey = '';
      lastSlotsKey = '';
    }
  }

  function getForcedDebugElement(): ElementId | 'none' | undefined {
    return selectedDebugElement === 'auto' ? undefined : selectedDebugElement;
  }

  function getForcedDebugQuirk(): GlitchQuirkId | undefined {
    return selectQuirk.value === 'auto' ? undefined : (selectQuirk.value as GlitchQuirkId);
  }

  // Debug element selector
  const elementPills = Array.from(
    debugElementBar.querySelectorAll<HTMLButtonElement>('[data-element]')
  );
  elementPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const el = pill.dataset.element as ElementId | 'none' | 'auto' | undefined;
      if (!el) return;
      selectedDebugElement = el;
      elementPills.forEach((btn) => {
        btn.classList.toggle('is-active', btn === pill);
      });
    });
  });

  // Debug weapon spawn buttons
  const spawnWeaponBtns = Array.from(
    debugPanel.querySelectorAll<HTMLButtonElement>('[data-spawn-weapon]')
  );
  spawnWeaponBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const archetype = btn.dataset.spawnWeapon as WeaponArchetypeId | undefined;
      if (!archetype) return;
      ensureCombatVisibleForDev();
      engine.debugSpawnWeapon(
        archetype,
        selectedDebugRarity,
        getForcedDebugElement(),
        getForcedDebugQuirk()
      );
      if (activeCampaign) {
        activeCampaign.weapon = engine.getHudSnapshot().weapon;
        syncCodexSafe(activeCampaign);
      }
    });
  });

  btnDbgDropWeapon.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    const dropped = engine.debugDropWeapon(
      selectedDebugRarity,
      undefined,
      getForcedDebugElement(),
      getForcedDebugQuirk()
    );
    if (!dropped) return;
    const isScrap = isAutoScrapWeapon(dropped.dps, lastEquippedWeaponDps, dropped.rarity);
    const meta = RARITY_TABLE[dropped.rarity];
    const elTag = dropped.element
      ? `${ELEMENT_META[dropped.element].icon} ${ELEMENT_META[dropped.element].shortLabel}`
      : 'KIN';
    showToast(
      `DROP [${meta.label.slice(0, 4)}] ${elTag} ${dropped.shortName} · ${dropped.dps} DPS (${isScrap ? 'SCRAP' : 'SWAPPABLE'})`,
      isScrap ? '#fde047' : meta.color
    );
  });

  btnDbgGrantGlitchAug.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    const augId = selectGlitchAug.value;
    if (!augId) return;
    engine.debugGrantAugment(augId);
    if (activeCampaign && !activeCampaign.augmentIds.includes(augId)) {
      activeCampaign.augmentIds.push(augId);
      syncCodexSafe(activeCampaign);
      saveCampaignRun(activeCampaign);
    }
    const g = GLITCH_AUGMENTS.find((a) => a.id === augId);
    showToast(`GRANTED: ${g?.title.toUpperCase() ?? augId}`, '#ff1e56');
  });

  btnDbgInfuseGun.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    let targetEl: ElementId | null;
    if (selectedDebugElement === 'none') {
      targetEl = null;
    } else if (selectedDebugElement === 'auto') {
      const cycle: Array<ElementId | null> = [null, ...ELEMENT_IDS];
      const curr = engine.getHudSnapshot().weapon.element;
      const idx = cycle.indexOf(curr);
      targetEl = cycle[(idx + 1) % cycle.length];
    } else {
      targetEl = selectedDebugElement;
    }
    engine.debugSetWeaponElement(targetEl);
  });

  btnDbgElemBarrel.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    const barrelEl =
      selectedDebugElement === 'auto' || selectedDebugElement === 'none'
        ? undefined
        : selectedDebugElement;
    engine.debugSpawnElementalBarrel(barrelEl);
  });

  // Phase 3 · 3-Act & Bosses DEV quick-jumps
  Array.from(debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-jump-act]')).forEach(
    (btn) => {
      btn.addEventListener('click', () => {
        const act = Number(btn.dataset.dbgJumpAct) || 1;
        selectSector.value = String(act);
        const depth = Math.max(1, Math.min(8, Number(sliderDepth.value) || 1));
        sliderDepth.value = String(depth);
        valDepth.textContent = String(depth);
        launchDevCombatNode('highway_clash');
        const info = getActConfig(act);
        showToast(`JUMPED: ${info.displayTitle} D${depth}`, info.config.palette.accent);
      });
    }
  );

  function jumpToDevActBoss(act: number, heliosPhase?: 1 | 2 | 3): void {
    const campaign = ensureActiveCampaign();
    campaign.sector = act;
    campaign.depth = 8;
    selectSector.value = String(act);
    sliderDepth.value = '8';
    valDepth.textContent = '8';
    hideAllOverlays();
    hudTop.classList.remove('hidden');
    hudBottom.classList.remove('hidden');
    lastWeaponAffixKey = '';
    lastSlotsKey = '';
    engine.audio.unlock();
    engine.debugJumpToActBoss(act, heliosPhase);
    const info = getActConfig(act);
    const phaseLabel = heliosPhase ? ` P${heliosPhase}` : '';
    showToast(`BOSS: ${info.config.bossShortName}${phaseLabel}`, info.config.palette.accent);
  }

  btnDbgBossAct1.addEventListener('click', () => jumpToDevActBoss(1));
  btnDbgBossAct2.addEventListener('click', () => jumpToDevActBoss(2));
  btnDbgHeliosP1.addEventListener('click', () => jumpToDevActBoss(3, 1));
  btnDbgHeliosP2.addEventListener('click', () => jumpToDevActBoss(3, 2));
  btnDbgHeliosP3.addEventListener('click', () => jumpToDevActBoss(3, 3));

  btnDbgVictoryModal.addEventListener('click', () => {
    const campaign = ensureActiveCampaign();
    campaign.sector = Math.max(3, campaign.sector);
    campaign.depth = 8;
    const hud = engine.getHudSnapshot();
    const previewResult: CombatNodeResult = lastBossResult ?? {
      victory: true,
      nodeKind: 'boss_interchange',
      depth: 8,
      sector: 3,
      heroHp: campaign.heroHp,
      heroMaxHp: campaign.heroMaxHp,
      heroMaxShield: campaign.heroMaxShield,
      weapon: hud.weapon ?? campaign.weapon,
      wingmen: campaign.wingmen,
      drones: campaign.drones,
      augmentIds: campaign.augmentIds,
      mods: campaign.mods,
      runScrap: campaign.runScrap,
      baseStartingTroopers: campaign.baseStartingTroopers,
      scrapEarned: 180,
      elitesDefeated: 0,
      bossDefeated: true,
      lootGuard: campaign.lootGuard,
      banishCharges: campaign.banishCharges ?? 0,
      banishedKeys: [...(campaign.banishedKeys ?? [])],
      bountyCritStacks: campaign.bountyCritStacks ?? 0,
      speedersKilled: campaign.totals.speedersKilled ?? 0,
      lowHpEliteClear: false,
      stats: buildBossFallbackStats(campaign),
    };
    showCampaignVictoryModal(previewResult);
  });

  Array.from(debugPanel.querySelectorAll<HTMLButtonElement>('[data-dbg-biome-enemy]')).forEach(
    (btn) => {
      btn.addEventListener('click', () => {
        const kind = btn.dataset.dbgBiomeEnemy as EnemyKind | 'orbital_strike' | undefined;
        if (!kind) return;
        ensureCombatVisibleForDev();
        engine.debugSpawnBiomeEnemy(kind);
      });
    }
  );

  // Debug encounter & trooper buttons
  btnDbgDraft.addEventListener('click', () => {
    setDebugOpen(false);
    engine.debugTriggerDraft();
  });

  btnDbgSpeeder.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    engine.debugSpawnLootSpeeder();
  });

  btnDbgBoss.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    engine.debugJumpToBoss();
  });

  btnDbgTroop5.addEventListener('click', () => {
    engine.debugAddTroopers(5);
  });

  btnDbgTroop15.addEventListener('click', () => {
    engine.debugAddTroopers(15);
  });

  btnDbgTroopX2.addEventListener('click', () => {
    engine.debugDoubleTroopers();
  });

  function ensureActiveCampaign(): CampaignRunState {
    if (!activeCampaign) {
      activeCampaign = loadCampaignRun() ?? createCampaignRun(buildCampaignOptionsFromGarage(garageProfile));
      saveCampaignRun(activeCampaign);
      refreshResumeButton();
    }
    return activeCampaign;
  }

  function launchDevCombatNode(nodeKind: CombatNodeKind): void {
    const campaign = ensureActiveCampaign();
    const depth = Math.max(1, Math.min(8, Number(sliderDepth.value) || 1));
    const sector = Math.max(1, Number(selectSector.value) || 1);
    campaign.depth = depth;
    campaign.sector = sector;
    pendingNodeId = null;
    lastWeaponAffixKey = '';
    lastSlotsKey = '';
    engine.audio.unlock();
    setDebugOpen(false);
    hideAllOverlays();
    hudTop.classList.remove('hidden');
    hudBottom.classList.remove('hidden');
    lastTrooperCount = campaign.baseStartingTroopers;
    lastVeteranCount = 0;
    squadChip.classList.remove('is-gain', 'is-vet-burst');
    engine.startCombatNode(campaign, { nodeKind, depth, sector });
  }

  checkUnlockWeapons.addEventListener('change', () => {
    devUnlockAllGear = checkUnlockWeapons.checked;
    syncEngineGarageFlags();
    refreshTitleGarageStrip();
    showToast(
      devUnlockAllGear ? 'DEV: All Expansion Gear Unlocked' : 'Pool: Garage Unlocks Only',
      devUnlockAllGear ? '#c084fc' : '#22d3ee'
    );
  });

  btnDbgMap.addEventListener('click', () => {
    ensureActiveCampaign();
    openRouteMap();
  });

  btnDbgShop.addEventListener('click', () => {
    ensureActiveCampaign();
    setDebugOpen(false);
    openChopShop();
  });

  btnDbgBay.addEventListener('click', () => {
    const c = ensureActiveCampaign();
    setDebugOpen(false);
    openServiceBay(Number(sliderDepth.value) || c.depth);
  });

  btnDbgGlitch.addEventListener('click', () => {
    const c = ensureActiveCampaign();
    setDebugOpen(false);
    openGlitchSignal(Number(sliderDepth.value) || c.depth);
  });

  btnDbgVault.addEventListener('click', () => {
    launchDevCombatNode('vault_heist');
  });

  btnDbgElite.addEventListener('click', () => {
    launchDevCombatNode('elite_convoy');
  });

  btnDbgBossNode.addEventListener('click', () => {
    launchDevCombatNode('boss_interchange');
  });

  function launchBalancePreset(preset: 'd1' | 'd5' | 'd10_boss' | 's2_d5'): void {
    const installAugs = (campaign: CampaignRunState, ids: string[]) => {
      for (const id of ids) {
        const { baseTrooperAdd } = applyPassiveAugmentStats(campaign.mods, id);
        campaign.heroMaxHp = campaign.mods.heroMaxHp;
        campaign.heroMaxShield = campaign.mods.heroMaxShield;
        campaign.heroHp = campaign.heroMaxHp;
        if (baseTrooperAdd > 0) campaign.baseStartingTroopers += baseTrooperAdd;
        if (!campaign.augmentIds.includes(id)) campaign.augmentIds.push(id);
      }
    };

    let campaign: CampaignRunState;
    let nodeKind: CombatNodeKind = 'highway_clash';
    let label = '';

    if (preset === 'd1') {
      campaign = createCampaignRun({
        runnerId: 'street_runner',
        weapon: createStarterWeaponForArchetype('pulse_repeater'),
        baseStartingTroopers: 3,
        gateFlipAdd: 0.1,
      });
      campaign.sector = 1;
      campaign.depth = 1;
      label = 'PRESET: A1 D1 (LV.1)';
    } else if (preset === 'd5') {
      campaign = createCampaignRun({
        runnerId: 'street_runner',
        weapon: generateWeapon({
          depth: 8,
          sector: 1,
          forcedRarity: 'rare',
          forcedElement: 'cryo',
        }),
        wingmen: [
          { id: 'vanguard_bruiser', level: 2 },
          { id: 'breacher_mech', level: 1 },
        ],
        drones: [{ id: 'gate_hacker', level: 2 }],
        baseStartingTroopers: 4,
        startingScrap: 220,
      });
      installAugs(campaign, ['squad_overclock', 'aegis_hull', 'vault_buster_core']);
      campaign.sector = 1;
      campaign.depth = 8;
      nodeKind = 'boss_interchange';
      label = 'PRESET: A1 BOSS (LV.8)';
    } else if (preset === 'd10_boss') {
      campaign = createCampaignRun({
        runnerId: 'street_runner',
        weapon: generateWeapon({
          depth: 4,
          sector: 2,
          forcedArchetype: 'volt_rail_lance',
          forcedRarity: 'epic',
          forcedElement: 'cryo',
        }),
        wingmen: [
          { id: 'vanguard_bruiser', level: 2 },
          { id: 'heavy_gunner', level: 2 },
        ],
        drones: [
          { id: 'tesla_sentinel', level: 2 },
          { id: 'gate_hacker', level: 2 },
        ],
        baseStartingTroopers: 5,
        startingScrap: 340,
      });
      installAugs(campaign, ['overcrit_optics', 'squad_overclock', 'vault_buster_core', 'aegis_hull']);
      applyBossRelicToCampaign(campaign, 'aegis_reactor');
      campaign.sector = 2;
      campaign.depth = 4;
      label = 'PRESET: A2 ORBIT (LV.12)';
    } else {
      campaign = createCampaignRun({
        runnerId: 'street_runner',
        weapon: generateWeapon({
          depth: 4,
          sector: 3,
          forcedArchetype: Math.random() < 0.5 ? 'arc_coil' : 'ricochet_disc',
          forcedRarity: 'legendary',
        }),
        wingmen: [
          { id: 'vanguard_bruiser', level: 3 },
          { id: 'breacher_mech', level: 3 },
        ],
        drones: [
          { id: 'lockon_sniper', level: 3 },
          { id: 'magnet_scrap_bot', level: 3 },
        ],
        baseStartingTroopers: 5,
        startingScrap: 520,
      });
      installAugs(campaign, [
        'overcrit_optics',
        'twin_capacitor',
        'squad_overclock',
        'vault_buster_core',
        'aegis_hull',
      ]);
      applyBossRelicToCampaign(campaign, 'barracks_uplink');
      applyBossRelicToCampaign(campaign, 'overcrit_engine');
      campaign.sector = 3;
      campaign.depth = 4;
      label = 'PRESET: A3 SOLAR (LV.20)';
    }

    activeCampaign = campaign;
    sliderDepth.value = String(campaign.depth);
    valDepth.textContent = String(campaign.depth);
    selectSector.value = String(campaign.sector);
    pendingNodeId = null;
    lastBossResult = null;
    lastBossStats = null;
    lastWeaponAffixKey = '';
    lastSlotsKey = '';
    summaryCard.classList.remove('is-campaign-victory');
    saveCampaignRun(campaign);
    refreshResumeButton();
    engine.audio.unlock();
    setDebugOpen(false);
    hideAllOverlays();
    hudTop.classList.remove('hidden');
    hudBottom.classList.remove('hidden');
    lastTrooperCount = campaign.baseStartingTroopers;
    lastVeteranCount = 0;
    squadChip.classList.remove('is-gain', 'is-vet-burst');
    engine.startCombatNode(campaign, {
      nodeKind,
      depth: campaign.depth,
      sector: campaign.sector,
    });
    showToast(label, getActConfig(campaign.sector).config.palette.accent);
  }

  Array.from(debugPanel.querySelectorAll<HTMLButtonElement>('[data-balance-preset]')).forEach(
    (btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.balancePreset as 'd1' | 'd5' | 'd10_boss' | 's2_d5' | undefined;
        if (preset) launchBalancePreset(preset);
      });
    }
  );

  sliderDepth.addEventListener('input', () => {
    valDepth.textContent = sliderDepth.value;
  });

  btnDbgSim1000.addEventListener('click', () => {
    const depth = Number(sliderDepth.value) || 1;
    const sector = Number(selectSector.value) || 1;
    const source = (selectSource.value || 'standard') as DropSource;
    const luck = (activeCampaign?.mods.lootLuckAdd ?? 0) + (activeCampaign?.weapon.lootLuckBonus ?? 0);
    const res = simulateRarityRolls(depth, sector, source, luck, 1000, true);
    dbgSimOutput.textContent = [
      `A${res.sector} D${res.depth} [${res.band.toUpperCase()}] ${res.source.toUpperCase()} (luck ${luck >= 0 ? '+' : ''}${Math.round(luck * 100)}%)`,
      `COM:  ${res.pct.common.toFixed(1).padStart(5)}% (${res.counts.common})`,
      `UNC:  ${res.pct.uncommon.toFixed(1).padStart(5)}% (${res.counts.uncommon})`,
      `RARE: ${res.pct.rare.toFixed(1).padStart(5)}% (${res.counts.rare})`,
      `EPIC: ${res.pct.epic.toFixed(1).padStart(5)}% (${res.counts.epic})`,
      `LEG:  ${res.pct.legendary.toFixed(1).padStart(5)}% (${res.counts.legendary})`,
      `GLIT wildcard: ${(res.glitchedWildcardPct ?? 0).toFixed(1)}%`,
      `--- ELEMENTS ---`,
      `KIN: ${res.elementPct.kinetic.toFixed(1).padStart(4)}%  ❄ ${res.elementPct.cryo.toFixed(1).padStart(4)}%  ⚡ ${res.elementPct.shock.toFixed(1).padStart(4)}%`,
      `🔥 ${res.elementPct.plasma.toFixed(1).padStart(4)}%   ☣ ${res.elementPct.corrosive.toFixed(1).padStart(4)}%`,
      `maxCommonStreak: ${res.maxCommonStreak}`,
    ].join('\n');
  });

  sliderHeat.addEventListener('input', () => {
    const h = Number(sliderHeat.value) || 0;
    valHeat.textContent = `H${h}`;
    setSelectedHeat(garageProfile, h);
    engine.debugSetHeatLevel(h);
    if (activeCampaign) {
      activeCampaign.heatLevel = h;
      saveCampaignRun(activeCampaign);
      mapHeatBadge.textContent = `H${h}`;
      mapHeatBadge.style.color = getHeatBadgeColor(h);
      mapHeatBadge.classList.toggle('hidden', h <= 0);
    }
    refreshTitleGarageStrip();
    if (!overlayGarage.classList.contains('hidden')) renderGarage();
  });

  btnDbgDossier.addEventListener('click', () => {
    const src: typeof dossierReturnTo =
      engine.state === 'playing' || engine.state === 'paused'
        ? 'live'
        : !overlayMap.classList.contains('hidden')
          ? 'map'
          : !overlaySummary.classList.contains('hidden')
            ? 'summary'
            : !overlayGarage.classList.contains('hidden')
              ? 'garage'
              : 'title';
    openDossier('build', src);
  });

  btnDbgSeedHistory.addEventListener('click', () => {
    const sample = createSampleRunSnapshot();
    recordRunSnapshot(careerHistory, sample);
    saveCareerHistory(careerHistory);
    showToast('SEEDED SAMPLE RUN SNAPSHOT', '#fde047');
    const src: typeof dossierReturnTo =
      engine.state === 'playing' || engine.state === 'paused' ? 'live' : 'title';
    openDossier('history', src);
  });

  btnDbgGrantScrap.addEventListener('click', () => {
    const c = ensureActiveCampaign();
    c.runScrap += 500;
    c.totals.scrapEarned += 500;
    saveCampaignRun(c);
    if (engine.state === 'playing' || engine.state === 'paused') {
      engine.debugAddScrap(500);
    }
    if (!overlayChopShop.classList.contains('hidden')) renderChopShop();
    if (!overlayMap.classList.contains('hidden')) renderMapLoadoutBar(c);
    showToast('+500 RUN SCRAP GRANTED', '#fb923c');
  });

  btnDbgGrantCores.addEventListener('click', () => {
    garageProfile.synthCores += 500;
    saveGarageProfile(garageProfile);
    refreshTitleGarageStrip();
    if (!overlayGarage.classList.contains('hidden')) renderGarage();
    showToast(`+500 SYNTH-CORES (⚡ ${garageProfile.synthCores})`, '#fbbf24');
  });

  btnDbgGrantBase.addEventListener('click', () => {
    const c = ensureActiveCampaign();
    c.baseStartingTroopers += 1;
    saveCampaignRun(c);
    if (engine.state === 'playing' || engine.state === 'paused') {
      engine.debugAddBaseTroopers(1);
    }
    if (!overlayChopShop.classList.contains('hidden')) renderChopShop();
    if (!overlayMap.classList.contains('hidden')) renderMapLoadoutBar(c);
    showToast(`BASE PACK → x${c.baseStartingTroopers}`, '#22d3ee');
  });

  btnDbgUnlockGarage.addEventListener('click', () => {
    unlockAllGarageItems(garageProfile);
    syncEngineGarageFlags();
    refreshTitleGarageStrip();
    if (!overlayGarage.classList.contains('hidden')) renderGarage();
    showToast('ALL GARAGE ITEMS UNLOCKED', '#ff7b00');
  });

  btnDbgResetSaves.addEventListener('click', () => {
    clearCampaignRun();
    activeCampaign = null;
    pendingNodeId = null;
    lastBossResult = null;
    lastBossStats = null;
    lastAwardedRunId = '';
    lastRecordedRunId = '';
    lastCoreBreakdown = null;
    summaryCard.classList.remove('is-campaign-victory');
    garageProfile = resetGarageProfile();
    careerHistory = resetCareerHistory();
    devUnlockAllGear = false;
    checkUnlockWeapons.checked = false;
    sliderHeat.value = '0';
    valHeat.textContent = 'H0';
    syncEngineGarageFlags();
    refreshTitleGarageStrip();
    refreshResumeButton();
    setDebugOpen(false);
    hideAllOverlays();
    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');
    engine.returnToMenu('title');
    overlayStart.classList.remove('hidden');
    showToast('ALL SAVES RESET', '#f43f8e');
  });

  // Live Balance Config sliders & toggle
  sliderCondensation.addEventListener('input', () => {
    const val = Number(sliderCondensation.value);
    valCondensation.textContent = String(val);
    applyBalancePatch({ condensationRatio: val });
  });

  sliderSoftCap.addEventListener('input', () => {
    const val = Number(sliderSoftCap.value);
    valSoftCap.textContent = String(val);
    applyBalancePatch({ trooperSoftCap: val });
  });

  sliderSpread.addEventListener('input', () => {
    const val = Number(sliderSpread.value);
    valSpread.textContent = `${val.toFixed(2)}x`;
    applyBalancePatch({ formationSpread: val });
  });

  sliderDmgMult.addEventListener('input', () => {
    const val = Number(sliderDmgMult.value);
    valDmgMult.textContent = `${val.toFixed(2)}x`;
    applyBalancePatch({ trooperDamageMult: val });
  });

  sliderDensity.addEventListener('input', () => {
    const val = Number(sliderDensity.value);
    valDensity.textContent = `${val.toFixed(2)}x`;
    applyBalancePatch({ enemyDensityMult: val });
  });

  sliderLaneSpeed.addEventListener('input', () => {
    const val = Number(sliderLaneSpeed.value);
    valLaneSpeed.textContent = `${val.toFixed(2)}x`;
    applyBalancePatch({ laneSpeedScale: val });
  });

  checkOnHit.addEventListener('change', () => {
    const mode = checkOnHit.checked ? 'on_hit' : 'on_pass';
    applyBalancePatch({ gateClaimMode: mode });
    showToast(
      mode === 'on_hit' ? 'Gates: Claim on Bullet Hit' : 'Gates: Claim on Pass-Through',
      '#22d3ee'
    );
  });

  checkAggregate.addEventListener('change', () => {
    applyBalancePatch({ aggregateTrooperDamageNumbers: checkAggregate.checked });
  });

  btnDbgReset.addEventListener('click', () => {
    engine.debugResetBalance();
    syncDebugControls(DEFAULT_BALANCE_CONFIG);
    showToast('Balance config reset to defaults', '#22d3ee');
  });

  function syncAudioControls(): void {
    checkMusic.checked = engine.audio.isMusicEnabled();
    const vol = engine.audio.getMusicVolume();
    sliderMusicVol.value = vol.toFixed(2);
    valMusicVol.textContent = `${Math.round(vol * 100)}%`;
  }

  checkMusic.addEventListener('change', () => {
    engine.audio.unlock();
    engine.audio.setMusicEnabled(checkMusic.checked);
    showToast(
      checkMusic.checked ? 'Synthwave BGM: ON' : 'Synthwave BGM: OFF',
      '#22d3ee'
    );
  });

  sliderMusicVol.addEventListener('input', () => {
    engine.audio.unlock();
    const vol = Number(sliderMusicVol.value);
    valMusicVol.textContent = `${Math.round(vol * 100)}%`;
    engine.audio.setMusicVolume(vol);
  });

  // Keyboard shortcuts for desktop playtesting: F9 / ` toggles DEV drawer from any screen, Escape closes/pauses
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9' || e.key === '`') {
      e.preventDefault();
      setDebugOpen(!debugOpen);
    } else if (e.key === 'Escape') {
      if (debugOpen) {
        setDebugOpen(false);
      } else if (!overlayDossier.classList.contains('hidden')) {
        closeDossier();
      } else if (engine.state === 'playing') {
        openPauseModal();
      } else if (engine.state === 'paused') {
        closePauseModal();
      }
    }
  });

  // Populate Phase 3 DEV selects
  GLITCH_QUIRK_IDS.forEach((qid) => {
    const opt = document.createElement('option');
    opt.value = qid;
    opt.textContent = GLITCH_QUIRKS[qid].name;
    selectQuirk.appendChild(opt);
  });
  GLITCH_AUGMENTS.forEach((aug) => {
    const opt = document.createElement('option');
    opt.value = aug.id;
    opt.textContent = aug.title;
    selectGlitchAug.appendChild(opt);
  });

  // Boot loop & initial UI sync
  setWeaponPoolResolver(() => getUnlockedWeaponArchetypes(garageProfile, devUnlockAllGear));
  setBonusAugmentsUnlockedResolver(
    () => devUnlockAllGear || garageProfile.unlockedArmory.includes('relic_bonus_pack')
  );
  setUnlockedArmoryResolver(() => garageProfile.unlockedArmory);
  setUnlockedContractsResolver(() => garageProfile.completedContracts);
  setDevUnlockAllResolver(() => devUnlockAllGear);
  syncEngineGarageFlags();
  sliderHeat.value = String(garageProfile.selectedHeat ?? 0);
  valHeat.textContent = `H${garageProfile.selectedHeat ?? 0}`;
  refreshTitleGarageStrip();
  refreshBestStrip();
  refreshResumeButton();
  syncDebugControls(BALANCE);
  syncAudioControls();
  engine.startLoop();

  initAutoUpdater({
    stageEl: getEl<HTMLElement>('game-stage'),
    isSafeToAutoReload: () => engine.state === 'title',
    onToast: (text, color) => showToast(text, color),
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
