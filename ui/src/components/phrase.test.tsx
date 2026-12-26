import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { App } from '@/App';
import type { Alternatives } from '@/backend/types';
import { deferred, setup, tick } from '@/test/fake';

const TEXT = 'push 👍\npush it';
const REPLY: Alternatives = {
  sourceTerm: 'ずらして',
  alternatives: [
    { text: 'move', meaning: '動かす', nuance: '平易' },
    { text: 'delay', meaning: '遅らせる', nuance: '遅れ' },
  ],
};

async function open(overrides: Parameters<typeof setup>[0] = {}) {
  const context = await setup({ alternatives: () => REPLY, ...overrides });
  const entry = { ...context.app.store.get().history[0], translation: TEXT };
  context.app.openEntry(entry);
  render(<App app={context.app} />);
  const textarea = screen.getByRole<HTMLTextAreaElement>('textbox', {
    name: '訳文',
  });
  const select = async (start: number, end: number) => {
    await act(async () => {
      textarea.setSelectionRange(start, end);
      fireEvent.keyDown(textarea, { key: 'Enter' });
      await tick();
    });
  };
  return { ...context, textarea, select };
}

describe('phrase popover', () => {
  it('replaces the selected occurrence with the keyboard', async () => {
    const { app, select, of } = await open();
    await select(7, 13);
    expect(of('alternatives')[0].args).toMatchObject({
      request: { phrase: 'push', start: 8 },
    });
    const user = userEvent.setup();
    screen.getByRole('listbox').focus();
    await user.keyboard('{ArrowDown}{Enter}');
    expect(app.store.get().session.entry?.translation).toBe(
      'push 👍\ndelay it',
    );
    expect(screen.getByLabelText('原文の語句')).toHaveProperty(
      'value',
      'ずらして',
    );
    expect(screen.getByLabelText('訳語')).toHaveProperty('value', 'delay');
    app.undo();
    await act(tick);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(app.store.get().session.entry?.translation).toBe(TEXT);
  });

  it('learns a term and confirms in place', async () => {
    const { select, of } = await open();
    await select(0, 4);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: '訳語を学習' }));
    await user.type(screen.getByLabelText('メモ'), '社内向け');
    await user.click(
      screen.getByRole('button', {
        name: 'この訳語を学習する（用語集に保存）',
      }),
    );
    expect(await screen.findByText('用語集に保存しました。')).toBeTruthy();
    expect(of('glossary_save')[0].args).toEqual({
      entry: {
        sourceTerm: 'ずらして',
        targetTerm: 'push',
        sourceLang: 'ja',
        targetLang: 'en',
        note: '社内向け',
      },
    });
  });

  it('smooths after replacing and keeps one step of undo', async () => {
    const { app, select } = await open({
      smooth: () => ({ text: 'Please move it', truncated: false }),
    });
    app.setPrefs({ smooth: true });
    await select(8, 12);
    await act(async () => {
      await app.choose('move');
    });
    expect(app.store.get().session).toMatchObject({
      undo: TEXT,
      entry: { translation: 'Please move it' },
      phrase: { start: 7, end: 11, smoothing: false },
    });
  });

  it('ignores a response for an earlier selection', async () => {
    const first = deferred<Alternatives>();
    let count = 0;
    const { app, select } = await open({
      alternatives: () => (count++ === 0 ? first.promise : REPLY),
    });
    await select(0, 4);
    await select(13, 15);
    await act(async () => {
      first.resolve({ sourceTerm: 'stale', alternatives: [] });
      await tick();
    });
    expect(app.store.get().session.phrase).toMatchObject({
      text: 'it',
      sourceTerm: 'ずらして',
    });
  });

  it('offers retry after a failure', async () => {
    let count = 0;
    const { select } = await open({
      alternatives: () => {
        if (count++ === 0) throw '応答がありません。';
        return REPLY;
      },
    });
    await select(0, 4);
    await userEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(await screen.findByRole('listbox')).toBeTruthy();
  });

  it('keeps learning available without a judge', async () => {
    const { app, select, of } = await open();
    await act(() => app.updateSettings({ judge: 'anthropic' }));
    await select(0, 4);
    expect(of('alternatives')).toHaveLength(0);
    expect(screen.getByText(/Anthropic の API キー/)).toBeTruthy();
    expect(screen.getByLabelText('訳語')).toHaveProperty('value', 'push');
  });
});
