import { expect, it } from 'vitest';

import type { HistoryEntry } from '@/backend/types';

import { firstLine, groupHistory } from './history';

const entry = (createdAt: Date, sourceText: string) =>
  ({
    id: sourceText,
    createdAt: createdAt.toISOString(),
    sourceText,
    translation: `訳 ${sourceText}`,
  }) as HistoryEntry;

it('groups by local day and filters by both texts', () => {
  const now = new Date(2026, 0, 1, 0, 30);
  const entries = [
    entry(new Date(2026, 0, 1, 0, 1), 'Alpha'),
    entry(new Date(2025, 11, 31, 23, 59), 'Beta'),
    entry(new Date(2025, 11, 30, 12), 'Gamma'),
    entry(new Date(2025, 11, 30, 8), 'Delta'),
  ];
  expect(
    groupHistory(entries, '', now).map((g) => [g.label, g.entries.length]),
  ).toEqual([
    ['今日', 1],
    ['昨日', 1],
    ['2025/12/30', 2],
  ]);
  expect(groupHistory(entries, ' gam ', now)).toHaveLength(1);
  expect(groupHistory(entries, '訳 beta', now)[0].label).toBe('昨日');
  expect(groupHistory(entries, 'nothing', now)).toEqual([]);
  expect(firstLine('\n one\ntwo')).toBe('one');
});
