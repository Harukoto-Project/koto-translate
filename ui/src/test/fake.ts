import { mockBackend } from '@/backend/mock';
import type {
  Backend,
  CommandName,
  HistoryEntry,
  TranslateProgress,
} from '@/backend/types';
import { createApp } from '@/state/app';

export interface Call {
  command: CommandName;
  args: unknown;
}

export interface Pending {
  requestId: string;
  onProgress: (progress: TranslateProgress) => void;
  resolve: (entry: HistoryEntry) => void;
  reject: (error: unknown) => void;
}

type Override = (args: never) => unknown;

export async function setup(
  overrides: Partial<Record<CommandName, Override>> = {},
  params = '',
) {
  const mock = mockBackend(new URLSearchParams(params));
  const calls: Call[] = [];
  const pending: Pending[] = [];
  const backend: Backend = {
    ...mock,
    scenario: undefined,
    call: (command, args) => {
      calls.push({ command, args });
      const override = overrides[command];
      return override
        ? (Promise.resolve().then(() => override(args as never)) as never)
        : mock.call(command, args);
    },
    translate: (requestId, _, onProgress) =>
      new Promise((resolve, reject) => {
        pending.push({ requestId, onProgress, resolve, reject });
      }),
  };
  const app = createApp(backend);
  await app.start();
  const of = (command: CommandName) =>
    calls.filter((call) => call.command === command);
  return { app, backend, calls, pending, of };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

export const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
