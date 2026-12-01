// SPDX-License-Identifier: GPL-2.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';

export const providerFile='lhwm-wrapper.dll';
export const providerRelativePath='app/core/release/'+providerFile;
export const providerDownload='https://gitlab.com/api/v4/projects/25437611/jobs/12875680899/artifacts/x64/Release/lhwm-wrapper.dll';
export const providerDigest='b54c24aff0188b774acf41c82312a6749557836b10d99f9a4fb4cd9b332516cc';
const size=3489280;
const invalidProvider='Файл отличается от проверенной Windows x64 DLL. Скачайте версию по ссылке в Rayloom.';

export function bundledProviderStatus(root){
 let marker;
 try{marker=JSON.parse(fs.readFileSync(path.join(root,'portable-release.json'),'utf8'));}
 catch(error){if(error.code==='ENOENT')return null;throw error;}
 if(marker.sensorProvider!=='bundled')return null;
 const directory=path.join(root,'core','release');
 return ['Rayloom-Sensors.exe','LibreHardwareMonitorLib.dll',providerFile].every(name=>
  fs.lstatSync(path.join(directory,name),{throwIfNoEntry:false})?.isFile()
 )?'installed':'bundled-missing';
}

function isVerified(bytes){
 return bytes.length===size&&createHash('sha256').update(bytes).digest('hex')===providerDigest;
}

function verifiedBytes(file){
 const stat=fs.lstatSync(file);
 if(!stat.isFile()||stat.size!==size)return null;
 const bytes=fs.readFileSync(file);
 return isVerified(bytes)?bytes:null;
}

export function providerStatus(file){
 try{return verifiedBytes(file)?'installed':'different';}
 catch(error){if(error.code==='ENOENT')return 'missing';throw error;}
}

export function installProvider(source,target){
 const bytes=verifiedBytes(source);
 if(!bytes)throw Error(invalidProvider);
 writeProvider(bytes,target);
}

export async function downloadAndInstallProvider(target,request=fetch){
 if(providerStatus(target)==='installed')return;
 let response;
 try{
  response=await request(providerDownload,{
   signal:AbortSignal.timeout(30000),headers:{Accept:'application/octet-stream'}
  });
 }catch(error){
  throw Error('Не удалось скачать библиотеку OpenRGB. Проверьте подключение и повторите попытку.',{cause:error});
 }
 if(!response.ok||!response.body){
  await response.body?.cancel().catch(()=>{});
  throw Error(`OpenRGB не отдал библиотеку (HTTP ${response.status}). Попробуйте открыть ссылку в браузере.`);
 }
 const bytes=Buffer.alloc(size);
 let received=0;
 try{
  for await(const chunk of response.body){
   received+=chunk.length;
   if(received>size)break;
   bytes.set(chunk,received-chunk.length);
  }
 }catch(error){
  throw Error('Загрузка библиотеки прервалась. Повторите попытку.',{cause:error});
 }
 if(received!==size||!isVerified(bytes))throw Error(invalidProvider);
 writeProvider(bytes,target);
}

function writeProvider(bytes,target){
 if(providerStatus(target)==='installed')return;
 const temp=path.join(path.dirname(target),'.lhwm-'+randomUUID()+'.tmp');
 try{
  fs.writeFileSync(temp,bytes,{flag:'wx'});
  fs.renameSync(temp,target);
 }catch(error){
  if(['EBUSY','EPERM','EACCES'].includes(error.code))throw Error('Windows не разрешила записать DLL. Проверьте доступ к папке программы. Если прежняя библиотека занята, переключитесь в виртуальный режим и повторите выбор файла.',{cause:error});
  throw error;
 }finally{fs.rmSync(temp,{force:true});}
}
