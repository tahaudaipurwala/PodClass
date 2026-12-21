import type { ConceptEdge, ConceptNode } from "../api/types";

export interface Placed {
  id: string;
  x: number; // centre
  y: number;
  width: number;
  height: number;
}

export const NODE_HEIGHT = 40;
const ROW_GAP = 90;
const COL_GAP = 24;
const MARGIN = 20;

export function nodeWidth(label: string): number {
  return Math.min(220, Math.max(80, label.length * 8 + 28));
}

/**
 * Rows by distance from the best-connected idea (breadth first, arrows treated as two-way); ideas with no link at all, or
 * in a separate cluster, start further rows. Deterministic, so the same map always looks the same.
 */
export function layoutMap(nodes: readonly ConceptNode[], edges: readonly ConceptEdge[]): { placed: Placed[]; width: number; height: number } {
  const neighbours = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    neighbours.get(e.from)?.push(e.to);
    neighbours.get(e.to)?.push(e.from);
  }
  const order = [...nodes].sort((a, b) => neighbours.get(b.id)!.length - neighbours.get(a.id)!.length || a.id.localeCompare(b.id, undefined, { numeric: true }));
  const rowOf = new Map<string, number>();
  let nextRow = 0;
  for (const start of order) {
    if (rowOf.has(start.id)) continue;
    rowOf.set(start.id, nextRow);
    let frontier = [start.id];
    let depth = nextRow;
    while (frontier.length > 0) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const n of neighbours.get(id)!) {
          if (!rowOf.has(n)) {
            rowOf.set(n, depth + 1);
            next.push(n);
          }
        }
      }
      frontier = next;
      if (next.length > 0) depth += 1;
    }
    nextRow = depth + 1;
  }
  const rows = new Map<number, ConceptNode[]>();
  for (const n of nodes) {
    const r = rowOf.get(n.id)!;
    rows.set(r, [...(rows.get(r) ?? []), n]);
  }
  const rowWidths = [...rows.entries()].map(([r, list]) => [r, list.reduce((w, n) => w + nodeWidth(n.label) + COL_GAP, -COL_GAP)] as const);
  const width = Math.max(320, ...rowWidths.map(([, w]) => w)) + MARGIN * 2;
  const placed: Placed[] = [];
  for (const [r, list] of rows) {
    const total = rowWidths.find(([k]) => k === r)![1];
    let x = (width - total) / 2;
    for (const n of list) {
      const w = nodeWidth(n.label);
      placed.push({ id: n.id, x: x + w / 2, y: MARGIN + NODE_HEIGHT / 2 + r * ROW_GAP, width: w, height: NODE_HEIGHT });
      x += w + COL_GAP;
    }
  }
  const lastRow = Math.max(0, ...rows.keys());
  return { placed, width, height: MARGIN * 2 + NODE_HEIGHT + lastRow * ROW_GAP };
}
