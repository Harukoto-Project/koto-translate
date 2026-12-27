use serde_json::{Value, json};

use super::*;

const COMMIT: &str = "abcdef0123456789abcdef0123456789abcdef01";
const SHA: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const BASE: &str = "https://github.com/Harukoto-Project/koto-translate/releases/download/v0.2.0/";

fn build(commit: &str, is_dev: bool) -> BuildInfo {
    BuildInfo {
        version: "0.1.0".to_owned(),
        commit: commit.to_owned(),
        committed_at: "2026-12-10T00:00:00+09:00".to_owned(),
        is_dev,
    }
}

fn release(tag: &str, assets: Value) -> Release {
    let json = json!({
        "tag_name": tag,
        "name": null,
        "body": "notes",
        "html_url": "https://github.com/Harukoto-Project/koto-translate/releases/tag/x",
        "published_at": "2026-12-20T00:00:00Z",
        "draft": false,
        "prerelease": false,
        "assets": assets,
    });
    parse_release(&json.to_string()).unwrap().unwrap()
}

fn latest(version: &str, commit: &str, committed_at: &str) -> LatestRelease {
    let metadata = json!({
        "version": version,
        "commit": commit,
        "tag": "build-1234567",
        "committed_at": committed_at,
        "pub_date": "2026-12-20T00:00:00Z",
        "notes": "n",
        "assets": [{
            "name": "koto-translate_0.2.0_x64-setup.exe",
            "kind": "installer",
            "url": format!("{BASE}koto-translate_0.2.0_x64-setup.exe"),
            "sha256": SHA,
            "size": 3,
        }],
    });
    LatestRelease {
        release: release("build-1234567", json!([])),
        metadata: Some(parse_metadata(&metadata.to_string()).unwrap()),
    }
}

fn status_of(build: &BuildInfo, latest: &LatestRelease) -> UpdateStatus {
    compare(build, Some(latest)).status
}

#[test]
fn compares_builds() {
    let later = "2026-12-20T00:00:00Z";
    let earlier = "2026-12-01T00:00:00Z";
    let other = "1111111111111111111111111111111111111111";
    let current = build("abcdef0", false);
    for (release, expected) in [
        (latest("0.1.0", COMMIT, later), UpdateStatus::UpToDate),
        (latest("0.2.0", other, earlier), UpdateStatus::Available),
        (latest("0.0.9", other, later), UpdateStatus::UpToDate),
        (latest("0.1.0", other, later), UpdateStatus::Available),
        (latest("0.1.0", other, earlier), UpdateStatus::UpToDate),
        (latest("0.1.0", other, ""), UpdateStatus::Available),
    ] {
        assert_eq!(status_of(&current, &release), expected);
    }
    let dev = compare(
        &build("abcdef0", true),
        Some(&latest("9.0.0", other, later)),
    );
    assert_eq!(dev.status, UpdateStatus::DevBuild);
    assert_eq!(dev.latest.unwrap().version.as_deref(), Some("9.0.0"));
    assert_eq!(compare(&current, None).status, UpdateStatus::UpToDate);
}

#[test]
fn compares_without_metadata() {
    let bare = |tag: &str| LatestRelease {
        release: release(tag, json!([])),
        metadata: None,
    };
    let current = build(COMMIT, false);
    assert_eq!(
        status_of(&current, &bare("build-abcdef0")),
        UpdateStatus::UpToDate
    );
    assert_eq!(
        status_of(&current, &bare("build-1111111")),
        UpdateStatus::Available
    );
    assert_eq!(
        status_of(&current, &bare("v0.2.0")),
        UpdateStatus::Available
    );
    assert_eq!(status_of(&current, &bare("v0.1.0")), UpdateStatus::UpToDate);
}

#[test]
fn ignores_drafts_and_prereleases() {
    for json in [
        r#"{"draft":true}"#,
        r#"{"prerelease":true}"#,
        r#"{"tag_name":"pr-12","prerelease":true,"draft":false}"#,
    ] {
        assert!(parse_release(json).unwrap().is_none());
    }
    assert!(parse_release("nope").is_err());
}

fn asset(name: &str, url: &str, digest: Option<String>) -> Value {
    json!({ "name": name, "browser_download_url": url, "size": 3, "digest": digest })
}

#[test]
fn selects_and_verifies_the_installer() {
    let installer = select_installer(&latest("0.2.0", COMMIT, "")).unwrap();
    assert_eq!(installer.sha256, SHA);
    let mut verifier = Verifier::new(&installer.sha256);
    verifier.update(b"a");
    verifier.update(b"bc");
    assert!(verifier.finish().is_ok());
    let mut verifier = Verifier::new(&installer.sha256);
    verifier.update(b"abd");
    assert!(verifier.finish().is_err());
}

#[test]
fn falls_back_to_github_digest() {
    let name = "app_x64-setup.exe";
    let url = format!("{BASE}{name}");
    let with = |digest| LatestRelease {
        release: release("v0.2.0", json!([asset(name, &url, digest)])),
        metadata: None,
    };
    let installer = select_installer(&with(Some(format!("sha256:{SHA}")))).unwrap();
    assert_eq!(installer.sha256, SHA);
    assert!(select_installer(&with(None)).is_err());
    assert!(select_installer(&with(Some("md5:abc".to_owned()))).is_err());
}

#[test]
fn rejects_mismatched_checksums() {
    let mut release = latest("0.2.0", COMMIT, "");
    let name = "koto-translate_0.2.0_x64-setup.exe";
    release.release.assets = vec![ReleaseAsset {
        name: name.to_owned(),
        digest: Some(format!("sha256:{}", "0".repeat(64))),
        ..ReleaseAsset::default()
    }];
    assert!(select_installer(&release).is_err());
}

#[test]
fn rejects_foreign_urls_and_names() {
    for url in [
        "https://example.com/Harukoto-Project/koto-translate/releases/download/v1/a.exe",
        "http://github.com/Harukoto-Project/koto-translate/releases/download/v1/a.exe",
        "https://github.com/other/koto-translate/releases/download/v1/a.exe",
        "https://github.com/Harukoto-Project/koto-translate/releases/download/../../../../x/a.exe",
        "https://github.com@evil.example/Harukoto-Project/koto-translate/releases/download/v1/a.exe",
    ] {
        let mut release = latest("0.2.0", COMMIT, "");
        release.metadata.as_mut().unwrap().assets[0].url = url.to_owned();
        assert!(select_installer(&release).is_err(), "{url}");
    }
    assert_eq!(file_name("..\\..\\evil name.exe").unwrap(), "evil-name.exe");
    assert!(file_name("a.msi").is_err());
    assert!(file_name(".exe").is_err());
}

#[test]
fn keeps_shortcut_creation_for_a_first_install() {
    let root = crate::store::temp_dir();
    let portable = root.join("portable");
    let installed = root.join("installed");
    std::fs::create_dir_all(&portable).unwrap();
    std::fs::create_dir_all(&installed).unwrap();
    std::fs::write(installed.join("uninstall.exe"), "x").unwrap();
    assert_eq!(installer_args(&[&portable]), ["/P", "/R"]);
    assert_eq!(
        installer_args(&[&portable, &installed]),
        ["/P", "/R", "/UPDATE"]
    );
    std::fs::remove_dir_all(root).unwrap();
}
