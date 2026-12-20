// SPDX-License-Identifier: GPL-2.0-or-later
// Exercise the extracted Setup with disposable profiles and virtual LEDs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {connectRuntime} from '../desktop/runtime-client.mjs';
import {installRelease} from '../shared/install-release.mjs';
import {verifyPackage} from '../shared/portable-release.mjs';

const [setupExe, previous] = process.argv.slice(2).map(value => path.resolve(value));
if (!setupExe || !previous) throw Error('Usage: node scripts/test-setup-ui.mjs SETUP_EXE PREVIOUS_RELEASE');
const {_electron} = createRequire(import.meta.url)(process.env.RAYLOOM_PLAYWRIGHT_MODULE || 'playwright');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-setup-ui-'));
const output = process.env.RAYLOOM_SETUP_EVIDENCE
  ? path.resolve(process.env.RAYLOOM_SETUP_EVIDENCE)
  : path.resolve(import.meta.dirname, '../artifacts/setup-ui', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(output, {recursive: true});
const local = path.join(temp, 'Локальные данные');
const source = path.join(temp, 'Прежний профиль');
const first = {installDir: path.join(local, 'Programs', 'Rayloom'), dataDir: path.join(local, 'Rayloom')};
const priorLaunchLocal = path.join(temp, 'Данные предыдущего запуска');
const priorLaunch = {installDir: path.join(priorLaunchLocal, 'Programs', 'Rayloom'), dataDir: path.join(priorLaunchLocal, 'Rayloom')};
const prior = {installDir: path.join(temp, 'Прежняя программа'), dataDir: path.join(temp, 'Профиль обновления')};
const installedApp = path.join(prior.installDir, 'current', 'app');
const extract = path.join(temp, 'extract');
const installer = path.join(extract, '$PLUGINSDIR', 'installer');
const payload = path.join(installer, 'payload');
const setupHost = path.join(installer, 'setup-host');
const entry = path.join(installer, 'electron', 'setup-test-entry.cjs');
const request = path.join(installer, 'install-request.ini');
const receipt = path.join(installer, 'install-result.ini');
const taskbarDetails = path.join(temp, 'setup-taskbar.json');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const installedHash = target => hash(path.join(target.installDir, 'current', 'release.json'));
const report = {setupSHA256: hash(setupExe), physicalHardwareTested: false, checks: []};
const checked = message => { report.checks.push(message); console.log('PASS', message); };
const env = {...process.env, LOCALAPPDATA: local, RAYLOOM_MODE: 'virtual', RAYLOOM_USER_DATA: path.join(temp, 'wrong-profile'),
  RAYLOOM_TEST_TASKBAR_DETAILS: taskbarDetails};
for (const key of ['ELECTRON_RUN_AS_NODE', 'RAYLOOM_UI', 'RAYLOOM_UPDATE_TARGET', 'LUMEN_UI']) delete env[key];
let app, page;

async function until(label, read) {
  const deadline = Date.now() + 30000;
  do { const value = await read(); if (value) return value; await delay(100); } while (Date.now() < deadline);
  throw Error('Timed out waiting for ' + label);
}

async function open(fields, localAppData = local) {
  fs.rmSync(receipt, {force: true});
  fs.writeFileSync(request, '\uFEFF[Rayloom]\r\n' + Object.entries({SetupPath: setupExe, ...fields}).map(([key, value]) => key + '=' + value + '\r\n').join(''), 'utf16le');
  app = await _electron.launch({executablePath: path.join(setupHost, 'electron.exe'), args: [entry],
    env: {...env, LOCALAPPDATA: localAppData}});
  page = await app.firstWindow();
  page.setDefaultTimeout(25000);
}

async function complete(target, version = report.currentVersion) {
  const result = await until('automatic install receipt', () => fs.existsSync(receipt) && fs.readFileSync(receipt, 'utf16le'));
  assert.ok(result.includes('InstallDir=' + target.installDir + '\r\n'));
  assert.ok(result.includes('DataDir=' + target.dataDir + '\r\n'));
  assert.ok(result.includes('Version=' + version + '\r\n'));
  if (!page.isClosed()) await page.waitForEvent('close').catch(error => { if (!page.isClosed()) throw error; });
  await app.close();
  app = null;
  page = null;
}

const sceneName = 'Перенесённая сцена';
const layout = {version: 1, components: [], groups: [{id: 'all', name: 'Всё пространство', members: []}]};
const birth = new Map([
  [path.join('hardware', 'studio', 'layout.json'), JSON.stringify(layout)],
  [path.join('virtual', 'studio', 'scenes.json'), JSON.stringify([{name: sceneName, layout, config: {effect: 'wave', group: 'all', speed: 7}}])],
]);
const checkProfile = target => {
  for (const [file, expected] of birth) {
    assert.equal(fs.readFileSync(path.join(target.dataDir, file), 'utf8'), expected);
    assert.equal(fs.readFileSync(path.join(source, file), 'utf8'), expected);
  }
};

async function verifyProfileLaunch(name) {
  const screenshot = path.join(output, name + '-editor.png');
  execFileSync(path.join(prior.installDir, 'current', 'Rayloom.exe'), [], {
    windowsHide: true, stdio: 'ignore', timeout: 10000,
    env: {...env, RAYLOOM_SCREENSHOT: screenshot},
  });
  const owner = await until(name + ' profile agent', () => connectRuntime(installedApp, prior.dataDir, 'virtual', {launch: false}).catch(() => null));
  try {
    assert.ok((await owner.call('studio', {method: 'state'})).scenes.some(scene => scene.name === sceneName));
    assert.ok(!fs.existsSync(path.join(env.RAYLOOM_USER_DATA, 'runtime.json')));
    await until(name + ' editor screenshot', () => fs.existsSync(screenshot));
  } finally {
    try { await owner.call('shutdown'); } finally { owner.close(); }
  }
  await until(name + ' profile agent exit', () => !fs.existsSync(path.join(prior.dataDir, 'runtime.json')));
  checkProfile(prior);
}

try {
  report.previousVersion = verifyPackage(previous).version;
  const sevenZip = path.join(process.env.ProgramFiles, '7-Zip', '7z.exe');
  execFileSync(sevenZip, ['x', '-y', '-o' + extract, setupExe, '$PLUGINSDIR/installer/*'], {stdio: 'pipe', windowsHide: true});
  report.currentVersion = verifyPackage(payload).version;
  fs.cpSync(path.join(payload, 'electron'), setupHost, {recursive: true});
  const hostLog = path.join(setupHost, 'debug.log');
  fs.writeFileSync(hostLog, '[ERROR:crashpad] Test diagnostics next to the executable.\n');
  report.currentManifest = hash(path.join(payload, 'release.json'));
  report.previousManifest = hash(path.join(previous, 'release.json'));
  assert.notEqual(report.previousManifest, report.currentManifest);
  fs.writeFileSync(entry, "const {app,BrowserWindow}=require('electron');\n"
    + "app.getPreferredSystemLanguages=()=>['ru-RU'];\n"
    + "app.setPath('userData',require('node:path').join(process.env.LOCALAPPDATA,'Setup QA'));\n"
    + "const setAppDetails=BrowserWindow.prototype.setAppDetails;\n"
    + "BrowserWindow.prototype.setAppDetails=function(details){setAppDetails.call(this,details);"
    + "require('node:fs').writeFileSync(process.env.RAYLOOM_TEST_TASKBAR_DETAILS,JSON.stringify(details));};\n"
    + "require('./main.cjs');\n");
  const gameAuth = path.join(priorLaunch.dataDir, 'hardware/studio/game-auth.json');
  fs.mkdirSync(path.dirname(gameAuth), {recursive: true});
  fs.mkdirSync(path.join(priorLaunch.dataDir, 'Code Cache/js'), {recursive: true});
  const originalAuth = JSON.stringify({token: 'a'.repeat(48)});
  fs.writeFileSync(gameAuth, originalAuth);
  await open({}, priorLaunchLocal);
  assert.deepEqual(JSON.parse(fs.readFileSync(taskbarDetails, 'utf8')), {
    appIconPath: setupExe, appId: 'org.rayloom.setup', relaunchCommand: '"' + setupExe + '"', relaunchDisplayName: 'Rayloom Setup',
  });
  await complete(priorLaunch);
  assert.equal(installedHash(priorLaunch), report.currentManifest);
  assert.equal(fs.readFileSync(gameAuth, 'utf8'), originalAuth);
  checked('Setup adopted a previous launch without saved settings or layout and set the taskbar identity and icon');
  fs.mkdirSync(local, {recursive: true});
  for (const [file, bytes] of birth) {
    const absolute = path.join(source, file);
    fs.mkdirSync(path.dirname(absolute), {recursive: true});
    fs.writeFileSync(absolute, bytes);
  }
  fs.writeFileSync(path.join(source, 'app-settings.json'), JSON.stringify({mode: 'virtual', autoStart: false}));
  await open({SourceProfile: source});
  await page.getByRole('heading', {name: 'Устанавливаем Rayloom…'}).waitFor();
  assert.equal(await page.locator('html').getAttribute('lang'), 'ru');
  assert.equal(await page.getByRole('button').count(), 0);
  assert.equal(await page.locator('input').count(), 0);
  await page.waitForFunction(() => document.querySelector('img').naturalWidth > 0);
  const animation = await page.locator('.mark i').evaluate(el => getComputedStyle(el).animationName);
  assert.equal(animation, 'spectrum');
  await page.screenshot({path: path.join(output, 'setup.png')});
  await complete(first);
  assert.equal(installedHash(first), report.currentManifest);
  checkProfile(first);
  checked('Setup installed automatically to default per-user paths and migrated the profile without showing a form');

  installRelease({packageDir: previous, ...prior, sourceProfile: source});
  // Old Electron writes Crashpad diagnostics alongside its executable.
  const oldLog = path.join(prior.installDir, 'current', 'electron', 'debug.log');
  fs.writeFileSync(oldLog, '[ERROR:crashpad] Legacy installed Electron diagnostic.\n');
  const owner = await connectRuntime(installedApp, prior.dataDir, 'virtual');
  try {
    const snapshot = await until('previous virtual core', async () => {
      const state = await owner.call('snapshot');
      return state.status?.virtual && state.devices.length > 0 && state;
    });
    assert.equal(snapshot.mode, 'virtual');
    await open({InstallDir: prior.installDir, DataDir: prior.dataDir});
    await page.getByText('Завершите Rayloom и фоновый движок, затем повторите попытку.').waitFor();
    assert.equal(installedHash(prior), report.previousManifest);
    await page.screenshot({path: path.join(output, 'busy.png')});
    await owner.call('shutdown');
  } finally { owner.close(); }
  await until('previous agent exit', () => !fs.existsSync(path.join(prior.dataDir, 'runtime.json')));
  await page.getByRole('button', {name: 'Повторить'}).click();
  await complete(prior);
  assert.equal(installedHash(prior), report.currentManifest);
  assert.equal(hash(path.join(prior.installDir, 'previous', 'release.json')), report.previousManifest);
  checkProfile(prior);
  assert.ok(fs.existsSync(path.join(prior.installDir, 'previous', 'electron', 'debug.log')));
  checked('Setup refused to replace a running engine, then updated the installation with the legacy Electron debug.log');
  await verifyProfileLaunch('updated');
  checked('The updated launcher opened the same temporary profile and found its saved scene');
  const datedLogs = () => fs.readdirSync(prior.dataDir).filter(name => /^electron-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}-\d+\.log$/.test(name));
  const firstLog = await until('first dated Chromium log', () => datedLogs()[0]);
  await verifyProfileLaunch('updated-second');
  await until('new dated Chromium log', () => datedLogs().some(name => name !== firstLog));
  assert.equal(fs.existsSync(path.join(prior.installDir, 'current', 'electron', 'debug.log')), false);
  checked('Two real launches wrote different dated Chromium logs in the temporary user profile');

  await open({InstallDir: prior.installDir, DataDir: prior.dataDir, Operation: 'rollback'});
  await complete(prior, report.previousVersion);
  assert.equal(installedHash(prior), report.previousManifest);
  assert.equal(hash(path.join(prior.installDir, 'previous', 'release.json')), report.currentManifest);
  await verifyProfileLaunch('restored');
  checked('Explicit rollback automatically restored the previous manifest and the launcher opened the saved profile');
  assert.ok(fs.existsSync(hostLog));
  assert.equal(fs.existsSync(path.join(payload, 'electron', 'debug.log')),false);
  verifyPackage(payload);
  checked('A diagnostic file next to the Setup Electron executable did not alter the verified payload');
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.stack;
  process.exitCode = 1;
  console.error(error);
  if (page && !page.isClosed()) await page.screenshot({path: path.join(output, 'failure.png')}).catch(() => {});
} finally {
  fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log('Evidence:', output);
  try {
    const client = fs.existsSync(path.join(prior.dataDir, 'runtime.json'))
      ? await connectRuntime(installedApp, prior.dataDir, 'virtual', {launch: false}).catch(() => null) : null;
    if (client) { try { await client.call('shutdown'); } finally { client.close(); } }
    if (app) await app.close().catch(() => {});
    fs.rmSync(temp, {recursive: true, force: true, maxRetries: 25, retryDelay: 200});
  } catch (error) {
    report.cleanupError = error.message;
    fs.writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    throw error;
  }
}
