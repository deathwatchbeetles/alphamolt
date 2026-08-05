// Simulation harness for Phase 0C triage.
// npm run sim -- --proto 2 --games 500 [--matchup all|gr|g2g1|gg] [--seed 1000]

import { getProto } from "../engine/registry.ts";
import type { PlayerId, Proto } from "../engine/core/types.ts";
import { makeBot, type Bot } from "../bots/bots.ts";

interface GameResult {
  winner?: PlayerId; // seat id
  rounds: number;
  reason: string;
  leadSigns: number[]; // sign of evaluate(s,0) sampled at each round boundary
  entropy: number[]; // near-best action counts at greedy decisions
  opening: string; // P0's first-round action-type profile
}

function runGame(proto: Proto, bots: [Bot, Bot], seed: number, collectEntropy: boolean): GameResult {
  let s = proto.init(seed);
  const leadSigns: number[] = [];
  const entropy: number[] = [];
  const openingTypes: string[] = [];
  let lastRound = 0;
  let guard = 0;
  let term = proto.isTerminal(s);
  while (!term.done) {
    if (++guard > 20000) throw new Error(`runaway game (proto ${proto.key}, seed ${seed})`);
    const p = proto.currentPlayer(s);
    const bot = bots[p];
    const obs = proto.observableState(s, p);
    const a = bot.choose(proto, obs, p);
    if (collectEntropy && bot.lastScores && bot.lastScores.length > 1) {
      const scores = bot.lastScores;
      const max = Math.max(...scores);
      const min = Math.min(...scores);
      const span = max - min;
      const near = span > 0 ? scores.filter((v) => v >= max - 0.1 * span).length : scores.length;
      entropy.push(near);
    }
    if (s.round === 0 && p === 0 && (a as any).type !== "end") openingTypes.push((a as any).type);
    s = proto.applyAction(s, a);
    if (s.round > lastRound) {
      lastRound = s.round;
      const v = proto.evaluate(s, 0);
      leadSigns.push(v > 0 ? 1 : v < 0 ? -1 : 0);
    }
    term = proto.isTerminal(s);
  }
  const counts: Record<string, number> = {};
  for (const t of openingTypes) counts[t] = (counts[t] ?? 0) + 1;
  const opening = Object.keys(counts)
    .sort()
    .map((k) => `${counts[k]}${k[0]}`)
    .join("");
  return { winner: term.winner, rounds: s.round, reason: term.reason ?? "", leadSigns, entropy, opening: opening || "pass" };
}

function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function leadChangesAfter(leadSigns: number[], fromRound: number): number {
  let changes = 0;
  let prev = 0;
  for (let r = 0; r < leadSigns.length; r++) {
    const sign = leadSigns[r];
    if (sign === 0) continue;
    if (r + 1 > fromRound && prev !== 0 && sign !== prev) changes++;
    prev = sign;
  }
  return changes;
}

interface MatchupStats {
  n: number;
  winsA: number;
  winsB: number;
  draws: number;
}

function runMatchup(
  proto: Proto,
  botAKind: string,
  botBKind: string,
  games: number,
  baseSeed: number,
  collect: { results?: GameResult[] } = {},
): MatchupStats {
  const stats: MatchupStats = { n: games, winsA: 0, winsB: 0, draws: 0 };
  for (let g = 0; g < games; g++) {
    const seed = baseSeed + g;
    const aSeat = (g % 2) as PlayerId; // alternate seats to cancel first-mover bias
    const botA = makeBot(botAKind, seed * 2 + 1);
    const botB = makeBot(botBKind, seed * 2 + 2);
    const bots: [Bot, Bot] = aSeat === 0 ? [botA, botB] : [botB, botA];
    const collectEntropy = botAKind.startsWith("greedy") && botAKind === botBKind;
    const r = runGame(proto, bots, seed, collectEntropy);
    collect.results?.push(r);
    if (r.winner === undefined) stats.draws++;
    else if (r.winner === aSeat) stats.winsA++;
    else stats.winsB++;
    if ((g + 1) % 50 === 0) process.stderr.write(`  ${botAKind} vs ${botBKind}: ${g + 1}/${games}\r`);
  }
  process.stderr.write("\n");
  return stats;
}

function pct(x: number, n: number): string {
  return ((100 * x) / n).toFixed(1) + "%";
}

function main() {
  const args = process.argv.slice(2);
  const get = (name: string, dflt: string) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : dflt;
  };
  const protoKey = get("proto", "1");
  const games = parseInt(get("games", "500"), 10);
  const matchup = get("matchup", "all");
  const baseSeed = parseInt(get("seed", "1000"), 10);
  const proto = getProto(protoKey);

  console.log(`\n=== PROTO ${proto.key} ${proto.name} — ${proto.tagline} ===`);
  const t0 = Date.now();

  if (matchup === "all" || matchup === "gr") {
    const s = runMatchup(proto, "greedy1", "random", games, baseSeed);
    console.log(
      `greedy1 vs random   (n=${s.n}): greedy ${pct(s.winsA, s.n)}  random ${pct(s.winsB, s.n)}  draw ${pct(s.draws, s.n)}   [disqualify if greedy < 70%]`,
    );
  }
  if (matchup === "all" || matchup === "g2g1") {
    const n2 = Math.min(games, parseInt(get("games2", String(games)), 10));
    const s = runMatchup(proto, "greedy2", "greedy1", n2, baseSeed + 50000);
    console.log(
      `greedy2 vs greedy1  (n=${s.n}): greedy2 ${pct(s.winsA, s.n)}  greedy1 ${pct(s.winsB, s.n)}  draw ${pct(s.draws, s.n)}   [disqualify if greedy2 <= 55%]`,
    );
  }
  if (matchup === "all" || matchup === "gg") {
    const results: GameResult[] = [];
    runMatchup(proto, "greedy1", "greedy1", games, baseSeed + 100000, { results });
    const allEntropy = results.flatMap((r) => r.entropy);
    const changes = results.map((r) => leadChangesAfter(r.leadSigns, 10));
    const zeroChangePct = (100 * changes.filter((c) => c === 0).length) / results.length;
    // Complementary: changes after each game's own midpoint (distinguishes
    // "short but live" from "long and dead").
    const midChanges = results.map((r) => leadChangesAfter(r.leadSigns, Math.floor(r.rounds / 2)));
    const zeroMidPct = (100 * midChanges.filter((c) => c === 0).length) / results.length;
    const paces = results.map((r) => r.rounds);
    const openings: Record<string, { n: number; p0wins: number }> = {};
    for (const r of results) {
      openings[r.opening] ??= { n: 0, p0wins: 0 };
      openings[r.opening].n++;
      if (r.winner === 0) openings[r.opening].p0wins++;
    }
    const top = Object.entries(openings).sort((a, b) => b[1].n - a[1].n)[0];
    const reasons: Record<string, number> = {};
    for (const r of results) reasons[r.reason] = (reasons[r.reason] ?? 0) + 1;

    console.log(`greedy1 self-play   (n=${results.length}):`);
    console.log(
      `  decision entropy: median near-best actions ${median(allEntropy)} (10% of score span; ${allEntropy.length} decisions)   [disqualify if <= 2]`,
    );
    console.log(
      `  lead volatility: ${zeroChangePct.toFixed(1)}% of games had ZERO lead changes after round 10   [disqualify if > 70%]`,
    );
    console.log(`    (context: ${zeroMidPct.toFixed(1)}% had zero lead changes after their own midpoint)`);
    console.log(`  pace: median ${median(paces)} rounds (min ${Math.min(...paces)}, max ${Math.max(...paces)})   [disqualify if outside 20-45]`);
    console.log(
      `  most frequent opening '${top[0]}': ${top[1].n}/${results.length} games, P0 win rate ${pct(top[1].p0wins, top[1].n)}   [disqualify if > 70%]`,
    );
    console.log(`  end reasons: ${Object.entries(reasons).map(([k, v]) => `${k}:${v}`).join("  ")}`);
  }
  console.log(`(${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}

main();
