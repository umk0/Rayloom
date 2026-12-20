// SPDX-License-Identifier: GPL-2.0-or-later
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

async function windowsTray(root,dataDir,action){
 if(process.platform!=='win32')return false;
 const launcher=path.join(root,'runtime','Rayloom-Agent.exe');
 await promisify(execFile)(launcher,['--data',dataDir,action,'--silent'],{
  cwd:root,windowsHide:true,timeout:10000,env:{...process.env,ELECTRON_RUN_AS_NODE:undefined},
 });
 return true;
}
export const startWindowsTray=(root,dataDir)=>windowsTray(root,dataDir,'--ensure-tray');
export const stopWindowsTray=(root,dataDir)=>windowsTray(root,dataDir,'--dismiss-tray');
