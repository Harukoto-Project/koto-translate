import { BookText, PanelLeftClose, Plus, Settings, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tip } from '@/components/ui/tooltip';
import { useMedia } from '@/hooks/useMedia';
import { firstLine, groupHistory } from '@/lib/history';
import { cn } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

const ROW =
  'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring';

export function Sidebar() {
  const app = useApp();
  const view = useAppState((s) => s.view);
  const history = useAppState((s) => s.history);
  const currentId = useAppState((s) => s.session.entry?.id);
  const available = useAppState((s) => s.update.result?.status === 'available');
  const [query, setQuery] = useState('');
  const wide = useMedia('(min-width: 860px)');
  const groups = groupHistory(history, query);

  return (
    <nav aria-label="メイン" className="flex h-full min-h-0 flex-col">
      <div className="flex flex-col gap-2 p-2">
        <div className="flex gap-1">
          <Tip label="Ctrl+N">
            <button
              type="button"
              className={cn(ROW, 'min-w-0 flex-1')}
              onClick={() => app.newTranslation()}
            >
              <Plus className="size-4" strokeWidth={1.5} />
              新しい翻訳
            </button>
          </Tip>
          {wide && (
            <Tip label="サイドバーを閉じる">
              <Button
                variant="ghost"
                size="icon"
                aria-label="サイドバーを閉じる"
                onClick={() => app.setPrefs({ sidebarCollapsed: true })}
              >
                <PanelLeftClose strokeWidth={1.5} />
              </Button>
            </Tip>
          )}
        </div>
        <Input
          type="search"
          aria-label="履歴を検索"
          placeholder="履歴を検索"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {groups.map((group) => (
          <section key={group.label} aria-label={group.label} className="pb-2">
            <h2 className="text-muted-foreground px-2 py-1 text-xs">
              {group.label}
            </h2>
            <ul>
              {group.entries.map((entry) => (
                <li key={entry.id} className="group relative">
                  <button
                    type="button"
                    aria-current={
                      view === 'translate' && currentId === entry.id
                        ? 'true'
                        : undefined
                    }
                    className="hover:bg-muted aria-[current=true]:bg-selected block w-full rounded-md py-1.5 pr-8 pl-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => app.openEntry(entry)}
                  >
                    <span className="block truncate text-[13px]">
                      {firstLine(entry.sourceText)}
                    </span>
                    <span className="text-muted-foreground block truncate text-xs">
                      {firstLine(entry.translation)}
                    </span>
                  </button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`履歴を削除: ${firstLine(entry.sourceText)}`}
                    className="absolute top-2 right-1 size-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                    onClick={() => void app.deleteEntry(entry.id)}
                  >
                    <Trash2 strokeWidth={1.5} />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {query && groups.length === 0 && (
          <p className="text-muted-foreground px-2 py-1">
            一致する履歴はありません。
          </p>
        )}
      </div>
      <div className="flex flex-col gap-0.5 border-t p-2">
        {available && (
          <button
            type="button"
            className={ROW}
            onClick={() => app.navigate('settings', 'about')}
          >
            更新があります
          </button>
        )}
        <button
          type="button"
          aria-current={view === 'glossary' ? 'page' : undefined}
          className={cn(ROW, 'aria-[current=page]:bg-selected')}
          onClick={() => app.navigate('glossary')}
        >
          <BookText className="size-4" strokeWidth={1.5} />
          用語集
        </button>
        <button
          type="button"
          aria-current={view === 'settings' ? 'page' : undefined}
          className={cn(ROW, 'aria-[current=page]:bg-selected')}
          onClick={() => app.navigate('settings')}
        >
          <Settings className="size-4" strokeWidth={1.5} />
          設定
        </button>
      </div>
    </nav>
  );
}
