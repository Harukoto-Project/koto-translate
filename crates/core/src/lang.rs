use serde::Serialize;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Language {
    pub code: &'static str,
    pub name: &'static str,
}

const fn language(code: &'static str, name: &'static str) -> Language {
    Language { code, name }
}

pub const LANGUAGES: [Language; 54] = [
    language("ja", "日本語"),
    language("ja-easy", "やさしい日本語"),
    language("en", "英語"),
    language("zh-hans", "中国語(簡体字)"),
    language("zh-hant", "中国語(繁体字)"),
    language("ko", "韓国語"),
    language("ar", "アラビア語"),
    language("az", "アゼルバイジャン語"),
    language("be", "ベラルーシ語"),
    language("bg", "ブルガリア語"),
    language("bn", "ベンガル語"),
    language("ca", "カタルーニャ語"),
    language("ceb", "セブアノ語"),
    language("de", "ドイツ語"),
    language("es", "スペイン語"),
    language("et", "エストニア語"),
    language("eu", "バスク語"),
    language("fa", "ペルシア語"),
    language("fr", "フランス語"),
    language("gu", "グジャラート語"),
    language("he", "ヘブライ語"),
    language("hi", "ヒンディー語"),
    language("hr", "クロアチア語"),
    language("hu", "ハンガリー語"),
    language("hy", "アルメニア語"),
    language("id", "インドネシア語"),
    language("it", "イタリア語"),
    language("jv", "ジャワ語"),
    language("ka", "ジョージア語"),
    language("kk", "カザフ語"),
    language("km", "クメール語"),
    language("lt", "リトアニア語"),
    language("lv", "ラトビア語"),
    language("ml", "マラヤーラム語"),
    language("mr", "マラーティー語"),
    language("ms", "マレー語"),
    language("my", "ミャンマー語"),
    language("ne", "ネパール語"),
    language("nl", "オランダ語"),
    language("pa", "パンジャブ語"),
    language("pl", "ポーランド語"),
    language("ru", "ロシア語"),
    language("si", "シンハラ語"),
    language("sk", "スロバキア語"),
    language("sl", "スロベニア語"),
    language("sr", "セルビア語"),
    language("sw", "スワヒリ語"),
    language("ta", "タミル語"),
    language("te", "テルグ語"),
    language("th", "タイ語"),
    language("tl", "タガログ語"),
    language("ur", "ウルドゥー語"),
    language("uz", "ウズベク語"),
    language("vi", "ベトナム語"),
];

pub const AUTO: &str = "auto";

const SIMPLIFIED_ONLY: &str = "这们为么说时过对还进两样发现实问经车长东书习买卖亲见贝门马鸟鱼应战师带帮听读话语认识请让给谢谁网电脑机场价优议员务动劳单华协卫厂历压县变吗呢啊";
const TRADITIONAL_ONLY: &str =
    "這們麼說對兩樣發實經應戰聽讀寫讓灣學國會體點氣來與將從當沒嗎妳臺區醫聲廣變關";

const ENGLISH_WORDS: [&str; 41] = [
    "the", "and", "is", "are", "was", "were", "you", "it", "of", "to", "for", "with", "this",
    "that", "have", "has", "not", "be", "we", "they", "please", "thank", "hello", "i", "my",
    "your", "how", "what", "do", "can", "will", "would", "so", "at", "on", "from", "but", "if",
    "about", "say", "said",
];

pub fn find(code: &str) -> Option<&'static Language> {
    LANGUAGES.iter().find(|language| language.code == code)
}

pub fn name_of(code: &str) -> &str {
    find(code).map_or(code, |language| language.name)
}

pub fn base(code: &str) -> &str {
    if code == "ja-easy" { "ja" } else { code }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Script {
    Kana,
    Han,
    Hangul,
    Latin,
    Other(Option<&'static str>),
}

fn script(c: char) -> Option<Script> {
    let script = match c as u32 {
        0x3041..=0x309F | 0x30A1..=0x30FA | 0x30FC..=0x30FF | 0xFF66..=0xFF9F => Script::Kana,
        0x3005 | 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF | 0x20000..=0x3FFFF => {
            Script::Han
        }
        0x1100..=0x11FF | 0x3130..=0x318F | 0xAC00..=0xD7AF => Script::Hangul,
        0x0041..=0x005A
        | 0x0061..=0x007A
        | 0x00C0..=0x00D6
        | 0x00D8..=0x00F6
        | 0x00F8..=0x024F
        | 0x1E00..=0x1EFF
        | 0xFF21..=0xFF3A
        | 0xFF41..=0xFF5A => Script::Latin,
        0x0370..=0x03FF => Script::Other(None),
        0x0400..=0x052F => Script::Other(Some("ru")),
        0x0530..=0x058F => Script::Other(Some("hy")),
        0x0590..=0x05FF => Script::Other(Some("he")),
        0x0600..=0x06FF | 0x0750..=0x077F => Script::Other(Some("ar")),
        0x0900..=0x097F => Script::Other(Some("hi")),
        0x0980..=0x09FF => Script::Other(Some("bn")),
        0x0A00..=0x0A7F => Script::Other(Some("pa")),
        0x0A80..=0x0AFF => Script::Other(Some("gu")),
        0x0B80..=0x0BFF => Script::Other(Some("ta")),
        0x0C00..=0x0C7F => Script::Other(Some("te")),
        0x0D00..=0x0D7F => Script::Other(Some("ml")),
        0x0D80..=0x0DFF => Script::Other(Some("si")),
        0x0E01..=0x0E5B => Script::Other(Some("th")),
        0x1000..=0x109F => Script::Other(Some("my")),
        0x10A0..=0x10FF => Script::Other(Some("ka")),
        0x1780..=0x17FF => Script::Other(Some("km")),
        _ => return None,
    };
    Some(script)
}

fn is_url(token: &str) -> bool {
    token.contains("://") || token.starts_with("www.")
}

pub fn detect(text: &str) -> Option<&'static str> {
    let text = text
        .split_whitespace()
        .filter(|token| !is_url(token))
        .collect::<Vec<_>>()
        .join(" ");

    let (mut kana, mut han, mut hangul) = (0usize, 0usize, 0usize);
    let mut others: Vec<(Option<&'static str>, usize)> = Vec::new();
    for c in text.chars() {
        match script(c) {
            Some(Script::Kana) => kana += 1,
            Some(Script::Han) => han += 1,
            Some(Script::Hangul) => hangul += 1,
            Some(Script::Other(code)) => {
                match others.iter_mut().find(|(other, _)| *other == code) {
                    Some((_, count)) => *count += 1,
                    None => others.push((code, 1)),
                }
            }
            Some(Script::Latin) | None => {}
        }
    }

    let mut candidates = others;
    if kana > 0 && kana >= hangul {
        candidates.push((Some("ja"), kana + han));
    } else if hangul > 0 {
        candidates.push((Some("ko"), hangul + han));
    } else if han > 0 {
        candidates.push((Some(han_language(&text)), han));
    }
    let foreign = candidates.into_iter().max_by_key(|(_, count)| *count);

    let words: Vec<String> = text
        .split(|c: char| !(script(c) == Some(Script::Latin) || c == '\''))
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect();
    let english = words
        .iter()
        .filter(|word| ENGLISH_WORDS.contains(&word.as_str()))
        .count();

    match foreign {
        Some((code, count)) => {
            if english > 0 && words.len() * 2 > count {
                Some("en")
            } else {
                code
            }
        }
        None if words.is_empty() => None,
        None => {
            let accented = words.iter().any(|word| !word.is_ascii());
            (!accented || english >= 2).then_some("en")
        }
    }
}

fn han_language(text: &str) -> &'static str {
    let simplified = text
        .chars()
        .filter(|c| SIMPLIFIED_ONLY.contains(*c))
        .count();
    let traditional = text
        .chars()
        .filter(|c| TRADITIONAL_ONLY.contains(*c))
        .count();
    if simplified == 0 && traditional == 0 {
        "ja"
    } else if simplified >= traditional {
        "zh-hans"
    } else {
        "zh-hant"
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pair {
    pub source: Option<String>,
    pub target: String,
}

pub fn resolve(text: &str, source: &str, target: &str) -> Pair {
    let source = if source == AUTO {
        detect(text).map(str::to_owned)
    } else {
        Some(source.to_owned())
    };
    let target = if target != AUTO {
        target.to_owned()
    } else if source.as_deref().map(base) == Some("ja") {
        "en".to_owned()
    } else {
        "ja".to_owned()
    };
    Pair { source, target }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn has_all_languages_once() {
        let mut codes: Vec<_> = LANGUAGES.iter().map(|language| language.code).collect();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), 54);
    }

    #[test]
    fn detects_by_script() {
        for (text, code) in [
            ("明日伺います", "ja"),
            ("안녕하세요", "ko"),
            ("这是我们的问题", "zh-hans"),
            ("這是我們的問題", "zh-hant"),
            ("東京都庁", "ja"),
            ("สวัสดี", "th"),
            ("שלום", "he"),
            ("नमस्ते", "hi"),
            ("Привет", "ru"),
            ("مرحبا", "ar"),
            ("Good morning", "en"),
        ] {
            assert_eq!(detect(text), Some(code), "{text}");
        }
    }

    #[test]
    fn counts_the_dominant_script() {
        for text in [
            "I love 寿司 so much",
            "Please translate the word こんにちは for me",
            "How do you say ありがとう?",
        ] {
            assert_eq!(detect(text), Some("en"), "{text}");
        }
        for text in [
            "MacBook Proの話",
            "GitHubにpushした",
            "Visual Studio Codeをインストールした",
        ] {
            assert_eq!(detect(text), Some("ja"), "{text}");
        }
    }

    #[test]
    fn rejects_implausible_text() {
        assert_eq!(detect("Über die Straße"), None);
        assert_eq!(detect("Γεια σου"), None);
        assert_eq!(detect("123 !?"), None);
        assert_eq!(detect("The café is open for you"), Some("en"));
    }

    #[test]
    fn ignores_urls() {
        assert_eq!(
            detect("これ https://example.com/the/and/is/very/long/path"),
            Some("ja")
        );
        assert_eq!(detect("https://example.com"), None);
    }

    #[test]
    fn resolves_pairs() {
        assert_eq!(resolve("こんにちは", "auto", "auto").target, "en");
        assert_eq!(resolve("Hello", "auto", "auto").target, "ja");
        assert_eq!(resolve("Hello", "ja-easy", "auto").target, "en");
        let pair = resolve("こんにちは", "fr", "de");
        assert_eq!(pair.source.as_deref(), Some("fr"));
        assert_eq!(pair.target, "de");
        assert_eq!(resolve("Über", "auto", "auto").source, None);
    }
}
