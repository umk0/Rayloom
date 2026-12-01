import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const lock=JSON.parse(fs.readFileSync(path.join(root,'docs','sources.lock.json'),'utf8'));
const assets={
  'lhwm-wrapper.dll':'https://gitlab.com/api/v4/projects/25437611/jobs/12875680899/artifacts/x64/Release/lhwm-wrapper.dll',
  'OpenRGBEffectsPlugin.dll':'https://codeberg.org/OpenRGB/OpenRGBEffectsPlugin/releases/download/release_1.1/OpenRGBEffectsPlugin_1.1_Windows_64_f211d08.dll',
  'qt-6.8.3.7z':'https://gitlab.com/OpenRGBDevelopers/OpenRGB-Qt-Packages/-/raw/master/qt-6.8.3-base-tools-core5compat-msvc2022-64.7z',
  'jom.zip':'https://gitlab.com/OpenRGBDevelopers/OpenRGB-Qt-Packages/-/raw/master/jom.zip',
};
async function prepareFile(target,url,expected){
  const cached=fs.existsSync(target);
  let bytes;
  if(cached)bytes=fs.readFileSync(target);
  else{
    const response=await fetch(url,{signal:AbortSignal.timeout(120000)});
    if(!response.ok)throw new Error(`${url}: HTTP ${response.status}`);
    bytes=Buffer.from(await response.arrayBuffer());
  }
  if(createHash('sha256').update(bytes).digest('hex')!==expected)throw new Error(`${target}: checksum mismatch`);
  if(!cached){
    fs.mkdirSync(path.dirname(target),{recursive:true});
    const temporary=target+'.'+randomUUID()+'.tmp';
    try{
      fs.writeFileSync(temporary,bytes,{flag:'wx'});
      fs.renameSync(temporary,target);
    }finally{fs.rmSync(temporary,{force:true});}
  }
  console.log(`${path.relative(root,target)}: SHA256 verified`);
}
for(const {file,sha256,optional} of lock.downloads){
  const target=path.join(root,'downloads',file);
  if(optional&&!fs.existsSync(target))continue;
  await prepareFile(target,assets[file],sha256);
}
const mbedTls=lock.windowsMbedTls;
await prepareFile(path.join(root,'downloads',`mbedtls-${mbedTls.version}.tar.bz2`),mbedTls.url,mbedTls.sha256);
for(const repo of lock.repositories){
  for(const {file,sha256} of repo.windowsX64Inputs??[]){
    const upstream=repo.url.replace(/\.git$/,'');
    await prepareFile(path.join(root,repo.path,file),`${upstream}/-/raw/${repo.commit}/${file}`,sha256);
  }
}
const sevenZip='C:\\Program Files\\7-Zip\\7z.exe';
for(const [archive,target,probe] of [['qt-6.8.3.7z','qt','msvc2022_64/bin/qmake.exe'],['jom.zip','jom','jom.exe']]){
  const dir=path.join(root,'tooling',target);
  if(!fs.existsSync(path.join(dir,probe)))execFileSync(sevenZip,['x',path.join(root,'downloads',archive),`-o${dir}`,'-y'],{stdio:'inherit'});
}
console.log('Build dependencies ready. Native sources and fork changes must be preserved with this workspace.');
