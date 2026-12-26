import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

import { buildMetadata, readVersion } from './release-metadata.mjs';

const options = {
  repository: 'Harukoto-Project/koto-translate',
  tag: 'build-abc1234',
  commit: 'abc1234def',
  version: '0.1.0',
  committedAt: '2026-12-01T00:00:00+09:00',
  pubDate: '2026-12-02T00:00:00.000Z',
  notes: 'notes',
};

function withFiles(names, run) {
  const directory = mkdtempSync(path.join(tmpdir(), 'koto-release-'));
  try {
    for (const name of names) writeFileSync(path.join(directory, name), 'abc');
    run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('describes the installer and executable', () => {
  const installer = 'koto-translate_0.1.0_x64-setup.exe';
  withFiles([installer, 'koto-translate.exe', 'other.txt'], (directory) => {
    const metadata = buildMetadata({ ...options, directory });
    assert.equal(metadata.committed_at, options.committedAt);
    assert.equal(metadata.pub_date, options.pubDate);
    assert.deepEqual(metadata.assets.map((asset) => asset.kind).toSorted(), [
      'installer',
      'portable',
    ]);
    assert.deepEqual(
      metadata.assets.find((asset) => asset.kind === 'installer'),
      {
        name: installer,
        kind: 'installer',
        url: `https://github.com/Harukoto-Project/koto-translate/releases/download/build-abc1234/${installer}`,
        sha256:
          'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
        size: 3,
      },
    );
  });
});

test('rejects missing installers and names with spaces', () => {
  withFiles(['koto-translate.exe'], (directory) => {
    assert.throws(() => buildMetadata({ ...options, directory }), /installer/);
  });
  withFiles(['Koto Translate_x64-setup.exe'], (directory) => {
    assert.throws(() => buildMetadata({ ...options, directory }), /spaces/);
  });
});

test('reads the workspace version', () => {
  const toml = '[workspace]\n\n[workspace.package]\nversion = "1.2.3"\n';
  assert.equal(readVersion(toml), '1.2.3');
  assert.throws(() => readVersion('[package]\nversion = "1.0.0"\n'));
});
