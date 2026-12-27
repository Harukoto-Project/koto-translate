import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

function kindOf(name) {
  if (name.endsWith('-setup.exe')) return 'installer';
  if (name.endsWith('.exe')) return 'portable';
  return null;
}

export function readVersion(cargoToml) {
  const section = cargoToml.split('[workspace.package]')[1] ?? '';
  const version = /^version\s*=\s*"([^"]+)"/m.exec(section)?.[1];
  if (!version) throw new Error('workspace version not found');
  return version;
}

export function buildMetadata({
  directory,
  repository,
  tag,
  commit,
  version,
  committedAt,
  pubDate,
  notes,
}) {
  const assets = readdirSync(directory)
    .sort()
    .filter((name) => kindOf(name))
    .map((name) => {
      if (/\s/.test(name)) throw new Error(`asset name has spaces: ${name}`);
      const contents = readFileSync(path.join(directory, name));
      return {
        name,
        kind: kindOf(name),
        url: `https://github.com/${repository}/releases/download/${tag}/${name}`,
        sha256: createHash('sha256').update(contents).digest('hex'),
        size: contents.length,
      };
    });
  if (!assets.some((asset) => asset.kind === 'installer')) {
    throw new Error('installer not found');
  }
  return {
    version,
    commit,
    tag,
    committed_at: committedAt,
    pub_date: pubDate,
    notes,
    assets,
  };
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const metadata = buildMetadata({
    directory: required('ASSET_DIR'),
    repository: required('GITHUB_REPOSITORY'),
    tag: required('RELEASE_TAG'),
    commit: process.env.RELEASE_COMMIT || required('GITHUB_SHA'),
    version: readVersion(readFileSync('Cargo.toml', 'utf8')),
    committedAt: required('COMMITTED_AT'),
    pubDate: new Date().toISOString(),
    notes: readFileSync(required('NOTES_FILE'), 'utf8').trim(),
  });
  writeFileSync('latest.json', `${JSON.stringify(metadata, null, 2)}\n`);
}
