use std::sync::Mutex;

use serde_json::{Value, json};

use super::*;
use crate::glossary::EntryInput;
use crate::prompts::Refinement;
use crate::providers::{HttpRequest, HttpResponse, TransportError};

type Reply = std::result::Result<(u16, String), TransportError>;

struct Fake {
    handler: Box<dyn Fn(&Value) -> Reply + Send + Sync>,
    requests: Mutex<Vec<(String, Value)>>,
}

impl Fake {
    fn new(handler: impl Fn(&Value) -> Reply + Send + Sync + 'static) -> Self {
        Self {
            handler: Box::new(handler),
            requests: Mutex::default(),
        }
    }

    fn requests(&self) -> Vec<(String, Value)> {
        self.requests.lock().unwrap().clone()
    }
}

impl Transport for Fake {
    async fn send(
        &self,
        request: HttpRequest,
    ) -> std::result::Result<HttpResponse, TransportError> {
        let body: Value = serde_json::from_str(&request.body).unwrap();
        let reply = (self.handler)(&body);
        self.requests.lock().unwrap().push((request.url, body));
        reply.map(|(status, body)| HttpResponse { status, body })
    }
}

fn say(text: &str) -> Reply {
    Ok((
        200,
        json!({ "choices": [{ "message": { "content": text } }] }).to_string(),
    ))
}

fn is_judge(body: &Value) -> bool {
    body["model"] == "judge"
}

fn settings(passes: u32) -> Settings {
    let mut settings = Settings {
        passes,
        ..Settings::default()
    };
    settings.openai.model = "judge".to_owned();
    settings
}

fn keys() -> Keys {
    Keys::from([
        ("plamo:official", Secret::new("plamo-key")),
        ("openai", Secret::new("openai-key")),
    ])
}

fn request(text: &str) -> TranslateRequest {
    TranslateRequest {
        text: text.to_owned(),
        source: "auto".to_owned(),
        target: "auto".to_owned(),
        style: "natural".to_owned(),
        context: String::new(),
    }
}

async fn run(
    settings: &Settings,
    fake: &Fake,
    request: &TranslateRequest,
) -> (Result<Translation>, Vec<Progress>) {
    let keys = keys();
    let glossary = Glossary::default();
    let env = Env {
        settings,
        keys: &keys,
        glossary: &glossary,
        transport: fake,
    };
    let events = Mutex::new(Vec::new());
    let result = translate(&env, request, |event| events.lock().unwrap().push(event)).await;
    (result, events.into_inner().unwrap())
}

fn varied(body: &Value) -> Reply {
    if is_judge(body) {
        say(r#"```json
{"translation":"まとめ","reason":"理由","nuance":"ニュアンス"}
```"#)
    } else if body["temperature"] == json!(0.4) {
        say("別の訳")
    } else {
        say("訳")
    }
}

#[tokio::test]
async fn synthesizes_disagreeing_passes() {
    let fake = Fake::new(varied);
    let (result, events) = run(&settings(3), &fake, &request("Hello")).await;
    let result = result.unwrap();
    assert_eq!(result.translation, "まとめ");
    assert_eq!(result.reason.as_deref(), Some("理由"));
    assert!(result.synthesized && result.disagreement);
    assert_eq!(result.candidates.len(), 3);
    assert_eq!(result.source_lang.as_deref(), Some("en"));
    assert_eq!(result.target_lang, "ja");
    assert_eq!(
        events.first(),
        Some(&Progress::Translating { done: 0, total: 3 })
    );
    assert_eq!(events[3], Progress::Translating { done: 3, total: 3 });
    assert_eq!(events.last(), Some(&Progress::Synthesizing));

    let requests = fake.requests();
    assert_eq!(requests.len(), 4);
    let mut temperatures: Vec<f64> = requests
        .iter()
        .filter_map(|(_, body)| body["temperature"].as_f64())
        .collect();
    temperatures.sort_by(f64::total_cmp);
    assert_eq!(temperatures, [0.0, 0.4, 0.6]);
    assert_eq!(requests[3].0, "https://api.openai.com/v1/chat/completions");
}

#[tokio::test]
async fn skips_judge_when_agreeing_unless_forced() {
    let fake = Fake::new(|body| {
        if is_judge(body) {
            say(r#"{"translation":"まとめ"}"#)
        } else {
            say("訳")
        }
    });
    let mut settings = settings(2);
    let result = run(&settings, &fake, &request("Hello")).await.0.unwrap();
    assert!(!result.synthesized);
    assert_eq!(result.translation, "訳");
    settings.always_synthesize = true;
    let result = run(&settings, &fake, &request("Hello")).await.0.unwrap();
    assert!(result.synthesized);
    assert_eq!(result.reason, None);
}

#[tokio::test]
async fn continues_after_partial_failure() {
    let fake = Fake::new(|body| {
        if body["temperature"] == json!(0.4) {
            Err(TransportError::Timeout)
        } else {
            say("訳")
        }
    });
    let result = run(&settings(3), &fake, &request("Hello")).await.0.unwrap();
    assert_eq!(result.candidates.len(), 2);
    assert!(result.warnings[0].contains("3回中1回"));
}

#[tokio::test]
async fn fails_when_every_pass_fails() {
    let fake = Fake::new(|_| Ok((401, String::new())));
    let error = run(&settings(3), &fake, &request("Hello"))
        .await
        .0
        .unwrap_err();
    assert!(error.to_string().contains("APIキー"));
}

#[tokio::test]
async fn keeps_medoid_when_judge_fails() {
    for judge in [say("not json"), Ok((500, String::new()))] {
        let fake = Fake::new(move |body| {
            if is_judge(body) {
                judge.clone()
            } else if body["temperature"] == json!(0.0) {
                say("全然違う")
            } else {
                say("同じ訳")
            }
        });
        let result = run(&settings(3), &fake, &request("Hello")).await.0.unwrap();
        assert_eq!(result.translation, "同じ訳");
        assert!(!result.synthesized);
        assert_eq!(result.candidates.len(), 3);
        assert!(result.warnings[0].contains("まとめられなかった"));
    }
}

#[tokio::test]
async fn warns_when_judge_is_not_configured() {
    let fake = Fake::new(varied);
    let mut settings = settings(2);
    settings.openai.model = String::new();
    let result = run(&settings, &fake, &request("Hello")).await.0.unwrap();
    assert!(!result.synthesized);
    assert!(result.warnings[0].contains("モデル名"));
    assert_eq!(fake.requests().len(), 2);
}

#[tokio::test]
async fn sends_hints_context_and_glossary() {
    let fake = Fake::new(|_| say("I will visit tomorrow."));
    let keys = keys();
    let mut glossary = Glossary::default();
    glossary
        .save(
            EntryInput {
                id: None,
                source_term: "明日".to_owned(),
                target_term: "tomorrow".to_owned(),
                source_lang: "ja".to_owned(),
                target_lang: "en".to_owned(),
                note: String::new(),
                enabled: true,
            },
            "t",
        )
        .unwrap();
    let settings = settings(1);
    let env = Env {
        settings: &settings,
        keys: &keys,
        glossary: &glossary,
        transport: &fake,
    };
    let mut request = request("@仕事のメールで 明日伺います");
    request.context = "取引先宛て".to_owned();
    request.style = "business".to_owned();
    let result = translate(&env, &request, |_| {}).await.unwrap();
    assert_eq!(result.source_text, "明日伺います");
    assert_eq!(result.hints, ["仕事のメールで"]);
    assert_eq!(result.context, "取引先宛て");
    assert_eq!(result.glossary_used.len(), 1);
    assert_eq!(result.model, "plamo-3.0-translate");
    let body = &fake.requests()[0].1;
    assert_eq!(body["messages"][0]["content"], "明日伺います");
    assert_eq!(
        body["chat_template_kwargs"],
        json!({
            "target_lang": "en",
            "source_lang": "ja",
            "context": "仕事のメールで\n取引先宛て\nビジネス向けの丁寧な文章です。",
            "glossary": [{ "source": "明日", "target": "tomorrow" }],
        })
    );
}

#[tokio::test]
async fn rejects_empty_text_without_sending() {
    let fake = Fake::new(varied);
    let result = run(&settings(1), &fake, &request("@丁寧に")).await.0;
    assert!(result.is_err());
    assert!(fake.requests().is_empty());
}

#[tokio::test]
async fn redacts_stored_keys_in_errors() {
    let fake = Fake::new(|_| {
        Ok((
            400,
            json!({ "error": "bad openai-key plamo-key" }).to_string(),
        ))
    });
    let error = run(&settings(1), &fake, &request("Hello"))
        .await
        .0
        .unwrap_err()
        .to_string();
    assert!(!error.contains("openai-key"), "{error}");
    assert!(!error.contains("plamo-key"), "{error}");
}

#[tokio::test]
async fn assists() {
    let fake = Fake::new(|body| {
        let system = body["messages"][0]["content"].as_str().unwrap_or_default();
        if system.contains("相談相手") {
            say(r#"{"sourceTerm":"cat","alternatives":[{"text":"にゃんこ"}]}"#)
        } else if system.contains("差し替え") {
            say("にゃんこです")
        } else {
            say("訳")
        }
    });
    let keys = keys();
    let glossary = Glossary::default();
    let settings = settings(1);
    let env = Env {
        settings: &settings,
        keys: &keys,
        glossary: &glossary,
        transport: &fake,
    };
    let subject = assist::Subject {
        source_text: "A cat".to_owned(),
        source_lang: Some("en".to_owned()),
        target_lang: "ja".to_owned(),
        style: "natural".to_owned(),
        ..assist::Subject::default()
    };

    let mut chosen = AlternativesRequest {
        subject: subject.clone(),
        translation: "😀猫です".to_owned(),
        phrase: "猫".to_owned(),
        start: 2,
    };
    let found = alternatives(&env, &chosen).await.unwrap();
    assert_eq!(found.source_term, "cat");
    chosen.start = 1;
    assert!(alternatives(&env, &chosen).await.is_err());

    let mut smoothing = SmoothRequest {
        subject: subject.clone(),
        translation: "にゃんこです".to_owned(),
        phrase: "にゃんこ".to_owned(),
    };
    assert!(smooth(&env, &smoothing).await.is_ok());
    smoothing.phrase = "いぬ".to_owned();
    assert!(smooth(&env, &smoothing).await.is_err());

    let refined = RefineRequest {
        subject,
        translation: "猫です".to_owned(),
        kind: Refinement::Shorter,
    };
    assert_eq!(refine(&env, &refined).await.unwrap().text, "訳");

    let back = BackRequest {
        translation: "猫です".to_owned(),
        source_lang: None,
        target_lang: "ja".to_owned(),
    };
    back_translate(&env, &back).await.unwrap();
    let body = fake.requests().pop().unwrap().1;
    assert_eq!(body["chat_template_kwargs"]["target_lang"], "en");
    assert_eq!(body["chat_template_kwargs"]["source_lang"], "ja");
}

#[test]
fn accepts_frontend_request_shapes() {
    let subject = json!({
        "sourceText": "a",
        "sourceLang": null,
        "targetLang": "ja",
        "style": "natural",
        "translation": "b",
    });
    let with = |extra: Value| {
        let mut value = subject.clone();
        value
            .as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        value
    };
    serde_json::from_value::<RefineRequest>(with(json!({ "kind": "shorter" }))).unwrap();
    serde_json::from_value::<SmoothRequest>(with(json!({ "phrase": "b" }))).unwrap();
    let request: AlternativesRequest =
        serde_json::from_value(with(json!({ "phrase": "b", "start": 0, "hints": ["x"] }))).unwrap();
    assert_eq!(request.subject.hints, ["x"]);
}
