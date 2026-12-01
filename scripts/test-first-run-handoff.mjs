// SPDX-License-Identifier: GPL-2.0-or-later
// Exercise the packaged editor with two disposable owners and a simulated UAC handoff.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {receiveLines} from '../desktop/runtime-wire.mjs';

const [releasePath, evidence] = process.argv.slice(2);
if (process.platform !== 'win32' || !releasePath || !evidence) {
  throw Error('Usage on Windows: node scripts/test-first-run-handoff.mjs RELEASE_DIR EVIDENCE_DIR');
}
const release = path.resolve(releasePath);
const root = path.join(release, 'app');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-first-run-'));
const descriptor = path.join(profile, 'runtime.json');
const report = {simulatedWindowsConsent: true, physicalHardwareTested: false, checks: []};
const check = message => { report.checks.push(message); console.log('PASS', message); };
const {_electron} = createRequire(import.meta.url)(process.env.RAYLOOM_PLAYWRIGHT_MODULE || 'playwright');
const settings = {autoStart: false, elevatedStartup: false};
const previousPid = 101;
const nextPid = 202;
const layout = {version: 1, components: [], groups: [{id: 'all', name: 'Всё пространство', members: []}]};
const owners = [];
let app;

async function startOwner(pid, elevated) {
  const token = randomBytes(32).toString('hex');
  const state = {pid, mode: 'hardware', ready: true, settings};
  const sockets = new Set();
  const server = net.createServer(socket => {
    sockets.add(socket);
    socket.on('error', () => {});
    socket.on('close', () => sockets.delete(socket));
    receiveLines(socket, ({method, id, args, token: sentToken}) => {
      if (sentToken !== token) return socket.destroy();
      let result = {};
      if (method === 'hello' || method === 'runtime.state') result = state;
      if (method === 'snapshot') result = {mode: 'hardware', devices: [], plugins: [],
        status: {pluginsReady: true, detectionPercent: 100, virtual: false}};
      if (method === 'studio' && args.method === 'state') result = {mode: 'hardware', layout, plugins: [], running: false};
      if (method === 'studio' && args.method === 'hardware.status') result = {elevated, i2cBusCount: 2};
      if (method === 'core' && args.method === 'catalog') result = [];
      socket.write(JSON.stringify({id, result}) + '\n');
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const owner = {pid, publish: () => fs.writeFileSync(descriptor, JSON.stringify({
    version: 2, pid, port: server.address().port, token
  })), async close() {
    if (!server.listening) return;
    for (const socket of sockets) socket.destroy();
    await new Promise(resolve => server.close(resolve));
  }};
  owners.push(owner);
  return owner;
}

async function open() {
  const env = {...process.env, RAYLOOM_USER_DATA: profile, RAYLOOM_MODE: 'hardware', LOCALAPPDATA: profile};
  for (const key of ['ELECTRON_RUN_AS_NODE', 'RAYLOOM_UI', 'LUMEN_UI']) delete env[key];
  app = await _electron.launch({executablePath: path.join(release, 'electron', 'electron.exe'),
    args: [root], cwd: root, env});
  const page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  await page.waitForFunction(() => !!window.rayloom?.studio);
  return page;
}

fs.mkdirSync(evidence, {recursive: true});
try {
  const previous = await startOwner(previousPid, false);
  previous.publish();
  const page = await open();
  const wizard = page.getByRole('dialog', {name: 'Первый запуск Rayloom'});
  await wizard.waitFor();
  const memory = wizard.getByRole('checkbox', {name: 'Использовать подсветку оперативной памяти'});
  const startup = wizard.getByRole('checkbox', {name: 'Запускать подсветку вместе с Windows'});
  assert.equal(await memory.isChecked(), false);
  assert.equal(await startup.isChecked(), false);
  await app.evaluate(() => {
    const childProcess = process.getBuiltinModule('node:child_process');
    const custom = process.getBuiltinModule('node:util').promisify.custom;
    const original = childProcess.execFile;
    childProcess.execFile = function (...args) { return original.apply(this, args); };
    childProcess.execFile[custom] = (file, args, ...rest) => {
      if (!args.some(arg => arg.endsWith('start-elevated-agent.ps1'))) return original[custom](file, args, ...rest);
      if (!args.includes('StartOnce') || !args.includes('-Restart')) throw Error('Wrong handoff operation');
      return new Promise(resolve => { globalThis.testElevation = outcome => {
        globalThis.testElevation = undefined;
        resolve({stdout: JSON.stringify(outcome)});
      }; });
    };
  });
  await memory.check();
  const continueButton = wizard.getByRole('button', {name: 'Продолжить'});
  const waitForConsent = async () => {
    await continueButton.click();
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await app.evaluate(() => Boolean(globalThis.testElevation))) return;
      await delay(50);
    }
    throw Error('Permission request did not reach the simulated Windows worker');
  };
  await waitForConsent();
  await app.evaluate(() => globalThis.testElevation({ok: false, cancelled: true}));
  await wizard.getByRole('alert').getByText(/Запрос Windows отменён/).waitFor();
  assert.equal((await page.evaluate(() => window.rayloom.studio('runtime.status'))).pid, previousPid);
  check('fresh packaged editor offers both options and a cancelled request keeps the original owner');

  await waitForConsent();
  await previous.close();
  await app.evaluate(() => globalThis.testElevation({ok: false, outcomeUnknown: true,
    error: 'Фоновый движок недоступен'}));
  await delay(450);
  assert.equal(await wizard.isVisible(), true);
  assert.equal(await wizard.getByRole('alert').count(), 0);
  assert.equal((await page.evaluate(() => window.rayloom.studio('runtime.status'))).changing, true);
  const replacement = await startOwner(nextPid, true);
  replacement.publish();
  await wizard.waitFor({state: 'hidden'});
  const current = await page.evaluate(() => window.rayloom.studio('runtime.status'));
  assert.equal(current.pid, nextPid);
  assert.equal(current.hardware.elevated, true);
  assert.equal(current.settings.autoStart, false);
  assert.equal(await page.getByText('Фоновый движок недоступен', {exact: true}).count(), 0);
  check('old owner disconnect and delayed elevated owner recover through the real Electron IPC');

  await app.close();
  app = undefined;
  const restarted = await open();
  assert.deepEqual(await restarted.evaluate(() => window.rayloom.studio('first-run.status')), {pending: false});
  assert.equal(await restarted.getByRole('dialog', {name: 'Первый запуск Rayloom'}).count(), 0);
  check('completed first-run choices persist across a new editor process');
} finally {
  if (app) await app.close();
  for (const owner of owners) await owner.close();
  fs.writeFileSync(path.join(evidence, 'first-run-handoff.json'), JSON.stringify(report, null, 2) + '\n');
  // The caller cleans the known temporary parent after all packaged checks finish.
}

