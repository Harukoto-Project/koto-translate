use std::sync::Mutex;

use serde_json::{Value, json};

use super::anthropic;
use super::*;
use crate::glossary::Term;
use crate::settings::OFFICIAL_BASE_URL;

struct Fake {
    result: std::result::Result<HttpResponse, TransportError>,
    requests: Mutex<Vec<HttpRequest>>,
}

impl Fake {
    fn new(status: u16, body: impl ToString) -> Self {
        Self {
            result: Ok(HttpResponse {
                status,
                body: body.to_string(),
            }),
            requests: Mutex::default(),
        }
    }

    fn body(&self) -> Value {
        serde_json::from_str(&self.requests.lock().unwrap()[0].body).unwrap()
    }
}

impl Transport for Fake {
    async fn send(
        &self,
        request: HttpRequest,
    ) -> std::result::Result<HttpResponse, TransportError> {
        self.requests.lock().unwrap().push(request);
        self.result.clone()
    }
}

fn ok(content: &str) -> Fake {
    Fake::new(
        200,
        json!({ "choices": [{ "message": { "content": content }, "finish_reason": "stop" }] }),
    )
}

fn endpoint(preset: Preset, provider: ProviderId) -> Endpoint {
    let mut settings = Settings::default();
    settings.plamo.preset = preset;
    settings.plamo.base_url = "http://localhost:11434/v1".to_owned();
    settings.plamo.option_mode = OptionMode::SystemMessage;
    settings.openai.model = "model".to_owned();
    Endpoint::resolve(&settings, provider, Some(Secret::new("sk-secret-value"))).unwrap()
}

fn input<'a>(glossary: &'a [Term]) -> PlamoInput<'a> {
    PlamoInput {
        text: "Hello",
        source: Some("en"),
        target: "ja",
        form: Some(Form::Polite),
        context: "line1\nline2",
        glossary,
    }
}

fn terms() -> Vec<Term> {
    vec![Term {
        source: "Hello".to_owned(),
        target: "やあ".to_owned(),
    }]
}

#[tokio::test]
async fn official_always_uses_kwargs() {
    let fake = ok("こんにちは");
    let endpoint = endpoint(Preset::Official, ProviderId::Plamo);
    assert_eq!(endpoint.base_url, OFFICIAL_BASE_URL);
    let glossary = terms();
    translate_plamo(
        &fake,
        &endpoint,
        &input(&glossary),
        Temperature::first(),
        &[],
    )
    .await
    .unwrap();
    assert_eq!(
        fake.body(),
        json!({
            "model": "plamo-3.0-translate",
            "temperature": 0.0,
            "messages": [{ "role": "user", "content": "Hello" }],
            "chat_template_kwargs": {
                "target_lang": "ja",
                "source_lang": "en",
                "form": "polite",
                "context": "line1\nline2",
                "glossary": [{ "source": "Hello", "target": "やあ" }],
            },
        })
    );
}

#[tokio::test]
async fn omits_empty_kwargs_and_form_outside_japanese() {
    let fake = ok("Bonjour");
    let endpoint = endpoint(Preset::Official, ProviderId::Plamo);
    let input = PlamoInput {
        text: "Hello",
        target: "fr",
        form: Some(Form::Plain),
        ..PlamoInput::default()
    };
    translate_plamo(&fake, &endpoint, &input, Temperature::of_pass(2), &[])
        .await
        .unwrap();
    assert_eq!(
        fake.body()["chat_template_kwargs"],
        json!({ "target_lang": "fr" })
    );
    assert_eq!(fake.body()["temperature"], json!(0.6));
}

#[tokio::test]
async fn writes_system_message_and_stop_tokens() {
    let fake = ok("こんにちは");
    let glossary = terms();
    let endpoint = endpoint(Preset::Ollama, ProviderId::Plamo);
    translate_plamo(
        &fake,
        &endpoint,
        &input(&glossary),
        Temperature::first(),
        &[],
    )
    .await
    .unwrap();
    let body = fake.body();
    assert_eq!(
        body["messages"][0]["content"],
        "[plamo-translate]\ntarget_lang=ja\nsource_lang=en\nform=polite\nglossary=Hello => やあ\n---\nline1\nline2"
    );
    assert_eq!(body["messages"][1]["role"], "user");
    assert_eq!(body["stop"], json!(["<|plamo:tag|>", "<|plamo:bos|>"]));
    assert!(body.get("chat_template_kwargs").is_none());
}

#[tokio::test]
async fn rejects_reserved_and_empty_input_before_sending() {
    let fake = ok("x");
    let endpoint = endpoint(Preset::Official, ProviderId::Plamo);
    for text in ["a <|plamo:op|>", "   "] {
        let input = PlamoInput {
            text,
            target: "ja",
            ..PlamoInput::default()
        };
        let result = translate_plamo(&fake, &endpoint, &input, Temperature::first(), &[]).await;
        assert!(result.is_err());
    }
    assert!(fake.requests.lock().unwrap().is_empty());
}

#[tokio::test]
async fn openai_body_parts_and_thinking() {
    let fake = Fake::new(
        200,
        json!({ "choices": [{
            "message": { "content": [{ "type": "text", "text": "<think>hm</think>\nan" }, { "type": "text", "text": "swer" }] },
            "finish_reason": "length",
        }] }),
    );
    let endpoint = endpoint(Preset::Official, ProviderId::Openai);
    let completion = chat(&fake, &endpoint, "s", "u", &[]).await.unwrap();
    assert_eq!(completion.text, "answer");
    assert!(completion.truncated);
    let body = fake.body();
    assert!(body.get("temperature").is_none());
    assert!(body.get("max_tokens").is_none());
}

#[tokio::test]
async fn anthropic_body_and_blocks() {
    let fake = Fake::new(
        200,
        json!({ "content": [{ "type": "thinking", "thinking": "x" }, { "type": "text", "text": "ok" }], "stop_reason": "max_tokens" }),
    );
    let endpoint = endpoint(Preset::Official, ProviderId::Anthropic);
    let completion = chat(&fake, &endpoint, "s", "u", &[]).await.unwrap();
    assert_eq!(completion.text, "ok");
    assert!(completion.truncated);
    let body = fake.body();
    assert_eq!(body["max_tokens"], 8192);
    assert_eq!(body["system"], "s");
    assert!(body.get("temperature").is_none());
    let request = fake.requests.lock().unwrap()[0].clone();
    assert_eq!(request.url, "https://api.anthropic.com/v1/messages");
    assert!(
        request
            .headers
            .contains(&("anthropic-version", "2023-06-01".to_owned()))
    );
    assert!(!format!("{request:?}").contains("sk-secret-value"));
}

#[test]
fn anthropic_version_follows_settings() {
    let mut endpoint = endpoint(Preset::Official, ProviderId::Anthropic);
    endpoint.api_version = "2024-10-22".to_owned();
    let request = anthropic::request(&endpoint, "s", "u");
    assert!(
        request
            .headers
            .contains(&("anthropic-version", "2024-10-22".to_owned()))
    );
}

#[test]
fn debug_output_hides_keys() {
    let endpoint = endpoint(Preset::Official, ProviderId::Openai);
    assert!(!format!("{endpoint:?}").contains("sk-secret"));
    let request = openai::request(&endpoint, "s", "u");
    assert!(!format!("{request:?}").contains("sk-secret"));
}

#[tokio::test]
async fn errors_are_japanese_redacted_and_short() {
    let long = "x ".repeat(400);
    let fake = Fake::new(
        401,
        json!({ "error": { "message": format!(
            "Incorrect key known-secret, sk-proj-abc***xyz, Bearer abc123 {long}"
        ) } }),
    );
    let endpoint = endpoint(Preset::Official, ProviderId::Openai);
    let error = chat(&fake, &endpoint, "s", "u", &[Secret::new("known-secret")])
        .await
        .unwrap_err()
        .to_string();
    assert!(error.starts_with("APIキーが正しくありません。"));
    for leaked in ["known-secret", "sk-proj", "abc123"] {
        assert!(!error.contains(leaked), "{error}");
    }
    assert!(error.chars().count() < 360);
}

#[tokio::test]
async fn maps_failures() {
    let endpoint = endpoint(Preset::Official, ProviderId::Openai);
    for (fake, expected) in [
        (Fake::new(429, ""), "利用回数"),
        (Fake::new(503, "<html>"), "サーバー側"),
        (Fake::new(302, ""), "想定外"),
        (Fake::new(200, "<html>"), "読み取れません"),
        (
            Fake {
                result: Err(TransportError::Connect),
                requests: Mutex::default(),
            },
            "接続できません",
        ),
        (
            Fake {
                result: Err(TransportError::Timeout),
                requests: Mutex::default(),
            },
            "時間内",
        ),
    ] {
        let error = chat(&fake, &endpoint, "s", "u", &[]).await.unwrap_err();
        assert!(error.to_string().contains(expected), "{error}");
    }
}

#[tokio::test]
async fn tests_connections() {
    let fake = ok("こんにちは");
    let endpoint = endpoint(Preset::Official, ProviderId::Plamo);
    let result = test_connection(&fake, &endpoint, &[]).await.unwrap();
    assert_eq!(result.reply, "こんにちは");
    assert_eq!(fake.body()["messages"][0]["content"], "Hello");
}

#[test]
fn requires_keys_only_for_official_hosts() {
    let mut settings = Settings::default();
    assert!(Endpoint::resolve(&settings, ProviderId::Plamo, None).is_err());
    assert!(Endpoint::resolve(&settings, ProviderId::Anthropic, None).is_err());
    assert!(Endpoint::resolve(&settings, ProviderId::Openai, None).is_err());
    settings.openai.base_url = "http://localhost:1234/v1".to_owned();
    settings.openai.model = "m".to_owned();
    assert!(Endpoint::resolve(&settings, ProviderId::Openai, None).is_ok());
    settings.plamo.preset = Preset::Ollama;
    assert!(Endpoint::resolve(&settings, ProviderId::Plamo, None).is_ok());
}
