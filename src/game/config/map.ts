import type { MapNodeType } from '../types';

export const MAP_TOTAL_ROWS = 8;

export interface MapNodeMeta {
  type: MapNodeType;
  label: string;
  shortLabel: string;
  icon: string;
  color: string;
  glow: string;
  subtitle: string;
  isCombat: boolean;
}

export const MAP_NODE_META: Record<MapNodeType, MapNodeMeta> = {
  highway_clash: {
    type: 'highway_clash',
    label: 'Highway Clash',
    shortLabel: 'CLASH',
    icon: '⚔',
    color: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.34)',
    subtitle: '56s combat highway · Scrap & weapon crates',
    isCombat: true,
  },
  elite_convoy: {
    type: 'elite_convoy',
    label: 'Elite Convoy',
    shortLabel: 'ELITE',
    icon: '☠',
    color: '#f43f8e',
    glow: 'rgba(244, 63, 142, 0.38)',
    subtitle: '64s Mini-Boss escort · Rare+ reward draft',
    isCombat: true,
  },
  vault_heist: {
    type: 'vault_heist',
    label: 'Vault Heist',
    shortLabel: 'VAULT',
    icon: '💎',
    color: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.38)',
    subtitle: '36s gold rush · 2× Scrap, dual Speeders & Gold Gates',
    isCombat: true,
  },
  chop_shop: {
    type: 'chop_shop',
    label: 'Chop Shop',
    shortLabel: 'SHOP',
    icon: '🔧',
    color: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.36)',
    subtitle: 'Spend Scrap · Gear, slots & rerolls',
    isCombat: false,
  },
  service_bay: {
    type: 'service_bay',
    label: 'Service Bay',
    shortLabel: 'BAY',
    icon: '⚡',
    color: '#22c55e',
    glow: 'rgba(34, 197, 94, 0.36)',
    subtitle: 'Exclusive Bay · Full Overhaul, Masterwork Forge or +3 Base',
    isCombat: false,
  },
  glitch_signal: {
    type: 'glitch_signal',
    label: 'Glitch Signal',
    shortLabel: 'EVENT',
    icon: '?',
    color: '#c084fc',
    glow: 'rgba(192, 132, 252, 0.38)',
    subtitle: 'Random event · Upgrade choices & trade-offs',
    isCombat: false,
  },
  boss_interchange: {
    type: 'boss_interchange',
    label: 'Boss Interchange',
    shortLabel: 'BOSS',
    icon: '👑',
    color: '#ff7b00',
    glow: 'rgba(255, 123, 0, 0.48)',
    subtitle: 'Act Boss · High-tier Boss Relic + Lv+2 Legendary',
    isCombat: true,
  },
};

export const NON_COMBAT_NODE_TYPES: readonly MapNodeType[] = [
  'chop_shop',
  'service_bay',
  'glitch_signal',
];

export const MAP_ROW_WEIGHTS: Record<
  'early' | 'mid' | 'late',
  Partial<Record<MapNodeType, number>>
> = {
  early: {
    highway_clash: 48,
    glitch_signal: 24,
    vault_heist: 12,
    service_bay: 8,
    chop_shop: 8,
  },
  mid: {
    highway_clash: 28,
    elite_convoy: 22,
    glitch_signal: 16,
    vault_heist: 14,
    chop_shop: 10,
    service_bay: 10,
  },
  late: {
    highway_clash: 26,
    elite_convoy: 26,
    vault_heist: 14,
    glitch_signal: 14,
    chop_shop: 10,
    service_bay: 10,
  },
};
