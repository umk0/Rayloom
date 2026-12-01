// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {CoreClient} from '../desktop/core-client.mjs';

assert.equal(process.platform, 'linux');
const runtime = await fs.mkdtemp(path.join(os.tmpdir(), 'rayloom-linux-smoke-'));
const core = new CoreClient(process.cwd(), runtime, {virtual: true});
try {
  const status = await core.start();
  assert.equal(status.virtual, true);
  assert.equal(status.managedPlugins, true);
  const plugins = await core.call('plugins.list');
  assert.equal(plugins.filter(plugin => plugin.loaded).length, 7);
  const devices = await core.call('devices.list');
  assert.equal(devices.length, 1);
  assert.equal(devices[0].colors.length, 60);
  console.log('Virtual controller and all seven native plugins loaded.');
} finally {
  await core.stop();
  await fs.rm(runtime, {recursive: true, force: true});
}
