import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function errorMessage(error: unknown) {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return '処理に失敗しました。';
}

export function isConfigError(message: string) {
  return /APIキー|モデル|接続先|接続できません/.test(message);
}

export function isComposing(event: {
  isComposing?: boolean;
  keyCode?: number;
}) {
  return Boolean(event.isComposing) || event.keyCode === 229;
}

export function newId() {
  return crypto.randomUUID();
}
