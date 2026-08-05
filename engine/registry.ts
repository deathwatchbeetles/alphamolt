import type { Proto } from "./core/types.ts";
import { proto1 } from "./proto1_breakpoint.ts";
import { proto2 } from "./proto2_lifeline.ts";
import { proto3 } from "./proto3_signal.ts";
import { proto4 } from "./proto4_flashpoint.ts";

export const PROTOS: Record<string, Proto> = {
  "1": proto1,
  "2": proto2,
  "3": proto3,
  "4": proto4,
};

export function getProto(key: string): Proto {
  const p = PROTOS[key];
  if (!p) throw new Error(`unknown proto '${key}' (have: ${Object.keys(PROTOS).join(", ")})`);
  return p;
}
