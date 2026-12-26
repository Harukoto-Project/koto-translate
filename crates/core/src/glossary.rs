use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::{Error, Result};
use crate::lang;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub source_term: String,
    pub target_term: String,
    pub source_lang: String,
    pub target_lang: String,
    #[serde(default)]
    pub note: String,
    pub enabled: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryInput {
    #[serde(default)]
    pub id: Option<String>,
    pub source_term: String,
    pub target_term: String,
    pub source_lang: String,
    pub target_lang: String,
    #[serde(default)]
    pub note: String,
    #[serde(default = "enabled")]
    pub enabled: bool,
}

fn enabled() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Term {
    pub source: String,
    pub target: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Glossary {
    pub entries: Vec<Entry>,
}

fn validate_term(term: &str) -> Result<String> {
    let term = term.trim();
    if term.is_empty() {
        return Err(Error::new("用語を入力してください。"));
    }
    if term.contains("=>") || term.contains(['\n', '\r']) || term.contains("<|plamo:") {
        return Err(Error::new("用語に「=>」、改行、「<|plamo:」は使えません。"));
    }
    Ok(term.to_owned())
}

fn same_key(entry: &Entry, term: &str, source: &str, target: &str) -> bool {
    entry.source_term.to_lowercase() == term.to_lowercase()
        && lang::base(&entry.source_lang) == lang::base(source)
        && lang::base(&entry.target_lang) == lang::base(target)
}

impl Glossary {
    pub fn save(&mut self, input: EntryInput, now: &str) -> Result<Entry> {
        let source_term = validate_term(&input.source_term)?;
        let target_term = validate_term(&input.target_term)?;
        if lang::find(&input.source_lang).is_none() || lang::find(&input.target_lang).is_none() {
            return Err(Error::new("用語の言語を選んでください。"));
        }
        let existing = match &input.id {
            Some(id) => Some(
                self.entries
                    .iter()
                    .position(|entry| entry.id == *id)
                    .ok_or_else(|| Error::new("編集する用語が見つかりません。"))?,
            ),
            None => self.entries.iter().position(|entry| {
                same_key(entry, &source_term, &input.source_lang, &input.target_lang)
            }),
        };
        let (id, created_at) = match existing {
            Some(index) => {
                let entry = self.entries.remove(index);
                (entry.id, entry.created_at)
            }
            None => (Uuid::new_v4().to_string(), now.to_owned()),
        };
        self.entries
            .retain(|entry| !same_key(entry, &source_term, &input.source_lang, &input.target_lang));
        let entry = Entry {
            id,
            source_term,
            target_term,
            source_lang: input.source_lang,
            target_lang: input.target_lang,
            note: input.note.trim().to_owned(),
            enabled: input.enabled,
            created_at,
            updated_at: now.to_owned(),
        };
        self.entries.insert(0, entry.clone());
        Ok(entry)
    }

    pub fn delete(&mut self, id: &str) {
        self.entries.retain(|entry| entry.id != id);
    }

    pub fn toggle(&mut self, id: &str, enabled: bool, now: &str) -> Result<()> {
        let entry = self
            .entries
            .iter_mut()
            .find(|entry| entry.id == id)
            .ok_or_else(|| Error::new("用語が見つかりません。"))?;
        entry.enabled = enabled;
        entry.updated_at = now.to_owned();
        Ok(())
    }

    pub fn search(&self, query: &str) -> Vec<&Entry> {
        let query = query.trim().to_lowercase();
        self.entries
            .iter()
            .filter(|entry| {
                [&entry.source_term, &entry.target_term, &entry.note]
                    .iter()
                    .any(|value| value.to_lowercase().contains(&query))
            })
            .collect()
    }

    pub fn matching(&self, text: &str, source: Option<&str>, target: &str) -> Vec<Term> {
        let Some(source) = source else {
            return Vec::new();
        };
        let text = text.to_lowercase();
        let mut found: Vec<&Entry> = self
            .entries
            .iter()
            .filter(|entry| {
                entry.enabled
                    && lang::base(&entry.source_lang) == lang::base(source)
                    && lang::base(&entry.target_lang) == lang::base(target)
                    && contains_term(&text, &entry.source_term.to_lowercase())
            })
            .collect();
        found.sort_by_key(|entry| std::cmp::Reverse(entry.source_term.chars().count()));
        let mut seen = Vec::new();
        found
            .into_iter()
            .filter(|entry| {
                let key = entry.source_term.to_lowercase();
                let new = !seen.contains(&key);
                seen.push(key);
                new
            })
            .map(|entry| Term {
                source: entry.source_term.clone(),
                target: entry.target_term.clone(),
            })
            .collect()
    }
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric()
        && !matches!(
            c as u32,
            0x0E00..=0x0EFF
                | 0x1000..=0x109F
                | 0x1100..=0x11FF
                | 0x1780..=0x17FF
                | 0x3000..=0x9FFF
                | 0xAC00..=0xD7AF
                | 0xF900..=0xFAFF
                | 0xFF66..=0xFF9F
                | 0x20000..=0x3FFFF
        )
}

fn contains_term(text: &str, term: &str) -> bool {
    let starts_word = term.chars().next().is_some_and(is_word);
    let ends_word = term.chars().next_back().is_some_and(is_word);
    let mut offset = 0;
    while let Some(found) = text[offset..].find(term) {
        let start = offset + found;
        let end = start + term.len();
        let before = text[..start].chars().next_back();
        let after = text[end..].chars().next();
        if !(starts_word && before.is_some_and(is_word) || ends_word && after.is_some_and(is_word))
        {
            return true;
        }
        offset = start + text[start..].chars().next().map_or(1, char::len_utf8);
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(source: &str, target: &str, from: &str, to: &str) -> EntryInput {
        EntryInput {
            id: None,
            source_term: source.to_owned(),
            target_term: target.to_owned(),
            source_lang: from.to_owned(),
            target_lang: to.to_owned(),
            note: String::new(),
            enabled: true,
        }
    }

    #[test]
    fn validates_terms() {
        let mut glossary = Glossary::default();
        for term in ["  ", "a => b", "a\nb", "<|plamo:op|>"] {
            assert!(glossary.save(input(term, "x", "en", "ja"), "t").is_err());
            assert!(glossary.save(input("x", term, "en", "ja"), "t").is_err());
        }
        assert!(glossary.entries.is_empty());
    }

    #[test]
    fn upserts_edits_toggles_and_deletes() {
        let mut glossary = Glossary::default();
        let first = glossary
            .save(input(" Koto ", "琴", "en", "ja"), "t1")
            .unwrap();
        let second = glossary
            .save(input("koto", "言", "en", "ja"), "t2")
            .unwrap();
        assert_eq!(first.id, second.id);
        assert_eq!(second.created_at, "t1");
        assert_eq!(second.updated_at, "t2");
        assert_eq!(glossary.entries.len(), 1);

        let mut edit = input("shamisen", "三味線", "en", "ja");
        edit.id = Some(first.id.clone());
        glossary.save(edit, "t3").unwrap();
        assert_eq!(glossary.search("三味")[0].source_term, "shamisen");

        glossary.toggle(&first.id, false, "t4").unwrap();
        assert!(glossary.matching("shamisen", Some("en"), "ja").is_empty());
        glossary.delete(&first.id);
        assert!(glossary.entries.is_empty());
    }

    #[test]
    fn matches_with_boundaries_longest_first() {
        let mut glossary = Glossary::default();
        for (source, from, to) in [
            ("art", "en", "ja"),
            ("state of the art", "en", "ja"),
            ("機械翻訳", "ja", "en"),
            ("翻訳", "ja", "en"),
        ] {
            glossary.save(input(source, "x", from, to), "t").unwrap();
        }
        assert!(glossary.matching("A party", Some("en"), "ja").is_empty());
        let terms = glossary.matching("State Of The Art.", Some("en"), "ja");
        assert_eq!(terms[0].source, "state of the art");
        assert_eq!(terms.len(), 2);
        let terms = glossary.matching("高度な機械翻訳です", Some("ja-easy"), "en");
        assert_eq!(terms[0].source, "機械翻訳");
        assert_eq!(terms.len(), 2);
        assert!(glossary.matching("art", Some("fr"), "ja").is_empty());
        assert!(glossary.matching("art", None, "ja").is_empty());
    }
}
