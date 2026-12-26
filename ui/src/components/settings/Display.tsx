import { RadioGroup } from 'radix-ui';

import type { Theme } from '@/backend/types';
import { useApp, useAppState } from '@/state/context';

const THEMES: [Theme, string][] = [
  ['system', 'システム'],
  ['light', 'ライト'],
  ['dark', 'ダーク'],
];

export function Display() {
  const app = useApp();
  const theme = useAppState((s) => s.settings.theme);
  return (
    <RadioGroup.Root
      aria-label="テーマ"
      value={theme}
      onValueChange={(value) =>
        void app.updateSettings({ theme: value as Theme })
      }
      className="flex flex-col gap-2"
    >
      {THEMES.map(([value, label]) => (
        <label key={value} className="flex cursor-pointer items-center gap-2">
          <RadioGroup.Item
            value={value}
            className="border-input data-[state=checked]:border-primary grid size-4 place-items-center rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RadioGroup.Indicator className="bg-primary size-2 rounded-full" />
          </RadioGroup.Item>
          {label}
        </label>
      ))}
    </RadioGroup.Root>
  );
}
