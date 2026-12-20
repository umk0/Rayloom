// SPDX-License-Identifier: GPL-2.0-or-later
const { app, dialog } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const payload = path.join(root, 'payload');
const packagedNode = path.join(payload, 'app', 'runtime', 'node', 'node.exe');
const releaseScript = path.join(payload, 'app', 'shared', 'install-release.mjs');
const requestFile = path.join(root, 'install-request.ini');
const resultFile = path.join(root, 'install-result.ini');
const updateRequest = process.env.RAYLOOM_UPDATE_TARGET;
delete process.env.RAYLOOM_UPDATE_TARGET;
const { openLauncher } = require(path.join(payload, 'app', 'desktop', 'launcher', 'window.cjs'));
const runFile = promisify(execFile);
const setupAppId = 'org.rayloom.setup';

function readRequest() {
  if (!fs.existsSync(requestFile)) return {};
  const fields = fs.readFileSync(requestFile, 'utf16le').split(/\r?\n/);
  return Object.fromEntries(fields.flatMap(line => {
    const match = line.match(/^(InstallDir|DataDir|SourceProfile|Operation|SetupPath)=(.*)$/);
    return match ? [[match[1], match[2]]] : [];
  }));
}

function canChooseProfile(request) {
  if (updateRequest || request.SourceProfile || request.Operation) return false;
  const local=process.env.LOCALAPPDATA;
  if(!local||!path.isAbsolute(local))return false;
  const profile=path.join(local,'Rayloom');
  const existing=request.InstallDir||path.join(local,'Programs','Rayloom');
  return !fs.existsSync(path.join(existing,'rayloom-install.json'))&&
    (!fs.existsSync(profile)||fs.readdirSync(profile).length===0);
}

function getTaskbarDetails() {
  const taskbar = { appId: setupAppId };
  let setupPath;
  try { setupPath = readRequest().SetupPath; } catch { return taskbar; }
  if (setupPath && path.isAbsolute(setupPath) && path.extname(setupPath).toLowerCase() === '.exe'
      && !/["\r\n]/.test(setupPath) && fs.existsSync(setupPath)) {
    taskbar.appIconPath = setupPath;
    taskbar.relaunchCommand = `"${setupPath}"`;
    taskbar.relaunchDisplayName = 'Rayloom Setup';
  }
  return taskbar;
}

async function selectInstallation(request, version) {
  if (updateRequest) {
    const target = JSON.parse(updateRequest);
    if (target.requestedVersion !== version) throw Error('The Setup version does not match the selected update.');
    const { verifyUpdateTarget } = await import(pathToFileURL(releaseScript).href);
    return { ...verifyUpdateTarget(target), operation: 'install', phase: 'updating' };
  }

  const local = process.env.LOCALAPPDATA;
  if (!local || !path.isAbsolute(local)) throw Error('Windows Local AppData was not found.');
  const options = { installDir: path.join(local, 'Programs', 'Rayloom'), dataDir: path.join(local, 'Rayloom') };
  if (request.InstallDir && request.DataDir && path.isAbsolute(request.InstallDir) && path.isAbsolute(request.DataDir)
    && fs.existsSync(path.join(request.InstallDir, 'rayloom-install.json'))) {
    const { resolveUpdateTarget } = await import(pathToFileURL(releaseScript).href);
    const recorded = resolveUpdateTarget(path.join(request.InstallDir, 'current', 'app'), request.DataDir);
    options.installDir = recorded.installDir;
    options.dataDir = recorded.dataDir;
  }

  const installed = fs.existsSync(path.join(options.installDir, 'rayloom-install.json'));
  const rollback = request.Operation === 'rollback';
  return {
    ...options,
    sourceProfile: request.SourceProfile || '',
    operation: rollback ? 'rollback' : 'install',
    phase: rollback ? 'restoring' : installed ? 'updating' : 'installing',
  };
}

async function runRelease(options) {
  const args = [releaseScript, '--operation', options.operation, '--install', options.installDir, '--data', options.dataDir];
  if (options.operation === 'install') args.push('--package', payload);
  if (options.sourceProfile) args.push('--source-profile', options.sourceProfile);

  return new Promise((resolve, reject) => {
    const child = spawn(packagedNode, args, {
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined, RAYLOOM_UPDATE_TARGET: updateRequest },
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', bytes => { stdout += bytes; if (stdout.length > 200000) child.kill(); });
    child.stderr.on('data', bytes => { stderr += bytes; if (stderr.length > 200000) child.kill(); });
    child.on('error', reject);
    child.on('close', code => {
      try {
        if (code === 0) resolve(JSON.parse(stdout));
        else reject(Error(JSON.parse(stderr).error));
      } catch { reject(Error(stderr.trim() || `The installation process exited with code ${code}.`)); }
    });
  });
}

async function migrateBasicStartup(options, migrated) {
  if (!migrated) return;
  const settings = path.join(options.sourceProfile, 'app-settings.json');
  if (!fs.existsSync(settings)) return;
  const source = JSON.parse(fs.readFileSync(settings, 'utf8'));
  if (source.autoStart !== true || source.elevatedStartup || source.startupTaskName) return;
  const powershell = path.join(process.env.WINDIR, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = path.join(options.installDir, 'current', 'app', 'scripts', 'migrate-basic-startup.ps1');
  await runFile(powershell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script,
    '-SourceData', options.sourceProfile, '-DestData', options.dataDir], { windowsHide: true, timeout: 30000 });
}

async function checkStartupBeforeReplacement(options) {
  if (!fs.existsSync(path.join(options.installDir,'rayloom-install.json'))) return;
  const appRoot = path.join(payload, 'app');
  const powershell = path.join(process.env.WINDIR,'System32/WindowsPowerShell/v1.0/powershell.exe');
  try {
    const {stdout} = await runFile(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass',
      '-File',path.join(appRoot,'scripts/check-protected-startup.ps1'),'-DataDir',options.dataDir,
      '-AppRoot',appRoot,'-InstallDir',options.installDir],{encoding:'utf8',windowsHide:true,timeout:15000});
    if (JSON.parse(stdout).safeToReplace !== true) throw Error('Windows startup check did not confirm replacement.');
  } catch (error) {
    throw Error(error.stderr?.trim() || error.message);
  }
}

app.setName('Rayloom Setup');
if (process.platform === 'win32') app.setAppUserModelId(setupAppId);
let checkPackage = false;
try { checkPackage = readRequest().Operation === 'check-package'; } catch {}
if (checkPackage) {
  app.setPath('userData', path.join(root, 'setup-check-data'));
  app.whenReady().then(async () => {
    try {
      const verifier = pathToFileURL(path.join(payload, 'app', 'shared', 'portable-release.mjs')).href;
      const script = 'const {verifyPackage}=await import(process.argv[1]); verifyPackage(process.argv[2]);';
      await runFile(packagedNode, ['--input-type=module', '--eval', script, verifier, payload], {
        windowsHide: true, timeout: 30000, env: {...process.env, ELECTRON_RUN_AS_NODE: undefined},
      });
      fs.writeFileSync(resultFile, 'verified\n', {flag: 'wx'});
      app.exit(0);
    } catch (error) {
      console.error(error.message);
      app.exit(1);
    }
  });
} else if (!app.requestSingleInstanceLock()) app.exit(1);
else app.whenReady().then(() => {
  let launcher, sourceProfile, choosingFolder=false, installing=false;
  const chooseProfile=canChooseProfile(readRequest());
  const chooseFolder=async(view)=>{
    if(choosingFolder||installing)return;
    choosingFolder=true;
    try{
      const selected=await dialog.showOpenDialog(view,{properties:['openDirectory']});
      if(selected.canceled)return;
      const source=selected.filePaths[0];
      const module=pathToFileURL(path.join(payload,'app','shared','profile-transfer.mjs'));
      const {isProfileExport}=await import(module.href);
      if(!isProfileExport(source)&&!fs.existsSync(path.join(source,'hardware','studio','layout.json'))){
        launcher.error('Selected data directory is not an existing Rayloom profile');return;
      }
      sourceProfile=source;
    }catch(error){launcher.error(error.message);return;}
    finally{choosingFolder=false;}
    await install();
  };
  async function install() {
    if(choosingFolder||installing)return;
    installing=true;
    try {
      const version = JSON.parse(fs.readFileSync(path.join(payload, 'release.json'), 'utf8')).version;
      const request=readRequest();
      const options = await selectInstallation({...request,SourceProfile:sourceProfile??request.SourceProfile}, version);
      if (/[\r\n]/.test(options.installDir + options.dataDir)) throw Error('Installation paths cannot contain line breaks.');
      launcher.useProfile(options.dataDir);
      launcher.update({ phase: options.phase, version });
      await checkStartupBeforeReplacement(options);
      const installedApp=path.join(options.installDir,'current','app');
      if(!fs.existsSync(path.join(options.dataDir,'runtime.json'))&&fs.existsSync(path.join(installedApp,'desktop','background-tray.mjs'))){
        const trayModule=pathToFileURL(path.join(payload,'app','desktop','background-tray.mjs')).href;
        const {stopWindowsTray}=await import(trayModule);
        await stopWindowsTray(installedApp,options.dataDir);
      }
      const result = await runRelease(options);
      await migrateBasicStartup(options, result.migrated).catch(error => console.warn(error.message));
      const startupModule=path.join(installedApp,'desktop','startup-registration.mjs');
      if(fs.existsSync(startupModule)){
        const {syncWindowsStartup}=await import(pathToFileURL(startupModule).href);
        await syncWindowsStartup(installedApp,options.dataDir).catch(error=>console.warn(error.message));
      }
      fs.writeFileSync(resultFile, `\uFEFF[Rayloom]\r\nInstallDir=${options.installDir}\r\nDataDir=${options.dataDir}\r\nVersion=${result.version}\r\n`, { encoding: 'utf16le' });
      launcher.update({ phase: 'opening', version: result.version, progress: 1 });
      await delay(250);
      app.exit(0);
    } catch (error) {
      const busy = /runtime descriptor|runtime owner|Rayloom is running/.test(error.message) || ['EBUSY', 'EPERM'].includes(error.code);
      const damaged = /Release package manifest mismatch|Invalid release manifest/.test(error.message);
      console.error(error.message);
      launcher.error(error.message, { reason: busy ? 'busy' : damaged ? 'damaged' : undefined });
    } finally {installing=false;}
  }
  launcher = openLauncher({phase:chooseProfile?'chooseProfile':'preparing',taskbar:getTaskbarDetails(),
    onReady:chooseProfile?undefined:install,onInstall:install,onImport:chooseFolder,
    onRetry:chooseProfile?()=>{sourceProfile=undefined;}:install,onClose:()=>app.exit(1)});
});
