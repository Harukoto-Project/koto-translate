import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { GlossaryDialog } from '@/components/GlossaryDialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tip } from '@/components/ui/tooltip';
import { ViewHeader } from '@/components/ViewHeader';
import type { GlossaryEntry } from '@/backend/types';
import { errorMessage } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

const pairOf = (entry: GlossaryEntry) =>
  `${entry.sourceLang}>${entry.targetLang}`;

export function GlossaryView() {
  const app = useApp();
  const glossary = useAppState((s) => s.glossary);
  const languages = useAppState((s) => s.languages);
  const [query, setQuery] = useState('');
  const [pair, setPair] = useState('all');
  const [editing, setEditing] = useState<GlossaryEntry | 'new' | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const name = (code: string) =>
    languages.find((language) => language.code === code)?.name ?? code;
  const pairName = (value: string) => value.split('>').map(name).join(' → ');
  const pairs = [...new Set(glossary.map(pairOf))];
  const activePair = pairs.includes(pair) ? pair : 'all';
  const needle = query.trim().toLowerCase();
  const rows = glossary.filter(
    (entry) =>
      (activePair === 'all' || pairOf(entry) === activePair) &&
      [entry.sourceTerm, entry.targetTerm, entry.note].some((value) =>
        value.toLowerCase().includes(needle),
      ),
  );
  const run = (task: Promise<void>) => {
    setError(null);
    task.catch((failure) => setError(errorMessage(failure)));
  };

  return (
    <>
      <h1 className="sr-only">用語集</h1>
      <ViewHeader>
        <Input
          type="search"
          aria-label="用語を検索"
          placeholder="用語を検索"
          className="max-w-64 min-w-32 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Select value={activePair} onValueChange={setPair}>
          <SelectTrigger aria-label="言語の組み合わせ" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">すべての言語</SelectItem>
            {pairs.map((value) => (
              <SelectItem key={value} value={value}>
                {pairName(value)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {glossary.length > 0 && (
          <Button onClick={() => setEditing('new')}>用語を追加</Button>
        )}
      </ViewHeader>
      <div className="@container min-h-0 flex-1 overflow-y-auto p-4">
        {error && (
          <p role="alert" className="text-danger pb-2">
            {error}
          </p>
        )}
        {glossary.length === 0 ? (
          <div className="flex flex-col items-start gap-3">
            <p>用語はまだ登録されていません。</p>
            <Button onClick={() => setEditing('new')}>用語を追加</Button>
          </div>
        ) : rows.length === 0 ? (
          <p className="text-muted-foreground">一致する用語はありません。</p>
        ) : (
          <table className="w-full table-fixed border-collapse text-left">
            <thead className="text-muted-foreground text-xs">
              <tr className="h-8 border-b">
                <th className="w-12 font-normal">有効</th>
                <th className="pr-3 font-normal">原文</th>
                <th className="pr-3 font-normal">訳語</th>
                <th className="hidden w-40 pr-3 font-normal @2xl:table-cell">
                  言語
                </th>
                <th className="hidden pr-3 font-normal @xl:table-cell">メモ</th>
                <th className="w-18">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id} className="group hover:bg-muted h-10">
                  <td>
                    <Switch
                      aria-label={`${entry.sourceTerm}を有効にする`}
                      checked={entry.enabled}
                      onCheckedChange={(checked) =>
                        run(app.toggleGlossary(entry.id, checked))
                      }
                    />
                  </td>
                  {confirming === entry.id ? (
                    <td colSpan={5}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 truncate">
                          「{entry.sourceTerm}」を削除しますか。
                        </span>
                        <Button
                          variant="outline"
                          className="text-danger h-7"
                          autoFocus
                          onClick={() => {
                            setConfirming(null);
                            run(app.deleteGlossary(entry.id));
                          }}
                        >
                          削除する
                        </Button>
                        <Button
                          variant="ghost"
                          className="h-7"
                          onClick={() => setConfirming(null)}
                        >
                          やめる
                        </Button>
                      </div>
                    </td>
                  ) : (
                    <>
                      <td className="truncate pr-3" title={entry.sourceTerm}>
                        {entry.sourceTerm}
                      </td>
                      <td className="truncate pr-3" title={entry.targetTerm}>
                        {entry.targetTerm}
                      </td>
                      <td className="text-muted-foreground hidden truncate pr-3 @2xl:table-cell">
                        {pairName(pairOf(entry))}
                      </td>
                      <td
                        className="text-muted-foreground hidden truncate pr-3 @xl:table-cell"
                        title={entry.note}
                      >
                        {entry.note}
                      </td>
                      <td>
                        <div className="flex justify-end opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                          <Tip label="編集">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`${entry.sourceTerm}を編集`}
                              onClick={() => setEditing(entry)}
                            >
                              <Pencil strokeWidth={1.5} />
                            </Button>
                          </Tip>
                          <Tip label="削除">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`${entry.sourceTerm}を削除`}
                              onClick={() => setConfirming(entry.id)}
                            >
                              <Trash2 strokeWidth={1.5} />
                            </Button>
                          </Tip>
                        </div>
                      </td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && (
        <GlossaryDialog
          entry={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
