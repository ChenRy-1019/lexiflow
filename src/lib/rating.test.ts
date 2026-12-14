import { describe, expect, it } from "vitest";

import { clampRating, offersEasy, RATINGS_BY_MODE } from "./rating";

describe("grading by mode", () => {
  it("does not let recognition claim the top grade", () => {
    expect(offersEasy("choice")).toBe(false);
    // A fourth grade pressed in multiple choice is recorded as "good".
    expect(clampRating("choice", 4)).toBe(3);
    expect(clampRating("choice", 3)).toBe(3);
    expect(clampRating("choice", 1)).toBe(1);
  });

  it("keeps all four grades for production", () => {
    expect(offersEasy("spelling")).toBe(true);
    expect(offersEasy("dictation")).toBe(true);
    expect(clampRating("spelling", 4)).toBe(4);
    expect(clampRating("dictation", 4)).toBe(4);
  });

  it("offers a contiguous button row in every mode", () => {
    for (const mode of ["spelling", "choice", "dictation"] as const) {
      const grades = RATINGS_BY_MODE[mode];
      expect(grades.length).toBeGreaterThanOrEqual(3);
      // The digits on screen are also the shortcut keys, so they have to start
      // at one and stay consecutive.
      grades.forEach((grade, index) => expect(grade).toBe(index + 1));
    }
  });
});
