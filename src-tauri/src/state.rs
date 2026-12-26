use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Mutex, MutexGuard, PoisonError};

use futures_util::future::{AbortHandle, Abortable};
use koto_core::glossary::Glossary;
use koto_core::history::History;
use koto_core::secrets::SecretStore;
use koto_core::settings::Settings;
use koto_core::store::{GLOSSARY, HISTORY, SETTINGS, Store};
use koto_core::{Error, Result};
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::http::Http;
use crate::keyring::OsKeyring;
use crate::updater::GithubSource;

const CANCELLED: &str = "キャンセルしました。";

pub struct AppState {
    store: Store,
    pub secrets: SecretStore<OsKeyring>,
    pub settings: Mutex<Settings>,
    pub glossary: Mutex<Glossary>,
    pub history: Mutex<History>,
    pub warnings: Vec<String>,
    pub http: Http,
    pub updates: GithubSource,
    running: Mutex<HashMap<String, AbortHandle>>,
    pub installing: AtomicBool,
}

pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

fn load<T: DeserializeOwned + Default>(store: &Store, name: &str, warnings: &mut Vec<String>) -> T {
    match store.load::<T>(name) {
        Ok(loaded) => {
            if let Some(backup) = loaded.backup {
                warnings.push(format!(
                    "{name}が壊れていたため、初期状態で起動しました。元のファイルは{}に残しています。",
                    backup.display()
                ));
            }
            loaded.value
        }
        Err(error) => {
            warnings.push(error.to_string());
            T::default()
        }
    }
}

impl AppState {
    pub fn load(dir: PathBuf) -> reqwest::Result<Self> {
        let store = Store::new(&dir);
        let mut warnings = Vec::new();
        let mut settings: Settings = load(&store, SETTINGS, &mut warnings);
        settings.sanitize();
        let glossary = load(&store, GLOSSARY, &mut warnings);
        let history = load(&store, HISTORY, &mut warnings);
        Ok(Self {
            store,
            secrets: SecretStore::new(OsKeyring, Store::new(dir)),
            settings: Mutex::new(settings),
            glossary: Mutex::new(glossary),
            history: Mutex::new(history),
            warnings,
            http: Http::new()?,
            updates: GithubSource::new()?,
            running: Mutex::default(),
            installing: AtomicBool::new(false),
        })
    }

    pub fn commit<T: Clone + Serialize, R>(
        &self,
        cell: &Mutex<T>,
        name: &str,
        change: impl FnOnce(&mut T) -> Result<R>,
    ) -> Result<R> {
        let mut current = lock(cell);
        let mut next = current.clone();
        let output = change(&mut next)?;
        self.store.save(name, &next)?;
        *current = next;
        Ok(output)
    }

    pub async fn cancellable<T>(
        &self,
        request_id: String,
        task: impl Future<Output = Result<T>>,
    ) -> Result<T> {
        let (handle, registration) = AbortHandle::new_pair();
        lock(&self.running).insert(request_id.clone(), handle);
        let result = Abortable::new(task, registration).await;
        lock(&self.running).remove(&request_id);
        result.unwrap_or_else(|_| Err(Error::new(CANCELLED)))
    }

    pub fn cancel(&self, request_id: &str) {
        if let Some(handle) = lock(&self.running).remove(request_id) {
            handle.abort();
        }
    }
}
