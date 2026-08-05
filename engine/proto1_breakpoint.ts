// PROTO 1 — BREAKPOINT. Damage is dealt to resolve, not bodies. A unit at zero
// resolve routs, and routing is contagious to adjacent friendlies. Armies are
// not destroyed; they shatter.

import type { BaseAction, BaseState, PlayerId, Proto, Terminal } from "./core/types.ts";
import { SIZE, W, H, idx, xy, chebyshev, neighbors, reachable, rot180 } from "./core/grid.ts";
import { seedRng } from "./core/prng.ts";
import { genTerrain, deployTiles } from "./core/mapgen.ts";
import { hashState } from "./core/hash.ts";

type Kind = "line" | "shock";
const STATS: Record<Kind, { power: number; move: number; maxResolve: number }> = {
  line: { power: 1, move: 1, maxResolve: 12 },
  shock: { power: 2, move: 2, maxResolve: 8 },
};

interface Unit {
  id: number;
  owner: PlayerId;
  kind: Kind;
  pos: number;
  resolve: number;
  routed: boolean;
  acted: boolean;
}

export interface S1 extends BaseState {
  terrain: string;
  units: Unit[];
  hq: [number, number];
}

export type A1 =
  | { type: "move"; unit: number; to: number }
  | { type: "attack"; unit: number; target: number; via?: number }
  | { type: "rally"; unit: number; target: number }
  | { type: "end" };

const ARMY: Kind[] = ["line", "line", "line", "line", "line", "line", "line", "line", "shock", "shock"];

function unitsAt(units: Unit[], pos: number): Unit | undefined {
  return units.find((u) => u.pos === pos);
}
function terrainBonus(terrain: string, pos: number): number {
  return terrain[pos] === "f" ? 1 : 0;
}
function alive(s: S1, p: PlayerId): Unit[] {
  return s.units.filter((u) => u.owner === p);
}
function steady(s: S1, p: PlayerId): Unit[] {
  return s.units.filter((u) => u.owner === p && !u.routed);
}

// Apply resolve damage with rout cascade. Mutates the (freshly copied) units
// array in place; returns list of ids destroyed (attacked while routed handled
// by caller). Cascade: on rout, adjacent friendlies lose 2, in unit-id order.
function damageResolve(units: Unit[], targetId: number, dmg: number): void {
  const queue: Array<[number, number]> = [[targetId, dmg]];
  while (queue.length) {
    const [uid, d] = queue.shift()!;
    const u = units.find((x) => x.id === uid);
    if (!u || u.routed) continue;
    u.resolve -= d;
    if (u.resolve <= 0) {
      u.resolve = 0;
      u.routed = true;
      const shaken = units
        .filter((v) => v.owner === u.owner && !v.routed && v.id !== u.id && chebyshev(v.pos, u.pos) <= 1)
        .sort((a, b) => a.id - b.id);
      for (const v of shaken) queue.push([v.id, 2]);
    }
  }
}

function fleeStep(s: S1, u: Unit, occupied: Set<number>): number {
  // One step toward own home edge (y=0 for P0, y=H-1 for P1); deterministic.
  const [, y] = xy(u.pos);
  const goalY = u.owner === 0 ? 0 : H - 1;
  let best = u.pos;
  let bestScore = Math.abs(y - goalY) * 1000 + u.pos;
  for (const n of neighbors(u.pos)) {
    if (s.terrain[n] === "~" || occupied.has(n)) continue;
    const [, ny] = xy(n);
    const score = Math.abs(ny - goalY) * 1000 + n;
    if (score < bestScore) {
      bestScore = score;
      best = n;
    }
  }
  return best;
}

function init(seed: number): S1 {
  let rng = seedRng(seed * 4 + 1);
  const [terrain, rng2] = genTerrain(rng, { forestPct: 0.14, lakes: 2, clearRows: [0, 1, H - 2, H - 1] });
  rng = rng2;
  const hq: [number, number] = [idx(5, 0), rot180(idx(5, 0))];
  const p0Tiles = deployTiles(terrain, [0, 1], ARMY.length + 1).filter((t) => t !== hq[0]).slice(0, ARMY.length);
  const units: Unit[] = [];
  let id = 0;
  ARMY.forEach((kind, k) => {
    const pos0 = p0Tiles[k % p0Tiles.length];
    units.push({ id: id++, owner: 0, kind, pos: pos0, resolve: STATS[kind].maxResolve, routed: false, acted: false });
    units.push({ id: id++, owner: 1, kind, pos: rot180(pos0), resolve: STATS[kind].maxResolve, routed: false, acted: false });
  });
  // Resolve any deploy collisions deterministically (shouldn't occur, but safe).
  const seen = new Set<number>();
  for (const u of units) {
    while (seen.has(u.pos)) u.pos = (u.pos + 1) % SIZE;
    seen.add(u.pos);
  }
  return { proto: "1", seed, rng, round: 0, turnPlayer: 0, terrain, units, hq };
}

function legalActions(s: S1, p: PlayerId): A1[] {
  if (s.turnPlayer !== p) return [];
  const acts: A1[] = [];
  // Reduced first turn for the first player (first-mover damping).
  if (s.round === 0 && p === 0 && s.units.filter((u) => u.owner === 0 && u.acted).length >= 5) return [{ type: "end" }];
  const occ = new Set(s.units.map((u) => u.pos));
  for (const u of s.units) {
    if (u.owner !== p || u.routed || u.acted) continue;
    const st = STATS[u.kind];
    const passable = (i: number) => s.terrain[i] !== "~" && !occ.has(i);
    const moves = reachable(u.pos, st.move, passable);
    for (const [to] of moves) acts.push({ type: "move", unit: u.id, to });
    // Attacks: adjacent enemies; shock may charge an enemy at distance 2 via a
    // reachable free tile adjacent to the target (lowest-index landing).
    for (const e of s.units) {
      if (e.owner === p) continue;
      const d = chebyshev(u.pos, e.pos);
      if (d === 1) acts.push({ type: "attack", unit: u.id, target: e.id });
      else if (u.kind === "shock" && d === 2) {
        const landings = [...moves.keys()].filter((t) => chebyshev(t, e.pos) === 1).sort((a, b) => a - b);
        if (landings.length) acts.push({ type: "attack", unit: u.id, target: e.id, via: landings[0] });
      }
    }
    // Rally adjacent routed friendly.
    for (const f of s.units) {
      if (f.owner === p && f.routed && chebyshev(u.pos, f.pos) === 1) acts.push({ type: "rally", unit: u.id, target: f.id });
    }
  }
  acts.push({ type: "end" });
  return acts;
}

function applyAction(s: S1, a: A1): S1 {
  const units = s.units.map((u) => ({ ...u }));
  const next: S1 = { ...s, units };
  if (a.type === "move") {
    const u = units.find((x) => x.id === a.unit)!;
    u.pos = a.to;
    u.acted = true;
  } else if (a.type === "attack") {
    const u = units.find((x) => x.id === a.unit)!;
    const e = units.find((x) => x.id === a.target)!;
    if (a.via !== undefined) u.pos = a.via;
    u.acted = true;
    if (e.routed) {
      // Riding down a broken unit destroys it.
      next.units = units.filter((x) => x.id !== e.id);
    } else {
      const flank = units.filter(
        (v) => v.owner === u.owner && !v.routed && v.id !== u.id && chebyshev(v.pos, e.pos) <= 1,
      ).length;
      const dmg = Math.max(1, STATS[u.kind].power + Math.min(2, flank) - terrainBonus(s.terrain, e.pos));
      damageResolve(units, e.id, dmg);
      const eAfter = units.find((x) => x.id === e.id)!;
      if (!eAfter.routed) {
        const retal = Math.max(0, STATS[e.kind].power - terrainBonus(s.terrain, u.pos));
        if (retal > 0) damageResolve(units, u.id, retal);
      }
    }
  } else if (a.type === "rally") {
    const u = units.find((x) => x.id === a.unit)!;
    const f = units.find((x) => x.id === a.target)!;
    u.acted = true;
    f.routed = false;
    f.resolve = 3;
    f.acted = true;
  } else {
    // End turn: hand over, then run the incoming player's upkeep.
    const p = s.turnPlayer;
    const incoming = (1 - p) as PlayerId;
    next.turnPlayer = incoming;
    if (p === 1) next.round = s.round + 1;
    // Routed units of incoming player: destroyed if adjacent to enemy steady,
    // else flee two steps toward home edge.
    const destroyed = new Set<number>();
    for (const u of units.filter((x) => x.owner === incoming && x.routed).sort((a2, b2) => a2.id - b2.id)) {
      const caught = units.some((e) => e.owner !== incoming && !e.routed && chebyshev(e.pos, u.pos) <= 1);
      if (caught) {
        destroyed.add(u.id);
        continue;
      }
      for (let step = 0; step < 2; step++) {
        const occ = new Set(units.filter((x) => !destroyed.has(x.id)).map((x) => x.pos));
        occ.delete(u.pos);
        u.pos = fleeStep(next, u, occ);
      }
    }
    next.units = units.filter((x) => !destroyed.has(x.id));
    // Banner fallen: an enemy on your HQ makes the whole army bleed resolve.
    const bannerFallen = next.units.some((e) => e.owner !== incoming && !e.routed && e.pos === s.hq[incoming]);
    if (bannerFallen) {
      for (const u of [...next.units].filter((x) => x.owner === incoming && !x.routed).sort((a2, b2) => a2.id - b2.id)) {
        const live = next.units.find((x) => x.id === u.id);
        if (live && !live.routed) damageResolve(next.units, live.id, 1);
      }
      for (const u of next.units) if (u.owner === incoming) u.acted = false;
    } else {
      // Steady units of incoming player recover.
      for (const u of next.units) {
        if (u.owner !== incoming) continue;
        u.acted = false;
        if (u.routed) continue;
        const nearEnemy = next.units.some((e) => e.owner !== incoming && !e.routed && chebyshev(e.pos, u.pos) <= 1);
        if (!nearEnemy) {
          u.resolve = Math.min(STATS[u.kind].maxResolve, u.resolve + 1 + (chebyshev(u.pos, s.hq[incoming]) <= 1 ? 1 : 0));
        }
      }
    }
  }
  return next;
}

function isTerminal(s: S1): Terminal {
  // No flag win: seizing the enemy banner drains their whole army's resolve
  // (see end-turn upkeep). Armies don't lose flags here — they break.
  const st0 = steady(s, 0).length;
  const st1 = steady(s, 1).length;
  if (st0 < 3 && st1 < 3) return { done: true, reason: "mutual collapse" };
  if (st1 < 3) return { done: true, winner: 0, reason: "army broken" };
  if (st0 < 3) return { done: true, winner: 1, reason: "army broken" };
  if (s.round >= proto1.maxRounds) {
    const r0 = steady(s, 0).reduce((a, u) => a + u.resolve, 0);
    const r1 = steady(s, 1).reduce((a, u) => a + u.resolve, 0);
    if (r0 === r1) return { done: true, reason: "time" };
    return { done: true, winner: r0 > r1 ? 0 : 1, reason: "time" };
  }
  return { done: false };
}

function side(s: S1, p: PlayerId): number {
  let v = 0;
  const enemyHq = s.hq[1 - p];
  for (const u of s.units) {
    if (u.owner !== p) continue;
    if (u.routed) {
      v += 1;
      continue;
    }
    v += u.resolve + 4;
    v -= 0.25 * chebyshev(u.pos, enemyHq);
    // Pressure: friendly pairs adjacent to the same enemy = flanking threats.
    for (const e of s.units)
      if (e.owner !== p && !e.routed && chebyshev(u.pos, e.pos) <= 1) v += 0.3;
  }
  return v;
}

function evaluate(s: S1, p: PlayerId): number {
  return side(s, p) - side(s, (1 - p) as PlayerId);
}

function render(s: S1, viewer: PlayerId | "omniscient"): string {
  const cells: string[] = [];
  for (let i = 0; i < SIZE; i++) {
    const c = s.terrain[i];
    cells.push(c === "~" ? " ~" : c === "f" ? " f" : " .");
  }
  cells[s.hq[0]] = "H0";
  cells[s.hq[1]] = "H1";
  for (const u of s.units) {
    const letter = u.kind === "line" ? (u.owner === 0 ? "L" : "l") : u.owner === 0 ? "S" : "s";
    cells[u.pos] = letter + (u.routed ? "!" : String(u.resolve));
  }
  let out = `BREAKPOINT  round ${s.round}  to move: P${s.turnPlayer}\n`;
  out += "   " + [...Array(W)].map((_, x) => String(x).padStart(2)).join(" ") + "\n";
  for (let y = 0; y < H; y++) {
    out += String(y).padStart(2) + " " + [...Array(W)].map((_, x) => cells[idx(x, y)]).join(" ") + "\n";
  }
  for (const p of [0, 1] as PlayerId[]) {
    const st = steady(s, p);
    const rt = alive(s, p).length - st.length;
    out += `P${p}: ${st.length} steady (resolve ${st.reduce((a, u) => a + u.resolve, 0)}), ${rt} routed. Breaks below 3 steady.\n`;
  }
  out += "L/S=P0 line/shock, l/s=P1 (digit=resolve, !=routed). f=forest(+1 def), ~=water. H0/H1=HQs.\n";
  return out;
}

function describeAction(s: S1, a: A1): string {
  const name = (id: number) => {
    const u = s.units.find((x) => x.id === id)!;
    const [x, y] = xy(u.pos);
    return `${u.kind === "line" ? "Line" : "Shock"}#${id}@(${x},${y})`;
  };
  if (a.type === "move") {
    const [x, y] = xy(a.to);
    return `Move ${name(a.unit)} -> (${x},${y})`;
  }
  if (a.type === "attack") return `Attack ${name(a.target)} with ${name(a.unit)}${a.via !== undefined ? " (charge)" : ""}`;
  if (a.type === "rally") return `Rally ${name(a.target)} with ${name(a.unit)}`;
  return "End turn";
}

export const proto1: Proto<S1, A1> = {
  key: "1",
  name: "BREAKPOINT",
  tagline: "morale contagion — armies shatter, they don't die",
  maxRounds: 40,
  init,
  currentPlayer: (s) => s.turnPlayer,
  legalActions,
  applyAction,
  observableState: (s) => s, // full information in this prototype
  isTerminal,
  evaluate,
  hash: (s) => hashState(s),
  render,
  describeAction,
};
