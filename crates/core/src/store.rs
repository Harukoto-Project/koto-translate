use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::error::{Error, Result};

pub const SETTINGS: &str = "settings.json";
pub const GLOSSARY: &str = "glossary.json";
pub const HISTORY: &str = "history.json";
pub const SECRETS: &str = "secrets.json";

#[derive(Debug)]
pub struct Loaded<T> {
    pub value: T,
    pub backup: Option<PathBuf>,
}

pub struct Store {
    dir: PathBuf,
    blocked: Mutex<HashSet<String>>,
}

fn write_failed() -> Error {
    Error::new("ファイルを保存できませんでした。空き容量と権限を確認してください。")
}

impl Store {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self {
            dir: dir.into(),
            blocked: Mutex::default(),
        }
    }

    pub fn load<T: DeserializeOwned + Default>(&self, name: &str) -> Result<Loaded<T>> {
        let path = self.dir.join(name);
        let loaded = match fs::read(&path) {
            Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Loaded {
                value: T::default(),
                backup: None,
            }),
            Err(_) => Err(Error::new(format!("{name}を読み込めませんでした。"))),
            Ok(bytes) => match serde_json::from_slice(&bytes) {
                Ok(value) => Ok(Loaded {
                    value,
                    backup: None,
                }),
                Err(_) => back_up(&path).map(|backup| Loaded {
                    value: T::default(),
                    backup: Some(backup),
                }),
            },
        };
        if let Ok(mut blocked) = self.blocked.lock() {
            if loaded.is_err() {
                blocked.insert(name.to_owned());
            } else {
                blocked.remove(name);
            }
        }
        loaded
    }

    pub fn save<T: Serialize>(&self, name: &str, value: &T) -> Result<()> {
        if self
            .blocked
            .lock()
            .is_ok_and(|blocked| blocked.contains(name))
        {
            return Err(Error::new(format!(
                "{name}を読み込めなかったため、上書きしませんでした。アプリを再起動してください。"
            )));
        }
        let bytes = serde_json::to_vec_pretty(value).map_err(|_| write_failed())?;
        fs::create_dir_all(&self.dir).map_err(|_| write_failed())?;
        let temporary = self
            .dir
            .join(format!("{name}.{}.tmp", uuid::Uuid::new_v4()));
        let result = write(&temporary, &bytes, name == SECRETS)
            .and_then(|()| fs::rename(&temporary, self.dir.join(name)));
        if result.is_err() {
            let _ = fs::remove_file(&temporary);
        }
        result.map_err(|_| write_failed())
    }
}

fn write(path: &Path, bytes: &[u8], private: bool) -> io::Result<()> {
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    if private {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    #[cfg(not(unix))]
    let _ = private;
    let mut file = options.open(path)?;
    file.write_all(bytes)?;
    file.sync_all()
}

fn back_up(path: &Path) -> Result<PathBuf> {
    let failed = || Error::new("壊れたファイルを退避できませんでした。");
    let stamp = chrono::Utc::now().format("%Y%m%d%H%M%S%3f");
    let name = path.file_name().ok_or_else(failed)?.to_string_lossy();
    let backup = path.with_file_name(format!("{name}.corrupt-{stamp}"));
    fs::rename(path, &backup).map_err(|_| failed())?;
    Ok(backup)
}

#[cfg(test)]
pub(crate) fn temp_dir() -> PathBuf {
    std::env::temp_dir().join(format!("koto-test-{}", uuid::Uuid::new_v4()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Settings;

    #[test]
    fn round_trips_and_defaults() {
        let dir = temp_dir();
        let store = Store::new(&dir);
        let loaded = store.load::<Settings>(SETTINGS).unwrap();
        assert_eq!(loaded.value, Settings::default());
        let mut settings = loaded.value;
        settings.passes = 3;
        store.save(SETTINGS, &settings).unwrap();
        store.save(SETTINGS, &settings).unwrap();
        assert_eq!(store.load::<Settings>(SETTINGS).unwrap().value.passes, 3);
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn preserves_corrupt_files() {
        let dir = temp_dir();
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(SETTINGS), "{broken").unwrap();
        let store = Store::new(&dir);
        let loaded = store.load::<Settings>(SETTINGS).unwrap();
        let backup = loaded.backup.unwrap();
        assert_eq!(fs::read_to_string(&backup).unwrap(), "{broken");
        assert!(backup.to_string_lossy().contains("settings.json.corrupt-"));
        assert!(!dir.join(SETTINGS).exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn never_overwrites_unreadable_files() {
        let dir = temp_dir();
        fs::create_dir_all(dir.join(SETTINGS)).unwrap();
        let store = Store::new(&dir);
        assert!(store.load::<Settings>(SETTINGS).is_err());
        assert!(store.save(SETTINGS, &Settings::default()).is_err());
        fs::remove_dir_all(dir).unwrap();
    }
}
