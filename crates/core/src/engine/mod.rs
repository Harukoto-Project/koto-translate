mod assist;

use futures_util::stream::{FuturesUnordered, StreamExt};
use serde::{Deserialize, Serialize};

pub use assist::{
    AlternativesRequest, BackRequest, RefineRequest, SmoothRequest, TextResult, alternatives,
    back_translate, refine, smooth,
};

use crate::diff::{self, Segment};
use crate::error::{Error, Result};
use crate::glossary::{Glossary, Term};
use crate::hint;
use crate::lang;
use crate::prompts::{self, Consensus, Style, Task};
use crate::providers::{self, Completion, Endpoint, PlamoInput, Secret, Temperature, Transport};
use crate::secrets::Keys;
use crate::settings::{ProviderId, Settings};

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslateRequest {
    pub text: String,
    pub source: String,
    pub target: String,
    pub style: String,
    #[serde(default)]
    pub context: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(tag = "stage", rename_all = "lowercase")]
pub enum Progress {
    Translating { done: u32, total: u32 },
    Synthesizing,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Candidate {
    pub text: String,
    pub segments: Vec<Segment>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Translation {
    pub source_text: String,
    pub hints: Vec<String>,
    pub context: String,
    pub style: String,
    pub source_lang: Option<String>,
    pub target_lang: String,
    pub translation: String,
    pub candidates: Vec<Candidate>,
    pub disagreement: bool,
    pub synthesized: bool,
    pub reason: Option<String>,
    pub nuance: Option<String>,
    pub glossary_used: Vec<Term>,
    pub truncated: bool,
    pub warnings: Vec<String>,
    pub provider: ProviderId,
    pub model: String,
}

pub struct Env<'a, T> {
    pub settings: &'a Settings,
    pub keys: &'a Keys,
    pub glossary: &'a Glossary,
    pub transport: &'a T,
}

impl<T: Transport> Env<'_, T> {
    fn secrets(&self) -> Vec<Secret> {
        self.keys.values().cloned().collect()
    }

    fn endpoint(&self, provider: ProviderId) -> Result<Endpoint> {
        let key = self.keys.get(self.settings.account(provider)).cloned();
        Endpoint::resolve(self.settings, provider, key)
    }
}

fn check_language(code: &str) -> Result<()> {
    lang::find(code)
        .map(|_| ())
        .ok_or_else(|| Error::new("対応していない言語です。"))
}

fn combine<'a>(parts: impl IntoIterator<Item = &'a str>) -> String {
    parts
        .into_iter()
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

async fn run_pass<T: Transport>(
    env: &Env<'_, T>,
    endpoint: &Endpoint,
    task: &Task<'_>,
    pass: usize,
) -> Result<Completion> {
    let secrets = env.secrets();
    if endpoint.provider == ProviderId::Plamo {
        let (form, nuance) = task.style.plamo(task.target);
        let context = combine([task.context, nuance.as_deref().unwrap_or_default()]);
        let input = PlamoInput {
            text: task.source_text,
            source: task.source,
            target: task.target,
            form,
            context: &context,
            glossary: task.glossary,
        };
        let temperature = Temperature::of_pass(pass);
        providers::translate_plamo(env.transport, endpoint, &input, temperature, &secrets).await
    } else {
        let prompt = prompts::translation(task);
        providers::chat(
            env.transport,
            endpoint,
            &prompt.system,
            &prompt.user,
            &secrets,
        )
        .await
    }
}

async fn synthesize<T: Transport>(
    env: &Env<'_, T>,
    task: &Task<'_>,
    candidates: &[String],
) -> Result<(Consensus, bool)> {
    let endpoint = env.endpoint(env.settings.judge.into())?;
    let prompt = prompts::consensus(task, candidates);
    let completion = providers::chat(
        env.transport,
        &endpoint,
        &prompt.system,
        &prompt.user,
        &env.secrets(),
    )
    .await?;
    let consensus = prompts::parse_consensus(&completion.text)?;
    Ok((consensus, completion.truncated))
}

pub async fn translate<T: Transport>(
    env: &Env<'_, T>,
    request: &TranslateRequest,
    progress: impl Fn(Progress) + Send + Sync,
) -> Result<Translation> {
    let parsed = hint::parse(&request.text);
    if parsed.text.trim().is_empty() {
        return Err(Error::new("翻訳する文章を入力してください。"));
    }
    let pair = lang::resolve(&parsed.text, &request.source, &request.target);
    check_language(&pair.target)?;
    if let Some(source) = &pair.source {
        check_language(source)?;
    }
    let style = Style::parse(&request.style, &env.settings.custom_styles)?;
    let context = combine(
        parsed
            .hints
            .iter()
            .chain([&request.context])
            .map(String::as_str),
    );
    let glossary: Vec<Term> =
        env.glossary
            .matching(&parsed.text, pair.source.as_deref(), &pair.target);
    let task = Task {
        source_text: &parsed.text,
        source: pair.source.as_deref(),
        target: &pair.target,
        style: &style,
        context: &context,
        glossary: &glossary,
    };
    let endpoint = env.endpoint(env.settings.translator)?;

    let total = env.settings.passes.clamp(1, 5);
    progress(Progress::Translating { done: 0, total });
    let mut running: FuturesUnordered<_> = (0..total as usize)
        .map(|pass| {
            let (endpoint, task) = (&endpoint, &task);
            async move { (pass, run_pass(env, endpoint, task, pass).await) }
        })
        .collect();
    let mut outcomes = Vec::new();
    while let Some(outcome) = running.next().await {
        outcomes.push(outcome);
        progress(Progress::Translating {
            done: outcomes.len() as u32,
            total,
        });
    }
    outcomes.sort_by_key(|(pass, _)| *pass);

    let mut completions = Vec::new();
    let mut errors = Vec::new();
    for (_, outcome) in outcomes {
        match outcome {
            Ok(completion) => completions.push(completion),
            Err(error) => errors.push(error),
        }
    }
    let mut warnings = Vec::new();
    if let Some(error) = errors.first() {
        if completions.is_empty() {
            return Err(error.clone());
        }
        warnings.push(format!(
            "{total}回中{}回の翻訳に失敗しました。{error}",
            errors.len()
        ));
    }

    let texts: Vec<String> = completions.iter().map(|c| c.text.clone()).collect();
    let comparison = diff::compare(&texts);
    let chosen = &completions[comparison.medoid];
    let mut translation = chosen.text.clone();
    let mut truncated = chosen.truncated;
    let (mut synthesized, mut reason, mut nuance) = (false, None, None);
    if texts.len() >= 2 && (comparison.disagreement || env.settings.always_synthesize) {
        progress(Progress::Synthesizing);
        match synthesize(env, &task, &texts).await {
            Ok((consensus, cut)) => {
                translation = consensus.translation;
                truncated = cut;
                synthesized = true;
                reason = Some(consensus.reason).filter(|text| !text.is_empty());
                nuance = Some(consensus.nuance).filter(|text| !text.is_empty());
            }
            Err(error) => warnings.push(format!(
                "訳をまとめられなかったため、候補の一つを表示しています。{error}"
            )),
        }
    }
    if truncated {
        warnings.push("出力が途中で切れています。文章を分けて翻訳してください。".to_owned());
    }

    Ok(Translation {
        source_text: parsed.text.clone(),
        hints: parsed.hints.clone(),
        context: request.context.clone(),
        style: request.style.clone(),
        source_lang: pair.source.clone(),
        target_lang: pair.target.clone(),
        translation,
        candidates: texts
            .into_iter()
            .zip(comparison.segments)
            .map(|(text, segments)| Candidate { text, segments })
            .collect(),
        disagreement: comparison.disagreement,
        synthesized,
        reason,
        nuance,
        glossary_used: glossary.clone(),
        truncated,
        warnings,
        provider: endpoint.provider,
        model: endpoint.model.clone(),
    })
}

#[cfg(test)]
mod tests;
