/**
 * How the practice modes take turns.
 *
 * Practising a whole session in one mode is blocked practice: the learner gets
 * good at that one task and the word stays tied to it. Interleaving the tasks
 * inside a session forces the word to be retrieved through a different route
 * each time, which is the effect Lafleur and Kanazawa (2024) measured over two
 * academic semesters — the interleaved group outperformed the blocked one on a
 * delayed post-test (p = .002, r = .36).
 *
 * The cycle is deliberately short (three steps) so each mode comes round again
 * within a few words rather than in separate blocks.
 */

import type { StudyMode } from "./types";

/** The modes, in the order a rotating session visits them. */
export const MODE_CYCLE: StudyMode[] = ["spelling", "choice", "dictation", "cloze"];

/**
 * The mode after `current` in the cycle.
 *
 * `available` narrows the cycle to what this word can actually support: a word
 * without a usable example cannot be asked as a cloze, and rotating into a
 * blank that cannot be filled would look like a bug. Passing an empty list
 * falls back to `current` rather than stalling.
 */
export function nextMode(
  current: StudyMode,
  available: StudyMode[] = MODE_CYCLE,
): StudyMode {
  if (available.length === 0) return current;
  const index = available.indexOf(current);
  // An unknown or unavailable mode starts the rotation from the front.
  if (index === -1) return available[0];
  return available[(index + 1) % available.length];
}
