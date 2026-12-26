import { describe, expect, it } from 'vitest';

import type { Settings } from '@/backend/types';
import { deferred, setup, tick } from '@/test/fake';

describe('state consistency', () => {
  it('keeps a later setting when an earlier save fails', async () => {
    let attempts = 0;
    const { app, of } = await setup({
      save_settings: ({ settings }: { settings: Settings }) => {
        attempts += 1;
        if (attempts === 1) throw '保存できませんでした。';
        return settings;
      },
    });
    const { passes } = app.store.get().settings;
    const first = app.updateSettings({ passes: passes + 1 });
    const second = app.updateSettings({ theme: 'dark' });
    await Promise.all([first, second]);
    expect(app.store.get().settings).toMatchObject({ passes, theme: 'dark' });
    expect(of('save_settings')[1].args).toMatchObject({
      settings: { passes, theme: 'dark' },
    });
    expect(app.store.get().settingsError).toBe('保存できませんでした。');
  });

  it('keeps provider edits made while saving', async () => {
    const gate = deferred<void>();
    const { app } = await setup({
      save_settings: async ({ settings }: { settings: Settings }) => {
        await gate.promise;
        return settings;
      },
    });
    app.editProvider('openai', {
      values: { ...app.store.get().settings.openai, model: 'first' },
    });
    const saving = app.saveProvider('openai');
    await tick();
    app.editProvider('openai', { key: 'typed-later' });
    gate.resolve();
    await saving;
    expect(app.store.get().drafts.openai?.key).toBe('typed-later');
  });

  it('drops the oldest history entry at the same limit as the core', async () => {
    const { app, pending } = await setup();
    const [sample] = app.store.get().history;
    app.store.set({
      history: Array.from({ length: 500 }, (_, index) => ({
        ...sample,
        id: `old-${index}`,
      })),
    });
    app.setText('x');
    void app.translate();
    await tick();
    pending[0].resolve({ ...sample, id: 'new' });
    await tick();
    const { history } = app.store.get();
    expect(history).toHaveLength(500);
    expect(history[0].id).toBe('new');
    expect(history.at(-1)?.id).toBe('old-498');
  });
});
