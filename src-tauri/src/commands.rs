use std::collections::BTreeMap;

use koto_core::engine::{
    self, AlternativesRequest, BackRequest, Env, Progress, RefineRequest, SmoothRequest,
    TextResult, TranslateRequest,
};
use koto_core::glossary::{Entry as GlossaryEntry, EntryInput, Glossary};
use koto_core::history::{Entry as HistoryEntry, History, Update};
use koto_core::lang::{self, LANGUAGES, Language};
use koto_core::prompts::Alternatives;
use koto_core::providers::{self, ConnectionTest, Endpoint, Secret};
use koto_core::secrets::{ACCOUNTS, KeyStatus, Keys, validate_key};
use koto_core::settings::{PRESETS, PresetInfo, ProviderId, Settings};
use koto_core::store::{GLOSSARY, HISTORY, SETTINGS};
use koto_core::update::BuildInfo;
use koto_core::{Error, hint, now};
use serde::Serialize;
use tauri::State;
use tauri::ipc::Channel;

use crate::state::{AppState, lock};
use crate::updater::build_info;

pub type CommandResult<T> = Result<T, String>;

pub fn message(error: Error) -> String {
    error.to_string()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bootstrap {
    settings: Settings,
    keys: BTreeMap<&'static str, KeyStatus>,
    languages: &'static [Language],
    presets: &'static [PresetInfo],
    glossary: Vec<GlossaryEntry>,
    history: Vec<HistoryEntry>,
    build_info: BuildInfo,
    warnings: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preview {
    text: String,
    hints: Vec<String>,
    detected: Option<&'static str>,
    source_lang: Option<String>,
    target_lang: String,
}

struct Snapshot {
    settings: Settings,
    glossary: Glossary,
    keys: Keys,
}

impl Snapshot {
    fn take(state: &AppState) -> CommandResult<Self> {
        Ok(Self {
            settings: lock(&state.settings).clone(),
            glossary: lock(&state.glossary).clone(),
            keys: state.secrets.all().map_err(message)?,
        })
    }

    fn env<'a>(&'a self, state: &'a AppState) -> Env<'a, crate::http::Http> {
        Env {
            settings: &self.settings,
            keys: &self.keys,
            glossary: &self.glossary,
            transport: &state.http,
        }
    }
}

#[tauri::command]
pub async fn bootstrap(state: State<'_, AppState>) -> CommandResult<Bootstrap> {
    let mut warnings = state.warnings.clone();
    let mut keys = BTreeMap::new();
    for account in ACCOUNTS {
        let status = state.secrets.status(account).unwrap_or_else(|error| {
            warnings.push(error.to_string());
            KeyStatus {
                stored: false,
                location: None,
            }
        });
        keys.insert(account, status);
    }
    Ok(Bootstrap {
        settings: lock(&state.settings).clone(),
        keys,
        languages: &LANGUAGES,
        presets: &PRESETS,
        glossary: lock(&state.glossary).entries.clone(),
        history: lock(&state.history).entries.clone(),
        build_info: build_info(),
        warnings,
    })
}

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    mut settings: Settings,
) -> CommandResult<Settings> {
    settings.validate().map_err(message)?;
    settings.sanitize();
    state
        .commit(&state.settings, SETTINGS, |current| {
            *current = settings.clone();
            Ok(settings)
        })
        .map_err(message)
}

#[tauri::command]
pub async fn set_api_key(
    state: State<'_, AppState>,
    account: String,
    key: String,
) -> CommandResult<KeyStatus> {
    state.secrets.set(&account, &key).map_err(message)
}

#[tauri::command]
pub async fn delete_api_key(
    state: State<'_, AppState>,
    account: String,
) -> CommandResult<KeyStatus> {
    state.secrets.delete(&account).map_err(message)
}

#[tauri::command]
pub async fn test_connection(
    state: State<'_, AppState>,
    provider: ProviderId,
    mut settings: Settings,
    key: Option<String>,
) -> CommandResult<ConnectionTest> {
    settings.sanitize();
    let mut keys = state.secrets.all().map_err(message)?;
    let typed = key.filter(|key| !key.trim().is_empty());
    if let Some(typed) = typed {
        let typed = validate_key(&typed).map_err(message)?;
        keys.insert(settings.account(provider), Secret::new(typed));
    }
    let key = keys.get(settings.account(provider)).cloned();
    let endpoint = Endpoint::resolve(&settings, provider, key).map_err(message)?;
    let secrets: Vec<Secret> = keys.into_values().collect();
    providers::test_connection(&state.http, &endpoint, &secrets)
        .await
        .map_err(message)
}

#[tauri::command]
pub fn preview_input(text: String, source: String, target: String) -> Preview {
    let parsed = hint::parse(&text);
    let detected = lang::detect(&parsed.text);
    let pair = lang::resolve(&parsed.text, &source, &target);
    Preview {
        text: parsed.text,
        hints: parsed.hints,
        detected,
        source_lang: pair.source,
        target_lang: pair.target,
    }
}

#[tauri::command]
pub async fn translate(
    state: State<'_, AppState>,
    request_id: String,
    request: TranslateRequest,
    on_progress: Channel<Progress>,
) -> CommandResult<HistoryEntry> {
    let snapshot = Snapshot::take(&state)?;
    let env = snapshot.env(&state);
    let task = engine::translate(&env, &request, move |progress| {
        let _ = on_progress.send(progress);
    });
    let result = state.cancellable(request_id, task).await.map_err(message)?;
    let timestamp = now();
    let mut entry = History::default().add(result, &timestamp);
    let saved = state.commit(&state.history, HISTORY, |history| {
        history.insert(entry.clone());
        Ok(())
    });
    if let Err(error) = saved {
        entry
            .result
            .warnings
            .push(format!("履歴に保存できませんでした。{error}"));
    }
    Ok(entry)
}

#[tauri::command]
pub fn cancel(state: State<'_, AppState>, request_id: String) {
    state.cancel(&request_id);
}

#[tauri::command]
pub async fn refine(
    state: State<'_, AppState>,
    request: RefineRequest,
) -> CommandResult<TextResult> {
    let snapshot = Snapshot::take(&state)?;
    engine::refine(&snapshot.env(&state), &request)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn back_translate(
    state: State<'_, AppState>,
    request: BackRequest,
) -> CommandResult<TextResult> {
    let snapshot = Snapshot::take(&state)?;
    engine::back_translate(&snapshot.env(&state), &request)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn alternatives(
    state: State<'_, AppState>,
    request: AlternativesRequest,
) -> CommandResult<Alternatives> {
    let snapshot = Snapshot::take(&state)?;
    engine::alternatives(&snapshot.env(&state), &request)
        .await
        .map_err(message)
}

#[tauri::command]
pub async fn smooth(
    state: State<'_, AppState>,
    request: SmoothRequest,
) -> CommandResult<TextResult> {
    let snapshot = Snapshot::take(&state)?;
    engine::smooth(&snapshot.env(&state), &request)
        .await
        .map_err(message)
}

fn change_glossary(
    state: &AppState,
    change: impl FnOnce(&mut Glossary) -> koto_core::Result<()>,
) -> CommandResult<Vec<GlossaryEntry>> {
    state
        .commit(&state.glossary, GLOSSARY, |glossary| {
            change(glossary)?;
            Ok(glossary.entries.clone())
        })
        .map_err(message)
}

#[tauri::command]
pub async fn glossary_save(
    state: State<'_, AppState>,
    entry: EntryInput,
) -> CommandResult<Vec<GlossaryEntry>> {
    change_glossary(&state, |glossary| glossary.save(entry, &now()).map(|_| ()))
}

#[tauri::command]
pub async fn glossary_delete(
    state: State<'_, AppState>,
    id: String,
) -> CommandResult<Vec<GlossaryEntry>> {
    change_glossary(&state, |glossary| {
        glossary.delete(&id);
        Ok(())
    })
}

#[tauri::command]
pub async fn glossary_toggle(
    state: State<'_, AppState>,
    id: String,
    enabled: bool,
) -> CommandResult<Vec<GlossaryEntry>> {
    change_glossary(&state, |glossary| glossary.toggle(&id, enabled, &now()))
}

#[tauri::command]
pub async fn history_update(
    state: State<'_, AppState>,
    id: String,
    update: Update,
) -> CommandResult<HistoryEntry> {
    state
        .commit(&state.history, HISTORY, |history| {
            history.update(&id, update, &now())
        })
        .map_err(message)
}

#[tauri::command]
pub async fn history_delete(state: State<'_, AppState>, id: String) -> CommandResult<()> {
    state
        .commit(&state.history, HISTORY, |history| {
            history.delete(&id);
            Ok(())
        })
        .map_err(message)
}

#[tauri::command]
pub async fn history_clear(state: State<'_, AppState>) -> CommandResult<()> {
    state
        .commit(&state.history, HISTORY, |history| {
            history.clear();
            Ok(())
        })
        .map_err(message)
}
