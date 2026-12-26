use serde_json::{Map, Value, json};

use super::{Endpoint, HttpRequest, bearer};
use crate::error::{Error, Result};
use crate::glossary::Term;
use crate::settings::OptionMode;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Form {
    Plain,
    Polite,
}

impl Form {
    fn as_str(self) -> &'static str {
        match self {
            Self::Plain => "plain",
            Self::Polite => "polite",
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct PlamoInput<'a> {
    pub text: &'a str,
    pub source: Option<&'a str>,
    pub target: &'a str,
    pub form: Option<Form>,
    pub context: &'a str,
    pub glossary: &'a [Term],
}

#[derive(Debug, Clone, Copy)]
pub struct Temperature(f64);

impl Temperature {
    pub fn first() -> Self {
        Self::of_pass(0)
    }

    pub fn of_pass(pass: usize) -> Self {
        Self([0.0, 0.4, 0.6, 0.8, 1.0][pass.min(4)])
    }
}

pub(super) fn request(
    endpoint: &Endpoint,
    input: &PlamoInput<'_>,
    temperature: Temperature,
) -> Result<HttpRequest> {
    if input.text.trim().is_empty() {
        return Err(Error::new("翻訳する文章を入力してください。"));
    }
    let reserved = |value: &str| value.contains("<|plamo:");
    if reserved(input.text)
        || reserved(input.context)
        || input
            .glossary
            .iter()
            .any(|term| reserved(&term.source) || reserved(&term.target))
    {
        return Err(Error::new(
            "「<|plamo:」を含む文章はPLaMoで翻訳できません。",
        ));
    }
    let form = input.form.filter(|_| input.target == "ja");
    let context = input.context.trim();
    let user = json!({ "role": "user", "content": input.text });
    let mut body = Map::new();
    body.insert("model".to_owned(), json!(endpoint.model));
    body.insert("temperature".to_owned(), json!(temperature.0));

    match endpoint.option_mode {
        OptionMode::ChatTemplateKwargs => {
            let mut kwargs = Map::new();
            kwargs.insert("target_lang".to_owned(), json!(input.target));
            if let Some(source) = input.source {
                kwargs.insert("source_lang".to_owned(), json!(source));
            }
            if let Some(form) = form {
                kwargs.insert("form".to_owned(), json!(form.as_str()));
            }
            if !context.is_empty() {
                kwargs.insert("context".to_owned(), json!(context));
            }
            if !input.glossary.is_empty() {
                kwargs.insert("glossary".to_owned(), json!(input.glossary));
            }
            body.insert("messages".to_owned(), json!([user]));
            body.insert("chat_template_kwargs".to_owned(), Value::Object(kwargs));
        }
        OptionMode::SystemMessage => {
            let mut lines = vec![
                "[plamo-translate]".to_owned(),
                format!("target_lang={}", input.target),
            ];
            if let Some(source) = input.source {
                lines.push(format!("source_lang={source}"));
            }
            if let Some(form) = form {
                lines.push(format!("form={}", form.as_str()));
            }
            for term in input.glossary {
                lines.push(format!("glossary={} => {}", term.source, term.target));
            }
            if !context.is_empty() {
                lines.push("---".to_owned());
                lines.push(context.to_owned());
            }
            let system = json!({ "role": "system", "content": lines.join("\n") });
            body.insert("messages".to_owned(), json!([system, user]));
        }
    }
    if !endpoint.official {
        body.insert("stop".to_owned(), json!(["<|plamo:tag|>", "<|plamo:bos|>"]));
    }

    Ok(HttpRequest {
        url: format!("{}/chat/completions", endpoint.base_url),
        headers: bearer(&endpoint.key),
        body: Value::Object(body).to_string(),
    })
}
