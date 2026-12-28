import type { CombatNodeKind, ElementId, Rarity, WeaponArchetypeId } from './types';

export const STORAGE_TELEMETRY_LOGS = 'lootlane_telemetry_v1';
const TELEMETRY_VERSION = 1;
const MAX_TELEMETRY_RECORDS = 150;

/**
 * Raw per-node telemetry metrics captured live inside GameEngine during a combat node.
 */
export interface NodeTelemetrySample {
  effectiveDpsStart: number;
  effectiveDpsEnd: number;
  packDpsEnd: number;
  troopersStart: number;
  troopersPeak: number;
  troopersEnd: number;
  heroHpStart: number;
  heroHpEnd: number;
  heroMaxHp: number;
  bulletsFiredHero: number;
  bulletsFiredTrooper: number;
  bulletsFiredAlly: number;
  bulletsHit: number;
  overkillDamage: number;
  enemiesSpawned: number;
  enemiesKilled: number;
  enemiesLeaked: number;
  avgEnemyMaxHp: number;
  ttkMedianSec: number;
  ttkMeanSec: number;
  ttkP90Sec: number;
  avgEnemyAliveTimeSec: number;
  peakConcurrentEnemies: number;
  avgConcurrentEnemies: number;
  idleNoEnemySec: number;
  idleNoHitSec: number;
  hpDamageTaken: number;
  shieldDamageTaken: number;
  hitsTakenCount: number;
  shieldBreaksCount: number;
  bossMaxHp: number;
  bossFightDurationSec: number;
  bossDamageDealt: number;
}

/**
 * Full persisted telemetry row for one completed combat node (grouped by runId).
 * Designed for direct CSV export and data-driven progression/tuning analysis.
 */
export interface NodeTelemetryRecord {
  runId: string;
  nodeSeq: number;
  timestampIso: string;
  runnerId: string;
  heatLevel: number;
  sector: number;
  depth: number;
  nodeKind: CombatNodeKind;
  outcome: 'victory' | 'defeat';
  durationSec: number;

  // Player Loadout & Power
  weaponArchetype: WeaponArchetypeId;
  weaponRarity: Rarity;
  weaponElement: ElementId | 'kinetic';
  weaponLevel: number;
  weaponDps: number;
  effectiveDpsStart: number;
  effectiveDpsEnd: number;
  packDpsEnd: number;
  troopersStart: number;
  troopersPeak: number;
  troopersEnd: number;
  wingmenCount: number;
  dronesCount: number;
  augmentCount: number;
  relicCount: number;
  damageMult: number;
  fireRateMult: number;
  critChancePct: number;

  // Firepower & Efficiency
  bulletsFiredTotal: number;
  bulletsFiredHero: number;
  bulletsFiredTrooper: number;
  bulletsFiredAlly: number;
  bulletsPerSec: number;
  bulletsHit: number;
  hitRatePct: number;
  totalDamageDealt: number;
  actualDps: number;
  dpsUtilizationPct: number;
  overkillDamage: number;
  overkillRatioPct: number;

  // Enemy Pacing, TTK & Feel
  enemiesSpawned: number;
  enemiesKilled: number;
  enemiesLeaked: number;
  killsPerSec: number;
  avgEnemyMaxHp: number;
  powerToHpRatio: number;
  ttkMedianSec: number;
  ttkMeanSec: number;
  ttkP90Sec: number;
  avgEnemyAliveTimeSec: number;
  peakConcurrentEnemies: number;
  avgConcurrentEnemies: number;
  idleNoEnemySec: number;
  idleNoEnemyPct: number;
  idleNoHitSec: number;
  idleNoHitPct: number;
  activeCombatPct: number;

  // Tension & Survivability
  heroHpStart: number;
  heroHpEnd: number;
  heroMaxHp: number;
  heroHpPctEnd: number;
  hpDamageTaken: number;
  shieldDamageTaken: number;
  hitsTakenCount: number;
  shieldBreaksCount: number;

  // Boss & Economy
  bossMaxHp: number;
  bossFightDurationSec: number;
  bossDpsTaken: number;
  gatesFlipped: number;
  cratesBroken: number;
  vaultsCracked: number;
  combosTriggered: number;
  scrapEarnedNode: number;
  scrapBankEnd: number;
  permanentUpgradePicked: string;
}

interface TelemetryStoragePayload {
  version: number;
  records: NodeTelemetryRecord[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function loadTelemetryRecords(): NodeTelemetryRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_TELEMETRY_LOGS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<TelemetryStoragePayload>;
    if (!parsed || parsed.version !== TELEMETRY_VERSION || !Array.isArray(parsed.records)) {
      return [];
    }
    return parsed.records.slice(0, MAX_TELEMETRY_RECORDS);
  } catch {
    return [];
  }
}

function saveTelemetryRecords(records: NodeTelemetryRecord[]): void {
  try {
    const payload: TelemetryStoragePayload = {
      version: TELEMETRY_VERSION,
      records: records.slice(0, MAX_TELEMETRY_RECORDS),
    };
    localStorage.setItem(STORAGE_TELEMETRY_LOGS, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordNodeTelemetry(record: NodeTelemetryRecord): void {
  const existing = loadTelemetryRecords();
  // Store newest-first so slicing/filtering recent runs is trivial
  const next = [record, ...existing].slice(0, MAX_TELEMETRY_RECORDS);
  saveTelemetryRecords(next);
}

export function attachPermanentUpgradeToLastTelemetry(
  runId: string,
  sector: number,
  depth: number,
  upgradeLabel: string
): void {
  const records = loadTelemetryRecords();
  const target = records.find(
    (r) => r.runId === runId && r.sector === sector && r.depth === depth
  );
  if (!target) return;
  target.permanentUpgradePicked = upgradeLabel;
  saveTelemetryRecords(records);
}

export function clearTelemetryRecords(): void {
  try {
    localStorage.removeItem(STORAGE_TELEMETRY_LOGS);
  } catch {
    // Ignore storage errors
  }
}

export function getTelemetrySummaryStats(): { totalRuns: number; totalNodes: number } {
  const records = loadTelemetryRecords();
  const runIds = new Set(records.map((r) => r.runId));
  return { totalRuns: runIds.size, totalNodes: records.length };
}

/**
 * Returns telemetry rows belonging to the most recent `lastNRuns` distinct runs
 * (ordered chronologically oldest → newest for easy progression plotting).
 * Pass `lastNRuns <= 0` to include all stored runs.
 */
export function filterTelemetryByLastRuns(
  records: NodeTelemetryRecord[],
  lastNRuns: number
): NodeTelemetryRecord[] {
  if (records.length === 0) return [];
  if (lastNRuns <= 0) {
    return [...records].reverse();
  }
  const allowedRunIds = new Set<string>();
  for (const r of records) {
    allowedRunIds.add(r.runId);
    if (allowedRunIds.size >= lastNRuns) break;
  }
  return records.filter((r) => allowedRunIds.has(r.runId)).reverse();
}

export const TELEMETRY_CSV_COLUMNS: ReadonlyArray<keyof NodeTelemetryRecord> = [
  'runId',
  'nodeSeq',
  'timestampIso',
  'runnerId',
  'heatLevel',
  'sector',
  'depth',
  'nodeKind',
  'outcome',
  'durationSec',
  'weaponArchetype',
  'weaponRarity',
  'weaponElement',
  'weaponLevel',
  'weaponDps',
  'effectiveDpsStart',
  'effectiveDpsEnd',
  'packDpsEnd',
  'troopersStart',
  'troopersPeak',
  'troopersEnd',
  'wingmenCount',
  'dronesCount',
  'augmentCount',
  'relicCount',
  'damageMult',
  'fireRateMult',
  'critChancePct',
  'bulletsFiredTotal',
  'bulletsFiredHero',
  'bulletsFiredTrooper',
  'bulletsFiredAlly',
  'bulletsPerSec',
  'bulletsHit',
  'hitRatePct',
  'totalDamageDealt',
  'actualDps',
  'dpsUtilizationPct',
  'overkillDamage',
  'overkillRatioPct',
  'enemiesSpawned',
  'enemiesKilled',
  'enemiesLeaked',
  'killsPerSec',
  'avgEnemyMaxHp',
  'powerToHpRatio',
  'ttkMedianSec',
  'ttkMeanSec',
  'ttkP90Sec',
  'avgEnemyAliveTimeSec',
  'peakConcurrentEnemies',
  'avgConcurrentEnemies',
  'idleNoEnemySec',
  'idleNoEnemyPct',
  'idleNoHitSec',
  'idleNoHitPct',
  'activeCombatPct',
  'heroHpStart',
  'heroHpEnd',
  'heroMaxHp',
  'heroHpPctEnd',
  'hpDamageTaken',
  'shieldDamageTaken',
  'hitsTakenCount',
  'shieldBreaksCount',
  'bossMaxHp',
  'bossFightDurationSec',
  'bossDpsTaken',
  'gatesFlipped',
  'cratesBroken',
  'vaultsCracked',
  'combosTriggered',
  'scrapEarnedNode',
  'scrapBankEnd',
  'permanentUpgradePicked',
];

function escapeCsvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportTelemetryCsv(records: NodeTelemetryRecord[]): string {
  const header = TELEMETRY_CSV_COLUMNS.join(',');
  const lines = records.map((row) =>
    TELEMETRY_CSV_COLUMNS.map((col) => escapeCsvCell(row[col])).join(',')
  );
  return [header, ...lines].join('\n');
}

/**
 * Generates an agent-friendly plain-text telemetry report containing:
 * 1) High-level Act-by-Act progression & game-feel digest
 * 2) Automated tuning flags (e.g. instant melt TTK, high idle %, zero threat)
 * 3) Complete raw CSV table for quantitative analysis
 */
export function exportTelemetryReportText(records: NodeTelemetryRecord[]): string {
  const runCount = new Set(records.map((r) => r.runId)).size;
  const lines: string[] = [
    '============================================================',
    'LOOT LANE // PROGRESSION & GAME-FEEL TELEMETRY EXPORT',
    `Exported At: ${new Date().toISOString()}`,
    `Included Runs: ${runCount} | Total Combat Nodes: ${records.length}`,
    '============================================================',
    '',
  ];

  if (records.length === 0) {
    lines.push('No combat node telemetry recorded yet. Complete at least one combat node to populate logs.');
    return lines.join('\n');
  }

  // Group by Act (sector)
  const byAct = new Map<number, NodeTelemetryRecord[]>();
  for (const r of records) {
    const arr = byAct.get(r.sector) ?? [];
    arr.push(r);
    byAct.set(r.sector, arr);
  }

  lines.push('--- ACT-BY-ACT PROGRESSION & FEEL DIGEST ---');
  const sortedActs = Array.from(byAct.keys()).sort((a, b) => a - b);
  for (const act of sortedActs) {
    const rows = byAct.get(act)!;
    const avg = (fn: (r: NodeTelemetryRecord) => number) =>
      round2(rows.reduce((acc, r) => acc + fn(r), 0) / rows.length);

    lines.push(
      `ACT ${act} (${rows.length} nodes): ` +
        `EffDPS=${avg((r) => r.effectiveDpsEnd)} | ` +
        `AvgEnemyHP=${avg((r) => r.avgEnemyMaxHp)} | ` +
        `Power/HP=${avg((r) => r.powerToHpRatio)}x | ` +
        `MedTTK=${avg((r) => r.ttkMedianSec)}s | ` +
        `Overkill=${avg((r) => r.overkillRatioPct)}% | ` +
        `IdleNoHit=${avg((r) => r.idleNoHitPct)}% | ` +
        `Bullets/s=${avg((r) => r.bulletsPerSec)} | ` +
        `Kills/s=${avg((r) => r.killsPerSec)} | ` +
        `HpDmgTaken=${avg((r) => r.hpDamageTaken)} | ` +
        `ScrapEnd=${avg((r) => r.scrapBankEnd)}`
    );
  }

  // Diagnostic flags
  lines.push('');
  lines.push('--- AUTOMATED PROGRESSION DIAGNOSTICS ---');
  const flags: string[] = [];
  for (const act of sortedActs) {
    const rows = byAct.get(act)!;
    const avgTtk = rows.reduce((a, r) => a + r.ttkMedianSec, 0) / rows.length;
    const avgIdle = rows.reduce((a, r) => a + r.idleNoHitPct, 0) / rows.length;
    const avgOverkill = rows.reduce((a, r) => a + r.overkillRatioPct, 0) / rows.length;
    const avgHpDmg = rows.reduce((a, r) => a + r.hpDamageTaken, 0) / rows.length;
    if (avgTtk > 0 && avgTtk < 0.3) {
      flags.push(`[ACT ${act}] INSTANT MELT: Median TTK avg ${round2(avgTtk)}s (<0.30s) — enemy HP scaling is lagging behind player DPS.`);
    }
    if (avgOverkill > 35) {
      flags.push(`[ACT ${act}] HIGH OVERKILL: Avg overkill ratio ${round2(avgOverkill)}% — per-shot damage heavily exceeds enemy HP.`);
    }
    if (avgIdle > 35) {
      flags.push(`[ACT ${act}] HIGH IDLE TIME: ${round2(avgIdle)}% of node time spent without landing hits — consider denser waves or faster spawn pacing.`);
    }
    if (avgHpDmg < 2 && act >= 2) {
      flags.push(`[ACT ${act}] LOW THREAT: Avg HP damage taken is ${round2(avgHpDmg)} — enemies rarely break shields.`);
    }
  }
  if (flags.length === 0) {
    flags.push('No extreme progression outliers detected in this sample.');
  }
  lines.push(...flags);

  lines.push('');
  lines.push('--- RAW NODE TELEMETRY (CSV) ---');
  lines.push(exportTelemetryCsv(records));
  return lines.join('\n');
}

export function buildNodeTelemetryRecord(params: {
  runId: string;
  nodeSeq: number;
  runnerId: string;
  heatLevel: number;
  sector: number;
  depth: number;
  nodeKind: CombatNodeKind;
  victory: boolean;
  durationSec: number;
  weaponArchetype: WeaponArchetypeId;
  weaponRarity: Rarity;
  weaponElement: ElementId | null;
  weaponLevel: number;
  weaponDps: number;
  wingmenCount: number;
  dronesCount: number;
  augmentCount: number;
  relicCount: number;
  damageMult: number;
  fireRateMult: number;
  critChanceTotal: number;
  totalDamageDealt: number;
  gatesFlipped: number;
  cratesBroken: number;
  vaultsCracked: number;
  combosTriggered: number;
  scrapEarnedNode: number;
  scrapBankEnd: number;
  sample: NodeTelemetrySample;
}): NodeTelemetryRecord {
  const dur = Math.max(0.1, params.durationSec);
  const s = params.sample;
  const bulletsFiredTotal = s.bulletsFiredHero + s.bulletsFiredTrooper + s.bulletsFiredAlly;
  const actualDps = params.totalDamageDealt / dur;
  const idleNoEnemyPct = Math.min(100, (s.idleNoEnemySec / dur) * 100);
  const idleNoHitPct = Math.min(100, (s.idleNoHitSec / dur) * 100);

  return {
    runId: params.runId,
    nodeSeq: params.nodeSeq,
    timestampIso: new Date().toISOString(),
    runnerId: params.runnerId,
    heatLevel: params.heatLevel,
    sector: params.sector,
    depth: params.depth,
    nodeKind: params.nodeKind,
    outcome: params.victory ? 'victory' : 'defeat',
    durationSec: round2(params.durationSec),

    weaponArchetype: params.weaponArchetype,
    weaponRarity: params.weaponRarity,
    weaponElement: params.weaponElement ?? 'kinetic',
    weaponLevel: params.weaponLevel,
    weaponDps: Math.round(params.weaponDps),
    effectiveDpsStart: Math.round(s.effectiveDpsStart),
    effectiveDpsEnd: Math.round(s.effectiveDpsEnd),
    packDpsEnd: Math.round(s.packDpsEnd),
    troopersStart: s.troopersStart,
    troopersPeak: s.troopersPeak,
    troopersEnd: s.troopersEnd,
    wingmenCount: params.wingmenCount,
    dronesCount: params.dronesCount,
    augmentCount: params.augmentCount,
    relicCount: params.relicCount,
    damageMult: round2(params.damageMult),
    fireRateMult: round2(params.fireRateMult),
    critChancePct: round2(params.critChanceTotal * 100),

    bulletsFiredTotal,
    bulletsFiredHero: s.bulletsFiredHero,
    bulletsFiredTrooper: s.bulletsFiredTrooper,
    bulletsFiredAlly: s.bulletsFiredAlly,
    bulletsPerSec: round2(bulletsFiredTotal / dur),
    bulletsHit: s.bulletsHit,
    hitRatePct: bulletsFiredTotal > 0 ? round2((s.bulletsHit / bulletsFiredTotal) * 100) : 0,
    totalDamageDealt: Math.round(params.totalDamageDealt),
    actualDps: Math.round(actualDps),
    dpsUtilizationPct: s.effectiveDpsEnd > 0 ? round2((actualDps / s.effectiveDpsEnd) * 100) : 0,
    overkillDamage: Math.round(s.overkillDamage),
    overkillRatioPct:
      params.totalDamageDealt > 0
        ? round2((s.overkillDamage / params.totalDamageDealt) * 100)
        : 0,

    enemiesSpawned: s.enemiesSpawned,
    enemiesKilled: s.enemiesKilled,
    enemiesLeaked: s.enemiesLeaked,
    killsPerSec: round2(s.enemiesKilled / dur),
    avgEnemyMaxHp: Math.round(s.avgEnemyMaxHp),
    powerToHpRatio: s.avgEnemyMaxHp > 0 ? round2(s.effectiveDpsEnd / s.avgEnemyMaxHp) : 0,
    ttkMedianSec: round2(s.ttkMedianSec),
    ttkMeanSec: round2(s.ttkMeanSec),
    ttkP90Sec: round2(s.ttkP90Sec),
    avgEnemyAliveTimeSec: round2(s.avgEnemyAliveTimeSec),
    peakConcurrentEnemies: s.peakConcurrentEnemies,
    avgConcurrentEnemies: round2(s.avgConcurrentEnemies),
    idleNoEnemySec: round2(s.idleNoEnemySec),
    idleNoEnemyPct: round2(idleNoEnemyPct),
    idleNoHitSec: round2(s.idleNoHitSec),
    idleNoHitPct: round2(idleNoHitPct),
    activeCombatPct: round2(Math.max(0, 100 - idleNoEnemyPct)),

    heroHpStart: Math.round(s.heroHpStart),
    heroHpEnd: Math.round(s.heroHpEnd),
    heroMaxHp: Math.round(s.heroMaxHp),
    heroHpPctEnd: s.heroMaxHp > 0 ? round2((s.heroHpEnd / s.heroMaxHp) * 100) : 0,
    hpDamageTaken: Math.round(s.hpDamageTaken),
    shieldDamageTaken: Math.round(s.shieldDamageTaken),
    hitsTakenCount: s.hitsTakenCount,
    shieldBreaksCount: s.shieldBreaksCount,

    bossMaxHp: Math.round(s.bossMaxHp),
    bossFightDurationSec: round2(s.bossFightDurationSec),
    bossDpsTaken:
      s.bossFightDurationSec > 0 ? Math.round(s.bossDamageDealt / s.bossFightDurationSec) : 0,
    gatesFlipped: params.gatesFlipped,
    cratesBroken: params.cratesBroken,
    vaultsCracked: params.vaultsCracked,
    combosTriggered: params.combosTriggered,
    scrapEarnedNode: Math.round(params.scrapEarnedNode),
    scrapBankEnd: Math.round(params.scrapBankEnd),
    permanentUpgradePicked: '',
  };
}
