# Phase 0A — Twelve Hypotheses

Constraint recap: turn-based, military-themed, Polytopia size-class (small map, short
game, deterministic, one sitting). Each hypothesis names the central tension, the core
verb, the single load-bearing invention, what breaks without it, and the closest prior art.

Verb ledger (no more than two hypotheses per core verb):
breaking, severing, delegating, escalating, predicting, trading-exposure, spending-land,
timing-the-peace, waiting, bluffing, committing, denying.

---

## H1 — BREAKPOINT (morale contagion)

**Tension:** concentration wins fights but concentrates panic. A tight line fights well
and dies together; a spread line is safe from cascade and weak everywhere.
**Verb:** breaking — you aim at the enemy's will, not their bodies.
**Invention:** damage is dealt to *resolve*, not hit points. A unit at zero resolve routs
— and every adjacent friendly immediately loses resolve, which can chain. Armies don't
get destroyed; they shatter, sometimes in one turn.
**Remove it:** without contagion it's a generic wargame with renamed HP. The entire
positional question — what does my line's *panic topology* look like — disappears.
**Prior art:** ancient-warfare morale rules (DBA, Field of Glory) track morale but per-army
and dice-driven. Here it is per-unit, deterministic, spatially contagious, and the *only*
damage system — so it is the game, not a subsystem.

## H2 — LIFELINE (supply severing)

**Tension:** every tile you advance lengthens the thing that kills you if it's cut.
**Verb:** severing.
**Invention:** a unit is in supply only if a path of tiles reaches its base *avoiding
enemy zone of control* — mere proximity of one enemy unit blocks a corridor. Out of
supply: no attacking, and attrition each turn. Combat itself is feeble (1 damage vs 3 HP),
so encirclement, not assault, is how armies die.
**Remove it:** without ZOC-blocking traced supply, it's stack-bashing; the map stops
mattering beyond terrain bonuses.
**Prior art:** operational hex wargames (The Operational Art of War) do supply at 100+
counters. Untested at Polytopia scale: 8 units, 11×11, one sitting. The bet is that
encirclement survives miniaturisation.

## H3 — SIGNAL (command capacity)

**Tension:** your army is bigger than your attention. Every order you give is a place
you are not looking.
**Verb:** delegating.
**Invention:** ~10 units but only 3 command points per turn. Un-commanded units execute
their standing doctrine (Advance / Hold / Screen) automatically and deterministically.
You steer a machine that keeps moving when you look away.
**Remove it:** with unlimited orders it's any tactics game. The whole decision — *where
is my attention worth the most this turn* — evaporates.
**Prior art:** Memoir '44 restricts activation by card sections; unactivated units are
inert. Here unactivated units *keep acting on their last doctrine*, so neglect has
momentum, which is the actual texture of command.

## H4 — FLASHPOINT (shared escalation ladder)

**Tension:** the weapons that win the war destroy the prize, and every rung you climb,
your enemy climbs free.
**Verb:** escalating / restraining.
**Invention:** one escalation track shared by both players. Using a restricted action
(artillery, scorched earth) permanently raises it *for both sides* and permanently
rubbles map value. Game ends early if the map's value collapses — you can win a
wasteland, or lose an intact country.
**Remove it:** per-player escalation is just a tech tree; without value-destruction it's
plain area control.
**Prior art:** Twilight Struggle's DEFCON — but DEFCON is a loss trigger. Here escalation
is the core combat economy: the trailing player *wants* to burn the world.

## H5 — SEALED ORDERS (command latency)

**Tension:** you are always fighting where the enemy was going to be, not where they are.
**Verb:** predicting.
**Invention:** all orders are written one turn ahead and resolve simultaneously. Fog
becomes prediction rather than ignorance.
**Remove it:** alternating turns restore perfect reaction; it's chess again.
**Prior art:** Diplomacy / this brief's own calibration example. Included for honesty:
it's the strongest known design in the space, and my other hypotheses must beat it to
justify themselves. Not prototyped — it's the floor, and prototyping the floor spends a
slot without teaching me anything I can't already predict.

## H6 — WATCHTOWER (exposure economy)

**Tension:** to see is to be seen. Every act of sensing is also a confession of position.
**Verb:** trading exposure.
**Invention:** deep fog by default; the only reveal actions (scout pulse, radio intercept)
simultaneously reveal the *emitter* to the enemy. Information is bought with information
about yourself.
**Remove it:** free scouting makes it a normal fog wargame.
**Prior art:** submarine games (Cold Waters, Captain Sonar) live on active-sonar-reveals-you.
Never done as a land-army turn-based game where *every* unit is an emitter.

## H7 — LEVY (the land is the ammunition)

**Tension:** you win by holding populated land; you fight by conscripting it, which
depopulates it. Every soldier you raise is a point you can no longer win.
**Verb:** spending-land.
**Invention:** no production economy. Units are raised only by permanently draining
population from villages — including enemy and neutral ones you occupy — and final score
is surviving population you control. Armies are liquidated map value.
**Remove it:** with abstract production it's every 4X economy; the tension is precisely
that recruitment eats the win condition.
**Prior art:** no small-scale game does this; distant echo in Dune's spice-vs-troops
trade, but there troops don't *come from* scored territory.

## H8 — ARMISTICE (timing the peace)

**Tension:** the war ends when both players prefer the map as it stands — every attack
is also an argument about when to stop.
**Verb:** timing-the-peace.
**Invention:** either player may offer ceasefire each turn; if the other accepts, the
game scores *immediately* on territory held. Declining costs the decliner war-weariness
that erodes their units. The win condition itself is the negotiation.
**Remove it:** fixed game length makes score a formality; the whole "quit while ahead"
knife-edge vanishes.
**Prior art:** none in digital strategy at this scale; board game *A Few Acres of Snow*
has forced peace but not negotiated instant scoring under weariness pressure.

## H9 — EARTHWORKS (stillness as strength)

**Tension:** power accrues to whoever moves last, but ground is taken by whoever moves.
**Verb:** waiting.
**Invention:** a unit that ends consecutive turns on one tile entrenches in stages
(+defense, then +range, then fortress); *any* movement resets to zero. Attacking a
one-turn-older position is dramatically harder.
**Remove it:** without accrual there is no cost to repositioning and it's a normal
manoeuvre game.
**Prior art:** fortify buttons (Civ) give a flat bonus; nothing makes time-on-tile a
*ladder* steep enough that tempo itself is the resource. Known risk: double-turtle
stalemate. That predictability is why it likely doesn't earn a prototype slot.

## H10 — FEINT (the army of lies)

**Tension:** your real strength is fixed; your apparent strength is authored.
**Verb:** bluffing.
**Invention:** all units move as identical tokens under fog; a third of your force is
decoys, indistinguishable until adjacent contact. You choreograph a fiction.
**Remove it:** open information makes it a plain tactics game.
**Prior art:** Stratego — but Stratego has no manoeuvre depth (1-step moves, no terrain).
The bet: decoys + real operational movement. Honest caveat: unmeasurable with the
Phase-0C bot lineup; bluffing needs an opponent model greedy bots don't have.

## H11 — OVERREACH (momentum and the morning after)

**Tension:** this turn's brilliance is next turn's exhaustion.
**Verb:** committing.
**Invention:** each successive attack you order in one turn gets +1 power (momentum),
but every unit that attacked is Spent next turn — half move, no attack. Blitzes are
devastating and self-disarming.
**Remove it:** flat costs per action; no rhythm, no counterpunch window.
**Prior art:** exhaustion mechanics exist (Gloomhaven cards, Blood Bowl turnovers), but
none where the *escalating-then-crashing* rhythm is the core combat math of an army game.

## H12 — DEAD GROUND (the map remembers)

**Tension:** fighting *for* a place destroys it; the strongest attack on a position is
also the strongest argument for not wanting it any more.
**Verb:** denying.
**Invention:** every resolved combat permanently degrades its tile (town→rubble→crater):
worse yield, worse movement, better cover. The map is a consumable, and denial —
wrecking what you can't hold — is always on the table.
**Remove it:** persistent terrain makes position an inexhaustible good; denial play
disappears.
**Prior art:** scorched earth appears as a *policy card* in Civ-likes; nowhere is
every combat itself the erosion mechanic. Overlaps H4's value-destruction but without
the shared ladder — purely local, no mutual unlock.

---

# Phase 0B selection — four prototypes

Chosen for *unpredictability of feel* (a hypothesis whose outcome I can call in advance
doesn't deserve a slot) and for measurability with the Phase-0C bot lineup:

- **H1 BREAKPOINT** — cannot predict whether cascades feel authored or chaotic; fully
  measurable with greedy bots (resolve is legible to `evaluate`).
- **H2 LIFELINE** — encirclement is proven at 100-counter scale; genuinely unknown
  whether it survives at 8 units on 11×11. Cheap to falsify.
- **H3 SIGNAL** — the most uncertain of all twelve: sparse command could feel like
  generalship or like fighting the UI. Only a prototype can tell.
- **H4 FLASHPOINT** — unclear whether greedy self-interest collapses every game into
  mutual arson or produces a real restraint knife-edge. The sim will say.

Cut lines for the rest: H5 is the known floor (prototyping it teaches nothing new);
H6/H10 are unmeasurable without an opponent-modelling AI (revisit in Phase 2 if a
survivor wants fog); H7's failure mode (optimal play = never recruit) is checkable by
argument before code; H8 is a scoring-layer that could be *added* to any survivor rather
than a standalone core; H9's turtle-stalemate is too predictable; H11/H12 are strong
seasoning but their removal test is weakest — each could bolt onto a survivor.
