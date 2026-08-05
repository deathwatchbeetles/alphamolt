// Shared engine contract. Every prototype implements Proto over its own
// state/action types. All functions are pure; applyAction returns a NEW state.

export type PlayerId = 0 | 1;

export interface Terminal {
  done: boolean;
  winner?: PlayerId; // undefined with done=true means draw
  reason?: string;
}

export interface BaseState {
  proto: string;
  seed: number;
  rng: number; // PRNG state, advanced inside transitions only
  round: number; // full rounds completed (increments when player 1 ends turn)
  turnPlayer: PlayerId;
}

export interface BaseAction {
  type: string;
}

export interface Proto<S extends BaseState = any, A extends BaseAction = any> {
  key: string;
  name: string;
  tagline: string;
  maxRounds: number;
  init(seed: number): S;
  currentPlayer(s: S): PlayerId;
  legalActions(s: S, p: PlayerId): A[];
  applyAction(s: S, a: A): S;
  observableState(s: S, p: PlayerId): S; // fog filter; bots see ONLY this
  isTerminal(s: S): Terminal;
  evaluate(s: S, p: PlayerId): number;
  hash(s: S): string;
  render(s: S, viewer: PlayerId | "omniscient"): string; // pure string, no I/O
  describeAction(s: S, a: A): string;
}
