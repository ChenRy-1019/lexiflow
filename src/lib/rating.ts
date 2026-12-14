/**
 * How each practice mode is allowed to grade a word.
 *
 * The three modes ask for very different things. Choosing the right gloss from
 * four options is recognition: seeing the word again is enough to pick it out.
 * Spelling it from a Chinese prompt is production, which fails far more often.
 *
 * Both currently feed the same FSRS card, so an "I recognised it instantly" in
 * multiple choice is recorded with the same weight as "I produced it without
 * hesitation". FSRS raises stability on that evidence and the word comes back
 * later than it should — the interval was earned by the easy direction.
 *
 * Until recognition and production are separate cards, the cheap correction is
 * to stop recognition from claiming the top grade. Three buttons is a truthful
 * ceiling: the learner may feel sure, but a four-option prompt cannot prove
 * they could have written the word.
 */

import type { Rating, StudyMode } from "./types";

/** The grades each mode offers, in button order. */
export const RATINGS_BY_MODE: Record<StudyMode, Rating[]> = {
  spelling: [1, 2, 3, 4],
  dictation: [1, 2, 3, 4],
  // Filling a blank from a sentence is production: the learner has to write
  // the word, so the top grade is honestly available.
  cloze: [1, 2, 3, 4],
  // Recognition only. "Easy" is reserved for production.
  choice: [1, 2, 3],
};

/**
 * The grade actually recorded for `mode`.
 *
 * A stray shortcut key (or a stale button) must not smuggle a fourth grade
 * into a mode that does not offer one.
 */
export function clampRating(mode: StudyMode, rating: Rating): Rating {
  return RATINGS_BY_MODE[mode].includes(rating) ? rating : 3;
}

/** Whether this mode can record the top grade at all. */
export function offersEasy(mode: StudyMode): boolean {
  return RATINGS_BY_MODE[mode].includes(4);
}

/**
 * The grades offered after the answer has been shown.
 *
 * Only a failure reaches this row now — a correct answer is recorded and
 * advanced straight away. Offering "记得" or "秒答" underneath a word the
 * learner just got wrong is a contradiction: those grades mean the word was
 * recalled, and the evidence says it was not. What is left is the honest
 * question: was it gone completely, or was it almost there?
 */
export const GRADES_AFTER_FAILURE: Rating[] = [1, 2];
