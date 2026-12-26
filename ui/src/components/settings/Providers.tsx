import { Tabs } from 'radix-ui';

import { ProviderForm } from '@/components/settings/ProviderForm';
import type { ProviderId } from '@/backend/types';
import { PROVIDER_NAMES } from '@/lib/settings';
import { useApp, useAppState } from '@/state/context';

const IDS: ProviderId[] = ['plamo', 'openai', 'anthropic'];

export function Providers() {
  const app = useApp();
  const tab = useAppState((s) => s.providerTab);
  return (
    <Tabs.Root
      value={tab}
      onValueChange={(value) => app.setProviderTab(value as ProviderId)}
      className="flex flex-col gap-4"
    >
      <Tabs.List aria-label="プロバイダー" className="flex flex-wrap border-b">
        {IDS.map((id) => (
          <Tabs.Trigger
            key={id}
            value={id}
            className="text-muted-foreground data-[state=active]:text-foreground data-[state=active]:border-primary -mb-px h-8 cursor-pointer border-b-2 border-transparent px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            {PROVIDER_NAMES[id]}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {IDS.map((id) => (
        <Tabs.Content key={id} value={id} tabIndex={-1}>
          <ProviderForm provider={id} />
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
