import { useState } from 'react';

import { SettingSwitch } from '@/components/settings/SettingSwitch';
import { UpdatePanel } from '@/components/settings/UpdatePanel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useApp, useAppState } from '@/state/context';

import fontLicense from '../../../public/licenses/OFL-IBM-Plex-Sans-JP.txt?raw';

export function About() {
  const app = useApp();
  const build = useAppState((s) => s.buildInfo);
  const onStart = useAppState((s) => s.settings.checkUpdatesOnStart);
  const [licenseOpen, setLicenseOpen] = useState(false);

  return (
    <>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 tabular-nums">
        <dt className="text-muted-foreground">バージョン</dt>
        <dd className="select-text">{build.version}</dd>
        <dt className="text-muted-foreground">コミット</dt>
        <dd className="font-mono text-[13px] select-text">
          {build.commit.slice(0, 7) || '不明'}
        </dd>
      </dl>
      <UpdatePanel />
      <SettingSwitch
        label="起動時に更新を確認する"
        checked={onStart}
        onChange={(checkUpdatesOnStart) =>
          void app.updateSettings({ checkUpdatesOnStart })
        }
      />
      <Button
        variant="link"
        size="inline"
        className="self-start"
        onClick={() => setLicenseOpen(true)}
      >
        フォントのライセンス
      </Button>
      <Dialog open={licenseOpen} onOpenChange={setLicenseOpen}>
        <DialogContent className="max-w-xl">
          <DialogTitle className="pr-10 text-base font-semibold">
            IBM Plex Sans JP のライセンス
          </DialogTitle>
          <pre className="font-sans text-xs break-words whitespace-pre-wrap select-text">
            {fontLicense}
          </pre>
        </DialogContent>
      </Dialog>
    </>
  );
}
