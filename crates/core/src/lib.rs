pub mod diff;
pub mod engine;
pub mod error;
pub mod glossary;
pub mod hint;
pub mod history;
pub mod lang;
pub mod prompts;
pub mod providers;
pub mod secrets;
pub mod settings;
pub mod store;
pub mod update;

pub use error::{Error, Result};

pub fn now() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
