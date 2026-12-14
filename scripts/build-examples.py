#!/usr/bin/env python3
"""Build the example-sentence dataset from the Tatoeba English-Chinese corpus.

Input  : data/_upstream/tatoeba-cmn-en.txt.zip
         Tatoeba sentence pairs, CC BY 2.0. Download from
         https://object.pouta.csc.fi/OPUS-Tatoeba/v2/moses/cmn-en.txt.zip
Output : data/examples.json

Why this is a separate file instead of fields inside lexicon.json: the lexicon
is generated from several upstream sources and rebuilding it to add a sentence
per word would churn every entry id. This file is looked up by headword at load
time and only fills entries that have no example of their own.

The corpus only covers part of the vocabulary — around a third of headwords get
a sentence. Everything else keeps an empty example, and the practice page has to
cope with that rather than showing an empty panel.
"""

import json
import re
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORPUS = ROOT / "data" / "_upstream" / "tatoeba-cmn-en.txt.zip"
# OpenCC's per-character Traditional -> Simplified table (Apache-2.0). Tatoeba's
# Chinese side mixes both scripts; the interface is Simplified, so the examples
# have to be converted or a learner meets three scripts in one screen.
SIMPLIFIER = ROOT / "data" / "_upstream" / "opencc-tscharacters.txt"
LEXICON = ROOT / "data" / "lexicon.json"
OUTPUT = ROOT / "data" / "examples.json"

# A sentence a learner can read once and repeat.
MIN_WORDS = 4
MAX_WORDS = 18
MAX_CHARS = 110

WORD = re.compile(r"[A-Za-z][A-Za-z'-]*")


def load_simplifier():
    """Read the Traditional -> Simplified table, or nothing if unavailable."""
    if not SIMPLIFIER.exists():
        print(f"note: {SIMPLIFIER.name} missing, Chinese is left as-is", file=sys.stderr)
        return {}

    table = {}
    for line in SIMPLIFIER.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) != 2:
            continue
        # Several simplified forms can map to one traditional character; the
        # first is OpenCC's preferred one.
        table[parts[0]] = parts[1].split(" ")[0]
    return table


def make_converter():
    """Pick the best Traditional -> Simplified converter available.

    A per-character table gets a whole class of words wrong, because many
    traditional characters have several simplified forms and the choice depends
    on the word: 藉由 is 借由, not 藉由; 回覆 is 回复; 計劃 is 计划. OpenCC
    ships phrase tables and resolves those, so it is used when installed
    (`pip install opencc-python-reimplemented`). The character table remains as
    a fallback so the script still runs on a bare machine.
    """
    try:
        import opencc  # type: ignore

        converter = opencc.OpenCC("t2s")
        base = lambda text: converter.convert(text)
    except Exception:
        table = load_simplifier()
        base = lambda text: "".join(table.get(char, char) for char in text) if table else text

    # Variants OpenCC leaves alone because they are not in its standard table.
    extra = {"舖": "铺", "牠": "它", "祂": "他"}

    def convert(text):
        return "".join(extra.get(char, char) for char in base(text))

    return convert


def load_pairs():
    with zipfile.ZipFile(CORPUS) as archive:
        names = archive.namelist()
        english = next(name for name in names if name.endswith(".en"))
        chinese = next(name for name in names if name.endswith(".cmn"))
        lines_en = archive.read(english).decode("utf-8").splitlines()
        lines_zh = archive.read(chinese).decode("utf-8").splitlines()

    pairs = []
    for en, zh in zip(lines_en, lines_zh):
        en, zh = en.strip(), zh.strip()
        if not en or not zh or len(en) > MAX_CHARS:
            continue
        # The corpus talks about itself in a few sentences ("This is why
        # Tatoeba is collaborative"). They teach nothing about the headword.
        if "tatoeba" in en.lower():
            continue
        # Quoted lines are dialogue fragments: `"Let's play tennis." "Yes
        # let's."` makes a poor example, and the blank lands between two
        # speakers rather than inside one sentence.
        if any(mark in en for mark in ('"', "“", "”", "「", "」")):
            continue
        words = WORD.findall(en)
        if not (MIN_WORDS <= len(words) <= MAX_WORDS):
            continue
        # One sentence per example: a two-sentence quote is harder to read and
        # leaves the blank floating between two thoughts.
        sentences = len(re.findall(r"[.!?]", en))
        if sentences > 1:
            continue
        pairs.append((en, zh, len(words), sentences))
    return pairs


def headwords():
    with LEXICON.open(encoding="utf-8") as fh:
        data = json.load(fh)

    found = set()
    for entries in data["books"].values():
        for entry in entries:
            word = entry["word"].strip()
            # Phrases and hyphenated compounds are matched by the same token
            # rule as the corpus, so only plain words are considered here.
            if 3 <= len(word) <= 20 and re.fullmatch(r"[A-Za-z]+", word):
                found.add(word.lower())
    return found


def main():
    if not CORPUS.exists():
        print(f"missing corpus: {CORPUS}", file=sys.stderr)
        print("download it from https://object.pouta.csc.fi/OPUS-Tatoeba/v2/moses/cmn-en.txt.zip")
        return 1
    if not LEXICON.exists():
        print(f"missing lexicon: {LEXICON} (run npm run lexicon:build)", file=sys.stderr)
        return 1

    wanted = headwords()
    pairs = load_pairs()
    simplify = make_converter()

    # For each word, keep the best sentence that uses it: a single short
    # sentence beats a long one that happens to contain the word, because it is
    # what a learner can actually read once and repeat.
    best = {}
    for en, zh, length, sentences in pairs:
        tokens = {token.lower() for token in WORD.findall(en)}
        for token in tokens & wanted:
            current = best.get(token)
            if current is None or (sentences, length) < (current[0], current[1]):
                best[token] = (sentences, length, en, zh)

    converted = 0
    examples = {}
    for word, (_, _, en, zh) in sorted(best.items()):
        simplified = simplify(zh)
        if simplified != zh:
            converted += 1
        examples[word] = {"en": en, "zh": simplified}

    payload = {
        "version": 1,
        "source": "Tatoeba (CC BY 2.0)",
        "attribution": "Example sentences from Tatoeba, https://tatoeba.org",
        "examples": examples,
    }

    OUTPUT.write_text(json.dumps(payload, ensure_ascii=False, indent=0) + "\n", encoding="utf-8")
    size_kb = OUTPUT.stat().st_size / 1024
    print(f"headwords considered : {len(wanted)}")
    print(f"examples written     : {len(best)} ({len(best) / len(wanted):.1%})")
    print(f"converted to simplified: {converted}")
    print(f"output               : {OUTPUT.relative_to(ROOT)} ({size_kb:.0f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
