import { describe, expect, it } from "vitest";

import { MODE_CYCLE, nextMode } from "./modes";

describe("mode rotation", () => {
  it("visits all four modes before repeating", () => {
    const seen = new Set<string>();
    let mode = MODE_CYCLE[0];
    for (let step = 0; step < MODE_CYCLE.length; step += 1) {
      seen.add(mode);
      mode = nextMode(mode);
    }
    expect(seen.size).toBe(4);
    // After a full cycle it is back where it started.
    expect(mode).toBe(MODE_CYCLE[0]);
  });

  it("moves spelling to choice, then dictation, then cloze", () => {
    expect(nextMode("spelling")).toBe("choice");
    expect(nextMode("choice")).toBe("dictation");
    expect(nextMode("dictation")).toBe("cloze");
    expect(nextMode("cloze")).toBe("spelling");
  });

  it("skips modes the current word cannot support", () => {
    const withoutCloze: typeof MODE_CYCLE = ["spelling", "choice", "dictation"];
    // A word with no usable example must never rotate into cloze.
    expect(nextMode("dictation", withoutCloze)).toBe("spelling");
    expect(nextMode("choice", withoutCloze)).toBe("dictation");
    // A mode that is not on offer restarts the cycle.
    expect(nextMode("cloze", withoutCloze)).toBe("spelling");
    // An empty list must not stall the session.
    expect(nextMode("spelling", [])).toBe("spelling");
  });
});
