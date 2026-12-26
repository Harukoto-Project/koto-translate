import { X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import { useEffect } from 'react';

import { GlossaryView } from '@/components/GlossaryView';
import { SettingsView } from '@/components/SettingsView';
import { Sidebar } from '@/components/Sidebar';
import { TranslateView } from '@/components/TranslateView';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTitle } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useMedia } from '@/hooks/useMedia';
import { useTheme } from '@/hooks/useTheme';
import { isComposing } from '@/lib/utils';
import type { App as Controller } from '@/state/app';
import { AppContext, useApp, useAppState } from '@/state/context';

function Shell() {
  const app = useApp();
  const ready = useAppState((s) => s.ready);
  const fatal = useAppState((s) => s.fatal);
  const view = useAppState((s) => s.view);
  const theme = useAppState((s) => s.settings.theme);
  const menuOpen = useAppState((s) => s.menuOpen);
  const collapsed = useAppState((s) => s.prefs.sidebarCollapsed);
  const warnings = useAppState((s) => s.warnings);
  const wide = useMedia('(min-width: 860px)');
  useTheme(theme);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isComposing(event) || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === 'n' && !event.shiftKey) {
        event.preventDefault();
        app.newTranslation();
        requestAnimationFrame(() =>
          document.getElementById('source-text')?.focus(),
        );
      } else if (
        event.key === 'Enter' &&
        app.store.get().view === 'translate' &&
        !app.store.get().session.running &&
        !document.querySelector('[role="dialog"]')
      ) {
        event.preventDefault();
        void app.translate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [app]);

  if (!ready) return null;
  if (fatal) {
    return (
      <p role="alert" className="text-danger p-4">
        {fatal}
      </p>
    );
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      {wide && !collapsed && (
        <aside className="bg-sidebar w-60 shrink-0 border-r">
          <Sidebar />
        </aside>
      )}
      {!wide && (
        <Dialog open={menuOpen} onOpenChange={(open) => app.setMenu(open)}>
          <Primitive.Portal>
            <Primitive.Overlay className="fixed inset-0 z-40 bg-black/45" />
            <Primitive.Content
              aria-describedby={undefined}
              tabIndex={-1}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                (event.currentTarget as HTMLElement).focus();
              }}
              className="bg-sidebar fixed inset-y-0 left-0 z-50 w-60 border-r outline-none"
            >
              <DialogTitle className="sr-only">メニュー</DialogTitle>
              <Sidebar />
            </Primitive.Content>
          </Primitive.Portal>
        </Dialog>
      )}
      <main className="flex min-w-0 flex-1 flex-col">
        {warnings.length > 0 && (
          <div
            role="alert"
            className="text-warning flex items-start gap-2 border-b px-4 py-2"
          >
            <div className="min-w-0 flex-1 break-words">
              {warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="閉じる"
              onClick={() => app.dismissWarnings()}
            >
              <X strokeWidth={1.5} />
            </Button>
          </div>
        )}
        {view === 'translate' && <TranslateView />}
        {view === 'glossary' && <GlossaryView />}
        {view === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}

export function App({ app }: { app: Controller }) {
  return (
    <AppContext.Provider value={app}>
      <TooltipProvider delayDuration={300}>
        <Shell />
      </TooltipProvider>
    </AppContext.Provider>
  );
}
