import type {
  Alternative,
  BuildInfo,
  CustomStyle,
  GlossaryEntry,
  HistoryEntry,
  InstallProgress,
  KeyAccount,
  KeyStatus,
  Language,
  PresetInfo,
  Preview,
  Settings,
  TranslateProgress,
  UpdateCheck,
} from '@/backend/types';
import type { Prefs } from '@/lib/prefs';
import type { ProviderDrafts } from '@/lib/settings';
import type { Range } from '@/lib/text';

export type View = 'translate' | 'glossary' | 'settings';

export type Section =
  'translation' | 'providers' | 'styles' | 'display' | 'about';

export type RefineKind = 'casual' | 'polite' | 'shorter';

export interface Phrase extends Range {
  token: number;
  entryId: string;
  text: string;
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  alternatives: Alternative[];
  sourceTerm: string;
  chosen: string | null;
  smoothing: boolean;
  smoothError: string | null;
}

export interface Session {
  text: string;
  context: string;
  preview: Preview | null;
  entry: HistoryEntry | null;
  undo: string | null;
  running: { requestId: string; progress: TranslateProgress } | null;
  busy: RefineKind | 'back' | null;
  error: string | null;
  actionError: string | null;
  truncated: boolean;
  phrase: Phrase | null;
}

export interface UpdateState {
  checking: boolean;
  result: UpdateCheck | null;
  error: string | null;
  progress: InstallProgress | null;
  installError: string | null;
}

export interface State {
  ready: boolean;
  fatal: string | null;
  view: View;
  section: Section;
  providerTab: 'plamo' | 'openai' | 'anthropic';
  menuOpen: boolean;
  settings: Settings;
  keys: Record<KeyAccount, KeyStatus>;
  languages: Language[];
  presets: PresetInfo[];
  glossary: GlossaryEntry[];
  history: HistoryEntry[];
  buildInfo: BuildInfo;
  warnings: string[];
  settingsError: string | null;
  prefs: Prefs;
  selection: Pick<Prefs, 'source' | 'target' | 'style'>;
  session: Session;
  drafts: ProviderDrafts;
  styleDraft: CustomStyle | null;
  update: UpdateState;
}
