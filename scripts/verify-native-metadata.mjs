// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {resolveReleasePaths} from '../shared/release-paths.mjs';

const root = path.resolve(import.meta.dirname, '..');
const packageDir = path.resolve(process.argv[2] ?? resolveReleasePaths(root).portable);
const qtPluginInfo = path.join(root, 'tooling/qt/msvc2022_64/bin/qtplugininfo.exe');
const lock = JSON.parse(fs.readFileSync(path.join(root, 'docs/sources.lock.json'), 'utf8'));

for (const component of lock.repositories.filter(repo => repo.path.startsWith('plugins/'))) {
  const directory = path.join(packageDir, 'app', component.path, 'release');
  const files = fs.readdirSync(directory).filter(name => name.toLowerCase().endsWith('.dll'));
  assert.equal(files.length, 1, `Expected one packaged DLL in ${directory}`);
  const file = path.join(directory, files[0]);
  const metadata = JSON.parse(execFileSync(qtPluginInfo, ['--full-json', file], {encoding: 'utf8'}));
  const version = component.releaseTag.slice('release_'.length) + '.' + component.commitsSinceTag;
  assert.equal(metadata.IID, 'org.openrgb.OpenRGBPluginInterface', files[0]);
  assert.equal(metadata.MetaData.OpenRGBPluginAPIVersion, 5, files[0]);
  assert.equal(metadata.MetaData.Version, version, `${files[0]} version`);
  assert.equal(metadata.MetaData.Commit, component.commit, `${files[0]} upstream commit`);
  console.log(`${files[0]} ${version} ${component.commit}`);
}
