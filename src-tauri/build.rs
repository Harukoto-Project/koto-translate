use std::env;
use std::path::Path;
use std::process::Command;

fn variable(name: &str) -> Option<String> {
    println!("cargo::rerun-if-env-changed={name}");
    env::var(name).ok().filter(|value| !value.is_empty())
}

fn head() -> Option<String> {
    let output = Command::new("git")
        .args(["rev-parse", "--short", "HEAD"])
        .output()
        .ok()
        .filter(|output| output.status.success())?;
    let commit = String::from_utf8(output.stdout).ok()?;
    Some(commit.trim().to_owned())
}

fn main() {
    let commit = variable("KOTO_BUILD_COMMIT");
    let committed_at = variable("KOTO_BUILD_COMMITTED_AT").unwrap_or_default();
    let dev = commit.is_none();
    if dev {
        for path in ["../.git/HEAD", "../.git/logs/HEAD"] {
            if Path::new(path).exists() {
                println!("cargo::rerun-if-changed={path}");
            }
        }
    }
    let commit = commit.or_else(head).unwrap_or_else(|| "dev".to_owned());
    println!("cargo::rustc-env=KOTO_BUILD_COMMIT={commit}");
    println!("cargo::rustc-env=KOTO_BUILD_COMMITTED_AT={committed_at}");
    println!("cargo::rustc-env=KOTO_BUILD_DEV={}", u8::from(dev));
    tauri_build::build()
}
