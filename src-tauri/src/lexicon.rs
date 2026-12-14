//! The vocabulary store.
//!
//! The wordbook file is bundled with the application and loaded once at
//! startup. It is immutable at runtime, so it lives in memory and is shared
//! behind an `Arc` rather than being read from disk on every query.

use std::collections::HashMap;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::error::{AppError, AppResult};

/// One dictionary entry.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub word: String,
    pub meaning: String,
    pub pos: String,
    pub phonetic: String,
    pub example: String,
    pub example_zh: String,
    pub phrase: bool,
    pub etymology: String,
}

/// Metadata for one wordbook.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Wordbook {
    pub id: String,
    pub name: String,
    pub category: String,
    pub short: String,
    pub description: String,
    pub total: usize,
}

/// The bundled lexicon file: a map of book id to its entries.
#[derive(Debug, Deserialize)]
struct LexiconFile {
    books: HashMap<String, Vec<Entry>>,
    #[serde(default)]
    meta: HashMap<String, Wordbook>,
}

/// One example sentence, as it appears in `examples.json`.
#[derive(Debug, Clone, Deserialize)]
pub struct Example {
    pub en: String,
    pub zh: String,
}

/// The bundled example-sentence file.
#[derive(Debug, Deserialize)]
struct ExamplesFile {
    /// Kept for diagnostics; the loader does not depend on the value.
    #[serde(default)]
    #[allow(dead_code)]
    version: u32,
    examples: HashMap<String, Example>,
}

/// An in-memory, read-only view over the bundled vocabulary.
pub struct Lexicon {
    entries: HashMap<String, Entry>,
    /// Entry ids grouped by the wordbook they belong to.
    by_book: HashMap<String, Vec<String>>,
    /// Wordbooks in display order.
    books: Vec<Wordbook>,
}

impl Lexicon {
    /// Load the lexicon from its JSON payload.
    pub fn from_json(raw: &str) -> AppResult<Self> {
        let parsed: LexiconFile = serde_json::from_str(raw)?;

        let mut entries = HashMap::with_capacity(16_384);
        let mut by_book: HashMap<String, Vec<String>> = HashMap::new();

        for (book_id, book_entries) in parsed.books {
            let mut ids = Vec::with_capacity(book_entries.len());
            for entry in book_entries {
                ids.push(entry.id.clone());
                entries.insert(entry.id.clone(), entry);
            }
            by_book.insert(book_id, ids);
        }

        let mut books: Vec<Wordbook> = parsed
            .meta
            .into_values()
            .map(|mut meta| {
                meta.total = by_book.get(&meta.id).map(|ids| ids.len()).unwrap_or(0);
                meta
            })
            .collect();
        books.sort_by(|a, b| a.name.cmp(&b.name));

        Ok(Lexicon {
            entries,
            by_book,
            books,
        })
    }

    /// All wordbooks, in display order.
    pub fn books(&self) -> &[Wordbook] {
        &self.books
    }

    /// Fill in example sentences for entries that have none of their own.
    ///
    /// The bundled lexicon carries examples for a handful of entries; the
    /// corpus supplies a sentence for about a third of the vocabulary. Entries
    /// that already have one are left alone so a curated example always wins.
    pub fn apply_examples(&mut self, examples: HashMap<String, Example>) {
        if examples.is_empty() {
            return;
        }
        for entry in self.entries.values_mut() {
            if !entry.example.trim().is_empty() {
                continue;
            }
            if let Some(example) = examples.get(&entry.word.to_lowercase()) {
                entry.example = example.en.clone();
                entry.example_zh = example.zh.clone();
            }
        }
    }

    /// Look up one entry.
    pub fn entry(&self, entry_id: &str) -> Option<&Entry> {
        self.entries.get(entry_id)
    }

    /// The entry ids of one wordbook.
    pub fn book_entries(&self, book_id: &str) -> &[String] {
        self.by_book.get(book_id).map(|v| v.as_slice()).unwrap_or(&[])
    }

    /// Total number of entries across every wordbook.
    pub fn total_entries(&self) -> usize {
        self.entries.len()
    }

    /// Resolve a list of entry ids into entries, skipping unknown ids.
    pub fn resolve(&self, ids: &[String]) -> Vec<Entry> {
        ids.iter()
            .filter_map(|id| self.entries.get(id).cloned())
            .collect()
    }

    /// Search entries by headword or gloss, capped at `limit` results.
    pub fn search(&self, query: &str, limit: usize) -> Vec<Entry> {
        let needle = crate::util::normalise_answer(query);
        if needle.is_empty() {
            return Vec::new();
        }
        let mut hits = Vec::new();
        for entry in self.entries.values() {
            let head = crate::util::normalise_answer(&entry.word);
            if head.contains(&needle) || entry.meaning.contains(query.trim()) {
                hits.push(entry.clone());
                if hits.len() >= limit {
                    break;
                }
            }
        }
        hits.sort_by(|a, b| a.word.cmp(&b.word));
        hits
    }
}

/// Shared handle to the loaded lexicon.
pub type SharedLexicon = Arc<Lexicon>;

/// Load the lexicon bundled as a Tauri resource.
pub fn load_bundled(app: &tauri::AppHandle) -> AppResult<SharedLexicon> {
    let resource = app
        .path()
        .resolve("lexicon.json", tauri::path::BaseDirectory::Resource)
        .map_err(|err| AppError::Vocabulary(format!("cannot resolve lexicon.json: {err}")))?;

    let raw = std::fs::read_to_string(&resource)
        .map_err(|err| AppError::Vocabulary(format!("cannot read lexicon.json: {err}")))?;

    let mut lexicon = Lexicon::from_json(&raw)?;

    // The example corpus is optional. A build without the Tatoeba dump simply
    // ships none, and every entry keeps the example it came with — which for
    // most entries is empty.
    if let Ok(path) = app
        .path()
        .resolve("examples.json", tauri::path::BaseDirectory::Resource)
    {
        match std::fs::read_to_string(&path) {
            Ok(text) => match serde_json::from_str::<ExamplesFile>(&text) {
                Ok(file) => lexicon.apply_examples(file.examples),
                Err(err) => eprintln!("examples.json ignored: {err}"),
            },
            Err(err) => eprintln!("examples.json unreadable: {err}"),
        }
    }

    Ok(Arc::new(lexicon))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(word: &str, example: &str) -> Entry {
        Entry {
            id: format!("book:{word}"),
            word: word.into(),
            meaning: "释义".into(),
            pos: "n.".into(),
            phonetic: String::new(),
            example: example.into(),
            example_zh: String::new(),
            phrase: false,
            etymology: String::new(),
        }
    }

    #[test]
    fn the_real_files_merge_as_expected() {
        // Both files are generated and not committed, so a clean clone runs no
        // assertion here; with the data present this is the only check that the
        // two files actually line up.
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .expect("crate lives inside the repository");
        let lexicon_path = root.join("data").join("lexicon.json");
        let examples_path = root.join("data").join("examples.json");
        if !lexicon_path.exists() || !examples_path.exists() {
            return;
        }

        let raw = std::fs::read_to_string(&lexicon_path).expect("lexicon readable");
        let mut lexicon = Lexicon::from_json(&raw).expect("lexicon parses");

        let before = lexicon
            .entries
            .values()
            .filter(|entry| !entry.example.trim().is_empty())
            .count();

        let text = std::fs::read_to_string(&examples_path).expect("examples readable");
        let file: ExamplesFile = serde_json::from_str(&text).expect("examples parse");
        lexicon.apply_examples(file.examples);

        let after = lexicon
            .entries
            .values()
            .filter(|entry| !entry.example.trim().is_empty())
            .count();

        assert!(
            after > before,
            "merging should add examples ({before} -> {after})"
        );
        // The corpus covers roughly a third of the vocabulary. A large drop
        // would mean the file no longer matches the lexicon's headwords.
        let covered = after - before;
        assert!(
            covered > 3_000,
            "expected thousands of examples, got {covered}"
        );
    }

    #[test]
    fn examples_only_fill_entries_that_have_none() {
        let mut entries_by_word: HashMap<String, Entry> = HashMap::new();
        entries_by_word.insert("abandon".into(), entry("abandon", ""));
        entries_by_word.insert("ability".into(), entry("ability", "A curated example."));

        let mut lexicon = Lexicon {
            entries: HashMap::new(),
            by_book: HashMap::new(),
            books: Vec::new(),
        };
        // Keyed by entry id, as the real loader does.
        lexicon
            .entries
            .insert("book:abandon".into(), entries_by_word["abandon"].clone());
        lexicon
            .entries
            .insert("book:ability".into(), entries_by_word["ability"].clone());

        let mut examples = HashMap::new();
        examples.insert(
            "abandon".to_string(),
            Example {
                en: "We have to abandon the plan.".into(),
                zh: "我们只能放弃这个计划。".into(),
            },
        );
        examples.insert(
            "ability".to_string(),
            Example {
                en: "This should not replace the curated one.".into(),
                zh: "不应覆盖。".into(),
            },
        );

        lexicon.apply_examples(examples);

        let abandon = lexicon.entries.get("book:abandon").unwrap();
        assert_eq!(abandon.example, "We have to abandon the plan.");
        assert_eq!(abandon.example_zh, "我们只能放弃这个计划。");

        let ability = lexicon.entries.get("book:ability").unwrap();
        assert_eq!(ability.example, "A curated example.");
        assert!(ability.example_zh.is_empty());
    }
}
