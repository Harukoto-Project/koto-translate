use serde::Deserialize;

use super::{Env, check_language, combine, run_pass};
use crate::error::{Error, Result};
use crate::glossary::Term;
use crate::lang;
use crate::prompts::{self, Alternatives, Prompt, Refinement, Style, Task};
use crate::providers::{self, Completion, Transport};

pub type TextResult = Completion;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Subject {
    pub source_text: String,
    pub source_lang: Option<String>,
    pub target_lang: String,
    pub style: String,
    #[serde(default)]
    pub context: String,
    #[serde(default)]
    pub hints: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RefineRequest {
    #[serde(flatten)]
    pub subject: Subject,
    pub translation: String,
    pub kind: Refinement,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackRequest {
    pub translation: String,
    pub source_lang: Option<String>,
    pub target_lang: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AlternativesRequest {
    #[serde(flatten)]
    pub subject: Subject,
    pub translation: String,
    pub phrase: String,
    pub start: usize,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SmoothRequest {
    #[serde(flatten)]
    pub subject: Subject,
    pub translation: String,
    pub phrase: String,
}

async fn ask<T: Transport>(
    env: &Env<'_, T>,
    subject: &Subject,
    build: impl FnOnce(&Task<'_>) -> Prompt,
) -> Result<Completion> {
    check_language(&subject.target_lang)?;
    let endpoint = env.endpoint(env.settings.judge.into())?;
    let style = Style::parse(&subject.style, &env.settings.custom_styles)?;
    let context = combine(
        subject
            .hints
            .iter()
            .chain([&subject.context])
            .map(String::as_str),
    );
    let glossary: Vec<Term> = env.glossary.matching(
        &subject.source_text,
        subject.source_lang.as_deref(),
        &subject.target_lang,
    );
    let prompt = build(&Task {
        source_text: &subject.source_text,
        source: subject.source_lang.as_deref(),
        target: &subject.target_lang,
        style: &style,
        context: &context,
        glossary: &glossary,
    });
    providers::chat(
        env.transport,
        &endpoint,
        &prompt.system,
        &prompt.user,
        &env.secrets(),
    )
    .await
}

pub async fn refine<T: Transport>(env: &Env<'_, T>, request: &RefineRequest) -> Result<TextResult> {
    ask(env, &request.subject, |task| {
        prompts::refine(task, &request.translation, request.kind)
    })
    .await
}

pub async fn smooth<T: Transport>(env: &Env<'_, T>, request: &SmoothRequest) -> Result<TextResult> {
    let result = ask(env, &request.subject, |task| {
        prompts::smoothing(task, &request.translation, &request.phrase)
    })
    .await?;
    if !result.text.contains(request.phrase.trim()) {
        return Err(Error::new(
            "選んだ表現を保ったまま整えられませんでした。差し替えた文章はそのまま使えます。",
        ));
    }
    Ok(result)
}

fn byte_offset(text: &str, utf16: usize) -> Option<usize> {
    let mut units = 0;
    for (index, c) in text.char_indices() {
        if units == utf16 {
            return Some(index);
        }
        units += c.len_utf16();
    }
    (units == utf16).then_some(text.len())
}

pub async fn alternatives<T: Transport>(
    env: &Env<'_, T>,
    request: &AlternativesRequest,
) -> Result<Alternatives> {
    let start = byte_offset(&request.translation, request.start)
        .filter(|start| {
            !request.phrase.trim().is_empty()
                && request.translation[*start..].starts_with(&request.phrase)
        })
        .ok_or_else(|| Error::new("言い換える部分をもう一度選んでください。"))?;
    let end = start + request.phrase.len();
    let reply = ask(env, &request.subject, |task| {
        prompts::alternatives(task, &request.translation, start, end)
    })
    .await?;
    prompts::parse_alternatives(&reply.text, &request.phrase)
}

pub async fn back_translate<T: Transport>(
    env: &Env<'_, T>,
    request: &BackRequest,
) -> Result<TextResult> {
    let fallback = if lang::base(&request.target_lang) == "ja" {
        "en"
    } else {
        "ja"
    };
    let target = request.source_lang.as_deref().unwrap_or(fallback);
    check_language(target)?;
    check_language(&request.target_lang)?;
    let endpoint = env.endpoint(env.settings.translator)?;
    let task = Task {
        source_text: &request.translation,
        source: Some(&request.target_lang),
        target,
        style: &Style::Natural,
        context: "",
        glossary: &[],
    };
    run_pass(env, &endpoint, &task, 0).await
}
