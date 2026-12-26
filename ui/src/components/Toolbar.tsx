import { ArrowLeftRight } from 'lucide-react';

import { LanguagePicker } from '@/components/LanguagePicker';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tip } from '@/components/ui/tooltip';
import { ViewHeader } from '@/components/ViewHeader';
import type { StyleId } from '@/backend/types';
import { BUILT_IN_STYLES } from '@/lib/settings';
import { useApp, useAppState } from '@/state/context';

const ADD_STYLE = 'add-style';

export function Toolbar() {
  const app = useApp();
  const languages = useAppState((s) => s.languages);
  const selection = useAppState((s) => s.selection);
  const preview = useAppState((s) => s.session.preview);
  const entry = useAppState((s) => s.session.entry);
  const passes = useAppState((s) => s.settings.passes);
  const customStyles = useAppState((s) => s.settings.customStyles);
  const name = (code: string | null | undefined) =>
    languages.find((language) => language.code === code)?.name;

  const detected = name(preview?.detected);
  const source = selection.source === 'auto';
  const target = selection.target === 'auto';
  const resolvedTarget = name(preview?.targetLang);
  const canSwap =
    (!source || Boolean(preview?.sourceLang ?? entry?.sourceLang)) &&
    (!target || Boolean(preview?.targetLang ?? entry?.targetLang));

  return (
    <ViewHeader>
      <div className="flex min-w-0 flex-[1_1_17rem] items-center gap-1 wide:flex-[0_1_24rem]">
        <LanguagePicker
          label="原文の言語"
          className="flex-[3_1_0]"
          value={selection.source}
          display={source && detected ? `自動判定（${detected}）` : undefined}
          autoLabel="自動判定"
          languages={languages}
          onChange={(code) => app.select({ source: code })}
        />
        <Tip label="言語を入れ替える">
          <Button
            variant="ghost"
            size="icon"
            aria-label="言語を入れ替える"
            disabled={!canSwap}
            onClick={() => app.swap()}
          >
            <ArrowLeftRight strokeWidth={1.5} />
          </Button>
        </Tip>
        <LanguagePicker
          label="訳文の言語"
          className="flex-[2_1_0]"
          value={selection.target}
          display={
            target
              ? resolvedTarget
                ? `自動（${resolvedTarget}）`
                : '自動'
              : undefined
          }
          autoLabel="自動"
          languages={languages}
          onChange={(code) => app.select({ target: code })}
        />
      </div>
      <Select
        value={selection.style}
        onValueChange={(value) => {
          if (value === ADD_STYLE) {
            app.editStyle({ id: '', name: '', instruction: '' });
            app.navigate('settings', 'styles');
          } else {
            app.select({ style: value as StyleId });
          }
        }}
      >
        <SelectTrigger aria-label="文体" className="w-32">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {BUILT_IN_STYLES.map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
          {customStyles.map((style) => (
            <SelectItem key={style.id} value={`custom:${style.id}`}>
              {style.name}
            </SelectItem>
          ))}
          <SelectSeparator />
          <SelectItem value={ADD_STYLE}>スタイルを追加</SelectItem>
        </SelectContent>
      </Select>
      <Select
        value={String(passes)}
        onValueChange={(value) =>
          void app.updateSettings({ passes: Number(value) })
        }
      >
        <SelectTrigger aria-label="翻訳回数" className="w-20 tabular-nums">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {[1, 2, 3, 4, 5].map((count) => (
            <SelectItem key={count} value={String(count)}>
              {count}回
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </ViewHeader>
  );
}
