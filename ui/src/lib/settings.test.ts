import { describe, expect, it } from 'vitest';

import { setup } from '@/test/fake';

import { applyPreset, isDraftDirty, providerIssue } from './settings';

describe('provider drafts', () => {
  it('is dirty only when something differs or a key is typed', async () => {
    const { app } = await setup();
    const { settings } = app.store.get();
    const values = settings.openai;
    expect(isDraftDirty(settings, 'openai', undefined)).toBe(false);
    expect(isDraftDirty(settings, 'openai', { values, key: ' ' })).toBe(false);
    expect(isDraftDirty(settings, 'openai', { values, key: 'k' })).toBe(true);
    expect(
      isDraftDirty(settings, 'openai', {
        values: { ...values, model: 'other' },
        key: '',
      }),
    ).toBe(true);
  });

  it('fills preset values but keeps the address for custom', async () => {
    const { app } = await setup();
    const { presets, settings } = app.store.get();
    const ollama = applyPreset(settings.plamo, presets[1]);
    expect(ollama).toMatchObject({
      preset: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      optionMode: 'systemMessage',
    });
    expect(applyPreset(ollama, presets[4])).toEqual({
      ...ollama,
      preset: 'custom',
    });
  });

  it('names the missing setting', async () => {
    const { app } = await setup({}, 'state=unconfigured');
    const { settings, keys } = app.store.get();
    expect(providerIssue(settings, keys, 'plamo')).toContain('API キー');
    expect(providerIssue(settings, keys, 'openai')).toContain('モデル ID');
    const local = {
      ...settings,
      openai: { baseUrl: 'http://localhost:8080/v1', model: 'm' },
    };
    expect(providerIssue(local, keys, 'openai')).toBeNull();
  });

  it('keeps a draft until it is saved, then stores the key once', async () => {
    const { app, of } = await setup();
    app.editProvider('openai', {
      values: { ...app.store.get().settings.openai, model: 'next' },
    });
    app.editProvider('openai', { key: 'sk-typed' });
    app.navigate('translate');
    await app.updateSettings({ passes: 2 });
    expect(app.store.get().settings.openai.model).toBe('example-model');
    expect(of('save_settings')[0].args).toMatchObject({
      settings: { openai: { model: 'example-model' }, passes: 2 },
    });
    await app.saveProvider('openai');
    expect(app.store.get().settings.openai.model).toBe('next');
    expect(app.store.get().drafts.openai).toBeUndefined();
    expect(of('set_api_key')).toHaveLength(1);
  });

  it('tests the unsaved values', async () => {
    const { app, of } = await setup();
    app.editProvider('openai', {
      values: { baseUrl: 'http://x/v1', model: 'draft' },
      key: 'sk-draft',
    });
    await app.testConnection('openai');
    expect(of('test_connection')[0].args).toMatchObject({
      settings: { openai: { model: 'draft' } },
      key: 'sk-draft',
    });
  });

  it('reverts an immediate change that cannot be saved', async () => {
    const { app } = await setup({
      save_settings: () => {
        throw '保存できません。';
      },
    });
    await app.updateSettings({ theme: 'dark' });
    expect(app.store.get().settings.theme).toBe('system');
    expect(app.store.get().settingsError).toBe('保存できません。');
  });
});
