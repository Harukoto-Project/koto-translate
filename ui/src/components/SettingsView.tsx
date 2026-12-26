import { About } from '@/components/settings/About';
import { Display } from '@/components/settings/Display';
import { Providers } from '@/components/settings/Providers';
import { Styles } from '@/components/settings/Styles';
import { Translation } from '@/components/settings/Translation';
import { ViewHeader } from '@/components/ViewHeader';
import { useApp, useAppState } from '@/state/context';
import type { Section } from '@/state/types';

const SECTIONS: [Section, string, () => React.ReactNode][] = [
  ['translation', '翻訳', Translation],
  ['providers', 'プロバイダー', Providers],
  ['styles', 'スタイル', Styles],
  ['display', '表示', Display],
  ['about', 'アプリについて', About],
];

export function SettingsView() {
  const app = useApp();
  const section = useAppState((s) => s.section);
  const error = useAppState((s) => s.settingsError);
  const [, title, Content] =
    SECTIONS.find(([id]) => id === section) ?? SECTIONS[0];

  return (
    <>
      <ViewHeader>
        <h1 className="text-base font-semibold">設定</h1>
      </ViewHeader>
      <div className="flex min-h-0 flex-1 flex-col wide:flex-row">
        <nav
          aria-label="設定の項目"
          className="flex shrink-0 flex-wrap gap-0.5 border-b p-2 wide:w-44 wide:flex-col wide:flex-nowrap wide:border-r wide:border-b-0"
        >
          {SECTIONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={section === id ? 'page' : undefined}
              className="hover:bg-muted aria-[current=page]:bg-selected h-8 rounded-md px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => app.navigate('settings', id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <section aria-label={title} className="flex max-w-lg flex-col gap-4">
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            <Content />
          </section>
        </div>
      </div>
    </>
  );
}
