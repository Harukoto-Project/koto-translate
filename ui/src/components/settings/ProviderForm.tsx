import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type {
  ConnectionTest,
  OptionMode,
  Preset,
  ProviderId,
  Settings,
} from '@/backend/types';
import { accountFor, applyPreset, isDraftDirty } from '@/lib/settings';
import { errorMessage } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

type Test =
  | { status: 'running' }
  | { status: 'done'; result: ConnectionTest }
  | { status: 'failed'; message: string };

export function ProviderForm({ provider }: { provider: ProviderId }) {
  const app = useApp();
  const settings = useAppState((s) => s.settings);
  const draft = useAppState((s) => s.drafts[provider]);
  const keys = useAppState((s) => s.keys);
  const presets = useAppState((s) => s.presets);
  const [test, setTest] = useState<Test | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const values = (draft?.values ?? settings[provider]) as unknown as Record<
    string,
    string
  >;
  const key = draft?.key ?? '';
  const dirty = isDraftDirty(settings, provider, draft);
  const merged = { ...settings, [provider]: values } as Settings;
  const account = accountFor(merged, provider);
  const status = keys[account];
  const official = provider === 'plamo' && merged.plamo.preset === 'official';

  const change = (next: object) => {
    setTest(null);
    setError(null);
    app.editProvider(provider, {
      values: { ...values, ...next } as unknown as Settings[ProviderId],
    });
  };

  const input = (
    label: string,
    name: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label}>
      {(id) => (
        <Input
          id={id}
          spellCheck={false}
          autoComplete="off"
          value={values[name]}
          onChange={(event) => change({ [name]: event.target.value })}
          {...props}
        />
      )}
    </Field>
  );

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setSaving(true);
        setError(null);
        app
          .saveProvider(provider)
          .catch((failure) => setError(errorMessage(failure)))
          .finally(() => setSaving(false));
      }}
    >
      {provider === 'plamo' && (
        <Field label="接続先">
          {(id) => (
            <Select
              value={merged.plamo.preset}
              onValueChange={(preset: Preset) => {
                const info = presets.find((item) => item.preset === preset)!;
                change(applyPreset(merged.plamo, info));
              }}
            >
              <SelectTrigger id={id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {presets.map((item) => (
                  <SelectItem key={item.preset} value={item.preset}>
                    {item.preset === 'official' ? 'PFN 公式 API' : item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      {input('ベース URL', 'baseUrl', { disabled: official })}
      <Field label="API キー">
        {(id) => (
          <>
            <Input
              id={id}
              type="password"
              autoComplete="new-password"
              value={key}
              onChange={(event) => {
                setTest(null);
                app.editProvider(provider, { key: event.target.value });
              }}
            />
            {status.stored && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-muted-foreground text-[13px]">
                  保存済み（
                  {status.location === 'keyring'
                    ? 'OS の資格情報'
                    : 'ローカルファイル'}
                  ）
                </span>
                <Button
                  variant="link"
                  size="inline"
                  aria-label="API キーを削除"
                  onClick={() => {
                    setError(null);
                    app
                      .deleteKey(account)
                      .catch((failure) => setError(errorMessage(failure)));
                  }}
                >
                  削除
                </Button>
              </div>
            )}
          </>
        )}
      </Field>
      {input('モデル ID', 'model', {
        list: official ? 'plamo-models' : undefined,
      })}
      {official && (
        <datalist id="plamo-models">
          <option value="plamo-3.0-translate" />
          <option value="plamo-3.0-translate-trial" />
        </datalist>
      )}
      {provider === 'plamo' && !official && (
        <Field label="翻訳オプションの渡し方">
          {(id) => (
            <Select
              value={merged.plamo.optionMode}
              onValueChange={(optionMode: OptionMode) => change({ optionMode })}
            >
              <SelectTrigger id={id}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="chatTemplateKwargs">
                  chat_template_kwargs
                </SelectItem>
                <SelectItem value="systemMessage">system メッセージ</SelectItem>
              </SelectContent>
            </Select>
          )}
        </Field>
      )}
      {provider === 'anthropic' && input('anthropic-version', 'apiVersion')}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={!dirty || saving}>
          保存
        </Button>
        <Button
          variant="outline"
          disabled={test?.status === 'running'}
          onClick={() => {
            setTest({ status: 'running' });
            app
              .testConnection(provider)
              .then((result) => setTest({ status: 'done', result }))
              .catch((failure) =>
                setTest({ status: 'failed', message: errorMessage(failure) }),
              );
          }}
        >
          接続テスト
        </Button>
        <p role="status" className="min-w-0 break-words tabular-nums">
          {test?.status === 'running' && '接続中'}
          {test?.status === 'done' && (
            <span className="text-success">
              接続できました（{test.result.latencyMs} ms）
            </span>
          )}
          {test?.status === 'failed' && (
            <span className="text-danger">{test.message}</span>
          )}
        </p>
      </div>
      {dirty && (
        <p className="text-muted-foreground text-xs">
          未保存の変更があります。
        </p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
