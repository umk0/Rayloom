// SPDX-License-Identifier: GPL-2.0-or-later
// Observe a packaged runtime without an editor or physical RGB devices.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {connectRuntime} from '../desktop/runtime-client.mjs';
import {verifyPackage} from '../shared/portable-release.mjs';
import {discoverLayout} from '../shared/spatial.mjs';

const [source, seconds = '120', phase] = process.argv.slice(2);
const effects = ['aurora', 'openrgb:RainbowWave', 'canvas'];
const phaseSeconds = Number(seconds);
assert(process.platform === 'win32' && source && Number.isInteger(phaseSeconds) &&
  phaseSeconds >= 3 && phaseSeconds <= 3600 && (!phase || effects.includes(phase)),
  'Usage: node scripts/test-runtime-soak.mjs <setup-exe|release-dir> [seconds-per-effect] [effect]');
const input = path.resolve(source);
const setup = fs.statSync(input).isDirectory() ? null : input;
let setupSHA256;
if (setup) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(setup)) hash.update(chunk);
  setupSHA256 = hash.digest('hex');
  assert.equal(fs.readFileSync(setup + '.sha256', 'utf8').trim(), `${setupSHA256} *${path.basename(setup)}`);
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rayloom-soak-'));
const output = path.resolve(import.meta.dirname, '../artifacts/runtime-soak', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(output, {recursive: true});
const profile = path.join(temp, 'profile');
const descriptor = path.join(profile, 'runtime.json');
const packageDir = setup ? path.join(temp, '$PLUGINSDIR', 'installer', 'payload') : input;
const app = path.join(packageDir, 'app');
const reportFile = path.join(output, 'report.json');
const report = {setupSHA256, phaseSeconds, physicalHardwareTested: false, phases: []};
const saveReport = () => fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
const sampleSeconds = Math.min(15, Math.floor(phaseSeconds / 3));
const powershell = path.join(process.env.WINDIR, 'System32/WindowsPowerShell/v1.0/powershell.exe');
const defaultConfig = {group: 'all', brightness: 100, speed: 4, fps: 60};
const canvasSource = `<!doctype html><canvas id="effect" width="128" height="128"></canvas><script>
const graphics = document.getElementById('effect').getContext('2d');
function draw(time) {
  graphics.fillStyle = 'hsl(' + (time / 20 % 360) + ' 90% 48%)';
  graphics.fillRect(0, 0, 128, 128);
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
</script>`;
let client;

async function until(label, operation, timeout = 20000) {
  const end = performance.now() + timeout;
  do {
    const result = await operation();
    if (result) return result;
    await delay(100);
  } while (performance.now() < end);
  throw Error('Timed out: ' + label);
}

function processMetrics(pids) {
  assert(pids.every(pid => Number.isSafeInteger(pid) && pid > 0), 'Invalid runtime process ID');
  const command = `@(Get-Process -Id ${pids.join(',')} -ErrorAction Stop | Select-Object Id,WorkingSet64,PrivateMemorySize64,CPU) | ConvertTo-Json -Compress`;
  return Object.fromEntries(JSON.parse(execFileSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', command],
    {encoding: 'utf8', windowsHide: true, timeout: 10000})).map(item => [item.Id, {
    workingSetBytes: item.WorkingSet64, privateBytes: item.PrivateMemorySize64, cpuSeconds: item.CPU
  }]));
}

async function readSample(usesCanvas) {
  const runtime = await client.call('runtime.state');
  assert.equal(runtime.mode, 'virtual');
  assert.equal(runtime.ready, true, runtime.error);
  assert.equal(runtime.htmlRenderer, usesCanvas);
  const studio = await client.call('studio', {method: 'state'});
  assert(studio.running && studio.metrics.frames > 0 && !studio.error, `No active output: ${studio.error ?? studio.metrics.frames}`);
  const snapshot = await client.call('snapshot');
  assert(snapshot.status?.virtual === true && snapshot.devices[0]?.colors?.some(color => color !== 0), 'No lit virtual LEDs');
  const metrics = processMetrics([runtime.pid, runtime.corePid, ...(usesCanvas ? [runtime.canvasPid] : [])]);
  return {
    at: new Date().toISOString(), frames: studio.metrics.frames, sourceFrames: studio.metrics.sourceFrames,
    colors: createHash('sha256').update(JSON.stringify(snapshot.devices[0].colors)).digest('hex'),
    agent: {pid: runtime.pid, ...metrics[runtime.pid], heapUsedBytes: runtime.memory.heapUsed,
      heapTotalBytes: runtime.memory.heapTotal, externalBytes: runtime.memory.external, arrayBufferBytes: runtime.memory.arrayBuffers},
    core: {pid: runtime.corePid, ...metrics[runtime.corePid]},
    ...(usesCanvas ? {canvas: {pid: runtime.canvasPid, ...metrics[runtime.canvasPid]}} : {})
  };
}

async function stop() {
  if (!client) client = await connectRuntime(app, profile, 'virtual', {launch: false});
  await client.call('shutdown');
  client.close();
  client = undefined;
  await until('runtime exited', () => !fs.existsSync(descriptor));
}

try {
  if (setup) execFileSync(path.join(process.env.ProgramFiles, '7-Zip/7z.exe'), ['x', '-y', '-o' + temp, setup],
    {windowsHide: true, stdio: 'pipe', timeout: 120000});
  const manifest = verifyPackage(packageDir);
  report.version = manifest.version;
  report.manifestSHA256 = createHash('sha256').update(fs.readFileSync(path.join(packageDir, 'release.json'))).digest('hex');
  client = await connectRuntime(app, profile, 'virtual');
  await until('virtual runtime ready', async () => (await client.call('runtime.state')).ready, 95000);
  const initial = await client.call('snapshot');
  assert.equal(initial.status?.virtual, true);
  const {layout} = discoverLayout(initial.devices);
  layout.components[0].name = 'Soak test strip';
  await client.call('studio', {method: 'save', args: {layout}});

  for (const effect of phase ? [phase] : effects) {
    const usesCanvas = effect === 'canvas';
    console.log('START', effect);
    if (usesCanvas) await client.call('canvas', {method: 'play', args: {name: 'Soak color sweep', source: canvasSource, config: defaultConfig}});
    else await client.call('studio', {method: 'play', args: {config: {...defaultConfig, effect}}});
    await until(effect + ' drew a frame', async () => (await client.call('studio', {method: 'state'})).metrics.frames > 0);
    await delay(300);
    const first = await readSample(usesCanvas);
    const phase = {effect, samples: [first]};
    report.phases.push(phase);
    saveReport();

    for (let elapsed = 0; elapsed < phaseSeconds;) {
      const dwell = Math.min(sampleSeconds, phaseSeconds - elapsed);
      client.close();
      client = undefined;
      await delay(dwell * 1000);
      client = await connectRuntime(app, profile, 'virtual', {launch: false});
      const sample = await readSample(usesCanvas);
      const previous = phase.samples.at(-1);
      assert(sample.frames > previous.frames, 'No confirmed frames while disconnected');
      for (const process of ['agent', 'core', ...(usesCanvas ? ['canvas'] : [])]) {
        assert.equal(sample[process].pid, first[process].pid, `${process} restarted during ${effect}`);
      }
      phase.samples.push(sample);
      saveReport();
      elapsed += dwell;
    }
    assert(new Set(phase.samples.map(sample => sample.colors)).size > 1, 'The output remained static');
    console.log('PASS', effect, phase.samples.at(-1).frames - first.frames, 'confirmed frames');
  }

  if (!phase || phase === 'canvas') {
    const before = report.phases.at(-1).samples.at(-1);
    await stop();
    client = await connectRuntime(app, profile, 'virtual');
    await until('saved Canvas restored', async () => {
      const state = await client.call('runtime.state');
      return state.ready && state.htmlRenderer && (await client.call('canvas', {method: 'state'})).name === 'Soak color sweep';
    }, 95000);
    await delay(500);
    report.restored = await readSample(true);
    assert.notEqual(report.restored.agent.pid, before.agent.pid);
    assert.equal((await client.call('studio', {method: 'state'})).layout.components[0].name, 'Soak test strip');
  }
  await stop();
  report.passed = true;
} catch (error) {
  report.passed = false;
  report.error = error.stack;
  console.error(error);
  process.exitCode = 1;
} finally {
  if (fs.existsSync(descriptor)) {
    try {await stop();} catch (error) {report.cleanupError = error.message;}
  }
  if (fs.existsSync(descriptor)) report.retainedTestDirectory = temp;
  else {
    assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
    assert(path.basename(temp).startsWith('rayloom-soak-'));
    fs.rmSync(temp, {recursive: true, force: true, maxRetries: 3, retryDelay: 300});
  }
  saveReport();
  console.log('Report:', reportFile);
}
