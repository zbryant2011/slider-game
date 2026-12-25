import type { BalanceConfig } from '../types';

export const DEFAULT_BALANCE_CONFIG: BalanceConfig = {
  worldWidth: 420,
  worldHeight: 760,
  roadLeft: 34,
  roadRight: 386,
  playerY: 586,
  baseScrollSpeed: 245,
  heroBaseHp: 100,
  heroBaseShield: 60,
  shieldRegenDelay: 4.5,
  shieldRegenRate: 10,
  startingTroopers: 2,
  trooperSoftCap: 40,
  trooperHardCap: 80,
  condensationRatio: 10,
  maxVisibleTroopers: 18,
  formationSpread: 1.0,
  trooperFireRateMult: 0.72,
  trooperDamageMult: 0.34,
  veteranDamageBonus: 1.15,
  maxActiveBullets: 280,
  aggregateTrooperDamageNumbers: true,
  trooperDmgThrottleMs: 110,
  postDraftGraceSeconds: 0.6,
  zoneDurationSeconds: 185, // ~3m 05s highway + ~30-50s boss fight = ~3.5-4 min full zone run
};

/**
 * Live mutable playtest config referenced by engine & renderer.
 * Playtest debug panel (P1-7) can tune these knobs at runtime without rebuilds.
 */
export const BALANCE: BalanceConfig = { ...DEFAULT_BALANCE_CONFIG };

export function resetBalanceConfig(): void {
  Object.assign(BALANCE, DEFAULT_BALANCE_CONFIG);
}

export const WORLD_W = DEFAULT_BALANCE_CONFIG.worldWidth;
export const WORLD_H = DEFAULT_BALANCE_CONFIG.worldHeight;
export const ROAD_LEFT = DEFAULT_BALANCE_CONFIG.roadLeft;
export const ROAD_RIGHT = DEFAULT_BALANCE_CONFIG.roadRight;
export const ROAD_W = ROAD_RIGHT - ROAD_LEFT;
export const ROAD_CENTER = WORLD_W / 2;
export const LANE_W = ROAD_W / 2;
export const PLAYER_Y = DEFAULT_BALANCE_CONFIG.playerY;
