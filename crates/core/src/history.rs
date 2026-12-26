use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::engine::Translation;
use crate::error::{Error, Result};

pub const LIMIT: usize = 500;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub back_translation: Option<String>,
    #[serde(flatten)]
    pub result: Translation,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Update {
    #[serde(default)]
    pub translation: Option<String>,
    #[serde(default)]
    pub back_translation: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct History {
    pub entries: Vec<Entry>,
}

impl History {
    pub fn add(&mut self, result: Translation, now: &str) -> Entry {
        let entry = Entry {
            id: Uuid::new_v4().to_string(),
            created_at: now.to_owned(),
            updated_at: now.to_owned(),
            back_translation: None,
            result,
        };
        self.insert(entry.clone());
        entry
    }

    pub fn insert(&mut self, entry: Entry) {
        self.entries.insert(0, entry);
        self.entries.truncate(LIMIT);
    }

    pub fn search(&self, query: &str) -> Vec<&Entry> {
        let query = query.trim().to_lowercase();
        self.entries
            .iter()
            .filter(|entry| {
                entry.result.source_text.to_lowercase().contains(&query)
                    || entry.result.translation.to_lowercase().contains(&query)
            })
            .collect()
    }

    pub fn update(&mut self, id: &str, update: Update, now: &str) -> Result<Entry> {
        let entry = self
            .entries
            .iter_mut()
            .find(|entry| entry.id == id)
            .ok_or_else(|| Error::new("履歴が見つかりません。"))?;
        if let Some(translation) = update.translation
            && translation != entry.result.translation
        {
            entry.result.translation = translation;
            entry.back_translation = None;
        }
        if let Some(back_translation) = update.back_translation {
            entry.back_translation = Some(back_translation);
        }
        entry.updated_at = now.to_owned();
        Ok(entry.clone())
    }

    pub fn delete(&mut self, id: &str) {
        self.entries.retain(|entry| entry.id != id);
    }

    pub fn clear(&mut self) {
        self.entries.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn result(source: &str) -> Translation {
        Translation {
            source_text: source.to_owned(),
            translation: format!("訳:{source}"),
            ..Translation::default()
        }
    }

    #[test]
    fn keeps_newest_first_and_capped() {
        let mut history = History::default();
        for index in 0..LIMIT + 3 {
            history.add(result(&index.to_string()), "t");
        }
        assert_eq!(history.entries.len(), LIMIT);
        assert_eq!(history.entries[0].result.source_text, "502");
    }

    #[test]
    fn searches_updates_and_deletes() {
        let mut history = History::default();
        let entry = history.add(result("Apple"), "t1");
        history.add(result("Banana"), "t1");
        assert_eq!(history.search("apple").len(), 1);
        assert_eq!(history.search("訳:").len(), 2);

        let back = Update {
            back_translation: Some("back".to_owned()),
            ..Update::default()
        };
        history.update(&entry.id, back, "t2").unwrap();
        let edited = Update {
            translation: Some("りんご".to_owned()),
            ..Update::default()
        };
        let updated = history.update(&entry.id, edited, "t3").unwrap();
        assert_eq!(updated.result.translation, "りんご");
        assert_eq!(updated.back_translation, None);
        assert_eq!(updated.updated_at, "t3");

        let json = serde_json::to_value(&updated).unwrap();
        assert_eq!(json["sourceText"], "Apple");
        let loaded: Entry = serde_json::from_value(json).unwrap();
        assert_eq!(loaded.result.translation, "りんご");

        history.delete(&entry.id);
        assert_eq!(history.entries.len(), 1);
        history.clear();
        assert!(history.entries.is_empty());
    }
}
