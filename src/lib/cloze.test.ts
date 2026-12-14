import { describe, expect, it } from "vitest";

import { clozeParts, hasCloze, inflections } from "./cloze";
import type { Entry } from "./types";

function entry(word: string, example: string, meaning = "释义"): Entry {
  return {
    id: `book:${word}`,
    word,
    meaning,
    pos: "n.",
    phonetic: "",
    example,
    exampleZh: "",
    phrase: false,
    etymology: "",
  };
}

describe("cloze", () => {
  it("blanks the word and keeps the sentence around it", () => {
    const parts = clozeParts(entry("abandon", "We have to abandon the plan."));
    expect(parts).not.toBeNull();
    expect(parts!.before).toBe("We have to ");
    expect(parts!.matched).toBe("abandon");
    expect(parts!.after).toBe(" the plan.");
  });

  it("matches regardless of case", () => {
    const parts = clozeParts(entry("abandon", "Abandon the plan."));
    expect(parts!.matched).toBe("Abandon");
  });

  it("recognises inflected forms", () => {
    expect(clozeParts(entry("abandon", "They abandoned the plan."))!.matched).toBe("abandoned");
    expect(clozeParts(entry("abandon", "He is abandoning hope."))!.matched).toBe("abandoning");
    expect(clozeParts(entry("make", "She is making tea."))!.matched).toBe("making");
    expect(clozeParts(entry("carry", "He carries the box."))!.matched).toBe("carries");
  });

  it("does not blank a word hidden inside a longer one", () => {
    // "art" inside "article" would make the blank unanswerable.
    expect(clozeParts(entry("art", "I read an article."))).toBeNull();
  });

  it("gives up when there is no sentence or no match", () => {
    expect(clozeParts(entry("abandon", ""))).toBeNull();
    expect(clozeParts(entry("abandon", "Nothing relevant here."))).toBeNull();
    expect(hasCloze(entry("abandon", "We have to abandon the plan."))).toBe(true);
    expect(hasCloze(entry("abandon", ""))).toBe(false);
  });

  it("prefers the longest matching form", () => {
    // "abandoned" must win over "abandon" inside it.
    const forms = inflections("abandon");
    expect(forms).toContain("abandoned");
    expect(forms).toContain("abandoning");
  });
});
