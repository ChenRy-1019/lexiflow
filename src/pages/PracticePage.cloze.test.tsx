/**
 * The cloze mode asks the learner to fill a blank in a real sentence.
 *
 * Only about a third of the vocabulary has a usable example, so the mode has to
 * degrade into an ordinary spelling prompt for the rest rather than showing an
 * empty sentence with nothing to fill.
 */

// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

const withExample = {
  id: "cet4:abandon",
  word: "abandon",
  meaning: "放弃",
  pos: "v.",
  phonetic: "",
  example: "We have to abandon the plan.",
  exampleZh: "我们不得不放弃这个计划。",
  phrase: false,
  etymology: "",
};

const withoutExample = {
  id: "cet4:ability",
  word: "ability",
  meaning: "能力",
  pos: "n.",
  phonetic: "",
  example: "",
  exampleZh: "",
  phrase: false,
  etymology: "",
};

let currentEntry = withExample;

vi.mock("../lib/api", () => ({
  addToNotebook: vi.fn().mockResolvedValue(undefined),
  buildChoices: vi.fn().mockResolvedValue([]),
  buildSession: vi.fn().mockImplementation(() =>
    Promise.resolve([{ entry: currentEntry, isReview: false, card: null, retrievability: 1 }]),
  ),
  fetchCards: vi.fn().mockResolvedValue({}),
  fetchSetting: vi.fn().mockResolvedValue(null),
  markKnown: vi.fn().mockResolvedValue(undefined),
  saveSetting: vi.fn().mockResolvedValue(undefined),
  recordReview: vi.fn().mockResolvedValue({}),
  removeFromNotebook: vi.fn().mockResolvedValue(undefined),
  recordStudyTime: vi.fn().mockResolvedValue(undefined),
  resolveEntries: vi.fn().mockImplementation(() => Promise.resolve([currentEntry])),
  saveSession: vi.fn().mockResolvedValue(undefined),
  loadSession: vi.fn().mockResolvedValue(null),
  clearSession: vi.fn().mockResolvedValue(undefined),
}));

async function mountCloze(entry: typeof withExample, mode: "cloze" | "spelling" = "cloze") {
  currentEntry = entry;
  const { createRoot } = await import("react-dom/client");
  const { createElement, act } = await import("react");
  const { default: PracticePage } = await import("./PracticePage");

  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById("host")!;
  const root = createRoot(host);

  await act(async () => {
    root.render(
      createElement(PracticePage, {
        books: [],
        initialMode: mode,
        onExit: () => undefined,
        onChange: () => undefined,
        notify: () => undefined,
      }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
  });

  return { host, root, act };
}

describe("cloze mode", () => {
  it("blanks the word inside its sentence", async () => {
    const { host, root, act } = await mountCloze(withExample);

    const sentence = host.querySelector(".cloze__sentence");
    expect(sentence).not.toBeNull();
    expect(sentence!.textContent).toContain("We have to");
    expect(sentence!.textContent).toContain("the plan.");
    // The word itself must not be visible, or there is nothing to recall.
    expect(sentence!.textContent).not.toContain("abandon");

    const blank = host.querySelector(".cloze__blank") as HTMLElement | null;
    expect(blank).not.toBeNull();
    // The blank is drawn as a rule, so its width carries the hint instead of
    // any text content.
    expect(blank!.style.width).toMatch(/^\d+ch$/);

    await act(async () => root.unmount());
  });

  it("falls back to the gloss when there is no usable sentence", async () => {
    const { host, root, act } = await mountCloze(withoutExample);

    expect(host.querySelector(".cloze__sentence")).toBeNull();
    // The ordinary spelling prompt is what remains.
    expect(host.textContent).toContain("能力");
    // And it says so: without the note the switch looked like a broken mode.
    expect(host.querySelector(".cloze__fallback")?.textContent).toContain(
      "这个词还没有例句",
    );

    await act(async () => root.unmount());
  });

  it("does not show the fallback note outside cloze mode", async () => {
    const { host, root, act } = await mountCloze(withoutExample, "spelling");

    // Spelling mode is already the plain prompt; explaining a fallback there
    // would be noise.
    expect(host.querySelector(".cloze__fallback")).toBeNull();

    await act(async () => root.unmount());
  });
});
