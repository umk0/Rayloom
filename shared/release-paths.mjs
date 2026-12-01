// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';

export function resolveReleasePaths(root) {
  root = path.resolve(root);
  const {version} = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?(?:\+[0-9A-Za-z]+(?:[.-][0-9A-Za-z]+)*)?$/.test(version)) {
    throw Error('Invalid package version');
  }
  const config = path.join(root, '.rayloom-artifacts.local.json');
  let versionRoot;
  const local = fs.lstatSync(config, {throwIfNoEntry: false});
  if (local) {
    if (!local.isFile()) throw Error('Release paths configuration must be a regular file');
    const {artifactsRoot} = JSON.parse(fs.readFileSync(config, 'utf8'));
    if (typeof artifactsRoot !== 'string' || !/^[a-z]:[\\/]/i.test(artifactsRoot)) {
      throw Error('Release artifacts need an absolute local Windows directory');
    }
    const target = path.resolve(artifactsRoot);
    for (let folder = target; ; folder = path.dirname(folder)) {
      if (!fs.lstatSync(folder).isDirectory()) throw Error(`Invalid release artifacts directory: ${folder}`);
      if (path.dirname(folder) === folder) break;
    }
    versionRoot = path.join(target, version);
  }
  const artifacts = versionRoot ?? path.join(root, 'artifacts');
  const history = path.join(versionRoot ?? root, 'release-history');
  const installer = path.join(artifacts, 'installer');
  const source = path.join(artifacts, 'source');
  for (const folder of [versionRoot, history, installer, source].filter(Boolean)) {
    const stat = fs.lstatSync(folder, {throwIfNoEntry: false});
    if (stat && !stat.isDirectory()) throw Error(`Invalid release output directory: ${folder}`);
  }
  return {version, history, portable: path.join(history, 'current'), installer, source};
}
