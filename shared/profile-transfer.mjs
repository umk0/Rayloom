// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';

const marker='rayloom-profile-export.json';
const nativeDirectories=['native','native-hardware','native-virtual'];
const profileEntries=['app-settings.json','locale.json','locales','remembered-hardware.json','scene.json',
 'playback-hardware.json','playback-virtual.json','hardware','virtual','scenes','presets',...nativeDirectories];
const fileLimit=20*1024*1024,totalLimit=512*1024*1024;

export function isProfileExport(source){
 const file=path.join(source,marker);
 const stat=fs.lstatSync(file,{throwIfNoEntry:false});
 if(!stat)return false;
 if(!stat.isFile()||stat.size>4096)throw Error('Invalid Rayloom profile export');
 const value=JSON.parse(fs.readFileSync(file,'utf8'));
 if(value?.product!=='Rayloom'||value.schemaVersion!==1)throw Error('Invalid Rayloom profile export');
 return true;
}

function transientEntry(relative){
 const parts=relative.toLowerCase().split(path.sep),name=parts.at(-1);
 if(/\.(?:log|tmp|dll|exe|so|dylib)$/i.test(name)||name==='game-auth.json')return true;
 return nativeDirectories.includes(parts[0])&&(parts.includes('logs')||parts.includes('cache'));
}

// Copy saved user data into a private staging directory. Windows permissions
// and runtime credentials belong to the destination installation.
export function stageProfileFiles(source,stage){
 let count=0,total=0;
 function transfer(relative){
  if(transientEntry(relative))return;
  const input=path.join(source,relative),stat=fs.lstatSync(input,{throwIfNoEntry:false});
  if(!stat)return;
  if(stat.isDirectory()){
   for(const name of fs.readdirSync(input))transfer(path.join(relative,name));
   return;
  }
  if(!stat.isFile())throw Error('Profile contains a link or unsupported file: '+relative);
  if(stat.size>fileLimit||++count>10000||total+stat.size>totalLimit)throw Error('Profile exceeds migration limits');
  let bytes=fs.readFileSync(input);
  if(bytes.length>fileLimit||(total+=bytes.length)>totalLimit)throw Error('Profile exceeds migration limits');
  if(relative==='app-settings.json'){
   const settings=JSON.parse(bytes.toString('utf8'));
   if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Invalid Rayloom settings');
   delete settings.approvedRuntimeRelease;
   bytes=Buffer.from(JSON.stringify({...settings,autoStart:false,elevatedStartup:false,startupTaskName:null},null,2)+'\n');
  }
  const output=path.join(stage,relative);
  fs.mkdirSync(path.dirname(output),{recursive:true});
  fs.writeFileSync(output,bytes,{flag:'wx'});
  if(!fs.readFileSync(output).equals(bytes))throw Error('Profile copy mismatch');
 }
 for(const entry of profileEntries)transfer(entry);
 return count;
}

export function exportProfile(source,destination){
 const input=fs.realpathSync(source),parent=fs.realpathSync(path.dirname(destination));
 const output=path.join(parent,path.basename(destination));
 const relative=path.relative(input,output);
 if(!relative||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep))){
  throw Error('Choose a folder outside the active Rayloom profile');
 }
 const stage=fs.mkdtempSync(path.join(parent,'.rayloom-export-'));
 try{
  const files=stageProfileFiles(input,stage);
  if(!files)throw Error('There are no saved Rayloom settings to export');
  fs.writeFileSync(path.join(stage,marker),JSON.stringify({product:'Rayloom',schemaVersion:1,createdAt:new Date().toISOString()})+'\n',{flag:'wx'});
  if(fs.lstatSync(output,{throwIfNoEntry:false}))throw Error('Profile export already exists');
  fs.renameSync(stage,output);
  return {path:output,files};
 }finally{fs.rmSync(stage,{recursive:true,force:true});}
}
