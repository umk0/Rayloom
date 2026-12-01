import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {buildPortableRelease,verifyPackage} from '../shared/portable-release.mjs';
import {electronHostExecutable} from '../desktop/electron-host.mjs';
import userDataPath from '../desktop/user-data-path.cjs';

function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-release-test-'));
 const write=(name,value='fixture')=>{const file=path.join(root,...name.split('/'));fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,value);if(name==='dist/index.html'){
  const bytes=fs.readFileSync(file),state=path.join(root,'build-history/renderer-retention.json');fs.mkdirSync(path.dirname(state),{recursive:true});
  fs.writeFileSync(state,JSON.stringify({schemaVersion:1,current:{id:'fixture',files:[{path:'index.html',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}]},previous:null}));
 }};
 for(const name of [
  'node_modules/electron/dist/electron.exe','node_modules/electron/dist/LICENSE',
  'docs/HARDWARE-SYNC-WINDOWS.md',
  'desktop/main.cjs','desktop/RayloomLauncher.cs','shared/spatial.mjs',
  'dist/index.html','core/release/Rayloom-Core.exe','core/release/Rayloom-Sensors.exe','core/LICENSE',
  'core/dependencies/hueplusplus-1.2.0/LICENSE','plugins/e131/dependencies/libe131/LICENSE','plugins/e131/debian/copyright',
  'licenses/native/NOTICES.md','tooling/qt/msvc2022_64/sbom/qtbase-6.8.3.spdx','tooling/qt/msvc2022_64/sbom/qt5compat-6.8.3.spdx',
  'data/device-catalog.json','sdk/runtime.mjs','sdk/examples/reactor/manifest.json',
  'public/licenses/Mantine-MIT.txt','public/brand/rayloom.ico','public/brand/rayloom-256.png',
  'runtime/Rayloom-Agent.exe','runtime/node/node.exe','runtime/node/LICENSE',
  'scripts/start-elevated-agent.ps1','scripts/register-background-task.ps1','scripts/prepare-uninstall.ps1',
  'scripts/protected-runtime.ps1','scripts/check-protected-startup.ps1','scripts/run-protected-agent.ps1',
  'scripts/migrate-basic-startup.ps1','scripts/stop-background-runtime.mjs',
  'LICENSE'
 ])write(name);
 for(const [dir,name] of Object.entries({effects:'OpenRGBEffectsPlugin.dll',scheduler:'OpenRGBSchedulerPlugin.dll','http-hook':'OpenRGBHttpHookPlugin.dll','hardware-sync':'OpenRGBHardwareSyncPlugin.dll',e131:'OpenRGBE131ReceiverPlugin.dll','visual-map':'OpenRGBVisualMapPlugin.dll',skin:'OpenRGBSkinPlugin.dll'})){
  write(`plugins/${dir}/release/${name}`);
  write(`plugins/${dir}/LICENSE`);
 }
 write('package.json',JSON.stringify({version:'0.6.0',main:'desktop/main.cjs'}));
 const runtimeName='msvcp140.dll';
 const runtimeBytes='verified CRT';
 const runtimeHash=createHash('sha256').update(runtimeBytes).digest('hex');
 write('redist/x64/'+runtimeName,runtimeBytes);
 write('docs/sources.lock.json',JSON.stringify({windowsCrt:{directory:'x64',files:{[runtimeName]:runtimeHash}}}));
 const build=(compile=({output})=>fs.writeFileSync(output,'launcher'))=>buildPortableRelease(root,{compile,redistRoot:path.join(root,'redist')});
 return {root,write,build,cleanup(){const owned=path.resolve(root),temp=path.resolve(os.tmpdir());if(path.dirname(owned)!==temp||!path.basename(owned).startsWith('rayloom-release-test-'))throw Error('Unsafe test cleanup');fs.rmSync(owned,{recursive:true,force:true});}};
}

test('empty source and legacy package directories cannot change the installer payload',{skip:process.platform!=='win32'},()=>{
 const f=fixture();
 try{
  fs.mkdirSync(path.join(f.root,'licenses','native','retired','empty'),{recursive:true});
  const first=f.build();
  const retired=path.join(first.current,'app','core','licenses','retired');
  assert.equal(fs.existsSync(retired),false);
  const manifest=fs.readFileSync(path.join(first.current,'release.json'));
  fs.mkdirSync(retired);
  const repaired=f.build();
  assert.equal(repaired.status,'published');
  assert.equal(fs.existsSync(retired),false);
  assert.deepEqual(fs.readFileSync(path.join(repaired.current,'release.json')),manifest);
  assert.equal(f.build().status,'unchanged');
 }finally{f.cleanup();}
});

test('portable release retains only current and previous; profiles stay outside package',{skip:process.platform!=='win32'},()=>{
 const f=fixture();try{
  f.write('runtime/user-data/secret.json','private');
  f.write('plugins/effects/release/RayloomEffectsPlugin.dll','upgraded effects');
  f.write('dist/assets/stale-lumen.js','old branding retained for an already open editor');
  f.write('core/release/LumenRGB-Core.exe','legacy binary');
  f.write('core/release/LHWM-Wrapper.dll','optional sensor provider');
  let result=f.build();assert.equal(result.status,'published');
  assert.equal(fs.existsSync(path.join(result.current,'app/core/release/LHWM-Wrapper.dll')),false);
  assert.equal(fs.readFileSync(path.join(result.current,'HARDWARE-SYNC-WINDOWS.md'),'utf8'),'fixture');
  assert.equal(fs.existsSync(path.join(result.current,'app/core/release/LumenRGB-Core.exe')),false);
  assert.equal(fs.readFileSync(path.join(result.current,'app/plugins/effects/release/OpenRGBEffectsPlugin.dll'),'utf8'),'upgraded effects');
  assert.equal(fs.existsSync(path.join(result.current,'app/plugins/effects/release/RayloomEffectsPlugin.dll')),false);
  assert.equal(fs.existsSync(path.join(result.current,'app/dist/assets/stale-lumen.js')),false);
  assert.equal(fs.existsSync(path.join(result.current,'app/runtime/user-data')),false);
  assert.equal(fs.existsSync(path.join(result.current,'app/node_modules')),false);
  result=f.build();assert.equal(result.status,'unchanged');
  f.write('dist/index.html','second');result=f.build();assert.equal(result.status,'published');
  const sharedOld=fs.statSync(path.join(f.root,'release-history/previous/electron/electron.exe'));
  const sharedNew=fs.statSync(path.join(f.root,'release-history/current/electron/electron.exe'));
  assert.equal(sharedOld.ino,sharedNew.ino,'unchanged Electron binary is shared by hardlink');
  assert.ok(sharedNew.nlink>=2);
  f.write('dist/index.html','third');result=f.build();assert.equal(result.status,'published');
  const history=path.join(f.root,'release-history');
  assert.deepEqual(fs.readdirSync(history).sort(),['current','previous']);
  assert.equal(fs.readFileSync(path.join(history,'previous/app/dist/index.html'),'utf8'),'second');
  assert.equal(fs.readFileSync(path.join(history,'current/app/dist/index.html'),'utf8'),'third');
  verifyPackage(path.join(history,'current'));verifyPackage(path.join(history,'previous'));
 }finally{f.cleanup();}
});

test('configured artifact storage isolates portable history by version',{skip:process.platform!=='win32'},()=>{
 const f=fixture();
 try{
  const artifacts=path.join(f.root,'external-artifacts');
  fs.mkdirSync(artifacts);
  f.write('.rayloom-artifacts.local.json',JSON.stringify({artifactsRoot:artifacts}));
  const first=f.build();
  assert.equal(first.current,path.join(artifacts,'0.6.0','release-history','current'));
  f.write('package.json',JSON.stringify({version:'1.0.0',main:'desktop/main.cjs'}));
  const second=f.build();
  assert.equal(second.current,path.join(artifacts,'1.0.0','release-history','current'));
  assert.equal(verifyPackage(first.current).version,'0.6.0');
  assert.equal(verifyPackage(second.current).version,'1.0.0');
  assert.equal(fs.existsSync(path.join(f.root,'release-history')),false);
  f.write('package.json',JSON.stringify({version:'1.0.0/../../other'}));
  assert.throws(()=>f.build(),/Invalid package version/);
 }finally{f.cleanup();}
});

test('release includes the pinned bundled provider and rejects an altered input',{skip:process.platform!=='win32'},()=>{
 const f=fixture();try{
  const library='LibreHardwareMonitorLib.dll',bytes='official sensor test data';
  const crtHash=createHash('sha256').update('verified CRT').digest('hex');
  f.write('docs/sources.lock.json',JSON.stringify({
   windowsCrt:{directory:'x64',files:{'msvcp140.dll':crtHash}},
   windowsSensors:{files:{[library]:createHash('sha256').update(bytes).digest('hex')}}
  }));
  f.write('core/release/lhwm-wrapper.dll','old downloaded wrapper');
  f.write('runtime/sensors/lhwm-wrapper.dll','built adapter');
  f.write('runtime/sensors/'+library,bytes);
  const {current}=f.build();
  assert.equal(fs.readFileSync(path.join(current,'app/core/release/lhwm-wrapper.dll'),'utf8'),'built adapter');
  assert.equal(JSON.parse(fs.readFileSync(path.join(current,'app/portable-release.json'),'utf8')).sensorProvider,'bundled');
  assert.ok(verifyPackage(current).files.some(item=>item.path==='app/core/release/'+library));
  f.write('runtime/sensors/'+library,'corrupt');
  assert.throws(f.build,/Managed sensor assembly checksum mismatch/);
  verifyPackage(current);
 }finally{f.cleanup();}
});

test('app-local CRT is pinned and a failed check preserves the installed release history',{skip:process.platform!=='win32'},()=>{
 const f=fixture();
 try{
  f.write('core/release/vc_redist.x64.exe','unused installer');
  f.write('core/release/msvcp140.dll','older CRT');
  const {current}=f.build();
  const target=path.join(current,'app/core/release/msvcp140.dll');
  assert.equal(fs.readFileSync(target,'utf8'),'verified CRT');
  assert.equal(fs.existsSync(path.join(current,'app/core/release/vc_redist.x64.exe')),false);
  f.write('redist/x64/msvcp140.dll','changed');
  assert.throws(()=>f.build(),/Visual C\+\+ runtime checksum mismatch/);
  assert.equal(fs.readFileSync(target,'utf8'),'verified CRT');
  verifyPackage(current);
 }finally{f.cleanup();}
});

test('a changed launcher is published even when every other package file is identical',{skip:process.platform!=='win32'},()=>{
 const f=fixture();
 try{
  f.build();
  const result=f.build(({output})=>fs.writeFileSync(output,'new launcher'));
  assert.equal(result.status,'published');
  assert.equal(fs.readFileSync(path.join(result.current,'Rayloom.exe'),'utf8'),'new launcher');
  assert.equal(fs.readFileSync(path.join(f.root,'release-history/previous/Rayloom.exe'),'utf8'),'launcher');
 }finally{f.cleanup();}
});

test('missing release input and changed published bytes cannot erase current package',{skip:process.platform!=='win32'},()=>{
 const f=fixture();try{
  f.build();
  fs.rmSync(path.join(f.root,'plugins/effects/release/OpenRGBEffectsPlugin.dll'));
  assert.throws(()=>f.build(),/missing/);
  assert.equal(fs.existsSync(path.join(f.root,'release-history/current/release.json')),true);
  f.write('plugins/effects/release/OpenRGBEffectsPlugin.dll');
  fs.unlinkSync(path.join(f.root,'plugins/e131/LICENSE'));
  assert.throws(()=>f.build(),/missing: plugins\/e131\/LICENSE/);
  f.write('plugins/e131/LICENSE');
  f.write('release-history/current/app/dist/index.html','tampered');
  assert.throws(()=>f.build(),/manifest mismatch/);
  assert.equal(fs.existsSync(path.join(f.root,'release-history/previous')),false);
 }finally{f.cleanup();}
});

test('HTML host resolves the matching checkout or portable Electron',()=>{
 const root='C:/Rayloom/app';
 const local=path.join(root,'node_modules/electron/dist/electron.exe');
 const portable=path.join(root,'../electron/electron.exe');
 assert.equal(electronHostExecutable(root,{platform:'win32',exists:file=>file===local}),local);
 assert.equal(electronHostExecutable(root,{platform:'win32',exists:file=>file===portable}),portable);
 assert.throws(()=>electronHostExecutable(root,{platform:'win32',exists:()=>false}),/missing/);
});

test('portable profile remains outside rotating package and explicit profile wins',()=>{
 const {resolveUserDataPath}=userDataPath;
 const root=path.resolve('C:/Rayloom/release-history/current/app');
 const previous=path.resolve('C:/Rayloom/release-history/previous/app');
 const local=path.resolve('C:/Users/Tester/AppData/Local');
 const expected=path.join(local,'Rayloom');
 assert.equal(resolveUserDataPath({root,portable:true,localAppData:local}),expected);
 assert.equal(resolveUserDataPath({root:previous,portable:true,localAppData:local}),expected);
 assert.equal(resolveUserDataPath({root,portable:false}),path.join(root,'runtime','user-data'));
 const custom=path.resolve('C:/Test/Profile');
 assert.equal(resolveUserDataPath({root,portable:true,localAppData:local,override:custom}),custom);
});
