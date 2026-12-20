// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

const registry='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const queryStartup=String.raw`[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Microsoft\Windows\CurrentVersion\Run')
if($null -eq $key){exit 1}
try {
  if('Rayloom' -notin $key.GetValueNames()){exit 1}
  if($key.GetValueKind('Rayloom') -ne [Microsoft.Win32.RegistryValueKind]::String){exit 2}
  [Console]::WriteLine('Rayloom REG_SZ '+$key.GetValue('Rayloom'))
} finally {$key.Dispose()}`;
const readSettings=dataDir=>{
 try{return JSON.parse(fs.readFileSync(path.join(dataDir,'app-settings.json'),'utf8'));}
 catch(error){if(error.code==='ENOENT')return {};throw error;}
};

export function rayloomStartupCommand(root,dataDir){
 const launcher=path.win32.resolve(root,'runtime','Rayloom-Agent.exe');
 const profile=path.win32.resolve(dataDir);
 if(/["\r\n]/.test(launcher+profile)||profile===path.win32.parse(profile).root)throw Error('Недопустимый путь для автозапуска Rayloom.');
 return `"${launcher}" --data "${profile}"`;
}

// Keep the ordinary entry beside the protected task. The ordinary launcher
// asks Windows for the approved owner first and otherwise starts without elevation.
export async function syncWindowsStartup(root,dataDir,{enabled,run}={}){
 if(!run&&process.platform!=='win32')return;
 const command=rayloomStartupCommand(root,dataDir);
 const system=path.join(process.env.WINDIR??'C:\\Windows','System32');
 const options={encoding:'utf8',windowsHide:true,timeout:10000};
 const invoke=promisify(execFile);
 // reg.exe's redirected output can transliterate Unicode paths. Read through
 // the Windows registry API and keep the original Unicode command for ownership checks.
 const execute=run??(args=>args[0]==='QUERY'
  ?invoke(path.join(system,'WindowsPowerShell','v1.0','powershell.exe'),['-NoProfile','-NonInteractive','-Command',queryStartup],options)
  :invoke(path.join(system,'reg.exe'),args,options));
 const wanted=enabled??(readSettings(dataDir).autoStart===true);
 let registered;
 try{
  const {stdout}=await execute(['QUERY',registry,'/v','Rayloom']);
  registered=stdout.match(/^\s*Rayloom[ \t]+REG_SZ[ \t]+(.+?)\s*$/im)?.[1];
  if(!registered)throw Error('Не удалось прочитать запись автозапуска Rayloom.');
 }catch(error){if(error.code!==1)throw error;}
 if(registered&&registered.toLowerCase()!==command.toLowerCase()){
  if(wanted)throw Error('Автозапуск Rayloom уже настроен для другого профиля или установки.');
  return;
 }
 if(wanted&&!registered)await execute(['ADD',registry,'/v','Rayloom','/t','REG_SZ','/d',command,'/f']);
 if(!wanted&&registered)await execute(['DELETE',registry,'/v','Rayloom','/f']);
}
