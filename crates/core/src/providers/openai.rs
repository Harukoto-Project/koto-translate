use serde_json::{Value, json};

use super::{Completion, Endpoint, HttpRequest, bearer};
use crate::error::{Error, Result};

pub(super) fn request(endpoint: &Endpoint, system: &str, user: &str) -> HttpRequest {
    HttpRequest {
        url: format!("{}/chat/completions", endpoint.base_url),
        headers: bearer(&endpoint.key),
        body: json!({
            "model": endpoint.model,
            "messages": [
                { "role": "system", "content": system },
                { "role": "user", "content": user },
            ],
        })
        .to_string(),
    }
}

pub(super) fn parse(body: &Value, strip_thinking: bool) -> Result<Completion> {
    let choice = body
        .pointer("/choices/0")
        .ok_or_else(|| Error::new("応答を読み取れませんでした。"))?;
    let text = match choice.pointer("/message/content") {
        Some(Value::String(text)) => text.clone(),
        Some(Value::Array(parts)) => parts
            .iter()
            .filter_map(|part| part.get("text")?.as_str())
            .collect(),
        _ => String::new(),
    };
    let mut text = text.trim();
    if strip_thinking && let Some(rest) = text.strip_prefix("<think>") {
        text = rest
            .split_once("</think>")
            .map_or("", |(_, after)| after)
            .trim();
    }
    let truncated = choice.get("finish_reason").and_then(Value::as_str) == Some("length");
    if text.is_empty() {
        return Err(Error::new(if truncated {
            "出力が長さの上限に達し、結果が得られませんでした。文章を短くしてください。"
        } else {
            "応答が空でした。もう一度お試しください。"
        }));
    }
    Ok(Completion {
        text: text.to_owned(),
        truncated,
    })
}
