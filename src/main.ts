import './style.css';
import { LootLaneEngine } from './game/engine';
import { RARITY_TABLE } from './game/loot';
import { loadSprites } from './game/sprites';
import type { DraftOption, HudSnapshot, RunStats, Weapon } from './game/types';

const STORAGE_BEST_WAVE = 'lootlane_best_wave';
const STORAGE_BEST_SCORE = 'lootlane_best_score';

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
}

function readBest(): { wave: number; score: number } {
  try {
    return {
      wave: Number(localStorage.getItem(STORAGE_BEST_WAVE) || '0'),
      score: Number(localStorage.getItem(STORAGE_BEST_SCORE) || '0'),
    };
  } catch {
    return { wave: 0, score: 0 };
  }
}

function saveBest(wave: number, score: number): void {
  try {
    const curr = readBest();
    if (wave > curr.wave) localStorage.setItem(STORAGE_BEST_WAVE, String(wave));
    if (score > curr.score) localStorage.setItem(STORAGE_BEST_SCORE, String(score));
  } catch {
    // Ignore storage quota / sandbox restrictions
  }
}

function boot(): void {
  const canvas = getEl<HTMLCanvasElement>('game-canvas');
  const hudTop = getEl<HTMLElement>('hud-top');
  const hudBottom = getEl<HTMLElement>('hud-bottom');
  const hudWaveVal = getEl<HTMLElement>('hud-wave-val');
  const hudPhaseLabel = getEl<HTMLElement>('hud-phase-label');
  const hudScoreVal = getEl<HTMLElement>('hud-score-val');
  const hudProgressFill = getEl<HTMLElement>('hud-progress-fill');

  const weaponBadge = getEl<HTMLElement>('weapon-badge');
  const weaponRarityBar = getEl<HTMLElement>('weapon-rarity-bar');
  const weaponName = getEl<HTMLElement>('weapon-name');
  const weaponDps = getEl<HTMLElement>('weapon-dps');
  const weaponTier = getEl<HTMLElement>('weapon-tier');
  const weaponAffix = getEl<HTMLElement>('weapon-affix');
  const squadVal = getEl<HTMLElement>('squad-val');

  const lootToast = getEl<HTMLElement>('loot-toast');
  const overlayStart = getEl<HTMLElement>('overlay-start');
  const overlayDraft = getEl<HTMLElement>('overlay-draft');
  const overlayPause = getEl<HTMLElement>('overlay-pause');
  const overlayGameOver = getEl<HTMLElement>('overlay-gameover');

  const bestWaveVal = getEl<HTMLElement>('best-wave-val');
  const bestScoreVal = getEl<HTMLElement>('best-score-val');
  const draftKicker = getEl<HTMLElement>('draft-kicker');
  const draftChoices = getEl<HTMLElement>('draft-choices');
  const pauseStats = getEl<HTMLElement>('pause-stats');
  const gameoverStats = getEl<HTMLElement>('gameover-stats');
  const gameoverWeapon = getEl<HTMLElement>('gameover-weapon');

  const btnStart = getEl<HTMLButtonElement>('btn-start');
  const btnMute = getEl<HTMLButtonElement>('btn-mute');
  const btnPause = getEl<HTMLButtonElement>('btn-pause');
  const btnResume = getEl<HTMLButtonElement>('btn-resume');
  const btnRestartPause = getEl<HTMLButtonElement>('btn-restart-pause');
  const btnRetry = getEl<HTMLButtonElement>('btn-retry');

  let toastTimer: number | null = null;

  function refreshBestStrip(): void {
    const best = readBest();
    bestWaveVal.textContent = String(best.wave);
    bestScoreVal.textContent = best.score.toLocaleString();
  }

  function showToast(text: string, color: string): void {
    lootToast.textContent = text;
    lootToast.style.color = color;
    lootToast.style.borderColor = color;
    lootToast.classList.remove('hidden');
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      lootToast.classList.add('hidden');
    }, 2000);
  }

  function updateHud(hud: HudSnapshot): void {
    const meta = RARITY_TABLE[hud.weapon.rarity];
    hudWaveVal.textContent = String(hud.wave);
    hudPhaseLabel.textContent = hud.phaseLabel;
    hudScoreVal.textContent = hud.score.toLocaleString();
    hudProgressFill.style.width = `${Math.round(hud.waveProgress * 100)}%`;

    weaponBadge.dataset.rarity = hud.weapon.rarity;
    weaponRarityBar.style.background = meta.color;
    weaponName.textContent = hud.weapon.name;
    weaponDps.textContent = `${hud.effectiveTeamDps} DPS`;
    weaponTier.textContent = meta.label;
    weaponTier.style.color = meta.color;
    weaponAffix.textContent = hud.weapon.affixLabel;
    squadVal.textContent = String(hud.squadCount);
  }

  function showDraftModal(waveCleared: number, options: DraftOption[]): void {
    draftKicker.textContent = `BOSS DEFEATED // WAVE ${waveCleared} CLEAR`;
    draftChoices.innerHTML = '';

    options.forEach((opt) => {
      const meta = RARITY_TABLE[opt.rarity];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-option';
      card.style.borderLeftColor = meta.color;

      card.innerHTML = `
        <div class="draft-opt-head">
          <span class="draft-opt-badge" style="color:${meta.color};background:${meta.bgTint}">${opt.badge}</span>
        </div>
        <div class="draft-opt-title" style="color:${meta.color}">${opt.title}</div>
        <div class="draft-opt-sub">${opt.subtitle}</div>
        <div class="draft-opt-stats">
          ${opt.stats.map((s) => `<span class="draft-stat-chip">${s}</span>`).join('')}
        </div>
      `;

      card.addEventListener('click', () => {
        overlayDraft.classList.add('hidden');
        engine.selectDraftOption(opt);
      });
      draftChoices.appendChild(card);
    });

    overlayDraft.classList.remove('hidden');
  }

  function showGameOver(stats: RunStats, weapon: Weapon): void {
    saveBest(stats.wave, Math.floor(stats.score));
    refreshBestStrip();

    const meta = RARITY_TABLE[weapon.rarity];
    gameoverStats.innerHTML = `
      <div class="stat-box"><span>WAVE REACHED</span><strong>${stats.wave}</strong></div>
      <div class="stat-box"><span>SCORE</span><strong>${Math.floor(stats.score).toLocaleString()}</strong></div>
      <div class="stat-box"><span>ENEMIES SLAIN</span><strong>${stats.kills}</strong></div>
      <div class="stat-box"><span>HIGHEST CRIT</span><strong style="color:#fbbf24">${stats.highestCrit || '—'}</strong></div>
      <div class="stat-box"><span>PEAK SQUAD</span><strong style="color:#38bdf8">${stats.maxSquad}</strong></div>
      <div class="stat-box"><span>CRATES CRACKED</span><strong>${stats.cratesBroken}</strong></div>
    `;

    gameoverWeapon.style.borderLeftColor = meta.color;
    gameoverWeapon.innerHTML = `
      <div style="font-size:10px;letter-spacing:0.08em;color:${meta.color};font-weight:800">FINAL WEAPON • ${meta.label}</div>
      <div style="font-size:14px;font-weight:800;margin-top:2px">${weapon.name}</div>
      <div style="font-size:11px;color:#b0a392;margin-top:2px">${weapon.dps} Base DPS • ${weapon.affixLabel}</div>
    `;

    hudTop.classList.add('hidden');
    hudBottom.classList.add('hidden');
    overlayGameOver.classList.remove('hidden');
  }

  const engine = new LootLaneEngine(canvas, {
    onHudUpdate: updateHud,
    onLootToast: showToast,
    onBossDraft: showDraftModal,
    onGameOver: showGameOver,
  });

  function beginRun(): void {
    overlayStart.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayGameOver.classList.add('hidden');
    overlayDraft.classList.add('hidden');
    hudTop.classList.remove('hidden');
    hudBottom.classList.remove('hidden');
    engine.startNewRun();
  }

  btnStart.addEventListener('click', beginRun);
  btnRetry.addEventListener('click', beginRun);
  btnRestartPause.addEventListener('click', beginRun);

  btnMute.addEventListener('click', () => {
    engine.audio.unlock();
    const muted = engine.audio.toggleMute();
    btnMute.textContent = muted ? '🔇' : '🔊';
  });

  btnPause.addEventListener('click', () => {
    if (engine.state !== 'playing') return;
    engine.setPaused(true);
    const hud = engine.getHudSnapshot();
    pauseStats.innerHTML = `
      <div>WAVE: <strong>${hud.wave}</strong> &nbsp;|&nbsp; SQUAD: <strong>${hud.squadCount}</strong></div>
      <div>TEAM DPS: <strong>${hud.effectiveTeamDps}</strong> &nbsp;|&nbsp; SHIELD: <strong>${hud.armorShield}</strong></div>
      <div>MODS: +${Math.round((hud.mods.fireRateMult - 1) * 100)}% ROF • +${Math.round((hud.mods.damageMult - 1) * 100)}% DMG • +${Math.round(hud.mods.critChanceAdd * 100)}% CRIT</div>
    `;
    overlayPause.classList.remove('hidden');
  });

  btnResume.addEventListener('click', () => {
    overlayPause.classList.add('hidden');
    engine.setPaused(false);
  });

  // Boot sprites & animation loop
  refreshBestStrip();
  engine.startLoop();

  loadSprites()
    .then((bank) => {
      engine.setSprites(bank);
    })
    .catch((err) => {
      console.warn('Sprite preload fallback active:', err);
    });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
