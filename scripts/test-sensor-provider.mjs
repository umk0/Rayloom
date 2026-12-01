// SPDX-License-Identifier: GPL-2.0-or-later
// Exercise the packaged renderer and Setup on an isolated virtual installation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {installRelease, rollbackRelease, uninstallRelease} from '../shared/install-release.mjs';
import {providerDownload, providerRelativePath, providerStatus} from '../shared/sensor-provider.mjs';
import {connectRuntime} from '../desktop/runtime-client.mjs';

const [history, selectedFile] = process.argv.slice(2).map(value => path.resolve(value));
if (!history || !selectedFile || providerStatus(selectedFile) !== 'installed') {
  throw Error('Usage: node scripts/test-sensor-provider.mjs RELEASE_HISTORY VERIFIED_DLL');
}
const require = createRequire(import.meta.url);
const {_electron} = require(process.env.RAYLOOM_PLAYWRIGHT_MODULE || 'playwright');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-provider-test-'));
const installDir = path.join(temp, 'installation'), dataDir = path.join(temp, 'profile');
const current = path.join(installDir, 'current'), appRoot = path.join(current, 'app');
const installedDLL = path.join(current, providerRelativePath);
const setup = name => installRelease({installDir, dataDir, packageDir: path.join(history, name)});
let app;
const alive = pid => {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
};
async function stopTestAgent() {
  if (!fs.existsSync(path.join(dataDir, 'runtime.json'))) return;
  const client = await connectRuntime(appRoot, dataDir, 'virtual', {launch:false});
  try { await client.call('shutdown'); } finally { client.close(); }
  for (let i = 0; i < 200 && fs.existsSync(path.join(dataDir, 'runtime.json')); i++) await delay(100);
  assert.ok(!fs.existsSync(path.join(dataDir, 'runtime.json')), 'Virtual agent exited');
}
try {
  setup('previous');
  setup('current');
  assert.equal(providerStatus(installedDLL), 'missing');
  const env = {...process.env, RAYLOOM_MODE: 'virtual', RAYLOOM_USER_DATA: dataDir, RAYLOOM_UI: 'mantine'};
  delete env.ELECTRON_RUN_AS_NODE;
  app = await _electron.launch({executablePath: path.join(current, 'electron/electron.exe'), args: [appRoot], cwd: appRoot, env});
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForFunction(async () => (await window.rayloom.snapshot()).status?.virtual);
  await page.getByRole('complementary', {name:'Основная навигация'}).getByRole('button', {name:'Расширения', exact:true}).click();
  await page.getByRole('button', {name:/Свет по датчикам/}).click();
  const select = page.getByRole('button', {name:'Выбрать скачанную DLL'});
  await select.waitFor();
  // Stand in only for the external browser and the native OS picker.
  await app.evaluate(({shell}) => { shell.openExternal = async value => { global.providerTestURL = value; }; });
  await page.getByRole('button', {name:'Скачать из OpenRGB'}).click();
  assert.equal(await app.evaluate(() => global.providerTestURL), providerDownload);
  async function choose(file) {
    await app.evaluate(({dialog}, value) => {
      dialog.showOpenDialog = async () => ({canceled: !value, filePaths: value ? [value] : []});
    }, file);
    await select.click();
    await page.waitForFunction(() => !document.querySelector('button[data-loading]'));
  }
  await choose(null);
  assert.equal(providerStatus(installedDLL), 'missing');
  await choose(path.join(appRoot, 'package.json'));
  await page.getByRole('alert').filter({hasText:'Файл отличается'}).waitFor();
  assert.equal(providerStatus(installedDLL), 'missing');
  await choose(selectedFile);
  await page.getByText('Проверенная библиотека установлена.', {exact:true}).waitFor();
  assert.equal(providerStatus(installedDLL), 'installed');
  await page.getByRole('button', {name:'Добавить правило'}).waitFor();
  const config = await page.evaluate(() => window.rayloom.plugin('hardware-sync','config.get'));
  assert.equal(config.virtual, true);
  assert.ok(config.hardware.length);
  console.log('PASS: official source, cancel, invalid DLL, verified install, virtual sensors');
  const {pid,corePid} = await page.evaluate(() => window.rayloom.studio('runtime.state'));
  const processIds = await app.evaluate(({app}) => app.getAppMetrics().map(({pid}) => pid));
  await stopTestAgent();
  await app.close(); app = null;
  const allProcesses = [...processIds,pid,corePid];
  for (let i = 0; i < 100 && allProcesses.some(alive); i++) await delay(100);
  assert.ok(allProcesses.every(id => !alive(id)), 'Windows released the test processes before rollback');
  rollbackRelease({installDir, dataDir});
  assert.equal(providerStatus(installedDLL), 'installed');
  setup('current');
  assert.equal(providerStatus(installedDLL), 'installed');
  // Extra files still invalidate an installation.
  fs.writeFileSync(path.join(current, 'unexpected.txt'), 'test');
  assert.throws(() => uninstallRelease({installDir, dataDir}), /manifest mismatch/);
  fs.unlinkSync(path.join(current, 'unexpected.txt'));
  uninstallRelease({installDir, dataDir});
  assert.ok(!fs.existsSync(current) && fs.existsSync(dataDir));
  console.log('PASS: official source, cancel, invalid DLL, verified install, virtual sensors, rollback, update, manifest integrity, uninstall');
} finally {
  await stopTestAgent();
  if (app) await app.close().catch(() => {});
  fs.rmSync(temp, {recursive:true, force:true, maxRetries:20, retryDelay:200});
}
