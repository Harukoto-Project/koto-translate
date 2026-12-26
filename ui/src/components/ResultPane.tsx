import { useState } from 'react';

import { Comparison } from '@/components/Comparison';
import { ErrorText } from '@/components/ErrorText';
import { TranslationText } from '@/components/TranslationText';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import type { TranslateProgress } from '@/backend/types';
import { providerIssue } from '@/lib/settings';
import { localeOf } from '@/lib/text';
import { cn } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';
import type { RefineKind } from '@/state/types';

const REFINEMENTS: [RefineKind, string][] = [
  ['casual', 'もっとカジュアルに'],
  ['polite', 'もっと丁寧に'],
  ['shorter', '短く'],
];

function progressText(progress: TranslateProgress) {
  if (progress.stage === 'synthesizing') return '統合中';
  return progress.total > 1
    ? `翻訳中 ${progress.done}/${progress.total}`
    : '翻訳中';
}

function Actions() {
  const app = useApp();
  const busy = useAppState((s) => s.session.busy);
  const canUndo = useAppState((s) => s.session.undo !== null);
  const translation = useAppState((s) => s.session.entry?.translation ?? '');
  const settings = useAppState((s) => s.settings);
  const keys = useAppState((s) => s.keys);
  const judgeIssue = providerIssue(settings, keys, settings.judge);
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div className="-ml-1.5 flex flex-wrap items-center [&>button]:px-1.5 [&>button]:text-[13px]">
      <Button
        variant="ghost"
        onClick={() => {
          void navigator.clipboard
            .writeText(translation)
            .then(() => setCopied(translation))
            .catch(() => app.reportActionError('コピーできませんでした。'));
        }}
      >
        {copied === translation ? 'コピーしました' : 'コピー'}
      </Button>
      {REFINEMENTS.map(([kind, label]) => (
        <Tip key={kind} label={judgeIssue}>
          <Button
            variant="ghost"
            aria-disabled={judgeIssue ? true : undefined}
            disabled={!judgeIssue && busy !== null}
            onClick={() => {
              if (!judgeIssue) void app.refine(kind);
            }}
          >
            {label}
          </Button>
        </Tip>
      ))}
      <Button
        variant="ghost"
        disabled={busy !== null}
        onClick={() => void app.backTranslate()}
      >
        戻し訳
      </Button>
      {canUndo && (
        <Button
          variant="ghost"
          disabled={busy !== null}
          onClick={() => app.undo()}
        >
          元に戻す
        </Button>
      )}
    </div>
  );
}

export function ResultPane() {
  const app = useApp();
  const entry = useAppState((s) => s.session.entry);
  const running = useAppState((s) => s.session.running);
  const busy = useAppState((s) => s.session.busy);
  const actionError = useAppState((s) => s.session.actionError);
  const truncated = useAppState((s) => s.session.truncated);
  const settings = useAppState((s) => s.settings);
  const keys = useAppState((s) => s.keys);
  const unconfigured = providerIssue(settings, keys, settings.translator);

  return (
    <section
      aria-label="訳文"
      className="flex min-h-64 shrink-0 flex-col gap-3 border-t p-4 wide:min-h-0 wide:flex-1 wide:basis-0 wide:overflow-y-auto wide:border-t-0 wide:border-l"
    >
      {!entry && !running && unconfigured && (
        <div className="flex flex-col items-start gap-3">
          <p>翻訳に使うプロバイダーがまだ設定されていません。</p>
          <Button
            variant="outline"
            onClick={() => app.navigate('settings', 'providers')}
          >
            設定を開く
          </Button>
        </div>
      )}
      {entry && (
        <div className={cn(running && 'text-muted-foreground')}>
          <TranslationText entry={entry} />
        </div>
      )}
      {(running || entry) && (
        <div className="min-h-8">
          {running ? (
            <p
              role="status"
              className="text-muted-foreground flex h-8 items-center tabular-nums"
            >
              {progressText(running.progress)}
            </p>
          ) : (
            <Actions />
          )}
        </div>
      )}
      <p role="status" className="sr-only">
        {running ? progressText(running.progress) : busy ? '処理中' : ''}
      </p>
      {entry && !running && (
        <>
          {busy && (
            <p className="text-muted-foreground">
              {busy === 'back' ? '戻し訳を作成中' : '書き直し中'}
            </p>
          )}
          {actionError && <ErrorText message={actionError} />}
          {entry.warnings.map((warning) => (
            <p key={warning} className="text-warning break-words">
              {warning}
            </p>
          ))}
          {truncated && (
            <p className="text-warning">出力が途中で切れています。</p>
          )}
          {entry.backTranslation && (
            <div className="flex flex-col gap-1 pt-2">
              <h2 className="font-semibold">戻し訳</h2>
              <p
                dir="auto"
                lang={entry.sourceLang ? localeOf(entry.sourceLang) : undefined}
                className="text-base leading-[1.7] break-words whitespace-pre-wrap select-text"
              >
                {entry.backTranslation}
              </p>
            </div>
          )}
          <Comparison entry={entry} />
        </>
      )}
    </section>
  );
}
