use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use similar::{Algorithm, DiffOp, capture_diff_slices_deadline};

const BUDGET: Duration = Duration::from_millis(100);

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Segment {
    pub text: String,
    pub changed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Comparison {
    pub disagreement: bool,
    pub medoid: usize,
    pub segments: Vec<Vec<Segment>>,
}

fn is_cjk(c: char) -> bool {
    matches!(
        c as u32,
        0x0E00..=0x0EFF
            | 0x1000..=0x109F
            | 0x1780..=0x17FF
            | 0x2E80..=0x9FFF
            | 0xF900..=0xFAFF
            | 0xFF00..=0xFFEF
            | 0x20000..=0x3FFFF
    )
}

fn tokenize(text: &str) -> Vec<&str> {
    #[derive(PartialEq)]
    enum Kind {
        Word,
        Space,
        Single,
    }
    let kind = |c: char| {
        if c.is_whitespace() {
            Kind::Space
        } else if c.is_alphanumeric() && !is_cjk(c) {
            Kind::Word
        } else {
            Kind::Single
        }
    };
    let mut tokens = Vec::new();
    let mut start = 0;
    let mut previous: Option<Kind> = None;
    for (index, c) in text.char_indices() {
        let current = kind(c);
        if previous
            .as_ref()
            .is_some_and(|previous| *previous != current || current == Kind::Single)
        {
            tokens.push(&text[start..index]);
            start = index;
        }
        previous = Some(current);
    }
    if start < text.len() {
        tokens.push(&text[start..]);
    }
    tokens
}

fn diff(old: &[&str], new: &[&str]) -> Vec<DiffOp> {
    capture_diff_slices_deadline(Algorithm::Myers, old, new, Some(Instant::now() + BUDGET))
}

fn similarity(a: &[&str], b: &[&str]) -> f64 {
    if a.is_empty() && b.is_empty() {
        return 1.0;
    }
    let equal: usize = diff(a, b)
        .iter()
        .map(|op| match op {
            DiffOp::Equal { len, .. } => *len,
            _ => 0,
        })
        .sum();
    2.0 * equal as f64 / (a.len() + b.len()) as f64
}

fn medoid(tokens: &[Vec<&str>]) -> usize {
    let mut scores = vec![0.0; tokens.len()];
    for first in 0..tokens.len() {
        for second in first + 1..tokens.len() {
            let score = similarity(&tokens[first], &tokens[second]);
            scores[first] += score;
            scores[second] += score;
        }
    }
    let mut best = 0;
    for (index, score) in scores.iter().enumerate() {
        if *score > scores[best] {
            best = index;
        }
    }
    best
}

fn merge(tokens: &[&str], changed: &[bool]) -> Vec<Segment> {
    let mut segments: Vec<Segment> = Vec::new();
    for (token, changed) in tokens.iter().zip(changed) {
        match segments.last_mut() {
            Some(last) if last.changed == *changed => last.text.push_str(token),
            _ => segments.push(Segment {
                text: (*token).to_owned(),
                changed: *changed,
            }),
        }
    }
    segments
}

fn normalize(text: &str) -> String {
    let mut result = String::new();
    let mut space = false;
    for c in text.chars() {
        if c.is_whitespace() {
            space = !result.is_empty();
            continue;
        }
        if space && !is_cjk(c) && !result.chars().next_back().is_some_and(is_cjk) {
            result.push(' ');
        }
        space = false;
        result.push(c);
    }
    result
        .trim_end_matches(|c: char| c.is_whitespace() || "。．.!！?？、,，…;；:：".contains(c))
        .to_owned()
}

pub fn compare(candidates: &[String]) -> Comparison {
    let tokens: Vec<Vec<&str>> = candidates.iter().map(|text| tokenize(text)).collect();
    let medoid = medoid(&tokens);
    let mut changed: Vec<Vec<bool>> = tokens.iter().map(|t| vec![false; t.len()]).collect();
    for index in 0..tokens.len() {
        if index == medoid {
            continue;
        }
        for op in diff(&tokens[medoid], &tokens[index]) {
            if matches!(op, DiffOp::Equal { .. }) {
                continue;
            }
            changed[medoid][op.old_range()].fill(true);
            changed[index][op.new_range()].fill(true);
        }
    }
    let disagreement = candidates
        .windows(2)
        .any(|pair| normalize(&pair[0]) != normalize(&pair[1]));
    Comparison {
        disagreement,
        medoid,
        segments: tokens
            .iter()
            .zip(&changed)
            .map(|(tokens, changed)| merge(tokens, changed))
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(candidates: &[&str]) -> Comparison {
        let owned: Vec<String> = candidates.iter().map(|&c| c.to_owned()).collect();
        let result = compare(&owned);
        for (segments, candidate) in result.segments.iter().zip(&owned) {
            let joined: String = segments.iter().map(|s| s.text.as_str()).collect();
            assert_eq!(&joined, candidate);
        }
        result
    }

    fn changed(segments: &[Segment]) -> Vec<&str> {
        segments
            .iter()
            .filter(|s| s.changed)
            .map(|s| s.text.as_str())
            .collect()
    }

    #[test]
    fn marks_words_and_characters() {
        let result = run(&["I like cats.", "I like dogs.", "I like cats."]);
        assert!(result.disagreement);
        assert_eq!(result.medoid, 0);
        assert_eq!(changed(&result.segments[1]), ["dogs"]);
        assert_eq!(changed(&result.segments[0]), ["cats"]);
        let result = run(&["私は猫が好きです", "私は犬が好きです"]);
        assert_eq!(changed(&result.segments[1]), ["犬"]);
    }

    #[test]
    fn ignores_spacing_and_trailing_punctuation() {
        assert!(!run(&["Hello  world.", "Hello world!"]).disagreement);
        assert!(!run(&["こんにちは。", "こんにちは "]).disagreement);
        assert!(run(&["a part", "apart"]).disagreement);
        assert!(run(&["Yes, sir", "Yes sir"]).disagreement);
        assert!(!run(&["one"]).disagreement);
    }

    #[test]
    fn handles_long_different_texts_quickly() {
        let first: String = (0..30_000).map(|i| format!("a{i} ")).collect();
        let second: String = (0..30_000).map(|i| format!("b{i} ")).collect();
        let started = Instant::now();
        run(&[&first, &second]);
        assert!(started.elapsed() < Duration::from_secs(10));
    }
}
