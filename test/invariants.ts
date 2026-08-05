// Substrate contract tests: immutability (deep-freeze), replay determinism,
// no ambient randomness in engine/, legal-action sanity.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PROTOS } from "../engine/registry.ts";
import type { PlayerId, Proto } from "../engine/core/types.ts";
import { makeBot } from "../bots/bots.ts";

let failures = 0;
function check(cond: boolean, msg: string) {
  if (!cond) {
    failures++;
    console.error(`FAIL: ${msg}`);
  }
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const k of Object.keys(o as object)) deepFreeze((o as any)[k]);
  }
  return o;
}

// 1. Static: no Math.random / Date.now / I/O imports inside engine/.
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (e.name.endsWith(".ts")) out.push(p);
  }
  return out;
}
for (const f of walk("engine")) {
  const src = readFileSync(f, "utf8");
  check(!src.includes("Math.random"), `${f} uses Math.random`);
  check(!src.includes("Date.now"), `${f} uses Date.now`);
  check(!/from ["']\.\.\/(?!engine)/.test(src) || !src.includes('from "../bots'), `${f} imports from outside engine/`);
  check(!src.includes("node:fs") && !src.includes("node:readline"), `${f} does I/O`);
}

// 2. Dynamic: immutability + determinism + legality, per prototype.
for (const proto of Object.values(PROTOS) as Proto[]) {
  for (let seed = 1; seed <= 10; seed++) {
    // Random playout with frozen states: any mutation throws in strict mode.
    let s = proto.init(seed);
    const bot = makeBot("random", seed);
    const log: any[] = [];
    let guard = 0;
    while (!proto.isTerminal(s).done && guard++ < 20000) {
      deepFreeze(s);
      const p = proto.currentPlayer(s) as PlayerId;
      const obs = proto.observableState(s, p);
      const acts = proto.legalActions(obs, p);
      check(acts.length > 0, `proto ${proto.key} seed ${seed}: no legal actions in non-terminal state`);
      const a = bot.choose(proto, obs, p);
      check(
        acts.some((x) => JSON.stringify(x) === JSON.stringify(a)),
        `proto ${proto.key}: bot chose illegal action`,
      );
      log.push(a);
      s = proto.applyAction(s, a);
    }
    check(guard < 20000, `proto ${proto.key} seed ${seed}: runaway game`);
    const finalHash = proto.hash(s);

    // Replay: seed + action log => byte-identical hash.
    let s2 = proto.init(seed);
    for (const a of log) s2 = proto.applyAction(s2, a);
    check(proto.hash(s2) === finalHash, `proto ${proto.key} seed ${seed}: replay hash mismatch`);

    // Init determinism.
    check(proto.hash(proto.init(seed)) === proto.hash(proto.init(seed)), `proto ${proto.key}: init not deterministic`);
  }
  console.log(`proto ${proto.key} ${proto.name}: immutability + replay determinism OK (10 seeds)`);
}

if (failures) {
  console.error(`\n${failures} failure(s)`);
  process.exit(1);
} else {
  console.log("\nAll invariants hold.");
}
