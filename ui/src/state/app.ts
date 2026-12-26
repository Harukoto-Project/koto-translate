import type {
  Alternatives,
  Backend,
  CustomStyle,
  GlossaryInput,
  HistoryEntry,
  HistoryUpdate,
  ProviderId,
  Settings,
  Subject,
  TargetSelection,
} from '@/backend/types';
import { DEFAULT_PREFS, loadPrefs, savePrefs, type Prefs } from '@/lib/prefs';
import { accountFor, type ProviderDraft } from '@/lib/settings';
import {
  nearestRange,
  normalizeNewlines,
  replaceRange,
  type Range,
} from '@/lib/text';
import { errorMessage, newId } from '@/lib/utils';

import { createStore } from './store';
import type {
  Phrase,
  RefineKind,
  Session,
  State,
  View,
  Section,
} from './types';

const HISTORY_LIMIT = 500;

const EMPTY_SESSION: Session = {
  text: '',
  context: '',
  preview: null,
  entry: null,
  undo: null,
  running: null,
  busy: null,
  error: null,
  actionError: null,
  truncated: false,
  phrase: null,
};

function initialState(): State {
  const stored = { stored: false, location: null };
  return {
    ready: false,
    fatal: null,
    view: 'translate',
    section: 'translation',
    providerTab: 'plamo',
    menuOpen: false,
    settings: {
      plamo: {
        preset: 'official',
        baseUrl: '',
        model: '',
        optionMode: 'chatTemplateKwargs',
      },
      openai: { baseUrl: '', model: '' },
      anthropic: { baseUrl: '', model: '', apiVersion: '' },
      translator: 'plamo',
      judge: 'openai',
      passes: 1,
      alwaysSynthesize: false,
      theme: 'system',
      customStyles: [],
      checkUpdatesOnStart: false,
    },
    keys: {
      'plamo:official': stored,
      'plamo:local': stored,
      openai: stored,
      anthropic: stored,
    },
    languages: [],
    presets: [],
    glossary: [],
    history: [],
    buildInfo: { version: '', commit: '', committedAt: '', isDev: false },
    warnings: [],
    settingsError: null,
    prefs: DEFAULT_PREFS,
    selection: DEFAULT_PREFS,
    session: EMPTY_SESSION,
    drafts: {},
    styleDraft: null,
    update: {
      checking: false,
      result: null,
      error: null,
      progress: null,
      installError: null,
    },
  };
}

function withHints(entry: HistoryEntry) {
  if (!entry.hints.length) return entry.sourceText;
  const hints = entry.hints.map((hint) => `@（${hint}）`).join(' ');
  return `${hints}\n${entry.sourceText}`;
}

function normalizeEntry(entry: HistoryEntry): HistoryEntry {
  return { ...entry, translation: normalizeNewlines(entry.translation) };
}

export function createApp(backend: Backend) {
  const prefs = loadPrefs();
  const store = createStore<State>({
    ...initialState(),
    prefs,
    selection: {
      source: prefs.source,
      target: prefs.target,
      style: prefs.style,
    },
  });
  const state = store.get;
  let historyWrites: Promise<unknown> = Promise.resolve();
  let settingsWrites: Promise<unknown> = Promise.resolve();
  let previewToken = 0;
  let phraseToken = 0;
  const alternativesCache = new Map<string, Promise<Alternatives>>();

  const session = (patch: Partial<Session>) =>
    store.set({ session: { ...state().session, ...patch } });

  function setPrefs(patch: Partial<Prefs>) {
    const next = { ...state().prefs, ...patch };
    savePrefs(next);
    store.set({ prefs: next });
  }

  function upsertHistory(entry: HistoryEntry) {
    const { history } = state();
    const exists = history.some((other) => other.id === entry.id);
    store.set({
      history: exists
        ? history.map((other) => (other.id === entry.id ? entry : other))
        : [entry, ...history].slice(0, HISTORY_LIMIT),
    });
  }

  function persist(id: string, update: HistoryUpdate) {
    historyWrites = historyWrites
      .then(() => backend.call('history_update', { id, update }))
      .catch((error) => session({ actionError: errorMessage(error) }));
    return historyWrites;
  }

  function cancel() {
    const { running } = state().session;
    if (!running) return;
    session({ running: null });
    void backend.call('cancel', { requestId: running.requestId });
  }

  function replaceSession(next: Session) {
    cancel();
    previewToken += 1;
    alternativesCache.clear();
    store.set({ session: next, view: 'translate', menuOpen: false });
  }

  function setTranslation(
    translation: string,
    options: { keepUndo?: boolean; phrase?: Phrase | null } = {},
  ) {
    const { entry, undo } = state().session;
    if (!entry || entry.translation === translation) return;
    const next = { ...entry, translation, backTranslation: null };
    session({
      entry: next,
      undo: options.keepUndo ? undo : entry.translation,
      phrase: options.phrase ?? null,
      actionError: null,
      truncated: false,
    });
    upsertHistory(next);
    void persist(entry.id, { translation });
  }

  function subject(): Subject & { translation: string } {
    const entry = state().session.entry!;
    const custom = state().settings.customStyles;
    const missing =
      entry.style.startsWith('custom:') &&
      !custom.some((style) => `custom:${style.id}` === entry.style);
    return {
      sourceText: entry.sourceText,
      sourceLang: entry.sourceLang,
      targetLang: entry.targetLang,
      style: missing ? 'natural' : entry.style,
      context: entry.context,
      hints: entry.hints,
      translation: entry.translation,
    };
  }

  function isCurrent(entryId: string, translation: string) {
    const { entry } = state().session;
    return entry?.id === entryId && entry.translation === translation;
  }

  async function updateSettings(patch: Partial<Settings>) {
    const previous = state().settings;
    store.set({
      settings: { ...previous, ...patch },
      settingsError: null,
    });
    settingsWrites = settingsWrites.then(async () => {
      try {
        await backend.call('save_settings', {
          settings: { ...state().settings },
        });
      } catch (error) {
        const current = state().settings;
        const reverted = Object.fromEntries(
          Object.entries(patch)
            .filter(([key, value]) => current[key as keyof Settings] === value)
            .map(([key]) => [key, previous[key as keyof Settings]]),
        );
        store.set({
          settings: { ...current, ...reverted },
          settingsError: errorMessage(error),
        });
      }
    });
    await settingsWrites;
  }

  async function checkUpdate(silent = false) {
    store.set({
      update: { ...state().update, checking: true, error: null },
    });
    try {
      const result = await backend.call('check_update', {});
      store.set({ update: { ...state().update, checking: false, result } });
    } catch (error) {
      store.set({
        update: {
          ...state().update,
          checking: false,
          error: silent ? null : errorMessage(error),
        },
      });
    }
  }

  async function translate() {
    const { session: current, selection } = state();
    if (!current.text.trim()) return;
    cancel();
    const requestId = newId();
    const total = state().settings.passes;
    const isRunning = () => state().session.running?.requestId === requestId;
    session({
      running: {
        requestId,
        progress: { stage: 'translating', done: 0, total },
      },
      error: null,
      actionError: null,
      phrase: null,
    });
    try {
      await settingsWrites;
      if (!isRunning()) return;
      const result = normalizeEntry(
        await backend.translate(
          requestId,
          { text: current.text, ...selection, context: current.context },
          (progress) => {
            if (isRunning()) session({ running: { requestId, progress } });
          },
        ),
      );
      upsertHistory(result);
      if (!isRunning()) return;
      alternativesCache.clear();
      session({
        running: null,
        entry: result,
        undo: null,
        truncated: false,
        busy: null,
      });
    } catch (error) {
      if (isRunning()) {
        session({ running: null, error: errorMessage(error) });
      }
    }
  }

  async function preview() {
    const { session: current, selection } = state();
    const token = ++previewToken;
    if (!current.text.trim()) {
      session({ preview: null });
      return;
    }
    try {
      const result = await backend.call('preview_input', {
        text: current.text,
        source: selection.source,
        target: selection.target,
      });
      if (token === previewToken) session({ preview: result });
    } catch {
      if (token === previewToken) session({ preview: null });
    }
  }

  function select(patch: Partial<State['selection']>) {
    store.set({ selection: { ...state().selection, ...patch } });
    setPrefs(patch);
  }

  function swap() {
    const { selection, session: current } = state();
    const source =
      selection.source === 'auto'
        ? (current.preview?.sourceLang ?? current.entry?.sourceLang)
        : selection.source;
    const target: TargetSelection | undefined =
      selection.target === 'auto'
        ? (current.preview?.targetLang ?? current.entry?.targetLang)
        : selection.target;
    if (!source || !target) return;
    const translation = current.entry?.translation;
    cancel();
    select({ source: target, target: source });
    if (translation) {
      session({ text: translation, entry: null, undo: null, phrase: null });
    }
  }

  async function refine(kind: RefineKind) {
    const { entry, busy } = state().session;
    if (!entry || busy) return;
    session({ busy: kind, actionError: null, phrase: null });
    try {
      const result = await backend.call('refine', {
        request: { ...subject(), kind },
      });
      if (isCurrent(entry.id, entry.translation)) {
        setTranslation(normalizeNewlines(result.text));
        session({ truncated: result.truncated });
      }
    } catch (error) {
      if (isCurrent(entry.id, entry.translation)) {
        session({ actionError: errorMessage(error) });
      }
    } finally {
      if (state().session.busy === kind) session({ busy: null });
    }
  }

  async function backTranslate() {
    const { entry, busy } = state().session;
    if (!entry || busy) return;
    session({ busy: 'back', actionError: null });
    try {
      const result = await backend.call('back_translate', {
        request: {
          translation: entry.translation,
          sourceLang: entry.sourceLang,
          targetLang: entry.targetLang,
        },
      });
      if (isCurrent(entry.id, entry.translation)) {
        const next = {
          ...state().session.entry!,
          backTranslation: result.text,
        };
        session({ entry: next, truncated: result.truncated });
        upsertHistory(next);
        void persist(entry.id, { backTranslation: result.text });
      }
    } catch (error) {
      if (isCurrent(entry.id, entry.translation)) {
        session({ actionError: errorMessage(error) });
      }
    } finally {
      if (state().session.busy === 'back') session({ busy: null });
    }
  }

  function undo() {
    const { undo: previous } = state().session;
    if (previous === null) return;
    setTranslation(previous);
    session({ undo: null });
  }

  function patchPhrase(token: number, patch: Partial<Phrase>) {
    const { phrase } = state().session;
    if (phrase?.token === token) session({ phrase: { ...phrase, ...patch } });
  }

  async function loadAlternatives(judgeReady: boolean) {
    const { phrase, entry } = state().session;
    if (!phrase || !entry) return;
    const { token } = phrase;
    if (!judgeReady) {
      patchPhrase(token, { status: 'ready' });
      return;
    }
    const key = `${entry.translation}\u0000${phrase.start}:${phrase.end}`;
    patchPhrase(token, { status: 'loading', error: null });
    const request =
      alternativesCache.get(key) ??
      backend.call('alternatives', {
        request: { ...subject(), phrase: phrase.text, start: phrase.start },
      });
    alternativesCache.set(key, request);
    try {
      const result = await request;
      patchPhrase(token, {
        status: 'ready',
        alternatives: result.alternatives,
        sourceTerm: result.sourceTerm,
      });
    } catch (error) {
      alternativesCache.delete(key);
      patchPhrase(token, { status: 'error', error: errorMessage(error) });
    }
  }

  function openPhrase(range: Range, judgeReady: boolean) {
    const { entry, phrase, running, busy } = state().session;
    if (!entry || running || busy) return;
    if (phrase?.start === range.start && phrase.end === range.end) return;
    session({
      phrase: {
        ...range,
        token: ++phraseToken,
        entryId: entry.id,
        text: entry.translation.slice(range.start, range.end),
        status: 'loading',
        error: null,
        alternatives: [],
        sourceTerm: '',
        chosen: null,
        smoothing: false,
        smoothError: null,
      },
    });
    void loadAlternatives(judgeReady);
  }

  async function choose(alternative: string) {
    const { entry, phrase } = state().session;
    if (!entry || !phrase || phrase.smoothing) return;
    if (alternative === phrase.text) return;
    const translation = replaceRange(entry.translation, phrase, alternative);
    const smooth = state().prefs.smooth;
    const next: Phrase = {
      ...phrase,
      end: phrase.start + alternative.length,
      text: alternative,
      chosen: alternative,
      smoothing: smooth,
      smoothError: null,
    };
    setTranslation(translation, { phrase: next });
    if (!smooth) return;
    try {
      const result = await backend.call('smooth', {
        request: { ...subject(), phrase: alternative },
      });
      if (!isCurrent(entry.id, translation)) return;
      const text = normalizeNewlines(result.text);
      const range = nearestRange(text, alternative.trim(), next.start);
      const current = state().session.phrase;
      const same = current?.token === next.token;
      setTranslation(text, {
        keepUndo: true,
        phrase:
          same && range
            ? { ...current, ...range, text: alternative, smoothing: false }
            : null,
      });
      patchPhrase(next.token, { smoothing: false });
      session({ truncated: result.truncated });
    } catch (error) {
      patchPhrase(next.token, {
        smoothing: false,
        smoothError: errorMessage(error),
      });
    }
  }

  async function saveGlossary(entry: GlossaryInput) {
    store.set({ glossary: await backend.call('glossary_save', { entry }) });
  }

  function newTranslation() {
    const { source, target, style } = state().prefs;
    store.set({ selection: { source, target, style } });
    replaceSession(EMPTY_SESSION);
  }

  function openEntry(entry: HistoryEntry) {
    const missing =
      entry.style.startsWith('custom:') &&
      !state().settings.customStyles.some(
        (style) => `custom:${style.id}` === entry.style,
      );
    store.set({
      selection: {
        source: entry.sourceLang ?? 'auto',
        target: entry.targetLang,
        style: missing ? 'natural' : entry.style,
      },
    });
    replaceSession({
      ...EMPTY_SESSION,
      text: withHints(entry),
      context: entry.context,
      entry,
    });
  }

  return {
    store,
    backend,
    newTranslation,
    openEntry,
    async start() {
      try {
        const data = await backend.call('bootstrap', {});
        store.set({
          ...data,
          history: data.history.map(normalizeEntry),
          ready: true,
        });
      } catch (error) {
        store.set({ fatal: errorMessage(error), ready: true });
        return;
      }
      const { scenario } = backend;
      if (scenario) {
        store.set({
          view: scenario.view ?? 'translate',
          section: (scenario.section as Section) ?? 'translation',
        });
        const entry = state().history.find((e) => e.id === scenario.entryId);
        if (entry) {
          openEntry(entry);
          store.set({ view: scenario.view ?? 'translate' });
        }
        if (scenario.input) {
          session({ text: scenario.input });
          void translate();
        }
      }
      const { settings, buildInfo } = state();
      if (settings.checkUpdatesOnStart && !buildInfo.isDev) {
        await checkUpdate(true);
      }
    },
    navigate(view: View, section?: Section) {
      store.set({
        view,
        section: section ?? state().section,
        menuOpen: false,
      });
    },
    setMenu(menuOpen: boolean) {
      store.set({ menuOpen });
    },
    setPrefs,
    async deleteEntry(id: string) {
      await historyWrites;
      try {
        await backend.call('history_delete', { id });
      } catch (error) {
        store.set({ warnings: [errorMessage(error)] });
        return;
      }
      store.set({ history: state().history.filter((e) => e.id !== id) });
      if (state().session.entry?.id === id) {
        const { view } = state();
        newTranslation();
        store.set({ view });
      }
    },
    dismissWarnings() {
      store.set({ warnings: [] });
    },
    setText(text: string) {
      session({ text });
    },
    setContext(context: string) {
      session({ context });
    },
    preview,
    select,
    swap,
    translate,
    cancel,
    refine,
    backTranslate,
    reportActionError(actionError: string) {
      session({ actionError });
    },
    useCandidate(text: string) {
      setTranslation(normalizeNewlines(text));
    },
    undo,
    openPhrase,
    loadAlternatives,
    closePhrase() {
      session({ phrase: null });
    },
    choose,
    updateSettings,
    saveGlossary,
    async deleteGlossary(id: string) {
      store.set({ glossary: await backend.call('glossary_delete', { id }) });
    },
    async toggleGlossary(id: string, enabled: boolean) {
      store.set({
        glossary: await backend.call('glossary_toggle', { id, enabled }),
      });
    },
    setProviderTab(providerTab: ProviderId) {
      store.set({ providerTab });
    },
    editProvider<P extends ProviderId>(
      provider: P,
      patch: Partial<ProviderDraft<P>>,
    ) {
      const { drafts, settings } = state();
      const current = (drafts[provider] ?? {
        values: settings[provider],
        key: '',
      }) as ProviderDraft<P>;
      store.set({
        drafts: { ...drafts, [provider]: { ...current, ...patch } },
      });
    },
    async saveProvider(provider: ProviderId) {
      const draft = state().drafts[provider];
      if (!draft) return;
      const write = settingsWrites.then(async () => {
        const saved = await backend.call('save_settings', {
          settings: { ...state().settings, [provider]: draft.values },
        });
        const settings = { ...state().settings, [provider]: saved[provider] };
        store.set({ settings });
        return settings;
      });
      settingsWrites = write.catch(() => undefined);
      const saved = await write;
      if (draft.key.trim()) {
        const account = accountFor(saved, provider);
        const status = await backend.call('set_api_key', {
          account,
          key: draft.key,
        });
        store.set({ keys: { ...state().keys, [account]: status } });
      }
      if (state().drafts[provider] !== draft) return;
      const drafts = { ...state().drafts };
      delete drafts[provider];
      store.set({ drafts });
    },
    async deleteKey(account: keyof State['keys']) {
      const status = await backend.call('delete_api_key', { account });
      store.set({ keys: { ...state().keys, [account]: status } });
    },
    testConnection(provider: ProviderId) {
      const { settings, drafts } = state();
      const draft = drafts[provider];
      return backend.call('test_connection', {
        provider,
        settings: draft ? { ...settings, [provider]: draft.values } : settings,
        key: draft?.key.trim() ? draft.key : null,
      });
    },
    editStyle(styleDraft: CustomStyle | null) {
      store.set({ styleDraft });
    },
    async saveStyle() {
      const { styleDraft, settings } = state();
      if (!styleDraft) return;
      const style = {
        id: styleDraft.id || newId(),
        name: styleDraft.name.trim(),
        instruction: styleDraft.instruction.trim(),
      };
      const exists = settings.customStyles.some((s) => s.id === style.id);
      await updateSettings({
        customStyles: exists
          ? settings.customStyles.map((s) => (s.id === style.id ? style : s))
          : [...settings.customStyles, style],
      });
      if (!state().settingsError) store.set({ styleDraft: null });
    },
    async deleteStyle(id: string) {
      const { settings, selection, styleDraft, prefs: saved } = state();
      await updateSettings({
        customStyles: settings.customStyles.filter((s) => s.id !== id),
      });
      if (styleDraft?.id === id) store.set({ styleDraft: null });
      if (selection.style === `custom:${id}`) select({ style: 'natural' });
      if (saved.style === `custom:${id}`) setPrefs({ style: 'natural' });
    },
    checkUpdate,
    async installUpdate() {
      const { progress } = state().update;
      if (progress) return;
      const patch = (next: Partial<State['update']>) =>
        store.set({ update: { ...state().update, ...next } });
      patch({
        progress: { stage: 'downloading', received: 0, total: 0 },
        installError: null,
      });
      try {
        await backend.installUpdate(newId(), (next) =>
          patch({ progress: next }),
        );
      } catch (error) {
        patch({ progress: null, installError: errorMessage(error) });
      }
    },
  };
}

export type App = ReturnType<typeof createApp>;
