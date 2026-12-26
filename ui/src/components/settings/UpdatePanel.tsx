import { Button } from '@/components/ui/button';
import type { InstallProgress, ReleaseInfo } from '@/backend/types';
import { useApp, useAppState } from '@/state/context';

function progressText(progress: InstallProgress) {
  if (progress.stage === 'verifying') return '検証中';
  if (progress.stage === 'launching') return 'インストーラーを起動中';
  const percent = progress.total
    ? Math.min(100, Math.floor((progress.received / progress.total) * 100))
    : 0;
  return `ダウンロード中 ${percent}%`;
}

function ReleasePage({ release }: { release: ReleaseInfo }) {
  const app = useApp();
  return (
    <Button
      variant="link"
      size="inline"
      onClick={() => void app.backend.openUrl(release.url)}
    >
      リリースページを開く
    </Button>
  );
}

export function UpdatePanel() {
  const app = useApp();
  const update = useAppState((s) => s.update);
  const { result, progress, installError } = update;
  const release = result?.latest;
  const installable = release && result.status !== 'upToDate';

  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={update.checking || progress !== null}
          onClick={() => void app.checkUpdate()}
        >
          更新を確認
        </Button>
        <p role="status">
          {update.checking
            ? '確認中'
            : result?.status === 'upToDate'
              ? '最新の状態です。'
              : result?.status === 'available'
                ? '更新があります。'
                : ''}
        </p>
      </div>
      {update.error && (
        <p role="alert" className="text-danger">
          {update.error}
        </p>
      )}
      {result?.status === 'devBuild' && (
        <p>開発ビルドのため自動では比較できません。</p>
      )}
      {result?.status === 'devBuild' && !release && (
        <p>公開されているリリースはありません。</p>
      )}
      {installable && (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
            <dt className="text-muted-foreground">最新版</dt>
            <dd className="break-all select-text">{release.tag}</dd>
            <dt className="text-muted-foreground">コミット</dt>
            <dd className="font-mono text-[13px] select-text">
              {release.commit?.slice(0, 7) ?? '不明'}
            </dd>
            <dt className="text-muted-foreground">公開日</dt>
            <dd>
              {release.publishedAt
                ? new Date(release.publishedAt).toLocaleDateString('ja-JP')
                : '不明'}
            </dd>
          </dl>
          {release.notes && (
            <div
              tabIndex={0}
              aria-label="リリースノート"
              role="region"
              className="max-h-48 w-full overflow-y-auto break-words whitespace-pre-wrap outline-none select-text focus-visible:ring-2 focus-visible:ring-ring"
            >
              {release.notes}
            </div>
          )}
          {progress ? (
            <p role="status" className="flex h-8 items-center tabular-nums">
              {progressText(progress)}
            </p>
          ) : (
            <>
              {installError && (
                <p role="alert" className="text-danger">
                  {installError}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={() => void app.installUpdate()}>
                  {installError ? '再試行' : '更新してインストール'}
                </Button>
                <ReleasePage release={release} />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
