# Phase 0C — Triage Report

500 games per matchup per prototype, seeds 1000+, seats alternated in win-rate matchups.
Bots: `random` (uniform legal), `greedy1` (argmax of hand-written `evaluate` after one
action), `greedy2` (two-action lookahead, top-6 pruning, min-node on handover).

Methodology notes, stated up front:

- **Decision entropy** is operationalized as: at each greedy decision with >1 legal
  action, the count of actions scoring within 10% of the best *relative to the
  best-minus-worst span* at that decision. Median over all decisions.
- **Lead volatility** per the brief counts sign changes of `evaluate(s, P0)` after
  round 10. Three prototypes run shorter than the brief's assumed 20–45 band, which
  makes "after round 10" structurally near-zero. The context line (changes after each
  game's *own midpoint*) separates "short but live" from "long and dead".
- Greedy self-play is deterministic per seed, so the "most frequent opening" stat
  measures seat advantage more than line dominance; maps vary by seed.
- These bots are crude. This stage detects *disqualifiers*, not winners.

## Results

| Signal (disqualify if) | 1 BREAKPOINT | 2 LIFELINE | 3 SIGNAL | 4 FLASHPOINT |
|---|---|---|---|---|
| greedy1 vs random (<70%) | **100%** ✓ | **100%** ✓ | **100%** ✓ | **100%** ✓ |
| greedy2 vs greedy1 (≤55%) | **54.0%** ✗ | **88.0%** ✓ | **77.6%** ✓ | **56.0%** ✓ (marginal) |
| entropy, median near-best (≤2) | **3** ✓ | **4** ✓ | **3** ✓ | **48** ✓ (see note) |
| zero lead changes after r10 (>70%) | **79.4%** ✗ | **90.2%** ✗ | **98.2%** ✗ | **9.2%** ✓ |
| — after own midpoint (context) | 63.6% | 54.8% | 78.4% | 12.8% |
| pace, median rounds (outside 20–45) | **13** ✗ | **11** ✗ | **40** ✓* | **30** ✓ |
| top opening win rate (>70%) | 55.8% ✓ | 44.2% ✓ | 40.4% ✓ | **70.8%** ✗ (marginal) |
| end reasons | broken 500 | destroyed 499, time 1 | destroyed 215, **time 285** | time 465, all-towns 35 |

\* SIGNAL's "pace 40" is 57% time-out stalemates, which is a failure, not a pass.

## Reading, per prototype

**1 BREAKPOINT (morale contagion).** Not noise, decisions exist, no degenerate line,
seat balance acceptable (55.8%). Fails depth (54.0% is at the line; two-action lookahead
barely beats one) and runs short (13 rounds) and front-loaded. My read: the cascade
mechanic *fires* — all 500 games end in a broken army, and mid-game states show real
rout chains — but with these bots, deeper search can't yet exploit cascade setups
(the eval sees a cascade only after it's triggered). The depth failure may be a bot
limitation rather than a game limitation; the shortness is real.

**2 LIFELINE (supply severing).** The standout depth signal of the whole slate: 88%
for two-action lookahead over one — cutting supply is a *combo* (move A blocks the
corridor, move B completes the pocket), exactly what depth measures. 499/500 games end
by army destruction, i.e. the invention (encirclement), not stack-bashing, is doing the
killing. Fails the letter of the volatility metric, but the midpoint context (54.8%)
is the second best of the slate. Runs short (11). Notable honest defect: a persistent
second-seat advantage (~56–62% P1 across configs) — the reactor profits in a ZOC game.

**3 SIGNAL (command capacity).** Depth good (77.6%), entropy fine — but 57% of
self-play games stalemate to the round-40 cap and 98.2% show a frozen leader. Both
armies advance, clash, and the CP economy gives neither side a tool to force
resolution afterwards. I tried three configurations (all-hold, mixed, all-advance);
the stalemate survives all of them. The attention economy is interesting to *think*
about and dull to *resolve*. The numbers do not support this prototype.

**4 FLASHPOINT (shared escalation).** The only prototype alive by the brief's own
lead-volatility test (9.2% frozen — leaders trade places constantly), in-band pace,
and a real (if thin, 56%) depth gradient. Two honest defects: first-seat advantage
sits right at the 70.8% line, and entropy 48 means many near-equivalent moves per
decision — the *strategic* decisions (when to climb the ladder) are sharp, but the
*tactical* move grid is mushy. Escalation restraint works: after adding a personal
cost per rung raised, greedy leaders stay at rung 0 and trailing players climb —
which is the hypothesis behaving as designed.

## What I would carry forward

The numbers support **LIFELINE** (deepest thinking-reward on the slate, invention
carries every kill) and **FLASHPOINT** (only genuinely live-to-the-end game) as the
survivors for human play. **BREAKPOINT** is playable at the gate for texture — its
depth failure is borderline and possibly bot-induced. **SIGNAL** is not supported by
its numbers, and I am not arguing for it.

Known cross-cutting weaknesses to fix in whatever survives: games 2–3× too short
(11–13 rounds vs the 20–45 band), and modest seat asymmetries (each side of 50% in
different prototypes; none near auto-win except FLASHPOINT's marginal 70.8%).
