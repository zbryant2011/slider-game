import type { BalanceConfig } from '../types';

export const DEFAULT_BALANCE_CONFIG: BalanceConfig = {
  worldWidth: 420,
  worldHeight: 760,
  roadLeft: 34,
  roadRight: 386,
  playerY: 586,
  baseScrollSpeed: 175,
  laneSpeedScale: 0.9, // slightly slower lane so the denser hordes stay readable
  gateClaimMode: 'on_hit',
  enemyConvergeY: 325, // only Bomb-Bots & the Mini-Boss home in below this line; mobs stay in lane
  enemyAttackInterval: 0.85,
  enemyDensityMult: 1.0,
  maxActiveEnemies: 40,
  fillerIntervalScale: 0.75,
  fillerMinInterval: 1.15,
  powerLanePicketChance: 0,
  enemyBreachInterval: 2.4,
  enemyBreachDamageMult: 0.45,
  heroBaseHp: 120,
  heroBaseShield: 80,
  shieldRegenDelay: 3.6,
  shieldRegenRate: 14,
  startingTroopers: 2,
  trooperSoftCap: 20,
  trooperHardCap: 100,
  condensationRatio: 10,
  maxVisibleTroopers: 20,
  formationSpread: 1.0,
  trooperFireRateMult: 0.72,
  trooperDamageMult: 0.2,
  veteranDamageBonus: 1.12,
  maxActiveBullets: 560,
  aggregateTrooperDamageNumbers: true,
  aggregateRapidHits: true,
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
export const LANE_COUNT = 3;
export const LANE_W = ROAD_W / LANE_COUNT;
export const PLAYER_Y = DEFAULT_BALANCE_CONFIG.playerY;

export function getLaneLeft(lane: 0 | 1 | 2): number {
  return ROAD_LEFT + lane * LANE_W;
}

export function getLaneCenter(lane: 0 | 1 | 2): number {
  return ROAD_LEFT + (lane + 0.5) * LANE_W;
}
