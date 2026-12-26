import { describe, expect, it } from 'vitest';

import { nearestRange, replaceRange, trimRange, wordAt } from './text';

const slice = (text: string, range: { start: number; end: number } | null) =>
  range && text.slice(range.start, range.end);

describe('selection helpers', () => {
  it('trims whitespace around a selection', () => {
    const text = 'a \u3000push back \nnow';
    expect(slice(text, trimRange(text, 1, 14))).toBe('push back');
    expect(trimRange(text, 1, 3)).toBeNull();
  });

  it('keeps UTF-16 offsets with emoji, newlines and repeats', () => {
    const text = '👍 cat\ncat 👍🏽 cat';
    const second = wordAt(text, text.indexOf('cat', 5) + 1, 'en');
    expect(second).toEqual({ start: 7, end: 10 });
    expect(replaceRange(text, second!, 'dog')).toBe('👍 cat\ndog 👍🏽 cat');
    const last = wordAt(text, text.length - 1, 'en')!;
    expect(replaceRange(text, last, 'ox')).toBe('👍 cat\ncat 👍🏽 ox');
  });

  it('finds Japanese words and ignores punctuation', () => {
    const text = '明日は会議です。';
    expect(slice(text, wordAt(text, 3, 'ja'))).toBe('会議');
    expect(slice(text, wordAt(text, 3, 'ja-easy'))).toBe('会議');
    expect(wordAt('( )', 1, 'en')).toBeNull();
  });

  it('takes the preceding word when the caret sits at its end', () => {
    expect(slice('go home.', wordAt('go home.', 7, 'en'))).toBe('home');
    expect(slice('go home', wordAt('go home', 7, 'zh-hant'))).toBe('home');
  });

  it('relocates a phrase to the closest occurrence', () => {
    expect(nearestRange('ab xx ab xx ab', 'ab', 7)).toEqual({
      start: 6,
      end: 8,
    });
    expect(nearestRange('abc', 'z', 0)).toBeNull();
    expect(nearestRange('abc', '', 0)).toBeNull();
  });
});
