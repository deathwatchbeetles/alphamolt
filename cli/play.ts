// Human vs bot in the terminal.
// npm run play -- --proto 2 --seed 7 [--side 0] [--bot greedy2]

import * as readline from "node:readline";
import { getProto } from "../engine/registry.ts";
import type { PlayerId } from "../engine/core/types.ts";
import { makeBot } from "../bots/bots.ts";

const args = process.argv.slice(2);
const get = (name: string, dflt: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const proto = getProto(get("proto", "1"));
const seed = parseInt(get("seed", "7"), 10);
const human = parseInt(get("side", "0"), 10) as PlayerId;
const bot = makeBot(get("bot", "greedy2"), seed + 1);

let s = proto.init(seed);
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(q: string): Promise<string> {
  return new Promise((res) => rl.question(q, res));
}

async function main() {
  console.log(`\nPlaying ${proto.name} (${proto.tagline}) — seed ${seed}. You are P${human}.\n`);
  for (;;) {
    const term = proto.isTerminal(s);
    if (term.done) {
      console.log(proto.render(s, "omniscient"));
      console.log(
        term.winner === undefined
          ? `DRAW (${term.reason})`
          : `P${term.winner} WINS (${term.reason}) — ${term.winner === human ? "you win!" : "bot wins."}`,
      );
      break;
    }
    const p = proto.currentPlayer(s);
    if (p === human) {
      console.log(proto.render(proto.observableState(s, human), human));
      const acts = proto.legalActions(proto.observableState(s, human), human);
      acts.forEach((a, i) => console.log(`  [${i}] ${proto.describeAction(s, a)}`));
      const ans = (await ask(`P${human} action # (or q to quit): `)).trim();
      if (ans === "q") break;
      const i = parseInt(ans, 10);
      if (Number.isNaN(i) || i < 0 || i >= acts.length) {
        console.log("  ?");
        continue;
      }
      s = proto.applyAction(s, acts[i]);
    } else {
      const a = bot.choose(proto, proto.observableState(s, p), p);
      console.log(`  bot: ${proto.describeAction(s, a)}`);
      s = proto.applyAction(s, a);
    }
  }
  rl.close();
}

main();
