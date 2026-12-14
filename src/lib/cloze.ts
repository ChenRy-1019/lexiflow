/**
 * Turning an example sentence into a cloze question.
 *
 * The sentence comes from a corpus and was not written for this exercise, so
 * three things have to be true before it can be used:
 *
 * 1. the sentence actually contains the headword,
 * 2. it contains it as a word, not as part of a longer one ("art" inside
 *    "article" would make the blank unanswerable),
 * 3. the form can be recognised as the headword's, including the regular
 *    inflections a learner meets constantly.
 *
 * Anything else returns `null`, and the caller falls back to asking for the
 * spelling from the gloss. A blank that cannot be filled is worse than no
 * blank at all.
 */

/** The two fields a cloze question needs. */
export interface ClozeCandidate {
  word: string;
  example: string;
}

export interface ClozeParts {
  /** Text before the blank. */
  before: string;
  /** The surface form that was blanked, as it appears in the sentence. */
  matched: string;
  /** Text after the blank. */
  after: string;
}

/** Regular forms of `word` that a learner would recognise as the same word. */
export function inflections(word: string): string[] {
  const base = word.toLowerCase();
  const forms = new Set<string>([base]);

  if (/[^aeiou]y$/.test(base)) {
    // carry -> carries, carried
    forms.add(`${base.slice(0, -1)}ies`);
    forms.add(`${base.slice(0, -1)}ied`);
  } else {
    forms.add(`${base}s`);
    forms.add(`${base}es`);
    forms.add(`${base}ed`);
    forms.add(`${base}ing`);
  }

  // A silent final "e" is dropped before a suffix: make -> making, made.
  if (base.endsWith("e") && base.length > 3) {
    forms.add(`${base}d`);
    forms.add(`${base.slice(0, -1)}ing`);
  }

  // Consonant doubling: stop -> stopped, stopping.
  if (/[^aeiou][aeiou][bdgklmnprt]$/.test(base)) {
    const doubled = base + base.slice(-1);
    forms.add(`${doubled}ed`);
    forms.add(`${doubled}ing`);
  }

  return [...forms];
}

/** Whether the sentence can reasonably be turned into a blank for this word. */
export function clozeParts(entry: ClozeCandidate): ClozeParts | null {
  const sentence = (entry.example ?? "").trim();
  if (!sentence) return null;

  const forms = inflections(entry.word).sort((a, b) => b.length - a.length);
  // Longest first so "abandoned" is preferred over "abandon" inside it.
  const pattern = new RegExp(`\\b(${forms.map(escape).join("|")})\\b`, "i");
  const match = pattern.exec(sentence);
  if (!match) return null;

  const start = match.index;
  const matched = match[0];
  return {
    before: sentence.slice(0, start),
    matched,
    after: sentence.slice(start + matched.length),
  };
}

/**
 * Whether a cloze question can be built at all, which is what decides if the
 * mode is offered for this word.
 */
export function hasCloze(entry: ClozeCandidate): boolean {
  return clozeParts(entry) !== null;
}

/** Escape a literal string for use inside a regular expression. */
function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
