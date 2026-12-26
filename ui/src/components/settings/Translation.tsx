import { SettingSwitch } from '@/components/settings/SettingSwitch';
import { Field } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tip } from '@/components/ui/tooltip';
import type { Judge, ProviderId } from '@/backend/types';
import { PROVIDER_NAMES, providerIssue } from '@/lib/settings';
import { useApp, useAppState } from '@/state/context';

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label}>
      {(id) => (
        <Select value={value} onValueChange={(next) => onChange(next as T)}>
          <SelectTrigger id={id} className="max-w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map(([option, name]) => (
              <SelectItem key={option} value={option}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

export function Translation() {
  const app = useApp();
  const settings = useAppState((s) => s.settings);
  const keys = useAppState((s) => s.keys);
  const issues = [
    providerIssue(settings, keys, settings.translator),
    providerIssue(settings, keys, settings.judge),
  ];

  return (
    <>
      <Choice<ProviderId>
        label="翻訳に使うプロバイダー"
        value={settings.translator}
        options={[
          ['plamo', PROVIDER_NAMES.plamo],
          ['openai', PROVIDER_NAMES.openai],
          ['anthropic', PROVIDER_NAMES.anthropic],
        ]}
        onChange={(translator) => void app.updateSettings({ translator })}
      />
      <Choice<Judge>
        label="判定・別訳に使う LLM"
        value={settings.judge}
        options={[
          ['openai', PROVIDER_NAMES.openai],
          ['anthropic', PROVIDER_NAMES.anthropic],
        ]}
        onChange={(judge) => void app.updateSettings({ judge })}
      />
      <Choice
        label="翻訳回数"
        value={String(settings.passes)}
        options={[1, 2, 3, 4, 5].map((n) => [String(n), `${n}回`])}
        onChange={(passes) =>
          void app.updateSettings({ passes: Number(passes) })
        }
      />
      <Tip label="訳がすべて同じ場合も、判定用の LLM でまとめ直します。">
        <div className="self-start">
          <SettingSwitch
            label="常に統合する"
            checked={settings.alwaysSynthesize}
            onChange={(alwaysSynthesize) =>
              void app.updateSettings({ alwaysSynthesize })
            }
          />
        </div>
      </Tip>
      {[...new Set(issues)].map(
        (issue) =>
          issue && (
            <p key={issue} className="text-warning">
              {issue}
            </p>
          ),
      )}
    </>
  );
}
