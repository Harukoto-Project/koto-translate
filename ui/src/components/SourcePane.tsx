import { useEffect } from 'react';

import { ErrorText } from '@/components/ErrorText';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tip } from '@/components/ui/tooltip';
import { localeOf } from '@/lib/text';
import { useApp, useAppState } from '@/state/context';

export function SourcePane() {
  const app = useApp();
  const text = useAppState((s) => s.session.text);
  const context = useAppState((s) => s.session.context);
  const preview = useAppState((s) => s.session.preview);
  const running = useAppState((s) => s.session.running !== null);
  const error = useAppState((s) => s.session.error);
  const selection = useAppState((s) => s.selection);

  useEffect(() => {
    const timer = setTimeout(() => void app.preview(), 150);
    return () => clearTimeout(timer);
  }, [app, text, selection.source, selection.target]);

  return (
    <section
      aria-label="原文"
      className="flex shrink-0 flex-col wide:min-h-0 wide:flex-1 wide:basis-0"
    >
      <textarea
        id="source-text"
        aria-label="原文"
        dir="auto"
        lang={preview?.sourceLang ? localeOf(preview.sourceLang) : undefined}
        value={text}
        placeholder="翻訳する文章を入力"
        spellCheck={false}
        className="h-44 w-full resize-none bg-transparent p-4 text-base leading-[1.7] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset wide:h-auto wide:min-h-0 wide:flex-1"
        onChange={(event) => app.setText(event.target.value)}
      />
      <div className="flex flex-col gap-2 px-4 pt-2 pb-4">
        <Input
          aria-label="文脈"
          placeholder="文脈（例: 仕事のメール）"
          value={context}
          onChange={(event) => app.setContext(event.target.value)}
        />
        {preview && preview.hints.length > 0 && (
          <p className="text-muted-foreground text-[13px] break-words">
            ヒント: {preview.hints.join('、')}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Tip label="Ctrl+Enter">
            {running ? (
              <Button
                variant="outline"
                className="w-24"
                onClick={() => app.cancel()}
              >
                中止
              </Button>
            ) : (
              <Button
                className="w-24"
                disabled={!text.trim()}
                onClick={() => void app.translate()}
              >
                翻訳
              </Button>
            )}
          </Tip>
          {error && <ErrorText message={error} />}
        </div>
      </div>
    </section>
  );
}
