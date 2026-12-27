import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { fileURLToPath } from 'node:url';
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

test('describes a pull request prerelease', () => {
  const installer = 'koto-translate_0.1.0_x64-setup.exe';
  withFiles([installer, 'koto-translate.exe'], (directory) => {
    const metadata = buildMetadata({ ...options, directory, tag: 'pr-12' });
    assert.equal(metadata.tag, 'pr-12');
    for (const asset of metadata.assets) {
      assert.equal(
        asset.url,
        `https://github.com/Harukoto-Project/koto-translate/releases/download/pr-12/${asset.name}`,
      );
    }
  });
});

test('records the release commit when it is given', () => {
  const installer = 'koto-translate_0.1.0_x64-setup.exe';
  withFiles([installer, 'koto-translate.exe'], (directory) => {
    const notes = path.join(directory, 'notes.md');
    writeFileSync(notes, 'notes');
    copyFileSync(
      fileURLToPath(new URL('../Cargo.toml', import.meta.url)),
      path.join(directory, 'Cargo.toml'),
    );
    const script = fileURLToPath(
      new URL('./release-metadata.mjs', import.meta.url),
    );
    const env = {
      ...process.env,
      ASSET_DIR: directory,
      GITHUB_REPOSITORY: options.repository,
      RELEASE_TAG: 'pr-12',
      GITHUB_SHA: 'merge00commit',
      COMMITTED_AT: options.committedAt,
      NOTES_FILE: notes,
    };
    const run = (extra) => {
      execFileSync(process.execPath, [script], {
        cwd: directory,
        env: { ...env, ...extra },
      });
      return JSON.parse(
        readFileSync(path.join(directory, 'latest.json'), 'utf8'),
      );
    };
    const head = run({ RELEASE_COMMIT: 'head111commit' });
    assert.equal(head.commit, 'head111commit');
    assert.equal(head.tag, 'pr-12');
    assert.equal(run({ RELEASE_COMMIT: '' }).commit, 'merge00commit');
  });
});
