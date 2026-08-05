// Bots live OUTSIDE engine/ and see only observableState. They carry their own
// PRNG state (never the engine's).

import type { BaseAction, PlayerId, Proto } from "../engine/core/types.ts";
import { rngInt, seedRng } from "../engine/core/prng.ts";

export interface Bot {
  name: string;
  choose(proto: Proto, obs: any, p: PlayerId): BaseAction;
  // Filled per decision when the bot scores actions (for entropy metrics).
  lastScores?: number[];
}

export function randomBot(seed: number): Bot {
  let rng = seedRng(seed);
  return {
    name: "random",
    choose(proto, obs, p) {
      const acts = proto.legalActions(obs, p);
      let i: number;
      [i, rng] = rngInt(rng, acts.length);
      return acts[i];
    },
  };
}

function scoreActions(proto: Proto, obs: any, p: PlayerId, acts: BaseAction[]): number[] {
  return acts.map((a) => proto.evaluate(proto.applyAction(obs, a), p));
}

// One-ply greedy: argmax evaluate after the action. Deterministic tiebreak by
// action order (legalActions is deterministic).
export function greedy1Bot(): Bot {
  const bot: Bot = {
    name: "greedy1",
    choose(proto, obs, p) {
      const acts = proto.legalActions(obs, p);
      const scores = scoreActions(proto, obs, p, acts);
      bot.lastScores = scores;
      let best = 0;
      for (let i = 1; i < acts.length; i++) if (scores[i] > scores[best]) best = i;
      return acts[best];
    },
  };
  return bot;
}

// Two-action lookahead with top-K pruning. Max over own follow-up actions; if
// an action hands the turn over, min over the opponent's top-K replies.
export function greedy2Bot(K = 6): Bot {
  const bot: Bot = {
    name: "greedy2",
    choose(proto, obs, p) {
      const acts = proto.legalActions(obs, p);
      const scores1 = scoreActions(proto, obs, p, acts);
      bot.lastScores = scores1;
      const order = acts
        .map((a, i) => ({ a, i }))
        .sort((x, y) => scores1[y.i] - scores1[x.i])
        .slice(0, K);
      let bestScore = -Infinity;
      let bestIdx = order[0].i;
      for (const { a, i } of order) {
        const s1 = proto.applyAction(obs, a);
        let deep: number;
        if (proto.isTerminal(s1).done) {
          deep = proto.evaluate(s1, p) + (proto.isTerminal(s1).winner === p ? 1e6 : proto.isTerminal(s1).winner === undefined ? 0 : -1e6);
        } else {
          const actor = proto.currentPlayer(s1);
          const acts2 = proto.legalActions(proto.observableState(s1, actor), actor);
          const scores2 = acts2.map((a2) => proto.evaluate(proto.applyAction(s1, a2), p));
          if (actor === p) deep = Math.max(...scores2);
          else {
            // Opponent scores replies for THEMSELVES, we take resulting worst case
            // for us among their top-K.
            const oppScores = acts2.map((a2) => proto.evaluate(proto.applyAction(s1, a2), actor));
            const oppOrder = acts2
              .map((_, j) => j)
              .sort((x, y) => oppScores[y] - oppScores[x])
              .slice(0, K);
            deep = Math.min(...oppOrder.map((j) => scores2[j]));
          }
        }
        if (deep > bestScore) {
          bestScore = deep;
          bestIdx = i;
        }
      }
      return acts[bestIdx];
    },
  };
  return bot;
}

export function makeBot(kind: string, seed: number): Bot {
  if (kind === "random") return randomBot(seed);
  if (kind === "greedy" || kind === "greedy1") return greedy1Bot();
  if (kind === "greedy2") return greedy2Bot();
  throw new Error(`unknown bot '${kind}'`);
}
