import type {
  Backend,
  Bootstrap,
  Candidate,
  CommandName,
  Commands,
  GlossaryEntry,
  HistoryEntry,
  Scenario,
} from './types';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const LANGUAGES = [
  ['ja', '日本語'],
  ['ja-easy', 'やさしい日本語'],
  ['en', '英語'],
  ['zh-hans', '中国語(簡体字)'],
  ['zh-hant', '中国語(繁体字)'],
  ['ko', '韓国語'],
  ['fr', 'フランス語'],
  ['de', 'ドイツ語'],
  ['es', 'スペイン語'],
  ['th', 'タイ語'],
  ['vi', 'ベトナム語'],
].map(([code, name]) => ({ code, name }));

const PRESETS: Bootstrap['presets'] = [
  {
    preset: 'official',
    label: '公式API',
    baseUrl: 'https://api.platform.preferredai.jp/v1',
    model: 'plamo-3.0-translate',
    optionMode: 'chatTemplateKwargs',
  },
  {
    preset: 'ollama',
    label: 'Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'plamo-3-translate',
    optionMode: 'systemMessage',
  },
  {
    preset: 'lmstudio',
    label: 'LM Studio',
    baseUrl: 'http://localhost:1234/v1',
    model: 'plamo-3-translate',
    optionMode: 'systemMessage',
  },
  {
    preset: 'llamacpp',
    label: 'llama.cpp',
    baseUrl: 'http://localhost:8080/v1',
    model: 'plamo-3-translate',
    optionMode: 'chatTemplateKwargs',
  },
  {
    preset: 'custom',
    label: 'カスタム',
    baseUrl: '',
    model: 'plamo-3-translate',
    optionMode: 'chatTemplateKwargs',
  },
];

function ago(hours: number) {
  return new Date(Date.now() - hours * 3600_000).toISOString();
}

function entry(
  id: string,
  hours: number,
  sourceText: string,
  translation: string,
  patch: Partial<HistoryEntry> = {},
): HistoryEntry {
  return {
    id,
    createdAt: ago(hours),
    updatedAt: ago(hours),
    backTranslation: null,
    sourceText,
    hints: [],
    context: '',
    style: 'natural',
    sourceLang: 'ja',
    targetLang: 'en',
    translation,
    candidates: [{ text: translation, segments: [] }],
    disagreement: false,
    synthesized: false,
    reason: null,
    nuance: null,
    glossaryUsed: [],
    truncated: false,
    warnings: [],
    provider: 'plamo',
    model: 'plamo-3.0-translate',
    ...patch,
  };
}

const SOURCE =
  '明日の打ち合わせですが、資料の準備が間に合わないため、30分ほど後ろにずらしていただけないでしょうか。\n急なお願いで申し訳ありません。';
const TRANSLATION =
  'About tomorrow’s meeting: the materials won’t be ready in time, so could we push it back by about 30 minutes?\nSorry for the short notice.';

const CANDIDATES: Candidate[] = [
  {
    text: TRANSLATION,
    segments: [
      {
        text: 'About tomorrow’s meeting: the materials won’t be ready in time, so could we ',
        changed: false,
      },
      { text: 'push it back', changed: true },
      { text: ' by about 30 minutes?\nSorry for the ', changed: false },
      { text: 'short notice', changed: true },
      { text: '.', changed: false },
    ],
  },
  {
    text: 'Regarding tomorrow’s meeting, the materials won’t be ready in time, so could we postpone it by about 30 minutes?\nSorry for the sudden request.',
    segments: [
      { text: 'Regarding', changed: true },
      { text: ' tomorrow’s meeting', changed: false },
      { text: ',', changed: true },
      {
        text: ' the materials won’t be ready in time, so could we ',
        changed: false,
      },
      { text: 'postpone it', changed: true },
      { text: ' by about 30 minutes?\nSorry for the ', changed: false },
      { text: 'sudden request', changed: true },
      { text: '.', changed: false },
    ],
  },
  {
    text: TRANSLATION,
    segments: [{ text: TRANSLATION, changed: false }],
  },
];

const HISTORY: HistoryEntry[] = [
  entry('meeting', 0.2, SOURCE, TRANSLATION, {
    hints: ['仕事のメール'],
    style: 'business',
  }),
  entry(
    'release',
    2,
    'The release is scheduled for next Tuesday.',
    'リリースは来週の火曜日を予定しています。',
    { sourceLang: 'en', targetLang: 'ja' },
  ),
  entry(
    'thanks',
    26,
    'ご確認いただきありがとうございます。',
    'Thank you for checking.',
  ),
  entry(
    'cache',
    100,
    'Clear the cache and restart the application.',
    'キャッシュを削除して、アプリを再起動してください。',
    { sourceLang: 'en', targetLang: 'ja', style: 'technical' },
  ),
];

const GLOSSARY: GlossaryEntry[] = (
  [
    ['打ち合わせ', 'meeting', 'ja', 'en', '社外向けは sync を使わない'],
    ['deployment', 'デプロイ', 'en', 'ja', ''],
    ['feature flag', '機能フラグ', 'en', 'ja', 'コード内の名称は訳さない'],
    ['見積もり', 'quote', 'ja', 'en', ''],
  ] as const
).map(([sourceTerm, targetTerm, sourceLang, targetLang, note], index) => ({
  id: `term-${index}`,
  sourceTerm,
  targetTerm,
  sourceLang,
  targetLang,
  note,
  enabled: index !== 3,
  createdAt: ago(48),
  updatedAt: ago(48),
}));

export function mockBackend(params: URLSearchParams): Backend {
  const state = params.get('state');
  const unconfigured = state === 'unconfigured';
  const blank = unconfigured || state === 'empty';
  const stored = (value: boolean) => ({
    stored: value,
    location: value ? ('keyring' as const) : null,
  });
  let history = blank ? [] : structuredClone(HISTORY);
  let glossary =
    params.get('glossary') === 'empty' ? [] : structuredClone(GLOSSARY);

  if (state === 'consensus' || state === 'back') {
    history[0] = {
      ...history[0],
      candidates: CANDIDATES,
      disagreement: true,
      synthesized: true,
      reason:
        '依頼として自然な「push it back」を採用し、謝罪はメールで一般的な表現にしました。',
      nuance: '丁寧すぎず、仕事相手に使える依頼の文面です。',
      backTranslation:
        state === 'back'
          ? '明日の会議の件ですが、資料が間に合わないので、30分ほど後ろにずらせますか。\n直前の連絡ですみません。'
          : null,
    };
  }

  const bootstrap = (): Bootstrap => ({
    settings: {
      plamo: {
        preset: 'official',
        baseUrl: PRESETS[0].baseUrl,
        model: PRESETS[0].model,
        optionMode: 'chatTemplateKwargs',
      },
      openai: {
        baseUrl: 'https://api.openai.com/v1',
        model: unconfigured ? '' : 'example-model',
      },
      anthropic: {
        baseUrl: 'https://api.anthropic.com/v1',
        model: 'claude-sonnet-5-6',
        apiVersion: '2023-06-01',
      },
      translator: 'plamo',
      judge: 'openai',
      passes: state === 'consensus' || state === 'translating' ? 3 : 1,
      alwaysSynthesize: false,
      theme:
        params.get('theme') === 'dark'
          ? 'dark'
          : params.get('theme') === 'light'
            ? 'light'
            : 'system',
      customStyles: [
        {
          id: 'kansai',
          name: '関西弁',
          instruction: 'くだけた関西弁にしてください。',
        },
      ],
      checkUpdatesOnStart: params.has('update'),
    },
    keys: {
      'plamo:official': stored(!unconfigured),
      'plamo:local': stored(false),
      openai: stored(!unconfigured),
      anthropic: stored(false),
    },
    languages: LANGUAGES,
    presets: PRESETS,
    glossary,
    history,
    buildInfo: {
      version: '0.1.0',
      commit: '61e8a3c0d4f1b2a9',
      committedAt: ago(240),
      isDev: params.get('update') === 'dev',
    },
    warnings: [],
  });

  const handlers: {
    [K in CommandName]: (
      args: Commands[K]['args'],
    ) => Promise<Commands[K]['result']> | Commands[K]['result'];
  } = {
    bootstrap,
    save_settings: ({ settings }) => settings,
    set_api_key: () => stored(true),
    delete_api_key: () => stored(false),
    async test_connection({ settings, provider }) {
      await wait(500);
      if (!settings[provider].model) throw 'モデル名を設定してください。';
      return { latencyMs: 412, reply: 'こんにちは' };
    },
    preview_input({ text, source, target }) {
      const hints: string[] = [];
      const body = text
        .replace(
          /(^|\s)[@＠](?:（([^）]*)）|\(([^)]*)\)|([^\s@＠\x20-\x7e][^\s]*))/g,
          (_, space: string, a?: string, b?: string, c?: string) => {
            hints.push((a ?? b ?? c ?? '').trim());
            return space;
          },
        )
        .trim();
      const detected = /[\u3040-\u30ff\u4e00-\u9fff]/.test(body)
        ? 'ja'
        : /[a-z]/i.test(body)
          ? 'en'
          : null;
      const sourceLang = source === 'auto' ? detected : source;
      const targetLang =
        target !== 'auto' ? target : sourceLang === 'ja' ? 'en' : 'ja';
      return { text: body, hints, detected, sourceLang, targetLang };
    },
    cancel: () => undefined,
    async refine({ request }) {
      await wait(700);
      const text = {
        casual: 'Can we push tomorrow’s meeting back 30 minutes or so?',
        polite:
          'Would it be possible to push tomorrow’s meeting back by about 30 minutes?',
        shorter: 'Can we push the meeting back 30 minutes?',
      }[request.kind];
      return { text, truncated: false };
    },
    async back_translate() {
      await wait(700);
      return {
        text: '明日の会議を30分ほど後ろにずらせますか。',
        truncated: false,
      };
    },
    async alternatives({ request }) {
      await wait(800);
      const japanese = request.targetLang === 'ja';
      const rows = japanese
        ? [
            ['公開', '世に出すこと', '広く使える一般的な語です。'],
            ['配信開始', '配り始めること', 'アプリや映像に向きます。'],
            ['提供開始', '使えるようにすること', 'やや改まった響きです。'],
          ]
        : [
            ['move it back', '後ろにずらす', '口語的で分かりやすい表現です。'],
            ['postpone it', '延期する', '少し改まった響きです。'],
            ['delay it', '遅らせる', '事情による遅れの印象があります。'],
            ['reschedule it', '日程を組み直す', '時刻の変更全般に使えます。'],
          ];
      return {
        sourceTerm: japanese ? 'release' : '後ろにずらして',
        alternatives: rows.map(([text, meaning, nuance]) => ({
          text,
          meaning,
          nuance,
        })),
      };
    },
    async smooth({ request }) {
      await wait(700);
      return { text: request.translation, truncated: false };
    },
    glossary_save({ entry: input }) {
      const saved: GlossaryEntry = {
        note: '',
        enabled: true,
        ...input,
        id: input.id ?? crypto.randomUUID(),
        createdAt: ago(0),
        updatedAt: ago(0),
      };
      glossary = [saved, ...glossary.filter((term) => term.id !== saved.id)];
      return glossary;
    },
    glossary_delete({ id }) {
      glossary = glossary.filter((term) => term.id !== id);
      return glossary;
    },
    glossary_toggle({ id, enabled }) {
      glossary = glossary.map((term) =>
        term.id === id ? { ...term, enabled } : term,
      );
      return glossary;
    },
    history_update({ id, update }) {
      history = history.map((item) =>
        item.id === id ? { ...item, ...update } : item,
      );
      return history.find((item) => item.id === id)!;
    },
    history_delete({ id }) {
      history = history.filter((item) => item.id !== id);
    },
    history_clear() {
      history = [];
    },
    async check_update() {
      await wait(300);
      const update = params.get('update');
      return {
        status:
          update === 'dev'
            ? 'devBuild'
            : update === 'available'
              ? 'available'
              : 'upToDate',
        build: bootstrap().buildInfo,
        latest: {
          version: '0.2.0',
          commit: 'a41f9c27be10',
          tag: 'build-a41f9c2',
          name: 'build-a41f9c2',
          notes:
            'feat: 訳の比較を追加\n\n選んだ語句の別訳を出せるようにしました。',
          url: 'https://github.com/Harukoto-Project/koto-translate/releases/tag/build-a41f9c2',
          publishedAt: ago(20),
        },
      };
    },
  };

  const scenario: Scenario = {
    view: (params.get('view') as Scenario['view']) ?? undefined,
    section: params.get('section') ?? undefined,
    entryId:
      state === 'result' || state === 'consensus' || state === 'back'
        ? 'meeting'
        : undefined,
    input: state === 'translating' || state === 'error' ? SOURCE : undefined,
  };

  return {
    scenario,
    call: async (command, args) => {
      const handler = handlers[command] as (
        value: unknown,
      ) => Commands[typeof command]['result'];
      return handler(args);
    },
    async translate(_, request, onProgress) {
      const total = bootstrap().settings.passes;
      if (state === 'translating') {
        onProgress({ stage: 'translating', done: 2, total });
        return new Promise<never>(() => {});
      }
      for (let done = 1; done <= total; done += 1) {
        await wait(500);
        onProgress({ stage: 'translating', done, total });
      }
      if (state === 'error') {
        throw 'APIキーが正しくありません。(HTTP 401)';
      }
      if (total > 1) {
        onProgress({ stage: 'synthesizing' });
        await wait(600);
      }
      const japanese = /[\u3040-\u30ff]/.test(request.text);
      const created = entry(
        crypto.randomUUID(),
        0,
        request.text,
        japanese ? TRANSLATION : 'リリースは来週の火曜日を予定しています。',
        {
          context: request.context ?? '',
          style: request.style,
          sourceLang: japanese ? 'ja' : 'en',
          targetLang: japanese ? 'en' : 'ja',
          ...(total > 1 ? { candidates: CANDIDATES, disagreement: true } : {}),
        },
      );
      history = [created, ...history];
      return created;
    },
    async installUpdate(_, onProgress) {
      for (const received of [10, 42, 71, 100]) {
        onProgress({ stage: 'downloading', received, total: 100 });
        await wait(500);
      }
      onProgress({ stage: 'verifying' });
      await wait(500);
      onProgress({ stage: 'launching' });
    },
    async openUrl(url) {
      window.open(url, '_blank', 'noopener');
    },
  };
}
