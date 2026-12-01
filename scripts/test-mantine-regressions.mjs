// SPDX-License-Identifier: GPL-2.0-or-later
// Exercise the source renderer through Vite with a disposable browser and a mock Electron bridge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)(process.env.RAYLOOM_PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(import.meta.dirname, '..');
process.chdir(fs.realpathSync(root));
const temp = fs.realpathSync(os.tmpdir());
const cache = fs.mkdtempSync(path.join(temp, 'rayloom-renderer-test-'));
const evidence = process.env.RAYLOOM_UI_EVIDENCE;
const pageErrors = [];
let server, browser, url;

async function open(platform, width, pendingFirstRun=false) {
  const page = await browser.newPage({ locale: 'ru-RU', viewport: { width, height: 900 } });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(({platform,pendingFirstRun}) => {
    const fixture = { mode: 'hardware', provider: 'missing', sensors: 0, hostAvailable: false, actions: [], shouldFail: true,
      firstRun:sessionStorage.getItem('first-run-done')!=='yes'&&pendingFirstRun, firstRunChoices:[], cancelPermission:pendingFirstRun };
    window.fixture = fixture;
    fixture.updateListeners=new Set();
    fixture.updateResult={status:'current'};
    const empty = { version: 1, components: [], groups: [{ id: 'all', name: 'Всё пространство', members: [] }] };
    window.rayloom = {
      platform,
      snapshot: async () => ({
        mode: fixture.mode,
        status: { pluginsReady: true, virtual: fixture.mode === 'virtual', detectionPercent: 100 },
        devices: [],
        plugins: [{ id: 'org.openrgb.openrgbhardwaresyncplugin', loaded: true }],
      }),
      studio: async (method, options) => {
        if(method==='runtime.status')return {ready:true,mode:fixture.mode,settings:{autoStart:false},hardware:{elevated:false}};
        if(method==='first-run.status')return {pending:fixture.firstRun};
        if(method==='first-run.complete'){
          fixture.firstRunChoices.push(options);
          if(options.memory&&fixture.cancelPermission)throw Error('Запрос Windows отменён.');
          fixture.firstRun=false;
          sessionStorage.setItem('first-run-done','yes');
          return {pending:false};
        }
        return { mode: fixture.mode, layout: empty, plugins: [], running: false };
      },
      effects: async method => method === 'catalog' ? [] : {},
      onUpdateAvailable: callback => {
        fixture.updateListeners.add(callback);
        return () => fixture.updateListeners.delete(callback);
      },
      update: async action => {
        if(action==='check')return fixture.updateResult;
        fixture.actions.push(action);
        return {status:'opened'};
      },
      plugin: async id => {
        if (id !== 'hardware-sync') return {};
        if (!fixture.hostAvailable && fixture.mode === 'hardware') {
          throw Error("Error invoking remote method 'rayloom:plugin': Error: LibreHardwareMonitor provider is unavailable");
        }
        return {
          measures: [], virtual: fixture.mode === 'virtual', running: false,
          hardware: Array.from({ length: fixture.mode === 'virtual' ? 1 : fixture.sensors }, () => ({
            name: 'Тестовый CPU', features: [{ name: 'Температура' }],
          })),
        };
      },
      sensorProvider: async action => {
        if (action === 'status') return fixture.provider;
        fixture.actions.push(action);
        if (action === 'download-install') {
          if (fixture.shouldFail) throw Error('Не удалось скачать библиотеку OpenRGB.');
          fixture.provider = 'installed';
        } else if (action === 'activate') {
          fixture.hostAvailable = true;
          fixture.sensors = 1;
        }
        return fixture.provider;
      },
      window: async action => {
        fixture.actions.push(action);
        return { maximized: action === 'maximize', fullscreen: false, visible: true, minimized: action === 'minimize' };
      },
    };
  }, {platform,pendingFirstRun});
  await page.goto(url);
  await page.getByRole('heading', { name: 'Мой стол' }).waitFor();
  await page.waitForFunction(() => document.querySelector('.ray-window-bar img')?.naturalWidth > 0);
  return page;
}

async function titlebar(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.ray-window-bar');
    const drag = bar.querySelector('.window-drag');
    const controls = bar.querySelector('.window-controls');
    const brand = bar.querySelector('.ray-wordmark');
    const navigation = document.querySelector('.ray-navigation');
    const content = document.querySelector('.ray-content');
    const rect = element => element.getBoundingClientRect().toJSON();
    const region = element => getComputedStyle(element).getPropertyValue('app-region');
    return {
      bar: rect(bar), brand: rect(brand), navigation: rect(navigation), content: rect(content),
      controls: rect(controls), dragRegion: region(drag), controlsRegion: region(controls),
      matchingBackground: getComputedStyle(brand).backgroundColor === getComputedStyle(navigation).backgroundColor,
      wordmarks: document.querySelectorAll('img[alt=Rayloom]').length,
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
}

function assertWindowsTitlebar(bounds) {
  assert.equal(bounds.bar.top, 0);
  assert.equal(bounds.bar.bottom, bounds.navigation.top);
  assert.equal(bounds.brand.left, bounds.navigation.left);
  assert.equal(bounds.brand.right, bounds.navigation.right);
  assert.equal(bounds.content.left, bounds.navigation.right);
  assert.equal(bounds.content.top, bounds.navigation.top);
  assert.equal(bounds.dragRegion, 'drag');
  assert.equal(bounds.controlsRegion, 'no-drag');
  assert.ok(bounds.controls.left > bounds.brand.right);
  assert.equal(bounds.matchingBackground, true);
  assert.equal(bounds.wordmarks, 1);
  assert.equal(bounds.overflow, false);
}

try {
  server = await createServer({
    root, cacheDir: cache, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false, open: false, watch: null },
  });
  await server.listen();
  url = server.resolvedUrls.local[0];
  const executablePath = process.env.RAYLOOM_TEST_BROWSER;
  browser = await chromium.launch({ executablePath });
  const page = await open('win32', 1440);
  for (const width of [1440, 1100, 880]) {
    await page.setViewportSize({ width, height: 900 });
    assertWindowsTitlebar(await titlebar(page));
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Развернуть или восстановить окно' }).click();
  await page.getByRole('button', { name: 'Свернуть окно' }).click();
  assert.deepEqual(await page.evaluate(() => window.fixture.actions), ['maximize', 'minimize']);
  if (evidence) await page.screenshot({ path: path.join(evidence, 'titlebar.png') });
  console.log('PASS Windows titlebar joins the sidebar at three widths and the window controls remain clickable');

  const nav = page.getByRole('complementary', { name: 'Основная навигация' });
  await nav.getByRole('button', { name: 'Расширения', exact: true }).click();
  await page.getByText('Нужна библиотека', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Настроить: Свет по датчикам' }).click();
  await page.getByText('Для подсветки по температуре и нагрузке нужна библиотека OpenRGB.').waitFor();
  assert.equal(await page.getByText('LibreHardwareMonitor provider is unavailable').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Добавить правило' }).count(), 0);
  const install = page.getByRole('button', { name: 'Установить библиотеку' });
  await install.click();
  await page.getByRole('alert').getByText('Не удалось скачать библиотеку OpenRGB.').waitFor();
  await page.getByRole('button', { name: 'Выбрать скачанную DLL' }).waitFor();
  await page.evaluate(() => { window.fixture.shouldFail = false; });
  await install.click();
  await page.getByText('Библиотека установлена, но датчики не подключились.').waitFor();
  if (evidence) await page.screenshot({ path: path.join(evidence, 'sensor-retry.png') });
  await page.getByRole('button', { name: 'Подключить датчики' }).click();
  await page.getByText('Библиотека подключена.', { exact: true }).waitFor();
  const add = page.getByRole('button', { name: 'Добавить правило' });
  await add.waitFor();
  assert.equal(await add.isEnabled(), true);
  await page.evaluate(() => { window.fixture.sensors = 0; });
  await page.getByText('Windows не вернула доступных датчиков.').waitFor();
  assert.equal(await add.isEnabled(), false);
  await page.evaluate(() => { window.fixture.mode = 'virtual'; });
  await page.getByText('Проверенная библиотека установлена.', { exact: true }).waitFor();
  await page.getByText('Тестовый датчик: 50%', { exact: false }).waitFor();
  assert.equal(await add.isEnabled(), true);
  assert.deepEqual(await page.evaluate(() => window.fixture.actions.slice(2)), ['download-install', 'download-install', 'activate']);
  console.log('PASS missing provider, failed download, retry, unavailable installed provider, zero real sensors and virtual mode');

  const first = await open('win32', 1280, true);
  const wizard = first.getByRole('dialog',{name:'Первый запуск Rayloom'});
  const memory = wizard.getByRole('checkbox',{name:'Использовать подсветку оперативной памяти'});
  const startup = wizard.getByRole('checkbox',{name:'Запускать подсветку вместе с Windows'});
  await wizard.waitFor();
  assert.equal(await memory.isChecked(),false);
  assert.equal(await startup.isChecked(),false);
  if(evidence)await first.screenshot({path:path.join(evidence,'first-run.png')});
  await memory.check();
  assert.equal(await startup.isChecked(),false);
  await wizard.getByRole('button',{name:'Продолжить'}).click();
  await wizard.getByRole('alert').getByText('Запрос Windows отменён.').waitFor();
  await memory.uncheck();
  await startup.check();
  await wizard.getByRole('button',{name:'Продолжить'}).click();
  await wizard.waitFor({state:'hidden'});
  assert.deepEqual(await first.evaluate(()=>window.fixture.firstRunChoices),[
    {memory:true,autoStart:false},{memory:false,autoStart:true},
  ]);
  await first.reload();
  await first.waitForFunction(()=>window.fixture?.firstRun===false);
  assert.equal(await wizard.count(),0);
  console.log('PASS first opening: independent options, cancelled Windows consent, save without a repeat');

  const skipped = await open('win32',1280,true);
  const skipWizard = skipped.getByRole('dialog',{name:'Первый запуск Rayloom'});
  await skipWizard.getByRole('checkbox',{name:'Использовать подсветку оперативной памяти'}).check();
  await skipWizard.getByRole('checkbox',{name:'Запускать подсветку вместе с Windows'}).check();
  await skipWizard.getByRole('button',{name:'Пропустить'}).click();
  await skipWizard.waitFor({state:'hidden'});
  assert.deepEqual(await skipped.evaluate(()=>window.fixture.firstRunChoices),[{memory:false,autoStart:false}]);
  console.log('PASS skipping first run applies neither option');

  const languagePage = await open('win32', 1280);
  await languagePage.locator('.studio-nav').getByRole('button',{name:'Настройки',exact:true}).click();
  await languagePage.getByRole('combobox',{name:'Язык',exact:true}).click();
  await languagePage.getByRole('option',{name:'English',exact:true}).click();
  await languagePage.getByRole('heading',{name:'Updates',exact:true}).waitFor();
  await languagePage.reload();
  await languagePage.locator('.studio-nav').getByRole('button',{name:'Settings',exact:true}).waitFor();
  assert.equal(await languagePage.locator('html').getAttribute('lang'),'en');
  console.log('PASS language picker persists the English navigation and update screen');
  await languagePage.evaluate(()=>{
    const fixture=window.fixture;
    fixture.updateResult={status:'available',current:'1.0.5',latest:'1.0.6',kind:'release-page'};
    for(const notify of fixture.updateListeners)notify(fixture.updateResult);
  });
  const notification=languagePage.getByRole('alert').filter({hasText:'Rayloom 1.0.6 is available'});
  await notification.getByRole('button',{name:'Updates',exact:true}).click();
  await languagePage.getByRole('button',{name:'View release on GitHub'}).click();
  assert.ok(await languagePage.evaluate(()=>window.fixture.actions.includes('open-release')));
  console.log('PASS stable release notification offers the correct action for a portable copy');

  const mac = await open('darwin', 1100, true);
  const macTitlebar = await titlebar(mac);
  assert.equal(await mac.getByRole('dialog',{name:'Первый запуск Rayloom'}).count(),0);
  assert.equal(macTitlebar.controls.left, 0);
  assert.ok(macTitlebar.controls.right <= macTitlebar.brand.left);
  assert.equal(macTitlebar.controlsRegion, 'no-drag');
  assert.equal(await mac.getByRole('button', { name: 'Скрыть в трей' }).count(), 0);
  assert.deepEqual(pageErrors, []);
  console.log('PASS macOS controls remain on the left');
} finally {
  await browser?.close();
  await server?.close();
  assert.equal(path.dirname(fs.realpathSync(cache)), temp);
  fs.rmSync(cache, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
