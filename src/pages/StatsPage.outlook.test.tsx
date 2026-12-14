/**
 * The statistics page has to answer two questions the old layout ignored:
 * how much work is waiting this week, and which words are not sticking.
 */

// @vitest-environment jsdom

import { act } from "react";
import { describe, expect, it, vi } from "vitest";

const stats = {
  todayNew: 4,
  dueCount: 12,
  started: 300,
  mastered: 40,
  streak: 6,
  weekly: [3, 0, 5, 2, 8, 1, 4],
  studySeconds: 7200,
  weekReviews: 60,
  weekAccuracy: 85,
  bestStreak: 11,
  // Overdue work is folded into day zero by the backend.
  forecast: [18, 6, 0, 9, 3, 0, 1],
  // Twenty-six weeks of daily activity, oldest first.
  heatmap: Array.from({ length: 182 }, (_, index) => index % 5),
  leeches: [
    { entryId: "cet4:abandon", word: "abandon", meaning: "放弃", lapses: 12 },
    { entryId: "cet4:ability", word: "ability", meaning: "能力", lapses: 9 },
  ],
};

const books = [
  {
    id: "cet4",
    name: "四级核心",
    category: "考试",
    short: "CET4",
    description: "",
    total: 4000,
    started: 300,
    mastered: 40,
  },
];

async function render(
  onStartWords?: (ids: string[]) => void,
  options?: { knownWords?: unknown[]; onForgetKnown?: (id: string) => void },
) {
  const { createRoot } = await import("react-dom/client");
  const { createElement } = await import("react");
  const { default: StatsPage } = await import("./StatsPage");

  document.body.innerHTML = '<div id="host"></div>';
  const host = document.getElementById("host")!;
  const root = createRoot(host);

  await act(async () => {
    root.render(
      createElement(StatsPage, {
        stats,
        books,
        onStartWords,
        knownWords: options?.knownWords ?? [],
        onForgetKnown: options?.onForgetKnown,
      }),
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

  return { host, root };
}

describe("statistics outlook", () => {
  it("shows the review load for the next seven days", async () => {
    const { host, root } = await render();
    const text = host.textContent ?? "";
    expect(text).toContain("未来七天复习量");
    // 18 + 6 + 0 + 9 + 3 + 0 + 1
    expect(text).toContain("共 37 张");
    await act(async () => root.unmount());
  });

  it("lists the words that keep being forgotten", async () => {
    const { host, root } = await render();
    const words = [...host.querySelectorAll(".leech__word")].map((node) => node.textContent);
    expect(words).toEqual(["abandon", "ability"]);
    expect(host.textContent).toContain("忘 12 次");
    await act(async () => root.unmount());
  });

  it("draws one cell per day of the activity grid", async () => {
    const { host, root } = await render();
    const cells = host.querySelectorAll(".heatmap .heatmap__cell");
    // 182 days plus the alignment cells at either end.
    expect(cells.length).toBeGreaterThanOrEqual(182);
    expect(host.textContent).toContain("学习热力图");
    await act(async () => root.unmount());
  });

  it("lets a known-word mark be taken back", async () => {
    const onForgetKnown = vi.fn();
    const knownWords = [
      {
        id: "cet4:the",
        word: "the",
        meaning: "这",
        phonetic: "",
        pos: "",
        example: "",
        exampleZh: "",
        phrase: false,
        etymology: "",
      },
    ];
    const { host, root } = await render(undefined, { knownWords, onForgetKnown });

    const button = [...host.querySelectorAll("button")].find(
      (node) => node.textContent?.trim() === "取消",
    ) as HTMLButtonElement | undefined;
    expect(button).toBeDefined();

    await act(async () => button!.click());
    expect(onForgetKnown).toHaveBeenCalledWith("cet4:the");
    await act(async () => root.unmount());
  });

  it("can practise exactly the words in the repair list", async () => {
    const onStartWords = vi.fn();
    const { host, root } = await render(onStartWords);

    const button = [...host.querySelectorAll("button")].find((node) =>
      node.textContent?.includes("集中复习"),
    ) as HTMLButtonElement | undefined;
    expect(button).toBeDefined();

    await act(async () => button!.click());
    expect(onStartWords).toHaveBeenCalledWith(["cet4:abandon", "cet4:ability"]);
    await act(async () => root.unmount());
  });
});
