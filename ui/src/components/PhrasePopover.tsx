import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { PopoverContent } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { HistoryEntry } from '@/backend/types';
import { cn, errorMessage, isComposing, isConfigError } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';
import type { Phrase } from '@/state/types';

function LearnForm({ phrase, entry }: { phrase: Phrase; entry: HistoryEntry }) {
  const app = useApp();
  const languages = useAppState((s) => s.languages);
  const [sourceEdit, setSource] = useState<string | null>(null);
  const [target, setTarget] = useState(phrase.chosen ?? phrase.text);
  const [note, setNote] = useState('');
  const [sourceLang, setSourceLang] = useState(entry.sourceLang ?? '');
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const source = sourceEdit ?? phrase.sourceTerm;
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const dirty = () => setStatus('idle');

  return (
    <form
      ref={form}
      className="flex flex-col gap-2 border-t p-3"
      onSubmit={(event) => {
        event.preventDefault();
        setStatus('saving');
        setError(null);
        app
          .saveGlossary({
            sourceTerm: source,
            targetTerm: target,
            sourceLang,
            targetLang: entry.targetLang,
            note,
          })
          .then(() => setStatus('saved'))
          .catch((failure) => {
            setStatus('idle');
            setError(errorMessage(failure));
          });
      }}
    >
      {!entry.sourceLang && (
        <Field label="原文の言語">
          {(id) => (
            <Select value={sourceLang} onValueChange={setSourceLang}>
              <SelectTrigger id={id}>
                <SelectValue placeholder="選択" />
              </SelectTrigger>
              <SelectContent>
                {languages.map((language) => (
                  <SelectItem key={language.code} value={language.code}>
                    {language.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      <Field label="原文の語句">
        {(id) => (
          <Input
            id={id}
            value={source}
            onChange={(event) => {
              dirty();
              setSource(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label="訳語">
        {(id) => (
          <Input
            id={id}
            value={target}
            onChange={(event) => {
              dirty();
              setTarget(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label="メモ">
        {(id) => (
          <Input
            id={id}
            value={note}
            onChange={(event) => {
              dirty();
              setNote(event.target.value);
            }}
          />
        )}
      </Field>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="outline"
        className="h-auto min-h-8 py-1 whitespace-normal"
        disabled={
          status === 'saving' || !source.trim() || !target.trim() || !sourceLang
        }
      >
        この訳語を学習する（用語集に保存）
      </Button>
      <p role="status" className="text-success empty:hidden">
        {status === 'saved' ? '用語集に保存しました。' : ''}
      </p>
    </form>
  );
}

export function PhrasePopover({
  phrase,
  entry,
  judgeIssue,
  onClosed,
}: {
  phrase: Phrase;
  entry: HistoryEntry;
  judgeIssue: string | null;
  onClosed: () => void;
}) {
  const app = useApp();
  const smooth = useAppState((s) => s.prefs.smooth);
  const [active, setActive] = useState(0);
  const [learning, setLearning] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const escaped = useRef(false);
  const ready = phrase.status === 'ready';
  const count = phrase.alternatives.length;
  const showLearn = learning || phrase.chosen !== null || judgeIssue !== null;

  useEffect(() => {
    if (ready) list.current?.focus({ preventScroll: true });
  }, [ready, phrase.token]);

  return (
    <PopoverContent
      aria-label="別の訳"
      className="max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-1rem)] overflow-y-auto"
      onEscapeKeyDown={() => {
        escaped.current = true;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (escaped.current) onClosed();
      }}
    >
      <p className="max-h-20 overflow-y-auto border-b px-3 py-2 font-semibold break-words">
        {phrase.text}
      </p>
      {judgeIssue ? (
        <div className="flex flex-col items-start gap-2 p-3">
          <p>別の訳を出すには、{judgeIssue}</p>
          <Button
            variant="link"
            size="inline"
            onClick={() => app.navigate('settings', 'providers')}
          >
            設定を開く
          </Button>
        </div>
      ) : phrase.status === 'loading' ? (
        <div role="status" aria-label="読み込み中" className="p-1">
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="flex h-12 flex-col justify-center gap-2 px-2"
            >
              <div className="bg-muted h-3 w-2/5 animate-pulse rounded-sm" />
              <div className="bg-muted h-2.5 w-4/5 animate-pulse rounded-sm" />
            </div>
          ))}
        </div>
      ) : phrase.status === 'error' ? (
        <div className="flex flex-col items-start gap-2 p-3">
          <p role="alert" className="text-danger break-words">
            {phrase.error}
          </p>
          <div className="flex gap-3">
            <Button
              variant="outline"
              onClick={() => void app.loadAlternatives(true)}
            >
              再試行
            </Button>
            {isConfigError(phrase.error ?? '') && (
              <Button
                variant="link"
                size="inline"
                onClick={() => app.navigate('settings', 'providers')}
              >
                設定を開く
              </Button>
            )}
          </div>
        </div>
      ) : (
        <ul
          ref={list}
          role="listbox"
          tabIndex={0}
          aria-label="別の訳の候補"
          aria-activedescendant={count ? `alternative-${active}` : undefined}
          className="group p-1 outline-none"
          onKeyDown={(event) => {
            if (isComposing(event.nativeEvent)) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((active + step + count) % count);
            } else if (event.key === 'Enter' && !event.ctrlKey) {
              event.preventDefault();
              const chosen = phrase.alternatives[active];
              if (chosen) void app.choose(chosen.text);
            }
          }}
        >
          {phrase.alternatives.map((alternative, index) => (
            <li
              key={alternative.text}
              id={`alternative-${index}`}
              role="option"
              aria-selected={index === active}
              className={cn(
                'cursor-pointer rounded-md px-2 py-1.5 break-words',
                index === active && 'bg-muted',
                alternative.text === phrase.chosen && 'bg-selected',
              )}
              onPointerMove={() => setActive(index)}
              onClick={() => void app.choose(alternative.text)}
            >
              <span className="block text-sm">{alternative.text}</span>
              <span className="text-muted-foreground block text-xs">
                {alternative.meaning}
              </span>
              <span className="text-muted-foreground block text-xs">
                {alternative.nuance}
              </span>
            </li>
          ))}
        </ul>
      )}
      {!judgeIssue && (
        <div className="flex flex-col gap-2 px-3 py-2">
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox
              checked={smooth}
              onCheckedChange={(checked) =>
                app.setPrefs({ smooth: checked === true })
              }
            />
            前後も自然に整える
          </label>
          {phrase.smoothing && (
            <p role="status" className="text-muted-foreground">
              整えています
            </p>
          )}
          {phrase.smoothError && (
            <p role="alert" className="text-danger break-words">
              {phrase.smoothError}
            </p>
          )}
        </div>
      )}
      {showLearn ? (
        <LearnForm
          key={`${phrase.token}:${phrase.chosen ?? ''}`}
          phrase={phrase}
          entry={entry}
        />
      ) : (
        <div className="border-t px-3 py-2">
          <Button
            variant="link"
            size="inline"
            onClick={() => setLearning(true)}
          >
            訳語を学習
          </Button>
        </div>
      )}
    </PopoverContent>
  );
}
