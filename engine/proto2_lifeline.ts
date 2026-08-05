// PROTO 2 — LIFELINE. Supply traces from base through tiles free of enemy zone
// of control. Combat is feeble; encirclement is how armies die.

import type { BaseAction, BaseState, PlayerId, Proto, Terminal } from "./core/types.ts";
import { SIZE, W, H, idx, xy, chebyshev, neighbors, reachable, rot180 } from "./core/grid.ts";
import { seedRng } from "./core/prng.ts";
import { genTerrain, deployTiles } from "./core/mapgen.ts";
import { hashState } from "./core/hash.ts";

const MOVE = 2;
const MAX_HP = 5;
const N_UNITS = 8;

interface Unit {
  id: number;
  owner: PlayerId;
  pos: number;
  hp: number;
  acted: boolean;
}

export interface S2 extends BaseState {
  terrain: string;
  units: Unit[];
  bases: [number, number];
}

export type A2 =
  | { type: "move"; unit: number; to: number }
  | { type: "attack"; unit: number; target: number }
  | { type: "end" };

// Supply: BFS from own base. A tile carries supply if it is not water, not
// enemy-occupied, and either outside all enemy zones of control or occupied by
// a friendly unit (friendly presence negates ZOC on that tile).
export function supplySet(s: S2, p: PlayerId): Set<number> {
  const enemyZoc = new Set<number>();
  const friendly = new Set<number>();
  const enemyOcc = new Set<number>();
  for (const u of s.units) {
    if (u.owner === p) friendly.add(u.pos);
    else {
      enemyOcc.add(u.pos);
      for (const n of neighbors(u.pos)) enemyZoc.add(n);
    }
  }
  const ok = (i: number) =>
    s.terrain[i] !== "~" && !enemyOcc.has(i) && (!enemyZoc.has(i) || friendly.has(i));
  const seen = new Set<number>();
  const base = s.bases[p];
  if (!ok(base) && !friendly.has(base)) {
    // Base itself under ZOC without a garrison: supply can still originate if
    // base tile isn't enemy-occupied.
    if (enemyOcc.has(base)) return seen;
  }
  seen.add(base);
  const q = [base];
  while (q.length) {
    const cur = q.shift()!;
    for (const n of neighbors(cur)) {
      if (!seen.has(n) && ok(n)) {
        seen.add(n);
        q.push(n);
      }
    }
  }
  return seen;
}

function inSupply(s: S2, u: Unit, cache?: Map<PlayerId, Set<number>>): boolean {
  let set = cache?.get(u.owner);
  if (!set) {
    set = supplySet(s, u.owner);
    cache?.set(u.owner, set);
  }
  return set.has(u.pos);
}

function init(seed: number): S2 {
  let rng = seedRng(seed * 4 + 2);
  const [terrain, rng2] = genTerrain(rng, { forestPct: 0, lakes: 3, clearRows: [0, 1, H - 2, H - 1] });
  rng = rng2;
  const bases: [number, number] = [idx(5, 0), rot180(idx(5, 0))];
  const p0Tiles = deployTiles(terrain, [0, 1], N_UNITS + 1).filter((t) => t !== bases[0]).slice(0, N_UNITS);
  const units: Unit[] = [];
  let id = 0;
  for (const pos of p0Tiles) {
    units.push({ id: id++, owner: 0, pos, hp: MAX_HP, acted: false });
    units.push({ id: id++, owner: 1, pos: rot180(pos), hp: MAX_HP, acted: false });
  }
  return { proto: "2", seed, rng, round: 0, turnPlayer: 0, terrain, units, bases };
}

function legalActions(s: S2, p: PlayerId): A2[] {
  if (s.turnPlayer !== p) return [];
  const acts: A2[] = [];
  const occ = new Set(s.units.map((u) => u.pos));
  const enemyZoc = new Set<number>();
  for (const u of s.units)
    if (u.owner !== p) for (const n of neighbors(u.pos)) enemyZoc.add(n);
  const cache = new Map<PlayerId, Set<number>>();
  for (const u of s.units) {
    if (u.owner !== p || u.acted) continue;
    const passable = (i: number) => s.terrain[i] !== "~" && !occ.has(i);
    // Entering enemy ZOC halts movement.
    const moves = reachable(u.pos, MOVE, passable, (i) => enemyZoc.has(i));
    for (const [to] of moves) acts.push({ type: "move", unit: u.id, to });
    if (inSupply(s, u, cache)) {
      for (const e of s.units)
        if (e.owner !== p && chebyshev(u.pos, e.pos) === 1) acts.push({ type: "attack", unit: u.id, target: e.id });
    }
  }
  acts.push({ type: "end" });
  return acts;
}

function applyAction(s: S2, a: A2): S2 {
  const units = s.units.map((u) => ({ ...u }));
  const next: S2 = { ...s, units };
  if (a.type === "move") {
    const u = units.find((x) => x.id === a.unit)!;
    u.pos = a.to;
    u.acted = true;
  } else if (a.type === "attack") {
    const u = units.find((x) => x.id === a.unit)!;
    const e = units.find((x) => x.id === a.target)!;
    u.acted = true;
    const cache = new Map<PlayerId, Set<number>>();
    const defenderSupplied = inSupply(next, e, cache);
    e.hp -= defenderSupplied ? 1 : 2;
    if (e.hp <= 0) next.units = units.filter((x) => x.id !== e.id);
    else if (defenderSupplied) {
      u.hp -= 1;
      if (u.hp <= 0) next.units = next.units.filter((x) => x.id !== u.id);
    }
  } else {
    const p = s.turnPlayer;
    const incoming = (1 - p) as PlayerId;
    next.turnPlayer = incoming;
    if (p === 1) next.round = s.round + 1;
    // Attrition: incoming player's out-of-supply units lose 1 hp.
    const supplied = supplySet(next, incoming);
    next.units = next.units
      .map((u) => {
        if (u.owner !== incoming) return u;
        const starving = !supplied.has(u.pos);
        return { ...u, acted: false, hp: starving ? u.hp - 1 : u.hp };
      })
      .filter((u) => u.hp > 0);
  }
  return next;
}

function isTerminal(s: S2): Terminal {
  // No flag-capture win: seizing the enemy base cuts their supply at the
  // source, and starvation does the rest. Armies die; bases are plumbing.
  const n0 = s.units.filter((u) => u.owner === 0).length;
  const n1 = s.units.filter((u) => u.owner === 1).length;
  if (n0 === 0 && n1 === 0) return { done: true, reason: "mutual annihilation" };
  if (n1 === 0) return { done: true, winner: 0, reason: "army destroyed" };
  if (n0 === 0) return { done: true, winner: 1, reason: "army destroyed" };
  if (s.round >= proto2.maxRounds) {
    const h0 = s.units.filter((u) => u.owner === 0).reduce((a, u) => a + u.hp, 0);
    const h1 = s.units.filter((u) => u.owner === 1).reduce((a, u) => a + u.hp, 0);
    if (h0 === h1) return { done: true, reason: "time" };
    return { done: true, winner: h0 > h1 ? 0 : 1, reason: "time" };
  }
  return { done: false };
}

function side(s: S2, p: PlayerId, cache: Map<PlayerId, Set<number>>): number {
  let set = cache.get(p);
  if (!set) {
    set = supplySet(s, p);
    cache.set(p, set);
  }
  let v = 0;
  const enemyBase = s.bases[1 - p];
  for (const u of s.units) {
    if (u.owner !== p) continue;
    const supplied = set.has(u.pos);
    v += u.hp * 2 + (supplied ? 2 : -2);
    v -= 0.2 * chebyshev(u.pos, enemyBase);
  }
  // Supply breadth: how much of the map your network reaches (freedom to move).
  v += set.size * 0.05;
  // Base security: enemies bearing down on the base are an emergency.
  let dMin = 99;
  for (const u of s.units) if (u.owner !== p) dMin = Math.min(dMin, chebyshev(u.pos, s.bases[p]));
  v -= 1.2 * Math.max(0, 6 - dMin);
  return v;
}

function evaluate(s: S2, p: PlayerId): number {
  const cache = new Map<PlayerId, Set<number>>();
  return side(s, p, cache) - side(s, (1 - p) as PlayerId, cache);
}

function render(s: S2, viewer: PlayerId | "omniscient"): string {
  const cells: string[] = [];
  for (let i = 0; i < SIZE; i++) cells.push(s.terrain[i] === "~" ? " ~" : " .");
  cells[s.bases[0]] = "B0";
  cells[s.bases[1]] = "B1";
  const sup0 = supplySet(s, 0);
  const sup1 = supplySet(s, 1);
  for (const u of s.units) {
    const supplied = (u.owner === 0 ? sup0 : sup1).has(u.pos);
    const letter = u.owner === 0 ? (supplied ? "U" : "X") : supplied ? "u" : "x";
    cells[u.pos] = letter + String(u.hp);
  }
  let out = `LIFELINE  round ${s.round}  to move: P${s.turnPlayer}\n`;
  out += "   " + [...Array(W)].map((_, x) => String(x).padStart(2)).join(" ") + "\n";
  for (let y = 0; y < H; y++) out += String(y).padStart(2) + " " + [...Array(W)].map((_, x) => cells[idx(x, y)]).join(" ") + "\n";
  for (const p of [0, 1] as PlayerId[]) {
    const mine = s.units.filter((u) => u.owner === p);
    const oos = mine.filter((u) => !(p === 0 ? sup0 : sup1).has(u.pos)).length;
    out += `P${p}: ${mine.length} units, total hp ${mine.reduce((a, u) => a + u.hp, 0)}, ${oos} OUT OF SUPPLY (starving: -1hp/turn, can't attack)\n`;
  }
  out += "U=P0, u=P1 (digit=hp), X/x=out of supply. B0/B1=bases. ~=water. Enemy ZOC blocks supply paths.\n";
  return out;
}

function describeAction(s: S2, a: A2): string {
  const at = (id: number) => {
    const u = s.units.find((x) => x.id === id)!;
    const [x, y] = xy(u.pos);
    return `#${id}@(${x},${y})hp${u.hp}`;
  };
  if (a.type === "move") {
    const [x, y] = xy(a.to);
    return `Move ${at(a.unit)} -> (${x},${y})`;
  }
  if (a.type === "attack") return `Attack ${at(a.target)} with ${at(a.unit)}`;
  return "End turn";
}

export const proto2: Proto<S2, A2> = {
  key: "2",
  name: "LIFELINE",
  tagline: "supply severing — encirclement kills, assault only wounds",
  maxRounds: 40,
  init,
  currentPlayer: (s) => s.turnPlayer,
  legalActions,
  applyAction,
  observableState: (s) => s,
  isTerminal,
  evaluate,
  hash: (s) => hashState(s),
  render,
  describeAction,
};
