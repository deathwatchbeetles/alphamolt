// PROTO 3 — SIGNAL. Ten units, three command points. Un-commanded units keep
// executing their standing doctrine. You steer a machine that moves when you
// look away.

import type { BaseAction, BaseState, PlayerId, Proto, Terminal } from "./core/types.ts";
import { SIZE, W, H, idx, xy, chebyshev, neighbors, reachable, rot180 } from "./core/grid.ts";
import { seedRng } from "./core/prng.ts";
import { genTerrain, deployTiles } from "./core/mapgen.ts";
import { hashState } from "./core/hash.ts";

const MOVE = 2;
const MAX_HP = 3;
const N_UNITS = 10;
const CP_PER_TURN = 3;

type Doctrine = "advance" | "hold" | "screen";

interface Unit {
  id: number;
  owner: PlayerId;
  pos: number;
  hp: number;
  doctrine: Doctrine;
  ordered: boolean; // received a direct order this turn (skips doctrine step)
}

export interface S3 extends BaseState {
  terrain: string;
  units: Unit[];
  hq: [number, number];
  cp: number; // command points left for turnPlayer
}

export type A3 =
  | { type: "order"; unit: number; to: number; target?: number }
  | { type: "doctrine"; unit: number; doctrine: Doctrine }
  | { type: "end" };

function meleeDamage(units: Unit[], attacker: Unit, defender: Unit): number {
  const flank = units.some(
    (v) => v.owner === attacker.owner && v.id !== attacker.id && chebyshev(v.pos, defender.pos) <= 1,
  );
  return flank ? 2 : 1;
}

function resolveMelee(units: Unit[], attackerId: number, defenderId: number): Unit[] {
  const u = units.find((x) => x.id === attackerId)!;
  const e = units.find((x) => x.id === defenderId)!;
  e.hp -= meleeDamage(units, u, e);
  if (e.hp <= 0) return units.filter((x) => x.id !== e.id);
  u.hp -= 1; // retaliation
  if (u.hp <= 0) return units.filter((x) => x.id !== u.id);
  return units;
}

function init(seed: number): S3 {
  let rng = seedRng(seed * 4 + 3);
  const [terrain, rng2] = genTerrain(rng, { forestPct: 0.1, lakes: 2, clearRows: [0, 1, H - 2, H - 1] });
  rng = rng2;
  const hq: [number, number] = [idx(5, 0), rot180(idx(5, 0))];
  const p0Tiles = deployTiles(terrain, [0, 1], N_UNITS + 1).filter((t) => t !== hq[0]).slice(0, N_UNITS);
  const units: Unit[] = [];
  let id = 0;
  for (const pos of p0Tiles) {
    // The whole army starts under advance orders: the war has momentum you did
    // not choose; command points restrain or redirect it.
    units.push({ id: id++, owner: 0, pos, hp: MAX_HP, doctrine: "advance", ordered: false });
    units.push({ id: id++, owner: 1, pos: rot180(pos), hp: MAX_HP, doctrine: "advance", ordered: false });
  }
  // First player opens with a reduced turn (first-mover damping).
  return { proto: "3", seed, rng, round: 0, turnPlayer: 0, terrain, units, hq, cp: CP_PER_TURN - 1 };
}

function legalActions(s: S3, p: PlayerId): A3[] {
  if (s.turnPlayer !== p) return [];
  const acts: A3[] = [];
  if (s.cp > 0) {
    const occ = new Set(s.units.map((u) => u.pos));
    for (const u of s.units) {
      if (u.owner !== p || u.ordered) continue;
      const passable = (i: number) => s.terrain[i] !== "~" && !occ.has(i);
      const moves = reachable(u.pos, MOVE, passable);
      const landings = [u.pos, ...moves.keys()];
      for (const to of landings) {
        if (to !== u.pos) acts.push({ type: "order", unit: u.id, to });
        for (const e of s.units)
          if (e.owner !== p && chebyshev(to, e.pos) === 1) acts.push({ type: "order", unit: u.id, to, target: e.id });
      }
      for (const d of ["advance", "hold", "screen"] as Doctrine[])
        if (d !== u.doctrine) acts.push({ type: "doctrine", unit: u.id, doctrine: d });
    }
  }
  acts.push({ type: "end" });
  return acts;
}

// Deterministic doctrine execution for one unit. Mutates the units array copy.
function runDoctrine(s: S3, units: Unit[], u: Unit): Unit[] {
  const enemies = units.filter((e) => e.owner !== u.owner);
  if (enemies.length === 0) return units;
  const adjacent = enemies
    .filter((e) => chebyshev(e.pos, u.pos) === 1)
    .sort((a, b) => a.hp - b.hp || a.id - b.id);
  if (u.doctrine === "hold") {
    if (adjacent.length) return resolveMelee(units, u.id, adjacent[0].id);
    return units;
  }
  if (u.doctrine === "advance") {
    if (adjacent.length) return resolveMelee(units, u.id, adjacent[0].id);
    // One step toward nearest enemy (or enemy HQ if closer).
    const targets = enemies.map((e) => e.pos).concat([s.hq[1 - u.owner]]);
    let goal = targets[0];
    for (const t of targets) if (chebyshev(u.pos, t) < chebyshev(u.pos, goal) || (chebyshev(u.pos, t) === chebyshev(u.pos, goal) && t < goal)) goal = t;
    const occ = new Set(units.map((x) => x.pos));
    let best = u.pos;
    let bestScore = chebyshev(u.pos, goal) * 1000 + u.pos;
    for (const n of neighbors(u.pos)) {
      if (s.terrain[n] === "~" || occ.has(n)) continue;
      const sc = chebyshev(n, goal) * 1000 + n;
      if (sc < bestScore) {
        bestScore = sc;
        best = n;
      }
    }
    u.pos = best;
    return units;
  }
  // screen: back off if an enemy is adjacent.
  if (u.doctrine === "screen" && adjacent.length) {
    const occ = new Set(units.map((x) => x.pos));
    let best = u.pos;
    let bestScore = -Infinity;
    for (const n of neighbors(u.pos)) {
      if (s.terrain[n] === "~" || occ.has(n)) continue;
      const minD = Math.min(...enemies.map((e) => chebyshev(n, e.pos)));
      const sc = minD * 1000 - n;
      if (sc > bestScore) {
        bestScore = sc;
        best = n;
      }
    }
    if (Math.min(...enemies.map((e) => chebyshev(best, e.pos))) > 1) u.pos = best;
    return units;
  }
  return units;
}

function applyAction(s: S3, a: A3): S3 {
  let units = s.units.map((u) => ({ ...u }));
  const next: S3 = { ...s, units };
  if (a.type === "order") {
    const u = units.find((x) => x.id === a.unit)!;
    u.pos = a.to;
    u.ordered = true;
    next.cp = s.cp - 1;
    if (a.target !== undefined) next.units = resolveMelee(units, u.id, a.target);
  } else if (a.type === "doctrine") {
    const u = units.find((x) => x.id === a.unit)!;
    u.doctrine = a.doctrine;
    u.ordered = true;
    next.cp = s.cp - 1;
  } else {
    const p = s.turnPlayer;
    // Un-commanded units execute standing doctrine, in id order.
    for (const u of [...units].filter((x) => x.owner === p && !x.ordered).sort((x, y) => x.id - y.id)) {
      const live = units.find((x) => x.id === u.id);
      if (!live) continue; // died to retaliation earlier in the phase
      units = runDoctrine(next, units, live);
      next.units = units;
    }
    const incoming = (1 - p) as PlayerId;
    next.turnPlayer = incoming;
    if (p === 1) next.round = s.round + 1;
    // Decapitation: an enemy unit on your HQ throttles command to 1 CP.
    const decapitated = units.some((u) => u.owner === p && u.pos === s.hq[incoming]);
    next.cp = decapitated ? 1 : CP_PER_TURN;
    next.units = units.map((u) => (u.owner === p ? { ...u, ordered: false } : u));
  }
  return next;
}

function isTerminal(s: S3): Terminal {
  // No flag-capture win: occupying the enemy HQ decapitates their command
  // (CP falls to 1) but the war is decided by armies, not flags.
  const n0 = s.units.filter((u) => u.owner === 0).length;
  const n1 = s.units.filter((u) => u.owner === 1).length;
  if (n0 === 0 && n1 === 0) return { done: true, reason: "mutual annihilation" };
  if (n1 === 0) return { done: true, winner: 0, reason: "army destroyed" };
  if (n0 === 0) return { done: true, winner: 1, reason: "army destroyed" };
  if (s.round >= proto3.maxRounds) {
    const h0 = s.units.filter((u) => u.owner === 0).reduce((a, u) => a + u.hp, 0);
    const h1 = s.units.filter((u) => u.owner === 1).reduce((a, u) => a + u.hp, 0);
    if (h0 === h1) return { done: true, reason: "time" };
    return { done: true, winner: h0 > h1 ? 0 : 1, reason: "time" };
  }
  return { done: false };
}

function side(s: S3, p: PlayerId): number {
  let v = 0;
  const enemyHq = s.hq[1 - p];
  for (const u of s.units) {
    if (u.owner !== p) continue;
    v += u.hp * 3 + 2;
    v -= 0.2 * chebyshev(u.pos, enemyHq);
    for (const e of s.units)
      if (e.owner !== p && chebyshev(u.pos, e.pos) <= 1) v += 0.25;
  }
  // HQ security: enemies closing on the HQ are an emergency.
  let dMin = 99;
  for (const e of s.units) if (e.owner !== p) dMin = Math.min(dMin, chebyshev(e.pos, s.hq[p]));
  v -= 1.0 * Math.max(0, 5 - dMin);
  return v;
}

function evaluate(s: S3, p: PlayerId): number {
  return side(s, p) - side(s, (1 - p) as PlayerId);
}

function render(s: S3, viewer: PlayerId | "omniscient"): string {
  const cells: string[] = [];
  for (let i = 0; i < SIZE; i++) {
    const c = s.terrain[i];
    cells.push(c === "~" ? " ~" : c === "f" ? " f" : " .");
  }
  cells[s.hq[0]] = "Q0";
  cells[s.hq[1]] = "Q1";
  const glyph: Record<Doctrine, string> = { advance: "A", hold: "H", screen: "S" };
  for (const u of s.units) {
    const g = glyph[u.doctrine];
    cells[u.pos] = (u.owner === 0 ? g : g.toLowerCase()) + String(u.hp);
  }
  let out = `SIGNAL  round ${s.round}  to move: P${s.turnPlayer}  command points left: ${s.cp}\n`;
  out += "   " + [...Array(W)].map((_, x) => String(x).padStart(2)).join(" ") + "\n";
  for (let y = 0; y < H; y++) out += String(y).padStart(2) + " " + [...Array(W)].map((_, x) => cells[idx(x, y)]).join(" ") + "\n";
  for (const p of [0, 1] as PlayerId[]) {
    const mine = s.units.filter((u) => u.owner === p);
    out += `P${p}: ${mine.length} units, hp ${mine.reduce((a, u) => a + u.hp, 0)}\n`;
  }
  out += "A/H/S=P0 by doctrine (Advance/Hold/Screen), a/h/s=P1. digit=hp. Q0/Q1=HQs.\n";
  out += "3 CP per turn. Un-commanded units execute their doctrine when you end the turn.\n";
  return out;
}

function describeAction(s: S3, a: A3): string {
  const at = (id: number) => {
    const u = s.units.find((x) => x.id === id)!;
    const [x, y] = xy(u.pos);
    return `#${id}@(${x},${y})`;
  };
  if (a.type === "order") {
    const [x, y] = xy(a.to);
    const mv = a.to !== s.units.find((u) => u.id === a.unit)!.pos ? `move->(${x},${y})` : "stand";
    return `Order ${at(a.unit)}: ${mv}${a.target !== undefined ? `, attack ${at(a.target)}` : ""} [1 CP]`;
  }
  if (a.type === "doctrine") return `Set doctrine of ${at(a.unit)} to ${a.doctrine} [1 CP]`;
  return "End turn (un-commanded units act on doctrine)";
}

export const proto3: Proto<S3, A3> = {
  key: "3",
  name: "SIGNAL",
  tagline: "command capacity — your army is bigger than your attention",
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
