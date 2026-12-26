use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::Serialize;

use crate::error::{Error, Result};
use crate::providers::Secret;
use crate::store::{SECRETS, Store};

pub const ACCOUNTS: [&str; 4] = ["plamo:official", "plamo:local", "openai", "anthropic"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KeyringError;

pub trait Keyring: Send + Sync {
    fn get(&self, account: &str) -> std::result::Result<Option<String>, KeyringError>;
    fn set(&self, account: &str, value: &str) -> std::result::Result<(), KeyringError>;
    fn delete(&self, account: &str) -> std::result::Result<(), KeyringError>;
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Location {
    Keyring,
    File,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct KeyStatus {
    pub stored: bool,
    pub location: Option<Location>,
}

pub type Keys = BTreeMap<&'static str, Secret>;

pub struct SecretStore<K> {
    keyring: K,
    store: Store,
    lock: Mutex<()>,
}

fn check(account: &str) -> Result<()> {
    if ACCOUNTS.contains(&account) {
        Ok(())
    } else {
        Err(Error::new("APIキーの保存先が不明です。"))
    }
}

pub fn validate_key(value: &str) -> Result<&str> {
    let value = value.trim();
    if value.is_empty() || !value.chars().all(|c| c.is_ascii_graphic()) {
        return Err(Error::new(
            "APIキーの形式が正しくありません。空白や全角文字がないか確認してください。",
        ));
    }
    Ok(value)
}

impl<K: Keyring> SecretStore<K> {
    pub fn new(keyring: K, store: Store) -> Self {
        Self {
            keyring,
            store,
            lock: Mutex::default(),
        }
    }

    fn file(&self) -> Result<BTreeMap<String, String>> {
        Ok(self.store.load(SECRETS)?.value)
    }

    fn find(&self, account: &str) -> Result<Option<(String, Location)>> {
        if let Some(value) = self.file()?.remove(account) {
            return Ok(Some((value, Location::File)));
        }
        Ok(self
            .keyring
            .get(account)
            .ok()
            .flatten()
            .map(|value| (value, Location::Keyring)))
    }

    pub fn get(&self, account: &str) -> Result<Option<Secret>> {
        check(account)?;
        let _guard = self.lock.lock();
        Ok(self.find(account)?.map(|(value, _)| Secret::new(value)))
    }

    pub fn all(&self) -> Result<Keys> {
        let mut keys = Keys::new();
        for account in ACCOUNTS {
            if let Some(key) = self.get(account)? {
                keys.insert(account, key);
            }
        }
        Ok(keys)
    }

    pub fn status(&self, account: &str) -> Result<KeyStatus> {
        check(account)?;
        let _guard = self.lock.lock();
        let location = self.find(account)?.map(|(_, location)| location);
        Ok(KeyStatus {
            stored: location.is_some(),
            location,
        })
    }

    pub fn set(&self, account: &str, value: &str) -> Result<KeyStatus> {
        check(account)?;
        let value = validate_key(value)?;
        {
            let _guard = self.lock.lock();
            let mut file = self.file()?;
            if self.keyring.set(account, value).is_ok() {
                if file.remove(account).is_some() {
                    self.store.save(SECRETS, &file)?;
                }
            } else {
                let _ = self.keyring.delete(account);
                file.insert(account.to_owned(), value.to_owned());
                self.store.save(SECRETS, &file)?;
            }
        }
        self.status(account)
    }

    pub fn delete(&self, account: &str) -> Result<KeyStatus> {
        check(account)?;
        {
            let _guard = self.lock.lock();
            let mut file = self.file()?;
            let in_file = file.remove(account).is_some();
            if in_file {
                self.store.save(SECRETS, &file)?;
            }
            if self.keyring.delete(account).is_err()
                && (!in_file || matches!(self.keyring.get(account), Ok(Some(_))))
            {
                return Err(Error::new(
                    "キーチェーンからAPIキーを削除できませんでした。",
                ));
            }
        }
        self.status(account)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    use super::*;
    use crate::store::temp_dir;

    #[derive(Default, Clone)]
    struct Fake {
        values: Arc<Mutex<BTreeMap<String, String>>>,
        read_only: Arc<AtomicBool>,
    }

    impl Keyring for Fake {
        fn get(&self, account: &str) -> std::result::Result<Option<String>, KeyringError> {
            Ok(self.values.lock().unwrap().get(account).cloned())
        }

        fn set(&self, account: &str, value: &str) -> std::result::Result<(), KeyringError> {
            if self.read_only.load(Ordering::SeqCst) {
                return Err(KeyringError);
            }
            self.values
                .lock()
                .unwrap()
                .insert(account.to_owned(), value.to_owned());
            Ok(())
        }

        fn delete(&self, account: &str) -> std::result::Result<(), KeyringError> {
            self.values.lock().unwrap().remove(account);
            Ok(())
        }
    }

    #[test]
    fn falls_back_to_file_and_recovers() {
        let dir = temp_dir();
        let fake = Fake::default();
        let secrets = SecretStore::new(fake.clone(), Store::new(&dir));

        fake.values
            .lock()
            .unwrap()
            .insert("openai".to_owned(), "old".to_owned());
        fake.read_only.store(true, Ordering::SeqCst);
        let status = secrets.set("openai", " sk-new ").unwrap();
        assert_eq!(status.location, Some(Location::File));
        assert_eq!(secrets.get("openai").unwrap().unwrap().expose(), "sk-new");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(dir.join(SECRETS))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }

        fake.read_only.store(false, Ordering::SeqCst);
        let status = secrets.set("openai", "sk-newer").unwrap();
        assert_eq!(status.location, Some(Location::Keyring));
        assert!(
            !fs::read_to_string(dir.join(SECRETS))
                .unwrap()
                .contains("sk-")
        );

        assert!(!secrets.delete("openai").unwrap().stored);
        assert!(secrets.all().unwrap().is_empty());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn validates_input() {
        let secrets = SecretStore::new(Fake::default(), Store::new(temp_dir()));
        assert!(secrets.set("other", "key").is_err());
        assert!(secrets.set("openai", "a\nb").is_err());
        assert!(secrets.set("openai", "  ").is_err());
    }
}
