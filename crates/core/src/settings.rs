use serde::{Deserialize, Serialize};
use url::Url;

use crate::error::{Error, Result};

pub const OFFICIAL_BASE_URL: &str = "https://api.platform.preferredai.jp/v1";
pub const OFFICIAL_MODEL: &str = "plamo-3.0-translate";
pub const LOCAL_MODEL: &str = "plamo-3-translate";
pub const OPENAI_BASE_URL: &str = "https://api.openai.com/v1";
pub const ANTHROPIC_BASE_URL: &str = "https://api.anthropic.com/v1";
pub const ANTHROPIC_MODEL: &str = "claude-sonnet-5-6";
pub const ANTHROPIC_VERSION: &str = "2023-06-01";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ProviderId {
    #[default]
    Plamo,
    Openai,
    Anthropic,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Judge {
    #[default]
    Openai,
    Anthropic,
}

impl From<Judge> for ProviderId {
    fn from(judge: Judge) -> Self {
        match judge {
            Judge::Openai => Self::Openai,
            Judge::Anthropic => Self::Anthropic,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Preset {
    #[default]
    Official,
    Ollama,
    Lmstudio,
    Llamacpp,
    Custom,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum OptionMode {
    #[default]
    ChatTemplateKwargs,
    SystemMessage,
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetInfo {
    pub preset: Preset,
    pub label: &'static str,
    pub base_url: &'static str,
    pub model: &'static str,
    pub option_mode: OptionMode,
}

const fn info(
    preset: Preset,
    label: &'static str,
    base_url: &'static str,
    model: &'static str,
    option_mode: OptionMode,
) -> PresetInfo {
    PresetInfo {
        preset,
        label,
        base_url,
        model,
        option_mode,
    }
}

pub const PRESETS: [PresetInfo; 5] = [
    info(
        Preset::Official,
        "公式API",
        OFFICIAL_BASE_URL,
        OFFICIAL_MODEL,
        OptionMode::ChatTemplateKwargs,
    ),
    info(
        Preset::Ollama,
        "Ollama",
        "http://localhost:11434/v1",
        LOCAL_MODEL,
        OptionMode::SystemMessage,
    ),
    info(
        Preset::Lmstudio,
        "LM Studio",
        "http://localhost:1234/v1",
        LOCAL_MODEL,
        OptionMode::SystemMessage,
    ),
    info(
        Preset::Llamacpp,
        "llama.cpp",
        "http://localhost:8080/v1",
        LOCAL_MODEL,
        OptionMode::ChatTemplateKwargs,
    ),
    info(
        Preset::Custom,
        "カスタム",
        "",
        LOCAL_MODEL,
        OptionMode::ChatTemplateKwargs,
    ),
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct PlamoSettings {
    pub preset: Preset,
    pub base_url: String,
    pub model: String,
    pub option_mode: OptionMode,
}

impl Default for PlamoSettings {
    fn default() -> Self {
        Self {
            preset: Preset::Official,
            base_url: OFFICIAL_BASE_URL.to_owned(),
            model: OFFICIAL_MODEL.to_owned(),
            option_mode: OptionMode::ChatTemplateKwargs,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OpenAiSettings {
    pub base_url: String,
    pub model: String,
}

impl Default for OpenAiSettings {
    fn default() -> Self {
        Self {
            base_url: OPENAI_BASE_URL.to_owned(),
            model: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AnthropicSettings {
    pub base_url: String,
    pub model: String,
    pub api_version: String,
}

impl Default for AnthropicSettings {
    fn default() -> Self {
        Self {
            base_url: ANTHROPIC_BASE_URL.to_owned(),
            model: ANTHROPIC_MODEL.to_owned(),
            api_version: ANTHROPIC_VERSION.to_owned(),
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomStyle {
    pub id: String,
    pub name: String,
    pub instruction: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub plamo: PlamoSettings,
    pub openai: OpenAiSettings,
    pub anthropic: AnthropicSettings,
    pub translator: ProviderId,
    pub judge: Judge,
    pub passes: u32,
    pub always_synthesize: bool,
    pub theme: Theme,
    pub custom_styles: Vec<CustomStyle>,
    pub check_updates_on_start: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            plamo: PlamoSettings::default(),
            openai: OpenAiSettings::default(),
            anthropic: AnthropicSettings::default(),
            translator: ProviderId::Plamo,
            judge: Judge::Openai,
            passes: 1,
            always_synthesize: false,
            theme: Theme::System,
            custom_styles: Vec::new(),
            check_updates_on_start: true,
        }
    }
}

impl Settings {
    pub fn sanitize(&mut self) {
        self.passes = self.passes.clamp(1, 5);
        if self.plamo.preset == Preset::Official {
            self.plamo.base_url = OFFICIAL_BASE_URL.to_owned();
        }
        for url in [
            &mut self.plamo.base_url,
            &mut self.openai.base_url,
            &mut self.anthropic.base_url,
        ] {
            if let Ok(normalized) = normalize_base_url(url) {
                *url = normalized;
            }
        }
        for model in [
            &mut self.plamo.model,
            &mut self.openai.model,
            &mut self.anthropic.model,
        ] {
            *model = model.trim().to_owned();
        }
        let version = self.anthropic.api_version.trim();
        self.anthropic.api_version =
            if version.is_empty() || !version.chars().all(|c| c.is_ascii_graphic()) {
                ANTHROPIC_VERSION.to_owned()
            } else {
                version.to_owned()
            };
        self.custom_styles.retain(|style| !style.id.is_empty());
    }

    pub fn validate(&self) -> Result<()> {
        normalize_base_url(&self.plamo.base_url)?;
        normalize_base_url(&self.openai.base_url)?;
        normalize_base_url(&self.anthropic.base_url)?;
        Ok(())
    }

    pub fn model_of(&self, provider: ProviderId) -> &str {
        match provider {
            ProviderId::Plamo => &self.plamo.model,
            ProviderId::Openai => &self.openai.model,
            ProviderId::Anthropic => &self.anthropic.model,
        }
    }

    pub fn account(&self, provider: ProviderId) -> &'static str {
        match provider {
            ProviderId::Plamo if self.plamo.preset == Preset::Official => "plamo:official",
            ProviderId::Plamo => "plamo:local",
            ProviderId::Openai => "openai",
            ProviderId::Anthropic => "anthropic",
        }
    }
}

pub fn normalize_base_url(input: &str) -> Result<String> {
    let invalid = || Error::new("接続先URLは http:// か https:// で始まる形式で入力してください。");
    let url = Url::parse(input.trim()).map_err(|_| invalid())?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(invalid());
    }
    let mut result = url.as_str().trim_end_matches('/');
    for suffix in ["/chat/completions", "/messages"] {
        result = result.strip_suffix(suffix).unwrap_or(result);
    }
    Ok(result.trim_end_matches('/').to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_partial_files() {
        let settings: Settings =
            serde_json::from_str(r#"{"passes":3,"plamo":{"preset":"ollama"}}"#).unwrap();
        assert_eq!(settings.passes, 3);
        assert_eq!(settings.plamo.preset, Preset::Ollama);
        assert!(settings.check_updates_on_start);
        assert_eq!(settings.anthropic.model, ANTHROPIC_MODEL);
    }

    #[test]
    fn sanitizes() {
        let mut settings = Settings {
            passes: 99,
            ..Settings::default()
        };
        settings.plamo.base_url = "https://evil.example/v1".to_owned();
        settings.openai.base_url = "https://example.com/v1/chat/completions/".to_owned();
        settings.anthropic.base_url = "https://example.com/v1/messages".to_owned();
        settings.sanitize();
        assert_eq!(settings.passes, 5);
        assert_eq!(settings.plamo.base_url, OFFICIAL_BASE_URL);
        assert_eq!(settings.openai.base_url, "https://example.com/v1");
        assert_eq!(settings.anthropic.base_url, "https://example.com/v1");
    }

    #[test]
    fn keeps_a_usable_api_version() {
        let mut settings = Settings::default();
        for (input, expected) in [
            (" 2024-10-22 ", "2024-10-22"),
            ("", ANTHROPIC_VERSION),
            ("a\nb", ANTHROPIC_VERSION),
        ] {
            settings.anthropic.api_version = input.to_owned();
            settings.sanitize();
            assert_eq!(settings.anthropic.api_version, expected);
        }
    }

    #[test]
    fn rejects_bad_urls() {
        for url in [
            "",
            "ftp://a",
            "localhost:11434",
            "https://user:pass@host/v1",
            "https://host/v1?key=1",
        ] {
            assert!(normalize_base_url(url).is_err(), "{url}");
        }
    }

    #[test]
    fn separates_official_and_local_accounts() {
        let mut settings = Settings::default();
        assert_eq!(settings.account(ProviderId::Plamo), "plamo:official");
        settings.plamo.preset = Preset::Custom;
        assert_eq!(settings.account(ProviderId::Plamo), "plamo:local");
    }
}
