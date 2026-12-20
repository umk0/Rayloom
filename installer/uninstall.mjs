// SPDX-License-Identifier: GPL-2.0-or-later
import path from 'node:path';
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {checkUninstall,uninstallRelease} from './install-release.mjs';

const runFile=promisify(execFile);

async function remove(installDir){
  const options=checkUninstall({installDir});
  const appRoot=path.join(options.installDir,'current','app');
  if(fs.existsSync(path.join(appRoot,'desktop','background-tray.mjs'))){
    await runFile(path.join(appRoot,'runtime','Rayloom-Agent.exe'),['--data',options.dataDir,'--dismiss-tray','--silent'],
      {windowsHide:true,timeout:10000});
  }
  const powershell=path.join(process.env.WINDIR,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const script=path.join(options.installDir,'current','app','scripts','prepare-uninstall.ps1');
  try{
    await runFile(powershell,['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,
      '-DataDir',options.dataDir],{windowsHide:true,timeout:140000});
  }catch(error){
    console.error(error.stderr?.trim()||error.message);
    return 3;
  }
  uninstallRelease(options);
  return 0;
}

try{
  if(process.argv.length!==3)throw Error('Missing installed application path');
  process.exitCode=await remove(process.argv[2]);
}catch(error){
  console.error(error.message);
  const busy=/runtime descriptor|runtime owner|Rayloom is running/.test(error.message)||['EBUSY','EPERM'].includes(error.code);
  process.exitCode=busy?2:1;
}
