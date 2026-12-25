export interface VersionManifest {
  buildId: string;
  shortSha: string;
  builtAt: string;
}

export interface AutoUpdaterOptions {
  stageEl: HTMLElement;
  isSafeToAutoReload: () => boolean;
  onToast?: (text: string, color: string) => void;
}

export interface AutoUpdaterHandle {
  checkForUpdate: (manual?: boolean) => Promise<void>;
  applyPendingUpdate: (forceCacheBust?: boolean) => void;
  currentBuildId: string;
  currentShortSha: string;
}

const STORAGE_LAST_AUTO_RELOAD = 'lootlane_updater_last_reload';
const AUTO_CHECK_COOLDOWN_MS = 15_000;
const AUTO_CHECK_INTERVAL_MS = 120_000;
const LOOP_GUARD_WINDOW_MS = 60_000;

interface ReloadRecord {
  buildId: string;
  ts: number;
}

function readReloadRecord(): ReloadRecord | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_LAST_AUTO_RELOAD);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReloadRecord>;
    if (typeof parsed.buildId === 'string' && typeof parsed.ts === 'number') {
      return { buildId: parsed.buildId, ts: parsed.ts };
    }
  } catch {
    // Ignore storage access errors in private browsing
  }
  return null;
}

function writeReloadRecord(buildId: string): void {
  try {
    sessionStorage.setItem(
      STORAGE_LAST_AUTO_RELOAD,
      JSON.stringify({ buildId, ts: Date.now() })
    );
  } catch {
    // Ignore storage access errors
  }
}

function isHttpOrigin(): boolean {
  return window.location.protocol === 'http:' || window.location.protocol === 'https:';
}

function canAutoReloadTo(targetBuildId: string): boolean {
  if (import.meta.env.DEV) return false;

  try {
    const currentUrl = new URL(window.location.href);
    if (currentUrl.searchParams.get('v') === targetBuildId) {
      return false;
    }
  } catch {
    // Continue to session guard
  }

  const last = readReloadRecord();
  if (last && last.buildId === targetBuildId && Date.now() - last.ts < LOOP_GUARD_WINDOW_MS) {
    return false;
  }

  return true;
}

function navigateToBuild(targetBuildId: string, forceCacheBust = false): void {
  try {
    const nextUrl = new URL(window.location.href);
    const alreadyOnParam = nextUrl.searchParams.get('v') === targetBuildId;
    nextUrl.searchParams.set('v', targetBuildId);
    if (forceCacheBust || alreadyOnParam) {
      nextUrl.searchParams.set('r', Date.now().toString(36));
    } else {
      nextUrl.searchParams.delete('r');
    }
    window.location.replace(nextUrl.toString());
  } catch {
    window.location.reload();
  }
}

async function fetchRemoteManifest(): Promise<VersionManifest | null> {
  if (!isHttpOrigin()) return null;

  try {
    const url = `./version.json?t=${Date.now()}`;
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;

    const data = (await res.json()) as Partial<VersionManifest>;
    if (typeof data.buildId !== 'string' || data.buildId.length === 0) {
      return null;
    }

    return {
      buildId: data.buildId,
      shortSha:
        typeof data.shortSha === 'string' && data.shortSha.length > 0
          ? data.shortSha
          : data.buildId.slice(0, 7),
      builtAt: typeof data.builtAt === 'string' ? data.builtAt : '',
    };
  } catch {
    return null;
  }
}

export function initAutoUpdater(options: AutoUpdaterOptions): AutoUpdaterHandle {
  const currentBuildId = __APP_BUILD_ID__;
  const currentShortSha = __APP_SHORT_SHA__;

  let pendingUpdate: VersionManifest | null = null;
  let checking = false;
  let lastAutoCheckAt = 0;

  // Populate optional build version labels & manual check buttons if present in DOM
  const buildTagEl = document.getElementById('build-version-tag');
  if (buildTagEl) {
    buildTagEl.textContent = `BUILD ${currentShortSha}`;
    buildTagEl.title = `Build ${currentBuildId}${__APP_BUILT_AT__ ? ` (${__APP_BUILT_AT__})` : ''}`;
  }

  const startCheckBtn = document.getElementById('btn-check-update-start') as HTMLButtonElement | null;
  const pauseCheckBtn = document.getElementById('btn-check-update-pause') as HTMLButtonElement | null;

  // Create floating update banner dynamically inside game stage
  const banner = document.createElement('div');
  banner.id = 'update-banner';
  banner.className = 'update-banner hidden';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');

  const bannerAction = document.createElement('button');
  bannerAction.type = 'button';
  bannerAction.className = 'update-banner-action';

  const bannerLabel = document.createElement('span');
  bannerLabel.className = 'update-banner-label';

  const bannerCta = document.createElement('span');
  bannerCta.className = 'update-banner-cta';
  bannerCta.textContent = 'TAP TO RELOAD';

  bannerAction.append(bannerLabel, bannerCta);

  const bannerDismiss = document.createElement('button');
  bannerDismiss.type = 'button';
  bannerDismiss.className = 'update-banner-dismiss';
  bannerDismiss.setAttribute('aria-label', 'Dismiss update notice');
  bannerDismiss.textContent = '✕';

  banner.append(bannerAction, bannerDismiss);
  options.stageEl.appendChild(banner);

  // Stop touch/pointer events on the banner from moving the hero on the canvas underneath
  banner.addEventListener('pointerdown', (e) => e.stopPropagation());
  banner.addEventListener('touchstart', (e) => e.stopPropagation());

  function setManualStatus(text: string): void {
    if (startCheckBtn) startCheckBtn.textContent = text;
    if (pauseCheckBtn) pauseCheckBtn.textContent = text.toUpperCase();
  }

  function resetManualLabels(): void {
    if (pendingUpdate) {
      if (startCheckBtn) startCheckBtn.textContent = `Reload update (${pendingUpdate.shortSha})`;
      if (pauseCheckBtn) pauseCheckBtn.textContent = `RELOAD UPDATE (${pendingUpdate.shortSha})`;
    } else {
      if (startCheckBtn) startCheckBtn.textContent = 'Check for update';
      if (pauseCheckBtn) pauseCheckBtn.textContent = 'CHECK FOR UPDATE';
    }
  }

  function showUpdateBanner(remote: VersionManifest): void {
    bannerLabel.textContent = `NEW BUILD ${remote.shortSha}`;
    banner.classList.remove('hidden');
    resetManualLabels();
  }

  function applyPendingUpdate(forceCacheBust = false): void {
    if (!pendingUpdate) return;
    writeReloadRecord(pendingUpdate.buildId);
    navigateToBuild(pendingUpdate.buildId, forceCacheBust);
  }

  bannerAction.addEventListener('click', () => {
    applyPendingUpdate(true);
  });

  bannerDismiss.addEventListener('click', () => {
    banner.classList.add('hidden');
  });

  async function checkForUpdate(manual = false): Promise<void> {
    if (checking) return;

    const now = Date.now();
    if (!manual && now - lastAutoCheckAt < AUTO_CHECK_COOLDOWN_MS) {
      return;
    }

    if (!isHttpOrigin()) {
      if (manual) {
        setManualStatus('Offline build');
        window.setTimeout(resetManualLabels, 2200);
      }
      return;
    }

    checking = true;
    if (!manual) lastAutoCheckAt = now;
    if (manual) setManualStatus('Checking...');

    try {
      const remote = await fetchRemoteManifest();
      if (!remote) {
        if (manual) {
          setManualStatus('Check failed');
          options.onToast?.('Could not reach update server', '#f97316');
          window.setTimeout(resetManualLabels, 2200);
        }
        return;
      }

      if (remote.buildId === currentBuildId) {
        if (manual) {
          setManualStatus(`Up to date (${currentShortSha})`);
          options.onToast?.(`Already on latest build (${currentShortSha})`, '#22d3ee');
          window.setTimeout(resetManualLabels, 2400);
        }
        return;
      }

      // Newer build detected
      pendingUpdate = remote;

      const safeNow = options.isSafeToAutoReload();
      if (safeNow && (manual || canAutoReloadTo(remote.buildId))) {
        writeReloadRecord(remote.buildId);
        navigateToBuild(remote.buildId, manual);
        return;
      }

      // Mid-run (or loop-guarded): notify non-intrusively without interrupting gameplay
      showUpdateBanner(remote);
      if (manual) {
        options.onToast?.(`Update ${remote.shortSha} ready — tap to reload`, '#22d3ee');
      }
    } finally {
      checking = false;
    }
  }

  startCheckBtn?.addEventListener('click', () => {
    if (pendingUpdate) {
      applyPendingUpdate(true);
    } else {
      void checkForUpdate(true);
    }
  });

  pauseCheckBtn?.addEventListener('click', () => {
    if (pendingUpdate) {
      applyPendingUpdate(true);
    } else {
      void checkForUpdate(true);
    }
  });

  // Check immediately on startup
  void checkForUpdate(false);

  // Re-check whenever user switches back to the standalone PWA from background
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  });

  // Re-check on iOS Safari back-forward cache restores
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      void checkForUpdate(false);
    }
  });

  // Periodic background check while active
  window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      void checkForUpdate(false);
    }
  }, AUTO_CHECK_INTERVAL_MS);

  return {
    checkForUpdate,
    applyPendingUpdate,
    currentBuildId,
    currentShortSha,
  };
}
