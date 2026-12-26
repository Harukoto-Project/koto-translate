import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '@/App';
import { setup, tick } from '@/test/fake';

async function running() {
  const context = await setup({}, 'state=empty');
  context.app.setText('こんにちは');
  void context.app.translate();
  await tick();
  return context;
}

describe('translate flow', () => {
  it('shows real progress and then the result', async () => {
    const { app, pending, of } = await setup({}, 'state=empty');
    render(<App app={app} />);
    const user = userEvent.setup();
    await user.type(
      screen.getByRole('textbox', { name: '原文' }),
      'こんにちは',
    );
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(screen.getByRole('button', { name: '中止' })).toBeTruthy();
    await act(async () => {
      pending[0].onProgress({ stage: 'translating', done: 2, total: 3 });
    });
    expect(screen.getAllByText('翻訳中 2/3').length).toBeGreaterThan(0);
    await act(async () => {
      pending[0].onProgress({ stage: 'synthesizing' });
    });
    expect(screen.getAllByText('統合中').length).toBeGreaterThan(0);
    const { history } = (await setup()).app.store.get();
    await act(async () => {
      pending[0].resolve(history[0]);
    });
    expect(screen.getByRole('textbox', { name: '訳文' })).toHaveProperty(
      'value',
      history[0].translation,
    );
    expect(of('cancel')).toHaveLength(0);
  });

  it('ignores shortcuts during IME composition', async () => {
    const { app, pending } = await setup();
    render(<App app={app} />);
    act(() => app.setText('a'));
    window.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        isComposing: true,
      }),
    );
    await tick();
    expect(pending).toHaveLength(0);
  });

  it('reports errors with a way to the settings', async () => {
    const { app, pending } = await running();
    render(<App app={app} />);
    await act(async () => {
      pending[0].reject('APIキーが正しくありません。');
    });
    expect(screen.getByRole('alert').textContent).toContain('設定を開く');
    expect(app.store.get().session.running).toBeNull();
  });

  it('never applies a result to another history entry', async () => {
    const { app, pending, of } = await setup();
    const [first, second] = app.store.get().history;
    app.setText('x');
    void app.translate();
    await tick();
    app.openEntry(second);
    expect(of('cancel')).toHaveLength(1);
    pending[0].resolve({ ...first, id: 'late' });
    await tick();
    expect(app.store.get().session.entry?.id).toBe(second.id);
    expect(app.store.get().history[0].id).toBe('late');
  });

  it('keeps only the newest of two translations', async () => {
    const { app, pending } = await running();
    void app.translate();
    await tick();
    const { history } = (await setup()).app.store.get();
    pending[1].resolve({ ...history[0], id: 'new' });
    await tick();
    pending[0].resolve({ ...history[0], id: 'old' });
    await tick();
    expect(app.store.get().session.entry?.id).toBe('new');
  });

  it('cancels without showing the rejection', async () => {
    const { app, pending, of } = await running();
    app.cancel();
    pending[0].reject('キャンセルしました。');
    await tick();
    expect(of('cancel')[0].args).toEqual({ requestId: pending[0].requestId });
    expect(app.store.get().session.error).toBeNull();
  });

  it('restores hints and context from history and supports undo', async () => {
    const { app, of } = await setup();
    app.openEntry(app.store.get().history[0]);
    const { session, selection } = app.store.get();
    expect(session.text.startsWith('@（仕事のメール）\n')).toBe(true);
    expect(selection).toMatchObject({ target: 'en', style: 'business' });
    const original = session.entry!.translation;
    app.useCandidate('replaced');
    expect(app.store.get().session.undo).toBe(original);
    app.undo();
    await tick();
    expect(app.store.get().session.entry?.translation).toBe(original);
    expect(of('history_update')).toHaveLength(2);
  });

  it('drops a refine result once the translation has changed', async () => {
    const { app } = await setup();
    app.openEntry(app.store.get().history[0]);
    const task = app.refine('casual');
    app.useCandidate('mine');
    await task;
    expect(app.store.get().session.entry?.translation).toBe('mine');
  });

  it('clears the back-translation when the translation changes', async () => {
    const { app } = await setup({}, 'state=back');
    app.openEntry(app.store.get().history[0]);
    expect(app.store.get().session.entry?.backTranslation).toBeTruthy();
    app.useCandidate('changed');
    expect(app.store.get().session.entry?.backTranslation).toBeNull();
  });

  it('shows the comparison and uses a candidate', async () => {
    const { app } = await setup({}, 'state=consensus');
    app.openEntry(app.store.get().history[0]);
    render(<App app={app} />);
    const user = userEvent.setup();
    expect(screen.getByText('3回中の訳に違いがあります')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /訳の比較/ }));
    await user.click(screen.getByRole('button', { name: 'この訳を使う' }));
    expect(app.store.get().session.entry?.translation).toContain('Regarding');
  });

  it('disables judge refinements when the judge is not configured', async () => {
    const { app, of } = await setup();
    app.openEntry(app.store.get().history[0]);
    await app.updateSettings({ judge: 'anthropic' });
    render(<App app={app} />);
    const button = screen.getByRole('button', { name: '短く' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(button);
    expect(of('refine')).toHaveLength(0);
  });

  it('offers settings on first run', async () => {
    const { app } = await setup({}, 'state=unconfigured');
    render(<App app={app} />);
    await userEvent.click(screen.getByRole('button', { name: '設定を開く' }));
    expect(app.store.get()).toMatchObject({
      view: 'settings',
      section: 'providers',
    });
  });
});
