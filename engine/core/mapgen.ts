// Seeded, point-symmetric (180°-rotation fair) terrain generation.
// Terrain is a 121-char string: '.' plain, 'f' forest, '~' water.

import { SIZE, W, xy, rot180, neighbors } from "./grid.ts";
import { rngInt, rngNext } from "./prng.ts";

export interface TerrainOpts {
  forestPct?: number; // chance per tile (mirrored)
  lakes?: number; // number of lake seeds (mirrored)
  clearRows?: number[]; // rows forced to plain (deploy zones)
}

export function genTerrain(rng0: number, opts: TerrainOpts): [string, number] {
  let rng = rng0;
  const t: string[] = new Array(SIZE).fill(".");
  const half = Math.floor(SIZE / 2);
  const clear = new Set<number>();
  for (const row of opts.clearRows ?? []) {
    for (let x = 0; x < W; x++) {
      const i = row * W + x;
      clear.add(i);
      clear.add(rot180(i));
    }
  }

  // Lakes: seed + short random growth, mirrored.
  for (let l = 0; l < (opts.lakes ?? 0); l++) {
    let seedTile: number;
    [seedTile, rng] = rngInt(rng, half);
    let blob = [seedTile];
    let growth: number;
    [growth, rng] = rngInt(rng, 3);
    for (let g = 0; g < 2 + growth; g++) {
      const frontier = blob[blob.length - 1];
      const ns = neighbors(frontier);
      let pick: number;
      [pick, rng] = rngInt(rng, ns.length);
      blob.push(ns[pick]);
    }
    for (const b of blob) {
      if (clear.has(b) || clear.has(rot180(b))) continue;
      t[b] = "~";
      t[rot180(b)] = "~";
    }
  }

  // Forests, mirrored.
  const pct = opts.forestPct ?? 0;
  for (let i = 0; i < half; i++) {
    if (t[i] !== "." || clear.has(i)) continue;
    let v: number;
    [v, rng] = rngNext(rng);
    if (v < pct) {
      t[i] = "f";
      if (t[rot180(i)] === ".") t[rot180(i)] = "f";
    }
  }
  return [t.join(""), rng];
}

// Pick n deterministic deployment tiles inside given rows, spread across the row,
// skipping water. Player 1 gets the 180°-rotated mirror of player 0.
export function deployTiles(terrain: string, rows: number[], n: number): number[] {
  const out: number[] = [];
  const candidates: number[] = [];
  for (const row of rows)
    for (let x = 0; x < W; x++) {
      const i = row * W + x;
      if (terrain[i] !== "~") candidates.push(i);
    }
  // Spread: take evenly spaced candidates.
  for (let k = 0; k < n; k++) {
    const j = Math.floor(((k + 0.5) * candidates.length) / n);
    out.push(candidates[Math.min(j, candidates.length - 1)]);
  }
  return out;
}

export function tileGlyph(c: string): string {
  return c === "~" ? "~" : c === "f" ? "f" : ".";
}

export { xy };
