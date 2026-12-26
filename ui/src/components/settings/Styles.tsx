import { Pencil, Trash2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input, Textarea } from '@/components/ui/input';
import { useApp, useAppState } from '@/state/context';

export function Styles() {
  const app = useApp();
  const styles = useAppState((s) => s.settings.customStyles);
  const draft = useAppState((s) => s.styleDraft);

  return (
    <>
      {styles.length === 0 && !draft && <p>追加したスタイルはありません。</p>}
      {styles.length > 0 && (
        <ul className="flex flex-col gap-1">
          {styles.map((style) => (
            <li key={style.id} className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <p className="truncate">{style.name}</p>
                <p className="text-muted-foreground truncate text-xs">
                  {style.instruction}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${style.name}を編集`}
                onClick={() => app.editStyle(style)}
              >
                <Pencil strokeWidth={1.5} />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${style.name}を削除`}
                onClick={() => void app.deleteStyle(style.id)}
              >
                <Trash2 strokeWidth={1.5} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {draft ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void app.saveStyle();
          }}
        >
          <Field label="名前">
            {(id) => (
              <Input
                id={id}
                value={draft.name}
                onChange={(event) =>
                  app.editStyle({ ...draft, name: event.target.value })
                }
              />
            )}
          </Field>
          <Field label="指示">
            {(id) => (
              <Textarea
                id={id}
                rows={4}
                value={draft.instruction}
                placeholder="例: 親しい同僚に話すような文体にしてください。"
                onChange={(event) =>
                  app.editStyle({ ...draft, instruction: event.target.value })
                }
              />
            )}
          </Field>
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={!draft.name.trim() || !draft.instruction.trim()}
            >
              保存
            </Button>
            <Button variant="ghost" onClick={() => app.editStyle(null)}>
              キャンセル
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => app.editStyle({ id: '', name: '', instruction: '' })}
        >
          スタイルを追加
        </Button>
      )}
    </>
  );
}
