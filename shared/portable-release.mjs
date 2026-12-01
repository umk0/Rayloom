// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {validateRendererState} from './build-retention.mjs';
import {providerRelativePath,providerDigest} from './sensor-provider.mjs';
import {nativePluginFiles} from './native-plugin-files.mjs';
import {resolveReleasePaths} from './release-paths.mjs';
const safeName=name=>typeof name==='string'&&name.length>0&&name.length<240&&!/[\\/\0<>:"|?*]/.test(name)&&name!=='.'&&name!=='..'&&!/[ .]$/.test(name);
const exists=file=>{try{fs.lstatSync(file);return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}};

function assertSafeTree(file){
 const stat=fs.lstatSync(file);
 if(stat.isSymbolicLink())throw Error(`Release input is a link: ${file}`);
 if(stat.isDirectory()){
  for(const name of fs.readdirSync(file)){
   if(!safeName(name))throw Error(`Unsafe release filename: ${name}`);
   assertSafeTree(path.join(file,name));
  }
 }else if(!stat.isFile())throw Error(`Unsupported release input: ${file}`);
}

function sameBytes(left,right){
 const a=fs.statSync(left),b=fs.statSync(right);
 if(!a.isFile()||!b.isFile()||a.size!==b.size)return false;
 const first=fs.openSync(left,'r'),second=fs.openSync(right,'r');
 const x=Buffer.allocUnsafe(1024*1024),y=Buffer.allocUnsafe(1024*1024);
 try{
  for(let offset=0;offset<a.size;offset+=x.length){
   const length=Math.min(x.length,a.size-offset);
   if(fs.readSync(first,x,0,length,offset)!==length||fs.readSync(second,y,0,length,offset)!==length||!x.subarray(0,length).equals(y.subarray(0,length)))return false;
  }
  return true;
 }finally{fs.closeSync(first);fs.closeSync(second);}
}

function copy(root,stage,source,destination=source,previous){
 const from=path.join(root,...source.split('/')),to=path.join(stage,...destination.split('/'));
 if(!exists(from))throw Error(`Release input is missing: ${source}`);
 assertSafeTree(from);
 const transfer=(input,output,relative)=>{
  const stat=fs.lstatSync(input);
  if(relative==='app/core/release/vc_redist.x64.exe')return;
  if(source==='core/release'&&relative.toLowerCase()==='app/core/release/lhwm-wrapper.dll')return;
  if(relative==='app/core/release/LumenRGB-Core.exe'||relative==='app/plugins/effects/release/RayloomEffectsPlugin.dll')return;
  if(stat.isDirectory()){
   for(const name of fs.readdirSync(input))transfer(path.join(input,name),path.join(output,name),`${relative}/${name}`);
  }else{
   fs.mkdirSync(path.dirname(output),{recursive:true});
   const old=previous&&path.join(previous,...relative.split('/'));
   if(old&&exists(old)&&fs.lstatSync(old).isFile()&&sameBytes(input,old)){
    try{fs.linkSync(old,output);return;}catch{/* Filesystems without links use a copy. */}
   }
   fs.copyFileSync(input,output,fs.constants.COPYFILE_EXCL);
  }
 };
 transfer(from,to,destination);
}

function hasEmptyDirectories(directory){
 return fs.readdirSync(directory,{recursive:true,withFileTypes:true}).some(entry=>
  entry.isDirectory()&&fs.readdirSync(path.join(entry.parentPath,entry.name)).length===0);
}

function filesIn(directory){
 const result=[];
 function visit(relative){
  const here=relative?path.join(directory,...relative.split('/')):directory;
  for(const name of fs.readdirSync(here).sort()){
   if(!safeName(name))throw Error(`Unsafe release filename: ${name}`);
   const item=relative?`${relative}/${name}`:name,absolute=path.join(directory,...item.split('/'));
   const stat=fs.lstatSync(absolute);
   if(stat.isDirectory())visit(item);
   else if(stat.isFile()){
    const hash=createHash('sha256');
    hash.update(fs.readFileSync(absolute));
    result.push({path:item,size:stat.size,sha256:hash.digest('hex')});
   }else throw Error(`Release contains a link or unsupported file: ${item}`);
  }
 }
 visit('');return result.sort((a,b)=>a.path.localeCompare(b.path,'en'));
}

function verifyPackage(directory,{installed=false}={}){
 const file=path.join(directory,'release.json');
 const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
 if(manifest.schemaVersion!==1||!Array.isArray(manifest.files)||!/^\d+\.\d+\.\d+/.test(manifest.version))throw Error('Invalid release manifest');
 const optional=installed&&!manifest.files.some(item=>item.path===providerRelativePath);
 // Chromium can leave this diagnostic beside electron.exe on older installs.
 // It is never a substitute for a file listed in the manifest.
 const legacyLog=installed&&!manifest.files.some(item=>item.path.toLowerCase()==='electron/debug.log');
 const actual=filesIn(directory).filter(item=>item.path!=='release.json'&&
  !(legacyLog&&item.path.toLowerCase()==='electron/debug.log')&&
  !(optional&&item.path===providerRelativePath&&item.sha256===providerDigest));
 if(JSON.stringify(actual)!==JSON.stringify(manifest.files))throw Error('Release package manifest mismatch');
 return manifest;
}

function currentRendererInputs(root){
 const stateFile=path.join(root,'build-history','renderer-retention.json');
 if(!exists(stateFile))throw Error('Verified renderer state is missing');
 const state=validateRendererState(JSON.parse(fs.readFileSync(stateFile,'utf8')));
 return state.current.files.map(item=>{
  const source=`dist/${item.path}`,absolute=path.join(root,...source.split('/'));
  if(!exists(absolute)||!fs.statSync(absolute).isFile())throw Error(`Renderer file is missing: ${source}`);
  const bytes=fs.readFileSync(absolute);
  if(bytes.length!==item.size||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error(`Renderer file hash mismatch: ${source}`);
  return [source,`app/${source}`];
 });
}

function requiredInputs(root,windowsSensors){
 if(!exists(path.join(root,'core/release/Rayloom-Sensors.exe')))throw Error('Build Hardware Sync before packaging Rayloom-Sensors.exe.');
 const listed=[
  ['node_modules/electron/dist','electron'],
  ['docs/HARDWARE-SYNC-WINDOWS.md','HARDWARE-SYNC-WINDOWS.md'],
  ['desktop','app/desktop'],['shared','app/shared'],...currentRendererInputs(root),
  ['core/release','app/core/release'],['core/LICENSE','app/core/LICENSE'],
  ['core/dependencies/hueplusplus-1.2.0/LICENSE','app/core/licenses/hueplusplus-LGPL-3.0.txt'],
  ['licenses/native','app/core/licenses'],
  ['tooling/qt/msvc2022_64/sbom/qtbase-6.8.3.spdx','app/core/licenses/qtbase-6.8.3.spdx'],
  ['tooling/qt/msvc2022_64/sbom/qt5compat-6.8.3.spdx','app/core/licenses/qt5compat-6.8.3.spdx'],
  ['plugins/e131/dependencies/libe131/LICENSE','app/plugins/e131/licenses/libe131-Apache-2.0.txt'],
  ['plugins/e131/debian/copyright','app/plugins/e131/COPYRIGHT.txt'],
  ['data/device-catalog.json','app/data/device-catalog.json'],
  ['sdk/runtime.mjs','app/sdk/runtime.mjs'],
  ['sdk/examples/reactor/manifest.json','app/sdk/examples/reactor/manifest.json'],
  ['public/licenses','app/public/licenses'],
  ['runtime/Rayloom-Agent.exe','app/runtime/Rayloom-Agent.exe'],
  ['runtime/node/node.exe','app/runtime/node/node.exe'],
  ['runtime/node/LICENSE','app/runtime/node/LICENSE'],
  ['scripts/start-elevated-agent.ps1','app/scripts/start-elevated-agent.ps1'],
  ['scripts/register-background-task.ps1','app/scripts/register-background-task.ps1'],
  ['scripts/protected-runtime.ps1','app/scripts/protected-runtime.ps1'],
  ['scripts/check-protected-startup.ps1','app/scripts/check-protected-startup.ps1'],
  ['scripts/run-protected-agent.ps1','app/scripts/run-protected-agent.ps1'],
  ['scripts/prepare-uninstall.ps1','app/scripts/prepare-uninstall.ps1'],
  ['scripts/migrate-basic-startup.ps1','app/scripts/migrate-basic-startup.ps1'],
  ['scripts/stop-background-runtime.mjs','app/scripts/stop-background-runtime.mjs'],
  ['package.json','app/package.json'],['LICENSE','app/LICENSE']
 ];
 if(windowsSensors){
  for(const [name,sha256] of Object.entries(windowsSensors.files)){
   if(!safeName(name)||!name.endsWith('.dll'))throw Error('Invalid managed sensor filename');
   const input='runtime/sensors/'+name;
   if(createHash('sha256').update(fs.readFileSync(path.join(root,input))).digest('hex')!==sha256)throw Error('Managed sensor assembly checksum mismatch: '+name);
   listed.push([input,'app/core/release/'+name]);
  }
  listed.push(['runtime/sensors/lhwm-wrapper.dll',providerRelativePath]);
 }
 for(const [directory,name] of Object.entries(nativePluginFiles)){
  const source=directory==='effects'&&exists(path.join(root,'plugins/effects/release/RayloomEffectsPlugin.dll'))?'RayloomEffectsPlugin.dll':name;
  listed.push([`plugins/${directory}/release/${source}`,`app/plugins/${directory}/release/${name}`]);
  listed.push([`plugins/${directory}/LICENSE`,`app/plugins/${directory}/LICENSE`]);
 }
 const brand=path.join(root,'public','brand');
 for(const name of fs.readdirSync(brand).filter(name=>name.startsWith('rayloom-')||name==='rayloom.ico'||name==='rayloom.icns'))listed.push([`public/brand/${name}`,`app/public/brand/${name}`]);
 return listed;
}

function assertOutputRoot(expected,history){
 if(path.resolve(history)!==expected)throw Error('Release output must stay inside project release-history');
 if(exists(history)){
  if(!fs.lstatSync(history).isDirectory())throw Error('Release history is not a directory');
  for(const name of fs.readdirSync(history))if(!['current','previous'].includes(name))throw Error(`Unresolved release history entry: ${name}`);
  for(const name of ['current','previous'])if(exists(path.join(history,name)))assertSafeTree(path.join(history,name));
 }
}

export function buildPortableRelease(root,{compile,history,redistRoot}={}){
 root=path.resolve(root);
 if(process.platform!=='win32')throw Error('Portable package builder currently supports Windows only');
 if(!fs.lstatSync(root).isDirectory())throw Error('Release project root must be a real directory');
 const paths=resolveReleasePaths(root);
 history=path.resolve(history??paths.history);
 assertOutputRoot(paths.history,history);
 const version=paths.version;
 const stage=path.join(history,'.next'),retired=path.join(history,'.retired');
 if(exists(stage)||exists(retired))throw Error('Unresolved release transaction; inspect it before building again');
 fs.mkdirSync(history,{recursive:true});fs.mkdirSync(stage);
 let staged=true;
 try{
  const reusable=path.join(history,'current');
  const {windowsCrt,windowsSensors}=JSON.parse(fs.readFileSync(path.join(root,'docs/sources.lock.json'),'utf8'));
  for(const [source,destination] of requiredInputs(root,windowsSensors))copy(root,stage,source,destination,exists(reusable)?reusable:null);
  const redistributables=redistRoot ?? process.env.RAYLOOM_VC_REDIST ?? path.join(process.env['ProgramFiles(x86)'],'Microsoft Visual Studio/2022/BuildTools/VC/Redist/MSVC');
  const crtRoot=path.join(redistributables,windowsCrt.directory);
  for(const [name,expected] of Object.entries(windowsCrt.files)){
   if(!safeName(name))throw Error('Invalid Visual C++ runtime filename');
   const bytes=fs.readFileSync(path.join(crtRoot,name));
   if(createHash('sha256').update(bytes).digest('hex')!==expected)throw Error(`Visual C++ runtime checksum mismatch: ${name}`);
   const target=path.join(stage,'app/core/release',name);
   // A predeployed DLL can share a hard link with the previous package.
   if(exists(target))fs.unlinkSync(target);
   fs.writeFileSync(target,bytes,{flag:'wx'});
  }
  if(!exists(path.join(stage,'app','core','release','Rayloom-Core.exe')))throw Error('Rayloom native core is missing');
  fs.writeFileSync(path.join(stage,'app','portable-release.json'),JSON.stringify({schemaVersion:1,kind:'windows-portable',...(windowsSensors?{sensorProvider:'bundled'}:{})})+'\n');
  const icon=path.join(root,'public','brand','rayloom.ico'),launcher=path.join(root,'desktop','RayloomLauncher.cs');
  if(!exists(icon)||!exists(launcher))throw Error('Rayloom launcher source or icon is missing');
  const output=path.join(stage,'Rayloom.exe');
  if(compile)compile({root,stage,launcher,icon,output});
  else{
   execFileSync(process.execPath,[path.join(root,'scripts','compile-launcher.mjs'),launcher,output],{stdio:'inherit'});
  }
  if(!exists(output))throw Error('Rayloom.exe was not built');
  const release={schemaVersion:1,product:'Rayloom',version,platform:'win32',arch:'x64',files:filesIn(stage)};
  fs.writeFileSync(path.join(stage,'release.json'),JSON.stringify(release,null,2)+'\n');
  verifyPackage(stage);
  const current=path.join(history,'current'),previous=path.join(history,'previous');
  const previousManifest=exists(current)?verifyPackage(current):null;
  if(previousManifest&&JSON.stringify(previousManifest)===JSON.stringify(release)&&!hasEmptyDirectories(current)){
   fs.rmSync(stage,{recursive:true});staged=false;return {status:'unchanged',current,version,files:release.files.length};
  }
  let retiredOld=false,movedCurrent=false;
  try{
   if(exists(previous)){fs.renameSync(previous,retired);retiredOld=true;}
   if(exists(current)){fs.renameSync(current,previous);movedCurrent=true;}
   fs.renameSync(stage,current);staged=false;
  }catch(error){
   if(movedCurrent)fs.renameSync(previous,current);
   if(retiredOld)fs.renameSync(retired,previous);
   throw error;
  }
  if(retiredOld)fs.rmSync(retired,{recursive:true});
  return {status:'published',current,version,files:release.files.length};
 }finally{
  if(staged&&exists(stage))fs.rmSync(stage,{recursive:true});
 }
}

export {verifyPackage};
