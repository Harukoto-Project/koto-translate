export type LanguageCode = string;

export type SourceSelection = 'auto' | LanguageCode;

export type TargetSelection = 'auto' | LanguageCode;

export interface Language {
  code: LanguageCode;
  name: string;
}

export type ProviderId = 'plamo' | 'openai' | 'anthropic';

export type Judge = 'openai' | 'anthropic';

export type Preset = 'official' | 'ollama' | 'lmstudio' | 'llamacpp' | 'custom';

export type OptionMode = 'chatTemplateKwargs' | 'systemMessage';

export type Theme = 'system' | 'light' | 'dark';

export type BuiltInStyle =
  'natural' | 'casual' | 'polite' | 'plain' | 'business' | 'technical';

export type StyleId = BuiltInStyle | `custom:${string}`;

export interface PresetInfo {
  preset: Preset;
  label: string;
  baseUrl: string;
  model: string;
  optionMode: OptionMode;
}

export interface CustomStyle {
  id: string;
  name: string;
  instruction: string;
}

export interface Settings {
  plamo: {
    preset: Preset;
    baseUrl: string;
    model: string;
    optionMode: OptionMode;
  };
  openai: { baseUrl: string; model: string };
  anthropic: { baseUrl: string; model: string; apiVersion: string };
  translator: ProviderId;
  judge: Judge;
  passes: number;
  alwaysSynthesize: boolean;
  theme: Theme;
  customStyles: CustomStyle[];
  checkUpdatesOnStart: boolean;
}

export type KeyAccount =
  'plamo:official' | 'plamo:local' | 'openai' | 'anthropic';

export interface KeyStatus {
  stored: boolean;
  location: 'keyring' | 'file' | null;
}

export interface GlossaryEntry {
  id: string;
  sourceTerm: string;
  targetTerm: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  note: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GlossaryInput {
  id?: string | null;
  sourceTerm: string;
  targetTerm: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  note?: string;
  enabled?: boolean;
}

export interface Segment {
  text: string;
  changed: boolean;
}

export interface Candidate {
  text: string;
  segments: Segment[];
}

export interface Term {
  source: string;
  target: string;
}

export interface Translation {
  sourceText: string;
  hints: string[];
  context: string;
  style: StyleId;
  sourceLang: LanguageCode | null;
  targetLang: LanguageCode;
  translation: string;
  candidates: Candidate[];
  disagreement: boolean;
  synthesized: boolean;
  reason: string | null;
  nuance: string | null;
  glossaryUsed: Term[];
  truncated: boolean;
  warnings: string[];
  provider: ProviderId;
  model: string;
}

export interface HistoryEntry extends Translation {
  id: string;
  createdAt: string;
  updatedAt: string;
  backTranslation: string | null;
}

export interface HistoryUpdate {
  translation?: string;
  backTranslation?: string;
}

export interface BuildInfo {
  version: string;
  commit: string;
  committedAt: string;
  isDev: boolean;
}

export interface Bootstrap {
  settings: Settings;
  keys: Record<KeyAccount, KeyStatus>;
  languages: Language[];
  presets: PresetInfo[];
  glossary: GlossaryEntry[];
  history: HistoryEntry[];
  buildInfo: BuildInfo;
  warnings: string[];
}

export interface ConnectionTest {
  latencyMs: number;
  reply: string;
}

export interface Preview {
  text: string;
  hints: string[];
  detected: LanguageCode | null;
  sourceLang: LanguageCode | null;
  targetLang: LanguageCode;
}

export interface TranslateRequest {
  text: string;
  source: SourceSelection;
  target: TargetSelection;
  style: StyleId;
  context?: string;
}

export type TranslateProgress =
  | { stage: 'translating'; done: number; total: number }
  | { stage: 'synthesizing' };

export interface Subject {
  sourceText: string;
  sourceLang: LanguageCode | null;
  targetLang: LanguageCode;
  style: StyleId;
  context?: string;
  hints?: string[];
}

export interface RefineRequest extends Subject {
  translation: string;
  kind: 'casual' | 'polite' | 'shorter';
}

export interface BackTranslateRequest {
  translation: string;
  sourceLang: LanguageCode | null;
  targetLang: LanguageCode;
}

export interface AlternativesRequest extends Subject {
  translation: string;
  phrase: string;
  start: number;
}

export interface SmoothRequest extends Subject {
  translation: string;
  phrase: string;
}

export interface TextResult {
  text: string;
  truncated: boolean;
}

export interface Alternative {
  text: string;
  meaning: string;
  nuance: string;
}

export interface Alternatives {
  sourceTerm: string;
  alternatives: Alternative[];
}

export type UpdateStatus = 'upToDate' | 'available' | 'devBuild';

export interface ReleaseInfo {
  version: string | null;
  commit: string | null;
  tag: string;
  name: string;
  notes: string;
  url: string;
  publishedAt: string | null;
}

export interface UpdateCheck {
  status: UpdateStatus;
  build: BuildInfo;
  latest: ReleaseInfo | null;
}

export type InstallProgress =
  | { stage: 'downloading'; received: number; total: number }
  | { stage: 'verifying' }
  | { stage: 'launching' };

export const CANCELLED_MESSAGE = 'キャンセルしました。';

export interface Commands {
  bootstrap: { args: Record<string, never>; result: Bootstrap };
  save_settings: { args: { settings: Settings }; result: Settings };
  set_api_key: {
    args: { account: KeyAccount; key: string };
    result: KeyStatus;
  };
  delete_api_key: { args: { account: KeyAccount }; result: KeyStatus };
  test_connection: {
    args: { provider: ProviderId; settings: Settings; key?: string | null };
    result: ConnectionTest;
  };
  preview_input: {
    args: { text: string; source: SourceSelection; target: TargetSelection };
    result: Preview;
  };
  translate: {
    args: {
      requestId: string;
      request: TranslateRequest;
      onProgress: import('@tauri-apps/api/core').Channel<TranslateProgress>;
    };
    result: HistoryEntry;
  };
  cancel: { args: { requestId: string }; result: void };
  refine: { args: { request: RefineRequest }; result: TextResult };
  back_translate: {
    args: { request: BackTranslateRequest };
    result: TextResult;
  };
  alternatives: {
    args: { request: AlternativesRequest };
    result: Alternatives;
  };
  smooth: { args: { request: SmoothRequest }; result: TextResult };
  glossary_save: { args: { entry: GlossaryInput }; result: GlossaryEntry[] };
  glossary_delete: { args: { id: string }; result: GlossaryEntry[] };
  glossary_toggle: {
    args: { id: string; enabled: boolean };
    result: GlossaryEntry[];
  };
  history_update: {
    args: { id: string; update: HistoryUpdate };
    result: HistoryEntry;
  };
  history_delete: { args: { id: string }; result: void };
  history_clear: { args: Record<string, never>; result: void };
  check_update: { args: Record<string, never>; result: UpdateCheck };
  install_update: {
    args: {
      requestId: string;
      onProgress: import('@tauri-apps/api/core').Channel<InstallProgress>;
    };
    result: void;
  };
}

export type CommandName = Exclude<
  keyof Commands,
  'translate' | 'install_update'
>;

export interface Scenario {
  view?: 'translate' | 'glossary' | 'settings';
  section?: string;
  entryId?: string;
  input?: string;
}

export interface Backend {
  call<K extends CommandName>(
    command: K,
    args: Commands[K]['args'],
  ): Promise<Commands[K]['result']>;
  translate(
    requestId: string,
    request: TranslateRequest,
    onProgress: (progress: TranslateProgress) => void,
  ): Promise<HistoryEntry>;
  installUpdate(
    requestId: string,
    onProgress: (progress: InstallProgress) => void,
  ): Promise<void>;
  openUrl(url: string): Promise<void>;
  scenario?: Scenario;
}
