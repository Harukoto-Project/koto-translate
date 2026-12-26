import type {
  KeyAccount,
  KeyStatus,
  PresetInfo,
  ProviderId,
  Settings,
} from '@/backend/types';

export const PROVIDER_NAMES: Record<ProviderId, string> = {
  plamo: 'PLaMo 3 Translate',
  openai: 'OpenAI 互換',
  anthropic: 'Anthropic',
};

export const BUILT_IN_STYLES = [
  ['natural', '自然'],
  ['casual', 'カジュアル'],
  ['polite', '丁寧'],
  ['plain', '常体'],
  ['business', 'ビジネス'],
  ['technical', '技術文書'],
] as const;

export const REQUIRED_KEY_URLS = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
};

export interface ProviderDraft<P extends ProviderId = ProviderId> {
  values: Settings[P];
  key: string;
}

export type ProviderDrafts = {
  [P in ProviderId]?: ProviderDraft<P>;
};

export function accountFor(
  settings: Settings,
  provider: ProviderId,
): KeyAccount {
  if (provider !== 'plamo') return provider;
  return settings.plamo.preset === 'official'
    ? 'plamo:official'
    : 'plamo:local';
}

export function providerIssue(
  settings: Settings,
  keys: Record<KeyAccount, KeyStatus>,
  provider: ProviderId,
): string | null {
  const name = PROVIDER_NAMES[provider];
  const { baseUrl, model } = settings[provider];
  const official = provider === 'plamo' && settings.plamo.preset === 'official';
  if (!official && !/^https?:\/\/./.test(baseUrl.trim())) {
    return `${name} のベース URL を設定してください。`;
  }
  if (!model.trim()) return `${name} のモデル ID を設定してください。`;
  const needsKey =
    official ||
    (provider !== 'plamo' &&
      baseUrl.trim().replace(/\/+$/, '') === REQUIRED_KEY_URLS[provider]);
  if (needsKey && !keys[accountFor(settings, provider)].stored) {
    return `${name} の API キーを設定してください。`;
  }
  return null;
}

export function isDraftDirty<P extends ProviderId>(
  settings: Settings,
  provider: P,
  draft: ProviderDraft<P> | undefined,
) {
  if (!draft) return false;
  if (draft.key.trim()) return true;
  const saved = settings[provider] as unknown as Record<string, string>;
  return Object.entries(draft.values).some(
    ([name, value]) => saved[name] !== value,
  );
}

export function applyPreset(
  values: Settings['plamo'],
  info: PresetInfo,
): Settings['plamo'] {
  if (info.preset === 'custom') return { ...values, preset: 'custom' };
  return {
    preset: info.preset,
    baseUrl: info.baseUrl,
    model: info.model,
    optionMode: info.optionMode,
  };
}
