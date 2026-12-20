import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {installRelease,rollbackRelease,uninstallRelease,resolveUpdateTarget,verifyUpdateTarget} from '../shared/install-release.mjs';
import {exportProfile,isProfileExport} from '../shared/profile-transfer.mjs';
import {hasOpenedEditor} from '../desktop/first-run.cjs';

function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'rayloom-install-test-'));
 const input=path.join(root,'input'),install=path.join(root,'installed'),data=path.join(root,'profile'),source=path.join(root,'source');
 const write=(base,name,value)=>{const target=path.join(base,...name.split('/'));fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,value);};
 const release=(version,content)=>{
  const dir=path.join(input,version);write(dir,'Rayloom.exe',content);write(dir,'app/dist/index.html',`<title>${version}</title>`);
  const files=['Rayloom.exe','app/dist/index.html'].map(name=>{const bytes=fs.readFileSync(path.join(dir,...name.split('/')));return {path:name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};}).sort((a,b)=>a.path.localeCompare(b.path,'en'));
  write(dir,'release.json',JSON.stringify({schemaVersion:1,product:'Rayloom',version,files}));return dir;
 };
 return {root,install,data,source,write,release,cleanup(){assert.equal(path.dirname(root),os.tmpdir());assert.match(path.basename(root),/^rayloom-install-test-/);fs.rmSync(root,{recursive:true,force:true});}};
}
test('install, update, rollback and uninstall preserve a separate profile',()=>{
 const f=fixture();try{
  const first=f.release('0.6.0','first'),second=f.release('0.7.0','second');
  f.write(f.source,'hardware/studio/layout.json','{"components":[1]}');
  f.write(f.source,'app-settings.json',JSON.stringify({mode:'hardware',autoStart:true,elevatedStartup:true,startupTaskName:'old'}));
  f.write(f.source,'runtime.json','live token that must not migrate');
  f.write(f.source,'hardware/studio/scenes.json','{"scene":"mine"}');
  f.write(f.source,'native-hardware/OpenRGB.json','{"profile":"hardware"}');
  f.write(f.source,'native-hardware/plugins/settings/SchedulerSettings.json','{"tasks":["my schedule"]}');
  f.write(f.source,'native-hardware/plugins/OpenRGBEffectsPlugin.dll','generated binary');
  const hugeLog=path.join(f.source,'native-hardware','logs','OpenRGB_legacy.log');fs.mkdirSync(path.dirname(hugeLog),{recursive:true});fs.closeSync(fs.openSync(hugeLog,'w'));fs.truncateSync(hugeLog,21*1024*1024);
  // A stale descriptor with no owner is safe to ignore, but never copy it.
  f.write(f.source,'runtime.json',JSON.stringify({pid:2147483647}));
  let result=installRelease({packageDir:first,installDir:f.install,dataDir:f.data,sourceProfile:f.source});
  assert.equal(result.operation,'install');assert.equal(result.migrated,true);
  assert.equal(fs.readFileSync(path.join(f.data,'hardware/studio/layout.json'),'utf8'),'{"components":[1]}');
  assert.equal(fs.existsSync(path.join(f.data,'runtime.json')),false);
  assert.equal(fs.existsSync(path.join(f.data,'native-hardware/logs/OpenRGB_legacy.log')),false);
  assert.equal(fs.existsSync(path.join(f.data,'native-hardware/plugins/OpenRGBEffectsPlugin.dll')),false);
  assert.equal(fs.readFileSync(path.join(f.data,'native-hardware/OpenRGB.json'),'utf8'),'{"profile":"hardware"}');
  assert.equal(fs.readFileSync(path.join(f.data,'native-hardware/plugins/settings/SchedulerSettings.json'),'utf8'),'{"tasks":["my schedule"]}');
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.data,'app-settings.json'))).autoStart,false);
  assert.equal(fs.readFileSync(path.join(f.install,'profile-path.txt'),'utf8').trim(),f.data);
  assert.equal(fs.readFileSync(path.join(f.source,'app-settings.json'),'utf8').includes('"autoStart":true'),true);
  result=installRelease({packageDir:second,installDir:f.install,dataDir:f.data});assert.equal(result.operation,'update');
  assert.equal(fs.readFileSync(path.join(f.install,'previous/Rayloom.exe'),'utf8'),'first');
  assert.equal(fs.readFileSync(path.join(f.install,'current/Rayloom.exe'),'utf8'),'second');
  rollbackRelease({installDir:f.install,dataDir:f.data});assert.equal(fs.readFileSync(path.join(f.install,'current/Rayloom.exe'),'utf8'),'first');
  result=uninstallRelease({installDir:f.install,dataDir:f.data});assert.equal(result.dataPreserved,true);
  assert.equal(fs.existsSync(path.join(f.install,'current')),false);assert.equal(fs.existsSync(path.join(f.data,'hardware/studio/layout.json')),true);
 }finally{f.cleanup();}
});
test('an update remains bound to the installation and profile that requested it',()=>{
 const f=fixture();try{
  const first=f.release('0.6.0','first'),second=f.release('0.7.0','second');
  installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  const app=path.join(f.install,'current','app');
  const target=resolveUpdateTarget(app,f.data);
  assert.deepEqual(verifyUpdateTarget(target),{installDir:f.install,dataDir:f.data,sourceProfile:''});
  assert.throws(()=>resolveUpdateTarget(app,f.source),/профилем этой установки/);
  assert.throws(()=>resolveUpdateTarget(path.join(f.install,'previous','app'),f.data),/переносимая/);
  assert.throws(()=>verifyUpdateTarget({...target,installId:'other'}),/Установка изменилась/);
  const other=path.join(f.root,'another-installation');
  assert.throws(()=>installRelease({packageDir:second,installDir:other,dataDir:f.source,updateTarget:target}),/Пути установки/);
  assert.equal(fs.existsSync(other),false);
  assert.equal(installRelease({packageDir:second,installDir:f.install,dataDir:f.data,updateTarget:target}).operation,'update');
  assert.throws(()=>verifyUpdateTarget(target),/Установка изменилась/);
 }finally{f.cleanup();}
});
test('a live profile export imports its saved data on a fresh Windows install and asks for local startup choices',()=>{
 const f=fixture();try{
  const saved={
   'hardware/studio/layout.json':'{"components":[{"pose":{"rz":90,"scale":0.7}}]}',
   'hardware/studio/templates.json':'[{"name":"GPU"}]',
   'virtual/studio/scenes.json':'[{"name":"My scene"}]',
   'native-hardware/plugins/settings/fan.json':'{"preset":"mine"}',
   'remembered-hardware.json':'[{"name":"RGB memory"}]',
   'locale.json':'{"choice":"ru"}',
  };
  for(const [name,bytes] of Object.entries(saved))f.write(f.source,name,bytes);
  const startup={mode:'hardware',continueOnClose:true,autoStart:true,elevatedStartup:true,startupTaskName:'old',approvedRuntimeRelease:'old-release'};
  const transient=['runtime.json','hardware/studio/game-auth.json','hardware/studio/layout.json.agent.tmp',
   'native-hardware/plugins/legacy.dll','Code Cache/js/cache','.rayloom-first-run.json'];
  for(const name of transient)f.write(f.source,name,'{}');
  f.write(f.source,'runtime.json',JSON.stringify({pid:process.pid}));
  f.write(f.source,'app-settings.json',JSON.stringify(startup));
  const backup=path.join(f.root,'Rayloom profile');
  assert.throws(()=>exportProfile(f.source,path.join(f.source,'backup')),/outside/);
  assert.equal(exportProfile(f.source,backup).files,Object.keys(saved).length+1);
  assert.equal(isProfileExport(backup),true);
  assert.throws(()=>exportProfile(f.source,backup),/already exists/);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.source,'app-settings.json'),'utf8')),startup);
  const result=installRelease({packageDir:f.release('1.0.7','test installer'),installDir:f.install,dataDir:f.data,sourceProfile:backup});
  assert.equal(result.migrated,true);
  assert.equal(hasOpenedEditor(f.data),false);
  for(const root of [backup,f.data]){
   for(const [name,bytes] of Object.entries(saved))assert.equal(fs.readFileSync(path.join(root,name),'utf8'),bytes);
   for(const name of transient)assert.equal(fs.existsSync(path.join(root,name)),false,name);
   assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'app-settings.json'),'utf8')),
    {mode:'hardware',continueOnClose:true,autoStart:false,elevatedStartup:false,startupTaskName:null});
  }
 }finally{f.cleanup();}
});
test('installer rejects damaged releases, occupied data and running engines',()=>{
 const f=fixture();try{
  const first=f.release('0.6.0','first');
  f.write(f.data,'other.json','unrelated');
  f.write(f.data,'hardware/studio/game-auth.json','{"token":"not-a-generated-token"}');
  assert.throws(()=>installRelease({packageDir:first,installDir:f.install,dataDir:f.data}),/not an existing Rayloom profile/);
  assert.equal(fs.existsSync(path.join(f.install,'current')),false);
  fs.rmSync(f.data,{recursive:true});
  f.write(first,'Rayloom.exe','tampered');
  assert.throws(()=>installRelease({packageDir:first,installDir:f.install,dataDir:f.data}),/manifest mismatch/);
  f.write(first,'Rayloom.exe','first');
  installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  f.write(f.data,'runtime.json',JSON.stringify({pid:process.pid}));
  assert.throws(()=>installRelease({packageDir:first,installDir:f.install,dataDir:f.data}),/running/);
  assert.throws(()=>uninstallRelease({installDir:f.install,dataDir:f.data}),/running/);
 }finally{f.cleanup();}
});
test('first install preserves the profile of a previous launch before a layout was saved',()=>{
 const f=fixture();try{
  const first=f.release('1.0.0','first');
  const auth='hardware/studio/game-auth.json',original=JSON.stringify({token:'a'.repeat(48)});
  f.write(f.data,'Code Cache/js/cache','electron-cache');
  f.write(f.data,auth,original);
  const result=installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  assert.equal(result.operation,'install');
  assert.equal(result.migrated,false);
  assert.equal(fs.readFileSync(path.join(f.data,auth),'utf8'),original);
  assert.equal(JSON.parse(fs.readFileSync(path.join(f.data,'.rayloom-profile.json'),'utf8')).product,'Rayloom');
 }finally{f.cleanup();}
});
test('explicit profile deletion requires the matching installation marker',()=>{
 const f=fixture();try{
  const first=f.release('0.6.0','first');installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  f.write(f.data,'.rayloom-profile.json',JSON.stringify({product:'Rayloom',installId:'another-installation'}));
  assert.throws(()=>uninstallRelease({installDir:f.install,dataDir:f.data,deleteData:true}),/not created/);
  assert.equal(fs.existsSync(path.join(f.install,'current')),true);
  const state=JSON.parse(fs.readFileSync(path.join(f.install,'rayloom-install.json')));
  f.write(f.data,'.rayloom-profile.json',JSON.stringify({product:'Rayloom',installId:state.installId}));
  uninstallRelease({installDir:f.install,dataDir:f.data,deleteData:true});assert.equal(fs.existsSync(f.data),false);
 }finally{f.cleanup();}
});
test('reinstall adopts a preserved profile without replacing its settings',()=>{
 const f=fixture();try{
  const first=f.release('0.6.0','first');installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  f.write(f.data,'scenes/desk.json','my scene');
  uninstallRelease({installDir:f.install,dataDir:f.data});
  installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  assert.equal(fs.readFileSync(path.join(f.data,'scenes/desk.json'),'utf8'),'my scene');
  assert.equal(fs.existsSync(path.join(f.install,'current/Rayloom.exe')),true);
 }finally{f.cleanup();}
});

test('legacy Electron debug.log is allowed only in an installed release',()=>{
 const f=fixture();try{
  const first=f.release('1.0.2','old'),second=f.release('1.0.4','new');
  const log='electron/debug.log';
  f.write(first,log,'unexpected log in the distribution');
  assert.throws(()=>installRelease({packageDir:first,installDir:f.install,dataDir:f.data}),/manifest mismatch/);
  fs.unlinkSync(path.join(first,log));
  installRelease({packageDir:first,installDir:f.install,dataDir:f.data});
  const current=path.join(f.install,'current');
  f.write(current,log,'legacy Electron diagnostic');
  f.write(current,'electron/unknown.dll','unrecognized executable');
  assert.throws(()=>installRelease({packageDir:second,installDir:f.install,dataDir:f.data}),/manifest mismatch/);
  fs.unlinkSync(path.join(current,'electron/unknown.dll'));
  f.write(current,'Rayloom.exe','tampered');
  assert.throws(()=>uninstallRelease({installDir:f.install,dataDir:f.data}),/manifest mismatch/);
  f.write(current,'Rayloom.exe','old');
  assert.equal(installRelease({packageDir:second,installDir:f.install,dataDir:f.data}).version,'1.0.4');
  assert.equal(rollbackRelease({installDir:f.install,dataDir:f.data}).version,'1.0.2');
  assert.equal(uninstallRelease({installDir:f.install,dataDir:f.data}).dataPreserved,true);
 }finally{f.cleanup();}
});

