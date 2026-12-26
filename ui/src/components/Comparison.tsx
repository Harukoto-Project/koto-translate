import { ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import type { HistoryEntry } from '@/backend/types';
import { localeOf, normalizeNewlines } from '@/lib/text';
import { useApp } from '@/state/context';

export function Comparison({ entry }: { entry: HistoryEntry }) {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const count = entry.candidates.length;
  if (count < 2) return null;
  return (
    <div className="flex flex-col gap-3 pt-2">
      <button
        type="button"
        aria-expanded={open}
        className="hover:bg-muted -ml-1 flex min-h-8 flex-wrap items-center gap-x-3 rounded-md px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setOpen(!open)}
      >
        <span className="flex items-center gap-1 font-semibold">
          <ChevronRight
            className={open ? 'size-4 rotate-90' : 'size-4'}
            strokeWidth={1.5}
          />
          訳の比較
        </span>
        <span className="text-muted-foreground">
          {entry.disagreement
            ? `${count}回中の訳に違いがあります`
            : 'すべて同じ訳です'}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-4 select-text">
          {entry.reason && (
            <div>
              <h3 className="text-muted-foreground text-xs">判断理由</h3>
              <p className="break-words">{entry.reason}</p>
            </div>
          )}
          {entry.nuance && (
            <div>
              <h3 className="text-muted-foreground text-xs">ニュアンス</h3>
              <p className="break-words">{entry.nuance}</p>
            </div>
          )}
          <ol className="flex flex-col gap-4">
            {entry.candidates.map((candidate, index) => (
              <li key={index} className="group flex flex-col items-start">
                <p
                  dir="auto"
                  lang={localeOf(entry.targetLang)}
                  className="text-sm leading-[1.7] break-words whitespace-pre-wrap"
                >
                  {candidate.segments.map((segment, position) =>
                    segment.changed ? (
                      <mark
                        key={position}
                        className="bg-muted text-foreground rounded-sm"
                      >
                        {segment.text}
                      </mark>
                    ) : (
                      segment.text
                    ),
                  )}
                </p>
                {normalizeNewlines(candidate.text) !== entry.translation && (
                  <Button
                    variant="link"
                    size="inline"
                    className="text-[13px] opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                    onClick={() => app.useCandidate(candidate.text)}
                  >
                    この訳を使う
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
