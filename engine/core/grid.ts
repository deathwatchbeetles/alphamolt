// 11×11 square grid, 8-way adjacency (Polytopia is a square grid rendered
// isometrically). Tiles are indexed y*W + x.

export const W = 11;
export const H = 11;
export const SIZE = W * H;

export function xy(i: number): [number, number] {
  return [i % W, Math.floor(i / W)];
}
export function idx(x: number, y: number): number {
  return y * W + x;
}
export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < W && y >= 0 && y < H;
}

const NEIGHBOR_CACHE: number[][] = [];
for (let i = 0; i < SIZE; i++) {
  const [x, y] = xy(i);
  const ns: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      if (inBounds(x + dx, y + dy)) ns.push(idx(x + dx, y + dy));
    }
  NEIGHBOR_CACHE.push(ns);
}

export function neighbors(i: number): number[] {
  return NEIGHBOR_CACHE[i];
}

export function chebyshev(a: number, b: number): number {
  const [ax, ay] = xy(a);
  const [bx, by] = xy(b);
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

// 180-degree rotation, for point-symmetric (fair) maps.
export function rot180(i: number): number {
  return SIZE - 1 - i;
}

// BFS movement range over passable tiles. Returns map dest -> distance,
// excluding the origin. `passable(i)` decides entry; `stopAt(i)` marks tiles
// that can be entered but not moved through (e.g. zones of control).
export function reachable(
  from: number,
  range: number,
  passable: (i: number) => boolean,
  stopAt?: (i: number) => boolean,
): Map<number, number> {
  const dist = new Map<number, number>();
  dist.set(from, 0);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    const d = dist.get(cur)!;
    if (d >= range) continue;
    if (cur !== from && stopAt && stopAt(cur)) continue;
    for (const n of neighbors(cur)) {
      if (!dist.has(n) && passable(n)) {
        dist.set(n, d + 1);
        queue.push(n);
      }
    }
  }
  dist.delete(from);
  return dist;
}
