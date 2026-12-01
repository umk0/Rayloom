// SPDX-License-Identifier: GPL-2.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {RuntimeConnection} from '../desktop/runtime-wire.mjs';
import {verifyPackage} from '../shared/portable-release.mjs';
import {resolveReleasePaths} from '../shared/release-paths.mjs';
import {bundledProviderStatus} from '../shared/sensor-provider.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const release=resolveReleasePaths(root).portable;
const application=path.join(release,'app');
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-portable-'));
const deadline=Date.now()+90000;
let client,child;
try{
 const manifest=verifyPackage(release);
 assert.equal(manifest.product,'Rayloom');
 const lock=JSON.parse(fs.readFileSync(path.join(root,'docs/sources.lock.json'),'utf8'));
 if(lock.windowsSensors){
  assert.equal(bundledProviderStatus(application),'installed');
  assert.ok(manifest.files.some(file=>file.path==='app/core/release/lhwm-wrapper.dll'));
 }else assert.equal(manifest.files.some(file=>path.basename(file.path).toLowerCase()==='lhwm-wrapper.dll'),false);
 assert.ok(fs.statSync(path.join(release,'HARDWARE-SYNC-WINDOWS.md')).isFile());
 assert.equal(fs.existsSync(path.join(application,'runtime','user-data')),false);
 assert.equal(fs.existsSync(path.join(application,'node_modules')),false);
 assert.equal(fs.existsSync(path.join(application,'portable-release.json')),true);
 execFileSync(path.join(release,'Rayloom.exe'),['--check-only'],{windowsHide:true,timeout:10000});
 execFileSync(path.join(application,'runtime','Rayloom-Agent.exe'),['--check-only','--data',dataDir,'--mode','virtual'],{windowsHide:true,timeout:10000});
 child=spawn(path.join(application,'runtime','node','node.exe'),[path.join(application,'desktop','runtime-agent.mjs'),'--data',dataDir,'--mode','virtual'],{
  cwd:application,windowsHide:true,stdio:'ignore',env:{...process.env,ELECTRON_RUN_AS_NODE:undefined}
 });
 child.on('error',()=>{});
 let descriptor;
 while(Date.now()<deadline&&!descriptor){
  try{descriptor=JSON.parse(fs.readFileSync(path.join(dataDir,'runtime.json'),'utf8'));}catch{}
  if(!descriptor)await delay(100);
 }
 assert.ok(descriptor,'Portable agent did not publish its descriptor');
 client=await new RuntimeConnection().connect(descriptor);
 let snapshot;
 while(Date.now()<deadline){
  snapshot=await client.call('snapshot');
  if(!snapshot.starting)break;
  await delay(200);
 }
 assert.equal(snapshot?.mode,'virtual');
 assert.ok(!snapshot?.error,snapshot?.error);
 assert.ok(snapshot?.devices?.length>0,'Portable core did not expose its virtual device');
 assert.equal(snapshot.plugins.filter(plugin=>plugin.loaded).length,7,'Portable core did not load seven plugins');
 const sensors=await client.call('core',{method:'plugin.rpc',params:{
  plugin:'org.openrgb.openrgbhardwaresyncplugin',request:{method:'config.get'}
 }});
 assert.equal(sensors.virtual,true);
 assert.deepEqual(sensors.hardware.flatMap(device=>device.features.map(feature=>feature.identifier)),['lumen/virtual/level']);
 console.log('Hardware Sync OK: virtual sensor available');
 const state=await client.call('runtime.state');
 const diagnostics=await client.call('runtime.diagnostics');
 assert.equal(path.resolve(diagnostics.root),application);
 assert.ok(state.corePid>0);
 assert.ok(Number.isSafeInteger(state.corePid));
 const modules=JSON.parse(execFileSync('powershell.exe',[
  '-NoProfile','-NonInteractive','-Command',
  `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); @((Get-Process -Id ${state.corePid} -ErrorAction Stop).Modules | ForEach-Object FileName) | ConvertTo-Json -Compress`
 ],{encoding:'utf8',windowsHide:true}));
 const loaded=new Set(modules.map(file=>path.resolve(file).toLowerCase()));
 assert.equal(snapshot.status?.mbedtls,lock.windowsMbedTls.version,'Core linked unexpected Mbed TLS');
 console.log(`Mbed TLS OK: ${snapshot.status.mbedtls} loaded from the rebuilt core`);
 for(const name of Object.keys(lock.windowsCrt.files)){
  const expected=path.join(application,'core','release',name);
  assert.ok(loaded.has(expected.toLowerCase()),`Core did not load its packaged runtime: ${name}`);
 }
 console.log(`Visual C++ runtime OK: ${Object.keys(lock.windowsCrt.files).length} DLLs loaded from app/core/release`);
 const {discoverLayout}=await import(pathToFileURL(path.join(application,'shared','spatial.mjs')));
 const {layout}=discoverLayout(snapshot.devices);
 assert.ok(layout.components.length>0);
 const studio=(method,args={})=>client.call('studio',{method,args});
 await studio('save',{layout});
 const config={effect:'solid',group:'all',brightness:100,color:0x3761ad};
 await studio('play',{config});
 let before;
 const playingDeadline=Date.now()+10000;
 do {
  before=await studio('state');
  if(before.metrics.frames>0)break;
  await delay(100);
 } while(Date.now()<playingDeadline);
 assert.ok(before.running && before.metrics.frames>0,'No confirmed frame before disconnect');
 client.close();
 await delay(750);
 client=await new RuntimeConnection().connect(descriptor);
 const resumed=await studio('state');
 const owner=await client.call('runtime.state');
 assert.equal(owner.pid,state.pid);
 assert.equal(owner.corePid,state.corePid);
 assert.ok(resumed.running && resumed.metrics.frames>before.metrics.frames,'No background frames while disconnected');
 assert.equal(resumed.current.effect,config.effect);
 assert.equal(resumed.current.group,config.group);
 assert.equal(resumed.current.color,config.color);
 const output=await client.call('snapshot');
 assert.ok(output.devices.length>0 && output.devices.every(device=>device.colors.length>0 && device.colors.every(color=>color===config.color)),'Virtual output did not retain the selected color');
 console.log(`Background playback OK: ${resumed.metrics.frames-before.metrics.frames} confirmed frames between clients`);
 console.log(`Portable runtime OK: ${snapshot.devices.length} virtual device(s), ${snapshot.plugins.length} plugins, version ${manifest.version}`);
}finally{
 try{await client?.call('shutdown');}catch{}
 client?.close();
 if(child&&child.exitCode===null){
  const exit=Promise.race([new Promise(resolve=>child.once('exit',resolve)),delay(10000)]);
  await exit;
  if(child.exitCode===null)child.kill();
 }
 const owned=path.resolve(dataDir),temp=path.resolve(os.tmpdir());
 if(process.env.RAYLOOM_TEST_KEEP==='1')console.error('Portable diagnostics kept at '+owned);
 else if(path.dirname(owned)===temp&&path.basename(owned).startsWith('rayloom-portable-'))fs.rmSync(owned,{recursive:true,force:true});
}
