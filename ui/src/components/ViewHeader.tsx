import { PanelLeft } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useMedia } from '@/hooks/useMedia';
import { cn } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

export function ViewHeader({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const app = useApp();
  const wide = useMedia('(min-width: 860px)');
  const collapsed = useAppState((s) => s.prefs.sidebarCollapsed);
  return (
    <header className="flex shrink-0 items-start gap-2 border-b px-3 py-2">
      {(!wide || collapsed) && (
        <Button
          variant="ghost"
          size="icon"
          aria-label="サイドバーを開く"
          onClick={() =>
            wide ? app.setPrefs({ sidebarCollapsed: false }) : app.setMenu(true)
          }
        >
          <PanelLeft strokeWidth={1.5} />
        </Button>
      )}
      <div
        className={cn(
          'flex min-h-8 min-w-0 flex-1 flex-wrap items-center gap-2',
          className,
        )}
      >
        {children}
      </div>
    </header>
  );
}
