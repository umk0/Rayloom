// SPDX-License-Identifier: GPL-2.0-or-later
// Exercise the shipped updater and extracted Setup with two temporary installs.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {setTimeout as delay} from 'node:timers/promises';
import {connectRuntime} from '../desktop/runtime-client.mjs';
import {compareVersions} from '../desktop/update-service.mjs';
import {installRelease} from '../shared/install-release.mjs';
import {verifyPackage} from '../shared/portable-release.mjs';

const [setupExe, release, previousRelease] = process.argv.slice(2).map(value=>path.resolve(value));
if(!setupExe||!release)throw Error('Usage: node scripts/test-update-handoff.mjs SETUP_EXE PORTABLE_RELEASE [PREVIOUS_RELEASE]');
const {_electron}=createRequire(import.meta.url)(process.env.RAYLOOM_PLAYWRIGHT_MODULE||'playwright');
const manifest=verifyPackage(release);
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-updater-test-'));
const output=process.env.RAYLOOM_UPDATE_EVIDENCE
  ? path.resolve(process.env.RAYLOOM_UPDATE_EVIDENCE)
  : path.resolve(import.meta.dirname,'../artifacts/update-handoff',new Date().toISOString().replace(/[:.]/g,'-'));
fs.mkdirSync(output,{recursive:true});
const selected={installDir:path.join(temp,'Первая установка'),dataDir:path.join(temp,'Первый профиль')};
const other={installDir:path.join(temp,'Вторая установка'),dataDir:path.join(temp,'Второй профиль')};
const current=entry=>path.join(entry.installDir,'current');
const appPath=entry=>path.join(current(entry),'app');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifestHash=entry=>hash(fs.readFileSync(path.join(current(entry),'release.json')));
const receipt=path.join(temp,'update-launch.json');
const setupName='Rayloom-Setup-'+manifest.version+'.exe';
const destination=path.join(selected.dataDir,'updates',setupName);
const bytes=fs.readFileSync(setupExe), checksum=hash(bytes);
const report={setupSHA256:checksum,version:manifest.version,physicalHardwareTested:false,checks:[]};
const checked=message=>{report.checks.push(message);console.log('PASS',message);};
let app,page,server,invalidChecksum=true;

async function until(check,label) {
  const timeout=Date.now()+25000;
  do{const result=await check();if(result)return result;await delay(100);}while(Date.now()<timeout);
  throw Error('Timed out waiting for '+label);
}
const alive=pid=>{
  try{process.kill(pid,0);return true;}
  catch(error){if(error.code==='ESRCH')return false;throw error;}
};
const env={...process.env,RAYLOOM_MODE:'virtual',RAYLOOM_USER_DATA:selected.dataDir,LOCALAPPDATA:path.join(temp,'LocalAppData'),
  RAYLOOM_TEST_APP:appPath(selected),RAYLOOM_TEST_INSTALLER:destination,RAYLOOM_TEST_RECEIPT:receipt};
for(const key of ['ELECTRON_RUN_AS_NODE','RAYLOOM_UI','LUMEN_UI','RAYLOOM_SCREENSHOT','LUMEN_SCREENSHOT','RAYLOOM_UPDATE_TARGET'])delete env[key];

try{
  const old=previousRelease??path.join(temp,'older');
  if(!previousRelease){
    fs.cpSync(release,old,{recursive:true});
    const oldVersion='0.5.99';
    const packageFile=path.join(old,'app','package.json');
    const oldPackage=JSON.parse(fs.readFileSync(packageFile,'utf8'));
    oldPackage.version=oldVersion;
    fs.writeFileSync(packageFile,JSON.stringify(oldPackage));
    const pkg=fs.readFileSync(packageFile);
    const previous={...manifest,version:oldVersion,files:manifest.files.map(file=>file.path==='app/package.json'?
      {...file,size:pkg.length,sha256:hash(pkg)}:file)};
    fs.writeFileSync(path.join(old,'release.json'),JSON.stringify(previous));
  }
  const older=verifyPackage(old);
  assert.ok(compareVersions(older.version,manifest.version)<0,'Previous package must be older than the update');
  report.previousVersion=older.version;
  report.previousPackageIsFixture=!previousRelease;
  installRelease({packageDir:old,...selected});
  installRelease({packageDir:old,...other});
  const previousManifest=manifestHash(selected);
  assert.equal(manifestHash(other),previousManifest);
  report.previousManifest=previousManifest;
  const scenePath=path.join('virtual','studio','scenes.json');
  for(const [installation,name] of [[selected,'Моя сцена'],[other,'Другая сцена']]){
    const file=path.join(installation.dataDir,scenePath);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,JSON.stringify([{name,layout:{version:1,components:[],groups:[]},config:{effect:'wave',group:'all'}}]));
  }
  const readScene=installation=>fs.readFileSync(path.join(installation.dataDir,scenePath),'utf8');
  const firstScene=readScene(selected),secondScene=readScene(other);

  // Use the production GitHub-shaped response, but route requests to loopback.
  const prefix='/Umk0/Rayloom/releases/download/v'+manifest.version+'/';
  server=http.createServer((request,response)=>{
    if(request.url==='/repos/umk0/Rayloom/releases/latest'){
      response.setHeader('Content-Type','application/json');
      response.end(JSON.stringify({tag_name:'v'+manifest.version,assets:[
        {name:setupName,size:bytes.length,browser_download_url:'https://github.com'+prefix+setupName},
        {name:setupName+'.sha256',browser_download_url:'https://github.com'+prefix+setupName+'.sha256'}
      ]}));
    }else if(request.url===prefix+setupName+'.sha256')response.end(invalidChecksum?'0'.repeat(64):checksum);
    else if(request.url===prefix+setupName){
      response.setHeader('Content-Length',bytes.length);
      const split=Math.floor(bytes.length/4);
      response.write(bytes.subarray(0,split));
      setTimeout(()=>{if(!response.destroyed)response.end(bytes.subarray(split));},1500);
    }
    else{response.statusCode=404;response.end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  env.RAYLOOM_TEST_PORT=String(server.address().port);
  const entry=path.join(temp,'rayloom-test-entry.cjs');
  fs.writeFileSync(entry,`const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
const {EventEmitter}=require('node:events'), realSpawn=cp.spawn, realFetch=global.fetch;
require('electron').app.getPreferredSystemLanguages=()=>['ru-RU'];
global.fetch=(value,options)=>{
 const url=new URL(value);
 if(!['api.github.com','github.com'].includes(url.hostname))throw Error('Unexpected remote address');
 return realFetch('http://127.0.0.1:'+process.env.RAYLOOM_TEST_PORT+url.pathname+url.search,options);
};
cp.spawn=(file,args,options)=>{
 if(file!==process.env.RAYLOOM_TEST_INSTALLER)return realSpawn(file,args,options);
 const expected=JSON.parse(options.env.RAYLOOM_UPDATE_TARGET);
 fs.writeFileSync(process.env.RAYLOOM_TEST_RECEIPT,JSON.stringify({target:expected,file,agentStopped:!fs.existsSync(path.join(expected.dataDir,'runtime.json'))}));
 // Exercise the unmodified Setup UI separately so NSIS does not write the
 // real HKCU installation or Start menu on the test workstation.
 const child=new EventEmitter();child.unref=()=>{};process.nextTick(()=>child.emit('spawn'));return child;
};
require(path.join(process.env.RAYLOOM_TEST_APP,'desktop','main.cjs'));`);
  app=await _electron.launch({executablePath:path.join(current(selected),'electron','electron.exe'),args:[entry],env});
  page=await app.firstWindow();
  page.setDefaultTimeout(30000);
  await page.waitForFunction(async()=>Boolean((await window.rayloom.snapshot()).status?.virtual));
  await page.getByRole('button',{name:'Применить',exact:true}).click();
  await page.waitForFunction(async()=>Boolean((await window.rayloom.studio('state')).running));
  const runtime=await page.evaluate(()=>window.rayloom.studio('runtime.state'));
  const editorPids=await app.evaluate(({app})=>app.getAppMetrics().map(({pid})=>pid));
  await page.getByRole('button',{name:'Настройки',exact:true}).click();
  const downloadWindow=app.waitForEvent('window');
  await page.getByRole('button',{name:'Обновить и перезапустить',exact:true}).click();
  const progress=await downloadWindow;
  await progress.getByRole('heading',{name:'Загружаем обновление…'}).waitFor();
  await progress.waitForFunction(()=>document.querySelector('progress').value>0);
  await progress.screenshot({path:path.join(output,'downloading.png')});
  await progress.getByRole('heading',{name:'Не удалось продолжить'}).waitFor();
  await progress.getByRole('button',{name:'Закрыть',exact:true}).click();
  await page.getByText(/Installer checksum mismatch/).waitFor();
  assert.deepEqual(fs.readdirSync(path.dirname(destination)),[]);
  assert.ok(alive(runtime.pid));
  checked('The updater rejected a bad checksum, cleaned staging and kept the virtual engine running');
  invalidChecksum=false;
  await page.getByRole('button',{name:'Обновить и перезапустить',exact:true}).click();
  await until(()=>fs.existsSync(receipt),'launch request');
  assert.equal(hash(fs.readFileSync(destination)),checksum);
  const handoff=JSON.parse(fs.readFileSync(receipt,'utf8'));
  assert.equal(handoff.file,destination);
  assert.equal(handoff.target.installDir,selected.installDir);
  assert.equal(handoff.target.dataDir,selected.dataDir);
  assert.equal(handoff.target.requestedVersion,manifest.version);
  assert.ok(handoff.agentStopped);
  await until(()=>[...editorPids,runtime.pid,runtime.corePid].every(pid=>!alive(pid)),'editor and engine exit');
  await app.close();app=null;
  checked('The editor stopped its virtual engine and handed verified Setup the active installation and profile');

  const extract=path.join(temp,'extracted');
  execFileSync(path.join(process.env.ProgramFiles,'7-Zip','7z.exe'),['x','-y','-o'+extract,destination,'$PLUGINSDIR/installer/*'],{stdio:'pipe',windowsHide:true});
  const installer=path.join(extract,'$PLUGINSDIR','installer');
  const setupHost=path.join(installer,'setup-host');
  fs.cpSync(path.join(installer,'payload','electron'),setupHost,{recursive:true});
  const installerEntry=path.join(temp,'rayloom-setup-test-entry.cjs');
  fs.writeFileSync(path.join(installer,'install-request.ini'),`\uFEFF[Rayloom]\r\nInstallDir=${other.installDir}\r\nDataDir=${other.dataDir}\r\n`,'utf16le');
  fs.writeFileSync(installerEntry,`const {app}=require('electron');
app.getPreferredSystemLanguages=()=>['ru-RU'];
app.setPath('userData',require('node:path').join(process.env.LOCALAPPDATA,'Setup QA'));
require(process.env.RAYLOOM_TEST_SETUP_ENTRY);`);
  app=await _electron.launch({executablePath:path.join(setupHost,'electron.exe'),args:[installerEntry],
    env:{...env,RAYLOOM_UPDATE_TARGET:JSON.stringify(handoff.target),RAYLOOM_TEST_SETUP_ENTRY:path.join(installer,'electron','main.cjs')}});
  page=await app.firstWindow();
  await page.getByRole('heading',{name:'Устанавливаем обновление…'}).waitFor();
  assert.equal(await page.locator('input').count(),0);
  assert.equal(await page.getByRole('button').count(),0);
  await page.screenshot({path:path.join(output,'applying.png')});
  await until(()=>fs.existsSync(path.join(installer,'install-result.ini')),'automatic Setup receipt');
  const installedHash=manifestHash(selected);
  assert.equal(installedHash,hash(fs.readFileSync(path.join(release,'release.json'))));
  assert.equal(manifestHash(other),previousManifest);
  assert.equal(readScene(selected),firstScene);
  assert.equal(readScene(other),secondScene);
  const paths=fs.readFileSync(path.join(installer,'install-result.ini'),'utf16le');
  assert.ok(paths.includes('InstallDir='+selected.installDir+'\r\n')&&paths.includes('DataDir='+selected.dataDir+'\r\n'));
  report.installedManifest=installedHash;
  checked('Automatic Setup updated only the initiating installation despite conflicting registered paths, and preserved both profiles');
  report.passed=true;
}catch(error){
  report.passed=false;report.error=error.stack;process.exitCode=1;console.error(error);
  if(page&&!page.isClosed())await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});
}finally{
  server?.closeAllConnections();
  server?.close();
  try{
    const connection=await connectRuntime(appPath(selected),selected.dataDir,'virtual',{launch:false}).catch(()=>null);
    if(connection){try{await connection.call('shutdown');}finally{connection.close();}}
    if(app)await app.close();
    fs.rmSync(temp,{recursive:true,force:true,maxRetries:25,retryDelay:200});
  }finally{
    fs.writeFileSync(path.join(output,'report.json'),JSON.stringify(report,null,2)+'\n');
    console.log('Evidence:',output);
  }
}
