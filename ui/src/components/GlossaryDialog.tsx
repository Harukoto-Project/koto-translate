import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { GlossaryEntry, GlossaryInput } from '@/backend/types';
import { errorMessage } from '@/lib/utils';
import { useApp, useAppState } from '@/state/context';

export function GlossaryDialog({
  entry,
  onClose,
}: {
  entry: GlossaryEntry | null;
  onClose: () => void;
}) {
  const app = useApp();
  const languages = useAppState((s) => s.languages);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [values, setValues] = useState<GlossaryInput>(
    entry ?? {
      sourceTerm: '',
      targetTerm: '',
      sourceLang: 'en',
      targetLang: 'ja',
      note: '',
    },
  );
  const set = (patch: Partial<GlossaryInput>) =>
    setValues({ ...values, ...patch });
  const title = entry ? '用語を編集' : '用語を追加';

  const text = (label: string, key: 'sourceTerm' | 'targetTerm' | 'note') => (
    <Field label={label}>
      {(id) => (
        <Input
          id={id}
          value={values[key]}
          onChange={(event) => set({ [key]: event.target.value })}
        />
      )}
    </Field>
  );
  const language = (label: string, key: 'sourceLang' | 'targetLang') => (
    <Field label={label}>
      {(id) => (
        <Select
          value={values[key]}
          onValueChange={(code) => set({ [key]: code })}
        >
          <SelectTrigger id={id}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {languages.map((item) => (
              <SelectItem key={item.code} value={item.code}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setSaving(true);
            setError(null);
            app
              .saveGlossary(values)
              .then(onClose)
              .catch((failure) => {
                setSaving(false);
                setError(errorMessage(failure));
              });
          }}
        >
          {text('原文', 'sourceTerm')}
          {text('訳語', 'targetTerm')}
          <div className="grid grid-cols-2 gap-3">
            {language('原文の言語', 'sourceLang')}
            {language('訳文の言語', 'targetLang')}
          </div>
          {text('メモ', 'note')}
          {error && (
            <p role="alert" className="text-danger">
              {error}
            </p>
          )}
          <div>
            <Button
              type="submit"
              disabled={
                saving || !values.sourceTerm.trim() || !values.targetTerm.trim()
              }
            >
              保存
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
