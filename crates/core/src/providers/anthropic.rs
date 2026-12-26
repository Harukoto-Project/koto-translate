use serde_json::{Value, json};

use super::{Completion, Endpoint, HttpRequest};
use crate::error::{Error, Result};

pub(super) fn request(endpoint: &Endpoint, system: &str, user: &str) -> HttpRequest {
    let mut headers = vec![
        ("content-type", "application/json".to_owned()),
        ("anthropic-version", endpoint.api_version.clone()),
    ];
    if let Some(key) = &endpoint.key {
        headers.push(("x-api-key", key.expose().to_owned()));
    }
    HttpRequest {
        url: format!("{}/messages", endpoint.base_url),
        headers,
        body: json!({
            "model": endpoint.model,
            "max_tokens": 8192,
            "system": system,
            "messages": [{ "role": "user", "content": user }],
        })
        .to_string(),
    }
}

pub(super) fn parse(body: &Value) -> Result<Completion> {
    let blocks = body
        .get("content")
        .and_then(Value::as_array)
        .ok_or_else(|| Error::new("応答を読み取れませんでした。"))?;
    let text: String = blocks
        .iter()
        .filter(|block| block.get("type").and_then(Value::as_str) == Some("text"))
        .filter_map(|block| block.get("text")?.as_str())
        .collect();
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::new("応答が空でした。もう一度お試しください。"));
    }
    Ok(Completion {
        text: text.to_owned(),
        truncated: body.get("stop_reason").and_then(Value::as_str) == Some("max_tokens"),
    })
}
