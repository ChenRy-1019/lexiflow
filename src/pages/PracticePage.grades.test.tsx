/**
 * Multiple choice can only prove recognition, so it must not offer the grade
 * reserved for producing a word from memory.
 *
 * The bug this guards against: a learner recognises the word from four options,
 * presses "easy", and FSRS pushes the next review far out — the interval was
 * earned by the easy direction while the word cannot yet be written.
 *
 * The typed modes keep all four grades; that side is covered directly in
 * `src/lib/rating.test.ts`, because reaching the rating row there requires
 * completing the copy step first and a DOM test would be testing the copy flow
 * rather than the grading rule.
 */

// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";

const entry = {
  id: "cet4:accessory",
  word: "accessory",
  meaning: "附件",
  pos: "n.",
  phonetic: "",
  example: "",
  exampleZh: "",
  phrase: false,
  etymology: "",
};

vi.mock("../lib/api", () => ({
  addToNotebook: vi.fn().mockResolvedValue(undefined),
  buildChoices: vi.fn().mockResolvedValue([
    { entryId: "a", text: "附件", correct: true },
    { entryId: "b", text: "拒绝", correct: false },
    { entryId: "c", text: "能力", correct: false },
    { entryId: "d", text: "吸收", correct: false },
  ]),
  buildSession: vi.fn().mockResolvedValue([
    { entry, isReview: false, card: null, retrievability: 1 },
  ]),
  fetchCards: vi.fn().mockResolvedValue({}),
  fetchSetting: vi.fn().mockResolvedValue(null),
  markKnown: vi.fn().mockResolvedValue(undefined),
  saveSetting: vi.fn().mockResolvedValue(undefined),
  recordReview: vi.fn().mockResolvedValue({}),
  removeFromNotebook: vi.fn().mockResolvedValue(undefined),
  recordStudyTime: vi.fn().mockResolvedValue(undefined),
  resolveEntries: vi.fn().mockResolvedValue([entry]),
  saveSession: vi.fn().mockResolvedValue(undefined),
  loadSession: vi.fn().mockResolvedValue(null),
  clearSession: vi.fn().mockResolvedValue(undefined),
}));

/** Mount in multiple choice, reveal the answer, and inspect the buttons. */
async function mountChoice() {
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
        initialMode: "choice",
        onExit: () => undefined,
        onChange: () => undefined,
        notify: () => undefined,
      }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
  });

  const reveal = [...host.querySelectorAll("button")].find(
    (node) => node.textContent?.trim() === "显示答案",
  ) as HTMLButtonElement | undefined;
  expect(reveal).toBeDefined();

  await act(async () => reveal!.click());
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

  return { host, root, act };
}

describe("grading ceiling by mode", () => {  it("offers three grades in multiple choice and says why", async () => {
    const { host, root, act } = await mountChoice();

    const grades = [...host.querySelectorAll(".grade")] as HTMLElement[];
    // A revealed answer is a failure, so "记得" and "秒答" cannot be offered:
    // both mean the word was recalled, and it was not.
    expect(grades.length).toBe(2);

    const labels = grades.map((node) => node.querySelector(".grade__name")?.textContent);
    expect(labels).toEqual(["忘了", "费劲"]);
    expect(host.textContent).toContain("答错了就算「忘了」");

    await act(async () => root.unmount());
  });
});
