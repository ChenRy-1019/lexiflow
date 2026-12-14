/**
 * FSRS integration.
 *
 * The reference project (Vocabulary Studio) uses a fixed ladder of intervals
 * — 1, 2, 4, 7, 15, 30 days — which treats every word identically. FSRS
 * instead models per-word memory state (stability and difficulty) and
 * schedules each word from the retention probability the learner chose, so
 * easy words drift further apart while fragile ones come back sooner.
 *
 * `ts-fsrs` is the official TypeScript port of the FSRS scheduler.
 */

import { createEmptyCard, fsrs, generatorParameters, type Card, type Grade } from "ts-fsrs";

import type { FsrsCard, Rating } from "./types";

/**
 * Stability, in days, at which a word counts as mastered.
 *
 * This used to be "two correct answers", which is far too optimistic: two
 * well-spaced reviews only lift stability to roughly 10-15 days, so a word
 * marked mastered at that point drops to about 85% retention after a month of
 * not seeing it and 74% after three. Stability is the quantity FSRS actually
 * models, so it is the honest thing to threshold on.
 *
 * Mastery is a badge, not a stop: mastered words are reviewed less often, they
 * are not removed from the schedule.
 */
export const MASTERY_STABILITY_DAYS = 30;

/**
 * The hour, in local time, that starts a new study day.
 *
 * `ts-fsrs` measures elapsed time in *UTC* calendar days. For a learner in
 * Beijing that means a review at 01:00 and one at 20:00 on the same local day
 * fall on different UTC dates, and FSRS counts a whole extra day of forgetting
 * that never happened. Shifting every timestamp by the local offset plus a
 * four-hour hand-over puts the day boundary at 4am local, which is the same
 * convention Anki uses — late-night study belongs to the day that just ended.
 */
export const STUDY_DAY_START_HOUR = 4;

/**
 * How far to shift a timestamp so its UTC calendar day equals its local study
 * day.
 *
 * Positive east of UTC. Only the day boundary matters, so the hour-level error
 * introduced by a DST change inside the interval does not matter here.
 */
export function studyDayShift(at: number = Date.now()): number {
  const localOffsetMs = -new Date(at).getTimezoneOffset() * 60_000;
  return localOffsetMs - STUDY_DAY_START_HOUR * 3_600_000;
}

/**
 * FSRS parameters tuned for language learners.
 *
 * The request retention is slightly above the library default: a learner
 * needs to *see* a word again before they can honestly claim to have learnt
 * it, so a 90% target would let words drift away too quickly.
 *
 * Learning steps are a single ten-minute step. The library default is
 * `1m 10m`, which asks for three passes on a word's first day; the second pass
 * adds almost nothing to long-term retention (repeating a card within a day is
 * massed practice, not spacing) and roughly a third of the first-day workload.
 */
const PARAMETERS = generatorParameters({
  enable_fuzz: true,
  enable_short_term: true,
  maximum_interval: 36500,
  request_retention: 0.9,
  learning_steps: ["10m"],
  relearning_steps: ["10m"],
});

let scheduler: ReturnType<typeof fsrs> | null = null;

function getScheduler(): ReturnType<typeof fsrs> {
  if (!scheduler) {
    scheduler = fsrs(PARAMETERS);
  }
  return scheduler;
}

/** Epoch milliseconds for "now". */
export function now(): number {
  return Date.now();
}

/**
 * Convert a library card into the flat shape stored in SQLite.
 *
 * Dates become epoch milliseconds so the value survives a JSON round trip
 * without any serialisation plugin. `shift` converts the scheduler's study
 * clock back to wall-clock time; pass the same shift that was used on the way
 * in.
 */
export function toCard(card: Card, shift = 0): FsrsCard {
  return {
    due: card.due.getTime() - shift,
    stability: card.stability,
    difficulty: card.difficulty,
    lastReview: card.last_review ? card.last_review.getTime() - shift : 0,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    learningSteps: card.learning_steps,
  };
}

/**
 * Rebuild a library card from the stored shape.
 *
 * `state` and `learning_steps` must be restored as they were: hard-coding a
 * review state here turned every learning card into a review card on its
 * second visit, which made the short-term scheduler unreachable and skipped
 * the remaining learning steps.
 */
export function fromCard(card: FsrsCard, shift = 0): Card {
  return {
    due: new Date(card.due + shift),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: 0,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps ?? 0,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state ?? 2,
    last_review: card.lastReview ? new Date(card.lastReview + shift) : undefined,
  } as Card;
}

/**
 * Compute the schedule for a review.
 *
 * `card` is `null` for a word the learner has never seen, which produces a
 * first-review schedule based on the chosen rating.
 */
export function review(
  card: FsrsCard | null,
  rating: Rating,
  reviewedAt: number = now(),
): { card: FsrsCard; log: unknown; state: number } {
  const s = getScheduler();
  const shift = studyDayShift(reviewedAt);
  const input = card ? fromCard(card, shift) : createEmptyCard(new Date(reviewedAt + shift));
  const result = s.next(input, new Date(reviewedAt + shift), rating as Grade);
  return {
    card: toCard(result.card, shift),
    log: result.log,
    state: result.card.state,
  };
}

/**
 * The intervals the learner would get for each button, used to label the
 * answer buttons with "10 min" / "3 days" and so on.
 */
export function previewIntervals(
  card: FsrsCard | null,
  reviewedAt: number = now(),
): Record<Rating, number> {
  const s = getScheduler();
  const shift = studyDayShift(reviewedAt);
  const input = card
    ? fromCard(card, shift)
    : createEmptyCard(new Date(reviewedAt + shift));
  const preview = s.repeat(input, new Date(reviewedAt + shift));

  const labels = { 1: 0, 2: 0, 3: 0, 4: 0 } as Record<Rating, number>;
  for (const entry of preview) {
    const rating = entry.log.rating as Rating;
    labels[rating] = (entry.card.due.getTime() - shift - reviewedAt) / 86_400_000;
  }
  return labels;
}

/** Render an interval expressed in days as a short human label. */
export function formatInterval(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return "—";

  const minutes = days * 24 * 60;

  // Learning steps are minutes apart, so a day-based label collapsed several
  // different schedules into the same "< 1h" and made the four buttons look
  // identical. Minutes are shown explicitly instead.
  if (minutes < 1) return "<1m";
  if (minutes < 60) return `${Math.round(minutes)}m`;
  if (days < 1) return `${Math.round(days * 24)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${(days / 30).toFixed(1)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}

/**
 * Estimate the probability that the learner still remembers a word.
 *
 * This drives the "记忆强度" readout and lets the home page sort by
 * fragility rather than by raw due date.
 */
export function retrievability(card: FsrsCard, at: number = now()): number {
  const s = getScheduler();
  const shift = studyDayShift(at);
  const value = s.get_retrievability(fromCard(card, shift), new Date(at + shift), false);
  return Math.max(0, Math.min(1, value));
}

/**
 * Decide whether a word counts as mastered.
 *
 * Mastery is a function of how well the word is held in memory, not of how
 * many times the learner happened to answer it. Two quick answers a day apart
 * can leave stability at three days; thirty days of stability means the word
 * will still be there in a month.
 */
export function isMastered(card: FsrsCard | null): boolean {
  if (!card) return false;
  return (card.stability ?? 0) >= MASTERY_STABILITY_DAYS;
}
