// SPDX-License-Identifier: GPL-2.0-or-later
// Run the shipped Electron renderer and native core with a fresh virtual profile.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {connectRuntime} from '../desktop/runtime-client.mjs';
import {verifyPackage} from '../shared/portable-release.mjs';

if (!process.argv[2]) throw Error('Usage: node scripts/test-portable-workspace.mjs PATH_TO_PORTABLE_RELEASE');
const release = path.resolve(process.argv[2]);
const manifest = verifyPackage(release);
const root = path.join(release, 'app');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-workspace-acceptance-'));
const output = path.resolve(import.meta.dirname, '../artifacts/portable-workspace', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(output, {recursive:true});
const report = {
  version:manifest.version, manifestSHA256:createHash('sha256').update(fs.readFileSync(path.join(release,'release.json'))).digest('hex'),
  release, profile, mode:'virtual', physicalHardwareTested:false, checks:[], rendererErrors:[]
};
const {_electron} = createRequire(import.meta.url)(process.env.RAYLOOM_PLAYWRIGHT_MODULE || 'playwright');
const apps = [];
let page;
const checked = name => { report.checks.push(name); console.log('PASS', name); };
const readStudio = () => page.evaluate(() => window.rayloom.studio('state'));
const readRuntime = () => page.evaluate(() => window.rayloom.studio('runtime.state'));
const sceneName = 'Вечерняя волна';
const groupField = () => page.getByRole('combobox', {name:'Группа подсветки', exact:true});
const speedField = () => page.getByRole('region',{name:'Настройки эффекта Волна'}).getByRole('slider',{name:'Скорость'});
const sceneList = () => page.getByRole('complementary',{name:'Основная навигация'}).getByRole('button',{name:'Сцены'}).click();
const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } };

async function waitFor(label, read, timeout = 20000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    const value = await read();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label);
}

async function openEditor() {
  const env = {...process.env, RAYLOOM_MODE:'virtual', RAYLOOM_USER_DATA:profile};
  for (const key of ['ELECTRON_RUN_AS_NODE','RAYLOOM_UI','LUMEN_UI','RAYLOOM_SCREENSHOT','LUMEN_SCREENSHOT']) delete env[key];
  const app = await _electron.launch({executablePath:path.join(release,'electron/electron.exe'), args:[root], cwd:root, env});
  apps.push(app);
  page = await app.firstWindow();
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => report.rendererErrors.push(error.message));
  await page.locator('[data-ui="mantine"]').waitFor();
  assert.equal(await app.evaluate(({app}) => app.getPath('userData')), profile);
  const snapshot = await waitFor('virtual device detection', async () => {
    const info = await page.evaluate(() => window.rayloom.snapshot());
    assert.equal(info.mode, 'virtual');
    if (info.error) throw Error(info.error);
    return info.status?.virtual && info.status.pluginsReady && info.devices.length && info;
  });
  await waitFor('visible target', () => groupField().inputValue());
  report.display = await page.evaluate(() => ({width:innerWidth, height:innerHeight, devicePixelRatio}));
  report.devices = snapshot.devices.map(({name, ledCount, zoneCount}) => ({name, ledCount, zoneCount}));
  return app;
}

try {
  const original = await openEditor();
  assert.equal((await readStudio()).scenes.length, 0);
  const group = (await readStudio()).layout.groups.find(group => group.id === 'all');
  assert.equal(await groupField().inputValue(), group.name);
  await page.getByRole('button',{name:'Все эффекты',exact:true}).click();
  const library = page.getByRole('dialog',{name:'Все эффекты'});
  await library.getByRole('tab',{name:'Все',exact:true}).click();
  await library.locator('[data-effect="wave"]').click();
  await speedField().focus();
  await speedField().press('End');
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  const applied = await waitFor('applied effect and frames', async () => {
    const state = await readStudio();
    return state.running && state.current.effect === 'wave' && state.current.speed === 10
      && state.current.group === 'all' && state.metrics.frames > 1 && state;
  });
  await page.getByText('Подсветка работает',{exact:true}).waitFor();
  assert.equal(await speedField().getAttribute('aria-valuenow'), '10');
  await page.screenshot({path:path.join(output,'applied.png')});
  checked('UX-N1: first workspace applies Wave at speed 10 to all devices');
  await sceneList();
  await page.getByRole('textbox',{name:'Название пространственной сцены'}).fill(sceneName);
  await page.getByRole('button',{name:'Сохранить текущую сцену'}).click();
  await page.getByText(sceneName,{exact:true}).waitFor();
  const saved = (await readStudio()).scenes.find(scene => scene.name === sceneName);
  assert.deepEqual(saved.config, applied.current);
  report.scene = {name:saved.name,effect:saved.config.effect,speed:saved.config.speed,group:saved.config.group,groupLabel:group.name};
  const before = await readRuntime();
  const editorPids = await original.evaluate(({app}) => app.getAppMetrics().map(({pid}) => pid));
  await page.getByRole('button',{name:'Закрыть редактор, оставить подсветку'}).click();
  await waitFor('first editor processes to exit', () => editorPids.every(pid => !alive(pid)));
  const client = await connectRuntime(root,profile,'virtual',{launch:false});
  try {
    const first = await client.call('studio',{method:'state'});
    const next = await waitFor('frames after closing', async () => {
      const current = await client.call('studio',{method:'state'});
      return current.metrics.frames >= first.metrics.frames + 5 && current;
    });
    assert.ok(next.running);
    assert.deepEqual(next.current, saved.config);
    report.framesWithoutEditor = [first.metrics.frames,next.metrics.frames];
  } finally { client.close(); }
  checked('UX-S4: all editor processes exited while saved configuration continued rendering');
  const reopened = await openEditor();
  const after = await readRuntime();
  assert.equal(after.pid,before.pid);
  assert.equal(after.corePid,before.corePid);
  report.engine = {agent:after.pid,core:after.corePid};
  await page.getByText('Подсветка работает',{exact:true}).waitFor();
  assert.equal(await groupField().inputValue(),group.name);
  await waitFor('restored speed field', async () => (await speedField().getAttribute('aria-valuenow')) === '10');
  const restored = await readStudio();
  assert.deepEqual(restored.current, saved.config);
  assert.deepEqual(restored.scenes.find(scene => scene.name === sceneName), saved);
  await page.screenshot({path:path.join(output,'reopened.png')});
  await sceneList();
  await page.getByText(sceneName,{exact:true}).waitFor();
  await page.screenshot({path:path.join(output,'saved-scene.png')});
  checked('UX-S4: reopened editor displayed restored effect, parameter, target and saved scene');
  const reopenedPids = await reopened.evaluate(({app}) => app.getAppMetrics().map(({pid}) => pid));
  await page.evaluate(() => { void window.rayloom.window('quit'); });
  await waitFor('explicit full shutdown', () => [...reopenedPids,before.pid,before.corePid].every(pid => !alive(pid)) && !fs.existsSync(path.join(profile,'runtime.json')));
  checked('Explicit full-quit IPC stopped the UI, agent and core');
  assert.deepEqual(report.rendererErrors,[]);
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.stack;
  process.exitCode = 1;
  console.error(error);
  if (page && !page.isClosed()) {
    fs.writeFileSync(path.join(output,'failure-dom.txt'),await page.locator('body').ariaSnapshot().catch(() => ''));
    await page.screenshot({path:path.join(output,'failure.png')}).catch(() => {});
  }
} finally {
  try {
    if (fs.existsSync(path.join(profile,'runtime.json'))) {
      const client = await connectRuntime(root,profile,'virtual',{launch:false});
      try { await client.call('shutdown'); } finally { client.close(); }
    }
    for (const app of apps) await app.close();
  } finally {
    fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
    console.log('Evidence:',output);
  }
}
