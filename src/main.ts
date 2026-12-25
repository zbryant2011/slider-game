import './style.css';
import { LootLaneEngine } from './game/engine';
import { initAutoUpdater } from './updater';
import { RARITY_TABLE } from './game/config/weapons';
import { BALANCE, DEFAULT_BALANCE_CONFIG } from './game/config/balance';
import type {
  BalanceConfig,
  DraftOption,
  HudSnapshot,
  Rarity,
  RunStats,
  Weapon,
  WeaponArchetypeId,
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
  const overlayDraft = getEl<HTMLElement>('overlay-draft');
  const overlayPause = getEl<HTMLElement>('overlay-pause');
  const overlaySummary = getEl<HTMLElement>('overlay-summary');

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
  const btnRetry = getEl<HTMLButtonElement>('btn-retry');

  // Debug / Playtest panel elements
  const debugPanel = getEl<HTMLElement>('debug-panel');
  const btnDebugClose = getEl<HTMLButtonElement>('btn-debug-close');
  const debugRarityBar = getEl<HTMLElement>('debug-rarity-bar');
  const btnDbgDraft = getEl<HTMLButtonElement>('btn-dbg-draft');
  const btnDbgSpeeder = getEl<HTMLButtonElement>('btn-dbg-speeder');
  const btnDbgBoss = getEl<HTMLButtonElement>('btn-dbg-boss');
  const btnDbgTroop5 = getEl<HTMLButtonElement>('btn-dbg-troop-5');
  const btnDbgTroop15 = getEl<HTMLButtonElement>('btn-dbg-troop-15');
  const btnDbgTroopX2 = getEl<HTMLButtonElement>('btn-dbg-troop-x2');
  const btnDbgReset = getEl<HTMLButtonElement>('btn-dbg-reset');

  const sliderCondensation = getEl<HTMLInputElement>('dbg-slider-condensation');
  const valCondensation = getEl<HTMLElement>('dbg-val-condensation');
  const sliderSoftCap = getEl<HTMLInputElement>('dbg-slider-softcap');
  const valSoftCap = getEl<HTMLElement>('dbg-val-softcap');
  const sliderSpread = getEl<HTMLInputElement>('dbg-slider-spread');
  const valSpread = getEl<HTMLElement>('dbg-val-spread');
  const sliderDmgMult = getEl<HTMLInputElement>('dbg-slider-dmgmult');
  const valDmgMult = getEl<HTMLElement>('dbg-val-dmgmult');
  const sliderLaneSpeed = getEl<HTMLInputElement>('dbg-slider-lanespeed');
  const valLaneSpeed = getEl<HTMLElement>('dbg-val-lanespeed');
  const checkOnHit = getEl<HTMLInputElement>('dbg-check-onhit');
  const checkAggregate = getEl<HTMLInputElement>('dbg-check-aggregate');
  const checkMusic = getEl<HTMLInputElement>('dbg-check-music');
  const sliderMusicVol = getEl<HTMLInputElement>('dbg-slider-musicvol');
  const valMusicVol = getEl<HTMLElement>('dbg-val-musicvol');

  let toastTimer: number | null = null;
  let debugOpen = false;
  let selectedDebugRarity: Rarity = 'rare';
  let lastWeaponAffixKey = '';
  let lastSlotsKey = '';
  let lastTrooperCount = BALANCE.startingTroopers;
  let lastVeteranCount = 0;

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

    sliderLaneSpeed.value = String(cfg.laneSpeedScale);
    valLaneSpeed.textContent = `${cfg.laneSpeedScale.toFixed(2)}x`;

    checkOnHit.checked = cfg.gateClaimMode === 'on_hit';
    checkAggregate.checked = cfg.aggregateTrooperDamageNumbers;
  }

  function renderClassSlot(
    el: HTMLElement,
    emptyTag: string,
    unit: { name: string; level: 1 | 2 | 3; color: string } | undefined
  ): void {
    if (!unit) {
      el.classList.add('is-empty');
      el.style.borderLeftColor = '';
      el.innerHTML = `<span class="slot-kind">${escapeHtml(emptyTag)}</span><span class="slot-name">EMPTY</span>`;
      return;
    }
    el.classList.remove('is-empty');
    el.style.borderLeftColor = unit.color;
    el.innerHTML = `<span class="slot-name" style="color:${escapeHtml(unit.color)}">${escapeHtml(unit.name)}</span><span class="slot-lvl">Lv.${unit.level}</span>`;
  }

  function updateHud(hud: HudSnapshot): void {
    const meta = RARITY_TABLE[hud.weapon.rarity];

    // Top bar: Phase, Timer, Progress / Boss HP, Scrap
    hudPhaseLabel.textContent = hud.phaseLabel;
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

    const slotsKey = [
      leftWingman ? `${leftWingman.id}:${leftWingman.level}` : '-',
      rightWingman ? `${rightWingman.id}:${rightWingman.level}` : '-',
      drone0 ? `${drone0.id}:${drone0.level}` : '-',
      drone1 ? `${drone1.id}:${drone1.level}` : '-',
    ].join('|');

    if (slotsKey !== lastSlotsKey) {
      lastSlotsKey = slotsKey;
      renderClassSlot(slotWingman0, 'WM-L', leftWingman);
      renderClassSlot(slotWingman1, 'WM-R', rightWingman);
      renderClassSlot(slotDrone0, 'DRN-1', drone0);
      renderClassSlot(slotDrone1, 'DRN-2', drone1);
    }

    // Equipped Weapon Badge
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

    const affixKey = `${hud.weapon.id}|${hud.weapon.legendaryHook ?? ''}|${hud.weapon.affixes.map((a) => a.badge).join(',')}`;
    if (affixKey !== lastWeaponAffixKey) {
      lastWeaponAffixKey = affixKey;
      const chips: string[] = [];
      if (hud.weapon.legendaryHook) {
        chips.push('<span class="affix-chip is-legendary">★ PERK</span>');
      }
      for (const affix of hud.weapon.affixes) {
        chips.push(`<span class="affix-chip">${escapeHtml(affix.badge)}</span>`);
      }
      if (chips.length === 0) {
        chips.push(`<span class="affix-chip">${escapeHtml(hud.weapon.shortName)}</span>`);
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

    options.forEach((opt) => {
      const meta = RARITY_TABLE[opt.rarity];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-option';
      card.style.borderColor = meta.color;
      card.style.borderLeftColor = meta.color;
      card.style.boxShadow = `0 0 14px ${meta.bgTint}`;

      const statsHtml = opt.stats
        .map((s) => `<span class="draft-stat-chip">${escapeHtml(s)}</span>`)
        .join('');

      card.innerHTML = `
        <div class="draft-opt-head">
          <span class="draft-opt-badge" style="color:${escapeHtml(meta.color)};background:${escapeHtml(meta.bgTint)}">${escapeHtml(opt.badge)}</span>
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
    saveBest(stats);
    refreshBestStrip();
    setDebugOpen(false);

    summaryCard.classList.toggle('is-victory', stats.victory);
    summaryCard.classList.toggle('is-defeat', !stats.victory);

    if (stats.victory) {
      summaryKicker.textContent = 'ZONE CLEARED // OUTRUN WAR-RIG DESTROYED';
      summaryTitle.textContent = 'VICTORY';
    } else {
      summaryKicker.textContent = 'SIGNAL LOST // RUN OVER';
      summaryTitle.textContent = 'RUN OVER';
    }

    const overcritNote =
      stats.overcritCount > 0
        ? `${stats.overcritCount} overcrit${stats.overcritCount === 1 ? '' : 's'}`
        : '0 overcrits';

    summaryStats.innerHTML = `
      <div class="stat-box">
        <span>MAX TROOPER PACK</span>
        <strong style="color:#22d3ee">x${stats.maxTroopers}</strong>
      </div>
      <div class="stat-box">
        <span>TOTAL DAMAGE</span>
        <strong>${Math.round(stats.totalDamage).toLocaleString()}</strong>
      </div>
      <div class="stat-box">
        <span>HIGHEST CRIT</span>
        <strong style="color:#fde047">${stats.highestCrit > 0 ? Math.round(stats.highestCrit).toLocaleString() : '—'}</strong>
        <small>${escapeHtml(overcritNote)}</small>
      </div>
      <div class="stat-box">
        <span>RUN SCRAP</span>
        <strong style="color:#fb923c">⚙ ${Math.floor(stats.scrapCollected).toLocaleString()}</strong>
      </div>
      <div class="stat-box">
        <span>ELAPSED TIME</span>
        <strong>${formatTime(stats.elapsedSeconds)}</strong>
        <small>${Math.round(stats.zoneProgress * 100)}% zone</small>
      </div>
      <div class="stat-box">
        <span>HOSTILES SLAIN</span>
        <strong>${stats.kills.toLocaleString()}</strong>
        <small>${stats.cratesBroken} crates · ${stats.gatesFlipped} gates</small>
      </div>
    `;

    const meta = RARITY_TABLE[weapon.rarity];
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

    summarySquad.innerHTML = `
      <div class="summary-squad-title">ACTIVE WINGMEN &amp; ORBITAL DRONES (${squadUnits.length}/4)</div>
      <div class="summary-squad-list">${squadListHtml}</div>
    `;

    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');
    overlayDraft.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlaySummary.classList.remove('hidden');
  }

  const engine = new LootLaneEngine(canvas, {
    onHudUpdate: updateHud,
    onLootToast: showToast,
    onDraftTrigger: showDraftModal,
    onRunEnd: showRunEnd,
  });

  function applyBalancePatch(patch: Partial<BalanceConfig>): void {
    engine.debugApplyBalance(patch);
  }

  function beginRun(): void {
    engine.audio.unlock();
    lastWeaponAffixKey = '';
    lastSlotsKey = '';
    setDebugOpen(false);
    overlayStart.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlaySummary.classList.add('hidden');
    overlayDraft.classList.add('hidden');
    hudTop.classList.remove('hidden');
    hudBottom.classList.remove('hidden');
    lastTrooperCount = BALANCE.startingTroopers;
    lastVeteranCount = 0;
    squadChip.classList.remove('is-gain', 'is-vet-burst');
    engine.startNewRun();
  }

  function openPauseModal(): void {
    if (engine.state !== 'playing') return;
    setDebugOpen(false);
    engine.setPaused(true);
    const hud = engine.getHudSnapshot();
    const critPct = Math.round(hud.critChanceTotal * 100);
    const effPwr =
      hud.veteranCount > 0 ? ` · ${hud.effectiveFirepowerTroopers.toFixed(1)} PWR` : '';
    pauseStats.innerHTML = `
      <div>PHASE: <strong>${escapeHtml(hud.phaseLabel)}</strong> (${formatTime(hud.elapsedSeconds)})</div>
      <div>PACK: <strong>x${hud.trooperCount}</strong>${hud.veteranCount > 0 ? ` (★${hud.veteranCount} Vet${effPwr})` : ''}</div>
      <div>TEAM DPS: <strong>${Math.round(hud.effectiveDps).toLocaleString()}</strong> (PACK: <strong>+${Math.round(hud.packDps).toLocaleString()}</strong>)</div>
      <div>CRIT: <strong>${critPct}%</strong> &nbsp;|&nbsp; SCRAP: <strong>⚙ ${Math.floor(hud.runScrap)}</strong></div>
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
  btnStart.addEventListener('click', beginRun);
  btnRetry.addEventListener('click', beginRun);
  btnRestartPause.addEventListener('click', beginRun);

  btnMute.addEventListener('click', () => {
    engine.audio.unlock();
    const muted = engine.audio.toggleMute();
    btnMute.textContent = muted ? '🔇' : '🔊';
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

  // Debug weapon spawn buttons
  const spawnWeaponBtns = Array.from(
    debugPanel.querySelectorAll<HTMLButtonElement>('[data-spawn-weapon]')
  );
  spawnWeaponBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const archetype = btn.dataset.spawnWeapon as WeaponArchetypeId | undefined;
      if (!archetype) return;
      engine.debugSpawnWeapon(archetype, selectedDebugRarity);
    });
  });

  // Debug encounter & trooper buttons
  btnDbgDraft.addEventListener('click', () => {
    setDebugOpen(false);
    engine.debugTriggerDraft();
  });

  btnDbgSpeeder.addEventListener('click', () => {
    engine.debugSpawnLootSpeeder();
  });

  btnDbgBoss.addEventListener('click', () => {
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

  // Keyboard shortcuts for desktop playtesting: F9 / ` toggles DEV drawer, Escape toggles Pause
  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9' || e.key === '`') {
      if (engine.state === 'playing' || debugOpen) {
        e.preventDefault();
        setDebugOpen(!debugOpen);
      }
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
  refreshBestStrip();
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
