export interface Range {
  start: number;
  end: number;
}

export function normalizeNewlines(text: string) {
  return text.replace(/\r\n?/g, '\n');
}

export function trimRange(text: string, start: number, end: number) {
  const selected = text.slice(start, end);
  const leading = selected.length - selected.trimStart().length;
  const trimmed = selected.trim();
  if (!trimmed) return null;
  return { start: start + leading, end: start + leading + trimmed.length };
}

export function localeOf(code: string) {
  if (code === 'ja-easy') return 'ja';
  if (code === 'zh-hans') return 'zh-Hans';
  if (code === 'zh-hant') return 'zh-Hant';
  return code;
}

export function wordAt(
  text: string,
  index: number,
  locale: string,
): Range | null {
  const segments = new Intl.Segmenter(localeOf(locale), {
    granularity: 'word',
  }).segment(text);
  for (const position of [index, index - 1]) {
    if (position < 0 || position >= text.length) continue;
    const found = segments.containing(position);
    if (found?.isWordLike) {
      return { start: found.index, end: found.index + found.segment.length };
    }
  }
  return null;
}

export function replaceRange(text: string, range: Range, replacement: string) {
  return text.slice(0, range.start) + replacement + text.slice(range.end);
}

export function nearestRange(
  text: string,
  phrase: string,
  near: number,
): Range | null {
  let best = -1;
  for (
    let found = text.indexOf(phrase);
    found !== -1 && phrase;
    found = text.indexOf(phrase, found + 1)
  ) {
    if (best === -1 || Math.abs(found - near) < Math.abs(best - near)) {
      best = found;
    }
  }
  return best === -1 ? null : { start: best, end: best + phrase.length };
}
