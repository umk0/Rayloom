// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs/promises';
import path from 'node:path';
import {connectRuntime} from './runtime-client.mjs';
import {startWindowsTray,stopWindowsTray} from './background-tray.mjs';

const root=path.resolve(import.meta.dirname,'..');
const [dataOption,profile,action]=process.argv.slice(2);
if(dataOption!=='--data'||!profile||!path.isAbsolute(profile)||!['--pause','--quit',undefined].includes(action))throw Error('Invalid Rayloom startup arguments');
const dataDir=path.resolve(profile);

try{
 let settings={};
 try{settings=JSON.parse(await fs.readFile(path.join(dataDir,'app-settings.json'),'utf8'));}
 catch(error){if(error.code!=='ENOENT')throw error;}
 if(action||settings.autoStart===true){
  const client=await connectRuntime(root,dataDir,settings.mode==='virtual'?'virtual':'hardware',{launch:!action});
  try{
   if(action==='--pause')await client.call('tray.pause');
   else if(action==='--quit'){await client.call('tray.quit');await stopWindowsTray(root,dataDir);}
   else await startWindowsTray(root,dataDir);
  }finally{client.close();}
 }
}catch(error){
 await fs.appendFile(path.join(dataDir,'startup.log'),`${new Date().toISOString()} ${error.message}\n`).catch(()=>{});
 process.exitCode=1;
}
