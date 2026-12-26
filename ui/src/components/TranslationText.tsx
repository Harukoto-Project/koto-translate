import { useRef, useState, type PointerEvent } from 'react';

import { PhrasePopover } from '@/components/PhrasePopover';
import { Button } from '@/components/ui/button';
import { Popover, PopoverAnchor } from '@/components/ui/popover';
import type { HistoryEntry } from '@/backend/types';
import { characterAt } from '@/lib/caret';
import { providerIssue } from '@/lib/settings';
import { localeOf, trimRange, wordAt, type Range } from '@/lib/text';
import { isComposing } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

const TYPE =
  'col-start-1 row-start-1 m-0 min-w-0 border-0 p-0 text-base leading-[1.7] break-words whitespace-pre-wrap';

export function TranslationText({ entry }: { entry: HistoryEntry }) {
  const app = useApp();
  const phrase = useAppState((s) => s.session.phrase);
  const settings = useAppState((s) => s.settings);
  const keys = useAppState((s) => s.keys);
  const judgeIssue = providerIssue(settings, keys, settings.judge);
  const [keyboardRange, setKeyboardRange] = useState<Range | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);
  const text = entry.translation;

  const open = (range: Range | null) => {
    setKeyboardRange(null);
    if (range) app.openPhrase(range, !judgeIssue);
  };

  const selected = (element: HTMLTextAreaElement) =>
    trimRange(text, element.selectionStart, element.selectionEnd);

  const atCaret = (element: HTMLTextAreaElement) =>
    element.selectionStart === element.selectionEnd
      ? wordAt(text, element.selectionStart, entry.targetLang)
      : selected(element);

  const onPointerDown = (event: PointerEvent<HTMLTextAreaElement>) => {
    if (event.button !== 0) return;
    const element = event.currentTarget;
    setKeyboardRange(null);
    window.addEventListener(
      'pointerup',
      (up) => {
        const { clientX, clientY } = up;
        setTimeout(() => {
          const { selectionStart, selectionEnd } = element;
          if (selectionStart !== selectionEnd) {
            open(selected(element));
          } else if (up.target === element) {
            const index = backdrop.current
              ? characterAt(backdrop.current, selectionStart, clientX, clientY)
              : selectionStart;
            open(wordAt(text, index, entry.targetLang));
          }
        });
      },
      { once: true },
    );
  };

  return (
    <Popover
      open={phrase !== null}
      onOpenChange={(next) => {
        if (!next) app.closePhrase();
      }}
    >
      <div className="grid" lang={localeOf(entry.targetLang)}>
        <div
          ref={backdrop}
          aria-hidden="true"
          className={`${TYPE} pointer-events-none text-transparent`}
        >
          {phrase ? (
            <>
              {text.slice(0, phrase.start)}
              <PopoverAnchor asChild>
                <mark className="bg-mark rounded-sm text-transparent">
                  {text.slice(phrase.start, phrase.end)}
                </mark>
              </PopoverAnchor>
              {text.slice(phrase.end)}
            </>
          ) : (
            text
          )}
          {'\u200b'}
        </div>
        <textarea
          ref={textarea}
          readOnly
          rows={1}
          aria-label="訳文"
          dir="auto"
          spellCheck={false}
          value={text}
          className={`${TYPE} focus-visible:ring-ring h-full w-full resize-none overflow-hidden bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-offset-4 focus-visible:ring-offset-background`}
          onPointerDown={onPointerDown}
          onKeyUp={(event) => {
            const element = event.currentTarget;
            if (
              event.key.startsWith('Arrow') ||
              event.key === 'Home' ||
              event.key === 'End'
            ) {
              setKeyboardRange(selected(element));
            }
          }}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              event.ctrlKey ||
              event.metaKey ||
              isComposing(event.nativeEvent)
            ) {
              return;
            }
            event.preventDefault();
            open(atCaret(event.currentTarget));
          }}
        />
      </div>
      {keyboardRange && !phrase && (
        <Button
          variant="outline"
          className="mt-2"
          onClick={() => open(keyboardRange)}
        >
          別の訳を探す
        </Button>
      )}
      {phrase && (
        <PhrasePopover
          key={phrase.entryId}
          phrase={phrase}
          entry={entry}
          judgeIssue={judgeIssue}
          onClosed={() => textarea.current?.focus()}
        />
      )}
    </Popover>
  );
}
