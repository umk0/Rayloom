// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {verifyPackage} from '../shared/portable-release.mjs';
import {resolveReleasePaths} from '../shared/release-paths.mjs';

const root = path.resolve(import.meta.dirname, '..');
const {version, installer: output, portable} = resolveReleasePaths(root);
const name = `Rayloom-Setup-${version}.exe`;
const setup = path.join(output, name);
const sevenZip = path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
const hash = createHash('sha256');
for await (const chunk of fs.createReadStream(setup)) hash.update(chunk);
const sha256 = hash.digest('hex');
assert.equal(fs.readFileSync(setup + '.sha256', 'utf8').trim(), `${sha256} *${name}`);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-verify-setup-'));
try {
  execFileSync(sevenZip, ['x', '-y', '-o' + temp, setup], {stdio: 'pipe', windowsHide: true});
  const installer = path.join(temp, '$PLUGINSDIR', 'installer');
  const payload = path.join(installer, 'payload');
  const manifest = verifyPackage(payload);
  assert.deepEqual(fs.readFileSync(path.join(payload, 'release.json')),
    fs.readFileSync(path.join(portable, 'release.json')), 'Embedded manifest');
  const source = path.join(root, 'installer/electron');
  const embedded = path.join(installer, 'electron');
  const files = fs.readdirSync(source, {recursive: true}).sort();
  assert.deepEqual(fs.readdirSync(embedded, {recursive: true}).sort(), files, 'Installer UI inventory');
  for (const file of files) {
    if (fs.statSync(path.join(source, file)).isFile()) {
      assert.deepEqual(fs.readFileSync(path.join(embedded, file)), fs.readFileSync(path.join(source, file)), file);
    }
  }
  assert.ok(fs.statSync(path.join(temp, 'Uninstall.exe')).isFile(), 'Embedded uninstaller');
  console.log(`Verified ${name} SHA-256 ${sha256}, ${manifest.files.length} payload files and installer UI`);
} finally {
  fs.rmSync(temp, {recursive: true, force: true, maxRetries: 3, retryDelay: 250});
}
