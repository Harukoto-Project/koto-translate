mod anthropic;
mod openai;
mod plamo;

use std::fmt;
use std::future::Future;
use std::time::Instant;

use serde::Serialize;
use serde_json::Value;

pub use plamo::{Form, PlamoInput, Temperature};

use crate::error::{Error, Result};
use crate::settings::{
    ANTHROPIC_BASE_URL, OPENAI_BASE_URL, OptionMode, Preset, ProviderId, Settings,
    normalize_base_url,
};

#[derive(Clone)]
pub struct Secret(String);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(***)")
    }
}

#[derive(Clone)]
pub struct HttpRequest {
    pub url: String,
    pub headers: Vec<(&'static str, String)>,
    pub body: String,
}

impl fmt::Debug for HttpRequest {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let headers: Vec<(&str, &str)> = self
            .headers
            .iter()
            .map(|(name, value)| {
                let hidden = name.eq_ignore_ascii_case("authorization")
                    || name.eq_ignore_ascii_case("x-api-key");
                (*name, if hidden { "***" } else { value.as_str() })
            })
            .collect();
        f.debug_struct("HttpRequest")
            .field("url", &self.url)
            .field("headers", &headers)
            .field("body", &self.body)
            .finish()
    }
}

#[derive(Debug, Clone)]
pub struct HttpResponse {
    pub status: u16,
    pub body: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TransportError {
    Timeout,
    Connect,
    Other,
}

pub trait Transport: Sync {
    fn send(
        &self,
        request: HttpRequest,
    ) -> impl Future<Output = std::result::Result<HttpResponse, TransportError>> + Send;
}

#[derive(Debug, Clone)]
pub struct Endpoint {
    pub provider: ProviderId,
    pub base_url: String,
    pub model: String,
    pub key: Option<Secret>,
    pub official: bool,
    pub option_mode: OptionMode,
    pub api_version: String,
}

impl Endpoint {
    pub fn resolve(settings: &Settings, provider: ProviderId, key: Option<Secret>) -> Result<Self> {
        let (name, base_url, required_url) = match provider {
            ProviderId::Plamo => ("PLaMo", &settings.plamo.base_url, None),
            ProviderId::Openai => ("OpenAI", &settings.openai.base_url, Some(OPENAI_BASE_URL)),
            ProviderId::Anthropic => (
                "Anthropic",
                &settings.anthropic.base_url,
                Some(ANTHROPIC_BASE_URL),
            ),
        };
        let official = provider == ProviderId::Plamo && settings.plamo.preset == Preset::Official;
        let base_url = if official {
            crate::settings::OFFICIAL_BASE_URL.to_owned()
        } else {
            normalize_base_url(base_url)?
        };
        let model = settings.model_of(provider).trim().to_owned();
        if model.is_empty() {
            return Err(Error::new(format!("{name}のモデル名を設定してください。")));
        }
        if key.is_none() && (official || required_url == Some(base_url.as_str())) {
            return Err(Error::new(format!("{name}のAPIキーを設定してください。")));
        }
        Ok(Self {
            provider,
            base_url,
            model,
            key,
            official,
            option_mode: if official {
                OptionMode::ChatTemplateKwargs
            } else {
                settings.plamo.option_mode
            },
            api_version: settings.anthropic.api_version.clone(),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Completion {
    pub text: String,
    pub truncated: bool,
}

pub async fn translate_plamo<T: Transport>(
    transport: &T,
    endpoint: &Endpoint,
    input: &PlamoInput<'_>,
    temperature: Temperature,
    secrets: &[Secret],
) -> Result<Completion> {
    let request = plamo::request(endpoint, input, temperature)?;
    let body = execute(transport, request, secrets).await?;
    openai::parse(&body, false)
}

pub async fn chat<T: Transport>(
    transport: &T,
    endpoint: &Endpoint,
    system: &str,
    user: &str,
    secrets: &[Secret],
) -> Result<Completion> {
    let anthropic = endpoint.provider == ProviderId::Anthropic;
    let request = if anthropic {
        anthropic::request(endpoint, system, user)
    } else {
        openai::request(endpoint, system, user)
    };
    let body = execute(transport, request, secrets).await?;
    if anthropic {
        anthropic::parse(&body)
    } else {
        openai::parse(&body, true)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionTest {
    pub latency_ms: u64,
    pub reply: String,
}

pub async fn test_connection<T: Transport>(
    transport: &T,
    endpoint: &Endpoint,
    secrets: &[Secret],
) -> Result<ConnectionTest> {
    let started = Instant::now();
    let completion = if endpoint.provider == ProviderId::Plamo {
        let input = PlamoInput {
            text: "Hello",
            target: "ja",
            ..PlamoInput::default()
        };
        translate_plamo(transport, endpoint, &input, Temperature::first(), secrets).await?
    } else {
        chat(
            transport,
            endpoint,
            "You are a connection test.",
            "Reply with OK",
            secrets,
        )
        .await?
    };
    Ok(ConnectionTest {
        latency_ms: u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX),
        reply: completion.text,
    })
}

fn bearer(key: &Option<Secret>) -> Vec<(&'static str, String)> {
    let mut headers = vec![("content-type", "application/json".to_owned())];
    if let Some(key) = key {
        headers.push(("authorization", format!("Bearer {}", key.expose())));
    }
    headers
}

async fn execute<T: Transport>(
    transport: &T,
    request: HttpRequest,
    secrets: &[Secret],
) -> Result<Value> {
    let response = transport.send(request).await.map_err(|error| {
        Error::new(match error {
            TransportError::Timeout => "応答が時間内に返りませんでした。",
            TransportError::Connect => {
                "接続できませんでした。接続先URLと、サーバーが起動しているかを確認してください。"
            }
            TransportError::Other => "通信に失敗しました。ネットワークを確認してください。",
        })
    })?;
    let unreadable = || Error::new("応答を読み取れませんでした。接続先URLを確認してください。");
    if (200..300).contains(&response.status) {
        return serde_json::from_str(&response.body).map_err(|_| unreadable());
    }
    let message = match response.status {
        400 => "リクエストが受け付けられませんでした。モデル名や設定を確認してください。",
        401 => "APIキーが正しくありません。",
        403 => "このAPIキーでは利用できません。権限を確認してください。",
        404 => "接続先かモデルが見つかりません。URLとモデル名を確認してください。",
        429 => "利用回数の上限に達しました。しばらく待ってからやり直してください。",
        500..=599 => "サーバー側でエラーが発生しました。しばらく待ってからやり直してください。",
        _ => "接続先から想定外の応答がありました。URLを確認してください。",
    };
    let detail = provider_message(&response.body).map(|detail| {
        redact(&detail, secrets)
            .chars()
            .take(300)
            .collect::<String>()
    });
    Err(Error::new(match detail {
        Some(detail) => format!("{message}(HTTP {}: {detail})", response.status),
        None => format!("{message}(HTTP {})", response.status),
    }))
}

fn provider_message(body: &str) -> Option<String> {
    let value: Value = serde_json::from_str(body).ok()?;
    ["/error/message", "/error", "/message", "/detail"]
        .iter()
        .find_map(|pointer| value.pointer(pointer)?.as_str())
        .map(str::to_owned)
}

pub fn redact(text: &str, secrets: &[Secret]) -> String {
    let mut text = text.to_owned();
    for secret in secrets {
        if !secret.expose().is_empty() {
            text = text.replace(secret.expose(), "[非表示]");
        }
    }
    let is_token = |c: char| c.is_ascii_alphanumeric() || "-_.*+/=".contains(c);
    let mut output = String::new();
    let mut after_bearer = false;
    for piece in text.split_inclusive(|c: char| !is_token(c)) {
        let token = piece.trim_end_matches(|c: char| !is_token(c));
        if !token.is_empty() && (after_bearer || looks_like_key(token)) {
            output.push_str("[非表示]");
            output.push_str(&piece[token.len()..]);
        } else {
            output.push_str(piece);
        }
        if !token.is_empty() {
            after_bearer = token.eq_ignore_ascii_case("bearer");
        }
    }
    output
}

fn looks_like_key(token: &str) -> bool {
    let prefixed = [
        "sk-", "pk-", "rk-", "sess-", "key-", "plamo-sk", "pfn_", "AIza",
    ]
    .iter()
    .any(|prefix| token.starts_with(prefix) && token.len() >= 8);
    let random = token.len() >= 24
        && !token.contains('/')
        && token.chars().any(|c| c.is_ascii_digit())
        && token.chars().any(|c| c.is_ascii_uppercase())
        && token.chars().any(|c| c.is_ascii_lowercase());
    let long = token.len() >= 32 && token.chars().all(|c| c.is_ascii_hexdigit());
    prefixed || random || long
}

#[cfg(test)]
mod tests;
