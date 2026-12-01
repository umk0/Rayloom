// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {validateManifest} from '../sdk/runtime.mjs';

const manifestLimit=256000;
const builtinDirectory='sdk/examples/reactor';
const manifestIn=directory=>path.join(directory,'manifest.json');

function directoryExists(directory){
 const entry=fs.lstatSync(directory,{throwIfNoEntry:false});
 if(!entry)return false;
 if(!entry.isDirectory())throw Error('Для пакета нужна обычная папка');
 return true;
}

function readManifest(file){
 const entry=fs.lstatSync(file);
 if(!entry.isFile())throw Error('manifest.json должен быть обычным файлом');
 if(entry.size>manifestLimit)throw Error('Manifest too large');
 const fd=fs.openSync(file,'r');
 try{
  const opened=fs.fstatSync(fd);
  if(!opened.isFile()||entry.dev!==opened.dev||entry.ino!==opened.ino)throw Error('Файл пакета изменился при чтении');
  const bytes=Buffer.alloc(manifestLimit+1);
  let used=0;
  while(used<bytes.length){
   const count=fs.readSync(fd,bytes,used,bytes.length-used,null);
   if(!count)break;
   used+=count;
  }
  if(used>manifestLimit)throw Error('Manifest too large');
  return validateManifest(JSON.parse(bytes.toString('utf8',0,used).replace(/^\uFEFF/,'')));
 }finally{fs.closeSync(fd);}
}

function extensionDirectory(studioDir){
 directoryExists(studioDir);
 const directory=path.join(studioDir,'extensions');
 if(!directoryExists(directory))fs.mkdirSync(directory,{recursive:true});
 return directory;
}

export function loadSdkPacks(root,studioDir){
 const plugins=[],pluginErrors=[];
 const report=(folder,error)=>pluginErrors.push({folder,error:error.message});
 const load=(directory)=>{
  try{
   const file=manifestIn(directory);
   if(!fs.lstatSync(file,{throwIfNoEntry:false}))return;
   const manifest=readManifest(file);
   if(plugins.some(plugin=>plugin.id===manifest.id))throw Error('Duplicate plugin ID');
   plugins.push(manifest);
  }catch(error){report(path.basename(directory),error);}
 };
 load(path.join(root,builtinDirectory));
 try{
  const directory=extensionDirectory(studioDir);
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
   if(entry.isSymbolicLink())report(entry.name,Error('Ссылки на папки пакетов не загружаются'));
   if(entry.isDirectory())load(path.join(directory,entry.name));
  }
 }catch(error){report('extensions',error);}
 return {plugins,pluginErrors};
}

export function installSdkPack(root,studioDir,source){
 const manifest=readManifest(manifestIn(source));
 const builtin=readManifest(manifestIn(path.join(root,builtinDirectory)));
 if(manifest.id===builtin.id)throw Error('Идентификатор используется встроенным пакетом Rayloom');
 const destination=path.join(extensionDirectory(studioDir),manifest.id);
 if(!directoryExists(destination))fs.mkdirSync(destination);
 const file=manifestIn(destination);
 const entry=fs.lstatSync(file,{throwIfNoEntry:false});
 if(entry&&!entry.isFile())throw Error('Установленный manifest.json должен быть обычным файлом');
 const temporary=path.join(destination,`manifest.${randomUUID()}.tmp`);
 const serialized=JSON.stringify(manifest);
 if(Buffer.byteLength(serialized)>manifestLimit)throw Error('Manifest too large');
 try{
  fs.writeFileSync(temporary,serialized,{flag:'wx'});
  fs.renameSync(temporary,file);
 }finally{fs.rmSync(temporary,{force:true});}
 return manifest;
}
