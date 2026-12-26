use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use koto_core::update::{
    self, BuildInfo, Installer, LatestRelease, REPOSITORY, UpdateCheck, UpdateSource, UpdateStatus,
    Verifier,
};
use koto_core::{Error, Result};
use reqwest::{Client, Response, StatusCode};
use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State};

use crate::commands::{CommandResult, message};
use crate::state::AppState;

const USER_AGENT: &str = concat!("koto-translate/", env!("CARGO_PKG_VERSION"));

#[derive(Clone, Serialize)]
#[serde(tag = "stage", rename_all = "lowercase")]
pub enum InstallProgress {
    Downloading { received: u64, total: u64 },
    Verifying,
    Launching,
}

pub fn build_info() -> BuildInfo {
    BuildInfo {
        version: env!("CARGO_PKG_VERSION").to_owned(),
        commit: env!("KOTO_BUILD_COMMIT").to_owned(),
        committed_at: env!("KOTO_BUILD_COMMITTED_AT").to_owned(),
        is_dev: env!("KOTO_BUILD_DEV") == "1",
    }
}

pub struct GithubSource(Client);

fn network() -> Error {
    Error::new("更新サーバーに接続できませんでした。ネットワークを確認してください。")
}

impl GithubSource {
    pub fn new() -> reqwest::Result<Self> {
        Client::builder()
            .user_agent(USER_AGENT)
            .https_only(true)
            .connect_timeout(Duration::from_secs(30))
            .read_timeout(Duration::from_secs(60))
            .build()
            .map(Self)
    }

    async fn get(&self, url: &str) -> Result<Response> {
        let response = self.0.get(url).send().await.map_err(|_| network())?;
        if response.status().is_success() || response.status() == StatusCode::NOT_FOUND {
            Ok(response)
        } else {
            Err(Error::new(format!(
                "更新情報を取得できませんでした。(HTTP {})",
                response.status().as_u16()
            )))
        }
    }

    async fn text(&self, url: &str) -> Result<Option<String>> {
        let response = self.get(url).await?;
        if response.status() == StatusCode::NOT_FOUND {
            return Ok(None);
        }
        response.text().await.map(Some).map_err(|_| network())
    }
}

impl UpdateSource for GithubSource {
    async fn latest(&self) -> Result<Option<LatestRelease>> {
        let url = format!("https://api.github.com/repos/{REPOSITORY}/releases/latest");
        let Some(json) = self.text(&url).await? else {
            return Ok(None);
        };
        let Some(release) = update::parse_release(&json)? else {
            return Ok(None);
        };
        let metadata = match update::metadata_url(&release)? {
            Some(url) => {
                let json = self.text(url).await?.ok_or_else(network)?;
                Some(update::parse_metadata(&json)?)
            }
            None => None,
        };
        Ok(Some(LatestRelease { release, metadata }))
    }
}

struct PartFile(PathBuf);

impl Drop for PartFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

struct Installing<'a>(&'a AtomicBool);

impl<'a> Installing<'a> {
    fn start(flag: &'a AtomicBool) -> Option<Self> {
        (!flag.swap(true, Ordering::SeqCst)).then(|| Self(flag))
    }
}

impl Drop for Installing<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

fn save_failed() -> Error {
    Error::new("インストーラーを保存できませんでした。空き容量を確認してください。")
}

async fn download(
    source: &GithubSource,
    installer: &Installer,
    directory: &Path,
    progress: &Channel<InstallProgress>,
) -> Result<PathBuf> {
    let _ = fs::remove_dir_all(directory);
    fs::create_dir_all(directory).map_err(|_| save_failed())?;
    let target = directory.join(&installer.name);
    let part = PartFile(directory.join(format!("{}.part", installer.name)));
    let mut response = source.get(&installer.url).await?;
    if !response.status().is_success() {
        return Err(Error::new("インストーラーが見つかりません。"));
    }
    let total = installer.size;
    let mut file = File::create(&part.0).map_err(|_| save_failed())?;
    let mut verifier = Verifier::new(&installer.sha256);
    let mut received = 0;
    let mut reported = 0;
    while let Some(chunk) = response.chunk().await.map_err(|_| network())? {
        file.write_all(&chunk).map_err(|_| save_failed())?;
        verifier.update(&chunk);
        received += chunk.len() as u64;
        if received - reported >= 256 * 1024 || received == total {
            reported = received;
            let _ = progress.send(InstallProgress::Downloading { received, total });
        }
    }
    file.sync_all().map_err(|_| save_failed())?;
    drop(file);
    let _ = progress.send(InstallProgress::Verifying);
    verifier.finish()?;
    fs::rename(&part.0, &target).map_err(|_| save_failed())?;
    Ok(target)
}

#[tauri::command]
pub async fn check_update(state: State<'_, AppState>) -> CommandResult<UpdateCheck> {
    let latest = state.updates.latest().await.map_err(message)?;
    Ok(update::compare(&build_info(), latest.as_ref()))
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    request_id: String,
    on_progress: Channel<InstallProgress>,
) -> CommandResult<()> {
    if !cfg!(windows) {
        return Err("アプリ内の更新はWindows版でのみ利用できます。".to_owned());
    }
    let Some(_guard) = Installing::start(&state.installing) else {
        return Err("すでに更新を実行しています。".to_owned());
    };
    let directory = app
        .path()
        .app_cache_dir()
        .map_err(|_| message(save_failed()))?
        .join("updates");
    let running = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(Path::to_path_buf));
    let default = app
        .path()
        .local_data_dir()
        .ok()
        .map(|path| path.join(&app.package_info().name));
    let task = async {
        let latest = state
            .updates
            .latest()
            .await?
            .ok_or_else(|| Error::new("公開されている更新がありません。"))?;
        if update::compare(&build_info(), Some(&latest)).status == UpdateStatus::UpToDate {
            return Err(Error::new("すでに最新です。"));
        }
        let installer = update::select_installer(&latest)?;
        download(&state.updates, &installer, &directory, &on_progress).await
    };
    let path = state.cancellable(request_id, task).await.map_err(message)?;
    let _ = on_progress.send(InstallProgress::Launching);
    let install_dirs: Vec<&Path> = [&running, &default]
        .into_iter()
        .filter_map(|dir| dir.as_deref())
        .collect();
    Command::new(path)
        .args(update::installer_args(&install_dirs))
        .spawn()
        .map_err(|_| "インストーラーを起動できませんでした。".to_owned())?;
    app.exit(0);
    Ok(())
}
