use std::future::Future;
use std::path::Path;

use chrono::DateTime;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use url::Url;

use crate::error::{Error, Result};

pub const REPOSITORY: &str = "Harukoto-Project/koto-translate";
pub const METADATA_ASSET: &str = "latest.json";
const DOWNLOAD_PATH: &str = "/Harukoto-Project/koto-translate/releases/download/";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildInfo {
    pub version: String,
    pub commit: String,
    pub committed_at: String,
    pub is_dev: bool,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct ReleaseAsset {
    pub name: String,
    pub browser_download_url: String,
    pub size: u64,
    pub digest: Option<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Release {
    pub tag_name: String,
    pub name: Option<String>,
    pub body: Option<String>,
    pub html_url: String,
    pub published_at: Option<String>,
    pub draft: bool,
    pub prerelease: bool,
    pub assets: Vec<ReleaseAsset>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AssetKind {
    Installer,
    Portable,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MetadataAsset {
    pub name: String,
    pub kind: AssetKind,
    pub url: String,
    pub sha256: String,
    pub size: u64,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Metadata {
    pub version: String,
    pub commit: String,
    pub tag: String,
    pub committed_at: String,
    pub pub_date: String,
    pub notes: String,
    pub assets: Vec<MetadataAsset>,
}

#[derive(Debug, Clone)]
pub struct LatestRelease {
    pub release: Release,
    pub metadata: Option<Metadata>,
}

pub trait UpdateSource {
    fn latest(&self) -> impl Future<Output = Result<Option<LatestRelease>>> + Send;
}

pub fn parse_release(json: &str) -> Result<Option<Release>> {
    let release: Release =
        serde_json::from_str(json).map_err(|_| Error::new("更新情報を読み取れませんでした。"))?;
    Ok((!release.draft && !release.prerelease).then_some(release))
}

pub fn parse_metadata(json: &str) -> Result<Metadata> {
    serde_json::from_str(json).map_err(|_| Error::new("更新情報を読み取れませんでした。"))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UpdateStatus {
    UpToDate,
    Available,
    DevBuild,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReleaseInfo {
    pub version: Option<String>,
    pub commit: Option<String>,
    pub tag: String,
    pub name: String,
    pub notes: String,
    pub url: String,
    pub published_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheck {
    pub status: UpdateStatus,
    pub build: BuildInfo,
    pub latest: Option<ReleaseInfo>,
}

fn non_empty(value: &str) -> Option<String> {
    (!value.is_empty()).then(|| value.to_owned())
}

fn release_info(latest: &LatestRelease) -> ReleaseInfo {
    let release = &latest.release;
    let metadata = latest.metadata.as_ref();
    let tag_version = release
        .tag_name
        .strip_prefix('v')
        .filter(|version| Version::parse(version).is_ok())
        .map(str::to_owned);
    let tag_commit = release.tag_name.strip_prefix("build-").and_then(non_empty);
    ReleaseInfo {
        version: metadata
            .and_then(|metadata| non_empty(&metadata.version))
            .or(tag_version),
        commit: metadata
            .and_then(|metadata| non_empty(&metadata.commit))
            .or(tag_commit),
        tag: release.tag_name.clone(),
        name: release
            .name
            .clone()
            .filter(|name| !name.is_empty())
            .unwrap_or_else(|| release.tag_name.clone()),
        notes: metadata
            .and_then(|metadata| non_empty(&metadata.notes))
            .or_else(|| release.body.clone())
            .unwrap_or_default(),
        url: release.html_url.clone(),
        published_at: release.published_at.clone(),
    }
}

fn same_commit(first: &str, second: &str) -> bool {
    let (first, second) = (first.to_ascii_lowercase(), second.to_ascii_lowercase());
    first.len().min(second.len()) >= 7 && (first.starts_with(&second) || second.starts_with(&first))
}

pub fn compare(build: &BuildInfo, latest: Option<&LatestRelease>) -> UpdateCheck {
    let info = latest.map(release_info);
    let status = if build.is_dev {
        UpdateStatus::DevBuild
    } else {
        match (latest, &info) {
            (Some(latest), Some(info)) => status(build, latest, info),
            _ => UpdateStatus::UpToDate,
        }
    };
    UpdateCheck {
        status,
        build: build.clone(),
        latest: info,
    }
}

fn status(build: &BuildInfo, latest: &LatestRelease, info: &ReleaseInfo) -> UpdateStatus {
    let tag_commit = latest.release.tag_name.strip_prefix("build-");
    if [info.commit.as_deref(), tag_commit]
        .into_iter()
        .flatten()
        .any(|commit| same_commit(&build.commit, commit))
    {
        return UpdateStatus::UpToDate;
    }
    let versions = info
        .version
        .as_deref()
        .and_then(|version| Version::parse(version).ok())
        .zip(Version::parse(&build.version).ok());
    if let Some((released, current)) = versions {
        if released > current {
            return UpdateStatus::Available;
        }
        if released < current {
            return UpdateStatus::UpToDate;
        }
    }
    if info.commit.is_none() {
        return UpdateStatus::UpToDate;
    }
    let time = |value: &str| DateTime::parse_from_rfc3339(value).ok();
    let released = latest
        .metadata
        .as_ref()
        .and_then(|metadata| time(&metadata.committed_at));
    match released.zip(time(&build.committed_at)) {
        Some((released, current)) if released <= current => UpdateStatus::UpToDate,
        _ => UpdateStatus::Available,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Installer {
    pub name: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
}

fn normalize_sha256(value: &str) -> Result<String> {
    let value = value.trim().to_ascii_lowercase();
    if value.len() == 64 && value.chars().all(|c| c.is_ascii_hexdigit()) {
        Ok(value)
    } else {
        Err(Error::new("配布ファイルの検証情報が正しくありません。"))
    }
}

fn check_url(value: &str) -> Result<()> {
    let trusted = Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.host_str() == Some("github.com")
            && url.port().is_none()
            && url.username().is_empty()
            && url.password().is_none()
            && url.path().starts_with(DOWNLOAD_PATH)
            && url.as_str() == value
    });
    if trusted {
        Ok(())
    } else {
        Err(Error::new(
            "配布元が正しくないため、ダウンロードを中止しました。",
        ))
    }
}

fn file_name(name: &str) -> Result<String> {
    let base = name.rsplit(['/', '\\']).next().unwrap_or_default();
    let clean: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || "._-".contains(c) {
                c
            } else {
                '-'
            }
        })
        .collect();
    let clean = clean.trim_start_matches(['.', '-']);
    if clean.len() > 4 && clean.to_ascii_lowercase().ends_with(".exe") {
        Ok(clean.to_owned())
    } else {
        Err(Error::new("インストーラーのファイル名が正しくありません。"))
    }
}

pub fn metadata_url(release: &Release) -> Result<Option<&str>> {
    let Some(asset) = release
        .assets
        .iter()
        .find(|asset| asset.name == METADATA_ASSET)
    else {
        return Ok(None);
    };
    check_url(&asset.browser_download_url)?;
    Ok(Some(&asset.browser_download_url))
}

pub fn select_installer(latest: &LatestRelease) -> Result<Installer> {
    let listed = latest.metadata.as_ref().and_then(|metadata| {
        metadata
            .assets
            .iter()
            .find(|asset| asset.kind == AssetKind::Installer)
    });
    let assets = &latest.release.assets;
    let (name, url, size, expected, published) = match listed {
        Some(asset) => (
            &asset.name,
            &asset.url,
            asset.size,
            Some(asset.sha256.as_str()).filter(|sha| !sha.is_empty()),
            assets.iter().find(|other| other.name == asset.name),
        ),
        None => {
            let asset = assets
                .iter()
                .find(|asset| asset.name.ends_with("-setup.exe"))
                .ok_or_else(|| Error::new("インストーラーが見つかりません。"))?;
            (
                &asset.name,
                &asset.browser_download_url,
                asset.size,
                None,
                Some(asset),
            )
        }
    };
    check_url(url)?;
    let digest = published
        .and_then(|asset| asset.digest.as_deref())
        .and_then(|digest| digest.strip_prefix("sha256:"));
    let expected = expected.map(normalize_sha256).transpose()?;
    let digest = digest.map(normalize_sha256).transpose()?;
    let sha256 = match (expected, digest) {
        (Some(expected), Some(digest)) if expected != digest => {
            return Err(Error::new(
                "配布ファイルの検証情報が食い違っているため、中止しました。",
            ));
        }
        (Some(sha), _) | (None, Some(sha)) => sha,
        (None, None) => {
            return Err(Error::new(
                "検証情報がないため、インストーラーは実行しません。",
            ));
        }
    };
    Ok(Installer {
        name: file_name(name)?,
        url: url.clone(),
        size,
        sha256,
    })
}

pub fn installer_args(install_dirs: &[&Path]) -> &'static [&'static str] {
    if install_dirs
        .iter()
        .any(|dir| dir.join("uninstall.exe").is_file())
    {
        &["/P", "/R", "/UPDATE"]
    } else {
        &["/P", "/R"]
    }
}

pub struct Verifier {
    hasher: Sha256,
    expected: String,
}

impl Verifier {
    pub fn new(expected: &str) -> Self {
        Self {
            hasher: Sha256::new(),
            expected: expected.to_ascii_lowercase(),
        }
    }

    pub fn update(&mut self, chunk: &[u8]) {
        self.hasher.update(chunk);
    }

    pub fn finish(self) -> Result<()> {
        let actual: String = self
            .hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        if actual == self.expected {
            Ok(())
        } else {
            Err(Error::new(
                "ダウンロードしたファイルが壊れているか改ざんされています。実行しません。",
            ))
        }
    }
}

#[cfg(test)]
mod tests;
