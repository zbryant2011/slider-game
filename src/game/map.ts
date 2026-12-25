import { MAP_ROW_WEIGHTS, MAP_TOTAL_ROWS, NON_COMBAT_NODE_TYPES } from './config/map';
import type { MapNode, MapNodeType, SectorMap } from './types';

/** Deterministic PRNG (mulberry32) so maps are reproducible from their seed. */
export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isNonCombat(type: MapNodeType): boolean {
  return NON_COMBAT_NODE_TYPES.includes(type);
}

function pickWeightedType(
  weights: Partial<Record<MapNodeType, number>>,
  forbidden: Set<MapNodeType>,
  rng: () => number
): MapNodeType {
  const entries = (Object.entries(weights) as Array<[MapNodeType, number]>).filter(
    ([type, weight]) => weight > 0 && !forbidden.has(type)
  );
  if (entries.length === 0) return 'highway_clash';
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [type, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return type;
  }
  return entries[entries.length - 1][0];
}

function computeLanePos(col: number, count: number, jitter: number): number {
  if (count <= 1) return 0.54;
  const spanMin = 0.21;
  const spanMax = 0.87;
  const base = spanMin + (col / (count - 1)) * (spanMax - spanMin);
  return Math.max(0.19, Math.min(0.89, Math.round((base + jitter) * 1000) / 1000));
}

function wouldCross(
  edges: Array<[number, number]>,
  fromCol: number,
  toCol: number
): boolean {
  for (const [u, v] of edges) {
    if ((u < fromCol && v > toCol) || (u > fromCol && v < toCol)) {
      return true;
    }
  }
  return false;
}

function hasEdge(edges: Array<[number, number]>, fromCol: number, toCol: number): boolean {
  return edges.some(([u, v]) => u === fromCol && v === toCol);
}

/**
 * Generates a seeded 8-row branching highway DAG with guaranteed forward connectivity,
 * zero crossing edges, zero dead ends, and balanced strategic node placement (P2-2 / P3-Act).
 */
export function generateSectorMap(sector: number, seed: number): SectorMap {
  const rng = createSeededRng(seed + sector * 7919);
  const totalRows = MAP_TOTAL_ROWS;
  const rows: MapNode[][] = [];

  for (let row = 1; row <= totalRows; row++) {
    let count: number;
    if (row === 1) count = 1;
    else if (row === totalRows) count = 1;
    else if (row === totalRows - 1) count = 3;
    else count = rng() < 0.45 ? 4 : 3;

    const rowNodes: MapNode[] = [];
    for (let col = 0; col < count; col++) {
      const jitter = row === 1 || row === totalRows ? 0 : (rng() - 0.5) * 0.045;
      rowNodes.push({
        id: `s${sector}-r${row}-c${col}`,
        row,
        col,
        lanePos: computeLanePos(col, count, jitter),
        type: row === totalRows ? 'boss_interchange' : 'highway_clash',
        nextIds: [],
        prevIds: [],
        visited: false,
        cleared: false,
      });
    }
    rows.push(rowNodes);
  }

  // Wire monotonic non-crossing edges between adjacent rows
  for (let r = 0; r < rows.length - 1; r++) {
    const curr = rows[r];
    const next = rows[r + 1];
    const edges: Array<[number, number]> = [];

    if (next.length === 1) {
      // Converge every pre-boss stop onto the Boss Interchange
      for (let i = 0; i < curr.length; i++) {
        edges.push([i, 0]);
      }
    } else if (curr.length === 1) {
      // Fan out the single Row 1 On-Ramp cleanly into every Row 2 branch
      for (let j = 0; j < next.length; j++) {
        edges.push([0, j]);
      }
    } else {
      // Step 1: guaranteed non-crossing spine covering every node in curr and next
      let lastTo = 0;
      for (let i = 0; i < curr.length; i++) {
        const ideal = Math.round((i * (next.length - 1)) / Math.max(1, curr.length - 1));
        const toCol = Math.max(lastTo, Math.min(next.length - 1, ideal));
        edges.push([i, toCol]);
        lastTo = toCol;
      }

      // Ensure every node in `next` has at least one incoming edge without crossing
      for (let j = 0; j < next.length; j++) {
        if (edges.some(([, v]) => v === j)) continue;
        let bestFrom = 0;
        let bestDist = Infinity;
        for (let i = 0; i < curr.length; i++) {
          if (wouldCross(edges, i, j)) continue;
          const dist = Math.abs(curr[i].lanePos - next[j].lanePos);
          if (dist < bestDist) {
            bestDist = dist;
            bestFrom = i;
          }
        }
        if (!hasEdge(edges, bestFrom, j) && !wouldCross(edges, bestFrom, j)) {
          edges.push([bestFrom, j]);
        }
      }

      // Step 2: add tasteful diagonal forks where they won't cross
      const candidates: Array<[number, number]> = [];
      for (let i = 0; i < curr.length; i++) {
        for (let j = 0; j < next.length; j++) {
          if (hasEdge(edges, i, j)) continue;
          if (Math.abs(i - j) <= 1) {
            candidates.push([i, j]);
          }
        }
      }
      // Shuffle candidates deterministically
      for (let k = candidates.length - 1; k > 0; k--) {
        const swap = Math.floor(rng() * (k + 1));
        const tmp = candidates[k];
        candidates[k] = candidates[swap];
        candidates[swap] = tmp;
      }
      for (const [i, j] of candidates) {
        const outCount = edges.filter(([u]) => u === i).length;
        if (outCount >= 2) continue;
        if (rng() > 0.42) continue;
        if (!wouldCross(edges, i, j)) {
          edges.push([i, j]);
        }
      }
    }

    edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (const [u, v] of edges) {
      curr[u].nextIds.push(next[v].id);
      next[v].prevIds.push(curr[u].id);
    }
  }

  const allNodes = rows.flat();
  const byId = new Map<string, MapNode>(allNodes.map((n) => [n.id, n]));

  // Assign node types row by row obeying placement & anti-repeat rules
  for (let r = 0; r < rows.length; r++) {
    const rowNum = r + 1;
    const rowNodes = rows[r];

    if (rowNum === 1) {
      for (const n of rowNodes) n.type = 'highway_clash';
      continue;
    }
    if (rowNum === totalRows) {
      for (const n of rowNodes) n.type = 'boss_interchange';
      continue;
    }

    const band: 'early' | 'mid' | 'late' =
      rowNum <= 3 ? 'early' : rowNum <= 5 ? 'mid' : 'late';

    for (const n of rowNodes) {
      const forbidden = new Set<MapNodeType>();
      if (rowNum === 2) forbidden.add('elite_convoy');
      for (const prevId of n.prevIds) {
        const prev = byId.get(prevId);
        if (prev && isNonCombat(prev.type)) {
          forbidden.add(prev.type);
        }
      }
      n.type = pickWeightedType(MAP_ROW_WEIGHTS[band], forbidden, rng);
    }
  }

  // Helper to place a guaranteed type on a specific row without violating non-combat adjacency
  const ensureTypeOnRow = (rowIndex: number, type: MapNodeType, protectedCols: Set<number>): number => {
    const rowNodes = rows[rowIndex];
    const existing = rowNodes.findIndex((n) => n.type === type);
    if (existing >= 0) return existing;

    const validCols = rowNodes
      .map((_, idx) => idx)
      .filter((idx) => {
        if (protectedCols.has(idx)) return false;
        const n = rowNodes[idx];
        const prevConflict = n.prevIds.some((id) => byId.get(id)?.type === type);
        const nextConflict = n.nextIds.some((id) => byId.get(id)?.type === type);
        return !prevConflict && !nextConflict;
      });

    const pool =
      validCols.length > 0
        ? validCols
        : rowNodes.map((_, idx) => idx).filter((idx) => !protectedCols.has(idx));
    if (pool.length === 0) return -1;
    const chosenCol = pool[Math.floor(rng() * pool.length)];
    rowNodes[chosenCol].type = type;
    const placed = rowNodes[chosenCol];
    for (const id of [...placed.prevIds, ...placed.nextIds]) {
      const neighbor = byId.get(id);
      if (neighbor && neighbor.type === type && neighbor.row !== 4 && neighbor.row !== totalRows - 1) {
        neighbor.type = 'highway_clash';
      }
    }
    return chosenCol;
  };

  // Row 4 (index 3): guaranteed Chop Shop & Service Bay (Mid-Act Pit)
  const midProtected = new Set<number>();
  const midShop = ensureTypeOnRow(3, 'chop_shop', midProtected);
  if (midShop >= 0) midProtected.add(midShop);
  ensureTypeOnRow(3, 'service_bay', midProtected);

  // Row 7 (index 6, Pre-Boss): guaranteed Service Bay & Chop Shop (Pre-Boss Pit)
  const preProtected = new Set<number>();
  const preBay = ensureTypeOnRow(totalRows - 2, 'service_bay', preProtected);
  if (preBay >= 0) preProtected.add(preBay);
  ensureTypeOnRow(totalRows - 2, 'chop_shop', preProtected);

  // Guarantee variety strictly across non-pit rows (indices 1, 2, 4, 5 — Rows 2, 3, 5, 6)
  const nonPitIndices = [1, 2, 4, 5];
  const nonPitNodes = nonPitIndices.flatMap((idx) => rows[idx] ?? []);
  const hasType = (t: MapNodeType) => nonPitNodes.some((n) => n.type === t);
  if (!hasType('vault_heist')) {
    const targetIdx = rows[2].some((n) => n.type === 'highway_clash') ? 2 : 4;
    const protectedCols = new Set(
      rows[targetIdx]
        .map((n, idx) => (n.type === 'glitch_signal' ? idx : -1))
        .filter((idx) => idx >= 0)
    );
    ensureTypeOnRow(targetIdx, 'vault_heist', protectedCols);
  }
  if (!hasType('glitch_signal')) {
    const targetIdx = rows[1].some((n) => n.type === 'highway_clash') ? 1 : 4;
    const protectedCols = new Set(
      rows[targetIdx]
        .map((n, idx) => (n.type === 'vault_heist' ? idx : -1))
        .filter((idx) => idx >= 0)
    );
    ensureTypeOnRow(targetIdx, 'glitch_signal', protectedCols);
  }
  let eliteCount = nonPitNodes.filter((n) => n.type === 'elite_convoy').length;
  for (const rowIdx of [2, 4, 5]) {
    if (eliteCount >= 2) break;
    if (!rows[rowIdx].some((n) => n.type === 'elite_convoy')) {
      const clashCol = rows[rowIdx].findIndex((n) => n.type === 'highway_clash');
      if (clashCol >= 0) {
        rows[rowIdx][clashCol].type = 'elite_convoy';
        eliteCount++;
      }
    }
  }

  // Final adjacency repair pass: guarantee zero identical adjacent non-combat nodes
  for (const node of allNodes) {
    if (!isNonCombat(node.type)) continue;
    for (const nextId of node.nextIds) {
      const next = byId.get(nextId);
      if (next && next.type === node.type) {
        // Prefer flipping whichever node is NOT on guaranteed pit rows 4 or 7
        const target = next.row === 4 || next.row === totalRows - 1 ? node : next;
        target.type = 'highway_clash';
      }
    }
  }

  return {
    sector,
    seed,
    totalRows,
    nodes: allNodes,
    currentNodeId: null,
    visitedPath: [],
  };
}

export function getMapNode(map: SectorMap, nodeId: string): MapNode | undefined {
  return map.nodes.find((n) => n.id === nodeId);
}

/** Returns the set of node IDs the player can currently select and travel to next. */
export function getSelectableNodeIds(map: SectorMap): Set<string> {
  if (!map.currentNodeId) {
    return new Set(map.nodes.filter((n) => n.row === 1).map((n) => n.id));
  }
  const current = getMapNode(map, map.currentNodeId);
  if (!current) return new Set();
  return new Set(current.nextIds);
}

/** Returns every node reachable forward from the current selectable exits (including selectable nodes). */
export function getReachableNodeIds(map: SectorMap): Set<string> {
  const reachable = new Set<string>();
  const queue = Array.from(getSelectableNodeIds(map));
  const byId = new Map<string, MapNode>(map.nodes.map((n) => [n.id, n]));
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    const node = byId.get(id);
    if (!node) continue;
    for (const nextId of node.nextIds) {
      if (!reachable.has(nextId)) queue.push(nextId);
    }
  }
  return reachable;
}

/** Marks a node as visited/cleared and advances the map cursor. */
export function markMapNodeCleared(map: SectorMap, nodeId: string): void {
  const node = getMapNode(map, nodeId);
  if (!node) return;
  node.visited = true;
  node.cleared = true;
  map.currentNodeId = node.id;
  if (!map.visitedPath.includes(node.id)) {
    map.visitedPath.push(node.id);
  }
}

/** Structural integrity checker used by automated map verification. */
export function validateSectorMap(map: SectorMap): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const byId = new Map<string, MapNode>(map.nodes.map((n) => [n.id, n]));
  const rows = new Map<number, MapNode[]>();
  for (const node of map.nodes) {
    const list = rows.get(node.row) ?? [];
    list.push(node);
    rows.set(node.row, list);
  }

  if (map.totalRows !== 8) {
    errors.push(`Expected totalRows to be 8, got ${map.totalRows}`);
  }
  const row1 = rows.get(1) ?? [];
  const row4 = rows.get(4) ?? [];
  const row7 = rows.get(7) ?? [];
  const bossRow = rows.get(map.totalRows) ?? [];
  if (row1.length === 0) errors.push('Row 1 has no nodes');
  if (row1.some((n) => n.type !== 'highway_clash')) {
    errors.push('Row 1 contains non-highway_clash node');
  }
  if (bossRow.length !== 1 || bossRow[0].type !== 'boss_interchange') {
    errors.push('Final row must be a single boss_interchange');
  }

  // Forward reachability from Row 1
  const reachableFromStart = new Set<string>();
  const stack = row1.map((n) => n.id);
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (reachableFromStart.has(id)) continue;
    reachableFromStart.add(id);
    const node = byId.get(id);
    if (!node) {
      errors.push(`Dangling edge target: ${id}`);
      continue;
    }
    for (const nextId of node.nextIds) stack.push(nextId);
  }
  for (const node of map.nodes) {
    if (!reachableFromStart.has(node.id)) {
      errors.push(`Unreachable node from Row 1: ${node.id}`);
    }
  }

  // Backward reachability from Boss Interchange (no dead ends)
  if (bossRow.length === 1) {
    const canReachBoss = new Set<string>();
    const backStack = [bossRow[0].id];
    while (backStack.length > 0) {
      const id = backStack.pop()!;
      if (canReachBoss.has(id)) continue;
      canReachBoss.add(id);
      const node = byId.get(id);
      if (!node) continue;
      for (const prevId of node.prevIds) backStack.push(prevId);
    }
    for (const node of map.nodes) {
      if (!canReachBoss.has(node.id)) {
        errors.push(`Dead-end node (cannot reach boss): ${node.id}`);
      }
    }
  }

  // Non-crossing edges check between every pair of adjacent rows
  for (let r = 1; r < map.totalRows; r++) {
    const curr = rows.get(r) ?? [];
    const edges: Array<[number, number]> = [];
    for (const node of curr) {
      for (const nextId of node.nextIds) {
        const target = byId.get(nextId);
        if (!target || target.row !== r + 1) {
          errors.push(`Invalid edge ${node.id} -> ${nextId}`);
          continue;
        }
        edges.push([node.col, target.col]);
      }
    }
    for (let i = 0; i < edges.length; i++) {
      for (let j = i + 1; j < edges.length; j++) {
        const [u1, v1] = edges[i];
        const [u2, v2] = edges[j];
        if ((u1 < u2 && v1 > v2) || (u1 > u2 && v1 < v2)) {
          errors.push(`Crossing edges on row ${r}: (${u1}->${v1}) x (${u2}->${v2})`);
        }
      }
    }
  }

  // No back-to-back identical non-combat nodes
  for (const node of map.nodes) {
    if (!isNonCombat(node.type)) continue;
    for (const prevId of node.prevIds) {
      const prev = byId.get(prevId);
      if (prev && prev.type === node.type) {
        errors.push(`Adjacent identical non-combat node ${node.type}: ${prev.id} -> ${node.id}`);
      }
    }
  }

  // Guaranteed Mid-Act Pit (Row 4) & Pre-Boss Pit (Row 7): both Chop Shop + Service Bay
  if (!row4.some((n) => n.type === 'chop_shop')) errors.push('Row 4 missing chop_shop');
  if (!row4.some((n) => n.type === 'service_bay')) errors.push('Row 4 missing service_bay');
  if (!row7.some((n) => n.type === 'service_bay')) errors.push('Row 7 missing service_bay');
  if (!row7.some((n) => n.type === 'chop_shop')) errors.push('Row 7 missing chop_shop');

  return { valid: errors.length === 0, errors };
}
