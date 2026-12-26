use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Parsed {
    pub text: String,
    pub hints: Vec<String>,
}

fn is_marker(c: char) -> bool {
    c == '@' || c == '＠'
}

pub fn parse(input: &str) -> Parsed {
    let mut hints = Vec::new();
    let mut lines: Vec<Option<String>> = Vec::new();
    for raw in input.split('\n') {
        let (line, ending) = match raw.strip_suffix('\r') {
            Some(line) => (line, "\r"),
            None => (raw, ""),
        };
        let before = hints.len();
        let parsed = parse_line(line, &mut hints);
        if hints.len() > before && parsed.trim().is_empty() {
            lines.push(None);
        } else {
            lines.push(Some(parsed + ending));
        }
    }
    Parsed {
        text: join(lines),
        hints,
    }
}

fn join(lines: Vec<Option<String>>) -> String {
    let mut kept: Vec<String> = Vec::new();
    let mut removed = false;
    let mut trailing_removed = false;
    for line in lines {
        let Some(line) = line else {
            removed = true;
            trailing_removed = true;
            continue;
        };
        let blank = line.trim().is_empty();
        if removed && blank && kept.last().is_none_or(|last| last.trim().is_empty()) {
            continue;
        }
        if !blank {
            removed = false;
            trailing_removed = false;
        }
        kept.push(line);
    }
    if trailing_removed {
        while kept.last().is_some_and(|line| line.trim().is_empty()) {
            kept.pop();
        }
        if let Some(last) = kept.last_mut()
            && last.ends_with('\r')
        {
            last.pop();
        }
    }
    kept.join("\n")
}

fn parse_line(line: &str, hints: &mut Vec<String>) -> String {
    let mut output = String::new();
    let mut rest = line;
    let mut boundary = true;
    while let Some(c) = rest.chars().next() {
        let after = &rest[c.len_utf8()..];
        if boundary && is_marker(c) {
            if let Some(next) = after.chars().next().filter(|next| is_marker(*next)) {
                output.push(c);
                rest = &after[next.len_utf8()..];
                boundary = false;
                continue;
            }
            if let Some((hint, remaining)) = take_hint(after) {
                let hint = hint.trim();
                if !hint.is_empty() {
                    hints.push(hint.to_owned());
                }
                rest = remaining;
                if output.chars().next_back().is_none_or(char::is_whitespace) {
                    rest = rest.trim_start();
                }
                if rest.is_empty() {
                    output.truncate(output.trim_end().len());
                }
                boundary = output.chars().next_back().is_none_or(char::is_whitespace);
                continue;
            }
        }
        output.push(c);
        boundary = c.is_whitespace();
        rest = after;
    }
    output
}

fn take_hint(input: &str) -> Option<(&str, &str)> {
    match input.chars().next()? {
        '(' | '（' => take_bracket(input, &['(', '（'], &[')', '）']),
        '「' => take_bracket(input, &['「'], &['」']),
        _ => {
            let end = input.find(char::is_whitespace).unwrap_or(input.len());
            let token = &input[..end];
            (!token.is_ascii()).then(|| (token, &input[end..]))
        }
    }
}

fn take_bracket<'a>(input: &'a str, open: &[char], close: &[char]) -> Option<(&'a str, &'a str)> {
    let start = input.chars().next()?.len_utf8();
    let mut depth = 0usize;
    for (index, c) in input.char_indices() {
        if open.contains(&c) {
            depth += 1;
        } else if close.contains(&c) {
            depth -= 1;
            if depth == 0 {
                return Some((&input[start..index], &input[index + c.len_utf8()..]));
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(input: &str, text: &str, hints: &[&str]) {
        let parsed = parse(input);
        assert_eq!(parsed.text, text, "{input:?}");
        assert_eq!(parsed.hints, hints, "{input:?}");
    }

    #[test]
    fn extracts_bracket_hints() {
        check("@(to my boss) Hello", "Hello", &["to my boss"]);
        check("Hello ＠（上司 向け） world", "Hello world", &["上司 向け"]);
        check("@「丁寧に」こんにちは", "こんにちは", &["丁寧に"]);
        check("@(a (b) c) x", "x", &["a (b) c"]);
    }

    #[test]
    fn extracts_non_ascii_tokens() {
        check(
            "@仕事のメールで 明日伺います",
            "明日伺います",
            &["仕事のメールで"],
        );
        check("明日伺います\u{3000}@丁寧", "明日伺います", &["丁寧"]);
    }

    #[test]
    fn keeps_mentions_emails_and_escapes() {
        check("@john hello", "@john hello", &[]);
        check("mail a@example.com now", "mail a@example.com now", &[]);
        check("これは@丁寧", "これは@丁寧", &[]);
        check("@@仕事 です", "@仕事 です", &[]);
        check("＠＠(x)", "＠(x)", &[]);
        check("@(unclosed", "@(unclosed", &[]);
    }

    #[test]
    fn cleans_up_lines() {
        check("@丁寧\nHello\nWorld", "Hello\nWorld", &["丁寧"]);
        check("@丁寧\n\nHello", "Hello", &["丁寧"]);
        check("Hello\n\n@丁寧", "Hello", &["丁寧"]);
        check("a\n\n@丁寧\n\nb", "a\n\nb", &["丁寧"]);
        check("a\n\n\nb", "a\n\n\nb", &[]);
        check(
            "  indented\n    code @丁寧",
            "  indented\n    code",
            &["丁寧"],
        );
        check("a\r\n@丁寧\r\nb", "a\r\nb", &["丁寧"]);
    }
}
