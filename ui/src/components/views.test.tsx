import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '@/App';
import { setup, tick } from '@/test/fake';

describe('glossary', () => {
  it('adds, edits, toggles, filters and deletes terms', async () => {
    const { app, of } = await setup({}, 'glossary=empty');
    app.navigate('glossary');
    render(<App app={app} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '用語を追加' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('原文'), 'cache');
    await user.type(within(dialog).getByLabelText('訳語'), 'キャッシュ');
    await user.click(within(dialog).getByRole('button', { name: '保存' }));
    expect(app.store.get().glossary).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'cacheを編集' }));
    await user.type(screen.getByLabelText('メモ'), '技術用語');
    await user.click(screen.getByRole('button', { name: '保存' }));
    expect(app.store.get().glossary[0].note).toBe('技術用語');

    await user.click(screen.getByRole('switch'));
    expect(of('glossary_toggle')[0].args).toMatchObject({ enabled: false });

    const search = screen.getByRole('searchbox', { name: '用語を検索' });
    await user.type(search, 'zzz');
    expect(screen.getByText('一致する用語はありません。')).toBeTruthy();
    await user.clear(search);

    await user.click(screen.getByRole('button', { name: 'cacheを削除' }));
    await user.click(screen.getByRole('button', { name: '削除する' }));
    expect(app.store.get().glossary).toHaveLength(0);
  });
});

describe('provider settings', () => {
  it('never renders a stored key and clears the typed one on save', async () => {
    const { app } = await setup();
    app.navigate('settings', 'providers');
    app.setProviderTab('openai');
    render(<App app={app} />);
    const user = userEvent.setup();
    const field = screen.getByLabelText('API キー');
    expect(field).toHaveProperty('type', 'password');
    expect(field).toHaveProperty('value', '');
    expect(screen.getByText('保存済み（OS の資格情報）')).toBeTruthy();
    const save = screen.getByRole('button', { name: '保存' });
    expect(save).toHaveProperty('disabled', true);
    await user.type(field, 'sk-very-secret');
    app.navigate('translate');
    app.navigate('settings');
    await act(tick);
    expect(screen.getByLabelText('API キー')).toHaveProperty(
      'value',
      'sk-very-secret',
    );
    await user.click(screen.getByRole('button', { name: '保存' }));
    expect(screen.getByLabelText('API キー')).toHaveProperty('value', '');
    expect(document.body.innerHTML).not.toContain('sk-very-secret');
    await user.click(screen.getByRole('button', { name: 'API キーを削除' }));
    expect(screen.queryByText(/保存済み/)).toBeNull();
  });
});

describe('updates', () => {
  async function about(params: string) {
    const context = await setup({}, params);
    context.app.navigate('settings', 'about');
    render(<App app={context.app} />);
    return context;
  }

  it('shows an available update and its progress', async () => {
    const { app, backend } = await about('update=available');
    expect(screen.getByRole('button', { name: '更新があります' })).toBeTruthy();
    expect(screen.getByText('build-a41f9c2')).toBeTruthy();
    let report!: Parameters<typeof backend.installUpdate>[1];
    let fail!: (error: unknown) => void;
    backend.installUpdate = (_, onProgress) => {
      report = onProgress;
      return new Promise((_, reject) => {
        fail = reject;
      });
    };
    await userEvent.click(
      screen.getByRole('button', { name: '更新してインストール' }),
    );
    act(() => report({ stage: 'downloading', received: 42, total: 100 }));
    expect(screen.getByText('ダウンロード中 42%')).toBeTruthy();
    act(() => report({ stage: 'verifying' }));
    expect(screen.getByText('検証中')).toBeTruthy();
    await act(async () => {
      fail('ダウンロードしたファイルが壊れています。');
      await tick();
    });
    expect(screen.getByRole('button', { name: '再試行' })).toBeTruthy();
    expect(app.store.get().update.progress).toBeNull();
  });

  it('does not check dev builds on start but still installs on request', async () => {
    const { of } = await about('update=dev');
    expect(of('check_update')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: '更新を確認' }));
    expect(
      await screen.findByText('開発ビルドのため自動では比較できません。'),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: '更新してインストール' }),
    ).toBeTruthy();
  });

  it('stays quiet when the start check fails', async () => {
    const { app } = await setup(
      {
        check_update: () => {
          throw 'offline';
        },
      },
      'update=available',
    );
    expect(app.store.get().update).toMatchObject({ error: null, result: null });
  });
});
