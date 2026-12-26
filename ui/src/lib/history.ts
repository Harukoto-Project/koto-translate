import type { HistoryEntry } from '@/backend/types';

export interface HistoryGroup {
  label: string;
  entries: HistoryEntry[];
}

export function firstLine(text: string) {
  return text.trim().split('\n', 1)[0];
}

function dayLabel(date: Date, now: Date) {
  const day = date.toDateString();
  if (day === now.toDateString()) return '今日';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day === yesterday.toDateString()) return '昨日';
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

export function groupHistory(
  entries: HistoryEntry[],
  query: string,
  now = new Date(),
) {
  const needle = query.trim().toLowerCase();
  const groups: HistoryGroup[] = [];
  for (const entry of entries) {
    const matches =
      !needle ||
      entry.sourceText.toLowerCase().includes(needle) ||
      entry.translation.toLowerCase().includes(needle);
    if (!matches) continue;
    const label = dayLabel(new Date(entry.createdAt), now);
    const last = groups.at(-1);
    if (last?.label === label) last.entries.push(entry);
    else groups.push({ label, entries: [entry] });
  }
  return groups;
}
