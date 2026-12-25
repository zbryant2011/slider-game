import './style.css';
import { LootLaneEngine } from './game/engine';
import { initAutoUpdater } from './updater';
import { MANUFACTURER_TABLE, RARITY_TABLE } from './game/config/weapons';
import { getActConfig } from './game/config/acts';
import {
  createEmptyComboCounts,
  ELEMENT_IDS,
  ELEMENT_META,
  KINETIC_DAMAGE_BONUS,
} from './game/config/elements';
import { BALANCE, DEFAULT_BALANCE_CONFIG } from './game/config/balance';
import { BOSS_RELICS, DRONE_CONFIGS, WINGMAN_CONFIGS } from './game/config/classes';
import { getEnemyLevel } from './game/config/encounters';
import { MAP_NODE_META } from './game/config/map';
import {
  generateChopShopInventory,
  getBaseTrooperShopCost,
  SHOP_CONFIG,
  type ShopOffer,
} from './game/config/shop';
import { pickGlitchEvent, resolveGlitchChoice } from './game/config/events';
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
  generateSynthTerminalDraft,
  generateWeapon,
  isAutoScrapWeapon,
  pickBossRelicChoices,
  rerollWeaponAffixes,
  setBonusAugmentsUnlockedResolver,
  setWeaponPoolResolver,
  simulateRarityRolls,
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
  getUnlockedWeaponArchetypes,
  loadGarageProfile,
  purchaseArmoryItem,
  purchaseGarageUpgrade,
  purchaseRunner,
  resetGarageProfile,
  saveGarageProfile,
  selectRunner,
  unlockAllGarageItems,
  type GarageProfile,
  type SynthCoreBreakdown,
} from './game/meta';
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
  CombatNodeKind,
  CombatNodeResult,
  ComboId,
  DraftOption,
  DroneId,
  DropSource,
  ElementId,
  EnemyKind,
  HudSnapshot,
  MapNode,
  Rarity,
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
  const btnOpenGarageSummary = getEl<HTMLButtonElement>('btn-open-garage-summary');
  const startRunnerLabel = getEl<HTMLElement>('start-runner-label');
  const startCoresVal = getEl<HTMLElement>('start-cores-val');
  const summaryCores = getEl<HTMLElement>('summary-cores');

  const btnResumeRun = getEl<HTMLButtonElement>('btn-resume-run');
  const resumeRunMeta = getEl<HTMLElement>('resume-run-meta');

  // Neon GPS Route Map elements
  const mapSectorLabel = getEl<HTMLElement>('map-sector-label');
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
  const btnRestartPause = getEl<HTMLButtonElement>('btn-restart-pause');
  const btnPauseMap = getEl<HTMLButtonElement>('btn-pause-map');
  const btnRetry = getEl<HTMLButtonElement>('btn-retry');

  // Debug / Playtest panel elements
  const debugPanel = getEl<HTMLElement>('debug-panel');
  const btnDebugClose = getEl<HTMLButtonElement>('btn-debug-close');
  const debugRarityBar = getEl<HTMLElement>('debug-rarity-bar');
  const debugElementBar = getEl<HTMLElement>('debug-element-bar');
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
  let garageProfile: GarageProfile = loadGarageProfile();
  let activeGarageTab: 'armory' | 'runners' | 'upgrades' = 'armory';
  let garageReturnTo: 'title' | 'summary' = 'title';
  let lastAwardedRunId = '';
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
    weaponName.textContent = hud.weapon.name;
    weaponDps.textContent = `${Math.round(hud.effectiveDps).toLocaleString()} DPS`;

    const critPct = Math.round(hud.critChanceTotal * 100);
    const isOvercrit = critPct > 100;
    weaponCrit.textContent = isOvercrit ? `${critPct}% OVERCRIT!` : `${critPct}% CRIT`;
    weaponCrit.classList.toggle('is-overcrit', isOvercrit);

    weaponTier.textContent = meta.label;
    weaponTier.style.color = meta.color;

    const spoolActive = hud.spoolRatio > 0.25 ? '1' : '0';
    const affixKey = `${hud.weapon.id}|${hud.weapon.manufacturer}|${hud.weapon.element ?? 'kin'}|${spoolActive}|${hud.meridianLockStacks}|${hud.weapon.legendaryHook ?? ''}|${hud.weapon.affixes.map((a) => a.badge).join(',')}`;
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
      if (hud.weapon.legendaryHook) {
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

  function showDraftModal(sourceLabel: string, options: DraftOption[]): void {
    setDebugOpen(false);
    const upperSource = sourceLabel.trim().toUpperCase();
    draftKicker.textContent = upperSource.includes('SYNTH-TERMINAL')
      ? upperSource
      : `${upperSource} // SYNTH-TERMINAL`;

    draftChoices.innerHTML = '';
    const heroEl = activeCampaign?.weapon.element ?? engine.getHudSnapshot().weapon.element;

    options.forEach((opt) => {
      const meta = RARITY_TABLE[opt.rarity];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-option';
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
      draftChoices.appendChild(card);
    });

    overlayDraft.classList.remove('hidden');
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
    summaryWeapon.style.borderLeftColor = meta.color;
    summaryWeapon.style.borderColor = meta.bgTint;
    const affixChipsHtml =
      weapon.affixes.length > 0
        ? weapon.affixes
            .map((a) => `<span class="affix-chip">${escapeHtml(a.label)}</span>`)
            .join('')
        : '<span class="affix-chip">Standard Issue</span>';
    const perkHtml = weapon.legendaryLabel
      ? `<div class="summary-weapon-perk">★ LEGENDARY: ${escapeHtml(weapon.legendaryLabel)}</div>`
      : '';

    summaryWeapon.innerHTML = `
      <div class="summary-weapon-kicker" style="color:${escapeHtml(meta.color)}">EQUIPPED WEAPON • ${escapeHtml(meta.label)}</div>
      <div class="summary-weapon-name">${escapeHtml(weapon.name)}</div>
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

    // Award persistent Synth-Cores once per finished run (P2-7 / P3-9)
    if (campaign && campaign.runId !== lastAwardedRunId) {
      lastAwardedRunId = campaign.runId;
      lastCoreBreakdown = awardRunSynthCores(garageProfile, campaign);
      refreshTitleGarageStrip();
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

  function refreshTitleGarageStrip(): void {
    const runner =
      STARTING_RUNNERS.find((r) => r.id === garageProfile.selectedRunnerId) ?? STARTING_RUNNERS[0];
    startRunnerLabel.textContent = runner.name.toUpperCase();
    startCoresVal.textContent = `⚡ ${garageProfile.synthCores}`;
    garageCoresVal.textContent = String(garageProfile.synthCores);
  }

  function renderGarage(): void {
    refreshTitleGarageStrip();
    const tabBtns = Array.from(overlayGarage.querySelectorAll<HTMLButtonElement>('[data-garage-tab]'));
    tabBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.garageTab === activeGarageTab);
    });

    garageContent.innerHTML = '';

    if (activeGarageTab === 'armory') {
      for (const item of GARAGE_ARMORY_ITEMS) {
        const unlocked = garageProfile.unlockedArmory.includes(item.id);
        const card = document.createElement('div');
        card.className = 'garage-item-card';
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

    if (activeGarageTab === 'runners') {
      for (const runner of STARTING_RUNNERS) {
        const unlocked = garageProfile.unlockedRunners.includes(runner.id);
        const selected = garageProfile.selectedRunnerId === runner.id;
        const unitNote = runner.starterWingman
          ? `${WINGMAN_CONFIGS[runner.starterWingman.id].name} Lv.1`
          : runner.starterDrone
            ? `${DRONE_CONFIGS[runner.starterDrone.id].name} Lv.1`
            : 'Balanced';
        const stats = [
          `${runner.heroMaxHp} HP / ${runner.heroMaxShield} SHD`,
          runner.weaponArchetype.replace(/_/g, ' ').toUpperCase(),
          unitNote.toUpperCase(),
        ];
        if (runner.critChanceBonus > 0) {
          stats.push(`+${Math.round(runner.critChanceBonus * 100)}% CRIT`);
        }
        if (runner.baseTrooperBonus && runner.baseTrooperBonus > 0) {
          stats.push(`+${runner.baseTrooperBonus} BASE PACK`);
        }
        if (runner.gateFlipBonus && runner.gateFlipBonus > 0) {
          stats.push(`+${Math.round(runner.gateFlipBonus * 100)}% GATE`);
        }

        const card = document.createElement('div');
        card.className = `garage-item-card${selected ? ' is-selected' : ''}`;
        card.style.borderLeftColor = runner.color;
        card.innerHTML = `
          <div class="garage-item-head">
            <span class="garage-item-title" style="color:${escapeHtml(runner.color)}">${escapeHtml(runner.name)}</span>
            <span class="draft-opt-badge" style="color:${escapeHtml(runner.color)};background:rgba(255,255,255,0.08)">${selected ? 'ACTIVE' : unlocked ? 'READY' : 'LOCKED'}</span>
          </div>
          <div class="garage-item-sub">${escapeHtml(runner.subtitle)}</div>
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

    // Upgrades tab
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
    mapWeaponName.textContent = campaign.weapon.name;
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
    shopScrapVal.textContent = Math.floor(campaign.runScrap).toLocaleString();
    shopLoadoutMini.textContent = `HP ${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)} · BASE x${campaign.baseStartingTroopers} · ${campaign.weapon.shortName} ${Math.round(campaign.weapon.dps)} DPS`;

    const hasChip = campaign.rerollCharges > 0;
    const rerollCost = hasChip ? 0 : SHOP_CONFIG.shopRerollScrapCost;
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
      btn.className = `shop-item-card${offer.sold ? ' is-sold' : ''}`;
      btn.disabled = offer.sold || !affordable;
      btn.style.borderLeftColor = meta.color;
      btn.style.borderColor = offer.sold ? 'rgba(148,163,255,0.2)' : meta.bgTint;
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
      btn.innerHTML = `
        <div class="shop-item-top">
          <div class="draft-opt-head-left">
            <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">${escapeHtml(offer.badge)}</span>
            ${tagsHtml}
          </div>
          <span class="shop-item-cost">${offer.sold ? 'SOLD' : `⚙ ${offer.cost}`}</span>
        </div>
        <div class="draft-opt-title" style="color:${escapeHtml(meta.color)}">${escapeHtml(offer.title)}</div>
        <div class="draft-opt-sub">${escapeHtml(offer.subtitle)}</div>
        <div class="draft-opt-stats">${statsHtml}</div>
      `;
      btn.addEventListener('click', () => {
        if (!activeCampaign || offer.sold || activeCampaign.runScrap < offer.cost) return;
        activeCampaign.runScrap -= offer.cost;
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
        saveCampaignRun(activeCampaign);
        engine.audio.playLootPickup(offer.rarity);
        showToast(`BOUGHT: ${offer.title.toUpperCase()}`, meta.color);
        renderChopShop();
      });
      shopItems.appendChild(btn);
    }

    // Fixed utility services
    const baseCost = getBaseTrooperShopCost(campaign);
    const rerollAffixCost = SHOP_CONFIG.affixRerollCost;
    const repairCost = SHOP_CONFIG.emergencyRepairCost;
    const healAmt = Math.round(campaign.heroMaxHp * SHOP_CONFIG.emergencyRepairPct);
    const canRerollAffix = campaign.weapon.affixes.length > 0 && campaign.runScrap >= rerollAffixCost;
    const canRepair = campaign.heroHp < campaign.heroMaxHp && campaign.runScrap >= repairCost;

    shopUtils.innerHTML = '';
    const utils: Array<{ label: string; costText: string; disabled: boolean; onClick: () => void }> = [
      {
        label: 'AFFIX REROLL',
        costText: campaign.weapon.affixes.length > 0 ? `⚙ ${rerollAffixCost}` : '0 AFFIX',
        disabled: !canRerollAffix,
        onClick: () => {
          if (!activeCampaign || activeCampaign.runScrap < rerollAffixCost) return;
          activeCampaign.runScrap -= rerollAffixCost;
          activeCampaign.weapon = rerollWeaponAffixes(activeCampaign.weapon);
          saveCampaignRun(activeCampaign);
          engine.audio.playLootPickup(activeCampaign.weapon.rarity);
          showToast(`REROLLED: ${activeCampaign.weapon.dps} DPS`, RARITY_TABLE[activeCampaign.weapon.rarity].color);
          renderChopShop();
        },
      },
      {
        label: '+1 BASE PACK',
        costText: `⚙ ${baseCost}`,
        disabled: campaign.runScrap < baseCost,
        onClick: () => {
          if (!activeCampaign || activeCampaign.runScrap < baseCost) return;
          activeCampaign.runScrap -= baseCost;
          activeCampaign.baseStartingTroopers += 1;
          saveCampaignRun(activeCampaign);
          engine.audio.playLootPickup('rare');
          showToast(`BASE PACK → x${activeCampaign.baseStartingTroopers}`, '#22d3ee');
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
          activeCampaign.heroHp = Math.min(activeCampaign.heroMaxHp, activeCampaign.heroHp + healAmt);
          saveCampaignRun(activeCampaign);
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
  }

  function openChopShop(): void {
    if (!activeCampaign) return;
    currentShopOffers = generateChopShopInventory(
      activeCampaign,
      garageProfile.upgrades.shop_extra_slot ?? 0
    );
    hideAllOverlays();
    renderChopShop();
    overlayChopShop.classList.remove('hidden');
  }

  function openServiceBay(depthRow: number): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    hideAllOverlays();
    bayKicker.textContent = `DEPTH ${depthRow}/${campaign.map?.totalRows ?? 8} · SERVICE BAY`;
    bayChoices.innerHTML = '';

    const heal = Math.round(campaign.heroMaxHp * 0.4);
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

    makeBtn(
      'Repair Rig',
      `+${heal} HP`,
      'safe',
      `Restore 40% Max Hero HP (${Math.ceil(campaign.heroHp)}/${Math.round(campaign.heroMaxHp)} → ${Math.min(campaign.heroMaxHp, Math.ceil(campaign.heroHp) + heal)}).`,
      '#22c55e',
      () => {
        if (!activeCampaign) return;
        activeCampaign.heroHp = Math.min(activeCampaign.heroMaxHp, activeCampaign.heroHp + heal);
        engine.audio.playLootPickup('uncommon');
        showToast(`REPAIR RIG: +${heal} HERO HP`, '#22c55e');
        completeNonCombatStop();
      }
    );

    const wMeta = RARITY_TABLE[campaign.weapon.rarity];
    const wUpgradeLabel =
      campaign.weapon.rarity === 'common' || campaign.weapon.rarity === 'uncommon'
        ? '+1 RARITY TIER'
        : '+1 LV · +12% DMG';
    makeBtn(
      `Tune-Up: ${campaign.weapon.name}`,
      wUpgradeLabel,
      'cost',
      `Upgrade equipped ${wMeta.label} ${campaign.weapon.shortName} permanently.`,
      wMeta.color,
      () => {
        if (!activeCampaign) return;
        const { weapon, summary } = tuneUpWeapon(activeCampaign.weapon);
        activeCampaign.weapon = weapon;
        engine.audio.playLootPickup(weapon.rarity);
        showToast(`TUNE-UP: ${summary}`, RARITY_TABLE[weapon.rarity].color);
        completeNonCombatStop();
      }
    );

    for (const wm of campaign.wingmen) {
      if (wm.level >= 3) continue;
      const cfg = WINGMAN_CONFIGS[wm.id];
      makeBtn(
        `Tune-Up: ${cfg.name}`,
        `LV.${wm.level} → LV.${wm.level + 1}`,
        'cost',
        cfg.levelStats[(wm.level + 1) as 2 | 3].perkText,
        cfg.color,
        () => {
          wm.level = (wm.level + 1) as 2 | 3;
          engine.audio.playLootPickup(wm.level === 3 ? 'legendary' : 'epic');
          showToast(`${cfg.name.toUpperCase()} LV.${wm.level}!`, cfg.overdriveColor);
          completeNonCombatStop();
        }
      );
    }

    for (const dr of campaign.drones) {
      if (dr.level >= 3) continue;
      const cfg = DRONE_CONFIGS[dr.id];
      makeBtn(
        `Tune-Up: ${cfg.name}`,
        `LV.${dr.level} → LV.${dr.level + 1}`,
        'cost',
        cfg.levelStats[(dr.level + 1) as 2 | 3].perkText,
        cfg.color,
        () => {
          dr.level = (dr.level + 1) as 2 | 3;
          engine.audio.playLootPickup(dr.level === 3 ? 'legendary' : 'epic');
          showToast(`${cfg.name.toUpperCase()} LV.${dr.level}!`, cfg.overdriveColor);
          completeNonCombatStop();
        }
      );
    }

    makeBtn(
      'Expand Squad Base',
      '+1 BASE PACK',
      'safe',
      `Increase Base Starting Troopers from x${campaign.baseStartingTroopers} to x${campaign.baseStartingTroopers + 1} every node.`,
      '#22d3ee',
      () => {
        if (!activeCampaign) return;
        activeCampaign.baseStartingTroopers += 1;
        engine.audio.playLootPickup('rare');
        showToast(`BASE PACK → x${activeCampaign.baseStartingTroopers}`, '#22d3ee');
        completeNonCombatStop();
      }
    );

    overlayServiceBay.classList.remove('hidden');
  }

  function openGlitchSignal(depthRow: number): void {
    const campaign = activeCampaign;
    if (!campaign) return;
    hideAllOverlays();

    const ev = pickGlitchEvent(campaign.seenEventIds);
    campaign.seenEventIds = [...(campaign.seenEventIds ?? []), ev.id];
    saveCampaignRun(campaign);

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
        saveCampaignRun(activeCampaign);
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
        engine.audio.playLootPickup('rare');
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
      ncEliteDraft.classList.remove('hidden');
      btnNcMap.disabled = true;
      ncEliteChoices.innerHTML = '';

      const options = generateSynthTerminalDraft({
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
        source: 'elite',
        lootGuard: campaign.lootGuard,
        ownedAugmentIds: campaign.augmentIds,
      });

      options.forEach((opt) => {
        const meta = RARITY_TABLE[opt.rarity];
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'draft-option';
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
          if (!activeCampaign) return;
          applyDraftOptionToCampaign(activeCampaign, opt);
          saveCampaignRun(activeCampaign);
          engine.audio.playLootPickup(opt.rarity);
          showToast(`ELITE REWARD: ${opt.title.toUpperCase()}`, meta.color);
          Array.from(ncEliteChoices.querySelectorAll('button')).forEach((b) => {
            (b as HTMLButtonElement).disabled = true;
            b.style.opacity = b === card ? '1' : '0.35';
          });
          btnNcMap.disabled = false;
        });
        ncEliteChoices.appendChild(card);
      });
    } else {
      ncEliteDraft.classList.add('hidden');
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
        saveCampaignRun(activeCampaign);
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
      }
    );
  }

  function handleCombatNodeComplete(result: CombatNodeResult): void {
    if (!activeCampaign) {
      activeCampaign = createCampaignRun();
    }
    applyCombatNodeResult(activeCampaign, result);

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
    activeCampaign = createCampaignRun(buildCampaignOptionsFromGarage(garageProfile));
    pendingNodeId = null;
    selectedMapNodeId = null;
    inspectedMapNodeId = null;
    lastCoreBreakdown = null;
    lastBossResult = null;
    lastBossStats = null;
    summaryCard.classList.remove('is-campaign-victory');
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
    if (activeCampaign.rerollCharges > 0) {
      activeCampaign.rerollCharges -= 1;
    } else if (activeCampaign.runScrap >= SHOP_CONFIG.shopRerollScrapCost) {
      activeCampaign.runScrap -= SHOP_CONFIG.shopRerollScrapCost;
    } else {
      return;
    }
    currentShopOffers = generateChopShopInventory(
      activeCampaign,
      garageProfile.upgrades.shop_extra_slot ?? 0
    );
    saveCampaignRun(activeCampaign);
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

  btnOpenGarageSummary.addEventListener('click', () => {
    openGarage('summary');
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
      const tab = btn.dataset.garageTab as 'armory' | 'runners' | 'upgrades' | undefined;
      if (!tab) return;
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
      engine.debugSpawnWeapon(archetype, selectedDebugRarity, getForcedDebugElement());
    });
  });

  btnDbgDropWeapon.addEventListener('click', () => {
    ensureCombatVisibleForDev();
    const dropped = engine.debugDropWeapon(selectedDebugRarity, undefined, getForcedDebugElement());
    if (!dropped) return;
    const isScrap = isAutoScrapWeapon(dropped.dps, lastEquippedWeaponDps);
    const meta = RARITY_TABLE[dropped.rarity];
    const elTag = dropped.element
      ? `${ELEMENT_META[dropped.element].icon} ${ELEMENT_META[dropped.element].shortLabel}`
      : 'KIN';
    showToast(
      `DROPPED [${meta.label}] ${elTag} ${dropped.name} · ${dropped.dps} DPS (${isScrap ? 'AUTO-SCRAP' : 'SWAPPABLE'})`,
      isScrap ? '#fde047' : meta.color
    );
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
      `--- ELEMENTS ---`,
      `KIN: ${res.elementPct.kinetic.toFixed(1).padStart(4)}%  ❄ ${res.elementPct.cryo.toFixed(1).padStart(4)}%  ⚡ ${res.elementPct.shock.toFixed(1).padStart(4)}%`,
      `🔥 ${res.elementPct.plasma.toFixed(1).padStart(4)}%   ☣ ${res.elementPct.corrosive.toFixed(1).padStart(4)}%`,
      `maxCommonStreak: ${res.maxCommonStreak}`,
    ].join('\n');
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
    lastCoreBreakdown = null;
    summaryCard.classList.remove('is-campaign-victory');
    garageProfile = resetGarageProfile();
    devUnlockAllGear = false;
    checkUnlockWeapons.checked = false;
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
      } else if (engine.state === 'playing') {
        openPauseModal();
      } else if (engine.state === 'paused') {
        closePauseModal();
      }
    }
  });

  // Boot loop & initial UI sync
  setWeaponPoolResolver(() => getUnlockedWeaponArchetypes(garageProfile, devUnlockAllGear));
  setBonusAugmentsUnlockedResolver(
    () => devUnlockAllGear || garageProfile.unlockedArmory.includes('relic_bonus_pack')
  );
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
