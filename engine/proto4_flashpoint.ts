// PROTO 4 — FLASHPOINT. One escalation ladder shared by both players. Heavier
// weapons win fights and burn the map value both sides are scored on. The game
// can end because there is nothing left worth winning.

import type { BaseAction, BaseState, PlayerId, Proto, Terminal } from "./core/types.ts";
import { SIZE, W, H, idx, xy, chebyshev, neighbors, reachable, rot180 } from "./core/grid.ts";
import { seedRng } from "./core/prng.ts";
import { genTerrain } from "./core/mapgen.ts";
import { hashState } from "./core/hash.ts";
import { rngInt } from "./core/prng.ts";

const MOVE = 2;
const MARCH = 4; // escalation tier 1
const ARTY_RANGE = 3; // escalation tier 2
const MAX_HP = 3;
const N_UNITS = 6;

interface Unit {
  id: number;
  owner: PlayerId;
  pos: number;
  hp: number;
  acted: boolean;
}

interface Town {
  pos: number;
  value: number;
  owner: -1 | PlayerId;
}

export interface S4 extends BaseState {
  terrain: string;
  units: Unit[];
  towns: Town[];
  escalation: number; // 0..3, shared, never decreases
  escalatedThisTurn: boolean; // the ladder can be climbed at most one rung per player-turn
  raised: [number, number]; // rungs each player personally raised (scored against them)
  initialValue: number;
}

export type A4 =
  | { type: "move"; unit: number; to: number }
  | { type: "march"; unit: number; to: number } // tier 1
  | { type: "attack"; unit: number; target: number }
  | { type: "artillery"; unit: number; tile: number } // tier 2
  | { type: "scorch"; unit: number; town: number } // tier 3 (town index)
  | { type: "end" };

const TIER: Record<string, number> = { move: 0, attack: 0, end: 0, march: 1, artillery: 2, scorch: 3 };

function init(seed: number): S4 {
  let rng = seedRng(seed * 4 + 0);
  const [terrain, rng2] = genTerrain(rng, { forestPct: 0, lakes: 2, clearRows: [0, 1, H - 2, H - 1] });
  rng = rng2;
  // Home towns + 4 mirrored pairs of neutral towns on land tiles.
  const home0 = idx(5, 0);
  const towns: Town[] = [
    { pos: home0, value: 4, owner: 0 },
    { pos: rot180(home0), value: 4, owner: 1 },
  ];
  const values = [2, 2, 3, 3, 3];
  const taken = new Set<number>([home0, rot180(home0)]);
  for (const value of values) {
    // Seeded placement in middle band, mirrored.
    for (let tries = 0; tries < 50; tries++) {
      let x: number, y: number;
      [x, rng] = rngInt(rng, W);
      [y, rng] = rngInt(rng, 4); // rows 2..5
      const pos = idx(x, y + 2);
      if (terrain[pos] === "~" || taken.has(pos) || taken.has(rot180(pos))) continue;
      if ([...taken].some((t) => chebyshev(t, pos) < 2 || chebyshev(t, rot180(pos)) < 2)) continue;
      taken.add(pos);
      taken.add(rot180(pos));
      towns.push({ pos, value, owner: -1 });
      towns.push({ pos: rot180(pos), value, owner: -1 });
      break;
    }
  }
  const units: Unit[] = [];
  let id = 0;
  const spread = [2, 4, 5, 6, 8, 10].map((x) => idx(x % W, x >= W ? 1 : 1));
  const deploys = [idx(2, 1), idx(4, 1), idx(6, 1), idx(8, 1), idx(3, 0), idx(7, 0)].map((p) =>
    terrain[p] === "~" ? p + 1 : p,
  );
  for (const pos of deploys) {
    units.push({ id: id++, owner: 0, pos, hp: MAX_HP, acted: false });
    units.push({ id: id++, owner: 1, pos: rot180(pos), hp: MAX_HP, acted: false });
  }
  const initialValue = towns.reduce((a, t) => a + t.value, 0);
  return { proto: "4", seed, rng, round: 0, turnPlayer: 0, terrain, units, towns, escalation: 0, escalatedThisTurn: false, raised: [0, 0], initialValue };
}

function townAt(s: S4, pos: number): number {
  return s.towns.findIndex((t) => t.pos === pos && t.value > 0);
}

function legalActions(s: S4, p: PlayerId): A4[] {
  if (s.turnPlayer !== p) return [];
  const acts: A4[] = [];
  if (s.round === 0 && p === 0 && s.units.filter((u) => u.owner === 0 && u.acted).length >= 2) return [{ type: "end" }];
  const occ = new Set(s.units.map((u) => u.pos));
  // You may push one rung up the ladder — but only once per turn.
  const maxTier = s.escalatedThisTurn ? s.escalation : s.escalation + 1;
  for (const u of s.units) {
    if (u.owner !== p || u.acted) continue;
    const passable = (i: number) => s.terrain[i] !== "~" && !occ.has(i);
    for (const [to] of reachable(u.pos, MOVE, passable)) acts.push({ type: "move", unit: u.id, to });
    if (maxTier >= 1)
      for (const [to, d] of reachable(u.pos, MARCH, passable)) if (d > MOVE) acts.push({ type: "march", unit: u.id, to });
    for (const e of s.units)
      if (e.owner !== p && chebyshev(u.pos, e.pos) === 1) acts.push({ type: "attack", unit: u.id, target: e.id });
    if (maxTier >= 2) {
      // Artillery: any tile in range holding an enemy unit or a live town.
      const targets = new Set<number>();
      for (const e of s.units) if (e.owner !== p && chebyshev(u.pos, e.pos) <= ARTY_RANGE && chebyshev(u.pos, e.pos) > 1) targets.add(e.pos);
      for (const t of s.towns) if (t.value > 0 && t.owner !== p && chebyshev(u.pos, t.pos) <= ARTY_RANGE) targets.add(t.pos);
      for (const tile of [...targets].sort((a, b) => a - b)) acts.push({ type: "artillery", unit: u.id, tile });
    }
    if (maxTier >= 3) {
      for (let ti = 0; ti < s.towns.length; ti++) {
        const t = s.towns[ti];
        if (t.value > 0 && t.owner !== p && chebyshev(u.pos, t.pos) <= 1) acts.push({ type: "scorch", unit: u.id, town: ti });
      }
    }
  }
  acts.push({ type: "end" });
  return acts;
}

function applyAction(s: S4, a: A4): S4 {
  const units = s.units.map((u) => ({ ...u }));
  const towns = s.towns.map((t) => ({ ...t }));
  const next: S4 = { ...s, units, towns };
  const tier = TIER[a.type] ?? 0;
  if (tier > s.escalation) {
    next.escalation = tier;
    next.escalatedThisTurn = true;
    // The escalator pays: each rung you personally raise costs you score.
    next.raised = s.turnPlayer === 0 ? [s.raised[0] + 1, s.raised[1]] : [s.raised[0], s.raised[1] + 1];
  }
  const damageTown = (pos: number, dmg: number) => {
    const ti = towns.findIndex((t) => t.pos === pos && t.value > 0);
    if (ti >= 0) towns[ti].value = Math.max(0, towns[ti].value - dmg);
  };
  if (a.type === "move" || a.type === "march") {
    const u = units.find((x) => x.id === a.unit)!;
    u.pos = a.to;
    u.acted = true;
    // No instant capture: the garrison must survive one enemy turn (see end).
  } else if (a.type === "attack") {
    const u = units.find((x) => x.id === a.unit)!;
    const e = units.find((x) => x.id === a.target)!;
    u.acted = true;
    e.hp -= 1;
    // Street fighting: at escalation 2+, combat chews up the town under the defender.
    if (s.escalation >= 2) damageTown(e.pos, 1);
    if (e.hp <= 0) next.units = units.filter((x) => x.id !== e.id);
    else {
      u.hp -= 1;
      if (u.hp <= 0) next.units = units.filter((x) => x.id !== u.id);
    }
  } else if (a.type === "artillery") {
    const u = units.find((x) => x.id === a.unit)!;
    u.acted = true;
    const victim = units.find((x) => x.pos === a.tile);
    if (victim) {
      victim.hp -= 1;
      if (victim.hp <= 0) next.units = units.filter((x) => x.id !== victim.id);
    }
    damageTown(a.tile, 1);
  } else if (a.type === "scorch") {
    const u = units.find((x) => x.id === a.unit)!;
    u.acted = true;
    towns[a.town].value = 0;
  } else {
    const p = s.turnPlayer;
    const incoming = (1 - p) as PlayerId;
    next.turnPlayer = incoming;
    if (p === 1) next.round = s.round + 1;
    for (const u of units) u.acted = false;
    next.escalatedThisTurn = false;
    // Garrison capture: towns flip to the incoming player only if their unit
    // still stands on the town after the opponent had a turn to contest it.
    for (const t of towns) {
      const g = units.find((u) => u.pos === t.pos);
      if (g && g.owner === incoming && t.value > 0) t.owner = incoming;
    }
  }
  return next;
}

function heldValue(s: S4, p: PlayerId): number {
  return s.towns.filter((t) => t.owner === p).reduce((a, t) => a + t.value, 0);
}
function score(s: S4, p: PlayerId): number {
  return heldValue(s, p) - 2 * s.raised[p];
}
function totalValue(s: S4): number {
  return s.towns.reduce((a, t) => a + t.value, 0);
}

function scoreOut(s: S4, reason: string): Terminal {
  const v0 = score(s, 0);
  const v1 = score(s, 1);
  if (v0 === v1) return { done: true, reason };
  return { done: true, winner: v0 > v1 ? 0 : 1, reason };
}

function isTerminal(s: S4): Terminal {
  const n0 = s.units.filter((u) => u.owner === 0).length;
  const n1 = s.units.filter((u) => u.owner === 1).length;
  if (n0 === 0 && n1 === 0) return scoreOut(s, "mutual annihilation");
  if (n1 === 0) return { done: true, winner: 0, reason: "army destroyed" };
  if (n0 === 0) return { done: true, winner: 1, reason: "army destroyed" };
  if (totalValue(s) <= Math.floor(s.initialValue * 0.35)) return scoreOut(s, "the war consumed the prize");
  const live = s.towns.filter((t) => t.value > 0);
  if (live.length && live.every((t) => t.owner === 0)) return { done: true, winner: 0, reason: "all towns held" };
  if (live.length && live.every((t) => t.owner === 1)) return { done: true, winner: 1, reason: "all towns held" };
  if (s.round >= proto4.maxRounds) return scoreOut(s, "time");
  return { done: false };
}

function side(s: S4, p: PlayerId): number {
  let v = score(s, p) * 3;
  for (const u of s.units) {
    if (u.owner !== p) continue;
    v += u.hp * 2 + 1;
    // Pull toward nearest town not already ours.
    let d = 99;
    for (const t of s.towns) if (t.value > 0 && t.owner !== p) d = Math.min(d, chebyshev(u.pos, t.pos));
    if (d < 99) v -= 0.4 * d;
  }
  return v;
}

function evaluate(s: S4, p: PlayerId): number {
  return side(s, p) - side(s, (1 - p) as PlayerId);
}

function render(s: S4, viewer: PlayerId | "omniscient"): string {
  const cells: string[] = [];
  for (let i = 0; i < SIZE; i++) cells.push(s.terrain[i] === "~" ? " ~" : " .");
  for (const t of s.towns) {
    if (t.value <= 0) {
      cells[t.pos] = " %"; // rubble
      continue;
    }
    const tag = t.owner === -1 ? "#" : t.owner === 0 ? "O" : "E";
    cells[t.pos] = tag + String(t.value);
  }
  for (const u of s.units) cells[u.pos] = (u.owner === 0 ? "U" : "u") + String(u.hp);
  let out = `FLASHPOINT  round ${s.round}  to move: P${s.turnPlayer}  ESCALATION ${s.escalation}/3\n`;
  out += "   " + [...Array(W)].map((_, x) => String(x).padStart(2)).join(" ") + "\n";
  for (let y = 0; y < H; y++) out += String(y).padStart(2) + " " + [...Array(W)].map((_, x) => cells[idx(x, y)]).join(" ") + "\n";
  out += `Score  P0: ${score(s, 0)} (holds ${heldValue(s, 0)}, raised ${s.raised[0]} rungs)   P1: ${score(s, 1)} (holds ${heldValue(s, 1)}, raised ${s.raised[1]})   map total ${totalValue(s)} / war ends at ${Math.floor(s.initialValue * 0.35)}\n`;
  const unlocked = ["-", "forced march", "artillery", "scorched earth"].slice(1, s.escalation + 2).join(", ");
  out += `Ladder: next rung available: ${unlocked || "none"}. Using a rung raises escalation FOR BOTH SIDES, permanently.\n`;
  out += "U=P0 unit, u=P1 (digit=hp). #v neutral town, Ov/Ev owned town (v=value), %=rubble.\n";
  return out;
}

function describeAction(s: S4, a: A4): string {
  const at = (id: number) => {
    const u = s.units.find((x) => x.id === id)!;
    const [x, y] = xy(u.pos);
    return `#${id}@(${x},${y})`;
  };
  const esc = (t: string) => (TIER[t] > s.escalation ? ` [ESCALATES to ${TIER[t]}]` : "");
  if (a.type === "move") {
    const [x, y] = xy(a.to);
    return `Move ${at(a.unit)} -> (${x},${y})`;
  }
  if (a.type === "march") {
    const [x, y] = xy(a.to);
    return `Forced march ${at(a.unit)} -> (${x},${y})${esc("march")}`;
  }
  if (a.type === "attack") return `Attack ${at(a.target)} with ${at(a.unit)}${s.escalation >= 2 ? " (street fighting rubbles towns)" : ""}`;
  if (a.type === "artillery") {
    const [x, y] = xy(a.tile);
    return `Artillery from ${at(a.unit)} onto (${x},${y})${esc("artillery")}`;
  }
  if (a.type === "scorch") {
    const [x, y] = xy(s.towns[a.town].pos);
    return `SCORCH town at (${x},${y}) with ${at(a.unit)}${esc("scorch")}`;
  }
  return "End turn";
}

export const proto4: Proto<S4, A4> = {
  key: "4",
  name: "FLASHPOINT",
  tagline: "shared escalation — the weapons that win destroy the prize",
  maxRounds: 30,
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
